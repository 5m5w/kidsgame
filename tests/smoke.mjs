// 冒煙測試：
// 1. 畫面：每個遊戲用平板橫向、直向開啟，檢查首頁和第一個等級沒有 JavaScript 錯誤、沒有橫向或直向捲軸。
// 2. 再開新局：回首頁後立刻再開新局，舊的計時器不能跑進新局（restart-check.mjs）。
// 3. 實際玩一段龍蛋寶寶（play-dragon-egg.mjs）。
// 4. 網站首頁：每個遊戲都有連結、每個分類都一個畫面放得下。
// 用法：npm install && npx playwright install chromium && npm test
// 只測某幾個遊戲：npm run test:game -- shape-train bear-fruit
import { chromium } from 'playwright';
import { readdirSync, readFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkRestart } from './restart-check.mjs';
import { playDragonEgg } from './play-dragon-egg.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const only = process.argv.slice(2).map(n => n.replace(/\.html$/, ''));
const games = readdirSync(resolve(root, 'games')).filter(f => f.endsWith('.html') && (!only.length || only.includes(f.replace('.html', ''))));
if (!games.length) { console.error('找不到遊戲：' + only.join('、')); process.exit(1); }
const sizes = [[1180, 820], [1024, 768], [820, 1180]];
mkdirSync(resolve(root, 'tests/shots'), { recursive: true });

// 量目前畫面需不需要捲動。遊戲的 body 是 overflow:hidden，內容太長時不會有捲軸、而是被切掉，所以也要量 .screen。
function measure(where) {
  const found = [], root = document.documentElement;
  if (root.scrollWidth > innerWidth) found.push(`${where}有橫向捲軸（多 ${root.scrollWidth - innerWidth}px）`);
  if (root.scrollHeight > innerHeight) found.push(`${where}有直向捲軸（多 ${root.scrollHeight - innerHeight}px）`);
  for (const el of document.querySelectorAll('.screen')) {
    if (!el.clientHeight) continue;
    // 置中的內容太高時會往上、往下各凸出一半，scrollHeight 只算得到下面，所以上面另外量
    const top = el.getBoundingClientRect().top + el.clientTop;
    const above = Math.max(0, ...[...el.children].filter(c => c.offsetHeight).map(c => top - c.getBoundingClientRect().top));
    const more = Math.round(el.scrollHeight - el.clientHeight + above);
    if (more > 1) found.push(`${where}內容太高，${/auto|scroll/.test(getComputedStyle(el).overflowY) ? '要捲動' : '被切掉'}（多 ${more}px）`);
  }
  return found;
}

const browser = await chromium.launch();
let failed = 0;
const report = (name, problems, note = '') => {
  if (problems.length) failed++;
  console.log(`${problems.length ? '✗' : '✓'} ${name}${note}${problems.length > 1 ? problems.map(p => '\n    ' + p).join('') : problems.map(p => ' ' + p).join('')}`);
};

// 大部分時間在等計時器，所以同時開幾個分頁一起測
let running = 0;
const queue = [];
const limit = async job => {
  while (running >= 12) await new Promise(r => queue.push(r));
  running++;
  try { return await job(); } finally { running--; queue.shift()?.(); }
};
console.log('— 畫面');
const views = games.flatMap(g => sizes.map(([w, h]) => ({ g, w, h })));
const seen = await Promise.all(views.map(({ g, w, h }) => limit(async () => {
  const page = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push('錯誤：' + e.message));
  await page.goto(pathToFileURL(resolve(root, 'games', g)).href);
  await page.waitForTimeout(400);
  const problems = await page.evaluate(measure, '首頁');
  if (g !== 'dragon-egg-pet.html') problems.push(...await pictureHome(page, resolve(root, 'games', g)));
  const first = await page.$('.lv, .mode, [data-l="0"]');
  if (first) {
    try {
      await first.click({ timeout: 5000 });
      await page.waitForTimeout(1500);
      problems.push(...await page.evaluate(measure, '遊戲中'));
    } catch { problems.push('第一個等級點不到'); }
  }
  await page.screenshot({ path: resolve(root, `tests/shots/${g.replace('.html', '')}-${w}x${h}.png`) });
  await page.close();
  return [...problems, ...errors];
})));
views.forEach(({ g, w, h }, i) => report(`${g} ${w}x${h}`, seen[i]));

console.log('— 回首頁後立刻再開新局（約一分半鐘）');
const restarts = await Promise.all(games.map(g => checkRestart(browser, resolve(root, 'games', g), limit)
  .catch(e => ({ tested: 0, failures: ['檢查中斷：' + e.message.split('\n')[0]] }))));
games.forEach((g, i) => {
  const r = restarts[i];
  if (r.skipped) console.log(`- ${g} 不檢查：${r.skipped}`);
  else report(g, r.failures, `（測了 ${r.tested} 個時間點）`);
});

const egg = 'dragon-egg-pet.html';
if (games.includes(egg)) {
  console.log('— 實際玩一段');
  report(egg, await playDragonEgg(browser, resolve(root, 'games', egg), resolve(root, 'tests/shots/dragon-egg-pet-play.png')));
}
if (!only.length) await checkIndex();
await browser.close();
console.log(failed ? `\n${failed} 項檢查失敗` : '\n全部通過');
process.exit(failed ? 1 : 0);

