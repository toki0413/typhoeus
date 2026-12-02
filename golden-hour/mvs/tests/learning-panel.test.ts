// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { QUIZ_QUESTIONS, PRO_QUIZ_QUESTIONS } from '../src/content/learning';
import { MISSIONS } from '../src/content/missions';
import { answerQuestion, createQuizState, submitQuiz, type QuizResult } from '../src/app/learningQuiz';
import { openQuiz } from '../src/app/learningPanel';

function mount(): HTMLElement {
  document.body.innerHTML = '<div id="quiz"></div>';
  return document.getElementById('quiz') as HTMLElement;
}

/** 勾选某题的一个选项并触发 change，模拟真实点击。 */
function pick(container: HTMLElement, questionIndex: number, choiceIndex: number): void {
  const field = container.querySelector(`[data-question="${questionIndex}"]`) as HTMLElement;
  const input = field.querySelector(`input[value="${choiceIndex}"]`) as HTMLInputElement;
  input.checked = true;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function submit(container: HTMLElement): void {
  const form = container.querySelector('form') as HTMLFormElement;
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

/** 用真实题目生成一份指定答对数的前测结果。 */
function preResultOf(correct: number): QuizResult {
  const state = createQuizState();
  state.questions.forEach((question, index) => {
    answerQuestion(
      state,
      index,
      index < correct ? question.answerIndex : question.misconceptionIndex
    );
  });
  return submitQuiz(state);
}

describe('前后测面板', () => {
  it('课前测渲染 5 道题，未答完时提交按钮禁用', () => {
    const box = mount();
    openQuiz(box, { mode: 'pre' });

    expect(box.querySelectorAll('fieldset.quiz-q')).toHaveLength(QUIZ_QUESTIONS.length);
    expect(box.querySelectorAll('input[type="radio"]')).toHaveLength(QUIZ_QUESTIONS.length * 4);
    const button = box.querySelector('[data-quiz-action="submit"]') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(box.textContent).toContain('模拟教学，不替代专业培训/认证');
  });

  it('答完题后提交按钮可用，提交显示得分、逐题解析与学习矩阵', () => {
    const box = mount();
    const onSubmit = vi.fn();
    const onClose = vi.fn();
    openQuiz(box, { mode: 'pre', onSubmit, onClose });

    QUIZ_QUESTIONS.forEach((question, index) => {
      pick(box, index, question.answerIndex);
    });
    const button = box.querySelector('[data-quiz-action="submit"]') as HTMLButtonElement;
    expect(button.disabled).toBe(false);

    submit(box);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].correct).toBe(QUIZ_QUESTIONS.length);
    expect(box.textContent).toContain(`课前测 ${QUIZ_QUESTIONS.length}/${QUIZ_QUESTIONS.length}`);
    expect(box.querySelectorAll('.quiz-review li.ok')).toHaveLength(QUIZ_QUESTIONS.length);
    expect(box.querySelectorAll('.quiz-matrix li')).toHaveLength(8);

    const enter = box.querySelector('[data-quiz-action="enter"]') as HTMLElement;
    expect(enter).not.toBeNull();
    enter.click();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(box.innerHTML).toBe('');
  });

  it('课前测可以跳过，并允许重复关闭而不重复回调', () => {
    const box = mount();
    const onClose = vi.fn();
    const handle = openQuiz(box, { mode: 'pre', onClose });

    (box.querySelector('[data-quiz-action="skip"]') as HTMLElement).click();
    expect(onClose).toHaveBeenCalledTimes(1);

    handle.close();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(box.innerHTML).toBe('');
  });

  it('课后测展示“课前 X → 课后 Y”的学习增益', () => {
    const box = mount();
    const onSubmit = vi.fn();
    openQuiz(box, { mode: 'post', preResult: preResultOf(2), onSubmit });

    // 后测只答对 3 题：前 3 题选正确答案，后 2 题选误区。
    QUIZ_QUESTIONS.forEach((question, index) => {
      pick(box, index, index < 3 ? question.answerIndex : question.misconceptionIndex);
    });
    expect(box.querySelector('[data-quiz-action="skip"]')).toBeNull();
    submit(box);

    expect(onSubmit.mock.calls[0][0].correct).toBe(3);
    expect(box.textContent).toContain('课前 2/5 → 课后 3/5');
    expect(box.textContent).toContain('+1');
    expect(box.querySelectorAll('.quiz-review li.bad')).toHaveLength(2);
    expect(box.querySelector('[data-quiz-action="enter"]')).toBeNull();
  });

  it('没有前测成绩时课后测只显示本次得分', () => {
    const box = mount();
    openQuiz(box, { mode: 'post', preResult: null });
    QUIZ_QUESTIONS.forEach((question, index) => {
      pick(box, index, question.answerIndex);
    });
    submit(box);

    expect(box.textContent).toContain('课后测 5/5');
    expect(box.textContent).not.toContain('课前');
  });
});

describe('专业版与复盘联动', () => {
  it('专业版使用专业题库并渲染 6 条矩阵与审校状态', () => {
    const box = mount();
    openQuiz(box, { mode: 'pre', audience: 'professional' });
    expect(box.querySelectorAll('fieldset.quiz-q')).toHaveLength(PRO_QUIZ_QUESTIONS.length);
    expect(box.textContent).toContain('专业版');

    PRO_QUIZ_QUESTIONS.forEach((question, index) => {
      pick(box, index, question.answerIndex);
    });
    submit(box);

    expect(box.querySelectorAll('.quiz-matrix li')).toHaveLength(6);
    expect(box.textContent).toContain('待消防专家复核');
  });

  it('错题会映射到当前任务的目标与复盘建议', () => {
    const box = mount();
    openQuiz(box, { mode: 'post', preResult: null, mission: MISSIONS[0] });
    QUIZ_QUESTIONS.forEach((question, index) => {
      pick(box, index, question.misconceptionIndex);
    });
    submit(box);

    expect(box.textContent).toContain('错题复盘');
    expect(box.textContent).toContain('复盘联动');
    expect(box.textContent).toContain('进入 202 客厅');
    expect(box.textContent).toContain('返回入口撤离');
  });

  it('全对时不出现错题复盘', () => {
    const box = mount();
    openQuiz(box, { mode: 'post', preResult: null, mission: MISSIONS[0] });
    QUIZ_QUESTIONS.forEach((question, index) => {
      pick(box, index, question.answerIndex);
    });
    submit(box);

    expect(box.textContent).not.toContain('错题复盘');
  });
});
