/**
 * Group membership. The collection name and the `teamId` / `userId` / `status`
 * columns are fixed by the SDK: the `'team'` permission level resolves
 * membership with hardcoded SQL against `c_team_members.col_teamid /
 * col_userid / col_status` (docs: /concepts/permissions). Don't rename them.
 *
 * Only the `createGroup` / `joinGroup` server actions write here. Every client
 * role has `create: false` — otherwise anyone could add themselves to any
 * group, since the SDK doesn't membership-check `create` (DECISIONS D10).
 */

import type { CollectionSchema } from 'deepspace/schema'

export type MemberStatus = 'active' | 'removed'
export type MemberRole = 'owner' | 'member'

export interface TeamMember {
  /** The group's id (`groups.groupId`). */
  teamId: string
  userId: string
  status: MemberStatus
  role: MemberRole
  /** Display name copied from the users row at join time (DECISIONS D20). */
  name: string
}

const noAccess = { read: false, create: false, update: false, delete: false } as const
const memberRules = { read: 'team', create: false, update: false, delete: false } as const

export const teamMembersSchema: CollectionSchema = {
  name: 'team_members',
  columns: [
    { name: 'teamId', storage: 'text', interpretation: 'plain', required: true, immutable: true },
    { name: 'userId', storage: 'text', interpretation: 'plain', required: true, immutable: true },
    {
      name: 'status',
      storage: 'text',
      interpretation: { kind: 'select', options: ['active', 'removed'] },
      default: 'active',
    },
    {
      name: 'role',
      storage: 'text',
      interpretation: { kind: 'select', options: ['owner', 'member'] },
      required: true,
    },
    { name: 'name', storage: 'text', interpretation: 'plain', maxLength: 120 },
  ],
  teamField: 'teamId',
  ownerField: 'userId',
  uniqueOn: ['teamId', 'userId'],
  permissions: {
    '*': noAccess,
    viewer: noAccess,
    member: memberRules,
    admin: memberRules,
  },
}
