/**
 * Study outline: the AI contract for `startStudy` (ARCHITECTURE §6.3).
 *
 * CONTRACT (M5 step 0): the schema is final; the functions are stubs to be
 * filled in. Signatures are what `src/actions/sessions.ts` codes against.
 */

import { z } from 'zod'
import type { OutlineBlock } from '../schemas/sessions-schema'

const OutlineBlockOut = z.object({
  topicId: z.string(),
  goal: z.string().min(1).max(200),
  activity: z.string().min(1).max(400),
  minutes: z.number().int().min(3).max(60),
})

/** Strict: always re-run on the model's output. */
export const OutlineSchema = z.object({ blocks: z.array(OutlineBlockOut).min(1).max(12) })
export type OutlineOut = z.infer<typeof OutlineSchema>

/** What the model is told about one topic. */
export interface OutlineTopicInput {
  topicId: string
  title: string
  /** Group confidence mean 0..2, or null when unrated. */
  confidenceMean: number | null
  raters: number
  /** Pre-test accuracy 0..1, or null when no one answered a question on it. */
  preAccuracy: number | null
  preAnswers: number
}

export const OUTLINE_INSTRUCTIONS = 'TODO(M5 agent A)'

export function outlinePrompt(topics: readonly OutlineTopicInput[], durationMin: number): string {
  void topics
  void durationMin
  throw new Error('not implemented')
}

/** Extra check for `generateStructured`: fail when no block names a known topic. */
export function checkOutline(value: OutlineOut, topicIds: ReadonlySet<string>): string | null {
  void value
  void topicIds
  throw new Error('not implemented')
}

/**
 * Scales minutes proportionally so they sum to `durationMin`, rounds, and puts
 * the remainder on block 0. Every block keeps at least 1 minute.
 */
export function normaliseMinutes(blocks: readonly OutlineBlock[], durationMin: number): OutlineBlock[] {
  void blocks
  void durationMin
  throw new Error('not implemented')
}

/** Drops blocks with unknown topics (model order kept), then normalises minutes. */
export function cleanOutline(
  value: OutlineOut,
  topicIds: ReadonlySet<string>,
  durationMin: number,
): OutlineBlock[] {
  void value
  void topicIds
  void durationMin
  throw new Error('not implemented')
}
