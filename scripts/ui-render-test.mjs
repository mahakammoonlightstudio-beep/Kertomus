/**
 * Headless UI smoke test — no display, no Electron.
 *
 * Renders the real React views with react-dom/server after installing minimal
 * browser stubs. This catches render-time crashes, broken imports and bad hook
 * usage in views that the headless DB tests never touch (Story Agent, Story
 * Bible attachments, Settings → Data). Effects are intentionally not executed;
 * interactive behaviour is covered by the Electron GUI suites where a display
 * is available.
 *
 * Run: node scripts/ui-render-test.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const PROJ = path.resolve(import.meta.dirname, '..');

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
};

// ---------- browser stubs (only what import-time + render needs) ----------
const storage = new Map();
const localStorageStub = {
  getItem: (k) => (storage.has(String(k)) ? storage.get(String(k)) : null),
  setItem: (k, v) => { storage.set(String(k), String(v)); },
  removeItem: (k) => { storage.delete(String(k)); },
  clear: () => storage.clear(),
  key: (i) => Array.from(storage.keys())[i] ?? null,
  get length() { return storage.size; }
};
const noop = () => {};
const fakeElement = () => ({
  style: {}, dataset: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
  appendChild: noop, removeChild: noop, setAttribute: noop, removeAttribute: noop,
  getAttribute: () => null, querySelector: () => null, querySelectorAll: () => [], focus: noop,
  addEventListener: noop, removeEventListener: noop, insertBefore: noop, contains: () => false
});
globalThis.localStorage = localStorageStub;
globalThis.document = {
  nodeType: 9,
  documentElement: fakeElement(),
  body: fakeElement(),
  head: fakeElement(),
  createElement: fakeElement,
  createTextNode: () => ({ nodeValue: '' }),
  implementation: { createHTMLDocument: () => ({ body: fakeElement(), head: fakeElement() }) },
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: noop,
  removeEventListener: noop,
  contains: () => false,
  activeElement: null
};
globalThis.window = {
  document: globalThis.document,
  localStorage: localStorageStub,
  addEventListener: noop,
  removeEventListener: noop,
  dispatchEvent: () => true,
  requestAnimationFrame: (cb) => setTimeout(() => cb(Date.now()), 0),
  cancelAnimationFrame: (id) => clearTimeout(id),
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  innerWidth: 1280,
  innerHeight: 800,
  location: { href: 'http://localhost/', origin: 'http://localhost' },
  navigator: { userAgent: 'node-smoke' },
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  matchMedia: () => ({ matches: false, addListener: noop, removeListener: noop, addEventListener: noop, removeEventListener: noop }),
  inkwell: {
    dbCall: async () => ({ ok: true, data: [] }),
    appInfo: async () => ({ version: '1.2.0', platform: 'linux', dataPath: '/tmp', donateUrl: '' }),
    onUi: () => noop,
    onAiChunk: () => noop,
    pathForFile: () => '',
    readFiles: async () => [],
    pickFiles: async () => [],
    openExternal: async () => {},
    setUnreadCount: async () => true
  }
};
globalThis.requestAnimationFrame = globalThis.window.requestAnimationFrame;
globalThis.cancelAnimationFrame = globalThis.window.cancelAnimationFrame;
if (typeof globalThis.CustomEvent === 'undefined') {
  globalThis.CustomEvent = class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
}

// ---------- bundle + render ----------
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openplot-ui-'));
const outfile = path.join(outDir, 'smoke.cjs');
try {
  await build({
    entryPoints: [path.join(PROJ, 'scripts/lib/ui-smoke-entry.tsx')],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node18',
    jsx: 'automatic',
    loader: { '.css': 'empty' },
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
    // Guide articles use Vite's `?raw` suffix; esbuild has no such loader, so
    // resolve the path without the suffix and return the file text.
    plugins: [{
      name: 'raw-md',
      setup(build) {
        build.onResolve({ filter: /\?raw$/ }, (args) => ({
          path: path.resolve(args.resolveDir, args.path.replace(/\?raw$/, '')),
          namespace: 'raw-md'
        }));
        build.onLoad({ filter: /.*/, namespace: 'raw-md' }, (args) => ({
          contents: fs.readFileSync(args.path, 'utf8'),
          loader: 'text'
        }));
      }
    }]
  });
} catch (e) {
  console.error('FAIL  esbuild bundle — ' + (e?.message || e));
  process.exit(1);
}

