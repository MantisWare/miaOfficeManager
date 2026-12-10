# Local Mac/Windows publish scripts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Root `publish-mac.sh` / `publish-win.ps1` plus shared `tools/local-release.cjs` that bootstrap, bump versions, build, and optionally publish GitHub releases; Windows builds x64+arm64; CI tag publishing removed.

**Architecture:** OS shells bootstrap toolchain and call a shared Node helper for bump/docs/package/git/gh. electron-builder.yml gains win arm64; release-assets and tests follow.

**Tech Stack:** bash, PowerShell, Node CJS, pnpm, electron-builder, gh CLI, git

## Global Constraints

- Never use `module.exports` in Domo Code Engine paths (tools CJS `module.exports` for tests is fine).
- User handles git commits for this worktree change set; scripts themselves perform git for releases when `--publish` is used.
- Use `??` not `||` for nullish checks in new TS/JS where applicable.
- Do not invent RELEASE.md “What’s new” copy on bump.
- No CHANGELOG.md in repo — do not create one.

---

### Task 1: Version bump + RELEASE.md sync helpers (TDD)

**Files:**
- Create: `tools/local-release.cjs` (helpers + CLI stub)
- Create: `test/local-release.test.cjs`
- Modify: `electron-builder.yml` (win arch + artifactName) — can be Task 2; keep bump pure here

**Interfaces:**
- Produces: `bumpSemver(version, level)`, `rewriteReleaseDocs({ root, fromVersion, toVersion })`, `parseArgs(argv)`

- [ ] **Step 1: Write failing tests** for patch/minor bump and RELEASE.md version/filename rewrite including Windows arm64 blurb helper text replacement of “ARM PCs aren't supported”.
- [ ] **Step 2: Implement helpers** in `tools/local-release.cjs`.
- [ ] **Step 3: Run** `node --test test/local-release.test.cjs` — expect PASS.

### Task 2: Windows dual-arch builder + release-assets

**Files:**
- Modify: `electron-builder.yml`
- Modify: `tools/release-assets.cjs`
- Modify: `docs/RELEASE.md` Windows section
- Modify: `test/release-assets.test.cjs`, `test/no-upstream.test.cjs`, `test/readme-platforms.test.cjs` as needed

- [ ] **Step 1: Set** win NSIS `arch: [x64, arm64]` and `artifactName: MiaOfficeManager-${version}-win-${arch}-setup.exe`.
- [ ] **Step 2: Teach** `shipsWindows` to accept `-win-(x64|arm64)-setup.exe`.
- [ ] **Step 3: Update RELEASE.md** Windows section for both arches.
- [ ] **Step 4: Fix tests**; run focused release tests.

### Task 3: local-release CLI (package + publish)

**Files:**
- Modify: `tools/local-release.cjs`
- Modify: `test/local-release.test.cjs` (arg parsing / dry helpers)

- [ ] **Step 1: Implement** `run({ platform, publish, allowUnsigned })`: clean tree, bump, rewrite docs, `check:links`/`check:leadins`, `electron-builder`, checksums, optional git commit/push/tag + `gh release`.
- [ ] **Step 2: Mac env**: set `REQUIRE_DEVELOPER_ID` when publish && !allowUnsigned; unset CSC_LINK pitfalls documented in release.yml.

### Task 4: Root scripts

**Files:**
- Create: `publish-mac.sh`
- Create: `publish-win.ps1`
- Modify: `README.md` For developers (mention scripts)

- [ ] **Step 1: Bootstrap** Node≥20, corepack pnpm, Python 3.11+setuptools, Xcode CLT / VS C++ tools; `pnpm install --frozen-lockfile`; source `.env.signing` on Mac if present.
- [ ] **Step 2: Exec** `node tools/local-release.cjs …`.

### Task 5: CI dispatch-only + test updates

**Files:**
- Modify: `.github/workflows/release.yml`
- Modify: `test/release-assets.test.cjs` (workflow assertions)

- [ ] **Step 1: Remove** `push: tags` trigger; keep `workflow_dispatch` dry-build; remove or disable tag publish job.
- [ ] **Step 2: Update tests** that asserted tag publish wiring.
- [ ] **Step 3: Run** focused tests for release/local-release/no-upstream/readme-platforms.

### Task 6: Verify

- [ ] Run `node --test test/local-release.test.cjs test/release-assets.test.cjs test/no-upstream.test.cjs test/readme-platforms.test.cjs`
- [ ] Do **not** run a real `--publish` or bump the live package version during verification.
- [ ] Note: user will commit; do not `git commit` from the agent.
