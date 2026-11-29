/**
 * A live study session once its row is loaded (SPEC F5, ARCHITECTURE §3 and
 * §5.2). Loads the group's topics, members and assessments plus the
 * session's questions and answers, and switches on `phase`.
 *
 * Host transitions:
 * - AI steps (`startPreTest`, `startStudy`) are server actions; the shared
 *   `aiStatus` on the row drives everyone's progress / error line.
 * - Block pacing and `study → posttest → results` are client `put`s, which
 *   RBAC allows only for the host (`update: 'own'` + `writableFields`).
 * Host controls render only for the host and stay disabled while a call is
 * pending or before the record room can write.
 */

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth, useMutations, usePresenceRoom, useQuery, type RecordData } from 'deepspace'
import { Badge, Button } from '@/components/ui'
import { callAction } from '@/lib/actions'
import { cn } from '@/lib/utils'
import type { OkData } from '../../actions/sessions'
import type { Answer } from '../../schemas/answers-schema'
import type { Assessment } from '../../schemas/assessments-schema'
import type { Question, QuestionPhase } from '../../schemas/questions-schema'
import type { Session, SessionPhase } from '../../schemas/sessions-schema'
import type { TeamMember } from '../../schemas/team-members-schema'
import type { Topic } from '../../schemas/topics-schema'
import { AiStatusBanner } from './AiStatusBanner'
import { PHASES, PHASE_LABEL, writeErrorMessage } from './format'
import { Lobby, type PresentMember } from './Lobby'
import { ResultsTable } from './ResultsTable'
import { StudyPhase } from './StudyPhase'
import { TestPhase } from './TestPhase'

type AiAction = 'startPreTest' | 'startStudy'

/** The AI action that moves a session out of `phase`, if any (also what Retry re-calls). */
const AI_ACTION: Partial<Record<SessionPhase, AiAction>> = { lobby: 'startPreTest', pretest: 'startStudy' }

interface SessionRoomProps {
  sessionId: string
  session: Session
}

