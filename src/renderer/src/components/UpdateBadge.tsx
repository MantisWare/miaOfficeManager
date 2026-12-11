/**
 * Toolbar version. Always the running version. A click opens the check modal.
 * A dot means a newer release is waiting to download (not already downloading,
 * and not already staged for a restart).
 *
 * Download and restart stay on the shared update actions. A check never
 * installs. Restart is only the button shown once the update is downloaded,
 * and that button uses the one in flight restart guard, so a second click
 * cannot wedge the installer. A signature refusal stays on the manual
 * download. A later check still keeps a staged download.
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { updateWaitingToDownload, type UpdateStatus } from '@shared/updateState';
import { Dialog } from '@/shell/Dialog';
import { PixelButton } from './PixelButton';
import { badgeWords } from './updateWords';
import { UpdateButtons, UpdateDetails, UpdateStatusLine, useUpdates } from './UpdatesSection';

declare const __APP_VERSION__: string;

export function UpdateBadge() {
  const { t } = useTranslation();
  const updates = useUpdates();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Brief, positive "checked, you are current" flash after a MANUAL check that
   *  found no update. Without it a successful check settles silently, which is
   *  indistinguishable from a click that did nothing. */
  const [checkedOk, setCheckedOk] = useState(false);

  const status: UpdateStatus | null = updates.status;
  const waiting = updateWaitingToDownload(status, __APP_VERSION__);
  const words = badgeWords(status, __APP_VERSION__, t);

  useEffect(() => {
    if (!checkedOk) return;
    const timer = setTimeout(() => setCheckedOk(false), 3500);
    return () => clearTimeout(timer);
  }, [checkedOk]);

  const onCheck = useCallback(async () => {
    if (updates.view.action !== 'check' || busy || updates.busy) return;
    setBusy(true);
    try {
      const res = await window.cth.updateCheckNow();
      if (res?.ok) {
        const cur = await window.cth.updateCurrent?.();
        const st = cur?.state;
        if (st === undefined || st === 'not-available' || st === 'idle' || st === 'just-updated') setCheckedOk(true);
      }
    } catch { /* the emitted status carries the failure */ }
    setBusy(false);
  }, [updates.view.action, updates.busy, busy]);

  return (
    <>
      <span style={{ position: 'relative', display: 'inline-flex' }}>
        <button
          type="button"
          className="cth-titlebar-nodrag"
          onClick={() => setOpen(true)}
          title={waiting ? t('updateBadge.updateWaiting') : words.title}
          aria-label={waiting ? t('updateBadge.updateWaiting') : t('updateBadge.idleAria', { v: __APP_VERSION__ })}
          aria-haspopup="dialog"
          aria-expanded={open}
          style={{
            display: 'inline-flex', alignItems: 'center',
            padding: '2px 4px', margin: 0,
            background: 'transparent', border: 'none', borderRadius: 2,
            fontFamily: 'var(--cth-font-ui)', fontSize: 13, lineHeight: '18px',
            color: 'var(--cth-ink-500)', cursor: 'pointer'
          }}
        >
          <span>v{__APP_VERSION__}</span>
        </button>
        {waiting && (
          <span aria-hidden style={{
            position: 'absolute', top: 1, insetInlineEnd: -1,
            width: 7, height: 7, borderRadius: '50%', background: 'var(--cth-coral-base)',
            boxShadow: '0 0 0 2px var(--cth-card)'
          }} />
        )}
      </span>
      {open && (
        <Dialog
          title={t('updatesSection.checkBtn')}
          onClose={() => setOpen(false)}
          width={460}
          zIndex={450}
          footer={updates.view.action === 'check' && updates.view.button ? (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <PixelButton variant="secondary" size="sm" disabled={busy || updates.busy} onClick={() => { void onCheck(); }}>
                {updates.view.button}
              </PixelButton>
            </div>
          ) : updates.view.action !== 'check' && (updates.view.button ?? updates.pending) ? (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <UpdateButtons u={{ ...updates, busy: busy || updates.busy }} />
            </div>
          ) : undefined}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <UpdateStatusLine u={updates} />
            {checkedOk && (
              <div role="status" aria-live="polite" style={{ fontSize: 13, lineHeight: '18px', color: 'var(--cth-ink)' }}>
                <div style={{ fontWeight: 600 }}>{t('updateBadge.latestFlash')}</div>
                <div style={{ marginTop: 4, fontSize: 12, color: 'var(--cth-ink-3)' }}>
                  {t('updateBadge.latestFlashDetail', { v: __APP_VERSION__ })}
                </div>
              </div>
            )}
            <UpdateDetails u={updates} />
          </div>
        </Dialog>
      )}
    </>
  );
}
