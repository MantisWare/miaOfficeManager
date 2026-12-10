import { useEffect, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DATA_CONNECTION_ID_TAKEN,
  templateForProvider,
  type DataConnectionRecord,
  type DataConnectionRecordView,
  type DataConnectionTemplate
} from '@shared/dataConnections';
import { slugify } from '@/integrations/registryClient';
import { connectionIsReady, dataConnectionsClient, providerIsLive } from '@/dataConnections/registryClient';
import { DataConnectionIcon } from './dataConnectionIcons';
import { PixelButton } from './PixelButton';
import { fieldLabel, groupName, hint, panelStyle, requiredMark } from './fieldText';

type View = 'list' | 'gallery' | 'configure';

interface Draft {
  isNew: boolean;
  id: string;
  label: string;
  provider: DataConnectionTemplate['provider'];
  enabled: boolean;
  hasSecret: boolean;
  params: Record<string, string>;
  secret: string;
  createdAt: number;
}

const groupBox: CSSProperties = { ...panelStyle, gap: 12 };
const inputStyle: CSSProperties = { width: '100%', padding: '6px 8px', background: 'var(--cth-paper-100)', border: 'none', boxShadow: 'inset 0 0 0 1px var(--cth-ink-100)', fontSize: 12, lineHeight: '18px', color: 'var(--cth-ink-900)' };
const linkBtn: CSSProperties = { background: 'none', border: 'none', cursor: 'pointer', padding: 0, alignSelf: 'flex-start', fontSize: 12, color: 'var(--cth-ink-500)' };

function draftFromTemplate(t: DataConnectionTemplate, taken: string[]): Draft {
  return {
    isNew: true,
    id: slugify(t.idSuggestion || t.label, taken),
    label: t.label,
    provider: t.provider,
    enabled: true,
    hasSecret: false,
    params: {},
    secret: '',
    createdAt: Date.now()
  };
}

function draftFromRecord(r: DataConnectionRecordView): Draft {
  return {
    isNew: false,
    id: r.id,
    label: r.label,
    provider: r.provider,
    enabled: r.enabled,
    hasSecret: r.hasSecret,
    params: { ...r.params },
    secret: '',
    createdAt: r.createdAt
  };
}

export const DataConnectionsRegistry = (): JSX.Element => {
  const { t } = useTranslation();
  const [view, setView] = useState<View>('list');
  const [rows, setRows] = useState<DataConnectionRecordView[]>([]);
  const [templates, setTemplates] = useState<readonly DataConnectionTemplate[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = (): void => {
    void dataConnectionsClient.list().then(setRows).catch(() => setRows([]));
  };

  useEffect(() => {
    reload();
    void dataConnectionsClient.listTemplates().then(setTemplates).catch(() => setTemplates([]));
  }, []);

  const save = async (): Promise<void> => {
    if (!draft) return;
    const template = templateForProvider(draft.provider);
    if (!template) return;
    setBusy(true);
    setStatus('');
    const record: DataConnectionRecord = {
      id: draft.id,
      label: draft.label.trim(),
      provider: draft.provider,
      enabled: draft.enabled,
      params: draft.params,
      authType: template.authType,
      createdAt: draft.createdAt,
      updatedAt: Date.now()
    };
    const res = await dataConnectionsClient.save(record, draft.secret, { isNew: draft.isNew });
    setBusy(false);
    if (!res.ok) {
      setStatus(res.error === DATA_CONNECTION_ID_TAKEN ? t('dataConnections.errIdTaken') : res.error);
      return;
    }
    setStatus(draft.isNew ? t('dataConnections.added') : t('dataConnections.updated'));
    setView('list');
    setDraft(null);
    reload();
  };

  const test = async (): Promise<void> => {
    if (!draft || draft.isNew) return;
    setBusy(true);
    const res = await dataConnectionsClient.test(draft.id);
    setBusy(false);
    setStatus(res.ok ? t('dataConnections.connected') : (res.error ?? t('dataConnections.testFailed')));
  };

  const remove = async (row: DataConnectionRecordView): Promise<void> => {
    setBusy(true);
    const res = await dataConnectionsClient.remove(row.id);
    setBusy(false);
    setStatus(res.ok ? t('dataConnections.removed', { label: row.label }) : t('dataConnections.couldNotRemove'));
    reload();
  };

  return (
    <div data-settings-group="data-connections" style={{ ...groupBox, scrollMarginTop: 8 }}>
      <div style={groupName}>{t('dataConnections.title')}</div>
      <p style={hint}>{t('dataConnections.blurb')}</p>
      {status && <div style={hint}>{status}</div>}

      {view === 'list' && (
        <>
          {rows.length === 0 && <div style={hint}>{t('dataConnections.empty')}</div>}
          {rows.map((row) => (
            <div key={row.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <DataConnectionIcon id={row.provider} size={36} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{row.label}</div>
                <div style={hint}>{row.live ? (connectionIsReady(row) ? t('dataConnections.ready') : t('dataConnections.notReady')) : t('dataConnections.comingSoon')}</div>
              </div>
              <button type="button" style={linkBtn} onClick={() => { setDraft(draftFromRecord(row)); setView('configure'); setStatus(''); }}>{t('dataConnections.edit')}</button>
              <button type="button" style={linkBtn} onClick={() => { void remove(row); }}>{t('dataConnections.remove')}</button>
            </div>
          ))}
          <PixelButton onClick={() => { setView('gallery'); setStatus(''); }}>{t('dataConnections.add')}</PixelButton>
        </>
      )}

      {view === 'gallery' && (
        <>
          <button type="button" style={linkBtn} onClick={() => setView('list')}>{t('dataConnections.backToList')}</button>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 8 }}>
            {templates.map((template) => (
              <button
                key={template.provider}
                type="button"
                onClick={() => { setDraft(draftFromTemplate(template, rows.map((r) => r.id))); setView('configure'); setStatus(''); }}
                style={{ display: 'flex', gap: 8, alignItems: 'flex-start', textAlign: 'left', padding: 8, background: 'var(--cth-paper-100)', border: 'none', boxShadow: 'inset 0 0 0 1px var(--cth-ink-100)', cursor: 'pointer', color: 'inherit' }}
              >
                <DataConnectionIcon id={template.provider} size={36} />
                <span>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 600 }}>{template.label}</span>
                  <span style={{ ...hint, display: 'block' }}>{providerIsLive(template.provider) ? template.blurb : t('dataConnections.comingSoon')}</span>
                </span>
              </button>
            ))}
          </div>
        </>
      )}

      {view === 'configure' && draft && (
        <ConfigureForm
          draft={draft}
          busy={busy}
          onChange={setDraft}
          onBack={() => { setView(draft.isNew ? 'gallery' : 'list'); setStatus(''); }}
          onSave={() => { void save(); }}
          onTest={() => { void test(); }}
        />
      )}
    </div>
  );
};

