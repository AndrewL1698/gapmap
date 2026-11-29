/**
 * generateMap's checks and writes, with in-memory action tools and a fake
 * model. The real model call is covered by the e2e spec.
 */
import { describe, expect, it, vi } from 'vitest'
import type { ActionTools } from 'deepspace/worker'
import type { Env } from '../../worker'
import type { RawGenerator } from '../ai/generate'
import type { SyllabusMap } from '../ai/syllabus-map'
import { MAP_LOCK_STALE_MS } from '../lib/map-limits'
import { makeGenerateMap, type GenerateMapData } from './map'

type Row = { recordId: string; data: Record<string, unknown> }

function fakeTools(seed: Record<string, Row[]> = {}) {
  const db = new Map<string, Map<string, Row>>()
  for (const [c, rows] of Object.entries(seed)) db.set(c, new Map(rows.map((r) => [r.recordId, r])))
  const coll = (c: string) => db.get(c) ?? db.set(c, new Map()).get(c)!
  const matches = (r: Row, where: Record<string, unknown> = {}) =>
    Object.entries(where).every(([k, v]) => r.data[k] === v)
  let n = 0
  const ok = <T>(data: T) => Promise.resolve({ success: true as const, data })
  const tools = {
    create: (c: string, data: Record<string, unknown>) => {
      const recordId = `${c}-${++n}`
      coll(c).set(recordId, { recordId, data: { ...data } })
      return ok({ recordId })
    },
    update: (c: string, id: string, data: Record<string, unknown>) => {
      const row = coll(c).get(id)!
      row.data = { ...row.data, ...data }
      return ok({ recordId: id })
    },
    get: (c: string, id: string) => {
      const row = coll(c).get(id)
      return row ? ok({ record: row }) : Promise.resolve({ success: false as const, error: 'not found' })
    },
    query: (c: string, o: { where?: Record<string, unknown>; limit?: number } = {}) =>
      ok({ records: [...coll(c).values()].filter((r) => matches(r, o.where)).slice(0, o.limit ?? 1000) }),
    deleteWhere: (c: string, where: Record<string, unknown>) => {
      let deleted = 0
      for (const r of [...coll(c).values()]) if (matches(r, where)) (coll(c).delete(r.recordId), deleted++)
      return ok({ deleted })
    },
    remove: (c: string, id: string) => (coll(c).delete(id), ok({ recordId: id })),
  }
  return { tools: tools as unknown as ActionTools, rows: (c: string) => [...coll(c).values()] }
}

const GROUP = 'g1'
const ALICE = 'u-alice'
const syllabusText = 'Week 1: limits. '.repeat(20)

function seed(extra: Record<string, unknown> = {}) {
  return {
    groups: [{ recordId: GROUP, data: { groupId: GROUP, name: 'Calc', inviteCode: 'x', ...extra } }],
    team_members: [{ recordId: 'm1', data: { teamId: GROUP, userId: ALICE, status: 'active', role: 'owner' } }],
  }
}

const aiMap: SyllabusMap = {
  topics: Array.from({ length: 8 }, (_, i) => ({ key: `t${i}`, title: `T${i}`, summary: 's', week: i < 4 ? 1 : null })),
  edges: [
    { from: 't0', to: 't1', kind: 'prerequisite' },
    { from: 't0', to: 'ghost', kind: 'related' },
  ],
  assessments: [{ title: 'Prelim 1', date: '2026-10-13', topicKeys: ['t0', 't1', 'ghost'] }],
}

function run(tools: ActionTools, generator: RawGenerator, params: Record<string, unknown> = {}, userId = ALICE) {
  const action = makeGenerateMap(() => generator)
  return action({ userId, params: { groupId: GROUP, syllabusText, ...params }, tools, env: {} as Env, callerJwt: 'jwt' })
}

describe('generateMap', () => {
  it('writes topics and assessments, maps keys to ids, drops dangling refs, releases the lock', async () => {
    const { tools, rows } = fakeTools(seed())
    const res = await run(tools, vi.fn<RawGenerator>().mockResolvedValue(aiMap))
    expect(res.success).toBe(true)
    const data = (res as { data: GenerateMapData }).data
    expect(data.topics).toHaveLength(8)
    expect(rows('topics')).toHaveLength(8)
    expect(rows('topics')[0].data).toEqual({ groupId: GROUP, title: 'T0', summary: 's', week: 1 })
    const [t0, t1] = data.topics.map((t) => t.topicId)
    expect(data.edges).toEqual([{ fromTopicId: t0, toTopicId: t1, kind: 'prerequisite' }])
    expect(rows('assessments').map((r) => r.data)).toEqual([
      { groupId: GROUP, title: 'Prelim 1', date: '2026-10-13', topicIds: [t0, t1] },
    ])
    expect(rows('groups')[0].data.mapGenStartedAt).toBeNull()
  })

  it('refuses a non-member without calling the model', async () => {
    const { tools, rows } = fakeTools(seed())
    const gen = vi.fn<RawGenerator>()
    const res = await run(tools, gen, {}, 'u-mallory')
    expect(res).toEqual({ success: false, error: "You're not a member of this group." })
    expect(gen).not.toHaveBeenCalled()
    expect(rows('topics')).toHaveLength(0)
  })

  it('refuses a group that already has topics', async () => {
    const { tools } = fakeTools({ ...seed(), topics: [{ recordId: 'x', data: { groupId: GROUP, title: 'Old' } }] })
    const gen = vi.fn<RawGenerator>()
    expect(await run(tools, gen)).toEqual({ success: false, error: 'This group already has a map.' })
    expect(gen).not.toHaveBeenCalled()
  })

  it('refuses while a fresh lock is held, ignores a stale one', async () => {
    const fresh = fakeTools(seed({ mapGenStartedAt: Date.now() - 1000 }))
    const gen = vi.fn<RawGenerator>().mockResolvedValue(aiMap)
    expect(await run(fresh.tools, gen)).toMatchObject({ success: false, error: expect.stringMatching(/already generating/) })
    expect(gen).not.toHaveBeenCalled()

    const stale = fakeTools(seed({ mapGenStartedAt: Date.now() - MAP_LOCK_STALE_MS - 1000 }))
    expect(await run(stale.tools, gen)).toMatchObject({ success: true })
  })

  it('rejects too-short text', async () => {
    const { tools } = fakeTools(seed())
    expect(await run(tools, vi.fn<RawGenerator>(), { syllabusText: 'short' })).toMatchObject({ success: false })
  })

  it('after two AI failures returns a user-safe error, writes nothing, releases the lock', async () => {
    const { tools, rows } = fakeTools(seed())
    const gen = vi.fn<RawGenerator>().mockRejectedValue(new Error('invalid model id'))
    const res = await run(tools, gen)
    expect(res).toEqual({ success: false, error: "The AI couldn't turn this syllabus into a map. Please try again." })
    expect(gen).toHaveBeenCalledTimes(2)
    expect(rows('topics')).toHaveLength(0)
    expect(rows('groups')[0].data.mapGenStartedAt).toBeNull()
  })
})
