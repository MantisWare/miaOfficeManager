import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { AgentProvider } from '@shared/agentProvider';
import { ENGINE_CODEX_PTY, type EngineSetupStatus } from '@shared/engineSetup';
import { useResolvedGodName } from '@/hooks/useResolvedGodName';
import { modelsForProvider, providerPreset } from '@/store/config';
import { ProviderModelSearch } from './ModelChoice';
import { refreshNeedsYou, useNeedsYou } from '@/shell/useNeedsYou';
import { Dialog } from '@/shell/Dialog';
import { ClaudeSignInSettings } from './ClaudeSignInSettings';
import { GetMiaReady, OpenRouterKeyForm } from './GetMiaReady';
import { Icon } from './Icon';
import { InfoTip } from './InfoTip';
import { ModelChoice } from './ModelChoice';
import { PixelButton } from './PixelButton';
import { PtyTerminalView } from './PtyTerminalView';
import { hint, Panel } from './fieldText';

type AccountId = 'claude' | 'codex' | 'openrouter';

interface AccountFacts {
  openrouter: boolean;
  codexInstalled: boolean;
  codexSignedIn: boolean;
  claudeConnected: boolean;
  claudeCliSignedIn: boolean;
}

const ORDER: AccountId[] = ['claude', 'codex', 'openrouter'];

/**
 * Settings, Agents: the accounts the office can use, and nothing else.
 * Plus opens a modal to add Claude Code, Codex, or an OpenRouter key, and
 * to choose the model Mia runs on for that account.
 */
export function EngineAccounts({ miaProvider, miaModel, accountModels, onMiaModel, onMakeDefault, onSave }: {
  miaProvider: AgentProvider;
  miaModel?: string;
  accountModels?: Partial<Record<AccountId, string>>;
  onMiaModel: (provider: AccountId, model: string) => void;
  onMakeDefault: (provider: AccountId, model: string) => void;
  onSave: () => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const godName = useResolvedGodName();
  const { engineSetup } = useNeedsYou();
  const [facts, setFacts] = useState<AccountFacts | null>(null);
  const [editing, setEditing] = useState<AccountId | 'pick' | null>(null);
  const [fromAdd, setFromAdd] = useState(false);

  const read = useCallback(() => {
    void window.cth.enginesAccounts().then(setFacts).catch(() => undefined);
  }, []);
  useEffect(() => { read(); }, [read]);
  useEffect(() => window.cth.onEngineSetupChanged(() => { read(); }), [read]);

  const ready: Record<AccountId, boolean> = {
    claude: engineSetup?.applies === true && engineSetup.installed === true,
    codex: facts?.codexSignedIn === true,
    openrouter: facts?.openrouter === true
  };
  const signedIn: Record<AccountId, boolean> = {
    claude: engineSetup?.signedIn === true,
    codex: facts?.codexSignedIn === true,
    openrouter: facts?.openrouter === true
  };
  const connected: Record<AccountId, boolean> = {
    claude: facts?.claudeConnected === true || (engineSetup?.method !== 'apiKey' && engineSetup?.signedIn === true),
    codex: facts?.codexSignedIn === true,
    openrouter: facts?.openrouter === true
  };
  const listed = ORDER.filter((id) => signedIn[id]);
  const sole = listed.length === 1 ? listed[0] : null;
  const modelFor = (id: AccountId): string | undefined => {
    const saved = accountModels?.[id] ?? (miaProvider === id ? miaModel : undefined);
    if (saved !== undefined && saved.length > 0) return saved;
    if (sole === id) return providerPreset(id).recommendedOrchestratorModel;
    return undefined;
  };
  const isOfficeDefault = (id: AccountId): boolean => miaProvider === id || sole === id;
  useEffect(() => {
    if (facts === null || sole === null) return;
    const model = modelFor(sole);
    if (model === undefined) return;
    if (miaProvider === sole && (accountModels?.[sole] ?? miaModel) === model) return;
    onMakeDefault(sole, model);
  }, [facts, sole, miaProvider, miaModel, accountModels, onMakeDefault]);

  return (
    <Panel
      title={t('settings.accounts.title')}
      info={t('settings.accounts.hint', { godName })}
      action={(
        <button type="button" aria-label={t('settings.accounts.add')} onClick={() => { setFromAdd(true); setEditing('pick'); }} style={plus}>
          <Icon name="plus" size={0.9} />
        </button>
      )}
    >
      {listed.map((id) => {
        const chosen = modelFor(id);
        const isDefault = isOfficeDefault(id);
        return (
          <div key={id} style={row}>
            <button type="button" onClick={() => { setFromAdd(false); setEditing(id); }} style={rowMain}>
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--cth-ink)' }}>{accountName(id, t)}</span>
                <span style={hint}>{accountStatus(id, t, engineSetup, facts)}</span>
              </span>
              {chosen && <span style={{ ...hint, flex: 'none' }}>{modelName(id, chosen)}</span>}
            </button>
            <button
              type="button"
              aria-pressed={isDefault}
              aria-label={isDefault ? t('settings.accounts.isDefault', { godName }) : t('settings.accounts.makeDefault', { godName })}
              onClick={() => {
                if (!chosen) { setFromAdd(false); setEditing(id); return; }
                onMakeDefault(id, chosen);
              }}
              style={{ ...starBtn, color: isDefault ? 'var(--cth-indigo)' : 'var(--cth-ink-3)' }}
            >
              <Icon name="star" size={0.9} filled={isDefault} />
            </button>
          </div>
        );
      })}
      {editing !== null && (
        <AccountDialog
          editing={editing}
          ready={ready}
          facts={facts}
          signedIn={signedIn}
          connected={connected}
          miaModel={editing === 'pick' ? undefined : modelFor(editing)}
          sharedDefault={editing !== 'pick' && isOfficeDefault(editing)}
          fromAdd={fromAdd}
          claudeMethod={engineSetup?.method}
          onPick={(id) => setEditing(id)}
          onBack={() => setEditing('pick')}
          onMiaModel={onMiaModel}
          onMakeDefault={onMakeDefault}
          onSave={onSave}
          onClose={() => { setFromAdd(false); setEditing(null); }}
          onSaved={read}
        />
      )}
    </Panel>
  );
}

