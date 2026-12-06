import { useEffect, useMemo, useState } from 'react';
import { useData, useUi, dbCall } from '../store';
import { Note } from '../types';
import { useT } from '../i18nReact';
import { Icon } from './Icons';
import { confirmDialog } from './TextPrompt';
import { EmptyState } from './EmptyState';
import { buildNotesBundle, notesToMarkdown, parseNotesFile } from '../lib/notesBundle';

type NoteKind = 'plan' | 'brainstorm';
type Filter = 'all' | NoteKind;

function noteKindLabel(t: ReturnType<typeof useT>, kind: NoteKind): string {
  return kind === 'brainstorm' ? t('notes.brainstorm') : t('notes.plan');
}

function noteDate(value: number | undefined): string {
  if (!value) return '';
  try {
    return new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  } catch {
    return '';
  }
}

/**
 * Planning notes (v1.3.5). Chat writes these while its Plan/Brainstorm modes are
 * active; Agent and Writing read the included ones from their system prompt.
 * The editor here is the place to fix the wording or take a note out of the
 * prompt without touching the conversation it came from.
 *
 * A note keeps the chat that wrote it, so Chat and Notes link both ways: the
 * Chat header opens this page filtered to that conversation, and a linked note
 * can open its chat again. Export/import use the tested bundle in
 * `src/lib/notesBundle.ts`; a chat filter also scopes what is exported.
 */
