/**
 * 玩具模型的单元测试与“事先写下的假设”的回归检查（没有版本库可以证明先后，只当作回归检查）。
 * 运行：npm run test:daap
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  TAU,
  blindMask,
  byproduct,
  commodity,
  compareForms,
  createEngine,
  evaluate,
  fit,
  makeTerrain,
  predict,
  predictMean,
  predictMeanGrid,
  product,
  PRODUCT_ANCHORS,
  randomForm,
  rng,
  selectBatch,
  spearman,
  truth,
  viability,
  type Model,
  type Terrain,
} from '../../src/lib/daap/sim.ts';
import { PAD, sampleField } from '../../src/lib/daap/contours.ts';

const report = JSON.parse(readFileSync(new URL('../../src/data/daap/sweep-report.json', import.meta.url), 'utf8'));

test('随机数：同一种子给出同一序列，不同种子不同', () => {
  const a = rng(7);
  const b = rng(7);
  const c = rng(8);
  const xs = [a(), a(), a()];
  assert.deepEqual(xs, [b(), b(), b()]);
  assert.notEqual(xs[0], c());
});

test('地形：真实功能值落在 [0,1]，且由种子唯一决定', () => {
  const t1 = makeTerrain(1118);
  const t2 = makeTerrain(1118);
  for (let i = 0; i < 200; i++) {
    const x = (i * 0.37) % 1.2 - 0.1;
    const y = (i * 0.61) % 1.2 - 0.1;
    const v = truth(t1, x, y);
    assert.ok(v >= 0 && v <= 1);
    assert.equal(v, truth(t2, x, y));
  }
});

test('地形：存在有功能的区域，也存在失活悬崖', () => {
  const t = makeTerrain(1118);
  let functional = 0;
  let dead = 0;
  for (let j = 0; j < 40; j++)
    for (let i = 0; i < 40; i++) {
      const x = (i + 0.5) / 40;
      const y = (j + 0.5) / 40;
      if (truth(t, x, y) > TAU) functional++;
      if (viability(t, x, y) < 0.5) dead++;
    }
  assert.ok(functional > 100 && functional < 900, `功能区面积 ${functional}`);
  assert.ok(dead > 20, `失活区面积 ${dead}`);
});

test('内参锚点：8 个，彼此分开，覆盖强到失活', () => {
  const t = makeTerrain(1118);
  assert.equal(t.anchors.length, 8);
  const vals = t.anchors.map((a) => truth(t, a.x, a.y));
  assert.ok(Math.max(...vals) > 0.7);
  assert.ok(Math.min(...vals) < TAU);
});

test('高斯过程：在训练点上预测接近观测值，远处回到先验均值', () => {
  const samples = [
    { x: 0.2, y: 0.2, v: 0.9, batch: 0 },
    { x: 0.25, y: 0.22, v: 0.85, batch: 0 },
    { x: 0.8, y: 0.8, v: 0.1, batch: 0 },
  ];
  const m = fit(samples, { noise: 0.02 });
  assert.ok(Math.abs(predictMean(m, samples[0]) - 0.9) < 0.1);
  const far = predict(m, { x: 0.5, y: 0.0 });
  assert.ok(far.sd > predict(m, samples[0]).sd);
});

test('Spearman：单调变换不变，反向为 -1', () => {
  const a = [1, 2, 3, 4, 5];
  assert.ok(Math.abs(spearman(a, a.map((v) => v * v)) - 1) < 1e-9);
  assert.ok(Math.abs(spearman(a, a.slice().reverse()) + 1) < 1e-9);
});

test('副产品：只记录高于阈值的结果；样本都落在已知山头附近', () => {
  const t = makeTerrain(1118);
  const c = byproduct(t, 96, 1118);
  assert.equal(c.tested.length, 96);
  assert.ok(c.recorded.every((s) => s.v > t.tau || s === c.recorded[0]));
  assert.ok(c.recorded.length <= c.tested.length);
});

test('静态商品：四个来源，每个来源都有样本', () => {
  const t = makeTerrain(1118);
  const c = commodity(t, 96, 1118);
  assert.equal(c.recorded.length, 96);
  assert.deepEqual([...new Set(c.recorded.map((s) => s.batch))].sort(), [0, 1, 2, 3]);
});

test('数据产品：孔位总数等于预算（锚点每轮重复测量也占孔位），记录里每个锚点只出现一次', () => {
  const t = makeTerrain(1118);
  const c = product(t, 96, 1118);
  const anchors = c.recorded.filter((s) => s.anchor);
  assert.equal(anchors.length, PRODUCT_ANCHORS);
  assert.equal(c.recorded.length - anchors.length + PRODUCT_ANCHORS * 4, 96);
});

test('均匀随机对照：孔位数等于预算', () => {
  const t = makeTerrain(1118);
  assert.equal(randomForm(t, 96, 1118).recorded.length, 96);
});

test('选点：数量正确、不重复，探索比例决定探索名额', () => {
  const t = makeTerrain(1118);
  const past = byproduct(t, 24, 1118);
  const m = fit(past.recorded);
  const picks = selectBatch(m, 10, 0.4, past.tested, t.tau);
  assert.equal(picks.length, 10);
  assert.equal(new Set(picks.map((p) => `${p.x}:${p.y}`)).size, 10);
  assert.equal(picks.filter((p) => p.why !== 'exploit').length, 4);
  assert.equal(selectBatch(m, 10, 0, past.tested, t.tau).filter((p) => p.why !== 'exploit').length, 0);
});

test('引擎：每周增加 10 个构建体与 8 个锚点，第 0 周为历史数据', () => {
  const t = makeTerrain(1118);
  const e = createEngine(t, 1118);
  const w0 = e.weeks[0].recorded.length;
  e.step(0.4);
  const w1 = e.weeks[1];
  assert.equal(w1.picks.length, 10);
  assert.equal(w1.tested.length, e.weeks[0].tested.length + 10);
  assert.ok(w1.recorded.length >= w0 + 10 + 8);
});

test('同一地形、同一种子：结果可复现', () => {
  const t = makeTerrain(1005);
  const a = compareForms(t, 1005).product.metrics;
  const b = compareForms(makeTerrain(1005), 1005).product.metrics;
  assert.deepEqual(a, b);
});

/* ---- 事先写下的假设：扫描结果必须仍然成立，否则图说要改，而不是改地形 ---- */

