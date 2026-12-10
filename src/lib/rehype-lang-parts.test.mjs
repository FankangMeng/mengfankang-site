import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkMath from 'remark-math';
import remarkCjkFriendly from 'remark-cjk-friendly';
import remarkRehype from 'remark-rehype';
import rehypeKatex from 'rehype-katex';
import rehypeLangParts, { isEnglishPassage } from './rehype-lang-parts.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const essaysDir = path.resolve(__dirname, '../content/essays');

function stripFrontmatter(source) {
  return source.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
}

async function runMarkdownPipeline(markdown, filePath = 'src/content/essays/fixture.md') {
  const processor = unified()
    .use(remarkParse)
    .use(remarkMath)
    .use(remarkCjkFriendly)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeKatex)
    .use(rehypeLangParts);

  const file = { value: stripFrontmatter(markdown), path: filePath };
  const mdast = processor.parse(file);
  return processor.run(mdast, file);
}

function findElements(node, predicate, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (node.type === 'element' && predicate(node)) out.push(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) findElements(child, predicate, out);
  }
  return out;
}

function textOf(node) {
  if (!node || typeof node !== 'object') return '';
  if (node.type === 'text') return node.value || '';
  return (node.children || []).map(textOf).join('');
}

test('isEnglishPassage enforces 5-word minimum, zero-CJK, and bare-URL exclusions', () => {
  assert.equal(isEnglishPassage('CRISPR-Cas9 and AlphaFold'), false);
  assert.equal(isEnglishPassage('Tom Ellis Lab'), false);
  assert.equal(isEnglishPassage('https://twitter.com/ProfTomEllis/status/1280982288797446144'), false);
  assert.equal(isEnglishPassage('www.example.com/some/very/long/english/path/here'), false);
  assert.equal(isEnglishPassage('Link: https://example.com/a/b/c/d/e/f'), false);
  assert.equal(isEnglishPassage('合成生物学 is engineering biology for the future'), false);
  assert.equal(
    isEnglishPassage('These results expand the scope of molecular structures that might support life.'),
    true
  );
});

test('tags pure English blockquotes once on blockquote without redundant child lang', async () => {
  const md = fs.readFileSync(path.join(essaysDir, 'my-synthetic-biology-journey.md'), 'utf8');
  const tree = await runMarkdownPipeline(md);

  const quotes = findElements(tree, (n) => n.tagName === 'blockquote');
  const muskQuote = quotes.find((q) => textOf(q).includes('spacefaring civilization'));
  assert.ok(muskQuote, 'expected Musk blockquote');
  assert.equal(muskQuote.properties?.lang, 'en');

  const innerParagraphs = findElements(muskQuote, (n) => n.tagName === 'p');
  assert.ok(innerParagraphs.length > 0);
  for (const p of innerParagraphs) {
    assert.equal(p.properties?.lang, undefined);
  }
});

test('tags only the English paragraph inside a bilingual blockquote', async () => {
  const md = fs.readFileSync(
    path.join(essaysDir, 'synthetic-biologists-should-think-about-future.md'),
    'utf8'
  );
  const tree = await runMarkdownPipeline(md);

  const quotes = findElements(tree, (n) => n.tagName === 'blockquote');
  const bilingualQuote = quotes.find((q) => textOf(q).includes('light of evolution'));
  assert.ok(bilingualQuote, 'expected bilingual blockquote');
  assert.equal(bilingualQuote.properties?.lang, undefined);

  const paragraphs = findElements(bilingualQuote, (n) => n.tagName === 'p');
  assert.equal(paragraphs.length, 2);
  assert.equal(paragraphs[0].properties?.lang, 'en');
  assert.equal(paragraphs[1].properties?.lang, undefined);
});

test('tags English bullet-list and single-sentence blockquotes in endless-possibilities-of-life.md', async () => {
  const md = fs.readFileSync(path.join(essaysDir, 'endless-possibilities-of-life.md'), 'utf8');
  const tree = await runMarkdownPipeline(md);

  const quotes = findElements(tree, (n) => n.tagName === 'blockquote');
  const bulletQuote = quotes.find((q) => textOf(q).includes('interbase hydrogen bonds'));
  const cosmosQuote = quotes.find((q) => textOf(q).includes('life throughout the cosmos'));

  assert.ok(bulletQuote, 'expected English bullet-list blockquote');
  assert.equal(bulletQuote.properties?.lang, 'en');
  for (const li of findElements(bulletQuote, (n) => n.tagName === 'li')) {
    assert.equal(li.properties?.lang, undefined);
  }

  assert.ok(cosmosQuote, 'expected cosmos blockquote');
  assert.equal(cosmosQuote.properties?.lang, 'en');
});

