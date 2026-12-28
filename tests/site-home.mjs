// 回上一層按鈕：每個遊戲 × 三種平板尺寸，從網站首頁進遊戲，再用左上角的按鈕回到這個遊戲的分類。
// 檢查：每個檔案的按鈕一模一樣（只有連結的分類不同）、按得到的範圍至少 90px、不擋到別的東西、玩到一半不出現、連點房子不會離開遊戲、結束卡片時按得到。
import { chromium } from 'playwright';
import { readdirSync, readFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const games = readdirSync(resolve(root, 'games')).filter(f => f.endsWith('.html'));
const sizes = [[1180, 820], [1024, 768], [820, 1180]];
const index = pathToFileURL(resolve(root, 'index.html')).href;
mkdirSync(resolve(root, 'tests/shots'), { recursive: true });
let failed = 0;
const report = (name, bad) => { bad = [...new Set(bad)]; if (bad.length) failed++; console.log(`${bad.length ? '✗' : '✓'} 回上一層按鈕 ${name}${bad.length ? '：' + bad.join('、') : ''}`); };

const block = /<style>\n\/\* 回上一層按鈕[\s\S]*?<\/style>|<a class="site"[\s\S]*?<\/script>/g;
const find = g => readFileSync(resolve(root, 'games', g), 'utf8').match(block) || [];
const same = g => find(g).join().replace(/index\.html#\w+/, 'index.html');
const first = same(games[0]);
for (const g of games) if (find(g).length !== 2 || same(g) !== first) report(g, ['共用的程式和其他遊戲不一樣']);

const layout = page => page.evaluate(() => {
  const bad = [], site = document.querySelector('.site'), v = site.getBoundingClientRect(), a = getComputedStyle(site, '::after');
  if (!v.width) return ['按鈕沒有出現'];
  if (v.left < 0 || v.top < 0) bad.push('按鈕超出畫面');
  if (v.width < 90 || Math.max(v.height, parseFloat(a.height)) < 89.5) bad.push('按得到的範圍小於 90px');
  if (document.elementFromPoint(v.left + v.width / 2, v.top + v.height / 2)?.closest('.site') !== site) bad.push('按鈕被蓋住');
  for (const e of document.querySelectorAll('button, h1, .hero, .chip, .card, .vol')) {
    const r = e.getBoundingClientRect();
    if (!r.width || e.closest('#game') || getComputedStyle(e).visibility === 'hidden') continue;
    if (r.right > v.left && r.left < v.right && r.top < v.bottom && r.bottom > v.top) bad.push('擋到 ' + (e.id || e.className || e.tagName));
  }
  if (document.documentElement.scrollWidth > innerWidth) bad.push('有橫向捲軸');
  return bad;
});

const browser = await chromium.launch();
async function check(g, w, h) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: true });
  page.setDefaultTimeout(8000);
  const bad = [];
  page.on('pageerror', e => bad.push('錯誤 ' + e.message));
  const visible = () => page.isVisible('.site');
  try {
    const card = page.locator(`.game[href="games/${g}"]`);
    await page.goto(index);
    const room = await card.evaluate(e => e.closest('.room').id.slice(5));
    await page.click(`.arch[href="#${room}"]`);
    await page.waitForTimeout(700);
    await card.click();
    await page.waitForSelector('.site');
    await page.waitForTimeout(300);
    bad.push(...await layout(page));
    await page.screenshot({ path: resolve(root, `tests/shots/site-${g.replace('.html', '')}-${w}x${h}.png`) });
    const level = await page.$('.lv, .mode');
    if (level) {
      await level.click();
      await page.waitForTimeout(300);
      if (await visible()) bad.push('玩到一半還看得到');
      await page.evaluate(() => { document.querySelector('#veil').hidden = false; });
      if (!await visible()) bad.push('結束卡片時按不到');
      await page.evaluate(() => { document.querySelector('#veil').hidden = true; });
      // 回遊戲首頁後馬上再點同一個位置，不能離開遊戲
      const b = await page.locator('#game .bar button').first().boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
      await page.mouse.move(x, y); await page.mouse.down();
      if (g === 'tiny-tap.html') await page.waitForTimeout(1300); // 這個遊戲要按住才會回首頁
      await page.mouse.up(); await page.waitForTimeout(150);
      if (!await visible()) bad.push('回不了遊戲首頁');
      for (let i = 0; i < 6; i++) { await page.mouse.click(x, y); await page.waitForTimeout(220); }
      if (!page.url().endsWith(g)) bad.push('連點房子就離開遊戲了');
      await page.waitForTimeout(700);
    }
    await page.click('.site');
    await page.waitForURL(index + '#' + room);
    if (!await page.isVisible('#room-' + room) || !await card.isVisible()) bad.push('沒有回到這個遊戲的分類');
    // 房子就在同一個位置：剛回來時一直連點，要留在分類
    for (let i = 0; i < 5; i++) { await page.click(`#room-${room} .btn[href="#home"]`); await page.waitForTimeout(200); }
    if (!page.url().endsWith('#' + room)) bad.push('連點就跳回網站首頁了');
    await page.waitForTimeout(700);
    await page.click(`#room-${room} .btn[href="#home"]`);
    await page.waitForSelector('#home', { timeout: 2000 }).catch(() => bad.push('從分類回不了網站首頁'));
  } catch (e) { bad.push(e.message.split('\n')[0]); }
  await page.close();
  report(`${g} ${w}x${h}`, bad);
}
// 龍蛋寶寶沒有遊戲首頁，隨時可以離開：剛做的事要存起來，還沒取名的回來要再取
async function dragon() {
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 }, hasTouch: true }), bad = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => bad.push('錯誤 ' + e.message));
  const url = pathToFileURL(resolve(root, 'games/dragon-egg-pet.html')).href;
  try {
    await page.goto(url);
    await page.evaluate(() => { Object.assign(VOL.store(), { stage: 1, stars: 7 }); });
    await page.click('.site'); await page.waitForURL(index + '#life');
    await page.goto(url); await page.waitForTimeout(300);
    if (await page.evaluate(() => VOL.store().stars) !== 7) bad.push('離開後剛做的事不見了');
    if (!await page.isVisible('#nameIn')) bad.push('回來沒有再取名字');
    if (await page.isVisible('.site')) bad.push('視窗打開時還看得到');
  } catch (e) { bad.push(e.message.split('\n')[0]); }
  await page.close(); report('dragon-egg-pet.html 離開前存檔', bad);
}
const jobs = games.flatMap(g => sizes.map(([w, h]) => [g, w, h]));
await Promise.all([1, 2, 3, 4].map(async () => { while (jobs.length) await check(...jobs.shift()); }));
await dragon();
await browser.close();
process.exit(failed ? 1 : 0);
