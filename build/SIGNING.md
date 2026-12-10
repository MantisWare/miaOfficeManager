# macOS code signing & notarization (short notes)

For the full release guide (where to put credentials, Apple steps, script usage),
see **[`docs/RELEASES.md`](../docs/RELEASES.md)**.

Signing binds the app's TCC grants to a **stable code signature**. Notarization
clears Gatekeeper so the app opens without the "unidentified developer" warning.

Local dry builds need none of this: with no credentials present,
`pnpm run dist:mac` produces a working build sealed ad hoc (`build/notarize.cjs`).
`./publish-mac.sh --publish` requires Developer ID + notarization unless
`--allow-unsigned`.

## Quick local setup

1. Enrol in the Apple Developer Program; note your **Team ID**.
2. Create **Developer ID Application**, install into the **login** keychain.
3. Create an **app-specific password** at <https://appleid.apple.com>.
4. Put notarization env vars in repo-root **`.env.signing`** (gitignored) — see
   [`docs/RELEASES.md`](../docs/RELEASES.md).
5. Run `./publish-mac.sh --publish`.

## Verify a build is properly signed

```sh
codesign --verify --deep --strict --verbose=2 "dist/mac-universal/MiaOfficeManager.app"
spctl --assess --type execute --verbose "dist/mac-universal/MiaOfficeManager.app"   # → "accepted, source=Notarized Developer ID"
xcrun stapler validate "dist/mac-universal/MiaOfficeManager.app"
```

See `electron-builder.yml` (the `mac:` block) and `build/notarize.cjs` for how
these credentials are consumed. Optional CI dry-build secrets are listed in
`docs/RELEASES.md` under the `.p12` export notes; tag-triggered CI publishing is off.
