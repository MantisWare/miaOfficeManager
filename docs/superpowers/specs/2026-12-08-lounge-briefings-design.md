# Lounge area & Lounge briefings — Design

Date: 2026-12-08  
Status: Draft for review  
Repo: miaOfficeManager

## Goal

Idle teammates visibly hang out in an expanded lounge around the existing water cooler, occasionally run a cheap role-scoped research pass, and write insights into a shared **Lounge briefings** store. The owner opens that store from the lounge on the floor via the same right-column interaction used for a person.

Success looks like:

- Idle agents move to lounge seats (presence is first-class).
- Research runs on a configurable cadence (default occasional), with hard caps so token use stays minimal.
- Briefings land in one office-wide store, separate from company knowledge and private agent memory.
- Clicking the lounge opens a side-panel overview of briefings and who is lounging.

## Non-goals (v1)

- Promoting lounge briefings into company knowledge automatically.
- Full research sessions, board cards, Needs you cards, or teammate messages from lounge jobs.
- A separate 3D engine; the lounge reuses the existing isometric studio art language.
- Per-agent custom research prompts beyond role/department scoping derived from existing role data.

## Decisions

| Topic | Choice |
|---|---|
| Priority | Both presence and ambient research |
| Insight storage | New office-wide Lounge briefings store |
| Cadence | Settings-configurable; default `occasional` |
| Floor placement | Expand water-cooler break area into a lounge zone |
| Research trigger | Schedule-driven micro-jobs (app-owned), not idle-session injection |
| Owner access | Click lounge → right-column overview (person-panel pattern) |

## Architecture

Four pieces:

1. **Floor presence** — Expand cooler/plant decor into a lounge zone. After a short idle dwell (and when not closing/gone), avatars relocate desk → lounge seat. Real work, blocked, closing, or gone snaps them back to the desk.
2. **Lounge jobs** — App-owned capped micro-jobs via existing schedule/run plumbing. When due and the agent is still lounging/idle, run a short role-scoped pass and append to Lounge briefings.
3. **Lounge briefings store** — Hive-level store, app-owned index, agent append via lounge inbox only. Searchable by agents during real work; browsable/clearable by the owner.
4. **Click → side panel** — Lounge is a selectable floor target. `openLounge` opens the right column with a lounge overview (not Mia’s Memory tab).

```text
[idle dwell] → lounge seat
       │
       ▼
[cadence due + caps OK + office open]
       │
       ▼
[lounge micro-job] → hive/lounge/inbox → tidy → index
       │
       ▼
[click lounge] → right column overview
```

## Floor & UI

### Lounge zone

- Grow open floor around the existing water cooler (`DECOR` cooler in `StudioArt.tsx`) into a lounge: seats, low table, snack/cooler cues in the same isometric style as desks and plants.
- Seat capacity: 3–4. Idle agents fill seats first; extras stay at desks but remain idle for chatter and (if cadence allows) lounge jobs.
- Desk → lounge after a short idle dwell; any real work / blocked / closing / gone returns them to desk immediately.
- Idle banter may keep using `cafeteriaLines`; prefer loungers as speakers when present.
- Lounge hit-target is always clickable (including when empty), with a quiet “Lounge” cue for discoverability.
- Compact office grid: lounge still renders in open floor; seat capacity may shrink, not disappear.

### Side panel

- Click lounge → same right-column open pattern as selecting a person (`openLounge` in the store; `rightColumn` + center claim).
- Overview contents:
  - Who is lounging now
  - Recent briefings (newest first; filter by role/department)
  - Each briefing: role, timestamp, 3–5 bullets, sources, author agent
  - Owner actions: delete one, prune older than N days, shortcut to Settings cadence
- Not mixed into company knowledge UI. No “promote to company knowledge” in v1.

## Data model

### Location

- Hive-level folder: `hive/lounge/` (exact path under the hive root; create lazily on first use).
- Not inside any agent’s private memory; not company knowledge.

### Files (conceptual)

- `inbox.md` — agents append short lounge notes here during lounge jobs only.
- App-owned index (same tidy pattern as agent memory) — only the app writes the index.
- Optional prune metadata / settings live with other hive settings, not in agent folders.

### Briefing record

