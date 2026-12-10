# Checklist: finish TODOS.md

> **Source:** [TODOS.md](../TODOS.md) as of 2026-12-07, checked against the code on 2026-12-07. Data Connections added 2026-12-09.
> **Goal:** Every item still open, in the order to implement it.
> **Next plan:** Phase 4 Business mode. Phase 5 (Windows beta) can run beside it.

Work phases in order. Items inside a phase are in order. Write a separate implementation plan when Phase 4 or Phase 9 starts.

One Team performance item has no heading in TODOS.md. It is **Yield the Pulse backfill off the main thread**.

---

## Phase 1. Next — holes in what already ships

Unblocked. All of it is in the office owners use today. Do this before business mode, a second engine, or two businesses running at once.

- [x] **Hand the hook secret over where another process cannot read it** (P1, M). The secret is a `0600` file outside the hive. The environment holds only the path. Windows stays weaker until the shell sandbox in Phase 5.
- [x] **Give Pete mail folders it can only read** (P1, M). Pete writes answers in `drop`. The app copies them into the outbox and routes them. The inbox and the outbox are not writable by his shell or file tools.
- [x] **Catch money amounts in the privacy check's pattern recheck** (P2, S). Currency amounts are a money hit. Years, counts, and percentages still pass.
- [x] **Keep the other hidden checks' text out of Claude's history** (P2, S). The Research trust layer and the mail standing-fit check now isolate, the same way the file fit check does.
- [x] **Stop a nested Claude from reaching the account's connectors** (P1, M). Mac, Linux, and Git Bash already force connectors off. Also done:
  - [x] PowerShell agents on Windows.
  - [x] An agent that unsets the variable (a separate Claude config folder per agent).
- [x] **Tag failure reports with the office id** (P1, S). New rows carry the office id. The ledger key includes it. The fingerprint and the issue title do not. A business name or an email in that field is refused. An old row without the field still loads.
- [x] **Refuse two businesses sharing one business folder** (P1, S). Add a business refuses a documents folder another business holds, and says whose it is. A settings save keeps the previous folder.
- [x] **Refuse a mailbox another business already has** (P1, S). Saving an address another business holds says whose it is. A copied office folder does not keep the original mailboxes or email grants.

---

## Phase 2. Small P1 owner surfaces

Unblocked. Separate from Phase 1 so the security plan stays one plan. Either can be planned as soon as Phase 1 is scoped; build them after Phase 1 unless you pull the 14px pass forward.

- [x] **Name a missing foundation's proof in Early look and Recommendations** (P1, S). A line under the foundations strip in Early look and Recommendations names the question and the kept-as-is shares. No line when there is no proof.
- [x] **14px text floor on the remaining setup screens** (P1, S). Step labels, the Moving backup line, and the add-a-business Claude account title and description are 14px. The step numeral in the pill stays 11px.

---

## Phase 3. Data Connections

Done 2026-12-09. Design: [2026-12-09-data-connections-design.md](../superpowers/specs/2026-12-09-data-connections-design.md). A Settings and Access surface of its own for warehouses and databases, beside Integrations & MCP. The gallery lists 20 providers. Live drivers are Snowflake, Domo, PostgreSQL, MySQL, and MongoDB. The rest can be saved and show Coming soon until a driver lands. Secrets stay in the encrypted store. Agents get `md-data` only after a grant.

- [x] **Shared types, 20 templates, and the brand icon pack** (P1, M). Provider ids, param fields, grants, and one SVG mark each.
- [x] **Registry, secrets, and the Settings panel** (P1, L). CRUD under Connections, under Integrations & MCP. A secret is `dc:<id>` and never returns to the window.
- [x] **Access grants and deep links** (P1, M). Data Integrations under Integrations & MCP. Off, Read only, or Can change. `mia:settings/connections/data-connections` and `mia:member/<id>/access/data-connections`.
- [x] **Broker, md-data, and the five live drivers** (P1, L). Schema, query, and change through the loopback broker. Domo is query only in this version.
- [x] **Caps, test connection, and gallery refusal** (P1, M). 200 rows and 100 KB. No DDL. A gallery provider cannot be tested or granted.
- [x] **Owner docs and use cases** (P1, S). README, FEATURES, and ARCHITECTURE, including morning figures and WhatsApp or mail distribution on the schedules that already exist.
- [x] **Tests for grants, secrets, probes, and spawn** (P1, M). `test/data-connections.test.cjs`.