// 圖像首頁：孩子不識字，所以每個等級（或玩法）都要有圖，圖比字大；文字說明和設定收在「爸媽」裡；共用的程式和 tools/ 裡的一樣
async function pictureHome(page, file) {
  const bad = [], html = readFileSync(file, 'utf8');
  for (const [tag, src] of [['<style data-home>', 'tools/home.css'], ['<script data-home>', 'tools/home.js']])
    if (!html.includes(`${tag}\n${readFileSync(resolve(root, src), 'utf8').trim()}\n</`)) bad.push(`共用程式和 ${src} 不一樣（執行 node tools/home.mjs --no-pics）`);
  bad.push(...await page.evaluate(() => {
    const out = [], shown = e => e.getBoundingClientRect().width > 0;
    const all = [...document.querySelectorAll('#home .lv, #home .mode, #home .md')].filter(shown);
    const modes = all.filter(e => e.matches('.mode, .md')), need = modes.length ? modes : all;
    const area = e => { const r = e.getBoundingClientRect(); return r.width * r.height; };
    for (const e of need) {
      const c = getComputedStyle(e, '::before'), svg = [...e.querySelectorAll('svg')].reduce((a, s) => a + area(s), 0);
      const pic = c.backgroundImage.includes('data:image') ? parseFloat(c.width) * parseFloat(c.height) : svg;
      if (pic < area(e) * .4) out.push(`「${e.textContent.trim().slice(0, 6)}」沒有圖或圖太小`);
    }
    if (!shown(document.querySelector('#pgBtn'))) out.push('沒有「爸媽」按鈕');
    else { const r = document.querySelector('#pgBtn').getBoundingClientRect(); if (Math.min(r.width, r.height) < 90) out.push('「爸媽」按鈕小於 90px'); }
    return out;
  }));
  await page.click('#pgBtn');
  bad.push(...await page.evaluate(() => {
    const out = [], box = document.querySelector('#pg > div'), r = box.getBoundingClientRect();
    if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth || box.scrollHeight > box.clientHeight + 1) out.push('「爸媽」說明放不下');
    for (const s of ['.tip', '.set', '#voiceBtn', '.x']) if (!box.querySelector(s)?.getBoundingClientRect().width) out.push(`「爸媽」裡沒有 ${s}`);
    return out;
  }));
  await page.click('#pg .x');
  if (await page.isVisible('#pg')) bad.push('「爸媽」關不掉');
  return bad;
}

// 網站首頁：每個遊戲剛好出現一次、連結都存在；選單和每個分類都一個畫面放得下、可點的目標至少 90px
async function checkIndex() {
  console.log('— 網站首頁');
  const links = [...readFileSync(resolve(root, 'index.html'), 'utf8').matchAll(/href="games\/([^"]+)"/g)].map(m => m[1]);
  const diff = [...games.filter(g => !links.includes(g)).map(g => '缺少 ' + g), ...links.filter(l => !games.includes(l)).map(l => '連結不存在 ' + l), ...links.filter((l, i) => links.indexOf(l) !== i).map(l => '重複 ' + l)];
  if (diff.length) failed++;
  console.log(`${diff.length ? '✗' : '✓'} index.html 遊戲連結${diff.length ? '：' + diff.join('、') : ''}`);
  for (const [w, h] of sizes) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: true });
    let bad = [];
    page.on('pageerror', e => bad.push('錯誤 ' + e.message));
    page.on('request', q => { if (!/^(file|data|blob):/.test(q.url())) bad.push('連外部網址 ' + q.url()); });
    await page.goto(pathToFileURL(resolve(root, 'index.html')).href);
    const view = async name => {
      bad.push(...await page.evaluate(() => {
        const out = [], d = document.documentElement;
        if (d.scrollWidth > innerWidth || d.scrollHeight > innerHeight) out.push('需要捲動');
        for (const e of document.querySelectorAll('a, button, h1, h2, b, small, p')) {
          const r = e.getBoundingClientRect(), t = (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 10);
          if (!r.width) continue;
          if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(t + ' 超出畫面');
          if (e.matches('a, button') && Math.min(r.width, r.height) < 90) out.push(t + ' 小於 90px');
        }
        for (const u of document.querySelectorAll('use')) if (!document.querySelector(u.getAttribute('href'))) out.push('缺少圖案 ' + u.getAttribute('href'));
        return [...new Set(out)];
      }));
      await page.screenshot({ path: resolve(root, `tests/shots/index-${name}-${w}x${h}.png`) });
      if (bad.length) failed++;
      console.log(`${bad.length ? '✗' : '✓'} index.html ${name} ${w}x${h}${bad.length ? ' ' + bad.join('、') : ''}`);
      bad = [];
    };
    await view('home');
    for (const id of await page.$$eval('.arch', a => a.map(e => e.getAttribute('href').slice(1)))) {
      await page.click(`.arch[href="#${id}"]`);
      await page.waitForSelector('#room-' + id, { timeout: 2000 }).catch(() => bad.push('點了沒有打開'));
      await view(id);
      await page.waitForTimeout(650); // 剛換畫面時不收點擊
      await page.click(`#room-${id} .btn[href="#home"]`);
      await page.waitForSelector('#home', { timeout: 2000 }).catch(() => bad.push('回不了選單'));
      await page.waitForTimeout(650);
    }
    // 連點兩下拱門：要停在分類裡，不能直接跳進遊戲或別的分類
    for (const id of ['math', 'english', 'logic', 'action', 'life', 'music']) {
      await page.goto(pathToFileURL(resolve(root, 'index.html')).href);
      const b = await page.locator(`.arch[href="#${id}"] .pal`).boundingBox();
      const x = b.x + b.width / 2, y = b.y + b.height / 2;
      await page.mouse.click(x, y); await page.waitForTimeout(200); await page.mouse.click(x, y);
      await page.waitForTimeout(300);
      if (!page.url().endsWith('index.html#' + id)) bad.push(id + ' 連點兩下跳走了');
    }
    if (bad.length) failed++;
    console.log(`${bad.length ? '✗' : '✓'} index.html 連點兩下 ${w}x${h}${bad.length ? ' ' + bad.join('、') : ''}`);
    await page.close();
  }
}
