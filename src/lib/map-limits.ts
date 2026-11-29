/** Shared by the `generateMap` action and the paste panel (kept free of worker imports). */
export const SYLLABUS_MIN = 200
export const SYLLABUS_MAX = 50_000
/** A generation lock older than this is from a call that died; it no longer blocks (D24). */
export const MAP_LOCK_STALE_MS = 3 * 60_000

export function isMapLockFresh(startedAt: number | null | undefined, now = Date.now()): boolean {
  return !!startedAt && now - startedAt < MAP_LOCK_STALE_MS
}
