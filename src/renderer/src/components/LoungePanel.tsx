import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { LoungeBriefing } from '@shared/loungeBriefings';
import { useStore, type Agent } from '@/store/store';
import { AgentName } from '@/components/AgentIcon';
import { PersonAvatar } from '@/scene/office/props';
import { useEngineDot } from '@/hooks/useEngineDots';
import { departmentOf } from '@/scene/studio/layout';
import { closeTarget, columnLocked, focusNeedsYouPill } from '@/shell/rightColumn';
import { getNeedsYouFeed } from '@/shell/useNeedsYou';
import { MinimizeColumnButton } from '@/shell/NeedsYouRail';
import { NeedsYouStrip } from '@/shell/TopBar';

const linkBtn: CSSProperties = {
  border: 'none', background: 'none', padding: 0, color: 'var(--cth-blue)', cursor: 'pointer', font: 'inherit', textDecoration: 'underline'
};

const chip = (on: boolean): CSSProperties => ({
  height: 24, padding: '0 10px', borderRadius: 999, border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: 600,
  background: on ? 'var(--cth-ink)' : 'var(--cth-neutral-soft)', color: on ? 'var(--cth-on-ink)' : 'var(--cth-ink-2)'
});

const card: CSSProperties = {
  padding: '10px 12px', borderRadius: 'var(--cth-r-lg)', background: 'var(--cth-card)',
  boxShadow: 'inset 0 0 0 1px var(--cth-line)'
};

