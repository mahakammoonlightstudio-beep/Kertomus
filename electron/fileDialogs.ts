import * as fs from 'fs';
import * as path from 'path';

/**
 * Native save/open dialogs with a test seam (v1.3.5).
 *
 * The renderer cannot drive an OS dialog over CDP, so the export/import paths
 * used to be the one part of Notes that only a human could test. These helpers
 * take the dialog object as a dependency (the real Electron `dialog` in the
 * app, a stub in tests) and support a deliberately narrow override:
 *
 *   INKWELL_DEV=1 + INKWELL_E2E_DIALOG_DIR=<dir>
 *
 * In that mode — dev builds only — a save is written as `<dir>/<safe name>`
 * and an open returns the regular files inside `<dir>`, with no OS dialog.
 * The directory is the boundary: `safeExportName` strips separators, so a name
 * can never escape it. Production (`inkwell .`) never sets INKWELL_DEV.
 */

export type ExportKind = 'txt' | 'md' | 'json';

export interface SaveDialogLike {
  showSaveDialog(win: any, opts: any): Promise<{ canceled: boolean; filePath?: string }>;
}

export interface OpenDialogLike {
  showOpenDialog(win: any, opts: any): Promise<{ canceled: boolean; filePaths: string[] }>;
}

export interface SavedFile {
  ok: boolean;
  data?: string;
  error?: string;
}

const EXT: Record<ExportKind, string> = { txt: 'txt', md: 'md', json: 'json' };

/** Filesystem-safe default name, with the extension the chosen format needs. */
export function safeExportName(defaultName: string, kind: ExportKind): string {
  const ext = EXT[kind] || 'txt';
  const fallback = `kertomus-export.${ext}`;
  const safe = String(defaultName || fallback)
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim() || fallback;
  return /\.[a-z0-9]{1,8}$/i.test(safe) ? safe : `${safe}.${ext}`;
}

/** The confined test directory, or null when the seam is not active. */
export function dialogTestDir(): string | null {
  if (process.env.INKWELL_DEV !== '1') return null;
  const raw = process.env.INKWELL_E2E_DIALOG_DIR;
  if (!raw) return null;
  try {
    const dir = path.resolve(raw);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  } catch {
    return null;
  }
}

/**
 * Save text through a native save dialog (or the test directory). Cancelling
 * is a normal outcome, not an error the UI should shout about.
 */
export async function saveTextWithDialog(
  dialog: SaveDialogLike,
  win: any,
  defaultName: string,
  content: string,
  kind: ExportKind
): Promise<SavedFile> {
  const safeName = safeExportName(defaultName, kind);
  const testDir = dialogTestDir();
  if (!testDir && !win) return { ok: false, error: 'no window' };
  try {
    let filePath = '';
    if (testDir) {
      filePath = path.join(testDir, safeName);
      // Defence in depth: a separator can never survive safeExportName.
      if (path.dirname(path.resolve(filePath)) !== path.resolve(testDir)) {
        return { ok: false, error: 'invalid file name' };
      }
    } else {
      const ext = EXT[kind] || 'txt';
      const res = await dialog.showSaveDialog(win, {
        title: `Export as ${ext.toUpperCase()}`,
        defaultPath: safeName,
        filters: [{ name: ext.toUpperCase(), extensions: [ext] }]
      });
      if (res.canceled || !res.filePath) return { ok: false, error: 'cancelled' };
      filePath = res.filePath;
    }
    fs.writeFileSync(filePath, content, 'utf8');
    return { ok: true, data: filePath };
  } catch (err: any) {
    return { ok: false, error: err?.message || String(err) };
  }
}

/**
 * Pick readable text files. In the test seam the directory itself answers, so
 * a GUI test can click Import and get real files without an OS dialog.
 */
export async function pickFilesWithDialog(
  dialog: OpenDialogLike,
  win: any,
  opts: { title?: string; extensions?: string[] } = {}
): Promise<string[]> {
  const testDir = dialogTestDir();
  if (testDir) {
    try {
      return fs.readdirSync(testDir)
        .filter((name) => !name.startsWith('.'))
        .map((name) => path.join(testDir, name))
        .filter((file) => {
          try { return fs.statSync(file).isFile(); } catch { return false; }
        })
        .sort();
    } catch {
      return [];
    }
  }
  if (!win) return [];
  try {
    const extensions = opts.extensions && opts.extensions.length
      ? opts.extensions
      : ['txt', 'md', 'markdown', 'json', 'csv', 'log', 'fountain'];
    const res = await dialog.showOpenDialog(win, {
      title: opts.title || 'Attach files',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Documents', extensions },
        { name: 'All files', extensions: ['*'] }
      ]
    });
    return res.canceled ? [] : res.filePaths;
  } catch {
    return [];
  }
}
