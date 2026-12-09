import { onceVisible, reducedMotion } from './mount.ts';
import { announce, setSvgLabel } from './a11y.ts';
import { createEngine, makeTerrain, type Metrics, type Terrain, type Week } from './sim.ts';
import { marks, modelLayers, truthLayers, type TruthLayers } from './scenes.ts';
import { marksSvg, modelSvg, ringsSvg, truthSvg } from './draw.ts';
import band from '../../data/daap/engine-band.json' with { type: 'json' };

export type Metric = 'blind' | 'phantom' | 'best';
export type Engine = ReturnType<typeof createEngine>;
export type BandMap = Record<string, Record<Metric, number[][]>>;

const POOL = Array.from({ length: 200 }, (_, i) => 1000 + i);
const RANGE: Record<Metric, [number, number]> = { blind: [-0.4, 1], phantom: [0, 1], best: [0.4, 1] };
const METRIC_LABEL: Record<Metric, string> = { blind: '盲区排序', phantom: '假高地占比', best: '最优变体' };
const fmtMetric = (m: Metric, v: number) => (m === 'phantom' ? `${Math.round(v * 100)}%` : v.toFixed(2));
const DEFAULT_BANDS = band.band as unknown as BandMap;
const shareKey = (s: number) => (Math.round(s * 10) / 10).toString();
const CHART_W = 360;

export type Fig6Deps = {
  makeTerrain: typeof makeTerrain;
  truthLayers: typeof truthLayers;
  createEngine: typeof createEngine;
  modelLayers: typeof modelLayers;
  marks: typeof marks;
  truthSvg: typeof truthSvg;
  modelSvg: typeof modelSvg;
  marksSvg: typeof marksSvg;
  ringsSvg: typeof ringsSvg;
  reducedMotion: () => boolean;
  onceVisible: (el: Element, cb: () => void, signal: AbortSignal, margin?: string) => void;
  setTimeout: (cb: () => void, ms: number) => number;
  clearTimeout: (id: number) => void;
  observeResize?: (el: Element, cb: () => void) => (() => void) | null;
  random: () => number;
  bands: BandMap;
};

const defaultDeps: Fig6Deps = {
  makeTerrain,
  truthLayers,
  createEngine,
  modelLayers,
  marks,
  truthSvg,
  modelSvg,
  marksSvg,
  ringsSvg,
  reducedMotion,
  onceVisible,
  setTimeout: (cb, ms) => globalThis.setTimeout(cb, ms) as unknown as number,
  clearTimeout: (id) => globalThis.clearTimeout(id as unknown as ReturnType<typeof setTimeout>),
  observeResize: (el, cb) => {
    if (!('ResizeObserver' in globalThis)) return null;
    const ro = new globalThis.ResizeObserver(cb);
    ro.observe(el);
    return () => ro.disconnect();
  },
  random: () => Math.random(),
  bands: DEFAULT_BANDS,
};

