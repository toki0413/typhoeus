/**
 * 202 实验的“门控与回燃”：门板温度、浇水冷却和开门瞬间的判定。
 * 只依赖火场状态，不读 DOM；冷却与开门由建筑主循环调用。
 */

import { clamp01, computeBackdraftRisk, isFuelRich, roomSummary, type RoomState } from '../sim/spatial/fields';

/** 门板开始需要提醒的风险；低于它仍可正常开门。 */
export const LAB_DOOR_WARN_RISK = 0.3;
/** 开门会形成回燃的风险门槛。 */
export const LAB_DOOR_DANGER_RISK = 0.4;
/** 门板达到这个温度才可能把进入的空气点着。 */
export const LAB_DOOR_DANGER_TEMP = 0.34;
/** 门板打湿到这个程度，开门不再回燃。 */
export const LAB_DOOR_SAFE_WET = 0.5;

export type LabDoorLevel = 'safe' | 'warm' | 'hot';

export interface LabDoorState {
  open: boolean;
  risk: number;
  temp: number;
  wet: number;
  fuelRich: boolean;
  level: LabDoorLevel;
}

/**
 * 闭门闷烧时，烟热积聚在门内侧，门板持续受热；浇水打湿会显著降温。
 * 每步覆盖课程自带门温，让“门温”成为玩家可读、可改变的现场条件。
 */
export function syncLabDoorHeat(room: RoomState): LabDoorState {
  const s = roomSummary(room);
  const door = room.openings.door;
  const target = clamp01(
    0.16 + s.smoke * 0.55 + s.heat * 0.5 + s.fire * 0.8 - door.wet * 0.6
  );
  door.temp = target;
  return labDoorState(room);
}

export function labDoorState(room: RoomState): LabDoorState {
  const door = room.openings.door;
  const risk = computeBackdraftRisk(room);
  const level: LabDoorLevel = door.open
    ? 'safe'
    : risk >= LAB_DOOR_DANGER_RISK && door.temp >= LAB_DOOR_DANGER_TEMP
      ? 'hot'
      : risk >= LAB_DOOR_WARN_RISK || door.temp >= LAB_DOOR_DANGER_TEMP
        ? 'warm'
        : 'safe';
  return {
    open: door.open,
    risk,
    temp: door.temp,
    wet: door.wet,
    fuelRich: isFuelRich(room),
    level,
  };
}

/** 开门的唯一判定点：门关着、门板够热、风险够高、且没有被水打湿。 */
export function labDoorBackdraft(state: LabDoorState): boolean {
  return !state.open && state.level === 'hot' && state.wet < LAB_DOOR_SAFE_WET;
}

export interface LabDoorFlash {
  /** 玩家热暴露增量 */
  heat: number;
  /** 空呼额外消耗 */
  air: number;
  /** 每名未救出居民的健康损失 */
  residentDamage: number;
  /** 恐慌增量 */
  panic: number;
}

/** 回燃冲击按开门时的风险缩放；让“更热的门”产生更重的后果。 */
export function labDoorFlash(state: LabDoorState): LabDoorFlash {
  const severity = clamp01((state.risk - LAB_DOOR_WARN_RISK) / 0.5);
  return {
    heat: 0.22 + severity * 0.28,
    air: 0.03 + severity * 0.03,
    residentDamage: 0.1 + severity * 0.14,
    panic: 0.25 + severity * 0.2,
  };
}

/** 门上实时提示；开门后不再显示。 */
export function labDoorText(state: LabDoorState): string {
  if (state.open) return '';
  // 已经打湿过的门板优先提示“可以开门”，避免冷却后仍显示“建议先打湿”。
  if (state.wet >= LAB_DOOR_SAFE_WET) return '202 门板：已打湿冷却 · 可以开门';
  if (state.level === 'hot') {
    return `202 门板：烫手 · 回燃风险 ${Math.round(state.risk * 100)}% · 按 2 换水枪，按住 F 冷却`;
  }
  if (state.level === 'warm') {
    return '202 门板：温热 · 建议先打湿再开门';
  }
  return '202 门板：温度正常 · 可以开门';
}

/** 复盘里的门控结论；把“开没开门、门烫不烫、有没有降温”讲清楚。 */
export function labDoorReview(input: {
  backdraft: boolean;
  tempAtOpen: number;
  wetAtOpen: number;
  cooledSeconds: number;
}): { title: string; body: string; tone: 'good' | 'warn' | 'danger' | 'info' } {
  if (input.backdraft) {
    return {
      title: '门控：门板高温时直接开门，发生回燃',
      body: '门后积聚的烟气遇到突然进入的空气，热浪沿门洞扑出。正确顺序是先用水枪打湿门板、降低点火面温度，再从门的侧后方低姿开门，不要正对门缝。',
      tone: 'danger',
    };
  }
  if (input.wetAtOpen >= LAB_DOOR_SAFE_WET || input.cooledSeconds >= 0.6) {
    return {
      title: '门控：先冷却门板，再开门',
      body: '打湿门板同时降低了表面温度和点火面，开门时没有形成回燃。冷却会消耗水带和时间，但换来可控的进入条件；这一步值得在开门前完成。',
      tone: 'good',
    };
  }
  return {
    title: '门控：门温未到回燃条件时开门',
    body: '本局开门时门板尚未达到回燃条件。真实火场要同时看门温、烟色和门缝气流；条件会随时间变化，犹豫越久越要先冷却再开。',
    tone: 'info',
  };
}
