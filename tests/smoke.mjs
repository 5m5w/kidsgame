// 冒煙測試：
// 1. 畫面：每個遊戲用平板橫向、直向開啟，檢查首頁和第一個等級沒有 JavaScript 錯誤、沒有橫向或直向捲軸。
// 2. 再開新局：回首頁後立刻再開新局，舊的計時器不能跑進新局（restart-check.mjs）。
// 3. 實際玩一段龍蛋寶寶（play-dragon-egg.mjs）。
// 用法：npm install && npx playwright install chromium && npm test
// 只測某幾個遊戲：npm test -- shape-train bear-fruit
import { chromium } from 'playwright';
import { readdirSync, mkdirSync } from 'node:fs';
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

await browser.close();
console.log(failed ? `\n${failed} 項檢查失敗` : '\n全部通過');
process.exit(failed ? 1 : 0);
