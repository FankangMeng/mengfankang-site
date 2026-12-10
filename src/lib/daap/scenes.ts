/**
 * 图件的构建期场景：用 sim.ts 在固定地形上算出各图需要的等值线、样本与指标。
 * 在 Astro 组件的 frontmatter 里调用；结果直接渲染成静态 SVG，浏览器端不重复计算。
 */
import { contourPaths, regionPath, sampleField, LEVELS, type Field } from './contours.ts';
import {
  byproduct,
  commodity,
  compareForms,
  fit,
  makeTerrain,
  predict,
  predictMean,
  product,
  truth,
  type Model,
  type Point,
  type Sample,
  type Terrain,
} from './sim.ts';
import seedFile from '../../data/daap/seed.json' with { type: 'json' };

export const SEED: number = seedFile.seed;
export const VIEW = { w: 800, h: 600 } as const;
export const GRID = { w: 100, h: 75 } as const;

const px = (x: number) => Math.round(x * VIEW.w * 10) / 10;
const py = (y: number) => Math.round(y * VIEW.h * 10) / 10;
export const X = px;
export const Y = py;

export function terrain(): Terrain {
  return makeTerrain(SEED);
}

export type TruthLayers = {
  land: string;
  shore: string;
  minor: string;
  major: string;
  field: Field;
};

const truthCache = new Map<number, TruthLayers>();

export function truthLayers(t: Terrain): TruthLayers {
  const hit = truthCache.get(t.seed);
  if (hit) return hit;
  const field = sampleField((x, y) => truth(t, x, y), GRID.w, GRID.h);
  const paths = contourPaths(field, [...LEVELS, t.tau], VIEW.w, VIEW.h);
  const minor: string[] = [];
  const major: string[] = [];
  let shore = '';
  for (const p of paths) {
    if (Math.abs(p.level - t.tau) < 1e-9) shore = p.d;
    else if (Math.round((p.level - 0.125) / 0.05) % 5 === 0) major.push(p.d);
    else minor.push(p.d);
  }
  const layers = { land: shore, shore, minor: minor.join(''), major: major.join(''), field };
  truthCache.set(t.seed, layers);
  return layers;
}

export type ModelLayers = {
  levels: string;
  claimed: string;
  phantom: string;
};

export function modelLayers(t: Terrain, model: Model, truthField: Field): ModelLayers {
  const mu = sampleField((x, y) => predictMean(model, { x: clampUnit(x), y: clampUnit(y) }), GRID.w, GRID.h);
  const paths = contourPaths(mu, [0.2, 0.5, 0.65, 0.8], VIEW.w, VIEW.h);
  const claimed = contourPaths(mu, [t.tau], VIEW.w, VIEW.h)[0]?.d ?? '';
  // 假高地：模型认为 > τ，而真实 ≤ τ。取 min(μ-τ, τ-f) > 0 的区域。
  const phValues = new Float64Array(mu.values.length);
  for (let i = 0; i < phValues.length; i++) phValues[i] = Math.min(mu.values[i] - t.tau, t.tau - truthField.values[i]);
  return {
    levels: paths.map((p) => p.d).join(''),
    claimed,
    phantom: regionPath({ w: mu.w, h: mu.h, values: phValues }, 0, VIEW.w, VIEW.h),
  };
}

const clampUnit = (v: number) => Math.max(0, Math.min(1, v));

/** 后验标准差场：用于“剩余不确定性”。 */
export function sdLayer(model: Model, level: number): string {
  const sd = sampleField((x, y) => predict(model, { x: clampUnit(x), y: clampUnit(y) }).sd, 60, 45);
  return regionPath(sd, level, VIEW.w, VIEW.h);
}

/* ----------------------------------------------------------------- 标记 */

export type Mark = { x: number; y: number; filled: boolean; shape: 'circle' | 'square' | 'diamond' | 'hex' | 'cross' | 'anchor' | 'anchor-down'; batch: number };

export function marks(samples: Sample[], tau: number, shapeByBatch = false): Mark[] {
  const shapes = ['circle', 'square', 'diamond', 'hex'] as const;
  return samples.map((s) => ({
    x: px(s.x),
    y: py(s.y),
    filled: s.v > tau,
    shape: s.anchor ? 'anchor' : shapeByBatch ? shapes[s.batch % shapes.length] : 'circle',
    batch: s.batch,
  }));
}

export function crosses(points: Point[]): Mark[] {
  return points.map((p) => ({ x: px(p.x), y: py(p.y), filled: false, shape: 'cross', batch: 0 }));
}

const r1 = (v: number) => Math.round(v * 10) / 10;

