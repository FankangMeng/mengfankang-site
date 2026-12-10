/**
 * DAAP SVG 序列化优化回归测试：
 * 验证闭合环 RDP 简化、标记坐标一位小数舍入、海岸线去重与图层顺序，
 * 以及共享标记 <use> 引用与防 DOM ID 冲突。
 * 运行：npm run test:daap
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contourPaths, LEVELS, sampleField, simplifyClosedRing } from '../../src/lib/daap/contours.ts';
import { markPath, marks, SEED, truthLayers, VIEW, type Mark } from '../../src/lib/daap/scenes.ts';
import { markDefId, markDefsSvg, marksSvg, truthSvg } from '../../src/lib/daap/draw.ts';
import { compareForms, makeTerrain, predictMean, truth } from '../../src/lib/daap/sim.ts';

function countVertices(d: string): number {
  return (d.match(/[ML]/g) || []).length;
}

test('simplifyClosedRing: reduces collinear/dense ring vertices while keeping corners', () => {
  const denseSquare: [number, number][] = [];
  for (let i = 0; i < 20; i++) denseSquare.push([i * 5, 0]);
  for (let i = 0; i < 20; i++) denseSquare.push([100, i * 5]);
  for (let i = 0; i < 20; i++) denseSquare.push([100 - i * 5, 100]);
  for (let i = 0; i < 20; i++) denseSquare.push([0, 100 - i * 5]);
  denseSquare.push([0, 0]);

  const simplified = simplifyClosedRing(denseSquare, 0.5);
  assert.equal(simplified.length, 4);

  const unsimplified = simplifyClosedRing(denseSquare, 0);
  assert.equal(unsimplified.length, 80);
});

test('contourPaths: default 0.5px RDP reduces contour vertices substantially vs tolerance=0', () => {
  const t = makeTerrain(SEED);
  const truthField = sampleField((x, y) => truth(t, x, y), 100, 75);
  const thresholds = [...LEVELS, t.tau];

  const rawTruth = contourPaths(truthField, thresholds, VIEW.w, VIEW.h, 0);
  const optTruth = contourPaths(truthField, thresholds, VIEW.w, VIEW.h);
  const rawTruthVerts = rawTruth.reduce((s, p) => s + countVertices(p.d), 0);
  const optTruthVerts = optTruth.reduce((s, p) => s + countVertices(p.d), 0);

  // Also test on a smooth GP posterior field (as used in Figures 2, 4, and 6)
  const forms = compareForms(t, SEED, 96);
  const clampUnit = (v: number) => Math.max(0, Math.min(1, v));
  const smoothField = sampleField((x, y) => predictMean(forms.product.model, { x: clampUnit(x), y: clampUnit(y) }), 100, 75);
  const rawSmooth = contourPaths(smoothField, [0.2, 0.5, 0.65, 0.8], VIEW.w, VIEW.h, 0);
  const optSmooth = contourPaths(smoothField, [0.2, 0.5, 0.65, 0.8], VIEW.w, VIEW.h);
  const rawSmoothVerts = rawSmooth.reduce((s, p) => s + countVertices(p.d), 0);
  const optSmoothVerts = optSmooth.reduce((s, p) => s + countVertices(p.d), 0);

  const combinedReduction = 1 - (optTruthVerts + optSmoothVerts) / (rawTruthVerts + rawSmoothVerts);
  const tightOpt = contourPaths(truthField, thresholds, VIEW.w, VIEW.h, 0.25);
  const tightVerts = tightOpt.reduce((s, p) => s + countVertices(p.d), 0);

  assert.ok(rawTruthVerts > 1000, `expected >1000 raw vertices, got ${rawTruthVerts}`);
  assert.ok(combinedReduction >= 0.5, `expected >=50% combined vertex reduction, got ${(combinedReduction * 100).toFixed(1)}%`);
  assert.ok(optTruthVerts < tightVerts && tightVerts < rawTruthVerts, 'larger tolerance should produce fewer vertices');

  for (const p of optTruth) {
    assert.doesNotMatch(p.d, /\.\d{2,}/, 'contour coordinates should be rounded to at most 1 decimal place');
  }
});

test('markPath: rounds all computed coordinates to at most 1 decimal place', () => {
  const shapes: Mark['shape'][] = ['circle', 'square', 'diamond', 'hex', 'cross', 'anchor', 'anchor-down'];
  const radii = [4, 4.2, 4.6, 4.8, 5, 5.6, 5.8, 6.2, 6.5];

  for (const shape of shapes) {
    for (const r of radii) {
      const d = markPath(shape, r);
      assert.ok(d.length > 0);
      assert.doesNotMatch(d, /\.\d{2,}/, `markPath(${shape}, ${r}) emitted multi-decimal float: ${d}`);
    }
  }
});

test('truthLayers & truthSvg: deduplicates shoreline geometry, preserves layer order, and avoids DOM ID collisions', () => {
  const t = makeTerrain(SEED);
  const T = truthLayers(t);

  assert.equal(T.land, T.shore, 'truthLayers should reuse the exact shore path for land');
  assert.ok(T.shore.length > 0);

  // SSR shared defs mode (defineShore = false)
  const ssrSvg = truthSvg(T, 'daap-shore', false);
  assert.ok(!ssrSvg.includes('<defs>'), 'SSR truthSvg with defineShore=false must not embed <defs>');
  assert.ok(!ssrSvg.includes(T.shore), 'SSR truthSvg must reference #daap-shore instead of repeating shoreline path');
  const landIdx = ssrSvg.indexOf('<use href="#daap-shore" fill-rule="evenodd"');
  const minorIdx = ssrSvg.indexOf(`<path d="${T.minor}"`);
  const majorIdx = ssrSvg.indexOf(`<path d="${T.major}"`);
  const shoreIdx = ssrSvg.lastIndexOf('<use href="#daap-shore"');
  assert.ok(landIdx >= 0 && minorIdx > landIdx && majorIdx > minorIdx && shoreIdx > majorIdx, 'layer order must be land -> minor -> major -> shore');

  // Dynamic client-side mode (default args)
  const dynSvg = truthSvg(T);
  assert.ok(dynSvg.includes('<defs><path id="daap-shore-dyn"'), 'dynamic truthSvg must use a distinct ID from SSR #daap-shore');
  assert.ok(!dynSvg.includes('id="daap-shore"'), 'dynamic truthSvg must not collide with #daap-shore');
  const occurrences = dynSvg.split(T.shore).length - 1;
  assert.equal(occurrences, 1, 'shoreline path data should appear exactly once in dynamic truthSvg');
});

test('marksSvg & markDefsSvg: emits compact <use> instances backed by inline-styled definitions', () => {
  const defs = markDefsSvg();
  const t = makeTerrain(SEED);
  const forms = compareForms(t, SEED, 96);
  const sampleMarks = [
    ...marks(forms.commodity.recorded, t.tau, true),
    ...marks(forms.product.recorded, t.tau, false),
  ];

  const svg = marksSvg(sampleMarks);
  assert.ok(!svg.includes('<path '), 'default marksSvg should emit <use> instead of inline <path>');
  assert.ok(svg.includes('<use href="#daap-m-'), 'marksSvg should reference #daap-m-* definitions');

  for (const m of sampleMarks) {
    const id = markDefId(m.shape, m.filled);
    assert.ok(id, `expected shared mark def id for shape=${m.shape}, filled=${m.filled}`);
    assert.ok(defs.includes(`id="${id}"`), `markDefsSvg must define #${id}`);
  }

  // Every defined primitive must carry an inline style attribute for <use> shadow tree isolation
  const defElements = defs.match(/<(?:path|circle)[^>]*\/>/g) ?? [];
  assert.ok(defElements.length >= 12);
  for (const el of defElements) {
    assert.ok(el.includes('style="'), `shared mark def must carry inline style: ${el}`);
    assert.doesNotMatch(el, /\.\d{3,}/, `shared mark def must not contain 3+ decimal floats: ${el}`);
  }
});
