import { describe, expect, it } from 'vitest';
import { LAYOUTS } from '../src/content/layouts';
import { canPlanLink, canTraverse, findRoutes } from '../src/sim/nav/graph';
import { takeLink } from '../src/sim/nav/movement';
import { travelRoute } from '../src/sim/nav/travel';
import { createActor } from '../src/sim/spatial/actor';
import { buildFloorPlan, doorPort, toGlobal } from '../src/sim/spatial/floorLayout';
import { findFloorPath } from '../src/sim/spatial/floorPath';
import { constrainOnFloor } from '../src/sim/spatial/floorCollision';
import { stepLinkSmoke } from '../src/sim/spatial/ventilation';
import { roomSummary } from '../src/sim/spatial/fields';
import type { BuildingGraph, RoomLink } from '../src/sim/spatial/rooms';

function fixture() {
  const graph = LAYOUTS[0].build();
  const breach = graph.links.find(
    (link) =>
      link.kind === 'breach' &&
      link.a === 'corridor-F1' &&
      link.b === 'room-202-F1'
  )!;
  const door = graph.links.find(
    (link) =>
      link.kind === 'door' &&
      link.a === 'corridor-F1' &&
      link.b === 'room-202-F1'
  )!;
  return { graph, breach, door };
}

describe('破拆口：规划、实际通行与空间', () => {
  it('经典户型的破拆口独立于门并保留两侧 offset', () => {
    const { graph, breach, door } = fixture();
    expect(breach).toMatchObject({ time: 5, risk: 0.28, sealed: true, aOffset: -1.8, bOffset: -1.8 });
    expect(door.id).not.toBe(breach.id);
    expect(door.sealed).toBe(false);

    const plan = buildFloorPlan(graph, 1)!;
    // sealed 时不出现在可行走平面，但几何端口仍可独立推导。
    expect(plan.byId['corridor-F1'].ports.some((port) => port.linkId === breach.id)).toBe(false);
    expect(doorPort(graph, breach)!.a.offset).toBe(-1.8);
    expect(doorPort(graph, breach)!.b.offset).toBe(-1.8);
  });

  it('未打开的 breach 可规划但不可实际通行；opened 后可以', () => {
    const { graph, breach } = fixture();
    const actor = createActor();
    expect(canPlanLink(breach, actor)).toBe(true);
    expect(canTraverse(breach, actor)).toBe(true);
    expect(canTraverse(breach, actor, new Set())).toBe(false);
    expect(takeLink(actor, breach, new Set())).toBe(false);

    const opened = new Set([breach.id]);
    expect(canTraverse(breach, actor, opened)).toBe(true);
    expect(takeLink(actor, breach, opened)).toBe(true);
    expect(actor.stamina).toBeLessThan(1);

    breach.blocked = true;
    expect(canPlanLink(breach, createActor())).toBe(false);
    expect(canTraverse(breach, createActor(), opened)).toBe(false);
  });

  it('findRoutes 不接收 opened，仍把封闭 breach 作为候选路线', () => {
    const { graph, breach } = fixture();
    const routes = findRoutes(graph, 'corridor-F1', 'room-202-F1', createActor(), 6);
    expect(routes.some((route) => route.steps.some((step) => step.id === breach.id))).toBe(true);

    const route = routes.find((item) => item.steps.some((step) => step.id === breach.id))!;
    const sealedTravel = travelRoute(graph, route, createActor(), 'corridor-F1', new Set());
    expect(sealedTravel.ok).toBe(false);
    expect(sealedTravel.failedLink?.id).toBe(breach.id);
    expect(sealedTravel.time).toBe(0);

    const openedTravel = travelRoute(
      graph,
      route,
      createActor(),
      'corridor-F1',
      new Set([breach.id])
    );
    expect(openedTravel.ok).toBe(true);
    expect(openedTravel.roomId).toBe('room-202-F1');
  });

  it('opened 后平面、寻路偏好和碰撞都使用破拆口，而不是普通门', () => {
    const { graph, breach, door } = fixture();
    breach.sealed = false;
    const plan = buildFloorPlan(graph, 1)!;
    const corridor = plan.byId['corridor-F1'];
    const target = plan.byId['room-202-F1'];
    const breachPort = corridor.ports.find((port) => port.linkId === breach.id)!;
    const doorPort = corridor.ports.find((port) => port.linkId === door.id)!;
    expect(breachPort).toBeTruthy();
    expect(breachPort.offset).toBe(-1.8);
    expect(doorPort.offset).not.toBe(breachPort.offset);

    const from = toGlobal(corridor, { x: 0, z: 0 });
    const to = toGlobal(target, { x: 0, z: 0 });
    const path = findFloorPath(plan, corridor.id, from, to, breach.id)!;
    expect(path.some((point) => point.linkId === breach.id)).toBe(true);
    expect(path.some((point) => point.linkId === door.id)).toBe(false);

    const near = toGlobal(corridor, { x: 2.5, z: breachPort.offset });
    const crossed = constrainOnFloor(
      corridor.id,
      { x: near.x + 1.2, z: near.z },
      plan,
      (id) => id === breach.id
    );
    expect(crossed.roomId).toBe('room-202-F1');

    const stillClosed = constrainOnFloor(
      corridor.id,
      { x: near.x + 1.2, z: near.z },
      plan,
      () => false
    );
    expect(stillClosed.roomId).toBe('corridor-F1');
  });

  it('sealed 破拆口本身不参与烟流，开启后增加该连接的输烟', () => {
    const { graph, breach } = fixture();
    const a = graph.rooms[breach.a].room;
    const b = graph.rooms[breach.b].room;
    for (const cell of a.cells) cell.smoke = 0.8;
    for (const cell of b.cells) cell.smoke = 0;

    const sealedGraph = structuredClone(graph);
    sealedGraph.links = sealedGraph.links.filter((link) => link.id !== breach.id);
    const sealedB = sealedGraph.rooms[breach.b].room;
    stepLinkSmoke(sealedGraph, 1);
    const withoutBreach = roomSummary(sealedB).smoke;

    stepLinkSmoke(graph, 1);
    expect(roomSummary(b).smoke).toBeCloseTo(withoutBreach, 10);

    breach.sealed = false;
    stepLinkSmoke(graph, 1);
    const openedB = roomSummary(b).smoke;
    expect(openedB).toBeGreaterThan(withoutBreach);
  });
});
