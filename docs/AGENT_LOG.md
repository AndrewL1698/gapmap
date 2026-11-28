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
