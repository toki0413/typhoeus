import { describe, it, expect } from 'vitest';
import {
  constrainToRoom,
  GAP_PASS_HALF,
  ROOM_HALF,
  THRESHOLD_DEPTH,
  WALL_INNER,
} from '../src/render/roomCollision';

const closed = { doorOpen: false, windowOpen: false, stairs: false };

describe('房间碰撞约束', () => {
  it('关着的门把角色挡在墙内', () => {
    const result = constrainToRoom({ x: -5, z: 0 }, closed);
    expect(result.x).toBeCloseTo(-WALL_INNER + 0.26);
    expect(result.z).toBeCloseTo(0);
  });

  it('门打开后可以从门洞跨过门槛', () => {
    const result = constrainToRoom(
      { x: -ROOM_HALF - 0.6, z: 0 },
      { ...closed, doorOpen: true }
    );
    expect(result.x).toBeCloseTo(-ROOM_HALF - 0.6);
  });

  it('门打开时门洞两侧仍是墙', () => {
    const result = constrainToRoom(
      { x: -5, z: GAP_PASS_HALF + 0.2 },
      { ...closed, doorOpen: true }
    );
    expect(result.x).toBeCloseTo(-WALL_INNER + 0.26);
  });

  it('跨过门槛的深度受限制', () => {
    const result = constrainToRoom(
      { x: -10, z: 0 },
      { ...closed, doorOpen: true }
    );
    expect(result.x).toBeCloseTo(-ROOM_HALF - THRESHOLD_DEPTH);
  });

  it('沙发会把角色推到最近的外侧', () => {
    const result = constrainToRoom({ x: 1.6, z: 0.4 }, closed);
    const expanded = {
      minX: 0.9 - 0.26,
      maxX: 2.4 + 0.26,
      minZ: -0.3 - 0.26,
      maxZ: 1.1 + 0.26,
    };
    const inside =
      result.x > expanded.minX &&
      result.x < expanded.maxX &&
      result.z > expanded.minZ &&
      result.z < expanded.maxZ;
    expect(inside).toBe(false);
  });

  it('油桶会把角色推开', () => {
    const result = constrainToRoom({ x: -1.45, z: 1.05 }, closed);
    const distance = Math.hypot(result.x + 1.45, result.z - 1.05);
    expect(distance).toBeGreaterThanOrEqual(0.26 + 0.26 - 1e-6);
  });

  it('楼梯会挡住西北角', () => {
    const result = constrainToRoom({ x: -2.4, z: 1.6 }, { ...closed, stairs: true });
    const expanded = {
      minX: -2.95 - 0.26,
      maxX: -1.9 + 0.26,
      minZ: 0.8 - 0.26,
      maxZ: 2.85 + 0.26,
    };
    const inside =
      result.x > expanded.minX &&
      result.x < expanded.maxX &&
      result.z > expanded.minZ &&
      result.z < expanded.maxZ;
    expect(inside).toBe(false);
  });
});
