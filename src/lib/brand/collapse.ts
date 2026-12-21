/**
 * REGENESIS 页眉标志收拢（VI 2.0 · 动效）：页面顶部显示文字标志 REGENESIS，
 * 向下滚动后 E-GENE-SIS 滑入 R 背后，R 这一条线重新折叠成标志，红点最后落在左上起点。
 * 回到顶部（或悬停在收拢后的标志上）时反向展开。
 *
 * 几何与时序来自 regenesis-motion/collapse/regenesis-collapse.js（演示 artifact HKwZEsV4Nxw3yt62HHsPSK）。
 * 这里改成接管服务端渲染好的 SVG（见 components/brand/HeaderCollapse.astro），
 * 这样没有 JS 时页眉照样显示完整的文字标志，也不会有布局跳动。
 */

// R 与标志拆成一一对应的四段；每段按航向插值再积分，所以线是"折过去"而不是"化过去"。
//   1 竖+横 → 顶横 · 2 碗 → 上弯 · 3 回笔+尖角 → 下弯 · 4 腿 → 尾巴
const R_PIECES = [
  ['M 0 100 V 0', 'M 0 0 H 38'],
  ['M 38 0 A 23.5 23.5 0 0 1 38 47'],
  ['M 38 47 H 0', 'M 0 47 H 30'],
  ['M 30 47 L 62 100'],
];
const MARK_PIECES = [
  ['M 20 70 H 210'],
  ['M 210 70 A 54 54 0 0 1 210 178'],
  ['M 210 178 H 150', 'M 150 178 A 54 54 0 0 0 150 286', 'M 150 286 H 165'],
  ['M 165 286 C 230 286 272 336 272 400'],
];
const STEPS = [90, 70, 110, 60];

// 标志在文字标志坐标里的位置：线宽保持 20，标志约为大写字高的 1.3 倍，红点左缘与 R 竖笔左缘对齐。
// 红点规则：圆心 = 起笔 − (线宽, 线宽)，r = 线宽 / 2，点与线头的间隙保持 0.41 × 线宽。
export const MS = 0.394;
const SW = 20 / MS;
const MTX = 12.1;
const MTY = -42.6;
export const DOT = { x: MTX + MS * (20 - SW), y: MTY + MS * (70 - SW), r: 10 };
export const CLIP_X = 74; // 字母消失在 R 背后
const TRAIN_DX = 833.5 - CLIP_X + 6; // 最后一个 S 也完全藏住

type Pt = [number, number];
interface Turtle {
  x: number;
  y: number;
  L: number[];
  H: number[];
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const ioCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const ioQuint = (t: number) => (t < 0.5 ? 16 * t ** 5 : 1 - Math.pow(-2 * t + 2, 5) / 2);
const outBack = (t: number) => {
  const c1 = 1.9;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

function samplePieces(svg: SVGSVGElement, pieces: string[][], tf?: (x: number, y: number) => Pt): Pt[] {
  const pts: Pt[] = [];
  pieces.forEach((subs, k) => {
    const paths = subs.map((d) => {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
      return p;
    });
    const lens = paths.map((p) => p.getTotalLength());
    const tot = lens.reduce((x, y) => x + y, 0);
    let left = STEPS[k];
    paths.forEach((p, j) => {
      const n = j === paths.length - 1 ? left : Math.max(1, Math.round((STEPS[k] * lens[j]) / tot));
      left -= n;
      const start = pts.length === 0 ? 0 : 1;
      for (let i = start; i <= n; i++) {
        const q = p.getPointAtLength((lens[j] * i) / n);
        pts.push(tf ? tf(q.x, q.y) : [q.x, q.y]);
      }
      p.remove();
    });
  });
  return pts;
}

// 点列 → 起点 + 每步（长度、展开后的航向）。半圈按顺时针为负展开。
function turtle(pts: Pt[]): Turtle {
  const L: number[] = [];
  const H: number[] = [];
  let prev: number | null = null;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dy = pts[i][1] - pts[i - 1][1];
    let h = Math.atan2(dy, dx);
    if (prev !== null) {
      let d = h - prev;
      while (d > Math.PI - 1e-6) d -= 2 * Math.PI;
      while (d <= -Math.PI - 1e-6) d += 2 * Math.PI;
      h = prev + d;
    }
    L.push(Math.hypot(dx, dy));
    H.push(h);
    prev = h;
  }
  return { x: pts[0][0], y: pts[0][1], L, H };
}

let shapes: { A: Turtle; B: Turtle } | null = null;

export class Collapse {
  p = -1;
  private raf = 0;
  private train: SVGGElement;
  private line: SVGPathElement;
  private dot: SVGCircleElement;
  private A: Turtle;
  private B: Turtle;

  constructor(svg: SVGSVGElement, public duration = 1000) {
    this.train = svg.querySelector('[data-rgc-train]') as SVGGElement;
    this.line = svg.querySelector('[data-rgc-line]') as SVGPathElement;
    this.dot = svg.querySelector('[data-rgc-dot]') as SVGCircleElement;
    if (!shapes) {
      shapes = {
        A: turtle(samplePieces(svg, R_PIECES)),
        B: turtle(samplePieces(svg, MARK_PIECES, (x, y) => [MTX + MS * x, MTY + MS * y])),
      };
    }
    this.A = shapes.A;
    this.B = shapes.B;
  }

  /** p: 0 = 文字标志，1 = 标志 */
  set(p: number) {
    p = clamp(p);
    if (p === this.p) return;
    this.p = p;
    // 1 · E-GENE-SIS 整列左移，消失在 R 背后
    const t1 = ioQuint(seg(p, 0, 0.56));
    this.train.setAttribute('transform', `translate(${(-TRAIN_DX * t1).toFixed(2)} 0)`);
    this.train.style.display = t1 >= 1 ? 'none' : '';
    // 2 · R 这一条线重新折叠成标志
    const t2 = ioCubic(seg(p, 0.44, 0.9));
    const { A, B } = this;
    let x = A.x + (B.x - A.x) * t2;
    let y = A.y + (B.y - A.y) * t2;
    let d = 'M' + x.toFixed(2) + ' ' + y.toFixed(2);
    for (let i = 0; i < A.L.length; i++) {
      const l = A.L[i] + (B.L[i] - A.L[i]) * t2;
      const h = A.H[i] + (B.H[i] - A.H[i]) * t2;
      x += l * Math.cos(h);
      y += l * Math.sin(h);
      d += 'L' + x.toFixed(2) + ' ' + y.toFixed(2);
    }
    this.line.setAttribute('d', d);
    // 3 · 红点落在左上起点
    const t3 = seg(p, 0.8, 1);
    this.dot.setAttribute('r', (DOT.r * (t3 <= 0 ? 0 : outBack(t3))).toFixed(2));
  }

  to(target: number, ms?: number) {
    cancelAnimationFrame(this.raf);
    const from = this.p < 0 ? 0 : this.p;
    const dur = (ms ?? this.duration) * Math.abs(target - from);
    if (dur <= 0) {
      this.set(target);
      return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      this.set(from + (target - from) * k);
      if (k < 1) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  stop() {
    cancelAnimationFrame(this.raf);
  }
}
