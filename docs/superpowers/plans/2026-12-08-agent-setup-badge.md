# Agent setup badge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show a coral floating **!** beside floor agent names when Access has required or incomplete gaps, with hover reasons and click → Access.

**Architecture:** Pure `agentSetupGaps` in `src/shared/` (pack required connections + incomplete Access). Renderer badge on studio label cards / pod chip calls `openAgentAccess`. Tests in `test/agent-setup-gaps.test.cjs`.

**Tech Stack:** TypeScript shared module, React studio UI, existing i18n + Zustand `openAgentAccess`, node:test via `load-ts.cjs`.

## Global Constraints

- Use `??` not `||` for nullish checks (user rule).
- No `module.exports` in Code Engine paths (N/A here).
- User handles all git commits/PRs — do not commit.
- Do not rebuild/restart the running app.
- Follow existing studio coral / `cth-st-blink` patterns from `MailPost`.

## File map

| File | Role |
|---|---|
| `src/shared/agentSetupGaps.ts` | Pure gap detection |
| `test/agent-setup-gaps.test.cjs` | Unit tests |
| `src/renderer/src/components/SetupBadge.tsx` | Coral ! + tooltip |
| `src/renderer/src/scene/studio/StudioStage.tsx` | Wire badge on MemberRow, Hub, PodChip |
| Locale JSON (en + others as repo pattern) | `studio.setupBadge.*` strings |

---

### Task 1: Shared gap detection + tests

**Files:**
- Create: `src/shared/agentSetupGaps.ts`
- Create: `test/agent-setup-gaps.test.cjs`

- [x] Write failing tests for: required email missing; email enabled without mailbox; mailbox needs-attention; required email satisfied → []; optional-only → []; send-only paused; WhatsApp incomplete when flagged.
- [x] Implement `agentSetupGaps` + `packConnectionsFor(agent, businessType, packs)` helper as needed.
- [x] Run `node --test test/agent-setup-gaps.test.cjs` and fix until green.

### Task 2: SetupBadge + i18n

**Files:**
- Create: `src/renderer/src/components/SetupBadge.tsx`
- Modify: locale files under `src/renderer` / `locales` (match existing `studio.*` keys)

- [x] Add strings for aria/tooltip (generic + per gap code).
- [x] Build `SetupBadge` (coral triangle !, blink, button, title from gaps).
- [x] Click calls `onOpen` prop (parent supplies `openAgentAccess`).

### Task 3: Wire floor UI

**Files:**
- Modify: `src/renderer/src/scene/studio/StudioStage.tsx`

- [x] Resolve gaps per agent from config + packs (same pack load path Profile/hire use).
- [x] Show badge on `MemberRow` and Mia hub name row.
- [x] PodChip: mark when any member has gaps; click opens Access for first gapped member when appropriate.
- [x] Manual sanity: typecheck / existing studio still renders.

### Task 4: Verify

- [x] Re-run `test/agent-setup-gaps.test.cjs`.
- [x] Spot-check no lint issues on touched files.
- [x] Note: user verifies on running floor; agent does not rebuild app.
