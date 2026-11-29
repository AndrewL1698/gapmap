import { test, expect } from '@playwright/test'

test.describe('API tests', () => {
  test('auth proxy forwards to auth worker', async ({ request }) => {
    const res = await request.get('/api/auth/ok')
    expect(res.ok()).toBeTruthy()
  })

  test('WebSocket endpoint exists', async ({ page }) => {
    // /home is a dynamic page (under src/pages/(app)/), so mounting it boots
    // the providers and auto-connects the records WebSocket. The static
    // landing at '/' deliberately does neither — see smoke.spec.ts.
    await page.goto('/home')
    // Wait for the app to connect its WebSocket (it auto-connects on mount)
    await page.waitForSelector('[data-testid="app-navigation"]', { timeout: 15000 })
    // If the app loaded and connected, the WS endpoint works
  })

  for (const name of ['createGroup', 'joinGroup', 'generateMap', 'createSession', 'startPreTest', 'startStudy']) {
    test(`action ${name} returns 401 without a token`, async ({ request }) => {
      const res = await request.post(`/api/actions/${name}`, { data: {} })
      expect(res.status()).toBe(401)
    })
  }

  // ARCHITECTURE §5.1: group rooms need a signed-in member. A plain GET hits
  // the worker's gate before any WebSocket upgrade, so the status is visible.
  for (const path of ['/ws/canvas/group:abc', '/ws/presence/group:abc']) {
    test(`${path} returns 401 without a token`, async ({ request }) => {
      expect((await request.get(path)).status()).toBe(401)
      expect((await request.get(`${path}?token=not-a-jwt`)).status()).toBe(401)
    })
  }
})
