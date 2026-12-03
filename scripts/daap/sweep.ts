/**
 * 在 200 个与调参无关的随机地形上评估玩具模型，并输出图 6 的参考带。
 * 运行：node scripts/daap/sweep.ts
 */
import { writeFileSync } from 'node:fs';
import { makeTerrain, compareForms, createEngine, quantile, type EngineOptions, type TerrainOptions, type ModelOptions } from '../../src/lib/daap/sim.ts';

const SEEDS = Array.from({ length: 200 }, (_, i) => 1000 + i);
const SHARES = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const WEEKS = 8;
const round = (v: number) => Math.round(v * 1000) / 1000;
const share = (n: number, d: number) => round(n / d);

function runEngine(seed: number, s: number | 'random', opt: EngineOptions = {}, topt: TerrainOptions = {}) {
  const e = createEngine(makeTerrain(seed, topt), seed, { ...opt, strategy: s === 'random' ? 'random' : 'active' });
  for (let w = 0; w < WEEKS; w++) e.step(s === 'random' ? 0 : s);
  return e.weeks.map((w) => w.metrics);
}

function forms(seeds: number[], model: ModelOptions = {}, topt: TerrainOptions = {}) {
  const rows = seeds.map((s) => compareForms(makeTerrain(s, topt), s, 96, model));
  const med = (k: 'byproduct' | 'commodity' | 'product' | 'random', m: 'blind' | 'phantom' | 'best') => round(quantile(rows.map((r) => r[k].metrics[m]), 0.5));
  return {
    median: Object.fromEntries((['byproduct', 'commodity', 'product', 'random'] as const).map((k) => [k, { blind: med(k, 'blind'), phantom: med(k, 'phantom'), best: med(k, 'best') }])),
    H1_product_gt_byproduct: share(rows.filter((r) => r.product.metrics.blind > r.byproduct.metrics.blind).length, rows.length),
    H1_product_gt_commodity: share(rows.filter((r) => r.product.metrics.blind > r.commodity.metrics.blind).length, rows.length),
    ref_product_gt_random_blind: share(rows.filter((r) => r.product.metrics.blind > r.random.metrics.blind).length, rows.length),
    ref_product_gt_random_phantom: share(rows.filter((r) => r.product.metrics.phantom < r.random.metrics.phantom).length, rows.length),
    H2_phantom_byproduct_gt_product: share(rows.filter((r) => r.byproduct.metrics.phantom > r.product.metrics.phantom).length, rows.length),
    rows,
  };
}

const started = Date.now();
const main = forms(SEEDS);

const runs: Record<string, ReturnType<typeof runEngine>[]> = {};
for (const s of [...SHARES, 'random' as const]) runs[String(s)] = SEEDS.map((seed) => runEngine(seed, s));

const band = Object.fromEntries(
  Object.entries(runs).map(([k, list]) => [
    k,
    Object.fromEntries(
      (['blind', 'best', 'phantom'] as const).map((m) => [
        m,
        Array.from({ length: WEEKS + 1 }, (_, w) => {
          const v = list.map((r) => r[w][m]);
          return [round(quantile(v, 0.25)), round(quantile(v, 0.5)), round(quantile(v, 0.75))];
        }),
      ]),
    ),
  ]),
);

const wins = (a: string, b: string, m: 'blind' | 'best' | 'phantom') =>
  share(runs[a].filter((r, i) => (m === 'phantom' ? r[WEEKS][m] < runs[b][i][WEEKS][m] : r[WEEKS][m] > runs[b][i][WEEKS][m])).length, SEEDS.length);

const engine = {
  H3_blind_0p4_beats_0: wins('0.4', '0', 'blind'),
  phantom_0p4_beats_0: wins('0.4', '0', 'phantom'),
  blind_0p4_beats_random: wins('0.4', 'random', 'blind'),
  best_0p4_beats_random: wins('0.4', 'random', 'best'),
  best_0p4_beats_1: wins('0.4', '1', 'best'),
  blind_1_beats_0p4: wins('1', '0.4', 'blind'),
  week8: Object.fromEntries(Object.entries(band).map(([k, v]) => [k, { blind: v.blind[WEEKS][1], best: v.best[WEEKS][1], phantom: v.phantom[WEEKS][1] }])),
};

