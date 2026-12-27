// 音量按鈕：每個遊戲 × 三種平板尺寸。
// 檢查：每個檔案的音量程式一模一樣、按得到的範圍至少 90px、不擋到別的東西、
// 大聲小聲會改變說話和音效的音量、靜音時完全不出聲但遊戲會繼續、重開還記得、打開聲音會重說題目。
import { chromium } from 'playwright';
import { readdirSync, readFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const games = readdirSync(resolve(root, 'games')).filter(f => f.endsWith('.html'));
const sizes = [[1180, 820], [1024, 768], [820, 1180]];
mkdirSync(resolve(root, 'tests/shots'), { recursive: true });
let failed = 0;
const report = (name, bad) => { bad = [...new Set(bad)]; if (bad.length) failed++; console.log(`${bad.length ? '✗' : '✓'} 音量 ${name}${bad.length ? '：' + bad.join('、') : ''}`); };

// 共用的程式要一模一樣，而且沒有繞過音量直接出聲的地方
const block = /<style>\n\/\* 音量按鈕[\s\S]*?<\/style>|\/\* -+ 音量（[\s\S]*?\n\};\n/g;
const source = g => readFileSync(resolve(root, 'games', g), 'utf8');
const first = source(games[0]).match(block);
for (const g of games) {
  const bad = [], s = source(g), found = s.match(block) || [];
  if (found.length !== 2 || found.join() !== first.join()) bad.push('共用的音量程式和其他遊戲不一樣');
  if (/speechSynthesis\.(speak|cancel)|\.destination/.test(s.replace(block, ''))) bad.push('有聲音沒有經過 VOL');
  if (bad.length) report(g, bad);
}

