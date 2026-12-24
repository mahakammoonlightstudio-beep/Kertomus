import { useEffect, useState } from 'react';
import { PRODUCT_HUNT_URL, STUDIO_NAME } from '../../store';
import { useT } from '../../i18nReact';
import { Icon } from '../Icons';
import type { AppInfo } from '../../types';

/**
 * Settings → About: the facts a user needs when something goes wrong — version,
 * where the data lives, whether API keys are encrypted at rest, the license, and
 * one address that actually reaches a human.
 *
 * Layout is deliberately narrow-safe: an auto-fit grid collapses to one column
 * on its own (no media query to drift out of sync), long values ellipsize or
 * wrap instead of pushing the card wider than the pane, and both action rows
 * wrap so a donate/mail button can never stick out of the window.
 */
export function AboutSection() {
  const t = useT();
  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    window.inkwell.appInfo().then(setInfo).catch(() => {});
  }, []);

  return (
    <div className="about-settings">
      <h1 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Icon name="file" size={18} /> {t('settings.about')}</h1>
      <div className="subtitle">{STUDIO_NAME}</div>

      <div className="card" id="set-about-version">
        <div className="about-grid">
          <div className="ag-item">
            <span className="k">{t('about.version')}</span>
            <code>{info?.version || '…'}</code>
          </div>
          <div className="ag-item">
            <span className="k">{t('about.platform')}</span>
            <code>{info?.platform || '…'}</code>
          </div>
          <div className="ag-item">
            <span className="k">{t('about.license')}</span>
            <code>MIT</code>
          </div>
          <div className="ag-item wide">
            <span className="k">{t('data.location')}</span>
            <code className="ag-path" title={info?.dataPath}>{info?.dataPath || '…'}</code>
          </div>
        </div>
      </div>

      <div className="card" id="set-about-vault">
        <div className={`enc-badge ${info?.encryption ? 'on' : 'off'}`}>
          <span className="enc-dot" />
          <div className="enc-text">
            <b>{t('about.vault')}</b>
            <span>{info?.encryption ? t('data.encOn') : t('data.encOff')}</span>
            <span className="hint">{t('about.vaultHint')}</span>
          </div>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>{STUDIO_NAME}</h3>
        <div className="hint">{t('about.localFirst')}</div>
        <p className="about-hook">{t('about.hook')}</p>
        <div className="about-made">
          <span>{t('about.made')}</span>
          <span>·</span>
          <span>MIT</span>
        </div>
        <div className="about-actions" style={{ marginTop: 12 }}>
          <button className="small" onClick={() => window.inkwell.openExternal(PRODUCT_HUNT_URL)}>
            <Icon name="sparkle" size={13} /> Product Hunt ↗
          </button>
        </div>
      </div>
    </div>
  );
}
