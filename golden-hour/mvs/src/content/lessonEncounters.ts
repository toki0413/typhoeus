/**
 * 教学遭遇的纯决策规则：只根据当前房间、门温与空呼给出选项，
 * 不直接修改 Three 场景；实际暴露、路线和姿态由入口应用。
 */

import type { LessonRole } from '../app/lessonProgress';

export type EncounterId =
  | 'resident-stair-smoke'
  | 'firefighter-hot-door'
  | 'firefighter-air-return';

export interface EncounterContext {
  role: LessonRole;
  currentRoom: string;
  destinationId?: string | null;
  doorTemp?: number;
  air?: number;
  rescued?: number;
  taskCompleted?: boolean;
}

export interface EncounterChoice {
  id: string;
  label: string;
  hint: string;
  /** 0..1 的额外暴露；由入口叠加一次，避免对话框重复弹出。 */
  exposure?: number;
  /** 对目标房间门温/回燃风险的修正。 */
  doorTemp?: number;
  backdraftRisk?: number;
  /** 通行耗时（模拟秒）。 */
  travel?: number;
  stance?: 'low' | 'upright';
  /** 选择后允许继续当前门/楼梯路线。 */
  proceed?: boolean;
  /** 居民放弃穿烟，退回 201 待援。 */
  shelter?: boolean;
  /** 消防完成返程报告。 */
  returnRoute?: boolean;
  hazard?: boolean;
}

export interface LessonEncounter {
  id: EncounterId;
  title: string;
  speaker: string;
  body: string;
  choices: EncounterChoice[];
}

const STAIR_SMOKE: LessonEncounter = {
  id: 'resident-stair-smoke',
  title: '楼梯口有烟，怎么走？',
  speaker: '现场提示',
  body: '201 门外的走廊与楼梯口有烟，出口还在一层。烟层靠近上方，你需要立刻决定是否继续穿越。',
  choices: [
    {
      id: 'low-stance',
      label: '压低身体，快速通过',
      hint: '贴近较低空气层，缩短在烟中的停留。',
      exposure: 0.035,
      stance: 'low',
      proceed: true,
    },
    {
      id: 'run-through',
      label: '直立快速冲过去',
      hint: '速度快，但头胸仍处在烟气较浓的位置。',
      exposure: 0.14,
      stance: 'upright',
      proceed: true,
      hazard: true,
    },
    {
      id: 'back-to-room',
      label: '烟太大，退回 201 关门待援',
      hint: '放弃穿越，回到相对安全的房间封门求救。',
      proceed: false,
      shelter: true,
    },
  ],
};

const HOT_DOOR: LessonEncounter = {
  id: 'firefighter-hot-door',
  title: '202 房门发热，先做什么？',
  speaker: '指挥员',
  body: '门温偏高，门缝有烟气吸入。直接猛开门可能让空气突然进入，增加回燃风险。',
  choices: [
    {
      id: 'cool-control',
      label: '测温、冷却门板，侧身控制开门',
      hint: '完成三个关键步骤后再进入。',
      doorTemp: -0.35,
      backdraftRisk: -0.4,
      travel: 3,
      proceed: true,
    },
    {
      id: 'open-now',
      label: '不测温，立即开门进入',
      hint: '省时间，但无法判断门后风险。',
      doorTemp: 0.12,
      backdraftRisk: 0.35,
      exposure: 0.08,
      travel: 1,
      proceed: true,
      hazard: true,
    },
    {
      id: 'withdraw',
      label: '先撤回走廊，重新评估',
      hint: '暂不进入，保留重新选择的机会。',
      proceed: false,
    },
  ],
};

const AIR_RETURN: LessonEncounter = {
  id: 'firefighter-air-return',
  title: '空呼接近警戒量，是否返程？',
  speaker: '指挥员',
  body: '已有被困者完成交接。空呼余量必须覆盖原路返回，不能把最后一点空气用在继续搜索上。',
  choices: [
    {
      id: 'report-return',
      label: '报告“搜救完成，开始返程”',
      hint: '沿来路撤回一层安全出口。',
      returnRoute: true,
      proceed: true,
    },
    {
      id: 'continue-search',
      label: '还能坚持，继续搜索',
      hint: '继续深入会挤占返程余量。',
      exposure: 0.04,
      proceed: false,
      hazard: true,
    },
  ],
};

/** 返回当前需要玩家决策的遭遇；同一节点由入口做一次性/已处理去重。 */
export function encounterFor(ctx: EncounterContext): LessonEncounter | null {
  if (ctx.role === 'resident') {
    if (
      ctx.currentRoom === 'corridor-F1' ||
      ctx.currentRoom === 'stair-F1' ||
      ctx.destinationId === 'corridor-F1' ||
      ctx.destinationId === 'stair-F1' ||
      ctx.destinationId === 'stair-F0'
    ) {
      return STAIR_SMOKE;
    }
    return null;
  }

  if (
    ctx.destinationId === 'room-202-F1' &&
    (ctx.doorTemp ?? 0) >= 0.3 &&
    !ctx.taskCompleted
  ) {
    return HOT_DOOR;
  }

  if (
    ctx.currentRoom === 'room-202-F1' &&
    !ctx.taskCompleted &&
    ((ctx.air ?? 1) <= 0.28 || (ctx.rescued ?? 0) > 0)
  ) {
    return AIR_RETURN;
  }

  return null;
}

export function encounterChoice(
  encounter: LessonEncounter,
  choiceId: string
): EncounterChoice | null {
  return encounter.choices.find((choice) => choice.id === choiceId) ?? null;
}
