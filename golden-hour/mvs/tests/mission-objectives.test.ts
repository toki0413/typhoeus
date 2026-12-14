import { describe, it, expect } from 'vitest';
import { MISSIONS, type MissionContext } from '../src/content/missions';
import {
  allObjectivesDone,
  evaluateMissionObjectives,
  missionProgress,
  nextObjective,
} from '../src/app/missionObjectives';

const mission = MISSIONS[0];

function ctx(overrides: Partial<MissionContext> = {}): MissionContext {
  return {
    t: 0,
    currentRoom: 'entrance',
    targetRoom: 'room-202-F1',
    visitedTarget: false,
    rescued: 0,
    lost: 0,
    total: 10,
    zonesDone: 0,
    zonesTotal: 5,
    evacuated: false,
    wrongAgent: 0,
    toolUses: {},
    downed: false,
    ...overrides,
  };
}

describe('任务目标进度', () => {
  it('按内容顺序求值，初始只显示未完成', () => {
    const statuses = evaluateMissionObjectives(mission, ctx());
    expect(statuses).toHaveLength(mission.objectives.length);
    expect(statuses.every((status) => !status.done)).toBe(true);
    expect(statuses.map((status) => status.id)).toEqual(
      mission.objectives.map((objective) => objective.id)
    );
  });

  it('统计完成数与总数，并给出下一个目标', () => {
    const progress = missionProgress(
      mission,
      ctx({ currentRoom: 'room-202-F1', visitedTarget: true, rescued: 1 })
    );
    expect(progress.total).toBe(3);
    expect(progress.done).toBe(2);
    expect(nextObjective(progress.statuses)?.id).toBe('evacuate');
    expect(allObjectivesDone(progress)).toBe(false);
  });

  it('全部完成后没有下一个目标', () => {
    const progress = missionProgress(
      mission,
      ctx({ visitedTarget: true, rescued: 10, evacuated: true })
    );
    expect(progress.done).toBe(progress.total);
    expect(allObjectivesDone(progress)).toBe(true);
    expect(nextObjective(progress.statuses)).toBeNull();
  });

  it('不修改传入上下文与内容层', () => {
    const context = ctx();
    const before = JSON.stringify(context);
    evaluateMissionObjectives(mission, context);
    expect(JSON.stringify(context)).toBe(before);
  });
});
