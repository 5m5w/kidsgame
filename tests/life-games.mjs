// 生活應用的四個遊戲（小狐狸的一天、貓咪小超市、狗狗出門去、小浣熊倒垃圾）：三種平板尺寸 × 三個等級完整玩一次。
// 玩法：每一題先故意點錯到出現提示，再一路跟著提示點，一定要能過關。
// 檢查：畫面放得下、可點目標至少 90px、答錯會說出點的是什麼、第一次答錯不亮答案、貼紙有存、舊計時器不會跑進新局。
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const shots = resolve(root, 'tests/shots');
mkdirSync(shots, { recursive: true });
const sizes = [[1180, 820], [1024, 768], [820, 1180]];
const rounds = { 'fox-day': [6, 6, 7], 'cat-shop': [4, 4, 5], 'dog-dress': [4, 3, 4], 'raccoon-sort': [5, 3, 4] };
const CHOICES = '.ch:not(.gone), .g, .coin, .bin';

// 假的語音：記下唸了什麼，200 毫秒後唸完
function fakeSpeech() {
  const said = window.said = [];
  let timer;
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  Object.defineProperty(window, 'speechSynthesis', { value: {
    getVoices: () => [], cancel() { clearTimeout(timer); },
    speak(u) { said.push(u.text); timer = setTimeout(() => u.onend?.(), 200); },
  } });
}
const measure = page => page.evaluate(() => {
  document.getAnimations().forEach(a => a.cancel()); // 量靜止時的位置
  const bad = [];
  const seen = [...document.querySelectorAll('#stage button, .rbtn, .lv, .pill')].filter(e => e.getBoundingClientRect().width && getComputedStyle(e).visibility !== 'hidden');
  const others = document.querySelectorAll('.cap, .dots, h1, .home .tip, .book, .card, .hero, .page, .win, .slots, .list, .goods, .cat, .shop, .basket, .tray, .purse, .ch b, .g b, .bin b, .pal, .street');
  for (const e of [...seen, ...others]) {
    const b = e.getBoundingClientRect(), n = e.id || e.className || e.textContent;
    if (!b.width) continue;
    if (b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) bad.push(n + ' 超出畫面');
    if (seen.includes(e) && Math.min(b.width, b.height) < 89.5) bad.push(n + ' 小於 90px');
  }
  // 按鈕要留在自己的框框裡，也不能互相蓋住
  for (const s of ['#cards', '.shop', '.basket', '.tray', '.purse', '.bins']) {
    const box = document.querySelector(s);
    if (!box) continue;
    const o = box.getBoundingClientRect();
    for (const e of box.querySelectorAll('button')) {
      const b = e.getBoundingClientRect();
      if (b.top < o.top - 1 || b.bottom > o.bottom + 1 || b.left < o.left - 1 || b.right > o.right + 1) bad.push(s + ' 裡的東西跑出來了');
    }
  }
  const r = seen.filter(e => e.closest('#stage')).map(e => e.getBoundingClientRect());
  r.forEach((a, i) => r.slice(i + 1).forEach(b => {
    if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push('按鈕互相蓋住');
  }));
  return [...new Set(bad)];
});

const browser = await chromium.launch();
let failed = 0;
const report = (name, list) => {
  const bad = [...new Set(list)];
  if (bad.length) failed++;
  console.log(`${bad.length ? '✗' : '✓'} ${name}${bad.length ? '：' + bad.join('、') : ''}`);
};
async function open(g, w, h) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: true });
  page.setDefaultTimeout(8000);
  const bad = [];
  page.on('pageerror', e => bad.push('錯誤 ' + e.message));
  page.on('request', q => { if (!/^(file|data|blob):/.test(q.url())) bad.push('連外部網址 ' + q.url()); });
  await page.clock.install();
  await page.addInitScript(fakeSpeech);
  await page.goto(pathToFileURL(resolve(root, `games/${g}.html`)).href);
  return { page, bad };
}
const done = page => page.$$eval('.dots i.on', a => a.length);
const settle = page => page.clock.runFor(700);
const hush = page => page.evaluate(() => { window.said.length = 0; });
const heard = async page => (await page.waitForTimeout(160), page).evaluate(() => window.said.join());
async function choice(page, i) {
  const all = await page.$$(CHOICES);
  return all[i % all.length];
}

// 找和點要在同一瞬間完成，畫面剛好換題時才不會點到已經消失的東西
const tapAny = (page, i) => page.evaluate(([i, sel]) => {
  const all = document.querySelectorAll(sel);
  (document.querySelector('.hint') || ((i % 4 === 3 || i > 12) && document.querySelector('#done')) || all[i % all.length])?.click();
}, [i, CHOICES]);

