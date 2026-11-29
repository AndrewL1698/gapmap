/**
 * /join/:code — the invite link. Signed-out visitors get the (protected)
 * layout's sign-in panel first; once signed in this page calls `joinGroup`.
 *
 * After joining it does a FULL navigation, not a client-side one. The SDK's
 * live-resubscribe on membership change never fires (it reads
 * `record.data.UserId`, but the column is `userId`, ARCHITECTURE §9 #14), so
 * this socket's queries would not pick up the group's existing rows. A fresh
 * page load opens a new socket whose queries run with the new membership.
 */

import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { callAction } from '@/lib/actions'
import type { JoinGroupData } from '../../../../actions/groups'

export default function JoinPage() {
  const { code = '' } = useParams<{ code: string }>()
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)

  useEffect(() => {
    // StrictMode mounts effects twice in dev. joinGroup is idempotent anyway,
    // but one call keeps the log honest.
    if (started.current) return
    started.current = true
    void callAction<JoinGroupData>('joinGroup', { inviteCode: code }).then((res) => {
      if (res.success) window.location.assign(`/g/${encodeURIComponent(res.data.groupId)}`)
      else setError(res.error)
    })
  }, [code])

  return (
    <div className="mx-auto max-w-md px-6 py-20 text-center text-foreground">
      <title>Join group · GapMap</title>
      {error ? (
        <div data-testid="join-error">
          <h1 className="text-lg font-semibold">Couldn&apos;t join the group</h1>
          <p role="alert" className="mt-2 text-sm text-muted-foreground">
            {error}
          </p>
          <Link to="/groups" className="mt-6 inline-block text-sm underline underline-offset-4">
            Go to your groups
          </Link>
        </div>
      ) : (
        <p aria-busy="true" className="text-sm text-muted-foreground">
          Joining group…
        </p>
      )}
    </div>
  )
}
