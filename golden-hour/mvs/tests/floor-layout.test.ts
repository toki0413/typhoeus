import { describe, it, expect } from 'vitest';
import { LAYOUTS } from '../src/content/layouts';
import {
  buildFloorPlan,
  doorPort,
  roomAt,
  toGlobal,
  toLocal,
  validateFloorPlan,
} from '../src/sim/spatial/floorLayout';

describe('楼层平面推导', () => {
  it('每个户型的有房间楼层都能构建平面', () => {
    for (const layout of LAYOUTS) {
      const graph = layout.build();
      const floors = new Set(Object.values(graph.rooms).map((node) => node.floor));
      for (const floor of floors) {
        const plan = buildFloorPlan(graph, floor);
        expect(plan, `${layout.id} 第 ${floor} 层`).not.toBeNull();
        expect(validateFloorPlan(plan!)).toEqual([]);
      }
    }
  });

  it('同层的 door link 两端必须共边', () => {
    for (const layout of LAYOUTS) {
      const graph = layout.build();
      for (const link of graph.links) {
        if (link.kind !== 'door') continue;
        const a = graph.rooms[link.a];
        const b = graph.rooms[link.b];
        if (a.floor !== b.floor) continue;
        expect(doorPort(graph, link), `${layout.id} ${link.a}->${link.b}`).not.toBeNull();
      }
    }
  });

  it('经典户型一层走廊同时通向楼梯与三户', () => {
    const graph = LAYOUTS[0].build();
    const plan = buildFloorPlan(graph, 1)!;
    const corridor = plan.byId['corridor-F1'];
    expect(corridor.kind).toBe('corridor');
    // 只统计普通门：经典户型的 202 另有一个默认封闭的 breach，不计入门禁。
    const targets = corridor.ports
      .filter((port) => port.kind === 'door')
      .map((port) => port.to)
      .sort();
    expect(targets).toEqual(
      ['room-201-F1', 'room-202-F1', 'room-203-F1', 'stair-F1'].sort()
    );
  });

  it('同一座楼梯在不同楼层保持同一平面位置', () => {
    for (const layout of LAYOUTS) {
      const graph = layout.build();
      const groups = new Map<string, { x: number; z: number }[]>();
      for (const node of Object.values(graph.rooms)) {
        const match = node.id.match(/^(.*)-F\d+$/);
        if (!match) continue;
        const center = {
          x: node.bounds.x + node.bounds.w / 2,
          z: node.bounds.z + node.bounds.d / 2,
        };
        const list = groups.get(match[1]) ?? [];
        list.push(center);
        groups.set(match[1], list);
      }
      for (const [base, centers] of groups) {
        for (const center of centers) {
          expect(center.x, `${layout.id} ${base}`).toBeCloseTo(centers[0].x, 6);
          expect(center.z, `${layout.id} ${base}`).toBeCloseTo(centers[0].z, 6);
        }
      }
    }
  });

  it('全局与局部坐标可以来回换算', () => {
    const graph = LAYOUTS[0].build();
    const plan = buildFloorPlan(graph, 1)!;
    const room = plan.byId['room-202-F1'];
    const global = toGlobal(room, { x: 1.2, z: -0.4 });
    const local = toLocal(room, global);
    expect(local.x).toBeCloseTo(1.2, 6);
    expect(local.z).toBeCloseTo(-0.4, 6);
    expect(roomAt(plan, global.x, global.z)?.id).toBe('room-202-F1');
  });

  it('楼层外的点落在最近的房间边界内', () => {
    const graph = LAYOUTS[0].build();
    const plan = buildFloorPlan(graph, 1)!;
    expect(roomAt(plan, 999, 999)).toBeNull();
  });
});
