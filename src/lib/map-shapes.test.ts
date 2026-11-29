import { describe, expect, it } from 'vitest'
import {
  canConnect,
  clampToCanvas,
  edgeShapesTouching,
  layoutTopics,
  placementSpot,
  planPlacement,
  renderableMap,
  unplacedTopicIds,
  type ShapeLike,
} from './map-shapes'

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

describe('editing helpers', () => {
  const edges = [
    shape({ id: 'e1', type: 'edge', props: { fromTopicId: 'a', toTopicId: 'b', kind: 'related' } }),
    shape({ id: 'e2', type: 'edge', props: { fromTopicId: 'b', toTopicId: 'c', kind: 'prerequisite' } }),
  ]

  it('canConnect refuses self-edges and duplicates (related in either direction)', () => {
    expect(canConnect(edges, 'a', 'a', 'related')).toBe(false)
    expect(canConnect(edges, 'b', 'a', 'related')).toBe(false)
    expect(canConnect(edges, 'b', 'c', 'prerequisite')).toBe(false)
    expect(canConnect(edges, 'c', 'b', 'prerequisite')).toBe(true)
    expect(canConnect(edges, 'a', 'b', 'prerequisite')).toBe(true)
  })

  it('edgeShapesTouching finds edges at either end', () => {
    expect(edgeShapesTouching(edges, 'b')).toEqual(['e1', 'e2'])
    expect(edgeShapesTouching(edges, 'z')).toEqual([])
  })

  it('unplacedTopicIds lists topics with no drawn node', () => {
    const nodes = [{ id: 'n', topicId: 'a', x: 0, y: 0, width: 200, height: 72 }]
    expect(unplacedTopicIds(['a', 'b'], nodes)).toEqual(['b'])
  })

  it('placementSpot centres in the view and steps off an occupied spot', () => {
    const view = { x: 100, y: 100, width: 600, height: 400 }
    const first = placementSpot(view, [])
    expect(first).toEqual({ x: 300, y: 264 })
    // A node half-covering the centre spot pushes the new one clear of it (3 diagonal steps clear its bottom edge plus the gap).
    const second = placementSpot(view, [{ id: 'n', topicId: 'a', x: 250, y: 230, width: 200, height: 72 }])
    expect(second).toEqual({ x: 300 + 3 * 24, y: 264 + 3 * 24 })
    expect(clampToCanvas(-5.4, 3.6)).toEqual({ x: 0, y: 4 })
  })
})
