/**
 * 多端实机/设备模拟检查：生产构建 + Chromium 设备模拟。
 *
 * 覆盖桌面、iPhone 13、Pixel 5、iPad 四个视口：
 * 加载、跳过课前测、检查画布/触控目标/横向溢出、完成一次救援、读取 FPS。
 * 注意：这是 Chromium 的设备模拟，不是物理 iPhone/Safari 真机。
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = fileURLToPath(new URL('..', import.meta.url));
const artifacts = join(root, '.verify');
mkdirSync(artifacts, { recursive: true });
const PORT = 5299;

function findChrome() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const base = join(process.env.HOME ?? '/root', '.cache', 'puppeteer', 'chrome');
  if (existsSync(base)) {
    const versions = readdirSync(base)
      .filter((name) => name.startsWith('linux-'))
      .sort()
      .reverse();
    for (const version of versions) {
      const candidate = join(base, version, 'chrome-linux64', 'chrome');
      if (existsSync(candidate)) return candidate;
    }
  }
  throw new Error('找不到 Chrome。设置 CHROME_PATH 指向可执行文件。');
}

async function startPreview() {
  const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!existsSync(vite)) throw new Error('缺少 vite，先运行 npm install');
  const server = spawn(
    process.execPath,
    [vite, 'preview', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'],
    { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  const url = `http://127.0.0.1:${PORT}/`;
  for (let i = 0; i < 80; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return { url, stop: () => server.kill('SIGTERM') };
    } catch {
      // 还没起来
    }
    await sleep(150);
  }
  server.kill('SIGTERM');
  throw new Error('vite preview 启动超时');
}

const profiles = [
  {
    name: 'desktop-1440',
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
  },
  {
    name: 'iphone-13',
    width: 390,
    height: 844,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  },
  {
    name: 'pixel-5',
    width: 393,
    height: 851,
    deviceScaleFactor: 2.75,
    isMobile: true,
    hasTouch: true,
    ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
  },
  {
    name: 'ipad-820',
    width: 820,
    height: 1180,
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    ua: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  },
];

let failed = false;
function check(profile, name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${profile}] ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failed = true;
}

const deployedUrl = process.env.DEPLOY_URL;
const server = deployedUrl ? null : await startPreview();
const baseUrl = deployedUrl
  ? deployedUrl.endsWith('/')
    ? deployedUrl
    : `${deployedUrl}/`
  : server.url;
console.log(`测试地址：${baseUrl}`);
const browser = await puppeteer.launch({
  executablePath: findChrome(),
  headless: true,
  protocolTimeout: 180000,
  args: [
    '--no-sandbox',
    '--disable-gpu-sandbox',
    '--disable-dev-shm-usage',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
  ],
});

try {
  for (const profile of profiles) {
    const page = await browser.newPage();
    await page.bringToFront();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });

    await page.setViewport({
      width: profile.width,
      height: profile.height,
      deviceScaleFactor: profile.deviceScaleFactor,
      isMobile: profile.isMobile,
      hasTouch: profile.hasTouch,
    });
    if (profile.ua) await page.setUserAgent(profile.ua);

    await page.goto(
      `${baseUrl}building.html?mission=welcome-202&zones=multi&seed=1&perf=1`,
      { waitUntil: 'networkidle0', timeout: 30000 }
    );

    // 关闭课前测，进入火场。
    await page
      .waitForFunction(() => document.getElementById('quiz')?.classList.contains('show'), {
        timeout: 10000,
      })
      .catch(() => undefined);
    if (await page.$eval('#quiz', (node) => node.classList.contains('show'))) {
      const skip = await page.$('#quiz [data-quiz-action="skip"]');
      if (skip) {
        if (profile.hasTouch) await skip.tap();
        else await skip.click();
      }
    }

    await page.waitForSelector('#routes button', { timeout: 15000 });
    // 记录全黑转场次数：同层开门进入相邻房间不应触发黑场。
    await page.evaluate(() => {
      window.__fadeShows = 0;
      const fade = document.getElementById('scene-fade');
      if (!fade) return;
      new MutationObserver(() => {
        if (fade.classList.contains('show')) window.__fadeShows += 1;
      }).observe(fade, { attributes: true, attributeFilter: ['class'] });
    });
    const layout = await page.evaluate(() => {
      const canvas = document.getElementById('building-canvas');
      const gl = canvas ? canvas.getContext('webgl2') || canvas.getContext('webgl') : null;
      const stage = window.__ghStage?.debug?.() ?? null;
      const pad = document.getElementById('move-pad');
      const meters = document.getElementById('meters');
      const routes = document.getElementById('routes-panel');
      const buttons = [...document.querySelectorAll('#move-pad button')];
      const rects = buttons.map((button) => {
        const rect = button.getBoundingClientRect();
        return { w: rect.width, h: rect.height };
      });
      return {
        viewport: { w: window.innerWidth, h: window.innerHeight },
        scrollWidth: document.documentElement.scrollWidth,
        canvas: canvas ? { w: canvas.width, h: canvas.height } : null,
        stage: document.body.dataset.stage ?? '',
        webgl: Boolean(gl),
        stageDebug: stage,
        coarse: window.matchMedia('(pointer: coarse)').matches,
        padVisible: pad ? getComputedStyle(pad).display !== 'none' : false,
        meters: meters ? meters.getBoundingClientRect().toJSON() : null,
        routes: routes ? routes.getBoundingClientRect().toJSON() : null,
        buttonMin: rects.length
          ? Math.min(...rects.map((rect) => Math.min(rect.w, rect.h)))
          : 0,
      };
    });

    check(profile.name, '建筑画布已渲染', Boolean(layout.canvas && layout.canvas.w > 0));
    check(profile.name, '3D 第三人称视图已启用', layout.stage === '3d', layout.stage);
    check(profile.name, 'WebGL 上下文可用', layout.webgl);
    check(
      profile.name,
      '消防员角色在场景中',
      Boolean(
        layout.stageDebug?.char?.visible &&
          Number.isFinite(layout.stageDebug.char.x) &&
          Number.isFinite(layout.stageDebug.char.z)
      )
    );
    const camDistance = layout.stageDebug
      ? Math.hypot(
          layout.stageDebug.camera.x - layout.stageDebug.char.x,
          layout.stageDebug.camera.y - layout.stageDebug.char.y,
          layout.stageDebug.camera.z - layout.stageDebug.char.z
        )
      : 0;
    check(
      profile.name,
      '第三人称相机在角色身后',
      camDistance > 1.2 && camDistance < 9 && layout.stageDebug.camera.y > 0.8,
      `${camDistance.toFixed(2)} m`
    );
    check(
      profile.name,
      '房间内摆放了可交互补给',
      (layout.stageDebug?.props ?? 0) > 0,
      `${layout.stageDebug?.props ?? 0} 个`
    );
    const initialScreen = layout.stageDebug?.screen ?? null;
    const initiallyCentered = initialScreen
      ? Math.abs(initialScreen.x - initialScreen.width / 2) <=
        Math.max(2, initialScreen.width * 0.02)
      : false;
    check(
      profile.name,
      '角色保持在画面水平中央',
      initiallyCentered,
      initialScreen
        ? `${initialScreen.x.toFixed(0)} / ${initialScreen.width}`
        : '无投影数据'
    );
    check(
      profile.name,
      '页面无横向溢出',
      layout.scrollWidth <= layout.viewport.w + 1,
      `${layout.scrollWidth} / ${layout.viewport.w}`
    );
    check(
      profile.name,
      '仪表盘在视口内',
      Boolean(layout.meters && layout.meters.right <= layout.viewport.w + 1)
    );
    check(
      profile.name,
      '路线面板在视口内',
      Boolean(layout.routes && layout.routes.right <= layout.viewport.w + 1)
    );
    if (profile.hasTouch) {
      // 任意房间都能走动，入口也直接给方向键，避免“按了没反应”。
      check(profile.name, '入口即可使用方向键', layout.padVisible);
      check(profile.name, '粗指针媒体查询命中', layout.coarse, String(layout.coarse));
    } else {
      // 桌面用键盘移动，不显示触屏方向键，避免遮挡画面。
      check(profile.name, '桌面方向键隐藏（键盘操作）', !layout.padVisible);
    }

    // 低姿/匍匐：按 C 循环，镜头视线应随之降低。
    const uprightEye = layout.stageDebug?.eye ?? 0;
    await page.keyboard.press('c');
    await page
      .waitForFunction(() => window.__ghStage?.debug?.().stance === 'low', { timeout: 5000 })
      .catch(() => undefined);
    await page
      .waitForFunction(() => (window.__ghStage?.debug?.().eye ?? 9) < 0.9, { timeout: 5000 })
      .catch(() => undefined);
    const lowPose = await page.evaluate(() => window.__ghStage?.debug?.() ?? null);
    check(profile.name, '按 C 切到低姿', lowPose?.stance === 'low', lowPose?.stance);
    check(
      profile.name,
      '低姿视线低于站姿',
      Boolean(lowPose && lowPose.eye < uprightEye - 0.1),
      lowPose ? `${lowPose.eye.toFixed(2)} / ${uprightEye.toFixed(2)}` : '无数据'
    );

    await page.keyboard.press('c');
    await page
      .waitForFunction(() => window.__ghStage?.debug?.().stance === 'crawl', { timeout: 5000 })
      .catch(() => undefined);
    await page
      .waitForFunction(() => (window.__ghStage?.debug?.().eye ?? 9) < 0.68, { timeout: 5000 })
      .catch(() => undefined);
    const crawlPose = await page.evaluate(() => window.__ghStage?.debug?.() ?? null);
    check(profile.name, '再按 C 切到匍匐', crawlPose?.stance === 'crawl', crawlPose?.stance);
    check(
      profile.name,
      '匍匐视线低于低姿',
      Boolean(crawlPose && lowPose && crawlPose.eye < lowPose.eye - 0.08),
      crawlPose ? `${crawlPose.eye.toFixed(2)} / ${lowPose?.eye.toFixed(2)}` : '无数据'
    );

    // 回到站姿，避免后续门口交互受低姿态影响。
    await page.keyboard.press('c');
    await page
      .waitForFunction(() => window.__ghStage?.debug?.().stance === 'upright', {
        timeout: 5000,
      })
      .catch(() => undefined);
    const stanceButton = await page.evaluate(
      () => document.getElementById('stance-toggle')?.textContent ?? ''
    );
    check(profile.name, '姿态按钮显示当前姿态', stanceButton.includes('站姿'), stanceButton);
    const soundButton = await page.evaluate(
      () => document.getElementById('sound-toggle')?.textContent ?? ''
    );
    check(profile.name, 'HUD 提供声音开关', soundButton.includes('声音'), soundButton);

    // 门口交互：先开门，再进入相邻房间。触屏点提示，桌面点按钮或按 E。
    await page
      .waitForFunction(
        () => document.getElementById('interact')?.classList.contains('show'),
        { timeout: 15000 }
      )
      .catch(() => undefined);
    const prompt = await page.evaluate(() => {
      const button = document.getElementById('interact');
      return {
        visible: Boolean(button && button.classList.contains('show')),
        label: document.getElementById('interact-label')?.textContent ?? '',
      };
    });
    check(
      profile.name,
      '门口出现开门提示',
      prompt.visible && prompt.label.includes('开门'),
      prompt.label
    );

    await page.screenshot({ path: join(artifacts, `device-${profile.name}-entry.png`) });

    if (prompt.visible) {
      if (profile.hasTouch) await page.tap('#interact');
      else await page.click('#interact');
      // 新交互在开门后会直接向门内走；课程/旧流程可能仍需要第二次点击。
      const enteredAfterFirst = await page
        .waitForFunction(
          () => (document.getElementById('hud-room')?.textContent ?? '').includes('门厅'),
          { timeout: 20000 }
        )
        .then(() => true)
        .catch(() => false);
      const opened = enteredAfterFirst || await page
        .waitForFunction(
          () => (document.getElementById('interact-label')?.textContent ?? '').includes('进入'),
          { timeout: 8000 }
        )
        .then(() => true)
        .catch(() => false);
      check(profile.name, '开门后可继续进入', opened);

      if (opened && !enteredAfterFirst) {
        if (profile.hasTouch) await page.tap('#interact');
        else await page.click('#interact');
      }
      const entered = enteredAfterFirst || await page
        .waitForFunction(
          () => (document.getElementById('hud-room')?.textContent ?? '').includes('门厅'),
          { timeout: 20000 }
        )
        .then(() => true)
        .catch(() => false);
      check(profile.name, '从门口进入门厅', entered);
      const fadeShows = await page.evaluate(() => window.__fadeShows ?? 0);
      check(
        profile.name,
        '同层进门不触发全黑转场',
        fadeShows === 0,
        `${fadeShows} 次`
      );
    }

    // 完成一次救援，验证触控/鼠标交互链路。
    // 路线面板会随火势重算重绘；按选择器重新查找，避免持有已失效的节点句柄。
    let routed = false;
    for (let attempt = 0; attempt < 6 && !routed; attempt += 1) {
      await page.waitForSelector('#routes button', { timeout: 20000 });
      try {
        // 路线面板会随模拟/进门重绘；每次都重新查询，避免持有已脱离 DOM 的节点。
        const routeButton = await page.$('#routes button');
        if (!routeButton) {
          await sleep(250);
          continue;
        }
        if (profile.hasTouch) await routeButton.tap();
        else await routeButton.click();
        routed = true;
      } catch (error) {
        if (!/detached|not clickable|not an Element|Node is either/i.test(String(error))) throw error;
        await sleep(250);
      }
    }
    if (!routed) throw new Error('路线按钮连续失效');
    // 逐段通行后，每次跨层/换房可能需要重新选择当前路线；持续推进到202。
    for (let i = 0; i < 30; i += 1) {
      const canRescue = await page.$('#residents [data-rescue]');
      if (canRescue) break;
      const busy = await page.evaluate(() => {
        const state = window.__ghStage?.lesson?.();
        return Boolean(state?.autoWalk || state?.stairWalk || state?.transit);
      });
      const route = busy ? null : await page.$('#routes [data-route="0"]');
      if (route) {
        try {
          if (profile.hasTouch) await route.tap();
          else await route.click();
        } catch {
          // 面板重绘时下一轮重新查询。
        }
      }
      await page.waitForFunction(
        () => Boolean(document.querySelector('#residents [data-rescue]') || document.querySelector('#routes [data-route="0"]')),
        { timeout: 30000 }
      ).catch(() => undefined);
      await sleep(2500);
    }
    await page.waitForSelector('#residents [data-rescue]', { timeout: 30000 }).catch(async () => {
      const detail = await page.evaluate(() => ({
        room: window.__ghStage?.debug().room,
        state: window.__ghStage?.lesson?.(),
        log: document.getElementById('log')?.textContent?.slice(0, 500),
      }));
      throw new Error(`未能到达救援房间：${JSON.stringify(detail)}`);
    });
    if (profile.hasTouch) {
      await page
        .waitForFunction(() => document.body.classList.contains('can-move'), {
          timeout: 5000,
        })
        .catch(() => undefined);
      const pad = await page.evaluate(() => {
        const element = document.getElementById('move-pad');
        const buttons = [...(element?.querySelectorAll('button') ?? [])].map((button) => {
          const rect = button.getBoundingClientRect();
          return { w: rect.width, h: rect.height };
        });
        return {
          visible: element ? getComputedStyle(element).display !== 'none' : false,
          min: buttons.length
            ? Math.min(...buttons.map((rect) => Math.min(rect.w, rect.h)))
            : 0,
        };
      });
      check(profile.name, '进入目标房间后方向键出现', pad.visible);
      check(
        profile.name,
        '触控目标不小于 44px',
        pad.min >= 44 - 0.5,
        `${pad.min.toFixed(1)}px`
      );
    }

    // 居民面板会随血量和距离重绘；按住元素句柄容易在重绘时失效，改为按选择器重新查找。
    const tapSelector = async (selector) => {
      for (let attempt = 0; attempt < 4; attempt++) {
        await page.waitForSelector(selector, { timeout: 20000 });
        try {
          if (profile.hasTouch) await page.tap(selector);
          else await page.click(selector);
          return;
        } catch (error) {
          if (!/detached/i.test(String(error))) throw error;
        }
      }
      throw new Error(`点击 ${selector} 时元素持续重绘`);
    };

    await tapSelector('#residents button[data-rescue$=":carry"]');
    await page.waitForSelector('#residents [data-confirm]', { timeout: 20000 });
    await tapSelector('#residents [data-confirm]');
    await page.waitForFunction(
      () => (document.getElementById('hud-resident')?.textContent ?? '').includes('1/10'),
      { timeout: 60000 }
    );
    check(profile.name, '完成一次救援并计入 1/10', true);

    // 第三人称跟随：键盘前进应同时移动角色与相机。软件渲染帧率很低，
    // 按住键后等到角色真的位移一帧，再松开，避免用固定等待时间误判。
    const beforeMove = await page.evaluate(() => window.__ghStage?.debug?.() ?? null);
    await page.keyboard.down('w');
    const charMoved = await page
      .waitForFunction(
        (prev) => {
          const stage = window.__ghStage?.debug?.();
          if (!stage || !prev) return false;
          return Math.hypot(stage.char.x - prev.x, stage.char.z - prev.z) > 0.05;
        },
        { timeout: 20000, polling: 100 },
        beforeMove?.char ?? null
      )
      .then(() => true)
      .catch(() => false);
    await page.keyboard.up('w');
    const afterMove = await page.evaluate(() => window.__ghStage?.debug?.() ?? null);
    const camMoved =
      beforeMove && afterMove
        ? Math.hypot(
            afterMove.camera.x - beforeMove.camera.x,
            afterMove.camera.z - beforeMove.camera.z
          )
        : 0;
    check(profile.name, '角色可用键盘移动', charMoved);
    check(profile.name, '相机跟随角色移动', camMoved > 0.01, `${camMoved.toFixed(2)} m`);
    const movingScreen = afterMove?.screen ?? null;
    const centeredWhileMoving = movingScreen
      ? Math.abs(movingScreen.x - movingScreen.width / 2) <=
        Math.max(2, movingScreen.width * 0.02)
      : false;
    check(
      profile.name,
      '移动后角色仍在画面中央',
      centeredWhileMoving,
      movingScreen ? `${movingScreen.x.toFixed(0)} / ${movingScreen.width}` : '无投影数据'
    );

    // 直接采样 rAF，避免依赖 HUD 的模拟时钟节流。
    const fps = await page.evaluate(
      () =>
        new Promise((resolve) => {
          let frames = 0;
          const start = performance.now();
          const tick = (now) => {
            frames += 1;
            if (now - start < 1500) requestAnimationFrame(tick);
            else resolve(frames / ((now - start) / 1000));
          };
          requestAnimationFrame(tick);
        })
    );
    check(
      profile.name,
      '页面持续渲染',
      fps > 0,
      `${fps.toFixed(1)} fps（软件渲染基线）`
    );

    await page.screenshot({ path: join(artifacts, `device-${profile.name}.png`) });
    check(profile.name, '无页面级异常', errors.length === 0, errors.slice(0, 2).join(' | '));
    await page.close();
  }
} catch (error) {
  failed = true;
  console.error(`设备检查中断：${error instanceof Error ? error.message : String(error)}`);
} finally {
  await browser.close();
  server?.stop();
}

console.log(failed ? '\n设备模拟检查未全部通过' : '\n设备模拟检查全部通过');
process.exit(failed ? 1 : 0);
