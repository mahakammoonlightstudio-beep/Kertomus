/**
 * DOCX manuscript builder tests (headless).
 * Unpacks the generated ZIP with zlib and checks the OPC parts, formatting
 * presets, escaping and chapter/title-page structure.
 *
 * Run: node scripts/docx-test.mjs   (requires `npm run build:electron` first)
 */
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildDocxBuffer } = require('../dist-electron/docx.js');

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
};

function readZip(buf) {
  const entries = new Map();
  let off = 0;
  while (off + 30 <= buf.length && buf.readUInt32LE(off) === 0x04034b50) {
    const method = buf.readUInt16LE(off + 8);
    const compSize = buf.readUInt32LE(off + 18);
    const nameLen = buf.readUInt16LE(off + 26);
    const extraLen = buf.readUInt16LE(off + 28);
    const name = buf.subarray(off + 30, off + 30 + nameLen).toString('utf8');
    const start = off + 30 + nameLen + extraLen;
    const data = buf.subarray(start, start + compSize);
    entries.set(name, method === 0 ? data : zlib.inflateRawSync(data));
    off = start + compSize;
  }
  return entries;
}

const chapters = [
  { title: 'The Storm', content: 'Kael walked into the harbor.\n\nShe said, "Wait & listen."\n\n* * *\n\nThe rain stopped.' },
  { title: 'Chapter 2: Aftermath', content: 'Morning came quietly.' }
];
const buf = buildDocxBuffer('Harbor Lights', chapters, 'Fozan', 'submission');
const entries = readZip(buf);
const names = [...entries.keys()];

check('package: required OPC parts exist',
  ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/_rels/document.xml.rels', 'docProps/core.xml', 'docProps/app.xml']
    .every((n) => entries.has(n)), names.join(', '));
check('package: central directory and EOCD signatures are present',
  buf.includes(Buffer.from([0x50, 0x4b, 0x01, 0x02])) && buf.includes(Buffer.from([0x50, 0x4b, 0x05, 0x06])));

const types = entries.get('[Content_Types].xml')?.toString('utf8') || '';
const rels = entries.get('_rels/.rels')?.toString('utf8') || '';
const doc = entries.get('word/document.xml')?.toString('utf8') || '';
const core = entries.get('docProps/core.xml')?.toString('utf8') || '';
const styles = entries.get('word/styles.xml')?.toString('utf8') || '';

check('content types: declares the Word document and core properties',
  /wordprocessingml\.document\.main\+xml/.test(types) && /core-properties/.test(types));
check('relationships: point at document.xml and core.xml',
  /Target="word\/document\.xml"/.test(rels) && /Target="docProps\/core\.xml"/.test(rels));

// Submission preset format details.
check('submission: Times New Roman 12 pt, double spaced, 1-inch margins and first-line indent',
  /w:ascii="Times New Roman"/.test(doc)
  && /<w:sz w:val="24"\/>/.test(doc)
  && /w:line="480"/.test(doc)
  && /w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/.test(doc)
  && /w:firstLine="720"/.test(doc));
check('title page: title, byline and author are centered',
  doc.includes('Harbor Lights') && doc.includes('>by</w:t>') && doc.includes('Fozan') && /<w:jc w:val="center"\/>/.test(doc));
check('chapters: each starts on a new page and carries its title',
  (doc.match(/<w:pageBreakBefore\/>/g) || []).length === 2
  && doc.includes('The Storm') && doc.includes('Aftermath'));
check('prose: blank-line paragraphs survive and scene breaks become centered markers',
  doc.includes('Kael walked into the harbor.') && doc.includes('The rain stopped.') && doc.includes('* * *'));
check('escaping: XML-special text is escaped, never injected',
  doc.includes('Wait &amp; listen.') && !doc.includes('<script'));
check('metadata: core properties carry title and author',
  core.includes('<dc:title>Harbor Lights</dc:title>') && core.includes('<dc:creator>Fozan</dc:creator>'));
check('styles: default style declares the preset font and spacing',
  /w:ascii="Times New Roman"/.test(styles) && /w:line="480"/.test(styles));

const beta = readZip(buildDocxBuffer('Beta Book', chapters, 'Fozan', 'beta')).get('word/document.xml')?.toString('utf8') || '';
const ebook = readZip(buildDocxBuffer('Ebook', chapters, 'Fozan', 'ebook')).get('word/document.xml')?.toString('utf8') || '';
check('beta preset: Georgia 1.5 spacing with indent',
  /w:ascii="Georgia"/.test(beta) && /w:line="360"/.test(beta) && /w:firstLine="567"/.test(beta));
check('ebook preset: Georgia 1.15 spacing, narrower margins, no first-line indent',
  /w:ascii="Georgia"/.test(ebook) && /w:line="276"/.test(ebook) && /w:top="1080"/.test(ebook) && !/w:firstLine=/.test(ebook));
check('empty manuscript: still yields a valid document with a title page',
  (() => {
    const empty = readZip(buildDocxBuffer('Blank', [], 'Anon', 'submission')).get('word/document.xml')?.toString('utf8') || '';
    return empty.includes('Blank') && empty.includes('Anon') && empty.includes('<w:sectPr>');
  })());

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${failed === 0 ? `ALL DOCX TESTS PASSED (${results.length})` : `${failed} CHECK(S) FAILED`}`);
process.exit(failed === 0 ? 0 : 1);