export function SessionRoom({ sessionId, session }: SessionRoomProps) {
  const { groupId } = session
  const { userId } = useAuth()
  const me = userId ?? ''
  const isHost = !!me && session.hostId === me

  const { records: topicRecords } = useQuery<Topic>('topics', { where: { groupId } })
  const { records: memberRecords } = useQuery<TeamMember>('team_members', { where: { teamId: groupId, status: 'active' } })
  const { records: assessmentRecords } = useQuery<Assessment>('assessments', { where: { groupId } })
  const { records: questionRecords, status: questionsStatus } = useQuery<Question>('questions', {
    where: { sessionId },
  })
  const { records: answerRecords } = useQuery<Answer>('answers', { where: { sessionId } })
  const sessionMutations = useMutations<Session>('sessions')
  const presence = usePresenceRoom(`group:${groupId}`)

  // The host's own call state, tagged with the phase it was made in so a
  // stale error disappears once the phase moves on.
  const [pending, setPending] = useState(false)
  const [callError, setCallError] = useState<{ phase: SessionPhase; message: string } | null>(null)
  const [putError, setPutError] = useState<{ phase: SessionPhase; message: string } | null>(null)

  const topicTitles = useMemo(() => new Map(topicRecords.map((r) => [r.recordId, r.data.title])), [topicRecords])
  const topicTitle = (topicId: string) => topicTitles.get(topicId) ?? 'Removed topic'
  const liveTopicIds = useMemo(() => new Set(topicTitles.keys()), [topicTitles])
  const memberNames = useMemo(
    () => new Map(memberRecords.map((m) => [m.data.userId, m.data.name || 'Member'])),
    [memberRecords],
  )
  const memberIds = useMemo(() => [...memberNames.keys()], [memberNames])
  const assessment = assessmentRecords.find((r) => r.recordId === session.assessmentId)?.data
  const hostName = memberNames.get(session.hostId) ?? 'the host'

  const present: PresentMember[] = useMemo(() => {
    const seen = new Map<string, PresentMember>()
    if (me) seen.set(me, { userId: me, name: memberNames.get(me) ?? 'You', isMe: true })
    for (const p of presence.peers) {
      if (seen.has(p.userId)) continue
      seen.set(p.userId, { userId: p.userId, name: memberNames.get(p.userId) ?? (p.userName || 'Member'), isMe: false })
    }
    return [...seen.values()].sort((a, b) => Number(b.isMe) - Number(a.isMe) || a.name.localeCompare(b.name))
  }, [me, presence.peers, memberNames])

  const questionsFor = (phase: QuestionPhase): RecordData<Question>[] =>
    questionRecords.filter((q) => q.data.phase === phase).sort((a, b) => a.data.order - b.data.order)

  const topicOrder = useMemo(() => {
    const ids = [...(session.outline ?? []).map((b) => b.topicId), ...(assessment?.topicIds ?? [])]
    return [...new Set(ids)]
  }, [session.outline, assessment?.topicIds])

  async function runAction(name: AiAction) {
    if (pending) return
    const phase = session.phase
    setPending(true)
    setCallError(null)
    const res = await callAction<OkData>(name, { sessionId })
    setPending(false)
    if (!res.success) setCallError({ phase, message: res.error })
  }

  async function put(patch: Partial<Session>) {
    if (pending) return
    const phase = session.phase
    setPending(true)
    setPutError(null)
    try {
      await sessionMutations.putConfirmed(sessionId, patch)
    } catch (err) {
      setPutError({ phase, message: `Could not update the session: ${writeErrorMessage(err)}` })
    } finally {
      setPending(false)
    }
  }

  const generating = session.aiStatus === 'generating'
  const actionDisabled = pending || generating
  const putDisabled = pending || !sessionMutations.ready
  const aiAction = AI_ACTION[session.phase]
  const outline = session.outline ?? []
  const index = session.currentBlockIndex ?? 0

  const hostControls = (() => {
    switch (session.phase) {
      case 'lobby':
        return (
          <Button data-testid="start-pretest" disabled={actionDisabled} onClick={() => runAction('startPreTest')}>
            {pending || generating ? 'Starting…' : 'Start pre-test'}
          </Button>
        )
      case 'pretest':
        return (
          <Button data-testid="start-study" disabled={actionDisabled} onClick={() => runAction('startStudy')}>
            {pending || generating ? 'Starting…' : 'Start study'}
          </Button>
        )
      case 'study':
        return (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              data-testid="prev-block"
              disabled={putDisabled || index <= 0}
              onClick={() => put({ currentBlockIndex: index - 1, blockStartedAt: Date.now() })}
            >
              Previous block
            </Button>
            <Button
              variant="outline"
              data-testid="next-block"
              disabled={putDisabled || index >= outline.length - 1}
              onClick={() => put({ currentBlockIndex: index + 1, blockStartedAt: Date.now() })}
            >
              Next block
            </Button>
            <Button
              className="ml-auto"
              data-testid="start-posttest"
              disabled={putDisabled}
              onClick={() => put({ phase: 'posttest' })}
            >
              Start post-test
            </Button>
          </div>
        )
      case 'posttest':
        return (
          <Button data-testid="show-results" disabled={putDisabled} onClick={() => put({ phase: 'results' })}>
            Show results
          </Button>
        )
      default:
        return null
    }
  })()

  const controls = hostControls && (
    <div data-testid="host-controls" className="flex flex-col gap-2">
      {hostControls}
      {putError?.phase === session.phase && (
        <p role="alert" className="text-sm text-destructive">
          {putError.message}
        </p>
      )}
      {!sessionMutations.ready && <p className="text-xs text-muted-foreground">Connecting…</p>}
    </div>
  )

  return (
    <div data-testid="session-page" data-phase={session.phase} className="mx-auto max-w-5xl px-6 py-8 text-foreground">
      <title>{`${assessment?.title ?? 'Study session'} · GapMap`}</title>
      <Link to={`/g/${groupId}`} className="text-sm text-muted-foreground hover:text-foreground">
        ← Back to the group
      </Link>
      <header className="mb-6 mt-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 data-testid="session-title" className="text-3xl font-bold tracking-tight">
            {assessment?.title ?? 'Study session'}
          </h1>
          <Badge data-testid="session-phase" variant="secondary">
            {PHASE_LABEL[session.phase]}
          </Badge>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Study session · {session.durationMin} min of study · Host: {isHost ? `${hostName} (you)` : hostName}
        </p>
        <PhaseSteps phase={session.phase} />
      </header>

      <div className="mb-6 empty:hidden">
        <AiStatusBanner
          phase={session.phase}
          aiStatus={session.aiStatus}
          aiError={session.aiError}
          isHost={isHost}
          pending={pending && !!aiAction}
          callError={callError?.phase === session.phase ? callError.message : null}
          onRetry={aiAction && !actionDisabled ? () => runAction(aiAction) : null}
        />
      </div>

      {session.phase === 'lobby' && (
        <Lobby
          present={present}
          presenceConnected={presence.connected}
          hostId={session.hostId}
          hostName={hostName}
          isHost={isHost}
          topicTitles={(assessment?.topicIds ?? []).filter((id) => topicTitles.has(id)).map(topicTitle)}
          hostControls={controls}
        />
      )}
      {(session.phase === 'pretest' || session.phase === 'posttest') && (
        <TestPhase
          key={session.phase}
          phase={session.phase === 'pretest' ? 'pre' : 'post'}
          groupId={groupId}
          sessionId={sessionId}
          me={me}
          questions={questionsFor(session.phase === 'pretest' ? 'pre' : 'post')}
          questionsStatus={questionsStatus}
          answers={answerRecords}
          memberIds={memberIds}
          topicTitle={topicTitle}
          isHost={isHost}
          hostControls={controls}
          waitingText={
            session.phase === 'pretest'
              ? 'Done. Waiting for the host to start study…'
              : 'Done. Waiting for the host to show results…'
          }
        />
      )}
      {session.phase === 'study' &&
        (outline.length === 0 ? (
          <p className="text-sm text-muted-foreground">The outline is missing.</p>
        ) : (
          <StudyPhase
            outline={outline}
            currentBlockIndex={index}
            blockStartedAt={session.blockStartedAt}
            durationMin={session.durationMin}
            topicTitle={topicTitle}
            isHost={isHost}
            hostControls={controls}
          />
        ))}
      {session.phase === 'results' && (
        <ResultsTable
          groupId={groupId}
          me={me}
          questions={questionRecords}
          answers={answerRecords}
          topicOrder={topicOrder}
          topicTitle={topicTitle}
          topicIds={liveTopicIds}
        />
      )}
    </div>
  )
}

function PhaseSteps({ phase }: { phase: SessionPhase }) {
  const at = PHASES.indexOf(phase)
  return (
    <ol aria-label="Session phases" className="mt-4 flex flex-wrap items-center gap-2 text-xs">
      {PHASES.map((p, i) => (
        <li
          key={p}
          aria-current={i === at ? 'step' : undefined}
          className={cn(
            'rounded-full border px-2.5 py-0.5',
            i === at
              ? 'border-primary bg-primary text-primary-foreground'
              : i < at
                ? 'border-border text-foreground'
                : 'border-border text-muted-foreground',
          )}
        >
          {PHASE_LABEL[p]}
        </li>
      ))}
    </ol>
  )
}
