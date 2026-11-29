/**
 * Collection Schemas
 *
 * All collections with columns and RBAC permissions.
 * Single source of truth — imported by both worker and frontend.
 *
 * Add schemas by creating a file in src/schemas/ and importing it here.
 */

import type { CollectionSchema } from 'deepspace/schema'
import { usersSchema } from './schemas/users-schema'
import { settingsSchema } from './schemas/admin-schema'
import { groupsSchema } from './schemas/groups-schema'
import { teamMembersSchema } from './schemas/team-members-schema'
import { topicsSchema } from './schemas/topics-schema'
import { assessmentsSchema } from './schemas/assessments-schema'
import { confidenceSchema } from './schemas/confidence-schema'
import { sessionsSchema } from './schemas/sessions-schema'
import { questionsSchema } from './schemas/questions-schema'
import { answersSchema } from './schemas/answers-schema'

export const schemas: CollectionSchema[] = [
  usersSchema,
  settingsSchema,
  groupsSchema,
  teamMembersSchema,
  topicsSchema,
  assessmentsSchema,
  confidenceSchema,
  sessionsSchema,
  questionsSchema,
  answersSchema,
]
