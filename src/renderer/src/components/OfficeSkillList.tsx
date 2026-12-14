import { useEffect, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { RESEARCH_ID } from '@shared/research';
import type { SkillSnapshot } from '@shared/skillCatalog';
import { useHarnessConfig } from '@/hooks/useHarnessConfig';
import { useStore } from '@/store/store';
import { Icon } from './Icon';
import { PixelButton } from './PixelButton';
import { TriggerCard } from './triggers/ui';
import { fieldLabel, hint } from './fieldText';

const BLURB_KEY: Record<string, string> = {
  'content-brief': 'catalog.contentBrief',
  'content-stills': 'catalog.contentStills',
  'content-reel': 'catalog.contentReel',
  'content-encode': 'catalog.contentEncode',
  'content-deploy': 'catalog.contentDeploy'
};

const rowStyle: CSSProperties = {
  borderRadius: 'var(--cth-r-lg)',
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  padding: 10,
  background: 'var(--cth-card)'
};

const kindStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  fontSize: 11,
  lineHeight: '16px',
  fontWeight: 600,
  color: 'var(--cth-ink-700)'
};

export interface CatalogPerson { id: string; name: string }

export const useCatalogPeople = (): CatalogPerson[] => {
  const agents = useStore((s) => s.agents);
  return agents
    .filter((agent) => agent.isGod !== true && agent.archived !== true && agent.id !== RESEARCH_ID)
    .map((agent) => ({ id: agent.id, name: agent.name ?? agent.id }));
};

/** Who has this skill or connection. The word on the button is the person's name. */
export const CatalogAccess = ({
  label,
  people,
  has,
  onToggle
}: {
  label: string;
  people: CatalogPerson[];
  has: (id: string) => boolean;
  onToggle: (id: string, on: boolean) => void;
}) => {
  const { t } = useTranslation();
  if (people.length === 0) return <span style={hint}>{t('catalog.nobody')}</span>;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
      <span style={hint}>{label}</span>
      {people.map((person) => {
        const on = has(person.id);
        return (
          <button
            key={person.id}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(person.id, on !== true)}
            style={{
              border: 'none',
              cursor: 'pointer',
              borderRadius: 'var(--cth-r-sm)',
              padding: '4px 8px',
              fontSize: 12,
              background: on ? 'var(--cth-lemon-light, #FBF3E4)' : 'var(--cth-paper-100)',
              boxShadow: 'inset 0 0 0 1px var(--cth-ink-300)',
              color: 'var(--cth-ink-900)'
            }}
          >
            {person.name}
          </button>
        );
      })}
    </div>
  );
};

const emptySnapshot = (): SkillSnapshot => ({ assignable: [], custom: [], grants: {}, contentTools: {} });

