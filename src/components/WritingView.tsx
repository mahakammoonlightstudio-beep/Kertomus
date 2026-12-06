import { useEffect, useMemo, useRef, useState } from 'react';
import { useData, useSettings, useUi, dbCall, uid, createProjectUi } from '../store';
import { Chapter, Provider, StoryEntry, StoryKind } from '../types';
import { useMarkdown, hardenLinks } from '../markdown';
import { useT, translate } from '../i18nReact';
import { Icon } from './Icons';
import { diffCounts, diffWords } from '../lib/textDiff';
import { buildNotesBlock, buildSkillsBlock } from '../lib/prompt';
import { RevisionTimeline } from './RevisionTimeline';
import { ModelPicker } from './ModelPicker';
import { WritingHome } from './WritingHome';
import { StoryImportModal } from './StoryImportModal';
import { guessKindFromName, type ParsedEntry, type SourceFile } from '../lib/storyImport';

const wordCount = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

/** Writing sprints: short, timed pushes with the clock in sight (v1.3.1). */
const SPRINT_CHOICES = [10, 15, 25, 50];

function clockText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

type Action = 'critique' | 'rephrase' | 'expand' | 'shrink';

type Pending = {
  source: string;
  action: Action | 'custom';
  start: number;
  end: number;
  scope: 'passage' | 'chapter';
};
const ACTIONS: Action[] = ['critique', 'rephrase', 'expand', 'shrink'];
const BIBLE_KINDS: StoryKind[] = ['world', 'location', 'character', 'item', 'lore'];

/** What each button actually asks the model for. */
const INSTRUCTIONS: Record<Action, string> = {
  critique:
    'Give a focused critique of this passage: its strengths, the three biggest problems, and one concrete fix for each. Do not rewrite the passage.',
  rephrase:
    'Rewrite this passage with the same meaning and information, in clearer, more natural prose. Return only the rewritten passage.',
  expand:
    'Expand this passage to about 1.5 times its length with concrete sensory detail, interiority and action, keeping every existing plot point. Return only the expanded passage.',
  shrink:
    'Cut this passage to about 60% of its length, keeping every plot point, character beat and line of dialogue that matters. Return only the shortened passage.'
};

const SYSTEM = [
  'You are a professional line editor for a novelist.',
  'Work only on the passage you are given: never invent plot, characters or facts that are not in it.',
  'Write in the language of the passage. Return plain prose with no preamble, headings or closing commentary unless the task asks for feedback.'
].join('\n');

/**
 * Writing workspace (v1.3.0): the manuscript board in the middle, the chapter
 * list on the left and an AI editor on the right. Unlike the chat workspaces it
 * has no sessions of its own — the chapter being edited is the session, so the
 * text you were writing is still there when you come back.
 */
