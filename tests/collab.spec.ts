/**
 * Multi-user collaboration spec — verifies two users sign in into
 * separate browser contexts and the app distinguishes them.
 *
 * `users(2)` takes any two accounts from your pool, so this spec passes on a
 * fresh app with no setup beyond having two test accounts:
 *   npx deepspace test accounts list
 *   npx deepspace test accounts create --email a@deepspace.test --name "A" --password-stdin
 *
 * Ask for accounts *by name* (`users(['Alice', 'Bob'])`) only when the
 * behaviour under test depends on which identity acts — otherwise naming them
 * couples the spec to one machine's pool.
 *
 * The `users` fixture handles sign-in caching (per-account storageState
 * persisted to `~/.deepspace/playwright-states/`), context creation, and
 * cleanup. No need to manage browser contexts manually.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { test, expect, loadAllTestAccounts } from 'deepspace/testing'
import { captureBearer } from './helpers/auth'

// A machine that has never created test accounts is the normal state of a
// fresh checkout, and there `users()` throws — turning "you have no pool yet"
// into three red tests about the app, which it is not. Skip the file instead
// and say what creates the pool. The count is of accounts usable HERE: the
// pool is global per developer, but passwords live only on the machine that
// created the account.
const usableTestAccounts = loadAllTestAccounts().length
test.skip(
  usableTestAccounts < 2,
  `Needs 2 usable test accounts, found ${usableTestAccounts}. Create them with ` +
    '`npx deepspace test accounts create --email <name>@deepspace.test --name "<name>" ' +
    '--password-stdin`, or fetch existing pool accounts with `npx deepspace test accounts recover --all`.',
)

test('each browser renders its own signed-in account', async ({ users }) => {
  const [a, b] = await users(2)

  // /home is dynamic (under src/pages/(app)/), so it mounts the nav shell;
  // '/' is the static landing and has no navigation.
  await Promise.all([a.page.goto('/home'), b.page.goto('/home')])

  // Email, not name. The page renders the *session's* `name || email`, while
  // `user.name` here comes from the LOCAL account registry — and the two are
  // not the same fact: a display name is optional, and an account recovered on
  // another machine has none stored locally at all. The email is the credential
  // the context signed in with, so it is the one identity both sides agree on,
  // and asserting it proves the page is showing THIS browser's account.
  // The two accounts are distinct, so two exact matches is also the proof that
  // the contexts are not sharing one session.
  for (const user of [a, b]) {
    await expect(user.page.getByTestId('app-navigation')).toBeVisible({ timeout: 15_000 })

    // The identity chip shows `name || email`. Its text is not predictable, but
    // its presence is: something must be there once the profile has loaded.
    // (It is `hidden sm:inline` in some templates, so assert text, not
    // visibility.)
    await expect(user.page.getByTestId('nav-user-name')).toHaveText(/\S/, { timeout: 15_000 })

    await user.page.getByRole('button', { name: 'Account menu' }).click()
    await expect(user.page.getByTestId('nav-user-email')).toHaveText(user.email, {
      timeout: 15_000,
    })
  }
})

test('API status page renders loading success and error states', async ({ users }) => {
  const [user] = await users(1)
  let shouldFail = false
  let requestCount = 0

  await user.page.route('**/api/integrations', async (route) => {
    requestCount += 1
    if (shouldFail) {
      await route.fulfill({
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, error: 'Catalog unavailable' }),
      })
      return
    }

    await new Promise((resolve) => setTimeout(resolve, 100))
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: { integrations: { openai: {}, wikipedia: {} } } }),
    })
  })

  await user.page.goto('/api-status')
  await expect(user.page.getByText('Loading integration catalog...')).toBeVisible()
  await expect(user.page.getByText('Integration catalog ready')).toBeVisible()
  await expect(user.page.getByText('2 integrations available.')).toBeVisible()

  shouldFail = true
  await user.page.getByRole('button', { name: 'Refresh' }).click()
  await expect(user.page.getByText('Catalog unavailable')).toBeVisible()
  await expect(user.page.getByText('Showing the last loaded catalog')).toBeVisible()
  await expect(user.page.getByText('Integration catalog ready')).toBeVisible()

  const urlAfterFailure = user.page.url()
  const requestsAfterFailure = requestCount
  await user.page.getByRole('button', { name: 'Refresh' }).click()
  await expect.poll(() => requestCount).toBeGreaterThan(requestsAfterFailure)
  expect(user.page.url()).toBe(urlAfterFailure)
})

