// 新遊戲（松鼠分果果、小怪獸變變變、猴子做動作、倉鼠躲哪裡、小老鼠走迷宮、企鵝一二三木頭人）：
// 三種平板尺寸 × 三個等級完整玩一次。先故意點錯到出現提示，再跟著提示點，一定要能過關。
// 檢查：畫面放得下、可點目標至少 90px、字幕沒有被切掉、第一次答錯不亮答案、貼紙有存、舊計時器不會跑進新局。
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const shots = resolve(root, 'tests/shots');
mkdirSync(shots, { recursive: true });
const sizes = [[1180, 820], [1024, 768], [820, 1180]];
const rounds = { 'squirrel-share': [5, 4, 4], 'monster-maker': [6, 6, 3], 'monkey-moves': [5, 6, 5], 'hamster-hide': [5, 6, 6], 'mouse-maze': [4, 4, 4], 'penguin-freeze': [3, 3, 3],
  'ladybug-dots': [5, 5, 5], 'icecream-bear': [5, 5, 5], 'letter-train': [5, 5, 5], 'panda-puzzle': [4, 3, 3], 'hedgehog-catch': [3, 3, 3], 'kangaroo-safety': [5, 3, 5],
  'frog-jump': [5, 5, 5], 'giraffe-measure': [5, 4, 4], 'hen-story': [5, 4, 5], 'firefly-glow': [5, 4, 4], 'same-sound': [5, 5, 5], 'sheep-metro': [5, 4, 5],
  'owl-clock': [5, 4, 5], 'word-worm': [5, 5, 4], 'robot-home': [4, 4, 4], 'hippo-seesaw': [5, 5, 5], 'octopus-drum': [4, 3, 4], 'seal-cups': [5, 4, 4],
  'butterfly-wings': [5, 4, 4], 'chick-calendar': [5, 5, 5], 'sloth-weather': [5, 5, 4], 'hippo-opposites': [5, 5, 5], 'zebra-grid': [4, 4, 3],
  'meerkat-detective': [5, 4, 4], 'chameleon-switch': [5, 6, 8], 'bee-flower': [5, 4, 4], 'cow-tomato': [5, 6, 4], 'koala-doctor': [5, 5, 5],
  'pig-xylophone': [4, 4, 4], 'lion-band': [5, 5, 4] };
