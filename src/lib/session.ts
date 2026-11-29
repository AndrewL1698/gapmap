/**
 * Session logic shared by the session UI and `startStudy`: the derived
 * countdown and per-topic accuracy (ARCHITECTURE §3 "Derived values"). Pure,
 * so it's unit-tested.
 *
 * CONTRACT (M5 step 0): signatures are final; bodies are stubs.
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

/**
 * Milliseconds left in the current block, clamped at 0. Null when the block
 * hasn't started (`blockStartedAt` null).
 */
export function blockRemainingMs(blockStartedAt: number | null, minutes: number, now: number): number | null {
  void blockStartedAt
  void minutes
  void now
  throw new Error('not implemented')
}

/** The block at `index`, or null when the outline is empty or the index is out of range. */
export function currentBlock(outline: readonly OutlineBlock[] | null, index: number): OutlineBlock | null {
  void outline
  void index
  throw new Error('not implemented')
}

/**
 * Accuracy per topic for one phase. Correctness is computed from the
 * question's `correctIndex`. With `userId`, only that member's answers count.
 * Answers to unknown questions are skipped.
 */
export function topicAccuracy(
  questions: readonly QuestionRow[],
  answers: readonly AnswerRow[],
  phase: QuestionPhase,
  userId?: string,
): Map<string, Accuracy> {
  void questions
  void answers
  void phase
  void userId
  throw new Error('not implemented')
}

/** One row per topic that has a question in either phase, in `topicOrder` first, then the rest. */
export function resultsRows(
  questions: readonly QuestionRow[],
  answers: readonly AnswerRow[],
  userId: string,
  topicOrder: readonly string[] = [],
): ResultRow[] {
  void questions
  void answers
  void userId
  void topicOrder
  throw new Error('not implemented')
}
