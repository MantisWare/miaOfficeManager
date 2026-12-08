import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { missingProviders, type EngineReadiness } from '@shared/providerReadiness';
import { providerPreset } from '@shared/agentProvider';

const linkStyle: CSSProperties = {
  border: 'none', background: 'transparent', padding: 0, cursor: 'pointer',
  fontFamily: 'inherit', fontSize: 'inherit', color: 'var(--cth-indigo)', textDecoration: 'underline'
};

/** Names engines that are not configured yet, with a link to Settings → Agents. */
export function EngineNeedConfig({ readiness, style }: { readiness: EngineReadiness | null; style?: CSSProperties }) {
  const { t, i18n } = useTranslation();
  const missing = missingProviders(readiness);
  if (missing.length === 0) return null;
  const names = missing.map((id) => providerPreset(id).label);
  let listed = names.join(', ');
  try { listed = new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(names); } catch { /* join */ }
  const open = (): void => {
    window.dispatchEvent(new CustomEvent('cth:open-settings', { detail: { section: 'Agents' } }));
  };
  return (
    <span style={style}>
      {t('editAgent.needConfig', { names: listed })}{' '}
      <button type="button" onClick={open} style={linkStyle}>{t('editAgent.needConfigLink')}</button>
    </span>
  );
}
