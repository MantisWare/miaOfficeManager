import { useEffect, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { voicesFor, WHISPER_MODELS, type VoiceProgress, type VoicePublicStatus } from '@shared/voiceCatalog';
import { groupName, hint, panelStyle } from './fieldText';
import { PixelButton } from './PixelButton';

const group: CSSProperties = { ...panelStyle, gap: 10 };
const inputStyle: CSSProperties = {
  width: '100%',
  padding: '7px 10px',
  background: 'var(--cth-card)',
  border: 'none',
  fontFamily: 'var(--cth-font-ui)',
  fontSize: 13,
  color: 'var(--cth-ink)',
  outline: 'none'
};

/**
 * Settings, Voice: the GPT sign-in, speech model, and voice Mia reads with.
 * The key is saved by main and never comes back in the status.
 */
export function VoiceSettings() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<VoicePublicStatus | null>(null);
  const [key, setKey] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<VoiceProgress | null>(null);

  const refresh = (): void => {
    void window.cth.voiceStatus().then(setStatus).catch(() => undefined);
  };

  useEffect(() => { refresh(); }, []);
  useEffect(() => window.cth.onVoiceState(setStatus), []);
  useEffect(() => window.cth.onVoiceProgress(setProgress), []);

  const saveKey = (): void => {
    if (busy || key.trim().length < 8) return;
    setBusy(true);
    void window.cth.voiceSetKey(key.trim()).then((res) => {
      setBusy(false);
      if (!res.ok) { setNote(res.error ?? t('settings.voice.keyFailed')); return; }
      setKey('');
      setNote('');
      if (res.status) setStatus(res.status);
    }).catch(() => { setBusy(false); setNote(t('settings.voice.keyFailed')); });
  };

  const clearKey = (): void => {
    setBusy(true);
    void window.cth.voiceClearKey().then((res) => {
      setBusy(false);
      if (res.status) setStatus(res.status);
    }).catch(() => setBusy(false));
  };

  const choose = (speechModel: string, voiceName: string): void => {
    void window.cth.voiceSetSpeech(speechModel, voiceName).then((res) => {
      if (res.status) setStatus(res.status);
    }).catch(() => undefined);
  };

  const sample = (): void => {
    if (!status || busy) return;
    setBusy(true);
    setNote('');
    void window.cth.voiceSample(t('settings.voice.sampleLine')).then((res) => {
      setBusy(false);
      if (res.status) setStatus(res.status);
      if (res.ok) return;
      if (res.error === 'busy') setNote(t('settings.voice.sampleBusy'));
      else if (res.error === 'unable') setNote(t('settings.voice.sampleUnable'));
      else setNote(t('settings.voice.sampleFailed'));
    }).catch(() => { setBusy(false); setNote(t('settings.voice.sampleFailed')); });
  };

  const model = status?.speechModel ?? '';
  const voice = status?.voiceName ?? '';
  const canSample = !!status && status.credential === 'accepted' && model.length > 0 && voice.length > 0 && status.phase !== 'thinking' && status.phase !== 'speaking';
  const whisperId = status?.whisperId ?? 'small';
  const percent = progress && progress.total > 0 ? Math.min(100, Math.round((progress.written / progress.total) * 100)) : 0;

  const chooseWhisper = (id: string): void => {
    void window.cth.voiceSetWhisper(id).then((res) => {
      if (res.status) setStatus(res.status);
    }).catch(() => undefined);
  };

  const download = (): void => {
    if (busy) return;
    setBusy(true);
    setNote('');
    setProgress(null);
    void window.cth.voiceDownloadWhisper(whisperId).then((res) => {
      setBusy(false);
      setProgress(null);
      if (res.status) setStatus(res.status);
      if (res.ok) return;
      setNote(res.error === 'cmake' ? t('settings.voice.cmakeMissing') : t('settings.voice.downloadFailed'));
    }).catch(() => { setBusy(false); setProgress(null); setNote(t('settings.voice.downloadFailed')); });
  };

  const checkMic = (): void => {
    if (busy) return;
    setBusy(true);
    setNote(t('settings.voice.setupHint', { phrase: t('settings.voice.setupPhrase') }));
    void window.cth.voiceCheckMic().then((res) => {
      setBusy(false);
      if (res.status) setStatus(res.status);
      if (res.ok) { setNote(t('settings.voice.ready')); return; }
      if (res.error === 'permission') setNote(t('settings.voice.permissionDenied'));
      else if (res.error === 'engine' || res.error === 'missing') setNote(t('settings.voice.engineFailed'));
      else if (res.error === 'busy') setNote(t('settings.voice.sampleBusy'));
      else setNote(t('settings.voice.setupFailed'));
    }).catch(() => { setBusy(false); setNote(t('settings.voice.setupFailed')); });
  };

  return (
    <div style={group}>
      <h3 style={groupName}>{t('settings.voice.title')}</h3>
      <span style={hint}>{t('settings.voice.desc')}</span>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--cth-ink)' }}>{t('settings.voice.key')}</span>
        <span style={hint}>{t('settings.voice.keyHint')}</span>
        <input
          type="password"
          autoComplete="off"
          className="cth-input"
          style={inputStyle}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          aria-label={t('settings.voice.key')}
        />
      </label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <PixelButton variant="primary" size="sm" disabled={busy || key.trim().length < 8} onClick={saveKey}>{t('settings.voice.saveKey')}</PixelButton>
        {status?.hasKey === true && (
          <PixelButton variant="secondary" size="sm" disabled={busy} onClick={clearKey}>{t('settings.voice.clearKey')}</PixelButton>
        )}
      </div>
      {status?.hasKey === true && <span style={hint}>{t('settings.voice.usingKey')}</span>}
      {status?.hasKey !== true && status?.codexAvailable === true && status.credential !== 'unable' && (
        <span style={hint}>{t('settings.voice.usingCodex')}</span>
      )}
      {status?.credential === 'unable' && status.hasKey === true && <span style={hint}>{t('settings.voice.keyUnable')}</span>}
      {status?.credential === 'unable' && status.hasKey !== true && <span style={hint}>{t('settings.voice.codexUnable')}</span>}
      {status && status.hasKey !== true && status.codexAvailable !== true && <span style={hint}>{t('settings.voice.needKey')}</span>}
      <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--cth-ink)' }}>{t('settings.voice.model')}</span>
        <select
          className="cth-input"
          style={inputStyle}
          value={model}
          aria-label={t('settings.voice.model')}
          onChange={(e) => {
            const next = e.target.value;
            if (next.length === 0) return;
            const voices = voicesFor(next);
            const keep = voices.includes(voice) ? voice : (voices[0] ?? '');
            choose(next, keep);
          }}
        >
          <option value="">{t('settings.voice.model')}</option>
          {(status?.models ?? []).map((id) => <option key={id} value={id}>{id}</option>)}
        </select>
      </label>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--cth-ink)' }}>{t('settings.voice.voice')}</span>
        <select
          className="cth-input"
          style={inputStyle}
          value={voice}
          aria-label={t('settings.voice.voice')}
          onChange={(e) => choose(model, e.target.value)}
        >
          <option value="">{t('settings.voice.voice')}</option>
          {(status?.voices ?? []).map((id) => <option key={id} value={id}>{id}</option>)}
        </select>
      </label>
      <PixelButton variant="secondary" size="sm" disabled={!canSample || busy} onClick={sample}>{t('settings.voice.sample')}</PixelButton>
      <h3 style={groupName}>{t('settings.voice.hearing')}</h3>
      <span style={hint}>{t('settings.voice.hearingDesc')}</span>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--cth-ink)' }}>{t('settings.voice.whisperModel')}</span>
        <select
          className="cth-input"
          style={inputStyle}
          value={whisperId}
          aria-label={t('settings.voice.whisperModel')}
          onChange={(e) => chooseWhisper(e.target.value)}
        >
          {WHISPER_MODELS.map((row) => <option key={row.id} value={row.id}>{row.id}</option>)}
        </select>
      </label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <PixelButton variant="primary" size="sm" disabled={busy} onClick={download}>{t('settings.voice.download')}</PixelButton>
        <PixelButton variant="secondary" size="sm" disabled={busy || status?.whisperInstalled !== true} onClick={checkMic}>{t('settings.voice.checkMic')}</PixelButton>
      </div>
      {progress && (
        <span style={hint}>
          {progress.phase === 'engine' && progress.total === 0
            ? t('settings.voice.preparing')
            : t('settings.voice.downloading', { percent })}
        </span>
      )}
      {status?.whisperReady === true && <span style={hint}>{t('settings.voice.ready')}</span>}
      {status?.whisperReady !== true && status?.whisperInstalled === true && <span style={hint}>{t('settings.voice.installed')}</span>}
      <span style={hint}>{t('settings.voice.setupHint', { phrase: t('settings.voice.setupPhrase') })}</span>
      {note.length > 0 && <span role="alert" style={hint}>{note}</span>}
    </div>
  );
}
