/**
 * App home: a short welcome and the way into the groups list. It does not
 * redirect; the tests load /home and expect the nav (and, logged out, the
 * nav's sign-in button) to be here.
 */

import { Link } from 'react-router-dom'
import { useAuthProfileReady } from 'deepspace'
import { APP_NAME } from '../../constants'

export default function HomePage() {
  const { isLoaded, isSignedIn, user } = useAuthProfileReady({ requireUser: true })
  const name = user?.name || user?.email

  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-4 bg-background px-6 py-16 text-center text-foreground">
      <h1 className="text-3xl font-bold tracking-tight">Welcome to {APP_NAME}</h1>
      {isSignedIn && name && <p className="text-muted-foreground">Good to see you, {name}.</p>}
      <p className="max-w-md text-sm text-muted-foreground">
        Open a group to see its concept map, rate your confidence on each topic, or join a
        study session.
      </p>
      {isLoaded && !isSignedIn && (
        <p className="text-sm text-muted-foreground">Sign in to create or join a group.</p>
      )}
      <Link
        to="/groups"
        className="mt-2 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
      >
        Go to your groups
      </Link>
    </div>
  )
}
