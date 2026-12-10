'use strict';

/**
 * Only Mia assigns work (owner, 2026-09-27: "never break this promise").
 * src/shared/handoffRule.ts decides; hive.ts routeMessage applies it.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const R = loadTs('src/shared/handoffRule.ts');
const agents = {
  god: { name: 'Mia', isGod: true },
  pam: { name: 'Pam' },
  erin: { name: 'Erin' },
  prep: { name: 'Prep', isAssistant: true }
};
const peer = (act, from = 'pam', to = 'erin') => R.isPeerAssignment({ from, to, act }, agents, 'god', to);

test('a teammate asking a teammate to do something goes to Mia', () => {
  assert.equal(peer('request'), true);
  assert.equal(peer('propose'), true);
  assert.equal(R.isPeerAssignment({ from: 'pam', to: 'broadcast', act: 'request' }, agents, 'god', 'broadcast'), true);
});

test('questions, answers and results between teammates go straight through', () => {
  for (const act of ['query', 'inform', 'done', 'agree', 'refuse']) assert.equal(peer(act), false, act);
});

test('Mia, the app and messages to Mia are untouched', () => {
  assert.equal(peer('request', 'god', 'erin'), false);
  assert.equal(peer('request', 'scheduler', 'erin'), false);
  assert.equal(peer('request', 'system', 'erin'), false);
  assert.equal(R.isPeerAssignment({ from: 'pam', to: 'mia', act: 'request' }, agents, 'god', 'god'), false);
  assert.equal(peer('request', 'pam', 'pam'), false);
});

test('the rerouted message tells Mia who asked whom', () => {
  const m = R.rerouteToMia({ from: 'pam', to: 'erin', subject: 'Sort support mail', body: 'Please.' }, agents, 'god');
  assert.equal(m.to, 'god');
  assert.equal(m.from, 'pam');
  assert.match(m.subject, /^\[handoff: Pam asked Erin\] Sort support mail$/);
  assert.match(m.body, /Only you assign work outside a manager's own team/);
});

test('a manager may assign inside their own team, and not above it', () => {
  const tree = {
    god: { name: 'Mia', isGod: true },
    nick: { name: 'Evan' },
    creed: { name: 'Jonah', reportsTo: 'nick' },
    lila: { name: 'Lila' }
  };
  assert.equal(R.isPeerAssignment({ from: 'nick', to: 'creed', act: 'request' }, tree, 'god', 'creed'), false);
  assert.equal(R.isPeerAssignment({ from: 'creed', to: 'nick', act: 'request' }, tree, 'god', 'nick'), true);
  assert.equal(R.isPeerAssignment({ from: 'nick', to: 'lila', act: 'propose' }, tree, 'god', 'lila'), true);
  assert.equal(R.isPeerAssignment({ from: 'nick', to: 'creed', act: 'query' }, tree, 'god', 'creed'), false);
});

test('a dropped runaway message is reported to Mia, with no dashes', () => {
  const n = R.hopDropNotice({ from: 'pam', to: 'erin', subject: 'Loop', hops: 13 }, agents);
  assert.match(n.body, /Pam to Erin passed between agents 13 times/);
  assert.doesNotMatch(n.subject + n.body, /[–—]| - /);
});

test('the router applies the rule and tells Mia about hop drops; instructions say so', () => {
  const hive = fs.readFileSync(path.resolve(__dirname, '..', 'src/main/hive.ts'), 'utf8');
  assert.match(hive, /if \(isPeerAssignment\(msg, reg\.agents, godId, resolveTo\(msg\.to\)\)\) \{[\s\S]{0,900}msg = rerouteToMia\(msg, reg\.agents, godId\);/);
  assert.match(hive, /hopDropNotice\(msg, r\.agents\)/);
  assert.match(hive, /Mia assigns work across the office\./);
  assert.match(hive, /you are the only one who assigns work that crosses teams/);
  assert.match(hive, /Any other \\`request\\` from one team member to another is delivered to Mia/);
});

test('the asker hears that its request went to Mia (pre-landing review, 2026-09-27)', () => {
  const hive = fs.readFileSync(path.resolve(__dirname, '..', 'src/main/hive.ts'), 'utf8');
  assert.match(hive, /went to \$\{resolveGodName\(reg\.agents\[godId\]\?\.name\)\}, who assigns work\. To ask a teammate for a fact, use "act": "query"\./);
  const mia = hive.slice(hive.indexOf("'## Schedule requests',"), hive.indexOf("'## Staying cheap',"));
  assert.ok(mia.indexOf("'## Schedule requests',") < mia.indexOf("'## Scheduled runs',"), 'its own section, before scheduled runs');
  assert.match(mia, /it is the one scheduler message you answer/);
});
