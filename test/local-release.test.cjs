'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  bumpSemver,
  rewriteReleaseMarkdown,
  parseArgs,
  winInstallerArch,
  selectReleaseFiles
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

**On 0.2.5 or older?** Those versions stay on that sentence.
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
  assert.match(out, /On 0\.2\.5 or older/);
});

test('rewriteReleaseMarkdown does not rewrite a historical version sentence', () => {
  const input = '# MiaOfficeManager v0.2.5\n\n## What\'s new in 0.2.5\n\n**On 0.2.5 or older?** Stay.\n\n[`MiaOfficeManager-0.2.5-mac-universal.dmg`](https://github.com/MantisWare/miaOfficeManager/archive/refs/tags/v0.2.5.zip)\n';
  const out = rewriteReleaseMarkdown(input, '0.2.5', '0.2.6');
  assert.match(out, /# MiaOfficeManager v0\.2\.6/);
  assert.match(out, /What's new in 0\.2\.6/);
  assert.match(out, /MiaOfficeManager-0\.2\.6-mac-universal\.dmg/);
  assert.match(out, /tags\/v0\.2\.6\.zip/);
  assert.match(out, /On 0\.2\.5 or older/);
});

test('selectReleaseFiles keeps this version and drops leftovers in dist', () => {
  const names = [
    'MiaOfficeManager-0.1.10-mac-universal.dmg',
    'MiaOfficeManager-0.1.9-mac-universal.dmg',
    'MiaOfficeManager-0.1.10-mac-universal.zip',
    'MiaOfficeManager-0.1.10-mac-universal.dmg.blockmap',
    'MiaOfficeManager-0.1.9-mac-universal.zip.blockmap',
    'latest-mac.yml',
    'latest.yml',
    'MiaOfficeManager-0.1.10-win-x64-setup.exe',
    'builder-debug.yml'
  ];
  assert.deepEqual(selectReleaseFiles(names, 'mac', '0.1.10').sort(), [
    'MiaOfficeManager-0.1.10-mac-universal.dmg',
    'MiaOfficeManager-0.1.10-mac-universal.dmg.blockmap',
    'MiaOfficeManager-0.1.10-mac-universal.zip',
    'latest-mac.yml'
  ].sort());
  assert.deepEqual(selectReleaseFiles([
    'MiaOfficeManager-0.1.10-win-x64-setup.exe',
    'MiaOfficeManager-0.1.10-win-arm64-setup.exe',
    'MiaOfficeManager-0.1.9-win-x64-setup.exe',
    'MiaOfficeManager-0.1.10-win-x64-setup.exe.blockmap',
    'latest.yml',
    'latest-mac.yml'
  ], 'win', '0.1.10').sort(), [
    'MiaOfficeManager-0.1.10-win-arm64-setup.exe',
    'MiaOfficeManager-0.1.10-win-x64-setup.exe',
    'MiaOfficeManager-0.1.10-win-x64-setup.exe.blockmap',
    'latest.yml'
  ].sort());
});

test('rewriteReleaseMarkdown is a no-op when versions match', () => {
  const md = '# MiaOfficeManager v1.0.0\n';
  assert.equal(rewriteReleaseMarkdown(md, '1.0.0', '1.0.0'), md);
});
