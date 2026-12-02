import { describe, it, expect } from 'vitest';
import {
  DISCLAIMER,
  LEARNING_MATRIX,
  QUIZ_QUESTIONS,
  learningTopicById,
} from '../src/content/learning';

describe('学习矩阵', () => {
  it('大众版覆盖 8 个知识点且 id 唯一', () => {
    const publicTopics = LEARNING_MATRIX.filter((topic) => topic.audience === 'public');
    expect(publicTopics).toHaveLength(8);
    expect(new Set(LEARNING_MATRIX.map((topic) => topic.id)).size).toBe(LEARNING_MATRIX.length);
  });

  it('每个知识点都写清目标、误区、正确做法与现实后果', () => {
    for (const topic of LEARNING_MATRIX) {
      expect(topic.title.trim()).not.toBe('');
      expect(topic.goal.trim()).not.toBe('');
      expect(topic.misconception.trim()).not.toBe('');
      expect(topic.correct.trim()).not.toBe('');
      expect(topic.reality.trim()).not.toBe('');
      expect(topic.sourceNote.trim()).not.toBe('');
    }
  });

  it('依据说明只引用公开科普口径，不伪造标准编号', () => {
    for (const topic of LEARNING_MATRIX) {
      expect(topic.sourceNote).toContain('公开');
      expect(topic.sourceNote).not.toMatch(/\b(GB|GA|XF|GB\/T)\s?\d/);
    }
  });

  it('可以按 id 查找知识点', () => {
    expect(learningTopicById('smoke-deadlier')?.title).toBe('烟比火更致命');
    expect(learningTopicById('不存在')).toBeUndefined();
  });
});

describe('前后测题库', () => {
  it('固定 5 道题且 id 唯一', () => {
    expect(QUIZ_QUESTIONS).toHaveLength(5);
    expect(new Set(QUIZ_QUESTIONS.map((question) => question.id)).size).toBe(
      QUIZ_QUESTIONS.length
    );
  });

  it('每题 4 个选项，答案与误区下标合法且互不相同', () => {
    for (const question of QUIZ_QUESTIONS) {
      expect(question.options).toHaveLength(4);
      expect(Number.isInteger(question.answerIndex)).toBe(true);
      expect(question.answerIndex).toBeGreaterThanOrEqual(0);
      expect(question.answerIndex).toBeLessThan(4);
      expect(Number.isInteger(question.misconceptionIndex)).toBe(true);
      expect(question.misconceptionIndex).toBeGreaterThanOrEqual(0);
      expect(question.misconceptionIndex).toBeLessThan(4);
      expect(question.misconceptionIndex).not.toBe(question.answerIndex);
    }
  });

  it('每题都映射到学习矩阵中的知识点', () => {
    for (const question of QUIZ_QUESTIONS) {
      const topic = learningTopicById(question.topicId);
      expect(topic, `缺少知识点 ${question.topicId}`).toBeDefined();
      expect(question.explanation.trim()).not.toBe('');
      expect(question.prompt.trim()).not.toBe('');
    }
  });

  it('免责声明明确“不替代专业培训/认证”', () => {
    expect(DISCLAIMER).toContain('不替代专业培训/认证');
  });
});
