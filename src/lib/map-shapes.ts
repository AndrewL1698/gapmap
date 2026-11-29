/**
 * The map's canvas vocabulary and pure layout helpers (ARCHITECTURE §4).
 *
 * The canvas holds layout only (DECISIONS D2): a topic node carries just its
 * `topicId`, and an edge carries the two topic ids and its kind. Titles come
 * from `topics` records and colours from `confidence` rows.
 */

export const NODE_WIDTH = 200
export const NODE_HEIGHT = 72
const COL_STEP = 260
const ROW_STEP = 120
const ORIGIN = 40
/** Week columns per band before wrapping, so a 14-week course isn't one long strip. */
const COLUMNS_PER_BAND = 3
const BAND_GAP = 60

export type EdgeKind = 'prerequisite' | 'related'

/** Minimal shape view, so helpers work on `CanvasShapeClient` and test fixtures alike. */
export interface ShapeLike {
  id: string
  type: string
  x: number
  y: number
  width: number
  height: number
  props: Record<string, unknown>
  createdAt: string
}

export interface NewShape {
  type: string
  x: number
  y: number
  width: number
  height: number
  props: Record<string, unknown>
}

export interface TopicNode {
  id: string
  topicId: string
  x: number
  y: number
  width: number
  height: number
}

export interface MapEdge {
  id: string
  fromTopicId: string
  toTopicId: string
  kind: EdgeKind
}

export function topicNodeShape(topicId: string, x: number, y: number): NewShape {
  return { type: 'topic', x, y, width: NODE_WIDTH, height: NODE_HEIGHT, props: { topicId } }
}

export function edgeShape(fromTopicId: string, toTopicId: string, kind: EdgeKind): NewShape {
  return { type: 'edge', x: 0, y: 0, width: 0, height: 0, props: { fromTopicId, toTopicId, kind } }
}

function asTopicNode(s: ShapeLike): TopicNode | null {
  if (s.type !== 'topic' || typeof s.props.topicId !== 'string') return null
  return { id: s.id, topicId: s.props.topicId, x: s.x, y: s.y, width: s.width, height: s.height }
}

function asEdge(s: ShapeLike): MapEdge | null {
  const { fromTopicId, toTopicId, kind } = s.props
  if (s.type !== 'edge' || typeof fromTopicId !== 'string' || typeof toTopicId !== 'string') return null
  if (kind !== 'prerequisite' && kind !== 'related') return null
  return { id: s.id, fromTopicId, toTopicId, kind }
}

function edgeIdentity(e: { fromTopicId: string; toTopicId: string; kind: EdgeKind }): string {
  return e.kind === 'related'
    ? `related:${[e.fromTopicId, e.toTopicId].sort().join('|')}`
    : `prerequisite:${e.fromTopicId}|${e.toTopicId}`
}

/**
 * Initial positions: one column per week in week order (unknown week last),
 * rows in the given (AI teaching) order, wrapping every few columns into a
 * new band.
 */
export function layoutTopics(topics: { topicId: string; week: number | null }[]): NewShape[] {
  const columnKeys = [...new Set(topics.map((t) => t.week))].sort((a, b) => {
    if (a === null) return 1
    if (b === null) return -1
    return a - b
  })
  const columns = columnKeys.map((week) => topics.filter((t) => t.week === week))

  const shapes: NewShape[] = []
  let bandTop = ORIGIN
  for (let start = 0; start < columns.length; start += COLUMNS_PER_BAND) {
    const band = columns.slice(start, start + COLUMNS_PER_BAND)
    const tallest = Math.max(...band.map((c) => c.length))
    band.forEach((column, i) => {
      column.forEach((t, row) => {
        shapes.push(topicNodeShape(t.topicId, ORIGIN + i * COL_STEP, bandTop + row * ROW_STEP))
      })
    })
    bandTop += tallest * ROW_STEP + BAND_GAP
  }
  return shapes
}

/**
 * Shapes to add for a freshly generated map, skipping topics that already
 * have a node and edges that already exist, so placing twice is harmless.
 */
export function planPlacement(
  existing: ShapeLike[],
  generated: {
    topics: { topicId: string; week: number | null }[]
    edges: { fromTopicId: string; toTopicId: string; kind: EdgeKind }[]
  },
): NewShape[] {
  const placed = new Set(existing.map(asTopicNode).flatMap((n) => (n ? [n.topicId] : [])))
  const existingEdges = new Set(existing.map(asEdge).flatMap((e) => (e ? [edgeIdentity(e)] : [])))

  const nodes = layoutTopics(generated.topics).filter((s) => !placed.has(s.props.topicId as string))
  const edges = generated.edges
    .filter((e) => !existingEdges.has(edgeIdentity(e)))
    .map((e) => edgeShape(e.fromTopicId, e.toTopicId, e.kind))
  return [...nodes, ...edges]
}

/**
 * What to draw: nodes whose topic still exists (the oldest one when a race
 * placed a topic twice) and edges whose two ends are both drawn.
 */
export function renderableMap(
  shapes: ShapeLike[],
  topicIds: ReadonlySet<string>,
): { nodes: TopicNode[]; edges: MapEdge[]; duplicateNodeIds: string[] } {
  const byTopic = new Map<string, { node: TopicNode; createdAt: string }>()
  const duplicateNodeIds: string[] = []
  for (const s of shapes) {
    const node = asTopicNode(s)
    if (!node || !topicIds.has(node.topicId)) continue
    const current = byTopic.get(node.topicId)
    if (!current) {
      byTopic.set(node.topicId, { node, createdAt: s.createdAt })
    } else if (s.createdAt < current.createdAt) {
      duplicateNodeIds.push(current.node.id)
      byTopic.set(node.topicId, { node, createdAt: s.createdAt })
    } else {
      duplicateNodeIds.push(node.id)
    }
  }
  const nodes = [...byTopic.values()].map((v) => v.node)
  const drawn = new Set(byTopic.keys())
  const edges = shapes
    .map(asEdge)
    .filter((e): e is MapEdge => !!e && drawn.has(e.fromTopicId) && drawn.has(e.toTopicId))
  return { nodes, edges, duplicateNodeIds }
}
