/**
 * Session actions (SPEC F5, ARCHITECTURE §5.2): `createSession`,
 * `startPreTest`, `startStudy`.
 *
 * The client calls them with `callAction<T>(name, params)` from
 * `src/lib/actions.ts`.
 *
 * Actions run RBAC-off, so each one checks membership itself, and the two AI
 * transitions also check that the caller is the session's host. They are
 * actions (not client writes) so the host can't forge questions or the
 * outline. `sessions.aiStatus` doubles as the generation lock and as the live
 * progress/error state every member's client renders: `generating` refuses a
 * second click, `failed` (with a user-safe `aiError`) is what the host's
 * Retry re-runs from. Like D24 the check-then-set isn't atomic, but the
 * window is a record-room round trip, not a model call.
 */

import { z } from 'zod'
import type { ActionHandler, ActionResult, ActionTools } from 'deepspace/worker'
import type { Env } from '../../worker'
import type { Assessment } from '../schemas/assessments-schema'
import type { Topic } from '../schemas/topics-schema'
import type { Question } from '../schemas/questions-schema'
import type { Session, SessionPhase } from '../schemas/sessions-schema'
import { requireMember } from '../server/membership'
import { TASK_MODEL_TIERS, deepSpaceGenerator, generateStructured, type RawGenerator } from '../ai/generate'
import {
  QUESTIONS_INSTRUCTIONS,
  SessionQuestionsSchema,
  checkQuestions,
  cleanQuestions,
  questionsPrompt,
  type QuestionTopic,
} from '../ai/session-questions'
import {
  OUTLINE_INSTRUCTIONS,
  OutlineSchema,
  checkOutline,
  cleanOutline,
  outlinePrompt,
  type OutlineTopicInput,
} from '../ai/study-outline'
import { aggregateConfidence, type RatingRow } from '../lib/confidence'
import { topicAccuracy, type AnswerRow, type QuestionRow } from '../lib/session'

export const CreateSessionInput = z.object({
  groupId: z.string().min(1).max(100),
  assessmentId: z.string().min(1).max(100),
  durationMin: z.union([z.literal(30), z.literal(60), z.literal(90)]),
})

export const SessionIdInput = z.object({ sessionId: z.string().min(1).max(100) })

export interface CreateSessionData {
  sessionId: string
}

export interface OkData {
  ok: true
}

/** Big enough for every row of one group or session (≤ 16 questions × group size). */
const QUERY_LIMIT = 500

const GENERIC_ERROR = 'Something went wrong. Please try again.'
const NO_TOPICS_ERROR = 'This assessment has no topics. Add topics to it first.'

function fail(error: string): ActionResult<never> {
  return { success: false, error }
}

interface LoadedSession {
  sessionId: string
  session: Session
}

/**
 * Loads the session and runs the checks every host transition shares:
 * member of its group, caller is the host, expected phase, not already
 * generating. `failed` passes on purpose: that's the Retry path.
 */
async function loadHostSession(
  tools: ActionTools,
  params: Record<string, unknown>,
  userId: string,
  expected: SessionPhase,
  what: string,
  wrongPhase: (phase: SessionPhase) => string,
): Promise<{ ok: true; value: LoadedSession } | { ok: false; refusal: ActionResult<never> }> {
  const input = SessionIdInput.safeParse(params)
  if (!input.success) return { ok: false, refusal: fail('Missing session.') }
  const { sessionId } = input.data

  const res = await tools.get<Record<string, unknown>>('sessions', sessionId)
  if (!res.success) return { ok: false, refusal: fail('Session not found.') }
  const session = res.data.record.data as unknown as Session

  const refusal = await requireMember(tools, session.groupId, userId)
  if (refusal) return { ok: false, refusal }
  if (session.hostId !== userId) return { ok: false, refusal: fail(`Only the host can ${what}.`) }
  if (session.phase !== expected) {
    return { ok: false, refusal: fail(wrongPhase(session.phase)) }
  }
  if (session.aiStatus === 'generating') {
    return { ok: false, refusal: fail('Already generating. Hang on a moment.') }
  }
  return { ok: true, value: { sessionId, session } }
}

/**
 * The session's assessment topics that still exist in its group, in the
 * assessment's order. Ids of deleted topics are skipped: *Delete for good*
 * strips them, but a stale id must never reach the model.
 */
