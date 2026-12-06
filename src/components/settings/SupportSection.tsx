import { useState } from 'react';
import { FEEDBACK_EMAIL, DONATE_LINKS, useData, useUi } from '../../store';
import { useT } from '../../i18nReact';
import { Icon } from '../Icons';

/**
 * Support is a destination, not a footnote: help, a real address, and the
 * optional ways to keep the studio going. About stays factual (version,
 * licence, vault); this page is about getting unstuck and saying hello.
 */
export function SupportSection() {
  const t = useT();
  const [copied, setCopied] = useState(false);

  function openGuide(slug = 'getting-started') {
    useData.getState().setGuideSlug(slug);
    useData.getState().navigate('guide');
  }

  async function copyEmail() {
    try {
      await navigator.clipboard?.writeText(FEEDBACK_EMAIL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch { /* clipboard unavailable — the mailto link still works */ }
  }

  return (
    <div className="support-settings">
      <h1 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon name="heart" size={18} /> {t('settings.support')}
      </h1>
      <div className="subtitle">{t('support.sub')}</div>

      <div className="card support-hero" id="set-support-guide">
        <span className="support-hero-icon"><Icon name="book" size={22} /></span>
        <div className="support-hero-copy">
          <h3>{t('support.helpTitle')}</h3>
          <p>{t('support.helpHint')}</p>
          <div className="about-actions">
            <button className="primary" onClick={() => openGuide()}>
              <Icon name="book" size={13} /> {t('support.openGuide')}
            </button>
            <button onClick={() => openGuide('troubleshooting')}>
              <Icon name="tools" size={13} /> {t('support.troubleshooting')}
            </button>
            <button onClick={() => useUi.getState().setShortcuts(true)}>
              <Icon name="bolt" size={13} /> {t('support.shortcuts')}
            </button>
          </div>
        </div>
      </div>

      <div className="card" id="set-feedback-email">
        <div className="settings-card-head">
          <div>
            <h3>{t('about.feedback')}</h3>
            <div className="hint">{t('support.feedbackHint')}</div>
          </div>
          <span className="settings-card-icon"><Icon name="send" size={15} /></span>
        </div>
        <div className="about-actions">
          <a
            className="mailto"
            href={`mailto:${FEEDBACK_EMAIL}`}
            onClick={(e) => {
              e.preventDefault();
              window.inkwell.openExternal(`mailto:${FEEDBACK_EMAIL}`);
            }}
          >
            <Icon name="send" size={13} /> <span>{FEEDBACK_EMAIL}</span>
          </a>
          <button
            className="small ghost"
            onClick={copyEmail}
            title={t('about.copyEmail')}
            aria-label={t('about.copyEmail')}
          >
            <Icon name={copied ? 'check' : 'copy'} size={13} /> {copied ? t('chat.copied') : t('about.copyEmail')}
          </button>
        </div>
      </div>

      <div className="card">
        <div className="settings-card-head">
          <div>
            <h3>{t('about.donate')}</h3>
            <div className="hint">{t('support.donateHint')}</div>
          </div>
          <span className="settings-card-icon"><Icon name="heart" size={15} /></span>
        </div>
        <div className="about-actions">
          {DONATE_LINKS.map((d, i) => (
            <button key={d.id} className={i === 0 ? 'primary' : ''} onClick={() => window.inkwell.openExternal(d.url)}>
              <Icon name={d.id === 'saweria' ? 'heart' : 'donate'} size={14} /> {d.name}
            </button>
          ))}
        </div>
      </div>

      <div className="card support-privacy">
        <Icon name="server" size={17} />
        <div>
          <b>{t('support.privacyTitle')}</b>
          <div className="hint">{t('support.privacyHint')}</div>
        </div>
        <button className="small ghost" onClick={() => openGuide('privacy')}>
          {t('support.privacyGuide')} <Icon name="chevronRight" size={12} />
        </button>
      </div>
    </div>
  );
}
