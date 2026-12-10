import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RESPONSIVE_WIDTHS = Object.freeze([480, 800, 1200, 1600]);
export const ESSAYS_URL_PREFIX = '/images/essays/';
export const VARIANTS_SUBDIR = '_variants';

export const CLASSIC_ESSAY_SIZES = '(max-width: 980px) calc(100vw - 2rem), 740px';
export const FEATURE_HERO_DESKTOP_SIZES = '(max-width: 1360px) calc(100vw - 2rem), 1360px';
export const FEATURE_HERO_MOBILE_SIZES = 'calc(100vw - 2rem)';
export const DAAP_PLATE_DESKTOP_SIZES = '(max-width: 1120px) calc(100vw - 2rem), 1120px';
export const DAAP_PLATE_MOBILE_SIZES = 'calc(100vw - 2rem)';

export const DEFAULT_ROOT_DIR = fileURLToPath(new URL('../..', import.meta.url));
export const DEFAULT_PUBLIC_DIR = join(DEFAULT_ROOT_DIR, 'public');
export const DEFAULT_MANIFEST_PATH = join(DEFAULT_ROOT_DIR, '.cache', 'responsive-images-manifest.json');

const manifestCache = new Map();

/**
 * Strip query string / hash and normalize a local essay WebP URL.
 * Returns null if `src` is not a local `/images/essays/*.webp` source image
 * (or if it already points into `_variants/`).
 */
export function normalizeEssayWebpUrl(src) {
  if (typeof src !== 'string') return null;
  const cleanSrc = src.split(/[?#]/, 1)[0];
  if (!cleanSrc.startsWith(ESSAYS_URL_PREFIX)) return null;
  if (!cleanSrc.toLowerCase().endsWith('.webp')) return null;

  let decoded;
  try {
    decoded = decodeURIComponent(cleanSrc);
  } catch {
    return null;
  }

  const rel = decoded.slice(ESSAYS_URL_PREFIX.length);
  if (!rel || rel.includes('..') || rel.startsWith(`${VARIANTS_SUBDIR}/`) || rel.includes(`/${VARIANTS_SUBDIR}/`)) {
    return null;
  }
  return cleanSrc;
}

/**
 * Compute the deterministic URL for a width variant of a `/images/essays/.../*.webp` image.
 * Example:
 *   `/images/essays/bioai-physical-economics/fig_01.webp`, 800
 *   -> `/images/essays/_variants/bioai-physical-economics/fig_01-800w.webp`
 */
export function getVariantUrl(src, width) {
  const cleanSrc = normalizeEssayWebpUrl(src);
  if (!cleanSrc || !Number.isInteger(width) || width <= 0) return null;
  const rel = cleanSrc.slice(ESSAYS_URL_PREFIX.length);
  const ext = extname(rel);
  const stem = rel.slice(0, -ext.length);
  return `${ESSAYS_URL_PREFIX}${VARIANTS_SUBDIR}/${stem}-${width}w${ext}`;
}

/**
 * Return the target variant widths strictly smaller than `sourceWidth`.
 */
export function getTargetWidthsForSource(sourceWidth, widths = RESPONSIVE_WIDTHS) {
  if (!Number.isInteger(sourceWidth) || sourceWidth <= 0) return [];
  return widths.filter((w) => Number.isInteger(w) && w > 0 && w < sourceWidth);
}

/**
 * Load and cache the build-time responsive image manifest JSON.
 * Re-reads automatically if the file's mtimeMs or size changed.
 */
export function loadResponsiveManifest(manifestPath = DEFAULT_MANIFEST_PATH) {
  const resolvedPath = resolve(manifestPath);
  try {
    const stats = statSync(resolvedPath);
    const cached = manifestCache.get(resolvedPath);
    if (cached && cached.mtimeMs === stats.mtimeMs && cached.size === stats.size) {
      return cached.data;
    }
    const raw = readFileSync(resolvedPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.images || typeof parsed.images !== 'object') {
      return null;
    }
    manifestCache.set(resolvedPath, { mtimeMs: stats.mtimeMs, size: stats.size, data: parsed });
    return parsed;
  } catch {
    manifestCache.delete(resolvedPath);
    return null;
  }
}

export function clearResponsiveManifestCache() {
  manifestCache.clear();
}

/**
 * Resolve available responsive variants from a manifest or by probing `publicDir` on disk.
 * Returns `{ srcset, originalWidth, originalHeight, variants }` or `null` when no variants exist.
 */
export function buildResponsiveImageData(src, options = {}) {
  const cleanSrc = normalizeEssayWebpUrl(src);
  if (!cleanSrc) return null;

  const manifest =
    options.manifest !== undefined
      ? options.manifest
      : loadResponsiveManifest(options.manifestPath ?? DEFAULT_MANIFEST_PATH);

  if (manifest && manifest.images && manifest.images[cleanSrc]) {
    const entry = manifest.images[cleanSrc];
    const originalWidth = entry.width;
    const originalHeight = entry.height;
    const variants = Array.isArray(entry.variants)
      ? entry.variants.filter(
          (v) =>
            v &&
            typeof v.url === 'string' &&
            Number.isInteger(v.width) &&
            v.width > 0 &&
            (!Number.isInteger(originalWidth) || v.width < originalWidth),
        )
      : [];

    if (variants.length === 0 || !Number.isInteger(originalWidth) || originalWidth <= 0) {
      return null;
    }

    const sorted = [...variants].sort((a, b) => a.width - b.width);
    const descriptors = sorted.map((v) => `${v.url} ${v.width}w`);
    descriptors.push(`${cleanSrc} ${originalWidth}w`);

    return {
      srcset: descriptors.join(', '),
      originalWidth,
      originalHeight,
      variants: sorted,
    };
  }

  // Optional filesystem fallback (useful for unit tests with temporary publicDir fixtures)
  if (options.publicDir && Number.isInteger(options.originalWidth) && options.originalWidth > 0) {
    const widths = options.widths ?? RESPONSIVE_WIDTHS;
    const targetWidths = getTargetWidthsForSource(options.originalWidth, widths);
    const variants = [];
    for (const width of targetWidths) {
      const url = getVariantUrl(cleanSrc, width);
      if (!url) continue;
      let decodedRel;
      try {
        decodedRel = decodeURIComponent(url);
      } catch {
        continue;
      }
      const fsPath = join(options.publicDir, ...decodedRel.split('/').filter(Boolean));
      if (existsSync(fsPath)) {
        variants.push({ width, url });
      }
    }
    if (variants.length === 0) return null;

    const descriptors = variants.map((v) => `${v.url} ${v.width}w`);
    descriptors.push(`${cleanSrc} ${options.originalWidth}w`);
    return {
      srcset: descriptors.join(', '),
      originalWidth: options.originalWidth,
      originalHeight: options.originalHeight ?? null,
      variants,
    };
  }

  return null;
}

/**
 * Convenience helper returning only the width-descriptor `srcset` string, or `null` if no variants exist.
 */
export function buildResponsiveSrcset(src, options = {}) {
  return buildResponsiveImageData(src, options)?.srcset ?? null;
}

/**
 * Convert a relative path inside `public/images/essays/` to its URL path.
 */
export function relPathToEssayUrl(relPath) {
  const normalized = relPath.split(/[\\/]+/).filter(Boolean).join(posix.sep);
  return `${ESSAYS_URL_PREFIX}${normalized}`;
}

export function getVariantRelativePath(relPath, width) {
  const ext = extname(relPath);
  const stem = relPath.slice(0, -ext.length);
  return join(dirname(relPath), `${stem.split(/[\\/]/).pop()}-${width}w${ext}`);
}
