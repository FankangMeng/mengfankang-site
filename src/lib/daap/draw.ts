/**
 * 把地形、模型认知与样本画成 SVG 字符串。构建时与浏览器里共用。
 * 所有样式都是内联的（见 svg-style.ts）。
 */
import { markPath, VIEW, X, Y, type ModelLayers, type TruthLayers, type Mark } from './scenes.ts';
import { STY, markStyle } from './svg-style.ts';

export function truthSvg(T: Pick<TruthLayers, 'land' | 'minor' | 'major' | 'shore'>): string {
  return (
    `<path d="${T.land}" fill-rule="evenodd" style="${STY.land}"/>` +
    `<path d="${T.minor}" style="${STY.minor}"/>` +
    `<path d="${T.major}" style="${STY.major}"/>` +
    `<path d="${T.shore}" style="${STY.shore}"/>`
  );
}

export function modelSvg(m: Pick<ModelLayers, 'levels' | 'claimed' | 'phantom'>, hatchId: string): string {
  return (
    `<path d="${m.phantom}" fill="url(#${hatchId})" fill-rule="evenodd" style="${STY.phantom}"/>` +
    `<path d="${m.levels}" style="${STY.mLevels}"/>` +
    `<path d="${m.claimed}" style="${STY.mClaimed}"/>`
  );
}

export function marksSvg(marks: Mark[], r = 5.8): string {
  return marks
    .map((m) => `<path d="${markPath(m.shape, m.shape === 'anchor' ? 4.8 : r)}" transform="translate(${m.x} ${m.y})" style="${markStyle(m.shape, m.filled)}"/>`)
    .join('');
}

export function ringsSvg(points: { x: number; y: number }[], r = 11): string {
  return points
    .map((p) => `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${r}" style="fill:none;stroke:#0d0b0b;stroke-width:1.6"/>`)
    .join('');
}

export function frameSvg(): string {
  const ticks: string[] = [];
  for (let t = 0; t <= VIEW.w; t += 100) ticks.push(`<line x1="${t}" y1="0" x2="${t}" y2="7" style="${STY.tick}"/><line x1="${t}" y1="${VIEW.h}" x2="${t}" y2="${VIEW.h - 7}" style="${STY.tick}"/>`);
  for (let t = 0; t <= VIEW.h; t += 100) ticks.push(`<line x1="0" y1="${t}" x2="7" y2="${t}" style="${STY.tick}"/><line x1="${VIEW.w}" y1="${t}" x2="${VIEW.w - 7}" y2="${t}" style="${STY.tick}"/>`);
  return `<rect x="0.5" y="0.5" width="${VIEW.w - 1}" height="${VIEW.h - 1}" style="${STY.frame}"/>${ticks.join('')}`;
}

export function hatchPattern(id: string): string {
  return `<pattern id="${id}" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" style="${STY.hatchLine}"/></pattern>`;
}