test('API status page shows local retry after first-load API failure', async ({ users }) => {
  const [user] = await users(1)
  let requestCount = 0

  await user.page.route('**/api/integrations', async (route) => {
    requestCount += 1
    await route.fulfill({
      status: 502,
      contentType: 'application/json',
      body: JSON.stringify({ success: false, error: 'Catalog unavailable' }),
    })
  })

  await user.page.goto('/api-status')
  await expect(user.page.getByText('Loading integration catalog...')).toBeVisible()
  await expect(user.page.getByText('Could not load API data')).toBeVisible()
  await expect(user.page.getByText('Retried 1 time automatically.')).toBeVisible()

  const retryButton = user.page.getByRole('button', { name: 'Retry' })
  await expect(retryButton).toBeVisible()

  const urlAfterFailure = user.page.url()
  const requestsAfterFailure = requestCount
  await retryButton.click()
  await expect.poll(() => requestCount).toBeGreaterThan(requestsAfterFailure)
  expect(user.page.url()).toBe(urlAfterFailure)
})

// ── M1: groups, invite links, membership-scoped permissions ─────────────────

/**
 * Every text frame the server sends this page over any WebSocket. The records
 * socket speaks JSON, so "the group's name/invite code never appears in a
 * received frame" is a direct check that the server sent no group rows,
 * not just that the UI hid them.
 */
function recordReceivedFrames(page: import('@playwright/test').Page): string[] {
  const frames: string[] = []
  page.on('websocket', (ws) => {
    ws.on('framereceived', (f) => frames.push(typeof f.payload === 'string' ? f.payload : f.payload.toString('utf8')))
  })
  return frames
}

async function createGroupVia(page: import('@playwright/test').Page, name: string) {
  await page.goto('/groups')
  await page.getByTestId('group-name-input').fill(name)
  await page.getByTestId('create-group-button').click()
  await expect(page).toHaveURL(/\/g\/[A-Za-z0-9_-]+$/, { timeout: 15_000 })
  await expect(page.getByTestId('group-title')).toHaveText(name, { timeout: 15_000 })
  const groupId = new URL(page.url()).pathname.split('/').pop()!
  const inviteUrl = await page.getByTestId('invite-link').inputValue()
  const invitePath = new URL(inviteUrl).pathname
  expect(invitePath).toMatch(/^\/join\/[A-Za-z0-9]{12}$/)
  return { groupId, invitePath, inviteCode: invitePath.split('/').pop()! }
}

test('groups: create, join via invite link, non-members see nothing', async ({ users }) => {
  test.setTimeout(120_000)
  const [alice, bob] = await users(['Alice', 'Bob'])
  // Local data persists between runs, so names must be unique per run.
  const runId = Date.now().toString(36)
  const groupName = `Calc II ${runId}`

  // State 1: Alice creates a group and sees her invite link.
  const g = await createGroupVia(alice.page, groupName)
  await expect(alice.page.getByTestId('member-row')).toHaveCount(1, { timeout: 15_000 })

  // State 2: Bob is signed in but not a member. Deep link and list both show
  // nothing, and no frame the server sent him mentions the group.
  const bobFrames = recordReceivedFrames(bob.page)
  await bob.page.goto(`/g/${g.groupId}`)
  await expect(bob.page.getByTestId('not-a-member')).toBeVisible({ timeout: 15_000 })
  await bob.page.goto('/groups')
  await expect(bob.page.getByTestId('create-group-button')).toBeVisible({ timeout: 15_000 })
  await expect(bob.page.getByText('Loading groups…')).toHaveCount(0, { timeout: 15_000 })
  await expect(bob.page.getByTestId('group-list-item').filter({ hasText: groupName })).toHaveCount(0)
  expect(bobFrames.length, 'Bob should have received socket frames').toBeGreaterThan(0)
  expect(bobFrames.filter((f) => f.includes(groupName) || f.includes(g.inviteCode))).toEqual([])

  // State 3: Bob joins via the invite link and lands in the group.
  await bob.page.goto(g.invitePath)
  await expect(bob.page).toHaveURL(new RegExp(`/g/${g.groupId}$`), { timeout: 15_000 })
  await expect(bob.page.getByTestId('group-title')).toHaveText(groupName, { timeout: 15_000 })
  await expect(bob.page.getByTestId('member-row')).toHaveCount(2, { timeout: 15_000 })
  // Alice's open page gets Bob's membership row live, without a reload.
  await expect(alice.page.getByTestId('member-row')).toHaveCount(2, { timeout: 15_000 })
  // Membership survives a refresh, and opening the link again is a no-op.
  await bob.page.reload()
  await expect(bob.page.getByTestId('group-title')).toHaveText(groupName, { timeout: 15_000 })
  await bob.page.goto(g.invitePath)
  await expect(bob.page).toHaveURL(new RegExp(`/g/${g.groupId}$`), { timeout: 15_000 })
  await expect(bob.page.getByTestId('member-row')).toHaveCount(2, { timeout: 15_000 })

  // State 4: a non-member after the join. Bob creates a group of his own;
  // Alice (a member of other groups) can't see it.
  const bobGroupName = `Bob only ${runId}`
  const bg = await createGroupVia(bob.page, bobGroupName)
  const aliceFrames = recordReceivedFrames(alice.page)
  await alice.page.goto(`/g/${bg.groupId}`)
  await expect(alice.page.getByTestId('not-a-member')).toBeVisible({ timeout: 15_000 })
  await alice.page.goto('/groups')
  await expect(alice.page.getByTestId('group-list-item').filter({ hasText: groupName })).toHaveCount(1, {
    timeout: 15_000,
  })
  await expect(alice.page.getByTestId('group-list-item').filter({ hasText: bobGroupName })).toHaveCount(0)
  expect(aliceFrames.length, 'Alice should have received socket frames').toBeGreaterThan(0)
  expect(aliceFrames.filter((f) => f.includes(bobGroupName) || f.includes(bg.inviteCode))).toEqual([])
})

