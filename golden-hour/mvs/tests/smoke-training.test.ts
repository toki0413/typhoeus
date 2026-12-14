import { describe, expect, it } from 'vitest';
import {
  SMOKE_ZONES,
  createSmokeTrainingRun,
  formatSmokeObservation,
  observeSmoke,
  recordSmokeFrame,
  smokeTrainingResult,
  smokeTrainingRoomSmoke,
  type SmokeFrame,
} from '../src/app/smokeTraining';

function frame(overrides: Partial<SmokeFrame> = {}): SmokeFrame {
  return {
    roomId: 'corridor-F1',
    x: 0,
    z: 1.4,
    moving: true,
    stance: 'low',
    smoke: 0.5,
    dt: 0.1,
    ...overrides,
  };
}

describe('浓烟训练观察', () => {
  it('烟量按现场读数分级，并提示先观察再选择姿态', () => {
    expect(formatSmokeObservation(0.12).level).toContain('较轻');
    expect(formatSmokeObservation(0.46).level).toContain('较浓');
    expect(formatSmokeObservation(0.72).level).toContain('浓密');
    expect(formatSmokeObservation(0.46).advice).toContain('低姿');
  });

  it('只有在观察点读取烟量后才算完成侦察', () => {
    let run = createSmokeTrainingRun();
    expect(run.observed).toBe(false);
    run = observeSmoke(run, 0.46, 12);
    expect(run.observed).toBe(true);
    expect(run.observedSmoke).toBeCloseTo(0.46);
    expect(run.observedAt).toBe(12);
  });
});

describe('浓烟区域姿态记录', () => {
  it('只统计冒烟路段的移动时间，站姿与低姿分别累计', () => {
    let run = createSmokeTrainingRun();
    run = recordSmokeFrame(run, frame({ stance: 'upright', dt: 0.5 }));
    run = recordSmokeFrame(run, frame({ stance: 'low', dt: 1.5 }));
    run = recordSmokeFrame(run, frame({ roomId: 'room-201-F1', smoke: 0.05, stance: 'upright', dt: 2 }));
    expect(run.smokeMovingSeconds).toBeCloseTo(2);
    expect(run.lowStanceSeconds).toBeCloseTo(1.5);
    expect(run.uprightSeconds).toBeCloseTo(0.5);
  });

  it('站立不动不累计穿烟时间，匍匐计入低姿防护', () => {
    let run = createSmokeTrainingRun();
    run = recordSmokeFrame(run, frame({ moving: false, stance: 'upright', dt: 1 }));
    run = recordSmokeFrame(run, frame({ stance: 'crawl', dt: 0.8 }));
    expect(run.smokeMovingSeconds).toBeCloseTo(0.8);
    expect(run.lowStanceSeconds).toBeCloseTo(0.8);
    expect(run.uprightSeconds).toBe(0);
  });

  it('楼梯间与走廊都属于训练烟区，检查点覆盖入口、楼梯和一层', () => {
    expect(SMOKE_ZONES.map((zone) => zone.roomId)).toEqual(['corridor-F1', 'stair-F1', 'stair-F0']);
    let run = createSmokeTrainingRun();
    run = recordSmokeFrame(run, frame({ roomId: 'stair-F1', dt: 0.2 }));
    expect(run.smokeMovingSeconds).toBeCloseTo(0.2);
  });

  it('烟气场尚未扩散时使用教学基准，走廊与楼梯按楼层递减', () => {
    expect(smokeTrainingRoomSmoke('corridor-F1', 0)).toBeCloseTo(0.42);
    expect(smokeTrainingRoomSmoke('stair-F1', 0)).toBeCloseTo(0.38);
    expect(smokeTrainingRoomSmoke('stair-F0', 0)).toBeCloseTo(0.24);
    expect(smokeTrainingRoomSmoke('lobby-F0', 0.04)).toBeCloseTo(0.04);
    expect(smokeTrainingRoomSmoke('corridor-F1', 0.7)).toBeCloseTo(0.7);
  });
});

describe('训练完成与掌握判定', () => {
  it('未到一层不能完成，即使已经低姿通过走廊', () => {
    let run = createSmokeTrainingRun();
    run = observeSmoke(run, 0.5, 1);
    run = recordSmokeFrame(run, frame({ dt: 3 }));
    const result = smokeTrainingResult(run, false);
    expect(result.completed).toBe(false);
    expect(result.mastered).toBe(false);
  });

  it('完成撤离且观察、低姿比例和直立时间达标才掌握', () => {
    let run = createSmokeTrainingRun();
    run = observeSmoke(run, 0.5, 1);
    run = recordSmokeFrame(run, frame({ stance: 'low', dt: 8 }));
    const result = smokeTrainingResult(run, true);
    expect(result.completed).toBe(true);
    expect(result.mastered).toBe(true);
    expect(result.score).toBe(100);
    expect(result.lowStanceRatio).toBeCloseTo(1);
  });

  it('直立冲烟可以完成但不掌握，并保留风险原因', () => {
    let run = createSmokeTrainingRun();
    run = observeSmoke(run, 0.5, 1);
    run = recordSmokeFrame(run, frame({ stance: 'upright', dt: 4 }));
    const result = smokeTrainingResult(run, true);
    expect(result.completed).toBe(true);
    expect(result.mastered).toBe(false);
    expect(result.reasons.join(' ')).toContain('直立');
    expect(result.score).toBeLessThan(100);
  });

  it('未先观察烟量即使全程低姿也不能掌握', () => {
    let run = createSmokeTrainingRun();
    run = recordSmokeFrame(run, frame({ stance: 'low', dt: 6 }));
    const result = smokeTrainingResult(run, true);
    expect(result.mastered).toBe(false);
    expect(result.reasons.join(' ')).toContain('观察');
  });
});
