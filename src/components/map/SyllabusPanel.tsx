/**
 * Paste-a-syllabus panel (SPEC F2). Shown while the group has no topics, and
 * kept mounted while a generation runs so the text survives for Retry.
 * Presentational: the parent owns the action call and canvas placement.
 */

import { useEffect, useState } from 'react'
import { Button, Textarea } from '@/components/ui'
import { SYLLABUS_MAX, SYLLABUS_MIN } from '@/lib/map-limits'

export type GenerationState =
  | { kind: 'idle' }
  | { kind: 'generating'; startedAt: number }
  | { kind: 'error'; message: string }

interface SyllabusPanelProps {
  state: GenerationState
  /** Another member holds the generation lock right now. */
  lockedByOther: boolean
  /** False until the map connection can accept the new nodes. */
  canStart: boolean
  onGenerate: (syllabusText: string) => void
}

export function SyllabusPanel({ state, lockedByOther, canStart, onGenerate }: SyllabusPanelProps) {
  const [text, setText] = useState('')
  const length = text.trim().length
  const lengthOk = length >= SYLLABUS_MIN && length <= SYLLABUS_MAX
  const generating = state.kind === 'generating'
  const disabled = !lengthOk || !canStart || generating || lockedByOther

  return (
    <section data-testid="syllabus-panel" className="rounded-lg border border-border bg-card p-6">
      <h2 className="text-base font-semibold">Start the map from your syllabus</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Paste the course syllabus. GapMap pulls out the topics, how they connect, and the graded
        assessments. Everyone in the group can edit the result.
      </p>

      <Textarea
        data-testid="syllabus-input"
        aria-label="Syllabus text"
        className="mt-4 min-h-64 font-mono text-xs"
        placeholder="Paste the syllabus text here…"
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={generating}
      />
      <p className="mt-1 text-xs text-muted-foreground">
        {length.toLocaleString()} characters
        {length > 0 && length < SYLLABUS_MIN && ` (at least ${SYLLABUS_MIN} needed)`}
        {length > SYLLABUS_MAX && ` (at most ${SYLLABUS_MAX.toLocaleString()})`}
      </p>

      {state.kind === 'error' && (
        <div
          role="alert"
          data-testid="generate-error"
          className="mt-4 flex items-center justify-between gap-4 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <span>{state.message}</span>
          <Button size="sm" variant="secondary" onClick={() => onGenerate(text)} disabled={disabled}>
            Retry
          </Button>
        </div>
      )}

      <div className="mt-4 flex items-center gap-3">
        <Button data-testid="generate-button" onClick={() => onGenerate(text)} disabled={disabled}>
          {generating ? 'Generating…' : 'Generate map'}
        </Button>
        {generating && <Elapsed startedAt={state.startedAt} />}
        {!generating && lockedByOther && (
          <span data-testid="generating-elsewhere" className="text-sm text-muted-foreground">
            A member is generating the map…
          </span>
        )}
        {!generating && !lockedByOther && !canStart && (
          <span className="text-sm text-muted-foreground">Connecting to the map…</span>
        )}
      </div>
    </section>
  )
}

function Elapsed({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const seconds = Math.max(0, Math.round((now - startedAt) / 1000))
  return (
    <span data-testid="generate-progress" role="status" className="text-sm text-muted-foreground">
      Reading the syllabus and building topics… {seconds}s (usually 10 to 20 seconds)
    </span>
  )
}
