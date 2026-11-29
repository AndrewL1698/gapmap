/**
 * /groups — the signed-in user's groups, plus "create a group".
 *
 * `useQuery('groups')` needs no filter: the record room only returns groups
 * the caller is an active member of (`read: 'team'`).
 */

import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from 'deepspace'
import { Button, EmptyState, Input, Label } from '@/components/ui'
import { callAction } from '@/lib/actions'
import type { CreateGroupData } from '../../../actions/groups'
import type { Group } from '../../../schemas/groups-schema'

export default function GroupsPage() {
  const { records, status } = useQuery<Group>('groups', { orderBy: 'createdAt', orderDir: 'desc' })
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    if (!name.trim() || creating) return
    setCreating(true)
    setError(null)
    const res = await callAction<CreateGroupData>('createGroup', { name })
    setCreating(false)
    if (!res.success) {
      setError(res.error)
      return
    }
    navigate(`/g/${res.data.groupId}`)
  }

  return (
    <div className="mx-auto max-w-2xl px-6 py-12 text-foreground">
      <title>Groups · GapMap</title>
      <h1 className="mb-8 text-3xl font-bold tracking-tight">Your groups</h1>

      <form onSubmit={onCreate} className="mb-10 rounded-lg border border-border bg-card p-6">
        <Label htmlFor="group-name">New group</Label>
        <div className="mt-2 flex gap-2">
          <Input
            id="group-name"
            data-testid="group-name-input"
            placeholder="e.g. Calc II study group"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button type="submit" data-testid="create-group-button" disabled={!name.trim() || creating}>
            {creating ? 'Creating…' : 'Create'}
          </Button>
        </div>
        {error && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </form>

      {status === 'loading' ? (
        <p className="text-sm text-muted-foreground">Loading groups…</p>
      ) : status === 'error' ? (
        <p role="alert" className="text-sm text-destructive">
          Could not load your groups. Refresh to try again.
        </p>
      ) : records.length === 0 ? (
        <EmptyState
          title="No groups yet"
          description="Create one above, or open an invite link from a friend."
        />
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {records.map((g) => (
            <li key={g.recordId}>
              <Link
                to={`/g/${g.data.groupId}`}
                data-testid="group-list-item"
                className="block px-4 py-3 hover:bg-muted"
              >
                {g.data.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
