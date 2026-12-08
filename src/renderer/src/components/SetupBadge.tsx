import type { CSSProperties, MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { SetupGap } from '@shared/agentSetupGaps';

/**
 * Coral floating "!" by a floor name when Access still needs work
 * (docs/superpowers/specs/2026-12-08-agent-setup-badge-design.md).
 * Same blink language as a broken mailbox post.
 */
export function SetupBadge({
  gaps,
  onOpen,
  style
}: {
  gaps: SetupGap[];
  onOpen: () => void;
  style?: CSSProperties;
}) {
  const { t } = useTranslation();
  if (gaps.length === 0) return null;

  const lines = gaps.map((g) => {
    if (g.code === 'required-connection' || g.code === 'connector-unusable') {
      return t(`studio.setupBadge.${g.code}`, { what: g.connectionId ?? '' });
    }
    return t(`studio.setupBadge.${g.code}`);
  });
  const title = lines.join('\n');
  const label = t('studio.setupBadge.aria', { detail: lines[0] });

  const open = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onOpen();
  };

  return (
    <button
      type="button"
      className="cth-st-blink"
      title={title}
      aria-label={label}
      onClick={open}
      style={{
        position: 'absolute',
        top: -6,
        insetInlineEnd: -2,
        width: 16,
        height: 16,
        padding: 0,
        border: 'none',
        borderRadius: 0,
        background: 'transparent',
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        lineHeight: 0,
        ...style
      }}
    >
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
        <path d="M7 1.2 L12.8 11.4 H1.2 Z" fill="var(--cth-coral-base)" stroke="var(--cth-coral-base)" strokeWidth="1.2" strokeLinejoin="round" />
        <text x="7" y="10" textAnchor="middle" fontFamily="Sora, sans-serif" fontWeight={700} fontSize="7.5" fill="#fff">!</text>
      </svg>
    </button>
  );
}