test('H1 产品形态的盲区排序能力高于副产品与静态商品（>=80% 的地形）', () => {
  assert.ok(report.forms.H1_product_gt_byproduct >= 0.8);
  assert.ok(report.forms.H1_product_gt_commodity >= 0.8);
});

test('H2 副产品形态的假高地占比高于产品形态（>=80% 的地形）', () => {
  assert.ok(report.forms.H2_phantom_byproduct_gt_product >= 0.8);
});

test('H3 40% 探索在第 8 周的盲区排序能力高于 0% 探索（>=80% 的地形）', () => {
  assert.ok(report.engine.H3_blind_0p4_beats_0 >= 0.8);
});

test('如实记录：随机撒点在盲区排序上并不输给 40% 主动探索（图 6 说明里已写明）', () => {
  assert.ok(report.engine.blind_0p4_beats_random < 0.5, '若这条不再成立，需要同步修改图 6 的说明文字');
});

test('如实记录：探索越多盲区排序越高，已测最高值直到 90% 才受影响；没有指向某个“最优比例”', () => {
  const w = report.engine.week8;
  const shares = ['0', '0.1', '0.2', '0.3', '0.4', '0.5', '0.6', '0.7', '0.8', '0.9', '1'];
  for (let i = 1; i < shares.length; i++) {
    assert.ok(w[shares[i]].blind >= w[shares[i - 1]].blind - 0.01, `盲区排序在 ${shares[i]} 处下降`);
  }
  assert.ok(Math.abs(w['0.9'].best - w['0'].best) < 0.02, '最优变体在 0%–90% 之间应几乎不变');
  assert.ok(w['1'].best < w['0.9'].best - 0.03, '全部探索时最优变体应下降');
});

test('如实记录：均匀随机对照在盲区排序上不输给数据产品形态（图 2 说明里已写明）', () => {
  assert.ok(report.forms.median.random.blind >= report.forms.median.product.blind - 0.01);
});

test('如实记录：校准有成本，批次偏移小时不校准反而更好，偏移大时才划算（图 6 说明里已写明）', () => {
  assert.ok(report.anchorCost['0.08'].none.blind >= report.anchorCost['0.08'].anchors.blind);
  assert.ok(report.anchorCost['0.2'].anchors.blind > report.anchorCost['0.2'].none.blind);
});

