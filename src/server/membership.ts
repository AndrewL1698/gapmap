/**
 * Group membership lookups for server code.
 *
 * Server actions run RBAC-off (see action-routes.ts), so the record room will
 * not stop an action from touching another group's rows. Every action that
 * takes a `groupId` must call `requireMember` first. The canvas and presence
 * WebSocket gate (`realtime-routes.ts`) uses `lookupMembership` too.
 */

import type { ActionResult, ActionTools } from 'deepspace/worker'
import type { TeamMember } from '../schemas/team-members-schema'

type QueryTools = Pick<ActionTools, 'query'>

export interface Membership {
  recordId: string
  member: TeamMember
}

/** The caller's active membership row in `groupId`, or null. Throws on a room error. */
export async function lookupMembership(
  tools: QueryTools,
  groupId: string,
  userId: string,
): Promise<Membership | null> {
  const res = await tools.query<Record<string, unknown>>('team_members', {
    where: { teamId: groupId, userId, status: 'active' },
    limit: 1,
  })
  if (!res.success) throw new Error(`team_members lookup failed: ${res.error}`)
  const row = res.data.records[0]
  if (!row) return null
  return { recordId: row.recordId, member: row.data as unknown as TeamMember }
}

/** `null` when the caller is an active member; otherwise the refusal to return. */
export async function requireMember(
  tools: QueryTools,
  groupId: string,
  userId: string,
): Promise<ActionResult<never> | null> {
  const membership = await lookupMembership(tools, groupId, userId)
  return membership ? null : { success: false, error: "You're not a member of this group." }
}
