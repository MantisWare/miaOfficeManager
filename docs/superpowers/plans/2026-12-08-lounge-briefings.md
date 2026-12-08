# Lounge area & Lounge briefings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Idle agents move into an expanded water-cooler lounge, run capped schedule-driven research micro-jobs (via Research when the web is needed), and store insights in a hive-level Lounge briefings panel the owner opens from the floor.

**Architecture:** Pure shared modules own cadence eligibility and briefing parse/index logic. Main process owns `hive/lounge/` storage, tidy, and a single-concurrency lounge dispatcher that sends constrained inbox jobs (non-Research agents ask Research for public scans). Renderer expands cooler decor into a lounge zone, assigns seats after idle dwell, and opens a new `rightColumn: 'lounge'` overview.

**Tech Stack:** Electron main + React/Zustand renderer, existing isometric studio SVG art, `node:test` + `test/load-ts.cjs`, hive file helpers, schedule/send plumbing, Research trust layer.

**Spec:** `docs/superpowers/specs/2026-12-08-lounge-briefings-design.md`

## Global Constraints

- Lounge research setting: `off` | `rare` | `occasional` | `steady`; default `occasional`.
- Office-wide concurrent lounge jobs: **1**.
- Only Research may use the internet; other agents ask Research for public scans; if Research is off, skip the lounge job (presence still works).
- Lounge briefings never write into company knowledge or another agent’s private memory.
- Lounge jobs never create Needs you cards or board cards.
- Reuse isometric studio art — no new 3D engine.
- Tests live in `test/*.test.cjs` and run via `pnpm test` / `node --test test/<file>.test.cjs`.
- **Git:** the user handles all commits; agents do not `git add` / `git commit` / push. End each task with “Ready for user commit” instead of committing.

---

## File map

| File | Responsibility |
|---|---|
| `src/shared/lounge.ts` | Cadence presets, eligibility, seat-count constants, config type |
| `src/shared/loungeBriefings.ts` | Briefing record parse/render/index, inbox parse, search helpers (pure) |
| `src/main/loungeStore.ts` | Ensure `hive/lounge/`, append inbox, tidy into index, delete/prune |
| `src/main/loungeJobs.ts` | Dispatcher: due agents, concurrency, build prompt, send via hive |
| `src/main/config.ts` | Persist `loungeResearch` on `HarnessConfig` |
| `src/main/index.ts` | Wire timer/tick, IPC for list/delete/prune/settings |
| `src/main/hive.ts` | Inject lounge-search CLI hint into agent prompts (read-only) |
| `src/renderer/src/scene/studio/loungeLayout.ts` | Seat positions around cooler (pure) |
| `src/renderer/src/scene/studio/StudioArt.tsx` | Draw lounge seats/table near cooler |
| `src/renderer/src/scene/studio/StudioStage.tsx` | Presence, hit target, think cue, click → `openLounge` |
| `src/renderer/src/store/store.ts` | `RightColumn` + `openLounge` |
| `src/renderer/src/shell/rightColumn.ts` | Pill/esc rules aware of `lounge` |
| `src/renderer/src/components/LoungePanel.tsx` | Right-column overview UI |
| `src/renderer/src/App.tsx` | Render lounge panel when `rightColumn === 'lounge'` |
| `src/renderer/src/components/SettingsModal.tsx` | Cadence control under Research & privacy |
| `src/preload/index.ts` + IPC | Renderer APIs for lounge briefings |
| Locale strings | Lounge / settings copy |
| `test/lounge-*.test.cjs` | Focused tests per task |

---

### Task 1: Shared cadence & eligibility (`lounge.ts`)

**Files:**
- Create: `src/shared/lounge.ts`
- Test: `test/lounge-cadence.test.cjs`

**Interfaces:**
- Produces:
  - `export type LoungeResearch = 'off' | 'rare' | 'occasional' | 'steady'`
  - `export const LOUNGE_RESEARCH_DEFAULT: LoungeResearch = 'occasional'`
  - `export const LOUNGE_SEAT_COUNT = 4`
  - `export const LOUNGE_IDLE_DWELL_MS = 45_000`
  - `export const LOUNGE_MAX_CONCURRENT = 1`
  - `export function loungeCadence(preset: LoungeResearch): { maxPerDay: number; minGapMs: number } | null`
  - `export function loungeJobEligible(input: { preset: LoungeResearch; officeOpen: boolean; agentIdle: boolean; researchOn: boolean; passesToday: number; lastPassAt: number | null; now: number; concurrentRunning: number }): { ok: true } | { ok: false; reason: string }`

- [ ] **Step 1: Write the failing test**

