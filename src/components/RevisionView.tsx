import { useEffect, useMemo, useState } from 'react';
import { dbCall, openPromptInAgent, useData, useSettings, useUi } from '../store';
import { useT } from '../i18nReact';
import { Icon, type IconName } from './Icons';
import { exportProjectAs } from '../exportProject';
import {
  auditRevision, buildRevisionPassPrompt,
  type RevisionIssue, type RevisionPassKind, type RevisionSeverity
} from '../lib/revision';

const wordCount = (text: string) => (text.trim().match(/\S+/g) || []).length;

const PASSES: Array<{ id: RevisionPassKind; icon: IconName; labelKey: string; descKey: string }> = [
  { id: 'line', icon: 'pencil', labelKey: 'revdesk.passLine', descKey: 'revdesk.passLineDesc' },
  { id: 'continuity', icon: 'book', labelKey: 'revdesk.passContinuity', descKey: 'revdesk.passContinuityDesc' },
  { id: 'pacing', icon: 'clock', labelKey: 'revdesk.passPacing', descKey: 'revdesk.passPacingDesc' },
  { id: 'dialogue', icon: 'chat', labelKey: 'revdesk.passDialogue', descKey: 'revdesk.passDialogueDesc' }
];

const SEVERITIES: Array<{ id: 'all' | RevisionSeverity; labelKey: string }> = [
  { id: 'all', labelKey: 'revdesk.filterAll' },
  { id: 'error', labelKey: 'revdesk.filterErrors' },
  { id: 'warning', labelKey: 'revdesk.filterWarnings' },
  { id: 'info', labelKey: 'revdesk.filterInfo' }
];

const STORY_KINDS = new Set(['world', 'location', 'character', 'item', 'lore']);

const severityLabelKey = (severity: RevisionSeverity): string => (
  severity === 'error'
    ? 'revdesk.severityError'
    : severity === 'warning'
      ? 'revdesk.severityWarning'
      : 'revdesk.severityInfo'
);

/**
 * Revision Desk (v1.3.7): combine the offline continuity audit with guided
 * Agent revision passes and the Submission Kit (synopsis, query letter, DOCX).
 * Everything reads from the active project; nothing is generated until a pass
 * button hands a prompt to the Agent desk.
 */