function AccountDialog({ editing, fromAdd, ready, facts, signedIn, connected, miaModel, sharedDefault, claudeMethod, onPick, onBack, onMiaModel, onMakeDefault, onSave, onClose, onSaved }: {
  editing: AccountId | 'pick';
  fromAdd: boolean;
  ready: Record<AccountId, boolean>;
  facts: AccountFacts | null;
  signedIn: Record<AccountId, boolean>;
  connected: Record<AccountId, boolean>;
  miaModel?: string;
  sharedDefault: boolean;
  claudeMethod?: EngineSetupStatus['method'];
  onPick: (id: AccountId) => void;
  onBack: () => void;
  onMiaModel: (provider: AccountId, model: string) => void;
  onMakeDefault: (provider: AccountId, model: string) => void;
  onSave: () => Promise<boolean>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const godName = useResolvedGodName();
  const provider = editing === 'pick' ? null : editing;
  const title = provider === null ? t('settings.accounts.addTitle') : accountName(provider, t);
  const canRemove = provider !== null && signedIn[provider];
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeFailed, setRemoveFailed] = useState(false);
  const [usingCli, setUsingCli] = useState(false);
  const [useCliFailed, setUseCliFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setConfirming(false);
    setRemoveFailed(false);
  }, [provider]);
  const doRemove = async (): Promise<void> => {
    if (provider === null) return;
    setRemoving(true);
    setRemoveFailed(false);
    const res = await window.cth.engineSetupRemoveAccount(provider).catch(() => ({ ok: false as const }));
    setRemoving(false);
    if (!res.ok) {
      setRemoveFailed(true);
      return;
    }
    onSaved();
    refreshNeedsYou();
    onClose();
  };
  const useCli = async (): Promise<void> => {
    setUsingCli(true);
    setUseCliFailed(false);
    const res = await window.cth.engineSetupUseCliAccount().catch(() => ({ ok: false as const }));
    setUsingCli(false);
    if (!res.ok) {
      setUseCliFailed(true);
      return;
    }
    onSaved();
    refreshNeedsYou();
  };
  const save = async (): Promise<void> => {
    setSaving(true);
    const ok = await onSave().catch(() => false);
    setSaving(false);
    if (ok) onClose();
  };
  return (
    <Dialog title={title} onClose={onClose} busy={removing || saving} zIndex={400} width={560} footer={(
      <>
        {confirming ? (
          <PixelButton variant="secondary" size="md" onClick={() => setConfirming(false)} disabled={removing} style={{ marginInlineEnd: 'auto' }}>{t('common.cancel')}</PixelButton>
        ) : (provider !== null && fromAdd) || canRemove ? (
          <span style={{ marginInlineEnd: 'auto', display: 'inline-flex', gap: 8 }}>
            {provider !== null && fromAdd && (
              <PixelButton variant="secondary" size="md" onClick={onBack}>{t('common.back')}</PixelButton>
            )}
            {canRemove && (
              <PixelButton variant="secondary" size="md" onClick={() => { setRemoveFailed(false); setConfirming(true); }}>{t('settings.accounts.remove')}</PixelButton>
            )}
          </span>
        ) : null}
        {confirming ? (
          <PixelButton variant="destructive" size="md" onClick={() => void doRemove()} disabled={removing}>{t('settings.accounts.remove')}</PixelButton>
        ) : (
          <PixelButton variant="primary" size="md" onClick={() => void save()} disabled={saving}>{saving ? t('settings.saving') : t('common.save')}</PixelButton>
        )}
      </>
    )}>
      {provider === null ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={hint}>{t('settings.accounts.choose')}</span>
          {ORDER.map((id) => (
            <button key={id} type="button" onClick={() => onPick(id)} style={choice}>
              {accountName(id, t)}
            </button>
          ))}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {provider === 'claude' && (ready.claude ? <ClaudeSignInSettings embedded /> : <GetMiaReady manage />)}
          {provider === 'claude' && claudeMethod === 'apiKey' && facts?.claudeCliSignedIn === true && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={hint}>{t('settings.accounts.useCliHint')}</span>
              <div>
                <PixelButton variant="secondary" size="sm" disabled={usingCli} onClick={() => void useCli()}>{t('settings.accounts.useCli')}</PixelButton>
              </div>
              {useCliFailed && <span style={hint}>{t('settings.accounts.useCliFailed')}</span>}
            </div>
          )}
          {provider === 'codex' && (
            <CodexAccount installed={facts?.codexInstalled === true} signedIn={facts?.codexSignedIn === true} onChange={onSaved} />
          )}
          {provider === 'openrouter' && <OpenRouterKeyForm saved={facts?.openrouter === true} onSaved={onSaved} />}
          {confirming && <span style={hint}>{removeNote(provider, claudeMethod, t)}</span>}
          {removeFailed && <span style={hint}>{t('settings.accounts.removeFailed')}</span>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: 'var(--cth-ink)' }}>
              {t('settings.agentsModels.defaultModel')}
              <InfoTip text={t('settings.agentsModels.defaultModelDesc', { godName })} />
              {connected[provider] && (
                <button
                  type="button"
                  aria-pressed={sharedDefault && miaModel !== undefined}
                  disabled={miaModel === undefined}
                  aria-label={sharedDefault && miaModel !== undefined ? t('settings.accounts.isDefault', { godName }) : t('settings.accounts.makeDefault', { godName })}
                  onClick={() => { if (miaModel !== undefined) onMakeDefault(provider, miaModel); }}
                  style={{ ...starBtn, color: sharedDefault && miaModel !== undefined ? 'var(--cth-indigo)' : 'var(--cth-ink-3)' }}
                >
                  <Icon name="star" size={0.9} filled={sharedDefault && miaModel !== undefined} />
                </button>
              )}
            </span>
            {connected[provider] ? (
              <MiaModelPicker
                provider={provider}
                selected={miaModel}
                onPick={(id) => onMiaModel(provider, id)}
              />
            ) : (
              <span style={hint}>{t('settings.accounts.modelsAfterSignIn')}</span>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}

function MiaModelPicker({ provider, selected, onPick }: {
  provider: AccountId;
  selected?: string;
  onPick: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [models, setModels] = useState<{ id: string; label: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setLoading(true);
    setFailed(false);
    void window.cth.accountModels(provider).then((res) => {
      setModels(res.models);
      setFailed(res.failed === true);
      setLoading(false);
    }).catch(() => {
      setModels([]);
      setFailed(true);
      setLoading(false);
    });
  }, [provider]);
  useEffect(() => { load(); }, [load]);
  return (
    <ProviderModelSearch
      models={models}
      model={selected}
      ariaLabel={t('settings.agentsModels.defaultModel')}
      loading={loading}
      failed={failed}
      onRetry={load}
      onModel={onPick}
      style={{ width: '100%' }}
    />
  );
}

function CodexAccount({ installed, signedIn, onChange }: { installed: boolean; signedIn: boolean; onChange: () => void }) {
  const { t } = useTranslation();
  const [waiting, setWaiting] = useState(false);
  const [details, setDetails] = useState(false);
  useEffect(() => window.cth.onEngineSetupChanged((e) => {
    if (e.id !== ENGINE_CODEX_PTY) return;
    setWaiting(false);
    setDetails(false);
    onChange();
  }), [onChange]);
  useEffect(() => {
    if (!waiting) return;
    const iv = setInterval(onChange, 2000);
    return () => clearInterval(iv);
  }, [waiting, onChange]);
  const signIn = async () => {
    setWaiting(true);
    const res = await window.cth.engineSetupCodexSignIn().catch(() => ({ ok: false as const }));
    if (!res.ok) setWaiting(false);
  };
  const status = !installed
    ? t('settings.accounts.codexMissing')
    : waiting
      ? t('settings.accounts.codexWaiting')
      : signedIn
        ? t('settings.accounts.codexSaved')
        : t('settings.accounts.codexTip');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span style={hint}>{status}</span>
      {installed && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <PixelButton variant={signedIn ? 'secondary' : 'primary'} size="sm" onClick={() => void signIn()}>
            {signedIn ? t('settings.accounts.codexAgain') : t('settings.accounts.codexSignIn')}
          </PixelButton>
          {waiting && (
            <button type="button" onClick={() => setDetails((d) => !d)} style={link}>
              {details ? t('engineSetup.hideDetails') : t('engineSetup.showDetails')}
            </button>
          )}
        </div>
      )}
      {waiting && details && (
        <div style={{ height: 168, borderRadius: 'var(--cth-r-md)', overflow: 'hidden', boxShadow: 'inset 0 0 0 1px var(--cth-line)' }}>
          <PtyTerminalView key={ENGINE_CODEX_PTY} ptyId={ENGINE_CODEX_PTY} embedded />
        </div>
      )}
    </div>
  );
}

