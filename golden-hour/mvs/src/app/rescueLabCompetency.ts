/**
 * 202 实验的能力画像：把本局证据翻译成“练到了什么、哪里还冒险”，
 * 只根据已经发生的事实给状态，不额外打分，也不替代现实培训。
 */

import type { RescueLabEvidence } from './rescueLab';
import { labSectorCoverage } from './rescueLabSectors';

export type LabSkillStatus = 'mastered' | 'risky' | 'pending';

export type LabSkillId =
  | 'door-control'
  | 'smoke-management'
  | 'search-coverage'
  | 'radio-report'
  | 'crew-coordination';

export interface LabSkill {
  id: LabSkillId;
  title: string;
  status: LabSkillStatus;
  /** 一句话证据，说明这个状态是怎么来的。 */
  detail: string;
}

export interface LabMisconception {
  id: string;
  title: string;
  body: string;
  tone: 'warn' | 'danger';
}

function percent(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 100);
}

function seconds(value: number): number {
  return Math.max(0, Math.round(value));
}

function doorCooled(evidence: RescueLabEvidence): boolean {
  return (evidence.doorWetAtOpen ?? 0) >= 0.5 || (evidence.doorCooledSeconds ?? 0) >= 0.6;
}

/** 五项能力：门控、烟流、搜索、无线电、协作。 */
export function labSkills(evidence: RescueLabEvidence): LabSkill[] {
  const temp = evidence.doorTempAtOpen ?? 0;
  const wet = evidence.doorWetAtOpen ?? 0;
  const peak = evidence.corridorSmokePeak ?? 0;
  const openSeconds = evidence.doorOpenSeconds ?? 0;
  // 班组关门也计入 doorClosedCount；crewHoldClosedCount 只用于复盘里的守门条目。
  const closedCount = evidence.doorClosedCount ?? 0;
  const searched = evidence.searchedSectors;
  const coverage = searched ? labSectorCoverage(searched) : null;

  const door: LabSkill = !evidence.doorOpened
    ? {
        id: 'door-control',
        title: '门控与开门判断',
        status: 'pending',
        detail: '本局没有打开 202 门，未形成开门判断。',
      }
    : doorCooled(evidence)
      ? {
          id: 'door-control',
          title: '门控与开门判断',
          status: 'mastered',
          detail: `开门前已冷却门板：门温 ${percent(temp)}%，门板湿度 ${percent(wet)}%。`,
        }
      : temp >= 0.3
        ? {
            id: 'door-control',
            title: '门控与开门判断',
            status: 'risky',
            detail: `门板仍热（${percent(temp)}%）就开门，回燃风险没有被处理。`,
          }
        : {
            id: 'door-control',
            title: '门控与开门判断',
            status: 'pending',
            detail: `门温不高（${percent(temp)}%），直接开门风险有限；仍建议先摸门温再决定。`,
          };

  const smoke: LabSkill = !evidence.doorOpened
    ? {
        id: 'smoke-management',
        title: '烟流与控烟',
        status: 'pending',
        detail: '本局没有开门，走廊烟流没有变化。',
      }
    : closedCount > 0
      ? {
          id: 'smoke-management',
          title: '烟流与控烟',
          status: 'mastered',
          detail: `关门 ${closedCount} 次，走廊烟量峰值 ${percent(peak)}%。`,
        }
      : peak >= 0.42
        ? {
            id: 'smoke-management',
            title: '烟流与控烟',
            status: 'risky',
            detail: `全程没有关门，走廊峰值 ${percent(peak)}%，门累计开了 ${seconds(openSeconds)} 秒。`,
          }
        : {
            id: 'smoke-management',
            title: '烟流与控烟',
            status: 'pending',
            detail: `走廊峰值 ${percent(peak)}%，本局烟量没有累积到需要关门的程度。`,
          };

  const search: LabSkill = !coverage
    ? {
        id: 'search-coverage',
        title: '搜索覆盖',
        status: 'pending',
        detail: '本局没有记录扇区覆盖。',
      }
    : coverage.missed.length === 0
      ? {
          id: 'search-coverage',
          title: '搜索覆盖',
          status: 'mastered',
          detail: `${coverage.total} 个扇区全部确认。`,
        }
      : {
          id: 'search-coverage',
          title: '搜索覆盖',
          status: 'risky',
          detail: `还有 ${coverage.missed.length} 个扇区未确认（${coverage.missed
            .map((sector) => sector.blind)
            .join('、')}）。`,
        };

  const heard = evidence.radioHeard ?? 0;
  const acted = closedCount > 0 || peak < 0.42;
  const radio: LabSkill =
    heard <= 0
      ? {
          id: 'radio-report',
          title: '无线电响应',
          status: 'pending',
          detail: '本局没有收到无线电报告。',
        }
      : acted
        ? {
            id: 'radio-report',
            title: '无线电响应',
            status: 'mastered',
            detail: `收到 ${heard} 条报告，烟量上升时做了处理。`,
          }
        : {
            id: 'radio-report',
            title: '无线电响应',
            status: 'risky',
            detail: `收到 ${heard} 条报告，但走廊烟量到 ${percent(peak)}% 仍未关门。`,
          };

  const handoffs = evidence.crewHandoffs ?? 0;
  const orders = (evidence.crewCloseOrders ?? 0) + (evidence.crewSearches ?? 0);
  const crew: LabSkill =
    handoffs > 0
      ? {
          id: 'crew-coordination',
          title: '班组协作',
          status: 'mastered',
          detail: `班组接手 ${handoffs} 人。`,
        }
      : orders > 0
        ? {
            id: 'crew-coordination',
            title: '班组协作',
            status: 'pending',
            detail: `已下达并完成 ${orders} 条班组指令，尚未完成接应。`,
          }
        : evidence.crewHoldUsed
          ? {
              id: 'crew-coordination',
              title: '班组协作',
              status: 'pending',
              detail: '已安排守门，但本局没有完成接应。',
            }
          : {
              id: 'crew-coordination',
              title: '班组协作',
              status: 'pending',
              detail: '本局没有使用班组。',
            };

  return [door, smoke, search, radio, crew];
}

