/**
 * About dialog opened from the app menu (replaces the sparse system About).
 * Same brand card as Settings → About.
 */
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useDialog } from '@/shell/useDialog';
import { useBackdropClose } from '@/hooks/useBackdropClose';
import { AboutBrandCard } from './AboutBrandCard';
import { PixelButton } from './PixelButton';

export type AboutModalProps = { onClose: () => void };

export const AboutModal = ({ onClose }: AboutModalProps) => {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialog(dialogRef, onClose);
  const backdrop = useBackdropClose(onClose);

  return (
    <div
      {...backdrop}
      style={{
        position: 'fixed', inset: 0, zIndex: 9000,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24,
        background: 'color-mix(in srgb, var(--cth-ink) 28%, transparent)'
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('settings.about.dialogTitle')}
        tabIndex={-1}
        style={{
          width: 'min(420px, 100%)', outline: 'none',
          display: 'flex', flexDirection: 'column', gap: 12
        }}
      >
        <AboutBrandCard size="dialog" />
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <PixelButton variant="primary" size="md" onClick={onClose} autoFocus>
            {t('common.close')}
          </PixelButton>
        </div>
      </div>
    </div>
  );
};
