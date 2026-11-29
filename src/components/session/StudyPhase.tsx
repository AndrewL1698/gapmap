/**
 * Study (SPEC F5.3): the outline, the current block highlighted, and a big
 * countdown derived from `blockStartedAt` every second (state only, never
 * stored), so a refresh or a late joiner shows the right time. The host
 * moves between blocks; everyone's view follows the live session row.
 */

import type { ReactNode } from 'react'
import { blockRemainingMs, currentBlock } from '@/lib/session'
import { cn } from '@/lib/utils'
import type { OutlineBlock } from '../../schemas/sessions-schema'
import { formatCountdown } from './format'
import { useNow } from './use-now'

interface StudyPhaseProps {
  outline: OutlineBlock[]
  currentBlockIndex: number
  blockStartedAt: number | null
  durationMin: number
  topicTitle: (topicId: string) => string
  isHost: boolean
  hostControls: ReactNode
}

export function StudyPhase({
  outline,
  currentBlockIndex,
  blockStartedAt,
  durationMin,
  topicTitle,
  isHost,
  hostControls,
}: StudyPhaseProps) {
  const now = useNow(1000)
  const block = currentBlock(outline, currentBlockIndex)
  const remaining = block ? blockRemainingMs(blockStartedAt, block.minutes, now) : null
  const totalMinutes = outline.reduce((sum, b) => sum + b.minutes, 0)

  return (
    <div data-testid="study-phase" className="flex flex-col gap-6">
      <section
        aria-labelledby="current-block-heading"
        data-testid="current-block"
        className="rounded-lg border border-border bg-card p-6"
      >
        <p data-testid="block-position" className="text-sm text-muted-foreground">
          Block {Math.min(currentBlockIndex, outline.length - 1) + 1} of {outline.length}
        </p>
        {block ? (
          <div className="mt-2 flex flex-wrap items-end justify-between gap-6">
            <div className="min-w-0 flex-1">
              <h2 id="current-block-heading" className="text-xl font-semibold">
                {topicTitle(block.topicId)}
              </h2>
              <p className="mt-2 text-sm">
                <span className="font-medium">Goal:</span> {block.goal}
              </p>
              <p className="mt-1 text-sm">
                <span className="font-medium">Activity:</span> {block.activity}
              </p>
            </div>
            <div className="text-right">
              <p
                data-testid="countdown"
                data-remaining-ms={remaining ?? ''}
                role="timer"
                aria-label="Time left in this block"
                className={cn(
                  'font-mono text-5xl font-bold tabular-nums tracking-tight',
                  remaining === 0 && 'text-destructive',
                )}
              >
                {remaining == null ? '—' : formatCountdown(remaining)}
              </p>
              <p className="text-xs text-muted-foreground">
                {remaining === 0 ? "Time's up for this block" : `of ${block.minutes} min`}
              </p>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">No block to show.</p>
        )}
        {isHost && <div className="mt-6 border-t border-border pt-4">{hostControls}</div>}
      </section>

      <section aria-labelledby="outline-heading" className="rounded-lg border border-border bg-card p-5">
        <h2 id="outline-heading" className="text-base font-semibold">
          Outline
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Weakest topics first. {totalMinutes} of {durationMin} min planned.
        </p>
        <ol data-testid="study-outline" className="mt-4 flex flex-col gap-2">
          {outline.map((b, i) => {
            const current = i === currentBlockIndex
            return (
              <li
                key={i}
                data-testid="outline-block"
                data-current={current ? 'true' : 'false'}
                data-minutes={b.minutes}
                aria-current={current ? 'step' : undefined}
                className={cn(
                  'flex items-start gap-4 rounded-md border px-4 py-3 text-sm',
                  current ? 'border-primary bg-primary/10' : 'border-border',
                  i < currentBlockIndex && 'opacity-60',
                )}
              >
                <span className="w-6 shrink-0 font-mono text-xs text-muted-foreground">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{topicTitle(b.topicId)}</p>
                  <p className="mt-0.5 text-muted-foreground">{b.goal}</p>
                  <p className="mt-0.5 text-muted-foreground">{b.activity}</p>
                </div>
                <span className="shrink-0 tabular-nums">{b.minutes} min</span>
              </li>
            )
          })}
        </ol>
      </section>
    </div>
  )
}
