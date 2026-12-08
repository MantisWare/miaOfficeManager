import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DesktopStatus } from '@shared/agentDesktop';
import { useStore } from '@/store/store';
import { PixelButton } from '../PixelButton';

const emptyStatus = (agentId: string): DesktopStatus => ({
  agentId,
  dockerOk: true,
  phase: 'stopped',
  detail: 'Desktop is off.',
  mode: 'watch',
  canTakeControl: false,
  takeControlBlock: null,
  runningCount: 0,
  cap: 2
});

export const DesktopPreview = ({ agentId }: { agentId: string }) => {
  const { t } = useTranslation();
  const [status, setStatus] = useState<DesktopStatus>(() => emptyStatus(agentId));
  const [src, setSrc] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let alive = true;
    const pull = () => {
      void window.cth.computer.status(agentId).then((next) => { if (alive) setStatus(next); }).catch(() => {});
    };
    pull();
    const id = window.setInterval(pull, 2000);
    return () => { alive = false; window.clearInterval(id); };
  }, [agentId]);

  useEffect(() => {
    void window.cth.computer.watch(agentId, true);
    return () => { void window.cth.computer.watch(agentId, false); };
  }, [agentId]);

  useEffect(() => {
    if (status.phase !== 'running') {
      setSrc(null);
      return;
    }
    let alive = true;
    const tick = () => {
      void window.cth.computer.frame(agentId).then((frame) => {
        if (!alive || frame.ok !== true || !frame.pngBase64) return;
        setSrc(`data:image/png;base64,${frame.pngBase64}`);
      }).catch(() => {});
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => { alive = false; window.clearInterval(id); };
  }, [agentId, status.phase]);

  const start = () => {
    setPending(true);
    void window.cth.computer.ensure(agentId)
      .then((next) => setStatus(next))
      .catch(() => {})
      .finally(() => setPending(false));
  };

  const shown = status.detail.length > 0 ? status.detail : '';
  const detail = status.dockerOk !== true
    ? (shown.length > 0 ? shown : t('profile.desktop.dockerNeeded'))
    : status.phase === 'running'
      ? t('profile.desktop.running')
      : (shown.length > 0 && shown !== 'Desktop is off.' ? shown : t('profile.desktop.empty'));

  return (
    <section style={{ marginTop: 16 }}>
      <h3 style={{ margin: 0, fontFamily: 'var(--cth-font-display)', fontSize: 12, fontWeight: 400, color: 'var(--cth-ink-900)' }}>
        {t('profile.desktop.title')}
      </h3>
      <div style={{ position: 'relative', marginTop: 8, width: '100%', maxWidth: 320, aspectRatio: '16 / 10', background: 'var(--cth-ink-900)', overflow: 'hidden' }}>
        {src ? (
          <img alt="" src={src} style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
        ) : (
          <p style={{ margin: 0, padding: 12, fontSize: 13, lineHeight: '18px', color: 'var(--cth-paper-200)' }}>{detail}</p>
        )}
        <button
          type="button"
          aria-label={t('profile.desktop.open')}
          onClick={() => useStore.getState().openDesktopModal(agentId)}
          style={{
            position: 'absolute', left: '30%', right: '30%', top: '30%', bottom: '30%',
            border: 'none', padding: 0, background: 'transparent', cursor: 'pointer'
          }}
        />
      </div>
      <div style={{ marginTop: 8 }}>
        <PixelButton variant="secondary" size="sm" onClick={start} disabled={pending || status.phase === 'running'}>
          {pending || status.phase === 'starting' ? t('profile.desktop.starting') : t('profile.desktop.start')}
        </PixelButton>
      </div>
    </section>
  );
};