test('groups: a bad invite code shows an error, not a spinner', async ({ users }) => {
  const [bob] = await users(['Bob'])
  await bob.page.goto('/join/AAAAAAAAAAAA')
  await expect(bob.page.getByTestId('join-error')).toBeVisible({ timeout: 15_000 })
  await expect(bob.page.getByTestId('join-error')).toContainText('not valid')
})

test('rooms: canvas and presence admit only group members', async ({ users, request }) => {
  test.setTimeout(90_000)
  const [alice, bob] = await users(['Alice', 'Bob'])
  const runId = Date.now().toString(36)
  const aliceBearer = captureBearer(alice.page)
  const own = await createGroupVia(alice.page, `Rooms ${runId}`)
  const bobs = await createGroupVia(bob.page, `Bob rooms ${runId}`)
  const token = aliceBearer().slice('Bearer '.length)

  const status = async (room: string) =>
    (await request.get(`/ws/${room}?token=${encodeURIComponent(token)}`)).status()
  for (const kind of ['canvas', 'presence']) {
    // A non-member who knows the groupId is refused.
    expect(await status(`${kind}/group:${bobs.groupId}`)).toBe(403)
    // Only `group:<id>` room ids are allowed.
    expect(await status(`${kind}/${own.groupId}`)).toBe(403)
    expect(await status(`${kind}/anything`)).toBe(403)
    // A member gets past the gate (the room itself then wants an upgrade).
    expect([401, 403, 503]).not.toContain(await status(`${kind}/group:${own.groupId}`))
  }
  // The member's canvas still connects and becomes writable through the gate:
  // Generate only enables once `canWrite` is true.
  await alice.page.getByTestId('syllabus-input').fill(syllabusText)
  await expect(alice.page.getByTestId('generate-button')).toBeEnabled({ timeout: 15_000 })
})

// ── M2: syllabus → AI → topics + assessments → nodes ───────────────────────

const syllabusText = readFileSync(new URL('./fixtures/syllabus.txt', import.meta.url), 'utf8')

test('map: generate from a syllabus, live for members, refusals', async ({ users, request }) => {
  // One real, owner-billed AI call (~10 s).
  test.setTimeout(240_000)
  const [alice, bob] = await users(['Alice', 'Bob'])
  const runId = Date.now().toString(36)
  const aliceBearer = captureBearer(alice.page)
  const bobBearer = captureBearer(bob.page)

  const g = await createGroupVia(alice.page, `Map ${runId}`)
  // Bob makes an action call of his own (so we have his token) and is not in Alice's group.
  await createGroupVia(bob.page, `Bob solo ${runId}`)

  // A non-member who knows the groupId is refused before any AI call.
  const outsider = await request.post('/api/actions/generateMap', {
    headers: { authorization: bobBearer() },
    data: { groupId: g.groupId, syllabusText },
  })
  expect(await outsider.json()).toEqual({ success: false, error: "You're not a member of this group." })

  // Bob joins and waits on the group page; both see the paste panel.
  await bob.page.goto(g.invitePath)
  await expect(bob.page).toHaveURL(new RegExp(`/g/${g.groupId}$`), { timeout: 15_000 })
  for (const page of [alice.page, bob.page]) {
    await expect(page.getByTestId('syllabus-panel')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('assessments-empty')).toBeVisible({ timeout: 15_000 })
  }

  // Alice generates; she sees progress, Bob sees that someone else is generating.
  await alice.page.getByTestId('syllabus-input').fill(syllabusText)
  await expect(alice.page.getByTestId('generate-button')).toBeEnabled({ timeout: 15_000 })
  await alice.page.getByTestId('generate-button').click()
  await expect(alice.page.getByTestId('generate-progress')).toBeVisible()
  await expect(bob.page.getByTestId('generating-elsewhere')).toBeVisible({ timeout: 8_000 })

  // Both get the map without a refresh: 8 to 15 nodes, some edges, no panel.
  for (const page of [alice.page, bob.page]) {
    await expect(page.getByTestId('map-canvas')).toBeVisible({ timeout: 90_000 })
    await expect
      .poll(() => page.getByTestId('topic-node').count(), { timeout: 30_000 })
      .toBeGreaterThanOrEqual(8)
    expect(await page.getByTestId('topic-node').count()).toBeLessThanOrEqual(15)
    await expect.poll(() => page.getByTestId('map-edge').count(), { timeout: 15_000 }).toBeGreaterThan(0)
    await expect(page.getByTestId('syllabus-panel')).toHaveCount(0)
    await expect(page.getByTestId('assessment-row').first()).toBeVisible({ timeout: 15_000 })
  }
  expect(await bob.page.getByTestId('topic-node').count()).toBe(await alice.page.getByTestId('topic-node').count())

  // Bob edits the first assessment's date; Alice sees it live.
  const bobRow = bob.page.getByTestId('assessment-row').first()
  const assessmentId = await bobRow.getAttribute('data-assessment-id')
  await bobRow.getByTestId('assessment-date').fill('2026-12-03')
  await expect(
    alice.page.locator(`[data-assessment-id="${assessmentId}"]`).getByTestId('assessment-date'),
  ).toHaveValue('2026-12-03', { timeout: 15_000 })

  // Generating again on a group that has a map is refused.
  const again = await request.post('/api/actions/generateMap', {
    headers: { authorization: aliceBearer() },
    data: { groupId: g.groupId, syllabusText },
  })
  expect(await again.json()).toEqual({ success: false, error: 'This group already has a map.' })
})

