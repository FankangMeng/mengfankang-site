/*!
 * REGENESIS Motion Kit · 再创动态组件 v1.1
 * One script, eleven custom elements. No dependencies.
 *
 *   <script src="regenesis-motion.js"></script>
 *   <rg-lockup layout="bilingual" loop></rg-lockup>
 *
 * Shared attributes
 *   theme     ink (default, dark line for light grounds) | paper (light line for dark grounds)
 *             | on-red (paper line, ink dot) | on-blue (paper line, ink dot)
 *   line, dot custom colours, override the theme (any CSS colour)
 *   loop      replay forever: draw in, hold, draw out
 *   hold      seconds to hold the finished state when looping (default 2.2)
 *   speed     playback rate (default 1)
 *   autoplay  view (default: starts when scrolled into view) | none | hover
 * Methods: play(), pause(), restart(), seek(seconds). Event: rg-done (intro finished).
 * Under prefers-reduced-motion every element shows its finished state, still.
 */
(() => {
  if (window.customElements && customElements.get('rg-mark')) return;
  const NS = 'http://www.w3.org/2000/svg';
  const C = { ink: '#0d0b0b', paper: '#efefe9', red: '#e7141b', blue: '#2b5ce6' };
  const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const seg = (t, a, b) => cl((t - a) / (b - a));
  const lerp = (a, b, p) => a + (b - a) * p;
  const E = {
    io: p => p < .5 ? 4 * p * p * p : 1 - ((-2 * p + 2) ** 3) / 2,
    out: p => 1 - (1 - p) ** 3,
    q: p => p < .5 ? 2 * p * p : 1 - ((-2 * p + 2) ** 2) / 2,
    back: p => { const c1 = 1.70158, c3 = c1 + 1; return p <= 0 ? 0 : 1 + c3 * (p - 1) ** 3 + c1 * (p - 1) ** 2; }
  };
  const hs = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
  let uid = 0;
  const id = p => 'rg' + p + (uid++);
  function sv(tag, at, par) { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (par) par.appendChild(e); return e; }
  function P(d, stroke, w, par, ex) { return sv('path', Object.assign({ d, fill: 'none', stroke, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, ex || {}), par); }
  /* path length without layout: a detached measuring svg */
  const meter = (() => { let s; return d => { if (!s) { s = sv('svg', { width: 0, height: 0, style: 'position:absolute;width:0;height:0;overflow:hidden', 'aria-hidden': 'true' }); document.documentElement.appendChild(s); } const p = P(d, '#000', 1, s); const L = p.getTotalLength(); const pts = []; for (let i = 0; i <= 400; i++) { const q = p.getPointAtLength(L * i / 400); pts.push([q.x, q.y]); } p.remove(); return { L, pts }; }; })();
  const cache = {};
  const geo = d => cache[d] || (cache[d] = meter(d));
  function dr(p, d) { const L = geo(d || p.getAttribute('d')).L; p._L = L; p.style.strokeDasharray = L + ' ' + (L + 2); dset(p, 0); return p; }
  function dset(p, v) { p.style.strokeDashoffset = p._L * (1 - v); p.style.opacity = v <= .0005 ? 0 : 1; }
  function at(d, u) { const pts = geo(d).pts; u = cl(u) * 400; const i = Math.min(399, Math.floor(u)), f = u - i; return [lerp(pts[i][0], pts[i + 1][0], f), lerp(pts[i][1], pts[i + 1][1], f)]; }
  function near(d, x, y) { const pts = geo(d).pts; let b = 0, bd = 1e9; pts.forEach((q, i) => { const k = (q[0] - x) ** 2 + (q[1] - y) ** 2; if (k < bd) { bd = k; b = i; } }); return b / 400; }

  /* ---------- brand geometry (REGENESIS VI 2.0) ---------- */
  const MARK = 'M 20 70 H 210 A 54 54 0 0 1 210 178 H 150 A 54 54 0 0 0 150 286 H 165 C 230 286 272 336 272 400';
  const WM_S = ['M 0 100 V 0 H 38 A 23.5 23.5 0 0 1 38 47 H 0 M 30 47 L 62 100', 'M 159.5 0 H 103.5 V 100 H 161.5 M 103.5 47 H 151.5',
    'M 651.5 16 C 643.5 0.5 631.5 -1.5 623.5 -1.5 C 605.5 -1.5 595.5 10 595.5 25 C 595.5 42 611.5 47 623.5 50 C 637.5 53 653.5 58 653.5 75 C 653.5 90 641.5 101.5 623.5 101.5 C 613.5 101.5 599.5 97.5 593.5 84',
    'M 693.5 0 V 100',
    'M 791.5 16 C 783.5 0.5 771.5 -1.5 763.5 -1.5 C 745.5 -1.5 735.5 10 735.5 25 C 735.5 42 751.5 47 763.5 50 C 777.5 53 793.5 58 793.5 75 C 793.5 90 781.5 101.5 763.5 101.5 C 753.5 101.5 739.5 97.5 733.5 84'];
  const WM_H = ['M 285.8 18.6 A 50 47.75 0 1 0 247.5 97.0 H 437.5 V 3.0 L 497.5 97.0 V 3.0 H 553.5', 'M 265.5 55 H 297.5 V 97.0', 'M 397.5 3.0 H 341.5 V 97.0 M 341.5 47 H 389.5', 'M 497.5 47 H 545.5 M 497.5 97.0 H 555.5'];
  const ZC = ['M 6 4 H 94', 'M 16 100 V 30 H 84 V 92 Q 84 100 74 100', 'M 50 4 V 78', 'M 16 54 H 84', 'M 0 78 H 100', 'M 148 2 L 120 40', 'M 148 2 L 178 34', 'M 132 48 H 168 V 70', 'M 132 48 V 88 Q 132 98 142 98 H 172 V 88', 'M 192 16 V 70', 'M 212 2 V 92 Q 212 100 202 100'];
  const KV1 = 'M 60 110 H 190 V 50 H 330 V 170 H 460 V 90 H 540 C 600 90 620 180 680 180 S 760 40 820 40 S 900 180 960 180 S 1040 40 1100 40 S 1180 110 1230 110';
  const KV2 = 'M 540 130 H 560 C 620 130 640 40 680 40 S 760 180 820 180 S 900 40 960 40 S 1040 180 1100 180 S 1180 110 1230 110';
  const NODES = [[20, 70], [115, 70], [210, 70], [264, 124], [150, 178], [96, 232], [165, 286], [230, 306], [272, 400]];
  const PIX = [[-10,52],[16,52],[42,52],[68,52],[94,52],[120,52],[146,52],[172,52],[198,52],[224,52],[224,78],[250,78],[250,104],[250,130],[120,156],[146,156],[172,156],[198,156],[224,156],[250,156],[94,182],[120,182],[146,182],[172,182],[198,182],[224,182],[68,208],[94,208],[68,234],[94,234],[94,260],[120,260],[146,260],[172,260],[120,286],[146,286],[172,286],[198,286],[224,286],[224,312],[250,312],[250,338],[250,364],[276,364],[250,390],[276,390]];
  const THEMES = { ink: [C.ink, C.red], paper: [C.paper, C.red], 'on-red': [C.paper, C.ink], 'on-blue': [C.paper, C.ink] };

  function wordmark(par, col) {
    const g = sv('g', {}, par), mid = id('w');
    const m = sv('mask', { id: mid, maskUnits: 'userSpaceOnUse', x: -100, y: -100, width: 1000, height: 300 }, g);
    sv('rect', { x: -100, y: -100, width: 1000, height: 300, fill: '#fff' }, m);
    const inn = WM_H.map(d => P(d, '#000', 10, m));
    const sol = WM_S.map(d => P(d, col, 20, g));
    const hg = sv('g', { mask: 'url(#' + mid + ')' }, g);
    const out = WM_H.map(d => P(d, col, 26, hg));
    const items = [[sol[0]], [sol[1]], [out[0], inn[0]], [out[1], inn[1]], [out[2], inn[2]], [out[3], inn[3]], [sol[2]], [sol[3]], [sol[4]]];
    items.forEach(it => it.forEach(p => dr(p)));
    return { g, items };
  }
  function drawItems(items, t, t0, step, d) { items.forEach((it, i) => { const p = E.io(seg(t, t0 + i * step, t0 + i * step + d)); it.forEach(q => dset(q, p)); }); }

  /* ---------- base element ---------- */
  const RM = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  class RG extends HTMLElement {
    static get observedAttributes() { return ['theme', 'line', 'dot', 'variant', 'layout', 'pos', 'text', 'flow', 'order', 'cols', 'rows']; }
    constructor() { super(); this.T = 0; this.playing = false; this._last = null; this._raf = null; this._built = false; }
    get I() { return 1.5; }          /* intro length */
    get mode() { return 'draw'; }     /* draw | continuous */
    get live() { return false; }      /* keeps moving after the intro */
    get hold() { return +(this.getAttribute('hold') || 2.2); }
    get speed() { return +(this.getAttribute('speed') || 1); }
    get colors() { const t = THEMES[this.getAttribute('theme')] || THEMES.ink; return [this.getAttribute('line') || t[0], this.getAttribute('dot') || t[1]]; }
    connectedCallback() {
      if (!this.shadowRoot) {
        const r = this.attachShadow({ mode: 'open' });
        const st = document.createElement('style');
        st.textContent = ':host{display:inline-block;line-height:0;vertical-align:middle}:host([hidden]){display:none}svg{width:100%;height:auto;display:block;overflow:visible}' + (this.css || '');
        r.appendChild(st);
      }
      this.rebuild();
      const ap = this.getAttribute('autoplay') || 'view';
      if (RM()) { this.seek(this.I + .001); return; }
      if (ap === 'view' && 'IntersectionObserver' in window) {
        this._io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { if (!this._started) { this._started = true; this.play(); } else if (this._wasPlaying) this.play(); } else if (this.playing) { this._wasPlaying = true; this.pause(); } }), { threshold: .2 });
        this._io.observe(this);
      } else if (ap === 'hover') {
        this.seek(this.I + .001);
        this.addEventListener('mouseenter', () => this.restart());
      } else if (ap !== 'none') this.play();
      else this.seek(0);
    }
    disconnectedCallback() { this.pause(); if (this._io) this._io.disconnect(); }
    attributeChangedCallback(n, o, v) { if (!this._built || o === v) return; if (n === 'pos' && this.moveTo) { this.moveTo(v); return; } this.rebuild(); this.render(); }
    rebuild() {
      const r = this.shadowRoot; [...r.childNodes].forEach(n => { if (n.tagName !== 'STYLE') n.remove(); });
      this.build(r); this._built = true; this.render();
    }
    svg(r, vb, label) { const s = sv('svg', { viewBox: vb, role: 'img', 'aria-label': label || this.getAttribute('aria-label') || 'REGENESIS 再创' }, r); return s; }
    /* map wall time to the drawing's own time */
    local() {
      const I = this.I, T = this.T;
      if (!this.hasAttribute('loop') || this.mode === 'continuous') return Math.min(T, I);
      const O = Math.min(I * .6, 1.2), G = .45, Cy = I + this.hold + O + G, u = T % Cy;
      if (u < I) return u; if (u < I + this.hold) return I; if (u < I + this.hold + O) return I * (1 - E.q((u - I - this.hold) / O)); return 0;
    }
    render() { if (this._built) this.frame(this.local(), this.T); }
    seek(t) { this.T = Math.max(0, t); this.render(); return this; }
    play() { if (this.playing) return; this.playing = true; this._last = null; const step = now => { if (!this.playing) return; if (this._last != null) this.T += (now - this._last) / 1000 * this.speed; this._last = now; this.render(); if (!this.hasAttribute('loop') && !this.live && this.T >= this.I) { this.playing = false; this.dispatchEvent(new CustomEvent('rg-done')); return; } if (!this._doneSent && this.T >= this.I) { this._doneSent = true; this.dispatchEvent(new CustomEvent('rg-done')); } this._raf = requestAnimationFrame(step); }; this._raf = requestAnimationFrame(step); }
    pause() { this.playing = false; if (this._raf) cancelAnimationFrame(this._raf); }
    restart() { this.pause(); this._doneSent = false; this.T = 0; this.render(); this.play(); }
  }

  /* ---------- <rg-mark variant="base|helix|neural|peptide|pixel"> ---------- */
  class Mark extends RG {
    get I() { return 1.6; }
    get live() { return ['helix', 'peptide', 'neural'].includes(this.getAttribute('variant')); }
    build(r) {
      const [ln, dot] = this.colors, v = this.getAttribute('variant') || 'base';
      const s = this.svg(r, '-60 0 360 440', 'REGENESIS 标志' + (v !== 'base' ? ' · ' + v : ''));
      const mid = id('m'), m = sv('mask', { id: mid, maskUnits: 'userSpaceOnUse', x: -80, y: -20, width: 420, height: 480 }, s);
      this.rv = dr(P(MARK, '#fff', v === 'pixel' ? 70 : 64, m), MARK);
      const g = sv('g', { mask: 'url(#' + mid + ')' }, s); this.k = {};
      if (v === 'base') P(MARK, ln, 34, g);
      if (v === 'helix') {
        const tm = id('t'), tmk = sv('mask', { id: tm, maskUnits: 'userSpaceOnUse', x: -80, y: -20, width: 420, height: 480 }, s);
        sv('rect', { x: -80, y: -20, width: 420, height: 480, fill: '#fff' }, tmk); P(MARK, '#000', 28, tmk);
        P(MARK, ln, 40, sv('g', { mask: 'url(#' + tm + ')' }, g));
        this.k.r = P(MARK, ln, 28, g, { 'stroke-dasharray': '5 11', 'stroke-linecap': 'butt' });
      }
      if (v === 'neural') {
        const cm = id('c'), cmk = sv('mask', { id: cm, maskUnits: 'userSpaceOnUse', x: -80, y: -20, width: 420, height: 480 }, s);
        sv('rect', { x: -80, y: -20, width: 420, height: 480, fill: '#fff' }, cmk); NODES.slice(1).forEach(q => sv('circle', { cx: q[0], cy: q[1], r: 16, fill: '#000' }, cmk));
        const lg = sv('g', { mask: 'url(#' + cm + ')' }, g);
        P(MARK, ln, 7, lg); [[115, 70, 150, 178], [264, 124, 150, 178], [96, 232, 230, 306]].forEach(q => P(`M ${q[0]} ${q[1]} L ${q[2]} ${q[3]}`, ln, 4, lg));
        this.k.n = NODES.map((q, i) => sv('circle', i ? { cx: q[0], cy: q[1], r: 16, fill: 'none', stroke: ln, 'stroke-width': 7 } : { cx: q[0], cy: q[1], r: 17, fill: C.blue }, g));
        this.k.pk = sv('circle', { cx: 20, cy: 70, r: 7, fill: C.blue }, g);
      }
      if (v === 'peptide') { this.k.b = P(MARK, ln, 30, g, { 'stroke-dasharray': '0 40' }); this.k.rb = P(MARK, dot, 30, g, { 'stroke-dasharray': '0 200' }); }
      if (v === 'pixel') { PIX.forEach(q => sv('rect', { x: q[0], y: q[1], width: 22, height: 22, fill: ln }, g)); }
      this.v = v;
      this.dot = v === 'pixel' ? sv('rect', { x: -27, y: 23, width: 26, height: 26, fill: dot }, s) : sv('circle', { cx: -14, cy: 36, r: 17, fill: dot }, s);
    }
    frame(t, T) {
      const p = E.back(seg(t, 0, .35));
      if (this.v === 'pixel') { this.dot.setAttribute('transform', `translate(${-14 * (1 - p)} ${36 * (1 - p)}) scale(${p})`); this.dot.style.transformOrigin = '0 0'; }
      else this.dot.setAttribute('r', 17 * p);
      dset(this.rv, E.io(seg(t, .25, 1.45)));
      const k = this.k;
      if (k.r) k.r.style.strokeDashoffset = -T * 50;
      if (k.b) { k.b.style.strokeDashoffset = -T * 45; k.rb.style.strokeDashoffset = -120 - T * 45; }
      if (k.n) { k.n.forEach((c, i) => { const q = E.back(seg(t, .3 + i * .11, .55 + i * .11)); c.setAttribute('r', (i ? 16 : 17) * q); }); const u = (T * .55) % 1, a = at(MARK, u); k.pk.setAttribute('cx', a[0]); k.pk.setAttribute('cy', a[1]); k.pk.style.opacity = t >= 1.4 ? 1 : 0; }
    }
  }

  /* ---------- <rg-wordmark flow> ---------- */
  class Wordmark extends RG {
    get I() { return 1.9; }
    get live() { return this.hasAttribute('flow'); }
    build(r) {
      const [ln, dot] = this.colors;
      const s = this.svg(r, '-20 -20 853.5 140', 'REGENESIS');
      this.w = wordmark(s, ln);
      this.f = this.hasAttribute('flow') ? dr(P(WM_H[0], dot, 5, s)) : null;
    }
    frame(t, T) {
      drawItems(this.w.items, t, 0, .13, .75);
      if (this.f) {
        /* the red flow follows the letters: it waits for them, restarts each loop, and leaves as they retract */
        let tc = T; if (this.hasAttribute('loop')) { const I = this.I, O = Math.min(I * .6, 1.2); tc = T % (I + this.hold + O + .45); }
        const u = ((tc - 1.4) * .35) % 1.4, gate = seg(t, 1.4, this.I);
        dset(this.f, tc < 1.4 ? 0 : cl(u)); this.f.style.opacity = tc < 1.4 ? 0 : gate * (1 - seg(u, 1, 1.4));
      }
    }
  }

  /* ---------- <rg-lockup layout="main|bilingual"> ---------- */
  class Lockup extends RG {
    get I() { return this.getAttribute('layout') === 'bilingual' ? 3.0 : 2.6; }
    build(r) {
      const [ln, dot] = this.colors, bi = this.getAttribute('layout') === 'bilingual';
      const s = this.svg(r, bi ? '-40 -40 1366.7 215' : '-40 -40 1053.5 215', bi ? '再创 REGENESIS' : 'REGENESIS');
      const mg = sv('g', { transform: 'translate(0 -32.41) scale(0.46296)' }, s);
      this.mp = dr(P(MARK, ln, 43.2, mg)); this.md = sv('circle', { cx: -23.2, cy: 26.8, r: 21.6, fill: dot }, mg);
      this.bi = bi;
      if (bi) {
        const zg = sv('g', { transform: 'translate(180 -5) scale(1.1)' }, s); this.zs = ZC.map(d => dr(P(d, ln, 12.727, zg)));
        this.sep = sv('line', { x1: 453.2, y1: -10, x2: 453.2, y2: 110, stroke: ln, 'stroke-width': 3 }, s);
      }
      this.w = wordmark(sv('g', { transform: `translate(${bi ? 503.2 : 190} 0)` }, s), ln);
    }
    frame(t) {
      this.md.setAttribute('r', 21.6 * E.back(seg(t, 0, .3)));
      dset(this.mp, E.io(seg(t, .2, .95)));
      let w0 = .75;
      if (this.bi) { this.zs.forEach((p, i) => dset(p, E.io(seg(t, .6 + i * .08, .92 + i * .08)))); const sp = Math.max(E.out(seg(t, 1.3, 1.6)), 1e-4); this.sep.setAttribute('transform', `translate(0 ${50 * (1 - sp)}) scale(1 ${sp})`); w0 = 1.4; }
      drawItems(this.w.items, t, w0, .1, .55);
    }
  }

  /* ---------- <rg-zh order guides> 再创 single-line glyph ---------- */
  class Zh extends RG {
    get I() { return 2.4; }
    build(r) {
      const [ln, dot] = this.colors;
      const s = this.svg(r, '-14 -14 262 138', '再创');
      const g = sv('g', { transform: 'scale(1.1)' }, s);
      if (this.hasAttribute('guides')) this.gd = [-4.5, 95.5].map(y => dr(P(`M -12 ${y} H 222`, C.blue, .35, g)));
      this.st = ZC.map(d => dr(P(d, ln, 12.727, g)));
      if (this.hasAttribute('order')) this.mk = ZC.map((d, i) => { const q = at(d, 0), h = sv('g', {}, g); h._x = q[0]; h._y = q[1]; sv('circle', { r: 3.4, fill: dot }, h); const tx = sv('text', { y: 1.35, 'text-anchor': 'middle', 'font-family': 'IBM Plex Mono, monospace', 'font-size': 3.6, 'font-weight': 500, fill: C.paper }, h); tx.textContent = i + 1; return h; });
    }
    frame(t) {
      if (this.gd) this.gd.forEach((g, i) => dset(g, E.io(seg(t, i * .1, .5 + i * .1))));
      this.st.forEach((p, i) => { const s0 = .2 + i * .17; dset(p, E.io(seg(t, s0, s0 + .32))); if (this.mk) { const h = this.mk[i], k = E.back(seg(t, s0, s0 + .2)); h.setAttribute('transform', `translate(${h._x} ${h._y}) scale(${k})`); } });
    }
  }

  /* ---------- <rg-tagline> circuit → helix ---------- */
  class Tagline extends RG {
    get I() { return 3.0; }
    build(r) {
      const [ln] = this.colors;
      const s = this.svg(r, '0 0 1300 220', '机器，正在生物化；而生物，正在工程化');
      const hm = id('h'), hk = sv('mask', { id: hm, maskUnits: 'userSpaceOnUse', x: -20, y: -20, width: 1340, height: 260 }, s);
      sv('rect', { x: -20, y: -20, width: 1340, height: 260, fill: '#fff' }, hk);
      const lg = sv('g', { mask: 'url(#' + hm + ')' }, s);
      this.p1 = dr(P(KV1, ln, 9, lg)); this.p2 = dr(P(KV2, ln, 9, lg)); this.p3 = dr(P('M 260 50 V 20 H 300', ln, 9, lg)); this.p4 = dr(P('M 400 170 V 200', ln, 9, lg));
      this.x2 = geo(KV2).pts.map(q => q[0]);
      this.rg = [[672, 56, 164], [692, 58, 162], [812, 56, 164], [832, 56, 164], [952, 56, 164], [972, 56, 164], [1092, 56, 164], [1112, 58, 162]].map(q => { const e = sv('line', { x1: q[0], y1: q[1], x2: q[0], y2: q[2], stroke: ln, 'stroke-width': 5, 'stroke-linecap': 'round' }, s); e._x = q[0]; e._m = (q[1] + q[2]) / 2; return e; });
      this.nd = [[190, 50, 9], [330, 170, 9], [460, 90, 9], [300, 20, 7], [400, 200, 7]].map(q => { const e = sv('circle', { cx: q[0], cy: q[1], r: q[2], fill: 'none', stroke: ln, 'stroke-width': 5 }, s); const i = sv('circle', { cx: q[0], cy: q[1], r: 0, fill: '#000' }, hk); e._x = q[0]; e._r = q[2]; e._i = i; return e; });
      this.bd = sv('circle', { cx: 36, cy: 110, r: 16, fill: C.blue }, s); this.rd = sv('circle', { cx: 1262, cy: 110, r: 16, fill: C.red }, s);
    }
    frame(t) {
      const f = E.q(seg(t, .25, 2.7)); dset(this.p1, f);
      const X = at(KV1, f)[0];
      let i = 0; const a = this.x2; if (X >= 540) { while (i < 400 && a[i + 1] <= X + .01) i++; }
      dset(this.p2, X >= 540 ? i / 400 : 0);
      dset(this.p3, E.io(seg(X, 260, 330))); dset(this.p4, E.io(seg(X, 400, 440)));
      this.rg.forEach(r => { const p = Math.max(E.out(seg(X, r._x - 20, r._x + 30)), 1e-4); r.setAttribute('transform', `translate(0 ${r._m * (1 - p)}) scale(1 ${p})`); });
      this.nd.forEach(c => { const p = E.back(seg(X, c._x, c._x + 40)); c.setAttribute('r', c._r * p); c._i.setAttribute('r', Math.max(0, (c._r - 2.5) * p)); });
      this.bd.setAttribute('r', 16 * E.back(seg(t, 0, .3))); this.rd.setAttribute('r', 16 * E.back(seg(t, 2.65, 2.95)));
    }
  }

  /* ---------- <rg-pattern cols rows weave> background field ---------- */
  class Pattern extends RG {
    get css() { return ':host{display:block}svg{height:100%}'; }
    get I() { return 1.6; }
    get mode() { return 'continuous'; }
    get live() { return true; }
    build(r) {
      const [ln, dot] = this.colors, cols = +(this.getAttribute('cols') || 16), rows = +(this.getAttribute('rows') || 9);
      const s = this.svg(r, `0 0 ${cols * 120} ${rows * 120}`, 'REGENESIS 图案'); s.setAttribute('preserveAspectRatio', 'xMidYMid slice');
      this.T_ = []; const ci = (cols - 1) / 2, cj = (rows - 1) / 2, weave = this.hasAttribute('weave');
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const g = sv('g', {}, s); P(MARK, ln, 34, g); const c = sv('circle', { cx: -14, cy: 36, r: 17, fill: dot }, g);
        this.T_.push({ g, c, i, j, cx: 60 + i * 120, cy: 60 + j * 120, d: Math.hypot(i - ci, j - cj), k: weave ? Math.floor(hs(i, j) * 4) : 0 });
      }
    }
    frame(t, T) {
      this.T_.forEach(o => {
        const sc = E.back(seg(T, o.d * .07, .4 + o.d * .07));
        o.g.setAttribute('transform', `translate(${o.cx} ${o.cy}) rotate(${o.k * 90}) scale(${.227 * sc}) translate(-129 -218)`);
        const w = Math.max(0, (T - .9) * .38 - (o.i + o.j) * .03), u = .5 - .5 * Math.cos(2 * Math.PI * w);
        const q = u < .0005 ? [-14, 36] : (u < .06 ? (() => { const a = at(MARK, 0), k = u / .06; return [lerp(-14, a[0], k), lerp(36, a[1], k)]; })() : at(MARK, u));
        o.c.setAttribute('cx', q[0]); o.c.setAttribute('cy', q[1]);
      });
    }
  }

  /* ---------- <rg-loader> a pulse running down the chain ---------- */
  class Loader extends RG {
    get I() { return .4; }
    get mode() { return 'continuous'; }
    get live() { return true; }
    build(r) {
      const [ln, dot] = this.colors;
      const s = this.svg(r, '-60 0 360 440', '加载中'); s.setAttribute('role', 'progressbar'); s.setAttribute('aria-label', this.getAttribute('aria-label') || '加载中');
      P(MARK, ln, 34, s, { opacity: .18 });
      this.seg = P(MARK, ln, 34, s); this.L = geo(MARK).L;
      this.dot = sv('circle', { cx: -14, cy: 36, r: 17, fill: dot }, s);
    }
    frame(t, T) {
      const L = this.L, cyc = 1.6, u = (T % cyc) / cyc, head = E.io(u), tail = E.io(cl((u - .18) / .82));
      const a = tail * L, b = Math.max(head * L - a, .001);
      this.seg.style.strokeDasharray = `${b} ${L * 2}`; this.seg.style.strokeDashoffset = -a;
      const q = at(MARK, head); const k = seg(u, 0, .08);
      this.dot.setAttribute('cx', lerp(-14, q[0], k)); this.dot.setAttribute('cy', lerp(36, q[1], k)); this.dot.setAttribute('r', 17 + 7 * Math.sin(Math.PI * u));
    }
  }

  /* ---------- <rg-code pos="frontier|review|signal|open|0..1"> column code ---------- */
  const POS = { frontier: [-14, 36, 'red'], review: [264, 124, 'blue'], signal: [96, 232, 'red'], open: [272, 400, 'red'] };
  class Code extends RG {
    get I() { return 1.0; }
    get mode() { return 'continuous'; }
    build(r) {
      const [ln, dot] = this.colors; this._dot = dot;
      const s = this.svg(r, '-60 0 360 440', '栏目编码');
      this.p = dr(P(MARK, ln, 34, s));
      this.c = sv('circle', { cx: -14, cy: 36, r: 0, fill: dot, stroke: this.getAttribute('ground') || 'none', 'stroke-width': 10 }, s);
      this.u0 = 0; this.u1 = this.uOf(this.getAttribute('pos')); this.c0 = this.c1 = this.colOf(this.getAttribute('pos')); this.t0 = 0;
    }
    uOf(v) { const k = POS[v]; if (k) return k[0] < 0 ? 0 : near(MARK, k[0], k[1]); const n = parseFloat(v); return isNaN(n) ? 0 : cl(n); }
    colOf(v) { const k = POS[v]; return k && k[2] === 'blue' ? C.blue : this._dot; }
    moveTo(v) { this.u0 = this.cur || 0; this.c0 = this.c1; this.u1 = this.uOf(v); this.c1 = this.colOf(v); this.t0 = this.T; if (!this.playing) this.play(); clearTimeout(this._st); this._st = setTimeout(() => this.pause(), 1200); }
    frame(t, T) {
      dset(this.p, E.io(seg(t, 0, .7)));
      const intro = this.t0 === 0, p = intro ? E.io(seg(T, .55, 1.0)) : E.io(seg(T, this.t0, this.t0 + .6));
      const u = lerp(this.u0, this.u1, p); this.cur = u;
      const q = u < .0005 ? [-14, 36] : at(MARK, u);
      this.c.setAttribute('cx', q[0]); this.c.setAttribute('cy', q[1]); this.c.setAttribute('r', (u < .0005 ? 17 : 26) * (intro ? E.back(seg(T, 0, .3)) : 1));
      this.c.setAttribute('fill', p < .5 ? this.c0 : this.c1);
    }
  }

  /* ---------- <rg-scramble text="再创REGENESIS" hollow="4-7"> ---------- */
  class Scramble extends RG {
    get I() { return .5 + [...(this.getAttribute('text') || '再创REGENESIS')].length * .08 + .3; }
    get css() { return ':host{line-height:1;white-space:nowrap;font-weight:700}span{display:inline-block;text-align:center;min-width:.5em}.z{font-weight:900}.h{-webkit-text-fill-color:transparent;-webkit-text-stroke:.045em currentColor}'; }
    build(r) {
      const [ln] = this.colors; const wrap = document.createElement('span'); wrap.style.color = this.getAttribute('line') || (this.getAttribute('theme') === 'paper' || /on-/.test(this.getAttribute('theme') || '') ? C.paper : 'inherit');
      wrap.setAttribute('aria-label', this.getAttribute('text') || '再创REGENESIS'); wrap.setAttribute('role', 'img'); r.appendChild(wrap);
      const h = (this.getAttribute('hollow') || '').split('-').map(Number);
      this.ch = [...(this.getAttribute('text') || '再创REGENESIS')].map((c, i) => { const e = document.createElement('span'); e.setAttribute('aria-hidden', 'true'); if (h.length === 2 && i >= h[0] && i <= h[1]) e.className = 'h'; if (/[\u4e00-\u9fff]/.test(c)) e.classList.add('z'); e.textContent = c; wrap.appendChild(e); return { e, c, i, cjk: /[一-鿿]/.test(c) }; });
      this.poolZ = [...'再创机器生物工程基因链折叠序列表达编码']; this.poolL = [...'RGENSIATCX'];
    }
    frame(t) {
      this.ch.forEach(o => { const settle = .5 + o.i * .08; let c = o.c; if (t < settle) { const pl = o.cjk ? this.poolZ : this.poolL; c = pl[Math.floor(hs(o.i * 3, Math.floor(t / .06)) * pl.length)]; } if (o.e.textContent !== c) o.e.textContent = c; o.e.style.opacity = t < .02 ? 0 : 1; });
    }
  }


  /* ---------- <rg-typewall ratio="16/9" period="12"> tilted kinetic type wall ---------- */
  const WALL = [['gr', 'REGENESIS 再创 GENE 基因 MACHINE 机器 BIOLOGY 生物 FOLD 折叠 ', 150], ['mono', 'ATG CGT TAC GGA CCT AAG GCT TGA ATG CGT TAC GGA CCT AAG ', 84], ['zh', '机器，正在生物化；而生物，正在工程化。', 150], ['gr', 'Machines are becoming biological · ', 120], ['mono', '0x52 0x45 0x47 0x45 0x4E 0x45 0x53 0x49 0x53 · ', 84], ['zh', '再创 · 一条线 · 两种读法 · 起点 · 折叠 · 延伸 · ', 150], ['gr', 'and the biological is becoming engineered · ', 120]];
  const WALL_TH = { ink: [C.ink, C.red, C.blue], paper: [C.paper, C.red, C.blue], 'on-red': [C.paper, C.ink, C.ink], 'on-blue': [C.paper, C.ink, C.ink] };
  class TypeWall extends RG {
    get css() { return ':host{display:block;position:relative;overflow:hidden;line-height:normal}.st{position:absolute;left:0;top:0;width:1920px;transform-origin:0 0}.w{position:absolute;left:50%;top:50%;width:3400px;height:2200px;margin:-1100px 0 0 -1700px;transform:rotate(-12deg);display:flex;flex-direction:column;justify-content:center;gap:6px}.r{white-space:nowrap;line-height:1.12;will-change:transform}.r span.u{display:inline-block}.gr{font-family:"Space Grotesk","Noto Sans SC",sans-serif;font-weight:700}.mono{font-family:"IBM Plex Mono",monospace;font-weight:400;letter-spacing:.02em}.zh{font-family:"Noto Sans SC",sans-serif;font-weight:900}'; }
    get I() { return .8; }
    get mode() { return 'continuous'; }
    get live() { return true; }
    get ratio() { const v = (this.getAttribute('ratio') || '16/9').split('/').map(Number); return v[0] / (v[1] || 1) || 16 / 9; }
    build(r) {
      const t = WALL_TH[this.getAttribute('theme')] || WALL_TH.ink, ln = this.getAttribute('line') || t[0], bio = this.getAttribute('dot') || t[1], mac = this.getAttribute('accent') || t[2];
      const H = 1920 / this.ratio; this.style.aspectRatio = this.ratio;
      const st = document.createElement('div'); st.className = 'st'; st.style.height = H + 'px'; st.setAttribute('role', 'img'); st.setAttribute('aria-label', '机器，正在生物化；而生物，正在工程化'); r.appendChild(st); this.st = st;
      const w = document.createElement('div'); w.className = 'w'; w.setAttribute('aria-hidden', 'true'); st.appendChild(w);
      const mark = s => s.replace(/(GENE|生物|BIOLOGY|ATG)/g, `<span style="color:${bio}">$1</span>`).replace(/(机器|MACHINE|0x52)/g, `<span style="color:${mac}">$1</span>`);
      this.rows = WALL.map((q, i) => { const e = document.createElement('div'); e.className = 'r ' + q[0]; e.style.fontSize = q[2] + 'px'; e.style.color = ln; e.innerHTML = Array.from({ length: 8 }, () => `<span class="u">${mark(q[1].replace(/ /g, '\u00a0'))}</span>`).join(''); w.appendChild(e); e._d = i % 2 ? 1 : -1; e._o = hs(i, 3); e._v = 260 + i * 25; return e; });
      if (!this._ro && 'ResizeObserver' in window) { this._ro = new ResizeObserver(() => this.fit()); this._ro.observe(this); }
      this.fit();
    }
    fit() { if (this.st) this.st.style.transform = `scale(${(this.clientWidth || 1920) / 1920})`; }
    frame(t, T) {
      const P = +(this.getAttribute('period') || 12), k = 1 - E.out(seg(t, 0, this.I));
      this.rows.forEach(e => {
        const u = e.firstChild.offsetWidth || 1000, m = Math.max(1, Math.round(e._v * P / u)), ph = ((T / P) * m + e._o) % 1 * u;
        const x = e._d < 0 ? -ph : -u + ph;
        e.style.transform = `translateX(${x - k * e._d * 900}px)`;
      });
    }
  }

  /* ---------- <rg-chargrid text="再创REGENESIS" hollow="4-7" cols rows> scramble grid that locks one row ---------- */
  class CharGrid extends RG {
    get css() { return ':host{display:block;line-height:normal}svg{display:none}.g{display:grid;gap:var(--gap,.6%);width:100%}.c{position:relative;aspect-ratio:5/6;display:flex;align-items:center;justify-content:center;border:2px solid;box-sizing:border-box;font-family:"Space Grotesk","Noto Sans SC",sans-serif;font-weight:700;line-height:1;container-type:inline-size}.c b{font-weight:inherit;font-size:85cqw}.c.h b{-webkit-text-fill-color:transparent;-webkit-text-stroke:3.3cqw currentColor}'; }
    get txt() { return [...(this.getAttribute('text') || '再创REGENESIS')]; }
    get I() { return .75 + this.txt.length * .1 + .9; }
    get live() { return !this.hasAttribute('calm'); }
    build(r) {
      const [ln] = this.colors, fin = this.txt, n = fin.length, rows = +(this.getAttribute('rows') || 3), mid = Math.floor(rows / 2);
      const h = (this.getAttribute('hollow') || '4-7').split('-').map(Number);
      const g = document.createElement('div'); g.className = 'g'; g.style.gridTemplateColumns = `repeat(${n},minmax(0,1fr))`; g.style.color = ln; g.setAttribute('role', 'img'); g.setAttribute('aria-label', fin.join('')); r.appendChild(g);
      this.pool = [...'再创机器生物工程基因链折叠序列表达编码RGENSIATC']; this.lat = [...'RGENSIATCX'];
      this.cells = [];
      for (let y = 0; y < rows; y++) for (let i = 0; i < n; i++) {
        const e = document.createElement('div'); const hol = y === mid && h.length === 2 && i >= h[0] && i <= h[1];
        e.className = 'c' + (hol ? ' h' : ''); e.setAttribute('aria-hidden', 'true'); const b = document.createElement('b'); e.appendChild(b); g.appendChild(e);
        this.cells.push({ e, b, y: y - mid, i, f: y === mid ? fin[i] : null, hol, last: '' });
      }
      this.ln = ln;
    }
    frame(t, T) {
      const isZ = c => /[\u4e00-\u9fff]/.test(c);
      this.cells.forEach(c => {
        const settle = .75 + c.i * .1; let ch;
        if (c.y === 0 && t >= settle) ch = c.f;
        else { const pl = c.hol ? this.lat : this.pool, clock = c.y === 0 ? t : (this.live ? T : t); ch = pl[Math.floor(hs(c.i * 3 + (c.y + 1) * 41, Math.floor(clock / .07)) * pl.length)]; }
        if (ch !== c.last) { c.b.textContent = ch; c.last = ch; c.e.style.fontWeight = isZ(ch) ? 900 : 700; }
        const d = c.i * .025 + Math.abs(c.y) * .05, ap = E.out(seg(t, d, .3 + d));
        let o = ap; if (c.y !== 0) o *= 1 - .72 * seg(t, 1.9, 2.4);
        c.e.style.opacity = o;
        const bump = c.y === 0 ? 1 + .08 * Math.sin(Math.PI * seg(t, settle, settle + .25)) : 1;
        c.b.style.transform = `translateY(${(1 - ap) * 22}%) scale(${bump})`;
        c.e.style.borderColor = `color-mix(in srgb, ${this.ln} ${c.y === 0 && t >= settle ? 90 : 32}%, transparent)`;
      });
    }
  }

  const defs = { 'rg-mark': Mark, 'rg-wordmark': Wordmark, 'rg-lockup': Lockup, 'rg-zh': Zh, 'rg-tagline': Tagline, 'rg-pattern': Pattern, 'rg-loader': Loader, 'rg-code': Code, 'rg-scramble': Scramble, 'rg-typewall': TypeWall, 'rg-chargrid': CharGrid };
  for (const k in defs) customElements.define(k, defs[k]);
  window.RegenesisMotion = { version: '1.1', colors: C, elements: Object.keys(defs) };
})();
