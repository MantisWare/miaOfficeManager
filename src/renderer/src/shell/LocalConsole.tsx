import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LocalTraceKind, LocalTraceLine } from '@shared/localTrace';
import { setLocalConsoleOpen } from './localConsoleOpen';

/** One tab today. Cloud and system logs join this list later. */
const TABS = ['local'] as const;

const kindColor: Record<LocalTraceKind, string> = {
  in: 'var(--cth-ink)',
  out: 'var(--cth-green-text)',
  status: 'var(--cth-ink-2)',
  engine: 'var(--cth-ink-3)'
};

function stamp(at: number): string {
  const date = new Date(at);
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
}

export function LocalConsole() {
  const { t } = useTranslation();
  const [lines, setLines] = useState<LocalTraceLine[]>([]);
  const [tab, setTab] = useState<(typeof TABS)[number]>('local');
  const scroller = useRef<HTMLDivElement | null>(null);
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
    <div style={{
      flex: '0 0 auto', height: 220, margin: '0 8px 8px', display: 'flex', flexDirection: 'column', minHeight: 0,
      borderRadius: 12, background: 'var(--cth-card)', overflow: 'hidden',
      boxShadow: 'inset 0 0 0 1px var(--cth-line), var(--cth-shadow-sm)'
    }}>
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
      <div ref={scroller} style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '0 10px 8px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {lines.length === 0 && (
          <span style={{ fontFamily: 'var(--cth-font-ui)', fontSize: 12, color: 'var(--cth-ink-2)' }}>{t('shell.localConsole.empty')}</span>
        )}
        {lines.map((line) => (
          <div key={line.id} style={{ fontFamily: 'var(--cth-font-mono)', fontSize: 11, lineHeight: 1.45, color: kindColor[line.kind], whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            <span style={{ color: 'var(--cth-ink-3)' }}>{stamp(line.at)} {t(`shell.localConsole.${line.kind}`)} </span>
            {line.text}
          </div>
        ))}
      </div>
    </div>
  );
}
