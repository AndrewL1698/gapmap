# GapMap: Product Spec

Due 2026-11-28, 11:59 PM ET. Scope discipline beats feature count. Terms follow [`GLOSSARY.md`](../GLOSSARY.md).

## Pitch

A study group pastes in its course syllabus. GapMap turns it into a **shared, live concept map** of the course topics plus a list of upcoming assessments. Every member rates their confidence on each topic, and the map colors itself by the group's average, so the group can *see* its gaps. A host then runs a **live study session** aimed at those gaps: a short pre-test, an AI outline weighted toward what people actually got wrong, host-paced study blocks, a post-test, and a before/after results view.

AI only bootstraps the map and the session content. The shared, human-edited map is the product.

## Users

- **Member:** a signed-in student in a group. Edits the map, rates topics, takes tests.
- **Host:** a member who starts a session and drives its phases.
- **Owner:** the member who created the group. (No extra powers in v1 beyond renaming the group.)

## Must-ship flows

### F1: Groups and invites
1. Sign in with the built-in auth (Google/GitHub; `@deepspace.test` accounts for testing).
2. Create a group (name). I land on the group page and see an invite link.
3. A second signed-in user opens the link and becomes a member. After a full page navigation, they see the group.
4. A signed-in non-member sees nothing from the group: no records, canvas, or presence.

### F2: Syllabus to map
1. On a group with **no topics yet**, a member pastes syllabus text and clicks Generate.
2. AI returns 8 to 15 topics (title, one-line summary, optional week), edges (prerequisite/related), and assessments (title, optional date, covered topics).
3. The server writes topic and assessment records. The generating client places one node per topic and one edge per AI edge on the map, using an automatic layout.
4. Members can edit assessment titles, dates, and covered topics by hand.
5. On failure the server retries once. If it fails again, an inline error with a Retry button appears. The user is never left on a spinner.

### F3: Live shared map
- Drag, add, rename, delete, and connect nodes. Every member sees changes live.
- Adding a node creates a topic. Renaming edits the topic. Deleting removes only the node, and the topic goes to the **Unplaced topics** tray (place again or delete for good).
- Per-user undo/redo.
- Peers' viewports are shown so I can see where others are looking.

### F4: Confidence
- I set red/yellow/green on any topic (from the node or the sidebar).
- Node color = group confidence (unrated topics are grey).
- A **Weakest topics** sidebar lists rated topics in ascending order of group confidence, with a count of unrated topics.

### F5: Live study session
1. **Lobby:** shows members present right now. The host picks an assessment and a length (30/60/90 min of study time).
2. **Pre-test:** the host starts it. AI generates 5 to 8 multiple-choice questions for the pre-test and a separate 5 to 8 for the post-test in one call, each tagged with a topic. Everyone answers individually.
3. **Study:** the host ends the pre-test. AI generates the outline from the topics, group confidence, per-topic pre-test accuracy, and the time budget. Blocks are ordered weakest first and sized larger for weaker topics. Block minutes sum to the session length. The host advances blocks and everyone's view follows. A countdown is derived from the block start time, so refreshes and late joiners are correct.
4. **Post-test:** same topics, different questions.
5. **Results:** per-topic pre vs post accuracy for the group and for me.

## Stretch (in order, only after must-ship is deployed and verified)
1. One click: update my confidence ratings from my post-test results.
2. Load the syllabus from a `.txt`/`.md` file (read in the browser, fed to F2).
3. "Explain this topic" grounded in group materials uploaded to the app's managed knowledge base (folder per group).
4. Comments on nodes.

## Deliberately excluded
See [DECISIONS.md](DECISIONS.md#excluded-features): payments, LiveKit audio/video, messaging channels, cron reminders, per-user Google API consent (`requiresOAuth`). Google *sign-in* is already part of the built-in auth.

## Cut list (if behind schedule, cut in this order)
1. Peer viewport indicators on the map
2. Drag-to-connect for new edges (keep AI-generated edges; delete still works)
3. The "for me" column in results (keep the group column)
4. Live countdown display (keep storing `blockStartedAt`; show "Block 2 of 5, 15 min")
5. Post-test (results show pre-test accuracy and the outline only). Last resort.

Never cut: F1 access control, F2 generation with error handling, live node drag/rename, confidence colors.

## Non-goals for v1
- Removing members, deleting groups, transferring ownership
- Host hand-off if the host disconnects (state is in records, so the host can rejoin and continue)
- Merging or regenerating a map that already has topics
- Server-side grading (answer keys are readable by members, see known gaps)
