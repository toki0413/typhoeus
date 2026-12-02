/**
 * 前后测面板：把 QuizState 渲染成可访问的单选问卷，并处理提交、跳过与结果复盘。
 * 只操作传入容器的 DOM，不改模拟状态；是否暂停主循环由入口决定。
 */

import {
  DISCLAIMER,
  REVIEW_NOTICE,
  matrixForAudience,
  learningTopicById,
  quizQuestionsForAudience,
  topicLessonLink,
  type LearningAudience,
} from '../content/learning';
import type { MissionDefinition } from '../content/missions';
import {
  answerQuestion,
  createQuizState,
  isQuizComplete,
  learningGain,
  submitQuiz,
  type QuizResult,
  type QuizState,
} from './learningQuiz';

export interface QuizOptions {
  mode: 'pre' | 'post';
  /** 使用大众版还是专业版题库；默认大众版。 */
  audience?: LearningAudience;
  /** 后测时传入课前成绩，用于展示“课前 X → 课后 Y”；跳过前测时传 null。 */
  preResult?: QuizResult | null;
  /** 当前任务，用于把错题映射到任务目标；自由演练可不传。 */
  mission?: MissionDefinition | null;
  onSubmit?: (result: QuizResult) => void;
  onClose?: () => void;
}

export interface QuizHandle {
  readonly state: QuizState;
  /** 已提交时返回结果，否则为 null */
  readonly result: QuizResult | null;
  close(): void;
}

let quizSeq = 0;

