/**
 * The group's confidence ratings, plus my own rating action (SPEC F4).
 * `MapEditor` (node colors, on-node rater) and `WeakestTopicsPanel` (sidebar)
 * each call this. Both subscribe to the same live query.
 *
 * Rating writes:
 * - no row of mine yet → `createConfirmed` (the server stamps `userId`);
 * - a different level → `putConfirmed` on my row, so a change updates that one row;
 * - my current level again → `removeConfirmed`, which clears my rating (DECISIONS D28).
 * A `Duplicate` refusal means my row already exists (another of my tabs won
 * the race). The live query delivers it, so that refusal isn't shown.
 */

import { useCallback, useMemo } from 'react'
import { useAuth, useMutations, useQuery } from 'deepspace'
import { useToast } from '@/components/ui'
import type { Confidence, ConfidenceLevel } from '../schemas/confidence-schema'
import { aggregateConfidence, myRatings, type MyRating, type TopicConfidence } from './confidence'

export interface GroupConfidence {
  agg: ReadonlyMap<string, TopicConfidence>
  mine: ReadonlyMap<string, MyRating>
  /** False until the record room accepts writes; raters stay disabled until then. */
  ready: boolean
  rate: (topicId: string, level: ConfidenceLevel) => void
}

export function useGroupConfidence(groupId: string, topicIds: ReadonlySet<string>): GroupConfidence {
  const { userId: me } = useAuth()
  const { records } = useQuery<Confidence>('confidence', { where: { groupId } })
  const mutations = useMutations<Confidence>('confidence')
  const toast = useToast()

  const agg = useMemo(() => aggregateConfidence(records, topicIds), [records, topicIds])
  const mine = useMemo(() => myRatings(records, me), [records, me])

  const { createConfirmed, putConfirmed, removeConfirmed } = mutations
  const rate = useCallback(
    (topicId: string, level: ConfidenceLevel) => {
      if (!me) return
      const current = mine.get(topicId)
      const write = !current
        ? createConfirmed({ groupId, topicId, userId: me, level })
        : current.level === level
          ? removeConfirmed(current.recordId)
          : putConfirmed(current.recordId, { level })
      Promise.resolve(write).catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err)
        if (message.includes('Duplicate')) return
        toast.error('Could not save your rating', message)
      })
    },
    [me, mine, groupId, createConfirmed, putConfirmed, removeConfirmed, toast],
  )

  return { agg, mine, ready: mutations.ready && !!me, rate }
}
