import { describe, expect, it } from 'vitest';
import { rescueApproachPoint } from '../src/app/contextInteraction';

describe('点击居民后的接近点', () => {
  it('停在居民面向玩家一侧约 0.9 米，而不是走到居民中心', () => {
    const actor = { x: 0, z: 2 };
    const resident = { x: 0, z: 0 };
    const target = rescueApproachPoint(actor, resident);
    expect(target.x).toBeCloseTo(0, 6);
    expect(target.z).toBeCloseTo(0.9, 6);
    expect(Math.hypot(target.x - resident.x, target.z - resident.z)).toBeCloseTo(0.9, 6);
  });

  it('玩家与居民重合时使用稳定的左侧站位，不产生 NaN', () => {
    const target = rescueApproachPoint({ x: 1, z: 1 }, { x: 1, z: 1 });
    expect(Number.isFinite(target.x + target.z)).toBe(true);
    expect(Math.hypot(target.x - 1, target.z - 1)).toBeCloseTo(0.9, 6);
  });

  it('可以指定更近的交互停靠距离', () => {
    const target = rescueApproachPoint({ x: 2, z: 0 }, { x: 0, z: 0 }, 0.75);
    expect(target.x).toBeCloseTo(0.75, 6);
  });
});
