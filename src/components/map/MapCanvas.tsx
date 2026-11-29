/**
 * The map surface: nodes, edges and peers' viewports, plus the drag gesture.
 * Positions arrive already resolved (my committed moves and peers' live
 * drags, see `lib/map-drag.ts`); this component only adds the position of a
 * drag in progress under my own pointer. Every edit goes up as a callback to
 * `MapEditor`, which owns the canvas, presence and record writes.
 *
 * Text comes from `topics` records (DECISIONS D2). Each node's border and
 * light fill show its group confidence (M4, `lib/confidence.ts`); unrated
 * nodes are grey. My own rating is the small rater in the node's corner.
 */

import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { cn } from '@/lib/utils'
import { clampToCanvas, NODE_HEIGHT, NODE_WIDTH, type MapEdge, type TopicNode } from '@/lib/map-shapes'
import type { Point } from '@/lib/map-drag'
import { confidenceColor, describeConfidence, type MyRating, type TopicConfidence } from '@/lib/confidence'
import type { ConfidenceLevel } from '../../schemas/confidence-schema'
import type { Topic } from '../../schemas/topics-schema'
import { ConfidenceRater } from './ConfidenceRater'
import { NODE_TONE } from './confidence-styles'

export type Selection = { kind: 'node'; nodeId: string; topicId: string } | { kind: 'edge'; edgeId: string } | null

export interface PeerViewport {
  userId: string
  x: number
  y: number
  width: number
  height: number
  color: string
  label: string
}

interface MapCanvasProps {
  nodes: TopicNode[]
  edges: MapEdge[]
  topics: ReadonlyMap<string, Topic>
  canWrite: boolean
  selection: Selection
  editingTopicId: string | null
  /** Source topic while choosing a connect target. */
  connectingFrom: string | null
  /** Nodes a peer is dragging right now. */
  peerDragIds: ReadonlySet<string>
  peerViewports: PeerViewport[]
  /** Group confidence per topic; a missing topic is unrated. */
  confidence: ReadonlyMap<string, TopicConfidence>
  myRatings: ReadonlyMap<string, MyRating>
  ratingReady: boolean
  onRate: (topicId: string, level: ConfidenceLevel) => void
  scrollRef: RefObject<HTMLDivElement | null>
  onScroll: () => void
  onSelect: (selection: Selection) => void
  onNodeClick: (node: TopicNode) => void
  onStartRename: (topicId: string) => void
  /** `null` title = cancelled. */
  onRename: (topicId: string, title: string | null) => void
  onDrag: (shapeId: string, at: Point) => void
  onDragEnd: (shapeId: string, at: Point) => void
  onDragCancel: (shapeId: string) => void
}

const PADDING = 40
/** Pointer travel before a press on a node counts as a drag rather than a click. */
const DRAG_THRESHOLD_PX = 3

interface Gesture {
  nodeId: string
  pointerId: number
  startX: number
  startY: number
  originX: number
  originY: number
  moved: boolean
  at: Point
}

