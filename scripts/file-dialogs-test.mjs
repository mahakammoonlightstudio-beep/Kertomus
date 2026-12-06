/**
 * Native save/open dialog helpers (v1.3.5).
 *
 * The Notes export/import path is the one place a user picks a real file, and
 * an OS dialog cannot be clicked from a test. These tests inject a stub dialog
 * to cover save, cancel, path sanitising and open; the dev-only E2E seam is
 * exercised separately and must stay confined to its directory.
 *
 * Run: node scripts/file-dialogs-test.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  safeExportName, dialogTestDir, saveTextWithDialog, pickFilesWithDialog
} = require('../dist-electron/fileDialogs.js');

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kertomus-dialogs-'));
const savedTo = path.join(tmp, 'chosen.md');
const opened = [path.join(tmp, 'a.md'), path.join(tmp, 'b.json')];
const calls = [];

function makeDialog({ canceled = false, filePath = savedTo, filePaths = opened } = {}) {
  return {
    async showSaveDialog(_win, opts) {
      calls.push({ type: 'save', opts });
      return { canceled, filePath };
    },
    async showOpenDialog(_win, opts) {
      calls.push({ type: 'open', opts });
      return { canceled, filePaths };
    }
  };
}

// ------------------------------------------------------------ name hygiene ---
check('name: separators and hostile characters become underscores',
  safeExportName('../../evil:name?', 'md') === '.._.._evil_name_.md',
  safeExportName('../../evil:name?', 'md'));
check('name: a missing extension gets the format\'s extension',
  safeExportName('kertomus-notes', 'json') === 'kertomus-notes.json'
  && safeExportName('Skills export', 'md') === 'Skills export.md');
check('name: an existing extension is preserved',
  safeExportName('notes.markdown', 'md') === 'notes.markdown' && safeExportName('export.txt', 'txt') === 'export.txt');
check('name: an empty name falls back to a readable default',
  safeExportName('   ', 'json') === 'kertomus-export.json');

// --------------------------------------------------------------- save path ---
delete process.env.INKWELL_E2E_DIALOG_DIR;
delete process.env.INKWELL_DEV;
const dialog = makeDialog();
const saved = await saveTextWithDialog(dialog, {}, 'Harbor: notes', 'Plan body', 'md');
check('save: writes the content to the chosen path',
  saved.ok && saved.data === savedTo && fs.readFileSync(savedTo, 'utf8') === 'Plan body');
check('save: the dialog receives the sanitised name and the right filter',
  calls[0].opts.defaultPath === 'Harbor_ notes.md'
  && calls[0].opts.filters[0].extensions[0] === 'md', JSON.stringify(calls[0]?.opts));
check('save: JSON export uses the JSON filter',
  (await saveTextWithDialog(dialog, {}, 'export.json', '{}', 'json')).ok
  && calls[1].opts.filters[0].extensions[0] === 'json');
check('save: with no window and no seam the call fails cleanly',
  (await saveTextWithDialog(dialog, null, 'x.md', 'y', 'md')).error === 'no window');

const cancelled = await saveTextWithDialog(makeDialog({ canceled: true }), {}, 'cancel.md', 'nope', 'md');
check('save: cancel is reported, not thrown', cancelled.ok === false && cancelled.error === 'cancelled');
check('save: cancel writes no file', !fs.existsSync(path.join(tmp, 'cancel.md')));

const badPathDialog = {
  async showSaveDialog() { return { canceled: false, filePath: tmp }; } // a directory
};
const failed = await saveTextWithDialog(badPathDialog, {}, 'x.md', 'y', 'md');
check('save: a write failure returns a readable error', failed.ok === false && !!failed.error);

// --------------------------------------------------------------- open path ---
calls.length = 0;
const picked = await pickFilesWithDialog(dialog, {});
check('open: returns the dialog\'s paths', picked.length === 2 && picked[0] === opened[0]);
check('open: the dialog carries the document filters',
  calls[0]?.opts.properties.includes('multiSelections')
  && calls[0]?.opts.filters[0].extensions.includes('md'), JSON.stringify(calls[0]?.opts));
check('open: cancel returns an empty list',
  (await pickFilesWithDialog(makeDialog({ canceled: true }), {})).length === 0);
check('open: with no window and no seam it returns []',
  (await pickFilesWithDialog(dialog, null)).length === 0);

// --------------------------------------------------------- dev E2E seam ------
const seamDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kertomus-seam-'));
process.env.INKWELL_DEV = '1';
process.env.INKWELL_E2E_DIALOG_DIR = seamDir;
check('seam: resolves the configured directory', dialogTestDir() === path.resolve(seamDir));

const neverDialog = {
  async showSaveDialog() { throw new Error('the OS dialog must not open in the seam'); },
  async showOpenDialog() { throw new Error('the OS dialog must not open in the seam'); }
};
const seamSaved = await saveTextWithDialog(neverDialog, null, 'kertomus-notes.json', '{"notes":[]}', 'json');
const seamPath = path.join(seamDir, 'kertomus-notes.json');
check('seam: save writes into the directory without a dialog',
  seamSaved.ok && seamSaved.data === seamPath && fs.readFileSync(seamPath, 'utf8') === '{"notes":[]}');

const escape = await saveTextWithDialog(neverDialog, null, '../../escape.json', '{}', 'json');
check('seam: a traversal name cannot leave the directory',
  escape.ok && path.dirname(escape.data) === path.resolve(seamDir) && !fs.existsSync(path.join(path.dirname(seamDir), 'escape.json')),
  String(escape.data));

fs.unlinkSync(escape.data);
fs.writeFileSync(path.join(seamDir, 'imported.md'), '# Note\n\nBody');
const seamPicked = await pickFilesWithDialog(neverDialog, null);
check('seam: open lists the real files, sorted and without dialogs',
  seamPicked.length === 2 && seamPicked[0].endsWith('imported.md')
  && seamPicked[1].endsWith('kertomus-notes.json'), seamPicked.join('|'));

// A dev flag alone is not enough: without the directory the real dialog runs.
delete process.env.INKWELL_E2E_DIALOG_DIR;
calls.length = 0;
await saveTextWithDialog(dialog, {}, 'real.md', 'x', 'md');
check('seam: INKWELL_DEV without a directory uses the real dialog', calls.length === 1 && dialogTestDir() === null);

// Production never honours the seam, even if the env var leaks in.
process.env.INKWELL_DEV = '0';
process.env.INKWELL_E2E_DIALOG_DIR = seamDir;
calls.length = 0;
await saveTextWithDialog(dialog, {}, 'prod.md', 'x', 'md');
check('seam: production ignores the test directory', calls.length === 1 && dialogTestDir() === null);

delete process.env.INKWELL_DEV;
delete process.env.INKWELL_E2E_DIALOG_DIR;
fs.rmSync(tmp, { recursive: true, force: true });
fs.rmSync(seamDir, { recursive: true, force: true });

const failedCount = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failedCount}/${results.length} dialog tests passed`);
process.exit(failedCount ? 1 : 0);
