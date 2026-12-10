# Local Mac/Windows publish scripts — Design

Date: 2026-12-09  
Status: Approved  
Repo: miaOfficeManager

## Goal

Provide root scripts that, from a blank checkout, install dependencies, bump the app version, build platform installers, and optionally commit/push/tag and upload GitHub Release assets. Mac and Windows are separate scripts run on their own OS. Local scripts become the normal release path; tag-triggered CI packaging is removed.

Success looks like:

- `./publish-mac.sh` and `.\publish-win.ps1` work from a fresh clone after one-time toolchain/signing setup.
- Build-only bumps **patch**; `--publish` / `-Publish` bumps **minor**.
- Publish uploads to GitHub Release `vX.Y.Z` derived from `package.json` (create tag/release if missing).
- Windows one run produces **x64 and arm64** NSIS installers.
- Mac publish requires signed+notarized builds unless `--allow-unsigned`.

## Non-goals

- Auto-installing Homebrew, Visual Studio, or Apple Developer certificates.
- Linux publish script (this round).
- Inventing new “What’s new” release-note copy on bump.
- Keeping tag-push CI as a parallel publisher.

## Decisions

| Topic | Choice |
|---|---|
| Approach | OS entrypoints + shared `tools/local-release.cjs` |
| Publish flag | Build always; upload only with `--publish` / `-Publish` |
| Windows arches | Always both x64 and arm64 in one Windows run |
| Mac unsigned publish | Allowed only with `--allow-unsigned` |
| Release selection | `package.json` version → `vX.Y.Z`; create/update release |
| Version bumps | Build → patch; publish → minor only; second OS uses `--no-bump` / `-NoBump` |
| Git | Commit bump, push branch; on publish also tag+push and upload |
| CI | `workflow_dispatch` dry-build only; no tag-triggered package/publish |
| CHANGELOG.md | Not present in repo; do not create one for sync |

## Architecture

```text
publish-mac.sh / publish-win.ps1
        │
        ├─ OS bootstrap (Node, pnpm, Python, native toolchain checks)
        ├─ pnpm install --frozen-lockfile
        └─ node tools/local-release.cjs <platform> [--publish] [--allow-unsigned]
                │
                ├─ require clean git tree
                ├─ bump version + rewrite docs/RELEASE.md (+ build/release-notes.md version refs if any)
                ├─ pnpm run check:links / check:leadins
                ├─ electron-builder for platform
                ├─ SHA256SUMS for that platform’s artifacts
                └─ if --publish: commit, push, tag, gh release upload
```

### Entry points

- `publish-mac.sh` — macOS only; flags `--publish`, `--allow-unsigned`
- `publish-win.ps1` — Windows only; flags `-Publish`, `-AllowUnsigned` (unsigned is the normal Windows state today)

### Shared helper

`tools/local-release.cjs` owns version math, RELEASE.md filename/version rewrites, packaging invocation, checksums, git, and `gh` release create/upload. Shells own bootstrap only.

### Packaging

- Mac: existing universal `dmg` + `zip` via electron-builder.
- Windows: NSIS `arch: [x64, arm64]`; artifact name `MiaOfficeManager-${version}-win-${arch}-setup.exe`.
- `tools/release-assets.cjs` recognizes both Windows arches (not x64-only).

### Version + docs sync

On bump, rewrite the release version in:

- `package.json`
- `docs/RELEASE.md` (title, what’s-new heading, download table/filenames, source tags, Windows section)

Do not invent release bullets. Update the Windows blurb to advertise x64 and arm64 (drop “ARM PCs aren't supported”).

### Publish gates

- Require `gh` authenticated for `--publish`.
- Mac: `REQUIRE_DEVELOPER_ID=1` unless `--allow-unsigned`; source `.env.signing` when present.
- Fail if working tree is dirty before the bump (ignore `dist/` and other gitignored paths).

### CI

`.github/workflows/release.yml`:

- Trigger: `workflow_dispatch` only.
- Keep matrix dry-build (Mac + Windows) for optional parity checks.
- Remove tag-triggered publish job (or leave it unreachable with no tag trigger).

## Error handling

- Wrong OS → exit with a one-line message.
- Missing Node/pnpm/Python/VS Build Tools/Xcode CLT → exit with install instructions (no silent system installs).
- Failed notarization / missing Developer ID on Mac publish without `--allow-unsigned` → hard fail.
- `gh` / git failures → hard fail after build (artifacts remain in `dist/`).

## Testing

- Unit tests for version bump + RELEASE.md rewrite helpers.
- Update `release-assets` / `no-upstream` / workflow assertions for arm64 artifact names and dispatch-only CI.
- Manual: dry build on Mac; Windows VM both-arch build (publish only when ready).

## Open follow-ups (out of this change)

- Microsoft code signing for Windows SmartScreen.
- Whether `WINDOWS_RELEASE` repo variable remains meaningful once local Windows publish is routine.
