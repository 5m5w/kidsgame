// 把「圖像首頁」放進每個遊戲（龍蛋寶寶沒有等級，除外），並重拍等級按鈕上的玩法圖片。
// 遊戲畫面改了以後要重拍：node tools/home.mjs            全部
//                          node tools/home.mjs frog-jump  只做一款
//                          node tools/home.mjs --no-pics  只更新共用的 CSS 和 JS，不重拍
// 圖片是真的遊戲畫面（用固定的亂數，所以每次拍都一樣），縮小後用 base64 存在遊戲檔裡，離線也看得到。
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SHOTS } from './shots.mjs';

const at = p => fileURLToPath(new URL(p, import.meta.url));
const css = readFileSync(at('home.css'), 'utf8').trim(), js = readFileSync(at('home.js'), 'utf8').trim();
const args = process.argv.slice(2), noPics = args.includes('--no-pics'), only = args.filter(a => !a.startsWith('--'));
const SKIP = ['dragon-egg-pet'];
const games = readdirSync(at('../games')).map(f => f.replace('.html', '')).filter(g => !SKIP.includes(g) && (!only.length || only.includes(g)));

const A = '<style data-home>\n', B = '<style data-pics>\n', C = '<script data-home>\n';
const cut = (s, from, to) => { const i = s.indexOf(from); return i < 0 ? s : s.slice(0, i) + s.slice(s.indexOf(to, i) + to.length); };
function build(g, pics) {
  const f = at(`../games/${g}.html`);
  let s = readFileSync(f, 'utf8');
  const old = s.includes(B) ? s.slice(s.indexOf(B) + B.length, s.indexOf('\n</style>', s.indexOf(B))) : '';
  s = cut(cut(cut(s, A, '</style>\n'), B, '</style>\n'), C, '</script>\n');
  s = s.replace('</head>', () => `${A}${css}\n</style>\n${B}${pics ?? old}\n</style>\n</head>`);
  s = s.replace('</body>', () => `${C}${js}\n</script>\n</body>`);
  writeFileSync(f, s);
}

const browser = noPics ? null : await chromium.launch();
async function shoot(g) {
  const cfg = SHOTS[g] ?? {};
  if (cfg.none) return cfg.css ?? '';
  const out = [], list = cfg.shots ?? [0, 1, 2].map(l => ({ l }));
  for (const [i, one] of list.entries()) {
    const o = { wait: 3500, w: 800, h: 700, seed: 7, clip: '#game .stage', ...cfg.all, ...one };
    const page = await browser.newPage({ viewport: { width: o.w, height: o.h }, reducedMotion: 'reduce' });
    await page.addInitScript(seed => { let a = seed; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }, o.seed);
    await page.clock.install({ time: new Date('2026-01-10T10:00:00') });
    // 遊戲的變數包在區塊裡，外面拿不到，所以拍照時多放一個可以執行 act 的入口（只在拍照時，不會寫進遊戲檔）
    const url = pathToFileURL(at(`../games/${g}.html`)).href;
    await page.route(url, r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: readFileSync(at(`../games/${g}.html`), 'utf8').replace('let G=null', 'globalThis.actIn=s=>eval(s);let G=null') }));
    await page.goto(url);
    if (o.before) await page.evaluate(o.before);
    await page.evaluate(l => document.querySelectorAll('#home .lv, #home .mode')[l].click(), o.l);
    await page.clock.runFor(o.wait);
    for (const step of [].concat(o.act ?? [])) { await page.evaluate(s => (globalThis.actIn ?? eval)(s), step); await page.clock.runFor(o.after ?? 700); }
    // 上方列、音量按鈕和提示用的外框都不要拍進去
    await page.addStyleTag({ content: `#game .bar,.vol,.site{visibility:hidden!important}.now:not(.hint){box-shadow:none!important}${o.css ?? ''}` });
    await page.clock.runFor(100);
    const b = o.clip === 'full' ? { x: 0, y: o.top ?? 80, width: o.w, height: o.h - (o.top ?? 80) } : await page.locator(o.clip).first().boundingBox();
    // 補成 4:3
    let { x, y, width: w, height: h } = b;
    if (o.crop) { x += w * o.crop[0]; y += h * o.crop[1]; const W = w; w *= o.crop[2]; h = w * .75; }
    else if (w / h > 4 / 3) { const nh = w * .75; y = Math.max(0, y - (nh - h) / 2); h = nh; } else { const nw = h * 4 / 3; x -= (nw - w) / 2; w = nw; }
    x = Math.max(0, Math.min(x, o.w - w)); if (y + h > o.h) y = Math.max(0, o.h - h);
    const png = await page.screenshot({ clip: { x, y, width: Math.min(w, o.w), height: Math.min(h, o.h) } });
    const pic = await page.evaluate(async src => { // 縮小成 520×390 的 webp
      const m = new Image(); m.src = src; await m.decode();
      const c = document.createElement('canvas'); c.width = 520; c.height = 390;
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(m, 0, 0, 520, 390);
      return c.toDataURL('image/webp', .8);
    }, 'data:image/png;base64,' + png.toString('base64'));
    out.push(`${cfg.sel ? cfg.sel[i] : `.home .lv[data-l="${i}"]`}::before{background-image:url(${pic})}`);
    await page.close();
  }
  return (cfg.css ?? '') + (list.length > 3 && !cfg.sel ? ':root{--n:4}\n' : '') + out.join('\n');
}
const queue = [...games];
await Promise.all([1, 2, 3].map(async () => {
  for (let g; g = queue.shift();) try {
    const pics = noPics ? undefined : await shoot(g);
    build(g, pics); console.log('✓', g, pics ? Math.round(pics.length / 1024) + 'KB' : '');
  } catch (e) { process.exitCode = 1; console.log('✗', g, e.message.split('\n')[0]); }
}));
await browser?.close();
