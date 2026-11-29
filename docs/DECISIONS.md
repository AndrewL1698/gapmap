# Decisions

Tradeoff log. Each entry gives the decision, the alternatives, and why. New entries are appended. Superseded entries are marked, not deleted.

## D1: Canvas (`useCanvas`) over Yjs for the map
- **Alternatives:** Yjs shared doc; plain records with x/y columns.
- **Why:** topic nodes are independent shapes, so per-shape last-write-wins is fine. Canvas gives per-peer undo and peer viewports built in. Records-with-x/y would mean hand-building undo, viewports, and live drag.

## D2: Topics live in records; the canvas holds layout only
- **Alternatives:** topic title and summary in shape props.
- **Why:** AI generation, confidence, assessments and sessions all reference stable `topicId`s without parsing canvas state, and records get RBAC and queries. Shapes carry only `props.topicId` (nodes) or `{fromTopicId,toTopicId,kind}` (edges).

## D3: Confidence in its own collection, not shape props
- **Alternatives:** a ratings map inside the node's props.
- **Why:** last-write-wins on a shared shape would overwrite other members' ratings. Separate rows with `userBound` + `uniqueOn` give one row per member per topic that only that member can change.

## D4: AI output is written only by server actions
- **Alternatives:** the client calls AI and writes the rows itself.
- **Why:** with `create: false` on `questions`, and `outline` outside the host's `writableFields`, clients can't forge AI output. The action checks membership or host status first.

## D5: AI billed to the app owner, gated by sign-in + membership
- **Alternatives:** caller pays (`authToken`); no gating.
- **Why:** reviewers can try the app without DeepSpace credits. Membership gating, the zero-topics rule on `generateMap`, and the two-calls-per-session limit bound the spend so anonymous traffic can't run up the bill.

## D6: One-shot structured generation that humans then edit, not a chatbot
- **Alternatives:** the scaffold AI chat (`add ai-chat`) as the main surface.
- **Why:** the shared map is the product. AI only bootstraps it, and structured output is testable and validated.

## D7: Outline generated after the pre-test
- **Alternatives:** generate it from self-ratings at session start.
- **Why:** it reflects actual mistakes, not just self-perception. Cost: one extra AI call and a short wait between phases.

## D8: Host-driven sessions; the timer is `blockStartedAt`
- **Alternatives:** self-paced sessions; a ticking server counter.
- **Why:** a real live session. Storing a timestamp keeps refreshes and late joiners correct without a write every second. Cost: the session depends on the host. There's no hand-off in v1, but the host can rejoin because state is in records.

## D9: Group isolation with the SDK `'team'` permission level and `team_members`
- **Alternatives:** a `memberships` collection plus client-side filtering (not a security boundary); a RecordScope per group (needs custom route gating, since roles in a fresh room default to member for everyone).
- **Why:** it's the documented primitive and is enforced at SQL level in the record room. The docs fix the name `team_members` and the columns `teamId`/`userId`/`status`, which supersedes the spec's `memberships`.

## D10: Group creation and joining go through server actions
- **Alternatives:** client `create` on `groups`/`team_members`.
- **Why:** `create` is role-only and not membership-checked, so client-creatable `team_members` would let anyone join any group. `joinGroup` validates the invite code.

## D11: Accept the create-gap for client-written group rows
- **Alternatives:** send every topic, assessment, confidence and answer write through an action.
- **Why:** the SDK doesn't membership-check `create`, so someone who knows a `groupId` could insert rows into that group. The impact is low (spam rows; they can't read anything else), and wrapping every write in an action costs time we don't have. Documented as a known gap. The fix later is actions or an SDK-level team check on create.

## D12: Lock both the canvas and presence WebSocket routes to group members
- **Alternatives:** leave the scaffold defaults.
- **Why:** by default anonymous users can read any canvas as a viewer and any signed-in user can write to one. Presence peers include `userEmail`. One shared `lookupMembership` helper, following the scaffold's own Yjs-route pattern.

