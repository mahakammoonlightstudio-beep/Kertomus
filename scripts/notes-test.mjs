/**
 * Planning-notes link + portability tests (v1.3.5).
 *
 * Covers the two halves of the release feature that the UI depends on:
 *   - chat linkage: a note keeps its chat, `listNotes({chatId})` scopes to it,
 *     and deleting the chat detaches (never deletes) the plan;
 *   - export/import: the JSON bundle round-trips, foreign shapes are rejected
 *     without throwing, duplicates are skipped, caps hold, and Markdown export
 *     is readable.
 *
 * Run: node scripts/notes-test.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadTs } from './lib/load-ts.mjs';

const require = createRequire(import.meta.url);
const {
  buildNotesBundle, parseNotesImport, parseNotesMarkdown, parseNotesFile,
  notesToMarkdown, noteKey, NOTES_BUNDLE_VERSION, NOTES_IMPORT_MAX
} = await loadTs('src/lib/notesBundle.ts');

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
};

const note = (over = {}) => ({
  id: 'n1', project_id: null, chat_id: null, kind: 'plan', title: 'Plan',
  content: 'Body of the plan', source: 'chat', included: 1, ...over
});
const labels = {
  project: (id) => (id === 'p1' ? 'Harbor Lights' : null),
  chat: (id) => (id === 'c1' ? 'Night chat' : null)
};

// ----------------------------------------------------------------- export ---
const bundle = JSON.parse(buildNotesBundle([
  note({ title: 'Harbor plan', content: 'Reveal the ledger', project_id: 'p1', chat_id: 'c1' }),
  note({ id: 'n2', kind: 'brainstorm', title: 'Options', content: 'A or B', included: 0 })
], labels));
check('export: carries app/type/version metadata',
  bundle.app === 'kertomus' && bundle.type === 'notes' && bundle.version === NOTES_BUNDLE_VERSION);
check('export: keeps kind, title, content and the prompt flag',
  bundle.notes.length === 2
  && bundle.notes[0].kind === 'plan' && bundle.notes[0].title === 'Harbor plan'
  && bundle.notes[0].included === true
  && bundle.notes[1].kind === 'brainstorm' && bundle.notes[1].included === false);
check('export: names the linked project and chat, never raw ids',
  bundle.notes[0].project === 'Harbor Lights' && bundle.notes[0].chat === 'Night chat'
  && bundle.notes[1].project === null && bundle.notes[1].chat === null);
check('export: empty notes are left out',
  JSON.parse(buildNotesBundle([note({ content: '   ' }), note({ id: 'ok' })])).notes.length === 1);
check('export: an empty library still produces a valid bundle',
  JSON.parse(buildNotesBundle([])).notes.length === 0);

// ----------------------------------------------------------------- import ---
const round = parseNotesImport(buildNotesBundle([note({ title: 'Harbor plan' })]), []);
check('import: round-trips an exported bundle',
  round.accepted.length === 1 && round.accepted[0].title === 'Harbor plan'
  && round.accepted[0].content === 'Body of the plan' && round.accepted[0].included === true
  && !round.error);

const bare = parseNotesImport(JSON.stringify([{ kind: 'brainstorm', title: 'Bare', content: 'x' }]), []);
check('import: a bare array is accepted', bare.accepted.length === 1 && bare.accepted[0].kind === 'brainstorm');

const broken = parseNotesImport('{nope', []);
check('import: invalid JSON is reported, not thrown',
  !!broken.error && broken.accepted.length === 0);
check('import: a non-list payload is rejected',
  !!parseNotesImport('{"hello":"world"}', []).error);

const mixed = parseNotesImport(JSON.stringify([
  { kind: 'world', title: 'Wrong kind', content: 'x' },
  { kind: 'plan', title: 'No body', content: '   ' },
  null,
  'nope',
  { kind: 'plan', title: 'Good', content: ' usable ' }
]), []);
check('import: invalid rows are counted and the good row survives',
  mixed.accepted.length === 1 && mixed.accepted[0].title === 'Good'
  && mixed.accepted[0].content === 'usable' && mixed.invalid === 4, JSON.stringify(mixed));

const dupe = parseNotesImport(JSON.stringify([
  { kind: 'plan', title: 'Harbor plan', content: 'Body of the plan' },
  { kind: 'plan', title: 'HARBOR PLAN', content: 'Body of the plan' },
  { kind: 'plan', title: 'Harbor plan', content: 'Different body' }
]), [note({ title: 'Harbor plan' })]);
check('import: duplicates against the library and within the file are skipped',
  dupe.accepted.length === 1 && dupe.duplicates === 2, JSON.stringify(dupe));

const longTitle = 'T'.repeat(300);
const capped = parseNotesImport(JSON.stringify([{ kind: 'plan', title: longTitle, content: 'x' }]), []);
check('import: the title is capped at the DB limit',
  capped.accepted[0].title.length === 200, String(capped.accepted[0].title.length));

const flood = parseNotesImport(JSON.stringify(Array.from({ length: NOTES_IMPORT_MAX + 40 }, (_, i) => ({
  kind: 'plan', title: `Row ${i}`, content: `Body ${i}`
}))), []);
check('import: one file cannot add more than the cap',
  flood.accepted.length === NOTES_IMPORT_MAX, String(flood.accepted.length));

check('noteKey: kind, title and body form the identity',
  noteKey({ kind: 'plan', title: ' A ', content: ' b ' }) === noteKey({ kind: 'plan', title: 'a', content: 'b' })
  && noteKey({ kind: 'plan', title: 'A', content: 'b' }) !== noteKey({ kind: 'brainstorm', title: 'A', content: 'b' }));

// --------------------------------------------------------------- markdown ---
const md = notesToMarkdown([
  note({ title: 'Harbor plan', content: 'Reveal the ledger', project_id: 'p1', chat_id: 'c1' }),
  note({ id: 'n2', kind: 'brainstorm', title: 'Options', content: 'A or B', included: 0 })
], labels);
check('markdown: one readable section per note',
  /^# Planning notes/m.test(md) && /## Plan · Harbor plan/.test(md)
  && /## Brainstorm · Options/.test(md) && /Reveal the ledger/.test(md) && /A or B/.test(md));
check('markdown: names the project, chat, prompt flag and source',
  /Project: Harbor Lights/.test(md) && /Chat: Night chat/.test(md)
  && /In prompt/.test(md) && /Not in prompt/.test(md) && /From Chat/.test(md));
check('markdown: an empty selection still explains itself',
  /^# Planning notes/.test(notesToMarkdown([])) && !/## /.test(notesToMarkdown([])));

// --------------------------------------------------------- markdown import ---
const mdRound = parseNotesMarkdown(notesToMarkdown([
  note({ title: 'Harbor plan', content: 'Reveal the ledger', project_id: 'p1', chat_id: 'c1' }),
  note({ id: 'n2', kind: 'brainstorm', title: 'Options', content: 'A or B', included: 0 })
], labels), []);
check('markdown import: round-trips both notes and their kinds',
  mdRound.accepted.length === 2
  && mdRound.accepted[0].kind === 'plan' && mdRound.accepted[0].title === 'Harbor plan'
  && mdRound.accepted[1].kind === 'brainstorm' && mdRound.accepted[1].title === 'Options',
  JSON.stringify(mdRound.accepted.map((n) => n.kind + ':' + n.title)));
check('markdown import: content loses the meta line and the separator',
  mdRound.accepted[0].content === 'Reveal the ledger'
  && mdRound.accepted[1].content === 'A or B');
check('markdown import: the prompt flag survives',
  mdRound.accepted[0].included === true && mdRound.accepted[1].included === false);

const plainMd = parseNotesMarkdown('# My next plan\n\nStep one.\nStep two.\n', []);
check('markdown import: a plain document becomes one note titled by its H1',
  plainMd.accepted.length === 1 && plainMd.accepted[0].kind === 'plan'
  && plainMd.accepted[0].title === 'My next plan'
  && /Step one/.test(plainMd.accepted[0].content));

const fallbackMd = parseNotesMarkdown('Just a body without a heading.\n', [], 'From file name');
check('markdown import: a fallback title is used when there is no H1',
  fallbackMd.accepted[0]?.title === 'From file name');

check('markdown import: an empty file is reported, not accepted',
  !!parseNotesMarkdown('   \n', []).error && parseNotesMarkdown('   \n', []).accepted.length === 0);

const mdDupe = parseNotesMarkdown(notesToMarkdown([note({ title: 'Harbor plan' })]), [note({ title: 'Harbor plan' })]);
check('markdown import: a note already in the library is skipped',
  mdDupe.accepted.length === 0 && mdDupe.duplicates === 1);

const sniffed = parseNotesFile('no-extension', '{"notes":[{"kind":"plan","title":"JSON","content":"body"}]}', []);
check('file import: JSON content is sniffed when the name has no type',
  sniffed.accepted.length === 1 && sniffed.accepted[0].title === 'JSON');
const mdByName = parseNotesFile('plan.md', '# A plan\n\nBody', []);
check('file import: .md always uses the Markdown parser',
  mdByName.accepted.length === 1 && mdByName.accepted[0].title === 'A plan');

// ------------------------------------------------------------- chat links ---
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kertomus-notes-'));
const { initDb, closeDb, handleDb } = require('../dist-electron/db.js');
await initDb(tmp, 'notes-test.db');
const db = (op, payload) => handleDb(op, payload);

const project = db('createProject', { name: 'Harbor Lights' });
const chat = db('createChat', { title: 'Night chat', project_id: project.id, workspace: 'chat' });
const linked = db('createNote', {
  projectId: project.id, chatId: chat.id, kind: 'brainstorm',
  title: 'Night options', content: 'A or B', included: false
});
db('createNote', { kind: 'plan', title: 'Global plan', content: 'Everything else' });

const scoped = db('listNotes', { chatId: chat.id });
check('db: listNotes({chatId}) returns only that chat\'s notes',
  scoped.length === 1 && scoped[0].id === linked.id && scoped[0].chat_id === chat.id);
check('db: the linked note keeps its kind, body and prompt flag',
  scoped[0].kind === 'brainstorm' && scoped[0].content === 'A or B' && Number(scoped[0].included) === 0);
check('db: all notes remain listed without the chat filter',
  db('listNotes', {}).length === 2);

const exported = buildNotesBundle(scoped, labels);
// A bundle is normally opened in ANOTHER library: parse against nothing first.
const reimport = parseNotesImport(exported, []);
check('db: an exported chat note round-trips through the importer',
  reimport.accepted.length === 1 && reimport.accepted[0].title === 'Night options'
  && reimport.duplicates === 0);
for (const row of reimport.accepted) {
  db('createNote', { projectId: project.id, ...row });
}
const afterImport = db('listNotes', {});
check('db: the imported note is stored as a manual note with its flag',
  afterImport.length === 3
  && afterImport.some((n) => n.title === 'Night options' && n.source === 'manual' && Number(n.included) === 0));
check('db: importing the same bundle again adds nothing',
  parseNotesImport(exported, afterImport).accepted.length === 0);

db('deleteChat', { id: chat.id });
const detached = db('listNotes', {}).find((n) => n.id === linked.id);
check('db: deleting a chat detaches its note instead of deleting the plan',
  !!detached && detached.chat_id === null && db('listNotes', { chatId: chat.id }).length === 0);

closeDb();
fs.rmSync(tmp, { recursive: true, force: true });

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} notes tests passed`);
process.exit(failed ? 1 : 0);