const { smoke } = require(outfile);
const views = smoke();

for (const name of ['app', 'story-agent', 'story', 'settings', 'chat', 'writeHome', 'agentHome', 'notes', 'chapters', 'flow', 'revision']) {
  const err = views[name + 'Error'];
  check(`renders ${name} without crashing`, !err, err ? err.split('\n').slice(0, 2).join(' | ') : '');
}
check('app shell renders the sidebar + welcome', /nav-tree/.test(views.app || '') && /Kertomus/.test(views.app || ''));
check('story agent renders Plot Smith + all four steps', /Plot Smith/.test(views['story-agent'] || '') && /Brief/.test(views['story-agent'] || '') && /Outline/.test(views['story-agent'] || ''));
check('story agent renders the option chips (genres + tones)', /Fantasy/.test(views['story-agent'] || '') && /Hopeful/.test(views['story-agent'] || ''));
check('story bible renders import + attachment affordances', /Import/.test(views.story || '') && /Story Bible/.test(views.story || ''));
check('settings data view renders the storage card', /Local database/.test(views.settings || '') || /database/i.test(views.settings || ''));
check('data section offers a portable export and states what stays behind',
  /set-library-export/.test(views['settings-data'] || '')
  && /Export portable copy/.test(views['settings-data'] || '')
  && /stay on this device/.test(views['settings-data'] || ''));
const SETTINGS_SECTIONS = [
  'general', 'providers', 'models', 'behavior', 'styles', 'skills', 'agentmd',
  'appearance', 'memory', 'usage', 'data', 'plugins', 'automations', 'mcp', 'support', 'about'
];
check('every settings section renders without crashing',
  SETTINGS_SECTIONS.every((s) => !views['settings-' + s + 'Error']),
  SETTINGS_SECTIONS.filter((s) => views['settings-' + s + 'Error']).join(','));
check('agent.md editor offers API AI and Local AI lanes',
  /agentmd-tabs/.test(views['settings-agentmd'] || '')
  && /API AI/.test(views['settings-agentmd'] || '')
  && /Local AI/.test(views['settings-agentmd'] || '')
  && /agentmd-editor/.test(views['settings-agentmd'] || ''));
check('settings shell renders grouped nav, search and mode switch',
  /settings-group-label/.test(views['settings-models'] || '')
  && /settings-search/.test(views['settings-models'] || '')
  && /settings-mode-toggle/.test(views['settings-models'] || ''));
check('settings offers a named way back to the desk it came from',
  /settings-back/.test(views['settings-models'] || '')
  && /Back to Home/.test(views['settings-models'] || ''));
check('writing without a novel opens the shelf, not an empty board',
  /write-home/.test(views.writeHome || '')
  && /Pick up a book/.test(views.writeHome || '')
  && /New novel/.test(views.writeHome || ''));
check('agent without a session opens its own bench',
  /agent-home/.test(views.agentHome || '')
  && /The workbench/.test(views.agentHome || '') && /Recent sessions/.test(views.agentHome || ''));
check('notes page renders its planning empty state',
  /empty-panel/.test(views.notes || '') && /Plan, then write/.test(views.notes || '')
  && /No notes yet/.test(views.notes || '') && /New note/.test(views.notes || ''));
check('bible empty list offers both a first entry and an import',
  /empty-panel/.test(views.story || '') && /The first entry starts here/.test(views.story || '')
  && /New entry/.test(views.story || '') && /Import/.test(views.story || ''));
check('chapters empty editor offers the first page',
  /chapter-empty/.test(views.chapters || '') && /A blank manuscript/.test(views.chapters || '')
  && /Create the first chapter and begin/.test(views.chapters || '') && /New chapter/.test(views.chapters || ''));
check('flow without a project explains the dependency and offers a book',
  /empty-panel/.test(views.flow || '') && /The board needs a book/.test(views.flow || '')
  && /Story Flow lives inside a project/.test(views.flow || '') && /New book/.test(views.flow || ''));
check('home first run shows three setup steps before any data exists',
  /setup-checklist/.test(views.chat || '') && /Set up your studio/.test(views.chat || '')
  && /0 of 3 done/.test(views.chat || '') && (views.chat.match(/setup-step/g) || []).length >= 3);
