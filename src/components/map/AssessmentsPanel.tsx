/**
 * Assessments sidebar (SPEC F2.4): every member can edit an assessment's
 * title, date and covered topics; changes are live for the whole group.
 * Writes go straight to the `assessments` records (`update: 'team'`).
 */

import { useMemo, useState } from 'react'
import { useMutations, useQuery } from 'deepspace'
import {
  Badge,
  Button,
  Checkbox,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  buttonVariants,
  cn,
} from '@/components/ui'
import type { Assessment } from '../../schemas/assessments-schema'
import type { Topic } from '../../schemas/topics-schema'

type TopicEntry = { id: string; topic: Topic }

/** Covered topics shown inline; the rest are in the "Edit topics" list. */
const MAX_BADGES = 3

export function AssessmentsPanel({ groupId }: { groupId: string }) {
  const { records, status } = useQuery<Assessment>('assessments', { where: { groupId } })
  const { records: topicRecords } = useQuery<Topic>('topics', { where: { groupId } })
  const mutations = useMutations<Assessment>('assessments')

  const topics: TopicEntry[] = useMemo(
    () =>
      topicRecords
        .map((r) => ({ id: r.recordId, topic: r.data }))
        .sort(
          (a, b) =>
            (a.topic.week ?? 99) - (b.topic.week ?? 99) || a.topic.title.localeCompare(b.topic.title),
        ),
    [topicRecords],
  )
  const sorted = useMemo(
    () =>
      [...records].sort((a, b) => {
        const da = a.data.date || '9999'
        const db = b.data.date || '9999'
        return da.localeCompare(db) || a.data.title.localeCompare(b.data.title)
      }),
    [records],
  )

  return (
    <section aria-labelledby="assessments-heading" className="rounded-lg border border-border bg-card p-5">
      <h2 id="assessments-heading" className="text-base font-semibold">
        Assessments{status === 'ready' && records.length > 0 ? ` (${records.length})` : ''}
      </h2>
      {status === 'loading' && <p className="mt-3 text-sm text-muted-foreground">Loading assessments…</p>}
      {status === 'error' && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          Could not load assessments.
        </p>
      )}
      {status === 'ready' && records.length === 0 && (
        <p data-testid="assessments-empty" className="mt-3 text-sm text-muted-foreground">
          {topics.length === 0
            ? 'Assessments from the syllabus show up here.'
            : 'No assessments were found in the syllabus.'}
        </p>
      )}
      <ul className="mt-3 flex flex-col gap-4">
        {sorted.map((r) => (
          <AssessmentRow
            key={r.recordId}
            recordId={r.recordId}
            assessment={r.data}
            topics={topics}
            ready={mutations.ready}
            update={(data) => mutations.put(r.recordId, data)}
          />
        ))}
      </ul>
    </section>
  )
}

interface RowProps {
  recordId: string
  assessment: Assessment
  topics: TopicEntry[]
  ready: boolean
  update: (data: Partial<Assessment>) => void
}

function AssessmentRow({ recordId, assessment, topics, ready, update }: RowProps) {
  // null while not editing, so remote title changes show through.
  const [draft, setDraft] = useState<string | null>(null)
  const covered = new Set(assessment.topicIds ?? [])
  const coveredTopics = topics.filter((t) => covered.has(t.id))

  function commitTitle() {
    const next = draft?.trim().slice(0, 80)
    setDraft(null)
    if (next && next !== assessment.title) update({ title: next })
  }

  function toggleTopic(topicId: string, on: boolean) {
    // Keep only ids that still resolve, so deleted topics drop out on the next edit.
    const known = new Set(topics.map((t) => t.id))
    const next = new Set([...covered].filter((id) => known.has(id)))
    if (on) next.add(topicId)
    else next.delete(topicId)
    update({ topicIds: [...next] })
  }

  return (
    <li data-testid="assessment-row" data-assessment-id={recordId} className="flex flex-col gap-2">
      <Input
        data-testid="assessment-title"
        aria-label="Assessment title"
        className="h-9 font-medium"
        value={draft ?? assessment.title}
        maxLength={80}
        disabled={!ready}
        onFocus={() => setDraft(assessment.title)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitTitle}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            setDraft(assessment.title)
            e.currentTarget.blur()
          }
        }}
      />
      <div className="flex items-center gap-2">
        <Input
          type="date"
          data-testid="assessment-date"
          aria-label={`Date of ${assessment.title}`}
          className="h-9 w-auto text-sm"
          value={assessment.date ?? ''}
          disabled={!ready}
          onChange={(e) => update({ date: e.target.value || null })}
        />
        {assessment.date ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={!ready}
            onClick={() => update({ date: null })}
            aria-label={`Clear date of ${assessment.title}`}
          >
            Clear
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">No date</span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {coveredTopics.slice(0, MAX_BADGES).map((t) => (
          <Badge key={t.id} variant="secondary" className="font-normal">
            {t.topic.title}
          </Badge>
        ))}
        {coveredTopics.length > MAX_BADGES && (
          <span className="text-xs text-muted-foreground">+{coveredTopics.length - MAX_BADGES} more</span>
        )}
        <Popover>
          <PopoverTrigger
            data-testid="assessment-topics-button"
            disabled={!ready}
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-7 px-2')}
          >
            {coveredTopics.length === 0 ? 'Choose topics' : 'Edit topics'}
          </PopoverTrigger>
          <PopoverContent className="max-h-80 w-72 overflow-y-auto p-3">
            <p className="mb-2 text-xs font-medium text-muted-foreground">
              Topics covered by {assessment.title}
            </p>
            {topics.length === 0 && <p className="text-sm text-muted-foreground">No topics yet.</p>}
            <ul className="flex flex-col gap-1">
              {topics.map((t) => (
                <li key={t.id}>
                  <label className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 text-sm hover:bg-accent">
                    <Checkbox
                      className="mt-0.5"
                      checked={covered.has(t.id)}
                      onCheckedChange={(on) => toggleTopic(t.id, on)}
                    />
                    <span>{t.topic.title}</span>
                  </label>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      </div>
    </li>
  )
}
