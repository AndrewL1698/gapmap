# GapMap

**See where your study group is lost.** Paste a syllabus, get a shared live concept map, rate your confidence, and run a study session aimed at the gaps.

**Live:** https://gapmap-andrewl.app.space · [Try it in 10 minutes](#try-it-in-10-minutes) · [Architecture](docs/ARCHITECTURE.md) · [Decisions](docs/DECISIONS.md)

![GapMap landing page](docs/screenshots/landing.png)

<!-- SCREENSHOTS: save these two files, then delete the comment markers around the block below.
     docs/screenshots/map.png      → a group page with the colored map and the Weakest topics sidebar
     docs/screenshots/results.png  → a session's Results screen with the "Update my confidence" panel
| The shared map, colored by group confidence | Results, with "Update my confidence from my post-test" |
|---|---|
| ![Map](docs/screenshots/map.png) | ![Results](docs/screenshots/results.png) |
-->

## What it is
A study group pastes in its course syllabus. GapMap turns it into a **shared, live concept map** of the course topics plus a list of upcoming assessments. Every member rates their confidence on each topic, and the map colors itself by the group's average, so the group can *see* its gaps. A host then runs a **live study session** aimed at those gaps: a short pre-test, an AI outline weighted toward what people actually got wrong, host-paced study blocks, a post-test, and a before/after results view.

AI only bootstraps the map and the session content. The shared, human-edited map is the product. Terms follow [`GLOSSARY.md`](GLOSSARY.md); the full spec is in [`docs/SPEC.md`](docs/SPEC.md).

## Live URL
https://gapmap-andrewl.app.space

## Try it in 10 minutes
GapMap is a group app, so you need **two signed-in browsers**:
- **A:** a normal window.
- **B:** an incognito window or a second browser profile, signed in with a different Google or GitHub account.

AI calls are billed to the app owner, so you don't need any credits.

**1. Make a group (A, then B)**
- A: open the live URL, click **Get started**, then **Go to your groups**. Sign in when asked, and create a group (for example "Calc II").
- A: copy the **invite link** from the group page.
- B: open the invite link and sign in. B lands in the group, and both member lists show A and B.

**2. Generate the map from the sample syllabus (A)**

[`tests/fixtures/syllabus.txt`](tests/fixtures/syllabus.txt) is a sample MATH 1920 (Calculus II) syllabus with weekly topics and dated exams.
- Copy it: on GitHub, open the file, click **Raw** and copy everything. From a clone, run `pbcopy < tests/fixtures/syllabus.txt` (macOS) or open it in any editor.
- On the group page, paste it into the syllabus box and click **Generate**. It takes about 10 seconds.
- Expect about 8 to 15 topics laid out by week, with prerequisite arrows, plus about 5 dated assessments (Quiz 1, Prelim 1, Quiz 2, Prelim 2, Final exam). The AI isn't deterministic, so titles vary a little between runs.
- B sees the topics appear without refreshing.
- Generate only works on a group with **no topics yet**. To try again, create a new group.
- Any syllabus works if it's plain text between 200 and 50,000 characters.

**3. Edit and rate together (both)**
- Drag a node in A: B sees it move during the drag. Rename one in B: A sees the new name.
- Rate a few topics with the red/yellow/green dots. A topic rated red by A and green by B turns **yellow**, and the **Weakest topics** sidebar ranks it.

**4. Run a study session (A hosts, B joins)**
- A: in **Study sessions**, pick an assessment (Quiz 1 is the shortest), choose 30 min and click **Start a session**. B: click **Open** on that session. Both appear in the lobby.
- A: **Start pre-test**. Both answer. Answers lock when you click.
- A: **Start study**. Both see the same outline, weakest topic first. A clicks **Next block** (no need to wait for the timer), then **Start post-test**.
- Both answer the post-test, then A clicks **Show results**.

**5. Let the results update the map (both)**
- Under the Results table, each member sees **Update my confidence from my post-test**, for example "Integration by Parts: Green → Red, 0/2 correct".
- Click **Update N ratings**: under 50% correct becomes red, under 80% yellow, otherwise green. Only your own ratings change.
- Go back to the group page: the map colors now reflect what the group actually got wrong.

Tip: to watch a topic go from green to red, rate all of the assessment's topics green before the session, then answer one topic's post-test questions wrong in both browsers.

