'use strict';

/**
 * A launch opens at most the default office width (1440), and smaller when
 * the display is. During setup the height is the display's own, so a tall
 * screen fits the step without a scroll. The office itself stays at most
 * 900 tall. It used to maximize on every launch, which on a large screen
 * left the setup wizard's steps at the left edge and its card in the middle.
 * The window has no maximum size, so the green button still fills the screen.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const main = fs.readFileSync(path.resolve(__dirname, '../src/main/index.ts'), 'utf8');
const win = main.slice(main.indexOf('function launchBounds('), main.indexOf('function createWindow(): BrowserWindow {') + main.slice(main.indexOf('function createWindow(): BrowserWindow {')).indexOf('win.webContents.setWindowOpenHandler'));

test('a launch is capped at the default size and is not maximized; maximize stays available', () => {
  // Value: protects=a large display opens the wizard at a normal size; fails_when=ready-to-show maximizes again, or the window cannot be maximized; why_new=owner 2026-12-07, wizard steps sat left of a centered card; seam=source pin
  assert.match(win, /Math\.min\(geom\?\.width \?\? DEFAULT_WIN\.width, DEFAULT_WIN\.width\)/);
  assert.match(win, /setup = readConfig\(\)\.onboardingComplete !== true/);
  assert.match(win, /const officeHeight = Math\.min\(geom\?\.height \?\? DEFAULT_WIN\.height, DEFAULT_WIN\.height\)/);
  assert.match(win, /const height = setup \? Number\.POSITIVE_INFINITY : officeHeight/);
  assert.match(win, /const opening = launchBounds\(geom\)/);
  assert.match(win, /win\.once\('ready-to-show', \(\) => \{\s*win\.show\(\);\s*\}\);/);
  assert.doesNotMatch(win, /win\.maximize\(\)/);
  assert.doesNotMatch(win, /maxWidth:/);
  assert.doesNotMatch(win, /maxHeight:/);
  // A maximized or full screen rect is still not saved as the restore size.
  assert.match(win, /const unsized = \(\): boolean => win\.isDestroyed\(\) \|\| win\.isMinimized\(\) \|\| win\.isMaximized\(\) \|\| win\.isFullScreen\(\);/);
  assert.match(win, /persist\.setKv\('window\.bounds', win\.getBounds\(\)\)/);
});
