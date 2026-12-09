/**
 * 示意模型：一片虚构的二维“序列–功能地形”，以及在它上面做实验、拟合、采样的最小实现。
 *
 * 这是为《把生物数据做成产品》配图写的玩具模型，不是任何真实 assay 或公司数据。
 * 同一份代码用于：构建时渲染 SVG、浏览器交互、node 测试与参数扫描、版画高度场导出。
 * 只使用可擦除的 TypeScript 语法，便于 `node` 直接运行。
 */

export type Point = { x: number; y: number };

export type Sample = Point & {
  /** assay 读数（含增益、偏移与噪声；如做过锚点校正则为校正后的值） */
  v: number;
  /** 来源：批次或文献来源编号 */
  batch: number;
  /** 是否内参锚点 */
  anchor?: boolean;
};

type Peak = { x: number; y: number; sx: number; sy: number; rot: number; cos?: number; sin?: number; h: number };
type Wave = { kx: number; ky: number; phase: number; amp: number };
type Pit = { x: number; y: number; r: number; squash: number; rot: number; cos?: number; sin?: number };

export type Terrain = {
  seed: number;
  tau: number;
  peaks: Peak[];
  waves: Wave[];
  pits: Pit[];
  /** 历史项目最早的那个命中点 */
  hit: Point;
  /** 贯穿全部批次的内参锚点位置（覆盖强、中、弱、失活） */
  anchors: Point[];
};

export const TAU = 0.35;

/* ------------------------------------------------------------------ 随机数 */