## How to use it
1. **Sign in** with the built-in auth (Google or GitHub). `@deepspace.test` accounts were used for testing.
2. **Create a group** on `/groups`. You land on the group page, which shows the invite link.
3. **Share the invite link.** A signed-in person who opens it becomes a member. A non-member sees nothing from the group.
4. **Paste the syllabus and click Generate** (only on a group with no topics yet). AI returns 8 to 15 topics, prerequisite/related edges and assessments, and the map lays itself out. On failure it retries once, then shows an inline error with Retry. Assessment titles, dates and covered topics can be edited by hand.
5. **Edit the map** together: drag, add, rename, delete and connect nodes. Deleting a node sends its topic to the **Unplaced topics** tray (place it again or delete it for good). Undo/redo is per member, and you can see where other members are looking.
6. **Rate topics** red/yellow/green from the node or the sidebar. Node color is the group confidence (unrated topics are grey), and the **Weakest topics** panel ranks rated topics lowest first.
7. **The host runs a study session** for one assessment:
   - **Lobby:** shows members present; the host picks an assessment and 30/60/90 min.
   - **Pre-test:** 5 to 8 multiple-choice questions, answered individually.
   - **Study:** an AI outline of blocks, weakest topic first and longest. The host advances blocks, everyone follows, and a countdown survives refreshes and late joins.
   - **Post-test:** same topics, different questions.
   - **Results:** per-topic pre vs post accuracy for the group and for me. Each member can then click **Update my ratings** to set their own confidence from their post-test (under 50% red, under 80% yellow, otherwise green; D35), so the map shows what the group actually got wrong.

