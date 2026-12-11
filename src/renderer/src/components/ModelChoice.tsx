import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { AgentProvider } from '@shared/agentProvider';
import {
  filterOpenRouterModels,
  labelForOpenRouterModel,
  type OpenRouterModel
} from '@shared/openRouterModels';
import { modelsForProvider } from '@/store/config';

/** Searchable rows already loaded from a provider. No baked stand-ins. */
export function ProviderModelSearch({ models, model, onModel, ariaLabel, loading, failed, onRetry, style }: {
  models: readonly OpenRouterModel[];
  model: string | undefined;
  onModel: (model: string) => void;
  ariaLabel: string;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  style?: CSSProperties;
}) {
  const { t } = useTranslation();
  const listId = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const selectedLabel = labelForOpenRouterModel(models, model);
  const shown = useMemo(() => {
    const rows = filterOpenRouterModels(models, query);
    if (model && !rows.some((r) => r.id === model) && !query.trim()) {
      const current = models.find((r) => r.id === model);
      return current ? [current, ...rows.filter((r) => r.id !== model)] : rows;
    }
    return rows;
  }, [models, query, model]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent): void => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);
  useEffect(() => { setActive(0); }, [query, open]);

  const pick = (id: string): void => {
    onModel(id);
    setQuery('');
    setOpen(false);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, Math.max(0, shown.length - 1)));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const row = shown[active];
      if (row) pick(row.id);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      setQuery('');
    }
  };

  const refresh = (
    <button
      type="button"
      onClick={onRetry}
      disabled={loading}
      style={{
        flex: '0 0 auto', border: 'none', background: 'transparent', cursor: loading ? 'default' : 'pointer',
        padding: '0 2px', fontFamily: 'var(--cth-font-ui)', fontSize: 13, lineHeight: '18px',
        color: 'var(--cth-ink-2)', textDecoration: 'underline'
      }}
    >{t('settings.accounts.refreshModels')}</button>
  );
  if (loading && models.length === 0) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 12, lineHeight: '17px', color: 'var(--cth-ink-3)' }}>{t('settings.accounts.modelsLoading')}</span>
        {refresh}
      </div>
    );
  }

  return (
    <div ref={root} style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%', minWidth: 0, boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', minWidth: 0 }}>
      <input
        type="search"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[active] ? `${listId}-${shown[active].id}` : undefined}
        className="cth-input"
        spellCheck={false}
        autoComplete="off"
        dir="ltr"
        placeholder={selectedLabel || t('models.search')}
        value={open ? query : (selectedLabel || '')}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
        onFocus={() => { setOpen(true); setQuery(''); }}
        onKeyDown={onKey}
        style={{ ...style, flex: 1, minWidth: 0, width: 'auto', maxWidth: '100%', boxSizing: 'border-box' }}
      />
      {refresh}
      </div>
      {failed && <span style={{ fontSize: 12, lineHeight: '17px', color: 'var(--cth-ink-3)' }}>{t('settings.accounts.modelsFailed')}</span>}
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          style={{
            position: 'relative', zIndex: 1, margin: 0, padding: 4, width: '100%', boxSizing: 'border-box',
            maxHeight: 200, overflowY: 'auto', listStyle: 'none', background: 'var(--cth-card)',
            borderRadius: 'var(--cth-r-md)',
            boxShadow: 'inset 0 0 0 1px var(--cth-line)'
          }}
        >
          {shown.length === 0 ? (
            <li style={{ padding: '8px 10px', fontSize: 12, color: 'var(--cth-ink-3)' }}>{models.length === 0 ? t('settings.accounts.modelsEmpty') : t('models.noMatch')}</li>
          ) : shown.map((row, i) => (
            <li
              key={row.id}
              id={`${listId}-${row.id}`}
              role="option"
              aria-selected={row.id === model}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => { e.preventDefault(); pick(row.id); }}
              style={{
                padding: '8px 10px', borderRadius: 'var(--cth-r-sm)', cursor: 'pointer',
                background: i === active ? 'var(--cth-sky-light)' : 'transparent',
                fontSize: 13, lineHeight: '18px', color: 'var(--cth-ink-900)'
              }}
            >
              <div>{row.label}</div>
              {row.label !== row.id && (
                <div style={{ fontSize: 11, lineHeight: '14px', color: 'var(--cth-ink-3)', fontFamily: 'var(--cth-font-mono)' }}>{row.id}</div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The model list for one engine. OpenRouter is a searchable pick list from
 *  OpenRouter's catalog — the owner never types a model id. */
export function ModelChoice({ provider, model, onModel, onValidity, ariaLabel, style }: {
  provider: AgentProvider;
  model: string | undefined;
  onModel: (model: string | undefined) => void;
  onValidity?: (ok: boolean) => void;
  ariaLabel: string;
  style?: CSSProperties;
}) {
  const tell = useRef(onValidity);
  tell.current = onValidity;
  useEffect(() => { tell.current?.(true); }, [provider, model]);

  if (provider === 'openrouter') {
    return (
      <OpenRouterModelSearch
        model={model}
        onModel={onModel}
        ariaLabel={ariaLabel}
        style={style}
      />
    );
  }

  const known = modelsForProvider(provider);
  const listed = known.some((row) => (row.id ?? '') === (model ?? ''));
  const options = listed || !model ? known : [...known, { id: model, label: model }];
  return (
    <select
      value={model ?? ''}
      aria-label={ariaLabel}
      className="cth-input"
      style={style}
      onChange={(e) => onModel(e.target.value || undefined)}
    >
      {options.map((row) => <option key={row.id ?? row.label} value={row.id ?? ''}>{row.label}</option>)}
    </select>
  );
}

/** Baked OpenRouter rows as a floor while the live list loads. */
function bakedOpenRouter(): OpenRouterModel[] {
  return modelsForProvider('openrouter')
    .filter((row): row is { id: string; label: string } => typeof row.id === 'string' && row.id.length > 0)
    .map((row) => ({ id: row.id, label: row.label }));
}

function mergeLists(live: OpenRouterModel[], baked: OpenRouterModel[]): OpenRouterModel[] {
  if (live.length === 0) return baked;
  const seen = new Set(live.map((m) => m.id));
  const extra = baked.filter((m) => !seen.has(m.id));
  return extra.length === 0 ? live : [...extra, ...live];
}

function OpenRouterModelSearch({ model, onModel, ariaLabel, style }: {
  model: string | undefined;
  onModel: (model: string | undefined) => void;
  ariaLabel: string;
  style?: CSSProperties;
}) {
  const { t } = useTranslation();
  const listId = useId();
  const baked = useMemo(() => bakedOpenRouter(), []);
  const [live, setLive] = useState<OpenRouterModel[]>([]);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    void window.cth.openRouterModels?.().then((res) => {
      if (alive && Array.isArray(res?.models)) setLive(res.models);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const all = useMemo(() => mergeLists(live, baked), [live, baked]);
  const selectedLabel = labelForOpenRouterModel(all, model);
  const shown = useMemo(() => {
    const rows = filterOpenRouterModels(all, query);
    if (model && !rows.some((r) => r.id === model) && !query.trim()) {
      const current = all.find((r) => r.id === model) ?? { id: model, label: model };
      return [current, ...rows.filter((r) => r.id !== model)];
    }
    return rows;
  }, [all, query, model]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent): void => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  useEffect(() => { setActive(0); }, [query, open]);

  const pick = (id: string): void => {
    onModel(id);
    setQuery('');
    setOpen(false);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, Math.max(0, shown.length - 1)));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const row = shown[active];
      if (row) pick(row.id);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      setQuery('');
    }
  };

  return (
    <div ref={root} style={{ display: 'flex', flexDirection: 'column', gap: 6, position: 'relative' }}>
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[active] ? `${listId}-${shown[active].id}` : undefined}
        className="cth-input"
        spellCheck={false}
        autoComplete="off"
        dir="ltr"
        placeholder={selectedLabel || t('models.search')}
        value={open ? query : (selectedLabel || '')}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
        onFocus={() => { setOpen(true); setQuery(''); }}
        onKeyDown={onKey}
        style={style}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          style={{
            position: 'absolute',
            zIndex: 20,
            top: '100%',
            left: 0,
            right: 0,
            margin: 0,
            padding: 4,
            maxHeight: 240,
            overflowY: 'auto',
            listStyle: 'none',
            background: 'var(--cth-card)',
            borderRadius: 'var(--cth-r-md)',
            boxShadow: 'inset 0 0 0 1px var(--cth-line), 0 8px 24px color-mix(in srgb, var(--cth-ink) 12%, transparent)'
          }}
        >
          {shown.length === 0 ? (
            <li style={{ padding: '8px 10px', fontSize: 12, color: 'var(--cth-ink-3)' }}>{t('models.noMatch')}</li>
          ) : shown.map((row, i) => (
            <li
              key={row.id}
              id={`${listId}-${row.id}`}
              role="option"
              aria-selected={row.id === model}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => { e.preventDefault(); pick(row.id); }}
              style={{
                padding: '8px 10px',
                borderRadius: 'var(--cth-r-sm)',
                cursor: 'pointer',
                background: i === active ? 'var(--cth-sky-light)' : 'transparent',
                fontSize: 13,
                lineHeight: '18px',
                color: 'var(--cth-ink-900)'
              }}
            >
              <div>{row.label}</div>
              {row.label !== row.id && (
                <div style={{ fontSize: 11, lineHeight: '14px', color: 'var(--cth-ink-3)', fontFamily: 'var(--cth-font-mono)' }}>{row.id}</div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
