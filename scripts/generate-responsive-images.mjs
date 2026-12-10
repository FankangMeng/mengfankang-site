#!/usr/bin/env node
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import {
  DEFAULT_MANIFEST_PATH,
  DEFAULT_PUBLIC_DIR,
  DEFAULT_ROOT_DIR,
  ESSAYS_URL_PREFIX,
  RESPONSIVE_WIDTHS,
  VARIANTS_SUBDIR,
  getTargetWidthsForSource,
  getVariantUrl,
  relPathToEssayUrl,
} from '../src/lib/responsive-images.mjs';

const MANIFEST_VERSION = 1;
const DEFAULT_WEBP_QUALITY = 82;
const DEFAULT_WEBP_EFFORT = 4;

function collectSourceWebps(dir, baseDir = dir) {
  if (!existsSync(dir)) return [];
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.isDirectory() && entry.name === VARIANTS_SUBDIR) continue;
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceWebps(fullPath, baseDir));
    } else if (entry.isFile() && extname(entry.name).toLowerCase() === '.webp') {
      results.push({
        fullPath,
        relPath: relative(baseDir, fullPath),
      });
    }
  }
  return results;
}

function collectExistingFiles(dir) {
  if (!existsSync(dir)) return [];
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectExistingFiles(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

function pruneEmptyDirs(dir, rootDir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      pruneEmptyDirs(join(dir, entry.name), rootDir);
    }
  }
  if (dir !== rootDir && readdirSync(dir).length === 0) {
    rmSync(dir, { recursive: true, force: true });
  }
}

function readExistingManifest(manifestPath) {
  if (!existsSync(manifestPath)) return null;
  try {
    const parsed = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (
      parsed &&
      parsed.version === MANIFEST_VERSION &&
      Array.isArray(parsed.widths) &&
      parsed.images &&
      typeof parsed.images === 'object'
    ) {
      return parsed;
    }
  } catch {
    // Ignore corrupt or unreadable manifest and rebuild.
  }
  return null;
}

function urlToPublicFsPath(publicDir, url) {
  const parts = decodeURIComponent(url).split('/').filter(Boolean);
  return join(publicDir, ...parts);
}

function isCacheHit(cachedEntry, stats, widths, publicDir) {
  if (!cachedEntry) return false;
  if (cachedEntry.mtimeMs !== stats.mtimeMs || cachedEntry.size !== stats.size) return false;
  if (!Number.isInteger(cachedEntry.width) || !Number.isInteger(cachedEntry.height)) return false;

  const expectedWidths = getTargetWidthsForSource(cachedEntry.width, widths);
  const cachedVariants = Array.isArray(cachedEntry.variants) ? cachedEntry.variants : [];
  if (cachedVariants.length !== expectedWidths.length) return false;

  for (let i = 0; i < expectedWidths.length; i += 1) {
    const v = cachedVariants[i];
    if (!v || v.width !== expectedWidths[i] || typeof v.url !== 'string') return false;
    const variantPath = urlToPublicFsPath(publicDir, v.url);
    try {
      const vStats = statSync(variantPath);
      if (!vStats.isFile() || vStats.size <= 0) return false;
    } catch {
      return false;
    }
  }
  return true;
}

async function runWithConcurrency(items, concurrency, worker) {
  const limit = Math.max(1, Math.min(concurrency, items.length || 1));
  let index = 0;
  const results = new Array(items.length);

  async function next() {
    while (index < items.length) {
      const current = index;
      index += 1;
      results[current] = await worker(items[current], current);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => next()));
  return results;
}

/**
 * Generate responsive WebP variants for all source WebP images under `public/images/essays/`.
 */