export function mountFig6(root: HTMLElement, signal: AbortSignal, overrides: Partial<Fig6Deps> = {}): () => void {
  const deps: Fig6Deps = { ...defaultDeps, ...overrides };
  const bands = deps.bands;

  const q = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
  const map = q<SVGSVGElement>('[data-map]');
  const layer = (n: string) => map.querySelector<SVGGElement>(`[data-layer="${n}"]`)!;
  const chart = q<SVGSVGElement>('[data-chart]');
  const slider = q<HTMLInputElement>('[data-share]');
  const out = q<HTMLOutputElement>('[data-out]');
  const btnNext = q<HTMLButtonElement>('[data-next]');
  const btnRun = q<HTMLButtonElement>('[data-run]');
  const btnReset = q<HTMLButtonElement>('[data-reset]');
  const btnMap = q<HTMLButtonElement>('[data-newmap]');
  const metricBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-metric]'));

  let seed = Number(root.dataset.seed);
  let renderedSeed = seed; // 初始的地形来自页面共用的 <use>
  let renderedWeek = 0;
  let renderedWeekRef: Week | null = null;
  let terrain: Terrain | null = null;
  let truthL: TruthLayers | null = null;
  let engine: Engine | null = null;
  let metric: Metric = 'blind';
  let timer = 0;
  let k = 1; // SVG 文字放大系数：让图里的字在任何宽度下约为 12px

  const week0Cache = new Map<number, { model: string; marks: string }>();
  week0Cache.set(seed, {
    model: layer('model').innerHTML,
    marks: layer('marks').innerHTML,
  });

  function ensureEngine(): Engine {
    if (!terrain) terrain = deps.makeTerrain(seed);
    if (!truthL) truthL = deps.truthLayers(terrain);
    if (!engine) engine = deps.createEngine(terrain, seed);
    return engine;
  }

  const m0: Metrics = root.dataset.m0
    ? (JSON.parse(root.dataset.m0) as Metrics)
    : ensureEngine().weeks[0].metrics;

  const share = () => Number(slider.value) / 100;
  const setDisabled = (b: HTMLButtonElement, off: boolean) => b.setAttribute('aria-disabled', String(off));
  const isOff = (b: HTMLButtonElement) => b.getAttribute('aria-disabled') === 'true';
  const currentWeekIndex = () => (engine ? engine.weeks[engine.weeks.length - 1].week : 0);
  const currentMetrics = (): Metrics => (engine ? engine.weeks[engine.weeks.length - 1].metrics : m0);

  function drawMap() {
    if (!engine || !terrain || !truthL) return;
    const w = engine.weeks[engine.weeks.length - 1];
    if (
      renderedSeed === seed &&
      (renderedWeekRef === w || (renderedWeekRef === null && w.week === 0 && renderedWeek === 0))
    ) {
      renderedWeekRef = w;
      return;
    }

    if (renderedSeed !== seed) {
      layer('truth').innerHTML = deps.truthSvg(truthL);
      renderedSeed = seed;
    }

    if (w.week === 0) {
      let cached = week0Cache.get(seed);
      if (!cached) {
        cached = {
          model: deps.modelSvg(deps.modelLayers(terrain, w.model, truthL.field), 'daap-hatch'),
          marks: deps.marksSvg(deps.marks(w.recorded, terrain.tau)),
        };
        week0Cache.set(seed, cached);
      }
      layer('model').innerHTML = cached.model;
      layer('marks').innerHTML = cached.marks;
    } else {
      layer('model').innerHTML = deps.modelSvg(deps.modelLayers(terrain, w.model, truthL.field), 'daap-hatch');
      layer('marks').innerHTML = deps.marksSvg(deps.marks(w.recorded, terrain.tau));
    }
    layer('new').innerHTML = w.picks.length ? deps.ringsSvg(w.picks) : '';

    q('[data-week]').textContent = String(w.week);
    const by = (kind: string) => w.picks.filter((p) => p.why === kind).length;
    q('[data-counts]').textContent =
      w.week === 0
        ? '历史项目留下的数据：从一个命中出发的局部爬升'
        : `累计 ${w.tested.length} 个构建体。本周 ${w.picks.length} 个：${by('exploit')} 个投向预测最好处，${by('uncertain')} 个投向不确定处，${by('boundary')} 个投向功能边界`;
    q('[data-m-blind]').textContent = w.metrics.blind.toFixed(2);
    q('[data-m-phantom]').textContent = `${Math.round(w.metrics.phantom * 100)}%`;
    q('[data-m-best]').textContent = w.metrics.best.toFixed(2);

    renderedWeek = w.week;
    renderedWeekRef = w;
  }

  function drawChart() {
    const W = CHART_W;
    const H = 190;
    const m = { l: 36, r: 10, t: 10, b: 28 };
    const [lo, hi] = RANGE[metric];
    const sx = (wk: number) => m.l + (wk / 8) * (W - m.l - m.r);
    const sy = (v: number) => H - m.b - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (H - m.t - m.b);
    const ref = bands[shareKey(share())][metric];
    const rnd = bands['random'][metric];
    const weekMetrics: Metrics[] = engine ? engine.weeks.map((w) => w.metrics) : [m0];
    const frozen = weekMetrics[0][metric];
    const live = weekMetrics.map((wm, i) => [i, wm[metric]] as const);
    const upper = ref.map((r, i) => `${sx(i)},${sy(r[2])}`);
    const lower = ref.map((r, i) => `${sx(i)},${sy(r[0])}`).reverse();
    const ticks = metric === 'best' ? [0.4, 0.7, 1] : metric === 'blind' ? [0, 0.5, 1] : [0, 0.5, 1];
    const fmt = (v: number) => (metric === 'phantom' ? `${Math.round(v * 100)}%` : v.toFixed(1));
    const fs = `font-size:calc(11px * ${k})`;
    const step = k > 1.25 ? 2 : 1; // 窄屏只标偶数周
    chart.innerHTML =
      ticks.map((v) => `<line x1="${m.l}" x2="${W - m.r}" y1="${sy(v)}" y2="${sy(v)}" stroke="rgba(13,11,11,.14)"/><text x="${m.l - 6}" y="${sy(v) + 4}" text-anchor="end" style="${fs}" fill="#5e5a54">${fmt(v)}</text>`).join('') +
      Array.from({ length: 9 }, (_, i) => (i % step === 0 ? `<text x="${sx(i)}" y="${H - 8}" text-anchor="middle" style="${fs}" fill="#5e5a54">${i}</text>` : '')).join('') +
      `<text x="${W - m.r}" y="${H - 22}" text-anchor="end" style="${fs}" fill="#5e5a54">周</text>` +
      `<polygon points="${upper.concat(lower).join(' ')}" fill="#0d0b0b" opacity="0.14"/>` +
      `<polyline points="${rnd.map((r, i) => `${sx(i)},${sy(r[1])}`).join(' ')}" fill="none" stroke="#0d0b0b" stroke-width="1.4" stroke-dasharray="3 3"/>` +
      `<line x1="${sx(0)}" x2="${sx(8)}" y1="${sy(frozen)}" y2="${sy(frozen)}" stroke="#0d0b0b" stroke-width="1.6" stroke-dasharray="1 3.5" stroke-linecap="round"/>` +
      `<polyline points="${live.map(([i, v]) => `${sx(i)},${sy(v)}`).join(' ')}" fill="none" stroke="#0d0b0b" stroke-width="2.2" stroke-linejoin="round"/>` +
      live.map(([i, v], idx) => `<circle cx="${sx(i)}" cy="${sy(v)}" r="${idx === live.length - 1 ? 5 : 2.6}" fill="${idx === live.length - 1 ? '#e7141b' : '#0d0b0b'}"/>`).join('');
    const week = currentWeekIndex();
    const curVal = fmtMetric(metric, currentMetrics()[metric]);
    const medVal = fmtMetric(metric, ref[Math.min(week, 8)][1]);
    setSvgLabel(
      chart,
      `各周${METRIC_LABEL[metric]}变化折线图（探索比例 ${slider.value}%）：第 ${week} 周当前地形 ${curVal}，200 组地形中位数 ${medVal}`,
    );
  }

  function drawReference() {
    const week = currentWeekIndex();
    const ref = bands[shareKey(share())];
    const med = (m: Metric) => ref[m][Math.min(week, 8)][1];
    q('[data-med-blind]').textContent = `200 组中位数 ${med('blind').toFixed(2)}`;
    q('[data-med-phantom]').textContent = `200 组中位数 ${Math.round(med('phantom') * 100)}%`;
    q('[data-med-best]').textContent = `200 组中位数 ${med('best').toFixed(2)}`;
    drawChart();
  }

  function drawControls(shouldAnnounce: boolean) {
    const week = currentWeekIndex();
    const metrics = currentMetrics();
    const text = `第 ${week} 周：盲区排序 ${metrics.blind.toFixed(2)}，假高地占比 ${Math.round(metrics.phantom * 100)}%，已测最高值 ${metrics.best.toFixed(2)}`;
    setSvgLabel(map, text);
    if (shouldAnnounce) announce(root, text, { signal });
    setDisabled(btnNext, week >= 8);
    setDisabled(btnRun, week >= 8 && !timer);
  }

  function draw(shouldAnnounce = true) {
    drawMap();
    drawReference();
    drawControls(shouldAnnounce);
  }

  const measure = () => {
    const w = chart.getBoundingClientRect().width;
    const next = w > 0 ? Math.max(1, CHART_W / w) : 1;
    if (Math.abs(next - k) > 0.05) {
      k = next;
      drawChart();
    }
  };
  const disconnectResize = deps.observeResize?.(chart, measure) ?? null;
  if (disconnectResize) signal.addEventListener('abort', disconnectResize);

  const stepOnce = (render = true) => {
    const eng = ensureEngine();
    if (eng.weeks.length > 8) return false;
    eng.step(share());
    if (render) draw(false);
    return true;
  };

  const stop = (shouldAnnounce = false) => {
    deps.clearTimeout(timer);
    timer = 0;
    btnRun.textContent = '连跑到第 8 周';
    setDisabled(btnRun, currentWeekIndex() >= 8);
    if (shouldAnnounce) drawControls(true);
  };

  btnNext.addEventListener('click', () => {
    if (isOff(btnNext)) return;
    stop();
    ensureEngine();
    stepOnce(false);
    draw(true);
  }, { signal });

  btnRun.addEventListener('click', () => {
    if (timer) return stop(true);
    if (isOff(btnRun)) return;
    ensureEngine();
    if (deps.reducedMotion()) {
      while (stepOnce(false)) {}
      draw(true);
      return;
    }
    btnRun.textContent = '暂停';
    const tick = () => {
      if (stepOnce()) timer = deps.setTimeout(tick, 520);
      else stop(true);
    };
    tick();
  }, { signal });

  btnReset.addEventListener('click', () => {
    stop();
    if (engine && engine.weeks.length > 1) {
      ensureEngine();
      engine = deps.createEngine(terrain!, seed);
    }
    draw(true);
  }, { signal });

  btnMap.addEventListener('click', () => {
    stop();
    let next = seed;
    while (next === seed) next = POOL[Math.floor(deps.random() * POOL.length)];
    seed = next;
    terrain = null;
    truthL = null;
    engine = null;
    ensureEngine();
    draw(true);
  }, { signal });

  const sliderSummary = () => {
    const week = currentWeekIndex();
    const ref = bands[shareKey(share())];
    const med = (m: Metric) => ref[m][Math.min(week, 8)][1];
    return `探索比例 ${slider.value}%：第 ${week} 周 200 组中位数盲区排序 ${med('blind').toFixed(2)}，假高地占比 ${Math.round(med('phantom') * 100)}%，已测最高值 ${med('best').toFixed(2)}`;
  };

  slider.addEventListener('input', () => {
    out.textContent = `${slider.value}%`;
    drawReference();
    announce(root, sliderSummary(), { debounce: 250, signal });
  }, { signal });

  slider.addEventListener('change', () => {
    out.textContent = `${slider.value}%`;
    drawReference();
    announce(root, sliderSummary(), { signal });
  }, { signal });

  metricBtns.forEach((b) => b.addEventListener('click', () => {
    metric = b.dataset.metric as Metric;
    metricBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    drawChart();
    const week = currentWeekIndex();
    const metrics = currentMetrics();
    const ref = bands[shareKey(share())][metric];
    announce(
      root,
      `折线图指标已切换为${METRIC_LABEL[metric]}：第 ${week} 周当前地形 ${fmtMetric(metric, metrics[metric])}，200 组中位数 ${fmtMetric(metric, ref[Math.min(week, 8)][1])}`,
      { signal },
    );
  }, { signal }));

  deps.onceVisible(root, () => {
    measure();
    drawReference();
    drawControls(false);
  }, signal);

  return () => {
    deps.clearTimeout(timer);
  };
}
