/**
 * Session actions (SPEC F5, ARCHITECTURE §5.2): `createSession`,
 * `startPreTest`, `startStudy`.
 *
 * CONTRACT (M5 step 0): inputs and return types are final; handlers are stubs.
 * The client calls them with `callAction<T>(name, params)` from
 * `src/lib/actions.ts`.
 */

import { z } from 'zod'
import type { ActionHandler } from 'deepspace/worker'
import type { Env } from '../../worker'

export const CreateSessionInput = z.object({
  groupId: z.string().min(1).max(100),
  assessmentId: z.string().min(1).max(100),
  durationMin: z.union([z.literal(30), z.literal(60), z.literal(90)]),
})

export const SessionIdInput = z.object({ sessionId: z.string().min(1).max(100) })

export interface CreateSessionData {
  sessionId: string
}

export interface OkData {
  ok: true
}

const notImplemented: ActionHandler<Env> = async () => ({ success: false, error: 'Not implemented yet.' })

export const createSession: ActionHandler<Env> = notImplemented
export const startPreTest: ActionHandler<Env> = notImplemented
export const startStudy: ActionHandler<Env> = notImplemented
