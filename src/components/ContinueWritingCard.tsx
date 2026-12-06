import { useMemo } from 'react';
import { useData } from '../store';
import { useT } from '../i18nReact';
import { Icon } from './Icons';
import { BookCover } from './BookCover';

const words = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0);
const touchedAt = (row: { updated_at?: number; created_at?: number }) =>
  Number(row.updated_at || row.created_at || 0);

/**
 * One-click return to the page that moved last.
 *
 * The target is a CHAPTER, not merely a book: creating a fresh, empty project
 * must not steal "Continue" from the chapter that was actually being written.
 * Books without chapters are only chosen when no chapter exists anywhere.
 */
export function ContinueWritingCard({
  variant = 'shelf',
  requireChapter = false
}: {
  variant?: 'shelf' | 'welcome';
  /** The welcome screen only resumes an existing page; setup owns first drafts. */
  requireChapter?: boolean;
}) {
  const t = useT();
  const projects = useData((s) => s.projects);
  const chapters = useData((s) => s.chapters);
  const setActiveProject = useData((s) => s.setActiveProject);
  const openWritingChapter = useData((s) => s.openWritingChapter);
  const navigate = useData((s) => s.navigate);

  const target = useMemo(() => {
    const books = projects.map((project) => {
      const own = chapters
        .filter((c) => c.project_id === project.id)
        .sort((a, b) => a.position - b.position);
      const latest = own
        .slice()
        .sort((a, b) => touchedAt(b) - touchedAt(a))[0] || null;
      const activity = Math.max(
        Number(project.updated_at || 0),
        ...own.map((c) => touchedAt(c)),
        0
      );
      return {
        project,
        chapters: own,
        latest,
        words: own.reduce((n, c) => n + words(c.content), 0),
        activity
      };
    });
    const withChapters = books.filter((b) => b.latest);
    const pool = withChapters.length ? withChapters : books;
    return pool.sort((a, b) => b.activity - a.activity)[0] || null;
  }, [projects, chapters]);

  if (!target || (requireChapter && !target.latest)) return null;

  const { project, chapters: own, latest, words: total } = target;
  const chapterTarget = Number(project.target_chapters) || 0;
  const pct = chapterTarget > 0 ? Math.min(100, Math.round((own.length / chapterTarget) * 100)) : 0;

  function resume() {
    if (latest) {
      openWritingChapter(project.id, latest.id);
      navigate('write');
      return;
    }
    setActiveProject(project.id);
    navigate('write');
  }

  return (
    <section
      className={`continue-card ${variant === 'welcome' ? 'is-welcome' : ''}`.trim()}
      aria-label={t('continue.kicker')}
      data-testid="continue-writing"
      data-project={project.id}
      data-chapter={latest?.id || ''}
    >
      <BookCover project={project} size={variant === 'welcome' ? 'sm' : 'md'} />
      <div className="cc-body">
        <div className="cc-kicker">{t('continue.kicker')}</div>
        <div className="cc-title">{project.name}</div>
        <div className="cc-where">
          {latest
            ? t('continue.at').replace('{title}', latest.title)
            : t('continue.noChapter')}
        </div>
        <div className="cc-meta">
          <span>{t('writing.shelfChapters').replace('{n}', String(own.length))}</span>
          <span className="dot">·</span>
          <span>{t('writing.words').replace('{n}', total.toLocaleString())}</span>
          {chapterTarget > 0 && (
            <>
              <span className="cc-progress" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>
              <span>{t('writing.progressChapters').replace('{done}', String(own.length)).replace('{target}', String(chapterTarget))}</span>
            </>
          )}
        </div>
      </div>
      <button className="primary cc-action" type="button" onClick={resume}>
        <Icon name="quill" size={14} /> {latest ? t('continue.resume') : t('continue.start')}
      </button>
    </section>
  );
}
