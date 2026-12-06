import { useEffect, useMemo, useRef, useState } from 'react';
import { useData, useUi, dbCall, createProjectUi, openPromptInAgent } from '../store';
import { StoryEntry, StoryFile, StoryKind } from '../types';
import { useT } from '../i18nReact';
import { STORY_TEMPLATES, renderTemplate } from '../storyTemplates';
import { Icon, IconName } from './Icons';
import { confirmDialog } from './TextPrompt';
import { Modal } from './Ui';
import { formatBytes, guessKindFromName, type ParsedEntry } from '../lib/storyImport';
import { toStoryArray } from '../lib/storyData';
import { ProjectPickerBar } from './ProjectPickerBar';
import { FilePreviewModal } from './FilePreviewModal';
import { StoryImportModal } from './StoryImportModal';
import { EmptyState } from './EmptyState';
import { useMarkdown, hardenLinks } from '../markdown';

const KINDS: StoryKind[] = ['world', 'location', 'character', 'item', 'lore'];
const KIND_ICON: Record<StoryKind, IconName> = { world: 'globe', location: 'pin', character: 'person', item: 'sword', lore: 'scroll' };

const wordCount = (s: string) => (s.trim().match(/\S+/g) || []).length;

function TagInput({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  const [val, setVal] = useState('');
  return (
    <div className="tag-input-wrap">
      {tags.map((tg) => (
        <span key={tg} className="tag-chip">
          {tg}
          <button onClick={() => onChange(tags.filter((x) => x !== tg))}>×</button>
        </span>
      ))}
      <input
        value={val}
        placeholder="add tag…"
        onChange={(e) => setVal(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && val.trim()) {
            onChange([...tags, val.trim()]);
            setVal('');
          }
        }}
      />
    </div>
  );
}

