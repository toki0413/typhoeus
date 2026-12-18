/**
 * 202 实验的过程分：只按本局动作计分，奖励可解释的安全动作，
 * 不按速度或救人数排名，也不构成任何能力认证。
 */

import type { RescueLabEvidence } from './rescueLab';
import { labSectorCoverage } from './rescueLabSectors';

export interface LabScorePart {
  id: 'door' | 'smoke' | 'search' | 'radio' | 'crew';
  label: string;
  points: number;
  max: number;
  detail: string;
}

export interface LabProcessScore {
  total: number;
  max: number;
  parts: LabScorePart[];
}

function doorPart(evidence: RescueLabEvidence): LabScorePart {
  const max = 25;
  if (!evidence.doorOpened) {
    return { id: 'door', label: '门控', points: 0, max, detail: '本局没有开门' };
  }
  const temp = evidence.doorTempAtOpen ?? 0;
  const cooled = (evidence.doorWetAtOpen ?? 0) >= 0.5 || (evidence.doorCooledSeconds ?? 0) >= 0.6;
  if (cooled) {
    return { id: 'door', label: '门控', points: max, max, detail: '开门前冷却门板' };
  }
  if (temp < 0.3) {
    return { id: 'door', label: '门控', points: 18, max, detail: '门温不高时直接开门' };
  }
  return { id: 'door', label: '门控', points: 6, max, detail: '门板仍热就开门' };
}

function smokePart(evidence: RescueLabEvidence): LabScorePart {
  const max = 25;
  const peak = evidence.corridorSmokePeak ?? 0;
  const closed = (evidence.doorClosedCount ?? 0) > 0;
  if (!evidence.doorOpened) {
    return { id: 'smoke', label: '控烟', points: 0, max, detail: '本局没有形成烟流' };
  }
  if (closed) {
    return { id: 'smoke', label: '控烟', points: max, max, detail: `关门 ${evidence.doorClosedCount} 次` };
  }
  if (peak >= 0.42) {
    return { id: 'smoke', label: '控烟', points: 6, max, detail: `走廊峰值 ${Math.round(peak * 100)}% 未关门` };
  }
  return { id: 'smoke', label: '控烟', points: 15, max, detail: '开门时间短，烟量没有明显累积' };
}

function searchPart(evidence: RescueLabEvidence): LabScorePart {
  const max = 20;
  if (!evidence.searchedSectors) {
    return { id: 'search', label: '搜索', points: 0, max, detail: '没有扇区覆盖记录' };
  }
  const coverage = labSectorCoverage(evidence.searchedSectors);
  const points = Math.round(coverage.ratio * max);
  return {
    id: 'search',
    label: '搜索',
    points,
    max,
    detail: `确认 ${coverage.covered.length}/${coverage.total} 个扇区`,
  };
}

function radioPart(evidence: RescueLabEvidence): LabScorePart {
  const max = 15;
  const heard = evidence.radioHeard ?? 0;
  if (heard <= 0) {
    return { id: 'radio', label: '无线电', points: 0, max, detail: '没有收到报告' };
  }
  const acted =
    (evidence.doorClosedCount ?? 0) > 0 || (evidence.corridorSmokePeak ?? 0) < 0.42;
  return acted
    ? { id: 'radio', label: '无线电', points: max, max, detail: `收到 ${heard} 条并做出动作` }
    : { id: 'radio', label: '无线电', points: 6, max, detail: `收到 ${heard} 条但未行动` };
}

function crewPart(evidence: RescueLabEvidence): LabScorePart {
  const max = 15;
  const orders = (evidence.crewCloseOrders ?? 0) + (evidence.crewSearches ?? 0);
  if ((evidence.crewHandoffs ?? 0) > 0) {
    return {
      id: 'crew',
      label: '班组',
      points: max,
      max,
      detail: `接手 ${evidence.crewHandoffs} 人`,
    };
  }
  if (orders > 0) {
    return { id: 'crew', label: '班组', points: 10, max, detail: `完成 ${orders} 条指令` };
  }
  if (evidence.crewHoldUsed) {
    return { id: 'crew', label: '班组', points: 6, max, detail: '安排了守门' };
  }
  return { id: 'crew', label: '班组', points: 0, max, detail: '没有使用班组' };
}

export function labProcessScore(evidence: RescueLabEvidence): LabProcessScore {
  const parts = [
    doorPart(evidence),
    smokePart(evidence),
    searchPart(evidence),
    radioPart(evidence),
    crewPart(evidence),
  ];
  return {
    total: parts.reduce((sum, part) => sum + part.points, 0),
    max: parts.reduce((sum, part) => sum + part.max, 0),
    parts,
  };
}

/** 复盘里的一行过程分说明：分数构成必须可见，避免变成黑箱排名。 */
export function labScoreReview(score: LabProcessScore): {
  title: string;
  body: string;
  tone: 'info';
} {
  return {
    title: `过程分：${score.total}/${score.max}`,
    body: `分数只按本局动作计算：${score.parts
      .map((part) => `${part.label} ${part.points}/${part.max}（${part.detail}）`)
      .join('；')}。它不是安全认证，也不奖励冒险赶时间；换个局面还能做出同样的判断，才说明掌握。`,
    tone: 'info',
  };
}