async function assessmentTopics(
  tools: ActionTools,
  session: Session,
): Promise<{ ok: true; topics: QuestionTopic[] } | { ok: false; error: string }> {
  const aRes = await tools.get<Record<string, unknown>>('assessments', session.assessmentId)
  if (!aRes.success) return { ok: false, error: "This session's assessment no longer exists." }
  const assessment = aRes.data.record.data as unknown as Assessment
  if (assessment.groupId !== session.groupId) return { ok: false, error: "This session's assessment no longer exists." }

  const tRes = await tools.query<Record<string, unknown>>('topics', {
    where: { groupId: session.groupId },
    limit: QUERY_LIMIT,
  })
  if (!tRes.success) {
    console.error(`[sessions] topics lookup failed: ${tRes.error}`)
    return { ok: false, error: GENERIC_ERROR }
  }
  const byId = new Map(tRes.data.records.map((r) => [r.recordId, r.data as unknown as Topic]))
  const topics: QuestionTopic[] = []
  for (const topicId of new Set(assessment.topicIds ?? [])) {
    const t = byId.get(topicId)
    if (t) topics.push({ topicId, title: t.title, summary: t.summary ?? '' })
  }
  if (topics.length === 0) return { ok: false, error: NO_TOPICS_ERROR }
  return { ok: true, topics }
}

/**
 * Runs `work` under the session's `aiStatus` lock. On a refusal or a throw it
 * marks the session `failed` with the same user-safe message, so it never
 * stays `generating` and the host gets Retry. `work` clears the lock itself
 * on success, in the same write that moves the phase.
 */
async function withAiLock(
  tools: ActionTools,
  label: string,
  sessionId: string,
  work: () => Promise<ActionResult<OkData>>,
): Promise<ActionResult<OkData>> {
  const lock = await tools.update('sessions', sessionId, { aiStatus: 'generating', aiError: null })
  if (!lock.success) {
    console.error(`[${label}] lock failed: ${lock.error}`)
    return fail(GENERIC_ERROR)
  }

  let result: ActionResult<OkData>
  try {
    result = await work()
  } catch (err) {
    console.error(`[${label}] session=${sessionId} threw:`, err)
    result = fail(GENERIC_ERROR)
  }
  if (!result.success) {
    const mark = await tools.update('sessions', sessionId, { aiStatus: 'failed', aiError: result.error })
    if (!mark.success) console.error(`[${label}] marking failed failed: ${mark.error}`)
  }
  return result
}

async function queryRows<T>(tools: ActionTools, collection: string, where: Record<string, unknown>): Promise<T[]> {
  const res = await tools.query<Record<string, unknown>>(collection, { where, limit: QUERY_LIMIT })
  if (!res.success) throw new Error(`${collection} lookup failed: ${res.error}`)
  return res.data.records as unknown as T[]
}

/** Clears a session's questions. ≤ 16 per session, so one bounded batch is enough. */
async function deleteQuestions(tools: ActionTools, sessionId: string): Promise<void> {
  const res = await tools.deleteWhere('questions', { sessionId }, 100)
  if (!res.success) throw new Error(`questions delete failed: ${res.error}`)
}

export function makeCreateSession(): ActionHandler<Env> {
  return async ({ userId, params, tools }) => {
    const input = CreateSessionInput.safeParse(params)
    if (!input.success) return fail('Pick an assessment and a study length of 30, 60 or 90 minutes.')
    const { groupId, assessmentId, durationMin } = input.data

    const refusal = await requireMember(tools, groupId, userId)
    if (refusal) return refusal

    const aRes = await tools.get<Record<string, unknown>>('assessments', assessmentId)
    const assessment = aRes.success ? (aRes.data.record.data as unknown as Assessment) : null
    if (!assessment || assessment.groupId !== groupId) return fail("That assessment isn't in this group.")

    const session: Session = {
      groupId,
      hostId: userId, // actions run as the caller, so the caller hosts
      assessmentId,
      durationMin,
      phase: 'lobby',
      aiStatus: 'idle',
      aiError: null,
      outline: null,
      currentBlockIndex: 0,
      blockStartedAt: null,
    }
    const res = await tools.create('sessions', { ...session })
    if (!res.success) {
      console.error(`[createSession] create failed: ${res.error}`)
      return fail(GENERIC_ERROR)
    }
    const data: CreateSessionData = { sessionId: res.data.recordId }
    return { success: true, data }
  }
}