```javascript
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');
const L = loadTs('src/shared/lounge.ts');

test('default and cadence tables', () => {
  assert.equal(L.LOUNGE_RESEARCH_DEFAULT, 'occasional');
  assert.equal(L.loungeCadence('off'), null);
  assert.deepEqual(L.loungeCadence('rare'), { maxPerDay: 1, minGapMs: 6 * 3600_000 });
  assert.deepEqual(L.loungeCadence('occasional'), { maxPerDay: 3, minGapMs: 2 * 3600_000 });
  assert.deepEqual(L.loungeCadence('steady'), { maxPerDay: 6, minGapMs: 45 * 60_000 });
});

test('eligibility gates', () => {
  const base = {
    preset: 'occasional', officeOpen: true, agentIdle: true, researchOn: true,
    passesToday: 0, lastPassAt: null, now: 1_000_000, concurrentRunning: 0
  };
  assert.equal(L.loungeJobEligible(base).ok, true);
  assert.equal(L.loungeJobEligible({ ...base, preset: 'off' }).ok, false);
  assert.equal(L.loungeJobEligible({ ...base, officeOpen: false }).ok, false);
  assert.equal(L.loungeJobEligible({ ...base, agentIdle: false }).ok, false);
  assert.equal(L.loungeJobEligible({ ...base, researchOn: false }).ok, false);
  assert.equal(L.loungeJobEligible({ ...base, passesToday: 3 }).ok, false);
  assert.equal(L.loungeJobEligible({ ...base, lastPassAt: 1_000_000 - 60_000 }).ok, false);
  assert.equal(L.loungeJobEligible({ ...base, concurrentRunning: 1 }).ok, false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/lounge-cadence.test.cjs`  
Expected: FAIL (module missing)

- [ ] **Step 3: Implement `src/shared/lounge.ts`**

```typescript
export type LoungeResearch = 'off' | 'rare' | 'occasional' | 'steady';
export const LOUNGE_RESEARCH_DEFAULT: LoungeResearch = 'occasional';
export const LOUNGE_SEAT_COUNT = 4;
export const LOUNGE_IDLE_DWELL_MS = 45_000;
export const LOUNGE_MAX_CONCURRENT = 1;

export function loungeCadence(preset: LoungeResearch): { maxPerDay: number; minGapMs: number } | null {
  switch (preset) {
    case 'off': return null;
    case 'rare': return { maxPerDay: 1, minGapMs: 6 * 3_600_000 };
    case 'occasional': return { maxPerDay: 3, minGapMs: 2 * 3_600_000 };
    case 'steady': return { maxPerDay: 6, minGapMs: 45 * 60_000 };
    default: {
      const _exhaustive: never = preset;
      return _exhaustive;
    }
  }
}

export function loungeJobEligible(input: {
  preset: LoungeResearch;
  officeOpen: boolean;
  agentIdle: boolean;
  researchOn: boolean;
  passesToday: number;
  lastPassAt: number | null;
  now: number;
  concurrentRunning: number;
}): { ok: true } | { ok: false; reason: string } {
  const cadence = loungeCadence(input.preset);
  if (!cadence) return { ok: false, reason: 'off' };
  if (!input.officeOpen) return { ok: false, reason: 'office-closed' };
  if (!input.agentIdle) return { ok: false, reason: 'not-idle' };
  if (!input.researchOn) return { ok: false, reason: 'research-off' };
  if (input.concurrentRunning >= LOUNGE_MAX_CONCURRENT) return { ok: false, reason: 'busy' };
  if (input.passesToday >= cadence.maxPerDay) return { ok: false, reason: 'daily-cap' };
  if (input.lastPassAt != null && input.now - input.lastPassAt < cadence.minGapMs) {
    return { ok: false, reason: 'gap' };
  }
  return { ok: true };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test test/lounge-cadence.test.cjs`  
Expected: PASS

- [ ] **Step 5: Ready for user commit** — `feat(lounge): shared cadence and eligibility`

---

### Task 2: Briefing index pure module (`loungeBriefings.ts`)

**Files:**
- Create: `src/shared/loungeBriefings.ts`
- Test: `test/lounge-briefings.test.cjs`