const names = Object.keys(rounds);
const CHOICES = '.ch:not(.gone):not(.out):not(.done), .give, button.hand, .plate, .spot:not(.used), .cell, #go, .slot[data-i]:not(.full), .col, .fr, .thing:not(.done), button.pad, button.bug, .stn, .drum, .key, .cup:not(.empty)';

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
  const bad = [], seen = [...document.querySelectorAll('#stage button, .rbtn, .lv, .pill')].filter(e => e.getBoundingClientRect().width && getComputedStyle(e).visibility !== 'hidden');
  for (const e of [...seen, ...document.querySelectorAll('.cap, .dots, h1, .home .tip, .book, .card, .hero, .pic, .room, .maze, .basket, .slots, .party, .ch b, .box, .word, .view, .line, .face, .worm, .photo, .saw, .grid, .panel, .prog, .octo, .pig, .song, .seal, .bf, .garden, .bush, .hold, .bodyb, .week, .walk, .scene, .tray, .wd svg')]) {
    const b = e.getBoundingClientRect(), n = e.id || e.className || e.textContent;
    if (!b.width) continue;
    if (b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) bad.push(n + ' 超出畫面');
    if (seen.includes(e) && Math.min(b.width, b.height) < 89.5) bad.push(`${n} 小於 90px（${Math.round(Math.min(b.width, b.height))}）`);
  }
  const cap = document.querySelector('#cap'), top = document.querySelector('.bar').getBoundingClientRect(), stage = document.querySelector('#stage').getBoundingClientRect();
  if (cap.getBoundingClientRect().height > 125 || cap.scrollWidth > cap.clientWidth + 1) bad.push('字幕太長：' + cap.textContent);
  if (/undefined|NaN|null/.test(cap.textContent)) bad.push('字幕有奇怪的字：' + cap.textContent);
  const inside = seen.filter(e => e.closest('#stage')), r = inside.map(e => e.getBoundingClientRect());
  if (stage.width && r.some(b => b.top < top.bottom - 1)) bad.push('按鈕蓋到上方列');
  r.forEach((a, i) => r.slice(i + 1).forEach((b, j) => {
    if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push(`按鈕互相蓋住（${[inside[i], inside[i + 1 + j]].map(e => e.id || e.dataset.i || e.className).join('、')}）`);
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
// 飛過去的圖不能畫到框外很遠（拼圖曾經在飛的時候露出整張圖）
function watchFlyers() {
  const leaks = window.leaks = [];
  new MutationObserver(list => list.forEach(m => m.addedNodes.forEach(f => {
    if (!f.classList?.contains('flyer')) return;
    if (f.querySelector('path[d^="M150 44Q250 44"]')) leaks.push('飛過去的零件帶著小怪獸的身體'); // 曾經蓋住整隻小怪獸
    for (const v of f.querySelectorAll('svg')) {
      if (getComputedStyle(v).overflow !== 'visible') continue;
      const b = v.getBBox(), a = v.viewBox.baseVal;
      if (a?.width && (b.width > a.width * 1.5 || b.height > a.height * 1.5)) leaks.push('飛過去的圖露出框外');
    }
  }))).observe(document, { childList: true, subtree: true });
}
async function open(g, w, h) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: true });
  page.setDefaultTimeout(8000);
  const bad = [];
  page.on('pageerror', e => bad.push('錯誤 ' + e.message));
  page.on('request', q => { if (!/^(file|data|blob):/.test(q.url())) bad.push('連外部網址 ' + q.url()); });
  await page.clock.install();
  await page.addInitScript(fakeSpeech);
  await page.addInitScript(watchFlyers);
  await page.goto(pathToFileURL(resolve(root, `games/${g}.html`)).href);
  return { page, bad };
}
const done = page => page.$$eval('.dots i.on', a => a.length);
const settle = page => page.clock.runFor(700);
const heard = page => page.evaluate(() => window.said.join());
const hush = page => page.evaluate(() => { window.said.length = 0; });
// 找和點在同一瞬間完成：有提示就點提示，不然輪流點每一個
const tap = (page, i) => page.evaluate(([i, sel]) => {
  const all = [...document.querySelectorAll(sel)], ok = document.querySelector('#done');
  const e = document.querySelector('.hint') || (ok && i % 4 === 3 ? ok : all[i % all.length]);
  document.querySelectorAll('.shake').forEach(x => x.classList.remove('shake'));
  e?.click();
  return document.querySelector('.shake') ? (e.getAttribute('aria-label') || '').split(' ')[0] : null;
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
    let misses = 0;
    for (let i = 0; i < 600 && await done(page) === n; i++) {
      await hush(page);
      const wrong = await tap(page, i);
      if (wrong !== null) {
        if (++misses === 1 && await page.$('.hint')) bad.push('第一次答錯就亮出答案');
        await settle(page);
        if (['monster-maker', 'monkey-moves', 'hamster-hide', 'icecream-bear', 'letter-train', 'same-sound', 'sheep-metro', 'word-worm', 'chick-calendar', 'sloth-weather', 'hippo-opposites', 'chameleon-switch', ...(lv < 2 ? ['kangaroo-safety', 'owl-clock'] : [])].includes(g) && !/這張?是/.test(await heard(page))) bad.push('答錯時沒有說點的是什麼');
      }
      await settle(page);
      if (i % 3 === 0) bad.push(...await measure(page));
      if (/undefined|NaN/.test(await heard(page))) bad.push('唸出奇怪的字：' + await heard(page));
    }
    if (await done(page) !== n + 1) { bad.push(`第 ${n + 1} 題過不了`); break; }
    bad.push(...await measure(page));
    if (!n) await shot('win');
    await page.clock.runFor(3500);
  }
  bad.push(...await page.evaluate(() => window.leaks));
  for (let i = 0; i < 12 && !await page.isVisible('#veil'); i++) await page.clock.runFor(1000);
  if (!await page.isVisible('#veil')) bad.push('沒有結束卡片');
  else {
    await page.clock.runFor(1000);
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
  for (const lv of [0, 1, 2]) {
    await page.click(`.lv[data-l="${lv}"]`);
    await settle(page);
    for (let i = 0; i < 300 && !await done(page); i++) { await tap(page, i); if (!await done(page)) await settle(page); }
    if (!await done(page)) bad.push('第一題過不了');
    await page.click('#homeBtn');
    await page.click(`.lv[data-l="${lv}"]`);
    await page.clock.runFor(20000);
    if (await done(page)) bad.push('舊計時器跑進新局');
    if (await page.$$eval('.spark, .flyer, .ch.gone, .ch.done, .slot.full, .thing.done, .spot.done, .spot.used, .slot.full', a => a.length)) bad.push('上一局的東西留在新局');
    // 動作做到一半就離開
    await tap(page, 0); await page.click('#homeBtn'); await page.clock.runFor(5000);
    if (await page.isVisible('#game')) bad.push('離開後又跳回遊戲');
  }
  // 靜音、關掉說話、答錯時和中途按「再聽一次」，每個等級都要玩得完
  await page.click('#pgBtn'); await page.click('#voiceBtn'); await page.click('#pg .x'); await page.click('#volMute');
  for (const lv of [0, 1, 2]) {
    await page.click(`.lv[data-l="${lv}"]`);
    for (let i = 0; i < 600 && !await page.isVisible('#veil'); i++) {
      const wrong = await tap(page, Math.floor(i * 1.618));
      if (i % 25 === 9 || (wrong !== null && i % 3 === 0)) { await page.clock.runFor(300); await page.click('#again', { force: true }).catch(() => {}); }
      await page.clock.runFor(g === 'penguin-freeze' ? 600 : 1500);
    }
    if (!await page.isVisible('#veil')) { bad.push(`等級 ${lv + 1} 關掉說話後玩不完`); await page.evaluate(() => document.querySelector('#homeBtn').click()); }
    else { await page.clock.runFor(1000); await page.click('#toHome'); }
  }
  await page.close();
  report(`${g} 重開一局、關掉說話`, bad);
}

// 松鼠分果果：放的時候不能報數，按「分好了」才說；剩下的不夠分才會問怎麼辦
async function sharing() {
  const { page, bad } = await open('squirrel-share', 1180, 820);
  for (const lv of [1, 2]) {
    await page.click(`.lv[data-l="${lv}"]`); await page.clock.runFor(8000); await hush(page);
    for (let i = 0; i < 9; i++) { await page.locator('.give').nth(i % (lv + 1)).click(); await settle(page); }
    await page.locator('.plate').first().click(); await settle(page);
    if (/[一二兩三四五六七八九]顆/.test(await heard(page).then(s => s.replace(/拿一顆/g, '')))) bad.push('偷偷幫忙數數：' + await heard(page));
    await hush(page); await page.click('#done'); await settle(page);
    if (!await heard(page)) bad.push('按分好了沒有說結果');
    await page.click('#homeBtn');
  }
  await page.close();
  report('squirrel-share 不幫忙數數', bad);
}

// 猴子中班：選對第一個馬上可以點第二個，不用等語音或圖飛完；先點第二個還是算答錯
async function quick() {
  const { page, bad } = await open('monkey-moves', 1180, 820);
  await page.click('.lv[data-l="2"]');
  for (let n = 0; n < 5; n++) {
    await settle(page);
    const want = (await page.textContent('#cap')).match(/^(.+), then (.+)!$/).slice(1).map(t => t.toLowerCase());
    const two = ks => page.evaluate(ks => ks.forEach(k => [...document.querySelectorAll('.ch')].find(c => c.getAttribute('aria-label').toLowerCase().startsWith(k + ' ')).click()), ks);
    await hush(page);
    if (!n) { await two([want[1]]); await settle(page); if (await page.$('.ch.done')) bad.push('先點第二個也算對'); }
    await two(want); await settle(page);
    if (await done(page) !== n + 1) { bad.push(`第 ${n + 1} 題連點兩個沒有過關`); break; }
    if (await page.$$eval('.slot.full', a => a.length) !== 2) bad.push('兩格沒有放滿');
    if (/再來呢/.test(await heard(page))) bad.push('又說「再來呢」');
    await page.clock.runFor(2000);
  }
  await page.close();
  report('monkey-moves 中班不用等語音', bad);
}

// 企鵝：停的時候點，不能往前走，也不會退後；一直連點也不會困住，而且每一趟至少停兩次
async function freeze() {
  const { page, bad } = await open('penguin-freeze', 1180, 820);
  const now = () => page.evaluate(() => [document.querySelector('#sky')?.getAttribute('fill') === '#ffd0c4', document.querySelector('#peng')?.style.transform, document.querySelectorAll('.dots i.on').length]);
  for (const lv of [0, 1, 2]) for (const gap of [250, 700]) {
    await page.click(`.lv[data-l="${lv}"]`); await page.clock.runFor(700);
    let stops = 0, was = await now(), t = 0;
    for (; t < 120000 && was[2] < 3; t += gap) {
      await page.evaluate(i => { document.querySelector('#go')?.click(); const a = document.querySelectorAll('.acts .give, .acts .hand'); a[i % a.length]?.click(); }, t / gap); // 中班還有動作和跳的按鈕
      const mid = await now();
      if (was[0] && mid[0] && mid[1] !== was[1]) bad.push('停的時候還會動');
      await page.clock.runFor(gap);
      const n = await now();
      if (n[0] && !was[0]) stops++;
      if (n[2] > was[2]) { if (stops < 2) bad.push(`等級 ${lv + 1} 每 ${gap} 毫秒點一次，只停了 ${stops} 次`); stops = 0; }
      was = n;
    }
    if (was[2] < 3) bad.push(`等級 ${lv + 1} 連點時走不完`);
    await page.clock.runFor(8000); // 等結束卡片出來（剛跳出來時不收點擊）
    await page.evaluate(() => document.querySelector(document.querySelector('#veil').offsetWidth ? '#toHome' : '#homeBtn').click());
    await page.clock.runFor(1000);
  }
  await page.close();
  report('penguin-freeze 停的時候不會動、連點也會停', bad);
}

// 企鵝停的時候要兩隻手指「同時」按住：一隻不行、太早放開不行、按滿才走；滑鼠各點一下也可以；放開三次會黏住
async function twoFingers() {
  const { page, bad } = await open('penguin-freeze', 1180, 820);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const stopped = () => page.evaluate(() => document.querySelector('#sky').getAttribute('fill') === '#ffd0c4');
  const spots = () => page.$$eval('.hand', a => a.map((e, id) => { const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, id }; }));
  const toStop = async () => { for (let i = 0; i < 200 && !await page.$('.hand'); i++) await page.clock.runFor(200); await page.clock.runFor(100); };
  const walks = async () => { for (let i = 0; i < 20; i++) { await page.clock.runFor(200); if (!await stopped()) return true; } }; // 4 秒內又開始走
  for (const lv of [0, 1, 2]) {
    await page.click(`.lv[data-l="${lv}"]`); await page.clock.runFor(700); await toStop();
    let [a, b] = await spots();
    await touch('touchStart', [a]); await page.clock.runFor(4000);
    if (!await stopped() || await page.$$eval('.hand.on', e => e.length) !== 1) bad.push('只按一隻手指就過了');
    await touch('touchStart', [a, b]); await page.clock.runFor(700);
    if (await page.$$eval('.hand.on', e => e.length) !== 2) bad.push('兩隻手指沒有都算到');
    if (lv === 1) await page.screenshot({ path: `${shots}/penguin-freeze-hold.png` });
    await touch('touchEnd', [a]); await page.clock.runFor(3000);
    if (!await stopped()) bad.push('太早放開也算過');
    await touch('touchStart', [a, b]); 
    if (!await walks()) bad.push('按滿了還不能走');
    // 一隻手指還沒離開，另一隻也要能點腳印
    const at = () => page.evaluate(() => document.querySelector('#peng').style.transform), was = await at(), w = await page.$eval('.walk', e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, id: 5 }; });
    await touch('touchEnd', [b]); await touch('touchStart', [a, w]); await page.clock.runFor(100);
    if (await at() === was) bad.push('一隻手指沒離開就走不動');
    await touch('touchEnd', []);
    await toStop(); [a, b] = await spots();
    await page.mouse.click(a.x, a.y); await page.mouse.click(b.x, b.y); 
    if (!await walks()) bad.push('滑鼠各點一下過不了');
    await page.click('#homeBtn');
    await page.click(`.lv[data-l="${lv}"]`); await page.clock.runFor(700); await toStop(); [a, b] = await spots();
    const poke = async pts => { await touch('touchStart', pts); await page.clock.runFor(60); await touch('touchEnd', []); await page.clock.runFor(60); };
    for (let i = 0; i < 6; i++) await poke([i % 2 ? a : b]);
    await page.clock.runFor(2000);
    if (!await stopped() || await page.$('.hand.on')) bad.push('一隻手指連點也會黏住');
    for (let i = 0; i < 3; i++) { if (await page.$('.hand.on')) bad.push('太快就黏住'); await poke([a, b]); }
    await poke([a]); await poke([b]);
    
    if (!await walks()) bad.push('放開三次以後沒有黏住');
    await page.click('#homeBtn');
  }
  await page.close();
  report('penguin-freeze 兩隻手指按住才走', bad);
}

