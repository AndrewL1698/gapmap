/**
 * Sessions: one live study session run by a host (GLOSSARY "Session").
 * ARCHITECTURE §3.
 *
 * - Created only by `createSession` (C `false`); AI-backed transitions
 *   (`startPreTest`, `startStudy`) are actions too, so the host can't forge
 *   `outline`.
 * - `ownerField: 'hostId'` + `update: 'own'` + `writableFields`: only the host
 *   can write, and only the phase and block-pacing fields.
 * - The countdown is derived from `blockStartedAt` (epoch ms), never ticked.
 */

import type { CollectionSchema, RolePermissions } from 'deepspace/schema'

export type SessionPhase = 'lobby' | 'pretest' | 'study' | 'posttest' | 'results'
export type SessionAiStatus = 'idle' | 'generating' | 'failed'
export type SessionDuration = 30 | 60 | 90

export const SESSION_DURATIONS: readonly SessionDuration[] = [30, 60, 90]

/** One study block (ARCHITECTURE §6.3). Minutes across blocks sum to `durationMin`. */
export interface OutlineBlock {
  topicId: string
  goal: string
  activity: string
  minutes: number
}

export interface Session {
  groupId: string
  hostId: string
  assessmentId: string
  durationMin: SessionDuration
  phase: SessionPhase
  aiStatus: SessionAiStatus
  aiError: string | null
  outline: OutlineBlock[] | null
  currentBlockIndex: number
  /** Epoch ms when the current block started; null before study. */
  blockStartedAt: number | null
}

const noAccess = { read: false, create: false, update: false, delete: false } as const
const memberRules: RolePermissions = {
  read: 'team',
  create: false,
  update: 'own',
  delete: false,
  writableFields: ['phase', 'currentBlockIndex', 'blockStartedAt'],
}

export const sessionsSchema: CollectionSchema = {
  name: 'sessions',
  columns: [
    { name: 'groupId', storage: 'text', interpretation: 'plain', required: true, immutable: true },
    { name: 'hostId', storage: 'text', interpretation: 'plain', required: true, immutable: true },
    { name: 'assessmentId', storage: 'text', interpretation: 'plain', required: true },
    { name: 'durationMin', storage: 'number', interpretation: 'plain', required: true },
    {
      name: 'phase',
      storage: 'text',
      interpretation: { kind: 'select', options: ['lobby', 'pretest', 'study', 'posttest', 'results'] },
      default: 'lobby',
    },
    {
      name: 'aiStatus',
      storage: 'text',
      interpretation: { kind: 'select', options: ['idle', 'generating', 'failed'] },
      default: 'idle',
    },
    { name: 'aiError', storage: 'text', interpretation: 'plain' },
    { name: 'outline', storage: 'text', interpretation: { kind: 'json' } },
    { name: 'currentBlockIndex', storage: 'number', interpretation: 'plain', default: 0 },
    { name: 'blockStartedAt', storage: 'number', interpretation: 'plain' },
  ],
  teamField: 'groupId',
  ownerField: 'hostId',
  permissions: {
    '*': noAccess,
    viewer: noAccess,
    member: memberRules,
    admin: memberRules, // DECISIONS D22
  },
}
