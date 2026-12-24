/**
 * Revision Desk audit (pure, offline).
 *
 * The audit reads chapter text and Story Bible entries and returns concrete,
 * deterministic revision questions: broken wiki links, entries never used in
 * a chapter, empty chapters and stale entry-to-entry links. It never calls AI
 * and never changes data, so the UI can recompute it after every save.
 */

export type RevisionSeverity = 'error' | 'warning' | 'info';
export type RevisionCategory = 'link' | 'chapter' | 'bible';

export type RevisionPassKind = 'line' | 'continuity' | 'pacing' | 'dialogue';

export interface RevisionChapterInput {
  id: string;
  title: string;
  content: string;
  status?: string;
  position?: number;
}

export interface RevisionEntryInput {
  id: string;
  title: string;
  kind: string;
  /** JSON array string (or parsed array) of related entry ids. */
  links?: string | string[] | null;
}

export interface RevisionIssue {
  id: string;
  severity: RevisionSeverity;
  category: RevisionCategory;
  title: string;
  detail: string;
  chapterId?: string;
  chapterTitle?: string;
  entryId?: string;
  /** Which screen can fix this: open the chapter or open the Story Bible. */
  action: 'chapter' | 'bible';
}

export interface EntryUsage {
  id: string;
  title: string;
  kind: string;
  chapterIds: string[];
  chapterCount: number;
  /** How many `[[Title]]` links point at this entry. */
  linked: number;
}

export interface RevisionAudit {
  chapters: number;
  words: number;
  entries: number;
  unresolvedLinks: number;
  unusedEntries: number;
  emptyChapters: number;
  issues: RevisionIssue[];
  usage: EntryUsage[];
}

export interface RevisionAuditInput {
  chapters?: RevisionChapterInput[] | null;
  entries?: RevisionEntryInput[] | null;
}

export interface RevisionPassInput {
  projectId?: string | null;
  projectName: string;
  chapterId: string;
  chapterTitle: string;
  pass: RevisionPassKind;
}

const PASS_LABELS: Record<RevisionPassKind, string> = {
  line: 'line edit',
  continuity: 'continuity',
  pacing: 'pacing',
  dialogue: 'dialogue'
};

const PASS_FOCUS: Record<RevisionPassKind, string> = {
  line: 'Tighten prose, remove filter words and repetition, and vary sentence rhythm without changing the voice.',
  continuity: 'Check facts against the Story Bible: names, descriptions, timeline, relationships and established rules. Name the entry behind each contradiction.',
  pacing: 'Check scene momentum, openings and endings, and where the chapter should cut or expand. Point to the exact paragraph.',
  dialogue: 'Check voice distinction, subtext, dialogue balance and tags. Suggest cuts where dialogue repeats what the action already shows.'
};

const SEVERITY_ORDER: Record<RevisionSeverity, number> = { error: 0, warning: 1, info: 2 };

const norm = (value: unknown): string => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');

const countWords = (text: string): number => (text.trim().match(/\S+/g) || []).length;

/**
 * Extract `[[Entry]]` targets from chapter text. Supports `[[Entry|label]]`
 * and `[[Entry#heading]]`; empty or malformed brackets are ignored.
 */
export function parseWikiLinks(content: string): string[] {
  const out: string[] = [];
  const re = /\[\[([^\[\]\n]+)\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(String(content || '')))) {
    const target = match[1].split('|')[0].split('#')[0].trim();
    if (target) out.push(target);
  }
  return out;
}

function parseLinks(raw: RevisionEntryInput['links']): string[] {
  if (Array.isArray(raw)) return raw.filter((x): x is string => typeof x === 'string' && !!x.trim());
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string' && !!x.trim()) : [];
  } catch {
    return [];
  }
}

