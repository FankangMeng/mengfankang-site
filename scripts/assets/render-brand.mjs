// 把 VI 2.0 标志转成分享图脚本（generate_og.py）用的 PNG。
// 标志改了之后运行：node scripts/assets/render-brand.mjs
//   regenesis-mark.png        精修版 R 一笔画，放在纸色方块里（分享图右上角）
//   regenesis-lockup-l2.png   L2 双语小号组合标，透明底（分享图右下角，与网站页眉同一文件）
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const HERE = dirname(fileURLToPath(import.meta.url));
const BRAND = join(HERE, '..', '..', 'public', 'brand');

// 与 RegenesisMark.astro / favicon.svg 同一几何
const MARK_PATH =
  'M 20 70 H 210 A 54 54 0 0 1 210 178 H 150 A 54 54 0 0 0 150 286 H 165 C 230 286 272 336 272 400';
const markSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-105.6 -16.6 460 460" width="460" height="460">
  <rect x="-105.6" y="-16.6" width="460" height="460" fill="#EFEFE9"/>
  <g transform="translate(124.4 213.4) scale(0.66) translate(-124.4 -213.4)">
    <path d="${MARK_PATH}" fill="none" stroke="#0D0B0B" stroke-width="43.2" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="-23.2" cy="26.8" r="21.6" fill="#E7141B"/>
  </g>
</svg>`;

await sharp(Buffer.from(markSvg), { density: 288 })
  .resize(600, 600)
  .png()
  .toFile(join(HERE, 'regenesis-mark.png'));

const lockup = await readFile(join(BRAND, 'regenesis-L2-bilingual-small-ink.svg'));
await sharp(lockup, { density: 288 })
  .resize({ height: 240 })
  .png()
  .toFile(join(HERE, 'regenesis-lockup-l2.png'));

console.log('render-brand: wrote regenesis-mark.png, regenesis-lockup-l2.png');
