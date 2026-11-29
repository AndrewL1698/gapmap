/**
 * Group creation and joining (SPEC F1). These are the only writers of `groups`
 * and `team_members`: both collections are `create: false` for every client
 * role, because the SDK's `create` permission is role-only and would
 * otherwise let anyone join any group (DECISIONS D10).
 *
 * Failures come back as `{ success: false, error }` with HTTP 200 — the
 * action route's contract (DECISIONS D23). `error` strings are user-safe.
 */

import { z } from 'zod'
import type { ActionHandler, ActionResult, ActionTools } from 'deepspace/worker'
import type { Env } from '../../worker'
import type { Group } from '../schemas/groups-schema'
import type { TeamMember } from '../schemas/team-members-schema'
import { lookupMembership } from '../server/membership'

const INVITE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
const INVITE_LENGTH = 12

const CreateGroupInput = z.object({ name: z.string().trim().min(1).max(80) })
const JoinGroupInput = z.object({
  inviteCode: z.string().regex(new RegExp(`^[A-Za-z0-9]{${INVITE_LENGTH}}$`)),
})

export interface CreateGroupData {
  groupId: string
  inviteCode: string
}

export interface JoinGroupData {
  groupId: string
  alreadyMember: boolean
}

/** 12 chars from a 62-letter alphabet (~71 bits). Rejection sampling avoids modulo bias. */
function newInviteCode(): string {
  let out = ''
  const buf = new Uint8Array(32)
  while (out.length < INVITE_LENGTH) {
    crypto.getRandomValues(buf)
    for (const b of buf) {
      if (b < 248 && out.length < INVITE_LENGTH) out += INVITE_ALPHABET[b % 62]
    }
  }
  return out
}

async function displayName(tools: ActionTools, userId: string): Promise<string> {
  const res = await tools.get<{ name?: string }>('users', userId)
  const name = res.success ? res.data.record.data.name?.trim() : ''
  return name ? name.slice(0, 120) : 'Member'
}

function fail(error: string): ActionResult<never> {
  return { success: false, error }
}

export const createGroup: ActionHandler<Env> = async ({ userId, params, tools }) => {
  const input = CreateGroupInput.safeParse(params)
  if (!input.success) return fail('Give the group a name (1 to 80 characters).')

  const groupId = crypto.randomUUID()
  const inviteCode = newInviteCode()

  // Membership first, so the group row is readable the moment it exists.
  const owner: TeamMember = {
    teamId: groupId,
    userId,
    status: 'active',
    role: 'owner',
    name: await displayName(tools, userId),
  }
  const memberRes = await tools.create('team_members', { ...owner })
  if (!memberRes.success) {
    console.error(`[createGroup] team_members create failed: ${memberRes.error}`)
    return fail('Could not create the group. Please try again.')
  }

  const group: Group = { groupId, name: input.data.name, inviteCode }
  const groupRes = await tools.create('groups', { ...group }, groupId)
  if (!groupRes.success) {
    console.error(`[createGroup] groups create failed: ${groupRes.error}`)
    // Best effort: don't leave a membership pointing at a group that doesn't exist.
    await tools.remove('team_members', memberRes.data.recordId)
    return fail('Could not create the group. Please try again.')
  }

  const data: CreateGroupData = { groupId, inviteCode }
  return { success: true, data }
}

export const joinGroup: ActionHandler<Env> = async ({ userId, params, tools }) => {
  const input = JoinGroupInput.safeParse(params)
  if (!input.success) return fail('This invite link is not valid.')

  // RBAC-off lookup: the caller can't read the group yet, which is the point.
  const groupRes = await tools.query<Record<string, unknown>>('groups', {
    where: { inviteCode: input.data.inviteCode },
    limit: 1,
  })
  if (!groupRes.success) {
    console.error(`[joinGroup] groups lookup failed: ${groupRes.error}`)
    return fail('Could not join the group. Please try again.')
  }
  const groupRow = groupRes.data.records[0]
  if (!groupRow) return fail('This invite link is not valid.')
  const groupId = (groupRow.data as unknown as Group).groupId

  if (await lookupMembership(tools, groupId, userId)) {
    const data: JoinGroupData = { groupId, alreadyMember: true }
    return { success: true, data }
  }

  const member: TeamMember = {
    teamId: groupId,
    userId,
    status: 'active',
    role: 'member',
    name: await displayName(tools, userId),
  }
  // No recordId: `tools.create` with an existing id merges into that row.
  const createRes = await tools.create('team_members', { ...member })
  if (!createRes.success) {
    // `uniqueOn: ['teamId','userId']` refuses a second row. Two tabs opening
    // the link at once land here, and both are members, so it's a success.
    if (createRes.error.startsWith('Duplicate')) {
      const data: JoinGroupData = { groupId, alreadyMember: true }
      return { success: true, data }
    }
    console.error(`[joinGroup] team_members create failed: ${createRes.error}`)
    return fail('Could not join the group. Please try again.')
  }

  const data: JoinGroupData = { groupId, alreadyMember: false }
  return { success: true, data }
}
