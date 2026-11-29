import { describe, expect, it } from 'vitest'
import { isDragState, isFullResync, liveOverrides, resolvePositions, type LocalOverride } from './map-drag'
import type { TopicNode } from './map-shapes'

const node = (id: string, x: number, y: number): TopicNode => ({ id, topicId: `t-${id}`, x, y, width: 200, height: 72 })

describe('resolvePositions', () => {
  const overrides = new Map<string, LocalOverride>([['a', { x: 300, y: 300, baseX: 0, baseY: 0 }]])

  it('shows my committed move while the stored position is still the one I saw', () => {
    expect(resolvePositions([node('a', 0, 0)], overrides, new Map())[0]).toMatchObject({ x: 300, y: 300 })
  })

  it("drops my override once a peer's move changes the stored position", () => {
    expect(resolvePositions([node('a', 50, 50)], overrides, new Map())[0]).toMatchObject({ x: 50, y: 50 })
  })

  it('an active drag wins over both', () => {
    const drags = new Map([['a', { x: 9, y: 9 }]])
    expect(resolvePositions([node('a', 0, 0)], overrides, drags)[0]).toMatchObject({ x: 9, y: 9 })
  })
})

describe('liveOverrides', () => {
  it('keeps only overrides whose node exists and still sits at its base', () => {
    const o = new Map<string, LocalOverride>([
      ['a', { x: 1, y: 1, baseX: 0, baseY: 0 }],
      ['b', { x: 1, y: 1, baseX: 0, baseY: 0 }],
      ['gone', { x: 1, y: 1, baseX: 0, baseY: 0 }],
    ])
    expect([...liveOverrides([node('a', 0, 0), node('b', 5, 5)], o).keys()]).toEqual(['a'])
  })
})

describe('isDragState', () => {
  it('accepts a well-formed drag and rejects anything else', () => {
    expect(isDragState({ shapeId: 's', x: 1, y: 2 })).toBe(true)
    expect(isDragState(null)).toBe(false)
    expect(isDragState({ shapeId: 's', x: 'nope', y: 2 })).toBe(false)
  })
})

describe('isFullResync', () => {
  it('is true only when every shape object was replaced', () => {
    const a = { id: 'a' }
    const b = { id: 'b' }
    expect(isFullResync([a, b], [{ ...a }, { ...b }])).toBe(true)
    expect(isFullResync([a, b], [a, { ...b }])).toBe(false) // a peer's move
    expect(isFullResync([a], [a, b])).toBe(false) // an add
    expect(isFullResync([], [a])).toBe(false) // first load: nothing to clear
  })
})
