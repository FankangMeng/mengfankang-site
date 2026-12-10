/**
 * Build-time rehype plugin for WCAG 2.2 SC 3.1.2 (Language of Parts) / Technique H58.
 *
 * Inspects block elements (`p`, `blockquote`, `li`) in both `.md` and `.mdx` essays and
 * adds `lang="en"` when:
 *   1. Neither the element nor any ancestor already carries a `lang` attribute.
 *   2. The element is not `pre`, `code`, or a KaTeX/math container.
 *   3. Its visible text (excluding skipped subtrees and explicitly `lang`-tagged children)
 *      contains zero CJK characters and is not a bare URL.
 *   4. Its visible text contains at least `minWords` (default: 5) Latin-script words,
 *      exempting isolated proper names, acronyms, and short borrowed technical terms.
 */

const TARGET_TAGS = new Set(['p', 'blockquote', 'li']);
const SKIP_SUBTREE_TAGS = new Set(['pre', 'code', 'math', 'script', 'style', 'svg']);
const KATEX_OR_MATH_CLASSES = new Set([
  'katex',
  'katex-display',
  'katex-mathml',
  'katex-html',
  'math',
  'math-inline',
  'math-display',
]);
const BLOCK_BOUNDARY_TAGS = new Set([
  'p',
  'div',
  'li',
  'blockquote',
  'br',
  'tr',
  'td',
  'th',
  'dt',
  'dd',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
]);
const VOID_HTML_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const BARE_URL_RE = /^(?:https?:\/\/|www\.|mailto:)\S+$/i;
const URL_STRIP_RE = /(?:https?:\/\/|www\.|mailto:)\S+/gi;
const LATIN_WORD_RE = /\p{Script=Latin}+(?:['’]\p{Script=Latin}+)?/gu;

const RAW_OPEN_TAG_RE = /^<([a-z][a-z0-9-]*)\b([^>]*)>$/i;
const RAW_CLOSE_TAG_RE = /^<\/([a-z][a-z0-9-]*)\s*>$/i;
const LANG_ATTR_RE = /\blang\s*=\s*(?:"[^"]+"|'[^']+'|[^\s>"']+)/i;

function getClassList(properties) {
  const cls = properties?.className ?? properties?.class;
  if (Array.isArray(cls)) return cls.map(String);
  if (typeof cls === 'string') return cls.split(/\s+/).filter(Boolean);
  return [];
}

function hasOwnLang(node) {
  if (!node || typeof node !== 'object') return false;
  if (node.type === 'element') {
    const lang = node.properties?.lang;
    return typeof lang === 'string' && lang.trim().length > 0;
  }
  if (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') {
    return (
      Array.isArray(node.attributes) &&
      node.attributes.some(
        (attr) =>
          attr &&
          attr.type === 'mdxJsxAttribute' &&
          attr.name === 'lang' &&
          Boolean(attr.value)
      )
    );
  }
  return false;
}

function isSkippedElement(node) {
  if (!node || typeof node !== 'object') return false;
  if (node.type !== 'element') return false;
  if (SKIP_SUBTREE_TAGS.has(node.tagName)) return true;
  const classes = getClassList(node.properties);
  return classes.some((cls) => KATEX_OR_MATH_CLASSES.has(cls));
}

function updateRawLangStack(rawValue, stack) {
  const trimmed = String(rawValue || '').trim();
  const closeMatch = RAW_CLOSE_TAG_RE.exec(trimmed);
  if (closeMatch) {
    const closeTag = closeMatch[1].toLowerCase();
    if (stack.length > 0 && stack[stack.length - 1] === closeTag) {
      stack.pop();
    }
    return;
  }

  const openMatch = RAW_OPEN_TAG_RE.exec(trimmed);
  if (openMatch) {
    const openTag = openMatch[1].toLowerCase();
    const attrs = openMatch[2];
    const selfClosing = attrs.trimEnd().endsWith('/') || VOID_HTML_TAGS.has(openTag);
    if (selfClosing) return;
    if (stack.length > 0 && stack[stack.length - 1] === openTag) {
      stack.push(openTag);
    } else if (stack.length === 0 && LANG_ATTR_RE.test(attrs)) {
      stack.push(openTag);
    }
  }
}

function extractVisibleText(node, isRoot = true) {
  if (!node || typeof node !== 'object') return '';
  if (!isRoot && (isSkippedElement(node) || hasOwnLang(node))) return '';
  if (node.type === 'text') return node.value || '';
  if (!Array.isArray(node.children)) return '';

  const parts = [];
  const rawLangStack = [];

  for (const child of node.children) {
    if (child.type === 'raw') {
      updateRawLangStack(child.value, rawLangStack);
      continue;
    }
    if (rawLangStack.length > 0) continue;

    const piece = extractVisibleText(child, false);
    if (!piece) continue;

    if (child.type === 'element' && BLOCK_BOUNDARY_TAGS.has(child.tagName)) {
      parts.push(` ${piece} `);
    } else {
      parts.push(piece);
    }
  }

  return parts.join('');
}

/**
 * Return true when `text` is a standalone English passage eligible for `lang="en"`:
 * zero CJK characters, not a bare URL, and at least `minWords` Latin-script words.
 */
export function isEnglishPassage(text, minWords = 5) {
  if (typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (CJK_RE.test(trimmed)) return false;
  if (BARE_URL_RE.test(trimmed)) return false;

  const withoutUrls = trimmed.replace(URL_STRIP_RE, ' ');
  const words = withoutUrls.match(LATIN_WORD_RE) ?? [];
  return words.length >= minWords;
}

function walk(node, ancestorHasLang, minWords) {
  if (!node || typeof node !== 'object') return;
  if (isSkippedElement(node)) return;

  const hasLang = ancestorHasLang || hasOwnLang(node);

  if (!hasLang && node.type === 'element' && TARGET_TAGS.has(node.tagName)) {
    const visibleText = extractVisibleText(node, true);
    if (isEnglishPassage(visibleText, minWords)) {
      node.properties = { ...(node.properties || {}), lang: 'en' };
      return;
    }
  }

  if (!Array.isArray(node.children)) return;

  const rawLangStack = [];
  for (const child of node.children) {
    if (child.type === 'raw') {
      updateRawLangStack(child.value, rawLangStack);
      continue;
    }
    walk(child, hasLang || rawLangStack.length > 0, minWords);
  }
}

export default function rehypeLangParts(options = {}) {
  const minWords = options.minWords ?? 5;

  return (tree) => {
    walk(tree, false, minWords);
  };
}
