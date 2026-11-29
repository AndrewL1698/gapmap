/**
 * Unplaced topics (GLOSSARY): topics with no node on the map, because a
 * member deleted the node or a placement never happened. *Place* puts a node
 * back; *Delete for good* removes the topic record after a confirm
 * (DECISIONS D13, D26). Neither is a canvas undo step for the record itself.
 */

import { useState } from 'react'
import { Button } from '@/components/ui'
import type { Topic } from '../../schemas/topics-schema'

interface UnplacedTrayProps {
  topicIds: string[]
  topics: ReadonlyMap<string, Topic>
  canWrite: boolean
  onPlace: (topicId: string) => void
  onDeleteForGood: (topicId: string) => void
}

export function UnplacedTray({ topicIds, topics, canWrite, onPlace, onDeleteForGood }: UnplacedTrayProps) {
  const [confirming, setConfirming] = useState<string | null>(null)
  if (topicIds.length === 0) return null

  return (
    <section data-testid="unplaced-tray" aria-label="Unplaced topics" className="rounded-lg border border-border bg-card p-4">
      <h2 className="text-sm font-semibold text-foreground">Unplaced topics ({topicIds.length})</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Not on the map right now. Place one back, or delete it for good.
      </p>
      <ul className="mt-3 divide-y divide-border">
        {topicIds.map((id) => (
          <li key={id} data-testid="unplaced-topic" data-topic-id={id} className="flex items-center gap-2 py-2">
            <span className="min-w-0 flex-1 truncate text-sm text-foreground">{topics.get(id)?.title ?? 'Topic'}</span>
            {confirming === id ? (
              <>
                <span className="text-xs text-muted-foreground">Delete for good?</span>
                <Button
                  size="sm"
                  variant="destructive"
                  data-testid="confirm-delete-topic"
                  disabled={!canWrite}
                  onClick={() => {
                    setConfirming(null)
                    onDeleteForGood(id)
                  }}
                >
                  Delete
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>
                  Cancel
                </Button>
              </>
            ) : (
              <>
                <Button size="sm" variant="secondary" data-testid="place-topic" disabled={!canWrite} onClick={() => onPlace(id)}>
                  Place
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  data-testid="delete-topic"
                  disabled={!canWrite}
                  onClick={() => setConfirming(id)}
                >
                  Delete for good
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
