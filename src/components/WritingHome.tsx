import { useMemo } from 'react';
import { useData, useUi } from '../store';
import { useT } from '../i18nReact';
import { Icon } from './Icons';
import { BookCover } from './BookCover';
import { ContinueWritingCard } from './ContinueWritingCard';

const words = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0);

/**
 * The shelf that greets a writer who has not picked a novel yet.
 *
 * Deliberately not a dashboard: it is a row of books, each with a face, the
 * only two numbers a draft deserves (chapters and words) and the last line that
 * moved. Choosing one drops straight onto the board.
 */
export function WritingHome() {
  const t = useT();
  const projects = useData((s) => s.projects);
  const chapters = useData((s) => s.chapters);
  const setActiveProject = useData((s) => s.setActiveProject);

  const shelf = useMemo(
    () => projects.map((p) => {
      const own = chapters.filter((c) => c.project_id === p.id);
      const wordsTotal = own.reduce((n, c) => n + words(c.content), 0);
      const latest = own.slice().sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0))[0] || null;
      const target = Number(p.target_chapters) || 0;
      return { project: p, chapters: own.length, words: wordsTotal, latest, pct: target > 0 ? Math.min(100, Math.round((own.length / target) * 100)) : 0 };
    }).sort((a, b) => (b.project.updated_at || 0) - (a.project.updated_at || 0)),
    [projects, chapters]
  );

  return (
    <div className="page write-home">
      <header className="write-home-head">
        <div>
          <div className="wh-kicker">{t('writing.shelfKicker')}</div>
          <h1>{t('writing.shelfTitle')}</h1>
          <p className="sub">{t('writing.shelfSub')}</p>
        </div>
        <button className="primary" onClick={() => useUi.getState().openNewProject('write')}>
          <Icon name="plus" size={14} /> {t('writing.newNovel')}
        </button>
      </header>

      <ContinueWritingCard />

      {shelf.length === 0 ? (
        <div className="write-home-empty">
          <BookCover project={{ name: t('writing.shelfEmptyTitle'), genre: '', format: 'novel' }} size="md" />
          <h2>{t('writing.shelfEmptyTitle')}</h2>
          <p>{t('writing.shelfEmpty')}</p>
          <button className="primary" onClick={() => useUi.getState().openNewProject('write')}>
            <Icon name="plus" size={14} /> {t('writing.newNovel')}
          </button>
        </div>
      ) : (
        <div className="shelf-grid">
          {shelf.map(({ project, chapters: count, words: total, latest, pct }) => (
            <button
              key={project.id}
              className="shelf-book"
              onClick={() => setActiveProject(project.id)}
            >
              <BookCover project={project} size="md" className="sb-cover" />
              <span className="sb-body">
                <span className="sb-format">{project.genre || t('projects.format.' + (project.format || 'novel'))}</span>
                <span className="sb-title">{project.name}</span>
                <span className="sb-meta">
                  {t('writing.shelfChapters').replace('{n}', String(count))}
                  <span className="dot">·</span>
                  {t('writing.words').replace('{n}', total.toLocaleString())}
                </span>
                {Number(project.target_chapters) > 0 && (
                  <span className="sb-progress" title={t('projects.progressChapters').replace('{done}', String(count)).replace('{target}', String(project.target_chapters))}>
                    <i style={{ width: `${pct}%` }} />
                  </span>
                )}
                <span className="sb-latest">
                  {latest ? t('writing.shelfLatest').replace('{title}', latest.title) : t('writing.shelfBlank')}
                </span>
              </span>
              <Icon name="chevronRight" size={14} />
            </button>
          ))}
        </div>
      )}

      <footer className="shelf-colophon">
        <span className="sc-mark">K</span>
        <span>{t('app.tagline')} — {t('writing.shelfHint')}</span>
      </footer>

    </div>
  );
}
