import { FIXED_DT } from '../spatial/spread';
import { stepActor, type ActorState } from '../spatial/actor';
import type { RoomState } from '../spatial/fields';
import type { BuildingGraph, RoomLink } from '../spatial/rooms';
import { canPlanLink, type Route } from './graph';
import { linkStaminaCost, takeLink } from './movement';

export interface TravelResult {
  ok: boolean;
  roomId: string;
  time: number;
  failedLink: RoomLink | null;
}

/**
 * 规划/快进前的整路线体力预检。
 *
 * 这里刻意使用 canPlanLink：未打开的 breach 仍允许规划，实际通过时再由
 * takeLink 检查 opened。返回第一个不可行连接；全部可行时返回 null。
 */
export function preflightRoute(route: Route, actor: ActorState): RoomLink | null;
export function preflightRoute(
  graph: BuildingGraph,
  route: Route,
  actor: ActorState
): RoomLink | null;
export function preflightRoute(
  routeOrGraph: Route | BuildingGraph,
  actorOrRoute: ActorState | Route,
  maybeActor?: ActorState
): RoomLink | null {
  const route =
    maybeActor && 'steps' in actorOrRoute ? actorOrRoute : (routeOrGraph as Route);
  const actor = maybeActor ?? (actorOrRoute as ActorState);
  let projected = actor.stamina;
  for (const step of route.steps) {
    if (!canPlanLink(step, { ...actor, stamina: projected })) return step;
    projected = Math.max(0, projected - linkStaminaCost(step, actor));
  }
  return null;
}

/**
 * 路线快进中的演员推进：移动姿态会加快耗气并累积烟热，但体力已在
 * takeLink 中按连接一次性结算，因此这里恢复 stepActor 扣掉的体力，避免重复扣除。
 */
export function advanceTransitActor(
  actor: ActorState,
  room: RoomState,
  dt: number
): void {
  const stamina = actor.stamina;
  stepActor(actor, room, dt, true);
  actor.stamina = stamina;
}

/**
 * 先预检整条路线，再逐段结算体力与暴露。
 * 每段把玩家放在房间入口锚点，用 stepActor 按该房间的实际格值累积暴露。
 * 不推进火灾时钟（由调用方推进）。
 */
export function travelRoute(
  graph: BuildingGraph,
  route: Route,
  actor: ActorState,
  fromRoom: string,
  opened?: ReadonlySet<string>
): TravelResult {
  const preflightFailed = preflightRoute(route, actor);
  if (preflightFailed) {
    return { ok: false, roomId: fromRoom, time: 0, failedLink: preflightFailed };
  }

  let room = fromRoom;
  let time = 0;

  for (const step of route.steps) {
    if (!takeLink(actor, step, opened)) {
      return { ok: false, roomId: room, time, failedLink: step };
    }
    room = step.a === room ? step.b : step.a;

    const node = graph.rooms[room];
    if (node) {
      actor.x = 0;
      actor.z = 0;
      const ticks = Math.max(1, Math.round(step.time / FIXED_DT));
      for (let i = 0; i < ticks; i++) {
        advanceTransitActor(actor, node.room, FIXED_DT);
      }
    }

    time += step.time;
  }

  return { ok: true, roomId: room, time, failedLink: null };
}
