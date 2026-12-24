import { useEffect, useState } from 'react';
import { useData, dbCall, createChatUi, useUi } from '../store';
import { Project } from '../types';
import { useT } from '../i18nReact';
import { confirmDialog } from './TextPrompt';
import { Icon } from './Icons';
import { exportProjectAs, ExportFormat } from '../exportProject';
import { BookCover } from './BookCover';
import { shrinkCover } from '../lib/cover';

const words = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0);

interface Draft {
  name: string;
  description: string;
  context: string;
  format: string;
  rating: string;
  genre: string;
  targetChapters: number;
  targetWords: number;
  cover: string;
}

function draftOf(p: Project): Draft {
  return {
    name: p.name,
    description: p.description || '',
    context: p.context || '',
    format: p.format || 'novel',
    rating: p.rating || 'teen',
    genre: p.genre || '',
    targetChapters: Number(p.target_chapters) || 0,
    targetWords: Number(p.target_words) || 0,
    cover: p.cover || ''
  };
}

/**
 * The project library (v1.3.5).
 *
 * A shelf on the left, the open book on the right: cover, one-line pitch,
 * length, progress and the details an author actually edits. Export stays in
 * the header where it was, because it acts on the whole book.
 */
export function ProjectsView() {
  const t = useT();
  const { projects, activeProjectId, setActiveProject, chapters } = useData();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [pickingCover, setPickingCover] = useState(false);

  const selected = projects.find((p) => p.id === activeProjectId) || null;

  useEffect(() => {
    if (selected) setDraft(draftOf(selected));
    else setDraft(null);
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectId, projects.length]);

  async function selectProject(id: string | null) {
    if (dirty && !(await confirmDialog({ title: t('confirm.discard'), danger: true, confirmLabel: t('confirm.discardChanges'), cancelLabel: t('confirm.keepEditing') }))) return;
    setActiveProject(id);
  }

  async function save() {
    if (!selected || !draft) return;
    await dbCall('updateProject', {
      id: selected.id,
      name: draft.name,
      description: draft.description,
      context: draft.context,
      format: draft.format,
      rating: draft.rating,
      genre: draft.genre,
      target_chapters: Math.max(0, Math.round(draft.targetChapters) || 0),
      target_words: Math.max(0, Math.round(draft.targetWords) || 0),
      cover: draft.cover
    });
    await useData.getState().reloadProjects();
    setDirty(false);
  }

  async function remove() {
    if (!selected || !(await confirmDialog({ title: t('confirm.deleteProject'), danger: true, confirmLabel: t('confirm.delete'), cancelLabel: t('confirm.cancel') }))) return;
    await dbCall('deleteProject', { id: selected.id });
    setActiveProject(null);
    await useData.getState().load();
  }

  async function pickCover() {
    if (!draft || pickingCover) return;
    if (!window.inkwell?.pickImage) {
      useUi.getState().toast(t('projects.coverFailed'), 'error');
      return;
    }
    setPickingCover(true);
    try {
      const picked = await window.inkwell.pickImage();
      if (!picked?.dataUrl) return;
      const small = await shrinkCover(picked.dataUrl);
      setDraft({ ...draft, cover: small });
      setDirty(true);
    } catch {
      useUi.getState().toast(t('projects.coverFailed'), 'error');
    } finally {
      setPickingCover(false);
    }
  }

  async function newChatInProject() {
    if (!selected) return;
    await createChatUi('New chat', selected.id);
  }

  async function doExport(fmt: ExportFormat) {
    if (!selected || !draft || exporting) return;
    setExporting(true);
    setExportOpen(false);
    try {
      const { story, chapters: allChapters, flowBeats } = useData.getState();
      const r = await exportProjectAs(fmt, selected, story, allChapters, flowBeats);
      const ui = useUi.getState();
      if (r.ok) {
        ui.toast(
          (fmt === 'md' ? t('projects.exportedToast') : t('projects.exportedEbookToast'))
            .replace('{e}', String(r.entries))
            .replace('{f}', String(r.beats))
            .replace('{c}', String(r.chapters))
            .replace('{w}', r.words.toLocaleString()),
          'ok'
        );
      } else if (!r.cancelled) {
        ui.toast(t('chat.exportFailed'), 'error');
      }
    } finally {
      setExporting(false);
    }
  }

  const projectChapters = selected ? chapters.filter((c) => c.project_id === selected.id) : [];
  const doneChapters = projectChapters.filter((c) => c.status === 'done').length;
  const totalWords = projectChapters.reduce((n, c) => n + words(c.content), 0);
  const chapterTarget = Number(selected?.target_chapters) || 0;
  const wordTarget = Number(selected?.target_words) || 0;
  const chapterPct = chapterTarget > 0 ? Math.min(100, Math.round((projectChapters.length / chapterTarget) * 100)) : 0;
  const wordPct = wordTarget > 0 ? Math.min(100, Math.round((totalWords / wordTarget) * 100)) : 0;

  return (
    <div className="page projects-page">
      <header className="projects-head">
        <div>
          <div className="wh-kicker">{t('projects.studio')}</div>
          <h1>{t('app.projects')}</h1>
          <p className="sub">{t('app.tagline')}</p>
        </div>
        <button className="primary" onClick={() => useUi.getState().openNewProject()}>
          <Icon name="plus" size={14} /> {t('projects.newProject')}
        </button>
      </header>

      {projects.length === 0 ? (
        <div className="projects-empty">
          <BookCover project={{ name: t('projects.emptyTitle'), genre: '', format: 'novel' }} size="md" />
          <div>
            <h2>{t('projects.emptyTitle')}</h2>
            <p>{t('projects.emptySub')}</p>
            <button className="primary" onClick={() => useUi.getState().openNewProject()}>
              <Icon name="plus" size={14} /> {t('projects.newProject')}
            </button>
          </div>
        </div>
      ) : (
        <div className="projects-grid">
          <aside className="project-list" aria-label={t('app.projects')}>
            {projects.map((p) => (
              <button
                key={p.id}
                className={`project-row ${p.id === activeProjectId ? 'active' : ''}`}
                onClick={() => { void selectProject(p.id); }}
              >
                <BookCover project={p} size="xs" />
                <span className="pr-text">
                  <span className="pr-name">{p.name}</span>
                  <span className="pr-meta">{[p.genre, t('projects.format.' + (p.format || 'novel'))].filter(Boolean).join(' · ')}</span>
                </span>
              </button>
            ))}
          </aside>

          <div className="project-detail">
            {!selected || !draft ? (
              <div className="card"><div className="hint">{t('projects.selectHint')}</div></div>
            ) : (
              <>
                <section className="project-hero">
                  <BookCover project={{ ...selected, ...draft, format: draft.format as any }} size="lg" />
                  <div className="ph-body">
                    <div className="ph-tags">
                      {draft.genre && <span className="ph-tag">{draft.genre}</span>}
                      <span className="ph-tag">{t('projects.format.' + (draft.format || 'novel'))}</span>
                      <span className="ph-tag">{t('projects.rating.' + (draft.rating || 'teen'))}</span>
                    </div>
                    <h2>{draft.name}</h2>
                    <p className="ph-pitch">{draft.description || t('projects.taglinePh')}</p>

                    <div className="ph-progress">
                      <div className="ph-prow">
                        <span>{chapterTarget > 0 ? t('projects.progressChapters').replace('{done}', String(projectChapters.length)).replace('{target}', String(chapterTarget)) : t('projects.progressChapters').replace('{done}', String(projectChapters.length)).replace('{target}', '∞')}</span>
                        <b>{chapterTarget > 0 ? `${chapterPct}%` : t('projects.noTarget')}</b>
                      </div>
                      {chapterTarget > 0 && <div className="ph-bar"><i style={{ width: `${chapterPct}%` }} /></div>}
                      <div className="ph-prow">
                        <span>{wordTarget > 0 ? t('projects.progressWords').replace('{words}', totalWords.toLocaleString()).replace('{target}', wordTarget.toLocaleString()) : t('projects.wordsShort').replace('{n}', totalWords.toLocaleString())}</span>
                        <b>{wordTarget > 0 ? `${wordPct}%` : `${doneChapters} ${t('projects.doneLabel')}`}</b>
                      </div>
                      {wordTarget > 0 && <div className="ph-bar"><i style={{ width: `${wordPct}%` }} /></div>}
                    </div>

                    <div className="ph-actions">
                      <button className="primary" onClick={() => useData.getState().navigate('write')}>
                        <Icon name="quill" size={14} /> {t('projects.write')}
                      </button>
                      <button onClick={() => useData.getState().navigate('story')}>
                        <Icon name="book" size={14} /> {t('projects.openStory')}
                      </button>
                      <button onClick={() => useData.getState().navigate('chapters')}>
                        <Icon name="file" size={14} /> {t('projects.openChapters')}
                      </button>
                      <button onClick={() => { void newChatInProject(); }}>
                        <Icon name="chat" size={14} /> {t('projects.newChatHere')}
                      </button>
                      <div className="export-wrap" style={{ marginLeft: 'auto' }}>
                        <button onClick={() => setExportOpen(!exportOpen)} title={t('projects.exportHint')} disabled={exporting}>
                          <Icon name="download" size={14} /> {t('projects.export')} <Icon name="chevronDown" size={12} />
                        </button>
                        {exportOpen && (
                          <div className="export-menu">
                            <button onClick={() => { void doExport('md'); }}><Icon name="file" size={13} /> {t('projects.exportMd')}<span>{t('projects.exportMdDesc')}</span></button>
                            <button onClick={() => { void doExport('txt'); }}><Icon name="file" size={13} /> {t('projects.exportTxt')}<span>{t('projects.exportTxtDesc')}</span></button>
                            <button onClick={() => { void doExport('docx'); }}><Icon name="file" size={13} /> {t('projects.exportDocx')}<span>{t('projects.exportDocxDesc')}</span></button>
                            <button onClick={() => { void doExport('epub'); }}><Icon name="book" size={13} /> {t('projects.exportEpub')}<span>{t('projects.exportEpubDesc')}</span></button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </section>

                <section className="card project-form">
                  <div className="pf-head">
                    <h3>{t('projects.addDetails')}</h3>
                    <span className="hint">{t('projects.editHint')}</span>
                  </div>

                  <div className="pf-cover-row">
                    <BookCover project={{ ...selected, ...draft, format: draft.format as any }} size="sm" />
                    <div>
                      <div className="pf-cover-actions">
                        <button className="small" onClick={() => { void pickCover(); }} disabled={pickingCover}>
                          <Icon name="upload" size={13} /> {pickingCover ? t('writing.saving') : draft.cover ? t('projects.coverChange') : t('projects.coverPick')}
                        </button>
                        {draft.cover && (
                          <button className="small ghost" onClick={() => { setDraft({ ...draft, cover: '' }); setDirty(true); }}>{t('projects.coverRemove')}</button>
                        )}
                      </div>
                      <div className="hint">{t('projects.coverHint')}</div>
                    </div>
                  </div>

                  <div className="field">
                    <label>{t('projects.name')}</label>
                    <input value={draft.name} onChange={(e) => { setDraft({ ...draft, name: e.target.value }); setDirty(true); }} />
                  </div>
                  <div className="field">
                    <label>{t('projects.tagline')}</label>
                    <input value={draft.description} onChange={(e) => { setDraft({ ...draft, description: e.target.value }); setDirty(true); }} placeholder={t('projects.taglinePh')} />
                  </div>
                  <div className="grid-2">
                    <div className="field" style={{ margin: 0 }}>
                      <label>{t('projects.genre')}</label>
                      <input value={draft.genre} onChange={(e) => { setDraft({ ...draft, genre: e.target.value }); setDirty(true); }} placeholder={t('projects.genrePh')} />
                      <div className="hint">{t('projects.genreHint')}</div>
                    </div>
                    <div className="field" style={{ margin: 0 }}>
                      <label>{t('projects.format')}</label>
                      <select value={draft.format} onChange={(e) => { setDraft({ ...draft, format: e.target.value }); setDirty(true); }}>
                        {(['short-story', 'novel', 'book', 'fanfic', 'script'] as const).map((f) => (
                          <option key={f} value={f}>{t('projects.format.' + f)}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid-3">
                    <div className="field" style={{ margin: 0 }}>
                      <label>{t('projects.targetChapters')}</label>
                      <input type="number" min={0} value={draft.targetChapters} onChange={(e) => { setDraft({ ...draft, targetChapters: Math.max(0, Number(e.target.value) || 0) }); setDirty(true); }} />
                    </div>
                    <div className="field" style={{ margin: 0 }}>
                      <label>{t('projects.targetWords')}</label>
                      <input type="number" min={0} step={1000} value={draft.targetWords} onChange={(e) => { setDraft({ ...draft, targetWords: Math.max(0, Number(e.target.value) || 0) }); setDirty(true); }} />
                    </div>
                    <div className="field" style={{ margin: 0 }}>
                      <label>{t('projects.rating')}</label>
                      <select value={draft.rating} onChange={(e) => { setDraft({ ...draft, rating: e.target.value }); setDirty(true); }}>
                        {(['family', 'teen', 'mature'] as const).map((r) => (
                          <option key={r} value={r}>{t('projects.rating.' + r)}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="field">
                    <label>{t('projects.context')}</label>
                    <textarea rows={6} value={draft.context} onChange={(e) => { setDraft({ ...draft, context: e.target.value }); setDirty(true); }} />
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <button className="primary" onClick={() => { void save(); }} disabled={!dirty}>
                      <Icon name="check" size={14} /> {t('projects.save')}
                    </button>
                    <button className="danger" onClick={() => { void remove(); }} style={{ marginLeft: 'auto' }}>
                      <Icon name="trash" size={14} /> {t('projects.delete')}
                    </button>
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
      )}

    </div>
  );
}
