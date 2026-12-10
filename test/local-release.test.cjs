'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  bumpSemver,
  rewriteReleaseMarkdown,
  parseArgs,
  winInstallerArch
} = require('../tools/local-release.cjs');

test('bumpSemver patches and minors without inventing prerelease math', () => {
  assert.equal(bumpSemver('0.1.10', 'patch'), '0.1.11');
  assert.equal(bumpSemver('0.1.10', 'minor'), '0.2.0');
  assert.equal(bumpSemver('1.9.3', 'minor'), '1.10.0');
  assert.throws(() => bumpSemver('0.1.10-rc.1', 'patch'), /prerelease/i);
  assert.throws(() => bumpSemver('nope', 'patch'), /semver/i);
});

test('winInstallerArch maps node arch to electron-builder arch', () => {
  assert.equal(winInstallerArch('arm64'), 'arm64');
  assert.equal(winInstallerArch('x64'), 'x64');
  assert.equal(winInstallerArch('ia32'), 'x64');
});

test('parseArgs reads platform publish and allow-unsigned', () => {
  assert.deepEqual(parseArgs(['mac']), {
    platform: 'mac',
    publish: false,
    allowUnsigned: false,
    noBump: false
  });
  assert.deepEqual(parseArgs(['win', '--publish', '--allow-unsigned', '--no-bump']), {
    platform: 'win',
    publish: true,
    allowUnsigned: true,
    noBump: true
  });
  assert.throws(() => parseArgs([]), /platform/i);
  assert.throws(() => parseArgs(['linux']), /platform/i);
});

test('rewriteReleaseMarkdown retargets versions and advertises both Windows arches', () => {
  const input = `# MiaOfficeManager v0.1.10

## What's new in 0.1.10

- **Keep this bullet.** Leave the words alone.

| Mac | [\`MiaOfficeManager-0.1.10-mac-universal.dmg\`](https://github.com/MantisWare/miaOfficeManager/releases/latest/download/MiaOfficeManager-0.1.10-mac-universal.dmg) |

<!-- windows -->
**Windows 11 (x64):** [\`MiaOfficeManager-0.1.10-win-x64-setup.exe\`](https://github.com/MantisWare/miaOfficeManager/releases/download/v0.1.10/MiaOfficeManager-0.1.10-win-x64-setup.exe). ARM PCs aren't supported. This build is not yet signed with a Microsoft certificate: when Windows says **Windows protected your PC**, click **More info**, then **Run anyway**.
<!-- /windows -->

[Source code (zip)](https://github.com/MantisWare/miaOfficeManager/archive/refs/tags/v0.1.10.zip)
`;
  const out = rewriteReleaseMarkdown(input, '0.1.10', '0.2.0');
  assert.match(out, /# MiaOfficeManager v0\.2\.0/);
  assert.match(out, /What's new in 0\.2\.0/);
  assert.match(out, /MiaOfficeManager-0\.2\.0-mac-universal\.dmg/);
  assert.match(out, /MiaOfficeManager-0\.2\.0-win-x64-setup\.exe/);
  assert.match(out, /MiaOfficeManager-0\.2\.0-win-arm64-setup\.exe/);
  assert.match(out, /releases\/download\/v0\.2\.0\//);
  assert.match(out, /archive\/refs\/tags\/v0\.2\.0\.zip/);
  assert.doesNotMatch(out, /ARM PCs aren't supported/);
  assert.match(out, /\*\*Keep this bullet\.\*\*/);
  assert.doesNotMatch(out, /0\.1\.10/);
});

test('rewriteReleaseMarkdown is a no-op when versions match', () => {
  const md = '# MiaOfficeManager v1.0.0\n';
  assert.equal(rewriteReleaseMarkdown(md, '1.0.0', '1.0.0'), md);
});
