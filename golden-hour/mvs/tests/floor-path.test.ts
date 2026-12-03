import { describe, it, expect } from 'vitest';
import { LAYOUTS } from '../src/content/layouts';
import { buildFloorPlan, type FloorPlan } from '../src/sim/spatial/floorLayout';
import { findFloorPath, portPoint } from '../src/sim/spatial/floorPath';

function floorOne(): FloorPlan {
  const plan = buildFloorPlan(LAYOUTS[0].build(), 1);
  if (!plan) throw new Error('经典户型一层平面不可用');
  return plan;
}

describe('楼层点击寻路', () => {
  it('同房间直达目标点', () => {
    const plan = floorOne();
    const room = plan.byId['corridor-F1'];
    const steps = findFloorPath(plan, room.id, { x: 0, z: 0 }, {
      x: room.center.x + 1,
      z: room.center.z + 1,
    });
    expect(steps).toHaveLength(1);
    expect(steps?.[0]).toMatchObject({ x: room.center.x + 1, z: room.center.z + 1 });
  });

  it('换房时经过对应门洞中点', () => {
    const plan = floorOne();
    const corridor = plan.byId['corridor-F1'];
    const port = corridor.ports.find((item) => item.to === 'room-202-F1');
    expect(port).toBeTruthy();
    const target = plan.byId['room-202-F1'];
    const steps = findFloorPath(
      plan,
      corridor.id,
      { x: corridor.center.x, z: corridor.center.z },
      { x: target.center.x, z: target.center.z }
    );
    expect(steps).not.toBeNull();
    const door = port ? portPoint(corridor, port) : null;
    // 先到门前正前方，再垂直穿门洞。
    expect(steps?.[0]?.linkId).toBeUndefined();
    expect(steps?.[1]).toMatchObject({ x: door!.x, z: door!.z });
    expect(steps?.[1]?.linkId).toBe(port?.linkId);
  });

  it('目标落在房间外返回 null', () => {
    const plan = floorOne();
    const room = plan.byId['corridor-F1'];
    expect(findFloorPath(plan, room.id, { x: 0, z: 0 }, { x: 999, z: 999 })).toBeNull();
  });
});
