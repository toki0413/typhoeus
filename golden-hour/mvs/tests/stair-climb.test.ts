import { describe, it, expect } from 'vitest';
import {
  climbPose,
  SHAFT_ANCHOR_X,
  SHAFT_LEVEL_H,
  stairAnchorZ,
} from '../src/render/stairShaft';

describe('连续楼梯井', () => {
  it('偶数层楼梯口在南端，奇数层在北端', () => {
    expect(stairAnchorZ(0)).toBeLessThan(0);
    expect(stairAnchorZ(1)).toBeGreaterThan(0);
    expect(stairAnchorZ(2)).toBeLessThan(0);
  });

  it('上楼从本层楼梯口起步，落到上一层对面平台', () => {
    const start = climbPose(0, 1, 0);
    const end = climbPose(0, 1, 1);
    expect(start.x).toBeCloseTo(SHAFT_ANCHOR_X, 5);
    expect(start.z).toBeCloseTo(stairAnchorZ(0), 5);
    expect(start.y).toBeCloseTo(0, 5);
    expect(end.z).toBeCloseTo(-stairAnchorZ(0), 5);
    expect(end.y).toBeCloseTo(SHAFT_LEVEL_H, 5);
  });

  it('下楼高度单调递减，终点回到下层', () => {
    let previous = Infinity;
    for (let i = 0; i <= 10; i++) {
      const pose = climbPose(1, 0, i / 10);
      expect(pose.y).toBeLessThanOrEqual(previous + 1e-9);
      previous = pose.y;
    }
    expect(climbPose(1, 0, 1).y).toBeCloseTo(0, 5);
    expect(climbPose(1, 0, 1).z).toBeCloseTo(stairAnchorZ(0), 5);
  });

  it('二层到一层仍落在同一座楼梯井里', () => {
    const end = climbPose(2, 1, 1);
    expect(end.y).toBeCloseTo(SHAFT_LEVEL_H, 5);
    expect(end.z).toBeCloseTo(stairAnchorZ(1), 5);
  });

  it('进度越界会被夹住', () => {
    expect(climbPose(0, 1, -1).y).toBeCloseTo(0, 5);
    expect(climbPose(0, 1, 2).y).toBeCloseTo(SHAFT_LEVEL_H, 5);
  });
});
