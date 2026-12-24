import { useEffect, useState } from 'react';
import { Icon, IconName, LogoMark } from '../Icons';
import { ModelBadge } from './MessageBubble';
import { ModelStatusBar } from '../ModelStatusBar';
import { useT } from '../../i18nReact';
import { relativeTime } from '../../lib/chatContext';
import { useData, useSettings, useUi, providerList, DONATE_LINKS } from '../../store';
import { greetingFor, openingFor } from '../../lib/greetings';
import { ContinueWritingCard } from '../ContinueWritingCard';

const SETUP_KEY = 'openplot.setupChecklist.v1';

/**
 * The three things a new studio needs, checked from live local state rather
 * than a tour. Dismissal is a localStorage preference: no account, no telemetry
 * and nothing added to the library file. Once all three are true it steps out
 * of the way without asking for a confirmation.
 */
function SetupChecklist() {
  const t = useT();
  const providers = useData((s) => s.providers);
  const projects = useData((s) => s.projects);
  const chapters = useData((s) => s.chapters);
  const navigate = useData((s) => s.navigate);
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(SETUP_KEY) === '1'; } catch { return false; }
  });

  const hasModel = providers.some(
    (p) => Number(p.enabled) !== 0 && providerList(p.models).length > 0
  );
  const hasBook = projects.length > 0;
  const hasChapter = chapters.length > 0;
  const openBook = () => useUi.getState().openNewProject('write');
  const openChapter = () => {
    if (!hasBook) { openBook(); return; }
    navigate('write');
  };
  const steps = [
    {
      id: 'model', done: hasModel, title: t('setup.model'), hint: t('setup.modelHint'),
      action: () => navigate('settings'), actionLabel: t('setup.connect')
    },
    {
      id: 'book', done: hasBook, title: t('setup.book'), hint: t('setup.bookHint'),
      action: openBook, actionLabel: t('projects.newProject')
    },
    {
      id: 'chapter', done: hasChapter, title: t('setup.chapter'), hint: t('setup.chapterHint'),
      action: openChapter, actionLabel: hasBook ? t('setup.write') : t('projects.newProject')
    }
  ];
  const done = steps.filter((s) => s.done).length;

  function dismiss() {
    setDismissed(true);
    try { localStorage.setItem(SETUP_KEY, '1'); } catch { /* storage full: this session still hides it */ }
  }

  if (dismissed || done === steps.length) return null;

  return (
    <section className="setup-card" data-testid="setup-checklist" aria-label={t('setup.title')}>
      <div className="setup-head">
        <div>
          <div className="setup-kicker">{t('setup.sub')}</div>
          <div className="setup-title">{t('setup.title')}</div>
        </div>
        <span className="setup-progress">
          {t('setup.progress').replace('{done}', String(done)).replace('{total}', String(steps.length))}
        </span>
        <button
          className="setup-dismiss"
          type="button"
          onClick={dismiss}
          title={t('setup.dismiss')}
          aria-label={t('setup.dismiss')}
        ><Icon name="x" size={13} /></button>
      </div>
      <div className="setup-steps">
        {steps.map((step, i) => (
          <div key={step.id} className={`setup-step ${step.done ? 'is-done' : ''}`} data-step={step.id}>
            <span className="sc-mark" aria-hidden="true">
              {step.done ? <Icon name="check" size={11} /> : i + 1}
            </span>
            <span className="sc-copy">
              <b>{step.title}</b>
              <small>{step.hint}</small>
            </span>
            {step.done
              ? <span className="setup-done">{t('setup.done')}</span>
              : (step.id !== 'chapter' || hasBook) && (
                <button className="small ghost" type="button" onClick={step.action}>{step.actionLabel}</button>
              )}
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * The welcome screen shown when no chat is open. Extracted from ChatView: the
 * cards are pure presentation, and everything that changes data arrives as a
 * callback so the view keeps ownership of chat creation.
 *
 * It is also the Home screen. A greeting follows the clock, the short
 * opener rotates, and a one-minute tick refreshes relative times and the health
 * strip in place — no reload, no visible restart.
 */
export function WelcomeScreen({
  hasProvider, recentChats, latestChapter, storyCount, effModel, effProvider,
  onStart, onOpenSettings, onSelectChat
}: {
  /** False when no provider is enabled — connecting one leads the grid. */
  hasProvider: boolean;
  recentChats: Array<{ id: string; title: string; updated_at?: number; created_at?: number }>;
  latestChapter: { title: string; project_id: string | null } | null;
  storyCount: number;
  effModel: string | null;
  effProvider: { id: string; name: string } | null;
  onStart: (prompt: string, projectId?: string | null) => void;
  onOpenSettings: () => void;
  onSelectChat: (id: string) => void;
}) {
  const t = useT();
  const lang = useSettings((s) => s.lang);
  // One tick per minute re-renders the greeting, the relative timestamps and
  // the health bar. It is not a data reload: nothing flashes or re-mounts
  // visibly, and no request is sent.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const connectFirst = !hasProvider;
  const cards: Array<{ key: string; icon: IconName; title: string; desc: string; onClick: () => void; primary: boolean }> = [
    {
      key: 'story', icon: 'quill', primary: false,
      title: t('welcome.card.story'), desc: t('welcome.card.storyDesc'),
      onClick: () => onStart(t('welcome.promptStory'))
    },
    {
      key: 'continue', icon: 'book', primary: false,
      title: t('welcome.card.continue'), desc: t('welcome.card.continueDesc'),
      onClick: () => onStart(
        latestChapter
          ? t('welcome.promptContinue').replace('{title}', latestChapter.title)
          : t('welcome.promptContinueNone'),
        latestChapter?.project_id ?? null
      )
    },
    {
      key: 'canon', icon: 'scroll', primary: false,
      title: t('welcome.card.canon'), desc: t('welcome.card.canonDesc'),
      onClick: () => onStart(storyCount ? t('welcome.promptCanon') : t('welcome.promptCanonEmpty'))
    },
    {
      key: 'connect', icon: 'plug', primary: connectFirst,
      title: t('welcome.card.connect'), desc: t('welcome.card.connectDesc'),
      onClick: onOpenSettings
    }
  ];
  const ordered = connectFirst ? [cards[3], ...cards.slice(0, 3)] : cards;

  return (
    <div className="page welcome-page" style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="welcome-hero">
        <div className="brand-hero">
          <LogoMark size={52} />
          <div className="brand-hero-text">
            <div className="logo-big">Kertomus</div>
            <div className="brand-kicker">{t('app.tagline')}</div>
          </div>
        </div>
        <div className="welcome-greet">
          <b>{greetingFor(lang, now)}</b> · {openingFor(lang, now)}
        </div>
        <p className="welcome-hook">{t('chat.welcomeHook')}</p>
        <p>{t('chat.welcomeSub')}</p>
      </div>
      <SetupChecklist />
      <ContinueWritingCard variant="welcome" requireChapter />
      <div className="welcome-cards">
        {ordered.map((c) => (
          <div
            key={c.key}
            className={`welcome-card ${c.primary ? 'primary' : ''}`}
            role="button"
            tabIndex={0}
            onClick={c.onClick}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.onClick(); } }}
          >
            <div className="ic"><Icon name={c.icon} size={22} /></div>
            <div className="t">{c.title}</div>
            <div className="d">{c.desc}</div>
          </div>
        ))}
      </div>

      {recentChats.length > 0 && (
        <div className="welcome-recent">
          <div className="wr-label">{t('welcome.recent')}</div>
          <div className="wr-list">
            {recentChats.map((c) => (
              <button key={c.id} className="wr-item" onClick={() => onSelectChat(c.id)}>
                <Icon name="chat" size={13} />
                <span className="wr-title">{c.title}</span>
                <span className="wr-time">{relativeTime(c.updated_at || c.created_at, t)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="welcome-health">
        <span className="wh-label">{t('welcome.modelHealth')}</span>
        {effModel ? (
          <span className="wh-model">
            <ModelBadge model={effModel} />
            {effProvider && <ModelStatusBar key={`${effProvider.id}:${effModel}`} providerId={effProvider.id} model={effModel} />}
          </span>
        ) : (
          <span className="wh-none">
            {t('welcome.noModel')}{' '}
            <button className="link" onClick={onOpenSettings}>{t('welcome.connect')}</button>
          </span>
        )}
      </div>

      <section className="welcome-support" aria-label={t('welcome.supportTitle')}>
        <span className="ws-icon" aria-hidden="true"><Icon name="heart" size={18} /></span>
        <div className="ws-copy">
          <b>{t('welcome.supportTitle')}</b>
          <span>{t('welcome.supportHint')}</span>
        </div>
        <div className="ws-actions">
          {DONATE_LINKS.map((d, i) => (
            <button key={d.id} className={i === 0 ? 'primary' : ''} onClick={() => window.inkwell.openExternal(d.url)}>
              <Icon name={d.id === 'saweria' ? 'heart' : 'donate'} size={14} /> {d.name}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
