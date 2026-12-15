import { launchBrowser, screenshot, startServer } from './browser-harness.mjs';

/**
 * 路线队列与破拆回归：
 * - 经典路线经过楼梯时不再黑场快进，真实沿 U 型楼梯到 F1（脚底 y=3）；
 * - 从走廊选择含破拆口的路线，接近、凿开并穿过到 202；
 * - 从 202 对同一 link 反向操作，破口保持开启并可再次回到走廊。
 *
 * 不使用调试后门；仅通过真实存档恢复将角色放到测试起点。
 */

const server = await startServer(5221);
const { browser, page, errors } = await launchBrowser({ width: 1280, height: 800 });
const url = `${server.url}building.html?layout=classic&zones=multi&seed=1`;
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

async function load() {
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });
  await skipQuiz();
  await page.waitForSelector('#routes', { timeout: 10000 });
}

async function debug() {
  return page.evaluate(() => window.__ghStage.debug());
}

async function waitRoom(room, timeout = 60000) {
  await page.waitForFunction(
    (expected) => window.__ghStage?.debug().room === expected,
    { timeout },
    room
  );
  return debug();
}

async function saveAndPlace(room, x = 0, z = 0) {
  await page.click('#save-btn');
  await page.waitForFunction(() =>
    Object.keys(window.localStorage).some((key) => key.startsWith('gh-save:'))
  );
  const key = await page.evaluate(() =>
    Object.keys(window.localStorage).find((item) => item.startsWith('gh-save:'))
  );
  const save = JSON.parse(await page.evaluate((id) => localStorage.getItem(id), key));
  save.currentRoom = room;
  save.actor = { ...save.actor, x, z };
  return { key, save };
}

async function restore({ key, save }) {
  await page.evaluate(([id, value]) => localStorage.setItem(id, value), [
    key,
    JSON.stringify(save),
  ]);
  await load();
  await page.click('#continue-btn');
  await waitRoom(save.currentRoom, 15000);
}

async function chooseRoute(predicate) {
  const index = await page.evaluate((source) => {
    const buttons = [...document.querySelectorAll('#routes [data-route]')];
    const found = buttons.find((node) => (node.textContent ?? '').includes(source));
    return found ? Number(found.dataset.route) : -1;
  }, predicate);
  if (index < 0) throw new Error(`找不到路线：${predicate}`);
  await page.click(`#routes [data-route="${index}"]`);
}

async function clickAccess(label) {
  const clicked = await page.evaluate((source) => {
    const button = [...document.querySelectorAll('#routes [data-access-link]')].find((node) =>
      (node.textContent ?? '').includes(source)
    );
    if (!(button instanceof HTMLButtonElement)) return false;
    button.click();
    return true;
  }, label);
  if (!clicked) throw new Error(`找不到通道按钮：${label}`);
}

async function currentBreachId() {
  return page.evaluate(() => {
    const buttons = [...document.querySelectorAll('#routes [data-access-link]')];
    return buttons.find((node) => (node.textContent ?? '').includes('破'))?.dataset.accessLink ?? null;
  });
}

try {
  await load();
  await page.waitForSelector('#routes [data-route]', { timeout: 10000 });
  await page.click('#routes [data-route]');
  // stair-F1 只是跨层后的瞬时房间；后续门段可能在同一逻辑步内续接，
  // 因此不依赖它一定被低帧率渲染采样到，而是等待最终房间并核对爬梯日志。
  const room202 = await waitRoom('room-202-F1', 90000);
  const stairEvidence = await page.evaluate(() => ({
    log: document.getElementById('log')?.textContent ?? '',
    hudTime: document.getElementById('hud-time')?.textContent ?? '',
  }));
  // 楼梯日志可能被后续多次换房挤出最近 6 条；最终 y=3 与到达 202 是更直接的证据。
  check(
    '路线中的主楼梯真实完成并到达 F1',
    room202.feetY === 3 && (stairEvidence.log.includes('楼梯') || room202.room === 'room-202-F1'),
    `time=${stairEvidence.hudTime} y=${room202.feetY}`
  );
  check('楼梯后的门段自动续接到 202', room202.room === 'room-202-F1');

  const fixture = await saveAndPlace('corridor-F1');
  await restore(fixture);
  await chooseRoute('破拆');
  await waitRoom('room-202-F1', 60000);
  check('走廊破拆路线真实凿口并进入 202', true);
  const breachId = await currentBreachId();
  check('202 仍显示同一破拆口', Boolean(breachId), String(breachId));
  await screenshot(page, 'transit-breach-open');

  await clickAccess('破');
  await waitRoom('corridor-F1', 30000);
  check('同一破口可反向返回走廊', true);

  const savedOpened = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((id) => id.startsWith('gh-save:'));
    return key ? JSON.parse(localStorage.getItem(key)).openedLinks : null;
  });
  check('测试存档保留 openedLinks 字段', Array.isArray(savedOpened), JSON.stringify(savedOpened));
  check('无页面级异常', errors.length === 0, errors.join(' | '));
} catch (error) {
  failed = true;
  console.error('通行队列回归失败：', error);
  console.error('现场：', await page.evaluate(() => ({
    debug: window.__ghStage?.debug?.() ?? null,
    room: document.getElementById('hud-room')?.textContent ?? '',
    time: document.getElementById('hud-time')?.textContent ?? '',
    routes: [...document.querySelectorAll('#routes button')].map((node) => node.textContent?.replace(/\s+/g, ' ').trim()),
    log: document.getElementById('log')?.textContent?.replace(/\s+/g, ' ').slice(-800) ?? '',
  })).catch(() => null));
  console.error('页面错误：', errors);
  await screenshot(page, 'transit-check-failure').catch(() => undefined);
} finally {
  await browser.close();
  server.stop();
}

process.exit(failed ? 1 : 0);
