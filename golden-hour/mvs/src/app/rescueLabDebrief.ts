/**
 * 202 实验的决策链：把门温、冷却、开门、烟流、关门和班组接应串成一条可读的记录。
 * 只描述已经发生的事实，不替玩家打分。
 */

import type { RescueLabEvidence } from './rescueLab';

export type LabDecisionState = 'done' | 'missed' | 'info';

export interface LabDecisionStep {
  id: string;
  label: string;
  state: LabDecisionState;
}

export function labDecisionChain(evidence: RescueLabEvidence): LabDecisionStep[] {
  const cooled =
    (evidence.doorWetAtOpen ?? 0) >= 0.5 || (evidence.doorCooledSeconds ?? 0) >= 0.6;
  const smokeSeen = (evidence.corridorSmokePeak ?? 0) >= 0.3;
  return [
    {
      id: 'door',
      label: '判断门温',
      state: evidence.doorRiskAtOpen !== undefined ? 'done' : 'missed',
    },
    { id: 'cool', label: '冷却门板', state: cooled ? 'done' : 'info' },
    { id: 'open', label: '开门进入', state: evidence.doorOpened ? 'done' : 'missed' },
    { id: 'smoke', label: '观察烟流', state: smokeSeen ? 'done' : 'info' },
    {
      id: 'close',
      label: '关门控烟',
      state: (evidence.doorClosedCount ?? 0) > 0 ? 'done' : 'info',
    },
    {
      id: 'guard',
      label: '班组守门',
      state: (evidence.crewHoldClosedCount ?? 0) > 0 ? 'done' : 'info',
    },
    {
      id: 'crew',
      label: '班组接应',
      state: (evidence.crewHandoffs ?? 0) > 0 ? 'done' : 'info',
    },
  ];
}
