/**
 * 手工任务内容：任务 × 户型 × 节拍 × 目标规则。
 *
 * 纯数据与纯判定函数，不读 DOM、不碰模拟状态，也不消费随机数。
 * 入口只负责把运行态整理成 MissionContext，再交给 missionObjectives 求值。
 */

export type MissionId = 'welcome-202' | 'kitchen-oil' | 'duplex-electric';

export type BeatKind = 'info' | 'ok' | 'danger';

export interface MissionBeat {
  at: number;
  speaker: string;
  text: string;
  kind?: BeatKind;
}

/** 任务判定所需的只读运行态；由入口在需要时组装。 */
export interface MissionContext {
  /** 当前模拟时间（秒） */
  t: number;
  /** 玩家当前所在房间 */
  currentRoom: string;
  /** 任务固定目标房间；不随区域推进切换 */
  targetRoom: string;
  /** 是否进入过任务目标房间；离开后仍保持完成 */
  visitedTarget: boolean;
  rescued: number;
  lost: number;
  total: number;
  zonesDone: number;
  zonesTotal: number;
  /** 是否已回到入口完成撤离 */
  evacuated: boolean;
  /** 使用错误灭火剂（如水打非 A 类火）的次数 */
  wrongAgent: number;
  /** 按动作 id 统计的成功工具使用次数，例如 fire-powder */
  toolUses: Record<string, number>;
  /** 玩家是否被烟热压倒 */
  downed: boolean;
}

export interface MissionObjective {
  id: string;
  title: string;
  /** 未完成时的提示 */
  hint: string;
  /** 完成时写入日志/面板的确认文案 */
  doneText: string;
  /** 纯判定：只读上下文 */
  check(ctx: MissionContext): boolean;
}

export interface MissionDefinition {
  id: MissionId;
  label: string;
  subtitle: string;
  /** 使用哪个户型；classic / narrow / duplex */
  layoutId: string;
  /** 开局简报里的一句话任务说明 */
  brief: string;
  /** 压力/威胁线的默认提示 */
  pressureHint: string;
  beats: MissionBeat[];
  objectives: MissionObjective[];
}

/** 用过的工具动作 id：与 sim/interaction/multiSolution 的 verb id 对齐。 */
const used = (ctx: MissionContext, verbId: string): number => ctx.toolUses[verbId] ?? 0;

const reach = (title: string, hint: string): MissionObjective => ({
  id: 'reach',
  title,
  hint,
  doneText: '已进入目标房间',
  check: (ctx) => ctx.visitedTarget,
});

const rescue = (): MissionObjective => ({
  id: 'rescue',
  title: '救出至少 1 人',
  hint: '靠近居民后选择牵出或背出',
  doneText: '已救出第一名居民',
  check: (ctx) => ctx.rescued >= 1,
});

const evacuate = (): MissionObjective => ({
  id: 'evacuate',
  title: '返回入口撤离',
  hint: '处理完所有区域后回到入口',
  doneText: '已返回入口，撤离完成',
  check: (ctx) => ctx.evacuated,
});

/** 用合适的灭火剂压制目标火；水和干粉的 verb id 来自 multiSolution。 */
const suppress = (): MissionObjective => ({
  id: 'suppress',
  title: '用干粉压制目标火',
  hint: '在目标房间对准火源使用干粉，不要用水枪',
  doneText: '已用干粉压制目标火',
  check: (ctx) => used(ctx, 'fire-powder') > 0,
});

export const MISSIONS: MissionDefinition[] = [
  {
    id: 'welcome-202',
    label: '202 有人',
    subtitle: '经典两层 · 先判断再破门',
    layoutId: 'classic',
    brief: '202 客厅有人被困，烟从门缝往外压。先判断烟气与门温；正门受阻时可破拆侧墙或寻找消防梯。',
    pressureHint: '烟热会随开门与风向上涨，留意门缝和呼吸。',
    beats: [
      {
        at: 0,
        speaker: '林队',
        text: '任务是把人带出来，不是把火灭干净。',
      },
      {
        at: 12,
        speaker: '邻居',
        text: '里面还有拍门声，快一点。',
        kind: 'danger',
      },
      {
        at: 28,
        speaker: '林队',
        text: '烟热再涨就先退，换路线再进。',
        kind: 'danger',
      },
    ],
    objectives: [
      reach('进入 202 客厅', '沿楼梯上到二层，进入目标房间'),
      rescue(),
      evacuate(),
    ],
  },
  {
    id: 'kitchen-oil',
    label: '厨房油锅火',
    subtitle: '窄楼梯 · 油锅火先盖盖',
    layoutId: 'narrow',
    brief: '202 厨房油锅起火，烟顺着窄楼梯上窜。水不能直接泼，先用干粉压制。',
    pressureHint: '油锅火遇水会爆燃，优先干粉或断氧。',
    beats: [
      {
        at: 0,
        speaker: '林队',
        text: '先确认是油锅火，别拿水枪直接上。',
        kind: 'danger',
      },
      {
        at: 10,
        speaker: '楼长',
        text: '厨房里还有人，烟已经到楼梯口了。',
      },
      {
        at: 26,
        speaker: '林队',
        text: '压住火再救人，别让火追着烟走。',
      },
    ],
    objectives: [
      reach('进入 202 厨房', '穿过窄楼梯进入起火房间'),
      suppress(),
      rescue(),
      evacuate(),
    ],
  },
  {
    id: 'duplex-electric',
    label: '跃层配电火',
    subtitle: '跃层 · 电器火先断电',
    layoutId: 'duplex',
    brief: '202-F2 配电间起火，跃层楼梯是唯一通道。带电火不能用水，先用干粉控制。',
    pressureHint: '电器火先断电；无法断电时保持距离。',
    beats: [
      {
        at: 0,
        speaker: '林队',
        text: '配电间着火，先按电器火处理，别用水。',
        kind: 'danger',
      },
      {
        at: 14,
        speaker: '邻居',
        text: '楼上还有人，楼梯烟很大。',
      },
      {
        at: 30,
        speaker: '林队',
        text: '火压不住就撤，别在跃层里被烟包住。',
        kind: 'danger',
      },
    ],
    objectives: [
      reach('进入 202-F2 配电间', '沿跃层楼梯到达起火层'),
      suppress(),
      rescue(),
      evacuate(),
    ],
  },
];

export function missionById(id: string): MissionDefinition | undefined {
  return MISSIONS.find((mission) => mission.id === id);
}