check('notes page mounts import and both export formats',
  /notes-head-actions/.test(views.notes || '') && /Import/.test(views.notes || '')
  && /Export JSON/.test(views.notes || '') && /Export Markdown/.test(views.notes || ''));
check('project studio renders the empty shelf and the new-book dialog',
  /projects-empty/.test(views.projects || '') && /An empty shelf, for now/.test(views.projects || '')
  && /np-layout/.test(views.newProject || '') && /Start a new book/.test(views.newProject || '')
  && /Planned chapters/.test(views.newProject || '') && /book-cover/.test(views.newProject || ''));
check('story import dialog previews entries and skips an existing title',
  /import-row/.test(views.storyImport || '') && /The Salt Archive/.test(views.storyImport || '')
  && /1 entries were skipped/.test(views.storyImport || '') && /lore-notes\.md/.test(views.storyImport || ''));
check('simple mode keeps Extend out of the nav',
  !/settings-group-label[^>]*>Extend</.test(views['settings-models'] || '')
  && /Show advanced settings/.test(views['settings-models'] || ''));
check('advanced mode renders the Extend group and sampling controls',
  /settings-group-label[^>]*>Extend</.test(views['settingsA-models'] || '')
  && /set-top-p/.test(views['settingsA-behavior'] || '')
  && /set-thinking-budget/.test(views['settingsA-behavior'] || ''));
check('models section renders the capability table card',
  /set-model-table/.test(views['settings-models'] || '')
  && /set-default-model/.test(views['settings-models'] || '')
  && /set-smart-defaults/.test(views['settings-models'] || ''));
check('providers section renders the smart setup card',
  /set-smart-setup/.test(views['settings-providers'] || '')
  && /Smart setup/.test(views['settings-providers'] || ''));
check('support section publishes the feedback address and guide shortcuts',
  /set-feedback-email/.test(views['settings-support'] || '')
  && /mahakammoonlightstudio@gmail\.com/.test(views['settings-support'] || '')
  && /set-support-guide/.test(views['settings-support'] || '')
  && /Troubleshooting/.test(views['settings-support'] || ''));
check('general section owns language, layout and the studio snapshot',
  /set-language/.test(views['settings-general'] || '')
  && /set-ui-layout/.test(views['settings-general'] || '')
  && /Studio at a glance/.test(views['settings-general'] || '')
  && !/set-language/.test(views['settings-appearance'] || ''));
check('revision desk renders its empty state and appears in the sidebar',
  /revdesk-page/.test(views.revision || '') && /No book to revise yet/.test(views.revision || '')
  && /Revision Desk/.test(views.app || '') && /revdesk-empty/.test(views.revision || ''));
check('chat behavior toolbar exposes Save, Reset and Restore template',
  /behavior-toolbar/.test(views['settings-behavior'] || '')
  && /Save changes/.test(views['settings-behavior'] || '')
  && /Reset to defaults/.test(views['settings-behavior'] || '')
  && /Restore original template/.test(views['settings-behavior'] || ''));
check('chat behavior groups voice, per-desk tools, reasoning, composer and web research',
  /behavior-settings/.test(views['settings-behavior'] || '')
  && /set-chat-tool-calling/.test(views['settings-behavior'] || '')
  && /set-agent-tool-calling/.test(views['settings-behavior'] || '')
  && /set-chat-tool-categories/.test(views['settings-behavior'] || '')
  && /set-agent-tool-categories/.test(views['settings-behavior'] || '')
  && /MCP/.test(views['settings-behavior'] || '')
  && /set-send-on-enter/.test(views['settings-behavior'] || '')
  && /set-show-token-chips/.test(views['settings-behavior'] || '')
  && /set-web-research/.test(views['settings-behavior'] || ''));
check('model pickers are searchable and provider-grouped',
  /model-picker/.test(views.composerFiles || '')
  && /set-default-model/.test(views['settings-models'] || ''));
check('chat welcome renders without a provider', /Start a story/i.test(views.chat || '')
  && /Open the last chapter/i.test(views.chat || ''));
check('welcome shows exactly four quick-start cards',
  ((views.chat || '').match(/class="welcome-card[" ]/g) || []).length === 4);
check('welcome leads with Connect a model when nothing is connected',
  /welcome-card primary/.test(views.chat || '') && /No model connected yet/.test(views.chat || ''));