**Interfaces:**
- Produces:
  - `export interface LoungeBriefing { id: string; agentId: string; role: string; department: string; createdAt: string; topic: string; bullets: string[]; sources: { title: string; url?: string; checkedAt?: string }[] }`
  - `export const LOUNGE_INDEX_MARKER = '<!-- lounge briefings v1 -->'`
  - `export function parseLoungeIndex(text: string): LoungeBriefing[]`
  - `export function renderLoungeIndex(items: LoungeBriefing[]): string`
  - `export function parseLoungeInbox(text: string): Array<{ agentId: string; role: string; department: string; topic: string; bullets: string[]; sources: { title: string; url?: string; checkedAt?: string }[] }>`
  - `export function searchLoungeBriefings(items: LoungeBriefing[], query: string): LoungeBriefing[]`
  - `export function pruneLoungeBriefings(items: LoungeBriefing[], olderThanMs: number, now: number): LoungeBriefing[]`
  - `export function nextLoungeId(items: LoungeBriefing[]): string` // `l1`, `l2`, …

Inbox format (one note block):

```text
---
agent: oscar
role: Finance
department: finance
topic: Rates watch
- Bullet one
- Bullet two
source: Fed summary | https://example.com | 2026-12-08
---
```

- [ ] **Step 1: Write failing tests** covering parse round-trip, search by topic/bullet text, prune by age, `nextLoungeId`.

- [ ] **Step 2: Run — expect FAIL**

- [ ] **Step 3: Implement pure parse/render/search/prune** (no fs). Keep bullets ≤5 when parsing (drop extras). Ignore malformed blocks.

- [ ] **Step 4: Run — expect PASS**

- [ ] **Step 5: Ready for user commit** — `feat(lounge): briefing index parse/render`

---

### Task 3: Main lounge store (`loungeStore.ts`)

**Files:**
- Create: `src/main/loungeStore.ts`
- Modify: use `src/main/hiveFile.ts` helpers (`readHiveText`, `writeHiveFile`, `appendHiveFile`, `emptyHiveFile`)
- Test: `test/lounge-store.test.cjs` (temp dir under `os.tmpdir()`)

**Interfaces:**
- Produces:
  - `export class LoungeStore { constructor(getHiveRoot: () => string | null)`
  - `ensure(): void`
  - `list(): LoungeBriefing[]`
  - `appendInbox(block: string): void`
  - `tidyInbox(): { added: number }` — deterministic tidy: parse inbox blocks → assign ids → append to index → clear inbox (no Haiku; lounge notes are already structured)
  - `delete(id: string): boolean`
  - `prune(olderThanDays: number, now?: number): number`
  - Paths: `<hive>/lounge/index.md`, `<hive>/lounge/inbox.md`

**Consumes:** `parseLoungeIndex`, `renderLoungeIndex`, `parseLoungeInbox`, `nextLoungeId`, `pruneLoungeBriefings` from Task 2.

- [ ] **Step 1: Write failing tests** — ensure creates folder/files; append+tidy adds briefing; delete removes; prune drops old.

- [ ] **Step 2: Run — expect FAIL**

- [ ] **Step 3: Implement `LoungeStore`** with lazy `ensure()`, atomic index writes, inbox restore-on-failure pattern mirrored lightly from `memoryTidy` (move inbox aside, tidy, drop held; on throw, append aside back).

- [ ] **Step 4: Run — expect PASS**

- [ ] **Step 5: Ready for user commit** — `feat(lounge): hive lounge store`

---

### Task 4: Settings — `loungeResearch` config + UI

**Files:**
- Modify: `src/main/config.ts` — add `loungeResearch?: LoungeResearch` on `HarnessConfig`; default when reading via helper `loungeResearchOf(cfg) => cfg.loungeResearch ?? LOUNGE_RESEARCH_DEFAULT`
- Modify: Settings IPC path already used by SettingsModal (same save as other office settings)
- Modify: `src/renderer/src/components/SettingsModal.tsx` — under **Research & privacy**, add Lounge research select: Off / Rare / Occasional / Steady
- Modify: locale files used by Settings (match existing `settings.*` keys pattern)
- Test: `test/lounge-settings.test.cjs` — assert config type/default helper + SettingsModal source contains the control and keys

- [ ] **Step 1: Write failing tests** for `loungeResearchOf` defaulting and Settings UI source pins.

- [ ] **Step 2: Implement config field + Settings select bound to save/load.**

- [ ] **Step 3: Run tests + `pnpm typecheck:node` / `pnpm typecheck:web` as needed.

- [ ] **Step 4: Ready for user commit** — `feat(lounge): configurable research cadence`

---

### Task 5: Lounge job dispatcher

**Files:**
- Create: `src/main/loungeJobs.ts`
- Modify: `src/main/index.ts` — start a timer (e.g. every 60s) calling `tickLoungeJobs(...)` when hive enabled; track `passesByAgentDay` + `lastPassAt` in a small JSON under `hive/lounge/state.json` (app-owned)
- Test: `test/lounge-jobs.test.cjs` — pure selection + prompt builder with mocks

