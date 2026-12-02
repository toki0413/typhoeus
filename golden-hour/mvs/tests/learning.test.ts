import { describe, it, expect } from 'vitest';
import {
  DISCLAIMER,
  LEARNING_MATRIX,
  PRO_LEARNING_MATRIX,
  PRO_QUIZ_QUESTIONS,
  QUIZ_QUESTIONS,
  REVIEW_NOTICE,
  learningTopicById,
  matrixForAudience,
  quizQuestionsForAudience,
  topicLessonLink,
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

describe('专业版学习矩阵与题库', () => {
  it('专业版覆盖 6 个训练要点且 id 唯一', () => {
    expect(PRO_LEARNING_MATRIX).toHaveLength(6);
    expect(new Set(PRO_LEARNING_MATRIX.map((topic) => topic.id)).size).toBe(6);
    expect(PRO_LEARNING_MATRIX.every((topic) => topic.audience === 'professional')).toBe(true);
  });

  it('专业版每题 4 个选项，答案与误区合法且映射到专业知识点', () => {
    const topicIds = new Set(PRO_LEARNING_MATRIX.map((topic) => topic.id));
    expect(PRO_QUIZ_QUESTIONS).toHaveLength(5);
    for (const question of PRO_QUIZ_QUESTIONS) {
      expect(question.options).toHaveLength(4);
      expect(question.answerIndex).toBeGreaterThanOrEqual(0);
      expect(question.answerIndex).toBeLessThan(4);
      expect(question.misconceptionIndex).not.toBe(question.answerIndex);
      expect(topicIds.has(question.topicId), `缺少知识点 ${question.topicId}`).toBe(true);
    }
  });

  it('按受众返回对应矩阵与题库', () => {
    expect(matrixForAudience('public')).toBe(LEARNING_MATRIX);
    expect(matrixForAudience('professional')).toBe(PRO_LEARNING_MATRIX);
    expect(quizQuestionsForAudience('public')).toBe(QUIZ_QUESTIONS);
    expect(quizQuestionsForAudience('professional')).toBe(PRO_QUIZ_QUESTIONS);
  });

  it('所有知识点都有审校状态标记，未复核时明确待审', () => {
    for (const topic of [...LEARNING_MATRIX, ...PRO_LEARNING_MATRIX]) {
      expect(topic.review).toBeDefined();
      expect(['pending', 'reviewed']).toContain(topic.review.status);
      expect(topic.review.note.trim()).not.toBe('');
      if (topic.review.status === 'pending') {
        expect(topic.review.note).toContain('待消防专家复核');
      }
    }
    expect(REVIEW_NOTICE).toContain('待消防专家复核');
  });

  it('每个知识点都能映射到任务目标与复盘建议', () => {
    const objectiveIds = new Set(['reach', 'suppress', 'rescue', 'evacuate']);
    for (const topic of [...LEARNING_MATRIX, ...PRO_LEARNING_MATRIX]) {
      const link = topicLessonLink(topic.id);
      expect(link, `缺少复盘映射：${topic.id}`).toBeDefined();
      expect(link!.objectiveIds.length).toBeGreaterThan(0);
      expect(link!.debrief.trim()).not.toBe('');
      for (const id of link!.objectiveIds) {
        expect(objectiveIds.has(id), `未知目标 ${id}`).toBe(true);
      }
    }
  });
});