const sub = SEEDS.slice(0, 80);
const sensitivity: Record<string, unknown> = {};
const variants: [string, EngineOptions, TerrainOptions, ModelOptions][] = [
  ['噪声加倍', { noise: 0.07 }, {}, {}],
  ['地形更平滑', {}, { rugged: 1, wavelength: [0.16, 0.4] }, {}],
  ['地形更崎岖', {}, { rugged: 2.4, wavelength: [0.08, 0.2] }, {}],
  ['固定长度尺度', { model: { lengthscales: [0.1] } }, {}, { lengthscales: [0.1] }],
  ['零先验均值', { model: { priorMean: 0.1 } }, {}, { priorMean: 0.1 }],
];
for (const [name, eopt, topt, mopt] of variants) {
  const f = forms(sub, mopt, topt);
  const r = Object.fromEntries((['0', '0.4', '1', 'random'] as const).map((k) => [k, sub.map((s) => runEngine(s, k === 'random' ? 'random' : Number(k), eopt, topt))]));
  const med = (k: string, m: 'blind' | 'best' | 'phantom') => round(quantile(r[k].map((x) => x[WEEKS][m]), 0.5));
  sensitivity[name] = {
    forms: f.median,
    H1_product_gt_byproduct: f.H1_product_gt_byproduct,
    H1_product_gt_commodity: f.H1_product_gt_commodity,
    H2: f.H2_phantom_byproduct_gt_product,
    engine: Object.fromEntries(['0', '0.4', '1', 'random'].map((k) => [k, { blind: med(k, 'blind'), best: med(k, 'best'), phantom: med(k, 'phantom') }])),
    H3: share(r['0.4'].filter((x, i) => x[WEEKS].blind > r['0'][i][WEEKS].blind).length, sub.length),
  };
}

// 校准的成本：每周 8 个锚点占 18 个孔位的 44%。在批次偏移较小时，不校准、全部做构建体可能更好
const costSeeds = SEEDS.slice(0, 100);
const anchorCost: Record<string, unknown> = {};
for (const shift of [0.08, 0.2]) {
  const row: Record<string, unknown> = {};
  for (const mode of ['anchors', 'none'] as const) {
    const runs = costSeeds.map((s) => runEngine(s, 0.4, { batchShift: shift, calibration: mode }));
    row[mode] = {
      blind: round(quantile(runs.map((r) => r[WEEKS].blind), 0.5)),
      phantom: round(quantile(runs.map((r) => r[WEEKS].phantom), 0.5)),
      best: round(quantile(runs.map((r) => r[WEEKS].best), 0.5)),
    };
  }
  anchorCost[String(shift)] = row;
}

// 默认展示的地形：在评估种子里挑形态对比指标最接近中位数的几个
const dist = main.rows.map((r, i) => {
  const t = main.median as Record<string, { blind: number; phantom: number }>;
  const d = (['byproduct', 'commodity', 'product'] as const).reduce((s, k) => s + Math.abs(r[k].metrics.blind - t[k].blind) + 0.5 * Math.abs(r[k].metrics.phantom - t[k].phantom), 0);
  const e = Math.abs(runs['0.4'][i][WEEKS].blind - engine.week8['0.4'].blind) + Math.abs(runs['0'][i][WEEKS].blind - engine.week8['0'].blind);
  return { seed: SEEDS[i], score: round(d + e) };
});
dist.sort((a, b) => a.score - b.score);

const { rows: _rows, ...summary } = main;
writeFileSync(new URL('../../src/data/daap/engine-band.json', import.meta.url), JSON.stringify({ seeds: SEEDS.length, weeks: WEEKS, band }) + '\n');
writeFileSync(new URL('../../src/data/daap/sweep-report.json', import.meta.url), JSON.stringify({ forms: summary, engine, sensitivity, anchorCost, medianSeeds: dist.slice(0, 12) }, null, 2) + '\n');
console.log('done in', ((Date.now() - started) / 1000).toFixed(0), 's');