// 小老鼠走迷宮中班：每一座都走得到門，而且少解開任何一個機關（或沒拿鑰匙）就過不了
async function locks() {
  const { page, bad } = await open('mouse-maze', 1180, 820);
  await page.route('**/mouse-maze.html', async r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: (await (await import('node:fs/promises')).readFile(resolve(root, 'games/mouse-maze.html'), 'utf8')).replace('let G=null', 'globalThis.actIn=s=>eval(s);let G=null') }));
  for (const [w, h] of [[1180, 820], [820, 1180]]) {
    await page.setViewportSize({ width: w, height: h }); await page.reload();
    bad.push(...await page.evaluate(() => {
      const make = actIn('makeRounds'), out = [];
      // 走到不能再走為止；skip 是故意不拿的東西
      const wins = (m, skip) => {
        const got = new Set(); let seen, n = -1;
        while (n !== got.size) {
          n = got.size; seen = [m.s];
          for (const c of seen) for (const x of m.links[c]) if (!seen.includes(x) && !m.obs.some(o => o.at === x && !got.has(o.item))) seen.push(x);
          for (const i of [...m.obs.map(o => o.item), m.k]) if (i !== skip && seen.includes(i)) got.add(i);
        }
        return got.has(m.k) && seen.includes(m.e);
      };
      for (let i = 0; i < 100; i++) make(2).forEach((m, n) => {
        if (m.obs.length !== [1, 1, 2, 3][n]) out.push(`第 ${n + 1} 題機關數量不對`);
        if (!wins(m)) out.push(`第 ${n + 1} 題走不到門`);
        if (m.obs.some(o => wins(m, o.item)) || wins(m, m.k)) out.push(`第 ${n + 1} 題有機關不用解開`);
      });
      return out;
    }));
  }
  await page.close();
  report('mouse-maze 每個機關都要解開才過得去', bad);
}