async function play(g, lv, w, h) {
  const { page, bad } = await open(g, w, h);
  bad.push(...await measure(page));
  const shot = n => page.screenshot({ path: `${shots}/${g}-lv${lv}-${n}-${w}x${h}.png` });
  await page.click(`.lv[data-l="${lv}"]`);
  await settle(page);
  if (await page.$$eval('.dots i', a => a.length) !== rounds[g][lv]) bad.push('題數不對');
  for (let n = 0; n < rounds[g][lv]; n++) {
    bad.push(...await measure(page));
    await shot(n);
    // 故意點錯：把每一個都點點看，直到出現提示（猜對過關就算了）
    let misses = 0;
    for (let i = 0; i < 12 && await done(page) === n && !await page.$('.hint'); i++) {
      if (await page.$('#done') && i % 3 === 2) { await page.click('#done'); await settle(page); continue; }
      const el = await choice(page, i);
      const label = await el.evaluate(e => e.textContent || e.getAttribute('aria-label'));
      await hush(page);
      await el.evaluate(e => e.classList.remove('shake'));
      await el.click({ force: true });
      if (await el.evaluate(e => e.classList.contains('shake'))) {
        if (g !== 'fox-day' && !(await heard(page)).includes(label)) bad.push(`點「${label}」答錯時沒有說出名稱`);
        if (++misses === 1 && await page.$('.hint')) bad.push('第一次答錯就亮出答案');
      }
      await settle(page);
      bad.push(...await measure(page));
    }
    await shot(n + '-hint');
    for (let i = 0; i < 60 && await done(page) === n; i++) {
      const el = await page.$('.hint') || await page.$('#done') || await choice(page, i);
      await el.click({ force: true });
      await settle(page);
    }
    if (await done(page) !== n + 1) { bad.push(`第 ${n + 1} 題跟著提示也過不了`); break; }
    bad.push(...await measure(page));
    await page.clock.runFor(2500);
  }
  for (let i = 0; i < 12 && !await page.isVisible('#veil'); i++) await page.clock.runFor(1000); // 小浣熊倒垃圾：先看垃圾車來
  if (!await page.isVisible('#veil')) bad.push('沒有結束卡片');
  else {
    bad.push(...await measure(page));
    await shot('end');
    await page.click('#toHome');
    if (await page.$$eval('#stk > svg', a => a.length) !== 1) bad.push('貼紙沒有存進貼紙簿');
  }
  await page.close();
  report(`${g} ${w}x${h} 等級 ${lv + 1}`, bad);
}

async function restart(g) {
  const { page, bad } = await open(g, 1024, 768);
  for (let lv = 0; lv < 3; lv++) {
    await page.click(`.lv[data-l="${lv}"]`);
    await settle(page);
    // 答對的當下馬上回首頁再開新局：不能自己跳題，也不能留下上一局的東西
    for (let i = 0; i < 60 && !await done(page); i++) {
      await tapAny(page, i);
      if (!await done(page)) await settle(page);
    }
    if (!await done(page)) bad.push('第一題過不了');
    await page.click('#homeBtn');
    await page.click(`.lv[data-l="${lv}"]`);
    await page.clock.runFor(20000);
    if (await done(page)) bad.push('舊計時器跑進新局');
    if (await page.$$eval('.spark, .flyer, .basket button, .tray button, .slots .full, .ch.gone', a => a.length)) bad.push('上一局的東西留在新局');
    await page.click('#homeBtn');
  }
  // 靜音、關掉說話時也能玩完一局
  await page.click('#pgBtn'); await page.click('#voiceBtn'); await page.click('#pg .x');
  await page.click('#volMute');
  await page.click('.lv[data-l="0"]');
  for (let i = 0; i < 200 && !await page.isVisible('#veil'); i++) {
    await tapAny(page, i);
    await page.clock.runFor(1500);
  }
  if (!await page.isVisible('#veil')) bad.push('關掉說話後玩不完');
  await page.close();
  report(`${g} 重開一局、關掉說話`, bad);
}

