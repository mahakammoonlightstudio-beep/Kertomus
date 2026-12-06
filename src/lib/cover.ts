/**
 * Book covers, generated and stored.
 *
 * A cover is either a small data: URL the writer chose, or a deterministic
 * "cloth binding" built from the title. The generated fallback is not a random
 * gradient: the palette is picked from a hand-chosen set of bookbinder colours,
 * so two different novels on the shelf still look like one library.
 */

export interface CoverPalette {
  a: string;
  b: string;
  ink: string;
  rule: string;
}

/** Warm, ink-and-bookcloth palettes — no neon, no rainbow gradients. */
export const COVER_PALETTES: CoverPalette[] = [
  { a: '#1f3a34', b: '#0f211d', ink: '#f3ead7', rule: '#c9a227' },
  { a: '#3a2430', b: '#22121b', ink: '#f6e9df', rule: '#cf8f6b' },
  { a: '#26324a', b: '#131b2a', ink: '#eee9da', rule: '#9db4d6' },
  { a: '#4a2f1e', b: '#2a1a10', ink: '#f7ecd9', rule: '#d9a45b' },
  { a: '#3c3a22', b: '#211f0f', ink: '#f4efd8', rule: '#c3c07a' },
  { a: '#45222a', b: '#271014', ink: '#f8e8e2', rule: '#d99a8a' },
  { a: '#2f2a44', b: '#18152a', ink: '#f0ecfa', rule: '#b6a4e0' },
  { a: '#1d3b45', b: '#0d2128', ink: '#eaf5f4', rule: '#84c5c8' }
];

export function coverSeed(text: string): number {
  let h = 2166136261;
  const s = String(text || 'Untitled');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function coverPalette(seed: string): CoverPalette {
  return COVER_PALETTES[coverSeed(seed) % COVER_PALETTES.length];
}

/** One or two initial letters; never more, so a long title stays a mark. */
export function coverMonogram(title: string): string {
  const words = String(title || '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return 'K';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function isCoverDataUrl(value: unknown): boolean {
  return typeof value === 'string' && /^data:image\/(png|jpeg|webp|gif|bmp);base64,[a-z0-9+/=\s]+$/i.test(value);
}

const MAX_INPUT_BYTES = 8_000_000;

/**
 * Downscale a picked image before it becomes a row in the library.
 *
 * Covers are shown at ~160–420 px, so keeping a 4000 px photo in SQLite is pure
 * weight. Small images pass through untouched (transparency preserved); larger
 * ones become a JPEG at fit-inside dimensions.
 */
export async function shrinkCover(dataUrl: string, maxW = 640, maxH = 900): Promise<string> {
  if (!isCoverDataUrl(dataUrl)) throw new Error('not an image');
  if (dataUrl.length > MAX_INPUT_BYTES) throw new Error('image too large');
  if (typeof document === 'undefined' || typeof Image === 'undefined') return dataUrl;

  const img = new Image();
  img.decoding = 'async';
  img.src = dataUrl;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('unreadable image'));
  });

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) throw new Error('empty image');
  const scale = Math.min(1, maxW / w, maxH / h);
  // Already small and light: keep the original bytes (and any transparency).
  if (scale >= 1 && dataUrl.length < 320_000) return dataUrl;

  const outW = Math.max(1, Math.round(w * scale));
  const outH = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  // JPEG has no alpha; a warm paper fill beats a black rectangle.
  ctx.fillStyle = '#f6efe0';
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(img, 0, 0, outW, outH);
  const jpeg = canvas.toDataURL('image/jpeg', 0.84);
  return jpeg.length < dataUrl.length ? jpeg : dataUrl;
}