/** 面板内的静态文案来自题库，仍统一转义，避免以后换成用户数据时出错。 */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 把一次测试渲染到容器并返回句柄；重复打开会替换容器内容。 */
export function openQuiz(container: HTMLElement, options: QuizOptions): QuizHandle {
  quizSeq += 1;
  const prefix = `quiz-${quizSeq}`;
  const audience: LearningAudience = options.audience ?? 'public';
  const audienceLabel = audience === 'professional' ? '专业版' : '大众版';
  const state = createQuizState(quizQuestionsForAudience(audience));
  const controller = new AbortController();
  const previousFocus = (typeof document !== 'undefined' ? document.activeElement : null) as HTMLElement | null;
  let closed = false;

  const titleText =
    options.mode === 'pre'
      ? `课前测 · 先摸个底（${audienceLabel}）`
      : `课后测 · 看看学会了什么（${audienceLabel}）`;
  const introText =
    options.mode === 'pre'
      ? '5 道单选题，用来记录演练前的判断。跳过不影响开始。'
      : options.preResult
        ? '用同一套题复测，结算会显示课前到课后的学习增益。'
        : '用同一套题复测，提交后显示本次得分与逐题解析。';

  container.innerHTML = `
    <div class="quiz-card">
      <h2 id="${prefix}-title" tabindex="-1">${titleText}</h2>
      <p id="${prefix}-intro">${introText}</p>
      <form class="quiz-form" novalidate>
        ${state.questions
          .map(
            (question, index) => `
          <fieldset class="quiz-q" data-question="${index}">
            <legend><b>${index + 1}.</b> ${escapeHtml(question.prompt)}</legend>
            ${question.options
              .map(
                (option, choice) => `
              <label class="quiz-option">
                <input type="radio" name="${prefix}-q${index}" value="${choice}" />
                <span>${escapeHtml(option)}</span>
              </label>`
              )
              .join('')}
          </fieldset>`
          )
          .join('')}
        <div class="quiz-actions">
          <button type="submit" data-quiz-action="submit" disabled>提交${
            options.mode === 'pre' ? '前测' : '后测'
          }</button>
          ${
            options.mode === 'pre'
              ? '<button type="button" data-quiz-action="skip">跳过，直接开始</button>'
              : ''
          }
        </div>
        <p class="quiz-note">${DISCLAIMER} ${REVIEW_NOTICE}</p>
      </form>
      <div class="quiz-result" aria-live="polite"></div>
    </div>`;

  const form = container.querySelector('form') as HTMLFormElement;
  const actions = container.querySelector('.quiz-actions') as HTMLElement;
  const submitButton = container.querySelector(
    '[data-quiz-action="submit"]'
  ) as HTMLButtonElement;
  const resultBox = container.querySelector('.quiz-result') as HTMLElement;

  function close(): void {
    if (closed) return;
    closed = true;
    controller.abort();
    container.innerHTML = '';
    // 关闭后把焦点交还打开前的元素，键盘用户不必重新寻路。
    if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus();
    options.onClose?.();
  }

  function renderResult(result: QuizResult): void {
    actions.hidden = true;
    const gain = options.mode === 'post' ? learningGain(options.preResult, result) : null;
    const answeredNote = result.answeredAll ? '' : `（已答 ${result.answered}/${result.total}）`;
    const scoreLine =
      options.mode === 'pre'
        ? `课前测 ${result.correct}/${result.total}${answeredNote}`
        : gain
          ? `课前 ${gain.pre}/${gain.total} → 课后 ${gain.post}/${gain.total} · 学习增益 ${
              gain.gain >= 0 ? '+' : ''
            }${gain.gain}${answeredNote}`
          : `课后测 ${result.correct}/${result.total}${answeredNote}`;

    const review = result.items
      .map((item, index) => {
        const question = state.questions[index];
        const chosen =
          item.choice >= 0 ? question.options[item.choice] : '未作答';
        const answer = question.options[item.answerIndex];
        const topic = learningTopicById(item.topicId);
        const link = topicLessonLink(item.topicId);
        // 错题才做复盘联动；答对不额外堆信息。
        const linkedTitles =
          link && options.mission
            ? link.objectiveIds
                .map(
                  (id) =>
                    options.mission?.objectives.find((objective) => objective.id === id)
                      ?.title
                )
                .filter((title): title is string => Boolean(title))
            : [];
        const linkHtml =
          !item.correct && link
            ? `<span class="quiz-link">复盘联动：${
                linkedTitles.length
                  ? `关联目标「${escapeHtml(linkedTitles.join('、'))}」；`
                  : ''
              }${escapeHtml(link.debrief)}</span>`
            : '';
        return `<li class="${item.correct ? 'ok' : 'bad'}">
          <b>${item.correct ? '✓' : '✗'}</b> ${escapeHtml(item.prompt)}
          <span>你的选择：${escapeHtml(chosen)} · 正确答案：${escapeHtml(answer)}</span>
          <span>${escapeHtml(item.explanation)}</span>
          ${topic ? `<span class="quiz-topic">知识点：${escapeHtml(topic.title)}</span>` : ''}
          ${linkHtml}
        </li>`;
      })
      .join('');

    // 错题复盘汇总：按知识点去重，指出关联任务目标。
    const wrongLinks = result.items
      .filter((item) => !item.correct)
      .map((item) => {
        const topic = learningTopicById(item.topicId);
        const link = topicLessonLink(item.topicId);
        if (!topic || !link) return '';
        const titles = link.objectiveIds
          .map(
            (id) =>
              options.mission?.objectives.find((objective) => objective.id === id)?.title
          )
          .filter((title): title is string => Boolean(title));
        return `<li><b>${escapeHtml(topic.title)}</b>${
          titles.length ? ` → 关联目标「${escapeHtml(titles.join('、'))}」` : ''
        }<span>${escapeHtml(link.debrief)}</span></li>`;
      })
      .filter(Boolean)
      .join('');

    const matrix = matrixForAudience(audience)
      .map((topic) => {
        const reviewText =
          topic.review.status === 'reviewed'
            ? `已复核${topic.review.reviewer ? `：${topic.review.reviewer}` : ''}`
            : '待消防专家复核';
        return `<li>
        <b>${escapeHtml(topic.title)}</b>
        <span>常见误区：${escapeHtml(topic.misconception)}</span>
        <span>正确做法：${escapeHtml(topic.correct)}</span>
        <span>现实后果：${escapeHtml(topic.reality)}</span>
        <span class="quiz-review-state">审校：${escapeHtml(reviewText)}</span>
      </li>`;
      })
      .join('');

    resultBox.innerHTML = `
      <p class="quiz-score">${scoreLine}</p>
      <ul class="quiz-review">${review}</ul>
      ${wrongLinks ? `<h3>错题复盘</h3><ul class="quiz-links">${wrongLinks}</ul>` : ''}
      <h3>本关学习矩阵（${audienceLabel}）</h3>
      <ul class="quiz-matrix">${matrix}</ul>
      ${
        options.mode === 'pre'
          ? '<button type="button" data-quiz-action="enter">开始演练</button>'
          : ''
      }
      <p class="quiz-note">${DISCLAIMER} ${REVIEW_NOTICE}</p>`;
  }

  function doSubmit(): void {
    if (state.submitted) return;
    const result = submitQuiz(state);
    renderResult(result);
    options.onSubmit?.(result);
  }

  container.addEventListener(
    'change',
    (event) => {
      const input = event.target as HTMLInputElement;
      if (input.type !== 'radio') return;
      const field = input.closest('[data-question]') as HTMLElement | null;
      if (!field) return;
      const index = Number(field.dataset.question);
      if (answerQuestion(state, index, Number(input.value))) {
        submitButton.disabled = !isQuizComplete(state);
      }
    },
    { signal: controller.signal }
  );

  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault();
      doSubmit();
    },
    { signal: controller.signal }
  );

  container.addEventListener(
    'click',
    (event) => {
      const button = (event.target as HTMLElement).closest('[data-quiz-action]') as
        | HTMLElement
        | null;
      if (!button) return;
      const action = button.dataset.quizAction;
      if (action === 'skip' || action === 'enter') close();
    },
    { signal: controller.signal }
  );

  // 课前测允许 Esc 跳过；课后测嵌在结算里，不因 Esc 清空结果。
  if (options.mode === 'pre') {
    container.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape') close();
      },
      { signal: controller.signal }
    );
  }

  const heading = container.querySelector('h2') as HTMLElement | null;
  heading?.focus();

  return {
    state,
    get result() {
      return state.result;
    },
    close,
  };
}
