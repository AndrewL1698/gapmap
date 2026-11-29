# Agent Log

The coding agent (Claude Code) appends one entry at the end of every task. Newest last.

## Template

```
## YYYY-MM-DD HH:MM ET: <task title>
**What I did:**
**Files touched:**
**Assumptions made:**
**Commands run:** (tests, builds, deploys; never secrets)
**What you should verify by hand:**
- [ ] ...
```

---

## 2026-11-28 18:10 ET: Planning docs (no feature code)
**What I did:**
- Read `AGENTS.md`. There is no `.agents/skills/deepspace/` in this repo, so I followed AGENTS.md: `llms.txt`, then about 22 docs pages as raw `.md`.
- Read the scaffold (`src/schemas.ts`, both `_layout.tsx`, `worker.ts`, `wrangler.toml`, `src/server/realtime-routes.ts`, `src/server/action-routes.ts`, `src/ai/tools.ts`).
- Checked the key claims against the installed SDK source (`node_modules/deepspace/dist/worker.js`, `worker.d.ts`, `ai/dist/index.d.ts`).
- Ran one grilling round (14 questions). You accepted all the recommendations.
- Wrote the planning docs.

**Files touched:** `GLOSSARY.md`, `docs/SPEC.md`, `docs/ARCHITECTURE.md`, `docs/PLAN.md`, `docs/DECISIONS.md`, `docs/AGENT_LOG.md`, `README.md` (new skeleton; none existed), `CLAUDE.md` (appended).

