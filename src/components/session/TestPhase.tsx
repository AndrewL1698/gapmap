/**
 * Pre-test / post-test (SPEC F5.2, F5.4): each member answers on their own.
 * One `answers` row per question; the server stamps `userId` (`userBound`)
 * and `uniqueOn` refuses a second answer, so a question locks once answered.
 * Correctness stays hidden until results.
 *
 * A `Duplicate` refusal means my answer already exists (another of my tabs
 * won), so it isn't shown; the live query delivers that row.
 */

import { useMemo, useState, type ReactNode } from 'react'
import { useMutations, type RecordData } from 'deepspace'
import { cn } from '@/lib/utils'
import type { Answer } from '../../schemas/answers-schema'
import type { Question, QuestionPhase } from '../../schemas/questions-schema'
import { writeErrorMessage } from './format'

interface TestPhaseProps {
  phase: QuestionPhase
  groupId: string
  sessionId: string
  me: string
  /** This phase's questions, in display order. */
  questions: RecordData<Question>[]
  /** Status of the session's questions query. */
  questionsStatus: 'loading' | 'ready' | 'error'
  /** Every answer in the session. */
  answers: RecordData<Answer>[]
  /** Active members' userIds, for group progress. */
  memberIds: string[]
  topicTitle: (topicId: string) => string
  isHost: boolean
  hostControls: ReactNode
  /** What a non-host sees once finished. */
  waitingText: string
}

export function TestPhase(p: TestPhaseProps) {
  const mutations = useMutations<Answer>('answers')
  const [pending, setPending] = useState<Map<string, number>>(() => new Map())
  const [errors, setErrors] = useState<Map<string, string>>(() => new Map())

  const questionIds = useMemo(() => new Set(p.questions.map((q) => q.recordId)), [p.questions])
  const mine = useMemo(() => {
    const m = new Map<string, number>()
    for (const a of p.answers) {
      if (a.data.userId === p.me && questionIds.has(a.data.questionId)) m.set(a.data.questionId, a.data.choiceIndex)
    }
    return m
  }, [p.answers, p.me, questionIds])
  const finishedCount = useMemo(() => {
    const perUser = new Map<string, Set<string>>()
    for (const a of p.answers) {
      if (!questionIds.has(a.data.questionId)) continue
      if (!perUser.has(a.data.userId)) perUser.set(a.data.userId, new Set())
      perUser.get(a.data.userId)!.add(a.data.questionId)
    }
    return p.memberIds.filter((id) => (perUser.get(id)?.size ?? 0) >= questionIds.size && questionIds.size > 0).length
  }, [p.answers, p.memberIds, questionIds])

  const myCount = p.questions.filter((q) => mine.has(q.recordId) || pending.has(q.recordId)).length
  const done = p.questions.length > 0 && p.questions.every((q) => mine.has(q.recordId))
  const label = p.phase === 'pre' ? 'Pre-test' : 'Post-test'

  function answer(questionId: string, choiceIndex: number) {
    setPending((prev) => new Map(prev).set(questionId, choiceIndex))
    setErrors((prev) => {
      if (!prev.has(questionId)) return prev
      const next = new Map(prev)
      next.delete(questionId)
      return next
    })
    mutations
      .createConfirmed({ groupId: p.groupId, sessionId: p.sessionId, questionId, userId: p.me, choiceIndex })
      // On success the pending choice stays until the live row replaces it,
      // so the question never flickers back to unanswered.
      .catch((err: unknown) => {
        const message = writeErrorMessage(err)
        if (message.includes('Duplicate')) return
        setPending((prev) => {
          const next = new Map(prev)
          next.delete(questionId)
          return next
        })
        setErrors((prev) => new Map(prev).set(questionId, `Could not save your answer: ${message}`))
      })
  }

  return (
    <div data-testid="test-phase" data-phase={p.phase} className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-5 py-4">
        <div>
          <h2 className="text-base font-semibold">{label}</h2>
          <p className="text-sm text-muted-foreground">
            Answer on your own. You&apos;ll see the right answers in the results.
          </p>
          <p data-testid="answer-lock-hint" className="text-sm font-medium text-foreground">
            Answers lock when you click, so choose carefully.
          </p>
        </div>
        <div className="flex flex-col items-end gap-0.5 text-sm">
          <span data-testid="my-progress" data-answered={myCount} data-total={p.questions.length}>
            You: {myCount} of {p.questions.length} answered
          </span>
          <span
            data-testid="group-progress"
            data-finished={finishedCount}
            data-members={p.memberIds.length}
            className="text-muted-foreground"
          >
            {finishedCount} of {p.memberIds.length} members finished
          </span>
        </div>
      </div>

      {p.questions.length === 0 ? (
        p.questionsStatus === 'loading' ? (
          <p className="text-sm text-muted-foreground">Loading questions…</p>
        ) : p.questionsStatus === 'error' ? (
          <p role="alert" data-testid="questions-error" className="text-sm text-destructive">
            Could not load the questions. Refresh to try again.
          </p>
        ) : (
          <p data-testid="questions-empty" className="text-sm text-muted-foreground">
            This {label.toLowerCase()} has no questions.{p.isHost ? ' You can move the session on below.' : ''}
          </p>
        )
      ) : (
        <ol className="flex flex-col gap-4">
          {p.questions.map((q, i) => (
            <QuestionCard
              key={q.recordId}
              number={i + 1}
              question={q}
              topicTitle={p.topicTitle(q.data.topicId)}
              choice={mine.get(q.recordId) ?? pending.get(q.recordId)}
              saving={pending.has(q.recordId) && !mine.has(q.recordId)}
              error={errors.get(q.recordId) ?? null}
              ready={mutations.ready}
              onAnswer={(choice) => answer(q.recordId, choice)}
            />
          ))}
        </ol>
      )}

      <div className="rounded-lg border border-border bg-card px-5 py-4">
        {p.isHost ? (
          p.hostControls
        ) : (
          <p data-testid="waiting-for-host" className="text-sm text-muted-foreground">
            {done
              ? p.waitingText
              : p.questionsStatus === 'ready' && p.questions.length === 0
                ? 'Waiting for the host to move the session on.'
                : 'Answer every question, then wait for the host.'}
          </p>
        )}
      </div>
    </div>
  )
}