export function MapCanvas(props: MapCanvasProps) {
  const { nodes, edges, topics, canWrite, selection, editingTopicId, connectingFrom, peerDragIds, peerViewports } =
    props
  const { confidence, myRatings, ratingReady, onRate } = props
  const gesture = useRef<Gesture | null>(null)
  const frame = useRef<number | null>(null)
  const [localDrag, setLocalDrag] = useState<({ nodeId: string } & Point) | null>(null)
  // My visible area, kept in state so peers' viewports that are out of view
  // can be pointed at from the edge of the map.
  const [view, setView] = useState({ top: 0, height: 0 })
  const { scrollRef } = props
  const readView = useCallback(() => {
    const el = scrollRef.current
    if (el) setView({ top: el.scrollTop, height: el.clientHeight })
  }, [scrollRef])

  useEffect(() => {
    readView()
    window.addEventListener('resize', readView)
    return () => window.removeEventListener('resize', readView)
  }, [readView])

  useEffect(
    () => () => {
      if (frame.current != null) cancelAnimationFrame(frame.current)
    },
    [],
  )

  const placed = nodes.map((n) => (localDrag?.nodeId === n.id ? { ...n, x: localDrag.x, y: localDrag.y } : n))
  const byTopic = new Map(placed.map((n) => [n.topicId, n]))
  const width = Math.max(600, ...placed.map((n) => n.x + n.width + PADDING))
  const height = Math.max(400, ...placed.map((n) => n.y + n.height + PADDING))

  function onPointerDown(e: PointerEvent<HTMLDivElement>, node: TopicNode) {
    if (e.button !== 0 || editingTopicId === node.topicId) return
    e.stopPropagation()
    gesture.current = {
      nodeId: node.id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: node.x,
      originY: node.y,
      moved: false,
      at: { x: node.x, y: node.y },
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const g = gesture.current
    if (!g || g.pointerId !== e.pointerId || !canWrite || connectingFrom) return
    const dx = e.clientX - g.startX
    const dy = e.clientY - g.startY
    if (!g.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return
    g.moved = true
    g.at = clampToCanvas(g.originX + dx, g.originY + dy)
    // One render and one presence update per animation frame, however many
    // pointer events arrive in between.
    if (frame.current == null) {
      frame.current = requestAnimationFrame(() => {
        frame.current = null
        const cur = gesture.current
        if (!cur?.moved) return
        setLocalDrag({ nodeId: cur.nodeId, ...cur.at })
        props.onDrag(cur.nodeId, cur.at)
      })
    }
  }

  function finish(e: PointerEvent<HTMLDivElement>, node: TopicNode, cancelled: boolean) {
    const g = gesture.current
    if (!g || g.pointerId !== e.pointerId) return
    gesture.current = null
    if (frame.current != null) {
      cancelAnimationFrame(frame.current)
      frame.current = null
    }
    if (g.moved) {
      // The parent records my committed position in the same batch, so the
      // node doesn't flash back to its stored spot.
      if (cancelled) props.onDragCancel(g.nodeId)
      else props.onDragEnd(g.nodeId, g.at)
      setLocalDrag(null)
    } else if (!cancelled) {
      props.onNodeClick(node)
    }
  }

  // Peers whose view starts outside mine get a chip at that edge (their
  // rectangle's label would be out of sight).
  const offscreen = peerViewports.flatMap((v): (PeerViewport & { direction: 'up' | 'down' })[] => {
    if (view.height === 0) return []
    if (v.y < view.top) return [{ ...v, direction: 'up' }]
    if (v.y >= view.top + view.height) return [{ ...v, direction: 'down' }]
    return []
  })

  return (
    <div className="relative">
      <div
        ref={props.scrollRef}
        onScroll={() => {
          readView()
          props.onScroll()
        }}
        data-testid="map-canvas"
        className="relative h-[70vh] overflow-auto rounded-lg border border-border bg-muted/30"
      >
        <div
          className={cn('relative', connectingFrom && 'cursor-crosshair')}
          style={{ width, height }}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) props.onSelect(null)
          }}
        >
          <svg className="pointer-events-none absolute inset-0" width={width} height={height} aria-hidden>
            <defs>
              <marker
                id="gapmap-arrow"
                viewBox="0 0 10 10"
                refX="10"
                refY="5"
                markerWidth="8"
                markerHeight="8"
                orient="auto-start-reverse"
              >
                <path d="M0 0 L10 5 L0 10 Z" className="fill-muted-foreground" />
              </marker>
              <marker
                id="gapmap-arrow-selected"
                viewBox="0 0 10 10"
                refX="10"
                refY="5"
                markerWidth="8"
                markerHeight="8"
                orient="auto-start-reverse"
              >
                <path d="M0 0 L10 5 L0 10 Z" className="fill-primary" />
              </marker>
            </defs>
            {edges.map((e) => {
              const from = byTopic.get(e.fromTopicId)
              const to = byTopic.get(e.toTopicId)
              if (!from || !to) return null
              const [a, b] = edgeEndpoints(from, to)
              const selected = selection?.kind === 'edge' && selection.edgeId === e.id
              return (
                <g key={e.id}>
                  <line
                    data-testid="map-edge"
                    data-kind={e.kind}
                    data-edge-id={e.id}
                    data-from={e.fromTopicId}
                    data-to={e.toTopicId}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    className={selected ? 'stroke-primary' : 'stroke-muted-foreground/70'}
                    strokeWidth={selected ? 2.5 : 1.5}
                    strokeDasharray={e.kind === 'related' ? '5 4' : undefined}
                    markerEnd={
                      e.kind === 'prerequisite'
                        ? `url(#${selected ? 'gapmap-arrow-selected' : 'gapmap-arrow'})`
                        : undefined
                    }
                  />
                  {/* A wide invisible stroke so a 1.5 px line is easy to click. */}
                  <line
                    data-testid="map-edge-hit"
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="transparent"
                    strokeWidth={12}
                    pointerEvents={canWrite ? 'stroke' : 'none'}
                    className="cursor-pointer"
                    onPointerDown={(ev) => {
                      ev.stopPropagation()
                      props.onSelect({ kind: 'edge', edgeId: e.id })
                    }}
                  />
                </g>
              )
            })}
          </svg>

          {placed.map((n) => {
            const topic = topics.get(n.topicId)
            if (!topic) return null
            const selected = selection?.kind === 'node' && selection.nodeId === n.id
            const editing = editingTopicId === n.topicId
            const group = confidence.get(n.topicId)
            const tone = confidenceColor(group?.mean)
            return (
              <div
                key={n.id}
                data-testid="topic-node"
                data-topic-id={n.topicId}
                data-node-id={n.id}
                data-x={n.x}
                data-y={n.y}
                data-confidence={tone}
                data-raters={group?.raters ?? 0}
                title={`${topic.summary || topic.title}\nGroup confidence: ${describeConfidence(group)}`}
                onPointerDown={(e) => onPointerDown(e, n)}
                onPointerMove={onPointerMove}
                onPointerUp={(e) => finish(e, n, false)}
                onPointerCancel={(e) => finish(e, n, true)}
                onDoubleClick={() => canWrite && props.onStartRename(n.topicId)}
                className={cn(
                  'absolute flex touch-none select-none flex-col justify-between overflow-hidden rounded-lg border-2 px-3 py-1.5 shadow-sm',
                  NODE_TONE[tone],
                  canWrite && !connectingFrom && 'cursor-grab active:cursor-grabbing',
                  selected && 'ring-2 ring-primary',
                  connectingFrom === n.topicId && 'ring-2 ring-primary ring-offset-2',
                  (localDrag?.nodeId === n.id || peerDragIds.has(n.id)) && 'shadow-lg',
                )}
                style={{
                  left: n.x,
                  top: n.y,
                  width: n.width || NODE_WIDTH,
                  height: n.height || NODE_HEIGHT,
                }}
              >
                {editing ? (
                  <RenameInput title={topic.title} onDone={(title) => props.onRename(n.topicId, title)} />
                ) : (
                  <span
                    data-testid="topic-title"
                    className="line-clamp-2 text-sm font-medium leading-tight text-foreground"
                  >
                    {topic.title}
                  </span>
                )}
                {!editing && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      {topic.week != null ? `Week ${topic.week}` : ''}
                    </span>
                    <ConfidenceRater
                      size="sm"
                      topicTitle={topic.title}
                      level={myRatings.get(n.topicId)?.level}
                      ready={ratingReady}
                      onRate={(level) => onRate(n.topicId, level)}
                    />
                  </div>
                )}
              </div>
            )
          })}

          {/* Peers' views sit above the nodes (clicks pass through), tinted so they read at a glance. */}
          {peerViewports.map((v) => (
            <PeerViewportBox key={v.userId} viewport={v} />
          ))}
        </div>
      </div>

      {(['up', 'down'] as const).map((direction) => {
        const peers = offscreen.filter((p) => p.direction === direction)
        if (peers.length === 0) return null
        return (
          <div
            key={direction}
            className={cn(
              'pointer-events-none absolute inset-x-0 z-20 flex justify-center gap-2',
              direction === 'up' ? 'top-2' : 'bottom-2',
            )}
          >
            {peers.map((p) => (
              <button
                key={p.userId}
                type="button"
                data-testid="peer-viewport-chip"
                data-direction={direction}
                onClick={() =>
                  scrollRef.current?.scrollTo({
                    top: p.y,
                    left: p.x,
                    behavior: 'smooth',
                  })
                }
                className="pointer-events-auto rounded-full px-2.5 py-1 text-xs font-medium text-white shadow-md"
                style={{ backgroundColor: p.color }}
                title={`Jump to where ${p.label} is looking`}
              >
                {p.label} is looking {direction === 'up' ? 'above ↑' : 'below ↓'}
              </button>
            ))}
          </div>
        )
      })}
    </div>
  )
}

