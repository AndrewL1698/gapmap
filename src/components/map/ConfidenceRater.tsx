/**
 * My red / yellow / green rating for one topic (SPEC F4). Used on map nodes
 * and in the Weakest topics sidebar. Clicking my current level clears it
 * (DECISIONS D28).
 *
 * Pointer-down stops here, so rating a node never starts a drag or changes
 * the selection. Ratings are records, so the control waits on the record
 * room (`ready`), not on the canvas's `canWrite`.
 */

import { cn } from '@/lib/utils'
import { LEVELS } from '@/lib/confidence'
import type { ConfidenceLevel } from '../../schemas/confidence-schema'
import { SWATCH } from './confidence-styles'

interface ConfidenceRaterProps {
  topicTitle: string
  level: ConfidenceLevel | undefined
  ready: boolean
  onRate: (level: ConfidenceLevel) => void
  size?: 'sm' | 'md'
  className?: string
}

export function ConfidenceRater({ topicTitle, level, ready, onRate, size = 'md', className }: ConfidenceRaterProps) {
  const dot = size === 'sm' ? 'size-3.5' : 'size-4'
  return (
    <div
      role="group"
      aria-label={`My confidence in ${topicTitle}`}
      data-testid="confidence-rater"
      data-my-level={level ?? ''}
      className={cn('flex items-center gap-1.5', className)}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {LEVELS.map((l) => {
        const pressed = level === l.level
        return (
          <button
            key={l.color}
            type="button"
            data-testid={`rate-${l.color}`}
            aria-pressed={pressed}
            aria-label={`${pressed ? 'Clear my rating' : `Rate ${l.color}`} (${l.label})`}
            title={pressed ? `Your rating: ${l.color}. Click to clear.` : `Rate ${l.color}: ${l.label}`}
            disabled={!ready}
            onClick={(e) => {
              e.stopPropagation()
              onRate(l.level)
            }}
            className={cn(
              'cursor-pointer rounded-full transition outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40',
              dot,
              SWATCH[l.color],
              pressed
                ? 'ring-2 ring-foreground ring-offset-1 ring-offset-card'
                : 'opacity-35 hover:opacity-80',
            )}
          />
        )
      })}
    </div>
  )
}