test('实时复算：在 12 块评估地形上，数据产品形态的盲区排序高于副产品与静态商品（不只读报告文件）', () => {
  let ok = 0;
  const seeds = Array.from({ length: 12 }, (_, i) => 1000 + i * 13);
  for (const seed of seeds) {
    const f = compareForms(makeTerrain(seed), seed);
    if (f.product.metrics.blind > f.byproduct.metrics.blind && f.product.metrics.blind > f.commodity.metrics.blind) ok++;
  }
  assert.ok(ok >= 10, `只有 ${ok}/12 块地形成立`);
});

test('predictMean 与 predict().mu 数值一致', () => {
  const t = makeTerrain(1118);
  const past = byproduct(t, 24, 1118);
  const m = fit(past.recorded);
  for (let j = 0; j < 10; j++) {
    for (let i = 0; i < 10; i++) {
      const p = { x: (i + 0.5) / 10, y: (j + 0.5) / 10 };
      const mean = predictMean(m, p);
      const { mu } = predict(m, p);
      assert.ok(Math.abs(mean - mu) <= 1e-12, `predictMean=${mean} vs predict().mu=${mu}`);
    }
  }
});

test('evaluate 按地形实例缓存真值：同一种子不同 TerrainOptions 互不串用', () => {
  const smooth = makeTerrain(1118, { rugged: 0.2 });
  const rugged = makeTerrain(1118, { rugged: 3.5 });
  assert.equal(smooth.seed, rugged.seed);

  const past = byproduct(smooth, 24, 1118);
  const mask = blindMask(past.tested);
  const model = fit(past.recorded);

  const mSmooth1 = evaluate(smooth, model, mask, past.tested);
  const mRugged = evaluate(rugged, model, mask, past.tested);
  const mSmooth2 = evaluate(smooth, model, mask, past.tested);

  assert.deepEqual(mSmooth1, mSmooth2);
  assert.notEqual(mSmooth1.blind, mRugged.blind);
});

test('手动构造未预计算 cos/sin 的 Terrain 字面量仍能正常计算 truth 与 viability', () => {
  const t = makeTerrain(1118);
  const stripped: Terrain = {
    ...t,
    peaks: t.peaks.map(({ x, y, sx, sy, rot, h }) => ({ x, y, sx, sy, rot, h })),
    pits: t.pits.map(({ x, y, r, squash, rot }) => ({ x, y, r, squash, rot })),
  };
  for (let i = 0; i < 25; i++) {
    const x = (i * 0.19) % 1;
    const y = (i * 0.31) % 1;
    assert.equal(viability(stripped, x, y), viability(t, x, y));
    assert.equal(truth(stripped, x, y), truth(t, x, y));
  }
});

test('predictMeanGrid 与 sampleField + predictMean 在 1e-12 内一致（含 pad=0 与极小网格）', () => {
  const t = makeTerrain(1118);
  const eng = createEngine(t, 1118);
  for (let w = 0; w < 3; w++) eng.step(0.4);
  const m = eng.weeks[3].model;
  const clampUnit = (v: number) => Math.max(0, Math.min(1, v));

  // 标准 100x75 网格（PAD = 0.06）
  const ref = sampleField((x, y) => predictMean(m, { x: clampUnit(x), y: clampUnit(y) }), 100, 75);
  const fast = predictMeanGrid(m, 100, 75, PAD);
  assert.equal(fast.w, 100);
  assert.equal(fast.h, 75);
  assert.equal(fast.values.length, ref.values.length);
  for (let i = 0; i < ref.values.length; i++) {
    assert.ok(Math.abs(fast.values[i] - ref.values[i]) <= 1e-12, `idx=${i}: fast=${fast.values[i]} vs ref=${ref.values[i]}`);
  }

  // pad = 0 与极小网格边界情况
  for (const [w, h, pad] of [
    [12, 9, 0],
    [1, 1, PAD],
    [2, 2, PAD],
    [2, 2, 0],
    [1, 2, 0.2],
  ] as const) {
    const grid = predictMeanGrid(m, w, h, pad);
    assert.equal(grid.values.length, w * h);
    const span = 1 + 2 * pad;
    for (let j = 0; j < h; j++) {
      const y = clampUnit(-pad + ((j + 0.5) / h) * span);
      for (let i = 0; i < w; i++) {
        const x = clampUnit(-pad + ((i + 0.5) / w) * span);
        const expected = predictMean(m, { x, y });
        const actual = grid.values[j * w + i];
        assert.ok(Math.abs(actual - expected) <= 1e-12, `${w}x${h} pad=${pad} (${i},${j}): actual=${actual} vs expected=${expected}`);
      }
    }
  }
});