export async function generateResponsiveImages(options = {}) {
  const publicDir = resolve(options.publicDir ?? DEFAULT_PUBLIC_DIR);
  const essaysDir = join(publicDir, 'images', 'essays');
  const variantsDir = join(essaysDir, VARIANTS_SUBDIR);
  const manifestPath = resolve(options.manifestPath ?? DEFAULT_MANIFEST_PATH);
  const widths = [...(options.widths ?? RESPONSIVE_WIDTHS)].sort((a, b) => a - b);
  const quality = options.quality ?? DEFAULT_WEBP_QUALITY;
  const effort = options.effort ?? DEFAULT_WEBP_EFFORT;
  const concurrency = options.concurrency ?? Math.min(8, availableParallelism());

  const prevManifest = readExistingManifest(manifestPath);
  const prevImages =
    prevManifest && JSON.stringify(prevManifest.widths) === JSON.stringify(widths)
      ? prevManifest.images
      : {};

  const sources = collectSourceWebps(essaysDir);
  const expectedVariantFiles = new Set();
  const nextImages = {};

  let encodedCount = 0;
  let cachedCount = 0;
  let skippedSmallCount = 0;

  const processed = await runWithConcurrency(sources, concurrency, async ({ fullPath, relPath }) => {
    const url = relPathToEssayUrl(relPath);
    const stats = statSync(fullPath);
    const prevEntry = prevImages[url];

    if (isCacheHit(prevEntry, stats, widths, publicDir)) {
      cachedCount += 1;
      if (prevEntry.variants.length === 0) {
        skippedSmallCount += 1;
      }
      return { url, entry: prevEntry };
    }

    const metadata = await sharp(fullPath).metadata();
    const width = metadata.width ?? 0;
    const height = metadata.height ?? 0;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
      throw new Error(`Unable to read valid WebP dimensions for ${fullPath}`);
    }

    const targetWidths = getTargetWidthsForSource(width, widths);
    const variants = [];

    if (targetWidths.length === 0) {
      skippedSmallCount += 1;
    } else {
      for (const targetWidth of targetWidths) {
        const variantUrl = getVariantUrl(url, targetWidth);
        const variantPath = urlToPublicFsPath(publicDir, variantUrl);
        mkdirSync(dirname(variantPath), { recursive: true });
        await sharp(fullPath)
          .resize({ width: targetWidth, withoutEnlargement: true })
          .webp({ quality, effort })
          .toFile(variantPath);
        encodedCount += 1;
        variants.push({ width: targetWidth, url: variantUrl });
      }
    }

    return {
      url,
      entry: {
        width,
        height,
        mtimeMs: stats.mtimeMs,
        size: stats.size,
        variants,
      },
    };
  });

  for (const { url, entry } of processed) {
    nextImages[url] = entry;
    for (const variant of entry.variants) {
      expectedVariantFiles.add(resolve(urlToPublicFsPath(publicDir, variant.url)));
    }
  }

  // Prune any stale variant files that no longer correspond to a source image / width.
  let prunedCount = 0;
  for (const existingFile of collectExistingFiles(variantsDir)) {
    if (!expectedVariantFiles.has(resolve(existingFile))) {
      rmSync(existingFile, { force: true });
      prunedCount += 1;
    }
  }
  pruneEmptyDirs(variantsDir, variantsDir);

  const manifest = {
    version: MANIFEST_VERSION,
    prefix: ESSAYS_URL_PREFIX,
    widths,
    images: nextImages,
  };

  mkdirSync(dirname(manifestPath), { recursive: true });
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  return {
    totalSources: sources.length,
    encodedVariants: encodedCount,
    cachedSources: cachedCount,
    skippedSmallSources: skippedSmallCount,
    prunedVariants: prunedCount,
    manifestPath,
    manifest,
  };
}

async function main() {
  const start = Date.now();
  const result = await generateResponsiveImages();
  if (result.encodedVariants > 0 || result.prunedVariants > 0) {
    rmSync(join(DEFAULT_ROOT_DIR, 'node_modules', '.astro', 'data-store.json'), { force: true });
  }
  const elapsedMs = Date.now() - start;
  console.log(
    `[images:responsive] OK (${result.totalSources} source WebPs, ${result.encodedVariants} variants encoded, ${result.cachedSources} cached, ${result.skippedSmallSources} <= ${RESPONSIVE_WIDTHS[0]}px skipped, ${result.prunedVariants} stale pruned in ${elapsedMs}ms).`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('[images:responsive] Failed:', err);
    process.exit(1);
  });
}
