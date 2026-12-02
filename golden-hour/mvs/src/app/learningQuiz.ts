/**
 * 前后测状态机：纯函数，不读 DOM、不写存储。
 * 前测与后测共用同一套题目；提交后冻结答案，便于重复读取结果。
 */

import { QUIZ_QUESTIONS, type QuizQuestion } from '../content/learning';

/** 未作答用 -1 表示，避免把“选了第一个选项”与“没选”混在一起。 */
export const UNANSWERED = -1;

export interface QuizState {
  questions: QuizQuestion[];
  /** 与 questions 等长；每项是所选下标，未作答为 -1 */
  answers: number[];
  submitted: boolean;
  result: QuizResult | null;
}

export interface QuizItemResult {
  questionId: string;
  topicId: string;
  prompt: string;
  /** 学习者所选下标；未作答为 -1 */
  choice: number;
  answerIndex: number;
  correct: boolean;
  explanation: string;
}

export interface QuizResult {
  total: number;
  correct: number;
  answered: number;
  /** 是否每题都作答 */
  answeredAll: boolean;
  items: QuizItemResult[];
}

/** 只保留计分需要的字段，便于学习增益计算跨前后测复用。 */
export interface QuizScore {
  correct: number;
  total: number;
}

export interface LearningGain {
  pre: number;
  post: number;
  total: number;
  gain: number;
}

/** 按题库创建一次测试；默认使用共享题库，测试可传入自定义题目。 */
export function createQuizState(questions: QuizQuestion[] = QUIZ_QUESTIONS): QuizState {
  return {
    questions: questions.slice(),
    answers: questions.map(() => UNANSWERED),
    submitted: false,
    result: null,
  };
}

/** 记录一次选择；题目下标或选项越界、已提交时返回 false。 */
export function answerQuestion(state: QuizState, questionIndex: number, choice: number): boolean {
  if (state.submitted) return false;
  if (!Number.isInteger(questionIndex) || questionIndex < 0 || questionIndex >= state.questions.length) {
    return false;
  }
  const question = state.questions[questionIndex];
  if (!Number.isInteger(choice) || choice < 0 || choice >= question.options.length) return false;
  state.answers[questionIndex] = choice;
  return true;
}

/** 是否每题都已作答。 */
export function isQuizComplete(state: QuizState): boolean {
  return state.answers.every((choice) => choice !== UNANSWERED);
}

/** 当前答对题数；未作答按答错处理。 */
export function quizScore(state: QuizState): number {
  return state.questions.reduce(
    (sum, question, index) => sum + (state.answers[index] === question.answerIndex ? 1 : 0),
    0
  );
}

/** 提交并冻结答案；重复提交返回同一结果。 */
export function submitQuiz(state: QuizState): QuizResult {
  if (state.result) return state.result;

  const items: QuizItemResult[] = state.questions.map((question, index) => {
    const choice = state.answers[index];
    return {
      questionId: question.id,
      topicId: question.topicId,
      prompt: question.prompt,
      choice,
      answerIndex: question.answerIndex,
      correct: choice === question.answerIndex,
      explanation: question.explanation,
    };
  });
  const total = state.questions.length;
  const correct = items.filter((item) => item.correct).length;
  const answered = state.answers.filter((choice) => choice !== UNANSWERED).length;
  const result: QuizResult = { total, correct, answered, answeredAll: answered === total, items };

  state.submitted = true;
  state.result = result;
  return result;
}

/**
 * 学习增益 = 课后答对题数 - 课前答对题数。
 * 没有前测（跳过或未做）时返回 null，结算只展示课后结果。
 */
export function learningGain(
  pre: QuizScore | null | undefined,
  post: QuizScore
): LearningGain | null {
  if (!pre) return null;
  return {
    pre: pre.correct,
    post: post.correct,
    total: post.total,
    gain: post.correct - pre.correct,
  };
}
