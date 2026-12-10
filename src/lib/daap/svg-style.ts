/**
 * 图件共用的 SVG 内联样式。
 * <use> 实例里的元素不会匹配文档样式表里的后代选择器，所以地形与标记一律用内联 style，
 * 这样同一份定义可以在舞台、小图和客户端脚本里复用。
 */
export const INK = '#0d0b0b';
export const PAPER = '#f7f7f2';
export const RED = '#e7141b';
export const BLUE = '#2f5fd6';
export const LAND = '#e9e3d2';

export const STY = {
  land: `fill:${LAND};opacity:.9;stroke:none`,
  minor: 'fill:none;stroke:rgba(13,11,11,.26);stroke-width:.8',
  major: 'fill:none;stroke:rgba(13,11,11,.52);stroke-width:1.1',
  shore: `fill:none;stroke:${INK};stroke-width:1.9;stroke-linejoin:round`,
  frame: `fill:none;stroke:${INK};stroke-width:1.2`,
  tick: `stroke:${INK};stroke-width:1`,
  hatchLine: `stroke:${BLUE};stroke-width:1.3;opacity:.55`,
  mLevels: `fill:none;stroke:${BLUE};stroke-width:1;opacity:.55`,
  mClaimed: `fill:none;stroke:${BLUE};stroke-width:2.4;stroke-linejoin:round`,
  phantom: 'stroke:none;opacity:.95',
  pos: `fill:${RED};stroke:${PAPER};stroke-width:1.4;paint-order:stroke`,
  neg: `fill:${PAPER};stroke:${RED};stroke-width:1.9`,
  anchor: `fill:${PAPER};stroke:${RED};stroke-width:2;stroke-linejoin:round`,
  cross: 'fill:none;stroke:#8b867d;stroke-width:1.3;stroke-linecap:round;opacity:.85',
  hist: `fill:#9d988e;stroke:${PAPER};stroke-width:1.2`,
  well: `fill:${INK};stroke:${PAPER};stroke-width:1.6;paint-order:stroke`,
  sheet: `fill:${PAPER}`,
} as const;

export function markStyle(shape: string, filled: boolean): string {
  if (shape === 'anchor' || shape === 'anchor-down') return STY.anchor;
  if (shape === 'cross') return STY.cross;
  return filled ? STY.pos : STY.neg;
}
