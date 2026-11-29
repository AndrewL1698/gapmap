/**
 * /g/:groupId — the group page: the map (or the syllabus panel while there
 * are no topics) with a sidebar for weakest topics, study sessions (start
 * one, or open a member's lobby), assessments, the invite link and members.
 *
 * Access: both queries go through the record room's `'team'` read rule, so a
 * non-member gets zero rows (the server sends nothing). "Not a member" and
 * "no such group" look the same on purpose, so the page leaks nothing.
 */

import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from 'deepspace'
import { Badge, Button, Input } from '@/components/ui'
import type { Group } from '../../../../schemas/groups-schema'
import type { TeamMember } from '../../../../schemas/team-members-schema'
import { GroupMap } from '@/components/map/GroupMap'
import { AssessmentsPanel } from '@/components/map/AssessmentsPanel'
import { WeakestTopicsPanel } from '@/components/map/WeakestTopicsPanel'
import { GroupSessionsPanel } from '@/components/session/GroupSessionsPanel'

export default function GroupPage() {
  const { groupId = '' } = useParams<{ groupId: string }>()
  const { records: groups, status } = useQuery<Group>('groups', { where: { groupId }, limit: 1 })
  const group = groups[0]?.data

  if (status === 'loading') {
    return <p className="px-6 py-12 text-center text-sm text-muted-foreground">Loading group…</p>
  }
  if (status === 'error') {
    return (
      <p role="alert" className="px-6 py-12 text-center text-sm text-destructive">
        Could not load this group. Refresh to try again.
      </p>
    )
  }
  if (!group) return <NotAMember />

  return (
    <div className="mx-auto max-w-7xl px-6 py-8 text-foreground">
      <title>{`${group.name} · GapMap`}</title>
      <Link to="/groups" className="text-sm text-muted-foreground hover:text-foreground">
        ← All groups
      </Link>
      <h1 data-testid="group-title" className="mb-6 mt-2 text-3xl font-bold tracking-tight">
        {group.name}
      </h1>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <main className="min-w-0">
          <GroupMap group={group} />
        </main>
        <aside className="flex flex-col gap-6">
          <WeakestTopicsPanel groupId={group.groupId} />
          <GroupSessionsPanel groupId={group.groupId} />
          <AssessmentsPanel groupId={group.groupId} />
          <InviteLink inviteCode={group.inviteCode} />
          <MemberList groupId={group.groupId} />
        </aside>
      </div>
    </div>
  )
}

function NotAMember() {
  return (
    <div data-testid="not-a-member" className="mx-auto max-w-md px-6 py-20 text-center">
      <title>Group · GapMap</title>
      <h1 className="text-lg font-semibold text-foreground">You&apos;re not a member of this group</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Ask a member for the group&apos;s invite link, then open it to join.
      </p>
      <Link to="/groups" className="mt-6 inline-block text-sm underline underline-offset-4">
        Back to your groups
      </Link>
    </div>
  )
}

function InviteLink({ inviteCode }: { inviteCode: string }) {
  const url = `${window.location.origin}/join/${inviteCode}`
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard can be blocked (permissions, insecure origin); the field is selectable.
    }
  }

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <h2 className="text-base font-semibold">Invite link</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Anyone signed in who opens this link joins the group.
      </p>
      <div className="mt-3 flex gap-2">
        <Input
          readOnly
          aria-label="Invite link"
          data-testid="invite-link"
          value={url}
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button type="button" variant="secondary" onClick={copy}>
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </section>
  )
}

function MemberList({ groupId }: { groupId: string }) {
  const { records, status } = useQuery<TeamMember>('team_members', {
    where: { teamId: groupId, status: 'active' },
    orderBy: 'createdAt',
    orderDir: 'asc',
  })

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <h2 className="text-base font-semibold">
        Members{status === 'ready' ? ` (${records.length})` : ''}
      </h2>
      {status === 'loading' ? (
        <p className="mt-3 text-sm text-muted-foreground">Loading members…</p>
      ) : status === 'error' ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          Could not load members.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {records.map((m) => (
            <li key={m.recordId} data-testid="member-row" className="flex items-center gap-2 text-sm">
              <span>{m.data.name || 'Member'}</span>
              {m.data.role === 'owner' && <Badge variant="secondary">Owner</Badge>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
