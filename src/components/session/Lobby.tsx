/**
 * Lobby (SPEC F5.1): who is in the group right now, from the group's
 * presence room, and the session's topics. The host starts the pre-test;
 * everyone else waits.
 */

import type { ReactNode } from 'react'
import { getUserColor } from 'deepspace'
import { Badge } from '@/components/ui'

export interface PresentMember {
  userId: string
  name: string
  isMe: boolean
}

interface LobbyProps {
  present: PresentMember[]
  /** False until the presence socket connects. */
  presenceConnected: boolean
  hostId: string
  hostName: string
  isHost: boolean
  topicTitles: string[]
  hostControls: ReactNode
}

export function Lobby({ present, presenceConnected, hostId, hostName, isHost, topicTitles, hostControls }: LobbyProps) {
  return (
    <div data-testid="session-lobby" className="grid gap-6 md:grid-cols-2">
      <section aria-labelledby="present-heading" className="rounded-lg border border-border bg-card p-5">
        <h2 id="present-heading" className="text-base font-semibold">
          Here now{presenceConnected ? ` (${present.length})` : ''}
        </h2>
        {!presenceConnected ? (
          <p className="mt-3 text-sm text-muted-foreground">Connecting…</p>
        ) : (
          <ul className="mt-3 space-y-2" aria-label="Members present now">
            {present.map((m) => (
              <li
                key={m.userId}
                data-testid="present-member"
                data-user-id={m.userId}
                className="flex items-center gap-2 text-sm"
              >
                <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: getUserColor(m.userId) }} />
                <span>{m.isMe ? `${m.name} (you)` : m.name}</span>
                {m.userId === hostId && <Badge variant="secondary">Host</Badge>}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted-foreground">Members on the group page or in this session.</p>
      </section>

      <section aria-labelledby="lobby-topics-heading" className="rounded-lg border border-border bg-card p-5">
        <h2 id="lobby-topics-heading" className="text-base font-semibold">
          Topics in this session
        </h2>
        {topicTitles.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">This assessment covers no topics yet.</p>
        ) : (
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
            {topicTitles.map((t, i) => (
              <li key={`${i}-${t}`}>{t}</li>
            ))}
          </ul>
        )}
        <div className="mt-5">
          {isHost ? (
            hostControls
          ) : (
            <p data-testid="waiting-for-host" className="text-sm text-muted-foreground">
              Waiting for the host ({hostName}) to start the pre-test…
            </p>
          )}
        </div>
      </section>
    </div>
  )
}
