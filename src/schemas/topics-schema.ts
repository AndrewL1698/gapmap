/**
 * Topics: one unit of course content (GLOSSARY "Topic"). ARCHITECTURE §3.
 *
 * The map's nodes point at topics by recordId; titles and summaries live
 * here, never in canvas shape props (DECISIONS D2). `generateMap` writes the
 * first set; members add, rename and delete them from the map (M3).
 *
 * `create: true` is role-only in the SDK, so a client that knows a groupId
 * can insert a topic into it. Accepted known gap (DECISIONS D11).
 */

import type { CollectionSchema } from 'deepspace/schema'

export interface Topic {
  groupId: string
  title: string
  summary: string
  /** The week it is taught, when the syllabus says. */
  week: number | null
}

const noAccess = { read: false, create: false, update: false, delete: false } as const
const memberRules = { read: 'team', create: true, update: 'team', delete: 'team' } as const

export const topicsSchema: CollectionSchema = {
  name: 'topics',
  columns: [
    { name: 'groupId', storage: 'text', interpretation: 'plain', required: true, immutable: true },
    { name: 'title', storage: 'text', interpretation: 'plain', required: true, maxLength: 80 },
    { name: 'summary', storage: 'text', interpretation: 'plain', maxLength: 200 },
    { name: 'week', storage: 'number', interpretation: 'plain' },
  ],
  teamField: 'groupId',
  permissions: {
    '*': noAccess,
    viewer: noAccess,
    member: memberRules,
    admin: memberRules, // DECISIONS D22
  },
}