## DeepSpace features used and why
| Feature | Where | Why |
|---|---|---|
| Built-in auth | Every `(protected)` page | Google/GitHub sign-in with no custom auth code. |
| Records with `'team'` RBAC via `team_members` | All group collections (`groups`, `topics`, `assessments`, `confidence`, `sessions`, `questions`, `answers`) | The documented primitive for group isolation, enforced at SQL level in the record room ([D9](docs/DECISIONS.md#d9-group-isolation-with-the-sdk-team-permission-level-and-team_members)). Admin gets the same rules as member, so "visible only to members" holds even for the owner account (D22). |
| Server actions | `createGroup`, `joinGroup`, `generateMap`, `createSession`, `startPreTest`, `startStudy` | Privileged and AI writes: joining needs a valid invite code (D10), and clients can't forge AI output (D4). Refusals are `{success:false}` on HTTP 200, per the SDK contract (D23). |
| `useCanvas` (CanvasRoom) | The group map | Layout only: nodes carry a `topicId`, edges carry their topic ids and kind (D1, D2). Per-peer undo and peer viewports come built in (D1, D27). A drag sends one `moveShape` on drop, so one drag is one undo step (D25). |
| Presence rooms | `group:<id>`: session lobby and live drag previews | Shows who is present, and carries drag positions while a node moves, without filling the undo stack (D25). |
| Gated WebSocket routes | `/ws/canvas/:docId`, `/ws/presence/:scopeId` | By default anyone can read a canvas and presence peers include `userEmail`. Both routes now return 401/403 unless the caller is a group member (D12). |
| `createDeepSpaceAI` + structured output | `src/ai/` (map, questions, outline) | `generateText` + `Output.object`, Zod-validated with one retry (D19). Models come from the SDK catalog by tier: Sonnet 5.5 for the map and outline, Haiku 5.5 for questions (D30). Owner-billed and gated by sign-in and membership so reviewers need no credits (D5). |

Details: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Features deliberately left out and why
| Feature | Why left out |
|---|---|
| Payments | Nothing to charge for; AI is owner-billed (D5). |
| LiveKit audio/video | Groups already meet on Discord/Zoom; it isn't the core loop. |
| Messaging channels | Off the core loop; node comments (stretch) fit the product better. |
| Cron reminders | Outside the core loop; adds an email dependency. |
| Per-user Google API consent (`requiresOAuth`) | Not needed. Google/GitHub **sign-in** is already in the built-in auth. |

Source: [DECISIONS, Excluded features](docs/DECISIONS.md#excluded-features).

Every must-ship flow (F1 to F5) shipped, and nothing on the SPEC cut list was cut: peer viewports, drag-to-connect, the "for me" results column, the live countdown and the post-test are all in. Stretch item 1 shipped (update my ratings from my post-test, D35). The other stretch items were not built.

## Main tradeoff
**Topics live in records; the canvas holds layout only** ([D1](docs/DECISIONS.md#d1-canvas-usecanvas-over-yjs-for-the-map), [D2](docs/DECISIONS.md#d2-topics-live-in-records-the-canvas-holds-layout-only), [D3](docs/DECISIONS.md#d3-confidence-in-its-own-collection-not-shape-props)).
- **Gain:** AI generation, confidence, assessments and sessions all reference stable `topicId`s, and get RBAC and queries, without parsing canvas state. Ratings are their own rows, so one member's rating can't overwrite another's.
- **Cost:** two sources of truth. A node can point at a deleted topic and a topic can have no node, so the map tolerates orphans and the **Unplaced topics** tray makes "no node" a visible state (D13, D26). Undo covers layout only, because renames and *delete for good* are record writes (D27).

A second one: **AI is billed to the app owner** (D5). Reviewers can try it without credits; in exchange the spend has to be bounded by membership gating, the zero-topics rule on `generateMap` plus a generation lock (D18, D24), and at most two AI calls per session.

## What the agent did
Claude Code did the build; the running log is [`docs/AGENT_LOG.md`](docs/AGENT_LOG.md).
- **Planning first:** read the DeepSpace docs and the installed SDK source, ran a grilling round, and wrote the glossary, spec, architecture, plan and decisions before any feature code. Checking against the SDK changed the design early (`team_members` instead of `memberships`, gated presence, actions-only joins; ARCHITECTURE §9).
- **Milestones M1 to M6, in order:** groups and invites, syllabus to map, live canvas editing with gated rooms, confidence, sessions, polish. M2 started with a structured-output spike (worked first try, D19).
- **Parallel subagents for M5 and M6:** for M5 it committed a contract (schemas and typed stubs), then three subagents built the AI modules, the actions and the UI against it, and it reviewed and committed each one. M6 polish (identity pass, empty/error-state audit, this README) ran as three parallel agents that each owned separate files, with one reviewed commit per agent.
- **Checks each milestone:** `tsc --noEmit`, ESLint, build, Vitest unit tests (110 by M5), and Playwright smoke, API and two-browser e2e specs via `npx deepspace test run`.
- **Fixes from findings:** it found from SDK source that every `moveShape` is an undo entry (D25) and that a new member's live queries don't refresh (ARCHITECTURE §9 #14), and redesigned peer viewports after they proved invisible in a hand check.
- It logged every task in `docs/AGENT_LOG.md`, deployed only after approval, and kept a count of owner-billed AI calls.

## What I verified/changed
> Draft from the logs — confirm before submitting.

- **M1 (local):** ran the two-browser checklist: create, invite link, sign-in prompt, join, live member list, refresh, non-member deep link with no group rows, bad invite code. Confirmed by hand that a `/groups` tab left open didn't show the joined group until refreshed (§9 #14).
- **M2 (live):** ran the checklist on the live URL: generate with progress, B sees topics, assessments and nodes without a refresh, live assessment date edit, Generate panel gone for both.
- **M3:** my viewport check found that peers couldn't see each other's view. The agent reproduced it, made the viewport a tinted labelled area with "looking above/below" chips, and at my request made it fade after 3 s idle. I confirmed viewports work. **The M3 checklist boxes in PLAN are still unticked.**
- **M4 (local):** ran the confidence checklist: red + green shows yellow for both, a change re-ranks Weakest, ratings persist across a refresh without overwriting each other.
- **M5 (live, 2026-11-28 ~22:55):** ran the session checklist end to end; all passed. Finding: an answer can't be changed after clicking. I kept that by design (D33) and the test now says "Answers lock when you click, so choose carefully."
- **Stretch 1 (live, 2026-11-28 ~23:20):** ran the two-browser check: both rated a topic green, both answered its post-test questions wrong, A's update turned it yellow without changing B's rating, and B's update turned it red at the top of Weakest topics. Passed.
- **Directed changes:** AI models by catalog tier (D30), M5 built by parallel subagents, the M6 identity pass (name, landing copy, signature colors), stretch 1 and its 50%/80% thresholds, approving each deploy.

## Known gaps and what I'd do next
| Gap | Fix |
|---|---|
| Answer keys are readable by group members (D17). | Server-side grading with a hidden key collection. |
| `create` isn't team-checked, so someone who knows a `groupId` can insert rows into it (D11). | Route those writes through actions, or an SDK-level team check on create. |
| The default user directory exposes names and avatars app-wide (D20). | Narrow what `useUsers()` exposes; nothing in the app needs it, since member lists read `team_members.name`. |
| Undo history is lost on reconnect, and undo covers layout only (D27). | A client-side undo stack that also covers renames and record deletes. |
| The session AI lock has no stale timeout; if the worker dies mid-call the session stays `generating` (D32). | A `generationStartedAt` column with a 3-minute staleness rule, like D24. |
| Test answers lock on click (D33). | Allow changes until the phase moves on, through an action that checks the phase. |
| A new member's live queries don't refresh, so joining needs a full navigation (ARCHITECTURE §9 #14). | An SDK fix (the resubscribe reads `UserId`, the column is `userId`). |
| No host hand-off; the host can rejoin, since state is in records (D8). | Let another member take over as host. |
| No per-group cap on sessions (ARCHITECTURE §7). | A daily session limit per group in `createSession`. |
| After sign-in you land on `/home`, one hop away from `/groups`. | Send signed-in users straight to `/groups`. |

**Next (SPEC stretch list, in order):**
1. Load the syllabus from a `.txt`/`.md` file (read in the browser, fed to Generate).
2. "Explain this topic" grounded in group materials in the app's managed knowledge base (folder per group).
3. Comments on nodes.

## Running locally
```sh
npm install
npx deepspace auth login
npx deepspace dev start      # vite + miniflare
npx deepspace test run       # smoke + api specs
npx vitest run               # unit tests
```
No app secrets are required. If one is ever added, set it with `npx deepspace secrets set NAME=value` (never commit `.dev.vars`).