## D13: Deleting a node removes the shape only; the topic becomes unplaced
- **Alternatives:** node delete also deletes the topic record.
- **Why:** canvas undo is per peer and can't bring back a deleted record, so cascading deletes would leave orphan shapes after undo. The Unplaced tray makes permanent deletion explicit.

## D14: AI uses local topic keys; the server maps them to recordIds and drops dangling references
- **Alternatives:** refer to topics by title (the original spec); fail the whole response on any bad reference.
- **Why:** titles are fragile (case, punctuation, duplicates). Dropping one bad edge beats failing a good map.

## D15: Pre-test and post-test questions generated in one call
- **Alternatives:** a separate post-test call later.
- **Why:** two AI calls per session instead of three, and no wait before the post-test. Post questions are readable early, but answer keys already are (D17), so there's no new exposure.

## D16: No stored `answers.correct`
- **Alternatives:** the client writes `correct`.
- **Why:** it would be forgeable and redundant. It's computed from `questions.correctIndex`.

## D17: Known gap: answer keys are readable by group members
- **Alternatives:** server-side grading with a hidden key collection.
- **Why:** fine for a study tool among friends. Server-side grading is listed under next steps.

## D18: Map generation only while the group has no topics
- **Alternatives:** append or merge into an existing map.
- **Why:** merge semantics (duplicates, layout, existing ratings) are a time sink. It also caps owner-billed spend.

## D19: Model `claude-sonnet-5-5`, checked through the SDK catalog; `generateText` + `Output.object`
- **Alternatives:** the catalog default `claude-opus-5-5` (slower and pricier for one-shot extraction); `generateObject` (deprecated in `ai@7`); a hardcoded allowlist.
- **Why:** a good speed/quality balance for extraction and quizzes. `getDeepSpaceAIModel` keeps us on the installed catalog. Structured output through the proxy is undocumented, so M2 starts with a spike and has a JSON-prompt fallback.
- **Spike result (M2, 2026-11-28 19:25 ET):** `generateText` + `Output.object` with the **strict** `SyllabusMapSchema` (regex, min/max, nullable) works through the proxy on the first try: two runs on `tests/fixtures/syllabus.txt` took 10.5 s and 8.6 s, each valid on attempt 1 (14 topics, 14 to 15 edges, 5 dated assessments, no dropped edges). `providerOptions.anthropic.effort: 'low'` stays. The JSON-prompt fallback, the loose model schema and `structuredOutputMode: 'jsonTool'` were not needed, so they were not kept. `instructions` is used instead of the deprecated `system`.

## D20: Member display names stored on `team_members`
- **Alternatives:** set `roster: 'read-policy'` on users (names then show as Unknown, because users read is `'own'`); broaden users read (leaks email).
- **Why:** member lists work without touching the users privacy defaults. Known gap: the default `useUsers()` directory still exposes names and avatars app-wide.

## D21: Syllabus file upload reads text in the browser; materials go to managed knowledge
- **Alternatives:** R2 via `useR2Files`.
- **Why:** R2 has no group scope (`self` = uploader only, `app` = world-readable). `.txt`/`.md` read with `File.text()` feeds the paste flow. PDFs are out of scope.

## D22: Admin gets the same rules as member on group collections
- **Alternatives:** `admin: read true` for debugging.
- **Why:** keeps "visible only to group members" literally true, even for the owner account. Debug through actions or logs.

## D23: Action refusals are `{success:false}` on HTTP 200, not 4xx
- **Alternatives:** change `src/server/action-routes.ts` to return 400 when an action fails.
- **Why:** the scaffold route always returns the `ActionResult` body with 200 (`/guides/server-actions#action-return-shape`). Only 401 (no or invalid token) and 404 (unknown action) are HTTP errors. Changing the shared route for one acceptance line isn't worth diverging from the SDK contract. The client helper `src/lib/actions.ts` handles both paths. This supersedes PLAN M1's "4xx for a bad code".

