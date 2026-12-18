import { describe, expect, it } from 'vitest';
import type { RescueLabEvidence } from '../src/app/rescueLab';
import { labProcessScore, labScoreReview } from '../src/app/rescueLabScore';

const base: RescueLabEvidence = {
  doorOpened: false,
  lowStanceSeconds: 0,
  searchCount: 0,
  firstConfirmAt: null,
  secondConfirmAt: null,
};

describe('202 过程分', () => {
  it('完整的安全动作可以得到满分', () => {
    const score = labProcessScore({
      ...base,
      doorOpened: true,
      doorTempAtOpen: 0.2,
      doorWetAtOpen: 0.7,
      doorCooledSeconds: 1,
      corridorSmokePeak: 0.3,
      doorClosedCount: 1,
      searchedSectors: ['cabinet', 'sofa', 'table'],
      radioHeard: 2,
      crewHandoffs: 1,
    });
    expect(score.total).toBe(100);
    expect(score.parts.every((part) => part.points === part.max)).toBe(true);
  });

  it('冒险开门、烟量失控、漏查与忽略无线电都会被扣分', () => {
    const score = labProcessScore({
      ...base,
      doorOpened: true,
      doorTempAtOpen: 0.5,
      doorWetAtOpen: 0,
      corridorSmokePeak: 0.5,
      doorClosedCount: 0,
      searchedSectors: ['cabinet'],
      radioHeard: 2,
    });
    expect(score.parts.find((part) => part.id === 'door')?.points).toBe(6);
    expect(score.parts.find((part) => part.id === 'smoke')?.points).toBe(6);
    expect(score.parts.find((part) => part.id === 'search')?.points).toBe(7);
    expect(score.parts.find((part) => part.id === 'radio')?.points).toBe(6);
    expect(score.parts.find((part) => part.id === 'crew')?.points).toBe(0);
    expect(score.total).toBe(25);
  });

  it('没开门时门控与控烟不计分，分数不会奖励无所作为', () => {
    const score = labProcessScore(base);
    expect(score.total).toBe(0);
    expect(score.parts.find((part) => part.id === 'door')?.detail).toContain('没有开门');
    expect(score.parts.find((part) => part.id === 'smoke')?.detail).toContain('没有形成烟流');
  });

  it('复盘说明分数构成，并声明不是安全认证', () => {
    const score = labProcessScore({
      ...base,
      doorOpened: true,
      doorTempAtOpen: 0.2,
      doorWetAtOpen: 0.7,
      corridorSmokePeak: 0.2,
      searchedSectors: ['cabinet'],
    });
    const review = labScoreReview(score);
    expect(review.title).toContain(`${score.total}/${score.max}`);
    expect(review.body).toContain('门控');
    expect(review.body).toContain('控烟');
    expect(review.body).toContain('不是安全认证');
  });
});
