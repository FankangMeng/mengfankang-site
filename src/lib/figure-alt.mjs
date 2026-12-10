/**
 * Shared detector for empty, numbered-placeholder, and raw-filename image alt text.
 * Used by rehype-article-kit.mjs, lightbox.ts, and scripts/check-essay-alt.mjs.
 */

const PLACEHOLDER_PATTERNS = [
  /^配图\s*\d*$/u,
  /^图\s*\d+$/u,
  /^fig(?:ure)?[\s._-]*\d+$/i,
  /^image[\s._-]*\d*$/i,
  /^img[\s._-]*\d*$/i,
];

const RAW_FILENAME_PATTERN =
  /^\/?(?:[^\s/]+\/)*[^\s/]+\.(?:webp|png|jpe?g|gif|svg|avif|bmp|tiff?)$/i;

/**
 * Returns true if the given alt text is empty, a generic numbered placeholder
 * (e.g. "配图 1", "图 2", "fig_01", "image 3"), or a raw image filename.
 *
 * @param {unknown} alt
 * @returns {boolean}
 */
export function isPlaceholderAlt(alt) {
  if (typeof alt !== 'string') return true;
  const trimmed = alt.trim();
  if (!trimmed) return true;

  for (const pattern of PLACEHOLDER_PATTERNS) {
    if (pattern.test(trimmed)) return true;
  }

  if (RAW_FILENAME_PATTERN.test(trimmed)) return true;

  return false;
}
