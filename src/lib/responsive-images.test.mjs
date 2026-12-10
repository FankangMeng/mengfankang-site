import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import {
  RESPONSIVE_WIDTHS,
  buildResponsiveImageData,
  buildResponsiveSrcset,
  clearResponsiveManifestCache,
  getTargetWidthsForSource,
  getVariantUrl,
  normalizeEssayWebpUrl,
} from './responsive-images.mjs';
import { generateResponsiveImages } from '../../scripts/generate-responsive-images.mjs';

test('getTargetWidthsForSource never upscales images', () => {
  assert.deepEqual(getTargetWidthsForSource(480), []);
  assert.deepEqual(getTargetWidthsForSource(432), []);
  assert.deepEqual(getTargetWidthsForSource(800), [480]);
  assert.deepEqual(getTargetWidthsForSource(1080), [480, 800]);
  assert.deepEqual(getTargetWidthsForSource(1600), [480, 800, 1200]);
  assert.deepEqual(getTargetWidthsForSource(2400), [480, 800, 1200, 1600]);
});

test('normalizeEssayWebpUrl and getVariantUrl handle valid and invalid paths', () => {
  assert.equal(
    normalizeEssayWebpUrl('/images/essays/demo/fig_01.webp?v=2'),
    '/images/essays/demo/fig_01.webp',
  );
  assert.equal(normalizeEssayWebpUrl('/images/essays/_variants/demo/fig_01-480w.webp'), null);
  assert.equal(normalizeEssayWebpUrl('/images/essays/demo/fig_01.png'), null);
  assert.equal(normalizeEssayWebpUrl('https://example.com/a.webp'), null);
  assert.equal(normalizeEssayWebpUrl('/images/essays/../../etc/passwd.webp'), null);

  assert.equal(
    getVariantUrl('/images/essays/bio-data-as-a-product/plate-1.webp', 800),
    '/images/essays/_variants/bio-data-as-a-product/plate-1-800w.webp',
  );
});

test('buildResponsiveSrcset builds width-descriptor srcset from manifest and omits upscaled widths', () => {
  const manifest = {
    version: 1,
    widths: RESPONSIVE_WIDTHS,
    images: {
      '/images/essays/demo/wide.webp': {
        width: 2400,
        height: 1200,
        variants: [
          { width: 480, url: '/images/essays/_variants/demo/wide-480w.webp' },
          { width: 800, url: '/images/essays/_variants/demo/wide-800w.webp' },
          { width: 1200, url: '/images/essays/_variants/demo/wide-1200w.webp' },
          { width: 1600, url: '/images/essays/_variants/demo/wide-1600w.webp' },
        ],
      },
      '/images/essays/demo/small.webp': {
        width: 480,
        height: 360,
        variants: [],
      },
    },
  };

  assert.equal(
    buildResponsiveSrcset('/images/essays/demo/wide.webp', { manifest }),
    [
      '/images/essays/_variants/demo/wide-480w.webp 480w',
      '/images/essays/_variants/demo/wide-800w.webp 800w',
      '/images/essays/_variants/demo/wide-1200w.webp 1200w',
      '/images/essays/_variants/demo/wide-1600w.webp 1600w',
      '/images/essays/demo/wide.webp 2400w',
    ].join(', '),
  );
  assert.equal(buildResponsiveSrcset('/images/essays/demo/small.webp', { manifest }), null);
  assert.equal(buildResponsiveSrcset('/images/essays/demo/missing.webp', { manifest }), null);
});

test('generateResponsiveImages generates downscaled variants, caches unchanged images, and prunes stale files', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'responsive-images-'));
  try {
    const publicDir = join(tmp, 'public');
    const essayDir = join(publicDir, 'images', 'essays', 'demo');
    const manifestPath = join(tmp, '.cache', 'manifest.json');
    mkdirSync(essayDir, { recursive: true });

    const largeSrc = join(essayDir, 'large.webp');
    const smallSrc = join(essayDir, 'small.webp');

    await sharp({
      create: { width: 1400, height: 700, channels: 3, background: { r: 220, g: 220, b: 210 } },
    })
      .webp({ quality: 80 })
      .toFile(largeSrc);

    await sharp({
      create: { width: 400, height: 300, channels: 3, background: { r: 200, g: 200, b: 200 } },
    })
      .webp({ quality: 80 })
      .toFile(smallSrc);

    // First run: generates 480, 800, 1200 for large (skips 1600 > 1400), skips small (<= 480)
    const first = await generateResponsiveImages({ publicDir, manifestPath });
    assert.equal(first.totalSources, 2);
    assert.equal(first.encodedVariants, 3);
    assert.equal(first.cachedSources, 0);
    assert.equal(first.skippedSmallSources, 1);

    const v480 = join(publicDir, 'images', 'essays', '_variants', 'demo', 'large-480w.webp');
    const v800 = join(publicDir, 'images', 'essays', '_variants', 'demo', 'large-800w.webp');
    const v1200 = join(publicDir, 'images', 'essays', '_variants', 'demo', 'large-1200w.webp');
    const v1600 = join(publicDir, 'images', 'essays', '_variants', 'demo', 'large-1600w.webp');
    assert.equal(existsSync(v480), true);
    assert.equal(existsSync(v800), true);
    assert.equal(existsSync(v1200), true);
    assert.equal(existsSync(v1600), false);

    const mtimeBefore = statSync(v800).mtimeMs;

    // Second run: 100% cache hit, 0 re-encodes
    const second = await generateResponsiveImages({ publicDir, manifestPath });
    assert.equal(second.encodedVariants, 0);
    assert.equal(second.cachedSources, 2);
    assert.equal(statSync(v800).mtimeMs, mtimeBefore);

    // Loading via manifestPath produces valid srcset
    clearResponsiveManifestCache();
    const data = buildResponsiveImageData('/images/essays/demo/large.webp', { manifestPath });
    assert.ok(data);
    assert.equal(data.originalWidth, 1400);
    assert.equal(
      data.srcset,
      [
        '/images/essays/_variants/demo/large-480w.webp 480w',
        '/images/essays/_variants/demo/large-800w.webp 800w',
        '/images/essays/_variants/demo/large-1200w.webp 1200w',
        '/images/essays/demo/large.webp 1400w',
      ].join(', '),
    );

    // Plant a stale variant file and verify pruning
    const staleFile = join(publicDir, 'images', 'essays', '_variants', 'demo', 'removed-480w.webp');
    writeFileSync(staleFile, Buffer.from('stale'));
    const third = await generateResponsiveImages({ publicDir, manifestPath });
    assert.equal(third.prunedVariants, 1);
    assert.equal(existsSync(staleFile), false);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
