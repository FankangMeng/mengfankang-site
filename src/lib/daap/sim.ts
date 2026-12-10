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

const SQRT5 = Math.sqrt(5);
const THIRD = 1 / 3;

function matern52(d: number, l: number): number {
  const a = (SQRT5 * d) / l;
  return (1 + a + a * a * THIRD) * Math.exp(-a);
}

function cholesky(K: Float64Array, n: number): boolean {
  for (let j = 0; j < n; j++) {
    const jRow = j * n;
    let d = K[jRow + j];
    for (let k = 0; k < j; k++) {
      const v = K[jRow + k];
      d -= v * v;
    }
    if (d <= 0) return false;
    const root = Math.sqrt(d);
    K[jRow + j] = root;
    const invRoot = 1 / root;
    let i = j + 1;
    for (; i + 3 < n; i += 4) {
      const r0 = i * n;
      const r1 = r0 + n;
      const r2 = r1 + n;
      const r3 = r2 + n;
      let s0 = K[r0 + j];
      let s1 = K[r1 + j];
      let s2 = K[r2 + j];
      let s3 = K[r3 + j];
      for (let k = 0; k < j; k++) {
        const jk = K[jRow + k];
        s0 -= K[r0 + k] * jk;
        s1 -= K[r1 + k] * jk;
        s2 -= K[r2 + k] * jk;
        s3 -= K[r3 + k] * jk;
      }
      K[r0 + j] = s0 * invRoot;
      K[r1 + j] = s1 * invRoot;
      K[r2 + j] = s2 * invRoot;
      K[r3 + j] = s3 * invRoot;
    }
    for (; i < n; i++) {
      const iRow = i * n;
      let s = K[iRow + j];
      for (let k = 0; k < j; k++) s -= K[iRow + k] * K[jRow + k];
      K[iRow + j] = s * invRoot;
    }
  }
  return true;
}

function forwardInto(L: Float64Array, n: number, b: Float64Array, out: Float64Array): void {
  for (let i = 0; i < n; i++) {
    const row = i * n;
    let s = b[i];
    let k = 0;
    const limit = i - 3;
    for (; k < limit; k += 4) {
      s -=
        L[row + k] * out[k] +
        L[row + k + 1] * out[k + 1] +
        L[row + k + 2] * out[k + 2] +
        L[row + k + 3] * out[k + 3];
    }
    for (; k < i; k++) s -= L[row + k] * out[k];
    out[i] = s / L[row + i];
  }
}

