/**
 * 任务节拍：按模拟时间触发任务专属台词。
 * 纯函数，不读时钟；入口把当前模拟时间传进来即可。
 */

import type { MissionBeat, MissionDefinition } from '../content/missions';

export interface MissionScriptState {
  /** 已按时间升序排好的节拍 */
  beats: MissionBeat[];
  /** 下一条待触发节拍的下标 */
  cursor: number;
  /** 已经触发过的条数，便于 UI 显示进度 */
  fired: number;
}

/** 复制并排序节拍，避免修改内容层常量。 */
export function createMissionScript(mission: MissionDefinition): MissionScriptState {
  const beats = mission.beats
    .slice()
    .sort((a, b) => a.at - b.at)
    .map((beat) => ({ ...beat }));
  return { beats, cursor: 0, fired: 0 };
}

/** 取出截至 t 的新节拍并推进游标；同一次调用内保持时间顺序。 */
export function stepMissionScript(state: MissionScriptState, t: number): MissionBeat[] {
  if (!Number.isFinite(t)) return [];
  const out: MissionBeat[] = [];
  while (state.cursor < state.beats.length && state.beats[state.cursor].at <= t) {
    out.push(state.beats[state.cursor]);
    state.cursor += 1;
    state.fired += 1;
  }
  return out;
}

/** 截至 t 的全部节拍，只读，不推进游标。 */
export function missionBeatsUpTo(mission: MissionDefinition, t: number): MissionBeat[] {
  return mission.beats.filter((beat) => beat.at <= t);
}

/** 读档恢复：把已过去的节拍标记为已触发，避免重播旧台词。 */
export function skipMissionScript(state: MissionScriptState, t: number): void {
  if (!Number.isFinite(t)) return;
  while (state.cursor < state.beats.length && state.beats[state.cursor].at <= t) {
    state.cursor += 1;
    state.fired += 1;
  }
}
