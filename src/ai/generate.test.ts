import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { generateStructured, type RawGenerator } from './generate'

const schema = z.object({ n: z.number().int() })
const request = { schema, instructions: 'i', prompt: 'p' }

describe('generateStructured', () => {
  it('returns the first valid result', async () => {
    const gen = vi.fn<RawGenerator>().mockResolvedValue({ n: 1 })
    expect(await generateStructured(gen, request)).toEqual({ ok: true, value: { n: 1 }, attempts: 1 })
    expect(gen).toHaveBeenCalledTimes(1)
  })

  it('retries once after a throw or a schema mismatch', async () => {
    const thrower = vi.fn<RawGenerator>().mockRejectedValueOnce(new Error('proxy 500')).mockResolvedValue({ n: 2 })
    expect(await generateStructured(thrower, request)).toMatchObject({ ok: true, attempts: 2 })
    const mismatch = vi.fn<RawGenerator>().mockResolvedValueOnce({ n: 'two' }).mockResolvedValue({ n: 2 })
    expect(await generateStructured(mismatch, request)).toMatchObject({ ok: true, attempts: 2 })
  })

  it('retries when the semantic check fails', async () => {
    const gen = vi.fn<RawGenerator>().mockResolvedValueOnce({ n: -1 }).mockResolvedValue({ n: 3 })
    const res = await generateStructured(gen, { ...request, check: (v) => (v.n < 0 ? 'negative' : null) })
    expect(res).toMatchObject({ ok: true, value: { n: 3 }, attempts: 2 })
  })

  it('gives up after two failures without throwing', async () => {
    const gen = vi.fn<RawGenerator>().mockRejectedValue(new Error('bad model id'))
    const res = await generateStructured(gen, request)
    expect(res).toEqual({ ok: false, error: 'Error: bad model id', attempts: 2 })
    expect(gen).toHaveBeenCalledTimes(2)
  })
})