function forwardWithInvDiag(L: Float64Array, invDiag: Float64Array, n: number, b: Float64Array, out: Float64Array): void {
  for (let i = 0; i < n; i++) {
    const row = i * n;
    let s = b[i];
    let k = 0;
    const limit = i - 3;
    for (; k < limit; k += 4) {
      s -=
        L[row + k] * out[k] +
        L[row + k + 1] * out[k + 1] +
        L[row + k + 2] * out[k + 2] +
        L[row + k + 3] * out[k + 3];
    }
    for (; k < i; k++) s -= L[row + k] * out[k];
    out[i] = s * invDiag[i];
  }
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

type PackedModel = {
  n: number;
  xs: Float64Array;
  ys: Float64Array;
  weights: Float64Array;
  invDiag: Float64Array;
  scale: number;
};

const packedModelCache = new WeakMap<Model, PackedModel>();

function getPackedModel(m: Model): PackedModel {
  let packed = packedModelCache.get(m);
  if (packed) return packed;
  const n = m.alpha.length;
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  const weights = new Float64Array(n);
  const invDiag = new Float64Array(n);
  const { samples, variance, alpha, L, lengthscale } = m;
  for (let i = 0; i < n; i++) {
    xs[i] = samples[i].x;
    ys[i] = samples[i].y;
    weights[i] = variance * alpha[i];
    invDiag[i] = 1 / L[i * n + i];
  }
  packed = { n, xs, ys, weights, invDiag, scale: SQRT5 / lengthscale };
  packedModelCache.set(m, packed);
  return packed;
}

export function fit(samples: Sample[], opt: ModelOptions = {}): Model {
  const n = samples.length;
  const noise = opt.noise ?? 0.06;
  const lengthscales = opt.lengthscales ?? [0.05, 0.07, 0.1, 0.14, 0.2, 0.28];
  const mean = opt.priorMean ?? samples.reduce((s, p) => s + p.v, 0) / Math.max(n, 1);
  const spread = samples.reduce((s, p) => s + (p.v - mean) ** 2, 0) / Math.max(n, 1);
  const variance = Math.max(spread, 0.04);
  const noiseVar = noise * noise;

  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = samples[i];
    xs[i] = p.x;
    ys[i] = p.y;
    y[i] = p.v - mean;
  }

  const dists = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    const xi = xs[i];
    const yi = ys[i];
    const iRow = i * n;
    for (let k = 0; k < i; k++) {
      const dx = xi - xs[k];
      const dy = yi - ys[k];
      dists[iRow + k] = Math.sqrt(dx * dx + dy * dy);
    }
  }

  let K = new Float64Array(n * n);
  let bestL = new Float64Array(n * n);
  let vBuf = new Float64Array(n);
  let bestV = new Float64Array(n);
  let bestLml = -Infinity;
  let bestLengthscale = -1;
  const diag = variance + noiseVar + 1e-8;

  for (const l of lengthscales) {
    const scale = SQRT5 / l;
    for (let i = 0; i < n; i++) {
      const iRow = i * n;
      for (let k = 0; k < i; k++) {
        const a = dists[iRow + k] * scale;
        K[iRow + k] = variance * (1 + a + a * a * THIRD) * Math.exp(-a);
      }
      K[iRow + i] = diag;
    }
    if (!cholesky(K, n)) continue;
    forwardInto(K, n, y, vBuf);
    let lml = 0;
    for (let i = 0; i < n; i++) {
      const vi = vBuf[i];
      lml -= 0.5 * vi * vi + Math.log(K[i * n + i]);
    }
    if (lml > bestLml) {
      bestLml = lml;
      bestLengthscale = l;
      const tmpL = bestL;
      bestL = K;
      K = tmpL;
      const tmpV = bestV;
      bestV = vBuf;
      vBuf = tmpV;
    }
  }
  if (bestLengthscale < 0) throw new Error('GP fit failed');

  const alpha = backward(bestL, n, bestV);
  const weights = new Float64Array(n);
  const invDiag = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    weights[i] = variance * alpha[i];
    invDiag[i] = 1 / bestL[i * n + i];
  }
  const model: Model = { samples, lengthscale: bestLengthscale, mean, variance, noiseVar, L: bestL, alpha };
  packedModelCache.set(model, { n, xs, ys, weights, invDiag, scale: SQRT5 / bestLengthscale });
  return model;
}

let predictKBuf = new Float64Array(0);
let predictVBuf = new Float64Array(0);

export function predictMean(m: Model, p: Point): number {
  const { n, xs, ys, weights, scale } = getPackedModel(m);
  const px = p.x;
  const py = p.y;
  let s = m.mean;
  for (let i = 0; i < n; i++) {
    const dx = px - xs[i];
    const dy = py - ys[i];
    const a = Math.sqrt(dx * dx + dy * dy) * scale;
    s += (1 + a + a * a * THIRD) * Math.exp(-a) * weights[i];
  }
  return s;
}

export function predict(m: Model, p: Point): { mu: number; sd: number } {
  const { n, xs, ys, weights, invDiag, scale } = getPackedModel(m);
  if (predictKBuf.length < n) {
    predictKBuf = new Float64Array(n);
    predictVBuf = new Float64Array(n);
  }
  const px = p.x;
  const py = p.y;
  const { variance } = m;
  let mu = m.mean;
  for (let i = 0; i < n; i++) {
    const dx = px - xs[i];
    const dy = py - ys[i];
    const a = Math.sqrt(dx * dx + dy * dy) * scale;
    const base = (1 + a + a * a * THIRD) * Math.exp(-a);
    predictKBuf[i] = variance * base;
    mu += base * weights[i];
  }
  forwardWithInvDiag(m.L, invDiag, n, predictKBuf, predictVBuf);
  let q = variance;
  for (let i = 0; i < n; i++) {
    const vi = predictVBuf[i];
    q -= vi * vi;
  }
  return { mu, sd: Math.sqrt(Math.max(q, 0)) };
}

