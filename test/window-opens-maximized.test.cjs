'use strict';

/**
 * During setup a launch stays at most the default office width (1440) and uses
 * the display's height so the wizard fits. After setup, the owner's last size,
 * position and maximized flag come back from kv `window.bounds`. A large
 * display used to maximize on every launch, which left the setup steps at the
 * left edge and its card in the middle. The window has no maximum size, so the
 * green button still fills the screen.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const main = fs.readFileSync(path.resolve(__dirname, '../src/main/index.ts'), 'utf8');
const win = main.slice(main.indexOf('function launchBounds('), main.indexOf('function createWindow(): BrowserWindow {') + main.slice(main.indexOf('function createWindow(): BrowserWindow {')).indexOf('win.webContents.setWindowOpenHandler'));

test('setup caps launch size; after setup the last size and maximized state return', () => {
  // Value: protects=wizard stays a normal width; office reopens where the owner left it; fails_when=every launch caps to DEFAULT_WIN again, or maximized is never saved; why_new=owner 2026-12-08, size kept resetting; seam=source pin
  assert.match(win, /setup = readConfig\(\)\.onboardingComplete !== true/);
  assert.match(win, /const width = setup \? Math\.min\(rawW, DEFAULT_WIN\.width\) : rawW/);
  assert.match(win, /const height = setup \? Number\.POSITIVE_INFINITY : rawH/);
  assert.match(win, /const maximized = !setup && geom\?\.maximized === true/);
  assert.match(win, /const opening = launchBounds\(geom\)/);
  assert.match(win, /if \(opening\.maximized\) win\.maximize\(\)/);
  assert.match(win, /win\.show\(\)/);
  assert.doesNotMatch(win, /maxWidth:/);
  assert.doesNotMatch(win, /maxHeight:/);
  // Maximized stores the normal rect; full screen is skipped.
  assert.match(win, /win\.isFullScreen\(\)/);
  assert.match(win, /win\.getNormalBounds\(\)/);
  assert.match(win, /persist\.setKv\('window\.bounds', \{ \.\.\.rect, maximized \}\)/);
  assert.match(win, /win\.on\('maximize', saveBounds\)/);
  assert.match(win, /win\.on\('unmaximize', saveBounds\)/);
});
