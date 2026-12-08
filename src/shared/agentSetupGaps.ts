/**
 * Whether a floor teammate still needs Access work: required pack connections
 * missing, or Access half-done / broken (docs/superpowers/specs/2026-12-08-agent-setup-badge-design.md).
 * Pure: no fs, no React.
 */
import type { ConnectionRef } from './agentDefinition';
import { SHOW_MAILBOXES, SHOW_WHATSAPP } from './buildFeatures';
import {
  agentMailboxes,
  grantPaused,
  sendOnlyGrant,
  type MailAccessConfig,
  type MailboxRecord
} from './mailboxes';
import {
  connectorOn,
  usableConnectors,
  type ConnectorConfig
} from './claudeConnectors';
import { quickbooksCapability } from './quickbooks';
import type { AccessSection } from './settingsPlaces';
import type { WhatsAppAccount } from './whatsapp';

export type SetupGapCode =
  | 'required-email'
  | 'email-incomplete'
  | 'mailbox-attention'
  | 'send-only-paused'
  | 'required-whatsapp'
  | 'whatsapp-incomplete'
  | 'required-quickbooks'
  | 'required-connection'
  | 'connector-unusable';

export interface SetupGap {
  code: SetupGapCode;
  /** Access section to open; omitted for WhatsApp (card sits on Access, no section id). */
  section?: AccessSection;
  /** Pack connection id when the gap names a required connection. */
  connectionId?: string;
}

export type SetupGapsConfig = MailAccessConfig & ConnectorConfig & {
  whatsapp?: WhatsAppAccount;
  mailboxes?: MailboxRecord[];
};

export interface SetupGapsOptions {
  /** Pack card connections for this agent (required + optional). */
  connections?: ConnectionRef[];
  /** Roles that read the books get QuickBooks Read only by default. */
  roleReadsBooks?: boolean;
  /** Whether a member is on the team now (send-only pause). */
  present?: (agentId: string) => boolean;
  showMailboxes?: boolean;
  showWhatsApp?: boolean;
}

/** Pack card for a teammate: hire `sourceCard`, else setup id on this office's pack. */
export function packCardForAgent<T>(
  agent: { id: string; sourceCard?: string },
  cardsById: Map<string, T>,
  allCards: Map<string, T>
): T | undefined {
  return cardsById.get(agent.id) ?? (agent.sourceCard ? allCards.get(agent.sourceCard) : undefined);
}

function hasUsableMailbox(cfg: SetupGapsConfig, agentId: string): boolean {
  return agentMailboxes(cfg, agentId).length > 0;
}

function mailboxOf(cfg: SetupGapsConfig, agentId: string): MailboxRecord | undefined {
  const id = agentMailboxes(cfg, agentId)[0];
  return id ? (cfg.mailboxes ?? []).find((m) => m.id === id) : undefined;
}

/**
 * Ordered Access gaps for one agent. Empty means no floor badge.
 * Dedupes by code+connectionId so required-email and email-incomplete do not both show
 * when email is simply off (required-email alone).
 */
export function agentSetupGaps(
  cfg: SetupGapsConfig,
  agentId: string,
  opts: SetupGapsOptions = {}
): SetupGap[] {
  const showMail = opts.showMailboxes ?? SHOW_MAILBOXES;
  const showWa = opts.showWhatsApp ?? SHOW_WHATSAPP;
  const roleReadsBooks = opts.roleReadsBooks === true;
  const required = (opts.connections ?? []).filter((c) => c.required);
  const gaps: SetupGap[] = [];
  const seen = new Set<string>();
  const add = (gap: SetupGap) => {
    const key = `${gap.code}:${gap.connectionId ?? ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    gaps.push(gap);
  };

  if (showMail) {
    const email = cfg.agentCapabilities?.[agentId]?.email;
    const usable = hasUsableMailbox(cfg, agentId);
    const needsEmail = required.some((c) => c.id === 'email') && !usable;
    if (needsEmail) {
      add({ code: 'required-email', section: 'email', connectionId: 'email' });
    }
    // Email on but no live mailbox: half-done Access (not the same as "optional off").
    if (!needsEmail && email?.enabled === true && !usable) {
      add({ code: 'email-incomplete', section: 'email' });
    }
    const box = mailboxOf(cfg, agentId);
    if (box?.status === 'needs-attention') {
      add({ code: 'mailbox-attention', section: 'email' });
    }
    const grant = sendOnlyGrant(cfg, agentId);
    if (grant && grantPaused(cfg, grant.mailbox, opts.present)) {
      add({ code: 'send-only-paused', section: 'email' });
    }
  }

  if (showWa) {
    const waOn = cfg.agentCapabilities?.[agentId]?.whatsapp?.enabled === true;
    const wa = cfg.whatsapp;
    if (required.some((c) => c.id === 'whatsapp') && !(waOn && wa)) {
      add({ code: 'required-whatsapp', connectionId: 'whatsapp' });
    }
    if (waOn && (!wa || wa.status === 'needs-attention')) {
      add({ code: 'whatsapp-incomplete' });
    }
  }

  if (required.some((c) => c.id === 'quickbooks')) {
    const books = quickbooksCapability(cfg.agentCapabilities?.[agentId]?.quickbooks, roleReadsBooks);
    const on = connectorOn(cfg, 'Intuit QuickBooks') || cfg.quickbooksClaude === true;
    if (!books.enabled || !on) {
      add({ code: 'required-quickbooks', section: 'connectors', connectionId: 'quickbooks' });
    }
  }

  for (const c of required) {
    if (c.id === 'email' || c.id === 'whatsapp' || c.id === 'quickbooks') continue;
    // Wishlist ids (calendar, crm, …): gap until a usable connector/integration
    // grant covers them. Without a matching grantable surface, still flag connectors.
    const usable = usableConnectors(cfg, agentId, roleReadsBooks);
    const matched = usable.some((u) => connectionMatchesKey(c.id, u.key));
    if (!matched) add({ code: 'required-connection', section: 'connectors', connectionId: c.id });
  }

  // Connectors listed on the agent that are off or not connected in Settings.
  const caps = cfg.agentCapabilities?.[agentId];
  const list = cfg.claudeConnectors?.list ?? [];
  for (const key of caps?.connectors ?? []) {
    if (!connectorOn(cfg, key)) {
      add({ code: 'connector-unusable', section: 'connectors', connectionId: key });
      continue;
    }
    const row = list.find((x) => x.key === key);
    if (row && row.status !== 'connected') {
      add({ code: 'connector-unusable', section: 'connectors', connectionId: key });
    }
  }

  return gaps;
}

/** Loose match from pack connection id to a Claude connector key. */
function connectionMatchesKey(connectionId: string, key: string): boolean {
  const a = connectionId.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const b = key.toLowerCase().replace(/[^a-z0-9]+/g, '');
  return a.length > 0 && (b.includes(a) || a.includes(b));
}