export function StoryBibleView() {
  const t = useT();
  const ui = useUi();
  const { story, activeProjectId, projects, chapters } = useData();
  const [kind, setKind] = useState<StoryKind>('world');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ title: string; content: string; tags: string[]; links: string[] } | null>(null);
  const [dirty, setDirty] = useState(false);

  // ---- v1.2: attached reference files ----
  const [files, setFiles] = useState<StoryFile[]>([]);
  const [preview, setPreview] = useState<{ name: string; content: string; bytes: number } | null>(null);
  // Bible entries are Markdown too. Write/Preview keeps the source editable
  // while letting a stat block or a character sheet read like a document.
  const [contentMode, setContentMode] = useState<'write' | 'preview'>('write');
  const mdRef = useRef<HTMLDivElement | null>(null);
  const [fileDragOver, setFileDragOver] = useState(false);
  const [attaching, setAttaching] = useState(false);
  // ---- v1.2: bulk import ----
  const [importFiles, setImportFiles] = useState<{ name: string; content: string }[] | null>(null);

  const scoped = useMemo(
    () => story.filter((e) => !activeProjectId || e.project_id === activeProjectId),
    [story, activeProjectId]
  );
  const project = projects.find((p) => p.id === activeProjectId) || null;

  const refreshFiles = async () => {
    if (!activeProjectId) { setFiles([]); return; }
    try {
      const rows = await dbCall<StoryFile[]>('listStoryFiles', { projectId: activeProjectId });
      setFiles(rows || []);
    } catch { setFiles([]); }
  };

  useEffect(() => {
    let cancelled = false;
    if (!activeProjectId) { setFiles([]); return; }
    dbCall<StoryFile[]>('listStoryFiles', { projectId: activeProjectId })
      .then((rows) => { if (!cancelled) setFiles(rows || []); })
      .catch(() => { if (!cancelled) setFiles([]); });
    return () => { cancelled = true; };
  }, [activeProjectId]);

  const filesByEntry = useMemo(() => {
    const map = new Map<string, StoryFile[]>();
    for (const f of files) {
      if (!f.story_id) continue;
      const arr = map.get(f.story_id) || [];
      arr.push(f);
      map.set(f.story_id, arr);
    }
    return map;
  }, [files]);

  // Search spans title, content, tags AND attached file names.
  const q = query.trim().toLowerCase();
  const list = scoped
    .filter((e) => e.kind === kind)
    .filter((e) => {
      if (!q) return true;
      const names = (filesByEntry.get(e.id) || []).map((f) => f.name.toLowerCase());
      return (
        e.title.toLowerCase().includes(q) ||
        String(e.content).toLowerCase().includes(q) ||
        toStoryArray(e.tags).some((tg) => tg.toLowerCase().includes(q)) ||
        names.some((n) => n.includes(q))
      );
    });
  // Progress strip: what this project actually HAS, so an empty bible reads as
  // "nothing written yet" instead of a dead list.
  const projectChapters = chapters.filter((c) => !activeProjectId || c.project_id === activeProjectId);
  const doneChapters = projectChapters.filter((c) => c.status === 'done').length;
  const filledEntries = scoped.filter((e) => e.content.trim().length > 80).length;
  const progressPct = scoped.length ? Math.round((filledEntries / scoped.length) * 100) : 0;
  const selected = story.find((e) => e.id === selectedId) || null;
  const entryFiles = selectedId ? (filesByEntry.get(selectedId) || []) : [];
  const entryHtml = useMarkdown(draft?.content || '');

  useEffect(() => {
    if (contentMode === 'preview' && mdRef.current) hardenLinks(mdRef.current);
  }, [entryHtml, contentMode, selectedId]);

  useEffect(() => {
    if (selected) {
      setDraft({
        title: selected.title,
        content: selected.content,
        tags: toStoryArray(selected.tags),
        links: toStoryArray(selected.links)
      });
      setDirty(false);
      setContentMode('write');
    } else {
      setDraft(null);
      setDirty(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  async function selectEntry(id: string | null) {
    if (dirty && !(await confirmDialog({ title: t('confirm.discard'), danger: true, confirmLabel: t('confirm.discardChanges'), cancelLabel: t('confirm.keepEditing') }))) return;
    setSelectedId(id);
  }

  async function switchKind(k: StoryKind) {
    if (dirty && !(await confirmDialog({ title: t('confirm.discard'), danger: true, confirmLabel: t('confirm.discardChanges'), cancelLabel: t('confirm.keepEditing') }))) return;
    setKind(k);
  }

  async function ensureProject(): Promise<string> {
    if (activeProjectId) return activeProjectId;
    const p = await createProjectUi('Untitled project');
    return p.id as string;
  }

  async function createEntry(k: StoryKind = kind) {
    const projectId = await ensureProject();
    const count = scoped.filter((e) => e.kind === k).length + 1;
    const row = await dbCall<StoryEntry>('createStory', {
      projectId,
      kind: k,
      title: 'New ' + k + ' ' + count,
      content: renderTemplate(k, {}),
      tags: [],
      links: []
    });
    await useData.getState().reloadStory();
    setKind(k);
    setSelectedId(row.id);
  }

  async function save() {
    if (!selected || !draft) return;
    if (!draft.title.trim()) return;
    try {
      await dbCall('updateStory', { id: selected.id, title: draft.title.trim(), content: draft.content, tags: draft.tags, links: draft.links });
      await useData.getState().reloadStory();
      setDirty(false);
      ui.toast(t('story.saved'), 'ok');
    } catch (e: any) {
      ui.toast(e?.message || 'Save failed', 'error');
    }
  }

  async function remove() {
    if (!selected || !(await confirmDialog({ title: t('confirm.deleteEntry'), danger: true, confirmLabel: t('confirm.delete'), cancelLabel: t('confirm.cancel') }))) return;
    await dbCall('deleteStory', { id: selected.id });
    setSelectedId(null);
    await useData.getState().reloadStory();
    await refreshFiles();
  }

  function askAi() {
    if (!selected || !draft) return;
    const attached = entryFiles.length ? `\n\nAttached reference files: ${entryFiles.map((f) => f.name).join(', ')} (use read_story_file to read them).` : '';
    const prompt = `Here is my story entry "${draft.title}" (${selected.kind}):\n\n${draft.content}${attached}\n\nPlease review it, then use your story tools to improve or expand the entry if you find gaps.`;
    // Story tools live in Agent, not Chat: send the request there so the model
    // can actually read the entry it was asked about.
    void openPromptInAgent(prompt);
  }

  // ---------------------------------------------------------- attachments --

  async function attachContents(rows: { name: string; content: string }[]) {
    if (!selected) { ui.toast(t('story.selectFirst'), 'error'); return; }
    if (!rows.length) { ui.toast(t('story.attachEmpty'), 'error'); return; }
    setAttaching(true);
    let ok = 0;
    let lastError = '';
    for (const row of rows) {
      try {
        await dbCall('attachStoryFile', {
          projectId: selected.project_id,
          storyId: selected.id,
          name: row.name,
          content: row.content
        });
        ok++;
      } catch (e: any) { lastError = e?.message || String(e); }
    }
    setAttaching(false);
    await refreshFiles();
    if (ok) ui.toast(t('story.attachDone').replace('{n}', String(ok)), 'ok');
    if (lastError) ui.toast(lastError, 'error');
  }

  async function attachPaths(paths: string[]) {
    if (!paths.length) return;
    const rows = await window.inkwell.readFiles(paths, 2_000_000);
    if (!rows.length) { ui.toast(t('story.attachTooBig'), 'error'); return; }
    await attachContents(rows);
  }

  async function pickAttach() {
    if (!selected) { ui.toast(t('story.selectFirst'), 'error'); return; }
    const paths = await window.inkwell.pickFiles();
    await attachPaths(paths);
  }

  async function handleEditorDrop(e: React.DragEvent) {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    e.stopPropagation();
    setFileDragOver(false);
    if (!selected) { ui.toast(t('story.selectFirst'), 'error'); return; }
    const paths: string[] = [];
    for (const f of Array.from(e.dataTransfer.files)) {
      const p = window.inkwell.pathForFile?.(f) || '';
      if (p) paths.push(p);
    }
    if (paths.length) {
      // Only the real dropped Files are granted; their paths come from webUtils.
      await window.inkwell.grantDroppedFiles(Array.from(e.dataTransfer.files));
      await attachPaths(paths);
      return;
    }
    // Plain-browser fallback (no absolute path available): read in memory.
    const rows: { name: string; content: string }[] = [];
    for (const f of Array.from(e.dataTransfer.files).slice(0, 10)) {
      if (f.size > 2_000_000) continue;
      try { rows.push({ name: f.name, content: await f.text() }); } catch { /* unreadable */ }
    }
    await attachContents(rows);
  }

  async function openPreview(file: StoryFile) {
    try {
      const row = await dbCall<{ name: string; content: string }>('getStoryFile', { id: file.id });
      setPreview({ name: row.name, content: row.content, bytes: file.bytes });
    } catch (e: any) {
      ui.toast(e?.message || 'Could not read the file', 'error');
    }
  }

  async function removeFile(file: StoryFile) {
    if (!(await confirmDialog({ title: t('story.removeFileConfirm'), danger: true, confirmLabel: t('confirm.delete'), cancelLabel: t('confirm.cancel') }))) return;
    await dbCall('deleteStoryFile', { id: file.id });
    await refreshFiles();
  }

  // --------------------------------------------------------------- import --

  async function pickImportFiles() {
    const paths = await window.inkwell.pickFiles();
    if (!paths.length) return;
    const rows = await window.inkwell.readFiles(paths, 2_000_000);
    if (!rows.length) { ui.toast(t('story.attachTooBig'), 'error'); return; }
    setImportFiles(rows);
  }

  const importDefaultKind: StoryKind =
    (importFiles?.map((f) => guessKindFromName(f.name)).find(Boolean) as StoryKind | undefined) || kind;

  async function runImport(entries: ParsedEntry[]): Promise<boolean> {
    try {
      const projectId = await ensureProject();
      const res = await dbCall<{ imported: number }>('importStoryEntries', { projectId, entries });
      await useData.getState().reloadStory();
      await refreshFiles();
      ui.toast(t('story.importDone').replace('{n}', String(res?.imported ?? entries.length)), 'ok');
      setQuery('');
      return true;
    } catch (e: any) {
      ui.toast(e?.message || t('story.importFailed'), 'error');
      return false;
    }
  }

  const linkedEntries = (draft?.links || [])
    .map((id) => story.find((e) => e.id === id))
    .filter(Boolean) as StoryEntry[];
  const linkable = story.filter((e) => e.id !== selectedId && !(draft?.links || []).includes(e.id));

  return (
    <div className="page">
      <h1 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Icon name={KIND_ICON[kind]} size={18} /> {t('story.title')}</h1>
      <div className="subtitle">
        {t('story.sub')}
        {project ? <> — <b>{project.name}</b></> : <> — <i>no project selected</i></>}
      </div>
      <ProjectPickerBar />
      <div className="story-grid">
        <div className="story-list">
          <div className="kind-tabs">
            {KINDS.map((k) => (
              <button key={k} className={k === kind ? 'active' : ''} onClick={() => switchKind(k)}>
                <Icon name={KIND_ICON[k]} size={13} /> {t('story.' + k)}
                <span className="count">{scoped.filter((e) => e.kind === k).length}</span>
              </button>
            ))}
          </div>
          <div style={{ padding: '0 8px 8px' }}>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('story.search')}
              aria-label={t('story.search')}
            />
          </div>
          <div className="story-actions">
            <button className="primary" style={{ flex: 1 }} onClick={() => createEntry(kind)}><Icon name="plus" size={14} /> {t('story.new')}</button>
            <button className="ghost" onClick={pickImportFiles} title={t('story.importHint')} aria-label={t('story.import')}>
              <Icon name="download" size={14} /> {t('story.import')}
            </button>
          </div>
          <div className="story-progress">
            <div className="sp-head">
              <span>{t('story.progress')}</span>
              <span className="sp-pct">{progressPct}%</span>
            </div>
            <div className="sp-bar"><span style={{ width: `${progressPct}%` }} /></div>
            <div className="sp-chips">
              {KINDS.map((k) => (
                <span key={k} className={`sp-chip kind-${k}`}>
                  <Icon name={KIND_ICON[k]} size={10} /> {t('story.' + k)}
                  <b>{scoped.filter((e) => e.kind === k).length}</b>
                </span>
              ))}
              <span className="sp-chip kind-chapter" title={t('story.progress')}>
                <Icon name="book" size={10} /> <b>{doneChapters}/{projectChapters.length}</b>
              </span>
            </div>
          </div>
          {list.length === 0 && (
            <EmptyState
              compact
              icon={q ? 'search' : KIND_ICON[kind]}
              title={q ? t('empty.noMatches') : t('empty.storyTitle')}
              description={q ? t('story.searchEmpty') : t('story.nothing')}
            />
          )}
          {list.map((e) => {
            const n = filesByEntry.get(e.id)?.length || 0;
            return (
              <div
                key={e.id}
                className={`story-item ${e.id === selectedId ? 'active' : ''}`}
                onClick={() => selectEntry(e.id)}
                draggable
                onDragStart={(ev) => {
                  ev.dataTransfer.setData('application/x-openplot-story', JSON.stringify({ id: e.id }));
                  ev.dataTransfer.effectAllowed = 'copy';
                }}
                title={t('chat.dropHint')}
              >
                <div className="t">{e.title}</div>
                <div className="k">
                  {t('story.' + e.kind)}
                  <span className="wc"> · {wordCount(e.content).toLocaleString()}w</span>
                  {n > 0 && <span className="wc attach-count" title={t('story.attachments')}> · <Icon name="paperclip" size={10} /> {n}</span>}
                </div>
              </div>
            );
          })}
        </div>
        <div
          className={`story-editor ${fileDragOver ? 'file-drag-over' : ''}`}
          onDragOver={(e) => {
            if (!e.dataTransfer?.types?.includes('Files')) return;
            e.preventDefault();
            setFileDragOver(true);
          }}
          onDragLeave={(e) => { if (e.currentTarget === e.target) setFileDragOver(false); }}
          onDrop={handleEditorDrop}
        >
          {fileDragOver && <div className="file-drop-overlay"><Icon name="paperclip" size={22} /><span>{t('story.fileDrop')}</span></div>}
          {!selected || !draft ? (
            <div className="empty-state story-empty" style={{ height: '100%' }}>
              <span className="story-empty-mark">K</span>
              <h2>{t('story.emptyTitle')}</h2>
              <p>{t('story.emptySub')}</p>
              <div className="grid-3" style={{ width: '100%', maxWidth: 620, marginTop: 12 }}>
                {KINDS.map((k) => (
                  <div key={k} className="welcome-card" onClick={() => createEntry(k)}>
                    <div className="ic"><Icon name={KIND_ICON[k]} size={20} /></div>
                    <div className="t">{t('story.' + k)}</div>
                    <div className="d">{STORY_TEMPLATES[k] ? t('story.templateInc') : ''}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="head">
                <input value={draft.title} onChange={(e) => { setDraft({ ...draft, title: e.target.value }); setDirty(true); }} placeholder={t('story.titleField')} />
                <button className="primary" onClick={save} disabled={!dirty}><Icon name="check" size={14} /> {t('story.save')}</button>
                <button className="danger" onClick={remove}><Icon name="trash" size={14} /></button>
              </div>
              <TagInput tags={draft.tags} onChange={(tags) => { setDraft({ ...draft, tags }); setDirty(true); }} />
              <div className="story-content-head">
                <label>{t('story.content')}</label>
                <div className="story-mode" role="group" aria-label={t('story.content')}>
                  <button type="button" className={contentMode === 'write' ? 'on' : ''} onClick={() => setContentMode('write')}>
                    <Icon name="pencil" size={12} /> {t('story.write')}
                  </button>
                  <button type="button" className={contentMode === 'preview' ? 'on' : ''} onClick={() => setContentMode('preview')}>
                    <Icon name="book" size={12} /> {t('story.preview')}
                  </button>
                </div>
              </div>
              {contentMode === 'preview' ? (
                <div className="story-md" ref={mdRef} dangerouslySetInnerHTML={{ __html: entryHtml }} />
              ) : (
                <textarea
                  value={draft.content}
                  onChange={(e) => { setDraft({ ...draft, content: e.target.value }); setDirty(true); }}
                  placeholder={t('story.content') + '…'}
                />
              )}
              <div className="hint story-md-hint">{t('story.mdHint')}</div>

              <div className="card attach-card">
                <div className="attach-head">
                  <label><Icon name="paperclip" size={14} /> {t('story.attachments')}</label>
                  <button className="small ghost" onClick={pickAttach} disabled={attaching}>
                    <Icon name="plus" size={13} /> {t('story.attachFile')}
                  </button>
                </div>
                {entryFiles.length === 0 ? (
                  <div className="hint">{t('story.attachHint')}</div>
                ) : (
                  <div className="attach-list">
                    {entryFiles.map((f) => (
                      <span key={f.id} className="attach-file-chip" title={`${f.name} · ${formatBytes(f.bytes)}`}>
                        <button className="attach-open" onClick={() => openPreview(f)}>
                          <span className={`file-badge ${/\.(md|markdown|mdx)$/i.test(f.name) ? 'md' : /\.(txt|text)$/i.test(f.name) ? 'txt' : 'doc'}`}>
                            {/\.(md|markdown|mdx)$/i.test(f.name) ? 'MD' : /\.(txt|text)$/i.test(f.name) ? 'TXT' : 'DOC'}
                          </span>
                          <span className="n">{f.name}</span>
                          <span className="sz">{formatBytes(f.bytes)}</span>
                        </button>
                        <button className="x" aria-label={t('story.removeFile')} onClick={() => removeFile(f)}>
                          <Icon name="x" size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="card" style={{ margin: 0, padding: 12 }}>
                <label style={{ marginBottom: 6 }}>🔗 {t('story.related')}</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                  {linkedEntries.map((e) => (
                    <span key={e.id} className="tag-chip" style={{ cursor: 'pointer' }} onClick={() => selectEntry(e.id)}>
                      <Icon name={KIND_ICON[e.kind] || 'file'} size={13} /> {e.title}
                      <button onClick={(ev) => { ev.stopPropagation(); setDraft({ ...draft, links: draft.links.filter((x) => x !== e.id) }); setDirty(true); }}>×</button>
                    </span>
                  ))}
                  {linkedEntries.length === 0 && <span className="hint">{t('story.relatedHint')}</span>}
                </div>
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) { setDraft({ ...draft, links: [...draft.links, e.target.value] }); setDirty(true); }
                  }}
                >
                  <option value="">{t('story.linkAdd')}</option>
                  {linkable.map((e) => (
                    <option key={e.id} value={e.id}>[{t('story.' + e.kind)}] {e.title}</option>
                  ))}
                </select>
              </div>
              <div className="row" style={{ gap: 10 }}>
                <button className="ghost" onClick={askAi}>✨ {t('story.askAi')}</button>
                <span className="hint" style={{ flex: 1 }}>{t('story.aiHint')}</span>
              </div>
            </>
          )}
        </div>
      </div>

      {preview && (
        <FilePreviewModal
          name={preview.name}
          kind="story"
          bytes={preview.bytes}
          content={preview.content}
          onClose={() => setPreview(null)}
        />
      )}

      {importFiles && (
        <StoryImportModal
          files={importFiles}
          existingTitles={scoped.map((e) => e.title)}
          defaultKind={importDefaultKind}
          onClose={() => setImportFiles(null)}
          onImport={runImport}
        />
      )}
    </div>
  );
}
