import type { Note } from '../types';

/**
 * Portability for Planning notes (v1.3.5).
 *
 * A note is local data with no export path of its own, so a plan could only
 * leave the app by copying the text out of the editor. This module is the one
 * place that turns notes into a file and back, which keeps the format stable
 * and gives the hostile-input cases (junk JSON, foreign shapes, duplicate
 * rows, oversized bodies) a single tested home.
 */
export const NOTES_BUNDLE_VERSION = 1;
/** One import cannot flood the Notes section; extras are reported, not added. */
export const NOTES_IMPORT_MAX = 200;
/** Mirrors the DB caps so an imported row is never silently truncated. */
export const NOTE_IMPORT_TITLE_MAX = 200;
export const NOTE_IMPORT_CONTENT_MAX = 500_000;

export type NoteKind = 'plan' | 'brainstorm';

export interface NotesBundleEntry {
  kind: NoteKind;
  title: string;
  content: string;
  included: boolean;
  source?: Note['source'];
  /** Project and chat NAMES (ids are meaningless on another machine). */
  project?: string | null;
  chat?: string | null;
}

export interface NotesBundle {
  app: 'kertomus';
  type: 'notes';
  version: number;
  exportedAt: string;
  notes: NotesBundleEntry[];
}

export interface NotesImportRow {
  kind: NoteKind;
  title: string;
  content: string;
  included: boolean;
}

export interface NotesImportResult {
  accepted: NotesImportRow[];
  duplicates: number;
  invalid: number;
  error?: string;
}

type NameOf = (id: string | null) => string | null;

function cleanKind(value: unknown): NoteKind | '' {
  return value === 'brainstorm' ? 'brainstorm' : value === 'plan' ? 'plan' : '';
}

/** Identity used to skip a note that is already in the library. */
export function noteKey(note: { kind: string; title: string; content: string }): string {
  return [
    cleanKind(note.kind) || 'plan',
    String(note.title || '').trim().toLowerCase(),
    String(note.content || '').trim()
  ].join('\u0000');
}

/**
 * Notes, newest content included, as the JSON file the Notes view saves.
 * Empty notes are left out: they carry no plan and would only add noise to
 * the next library they are imported into.
 */
export function buildNotesBundle(
  notes: Note[],
  label: { project?: NameOf; chat?: NameOf } = {}
): string {
  const rows: NotesBundleEntry[] = (Array.isArray(notes) ? notes : [])
    .filter((n) => n && typeof n.content === 'string' && n.content.trim())
    .map((n) => ({
      kind: cleanKind(n.kind) || 'plan',
      title: String(n.title || '').trim().slice(0, NOTE_IMPORT_TITLE_MAX),
      content: String(n.content).slice(0, NOTE_IMPORT_CONTENT_MAX),
      included: Number(n.included) === 1,
      source: n.source === 'chat' || n.source === 'agent' ? n.source : 'manual',
      project: label.project ? label.project(n.project_id ?? null) : null,
      chat: label.chat ? label.chat(n.chat_id ?? null) : null
    }));
  const bundle: NotesBundle = {
    app: 'kertomus',
    type: 'notes',
    version: NOTES_BUNDLE_VERSION,
    exportedAt: new Date().toISOString(),
    notes: rows
  };
  return JSON.stringify(bundle, null, 2);
}

/**
 * Shared last mile for both import formats: normalise fields to the DB caps,
 * drop unusable rows, and de-duplicate against the library AND the rows one
 * file already produced.
 */