/** lobby → pretest: one AI call writes both the pre-test and the post-test (§6.2). */
export function makeStartPreTest(makeGenerator: (env: Env) => RawGenerator): ActionHandler<Env> {
  return async ({ userId, params, tools, env }) => {
    const loaded = await loadHostSession(tools, params, userId, 'lobby', 'start the pre-test', () =>
      'The pre-test has already started.',
    )
    if (!loaded.ok) return loaded.refusal
    const { sessionId, session } = loaded.value

    const found = await assessmentTopics(tools, session)
    if (!found.ok) return fail(found.error)
    const ids = new Set(found.topics.map((t) => t.topicId))

    return withAiLock(tools, 'startPreTest', sessionId, async () => {
      const started = Date.now()
      const result = await generateStructured(makeGenerator(env), {
        schema: SessionQuestionsSchema,
        instructions: QUESTIONS_INSTRUCTIONS,
        prompt: questionsPrompt(found.topics),
        check: (v) => checkQuestions(v, ids),
      })
      console.info(
        `[startPreTest] session=${sessionId} ok=${result.ok} attempts=${result.attempts} ms=${Date.now() - started}`,
      )
      if (!result.ok) {
        console.error(`[startPreTest] AI failed: ${result.error}`)
        return fail("The AI couldn't write the questions. Please try again.")
      }
      const sets = cleanQuestions(result.value, ids)

      // A retry (or a crashed earlier run) may have left rows behind.
      await deleteQuestions(tools, sessionId)
      const rows: Question[] = (['pre', 'post'] as const).flatMap((phase) =>
        sets[phase].map((q, order) => ({
          groupId: session.groupId,
          sessionId,
          phase,
          order,
          topicId: q.topicId,
          prompt: q.prompt,
          options: q.options,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
        })),
      )
      const writes = await Promise.all(rows.map((q) => tools.create('questions', { ...q })))
      const failed = writes.find((w) => !w.success)
      if (failed && !failed.success) {
        console.error(`[startPreTest] question create failed: ${failed.error}`)
        await deleteQuestions(tools, sessionId)
        return fail(GENERIC_ERROR)
      }

      const moved = await tools.update('sessions', sessionId, { phase: 'pretest', aiStatus: 'idle', aiError: null })
      if (!moved.success) {
        // Questions stay; a retry deletes and rewrites them.
        console.error(`[startPreTest] phase update failed: ${moved.error}`)
        return fail(GENERIC_ERROR)
      }
      return { success: true, data: { ok: true } }
    })
  }
}

/** pretest → study: group confidence + pre-test accuracy → AI outline (§6.3). */
export function makeStartStudy(makeGenerator: (env: Env) => RawGenerator): ActionHandler<Env> {
  return async ({ userId, params, tools, env }) => {
    const loaded = await loadHostSession(tools, params, userId, 'pretest', 'start studying', (phase) =>
      phase === 'lobby' ? 'Start the pre-test first.' : 'Study has already started.',
    )
    if (!loaded.ok) return loaded.refusal
    const { sessionId, session } = loaded.value

    const found = await assessmentTopics(tools, session)
    if (!found.ok) return fail(found.error)
    const ids = new Set(found.topics.map((t) => t.topicId))

    return withAiLock(tools, 'startStudy', sessionId, async () => {
      const [ratings, questions, answers] = await Promise.all([
        queryRows<RatingRow>(tools, 'confidence', { groupId: session.groupId }),
        queryRows<QuestionRow>(tools, 'questions', { sessionId }),
        queryRows<AnswerRow>(tools, 'answers', { sessionId }),
      ])
      const confidence = aggregateConfidence(ratings, ids)
      const accuracy = topicAccuracy(questions, answers, 'pre')
      const inputs: OutlineTopicInput[] = found.topics.map(({ topicId, title }) => ({
        topicId,
        title,
        confidenceMean: confidence.get(topicId)?.mean ?? null,
        raters: confidence.get(topicId)?.raters ?? 0,
        preAccuracy: accuracy.get(topicId)?.rate ?? null,
        preAnswers: accuracy.get(topicId)?.answered ?? 0,
      }))

      const started = Date.now()
      const result = await generateStructured(makeGenerator(env), {
        schema: OutlineSchema,
        instructions: OUTLINE_INSTRUCTIONS,
        prompt: outlinePrompt(inputs, session.durationMin),
        check: (v) => checkOutline(v, ids),
      })
      console.info(
        `[startStudy] session=${sessionId} ok=${result.ok} attempts=${result.attempts} ms=${Date.now() - started}`,
      )
      if (!result.ok) {
        console.error(`[startStudy] AI failed: ${result.error}`)
        return fail("The AI couldn't plan the study blocks. Please try again.")
      }
      const outline = cleanOutline(result.value, ids, session.durationMin)
      if (outline.length === 0) {
        // checkOutline should already have retried this; belt and braces.
        console.error('[startStudy] outline empty after cleaning')
        return fail("The AI couldn't plan the study blocks. Please try again.")
      }

      const moved = await tools.update('sessions', sessionId, {
        outline,
        phase: 'study',
        currentBlockIndex: 0,
        blockStartedAt: Date.now(),
        aiStatus: 'idle',
        aiError: null,
      })
      if (!moved.success) {
        console.error(`[startStudy] session update failed: ${moved.error}`)
        return fail(GENERIC_ERROR)
      }
      return { success: true, data: { ok: true } }
    })
  }
}

export const createSession = makeCreateSession()
export const startPreTest = makeStartPreTest((env) => deepSpaceGenerator(env, TASK_MODEL_TIERS.sessionQuestions))
export const startStudy = makeStartStudy((env) => deepSpaceGenerator(env, TASK_MODEL_TIERS.studyOutline))
