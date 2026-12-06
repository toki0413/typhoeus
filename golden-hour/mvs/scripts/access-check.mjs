import { launchBrowser, screenshot, startServer } from './browser-harness.mjs';

/**
 * 特殊通行回归：
 * - 经典户型从 202 翻窗到消防梯，再爬梯到屋顶（脚底 y=6）；
 * - 跃层从花园房经消防梯到阳台、再翻窗进入 202-F2；
 * - 攀爬途中按 D 只清除后续翻窗队列，不中断当前攀爬。
 *
 * 跃层的起点通过真实存档恢复放置，不修改业务代码或运行状态。
 */

const server = await startServer(5218);
const { browser, page, errors } = await launchBrowser({ width: 1280, height: 800 });
const base = `${server.url}building.html`;
let failed = false;

function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failed = true;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function skipQuiz() {
  const visible = await page
    .$eval('#quiz', (node) => node.classList.contains('show'))
    .catch(() => false);
  if (!visible) return;
  await page.click('#quiz [data-quiz-action="skip"]');
  await page.waitForFunction(() => !document.getElementById('quiz')?.classList.contains('show'), {
    timeout: 5000,
  });
}

async function load(url) {
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });
  await skipQuiz();
  await page.waitForSelector('#routes', { timeout: 10000 });
}

async function debug() {
  return page.evaluate(() => window.__ghStage.debug());
}

async function waitRoom(room, timeout = 45000) {
  await page.waitForFunction(
    (expected) => window.__ghStage?.debug().room === expected,
    { timeout },
    room
  );
  return debug();
}

async function clickAccess(pattern) {
  const clicked = await page.evaluate((source) => {
    const button = [...document.querySelectorAll('#routes [data-access-link]')].find((node) =>
      (node.textContent ?? '').includes(source)
    );
    if (!(button instanceof HTMLButtonElement)) return null;
    const id = button.dataset.accessLink;
    button.click();
    return id ?? null;
  }, pattern);
  if (!clicked) throw new Error(`找不到通道按钮：${pattern}`);
  return clicked;
}

async function chooseTransitRoute(pattern) {
  const index = await page.evaluate((source) => {
    const buttons = [...document.querySelectorAll('#routes [data-route]')];
    const found = buttons.find((node) => (node.textContent ?? '').includes(source));
    return found ? Number(found.dataset.route) : -1;
  }, pattern);
  if (index < 0) throw new Error(`找不到路线：${pattern}`);
  await page.click(`#routes [data-route="${index}"]`);
}

async function makeSaveFixture(room) {
  await page.click('#save-btn');
  await page.waitForFunction(() =>
    Object.keys(window.localStorage).some((key) => key.startsWith('gh-save:'))
  );
  const key = await page.evaluate(() =>
    Object.keys(window.localStorage).find((item) => item.startsWith('gh-save:'))
  );
  const save = JSON.parse(await page.evaluate((id) => localStorage.getItem(id), key));
  save.currentRoom = room;
  save.actor = { ...save.actor, x: 0, z: 0 };
  await page.evaluate(([id, value]) => localStorage.setItem(id, value), [
    key,
    JSON.stringify(save),
  ]);
  return { key, save };
}

async function restoreFixture(url, key, save) {
  await page.evaluate(([id, value]) => localStorage.setItem(id, value), [
    key,
    JSON.stringify(save),
  ]);
  await load(url);
  await page.click('#continue-btn');
  await waitRoom(save.currentRoom, 15000);
}

try {
  await load(`${base}?layout=classic&zones=multi&seed=1`);
  await page.waitForSelector('#routes [data-route]', { timeout: 10000 });
  await page.click('#routes [data-route]');
  const arrived202 = await waitRoom('room-202-F1', 120000);
  check('经典路线真实抵达 202', Math.abs(arrived202.feetY - 3) < 0.2, `y=${arrived202.feetY}`);

  await clickAccess('翻窗');
  await waitRoom('escape-F1', 30000);
  check('202 翻窗进入消防梯间', true);

  await clickAccess('攀爬消防梯');
  const roof = await waitRoom('roof', 40000);
  check('消防梯真实爬到屋顶 y=6', roof.feetY >= 5.8, `room=${roof.room} y=${roof.feetY}`);
  await screenshot(page, 'access-classic-roof');

  const duplexUrl = `${base}?mission=duplex-electric&zones=multi&seed=1`;
  await load(duplexUrl);
  const fixture = await makeSaveFixture('garden-F1');

  await restoreFixture(duplexUrl, fixture.key, fixture.save);
  await chooseTransitRoute('消防梯');
  await waitRoom('balcony-F2', 40000);
  const entered202 = await waitRoom('room-202-F2', 30000);
  check(
    '跃层消防梯后续接翻窗进入 202-F2',
    entered202.room === 'room-202-F2' && entered202.feetY >= 5.8,
    `room=${entered202.room} y=${entered202.feetY}`
  );

  await restoreFixture(duplexUrl, fixture.key, fixture.save);
  await chooseTransitRoute('消防梯');
  await page.waitForFunction(() => window.__ghStage?.debug().feetY > 3.4, { timeout: 30000 });
  await page.keyboard.down('KeyD');
  await waitRoom('balcony-F2', 40000);
  await page.keyboard.up('KeyD');
  await sleep(3500);
  const afterCancel = await debug();
  check(
    '攀爬中按 D 只取消后续翻窗',
    afterCancel.room === 'balcony-F2',
    `room=${afterCancel.room} y=${afterCancel.feetY}`
  );
  await screenshot(page, 'access-duplex-cancelled-window');

  const internalFixture = await makeSaveFixture('room-202-F1');
  await restoreFixture(duplexUrl, internalFixture.key, internalFixture.save);
  await clickAccess('沿楼梯上楼');
  const internalUp = await waitRoom('room-202-F2', 30000);
  check(
    '跃层房间内楼梯真实上到 F2',
    internalUp.room === 'room-202-F2' && internalUp.feetY >= 5.8,
    `room=${internalUp.room} y=${internalUp.feetY}`
  );

  check('无页面级异常', errors.length === 0, errors.join(' | '));
} catch (error) {
  failed = true;
  console.error('通行回归失败：', error);
  console.error('页面错误：', errors);
  await screenshot(page, 'access-check-failure').catch(() => undefined);
} finally {
  await browser.close();
  server.stop();
}

process.exit(failed ? 1 : 0);