export function RevisionDeskView() {
  const t = useT();
  const ui = useUi();
  const { projects, activeProjectId, story, chapters } = useData();
  const agentToolsEnabled = useSettings((s) => s.agentToolsEnabled);
  const setActiveProject = useData((s) => s.setActiveProject);
  const project = projects.find((p) => p.id === activeProjectId) || null;

  const [filter, setFilter] = useState<'all' | RevisionSeverity>('all');
  const [chapterId, setChapterId] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [queryLetter, setQueryLetter] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);

  const projectChapters = useMemo(
    () => chapters.filter((c) => c.project_id === project?.id).sort((a, b) => a.position - b.position),
    [chapters, project?.id]
  );
  const projectStory = useMemo(
    () => story.filter((e) => e.project_id === project?.id),
    [story, project?.id]
  );

  useEffect(() => {
    if (!project) {
      setSynopsis('');
      setQueryLetter('');
      setDirty(false);
      return;
    }
    setSynopsis(project.synopsis || '');
    setQueryLetter(project.query_letter || '');
    setDirty(false);
  }, [project?.id]);

  useEffect(() => {
    if (!projectChapters.length) {
      setChapterId('');
      return;
    }
    if (!projectChapters.some((c) => c.id === chapterId)) setChapterId(projectChapters[0].id);
  }, [projectChapters, chapterId]);

  const report = useMemo(() => auditRevision({
    chapters: projectChapters.map((c) => ({ id: c.id, title: c.title, content: c.content, status: c.status, position: c.position })),
    entries: projectStory.map((e) => ({ id: e.id, title: e.title, kind: e.kind, links: e.links }))
  }), [projectChapters, projectStory]);

  const selectedChapter = projectChapters.find((c) => c.id === chapterId) || null;
  const errors = report.issues.filter((i) => i.severity === 'error').length;
  const warnings = report.issues.filter((i) => i.severity === 'warning').length;
  const shownIssues: RevisionIssue[] = filter === 'all'
    ? report.issues
    : report.issues.filter((i) => i.severity === filter);

  async function saveSubmission(silent = false): Promise<void> {
    if (!project || saving) return;
    setSaving(true);
    try {
      await dbCall('updateProject', { id: project.id, synopsis, query_letter: queryLetter });
      await useData.getState().reloadProjects();
      setDirty(false);
      if (!silent) ui.toast(t('revdesk.saved'), 'ok');
    } catch {
      if (!silent) ui.toast(t('revdesk.saveFailed'), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function exportDocx(): Promise<void> {
    if (!project || exporting) return;
    if (dirty) await saveSubmission(true);
    setExporting(true);
    try {
      const state = useData.getState();
      const r = await exportProjectAs('docx', project, state.story, state.chapters, state.flowBeats);
      if (r.ok) {
        ui.toast(
          t('revdesk.exported').replace('{c}', String(r.chapters)).replace('{w}', r.words.toLocaleString()),
          'ok'
        );
      } else if (!r.cancelled) {
        ui.toast(t('revdesk.exportFailed'), 'error');
      }
    } finally {
      setExporting(false);
    }
  }

  async function runPass(pass: RevisionPassKind): Promise<void> {
    if (!project || !selectedChapter) return;
    // The pass asks Agent to read the chapter and Story Bible; make sure the
    // Agent desk's tools are on before handing over the prompt.
    if (!useSettings.getState().agentToolsEnabled) {
      useSettings.getState().set('agentToolsEnabled', true);
    }
    const categories = useSettings.getState().agentToolCategories;
    const nextCategories = [...categories];
    if (!nextCategories.includes('story')) nextCategories.push('story');
    if (!nextCategories.includes('chapters')) nextCategories.push('chapters');
    if (nextCategories.length !== categories.length) {
      useSettings.getState().set('agentToolCategories', nextCategories);
    }
    const prompt = buildRevisionPassPrompt({
      projectId: project.id,
      projectName: project.name,
      chapterId: selectedChapter.id,
      chapterTitle: selectedChapter.title,
      pass
    });
    const ok = await openPromptInAgent(prompt);
    ui.toast(ok ? t('revdesk.passSent') : t('revdesk.passFailed'), ok ? 'ok' : 'error');
  }

  function openIssue(issue: RevisionIssue): void {
    if (issue.action === 'chapter' && issue.chapterId && project) {
      useData.getState().openWritingChapter(project.id, issue.chapterId);
      useData.getState().navigate('write');
    } else {
      useData.getState().navigate('story');
    }
  }

  const masthead = (
    <header className="revdesk-masthead">
      <div className="revdesk-masthead-copy">
        <h1><Icon name="pencil" size={22} /> {t('revdesk.title')}</h1>
        <p>{t('revdesk.sub')}</p>
      </div>
      {project && (
        <label className="revdesk-project-pick">
          <span>{t('revdesk.project')}</span>
          <select value={project.id} onChange={(e) => setActiveProject(e.target.value || null)}>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      )}
    </header>
  );

  if (!projects.length) {
    return (
      <div className="page revdesk-page">
        {masthead}
        <section className="card revdesk-empty">
          <span className="revdesk-empty-icon"><Icon name="book" size={26} /></span>
          <h2>{t('revdesk.noProjectsTitle')}</h2>
          <p>{t('revdesk.noProjectsSub')}</p>
          <button className="primary" onClick={() => useData.getState().navigate('projects')}>
            <Icon name="folder" size={14} /> {t('revdesk.goProjects')}
          </button>
        </section>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="page revdesk-page">
        {masthead}
        <section className="card revdesk-empty">
          <span className="revdesk-empty-icon"><Icon name="book" size={26} /></span>
          <h2>{t('revdesk.chooseTitle')}</h2>
          <p>{t('revdesk.chooseSub')}</p>
          <div className="revdesk-chooser">
            {projects.map((p) => (
              <button key={p.id} className="revdesk-choose-row" onClick={() => setActiveProject(p.id)}>
                <Icon name="book" size={14} /> <span>{p.name}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  }

  const synopsisWords = wordCount(synopsis);
  const queryWords = wordCount(queryLetter);
  const openFindings = errors + warnings;

  return (
    <div className="page revdesk-page">
      {masthead}

      <section className="revdesk-snapshot" aria-label={t('revdesk.auditTitle')}>
        <div className="revdesk-figure">
          <span className="revdesk-figure-label">{t('revdesk.metricChapters')}</span>
          <strong>{report.chapters}</strong>
          <small>{t('revdesk.metricWords').replace('{n}', report.words.toLocaleString())}</small>
        </div>
        <div className="revdesk-figure">
          <span className="revdesk-figure-label">{t('revdesk.metricEntries')}</span>
          <strong>{report.entries}</strong>
          <small>{t('revdesk.metricUnusedCount').replace('{n}', String(report.unusedEntries))}</small>
        </div>
        <div className={`revdesk-figure ${report.unresolvedLinks ? 'has-error' : ''}`}>
          <span className="revdesk-figure-label">{t('revdesk.metricLinks')}</span>
          <strong>{report.unresolvedLinks}</strong>
          <small>{t('revdesk.metricLinksHint')}</small>
        </div>
        <div className={`revdesk-figure ${errors ? 'has-error' : openFindings ? 'has-warn' : ''}`}>
          <span className="revdesk-figure-label">{t('revdesk.metricOpen')}</span>
          <strong>{openFindings}</strong>
          <small>{t('revdesk.metricOpenHint')}</small>
        </div>
      </section>

      <div className="revdesk-grid">
        <section className="card revdesk-panel revdesk-audit">
          <div className="revdesk-panel-head">
            <div className="revdesk-head-copy">
              <h2><Icon name="search" size={16} /> {t('revdesk.auditTitle')}</h2>
              <p>{t('revdesk.auditHint')}</p>
            </div>
            <div className="revdesk-filters" role="group" aria-label={t('revdesk.auditFilter')}>
              {SEVERITIES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`revdesk-filter ${filter === s.id ? 'active' : ''}`}
                  aria-pressed={filter === s.id}
                  onClick={() => setFilter(s.id)}
                >
                  {t(s.labelKey)}
                </button>
              ))}
            </div>
          </div>

          {report.issues.length === 0 ? (
            <div className="revdesk-clean">
              <Icon name="check" size={17} />
              <div>
                <b>{t('revdesk.auditClean')}</b>
                <span>{t('revdesk.issuesCount').replace('{n}', '0')}</span>
              </div>
            </div>
          ) : shownIssues.length === 0 ? (
            <div className="hint revdesk-empty-filter">{t('revdesk.issueEmptyFilter')}</div>
          ) : (
            <div className="revdesk-issues">
              {shownIssues.map((issue) => (
                <article key={issue.id} className={`revdesk-issue sev-${issue.severity}`}>
                  <div className="revdesk-issue-copy">
                    <div className="revdesk-issue-meta">
                      <span className="revdesk-sev">{t(severityLabelKey(issue.severity))}</span>
                      {issue.chapterTitle && <span className="revdesk-issue-chapter">{issue.chapterTitle}</span>}
                    </div>
                    <b>{issue.title}</b>
                    <span className="revdesk-issue-detail">{issue.detail}</span>
                  </div>
                  <button type="button" className="small ghost revdesk-issue-action" onClick={() => openIssue(issue)}>
                    {issue.action === 'chapter' ? t('revdesk.openChapter') : t('revdesk.openBible')}
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>

        <aside className="card revdesk-panel revdesk-usage">
          <div className="revdesk-panel-head">
            <div className="revdesk-head-copy">
              <h2><Icon name="book" size={16} /> {t('revdesk.usageTitle')}</h2>
              <p>{t('revdesk.usageHint')}</p>
            </div>
          </div>
          {report.usage.length === 0 ? (
            <div className="hint revdesk-empty-filter">{t('revdesk.usageEmpty')}</div>
          ) : (
            <ul className="revdesk-usage-list">
              {report.usage.slice(0, 16).map((row) => {
                const pct = report.chapters ? Math.min(100, Math.round((row.chapterCount / report.chapters) * 100)) : 0;
                const usageText = row.chapterCount === 0
                  ? t('revdesk.usageUnused')
                  : row.chapterCount === 1
                    ? t('revdesk.usageChapterOne')
                    : t('revdesk.usageChapters').replace('{n}', String(row.chapterCount));
                const linkText = row.linked > 0
                  ? (row.linked === 1
                    ? t('revdesk.usageLinkOne')
                    : t('revdesk.usageLinks').replace('{n}', String(row.linked)))
                  : '';
                return (
                  <li key={row.id} className={row.chapterCount === 0 ? 'unused' : ''}>
                    <div className="revdesk-usage-top">
                      <b>{row.title}</b>
                      <span className="revdesk-usage-kind">
                        {STORY_KINDS.has(row.kind) ? t(`story.${row.kind}`) : row.kind}
                      </span>
                    </div>
                    <span className="revdesk-usage-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>
                    <div className="revdesk-usage-meta">
                      <span>{usageText}</span>
                      {linkText && <span>{linkText}</span>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      </div>

      <section className="card revdesk-panel revdesk-passes">
        <div className="revdesk-panel-head">
          <div className="revdesk-head-copy">
            <h2><Icon name="sparkle" size={16} /> {t('revdesk.passesTitle')}</h2>
            <p>{t('revdesk.passesHint')}</p>
          </div>
          {projectChapters.length > 0 && (
            <label className="revdesk-chapter-pick">
              <span>{t('revdesk.passChapter')}</span>
              <select value={chapterId} onChange={(e) => setChapterId(e.target.value)}>
                {projectChapters.map((c, i) => (
                  <option key={c.id} value={c.id}>{i + 1}. {c.title || t('revdesk.untitled')}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        {!projectChapters.length ? (
          <div className="hint revdesk-empty-filter">{t('revdesk.passNoChapters')}</div>
        ) : (
          <>
            <div className="revdesk-pass-grid">
              {PASSES.map((p) => (
                <button key={p.id} type="button" className="revdesk-pass" onClick={() => { void runPass(p.id); }}>
                  <Icon name={p.icon} size={17} />
                  <span className="revdesk-pass-copy">
                    <b>{t(p.labelKey)}</b>
                    <small>{t(p.descKey)}</small>
                  </span>
                </button>
              ))}
            </div>
            {!agentToolsEnabled && (
              <div className="revdesk-note">
                <Icon name="bolt" size={13} /> {t('revdesk.passNeedsTools')}
              </div>
            )}
          </>
        )}
      </section>

      <section className="card revdesk-panel revdesk-submission">
        <div className="revdesk-panel-head">
          <div className="revdesk-head-copy">
            <h2><Icon name="file" size={16} /> {t('revdesk.submissionTitle')}</h2>
            <p>{t('revdesk.submissionHint')}</p>
          </div>
          <span className="revdesk-unsaved" role="status">{dirty ? t('revdesk.unsaved') : ''}</span>
        </div>

        <div className="revdesk-form-grid">
          <div className="revdesk-editor">
            <div className="revdesk-editor-head">
              <label htmlFor="revdesk-synopsis">{t('revdesk.synopsis')}</label>
              <span id="revdesk-synopsis-hint">{t('revdesk.synopsisHint').replace('{n}', String(synopsisWords))}</span>
            </div>
            <textarea
              id="revdesk-synopsis"
              aria-describedby="revdesk-synopsis-hint"
              rows={7}
              value={synopsis}
              placeholder={t('revdesk.synopsisPh')}
              onChange={(e) => { setSynopsis(e.target.value); setDirty(true); }}
            />
          </div>

          <div className="revdesk-editor">
            <div className="revdesk-editor-head">
              <label htmlFor="revdesk-query">{t('revdesk.queryLetter')}</label>
              <span id="revdesk-query-hint">{t('revdesk.queryHint').replace('{n}', String(queryWords))}</span>
            </div>
            <textarea
              id="revdesk-query"
              aria-describedby="revdesk-query-hint"
              rows={7}
              value={queryLetter}
              placeholder={t('revdesk.queryLetterPh')}
              onChange={(e) => { setQueryLetter(e.target.value); setDirty(true); }}
            />
          </div>
        </div>

        <div className="revdesk-submission-foot">
          <span className="revdesk-export-hint">{t('revdesk.exportDocxHint')}</span>
          <div className="revdesk-submission-actions">
            <button
              type="button"
              onClick={() => { void exportDocx(); }}
              disabled={exporting || projectChapters.length === 0}
            >
              <Icon name="download" size={14} /> {exporting ? t('revdesk.exporting') : t('revdesk.exportDocx')}
            </button>
            <button
              type="button"
              className="primary"
              onClick={() => { void saveSubmission(); }}
              disabled={!dirty || saving}
            >
              <Icon name="check" size={14} /> {saving ? t('writing.saving') : t('revdesk.save')}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
