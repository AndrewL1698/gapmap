/**
 * The group's map area: the paste panel while there are no topics, the
 * canvas afterwards. Owns the one `useCanvas('group:<id>')` connection, the
 * `generateMap` call, and placing the new nodes (ARCHITECTURE §4: the
 * generating client lays out the map, since there's no server-side canvas
 * write).
 *
 * The topics query fills in while the action is still writing, so this
 * component (not the panel) keeps the generation state: the panel stays up
 * until the action returns and its nodes are queued for placement.
 */

import { useEffect, useMemo, useState } from 'react'
import { useCanvas, useQuery } from 'deepspace'
import { callAction } from '@/lib/actions'
import { isMapLockFresh } from '@/lib/map-limits'
import { planPlacement, renderableMap } from '@/lib/map-shapes'
import type { GenerateMapData } from '../../actions/map'
import type { Group } from '../../schemas/groups-schema'
import type { Topic } from '../../schemas/topics-schema'
import { MapCanvas } from './MapCanvas'
import { SyllabusPanel, type GenerationState } from './SyllabusPanel'

export function GroupMap({ group }: { group: Group }) {
  const { groupId } = group
  const canvas = useCanvas(`group:${groupId}`)
  const { records: topicRecords, status } = useQuery<Topic>('topics', { where: { groupId } })
  const [generation, setGeneration] = useState<GenerationState>({ kind: 'idle' })
  const [pendingLayout, setPendingLayout] = useState<GenerateMapData | null>(null)

  // Place the generated nodes once the canvas accepts writes (mutations
  // silently no-op before `canWrite`). `planPlacement` skips anything already
  // on the map, so a re-run can't duplicate nodes.
  const { canWrite, shapes, addShape } = canvas
  useEffect(() => {
    if (!pendingLayout || !canWrite) return
    for (const shape of planPlacement(shapes, pendingLayout)) addShape(shape)
    setPendingLayout(null)
  }, [pendingLayout, canWrite, shapes, addShape])

  async function generate(syllabusText: string) {
    setGeneration({ kind: 'generating', startedAt: Date.now() })
    const res = await callAction<GenerateMapData>('generateMap', { groupId, syllabusText })
    if (!res.success) {
      setGeneration({ kind: 'error', message: res.error })
      return
    }
    setPendingLayout(res.data)
    setGeneration({ kind: 'idle' })
  }

  const topics = useMemo(() => new Map(topicRecords.map((r) => [r.recordId, r.data])), [topicRecords])
  const map = useMemo(() => renderableMap(shapes, new Set(topics.keys())), [shapes, topics])

  if (status === 'loading') {
    return <p className="py-12 text-center text-sm text-muted-foreground">Loading map…</p>
  }
  if (status === 'error') {
    return (
      <p role="alert" className="py-12 text-center text-sm text-destructive">
        Could not load the map. Refresh to try again.
      </p>
    )
  }

  if (topics.size === 0 || generation.kind === 'generating') {
    return (
      <SyllabusPanel
        state={generation}
        lockedByOther={generation.kind !== 'generating' && isMapLockFresh(group.mapGenStartedAt)}
        canStart={canWrite}
        onGenerate={generate}
      />
    )
  }

  return (
    <MapCanvas
      nodes={map.nodes}
      edges={map.edges}
      topics={topics}
      unplacedCount={topics.size - map.nodes.length}
      connected={canvas.connected}
    />
  )
}
