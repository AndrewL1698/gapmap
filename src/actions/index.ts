import type { ActionHandler } from 'deepspace/worker'
import type { Env } from '../../worker'
import { createGroup, joinGroup } from './groups'
import { generateMap } from './map'
import { createSession, startPreTest, startStudy } from './sessions'

export const actions: Record<string, ActionHandler<Env>> = {
  createGroup,
  joinGroup,
  generateMap,
  createSession,
  startPreTest,
  startStudy,
}
