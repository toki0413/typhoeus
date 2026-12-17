/**
 * 202 实验的门控烟流：开门时烟从 202 进入走廊，关门后切断并缓慢排走。
 * 只处理实验相关的门连接，不扩散到其它住户，避免污染课程与多区域玩法。
 */

import { clamp01, roomSummary, type RoomState } from '../sim/spatial/fields';
import type { BuildingGraph } from '../sim/spatial/rooms';

export const LAB_ROOM = 'room-202-F1';
export const LAB_CORRIDOR = 'corridor-F1';

/** 开门时走廊能从 202 拿到多少烟；关门只剩门缝渗漏。 */
export const LAB_SMOKE_LINK_RATE = 0.3;
export const LAB_SMOKE_SEEP_RATE = 0.012;
/** 走廊自身向楼梯间泄漏的速度；关门后烟量才会缓慢下降。 */
export const LAB_CORRIDOR_VENT = 0.02;
/** 走廊烟量上限：保证撤离路线始终可走，不用烟量直接判死。 */
export const LAB_CORRIDOR_SMOKE_CAP = 0.55;

export type LabSmokeLevel = 'safe' | 'warn' | 'danger';

function shiftSmoke(room: RoomState, delta: number): void {
  for (const cell of room.cells) cell.smoke = clamp01(cell.smoke + delta);
}

function labLink(graph: BuildingGraph) {
  return graph.links.find(
    (link) =>
      link.kind === 'door' &&
      ((link.a === LAB_ROOM && link.b === LAB_CORRIDOR) ||
        (link.b === LAB_ROOM && link.a === LAB_CORRIDOR))
  );
}

function doorOpen(roomA: RoomState, roomB: RoomState): boolean {
  const a = roomA.openings.door;
  const b = roomB.openings.door;
  return a.open || a.broken || b.open || b.broken;
}

/** 推进一次实验烟流；门开则高烟侧向低烟侧搬运，门关只留渗漏。 */
export function stepLabSmoke(graph: BuildingGraph, dt: number): void {
  if (!Number.isFinite(dt) || dt <= 0) return;
  const link = labLink(graph);
  if (!link || link.blocked || link.sealed) return;
  const a = graph.rooms[link.a]?.room;
  const b = graph.rooms[link.b]?.room;
  if (!a || !b) return;

  const room202 = link.a === LAB_ROOM ? a : b;
  const corridor = link.a === LAB_CORRIDOR ? a : b;
  const open = doorOpen(room202, corridor);
  const rate = open ? LAB_SMOKE_LINK_RATE : LAB_SMOKE_SEEP_RATE;
  const smoke202 = roomSummary(room202).smoke;
  const smokeCorridor = roomSummary(corridor).smoke;
  const diff = smoke202 - smokeCorridor;

  if (Math.abs(diff) > 0.01) {
    const high = diff > 0 ? room202 : corridor;
    const low = diff > 0 ? corridor : room202;
    const lowIsCorridor = low === corridor;
    const lowSmoke = lowIsCorridor ? smokeCorridor : smoke202;
    // 走廊达到上限后不再继续加烟，但仍允许向 202 回流。
    if (!(lowIsCorridor && lowSmoke >= LAB_CORRIDOR_SMOKE_CAP)) {
      const amount = Math.abs(diff) * Math.min(0.5, rate * dt);
      if (amount > 0) {
        shiftSmoke(low, amount);
        shiftSmoke(high, -amount * 0.5);
      }
    }
  }

  // 门关后走廊向楼梯间泄漏；这一步让“关门控烟”真的能把烟降下来。
  const corridorSmoke = roomSummary(corridor).smoke;
  if (corridorSmoke > 0.01) {
    shiftSmoke(corridor, -corridorSmoke * Math.min(0.5, LAB_CORRIDOR_VENT * dt));
  }
}

export function labCorridorSmoke(graph: BuildingGraph): { smoke: number; visibility: number } {
  const room = graph.rooms[LAB_CORRIDOR]?.room;
  if (!room) return { smoke: 0, visibility: 1 };
  const summary = roomSummary(room);
  return { smoke: summary.smoke, visibility: summary.visibility };
}

export function labSmokeLevel(smoke: number): LabSmokeLevel {
  if (smoke >= 0.45) return 'danger';
  if (smoke >= 0.3) return 'warn';
  return 'safe';
}

/** 走廊能见度差时的移动折减；最低保留 75%，不让烟量直接判死。 */
export function labMovementFactor(smoke: number): number {
  const t = clamp01((smoke - 0.2) / 0.35);
  return 1 - t * 0.25;
}

/** 面板里的走廊烟量行；开门时同时提示关门控烟的按键。 */
export function labFlowText(smoke: number, doorOpenNow: boolean): string {
  const percent = Math.round(clamp01(smoke) * 100);
  const tail = doorOpenNow ? ' · Q 关门控烟' : '';
  if (smoke >= 0.45) return `走廊烟量 ${percent}% · 撤离路线受影响，移动明显变慢${tail}`;
  if (smoke >= 0.3) return `走廊烟量 ${percent}% · 能见度下降，移动变慢${tail}`;
  return `走廊烟量 ${percent}% · 能见度尚可${tail}`;
}

/** 复盘里的控烟结论：开门多久、烟进了多少、有没有关门切断。 */
export function labFlowReview(input: {
  peak: number;
  openSeconds: number;
  closedCount: number;
}): { title: string; body: string; tone: 'good' | 'warn' | 'danger' | 'info' } {
  const peakPercent = Math.round(clamp01(input.peak) * 100);
  const openSeconds = Math.max(0, Math.round(input.openSeconds));
  if (input.closedCount > 0) {
    return {
      title: `控烟：开门 ${openSeconds} 秒后关门，走廊峰值 ${peakPercent}%`,
      body: '你关门切断了 202 向走廊的烟流，撤离路线没有被持续加烟。代价是门内重新缺氧闷烧，再开门前要重新看门温和回燃风险；关门不是终点，而是下一次开门的准备。',
      tone: 'good',
    };
  }
  if (input.peak >= 0.42) {
    return {
      title: `控烟：走廊烟量峰值 ${peakPercent}%，全程未关门`,
      body: '门一直开着，烟持续进入走廊，能见度和撤离余量都在下降。关门控烟不需要一直关，只要在搜索、等待或交接时切断烟流，就能保住公共通道。',
      tone: 'warn',
    };
  }
  return {
    title: `控烟：走廊烟量峰值 ${peakPercent}%`,
    body: '本局开门时间不长，走廊烟量没有明显累积。真实火场里，门是最直接的控烟工具；开门时间越长，烟越容易进入楼梯和公共通道。',
    tone: 'info',
  };
}