export function rng(seed: number): () => number {
  let a = (seed >>> 0) + 0x6d2b79f5;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gauss(rand: () => number): number {
  const u = Math.max(rand(), 1e-12);
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const between = (rand: () => number, lo: number, hi: number) => lo + rand() * (hi - lo);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const dist = (a: Point, b: Point) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};

/* ------------------------------------------------------------------ 地形 */

export type TerrainOptions = { rugged?: number; wavelength?: [number, number] };

export function makeTerrain(seed: number, opt: TerrainOptions = {}): Terrain {
  const rugged = opt.rugged ?? 1.8;
  const [short, long] = opt.wavelength ?? [0.1, 0.28];
  const r = rng(seed * 7919 + 17);
  const j = (c: number, d: number) => c + between(r, -d, d);

  const makePeak = (x: number, y: number, sx: number, sy: number, rot: number, h: number): Peak => ({
    x,
    y,
    sx,
    sy,
    rot,
    cos: Math.cos(rot),
    sin: Math.sin(rot),
    h,
  });
  const makePit = (x: number, y: number, r: number, squash: number, rot: number): Pit => ({
    x,
    y,
    r,
    squash,
    rot,
    cos: Math.cos(rot),
    sin: Math.sin(rot),
  });

  // 左侧：历史项目所在的局部山头
  const local: Peak = makePeak(j(0.23, 0.04), j(0.6, 0.08), j(0.14, 0.02), j(0.12, 0.02), j(0.4, 0.6), j(0.64, 0.05));
  // 右下：更高、但与历史数据隔着低谷的全局高峰
  const global: Peak = makePeak(j(0.76, 0.07), j(0.31, 0.08), j(0.115, 0.015), j(0.085, 0.012), j(-0.55, 0.4), j(0.92, 0.04));
  // 上方：一条中等高度的狭长山脊
  const ridge: Peak = makePeak(j(0.63, 0.1), j(0.8, 0.05), j(0.2, 0.03), j(0.055, 0.01), j(0.18, 0.3), j(0.54, 0.08));
  const minor: Peak[] = [0, 1, 2].map(() =>
    makePeak(
      between(r, 0.08, 0.94),
      between(r, 0.06, 0.94),
      between(r, 0.05, 0.1),
      between(r, 0.05, 0.1),
      between(r, -1.5, 1.5),
      between(r, 0.2, 0.42),
    ),
  );

  // 崎岖度：随机傅里叶波叠加
  const waves: Wave[] = Array.from({ length: 14 }, () => {
    const angle = between(r, 0, Math.PI * 2);
    const len = between(r, short, long);
    const k = (Math.PI * 2) / len;
    return { kx: Math.cos(angle) * k, ky: Math.sin(angle) * k, phase: between(r, 0, Math.PI * 2), amp: between(r, 0.008, 0.024) * rugged };
  });

  // 失活悬崖：几块功能近乎归零、边缘陡峭的区域
  const pits: Pit[] = [
    makePit(
      (local.x + global.x) / 2 + between(r, -0.05, 0.05),
      (local.y + global.y) / 2 + between(r, -0.04, 0.04),
      between(r, 0.1, 0.13),
      between(r, 0.55, 0.75),
      between(r, 0.7, 1.3),
    ),
    makePit(between(r, 0.82, 0.96), between(r, 0.62, 0.8), between(r, 0.08, 0.12), between(r, 0.6, 0.9), between(r, -1, 1)),
    makePit(between(r, 0.3, 0.46), between(r, 0.08, 0.2), between(r, 0.08, 0.12), between(r, 0.6, 0.9), between(r, -1, 1)),
  ];

  const terrain: Terrain = {
    seed,
    tau: TAU,
    peaks: [local, global, ridge, ...minor],
    waves,
    pits,
    hit: { x: local.x - 0.07, y: local.y - 0.05 },
    anchors: [],
  };
  terrain.anchors = pickAnchors(terrain, r);
  return terrain;
}

/** 在整张图上挑 8 个锚点：按真实读数从强到失活分层，且彼此分开。 */
function pickAnchors(t: Terrain, r: () => number): Point[] {
  const pool: (Point & { f: number })[] = [];
  for (let i = 0; i < 420; i++) {
    const p = { x: between(r, 0.05, 0.95), y: between(r, 0.05, 0.95) };
    pool.push({ ...p, f: truth(t, p.x, p.y) });
  }
  pool.sort((a, b) => b.f - a.f);
  const chosen: Point[] = [];
  const quantiles = [0.01, 0.07, 0.17, 0.3, 0.46, 0.62, 0.8, 0.98];
  for (const q of quantiles) {
    const start = Math.floor(q * (pool.length - 1));
    for (let off = 0; off < pool.length; off++) {
      const c = pool[(start + off) % pool.length];
      if (chosen.every((p) => dist(p, c) > 0.17)) {
        chosen.push({ x: c.x, y: c.y });
        break;
      }
    }
  }
  return chosen;
}

/** 存活度（0–1）：接近 0 的区域是功能整体坍塌的“失活悬崖”以内。 */
export function viability(t: Terrain, x: number, y: number): number {
  let alive = 1;
  for (const q of t.pits) {
    const c = q.cos ?? Math.cos(q.rot);
    const s = q.sin ?? Math.sin(q.rot);
    const dx = x - q.x;
    const dy = y - q.y;
    const u = c * dx + s * dy;
    const w = (-s * dx + c * dy) / q.squash;
    const theta = Math.atan2(w, u);
    const wobble = 1 + 0.085 * Math.sin(2 * theta + q.rot * 5) + 0.07 * Math.sin(3 * theta + q.rot * 11) + 0.025 * Math.sin(7 * theta + q.rot * 3);
    const edge = (Math.sqrt(u * u + w * w) - q.r * wobble) / 0.012;
    alive *= 1 / (1 + Math.exp(-edge));
  }
  return alive;
}

/** 真实功能值（0–1）。实验者看不到它，只能通过 assay 间接观测。 */
export function truth(t: Terrain, x: number, y: number): number {
  let v = 0.1;
  for (const p of t.peaks) {
    const c = p.cos ?? Math.cos(p.rot);
    const s = p.sin ?? Math.sin(p.rot);
    const dx = x - p.x;
    const dy = y - p.y;
    const u = (c * dx + s * dy) / p.sx;
    const w = (-s * dx + c * dy) / p.sy;
    v += p.h * Math.exp(-0.5 * (u * u + w * w));
  }
  for (const w of t.waves) v += w.amp * Math.cos(w.kx * x + w.ky * y + w.phase);

  const alive = viability(t, x, y);
  // 高处做软饱和，避免出现被截平的“台地”
  const soft = v > 0.8 ? 0.8 + 0.2 * Math.tanh((v - 0.8) / 0.3) : v;
  return clamp(soft * alive + 0.02 * (1 - alive), 0, 1);
}

/* ------------------------------------------------------------------ 实验 */

export type Channel = { gain: number; offset: number; noise: number };

export const CLEAN: Channel = { gain: 1, offset: 0, noise: 0.035 };

export function assay(t: Terrain, p: Point, ch: Channel, rand: () => number): number {
  return ch.gain * truth(t, p.x, p.y) + ch.offset + gauss(rand) * ch.noise;
}

/* ------------------------------------------------------------------ 高斯过程 */

function matern52(d: number, l: number): number {
  const a = (Math.sqrt(5) * d) / l;
  return (1 + a + (a * a) / 3) * Math.exp(-a);
}

function cholesky(K: Float64Array, n: number): boolean {
  for (let j = 0; j < n; j++) {
    let d = K[j * n + j];
    for (let k = 0; k < j; k++) d -= K[j * n + k] * K[j * n + k];
    if (d <= 0) return false;
    const root = Math.sqrt(d);
    K[j * n + j] = root;
    for (let i = j + 1; i < n; i++) {
      let s = K[i * n + j];
      for (let k = 0; k < j; k++) s -= K[i * n + k] * K[j * n + k];
      K[i * n + j] = s / root;
    }
  }
  return true;
}

function forward(L: Float64Array, n: number, b: Float64Array): Float64Array {
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = b[i];
    for (let k = 0; k < i; k++) s -= L[i * n + k] * x[k];
    x[i] = s / L[i * n + i];
  }
  return x;
}

