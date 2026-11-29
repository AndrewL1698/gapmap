/**
 * Drag positions for the map (DECISIONS D25).
 *
 * - While a node is dragged, its live position travels over presence
 *   (`state.drag`), not the canvas: every `moveShape` is its own undo entry
 *   in the CanvasRoom, so the drag commits once, on pointer-up.
 * - The CanvasRoom never echoes a move back to the peer who sent it, and the
 *   client hook doesn't apply it locally either. So the mover keeps a local
 *   override until the stored position changes from the one it saw (a peer
 *   moved the node, or a resync arrived).
 */

import type { TopicNode } from './map-shapes'

export interface Point {
  x: number
  y: number
}

/** A move I committed that my own `shapes` will never reflect. */
export interface LocalOverride extends Point {
  /** The stored position when I committed; once it differs, the override is stale. */
  baseX: number
  baseY: number
}

/** The presence state a member publishes while dragging. */
export interface DragState {
  shapeId: string
  x: number
  y: number
}

export function isDragState(v: unknown): v is DragState {
  if (!v || typeof v !== 'object') return false
  const d = v as Record<string, unknown>
  return typeof d.shapeId === 'string' && Number.isFinite(d.x) && Number.isFinite(d.y)
}

/** Overrides whose node still exists and still sits at the base position. */
export function liveOverrides(
  nodes: TopicNode[],
  overrides: ReadonlyMap<string, LocalOverride>,
): Map<string, LocalOverride> {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const live = new Map<string, LocalOverride>()
  for (const [id, o] of overrides) {
    const n = byId.get(id)
    if (n && n.x === o.baseX && n.y === o.baseY) live.set(id, o)
  }
  return live
}

/**
 * Where to draw each node: an active drag (mine or a peer's) first, then my
 * committed-but-unechoed move, then the stored position.
 */
export function resolvePositions(
  nodes: TopicNode[],
  overrides: ReadonlyMap<string, LocalOverride>,
  drags: ReadonlyMap<string, Point>,
): TopicNode[] {
  return nodes.map((n) => {
    const drag = drags.get(n.id)
    if (drag) return { ...n, x: drag.x, y: drag.y }
    const o = overrides.get(n.id)
    if (o && n.x === o.baseX && n.y === o.baseY) return { ...n, x: o.x, y: o.y }
    return n
  })
}

/**
 * Whether `next` is a full `CANVAS_SHAPES` resync of `prev` (sent on connect
 * and after any undo/redo of a move). The hook replaces every shape object
 * on a resync, but keeps the untouched objects on an add, a delete or a
 * peer's move. After a resync, `shapes` holds the server's truth, including
 * my own committed moves, so my overrides can go.
 */
export function isFullResync(prev: readonly object[], next: readonly object[]): boolean {
  if (prev.length === 0 || next.length === 0) return false
  const old = new Set(prev)
  return next.every((s) => !old.has(s))
}
