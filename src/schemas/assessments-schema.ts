/**
 * Assessments: graded events from the syllabus (GLOSSARY "Assessment").
 * ARCHITECTURE §3. `generateMap` writes the first set; members edit the
 * title, date and covered topics by hand.
 *
 * Same create gap as topics (DECISIONS D11).
 */

import type { CollectionSchema } from 'deepspace/schema'

export interface Assessment {
  groupId: string
  title: string
  /** ISO `YYYY-MM-DD`, or null when the syllabus gives no date. */
  date: string | null
  /** Topic recordIds. May hold ids of topics deleted since; readers skip those. */
  topicIds: string[]
}

const noAccess = { read: false, create: false, update: false, delete: false } as const
const memberRules = { read: 'team', create: true, update: 'team', delete: 'team' } as const

export const assessmentsSchema: CollectionSchema = {
  name: 'assessments',
  columns: [
    { name: 'groupId', storage: 'text', interpretation: 'plain', required: true, immutable: true },
    { name: 'title', storage: 'text', interpretation: 'plain', required: true, maxLength: 80 },
    { name: 'date', storage: 'text', interpretation: { kind: 'date' } },
    { name: 'topicIds', storage: 'text', interpretation: { kind: 'json' } },
  ],
  teamField: 'groupId',
  permissions: {
    '*': noAccess,
    viewer: noAccess,
    member: memberRules,
    admin: memberRules, // DECISIONS D22
  },
}
