/**
 * Weakest topics (SPEC F4, GLOSSARY "Gap / Weakest topics"): rated topics by
 * group confidence, lowest first, with my rater on each row. Unrated topics
 * are left out of the ranking and counted. The count opens a list of them,
 * so they can be rated from here as well as from the map.
 *
 * Every topic is listed, placed on the map or not: the rating is on the
 * topic, not on its node.
 */

import { useMemo, useState } from 'react'
import { useQuery } from 'deepspace'
import { cn } from '@/lib/utils'
import { confidenceColor, weakestTopics } from '@/lib/confidence'
import { useGroupConfidence } from '@/lib/use-group-confidence'
import type { ConfidenceLevel } from '../../schemas/confidence-schema'
import type { Topic } from '../../schemas/topics-schema'
import { ConfidenceRater } from './ConfidenceRater'
import { COLOR_LABEL, SWATCH } from './confidence-styles'

export function WeakestTopicsPanel({ groupId }: { groupId: string }) {
  const { records: topicRecords, status } = useQuery<Topic>('topics', { where: { groupId } })
  const topics = useMemo(
    () =>
      new Map(
        [...topicRecords]
          .sort((a, b) => (a.data.week ?? 99) - (b.data.week ?? 99) || a.data.title.localeCompare(b.data.title))
          .map((r) => [r.recordId, r.data]),
      ),
    [topicRecords],
  )
  const topicIds = useMemo(() => new Set(topics.keys()), [topics])
  const { agg, mine, ready, rate } = useGroupConfidence(groupId, topicIds)
  const { ranked, unrated } = useMemo(() => weakestTopics(topics, agg), [topics, agg])
  const [showUnrated, setShowUnrated] = useState(false)

  return (
    <section
      aria-labelledby="weakest-heading"
      data-testid="weakest-panel"
      className="rounded-lg border border-border bg-card p-5"
    >
      <h2 id="weakest-heading" className="text-base font-semibold">
        Weakest topics
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">Group confidence, lowest first. Your rating is on the right.</p>

      {status === 'loading' && <p className="mt-3 text-sm text-muted-foreground">Loading topics…</p>}
      {status === 'error' && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          Could not load topics.
        </p>
      )}
      {status === 'ready' && topics.size === 0 && (
        <p data-testid="weakest-empty" className="mt-3 text-sm text-muted-foreground">
          Rate topics once the map exists.
        </p>
      )}
      {status === 'ready' && topics.size > 0 && ranked.length === 0 && (
        <p data-testid="weakest-empty" className="mt-3 text-sm text-muted-foreground">
          No ratings yet. Rate a topic on the map or below.
        </p>
      )}

      {ranked.length > 0 && (
        <ol className="mt-3 divide-y divide-border">
          {ranked.map((r) => {
            const topic = topics.get(r.topicId)!
            const tone = confidenceColor(r.mean)
            return (
              <TopicRow
                key={r.topicId}
                testId="weakest-row"
                topicId={r.topicId}
                title={topic.title}
                swatch={SWATCH[tone]}
                tone={tone}
                detail={`${COLOR_LABEL[tone]} · avg ${r.mean.toFixed(1)} · ${r.raters} rated`}
                level={mine.get(r.topicId)?.level}
                ready={ready}
                onRate={(level) => rate(r.topicId, level)}
              />
            )
          })}
        </ol>
      )}

      {unrated.length > 0 && (
        <div className="mt-3 border-t border-border pt-3">
          <button
            type="button"
            data-testid="unrated-count"
            data-count={unrated.length}
            aria-expanded={showUnrated}
            onClick={() => setShowUnrated((v) => !v)}
            className="cursor-pointer text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            {unrated.length} unrated topic{unrated.length === 1 ? '' : 's'} {showUnrated ? '▴' : '▾'}
          </button>
          {showUnrated && (
            <ul className="mt-2 divide-y divide-border">
              {unrated.map((id) => (
                <TopicRow
                  key={id}
                  testId="unrated-row"
                  topicId={id}
                  title={topics.get(id)!.title}
                  swatch={SWATCH.unrated}
                  tone="unrated"
                  detail="Nobody has rated this yet"
                  level={mine.get(id)?.level}
                  ready={ready}
                  onRate={(level) => rate(id, level)}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

interface TopicRowProps {
  testId: string
  topicId: string
  title: string
  swatch: string
  tone: string
  detail: string
  level: ConfidenceLevel | undefined
  ready: boolean
  onRate: (level: ConfidenceLevel) => void
}

function TopicRow({ testId, topicId, title, swatch, tone, detail, level, ready, onRate }: TopicRowProps) {
  return (
    <li data-testid={testId} data-topic-id={topicId} data-confidence={tone} className="flex items-center gap-3 py-2">
      <span aria-hidden className={cn('size-2.5 shrink-0 rounded-full', swatch)} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-foreground" title={title}>
          {title}
        </span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </span>
      <ConfidenceRater topicTitle={title} level={level} ready={ready} onRate={onRate} />
    </li>
  )
}