function finalizeRows(
  rows: unknown[],
  existing: Array<Pick<Note, 'kind' | 'title' | 'content'>> = []
): NotesImportResult {
  const seen = new Set((Array.isArray(existing) ? existing : []).map(noteKey));
  const accepted: NotesImportRow[] = [];
  let duplicates = 0;
  let invalid = 0;
  for (const row of rows) {
    if (accepted.length >= NOTES_IMPORT_MAX) break;
    if (!row || typeof row !== 'object') { invalid++; continue; }
    const kind = cleanKind((row as any).kind);
    if (!kind) { invalid++; continue; }
    const title = String((row as any).title ?? '').trim().slice(0, NOTE_IMPORT_TITLE_MAX);
    const content = String((row as any).content ?? '').trim().slice(0, NOTE_IMPORT_CONTENT_MAX);
    if (!content) { invalid++; continue; }
    const key = noteKey({ kind, title, content });
    if (seen.has(key)) { duplicates++; continue; }
    seen.add(key);
    accepted.push({ kind, title, content, included: (row as any).included !== false });
  }
  return { accepted, duplicates, invalid };
}

/**
 * Parse an exported bundle (or a bare array of notes) into rows safe to insert.
 * Never throws: a foreign file returns `error` and no rows, while individual
 * bad rows are counted so the UI can say what it skipped.
 */
export function parseNotesImport(
  raw: unknown,
  existing: Array<Pick<Note, 'kind' | 'title' | 'content'>> = []
): NotesImportResult {
  let data: any = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      return { accepted: [], duplicates: 0, invalid: 0, error: 'This file is not valid JSON.' };
    }
  }
  const rows = Array.isArray(data) ? data : Array.isArray(data?.notes) ? data.notes : null;
  if (!rows) {
    return { accepted: [], duplicates: 0, invalid: 0, error: 'This file is not a Kertomus notes export.' };
  }
  return finalizeRows(rows, existing);
}

/** `_Project: … · In prompt · From Chat_` — the line the Markdown export writes. */
function readMetaLine(line: string): { meta: boolean; included: boolean | null } {
  const m = /^_(.+)_$/.exec(line.trim());
  if (!m) return { meta: false, included: null };
  const body = m[1];
  if (!/(In prompt|Not in prompt|From Chat|From Agent|Manual|Project:|Chat:)/i.test(body)) {
    return { meta: false, included: null };
  }
  if (/Not in prompt/i.test(body)) return { meta: true, included: false };
  if (/In prompt/i.test(body)) return { meta: true, included: true };
  return { meta: true, included: null };
}

/** Trim blank lines and the `---` separator the exporter puts between notes. */
function trimMarkdownBlock(lines: string[]): string {
  let start = 0;
  let end = lines.length;
  while (start < end && !lines[start].trim()) start++;
  while (end > start && !lines[end - 1].trim()) end--;
  while (end > start && /^-{3,}\s*$/.test(lines[end - 1].trim())) {
    end--;
    while (end > start && !lines[end - 1].trim()) end--;
  }
  return lines.slice(start, end).join('\n').trim();
}

/**
 * Import the Markdown document `notesToMarkdown` writes. It is deliberately
 * tolerant: a plain Markdown file with no Plan/Brainstorm sections becomes one
 * note (its first H1 is the title), while our own headings restore kind,
 * prompt flag and the separator between notes.
 */