test('selectBatch 在 share = 0、0.4、1 下选点确定且探索/利用分配正确', () => {
  const t = makeTerrain(1118);
  const past = byproduct(t, 24, 1118);
  const m = fit(past.recorded);

  for (const [share, expectedExplore] of [
    [0, 0],
    [0.4, 4],
    [1, 10],
  ] as const) {
    const a = selectBatch(m, 10, share, past.tested, t.tau);
    const b = selectBatch(m, 10, share, past.tested, t.tau);
    assert.deepEqual(a, b, `share=${share} 应可复现`);
    assert.equal(a.length, 10);
    assert.equal(new Set(a.map((p) => `${p.x}:${p.y}`)).size, 10);
    assert.equal(a.filter((p) => p.why !== 'exploit').length, expectedExplore);
    assert.equal(a.filter((p) => p.why === 'exploit').length, 10 - expectedExplore);
  }
});

test('fit 在小样本集上正确拟合 Cholesky 因子并满足手动构造 Model 回退', () => {
  const samples = [
    { x: 0.15, y: 0.2, v: 0.85, batch: 0 },
    { x: 0.35, y: 0.45, v: 0.52, batch: 0 },
    { x: 0.75, y: 0.8, v: 0.12, batch: 0 },
    { x: 0.85, y: 0.25, v: 0.3, batch: 0 },
  ];
  const m = fit(samples, { noise: 0.03 });
  assert.equal(m.alpha.length, samples.length);
  assert.equal(m.L.length, samples.length * samples.length);
  for (const s of samples) {
    assert.ok(Math.abs(predictMean(m, s) - s.v) < 0.08);
  }

  // 手动构造不经过 fit WeakMap 缓存的 Model 浅拷贝
  const manual: Model = {
    samples: m.samples.slice(),
    lengthscale: m.lengthscale,
    mean: m.mean,
    variance: m.variance,
    noiseVar: m.noiseVar,
    L: new Float64Array(m.L),
    alpha: new Float64Array(m.alpha),
  };

  const t = makeTerrain(1118);
  const mask = blindMask(samples);
  for (const p of [
    { x: 0.2, y: 0.3 },
    { x: 0.6, y: 0.6 },
    { x: 0.9, y: 0.1 },
  ]) {
    assert.ok(Math.abs(predictMean(manual, p) - predictMean(m, p)) <= 1e-12);
    const p1 = predict(manual, p);
    const p2 = predict(m, p);
    assert.ok(Math.abs(p1.mu - p2.mu) <= 1e-12);
    assert.ok(Math.abs(p1.sd - p2.sd) <= 1e-12);
  }
  const g1 = predictMeanGrid(manual, 16, 12, PAD);
  const g2 = predictMeanGrid(m, 16, 12, PAD);
  assert.deepEqual(g1.values, g2.values);
  assert.deepEqual(evaluate(t, manual, mask, samples), evaluate(t, m, mask, samples));
  assert.deepEqual(selectBatch(manual, 6, 0.5, samples, t.tau), selectBatch(m, 6, 0.5, samples, t.tau));
});

test('createEngine 第 0 周模型在后续 step 追加 recorded 后预测不变', () => {
  const t = makeTerrain(1118);
  const eng = createEngine(t, 1118);
  const w0Model = eng.weeks[0].model;
  const before = predictMeanGrid(w0Model, 20, 15, PAD).values.slice();
  const beforePt = predict(w0Model, { x: 0.5, y: 0.5 });

  eng.step(0.4);
  eng.step(0.4);

  const after = predictMeanGrid(w0Model, 20, 15, PAD).values;
  const afterPt = predict(w0Model, { x: 0.5, y: 0.5 });
  assert.deepEqual(after, before);
  assert.deepEqual(afterPt, beforePt);
});