// 長頸鹿蓋橋：題目出得對、拖和點都能放、太短會被撈上來、放錯能拿回來、點小動物不算答錯
async function bridging(w, h) {
  const { page, bad } = await open('giraffe-measure', 1180, 820);
  await page.route('**/giraffe-measure.html', async r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: (await (await import('node:fs/promises')).readFile(resolve(root, 'games/giraffe-measure.html'), 'utf8')).replace('let G=null', 'globalThis.actIn=s=>eval(s);let G=null') }));
  const act = s => page.evaluate(s => actIn(s), s);
  const idle = async () => { for (let i = 0; i < 80 && await act('G.busy'); i++) await page.clock.runFor(200); if (await act('G.busy')) bad.push('動畫停不下來'); await page.clock.runFor(200); };
  const go = async (lv, n) => { await page.click('#homeBtn').catch(() => {}); await page.click(`.lv[data-l="${lv}"]`); await act(`hush();G.round=${n};next()`); await settle(page); await idle(); };
  const put = i => page.click(`.wd[data-i="${i}"]`);
  const drag = async (i, x, y) => { // 拖到畫面比例 x、y 的地方
    const b = await page.locator(`.wd[data-i="${i}"]`).boundingBox(), v = page.viewportSize();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(v.width * x, v.height * y, { steps: 5 }); await page.mouse.up();
  };
  {
    await page.setViewportSize({ width: w, height: h }); await page.reload();
    const shot = n => page.screenshot({ path: `${shots}/giraffe-measure-${n}-${w}x${h}.png` });
    bad.push(...await page.evaluate(() => {
      const out = [];
      for (let i = 0; i < 300; i++) for (const lv of [0, 1, 2]) actIn('makeRounds')(lv).forEach((p, n) => {
        const t = p.tray, name = `等級 ${lv + 1} 第 ${n + 1} 題`;
        if (p.m === 'one' && !p.rv.every(v => t.filter(x => x === v).length === 1)) out.push(name + '沒有剛好的木板');
        if (p.m === 'one' && p.rv.some(v => t.some(x => x !== v && Math.abs(x - v) < .5))) out.push(name + '長度差太少，看不出來');
        if (p.m === 'guess' && !t.includes(p.rv[0])) out.push(name + '沒有答案');
        if (p.m === 'two' && (t.includes(p.rv[0]) || t.flatMap((a, x) => t.slice(x + 1).map(b => a + b)).filter(s => s === p.rv[0]).length !== 1)) out.push(name + '答案不是只有一種');
      });
      return out;
    }));
    // 拖短的：掉下去、撈回來、木板回原位；拖到旁邊放開不算；拖對的就過河
    await page.click('.lv[data-l="0"]'); await settle(page); await idle();
    const s = await act('G.p.tray.indexOf(Math.min(...G.p.tray))'), k = 1 - s;
    await drag(s, .5, .97); await settle(page);
    if (await act('G.busy||G.miss||G.p.on.length')) bad.push('沒拖到河上也算放上去');
    await drag(s, .5, .45); await page.clock.runFor(3000); await shot('撲通');
    if (!/撲通/.test(await heard(page))) bad.push('太短沒有掉進水裡');
    await idle();
    if (await act('G.miss!==1||G.p.on.length||Math.abs(G.p.pals[0].x-home(G.p))>.01||G.p.pals[0].y')) bad.push('沒有撈回原位');
    if (await page.$('.hint')) bad.push('第一次答錯就亮出答案');
    await page.click('#pal'); await idle();
    if (await act('G.miss') !== 1) bad.push('點小動物被當成答錯');
    if (await page.$eval('#cap', e => /undefined|零/.test(e.textContent))) bad.push('字幕有奇怪的字');
    await drag(k, .5, .45); await idle(); await page.clock.runFor(4000);
    if (await act('G.round') !== 1) bad.push('拖對了沒有過河');
    // 兩條河：第二條的木板先放第一條不會過；太長會翹起來
    await go(1, 2); const rv = await act('G.p.rv'), at = v => act(`G.p.tray.indexOf(${v})`);
    await put(await act('G.p.tray.indexOf(Math.max(...G.p.tray))')); await page.clock.runFor(1200); await shot('太長');
    if (!/太長/.test(await heard(page))) bad.push('太長沒有說');
    await idle(); await put(await at(rv[0])); await idle();
    if (await act('G.p.c') !== 1) bad.push('第一條河過不了');
    await hush(page); await page.click('#pal'); await idle(); if (await act('Math.abs(G.p.pals[0].x-home(G.p))>.01')) bad.push('沒有撈回小島上');
    await put(await at(rv[1])); await idle(); await page.clock.runFor(4000); if (await act('G.round') !== 3) bad.push('第二條河過不了');
    // 中班：猜太多、猜太少都再猜一次
    await go(2, 0); const g = await act('G.p.rv[0]');
    for (const i of [0, 1, 2]) if (await act(`G.p.tray[${i}]`) !== g) { await put(i); await page.clock.runFor(2400); await shot('猜' + i); await idle(); if (await act('G.p.on.length||Object.values(G.p.used).some(Boolean)')) bad.push('猜錯後木板沒有收回去'); }
    await put(await at(g)); await idle(); if (await act('G.round') < 1) bad.push('猜對沒有過關');
    // 放到沒有路時可以拿回來
    await go(2, 1); await act('Object.assign(G.p,{rv:[6],tray:[4,3,2,1]});render(G.p)'); await settle(page);
    await hush(page); await put(0); await idle(); await put(3); await idle();
    if (!/拿回來/.test(await heard(page)) || !await page.$('#undo.hint')) bad.push('放不下時沒有說可以拿回來');
    if (/[一二兩三四五六]塊|[一二兩三四五六]格/.test((await heard(page)).replace(/一塊/g, ''))) bad.push('偷偷幫忙數數：' + await heard(page));
    bad.push(...await measure(page)); await shot('拿回來');
    await page.click('#undo'); await idle(); if (await act('G.p.on.length') !== 1) bad.push('木板拿不回來');
    await put(2); await idle(); await page.clock.runFor(1500); if (await act('G.round') !== 2) bad.push('拼滿了沒有過關');
    // 轉方向後木板和小動物還在對的地方
    await go(2, 2); await put(0); await idle(); await page.setViewportSize({ width: h, height: w }); await page.waitForTimeout(200); await settle(page);
    if (await act('G.p.on[0]&&Math.abs(G.p.on[0].x-G.p.rx[0])>.01||Math.abs(G.p.pals[0].x-home(G.p))>.01')) bad.push('轉方向後位置跑掉');
    bad.push(...await measure(page)); await page.setViewportSize({ width: w, height: h }); await settle(page);
    // 木板還在飛就轉方向，也要放在對的地方
    await go(2, 1); await page.click('.wd[data-i="3"]'); await page.clock.runFor(100); await page.setViewportSize({ width: h, height: w }); await page.waitForTimeout(200); await idle();
    if (await act('Math.abs(G.p.on[0].x-G.p.rx[0])>.01')) bad.push('飛到一半轉方向，木板放歪了');
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(200); await settle(page);
    // 起霧：放上去霧才散；答錯一次霧會回來
    await go(2, 3); await shot('霧'); const f = await act('G.p.rv[0]');
    await put(await at(f - 1)); await idle(); if (await act('G.p.fogA') !== 1) bad.push('霧沒有回來');
    await put(await at(f + 1)); await idle(); if (!await page.$('.hint')) bad.push('錯兩次沒有提示');
    await put(await at(f)); await page.clock.runFor(1600); if (await act('G.p.fogA')) bad.push('霧沒有散');
    await page.clock.runFor(20000); if (!await page.isVisible('#veil')) bad.push('大家過橋後沒有結束卡片');
  }
  await page.close();
  report(`giraffe-measure 蓋橋 ${w}x${h}`, bad);
}

