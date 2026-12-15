import { describe, it, expect } from 'vitest';
import {
  moveOnStairs,
  nearestStairSurface,
  isStairExitApproach,
  SHAFT_ANCHOR_X,
  SHAFT_ANCHOR_Z,
  EAST_LANE_X,
  WEST_LANE_X,
} from '../src/sim/spatial/stairGeometry';

 describe('U 型楼梯行走高度', () => {
  it('东地面、梯段、半平台、西梯段的高度连续', () => {
    expect(nearestStairSurface(0, 0, 0, 0)?.y).toBeCloseTo(0, 3);
    expect(nearestStairSurface(EAST_LANE_X, 0, 0, 0.75)?.y).toBeCloseTo(0.75, 3);
    expect(nearestStairSurface(EAST_LANE_X, 2.4, 0, 1.5)?.y).toBeCloseTo(1.5, 3);
    expect(nearestStairSurface(WEST_LANE_X, 0, 0, 2.25)?.y).toBeCloseTo(2.25, 3);
    expect(nearestStairSurface(WEST_LANE_X, -1.9, 0, 3)?.y).toBeCloseTo(3, 3);
  });

  it('从 0F 南平台一路走到 1F 南平台', () => {
    let pos = { x: SHAFT_ANCHOR_X, z: SHAFT_ANCHOR_Z };
    let feet = 0;
    const go = (x: number, z: number) => {
      const move = moveOnStairs(pos, { x, z }, 0, feet);
      pos = { x: move.x, z: move.z };
      feet = move.feetY;
      return move;
    };
    go(EAST_LANE_X, SHAFT_ANCHOR_Z);
    for (let z = -1.8; z <= 1.8; z += 0.4) {
      go(EAST_LANE_X, z);
    }
    go(EAST_LANE_X, 1.8);
    expect(feet).toBeGreaterThan(1.4);
    go(EAST_LANE_X, 2.4);
    go(WEST_LANE_X, 1.8);
    for (let z = 1.4; z >= -1.8; z -= 0.4) {
      go(WEST_LANE_X, z);
    }
    const top = go(WEST_LANE_X, SHAFT_ANCHOR_Z);
    expect(top.feetY).toBeCloseTo(3, 1);
    expect(top.floorDelta).toBe(1);
  });

  it('从 1F 南平台沿西梯段下到 0F', () => {
    let pos = { x: WEST_LANE_X, z: SHAFT_ANCHOR_Z };
    let feet = 3;
    const go = (x: number, z: number) => {
      const move = moveOnStairs(pos, { x, z }, 1, feet);
      pos = { x: move.x, z: move.z };
      feet = move.feetY;
      return move;
    };
    go(WEST_LANE_X, -1.8);
    for (let z = -1.4; z <= 1.8; z += 0.4) {
      go(WEST_LANE_X, z);
    }
    expect(feet).toBeGreaterThan(1.4);
    expect(feet).toBeLessThan(1.7);
    go(WEST_LANE_X, 2.4);
    go(EAST_LANE_X, 1.8);
    for (let z = 1.4; z >= -1.8; z -= 0.4) {
      go(EAST_LANE_X, z);
    }
    const bottom = go(EAST_LANE_X, SHAFT_ANCHOR_Z);
    expect(bottom.feetY).toBeCloseTo(0, 1);
    expect(bottom.floorDelta).toBe(-1);
  });

  it('小步从南平台进入东梯时不会被原地候选卡住', () => {
    const from = { x: EAST_LANE_X, z: -1.911876 };
    const move = moveOnStairs(
      from,
      { x: EAST_LANE_X, z: -1.8875 },
      0,
      0
    );
    expect(move.z).toBeGreaterThan(from.z + 0.01);
  });

  it('南侧平台向房门移动时允许走出踏步边界', () => {
    expect(isStairExitApproach({ x: 0, z: -2.5 }, { x: 0, z: -3.2 })).toBe(true);
    expect(isStairExitApproach({ x: -1.2, z: -1.5 }, { x: -1.2, z: -2.2 })).toBe(false);
    expect(isStairExitApproach({ x: 0, z: -2.5 }, { x: 1.2, z: -1.8 })).toBe(false);
  });

  it('楼段之间不能横向跨过去', () => {
    const move = moveOnStairs(
      { x: EAST_LANE_X, z: 0 },
      { x: WEST_LANE_X, z: 0 },
      0,
      0.75
    );
    expect(move.x).toBeGreaterThan(WEST_LANE_X + 0.3);
    expect(move.feetY).toBeCloseTo(0.75, 2);
  });
});
