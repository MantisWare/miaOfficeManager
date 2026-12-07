import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BRAND_ICONS, parseAgentIcon, type BrandIconId } from '@shared/agentIcons';
import { Icon, type IconName } from './Icon';

/** Outline icons offered for an agent's name. Each name exists on `Icon`. */
export const STANDARD_AGENT_ICONS = [
  'code', 'terminal', 'book', 'search', 'sparkle', 'ledger',
  'mail', 'clock', 'shield', 'folder', 'web', 'git', 'flag'
] as const satisfies readonly IconName[];

type StandardAgentIcon = (typeof STANDARD_AGENT_ICONS)[number];

function isStandard(name: string): name is StandardAgentIcon {
  return (STANDARD_AGENT_ICONS as readonly string[]).includes(name);
}

/** The mark in front of a name. Unknown or empty ids render nothing. */
export function AgentMark({ id, size = 14 }: { id?: string; size?: number }) {
  const parsed = parseAgentIcon(id);
  if (!parsed) return null;
  if (parsed.kind === 'std') {
    if (!isStandard(parsed.name)) return null;
    return <Icon name={parsed.name} size={size / 16} />;
  }
  return <BrandMark id={parsed.name} size={size} />;
}

function visibleIcon(id: string | undefined): boolean {
  const parsed = parseAgentIcon(id);
  if (!parsed) return false;
  if (parsed.kind === 'std') return isStandard(parsed.name);
  return true;
}

/** Name with its icon in front. The name still truncates when the row is tight. */
export function AgentName({
  name, icon, size = 14, style
}: { name: string; icon?: string; size?: number; style?: CSSProperties }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: visibleIcon(icon) ? 5 : 0, minWidth: 0, maxWidth: '100%', ...style }}>
      {visibleIcon(icon) && (
        <span style={{ display: 'inline-flex', flexShrink: 0 }}><AgentMark id={icon} size={size} /></span>
      )}
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{name}</span>
    </span>
  );
}

export function AgentIconPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { t } = useTranslation();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <PickerGroup label={t('editAgent.icons.standard')}>
        <Choice selected={value === ''} label={t('editAgent.icons.none')} onClick={() => onChange('')}>
          <span style={{ fontSize: 11, fontWeight: 600, padding: '0 4px' }}>{t('editAgent.icons.none')}</span>
        </Choice>
        {STANDARD_AGENT_ICONS.map((name) => {
          const id = `std:${name}`;
          return (
            <Choice key={id} selected={value === id} label={t(`editAgent.icons.${name}`)} onClick={() => onChange(id)}>
              <Icon name={name} size={1} />
            </Choice>
          );
        })}
      </PickerGroup>
      <PickerGroup label={t('editAgent.icons.brands')}>
        {BRAND_ICONS.map((name) => {
          const id = `brand:${name}`;
          return (
            <Choice key={id} selected={value === id} label={t(`editAgent.icons.${name}`)} onClick={() => onChange(id)}>
              <BrandMark id={name} size={22} />
            </Choice>
          );
        })}
      </PickerGroup>
    </div>
  );
}

function PickerGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--cth-ink-3)' }}>{label}</span>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{children}</div>
    </div>
  );
}

function Choice({
  selected, label, onClick, children
}: { selected: boolean; label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={label}
      title={label}
      onClick={onClick}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        height: 28, minWidth: 28, padding: 0, border: 'none', borderRadius: 8, cursor: 'pointer',
        background: selected ? 'var(--cth-neutral-soft)' : 'transparent', color: 'var(--cth-ink)',
        boxShadow: selected ? 'inset 0 0 0 1.5px var(--cth-ink)' : 'inset 0 0 0 1px var(--cth-line)'
      }}
    >
      {children}
    </button>
  );
}

function BrandMark({ id, size }: { id: BrandIconId; size: number }) {
  switch (id) {
    case 'domo':
      return <DomoMark size={size} />;
    default: {
      const unknown: never = id;
      void unknown;
      return null;
    }
  }
}

/** Domo's green creature, chunky enough to read in front of a name. */
function DomoMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="7" cy="6.2" r="3" fill="#8DC63F" />
      <circle cx="17" cy="6.2" r="3" fill="#8DC63F" />
      <ellipse cx="12" cy="13.2" rx="8.2" ry="7.2" fill="#8DC63F" />
      <circle cx="9" cy="12.4" r="1.7" fill="#173018" />
      <circle cx="15" cy="12.4" r="1.7" fill="#173018" />
      <path d="M9.2 15.6c.9 1.1 4.7 1.1 5.6 0" fill="none" stroke="#173018" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
