// 「回首頁後立刻再開新局」檢查。
// CLAUDE.md 的規則：回首頁後再開新局時，舊的 setTimeout 不能跑進新局。
//
// 做法：自動玩每個等級。每當遊戲在一個還沒測過的位置排了計時器（或動畫結束、語音結束的回呼），
// 就馬上回首頁、再點同一個等級，然後等舊的計時器全部跑完。舊計時器只要出錯、改到新局的畫面
// 或在新局說話，就算失敗，並回報它在遊戲檔的第幾行。整局能玩到結束卡片、沒有新位置時才算測完。
import { pathToFileURL } from 'node:url';

const SPEED = 4;            // 計時器和飛行動畫一起加速，先後順序不變
const RUN_LIMIT = 60_000;   // 加速後，一局最多玩這麼久；超過就是卡住了
const MAX_RUNS = 80;

// 在遊戲載入前執行（瀏覽器裡）
function instrument(SPEED) {
  const native = { set: setTimeout.bind(window), clear: clearTimeout.bind(window), raf: requestAnimationFrame.bind(window), caf: cancelAnimationFrame.bind(window), micro: queueMicrotask.bind(window), now: performance.now.bind(performance) };
  // 用 requestAnimationFrame 做的動畫看的是時間，所以時鐘也一起加速
  performance.now = () => native.now() * SPEED;
  // 固定亂數，每次測試出的題目都一樣
  let seed = 20260101;
  Math.random = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  const T = window.__restart = { native, epoch: 0, restarted: false, pending: new Set(), sites: [], problems: [] };
  let active = null;   // 目前正在執行的回呼
  const file = location.pathname.split('/').pop();
  const siteOf = () => {
    const at = [...new Error().stack.matchAll(/([^/\s(]+\.html):(\d+):(\d+)/g)].filter(m => m[1] === file).map(m => `${m[2]}:${m[3]}`);
    return { key: at.slice(0, 2).join(' < '), line: at[0]?.split(':')[0] };
  };
  const track = () => {
    const site = siteOf(), c = { epoch: active ? active.epoch : T.epoch, line: site.line };
    // 舊計時器在新局裡又排的計時器，都算在最早那一個頭上，回報時才看得出源頭
    if (active && stale(active)) c.line = active.line;
    T.pending.add(c);
    if (site.key) T.sites.push(site.key);
    return c;
  };
  const stale = c => T.restarted && c.epoch < T.epoch;
  const problem = (c, what) => T.problems.push({ line: c.line, what });
  const run = (c, fn, self, args) => {
    T.pending.delete(c);
    observer.takeRecords();
    active = c;
    // 一個回呼引發的 microtask（例如 await 之後的程式）也算在它頭上
    let depth = 0;
    const settle = () => { if (++depth < 12) native.micro(settle); else { inspect(observer.takeRecords()); active = null; } };
    native.micro(settle);
    try { return fn.apply(self, args); }
    catch (e) { if (c.epoch < T.epoch) problem(c, '出錯：' + e.message); throw e; }
    finally { inspect(observer.takeRecords()); }
  };
  const label = n => n.id ? '#' + n.id : n.classList?.length ? '.' + n.classList[0] : n.nodeName.toLowerCase();
  const inspect = records => {
    if (!active || !stale(active)) return;
    for (const m of records) {
      if (m.type === 'attributes' && m.target.getAttribute(m.attributeName) === m.oldValue) continue;
      problem(active, `改到新局的畫面 ${label(m.target)}`);
    }
  };
  const observer = new MutationObserver(inspect);
  document.addEventListener('DOMContentLoaded', () => {
    for (const id of ['game', 'veil']) {
      const el = document.getElementById(id);
      if (el) observer.observe(el, { subtree: true, childList: true, characterData: true, attributes: true, attributeOldValue: true });
    }
  });

  const timers = new Map();
  window.setTimeout = (fn, ms = 0, ...args) => {
    const c = track(), id = native.set(() => { timers.delete(id); run(c, fn, window, args); }, ms / SPEED);
    timers.set(id, c);
    return id;
  };
  window.clearTimeout = id => { T.pending.delete(timers.get(id)); timers.delete(id); native.clear(id); };
  const frames = new Map();
  window.requestAnimationFrame = fn => {
    const c = track(), id = native.raf(t => { frames.delete(id); run(c, fn, window, [t * SPEED]); });
    frames.set(id, c);
    return id;
  };
  window.cancelAnimationFrame = id => { T.pending.delete(frames.get(id)); frames.delete(id); native.caf(id); };

  const animate = Element.prototype.animate;
  Element.prototype.animate = function (...a) { const an = animate.apply(this, a); an.playbackRate = SPEED; return an; };
  const finish = Object.getOwnPropertyDescriptor(Animation.prototype, 'onfinish');
  Object.defineProperty(Animation.prototype, 'onfinish', {
    configurable: true, get: finish.get,
    set(fn) { const c = track(); finish.set.call(this, function (e) { run(c, fn, this, [e]); }); },
  });

  // 測試環境沒有中文語音，用假的語音：馬上唸完，cancel 時照瀏覽器的行為送出 error
  let speaking = null;
  const end = name => { const s = speaking; speaking = null; if (!s) return; native.clear(s.timer); native.set(() => { if (s.u[name]) run(s.c, s.u[name], s.u, [{}]); else T.pending.delete(s.c); }, 0); };
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
    getVoices: () => [], cancel: () => end('onerror'),
    speak(u) {
      if (active && stale(active)) problem(active, `在新局說話「${u.text}」`);
      end('onerror');
      speaking = { u, c: track(), timer: native.set(() => end('onend'), 200 / SPEED) };
    },
  } });
}

