/**
 * Group confidence, worked out from `confidence` rows on the client and never
 * stored (ARCHITECTURE §3 "Derived values"). Pure, so it's unit-tested.
 *
 * - Group confidence(topic) = mean `level` over that topic's rows.
 * - A topic with no rows is **unrated**: grey, and out of the ranking. Never red.
 * - Rows for topics that no longer exist are skipped: *Delete for good* can't
 *   remove other members' `'own'` rows (DECISIONS D29).
 * - The schema can't range-check a number, so a level other than 0/1/2 is skipped.
 */

import type { ConfidenceLevel } from '../schemas/confidence-schema'
import type { Accuracy } from './session'

export type ConfidenceColor = 'unrated' | 'red' | 'yellow' | 'green'

export interface TopicConfidence {
  mean: number
  raters: number
}

export interface RatingRow {
  recordId: string
  data: { topicId: string; userId: string; level: number }
}

export const LEVELS: readonly { level: ConfidenceLevel; color: Exclude<ConfidenceColor, 'unrated'>; label: string }[] =
  [
    { level: 0, color: 'red', label: 'not confident' },
    { level: 1, color: 'yellow', label: 'somewhat confident' },
    { level: 2, color: 'green', label: 'confident' },
  ]

export function isLevel(v: unknown): v is ConfidenceLevel {
  return v === 0 || v === 1 || v === 2
}

export function aggregateConfidence(
  rows: readonly RatingRow[],
  topicIds: ReadonlySet<string>,
): Map<string, TopicConfidence> {
  const sums = new Map<string, { sum: number; raters: number }>()
  for (const { data } of rows) {
    if (!topicIds.has(data.topicId) || !isLevel(data.level)) continue
    const s = sums.get(data.topicId) ?? { sum: 0, raters: 0 }
    s.sum += data.level
    s.raters += 1
    sums.set(data.topicId, s)
  }
  return new Map([...sums].map(([id, s]) => [id, { mean: s.sum / s.raters, raters: s.raters }]))
}

/** Thresholds from ARCHITECTURE §3: < 0.67 red, < 1.34 yellow, else green. */
export function confidenceColor(mean: number | null | undefined): ConfidenceColor {
  if (mean == null) return 'unrated'
  if (mean < 0.67) return 'red'
  if (mean < 1.34) return 'yellow'
  return 'green'
}

export interface WeakestTopics {
  /** Rated topics, weakest first. */
  ranked: { topicId: string; mean: number; raters: number }[]
  /** Topics nobody has rated, in the order given. */
  unrated: string[]
}

/** Rated topics by mean ascending; ties: fewer raters first, then title. */
export function weakestTopics(
  topics: ReadonlyMap<string, { title: string }>,
  agg: ReadonlyMap<string, TopicConfidence>,
): WeakestTopics {
  const ranked: WeakestTopics['ranked'] = []
  const unrated: string[] = []
  for (const topicId of topics.keys()) {
    const c = agg.get(topicId)
    if (c) ranked.push({ topicId, ...c })
    else unrated.push(topicId)
  }
  ranked.sort(
    (a, b) =>
      a.mean - b.mean ||
      a.raters - b.raters ||
      (topics.get(a.topicId)?.title ?? '').localeCompare(topics.get(b.topicId)?.title ?? ''),
  )
  return { ranked, unrated }
}

export interface MyRating {
  recordId: string
  level: ConfidenceLevel
}

/** My own rating per topic (at most one row each, by `uniqueOn`). */
export function myRatings(rows: readonly RatingRow[], userId: string | null | undefined): Map<string, MyRating> {
  const mine = new Map<string, MyRating>()
  if (!userId) return mine
  for (const r of rows) {
    if (r.data.userId === userId && isLevel(r.data.level)) {
      mine.set(r.data.topicId, { recordId: r.recordId, level: r.data.level })
    }
  }
  return mine
}

/** "avg 1.0 · 2 rated" style summary for tooltips and the sidebar. */
export function describeConfidence(c: TopicConfidence | undefined): string {
  if (!c) return 'Unrated'
  return `${confidenceColor(c.mean)} · avg ${c.mean.toFixed(1)} · ${c.raters} rated`
}

/**
 * The rating a test accuracy suggests (stretch 1, DECISIONS D35): under 50%
 * red, under 80% yellow, otherwise green. Null when nothing was answered.
 */
export function levelFromAccuracy(rate: number | null | undefined): ConfidenceLevel | null {
  if (rate == null || Number.isNaN(rate)) return null
  if (rate < 0.5) return 0
  if (rate < 0.8) return 1
  return 2
}

export interface RatingUpdate {
  topicId: string
  /** My current level, or null when I haven't rated the topic. */
  from: ConfidenceLevel | null
  to: ConfidenceLevel
  correct: number
  answered: number
}

/**
 * The changes to MY ratings that my post-test accuracy suggests. Skips topics
 * I didn't answer, topics deleted since (D29), and topics already at the
 * suggested level. Only my own rows are ever touched (`update: 'own'`, D3).
 */
export function ratingUpdatesFromTest(
  myAccuracy: ReadonlyMap<string, Accuracy>,
  mine: ReadonlyMap<string, MyRating>,
  liveTopicIds: ReadonlySet<string>,
): RatingUpdate[] {
  const out: RatingUpdate[] = []
  for (const [topicId, acc] of myAccuracy) {
    if (!liveTopicIds.has(topicId) || acc.answered === 0) continue
    const to = levelFromAccuracy(acc.rate)
    if (to === null) continue
    const from = mine.get(topicId)?.level ?? null
    if (from === to) continue
    out.push({ topicId, from, to, correct: acc.correct, answered: acc.answered })
  }
  return out
}
