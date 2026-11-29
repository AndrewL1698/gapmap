/**
 * Results (SPEC F5.5): per-topic pre vs post accuracy for the group and for
 * me, computed from `questions.correctIndex` (`resultsRows`), then each
 * question with its answer and explanation. Between them, the stretch-1
 * panel that updates my ratings from my post-test (D35).
 */

import { useMemo } from 'react'
import type { RecordData } from 'deepspace'
import { resultsRows } from '@/lib/session'
import type { Answer } from '../../schemas/answers-schema'
import type { Question } from '../../schemas/questions-schema'
import { formatAccuracy } from './format'
import { UpdateRatingsPanel } from './UpdateRatingsPanel'

interface ResultsTableProps {
  groupId: string
  me: string
  questions: RecordData<Question>[]
  answers: RecordData<Answer>[]
  topicOrder: string[]
  topicTitle: (topicId: string) => string
  /** Topics that still exist in the group (for the rating update, D35). */
  topicIds: ReadonlySet<string>
}

export function ResultsTable({ groupId, me, questions, answers, topicOrder, topicTitle, topicIds }: ResultsTableProps) {
  const rows = useMemo(() => resultsRows(questions, answers, me, topicOrder), [questions, answers, me, topicOrder])
  const myChoice = useMemo(() => {
    const m = new Map<string, number>()
    for (const a of answers) if (a.data.userId === me) m.set(a.data.questionId, a.data.choiceIndex)
    return m
  }, [answers, me])
  const review = useMemo(
    () =>
      [...questions].sort(
        (a, b) => (a.data.phase === b.data.phase ? 0 : a.data.phase === 'pre' ? -1 : 1) || a.data.order - b.data.order,
      ),
    [questions],
  )

  return (
    <div data-testid="results-phase" className="flex flex-col gap-6">
      <section aria-labelledby="results-heading" className="rounded-lg border border-border bg-card p-5">
        <h2 id="results-heading" className="text-base font-semibold">
          Results
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">Accuracy per topic, before and after studying.</p>
        {rows.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">No questions in this session.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table data-testid="results-table" className="w-full text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b border-border">
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Topic
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Group pre
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Group post
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    My pre
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    My post
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <tr key={r.topicId} data-testid="results-row" data-topic-id={r.topicId}>
                    <th scope="row" className="py-2 pr-4 font-medium">
                      {topicTitle(r.topicId)}
                    </th>
                    <td data-testid="group-pre" className="px-3 py-2 tabular-nums">
                      {formatAccuracy(r.groupPre)}
                    </td>
                    <td data-testid="group-post" className="px-3 py-2 tabular-nums">
                      {formatAccuracy(r.groupPost)}
                    </td>
                    <td data-testid="me-pre" className="px-3 py-2 tabular-nums">
                      {formatAccuracy(r.mePre)}
                    </td>
                    <td data-testid="me-post" className="px-3 py-2 tabular-nums">
                      {formatAccuracy(r.mePost)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {rows.length > 0 && (
        <UpdateRatingsPanel
          groupId={groupId}
          me={me}
          questions={questions}
          answers={answers}
          topicIds={topicIds}
          topicTitle={topicTitle}
        />
      )}

      {review.length > 0 && (
        <details className="rounded-lg border border-border bg-card p-5">
          <summary className="cursor-pointer text-base font-semibold">Review the questions</summary>
          <ol className="mt-4 flex flex-col gap-4">
            {review.map((q) => {
              const options = Array.isArray(q.data.options) ? q.data.options : []
              const mine = myChoice.get(q.recordId)
              return (
                <li key={q.recordId} className="text-sm">
                  <p className="text-xs text-muted-foreground">
                    {q.data.phase === 'pre' ? 'Pre-test' : 'Post-test'} · {topicTitle(q.data.topicId)}
                  </p>
                  <p className="mt-0.5 font-medium">{q.data.prompt}</p>
                  <p className="mt-1">
                    Answer: {options[q.data.correctIndex] ?? '—'}
                    {mine === undefined
                      ? ' · You didn’t answer'
                      : mine === q.data.correctIndex
                        ? ' · You got it right'
                        : ` · You chose: ${options[mine] ?? '—'}`}
                  </p>
                  {q.data.explanation && <p className="mt-1 text-muted-foreground">{q.data.explanation}</p>}
                </li>
              )
            })}
          </ol>
        </details>
      )}
    </div>
  )
}