// 假的語音：記下唸了什麼、多大聲
function fakeSpeech() {
  const said = window.said = [];
  let timer;
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.volume = 1; } };
  Object.defineProperty(window, 'speechSynthesis', { value: {
    getVoices: () => [], cancel() { clearTimeout(timer); },
    speak(u) { said.push(u.volume); timer = setTimeout(() => u.onend?.(), 200); },
  } });
}
const layout = page => page.evaluate(() => {
  const bad = [], v = document.querySelector('.vol').getBoundingClientRect();
  if (v.left < 0 || v.top < 0 || v.right > innerWidth) bad.push('音量按鈕超出畫面');
  for (const b of document.querySelectorAll('.vol button')) {
    const r = b.getBoundingClientRect(), a = getComputedStyle(b, '::after');
    if (r.width < 90 || Math.max(r.height, parseFloat(a.height)) < 89.5) bad.push(b.id + ' 按得到的範圍小於 90px');
  }
  for (const e of document.querySelectorAll('button, h1, .cap, .dots, .stat, .stars, .chip, .card')) {
    const r = e.getBoundingClientRect();
    if (e.closest('.vol') || !r.width) continue;
    if (r.right > v.left + 1 && r.left < v.right && r.top < v.bottom - 1 && r.bottom > v.top) bad.push('擋到 ' + (e.id || e.className || e.tagName));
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
  await page.addInitScript(fakeSpeech);
  const speak = () => page.evaluate(() => { said.length = 0; VOL.say(Object.assign(new SpeechSynthesisUtterance('你好'), { lang: 'zh-TW' })); return said[0]; });
  const gain = () => page.evaluate(() => VOL.node?.gain.value);
  try {
    await page.goto(pathToFileURL(resolve(root, 'games', g)).href);
    await page.waitForTimeout(300);
    bad.push(...await layout(page));
    const level = await page.$('.lv, .mode');
    if (level) { await level.click(); await page.waitForTimeout(600); bad.push(...await layout(page)); }

    const normal = await speak();
    await page.click('#volDown'); await page.waitForTimeout(60);
    const quiet = await speak(), quietGain = await gain();
    await page.click('#volUp'); await page.click('#volUp'); await page.waitForTimeout(60);
    const loud = await speak(), loudGain = await gain();
    if (!(quiet < normal && normal < loud && loud === 1)) bad.push(`說話音量不對 ${quiet}/${normal}/${loud}`);
    if (!(quietGain < loudGain && loudGain === 1)) bad.push(`音效音量不對 ${quietGain}/${loudGain}`);
    for (let i = 0; i < 6; i++) await page.click('#volDown');
    if (!(await speak() > 0)) bad.push('按到最小聲就沒聲音了');

    await page.click('#volMute'); await page.waitForTimeout(60);
    if (await speak() !== undefined || await gain() !== 0) bad.push('靜音時還有聲音');
    // 遊戲自己剛好開口時會取代這一句，所以多試幾次
    const ended = await page.evaluate(async () => {
      for (let i = 0; i < 5; i++) if (await new Promise(r => { VOL.say({ text: '你好', lang: 'zh-TW', onend: () => r(true) }); setTimeout(() => r(false), 1500); })) return true;
      return false;
    });
    if (!ended) bad.push('靜音時沒有回報說完，遊戲會停住');
    bad.push(...await layout(page));
    await page.screenshot({ path: resolve(root, `tests/shots/volume-${g.replace('.html', '')}-${w}x${h}.png`) });

    await page.evaluate(() => { said.length = 0; });
    await page.click('#volMute'); await page.waitForTimeout(300);
    if (g !== 'guess-sound.html' && level && await page.$('#again') && !await page.evaluate(() => said.length)) bad.push('打開聲音後沒有重說題目');
    await page.click('#volMute');
    const stored = await page.evaluate(() => ({ ...localStorage }));
    await page.reload();
    // 測試用的瀏覽器剛啟動時，重新整理偶爾會清空整個 localStorage（和遊戲無關），放回去再開一次
    if (await page.evaluate(d => !localStorage.length && (Object.assign(localStorage, d), true), stored)) await page.reload();
    await page.waitForTimeout(300);
    if (!await page.evaluate(() => VOL.muted && VOL.level === 1 && document.querySelector('#volMute').className === 'off')) bad.push('重開後忘記音量');
    if (await speak() !== undefined) bad.push('重開後靜音失效');
  } catch (e) { bad.push(e.message.split('\n')[0]); }
  await page.close();
  report(`${g} ${w}x${h}`, bad);
}
// 猜猜誰在叫：可以作答時打開聲音，要先說完題目才播聲音
async function guessOrder() {
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 }, hasTouch: true }), bad = [];
  page.on('pageerror', e => bad.push('錯誤 ' + e.message));
  await page.addInitScript(fakeSpeech);
  await page.goto(pathToFileURL(resolve(root, 'games/guess-sound.html')).href);
  await page.click('#volMute'); await page.click('.lv');
  try {
    const playing = on => page.waitForFunction(on => document.querySelector('#ear').classList.contains('play') === on, on, { timeout: 20000, polling: 30 });
    await playing(true); await playing(false); await page.waitForTimeout(200); // 第一次播完，輪到孩子作答
    const order = await page.evaluate(() => new Promise(r => {
      const log = [], real = speechSynthesis.speak, ear = document.querySelector('#ear');
      speechSynthesis.speak = u => { const end = u.onend; log.push('說'); u.onend = () => { log.push('說完'); end?.(); }; real(u); };
      new MutationObserver(() => { if (ear.classList.contains('play') && log.at(-1) !== '播') log.push('播'); }).observe(ear, { attributes: true });
      document.querySelector('#volMute').click(); setTimeout(() => r(log.join()), 1500);
    }));
    if (order !== '說,說完,播') bad.push('題目和聲音的順序不對：' + order);
  } catch (e) { bad.push(e.message.split('\n')[0]); }
  await page.close(); report('guess-sound.html 打開聲音的順序', bad);
}
const jobs = games.flatMap(g => sizes.map(([w, h]) => [g, w, h]));
await Promise.all([1, 2, 3, 4].map(async () => { while (jobs.length) await check(...jobs.shift()); }));
await guessOrder();
await browser.close();
process.exit(failed ? 1 : 0);
