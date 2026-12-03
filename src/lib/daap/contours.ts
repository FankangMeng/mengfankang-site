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

/** 返回每个阈值对应的 path 字符串，坐标已缩放到 vw×vh 的视窗（[0,1]² 对应整个视窗）。 */
export function contourPaths(field: Field, thresholds: number[], vw: number, vh: number): { level: number; d: string }[] {
  const gen = contours().size([field.w, field.h]).thresholds(thresholds);
  const span = 1 + 2 * PAD;
  const X = (gx: number) => r1((-PAD + (gx / field.w) * span) * vw);
  const Y = (gy: number) => r1((-PAD + (gy / field.h) * span) * vh);
  return gen(Array.from(field.values)).map((mp) => ({
    level: mp.value,
    d: mp.coordinates
      .map((poly) =>
        poly
          .map((ring) => 'M' + ring.map(([x, y]) => `${X(x)},${Y(y)}`).join('L') + 'Z')
          .join(''),
      )
      .join(''),
  }));
}

/** 单一阈值的填充区域（例如“模型认为有功能”的范围）。 */
export function regionPath(field: Field, threshold: number, vw: number, vh: number): string {
  return contourPaths(field, [threshold], vw, vh)[0]?.d ?? '';
}

export const LEVELS = Array.from({ length: 18 }, (_, i) => 0.125 + i * 0.05);