export function predictMeanGrid(m: Model, w: number, h: number, pad: number): { w: number; h: number; values: Float64Array } {
  const values = new Float64Array(w * h);
  if (w <= 0 || h <= 0) return { w, h, values };

  const { n, xs, ys, weights, scale } = getPackedModel(m);
  const mean = m.mean;
  const span = 1 + 2 * pad;

  const gx = new Float64Array(w);
  for (let i = 0; i < w; i++) gx[i] = clamp(-pad + ((i + 0.5) / w) * span, 0, 1);
  const gy = new Float64Array(h);
  for (let j = 0; j < h; j++) gy[j] = clamp(-pad + ((j + 0.5) / h) * span, 0, 1);

  let leftEnd = 0;
  while (leftEnd + 1 < w && gx[leftEnd + 1] === gx[0]) leftEnd++;
  let rightStart = w - 1;
  while (rightStart > leftEnd && gx[rightStart - 1] === gx[w - 1]) rightStart--;

  let topEnd = 0;
  while (topEnd + 1 < h && gy[topEnd + 1] === gy[0]) topEnd++;
  let botStart = h - 1;
  while (botStart > topEnd && gy[botStart - 1] === gy[h - 1]) botStart--;

  const dy2 = new Float64Array(n);
  for (let j = topEnd; j <= botStart; j++) {
    const y = gy[j];
    for (let s = 0; s < n; s++) {
      const dy = y - ys[s];
      dy2[s] = dy * dy;
    }
    const row = j * w;
    for (let i = leftEnd; i <= rightStart; i++) {
      const x = gx[i];
      let sum = mean;
      for (let s = 0; s < n; s++) {
        const dx = x - xs[s];
        const a = Math.sqrt(dx * dx + dy2[s]) * scale;
        sum += (1 + a + a * a * THIRD) * Math.exp(-a) * weights[s];
      }
      values[row + i] = sum;
    }
    if (leftEnd > 0) {
      const vLeft = values[row + leftEnd];
      for (let i = 0; i < leftEnd; i++) values[row + i] = vLeft;
    }
    if (rightStart < w - 1) {
      const vRight = values[row + rightStart];
      for (let i = rightStart + 1; i < w; i++) values[row + i] = vRight;
    }
  }

  const topSrcStart = topEnd * w;
  const topSrcEnd = topSrcStart + w;
  for (let j = 0; j < topEnd; j++) {
    values.copyWithin(j * w, topSrcStart, topSrcEnd);
  }
  const botSrcStart = botStart * w;
  const botSrcEnd = botSrcStart + w;
  for (let j = botStart + 1; j < h; j++) {
    values.copyWithin(j * w, botSrcStart, botSrcEnd);
  }

  return { w, h, values };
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

const EVAL_SIDE = 30;
const EVAL = gridPoints(EVAL_SIDE, EVAL_SIDE);
const EVAL_X = Float64Array.from(EVAL, (p) => p.x);
const EVAL_Y = Float64Array.from(EVAL, (p) => p.y);
const EVAL_GRID_X = Float64Array.from({ length: EVAL_SIDE }, (_, i) => (i + 0.5) / EVAL_SIDE);
const EVAL_GRID_Y = Float64Array.from({ length: EVAL_SIDE }, (_, j) => (j + 0.5) / EVAL_SIDE);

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
      cached[i] = truth(t, EVAL_X[i], EVAL_Y[i]);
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
  const { n, xs, ys, weights, scale } = getPackedModel(m);
  const mean = m.mean;
  const tau = t.tau;
  const dy2 = new Float64Array(n);
  for (let j = 0; j < EVAL_SIDE; j++) {
    const py = EVAL_GRID_Y[j];
    for (let s = 0; s < n; s++) {
      const dy = py - ys[s];
      dy2[s] = dy * dy;
    }
    const row = j * EVAL_SIDE;
    for (let i = 0; i < EVAL_SIDE; i++) {
      const px = EVAL_GRID_X[i];
      let pred = mean;
      for (let s = 0; s < n; s++) {
        const dx = px - xs[s];
        const a = Math.sqrt(dx * dx + dy2[s]) * scale;
        pred += (1 + a + a * a * THIRD) * Math.exp(-a) * weights[s];
      }
      const idx = row + i;
      const real = reals[idx];
      if (pred > tau) {
        claimed++;
        if (real <= tau) wrong++;
      }
      if (mask[idx]) {
        mu.push(pred);
        fv.push(real);
      }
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
const CAND_X = Float64Array.from(CANDIDATES, (p) => p.x);
const CAND_Y = Float64Array.from(CANDIDATES, (p) => p.y);

/**
 * 选一批实验。share 是投向“高不确定性与预测边界/阴性区域”的名额比例，
 * 其余名额挑模型预测最好的位置（彼此保持最小间距）。每选一个就更新方差，避免扎堆。
 */
export function selectBatch(m: Model, count: number, share: number, tested: Point[], tau: number): Pick[] {
  const testedLen = tested.length;
  const tx = new Float64Array(testedLen);
  const ty = new Float64Array(testedLen);
  for (let i = 0; i < testedLen; i++) {
    tx[i] = tested[i].x;
    ty[i] = tested[i].y;
  }

  const candLen = CAND_X.length;
  const ax = new Float64Array(candLen);
  const ay = new Float64Array(candLen);
  let activeCount = 0;
  const minDistSq = 0.022 * 0.022;
  for (let i = 0; i < candLen; i++) {
    const cx = CAND_X[i];
    const cy = CAND_Y[i];
    let ok = true;
    for (let j = 0; j < testedLen; j++) {
      const dx = tx[j] - cx;
      const dy = ty[j] - cy;
      if (dx * dx + dy * dy <= minDistSq) {
        ok = false;
        break;
      }
    }
    if (ok) {
      ax[activeCount] = cx;
      ay[activeCount] = cy;
      activeCount++;
    }
  }

  const { n, xs, ys, weights, invDiag, scale } = getPackedModel(m);
  const { mean, variance, noiseVar, L } = m;
  const explore = Math.round(count * share);

  const mu = new Float64Array(activeCount);
  const used = new Uint8Array(activeCount);
  const chosen: Pick[] = [];

  if (explore === 0) {
    for (let ci = 0; ci < activeCount; ci++) {
      const cx = ax[ci];
      const cy = ay[ci];
      let mVal = mean;
      for (let i = 0; i < n; i++) {
        const dx = cx - xs[i];
        const dy = cy - ys[i];
        const a = Math.sqrt(dx * dx + dy * dy) * scale;
        mVal += (1 + a + a * a * THIRD) * Math.exp(-a) * weights[i];
      }
      mu[ci] = mVal;
    }
  } else {
    const vStride = n + Math.max(0, explore - 1);
    const vFlat = new Float64Array(activeCount * vStride);
    const q = new Float64Array(activeCount);

    for (let ci = 0; ci < activeCount; ci++) {
      const cx = ax[ci];
      const cy = ay[ci];
      const vOff = ci * vStride;
      let mVal = mean;
      for (let i = 0; i < n; i++) {
        const dx = cx - xs[i];
        const dy = cy - ys[i];
        const a = Math.sqrt(dx * dx + dy * dy) * scale;
        const base = (1 + a + a * a * THIRD) * Math.exp(-a);
        vFlat[vOff + i] = variance * base;
        mVal += base * weights[i];
      }
      mu[ci] = mVal;
    }

    let ci = 0;
    for (; ci + 3 < activeCount; ci += 4) {
      const vOff0 = ci * vStride;
      const vOff1 = vOff0 + vStride;
      const vOff2 = vOff1 + vStride;
      const vOff3 = vOff2 + vStride;
      let q0 = variance;
      let q1 = variance;
      let q2 = variance;
      let q3 = variance;
      for (let i = 0; i < n; i++) {
        const row = i * n;
        let s0 = vFlat[vOff0 + i];
        let s1 = vFlat[vOff1 + i];
        let s2 = vFlat[vOff2 + i];
        let s3 = vFlat[vOff3 + i];
        for (let k = 0; k < i; k++) {
          const lik = L[row + k];
          s0 -= lik * vFlat[vOff0 + k];
          s1 -= lik * vFlat[vOff1 + k];
          s2 -= lik * vFlat[vOff2 + k];
          s3 -= lik * vFlat[vOff3 + k];
        }
        const inv = invDiag[i];
        const v0 = s0 * inv;
        const v1 = s1 * inv;
        const v2 = s2 * inv;
        const v3 = s3 * inv;
        vFlat[vOff0 + i] = v0;
        vFlat[vOff1 + i] = v1;
        vFlat[vOff2 + i] = v2;
        vFlat[vOff3 + i] = v3;
        q0 -= v0 * v0;
        q1 -= v1 * v1;
        q2 -= v2 * v2;
        q3 -= v3 * v3;
      }
      q[ci] = q0 > 1e-9 ? q0 : 1e-9;
      q[ci + 1] = q1 > 1e-9 ? q1 : 1e-9;
      q[ci + 2] = q2 > 1e-9 ? q2 : 1e-9;
      q[ci + 3] = q3 > 1e-9 ? q3 : 1e-9;
    }
    for (; ci < activeCount; ci++) {
      const vOff = ci * vStride;
      let qVal = variance;
      for (let i = 0; i < n; i++) {
        const row = i * n;
        let s = vFlat[vOff + i];
        for (let k = 0; k < i; k++) s -= L[row + k] * vFlat[vOff + k];
        const vVal = s * invDiag[i];
        vFlat[vOff + i] = vVal;
        qVal -= vVal * vVal;
      }
      q[ci] = qVal > 1e-9 ? qVal : 1e-9;
    }

    for (let step = 0; step < explore; step++) {
      const boundary = step % 2 === 1;
      let bestIdx = -1;
      let score = -Infinity;
      for (let ci = 0; ci < activeCount; ci++) {
        if (used[ci]) continue;
        const sd = Math.sqrt(q[ci]);
        const val = boundary ? 1.96 * sd - Math.abs(mu[ci] - tau) : sd;
        if (val > score) {
          score = val;
          bestIdx = ci;
        }
      }
      if (bestIdx >= 0) {
        used[bestIdx] = 1;
        chosen.push({ x: ax[bestIdx], y: ay[bestIdx], why: boundary ? 'boundary' : 'uncertain' });
        if (step + 1 < explore) {
          const vLen = n + step;
          const invDenom = 1 / Math.sqrt(q[bestIdx] + noiseVar);
          const bx = ax[bestIdx];
          const by = ay[bestIdx];
          const bOff = bestIdx * vStride;
          for (let ci = 0; ci < activeCount; ci++) {
            if (used[ci]) continue;
            const dx = ax[ci] - bx;
            const dy = ay[ci] - by;
            const a = Math.sqrt(dx * dx + dy * dy) * scale;
            let cov = variance * (1 + a + a * a * THIRD) * Math.exp(-a);
            const cOff = ci * vStride;
            let k = 0;
            const limit = vLen - 3;
            for (; k < limit; k += 4) {
              cov -=
                vFlat[cOff + k] * vFlat[bOff + k] +
                vFlat[cOff + k + 1] * vFlat[bOff + k + 1] +
                vFlat[cOff + k + 2] * vFlat[bOff + k + 2] +
                vFlat[cOff + k + 3] * vFlat[bOff + k + 3];
            }
            for (; k < vLen; k++) cov -= vFlat[cOff + k] * vFlat[bOff + k];
            const c = cov * invDenom;
            vFlat[cOff + vLen] = c;
            const nq = q[ci] - c * c;
            q[ci] = nq > 1e-9 ? nq : 1e-9;
          }
        }
      }
    }
  }

  const maxExploit = Math.max(0, count - chosen.length);
  const exploitX = new Float64Array(maxExploit);
  const exploitY = new Float64Array(maxExploit);
  let exploitCount = 0;
  let spacing = 0.075;
  while (chosen.length < count) {
    const spacingSq = spacing * spacing;
    let bestIdx = -1;
    let score = -Infinity;
    for (let ci = 0; ci < activeCount; ci++) {
      if (used[ci] || mu[ci] <= score) continue;
      const cx = ax[ci];
      const cy = ay[ci];
      let tooClose = false;
      for (let e = 0; e < exploitCount; e++) {
        const dx = exploitX[e] - cx;
        const dy = exploitY[e] - cy;
        if (dx * dx + dy * dy < spacingSq) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      score = mu[ci];
      bestIdx = ci;
    }
    if (bestIdx >= 0) {
      used[bestIdx] = 1;
      const bx = ax[bestIdx];
      const by = ay[bestIdx];
      chosen.push({ x: bx, y: by, why: 'exploit' });
      exploitX[exploitCount] = bx;
      exploitY[exploitCount] = by;
      exploitCount++;
    } else if (spacing > 0.01) {
      spacing *= 0.7;
    } else {
      break;
    }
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
