'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const root = path.resolve(__dirname, '..');
const { validateOfficePack, mergeWithCore } = loadTs('src/shared/officePack.ts');
const { assignedSkills, CREATION_SKILL_IDS } = loadTs('src/shared/skillCatalog.ts');
const { levelFor } = loadTs('src/shared/agentDefinition.ts');
const { mcpIntegrationsFor } = loadTs('src/shared/integrations.ts');

const readPack = (name) => JSON.parse(fs.readFileSync(path.join(root, 'resources/packs', `${name}.json`), 'utf8'));
const pack = (name) => {
  const res = validateOfficePack(readPack(name), 'bundled');
  assert.equal(res.ok, true, res.errors.join('; '));
  return res.pack;
};
const merged = (name) => mergeWithCore(pack(name), pack('core'));
const agent = (team, id) => team.agents.find((item) => item.id === id);
const AGGREGATORS = ['buffer', 'hootsuite', 'later'];

test('Marketing gets the creation skills, and a shop does not start queueing', () => {
  const growth = agent(merged('marketing-growth'), 'ryan');
  assert.deepEqual(assignedSkills(undefined, growth), [...CREATION_SKILL_IDS]);
  assert.equal(assignedSkills([], growth).length, 0, 'an empty saved list stays empty');
  const social = merged('social-media');
  const marketing = agent(social, 'ryan');
  assert.deepEqual(assignedSkills(undefined, marketing), [...CREATION_SKILL_IDS]);
  assert.equal(levelFor(marketing, 'social.post'), 'off');
  assert.equal(marketing.tools.some((tool) => tool.capability === 'social.post'), false);
});

test('Operations queues, and Quality and Finance do not', () => {
  const social = merged('social-media');
  const operations = agent(social, 'noah');
  const quality = agent(social, 'creed');
  const finance = agent(social, 'oscar');
  assert.ok(assignedSkills(undefined, operations).includes('content-deploy'));
  assert.equal(levelFor(operations, 'social.post'), 'ask');
  assert.deepEqual(operations.connections.map((item) => item.id).sort(), [...AGGREGATORS].sort());
  for (const seat of [quality, finance]) {
    const skills = assignedSkills(undefined, seat);
    assert.equal(skills.includes('content-deploy'), false, seat.id);
    assert.equal(skills.some((id) => CREATION_SKILL_IDS.includes(id)), false, seat.id);
    assert.equal(seat.connections.some((item) => AGGREGATORS.includes(item.id)), false, seat.id);
  }
  const granted = { agentCapabilities: { noah: { integrations: { buffer: 'change' } }, oscar: { integrations: { buffer: 'change' } } } };
  const record = { id: 'buffer', kind: 'mcp', authType: 'bearer', enabled: true, hasSecret: false };
  assert.deepEqual(mcpIntegrationsFor(granted, 'noah', [record]), []);
  assert.deepEqual(mcpIntegrationsFor(granted, 'noah', [{ ...record, hasSecret: true }]), ['buffer']);
  assert.deepEqual(mcpIntegrationsFor({ agentCapabilities: {} }, 'oscar', [{ ...record, hasSecret: true }]), []);
});

test('an assigned list copies those skills and drops one the agent lost', async (t) => {
  const { HiveManager } = loadTs('src/main/hive.ts');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'md-skill-catalog-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const source = path.join(home, 'skills');
  for (const id of ['capabilities', 'content-brief', 'content-deploy', 'weekly-report']) {
    fs.mkdirSync(path.join(source, id), { recursive: true });
    fs.writeFileSync(path.join(source, id, 'SKILL.md'), id);
  }
  const hive = new HiveManager(() => path.join(home, 'office'));
  const cwd = path.join(home, 'work');
  fs.mkdirSync(cwd, { recursive: true });
  const first = await hive.ensureAgent(
    { id: 'ryan', name: 'Sofia', provider: 'claude', cwd },
    {
      skillsDir: source,
      skillIds: ['content-brief', 'house-voice'],
      customSkills: [{ id: 'house-voice', title: 'House voice', body: 'Short sentences.' }],
      knownCustomIds: ['house-voice', 'old-voice'],
      contentTools: { imageCommand: 'echo still' }
    }
  );
  const dir = path.join(first.env.AGENT_DIR, '.claude', 'skills');
  assert.equal(fs.readFileSync(path.join(dir, 'capabilities', 'SKILL.md'), 'utf8'), 'capabilities');
  assert.equal(fs.readFileSync(path.join(dir, 'content-brief', 'SKILL.md'), 'utf8'), 'content-brief');
  assert.equal(fs.existsSync(path.join(dir, 'content-deploy')), false);
  assert.equal(fs.existsSync(path.join(dir, 'weekly-report')), false);
  assert.match(fs.readFileSync(path.join(dir, 'house-voice', 'SKILL.md'), 'utf8'), /Short sentences/);
  assert.equal(first.env.CONTENT_IMAGE_COMMAND, 'echo still');
  fs.mkdirSync(path.join(dir, 'content-deploy'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'old-voice'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'custom-report'), { recursive: true });
  await hive.ensureAgent(
    { id: 'ryan', name: 'Sofia', provider: 'claude', cwd },
    { skillsDir: source, skillIds: ['content-brief'], customSkills: [], knownCustomIds: ['house-voice', 'old-voice'] }
  );
  assert.equal(fs.existsSync(path.join(dir, 'content-deploy')), false);
  assert.equal(fs.existsSync(path.join(dir, 'house-voice')), false);
  assert.equal(fs.existsSync(path.join(dir, 'old-voice')), false);
  assert.equal(fs.existsSync(path.join(dir, 'custom-report')), true, 'a folder the catalog does not know stays');
});

test('Connections shows a skill with a book and a known MCP connect without an address', () => {
  const skills = fs.readFileSync(path.join(root, 'src/renderer/src/components/OfficeSkillList.tsx'), 'utf8');
  const registry = fs.readFileSync(path.join(root, 'src/renderer/src/components/IntegrationsRegistry.tsx'), 'utf8');
  const access = fs.readFileSync(path.join(root, 'src/renderer/src/components/CapabilitiesTab.tsx'), 'utf8');
  assert.match(skills, /name="book"/);
  assert.match(skills, /catalog\.who/);
  assert.match(skills, /source === 'custom' \? \([\s\S]*catalog\.remove/);
  assert.match(registry, /name="mcp"/);
  assert.match(registry, /catalog\.connect/);
  assert.match(registry, /hideEndpoint \? null : \([\s\S]*integrations\.baseUrl/);
  assert.match(access, /name="book"|PersonSkills/);
  assert.match(access, /name="mcp"/);
});