**Assumptions made:**
- `createdBy` on action-written rows is the caller (ARCHITECTURE §9 #16, to verify in M1).
- Structured output works through the DeepSpace proxy (#18; spike at the start of M2, with a fallback planned).
- Long synchronous AI calls in actions don't time out (#20).
- Nothing else in the SDK relies on the presence route for non-`group:` scopes (to verify in M3 after gating).

**Commands run:** `curl` of docs pages to the scratchpad; `npx deepspace test accounts list --usable` (result: none). No builds, deploys, or commits.

**What you should verify by hand:**
- [ ] Skim ARCHITECTURE §9. The CONTRADICTED and UNKNOWN rows changed the design (`team_members`, gated presence, actions-only joins).
- [ ] Confirm `.dev.vars` is not tracked: `git ls-files .dev.vars` prints nothing.
- [ ] Create two `@deepspace.test` accounts (PLAN, "Before M1").

## 2026-11-28 18:55 ET: M1, groups, invite links, membership-scoped permissions
**What I did:**
- Added the `groups` and `team_members` schemas. Both use `read: 'team'` with a `teamField`, and every client role has `create: false`, so only the server actions write them.
- Added the `createGroup` and `joinGroup` actions (Zod input, idempotent join, `uniqueOn` race treated as success) and `src/server/membership.ts` (`lookupMembership`, `requireMember`).
- Added the pages `/groups` (list + create), `/g/:groupId` (name, invite link, members, or "not a member"), and `/join/:code` (joins, then does a full navigation). Added a Groups nav item.
- Checked the SDK source:
  - ARCHITECTURE §9 #14 is CONTRADICTED: the resubscribe reads `data.UserId`, but the column is `userId`, so a full navigation after joining is required.
  - #16 is VERIFIED: `createdBy` is the caller.
  - The SQL team filter also admits a row's creator (added to §2).
- PLAN's "4xx for a bad code" doesn't hold, because the action route always answers 200. I logged this as DECISIONS D23 and corrected the PLAN wording.
- Tests:
  - `collab.spec.ts`: Alice creates; Bob as a non-member gets nothing (UI plus raw WebSocket frames); Bob joins via the link; Alice's member list updates live; Bob refreshes and re-opens the link; Alice can't see Bob's own group. Also a bad-code test.
  - `api.spec.ts`: both actions return 401 without a token.

**Files touched:**
- New: `src/schemas/groups-schema.ts`, `src/schemas/team-members-schema.ts`, `src/server/membership.ts`, `src/actions/groups.ts`, `src/lib/actions.ts`, `src/pages/(app)/(protected)/groups.tsx`, `src/pages/(app)/(protected)/g/[groupId].tsx`, `src/pages/(app)/(protected)/join/[code].tsx`
- Changed: `src/schemas.ts`, `src/actions/index.ts`, `src/nav.ts`, `tests/collab.spec.ts`, `tests/api.spec.ts`, `docs/ARCHITECTURE.md`, `docs/PLAN.md`, `docs/DECISIONS.md`

**Assumptions made:**
- With only two test accounts (Alice, Bob), the "non-member" in the tests is Bob before he joins, plus Alice looking at a group Bob created afterwards.
- Display names come from the `users` row at join time, with "Member" as the fallback.
- No rename UI in M1 (the schema allows owner rename; nothing uses it yet).

**Commands run:**
- `npx tsc --noEmit` (pass), `npm run build` (pass).
- `npx deepspace test run e2e --port 5180`: 15/15 passed, no schema-lint warnings. The first attempt failed to start because Vite refuses a second dev server while one is running on 5173; you stopped yours.
- A rerun with `--grep "groups:"` (2/2 passed).
- No commits, no deploy.

**What you should verify by hand:**
- [ ] The two-browser checklist (PLAN M1), including the §9 #14 live-update check.
- [ ] Not covered by automation: a client-side `create` on `team_members` is refused. It's enforced by `create: false` (`canCreate`, `worker.js:676`), but no test exercises it.
- [ ] Restart your dev server (`npx deepspace dev start`).

## 2026-11-28 19:20 ET: M1 manual two-browser check (run by you, local dev)
**What I did:** Recorded your results in ARCHITECTURE §9 #14 and ticked the M1 checklist in PLAN.
**Results:**
- All manual steps passed: create, invite link, sign-in prompt, join, live member list for the existing member, refresh, re-open link, non-member deep link with no WS frames, bad invite code.
- §9 #14 is confirmed by hand. A `/groups` tab B already had open did not show the newly joined group until it was refreshed, so the full navigation after joining stays.
- The non-member check used A on B's group, because there are only two test accounts.

**Files touched:** `docs/ARCHITECTURE.md`, `docs/PLAN.md`, `docs/AGENT_LOG.md`.
**Commands run:** none (doc edits only).
**What you should verify by hand:**
- [ ] M1 is not yet committed or deployed. The deploy checkpoint (commit, then deploy after your OK, then re-run the checklist on the live URL) is still open.

## 2026-11-28 19:30 ET: M1 commit and deploy (release #2)
**What I did:** Committed M1 in four commits (`d78089a`, `7c81906`, `a895bb2`, `77e817d`). Deployed with your approval as release #2 to https://gapmap-andrewl.app.space. The source is GitHub, so deploy shipped the local checkout and did no Git operations. Nothing was pushed to GitHub.
**Live check (curl only; no two-browser run on live, as you asked):** `/groups` and `/join/<code>` return 200, `/api/auth/ok` returns 200, and `createGroup`/`joinGroup` without a token return 401. `deepspace status` shows release #2 live.
**Files touched:** `docs/AGENT_LOG.md`.
**Commands run:** `git commit` ×5, `npx deepspace deploy`, `npx deepspace status`, `curl` checks.
**What you should verify by hand:**
- [ ] Optional: one create-and-join pass on the live URL. Live data is separate from local, so the groups from local runs aren't there.
- [ ] The M1 commits are local only. Push to GitHub yourself when you want them there.

## 2026-11-28 19:25 ET: M2 step 1, structured-output spike
**What I did:**
- Wrote `tests/fixtures/syllabus.txt` (a 3 KB Calc II syllabus: 14 weeks, 2 quizzes, 2 prelims, a final).
- Wrote `src/ai/generate.ts`: `generateStructured(generator, request)`, which runs the strict Zod check plus an optional cross-reference check, retries once, and never throws, plus `deepSpaceGenerator(env)`, which calls `generateText` + `Output.object` through `createDeepSpaceAI(env,'anthropic')` with `claude-sonnet-5-5` checked via `getDeepSpaceAIModel`.
- Wrote `src/ai/syllabus-map.ts`: `SyllabusMapSchema`, the instructions (syllabus treated as untrusted data), `checkSyllabusMap` (duplicate keys fail), and `resolveMap` (drops dangling, self and duplicate edges).
- Ran the spike through a temporary `spikeMap` action and a throwaway Playwright spec + config against your running dev server on :5173. The test runner can't start a second Vite, as in M1. Spike files removed afterwards.
- **Result:** variant (a), the strict schema with default structured output, worked first time: 10.5 s and 8.6 s, attempt 1 both times, 14 topics, 14 to 15 edges, 5 assessments with correct dates. The fallbacks (b to d) were never tried. Recorded in D19 and ARCHITECTURE §6, §9 #18 (VERIFIED) and #20 (VERIFIED for ~10 s locally).

**Files touched:** `src/ai/generate.ts`, `src/ai/syllabus-map.ts`, `tests/fixtures/syllabus.txt`, `docs/DECISIONS.md`, `docs/ARCHITECTURE.md`, `docs/AGENT_LOG.md`.
**Assumptions made:** The deployed Worker behaves like local dev for a ~10 s action. That will be re-checked after the M2 deploy.
**Commands run:** `npx tsc --noEmit` (pass); `npx playwright test -c tests/spike.config.ts` ×2 (temporary config, deleted). Two owner-billed AI calls.
**What you should verify by hand:**
- [ ] Nothing yet; this is covered by the M2 checklist.

## 2026-11-28 19:34 ET: M2, syllabus → AI → topics + assessments → nodes on canvas (steps 2 to 6)
**What I did:**
- **Schemas:** added `topics` and `assessments` (ARCHITECTURE §3), plus `groups.mapGenStartedAt` as a generation lock (D24). The owner's `groups` update is now limited to `writableFields: ['name']`.
- **`generateMap` action** (`src/actions/map.ts`):
  - Order of work: membership check → refuse if the group has topics → refuse if the lock is fresh → take the lock → AI → `resolveMap` → re-check for 0 topics → write topics, then assessments, with keys mapped to recordIds → roll back if a write fails → release the lock in a `finally`.
  - The model call is injected, so the unit tests drive the action with in-memory tools and a fake model.
- **Group page:**
  - Wide layout: the map on the left; Assessments, Invite link and Members in the sidebar.
  - `GroupMap` owns `useCanvas('group:<id>')` and the generation state, and places the nodes once `canWrite` is true. Placement is idempotent.
  - `SyllabusPanel`: character count, Generate disabled until the canvas is writable, elapsed-time progress, an inline error with Retry, and "A member is generating…" from the live lock.
  - `MapCanvas`: read-only nodes and edges, arrowheads on prerequisite edges, related edges dashed, orphans and duplicate nodes skipped.
  - `AssessmentsPanel`: title saved on blur or Enter, a date input with Clear, and a covered-topics checklist popover.
- **Layout fix after a screenshot:** five week columns per band overflowed the map area at 1440 px, so it's now three.
- **Tests:**
  - Unit: 23 tests across 6 files.
  - `api.spec.ts`: `generateMap` returns 401 without a token.
  - `collab.spec.ts`, M2 test:
    - A non-member's call is refused (bearer captured by the new `tests/helpers/auth.ts`).
    - Bob joins. Alice generates and sees progress, while Bob sees "generating elsewhere".
    - Both see 8 to 15 nodes plus edges and assessments with no refresh, and the panel is gone.
    - Bob edits a date and Alice sees it live.
    - A second `generateMap` is refused.
- **Docs:** D24; ARCHITECTURE §3, §4 and §5.2.

**Files touched:**
- New: `src/schemas/topics-schema.ts`, `src/schemas/assessments-schema.ts`, `src/actions/map.ts` (+ test), `src/lib/map-limits.ts`, `src/lib/map-shapes.ts` (+ test), `src/components/map/{GroupMap,SyllabusPanel,MapCanvas,AssessmentsPanel}.tsx`, `src/ai/*.test.ts`, `tests/helpers/auth.ts`
- Changed: `src/schemas.ts`, `src/schemas/groups-schema.ts`, `src/actions/index.ts`, `src/pages/(app)/(protected)/g/[groupId].tsx`, `tests/collab.spec.ts`, `tests/api.spec.ts`, docs

**Assumptions made:**
- ~40 record-room subrequests per `generateMap` (no batch create in the action tools) is within the platform's Workers subrequest limit. Not verified on deploy yet.
- The canvas route is still ungated until M3, as planned.

**Commands run:**
- `npx tsc --noEmit` (pass), `npm run test:unit` (23/23), `npm run build` (pass).
- `lintSchemaSet`/`lintSchemas` from `deepspace/worker` on all schemas: no warnings (temporary test, removed).
- **Playwright: all 17 tests pass**, but run with `npx playwright test -c tests/local.config.ts` against your dev server on :5173. `npx deepspace test run` refuses to start a second Vite while yours is running, and I didn't stop your server. `tests/local.config.ts` is uncommitted.
- Owner-billed AI calls: about 5 in total (spike ×2, screenshot run, e2e runs).

**What you should verify by hand:**
- [ ] PLAN M2 two-browser checklist (local or live after deploy).
- [ ] Failure path: in dev, temporarily set `MODEL_ID` in `src/ai/generate.ts` to an invalid id. Generate should show progress, then the inline error and Retry (after two attempts), never a stuck spinner. Then revert. Covered by unit tests only (`generate.test.ts`, `map.test.ts`).
- [ ] Optional: stop your dev server and run `npx deepspace test run all` once, so the official runner also passes.

## 2026-11-28 20:58 — M2 deploy

**What I did:**
- Deleted the temporary `tests/local.config.ts`, then ran `npx deepspace deploy` with your approval. The working tree of `main` was clean at `8b24c11`.
- Live at https://gapmap-andrewl.app.space.

**Commands run:**
- `npx deepspace deploy`: success.
- Smoke check: `GET /` returned 200. `POST /api/actions/generateMap` with no auth returned 401.

**Not yet verified on the live site:**
- A real `generateMap` (the subrequest count and latency in production). I didn't spend an owner-billed AI call on this; your two-browser run covers it.

**What you should verify by hand:**
- [ ] PLAN M2 two-browser checklist on the live URL. If generation fails there, send me the error text. The subrequest limit is the first suspect.

## 2026-11-28 21:11 — M2 verified live

**What I did:**
- You ran the PLAN M2 two-browser checklist on https://gapmap-andrewl.app.space and it passed, steps 1 to 4. I ticked those boxes in `docs/PLAN.md`.
- Generation works in production. This settles the open assumption from the M2 entry: about 40 record writes per `generateMap` fits within the platform's per-request limit.

**Still open (not blocking M3):**
- [ ] Failure path by hand: in dev, set an invalid `MODEL_ID` and check for the inline error and Retry. So far only the unit tests cover it.
- [ ] Optional: run `npx deepspace test run all` once with your dev server stopped.

**M2 done.** Next is M3 (live canvas editing and room gating), in a new session.

## 2026-11-28 21:35 ET: M3, live canvas editing with locked-down room access

**What I did:**
- **Room gating (first item):**
  - `/ws/canvas/:docId` and `/ws/presence/:scopeId` now go through `groupRoomRoute`:
    - no token or a bad token → 401;
    - an id that isn't `group:<id>`, or a caller who isn't a member → 403;
    - a failed lookup → 503.
  - Members are forwarded as `member`. The gate reuses `lookupMembership` with `createActionTools`, now exported from `action-routes.ts`.
- **Editor** (`MapEditor`, `MapCanvas`, `MapToolbar`, `UnplacedTray`):
  - Drag with a live presence preview and one `moveShape` on drop.
  - Add, rename (double-click or the toolbar), delete node or edge, the Unplaced tray (Place / Delete for good with a confirm), connect (prerequisite or related).
  - Undo/redo (buttons and keys), a "Remove duplicate nodes" link, and peer viewport rectangles labelled with the member's name.
  - Every control is disabled until `canWrite`.
- **Three SDK facts from source changed the design** (D25 to D27, ARCHITECTURE §9 #29 to #31):
  - Every `moveShape` is its own undo entry, so per-frame moves would wreck undo.
  - The mover's own `shapes` never reflects its move, so the mover keeps a local override, cleared on a full resync or on a peer's move.
  - Undo stacks are dropped on disconnect.
- **Node delete now keeps its edges, hidden** (D26), so a single undo restores the node with its connections.
- **`placementSpot`** drops new and re-placed nodes at the centre of the visible area, stepping clear of overlaps.

**Files touched:**
- New: `src/components/map/{MapEditor,MapToolbar,UnplacedTray}.tsx`, `src/lib/map-drag.ts` (+ test)
- Changed: `src/components/map/{MapCanvas,GroupMap}.tsx`, `src/lib/map-shapes.ts` (+ test), `src/server/{realtime-routes,action-routes,membership}.ts`, `tests/{api,collab}.spec.ts`, docs

**Commands run:**
- `npx tsc --noEmit`, `npx eslint .`, `npm run build`: pass.
- **`npx deepspace test run all`: 33 unit tests and 21 Playwright tests pass.** I stopped your dev server on :5173 first (PIDs 76617/76757), as you asked, so there was no workaround config this time. Then I restarted `npx deepspace dev start` in the background.
- Owner-billed AI calls: 3 (one targeted e2e run, then the full run's M2 and M3 tests).

**Deviations:**
- The editor went in as one commit instead of one per sub-step, because of the deadline (it was 21:23 when M3 started, against a 21:30 timebox end).
- Neither cut item was needed: viewports and connect both shipped.

**What you should verify by hand:**
- [ ] PLAN M3 two-browser checklist on the live URL after deploy.
- [ ] How it looks: the toolbar wraps at narrow widths, and a selected node shows a ring. I didn't take screenshots this round.

## 2026-11-28 21:40 ET: M3 deploy

**What I did:**
- Ran `npx deepspace deploy` with your approval, from a clean `main` at `64470c9`. Live at https://gapmap-andrewl.app.space.
- Smoke check on the live site:
  - `GET /` → 200.
  - `/ws/canvas/group:x` and `/ws/presence/group:x` with no token → 401, and the canvas route with a bad token → 401.
  - `POST /api/actions/generateMap` with no auth → 401.

**What you should verify by hand:**
- [ ] PLAN M3 two-browser checklist on the live URL.

## 2026-11-28 21:55 ET: M3 fix, peer viewports weren't noticeable

**What happened:**
- In your two-browser check (step 6), neither browser showed any sign of the other's scrolling.
- I reproduced it on the live app with a temporary Playwright spec (deleted afterwards). The viewport messages *were* arriving: Bob received Alice's `canvas.viewport` frames and drew a rectangle at `top: 300px`. So the feature worked but couldn't be seen:
  - The rectangle was exactly the peer's view size, so with similar windows it sat on the map box's edge.
  - It was a thin light outline drawn *behind* the nodes.
  - Nothing pointed to it once the peer scrolled away.

**What I did:**
- The peer view is now drawn above the nodes as a tinted, outlined area with a name label. Clicks pass through it.
- When a peer's view starts above or below mine, a chip at that edge says "<name> is looking above ↑ / below ↓", and clicking it scrolls there.
- The e2e editing test now scrolls Bob past Alice's view, checks for the chip, clicks it, and checks that Bob lands at Alice's scroll position. Screenshot: `test-results/m3-viewport-chip.png`.

**Commands run:** `npx tsc --noEmit`, `eslint`, `npm run build`: pass. `npx deepspace test run all`: 33 unit and 21 Playwright tests pass (dev server stopped first). Owner-billed AI calls: 4 (1 live repro, 1 targeted run, 2 in the full run).

**Lesson:** the e2e test only proved the element existed, not that a person would notice it. I now take a screenshot for any visual-presence feature.

**What you should verify by hand:**
- [ ] Redeploy (needs your OK), then rerun PLAN M3 step 6.

## 2026-11-28 22:02 ET: M3, peer viewport fades when idle

**What I did:**
- At your request, a peer's viewport box now fades out (1 s fade) after 3 s without movement, and comes back at once when they scroll again. This is `PeerViewportBox` in `MapCanvas.tsx`, which exposes a `data-active` attribute.
- The edge chips ("<name> is looking above/below") don't fade, because they're the pointer to someone off-screen.
- The e2e editing test now waits for the fade, scrolls Alice, and checks that the box comes back.
- Your step 6 report earlier was probably from localhost, not the live site. You've confirmed the viewports work.

**Commands run:** `npx tsc --noEmit`, `eslint`: pass. Unit tests: 33/33. `npx deepspace test run e2e --grep "map editing"`: pass (dev server stopped first, then restarted). Owner-billed AI calls: 1.

**Not yet live:** this and the visibility fix (`9574e27`) need a redeploy, which needs your OK.

## 2026-11-28 22:15 ET: M4, confidence ratings, node colors, Weakest topics

**What I did:**
- Created the branch `m4-confidence` from `main` (`e0ecd05`). No deploy: you'll test on localhost and then open a PR.
- **Schema `confidence`**, as ARCHITECTURE §3 specifies:
  - `userBound` + immutable `userId`;
  - `uniqueOn ['topicId','userId']`;
  - R `team`, C `true`, U/D `own`.
- **Pure logic** in `lib/confidence.ts`:
  - mean per topic;
  - the §3 thresholds;
  - the ranking (mean, then fewer raters, then title);
  - my own ratings.
  - Rows for deleted topics and out-of-range levels are skipped.
- **The `useGroupConfidence` hook:**
  - a first rating calls `createConfirmed`;
  - a change calls `putConfirmed` on my row;
  - my current level again calls `removeConfirmed` (D28);
  - a `Duplicate` refusal is silent (another of my tabs got there first).
- **Nodes:** the border and a light fill show the group color, and grey means unrated. A three-dot rater sits in the bottom-right of each node. It stops pointer-down, so it never starts a drag. The node also carries `data-confidence` / `data-raters`, a tooltip, and a legend in the status line.
- **Sidebar:** a "Weakest topics" panel first in the aside. It ranks rated topics with my rater on each row, and "N unrated topics" expands into a list you can rate from.
- **E2E:** `collab.spec.ts` "confidence: ratings combine per member, live, and persist" follows PLAN M4 step by step, plus the tie-break, clearing, and keeping the node and sidebar raters in sync. Screenshot: `test-results/m4-confidence.png` (checked: colors, rings and the sidebar ranking all show).

**Files touched:**
- New: `src/schemas/confidence-schema.ts`, `src/lib/{confidence,confidence.test,use-group-confidence}.ts`, `src/components/map/{ConfidenceRater,WeakestTopicsPanel}.tsx`, `src/components/map/confidence-styles.ts`
- Changed: `src/schemas.ts`, `src/components/map/{MapCanvas,MapEditor}.tsx`, `src/pages/(app)/(protected)/g/[groupId].tsx`, `tests/collab.spec.ts`, docs (ARCHITECTURE §3/§9 #32, DECISIONS D28–D29, PLAN)

**Assumptions made:**
- Ratings wait on the record room's `ready`, not on the canvas's `canWrite`, because they're records.
- Every topic is rateable from the sidebar, placed or unplaced.

**Commands run:**
- `npx tsc --noEmit`, `npx eslint`, `npm run build`: pass.
- `npx deepspace test run all`: 42 unit tests and 22 Playwright tests pass, with no schema-lint warnings. I stopped your dev server on :5173 first and restarted `npx deepspace dev start` afterwards.
- Owner-billed AI calls: 7 (1 targeted run, then two full runs; the second run was only to read the unit count, which was my mistake).

**Known gaps / notes:**
- A forged `userId` or a duplicate create isn't exercised from the browser. It relies on the SDK source (ARCHITECTURE §9 #32).
- A peer whose `getUserColor` is yellow or green tints the map with a viewport box close to a confidence color, until it fades after 3 s. It's cosmetic, and I left it alone.

**What you should verify by hand:**
- [ ] PLAN M4 two-browser checklist on `http://localhost:5173`.
- [ ] Then: push `m4-confidence` and open the PR to `main` (only when you ask).

## 2026-11-28 22:30 ET: M4, manual check and PR

**What I did:**
- You ran the PLAN M4 two-browser checklist on localhost, and it passed. I ticked the boxes in PLAN.
- Pushed `m4-confidence` to `origin` (GitHub) and opened a PR to `main`. No DeepSpace push or deploy.

**What you should verify by hand:**
- [ ] Review and merge the PR, then decide when to deploy (`npx deepspace deploy` needs your OK).

## 2026-11-28 22:45 ET: M6 plan, identity pass

**What I did:**
- Added an "Identity pass" to the top of PLAN M6, at your request. Renaming the app to **GapMap** comes first. Then come the landing-page copy, removing the `/home` placeholder, and the red/yellow/green signature mark.
- Decision: keep the DeepSpace slate theme. The app looks generic because of leftover scaffold text ("gapmap-andrewl", "A DeepSpace app with a static front door", "This is a placeholder page"), not its colors. A restyle this close to the deadline adds risk for little gain. I wrote the reasons in PLAN M6 rather than adding a numbered DECISIONS entry, so its number can't clash with the M5 session's.
- Committed only `docs/PLAN.md` and this log on `m5-sessions`. The M5 work in progress (untracked files) was left alone.

**What you should verify by hand:** nothing. This was docs only.

## 2026-11-28 22:40 ET: M5, live study sessions (parallel subagents)

**What I did:**
- At your request, built M5 with three subagents working at once in this checkout on branch `m5-sessions`. First I committed a contract (`e211379`): the three schemas plus typed stubs for the AI modules, `src/lib/session.ts` and the actions, so each agent coded against fixed signatures and owned separate files. I reviewed and committed each agent's work.
  - Agent A: `src/ai/session-questions.ts`, `src/ai/study-outline.ts` (prompts, checks, option shuffle with `correctIndex` fix-up, minute normalisation) + 33 tests.
  - Agent B: `src/actions/sessions.ts` (host, phase and `aiStatus` checks, `failed` + `aiError` with Retry, idempotent question writes), `src/lib/session.ts` (countdown, per-topic accuracy, results rows), `src/test/fake-tools.ts` (moved out of `map.test.ts`), 401 cases in `api.spec.ts` + 32 tests.
  - Agent C: `/s/:sessionId` page and `src/components/session/*` (lobby with presence, pre/post-test, paced study with countdown, host controls, results with question review, start form, sessions panel on the group page) + the two-browser e2e spec.
- At your request, AI models are now resolved from the SDK catalog by tier (`catalogModel`, D30): map and outline on Sonnet 5.5, questions on Haiku 5.5. Zod validation and the single retry are unchanged.
- Docs: D30–D32, ARCHITECTURE §6 snippet and §9 #33, PLAN M5 build ticked.

**Files touched:** `src/schemas/{sessions,questions,answers}-schema.ts`, `src/schemas.ts`, `src/ai/{session-questions,study-outline,generate}.ts` (+ tests), `src/lib/session.ts` (+ test), `src/actions/{sessions,index,map}.ts`, `src/actions/{sessions,map}.test.ts`, `src/test/fake-tools.ts`, `src/pages/(app)/(protected)/s/[sessionId].tsx`, `src/pages/(app)/(protected)/g/[groupId].tsx`, `src/components/session/*`, `tests/{api,collab}.spec.ts`, docs.

**Assumptions made:**
- The lobby's "present" list is the group's presence room, so it also counts members on the group page. The page says so.
- A no-topics assessment is refused before the AI lock (session stays in the lobby, no Retry).
- Known gap D32: if the worker dies mid-AI-call, the session stays `generating`.

**Commands run:** `npx tsc --noEmit`, `npx eslint .`, `npm run build`: pass. `npx vitest run`: 110/110. Stopped your dev server on :5173 (you approved). `npx deepspace test run` (smoke + api): 16/16, including the three new 401 cases. `npx deepspace test run e2e --grep "session:"`: 1/1 in 33 s, ESLint 0 warnings. You chose this targeted run over the full suite to save credits, so the M2–M4 e2e specs were not rerun after M5. Owner-billed AI calls: 3 (map on Sonnet 5.5, 9.6 s; questions on Haiku 5.5, 12.9 s; outline on Sonnet 5.5, 3.6 s; each first attempt).

**Quality read:** the 5 Haiku pre-test questions (`test-results/m5-pretest-questions.txt`) are all correct with plausible distractors. The outline put Integration by Parts first (16 min), then the FTC review (14 min); total 30.

**Not verified:**
- A non-host `put` on the session being refused is enforced by RBAC (`update: 'own'` + `writableFields`) but no test sends one; the UI hides the controls.
- That each stored `correctIndex` matches the right option (the results screen wasn't captured).
- Not deployed. The PLAN M5 two-browser checklist is still to do on the live URL.

## 2026-11-28 22:41 ET: M4 + M5 deploy

**What I did:** with your OK, ran `npx deepspace deploy` from a clean tree at `9eef783` (branch `m5-sessions`, which includes all of M4). Live at https://gapmap-andrewl.app.space; the edge and data plane were confirmed in 9 s.

**Commands run:** `npx deepspace deploy`. Smoke check on live with curl: `POST /api/actions/startPreTest` and `/createSession` without a token both return 401, and `/s/x` serves the app shell. Owner-billed AI calls: 0.

**What you should verify by hand:**
- [ ] PLAN M4 two-browser checklist on live.
- [ ] PLAN M5 two-browser checklist on live (about 3 AI calls).

## 2026-11-28 22:58 ET: M5, live manual check and answer-lock hint

**What you checked on live (all pass):** ratings combine to yellow and persist across a refresh (M4); B follows A's phase and block changes without a refresh; B's refresh mid-block keeps the block and countdown; B has no host controls; results show group and "me" columns and correct answer keys.

**Finding:** a test answer can't be changed after clicking. That's by design (D33). I added a line above the questions: "Answers lock when you click, so choose carefully." UI copy only; it ships with the next deploy.

**Commands run:** `npx tsc --noEmit`, `eslint`, `npx vitest run`, `npm run build`. Owner-billed AI calls: 0 by me (your live session used about 3).

## 2026-11-28 23:05 ET: M6, polish (parallel subagents)

**What I did:**
- At your request, planned M6 and ran it on branch `m6-polish`, cut from `origin/main` after PR #2. Three subagents worked at once, each on its own files, and none of them ran git. I reviewed each diff and made one commit per agent.
  - **Identity (`3dbf266`):**
    - `APP_NAME = 'GapMap'`.
    - SEO title `GapMap | Study-group concept maps` (confirmed in the prerendered HTML).
    - A new landing headline ("See where your study group is lost.") and three step cards with red/yellow/green dots.
    - The `/home` welcome links to `/groups`.
    - The nav has a red/yellow/green mark from `SWATCH`.
    - App id, worker and URL unchanged.
  - **Empty/error audit (`c0b0109`):** fixed seven gaps:
    - TestPhase no longer shows "Loading questions…" forever when the query errors or a phase has zero questions.
    - Error lines on the members list, the Weakest topics panel and StartSessionForm.
    - A non-host sees "Waiting for the host to retry." on a failed AI step.
    - A stale map lock frees the panel without a reload (D34).

    Left: D32.
  - **README:** every section filled in from the docs. "What I verified/changed" is a draft taken from the logs, for you to confirm.
- Docs: ticked PLAN M6 and added D34.

**Commands run:** `npx tsc --noEmit`, `npx eslint .`, `npx vitest run` (110/110), `npm run build`: all pass. Your dev server on :5173 held vite's command lock, so with your OK I stopped it (`deepspace dev kill --port 5173`). After that, `npx deepspace test run` (smoke + api) passed 16/16. The collab e2e specs were not rerun. Owner-billed AI calls: 0.

**Deploy (23:03, with your OK):** ran `npx deepspace deploy` from the clean tree at `2a6d098` (`m6-polish`). Live at https://gapmap-andrewl.app.space; edge and data plane confirmed in 16 s. Curl check on live: `/` serves `<title>GapMap | Study-group concept maps</title>` and the new headline, and `POST /api/actions/createSession` without a token returns 401.

**What you should verify by hand:**
- [ ] Confirm the README's "What I verified/changed" draft.
- [ ] After deploy: F1 to F5 in two browsers on live. Check that the landing page, nav and tab title say GapMap.

## 2026-11-28 23:15 ET: Stretch 1, update my ratings from my post-test

**What I did:**
- At your request (thresholds agreed: under 50% red, under 80% yellow, otherwise green), built SPEC stretch 1 on `m6-polish` myself, without subagents (about 4 files).
- `levelFromAccuracy` and `ratingUpdatesFromTest` in `src/lib/confidence.ts`, with 4 new unit tests.
- `setLevel` on `useGroupConfidence` (create or update, never clear).
- `UpdateRatingsPanel` on Results: previews each change ("Green → Red, 0/2 correct"), then "Update N ratings".
- Only the member's own rows change (D35). No schema, action or RBAC change, and no AI calls.
- Docs: D35, ARCHITECTURE §3 note, PLAN "Stretch 1" with a two-browser checklist, README (How to use, Left out, Next).

**Commands run:** `npx tsc --noEmit`, `npx eslint .`, `npx vitest run` (114/114), `npm run build`, `npx deepspace test run` (smoke + api 16/16): all pass. No collab e2e for this feature (it would cost about 3 AI calls). Owner-billed AI calls: 0.

**Not verified:** the panel in a real browser. That's the PLAN "Stretch 1" checklist, for you on live after deploy.

**Deploy (23:14, with your OK):** ran `npx deepspace deploy` from the clean tree at `8af7cd9` (`m6-polish`). Live at https://gapmap-andrewl.app.space. Curl check on live: `/` serves the GapMap title, and `POST /api/actions/startStudy` without a token returns 401.

## 2026-11-28 23:27 ET: README "Try it" guide and screenshots

**What I did:**
- You ran the Stretch 1 two-browser check on live, and it passed. I ticked PLAN and added it to the README's verified section.
- README: a tagline and links at the top; a landing screenshot (`docs/screenshots/landing.png`, taken from the live URL with `npx playwright screenshot`, no sign-in); and a commented-out placeholder for `map.png` and `results.png`, which need a signed-in group, for you to capture.
- New "Try it in 10 minutes" section: a two-browser walkthrough of F1 to F5 plus stretch 1, with how to copy and paste `tests/fixtures/syllabus.txt` and what to expect from it.

**Commands run:** `npx playwright screenshot` against the live landing page. Docs only, no code change, no deploy needed. Owner-billed AI calls: 0.

**What you should verify by hand:**
- [x] Save `docs/screenshots/map.png` and `docs/screenshots/results.png`, then remove the comment markers in the README. (You saved them at 23:31. I checked them for personal details: none, only the test name "Alice". The README block is live.)

## 2026-11-28 23:34 ET: follow-up PR for stretch 1 and the README

PR #3 was merged at 23:05, before the stretch 1 and README commits landed on `m6-polish`. Opened a new PR to `main` with those commits plus your screenshots. You confirmed the README's "What I verified/changed" draft. The live deploy already runs stretch 1 (`8af7cd9`); the later commits are docs only.
