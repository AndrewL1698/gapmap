# GapMap: Architecture

SDK: `deepspace@0.44.2`, AI SDK `ai@7.0.107`, Zod 4. Docs checked 2026-11-28 at docs.deep.space (raw `.md` pages) and against the installed SDK source in `node_modules/deepspace/dist/worker.js`. Terms follow [`GLOSSARY.md`](../GLOSSARY.md).

## 1. Shape of the system

```
Browser (React, (app)/(protected)/ routes)
 ├─ RecordProvider + RecordScope roomId=app:<APP_ID>   ← one record room; group isolation via 'team' RBAC
 ├─ useCanvas('group:<groupId>')                      ← one CanvasRoom per group (layout only)
 ├─ usePresenceRoom('group:<groupId>')                ← who's here (lobby, map)
 └─ fetch /api/actions/<name>                         ← privileged + AI work

Worker (worker.ts, Hono)
 ├─ /ws/:roomId                 RecordRoom (scaffold, unchanged)
 ├─ /ws/canvas/:docId           CanvasRoom  ← GATED: signed in + team_members row for group:<id>
 ├─ /ws/presence/:scopeId       PresenceRoom ← GATED: same check
 └─ /api/actions/:name          server actions (RBAC off; every action checks membership itself)
```

No custom bindings and no app secrets. AI goes through the platform proxy, billed via the platform-provided `APP_OWNER_JWT`.

## 2. Group isolation

All group data lives in the single app record room (`SCOPE_ID`) and is isolated by the SDK's `'team'` permission level:

- `team_members` (the name is fixed by the SDK) holds `teamId`, `userId`, `status`. A row counts when `status` is `'active'` or null.
- Every group-owned collection declares `teamField: 'groupId'` and `read: 'team'`. The record room filters these at SQL level before anything is sent over the WebSocket (`executeTableQuery`, `worker.js:2245`).
- `'team'` passes if the caller is the row's owner, OR a collaborator, OR an active member of `data[teamField]` (`checkPermissionLevel`, `worker.js:642`).
- The SQL list filter is `teamField IN (<caller's active teamIds>) OR _created_by = <caller>`. It uses the row's **creator**, not `ownerField`, so a creator can always read rows they created (found in M1; no new exposure, see D11).
- **`create` is role-only** (`canCreate`, `worker.js:676`). Creating a row is not membership-checked. Hence:
  - `groups` and `team_members` are `create: false` for clients and are written only by the `createGroup` / `joinGroup` actions.
  - AI output (`questions`, session `outline`) is written only by actions.
  - Client-creatable rows (topics, assessments, confidence, answers) can be created with a foreign `groupId` by someone who knows it. This is an accepted known gap (see DECISIONS D11).
- `groupId` is `immutable` everywhere, so a row can't be moved into another group.
- Roles: the built-in `member` (every signed-in user) and `admin` (app owner). `admin` gets the **same** rules as `member` on group collections, so "visible only to group members" holds even for the owner account. `'*'` and `viewer` get nothing.

## 3. Collections

All columns are under `record.data`. `R/C/U/D` = read/create/update/delete for `member` (and `admin`, identical). `'*'`/`viewer`: all `false`.

### `groups`
| column | storage | interpretation | flags |
|---|---|---|---|
| groupId | text | plain | required, immutable (= recordId; teamField) |
| name | text | plain | required |
| inviteCode | text | plain | required, immutable (12-char random, URL-safe) |
| mapGenStartedAt | number | plain | nullable; epoch ms. `generateMap`'s lock (D24), written only by the action |