// ── M3: live canvas editing ─────────────────────────────────────────────────

test('map editing: drag, rename, add, connect, delete, place, undo, viewports', async ({ users }) => {
  // One real, owner-billed AI call (~10 s) to get a map to edit.
  test.setTimeout(240_000)
  const [alice, bob] = await users(['Alice', 'Bob'])
  const runId = Date.now().toString(36)
  const g = await createGroupVia(alice.page, `Edit ${runId}`)
  await bob.page.goto(g.invitePath)
  await expect(bob.page).toHaveURL(new RegExp(`/g/${g.groupId}$`), { timeout: 15_000 })

  await alice.page.getByTestId('syllabus-input').fill(syllabusText)
  await expect(alice.page.getByTestId('generate-button')).toBeEnabled({ timeout: 15_000 })
  await alice.page.getByTestId('generate-button').click()
  for (const page of [alice.page, bob.page]) {
    await expect.poll(() => page.getByTestId('topic-node').count(), { timeout: 90_000 }).toBeGreaterThanOrEqual(8)
    await expect(page.getByTestId('add-topic')).toBeEnabled({ timeout: 15_000 })
  }
  const node = (page: import('@playwright/test').Page, topicId: string) =>
    page.locator(`[data-testid="topic-node"][data-topic-id="${topicId}"]`)
  const topicIds = await alice.page
    .getByTestId('topic-node')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-topic-id')!))
  const [dragged, renamed, removed, target] = topicIds

  // 1. Alice drags a node. Bob sees it move during the drag, not only at the end.
  const startX = Number(await node(bob.page, dragged).getAttribute('data-x'))
  const box = (await node(alice.page, dragged).boundingBox())!
  await alice.page.mouse.move(box.x + 20, box.y + 20)
  await alice.page.mouse.down()
  await alice.page.mouse.move(box.x + 120, box.y + 70, { steps: 10 })
  await expect
    .poll(async () => Number(await node(bob.page, dragged).getAttribute('data-x')), { timeout: 5_000 })
    .not.toBe(startX)
  await alice.page.mouse.move(box.x + 170, box.y + 100, { steps: 5 })
  await alice.page.mouse.up()
  const finalX = Number(await node(alice.page, dragged).getAttribute('data-x'))
  const finalY = Number(await node(alice.page, dragged).getAttribute('data-y'))
  expect(finalX).toBe(startX + 150)
  await expect(node(bob.page, dragged)).toHaveAttribute('data-x', String(finalX), { timeout: 10_000 })
  await expect(node(bob.page, dragged)).toHaveAttribute('data-y', String(finalY))

  // 2. Bob renames a node. Alice sees the new title.
  const newTitle = `Renamed ${runId}`
  await node(bob.page, renamed).dblclick()
  await bob.page.getByTestId('rename-input').fill(newTitle)
  await bob.page.getByTestId('rename-input').press('Enter')
  await expect(node(alice.page, renamed).getByTestId('topic-title')).toHaveText(newTitle, { timeout: 10_000 })

  // 3. Alice adds a node and connects it to an existing one. Bob sees both.
  const addedTitle = `Added ${runId}`
  const nodesBefore = await bob.page.getByTestId('topic-node').count()
  await alice.page.getByTestId('add-topic').click()
  await alice.page.getByTestId('rename-input').fill(addedTitle)
  await alice.page.getByTestId('rename-input').press('Enter')
  const added = alice.page.getByTestId('topic-node').filter({ hasText: addedTitle })
  await expect(added).toHaveCount(1, { timeout: 10_000 })
  const addedId = (await added.getAttribute('data-topic-id'))!
  await expect(bob.page.getByTestId('topic-node')).toHaveCount(nodesBefore + 1, { timeout: 10_000 })
  await expect(node(bob.page, addedId).getByTestId('topic-title')).toHaveText(addedTitle, { timeout: 10_000 })

  await added.click()
  await alice.page.getByTestId('connect-kind-related').click()
  await alice.page.getByTestId('connect-topic').click()
  await node(alice.page, target).click()
  const newEdge = (page: import('@playwright/test').Page) =>
    page.locator(`[data-testid="map-edge"][data-from="${addedId}"][data-to="${target}"]`)
  await expect(newEdge(alice.page)).toHaveCount(1, { timeout: 10_000 })
  await expect(newEdge(bob.page)).toHaveCount(1, { timeout: 10_000 })

  // 4. Bob deletes a node. It shows in Unplaced for both. Alice places it back.
  const unplaced = (page: import('@playwright/test').Page) =>
    page.locator(`[data-testid="unplaced-topic"][data-topic-id="${removed}"]`)
  await node(bob.page, removed).click()
  await bob.page.getByTestId('delete-selection').click()
  for (const page of [alice.page, bob.page]) {
    await expect(node(page, removed)).toHaveCount(0, { timeout: 10_000 })
    await expect(unplaced(page)).toHaveCount(1, { timeout: 10_000 })
  }
  await unplaced(alice.page).getByTestId('place-topic').click()
  for (const page of [alice.page, bob.page]) {
    await expect(node(page, removed)).toHaveCount(1, { timeout: 10_000 })
    await expect(unplaced(page)).toHaveCount(0)
  }

  // 5. Alice presses undo: only her last change (the placement) reverts.
  // Bob's rename stays, and Alice's earlier drag is untouched.
  await alice.page.getByTestId('undo').click()
  for (const page of [alice.page, bob.page]) {
    await expect(unplaced(page)).toHaveCount(1, { timeout: 10_000 })
    await expect(node(page, renamed).getByTestId('topic-title')).toHaveText(newTitle)
    await expect(node(page, dragged)).toHaveAttribute('data-x', String(finalX))
  }

  // 6. Alice scrolls the map. Bob sees her viewport rectangle move.
  await alice.page.getByTestId('map-canvas').evaluate((el) => el.scrollTo({ top: 150 }))
  const aliceViewport = bob.page.getByTestId('peer-viewport')
  await expect(aliceViewport).toHaveCount(1, { timeout: 10_000 })
  await expect.poll(() => aliceViewport.evaluate((el) => (el as HTMLElement).style.top), { timeout: 10_000 }).toBe('150px')
  await expect(aliceViewport).toContainText(/\S/) // labelled with Alice's name
  // It fades once Alice has been still for a few seconds, and comes back when she moves.
  await expect(aliceViewport).toHaveAttribute('data-active', 'false', { timeout: 6_000 })
  await alice.page.getByTestId('map-canvas').evaluate((el) => el.scrollTo({ top: 100 }))
  await expect(aliceViewport).toHaveAttribute('data-active', 'true', { timeout: 5_000 })
  await alice.page.getByTestId('map-canvas').evaluate((el) => el.scrollTo({ top: 150 }))
  await expect.poll(() => aliceViewport.evaluate((el) => (el as HTMLElement).style.top), { timeout: 10_000 }).toBe('150px')

  // When Bob scrolls past Alice's view, a chip at the edge points to her,
  // and clicking it takes him there.
  const bobMap = bob.page.getByTestId('map-canvas')
  await bobMap.evaluate((el) => el.scrollTo({ top: el.scrollHeight }))
  const chip = bob.page.getByTestId('peer-viewport-chip')
  await expect(chip).toHaveAttribute('data-direction', 'up', { timeout: 10_000 })
  await bob.page.screenshot({ path: process.env.GAPMAP_SHOT ?? 'test-results/m3-viewport-chip.png' })
  await chip.click()
  await expect.poll(() => bobMap.evaluate((el) => Math.round(el.scrollTop)), { timeout: 10_000 }).toBe(150)
  await expect(chip).toHaveCount(0)
})

