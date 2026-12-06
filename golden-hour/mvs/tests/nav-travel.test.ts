import { describe, it, expect } from 'vitest';
import { createBuilding } from '../src/sim/spatial/rooms';
import { createActor } from '../src/sim/spatial/actor';
import { createBuildingScenario, stepScenario } from '../src/sim/spatial/scene';
import { findRoutes } from '../src/sim/nav/graph';
import { advanceTransitActor, preflightRoute, travelRoute } from '../src/sim/nav/travel';
import { linkStaminaCost } from '../src/sim/nav/movement';
import { FIXED_DT } from '../src/sim/spatial/spread';

describe('路线结算', () => {
  it('成功走完路线并到达目标房间', () => {
    const graph = createBuilding();
    const actor = createActor();
    const routes = findRoutes(graph, 'entrance', 'room-202-F1', actor, 3);
    const result = travelRoute(graph, routes[0], actor, 'entrance');
    expect(result.ok).toBe(true);
    expect(result.roomId).toBe('room-202-F1');
    expect(result.time).toBe(routes[0].time);
    expect(actor.stamina).toBeLessThan(1);
  });

  it('路线后段不可通过时预检失败且不扣体力', () => {
    const graph = createBuilding();
    const actor = createActor();
    const routes = findRoutes(graph, 'entrance', 'room-202-F1', actor, 3);
    const ladderRoute = routes.find((r) => r.steps.some((s) => s.kind === 'ladder'))!;
    actor.load = 0.9;
    const before = actor.stamina;
    const result = travelRoute(graph, ladderRoute, actor, 'entrance');
    expect(result.ok).toBe(false);
    expect(actor.stamina).toBe(before);
  });

  it('preflightRoute 用预算后的体力检查梯子，失败时不修改演员', () => {
    const graph = createBuilding();
    const actor = createActor();
    const route = findRoutes(graph, 'entrance', 'room-202-F1', actor, 3).find((item) =>
      item.steps.some((step) => step.kind === 'ladder')
    )!;
    expect(preflightRoute(route, actor)).toBeNull();

    actor.stamina = 0.2;
    const before = actor.stamina;
    const failed = preflightRoute(route, actor);
    expect(failed?.kind).toBe('ladder');
    expect(route.steps).toContain(failed);
    expect(actor.stamina).toBe(before);
  });

  it('advanceTransitActor 消耗移动空气但不重复扣体力', () => {
    const def = createBuildingScenario();
    const actor = createActor();
    actor.masked = true;
    actor.stamina = 0.73;
    const airBefore = actor.air;
    const staminaBefore = actor.stamina;

    advanceTransitActor(actor, def.building.rooms['entrance'].room, FIXED_DT);
    expect(actor.air).toBeLessThan(airBefore);
    expect(actor.stamina).toBe(staminaBefore);
  });

  it('travelRoute 逐 tick 消耗空气，且体力只按连接结算一次', () => {
    const graph = createBuilding();
    const actor = createActor();
    actor.masked = true;
    const stair = graph.links.find((link) => link.kind === 'stair')!;
    const route = {
      steps: [stair],
      time: stair.time,
      risk: stair.risk,
      score: stair.time + stair.risk * 20,
    };
    const staminaAfterLink = 1 - linkStaminaCost(stair, actor);
    const airBefore = actor.air;

    const result = travelRoute(graph, route, actor, 'stair-F0');
    expect(result.ok).toBe(true);
    expect(actor.stamina).toBeCloseTo(staminaAfterLink, 10);
    expect(actor.air).toBeLessThan(airBefore);
    const ticks = Math.max(1, Math.round(stair.time / FIXED_DT));
    expect(airBefore - actor.air).toBeCloseTo(ticks * FIXED_DT * 1.5 / 120, 8);
  });

  it('经过有烟的房间会累积暴露', () => {
    const def = createBuildingScenario();
    for (let i = 0; i < 300; i++) stepScenario(def, 0.1);
    const actor = createActor();
    const routes = findRoutes(def.building, 'entrance', 'room-202-F1', actor, 3);
    const result = travelRoute(def.building, routes[0], actor, 'entrance');
    expect(result.ok).toBe(true);
    expect(actor.exposure.smoke).toBeGreaterThan(0);
  });
});
