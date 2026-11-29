/**
 * Shared AI progress and error line for a session (ARCHITECTURE §5.2).
 * Driven by the live `sessions.aiStatus`, so every member sees the same
 * state. The host's own pending call shows progress too, before the row
 * flips to `generating`, and an error the call returned without touching the
 * row (a refusal) is shown to the host. Only the host gets Retry.
 */

import { Button } from '@/components/ui'
import type { SessionAiStatus, SessionPhase } from '../../schemas/sessions-schema'

interface AiStatusBannerProps {
  phase: SessionPhase
  aiStatus: SessionAiStatus
  aiError: string | null
  isHost: boolean
  /** The host's own AI action call is in flight. */
  pending: boolean
  /** The host's last AI action call failed with this message. */
  callError: string | null
  /** Null when this phase has no AI step to retry. */
  onRetry: (() => void) | null
}

export function AiStatusBanner({ phase, aiStatus, aiError, isHost, pending, callError, onRetry }: AiStatusBannerProps) {
  const what = phase === 'lobby' ? 'Generating questions…' : 'Generating the study outline…'

  if (aiStatus === 'generating' || pending) {
    return (
      <div
        role="status"
        data-testid="ai-status"
        data-state="generating"
        className="flex items-center gap-3 rounded-md border border-border bg-secondary/50 px-4 py-3 text-sm"
      >
        <span aria-hidden className="size-2 animate-pulse rounded-full bg-primary" />
        <span>{what}</span>
        <span className="text-muted-foreground">This usually takes 10 to 30 seconds.</span>
      </div>
    )
  }

  const message = aiStatus === 'failed' ? aiError || 'Generation failed.' : isHost ? callError : null
  if (!message) return null

  return (
    <div
      role="alert"
      data-testid="ai-status"
      data-state="failed"
      className="flex items-center justify-between gap-4 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
    >
      <span>{message}</span>
      {isHost && onRetry ? (
        <Button size="sm" variant="secondary" data-testid="ai-retry" onClick={onRetry}>
          Retry
        </Button>
      ) : (
        aiStatus === 'failed' && (
          <span data-testid="ai-waiting-host" className="shrink-0 text-muted-foreground">
            Waiting for the host to retry.
          </span>
        )
      )}
    </div>
  )
}
