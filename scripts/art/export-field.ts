/**
 * 把示意地形导出给版画脚本。高度场与网页交互图使用同一份 sim.ts。
 * 用法：node scripts/art/export-field.ts <输出目录> <seed> <x0> <y0> <x1> <y1> <宽> <高>
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { makeTerrain, truth, viability, byproduct, commodity, product, createEngine, predictMean } from '../../src/lib/daap/sim.ts';

const [out, seed, x0, y0, x1, y1, w, h] = process.argv.slice(2);
if (!h) throw new Error('参数不足');
const [W, H] = [Number(w), Number(h)];
const view = [Number(x0), Number(y0), Number(x1), Number(y1)];
const t = makeTerrain(Number(seed));

const height = new Float32Array(W * H);
const alive = new Float32Array(W * H);
for (let j = 0; j < H; j++) {
  const y = view[1] + ((j + 0.5) / H) * (view[3] - view[1]);
  for (let i = 0; i < W; i++) {
    const x = view[0] + ((i + 0.5) / W) * (view[2] - view[0]);
    height[j * W + i] = truth(t, x, y);
    alive[j * W + i] = viability(t, x, y);
  }
}

const engine = createEngine(t, Number(seed));
for (let k = 0; k < 8; k++) engine.step(0.4);
const full = engine.weeks[engine.weeks.length - 1];

// 第 8 周的模型认知（40% 探索），用来在尾图上叠一层“模型以为的功能边界”
const mu = new Float32Array(W * H);
for (let j = 0; j < H; j++) {
  const y = Math.min(1, Math.max(0, view[1] + ((j + 0.5) / H) * (view[3] - view[1])));
  for (let i = 0; i < W; i++) {
    const x = Math.min(1, Math.max(0, view[0] + ((i + 0.5) / W) * (view[2] - view[0])));
    mu[j * W + i] = predictMean(full.model, { x, y });
  }
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'mu.f32'), Buffer.from(mu.buffer));
writeFileSync(join(out, 'height.f32'), Buffer.from(height.buffer));
writeFileSync(join(out, 'alive.f32'), Buffer.from(alive.buffer));
writeFileSync(
  join(out, 'points.json'),
  JSON.stringify({
    view,
    tau: t.tau,
    hit: t.hit,
    anchors: t.anchors,
    peaks: t.peaks.map(({ x, y, h }) => ({ x, y, h })),
    byproduct: byproduct(t, 96, Number(seed)).recorded,
    commodity: commodity(t, 96, Number(seed)).recorded,
    product: product(t, 96, Number(seed)).recorded,
    survey: full.recorded,
  }),
);
