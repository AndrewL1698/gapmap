import { describe, expect, it } from 'vitest'
import { aggregateConfidence, confidenceColor, myRatings, weakestTopics, type RatingRow } from './confidence'

let n = 0
const row = (topicId: string, userId: string, level: number): RatingRow => ({
  recordId: `r${++n}`,
  data: { topicId, userId, level },
})

describe('confidenceColor', () => {
  it('is grey for unrated, never red', () => {
    expect(confidenceColor(null)).toBe('unrated')
    expect(confidenceColor(undefined)).toBe('unrated')
  })

  it('matches the ARCHITECTURE §3 thresholds at the boundaries', () => {
    expect(confidenceColor(0)).toBe('red')
    expect(confidenceColor(0.66)).toBe('red')
    expect(confidenceColor(0.67)).toBe('yellow')
    expect(confidenceColor(1.33)).toBe('yellow')
    expect(confidenceColor(1.34)).toBe('green')
    expect(confidenceColor(2)).toBe('green')
  })

  it('reads two-member and three-member means as expected', () => {
    expect(confidenceColor(2 / 3)).toBe('red') // red, red, green
    expect(confidenceColor(4 / 3)).toBe('yellow') // red, green, green
    expect(confidenceColor(5 / 3)).toBe('green')
  })
})

describe('aggregateConfidence', () => {
  const topics = new Set(['x', 'y'])

  it('averages one row per member: red + green is yellow', () => {
    const agg = aggregateConfidence([row('x', 'alice', 0), row('x', 'bob', 2)], topics)
    expect(agg.get('x')).toEqual({ mean: 1, raters: 2 })
    expect(confidenceColor(agg.get('x')?.mean)).toBe('yellow')
  })

  it('leaves unrated topics out', () => {
    const agg = aggregateConfidence([row('x', 'alice', 1)], topics)
    expect(agg.has('y')).toBe(false)
  })

  it('skips rows for deleted topics and out-of-range levels', () => {
    const agg = aggregateConfidence([row('gone', 'alice', 0), row('x', 'alice', 7), row('x', 'bob', 2)], topics)
    expect(agg.has('gone')).toBe(false)
    expect(agg.get('x')).toEqual({ mean: 2, raters: 1 })
  })
})

describe('weakestTopics', () => {
  const topics = new Map([
    ['a', { title: 'Alpha' }],
    ['b', { title: 'Beta' }],
    ['c', { title: 'Gamma' }],
    ['d', { title: 'Delta' }],
  ])

  it('ranks rated topics weakest first and counts the unrated', () => {
    const agg = aggregateConfidence(
      [row('a', 'u1', 2), row('b', 'u1', 0), row('c', 'u1', 1)],
      new Set(topics.keys()),
    )
    const w = weakestTopics(topics, agg)
    expect(w.ranked.map((r) => r.topicId)).toEqual(['b', 'c', 'a'])
    expect(w.unrated).toEqual(['d'])
  })

  it('breaks ties by fewer raters first, then by title', () => {
    const agg = aggregateConfidence(
      [row('a', 'u1', 1), row('a', 'u2', 1), row('b', 'u1', 1), row('c', 'u1', 1)],
      new Set(topics.keys()),
    )
    // b (Beta) and c (Gamma) have 1 rater; a has 2.
    expect(weakestTopics(topics, agg).ranked.map((r) => r.topicId)).toEqual(['b', 'c', 'a'])
  })
})

describe('myRatings', () => {
  it('keeps only my rows, keyed by topic', () => {
    const rows = [row('x', 'alice', 0), row('x', 'bob', 2), row('y', 'alice', 2)]
    const mine = myRatings(rows, 'alice')
    expect([...mine.keys()]).toEqual(['x', 'y'])
    expect(mine.get('x')?.level).toBe(0)
    expect(myRatings(rows, null).size).toBe(0)
  })
})
