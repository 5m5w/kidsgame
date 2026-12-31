// 鸚鵡說英文：三種平板尺寸 × 三個等級完整玩一次。
// 檢查：畫面放得下、可點目標至少 90px、題目唸的字和正確答案一致、英文用英文語音唸、
// 答錯會說出點的是什麼並提示、玩完拿到貼紙、舊計時器不會跑進新局、關掉說話時仍唸英文。
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const url = pathToFileURL(resolve(root, 'games/parrot-english.html')).href;
const shots = resolve(root, 'tests/shots');
mkdirSync(shots, { recursive: true });
const sizes = [[1180, 820], [1024, 768], [820, 1180]];
const learn = [3, 4, 5], options = [2, 3, 4], QUESTIONS = 6;

// 假的語音：記下唸了什麼、用哪個語音，200 毫秒後唸完
function fakeSpeech(names) {
  const said = window.said = [];
  const voices = names.map(([name, lang]) => ({ name, lang, voiceURI: name, localService: true }));
  let timer;
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  Object.defineProperty(window, 'speechSynthesis', { value: {
    getVoices: () => voices, cancel() { clearTimeout(timer); },
    speak(u) { said.push({ text: u.text, lang: u.lang, voice: u.voice?.name }); timer = setTimeout(() => u.onend?.(), 200); },
  } });
}
const VOICES = [['Mei-Jia', 'zh-TW'], ['Bad News', 'en-US'], ['Daniel', 'en-GB'], ['Samantha', 'en-US']];

const measure = page => page.evaluate(() => {
  document.getAnimations().forEach(a => a.cancel()); // 量靜止時的位置；跳動、放大的瞬間不算
  const bad = [];
  for (const s of ['.bar', '.rbtn', '.cap', '.cap > *', '.dots', '.talker', '.talker svg', '.pc', '.lv', '.set', '.sl', '.sb', '.book', '.home h1', '.home .tip', '.hero', '#card', '.pill'])
    for (const e of document.querySelectorAll(s)) {
      const b = e.getBoundingClientRect();
      if (!b.width) continue;
      if (b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) bad.push(`${s} 超出畫面`);
      if (['.rbtn', '.talker', '.pc', '.lv', '.pill'].includes(s) && Math.min(b.width, b.height) < 90) bad.push(`${s} 小於 90px`);
    }
  const box = s => document.querySelector(s).getBoundingClientRect();
  const cap = box('.cap'), stage = box('.stage'), tray = box('.tray');
  if (cap.width) {
    const p = box('.talker .parrot'), over = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    if ([p, box('.talker .ear'), box('.bar'), tray].some(b => over(cap, b))) bad.push('對話框蓋到別的東西');
    if (innerWidth > innerHeight ? p.top - cap.bottom > 70 : cap.left - p.right > 70) bad.push('對話框離鸚鵡太遠');
    for (const e of document.querySelectorAll('.cap > *')) { const b = e.getBoundingClientRect(); if (b.top < cap.top || b.bottom > cap.bottom || b.left < cap.left || b.right > cap.right) bad.push('字幕超出字幕框'); }
    for (const e of document.querySelectorAll('.pc')) { const b = e.getBoundingClientRect(); if (b.left < tray.left - 1 || b.right > tray.right + 1 || b.top < stage.top || b.bottom > stage.bottom) bad.push('圖卡超出範圍'); }
  }
  return [...new Set(bad)];
});

const browser = await chromium.launch();
let failed = 0;
const report = (name, bad) => { bad = [...new Set(bad)]; if (bad.length) failed++; console.log(`${bad.length ? '✗' : '✓'} parrot-english ${name}${bad.length ? '：' + bad.join('、') : ''}`); };

async function open(w, h, voices = VOICES) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, hasTouch: true });
  page.setDefaultTimeout(8000);
  const bad = [];
  page.on('pageerror', e => bad.push('錯誤 ' + e.message));
  page.on('request', q => { if (!/^(file|data|blob):/.test(q.url())) bad.push('連外部網址 ' + q.url()); });
  await page.clock.install();
  await page.addInitScript(fakeSpeech, voices);
  await page.goto(url);
  return { page, bad };
}
const labels = page => page.$$eval('.pc', a => a.map(e => e.getAttribute('aria-label')));
const tap = (page, i) => page.locator(`.pc[data-i="${i}"]`).click({ force: true });
const said = async page => { const s = await page.evaluate(() => said.splice(0)); return s; };
async function meetAll(page) {
  for (let i = (await labels(page)).length; i--;) { await tap(page, i); await page.clock.runFor(1500); }
}

