import type { ActionHandler } from 'deepspace/worker'
import type { Env } from '../../worker'
import { createGroup, joinGroup } from './groups'
import { generateMap } from './map'

export const actions: Record<string, ActionHandler<Env>> = {
  createGroup,
  joinGroup,
  generateMap,
}
