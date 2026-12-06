import type { ActorState } from '../spatial/actor';
import type { BuildingGraph, RoomLink } from '../spatial/rooms';

/** score = time + risk * 20；findRoutes 返回结果按 score 非降排序。 */
export interface Route {
  steps: RoomLink[];
  time: number;
  risk: number;
  score: number;
}

/**
 * 路线规划阶段的通行资格。
 *
 * 尚未破开的 breach 仍可规划：它表示“到达现场后可以破拆”，不代表现在就能走。
 * opened 只在实际通行时检查，因此 findRoutes 不需要知道本局开了哪些口。
 */
export function canPlanLink(link: RoomLink, actor: ActorState): boolean {
  if (link.blocked) return false;
  if (link.kind === 'ladder') return actor.load < 0.7 && actor.stamina > 0.25;
  if (link.kind === 'window') return actor.load < 0.6;
  return true;
}

/**
 * 实际通过资格。opened 缺省表示不额外限制破拆，兼容旧的直接调用；
 * 传入集合时，breach 必须已经破拆并登记在集合中。
 */
export function canTraverse(
  link: RoomLink,
  actor: ActorState,
  opened?: ReadonlySet<string>
): boolean {
  if (!canPlanLink(link, actor)) return false;
  if (opened && link.kind === 'breach' && !opened.has(link.id)) {
    return false;
  }
  return true;
}

function dijkstra(
  graph: BuildingGraph,
  from: string,
  to: string,
  banned: Set<string>,
  actor: ActorState
): Route | null {
  const dist = new Map<string, number>([[from, 0]]);
  const prev = new Map<string, RoomLink>();
  const visited = new Set<string>();
  const queue: string[] = [from];

  while (queue.length) {
    queue.sort((a, b) => (dist.get(a) ?? Infinity) - (dist.get(b) ?? Infinity));
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    if (id === to) break;

    for (const link of graph.links) {
      if (banned.has(link.id)) continue;
      if (!canPlanLink(link, actor)) continue;

      const next = link.a === id ? link.b : link.b === id ? link.a : null;
      if (!next) continue;

      const cost = (dist.get(id) ?? Infinity) + link.time + link.risk * 20;
      if (cost < (dist.get(next) ?? Infinity)) {
        dist.set(next, cost);
        prev.set(next, link);
        queue.push(next);
      }
    }
  }

  if (!dist.has(to)) return null;

  const steps: RoomLink[] = [];
  let cursor = to;
  while (cursor !== from) {
    const link = prev.get(cursor);
    if (!link) return null;
    steps.unshift(link);
    cursor = link.a === cursor ? link.b : link.a;
  }

  const time = steps.reduce((sum, l) => sum + l.time, 0);
  const risk = steps.reduce((sum, l) => sum + l.risk, 0);
  return { steps, time, risk, score: time + risk * 20 };
}

const MAX_BAN_SETS = 200;
const MAX_CANDIDATES = 32;

function banKey(banned: Set<string>): string {
  return [...banned].sort().join(',');
}

export function findRoutes(
  graph: BuildingGraph,
  from: string,
  to: string,
  actor: ActorState,
  limit = 3
): Route[] {
  const found: Route[] = [];
  const seen = new Set<string>();
  const seenBans = new Set<string>();
  const bans: Set<string>[] = [new Set()];

  while (bans.length && seenBans.size < MAX_BAN_SETS && found.length < MAX_CANDIDATES) {
    const banned = bans.shift()!;
    const key = banKey(banned);
    if (seenBans.has(key)) continue;
    seenBans.add(key);

    const route = dijkstra(graph, from, to, banned, actor);
    if (!route) continue;

    const routeKey = route.steps.map((step) => step.id).join('>');
    if (!seen.has(routeKey)) {
      seen.add(routeKey);
      found.push(route);
    }

    for (const step of route.steps) {
      const next = new Set(banned);
      next.add(step.id);
      bans.push(next);
    }
  }

  found.sort((a, b) => a.score - b.score);
  return found.slice(0, limit);
}
