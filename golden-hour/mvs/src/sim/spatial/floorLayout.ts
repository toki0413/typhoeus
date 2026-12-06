/**
 * 楼层平面：把建筑图推导成可渲染、可行走的同层布局。
 *
 * 纯函数，无 DOM / three / 随机数；房间仍是 6×6 的 RoomState，
 * 这里只计算中心、共享墙上的门洞位置与邻接关系。
 */

import type { BuildingGraph, LinkKind, RoomBounds, RoomLink } from './rooms';

export type Side = 'north' | 'south' | 'east' | 'west';
export type RoomKind = 'room' | 'corridor' | 'stair';

export interface Point2 {
  x: number;
  z: number;
}

export interface DoorPort {
  linkId: string;
  kind: LinkKind;
  side: Side;
  /** 门洞中心相对房间中心的偏移（沿共享墙方向）。 */
  offset: number;
  width: number;
  to: string;
}

export interface RoomPlan {
  id: string;
  floor: number;
  bounds: RoomBounds;
  center: Point2;
  kind: RoomKind;
  ports: DoorPort[];
}

export interface FloorPlan {
  floor: number;
  rooms: RoomPlan[];
  byId: Record<string, RoomPlan>;
  links: RoomLink[];
}

/** 共享墙允许的门洞最小宽度（米）。 */
export const MIN_PORT_WIDTH = 0.9;
/** 标准门洞宽度（米）。 */
export const PORT_WIDTH = 1.2;

const EPS = 0.05;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function roomCenter(node: { bounds: RoomBounds }): Point2 {
  return {
    x: node.bounds.x + node.bounds.w / 2,
    z: node.bounds.z + node.bounds.d / 2,
  };
}

export function roomKind(id: string): RoomKind {
  if (id.startsWith('stair')) return 'stair';
  if (id.startsWith('corridor') || id.startsWith('lobby') || id.startsWith('hall')) {
    return 'corridor';
  }
  return 'room';
}

/** a 房间朝向 b 的共享边方向；不共边返回 null。 */
export function adjacentSide(a: RoomBounds, b: RoomBounds): Side | null {
  const overlapZ =
    Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z);
  const overlapX =
    Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);

  if (overlapZ > MIN_PORT_WIDTH) {
    if (Math.abs(a.x + a.w - b.x) < EPS) return 'east';
    if (Math.abs(b.x + b.w - a.x) < EPS) return 'west';
  }
  if (overlapX > MIN_PORT_WIDTH) {
    if (Math.abs(a.z + a.d - b.z) < EPS) return 'north';
    if (Math.abs(b.z + b.d - a.z) < EPS) return 'south';
  }
  return null;
}

/** 共享边的重叠段长度。 */
function overlapLength(a: RoomBounds, b: RoomBounds, side: Side): number {
  if (side === 'east' || side === 'west') {
    return Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z);
  }
  return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
}

/** 门洞在房间本地坐标里的中心偏移。 */
function portOffset(a: RoomBounds, b: RoomBounds, side: Side): number {
  if (side === 'east' || side === 'west') {
    const low = Math.max(a.z, b.z);
    const high = Math.min(a.z + a.d, b.z + b.d);
    return (low + high) / 2 - (a.z + a.d / 2);
  }
  const low = Math.max(a.x, b.x);
  const high = Math.min(a.x + a.w, b.x + b.w);
  return (low + high) / 2 - (a.x + a.w / 2);
}

export function doorPort(
  graph: BuildingGraph,
  link: RoomLink
): { a: DoorPort; b: DoorPort } | null {
  const ra = graph.rooms[link.a];
  const rb = graph.rooms[link.b];
  if (!ra || !rb) return null;
  const side = adjacentSide(ra.bounds, rb.bounds);
  if (!side) return null;
  const overlap = overlapLength(ra.bounds, rb.bounds, side);
  if (overlap < MIN_PORT_WIDTH) return null;
  const width = Math.min(PORT_WIDTH, overlap * 0.8);
  const opposite: Record<Side, Side> = {
    north: 'south',
    south: 'north',
    east: 'west',
    west: 'east',
  };
  return {
    a: {
      linkId: link.id,
      kind: link.kind,
      side,
      offset: link.aOffset ?? portOffset(ra.bounds, rb.bounds, side),
      width,
      to: link.b,
    },
    b: {
      linkId: link.id,
      kind: link.kind,
      side: opposite[side],
      offset: link.bOffset ?? portOffset(rb.bounds, ra.bounds, opposite[side]),
      width,
      to: link.a,
    },
  };
}