// 自動玩：每次呼叫點一下（瀏覽器裡）。答錯沒有懲罰，所以大多數遊戲輪流點每個選項就會過關。
function installPlayer() {
  const all = s => [...document.querySelectorAll(s)], one = s => document.querySelector(s);
  let turn = 0, thing = 0, mismatched = false;
  const press = el => { const b = el.getBoundingClientRect(), o = { bubbles: true, cancelable: true, pointerId: 1, clientX: b.x + b.width / 2, clientY: b.y + b.height / 2 }; el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', o)); };
  const rotate = (list, tap) => { if (list.length) tap(list[turn++ % list.length]); };

  const pairs = () => {   // 翻牌：先故意翻錯一次，再照著配對
    const cards = all('.mc:not(.ok)'), open = cards.filter(c => c.classList.contains('open')), shut = cards.filter(c => !c.classList.contains('open'));
    const pic = c => c.querySelector('.face').innerHTML;
    if (!shut.length || open.length > 1) return;
    if (!open.length) return shut[0].click();
    const other = !mismatched && shut.find(c => pic(c) !== pic(open[0]));
    if (other) { mismatched = true; return other.click(); }
    shut.find(c => pic(c) === pic(open[0]))?.click();
  };
  const bear = () => {    // 熊熊：看題目算出盤子上要有幾個，少了就放、多了就拿走
    if (one('.flyer')) return;
    const kind = el => el.querySelector('use')?.getAttribute('href');
    const want = all('#req .ri').map(ri => {
      const s = ri.querySelector('b').textContent.trim(); let m, n = NaN;
      if (/^\d+$/.test(s)) n = +s;
      else if (m = s.match(/^(\d+) \+ (\d+)$/)) n = +m[1] + +m[2];
      else if (m = s.match(/^\d+ \+ \? = (\d+)$/)) n = +m[1];
      else if (m = s.match(/^(\d+) − (\d+)$/)) n = m[1] - m[2];
      return { t: kind(ri), n };
    });
    for (const { t, n } of want) {
      const on = all('#slots .slot').filter(s => kind(s) === t);
      if (on.length < n) return all('#basket .fruit:not(.gone)').find(f => kind(f) === t)?.click();
      if (on.length > n) return on.find(s => !s.classList.contains('fixed'))?.click();
    }
    if (want.every(w => w.n >= 0) && !one('#done').hidden) one('#done').click();
  };
  const link = () => {
    const sel = one('.node.sel');
    const to = sel ? all('.node:not(.done)').find(n => n !== sel && n.dataset.id === sel.dataset.id) : one('.node:not(.done)');
    if (to) press(to);
  };
  const tap = el => el?.click();
  const tidy = () => {    // 兔兔：手上有東西就輪流點箱子，沒有就輪流點東西
    if (one('.hint')) return tap(one('.hint'));
    if (!one('.it.up:not(.gone)')) return tap(all('.it:not(.gone)')[thing++ % all('.it:not(.gone)').length]);
    rotate(all('.bx'), tap);   // 東西和箱子分開輪流，才不會一直點到同一個箱子
  };
  const life = () => {    // 生活應用：有提示就跟著點；要按確認的，每四下按一次；倒垃圾先選東西再點桶子
    if (one('.hint')) return tap(one('.hint'));
    if (one('#done') && turn % 4 === 3) { turn++; return tap(one('#done')); }
    if (one('.bin')) return rotate(all(one('.ch.sel') ? '.bin' : '.ch:not(.gone)'), tap);
    rotate(all('.ch:not(.gone), .g, .coin'), tap);
  };
  const fresh = () => {   // 松鼠分果果之後的新遊戲：有提示就跟著點，要按確認的每四下按一次
    if (one('.hint')) return tap(one('.hint'));
    if (one('#done') && turn % 4 === 3) { turn++; return tap(one('#done')); }
    const list = all('.ch:not(.gone), .give, button.hand, .plate, .spot:not(.used), .cell, #go, .slot[data-i]:not(.full), .col, .fr, .thing:not(.done), button.pad, button.bug, .stn, .drum, .key, .cup:not(.empty)');   // 不照固定間隔輪流，才不會每次都在說話時點到同一個
    tap(list[Math.floor(turn++ * 1.618) % list.length]);
  };
  window.__playOnce = () => {
    if (one('html[data-kit]')) return fresh();
    if (one('#crocBox')) return one('#next').hidden ? rotate(all('.num'), tap) : tap(one('#next'));
    if (one('#boxes')) return tidy();
    if (one('#cards, #src')) return life();
    if (one('#basket')) return bear();
    if (one('.mc')) return pairs();
    if (one('.node')) return link();
    if (one('#bub')) return press(one('#bub'));
    if (one('.pk')) { const up = one('.pk.up'); return up && press(up); }
    if (one('.ch')) return rotate(all('.ch'), press);
    if (one('.ok')) return;   // 已經答對，等下一題
    if (one('.act[data-a="cross"]')) {   // 小象過馬路中班：等畫面上沒有車再按走，一直按不算
      const s = one('.scene').getBoundingClientRect();
      if (all('.drive').some(c => { const b = c.getBoundingClientRect(); return b.right > s.left && b.left < s.right; })) return;
      return one('.act[data-a="cross"]').click();
    }
    if (one('.board') && one('.pc.sel')) {   // 形狀火車中班：選好形狀，再點火車上要放的位置
      const to = all(`.part[data-t="${one('.pc.sel').dataset.t}"]:not(.in)`)[0];
      if (to) { const b = to.getBoundingClientRect(); return to.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: b.x + b.width / 2, clientY: b.y + b.height / 2 })); }
    }
    rotate(all('.pc, .opt, .step, .act, .hz').filter(b => !b.matches('.no, .used, .done')), b => b.click());
  };
}