export function auditRevision(input: RevisionAuditInput = {}): RevisionAudit {
  const chapters = [...(input.chapters || [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const entries = [...(input.entries || [])];

  const entryByTitle = new Map<string, RevisionEntryInput>();
  for (const entry of entries) {
    const key = norm(entry.title);
    if (key && !entryByTitle.has(key)) entryByTitle.set(key, entry);
  }
  const entryIds = new Set(entries.map((entry) => entry.id));
  const usage = new Map<string, { chapterIds: Set<string>; linked: number }>();
  const usageOf = (id: string) => {
    let row = usage.get(id);
    if (!row) {
      row = { chapterIds: new Set<string>(), linked: 0 };
      usage.set(id, row);
    }
    return row;
  };

  const issues: RevisionIssue[] = [];
  let words = 0;
  let emptyChapters = 0;
  let unresolvedLinks = 0;

  for (const chapter of chapters) {
    const text = String(chapter.content || '');
    const chapterTitle = String(chapter.title || 'Untitled chapter');
    words += countWords(text);

    if (!text.trim()) {
      emptyChapters++;
      issues.push({
        id: `empty:${chapter.id}`,
        severity: 'warning',
        category: 'chapter',
        title: `Empty chapter: ${chapterTitle}`,
        detail: 'This chapter has no text yet. Write the opening or mark it as planned.',
        chapterId: chapter.id,
        chapterTitle,
        action: 'chapter'
      });
    }

    const missing = new Map<string, { label: string; count: number }>();
    for (const target of parseWikiLinks(text)) {
      const key = norm(target);
      const entry = entryByTitle.get(key);
      if (entry) {
        const row = usageOf(entry.id);
        row.chapterIds.add(chapter.id);
        row.linked += 1;
      } else {
        const row = missing.get(key) || { label: target, count: 0 };
        row.count += 1;
        missing.set(key, row);
      }
    }
    for (const [key, item] of missing) {
      unresolvedLinks++;
      issues.push({
        id: `link:${chapter.id}:${key}`,
        severity: 'error',
        category: 'link',
        title: `Missing Story Bible entry: ${item.label}`,
        detail: item.count > 1
          ? `Linked ${item.count} times in this chapter, but no Story Bible entry has that title.`
          : 'Linked in this chapter, but no Story Bible entry has that title yet.',
        chapterId: chapter.id,
        chapterTitle,
        action: 'bible'
      });
    }

    const lower = text.toLowerCase();
    for (const entry of entries) {
      const title = String(entry.title || '').trim();
      if (title.length < 2) continue;
      if (lower.includes(title.toLowerCase())) {
        usageOf(entry.id).chapterIds.add(chapter.id);
      }
    }
  }

  const hasProse = chapters.some((chapter) => String(chapter.content || '').trim());
  const unused = entries.filter((entry) => (usage.get(entry.id)?.chapterIds.size || 0) === 0);
  if (hasProse) {
    for (const entry of unused) {
      issues.push({
        id: `unused:${entry.id}`,
        severity: 'info',
        category: 'bible',
        title: `Not used in chapters: ${entry.title}`,
        detail: `This ${entry.kind || 'story'} entry has not been linked or mentioned in any chapter yet.`,
        entryId: entry.id,
        action: 'bible'
      });
    }
  }

  for (const entry of entries) {
    for (const targetId of parseLinks(entry.links)) {
      if (!entryIds.has(targetId)) {
        issues.push({
          id: `biblink:${entry.id}:${targetId}`,
          severity: 'warning',
          category: 'bible',
          title: `Broken Bible link in ${entry.title}`,
          detail: `Related entry id "${targetId}" no longer exists. Remove the stale link or restore the entry.`,
          entryId: entry.id,
          action: 'bible'
        });
      }
    }
  }

  issues.sort((a, b) =>
    SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
    || a.title.localeCompare(b.title)
  );

  const usageRows: EntryUsage[] = entries.map((entry) => {
    const row = usage.get(entry.id);
    const chapterIds = row ? [...row.chapterIds] : [];
    return {
      id: entry.id,
      title: entry.title,
      kind: entry.kind || 'lore',
      chapterIds,
      chapterCount: chapterIds.length,
      linked: row?.linked || 0
    };
  }).sort((a, b) => b.chapterCount - a.chapterCount || b.linked - a.linked || a.title.localeCompare(b.title));

  return {
    chapters: chapters.length,
    words,
    entries: entries.length,
    unresolvedLinks,
    unusedEntries: hasProse ? unused.length : 0,
    emptyChapters,
    issues,
    usage: usageRows
  };
}

/**
 * Build the Agent brief for one guided revision pass. It names the exact
 * chapter id and project id so the model can call read_chapter/read_story_bible
 * without guessing, and it keeps the chapter untouched unless the user asks.
 */
export function buildRevisionPassPrompt(input: RevisionPassInput): string {
  const label = PASS_LABELS[input.pass] || PASS_LABELS.line;
  const focus = PASS_FOCUS[input.pass] || PASS_FOCUS.line;
  const projectLine = input.projectId
    ? `Use read_story_bible with projectId "${input.projectId}" to check canon before judging anything.`
    : 'Use read_story_bible to check canon before judging anything.';
  return [
    `Revision pass: ${label} on "${input.chapterTitle}" from "${input.projectName}".`,
    `First call read_chapter with id "${input.chapterId}" to read the current chapter.`,
    projectLine,
    'Use the appropriate skill (for example continuity or line editor) if it is available.',
    `Focus: ${focus}`,
    'Return a short, prioritized list of concrete findings. For each finding, quote the exact problem line and offer a before/after suggestion.',
    'Do not rewrite the chapter or call update_chapter unless the user explicitly asks you to apply the edits.',
    "Keep the author's voice, point of view and tense."
  ].join('\n');
}
