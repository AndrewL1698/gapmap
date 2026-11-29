import { describe, expect, it } from 'vitest'
import type { OutlineBlock } from '../schemas/sessions-schema'
import {
  OutlineSchema,
  checkOutline,
  cleanOutline,
  normaliseMinutes,
  outlinePrompt,
  type OutlineOut,
} from './study-outline'

function block(topicId: string, minutes: number): OutlineBlock {
  return { topicId, goal: `Goal ${topicId}`, activity: `Activity ${topicId}`, minutes }
}
const blocks = (mins: number[]) => mins.map((m, i) => block(`t${i}`, m))
const sum = (bs: OutlineBlock[]) => bs.reduce((a, b) => a + b.minutes, 0)

describe('OutlineSchema', () => {
  it('rejects bad minutes and an empty outline', () => {
    expect(OutlineSchema.safeParse({ blocks: blocks([10]) }).success).toBe(true)
    expect(OutlineSchema.safeParse({ blocks: blocks([2]) }).success).toBe(false)
    expect(OutlineSchema.safeParse({ blocks: blocks([61]) }).success).toBe(false)
    expect(OutlineSchema.safeParse({ blocks: blocks([10.5]) }).success).toBe(false)
    expect(OutlineSchema.safeParse({ blocks: [] }).success).toBe(false)
  })
})

describe('checkOutline', () => {
  const known = new Set(['t0'])
  it('passes when at least one block names a known topic', () => {
    expect(checkOutline({ blocks: [block('nope', 10), block('t0', 10)] }, known)).toBeNull()
  })
  it('fails when no block does', () => {
    expect(checkOutline({ blocks: [block('nope', 10), block('t9', 10)] }, known)).toMatch(/no block/)
  })
})

describe('normaliseMinutes', () => {
  const cases: [string, number[]][] = [
    ['equal thirds', [7, 7, 7]],
    ['a single block', [3]],
    ['many small blocks', [3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3]],
    ['a big skew', [60, 3, 3, 3]],
    ['tiny first block, huge rest', [3, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60]],
    ['already exact', [15, 10, 5]],
  ]
  for (const [name, mins] of cases) {
    for (const duration of [30, 60, 90]) {
      it(`${name} sums to ${duration}, keeps order and >= 1 each`, () => {
        const input = blocks(mins)
        const out = normaliseMinutes(input, duration)
        expect(sum(out)).toBe(duration)
        expect(out.map((b) => b.topicId)).toEqual(input.map((b) => b.topicId))
        for (const b of out) {
          expect(Number.isInteger(b.minutes)).toBe(true)
          expect(b.minutes).toBeGreaterThanOrEqual(1)
        }
      })
    }
  }

  it('scales proportionally with the remainder on block 0', () => {
    expect(normaliseMinutes(blocks([7, 7, 7]), 30).map((b) => b.minutes)).toEqual([10, 10, 10])
    expect(normaliseMinutes(blocks([3]), 60).map((b) => b.minutes)).toEqual([60])
    // 20/3 each rounds to 7; the -1 goes on block 0.
    expect(normaliseMinutes(blocks([5, 5, 5]), 20).map((b) => b.minutes)).toEqual([6, 7, 7])
  })

  it('takes excess from the largest other block when block 0 would drop below 1', () => {
    const out = normaliseMinutes(blocks([1, 1000, 1000]), 30)
    expect(sum(out)).toBe(30)
    expect(out[0].minutes).toBe(1)
  })

  it('returns [] for no blocks and does not mutate the input', () => {
    expect(normaliseMinutes([], 30)).toEqual([])
    const input = blocks([7, 7, 7])
    const snapshot = structuredClone(input)
    normaliseMinutes(input, 30)
    expect(input).toEqual(snapshot)
  })
})

describe('cleanOutline', () => {
  it('drops unknown topics, keeps model order and normalises', () => {
    const value: OutlineOut = { blocks: [block('b', 20), block('nope', 30), block('a', 10)] }
    const out = cleanOutline(value, new Set(['a', 'b']), 60)
    expect(out).toEqual([
      { topicId: 'b', goal: 'Goal b', activity: 'Activity b', minutes: 40 },
      { topicId: 'a', goal: 'Goal a', activity: 'Activity a', minutes: 20 },
    ])
  })
})

describe('outlinePrompt', () => {
  it('lists every topic, marks unrated and unanswered, and states the length', () => {
    const p = outlinePrompt(
      [
        { topicId: 'abc', title: 'Recursion', confidenceMean: 2 / 3, raters: 3, preAccuracy: 0.4, preAnswers: 5 },
        { topicId: 'def', title: 'Graphs', confidenceMean: null, raters: 0, preAccuracy: null, preAnswers: 0 },
      ],
      60,
    )
    expect(p).toContain('topicId: abc')
    expect(p).toContain('topicId: def')
    expect(p).toContain('0.67 of 2 (3 raters)')
    expect(p).toContain('40% (5 answers)')
    expect(p).toContain('group confidence: unrated')
    expect(p).toContain('pre-test accuracy: no answers')
    expect(p).toContain('60 minutes')
  })
})
