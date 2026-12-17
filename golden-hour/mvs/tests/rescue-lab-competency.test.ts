import { describe, expect, it } from 'vitest';
import type { RescueLabEvidence } from '../src/app/rescueLab';
import { labMisconceptions, labSkills } from '../src/app/rescueLabCompetency';

const base: RescueLabEvidence = {
  doorOpened: false,
  lowStanceSeconds: 0,
  searchCount: 0,
  firstConfirmAt: null,
  secondConfirmAt: null,
};

function skill(evidence: RescueLabEvidence, id: string) {
  return labSkills(evidence).find((item) => item.id === id);
}

describe('202 能力画像', () => {
  it('没有开门时，门控、烟流、无线电与协作都记为未涉及', () => {
    const skills = labSkills(base);
    expect(skills).toHaveLength(5);
    expect(skills.every((item) => item.status === 'pending')).toBe(true);
  });

  it('门控按开门瞬间的门温与冷却判定熟练或冒险', () => {
    const cooled = skill(
      {
        ...base,
        doorOpened: true,
        doorRiskAtOpen: 0.2,
        doorTempAtOpen: 0.2,
        doorWetAtOpen: 0.7,
        doorCooledSeconds: 1,
      },
      'door-control'
    );
    expect(cooled?.status).toBe('mastered');
    expect(cooled?.detail).toContain('湿度 70%');

    const hot = skill(
      { ...base, doorOpened: true, doorRiskAtOpen: 0.55, doorTempAtOpen: 0.52, doorWetAtOpen: 0 },
      'door-control'
    );
    expect(hot?.status).toBe('risky');
    expect(hot?.detail).toContain('52%');
  });

  it('烟流与无线电按是否真的关门判定', () => {
    const closed = {
      ...base,
      doorOpened: true,
      corridorSmokePeak: 0.46,
      doorOpenSeconds: 30,
      doorClosedCount: 1,
      radioHeard: 2,
    };
    expect(skill(closed, 'smoke-management')?.status).toBe('mastered');
    expect(skill(closed, 'radio-report')?.status).toBe('mastered');

    const open = {
      ...base,
      doorOpened: true,
      corridorSmokePeak: 0.48,
      doorOpenSeconds: 60,
      doorClosedCount: 0,
      radioHeard: 2,
    };
    expect(skill(open, 'smoke-management')?.status).toBe('risky');
    expect(skill(open, 'radio-report')?.status).toBe('risky');
  });

  it('搜索覆盖按未确认扇区判定，班组按接手人数判定', () => {
    expect(
      skill({ ...base, searchedSectors: ['cabinet', 'sofa', 'table'] }, 'search-coverage')?.status
    ).toBe('mastered');
    const partial = skill({ ...base, searchedSectors: ['cabinet'] }, 'search-coverage');
    expect(partial?.status).toBe('risky');
    expect(partial?.detail).toContain('2 个扇区');

    expect(skill({ ...base, crewHandoffs: 1 }, 'crew-coordination')?.status).toBe('mastered');
    expect(
      skill({ ...base, crewHoldUsed: true, crewHoldClosedCount: 1 }, 'crew-coordination')?.status
    ).toBe('pending');
    const delegated = skill({ ...base, crewSearches: 1 }, 'crew-coordination');
    expect(delegated?.detail).toContain('班组指令');
  });
});

describe('202 误区点名', () => {
  it('门板还热就开门、门开太久都会被点名', () => {
    const items = labMisconceptions({
      ...base,
      doorOpened: true,
      doorTempAtOpen: 0.52,
      doorWetAtOpen: 0,
      doorCooledSeconds: 0,
      doorOpenSeconds: 52,
      corridorSmokePeak: 0.5,
    });
    const ids = items.map((item) => item.id);
    expect(ids).toContain('hot-open');
    expect(ids).toContain('door-left-open');
    expect(items.find((item) => item.id === 'hot-open')?.body).toContain('回燃');
    expect(items.find((item) => item.id === 'door-left-open')?.title).toContain('52 秒');
  });

  it('漏查扇区与忽略无线电报告时给出对应误区', () => {
    const items = labMisconceptions({
      ...base,
      doorOpened: true,
      corridorSmokePeak: 0.46,
      radioHeard: 2,
      searchedSectors: ['cabinet'],
    });
    expect(items.map((item) => item.id)).toContain('surface-search');
    expect(items.map((item) => item.id)).toContain('ignored-radio');
    expect(items.find((item) => item.id === 'ignored-radio')?.tone).toBe('danger');
  });

  it('证据干净时不做无根据的指责', () => {
    const items = labMisconceptions({
      ...base,
      doorOpened: true,
      doorTempAtOpen: 0.2,
      doorWetAtOpen: 0.8,
      doorCooledSeconds: 1,
      doorOpenSeconds: 12,
      corridorSmokePeak: 0.24,
      doorClosedCount: 1,
      radioHeard: 1,
      searchedSectors: ['cabinet', 'sofa', 'table'],
    });
    expect(items).toHaveLength(0);
  });
});
