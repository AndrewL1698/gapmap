/**
 * In-memory `ActionTools` for action unit tests: enough of the record room
 * (create/update/get/query/deleteWhere/remove with equality `where`) to drive
 * a handler without a worker. Not a test file itself, so Vitest doesn't run it.
 */
import type { ActionTools } from 'deepspace/worker'

export type Row = { recordId: string; data: Record<string, unknown> }

export function fakeTools(seed: Record<string, Row[]> = {}) {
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
