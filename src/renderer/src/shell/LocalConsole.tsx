import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { LocalTraceKind, LocalTraceLine } from '@shared/localTrace';
import { setLocalConsoleOpen } from './localConsoleOpen';

/** One tab today. Cloud and system logs join this list later. */
const TABS = ['local'] as const;
const FONT_STEPS = [9, 10, 11, 12, 13, 14, 16];
const MIN_HEIGHT = 140;

const kindColor: Record<LocalTraceKind, string> = {
  in: 'var(--cth-ink)',
  out: 'var(--cth-green-text)',
  status: 'var(--cth-ink-2)',
  engine: 'var(--cth-ink-3)'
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
  const [lines, setLines] = useState<LocalTraceLine[]>([]);
  const [tab, setTab] = useState<(typeof TABS)[number]>('local');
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
    void window.cth.localTrace().then((rows) => { if (alive) setLines(rows); }).catch(() => { if (alive) setLines([]); });
    const stop = window.cth.onLocalTrace((line) => {
      setLines((prev) => [...prev, line].slice(-200));
    });
    return () => { alive = false; stop(); };
  }, []);
  useEffect(() => {
    const node = scroller.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [lines]);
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
        <button
          type="button"
          onClick={() => setLocalConsoleOpen(false)}
          aria-label={t('shell.localConsole.close')}
          title={t('shell.localConsole.close')}
          style={{
            marginInlineStart: 'auto', width: 24, height: 24, padding: 0, border: 'none', borderRadius: '50%',
            cursor: 'pointer', background: 'transparent', color: 'var(--cth-ink-3)', fontSize: 13
          }}
        >×</button>
      </div>
      <div ref={scroller} style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '0 10px 36px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {lines.length === 0 && (
          <span style={{ fontFamily: 'var(--cth-font-ui)', fontSize: 12, color: 'var(--cth-ink-2)' }}>{t('shell.localConsole.empty')}</span>
        )}
        {lines.map((line) => (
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