function backward(L: Float64Array, n: number, b: Float64Array): Float64Array {
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let k = i + 1; k < n; k++) s -= L[k * n + i] * x[k];
    x[i] = s / L[i * n + i];
  }
  return x;
}

export type ModelOptions = {
  noise?: number;
  lengthscales?: number[];
  /** 先验均值：默认取训练数据均值（会明显影响远处的外推，见模型说明） */
  priorMean?: number;
};

export type Model = {
  samples: Sample[];
  lengthscale: number;
  mean: number;
  variance: number;
  noiseVar: number;
  L: Float64Array;
  alpha: Float64Array;
};

export function fit(samples: Sample[], opt: ModelOptions = {}): Model {
  const n = samples.length;
  const noise = opt.noise ?? 0.06;
  const lengthscales = opt.lengthscales ?? [0.05, 0.07, 0.1, 0.14, 0.2, 0.28];
  const mean = opt.priorMean ?? samples.reduce((s, p) => s + p.v, 0) / Math.max(n, 1);
  const spread = samples.reduce((s, p) => s + (p.v - mean) ** 2, 0) / Math.max(n, 1);
  const variance = Math.max(spread, 0.04);
  const noiseVar = noise * noise;
  const y = Float64Array.from(samples, (p) => p.v - mean);

  const dists = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < i; k++) {
      dists[i * n + k] = dist(samples[i], samples[k]);
    }
  }

  let best: Model | null = null;
  let bestLml = -Infinity;
  for (const l of lengthscales) {
    const K = new Float64Array(n * n);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k <= i; k++) {
        K[i * n + k] = variance * matern52(dists[i * n + k], l);
      }
      K[i * n + i] += noiseVar + 1e-8;
    }
    if (!cholesky(K, n)) continue;
    const alpha = backward(K, n, forward(K, n, y));
    let lml = 0;
    for (let i = 0; i < n; i++) lml -= 0.5 * y[i] * alpha[i] + Math.log(K[i * n + i]);
    if (lml > bestLml) {
      bestLml = lml;
      best = { samples, lengthscale: l, mean, variance, noiseVar, L: K, alpha };
    }
  }
  if (!best) throw new Error('GP fit failed');
  return best;
}

function cross(m: Model, p: Point): Float64Array {
  const k = new Float64Array(m.samples.length);
  for (let i = 0; i < k.length; i++) k[i] = m.variance * matern52(dist(p, m.samples[i]), m.lengthscale);
  return k;
}

export function predictMean(m: Model, p: Point): number {
  const { samples, variance, lengthscale, alpha } = m;
  let s = m.mean;
  for (let i = 0; i < samples.length; i++) {
    s += variance * matern52(dist(p, samples[i]), lengthscale) * alpha[i];
  }
  return s;
}

