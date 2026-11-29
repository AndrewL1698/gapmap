/**
 * Session actions' checks and writes, with in-memory action tools and a fake
 * model. The real model call is covered by the e2e spec.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ActionHandler, ActionTools } from 'deepspace/worker'
import type { Env } from '../../worker'
import type { RawGenerator } from '../ai/generate'
import type { QuestionOut, SessionQuestions } from '../ai/session-questions'
import type { OutlineOut } from '../ai/study-outline'
import * as studyOutline from '../ai/study-outline'
import type { Session } from '../schemas/sessions-schema'
import { fakeTools, type Row } from '../test/fake-tools'
import { makeCreateSession, makeStartPreTest, makeStartStudy, type CreateSessionData } from './sessions'

// Wrap outlinePrompt so a test can see the per-topic input it was given.
vi.mock('../ai/study-outline', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../ai/study-outline')>()
  return { ...actual, outlinePrompt: vi.fn(actual.outlinePrompt) }
})

const GROUP = 'g1'
const ALICE = 'u-alice' // host
const BOB = 'u-bob' // member, not host
const SESSION = 's1'

function session(extra: Partial<Session> = {}): Row {
  const data: Session = {
    groupId: GROUP,
    hostId: ALICE,
    assessmentId: 'a1',
    durationMin: 60,
    phase: 'lobby',
    aiStatus: 'idle',
    aiError: null,
    outline: null,
    currentBlockIndex: 0,
    blockStartedAt: null,
    ...extra,
  }
  return { recordId: SESSION, data: { ...data } }
}

function seed(extra: Record<string, Row[]> = {}): Record<string, Row[]> {
  return {
    team_members: [
      { recordId: 'm1', data: { teamId: GROUP, userId: ALICE, status: 'active', role: 'owner' } },
      { recordId: 'm2', data: { teamId: GROUP, userId: BOB, status: 'active', role: 'member' } },
    ],
    topics: [
      { recordId: 't1', data: { groupId: GROUP, title: 'Limits', summary: 'eps-delta', week: 1 } },
      { recordId: 't2', data: { groupId: GROUP, title: 'Derivatives', summary: 'rules', week: 2 } },
      { recordId: 't3', data: { groupId: GROUP, title: 'Integrals', summary: 'not on this exam', week: 3 } },
    ],
    assessments: [
      // 'gone' is a deleted topic's stale id.
      { recordId: 'a1', data: { groupId: GROUP, title: 'Prelim 1', date: null, topicIds: ['t1', 't2', 'gone'] } },
      { recordId: 'a-empty', data: { groupId: GROUP, title: 'Quiz', date: null, topicIds: ['gone'] } },
      { recordId: 'a-foreign', data: { groupId: 'g2', title: 'Other', date: null, topicIds: [] } },
    ],
    ...extra,
  }
}

function call(action: ActionHandler<Env>, tools: ActionTools, params: Record<string, unknown>, userId = ALICE) {
  return action({ userId, params, tools, env: {} as Env, callerJwt: 'jwt' })
}

const q = (topicId: string, n: number): QuestionOut => ({
  topicId,
  prompt: `Q${n} on ${topicId}?`,
  options: [`right ${n}`, `wrong a${n}`, `wrong b${n}`, `wrong c${n}`],
  correctIndex: 0,
  explanation: 'because',
})

const aiQuestions: SessionQuestions = {
  pre: [q('t1', 1), q('t2', 2), q('t1', 3), q('t2', 4), q('t1', 5), q('ghost', 6)],
  post: [q('t1', 11), q('t2', 12), q('ghost', 13), q('t1', 14), q('t2', 15), q('t1', 16)],
}

describe('createSession', () => {
  const action = makeCreateSession()
  const params = { groupId: GROUP, assessmentId: 'a1', durationMin: 60 }

  it('creates a lobby session hosted by the caller', async () => {
    const { tools, rows } = fakeTools(seed())
    const res = await call(action, tools, params, BOB)
    expect(res.success).toBe(true)
    const { sessionId } = (res as { data: CreateSessionData }).data
    const [row] = rows('sessions')
    expect(row.recordId).toBe(sessionId)
    expect(row.data).toEqual({
      groupId: GROUP,
      hostId: BOB,
      assessmentId: 'a1',
      durationMin: 60,
      phase: 'lobby',
      aiStatus: 'idle',
      aiError: null,
      outline: null,
      currentBlockIndex: 0,
      blockStartedAt: null,
    })
  })

  it('refuses a non-member', async () => {
    const { tools, rows } = fakeTools(seed())
    expect(await call(action, tools, params, 'u-mallory')).toEqual({
      success: false,
      error: "You're not a member of this group.",
    })
    expect(rows('sessions')).toHaveLength(0)
  })

  it("refuses another group's assessment and a missing one", async () => {
    const { tools, rows } = fakeTools(seed())
    const err = { success: false, error: "That assessment isn't in this group." }
    expect(await call(action, tools, { ...params, assessmentId: 'a-foreign' })).toEqual(err)
    expect(await call(action, tools, { ...params, assessmentId: 'nope' })).toEqual(err)
    expect(rows('sessions')).toHaveLength(0)
  })

  it('refuses a duration other than 30, 60 or 90', async () => {
    const { tools } = fakeTools(seed())
    expect(await call(action, tools, { ...params, durationMin: 45 })).toMatchObject({ success: false })
  })
})

describe('startPreTest', () => {
  const run = (tools: ActionTools, gen: RawGenerator, userId = ALICE) =>
    call(makeStartPreTest(() => gen), tools, { sessionId: SESSION }, userId)

  it('writes pre and post questions, drops unknown topics, keeps the right answer, moves to pretest', async () => {
    const { tools, rows } = fakeTools(seed({ sessions: [session()] }))
    const gen = vi.fn<RawGenerator>().mockResolvedValue(aiQuestions)
    expect(await run(tools, gen)).toEqual({ success: true, data: { ok: true } })
    expect(gen).toHaveBeenCalledTimes(1)

    const qs = rows('questions').map((r) => r.data)
    const pre = qs.filter((d) => d.phase === 'pre')
    const post = qs.filter((d) => d.phase === 'post')
    expect(pre).toHaveLength(5)
    expect(post).toHaveLength(5)
    expect(qs.every((d) => d.topicId !== 'ghost')).toBe(true)
    expect(pre.map((d) => d.order)).toEqual([0, 1, 2, 3, 4])
    expect(post.map((d) => d.order)).toEqual([0, 1, 2, 3, 4])
    for (const d of qs) {
      expect(d).toMatchObject({ groupId: GROUP, sessionId: SESSION, explanation: 'because' })
      // Options are shuffled, but correctIndex still points at the right text.
      const options = d.options as string[]
      expect(options).toHaveLength(4)
      expect(options[d.correctIndex as number]).toMatch(/^right /)
    }
    expect(rows('sessions')[0].data).toMatchObject({ phase: 'pretest', aiStatus: 'idle', aiError: null })
  })

  it("sends only the assessment's existing topics to the model", async () => {
    const { tools } = fakeTools(seed({ sessions: [session()] }))
    const gen = vi.fn<RawGenerator>().mockResolvedValue(aiQuestions)
    await run(tools, gen)
    const { prompt } = gen.mock.calls[0][0]
    expect(prompt).toContain('t1')
    expect(prompt).toContain('Derivatives')
    expect(prompt).not.toContain('Integrals')
    expect(prompt).not.toContain('gone')
  })

  it('refuses a non-host member and a non-member without calling the model', async () => {
    const { tools, rows } = fakeTools(seed({ sessions: [session()] }))
    const gen = vi.fn<RawGenerator>()
    expect(await run(tools, gen, BOB)).toEqual({ success: false, error: 'Only the host can start the pre-test.' })
    expect(await run(tools, gen, 'u-mallory')).toEqual({
      success: false,
      error: "You're not a member of this group.",
    })
    expect(gen).not.toHaveBeenCalled()
    expect(rows('sessions')[0].data.aiStatus).toBe('idle')
  })

  it('refuses a missing session', async () => {
    const { tools } = fakeTools(seed())
    expect(await run(tools, vi.fn<RawGenerator>())).toEqual({ success: false, error: 'Session not found.' })
  })

  it('refuses outside the lobby', async () => {
    const { tools } = fakeTools(seed({ sessions: [session({ phase: 'pretest' })] }))
    const gen = vi.fn<RawGenerator>()
    expect(await run(tools, gen)).toEqual({ success: false, error: 'The pre-test has already started.' })
    expect(gen).not.toHaveBeenCalled()
  })

  it('refuses while already generating', async () => {
    const { tools } = fakeTools(seed({ sessions: [session({ aiStatus: 'generating' })] }))
    const gen = vi.fn<RawGenerator>()
    expect(await run(tools, gen)).toMatchObject({ success: false, error: expect.stringMatching(/Already generating/) })
    expect(gen).not.toHaveBeenCalled()
  })

  it('refuses an assessment with no existing topics, leaving the session idle', async () => {
    const { tools, rows } = fakeTools(seed({ sessions: [session({ assessmentId: 'a-empty' })] }))
    const gen = vi.fn<RawGenerator>()
    expect(await run(tools, gen)).toEqual({
      success: false,
      error: 'This assessment has no topics. Add topics to it first.',
    })
    expect(gen).not.toHaveBeenCalled()
    expect(rows('sessions')[0].data).toMatchObject({ phase: 'lobby', aiStatus: 'idle' })
  })

  it('after two AI failures marks the session failed with a user-safe error and stays in the lobby', async () => {
    const { tools, rows } = fakeTools(seed({ sessions: [session()] }))
    const gen = vi.fn<RawGenerator>().mockRejectedValue(new Error('upstream 529: secret details'))
    const res = await run(tools, gen)
    const error = "The AI couldn't write the questions. Please try again."
    expect(res).toEqual({ success: false, error })
    expect(gen).toHaveBeenCalledTimes(2)
    expect(rows('sessions')[0].data).toMatchObject({ phase: 'lobby', aiStatus: 'failed', aiError: error })
    expect(rows('questions')).toHaveLength(0)
  })

  it('also fails when too few questions are on known topics', async () => {
    const { tools, rows } = fakeTools(seed({ sessions: [session()] }))
    const mostlyGhosts = { ...aiQuestions, pre: [q('t1', 1), ...[2, 3, 4, 5].map((n) => q('ghost', n))] }
    const gen = vi.fn<RawGenerator>().mockResolvedValue(mostlyGhosts)
    expect(await run(tools, gen)).toMatchObject({ success: false })
    expect(gen).toHaveBeenCalledTimes(2)
    expect(rows('sessions')[0].data.aiStatus).toBe('failed')
  })

  it('a retry after failure succeeds and replaces leftover questions instead of duplicating them', async () => {
    const leftover: Row = {
      recordId: 'old-q',
      data: { groupId: GROUP, sessionId: SESSION, phase: 'pre', order: 0, topicId: 't1', prompt: 'old' },
    }
    const otherSession: Row = {
      recordId: 'keep-q',
      data: { groupId: GROUP, sessionId: 's2', phase: 'pre', order: 0, topicId: 't1', prompt: 'other' },
    }
    const { tools, rows } = fakeTools(
      seed({ sessions: [session({ aiStatus: 'failed', aiError: 'x' })], questions: [leftover, otherSession] }),
    )
    const gen = vi.fn<RawGenerator>().mockResolvedValue(aiQuestions)
    expect(await run(tools, gen)).toMatchObject({ success: true })
    const mine = rows('questions').filter((r) => r.data.sessionId === SESSION)
    expect(mine).toHaveLength(10)
    expect(mine.some((r) => r.recordId === 'old-q')).toBe(false)
    expect(rows('questions').some((r) => r.recordId === 'keep-q')).toBe(true)
    expect(rows('sessions')[0].data).toMatchObject({ phase: 'pretest', aiStatus: 'idle', aiError: null })
  })

  it('rolls back the questions and marks failed when a write fails', async () => {
    const { tools, rows } = fakeTools(seed({ sessions: [session()] }))
    const create = tools.create.bind(tools)
    let n = 0
    vi.spyOn(tools, 'create').mockImplementation((c, data) =>
      ++n === 3 ? Promise.resolve({ success: false, error: 'room hiccup' }) : create(c, data),
    )
    const res = await run(tools, vi.fn<RawGenerator>().mockResolvedValue(aiQuestions))
    expect(res).toEqual({ success: false, error: 'Something went wrong. Please try again.' })
    expect(rows('questions')).toHaveLength(0)
    expect(rows('sessions')[0].data).toMatchObject({ phase: 'lobby', aiStatus: 'failed' })
  })

  it('never leaves the session generating when something throws', async () => {
    const { tools, rows } = fakeTools(seed({ sessions: [session()] }))
    vi.spyOn(tools, 'deleteWhere').mockRejectedValue(new Error('boom'))
    const res = await run(tools, vi.fn<RawGenerator>().mockResolvedValue(aiQuestions))
    expect(res).toEqual({ success: false, error: 'Something went wrong. Please try again.' })
    expect(rows('sessions')[0].data).toMatchObject({ phase: 'lobby', aiStatus: 'failed' })
  })
})

describe('startStudy', () => {
  const run = (tools: ActionTools, gen: RawGenerator, userId = ALICE) =>
    call(makeStartStudy(() => gen), tools, { sessionId: SESSION }, userId)

  const question = (id: string, topicId: string, phase: 'pre' | 'post', correctIndex = 1): Row => ({
    recordId: id,
    data: { groupId: GROUP, sessionId: SESSION, phase, order: 0, topicId, prompt: '?', options: [], correctIndex },
  })
  const answer = (id: string, questionId: string, userId: string, choiceIndex: number): Row => ({
    recordId: id,
    data: { groupId: GROUP, sessionId: SESSION, questionId, userId, choiceIndex },
  })
  const rating = (id: string, topicId: string, userId: string, level: number): Row => ({
    recordId: id,
    data: { groupId: GROUP, topicId, userId, level },
  })

  function studySeed(extra: Partial<Session> = {}) {
    return seed({
      sessions: [session({ phase: 'pretest', ...extra })],
      questions: [question('q1', 't1', 'pre'), question('q2', 't1', 'pre'), question('q3', 't1', 'post')],
      answers: [
        answer('x1', 'q1', ALICE, 1), // correct
        answer('x2', 'q1', BOB, 0), // wrong
        answer('x3', 'q2', ALICE, 1), // correct
        answer('x4', 'q2', BOB, 1), // correct
        answer('x5', 'q3', ALICE, 0), // post: must not count
      ],
      confidence: [rating('c1', 't1', ALICE, 0), rating('c2', 't1', BOB, 1), rating('c3', 't3', ALICE, 2)],
    })
  }

  const aiOutline: OutlineOut = {
    blocks: [
      { topicId: 't1', goal: 'g1', activity: 'a1', minutes: 20 },
      { topicId: 'ghost', goal: 'g', activity: 'a', minutes: 10 },
      { topicId: 't2', goal: 'g2', activity: 'a2', minutes: 10 },
    ],
  }

  // Braces matter: a function returned from beforeEach runs as a teardown.
  beforeEach(() => {
    vi.mocked(studyOutline.outlinePrompt).mockClear()
  })

  it('writes a normalised outline and starts block 0', async () => {
    const { tools, rows } = fakeTools(studySeed())
    const before = Date.now()
    const res = await run(tools, vi.fn<RawGenerator>().mockResolvedValue(aiOutline))
    expect(res).toEqual({ success: true, data: { ok: true } })

    const data = rows('sessions')[0].data
    expect(data).toMatchObject({ phase: 'study', currentBlockIndex: 0, aiStatus: 'idle', aiError: null })
    expect(data.blockStartedAt).toBeGreaterThanOrEqual(before)
    const outline = data.outline as { topicId: string; minutes: number }[]
    expect(outline.map((b) => b.topicId)).toEqual(['t1', 't2'])
    expect(outline.reduce((sum, b) => sum + b.minutes, 0)).toBe(60)
  })

  it('gives the model group confidence and pre-test accuracy per topic', async () => {
    const { tools } = fakeTools(studySeed({ durationMin: 30 }))
    const gen = vi.fn<RawGenerator>().mockResolvedValue(aiOutline)
    await run(tools, gen)

    expect(studyOutline.outlinePrompt).toHaveBeenCalledWith(
      [
        { topicId: 't1', title: 'Limits', confidenceMean: 0.5, raters: 2, preAccuracy: 0.75, preAnswers: 4 },
        { topicId: 't2', title: 'Derivatives', confidenceMean: null, raters: 0, preAccuracy: null, preAnswers: 0 },
      ],
      30,
    )
    // ...and that prompt is exactly what the model received.
    const sent = vi.mocked(studyOutline.outlinePrompt).mock.results[0].value as string
    expect(gen.mock.calls[0][0].prompt).toBe(sent)
    expect(sent).toContain('t1')
    expect(sent).not.toContain('t3')
  })

  it('refuses before the pre-test and after study started', async () => {
    const gen = vi.fn<RawGenerator>()
    const lobby = fakeTools(seed({ sessions: [session({ phase: 'lobby' })] }))
    expect(await run(lobby.tools, gen)).toEqual({ success: false, error: 'Start the pre-test first.' })
    const study = fakeTools(seed({ sessions: [session({ phase: 'study' })] }))
    expect(await run(study.tools, gen)).toEqual({ success: false, error: 'Study has already started.' })
    expect(gen).not.toHaveBeenCalled()
  })

  it('refuses a non-host member and while generating', async () => {
    const gen = vi.fn<RawGenerator>()
    const a = fakeTools(studySeed())
    expect(await run(a.tools, gen, BOB)).toEqual({ success: false, error: 'Only the host can start studying.' })
    const b = fakeTools(studySeed({ aiStatus: 'generating' }))
    expect(await run(b.tools, gen)).toMatchObject({ success: false, error: expect.stringMatching(/Already generating/) })
    expect(gen).not.toHaveBeenCalled()
  })

  it('on AI failure marks failed and stays in the pre-test; a retry then succeeds', async () => {
    const { tools, rows } = fakeTools(studySeed())
    const error = "The AI couldn't plan the study blocks. Please try again."
    expect(await run(tools, vi.fn<RawGenerator>().mockRejectedValue(new Error('nope')))).toEqual({
      success: false,
      error,
    })
    expect(rows('sessions')[0].data).toMatchObject({ phase: 'pretest', aiStatus: 'failed', aiError: error, outline: null })

    expect(await run(tools, vi.fn<RawGenerator>().mockResolvedValue(aiOutline))).toMatchObject({ success: true })
    expect(rows('sessions')[0].data).toMatchObject({ phase: 'study', aiStatus: 'idle', aiError: null })
  })
})