check('composer renders an attachment card with name and size', /file-card/.test(views.composerFiles || '')
  && /notes\.md/.test(views.composerFiles || '') && /4 B/.test(views.composerFiles || ''));
// v1.3.5: modes are a menu and start off — the composer keeps one trigger,
// not an always-on segmented control.
check('composer bar holds an off mode menu, thinking and skills',
  /mode-trigger/.test(views.composerFiles || '') && /No mode/.test(views.composerFiles || '')
  && !/agent-toggle/.test(views.composerFiles || '') && !/mode-seg/.test(views.composerFiles || '')
  && /Skills \(0\)/.test(views.composerFiles || '')
  && /think-btn/.test(views.composerFiles || ''));
check('composer tool calling is a menu and starts off',
  /tool-toggle/.test(views.composerFiles || '')
  && /Tools/.test(views.composerFiles || '')
  && !/tool-toggle on/.test(views.composerFiles || ''));
check('composer shows the AI-fallibility disclaimer',
  /composer-disclaimer/.test(views.composerFiles || '')
  && /AI can be wrong/.test(views.composerFiles || ''));
check('composer offers the Auto thinking level', /think-btn lvl-auto/.test(views.composerFiles || '') && /Auto/.test(views.composerFiles || ''));
check('composer explains a disabled send', /Type a message or attach a file first/.test(views.composerFiles || ''));
check('composer estimates draft tokens', /~\d+ tok/.test(views.composerDraft || '') && /\d+ words/.test(views.composerDraft || ''));
check('plain-text preview renders the body in a <pre>', /fp-pre/.test(views.filePreviewText || '')
  && /line two/.test(views.filePreviewText || ''));
check('markdown preview renders formatted prose', /fp-md/.test(views.filePreviewMarkdown || '')
  && /<h1>Hi<\/h1>/.test(views.filePreviewMarkdown || ''));
check('thinking control is hidden for a non-reasoning model', !/think-btn/.test(views.composerNoThink || ''));
check('unverified reasoning shows the ? marker', /think-btn/.test(views.composerUnknownThink || '')
  && /think-unknown/.test(views.composerUnknownThink || ''));
check('always mode keeps the switch for a non-reasoning model', /think-btn/.test(views.composerAlwaysThink || '')
  && /support-no/.test(views.composerAlwaysThink || ''));
check('model settings explains an unsupported model', /caps-line/.test(views.modelCapsLine || '')
  && /does not expose reasoning/.test(views.modelCapsLine || ''));
check('model card shows the four capability rows', /caps-card/.test(views.modelCapCardUnknown || '')
  && /Context/.test(views.modelCapCardUnknown || '')
  && /Max output/.test(views.modelCapCardUnknown || '')
  && /Reasoning/.test(views.modelCapCardUnknown || '')
  && /Prompt cache/.test(views.modelCapCardUnknown || ''));
// The card fills a known family INSTANTLY instead of making the user
// wait for a probe — but the number must carry the estimate marker (`≈`), while
// `~` stays reserved for measured values.
check('model card fills a known family instantly and marks it as an estimate',
  /<dd>≈200k tok/.test(views.modelCapCardUnknown || '')
  && /Verify/.test(views.modelCapCardUnknown || '')
  // the context row is an estimate, never a measurement (`~`)
  && !/<dd>~200k tok/.test(views.modelCapCardUnknown || '')
  && !/Context window unknown/.test(views.modelCapCardUnknown || ''));
check('model profile rows read a probe plus a cache observation',
  /~200k tok/.test(views.modelProfileKnown || '') && /supported/.test(views.modelProfileKnown || '')
  && /up to ~200k tok · explicit breakpoints/.test(views.modelProfileKnown || '')
  && /reused 4096 cached tokens/.test(views.modelProfileKnown || '')
  // A probe is evidence: its context row is a measurement (`~`), not `≈`.
  && /<dd>~200k tok/.test(views.modelProfileKnown || '')
  && !/<dd>≈/.test(views.modelProfileKnown || ''));

