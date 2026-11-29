import type { Page } from '@playwright/test'

/**
 * Records the `Authorization` header from this page's own action calls, so a
 * test can call an action directly as that user (e.g. one the UI never
 * offers, like a non-member calling `generateMap`). Trigger any action in the
 * UI first (creating a group works), then call the returned getter.
 */
export function captureBearer(page: Page): () => string {
  let header = ''
  page.on('request', (req) => {
    if (!req.url().includes('/api/actions/')) return
    const value = req.headers()['authorization']
    if (value?.startsWith('Bearer ')) header = value
  })
  return () => {
    if (!header) throw new Error('No action request seen yet on this page; trigger one first.')
    return header
  }
}
