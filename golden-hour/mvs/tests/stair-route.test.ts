import { describe, expect, it } from 'vitest';
import { planStairWalk } from '../src/sim/nav/stairRoute';
import {
  moveOnStairs,
  SHAFT_ANCHOR_X,
  SHAFT_ANCHOR_Z,
  SHAFT_LEVEL_H,
} from '../src/sim/spatial/stairGeometry';

function walk(direction: 'up' | 'down') {
  const route = planStairWalk(direction);
  const delta = direction === 'up' ? 1 : -1;
  const floor = direction === 'up' ? 0 : 1;
  let pos = { x: SHAFT_ANCHOR_X, z: SHAFT_ANCHOR_Z };
  let feetY = floor * SHAFT_LEVEL_H;
  let crossing: ReturnType<typeof moveOnStairs> | null = null;
  let northSeen = false;

  for (const point of route.points.slice(1)) {
    const before = pos;
    const move = moveOnStairs(pos, point, floor, feetY);
    // 路径点足够密，正常情况下每一步都应移动，而不是被高差挡住。
    expect(Math.hypot(move.x - before.x, move.z - before.z)).toBeGreaterThan(0.001);
    pos = { x: move.x, z: move.z };
    feetY = move.feetY;
    if (pos.z > 2.2) northSeen = true;
    if (move.floorDelta !== 0) crossing = move;
  }

  return { route, pos, feetY, crossing, northSeen, delta };
}

describe('U 型楼梯路线', () => {
  it('上行经东梯、北平台、西梯到达上一层南平台', () => {
    const result = walk('up');
    expect(result.route.floorDelta).toBe(1);
    expect(result.northSeen).toBe(true);
    expect(result.feetY).toBeCloseTo(SHAFT_LEVEL_H, 1);
    expect(result.pos.x).toBeCloseTo(SHAFT_ANCHOR_X, 3);
    expect(result.pos.z).toBeCloseTo(SHAFT_ANCHOR_Z, 3);
    expect(result.crossing?.floorDelta).toBe(1);
  });

  it('下行经西梯、北平台、东梯到达下一层南平台', () => {
    const result = walk('down');
    expect(result.route.floorDelta).toBe(-1);
    expect(result.northSeen).toBe(true);
    expect(result.feetY).toBeCloseTo(0, 1);
    expect(result.pos.x).toBeCloseTo(SHAFT_ANCHOR_X, 3);
    expect(result.pos.z).toBeCloseTo(SHAFT_ANCHOR_Z, 3);
    expect(result.crossing?.floorDelta).toBe(-1);
  });
});