**Interfaces:**
- Produces:
  - `export function pickLoungeJob(agents: Array<{ id: string; status: string; role: string; department: string }>, ctx: { preset; officeOpen; researchOn; now; state; concurrentRunning }): { agentId: string } | null`
  - `export function loungeJobBody(input: { agentName: string; role: string; researchName: string; inboxPath: string }): string`
  - `export class LoungeJobs { tick(): void; preempt(agentId: string): void; running(): string | null }`

**Job body rules (encode in `loungeJobBody`):**
1. You are on a lounge pass — not regular work.
2. Ask Research (by name) for a short **public** scan in your role’s domain (3–5 headlines/signals with links). Do not send Needs you / board updates.
3. Write one inbox block to the lounge inbox path in the Task 2 format (≤5 bullets + sources) and stop.
4. If Research does not answer usefully, write nothing.

**Wire:**
- `tick` uses `loungeJobEligible` per candidate; pick one idle agent (stable order: longest idle / lowest passes today).
- Send via existing `hive.send({ to, act: 'inform', subject: 'Lounge briefing', body }, 'scheduler')` (or `'app'` if scheduler is wrong semantically — prefer a dedicated sender `'app'` only if already used for system jobs; otherwise `'scheduler'` is fine and documented).
- Set concurrentRunning while in flight; clear on agent leaving idle / preempt / timeout (10 minutes).
- Call `LoungeStore.tidyInbox()` periodically (same tick is fine).

- [ ] **Step 1: Write failing tests** for pick/eligible integration and prompt containing Research ask + inbox path + no Needs you.

- [ ] **Step 2: Implement module + wire timer in `index.ts` bootstrap/shutdown.**

- [ ] **Step 3: Run tests.**

- [ ] **Step 4: Ready for user commit** — `feat(lounge): schedule-driven lounge jobs`

---

### Task 6: Agent read access to Lounge briefings

**Files:**
- Create: `scripts/lounge-cli.cjs` (or mirror company-knowledge CLI location if one exists — search repo for knowledge CLI path and colocate)
- Modify: `src/main/hive.ts` injected prompt — after company knowledge line, add LOUNGE BRIEFINGS search/list/get instructions pointing at the CLI; remind: search during real work; append only via lounge jobs
- Test: `test/lounge-cli.test.cjs` — CLI search/list/get against a temp index file; hive prompt source pin

- [ ] **Step 1: Locate existing knowledge CLI pattern; mirror for lounge with `search` / `list` / `get <id>`.**

- [ ] **Step 2: Tests for CLI + prompt injection string.**

- [ ] **Step 3: Implement + wire.**

- [ ] **Step 4: Ready for user commit** — `feat(lounge): agent search CLI`

---

### Task 7: Floor lounge layout & art

**Files:**
- Create: `src/renderer/src/scene/studio/loungeLayout.ts`
- Modify: `src/renderer/src/scene/studio/StudioArt.tsx` — extend `DECOR` / add `LoungeFurniture` drawn near cooler grid point; export lounge anchor
- Modify: `test/floor-character.test.cjs` or add `test/lounge-floor.test.cjs` — cooler still present; lounge seats exported; seat count matches `LOUNGE_SEAT_COUNT`

**Interfaces:**
- Produces:
  - `export function loungeSeats(coolerAt: Pt): Pt[]` — 4 seats around cooler
  - `export function loungeHitRect(coolerAt: Pt): { x: number; y: number; w: number; h: number }` in stage/grid terms consistent with StudioStage click math

- [ ] **Step 1: Write failing layout tests** (seat count, seats not overlapping cooler cell center exactly, hit rect contains cooler).

- [ ] **Step 2: Implement layout + draw sofa/table cues with existing `Box` / ellipse helpers in StudioArt style.**

- [ ] **Step 3: Run floor/lounge tests.**

- [ ] **Step 4: Ready for user commit** — `feat(lounge): floor lounge zone art`

---

### Task 8: Presence — idle agents sit in the lounge

**Files:**
- Modify: `src/renderer/src/scene/studio/StudioStage.tsx` (and/or small helper `loungePresence.ts`)
- Test: `test/lounge-presence.test.cjs` — pure helper tests

**Interfaces:**
- Produces:
  - `export function assignLoungeSeats(input: { idleIds: string[]; seatCount: number; now: number; idleSince: Record<string, number>; dwellMs: number; closingIds: Set<string> }): { seated: Array<{ id: string; seatIndex: number }>; overflow: string[] }`
  - Agents become eligible only when `now - idleSince[id] >= dwellMs` and not in `closingIds`.
  - Stable assignment: sort eligible by idleSince ascending; first N take seats 0..N-1.

