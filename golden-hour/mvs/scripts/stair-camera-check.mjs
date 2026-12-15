import {
  launchBrowser,
  screenshot,
  startServer,
} from './browser-harness.mjs';

/**
 * 楼梯井相机与垂直移动回归：
 * 1. 四个最差角落的相机必须离开角色身体；
 * 2. 沿东梯段→北平台→西梯段能从 F0 走到 F1；
 * 3. 窄屏触控方向键可移动，画面不横向溢出。
 *
 * 通过真实存档恢复把角色放到指定楼梯位置，不向业务代码注入传送后门。
 */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const server = await startServer(5205);
const { browser, page, errors } = await launchBrowser({ width: 1280, height: 800 });
const url = `${server.url}building.html?layout=classic&zones=multi&seed=1`;
let failed = false;

function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failed = true;
}

async function skipQuiz() {
  await sleep(900);
  const visible = await page
    .$eval('#quiz', (node) => node.classList.contains('show'))
    .catch(() => false);
  if (!visible) return;
  await page.click('#quiz [data-quiz-action="skip"]');
  await page.waitForFunction(() => !document.getElementById('quiz')?.classList.contains('show'), {
    timeout: 5000,
  });
}

async function readDebug() {
  return page.evaluate(() => window.__ghStage.debug());
}

async function waitForDebug(predicate, timeout = 8000) {
  await page.waitForFunction(predicate, { timeout });
  return readDebug();
}

