See [AGENTS.md](./AGENTS.md).

## Project context

GapMap: a study-group concept-map app (take-home, due 2026-11-28 23:59 ET). Read these before working:
- `docs/SPEC.md`: flows, must-ship vs stretch, cut list
- `docs/ARCHITECTURE.md`: collections, permissions, canvas, actions, AI schemas, verified-against-docs table
- `docs/PLAN.md`: milestones, acceptance criteria, two-browser checklists
- `docs/DECISIONS.md`: tradeoff log (append new decisions)
- `docs/AGENT_LOG.md`: append an entry after every task
- `GLOSSARY.md`: domain terms; use them in code and UI

### Rules
- Use DeepSpace primitives (auth, records, permissions, canvas, presence, server actions, files, AI helpers) instead of hand-rolled equivalents. If something seems to need custom code, explain why first.
- Never commit, print, or log secrets. `.dev.vars` stays gitignored. Secrets go through `npx deepspace secrets`.
- Allowed without asking: `npx deepspace dev start`, `npx deepspace test run`, type-checks, builds.
- ASK before `npx deepspace deploy`.
- NEVER run `npx deepspace push`, add/replace/remove git remotes, `app undeploy`, or `rollback`.
- Small commits, one per meaningful step, with clear messages.
- Finish a milestone end to end before starting the next.
- Append to `docs/AGENT_LOG.md` after every task.