function removeNote(id: AccountId, claudeMethod: EngineSetupStatus['method'] | undefined, t: (key: string) => string): string {
  switch (id) {
    case 'openrouter':
      return t('settings.accounts.removeOpenRouter');
    case 'codex':
      return t('settings.accounts.removeCodex');
    case 'claude':
      return claudeMethod === 'apiKey' ? t('settings.accounts.removeClaudeKey') : t('settings.accounts.removeClaude');
    default: {
      const unreachable: never = id;
      return unreachable;
    }
  }
}

function accountName(id: AccountId, t: (key: string) => string): string {
  if (id === 'claude') return t('engineSetup.claude');
  if (id === 'codex') return 'Codex';
  return t('engineSetup.openRouter');
}

function accountStatus(
  id: AccountId,
  t: (key: string, opts?: Record<string, string>) => string,
  engineSetup: EngineSetupStatus | null | undefined,
  facts: AccountFacts | null
): string {
  if (id === 'claude') {
    if (engineSetup?.method === 'apiKey' && engineSetup.signedIn === true) return t('engineSetup.usingApiKey');
    if (engineSetup?.email) return t('engineSetup.signedInAs', { email: engineSetup.email });
    if (engineSetup?.signedIn === true) return t('engineSetup.signedIn');
    return t('engineSetup.cardSignedOut');
  }
  if (id === 'codex') return t('settings.accounts.codexSaved');
  return facts?.openrouter === true ? t('engineSetup.openRouterSaved') : '';
}

