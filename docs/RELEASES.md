# Releases

How to ship MiaOfficeManager from your machine. Local scripts are the normal
release path; CI’s Release workflow is a dry-build only (`workflow_dispatch`).

| Platform | Script | What it builds |
|---|---|---|
| macOS | `./publish-mac.sh` | Universal `.dmg` + `.zip` (signed + notarized on `--publish`) |
| Windows | `.\publish-win.ps1` | NSIS installers for **x64** and **arm64** |

```bash
./publish-mac.sh                 # patch bump + build
./publish-mac.sh --publish       # minor bump + signed build + tag + GitHub upload
.\publish-win.ps1                # patch bump + both Windows arches
.\publish-win.ps1 -Publish       # minor bump + tag + upload
# Same version on the second OS (after pulling the first publish’s commit):
.\publish-win.ps1 -Publish -NoBump
```

`--publish` / `-Publish` needs a clean git tree and an authenticated `gh` CLI.
Mac publish requires Apple signing + notarization unless you pass `--allow-unsigned`.

Windows installers are not Microsoft-signed yet; SmartScreen’s **More info → Run anyway** is expected.

---

## Apple signing & notarization (Mac)

You need an **Apple Developer Program** membership ($99/year). Everything below
is one-time setup on the Mac that runs `./publish-mac.sh --publish`.

### 1. Team ID

1. Sign in at [developer.apple.com/account](https://developer.apple.com/account).
2. Open **Membership details** (or **Membership**).
3. Copy the **Team ID** (10 characters, e.g. `B5EHD4JBD2`).

Releases must be signed by the project’s release team (`B5EHD4JBD2`). Use that
account’s Team ID in the files below.

### 2. Developer ID Application certificate

This certificate signs the `.app` for distribution **outside** the Mac App Store.

1. Open [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/certificates/list).
2. Click **+** → choose **Developer ID Application** → continue.
3. Follow Apple’s steps to create a **CSR** (Keychain Access → Certificate
   Assistant → Request a Certificate From a Certificate Authority → save to disk).
4. Upload the CSR, download the certificate (`.cer`), double-click it to install
   into your **login** keychain.
5. Confirm it appears under Keychain Access → **My Certificates** as
   `Developer ID Application: … (TEAMID)`.

`electron-builder` discovers that identity from the login keychain
(`CSC_IDENTITY_AUTO_DISCOVERY`). You do **not** need to put the certificate in
`.env.signing` for day-to-day local publishes.

#### Optional: export a `.p12` (backup / CI-style import)

Only if you want a portable copy (or GitHub Actions secrets for dry-builds):

1. Keychain Access → **My Certificates** → right-click
   **Developer ID Application: …** → **Export…** → save as `.p12`.
2. Set an export password and store it somewhere safe (not in git).
3. `*.p12` is gitignored. Keep the file outside the repo.

### 3. App-specific password (notarization)

Notarization talks to Apple with your Apple ID. Do **not** use your normal
Apple ID password.

1. Open [appleid.apple.com](https://appleid.apple.com) → sign in.
2. **Sign-In and Security** → **App-Specific Passwords**.
3. Generate a password (label it e.g. `miaofficemanager-notarize`).
4. Copy the `xxxx-xxxx-xxxx-xxxx` value once; Apple will not show it again.

### 4. Where to put the credentials

Create **`.env.signing` in the repo root** (gitignored). `./publish-mac.sh`
loads it automatically when present.

```sh
# .env.signing — never commit this file
#
# Notarization (required for ./publish-mac.sh --publish)
APPLE_ID=you@example.com
APPLE_APP_SPECIFIC_PASSWORD=xxxx-xxxx-xxxx-xxxx
APPLE_TEAM_ID=B5EHD4JBD2

# Optional: only if you are NOT using the login-keychain Developer ID identity
# and instead pass a .p12 to electron-builder. Prefer the keychain path above.
# CSC_LINK can be an absolute path to the .p12, or a one-line base64 blob:
#   base64 -i DeveloperIDApplication.p12 | pbcopy
# CSC_LINK=/absolute/path/to/DeveloperIDApplication.p12
# CSC_KEY_PASSWORD=the-p12-export-password
```

| Variable | Format | Where it comes from |
|---|---|---|
| `APPLE_ID` | Email string | Your Apple ID |
| `APPLE_APP_SPECIFIC_PASSWORD` | `xxxx-xxxx-xxxx-xxxx` | appleid.apple.com → App-Specific Passwords |
| `APPLE_TEAM_ID` | 10-character Team ID | developer.apple.com → Membership |
| Developer ID cert | Installed in **login** keychain | Certificates → Developer ID Application |
| `CSC_LINK` (optional) | Absolute `.p12` path **or** one-line base64 of the `.p12` | Keychain export |
| `CSC_KEY_PASSWORD` (optional) | Password you chose when exporting the `.p12` | Your export dialog |

Alternative notarization method (App Store Connect API key), if you prefer not
to use an app-specific password:

| Variable | Format |
|---|---|
| `APPLE_API_KEY` | Absolute path to the `.p8` key file |
| `APPLE_API_KEY_ID` | Key ID from App Store Connect |
| `APPLE_API_ISSUER` | Issuer UUID from App Store Connect |

`.p8` files are gitignored. Create the key under App Store Connect →
**Users and Access** → **Integrations** → **Team Keys** (role that can notarize).

### 5. Verify a Mac build

After a successful signed publish:

```sh
codesign --verify --deep --strict --verbose=2 "dist/mac-universal/MiaOfficeManager.app"
spctl --assess --type execute --verbose "dist/mac-universal/MiaOfficeManager.app"
# expect: accepted, source=Notarized Developer ID
xcrun stapler validate "dist/mac-universal/MiaOfficeManager.app"
```

---

## GitHub (publish)

`--publish` / `-Publish` uses the GitHub CLI:

```sh
gh auth login
```

It commits the version bump, pushes the branch, creates tag `vX.Y.Z` from
`package.json`, and uploads that platform’s artifacts to the GitHub Release
(body from `docs/RELEASE.md`).

---

## Related files

- [`build/SIGNING.md`](../build/SIGNING.md) — shorter maintainer notes and verify commands  
- [`build/notarize.cjs`](../build/notarize.cjs) — afterSign hook (notarize + staple)  
- [`docs/RELEASE.md`](./RELEASE.md) — human-facing release notes / download table  
- [`docs/RELEASE-CHECKLIST.md`](./RELEASE-CHECKLIST.md) — updater proving hops  
- [`electron-builder.yml`](../electron-builder.yml) — artifact names and Mac entitlements  
