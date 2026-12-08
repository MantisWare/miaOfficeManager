/**
 * Settings → About: who makes the app. Mirrors the floor marks and the macOS
 * About panel — MantisWare, Waldo Marais, the product site and the source repo.
 */
import { useTranslation } from 'react-i18next';
import {
  APP_NAME, COPYRIGHT, CREDITS, PRODUCT_URL,
  PROGRAM_MARK, PROGRAM_URL
} from '@shared/appName';
import { REPO_URL } from '@shared/updateState';
import { groupName, hint, panelStyle } from './fieldText';
import { PixelButton } from './PixelButton';

declare const __APP_VERSION__: string;

export const AboutSettings = () => {
  const { t } = useTranslation();
  const open = (url: string) => () => { void window.cth.openExternal(url); };

  return (
    <div style={{ ...panelStyle, gap: 14, padding: '16px 18px' }}>
      <div>
        <h3 style={groupName}>{APP_NAME}</h3>
        <div style={{ marginTop: 4, fontFamily: 'var(--cth-font-mono)', fontSize: 13, fontWeight: 600, color: 'var(--cth-ink-2)' }}>
          v{__APP_VERSION__}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--cth-ink)' }}>{CREDITS}</div>
        <div style={{ ...hint, margin: 0 }}>{COPYRIGHT}</div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <PixelButton variant="secondary" size="sm" onClick={open(PROGRAM_URL)}>
          {PROGRAM_MARK}
        </PixelButton>
        <PixelButton variant="secondary" size="sm" onClick={open(PRODUCT_URL)}>
          miaofficemanager.com
        </PixelButton>
        <PixelButton variant="secondary" size="sm" onClick={open(REPO_URL)}>
          {t('settingsHero.starOnGitHub')}
        </PixelButton>
      </div>

      <p style={{ ...hint, margin: 0 }}>{t('settings.about.license')}</p>
    </div>
  );
};
