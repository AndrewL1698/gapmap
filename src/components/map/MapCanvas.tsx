/**
 * Read-only render of the group's map (M2). Nodes are positioned from canvas
 * shapes; their text comes from `topics` records (DECISIONS D2). Editing
 * (drag, rename, delete, connect) arrives in M3; confidence colours in M4,
 * so every node uses the neutral "unrated" style for now. M4 will colour the
 * whole node (border and a light fill), not a side stripe.
 */

import { NODE_HEIGHT, NODE_WIDTH, type MapEdge, type TopicNode } from '@/lib/map-shapes'
import type { Topic } from '../../schemas/topics-schema'

interface MapCanvasProps {
  nodes: TopicNode[]
  edges: MapEdge[]
  topics: ReadonlyMap<string, Topic>
  /** Topics with no node on the map. */
  unplacedCount: number
  connected: boolean
}

const PADDING = 40

export function MapCanvas({ nodes, edges, topics, unplacedCount, connected }: MapCanvasProps) {
  const width = Math.max(600, ...nodes.map((n) => n.x + n.width + PADDING))
  const height = Math.max(400, ...nodes.map((n) => n.y + n.height + PADDING))
  const byTopic = new Map(nodes.map((n) => [n.topicId, n]))

  return (
    <section aria-label="Concept map" className="flex flex-col gap-2">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {nodes.length} topics on the map
          {unplacedCount > 0 && (
            <span data-testid="unplaced-note">
              {' '}
              · {unplacedCount} not placed yet
            </span>
          )}
        </span>
        {!connected && <span>Reconnecting to the map…</span>}
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <svg width="24" height="8" aria-hidden>
              <line x1="0" y1="4" x2="18" y2="4" className="stroke-muted-foreground" strokeWidth="1.5" />
              <path d="M18 0 L24 4 L18 8 Z" className="fill-muted-foreground" />
            </svg>
            prerequisite
          </span>
          <span className="flex items-center gap-1">
            <svg width="24" height="8" aria-hidden>
              <line x1="0" y1="4" x2="24" y2="4" className="stroke-muted-foreground" strokeWidth="1.5" strokeDasharray="4 3" />
            </svg>
            related
          </span>
        </span>
      </div>

      <div
        data-testid="map-canvas"
        className="relative h-[70vh] overflow-auto rounded-lg border border-border bg-muted/30"
      >
        <div className="relative" style={{ width, height }}>
          <svg className="pointer-events-none absolute inset-0" width={width} height={height} aria-hidden>
            <defs>
              <marker id="gapmap-arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
                <path d="M0 0 L10 5 L0 10 Z" className="fill-muted-foreground" />
              </marker>
            </defs>
            {edges.map((e) => {
              const from = byTopic.get(e.fromTopicId)
              const to = byTopic.get(e.toTopicId)
              if (!from || !to) return null
              const [a, b] = edgeEndpoints(from, to)
              return (
                <line
                  key={e.id}
                  data-testid="map-edge"
                  data-kind={e.kind}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  className="stroke-muted-foreground/70"
                  strokeWidth={1.5}
                  strokeDasharray={e.kind === 'related' ? '5 4' : undefined}
                  markerEnd={e.kind === 'prerequisite' ? 'url(#gapmap-arrow)' : undefined}
                />
              )
            })}
          </svg>

          {nodes.map((n) => {
            const topic = topics.get(n.topicId)
            if (!topic) return null
            return (
              <div
                key={n.id}
                data-testid="topic-node"
                data-topic-id={n.topicId}
                title={topic.summary || topic.title}
                className="absolute flex flex-col justify-center overflow-hidden rounded-lg border border-border bg-card px-3 py-2 shadow-sm"
                style={{ left: n.x, top: n.y, width: n.width || NODE_WIDTH, height: n.height || NODE_HEIGHT }}
              >
                <span className="line-clamp-2 text-sm font-medium leading-tight text-foreground">
                  {topic.title}
                </span>
                {topic.week != null && (
                  <span className="mt-1 text-xs text-muted-foreground">Week {topic.week}</span>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

type Point = { x: number; y: number }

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
  return { x: center.x + dx * Math.min(scale, 1), y: center.y + dy * Math.min(scale, 1) }
}