// 音樂遊戲：音樂剛停就作答、收尾時按「再聽一次」都不能卡住；照樣敲一直敲錯後面的音要有提示；點對第一個後要問第二個
async function music() {
  const fs = await import('node:fs/promises');
  const start = async (g, lv, n) => {
    const { page, bad } = await open(g, 1024, 768);
    await page.route(`**/${g}.html`, async r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: (await fs.readFile(resolve(root, `games/${g}.html`), 'utf8')).replace('let G=null', 'globalThis.actIn=s=>eval(s);let G=null') }));
    await page.reload(); await page.click(`.lv[data-l="${lv}"]`); await page.evaluate(n => actIn(`hush();G.round=${n};next()`), n); await settle(page);
    return { page, bad, act: s => page.evaluate(s => actIn(s), s) };
  };
  const wait = async (page, act, s, max = 600) => { for (let i = 0; i < max && !await act(s); i++) await page.clock.runFor(50); };
  { // 重聽的音樂停下來後，每 50 毫秒試一次
    const { page, bad, act } = await start('lion-band', 0, 1);
    for (let d = 0; d < 300; d += 50) {
      await act('hush();G.round=1;next()'); await settle(page); await wait(page, act, '!G.busy');
      await page.click('#again'); await wait(page, act, "$('#view').classList.contains('on')"); await wait(page, act, "!$('#view').classList.contains('on')");
      await page.clock.runFor(d); await act('of(G.p.a[0]).click()'); await page.clock.runFor(15000);
      if (await act('G.round') < 2 || await act('G.rounds[1]===G.p')) bad.push(`音樂停後 ${d} 毫秒作答就卡住`);
    }
    await act('hush();G.round=0;next()'); await settle(page);
    for (let i = 0; i < 6; i++) { await act(`card(${i % 2}).click()`); if (i < 5) await page.clock.runFor(4000); }
    await page.clock.runFor(300); await page.click('#again'); await page.clock.runFor(15000);
    if (await act('G.p===G.rounds[0]')) bad.push('收尾時按再聽一次就卡住');
    await page.close(); report('lion-band 不會卡住', bad);
  }
  { const { page, bad, act } = await start('lion-band', 2, 0);
    await wait(page, act, '!G.busy'); await act('of(G.p.a[0]).click()'); await settle(page); await page.click('#again'); await page.clock.runFor(20000);
    if (!/第二個是誰/.test(await heard(page))) bad.push('點對第一個後沒有問第二個');
    await page.close(); report('lion-band 照順序', bad); }
  { const { page, bad, act } = await start('pig-xylophone', 2, 2);
    for (let i = 0; i < 2; i++) { await wait(page, act, '!G.busy'); await page.clock.runFor(1000); await act('key(G.p.s[0][0]).click()'); await page.clock.runFor(700); await act('key(G.p.s[0][0]).click()'); await settle(page); }
    await wait(page, act, '!G.busy'); await page.clock.runFor(300);
    if (!await page.$('.key.hint')) bad.push('敲錯兩次還沒有提示');
    await page.close(); report('pig-xylophone 照樣敲會提示', bad); }
}

