/**
 * 学习效果验证统计与报告生成：纯函数，不读 DOM、不写文件。
 * 入口脚本负责读写 JSON/Markdown；这里只做聚合与排版，便于单测。
 */

import type { LearningAudience } from '../content/learning';

export interface ParticipantRecord {
  /** 匿名编号，不写姓名 */
  id: string;
  audience: LearningAudience;
  /** 前测答对题数 */
  pre: number;
  /** 后测答对题数 */
  post: number;
  /** 迁移场景答对题数 */
  transfer: number;
  /** 前/后测总题数；默认 5 */
  prePostTotal?: number;
  /** 迁移场景总题数；默认 4 */
  transferTotal?: number;
  /** 是否完成整个流程；缺省视为完成 */
  completed?: boolean;
  notes?: string;
}

export interface CohortSummary {
  n: number;
  preMean: number;
  postMean: number;
  gainMean: number;
  improved: number;
  unchanged: number;
  declined: number;
  transferCorrect: number;
  transferPossible: number;
  transferRate: number;
  completionRate: number;
}

const DEFAULT_PRE_POST_TOTAL = 5;
const DEFAULT_TRANSFER_TOTAL = 4;

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** 汇总一个样本：均值、增益、升降分布与迁移正确率。 */
export function summarizeCohort(records: ParticipantRecord[]): CohortSummary {
  const n = records.length;
  if (n === 0) {
    return {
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
    };
  }

  let improved = 0;
  let unchanged = 0;
  let declined = 0;
  let transferCorrect = 0;
  let transferPossible = 0;
  let completed = 0;

  for (const record of records) {
    if (record.post > record.pre) improved += 1;
    else if (record.post === record.pre) unchanged += 1;
    else declined += 1;

    transferCorrect += record.transfer;
    transferPossible += record.transferTotal ?? DEFAULT_TRANSFER_TOTAL;
    if (record.completed !== false) completed += 1;
  }

  const preMean = mean(records.map((record) => record.pre));
  const postMean = mean(records.map((record) => record.post));
  return {
    n,
    preMean,
    postMean,
    gainMean: mean(records.map((record) => record.post - record.pre)),
    improved,
    unchanged,
    declined,
    transferCorrect,
    transferPossible,
    transferRate: transferPossible > 0 ? transferCorrect / transferPossible : 0,
    completionRate: completed / n,
  };
}

/** 按受众分组汇总；没有对应样本时返回空数组。 */
export function summarizeByAudience(
  records: ParticipantRecord[]
): { audience: LearningAudience; summary: CohortSummary }[] {
  const audiences: LearningAudience[] = ['public', 'professional'];
  return audiences
    .map((audience) => ({
      audience,
      summary: summarizeCohort(records.filter((record) => record.audience === audience)),
    }))
    .filter((entry) => entry.summary.n > 0);
}

const AUDIENCE_LABEL: Record<LearningAudience, string> = {
  public: '大众',
  professional: '专业',
};

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export interface ValidationReportInput {
  title?: string;
  /** 报告日期，ISO 或 YYYY-MM-DD */
  date: string;
  /** true 表示合成样本，只用于验证统计与报告管线 */
  synthetic: boolean;
  records: ParticipantRecord[];
  /** 额外说明，例如执行地点、主试 */
  note?: string;
}

/**
 * 生成 Markdown 报告。合成样本必须在标题下显著声明，
 * 避免被误读为真实学习效果证据。
 */
