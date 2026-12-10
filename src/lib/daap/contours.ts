/**
 * 把二维标量场变成 SVG 等值线路径。构建时（SSR）与浏览器里共用。
 * 网格覆盖的范围比 [0,1]² 稍大，用 clipPath 裁掉边缘，避免等值线贴着图框画出多余的边。
 */
import { contours } from 'd3-contour';

export const PAD = 0.06;

export type Field = { w: number; h: number; values: Float64Array };

/** 在 [-PAD, 1+PAD]² 上按单元中心采样。 */
export function sampleField(fn: (x: number, y: number) => number, w: number, h: number): Field {
  const values = new Float64Array(w * h);
  const span = 1 + 2 * PAD;
  for (let j = 0; j < h; j++) {
    const y = -PAD + ((j + 0.5) / h) * span;
    for (let i = 0; i < w; i++) {
      values[j * w + i] = fn(-PAD + ((i + 0.5) / w) * span, y);
    }
  }
  return { w, h, values };
}

const r1 = (v: number) => Math.round(v * 10) / 10;

type Pt = [number, number];

function pointSegDistSq(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    const ex = p[0] - a[0];
    const ey = p[1] - a[1];
    return ex * ex + ey * ey;
  }
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
  const px = a[0] + t * dx;
  const py = a[1] + t * dy;
  const ex = p[0] - px;
  const ey = p[1] - py;
  return ex * ex + ey * ey;
}

function rdpOpen(pts: Pt[], tolSq: number): Pt[] {
  const n = pts.length;
  if (n <= 2) return pts;
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length > 0) {
    const [lo, hi] = stack.pop()!;
    let maxDistSq = -1;
    let maxIdx = -1;
    const a = pts[lo];
    const b = pts[hi];
    for (let i = lo + 1; i < hi; i++) {
      const d = pointSegDistSq(pts[i], a, b);
      if (d > maxDistSq) {
        maxDistSq = d;
        maxIdx = i;
      }
    }
    if (maxDistSq > tolSq && maxIdx !== -1) {
      keep[maxIdx] = 1;
      stack.push([lo, maxIdx], [maxIdx, hi]);
    }
  }
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i]);
  return out;
}

/** 闭合等值线环的 Ramer-Douglas-Peucker 简化（坐标单位与 tolerance 一致，默认 0.5 viewBox 单位）。 */
export function simplifyClosedRing(ring: Pt[], tolerance = 0.5): Pt[] {
  if (ring.length === 0) return [];
  let end = ring.length;
  if (end > 1 && ring[0][0] === ring[end - 1][0] && ring[0][1] === ring[end - 1][1]) end--;
  const pts = ring.slice(0, end);
  const n = pts.length;
  if (n <= 3 || tolerance <= 0) return pts;

  const farthestFrom = (idx: number): number => {
    const [ox, oy] = pts[idx];
    let best = idx;
    let bestDistSq = -1;
    for (let i = 0; i < n; i++) {
      const dx = pts[i][0] - ox;
      const dy = pts[i][1] - oy;
      const d = dx * dx + dy * dy;
      if (d > bestDistSq) {
        bestDistSq = d;
        best = i;
      }
    }
    return best;
  };

  const a = farthestFrom(0);
  const b = farthestFrom(a);
  if (a === b) return pts.slice(0, 3);

  const half1: Pt[] = [];
  for (let i = a; ; i = (i + 1) % n) {
    half1.push(pts[i]);
    if (i === b) break;
  }
  const half2: Pt[] = [];
  for (let i = b; ; i = (i + 1) % n) {
    half2.push(pts[i]);
    if (i === a) break;
  }

  const tolSq = tolerance * tolerance;
  const s1 = rdpOpen(half1, tolSq);
  const s2 = rdpOpen(half2, tolSq);
  return [...s1.slice(0, -1), ...s2.slice(0, -1)];
}

/** 返回每个阈值对应的 path 字符串，坐标已缩放到 vw×vh 的视窗（[0,1]² 对应整个视窗）。 */
export function contourPaths(
  field: Field,
  thresholds: number[],
  vw: number,
  vh: number,
  tolerance = 0.5,
): { level: number; d: string }[] {
  const gen = contours().size([field.w, field.h]).thresholds(thresholds);
  const span = 1 + 2 * PAD;
  const sx = (gx: number) => (-PAD + (gx / field.w) * span) * vw;
  const sy = (gy: number) => (-PAD + (gy / field.h) * span) * vh;
  return gen(Array.from(field.values)).map((mp) => ({
    level: mp.value,
    d: mp.coordinates
      .map((poly) =>
        poly
          .map((ring) => {
            const scaled: Pt[] = ring.map(([x, y]) => [sx(x), sy(y)]);
            const simplified = simplifyClosedRing(scaled, tolerance);
            const rounded: Pt[] = [];
            for (const [x, y] of simplified) {
              const rx = r1(x);
              const ry = r1(y);
              const prev = rounded[rounded.length - 1];
              if (!prev || prev[0] !== rx || prev[1] !== ry) rounded.push([rx, ry]);
            }
            if (rounded.length > 1) {
              const first = rounded[0];
              const last = rounded[rounded.length - 1];
              if (first[0] === last[0] && first[1] === last[1]) rounded.pop();
            }
            if (rounded.length < 3) return '';
            return 'M' + rounded.map(([x, y]) => `${x},${y}`).join('L') + 'Z';
          })
          .join(''),
      )
      .join(''),
  }));
}

/** 单一阈值的填充区域（例如“模型认为有功能”的范围）。 */
export function regionPath(field: Field, threshold: number, vw: number, vh: number, tolerance = 0.5): string {
  return contourPaths(field, [threshold], vw, vh, tolerance)[0]?.d ?? '';
}

export const LEVELS = Array.from({ length: 18 }, (_, i) => 0.125 + i * 0.05);
