import { describe, expect, it } from 'vitest'
import type { OutlineBlock } from '../schemas/sessions-schema'
import {
  blockRemainingMs,
  currentBlock,
  resultsRows,
  topicAccuracy,
  type AnswerRow,
  type QuestionRow,
} from './session'

const MIN = 60_000

describe('blockRemainingMs', () => {
  it('is null before the block starts', () => {
    expect(blockRemainingMs(null, 10, 1_000)).toBeNull()
  })

  it('counts down from the block length', () => {
    expect(blockRemainingMs(1_000, 10, 1_000)).toBe(10 * MIN)
    expect(blockRemainingMs(1_000, 10, 1_000 + 3 * MIN)).toBe(7 * MIN)
  })

  it('clamps at 0 once the block is over', () => {
    expect(blockRemainingMs(0, 10, 10 * MIN)).toBe(0)
    expect(blockRemainingMs(0, 10, 99 * MIN)).toBe(0)
  })
})

describe('currentBlock', () => {
  const outline: OutlineBlock[] = [
    { topicId: 't1', goal: 'g', activity: 'a', minutes: 20 },
    { topicId: 't2', goal: 'g', activity: 'a', minutes: 10 },
  ]

  it('returns the block at the index', () => {
    expect(currentBlock(outline, 1)).toBe(outline[1])
  })

  it('is null with no outline, an empty one, or an out-of-range index', () => {
    expect(currentBlock(null, 0)).toBeNull()
    expect(currentBlock([], 0)).toBeNull()
    expect(currentBlock(outline, 2)).toBeNull()
    expect(currentBlock(outline, -1)).toBeNull()
    expect(currentBlock(outline, 0.5)).toBeNull()
  })
})

const question = (recordId: string, topicId: string, phase: 'pre' | 'post', correctIndex = 2): QuestionRow => ({
  recordId,
  data: { topicId, phase, correctIndex },
})
const answer = (recordId: string, questionId: string, userId: string, choiceIndex: number): AnswerRow => ({
  recordId,
  data: { questionId, userId, choiceIndex },
})

const questions = [
  question('p1', 't1', 'pre'),
  question('p2', 't1', 'pre'),
  question('p3', 't2', 'pre'),
  question('p4', 't3', 'pre'), // nobody answers this one
  question('o1', 't1', 'post'),
  question('o2', 't2', 'post'),
]
const answers = [
  answer('a1', 'p1', 'alice', 2), // right
  answer('a2', 'p2', 'alice', 0), // wrong
  answer('a3', 'p1', 'bob', 2), // right
  answer('a4', 'p3', 'bob', 1), // wrong
  answer('a5', 'o1', 'alice', 2), // right (post)
  answer('a6', 'o2', 'bob', 2), // right (post)
  answer('a7', 'deleted-q', 'alice', 2), // unknown question
]

describe('topicAccuracy', () => {
  it('scores the group from correctIndex, per topic, for one phase only', () => {
    const acc = topicAccuracy(questions, answers, 'pre')
    expect(acc.get('t1')).toEqual({ correct: 2, answered: 3, rate: 2 / 3 })
    expect(acc.get('t2')).toEqual({ correct: 0, answered: 1, rate: 0 })
  })

  it('gives an unanswered topic a null rate, not 0', () => {
    expect(topicAccuracy(questions, answers, 'pre').get('t3')).toEqual({ correct: 0, answered: 0, rate: null })
  })

  it('filters to one member', () => {
    const acc = topicAccuracy(questions, answers, 'pre', 'alice')
    expect(acc.get('t1')).toEqual({ correct: 1, answered: 2, rate: 0.5 })
    expect(acc.get('t2')).toEqual({ correct: 0, answered: 0, rate: null })
  })

  it('skips answers to unknown questions and has no entry for topics without questions', () => {
    const acc = topicAccuracy(questions, answers, 'post')
    expect([...acc.keys()].sort()).toEqual(['t1', 't2'])
    expect(acc.get('t1')).toEqual({ correct: 1, answered: 1, rate: 1 })
    expect(topicAccuracy([], answers, 'pre').size).toBe(0)
  })
})

describe('resultsRows', () => {
  it('puts topicOrder first, then other topics with questions, with group and my pre/post', () => {
    const rows = resultsRows(questions, answers, 'alice', ['t2', 'not-a-topic'])
    expect(rows.map((r) => r.topicId)).toEqual(['t2', 't1', 't3'])
    expect(rows[1]).toEqual({
      topicId: 't1',
      groupPre: { correct: 2, answered: 3, rate: 2 / 3 },
      groupPost: { correct: 1, answered: 1, rate: 1 },
      mePre: { correct: 1, answered: 2, rate: 0.5 },
      mePost: { correct: 1, answered: 1, rate: 1 },
    })
    // t3 has no post questions and alice didn't answer it.
    expect(rows[2]).toEqual({
      topicId: 't3',
      groupPre: { correct: 0, answered: 0, rate: null },
      groupPost: { correct: 0, answered: 0, rate: null },
      mePre: { correct: 0, answered: 0, rate: null },
      mePost: { correct: 0, answered: 0, rate: null },
    })
  })

  it('is empty with no questions', () => {
    expect(resultsRows([], answers, 'alice', ['t1'])).toEqual([])
  })
})
