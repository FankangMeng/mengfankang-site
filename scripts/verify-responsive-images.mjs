#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_ROOT_DIR,
  ESSAYS_URL_PREFIX,
  RESPONSIVE_WIDTHS,
} from '../src/lib/responsive-images.mjs';

const DIST_DIR = join(DEFAULT_ROOT_DIR, 'dist');
const ESSAYS_DIST_DIR = join(DIST_DIR, 'essays');

const MIN_VARIANT_SOURCE_WIDTH = RESPONSIVE_WIDTHS[0]; // 480px

function getAttr(tag, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>\\\`]+))`, 'i');
  const match = tag.match(re);
  if (!match) return null;
  return match[1] ?? match[2] ?? match[3] ?? '';
}

function parseSrcset(srcset) {
  if (!srcset) return [];
  return srcset
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const m = part.match(/^(\S+)\s+(\d+)w$/);
      if (!m) return null;
      return { url: m[1], width: Number(m[2]) };
    })
    .filter(Boolean)
    .sort((a, b) => a.width - b.width);
}

function urlToDistPath(url, distDir = DIST_DIR) {
  const clean = url.split(/[?#]/, 1)[0];
  const parts = decodeURIComponent(clean).split('/').filter(Boolean);
  return join(distDir, ...parts);
}

function getFileSize(url, distDir = DIST_DIR) {
  const p = urlToDistPath(url, distDir);
  if (!existsSync(p)) return null;
  return statSync(p).size;
}

/**
 * Evaluate a CSS `sizes` attribute for a given viewport width (in CSS px).
 * Handles the repository's sizes patterns: `(max-width: Npx) calc(100vw - 2rem), Mpx`
 * and `calc(100vw - 2rem)`.
 */
function evaluateSizes(sizes, viewportWidth, rootFontSize = 16) {
  if (!sizes) return viewportWidth;
  const parts = sizes.split(',').map((s) => s.trim());
  for (const part of parts) {
    const mqMatch = part.match(/^\(\s*max-width\s*:\s*(\d+(?:\.\d+)?)px\s*\)\s+(.+)$/i);
    let expr = part;
    if (mqMatch) {
      const maxWidth = Number(mqMatch[1]);
      if (viewportWidth > maxWidth) continue;
      expr = mqMatch[2].trim();
    }
    const calcMatch = expr.match(/^calc\(\s*100vw\s*-\s*(\d+(?:\.\d+)?)rem\s*\)$/i);
    if (calcMatch) {
      return Math.max(1, viewportWidth - Number(calcMatch[1]) * rootFontSize);
    }
    const pxMatch = expr.match(/^(\d+(?:\.\d+)?)px$/i);
    if (pxMatch) {
      return Number(pxMatch[1]);
    }
    if (/^100vw$/i.test(expr)) {
      return viewportWidth;
    }
  }
  return viewportWidth;
}

/**
 * Select the smallest srcset candidate whose width >= required physical pixels
 * (falling back to the largest available candidate).
 */
function pickCandidate(candidates, requiredPx) {
  if (candidates.length === 0) return null;
  for (const c of candidates) {
    if (c.width >= requiredPx) return c;
  }
  return candidates[candidates.length - 1];
}

function evaluateMediaMaxWidth(media, viewportWidth) {
  if (!media) return true;
  const m = media.match(/\(\s*max-width\s*:\s*(\d+(?:\.\d+)?)px\s*\)/i);
  if (!m) return false;
  return viewportWidth <= Number(m[1]);
}

function measureEssayPage(slug, distDir = DIST_DIR) {
  const htmlPath = join(distDir, 'essays', slug, 'index.html');
  const html = readFileSync(htmlPath, 'utf8');

  // Collect <picture> elements referencing /images/essays/
  const pictures = [...html.matchAll(/<picture\b[^>]*>[\s\S]*?<\/picture>/gi)]
    .map((m) => m[0])
    .filter((block) => block.includes(ESSAYS_URL_PREFIX));

  // Collect standalone <img> elements referencing /images/essays/ (excluding those inside <picture>)
  const htmlWithoutPictures = html.replace(/<picture\b[^>]*>[\s\S]*?<\/picture>/gi, '');
  const imgs = [...htmlWithoutPictures.matchAll(/<img\b[^>]*>/gi)]
    .map((m) => m[0])
    .filter((tag) => {
      const src = getAttr(tag, 'src') ?? '';
      return src.startsWith(ESSAYS_URL_PREFIX) && src.toLowerCase().endsWith('.webp');
    });

  const viewports = [
    { label: '390px mobile @1x', width: 390, dpr: 1 },
    { label: '390px mobile @2x', width: 390, dpr: 2 },
    { label: '1440px desktop @1x', width: 1440, dpr: 1 },
    { label: '1440px desktop @2x', width: 1440, dpr: 2 },
  ];

  const results = {};
  for (const vp of viewports) {
    let baselineBytes = 0;
    let responsiveBytes = 0;

    for (const imgTag of imgs) {
      const src = getAttr(imgTag, 'src');
      const origSize = getFileSize(src, distDir) ?? 0;
      baselineBytes += origSize;

      const candidates = parseSrcset(getAttr(imgTag, 'srcset'));
      if (candidates.length === 0) {
        responsiveBytes += origSize;
        continue;
      }
      const cssPx = evaluateSizes(getAttr(imgTag, 'sizes'), vp.width);
      const picked = pickCandidate(candidates, cssPx * vp.dpr);
      responsiveBytes += (picked ? getFileSize(picked.url, distDir) : null) ?? origSize;
    }

    for (const picBlock of pictures) {
      const sourceTags = [...picBlock.matchAll(/<source\b[^>]*>/gi)].map((m) => m[0]);
      const imgMatch = picBlock.match(/<img\b[^>]*>/i);
      if (!imgMatch) continue;
      const imgTag = imgMatch[0];

      const matchedSource = sourceTags.find((s) => evaluateMediaMaxWidth(getAttr(s, 'media'), vp.width));
      const activeTag = matchedSource ?? imgTag;
      const candidates = parseSrcset(getAttr(activeTag, 'srcset'));
      const originalCandidate =
        candidates.length > 0
          ? candidates[candidates.length - 1].url
          : getAttr(activeTag, 'src') ?? getAttr(activeTag, 'srcset');

      const origSize = (originalCandidate ? getFileSize(originalCandidate, distDir) : null) ?? 0;
      baselineBytes += origSize;

      if (candidates.length === 0) {
        responsiveBytes += origSize;
        continue;
      }
      const cssPx = evaluateSizes(getAttr(activeTag, 'sizes'), vp.width);
      const picked = pickCandidate(candidates, cssPx * vp.dpr);
      responsiveBytes += (picked ? getFileSize(picked.url, distDir) : null) ?? origSize;
    }

    const reductionPct = baselineBytes > 0 ? ((baselineBytes - responsiveBytes) / baselineBytes) * 100 : 0;
    results[vp.label] = { baselineBytes, responsiveBytes, reductionPct };
  }

  return { slug, imgCount: imgs.length, pictureCount: pictures.length, results };
}

export function verifyBuiltResponsiveImages(distDir = DIST_DIR) {
  const essaysDir = join(distDir, 'essays');
  if (!existsSync(essaysDir)) {
    throw new Error(`Missing built essays directory at ${essaysDir}. Run build first.`);
  }

  const errors = [];
  let classicImgTotal = 0;
  let classicImgWithSrcset = 0;
  let featurePictureTotal = 0;
  let featurePictureWithSrcset = 0;

  const entries = readdirSync(essaysDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    const htmlPath = join(essaysDir, entry.name, 'index.html');
    if (!existsSync(htmlPath)) continue;
    const html = readFileSync(htmlPath, 'utf8');

    // Verify feature <picture> elements referencing /images/essays/
    const pictures = [...html.matchAll(/<picture\b[^>]*>[\s\S]*?<\/picture>/gi)]
      .map((m) => m[0])
      .filter((block) => block.includes(ESSAYS_URL_PREFIX));

    for (const pic of pictures) {
      featurePictureTotal += 1;
      const sourceMatch = pic.match(/<source\b[^>]*>/i);
      const imgMatch = pic.match(/<img\b[^>]*>/i);
      if (!sourceMatch || !imgMatch) {
        errors.push(`${entry.name}: <picture> missing <source> or <img>`);
        continue;
      }
      const srcCandidates = parseSrcset(getAttr(sourceMatch[0], 'srcset'));
      const srcSizes = getAttr(sourceMatch[0], 'sizes');
      const imgCandidates = parseSrcset(getAttr(imgMatch[0], 'srcset'));
      const imgSizes = getAttr(imgMatch[0], 'sizes');

      if (srcCandidates.length < 2 || !srcSizes) {
        errors.push(`${entry.name}: <picture> <source> missing width-descriptor srcset or sizes`);
      }
      if (imgCandidates.length < 2 || !imgSizes) {
        errors.push(`${entry.name}: <picture> <img> missing width-descriptor srcset or sizes`);
      }
      if (srcCandidates.length >= 2 && srcSizes && imgCandidates.length >= 2 && imgSizes) {
        featurePictureWithSrcset += 1;
      }
      for (const c of [...srcCandidates, ...imgCandidates]) {
        if (!existsSync(urlToDistPath(c.url, distDir))) {
          errors.push(`${entry.name}: missing built variant file for ${c.url}`);
        }
      }
    }

    // Verify classic essay <img> elements (outside <picture>)
    const htmlWithoutPictures = html.replace(/<picture\b[^>]*>[\s\S]*?<\/picture>/gi, '');
    const imgs = [...htmlWithoutPictures.matchAll(/<img\b[^>]*>/gi)]
      .map((m) => m[0])
      .filter((tag) => {
        const src = getAttr(tag, 'src') ?? '';
        return src.startsWith(ESSAYS_URL_PREFIX) && src.toLowerCase().endsWith('.webp');
      });

    for (const tag of imgs) {
      classicImgTotal += 1;
      const src = getAttr(tag, 'src');
      const width = Number(getAttr(tag, 'width') ?? 0);
      const fullSrc = getAttr(tag, 'data-full-src');
      const srcset = getAttr(tag, 'srcset');
      const sizes = getAttr(tag, 'sizes');

      if (fullSrc !== src) {
        errors.push(`${entry.name}: <img> ${src} missing matching data-full-src (got ${JSON.stringify(fullSrc)})`);
      }

      if (width > MIN_VARIANT_SOURCE_WIDTH) {
        const candidates = parseSrcset(srcset);
        if (candidates.length < 2 || !sizes) {
          errors.push(`${entry.name}: <img> ${src} (${width}px) missing srcset or sizes`);
        } else {
          classicImgWithSrcset += 1;
          for (const c of candidates) {
            if (c.width > width) {
              errors.push(`${entry.name}: <img> ${src} upscales to ${c.width}w > ${width}px`);
            }
            if (!existsSync(urlToDistPath(c.url, distDir))) {
              errors.push(`${entry.name}: missing built variant file for ${c.url}`);
            }
          }
        }
      }
    }
  }

  const bioaiMetrics = measureEssayPage('bioai-physical-economics', distDir);
  const daapMetrics = measureEssayPage('bio-data-as-a-product', distDir);

  const mobile1x = bioaiMetrics.results['390px mobile @1x'];
  const desktop1x = bioaiMetrics.results['1440px desktop @1x'];
  const mobile2x = bioaiMetrics.results['390px mobile @2x'];
  const desktop2x = bioaiMetrics.results['1440px desktop @2x'];

  if (mobile1x.reductionPct < 60) {
    errors.push(`bioai-physical-economics 390px @1x reduction ${mobile1x.reductionPct.toFixed(1)}% < 60%`);
  }
  if (desktop1x.reductionPct < 60) {
    errors.push(`bioai-physical-economics 1440px @1x reduction ${desktop1x.reductionPct.toFixed(1)}% < 60%`);
  }
  if (mobile1x.responsiveBytes >= 1_500_000 || desktop1x.responsiveBytes >= 1_500_000) {
    errors.push(`bioai-physical-economics @1x bytes exceeded 1.5 MB target`);
  }
  if (mobile2x.responsiveBytes >= 2_200_000 || desktop2x.responsiveBytes >= 2_200_000) {
    errors.push(`bioai-physical-economics @2x bytes exceeded 2.2 MB target`);
  }

  return {
    errors,
    classicImgTotal,
    classicImgWithSrcset,
    featurePictureTotal,
    featurePictureWithSrcset,
    bioaiMetrics,
    daapMetrics,
  };
}

function fmtMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function main() {
  const report = verifyBuiltResponsiveImages();
  console.log(
    `[verify:images] Classic essay <img>: ${report.classicImgWithSrcset}/${report.classicImgTotal} with responsive srcset (4 images <= ${MIN_VARIANT_SOURCE_WIDTH}px).`,
  );
  console.log(
    `[verify:images] Feature monograph <picture>: ${report.featurePictureWithSrcset}/${report.featurePictureTotal} with width-descriptor srcset.`,
  );

  for (const metrics of [report.bioaiMetrics, report.daapMetrics]) {
    console.log(`\n[verify:images] ${metrics.slug}:`);
    for (const [label, r] of Object.entries(metrics.results)) {
      console.log(
        `  ${label.padEnd(20)} ${fmtMB(r.baselineBytes)} -> ${fmtMB(r.responsiveBytes)} (-${r.reductionPct.toFixed(1)}%)`,
      );
    }
  }

  if (report.errors.length > 0) {
    console.error(`\n[verify:images] FAILED with ${report.errors.length} error(s):`);
    for (const err of report.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log('\n[verify:images] OK');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