try {
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });
  await skipQuiz();
  await page.click('#save-btn');
  await sleep(400);
  const saveKey = await page.evaluate(() =>
    Object.keys(window.localStorage).find((key) => key.startsWith('gh-save:'))
  );
  if (!saveKey) throw new Error('无法生成测试存档');
  const baseSave = JSON.parse(
    await page.evaluate((key) => window.localStorage.getItem(key), saveKey)
  );

  async function place(room, x, z) {
    const save = { ...baseSave, currentRoom: room, actor: { ...baseSave.actor, x, z } };
    await page.evaluate(
      ([key, value]) => window.localStorage.setItem(key, value),
      [saveKey, JSON.stringify(save)]
    );
    await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });
    await skipQuiz();
    await page.click('#continue-btn');
    await page.waitForFunction(
      (target) => window.__ghStage?.debug().room === target,
      { timeout: 10000 },
      room
    );
    await page.evaluate(() => window.__ghStage.face(0, 1));
    await sleep(2600);
    return readDebug();
  }

  const corners = [
    ['NW', -2.3, 2.4],
    ['NE', 2.4, 2.4],
    ['SE', 2.5, -2.5],
    ['SW', -2.4, -2.4],
  ];
  for (const [label, x, z] of corners) {
    const debug = await place('stair-F0', x, z);
    const dx = debug.camera.x - debug.char.x;
    const dz = debug.camera.z - debug.char.z;
    const dy = debug.camera.y - (debug.char.y + 1.2);
    const distance = Math.hypot(dx, dy, dz);
    const insideShaft =
      Math.abs(debug.camera.x - debug.center.x) <= 3.25 &&
      Math.abs(debug.camera.z - debug.center.z) <= 3.25;
    check(
      `${label} 角落相机离开角色`,
      distance >= 1.7 && insideShaft,
      `相机距离 ${distance.toFixed(2)}m / 井内 ${insideShaft}`
    );
    await screenshot(page, `stair-corner-${label.toLowerCase()}`);
  }

  // 东侧梯段：南平台 → 北半平台。
  let climb = await place('stair-F0', -1.2, -2.4);
  await page.keyboard.down('KeyW');
  climb = await waitForDebug(
    () => window.__ghStage.debug().feetY >= 1.45,
    22000
  ).catch(() => readDebug());
  await page.keyboard.up('KeyW');
  check('东梯段上升到北半平台', climb.feetY >= 1.45, `feetY=${climb.feetY.toFixed(2)}`);
  await screenshot(page, 'stair-climb-mid');

  // 北平台横移到西侧梯段，再向南上到 F1 南平台。
  await page.evaluate(() => window.__ghStage.face(0, 1));
  await sleep(400);
  await page.keyboard.down('KeyD');
  // debug().char 是整层世界坐标；楼层局部坐标要从调试状态读取。
  // 旧断言使用世界 x <= 4.78，起步即成立，导致角色还在东梯段就按下楼键。
  const reachedWest = await page.waitForFunction(
    () => window.__ghStage.lesson().actor.x <= -2.15,
    { timeout: 10000 }
  ).then(() => true).catch(() => false);
  await page.keyboard.up('KeyD');
  const westApproach = await page.evaluate(() => ({
    local: { x: window.__ghStage.lesson().actor.x, z: window.__ghStage.lesson().actor.z },
    yaw: window.__ghStage.debug().yaw,
    feetY: window.__ghStage.debug().feetY,
  }));
  console.log('WEST_APPROACH', JSON.stringify({ reachedWest, ...westApproach }));
  // 横移会让角色与镜头转向东侧；在西梯段北口面朝南，以前进方式下楼。
  await page.evaluate(() => window.__ghStage.face(0, -1));
  await sleep(400);
  await page.keyboard.down('KeyW');
  climb = await waitForDebug(
    () => window.__ghStage.debug().room === 'stair-F1',
    24000
  ).catch(() => readDebug());
  await page.keyboard.up('KeyW');
  check('西梯段完成 F0→F1', climb.room === 'stair-F1' && climb.feetY >= 2.95,
    `room=${climb.room} feetY=${climb.feetY.toFixed(2)}`);
  await sleep(1200);
  await screenshot(page, 'stair-climb-f1');

  // 窄屏：重新放回 F0 东南角，检查布局与触控移动。
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await place('stair-F0', -1.2, -2.4);
  const layout = await page.evaluate(() => {
    const pad = document.getElementById('move-pad');
    const rect = pad?.getBoundingClientRect();
    const style = pad ? getComputedStyle(pad) : null;
    return {
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      padVisible: Boolean(rect && rect.width > 0 && rect.height > 0 && style?.display !== 'none'),
      padBottom: rect ? window.innerHeight - rect.bottom : null,
    };
  });
  check('窄屏无横向溢出', !layout.overflow);
  check('触控方向键可见', layout.padVisible, `bottom=${Math.round(layout.padBottom ?? -1)}`);

  const up = await page.$('#move-pad [data-move="up"]');
  if (!up) throw new Error('找不到触控上方向键');
  const box = await up.boundingBox();
  if (!box) throw new Error('触控上方向键没有可见区域');
  const start = await readDebug();
  await page.touchscreen.touchStart(box.x + box.width / 2, box.y + box.height / 2);
  await sleep(2200);
  await page.touchscreen.touchEnd();
  await sleep(500);
  const after = await readDebug();
  check(
    '触控上键可沿梯段上行',
    after.char.z - start.char.z > 0.4 && after.feetY > start.feetY + 0.1,
    `dz=${(after.char.z - start.char.z).toFixed(2)} feetY ${start.feetY.toFixed(2)}→${after.feetY.toFixed(2)}`
  );
  await screenshot(page, 'stair-mobile');

  check('无页面级异常', errors.length === 0, errors.join(' | '));
  const mobileCameraDistance = Math.hypot(
    after.camera.x - after.char.x,
    after.camera.y - (after.char.y + 1.2),
    after.camera.z - after.char.z
  );
  check(
    '移动端攀爬相机未贴脸',
    mobileCameraDistance >= 1.2,
    `相机距离 ${mobileCameraDistance.toFixed(2)}m`
  );
} catch (error) {
  failed = true;
  console.error('楼梯相机回归失败：', error);
  console.error('页面错误：', errors);
} finally {
  await browser.close();
  server.stop();
}

process.exit(failed ? 1 : 0);
