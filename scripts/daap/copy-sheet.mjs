#!/usr/bin/env node
/**
 * 从构建后的页面里取出所有图件文案（标题、导语、图注、图版题注），供作者逐条确认。
 * 用法：node scripts/daap/copy-sheet.mjs <dist 目录>
 * 输出：../blogs/02_data_as_product/essay2_copy_sheet.md
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dist = resolve(process.argv[2] ?? 'dist');
const html = readFileSync(join(dist, 'essays/bio-data-as-a-product/index.html'), 'utf8');

const text = (s) =>
  (s ?? '')
    .replace(/<svg[\s\S]*?<\/svg>/g, '')
    .replace(/<sub>(.*?)<\/sub>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

const out = ['# 图件文案清单（需要作者确认）', '', '这些文字会以作者署名发布。由 `scripts/daap/copy-sheet.mjs` 从构建后的页面自动提取。', ''];

// 编号图
const figs = [...html.matchAll(/<figure class="daap daap-fig[^"]*"[^>]*id="(fig-\d+)"[\s\S]*?<\/figure>/g)];
for (const m of figs) {
  const f = m[0];
  const n = /<span class="daap-n">([^<]+)<\/span>/.exec(f)?.[1] ?? m[1];
  const kicker = text(/<div class="daap-kicker">([\s\S]*?)<\/div>/.exec(f)?.[1]).replace(n, '').trim();
  const title = text(/<div class="daap-title">([\s\S]*?)<\/div>/.exec(f)?.[1]);
  const dek = text(/<div class="daap-dek">([\s\S]*?)<\/div>/.exec(f)?.[1]);
  const note = text(/<div class="daap-note-body">([\s\S]*?)<\/div>/.exec(f)?.[1] ?? /<figcaption class="daap-note">([\s\S]*?)<\/figcaption>/.exec(f)?.[1]);
  out.push(`## ${n} · ${kicker}`, '', `**标题**：${title}`, '');
  if (dek) out.push(`**导语**：${dek}`, '');
  if (note) out.push(`**图注**：${note}`, '');
}

// 图版
const plates = [...html.matchAll(/<figcaption class="daap-plate__cap">([\s\S]*?)<\/figcaption>/g)].map((m) => text(m[1]));
if (plates.length) out.push('## 图版题注', '', ...plates.map((p) => `- ${p}`), '');

// 题图
const hero = /<figcaption class="feature-hero-cap[^"]*">([\s\S]*?)<\/figcaption>/.exec(html)?.[1];
if (hero) out.push('## 题图题注', '', text(hero), '');

// 单据
const caps = [...html.matchAll(/<figcaption class="ledger-cap">([\s\S]*?)<\/figcaption>/g)].map((m) => text(m[1]));
if (caps.length) out.push('## 单据图注', '', ...caps.map((c) => `- ${c}`), '');

// 读图说明
const note = /<p class="daap-legend-card__note">([\s\S]*?)<\/p>/.exec(html)?.[1];
if (note) out.push('## 读图说明（图例卡）', '', text(note), '');

writeFileSync('../blogs/02_data_as_product/essay2_copy_sheet.md', out.join('\n') + '\n');
console.log('figures', figs.length, 'plates', plates.length);
