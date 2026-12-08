import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DesktopStatus } from '@shared/agentDesktop';
import { agentDesktopOn } from '@shared/desktopAccess';
import { useHarnessConfig } from '@/hooks/useHarnessConfig';
import { useStore } from '@/store/store';
import { ChevronGlyph } from '@/shell/TopBar';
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

/**
 * The agent's desktop, in its own card at the top of the person column.
 * Collapses to the heading. The preview stays a fixed stage: offline copy
 * sits in the middle, a live frame fills the same box, and the middle opens
 * the larger desktop.
 */
export const DesktopPreview = ({ agentId }: { agentId: string }) => {
  const { t } = useTranslation();
  const config = useHarnessConfig();
  const person = useStore((s) => s.agents.find((a) => a.id === agentId));
  const allowed = agentDesktopOn(config?.agentCapabilities?.[agentId]?.desktop, {
    id: agentId,
    sourceCard: person?.sourceCard,
    character: person?.character
  });
  const open = useStore((s) => s.desktopPanelOpen);
  const setOpen = useStore((s) => s.setDesktopPanelOpen);
  const [status, setStatus] = useState<DesktopStatus>(() => emptyStatus(agentId));
  const [src, setSrc] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let alive = true;
    setStatus(emptyStatus(agentId));
    setSrc(null);
    const pull = () => {
      void window.cth.computer.status(agentId).then((next) => { if (alive) setStatus(next); }).catch(() => {});
    };
    pull();
    const id = window.setInterval(pull, 2000);
    return () => { alive = false; window.clearInterval(id); };
  }, [agentId]);

  useEffect(() => {
    if (open !== true) return;
    void window.cth.computer.watch(agentId, true);
    return () => { void window.cth.computer.watch(agentId, false); };
  }, [agentId, open]);

  useEffect(() => {
    if (open !== true || status.phase !== 'running') {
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
  }, [agentId, open, status.phase]);

  const start = () => {
    setPending(true);
    void window.cth.computer.ensure(agentId)
      .then((next) => setStatus(next))
      .catch(() => {})
      .finally(() => setPending(false));
  };

  const shown = status.detail.length > 0 ? status.detail : '';
  const detail = allowed !== true
    ? t('profile.desktop.turnedOff')
    : status.dockerOk !== true
    ? (shown.length > 0 ? shown : t('profile.desktop.dockerNeeded'))
    : status.phase === 'running'
      ? t('profile.desktop.running')
      : (shown.length > 0 && shown !== 'Desktop is off.' ? shown : t('profile.desktop.empty'));
  const running = status.phase === 'running';

  return (
    <section
      data-desktop-panel
      style={{
        flexShrink: 0,
        background: 'var(--cth-card)',
        borderRadius: 'var(--cth-r-xl)',
        boxShadow: 'inset 0 0 0 1px var(--cth-line), var(--cth-shadow-sm)',
        overflow: 'hidden'
      }}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(open !== true)}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
          width: '100%', height: 36, padding: '0 14px', border: 'none', background: 'transparent',
          cursor: 'pointer', fontFamily: 'var(--cth-font-ui)', fontSize: 11, fontWeight: 600,
          letterSpacing: '0.08em', textTransform: 'uppercase',
          color: 'var(--cth-ink-3)', textAlign: 'start'
        }}
      >
        {t('profile.desktop.title')}
        <ChevronGlyph rotate={open ? 0 : -90} />
      </button>
      {open && (
        <div style={{ padding: '0 12px 12px' }}>
          <div style={{
            position: 'relative', height: 156, borderRadius: 8, overflow: 'hidden',
            background: src ? 'var(--cth-bg)' : 'var(--cth-ink)',
            boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--cth-bg) 16%, transparent)',
            display: 'flex', alignItems: 'center', justifyContent: 'center'
          }}>
            {src ? (
              <img alt="" src={src} style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
            ) : (
              <p style={{
                margin: 0, padding: '0 32px', maxWidth: '36ch',
                textAlign: 'center', fontSize: 13, lineHeight: '19px', color: 'var(--cth-bg)'
              }}>{detail}</p>
            )}
            {allowed === true && (
              <button
                type="button"
                aria-label={t('profile.desktop.open')}
                onClick={() => useStore.getState().openDesktopModal(agentId)}
                style={{
                  position: 'absolute', left: '22%', right: '22%', top: '18%', bottom: '18%',
                  border: 'none', padding: 0, background: 'transparent', cursor: 'pointer'
                }}
              />
            )}
          </div>
          {allowed === true && running !== true && (
            <div style={{ marginTop: 10 }}>
              <PixelButton variant="secondary" size="sm" onClick={start} disabled={pending || status.phase === 'starting'}>
                {pending || status.phase === 'starting' ? t('profile.desktop.starting') : t('profile.desktop.start')}
              </PixelButton>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