// 倉鼠躲哪裡：幼幼班、小班的題目只唸位置的字，答對才唸 On the table；中班先唸字再唸整句；只聽字也只有一個地方對
async function placeWords() {
  const { page, bad } = await open('hamster-hide', 1024, 768);
  const said = () => page.evaluate(() => window.said.filter(t => /[a-z]/i.test(t)));
  const spots = () => page.$$eval('.spot', a => a.map(e => e.getAttribute('aria-label').split(' the ')[0]));
  for (const lv of [0, 1, 2]) {
    await hush(page); await page.click(`.lv[data-l="${lv}"]`);
    for (let n = 0; n < rounds['hamster-hide'][lv]; n++) {
      await page.clock.runFor(5000);
      if (!lv && !n) { for (const i of [0, 1, 2]) { await page.click(`.spot[data-i="${i}"]`); await page.clock.runFor(900); } const t = await said(); if (t.length !== 6 || t.some(t => / /.test(t))) bad.push(`認識位置時唸成 ${t.join(' / ')}`); await hush(page); continue; }
      const q = await said(), name = `等級 ${lv + 1} 第 ${n + 1} 題`, [a, b] = q.slice(-2), w = a.toLowerCase().replace('!', ''), all = await spots();
      if (all.filter(x => x === w).length !== 1) bad.push(`${name}「${a}」不是只有一個答案`);
      if (lv < 2 ? q.length !== 2 || a !== b : !new RegExp(`^Put the \\w+ ${w} the `).test(b)) bad.push(`${name}題目唸成 ${q.join(' / ')}`);
      const i = all.indexOf(w), no = (await page.$$eval('.spot', a => a.map(e => !e.classList.contains('used')))).findIndex((free, k) => free && k !== i);
      if (no >= 0) { await hush(page); await page.click(`.spot[data-i="${no}"]`); await page.clock.runFor(4000); const t = await heard(page); if (lv < 2 && (/ the |對了/.test(t) || !t.endsWith(`${a},${a}`))) bad.push(`${name}答錯時唸成 ${t}`); }
      await hush(page); await page.click(`.spot[data-i="${i}"]`); await page.clock.runFor(900);
      if (!(await said()).some(t => t.startsWith(`Yes! ${a.replace('!', '')} the `))) bad.push(`${name}答對後沒有唸整個位置`);
      await hush(page);
    }
    await page.clock.runFor(8000); await page.click('#toHome');
  }
  // 靜音時字幕最長，答錯後也要放得下，而且看得到題目
  await page.click('#volMute');
  for (const [w, h] of sizes) for (const lv of [1, 2]) {
    await page.setViewportSize({ width: w, height: h }); await page.click(`.lv[data-l="${lv}"]`); await page.clock.runFor(6000);
    const q = await page.$$eval('#cap em', a => a.at(-1).textContent), t = await page.evaluate(q => [...document.querySelectorAll('.spot')].findIndex(e => !q.toLowerCase().includes(e.getAttribute('aria-label').split(' the ')[0])), q);
    await page.click(`.spot[data-i="${t}"]`); await page.clock.runFor(300);
    const c = await page.textContent('#cap'); if (!c.includes(q) || !/靜音中/.test(c)) bad.push(`靜音答錯的字幕是「${c}」`);
    bad.push(...await measure(page)); await page.screenshot({ path: `${shots}/hamster-hide-muted-lv${lv}-${w}x${h}.png` }); await page.click('#homeBtn');
  }
  await page.close();
  report('hamster-hide 先唸位置的字', bad);
}

