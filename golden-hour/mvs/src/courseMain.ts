import {
  COURSE_UNITS,
  getCourseUnit,
  type CourseUnit,
  type QuizQuestion,
} from './content/course';
import {
  advanceCourseRun,
  answerQuiz,
  applySimulationResult,
  chooseScenario,
  completeUnitProgress,
  courseScore,
  createCourseRun,
  emptyCourseProgress,
  loadCourseProgress,
  restoreCourseRunScoring,
  saveCourseProgress,
  submitCurrentStep,
  toggleChecklistItem,
  type CourseProgress,
  type CourseRun,
} from './app/courseTraining';
import { applySettings, loadSettings, type StorageLike } from './app/prefs';

function safeStorage(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const storage = safeStorage();
const COURSE_RUN_SNAPSHOT_KEY = 'golden-hour.course.run-snapshot.v1';
applySettings(document, loadSettings(storage, window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false));
let progress: CourseProgress = loadCourseProgress(storage);
let activeUnit: CourseUnit | null = null;
let run: CourseRun | null = null;

const mapView = document.getElementById('course-map')!;
const trainingView = document.getElementById('course-training')!;
const tracksRoot = document.getElementById('tracks')!;
const summary = document.getElementById('course-summary')!;
const stepContent = document.getElementById('step-content')!;
const feedback = document.getElementById('feedback')!;
const actions = document.getElementById('step-actions')!;
const backLink = document.getElementById('back-to-map')!;

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function unitStatus(unit: CourseUnit): string {
  const record = progress.units[unit.id];
  if (!unit.available) return '待开放';
  if (record?.mastered) return `已掌握 · ${record.bestScore} 分`;
  if (record?.completed) return `已完成 · ${record.bestScore} 分`;
  return '未训练';
}

function renderMap(): void {
  mapView.classList.remove('hidden');
  trainingView.classList.add('hidden');
  activeUnit = null;
  run = null;
  const available = COURSE_UNITS.filter((unit) => unit.available);
  const completed = available.filter((unit) => progress.units[unit.id]?.completed).length;
  const mastered = available.filter((unit) => progress.units[unit.id]?.mastered).length;
  summary.innerHTML = `
    <span>本轮开放 <strong>${available.length}</strong> 个完整单元</span>
    <span>已完成 <strong>${completed}/${available.length}</strong></span>
    <span>已掌握 <strong>${mastered}/${available.length}</strong></span>
    <span>课程总图 <strong>${COURSE_UNITS.length}</strong> 个单元</span>`;

  const tracks: Array<{ id: 'resident' | 'firefighter'; title: string; description: string }> = [
    { id: 'resident', title: '居民逃生线', description: '报警 → 浓烟判断 → 关门待援 → 综合决策' },
    { id: 'firefighter', title: '消防救援线', description: '报告侦察 → 门控 → 搜索标记 → 交接撤离' },
  ];
  tracksRoot.innerHTML = tracks.map((track) => {
    const units = COURSE_UNITS.filter((unit) => unit.track === track.id);
    return `<section class="track" aria-labelledby="track-${track.id}">
      <div class="track-head">
        <h2 id="track-${track.id}">${track.title}</h2>
        <p>${track.description}</p>
      </div>
      <div class="unit-grid">
        ${units.map((unit) => {
          const record = progress.units[unit.id];
          const statusClass = record?.mastered ? 'mastered' : record?.completed ? 'done' : '';
          return `<article class="unit-card ${unit.available ? 'available' : 'locked'}" data-unit-card="${unit.id}">
            <div class="unit-top">
              <span>单元 ${unit.order} · 约 ${unit.durationMinutes} 分钟</span>
              <span class="status ${statusClass}">${unitStatus(unit)}</span>
            </div>
            <h3>${escapeHtml(unit.title)}</h3>
            <p>${escapeHtml(unit.summary)}</p>
            <div class="unit-foot">
              <span class="unit-meta">${unit.available ? `训练 ${record?.runs ?? 0} 次` : '后续课程'}</span>
              ${unit.available
                ? `<button type="button" class="${record?.completed ? 'secondary' : 'primary'}" data-start-unit="${unit.id}">${record?.completed ? '再次训练' : '开始学习'}</button>`
                : `<button type="button" disabled aria-label="${escapeHtml(unit.title)}，尚未开放">尚未开放</button>`}
            </div>
          </article>`;
        }).join('')}
      </div>
    </section>`;
  }).join('');
  document.title = '黄金时间 · 训练课程';
  history.replaceState(null, '', location.pathname);
}

function clearRunSnapshot(): void {
  try {
    window.sessionStorage.removeItem(COURSE_RUN_SNAPSHOT_KEY);
  } catch {
    // 会话存储不可用时不影响课程主体。
  }
}

function startUnit(id: string, focus = true): CourseRun | null {
  const unit = getCourseUnit(id);
  if (!unit?.available) return null;
  clearRunSnapshot();
  activeUnit = unit;
  run = createCourseRun(id);
  mapView.classList.add('hidden');
  trainingView.classList.remove('hidden');
  document.getElementById('unit-kicker')!.textContent = unit.subtitle;
  document.getElementById('unit-title')!.textContent = unit.title;
  history.replaceState(null, '', `./course.html?unit=${encodeURIComponent(id)}`);
  renderStep(focus);
  return run;
}

function stepHeadingId(): string {
  return 'current-step-heading';
}

function questionHtml(question: QuizQuestion, index: number): string {
  const answer = run?.answers[question.id];
  const revealed = run?.passed === false && run.feedback.length > 0;
  return `<section class="question" data-question="${question.id}">
    <h3 id="q-${question.id}">${index + 1}. ${escapeHtml(question.prompt)}</h3>
    <fieldset aria-labelledby="q-${question.id}">
      <legend>${escapeHtml(question.prompt)}</legend>
      ${question.options.map((option, optionIndex) => {
        const classes = revealed
          ? optionIndex === question.answerIndex
            ? 'correct'
            : answer === optionIndex
              ? 'wrong'
              : ''
          : '';
        return `<label class="answer-option ${classes}">
          <input type="radio" name="${question.id}" value="${optionIndex}" ${answer === optionIndex ? 'checked' : ''} />
          <span>${escapeHtml(option)}</span>
        </label>`;
      }).join('')}
    </fieldset>
    ${revealed && answer !== undefined && answer !== question.answerIndex
      ? `<p class="explanation"><b>正确答案：</b>${escapeHtml(question.options[question.answerIndex])}<br>${escapeHtml(question.explanation)}</p>`
      : ''}
  </section>`;
}

function renderCompletion(): void {
  if (!activeUnit || !run) return;
  const score = courseScore(run);
  const mastered = run.firstPassPerfect && run.mistakes === 0;
  stepContent.innerHTML = `<div class="lesson-body">
    <span class="result-badge">${mastered ? '一次通过 · 已掌握' : '单元已完成'}</span>
    <div class="result-score"><b>${score}</b><span>/ 100 训练得分</span></div>
    <h2>${mastered ? '关键判断与信息表达均已通过' : '已完成本次训练，可根据错题解析再练一次'}</h2>
    <p>${mastered
      ? '掌握记录已保存。进入 3D 综合演练后，注意在真实移动和压力下保持同样的判断顺序。'
      : `本次出现 ${run.mistakes} 次需要修正的选择或作答。完成与掌握分开记录，重练不会删除历史最佳成绩。`}</p>
    <ul class="key-points">${activeUnit.outcomes.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
    ${activeUnit.simulationHref ? `<p style="margin-top:24px"><a class="primary" href="${activeUnit.simulationHref}" style="display:inline-flex;min-height:44px;align-items:center;padding:10px 16px;border-radius:10px;background:var(--accent);color:#17120a;font-weight:700">${escapeHtml(activeUnit.simulationLabel ?? '进入 3D 演练')} →</a></p>` : ''}
  </div>`;
  feedback.classList.add('hidden');
  actions.innerHTML = `
    <button type="button" class="secondary" data-action="map">返回课程地图</button>
    <button type="button" class="primary" data-action="restart">再练一次</button>`;
  document.getElementById('step-count')!.textContent = '已完成';
  document.getElementById('step-progress')!.setAttribute('aria-valuenow', '100');
  document.getElementById('progress-bar')!.style.width = '100%';
}

function renderStep(focusHeading = false): void {
  if (!activeUnit || !run) return;
  if (run.completed) {
    renderCompletion();
    return;
  }
  const unit = activeUnit;
  const step = unit.steps[run.stepIndex];
  const total = unit.steps.length;
  document.getElementById('step-count')!.textContent = `${Math.min(run.stepIndex + 1, total)} / ${total}`;
  const percent = Math.round((run.stepIndex / total) * 100);
  document.getElementById('step-progress')!.setAttribute('aria-valuenow', String(percent));
  document.getElementById('progress-bar')!.style.width = `${percent}%`;

  if (step.kind === 'brief') {
    stepContent.innerHTML = `<div class="lesson-body">
      <div class="step-label">知识准备 · ${run.stepIndex + 1}</div>
      <h2 id="${stepHeadingId()}" tabindex="-1">${escapeHtml(step.title)}</h2>
      <p>${escapeHtml(step.body)}</p>
      <ul class="key-points">${step.keyPoints.map((point) => `<li>${escapeHtml(point)}</li>`).join('')}</ul>
    </div>`;
  } else if (step.kind === 'scenario') {
    stepContent.innerHTML = `<div class="lesson-body">
      <div class="step-label">情景决策 · ${run.stepIndex + 1}</div>
      <h2 id="${stepHeadingId()}" tabindex="-1">${escapeHtml(step.title)}</h2>
      <p>${escapeHtml(step.prompt)}</p>
      <div class="choices" role="radiogroup" aria-label="${escapeHtml(step.title)}">
        ${step.choices.map((choice, index) => `<button type="button" class="choice" role="radio" aria-checked="${run?.selectedChoice === choice.id}" data-choice="${choice.id}">
          <span class="choice-mark">${String.fromCharCode(65 + index)}</span>
          <span><b>${escapeHtml(choice.label)}</b><small>${escapeHtml(choice.hint)}</small></span>
        </button>`).join('')}
      </div>
    </div>`;
  } else if (step.kind === 'checklist') {
    stepContent.innerHTML = `<div class="lesson-body">
      <div class="step-label">操作清单 · ${run.stepIndex + 1}</div>
      <h2 id="${stepHeadingId()}" tabindex="-1">${escapeHtml(step.title)}</h2>
      <p>${escapeHtml(step.prompt)}</p>
      <div class="checklist">
        ${step.options.map((option) => `<label class="check-item">
          <input type="checkbox" data-check="${option.id}" ${run?.selectedItems.includes(option.id) ? 'checked' : ''} />
          <span>${escapeHtml(option.label)}</span>
        </label>`).join('')}
      </div>
    </div>`;
  } else if (step.kind === 'simulation') {
    stepContent.innerHTML = `<div class="lesson-body">
      <div class="step-label">场景实训 · ${run.stepIndex + 1}</div>
      <h2 id="${stepHeadingId()}" tabindex="-1">${escapeHtml(step.title)}</h2>
      <p>${escapeHtml(step.prompt)}</p>
      ${run.simulationCompleted ? `<p class="explanation"><b>实训已完成：</b>得分 ${run.simulationScore ?? 0} · ${run.simulationMastered ? '动作规范' : '仍有需要修正的动作'}。点击“下一步”进入复盘测验。</p>` : ''}
      <p><a class="primary" href="${step.href}" style="display:inline-flex;min-height:44px;align-items:center;padding:10px 16px;border-radius:10px;background:var(--accent);color:#17120a;font-weight:700">${escapeHtml(step.actionLabel)} →</a></p>
    </div>`;
  } else {
    stepContent.innerHTML = `<div class="lesson-body">
      <div class="step-label">随堂测 · ${run.stepIndex + 1}</div>
      <h2 id="${stepHeadingId()}" tabindex="-1">${escapeHtml(step.title)}</h2>
      ${step.questions.map((question, index) => questionHtml(question, index)).join('')}
    </div>`;
  }

  if (run.feedback) {
    feedback.textContent = run.feedback;
    feedback.classList.remove('hidden');
    feedback.classList.toggle('error', !run.passed);
  } else {
    feedback.classList.add('hidden');
  }

  const last = run.stepIndex === total - 1;
  const nextLabel = last ? '完成并保存' : '下一步';
  if (run.passed) {
    actions.innerHTML = `<button type="button" class="primary" data-action="next">${nextLabel} →</button>`;
  } else if (step.kind === 'simulation') {
    actions.innerHTML = run.simulationCompleted
      ? `<button type="button" class="primary" data-action="submit">确认实训结果 →</button>`
      : `<button type="button" class="secondary" data-action="submit">我已完成撤离，检查实训结果</button>`;
  } else if (step.kind === 'brief') {
    actions.innerHTML = `<button type="button" class="primary" data-action="submit">我已了解，继续 →</button>`;
  } else {
    const label = step.kind === 'quiz' ? '提交测验' : step.kind === 'checklist' ? '核对清单' : '确认选择';
    actions.innerHTML = `<button type="button" class="primary" data-action="submit">${label}</button>`;
  }
  if (focusHeading) {
    document.getElementById(stepHeadingId())?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
}

tracksRoot.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-start-unit]');
  if (button?.dataset.startUnit) startUnit(button.dataset.startUnit);
});