## D24: A generation lock on the group row (`groups.mapGenStartedAt`)
- **Alternatives:** rely on the 0-topics check alone; a separate locks collection; a JobRoom.
- **Why:** the 0-topics check can't stop two members who click Generate within the same ~10 s model call. Both would pass, which means a duplicate map and a double owner-billed call. `generateMap` refuses while the lock is under 3 minutes old, sets it before the AI call, re-checks for 0 topics before writing, and clears it in a `finally`. A lock older than 3 minutes counts as stale, so a crashed call can't block the group for good. Because every member's `groups` row updates live, the same column lets other members see "A member is generating the map…" for free. The check-then-set isn't atomic (there's no compare-and-set in the action tools), but the window is two record-room round trips instead of a whole model call. The owner's `groups` update is narrowed to `writableFields: ['name']` so a client can't touch the lock.

## D25: Drag previews travel over presence; the canvas gets one `moveShape` per drag
- **Alternatives:** `moveShape` on every animation frame (ARCHITECTURE §4 as first written); throttled `moveShape`.
- **Why:** the CanvasRoom pushes an undo entry for **every** `moveShape` (`worker.js` `CANVAS_MOVE` → `pushUndo`), so per-frame moves would make one drag cost about 60 undo presses. While a member drags, `usePresenceRoom('group:<id>')` carries `state.drag = {shapeId,x,y}`; peers draw it over the stored position, and it disappears with the peer if they leave mid-drag. On pointer-up the client sends one `moveShape` and clears `drag`. The presence room had to be gated now anyway, and M5 reuses it.
- **Related SDK fact:** the room broadcasts a move to the *other* peers only, and `useCanvas` doesn't apply it locally, so the mover's own `shapes` never shows its move. `lib/map-drag.ts` keeps a local override per moved node. It is dropped when the stored position leaves the base it was recorded against (a peer moved the node) or on a full `CANVAS_SHAPES` resync (connect, undo/redo of a move), which `isFullResync` detects because the hook replaces every shape object then.

## D26: Deleting a node keeps its edges, hidden (supersedes part of ARCHITECTURE §4)
- **Alternatives:** delete the node's edges along with it (§4 as first written).
- **Why:** one `deleteShape` is one undo step, so undo brings back the node *with* its connections. Edges are already drawn only when both ends are drawn (`renderableMap`), so hidden edges cost nothing, and they come back when the topic is placed again. *Delete for good* removes the edges touching the topic and strips its id from assessments.

## D27: Undo/redo covers map layout only, per connection
- **Alternatives:** a client-side undo stack that also covers renames and record deletes.
- **Why:** the CanvasRoom's per-peer stacks are the documented primitive and already satisfy "undo only reverts my own edits". They cover moving, adding, placing, deleting and connecting. Renames and *Delete for good* are record writes, so undo doesn't touch them (consistent with D13), and the toolbar tooltip says so. The server drops a peer's stack on disconnect, so a refresh or reconnect starts a fresh history. Known gap.

## D28: Clicking my current rating clears it; unrated is never red
- **Alternatives:** no way to un-rate; a separate "clear" button.
- **Why:** a misclick shouldn't stick forever, and the three dots stay the only control. Clearing removes my `confidence` row (`delete: 'own'`). A topic with no rows has no group confidence. It is grey and counted as unrated, never ranked, so "nobody rated it" isn't confused with "everyone is lost" (GLOSSARY).

## D29: Ratings of a topic deleted for good are left in place, and readers skip them
- **Alternatives:** delete every rating when the topic is deleted for good.
- **Why:** `confidence` delete is `'own'`, so a member can't remove other members' rows (and an action for this cleanup isn't worth it). `aggregateConfidence` only counts rows whose topic exists, so leftovers are invisible and harmless.

## D30: AI models come from the SDK catalog by tier; questions run on the fast tier
- **Alternatives:** a hardcoded model id (the M2 `MODEL_ID` constant); Sonnet for every call.
- **Why:** `catalogModel(tier)` (`src/ai/generate.ts`) picks the current, non-legacy Anthropic model with that `recommendation` from `DEEPSPACE_AI_MODELS` and double-checks it with `getDeepSpaceAIModel`. In `deepspace@0.44.2`, `balanced` = Claude Sonnet 5.5 (map, study outline) and `fast` = Claude Haiku 5.5 (session questions). Questions are short and fully specified, and the Zod schema plus `checkQuestions` still reject bad output and retry once. A unit test pins today's mapping, so an SDK upgrade that moves a tier is reviewed rather than silent.
- **Evidence:** M5 e2e run: Haiku wrote 5 valid pre-test questions (12.9 s, first attempt), all correct on a human read (`test-results/m5-pretest-questions.txt`). One sample only.

## D31: Session work lives on its own route, `/s/:sessionId`
- **Alternatives:** a panel inside the group page.
- **Why:** the group page is already map + sidebar; a session is a full-screen, phase-driven view. The group page gets a sessions panel (start a session, open a member's lobby). The session page loads `sessions` unfiltered and finds the row by recordId on the client, because a `where: { recordId }` subscription loads once but never matches live updates (ARCHITECTURE §9 #33). `'team'` RBAC still limits the rows to my groups.

## D32: Session AI lock has no stale timeout (known gap)
- **Alternatives:** a `generationStartedAt` column with a 3-minute staleness rule, like D24.
- **Why:** time. `withAiLock` (`src/actions/sessions.ts`) marks the session `failed` on any refusal or thrown error, so Retry works in every case except the worker itself dying mid-call; then the session stays `generating` and the host must start a new session. A no-topics refusal happens before the lock, so the session stays idle in the lobby with the message shown to the host.

## D33: Test answers lock on click
- **Alternatives:** allow changes until the host moves the phase on (`update: 'own'` on `choiceIndex`), or through an action that checks the phase.
- **Why:** RBAC can't see the session phase, so an editable answer could be changed during study and inflate the pre-test score that drives the outline and results. A phase-checking action was ~20–30 min we didn't have. Found in the M5 live check: a misclick is permanent, so the test now says "Answers lock when you click, so choose carefully." Known gap for the README.

## D34: The client re-checks the map generation lock every 5 s
- **Alternatives:** check the lock only on re-render (M2 behaviour).
- **Why:** a lock left by a crashed `generateMap` call goes stale after 3 minutes on the server (D24), but the syllabus panel stayed in "A member is generating the map…" until a reload. `GroupMap` now ticks `useNow(5000)` only while a lock exists, so the panel frees itself when the server would.

## D35: Stretch 1: each member updates their own ratings from their own post-test
- **Alternatives:** a server action that rewrites every member's rating from the group's accuracy; use the pre-test as well.
- **Why:** confidence rows are `update: 'own'` (D3), so a member's self-rating is never overwritten by someone else. When each member applies their own results, the group mean (and the node color) moves on its own. Only the post-test counts, because it's measured after studying. Thresholds, agreed with you: under 50% correct → red, under 80% → yellow, otherwise green. Each topic gets only one or two questions per test, so the panel previews every change ("Green → Red, 0/2 correct") and applies only on a click. It uses `setLevel` (create or update, never clear), not `rate`, because `rate` clears on the same level (D28).

## Excluded features
| Feature | Why left out |
|---|---|
| Payments | Nothing to charge for; AI is owner-billed (D5). |
| LiveKit audio/video | Groups already meet on Discord/Zoom; it isn't the core loop. |
| Messaging channels | Off the core loop; node comments (stretch) fit the product better. |
| Cron reminders | Outside the core loop; adds an email dependency. |
| Per-user Google API consent (`requiresOAuth`) | Not needed. Google/GitHub **sign-in** is already in the built-in auth. |
