import type { Settings } from '../app/prefs';
import type { TrainingRecord } from '../app/records';
import { scenarioFor } from '../content/scenarios';

export interface ShellOptions {
  settings: Settings;
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
  onSettingsChange: (settings: Settings) => void;
}

export interface ShellApi {
  showTitle: () => void;
  showPause: () => void;
  hide: () => void;
  isOpen: () => boolean;
  setStats: (record: TrainingRecord) => void;
  setNotice: (message: string | null) => void;
}

type ToggleKey = Exclude<keyof Settings, 'volume'>;

interface ToggleDef {
  key: ToggleKey;
  label: string;
}

const TOGGLES: ToggleDef[] = [
  { key: 'muted', label: '音效' },
  { key: 'reducedMotion', label: '减少动态' },
  { key: 'largeText', label: '大字号' },
  { key: 'highContrast', label: '高对比' },
];

const isOn = (settings: Settings, key: ToggleKey): boolean =>
  key === 'muted' ? !settings.muted : settings[key];

export function createShell(root: HTMLElement, options: ShellOptions): ShellApi {
  let settings = { ...options.settings };
  let stats: TrainingRecord | null = null;

  root.innerHTML = `
    <section class="screen" data-screen="title">
      <div class="kicker">GOLDEN HOUR · MVS</div>
      <h1>黄金时间</h1>
      <p class="sub">老旧居民楼 · 火灾初期响应训练</p>
      <div class="brief">
        <p>你是先到场的社区应急班组。专业消防队还有十五分钟。</p>
        <p>楼里可能还有人。你看什么、先做什么，都会留下后果。</p>
      </div>
      <div class="flow" aria-label="训练流程">
        <div><b>01</b><span>观察楼道与堆物</span></div>
        <div><b>02</b><span>判断门温、烟气与顺序</span></div>
        <div><b>03</b><span>承担后果，再看证据</span></div>
      </div>
      <div class="actions">
        <a class="primary" data-course-entry href="./course.html">进入训练课程 · 8 单元地图</a>
      </div>
      <div class="actions lesson-entry-actions">
        <a class="lesson-entry" data-lesson-entry="resident" href="./building.html?lesson=resident">
          <b>居民线 · 201 被困</b>
          <small>报警 → 判断楼梯浓烟 → 低姿撤离或关门待援</small>
        </a>
        <a class="lesson-entry" data-lesson-entry="firefighter" href="./building.html?lesson=firefighter&amp;audience=professional">
          <b>消防线 · 202 搜救</b>
          <small>到场报告 → 门温与开门 → 搜索标记 → 交接返程</small>
        </a>
      </div>
      <div class="actions">
        <button class="shell-text-link" data-action="start">进入旧版综合训练</button>
      </div>
      <p class="hint">课程首轮开放居民报警与消防报告侦察 · 任务完成与动作掌握分开记录 · Esc 暂停</p>
      <p class="notice" data-notice hidden></p>
      <p class="stats" data-stats></p>
      <div class="title-art" aria-hidden="true">
        <svg viewBox="0 0 420 420">
          <defs>
            <radialGradient id="gh-glow">
              <stop offset="0" stop-color="#e5b567" stop-opacity="0.26" />
              <stop offset="1" stop-color="#e5b567" stop-opacity="0" />
            </radialGradient>
          </defs>
          <circle cx="210" cy="210" r="196" fill="url(#gh-glow)" />
          <g stroke="#e5b567" stroke-opacity="0.55" fill="none" stroke-width="1.4">
            <rect x="70" y="90" width="280" height="220" rx="6" />
            <line x1="70" y1="200" x2="350" y2="200" />
            <line x1="70" y1="145" x2="350" y2="145" stroke-opacity="0.22" />
            <line x1="70" y1="255" x2="350" y2="255" stroke-opacity="0.22" />
            <path d="M140 90v45M210 90v45M280 90v45" />
            <path d="M140 310v-45M210 310v-45M280 310v-45" />
            <path d="M90 200v20h14v14h14v14h14" stroke-opacity="0.7" />
            <path d="M70 330h280" stroke-dasharray="3 7" stroke-opacity="0.25" />
          </g>
          <g fill="#ff9a55">
            <circle cx="240" cy="150" r="22" fill-opacity="0.08" />
            <circle cx="240" cy="150" r="4" />
          </g>
          <g fill="#e5b567" fill-opacity="0.6" font-family="ui-monospace, monospace" font-size="9" letter-spacing="2">
            <text x="70" y="72">FLOOR 02</text>
            <text x="70" y="352">FLOOR 01</text>
            <text x="262" y="146">202</text>
            <text x="92" y="252">STAIR</text>
            <text x="300" y="252">EXIT</text>
          </g>
        </svg>
      </div>
    </section>

    <section class="screen" data-screen="pause" hidden>
      <div class="kicker">PAUSED</div>
      <h1>已暂停</h1>
      <p class="sub">训练计时已停止，现场不会继续恶化。</p>
      <div class="actions">
        <button class="primary" data-action="resume">继续训练</button>
        <button data-action="restart">重新开始</button>
        <button data-action="title">返回标题</button>
      </div>
    </section>

    <section class="settings" aria-label="设置">
      <span class="settings-title">设置</span>
      ${TOGGLES.map(
        (toggle) =>
          `<button data-toggle="${toggle.key}" aria-pressed="false">${toggle.label}</button>`
      ).join('')}
      <label class="volume">
        <span>音量</span>
        <input type="range" min="0" max="100" step="5" data-volume aria-label="训练音量" />
        <span class="volume-value" data-volume-value></span>
      </label>
    </section>
  `;

  const titleScreen = root.querySelector<HTMLElement>('[data-screen="title"]')!;
  const pauseScreen = root.querySelector<HTMLElement>('[data-screen="pause"]')!;
  const statsLine = root.querySelector<HTMLElement>('[data-stats]')!;
  const noticeLine = root.querySelector<HTMLElement>('[data-notice]')!;
  const startButton = root.querySelector<HTMLButtonElement>('[data-action="start"]')!;
  const volumeInput = root.querySelector<HTMLInputElement>('[data-volume]')!;
  const volumeValue = root.querySelector<HTMLElement>('[data-volume-value]')!;

  function renderStats(): void {
    if (!stats) {
      statsLine.textContent = '还没有训练记录。';
      return;
    }
    if (stats.runs === 0) {
      statsLine.textContent = '还没有训练记录。';
      return;
    }
    const lastScenario = scenarioFor(stats.lastSeed)?.name;
    statsLine.textContent =
      `第 ${stats.runs} 次训练 · ` +
      (lastScenario ? `上次场景 ${lastScenario} · ` : '') +
      `最佳决策密度 ${stats.bestDensity}/分钟` +
      ` · 累计救出 ${stats.rescued} 人 · 累计遇难 ${stats.lost} 人`;
  }

  function renderToggles(): void {
    for (const { key, label } of TOGGLES) {
      const button = root.querySelector<HTMLButtonElement>(`[data-toggle="${key}"]`)!;
      const on = isOn(settings, key);
      button.setAttribute('aria-pressed', String(on));
      button.textContent = `${label}：${on ? '开' : '关'}`;
    }
  }

  function renderVolume(): void {
    const percent = Math.round(settings.volume * 100);
    volumeInput.value = String(percent);
    volumeValue.textContent = `${percent}%`;
    volumeInput.setAttribute('aria-valuetext', `${percent}%`);
  }

  function setOpen(open: boolean): void {
    root.classList.toggle('open', open);
  }

  root.addEventListener('input', (event) => {
    const input = event.target as HTMLInputElement;
    if (!input.hasAttribute('data-volume')) return;
    const next = Number(input.value) / 100;
    if (!Number.isFinite(next)) return;
    settings = { ...settings, volume: Math.min(1, Math.max(0, next)) };
    renderVolume();
    options.onSettingsChange({ ...settings });
  });

  root.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest('button');
    if (!button) return;

    const toggleKey = button.dataset.toggle as ToggleKey | undefined;
    if (toggleKey) {
      settings = { ...settings, [toggleKey]: !settings[toggleKey] };
      renderToggles();
      options.onSettingsChange({ ...settings });
      return;
    }

    switch (button.dataset.action) {
      case 'start':
        setOpen(false);
        options.onStart();
        break;
      case 'resume':
        setOpen(false);
        options.onResume();
        break;
      case 'restart':
        setOpen(false);
        options.onRestart();
        break;
      case 'title':
        options.onTitle();
        break;
    }
  });

  renderStats();
  renderToggles();
  renderVolume();

  return {
    showTitle() {
      titleScreen.hidden = false;
      pauseScreen.hidden = true;
      renderStats();
      setOpen(true);
    },
    showPause() {
      titleScreen.hidden = true;
      pauseScreen.hidden = false;
      setOpen(true);
    },
    hide() {
      setOpen(false);
    },
    isOpen() {
      return root.classList.contains('open');
    },
    setStats(record) {
      stats = record;
      renderStats();
    },
    setNotice(message) {
      noticeLine.hidden = !message;
      noticeLine.textContent = message ?? '';
      startButton.disabled = Boolean(message);
    },
  };
}
