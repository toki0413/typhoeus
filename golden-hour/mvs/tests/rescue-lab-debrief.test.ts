import { describe, expect, it } from 'vitest';
import { labDecisionChain } from '../src/app/rescueLabDebrief';
import type { RescueLabEvidence } from '../src/app/rescueLab';

const base: RescueLabEvidence = {
  doorOpened: false,
  lowStanceSeconds: 0,
  searchCount: 0,
  firstConfirmAt: null,
  secondConfirmAt: null,
};

describe('202 决策链', () => {
  it('把门温、冷却、开门、烟流、关门和班组串成六步', () => {
    const chain = labDecisionChain(base);
    expect(chain).toHaveLength(6);
    expect(chain.map((step) => step.label)).toEqual([
      '判断门温',
      '冷却门板',
      '开门进入',
      '观察烟流',
      '关门控烟',
      '班组接应',
    ]);
    expect(chain.filter((step) => step.state === 'missed')).toHaveLength(2);
  });

  it('完成过冷却、关门和班组接应时对应步骤点亮', () => {
    const chain = labDecisionChain({
      ...base,
      doorOpened: true,
      doorRiskAtOpen: 0.55,
      doorTempAtOpen: 0.5,
      doorWetAtOpen: 0.7,
      doorCooledSeconds: 1.2,
      corridorSmokePeak: 0.4,
      doorClosedCount: 1,
      crewHandoffs: 1,
    });
    const done = chain.filter((step) => step.state === 'done').map((step) => step.label);
    expect(done).toEqual(['判断门温', '冷却门板', '开门进入', '观察烟流', '关门控烟', '班组接应']);
  });
});
