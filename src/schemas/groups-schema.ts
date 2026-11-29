/**
 * Groups — one study group per row. See docs/ARCHITECTURE.md §2–3.
 *
 * Isolation: `read: 'team'` + `teamField: 'groupId'` means the record room
 * only returns a group row to callers with an active `team_members` row for
 * it (filtered in SQL before anything crosses the socket). `create` is
 * role-only in the SDK, so no client can create a group directly — the
 * `createGroup` server action is the only writer (DECISIONS D10).
 */

import type { CollectionSchema, RolePermissions } from 'deepspace/schema'

export interface Group {
  /** Equals the recordId; the teamField that `team_members.teamId` points at. */
  groupId: string
  name: string
  /** 12-char URL-safe code carried by the invite link. */
  inviteCode: string
  /**
   * Epoch ms when a `generateMap` call took the generation lock; null when
   * free. Written only by the action (DECISIONS D24). Members see it live,
   * so the paste panel can say someone else is generating.
   */
  mapGenStartedAt?: number | null
}

const noAccess = { read: false, create: false, update: false, delete: false } as const
// The owner may rename the group, and nothing else: `mapGenStartedAt` is the
// generateMap lock and only the action writes it (D24).
const memberRules: RolePermissions = {
  read: 'team',
  create: false,
  update: 'own',
  delete: false,
  writableFields: ['name'],
}

export const groupsSchema: CollectionSchema = {
  name: 'groups',
  columns: [
    { name: 'groupId', storage: 'text', interpretation: 'plain', required: true, immutable: true },
    { name: 'name', storage: 'text', interpretation: 'plain', required: true, maxLength: 80 },
    { name: 'inviteCode', storage: 'text', interpretation: 'plain', required: true, immutable: true },
    { name: 'mapGenStartedAt', storage: 'number', interpretation: 'plain' },
  ],
  teamField: 'groupId',
  permissions: {
    '*': noAccess,
    viewer: noAccess,
    member: memberRules,
    // Same as member on purpose: "visible only to group members" holds even
    // for the app owner account (DECISIONS D22).
    admin: memberRules,
  },
}
