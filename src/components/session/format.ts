/**
 * Display helpers shared by the session UI: phase labels, the countdown and
 * accuracy cells. Pure formatting; the numbers come from `src/lib/session.ts`.
 */

import type { Accuracy } from '@/lib/session'
import type { SessionPhase } from '../../schemas/sessions-schema'

export const PHASES: readonly SessionPhase[] = ['lobby', 'pretest', 'study', 'posttest', 'results']

export const PHASE_LABEL: Record<SessionPhase, string> = {
  lobby: 'Lobby',
  pretest: 'Pre-test',
  study: 'Study',
  posttest: 'Post-test',
  results: 'Results',
}

/** `m:ss`, or `h:mm:ss` past an hour. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

/** "60% (3/5)", or "—" when nothing was answered. */
export function formatAccuracy(a: Accuracy): string {
  if (a.rate == null || a.answered === 0) return '—'
  return `${Math.round(a.rate * 100)}% (${a.correct}/${a.answered})`
}

/** The thrown message of a refused record write, for an inline error. */
export function writeErrorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  return message || 'Could not save. Please try again.'
}
