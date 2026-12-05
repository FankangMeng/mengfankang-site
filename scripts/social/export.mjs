/**
 * 把《把生物数据做成产品》的交互图导出成社交平台用的静态图，并生成公众号 / X 发布稿。
 *
 *   npm run social:daap
 *   npm run social:daap -- --out /path/to/dir
 *
 * 做法：在临时目录里构建一份网站副本（不碰正在运行的 dev 服务器和 .astro 缓存），
 * 用无头 Chrome 打开文章页，注入 cards.browser.js 读出各图内容并重排，逐张截图。
 * 需要本机装有 Google Chrome、ffmpeg 和 uv；字体走页面里的 Google Fonts，需要联网。
 */
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile, readdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SITE = resolve(HERE, '../..');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const OUT = resolve(arg('--out', join(SITE, '../blogs/02_data_as_product/social')));
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SLUG = 'bio-data-as-a-product';
const ORIGIN = 'https://mengfankang.com';

/** 正文里提到网页交互的句子，静态版改写。原句改了会报错，提醒同步这里。 */
const BODY_SWAPS = [
  [
    '下方的互动模拟将这一按周推进的闭环放进了同一幅二维地形中，你可以调节探索通量的占比，直观观察不同采样策略下模型认知与批次校准的演变过程。',
    '下面三张图把这一按周推进的闭环放进了同一幅二维地形中：模型认知如何逐周演变，以及探索通量的占比不同时，第 8 周的结果有何差别。',
  ],
];

