import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../i18nReact';
import type { Provider } from '../types';
import { Popover } from './Ui';
import { Icon } from './Icons';
import { groupModelCount, groupModels } from '../lib/modelGroups';
import { isLocalEndpoint } from '../lib/modelCaps';

/**
 * One model picker for every desk. It searches as you type and keeps each
 * provider/API-key connection in its own section, so two keys never turn into
 * one undifferentiated list of model names.
 */
export function ModelPicker({
  providers,
  value,
  onPick,
  placeholder,
  triggerClassName = 'model-picker-trigger',
  triggerTitle,
  ariaLabel,
  align = 'right',
  width = 380,
  className = '',
  active,
  autoLabel,
  autoActive,
  onAuto,
  disabled
}: {
  providers: Provider[];
  value?: string | null;
  onPick: (model: string, provider: Provider) => void;
  placeholder?: string;
  triggerClassName?: string;
  triggerTitle?: string;
  ariaLabel?: string;
  align?: 'left' | 'right';
  width?: number;
  className?: string;
  /** Settings can disambiguate the same model id on two providers. */
  active?: (provider: Provider, model: string) => boolean;
  autoLabel?: string;
  autoActive?: boolean;
  onAuto?: () => void;
  disabled?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const groups = useMemo(
    () => groupModels(providers, query, { enabledOnly: true }),
    [providers, query]
  );
  const count = groupModelCount(groups);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [open]);

  function pick(provider: Provider, model: string) {
    setOpen(false);
    onPick(model, provider);
  }

  const label = value || placeholder || t('model.choose');

  return (
    <div className={`model-picker ${className}`.trim()}>
      <button
        type="button"
        className={triggerClassName}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={ariaLabel || t('model.choose')}
        title={triggerTitle || (value ? value : t('composer.noModelsTitle'))}
        disabled={disabled}
      >
        <span className="mp-trigger-label">{label}</span>
        <Icon name="chevronDown" size={12} />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} align={align} width={width}>
        <div className="model-picker-menu">
          <div className="mp-search">
            <Icon name="search" size={13} />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('model.searchPlaceholder')}
              aria-label={t('model.searchPlaceholder')}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                const hit = groups[0];
                if (hit) pick(hit.provider, hit.models[0]);
              }}
            />
            {query && (
              <button
                type="button"
                className="small ghost"
                aria-label={t('confirm.cancel')}
                onClick={() => { setQuery(''); inputRef.current?.focus(); }}
              >
                <Icon name="x" size={12} />
              </button>
            )}
          </div>

          {onAuto && (
            <button
              type="button"
              className={`mp-auto ${autoActive ? 'active' : ''}`}
              onClick={() => { setOpen(false); onAuto(); }}
            >
              <Icon name="sparkle" size={13} />
              <span>{autoLabel || t('models.auto')}</span>
              {autoActive && <Icon name="check" size={13} />}
            </button>
          )}

          <div className="mp-list" role="listbox" aria-label={t('model.choose')}>
            {groups.map(({ provider, models }) => (
              <section className="mp-provider" key={provider.id}>
                <div className="mp-provider-head">
                  <span className="mp-dot" aria-hidden="true" />
                  <span className="mp-provider-name">{provider.name}</span>
                  {isLocalEndpoint(provider.baseUrl, provider.local) && (
                    <span className="mp-local" data-testid="model-picker-local" title={t('providers.localHint')}>
                      <Icon name="cpu" size={9} /> {t('chat.localBadge')}
                    </span>
                  )}
                  <span className="mp-provider-count">
                    {t(models.length === 1 ? 'model.providerOne' : 'model.providerModels').replace('{n}', String(models.length))}
                  </span>
                </div>
                {models.map((model) => {
                  const isActive = active ? active(provider, model) : model === value;
                  return (
                    <button
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      key={`${provider.id}::${model}`}
                      className={`mp-model ${isActive ? 'active' : ''}`}
                      onClick={() => pick(provider, model)}
                      title={`${provider.name} · ${model}`}
                    >
                      <span className="mp-model-name">{model}</span>
                      {isActive && <Icon name="check" size={13} />}
                    </button>
                  );
                })}
              </section>
            ))}
          </div>

          {count === 0 && (
            <div className="mp-empty">
              <Icon name="cpu" size={18} />
              <span>{query.trim() ? t('model.noMatches') : t('model.noModels')}</span>
            </div>
          )}
          <div className="mp-foot">
            <span>{t('model.groupedHint')}</span>
            {query.trim() && <span>{count} {t(count === 1 ? 'model.resultOne' : 'model.results')}</span>}
          </div>
        </div>
      </Popover>
    </div>
  );
}
