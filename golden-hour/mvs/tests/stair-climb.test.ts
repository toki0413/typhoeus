import { describe, it, expect } from 'vitest';
import {
  climbPose,
  EAST_LANE_X,
  SHAFT_ANCHOR_X,
  SHAFT_ANCHOR_Z,
  SHAFT_LEVEL_H,
  stairAnchorZ,
  WEST_LANE_X,
} from '../src/render/stairShaft';

describe('U 型楼梯井', () => {
  it('每层楼梯口都在南平台', () => {
    for (const level of [0, 1, 2]) {
      expect(stairAnchorZ(level)).toBe(SHAFT_ANCHOR_Z);
    }
    expect(SHAFT_ANCHOR_Z).toBeLessThan(0);
  });

  it('上楼走两条并排梯段，终点回到南平台上一层', () => {
    const start = climbPose(0, 1, 0);
    const mid = climbPose(0, 1, 0.5);
    const end = climbPose(0, 1, 1);
    expect(start.x).toBeCloseTo(SHAFT_ANCHOR_X, 5);
    expect(start.z).toBeCloseTo(SHAFT_ANCHOR_Z, 5);
    expect(start.y).toBeCloseTo(0, 5);
    expect(end.x).toBeCloseTo(SHAFT_ANCHOR_X, 5);
    expect(end.z).toBeCloseTo(SHAFT_ANCHOR_Z, 5);
    expect(end.y).toBeCloseTo(SHAFT_LEVEL_H, 5);
    // 中途在两条梯段之间，x 不再是一条固定直线。
    expect(mid.x).toBeLessThan(EAST_LANE_X + 1e-6);
    expect(mid.x).toBeGreaterThanOrEqual(WEST_LANE_X - 1e-6);
  });

  it('下楼高度单调递减，终点回到下层南平台', () => {
    let previous = Infinity;
    for (let i = 0; i <= 10; i++) {
      const pose = climbPose(1, 0, i / 10);
      expect(pose.y).toBeLessThanOrEqual(previous + 1e-9);
      previous = pose.y;
    }
    expect(climbPose(1, 0, 1).y).toBeCloseTo(0, 5);
    expect(climbPose(1, 0, 1).z).toBeCloseTo(SHAFT_ANCHOR_Z, 5);
  });

  it('二层到一层仍落在同一座楼梯井里', () => {
    const end = climbPose(2, 1, 1);
    expect(end.y).toBeCloseTo(SHAFT_LEVEL_H, 5);
    expect(end.z).toBeCloseTo(SHAFT_ANCHOR_Z, 5);
  });

  it('从任意当前位置起步，先走到南平台再上楼', () => {
    const pose = climbPose(0, 1, 0, 0.5, -2.4);
    expect(pose.x).toBeCloseTo(0.5, 5);
    expect(pose.y).toBeCloseTo(0, 5);
  });

  it('进度越界会被夹住', () => {
    expect(climbPose(0, 1, -1).y).toBeCloseTo(0, 5);
    expect(climbPose(0, 1, 2).y).toBeCloseTo(SHAFT_LEVEL_H, 5);
  });
});
