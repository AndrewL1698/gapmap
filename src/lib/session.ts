/**
 * Session logic shared by the session UI and `startStudy`: the derived
 * countdown and per-topic accuracy (ARCHITECTURE §3 "Derived values"). Pure,
 * so it's unit-tested.
 *
 * Correctness is always computed from `questions.correctIndex`: answers have
 * no stored `correct` column, so a member can't forge it (ARCHITECTURE §3).
 */

import type { OutlineBlock } from '../schemas/sessions-schema'
import type { QuestionPhase } from '../schemas/questions-schema'

export interface QuestionRow {
  recordId: string
  data: { topicId: string; phase: QuestionPhase; correctIndex: number }
}

export interface AnswerRow {
  recordId: string
  data: { questionId: string; userId: string; choiceIndex: number }
}

export interface Accuracy {
  correct: number
  answered: number
  /** correct / answered, or null when answered is 0. */
  rate: number | null
}

export interface ResultRow {
  topicId: string
  groupPre: Accuracy
  groupPost: Accuracy
  mePre: Accuracy
  mePost: Accuracy
}

const MS_PER_MINUTE = 60_000

/**
 * Milliseconds left in the current block, clamped at 0. Null when the block
 * hasn't started (`blockStartedAt` null).
 */
export function blockRemainingMs(blockStartedAt: number | null, minutes: number, now: number): number | null {
  if (blockStartedAt == null) return null
  return Math.max(0, blockStartedAt + minutes * MS_PER_MINUTE - now)
}

/** The block at `index`, or null when the outline is empty or the index is out of range. */
export function currentBlock(outline: readonly OutlineBlock[] | null, index: number): OutlineBlock | null {
  if (!outline || !Number.isInteger(index) || index < 0 || index >= outline.length) return null
  return outline[index]
}

const empty = (): Accuracy => ({ correct: 0, answered: 0, rate: null })

/**
 * Accuracy per topic for one phase. Correctness is computed from the
 * question's `correctIndex`. With `userId`, only that member's answers count.
 * Answers to unknown questions are skipped.
 *
 * Every topic with a question in `phase` gets an entry, so a topic nobody
 * answered shows as `answered: 0, rate: null` rather than going missing.
 */
export function topicAccuracy(
  questions: readonly QuestionRow[],
  answers: readonly AnswerRow[],
  phase: QuestionPhase,
  userId?: string,
): Map<string, Accuracy> {
  const byId = new Map<string, QuestionRow['data']>()
  const tally = new Map<string, { correct: number; answered: number }>()
  for (const q of questions) {
    if (q.data.phase !== phase) continue
    byId.set(q.recordId, q.data)
    if (!tally.has(q.data.topicId)) tally.set(q.data.topicId, { correct: 0, answered: 0 })
  }
  for (const { data: a } of answers) {
    if (userId !== undefined && a.userId !== userId) continue
    const q = byId.get(a.questionId)
    // Unknown or other-phase question (e.g. a stale row from a regenerated set).
    if (!q) continue
    const t = tally.get(q.topicId)!
    t.answered += 1
    if (a.choiceIndex === q.correctIndex) t.correct += 1
  }
  return new Map(
    [...tally].map(([topicId, t]) => [topicId, { ...t, rate: t.answered > 0 ? t.correct / t.answered : null }]),
  )
}

/** One row per topic that has a question in either phase, in `topicOrder` first, then the rest. */
export function resultsRows(
  questions: readonly QuestionRow[],
  answers: readonly AnswerRow[],
  userId: string,
  topicOrder: readonly string[] = [],
): ResultRow[] {
  const groupPre = topicAccuracy(questions, answers, 'pre')
  const groupPost = topicAccuracy(questions, answers, 'post')
  const mePre = topicAccuracy(questions, answers, 'pre', userId)
  const mePost = topicAccuracy(questions, answers, 'post', userId)

  // Topics with questions, in first-seen order; topicOrder then pulls known ones forward.
  const withQuestions = new Set(questions.map((q) => q.data.topicId))
  const ordered = new Set(topicOrder.filter((id) => withQuestions.has(id)))
  for (const id of withQuestions) ordered.add(id)

  return [...ordered].map((topicId) => ({
    topicId,
    groupPre: groupPre.get(topicId) ?? empty(),
    groupPost: groupPost.get(topicId) ?? empty(),
    mePre: mePre.get(topicId) ?? empty(),
    mePost: mePost.get(topicId) ?? empty(),
  }))
}
