'use strict';

/**
 * Floor setup badge: required pack connections and incomplete Access
 * (docs/superpowers/specs/2026-12-08-agent-setup-badge-design.md).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const { agentSetupGaps, packCardForAgent } = loadTs('src/shared/agentSetupGaps.ts');

const mailbox = { id: 'hello', address: 'hello@example.com', provider: 'other', status: 'connected', imap: {}, smtp: {} };
const broken = { ...mailbox, id: 'broke', address: 'broke@example.com', status: 'needs-attention', statusReason: 'bad password' };

test('required email missing lights required-email; optional-only does not', () => {
  // Value: protects=the floor stays quiet when email is optional; fails_when=every hire without mail gets a badge; why_new=setup badge; seam=none
  const cfg = { mailboxes: [mailbox], agentCapabilities: {} };
  assert.deepEqual(
    agentSetupGaps(cfg, 'pam', { connections: [{ id: 'email', required: true }], showMailboxes: true, showWhatsApp: false }).map((g) => g.code),
    ['required-email']
  );
  assert.deepEqual(
    agentSetupGaps(cfg, 'pam', { connections: [{ id: 'email', required: false }], showMailboxes: true, showWhatsApp: false }),
    []
  );
});

test('usable mailbox clears required email', () => {
  // Value: protects=a configured inbox clears the badge; fails_when=satisfied Access still warns; why_new=setup badge; seam=none
  const cfg = {
    mailboxes: [mailbox],
    agentCapabilities: { pam: { email: { enabled: true, mailboxes: ['hello'], send: false } } }
  };
  assert.deepEqual(
    agentSetupGaps(cfg, 'pam', { connections: [{ id: 'email', required: true }], showMailboxes: true, showWhatsApp: false }),
    []
  );
});

test('email enabled without a live mailbox is incomplete', () => {
  // Value: protects=half-done Access shows even when not required; fails_when=enabled-with-empty-list is silent; why_new=setup badge; seam=none
  const cfg = {
    mailboxes: [mailbox],
    agentCapabilities: { pam: { email: { enabled: true, mailboxes: [], send: false } } }
  };
  assert.deepEqual(
    agentSetupGaps(cfg, 'pam', { connections: [], showMailboxes: true, showWhatsApp: false }).map((g) => g.code),
    ['email-incomplete']
  );
  const gone = {
    mailboxes: [mailbox],
    agentCapabilities: { pam: { email: { enabled: true, mailboxes: ['removed'], send: false } } }
  };
  assert.deepEqual(
    agentSetupGaps(gone, 'pam', { connections: [], showMailboxes: true, showWhatsApp: false }).map((g) => g.code),
    ['email-incomplete']
  );
});

test('mailbox needs-attention adds mailbox-attention', () => {
  // Value: protects=broken login shows on the desk as well as the post; fails_when=only the channel tag warns; why_new=setup badge; seam=none
  const cfg = {
    mailboxes: [broken],
    agentCapabilities: { pam: { email: { enabled: true, mailboxes: ['broke'], send: false } } }
  };
  assert.deepEqual(
    agentSetupGaps(cfg, 'pam', { connections: [{ id: 'email', required: true }], showMailboxes: true, showWhatsApp: false }).map((g) => g.code),
    ['mailbox-attention']
  );
});

test('send-only paused when nobody reads the mailbox', () => {
  // Value: protects=paused send-only is visible on the sender; fails_when=paused grants are silent on the floor; why_new=setup badge; seam=none
  const cfg = {
    mailboxes: [mailbox],
    agentCapabilities: {
      ryan: { sendOnly: { mailbox: 'hello', sending: 'approval' } }
      // nobody holds hello
    }
  };
  assert.deepEqual(
    agentSetupGaps(cfg, 'ryan', { connections: [], showMailboxes: true, showWhatsApp: false }).map((g) => g.code),
    ['send-only-paused']
  );
});

test('WhatsApp incomplete when enabled without a connected account', () => {
  // Value: protects=WhatsApp half-done shows; fails_when=enabled-without-account is silent; why_new=setup badge; seam=none
  const cfg = { agentCapabilities: { ana: { whatsapp: { enabled: true } } } };
  assert.deepEqual(
    agentSetupGaps(cfg, 'ana', { connections: [], showMailboxes: false, showWhatsApp: true }).map((g) => g.code),
    ['whatsapp-incomplete']
  );
});

test('packCardForAgent prefers sourceCard then setup id', () => {
  // Value: protects=hires and setup members resolve the same card map Profile uses; fails_when=sourceCard is ignored; why_new=setup badge; seam=none
  const cardsById = new Map([['pam', { connections: [{ id: 'email', required: true }] }]]);
  const allCards = new Map([['pro-services/kelly', { connections: [{ id: 'email', required: true }] }]]);
  assert.equal(packCardForAgent({ id: 'pam' }, cardsById, allCards)?.connections[0].id, 'email');
  assert.equal(
    packCardForAgent({ id: 'hire-1', sourceCard: 'pro-services/kelly' }, cardsById, allCards)?.connections[0].id,
    'email'
  );
});
