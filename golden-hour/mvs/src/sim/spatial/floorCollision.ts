/**
 * 楼层级碰撞：在当前房间的墙体/门洞范围内移动，并判断是否跨入邻房。
 *
 * 纯函数，无 DOM / three / 随机数；供建筑入口的全局移动使用。
 */

import type { DoorPort, FloorPlan, Point2, RoomPlan } from './floorLayout';
import { roomAt, toLocal } from './floorLayout';

export const ROOM_HALF = 3;
export const WALL_INNER = 2.94;
/** 门洞可通过的半宽；比“门框内净宽减半径”略宽，避免擦着门框卡住。 */
export const GAP_PASS_HALF = 0.46;
export const THRESHOLD_DEPTH = 0.9;

const SOFA = { minX: 0.9, maxX: 2.4, minZ: 1.1, maxZ: 2.5 };
const DRUM = { x: -1.45, z: 1.05, r: 0.26 };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function pushOutBox(point: Point2, box: typeof SOFA, radius: number): Point2 {
  const minX = box.minX - radius;
  const maxX = box.maxX + radius;
  const minZ = box.minZ - radius;
  const maxZ = box.maxZ + radius;
  if (point.x <= minX || point.x >= maxX || point.z <= minZ || point.z >= maxZ) {
    return point;
  }
  const left = point.x - minX;
  const right = maxX - point.x;
  const back = point.z - minZ;
  const front = maxZ - point.z;
  const min = Math.min(left, right, back, front);
  if (min === left) return { x: minX, z: point.z };
  if (min === right) return { x: maxX, z: point.z };
  if (min === back) return { x: point.x, z: minZ };
  return { x: point.x, z: maxZ };
}

function pushOutCircle(point: Point2, circle: { x: number; z: number }, radius: number): Point2 {
  const dx = point.x - circle.x;
  const dz = point.z - circle.z;
  const distance = Math.hypot(dx, dz);
  if (distance >= radius) return point;
  if (distance < 1e-4) return { x: circle.x + radius, z: circle.z };
  const scale = radius / distance;
  return { x: circle.x + dx * scale, z: circle.z + dz * scale };
}

/** 该侧是否有一个已打开门洞，且当前点正对着门洞。 */
function openPortAt(
  room: RoomPlan,
  side: DoorPort['side'],
  along: number,
  isOpen: (linkId: string) => boolean
): DoorPort | null {
  for (const port of room.ports) {
    if (port.side !== side) continue;
    if (port.kind !== 'door' && port.kind !== 'breach') continue;
    if (!isOpen(port.linkId)) continue;
    if (Math.abs(along - port.offset) <= GAP_PASS_HALF) return port;
  }
  return null;
}

export function constrainOnFloor(
  fromRoomId: string,
  world: Point2,
  plan: FloorPlan,
  isOpen: (linkId: string) => boolean,
  opts: { radius?: number; thresholdDepth?: number } = {}
): { point: Point2; roomId: string } {
  const radius = opts.radius ?? 0.26;
  const depth = opts.thresholdDepth ?? THRESHOLD_DEPTH;
  const room = plan.byId[fromRoomId] ?? plan.rooms[0];
  const local = toLocal(room, world);

  const eastPort = openPortAt(room, 'east', local.z, isOpen);
  const westPort = openPortAt(room, 'west', local.z, isOpen);
  const northPort = openPortAt(room, 'north', local.x, isOpen);
  const southPort = openPortAt(room, 'south', local.x, isOpen);

  let x = clamp(
    local.x,
    westPort ? -WALL_INNER - depth : -WALL_INNER + radius,
    eastPort ? WALL_INNER + depth : WALL_INNER - radius
  );
  let z = clamp(
    local.z,
    southPort ? -WALL_INNER - depth : -WALL_INNER + radius,
    northPort ? WALL_INNER + depth : WALL_INNER - radius
  );

  if (room.kind === 'stair') {
    // 楼梯井西侧是踏步井口：只能按 E 上下楼，不能直接走进去。
    if (x < -1.55 && Math.abs(z) < 2.4) x = -1.55;
  } else if (room.kind === 'room') {
    for (let i = 0; i < 2; i++) {
      ({ x, z } = pushOutBox({ x, z }, SOFA, radius));
      ({ x, z } = pushOutCircle({ x, z }, DRUM, DRUM.r + radius));
    }
  }

  const point = { x: room.center.x + x, z: room.center.z + z };
  const next = roomAt(plan, point.x, point.z);
  return { point, roomId: next?.id ?? room.id };
}