export function WritingView() {
  const t = useT();
  const ui = useUi();
  const settings = useSettings();
  const chapters = useData((s) => s.chapters);
  const projects = useData((s) => s.projects);
  const providers = useData((s) => s.providers);
  const skills = useData((s) => s.skills);
  const notes = useData((s) => s.notes);
  const activeProjectId = useData((s) => s.activeProjectId);
  const story = useData((s) => s.story);
  const writingChapterRequest = useData((s) => s.writingChapterRequest);
  const lastWritingChapterId = useData((s) => s.writingChapterId);

  // Coming back from Settings remounts this view; start on the page that was
  // open instead of quietly jumping to chapter one.
  const [selectedId, setSelectedId] = useState<string | null>(lastWritingChapterId);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [model, setModel] = useState<string | null>(null);
  const [ask, setAsk] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [resultLabel, setResultLabel] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [applied, setApplied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Novel switcher: a panel over the board so changing project or chapter
  // never means leaving the draft.
  const [pickerOpen, setPickerOpen] = useState(false);
  // The left rail has two shelves: the manuscript and the bible. The bible is
  // no longer a separate page you visit and leave; it reads beside the page.
  const [leftTab, setLeftTab] = useState<'chapters' | 'bible'>('chapters');
  const [bibleQuery, setBibleQuery] = useState('');
  const [bibleKind, setBibleKind] = useState<StoryKind | 'all'>('all');
  const [bibleId, setBibleId] = useState<string | null>(null);
  const [bibleEditing, setBibleEditing] = useState(false);
  const [bibleDraft, setBibleDraft] = useState({ title: '', content: '' });
  const [bibleImportFiles, setBibleImportFiles] = useState<SourceFile[] | null>(null);
  const bibleMdRef = useRef<HTMLDivElement | null>(null);
  // Focus mode: the page and nothing else.
  const [focusMode, setFocusMode] = useState(false);
  // Chapter-scoped revision history: the board is where rewrites happen, so
  // the timeline belongs one click away from the draft.
  const [timelineOpen, setTimelineOpen] = useState(false);
  // Sprint timer: prepared in place, then a countdown that never blocks the
  // editor. Word progress is the difference from the count when it started.
  const [sprintOpen, setSprintOpen] = useState(false);
  const [sprintMinutes, setSprintMinutes] = useState(25);
  const [sprintEnd, setSprintEnd] = useState<number | null>(null);
  const [sprintLeft, setSprintLeft] = useState(0);
  const [sprintBase, setSprintBase] = useState(0);
  const taRef = useRef<HTMLTextAreaElement | null>(null);
  const reqRef = useRef<string | null>(null);
  const contentRef = useRef(content);
  useEffect(() => { contentRef.current = content; }, [content]);

  const scoped = useMemo(
    () => chapters
      .filter((c) => !activeProjectId || c.project_id === activeProjectId)
      .sort((a, b) => a.position - b.position),
    [chapters, activeProjectId]
  );
  const selected = scoped.find((c) => c.id === selectedId) || null;
  const project = projects.find((p) => p.id === activeProjectId) || null;
  // Writing has no chat row to carry per-chat /skill state, so it uses the
  // Writing category's globally enabled skills. This is what makes the category
  // functional instead of a label only Settings can see.
  const writingSkills = useMemo(
    () => skills.filter((s) => Number(s.enabled) === 1 && (!s.category || s.category === 'writing')),
    [skills]
  );
  const writingSkillsBlock = useMemo(
    () => buildSkillsBlock(writingSkills as any) || '',
    [writingSkills]
  );
  // Planning notes from Chat ride in the AI editor's system prompt, so a
  // revision follows the plan without the writer pasting it in again.
  const writingNotes = useMemo(
    () => notes.filter((n) => Number(n.included) === 1 && (!n.project_id || n.project_id === activeProjectId)),
    [notes, activeProjectId]
  );
  const notesBlock = useMemo(() => buildNotesBlock(writingNotes) || '', [writingNotes]);
  const novels = useMemo(
    () => [...projects].sort((a, b) => a.name.localeCompare(b.name)),
    [projects]
  );
  const chaptersOf = (projectId: string) =>
    chapters.filter((c) => c.project_id === projectId).sort((a, b) => a.position - b.position);

  // ---- Story bible rail ----
  const bibleScoped = useMemo(
    () => story.filter((e) => !activeProjectId || e.project_id === activeProjectId),
    [story, activeProjectId]
  );
  const bibleList = useMemo(() => {
    const q = bibleQuery.trim().toLowerCase();
    return bibleScoped
      .filter((e) => bibleKind === 'all' || e.kind === bibleKind)
      .filter((e) => !q || e.title.toLowerCase().includes(q) || e.content.toLowerCase().includes(q))
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [bibleScoped, bibleKind, bibleQuery]);
  const bibleEntry: StoryEntry | null = bibleScoped.find((e) => e.id === bibleId) || null;
  const bibleHtml = useMarkdown(bibleEntry?.content || '');
  const bibleBlock = useMemo(
    () => (bibleEntry ? `## Story Bible — ${bibleEntry.title} (${bibleEntry.kind})\n${bibleEntry.content}` : ''),
    [bibleEntry]
  );

  useEffect(() => {
    if (bibleMdRef.current) hardenLinks(bibleMdRef.current);
  }, [bibleHtml, bibleId]);

  // A different novel has a different bible; keeping the old entry selected
  // would show a character from another book beside this manuscript.
  useEffect(() => {
    setBibleId(null);
    setBibleEditing(false);
  }, [activeProjectId]);

  useEffect(() => {
    if (!focusMode) return;
    // Focus means the page and nothing else, including the app rail. Restore
    // the exact prior state on exit (or unmount) so a deliberately hidden
    // sidebar is not forced open by leaving focus.
    const sidebarWasHidden = useUi.getState().sidebarHidden;
    if (!sidebarWasHidden) useUi.getState().setSidebarHidden(true);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFocusMode(false); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (!sidebarWasHidden) useUi.getState().setSidebarHidden(false);
    };
  }, [focusMode]);

  // Escape closes the novel switcher like any other panel.
  useEffect(() => {
    if (!pickerOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPickerOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickerOpen]);

  // Countdown. A ref-held end time keeps the interval stable while typing; the
  // toast reports only words added since the sprint began.
  useEffect(() => {
    if (!sprintEnd) return;
    const tick = () => {
      const left = sprintEnd - Date.now();
      setSprintLeft(Math.max(0, left / 1000));
      if (left > 0) return;
      const words = Math.max(0, wordCount(contentRef.current) - sprintBase);
      setSprintEnd(null);
      setSprintOpen(false);
      // Read the live language/toast stores so this timer is not torn down and
      // rebuilt on every keystroke (the hook closures change each render).
      const msg = translate(useSettings.getState().lang, 'sprint.done').replace('{n}', words.toLocaleString());
      useUi.getState().toast(msg, 'ok');
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sprintEnd, sprintBase]);

  function startSprint() {
    setSprintBase(wordCount(content));
    setSprintLeft(sprintMinutes * 60);
    setSprintEnd(Date.now() + sprintMinutes * 60_000);
  }

  // Open the first chapter so the board is never empty for no reason.
  useEffect(() => {
    if (selectedId && scoped.some((c) => c.id === selectedId)) return;
    setSelectedId(scoped[0]?.id || null);
  }, [scoped, selectedId]);

  // A click in the sidebar's novel tree lands here as a one-shot request. This
  // must run AFTER the first-chapter effect: both fire on a project switch, and
  // the last state write wins. The request is the more specific instruction.
  useEffect(() => {
    if (!writingChapterRequest) return;
    if (activeProjectId !== writingChapterRequest.projectId) {
      useData.getState().setActiveProject(writingChapterRequest.projectId);
      return;
    }
    setSelectedId(writingChapterRequest.chapterId);
    // This is an instruction, not a mode. Leaving it in the store made every
    // later visit to Writing replay the old chapter jump (and dragged the shelf
    // straight back onto the board). Consume it after the selection lands.
    useData.setState({ writingChapterRequest: null });
  }, [writingChapterRequest?.at, activeProjectId]);

  // Keep the store in step with the page actually open. A settings detour (or
  // any other remount) can then restore it without asking the user to find the
  // chapter again.
  useEffect(() => {
    if (selectedId) useData.getState().setWritingChapter(selectedId);
  }, [selectedId]);

  // Load the draft only when the chapter changes. A save reloads the chapter
  // rows, and that refresh must never overwrite what is still being typed.
  useEffect(() => {
    const ch = useData.getState().chapters.find((c) => c.id === selectedId);
    setTitle(ch?.title || '');
    setContent(ch?.content || '');
    setDirty(false);
    setResult('');
    setResultLabel('');
    setPending(null);
    setApplied(false);
    setError(null);
  }, [selectedId]);

  const models = useMemo(
    () => Array.from(new Set(providers.filter((p) => p.enabled).flatMap((p) => (Array.isArray(p.models) ? p.models : [])))),
    [providers]
  );
  useEffect(() => {
    if (!models.length) return;
    if (model && models.includes(model)) return;
    setModel(settings.defaultModel && models.includes(settings.defaultModel) ? settings.defaultModel : models[0]);
  }, [models, model, settings.defaultModel]);
  const provider: Provider | null = useMemo(
    () => providers.find((p) => p.enabled && (Array.isArray(p.models) ? p.models : []).includes(model || '')) || null,
    [providers, model]
  );

  // ---- saving ----
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

  async function save() {
    if (!selected || !dirtyRef.current || saving) return;
    setSaving(true);
    try {
      await dbCall('updateChapter', {
        id: selected.id,
        title: title.trim() || t('writing.untitled'),
        content
      });
      await useData.getState().reloadChapters();
      setDirty(false);
    } catch (e: any) {
      ui.toast(e?.message || String(e), 'error');
    } finally {
      setSaving(false);
    }
  }
  const saveRef = useRef(save);
  saveRef.current = save;

  async function openTimeline() {
    if (!selectedId) return;
    if (dirty) await save();
    setTimelineOpen(true);
  }

  // Restore writes the chapter row directly; the board's draft loads only when
  // the chapter id changes, so sync it here explicitly.
  async function handleTimelineRestored(chapterId: string) {
    await useData.getState().reloadChapters();
    if (selectedId !== chapterId) return;
    const fresh = useData.getState().chapters.find((c) => c.id === chapterId);
    if (!fresh) return;
    setTitle(fresh.title);
    setContent(fresh.content);
    setDirty(false);
  }

  // Debounced autosave: the board is for writing, not for remembering to save.
  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => { void saveRef.current(); }, 1200);
    return () => clearTimeout(timer);
  }, [dirty, content, title]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /** Switching chapters saves the current draft first — autosave may not have
   *  fired yet, and losing a paragraph to a click is not acceptable. */
  async function openChapter(id: string) {
    await save();
    setSelectedId(id);
  }

  /** Jump to a novel (and optionally a chapter inside it) from the switcher,
   *  saving the current draft first so the switch cannot lose a paragraph. */
  async function openFromPicker(projectId: string, chapterId: string | null) {
    await save();
    useData.getState().setActiveProject(projectId);
    setSelectedId(chapterId);
    setPickerOpen(false);
  }

  async function newChapter() {
    let projectId = activeProjectId;
    if (!projectId) {
      const p = await createProjectUi('Untitled project');
      projectId = p.id;
    }
    try {
      const row = await dbCall<Chapter>('createChapter', {
        projectId,
        title: t('writing.chapterN').replace('{n}', String(scoped.length + 1)),
        content: '',
        status: 'draft'
      });
      await useData.getState().reloadChapters();
      setSelectedId(row.id);
    } catch (e: any) {
      ui.toast(e?.message || String(e), 'error');
    }
  }

  // ---- Bible rail actions ----
  function openBibleEntry(entry: StoryEntry) {
    setBibleId(entry.id);
    setBibleEditing(false);
  }

  function beginBibleEdit() {
    if (!bibleEntry) return;
    setBibleDraft({ title: bibleEntry.title, content: bibleEntry.content });
    setBibleEditing(true);
  }

  async function saveBibleEntry() {
    if (!bibleEntry || !bibleDraft.title.trim()) return;
    try {
      await dbCall('updateStory', {
        id: bibleEntry.id,
        title: bibleDraft.title.trim(),
        content: bibleDraft.content,
        tags: bibleEntry.tags,
        links: bibleEntry.links
      });
      await useData.getState().reloadStory();
      setBibleEditing(false);
      ui.toast(t('writing.bibleSaved'), 'ok');
    } catch (e: any) {
      ui.toast(e?.message || String(e), 'error');
    }
  }

  /** Markdown/TXT/JSON/CSV files go straight into the open novel's bible,
   *  without leaving the page or detouring through the full Story Bible. */
  async function pickBibleImport() {
    try {
      const paths = await window.inkwell.pickFiles();
      if (!paths.length) return;
      const rows = await window.inkwell.readFiles(paths, 2_000_000);
      if (!rows.length) { ui.toast(t('story.attachTooBig'), 'error'); return; }
      setBibleQuery('');
      setBibleKind('all');
      setBibleId(null);
      setBibleEditing(false);
      setBibleImportFiles(rows);
    } catch (e: any) {
      ui.toast(e?.message || t('story.importFailed'), 'error');
    }
  }

  async function runBibleImport(entries: ParsedEntry[]): Promise<boolean> {
    if (!activeProjectId) return false;
    try {
      const res = await dbCall<{ imported: number }>('importStoryEntries', {
        projectId: activeProjectId,
        entries
      });
      await useData.getState().reloadStory();
      const first = entries[0];
      const fresh = first
        ? useData.getState().story.find((e) => e.project_id === activeProjectId && e.title === first.title)
        : null;
      if (fresh) openBibleEntry(fresh);
      ui.toast(t('story.importDone').replace('{n}', String(res?.imported ?? entries.length)), 'ok');
      return true;
    } catch (e: any) {
      ui.toast(e?.message || t('story.importFailed'), 'error');
      return false;
    }
  }

  /** Put a canon link at the caret so the sentence can point at the entry
   *  without copying a whole character sheet into the prose. */
  function insertBibleLink() {
    if (!bibleEntry) return;
    if (!selected) { ui.toast(t('writing.noChapter'), 'error'); return; }
    const token = `[[${bibleEntry.title}]]`;
    const el = taRef.current;
    const start = el?.selectionStart ?? content.length;
    const end = el?.selectionEnd ?? content.length;
    const next = content.slice(0, start) + token + content.slice(end);
    setContent(next);
    setDirty(true);
    window.setTimeout(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    }, 0);
    ui.toast(t('writing.bibleInserted'), 'ok');
  }

  async function changeStatus(status: Chapter['status']) {
    if (!selected) return;
    try {
      await dbCall('updateChapter', { id: selected.id, status });
      await useData.getState().reloadChapters();
    } catch (e: any) {
      ui.toast(e?.message || String(e), 'error');
    }
  }

  // ---- AI editor ----
  /** Selected text + its offsets, otherwise the whole chapter. The offsets are
   *  what let Apply touch only the selection and let Text Dump restore it to
   *  the same slot later. */
  function passage(): Pending {
    const el = taRef.current;
    if (el && el.selectionStart !== el.selectionEnd) {
      return {
        source: content.slice(el.selectionStart, el.selectionEnd),
        action: 'custom',
        start: el.selectionStart,
        end: el.selectionEnd,
        scope: 'passage'
      };
    }
    return { source: content, action: 'custom', start: 0, end: content.length, scope: 'chapter' };
  }

  async function cancel() {
    const id = reqRef.current;
    if (!id) return;
    reqRef.current = null;
    setBusy(false);
    try { await window.inkwell.abort(id); } catch { /* already finished */ }
  }

  async function run(kind: Action | 'custom') {
    if (busy) return;
    if (!provider || !model) { ui.toast(t('writing.noModel'), 'error'); return; }
    const selection = passage();
    const text = selection.source.trim();
    if (!text) { ui.toast(t('writing.empty'), 'info'); return; }
    const instruction = kind === 'custom' ? ask.trim() : INSTRUCTIONS[kind];
    if (!instruction) return;
    setPending({ ...selection, action: kind });
    setApplied(false);

    const reqId = 'write-' + uid();
    reqRef.current = reqId;
    setBusy(true);
    setError(null);
    setResult('');
    setResultLabel(t('writing.' + kind));
    let acc = '';
    const off = window.inkwell.onAiChunk(({ reqId: id, chunk }) => {
      if (id !== reqId) return;
      if (chunk.type === 'text' && chunk.text) {
        acc += chunk.text;
        setResult(acc);
      }
    });
    try {
      const res = await window.inkwell.generate({
        reqId,
        provider: {
          id: provider.id,
          name: provider.name,
          baseUrl: provider.baseUrl,
          enabled: true,
          models: provider.models as string[],
          kind: (provider as any).kind
        },
        model: model!,
        messages: [
          { role: 'system', content: [SYSTEM, bibleBlock, notesBlock, writingSkillsBlock].filter(Boolean).join('\n\n') },
          { role: 'user', content: `${instruction}\n\n---\n${text}` }
        ],
        temperature: 0.7,
        maxTokens: Math.max(1200, Math.min(8000, settings.maxTokens)),
        topP: 1,
        thinkingEnabled: false,
        toolsEnabled: false,
        projectId: activeProjectId
      });
      if (!res.ok) throw new Error(res.error || t('writing.failed'));
      setResult(res.data?.text || acc);
    } catch (e: any) {
      if (reqRef.current === reqId) {
        setError(e?.message || String(e));
        ui.toast(`${t('writing.failed')}: ${e?.message || e}`, 'error');
      }
    } finally {
      off();
      if (reqRef.current === reqId) {
        reqRef.current = null;
        setBusy(false);
      }
    }
  }

  async function applyResult(mode: 'replace' | 'append') {
    if (!result.trim() || !selected || applied) return;
    if (pending?.action === 'critique') return; // feedback, not replacement prose
    if (mode === 'replace' && pending) {
      // Keep the displaced passage before touching the chapter. Best-effort:
      // a dump failure must not lose the edit the user asked for.
      if (pending.source.trim() && pending.source !== result) {
        try {
          await dbCall('addTextDump', {
            projectId: selected.project_id,
            chapterId: selected.id,
            chapterTitle: title.trim() || selected.title,
            source: 'writing',
            action: pending.action === 'custom' ? 'edit' : pending.action,
            scope: pending.scope,
            original: pending.source,
            replacement: result,
            startOffset: pending.start,
            endOffset: pending.end
          });
        } catch { /* recovery is a safety net, not a blocker */ }
      }
      setContent(pending.scope === 'passage'
        ? content.slice(0, pending.start) + result + content.slice(pending.end)
        : result);
    } else {
      setContent(`${content.trimEnd()}\n\n${result}`);
    }
    setDirty(true);
    setApplied(true);
    ui.toast(t('writing.applied'), 'ok');
  }

  const diff = useMemo(
    () => (!busy && result && pending && pending.action !== 'critique'
      ? diffWords(pending.source, result)
      : []),
    [busy, result, pending]
  );
  const diffStat = useMemo(() => diffCounts(diff), [diff]);

  async function copyResult() {
    try {
      await navigator.clipboard.writeText(result);
      ui.toast(t('writing.copied'), 'ok');
    } catch {
      ui.toast(t('chat.copyFailed'), 'error');
    }
  }

  // No novel selected means the shelf, not an empty board with a disabled
  // toolbar. The board only earns its chrome once there is a book to write in.
  if (!project) return <WritingHome />;

  const targetChapters = Number(project.target_chapters) || 0;
  const totalWords = scoped.reduce((n, c) => n + wordCount(c.content), 0);
  const chapterPct = targetChapters > 0 ? Math.min(100, Math.round((scoped.length / targetChapters) * 100)) : 0;
  const targetWords = Number(project.target_words) || 0;
  const wordPct = targetWords > 0 ? Math.min(100, Math.round((totalWords / targetWords) * 100)) : 0;
  const readMinutes = Math.max(1, Math.round(totalWords / 220));
  const bibleImportDefaultKind: StoryKind =
    (bibleImportFiles?.map((f) => guessKindFromName(f.name)).find(Boolean) as StoryKind | undefined)
    || (bibleKind === 'all' ? 'lore' : bibleKind);

  return (
    <div className={`page write-page ${focusMode ? 'is-focus' : ''}`}>
      <header className="write-head">
        <div className="write-head-title">
          <h1>{project.name}</h1>
          <p className="sub">
            {[project.genre, t('projects.format.' + (project.format || 'novel'))].filter(Boolean).join(' · ')}
            <span className="dot"> · </span>
            {t('writing.words').replace('{n}', totalWords.toLocaleString())}
            <span className="dot"> · </span>
            {t('writing.readTime').replace('{n}', String(readMinutes))}
          </p>
          <div className="write-goal">
            <span className="wg-label">
              {targetChapters > 0
                ? t('writing.progressChapters').replace('{done}', String(scoped.length)).replace('{target}', String(targetChapters))
                : t('writing.chaptersTab') + ' ' + scoped.length}
            </span>
            {targetChapters > 0 && <span className="wg-bar"><i style={{ width: `${chapterPct}%` }} /></span>}
            {targetWords > 0 && (
              <>
                <span className="wg-label">{t('writing.wordsOf').replace('{words}', totalWords.toLocaleString()).replace('{target}', targetWords.toLocaleString())}</span>
                <span className="wg-bar"><i style={{ width: `${wordPct}%` }} /></span>
              </>
            )}
          </div>
        </div>
        <div className="write-head-right">
          <button className={`small ${focusMode ? 'primary' : 'ghost'}`} onClick={() => setFocusMode((v) => !v)}
            title={focusMode ? t('writing.focusExit') : t('writing.focusHint')} aria-pressed={focusMode}>
            <Icon name={focusMode ? 'expand' : 'panelLeft'} size={13} /> {focusMode ? t('writing.focusExit') : t('writing.focus')}
          </button>
          <button className={`small ${pickerOpen ? 'primary' : ''}`} onClick={() => setPickerOpen((v) => !v)}
            title={t('writing.switchHint')} aria-expanded={pickerOpen}>
            <Icon name="folder" size={13} /> {t('writing.projects')}
            {project ? ` · ${project.name}` : ''}
          </button>
          <span className={`write-status ${dirty ? 'dirty' : ''}`}>
            {saving ? t('writing.saving') : dirty ? t('writing.unsaved') : t('writing.saved')}
          </span>
          <button className={`small ${sprintOpen ? 'primary' : 'ghost'}`} onClick={() => setSprintOpen((v) => !v)}
            title={t('sprint.hint')} aria-expanded={sprintOpen}>
            <Icon name="flame" size={13} /> {t('sprint.button')}
          </button>
          <button className="small ghost" onClick={() => { void openTimeline(); }} disabled={!selected}
            title={t('revision.openHint')}>
            <Icon name="clock" size={13} /> {t('revision.open')}
          </button>
          <button className="primary" onClick={() => { void save(); }} disabled={!selected || !dirty}>
            {t('writing.save')}
          </button>
        </div>
      </header>

      {pickerOpen && (
        <div className="write-picker-wrap" onClick={() => setPickerOpen(false)}>
          <div className="write-picker" role="dialog" aria-label={t('writing.projects')}
            onClick={(e) => e.stopPropagation()}>
            <div className="wp-head">
              <span>{t('writing.projects')}</span>
              <button className="small ghost" aria-label={t('confirm.cancel')} onClick={() => setPickerOpen(false)}>
                <Icon name="x" size={13} />
              </button>
            </div>
            <div className="wp-list">
              {novels.map((p) => {
                const list = chaptersOf(p.id);
                return (
                  <div key={p.id} className={`wp-project ${p.id === activeProjectId ? 'active' : ''}`}>
                    <button className="wp-project-name" onClick={() => { void openFromPicker(p.id, list[0]?.id || null); }}>
                      <Icon name="project" size={13} />
                      <span className="wp-name">{p.name}</span>
                      <em>{list.length}</em>
                    </button>
                    {list.length > 0 && (
                      <div className="wp-chapters">
                        {list.map((c) => (
                          <button key={c.id} className={`wp-chapter ${c.id === selectedId ? 'active' : ''} ${c.id === selectedId && p.id === activeProjectId ? 'current' : ''}`}
                            onClick={() => { void openFromPicker(p.id, c.id); }}>
                            <span className="wc-title">{c.title}</span>
                            <em>{wordCount(c.content)}</em>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              {!novels.length && <div className="hint">{t('writing.noProjects')}</div>}
            </div>
          </div>
        </div>
      )}

      <div className="write-body">
        <aside className="write-chapters" aria-label={leftTab === 'chapters' ? t('writing.chapters') : t('writing.bibleTab')}>
          <div className="write-rail-tabs" role="tablist">
            <button role="tab" aria-selected={leftTab === 'chapters'}
              className={leftTab === 'chapters' ? 'on' : ''}
              onClick={() => setLeftTab('chapters')}>
              <Icon name="book" size={12} /> {t('writing.chaptersTab')} <em>{scoped.length}</em>
            </button>
            <button role="tab" aria-selected={leftTab === 'bible'}
              className={leftTab === 'bible' ? 'on' : ''}
              onClick={() => setLeftTab('bible')}>
              <Icon name="scroll" size={12} /> {t('writing.bibleTab')} <em>{bibleScoped.length}</em>
            </button>
          </div>

          {leftTab === 'bible' && (
            <div className="bible-rail-head">
              <button className="small ghost" onClick={() => { void pickBibleImport(); }}
                title={t('story.importHint')} aria-label={t('story.import')}>
                <Icon name="download" size={11} /> {t('story.import')}
              </button>
            </div>
          )}

          {leftTab === 'chapters' ? (
            <>
              <div className="write-chapters-head">
                <span>{t('writing.chapters')}</span>
                <button className="small ghost" onClick={() => { void newChapter(); }}
                  title={t('writing.newChapter')} aria-label={t('writing.newChapter')}>
                  <Icon name="plus" size={12} />
                </button>
              </div>
              {scoped.map((c) => (
                <button key={c.id} className={`write-chapter ${c.id === selectedId ? 'active' : ''}`}
                  onClick={() => { void openChapter(c.id); }}>
                  <span className={`wc-dot ${c.status}`} aria-hidden="true" />
                  <span className="wc-title">{c.title}</span>
                  <span className="wc-words">{wordCount(c.content)}</span>
                </button>
              ))}
              {!scoped.length && <div className="hint">{t('writing.noChapters')}</div>}
            </>
          ) : bibleEditing && bibleEntry ? (
            <div className="bible-edit">
              <input value={bibleDraft.title} onChange={(e) => setBibleDraft({ ...bibleDraft, title: e.target.value })}
                placeholder={t('story.titleField')} aria-label={t('story.titleField')} />
              <textarea rows={10} value={bibleDraft.content}
                onChange={(e) => setBibleDraft({ ...bibleDraft, content: e.target.value })}
                placeholder={t('story.content') + '…'} />
              <div className="bible-actions">
                <button className="small primary" onClick={() => { void saveBibleEntry(); }} disabled={!bibleDraft.title.trim()}>
                  <Icon name="check" size={12} /> {t('writing.bibleSave')}
                </button>
                <button className="small ghost" onClick={() => setBibleEditing(false)}>{t('writing.bibleCancel')}</button>
              </div>
            </div>
          ) : bibleEntry ? (
            <div className="bible-detail">
              <div className="bible-detail-head">
                <button className="small ghost bible-back" onClick={() => setBibleId(null)} aria-label={t('app.clearSearch')}>
                  <Icon name="chevronRight" size={12} />
                </button>
                <span className={`bible-kind kind-${bibleEntry.kind}`}>{t('story.' + bibleEntry.kind)}</span>
              </div>
              <h4>{bibleEntry.title}</h4>
              <div className="bible-md" ref={bibleMdRef} dangerouslySetInnerHTML={{ __html: bibleHtml }} />
              <div className="bible-actions">
                <button className="small" onClick={insertBibleLink} title={t('writing.bibleInsert')}>
                  <Icon name="plus" size={12} /> {t('writing.bibleInsert')}
                </button>
                <button className="small ghost" onClick={beginBibleEdit}>
                  <Icon name="pencil" size={12} /> {t('writing.bibleEdit')}
                </button>
                <button className="small ghost" onClick={() => useData.getState().navigate('story')}>
                  <Icon name="book" size={12} /> {t('writing.bibleOpen')}
                </button>
              </div>
            </div>
          ) : (
            <div className="bible-rail">
              <input value={bibleQuery} onChange={(e) => setBibleQuery(e.target.value)}
                placeholder={t('writing.bibleSearch')} aria-label={t('writing.bibleSearch')} />
              <select value={bibleKind} onChange={(e) => setBibleKind(e.target.value as StoryKind | 'all')}
                aria-label={t('writing.bibleAll')}>
                <option value="all">{t('writing.bibleAll')}</option>
                {BIBLE_KINDS.map((k) => <option key={k} value={k}>{t('story.' + k)}</option>)}
              </select>
              <div className="bible-list">
                {bibleList.map((e) => (
                  <button key={e.id} className="bible-row" onClick={() => openBibleEntry(e)}>
                    <span className="br-title">{e.title}</span>
                    <span className={`br-kind kind-${e.kind}`}>{t('story.' + e.kind)}</span>
                  </button>
                ))}
                {!bibleList.length && <div className="hint">{bibleScoped.length ? t('writing.bibleEmpty') : t('story.nothing')}</div>}
              </div>
              {bibleScoped.length > 0 && <div className="hint">{bibleList.length ? t('writing.biblePick') : t('writing.bibleHint')}</div>}
              <button className="small ghost" onClick={() => useData.getState().navigate('story')}>
                <Icon name="book" size={12} /> {t('writing.bibleOpen')}
              </button>
            </div>
          )}
        </aside>

        <section className="write-board">
          {selected ? (
            <>
              {sprintOpen && (
                <div className={`write-sprint ${sprintEnd ? 'running' : ''}`} role="group" aria-label={t('sprint.title')}>
                  <Icon name="flame" size={14} />
                  {sprintEnd ? (
                    <>
                      <b className="ws-time">{clockText(sprintLeft)}</b>
                      <span className="ws-words">
                        {t('sprint.words').replace('{n}', Math.max(0, wordCount(content) - sprintBase).toLocaleString())}
                      </span>
                      <span className="spacer" />
                      <button className="small ghost" onClick={() => { setSprintEnd(null); setSprintOpen(false); }}>
                        {t('sprint.stop')}
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="ws-title">{t('sprint.title')}</span>
                      {SPRINT_CHOICES.map((m) => (
                        <button key={m} className={`small ${sprintMinutes === m ? 'primary' : 'ghost'}`}
                          onClick={() => setSprintMinutes(m)}>
                          {t('sprint.min').replace('{n}', String(m))}
                        </button>
                      ))}
                      <span className="spacer" />
                      <button className="small primary" onClick={startSprint}>{t('sprint.start')}</button>
                    </>
                  )}
                </div>
              )}
              <input className="write-title" value={title}
                placeholder={t('writing.untitled')}
                onChange={(e) => { setTitle(e.target.value); setDirty(true); }} />
              <textarea
                ref={taRef}
                className="write-text"
                value={content}
                spellCheck
                placeholder={t('writing.placeholder')}
                onChange={(e) => { setContent(e.target.value); setDirty(true); }}
                onBlur={() => { void save(); }}
              />
              <div className="write-foot">
                <span>{t('writing.words').replace('{n}', wordCount(content).toLocaleString())}</span>
                <span className="write-foot-read">{t('writing.readTime').replace('{n}', String(Math.max(1, Math.round(wordCount(content) / 220))))}</span>
                <label className="write-status-inline">
                  <span>{t('writing.status')}</span>
                  <select value={selected.status} onChange={(e) => { void changeStatus(e.target.value as Chapter['status']); }}
                    aria-label={t('writing.status')}>
                    <option value="draft">{t('chapters.draft')}</option>
                    <option value="revising">{t('chapters.revising')}</option>
                    <option value="done">{t('chapters.done')}</option>
                  </select>
                </label>
              </div>
            </>
          ) : (
            <div className="write-empty">{t('writing.noChapters')}</div>
          )}
        </section>

        <aside className="write-ai" aria-label={t('writing.ai')}>
          <div className="write-ai-head">
            <Icon name="sparkle" size={13} /> <span>{t('writing.ai')}</span>
            {writingSkills.length > 0 && (
              <span className="write-skill-count" title={writingSkills.map((s) => s.name).join(', ')}>
                {t('writing.skillsActive').replace('{n}', String(writingSkills.length))}
              </span>
            )}
          </div>
          <p className="hint">{t('writing.aiHint')}</p>

          {bibleEntry && (
            <div className="write-bible-chip" title={t('writing.bibleContextOn')}>
              <Icon name="scroll" size={12} />
              <span>{bibleEntry.title}</span>
              <button onClick={() => setBibleId(null)} aria-label={t('writing.bibleContextOff')}>
                <Icon name="x" size={10} />
              </button>
            </div>
          )}

          {models.length > 0 ? (
            <ModelPicker
              providers={providers}
              value={model}
              onPick={(m) => setModel(m)}
              triggerClassName="write-model model-picker-trigger"
              placeholder={t('chat.noModel')}
              ariaLabel={t('chat.model')}
              className="write-model-picker"
              width={370}
            />
          ) : (
            <div className="hint">{t('writing.noModel')}</div>
          )}

          <div className="write-ai-actions">
            {ACTIONS.map((a) => (
              <button key={a} className="chip" disabled={busy} onClick={() => { void run(a); }}>
                {t('writing.' + a)}
              </button>
            ))}
          </div>

          <div className="write-ask">
            <input value={ask} placeholder={t('writing.customPh')}
              onChange={(e) => setAsk(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void run('custom'); } }} />
            <button className="small primary" disabled={busy || !ask.trim()} onClick={() => { void run('custom'); }}>
              {t('writing.run')}
            </button>
          </div>

          {busy && (
            <div className="write-busy">
              <span>{t('writing.running')}</span>
              <button className="link" onClick={() => { void cancel(); }}>{t('writing.cancel')}</button>
            </div>
          )}
          {error && <div className="write-error">{error}</div>}

          {!busy && !result && !error && (
            <div className="write-ai-empty">
              <span className="we-icon"><Icon name="sparkle" size={14} /></span>
              <p><strong>{t('writing.aiEmptyTitle')}</strong><br />{t('writing.aiEmpty')}</p>
              <div className="legend">
                <span className="add">+ {t('writing.diffAdded')}</span>
                <span className="del">− {t('writing.diffRemoved')}</span>
              </div>
            </div>
          )}

          {result && (
            <div className="write-result">
              <div className="wr-head">
                <span className={`wr-action ${pending?.action || 'edit'}`}>{resultLabel || t('writing.result')}</span>
                {pending && <span className="wr-scope">{pending.scope === 'passage' ? t('writing.selection') : t('writing.wholeChapter')}</span>}
              </div>
              {diff.length > 0 ? (
                <div className="write-diff" aria-label={t('writing.diffLabel')}>
                  {diff.map((part, i) => part.kind === 'same'
                    ? <span key={i}>{part.text}</span>
                    : part.kind === 'add'
                      ? <ins key={i} className="diff-add">{part.text}</ins>
                      : <del key={i} className="diff-del">{part.text}</del>)}
                </div>
              ) : (
                <pre>{result}</pre>
              )}
              {diff.length > 0 && (
                <div className="diff-legend">
                  <span className="add">+ {diffStat.added.toLocaleString()} {t('writing.diffAdded')}</span>
                  <span className="del">− {diffStat.removed.toLocaleString()} {t('writing.diffRemoved')}</span>
                </div>
              )}
              <div className="wr-actions">
                {pending?.action !== 'critique' && (
                  <>
                    <button className="small" disabled={!selected || applied} onClick={() => { void applyResult('replace'); }}>
                      {pending?.scope === 'passage' ? t('writing.replaceSelection') : t('writing.replace')}
                    </button>
                    <button className="small" disabled={!selected || applied} onClick={() => { void applyResult('append'); }}>{t('writing.append')}</button>
                  </>
                )}
                <button className="small ghost" onClick={() => { void copyResult(); }}>{t('writing.copy')}</button>
              </div>
            </div>
          )}
        </aside>
      </div>

      {bibleImportFiles && (
        <StoryImportModal
          files={bibleImportFiles}
          existingTitles={bibleScoped.map((e) => e.title)}
          defaultKind={bibleImportDefaultKind}
          onClose={() => setBibleImportFiles(null)}
          onImport={runBibleImport}
        />
      )}

      {timelineOpen && selectedId && (
        <RevisionTimeline
          projectId={activeProjectId}
          chapterId={selectedId}
          onClose={() => setTimelineOpen(false)}
          onRestored={handleTimelineRestored}
        />
      )}
    </div>
  );
}
