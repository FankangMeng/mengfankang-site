#!/usr/bin/env node
/**
 * 把专题页的 MDX 源文转成不带组件的纯 Markdown 阅读稿（图件换成方括号占位），
 * 输出到 blogs/02_data_as_product/essay2_data_as_product_revised.md。
 * 用法：node scripts/daap/mdx-to-md.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync('src/content/essays/bio-data-as-a-product.mdx', 'utf8');
const [, fm, ...rest] = src.split(/^---\s*$/m);
let body = rest.join('---');

const title = /title: '([^']+)'/.exec(fm)?.[1] ?? '';
const subtitle = /subtitle: '([^']+)'/.exec(fm)?.[1] ?? '';
const series = /series: '([^']+)'/.exec(fm)?.[1] ?? '';
const date = /date: ([\d-]+)/.exec(fm)?.[1] ?? '';

const figureNames = {
  Fig1Strata: '图 1 · 四层价值链（地层账本，交互）',
  Fig2Forms: '图 2 · 三种数据形态（滚动叙事，含原对比表）',
  Fig3Anchors: '图 3 · 两个同样写着 10 nM 的数字（交互）',
  Fig4Wells: '图 4 · 同样 24 个孔的三种布点（示意）',
  Fig5Contract: '图 5 · 数据契约（交互）',
  Fig6Engine: '图 6 · 闭环数据引擎（可玩的玩具模型）',
  Fig7Factory: '图 7 · 工厂剖面（结构示意）',
  Fig8Frontier: '图 8 · 今天能做成产品的，和还不能的（示意）',
};

body = body.replace(/^import .*$/gm, '');
// Summary：转成要点列表
body = body.replace(/<Summary[\s\S]*?items=\{\[([\s\S]*?)\]\}\s*\/>/, (_, items) => {
  const rows = [...items.matchAll(/label: '([^']+)', text: '([^']+)'/g)];
  return ['**要点**', '', ...rows.map((m) => `- ${m[1]}：${m[2]}`)].join('\n');
});
body = body.replace(/<Plate[\s\S]*?index="([^"]+)"[\s\S]*?caption="([^"]+)"[\s\S]*?\/>/g, (_, idx, cap) => `> 【${idx}】${cap}`);
body = body.replace(/<Ledger kind="(\w+)" \/>/g, (_, k) => (k === 'invoice' ? '> 【插图】成本加成的实验服务报价单（示意）' : '> 【插图】以模型效用为锚的数据产品验收单（示意）'));
body = body.replace(/<(Fig\d\w+) \/>/g, (_, n) => `> 【${figureNames[n] ?? n}】`);
body = body.replace(/<\/?sub>/g, '');
body = body.replace(/\]\((\/essays\/[^)]+)\)/g, '](https://mengfankang.com$1)');
body = body.replace(/\n{3,}/g, '\n\n').trim();

const out = `# ${title}\n\n> ${series} · ${subtitle} · ${date}\n>\n> 本文件由网站的 MDX 源文自动生成（scripts/daap/mdx-to-md.mjs），图件在这里用方括号占位。以网站版本为准。\n\n${body}\n`;
writeFileSync('../blogs/02_data_as_product/essay2_data_as_product_revised.md', out);
console.log('written', out.length, 'chars');
