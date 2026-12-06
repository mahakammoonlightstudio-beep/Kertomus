import { useData, useSettings } from '../../store';
import { useT } from '../../i18nReact';
import { LANGS, type Lang } from '../../i18n';
import { Icon } from '../Icons';

/**
 * General is the calm front door: language, interface scale, and a compact
 * studio snapshot. Appearance keeps the expressive choices (theme, type,
 * colours); this page keeps the choices every writer needs first.
 */
export function GeneralSection() {
  const t = useT();
  const settings = useSettings();
  const providers = useData((s) => s.providers);
  const projects = useData((s) => s.projects);

  const enabledProviders = providers.filter((p) => p.enabled);
  const modelCount = enabledProviders.reduce(
    (n, p) => n + (Array.isArray(p.models) ? p.models.length : 0),
    0
  );

  return (
    <div className="general-settings">
      <h1 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon name="settings" size={18} /> {t('settings.general')}
      </h1>
      <div className="subtitle">{t('general.sub')}</div>

      <div className="card" id="set-language">
        <div className="settings-card-head">
          <div>
            <h3>{t('appearance.language')}</h3>
            <div className="hint">{t('appearance.languageHint')}</div>
          </div>
          <span className="settings-card-icon"><Icon name="chat" size={15} /></span>
        </div>
        <select
          value={settings.lang}
          onChange={(e) => settings.set('lang', e.target.value as Lang)}
          style={{ maxWidth: 300 }}
          aria-label={t('appearance.language')}
        >
          {LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>
      </div>

      <div className="card" id="set-ui-layout">
        <div className="settings-card-head">
          <div>
            <h3>{t('appearance.uiLayout')}</h3>
            <div className="hint">{t('general.layoutHint')}</div>
          </div>
          <span className="settings-card-icon"><Icon name="panelLeft" size={15} /></span>
        </div>
        <div className="field">
          <label>{t('appearance.uiScale')}: {Math.round(settings.uiScale * 100)}%</label>
          <input
            type="range" min={85} max={125} step={5}
            value={Math.round(settings.uiScale * 100)}
            onChange={(e) => settings.set('uiScale', Number(e.target.value) / 100)}
            style={{ width: 280 }}
          />
        </div>
        <div className="grid-2">
          <div className="field">
            <label>{t('appearance.density')}</label>
            <select
              value={settings.uiDensity}
              onChange={(e) => settings.set('uiDensity', e.target.value as 'comfortable' | 'compact')}
            >
              <option value="comfortable">{t('appearance.density.comfortable')}</option>
              <option value="compact">{t('appearance.density.compact')}</option>
            </select>
          </div>
          <div className="field">
            <label>{t('appearance.radius')}: {settings.uiRadius}px</label>
            <input
              type="range" min={4} max={18}
              value={settings.uiRadius}
              onChange={(e) => settings.set('uiRadius', Number(e.target.value))}
            />
          </div>
        </div>
      </div>

      <div className="card" id="set-general-overview">
        <div className="settings-card-head">
          <div>
            <h3>{t('general.overview')}</h3>
            <div className="hint">{t('general.overviewHint')}</div>
          </div>
          <span className="settings-card-icon"><Icon name="book" size={15} /></span>
        </div>
        <div className="general-facts">
          <div className="general-fact">
            <span>{t('general.version')}</span>
            <b>{settings.version ? `v${settings.version}` : '…'}</b>
          </div>
          <div className="general-fact">
            <span>{t('general.providers')}</span>
            <b>{enabledProviders.length}</b>
          </div>
          <div className="general-fact">
            <span>{t('general.models')}</span>
            <b>{modelCount}</b>
          </div>
          <div className="general-fact">
            <span>{t('app.projects')}</span>
            <b>{projects.length}</b>
          </div>
        </div>
      </div>
    </div>
  );
}
