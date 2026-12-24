import type { IconName } from '../components/Icons';

/**
 * One source of truth for the tool groups shown in the composer and used to
 * decide which tool names may reach a provider. The main process receives the
 * resolved names, not these ids, so a stale renderer cannot widen a category.
 */
export type ToolDesk = 'chat' | 'agent';

export type ToolCategoryId =
  | 'notes'
  | 'story'
  | 'chapters'
  | 'projects'
  | 'memory'
  | 'workflow'
  | 'web'
  | 'mcp';

export interface ToolCategory {
  id: ToolCategoryId;
  labelKey: string;
  icon: IconName;
  /** Names advertised/executable when this category is on. MCP is dynamic. */
  tools: string[];
  desks: ToolDesk[];
}

export const WEB_TOOL_NAMES = ['web_search', 'web_fetch'];

export const TOOL_CATEGORIES: ToolCategory[] = [
  {
    id: 'notes', labelKey: 'toolMenu.notes', icon: 'file',
    tools: ['save_note', 'read_notes'], desks: ['chat', 'agent']
  },
  {
    id: 'story', labelKey: 'toolMenu.story', icon: 'book',
    tools: ['create_story_entry', 'update_story_entry', 'search_story', 'read_story_bible', 'read_story_file'],
    desks: ['agent']
  },
  {
    id: 'chapters', labelKey: 'toolMenu.chapters', icon: 'scroll',
    tools: ['create_chapter', 'update_chapter', 'list_chapters', 'read_chapter', 'append_to_chapter', 'search_text_dump', 'restore_text_dump'],
    desks: ['agent']
  },
  {
    id: 'projects', labelKey: 'toolMenu.projects', icon: 'folder',
    tools: ['create_project', 'list_projects', 'read_project', 'update_project'],
    desks: ['agent']
  },
  {
    id: 'memory', labelKey: 'toolMenu.memory', icon: 'memory',
    tools: ['save_memory', 'list_memories'], desks: ['agent']
  },
  {
    id: 'workflow', labelKey: 'toolMenu.workflow', icon: 'sparkle',
    tools: ['set_mode', 'list_skills', 'use_skill', 'drop_skill'], desks: ['agent']
  },
  {
    id: 'web', labelKey: 'toolMenu.web', icon: 'search',
    tools: WEB_TOOL_NAMES, desks: ['chat', 'agent']
  },
  {
    id: 'mcp', labelKey: 'toolMenu.mcp', icon: 'plug',
    tools: [], desks: ['agent']
  }
];

export const DEFAULT_CHAT_TOOL_CATEGORIES: ToolCategoryId[] = ['notes'];
export const DEFAULT_AGENT_TOOL_CATEGORIES: ToolCategoryId[] = [
  'notes', 'story', 'chapters', 'projects', 'memory', 'workflow', 'mcp'
];

export function toolCategoriesForDesk(desk: ToolDesk): ToolCategory[] {
  return TOOL_CATEGORIES.filter((c) => c.desks.includes(desk));
}

/** Defaults shipped with the app, used by the Settings reset buttons. */
export function defaultToolCategories(desk: ToolDesk): ToolCategoryId[] {
  return [...(desk === 'chat' ? DEFAULT_CHAT_TOOL_CATEGORIES : DEFAULT_AGENT_TOOL_CATEGORIES)];
}

/** A one-line "3 of 8" summary shared by Settings and the composer menu. */
export function toolCategorySummary(desk: ToolDesk, selected: ToolCategoryId[]): {
  on: number;
  total: number;
  labels: ToolCategory[];
} {
  const chosen = new Set(selected);
  const labels = toolCategoriesForDesk(desk).filter((c) => chosen.has(c.id));
  return { on: labels.length, total: toolCategoriesForDesk(desk).length, labels };
}

export function normalizeToolCategories(value: unknown, desk: ToolDesk): ToolCategoryId[] {
  const valid = new Set(toolCategoriesForDesk(desk).map((c) => c.id));
  if (!Array.isArray(value)) {
    return desk === 'chat' ? [...DEFAULT_CHAT_TOOL_CATEGORIES] : [...DEFAULT_AGENT_TOOL_CATEGORIES];
  }
  const seen = new Set<ToolCategoryId>();
  for (const item of value) {
    const id = String(item || '') as ToolCategoryId;
    if (valid.has(id)) seen.add(id);
  }
  return [...seen];
}

/**
 * A chat row stores an override as JSON, or NULL to inherit the desk defaults.
 * An explicit empty array means "no categories", so it must not fall back.
 */
export function parseChatToolCategories(raw: unknown, desk: ToolDesk): ToolCategoryId[] | null {
  if (raw === null || raw === undefined || raw === '') return null;
  let value = raw;
  if (typeof raw === 'string') {
    try { value = JSON.parse(raw); } catch { return null; }
  }
  if (!Array.isArray(value)) return null;
  return normalizeToolCategories(value, desk);
}

/** Tool names for the selected categories. Web is a normal category now. */
export function allowedToolNames(desk: ToolDesk, categories: ToolCategoryId[]): string[] {
  const chosen = new Set(categories);
  const names = TOOL_CATEGORIES
    .filter((c) => c.desks.includes(desk) && c.id !== 'mcp' && chosen.has(c.id))
    .flatMap((c) => c.tools);
  return [...new Set(names)];
}

export function allowsMcp(desk: ToolDesk, categories: ToolCategoryId[]): boolean {
  return desk === 'agent' && categories.includes('mcp');
}
