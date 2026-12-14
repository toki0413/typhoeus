import { describe, it, expect } from 'vitest';
import { LEARNING_MATRIX } from '../src/content/learning';
import {
  TRANSFER_SCENARIOS,
  transferScenarioById,
} from '../src/content/transfer';

describe('迁移场景题库', () => {
  it('包含 4 个场景且 id 唯一', () => {
    expect(TRANSFER_SCENARIOS).toHaveLength(4);
    expect(new Set(TRANSFER_SCENARIOS.map((item) => item.id)).size).toBe(4);
  });

  it('每个场景有情境、题干、4 个选项与解析', () => {
    for (const scenario of TRANSFER_SCENARIOS) {
      expect(scenario.situation.trim()).not.toBe('');
      expect(scenario.prompt.trim()).not.toBe('');
      expect(scenario.options).toHaveLength(4);
      expect(scenario.explanation.trim()).not.toBe('');
      expect(Number.isInteger(scenario.answerIndex)).toBe(true);
      expect(scenario.answerIndex).toBeGreaterThanOrEqual(0);
      expect(scenario.answerIndex).toBeLessThan(4);
      expect(scenario.misconceptionIndex).not.toBe(scenario.answerIndex);
    }
  });

  it('每个场景都映射到学习矩阵知识点', () => {
    const ids = new Set(LEARNING_MATRIX.map((topic) => topic.id));
    for (const scenario of TRANSFER_SCENARIOS) {
      expect(ids.has(scenario.topicId), `缺少知识点 ${scenario.topicId}`).toBe(true);
    }
  });

  it('可以按 id 查找且未知 id 返回 undefined', () => {
    expect(transferScenarioById('ts-wok-fire')?.topicId).toBe('kitchen-oil');
    expect(transferScenarioById('不存在')).toBeUndefined();
  });
});