`teamField: 'groupId'`. R `'team'` · C `false` · U `'own'` (creator = owner) + `writableFields: ['name']` · D `false`.
Owner = `createdBy`. Actions act as the caller, so `createdBy` is the caller (verified in M1, §9 #16).

### `team_members`
| column | storage | interpretation | flags |
|---|---|---|---|
| teamId | text | plain | required, immutable |
| userId | text | plain | required, immutable |
| status | text | select [`active`,`removed`] | default `active` |
| role | text | select [`owner`,`member`] | required |
| name | text | plain | display name copied from the users row at join |

`teamField: 'teamId'`, `ownerField: 'userId'`, `uniqueOn: ['teamId','userId']`. R `'team'` · C `false` · U `false` · D `false`.
No `userBound` on `userId`: only server actions write here, and they set it explicitly (the schema lint stays quiet when every client role has `create: false`).

### `topics`
| column | storage | interpretation | flags |
|---|---|---|---|
| groupId | text | plain | required, immutable |
| title | text | plain | required |
| summary | text | plain | |
| week | number | plain | nullable |

`teamField: 'groupId'`. R `'team'` · C `true` · U `'team'` · D `'team'`.

### `assessments`
| column | storage | interpretation | flags |
|---|---|---|---|
| groupId | text | plain | required, immutable |
| title | text | plain | required |
| date | text | `{kind:'date'}` | nullable, ISO `YYYY-MM-DD` |
| topicIds | text | `{kind:'json'}` | `string[]` of topic recordIds |

`teamField: 'groupId'`. R `'team'` · C `true` · U `'team'` · D `'team'`.

### `confidence`
| column | storage | interpretation | flags |
|---|---|---|---|
| groupId | text | plain | required, immutable |
| topicId | text | plain | required, immutable |
| userId | text | plain | userBound, immutable |
| level | number | plain | required, 0 red, 1 yellow, 2 green |

`teamField: 'groupId'`, `ownerField: 'userId'`, `uniqueOn: ['topicId','userId']`. R `'team'` · C `true` · U `'own'` · D `'own'`.
`userBound` + `uniqueOn` means a client can neither rate as someone else nor create a second rating. A duplicate create comes back as an ack refusal, so the UI calls `put` on the existing row.
Shipped in M4 (`src/lib/confidence.ts`, `src/lib/use-group-confidence.ts`):
- Clicking my current level again removes my row, which clears my rating (D28).
- Readers skip rows whose topic is gone (D29) and any `level` other than 0/1/2, because the schema can't range-check a number.
- Stretch 1 (D35): on Results, `UpdateRatingsPanel` sets **my** rows from **my** post-test accuracy (`levelFromAccuracy`, `ratingUpdatesFromTest` in `src/lib/confidence.ts`) through the hook's `setLevel`, which creates or updates but never clears.

### `sessions`
| column | storage | interpretation | flags |
|---|---|---|---|
| groupId | text | plain | required, immutable |
| hostId | text | plain | required, immutable |
| assessmentId | text | plain | required |
| durationMin | number | plain | 30 / 60 / 90 (study time) |
| phase | text | select [`lobby`,`pretest`,`study`,`posttest`,`results`] | default `lobby` |
| aiStatus | text | select [`idle`,`generating`,`failed`] | default `idle` |
| aiError | text | plain | user-safe message for the inline error |
| outline | text | `{kind:'json'}` | `OutlineBlock[]` (see §6.3) |
| currentBlockIndex | number | plain | default 0 |
| blockStartedAt | number | plain | epoch **ms** (timer derived, never ticked) |

`teamField: 'groupId'`, `ownerField: 'hostId'`. R `'team'` · C `false` · U `'own'` + `writableFields: ['phase','currentBlockIndex','blockStartedAt']` · D `false`.
So only the host can update, and only those fields. The host cannot forge `outline`. Transitions that need AI are actions.

### `questions`
| column | storage | interpretation | flags |
|---|---|---|---|
| groupId | text | plain | required, immutable |
| sessionId | text | plain | required, immutable |
| phase | text | select [`pre`,`post`] | required |
| order | number | plain | display order |
| topicId | text | plain | required |
| prompt | text | plain | required |
| options | text | `{kind:'json'}` | `string[4]` |
| correctIndex | number | plain | 0 to 3 |
| explanation | text | plain | |

`teamField: 'groupId'`. R `'team'` · C `false` · U `false` · D `false`. Written only by `startPreTest`.

### `answers`
| column | storage | interpretation | flags |
|---|---|---|---|
| groupId | text | plain | required, immutable |
| sessionId | text | plain | required, immutable |
| questionId | text | plain | required, immutable |
| userId | text | plain | userBound, immutable |
| choiceIndex | number | plain | required |

`teamField: 'groupId'`, `ownerField: 'userId'`, `uniqueOn: ['questionId','userId']`. R `'team'` · C `true` · U `false` · D `false`.
There is **no stored `correct` column**: correctness is computed from `questions.correctIndex`, so it can't be forged.

### Scaffold collections
`users` stays unchanged (`read: 'own'`). `useUsers()` still gives every signed-in user the public identity (name, avatar) of all app users. That is a known gap; member lists read `team_members.name` instead. `settings` stays unchanged (admin-only, unused).

### Derived values (client-side, never stored)
- Group confidence(topic) = mean of `level` over that topic's confidence rows. Unrated = no rows.
- Color: unrated grey; mean < 0.67 red; < 1.34 yellow; else green.
- Weakest topics = rated topics sorted by mean ascending, ties by fewer raters first.
- Accuracy(topic, phase, user?) = correct answers / answers on that topic's questions in that phase.

## 4. Canvas design

- **Room:** `useCanvas('group:<groupId>')`. One CanvasRoom per group.
- **The canvas holds layout only.** Topic content (title, summary) lives in `topics` records. Color is derived from `confidence`. Neither is copied into shape props, so there is no last-write-wins clobbering of ratings.
- **Shape vocabulary:**
  - `type: 'topic'`: `{ x, y, width: 200, height: 72, props: { topicId } }`
  - `type: 'edge'`: `{ x: 0, y: 0, width: 0, height: 0, props: { fromTopicId, toTopicId, kind: 'prerequisite' | 'related' } }`. Drawn as a line between the two topic nodes' centres, with an arrowhead for prerequisite.
- **Operations:**
  - **Add node:** `topics.createConfirmed({groupId,title:'New topic'})`, then `addShape(topic node)`.
  - **Rename:** `topics.put(topicId,{title})`. Shapes are untouched.
  - **Delete node:** `deleteShape` of the node only. Its edges stay, hidden, and return when the topic is placed again (D26). The topic becomes **unplaced** (it has no topic shape). The **Unplaced topics** tray offers *Place* (addShape at the visible centre) or *Delete for good* (`topics.remove`, plus the edges touching it, plus its id in `assessments.topicIds`).
  - **Connect:** select the source, choose Prerequisite or Related, press Connect, click the target. This creates an edge shape. Self-edges and duplicates (related in either direction, hidden edges included) are rejected client-side (`canConnect`). An edge is selected through a wide invisible hit line and deleted like a node.
  - **Drag (D25):** local drag state overrides the shape's x/y while the pointer is down. Peers see the drag live through presence `state.drag`, published once per animation frame. One `moveShape` is sent on pointer-up, because every `moveShape` is an undo entry. The mover keeps a local override afterwards, because moves are broadcast only to *other* peers and the hook doesn't apply them locally (`lib/map-drag.ts`).
  - **Undo/redo:** `undo()`/`redo()` from the hook, per peer, with toolbar buttons and ⌘Z / ⇧⌘Z / Ctrl+Y. Layout only; the stack is lost on reconnect (D27).
- **Orphan tolerance:** topic shapes whose topic record is gone are not rendered. Edges render only if both ends are rendered. Two shapes for the same topic (a race) render the oldest and show a "clean up duplicates" action.
- **Initial layout after generation:** done by the client that ran `generateMap`, from the action's response. Columns by `week` (unknown week in a final column), rows in AI order, 260×120 px grid, wrapped into bands of 3 week columns so the map fits the page width. Placement waits for `canWrite` and skips topics that already have a node and edges that already exist, so it is idempotent. If the generating tab closes before placing, the topics stay unplaced (M3's tray recovers them). There's no documented server-side way to write canvas shapes (see §9).
- **Viewports:** drawn above the nodes as a tinted, outlined, labelled area (clicks pass through). It fades out after 3 s without movement and reappears when the peer moves. When a peer's view starts outside mine, a chip at that edge says "<name> is looking above/below" and scrolls there on click. The first version (a thin outline behind the nodes) was technically live but invisible in the M3 two-browser check. The map is a scroll container at zoom 1. `setViewport({x:scrollLeft, y:scrollTop, width, height, zoom:1})`, throttled to 100 ms, on connect, scroll and resize. Peers' viewports (filtered to `userId !== me`) are drawn as outlined rectangles labelled with `getUserColor(userId)` plus the member name from `team_members`.
- **`canWrite`:** every edit control is disabled until `canWrite` is true, because mutations silently no-op otherwise.

