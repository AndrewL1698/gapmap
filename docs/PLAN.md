# Plan

Planning started 2026-11-28 18:10 ET. Due 23:59 ET. Each milestone ends **committed, deployed (after you approve the deploy), and checked in two browsers**. Finish a milestone end to end before starting the next. If a timebox is blown, apply the [cut list](SPEC.md#cut-list-if-behind-schedule-cut-in-this-order).

## Before M1 (you)
- [ ] Create two test accounts (your OAuth CLI session is required, so the passwords stay with you):
  `npx deepspace test accounts create --email <a>@deepspace.test --password <pw> --name "Alice"` (and "Bob").
  Or use two real logins (Google + GitHub) in two browser profiles.
- [ ] Browser setup for the checklists: **A** = normal window, **B** = a separate profile or incognito. **C** (non-member) = a third signed-in account, when a checklist says so.

## Deploy checkpoint (same for every milestone)
1. `npx tsc --noEmit` and `npx deepspace test run` are green. A schema-lint warning counts as a failure.
2. Commit (deploy refuses a dirty tree).
3. **Ask you**, then `npx deepspace deploy`.
4. Run the milestone's two-browser checklist on the live `*.app.space` URL.
5. Append to `docs/AGENT_LOG.md`.

---

## M1: Groups, invite links, membership-scoped permissions (timebox: 18:15 to 19:15)
**Build:**
- Schemas `groups` and `team_members`.
- `src/server/membership.ts`.
- Actions `createGroup` and `joinGroup`.
- Pages `/groups` (list + create), `/g/:groupId` (shell + invite link + member list), `/join/:code`. All under `(protected)`.

**Acceptance:**
- Creating a group writes one `groups` row and one owner `team_members` row. `createdBy` is the caller (closes ARCHITECTURE §9 #16).
- `joinGroup` is idempotent and refuses a bad code with `{success:false}` (HTTP 200: the action route's contract, D23).
- A non-member gets no `groups`/`team_members` rows over the socket.
- A client `create` on `team_members` is refused (permission toast).
- `api.spec.ts`: actions return 401 without a token. `collab.spec.ts`: B joins via the link and sees the group. C sees nothing.

**Two-browser checklist:**
- [x] A creates "Calc II" and copies the invite link.
- [x] B opens the link, is prompted to sign in, and lands in the group. The member list shows A and B in both browsers.
- [x] Check ARCHITECTURE §9 #14: does B's group list update live after joining, or only after the forced navigation? Record the result. (Not live: only after a refresh or navigation.)
- [x] C (non-member) opens `/g/<id>` and sees "not a member". Network tab: no group rows arrive. (Run with A as the non-member of B's group: only two test accounts.)
- [x] B refreshes and is still a member.

## M2: Paste syllabus → AI → topics + assessments → nodes on canvas (timebox: 19:15 to 20:30)
**Build, in this order:**
1. **Spike (≤20 min):** one `generateText` + `Output.object` call through `createDeepSpaceAI` in dev. If it fails, switch to the JSON-prompt fallback. Record the result in DECISIONS D19 and the AGENT_LOG.
2. Schemas `topics` and `assessments`. `src/ai/generate.ts`. `SyllabusMapSchema`. Action `generateMap`.
3. Group page: paste panel (shown only when there are 0 topics), progress state, inline error + Retry.
4. Basic canvas render of topic nodes and edges. Initial layout placed by the generating client.
5. Assessments panel: edit title, date and covered topics.

**Acceptance:**
- A real syllabus (keep one in `tests/fixtures/syllabus.txt`) yields 8 to 15 topics with nodes and edges on the canvas.
- Invalid or dangling AI references are dropped, not fatal.
- Failure path: an invalid response is retried once, then the inline error + Retry appears (test by forcing a bad model id or a schema mismatch in dev).
- Calling `generateMap` again on a group that already has topics is refused.
- A non-member calling `generateMap` with a known `groupId` is refused.

**Two-browser checklist:**
- [x] A pastes the syllabus and clicks Generate. A sees progress, then the map.
- [x] B (already on the group page) sees the topics and assessments appear without a refresh, and the nodes appear on the canvas.
- [x] B edits an assessment date. A sees the change live.
- [x] The Generate panel is gone for both once topics exist.

## M3: Live canvas editing with locked-down room access (timebox: 20:30 to 21:30)
**Build:**
- `requireGroupMember` on `/ws/canvas/:docId` and `/ws/presence/:scopeId`.
- Drag with local optimistic state, a live presence preview, and one `moveShape` on drop (D25).
- Add, rename, delete (with the Unplaced tray), connect, undo/redo.
- Controls disabled until `canWrite`.
- Peer viewport rectangles.

**Acceptance:**
- The WS upgrade returns 401 without a token and 403 for a non-member or a non-`group:` id (covered in `api.spec.ts`).
- Drag is smooth locally and live for peers.
- Rename updates the topic record.
- Deleting a node moves its topic to Unplaced. Place again works. Delete-for-good removes the record.
- Undo only reverts my own edits.

**Two-browser checklist:**
- [ ] A drags a node. B sees it move during the drag, not only at the end.
- [ ] B renames a node. A sees the new title.
- [ ] A adds a node and connects it to an existing one. B sees both.
- [ ] B deletes a node. It shows up in Unplaced for both. A places it back.
- [ ] A presses undo. Only A's last change reverts.
- [ ] A pans. B sees A's viewport rectangle move (cut item 1 if short on time).
- [ ] C (non-member) loads `/g/<id>` and sees "not a member". The UI never opens the canvas socket for a non-member, so the 403 is shown by `collab.spec.ts` "rooms: …" instead. To check by hand: `curl -s -o /dev/null -w '%{http_code}' https://<app>/ws/canvas/group:x` returns 401.

## M4: Confidence ratings, node colors, weakest-topics sidebar (timebox: 21:30 to 22:00)
**Build:**
- Schema `confidence`.
- Red/yellow/green control on nodes and in the sidebar.
- Derived color and the Weakest topics list with an unrated count.

**Acceptance:**
- One row per member per topic. Changing a rating updates that row.
- The color thresholds match ARCHITECTURE §3.
- Unrated topics are grey and left out of the ranking.

**Branch and checks:** built on `m4-confidence` and checked on **localhost**. The deploy is deferred until after the PR to `main` is merged. `collab.spec.ts` "confidence: …" automates the three steps below, and you ran them by hand on 2026-11-28.

**Two-browser checklist (localhost):**
- [x] A rates topic X red, B rates it green. Both see yellow.
- [x] B changes to red. Both see red, and X rises to the top of Weakest.
- [x] A refreshes. A's rating is still there, and B's rating didn't overwrite A's.

## M5: Sessions (timebox: 22:00 to 23:15)
**Build:** (done 22:40 on `m5-sessions`, built by three parallel subagents against a contract commit; see AGENT_LOG)
- [x] Schemas `sessions`, `questions`, `answers`.
- [x] Actions `createSession`, `startPreTest`, `startStudy`.
- [x] Lobby with `usePresenceRoom('group:<id>')`.
- [x] Test UI, study view (current block + countdown from `blockStartedAt`), host controls, results table. Route `/s/:sessionId` (D31).
- [x] AI models from the SDK catalog by tier; questions on Haiku 5.5 (D30).

**Acceptance:**
- Only the host sees and can use the phase controls. A non-host `put` on the session is refused.
- `aiStatus` drives a shared progress and error state with Retry for the host.
- Block minutes sum to `durationMin`.
- Late joiners and refreshes show the correct phase, block, and remaining time.
- Results show per-topic pre vs post accuracy for the group and for me.

**Two-browser checklist:**
- [x] A starts a session (assessment, 30 min). B sees the lobby and both appear as present.
- [x] A starts the pre-test. Both get questions. Each answers.
- [x] A starts study. Both see the same outline. The weakest topic is first and longest.
- [x] A advances a block. B's view follows. B refreshes mid-block and the remaining time is correct.
- [x] B (not host) has no phase controls.
- [x] Post-test, then results. Pre and post numbers are plausible for both, and "me" differs per browser.
- Checked on live 2026-11-28 ~22:55 by you (all pass). Finding: an answer can't be changed after clicking. That is by design (D33); the UI now says so.

## Stretch 1: update my ratings from my post-test (23:08 to 23:20, on `m6-polish`)
**Build:** `levelFromAccuracy` + `ratingUpdatesFromTest` (`src/lib/confidence.ts`, unit-tested), `setLevel` in `use-group-confidence.ts`, and `UpdateRatingsPanel` on Results (D35).

**Acceptance:**
- Under 50% → red, under 80% → yellow, otherwise green. Unanswered topics and topics deleted for good are skipped.
- Only my own rows change. A topic already at the suggested level is not listed.
- Nothing is written until I click. The list empties once the writes land.

**Two-browser checklist (live):**
- [x] A and B rate topic X green. Run a session to Results, and both answer X's post-test questions wrong.
- [x] A clicks "Update N ratings" and sees "X: Green → Red". X turns yellow (avg 1.0) for both.
- [x] B's ratings are unchanged until B clicks. Then X turns red and moves to the top of Weakest topics.
- Checked on live 2026-11-28 ~23:20 by you (all pass).

## M6: Polish, empty/error states, README writeup (timebox: 23:15 to 23:50)
Start only after M5 is merged, because the polish touches files M5 also changes. Built 22:58–23:05 on `m6-polish` (from `origin/main` after PR #2) by three parallel subagents with separate file ownership.

**Identity pass first (≤15 min, in this order).** Keep the DeepSpace slate theme. The app looks generic because of leftover scaffold text, not because of its colors. No new theme, no custom fonts, and no restyling of `src/components/ui/`.
1. **App name (most important).** Set `APP_NAME` in `src/constants.ts` to `GapMap`. It's currently `gapmap-andrewl`, which shows in the nav, on `/home` and on the landing page. Then check that page titles and SEO (`src/seo.ts`, `Seo.tsx`) say "GapMap". Leave the app id, worker name and `*.app.space` URL unchanged, because those are deployment identity.
2. **Landing page** (`src/pages/index.tsx`): replace "A DeepSpace app with a static front door…" with the SPEC pitch:
   - a one-line headline;
   - the three steps: paste a syllabus → rate your confidence → run a study session;
   - a "Get started" link.

   Keep it static, with no auth call and no socket. `smoke.spec.ts` checks this.
3. **`/home`** (`src/pages/(app)/home.tsx`): remove the "This is a placeholder page…" text. Either redirect to `/groups` or show a short welcome that links there.
4. **Signature color:** a small red/yellow/green mark next to "GapMap" in the nav, and the same three colors in the landing page's steps. Reuse `SWATCH` from `src/components/map/confidence-styles.ts`.

**Then:**
- [x] Identity pass 1–4 (`3dbf266`). `/home` is a welcome with a link to `/groups`, not a redirect, because the specs load `/home` and expect the nav.
- [x] Empty states: no groups, no topics, no assessments, nothing rated, no sessions (most already existed; audit fixed 7 gaps, `c0b0109`).
- [x] Every AI path has an error state. There are no dead spinners. Left: D32 (session stuck `generating` if the worker dies).
- [x] README filled in: features used, cuts, main tradeoff, agent vs. human verification, known gaps. "What I verified/changed" is a draft for you to confirm.
- Final deploy (with your approval) and a last full two-browser run of the core path F1 to F5.
- **Hard stop at 23:50:** whatever is deployed and verified is the submission.
