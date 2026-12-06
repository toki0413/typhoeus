import { launchBrowser, screenshot, startServer } from './browser-harness.mjs';

/**
 * 结算首屏回归：课后测和“再来一次”都在长卡片底部，
 * 弹出时应先让玩家看到标题、成败原因与成绩，而不是自动滚到题目。
 * 使用真实存档夹具触发“五区全部完成并回到入口”的成功结算。
 */
const server = await startServer(5225);
const { browser, page, errors } = await launchBrowser({ width: 1280, height: 800 });
const url = `${server.url}building.html?layout=classic&zones=multi&seed=1`;
let failed = false;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failed = true;
};

try {
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });
  if (await page.$eval('#quiz', (node) => node.classList.contains('show')).catch(() => false)) {
    await page.click('#quiz [data-quiz-action="skip"]');
    await page.waitForFunction(() => !document.getElementById('quiz')?.classList.contains('show'));
  }
  await page.waitForSelector('#save-btn');
  await page.click('#save-btn');
  await page.waitForFunction(() =>
    Object.keys(localStorage).some((key) => key.startsWith('gh-save:'))
  );
  const key = await page.evaluate(() =>
    Object.keys(localStorage).find((id) => id.startsWith('gh-save:'))
  );
  const save = JSON.parse(await page.evaluate((id) => localStorage.getItem(id), key));
  save.currentRoom = 'entrance';
  save.actor = { ...save.actor, x: 0, z: 0 };
  for (const crowd of Object.values(save.households.crowds)) {
    for (const resident of crowd.residents) {
      resident.rescued = true;
      resident.escorted = false;
      resident.dead = false;
    }
    crowd.rescued = crowd.residents.length;
    crowd.lost = 0;
  }
  save.households.activeRoomId = null;
  await page.evaluate(([id, value]) => localStorage.setItem(id, value), [key, JSON.stringify(save)]);
  await page.reload({ waitUntil: 'networkidle0', timeout: 30000 });
  if (await page.$eval('#quiz', (node) => node.classList.contains('show')).catch(() => false)) {
    await page.click('#quiz [data-quiz-action="skip"]');
    await page.waitForFunction(() => !document.getElementById('quiz')?.classList.contains('show'));
  }
  await page.waitForFunction(() => !document.getElementById('continue-btn')?.hidden);
  await page.click('#continue-btn');
  await page.waitForSelector('#outcome.show #outcome-quiz .quiz-card', { timeout: 15000 });
  const firstView = await page.evaluate(() => {
    const card = document.querySelector('#outcome .card');
    const title = document.getElementById('outcome-title');
    const score = document.getElementById('outcome-score');
    const cardRect = card.getBoundingClientRect();
    const titleRect = title.getBoundingClientRect();
    const scoreRect = score.getBoundingClientRect();
    return {
      scrollTop: card.scrollTop,
      titleVisible: titleRect.top >= cardRect.top - 1 && titleRect.bottom <= cardRect.bottom + 1,
      scoreVisible: scoreRect.top >= cardRect.top - 1 && scoreRect.bottom <= cardRect.bottom + 1,
      activeId: document.activeElement?.id ?? '',
    };
  });
  check('结算卡片从顶部开始', firstView.scrollTop <= 2, `scrollTop=${firstView.scrollTop}`);
  check('标题与成绩在首屏可见', firstView.titleVisible && firstView.scoreVisible, JSON.stringify(firstView));
  check('无页面级异常', errors.length === 0, errors.join(' | '));
  await screenshot(page, 'outcome-first-view');
} catch (error) {
  failed = true;
  console.error('结算首屏回归失败：', error);
  console.error('页面错误：', errors);
  await screenshot(page, 'outcome-first-view-failure').catch(() => undefined);
} finally {
  await browser.close();
  server.stop();
}
process.exit(failed ? 1 : 0);
