/**
 * Map editing controls. Everything is disabled until the canvas grants
 * write access (`canWrite`), because canvas mutations silently no-op before
 * that (ARCHITECTURE §4).
 */

import { Button } from '@/components/ui'
import { cn } from '@/lib/utils'
import type { EdgeKind } from '@/lib/map-shapes'
import type { Selection } from './MapCanvas'

interface MapToolbarProps {
  canWrite: boolean
  canAdd: boolean
  selection: Selection
  connecting: boolean
  connectKind: EdgeKind
  onConnectKind: (kind: EdgeKind) => void
  onAdd: () => void
  onRename: () => void
  onDelete: () => void
  onConnect: () => void
  onUndo: () => void
  onRedo: () => void
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const mod = isMac ? '⌘' : 'Ctrl+'

export function MapToolbar(p: MapToolbarProps) {
  const node = p.selection?.kind === 'node'
  return (
    <div role="toolbar" aria-label="Map tools" className="flex flex-wrap items-center gap-2">
      <Button size="sm" data-testid="add-topic" disabled={!p.canWrite || !p.canAdd} onClick={p.onAdd}>
        Add topic
      </Button>
      <Button size="sm" variant="outline" data-testid="rename-topic" disabled={!p.canWrite || !node} onClick={p.onRename}>
        Rename
      </Button>
      <Button
        size="sm"
        variant="outline"
        data-testid="delete-selection"
        disabled={!p.canWrite || !p.selection}
        onClick={p.onDelete}
        title={node ? 'Removes the node; the topic moves to Unplaced topics' : 'Removes the edge'}
      >
        {p.selection?.kind === 'edge' ? 'Delete edge' : 'Delete node'}
      </Button>

      <span className="mx-1 h-6 w-px bg-border" aria-hidden />

      <div className="flex rounded-md border border-input p-0.5" role="group" aria-label="Edge kind">
        {(['prerequisite', 'related'] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            data-testid={`connect-kind-${kind}`}
            aria-pressed={p.connectKind === kind}
            disabled={!p.canWrite}
            onClick={() => p.onConnectKind(kind)}
            className={cn(
              'rounded px-2 py-1 text-xs font-medium text-muted-foreground transition-colors disabled:opacity-50',
              p.connectKind === kind && 'bg-secondary text-secondary-foreground',
            )}
          >
            {kind === 'prerequisite' ? 'Prerequisite →' : 'Related'}
          </button>
        ))}
      </div>
      <Button
        size="sm"
        variant={p.connecting ? 'secondary' : 'outline'}
        data-testid="connect-topic"
        disabled={!p.canWrite || (!node && !p.connecting)}
        onClick={p.onConnect}
      >
        {p.connecting ? 'Cancel connect' : 'Connect'}
      </Button>

      <span className="mx-1 h-6 w-px bg-border" aria-hidden />

      <Button
        size="sm"
        variant="ghost"
        data-testid="undo"
        disabled={!p.canWrite}
        onClick={p.onUndo}
        title={`Undo your last map change (${mod}Z). Covers moving, adding, placing, deleting and connecting nodes; not renames.`}
      >
        Undo
      </Button>
      <Button
        size="sm"
        variant="ghost"
        data-testid="redo"
        disabled={!p.canWrite}
        onClick={p.onRedo}
        title={`Redo (${isMac ? '⇧⌘Z' : 'Ctrl+Y'})`}
      >
        Redo
      </Button>
    </div>
  )
}
