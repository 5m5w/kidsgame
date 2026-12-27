// 冒煙測試：每個遊戲用平板橫向、直向開啟，點第一個等級或模式，檢查沒有 JavaScript 錯誤。
// 用法：npm install && npx playwright install chromium && npm test
import { chromium } from 'playwright';
import { readdirSync, readFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const games = readdirSync(resolve(root, 'games')).filter(f => f.endsWith('.html'));
const sizes = [[1180, 820], [1024, 768], [820, 1180]];
mkdirSync(resolve(root, 'tests/shots'), { recursive: true });

const browser = await chromium.launch();
let failed = 0;
for (const g of games) {
  for (const [w, h] of sizes) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(pathToFileURL(resolve(root, 'games', g)).href);
    await page.waitForTimeout(400);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    const first = await page.$('.lv, .mode, [data-l="0"]');
    if (first) { await first.click(); await page.waitForTimeout(1500); }
    const name = g.replace('.html', '');
    await page.screenshot({ path: resolve(root, `tests/shots/${name}-${w}x${h}.png`) });
    const ok = errors.length === 0 && !scroll;
    if (!ok) failed++;
    console.log(`${ok ? '✓' : '✗'} ${g} ${w}x${h}${scroll ? ' 有橫向捲軸' : ''}${errors.length ? ' 錯誤：' + errors.join(' | ') : ''}`);
    await page.close();
  }
}
// 選單首頁：每個遊戲剛好出現一次、連結都存在；選單和每個分類都一個畫面放得下、可點的目標至少 90px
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
  const report = async name => {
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
  await report('home');
  for (const id of await page.$$eval('.arch', a => a.map(e => e.getAttribute('href').slice(1)))) {
    await page.click(`.arch[href="#${id}"]`);
    await page.waitForSelector('#room-' + id, { timeout: 2000 }).catch(() => bad.push('點了沒有打開'));
    await report(id);
    await page.waitForTimeout(650); // 剛換畫面時不收點擊
    await page.click(`#room-${id} .btn[href="#home"]`);
    await page.waitForSelector('#home', { timeout: 2000 }).catch(() => bad.push('回不了選單'));
    await page.waitForTimeout(650);
  }
  // 連點兩下拱門：要停在分類裡，不能直接跳進遊戲或別的分類
  for (const id of ['math', 'english', 'logic', 'action', 'life']) {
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
await browser.close();
process.exit(failed ? 1 : 0);