async function playLevel(w, h, lv) {
  const { page, bad } = await open(w, h);
  bad.push(...await measure(page));
  if (!lv) await page.screenshot({ path: `${shots}/parrot-english-home-${w}x${h}.png` });
  const shot = n => page.screenshot({ path: `${shots}/parrot-english-lv${lv}-${n}-${w}x${h}.png` });
  await page.click(`.lv[data-l="${lv}"]`);
  const meet = await labels(page);
  if (meet.length !== learn[lv]) bad.push('認識的單字數量不對');
  bad.push(...await measure(page));
  await shot('meet');
  await said(page);
  for (let i = 0; i < meet.length; i++) {
    await tap(page, i);
    bad.push(...await measure(page));
    await page.clock.runFor(1000);
    const en = meet[i].split(' ').slice(0, -1).join(' ');
    const s = await said(page);
    if (!s.some(x => x.text === en && x.voice === 'Samantha')) bad.push(`${en} 沒有用英文語音唸`);
    if (s.some(x => x.voice === 'Samantha' && /[^\x00-\x7f]/.test(x.text))) bad.push('用英文語音唸中文');
  }
  for (let n = 0; n < QUESTIONS; n++) {
    await page.clock.runFor(1500);
    const opts = await labels(page), q = await page.textContent('#cap');
    const want = q.replace(/^(Where's the|Find the|Find) |[?!]$/g, '');
    const right = opts.findIndex(o => o.split(' ').slice(0, -1).join(' ') === want);
    if (opts.length !== options[lv] || new Set(opts).size !== opts.length) bad.push('選項數量不對或重複');
    if (right < 0) { bad.push(`找不到答案「${q}」`); break; }
    if (!(await said(page)).some(x => x.text === q)) bad.push('題目沒有唸出來');
    bad.push(...await measure(page));
    await shot('q' + n);
    if (n === 0 || n === QUESTIONS - 1) {   // 故意答錯兩次
      const wrong = (right + 1) % opts.length;
      await tap(page, wrong); await page.clock.runFor(3000);
      if (!(await said(page)).some(x => x.text.startsWith(opts[wrong].split(' ').pop()))) bad.push('答錯時沒有說出點的是什麼');
      if (await page.$('.pc.hint')) bad.push('第一次答錯就亮出答案');
      await tap(page, wrong);
      bad.push(...await measure(page));
      if (!await page.$(`.pc.hint[data-i="${right}"]`)) bad.push('答錯兩次沒有提示');
      await shot('hint');
      await page.clock.runFor(4000);
      if ((await said(page)).at(-1)?.text !== q) bad.push('提示後沒有重問題目');
    }
    await tap(page, right); await tap(page, right);   // 連點兩下不能跳過下一題
    bad.push(...await measure(page));
    if (await page.$$eval('.dots i.on', a => a.length) !== n + 1) bad.push('進度點點不對');
    await page.clock.runFor(1000);
  }
  await page.clock.runFor(3000);
  if (!await page.isVisible('#veil')) bad.push('沒有結束卡片');
  else {
    bad.push(...await measure(page));
    await shot('end');
    await page.click('#toHome');
    if (await page.$$eval('#stk svg svg, #stk > svg', a => a.length) !== 1) bad.push('貼紙沒有存進貼紙簿');
  }
  report(`${w}x${h} 等級 ${lv + 1}`, bad);
  await page.close();
}

async function safety() {
  const { page, bad } = await open(1180, 820);
  // 認識單字時快速連點：第一個字還沒唸完，不算聽過下一個
  await page.click('.lv[data-l="0"]');
  await tap(page, 0); await tap(page, 1);
  if (await page.$$eval('.pc.new', a => a.length) !== 2) bad.push('快速連點跳過了聽英文');
  await page.click('#homeBtn');
  // 認識完最後一張、馬上回首頁再開新局：不能自己跳到出題
  await page.click('.lv[data-l="0"]');
  await meetAll(page);
  await page.click('#homeBtn');
  await page.click('.lv[data-l="0"]');
  await page.clock.runFor(15000);
  if (await page.$$eval('.pc.new', a => a.length) !== 3) bad.push('舊計時器跑進新局');
  // 出題後再聽一次、點鸚鵡都要重唸題目
  await meetAll(page); await page.clock.runFor(3000);
  const q = await page.textContent('#cap');
  for (const b of ['#again', '#talker', '#cap']) {
    await said(page); await page.click(b, { force: true }); await page.clock.runFor(1500);
    if ((await said(page)).at(-1)?.text !== q) bad.push(b + ' 沒有重唸題目');
  }
  // 關掉說話：中文不唸，英文題目照唸
  await page.click('#homeBtn'); await page.click('#pgBtn'); await page.click('#voiceBtn'); await page.click('#pg .x'); await page.click('.lv[data-l="1"]');
  await said(page); await meetAll(page); await page.clock.runFor(3000);
  const s = await said(page);
  if (s.some(x => x.lang === 'zh-TW')) bad.push('關掉說話還在唸中文');
  if (!s.some(x => x.text.startsWith('Where'))) bad.push('關掉說話後沒有唸題目');
  // 搞笑語音不能列出來
  if ((await page.textContent('#esel')).includes('Bad News')) bad.push('列出了搞笑語音');
  await page.close();
  // 沒有英文語音時要提醒，而且畫面仍放得下
  for (const [w, h] of sizes) {
    const p = await open(w, h, [['Mei-Jia', 'zh-TW']]);
    if (!await p.page.isVisible('#warn')) bad.push('沒有提醒缺少英文語音');
    bad.push(...p.bad, ...await measure(p.page));
    await p.page.close();
  }
  report('計時器、重聽與語音設定', bad);
}

// 出題規則：每個等級重複出題，確認容易弄混的字和紅綠色不會同時出現
async function rules() {
  const { page, bad } = await open(1180, 820);
  const clash = [['cat', 'car'], ['dog', 'duck'], ['bear', 'bird'], ['bird', 'duck'], ['ball', 'book'], ['red', 'green']];
  for (let i = 0; i < 90; i++) {
    await page.click(`.lv[data-l="${i % 3}"]`);
    const words = (await labels(page)).map(l => l.split(' ')[0]);
    if (words.length !== learn[i % 3]) bad.push('單字數量不對');
    for (const [a, b] of clash) if (words.includes(a) && words.includes(b)) bad.push(`${a} 和 ${b} 同時出現`);
    await page.click('#homeBtn');
  }
  report('出題規則（90 局）', bad);
  await page.close();
}

const jobs = [safety, rules, ...sizes.flatMap(([w, h]) => [0, 1, 2].map(lv => () => playLevel(w, h, lv)))];
const worker = async () => { for (let job; (job = jobs.shift());) await job().catch(e => report('測試中斷', [e.message.split('\n')[0]])); };
await Promise.all([worker(), worker(), worker()]);
await browser.close();
process.exit(failed ? 1 : 0);
