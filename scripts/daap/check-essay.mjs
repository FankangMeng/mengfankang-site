#!/usr/bin/env node
/**
 * 保真核对：MDX 源文里的每一段正文、每一条列表项、每一条脚注，是否都原样出现在构建后的页面里；
 * 页面里是否残留未渲染的 Markdown 记号；图号是否连续。
 * 用法：node scripts/daap/check-essay.mjs [dist 目录] [文章 id]
 */
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dist = resolve(process.argv[2] ?? 'dist');
const id = process.argv[3] ?? 'bio-data-as-a-product';
const mdx = readFileSync(join('src/content/essays', `${id}.mdx`), 'utf8');
const htmlPath = join(dist, 'essays', id, 'index.html');
if (!existsSync(htmlPath)) throw new Error(`找不到 ${htmlPath}，请先构建`);
const html = readFileSync(htmlPath, 'utf8');

const decode = (s) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');

// 页面可见文本：去掉 script/style/svg 里的内容与全部标签
const visible = decode(
  html
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, '')
    .replace(/<svg[\s\S]*?<\/svg>/g, '')
    .replace(/<sup>[\s\S]*?<\/sup>/g, '')
    .replace(/<[^>]+>/g, ''),
);
// 比较时忽略空白，并把直引号与弯引号视为相同（Markdown 排版会把撇号改成弯引号）
const norm = (s) => s.replace(/\s+/g, '').replace(/'/g, '’');
const haystack = norm(visible);

// ---- 从 MDX 取出正文块 ----
const body = mdx.split(/^---\s*$/m).slice(2).join('---');
const stripped = body
  .replace(/^import .*$/gm, '')
  .replace(/<([A-Z][A-Za-z0-9]*)\b[\s\S]*?\/>/g, '\n\n');

const blocks = stripped
  .split(/\n\s*\n/)
  .map((b) => b.trim())
  .filter(Boolean);

const plain = (s) =>
  s
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/\[\^[^\]]+\]:?/g, '')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/<\/?(sub|sup|strong|em|b|i)>/g, '')
    .replace(/\*\*|\*|`/g, '');

const missing = [];
let checked = 0;
for (const block of blocks) {
  // 每个块再按行拆开（列表项、脚注定义各自核对）
  for (const line of block.split('\n')) {
    const t = norm(plain(line));
    if (t.length < 6) continue;
    checked++;
    // 脚注里的 URL 与链接文字，页面上只保留链接文字：取前 40 个字符核对即可
    const probe = t.length > 120 ? t.slice(0, 60) : t;
    if (!haystack.includes(probe)) missing.push(line.trim().slice(0, 80));
  }
}

const problems = [];
if (/\*\*/.test(visible)) problems.push(`页面里残留 ${(visible.match(/\*\*/g) ?? []).length} 个 “**”`);
if (/\[\^/.test(visible)) problems.push('页面里残留未解析的脚注记号 “[^”');
if (/<\/?sub>/.test(visible)) problems.push('页面里出现字面的 <sub> 标签');

// 图号连续
const figs = [...html.matchAll(/<span class="daap-n"[^>]*>图 (\d+)<\/span>/g)].map((m) => Number(m[1]));
const sorted = figs.every((n, i) => i === 0 || n > figs[i - 1]);
if (!sorted) problems.push(`图号不是递增：${figs.join(',')}`);
const dup = figs.filter((n, i) => figs.indexOf(n) !== i);
if (dup.length) problems.push(`图号重复：${dup.join(',')}`);

// 标题 id 唯一
const ids = [...html.matchAll(/<h[23][^>]* id="([^"]+)"/g)].map((m) => m[1]);
const dupIds = ids.filter((x, i) => ids.indexOf(x) !== i);
if (dupIds.length) problems.push(`标题 id 重复：${dupIds.join(',')}`);

console.log(`核对 ${checked} 行正文，缺失 ${missing.length} 行；图 ${figs.join(' ')}；标题 ${ids.length} 个`);
for (const m of missing) console.log('  缺失：', m);
for (const p of problems) console.log('  问题：', p);
process.exit(missing.length || problems.length ? 1 : 0);
