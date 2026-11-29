/**
 * Study sessions sidebar on the group page (SPEC F5): start a session, and
 * this group's sessions, newest first, each linking to its page. This is how
 * other members find the host's lobby; the list is live.
 */

import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from 'deepspace'
import { Badge, buttonVariants } from '@/components/ui'
import type { Assessment } from '../../schemas/assessments-schema'
import type { Session } from '../../schemas/sessions-schema'
import type { TeamMember } from '../../schemas/team-members-schema'
import { PHASE_LABEL } from './format'
import { StartSessionForm } from './StartSessionForm'

export function GroupSessionsPanel({ groupId }: { groupId: string }) {
  const { records, status } = useQuery<Session>('sessions', { where: { groupId } })
  const { records: assessments } = useQuery<Assessment>('assessments', { where: { groupId } })
  const { records: members } = useQuery<TeamMember>('team_members', { where: { teamId: groupId, status: 'active' } })

  const titles = useMemo(() => new Map(assessments.map((a) => [a.recordId, a.data.title])), [assessments])
  const names = useMemo(() => new Map(members.map((m) => [m.data.userId, m.data.name || 'Member'])), [members])
  const sorted = useMemo(() => [...records].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [records])

  return (
    <section
      aria-labelledby="sessions-heading"
      data-testid="sessions-panel"
      className="rounded-lg border border-border bg-card p-5"
    >
      <h2 id="sessions-heading" className="text-base font-semibold">
        Study sessions
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        A host-led session: pre-test, a timed outline, post-test, results.
      </p>
      <div className="mt-4">
        <StartSessionForm groupId={groupId} />
      </div>

      <div className="mt-5 border-t border-border pt-4">
        {status === 'loading' && <p className="text-sm text-muted-foreground">Loading sessions…</p>}
        {status === 'error' && (
          <p role="alert" className="text-sm text-destructive">
            Could not load sessions.
          </p>
        )}
        {status === 'ready' && sorted.length === 0 && (
          <p data-testid="sessions-empty" className="text-sm text-muted-foreground">
            No sessions yet.
          </p>
        )}
        {sorted.length > 0 && (
          <ul className="flex flex-col gap-3">
            {sorted.map((r) => {
              const title = titles.get(r.data.assessmentId) ?? 'Assessment'
              return (
                <li
                  key={r.recordId}
                  data-testid="session-row"
                  data-session-id={r.recordId}
                  data-phase={r.data.phase}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{title}</p>
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Badge variant={r.data.phase === 'results' ? 'outline' : 'secondary'} size="sm">
                        {PHASE_LABEL[r.data.phase]}
                      </Badge>
                      <span className="truncate">
                        {r.data.durationMin} min · Host: {names.get(r.data.hostId) ?? 'Member'}
                      </span>
                    </p>
                  </div>
                  <Link
                    to={`/s/${r.recordId}`}
                    data-testid="open-session"
                    aria-label={`Open the session on ${title}`}
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  >
                    Open
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}
