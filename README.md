# GapMap

> Skeleton: sections are filled in as milestones land. Planning docs live in [`docs/`](docs/).

## What it is
_TODO (M6)._ A study-group app: paste a syllabus, AI turns it into a shared live concept map plus an assessment schedule, members rate their confidence per topic, and live study sessions target the group's weakest topics with a pre-test, an AI outline, host-paced blocks, a post-test, and before/after results.

## Live URL
_TODO: added after the first approved deploy._

## How to use it
_TODO (M6): sign in → create group → share invite link → paste syllabus → rate topics → run a session._

## DeepSpace features used and why
_TODO (M6)._ Planned: built-in auth, records + `'team'` RBAC (`team_members`), canvas (`useCanvas`), presence rooms, server actions, `createDeepSpaceAI` with owner billing. See [ARCHITECTURE](docs/ARCHITECTURE.md).

## Features deliberately left out and why
_TODO (M6)._ See [DECISIONS: Excluded features](docs/DECISIONS.md#excluded-features).

## Main tradeoff
_TODO (M6)._

## What the agent did
_TODO (M6)._ Running log: [`docs/AGENT_LOG.md`](docs/AGENT_LOG.md).

## What I verified/changed
_TODO (you)._

## Known gaps and what I'd do next
_TODO (M6)._ Seeded from [ARCHITECTURE §8](docs/ARCHITECTURE.md#8-security-notes).

## Running locally
```sh
npm install
npx deepspace auth login
npx deepspace dev start      # vite + miniflare
npx deepspace test run       # smoke + api specs
```
No app secrets are required. If one is ever added, set it with `npx deepspace secrets set NAME=value` (never commit `.dev.vars`).