// 狐獴小偵探小班、中班：說的就是要點的。照著「黃色的，請回家！」點，每一下都算對，最後剛好剩一位；點別人不算對
async function sendHome() {
  const { page, bad } = await open('meerkat-detective', 1180, 820);
  const act = s => page.evaluate(s => actIn(s), s);
  await page.route('**/meerkat-detective.html', async r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: (await (await import('node:fs/promises')).readFile(resolve(root, 'games/meerkat-detective.html'), 'utf8')).replace('let G=null', 'globalThis.actIn=s=>eval(s);let G=null') }));
  await page.reload();
  const WHO = { 黃色: o => o.col === 'yel', 藍色: o => o.col === 'blue', 粉紅色: o => o.col === 'pink', 綠色: o => o.col === 'green', 戴帽子: o => o.hat, 戴眼鏡: o => o.glass, 有翅膀: o => o.wing, 沒有戴帽子: o => !o.hat, 沒有戴眼鏡: o => !o.glass, 沒有翅膀: o => !o.wing };
  for (const lv of [1, 2]) {
    await hush(page); await page.click(`.lv[data-l="${lv}"]`);
    for (let n = 0; n < 4; n++) {
      await page.clock.runFor(900);
      const list = await act('G.p.list'), home = new Set(), name = `等級 ${lv + 1} 第 ${n + 1} 題`;
      for (let i = 0; i <= lv; i++) {
        const q = (await page.evaluate(() => window.said)).filter(t => /請回家/.test(t)), w = q.at(-1)?.match(/^(.+)的，請回家！$/)?.[1];
        if (q.length !== 1 || !WHO[w]) { bad.push(`${name}線索唸成 ${q.join(' / ')}`); break; }
        const left = list.map((o, k) => k).filter(k => !home.has(k)), go = left.filter(k => WHO[w](list[k])), stay = left.find(k => !go.includes(k));
        if (!i) { await act(`card(${stay}).click()`); await settle(page); if (await page.$('.ch.out') || !/可以留下來/.test(await heard(page))) bad.push(`${name}點別人也算對`); }
        await hush(page);
        for (const k of go) { await act(`card(${k}).click()`); home.add(k); if (!await page.$(`.ch.out[data-k="${k}"]`)) bad.push(`${name}「${w}」點對了卻不算`); await settle(page); }
        await page.clock.runFor(700);
      }
      if (list.length - home.size !== 1 || await done(page) !== n + 1) bad.push(`${name}最後不是剛好剩一位`);
      await hush(page); await act('hush();next()');
    }
    for (let i = 0; i < 12 && !await page.isVisible('#veil'); i++) await page.clock.runFor(1000);
    await page.clock.runFor(1000); await page.click('#toHome');
  }
  await page.close();
  report('meerkat-detective 聽到誰就點誰', bad);
}