trainingView.addEventListener('click', (event) => {
  const simulationLink = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href*="building.html"]');
  if (!simulationLink || !run) return;
  try {
    window.sessionStorage.setItem(COURSE_RUN_SNAPSHOT_KEY, JSON.stringify(run));
  } catch {
    // 无法保存时仍可进入场景，只是本次回跳不能恢复离页前的失误。
  }
});

stepContent.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-choice]');
  if (!button?.dataset.choice || !run) return;
  run = chooseScenario(run, button.dataset.choice);
  renderStep(false);
  const selected = stepContent.querySelector<HTMLButtonElement>(`[data-choice="${button.dataset.choice}"]`);
  selected?.focus({ preventScroll: true });
});

stepContent.addEventListener('change', (event) => {
  const target = event.target as HTMLInputElement;
  if (!run) return;
  if (target.dataset.check) run = toggleChecklistItem(run, target.dataset.check);
  if (target.name && target.closest('[data-question]')) {
    run = answerQuiz(run, target.name, Number(target.value));
  }
});

actions.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-action]');
  if (!button || !activeUnit || !run) return;
  const action = button.dataset.action;
  if (action === 'map') {
    renderMap();
    document.getElementById('map-title')?.focus({ preventScroll: true });
    return;
  }
  if (action === 'restart') {
    startUnit(activeUnit.id);
    return;
  }
  if (action === 'submit') {
    run = submitCurrentStep(activeUnit, run);
    renderStep(false);
    if (run.feedback) {
      feedback.tabIndex = -1;
      feedback.focus({ preventScroll: true });
    }
    return;
  }
  if (action === 'next') {
    const previous = run;
    const next = advanceCourseRun(activeUnit, run);
    if (next.completed && !previous.completed) {
      progress = completeUnitProgress(progress, activeUnit, next, Date.now());
      saveCourseProgress(storage, progress);
    }
    run = next;
    renderStep(true);
  }
});