interface QuestionCardProps {
  number: number
  question: RecordData<Question>
  topicTitle: string
  choice: number | undefined
  saving: boolean
  error: string | null
  ready: boolean
  onAnswer: (choiceIndex: number) => void
}

function QuestionCard({ number, question, topicTitle, choice, saving, error, ready, onAnswer }: QuestionCardProps) {
  const answered = choice !== undefined
  const options = Array.isArray(question.data.options) ? question.data.options : []
  const promptId = `q-${question.recordId}`
  return (
    <li
      data-testid="test-question"
      data-question-id={question.recordId}
      data-answered={answered && !saving ? 'true' : 'false'}
      className="rounded-lg border border-border bg-card p-5"
    >
      <p className="text-xs font-medium text-muted-foreground">
        Question {number} · {topicTitle}
      </p>
      <p id={promptId} className="mt-1 font-medium">
        {question.data.prompt}
      </p>
      <div role="group" aria-labelledby={promptId} className="mt-3 grid gap-2">
        {options.map((opt, i) => {
          const picked = choice === i
          return (
            <button
              key={i}
              type="button"
              data-testid="answer-option"
              aria-pressed={picked}
              disabled={!ready || answered}
              onClick={() => onAnswer(i)}
              className={cn(
                'flex items-start gap-3 rounded-md border px-3 py-2 text-left text-sm transition outline-none focus-visible:ring-2 focus-visible:ring-ring',
                'disabled:cursor-not-allowed',
                picked
                  ? 'border-primary bg-primary/10 font-medium'
                  : 'border-border hover:bg-accent disabled:opacity-60 disabled:hover:bg-transparent',
              )}
            >
              <span aria-hidden className="font-mono text-xs text-muted-foreground">
                {String.fromCharCode(65 + i)}
              </span>
              <span>{opt}</span>
            </button>
          )
        })}
      </div>
      {answered && (
        <p className="mt-2 text-xs text-muted-foreground">{saving ? 'Saving…' : 'Your answer is locked in.'}</p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </li>
  )
}