/** Packaged and owner-written skills on the Connections screen. */
export const OfficeSkillList = ({ onAddConnection }: { onAddConnection: () => void }) => {
  const { t } = useTranslation();
  const config = useHarnessConfig();
  const people = useCatalogPeople();
  const [snap, setSnap] = useState<SkillSnapshot>(emptySnapshot);
  const [chooser, setChooser] = useState(false);
  const [draft, setDraft] = useState<{ id?: string; title: string; body: string } | null>(null);
  const [imageCommand, setImageCommand] = useState('');
  const [reelScript, setReelScript] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    let alive = true;
    void window.cth.skillsSnapshot().then((next) => {
      if (!alive) return;
      setSnap(next);
      setImageCommand(next.contentTools.imageCommand ?? '');
      setReelScript(next.contentTools.reelScript ?? '');
    }).catch(() => { if (alive) setNote(t('catalog.couldNotSave')); });
    return () => { alive = false; };
  }, [config, t]);

  const flash = (msg: string): void => { setNote(msg); window.setTimeout(() => setNote(''), 2400); };

  const toggle = (skillId: string, agentId: string, on: boolean): void => {
    void window.cth.skillsSetGrant(agentId, skillId, on).then((res) => {
      if (!res.ok) flash(t('catalog.couldNotSave'));
    }).catch(() => flash(t('catalog.couldNotSave')));
  };

  const saveCustom = (): void => {
    if (!draft) return;
    void window.cth.skillsSaveCustom(draft).then((res) => {
      if (!res.ok) {
        flash(res.error === 'that name is already used' ? t('catalog.nameTaken') : t('catalog.badName'));
        return;
      }
      setDraft(null);
      flash(t('catalog.saved'));
    }).catch(() => flash(t('catalog.couldNotSave')));
  };

  const removeCustom = (id: string): void => {
    void window.cth.skillsRemoveCustom(id).then((res) => {
      if (!res.ok) flash(t('catalog.couldNotSave'));
      else flash(t('catalog.removed'));
    }).catch(() => flash(t('catalog.couldNotSave')));
  };

  const saveTools = (): void => {
    void window.cth.skillsSetContentTools({ imageCommand, reelScript }).then(() => flash(t('catalog.saved')))
      .catch(() => flash(t('catalog.couldNotSave')));
  };

  const rows = [
    ...snap.assignable.map((id) => ({ id, title: t(BLURB_KEY[id] ?? 'catalog.skillWord'), source: 'packaged' as const, body: '' })),
    ...snap.custom.map((skill) => ({ id: skill.id, title: skill.title, source: 'custom' as const, body: skill.body }))
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span style={hint}>{t('catalog.lead')}</span>
      {rows.map((row) => (
        <div key={row.id} style={rowStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="book" />
            <span style={kindStyle}>{t('catalog.skillWord')}</span>
            <span style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 600, color: 'var(--cth-ink-900)' }}>{row.title}</span>
            <span style={hint}>{row.source === 'custom' ? t('catalog.custom') : t('catalog.packaged')}</span>
            {row.source === 'custom' ? (
              <>
                <PixelButton variant="ghost" size="sm" onClick={() => setDraft({ id: row.id, title: row.title, body: row.body })}>{t('catalog.edit')}</PixelButton>
                <PixelButton variant="ghost" size="sm" onClick={() => removeCustom(row.id)}>{t('catalog.remove')}</PixelButton>
              </>
            ) : null}
          </div>
          <span style={hint}>{row.source === 'custom' ? row.body : t(BLURB_KEY[row.id] ?? 'catalog.skillWord')}</span>
          <CatalogAccess
            label={t('catalog.who')}
            people={people}
            has={(id) => (snap.grants[id] ?? []).includes(row.id)}
            onToggle={(id, on) => toggle(row.id, id, on)}
          />
          <span style={hint}>{t('catalog.nextStart')}</span>
        </div>
      ))}

      {chooser ? (
        <div style={{ display: 'flex', gap: 8 }}>
          <PixelButton variant="secondary" size="sm" onClick={() => { setChooser(false); setDraft({ title: '', body: '' }); }}>{t('catalog.addSkill')}</PixelButton>
          <PixelButton variant="secondary" size="sm" onClick={() => { setChooser(false); onAddConnection(); }}>{t('catalog.addMcp')}</PixelButton>
        </div>
      ) : (
        <PixelButton variant="secondary" size="sm" onClick={() => setChooser(true)}>{t('catalog.addAnother')}</PixelButton>
      )}

      {draft ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={fieldLabel}>{t('catalog.skillName')}</span>
            <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} style={inputStyle} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={fieldLabel}>{t('catalog.skillBody')}</span>
            <textarea value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} rows={5} style={inputStyle} />
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <PixelButton variant="primary" size="sm" onClick={saveCustom}>{t('catalog.save')}</PixelButton>
            <PixelButton variant="secondary" size="sm" onClick={() => setDraft(null)}>{t('catalog.cancel')}</PixelButton>
          </div>
        </div>
      ) : null}

      <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={fieldLabel}>{t('catalog.imageCommand')}</span>
        <input value={imageCommand} onChange={(e) => setImageCommand(e.target.value)} style={inputStyle} />
        <span style={hint}>{t('catalog.imageHint')}</span>
      </label>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={fieldLabel}>{t('catalog.reelScript')}</span>
        <input value={reelScript} onChange={(e) => setReelScript(e.target.value)} style={inputStyle} />
        <span style={hint}>{t('catalog.reelHint')}</span>
      </label>
      <PixelButton variant="secondary" size="sm" onClick={saveTools}>{t('catalog.save')}</PixelButton>
      {note ? <span style={hint}>{note}</span> : null}
    </div>
  );
};

/** One person's skills, on the Access tab. */
export const PersonSkills = ({ agentId, name }: { agentId: string; name: string }) => {
  const { t } = useTranslation();
  const config = useHarnessConfig();
  const [open, setOpen] = useState(false);
  const [snap, setSnap] = useState<SkillSnapshot>(emptySnapshot());
  const [note, setNote] = useState('');

  useEffect(() => {
    let alive = true;
    void window.cth.skillsSnapshot().then((next) => { if (alive) setSnap(next); }).catch(() => { if (alive) setNote(t('catalog.couldNotSave')); });
    return () => { alive = false; };
  }, [config, t]);

  if (agentId === RESEARCH_ID) return null;
  const held = snap.grants[agentId] ?? [];
  const rows = [
    ...snap.assignable.map((id) => ({ id, title: t(BLURB_KEY[id] ?? 'catalog.skillWord') })),
    ...snap.custom.map((skill) => ({ id: skill.id, title: skill.title }))
  ];

  return (
    <TriggerCard title={t('catalog.skillsTitle')} blurb={t('catalog.personSkills', { name })} open={open} onToggle={setOpen}>
      {rows.map((row) => {
        const on = held.includes(row.id);
        return (
          <div key={row.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', borderTop: '1px solid var(--cth-line)' }}>
            <Icon name="book" />
            <span style={kindStyle}>{t('catalog.skillWord')}</span>
            <span style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{row.title}</span>
            <button type="button" aria-pressed={on} onClick={() => {
              void window.cth.skillsSetGrant(agentId, row.id, on !== true).catch(() => setNote(t('catalog.couldNotSave')));
            }} style={{ border: 'none', cursor: 'pointer', background: 'none', color: 'var(--cth-ink)', fontSize: 12 }}
            >
              {on ? t('catalog.ready') : t('catalog.notReady')}
            </button>
          </div>
        );
      })}
      {note ? <span style={hint}>{note}</span> : null}
    </TriggerCard>
  );
};

const inputStyle: CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '6px 8px',
  background: 'var(--cth-paper-100)',
  border: 'none',
  boxShadow: 'inset 0 0 0 1px var(--cth-ink-100)',
  fontSize: 12,
  lineHeight: '18px',
  color: 'var(--cth-ink-900)'
};
