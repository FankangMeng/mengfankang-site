/**
 * 在已构建的文章页面里运行：读出每张交互图的文字、状态和 SVG，重新排成静态卡片。
 * 文字一律从页面里取，网页改了文案，重新导出即可同步。
 * 由 export.mjs 注入；data 是扫描结果（engine-band / sweep-report）和静态版改写表。
 */
window.__socialCompose = async function (data) {
  const $ = (s, r = document) => {
    const el = r.querySelector(s);
    if (!el) throw new Error('页面里缺少元素：' + s);
    return el;
  };
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const txt = (el) => el.textContent.replace(/\s+/g, ' ').trim();
  /** 保留 b / sub 等行内标签，去掉所有属性 */
  const inner = (el) => {
    const c = el.cloneNode(true);
    c.querySelectorAll('*').forEach((n) => [...n.attributes].forEach((a) => n.removeAttribute(a.name)));
    return c.innerHTML.replace(/\s+/g, ' ').trim();
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  /** 静态版改写：原句必须还在，否则报错，避免把“点击切换”留在图里 */
  const swap = (s, from, to) => {
    if (!s.includes(from)) throw new Error(`静态版改写找不到原文：「${from}」`);
    return s.replace(from, to);
  };
  const fig = (n) => {
    const f = $(`figure#fig-${n}`);
    const kicker = $$('.daap-fig__head .daap-kicker span:not(.daap-n)', f).map(txt).join(' · ');
    const dek = f.querySelector('.daap-fig__head .daap-dek');
    return { el: f, n, kicker, title: txt($('.daap-fig__head .daap-title', f)), dek: dek ? inner(dek) : '' };
  };

  /* ------------------------------------------------ 1. 先驱动可玩模型（需要页面脚本还活着） */
  const f6root = $('[data-f6]');
  f6root.scrollIntoView({ block: 'start' });
  await sleep(700);
  const share = $('[data-share]', f6root);
  if (share.value !== '40') throw new Error('图 6 默认探索比例不是 40%：' + share.value);
  const snap = () => {
    const map = $('[data-map]', f6root);
    const layer = (n) => $(`[data-layer="${n}"]`, map).innerHTML;
    return {
      week: Number(txt($('[data-week]', f6root))),
      model: layer('model'),
      marks: layer('marks'),
      fresh: layer('new'),
      blind: txt($('[data-m-blind]', f6root)),
      phantom: txt($('[data-m-phantom]', f6root)),
      best: txt($('[data-m-best]', f6root)),
      counts: txt($('[data-counts]', f6root)),
    };
  };
  const frames = [snap()];
  for (let i = 1; i <= 8; i++) {
    $('[data-next]', f6root).click();
    await sleep(30);
    frames.push(snap());
  }
  frames.forEach((f, i) => {
    if (f.week !== i) throw new Error(`图 6 第 ${i} 帧的周次是 ${f.week}，页面脚本可能没有挂载`);
  });

  /* ------------------------------------------------ 2. 读取各图内容 */
  const F1 = fig(1), F2 = fig(2), F3 = fig(3), F4 = fig(4), F5 = fig(5), F6 = fig(6), F7 = fig(7), F8 = fig(8);
  const noteOf = (F) => {
    const n = F.el.querySelector('.daap-note-body');
    return n ? inner(n) : '';
  };
  /** 记下网页图件里的全部文字，排完版后核对静态图是否漏掉了内容 */
  const harvest = (F) => {
    const walker = document.createTreeWalker(F.el, NodeFilter.SHOW_TEXT);
    const out = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.parentElement.closest('button, script, style, svg, summary, input, output, .daap-sr')) continue;
      const t = n.textContent.replace(/\s+/g, '');
      if (t.length >= 6) out.push(t);
    }
    return out;
  };
  const sources = Object.fromEntries([F1, F2, F3, F4, F5, F6, F7, F8].map((F) => [F.n, harvest(F)]));
  const heroSrc = '/images/essays/bio-data-as-a-product/hero-tall.webp';
  const heroAlt = $('.feature-hero img').getAttribute('alt');

  const layers = $$('.f1-row', F1.el).map((r) => ({
    key: [...r.classList].find((c) => c.startsWith('f1-row--')).slice(8),
    n: txt($('.f1-n', r)),
    name: txt($('.f1-name', r)),
    en: txt($('.f1-en', r)),
    tag: r.querySelector('.f1-tag') ? txt(r.querySelector('.f1-tag')) : '',
    modes: (r.dataset.m || '').split(' ').filter(Boolean),
    fields: $$('.f1-cells > div', r).map((d) => [txt($('dt', d)), inner($('dd', d))]),
    feeds: r.querySelector('.f1-feeds') ? txt(r.querySelector('.f1-feeds')) : '',
  }));
  const modes = $$('[data-mode-btn]', F1.el).map((b) => ({
    key: b.dataset.modeBtn,
    label: txt(b),
    say: inner($(`[data-say="${b.dataset.modeBtn}"]`, F1.el)),
  }));

  const steps = {};
  $$('.f2-step', F2.el).forEach((s) => {
    steps[s.dataset.step] = { kicker: txt($('.daap-kicker', s)), title: txt($('.f2-step__title', s)), body: inner($('.f2-step__body', s)) };
  });
  const f2legend = $$('.f2-legend-m li', F2.el).map((li) => li.innerHTML);
  const f2metrics = {};
  $$('.f2-metric-set', F2.el).forEach((m) => {
    f2metrics[m.dataset.for] = $$('.daap-metric', m).map((d) => [txt($('dt', d)), inner($('dd', d))]);
  });
  const cols = $$('.f2-col', F2.el).map((c) => ({
    key: [...c.classList].find((x) => x.startsWith('f2-col--')).slice(8),
    name: txt($('.f2-col__name', c)),
    rows: $$('.f2-row', c).map((r) => [txt($('dt', r)), inner($('dd', r))]),
    nums: $$('.f2-col__nums span', c).map(inner),
  }));

  const f3cards = $$('.f3-card', F3.el).map((c) => ({
    lab: txt($('.f3-card__head .daap-mono', c)),
    method: txt($('.f3-card__method', c)),
    value: inner($('.f3-card__val', c)),
    meta: $$('.f3-meta > div', c).map((d) => [txt($('dt', d)), txt($('dd', d)), $('dd', d).classList.contains('is-missing')]),
    cal: txt($('.f3-card__cal b', c)),
  }));
  const f3say = {
    meta: inner($('.f3-cards [data-say="meta"]', F3.el)),
    anchor: inner($('.f3-cards [data-say="anchor"]', F3.el)),
    caveat: inner($('.f3-caveat', F3.el)),
    note: txt($('.daap-note-body', F3.el)),
  };
  const f3legend = $$('.f3-legend li', F3.el).map((li) => li.innerHTML);
  const f3chart = $('.f3-chart', F3.el).cloneNode(true);

  const panels = $$('.f4-panel', F4.el).map((p) => ({
    title: txt($('.f4-panel__title', p)),
    sub: txt($('.f4-panel__sub', p)),
    map: $('.f4-map', p).innerHTML,
    metrics: $$('.daap-metric', p).map((m) => {
      const dd = $('dd', m);
      return { dt: txt($('dt', m)), value: dd.firstChild.textContent.trim(), best: dd.querySelector('.f4-best') ? txt(dd.querySelector('.f4-best')) : '', base: txt($('small', dd)) };
    }),
  }));
  const f4legend = $$('.daap-legend li', F4.el).map((li) => li.innerHTML);

  const xls = {
    file: txt($('.f5-doc__name', F5.el)),
    table: (() => {
      const t = $('.f5-xl', F5.el).cloneNode(true);
      const heads = $$('td.h', t);
      [t, ...t.querySelectorAll('*')].forEach((n) => [...n.attributes].forEach((a) => n.removeAttribute(a.name)));
      heads.forEach((h) => h.setAttribute('class', 'h'));
      return t.innerHTML;
    })(),
    say: inner($('.f5-sheet__say', F5.el)),
  };
  const groups = $$('.f5-group', F5.el).map((g) => ({
    name: txt($('.f5-group__name', g)),
    note: txt($('.f5-group__note', g)),
    fields: $$('.f5-fields > li', g).map((li) => {
      const why = $('.f5-why', li).cloneNode(true);
      why.querySelector('b')?.remove();
      return { zh: txt($('.f5-field__zh', li)), code: txt($('.f5-field__k', li)), v: txt($('.f5-field__v', li)), why: inner(why) };
    }),
  }));

  const f6legend = $$('.f6-stage .daap-legend li', F6.el).map((li) => li.innerHTML);
  const drawerNote = (kw) => {
    const li = $$('.f6-model__body li', F6.el).find((x) => x.textContent.includes(kw));
    if (!li) throw new Error('图 6 说明里找不到包含这个词的条目：' + kw);
    return inner(li);
  };

  const vaults = $$('.f7-vault', F7.el).map((v) => ({
    name: txt($('.f7-vault__name', v)),
    sub: txt($('.f7-vault__sub', v)),
    thumb: $('.f7-thumb', v).outerHTML,
    items: $$('.f7-vault__items span', v).map(txt),
    tag: txt($('.f7-vault__tag', v)),
    lock: $('.f7-lock', v).outerHTML,
  }));
  const f7 = {
    down: txt($('.f7-wall__down', F7.el)),
    line: txt($('.f7-wall__line span', F7.el)),
    up: txt($('.f7-wall__up', F7.el)),
    factory: txt($('.f7-factory__label', F7.el)),
    shared: { name: txt($('.f7-shared .f7-block__name', F7.el)), sub: txt($('.f7-shared .f7-block__sub', F7.el)), chips: $$('.f7-chips li', F7.el).map(txt) },
    process: {
      name: txt($('.f7-process .f7-block__name', F7.el)),
      sub: txt($('.f7-process .f7-block__sub', F7.el)),
      cards: $$('.f7-card', F7.el).map((c) => ({ name: txt($('.f7-card__name', c)), tag: txt($('.f7-card__tag', c)), low: c.classList.contains('f7-card--low') })),
    },
    say: Object.fromEntries($$('.f7-say p', F7.el).map((p) => [p.dataset.say, inner(p)])),
    thumbDefs: $('#f7-thumb-clip').closest('svg'),
  };

  const side = (sel) => {
    const s = $(sel, F8.el);
    return {
      title: txt($('.f8-title', s)),
      sub: txt($('.f8-sub', s)),
      items: $$('.f8-list li', s).map((li) => [txt($('.f8-name', li)), li.querySelector('.f8-note') ? txt(li.querySelector('.f8-note')) : '']),
    };
  };
  const todoEl = F8.el.querySelector('.f8-do');
  const f8 = { land: side('.f8-land'), terra: side('.f8-terra'), line: txt($('.f8-frontier span', F8.el)), todo: todoEl ? inner(todoEl) : '' };

  const ledger = (kind) => {
    const l = $(`.daap-ledger--${kind}`);
    return {
      code: txt($('.ledger-code', l)),
      stamp: txt($('.ledger-stamp', l)),
      title: txt($('.ledger-title', l)),
      sub: txt($('.ledger-sub', l)),
      head: $$('thead th', l).map(txt),
      rows: $$('tbody tr', l).map((tr) => ({ cls: tr.classList.contains('ledger-mark') ? 'mark' : tr.classList.contains('ledger-sum') ? 'sum' : '', cells: [...tr.children].map(txt) })),
      foot: txt($('.ledger-foot', l)),
      cap: txt($('.ledger-cap', l)),
    };
  };
  const invoice = ledger('invoice');
  const sla = ledger('sla');

  const plates = $$('.daap-plate').map((p) => {
    const src = $('img', p).getAttribute('src');
    const name = src.split('/').pop().replace('.webp', '');
    return {
      name,
      src: src.replace(`${name}.webp`, `${name}-tall.webp`),
      index: txt($('.daap-n', p)),
      caption: txt($('.daap-plate__cap span:not(.daap-n)', p)),
      alt: $('img', p).getAttribute('alt'),
    };
  });
  const legendItems = $$('.daap-legend-card__list li').map((li) => ({ svg: li.querySelector('svg').outerHTML, text: txt(li) }));
  const legendNote = txt($('.daap-legend-card__note'));

  const meta = {
    title: txt($('.feature-title')),
    subtitle: txt($('.feature-dek')),
    series: txt($('.series-pill')),
    heroCaption: txt($('.feature-hero-cap')),
  };

  /* ------------------------------------------------ 3. 读取正文，供公众号 / X 稿使用 */
  const used = new Set();
  const inline = (node) => {
    if (node.nodeType === 3) return node.textContent.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    if (node.nodeType !== 1) return '';
    const tag = node.tagName.toLowerCase();
    if (node.hasAttribute('data-footnote-backref')) return '';
    if (node.hasAttribute('data-footnote-ref')) return `[${txt(node)}]`;
    const kids = [...node.childNodes].map(inline).join('');
    if (tag === 'a') return `<a href="${node.getAttribute('href')}">${kids}</a>`;
    if (tag === 'strong' || tag === 'b') return `<strong>${kids}</strong>`;
    if (['sub', 'sup', 'em', 'code', 'br'].includes(tag)) return tag === 'br' ? '<br>' : `<${tag}>${kids}</${tag}>`;
    if (tag === 'p') return kids + ' ';
    return kids;
  };
  const rewrite = (html) => {
    for (const [from, to] of data.bodySwaps) {
      if (html.includes(from)) {
        used.add(from);
        html = html.replace(from, to);
      }
    }
    return html.trim();
  };
  const blocks = [{ type: 'images', keys: ['hero'] }];
  let refs = [];
  for (const el of $('.feature-prose').children) {
    const tag = el.tagName.toLowerCase();
    if (el.matches('.daap-summary')) {
      blocks.push({ type: 'summary', items: $$('.daap-summary__list > li', el).map((li) => [txt($('.daap-summary__label', li)), txt($('.daap-summary__text', li))]) });
    } else if (el.matches('.daap-legend-card')) blocks.push({ type: 'images', keys: ['legend'] });
    else if (el.matches('.daap-plate')) blocks.push({ type: 'images', keys: [$('img', el).getAttribute('src').split('/').pop().replace('.webp', '')] });
    else if (el.matches('.daap-ledger')) blocks.push({ type: 'images', keys: [el.matches('.daap-ledger--invoice') ? 'invoice' : 'sla'] });
    else if (el.matches('figure.daap-fig')) blocks.push({ type: 'images', fig: Number(el.id.replace('fig-', '')) });
    else if (el.matches('section.footnotes, section[data-footnotes]')) refs = $$('ol > li', el).map((li) => rewrite(inline(li).replace(/^\s+|\s+$/g, '')));
    else if (['h2', 'h3'].includes(tag)) blocks.push({ type: tag, html: inline(el).replace(/<\/?a[^>]*>/g, '').trim() });
    else if (tag === 'p') blocks.push({ type: 'p', html: rewrite(inline(el)) });
    else if (tag === 'ul' || tag === 'ol') blocks.push({ type: tag, items: [...el.children].map((li) => rewrite(inline(li))) });
    else if (['svg', 'script', 'style'].includes(tag) || el.matches('.daap-defs')) continue;
    else throw new Error('正文里有未处理的元素：' + el.outerHTML.slice(0, 120));
  }
  const unused = data.bodySwaps.filter(([from]) => !used.has(from));
  if (unused.length) throw new Error('正文改写找不到原句：' + unused.map((u) => u[0]).join(' / '));

  /* ------------------------------------------------ 4. 清空页面，只留地形定义，开始排卡片 */
  const defs = $('.daap-defs');
  const f2defs = $('.f2-defs', F2.el);
  const root = document.createElement('div');
  root.id = 'sc-root';
  const hidden = document.createElement('div');
  hidden.className = 'sc-defs';
  hidden.append(defs, f2defs, f7.thumbDefs);
  document.body.replaceChildren(root);
  root.append(hidden);
  document.body.style.cssText = 'margin:0;padding:0;background:#fff;min-height:0;overflow:visible';
  document.documentElement.style.scrollBehavior = 'auto';
  window.scrollTo(0, 0);

  const cards = [];
  const card = ({ id, group = 'article', fig: figNo, alt, html, cls = '', style = '' }) => {
    const el = document.createElement('section');
    el.className = `sc ${cls}`;
    el.dataset.card = id;
    if (style) el.style.cssText = style;
    el.innerHTML = html;
    root.append(el);
    cards.push({ id, group, fig: figNo ?? null, alt });
    return el;
  };
  const foot = (tag) => `<footer class="sc-foot"><span>《${meta.title}》${tag ? ' · ' + tag : ''}</span><span>mengfankang.com</span></footer>`;
  /** 按逗号、冒号、分号分组，尽量只在标点处换行，避免把词拆开 */
  const phrase = (s) => s.split(/(?<=[，：；])/).map((p) => `<span class="ph">${p}</span>`).join('');
  const head = ({ no, kicker, part, title, dek }) =>
    `<header class="sc-head"><div class="sc-kicker">${no ? `<b>${no}</b>` : ''}<span>${kicker}</span>${part ? `<i>${part}</i>` : ''}</div><div class="sc-title">${phrase(title)}</div>${dek ? `<div class="sc-dek">${dek}</div>` : ''}</header>`;
  const std = ({ id, figNo, alt, tag, body, cls, footnote, ...h }) =>
    card({ id, fig: figNo, alt, cls, html: `${head(h)}<div class="sc-body">${body}${footnote ? `<div class="sc-note"><b>图注</b>${footnote}</div>` : ''}</div>${foot(tag)}` });
  const legend = (items) => `<ul class="sc-legend">${items.map((h) => `<li>${h}</li>`).join('')}</ul>`;
  const metrics = (list) => `<dl class="sc-metrics">${list.map(([dt, dd]) => `<div><dt>${dt}</dt><dd>${dd}</dd></div>`).join('')}</dl>`;

  /* ---- 地形 ---- */
  const truthInner = $('#daap-truth').innerHTML;
  const frameInner = $('#daap-frame').innerHTML;
  const scaleUse = (attrs, close, k) => {
    const xm = attrs.match(/\bx="([^"]*)"/);
    const ym = attrs.match(/\by="([^"]*)"/);
    if (!xm || !ym) return `<use${attrs}${close}>`;
    const cleaned = attrs.replace(/\s*\bx="[^"]*"/, '').replace(/\s*\by="[^"]*"/, '');
    return `<use${cleaned} transform="translate(${xm[1]} ${ym[1]}) scale(${k})"${close}>`;
  };
  const scaleMarks = (html, k) =>
    k === 1
      ? html
      : html
          .replace(/transform="translate\(([^)]*)\)"/g, (m, t) => `transform="translate(${t}) scale(${k})"`)
          .replace(/<use\b([^>]*?)(\s*\/?)>/g, (m, attrs, close) => scaleUse(attrs, close, k));
  const thicken = (html, k) => (k === 1 ? html : html.replace(/stroke-width:\s*([\d.]+)/g, (m, v) => `stroke-width:${(Number(v) * k).toFixed(2)}`));
  const mapSvg = ({ model = '', marks = '', fresh = '', k = 1, lw = 1 }) =>
    `<svg class="sc-map" viewBox="0 0 800 600"><rect width="800" height="600" style="fill:#f7f7f2"></rect><g clip-path="url(#daap-clip)">${thicken(truthInner, lw)}${thicken(model, lw)}</g>${scaleMarks(marks, k)}${thicken(fresh, lw).replace(/ r="11"/g, ` r="${(11 * Math.max(1, k * 0.95)).toFixed(1)}"`)}${frameInner}</svg>`;
  const formMap = (key, k, lw) => mapSvg({ model: $(`#f2-model-${key}`).innerHTML, marks: $(`#f2-marks-${key}`).innerHTML, k, lw });

  /* ---- 题图 ---- */
  card({ id: 'hero', alt: `${heroAlt}${meta.heroCaption}`, cls: 'sc-plate', html: `<img src="${heroSrc}" alt=""><div class="sc-cap"><span>${meta.heroCaption}</span></div>${foot()}` });
  /* ---- 读图说明 ---- */
  card({
    id: 'legend',
    alt: '读图说明：' + legendItems.map((i) => i.text).join('；'),
    html: `${head({ kicker: '读图说明', title: '全文通用的符号' })}<div class="sc-body"><ul class="sc-key">${legendItems.map((i) => `<li>${i.svg}<span>${i.text}</span></li>`).join('')}</ul><p class="sc-text">${legendNote}</p></div>${foot()}`,
  });

  /* ---- 版画 ---- */
  const plate = (name) => {
    const p = plates.find((x) => x.name === name);
    if (!p) throw new Error('找不到版画：' + name);
    const src = data.plates.includes(name) ? `/social-plates/${name}-social.webp` : p.src;
    card({ id: name, alt: `${p.alt}${p.caption}`, cls: 'sc-plate', html: `<img src="${src}" alt=""><div class="sc-cap"><b>${p.index}</b><span>${p.caption}</span></div>${foot()}` });
  };
  plate('plate-1');

  /* ---- 图 1 ---- */
  const dek1 = swap(F1.dek, '切换上方情形，对比不同业务定位覆盖的层级。', '');
  const layerHtml = (l) =>
    `<div class="sc-layer"><div class="sc-rail f1-row--${l.key}"><span class="f1-swatch"></span><div><div class="sc-lmeta"><span>${l.n} · ${l.en}</span>${l.tag ? `<span class="sc-hub">${l.tag}</span>` : ''}</div><div class="sc-lname">${l.name}</div></div></div><dl class="sc-fields">${l.fields.map(([dt, dd]) => `<div><dt>${dt}</dt><dd>${dd}</dd></div>`).join('')}</dl>${l.feeds ? `<div class="sc-feeds">${l.feeds}</div>` : ''}</div>`;
  const alt1 = (ls) => ls.map((l) => `${l.name}：${l.fields.map(([a, b]) => `${a}，${b.replace(/<[^>]+>/g, '')}`).join('；')}`).join('。');
  std({ id: 'fig1-1', figNo: 1, no: '图 1', kicker: F1.kicker, part: '1/3', title: F1.title, dek: dek1 + '上两层：模型与应用。', body: layers.slice(0, 2).map(layerHtml).join(''), alt: alt1(layers.slice(0, 2)) });
  std({ id: 'fig1-2', figNo: 1, no: '图 1', kicker: F1.kicker, part: '2/3', title: '下两层：数据与 DNA', body: layers.slice(2).map(layerHtml).join(''), alt: alt1(layers.slice(2)) });
  const scenarios = modes.filter((m) => m.key !== 'all');
  const stack = (key) =>
    `<div class="sc-stack">${layers
      .map((l) => {
        const on = l.modes.includes(key);
        const buy = key === 'soft' && l.key === 'dna';
        return `<span class="${buy ? 'buy' : on ? 'on' : ''}">${l.name.replace('作为产品', '').trim()}${buy ? ' · 外购' : ''}</span>`;
      })
      .join('')}</div>`;
  std({
    id: 'fig1-3', figNo: 1, no: '图 1', kicker: F1.kicker, part: '3/3', title: '三种业务定位，覆盖不同的层级', dek: modes.find((m) => m.key === 'all').say,
    body: scenarios.map((m) => `<div class="sc-scn">${stack(m.key)}<div><h4>${m.label}</h4><p>${m.say}</p></div></div>`).join(''),
    alt: scenarios.map((m) => `${m.label}：${m.say}`).join(' '),
  });

  plate('plate-2');

  /* ---- 图 2 ---- */
  const dek2 = swap(swap(F2.dek, '向下滚动或点击上方按钮切换。', ''), '下方呈现', '图中呈现');
  const pick = (...names) => f2legend.filter((h) => names.some((n) => h.replace(/<svg[\s\S]*<\/svg>/, '').includes(n)));
  const f2card = (i, key, extra) => {
    const s = steps[key];
    const name = s.kicker.replace(/^\d+\s*·\s*/, '');
    const isTruth = key === 'truth';
    std({
      id: `fig2-${i}`, figNo: 2, no: '图 2', kicker: isTruth ? F2.kicker : name, part: `${i}/5`,
      title: isTruth ? F2.title : s.title,
      dek: isTruth ? dek2 : '',
      tag: '二维示意模型',
      body: `${isTruth ? `<div class="sc-text"><b>${s.title}。</b>${s.body}</div>` : ''}${isTruth ? mapSvg({ lw: 1.15 }) : formMap(key, 1.22, 1.1)}${legend(extra)}${isTruth ? '' : `<div class="sc-text">${s.body}</div>`}${metrics(f2metrics[key])}`,
      alt: `${s.title}。${s.body.replace(/<[^>]+>/g, '')} ${f2metrics[key].map(([a, b]) => `${a} ${b.replace(/<[^>]+>/g, '')}`).join('，')}`,
    });
  };
  f2card(1, 'truth', pick('真实地形'));
  f2card(2, 'byproduct', pick('真实地形', '模型认为', '有效', '负样本', '假高地'));
  f2card(3, 'commodity', pick('真实地形', '模型认为', '有效', '负样本', '假高地'));
  f2card(4, 'product', pick('真实地形', '模型认为', '有效', '负样本', '内参锚点', '假高地'));
  std({
    id: 'fig2-5', figNo: 2, no: '图 2', kicker: '对照', part: '5/5', title: '三种数据形态对比', tag: '二维示意模型',
    footnote: noteOf(F2),
    body: `<div class="sc-trio">${cols.map((c) => `<figure>${formMap(c.key, 1.9, 1.7)}<figcaption>${c.name}</figcaption><p>${c.nums.join('<br>')}</p></figure>`).join('')}</div>${cols[0].rows
      .map(([k], i) => `<div class="sc-dim"><h4>${k}</h4><ul>${cols.map((c) => `<li class="${c.key === 'product' ? 'hl' : ''}"><b>${c.key === 'byproduct' ? '副产品' : c.key === 'commodity' ? '静态档案' : '数据产品'}</b><span>${c.rows[i][1]}</span></li>`).join('')}</ul></div>`)
      .join('')}`,
    alt: cols.map((c) => `${c.name}：${c.rows.map(([a, b]) => `${a}，${b.replace(/<[^>]+>/g, '')}`).join('；')}；${c.nums.join('，').replace(/<[^>]+>/g, '')}`).join('。'),
  });

  /* ---- 图 3 ---- */
  const dek3 = swap(F3.dek, '逐步展开，查看缺失的元数据以及共享内参锚点能校正多少偏差。', '把缺失的元数据补进来看，差别就出现了。');
  const resCard = (c) =>
    `<article class="sc-res"><header><span>${c.lab}</span><em>${c.method}</em></header><div class="sc-kd">${c.value}</div><dl>${c.meta.map(([dt, dd, miss]) => `<div><dt>${dt}</dt><dd class="${miss ? 'miss' : ''}">${dd}</dd></div>`).join('')}</dl></article>`;
  std({
    id: 'fig3-1', figNo: 3, no: '图 3', kicker: F3.kicker, part: '1/3', title: F3.title, dek: dek3.replace('下面两张', '两张'), tag: '虚构数值',
    body: `<div class="sc-pair">${f3cards.map(resCard).join('')}</div><div class="sc-callout">${f3say.meta}</div>`,
    alt: f3cards.map((c) => `${c.lab}：KD = 10 nM；${c.meta.map(([a, b]) => `${a}：${b}`).join('，')}`).join('。') + '。' + f3say.meta,
  });
  const chart = (after) => {
    const s = f3chart.cloneNode(true);
    s.setAttribute('class', 'sc-chart f3-chart');
    s.setAttribute('data-compact', '');
    s.style.cssText = '--k:1.4';
    s.querySelectorAll('.f3-pt').forEach((p) => {
      p.style.transition = 'none';
      p.style.transform = `translate(var(--x), var(${after ? '--y1' : '--y0'}))`;
    });
    s.querySelectorAll('.f3-ab').forEach((g) => {
      g.style.transition = 'none';
      g.style.transform = `translateY(var(${after ? '--y1' : '--y0'}))`;
    });
    $('.f3-fits', s).style.cssText = `opacity:${after ? 0 : 1};transition:none`;
    $('.f3-ylabel-on', s).style.display = after ? 'inline' : 'none';
    $('.f3-ylabel-off', s).style.display = after ? 'none' : 'inline';
    // 对角线上的斜排小字在静态图里会压住数据点，改由图例说明
    const diag = [...s.querySelectorAll('text')].find((t) => t.textContent.trim() === '完全一致');
    if (!diag) throw new Error('图 3 里找不到“完全一致”标注');
    diag.remove();
    return s.outerHTML;
  };
  const sens = f3legend.filter((h) => h.includes('温度敏感'));
  const plain = f3legend.filter((h) => !h.includes('温度敏感'));
  const identity = '<svg width="26" height="10"><line x1="0" y1="5" x2="26" y2="5" stroke="rgba(13,11,11,.55)" stroke-width="1.5" stroke-dasharray="4 4"></line></svg>对角线：读数与参考值完全一致';
  std({
    id: 'fig3-2', figNo: 3, no: '图 3', kicker: '用内参锚点校准', part: '2/3', title: '校准前：同一组锚点，两家读数各自偏移', dek: f3say.note.split('。')[0] + '。', tag: '虚构数值',
    body: `${chart(false)}${legend([...plain, ...sens, identity])}<div class="sc-callout">两家的读数各自系统性地偏离对角线。右侧是开头那两个读数，此时都标着 10 nM。</div>`,
    alt: '校准前的散点图：两家实验室对同一组 8 个内参锚点的读数各自系统性偏离“完全一致”的对角线。',
  });
  const ratio = f3say.anchor.match(/相差约 ([\d.]+) 倍/);
  if (!ratio) throw new Error('图 3 说明里找不到换算后的倍数');
  std({
    id: 'fig3-3', figNo: 3, no: '图 3', kicker: '用内参锚点校准', part: '3/3', title: `校准后，两个“10 nM”相差约 ${ratio[1]} 倍`, tag: '虚构数值',
    body: `${chart(true)}${legend([f3legend[0], f3legend[1], ...sens, identity])}<div class="sc-cals">${f3cards.map((c) => `<div>${c.lab}<b>≈ ${c.cal} nM</b></div>`).join('')}</div><div class="sc-text">${f3say.anchor}</div><div class="sc-callout">${f3say.caveat}</div>`,
    alt: `校准后的散点图。${f3say.anchor.replace(/<[^>]+>/g, '')} ${f3say.caveat.replace(/<[^>]+>/g, '')}`,
  });

  /* ---- 单据 ---- */
  const sheet = (d, id) =>
    card({
      id,
      cls: 'sc-ledger',
      alt: `${d.cap}${d.rows.map((r) => r.cells.filter(Boolean).join(' ')).join('；')}。${d.foot}`,
      html: `<div class="sc-sheetwrap"><div class="sc-sheet ${id}"><div class="top"><span class="code">${d.code}</span><span class="stamp">${d.stamp}</span></div><h3>${d.title}</h3><p class="sub">${d.sub}</p><table><thead><tr>${d.head.map((h, i) => `<th class="${i ? 'r' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${d.rows
        .map((r) => {
          const t = r.cls === 'sum' ? 'th' : 'td';
          const merged = r.cells[1] === '' ? [`<${t}>${r.cells[0]}</${t}>`, `<${t} class="r" colspan="2">${r.cells[2]}</${t}>`] : r.cells.map((c, i) => `<${t} class="${i ? 'r' : ''}">${c}</${t}>`);
          return `<tr class="${r.cls}">${merged.join('')}</tr>`;
        })
        .join('')}</tbody></table><p class="note">${d.foot}</p></div></div><div class="sc-cap">${d.cap}</div>${foot()}`,
    });
  sheet(invoice, 'invoice');

  plate('plate-3');

  /* ---- 图 4 ---- */
  const enlarge = (map) =>
    map
      .replace(/ r="5\.4"/g, ' r="8.4"')
      .replace(/(<path[^>]*transform="translate\([^)]*)\)"/g, '$1) scale(1.45)"')
      .replace(/<use\b([^>]*?)(\s*\/?)>/g, (m, attrs, close) => {
        if (attrs.includes('"#daap-m-hist"')) return scaleUse(attrs, close, 1.55);
        if (attrs.includes('"#daap-m-well"')) return scaleUse(attrs, close, 1.45);
        return m;
      });
  std({
    id: 'fig4', figNo: 4, no: '图 4', kicker: F4.kicker, title: F4.title, dek: F4.dek, tag: '二维示意模型', footnote: noteOf(F4),
    body: `${panels
      .map(
        (p) =>
          `<div class="sc-row"><svg class="sc-map" viewBox="0 0 800 600" style="align-self:start">${enlarge(p.map)}</svg><div><em>方案 ${p.title.split('·')[0].trim()}</em><h4>${p.title.split('·').slice(1).join('·').trim()}</h4><p>${p.sub}</p><dl>${p.metrics
            .map((m) => `<div><dt>${m.dt}</dt><dd>${m.value}${m.best ? `<i>${m.best}</i>` : ''}</dd><dd><small>${m.base}</small></dd></div>`)
            .join('')}</dl></div></div>`,
      )
      .join('')}${legend(f4legend)}`,
    alt: panels.map((p) => `${p.title}：${p.metrics.map((m) => `${m.dt} ${m.value}（${m.base}）`).join('，')}`).join('。'),
  });

  plate('plate-4');

  /* ---- 图 5 ---- */
  const total = groups.reduce((n, g) => n + g.fields.length, 0);
  const dek5 = swap(swap(F5.dek, '切换对比作坊式交付（仅含序列与活性两列）与产品式交付应完整包含的', '作坊式交付仅含序列与活性两列；产品式交付应完整包含'), '点选任意字段，查看缺失该信息会导致什么问题。', '');
  std({
    id: 'fig5-1', figNo: 5, no: '图 5', kicker: F5.kicker, part: '1/2', title: F5.title, dek: dek5,
    body: `<div class="sc-xls"><div class="sc-file">${xls.file}</div><table>${xls.table}</table></div><div class="sc-text">${xls.say}</div><div class="sc-arrow">数据契约</div>${groups
      .map((g) => `<section class="sc-group sc-group--list"><header><h4>${g.name}</h4><p>${g.note}</p></header><ul>${g.fields.map((f) => `<li><span class="zh">${f.zh}</span><code>${f.code}</code></li>`).join('')}</ul></section>`)
      .join('')}`,
    alt: `${xls.say.replace(/<[^>]+>/g, '')} 数据契约包含：${groups.map((g) => `${g.name}（${g.fields.map((f) => f.zh).join('、')}）`).join('；')}。`,
  });
  std({
    id: 'fig5-2', figNo: 5, no: '图 5', kicker: F5.kicker, part: '2/2', title: `这 ${total} 项，缺了任何一项会怎样`, footnote: noteOf(F5),
    body: groups.map((g) => `<section class="sc-group"><header><h4>${g.name}</h4><p>${g.note}</p></header><ul>${g.fields.map((f) => `<li><div class="zh">${f.zh}</div><div class="v">记录：${f.v.replace(/^\[\s*|\s*\]$/g, '')}</div><div class="why">${f.why}</div></li>`).join('')}</ul></section>`).join(''),
    alt: groups.flatMap((g) => g.fields.map((f) => `缺少${f.zh}：${f.why.replace(/<[^>]+>/g, '')}`)).join(' '),
  });

  /* ---- 图 6 ---- */
  const dek6 = swap(F6.dek, '调节下方比例，决定多少通量投向高不确定性区域与预测边界，其余投向当前预测最优处。', '下图固定把 40% 通量投向高不确定性区域与预测边界，其余投向当前预测最优处。');
  const six = (f) => metrics([['盲区排序', f.blind], ['假高地', f.phantom], ['已测最高值', f.best]]);
  const shown = [0, 2, 4, 8];
  const built = (f) => {
    const m = f.counts.match(/累计 (\d+) 个构建体/);
    if (!m) throw new Error('图 6 状态文字里找不到累计构建体数：' + f.counts);
    return `累计 ${m[1]} 个构建体`;
  };
  std({
    id: 'fig6-1', figNo: 6, no: '图 6', kicker: F6.kicker, part: '1/3', title: F6.title, dek: dek6, tag: '二维示意模型',
    body: `<div class="sc-film">${shown.map((w) => `<figure><div class="wk">第 ${w} 周<small>${w === 0 ? '只有历史数据' : built(frames[w])}</small></div>${mapSvg({ model: frames[w].model, marks: frames[w].marks, fresh: frames[w].fresh, k: 1.7, lw: 1.45 })}${six(frames[w])}</figure>`).join('')}</div>${legend(f6legend)}`,
    alt: shown.map((w) => `第 ${w} 周：盲区排序 ${frames[w].blind}，假高地占比 ${frames[w].phantom}，已测最高值 ${frames[w].best}`).join('；') + '。',
  });

  const T = (x, y, s, o = '') => `<text x="${x}" y="${y}" style="font-size:13px;fill:#5e5a54" ${o}>${s}</text>`;
  const bands = data.band.band;
  const RANGE = { blind: [-0.4, 1], phantom: [0, 1], best: [0.4, 1] };
  const weekly = (metric) => {
    const W = 484, H = 150, m = { l: 42, r: 52, t: 10, b: 24 };
    const [lo, hi] = RANGE[metric];
    const sx = (w) => m.l + (w / 8) * (W - m.l - m.r);
    const sy = (v) => H - m.b - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (H - m.t - m.b);
    const num = (s) => (metric === 'phantom' ? parseFloat(s) / 100 : parseFloat(s));
    const fmt = (v) => (metric === 'phantom' ? `${Math.round(v * 100)}%` : v.toFixed(1));
    const ref = bands['0.4'][metric];
    const rnd = bands.random[metric];
    const live = frames.map((f) => num(f[metric]));
    const ticks = metric === 'best' ? [0.4, 0.7, 1] : [0, 0.5, 1];
    const up = ref.map((r, i) => `${sx(i)},${sy(r[2])}`);
    const dn = ref.map((r, i) => `${sx(i)},${sy(r[0])}`).reverse();
    return `<svg viewBox="0 0 ${W} ${H}">${ticks.map((v) => `<line x1="${m.l}" x2="${W - m.r}" y1="${sy(v)}" y2="${sy(v)}" stroke="rgba(13,11,11,.14)"/>${T(m.l - 8, sy(v) + 4.5, fmt(v), 'text-anchor="end"')}`).join('')}${live.map((_, i) => T(sx(i), H - 6, i, 'text-anchor="middle"')).join('')}${T(W - m.r + 12, H - 6, '周')}<polygon points="${up.concat(dn).join(' ')}" fill="#0d0b0b" opacity=".13"/><polyline points="${rnd.map((r, i) => `${sx(i)},${sy(r[1])}`).join(' ')}" fill="none" stroke="#0d0b0b" stroke-width="1.4" stroke-dasharray="4 3"/><line x1="${sx(0)}" x2="${sx(8)}" y1="${sy(live[0])}" y2="${sy(live[0])}" stroke="#0d0b0b" stroke-width="1.8" stroke-dasharray="1 4" stroke-linecap="round"/><polyline points="${live.map((v, i) => `${sx(i)},${sy(v)}`).join(' ')}" fill="none" stroke="#0d0b0b" stroke-width="2.4" stroke-linejoin="round"/>${live.map((v, i) => `<circle cx="${sx(i)}" cy="${sy(v)}" r="${i === 8 ? 5.5 : 3}" fill="${i === 8 ? '#e7141b' : '#0d0b0b'}"/>`).join('')}<text x="${W - m.r + 10}" y="${sy(live[8]) + 5}" style="font-size:15px;font-weight:700;fill:#0d0b0b">${frames[8][metric]}</text></svg>`;
  };
  const weeklyLegend = [
    '<svg width="24" height="10"><line x1="0" y1="5" x2="24" y2="5" stroke="#0d0b0b" stroke-width="2.4"></line></svg>当前地形',
    '<svg width="24" height="12"><rect x="0" y="0" width="24" height="12" fill="#0d0b0b" opacity="0.13"></rect></svg>200 组地形的四分位区间',
    '<svg width="24" height="10"><line x1="0" y1="5" x2="24" y2="5" stroke="#0d0b0b" stroke-width="1.4" stroke-dasharray="4 3"></line></svg>随机采样（中位数）',
    '<svg width="24" height="10"><line x1="1" y1="5" x2="23" y2="5" stroke="#0d0b0b" stroke-width="1.8" stroke-dasharray="1 4" stroke-linecap="round"></line></svg>只用历史数据、不再测',
  ];
  std({
    id: 'fig6-2', figNo: 6, no: '图 6', kicker: '逐周指标', part: '2/3', title: '同一组地形上，八周里三项指标的变化', dek: '探索占比固定为 40%。', tag: '二维示意模型', footnote: `${drawerNote('地形为随机生成')}${drawerNote('高斯过程回归')}`,
    body: `<div class="sc-plot"><h4>盲区排序<small>越高越好</small></h4>${weekly('blind')}</div><div class="sc-plot"><h4>假高地占比<small>越低越好</small></h4>${weekly('phantom')}</div><div class="sc-plot"><h4>已测最高值<small>越高越好</small></h4>${weekly('best')}</div>${legend(weeklyLegend)}<div class="sc-callout"><b>盲区排序</b>：远离历史采样区处，模型预测与真值的 Spearman 相关。<b>假高地</b>：模型误判为有效的区域占其预测有效总面积的比例。</div>`,
    alt: `八周变化：盲区排序从 ${frames[0].blind} 到 ${frames[8].blind}，假高地占比从 ${frames[0].phantom} 到 ${frames[8].phantom}，已测最高值从 ${frames[0].best} 到 ${frames[8].best}。`,
  });

  const week8 = data.report.engine.week8;
  const shares = ['0', '0.1', '0.2', '0.3', '0.4', '0.5', '0.6', '0.7', '0.8', '0.9', '1'];
  const sweep = (metric) => {
    const W = 484, H = 144, m = { l: 42, r: 16, t: 20, b: 24 };
    const sx = (s) => m.l + s * (W - m.l - m.r);
    const sy = (v) => H - m.b - v * (H - m.t - m.b);
    const fmt = (v) => (metric === 'phantom' ? `${Math.round(v * 100)}%` : v.toFixed(2));
    const rnd = week8.random[metric];
    const frozen = bands['0.4'][metric][0][1];
    const vals = shares.map((s) => [Number(s), week8[s][metric]]);
    const label = new Set([0, 0.4, 1]);
    return `<svg viewBox="0 0 ${W} ${H}"><rect x="${sx(0.3)}" y="${m.t}" width="${sx(0.5) - sx(0.3)}" height="${H - m.t - m.b}" fill="#ddd6c4" opacity=".75"/>${[0, 0.5, 1].map((v) => `<line x1="${m.l}" x2="${W - m.r}" y1="${sy(v)}" y2="${sy(v)}" stroke="rgba(13,11,11,.14)"/>${T(m.l - 8, sy(v) + 4.5, metric === 'phantom' ? `${v * 100}%` : v.toFixed(1), 'text-anchor="end"')}`).join('')}${[0, 0.2, 0.4, 0.6, 0.8, 1].map((s) => T(sx(s), H - 6, `${s * 100}%`, `text-anchor="${s === 1 ? 'end' : 'middle'}"`)).join('')}<line x1="${sx(0)}" x2="${sx(1)}" y1="${sy(rnd)}" y2="${sy(rnd)}" stroke="#0d0b0b" stroke-width="1.4" stroke-dasharray="4 3"/><line x1="${sx(0)}" x2="${sx(1)}" y1="${sy(frozen)}" y2="${sy(frozen)}" stroke="#0d0b0b" stroke-width="1.8" stroke-dasharray="1 4" stroke-linecap="round"/><text x="${sx(1)}" y="${metric === 'best' ? sy(frozen) + 16 : sy(frozen) - 6}" text-anchor="end" style="font-size:13px;fill:#43403c">只有历史数据 ${fmt(frozen)}</text><polyline points="${vals.map(([s, v]) => `${sx(s)},${sy(v)}`).join(' ')}" fill="none" stroke="#0d0b0b" stroke-width="2.4" stroke-linejoin="round"/>${vals.map(([s, v]) => `<circle cx="${sx(s)}" cy="${sy(v)}" r="${label.has(s) ? 4.5 : 3}" fill="#0d0b0b"/>${label.has(s) ? `<text x="${sx(s)}" y="${metric === 'phantom' ? sy(v) - 9 : sy(v) - 9}" text-anchor="${s === 0 ? 'start' : s === 1 ? 'end' : 'middle'}" style="font-size:14px;font-weight:700;fill:#0d0b0b;paint-order:stroke;stroke:#f7f7f2;stroke-width:4px">${fmt(v)}</text>` : ''}`).join('')}</svg>`;
  };
  const sweepLegend = [
    '<svg width="24" height="10"><line x1="0" y1="5" x2="24" y2="5" stroke="#0d0b0b" stroke-width="2.4"></line></svg>主动选点，按探索占比',
    '<svg width="24" height="10"><line x1="0" y1="5" x2="24" y2="5" stroke="#0d0b0b" stroke-width="1.4" stroke-dasharray="4 3"></line></svg>随机撒点',
    '<svg width="24" height="10"><line x1="1" y1="5" x2="23" y2="5" stroke="#0d0b0b" stroke-width="1.8" stroke-dasharray="1 4" stroke-linecap="round"></line></svg>只有第 0 周的历史数据，不再测',
    '<svg width="24" height="12"><rect x="0" y="0" width="24" height="12" fill="#ddd6c4"></rect></svg>经验区间 30%–50%',
  ];
  std({
    id: 'fig6-3', figNo: 6, no: '图 6', kicker: '不同探索占比', part: '3/3', title: '探索占比提高，盲区排序持续上升；最优变体到接近 100% 才下降', dek: '横轴为投向探索的通量比例（0% 全押预测最好处，100% 全部探索）。纵轴是 200 组随机地形（种子 1000–1199）第 8 周的中位数。', tag: '二维示意模型',
    body: `<div class="sc-plot"><h4>盲区排序<small>越高越好</small></h4>${sweep('blind')}</div><div class="sc-plot"><h4>假高地占比<small>越低越好</small></h4>${sweep('phantom')}</div><div class="sc-plot"><h4>找到的最优变体<small>越高越好</small></h4>${sweep('best')}</div>${legend(sweepLegend)}<ul class="sc-notes"><li>${drawerNote('均匀随机采样')}</li><li>${drawerNote('先验假设')}</li><li>${drawerNote('校准存在孔位成本')}</li><li>${drawerNote('噪声加倍')}</li></ul>`,
    alt: `第 8 周中位数：探索占比 0%、40%、100% 时，盲区排序 ${week8['0'].blind.toFixed(2)}、${week8['0.4'].blind.toFixed(2)}、${week8['1'].blind.toFixed(2)}；最优变体 ${week8['0'].best.toFixed(2)}、${week8['0.4'].best.toFixed(2)}、${week8['1'].best.toFixed(2)}。随机撒点的盲区排序 ${week8.random.blind.toFixed(2)}，最优变体 ${week8.random.best.toFixed(2)}。`,
  });

  /* ---- 图 7 ---- */
  std({
    id: 'fig7', figNo: 7, no: '图 7', kicker: F7.kicker, title: F7.title, dek: F7.dek, footnote: noteOf(F7).replace('详见图后正文分析', '见图后正文'),
    body: `<ul class="sc-vaults">${vaults.map((v) => `<li class="sc-vault"><h4>${v.name}${v.lock.replace(/width="22" height="22"/, 'width="18" height="18"')}</h4><div class="sub">${v.sub}</div>${v.thumb}<div class="items">${v.items.map((i) => `<span>${i}</span>`).join('')}</div><div class="tag">${v.tag}</div></li>`).join('')}</ul><div class="sc-text" style="font-size:14.5px">${f7.say.vault}</div><div class="sc-wall"><div class="dirs"><span>${f7.down}</span><span>${f7.up}</span></div><div class="line">${f7.line}</div></div><div class="sc-factory"><div class="lab">${f7.factory}</div><section class="sc-block"><h4>${f7.shared.name}<small>${f7.shared.sub}</small></h4><ul class="chips">${f7.shared.chips.map((c) => `<li>${c}</li>`).join('')}</ul><div class="say">${f7.say.shared}</div></section><section class="sc-block"><h4>${f7.process.name}<small>${f7.process.sub}</small></h4><ul class="sc-cards">${f7.process.cards.map((c) => `<li class="${c.low ? 'low' : ''}"><span class="n">${c.name}</span><span class="t">${c.tag}</span></li>`).join('')}</ul><div class="say">${f7.say.process}</div></section></div><div class="sc-callout">${f7.say.all}</div>`,
    alt: `${f7.say.all.replace(/<[^>]+>/g, '')} 竞争前共性层：${f7.shared.chips.join('、')}。工艺与校准：${f7.process.cards.map((c) => `${c.name}（${c.tag}）`).join('、')}。`,
  });

  sheet(sla, 'sla');
  plate('plate-5');

  /* ---- 图 8 ---- */
  const dek8 = swap(swap(F8.dek, '左侧表型', '上半部分的表型'), '右侧领域', '下半部分的领域');
  const list = (items) => `<ul>${items.map(([n, note]) => `<li>${n}${note ? `<small>${note}</small>` : ''}</li>`).join('')}</ul>`;
  std({
    id: 'fig8', figNo: 8, no: '图 8', kicker: F8.kicker, title: F8.title, dek: dek8, footnote: noteOf(F8),
    body: `<div class="sc-front"><section class="sc-land"><h4>${f8.land.title}</h4><div class="sub">${f8.land.sub}</div>${list(f8.land.items)}</section><div class="sc-line">${f8.line}</div><section class="sc-terra"><h4>${f8.terra.title}</h4><div class="sub">${f8.terra.sub}</div>${list(f8.terra.items)}${f8.todo ? `<div class="do">${f8.todo}</div>` : ''}</section></div>`,
    alt: `${f8.land.title}：${f8.land.items.map((i) => i[0]).join('、')}。${f8.terra.title}：${f8.terra.items.map((i) => i[0]).join('、')}。`,
  });

  plate('closing');

  /* ------------------------------------------------ 5. 封面 */
  const hero = '/images/essays/bio-data-as-a-product/';
  const cover = ({ id, w, h, img, size, pos, panel, h1, sub = true, title = meta.title }) =>
    card({
      id,
      group: 'cover',
      cls: 'sc-cover',
      alt: `${meta.title}：${meta.subtitle}`,
      style: `width:${w}px;height:${h}px;background-image:url(${hero}${img});background-size:${size};background-position:${pos}`,
      html: `<div class="panel" style="${panel}"><div class="series">${meta.series.replace(/^系列专题：/, '')}</div><h1 style="${h1}">${title}</h1>${sub ? `<div class="sub">${phrase(meta.subtitle)}</div>` : ''}<div class="by"><span>RG-023</span><span>mengfankang.com</span></div></div>`,
    });
  cover({ id: 'cover-wechat-2.35x1', w: 900, h: 383, img: 'hero-wide.webp', size: '900px auto', pos: 'left top', panel: 'right:28px;top:34px;bottom:34px;width:440px;padding:24px 30px', h1: 'font-size:40px;white-space:nowrap' });
  cover({ id: 'cover-wechat-1x1', w: 540, h: 540, img: 'hero-tall.webp', size: '540px auto', pos: 'left top', panel: 'right:22px;bottom:22px;width:300px;padding:22px 24px', h1: 'font-size:40px;line-height:1.35', sub: false, title: meta.title.replace('做成', '<br>做成') });
  cover({ id: 'cover-x-5x2', w: 750, h: 300, img: 'hero-wide.webp', size: '750px auto', pos: 'left top', panel: 'right:22px;top:24px;bottom:24px;width:388px;padding:18px 24px', h1: 'font-size:34px;white-space:nowrap' });
  cover({ id: 'cover-x-16x9', w: 800, h: 450, img: 'hero-wide.webp', size: '900px auto', pos: 'left center', panel: 'right:30px;top:66px;bottom:66px;width:420px;padding:28px 32px', h1: 'font-size:38px;white-space:nowrap' });

  /* ------------------------------------------------ 6. 图 6 的动图帧 */
  frames.forEach((f, w) => {
    card({
      id: `gif-${w}`,
      group: 'gif',
      alt: '',
      html: `<div class="sc-frame"><div class="wk">第 ${w} 周<small>探索占比 40% · 二维示意模型</small></div><div class="sc-weekbar">${Array.from({ length: 8 }, (_, i) => `<span class="${i < w ? 'on' : ''}"></span>`).join('')}</div>${mapSvg({ model: f.model, marks: f.marks, fresh: f.fresh, k: 1.2, lw: 1.1 })}${six(f)}${legend(f6legend)}</div>${foot()}`,
    });
  });

  /* ------------------------------------------------ 7. 等字体和图片 */
  const glyphs = root.textContent;
  const faces = ['400 16px "Noto Sans SC"', '500 16px "Noto Sans SC"', '600 16px "Noto Sans SC"', '700 16px "Noto Sans SC"', '600 26px "Noto Serif SC"', '700 26px "Noto Serif SC"', '400 14px "IBM Plex Mono"', '500 14px "IBM Plex Mono"', '600 14px "IBM Plex Mono"', '600 24px "Space Grotesk"', '700 24px "Space Grotesk"'];
  const loaded = await Promise.all(faces.map((f) => document.fonts.load(f, glyphs).then((r) => [f, r.length])));
  await document.fonts.ready;
  const missingFonts = loaded.filter(([f, n]) => n === 0 && /Noto/.test(f)).map(([f]) => f);
  await Promise.all($$('img', root).map((i) => i.decode()));
  await Promise.all(
    cards
      .filter((c) => c.group === 'cover')
      .map((c) => {
        const url = $(`[data-card="${c.id}"]`).style.backgroundImage.slice(5, -2);
        const img = new Image();
        img.src = url;
        return img.decode();
      }),
  );
  await sleep(600);

  const squash = (s) => s.replace(/\s+/g, '');
  const missing = {};
  for (const [no, list] of Object.entries(sources)) {
    const have = squash(cards.filter((c) => c.fig === Number(no)).map((c) => $(`[data-card="${c.id}"]`).textContent).join(''));
    const gone = list.filter((t) => !have.includes(t));
    if (gone.length) missing[no] = gone;
  }
  const leftovers = cards.flatMap((c) => {
    const hit = $(`[data-card="${c.id}"]`).textContent.match(/点击|点选|切换|滚动|拖动|上方按钮|下方比例|调节下方|逐步展开|左侧|右侧(?!是开头)/g);
    return hit ? [`${c.id}: ${hit.join('、')}`] : [];
  });

  return { cards, article: { ...meta, blocks, refs }, missingFonts, missing, leftovers };
};