// ---------- pure helpers (bundled with esbuild so TS is testable in node) ----------
async function bundleHelper(entry, outfile) {
  await build({
    entryPoints: [path.join(PROJ, entry)],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node18',
    logLevel: 'silent'
  });
}
const storyHelperFile = path.join(outDir, 'story-data.cjs');
const positionFile = path.join(outDir, 'ui-position.cjs');
const deskFile = path.join(outDir, 'desk.cjs');
const chatFilesHelperFile = path.join(outDir, 'chat-files.cjs');
const settingsIndexFile = path.join(outDir, 'settings-index.cjs');
const modelGroupsFile = path.join(outDir, 'model-groups.cjs');
const appearanceFile = path.join(outDir, 'appearance.cjs');
let helperError = '';
try {
  await bundleHelper('src/lib/storyData.ts', storyHelperFile);
  await bundleHelper('src/lib/uiPosition.ts', positionFile);
  await bundleHelper('src/lib/desk.ts', deskFile);
  await bundleHelper('src/lib/chatFiles.ts', chatFilesHelperFile);
  await bundleHelper('src/lib/settingsIndex.ts', settingsIndexFile);
  await bundleHelper('src/lib/modelGroups.ts', modelGroupsFile);
  await bundleHelper('src/lib/appearance.ts', appearanceFile);
} catch (e) {
  helperError = String(e?.message || e);
}
check('pure helper modules bundle', !helperError, helperError);
if (!helperError) {
  const { resolveTheme } = require(appearanceFile);
  check('theme: system follows the OS preference with the Kertomus themes',
    resolveTheme('system', false) === 'parchment' && resolveTheme('system', true) === 'scriptorium');
  check('theme: an explicit choice is never overridden',
    resolveTheme('nord', false) === 'nord' && resolveTheme('sepia', true) === 'sepia');
  const { toStoryArray } = require(storyHelperFile);
  const json = (v) => JSON.stringify(v);
  check('story tags: JSON array parses', json(toStoryArray('["a","b"]')) === '["a","b"]');
  check('story tags: plain comma string parses', json(toStoryArray('fantasy, politics')) === '["fantasy","politics"]');
  check('story tags: JSON-encoded string parses (the crash row)', json(toStoryArray('"fantasy"')) === '["fantasy"]');
  check('story tags: JSON object never becomes a chip', json(toStoryArray('{"a":1}')) === '[]' && json(toStoryArray({ a: 1 })) === '[]');
  check('story tags: null/undefined/number → []', json(toStoryArray(null)) === '[]' && json(toStoryArray(undefined)) === '[]' && json(toStoryArray(7)) === '[]');

  const position = require(positionFile);
  localStorage.removeItem('openplot.position.v1');
  const fresh = position.readPosition();
  check('position: defaults to chat with no ids', fresh.route === 'chat' && fresh.activeChatId === null && fresh.activeProjectId === null, json(fresh));
  position.writePosition({ route: 'story', activeChatId: 'c1', activeProjectId: 'p1' });
  const restored = position.readPosition();
  check('position: round-trips route/chat/project', restored.route === 'story' && restored.activeChatId === 'c1' && restored.activeProjectId === 'p1', json(restored));
  localStorage.setItem('openplot.position.v1', '{not json');
  check('position: corrupt storage falls back safely', position.readPosition().route === 'chat');
  localStorage.setItem('openplot.position.v1', JSON.stringify({ route: '../evil', activeChatId: 42, activeProjectId: 'p2' }));
  const sanitized = position.readPosition();
  check('position: unknown route and non-string ids are dropped', sanitized.route === 'chat' && sanitized.activeChatId === null && sanitized.activeProjectId === 'p2', json(sanitized));
  localStorage.removeItem('openplot.position.v1');

  // Which rail a screen shows. Flow is an Agent page and shared pages keep the
  // desk they were opened from; pressing either used to swap to the Chat rail.
  const desk = require(deskFile);
  check('rail: Flow is an Agent place, not Chat', desk.deskForRoute('flow') === 'agent');
  check('rail: Story Agent is an Agent place', desk.deskForRoute('story-agent') === 'agent');
  check('rail: Chat and Writing own their own desks',
    desk.deskForRoute('chat') === 'chat' && desk.deskForRoute('write') === 'write');
  check('rail: a shared page has no desk of its own',
    desk.deskForRoute('notes') === null && desk.deskForRoute('stats') === null);
  check('rail: Notes opened from Agent keeps the Agent rail',
    desk.railDesk('notes', 'agent') === 'agent');
  check('rail: Stats opened from Writing keeps the Writing rail',
    desk.railDesk('stats', 'write') === 'write');
  check('rail: Flow keeps the Agent rail', desk.railDesk('flow', 'chat') === 'agent');
  check('rail: Home always shows Chat', desk.railDesk('home', 'agent') === 'chat');
  check('rail: Settings keeps the desk it came from',
    desk.railDesk('settings-models', 'chat', 'write') === 'write'
    && desk.railDesk('settings-models', 'agent', 'home') === 'chat');

  const chatFiles = require(chatFilesHelperFile);
  check('chat files: formatBytes covers B/KB/MB', chatFiles.formatBytes(4) === '4 B'
    && chatFiles.formatBytes(1536) === '1.5 KB' && chatFiles.formatBytes(1024 * 1024) === '1.0 MB');
  check('chat files: no attachments → no prompt block', chatFiles.buildAttachmentPrompt([]) === null);
  const small = chatFiles.buildAttachmentPrompt([{ name: 'a.txt', kind: 'file', content: 'hello' }]);
  check('chat files: small file is included verbatim', /=== FILE: a\.txt ===/.test(small) && /hello/.test(small)
    && !/truncated/.test(small));
  const long = chatFiles.buildAttachmentPrompt([{ name: 'big.txt', kind: 'file', content: 'a'.repeat(20_000) }]);
  check('chat files: a long file is truncated at 16k chars with a marker',
    /truncated: showing the first 16,000 of 20,000 characters/.test(long));
  const many = chatFiles.buildAttachmentPrompt(
    Array.from({ length: 4 }, (_, i) => ({ name: `p${i}.txt`, kind: 'file', content: 'b'.repeat(16_000) }))
  );
  check('chat files: the 48k total budget omits what does not fit',
    /omitted/.test(many) && /=== FILE: p3\.txt ===/.test(many) && many.indexOf('omitted') > many.indexOf('p2.txt'));

  // Deep links and search results scroll to a DOM id. If an entry names an id
  // that no section renders, the user lands on the right page with no target.
  const { groupModels } = require(modelGroupsFile);
  const pickerProviders = [
    { id: 'a', name: 'Alpha', baseUrl: 'https://a/v1', apiKey: '', enabled: true, models: ['nova-small', 'nova-large'] },
    { id: 'b', name: 'Beta', baseUrl: 'https://b/v1', apiKey: '', enabled: 1, models: ['orbit-mini'] },
    { id: 'c', name: 'Closed', baseUrl: 'https://c/v1', apiKey: '', enabled: false, models: ['hidden'] }
  ];
  check('model groups: one section per enabled API connection',
    groupModels(pickerProviders).map((g) => g.provider.id).join(',') === 'a,b');
  check('model groups: model search narrows inside the provider sections',
    groupModels(pickerProviders, 'nova').map((g) => `${g.provider.id}:${g.models.join('+')}`).join(',') === 'a:nova-small+nova-large');
  check('model groups: a provider search keeps its whole section',
    groupModels(pickerProviders, 'beta')[0]?.models.join(',') === 'orbit-mini');
  check('model groups: an empty search never leaks a disabled key',
    !groupModels(pickerProviders).some((g) => g.provider.id === 'c'));

  const settingsIndex = require(settingsIndexFile);
  const missingIds = settingsIndex.SETTINGS_INDEX.filter(
    (entry) => !new RegExp('id="' + entry.id + '"').test(views['settingsA-' + entry.section] || '')
  );
  check('every settings index entry resolves to a rendered control',
    missingIds.length === 0, missingIds.map((e) => e.id).join(','));

  // Highlight cache budget (Task 11): 400 distinct code blocks must not be kept
  // — the cache is bounded by entry count and by bytes.
  const cache = JSON.parse(views.__cache || '{"entries":0,"bytes":0}');
  check('highlight cache: stays under its entry cap', cache.entries <= 300, String(cache.entries));
  check('highlight cache: stays under its byte budget', cache.bytes <= 4 * 1024 * 1024 + 64 * 1024,
    String(cache.bytes));
}

fs.rmSync(outDir, { recursive: true, force: true });

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${failed === 0 ? `ALL UI RENDER TESTS PASSED (${results.length})` : `${failed} CHECK(S) FAILED`}`);
process.exit(failed === 0 ? 0 : 1);
