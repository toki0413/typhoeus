import { describe, it, expect } from 'vitest';
import {
  buildValidationReport,
  summarizeByAudience,
  summarizeCohort,
  type ParticipantRecord,
} from '../src/app/validation';

function record(overrides: Partial<ParticipantRecord> = {}): ParticipantRecord {
  return {
    id: 'P01',
    audience: 'public',
    pre: 2,
    post: 4,
    transfer: 3,
    ...overrides,
  };
}

describe('学习效果汇总', () => {
  it('空样本返回全零，不产生 NaN', () => {
    expect(summarizeCohort([])).toEqual({
      n: 0,
      preMean: 0,
      postMean: 0,
      gainMean: 0,
      improved: 0,
      unchanged: 0,
      declined: 0,
      transferCorrect: 0,
      transferPossible: 0,
      transferRate: 0,
      completionRate: 0,
    });
  });

  it('统计均值、增益与升降分布', () => {
    const summary = summarizeCohort([
      record({ id: 'P01', pre: 2, post: 4, transfer: 3 }),
      record({ id: 'P02', pre: 3, post: 3, transfer: 2 }),
      record({ id: 'P03', pre: 4, post: 2, transfer: 1, completed: false }),
    ]);
    expect(summary.n).toBe(3);
    expect(summary.preMean).toBeCloseTo(3, 6);
    expect(summary.postMean).toBeCloseTo(3, 6);
    expect(summary.gainMean).toBeCloseTo(0, 6);
    expect(summary.improved).toBe(1);
    expect(summary.unchanged).toBe(1);
    expect(summary.declined).toBe(1);
    expect(summary.transferCorrect).toBe(6);
    expect(summary.transferPossible).toBe(12);
    expect(summary.transferRate).toBeCloseTo(0.5, 6);
    expect(summary.completionRate).toBeCloseTo(2 / 3, 6);
  });

  it('按受众分组，跳过没有样本的组', () => {
    const groups = summarizeByAudience([
      record({ id: 'P01', audience: 'public' }),
      record({ id: 'P02', audience: 'public' }),
      record({ id: 'P03', audience: 'professional' }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups.find((group) => group.audience === 'public')?.summary.n).toBe(2);
    expect(groups.find((group) => group.audience === 'professional')?.summary.n).toBe(1);

    const onlyPublic = summarizeByAudience([record()]);
    expect(onlyPublic).toHaveLength(1);
    expect(onlyPublic[0].audience).toBe('public');
  });
});

describe('学习效果报告', () => {
  it('合成样本报告醒目标注数据性质，不构成效果证据', () => {
    const report = buildValidationReport({
      date: '2026-12-02',
      synthetic: true,
      records: [record()],
      note: '示例样本',
    });
    expect(report).toContain('合成样本');
    expect(report).toContain('不构成学习效果证据');
    expect(report).toContain('不得对外宣称学习有效');
    expect(report).toContain('免责声明');
    expect(report).toContain('样本量 | 1');
  });

  it('真人样本报告不出现合成样本警告', () => {
    const report = buildValidationReport({
      date: '2026-12-02',
      synthetic: false,
      records: [record(), record({ id: 'P02', audience: 'professional', pre: 1, post: 5 })],
    });
    expect(report).toContain('真人样本');
    expect(report).not.toContain('不得对外宣称学习有效');
    expect(report).toContain('大众');
    expect(report).toContain('专业');
  });

  it('空样本给出先招募的下一步建议', () => {
    const report = buildValidationReport({
      date: '2026-12-02',
      synthetic: false,
      records: [],
    });
    expect(report).toContain('暂无有效样本');
    expect(report).toContain('先按协议招募 20–30 名参与者');
  });

  it('报告包含方法、迁移、限制与执行协议', () => {
    const report = buildValidationReport({
      date: '2026-12-02',
      synthetic: false,
      records: [record()],
    });
    expect(report).toContain('## 1. 方法');
    expect(report).toContain('## 4. 迁移场景');
    expect(report).toContain('## 5. 限制');
    expect(report).toContain('## 7. 执行协议');
    expect(report).toContain('不替代专业培训/认证');
  });
});