export function predict(m: Model, p: Point): { mu: number; sd: number } {
  const k = cross(m, p);
  let mu = m.mean;
  for (let i = 0; i < k.length; i++) mu += k[i] * m.alpha[i];
  const v = forward(m.L, m.samples.length, k);
  let q = m.variance;
  for (let i = 0; i < v.length; i++) q -= v[i] * v[i];
  return { mu, sd: Math.sqrt(Math.max(q, 0)) };
}

/* ------------------------------------------------------------------ 网格与指标 */

export function gridPoints(w: number, h: number): Point[] {
  const pts: Point[] = [];
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) pts.push({ x: (i + 0.5) / w, y: (j + 0.5) / h });
  }
  return pts;
}

function ranks(a: number[]): Float64Array {
  const idx = a.map((v, i) => [v, i] as const).sort((p, q) => p[0] - q[0]);
  const out = new Float64Array(a.length);
  let i = 0;
  while (i < idx.length) {
    let k = i;
    while (k + 1 < idx.length && idx[k + 1][0] === idx[i][0]) k++;
    for (let m = i; m <= k; m++) out[idx[m][1]] = (i + k) / 2;
    i = k + 1;
  }
  return out;
}

export function spearman(a: number[], b: number[]): number {
  if (a.length < 3) return 0;
  const ra = ranks(a);
  const rb = ranks(b);
  const mean = (a.length - 1) / 2;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i++) {
    const x = ra[i] - mean;
    const y = rb[i] - mean;
    num += x * y;
    da += x * x;
    db += y * y;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

const EVAL = gridPoints(30, 30);

/** “盲区”：远离历史项目数据的区域。所有方案用同一个盲区做比较。 */
export function blindMask(history: Point[], radius = 0.17): boolean[] {
  return EVAL.map((p) => history.every((h) => dist(p, h) > radius));
}

export type Metrics = {
  /** 盲区排序能力：盲区内模型预测与真值的 Spearman 相关 */
  blind: number;
  /** 假高地：模型认为有功能、实际没有的面积 ÷ 模型认为有功能的面积 */
  phantom: number;
  /** 已合成样本中真实功能最高值 */
  best: number;
};

const evalTruthCache = new WeakMap<Terrain, Float64Array>();

function evalTruth(t: Terrain): Float64Array {
  let cached = evalTruthCache.get(t);
  if (!cached) {
    cached = new Float64Array(EVAL.length);
    for (let i = 0; i < EVAL.length; i++) {
      cached[i] = truth(t, EVAL[i].x, EVAL[i].y);
    }
    evalTruthCache.set(t, cached);
  }
  return cached;
}

export function evaluate(t: Terrain, m: Model, mask: boolean[], tested: Point[]): Metrics {
  const mu: number[] = [];
  const fv: number[] = [];
  let claimed = 0;
  let wrong = 0;
  const reals = evalTruth(t);
  for (let i = 0; i < EVAL.length; i++) {
    const pred = predictMean(m, EVAL[i]);
    const real = reals[i];
    if (pred > t.tau) {
      claimed++;
      if (real <= t.tau) wrong++;
    }
    if (mask[i]) {
      mu.push(pred);
      fv.push(real);
    }
  }
  const best = tested.reduce((b, p) => Math.max(b, truth(t, p.x, p.y)), 0);
  return { blind: spearman(mu, fv), phantom: claimed ? wrong / claimed : 0, best };
}

/* ------------------------------------------------------------------ 三种数据形态 */

export type Campaign = {
  /** 进入数据表的样本 */
  recorded: Sample[];
  /** 实际合成并测过的所有位置（包括没被记录的） */
  tested: Point[];
};

const inDomain = (p: Point) => ({ x: clamp(p.x, 0.02, 0.98), y: clamp(p.y, 0.02, 0.98) });

/**
 * 实验副产品：从一个命中出发做局部爬山，只把读数高于阈值的结果记下来。
 * 幸存者偏差是按这个定义构造出来的，用来演示它对模型的后果。
 */
export function byproduct(t: Terrain, wells: number, seed: number): Campaign {
  const rand = rng(seed * 131 + 5);
  let current: Point = { ...t.hit };
  let currentV = assay(t, current, CLEAN, rand);
  const recorded: Sample[] = [{ ...current, v: currentV, batch: 0 }];
  const tested: Point[] = [current];
  while (tested.length < wells) {
    const p = inDomain({ x: current.x + gauss(rand) * 0.052, y: current.y + gauss(rand) * 0.052 });
    const v = assay(t, p, CLEAN, rand);
    tested.push(p);
    if (v > t.tau) recorded.push({ ...p, v, batch: 0 });
    if (v > currentV) {
      current = p;
      currentV = v;
    }
  }
  return { recorded, tested };
}

/**
 * 静态数据商品：四个历史来源拼在一起。每个来源集中在自己的小区域，
 * 并带有各自未被校正的增益与偏移。
 */
export function commodity(t: Terrain, wells: number, seed: number): Campaign {
  const rand = rng(seed * 211 + 9);
  const sources = [
    { c: t.hit, ch: { gain: 1, offset: 0, noise: 0.05 } },
    { c: { x: between(rand, 0.55, 0.9), y: between(rand, 0.68, 0.9) }, ch: { gain: between(rand, 1.2, 1.45), offset: between(rand, 0.05, 0.16), noise: 0.05 } },
    { c: { x: between(rand, 0.5, 0.88), y: between(rand, 0.12, 0.45) }, ch: { gain: between(rand, 0.5, 0.72), offset: between(rand, -0.04, 0.04), noise: 0.05 } },
    { c: { x: between(rand, 0.1, 0.45), y: between(rand, 0.15, 0.4) }, ch: { gain: between(rand, 0.85, 1.15), offset: between(rand, 0.14, 0.24), noise: 0.05 } },
  ];
  const recorded: Sample[] = [];
  for (let i = 0; i < wells; i++) {
    const k = i % sources.length;
    const s = sources[k];
    const p = inDomain({ x: s.c.x + gauss(rand) * 0.085, y: s.c.y + gauss(rand) * 0.085 });
    recorded.push({ ...p, v: assay(t, p, s.ch, rand), batch: k });
  }
  return { recorded, tested: recorded.map(({ x, y }) => ({ x, y })) };
}

/* ------------------------------------------------------------------ 主动测绘 */

export type Pick = Point & { why: 'exploit' | 'uncertain' | 'boundary' };

const CANDIDATES = (() => {
  const r = rng(424242);
  const side = 24;
  return gridPoints(side, side).map((p) => inDomain({ x: p.x + (r() - 0.5) / side, y: p.y + (r() - 0.5) / side }));
})();

/**
 * 选一批实验。share 是投向“高不确定性与预测边界/阴性区域”的名额比例，
 * 其余名额挑模型预测最好的位置（彼此保持最小间距）。每选一个就更新方差，避免扎堆。
 */
export function selectBatch(m: Model, count: number, share: number, tested: Point[], tau: number): Pick[] {
  const n = m.samples.length;
  const state = CANDIDATES.filter((c) => tested.every((p) => dist(p, c) > 0.022)).map((c) => {
    const k = cross(m, c);
    const v = forward(m.L, n, k);
    let mu = m.mean;
    for (let i = 0; i < n; i++) mu += k[i] * m.alpha[i];
    let q = m.variance;
    for (let i = 0; i < n; i++) q -= v[i] * v[i];
    return { p: c, mu, q: Math.max(q, 1e-9), v: Array.from(v), used: false };
  });

  const chosen: Pick[] = [];
  const take = (best: (typeof state)[number], why: Pick['why']) => {
    best.used = true;
    chosen.push({ ...best.p, why });
    const denom = Math.sqrt(best.q + m.noiseVar);
    const anchorV = best.v.slice();
    for (const s of state) {
      let cov = m.variance * matern52(dist(s.p, best.p), m.lengthscale);
      for (let i = 0; i < anchorV.length; i++) cov -= s.v[i] * anchorV[i];
      const c = cov / denom;
      s.v.push(c);
      s.q = Math.max(s.q - c * c, 1e-9);
    }
  };

  const explore = Math.round(count * share);
  for (let i = 0; i < explore; i++) {
    const boundary = i % 2 === 1;
    let best: (typeof state)[number] | null = null;
    let score = -Infinity;
    for (const s of state) {
      if (s.used) continue;
      const sd = Math.sqrt(s.q);
      const val = boundary ? 1.96 * sd - Math.abs(s.mu - tau) : sd;
      if (val > score) {
        score = val;
        best = s;
      }
    }
    if (best) take(best, boundary ? 'boundary' : 'uncertain');
  }

  let spacing = 0.075;
  while (chosen.length < count) {
    let best: (typeof state)[number] | null = null;
    let score = -Infinity;
    for (const s of state) {
      if (s.used || s.mu <= score) continue;
      if (chosen.some((c) => c.why === 'exploit' && dist(c, s.p) < spacing)) continue;
      score = s.mu;
      best = s;
    }
    if (best) take(best, 'exploit');
    else if (spacing > 0.01) spacing *= 0.7;
    else break;
  }
  return chosen;
}

export type Week = {
  week: number;
  recorded: Sample[];
  tested: Point[];
  picks: Pick[];
  model: Model;
  metrics: Metrics;
};

/** 可玩模型里每周新合成的构建体数量（另带 8 个内参锚点）。 */
export const ENGINE_WELLS = 10;

export type EngineOptions = {
  noise?: number;
  wells?: number;
  /** 'anchors'：每周另测内参锚点并扣除批次偏移（默认）；'none'：不测锚点也不校准，同样多的孔位全部做构建体 */
  calibration?: 'anchors' | 'none';
  /** 每周批次效应的幅度（偏移） */
  batchShift?: number;
  model?: ModelOptions;
  strategy?: 'active' | 'random';
};

/**
 * 逐周测绘。第 0 周是历史副产品数据；之后每周合成 wells 个构建体，
 * 另跑 8 个内参锚点估计该批次的偏移并扣除。
 */
export function createEngine(t: Terrain, seed: number, opt: EngineOptions = {}) {
  const wells = opt.wells ?? ENGINE_WELLS;
  const shift = opt.batchShift ?? 0.08;
  const past = byproduct(t, 24, seed);
  const mask = blindMask(past.tested);
  const noise = opt.noise ?? CLEAN.noise;
  const rand = rng(seed * 977 + 3);
  const reference = t.anchors.map((a) => truth(t, a.x, a.y));

  const recorded = past.recorded.slice();
  const tested = past.tested.slice();
  let model = fit(recorded, opt.model);
  const weeks: Week[] = [
    { week: 0, recorded: recorded.slice(), tested: tested.slice(), picks: [], model, metrics: evaluate(t, model, mask, tested) },
  ];

  const calibrate = (opt.calibration ?? 'anchors') === 'anchors';
  const perWeek = calibrate ? wells : wells + t.anchors.length;

  function step(share: number): Week {
    const index = weeks.length;
    const picks: Pick[] =
      opt.strategy === 'random'
        ? Array.from({ length: perWeek }, () => ({ x: 0.02 + rand() * 0.96, y: 0.02 + rand() * 0.96, why: 'uncertain' as const }))
        : selectBatch(model, perWeek, share, tested, t.tau);
    const channel: Channel = { gain: 1, offset: gauss(rand) * shift, noise };
    let estimate = 0;
    let anchorReads: number[] = [];
    if (calibrate) {
      anchorReads = t.anchors.map((a) => assay(t, a, channel, rand));
      estimate = anchorReads.reduce((sum, v, i) => sum + (v - reference[i]), 0) / anchorReads.length;
    }
    for (const p of picks) {
      recorded.push({ x: p.x, y: p.y, v: assay(t, p, channel, rand) - estimate, batch: index });
      tested.push({ x: p.x, y: p.y });
    }
    if (calibrate) t.anchors.forEach((a, i) => recorded.push({ ...a, v: anchorReads[i] - estimate, batch: index, anchor: true }));
    model = fit(dedupeAnchors(recorded), opt.model);
    const week: Week = { week: index, recorded: recorded.slice(), tested: tested.slice(), picks, model, metrics: evaluate(t, model, mask, tested) };
    weeks.push(week);
    return week;
  }

  return { weeks, step, mask };
}

/** 同一锚点跨批次重复测量时取均值，避免核矩阵里堆重复点。 */
function dedupeAnchors(samples: Sample[]): Sample[] {
  const out: Sample[] = [];
  const seen = new Map<string, { i: number; n: number }>();
  for (const s of samples) {
    if (!s.anchor) {
      out.push(s);
      continue;
    }
    const key = `${s.x}:${s.y}`;
    const hit = seen.get(key);
    if (!hit) {
      seen.set(key, { i: out.length, n: 1 });
      out.push({ ...s });
    } else {
      hit.n++;
      out[hit.i].v += (s.v - out[hit.i].v) / hit.n;
    }
  }
  return out;
}

/** 数据产品形态里每轮重复测量的内参锚点个数（从 8 个锚点里隔一个取一个）。 */
export const PRODUCT_ANCHORS = 4;

/**
 * 数据产品形态：与另外两种形态用同样多的孔位（含重复测量的锚点），分四轮按模型挑点。
 * 每一轮都有各自随机的批次偏移（与可玩模型一致），用该轮的锚点估计并扣除。
 * 锚点每轮都要占孔位，这是校准的成本。
 */
export function product(t: Terrain, wells: number, seed: number, share = 0.45, batchShift = 0.08): Campaign {
  const rand = rng(seed * 313 + 11);
  const past = byproduct(t, 12, seed);
  const recorded: Sample[] = past.tested.map((p) => ({ ...p, v: assay(t, p, CLEAN, rand), batch: 0 }));
  const tested = past.tested.slice();
  const anchors = t.anchors.filter((_, i) => i % 2 === 0).slice(0, PRODUCT_ANCHORS);
  const reference = anchors.map((a) => truth(t, a.x, a.y));
  const rounds = 4;
  let left = wells - recorded.length - rounds * anchors.length;
  for (let k = 0; k < rounds; k++) {
    const count = Math.round(left / (rounds - k));
    left -= count;
    const picks = selectBatch(fit(dedupeAnchors(recorded)), count, share, tested, t.tau);
    const channel: Channel = { gain: 1, offset: gauss(rand) * batchShift, noise: CLEAN.noise };
    const reads = anchors.map((a) => assay(t, a, channel, rand));
    const estimate = reads.reduce((sum, v, i) => sum + (v - reference[i]), 0) / reads.length;
    for (const p of picks) {
      recorded.push({ x: p.x, y: p.y, v: assay(t, p, channel, rand) - estimate, batch: k + 1 });
      tested.push({ x: p.x, y: p.y });
    }
    anchors.forEach((a, i) => {
      recorded.push({ ...a, v: reads[i] - estimate, batch: k + 1, anchor: true });
      if (k === 0) tested.push(a);
    });
  }
  return { recorded: dedupeAnchors(recorded), tested };
}

/** 对照：均匀随机撒点，单一批次，没有批次效应（理想化，不含校准成本）。 */
export function randomForm(t: Terrain, wells: number, seed: number): Campaign {
  const rand = rng(seed * 719 + 23);
  const pts: Point[] = Array.from({ length: wells }, () => ({ x: 0.02 + rand() * 0.96, y: 0.02 + rand() * 0.96 }));
  return { recorded: pts.map((p) => ({ ...p, v: assay(t, p, CLEAN, rand), batch: 0 })), tested: pts };
}

/** 图 2 用：同样 96 个孔位下三种形态（外加一个均匀随机的对照）各自的模型与指标。 */
export function compareForms(t: Terrain, seed: number, wells = 96, opt: ModelOptions = {}) {
  const mask = blindMask(byproduct(t, 24, seed).tested);
  const make = (c: Campaign) => {
    const model = fit(c.recorded, opt);
    return { ...c, model, metrics: evaluate(t, model, mask, c.tested) };
  };
  return {
    byproduct: make(byproduct(t, wells, seed)),
    commodity: make(commodity(t, wells, seed)),
    product: make(product(t, wells, seed)),
    random: make(randomForm(t, wells, seed)),
  };
}

export function quantile(a: number[], q: number): number {
  const s = a.slice().sort((x, y) => x - y);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}