// 玩一局，直到出現沒測過的位置或玩完（瀏覽器裡）
async function playRound({ level, tested, limit }) {
  const T = window.__restart, one = s => document.querySelector(s);
  const sleep = ms => new Promise(r => T.native.set(r, ms));
  const open = () => document.querySelectorAll('#home .lv, #home .mode')[level].click();
  const seen = new Set(tested);
  T.sites.length = 0;
  open();
  const until = T.native.now() + limit;
  let next = 0;
  while (T.native.now() < until) {
    const site = T.sites.find(s => !seen.has(s));
    if (site) {
      const leave = () => { T.epoch++; T.restarted = true; };
      if (one('#homeBtn')) { one('#homeBtn').click(); leave(); }
      else {                 // 泡泡啵啵啵：要按住才會回首頁
        one('#holdBtn').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
        while (one('#home').hidden) { if (T.native.now() > until) return { stuck: '按住回首頁沒有反應' }; await sleep(2); }
        leave();
      }
      one('#veil').hidden = true;
      open();
      const drained = T.native.now() + 15000;
      while ([...T.pending].some(c => c.epoch < T.epoch) && T.native.now() < drained) await sleep(5);
      await sleep(30);
      return { site, problems: T.problems };
    }
    if (!one('#veil').hidden) return { finished: true, problems: T.problems };
    if (T.native.now() > next) { window.__playOnce(); next = T.native.now() + 40; }
    await sleep(5);
  }
  return { stuck: '沒辦法玩到結束卡片' };
}

/** 檢查一個遊戲。limit 用來限制同時開幾個分頁。回傳 { skipped } 或 { tested, failures }。 */
export async function checkRestart(browser, file, limit = job => job()) {
  const url = pathToFileURL(file).href;
  const withPage = job => limit(async () => {
    const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, hasTouch: true });
    try { return await job(page); } finally { await page.close(); }
  });
  const levels = await withPage(async page => {
    await page.goto(url);
    return page.evaluate(() => document.querySelectorAll('#home .lv, #home .mode').length);
  });
  if (!levels) return { skipped: '沒有首頁' };

  const results = await Promise.all(Array.from({ length: levels }, (_, level) => withPage(async page => {
    const name = `第 ${level + 1} 個等級`, errors = new Set(), tested = [], found = [];
    const fail = (where, what) => found.push([where, what]);
    page.on('pageerror', e => errors.add(e.message));
    await page.addInitScript(instrument, SPEED);
    await page.addInitScript(installPlayer);
    let done = false;
    for (let i = 0; i < MAX_RUNS && !done; i++) {
      await page.goto(url);
      const r = await page.evaluate(playRound, { level, tested, limit: RUN_LIMIT });
      for (const p of r.problems ?? []) { fail(`第 ${p.line} 行的舊計時器`, p.what); errors.delete(p.what.replace('出錯：', '')); }
      if (r.stuck) fail(name, r.stuck);
      if (r.site) tested.push(r.site); else done = true;
    }
    if (!done) fail(name, `測了 ${MAX_RUNS} 次還有新的計時器位置，沒有測完`);
    for (const e of errors) fail(name, 'JavaScript 錯誤：' + e);
    return { tested: tested.length, found };
  })));
  const failures = new Map();   // 源頭 -> 造成的結果
  for (const [where, what] of results.flatMap(r => r.found)) failures.set(where, (failures.get(where) ?? new Set()).add(what));
  return {
    tested: results.reduce((n, r) => n + r.tested, 0),
    failures: [...failures].map(([where, what]) => `${where}：${[...what].slice(0, 3).join('；')}${what.size > 3 ? `…等 ${what.size} 項` : ''}`),
  };
}
