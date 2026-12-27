// 實際玩一段龍蛋寶寶：孵蛋、取名、吃東西、清潔、數一數、看醫生，晚上再打開吃晚餐、睡覺。
// 時鐘固定在台灣時間，才不會因為測試在白天或晚上執行而有不同結果。
import { pathToFileURL } from 'node:url';

/** 回傳失敗說明的陣列；空陣列代表整段都玩得過去。 */
export async function playDragonEgg(browser, file, shot) {
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, timezoneId: 'Asia/Taipei', locale: 'zh-TW' });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push('JavaScript 錯誤：' + e.message));

  let step = '';
  const text = sel => page.locator(sel).innerText();
  const until = async (what, read, ok) => {   // 等到畫面符合預期，等不到就說明看到什麼
    let got;
    for (let i = 0; i < 50; i++) { got = await read(); if (ok(got)) return got; await page.waitForTimeout(100); }
    throw new Error(`${what}，實際是「${got}」`);
  };
  const says = part => until(`應該說「${part}」`, () => text('#bubble'), t => t.includes(part));
  const meter = async key => +(await text(`#m-${key} span:last-child`));
  const act = id => page.locator(`#a-${id}`).tap();
  const choose = async (menu, item) => { await act(menu); await page.locator(`#box .item[data-id="${item}"]`).tap(); };

  try {
    await page.clock.install({ time: new Date('2026-01-10T10:00:00+08:00') });
    await page.goto(pathToFileURL(file).href);

    step = '孵蛋前不能餵食';
    await act('feed'); await says('我還是一顆蛋');

    step = '點五下孵蛋、取名字';
    for (let i = 0; i < 5; i++) await page.locator('#lcdBox').tap();
    await page.locator('#nameIn').fill('小火');
    await page.locator('#nf .go').tap();
    await says('我是小火');
    await until('等級應該是寶寶', () => text('#stageT'), t => t.includes('寶寶') && t.includes('白天'));

    step = '吃飯';
    const hungry = await meter('hunger');
    await choose('feed', 'rice'); await says('吃飯飯');
    await until(`肚子應該比 ${hungry} 高`, () => meter('hunger'), v => v > hungry);

    step = '吃飽了會拒絕';
    await choose('feed', 'fish'); await says('我吃飽了');
    await page.locator('#box .x').tap();

    step = '沒刷牙不能睡、刷牙後白天不想睡';
    await act('sleep'); await says('要先刷牙');
    await choose('clean', 'brush'); await says('牙齒亮晶晶');
    await act('sleep'); await says('現在是白天');

    step = '沒生病不用吃藥';
    await act('doctor'); await says('沒有生病不用吃藥');

    step = '數一數：第一題先答錯再答對，共三題';
    await choose('play', 'count');
    for (let i = 1; i <= 3; i++) {
      await until(`應該到第 ${i} 題`, () => text('#box'), t => t.includes(`第 ${i} / 3 題`));
      const n = await page.locator('#box .tf i.a').count();
      if (i === 1) {
        await page.locator(`#box .ch button:not([data-v="${n}"])`).first().tap();
        await until('答錯的選項應該變淡，而且留在同一題', () => page.locator('#box .ch button.no').count(), c => c === 1);
      }
      await page.locator(`#box .ch button[data-v="${n}"]`).tap();
    }
    await until('應該得到 2 顆星星', () => text('#box'), t => t.includes('得到 2 顆星星'));
    if (shot) await page.screenshot({ path: shot });
    await page.locator('#doneG').tap();
    await until('上方的星星應該是 2', () => text('#starN'), t => t === '2');

    step = '玩完手髒，要先洗手才能吃';
    await choose('feed', 'apple'); await says('要先洗手');
    await choose('clean', 'hand'); await says('搓搓手心');
    await choose('feed', 'apple'); await says('蘋果甜甜的');
    await choose('clean', 'brush'); await says('牙齒亮晶晶');

    step = '關掉網頁，晚上 9 點再打開：記得名字、肚子餓了';
    await page.goto('about:blank');
    await page.clock.setSystemTime(new Date('2026-01-10T21:00:00+08:00'));
    await page.goto(pathToFileURL(file).href);
    await says('小火：我肚子餓了');
    await until('應該是晚上', () => text('#stageT'), t => t.includes('晚上'));

    step = '隔太久手又髒了，洗手、吃晚餐、刷牙';
    await choose('feed', 'veg'); await says('要先洗手');
    await choose('clean', 'hand'); await says('搓搓手心');
    await choose('feed', 'veg'); await says('吃青菜');
    await choose('clean', 'brush'); await says('牙齒亮晶晶');

    step = '晚上睡覺，不能馬上叫起床';
    await act('sleep'); await says('晚安');
    await until('按鈕應該變成起床', () => text('#a-sleep'), t => t.includes('起床'));
    await act('sleep'); await says('還是晚上');
    return errors;
  } catch (e) {
    return [`「${step}」${e.message.split('\n')[0]}`, ...errors];
  } finally { await context.close(); }
}
