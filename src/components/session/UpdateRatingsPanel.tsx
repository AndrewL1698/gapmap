/**
 * Stretch 1 (SPEC): one click to update MY confidence ratings from MY
 * post-test accuracy (DECISIONS D35). Under 50% red, under 80% yellow,
 * otherwise green. Only my own rows change (`update: 'own'`), so the group
 * color moves as each member applies their own results.
 */

import { useMemo, useState } from 'react'
import type { RecordData } from 'deepspace'
import { Button } from '@/components/ui'
import { LEVELS, ratingUpdatesFromTest } from '@/lib/confidence'
import { topicAccuracy } from '@/lib/session'
import { useGroupConfidence } from '@/lib/use-group-confidence'
import type { ConfidenceLevel } from '../../schemas/confidence-schema'
import type { Answer } from '../../schemas/answers-schema'
import type { Question } from '../../schemas/questions-schema'
import { COLOR_LABEL, SWATCH } from '../map/confidence-styles'

interface UpdateRatingsPanelProps {
  groupId: string
  me: string
  questions: RecordData<Question>[]
  answers: RecordData<Answer>[]
  /** Topics that still exist in the group. */
  topicIds: ReadonlySet<string>
  topicTitle: (topicId: string) => string
}

const colorOf = (level: ConfidenceLevel | null) => (level === null ? 'unrated' : LEVELS[level].color)

function LevelChip({ level }: { level: ConfidenceLevel | null }) {
  const color = colorOf(level)
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-2.5 w-2.5 rounded-full ${SWATCH[color]}`} aria-hidden />
      {COLOR_LABEL[color]}
    </span>
  )
}

export function UpdateRatingsPanel({ groupId, me, questions, answers, topicIds, topicTitle }: UpdateRatingsPanelProps) {
  const { mine, ready, setLevel } = useGroupConfidence(groupId, topicIds)
  const [applied, setApplied] = useState(0)

  const myPost = useMemo(() => topicAccuracy(questions, answers, 'post', me), [questions, answers, me])
  const answeredPost = useMemo(() => [...myPost.values()].some((a) => a.answered > 0), [myPost])
  const updates = useMemo(() => ratingUpdatesFromTest(myPost, mine, topicIds), [myPost, mine, topicIds])

  function apply() {
    for (const u of updates) setLevel(u.topicId, u.to)
    setApplied(updates.length)
  }

  return (
    <section
      data-testid="update-ratings"
      aria-labelledby="update-ratings-heading"
      className="rounded-lg border border-border bg-card p-5"
    >
      <h2 id="update-ratings-heading" className="text-base font-semibold">
        Update my confidence from my post-test
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Under 50% correct is red, under 80% is yellow, otherwise green. Only your own ratings change, and each topic
        had only a few questions.
      </p>

      {!answeredPost ? (
        <p data-testid="update-ratings-done" className="mt-4 text-sm text-muted-foreground">
          You didn’t answer the post-test, so there’s nothing to update.
        </p>
      ) : updates.length === 0 ? (
        <p data-testid="update-ratings-done" className="mt-4 text-sm text-muted-foreground">
          {applied > 0
            ? `Updated ${applied} rating${applied === 1 ? '' : 's'}. The map now uses them.`
            : 'Your ratings match your post-test.'}
        </p>
      ) : (
        <>
          <ul className="mt-4 divide-y divide-border text-sm">
            {updates.map((u) => (
              <li
                key={u.topicId}
                data-testid="update-ratings-row"
                data-topic-id={u.topicId}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2"
              >
                <span className="font-medium">{topicTitle(u.topicId)}</span>
                <span className="flex items-center gap-2 text-muted-foreground">
                  <LevelChip level={u.from} />
                  <span aria-hidden>→</span>
                  <span className="sr-only">to</span>
                  <LevelChip level={u.to} />
                </span>
                <span className="ml-auto tabular-nums text-muted-foreground">
                  {u.correct}/{u.answered} correct
                </span>
              </li>
            ))}
          </ul>
          <Button className="mt-4" data-testid="update-ratings-apply" disabled={!ready} onClick={apply}>
            Update {updates.length} rating{updates.length === 1 ? '' : 's'}
          </Button>
        </>
      )}
    </section>
  )
}
