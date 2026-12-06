import { useMemo, useState } from 'react';
import { Modal } from './Ui';
import { Icon } from './Icons';
import { useT } from '../i18nReact';
import type { StoryKind } from '../types';
import {
  STORY_KINDS,
  parseStoryFiles,
  type ParsedEntry,
  type SourceFile
} from '../lib/storyImport';

/**
 * Import preview shared by the Story Bible page and the Writing rail.
 *
 * Parsing, duplicate detection and the kind choice are identical in both
 * places, so they live here rather than in two dialogs that can drift. The
 * caller owns the database write; this component only decides what would be
 * imported and closes when the caller reports success.
 */
export function StoryImportModal({
  files,
  existingTitles,
  defaultKind,
  onClose,
  onImport
}: {
  files: SourceFile[];
  existingTitles: string[];
  defaultKind: StoryKind;
  onClose: () => void;
  onImport: (entries: ParsedEntry[]) => Promise<boolean>;
}) {
  const t = useT();
  const [kind, setKind] = useState<StoryKind>(defaultKind);
  const [busy, setBusy] = useState(false);

  const preview = useMemo(() => parseStoryFiles(files, kind), [files, kind]);
  const existing = useMemo(
    () => new Set(existingTitles.map((title) => title.trim().toLowerCase())),
    [existingTitles]
  );
  const fresh = preview.entries.filter((entry) => !existing.has(entry.title.trim().toLowerCase()));
  const skipped = preview.entries.length - fresh.length;

  async function run() {
    if (!fresh.length || busy) return;
    setBusy(true);
    try {
      if (await onImport(fresh)) onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={t('story.importTitle')}
      onClose={() => { if (!busy) onClose(); }}
      width={720}
      footer={(
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button onClick={onClose} disabled={busy}>{t('confirm.cancel')}</button>
          <button className="primary" onClick={() => { void run(); }} disabled={busy || !fresh.length}>
            <Icon name="download" size={14} /> {busy ? t('story.importing') : t('story.importRun').replace('{n}', String(fresh.length))}
          </button>
        </div>
      )}
    >
      <div className="hint" style={{ marginBottom: 10 }}>{t('story.importHint')}</div>
      <div className="import-files">
        {files.map((f) => <span key={f.name} className="tag-chip"><Icon name="file" size={12} /> {f.name}</span>)}
      </div>
      <div className="field" style={{ marginTop: 12 }}>
        <label>{t('story.importAs')}</label>
        <select value={kind} onChange={(e) => setKind(e.target.value as StoryKind)}>
          {STORY_KINDS.map((k) => <option key={k} value={k}>{t('story.' + k)}</option>)}
        </select>
        <div className="hint">{t('story.importAsHint')}</div>
      </div>
      {preview.warnings.length > 0 && (
        <div className="import-warnings">
          {preview.warnings.slice(0, 6).map((w, i) => <div key={i}>⚠ {w}</div>)}
        </div>
      )}
      {skipped > 0 && <div className="hint" style={{ marginBottom: 8 }}>{t('story.importSkip').replace('{n}', String(skipped))}</div>}
      <div className="import-list">
        {fresh.map((entry, i) => (
          <div key={`${entry.title}-${i}`} className="import-row">
            <span className="kind-badge">{t('story.' + entry.kind)}</span>
            <span className="t">{entry.title}</span>
            <span className="d">{entry.content.replace(/\s+/g, ' ').slice(0, 100)}</span>
          </div>
        ))}
        {fresh.length === 0 && <div className="empty-state" style={{ padding: 18 }}>{t('story.importNone')}</div>}
      </div>
    </Modal>
  );
}