export function buildValidationReport(input: ValidationReportInput): string {
  const title = input.title ?? '学习效果验证报告';
  const summary = summarizeCohort(input.records);
  const byAudience = summarizeByAudience(input.records);
  const nature = input.synthetic
    ? '合成样本（仅用于验证统计与报告管线，不构成学习效果证据）'
    : '真人样本';
  const lines: string[] = [];

  lines.push(`# ${title}`);
  lines.push('');
  lines.push(`> 数据性质：${nature}`);
  lines.push(`> 生成日期：${input.date}`);
  lines.push('> 免责声明：模拟教学，不替代专业培训/认证。');
  if (input.note) lines.push(`> 说明：${input.note}`);
  lines.push('');

  lines.push('## 1. 方法');
  lines.push('');
  lines.push('- 前测：5 道单选题，覆盖大众版或专业版学习矩阵。');
  lines.push('- 演练：完成一次火场任务，包含进入、压制/救援与撤离。');
  lines.push('- 后测：与前测同一题库，比较课前到课后的答对题数。');
  lines.push('- 迁移：4 个新情境题，不复述原题，检查原则能否换场景应用。');
  lines.push('- 学习增益 = 后测答对题数 − 前测答对题数。');
  lines.push('');

  lines.push('## 2. 总体结果');
  lines.push('');
  if (summary.n === 0) {
    lines.push('暂无有效样本。');
  } else {
    lines.push('| 指标 | 数值 |');
    lines.push('| --- | --- |');
    lines.push(`| 样本量 | ${summary.n} |`);
    lines.push(`| 前测均值 | ${summary.preMean.toFixed(2)} / 5 |`);
    lines.push(`| 后测均值 | ${summary.postMean.toFixed(2)} / 5 |`);
    lines.push(`| 平均学习增益 | ${summary.gainMean >= 0 ? '+' : ''}${summary.gainMean.toFixed(2)} |`);
    lines.push(`| 迁移正确率 | ${pct(summary.transferRate)} |`);
    lines.push(`| 完成率 | ${pct(summary.completionRate)} |`);
    lines.push('');
    lines.push(
      `增益分布：提升 ${summary.improved} 人，持平 ${summary.unchanged} 人，下降 ${summary.declined} 人。`
    );
  }
  lines.push('');

  lines.push('## 3. 分受众结果');
  lines.push('');
  if (byAudience.length === 0) {
    lines.push('暂无分组数据。');
  } else {
    lines.push('| 组别 | N | 前测均值 | 后测均值 | 增益 | 迁移正确率 |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const entry of byAudience) {
      const item = entry.summary;
      lines.push(
        `| ${AUDIENCE_LABEL[entry.audience]} | ${item.n} | ${item.preMean.toFixed(2)} | ${item.postMean.toFixed(
          2
        )} | ${item.gainMean >= 0 ? '+' : ''}${item.gainMean.toFixed(2)} | ${pct(item.transferRate)} |`
      );
    }
  }
  lines.push('');

  lines.push('## 4. 迁移场景');
  lines.push('');
  lines.push(
    `迁移题共 ${DEFAULT_TRANSFER_TOTAL} 道，合计答对 ${summary.transferCorrect} / ${summary.transferPossible}。` +
      '若后测提升但迁移正确率偏低，说明记忆了原题而未形成可迁移的判断。'
  );
  lines.push('');

  lines.push('## 5. 限制');
  lines.push('');
  lines.push('- 小样本、非随机分组，结果不能外推为普遍学习效果。');
  lines.push('- 前后测使用同一题库，存在记忆效应；迁移题只能部分抵消。');
  lines.push('- 没有延迟后测，无法判断知识保持时间。');
  lines.push('- 缺少对照组的传统讲授或实操培训比较。');
  if (input.synthetic) {
    lines.push('- **本报告使用合成样本，仅验证统计口径与报告排版，不得对外宣称学习有效。**');
  }
  lines.push('');

  lines.push('## 6. 结论与下一步');
  lines.push('');
  if (summary.n === 0) {
    lines.push('先按协议招募 20–30 名参与者并采集数据。');
  } else if (summary.gainMean > 0 && summary.transferRate >= 0.75) {
    lines.push('当前样本显示前后测有提升，迁移正确率达标；建议扩大到 30 人并增加延迟后测。');
  } else if (summary.gainMean > 0) {
    lines.push('前后测有提升，但迁移正确率不足；建议加强迁移场景与复盘联动，再复测。');
  } else {
    lines.push('前后测未见提升；优先检查题目难度、演练引导与复盘是否被看到。');
  }
  lines.push('');

  lines.push('## 7. 执行协议');
  lines.push('');
  lines.push('1. 招募 20–30 人，至少包含 5 名消防/安全背景人员。');
  lines.push('2. 签署知情同意；只记录匿名编号，不写姓名与联系方式。');
  lines.push('3. 先做前测，再做一次完整演练，最后做后测与迁移题。');
  lines.push('4. 全程不口头提示答案；卡点只记录，不现场教学。');
  lines.push('5. 导出匿名 JSON，运行报告脚本生成汇总。');
  lines.push('6. 结果只用于教学迭代，不替代专业培训认证。');
  lines.push('');

  return lines.join('\n');
}