/** 构建某层平面；同层 door/window/breach 连接必须共边，否则返回 null。 */
export function buildFloorPlan(graph: BuildingGraph, floor: number): FloorPlan | null {
  const nodes = Object.values(graph.rooms).filter((node) => node.floor === floor);
  if (nodes.length === 0) return null;

  const byId: Record<string, RoomPlan> = {};
  for (const node of nodes) {
    byId[node.id] = {
      id: node.id,
      floor,
      bounds: node.bounds,
      center: roomCenter(node),
      kind: roomKind(node.id),
      ports: [],
    };
  }

  const links = graph.links.filter((link) => {
    const a = graph.rooms[link.a];
    const b = graph.rooms[link.b];
    return a && b && a.floor === floor && b.floor === floor;
  });

  for (const link of links) {
    if (link.blocked || link.sealed) continue;
    if (link.kind !== 'door' && link.kind !== 'window' && link.kind !== 'breach') continue;
    const ports = doorPort(graph, link);
    if (!ports) return null;
    byId[link.a].ports.push(ports.a);
    byId[link.b].ports.push(ports.b);
  }

  const plan: FloorPlan = { floor, rooms: nodes.map((node) => byId[node.id]), byId, links };
  return validateFloorPlan(plan).length === 0 ? plan : null;
}

/** 返回平面错误列表；空数组表示可用。 */
export function validateFloorPlan(plan: FloorPlan): string[] {
  const errors: string[] = [];
  for (const room of plan.rooms) {
    const perSide: Record<Side, number> = { north: 0, south: 0, east: 0, west: 0 };
    for (const port of room.ports) {
      perSide[port.side] += 1;
      if (port.width < MIN_PORT_WIDTH) {
        errors.push(`${room.id} 的 ${port.side} 门洞过窄`);
      }
      const target = plan.byId[port.to];
      if (!target) errors.push(`${room.id} 的门通向不存在的房间 ${port.to}`);
    }
    for (const side of Object.keys(perSide) as Side[]) {
      if (perSide[side] > 2) errors.push(`${room.id} 的 ${side} 墙门洞超过 2 个`);
    }
  }
  return errors;
}

export function roomAt(plan: FloorPlan, wx: number, wz: number): RoomPlan | null {
  for (const room of plan.rooms) {
    const b = room.bounds;
    if (wx >= b.x - EPS && wx <= b.x + b.w + EPS && wz >= b.z - EPS && wz <= b.z + b.d + EPS) {
      return room;
    }
  }
  return null;
}

export function toGlobal(room: RoomPlan, local: Point2): Point2 {
  return { x: room.center.x + local.x, z: room.center.z + local.z };
}

export function toLocal(room: RoomPlan, world: Point2): Point2 {
  return { x: world.x - room.center.x, z: world.z - room.center.z };
}

/** 从门洞内侧进入房间的落点（本地坐标）。 */
export function entryPoint(room: RoomPlan, port: DoorPort, inset = 1.1): Point2 {
  const halfW = room.bounds.w / 2;
  const halfD = room.bounds.d / 2;
  if (port.side === 'west') return { x: -halfW + inset, z: port.offset };
  if (port.side === 'east') return { x: halfW - inset, z: port.offset };
  if (port.side === 'south') return { x: port.offset, z: -halfD + inset };
  return { x: port.offset, z: halfD - inset };
}

/** 把全局点夹回平面内（用于兜底，不作为精确碰撞）。 */
export function clampToFloor(plan: FloorPlan, world: Point2): Point2 {
  let best: Point2 = world;
  let bestDistance = Infinity;
  for (const room of plan.rooms) {
    const b = room.bounds;
    const point = {
      x: clamp(world.x, b.x + 0.3, b.x + b.w - 0.3),
      z: clamp(world.z, b.z + 0.3, b.z + b.d - 0.3),
    };
    const distance = Math.hypot(point.x - world.x, point.z - world.z);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = point;
    }
  }
  return best;
}