// ── M4: confidence ──────────────────────────────────────────────────────────

test('confidence: ratings combine per member, live, and persist', async ({ users }) => {
  // One real, owner-billed AI call (~10 s) to get topics to rate.
  test.setTimeout(240_000)
  const [alice, bob] = await users(['Alice', 'Bob'])
  const runId = Date.now().toString(36)
  const g = await createGroupVia(alice.page, `Rate ${runId}`)
  await bob.page.goto(g.invitePath)
  await expect(bob.page).toHaveURL(new RegExp(`/g/${g.groupId}$`), { timeout: 15_000 })
  for (const page of [alice.page, bob.page]) {
    await expect(page.getByTestId('weakest-empty')).toHaveText('Rate topics once the map exists.', { timeout: 15_000 })
  }

  await alice.page.getByTestId('syllabus-input').fill(syllabusText)
  await expect(alice.page.getByTestId('generate-button')).toBeEnabled({ timeout: 15_000 })
  await alice.page.getByTestId('generate-button').click()
  for (const page of [alice.page, bob.page]) {
    await expect.poll(() => page.getByTestId('topic-node').count(), { timeout: 90_000 }).toBeGreaterThanOrEqual(8)
  }
  const topicIds = await alice.page
    .getByTestId('topic-node')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-topic-id')!))
  const total = topicIds.length
  const [x, y] = topicIds
  const node = (page: import('@playwright/test').Page, topicId: string) =>
    page.locator(`[data-testid="topic-node"][data-topic-id="${topicId}"]`)
  const row = (page: import('@playwright/test').Page, topicId: string) =>
    page.locator(`[data-testid="weakest-row"][data-topic-id="${topicId}"]`)

  // Nothing rated: every node is grey and the sidebar counts all topics as unrated.
  for (const page of [alice.page, bob.page]) {
    await expect(node(page, x)).toHaveAttribute('data-confidence', 'unrated')
    await expect(page.getByTestId('unrated-count')).toHaveAttribute('data-count', String(total))
    await expect(page.getByTestId('weakest-row')).toHaveCount(0)
  }

  // Alice rates Y yellow from the sidebar's unrated list (Y: avg 1, 1 rater).
  await alice.page.getByTestId('unrated-count').click()
  const yUnrated = alice.page.locator(`[data-testid="unrated-row"][data-topic-id="${y}"]`)
  await expect(yUnrated.getByTestId('rate-yellow')).toBeEnabled({ timeout: 15_000 })
  await yUnrated.getByTestId('rate-yellow').click()
  await expect(node(bob.page, y)).toHaveAttribute('data-confidence', 'yellow', { timeout: 10_000 })

  // 1. Alice rates X red on the node, Bob rates it green in the sidebar. Both see yellow.
  await expect(node(alice.page, x).getByTestId('rate-red')).toBeEnabled({ timeout: 15_000 })
  await node(alice.page, x).getByTestId('rate-red').click()
  await expect(row(bob.page, x)).toHaveAttribute('data-confidence', 'red', { timeout: 10_000 })
  await expect(row(bob.page, x).getByTestId('rate-green')).toBeEnabled({ timeout: 15_000 })
  await row(bob.page, x).getByTestId('rate-green').click()
  for (const page of [alice.page, bob.page]) {
    await expect(node(page, x)).toHaveAttribute('data-confidence', 'yellow', { timeout: 10_000 })
    await expect(node(page, x)).toHaveAttribute('data-raters', '2')
    await expect(row(page, x)).toHaveAttribute('data-confidence', 'yellow')
    // A tie on avg 1: Y (1 rater) ranks above X (2 raters).
    await expect(page.getByTestId('weakest-row').first()).toHaveAttribute('data-topic-id', y)
    await expect(page.getByTestId('unrated-count')).toHaveAttribute('data-count', String(total - 2))
  }
  // The sidebar's rater and the node's rater show the same (my) rating.
  await expect(row(bob.page, x).getByTestId('rate-green')).toHaveAttribute('aria-pressed', 'true')
  await expect(node(bob.page, x).getByTestId('rate-green')).toHaveAttribute('aria-pressed', 'true')
  await expect(node(alice.page, x).getByTestId('rate-red')).toHaveAttribute('aria-pressed', 'true')

  // 2. Bob changes to red. Both see red, and X rises to the top of Weakest.
  await node(bob.page, x).getByTestId('rate-red').click()
  for (const page of [alice.page, bob.page]) {
    await expect(node(page, x)).toHaveAttribute('data-confidence', 'red', { timeout: 10_000 })
    await expect(node(page, x)).toHaveAttribute('data-raters', '2') // updated his row, not a second one
    await expect(page.getByTestId('weakest-row').first()).toHaveAttribute('data-topic-id', x)
  }

  // 3. Alice refreshes. Her rating is still there, and Bob's didn't overwrite it.
  await alice.page.reload()
  await expect(node(alice.page, x)).toHaveAttribute('data-confidence', 'red', { timeout: 15_000 })
  await expect(node(alice.page, x)).toHaveAttribute('data-raters', '2')
  await expect(node(alice.page, x).getByTestId('rate-red')).toHaveAttribute('aria-pressed', 'true')
  await expect(node(alice.page, y).getByTestId('rate-yellow')).toHaveAttribute('aria-pressed', 'true')
  await alice.page.screenshot({ path: process.env.GAPMAP_SHOT ?? 'test-results/m4-confidence.png', fullPage: true })

  // Clicking my current level clears it: Y goes back to grey and unrated for both.
  await expect(node(alice.page, y).getByTestId('rate-yellow')).toBeEnabled({ timeout: 15_000 })
  await node(alice.page, y).getByTestId('rate-yellow').click()
  for (const page of [alice.page, bob.page]) {
    await expect(node(page, y)).toHaveAttribute('data-confidence', 'unrated', { timeout: 10_000 })
    await expect(page.getByTestId('unrated-count')).toHaveAttribute('data-count', String(total - 1))
    await expect(page.getByTestId('weakest-row')).toHaveCount(1)
  }
})