/** How long a peer's view stays shown after they last moved it. */
const VIEWPORT_VISIBLE_MS = 3000

/**
 * A peer's view: shown while they move it, faded out once it has been still
 * for a few seconds, so a parked peer doesn't tint the map for good. The edge
 * chips (in `MapCanvas`) stay regardless, since they point off-screen.
 */
function PeerViewportBox({ viewport: v }: { viewport: PeerViewport }) {
  const [active, setActive] = useState(true)
  useEffect(() => {
    setActive(true)
    const timer = setTimeout(() => setActive(false), VIEWPORT_VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [v.x, v.y, v.width, v.height])

  return (
    <div
      data-testid="peer-viewport"
      data-user-id={v.userId}
      data-active={active}
      className={cn(
        'pointer-events-none absolute z-10 rounded-md border-2 transition-opacity',
        active ? 'opacity-100 duration-150' : 'opacity-0 duration-1000',
      )}
      style={{
        left: v.x,
        top: v.y,
        width: v.width,
        height: v.height,
        borderColor: v.color,
        backgroundColor: `color-mix(in srgb, ${v.color} 7%, transparent)`,
      }}
    >
      <span
        className="absolute left-1 top-1 rounded px-1.5 py-0.5 text-xs font-medium text-white shadow-sm"
        style={{ backgroundColor: v.color }}
      >
        {v.label}
      </span>
    </div>
  )
}

/** Inline title editor: Enter or blur saves, Escape cancels. */
function RenameInput({ title, onDone }: { title: string; onDone: (title: string | null) => void }) {
  const done = useRef(false)
  const finish = (value: string | null) => {
    if (done.current) return
    done.current = true
    onDone(value)
  }
  return (
    <input
      data-testid="rename-input"
      aria-label="Topic title"
      autoFocus
      defaultValue={title}
      maxLength={80}
      onFocus={(e) => e.currentTarget.select()}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(e.currentTarget.value)
        if (e.key === 'Escape') finish(null)
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
      className="w-full rounded border border-input bg-background px-1.5 py-1 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    />
  )
}

/** Centre-to-centre segment, clipped to each node's border so arrowheads stay visible. */
function edgeEndpoints(from: TopicNode, to: TopicNode): [Point, Point] {
  const c1 = { x: from.x + from.width / 2, y: from.y + from.height / 2 }
  const c2 = { x: to.x + to.width / 2, y: to.y + to.height / 2 }
  return [borderPoint(c1, c2, from), borderPoint(c2, c1, to)]
}

/** Where the segment from `center` toward `toward` leaves `node`'s rectangle. */
function borderPoint(center: Point, toward: Point, node: TopicNode): Point {
  const dx = toward.x - center.x
  const dy = toward.y - center.y
  if (dx === 0 && dy === 0) return center
  const scale = 1 / Math.max(Math.abs(dx) / (node.width / 2), Math.abs(dy) / (node.height / 2))
  return {
    x: center.x + dx * Math.min(scale, 1),
    y: center.y + dy * Math.min(scale, 1),
  }
}
