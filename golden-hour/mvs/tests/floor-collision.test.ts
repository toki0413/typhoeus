import { describe, it, expect } from 'vitest';
import { LAYOUTS } from '../src/content/layouts';
import { buildFloorPlan, entryPoint, toGlobal, toLocal, type FloorPlan } from '../src/sim/spatial/floorLayout';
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

  it('角色半径不会超出门洞净宽，避免肩膀穿过门框', () => {
    const plan = classicFloorOne();
    const corridor = plan.byId['corridor-F1'];
    const port = corridor.ports.find((item) => item.to === 'room-202-F1')!;
    const start = toGlobal(corridor, { x: 2.5, z: port.offset + 0.42 });
    const result = constrainOnFloor(
      corridor.id,
      { x: start.x + 1.2, z: start.z },
      plan,
      () => true,
      { radius: 0.26 }
    );
    expect(result.roomId).toBe('corridor-F1');
    expect(port.width / 2).toBeLessThan(0.62);
  });

  it('斜向推向门洞时沿墙滑动并最终通过，不卡在门框外', () => {
    const plan = classicFloorOne();
    const corridor = plan.byId['corridor-F1'];
    const port = corridor.ports.find((item) => item.to === 'room-202-F1')!;
    let point = toGlobal(corridor, { x: 2.5, z: port.offset + 0.8 });
    let roomId = corridor.id;
    for (let i = 0; i < 16 && roomId === corridor.id; i += 1) {
      const result = constrainOnFloor(
        roomId,
        { x: point.x + 0.18, z: point.z - 0.12 },
        plan,
        () => true,
        { radius: 0.26 }
      );
      point = result.point;
      roomId = result.roomId;
    }
    expect(roomId).toBe('room-202-F1');
  });

  it('与门洞同向但远离墙面时，不在房间中央被吸住', () => {
    const plan = classicFloorOne();
    const corridor = plan.byId['corridor-F1'];
    const port = corridor.ports.find((item) => item.to === 'room-202-F1')!;
    const start = toGlobal(corridor, { x: 0, z: port.offset });
    const result = constrainOnFloor(
      corridor.id,
      { x: start.x, z: start.z + 1 },
      plan,
      () => true,
      { radius: 0.26, previous: start }
    );
    const local = toLocal(corridor, result.point);
    expect(local.z).toBeCloseTo(port.offset + 1, 5);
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

  it('楼梯间西侧梯段可通行，不被旧井口空气墙挡住', () => {
    const graph = LAYOUTS[0].build();
    const plan = buildFloorPlan(graph, 0)!;
    const stair = plan.byId['stair-F0'];
    const start = toGlobal(stair, { x: -1.2, z: -2.2 });
    const target = toGlobal(stair, { x: -2.4, z: -2.2 });
    const result = constrainOnFloor(stair.id, target, plan, () => true, {
      radius: 0.26,
      previous: start,
    });
    const local = toLocal(stair, result.point);
    expect(local.x).toBeLessThan(-2);
  });

  it('卧室床与厨房橱柜都有实体阻挡，不只渲染模型', () => {
    const plan = classicFloorOne();
    for (const [roomId, local] of [
      ['room-201-F1', { x: 1.45, z: -1.35 }],
      ['room-203-F1', { x: 0.8, z: -2.25 }],
    ] as const) {
      const room = plan.byId[roomId];
      const start = toGlobal(room, local);
      const result = constrainOnFloor(roomId, start, plan, () => false);
      const next = toLocal(room, result.point);
      expect(Math.hypot(next.x - local.x, next.z - local.z)).toBeGreaterThan(0.2);
    }
  });

  it('所有门内侧 1.05m 落点保持可站立，不被家具碰撞封住', () => {
    for (const floor of [0, 1]) {
      const graph = LAYOUTS[0].build();
      const breach = graph.links.find((link) => link.kind === 'breach');
      if (breach) breach.sealed = false;
      const plan = buildFloorPlan(graph, floor)!;
      for (const room of plan.rooms) {
        if (room.kind === 'stair') continue;
        for (const port of room.ports.filter((item) => item.kind === 'door' || item.kind === 'breach')) {
          const local = entryPoint(room, port, 1.05);
          const world = toGlobal(room, local);
          const result = constrainOnFloor(room.id, world, plan, () => true);
          const next = toLocal(plan.byId[result.roomId], result.point);
          expect(
            Math.hypot(next.x - local.x, next.z - local.z),
            `${room.id}:${port.linkId} entry blocked`
          ).toBeLessThan(0.3);
        }
      }
    }
  });

  it('住宅里的沙发仍然阻挡', () => {
    const plan = classicFloorOne();
    const room = plan.byId['room-202-F1'];
    const start = toGlobal(room, { x: 1.6, z: 1.8 });
    const result = constrainOnFloor(room.id, start, plan, () => false);
    const local = toLocal(room, result.point);
    // 与渲染模型一致：中心 (1.55, 1.72)，尺寸 1.65 × 0.78。
    const insideSofa =
      local.x > 0.725 && local.x < 2.375 && local.z > 1.33 && local.z < 2.11;
    expect(insideSofa).toBe(false);
  });
});
