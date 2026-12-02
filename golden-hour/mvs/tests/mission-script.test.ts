import { describe, it, expect } from 'vitest';
import { MISSIONS } from '../src/content/missions';
import {
  createMissionScript,
  missionBeatsUpTo,
  skipMissionScript,
  stepMissionScript,
} from '../src/app/missionScript';

const mission = MISSIONS[0];

describe('任务节拍', () => {
  it('创建时按时间升序复制节拍，不修改原数组', () => {
    const state = createMissionScript(mission);
    expect(state.beats.length).toBe(mission.beats.length);
    expect(state.cursor).toBe(0);
    expect(state.fired).toBe(0);
    for (let i = 1; i < state.beats.length; i++) {
      expect(state.beats[i].at).toBeGreaterThanOrEqual(state.beats[i - 1].at);
    }
    // 返回的是副本，改状态不影响内容层。
    state.beats[0].text = '被修改';
    expect(mission.beats[0].text).not.toBe('被修改');
  });

  it('只触发到点节拍，且不重复', () => {
    const state = createMissionScript(mission);
    const first = stepMissionScript(state, 0);
    expect(first.length).toBeGreaterThanOrEqual(1);
    expect(stepMissionScript(state, 0)).toEqual([]);

    const later = stepMissionScript(state, 13);
    expect(later.some((beat) => beat.at === 12)).toBe(true);
    expect(stepMissionScript(state, 13)).toEqual([]);
    expect(state.fired).toBe(first.length + later.length);
  });

  it('非法时间不推进游标', () => {
    const state = createMissionScript(mission);
    expect(stepMissionScript(state, Number.NaN)).toEqual([]);
    expect(state.cursor).toBe(0);
  });

  it('读档恢复可跳过已过去的台词', () => {
    const state = createMissionScript(mission);
    skipMissionScript(state, 20);
    expect(state.cursor).toBeGreaterThan(0);
    expect(stepMissionScript(state, 20)).toEqual([]);
  });

  it('missionBeatsUpTo 只读筛选，不改游标', () => {
    const beats = missionBeatsUpTo(mission, 13);
    expect(beats.every((beat) => beat.at <= 13)).toBe(true);
    expect(beats.length).toBeLessThan(mission.beats.length);
  });
});
