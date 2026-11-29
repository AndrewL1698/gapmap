/**
 * Answers: one member's choice on one question. ARCHITECTURE §3.
 *
 * - `userBound` on `userId` + `uniqueOn: ['questionId','userId']`: a member
 *   answers once, only as themselves. A second create is refused.
 * - No `correct` column: correctness is computed from
 *   `questions.correctIndex`, so it can't be forged.
 * - Same create gap as the other client-creatable rows (DECISIONS D11).
 */

import type { CollectionSchema } from 'deepspace/schema'

export interface Answer {
  groupId: string
  sessionId: string
  questionId: string
  userId: string
  choiceIndex: number
}

const noAccess = { read: false, create: false, update: false, delete: false } as const
const memberRules = { read: 'team', create: true, update: false, delete: false } as const

export const answersSchema: CollectionSchema = {
  name: 'answers',
  columns: [
    { name: 'groupId', storage: 'text', interpretation: 'plain', required: true, immutable: true },
    { name: 'sessionId', storage: 'text', interpretation: 'plain', required: true, immutable: true },
    { name: 'questionId', storage: 'text', interpretation: 'plain', required: true, immutable: true },
    { name: 'userId', storage: 'text', interpretation: 'plain', userBound: true, immutable: true },
    { name: 'choiceIndex', storage: 'number', interpretation: 'plain', required: true },
  ],
  teamField: 'groupId',
  ownerField: 'userId',
  uniqueOn: ['questionId', 'userId'],
  permissions: {
    '*': noAccess,
    viewer: noAccess,
    member: memberRules,
    admin: memberRules, // DECISIONS D22
  },
}
