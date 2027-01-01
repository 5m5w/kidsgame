// 每個遊戲的玩法圖片要拍什麼。沒寫的就用預設：三個等級各拍一張，開始 3.5 秒後的畫面。
// l 第幾個等級、wait 開始後等幾毫秒、act 拍之前先做的事（可以寫好幾步）、after 每一步之後等多久、seed 換一組題目、
// w/h 視窗大小（愈小、圖裡的東西看起來愈大）、clip 拍哪一塊（full 是整個畫面、top 從上面多少開始）、
// sel 圖片要放在哪個按鈕上（預設是 .lv）、css 這個遊戲首頁另外要加的樣式、none 不拍
const click = (sel, i = 0) => `document.querySelectorAll(${JSON.stringify(sel)})[${i}]?.click()`;
export const SHOTS = {
  'tiny-tap': { none: true },
  // 鱷魚先選玩法再選關卡，所以圖片放在玩法按鈕上
  'croc-numbers': {
    all: { clip: 'full', top: 70, h: 690, seed: 3 }, sel: ['cmp', 'ex', 'cnt', 'find'].map(m => `.home .md[data-m="${m}"]`),
    css: ':root{--n:4}\n.home .lv::before{display:none}\n.home .lv{min-height:92px}\n.home .hero{flex-basis:170px}\n.home .md i{display:none}\n@media(orientation:portrait){.home .lv{width:calc(25% - 11px)}}\n',
    shots: ['cmp', 'ex', 'cnt', 'find'].map(m => ({ l: 1, before: click(`.md[data-m="${m}"]`) })),
  },
  'memory-cards': {
    all: { clip: '#board', w: 760, h: 700 },
    shots: [
      { l: 0, wait: 5500, act: [click('.mc', 1), click('.mc', 6)] },
      { l: 1, act: [click('.mc', 1), click('.mc', 6)] },
      { l: 2, w: 860, act: [click('.mc', 1), click('.mc', 8)] },
      { l: 3, w: 940, act: [click('.mc', 2), click('.mc', 9)] },
    ],
  },
  'bear-fruit': { all: { clip: 'full', top: 70, h: 690 }, shots: [{ l: 0, seed: 5, act: click('.fruit') }, { l: 1, seed: 12, act: click('.fruit') }, { l: 2, seed: 7 }] },
  'bunny-tidy': { all: { clip: 'full', top: 70, h: 690 } },
  'shape-train': { all: { clip: '.scene' } },
  'guess-sound': { all: { w: 700, h: 620, seed: 4 }, shots: [{ l: 0 }, { l: 1 }, { l: 2 }] },
  'hide-and-seek': { all: { w: 640, h: 560 }, shots: [{ l: 0, act: [click('.mc'), click('.mc', 1)], after: 300 }, { l: 1, w: 560, wait: 9000 }, { l: 2, seed: 3 }] },
  'rainbow-beads': { all: { w: 760, h: 560 }, shots: [{ l: 0 }, { l: 1 }, { l: 2 }] },
  'street-safety': { all: { w: 700, h: 640, clip: '#stage' }, shots: [
    { l: 0, act: ["G.rounds[0]='sig';G.handTaught=true;signalRound(false);document.querySelector('[data-a=hand]')?.click()"], after: 2500, clip: '.scene', crop: [.2, 0, .7] },
    { l: 1, h: 780, act: ["G.rounds[0]='look';lookRound()"] },
    { l: 2, clip: '.scene', seed: 3, act: ["G.rounds[0]='spot';spotRound()"] }] },
  'dog-dress': { all: { seed: 9 } },
  'firefly-glow': { shots: [{ l: 0, wait: 2700 }, { l: 1, wait: 3300 }, { l: 2, wait: 3900 }] },
  'hamster-hide': { shots: [{ l: 0, act: click('.spot'), after: 300 }, { l: 1 }, { l: 2 }] },
  'hedgehog-catch': { all: { act: "if(!G.p.f)spawn();G.p.f.t=G.p.ms*.3;G.p.f.e.style.top='42%'", after: 50, wait: 5400 }, shots: [{ l: 0 }, { l: 1, seed: 2 }, { l: 2, seed: 4 }] },
  'mouse-maze': { shots: [{ l: 0 }, { l: 1 }, { l: 2, act: 'G.round=2;next()' }] },
  'penguin-freeze': { shots: [{ l: 0 }, { l: 1, act: "phase('stop');G.p.at=3;scene()" }, { l: 2, act: "phase('go');G.p.at=3;G.p.peek=true;scene()" }] },
  // 太短，撲通掉進水裡；兩條河；起霧了要用數的
  'giraffe-measure': { shots: [
    { l: 0, wait: 900, seed: 3, act: "{const p=G.p,a=p.pals[0];hush();p.on=[{n:p.tray.find(n=>n<p.rv[0]),x:p.rx[0],y:0,r:22}];p.res=true;a.m='ha';a.x=p.rx[0]+p.rv[0]-1;a.y=DIP;p.dx=a.x;p.drops=.4;p.hd={x:a.x+.2,y:-1};pose()}", after: 50 },
    { l: 1, wait: 900, act: 'hush();G.round=2;next()' }, { l: 2, wait: 900, act: 'hush();G.round=3;next()' }] },
  // 直接擺出這一級的題目：一球、兩球、不同口味疊三球
  'icecream-bear': { shots: [
    { l: 0, act: "{const w=G.p.meet;G.p={want:[w[0]],opts:[w[0],w[1]]};render(G.p);layout();G.p.got=[w[0]];paint(true,'happy')}" },
    { l: 1, act: "{const w=G.p.meet;G.p={k:w[1],n:2,one:[[w[1],2],[w[1],1],[w[2],2],[w[2],1]]};render(G.p);layout();G.p.got=[w[1],w[1]];paint(true,'happy')}" },
    { l: 2, act: "{const w=G.p.meet;G.p={want:w.slice(0,3),opts:w};render(G.p);layout();G.p.got=w.slice(0,3);paint(true,'happy')}" }] },
  'squirrel-share': { shots: [{ l: 0, act: click('.give') }, { l: 1, act: [click('.give'), click('.give', 1), click('.give')] }, { l: 2, act: [click('.give'), click('.give', 1), click('.give', 2)] }] },
  'robot-home': { all: { w: 860, h: 700 }, shots: [{ l: 0, seed: 3 }, { l: 1 }, { l: 2 }] },
  'ladybug-dots': { shots: [{ l: 0 }, { l: 1, act: "document.querySelector('#pal').classList.add('open')" }, { l: 2 }] },
  'cat-shop': { shots: [{ l: 0 }, { l: 1 }, { l: 2, act: [click('.coin'), click('.coin')] }] },
  // 天氣選對了，窗外才會變
  'sloth-weather': { all: { act: "G.busy=false;choose(G.p,G.p.w,card(G.p.opts.indexOf(G.p.w)))", after: 300 }, shots: [{ l: 0, seed: 2 }, { l: 1, seed: 5 }, { l: 2, seed: 2, act: 'G.round=1;next()', after: 900 }] },
  'cow-tomato': { shots: [{ l: 0, act: 'G.round=1;next()' }, { l: 1, act: 'G.round=3;next()' }, { l: 2, act: 'G.round=3;next()' }] },
  'koala-doctor': { shots: [{ l: 0, act: 'G.round=1;next()' }, { l: 1, seed: 3 }, { l: 2, act: 'G.round=4;next()' }] },
  'sheep-metro': { shots: [{ l: 0 }, { l: 1 }, { l: 2, act: 'G.round=2;next()' }] },
  'hippo-opposites': { shots: [{ l: 0 }, { l: 1 }, { l: 2, act: 'G.round=3;next()' }] },
  'chick-calendar': { shots: [{ l: 0 }, { l: 1 }, { l: 2, seed: 4 }] },
  'meerkat-detective': { shots: [{ l: 0 }, { l: 1 }, { l: 2, act: 'G.round=3;next()' }] },
  'chameleon-switch': { shots: [{ l: 0 }, { l: 1 }, { l: 2, act: 'G.round=G.rounds.findIndex(x=>x.rule==="s");next()' }] },
  // 直接擺到玩到一半的畫面：隨便敲、照歌譜敲、少了一個音
  'pig-xylophone': { shots: [{ l: 0, wait: 900, act: 'G.p.i=3;marks(G.p)' }, { l: 1, wait: 900, act: 'hush();G.p.i=3;spot(G.p)' }, { l: 2, wait: 900, act: 'hush();G.round=3;next()', after: 500 }] },
  'lion-band': { shots: [{ l: 0, wait: 900, act: 'hush();G.round=1;next()', after: 500 }, { l: 1, wait: 900 }, { l: 2, wait: 900, seed: 3, act: 'hush();G.round=3;next()', after: 500 }] },
};