/**
 * 误区点名：只在证据足以支撑时出现，避免把“没做过”说成“做错了”。
 * 文案沿用学习矩阵的“误区—现实后果”口径。
 */
export function labMisconceptions(evidence: RescueLabEvidence): LabMisconception[] {
  const items: LabMisconception[] = [];
  const temp = evidence.doorTempAtOpen ?? 0;
  const wet = evidence.doorWetAtOpen ?? 0;
  const peak = evidence.corridorSmokePeak ?? 0;
  const openSeconds = evidence.doorOpenSeconds ?? 0;
  const closedCount = evidence.doorClosedCount ?? 0;

  if (evidence.doorOpened && temp >= 0.3 && wet < 0.5 && (evidence.doorCooledSeconds ?? 0) < 0.6) {
    items.push({
      id: 'hot-open',
      title: `误区：门板还热就开门（门温 ${percent(temp)}%）`,
      body: evidence.backdraft
        ? '这次回燃已经发生。热烟与新鲜空气在门口混合就可能点燃，不需要明火；冷却和侧身开门是为了给判断留时间，而不是走流程。'
        : '这次没有回燃，但风险已经出现。热烟与新鲜空气在门口混合就可能点燃，不需要明火；先摸门温、打湿门板，再侧身开门。',
      tone: 'warn',
    });
  }

  if (evidence.doorOpened && openSeconds >= 45) {
    items.push({
      id: 'door-left-open',
      title: `误区：让门长时间敞着（累计 ${seconds(openSeconds)} 秒）`,
      body: '开门时间越长，烟进入走廊越多。搜索、等待和门口交接时都可以先关门；关门不是放弃搜索，而是把烟流切断，让下一次开门仍然可控。',
      tone: 'warn',
    });
  }

  const coverage = evidence.searchedSectors ? labSectorCoverage(evidence.searchedSectors) : null;
  if (coverage && coverage.missed.length > 0) {
    items.push({
      id: 'surface-search',
      title: `误区：把“看过”当成“搜过”（漏查 ${coverage.missed.length} 个扇区）`,
      body: `还有${coverage.missed.map((sector) => sector.blind).join('、')}没有确认。第一眼看不到人，不等于屋内无人；未查区域要明确标出来，交给后续队员。`,
      tone: 'warn',
    });
  }

  if ((evidence.radioHeard ?? 0) > 0 && peak >= 0.42 && closedCount === 0) {
    items.push({
      id: 'ignored-radio',
      title: `误区：听到烟量报告却没行动（走廊 ${percent(peak)}%）`,
      body: '无线电报告了走廊烟量，但门一直没有关。报告不是背景音，它对应一个可以执行的动作：到门边关门控烟，或者让守门的班组替你关。',
      tone: 'danger',
    });
  }

  return items;
}
