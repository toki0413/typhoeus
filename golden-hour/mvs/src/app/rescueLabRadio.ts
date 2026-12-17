/**
 * 202 实验的无线电：只把现场真实状态翻译成班组报告，不弹题、不替玩家做选择。
 * 同一条件有冷却，回溯后按检查点恢复，避免旧时间线的消息再次轰炸。
 */

import type { LabDoorState } from './rescueLabDoor';

export type LabRadioTone = 'info' | 'warn' | 'danger';

export interface LabRadioResident {
  id: string;
  name: string;
  health: number;
  dead: boolean;
  rescued: boolean;
  hidden: boolean;
}

export interface LabRadioSnapshot {
  room: string;
  door: LabDoorState;
  corridorSmoke: number;
  air: number;
  backdraft: boolean;
  doorOpenSeconds: number;
  residents: LabRadioResident[];
  /** 班组是否被走廊烟量挡住。 */
  crewBlocked?: boolean;
}

export interface LabRadioState {
  /** 每条消息上次播出的模拟时刻。 */
  seenAt: Record<string, number>;
  /** 上一次任意消息的播出时刻，防止连续刷屏。 */
  lastAt: number;
}

export interface LabRadioMessage {
  id: string;
  text: string;
  tone: LabRadioTone;
}

interface RadioRule {
  id: string;
  priority: number;
  cooldown: number;
  when: (snapshot: LabRadioSnapshot) => boolean;
  text: (snapshot: LabRadioSnapshot) => string;
  tone: LabRadioTone;
}

/** 全体消息之间至少间隔这么久，保证无线电是“报告”而不是弹幕。 */
export const LAB_RADIO_GAP = 6;

function criticalResident(snapshot: LabRadioSnapshot): LabRadioResident | null {
  return (
    snapshot.residents.find(
      (resident) =>
        !resident.dead &&
        !resident.rescued &&
        resident.health > 0 &&
        resident.health <= 0.35
    ) ?? null
  );
}

function visibleName(resident: LabRadioResident): string {
  return resident.hidden ? '一名未确认位置的居民' : resident.name;
}

const RULES: readonly RadioRule[] = [
  {
    id: 'backdraft',
    priority: 100,
    cooldown: 999,
    tone: 'danger',
    when: (s) => s.backdraft,
    text: () => '刚才发生回燃。先确认结构和退路，再决定是否继续进入。',
  },
  {
    id: 'door-hot',
    priority: 92,
    cooldown: 18,
    tone: 'danger',
    when: (s) => !s.door.open && s.door.level === 'hot',
    text: (s) =>
      `202 门板烫手，回燃风险 ${Math.round(s.door.risk * 100)}%。先用水枪冷却，再侧身开门。`,
  },
  {
    id: 'smoke-high',
    priority: 88,
    cooldown: 18,
    tone: 'danger',
    when: (s) => s.corridorSmoke >= 0.45,
    text: (s) =>
      `走廊烟量 ${Math.round(s.corridorSmoke * 100)}%，撤离路线受影响。在 202 门边按 Q 关门控烟。`,
  },
  {
    id: 'resident-critical',
    priority: 82,
    cooldown: 20,
    tone: 'warn',
    when: (s) => Boolean(criticalResident(s)),
    text: (s) => {
      const resident = criticalResident(s);
      return resident
        ? `${visibleName(resident)}伤势危重，优先交接或调整救援顺序。`
        : '';
    },
  },
  {
    id: 'crew-blocked',
    priority: 78,
    cooldown: 16,
    tone: 'warn',
    when: (s) => Boolean(s.crewBlocked),
    text: () => '班组在楼梯口被烟挡住，先把 202 门关上控烟，他们才能过来接手。',
  },
  {
    id: 'air-low',
    priority: 80,
    cooldown: 30,
    tone: 'warn',
    when: (s) => s.air < 0.3,
    text: (s) => `空气剩余 ${Math.round(s.air * 100)}%，该计算返程和撤离时机了。`,
  },
  {
    id: 'smoke-rising',
    priority: 70,
    cooldown: 24,
    tone: 'warn',
    when: (s) => s.door.open && s.corridorSmoke >= 0.3,
    text: (s) =>
      `开门后走廊烟量 ${Math.round(s.corridorSmoke * 100)}% 且在累积；搜索或等待时可以关门控烟。`,
  },
  {
    id: 'door-open-long',
    priority: 60,
    cooldown: 40,
    tone: 'info',
    when: (s) => s.door.open && s.doorOpenSeconds >= 25,
    text: (s) => `202 门已开 ${Math.round(s.doorOpenSeconds)} 秒，烟正在进入公共通道。`,
  },
  {
    id: 'door-cooled',
    priority: 55,
    cooldown: 30,
    tone: 'info',
    when: (s) => !s.door.open && s.door.wet >= 0.5,
    text: () => '门板已打湿冷却，可以准备开门；进入后记得控制开门时间。',
  },
];

export function createLabRadioState(): LabRadioState {
  return { seenAt: {}, lastAt: -LAB_RADIO_GAP };
}

/** 选一条当前最该说的消息；没有满足条件时保持安静。 */
export function stepLabRadio(
  state: LabRadioState,
  snapshot: LabRadioSnapshot,
  now: number
): { state: LabRadioState; message: LabRadioMessage | null } {
  if (now - state.lastAt < LAB_RADIO_GAP) return { state, message: null };
  const eligible = RULES.filter((rule) => {
    if (!rule.when(snapshot)) return false;
    const last = state.seenAt[rule.id];
    return last === undefined || now - last >= rule.cooldown;
  }).sort((a, b) => b.priority - a.priority);
  const rule = eligible[0];
  if (!rule) return { state, message: null };
  return {
    state: {
      seenAt: { ...state.seenAt, [rule.id]: now },
      lastAt: now,
    },
    message: { id: rule.id, text: rule.text(snapshot), tone: rule.tone },
  };
}

/** 结局里只解释“无线电有没有帮你做出决定”，不重复播报。 */
export function labRadioReview(input: {
  heard: number;
  actedOnSmoke: boolean;
  backdraft: boolean;
}): { title: string; body: string; tone: 'good' | 'warn' | 'danger' | 'info' } {
  if (input.backdraft) {
    return {
      title: '无线电：回燃报告已记录',
      body: '班组在回燃后提示先确认结构和退路。无线电不能替你看门温，但能在你专注于搜索时把走廊和队友看到的变化报回来。',
      tone: 'danger',
    };
  }
  if (input.actedOnSmoke) {
    return {
      title: `无线电：收到 ${input.heard} 条现场报告并处理了烟流`,
      body: '你根据走廊烟量报告调整了开门时间或关门控烟。有效通信的价值在于把“看不见的那一侧”变成可决策的信息。',
      tone: 'good',
    };
  }
  if (input.heard > 0) {
    return {
      title: `无线电：收到 ${input.heard} 条现场报告`,
      body: '班组报告了门温、烟量和居民状态。报告只有被用来改变动作才有意义；下次试着把其中一条直接转成开门、关门或交接的决定。',
      tone: 'info',
    };
  }
  return {
    title: '无线电：本局没有形成有效通信',
    body: '没有报告意味着你只能靠自己在门口看到的局部信息判断。真实火场里，外部观察和队友报告往往能提前暴露门温、烟流和结构风险。',
    tone: 'warn',
  };
}
