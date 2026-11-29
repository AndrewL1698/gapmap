/**
 * Session questions: the AI contract for `startPreTest` (ARCHITECTURE §6.2).
 * One call returns both the pre-test and the post-test.
 *
 * CONTRACT (M5 step 0): the schema is final; the functions are stubs to be
 * filled in. Signatures are what `src/actions/sessions.ts` codes against.
 */

import { z } from 'zod'

const QuestionOut = z.object({
  topicId: z.string(),
  prompt: z.string().min(1).max(500),
  options: z.array(z.string().min(1).max(200)).length(4),
  correctIndex: z.number().int().min(0).max(3),
  explanation: z.string().max(400),
})
export type QuestionOut = z.infer<typeof QuestionOut>

/** Strict: always re-run on the model's output. */
export const SessionQuestionsSchema = z.object({
  pre: z.array(QuestionOut).min(5).max(8),
  post: z.array(QuestionOut).min(5).max(8),
})
export type SessionQuestions = z.infer<typeof SessionQuestionsSchema>

/** Minimum usable questions per set after unknown topics are dropped. */
export const MIN_QUESTIONS = 5

/** A topic the questions may cover: one of the assessment's topics. */
export interface QuestionTopic {
  topicId: string
  title: string
  summary: string
}

/** Returns a random number in [0, 1). Injectable so shuffles are testable. */
export type Rng = () => number

export const QUESTIONS_INSTRUCTIONS = 'TODO(M5 agent A)'

export function questionsPrompt(topics: readonly QuestionTopic[]): string {
  void topics
  throw new Error('not implemented')
}

/**
 * Extra check for `generateStructured`: a reason to fail and retry, or null.
 * Fails when either set has fewer than MIN_QUESTIONS on known topics.
 */
export function checkQuestions(value: SessionQuestions, topicIds: ReadonlySet<string>): string | null {
  void value
  void topicIds
  throw new Error('not implemented')
}

/** Returns a copy with the options shuffled and `correctIndex` pointing at the same text. */
export function shuffleOptions(q: QuestionOut, rng: Rng): QuestionOut {
  void q
  void rng
  throw new Error('not implemented')
}

/** Drops questions on unknown topics and shuffles each question's options. */
export function cleanQuestions(
  value: SessionQuestions,
  topicIds: ReadonlySet<string>,
  rng: Rng = Math.random,
): SessionQuestions {
  void value
  void topicIds
  void rng
  throw new Error('not implemented')
}