| Field | Notes |
|---|---|
| `id` | Stable id |
| `agentId` | Author |
| `role` / `department` | From existing role/department data |
| `createdAt` | ISO timestamp |
| `topic` | Short label |
| `bullets` | At most 5 short bullets |
| `sources` | Title + url and/or checked date |

### Access rules

- Agents may **search / list / get** briefings during real work via a small CLI/tool path modeled on company-knowledge search.
- Agents may **append** only through lounge jobs into the lounge inbox.
- Agents may not rewrite or delete history.
- Owner may delete one briefing or prune older than N days from the lounge panel.

## Settings & cadence

- Setting: `loungeResearch`: `off` | `rare` | `occasional` | `steady`.
- Default: `occasional` (roughly every few idle hours, capped per day).
- Hard caps (v1 constants, tunable later):
  - Max passes per agent per day
  - Max concurrent lounge jobs office-wide: **1**
- v1 runs only while the office is open (no lounge jobs after closing / when gone home).
- `off`: lounge hangout still works; no research passes.

### Cadence meaning (v1)

| Preset | Intent |
|---|---|
| `rare` | At most ~1 pass per agent per workday |
| `occasional` | Every few idle hours, still under daily cap |
| `steady` | Whenever idle long enough, still under daily + concurrency caps |

Exact intervals are implementation details as long as they match these intents and remain owner-overridable via the preset.

## Lounge job behavior

### Eligibility

All must hold:

1. `loungeResearch` is not `off`
2. Office is open
3. Agent is idle / lounging (not working, blocked, closing, or gone)
4. Agent under daily pass cap
5. Cadence due for that agent
6. No other lounge job currently running (office-wide concurrency = 1)

### Run

- App starts a **short constrained run** reusing schedule/run plumbing.
- Prompt is role-scoped: gather a few current **public** signals in the agent’s domain; write at most 5 durable bullets + sources into the lounge inbox; stop.
- **Web access (existing office rule):** only Research may use the internet. Non-Research lounge jobs ask Research for a short public-domain scan (same trust layer as today), then file the briefing. If Research is off, the lounge job is skipped (hangout still works; no fabricated “live” sources).
- No Needs you cards, no board cards, no teammate messages from lounge jobs (Research query/reply for the scan is the one allowed hop).
- Optional tiny floor cue (e.g. think bubble) while the pass runs.

### Outcomes

- **Success:** briefing appears in lounge panel after tidy.
- **Failure / timeout:** no briefing written; retry only on the next cadence window; silent to the owner (internal log only).
- **Preemption:** real work always wins — cancel or skip an in-flight / queued lounge job if a real task arrives; real schedules win over lounge jobs.

## Edge cases

- Closing time / gone home: leave lounge; no new lounge jobs.
- Agent archived/fired: remove from lounge; leave past briefings unless the owner deletes them.
- All seats full: extras stay at desks; presence ≠ job eligibility (desk-idle agents may still run a lounge job if cadence allows).
- Corrupt/partial inbox note: tidy skips it; does not poison the index.
- Missing store on upgrade: create `hive/lounge/` lazily on first use.

## Testing

- Idle dwell → seat assignment → snap-back on work.
- Click lounge → right column overview; empty and populated states.
- Cadence presets + daily cap + single-concurrency guard.
- Successful append → searchable briefing; delete/prune from panel.
- Preemption: incoming real task cancels/skips an in-flight lounge job.
- Isolation: lounge writes never land in company knowledge or another agent’s private memory.

## Implementation sketch (non-binding)

Likely touch points (for planning, not a build order):

- `src/renderer/src/scene/studio/StudioArt.tsx` — lounge decor/seats around cooler
- `src/renderer/src/scene/studio/StudioStage.tsx` — presence, hit target, think cue
- `src/renderer/src/store/store.ts` — `openLounge`, right-column mode
- New lounge panel component (right column)
- `src/main/hive.ts` (+ schedule/run helpers) — eligibility, micro-job, prompt
- New `hive/lounge/` storage + tidy/index + search CLI path
- Settings UI for `loungeResearch`

## Open points deferred to implementation plan

- Exact seat coordinates and art composition against the current ring layout
- Numeric values for “few idle hours,” daily cap, and idle dwell seconds
- Exact CLI verb names for lounge search
- Whether lounge panel is a new `RightColumn` value or a special `person`-like selection id
