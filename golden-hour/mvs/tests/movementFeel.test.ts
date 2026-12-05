import { describe, expect, it } from 'vitest';
import {
  MOVE_STOP_EPSILON,
  moveSpeed,
  smoothMoveVelocity,
  walkCycleRate,
} from '../src/app/movementFeel';

describe('smoothMoveVelocity', () => {
  it('斜向输入归一化，不会比直线更快', () => {
    const next = smoothMoveVelocity({ x: 1, z: 1 }, { x: 1, z: 1 }, 0.1);
    expect(moveSpeed(next)).toBeCloseTo(1);
  });

  it('起步逐渐加速，而不是第一帧就满速', () => {
    const first = smoothMoveVelocity({ x: 0, z: 0 }, { x: 0, z: 1 }, 0.016);
    expect(first.z).toBeGreaterThan(0);
    expect(first.z).toBeLessThan(0.3);
  });

  it('松手后减速滑行，足够小才归零', () => {
    let velocity = { x: 0, z: 1 };
    velocity = smoothMoveVelocity(velocity, null, 0.05);
    expect(velocity.z).toBeLessThan(1);
    expect(velocity.z).toBeGreaterThan(0);
    for (let i = 0; i < 40; i++) velocity = smoothMoveVelocity(velocity, null, 0.05);
    expect(velocity).toEqual({ x: 0, z: 0 });
    expect(MOVE_STOP_EPSILON).toBeGreaterThan(0);
  });

  it('反向输入先刹住原方向，避免继续向前滑', () => {
    const ordinary = smoothMoveVelocity({ x: 0, z: 1 }, { x: 1, z: 0 }, 0.05);
    const reverse = smoothMoveVelocity({ x: 0, z: 1 }, { x: 0, z: -1 }, 0.05);
    expect(reverse.z).toBeLessThan(ordinary.z * 0.5);
    expect(reverse.z).toBeGreaterThan(-0.4);
  });

  it('非正 dt 不改变速度', () => {
    expect(smoothMoveVelocity({ x: 0.2, z: 0.4 }, { x: 1, z: 0 }, 0)).toEqual({
      x: 0.2,
      z: 0.4,
    });
  });
});

describe('walkCycleRate', () => {
  it('步频随速度增加且有上下限', () => {
    expect(walkCycleRate(0)).toBe(4.5);
    expect(walkCycleRate(0.5)).toBeCloseTo(7.75);
    expect(walkCycleRate(2)).toBe(11);
  });
});