const SOCIAL_PLATES = ['plate-1', 'plate-2', 'plate-3', 'plate-4', 'plate-5'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('·', ...a);

/* ------------------------------------------------------------ 构建与静态服务 */
async function buildCopy(work) {
  const copy = join(work, 'site');
  const skip = new Set(['node_modules', 'dist', '.astro', '.wrangler', '.git']);
  await cp(SITE, copy, { recursive: true, filter: (src) => !skip.has(relative(SITE, src).split('/')[0]) });
  // 依赖要真实地放在副本里（软链接会让 Vite 解析到原目录而构建失败）。
  // macOS 上 cp -c 用写时复制，几乎不占时间和空间；其他系统退回普通复制。
  const modules = [join(SITE, 'node_modules'), join(copy, 'node_modules')];
  try {
    execFileSync('cp', ['-Rc', ...modules], { stdio: 'pipe' });
  } catch {
    await cp(...modules, { recursive: true, verbatimSymlinks: true });
  }
  await rm(join(copy, 'node_modules/.vite'), { recursive: true, force: true });
  try {
    execFileSync(process.execPath, [join(copy, 'node_modules/astro/astro.js'), 'build'], { cwd: copy, stdio: 'pipe', env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' } });
  } catch (e) {
    console.error(String(e.stdout), String(e.stderr));
    throw new Error('网站副本构建失败');
  }
  return join(copy, 'dist');
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
function serve(dist) {
  const server = createServer(async (req, res) => {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = join(dist, path);
    if (!file.startsWith(dist)) return res.writeHead(403).end();
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}

/* ------------------------------------------------------------ Chrome (DevTools 协议) */
async function launch(work) {
  const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${join(work, 'chrome')}`, '--hide-scrollbars', '--force-color-profile=srgb', '--no-first-run', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const port = await new Promise((done, fail) => {
    let buf = '';
    const timer = setTimeout(() => fail(new Error('Chrome 没有启动：' + buf.slice(-400))), 20000);
    proc.stderr.on('data', (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
      if (m) {
        clearTimeout(timer);
        done(m[1]);
      }
    });
  });
  let page;
  for (let i = 0; i < 50 && !page; i++) {
    page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
    if (!page) await sleep(100);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, f) => ((ws.onopen = r), (ws.onerror = f)));
  let id = 0;
  const pending = new Map();
  const waiters = [];
  const problems = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      return msg.error ? p.fail(new Error(msg.error.message)) : p.done(msg.result);
    }
    if (msg.method === 'Runtime.exceptionThrown') problems.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
    for (const w of waiters.filter((w) => w.method === msg.method)) {
      waiters.splice(waiters.indexOf(w), 1);
      w.done(msg.params);
    }
  };
  const send = (method, params = {}) => new Promise((done, fail) => (pending.set(++id, { done, fail }), ws.send(JSON.stringify({ id, method, params }))));
  const once = (method) => new Promise((done) => waiters.push({ method, done }));
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  return { send, once, evaluate, problems, close: () => (ws.close(), proc.kill()) };
}

/* ------------------------------------------------------------ 发布稿 */
const esc = (s) => s.replace(/&(?!amp;|lt;|gt;|quot;)/g, '&amp;').replace(/"/g, '&quot;');
const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

function articleHtml({ platform, article, files }) {
  const wechat = platform === 'wechat';
  const links = (html) =>
    html.replace(/<a href="([^"]*)">([\s\S]*?)<\/a>/g, (m, href, text) => {
      if (href.startsWith('#')) return text;
      const url = href.startsWith('/') ? ORIGIN + href : href;
      // 公众号正文不能放站外链接：保留文字，网址在参考来源里以纯文本出现
      if (wechat) return text;
      return `<a href="${url}">${text}</a>`;
    });
  const P = 'margin:0 0 20px;font-size:16px;line-height:1.85;color:#2b2926;letter-spacing:0.3px;';
  const H2 = 'margin:42px 0 18px;padding-left:11px;border-left:4px solid #e7141b;font-size:19px;line-height:1.55;font-weight:700;color:#0d0b0b;';
  const H3 = 'margin:32px 0 14px;font-size:17px;line-height:1.6;font-weight:700;color:#0d0b0b;';
  const LI = 'margin:0 0 10px;font-size:16px;line-height:1.85;color:#2b2926;';
  const image = (f) => `<p class="pic" data-file="${f.file}" style="margin:24px 0;text-align:center;"><img src="${f.path}" alt="${esc(f.alt)}" style="width:100%;height:auto;display:block;"></p>`;
  const out = [];
  for (const b of article.blocks) {
    if (b.type === 'p') out.push(`<p style="${P}">${links(b.html)}</p>`);
    else if (b.type === 'h2') out.push(wechat ? `<h2 style="${H2}">${b.html}</h2>` : `<h2>${b.html}</h2>`);
    else if (b.type === 'h3') out.push(wechat ? `<h3 style="${H3}">${b.html}</h3>` : `<h3>${b.html}</h3>`);
    else if (b.type === 'ul' || b.type === 'ol') out.push(`<${b.type} style="margin:0 0 20px;padding-left:22px;">${b.items.map((i) => `<li style="${LI}">${links(i)}</li>`).join('')}</${b.type}>`);
    else if (b.type === 'summary')
      out.push(
        `<section style="margin:26px 0 30px;padding:16px 16px 2px;background:#f4f3ee;border-top:2px solid #0d0b0b;"><p style="margin:0 0 12px;font-size:14px;font-weight:700;color:#c30f16;letter-spacing:1px;">要点</p>${b.items.map(([l, t]) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.8;color:#43403c;"><strong style="color:#0d0b0b;">${l}</strong><br>${t}</p>`).join('')}</section>`,
      );
    else if (b.type === 'images') for (const f of b.files) out.push(image(f));
  }
  const link = (url) => (wechat ? url : `<a href="${url}">${url}</a>`);
  out.push(`<h2${wechat ? ` style="${H2}"` : ''}>参考来源</h2>`);
  const small = 'margin:0 0 10px;font-size:13px;line-height:1.75;color:#6b675f;word-break:break-all;';
  article.refs.forEach((r, i) => out.push(`<p style="${small}">[${i + 1}] ${links(r)}</p>`));
  out.push(`<p style="${small}">上一篇《生物 AI 的物理经济学》：${link(`${ORIGIN}/essays/bioai-physical-economics`)}</p>`);
  out.push(`<p style="${small}">本文网页版（图件可交互）：${link(`${ORIGIN}/essays/${SLUG}`)}</p>`);

  const label = wechat ? '微信公众号' : 'X Article';
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${article.title} · ${label}发布稿</title>
<style>
body{margin:0;background:#e9e8e2;font-family:-apple-system,"PingFang SC","Noto Sans SC",sans-serif;}
.bar{position:sticky;top:0;background:#0d0b0b;color:#efefe9;padding:10px 16px;display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;font-size:13px;z-index:2;}
.bar button{min-height:36px;padding:0 14px;border:0;background:#efefe9;color:#0d0b0b;font:600 13px/1 inherit;cursor:pointer;}
main{max-width:${wechat ? 677 : 600}px;margin:0 auto;background:#fff;padding:28px 20px 48px;}
main h1{font-size:24px;line-height:1.45;margin:0 0 8px;} main .sub{color:#6b675f;font-size:15px;margin:0 0 24px;line-height:1.7;}
#article h2,#article h3{line-height:1.5;} #article p{line-height:1.85;}
sup{font-size:11px;}
</style></head><body>
<div class="bar"><strong>${label}发布稿</strong><button type="button" id="copy">复制正文（图片处留占位标记）</button><span id="done" role="status">标题、封面单独填写；图片按占位标记里的文件名逐张上传。</span></div>
<main><h1>${article.title}</h1><p class="sub">${article.subtitle}</p><div id="article">
${out.join('\n')}
</div></main>
<script>
document.getElementById('copy').addEventListener('click', () => {
  const clone = document.getElementById('article').cloneNode(true);
  clone.querySelectorAll('p.pic').forEach((p) => {
    p.innerHTML = '【插图 ' + p.dataset.file + '】';
    p.setAttribute('style', 'margin:24px 0;text-align:center;color:#c30f16;font-size:14px;');
  });
  const text = Array.from(clone.children).map((c) => c.innerText || c.textContent).join('\\n\\n');
  const onCopy = (e) => { e.clipboardData.setData('text/html', clone.innerHTML); e.clipboardData.setData('text/plain', text); e.preventDefault(); };
  document.addEventListener('copy', onCopy, { once: true });
  const ok = document.execCommand('copy');
  document.getElementById('done').textContent = ok ? '已复制。粘贴到编辑器后，把每个【插图 …】换成对应图片。' : '复制失败，请手动全选正文。';
});
</script>
</body></html>
`;
}

function readme({ article, files, covers, gif, missingFonts }) {
  let section = '开头';
  const rows = [];
  for (const b of article.blocks) {
    if (b.type === 'h2' || b.type === 'h3') section = plain(b.html);
    if (b.type === 'images') for (const f of b.files) rows.push({ ...f, section });
  }
  return `# 《${article.title}》社交平台发布包

由 \`website/scripts/social/export.mjs\` 生成（\`npm run social:daap\`）。网页文案改动后重新运行即可同步，不要手改这里的文件。

## 目录

- \`images/\`：正文插图 ${files.length} 张，宽 1080px 的 PNG，文件名前缀就是在文中出现的顺序
- \`covers/\`：封面
- \`gif/\`：图 6 的逐周动图，可替换或补充静态的图 6-1
- \`wechat.html\`：公众号发布稿。浏览器打开，点“复制正文”，粘进公众号编辑器，再按占位标记上传图片
- \`x-article.html\`：X Article 发布稿，用法相同，保留超链接

## 封面

| 文件 | 尺寸 | 用途 |
|---|---|---|
${covers.map((c) => `| \`covers/${c.file}\` | ${c.px} | ${c.use} |`).join('\n')}

公众号的“阅读原文”可以填 ${ORIGIN}/essays/${SLUG} ，读者能跳到可交互版本。

## 插图清单（按出现顺序）

| 文件 | 像素 | 所在小节 |
|---|---|---|
${rows.map((r) => `| \`images/${r.file}\` | ${r.px} | ${r.section} |`).join('\n')}
${gif ? `\n动图：\`gif/${gif.file}\`（${gif.px}，${gif.kb} KB，第 0–8 周）。\n` : ''}
## 替代文本

X 上传图片时可以逐张填写 ALT；公众号可忽略。

${rows.map((r) => `**${r.file}**\n\n${plain(r.alt)}\n`).join('\n')}
## 静态版相对网页版的改写

- 图 1、2、3、5、6 的导语去掉了“点击 / 切换 / 滚动 / 调节”类说明；图 8 的“左侧 / 右侧”改为“上半部分 / 下半部分”
- 图 3 拆成三张，图 6 把滑块换成了“逐周”和“不同探索占比”两张图
${BODY_SWAPS.map(([a, b]) => `- 正文一句改写：\n  - 原：${a}\n  - 改：${b}`).join('\n')}
${missingFonts.length ? `\n> 注意：本次导出时这些字体没有加载成功，已用系统字体替代：${missingFonts.join('、')}\n` : ''}`;
}

/* ------------------------------------------------------------ 主流程 */
const work = await mkdtemp(join(tmpdir(), 'daap-social-'));
let server, chrome;
try {
  log('构建网站副本');
  const dist = await buildCopy(work);
  log('渲染章首图的静态版画幅');
  execFileSync('uv', ['run', '--quiet', join(SITE, 'scripts/art/render_terrain.py'), '--social', join(dist, 'social-plates')], { cwd: SITE, stdio: 'pipe' });
  server = await serve(dist);
  chrome = await launch(work);
  const { send, once, evaluate } = chrome;
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 1000, deviceScaleFactor: 2, mobile: false });
  const loaded = once('Page.loadEventFired');
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/essays/${SLUG}/` });
  await loaded;
  await evaluate('document.fonts.ready.then(() => 1)');
  await sleep(500);

  log('在页面里读取内容并排版');
  const css = await readFile(join(HERE, 'cards.css'), 'utf8');
  await evaluate(`(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(css)}; document.head.append(s); })()`);
  await evaluate((await readFile(join(HERE, 'cards.browser.js'), 'utf8')) + '\n;1');
  const data = {
    band: JSON.parse(await readFile(join(SITE, 'src/data/daap/engine-band.json'), 'utf8')),
    report: JSON.parse(await readFile(join(SITE, 'src/data/daap/sweep-report.json'), 'utf8')),
    bodySwaps: BODY_SWAPS,
    plates: SOCIAL_PLATES,
  };
  const { cards, article, missingFonts, missing, leftovers } = await evaluate(`window.__socialCompose(${JSON.stringify(data)})`);
  if (leftovers.length) console.warn('静态图里还有交互类措辞：', leftovers);
  if (process.argv.includes('--coverage')) console.log(JSON.stringify(missing, null, 1));
  if (chrome.problems.length) console.warn('页面报错：', chrome.problems);
  if (missingFonts.length) console.warn('字体未加载：', missingFonts);

  for (const d of ['images', 'covers', 'gif']) await rm(join(OUT, d), { recursive: true, force: true });
  for (const d of ['images', 'covers', 'gif']) await mkdir(join(OUT, d), { recursive: true });
  const frameDir = join(work, 'frames');
  await mkdir(frameDir);

  const COVER_USE = {
    'cover-wechat-2.35x1': '公众号头条封面（2.35:1）',
    'cover-wechat-1x1': '公众号次条 / 转发缩略图（1:1）',
    'cover-x-5x2': 'X Article 题图（5:2，尺寸请以编辑器提示为准）',
    'cover-x-16x9': 'X 帖子配图（16:9）',
  };
  const files = [];
  const covers = [];
  let n = 0;
  for (const c of cards) {
    const box = await evaluate(`(() => { const r = document.querySelector('[data-card="${c.id}"]').getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: Math.ceil(r.height) }; })()`);
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...box, scale: 1 } });
    const png = Buffer.from(shot.data, 'base64');
    const px = `${png.readUInt32BE(16)}×${png.readUInt32BE(20)}`;
    if (c.group === 'article') {
      const file = `${String(++n).padStart(2, '0')}_${c.id}.png`;
      await writeFile(join(OUT, 'images', file), png);
      files.push({ ...c, file, px, path: `images/${file}` });
    } else if (c.group === 'cover') {
      const file = `${c.id}.png`;
      await writeFile(join(OUT, 'covers', file), png);
      covers.push({ file, px, use: COVER_USE[c.id] });
    } else await writeFile(join(frameDir, `${c.id}.png`), png);
  }
  log(`截图完成：正文 ${files.length} 张，封面 ${covers.length} 张`);

  // 动图：每周停 0.9 秒，最后一周停 3 秒
  const list = Array.from({ length: 9 }, (_, w) => `file 'gif-${w}.png'\nduration ${w === 0 ? 1.4 : w === 8 ? 3 : 0.9}`).join('\n') + `\nfile 'gif-8.png'\n`;
  await writeFile(join(frameDir, 'list.txt'), list);
  const gifPath = join(OUT, 'gif/fig6-engine.gif');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(frameDir, 'list.txt'), '-vf', 'scale=720:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4', '-fps_mode', 'vfr', '-loop', '0', gifPath]);
  const gifBytes = await readFile(gifPath);
  const gif = { file: 'fig6-engine.gif', px: `${gifBytes.readUInt16LE(6)}×${gifBytes.readUInt16LE(8)}`, kb: Math.round(gifBytes.length / 1024) };

  // 把插图挂回正文位置
  const byFig = (no) => files.filter((f) => f.fig === no);
  const byId = (id) => files.find((f) => f.id === id);
  for (const b of article.blocks) {
    if (b.type !== 'images') continue;
    b.files = b.fig ? byFig(b.fig) : b.keys.map(byId);
    if (!b.files.length || b.files.some((f) => !f)) throw new Error('正文里有图没有对应的静态版：' + JSON.stringify(b.keys ?? b.fig));
  }
  const placed = new Set(article.blocks.flatMap((b) => b.files ?? []).map((f) => f.file));
  const orphan = files.filter((f) => !placed.has(f.file));
  if (orphan.length) throw new Error('有静态图没放进正文：' + orphan.map((f) => f.file).join(', '));
  const order = article.blocks.flatMap((b) => b.files ?? []).map((f) => f.file);
  if (order.join() !== [...order].sort().join()) throw new Error('图片编号与在文中出现的顺序不一致：' + order.join(' '));

  await writeFile(join(OUT, 'wechat.html'), articleHtml({ platform: 'wechat', article, files }));
  await writeFile(join(OUT, 'x-article.html'), articleHtml({ platform: 'x', article, files }));
  await writeFile(join(OUT, 'README.md'), readme({ article, files, covers, gif, missingFonts }));
  let total = 0;
  for (const f of await readdir(join(OUT, 'images'))) total += (await stat(join(OUT, 'images', f))).size;
  log(`图片合计 ${(total / 1048576).toFixed(1)} MB，动图 ${gif.kb} KB`);
  log('输出目录', OUT);
} finally {
  chrome?.close();
  server?.close();
  await sleep(300);
  await rm(work, { recursive: true, force: true });
}
