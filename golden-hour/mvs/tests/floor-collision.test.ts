import { describe, it, expect } from 'vitest';
import { LAYOUTS } from '../src/content/layouts';
import { buildFloorPlan, toGlobal, toLocal, type FloorPlan } from '../src/sim/spatial/floorLayout';
import { constrainOnFloor } from '../src/sim/spatial/floorCollision';

function classicFloorOne(): FloorPlan {
  const graph = LAYOUTS[0].build();
  const plan = buildFloorPlan(graph, 1);
  if (!plan) throw new Error('经典户型一层平面不可用');
  return plan;
}

describe('楼层碰撞', () => {
  it('走廊内自由移动不换房间', () => {
    const plan = classicFloorOne();
    const corridor = plan.byId['corridor-F1'];
    const start = toGlobal(corridor, { x: -1, z: 0 });
    const result = constrainOnFloor(
      corridor.id,
      { x: start.x + 0.5, z: start.z },
      plan,
      () => false
    );
    expect(result.roomId).toBe('corridor-F1');
  });

  it('门未打开时挡在墙内', () => {
    const plan = classicFloorOne();
    const corridor = plan.byId['corridor-F1'];
    const start = toGlobal(corridor, { x: 2.5, z: 0 });
    const result = constrainOnFloor(corridor.id, { x: start.x + 2, z: start.z }, plan, () => false);
    expect(result.roomId).toBe('corridor-F1');
    const local = toLocal(corridor, result.point);
    expect(local.x).toBeLessThanOrEqual(2.7);
  });

  it('门打开后可以跨入相邻房间', () => {
    const plan = classicFloorOne();
    const corridor = plan.byId['corridor-F1'];
    const port = corridor.ports.find((item) => item.to === 'room-202-F1')!;
    const start = toGlobal(corridor, { x: 2.5, z: port.offset });
    const result = constrainOnFloor(
      corridor.id,
      { x: start.x + 1.2, z: start.z },
      plan,
      (id) => id === port.linkId
    );
    expect(result.roomId).toBe('room-202-F1');
  });

  it('偏离门洞的横向位置仍然撞墙', () => {
    const plan = classicFloorOne();
    const corridor = plan.byId['corridor-F1'];
    const port = corridor.ports.find((item) => item.to === 'room-202-F1')!;
    const start = toGlobal(corridor, { x: 2.5, z: port.offset + 1.2 });
    const result = constrainOnFloor(
      corridor.id,
      { x: start.x + 1.2, z: start.z },
      plan,
      () => true
    );
    expect(result.roomId).toBe('corridor-F1');
  });

  it('住宅里的沙发仍然阻挡', () => {
    const plan = classicFloorOne();
    const room = plan.byId['room-202-F1'];
    const start = toGlobal(room, { x: 1.6, z: 1.8 });
    const result = constrainOnFloor(room.id, start, plan, () => false);
    const local = toLocal(room, result.point);
    const insideSofa =
      local.x > 0.9 && local.x < 2.4 && local.z > 1.1 && local.z < 2.5;
    expect(insideSofa).toBe(false);
  });
});