/** 标记的 SVG path（中心在 0,0，半径 r），由模板 translate 到位。 */
export function markPath(shape: Mark['shape'], r: number): string {
  switch (shape) {
    case 'square': {
      const a = r1(r);
      const d = r1(2 * r);
      return `M${-a},${-a}h${d}v${d}h${-d}Z`;
    }
    case 'diamond': {
      const a = r1(r * 1.25);
      return `M0,${-a}L${a},0L0,${a}L${-a},0Z`;
    }
    case 'hex': {
      const pts = Array.from({ length: 6 }, (_, i) => {
        const a = (Math.PI / 3) * i + Math.PI / 6;
        return `${r1(Math.cos(a) * r * 1.15)},${r1(Math.sin(a) * r * 1.15)}`;
      });
      return `M${pts.join('L')}Z`;
    }
    case 'cross': {
      const a = r1(r * 0.8);
      return `M${-a},${-a}L${a},${a}M${-a},${a}L${a},${-a}`;
    }
    case 'anchor': {
      const R = r * 1.75;
      const top = r1(R);
      const rx = r1(R * 0.9);
      const by = r1(R * 0.55);
      return `M0,${-top}L${rx},${by}L${-rx},${by}Z`;
    }
    case 'anchor-down': {
      const R = r * 1.75;
      const bot = r1(R);
      const rx = r1(R * 0.9);
      const ty = r1(R * 0.55);
      return `M0,${bot}L${rx},${-ty}L${-rx},${-ty}Z`;
    }
    default: {
      const a = r1(r);
      const d = r1(2 * r);
      return `M${-a},0a${a},${a} 0 1,0 ${d},0a${a},${a} 0 1,0 ${-d},0`;
    }
  }
}

/* ----------------------------------------------------------------- 图 2 */

export type FormScene = {
  key: 'byproduct' | 'commodity' | 'product';
  marks: Mark[];
  unrecorded: Mark[];
  layers: ModelLayers;
  metrics: { blind: number; phantom: number; best: number };
  recorded: number;
  tested: number;
  positives: number;
};

export function buildFormsScene(wells = 96) {
  const t = terrain();
  const truthL = truthLayers(t);
  const forms = compareForms(t, SEED, wells);
  const make = (key: FormScene['key']): FormScene => {
    const f = forms[key];
    const recordedKeys = new Set(f.recorded.map((s) => `${s.x}:${s.y}`));
    const unrecorded = key === 'byproduct' ? f.tested.filter((p) => !recordedKeys.has(`${p.x}:${p.y}`)) : [];
    return {
      key,
      marks: marks(f.recorded, t.tau, key === 'commodity'),
      unrecorded: crosses(unrecorded),
      layers: modelLayers(t, f.model, truthL.field),
      metrics: f.metrics,
      recorded: f.recorded.length,
      tested: f.tested.length,
      positives: f.recorded.filter((s) => s.v > t.tau).length,
    };
  };
  return { t, truth: truthL, forms: [make('byproduct'), make('commodity'), make('product')] as FormScene[] };
}

/* ----------------------------------------------------------------- 图 4 */

export function buildWellsScene(wells = 24) {
  const t = terrain();
  const truthL = truthLayers(t);
  const past = byproduct(t, 12, SEED);
  const hist: Sample[] = past.recorded;
  const histPts = past.tested;

  // A：全部落在已有山头周围（保守的局部加密）
  const near: Point[] = [];
  const rand = lcg(7);
  while (near.length < wells) {
    const p = { x: t.hit.x + (rand() - 0.5) * 0.26, y: t.hit.y + (rand() - 0.5) * 0.26 };
    if (p.x > 0.02 && p.x < 0.98 && p.y > 0.02 && p.y < 0.98 && near.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > 0.032)) near.push(p);
  }
  // B：投向模型最不确定的地方（贪心，逐点更新方差）
  const uncertainPts = spreadPicks(hist, wells);

  const asSamples = (pts: Point[]): Sample[] => [...hist, ...pts.map((p) => ({ ...p, v: truth(t, p.x, p.y), batch: 1 }))];
  const mk = (pts: Point[]) => {
    const samples = asSamples(pts);
    const model = fit(samples, { noise: 0.04 });
    return { pts, samples, model };
  };
  // C：随机撒点（对照）
  const rnd: Point[] = [];
  const r2 = lcg(99);
  while (rnd.length < wells) {
    const p = { x: 0.03 + r2() * 0.94, y: 0.03 + r2() * 0.94 };
    if (rnd.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > 0.03)) rnd.push(p);
  }
  return { t, truth: truthL, hist: marks(hist, t.tau), local: mk(near), random: mk(rnd), uncertain: mk(uncertainPts) };
}

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 在已有数据基础上，按后验方差逐点贪心选 count 个点（固定超参，只与位置有关）。 */
function spreadPicks(hist: Sample[], count: number): Point[] {
  const picks: Point[] = [];
  const cands: Point[] = [];
  for (let j = 0; j < 20; j++) for (let i = 0; i < 20; i++) cands.push({ x: 0.04 + (i / 19) * 0.92, y: 0.04 + (j / 19) * 0.92 });
  const base = hist.map((s) => ({ ...s }));
  for (let k = 0; k < count; k++) {
    const m = fit([...base, ...picks.map((p) => ({ ...p, v: 0.5, batch: 1 }))], { noise: 0.04, lengthscales: [0.14] });
    let best = cands[0];
    let bs = -1;
    for (const c of cands) {
      const sd = predict(m, c).sd;
      if (sd > bs) {
        bs = sd;
        best = c;
      }
    }
    picks.push(best);
  }
  return picks;
}
