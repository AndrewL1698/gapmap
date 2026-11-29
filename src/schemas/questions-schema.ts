/**
 * Questions: AI-generated multiple-choice items for a session's pre-test and
 * post-test (GLOSSARY "Pre-test"/"Post-test"). ARCHITECTURE §3.
 *
 * Written only by `startPreTest` (C/U/D `false`). `correctIndex` is readable
 * by members: accepted known gap (DECISIONS D17).
 */

import type { CollectionSchema } from 'deepspace/schema'

export type QuestionPhase = 'pre' | 'post'

export interface Question {
  groupId: string
  sessionId: string
  phase: QuestionPhase
  /** Display order within its phase, from 0. */
  order: number
  topicId: string
  prompt: string
  /** Exactly 4 options. */
  options: string[]
  /** 0 to 3. */
  correctIndex: number
  explanation: string
}

const noAccess = { read: false, create: false, update: false, delete: false } as const
const memberRules = { read: 'team', create: false, update: false, delete: false } as const

export const questionsSchema: CollectionSchema = {
  name: 'questions',
  columns: [
    { name: 'groupId', storage: 'text', interpretation: 'plain', required: true, immutable: true },
    { name: 'sessionId', storage: 'text', interpretation: 'plain', required: true, immutable: true },
    { name: 'phase', storage: 'text', interpretation: { kind: 'select', options: ['pre', 'post'] }, required: true },
    { name: 'order', storage: 'number', interpretation: 'plain' },
    { name: 'topicId', storage: 'text', interpretation: 'plain', required: true },
    { name: 'prompt', storage: 'text', interpretation: 'plain', required: true },
    { name: 'options', storage: 'text', interpretation: { kind: 'json' } },
    { name: 'correctIndex', storage: 'number', interpretation: 'plain' },
    { name: 'explanation', storage: 'text', interpretation: 'plain' },
  ],
  teamField: 'groupId',
  permissions: {
    '*': noAccess,
    viewer: noAccess,
    member: memberRules,
    admin: memberRules, // DECISIONS D22
  },
}
