import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { HIREABLE_CAST, type OfficeCharacterName } from '@/scene/office/cast';
import { PersonAvatar } from '@/scene/office/props';

export interface OrgTreeNode {
  id: string;
  name: string;
  role: string;
  reportsTo?: string;
}

const asCast = (id: string): OfficeCharacterName | undefined =>
  HIREABLE_CAST.some((member) => member.name === id) ? id as OfficeCharacterName : undefined;

/**
 * The reporting line the owner is about to create. Mia is the root.
 * Nodes are already re-parented for whoever is still checked.
 */
export function OrgTreePreview({ godName, nodes }: { godName: string; nodes: OrgTreeNode[] }) {
  const { t } = useTranslation();
  const childrenOf = (id: string): OrgTreeNode[] =>
    nodes.filter((node) => (node.reportsTo ?? 'god') === id);

  const row = (id: string, name: string, role: string, reports: number, god: boolean): JSX.Element => (
    <div style={personRow}>
      <PersonAvatar
        who={{ id, name, character: god ? 'mia' : asCast(id), description: role, isGod: god }}
        size={28}
      />
      <span style={personText}>
        <span style={personName}>{name}</span>
        <span style={personRole}>{role}</span>
      </span>
      {reports > 0 && <span style={reportCount}>{t('onboarding.team.reports', { count: reports })}</span>}
    </div>
  );

  const branch = (id: string, name: string, role: string, god: boolean): JSX.Element => {
    const kids = childrenOf(id);
    return (
      <li key={id} style={branchItem}>
        {row(id, name, role, kids.length, god)}
        {kids.length > 0 && (
          <ul style={branchList}>
            {kids.map((kid) => branch(kid.id, kid.name, kid.role, false))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <section aria-label={t('onboarding.team.orgTitle')} style={panel}>
      <div style={heading}>{t('onboarding.team.orgTitle')}</div>
      <p style={hint}>{t('onboarding.team.orgHint', { godName })}</p>
      <ul style={rootList}>
        {branch('god', godName, t('onboarding.team.orgMiaRole'), true)}
      </ul>
    </section>
  );
}

const panel: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  minWidth: 0
};

const heading: CSSProperties = {
  fontSize: 14,
  lineHeight: '20px',
  fontWeight: 600,
  color: 'var(--cth-ink-900)'
};

const hint: CSSProperties = {
  margin: 0,
  fontSize: 13,
  lineHeight: '18px',
  color: 'var(--cth-ink-500)'
};

const rootList: CSSProperties = {
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: 8
};

const branchList: CSSProperties = {
  listStyle: 'none',
  margin: '8px 0 0',
  padding: '0 0 0 18px',
  borderLeft: '1px solid var(--cth-line)',
  display: 'flex',
  flexDirection: 'column',
  gap: 8
};

const branchItem: CSSProperties = { minWidth: 0 };

const personRow: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  minWidth: 0
};

const personText: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  flex: 1
};

const personName: CSSProperties = {
  fontSize: 14,
  lineHeight: '18px',
  color: 'var(--cth-ink-900)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap'
};

const personRole: CSSProperties = {
  fontSize: 12,
  lineHeight: '16px',
  color: 'var(--cth-ink-500)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap'
};

const reportCount: CSSProperties = {
  flexShrink: 0,
  fontSize: 12,
  lineHeight: '16px',
  color: 'var(--cth-ink-500)'
};
