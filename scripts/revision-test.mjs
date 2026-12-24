/**
 * Revision Desk pure-logic tests.
 * Covers wiki-link parsing, broken links, unused entries, empty chapters,
 * stale Bible links, entry usage and the guided pass prompt.
 *
 * Run: node scripts/revision-test.mjs
 */
import { loadTs } from './lib/load-ts.mjs';

const { auditRevision, buildRevisionPassPrompt, parseWikiLinks } = await loadTs('src/lib/revision.ts');

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
};

check('wiki links: reads plain, aliased and heading links',
  parseWikiLinks('See [[Kael]], [[Mira|the captain]] and [[Storm#Act 1]].').join('|') === 'Kael|Mira|Storm',
  parseWikiLinks('See [[Kael]], [[Mira|the captain]] and [[Storm#Act 1]].').join('|'));

const entries = [
  { id: 'e1', title: 'Kael', kind: 'character', links: JSON.stringify(['e2', 'gone']) },
  { id: 'e2', title: 'Harbor Lights', kind: 'location', links: '[]' },
  { id: 'e3', title: 'Mira', kind: 'character', links: '[]' }
];
const chapters = [
  { id: 'c1', title: 'The Storm', content: 'Kael walked into [[Harbor Lights]]. Mira waited by the [[Missing Gate]].', position: 0 },
  { id: 'c2', title: 'Blank', content: '   ', position: 1 }
];
const report = auditRevision({ chapters, entries });

check('audit: counts chapters, words, entries and empty chapters',
  report.chapters === 2 && report.entries === 3 && report.emptyChapters === 1 && report.words === 11,
  JSON.stringify({ chapters: report.chapters, entries: report.entries, empty: report.emptyChapters, words: report.words }));
check('audit: unresolved link is reported once as an error',
  report.unresolvedLinks === 1
  && report.issues.some((i) => i.severity === 'error' && i.category === 'link' && /Missing Gate/.test(i.title) && i.chapterId === 'c1'),
  JSON.stringify(report.issues.filter((i) => i.category === 'link')));
check('audit: entries used by link or plain mention are tracked',
  report.usage.find((u) => u.id === 'e1')?.chapterCount === 1
  && report.usage.find((u) => u.id === 'e2')?.chapterCount === 1
  && report.usage.find((u) => u.id === 'e3')?.chapterCount === 1
  && report.usage.find((u) => u.id === 'e2')?.linked === 1,
  JSON.stringify(report.usage));
check('audit: unused entries are info, not errors',
  report.unusedEntries === 0 && !report.issues.some((i) => i.id === 'unused:e1'));
check('audit: stale Bible entry link is flagged as a warning',
  report.issues.some((i) => i.category === 'bible' && /Broken Bible link/.test(i.title) && /gone/.test(i.detail)),
  JSON.stringify(report.issues.filter((i) => i.category === 'bible')));
check('audit: empty text reports no unused-entry noise for a blank project',
  auditRevision({ chapters: [{ id: 'c1', title: 'Blank', content: '' }], entries }).unusedEntries === 0);

const unusedReport = auditRevision({
  chapters: [{ id: 'c1', title: 'Only Kael', content: 'Kael spoke once.', position: 0 }],
  entries: [entries[0], entries[2]]
});
check('audit: an unused entry becomes an info issue when prose exists',
  unusedReport.unusedEntries === 1
  && unusedReport.issues.some((i) => i.id === 'unused:e3' && i.severity === 'info')
  && unusedReport.usage.find((u) => u.id === 'e1')?.chapterCount === 1
  && unusedReport.usage.find((u) => u.id === 'e3')?.chapterCount === 0);

const prompt = buildRevisionPassPrompt({
  projectId: 'p1', projectName: 'Harbor Lights', chapterId: 'c1', chapterTitle: 'The Storm', pass: 'continuity'
});
check('pass prompt: names ids, pass focus and no-auto-rewrite rule',
  /read_chapter with id "c1"/.test(prompt)
  && /projectId "p1"/.test(prompt)
  && /continuity/i.test(prompt)
  && /Do not rewrite the chapter/.test(prompt)
  && /before\/after/.test(prompt),
  prompt.slice(0, 180));

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${failed === 0 ? `ALL REVISION TESTS PASSED (${results.length})` : `${failed} CHECK(S) FAILED`}`);
process.exit(failed === 0 ? 0 : 1);
