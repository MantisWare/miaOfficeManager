import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { DESKTOP_HEIGHT, DESKTOP_WIDTH, type DesktopInput, type DesktopMode, type DesktopStatus, type TeachStopResult } from '@shared/agentDesktop';
import { useStore } from '@/store/store';
import { PixelButton } from '../PixelButton';

const pointFrom = (event: ReactPointerEvent<HTMLImageElement>): { x: number; y: number } => {
  const rect = event.currentTarget.getBoundingClientRect();
  const width = rect.width > 0 ? rect.width : 1;
  const height = rect.height > 0 ? rect.height : 1;
  return {
    x: Math.round((event.nativeEvent.offsetX / width) * DESKTOP_WIDTH),
    y: Math.round((event.nativeEvent.offsetY / height) * DESKTOP_HEIGHT)
  };
};

export const DesktopModal = () => {
  const { t } = useTranslation();
  const modal = useStore((s) => s.desktopModal);
  const setMode = useStore((s) => s.setDesktopMode);
  const closeModal = useStore((s) => s.closeDesktopModal);
  const [status, setStatus] = useState<DesktopStatus | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [whenToUse, setWhenToUse] = useState('');
  const [notice, setNotice] = useState('');
  const screenRef = useRef<HTMLDivElement>(null);
  const agentId = modal?.agentId ?? '';
  const mode: DesktopMode = status?.mode ?? modal?.mode ?? 'watch';

  useEffect(() => {
    if (!modal) return;
    let alive = true;
    void window.cth.computer.ensure(modal.agentId).then((next) => { if (alive) setStatus(next); }).catch(() => {});
    void window.cth.computer.watch(modal.agentId, true);
    return () => {
      alive = false;
      void window.cth.computer.watch(modal.agentId, false);
    };
  }, [modal]);

  useEffect(() => {
    if (!modal || status?.phase !== 'running') return;
    let alive = true;
    const tick = () => {
      void window.cth.computer.frame(modal.agentId).then((frame) => {
        if (!alive || frame.ok !== true || !frame.pngBase64) return;
        setSrc(`data:image/png;base64,${frame.pngBase64}`);
      }).catch(() => {});
    };
    tick();
    const id = window.setInterval(tick, 400);
    return () => { alive = false; window.clearInterval(id); };
  }, [modal, status?.phase]);

  if (!modal) return null;

  const apply = (next: DesktopStatus) => {
    setStatus(next);
    setMode(next.mode);
    if (next.takeControlBlock && next.mode !== 'control' && next.mode !== 'teach') setNotice(next.takeControlBlock);
  };

  const send = (input: DesktopInput) => {
    if (mode !== 'control' && mode !== 'teach') return;
    void window.cth.computer.input(agentId, input);
  };

  const onPointer = (event: ReactPointerEvent<HTMLImageElement>) => {
    screenRef.current?.focus();
    if (event.button !== 0) return;
    const point = pointFrom(event);
    send({ type: 'click', ...point });
  };

  const onWheel = (event: ReactWheelEvent<HTMLImageElement>) => {
    send({ type: 'scroll', dx: event.deltaX, dy: event.deltaY });
  };

  const onKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      close();
      return;
    }
    if (event.target !== screenRef.current) return;
    if (mode !== 'control' && mode !== 'teach') return;
    if (event.key === 'Tab') event.preventDefault();
    send({ type: 'key', key: event.key });
  };

  const close = () => {
    void window.cth.computer.release(agentId);
    closeModal();
  };

  const save = () => {
    void window.cth.computer.teachStop(agentId, { title, whenToUse }).then((result: TeachStopResult) => {
      if (result.ok !== true) {
        setNotice(result.error ?? t('profile.desktop.blocked'));
        return;
      }
      setNotice(result.knowledgeError ? t('profile.desktop.knowledgeWarn') : t('profile.desktop.saved'));
      setMode('watch');
      setStatus((prev) => prev ? { ...prev, mode: 'watch' } : prev);
    }).catch(() => {});
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('profile.desktop.title')}
      onKeyDown={onKey}
      style={{
        position: 'fixed', inset: 0, zIndex: 500, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'var(--cth-backdrop)', padding: 24
      }}
    >
      <div style={{ width: 'min(960px, 92vw)', maxHeight: '92vh', overflow: 'auto', background: 'var(--cth-paper-200)', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontFamily: 'var(--cth-font-display)', fontSize: 12, fontWeight: 400 }}>{t('profile.desktop.title')}</h2>
          <PixelButton variant="ghost" size="sm" onClick={close}>{t('profile.desktop.close')}</PixelButton>
        </div>
        <div
          ref={screenRef}
          tabIndex={0}
          style={{ background: 'var(--cth-ink-900)', aspectRatio: '16 / 10', outline: 'none' }}
        >
          {src ? (
            <img
              alt=""
              src={src}
              onPointerDown={onPointer}
              onWheel={onWheel}
              style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
            />
          ) : (
            <p style={{ margin: 0, padding: 16, color: 'var(--cth-paper-200)', fontSize: 14 }}>{status?.detail ?? t('profile.desktop.starting')}</p>
          )}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <PixelButton variant="secondary" size="sm" onClick={() => { void window.cth.computer.release(agentId).then(apply); }}>{t('profile.desktop.watch')}</PixelButton>
          <PixelButton variant="secondary" size="sm" onClick={() => { void window.cth.computer.takeControl(agentId).then(apply); }}>{t('profile.desktop.control')}</PixelButton>
          <PixelButton variant="primary" size="sm" onClick={() => { void window.cth.computer.teachStart(agentId).then(apply); }}>{t('profile.desktop.teach')}</PixelButton>
        </div>
        {mode === 'teach' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ fontSize: 13, color: 'var(--cth-ink-900)' }}>
              {t('profile.desktop.titleLabel')}
              <input value={title} onChange={(e) => setTitle(e.target.value)} style={{ display: 'block', width: '100%', marginTop: 4, font: 'inherit' }} />
            </label>
            <label style={{ fontSize: 13, color: 'var(--cth-ink-900)' }}>
              {t('profile.desktop.whenLabel')}
              <input value={whenToUse} onChange={(e) => setWhenToUse(e.target.value)} style={{ display: 'block', width: '100%', marginTop: 4, font: 'inherit' }} />
            </label>
            <PixelButton size="sm" onClick={save}>{t('profile.desktop.save')}</PixelButton>
          </div>
        )}
        {notice && <p role="status" style={{ margin: 0, fontSize: 13, color: 'var(--cth-ink-700)' }}>{notice}</p>}
      </div>
    </div>
  );
};
