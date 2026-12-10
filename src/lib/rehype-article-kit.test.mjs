import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import rehypeArticleKit, { parseWebpDimensions, readWebpDimensions } from './rehype-article-kit.mjs';

function makeVp8Buffer(width, height) {
  const buf = Buffer.alloc(30);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(22, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8 ', 12, 'ascii');
  buf.writeUInt32LE(10, 16);
  buf[23] = 0x9d;
  buf[24] = 0x01;
  buf[25] = 0x2a;
  buf.writeUInt16LE(width & 0x3fff, 26);
  buf.writeUInt16LE(height & 0x3fff, 28);
  return buf;
}

function makeVp8lBuffer(width, height) {
  const buf = Buffer.alloc(25);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(17, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8L', 12, 'ascii');
  buf.writeUInt32LE(5, 16);
  buf[20] = 0x2f;
  const bits = (((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14)) >>> 0;
  buf.writeUInt32LE(bits, 21);
  return buf;
}

function makeVp8xBuffer(width, height) {
  const buf = Buffer.alloc(30);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(22, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8X', 12, 'ascii');
  buf.writeUInt32LE(10, 16);
  const w = width - 1;
  const h = height - 1;
  buf[24] = w & 0xff;
  buf[25] = (w >> 8) & 0xff;
  buf[26] = (w >> 16) & 0xff;
  buf[27] = h & 0xff;
  buf[28] = (h >> 8) & 0xff;
  buf[29] = (h >> 16) & 0xff;
  return buf;
}

test('parseWebpDimensions parses VP8 , VP8L, and VP8X headers accurately', () => {
  assert.deepEqual(parseWebpDimensions(makeVp8Buffer(1920, 1080)), { width: 1920, height: 1080 });
  assert.deepEqual(parseWebpDimensions(makeVp8lBuffer(2400, 1410)), { width: 2400, height: 1410 });
  assert.deepEqual(parseWebpDimensions(makeVp8xBuffer(3840, 2160)), { width: 3840, height: 2160 });
});

test('parseWebpDimensions returns null for non-WebP or malformed headers', () => {
  assert.equal(parseWebpDimensions(Buffer.from('not a webp image at all')), null);
  assert.equal(parseWebpDimensions(Buffer.alloc(10)), null);
  const badVp8 = makeVp8Buffer(100, 100);
  badVp8[23] = 0x00;
  assert.equal(parseWebpDimensions(badVp8), null);
  const badVp8l = makeVp8lBuffer(100, 100);
  badVp8l[20] = 0x00;
  assert.equal(parseWebpDimensions(badVp8l), null);
});

test('rehypeArticleKit annotates nested and figure img nodes and preserves author overrides', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'rehype-article-kit-'));
  try {
    const imgDir = join(tmp, 'images', 'essays', 'demo');
    mkdirSync(imgDir, { recursive: true });
    writeFileSync(join(imgDir, 'lossy.webp'), makeVp8Buffer(1600, 900));
    writeFileSync(join(imgDir, 'lossless.webp'), makeVp8lBuffer(2400, 1410));
    writeFileSync(join(imgDir, 'extended.webp'), makeVp8xBuffer(1200, 800));
    writeFileSync(join(imgDir, 'not-webp.png'), Buffer.from('\x89PNG\r\n\x1a\nfake-png-payload'));

    const cache = new Map();
    const transform = rehypeArticleKit({ publicDir: tmp, cache });

    const tree = {
      type: 'root',
      children: [
        {
          type: 'element',
          tagName: 'p',
          properties: {},
          children: [
            {
              type: 'element',
              tagName: 'img',
              properties: { src: '/images/essays/demo/lossy.webp', alt: 'Lossy diagram' },
              children: [],
            },
          ],
        },
        {
          type: 'element',
          tagName: 'blockquote',
          properties: {},
          children: [
            {
              type: 'element',
              tagName: 'p',
              properties: {},
              children: [
                {
                  type: 'element',
                  tagName: 'img',
                  properties: { src: '/images/essays/demo/lossless.webp', alt: 'Nested lossless' },
                  children: [],
                },
                {
                  type: 'element',
                  tagName: 'img',
                  properties: {
                    src: '/images/essays/demo/extended.webp',
                    loading: 'eager',
                    decoding: 'sync',
                    width: 600,
                    height: 400,
                  },
                  children: [],
                },
              ],
            },
          ],
        },
        {
          type: 'element',
          tagName: 'div',
          properties: {},
          children: [
            {
              type: 'element',
              tagName: 'img',
              properties: { src: '/images/essays/demo/missing.webp' },
              children: [],
            },
            {
              type: 'element',
              tagName: 'img',
              properties: { src: '/images/essays/demo/not-webp.png' },
              children: [],
            },
            {
              type: 'element',
              tagName: 'img',
              properties: { src: 'https://example.com/external.webp' },
              children: [],
            },
            {
              type: 'element',
              tagName: 'img',
              properties: { src: '/images/../../etc/passwd' },
              children: [],
            },
          ],
        },
      ],
    };

    transform(tree, { path: 'src/content/essays/demo.md' });

    // Direct paragraph image keeps button.figure-zoom-trigger wrapper and gets annotations
    const figBtn = tree.children[0].children[0];
    assert.equal(figBtn.tagName, 'button');
    assert.deepEqual(figBtn.properties.className, ['figure-zoom-trigger']);
    const lossyImg = figBtn.children[0];
    assert.equal(lossyImg.properties.loading, 'lazy');
    assert.equal(lossyImg.properties.decoding, 'async');
    assert.equal(lossyImg.properties.width, 1600);
    assert.equal(lossyImg.properties.height, 900);

    // Nested lossless image gets annotations
    const nestedImgs = tree.children[1].children[0].children;
    assert.equal(nestedImgs[0].properties.loading, 'lazy');
    assert.equal(nestedImgs[0].properties.decoding, 'async');
    assert.equal(nestedImgs[0].properties.width, 2400);
    assert.equal(nestedImgs[0].properties.height, 1410);

    // Author-supplied attributes are preserved
    assert.equal(nestedImgs[1].properties.loading, 'eager');
    assert.equal(nestedImgs[1].properties.decoding, 'sync');
    assert.equal(nestedImgs[1].properties.width, 600);
    assert.equal(nestedImgs[1].properties.height, 400);

    // Missing, non-WebP, external, and traversal paths get lazy/async without invalid dimensions
    for (const img of tree.children[2].children) {
      assert.equal(img.properties.loading, 'lazy');
      assert.equal(img.properties.decoding, 'async');
      assert.equal(img.properties.width, undefined);
      assert.equal(img.properties.height, undefined);
    }

    // Cache populated by resolved path and reused even after file removal
    const lossyPath = join(imgDir, 'lossy.webp');
    assert.deepEqual(cache.get(lossyPath), { width: 1600, height: 900 });
    rmSync(lossyPath);
    assert.deepEqual(readWebpDimensions(lossyPath, cache), { width: 1600, height: 900 });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('rehypeArticleKit skips .mdx feature essays', () => {
  const transform = rehypeArticleKit();
  const imgNode = {
    type: 'element',
    tagName: 'img',
    properties: { src: '/images/essays/bioai-physical-economics/fig_01.webp' },
    children: [],
  };
  const tree = {
    type: 'root',
    children: [{ type: 'element', tagName: 'p', properties: {}, children: [imgNode] }],
  };

  transform(tree, { path: 'src/content/essays/bio-data-as-a-product.mdx' });

  assert.equal(tree.children[0].children[0], imgNode);
  assert.equal(imgNode.properties.loading, undefined);
  assert.equal(imgNode.properties.decoding, undefined);
  assert.equal(imgNode.properties.width, undefined);
  assert.equal(imgNode.properties.height, undefined);
});

test('rehypeArticleKit guards figure-zoom-trigger ariaLabel against placeholder alt text', () => {
  const transform = rehypeArticleKit();
  const makeParagraphImg = (alt) => ({
    type: 'element',
    tagName: 'p',
    properties: {},
    children: [
      {
        type: 'element',
        tagName: 'img',
        properties: { src: '/images/essays/demo/fig.webp', alt },
        children: [],
      },
    ],
  });

  const tree = {
    type: 'root',
    children: [
      makeParagraphImg('DBTL 周期时间尺度与成本对比'),
      makeParagraphImg('配图 1'),
      makeParagraphImg('fig_02.webp'),
      makeParagraphImg('   '),
    ],
  };

  transform(tree, { path: 'src/content/essays/demo.md' });

  assert.equal(
    tree.children[0].children[0].properties.ariaLabel,
    '放大查看插图：DBTL 周期时间尺度与成本对比'
  );
  assert.equal(tree.children[1].children[0].properties.ariaLabel, '放大查看插图');
  assert.equal(tree.children[2].children[0].properties.ariaLabel, '放大查看插图');
  assert.equal(tree.children[3].children[0].properties.ariaLabel, '放大查看插图');
});

test('rehypeArticleKit emits srcset, sizes, and data-full-src for essay WebPs and preserves author overrides', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'rehype-article-kit-responsive-'));
  try {
    const imgDir = join(tmp, 'images', 'essays', 'demo');
    mkdirSync(imgDir, { recursive: true });
    writeFileSync(join(imgDir, 'wide.webp'), makeVp8Buffer(2400, 1410));
    writeFileSync(join(imgDir, 'small.webp'), makeVp8Buffer(480, 320));
    writeFileSync(join(imgDir, 'custom.webp'), makeVp8Buffer(1600, 900));

    const manifest = {
      version: 1,
      widths: [480, 800, 1200, 1600],
      images: {
        '/images/essays/demo/wide.webp': {
          width: 2400,
          height: 1410,
          variants: [
            { width: 480, url: '/images/essays/_variants/demo/wide-480w.webp' },
            { width: 800, url: '/images/essays/_variants/demo/wide-800w.webp' },
            { width: 1200, url: '/images/essays/_variants/demo/wide-1200w.webp' },
            { width: 1600, url: '/images/essays/_variants/demo/wide-1600w.webp' },
          ],
        },
        '/images/essays/demo/small.webp': {
          width: 480,
          height: 320,
          variants: [],
        },
        '/images/essays/demo/custom.webp': {
          width: 1600,
          height: 900,
          variants: [
            { width: 480, url: '/images/essays/_variants/demo/custom-480w.webp' },
            { width: 800, url: '/images/essays/_variants/demo/custom-800w.webp' },
            { width: 1200, url: '/images/essays/_variants/demo/custom-1200w.webp' },
          ],
        },
      },
    };

    const transform = rehypeArticleKit({ publicDir: tmp, cache: new Map(), manifest });
    const tree = {
      type: 'root',
      children: [
        {
          type: 'element',
          tagName: 'p',
          properties: {},
          children: [
            {
              type: 'element',
              tagName: 'img',
              properties: { src: '/images/essays/demo/wide.webp', alt: 'Wide figure' },
              children: [],
            },
          ],
        },
        {
          type: 'element',
          tagName: 'p',
          properties: {},
          children: [
            {
              type: 'element',
              tagName: 'img',
              properties: { src: '/images/essays/demo/small.webp', alt: 'Small figure' },
              children: [],
            },
          ],
        },
        {
          type: 'element',
          tagName: 'div',
          properties: {},
          children: [
            {
              type: 'element',
              tagName: 'img',
              properties: {
                src: '/images/essays/demo/custom.webp',
                srcSet: '/custom-1x.webp 1x, /custom-2x.webp 2x',
                sizes: '50vw',
                dataFullSrc: '/images/essays/demo/custom-hires.webp',
              },
              children: [],
            },
            {
              type: 'element',
              tagName: 'img',
              properties: {
                src: '/images/essays/demo/custom.webp',
                sizes: '600px',
              },
              children: [],
            },
          ],
        },
      ],
    };

    transform(tree, { path: 'src/content/essays/demo.md' });

    // Wide essay image receives full srcset, classic sizes, and data-full-src
    const wideImg = tree.children[0].children[0].children[0];
    assert.equal(wideImg.properties.dataFullSrc, '/images/essays/demo/wide.webp');
    assert.equal(
      wideImg.properties.srcSet,
      [
        '/images/essays/_variants/demo/wide-480w.webp 480w',
        '/images/essays/_variants/demo/wide-800w.webp 800w',
        '/images/essays/_variants/demo/wide-1200w.webp 1200w',
        '/images/essays/_variants/demo/wide-1600w.webp 1600w',
        '/images/essays/demo/wide.webp 2400w',
      ].join(', '),
    );
    assert.equal(wideImg.properties.sizes, '(max-width: 980px) calc(100vw - 2rem), 740px');

    // <= 480px essay image gets data-full-src without srcset or sizes
    const smallImg = tree.children[1].children[0].children[0];
    assert.equal(smallImg.properties.dataFullSrc, '/images/essays/demo/small.webp');
    assert.equal(smallImg.properties.srcSet, undefined);
    assert.equal(smallImg.properties.sizes, undefined);

    // Author-supplied srcset, sizes, and data-full-src are preserved
    const [customFullOverride, customSizesOverride] = tree.children[2].children;
    assert.equal(customFullOverride.properties.srcSet, '/custom-1x.webp 1x, /custom-2x.webp 2x');
    assert.equal(customFullOverride.properties.sizes, '50vw');
    assert.equal(customFullOverride.properties.dataFullSrc, '/images/essays/demo/custom-hires.webp');

    assert.equal(customSizesOverride.properties.sizes, '600px');
    assert.ok(customSizesOverride.properties.srcSet.includes('custom-1200w.webp 1200w'));
    assert.equal(customSizesOverride.properties.dataFullSrc, '/images/essays/demo/custom.webp');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