const jobs = [music, sendHome, placeWords, sharing, quick, freeze, twoFingers, locks, ...sizes.map(z => () => bridging(...z)), ...names.map(g => () => restart(g))];
for (const g of names) for (const [w, h] of sizes) for (const lv of [0, 1, 2]) jobs.push(() => play(g, lv, w, h));
const only = process.argv[2]; // 只跑一個遊戲：node tests/new-games.mjs mouse-maze
if (only) { jobs.length = 0; jobs.push(() => restart(only)); for (const [w, h] of sizes) for (const lv of [0, 1, 2]) jobs.push(() => play(only, lv, w, h)); if (['pig-xylophone', 'lion-band'].includes(only)) jobs.push(music); if (only === 'squirrel-share') jobs.push(sharing); if (only === 'hamster-hide') jobs.push(placeWords); if (only === 'meerkat-detective') jobs.push(sendHome); if (only === 'monkey-moves') jobs.push(quick); if (only === 'giraffe-measure') jobs.push(...sizes.map(z => () => bridging(...z))); if (only === 'penguin-freeze') jobs.push(freeze, twoFingers); if (only === 'mouse-maze') jobs.push(locks); }
const worker = async () => { while (jobs.length) await jobs.shift()().catch(e => report('測試中斷', [e.message.split('\n')[0]])); };
await Promise.all([worker(), worker(), worker(), worker()]);
await browser.close();
process.exit(failed ? 1 : 0);
