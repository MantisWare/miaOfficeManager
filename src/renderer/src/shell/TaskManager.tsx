import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  formatBytes,
  formatPercent,
  sharePercent,
  vramPercent,
  type TaskProcess,
  type TaskSnapshot,
  type VramKind
} from '@shared/taskStats';
import { setTaskManagerOpen } from './taskManagerOpen';

const MIN_HEIGHT = 200;

const processTitle = (row: TaskProcess, names: { main: string; window: string; gpu: string; model: string }): string => {
  if (row.kind === 'model') return names.model;
  switch (row.type) {
    case 'Browser': return names.main;
    case 'Tab':
    case 'Renderer': return names.window;
    case 'GPU': return names.gpu;
    default: return row.label;
  }
};

const Meter = ({
  label,
  value,
  detail,
  percent,
  tip
}: {
  label: string;
  value: string;
  detail?: string;
  percent: number | null;
  tip?: string;
}): JSX.Element => {
  const width = percent === null ? null : Math.round(percent);
  return (
    <div title={tip} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontFamily: 'var(--cth-font-ui)', fontSize: 12, color: 'var(--cth-ink-2)' }}>{label}</span>
        <span style={{ fontFamily: 'var(--cth-font-mono)', fontSize: 12, color: 'var(--cth-ink)', textAlign: 'end' }}>{value}</span>
      </div>
      {detail !== undefined && (
        <span style={{ fontFamily: 'var(--cth-font-ui)', fontSize: 11, color: 'var(--cth-ink-3)' }}>{detail}</span>
      )}
      {width !== null && (
        <span style={{ display: 'block', height: 4, borderRadius: 999, background: 'var(--cth-line)', overflow: 'hidden' }}>
          <span style={{
            display: 'block', height: '100%', width: `${width}%`,
            background: width >= 85 ? 'var(--cth-coral)' : 'var(--cth-indigo)'
          }} />
        </span>
      )}
    </div>
  );
};

const vramTip = (kind: VramKind, unified: string): string | undefined => {
  switch (kind) {
    case 'unified': return unified;
    case 'dedicated':
    case 'unknown': return undefined;
    default: {
      const leftover: never = kind;
      return leftover;
    }
  }
};

