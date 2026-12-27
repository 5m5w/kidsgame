// 兔兔整理房間：三種平板尺寸 × 三個等級完整玩一次。
// 檢查：所有東西都在畫面內、可點目標至少 90px、答錯不會卡住、玩完拿到貼紙、回首頁後舊計時器不會跑進新局。
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const url = pathToFileURL(resolve(root, 'games/bunny-tidy.html')).href;
const shots = resolve(root, 'tests/shots');
mkdirSync(shots, { recursive: true });
const sizes = [[1180, 820], [1024, 768], [820, 1180]];
const rounds = [3, 3, 4];

// 量目前畫面：回傳超出畫面或太小的元素
const measure = page => page.evaluate(() => {
  const bad = [];
  for (const s of ['.bar', '.side', '.rug', '.it', '.bx', '.bx .lb', '#held', '.lv', '.set', '.book', '.home h1', '.home .tip'])
    for (const e of document.querySelectorAll(s)) {
      const b = e.getBoundingClientRect();
      if (!b.width) continue;
      if (b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) bad.push(`${s} 超出畫面`);
      if (['.it', '.bx', '.lv'].includes(s) && Math.min(b.width, b.height) < 90) bad.push(`${s} 小於 90px`);
    }
  const rug = document.querySelector('.rug').getBoundingClientRect();
  if (rug.width) for (const e of document.querySelectorAll('.it')) {
    const b = e.getBoundingClientRect();
    if (b.left < rug.left || b.right > rug.right || b.top < rug.top || b.bottom > rug.bottom) bad.push('東西超出地毯');
  }
  return [...new Set(bad)];
});

// 從畫面上的名稱判斷東西該放哪裡（箱子名稱：「紅色」「衣服」或「紅色的衣服」）
const kinds = { 玩具: ['球', '玩具車', '積木', '玩具飛機'], 衣服: ['上衣', '褲子', '裙子', '外套'], 餐具: ['杯子', '碗', '盤子', '湯匙'] };
const fits = (item, box) => {
  const [color, name] = item.split('的');
  return box.replace(/的箱子$/, '').split('的').every(w => w.endsWith('色') ? w === color : kinds[w].includes(name));
};
const labels = (page, sel) => page.$$eval(sel, a => a.map(e => e.getAttribute('aria-label')));

const browser = await chromium.launch();
let failed = 0;
const report = (name, bad) => { if (bad.length) failed++; console.log(`${bad.length ? '✗' : '✓'} ${name}${bad.length ? '：' + [...new Set(bad)].join('、') : ''}`); };

async function open(w, h) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: true });
  page.setDefaultTimeout(8000);
  const bad = [];
  page.on('pageerror', e => bad.push('錯誤 ' + e.message));
  page.on('request', q => { if (!/^(file|data|blob):/.test(q.url())) bad.push('連外部網址 ' + q.url()); });
  await page.clock.install();
  await page.goto(url);
  return { page, bad };
}

async function playLevel(w, h, lv) {
  const { page, bad } = await open(w, h);
  bad.push(...await measure(page));
  if (!lv) await page.screenshot({ path: `${shots}/bunny-tidy-home-${w}x${h}.png` });
  await page.click(`.lv[data-l="${lv}"]`);
  for (let n = 0; n < rounds[lv]; n++) {
    await page.clock.runFor(600);
    bad.push(...await measure(page));
    const boxes = await labels(page, '.bx'), items = await labels(page, '.it');
    const find = boxes.length === 1;
    await page.screenshot({ path: `${shots}/bunny-tidy-lv${lv}-r${n}-${w}x${h}.png` });
    for (let i = 0; i < items.length; i++) {
      const right = boxes.findIndex(b => fits(items[i], b));
      await page.click(`.it[data-i="${i}"]`);
      if (!find) {
        if (i === 0) { // 先故意答錯兩次：箱子要出現提示，東西還在手上
          for (const _ of [1, 2]) await page.click(`.bx[data-i="${(right + 1) % boxes.length}"]`);
          if (!await page.$(`.bx.hint[data-i="${right}"]`)) bad.push('答錯兩次沒有提示');
          if (!await page.$('#held.full')) bad.push('答錯後東西不見了');
        }
        await page.click(`.bx[data-i="${right}"]`);
      }
      if (right >= 0) await page.waitForFunction(() => !document.querySelector('.flyer'));
      await page.clock.runFor(100);
    }
    bad.push(...await measure(page));
    const on = await page.$$eval('.dots i.on', a => a.length);
    if (on !== n + 1) bad.push(`第 ${n + 1} 輪沒有完成`);
    if (n === rounds[lv] - 1) await page.screenshot({ path: `${shots}/bunny-tidy-lv${lv}-done-${w}x${h}.png` });
    await page.clock.runFor(15000);
  }
  if (!await page.isVisible('#veil')) bad.push('沒有結束卡片');
  await page.screenshot({ path: `${shots}/bunny-tidy-lv${lv}-end-${w}x${h}.png` });
  await page.click('#toHome');
  if (await page.$$eval('#stk svg', a => a.length) !== 1) bad.push('貼紙沒有存進貼紙簿');
  report(`bunny-tidy ${w}x${h} 等級 ${lv + 1}`, bad);
  await page.close();
}

// 幼幼班的「自動拿下一個」不能跑進新局
async function timers() {
  const { page, bad } = await open(1180, 820);
  await page.click('.lv[data-l="0"]');
  await page.clock.runFor(3000);
  await page.click('#homeBtn');
  await page.click('.lv[data-l="1"]');
  await page.clock.runFor(16000);
  if (await page.$('#held.full')) bad.push('舊計時器跑進新局');
  await page.click('#homeBtn');
  await page.click('.lv[data-l="0"]');
  await page.clock.runFor(16000);
  if (!await page.$('#held.full')) bad.push('幼幼班沒有自動拿起東西');
  await page.click('#homeBtn');
  await page.dblclick('.lv[data-l="2"]');
  await page.clock.runFor(600);
  if (!(await page.textContent('#cap')).startsWith('兔兔要找')) bad.push('連點兩下時開場說明不見了');
  // 找東西那一輪：連錯兩次要有提示，「再聽一次」要重播題目
  const box = (await labels(page, '.bx'))[0], items = await labels(page, '.it');
  const wrong = items.findIndex(i => !fits(i, box));
  for (const _ of [1, 2]) await page.click(`.it[data-i="${wrong}"]`);
  if (!await page.$('.it.hint')) bad.push('找東西連錯兩次沒有提示');
  await page.screenshot({ path: `${shots}/bunny-tidy-hint.png` });
  await page.click('#again');
  if (!(await page.textContent('#cap')).startsWith('兔兔要找')) bad.push('再聽一次沒有重播題目');
  report('bunny-tidy 計時器與連點防呆', bad);
  await page.close();
}
// 每個組合各開一頁，三個同時跑
const jobs = [timers, ...sizes.flatMap(([w, h]) => [0, 1, 2].map(lv => () => playLevel(w, h, lv)))];
const worker = async () => { for (let job; (job = jobs.shift());) await job().catch(e => report('測試中斷', [e.message.split('\n')[0]])); };
await Promise.all([worker(), worker(), worker()]);
await browser.close();
process.exit(failed ? 1 : 0);