const ConfigureForm = ({
  draft, busy, onChange, onBack, onSave, onTest
}: {
  draft: Draft;
  busy: boolean;
  onChange: (next: Draft) => void;
  onBack: () => void;
  onSave: () => void;
  onTest: () => void;
}): JSX.Element => {
  const { t } = useTranslation();
  const template = templateForProvider(draft.provider);
  if (!template) return <div style={hint}>{t('dataConnections.unknown')}</div>;
  const live = providerIsLive(draft.provider);
  return (
    <>
      <button type="button" style={linkBtn} onClick={onBack}>{t('dataConnections.back')}</button>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <DataConnectionIcon id={draft.provider} />
        <div>
          <div style={{ fontSize: 15, fontWeight: 600 }}>{template.label}</div>
          {!live && <div style={hint}>{t('dataConnections.comingSoonDetail')}</div>}
        </div>
      </div>
      <label style={fieldLabel}>
        {t('dataConnections.label')}
        <input style={inputStyle} value={draft.label} onChange={(e) => onChange({ ...draft, label: e.target.value })} />
      </label>
      {template.fields.map((field) => (
        <label key={field.key} style={fieldLabel}>
          {field.label}{field.required ? <span style={requiredMark}> required</span> : null}
          <input
            style={inputStyle}
            placeholder={field.placeholder}
            value={draft.params[field.key] ?? ''}
            onChange={(e) => onChange({ ...draft, params: { ...draft.params, [field.key]: e.target.value } })}
          />
        </label>
      ))}
      <label style={fieldLabel}>
        {template.secretLabel}
        <input
          style={inputStyle}
          type="password"
          autoComplete="off"
          value={draft.secret}
          placeholder={draft.hasSecret ? t('dataConnections.blankKeepsKey') : ''}
          onChange={(e) => onChange({ ...draft, secret: e.target.value })}
        />
      </label>
      <div style={hint}>{template.secretHelp}</div>
      <label style={{ ...fieldLabel, display: 'flex', gap: 8, alignItems: 'center' }}>
        <input type="checkbox" checked={draft.enabled} onChange={(e) => onChange({ ...draft, enabled: e.target.checked })} />
        {t('dataConnections.enabled')}
      </label>
      <div style={{ display: 'flex', gap: 8 }}>
        <PixelButton onClick={onSave} disabled={busy}>{t('dataConnections.save')}</PixelButton>
        {!draft.isNew && live && <PixelButton variant="secondary" onClick={onTest} disabled={busy}>{t('dataConnections.test')}</PixelButton>}
      </div>
    </>
  );
};
