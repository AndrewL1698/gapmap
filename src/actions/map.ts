/**
 * `generateMap`: syllabus text → AI → topics + assessments (SPEC F2,
 * ARCHITECTURE §5.2 / §6.1).
 *
 * Runs RBAC-off, so it checks membership itself. It only ever writes into
 * the caller's own group, and only while that group has no topics
 * (DECISIONS D18). A lock on the group row (`mapGenStartedAt`, D24) stops two
 * members generating at once, which would duplicate the map and the bill.
 *
 * The canvas has no documented server-side write API (§9 #11), so the action
 * returns topic ids and resolved edges and the calling client places the
 * nodes.
 */

import { z } from 'zod'
import type { ActionHandler, ActionResult, ActionTools } from 'deepspace/worker'
import type { Env } from '../../worker'
import type { Group } from '../schemas/groups-schema'
import type { Topic } from '../schemas/topics-schema'
import type { Assessment } from '../schemas/assessments-schema'
import { requireMember } from '../server/membership'
import { deepSpaceGenerator, generateStructured, type RawGenerator } from '../ai/generate'
import {
  SYLLABUS_INSTRUCTIONS,
  SyllabusMapSchema,
  checkSyllabusMap,
  resolveMap,
  syllabusPrompt,
} from '../ai/syllabus-map'

export const SYLLABUS_MIN = 200
export const SYLLABUS_MAX = 50_000
/** A lock older than this is from a call that died; it no longer blocks. */
export const MAP_LOCK_STALE_MS = 3 * 60_000

const GenerateMapInput = z.object({
  groupId: z.string().min(1).max(100),
  syllabusText: z.string().trim().min(SYLLABUS_MIN).max(SYLLABUS_MAX),
})

export interface GeneratedTopic {
  topicId: string
  title: string
  week: number | null
}

export interface GeneratedEdge {
  fromTopicId: string
  toTopicId: string
  kind: 'prerequisite' | 'related'
}

export interface GenerateMapData {
  /** In the AI's teaching order. */
  topics: GeneratedTopic[]
  edges: GeneratedEdge[]
}

function fail(error: string): ActionResult<never> {
  return { success: false, error }
}

const GENERIC_ERROR = "Couldn't generate the map. Please try again."

async function groupHasTopics(tools: ActionTools, groupId: string): Promise<boolean> {
  const res = await tools.query('topics', { where: { groupId }, limit: 1 })
  if (!res.success) throw new Error(`topics lookup failed: ${res.error}`)
  return res.data.records.length > 0
}

/** Removes every topic and assessment in the group. Only used while it had none before this call. */
async function rollback(tools: ActionTools, groupId: string): Promise<void> {
  for (const collection of ['assessments', 'topics']) {
    for (let i = 0; i < 5; i++) {
      const res = await tools.deleteWhere(collection, { groupId }, 100)
      if (!res.success || res.data.deleted < 100) break
    }
  }
}

/** The handler with the model call injectable, so tests can drive it without AI. */
export function makeGenerateMap(
  makeGenerator: (env: Env) => RawGenerator,
): ActionHandler<Env> {
  return async ({ userId, params, tools, env }) => {
    const input = GenerateMapInput.safeParse(params)
    if (!input.success) {
      return fail(
        `Paste between ${SYLLABUS_MIN.toLocaleString()} and ${SYLLABUS_MAX.toLocaleString()} characters of syllabus text.`,
      )
    }
    const { groupId, syllabusText } = input.data

    const refusal = await requireMember(tools, groupId, userId)
    if (refusal) return refusal

    const groupRes = await tools.get<Record<string, unknown>>('groups', groupId)
    if (!groupRes.success) return fail(GENERIC_ERROR)
    const group = groupRes.data.record.data as unknown as Group

    if (await groupHasTopics(tools, groupId)) {
      return fail('This group already has a map.')
    }
    const lockedAt = group.mapGenStartedAt ?? null
    if (lockedAt && Date.now() - lockedAt < MAP_LOCK_STALE_MS) {
      return fail('Someone in your group is already generating the map.')
    }

    const lock = await tools.update('groups', groupId, { mapGenStartedAt: Date.now() })
    if (!lock.success) {
      console.error(`[generateMap] lock failed: ${lock.error}`)
      return fail(GENERIC_ERROR)
    }

    try {
      const started = Date.now()
      const result = await generateStructured(makeGenerator(env), {
        schema: SyllabusMapSchema,
        instructions: SYLLABUS_INSTRUCTIONS,
        prompt: syllabusPrompt(syllabusText),
        check: checkSyllabusMap,
      })
      console.info(
        `[generateMap] group=${groupId} ok=${result.ok} attempts=${result.attempts} ms=${Date.now() - started}`,
      )
      if (!result.ok) {
        console.error(`[generateMap] AI failed: ${result.error}`)
        return fail("The AI couldn't turn this syllabus into a map. Please try again.")
      }
      const map = resolveMap(result.value)

      // Re-check: a member may have added a topic while the model ran.
      if (await groupHasTopics(tools, groupId)) return fail('This group already has a map.')

      const topicWrites = await Promise.all(
        map.topics.map((t) => {
          const topic: Topic = { groupId, title: t.title, summary: t.summary, week: t.week }
          return tools.create('topics', { ...topic })
        }),
      )
      const keyToId = new Map<string, string>()
      for (const [i, res] of topicWrites.entries()) {
        if (!res.success) {
          console.error(`[generateMap] topic create failed: ${res.error}`)
          await rollback(tools, groupId)
          return fail(GENERIC_ERROR)
        }
        keyToId.set(map.topics[i].key, res.data.recordId)
      }

      const assessmentWrites = await Promise.all(
        map.assessments.map((a) => {
          const assessment: Assessment = {
            groupId,
            title: a.title,
            date: a.date,
            topicIds: a.topicKeys.map((k) => keyToId.get(k)!),
          }
          return tools.create('assessments', { ...assessment })
        }),
      )
      const failedAssessment = assessmentWrites.find((r) => !r.success)
      if (failedAssessment && !failedAssessment.success) {
        console.error(`[generateMap] assessment create failed: ${failedAssessment.error}`)
        await rollback(tools, groupId)
        return fail(GENERIC_ERROR)
      }

      const data: GenerateMapData = {
        topics: map.topics.map((t) => ({ topicId: keyToId.get(t.key)!, title: t.title, week: t.week })),
        edges: map.edges.map((e) => ({
          fromTopicId: keyToId.get(e.from)!,
          toTopicId: keyToId.get(e.to)!,
          kind: e.kind,
        })),
      }
      return { success: true, data }
    } finally {
      const unlock = await tools.update('groups', groupId, { mapGenStartedAt: null })
      if (!unlock.success) console.error(`[generateMap] unlock failed: ${unlock.error}`)
    }
  }
}

export const generateMap = makeGenerateMap((env) => deepSpaceGenerator(env))
