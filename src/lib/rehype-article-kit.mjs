import { closeSync, openSync, readSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isPlaceholderAlt } from './figure-alt.mjs';
import {
  CLASSIC_ESSAY_SIZES,
  buildResponsiveImageData,
  normalizeEssayWebpUrl,
} from './responsive-images.mjs';

/**
 * VI 2.0 文内固定元素（画板 05）：把文章当一段序列来排。
 *   - 每个正文二级标题前插入小节标号：第一节「ATG 01」（起始密码子），之后「§ 02」……
 *     标题本身已带编号（如「01 …」「第一部分」）时只放密码子标签，不重复数字。
 *     参考文献、致谢等收尾标题不编号。标号是标题前的独立元素，不改动标题文字和锚点。
 *   - 正文里的分隔线 <hr> 换成密码子分隔（三条一组，中间一组红）。
 *   - 正文里的 <img> 自动补齐 loading="lazy"、decoding="async" 与 WebP 原始宽高（width/height）。
 * 只处理普通版式的 .md 文章；专题版式（.mdx）有自己的版式规则，跳过。
 */
const SKIP_TITLES = /^(参考文献|参考资料|参考|references?|致谢|注释|来源|延伸阅读)/i;
const NUMBERED = /^\s*(\d{1,2}[\s.、．:：]|[0-9０-９]{2}\b|第[一二三四五六七八九十0-9]+[部章节篇]|[一二三四五六七八九十]+[、.．]|part\s*\d)/i;

const DEFAULT_PUBLIC_DIR = fileURLToPath(new URL('../../public', import.meta.url));
const WEBP_HEADER_BYTES = 30;
const dimensionCache = new Map();

/**
 * Parse intrinsic pixel dimensions from a WebP binary header buffer.
 * Supports lossy (`VP8 `), lossless (`VP8L`), and extended (`VP8X`) chunks.
 * Returns `{ width, height }` or `null` if the buffer is not a valid WebP header.
 */
export function parseWebpDimensions(buf) {
  if (!buf || buf.length < 25) return null;
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') {
    return null;
  }

  const chunk = buf.toString('ascii', 12, 16);
  let width = 0;
  let height = 0;

  if (chunk === 'VP8 ') {
    if (buf.length < 30) return null;
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null;
    width = buf.readUInt16LE(26) & 0x3fff;
    height = buf.readUInt16LE(28) & 0x3fff;
  } else if (chunk === 'VP8L') {
    if (buf[20] !== 0x2f) return null;
    const bits = buf.readUInt32LE(21);
    width = (bits & 0x3fff) + 1;
    height = ((bits >>> 14) & 0x3fff) + 1;
  } else if (chunk === 'VP8X') {
    if (buf.length < 30) return null;
    width = (buf[24] | (buf[25] << 8) | (buf[26] << 16)) + 1;
    height = (buf[27] | (buf[28] << 8) | (buf[29] << 16)) + 1;
  } else {
    return null;
  }

  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    return null;
  }
  return { width, height };
}

/**
 * Read and cache WebP dimensions for a resolved file path.
 * Only reads the first 30 bytes of the file.
 */
export function readWebpDimensions(filePath, cache = dimensionCache) {
  if (cache.has(filePath)) return cache.get(filePath);

  let dims = null;
  let fd;
  try {
    fd = openSync(filePath, 'r');
    const buf = Buffer.alloc(WEBP_HEADER_BYTES);
    const bytesRead = readSync(fd, buf, 0, WEBP_HEADER_BYTES, 0);
    dims = parseWebpDimensions(buf.subarray(0, bytesRead));
  } catch {
    dims = null;
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
        // Ignore close errors.
      }
    }
  }

  cache.set(filePath, dims);
  return dims;
}