// 貓咪小超市：拿東西、放硬幣時不能說出數量或總額，按下按鈕才說
async function noCounting() {
  const { page, bad } = await open('cat-shop', 1180, 820);
  for (const [lv, item, numbers] of [[1, '.g', /[一兩三四五六七八九]/], [2, '.coin', /[二三四六七八九十]/]]) {
    await page.click(`.lv[data-l="${lv}"]`);
    await page.clock.runFor(4000);
    for (let i = 0; i < 6; i++) {
      await hush(page);
      await page.locator(item).first().click();
      await settle(page);
      const s = await heard(page);
      if (numbers.test(s)) bad.push('偷偷幫忙數數：' + s);
    }
    await hush(page);
    await page.click('#done');
    if (/undefined|NaN/.test(await heard(page))) bad.push('唸出奇怪的字');
    if (!await heard(page)) bad.push('按下確認沒有說結果');
    await page.click('#homeBtn');
  }
  // 售價抽到最高（最後一題 17 元）、全部用一元付，也要能付對，而且句子要完整
  await page.evaluate(() => { Math.random = () => .999; });
  await page.click('.lv[data-l="2"]');
  await page.clock.runFor(700);
  const put = async () => { await page.locator('.coin').first().click(); await page.clock.runFor(500); };
  for (let n = 0; n < 5; n++) {
    const price = parseInt(await page.textContent('.price'));
    if (n === 4 && price !== 17) bad.push('最後一題不是最高的售價');
    if (n === 0) {
      await put(); await put(); await hush(page); await page.click('#done');
      if (!(await heard(page)).startsWith('你放了兩元')) bad.push('兩元說錯了：' + await heard(page));
      await page.locator('.tray button').first().click(); await page.locator('.tray button').first().click();
    }
    for (let i = 0; i < price + (n === 4); i++) await put();
    if (n === 4) { // 盤子放到最滿：三種尺寸都放得下，多的可以拿回來
      for (const [w, h] of sizes) { await page.setViewportSize({ width: w, height: h }); bad.push(...await measure(page)); }
      await page.locator('.tray button').first().click();
    }
    await hush(page);
    await page.click('#done');
    if (!/^[一二兩三四五六七八九十]+個一元，一共[一二三四五六七八九十]+元，剛剛好！$/.test(await heard(page))) bad.push('付錢的句子不對：' + await heard(page));
    await page.clock.runFor(8000);
  }
  await page.close();
  report('cat-shop 不幫忙數數、全用一元付', bad);
}

// 小浣熊倒垃圾：每一樣東西都要放得進正確的桶子，放錯的桶子都不收
const ANSWER = {
  垃圾桶: ['用過的衛生紙', '塑膠吸管', '用過的口罩', '撕下來的貼紙', '用過的尿布'],
  回收桶: ['寶特瓶', '鋁罐', '玻璃瓶', '報紙', '紙箱', '牛奶盒', '空罐頭', '洗好的紙便當盒'],
  廚餘桶: ['香蕉皮', '橘子皮', '爛掉的菜葉', '吃剩的飯', '吃剩的麵包'],
};
async function sorting() {
  const { page, bad } = await open('raccoon-sort', 1180, 820);
  const seen = new Set(), all = Object.values(ANSWER).flat();
  const settled = () => page.clock.runFor(700);
  const put = async n => { await page.click(`.bin:has(b:text-is("${n}"))`); await settled(); };
  const sortOne = async () => {
    const c = page.locator('.ch:not(.gone)').first(), name = await c.textContent();
    const right = Object.keys(ANSWER).find(k => ANSWER[k].includes(name));
    seen.add(name);
    if (!right) { bad.push('沒有列在答案裡：' + name); return; }
    await c.click(); await settled();
    for (const w of await page.$$eval('.bin b', a => a.map(e => e.textContent))) if (w !== right) {
      const n = await page.locator('.ch:not(.gone)').count();
      await put(w);
      if (await page.locator('.ch:not(.gone)').count() !== n) bad.push(`${name} 被放進 ${w}`);
    }
    await put(right);
    if (await page.locator('.ch:not(.gone)', { hasText: name }).count()) bad.push(`${name} 放不進 ${right}`);
  };
  for (let game = 0; game < 30 && seen.size < all.length; game++) {
    const lv = game % 3 === 2 ? 2 : 1;
    await page.click(`.lv[data-l="${lv}"]`); await settled();
    for (let round = 0; round < [5, 3, 4][lv]; round++) {
      if (await page.$('.win')) for (const s of ['倒光光', '拔吸管', '沖一沖', '壓扁扁']) {
        const b = page.locator('.ch:not(.gone)', { hasText: s });
        if (await b.count()) { await b.click(); await settled(); }
      }
      else while (await page.locator('.ch:not(.gone)').count()) { const n = bad.length; await sortOne(); if (bad.length > n) break; }
      if (await done(page) !== round + 1) { bad.push('過不了關'); break; }
      await page.clock.runFor(4000);
    }
    if (bad.length) break;
    if (await page.isVisible('#veil')) await page.click('#toHome'); else await page.click('#homeBtn');
  }
  for (const n of all) if (!seen.has(n)) bad.push('沒有出現過：' + n);
  await page.close();
  report('raccoon-sort 每一樣都分對桶子', bad);
}

const names = Object.keys(rounds);
const jobs = [noCounting, sorting, ...names.map(g => () => restart(g))];
for (const g of names) for (const [w, h] of sizes) for (const lv of [0, 1, 2]) jobs.push(() => play(g, lv, w, h));
const worker = async () => {
  while (jobs.length) await jobs.shift()().catch(e => report('測試中斷', [e.message.split('\n')[0]]));
};
await Promise.all([worker(), worker(), worker(), worker()]);
await browser.close();
process.exit(failed ? 1 : 0);
