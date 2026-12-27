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
// 選單首頁：每個遊戲都有連結、連結都存在、一個畫面放得下
const links = [...readFileSync(resolve(root, 'index.html'), 'utf8').matchAll(/href="games\/([^"]+)"/g)].map(m => m[1]);
const diff = [...games.filter(g => !links.includes(g)).map(g => '缺少 ' + g), ...links.filter(l => !games.includes(l)).map(l => '連結不存在 ' + l)];
for (const [w, h] of sizes) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: true });
  await page.goto(pathToFileURL(resolve(root, 'index.html')).href);
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight);
  await page.screenshot({ path: resolve(root, `tests/shots/index-${w}x${h}.png`) });
  const ok = !scroll && !diff.length;
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} index.html ${w}x${h}${scroll ? ' 需要捲動' : ''}${diff.length ? ' ' + diff.join('、') : ''}`);
  await page.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
