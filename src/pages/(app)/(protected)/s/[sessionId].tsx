/**
 * /s/:sessionId — a live study session (SPEC F5): lobby → pre-test → study →
 * post-test → results, host-led. `SessionRoom` does the work once the row is
 * loaded.
 *
 * The session is looked up from an unfiltered `sessions` query, not
 * `where: { recordId }`: the record room filters live changes by data
 * columns only, so a recordId subscription would get the first snapshot and
 * then miss every phase change. The `'team'` read rule already limits the
 * query to my groups' sessions.
 *
 * Access: a non-member gets zero rows, so "not a member" and "no such
 * session" look the same, as on the group page.
 */

import { Link, useParams } from 'react-router-dom'
import { useQuery } from 'deepspace'
import type { Session } from '../../../../schemas/sessions-schema'
import { SessionRoom } from '@/components/session/SessionRoom'

export default function SessionPage() {
  const { sessionId = '' } = useParams<{ sessionId: string }>()
  const { records, status } = useQuery<Session>('sessions')
  const session = records.find((r) => r.recordId === sessionId)?.data

  if (status === 'loading' && !session) {
    return <p className="px-6 py-12 text-center text-sm text-muted-foreground">Loading session…</p>
  }
  if (status === 'error') {
    return (
      <p role="alert" className="px-6 py-12 text-center text-sm text-destructive">
        Could not load this session. Refresh to try again.
      </p>
    )
  }
  if (!session) return <SessionNotFound />

  return <SessionRoom sessionId={sessionId} session={session} />
}

function SessionNotFound() {
  return (
    <div data-testid="not-a-member" className="mx-auto max-w-md px-6 py-20 text-center">
      <title>Study session · GapMap</title>
      <h1 className="text-lg font-semibold text-foreground">You can&apos;t open this session</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        It doesn&apos;t exist, or you&apos;re not a member of its group. Ask a member for the group&apos;s
        invite link, then open it to join.
      </p>
      <Link to="/groups" className="mt-6 inline-block text-sm underline underline-offset-4">
        Back to your groups
      </Link>
    </div>
  )
}