export function LoungePanel() {
  const { t } = useTranslation();
  const agents = useStore((s) => s.agents);
  const seatedIds = useStore((s) => s.loungeSeatedIds);
  const [briefings, setBriefings] = useState<LoungeBriefing[]>([]);
  const [dept, setDept] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const list = await window.cth.lounge.list();
      setBriefings([...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    } catch {
      setBriefings([]);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const hereNow = useMemo(() => {
    const map = new Map(agents.map((a) => [a.id, a]));
    return seatedIds.map((id) => map.get(id)).filter((a): a is Agent => !!a);
  }, [agents, seatedIds]);

  const departments = useMemo(() => {
    const set = new Set(briefings.map((b) => b.department).filter(Boolean));
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [briefings]);

  const shown = dept ? briefings.filter((b) => b.department === dept) : briefings;

  const close = () => {
    const f = getNeedsYouFeed();
    const to = closeTarget(columnLocked(f.status, f.count));
    useStore.getState().setRightColumn(to);
    if (to === 'closed') focusNeedsYouPill();
  };

  const onDelete = async (id: string) => {
    setBusy(true);
    try {
      await window.cth.lounge.delete(id);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const onPrune = async () => {
    setBusy(true);
    try {
      await window.cth.lounge.prune(30);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const openResearchSettings = () => {
    window.dispatchEvent(new CustomEvent('cth:open-settings', { detail: { section: 'Research & privacy' } }));
  };

  return (
    <div style={{ height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12, padding: '14px 16px 12px' }}>
      <NeedsYouStrip />
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        <h2 tabIndex={-1} style={{ margin: 0, fontSize: 15, fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--cth-ink)' }}>
          Lounge
        </h2>
        <span style={{ marginInlineStart: 'auto', display: 'inline-flex', gap: 6 }}>
          <MinimizeColumnButton size={26} />
          <button type="button" onClick={close} aria-label={t('panel.close')} title={t('panel.close')} style={{
            width: 24, height: 24, padding: 0, border: 'none', borderRadius: 'var(--cth-r-sm)', cursor: 'pointer',
            background: 'transparent', color: 'var(--cth-ink-3)', fontSize: 13, lineHeight: 1
          }}>✕</button>
        </span>
      </div>

      <section style={{ flexShrink: 0 }}>
        <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--cth-ink-3)', marginBottom: 8 }}>
          Here now
        </div>
        {hereNow.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--cth-ink-2)' }}>Nobody in the lounge right now.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {hereNow.map((a) => (
              <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <LoungePersonAvatar agent={a} />
                <div style={{ minWidth: 0 }}>
                  <AgentName name={a.name} icon={a.icon} size={13} style={{ fontSize: 13, fontWeight: 600 }} />
                  <div style={{ fontSize: 11, color: 'var(--cth-ink-3)' }}>{departmentOf(a)}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--cth-ink-3)' }}>
            Briefings
          </div>
          <button type="button" disabled={busy} onClick={() => { void onPrune(); }} style={{ ...chip(false), marginInlineStart: 'auto' }}>
            Prune 30d
          </button>
        </div>
        {departments.length > 1 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button type="button" onClick={() => setDept(null)} style={chip(!dept)}>All</button>
            {departments.map((d) => (
              <button key={d} type="button" onClick={() => setDept(d)} style={chip(dept === d)}>{d}</button>
            ))}
          </div>
        )}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {shown.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--cth-ink-2)' }}>No lounge briefings yet.</div>
          ) : shown.map((b) => {
            const who = agents.find((a) => a.id === b.agentId);
            return (
              <BriefingRow
                key={b.id}
                briefing={b}
                who={who?.name ?? b.agentId}
                open={openId === b.id}
                busy={busy}
                onToggle={() => setOpenId(openId === b.id ? null : b.id)}
                onDelete={() => { void onDelete(b.id); }}
              />
            );
          })}
        </div>
      </section>

      <p style={{ margin: 0, flexShrink: 0, fontSize: 11.5, lineHeight: '16px', color: 'var(--cth-ink-2)' }}>
        Tune how often teammates research in the lounge in{' '}
        <button type="button" style={linkBtn} onClick={openResearchSettings}>Research & privacy</button>.
      </p>
    </div>
  );
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const briefingWhen = (iso: string): string => {
  if (DATE_ONLY.test(iso)) {
    const [year, month, day] = iso.split('-').map(Number);
    return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};

const BriefingRow = ({
  briefing, who, open, busy, onToggle, onDelete
}: {
  briefing: LoungeBriefing;
  who: string;
  open: boolean;
  busy: boolean;
  onToggle: () => void;
  onDelete: () => void;
}) => (
  <article style={card}>
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`briefing-${briefing.id}`}
        onClick={onToggle}
        style={{
          flex: 1, minWidth: 0, display: 'flex', alignItems: 'flex-start', gap: 8,
          border: 'none', background: 'transparent', padding: 0, cursor: 'pointer', textAlign: 'start', font: 'inherit', color: 'inherit'
        }}
      >
        <span aria-hidden="true" style={{ width: 10, flexShrink: 0, marginTop: 2, fontSize: 11, color: 'var(--cth-ink-3)' }}>{open ? '▾' : '▸'}</span>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--cth-ink)' }}>{briefing.topic}</span>
          <span style={{ display: 'block', fontSize: 11, color: 'var(--cth-ink-3)', marginTop: 2 }}>{briefingWhen(briefing.createdAt)}</span>
        </span>
      </button>
      <button type="button" disabled={busy} onClick={onDelete} aria-label="Delete briefing" style={{
        border: 'none', background: 'transparent', color: 'var(--cth-ink-3)', cursor: 'pointer', fontSize: 12
      }}>✕</button>
    </div>
    {open && (
      <div id={`briefing-${briefing.id}`}>
        <div style={{ fontSize: 11, color: 'var(--cth-ink-3)', marginTop: 8 }}>
          {who} · {briefing.role} · {briefing.department}
        </div>
        {briefing.bullets.length > 0 && (
          <ul style={{ margin: '8px 0 0', paddingInlineStart: 18, fontSize: 12, lineHeight: '17px', color: 'var(--cth-ink-2)' }}>
            {briefing.bullets.map((line) => <li key={line}>{line}</li>)}
          </ul>
        )}
        {briefing.sources.length > 0 && (
          <ul style={{ margin: '8px 0 0', paddingInlineStart: 18, fontSize: 11, lineHeight: '16px', color: 'var(--cth-ink-3)', listStyle: 'none' }}>
            {briefing.sources.map((s) => (
              <li key={`${s.title}-${s.url ?? ''}-${s.checkedAt ?? ''}`} style={{ marginTop: 4 }}>
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noreferrer" style={{ color: 'var(--cth-blue)' }}>{s.title}</a>
                ) : s.title}
                {s.checkedAt ? ` · ${s.checkedAt}` : ''}
              </li>
            ))}
          </ul>
        )}
      </div>
    )}
  </article>
);

const LoungePersonAvatar = ({ agent }: { agent: Agent }) => {
  const engineOk = useEngineDot(agent.provider);
  return <PersonAvatar who={agent} size={28} engineOk={engineOk} />;
};