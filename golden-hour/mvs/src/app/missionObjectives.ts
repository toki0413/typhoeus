/**
 * 任务目标进度：把 MissionContext 映射成面板状态。
 * 纯函数，不读 DOM；入口只负责把结果渲染出来。
 */

import type { MissionContext, MissionDefinition, MissionObjective } from '../content/missions';

export interface MissionObjectiveStatus extends MissionObjective {
  done: boolean;
}

export interface MissionProgress {
  done: number;
  total: number;
  statuses: MissionObjectiveStatus[];
}

/** 逐个求值，保持内容层顺序，便于面板稳定渲染。 */
export function evaluateMissionObjectives(
  mission: MissionDefinition,
  ctx: MissionContext
): MissionObjectiveStatus[] {
  return mission.objectives.map((objective) => ({
    ...objective,
    done: objective.check(ctx),
  }));
}

export function missionProgress(
  mission: MissionDefinition,
  ctx: MissionContext
): MissionProgress {
  const statuses = evaluateMissionObjectives(mission, ctx);
  return {
    done: statuses.filter((status) => status.done).length,
    total: statuses.length,
    statuses,
  };
}

/** 第一个未完成目标；全部完成返回 null。 */
export function nextObjective(
  statuses: MissionObjectiveStatus[]
): MissionObjectiveStatus | null {
  return statuses.find((status) => !status.done) ?? null;
}

/** 目标是否全部完成。 */
export function allObjectivesDone(progress: MissionProgress): boolean {
  return progress.total > 0 && progress.done === progress.total;
}
