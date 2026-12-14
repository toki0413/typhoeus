import { describe, it, expect } from 'vitest';
import { QUIZ_QUESTIONS, type QuizQuestion } from '../src/content/learning';
import {
  UNANSWERED,
  answerQuestion,
  createQuizState,
  isQuizComplete,
  learningGain,
  quizScore,
  submitQuiz,
} from '../src/app/learningQuiz';

function answerAllCorrect(state: ReturnType<typeof createQuizState>): void {
  state.questions.forEach((question, index) => {
    answerQuestion(state, index, question.answerIndex);
  });
}

const customQuestion: QuizQuestion = {
  id: 'q-custom',
  topicId: 'smoke-deadlier',
  prompt: '自定义题',
  options: ['A', 'B', 'C', 'D'],
  answerIndex: 2,
  misconceptionIndex: 0,
  explanation: '测试用解析',
};

describe('前后测状态机', () => {
  it('默认使用共享题库，且初始全部未作答', () => {
    const state = createQuizState();
    expect(state.questions).toHaveLength(QUIZ_QUESTIONS.length);
    expect(state.answers).toEqual(QUIZ_QUESTIONS.map(() => UNANSWERED));
    expect(state.submitted).toBe(false);
    expect(state.result).toBeNull();
    expect(isQuizComplete(state)).toBe(false);
  });

  it('可以传入自定义题库，初始答案长度与题目一致', () => {
    const state = createQuizState([customQuestion]);
    expect(state.questions).toHaveLength(1);
    expect(state.answers).toEqual([UNANSWERED]);
  });

  it('记录合法选择，越界或非整数选择被拒绝', () => {
    const state = createQuizState([customQuestion]);
    expect(answerQuestion(state, 0, 2)).toBe(true);
    expect(state.answers[0]).toBe(2);

    expect(answerQuestion(state, 0, -1)).toBe(false);
    expect(answerQuestion(state, 0, 4)).toBe(false);
    expect(answerQuestion(state, 0, 1.5)).toBe(false);
    expect(answerQuestion(state, -1, 1)).toBe(false);
    expect(answerQuestion(state, 1, 1)).toBe(false);
    expect(state.answers[0]).toBe(2);
  });

  it('全部作答后才视为完成', () => {
    const state = createQuizState([customQuestion]);
    expect(isQuizComplete(state)).toBe(false);
    answerQuestion(state, 0, 2);
    expect(isQuizComplete(state)).toBe(true);
  });

  it('计分只算答对，未作答按答错处理', () => {
    const state = createQuizState([customQuestion]);
    expect(quizScore(state)).toBe(0);
    answerQuestion(state, 0, customQuestion.misconceptionIndex);
    expect(quizScore(state)).toBe(0);
    answerQuestion(state, 0, customQuestion.answerIndex);
    expect(quizScore(state)).toBe(1);
  });

  it('提交后生成逐题结果并冻结答案', () => {
    const state = createQuizState([customQuestion]);
    answerQuestion(state, 0, customQuestion.answerIndex);
    const result = submitQuiz(state);

    expect(result.total).toBe(1);
    expect(result.correct).toBe(1);
    expect(result.answered).toBe(1);
    expect(result.answeredAll).toBe(true);
    expect(result.items[0]).toMatchObject({
      questionId: 'q-custom',
      choice: 2,
      answerIndex: 2,
      correct: true,
    });

    expect(answerQuestion(state, 0, 0)).toBe(false);
    expect(state.answers[0]).toBe(2);
  });

  it('重复提交返回同一结果对象', () => {
    const state = createQuizState([customQuestion]);
    answerQuestion(state, 0, customQuestion.answerIndex);
    const first = submitQuiz(state);
    const second = submitQuiz(state);
    expect(second).toBe(first);
  });

  it('未答完就提交时记录已答数量', () => {
    const state = createQuizState([customQuestion]);
    const result = submitQuiz(state);
    expect(result.answered).toBe(0);
    expect(result.answeredAll).toBe(false);
    expect(result.correct).toBe(0);
    expect(result.items[0].choice).toBe(UNANSWERED);
  });

  it('全对得到满分', () => {
    const state = createQuizState();
    answerAllCorrect(state);
    const result = submitQuiz(state);
    expect(result.correct).toBe(result.total);
    expect(quizScore(state)).toBe(result.total);
  });
});

describe('学习增益', () => {
  it('没有前测时返回 null', () => {
    expect(learningGain(null, { correct: 3, total: 5 })).toBeNull();
    expect(learningGain(undefined, { correct: 3, total: 5 })).toBeNull();
  });

  it('课后减课前得到正增益', () => {
    expect(learningGain({ correct: 2, total: 5 }, { correct: 5, total: 5 })).toEqual({
      pre: 2,
      post: 5,
      total: 5,
      gain: 3,
    });
  });

  it('成绩下降时增益为负', () => {
    expect(learningGain({ correct: 4, total: 5 }, { correct: 1, total: 5 })?.gain).toBe(-3);
  });
});
