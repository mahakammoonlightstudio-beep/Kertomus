import { zipSync, xmlEsc } from './zip';

/**
 * Standard manuscript DOCX, assembled in the main process with the same
 * store/deflate ZIP writer used by EPUB. No Word dependency: a DOCX is an
 * OPC ZIP with WordprocessingML parts, which is small enough to build here.
 *
 * Presets:
 *  - submission: Times New Roman 12 pt, double spaced, 1-inch margins, first
 *    line indent, title page and each chapter on a new page.
 *  - beta: Georgia 11.5 pt, 1.5 spacing, 1-inch margins, indent.
 *  - ebook: Georgia 12 pt, 1.15 spacing, narrow margins, no first-line indent.
 */
export type DocxPreset = 'submission' | 'beta' | 'ebook';
export interface DocxChapter { title: string; content: string }

interface PresetSpec {
  font: string;
  size: number;        // half-points
  line: number;        // 240 = single, 480 = double
  indent: number;      // twips (720 = 0.5 inch)
  margin: number;      // twips (1440 = 1 inch)
  titleSize: number;
}

const PRESETS: Record<DocxPreset, PresetSpec> = {
  submission: { font: 'Times New Roman', size: 24, line: 480, indent: 720, margin: 1440, titleSize: 36 },
  beta: { font: 'Georgia', size: 23, line: 360, indent: 567, margin: 1440, titleSize: 34 },
  ebook: { font: 'Georgia', size: 24, line: 276, indent: 0, margin: 1080, titleSize: 36 }
};

const esc = (value: unknown): string => xmlEsc(String(value ?? ''));

interface ParaOpts {
  align?: 'left' | 'center' | 'both';
  bold?: boolean;
  italic?: boolean;
  size?: number;
  before?: number;
  after?: number;
  firstLine?: number;
  pageBreakBefore?: boolean;
  keepNext?: boolean;
}

function paragraph(text: string, preset: PresetSpec, opts: ParaOpts = {}): string {
  const pPr: string[] = [];
  if (opts.keepNext) pPr.push('<w:keepNext/>');
  if (opts.pageBreakBefore) pPr.push('<w:pageBreakBefore/>');
  pPr.push(`<w:spacing w:before="${opts.before ?? 0}" w:after="${opts.after ?? 0}" w:line="${preset.line}" w:lineRule="auto"/>`);
  if (opts.firstLine) pPr.push(`<w:ind w:firstLine="${opts.firstLine}"/>`);
  if (opts.align) pPr.push(`<w:jc w:val="${opts.align}"/>`);
  const rPr: string[] = [
    `<w:rFonts w:ascii="${preset.font}" w:hAnsi="${preset.font}" w:cs="${preset.font}"/>`
  ];
  if (opts.bold) rPr.push('<w:b/>');
  if (opts.italic) rPr.push('<w:i/>');
  rPr.push(`<w:sz w:val="${opts.size ?? preset.size}"/><w:szCs w:val="${opts.size ?? preset.size}"/>`);
  const run = text
    ? `<w:r><w:rPr>${rPr.join('')}</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`
    : '';
  return `<w:p><w:pPr>${pPr.join('')}</w:pPr>${run}</w:p>`;
}

function chapterBlocks(title: string, content: string): string[] {
  const blocks: string[] = [];
  const trimmedTitle = String(title || '').trim();
  if (trimmedTitle) blocks.push(trimmedTitle);
  const paragraphs = String(content || '')
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((part) => part.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean);
  blocks.push(...paragraphs);
  return blocks;
}

export function buildDocxBuffer(
  title: string,
  chapters: DocxChapter[],
  author: string,
  preset: DocxPreset = 'submission'
): Buffer {
  const spec = PRESETS[preset] || PRESETS.submission;
  const list = Array.isArray(chapters) ? chapters : [];
  const bookTitle = String(title || '').trim() || 'Untitled Manuscript';
  const bookAuthor = String(author || '').trim() || 'Unknown Author';
  const body: string[] = [];

  // ---- title page ----
  body.push(paragraph(bookTitle, spec, { align: 'center', bold: true, size: spec.titleSize, before: 3200, after: 240 }));
  body.push(paragraph('by', spec, { align: 'center', italic: true, after: 180 }));
  body.push(paragraph(bookAuthor, spec, { align: 'center', size: spec.size + 2, after: 240 }));

  // ---- chapters: each heading starts a new page ----
  list.forEach((chapter, index) => {
    const titleText = String(chapter?.title || '').trim();
    const heading = titleText && /^chapter\b/i.test(titleText) ? titleText : `Chapter ${index + 1}`;
    body.push(paragraph(heading, spec, { align: 'center', bold: true, pageBreakBefore: true, after: 120, keepNext: true }));
    if (titleText && !/^chapter\b/i.test(titleText)) {
      body.push(paragraph(titleText, spec, { align: 'center', italic: true, after: 240, keepNext: true }));
    }
    const blocks = chapterBlocks(titleText, String(chapter?.content || ''));
    // chapterBlocks includes the title only for callers that need a flat list;
    // here the heading is already written, so keep the prose blocks only.
    const prose = blocks.slice(titleText ? 1 : 0);
    if (!prose.length) {
      body.push(paragraph('', spec, {}));
    } else {
      for (const text of prose) {
        const sceneBreak = /^(\*\s*\*\s*\*|#\s*#\s*#|---+)$/.test(text);
        body.push(sceneBreak
          ? paragraph('* * *', spec, { align: 'center', after: 120 })
          : paragraph(text, spec, { align: 'both', firstLine: spec.indent, after: 0 }));
      }
    }
  });

  const sectPr = `<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="${spec.margin}" w:right="${spec.margin}" w:bottom="${spec.margin}" w:left="${spec.margin}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>`;
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>${body.join('')}${sectPr}</w:body>
</w:document>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${spec.font}" w:hAnsi="${spec.font}" w:cs="${spec.font}"/><w:sz w:val="${spec.size}"/><w:szCs w:val="${spec.size}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:line="${spec.line}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
</w:styles>`;

  const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>${esc(bookTitle)}</dc:title><dc:creator>${esc(bookAuthor)}</dc:creator><cp:lastModifiedBy>${esc(bookAuthor)}</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:modified>
</cp:coreProperties>`;

  const appXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
<Application>Kertomus</Application><DocSecurity>0</DocSecurity><ScaleCrop>false</ScaleCrop>
</Properties>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;

  const documentRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  return zipSync([
    { name: '[Content_Types].xml', data: Buffer.from(contentTypes, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(rootRels, 'utf8') },
    { name: 'docProps/core.xml', data: Buffer.from(coreXml, 'utf8') },
    { name: 'docProps/app.xml', data: Buffer.from(appXml, 'utf8') },
    { name: 'word/document.xml', data: Buffer.from(documentXml, 'utf8') },
    { name: 'word/styles.xml', data: Buffer.from(stylesXml, 'utf8') },
    { name: 'word/_rels/document.xml.rels', data: Buffer.from(documentRels, 'utf8') }
  ]);
}