// ── M5: live study sessions ─────────────────────────────────────────────────

test('session: lobby, pre-test, paced study, post-test, results for host and member', async ({ users }) => {
  // Three real, owner-billed AI calls: the map, the questions, the outline.
  test.setTimeout(480_000)
  type Page = import('@playwright/test').Page
  const [alice, bob] = await users(['Alice', 'Bob'])
  const runId = Date.now().toString(36)
  const g = await createGroupVia(alice.page, `Session ${runId}`)
  await bob.page.goto(g.invitePath)
  await expect(bob.page).toHaveURL(new RegExp(`/g/${g.groupId}$`), { timeout: 15_000 })
  for (const page of [alice.page, bob.page]) {
    await expect(page.getByTestId('start-session-empty')).toBeVisible({ timeout: 15_000 })
  }

  await alice.page.getByTestId('syllabus-input').fill(syllabusText)
  await expect(alice.page.getByTestId('generate-button')).toBeEnabled({ timeout: 15_000 })
  await alice.page.getByTestId('generate-button').click()
  for (const page of [alice.page, bob.page]) {
    await expect.poll(() => page.getByTestId('topic-node').count(), { timeout: 90_000 }).toBeGreaterThanOrEqual(8)
    await expect(page.getByTestId('sessions-empty')).toHaveText('No sessions yet.', { timeout: 15_000 })
  }

  // 1. Alice starts a 30-minute session and lands in its lobby.
  await expect(alice.page.getByTestId('start-session-button')).toBeEnabled({ timeout: 15_000 })
  await alice.page.getByTestId('duration-30').click()
  await expect(alice.page.getByTestId('duration-30')).toHaveAttribute('aria-checked', 'true')
  await alice.page.getByTestId('start-session-button').click()
  await expect(alice.page).toHaveURL(/\/s\/[A-Za-z0-9_-]+$/, { timeout: 15_000 })
  const sessionId = new URL(alice.page.url()).pathname.split('/').pop()!

  // Bob finds it on the group page (live) and opens it. Both are present.
  const row = bob.page.locator(`[data-testid="session-row"][data-session-id="${sessionId}"]`)
  await expect(row).toHaveAttribute('data-phase', 'lobby', { timeout: 15_000 })
  await row.getByTestId('open-session').click()
  await expect(bob.page).toHaveURL(new RegExp(`/s/${sessionId}$`), { timeout: 15_000 })
  for (const page of [alice.page, bob.page]) {
    await expect(page.getByTestId('session-lobby')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('session-phase')).toHaveText('Lobby')
    await expect(page.getByTestId('present-member')).toHaveCount(2, { timeout: 15_000 })
  }
  await expect(bob.page.getByTestId('waiting-for-host')).toBeVisible()
  await expect(bob.page.getByTestId('host-controls')).toHaveCount(0)

  // 2. Alice starts the pre-test. Both get the same questions and answer them.
  await expect(alice.page.getByTestId('start-pretest')).toBeEnabled({ timeout: 15_000 })
  await alice.page.getByTestId('start-pretest').click()
  await expect(alice.page.getByTestId('ai-status')).toHaveAttribute('data-state', 'generating')
  for (const page of [alice.page, bob.page]) {
    await expect(page.locator('[data-testid="test-phase"][data-phase="pre"]')).toBeVisible({ timeout: 150_000 })
    await expect.poll(() => page.getByTestId('test-question').count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(5)
  }
  await expect(bob.page.getByTestId('host-controls')).toHaveCount(0)
  // Kept for a human read of question quality (questions run on the fast tier, D30).
  mkdirSync('test-results', { recursive: true })
  writeFileSync('test-results/m5-pretest-questions.txt', (await alice.page.getByTestId('test-phase').innerText()) + '\n')

  async function answerAll(page: Page, choice: number) {
    const questions = page.getByTestId('test-question')
    const n = await questions.count()
    for (let i = 0; i < n; i++) {
      const option = questions.nth(i).getByTestId('answer-option').nth(choice)
      await expect(option).toBeEnabled({ timeout: 15_000 })
      await option.click()
      await expect(questions.nth(i)).toHaveAttribute('data-answered', 'true', { timeout: 10_000 })
      await expect(option).toHaveAttribute('aria-pressed', 'true')
    }
    await expect(page.getByTestId('my-progress')).toHaveAttribute('data-answered', String(n))
    return n
  }
  const preCount = await answerAll(alice.page, 0)
  expect(await answerAll(bob.page, 1)).toBe(preCount)
  for (const page of [alice.page, bob.page]) {
    await expect(page.getByTestId('group-progress')).toHaveAttribute('data-finished', '2', { timeout: 10_000 })
  }

  // 3. Alice starts study. Both see the same outline; its minutes sum to 30.
  await expect(alice.page.getByTestId('start-study')).toBeEnabled()
  await alice.page.getByTestId('start-study').click()
  const minutes = (page: Page) =>
    page.getByTestId('outline-block').evaluateAll((els) => els.map((el) => Number(el.getAttribute('data-minutes'))))
  for (const page of [alice.page, bob.page]) {
    await expect(page.getByTestId('study-outline')).toBeVisible({ timeout: 150_000 })
    await expect(page.getByTestId('session-phase')).toHaveText('Study')
  }
  const aliceMinutes = await minutes(alice.page)
  expect(aliceMinutes.length).toBeGreaterThanOrEqual(1)
  expect(aliceMinutes.reduce((a, b) => a + b, 0)).toBe(30)
  expect(await minutes(bob.page)).toEqual(aliceMinutes)
  const blocks = aliceMinutes.length
  for (const page of [alice.page, bob.page]) {
    await expect(page.getByTestId('block-position')).toHaveText(`Block 1 of ${blocks}`)
    await expect(page.getByTestId('outline-block').first()).toHaveAttribute('data-current', 'true')
    await expect(page.getByTestId('countdown')).toHaveText(/^\d+:\d{2}$/)
  }
  await expect(bob.page.getByTestId('host-controls')).toHaveCount(0)
  writeFileSync('test-results/m5-study-outline.txt', (await alice.page.getByTestId('study-outline').innerText()) + '\n')

  // 4. Alice advances a block; Bob's view follows. Bob reloads mid-block and
  // still sees that block with a running countdown inside its length.
  let at = 0
  if (blocks > 1) {
    await expect(alice.page.getByTestId('next-block')).toBeEnabled({ timeout: 15_000 })
    await alice.page.getByTestId('next-block').click()
    at = 1
    for (const page of [alice.page, bob.page]) {
      await expect(page.getByTestId('block-position')).toHaveText(`Block 2 of ${blocks}`, { timeout: 10_000 })
      await expect(page.getByTestId('outline-block').nth(1)).toHaveAttribute('data-current', 'true')
    }
  }
  await bob.page.reload()
  await expect(bob.page.getByTestId('block-position')).toHaveText(`Block ${at + 1} of ${blocks}`, { timeout: 15_000 })
  await expect(bob.page.getByTestId('countdown')).toHaveText(/^\d+:\d{2}$/)
  const remaining = Number(await bob.page.getByTestId('countdown').getAttribute('data-remaining-ms'))
  expect(remaining).toBeGreaterThan(0)
  expect(remaining).toBeLessThanOrEqual(aliceMinutes[at] * 60_000)
  await expect(bob.page.getByTestId('host-controls')).toHaveCount(0)

  // 5. Post-test: different questions, same flow.
  await expect(alice.page.getByTestId('start-posttest')).toBeEnabled({ timeout: 15_000 })
  await alice.page.getByTestId('start-posttest').click()
  for (const page of [alice.page, bob.page]) {
    await expect(page.locator('[data-testid="test-phase"][data-phase="post"]')).toBeVisible({ timeout: 15_000 })
    await expect.poll(() => page.getByTestId('test-question').count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(5)
  }
  const postCount = await answerAll(alice.page, 1)
  expect(await answerAll(bob.page, 0)).toBe(postCount)
  await expect(alice.page.getByTestId('group-progress')).toHaveAttribute('data-finished', '2', { timeout: 10_000 })
  await expect(bob.page.getByTestId('host-controls')).toHaveCount(0)

  // 6. Results for both: every cell is "x% (c/a)" or "—", and the group
  // answered exactly twice as many as each member (both answered everything).
  await alice.page.getByTestId('show-results').click()
  const cell = /^(\d+% \(\d+\/\d+\)|—)$/
  const answered = (text: string | null) => Number(/\/(\d+)\)/.exec(text ?? '')?.[1] ?? 0)
  for (const page of [alice.page, bob.page]) {
    await expect(page.getByTestId('results-table')).toBeVisible({ timeout: 15_000 })
    const rows = page.getByTestId('results-row')
    expect(await rows.count()).toBeGreaterThanOrEqual(1)
    let groupPre = 0
    let mePre = 0
    for (let i = 0; i < (await rows.count()); i++) {
      for (const id of ['group-pre', 'group-post', 'me-pre', 'me-post']) {
        await expect(rows.nth(i).getByTestId(id)).toHaveText(cell)
      }
      groupPre += answered(await rows.nth(i).getByTestId('group-pre').textContent())
      mePre += answered(await rows.nth(i).getByTestId('me-pre').textContent())
    }
    expect(mePre).toBe(preCount)
    expect(groupPre).toBe(2 * preCount)
  }
  await alice.page.screenshot({ path: process.env.GAPMAP_SHOT ?? 'test-results/m5-results.png', fullPage: true })

  // The group page lists the finished session.
  await bob.page.goto(`/g/${g.groupId}`)
  await expect(row).toHaveAttribute('data-phase', 'results', { timeout: 15_000 })
})
