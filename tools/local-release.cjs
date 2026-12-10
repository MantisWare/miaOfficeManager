#!/usr/bin/env node
'use strict';

/**
 * Shared helper for publish-mac.sh / publish-win.ps1.
 * See docs/superpowers/specs/2026-12-09-local-publish-scripts-design.md.
 */

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');

function bumpSemver(version, level) {
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+/.test(version)) {
    throw new Error(`expected a semver version, got ${version}`);
  }
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(`refusing to bump prerelease version ${version}; set a clean X.Y.Z first`);
  }
  if (level !== 'patch' && level !== 'minor') {
    throw new Error(`unsupported bump level: ${level}`);
  }
  const [major, minor, patch] = version.split('.').map((n) => Number(n));
  if (level === 'patch') return `${major}.${minor}.${patch + 1}`;
  return `${major}.${minor + 1}.0`;
}

function winInstallerArch(nodeArch) {
  return nodeArch === 'arm64' ? 'arm64' : 'x64';
}

function parseArgs(argv) {
  const args = argv.slice();
  const platform = args.shift();
  if (platform !== 'mac' && platform !== 'win') {
    throw new Error('platform must be mac or win (usage: local-release.cjs <mac|win> [--publish] [--allow-unsigned])');
  }
  let publish = false;
  let allowUnsigned = false;
  let noBump = false;
  for (const a of args) {
    if (a === '--publish') publish = true;
    else if (a === '--allow-unsigned') allowUnsigned = true;
    else if (a === '--no-bump') noBump = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  return { platform, publish, allowUnsigned, noBump };
}

/** Replace the Windows marker block with a dual-arch section for `version`. */
function windowsReleaseSection(version) {
  const x64 = `MiaOfficeManager-${version}-win-x64-setup.exe`;
  const arm = `MiaOfficeManager-${version}-win-arm64-setup.exe`;
  const base = `https://github.com/MantisWare/miaOfficeManager/releases/download/v${version}`;
  return [
    '<!-- windows -->',
    `**Windows 11 (x64):** [\`${x64}\`](${base}/${x64}). **Windows 11 (ARM):** [\`${arm}\`](${base}/${arm}). This build is not yet signed with a Microsoft certificate: when Windows says **Windows protected your PC**, click **More info**, then **Run anyway**.`,
    '<!-- /windows -->'
  ].join('\n');
}

function rewriteReleaseMarkdown(markdown, fromVersion, toVersion) {
  if (fromVersion === toVersion) return markdown;
  let text = String(markdown);
  const winBlock = /<!-- windows -->[\s\S]*?<!-- \/windows -->/;
  if (winBlock.test(text)) {
    text = text.replace(winBlock, windowsReleaseSection(toVersion));
  }
  // Only release tokens: tags (vX.Y.Z), artifact names (-X.Y.Z-), and the
  // what's-new heading. A global replace would rewrite prose such as
  // "On 0.2.5 or older" once the package version reaches that number.
  const escaped = fromVersion.replace(/\./g, '\\.');
  text = text.replace(new RegExp(`v${escaped}(?!\\d)`, 'g'), `v${toVersion}`);
  text = text.replace(new RegExp(`-${escaped}-`, 'g'), `-${toVersion}-`);
  text = text.replace(new RegExp(`(What's new in )${escaped}(?!\\d)`, 'g'), `$1${toVersion}`);
  return text;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJson(file, value) {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...(opts.env ?? {}) },
    shell: opts.shell === true
  });
  if (res.status !== 0) {
    const detail = [res.stdout, res.stderr].filter(Boolean).join('\n').trim();
    throw new Error(`${cmd} ${args.join(' ')} failed (${res.status})${detail ? `\n${detail}` : ''}`);
  }
  return res.stdout;
}

function git(args) {
  return run('git', args);
}

