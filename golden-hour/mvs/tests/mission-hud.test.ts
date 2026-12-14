// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { missionById, type MissionContext } from '../src/content/missions';
import { missionProgress } from '../src/app/missionObjectives';
import { createMissionHud, renderMissionHud } from '../src/app/missionHud';

function mount(): void {
  document.body.innerHTML = `
    <b id="hud-mission"></b>
    <b id="hud-pressure"></b>
    <p id="threat-line"></p>
    <div id="objectives"></div>`;
}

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

describe('任务 HUD', () => {
  it('缺少任务元素时返回 null', () => {
    document.body.innerHTML = '<b id="hud-mission"></b>';
    expect(createMissionHud(document)).toBeNull();
  });

  it('自由演练显示提示与压力', () => {
    mount();
    const view = createMissionHud(document);
    expect(view).not.toBeNull();
    renderMissionHud(view!, {
      mission: null,
      progress: null,
      pressurePct: 42.4,
      threatText: '风向会改变烟路。',
    });
    expect(document.getElementById('hud-mission')?.textContent).toBe('自由演练');
    expect(document.getElementById('hud-pressure')?.textContent).toBe('42%');
    expect(document.getElementById('objectives')?.textContent).toContain('没有任务目标');
  });

  it('任务模式渲染进度、阶段标记与目标行', () => {
    mount();
    const mission = missionById('welcome-202')!;
    const progress = missionProgress(
      mission,
      ctx({ visitedTarget: true, rescued: 1 })
    );
    const view = createMissionHud(document);
    renderMissionHud(view!, {
      mission,
      progress,
      pressurePct: 61,
      threatText: '烟热逼近上限，别硬撑。',
    });

    expect(document.getElementById('hud-mission')?.textContent).toBe(
      '202 有人 · 2/3'
    );
    expect(document.getElementById('hud-pressure')?.textContent).toBe('61%');
    expect(document.getElementById('threat-line')?.textContent).toContain('烟热');
    const rows = document.querySelectorAll('.objective-row');
    expect(rows).toHaveLength(3);
    expect(document.querySelectorAll('.objective-row.done')).toHaveLength(2);
    expect(document.querySelectorAll('.objective-row.active')).toHaveLength(1);
    expect(document.querySelector('.objective-row.active')?.textContent).toContain(
      '返回入口撤离'
    );
  });
});