backLink.addEventListener('click', (event) => {
  event.preventDefault();
  clearRunSnapshot();
  renderMap();
});

function readRunSnapshot(unit: CourseUnit): Partial<CourseRun> | null {
  try {
    const raw = window.sessionStorage.getItem(COURSE_RUN_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CourseRun>;
    return parsed.unitId === unit.id ? parsed : null;
  } catch {
    return null;
  }
}

function readSimulationResult(unit: CourseUnit): void {
  const raw = sessionStorage.getItem('golden-hour.course.simulation-result');
  if (!raw) return;
  try {
    const result = JSON.parse(raw) as {
      unitId?: string;
      completed?: boolean;
      mastered?: boolean;
      score?: number;
      observed?: boolean;
      lowStanceRatio?: number;
      uprightSeconds?: number;
      reasons?: string[];
    };
    if (result.unitId !== unit.id || !result.completed) return;
    if (run) {
      run = applySimulationResult(run, {
        completed: true,
        mastered: Boolean(result.mastered),
        score: Number(result.score) || 0,
      });
      run.feedback = [
        result.observed === false ? '未先观察烟量。' : '已完成烟量观察。',
        `低姿通过 ${Math.round((result.lowStanceRatio ?? 0) * 100)}%，直立穿烟 ${(result.uprightSeconds ?? 0).toFixed(1)} 秒。`,
        ...(result.reasons ?? []),
      ].join(' ');
      run.passed = true;
    }
    sessionStorage.removeItem('golden-hour.course.simulation-result');
  } catch {
    sessionStorage.removeItem('golden-hour.course.simulation-result');
  }
}

const initialParams = new URLSearchParams(location.search);
const initialUnit = initialParams.get('unit');
if (initialUnit && getCourseUnit(initialUnit)?.available) {
  const unit = getCourseUnit(initialUnit)!;
  const returningSimulation = initialParams.get('simulation') === 'complete';
  // startUnit 会清空旧快照；先取出本次实训前的理论失误记录。
  const savedRun = returningSimulation ? readRunSnapshot(unit) : null;
  const startedRun = startUnit(initialUnit, false);
  if (returningSimulation && startedRun) {
    const simulationIndex = unit.steps.findIndex((step) => step.kind === 'simulation');
    if (simulationIndex >= 0) {
      run = restoreCourseRunScoring(
        { ...startedRun, stepIndex: simulationIndex },
        savedRun
      );
    }
    readSimulationResult(unit);
    clearRunSnapshot();
    renderStep(true);
  }
} else renderMap();
