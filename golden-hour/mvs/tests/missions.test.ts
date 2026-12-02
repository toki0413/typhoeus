import { describe, it, expect } from 'vitest';
import { LAYOUTS } from '../src/content/layouts';
import {
  MISSIONS,
  missionById,
  type MissionContext,
  type MissionDefinition,
} from '../src/content/missions';
import { missionProgress } from '../src/app/missionObjectives';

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

function doneIds(mission: MissionDefinition, context: MissionContext): string[] {
  return missionProgress(mission, context).statuses
    .filter((status) => status.done)
    .map((status) => status.id);
}

describe('手工任务内容', () => {
  it('包含 3 个任务，id 唯一且户型存在', () => {
    expect(MISSIONS).toHaveLength(3);
    expect(new Set(MISSIONS.map((mission) => mission.id)).size).toBe(3);
    const layoutIds = new Set(LAYOUTS.map((layout) => layout.id));
    for (const mission of MISSIONS) {
      expect(layoutIds.has(mission.layoutId), `${mission.id} 缺户型`).toBe(true);
    }
  });

  it('每个任务都有简报、压力提示、节拍与不重复的目标', () => {
    for (const mission of MISSIONS) {
      expect(mission.brief.trim()).not.toBe('');
      expect(mission.pressureHint.trim()).not.toBe('');
      expect(mission.beats.length).toBeGreaterThanOrEqual(3);
      expect(new Set(mission.objectives.map((item) => item.id)).size).toBe(
        mission.objectives.length
      );
      for (const objective of mission.objectives) {
        expect(objective.title.trim()).not.toBe('');
        expect(objective.hint.trim()).not.toBe('');
        expect(objective.doneText.trim()).not.toBe('');
      }
    }
  });

  it('可以按 id 查找任务', () => {
    expect(missionById('kitchen-oil')?.layoutId).toBe('narrow');
    expect(missionById('duplex-electric')?.layoutId).toBe('duplex');
    expect(missionById('不存在')).toBeUndefined();
  });

  it('202 任务按进入、救人、撤离顺序完成目标', () => {
    const mission = missionById('welcome-202') as MissionDefinition;
    expect(doneIds(mission, ctx())).toEqual([]);
    expect(doneIds(mission, ctx({ currentRoom: 'room-202-F1', visitedTarget: true }))).toEqual([
      'reach',
    ]);
    expect(
      doneIds(
        mission,
        ctx({ currentRoom: 'room-202-F1', visitedTarget: true, rescued: 1 })
      )
    ).toEqual(['reach', 'rescue']);
    expect(
      doneIds(
        mission,
        ctx({ currentRoom: 'entrance', visitedTarget: true, rescued: 10, evacuated: true })
      )
    ).toEqual(['reach', 'rescue', 'evacuate']);
  });

  it('油锅火任务只有用干粉压制才算完成，水枪不算', () => {
    const mission = missionById('kitchen-oil') as MissionDefinition;
    const waterOnly = ctx({ toolUses: { 'fire-water': 2 } });
    expect(doneIds(mission, waterOnly)).not.toContain('suppress');
    const powder = ctx({ toolUses: { 'fire-powder': 1 } });
    expect(doneIds(mission, powder)).toContain('suppress');
  });

  it('配电火任务同样要求干粉，不把用水计为完成', () => {
    const mission = missionById('duplex-electric') as MissionDefinition;
    expect(doneIds(mission, ctx({ toolUses: {} }))).not.toContain('suppress');
    expect(doneIds(mission, ctx({ toolUses: { 'fire-powder': 1 } }))).toContain(
      'suppress'
    );
  });
});