## 5. Worker routes and server actions

### 5.1 Realtime route lockdown (`src/server/realtime-routes.ts`), done in M3
`groupRoomRoute` sits in front of `/ws/canvas/:docId` and `/ws/presence/:scopeId`:
1. No `token`, or an invalid one → **401**. This also fixes anonymous read-only canvas access.
2. `id` must match `^group:[A-Za-z0-9_-]+$`, otherwise **403**.
3. Look up `team_members` where `{teamId, userId, status:'active'}` with `lookupMembership`, using the action tools (`createActionTools`, exported from `action-routes.ts`). Not found → **403**. The lookup fails → **503** (fail closed; the client reconnects).
4. Forward with `{ role: 'member' }`.

A plain GET reaches the gate before any upgrade, so `api.spec.ts` and `collab.spec.ts` check the statuses with `request.get`.

`lookupMembership(env, groupId, userId)` lives in `src/server/membership.ts` and is shared by actions and routes. The record route `/ws/:roomId` is unchanged; RBAC protects records.

### 5.2 Server actions (`src/actions/`)
Every action starts with `requireMember(tools, groupId, userId)` unless noted. Every action returns `ActionResult`. Inputs are validated with Zod.

| action | input | checks | effect | returns |
|---|---|---|---|---|
| `createGroup` | `{name}` (1 to 80 chars) | signed in | `groups` row (recordId = groupId, random inviteCode) + `team_members` owner row | `{groupId, inviteCode}` |
| `joinGroup` | `{inviteCode}` | signed in; code exists | `team_members` row (idempotent if already a member) | `{groupId}`. The client then does a **full navigation** (see §9 #14) |
| `generateMap` | `{groupId, syllabusText}` (200 to 50,000 chars) | member; group has **0 topics**; no fresh lock (`groups.mapGenStartedAt` < 3 min old, D24) | take lock → AI §6.1 → re-check 0 topics → `topics` + `assessments` rows (rolled back if a write fails) → release lock in `finally` | `{topics:[{topicId,title,week}], edges:[{fromTopicId,toTopicId,kind}]}` for client layout |
| `createSession` | `{groupId, assessmentId, durationMin∈{30,60,90}}` | member; assessment in group | `sessions` row, phase `lobby`, hostId = caller | `{sessionId}` |
| `startPreTest` | `{sessionId}` | caller is host; phase `lobby`; aiStatus ≠ `generating` | aiStatus `generating` → AI §6.2 → `questions` rows (pre + post) → phase `pretest`, aiStatus `idle` | `{ok}` |
| `startStudy` | `{sessionId}` | caller is host; phase `pretest`; aiStatus ≠ `generating` | aggregate answers → AI §6.3 → normalise minutes → `outline`, phase `study`, index 0, `blockStartedAt = Date.now()` | `{ok}` |

On AI failure (after one retry): set `aiStatus: 'failed'`, set `aiError`, leave the phase unchanged, and return `{success:false,error}`. All clients render the inline error. The host sees **Retry**.

**Client-side writes for host transitions** (RBAC: host only, `writableFields`):
- next or previous block: `{currentBlockIndex, blockStartedAt: Date.now()}`
- `study → posttest`
- `posttest → results`

`generateMap` has no `sessions.aiStatus` to drive its UI. The calling client shows the progress and error state, and the action is synchronous. Other members see the lock on the live `groups` row and show "A member is generating the map…".

## 6. AI flows

`src/ai/generate.ts` exports `generateStructured(env, schema, {system, prompt})`:
```ts
const ai = createDeepSpaceAI(env, 'anthropic')           // no authToken → owner pays
const model = catalogModel(tier)                          // from DEEPSPACE_AI_MODELS by tier (D30): balanced = Sonnet 5.5, fast = Haiku 5.5
// generateObject is deprecated in ai@7 → generateText + Output.object
const { output } = await generateText({ model: ai(model.id), output: Output.object({ schema }), instructions, prompt,
  maxOutputTokens: 8000, providerOptions: { anthropic: { effort: 'low' } } })   // `system` is deprecated in ai@7
```
- `schema.safeParse(output)` is always re-run, including the cross-reference checks below. On failure or throw: **one retry**, then return a typed failure.
- The M2 spike showed native structured output works through the proxy with the strict schema, so there is no JSON-prompt fallback (D19).
- Syllabus text is untrusted input. The model gets **no tools**, its output is only ever validated data written into the caller's own group, and the system prompt tells it to treat the syllabus as data.

### 6.1 Syllabus → map (`generateMap`)
```ts
const TopicOut = z.object({
  key: z.string().regex(/^[a-z0-9-]{1,40}$/),          // AI-local id, unique within response
  title: z.string().min(1).max(80),
  summary: z.string().max(200),
  week: z.number().int().min(1).max(30).nullable(),
})
const EdgeOut = z.object({
  from: z.string(), to: z.string(),                    // topic keys
  kind: z.enum(['prerequisite', 'related']),           // prerequisite: from must come before to
})
const AssessmentOut = z.object({
  title: z.string().min(1).max(80),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),   // only if stated in syllabus
  topicKeys: z.array(z.string()).max(15),
})
export const SyllabusMapSchema = z.object({
  topics: z.array(TopicOut).min(8).max(15),
  edges: z.array(EdgeOut).max(40),
  assessments: z.array(AssessmentOut).max(20),
})
```
Post-validation:
- Duplicate topic keys → fail and retry.
- Edges or topicKeys pointing at unknown keys, plus self-edges and duplicate edges → **drop silently**.
- Keys map to topic recordIds server-side. Keys are never stored.

### 6.2 Session questions (`startPreTest`): one call, pre and post
Input: the assessment's topics (`topicId`, title, summary).
```ts
const QuestionOut = z.object({
  topicId: z.string(),                                  // must be one of the input topicIds
  prompt: z.string().min(1).max(500),
  options: z.array(z.string().min(1).max(200)).length(4),
  correctIndex: z.number().int().min(0).max(3),
  explanation: z.string().max(400),
})
export const SessionQuestionsSchema = z.object({
  pre: z.array(QuestionOut).min(5).max(8),
  post: z.array(QuestionOut).min(5).max(8),
})
```
Post-validation:
- Questions with an unknown `topicId` are dropped. If either set falls below 5 → fail and retry.
- The prompt requires post questions to differ from pre questions and to cover the same topics.
- The server shuffles options and fixes up `correctIndex` so the answer position isn't biased.

### 6.3 Study outline (`startStudy`)
Input, per topic: title, group confidence mean (or null), raters count, pre-test accuracy and answer count. Also `durationMin`.
```ts
const OutlineBlock = z.object({
  topicId: z.string(),                                  // must be one of the input topicIds
  goal: z.string().min(1).max(200),
  activity: z.string().min(1).max(400),
  minutes: z.number().int().min(3).max(60),
})
export const OutlineSchema = z.object({ blocks: z.array(OutlineBlock).min(1).max(12) })
```
Post-validation:
- Drop blocks with an unknown `topicId`.
- **Normalise minutes server-side** so the total equals `durationMin`: scale proportionally, round, and put the remainder on block 0.
- The order the model returns is kept. The prompt asks for weakest first and longest.

## 7. Billing decision
The owner pays: `createDeepSpaceAI` is called without an `authToken`, so it falls back to `APP_OWNER_JWT`. This lets reviewers try the app without credits. Exposure is bounded because:
- every AI action requires sign-in and membership;
- `generateMap` runs only on a group with no topics;
- each session makes at most two AI calls, plus retries;
- `aiStatus` blocks double-clicks.

No payments (see DECISIONS, Excluded features). Known gap: no per-group daily cap on sessions.

## 8. Security notes
- **Secrets:** the app declares none. `.dev.vars` is gitignored (verified). Never print `.dev.vars`, `APP_OWNER_JWT`, or `callerJwt`. Any future secret goes through `npx deepspace secrets set`.
- **Trust boundary:** the record room's RBAC protects records. The worker protects canvas, presence and actions. Actions run RBAC-off, so every one re-checks membership or host status from loaded records, never from client-supplied ids alone.
- **Joining** only happens through `joinGroup` with a valid invite code. `team_members` is not client-creatable.
- **Presence peers include `userEmail`**, which is why the presence route is gated to members.
- **Known gaps** (written up in the README):
  - answer keys are readable by members;
  - rows can be created with a foreign `groupId` (create isn't team-checked);
  - the user directory exposes names and avatars app-wide;
  - no host hand-off;
  - no rate cap on sessions.
- **Scaffold agent tools** (`src/ai/tools.ts`, HTTP/MCP) run as the calling user, so `'team'` RBAC still applies. They carry the same create gap.

## 9. Verified against docs

| # | Assumption | Docs / source checked | Status |
|---|---|---|---|
| 1 | Records can be scoped to a group with permissions | `/concepts/permissions` (`'team'`, `teamField`); `worker.js:642,2245,3283` | **VERIFIED** (via `team_members`) |
| 2 | Membership collection can be named `memberships` with `groupId` | `/concepts/permissions`: must be `team_members` with `teamId`, `userId`, `status` | **CONTRADICTED**: renamed to `team_members` |
| 3 | Permissions stop non-members from adding rows to a group | `/sdk-reference/worker/schemas` (`create: boolean`); `canCreate` `worker.js:676` | **CONTRADICTED**: create is role-only. Membership/AI rows go through actions; the rest is a known gap |
| 4 | One RecordScope (`app:<id>`) is enough; per-group scopes not needed | `/concepts/data-model#scopes`, `/sdk-reference/client/records` | **VERIFIED** (per-group scopes would need their own route gating) |
| 5 | Scaffold canvas route gives every connection `member` | `src/server/realtime-routes.ts`; `/guides/canvas`; `CanvasRoom` `worker.js:3914` | **VERIFIED with nuance**: signed in → `resolveAppRole` (member); anonymous → viewer, which can still **read** shapes |
| 6 | `wsRoute` can be locked down per room id | `realtime-routes.ts` (Yjs route precedent), `/sdk-reference/worker/rooms` | **VERIFIED** |
| 7 | `moveShape`/`resizeShape`/`updateShape` broadcast only to others | `/guides/canvas` | **VERIFIED** |
| 8 | Shape mutations silently no-op when `canWrite` is false | `/guides/canvas`, `/sdk-reference/client/realtime` | **VERIFIED** |
| 9 | Per-peer undo/redo and viewports | `/guides/canvas` | **VERIFIED** |
| 10 | `viewports` excludes self | `/guides/canvas` says excluded; `/sdk-reference/client/realtime` says "including self" | **VERIFIED from source** (M3): live updates exclude the sender, but full `CANVAS_SHAPES` syncs (an undo/redo of a move) send all viewports, own included. Filtered by `userId` |
| 11 | Server can write canvas shapes (AI layout) | `/guides/canvas`, `/sdk-reference/worker/rooms` (no server API documented) | **UNKNOWN**: the client places shapes |
| 12 | Presence via `usePresenceRoom(scopeId)` | `/guides/presence-and-cursors` | **VERIFIED**. Peers include `userEmail`, so the route is gated |
| 13 | Presence route is safe by default | `realtime-routes.ts` (no gate) | **CONTRADICTED**: any signed-in or anonymous connection can join. Gated |
| 14 | A new member's live queries refresh after joining | `notifyTeamMembershipChange` reads `record.data.UserId` (`worker.js:1396`), but `rowToData` keys data by column name, `userId` (`worker.js:523`) | **CONTRADICTED** (M1, from source): the resubscribe never fires, and existing rows of the joined group are never re-broadcast. Confirmed by hand 2026-11-28: a `/groups` tab left open did not show the joined group until refreshed. The full navigation after join is required |
| 15 | Server actions validate the JWT and bypass RBAC; `tools.create(coll, data, recordId)` | `/guides/server-actions`, `src/server/action-routes.ts` | **VERIFIED** |
| 16 | `createdBy` on action-written rows = caller | `action-routes.ts` sends `X-User-Id: userId`; `putRecord` inserts `_created_by = userId` (`worker.js:~1660`) | **VERIFIED** (M1, from source) |
| 17 | `createDeepSpaceAI` without `authToken` bills the owner | `/sdk-reference/worker/ai` | **VERIFIED** |
| 18 | Structured output with Zod | `/sdk-reference/worker/ai` (silent); `ai@7` types: `generateObject` deprecated → `generateText` + `Output.object` | **VERIFIED** (M2 spike): strict Zod schema (regex, min/max) accepted through the proxy; valid on the first attempt in 2 of 2 runs (D19) |
| 19 | Model catalog helpers exist | `/guides/ai-chat#agent-capable-models`; `worker.d.ts:2599` (`getDeepSpaceAIModel`, `listDeepSpaceAgentModels`, `resolveDeepSpaceAgentModel`) | **VERIFIED** |
| 20 | Long synchronous AI call inside an action is fine | `/guides/server-actions` (actions don't stream); no timeout documented | **VERIFIED for ~10 s** (M2 spike, local dev): a syllabus-to-map call took 8.6 to 10.5 s inside an action with no timeout. Not measured on deployed Workers yet. Fallback still `/guides/background-jobs` (JobRoom) |
| 21 | `uniqueOn` + `userBound` enforce one rating per user per topic | `/concepts/permissions#uniqueon` | **VERIFIED** |
| 22 | `writableFields` limits host updates to timer/phase fields | `/sdk-reference/worker/schemas#rolepermissions` | **VERIFIED** |
| 23 | Files can be shared privately within a group | `/sdk-reference/client/files#scopes` (`self` = uploader only, `app` = world-readable) | **CONTRADICTED**: no group scope. Syllabus files are read in the browser; materials go to the knowledge base |
| 24 | `knowledge(env)` can be scoped per group | `/bindings/knowledge` (one KB per app; `folder` / `scoped`) | **VERIFIED** (folder `group:<id>`; needs `[[ai_search]]` in wrangler.toml) |
| 25 | Built-in auth suffices; Google OAuth is a separate feature | `/guides/authentication` (Google/GitHub sign-in built in; email/password only for `@deepspace.test`); `/guides/google-oauth` = per-user API consent | **VERIFIED with nuance**: Google *sign-in* is built in. The exclusion is per-user Google API consent |
| 26 | Multi-user testing | `/guides/testing` (`users(N)` fixture, `test accounts create`) | **VERIFIED**. No test accounts exist yet on this machine |
| 27 | Secrets via `npx deepspace secrets`; `.dev.vars` is a cache | `/guides/secrets`; `.gitignore` | **VERIFIED**. The app needs no custom secrets |
| 28 | Agent tools surface respects caller RBAC | `src/ai/tools.ts` header comment | **VERIFIED** (by scaffold comment only) |
| 29 | Every `moveShape` is its own undo entry | `worker.js` CanvasRoom `CANVAS_MOVE` → `pushUndo` | **VERIFIED from source** (M3). Hence D25 |
| 30 | The mover's own `shapes` reflects its `moveShape` | `index.js` `useCanvas` (no local apply); room broadcasts with the sender excluded | **CONTRADICTED** (M3): the mover keeps a local override (`lib/map-drag.ts`) |
| 31 | Canvas undo stacks survive a reconnect | `worker.js` CanvasRoom `onDisconnect` deletes the user's stacks | **CONTRADICTED**: a refresh starts a fresh history (D27) |
| 32 | `userBound` stamps the caller and keeps it on update; `uniqueOn` refuses a second row | `worker.js` `putRecord` (~1543: create sets `userBound` columns to the caller; ~1553: update keeps the stored value; ~1635: `Duplicate: …` refusal) | **VERIFIED from source** (M4). The e2e test shows two members' ratings stay separate across a refresh; forged-id and duplicate creates aren't exercised from the browser |
| 33 | `useQuery(..., { where: { recordId } })` stays live | `worker.js` ~2282 (initial query supports `_row_id`); ~2345 `recordMatchesSubscription` compares `record.data[field]`, and `recordId` isn't in `data` | **CONTRADICTED from source** (M5): it loads once and misses updates, so the session page queries unfiltered and finds the row client-side (D31) |
