import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConsoleKind, ConsoleLine, ConsoleRates, ConsoleTab } from '@shared/localTrace';
import { setLocalConsoleOpen } from './localConsoleOpen';

/** One tab today. Cloud and system logs join this list later. */
const TABS: readonly ConsoleTab[] = ['local', 'cloud', 'system'];
const FONT_STEPS = [9, 10, 11, 12, 13, 14, 16];
const MIN_HEIGHT = 140;

const kindColor: Record<ConsoleKind, string> = {
  in: 'var(--cth-ink)',
  out: 'var(--cth-green-text)',
  status: 'var(--cth-ink-2)',
  engine: 'var(--cth-ink-3)',
  log: 'var(--cth-ink-3)'
};

const zoomBtn = {
  width: 22, height: 22, padding: 0, border: 'none', borderRadius: '50%', cursor: 'pointer',
  background: 'var(--cth-card)', color: 'var(--cth-ink)',
  boxShadow: 'inset 0 0 0 1px var(--cth-line)',
  fontFamily: 'var(--cth-font-ui)', fontSize: 14, lineHeight: 1
} as const;

function stamp(at: number): string {
  const date = new Date(at);
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
}

export function LocalConsole() {
  const { t } = useTranslation();
  const [lines, setLines] = useState<ConsoleLine[]>([]);
  const [rates, setRates] = useState<ConsoleRates>({ local: null, cloud: null });
  const [tab, setTab] = useState<ConsoleTab>('local');
  const [height, setHeight] = useState(220);
  const [fontSize, setFontSize] = useState(11);
  const scroller = useRef<HTMLDivElement | null>(null);
  const frame = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ y: number; height: number } | null>(null);
  const fontIndex = FONT_STEPS.indexOf(fontSize);
  const stepFont = (delta: number): void => {
    const next = FONT_STEPS[fontIndex + delta];
    if (next !== undefined) setFontSize(next);
  };
  const onResizeDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    drag.current = { y: event.clientY, height };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onResizeMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const start = drag.current;
    const parent = frame.current?.parentElement;
    if (!start || !parent) return;
    const max = Math.max(MIN_HEIGHT, parent.clientHeight - 8);
    const next = start.height + (start.y - event.clientY);
    setHeight(Math.min(max, Math.max(MIN_HEIGHT, next)));
  };
  const onResizeUp = (): void => { drag.current = null; };
  useEffect(() => {
    let alive = true;
    const keep = (prev: ConsoleLine[], rows: ConsoleLine[]): ConsoleLine[] => {
      const map = new Map<number, ConsoleLine>();
      for (const row of prev) map.set(row.id, row);
      for (const row of rows) map.set(row.id, row);
      return [...map.values()].sort((a, b) => a.id - b.id).slice(-600);
    };
    void window.cth.consoleSnapshot().then((snap) => {
      if (!alive) return;
      setLines((prev) => keep(prev, snap.lines));
      setRates(snap.rates);
    }).catch(() => { if (alive) setLines([]); });
    const stop = window.cth.onConsoleLine((event) => {
      setRates(event.rates);
      const line = event.line;
      if (line) setLines((prev) => keep(prev, [line]));
    });
    return () => { alive = false; stop(); };
  }, []);
  const shown = lines.filter((line) => line.tab === tab);
  const rate = tab === 'system' ? null : rates[tab];
  useEffect(() => {
    const node = scroller.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [shown.length, tab]);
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
        aria-label={t('shell.localConsole.resize')}
        title={t('shell.localConsole.resize')}
        style={{ height: 10, flexShrink: 0, cursor: 'ns-resize', display: 'grid', placeItems: 'center' }}
      >
        <span style={{ width: 28, height: 3, borderRadius: 999, background: 'var(--cth-line-2)' }} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 8px', flexShrink: 0 }}>
        {TABS.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            style={{
              height: 24, padding: '0 10px', border: 'none', borderRadius: 999, cursor: 'pointer',
              background: tab === id ? 'var(--cth-indigo-soft)' : 'transparent',
              color: tab === id ? 'var(--cth-indigo)' : 'var(--cth-ink-2)',
              fontFamily: 'var(--cth-font-ui)', fontSize: 12, fontWeight: 600
            }}
          >{t(`shell.localConsole.${id}`)}</button>
        ))}
        <div style={{ marginInlineStart: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
          {rate !== null && (
            <span
              title={t('shell.localConsole.rateTip')}
              style={{ fontFamily: 'var(--cth-font-mono)', fontSize: 12, color: 'var(--cth-ink-2)' }}
            >{t('shell.localConsole.rate', { n: rate >= 10 ? Math.round(rate) : Math.round(rate * 10) / 10 })}</span>
          )}
          <button
            type="button"
            onClick={() => setLocalConsoleOpen(false)}
            aria-label={t('shell.localConsole.close')}
            title={t('shell.localConsole.close')}
            style={{
              width: 24, height: 24, padding: 0, border: 'none', borderRadius: '50%',
              cursor: 'pointer', background: 'transparent', color: 'var(--cth-ink-3)', fontSize: 13
            }}
          >×</button>
        </div>
      </div>
      <div ref={scroller} style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '0 10px 36px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {shown.length === 0 && (
          <span style={{ fontFamily: 'var(--cth-font-ui)', fontSize: 12, color: 'var(--cth-ink-2)' }}>{t(tab === 'cloud' ? 'shell.localConsole.emptyCloud' : tab === 'system' ? 'shell.localConsole.emptySystem' : 'shell.localConsole.empty')}</span>
        )}
        {shown.map((line) => (
          <div key={line.id} style={{ fontFamily: 'var(--cth-font-mono)', fontSize, lineHeight: 1.45, color: kindColor[line.kind], whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            <span style={{ color: 'var(--cth-ink-3)' }}>{stamp(line.at)} {t(`shell.localConsole.${line.kind}`)} </span>
            {line.text}
          </div>
        ))}
      </div>
      <div style={{ position: 'absolute', bottom: 8, insetInlineEnd: 8, display: 'flex', gap: 4 }}>
        <button
          type="button"
          onClick={() => stepFont(-1)}
          disabled={fontIndex <= 0}
          aria-label={t('shell.localConsole.zoomOut')}
          title={t('shell.localConsole.zoomOut')}
          style={zoomBtn}
        >−</button>
        <button
          type="button"
          onClick={() => stepFont(1)}
          disabled={fontIndex < 0 || fontIndex >= FONT_STEPS.length - 1}
          aria-label={t('shell.localConsole.zoomIn')}
          title={t('shell.localConsole.zoomIn')}
          style={zoomBtn}
        >+</button>
      </div>
    </div>
  );
}