function modelName(provider: AccountId, id: string): string {
  return modelsForProvider(provider).find((m) => m.id === id)?.label ?? id;
}

const plus: CSSProperties = {
  width: 28, height: 28, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  border: 'none', borderRadius: 999, cursor: 'pointer', padding: 0,
  background: 'var(--cth-cream-100)', color: 'var(--cth-ink)'
};
const row: CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 4,
  width: '100%', borderRadius: 'var(--cth-r-md)', background: 'var(--cth-card)'
};
const rowMain: CSSProperties = {
  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
  flex: 1, minWidth: 0, textAlign: 'start', border: 'none', cursor: 'pointer',
  padding: '8px 10px', borderRadius: 'var(--cth-r-md)', background: 'transparent', color: 'var(--cth-ink)'
};
const starBtn: CSSProperties = {
  width: 28, height: 28, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  border: 'none', borderRadius: 999, cursor: 'pointer', padding: 0, flex: 'none', background: 'transparent'
};
const choice: CSSProperties = {
  textAlign: 'start', border: 'none', cursor: 'pointer',
  borderRadius: 'var(--cth-r-md)', padding: '10px 12px',
  background: 'var(--cth-cream-100)', color: 'var(--cth-ink)',
  fontFamily: 'var(--cth-font-ui)', fontSize: 14, fontWeight: 600
};
const link: CSSProperties = {
  minHeight: 28, padding: 0, border: 'none', background: 'transparent', cursor: 'pointer',
  fontFamily: 'var(--cth-font-ui)', fontSize: 12, color: 'var(--cth-ink-2)', textDecoration: 'underline'
};
