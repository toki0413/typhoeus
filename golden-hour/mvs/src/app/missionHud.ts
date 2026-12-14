/**
 * 任务 HUD：任务名、压力、威胁提示与目标清单。
 * 只把传入状态写成文本/结构，不读模拟与存储，便于 jsdom 测试。
 */

import type { MissionProgress } from './missionObjectives';
import { nextObjective } from './missionObjectives';

export interface MissionHudView {
  mission: HTMLElement;
  pressure: HTMLElement;
  threat: HTMLElement;
  objectives: HTMLElement;
}

export interface MissionHudState {
  mission: { label: string } | null;
  progress: MissionProgress | null;
  /** 0..100 的烟热压力 */
  pressurePct: number;
  /** 威胁线文案 */
  threatText: string;
  /** 教学关保留独立能力清单，不用旧任务目标覆盖 #objectives。 */
  lesson?: boolean;
}

function need(doc: Document, id: string): HTMLElement | null {
  return doc.getElementById(id);
}

/** 缺少任一任务元素时返回 null，入口据此跳过任务 HUD。 */
export function createMissionHud(doc: Document): MissionHudView | null {
  const mission = need(doc, 'hud-mission');
  const pressure = need(doc, 'hud-pressure');
  const threat = need(doc, 'threat-line');
  const objectives = need(doc, 'objectives');
  if (!mission || !pressure || !threat || !objectives) return null;
  return { mission, pressure, threat, objectives };
}

/** 把任务状态写进 HUD；自由演练显示提示，不渲染目标行。 */
export function renderMissionHud(view: MissionHudView, state: MissionHudState): void {
  if (state.lesson) {
    view.mission.textContent = '双身份教学 · 201/202';
    view.pressure.textContent = `${Math.round(state.pressurePct)}%`;
    view.threat.textContent = state.threatText;
    return;
  }
  if (!state.mission || !state.progress) {
    view.mission.textContent = '自由演练';
    view.pressure.textContent = `${Math.round(state.pressurePct)}%`;
    view.threat.textContent = state.threatText;
    view.objectives.innerHTML =
      '<p class="hint">自由演练：没有任务目标，按现场判断行动。</p>';
    return;
  }

  const { progress } = state;
  view.mission.textContent = `${state.mission.label} · ${progress.done}/${progress.total}`;
  view.pressure.textContent = `${Math.round(state.pressurePct)}%`;
  view.threat.textContent = state.threatText;

  const active = nextObjective(progress.statuses);
  view.objectives.innerHTML = progress.statuses
    .map((status) => {
      const stateClass = status.done
        ? 'done'
        : active && active.id === status.id
          ? 'active'
          : 'pending';
      const mark = status.done ? '✓' : stateClass === 'active' ? '▶' : '○';
      return `<div class="objective-row ${stateClass}" data-objective="${status.id}">
        <span class="objective-mark" aria-hidden="true">${mark}</span>
        <span class="objective-body">
          <b>${status.title}</b>
          <small>${status.done ? status.doneText : status.hint}</small>
        </span>
      </div>`;
    })
    .join('');
}
