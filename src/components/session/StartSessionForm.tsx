/**
 * Start a study session (SPEC F5.1): pick an assessment and a length of study
 * time, call `createSession`, then open the new session's lobby. The caller
 * becomes the host.
 *
 * An assessment whose covered topics are all gone can't be picked: the
 * pre-test needs topics to ask about.
 */

import { useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from 'deepspace'
import { Button, Label } from '@/components/ui'
import { callAction } from '@/lib/actions'
import { cn } from '@/lib/utils'
import type { CreateSessionData } from '../../actions/sessions'
import type { Assessment } from '../../schemas/assessments-schema'
import { SESSION_DURATIONS, type SessionDuration } from '../../schemas/sessions-schema'
import type { Topic } from '../../schemas/topics-schema'

export function StartSessionForm({ groupId }: { groupId: string }) {
  const navigate = useNavigate()
  const { records: assessmentRecords, status } = useQuery<Assessment>('assessments', { where: { groupId } })
  const { records: topicRecords } = useQuery<Topic>('topics', { where: { groupId } })
  const [picked, setPicked] = useState('')
  const [duration, setDuration] = useState<SessionDuration>(60)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const options = useMemo(() => {
    const known = new Set(topicRecords.map((t) => t.recordId))
    return [...assessmentRecords]
      .sort((a, b) => (a.data.date || '9999').localeCompare(b.data.date || '9999') || a.data.title.localeCompare(b.data.title))
      .map((r) => ({
        id: r.recordId,
        title: r.data.title,
        date: r.data.date,
        topicCount: (r.data.topicIds ?? []).filter((id) => known.has(id)).length,
      }))
  }, [assessmentRecords, topicRecords])
  // Default to the first assessment with topics until the user picks one.
  const assessmentId =
    options.find((o) => o.id === picked && o.topicCount > 0)?.id ?? options.find((o) => o.topicCount > 0)?.id ?? ''

  async function onStart(e: FormEvent) {
    e.preventDefault()
    if (!assessmentId || creating) return
    setCreating(true)
    setError(null)
    const res = await callAction<CreateSessionData>('createSession', { groupId, assessmentId, durationMin: duration })
    setCreating(false)
    if (!res.success) {
      setError(res.error)
      return
    }
    navigate(`/s/${res.data.sessionId}`)
  }

  if (status === 'loading') return <p className="text-sm text-muted-foreground">Loading assessments…</p>
  if (status === 'error') {
    return (
      <p role="alert" className="text-sm text-destructive">
        Could not load assessments. Refresh to try again.
      </p>
    )
  }
  if (options.length === 0) {
    return (
      <p data-testid="start-session-empty" className="text-sm text-muted-foreground">
        Add an assessment first. Assessments come from the syllabus.
      </p>
    )
  }

  return (
    <form onSubmit={onStart} data-testid="start-session-form" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`session-assessment-${groupId}`}>Assessment</Label>
        <select
          id={`session-assessment-${groupId}`}
          data-testid="session-assessment"
          value={assessmentId}
          onChange={(e) => setPicked(e.target.value)}
          disabled={creating}
          className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
        >
          {options.map((o) => (
            <option key={o.id} value={o.id} disabled={o.topicCount === 0}>
              {o.title}
              {o.date ? ` (${o.date})` : ''}
              {o.topicCount === 0 ? ' — no topics' : ''}
            </option>
          ))}
        </select>
      </div>

      <fieldset className="flex flex-col gap-1.5" disabled={creating}>
        <legend className="mb-1.5 text-sm font-medium">Study time</legend>
        <div role="radiogroup" aria-label="Study time" className="flex gap-1.5">
          {SESSION_DURATIONS.map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={duration === d}
              data-testid={`duration-${d}`}
              onClick={() => setDuration(d)}
              className={cn(
                'h-8 flex-1 rounded-md border text-sm transition outline-none focus-visible:ring-2 focus-visible:ring-ring',
                duration === d ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-accent',
              )}
            >
              {d} min
            </button>
          ))}
        </div>
      </fieldset>

      <Button type="submit" data-testid="start-session-button" disabled={!assessmentId || creating}>
        {creating ? 'Starting…' : 'Start a session'}
      </Button>
      {!assessmentId && (
        <p className="text-xs text-muted-foreground">Choose topics for an assessment to start a session on it.</p>
      )}
      {error && (
        <p role="alert" data-testid="start-session-error" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  )
}
