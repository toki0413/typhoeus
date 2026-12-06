import { launchBrowser, screenshot, startServer } from './browser-harness.mjs';

/**
 * 玩家视角回归：带离居民后站在房间内侧，点击“去门口”应自动走到出口，
 * 到达确认半径后自动交接，而不是在远处只报“离门口太远”。
 * 使用 2D 回退模式避免无 GPU 环境的软件渲染拖慢；不修改存档或运行状态。
 */
const server = await startServer(5223);
const { browser, page, errors } = await launchBrowser({ width: 1280, height: 800 });
const url = `${server.url}building.html?layout=classic&zones=multi&seed=1`;
let failed = false;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failed = true;
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

try {
  await page.evaluateOnNewDocument(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (String(type).startsWith('webgl')) return null;
      return original.call(this, type, ...args);
    };
  });
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });
  if (await page.$eval('#quiz', (node) => node.classList.contains('show')).catch(() => false)) {
    await page.click('#quiz [data-quiz-action="skip"]');
    await page.waitForFunction(() => !document.getElementById('quiz')?.classList.contains('show'));
  }
  await page.waitForSelector('#routes [data-route="0"]', { timeout: 10000 });
  const hint = await page.$eval('#routes .hint', (node) => node.textContent ?? '');
  check('2D 不提示不存在的地面点击', !hint.includes('点击地面'), hint);
  await page.click('#routes [data-route="0"]');
  await page.waitForFunction(
    () => (document.getElementById('hud-room')?.textContent ?? '').includes('客厅'),
    { timeout: 60000 }
  );
  await page.waitForSelector('#residents [data-rescue$=":carry"]', { timeout: 15000 });
  const carryStable = await page.evaluate(() => {
    const button = document.querySelector('#residents [data-rescue$=":carry"]');
    if (!(button instanceof HTMLButtonElement)) return false;
    return new Promise((resolve) => {
      const observer = new MutationObserver(() => resolve(false));
      observer.observe(document.getElementById('residents'), { childList: true });
      setTimeout(() => {
        observer.disconnect();
        resolve(button.isConnected && button === document.querySelector('#residents [data-rescue$=":carry"]'));
      }, 1400);
    });
  });
  check('血量刷新不重建救援按钮', carryStable);
  await page.click('#residents [data-rescue$=":carry"]');
  await page.waitForSelector('#residents [data-confirm]', { timeout: 15000 });
  await page.keyboard.down('KeyS');
  await sleep(2200);
  await page.keyboard.up('KeyS');
  await page.click('#save-btn');
  const distance = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((id) => id.startsWith('gh-save:'));
    const actor = JSON.parse(localStorage.getItem(key)).actor;
    return Math.hypot(actor.x + 2.4, actor.z);
  });
  check('测试起点离出口超过确认半径', distance > 1.5, `distance=${distance.toFixed(2)}`);
  const buttonText = await page.$eval('#residents [data-confirm]', (node) => node.textContent ?? '');
  check('远处交接按钮明确为去门口', buttonText.includes('去门口'), buttonText.trim());

  await page.click('#residents [data-confirm]');
  await page.waitForFunction(
    () => (document.getElementById('hud-resident')?.textContent ?? '').includes('1/10'),
    { timeout: 20000 }
  );
  check('自动到门口并确认第一人', true);
  check('无页面级异常', errors.length === 0, errors.join(' | '));
  await screenshot(page, 'escort-walk-confirm');
} catch (error) {
  failed = true;
  console.error('护送自动到门口回归失败：', error);
  console.error('页面错误：', errors);
  await screenshot(page, 'escort-walk-failure').catch(() => undefined);
} finally {
  await browser.close();
  server.stop();
}
process.exit(failed ? 1 : 0);