export function parseNotesMarkdown(
  raw: unknown,
  existing: Array<Pick<Note, 'kind' | 'title' | 'content'>> = [],
  fallbackTitle = ''
): NotesImportResult {
  const text = typeof raw === 'string' ? raw.replace(/\r\n?/g, '\n') : '';
  if (!text.trim()) {
    return { accepted: [], duplicates: 0, invalid: 0, error: 'This file has no note text.' };
  }
  const lines = text.split('\n');
  const heads: Array<{ index: number; kind: NoteKind; title: string }> = [];
  lines.forEach((line, index) => {
    const m = /^##\s+(plan|brainstorm)\b(.*)$/i.exec(line.trim());
    if (!m) return;
    heads.push({
      index,
      kind: m[1].toLowerCase() as NoteKind,
      title: m[2].replace(/^[\s·:—–-]+/, '').trim().slice(0, NOTE_IMPORT_TITLE_MAX)
    });
  });

  const rows: NotesImportRow[] = [];
  if (heads.length) {
    heads.forEach((head, i) => {
      const end = i + 1 < heads.length ? heads[i + 1].index : lines.length;
      const block = lines.slice(head.index + 1, end);
      let included = true;
      for (let j = 0; j < block.length; j++) {
        if (!block[j].trim()) continue;
        const meta = readMetaLine(block[j]);
        if (meta.meta) {
          if (meta.included !== null) included = meta.included;
          block.splice(j, 1);
        }
        break;
      }
      const content = trimMarkdownBlock(block);
      if (content) rows.push({ kind: head.kind, title: head.title, content, included });
    });
  } else {
    // Not our shape: keep the document as one plan, titled by its first H1.
    let title = String(fallbackTitle || '').trim();
    let start = 0;
    if (lines[0]?.trim().startsWith('# ')) {
      const heading = lines[0].replace(/^#\s+/, '').trim();
      if (heading && !/^planning notes$/i.test(heading)) title = heading;
      start = 1;
    }
    let body = lines.slice(start);
    const firstText = body.findIndex((l) => l.trim());
    if (firstText >= 0) {
      const line = body[firstText].trim();
      if (readMetaLine(line).meta || /^_Exported .* from Kertomus\._$/i.test(line)) {
        body = [...body.slice(0, firstText), ...body.slice(firstText + 1)];
      }
    }
    const content = trimMarkdownBlock(body);
    if (content) {
      rows.push({ kind: 'plan', title: title.slice(0, NOTE_IMPORT_TITLE_MAX), content, included: true });
    }
  }
  if (!rows.length) return { accepted: [], duplicates: 0, invalid: Math.max(1, heads.length) };
  return finalizeRows(rows, existing);
}

/**
 * One entry point for the Import button: choose the parser by file name, with
 * content sniffing as the fallback for files the picker did not type.
 */
export function parseNotesFile(
  fileName: string,
  content: string,
  existing: Array<Pick<Note, 'kind' | 'title' | 'content'>> = []
): NotesImportResult {
  const name = String(fileName || '').toLowerCase();
  const text = String(content ?? '').trim();
  const jsonByName = /\.json$/.test(name);
  const markdownByName = /\.(md|markdown|txt)$/.test(name);
  if (jsonByName || (!markdownByName && (text.startsWith('{') || text.startsWith('[')))) {
    return parseNotesImport(content, existing);
  }
  const fallbackTitle = String(fileName || '').replace(/\.[^.]+$/, '').trim();
  return parseNotesMarkdown(content, existing, fallbackTitle);
}

/**
 * Human-readable export for reading or pasting elsewhere. The JSON bundle is
 * the round-trip format; Markdown is for people.
 */
export function notesToMarkdown(
  notes: Note[],
  label: { project?: NameOf; chat?: NameOf } = {}
): string {
  const rows = (Array.isArray(notes) ? notes : [])
    .filter((n) => n && typeof n.content === 'string' && n.content.trim());
  const lines: string[] = [
    '# Planning notes',
    '',
    `_Exported ${new Date().toISOString().slice(0, 10)} from Kertomus._`,
    ''
  ];
  for (const n of rows) {
    const title = String(n.title || '').trim() || 'Untitled note';
    lines.push(`## ${cleanKind(n.kind) === 'brainstorm' ? 'Brainstorm' : 'Plan'} · ${title}`, '');
    const projectName = label.project?.(n.project_id ?? null) || null;
    const chatName = label.chat?.(n.chat_id ?? null) || null;
    const meta = [
      projectName ? `Project: ${projectName}` : null,
      chatName ? `Chat: ${chatName}` : null,
      Number(n.included) === 1 ? 'In prompt' : 'Not in prompt',
      n.source === 'chat' ? 'From Chat' : n.source === 'agent' ? 'From Agent' : 'Manual'
    ].filter(Boolean);
    lines.push(`_${meta.join(' · ')}_`, '', String(n.content).trim(), '', '---', '');
  }
  return lines.join('\n');
}
