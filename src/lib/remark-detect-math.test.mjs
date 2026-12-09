import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkMath from 'remark-math';
import remarkCjkFriendly from 'remark-cjk-friendly';
import remarkDetectMath from './remark-detect-math.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const essaysDir = path.resolve(__dirname, '../content/essays');

function stripFrontmatter(source) {
  return source.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
}

async function detectHasMath(markdown) {
  const processor = unified()
    .use(remarkParse)
    .use(remarkMath)
    .use(remarkDetectMath)
    .use(remarkCjkFriendly);

  const file = { value: stripFrontmatter(markdown), data: { astro: { frontmatter: {} } } };
  const tree = processor.parse(file);
  await processor.run(tree, file);
  return Boolean(file.data.astro.frontmatter.hasMath);
}

test('escaped dollar signs in gpt5-autonomous-lab-cfps-cost.md evaluate hasMath to false', async () => {
  const content = fs.readFileSync(path.join(essaysDir, 'gpt5-autonomous-lab-cfps-cost.md'), 'utf8');
  assert.equal(await detectHasMath(content), false);
});

test('currency dollar signs in bio-data-as-a-product.mdx evaluate hasMath to false', async () => {
  const content = fs.readFileSync(path.join(essaysDir, 'bio-data-as-a-product.mdx'), 'utf8');
  assert.equal(await detectHasMath(content), false);
});

test('all published essays without LaTeX math evaluate hasMath to false', async () => {
  const files = fs.readdirSync(essaysDir).filter((f) => f.endsWith('.md') || f.endsWith('.mdx'));
  assert.ok(files.length > 0, 'expected essays in src/content/essays');
  for (const filename of files) {
    const content = fs.readFileSync(path.join(essaysDir, filename), 'utf8');
    assert.equal(await detectHasMath(content), false, `expected hasMath=false for ${filename}`);
  }
});

test('inline LaTeX math fixture ($E = mc^2$) evaluates hasMath to true', async () => {
  const fixture = '# Inline math\n\nEinstein showed that $E = mc^2$ in special relativity.\n';
  assert.equal(await detectHasMath(fixture), true);
});

test('block LaTeX math fixture ($$\\int_0^1 x\\,dx$$) evaluates hasMath to true', async () => {
  const fixture = '# Block math\n\n$$\n\\int_0^1 x\\,dx\n$$\n';
  assert.equal(await detectHasMath(fixture), true);
});
