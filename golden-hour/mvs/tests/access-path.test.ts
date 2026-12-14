import { describe, expect, it } from 'vitest';
import { LAYOUTS } from '../src/content/layouts';
import {
  accessAnchor,
  accessPositionAt,
  reverseAccessAnchor,
} from '../src/sim/nav/accessPath';
import { SHAFT_LEVEL_H } from '../src/sim/spatial/stairGeometry';
import type { BuildingGraph, RoomLink } from '../src/sim/spatial/rooms';

function classic(): BuildingGraph {
  return LAYOUTS[0].build();
}

function linkBetween(graph: BuildingGraph, a: string, b: string, kind: RoomLink['kind']) {
  const link = graph.links.find(
    (item) =>
      item.kind === kind &&
      ((item.a === a && item.b === b) || (item.a === b && item.b === a))
  );
  if (!link) throw new Error(`缺少 ${a} <-> ${b} 的 ${kind} 连接`);
  return link;
}

describe('通行锚点', () => {
  it('破拆口使用真实共边墙位置与两端 offset，封闭时仍可计算', () => {
    const graph = classic();
    const link = linkBetween(graph, 'corridor-F1', 'room-202-F1', 'breach');
    expect(link.sealed).toBe(true);
    expect(link.aOffset).toBe(-1.8);
    expect(link.bOffset).toBe(-1.8);

    const a = accessAnchor(graph, link, link.a);
    const b = accessAnchor(graph, link, link.b);
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(a).toMatchObject({
      kind: 'breach' as const,
      linkId: link.id,
      fromRoomId: 'corridor-F1',
      toRoomId: 'room-202-F1',
      fromY: SHAFT_LEVEL_H,
      toY: SHAFT_LEVEL_H,
    });
    // 走廊中心 (7,5)、202 中心 (13,5)，共边 x=10；offset -1.8 => z=3.2。
    expect(a!.approach).toEqual({ x: 9.05, z: 3.2 });
    expect(a!.exit).toEqual({ x: 10.95, z: 3.2 });

    expect(b!.fromRoomId).toBe('room-202-F1');
    expect(b!.approach).toEqual({ x: 10.95, z: 3.2 });
    expect(b!.exit).toEqual({ x: 9.05, z: 3.2 });

    const reversed = reverseAccessAnchor(a!);
    expect(reversed.approach).toEqual(b!.approach);
    expect(reversed.exit).toEqual(b!.exit);

    link.blocked = true;
    expect(accessAnchor(graph, link, link.a)).toBeNull();
  });

  it('共边门和窗也返回墙口两侧的方向点', () => {
    const graph = classic();
    const door = linkBetween(graph, 'corridor-F1', 'room-202-F1', 'door');
    const window = linkBetween(graph, 'room-202-F1', 'escape-F1', 'window');

    const doorAnchor = accessAnchor(graph, door)!;
    expect(doorAnchor.kind).toBe('door');
    expect(doorAnchor.approach.x).toBeLessThan(10);
    expect(doorAnchor.exit.x).toBeGreaterThan(10);
    expect(doorAnchor.approach.z).toBeCloseTo(doorAnchor.exit.z, 6);

    const windowAnchor = accessAnchor(graph, window)!;
    expect(windowAnchor.kind).toBe('window');
    expect(windowAnchor.approach.x).toBeLessThan(16);
    expect(windowAnchor.exit.x).toBeGreaterThan(16);
  });

  it('内部跃层楼梯与重叠区域消防梯使用竖向锚点，南侧偏移', () => {
    const duplex = LAYOUTS.find((item) => item.id === 'duplex')!.build();
    const internal = linkBetween(duplex, 'room-202-F1', 'room-202-F2', 'stair');
    const stairAnchor = accessAnchor(duplex, internal)!;
    expect(stairAnchor).toMatchObject({
      kind: 'internalStair',
      fromRoomId: 'room-202-F1',
      toRoomId: 'room-202-F2',
      fromY: SHAFT_LEVEL_H,
      toY: SHAFT_LEVEL_H * 2,
    });
    expect(stairAnchor.approach).toEqual(stairAnchor.exit);

    const graph = classic();
    const ladder = linkBetween(graph, 'escape-F1', 'roof', 'ladder');
    graph.rooms.roof.bounds = { ...graph.rooms['escape-F1'].bounds };
    const ladderAnchor = accessAnchor(graph, ladder)!;
    expect(ladderAnchor.kind).toBe('ladder');
    // 重叠区南缘 z=2，向南侧室内取 1.2m。
    expect(ladderAnchor.approach).toEqual({ x: 19, z: 3.2 });
    expect(ladderAnchor.fromY).toBe(SHAFT_LEVEL_H);
    expect(ladderAnchor.toY).toBe(SHAFT_LEVEL_H * 2);
  });

  it('accessPositionAt 插值 XZ/Y，并把越界进度夹到端点', () => {
    const graph = classic();
    const link = linkBetween(graph, 'corridor-F1', 'room-202-F1', 'breach');
    const anchor = accessAnchor(graph, link)!;
    const mid = accessPositionAt(anchor, 0.5);
    expect(mid.x).toBeCloseTo(10, 6);
    expect(mid.z).toBeCloseTo(3.2, 6);
    expect(mid.y).toBeCloseTo(SHAFT_LEVEL_H, 6);

    expect(accessPositionAt(anchor, -2)).toMatchObject(anchor.approach);
    expect(accessPositionAt(anchor, 2)).toMatchObject(anchor.exit);
  });
});