**Wire in StudioStage:**
- Track `idleSince` when status becomes idle; clear on non-idle.
- Render seated agents’ avatars/props at lounge seat positions instead of desk.
- Prefer loungers in idle quote/banter speaker picks when available (light touch in existing `quietPeople` path).
- While a lounge job is running for an agent (optional IPC flag or status tag), show existing `ThinkBubble` at their seat.

- [ ] **Step 1: Failing tests for assignLoungeSeats** (dwell, capacity, stable order, closing excluded).

- [ ] **Step 2: Implement helper + StudioStage integration.**

- [ ] **Step 3: Run tests.**

- [ ] **Step 4: Ready for user commit** — `feat(lounge): idle presence in lounge seats`

---

### Task 9: Click lounge → side panel

**Files:**
- Modify: `src/renderer/src/store/store.ts` — extend `RightColumn` to `'closed' | 'board' | 'person' | 'lounge'`; add `openLounge: () => void`
- Modify: `src/renderer/src/shell/rightColumn.ts` — update `pillHidden` and any exhaustive switches to accept `lounge` (treat like `person` for pill hide)
- Modify: `src/renderer/src/scene/studio/StudioStage.tsx` — hit target on lounge calls `openLounge()`
- Create: `src/renderer/src/components/LoungePanel.tsx`
- Modify: `src/renderer/src/App.tsx` — when `rightColumn === 'lounge'`, render `LoungePanel` in the column slot
- Preload + `src/main/index.ts` IPC: `lounge:list`, `lounge:delete`, `lounge:prune`
- Test: `test/lounge-panel.test.cjs` — store `openLounge` sets column; rightColumn type pins; LoungePanel source shows who’s lounging + briefings + settings shortcut

**LoungePanel contents:**
- Header “Lounge”
- “Here now” list from store agents currently seated/idle-in-lounge (pass ids from stage via store field `loungeSeatedIds: string[]` updated by StudioStage)
- Briefings list from `lounge:list` (newest first); filter chips by department
- Delete one; prune older than 30 days
- Link/button: open Settings → Research & privacy (reuse existing settings open + section if available; else document the menu path in copy)

- [ ] **Step 1: Failing tests for `openLounge` / RightColumn / panel source pins.**

- [ ] **Step 2: Implement store, IPC, panel, App wiring, floor click.**

- [ ] **Step 3: Run tests + typecheck web.**

- [ ] **Step 4: Ready for user commit** — `feat(lounge): clickable lounge briefings panel`

---

### Task 10: Spec coverage polish

**Files:**
- Modify: `docs/FEATURES.md` — short bullet under office floor / memory noting Lounge + briefings
- Modify: `branding/DESIGN.md` only if a floor section must mention the lounge zone (keep minimal)
- Test: `test/lounge-isolation.test.cjs` — source pins: lounge paths under `lounge/`; job body forbids Needs you; company knowledge CLI unchanged; `loungeJobEligible` requires `researchOn`

- [ ] **Step 1: Write isolation/source-pin tests.**

- [ ] **Step 2: Add FEATURES blurb.**

- [ ] **Step 3: Run `node --test test/lounge-cadence.test.cjs test/lounge-briefings.test.cjs test/lounge-store.test.cjs test/lounge-settings.test.cjs test/lounge-jobs.test.cjs test/lounge-cli.test.cjs test/lounge-floor.test.cjs test/lounge-presence.test.cjs test/lounge-panel.test.cjs test/lounge-isolation.test.cjs`

- [ ] **Step 4: Ready for user commit** — `docs: lounge briefings feature notes`

---

## Self-review (plan vs spec)

| Spec requirement | Task |
|---|---|
| Expand cooler into lounge zone | 7 |
| Idle dwell → seats; snap-back on work | 8 |
| Configurable cadence, default occasional | 1, 4 |
| Schedule-driven micro-jobs, concurrency 1 | 5 |
| Research-only web / skip if Research off | 1, 5, 10 |
| Lounge briefings store separate from CK / private memory | 2, 3, 6, 10 |
| Click lounge → side panel overview | 9 |
| Owner delete/prune | 3, 9 |
| Agents search briefings | 6 |
| No Needs you / board from lounge jobs | 5, 10 |
| Compact grid still shows lounge | 7 (hit/layout independent of ring) |
| Closing/gone: leave lounge, no jobs | 5, 8 |

No TBD placeholders in task requirements; numeric cadence values are fixed in Task 1.
