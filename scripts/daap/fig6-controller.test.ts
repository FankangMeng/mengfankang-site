/**
 * Figure 6 控制器回归测试：
 * 验证懒初始化、UI 更新与 GP 等值线解耦、单步无重复重绘、stop(true) 与重置零冗余 modelLayers 调用，
 * 以及与直接模拟输出字节级等价。
 * 运行：npm run test:daap
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mountFig6, type Fig6Deps } from '../../src/lib/daap/fig6-controller.ts';
import { createEngine, makeTerrain } from '../../src/lib/daap/sim.ts';
import { marks, modelLayers, SEED, truthLayers } from '../../src/lib/daap/scenes.ts';
import { marksSvg, modelSvg, ringsSvg, truthSvg } from '../../src/lib/daap/draw.ts';

class MockEl {
  tag: string;
  attrs = new Map<string, string>();
  dataset: Record<string, string> = {};
  textContent = '';
  innerHTML = '';
  value = '';
  private listeners = new Map<string, Set<() => void>>();
  private children = new Map<string, MockEl>();
  private multiChildren = new Map<string, MockEl[]>();
  rectWidth = 360;

  constructor(tag: string) {
    this.tag = tag;
  }

  setAttribute(name: string, value: string) {
    this.attrs.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attrs.has(name) ? this.attrs.get(name)! : null;
  }

  getBoundingClientRect() {
    return { width: this.rectWidth };
  }

  addEventListener(type: string, fn: () => void, opts?: { signal?: AbortSignal }) {
    if (opts?.signal?.aborted) return;
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
    opts?.signal?.addEventListener('abort', () => set!.delete(fn));
  }

  dispatch(type: string) {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const fn of Array.from(set)) fn();
  }

  register(selector: string, el: MockEl) {
    this.children.set(selector, el);
  }

  registerAll(selector: string, els: MockEl[]) {
    this.multiChildren.set(selector, els);
  }

  querySelector<T = MockEl>(selector: string): T | null {
    return (this.children.get(selector) ?? null) as T | null;
  }

  querySelectorAll<T = MockEl>(selector: string): T[] {
    return (this.multiChildren.get(selector) ?? []) as T[];
  }
}

function buildSsrFixture(seed = SEED) {
  const t = makeTerrain(seed);
  const T = truthLayers(t);
  const eng = createEngine(t, seed);
  const w0 = eng.weeks[0];
  const initialModel = modelSvg(modelLayers(t, w0.model, T.field), 'daap-hatch');
  const initialMarks = marksSvg(marks(w0.recorded, t.tau));

  const root = new MockEl('div');
  root.dataset.seed = String(seed);
  root.dataset.m0 = JSON.stringify(w0.metrics);

  const map = new MockEl('svg');
  const layerTruth = new MockEl('g');
  layerTruth.innerHTML = '<use href="#daap-truth"></use>';
  const layerModel = new MockEl('g');
  layerModel.innerHTML = initialModel;
  const layerMarks = new MockEl('g');
  layerMarks.innerHTML = initialMarks;
  const layerNew = new MockEl('g');
  map.register('[data-layer="truth"]', layerTruth);
  map.register('[data-layer="model"]', layerModel);
  map.register('[data-layer="marks"]', layerMarks);
  map.register('[data-layer="new"]', layerNew);

  const chart = new MockEl('svg');
  const slider = new MockEl('input');
  slider.value = '40';
  const out = new MockEl('output');
  out.textContent = '40%';
  const status = new MockEl('p');
  const btnNext = new MockEl('button');
  const btnRun = new MockEl('button');
  btnRun.textContent = '连跑到第 8 周';
  const btnReset = new MockEl('button');
  const btnMap = new MockEl('button');

  const weekEl = new MockEl('b');
  weekEl.textContent = '0';
  const countsEl = new MockEl('span');
  countsEl.textContent = '历史项目留下的数据：从一个命中出发的局部爬升';
  const mBlind = new MockEl('dd');
  mBlind.textContent = w0.metrics.blind.toFixed(2);
  const mPhantom = new MockEl('dd');
  mPhantom.textContent = `${Math.round(w0.metrics.phantom * 100)}%`;
  const mBest = new MockEl('dd');
  mBest.textContent = w0.metrics.best.toFixed(2);
  const medBlind = new MockEl('small');
  const medPhantom = new MockEl('small');
  const medBest = new MockEl('small');

  const metricBtns = (['blind', 'phantom', 'best'] as const).map((m, i) => {
    const b = new MockEl('button');
    b.dataset.metric = m;
    b.setAttribute('aria-pressed', String(i === 0));
    return b;
  });

  root.register('[data-map]', map);
  root.register('[data-chart]', chart);
  root.register('[data-share]', slider);
  root.register('[data-out]', out);
  root.register('[data-daap-status]', status);
  root.register('[data-next]', btnNext);
  root.register('[data-run]', btnRun);
  root.register('[data-reset]', btnReset);
  root.register('[data-newmap]', btnMap);
  root.register('[data-week]', weekEl);
  root.register('[data-counts]', countsEl);
  root.register('[data-m-blind]', mBlind);
  root.register('[data-m-phantom]', mPhantom);
  root.register('[data-m-best]', mBest);
  root.register('[data-med-blind]', medBlind);
  root.register('[data-med-phantom]', medPhantom);
  root.register('[data-med-best]', medBest);
  root.registerAll('[data-metric]', metricBtns);

  return {
    seed,
    w0,
    initialModel,
    initialMarks,
    root,
    els: {
      map,
      layerTruth,
      layerModel,
      layerMarks,
      layerNew,
      chart,
      slider,
      out,
      status,
      btnNext,
      btnRun,
      btnReset,
      btnMap,
      weekEl,
      countsEl,
      mBlind,
      mPhantom,
      mBest,
      medBlind,
      medPhantom,
      medBest,
      metricBtns,
    },
  };
}

function createHarness(opts: { seed?: number; reduced?: boolean; randomValue?: number } = {}) {
  const fixture = buildSsrFixture(opts.seed ?? SEED);
  const calls = {
    makeTerrain: 0,
    truthLayers: 0,
    createEngine: 0,
    modelLayers: 0,
    truthSvg: 0,
    modelSvg: 0,
    marksSvg: 0,
    ringsSvg: 0,
  };

  let visibleCb: (() => void) | null = null;
  let resizeDisconnected = false;
  let nextTimerId = 1;
  const timers = new Map<number, () => void>();
  const ac = new AbortController();

  const deps: Partial<Fig6Deps> = {
    makeTerrain: (...args) => {
      calls.makeTerrain++;
      return makeTerrain(...args);
    },
    truthLayers: (...args) => {
      calls.truthLayers++;
      return truthLayers(...args);
    },
    createEngine: (...args) => {
      calls.createEngine++;
      return createEngine(...args);
    },
    modelLayers: (...args) => {
      calls.modelLayers++;
      return modelLayers(...args);
    },
    truthSvg: (...args) => {
      calls.truthSvg++;
      return truthSvg(...args);
    },
    modelSvg: (...args) => {
      calls.modelSvg++;
      return modelSvg(...args);
    },
    marksSvg: (...args) => {
      calls.marksSvg++;
      return marksSvg(...args);
    },
    ringsSvg: (...args) => {
      calls.ringsSvg++;
      return ringsSvg(...args);
    },
    reducedMotion: () => opts.reduced ?? false,
    onceVisible: (_el, cb) => {
      visibleCb = cb;
    },
    observeResize: () => () => {
      resizeDisconnected = true;
    },
    setTimeout: (cb) => {
      const id = nextTimerId++;
      timers.set(id, cb);
      return id;
    },
    clearTimeout: (id) => {
      timers.delete(id);
    },
    random: () => opts.randomValue ?? 0,
  };

  const cleanup = mountFig6(fixture.root as unknown as HTMLElement, ac.signal, deps);
  ac.signal.addEventListener('abort', cleanup);

  return {
    ...fixture,
    calls,
    ac,
    triggerVisible: () => {
      assert.ok(visibleCb, 'onceVisible callback should be registered');
      visibleCb!();
    },
    runNextTimer: () => {
      const first = timers.entries().next();
      if (first.done) return false;
      const [id, fn] = first.value;
      timers.delete(id);
      fn();
      return true;
    },
    pendingTimers: () => timers.size,
    isResizeDisconnected: () => resizeDisconnected,
  };
}

test('Figure 6: mount and onceVisible perform zero engine/contour work while rendering reference chart', () => {
  const h = createHarness();
  assert.deepEqual(h.calls, {
    makeTerrain: 0,
    truthLayers: 0,
    createEngine: 0,
    modelLayers: 0,
    truthSvg: 0,
    modelSvg: 0,
    marksSvg: 0,
    ringsSvg: 0,
  });

  h.triggerVisible();
  assert.equal(h.calls.makeTerrain, 0);
  assert.equal(h.calls.truthLayers, 0);
  assert.equal(h.calls.createEngine, 0);
  assert.equal(h.calls.modelLayers, 0);

  assert.match(h.els.medBlind.textContent, /^200 组中位数 /);
  assert.match(h.els.medPhantom.textContent, /^200 组中位数 \d+%$/);
  assert.match(h.els.medBest.textContent, /^200 组中位数 /);
  assert.ok(h.els.chart.innerHTML.includes('<polygon points="'));
  assert.match(h.els.chart.getAttribute('aria-label') ?? '', /^各周盲区排序变化折线图（探索比例 40%）：第 0 周当前地形 /);
  assert.equal(h.els.btnNext.getAttribute('aria-disabled'), 'false');
  assert.equal(h.els.btnRun.getAttribute('aria-disabled'), 'false');
  assert.equal(h.els.status.textContent, '');
  assert.equal(
    h.els.map.getAttribute('aria-label'),
    `第 0 周：盲区排序 ${h.w0.metrics.blind.toFixed(2)}，假高地占比 ${Math.round(h.w0.metrics.phantom * 100)}%，已测最高值 ${h.w0.metrics.best.toFixed(2)}`,
  );
  assert.equal(h.els.layerModel.innerHTML, h.initialModel);
  assert.equal(h.els.layerMarks.innerHTML, h.initialMarks);
});

test('Figure 6: slider drags at week 0 and week 8 invoke zero modelLayers calls while updating reference UI', () => {
  const h = createHarness();
  h.triggerVisible();

  const shares = ['0', '20', '60', '80', '100'];
  const chartAt40 = h.els.chart.innerHTML;
  for (const s of shares) {
    h.els.slider.value = s;
    h.els.slider.dispatch('input');
    assert.equal(h.els.out.textContent, `${s}%`);
  }
  assert.equal(h.calls.makeTerrain, 0);
  assert.equal(h.calls.createEngine, 0);
  assert.equal(h.calls.modelLayers, 0);
  assert.notEqual(h.els.chart.innerHTML, chartAt40);

  // Advance to week 8
  h.els.slider.value = '40';
  h.els.slider.dispatch('input');
  for (let i = 0; i < 8; i++) h.els.btnNext.dispatch('click');
  assert.equal(h.calls.modelLayers, 8);
  const modelSvgAtWeek8 = h.els.layerModel.innerHTML;

  // Drag slider across 5 steps at week 8
  for (const s of shares) {
    h.els.slider.value = s;
    h.els.slider.dispatch('input');
    assert.equal(h.els.out.textContent, `${s}%`);
  }
  assert.equal(h.calls.modelLayers, 8, 'slider drags at week 8 must not call modelLayers');
  assert.equal(h.els.layerModel.innerHTML, modelSvgAtWeek8);
  assert.match(h.els.medBlind.textContent, /^200 组中位数 /);

  // Slider change and metric switch announce immediately with zero modelLayers calls
  h.els.slider.dispatch('change');
  assert.match(h.els.status.textContent, /^探索比例 100%：第 8 周 200 组中位数/);
  h.els.metricBtns[1].dispatch('click');
  assert.match(h.els.chart.getAttribute('aria-label') ?? '', /^各周假高地占比变化折线图（探索比例 100%）：第 8 周当前地形 /);
  assert.match(h.els.status.textContent, /^折线图指标已切换为假高地占比：第 8 周当前地形 /);
  assert.equal(h.calls.modelLayers, 8);
  h.ac.abort();
});

test('Figure 6: btnNext calls modelLayers once per week (8 total) with exact output equivalence', () => {
  const h = createHarness();
  h.triggerVisible();

  const refTerrain = makeTerrain(SEED);
  const refTruth = truthLayers(refTerrain);
  const refEngine = createEngine(refTerrain, SEED);

  for (let week = 1; week <= 8; week++) {
    h.els.btnNext.dispatch('click');
    refEngine.step(0.4);
    const w = refEngine.weeks[week];

    assert.equal(h.calls.makeTerrain, 1);
    assert.equal(h.calls.truthLayers, 1);
    assert.equal(h.calls.createEngine, 1);
    assert.equal(h.calls.modelLayers, week);
    assert.equal(h.els.weekEl.textContent, String(week));
    assert.equal(h.els.mBlind.textContent, w.metrics.blind.toFixed(2));
    assert.equal(h.els.mPhantom.textContent, `${Math.round(w.metrics.phantom * 100)}%`);
    assert.equal(h.els.mBest.textContent, w.metrics.best.toFixed(2));
    assert.equal(h.els.layerModel.innerHTML, modelSvg(modelLayers(refTerrain, w.model, refTruth.field), 'daap-hatch'));
    assert.equal(h.els.layerMarks.innerHTML, marksSvg(marks(w.recorded, refTerrain.tau)));
    assert.equal(h.els.layerNew.innerHTML, ringsSvg(w.picks));
    assert.equal(
      h.els.status.textContent,
      `第 ${week} 周：盲区排序 ${w.metrics.blind.toFixed(2)}，假高地占比 ${Math.round(w.metrics.phantom * 100)}%，已测最高值 ${w.metrics.best.toFixed(2)}`,
    );
  }

  assert.equal(h.els.btnNext.getAttribute('aria-disabled'), 'true');
  assert.equal(h.els.btnRun.getAttribute('aria-disabled'), 'true');
  // Clicking disabled btnNext is a no-op
  h.els.btnNext.dispatch('click');
  assert.equal(h.calls.modelLayers, 8);
});

test('Figure 6: btnRun pause and completion at week 8 invoke zero extra modelLayers calls', () => {
  const h = createHarness();
  h.triggerVisible();

  // Start auto-run -> executes week 1 immediately and schedules week 2
  h.els.btnRun.dispatch('click');
  assert.equal(h.els.btnRun.textContent, '暂停');
  assert.equal(h.calls.modelLayers, 1);
  assert.equal(h.pendingTimers(), 1);

  // Advance to week 2 and pause
  assert.equal(h.runNextTimer(), true);
  assert.equal(h.calls.modelLayers, 2);
  h.els.btnRun.dispatch('click'); // stop(true)
  assert.equal(h.els.btnRun.textContent, '连跑到第 8 周');
  assert.equal(h.pendingTimers(), 0);
  assert.equal(h.calls.modelLayers, 2, 'pausing btnRun must not recompute contours');
  assert.match(h.els.status.textContent, /^第 2 周：/);

  // Resume and run until completion at week 8
  h.els.btnRun.dispatch('click');
  while (h.runNextTimer()) {}
  assert.equal(h.els.weekEl.textContent, '8');
  assert.equal(h.calls.modelLayers, 8, 'completing at week 8 must not recompute contours');
  assert.equal(h.els.btnRun.textContent, '连跑到第 8 周');
  assert.equal(h.els.btnNext.getAttribute('aria-disabled'), 'true');
  assert.equal(h.els.btnRun.getAttribute('aria-disabled'), 'true');
  assert.match(h.els.status.textContent, /^第 8 周：/);
});

test('Figure 6: btnRun under reducedMotion jumps to week 8 with a single modelLayers call', () => {
  const h = createHarness({ reduced: true });
  h.triggerVisible();

  h.els.btnRun.dispatch('click');
  assert.equal(h.els.weekEl.textContent, '8');
  assert.equal(h.calls.modelLayers, 1);
  assert.equal(h.els.btnNext.getAttribute('aria-disabled'), 'true');
  assert.equal(h.els.btnRun.getAttribute('aria-disabled'), 'true');
  assert.match(h.els.status.textContent, /^第 8 周：/);
});

test('Figure 6: btnReset restores cached week-0 SVG with zero modelLayers calls', () => {
  const h = createHarness();
  h.triggerVisible();

  // Reset while still at week 0 before any simulation action
  h.els.btnReset.dispatch('click');
  assert.equal(h.calls.makeTerrain, 0);
  assert.equal(h.calls.createEngine, 0);
  assert.equal(h.calls.modelLayers, 0);
  assert.match(h.els.status.textContent, /^第 0 周：/);

  // Step 2 weeks, then reset
  h.els.btnNext.dispatch('click');
  h.els.btnNext.dispatch('click');
  assert.equal(h.calls.modelLayers, 2);
  assert.notEqual(h.els.layerModel.innerHTML, h.initialModel);
  assert.notEqual(h.els.layerNew.innerHTML, '');

  h.els.btnReset.dispatch('click');
  assert.equal(h.calls.modelLayers, 2, 'btnReset must restore cached week-0 SVG without calling modelLayers');
  assert.equal(h.els.weekEl.textContent, '0');
  assert.equal(h.els.layerModel.innerHTML, h.initialModel);
  assert.equal(h.els.layerMarks.innerHTML, h.initialMarks);
  assert.equal(h.els.layerNew.innerHTML, '');
  assert.equal(h.els.countsEl.textContent, '历史项目留下的数据：从一个命中出发的局部爬升');
  assert.equal(h.els.mBlind.textContent, h.w0.metrics.blind.toFixed(2));
  assert.equal(h.els.btnNext.getAttribute('aria-disabled'), 'false');
  assert.equal(h.els.btnRun.getAttribute('aria-disabled'), 'false');
});

test('Figure 6: btnMap switches seed, updates truthSvg, and caches week-0 for subsequent reset', () => {
  // randomValue: 0 picks POOL[0] === 1000 (different from SEED === 1118)
  const h = createHarness({ randomValue: 0 });
  h.triggerVisible();

  h.els.btnMap.dispatch('click');
  assert.equal(h.calls.makeTerrain, 1);
  assert.equal(h.calls.truthLayers, 1);
  assert.equal(h.calls.createEngine, 1);
  assert.equal(h.calls.truthSvg, 1);
  assert.equal(h.calls.modelLayers, 1);
  assert.equal(h.els.weekEl.textContent, '0');

  const newSeed = 1000;
  const refT = makeTerrain(newSeed);
  const refTruth = truthLayers(refT);
  const refW0 = createEngine(refT, newSeed).weeks[0];
  assert.equal(h.els.layerTruth.innerHTML, truthSvg(refTruth));
  assert.equal(h.els.mBlind.textContent, refW0.metrics.blind.toFixed(2));

  const seed1000Week0Model = h.els.layerModel.innerHTML;
  h.els.btnNext.dispatch('click');
  assert.equal(h.calls.modelLayers, 2);

  h.els.btnReset.dispatch('click');
  assert.equal(h.calls.modelLayers, 2, 'reset on switched seed must hit week-0 cache');
  assert.equal(h.els.layerModel.innerHTML, seed1000Week0Model);
  assert.equal(h.els.weekEl.textContent, '0');
});

test('Figure 6: AbortSignal cleanup disconnects observer, clears timers, and removes listeners', () => {
  const h = createHarness();
  h.triggerVisible();

  h.els.btnRun.dispatch('click');
  assert.equal(h.pendingTimers(), 1);

  h.ac.abort();
  assert.equal(h.pendingTimers(), 0);
  assert.equal(h.isResizeDisconnected(), true);

  // Further events should be ignored
  const prevCalls = h.calls.modelLayers;
  h.els.btnNext.dispatch('click');
  assert.equal(h.calls.modelLayers, prevCalls);
});
