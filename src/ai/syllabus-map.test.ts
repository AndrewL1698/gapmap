import { describe, expect, it } from 'vitest'
import { SyllabusMapSchema, checkSyllabusMap, resolveMap, type SyllabusMap } from './syllabus-map'

function topics(n: number): SyllabusMap['topics'] {
  return Array.from({ length: n }, (_, i) => ({ key: `t${i}`, title: `Topic ${i}`, summary: '', week: i + 1 }))
}

function map(overrides: Partial<SyllabusMap> = {}): SyllabusMap {
  return { topics: topics(8), edges: [], assessments: [], ...overrides }
}

describe('SyllabusMapSchema', () => {
  it('rejects fewer than 8 or more than 15 topics', () => {
    expect(SyllabusMapSchema.safeParse(map({ topics: topics(7) })).success).toBe(false)
    expect(SyllabusMapSchema.safeParse(map({ topics: topics(16) })).success).toBe(false)
    expect(SyllabusMapSchema.safeParse(map({ topics: topics(15) })).success).toBe(true)
  })

  it('rejects a malformed date and a bad key', () => {
    const badDate = map({ assessments: [{ title: 'Prelim', date: 'Oct 13', topicKeys: [] }] })
    expect(SyllabusMapSchema.safeParse(badDate).success).toBe(false)
    const badKey = map({ topics: [...topics(7), { key: 'Has Spaces', title: 'x', summary: '', week: null }] })
    expect(SyllabusMapSchema.safeParse(badKey).success).toBe(false)
  })
})

describe('checkSyllabusMap', () => {
  it('fails on duplicate topic keys', () => {
    const t = topics(8)
    t[7] = { ...t[7], key: 't0' }
    expect(checkSyllabusMap(map({ topics: t }))).toMatch(/duplicate/)
    expect(checkSyllabusMap(map())).toBeNull()
  })
})

describe('resolveMap', () => {
  it('drops dangling, self and duplicate edges', () => {
    const r = resolveMap(
      map({
        edges: [
          { from: 't0', to: 't1', kind: 'prerequisite' },
          { from: 't0', to: 't1', kind: 'prerequisite' }, // duplicate
          { from: 't0', to: 'nope', kind: 'prerequisite' }, // dangling
          { from: 't2', to: 't2', kind: 'related' }, // self
          { from: 't2', to: 't3', kind: 'related' },
          { from: 't3', to: 't2', kind: 'related' }, // same undirected edge
          { from: 't1', to: 't0', kind: 'prerequisite' }, // other direction: kept
          { from: 't0', to: 't1', kind: 'related' }, // different kind: kept
        ],
      }),
    )
    expect(r.edges).toEqual([
      { from: 't0', to: 't1', kind: 'prerequisite' },
      { from: 't2', to: 't3', kind: 'related' },
      { from: 't1', to: 't0', kind: 'prerequisite' },
      { from: 't0', to: 't1', kind: 'related' },
    ])
  })

  it('drops unknown and repeated assessment topic keys', () => {
    const r = resolveMap(
      map({ assessments: [{ title: 'Final', date: '2026-12-14', topicKeys: ['t1', 'ghost', 't1', 't2'] }] }),
    )
    expect(r.assessments[0].topicKeys).toEqual(['t1', 't2'])
  })
})