## Phase 4. Business mode

Own implementation plan when it starts (`docs/designs/business-mode-office-packs.md`). The compiler is first. The approvals inbox and the per-agent levels screen wait on it. The rest of this phase does not.

- [ ] **Enforcement compiler and the default-deny hook** (P1, L). Agents still spawn with `bypassPermissions`. Compile each agent's levels into real permissions: `dontAsk`, allow and deny rules, and a default-deny PreToolUse hook that fails closed.
- [ ] **Per-agent levels screen** (P1, L). One screen per agent, in the order job, limits, connect.
- [ ] **Approvals inbox** (P1, XL). Approval payloads, an executor, and the approvals UI, including copy to clipboard and mark posted.
- [ ] **Office schedule (officeHours)** (P1, M). Packs declare hours. The office still runs around the clock. Soft pause outside hours, wired to `weeklySchedule`.
- [ ] **Attention strip and owner floor layout** (P1, M). The strip, plain-language agent cards, and approvals in the right panel. The throttle notice in Phase 6 waits on this strip.
- [ ] **Close dialog and tray** (P1, M). Closing the window still starts closing time. Left: a tray, and a choice between closing the window and quitting.
- [ ] **First-success confirmation and morning report** (P1, M). First finished job, a morning summary, and a weekly digest (issue #81). Counts come from the app's records. Mia posts it on Ask me as a report. No estimated time saved.
- [ ] **Owner floor narrow layout** (P1, M). Floor and side panel on a small laptop window.

---

## Phase 5. Windows beta (parallel with Phases 1–4)

Start when a clean x64 Windows 11 PC is free. Signing waits on you choosing a service. This is not the next code plan.

Already done: platform-scoped tests, required Windows checks on main, `WINDOWS_RELEASE=on`, and a Windows shell check that refuses a command naming another member's folder. That check is not a sandbox.

- [ ] **Go live steps for the Windows beta** (P1, human M). In order:
  - [ ] Push an rc tag (`vX.Y.Z-rc.1`).
  - [ ] On the clean PC: install through SmartScreen, onboard, hire, task, mail archive search, schedule, rc.1 updates to rc.2, a user name with a space and an accent, an office folder in OneDrive, and agent start time under Defender.
  - [ ] Confirm rc.2 is offered as the clean release.
  - [ ] After the first clean release that carries Windows, add the Windows (beta) download on the website. Confirm before that push.
- [ ] **A Windows shell sandbox** (no heading of its own; both items below name it).
- [ ] **Take the internet from team members' shells on Windows** (P2, M). The Research screen already says a shell can reach the internet there.
- [ ] **Wall members' notes on Windows** (P2, M). The other-engine half of this item is in Phase 9. Windows needs the sandbox above.
- [ ] **Sign the Windows installer** (P2, human M). After you pick a signing service and pass its identity check. Absent secrets mean an unsigned build and no failure.

---

## Phase 6. P2 work that is unblocked once the P1s above are in

After Phases 1, 2, and 4. Inside this phase, earlier items do not block later ones except where a sub-step says so. Phase 3 does not block it.

- [ ] **Owner standing per note, not per tidy pass** (P2, M). Owner words and quoted context live apart. An owner op cites a note under FROM THE OWNER in this pass.
- [ ] **Owner entries in memory.md can be planted** (P2, M). Remember the owner-entry ids the tidy-up writes. Any other `| owner |` line counts as the member's.
- [ ] **A correction typed in a member's own terminal can't replace an owner entry** (P2, M). Record what the owner types to a member as an owner note, the way the dock does for Mia.
- [ ] **Trust boundaries Codex raised on Ask me** (P2, M). Two of five are still open:
  - [ ] Who closed the question: answers and withdrawals get provenance a worker cannot forge by writing `tasks.json`.
  - [ ] File swap race: `fs:openAskFile` opens a verified copy or a file handle.
- [ ] **Give Fable a tier and a price** (P2, S). Other Claude models already have `tier`. `claude-fable-5` and `claude-fable-5-1` do not, and `pricing.ts` has no Fable rows. The remote catalog needs the field too.
- [ ] **Yield the Pulse backfill off the main thread** (P2, M). No heading in the source. Read transcripts line by line with a yield, skip lines before the window before parsing tool results, drain backfilled points on the 30 s tick, and prune `telemetry_runs` with the events.
- [ ] **Read an edited document in again off the main thread** (P2, M). Move `kg-core` reindex off the main process, or one index file per document. Also erase a broken `foundations.json` copy on factory reset.
- [ ] **Rebuild Mia's owner requests from open items only** (P2, M). Bound the rebuild to messages newer than the oldest open item. Keep message bodies out of the never-evicted cache.
- [ ] **Read one email without downloading its attachments** (P2, M). Body structure and the text part only. Phase 7's Save downloads the one part the owner asks for.
- [ ] **A skipped kind still surfaces when it has real stakes** (P2, S). "Don't show me these" still produces a card for money, a deadline, a rejection or suspension, or a security or legal matter. Phase 7's leftover card-check wordings come after this.
- [ ] **An eval for agent prompt changes** (P2, M). A few fixed questions for Mia and one team member. Checks are about shape: answer first, a list or small table, figures copied exactly, currency present.
- [ ] **Check the figures in Mia's answer against the team's report** (P2, M). In order:
  - [ ] Record, on Mia's answer, the ids of the team messages it used.
  - [ ] Check every amount by label and value against those reports. A mismatch goes back to Mia.
- [ ] **Read a reply's time from the app's record, not the agent's file** (P2, S). Use the time the app routed the reply. A time earlier than the question does not count as an answer.
- [ ] **Links to connector records that come with only an id** (P2, M). HubSpot first. Check each service's record URL against a live account. Keep the Named only fallback when the account is unknown.
- [ ] **A memory reset also clears a member's conversations from earlier working folders** (P2, S). Record past working folders, or delete the trusted session files under every project folder. Nothing a member can write may name a folder.
- [ ] **Per-connector activity log** (P2, M). Record each connector call and show recent use on Settings, Connections, Claude connectors. Connector grants already exist.
- [ ] **One call at a time per connected app, and a throttle notice** (P2, M). Per-agent grants already exist, so this does not wait on the enforcement compiler. The notice waits on Phase 4's attention strip.
  - [ ] Send one call at a time per connected app, so held calls do not all leave together when a wait ends.
  - [ ] Show a lasting throttle on the attention strip, in plain words.
- [ ] **Test Mia deciding schedule requests end to end** (P2, M). Move `receiveScheduleRequest`, `miaDecides`, `decideScheduleRequest`, and `sweepScheduleRequests` into a module tests can load. Cover unknown id, stale, escalated, the pending list, and the 12 hour escalation.
- [ ] **Hire through Mia** (P2, L). The hire wizard is already in the app. Left: a Mia-to-app message that opens it on Review, prefilled, and a guard that no agent message can press Hire.
- [ ] **A React test harness** (P2, M). jsdom and react-dom for Ask me rows, the per-index answer, AskFileRows states, task detail withdrawn text, and the floor's flight rules. Phase 7's closing-time helper tests wait on this.
- [ ] **Run Gemini members in Gemini's own sandbox** (P2, M). Independent of offering a second engine. Gemini still starts with `--yolo` and no sandbox.

---

## Phase 7. P3, and work that waits on a real office

After Phase 6, except the rows that name an earlier phase.

- [ ] **What the two card checks still can't read** (P3, S). After the Phase 6 stakes wording. Five wordings the email link check and the change option check still get wrong.
- [ ] **Compare To do reminder times by the instant** (P3, S). `dueReminders` and `guardCards` compare `nextAt` with `Date.parse`.
- [ ] **A source may carry the line it backs up** (P3, S). Wait until real Sources rows show which kinds need a quote. Then an optional exact `quote`, on hover and in See full context.
- [ ] **Show the whole conversation in the email tab** (P3, human M). Earlier messages, collapsed, newest at the top, from In-Reply-To and References.
- [ ] **Open or save an email's attachments from the email tab** (P3, human M). Open is done. Add Save to a folder the owner picks. Download only the part asked for (Phase 6).
- [ ] **Keep a schedule decision for Pete while he isn't reporting** (P3, S). Keep it, without Mia, and deliver it once Research reports again.
- [ ] **Explain how they split it in the hire wizard** (P3, M). Edit agent already has this (`JobChangeReview`). Add the same explanation to the hire wizard, and count it in the Next gate.
- [ ] **Hire wizard offers Send only from an existing mailbox** (deferred, no priority in the source). Send only grants already ship on the Access tab. List "Send only from <address>" for roles whose pack card sends mail.
- [ ] **Mia turns repeated work into a routine** (P3, M). Group done cards that look like the same job. Mia sets up the schedule and the Work style how. Money, customers, legal, or security goes to Ask me first.
- [ ] **Block mouse and focus reports in a watch-only terminal** (P3). While the terminal is locked, drop mouse and focus report sequences, and let the terminal's own query replies through.
- [ ] **Rows in a second window** (P3, S). Closing-time rows show names and detail in every window.
- [ ] **Replace the source-regex dialog tests with pure helpers** (P3, M). After the Phase 6 React harness. Move the checks in `test/closing-time-dialog.test.cjs` into tested helpers.
- [ ] **A triage filing the app creates itself, so none is ever overwritten** (P3, S). Members send a filing to "triage". The router creates the file with an exclusive create.
- [ ] **Fill in Pulse's earlier checks off the main process** (P3, M). One-time backfill of questions and answers, and the 62 day list, in a worker or by time-bounded queries.
- [ ] **See and put back a foundation answer's past versions** (P3, M). History is already stored on each answer (`foundations.ts` `withPast`). Left: the screen beside the owner's form, and putting one back. `view()` stays free of history for members.
- [ ] **Clear what a reset could not remove on the next launch** (P3, M). Save the paths reset could not delete and erase them early on the next launch. The list may name only the app's own folders.
- [ ] **A foundation file the card did not take is always removed** (P3, S). If `kgRemove` fails, remember the document id, say so, and remove it on the next launch. Ingest the bytes that were checked.
- [ ] **A WhatsApp setup guide with Bird screenshots on the website** (P3, human M). Wait until owners have shown where Bird still loses them. The website is a separate repo, and a push there is a production deploy.

---

## Phase 8. Both businesses running at once

After the three Phase 1 guards. Step one (per-office settings, one business open at a time) already ships.

Own implementation plan. One window, a business switcher, a Needs you list marked by business, and one office process per business. Two Mias at once doubles Claude usage.

- [ ] **Both businesses running at once in one app** (P2, XL human / L CC).

This sits after the P3 phase on the calendar only because it is its own program. It does not wait on Phase 7. It waits on Phase 1.

---

## Phase 9. A second engine

**Gate:** Codex (GPT) and OpenRouter are offered. Gemini is not. Gemini's sandbox (Phase 6) does not wait on this decision.

`BUILD_ENGINES` is Claude, Codex, and OpenRouter. Gemini stays in the code and out of that list.

A live end-to-end run is not done. It still needs a real ChatGPT login and an OpenRouter key. This work does not launch the app.

Already done: the team starts on Mia's engine, Codex cost and token data, Gemini CLI include-directories, and hidden-model runners for Claude and Codex.

- [x] **Offer Codex (GPT) beside Claude.** Hire, edit, settings, and onboarding list it. Proof: `BUILD_ENGINES` includes `codex` (`test/build-engines-everywhere.test.cjs`, `test/provider-config.test.cjs`, `test/edit-agent-engine.test.cjs`).
- [x] **Offer OpenRouter on the Codex CLI with one office API key.** An OpenRouter spawn sets `OPENROUTER_API_KEY` from the secret store. The key is not written into `config.toml`, and ChatGPT `auth.json` is not linked. Proof: `test/codex-office.test.cjs`, `test/hidden-model.test.cjs`.
- [x] **Each agent picks its own model on Claude, Codex, and OpenRouter.** Hire and edit save `provider` and `model`. `buildSpawnCommand` puts that model on `--model`. A slash in a slug stays one argument. Proof: `test/provider-config.test.cjs`, `test/codex-office.test.cjs`.
- [x] **OpenRouter model list is searchable; default is GLM 5.3 Flash (`z-ai/glm-5.3-flashx`).** The owner picks from OpenRouter's catalog (fetched and cached) or the baked floor. No typed model slug. Proof: `test/openrouter-models.test.cjs`, `test/codex-office.test.cjs`.
- [x] **Gate web tools for Codex and OpenRouter.** `web_search` is in `WEB_TOOLS`, and the PreToolUse gate refuses it except for Research. The Codex sandbox sets `network_access = false`. Proof: `test/web-access.test.cjs`, `test/codex-office.test.cjs`. Not done for Gemini, and the Access tab does not yet say why a shell cannot be walled.
- [ ] **Wall members' notes from every engine's shell** (P2, M). Codex, Gemini, and the other engines. Claude on Mac and Linux already has this. The Windows half is Phase 5. Shell text that does not expose a path is not parsed.
- [ ] **Gemini usage, pricing, and the lifetime cost ledger.** Read the session `.jsonl` at `transcript_path`, with the mapping in TODOS.md (issue #113). Add Gemini Pro and Flash prices. The lifetime ledger still records only live samples.
- [ ] **A hidden-model runner for Gemini.** `runHiddenModel` answers unavailable for Gemini today.
- [x] **Mail and integrations on Codex and OpenRouter.** The same servers go in the per-agent `config.toml`. HTTP servers use `bearer_token_env_var`, not an inline bearer. `mcp_tool_call` is mapped onto `mcp__server__tool` for the mail and connector gates. The tables are cleared when that member stops, and on a start that attaches none. Proof: `test/codex-office.test.cjs`.
- [ ] **Antigravity writable directories.**
- [ ] **Antigravity standing goal and roster.** No SessionStart or UserPromptSubmit, so the goal and, for Mia, the roster never arrive.
- [ ] **Mia's first prompt per engine.** `INITIAL_GOD_PROMPT` is still written for one engine.
- [ ] **Permission-prompt detection.** Only matters with auto mode off.
- [x] **One access policy for Codex and OpenRouter** (issue #48). Folder reads use the same check as Claude. Network is off. The private mail-token folder is denied. `test/codex-office.test.cjs` blocks another member's folder, a write outside, and a connector the member was not given.
- [ ] **The rest of one access policy** (issue #48). Still open, and not done for Gemini: build the one policy into each engine's own settings, record which rules that engine can enforce, limit the agent on the Access tab where it cannot, and typed `isolation` on each preset.
- [x] **Hook secret on Codex and OpenRouter** (issue #61). Both use the Codex hook bridge. The environment holds the seal file path (`HIVE_HOOK_FILE`), not the secret. A missing path or a forged file is not heard. Proof: `test/hook-auth.test.cjs` and `test/engine-conformance.test.cjs` pass for both.
- [x] **A fake-CLI run for Codex and OpenRouter** (issue #83). No paid calls. Start, a tool call, the end of the turn, a pause, and a forged frame. Proof: `test/engine-conformance.test.cjs`, `test/engine-failures.test.cjs`. Sign-in failure and a plan or quota limit stay open: those engines have no failed-turn hook, which that test pins.
- [x] **A memory reset clears Codex history for GPT and OpenRouter.** One wipe covers both: sessions, archived sessions (including symlink targets under `~/.codex/*/munder-difflin`), and `state_5.sqlite` with its wal and shm files. Leaves `auth.json`, `config.toml`, and the OpenRouter key. Proof: `test/codex-office.test.cjs`.
- [ ] **Live end-to-end run.** Needs a real ChatGPT login and an OpenRouter key. Not done.
- [ ] **Compare runs for members on other engines** (P3, M). After that engine's session files can be read. `pulseBackfill.ts` has the same limit.
- [ ] **A backup engine through a plan limit** (P3, M). After the access policy and the hook seal, in full. Optional, default none, behind a `buildFeatures.ts` flag until it has run live. Failover has to cover Mia.

---

## Phase 10. Repo and demos

- [ ] **Remove or rewrite the old project's website files in docs/** (P3, S). `docs/blog/`, `blog/`, `docs/sitemap.xml`, and `.github/workflows/blog.yml`. Keep `docs/model-catalog.json` and `docs/hero.json`.
- [ ] **Record demo videos of MiaOfficeManager** (P2, S). A hero clip and an agents-at-work clip with a poster, each under 5 MB, under `docs/media/`. Point the README at them. The studio lab is the recorder (`npm run lab`).

---

## Phase 11. Watch list

Do not build this unless the symptom shows up.

- [ ] **Agents skip their folder or company knowledge** (P3, watch). If it appears, log `kg` calls first. Then, strongest first: search on a new task and attach the top matches, a one-line reminder when a task arrives, a short folder listing at session start, and the same folder line for Mia and for Codex, Grok, and Antigravity.

---

## Already in the code, so it is not scheduled

- [x] **Keep each agent's mail pass out of other agents' reach.** The token file lives under `private/agent-mcp`, is deleted when the terminal closes, orphans are swept at boot, and the folder policy denies every agent, Mia included (`agentPrivatePaths.ts`, `test/agent-trust-boundary.test.cjs`).
- [x] **Disable the owner's Claude Code plugins in agent sessions.** Enabled plugins are turned off in the session settings (`ownerPluginsOffForSession`).
- [x] **FEATURES.md entries at land.** Ask me file answers and the Windows 11 build are already in `docs/FEATURES.md`.
- **Research agent and data privacy guard** (issue #230) on Claude for Mac and Linux. Leftovers are Phase 1 (money amounts, isolated trust check), Phase 5 (Windows shell), and Phase 9 (other engines).
- **Edit agent's overlap explanation, Send only grants, the hire wizard, foundation-answer history, and per-agent connector grants.** Later items above use these. They are not rebuilds.

Empty headings in TODOS.md, nothing to schedule: Update notices, Secret store, Onboarding, Release.

---

## What waits on what

| Later work | Waits on |
| --- | --- |
| Two businesses at once | Phase 1 folder, mailbox, and failure-report guards |
| Approvals inbox, per-agent levels | Enforcement compiler |
| Throttle notice | Attention strip (Phase 4) and one call at a time |
| One call at a time | Nothing in this list. Grants already exist |
| Save an email attachment | Read one email without its attachments |
| Source quote line | Real Sources rows showing which kinds need it |
| Leftover card-check wordings | Stakes wording for skipped kinds |
| Figure check | Answer linked to the team reports it used |
| Closing-time helper tests | React test harness |
| WhatsApp screenshot guide | Owners have shown where Bird still loses them |
| Windows shell walls | A Windows shell sandbox |
| Windows signing | You pick a service and pass the identity check |
| Second engine in `BUILD_ENGINES` | Codex and OpenRouter are offered. The live end-to-end run is not done. Gemini, compare-runs, and a backup engine still wait |
| Hook seal on a new engine | Phase 1 secret handoff |
| Backup engine | Second engine, in full |
| Compare runs on other engines | That engine's session files |