function resolvePublicImagePath(src, publicDir) {
  if (typeof src !== 'string' || !src.startsWith('/images/')) return null;
  const cleanSrc = src.split(/[?#]/, 1)[0];
  let decoded;
  try {
    decoded = decodeURIComponent(cleanSrc);
  } catch {
    return null;
  }
  const root = resolve(publicDir);
  const resolved = resolve(root, `.${decoded}`);
  if (resolved !== root && !resolved.startsWith(root + sep)) return null;
  return resolved;
}

function annotateImages(node, publicDir, cache, responsiveOptions) {
  if (!node || typeof node !== 'object') return;

  if (node.type === 'element' && node.tagName === 'img') {
    const props = (node.properties ??= {});
    if (props.loading == null) props.loading = 'lazy';
    if (props.decoding == null) props.decoding = 'async';

    const resolvedPath = resolvePublicImagePath(props.src, publicDir);
    if (resolvedPath) {
      const dims = readWebpDimensions(resolvedPath, cache);
      if (dims) {
        if (props.width == null) props.width = dims.width;
        if (props.height == null) props.height = dims.height;
      }

      const cleanEssayUrl = normalizeEssayWebpUrl(props.src);
      if (cleanEssayUrl) {
        if (props.dataFullSrc == null && props['data-full-src'] == null) {
          props.dataFullSrc = cleanEssayUrl;
        }
        const hasAuthorSrcset = props.srcSet != null || props.srcset != null;
        if (!hasAuthorSrcset) {
          const responsive = buildResponsiveImageData(cleanEssayUrl, {
            ...responsiveOptions,
            publicDir,
            originalWidth: dims?.width,
            originalHeight: dims?.height,
          });
          if (responsive) {
            props.srcSet = responsive.srcset;
            if (props.sizes == null) {
              props.sizes = CLASSIC_ESSAY_SIZES;
            }
          }
        }
      }
    }
    return;
  }

  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      annotateImages(child, publicDir, cache, responsiveOptions);
    }
  }
}

function textOf(node) {
  if (node.type === 'text') return node.value;
  return (node.children || []).map(textOf).join('');
}

const span = (className, value) => ({
  type: 'element',
  tagName: 'span',
  properties: { className: [className] },
  children: [{ type: 'text', value }],
});

export default function rehypeArticleKit(options = {}) {
  const publicDir = options.publicDir ?? DEFAULT_PUBLIC_DIR;
  const cache = options.cache ?? dimensionCache;
  const responsiveOptions = {
    manifest:
      options.manifest !== undefined
        ? options.manifest
        : options.publicDir && !options.manifestPath
          ? null
          : undefined,
    manifestPath: options.manifestPath,
  };

  return (tree, file) => {
    const filePath = String(file?.path || file?.history?.[0] || '');
    if (filePath.endsWith('.mdx')) return;

    let n = 0;
    const out = [];
    for (const node of tree.children) {
      if (node.type === 'element' && node.tagName === 'h2') {
        const title = textOf(node).trim();
        if (!SKIP_TITLES.test(title)) {
          n += 1;
          const parts = [span('sec-codon', n === 1 ? 'ATG' : '§')];
          if (!NUMBERED.test(title)) parts.push(span('sec-num', String(n).padStart(2, '0')));
          out.push({
            type: 'element',
            tagName: 'div',
            properties: { className: ['sec-mark', n === 1 ? 'sec-mark--start' : 'sec-mark--next'], ariaHidden: 'true' },
            children: parts,
          });
        }
      }
      if (node.type === 'element' && node.tagName === 'hr') {
        node.properties = { ...(node.properties || {}), className: ['codon-rule'] };
      }
      if (node.type === 'element' && node.tagName === 'p' && Array.isArray(node.children)) {
        const meaningful = node.children.filter(
          (child) => !(child.type === 'text' && !child.value.trim())
        );
        if (
          meaningful.length > 0 &&
          meaningful.every((child) => child.type === 'element' && child.tagName === 'img')
        ) {
          node.children = meaningful.map((imgNode) => {
            const alt = String(imgNode.properties?.alt || '').trim();
            const hasDescriptiveAlt = !isPlaceholderAlt(alt);
            return {
              type: 'element',
              tagName: 'button',
              properties: {
                type: 'button',
                className: ['figure-zoom-trigger'],
                ariaLabel: hasDescriptiveAlt ? `放大查看插图：${alt}` : '放大查看插图',
              },
              children: [imgNode],
            };
          });
        }
      }
      annotateImages(node, publicDir, cache, responsiveOptions);
      out.push(node);
    }
    tree.children = out;
  };
}
