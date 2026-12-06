/**
 * Cover helpers (headless): deterministic bookcloth palettes, monograms and
 * upload validation. `shrinkCover` is DOM-only and is exercised by the GUI
 * suite; here it must still refuse junk without a canvas.
 *
 * Run: node scripts/cover-test.mjs
 */
import { loadTs } from './lib/load-ts.mjs';

const { coverSeed, coverPalette, coverMonogram, isCoverDataUrl, COVER_PALETTES, shrinkCover } = await loadTs('src/lib/cover.ts');

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
};

check('seed: same title, same shelf position', coverSeed('Harbor Lights') === coverSeed('Harbor Lights'));
check('seed: different titles are allowed to differ', coverSeed('Harbor Lights') !== coverSeed('Night Ferry'));
const palette = coverPalette('Harbor Lights');
check('palette: always one of the curated bookcloth sets',
  COVER_PALETTES.includes(palette) && /^#[0-9a-f]{6}$/i.test(palette.a) && /^#[0-9a-f]{6}$/i.test(palette.ink));

check('monogram: two words become two initials', coverMonogram('Harbor Lights') === 'HL');
check('monogram: one word keeps two letters', coverMonogram('Dune') === 'DU');
check('monogram: punctuation and empty titles never break it',
  coverMonogram('  ') === 'K' && coverMonogram('!!!').length >= 1);
check('monogram: unicode letters survive', coverMonogram('Étoile Noire') === 'ÉN');

const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
check('data URL: accepts a real image payload', isCoverDataUrl(tinyPng));
check('data URL: rejects a script or a bare path',
  !isCoverDataUrl('javascript:alert(1)')
  && !isCoverDataUrl('C:/pictures/cover.png')
  && !isCoverDataUrl('data:text/html;base64,PGgxPg=='));

let rejected = false;
try { await shrinkCover('not-an-image'); } catch { rejected = true; }
check('shrink: refuses a non-image without trying to decode it', rejected);
const passthrough = await shrinkCover(tinyPng);
check('shrink: without a DOM, a valid image is returned untouched', passthrough === tinyPng);

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${failed === 0 ? `ALL COVER TESTS PASSED (${results.length})` : `${failed} CHECK(S) FAILED`}`);
process.exit(failed === 0 ? 0 : 1);