test('tags all 15 English citations and leaves mixed acknowledgement paragraph untagged', async () => {
  const md = fs.readFileSync(
    path.join(essaysDir, 'second-decade-of-synthetic-biology.md'),
    'utf8'
  );
  const tree = await runMarkdownPipeline(md);

  const lists = findElements(tree, (n) => n.tagName === 'ol');
  const refList = lists.find((ol) => textOf(ol).includes('Gibson, D. G.'));
  assert.ok(refList, 'expected references ordered list');

  const items = findElements(refList, (n) => n.tagName === 'li');
  assert.equal(items.length, 15);
  for (const item of items) {
    assert.equal(item.properties?.lang, 'en');
  }

  const ackParagraph = findElements(
    tree,
    (n) => n.tagName === 'p' && textOf(n).includes('特别鸣谢')
  )[0];
  assert.ok(ackParagraph, 'expected acknowledgement paragraph');
  assert.equal(ackParagraph.properties?.lang, undefined);
});

test('skips bare URLs, code blocks, inline-code-only paragraphs, and KaTeX math containers', async () => {
  const md = [
    'https://github.com/FankangMeng/mengfankang-site/blob/main/src/pages/about.astro',
    '',
    '```js',
    'const message = "This is a code block with more than five English words";',
    '```',
    '',
    '`this inline code snippet has more than five English words`',
    '',
    '$$\\text{This math formula has more than five English words}$$',
    '',
    'This is a normal English paragraph that should be tagged.',
  ].join('\n');

  const tree = await runMarkdownPipeline(md);

  const preNodes = findElements(tree, (n) => n.tagName === 'pre');
  assert.equal(preNodes.length, 1);
  assert.equal(preNodes[0].properties?.lang, undefined);

  const codeNodes = findElements(tree, (n) => n.tagName === 'code');
  for (const code of codeNodes) {
    assert.equal(code.properties?.lang, undefined);
  }

  const katexNodes = findElements(tree, (n) => {
    const cls = n.properties?.className || [];
    return Array.isArray(cls) && cls.some((c) => String(c).startsWith('katex'));
  });
  assert.ok(katexNodes.length > 0, 'expected KaTeX nodes');
  for (const k of katexNodes) {
    assert.equal(k.properties?.lang, undefined);
  }

  const tagged = findElements(tree, (n) => n.properties?.lang === 'en');
  assert.equal(tagged.length, 1);
  assert.equal(tagged[0].tagName, 'p');
  assert.ok(textOf(tagged[0]).includes('normal English paragraph'));
});

test('respects explicit lang attributes on elements, ancestors, MDX JSX, and inline raw HTML', () => {
  const transform = rehypeLangParts();

  const tree = {
    type: 'root',
    children: [
      {
        type: 'element',
        tagName: 'p',
        properties: { lang: 'fr' },
        children: [{ type: 'text', value: 'Bonjour tout le monde ceci est un texte en francais.' }],
      },
      {
        type: 'element',
        tagName: 'div',
        properties: { lang: 'de' },
        children: [
          {
            type: 'element',
            tagName: 'p',
            properties: {},
            children: [{ type: 'text', value: 'Guten Tag das ist ein Satz mit mehr als funf Wortern.' }],
          },
        ],
      },
      {
        type: 'mdxJsxFlowElement',
        name: 'div',
        attributes: [{ type: 'mdxJsxAttribute', name: 'lang', value: 'es' }],
        children: [
          {
            type: 'element',
            tagName: 'p',
            properties: {},
            children: [{ type: 'text', value: 'Hola mundo esto es una frase con mas de cinco palabras.' }],
          },
        ],
      },
      {
        type: 'element',
        tagName: 'p',
        properties: {},
        children: [
          { type: 'raw', value: '<span lang="fr">' },
          { type: 'text', value: 'Bonjour tout le monde ceci est un texte en francais.' },
          { type: 'raw', value: '</span>' },
        ],
      },
      {
        type: 'element',
        tagName: 'p',
        properties: {},
        children: [{ type: 'text', value: 'This MDX paragraph contains more than five English words.' }],
      },
    ],
  };

  transform(tree, { path: 'src/content/essays/bio-data-as-a-product.mdx' });

  assert.equal(tree.children[0].properties.lang, 'fr');
  assert.equal(tree.children[1].children[0].properties.lang, undefined);
  assert.equal(tree.children[2].children[0].properties.lang, undefined);
  assert.equal(tree.children[3].properties.lang, undefined);
  assert.equal(tree.children[4].properties.lang, 'en');
});