export function NotesView() {
  const t = useT();
  const ui = useUi();
  const notes = useData((s) => s.notes);
  const projects = useData((s) => s.projects);
  const chats = useData((s) => s.chats);
  const activeProjectId = useData((s) => s.activeProjectId);
  const reloadNotes = useData((s) => s.reloadNotes);
  const notesChatFilter = useData((s) => s.notesChatFilter);
  const setNotesChatFilter = useData((s) => s.setNotesChatFilter);
  const setActiveChat = useData((s) => s.setActiveChat);
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ kind: NoteKind; title: string; content: string; included: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);

  const filterChat = notesChatFilter ? chats.find((c) => c.id === notesChatFilter) || null : null;
  const scope = useMemo(
    () => (notesChatFilter ? notes.filter((n) => n.chat_id === notesChatFilter) : notes),
    [notes, notesChatFilter]
  );

  const filtered = useMemo(() => {
    const list = filter === 'all' ? scope : scope.filter((n) => n.kind === filter);
    return list.slice().sort((a, b) => Number(b.updated_at || 0) - Number(a.updated_at || 0));
  }, [scope, filter]);

  const selected = notes.find((n) => n.id === selectedId) || null;
  const selectedProject = selected?.project_id
    ? projects.find((p) => p.id === selected.project_id) || null
    : null;
  const selectedChat = selected?.chat_id
    ? chats.find((c) => c.id === selected.chat_id) || null
    : null;

  // Load the row into the editor when the selection, or the stored copy, moves.
  useEffect(() => {
    if (!selected) { setDraft(null); return; }
    setDraft({
      kind: selected.kind === 'brainstorm' ? 'brainstorm' : 'plan',
      title: selected.title || '',
      content: selected.content || '',
      included: Number(selected.included) === 1
    });
  }, [selected?.id]);

  useEffect(() => {
    if (selectedId && !notes.some((n) => n.id === selectedId)) setSelectedId(null);
  }, [notes, selectedId]);

  // A linked chat can be deleted while Notes remembers the filter (or while
  // this page is open) — drop the stale filter instead of showing an empty
  // page with a dead title.
  useEffect(() => {
    if (notesChatFilter && !chats.some((c) => c.id === notesChatFilter)) setNotesChatFilter(null);
  }, [chats, notesChatFilter, setNotesChatFilter]);

  async function newNote() {
    try {
      const row = await dbCall<Note>('createNote', {
        projectId: activeProjectId,
        // Created while looking at one chat's notes: the note belongs to it.
        chatId: notesChatFilter,
        kind: filter === 'brainstorm' ? 'brainstorm' : 'plan',
        title: t('notes.untitled'),
        content: '',
        included: true
      });
      await reloadNotes();
      setFilter('all');
      setSelectedId(row?.id || null);
    } catch (e: any) {
      ui.toast(e?.message || String(e), 'error');
    }
  }

  async function saveNote() {
    if (!selectedId || !draft) return;
    setSaving(true);
    try {
      await dbCall('updateNote', {
        id: selectedId,
        kind: draft.kind,
        title: draft.title.trim() || t('notes.untitled'),
        content: draft.content,
        included: draft.included
      });
      await reloadNotes();
      ui.toast(t('notes.saved'), 'ok');
    } catch (e: any) {
      ui.toast(e?.message || String(e), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function removeNote() {
    if (!selectedId) return;
    const ok = await confirmDialog({
      title: t('notes.deleteConfirm'),
      danger: true,
      confirmLabel: t('notes.delete'),
      cancelLabel: t('confirm.cancel')
    });
    if (!ok) return;
    try {
      await dbCall('deleteNote', { id: selectedId });
      setSelectedId(null);
      await reloadNotes();
      ui.toast(t('notes.deleted'), 'ok');
    } catch (e: any) {
      ui.toast(e?.message || String(e), 'error');
    }
  }

  async function toggleIncluded(note: Note) {
    const next = Number(note.included) !== 1;
    try {
      await dbCall('updateNote', { id: note.id, included: next });
      if (selectedId === note.id) setDraft((d) => (d ? { ...d, included: next } : d));
      await reloadNotes();
    } catch (e: any) {
      ui.toast(e?.message || String(e), 'error');
    }
  }

  function label() {
    return {
      project: (id: string | null) => projects.find((p) => p.id === id)?.name || null,
      chat: (id: string | null) => chats.find((c) => c.id === id)?.title || null
    };
  }

  async function exportNotes(kind: 'json' | 'md') {
    if (busy) return;
    if (!scope.length) { ui.toast(t('notes.exportEmpty'), 'info'); return; }
    setBusy(true);
    try {
      const content = kind === 'md' ? notesToMarkdown(scope, label()) : buildNotesBundle(scope, label());
      const res = await window.inkwell.exportFile(`kertomus-notes.${kind}`, content, kind);
      if (res.ok) ui.toast(t('notes.exported').replace('{n}', String(scope.length)), 'ok');
      else if (res.error !== 'cancelled') ui.toast(t('notes.exportFailed'), 'error');
    } catch (e: any) {
      ui.toast(e?.message || String(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  /**
   * Import one or more bundles. Parsed rows go through `createNote`, so the
   * database caps and the manual source apply exactly as they do for a note
   * typed here; duplicates are recognised against the live library AND the
   * rows this same import just added.
   */
  async function importNotes() {
    if (busy) return;
    setBusy(true);
    try {
      const paths = await window.inkwell.pickFiles();
      if (!paths.length) return;
      // The picker grants exactly these paths; the main process enforces that
      // grant, so an import can never read a file the user did not choose.
      const files = await window.inkwell.readFiles(paths, 2_000_000);
      if (!files.length) { ui.toast(t('notes.importUnreadable'), 'error'); return; }
      const existing = [...useData.getState().notes];
      let added = 0;
      let duplicates = 0;
      let invalid = 0;
      const problems: string[] = [];
      for (const file of files) {
        const res = parseNotesFile(file.name, file.content, existing);
        if (res.error) { problems.push(res.error); continue; }
        for (const row of res.accepted) {
          const saved = await dbCall<Note>('createNote', {
            projectId: activeProjectId,
            chatId: notesChatFilter || null,
            kind: row.kind,
            title: row.title || t('notes.untitled'),
            content: row.content,
            included: row.included
          });
          if (saved) existing.push(saved);
        }
        added += res.accepted.length;
        duplicates += res.duplicates;
        invalid += res.invalid;
      }
      await reloadNotes();
      if (added) ui.toast(t('notes.imported').replace('{n}', String(added)), 'ok');
      else if (!problems.length) ui.toast(t('notes.importNothing'), 'info');
      if (duplicates) ui.toast(t('notes.importSkipped').replace('{n}', String(duplicates)), 'info');
      if (invalid) ui.toast(t('notes.importInvalid').replace('{n}', String(invalid)), 'error');
      if (problems.length) ui.toast(problems[0], 'error');
    } catch (e: any) {
      ui.toast(e?.message || String(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  const filters: Filter[] = ['all', 'plan', 'brainstorm'];

  return (
    <div className="page notes-page">
      <div className="notes-head">
        <div>
          <h1>{t('notes.title')}</h1>
          <div className="subtitle">{t('notes.sub')}</div>
        </div>
        <div className="notes-head-actions">
          <button className="ghost" disabled={busy} onClick={() => { void importNotes(); }} title={t('notes.importHint')}>
            <Icon name="upload" size={14} /> {t('notes.import')}
          </button>
          <button className="ghost" disabled={busy} onClick={() => { void exportNotes('md'); }} title={t('notes.exportMdHint')}>
            <Icon name="download" size={14} /> {t('notes.exportMd')}
          </button>
          <button className="ghost" disabled={busy} onClick={() => { void exportNotes('json'); }} title={t('notes.exportJsonHint')}>
            <Icon name="download" size={14} /> {t('notes.exportJson')}
          </button>
          <button className="primary" onClick={() => { void newNote(); }}>
            <Icon name="plus" size={14} /> {t('notes.new')}
          </button>
        </div>
      </div>

      {notesChatFilter && (
        <div className="notes-chat-filter">
          <Icon name="chat" size={13} />
          <span>{t('notes.linkedTo').replace('{name}', filterChat?.title || t('notes.unknownChat'))}</span>
          <button
            className="small ghost"
            onClick={() => setNotesChatFilter(null)}
            title={t('notes.clearChatFilter')}
            aria-label={t('notes.clearChatFilter')}
          ><Icon name="x" size={12} /></button>
        </div>
      )}

      <div className="notes-filters" role="group" aria-label={t('notes.title')}>
        {filters.map((f) => (
          <button
            key={f}
            className={`chip ${filter === f ? 'active' : ''}`}
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
          >
            {f === 'all' ? t('notes.all') : noteKindLabel(t, f)}
          </button>
        ))}
      </div>

      <div className="notes-layout">
        <div className="notes-list">
          {filtered.map((n) => {
            const project = n.project_id ? projects.find((p) => p.id === n.project_id) : null;
            const linkedChat = n.chat_id ? chats.find((c) => c.id === n.chat_id) : null;
            const included = Number(n.included) === 1;
            return (
              <div
                key={n.id}
                className={`note-row ${n.id === selectedId ? 'active' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedId(n.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedId(n.id); }
                }}
                aria-pressed={n.id === selectedId}
              >
                <div className="note-row-top">
                  <span className={`note-kind ${n.kind}`}>{noteKindLabel(t, n.kind)}</span>
                  <span className="note-row-title">{n.title || t('notes.untitled')}</span>
                </div>
                <div className="note-row-meta">
                  {project?.name || t('notes.global')}
                  {linkedChat ? ` · ${linkedChat.title}` : ''}
                  {n.updated_at ? ` · ${t('notes.updated')} ${noteDate(n.updated_at)}` : ''}
                </div>
                <label className="note-include" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={included}
                    onChange={() => { void toggleIncluded(n); }}
                  />
                  {t('notes.includeShort')}
                </label>
              </div>
            );
          })}
          {!filtered.length && (
            <EmptyState
              compact
              icon="file"
              title={notes.length ? t('empty.notesFilterTitle') : t('empty.notesTitle')}
              description={notes.length ? t('notes.emptyFilter') : t('notes.empty')}
              actions={notes.length
                ? [{ label: t('notes.all'), variant: 'ghost', onClick: () => setFilter('all') }]
                : [{ label: t('notes.new'), icon: 'plus', onClick: () => { void newNote(); } }]}
            />
          )}
        </div>

        {draft && selected ? (
          <div className="card note-editor">
            <div className="note-editor-head">
              <select
                value={draft.kind}
                aria-label={t('notes.plan')}
                onChange={(e) => setDraft({ ...draft, kind: e.target.value === 'brainstorm' ? 'brainstorm' : 'plan' })}
              >
                <option value="plan">{t('notes.plan')}</option>
                <option value="brainstorm">{t('notes.brainstorm')}</option>
              </select>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={draft.included}
                  onChange={(e) => setDraft({ ...draft, included: e.target.checked })}
                />
                {t('notes.include')}
              </label>
            </div>

            <div className="field">
              <label>{t('notes.titleLabel')}</label>
              <input
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder={t('notes.untitled')}
              />
            </div>

            <div className="field">
              <label>{t('notes.contentLabel')}</label>
              <textarea
                rows={16}
                value={draft.content}
                onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                placeholder={t('notes.contentPlaceholder')}
              />
            </div>

            <div className="hint">{t('notes.includeHint')}</div>

            <div className="row note-editor-actions">
              <button className="primary" disabled={saving} onClick={() => { void saveNote(); }}>
                <Icon name="check" size={14} /> {t('notes.save')}
              </button>
              <button className="danger" onClick={() => { void removeNote(); }}>
                <Icon name="trash" size={14} /> {t('notes.delete')}
              </button>
              {selectedChat && (
                <button
                  className="ghost note-open-chat"
                  onClick={() => setActiveChat(selectedChat.id)}
                  title={t('notes.openChatHint')}
                >
                  <Icon name="chat" size={14} /> {t('notes.openChat')}
                </button>
              )}
              <span className="note-meta">
                {selected.source === 'chat' ? t('notes.fromChat')
                  : selected.source === 'agent' ? t('notes.fromAgent') : t('notes.manual')}
                {' · '}
                {selectedProject?.name || t('notes.global')}
                {selectedChat ? ` · ${selectedChat.title}` : ''}
              </span>
            </div>
          </div>
        ) : (
          <EmptyState
            className="card note-placeholder"
            icon="file"
            title={t('empty.noNoteSelected')}
            description={t('notes.pick')}
          />
        )}
      </div>
    </div>
  );
}
