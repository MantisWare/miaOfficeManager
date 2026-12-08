/**
 * Shared About artwork: mark, lockup, slogan and house credits. Used by
 * Settings → About and the About dialog from the app menu.
 */
import { type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import {
  APP_NAME, AUTHOR_TITLE, COPYRIGHT, PRODUCT_URL,
  PROGRAM_MARK, PROGRAM_URL, SLOGAN, TAGLINE
} from '@shared/appName';
import { REPO_URL } from '@shared/updateState';
import { PixelButton } from './PixelButton';
import markLight from '@brandkit/logo/mark/mark-light.svg?url';
import markDark from '@brandkit/logo/mark/mark-dark.svg?url';
import lockupLight from '@brandkit/logo/lockup/miaofficemanager-lockup-horizontal-light.svg?url';
import lockupDark from '@brandkit/logo/lockup/miaofficemanager-lockup-horizontal-dark.svg?url';

declare const __APP_VERSION__: string;

const linkBtn: CSSProperties = {
  padding: 0, border: 'none', background: 'transparent', cursor: 'pointer',
  fontFamily: 'var(--cth-font-ui)', fontSize: 12, lineHeight: '18px', fontWeight: 600,
  color: 'var(--cth-blue-text)', textDecoration: 'underline', textUnderlineOffset: 2
};

export type AboutBrandCardProps = {
  /** Compact for Settings; roomier for the About dialog. */
  size?: 'settings' | 'dialog';
};

export const AboutBrandCard = ({ size = 'settings' }: AboutBrandCardProps) => {
  const { t } = useTranslation();
  const dialog = size === 'dialog';
  const open = (url: string) => () => { void window.cth.openExternal(url); };

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center',
      gap: dialog ? 18 : 14,
      padding: dialog ? '28px 32px 24px' : '22px 20px 18px',
      borderRadius: 'var(--cth-r-xl)',
      background: 'var(--cth-card)',
      boxShadow: 'inset 0 0 0 1px var(--cth-line)',
      position: 'relative', overflow: 'hidden'
    }}>
      {/* Soft glass glow behind the mark — Mia's pane, not decoration for its own sake. */}
      <div aria-hidden style={{
        position: 'absolute', top: dialog ? 18 : 10, left: '50%', transform: 'translateX(-50%)',
        width: dialog ? 120 : 96, height: dialog ? 120 : 96, borderRadius: '50%',
        background: 'color-mix(in srgb, var(--cth-blue) 18%, transparent)',
        filter: 'blur(28px)', pointerEvents: 'none'
      }} />

      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
        <img className="cth-lockup-light" src={markLight} alt="" width={dialog ? 56 : 44} height={dialog ? 56 : 44} />
        <img className="cth-lockup-dark" src={markDark} alt="" width={dialog ? 56 : 44} height={dialog ? 56 : 44} />
        <img
          className="cth-lockup-light"
          src={lockupLight}
          alt={APP_NAME}
          style={{ height: dialog ? 28 : 24, width: 'auto' }}
        />
        <img
          className="cth-lockup-dark"
          src={lockupDark}
          alt={APP_NAME}
          style={{ height: dialog ? 28 : 24, width: 'auto' }}
        />
        <div style={{
          fontFamily: 'var(--cth-font-mono)', fontSize: 12, fontWeight: 600,
          color: 'var(--cth-ink-3)', letterSpacing: '0.02em'
        }}>
          v{__APP_VERSION__}
        </div>
      </div>

      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 6, maxWidth: 340 }}>
        <div style={{
          fontFamily: 'var(--cth-font-ui)', fontSize: dialog ? 20 : 17, fontWeight: 600,
          lineHeight: 1.25, color: 'var(--cth-ink)', letterSpacing: '-0.02em'
        }}>
          {SLOGAN}
        </div>
        <div style={{
          fontSize: dialog ? 14 : 13, lineHeight: 1.45, fontWeight: 500, color: 'var(--cth-ink-2)'
        }}>
          {TAGLINE}
        </div>
        <div style={{ fontSize: 12, lineHeight: 1.4, color: 'var(--cth-ink-3)', marginTop: 2 }}>
          {t('settings.about.productBy', { house: PROGRAM_MARK, author: AUTHOR_TITLE })}
        </div>
      </div>

      <div style={{ position: 'relative', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
        <PixelButton variant="secondary" size="sm" onClick={open(PROGRAM_URL)}>{PROGRAM_MARK}</PixelButton>
        <PixelButton variant="secondary" size="sm" onClick={open(PRODUCT_URL)}>miaofficemanager.com</PixelButton>
        <PixelButton variant="secondary" size="sm" onClick={open(REPO_URL)}>{t('settingsHero.starOnGitHub')}</PixelButton>
      </div>

      <div style={{
        position: 'relative', display: 'flex', flexWrap: 'wrap', justifyContent: 'center',
        gap: 10, alignItems: 'center', paddingTop: 4,
        borderTop: '1px solid var(--cth-line)', width: '100%', marginTop: 2
      }}>
        <span style={{ fontSize: 11, color: 'var(--cth-ink-3)' }}>{COPYRIGHT}</span>
        <span style={{ fontSize: 11, color: 'var(--cth-ink-3)' }}>·</span>
        <button type="button" style={linkBtn} onClick={open(`${REPO_URL}/blob/main/LICENSE`)}>
          {t('settings.about.mit')}
        </button>
      </div>
    </div>
  );
};
