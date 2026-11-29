/**
 * One-shot structured generation through the DeepSpace AI proxy
 * (ARCHITECTURE §6, DECISIONS D19).
 *
 * Two layers, so the retry policy is testable without a model:
 * - `generateStructured(generator, request)`: validate with the strict Zod
 *   schema plus an optional cross-reference check, retry once, and never
 *   throw. Failures come back as `{ ok: false, error }` (a log-only string,
 *   not shown to users).
 * - `deepSpaceGenerator(env)`: the real model call, `generateText` +
 *   `Output.object` (the M2 spike showed the proxy handles native structured
 *   output with the strict schema). `createDeepSpaceAI` without `authToken`
 *   bills the app owner (D5).
 *
 * The model gets no tools. Its output is only ever validated data.
 */

import { generateText, Output } from 'ai'
import { z } from 'zod'
import { createDeepSpaceAI, DEEPSPACE_AI_MODELS, getDeepSpaceAIModel, type DeepSpaceAIModel } from 'deepspace/worker'

/**
 * Catalog tiers (`DeepSpaceAIModel.recommendation`). Models are picked from
 * the installed SDK's catalog by tier, never from a hand-kept id list, so an
 * SDK upgrade that promotes a new Sonnet/Haiku moves us with it (D30).
 * Today: `balanced` = Claude Sonnet 5.5, `fast` = Claude Haiku 5.5.
 */
export type ModelTier = 'balanced' | 'fast'

/** Which tier each AI task runs on (D30). */
export const TASK_MODEL_TIERS = {
  syllabusMap: 'balanced',
  studyOutline: 'balanced',
  // Short, well-specified items; Zod + checkQuestions catch bad output and retry.
  sessionQuestions: 'fast',
} as const satisfies Record<string, ModelTier>

/** The current, non-legacy Anthropic model for a tier. Throws if the catalog has none. */
export function catalogModel(tier: ModelTier): DeepSpaceAIModel {
  const model = DEEPSPACE_AI_MODELS.find(
    (m: DeepSpaceAIModel) => m.provider === 'anthropic' && !m.legacy && m.recommendation === tier,
  )
  if (!model) throw new Error(`No current Anthropic '${tier}' model in the DeepSpace catalog`)
  return model
}
const MAX_ATTEMPTS = 2

type AIEnv = Parameters<typeof createDeepSpaceAI>[0]

export interface GeneratorInput {
  instructions: string
  prompt: string
  schema: z.ZodType
}

/** Returns the model's raw (unvalidated) object. May throw. */
export type RawGenerator = (input: GeneratorInput) => Promise<unknown>

export interface StructuredRequest<T> {
  /** Strict schema: sent to the model and always re-checked on its output. */
  schema: z.ZodType<T>
  instructions: string
  prompt: string
  /** Extra semantic check. Return a reason to fail (and retry), or null. */
  check?: (value: T) => string | null
}

export type StructuredResult<T> =
  | { ok: true; value: T; attempts: number }
  | { ok: false; error: string; attempts: number }

export async function generateStructured<T>(
  generator: RawGenerator,
  request: StructuredRequest<T>,
): Promise<StructuredResult<T>> {
  let lastError = 'no attempt made'
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const raw = await generator({
        instructions: request.instructions,
        prompt: request.prompt,
        schema: request.schema,
      })
      const parsed = request.schema.safeParse(raw)
      if (!parsed.success) {
        lastError = `schema mismatch: ${z.prettifyError(parsed.error).slice(0, 500)}`
        continue
      }
      const problem = request.check?.(parsed.data) ?? null
      if (problem) {
        lastError = `check failed: ${problem}`
        continue
      }
      return { ok: true, value: parsed.data, attempts: attempt }
    } catch (err) {
      lastError = err instanceof Error ? `${err.name}: ${err.message}` : String(err)
    }
  }
  return { ok: false, error: lastError, attempts: MAX_ATTEMPTS }
}

/** The real model call for a catalog tier. Throws only if the catalog can't resolve the tier. */
export function deepSpaceGenerator(env: AIEnv, tier: ModelTier): RawGenerator {
  const modelId = catalogModel(tier).id
  // Belt and braces: the id must round-trip through the SDK's own lookup.
  if (!getDeepSpaceAIModel(modelId)) throw new Error(`Model ${modelId} is not in the DeepSpace catalog`)
  const ai = createDeepSpaceAI(env, 'anthropic')

  return async ({ instructions, prompt, schema }) => {
    console.info(`[ai] tier=${tier} model=${modelId}`)
    const { output } = await generateText({
      model: ai(modelId),
      instructions,
      prompt,
      output: Output.object({ schema }),
      maxOutputTokens: 8000,
      // Extraction doesn't need deep thinking; low effort keeps calls ~10 s.
      providerOptions: { anthropic: { effort: 'low' } },
    })
    return output
  }
}
