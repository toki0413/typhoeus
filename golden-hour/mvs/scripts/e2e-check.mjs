import {
  launchBrowser,
  screenshot,
  startServer,
} from './browser-harness.mjs';

const server = await startServer(5201);
const { browser, page, errors } = await launchBrowser({ width: 1280, height: 800 });
let failed = false;

function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failed = true;
}

try {
  await page.goto(`${server.url}building.html?mission=welcome-202&zones=multi&seed=1`, {
    waitUntil: 'networkidle0',
    timeout: 30000,
  });

  // 任务开始时先弹课前测；跳过它再验证原有救援流程。
  await page
    .waitForFunction(() => document.getElementById('quiz')?.classList.contains('show'), {
      timeout: 10000,
    })
    .catch(() => undefined);
  const quizVisible = await page.$eval('#quiz', (node) => node.classList.contains('show'));
  check('任务开始出现课前测', quizVisible);
  if (quizVisible) {
    // 每题选第 2 个选项，提交后应看到得分、学习矩阵与“开始演练”。
    for (let index = 0; index < 5; index += 1) {
      await page.click(`#quiz [data-question="${index}"] input[value="1"]`);
    }
    await page.click('#quiz [data-quiz-action="submit"]');
    await page.waitForSelector('#quiz .quiz-result .quiz-score', { timeout: 5000 });
    const preScore = await page.$eval('#quiz .quiz-score', (node) => node.textContent ?? '');
    check('课前测提交后显示得分', /课前测 \d\/5/.test(preScore), preScore);
    const matrixCount = (await page.$$('#quiz .quiz-matrix li')).length;
    check('课前测复盘展示 8 条学习矩阵', matrixCount === 8, String(matrixCount));
    await page.click('#quiz [data-quiz-action="enter"]');
    await page.waitForFunction(
      () => !document.getElementById('quiz')?.classList.contains('show'),
      { timeout: 5000 }
    );
    check('关闭课前测后进入火场', true);
  }

  const chips = await page.$$eval('#zones .zone-chip', (nodes) =>
    nodes.map((node) => node.textContent?.trim() ?? '')
  );
  check('默认显示 5 个救援区域', chips.length === 5, chips.join(' / '));

  const missionValue = await page.$eval('#mission-select', (node) => node.value);
  check('任务模式加载指定任务', missionValue === 'welcome-202', missionValue);
  const missionHud = await page.$eval('#hud-mission', (node) => node.textContent ?? '');
  check('HUD 显示任务进度', missionHud.includes('202 有人'), missionHud);
  const objectiveRows = await page.$$eval(
    '#objectives .objective-row',
    (nodes) => nodes.length
  );
  check('任务目标面板渲染 3 条目标', objectiveRows === 3, String(objectiveRows));

  const phase = await page.$eval('#hud-phase', (node) => node.textContent ?? '');
  check('阶段为搜救', phase.includes('搜救'), phase);

  const residents = await page.$eval('#hud-resident', (node) => node.textContent ?? '');
  check('居民总数为 10', residents.includes('/10'), residents);

  await page.waitForSelector('#routes button', { timeout: 10000 });
  await page.click('#routes button');
  // 非门路线现在逐段真实通行；先等抵达客厅，再等居民面板可操作。
  await page.waitForFunction(
    () => (document.getElementById('hud-room')?.textContent ?? '').includes('客厅'),
    { timeout: 120000 }
  );
  await page.waitForSelector('#residents [data-rescue]', { timeout: 20000 });

  // 居民面板会随场状态重绘，按选择器点击，避免持有已失效的句柄。
  const carryCount = await page.$$eval(
    '#residents button[data-rescue$=":carry"]',
    (nodes) => nodes.length
  );
  check('进入区域后出现背出按钮', carryCount > 0);
  if (carryCount === 0) throw new Error('找不到背出按钮');
  // 面板重绘可能发生在查询与点击之间，按选择器重试。
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await page.click('#residents button[data-rescue$=":carry"]');
      break;
    } catch (error) {
      if (!/detach|clickable|not an Element/i.test(String(error)) || attempt === 4) throw error;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  await page.waitForSelector('#residents [data-confirm]', { timeout: 20000 });
  check('带离后出现确认送达按钮', true);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await page.click('#residents [data-confirm]');
      break;
    } catch (error) {
      if (!/detach|clickable|not an Element/i.test(String(error)) || attempt === 4) throw error;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  await page.waitForFunction(
    () => (document.getElementById('hud-resident')?.textContent ?? '').includes('1/10'),
    { timeout: 15000 }
  );
  check('确认送达后计入 1/10', true);

  await page.click('#save-btn');
  await page.waitForFunction(
    () =>
      Object.keys(window.localStorage).some((key) => key.startsWith('gh-save:')),
    { timeout: 5000 }
  );
  check('保存写入 localStorage', true);

  await page.reload({ waitUntil: 'networkidle0' });
  // 刷新后同样先跳过课前测，才能点击“继续上一局”。
  await page
    .waitForFunction(() => document.getElementById('quiz')?.classList.contains('show'), {
      timeout: 10000,
    })
    .catch(() => undefined);
  if (await page.$eval('#quiz', (node) => node.classList.contains('show'))) {
    await page.click('#quiz [data-quiz-action="skip"]');
    await page.waitForFunction(
      () => !document.getElementById('quiz')?.classList.contains('show'),
      { timeout: 5000 }
    );
  }

  await page.waitForFunction(
    () => {
      const button = document.getElementById('continue-btn');
      return button instanceof HTMLButtonElement && !button.hidden;
    },
    { timeout: 10000 }
  );
  check('刷新后出现继续上一局', true);

  await page.click('#continue-btn');
  await page.waitForFunction(
    () => (document.getElementById('hud-resident')?.textContent ?? '').includes('1/10'),
    { timeout: 10000 }
  );
  const room = await page.$eval('#hud-room', (node) => node.textContent ?? '');
  check('恢复后回到目标房间且保留 1/10', room.includes('202'), room);

  // 逐个加载另外两个手工任务，确认任务选择、HUD 与目标面板都接上。
  for (const [missionId, label] of [
    ['kitchen-oil', '厨房油锅火'],
    ['duplex-electric', '跃层配电火'],
  ]) {
    await page.goto(`${server.url}building.html?mission=${missionId}&zones=multi&seed=1`, {
      waitUntil: 'networkidle0',
      timeout: 30000,
    });
    await page
      .waitForFunction(() => document.getElementById('quiz')?.classList.contains('show'), {
        timeout: 10000,
      })
      .catch(() => undefined);
    if (await page.$eval('#quiz', (node) => node.classList.contains('show'))) {
      await page.click('#quiz [data-quiz-action="skip"]');
    }
    const value = await page.$eval('#mission-select', (node) => node.value);
    const hud = await page.$eval('#hud-mission', (node) => node.textContent ?? '');
    const rows = await page.$$eval('#objectives .objective-row', (nodes) => nodes.length);
    check(
      `${label} 可加载`,
      value === missionId && hud.includes(label) && rows === 4,
      `${value} / ${hud} / ${rows}`
    );
  }

  // 专业版题库：提交课前测后应显示 6 条矩阵与待审标记。
  await page.goto(
    `${server.url}building.html?mission=welcome-202&audience=professional&zones=multi&seed=1`,
    { waitUntil: 'networkidle0', timeout: 30000 }
  );
  await page
    .waitForFunction(() => document.getElementById('quiz')?.classList.contains('show'), {
      timeout: 10000,
    })
    .catch(() => undefined);
  if (await page.$eval('#quiz', (node) => node.classList.contains('show'))) {
    for (let index = 0; index < 5; index += 1) {
      await page.click(`#quiz [data-question="${index}"] input[value="1"]`);
    }
    await page.click('#quiz [data-quiz-action="submit"]');
    await page.waitForSelector('#quiz .quiz-result .quiz-score', { timeout: 5000 });
    const proScore = await page.$eval('#quiz .quiz-score', (node) => node.textContent ?? '');
    check('专业版课前测可提交', /课前测 \d\/5/.test(proScore), proScore);
    const proMatrix = await page.$$eval('#quiz .quiz-matrix li', (nodes) => nodes.length);
    check('专业版展示 6 条学习矩阵', proMatrix === 6, String(proMatrix));
    const proText = await page.$eval('#quiz .quiz-card', (node) => node.textContent ?? '');
    check(
      '专业版标注待消防专家复核',
      proText.includes('专业版') && proText.includes('待消防专家复核')
    );
    await page.click('#quiz [data-quiz-action="enter"]');
  }

  check('无页面级异常', errors.length === 0, errors.join(' | '));
  await screenshot(page, 'e2e-multi');
} catch (error) {
  failed = true;
  console.error('E2E 失败：', error);
  console.error('页面错误：', errors);
} finally {
  await browser.close();
  server.stop();
}

process.exit(failed ? 1 : 0);