function assertCleanTree() {
  const status = git(['status', '--porcelain']);
  const dirty = status
    .split('\n')
    .map((l) => l.trimEnd())
    .filter(Boolean)
    .filter((l) => !l.endsWith(' dist') && !/\sdist\//.test(l));
  if (dirty.length) {
    throw new Error(`working tree is dirty; commit or stash first:\n${dirty.join('\n')}`);
  }
}

function bumpAndSyncDocs(level) {
  const pkgPath = path.join(ROOT, 'package.json');
  const pkg = readJson(pkgPath);
  const fromVersion = pkg.version;
  if (String(fromVersion).includes('-')) {
    throw new Error(`refusing to bump prerelease version ${fromVersion}; set a clean X.Y.Z first`);
  }
  const toVersion = bumpSemver(fromVersion, level);
  pkg.version = toVersion;
  writeJson(pkgPath, pkg);

  const releasePath = path.join(ROOT, 'docs', 'RELEASE.md');
  const releaseMd = fs.readFileSync(releasePath, 'utf8');
  fs.writeFileSync(releasePath, rewriteReleaseMarkdown(releaseMd, fromVersion, toVersion));

  const notesPath = path.join(ROOT, 'build', 'release-notes.md');
  if (fs.existsSync(notesPath)) {
    // Toast notes are short bullets without version strings today; leave content alone.
  }

  return { fromVersion, toVersion };
}

function runChecks() {
  run('pnpm', ['run', 'check:links']);
  run('pnpm', ['run', 'check:leadins']);
}

function packagePlatform(platform, { publish, allowUnsigned }) {
  const env = { ...process.env };
  if (platform === 'mac') {
    if (publish && !allowUnsigned) env.REQUIRE_DEVELOPER_ID = '1';
    // Prefer keychain identity discovery; never pass an empty CSC_LINK (electron-builder
    // treats that as a path to the repo folder). Keep a real CSC_LINK from .env.signing.
    if (!env.CSC_LINK) delete env.CSC_LINK;
    if (!env.CSC_KEY_PASSWORD) delete env.CSC_KEY_PASSWORD;
  }
  const args = platform === 'mac'
    ? ['electron-builder', '--mac', '--publish', 'never']
    : ['electron-builder', '--win', '--x64', '--arm64', '--publish', 'never'];
  run('pnpm', ['exec', ...args], { env });
}

function artifactGlobs(platform) {
  if (platform === 'mac') {
    return ['*.dmg', '*.zip', '*.blockmap', 'latest-mac.yml'];
  }
  return ['*-win-*-setup.exe', '*-win-*-setup.exe.blockmap', 'latest.yml'];
}

function selectReleaseFiles(names, platform, version) {
  const patterns = artifactGlobs(platform).map((g) => {
    const re = g
      .replace(/\./g, '\\.')
      .replace(/\*/g, '.*');
    return new RegExp(`^${re}$`);
  });
  return names.filter((n) => {
    if (!patterns.some((re) => re.test(n))) return false;
    if (/^latest(-mac|-linux)?\.yml$/.test(n)) return true;
    return n.includes(`-${version}-`);
  });
}

function listDistArtifacts(platform, version) {
  const dist = path.join(ROOT, 'dist');
  if (!fs.existsSync(dist)) return [];
  return selectReleaseFiles(fs.readdirSync(dist), platform, version).map((n) => path.join(dist, n));
}

function writeChecksums(platform, version) {
  const files = listDistArtifacts(platform, version).filter((p) => /\.(dmg|zip|exe)$/.test(p));
  if (!files.length) throw new Error(`no ${platform} installers found in dist/`);
  const lines = [];
  for (const file of files) {
    const out = process.platform === 'win32'
      ? run('powershell.exe', ['-NoProfile', '-Command', `Get-FileHash -Algorithm SHA256 -LiteralPath '${file.replace(/'/g, "''")}' | ForEach-Object { $_.Hash.ToLower() + '  ' + [IO.Path]::GetFileName($_.Path) }`])
      : run('shasum', ['-a', '256', file]);
    const line = out.trim().split('\n').pop().trim();
    // shasum prints "hash  path"; normalize to "hash  basename"
    const hash = line.split(/\s+/)[0];
    lines.push(`${hash}  ${path.basename(file)}`);
  }
  const outName = `SHA256SUMS-${platform}.txt`;
  const outPath = path.join(ROOT, 'dist', outName);
  fs.writeFileSync(outPath, `${lines.join('\n')}\n`);
  return outPath;
}

function ensureGhAuth() {
  run('gh', ['auth', 'status']);
}

function commitPushTagRelease(platform, version, { publish }) {
  if (!publish) return;
  ensureGhAuth();
  const tag = `v${version}`;
  git(['add', 'package.json', 'docs/RELEASE.md']);
  // Only commit if there is a staged change.
  const staged = git(['diff', '--cached', '--name-only']).trim();
  if (staged) {
    git(['commit', '-m', `release: ${tag}`]);
    git(['push']);
  }
  const existingTag = spawnSync('git', ['rev-parse', '-q', '--verify', `refs/tags/${tag}`], {
    cwd: ROOT,
    encoding: 'utf8'
  });
  if (existingTag.status !== 0) {
    git(['tag', '-a', tag, '-m', tag]);
    git(['push', 'origin', tag]);
  } else {
    // Tag already exists locally or was pushed earlier; still push in case remote lacks it.
    spawnSync('git', ['push', 'origin', tag], { cwd: ROOT, encoding: 'utf8' });
  }

  const notes = path.join(ROOT, 'docs', 'RELEASE.md');
  const view = spawnSync('gh', ['release', 'view', tag], { cwd: ROOT, encoding: 'utf8' });
  const prerelease = version.includes('-');
  if (view.status !== 0) {
    const createArgs = ['release', 'create', tag, '--title', tag, '--notes-file', notes];
    if (prerelease) createArgs.push('--prerelease');
    run('gh', createArgs);
  } else {
    const editArgs = ['release', 'edit', tag, '--notes-file', notes];
    if (prerelease) editArgs.push('--prerelease');
    else editArgs.push('--latest');
    run('gh', editArgs);
  }

  const uploads = [
    ...listDistArtifacts(platform, version),
    path.join(ROOT, 'dist', `SHA256SUMS-${platform}.txt`)
  ].filter((p) => fs.existsSync(p));
  if (!uploads.length) throw new Error('nothing to upload');
  run('gh', ['release', 'upload', tag, ...uploads, '--clobber']);
}

function runRelease(options) {
  const { platform, publish, allowUnsigned, noBump } = options;
  assertCleanTree();
  let toVersion;
  if (noBump) {
    toVersion = readJson(path.join(ROOT, 'package.json')).version;
    console.log(`version ${toVersion} (no bump)`);
  } else {
    const level = publish ? 'minor' : 'patch';
    ({ toVersion } = bumpAndSyncDocs(level));
    console.log(`version ${toVersion} (${level} bump)`);
  }
  runChecks();
  // Build uses electron-vite via package scripts first for parity with dist:* scripts.
  run('pnpm', ['run', 'build']);
  packagePlatform(platform, { publish, allowUnsigned });
  writeChecksums(platform, toVersion);
  const artifacts = listDistArtifacts(platform, toVersion);
  console.log(`artifacts:\n${artifacts.map((p) => `  ${p}`).join('\n')}`);
  commitPushTagRelease(platform, toVersion, { publish });
  if (publish) console.log(`published ${platform} assets to v${toVersion}`);
  else console.log(`built ${platform} v${toVersion} (not published)`);
  return toVersion;
}

function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  runRelease(opts);
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

module.exports = {
  bumpSemver,
  rewriteReleaseMarkdown,
  parseArgs,
  winInstallerArch,
  windowsReleaseSection,
  selectReleaseFiles,
  runRelease,
  main
};
