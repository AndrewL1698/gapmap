/**
 * Confidence ratings: one member's self-rating on one topic (GLOSSARY
 * "Confidence rating"). ARCHITECTURE §3.
 *
 * - `userBound` on `userId`: the record room stamps the caller's id on create
 *   and keeps it on update, so no one can rate as someone else.
 * - `uniqueOn: ['topicId','userId']`: a second rating for the same topic is
 *   refused (`Duplicate: …`), so a change is a `put` on the existing row.
 * - `update`/`delete` are `'own'`: only the rater can change or clear it.
 *
 * Same create gap as topics (DECISIONS D11): a client that knows a groupId
 * can insert a row into it, though only ever as itself.
 */

import type { CollectionSchema } from 'deepspace/schema'

/** 0 red (not confident), 1 yellow, 2 green (confident). */
export type ConfidenceLevel = 0 | 1 | 2

export interface Confidence {
  groupId: string
  topicId: string
  userId: string
  level: ConfidenceLevel
}

const noAccess = { read: false, create: false, update: false, delete: false } as const
const memberRules = { read: 'team', create: true, update: 'own', delete: 'own' } as const

export const confidenceSchema: CollectionSchema = {
  name: 'confidence',
  columns: [
    { name: 'groupId', storage: 'text', interpretation: 'plain', required: true, immutable: true },
    { name: 'topicId', storage: 'text', interpretation: 'plain', required: true, immutable: true },
    { name: 'userId', storage: 'text', interpretation: 'plain', userBound: true, immutable: true },
    { name: 'level', storage: 'number', interpretation: 'plain', required: true },
  ],
  teamField: 'groupId',
  ownerField: 'userId',
  uniqueOn: ['topicId', 'userId'],
  permissions: {
    '*': noAccess,
    viewer: noAccess,
    member: memberRules,
    admin: memberRules, // DECISIONS D22
  },
}
