#!/usr/bin/env node
'use strict';
/**
 * pnpm's hoisted linker symlinks node_modules/.bin at the package file. A bin
 * published without the execute bit (electron-rebuild, electron-vite) then
 * fails with EACCES. npm never hits this: its .bin entries are wrappers.
 * No-op on Windows, where the bins are .cmd shims.
 */
const { chmodSync, lstatSync, readdirSync, realpathSync, statSync } = require('node:fs');
const { join } = require('node:path');

if (process.platform === 'win32') process.exit(0);

const binDir = join(__dirname, '..', 'node_modules', '.bin');
let names;
try {
  names = readdirSync(binDir);
} catch {
  process.exit(0);
}

for (const name of names) {
  const link = join(binDir, name);
  try {
    if (!lstatSync(link).isSymbolicLink()) continue;
    const target = realpathSync(link);
    const mode = statSync(target).mode;
    if ((mode & 0o111) !== 0) continue;
    chmodSync(target, mode | 0o755);
  } catch {
    // A single unreadable bin must not hide the electron-rebuild failure.
  }
}
