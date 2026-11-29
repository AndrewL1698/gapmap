/**
 * The live map editor (M3, ARCHITECTURE §4). It owns:
 * - drag: live position over presence, one `moveShape` on drop (D25), and my
 *   own committed positions, which the CanvasRoom never echoes back to me;
 * - add / rename (topic records) and delete / place / connect (canvas shapes);
 * - undo/redo, which are the canvas's per-peer stacks (layout only, D27);
 * - viewport reporting and peers' viewport rectangles;
 * - node colors from group confidence and my on-node rating (M4).
 *
 * The canvas and presence sockets are member-only (`realtime-routes.ts`).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getUserColor, useAuth, useMutations, usePresenceRoom, useQuery, type UseCanvasResult } from 'deepspace'
import { useToast } from '@/components/ui'
import {
  canConnect,
  edgeShapesTouching,
  edgeShape,
  placementSpot,
  renderableMap,
  topicNodeShape,
  unplacedTopicIds,
  type EdgeKind,
  type TopicNode,
} from '@/lib/map-shapes'
import {
  isDragState,
  isFullResync,
  liveOverrides,
  resolvePositions,
  type LocalOverride,
  type Point,
} from '@/lib/map-drag'
import { useGroupConfidence } from '@/lib/use-group-confidence'
import type { ConfidenceColor } from '@/lib/confidence'
import type { Assessment } from '../../schemas/assessments-schema'
import type { TeamMember } from '../../schemas/team-members-schema'
import type { Topic } from '../../schemas/topics-schema'
import { MapCanvas, type PeerViewport, type Selection } from './MapCanvas'
import { MapToolbar } from './MapToolbar'
import { UnplacedTray } from './UnplacedTray'
import { COLOR_LABEL, SWATCH } from './confidence-styles'

const VIEWPORT_THROTTLE_MS = 100

interface MapEditorProps {
  groupId: string
  canvas: UseCanvasResult
  topics: ReadonlyMap<string, Topic>
}

export function MapEditor({ groupId, canvas, topics }: MapEditorProps) {
  const { userId: me } = useAuth()
  const presence = usePresenceRoom(`group:${groupId}`)
  const topicMutations = useMutations<Topic>('topics')
  const assessmentMutations = useMutations<Assessment>('assessments')
  const { records: assessments } = useQuery<Assessment>('assessments', { where: { groupId } })
  const { records: members } = useQuery<TeamMember>('team_members', { where: { teamId: groupId, status: 'active' } })
  const toast = useToast()

  const { shapes, canWrite, viewports, setViewport, addShape, moveShape, deleteShape } = canvas
  const scrollRef = useRef<HTMLDivElement>(null)
  const [overrides, setOverrides] = useState<Map<string, LocalOverride>>(() => new Map())
  const [selection, setSelection] = useState<Selection>(null)
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null)
  const [connectingFrom, setConnectingFrom] = useState<string | null>(null)
  const [connectKind, setConnectKind] = useState<EdgeKind>('prerequisite')

  const topicIds = useMemo(() => new Set(topics.keys()), [topics])
  const map = useMemo(() => renderableMap(shapes, topicIds), [shapes, topicIds])
  const confidence = useGroupConfidence(groupId, topicIds)

  // My committed moves stay overridden until the server's view catches up:
  // a full resync (connect, any undo/redo of a move) carries the truth, and
  // a peer's move of the same node makes my override stale.
  const prevShapes = useRef(shapes)
  useEffect(() => {
    const resynced = isFullResync(prevShapes.current, shapes)
    prevShapes.current = shapes
    setOverrides((prev) => {
      if (prev.size === 0) return prev
      if (resynced) return new Map()
      const live = liveOverrides(map.nodes, prev)
      return live.size === prev.size ? prev : live
    })
  }, [shapes, map.nodes])

  const peerDrags = useMemo(() => {
    const drags = new Map<string, Point>()
    for (const peer of presence.peers) {
      const d = peer.state?.drag
      if (isDragState(d)) drags.set(d.shapeId, { x: d.x, y: d.y })
    }
    return drags
  }, [presence.peers])

  const nodes = useMemo(() => resolvePositions(map.nodes, overrides, peerDrags), [map.nodes, overrides, peerDrags])
  const unplaced = useMemo(() => unplacedTopicIds(topics.keys(), map.nodes), [topics, map.nodes])

  // Drop a selection whose node or edge is gone (deleted here or by a peer).
  useEffect(() => {
    if (!selection) return
    const exists =
      selection.kind === 'node'
        ? map.nodes.some((n) => n.id === selection.nodeId)
        : map.edges.some((e) => e.id === selection.edgeId)
    if (!exists) setSelection(null)
  }, [selection, map])

  const visibleArea = useCallback(() => {
    const el = scrollRef.current
    return el
      ? { x: el.scrollLeft, y: el.scrollTop, width: el.clientWidth, height: el.clientHeight }
      : { x: 0, y: 0, width: 600, height: 400 }
  }, [])

  // ── Viewports ────────────────────────────────────────────────────────────
  const lastViewportAt = useRef(0)
  const viewportTimer = useRef<number | null>(null)
  const reportViewport = useCallback(() => {
    const send = () => {
      lastViewportAt.current = Date.now()
      setViewport({ ...visibleArea(), zoom: 1 })
    }
    const wait = VIEWPORT_THROTTLE_MS - (Date.now() - lastViewportAt.current)
    if (wait <= 0) send()
    else if (viewportTimer.current == null) {
      viewportTimer.current = window.setTimeout(() => {
        viewportTimer.current = null
        send()
      }, wait)
    }
  }, [setViewport, visibleArea])

  useEffect(() => {
    if (!canvas.connected) return
    reportViewport()
    window.addEventListener('resize', reportViewport)
    return () => window.removeEventListener('resize', reportViewport)
  }, [canvas.connected, reportViewport])
  useEffect(() => () => {
    if (viewportTimer.current != null) clearTimeout(viewportTimer.current)
  }, [])

  const memberNames = useMemo(() => new Map(members.map((m) => [m.data.userId, m.data.name || 'Member'])), [members])
  const peerViewports: PeerViewport[] = useMemo(
    () =>
      viewports
        .filter((v) => v.userId !== me && v.width > 0 && v.height > 0)
        .map((v) => ({ ...v, color: getUserColor(v.userId), label: memberNames.get(v.userId) ?? 'Member' })),
    [viewports, me, memberNames],
  )

  // ── Edits ────────────────────────────────────────────────────────────────
  function onDragEnd(shapeId: string, at: Point) {
    const stored = map.nodes.find((n) => n.id === shapeId)
    moveShape(shapeId, at.x, at.y)
    if (stored) {
      setOverrides((prev) => new Map(prev).set(shapeId, { ...at, baseX: stored.x, baseY: stored.y }))
    }
    presence.updateState({ drag: null })
  }

  async function addTopic() {
    const spot = placementSpot(visibleArea(), nodes)
    try {
      const topicId = await topicMutations.createConfirmed({ groupId, title: 'New topic', summary: '', week: null })
      addShape(topicNodeShape(topicId, spot.x, spot.y))
      setEditingTopicId(topicId)
    } catch (err) {
      toast.error('Could not add a topic', err instanceof Error ? err.message : undefined)
    }
  }

  function rename(topicId: string, title: string | null) {
    setEditingTopicId(null)
    if (title === null) return
    const next = title.trim().slice(0, 80)
    if (!next || next === topics.get(topicId)?.title) return
    topicMutations.put(topicId, { title: next }).catch((err: unknown) => {
      toast.error('Could not rename the topic', err instanceof Error ? err.message : undefined)
    })
  }

  function deleteSelection() {
    if (!selection) return
    // A node delete removes the shape only: its edges stay, hidden, and come
    // back if the topic is placed again (D26). One delete = one undo step.
    deleteShape(selection.kind === 'node' ? selection.nodeId : selection.edgeId)
    setSelection(null)
  }

  function place(topicId: string) {
    const spot = placementSpot(visibleArea(), nodes)
    addShape(topicNodeShape(topicId, spot.x, spot.y))
  }

  async function deleteForGood(topicId: string) {
    try {
      await topicMutations.remove(topicId)
    } catch (err) {
      toast.error('Could not delete the topic', err instanceof Error ? err.message : undefined)
      return
    }
    for (const id of edgeShapesTouching(shapes, topicId)) deleteShape(id)
    for (const a of assessments) {
      const ids = a.data.topicIds ?? []
      if (ids.includes(topicId)) {
        void assessmentMutations.put(a.recordId, { topicIds: ids.filter((id) => id !== topicId) }).catch(() => {})
      }
    }
  }

  function onNodeClick(node: TopicNode) {
    if (connectingFrom) {
      if (node.topicId !== connectingFrom) {
        if (canConnect(shapes, connectingFrom, node.topicId, connectKind)) {
          addShape(edgeShape(connectingFrom, node.topicId, connectKind))
        } else {
          toast.info('Those topics are already connected')
        }
      }
      setConnectingFrom(null)
    }
    setSelection({ kind: 'node', nodeId: node.id, topicId: node.topicId })
  }

  function toggleConnect() {
    if (connectingFrom) setConnectingFrom(null)
    else if (selection?.kind === 'node') setConnectingFrom(selection.topicId)
  }

  // Keyboard: undo/redo, delete, escape. Never while typing in a field.
  const keyActions = useRef({ deleteSelection, undo: canvas.undo, redo: canvas.redo })
  keyActions.current = { deleteSelection, undo: canvas.undo, redo: canvas.redo }
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return
      const mod = e.metaKey || e.ctrlKey
      const key = e.key.toLowerCase()
      if (e.key === 'Escape') {
        setConnectingFrom(null)
        setSelection(null)
      } else if (!canWrite) {
        return
      } else if (mod && key === 'z') {
        e.preventDefault()
        if (e.shiftKey) keyActions.current.redo()
        else keyActions.current.undo()
      } else if (mod && key === 'y') {
        e.preventDefault()
        keyActions.current.redo()
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        keyActions.current.deleteSelection()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canWrite])

  return (
    <section aria-label="Concept map" className="flex flex-col gap-3">
      <MapToolbar
        canWrite={canWrite}
        canAdd={topicMutations.ready}
        selection={selection}
        connecting={!!connectingFrom}
        connectKind={connectKind}
        onConnectKind={setConnectKind}
        onAdd={addTopic}
        onRename={() => selection?.kind === 'node' && setEditingTopicId(selection.topicId)}
        onDelete={deleteSelection}
        onConnect={toggleConnect}
        onUndo={canvas.undo}
        onRedo={canvas.redo}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span data-testid="map-status">
          {!canvas.connected
            ? 'Reconnecting to the map…'
            : !canWrite
              ? 'Connecting to the map…'
              : connectingFrom
                ? `Click the topic to connect “${topics.get(connectingFrom)?.title ?? ''}” to. Esc cancels.`
                : `${nodes.length} topics on the map. Drag to move, double-click to rename.`}
        </span>
        <span className="flex items-center gap-3">
          {map.duplicateNodeIds.length > 0 && canWrite && (
            <button
              type="button"
              className="underline underline-offset-4 hover:text-foreground"
              onClick={() => map.duplicateNodeIds.forEach((id) => deleteShape(id))}
            >
              Remove {map.duplicateNodeIds.length} duplicate node{map.duplicateNodeIds.length === 1 ? '' : 's'}
            </button>
          )}
          <ConfidenceLegend />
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

      <MapCanvas
        nodes={nodes}
        edges={map.edges}
        topics={topics}
        canWrite={canWrite}
        selection={selection}
        editingTopicId={editingTopicId}
        connectingFrom={connectingFrom}
        peerDragIds={new Set(peerDrags.keys())}
        peerViewports={peerViewports}
        confidence={confidence.agg}
        myRatings={confidence.mine}
        ratingReady={confidence.ready}
        onRate={confidence.rate}
        scrollRef={scrollRef}
        onScroll={reportViewport}
        onSelect={(s) => {
          setSelection(s)
          if (!s) setConnectingFrom(null)
        }}
        onNodeClick={onNodeClick}
        onStartRename={setEditingTopicId}
        onRename={rename}
        onDrag={(shapeId, at) => presence.updateState({ drag: { shapeId, ...at } })}
        onDragEnd={onDragEnd}
        onDragCancel={() => presence.updateState({ drag: null })}
      />

      <UnplacedTray
        topicIds={unplaced}
        topics={topics}
        canWrite={canWrite}
        onPlace={place}
        onDeleteForGood={(id) => void deleteForGood(id)}
      />
    </section>
  )
}

const LEGEND: ConfidenceColor[] = ['red', 'yellow', 'green', 'unrated']

/** Node colors = group confidence. */
function ConfidenceLegend() {
  return (
    <span className="flex items-center gap-2" aria-label="Node color is the group's average confidence">
      {LEGEND.map((c) => (
        <span key={c} className="flex items-center gap-1">
          <span aria-hidden className={`size-2.5 rounded-full ${SWATCH[c]}`} />
          {COLOR_LABEL[c].toLowerCase()}
        </span>
      ))}
    </span>
  )
}
