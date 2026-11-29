import { describe, expect, it } from 'vitest'
import { layoutTopics, planPlacement, renderableMap, type ShapeLike } from './map-shapes'

const shape = (over: Partial<ShapeLike>): ShapeLike => ({
  id: 's', type: 'topic', x: 0, y: 0, width: 200, height: 72, props: {}, createdAt: '2026-11-28T00:00:00Z', ...over,
})

describe('layoutTopics', () => {
  it('puts one column per week in week order, unknown week last, rows in given order', () => {
    const shapes = layoutTopics([
      { topicId: 'b', week: 2 },
      { topicId: 'x', week: null },
      { topicId: 'a1', week: 1 },
      { topicId: 'a2', week: 1 },
    ])
    const at = Object.fromEntries(shapes.map((s) => [s.props.topicId, [s.x, s.y]]))
    expect(at).toEqual({ a1: [40, 40], a2: [40, 160], b: [300, 40], x: [560, 40] })
    expect(shapes.every((s) => s.type === 'topic' && s.width === 200 && s.height === 72)).toBe(true)
  })

  it('wraps into a new band after three week columns', () => {
    const shapes = layoutTopics(Array.from({ length: 7 }, (_, i) => ({ topicId: `t${i}`, week: i + 1 })))
    const t3 = shapes.find((s) => s.props.topicId === 't3')!
    expect([t3.x, t3.y]).toEqual([40, 40 + 120 + 60])
  })
})

describe('planPlacement', () => {
  const generated = {
    topics: [{ topicId: 'a', week: 1 }, { topicId: 'b', week: 2 }],
    edges: [{ fromTopicId: 'a', toTopicId: 'b', kind: 'related' as const }],
  }

  it('places everything on an empty canvas', () => {
    expect(planPlacement([], generated).map((s) => s.type)).toEqual(['topic', 'topic', 'edge'])
  })

  it('is idempotent: skips placed topics and existing edges (related edges in either direction)', () => {
    const existing = [
      shape({ id: '1', props: { topicId: 'a' } }),
      shape({ id: '2', type: 'edge', props: { fromTopicId: 'b', toTopicId: 'a', kind: 'related' } }),
    ]
    const plan = planPlacement(existing, generated)
    expect(plan).toHaveLength(1)
    expect(plan[0].props).toEqual({ topicId: 'b' })
  })
})

describe('renderableMap', () => {
  it('skips orphans, keeps the oldest duplicate, draws edges only between drawn nodes', () => {
    const shapes = [
      shape({ id: 'n-a-new', props: { topicId: 'a' }, createdAt: '2026-11-28T00:00:05Z' }),
      shape({ id: 'n-a-old', props: { topicId: 'a' }, createdAt: '2026-11-28T00:00:01Z' }),
      shape({ id: 'n-b', props: { topicId: 'b' } }),
      shape({ id: 'n-gone', props: { topicId: 'deleted' } }),
      shape({ id: 'e1', type: 'edge', props: { fromTopicId: 'a', toTopicId: 'b', kind: 'prerequisite' } }),
      shape({ id: 'e2', type: 'edge', props: { fromTopicId: 'a', toTopicId: 'deleted', kind: 'related' } }),
      shape({ id: 'junk', type: 'edge', props: { fromTopicId: 'a', toTopicId: 'b', kind: 'weird' } }),
    ]
    const r = renderableMap(shapes, new Set(['a', 'b']))
    expect(r.nodes.map((n) => n.id).sort()).toEqual(['n-a-old', 'n-b'])
    expect(r.duplicateNodeIds).toEqual(['n-a-new'])
    expect(r.edges.map((e) => e.id)).toEqual(['e1'])
  })
})