export const TaskManager = (): JSX.Element => {
  const { t } = useTranslation();
  const [snap, setSnap] = useState<TaskSnapshot | null>(null);
  const [height, setHeight] = useState(320);
  const frame = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ y: number; height: number } | null>(null);
  const onResizeDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    drag.current = { y: event.clientY, height };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onResizeMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const start = drag.current;
    const parent = frame.current?.parentElement;
    if (start === null || parent === null || parent === undefined) return;
    const max = Math.max(MIN_HEIGHT, parent.clientHeight - 8);
    const next = start.height + (start.y - event.clientY);
    setHeight(Math.min(max, Math.max(MIN_HEIGHT, next)));
  };
  const onResizeUp = (): void => { drag.current = null; };
  useEffect(() => {
    let alive = true;
    let timer = 0;
    const tick = (): void => {
      void window.cth.taskSnapshot().then((next) => {
        if (alive) setSnap(next);
      }).catch(() => undefined);
    };
    tick();
    timer = window.setInterval(tick, 1000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);
  const names = {
    main: t('shell.taskManager.processMain'),
    window: t('shell.taskManager.processWindow'),
    gpu: t('shell.taskManager.processGpu'),
    model: t('shell.taskManager.localModel')
  };
  const model = snap?.localModel ?? null;
  const modelBytes = model === null ? null : model.ramBytes;
  const vram = snap === null ? null : vramPercent({
    usedBytes: snap.vramUsedBytes,
    availableBytes: snap.vramAvailableBytes,
    totalBytes: snap.vramTotalBytes,
    kind: snap.vramKind
  });
  const vramValue = snap === null || snap.vramUsedBytes === null
    ? t('shell.taskManager.unavailable')
    : snap.vramTotalBytes === null
      ? formatBytes(snap.vramUsedBytes)
      : t('shell.taskManager.of', { used: formatBytes(snap.vramUsedBytes), total: formatBytes(snap.vramTotalBytes) });
  return (
    <div ref={frame} style={{
      position: 'absolute', insetInline: 8, bottom: 8, height, zIndex: 8,
      display: 'flex', flexDirection: 'column', minHeight: 0,
      borderRadius: 12, background: 'var(--cth-card)', overflow: 'hidden',
      boxShadow: 'inset 0 0 0 1px var(--cth-line), var(--cth-shadow-md)'
    }}>
      <div
        onPointerDown={onResizeDown}
        onPointerMove={onResizeMove}
        onPointerUp={onResizeUp}
        role="separator"
        aria-orientation="horizontal"
        aria-label={t('shell.taskManager.resize')}
        title={t('shell.taskManager.resize')}
        style={{ height: 10, flexShrink: 0, cursor: 'ns-resize', display: 'grid', placeItems: 'center' }}
      >
        <span style={{ width: 28, height: 3, borderRadius: 999, background: 'var(--cth-line-2)' }} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 10px 8px', flexShrink: 0 }}>
        <span style={{ fontFamily: 'var(--cth-font-ui)', fontSize: 13, fontWeight: 600, color: 'var(--cth-ink)' }}>{t('shell.taskManager.title')}</span>
        <button
          type="button"
          onClick={() => setTaskManagerOpen(false)}
          aria-label={t('shell.taskManager.close')}
          title={t('shell.taskManager.close')}
          style={{
            marginInlineStart: 'auto', width: 24, height: 24, padding: 0, border: 'none', borderRadius: '50%',
            cursor: 'pointer', background: 'transparent', color: 'var(--cth-ink-3)', fontSize: 13
          }}
        >×</button>
      </div>
      {snap === null ? (
        <span style={{ padding: '0 10px', fontFamily: 'var(--cth-font-ui)', fontSize: 12, color: 'var(--cth-ink-2)' }}>{t('shell.taskManager.reading')}</span>
      ) : (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '0 10px 10px', flexShrink: 0 }}>
            <Meter
              label={t('shell.taskManager.cpu')}
              value={snap.cpuPercent === null ? t('shell.taskManager.reading') : formatPercent(snap.cpuPercent)}
              percent={snap.cpuPercent}
            />
            <Meter
              label={t('shell.taskManager.systemRam')}
              value={t('shell.taskManager.of', { used: formatBytes(snap.ramUsedBytes), total: formatBytes(snap.ramTotalBytes) })}
              percent={sharePercent(snap.ramUsedBytes, snap.ramTotalBytes)}
            />
            <Meter
              label={t('shell.taskManager.appRam')}
              value={formatBytes(snap.appRamBytes)}
              percent={sharePercent(snap.appRamBytes, snap.ramTotalBytes)}
            />
            <Meter
              label={t('shell.taskManager.vram')}
              value={vramValue}
              detail={snap.vramAvailableBytes === null ? undefined : t('shell.taskManager.available', { n: formatBytes(snap.vramAvailableBytes) })}
              percent={vram}
              tip={vramTip(snap.vramKind, t('shell.taskManager.unifiedTip'))}
            />
            <Meter
              label={t('shell.taskManager.localModel')}
              value={model === null ? t('shell.taskManager.notRunning') : model.ramBytes === null ? t('shell.taskManager.unavailable') : formatBytes(model.ramBytes)}
              detail={model === null ? undefined : model.name}
              percent={modelBytes === null ? null : sharePercent(modelBytes, snap.ramTotalBytes)}
            />
          </div>
          <div style={{ padding: '8px 10px 4px', flexShrink: 0, boxShadow: 'inset 0 1px 0 var(--cth-line)', fontFamily: 'var(--cth-font-ui)', fontSize: 11, fontWeight: 600, color: 'var(--cth-ink-3)' }}>
            {t('shell.taskManager.processes')}
          </div>
          <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '4px 10px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {snap.processes.map((row) => (
              <div key={`${row.kind}-${row.pid}`} style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontFamily: 'var(--cth-font-mono)', fontSize: 11, color: 'var(--cth-ink)' }}>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{processTitle(row, names)}</span>
                {row.cpuPercent !== null && <span style={{ color: 'var(--cth-ink-3)' }}>{formatPercent(row.cpuPercent)}</span>}
                <span>{row.kind === 'model' && modelBytes === null ? t('shell.taskManager.unavailable') : formatBytes(row.ramBytes)}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
