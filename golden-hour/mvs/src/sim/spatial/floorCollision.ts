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

interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const SOFA = { minX: 0.68, maxX: 2.43, minZ: 1.25, maxZ: 2.19 };
const TABLE = { minX: 0.82, maxX: 2.08, minZ: 0.28, maxZ: 1.02 };
const BED = { minX: 0.5, maxX: 2.4, minZ: -2.5, maxZ: -0.28 };
const CABINET = { minX: -0.48, maxX: 0.28, minZ: -2.51, maxZ: -1.79 };
const KITCHEN_COUNTER = { minX: -0.62, maxX: 2.22, minZ: -2.68, maxZ: -1.82 };
const STUDY_DESK = { minX: -2.13, maxX: -0.37, minZ: -2.2, maxZ: -1.4 };
const STUDY_CHAIR = { minX: -1.52, maxX: -0.98, minZ: -1.22, maxZ: -0.68 };
const DRUM = { x: -1.45, z: 1.05, r: 0.26 };

/** 与 floorWorld.addFurniture 的位置和外形保持一致（房间局部坐标）。 */
function furnitureForRoom(roomId: string): BoxCollider[] {
  // 鞋架在渲染中是低遮挡装饰，不参与碰撞，避免堵住门口与破拆口。
  const boxes: BoxCollider[] = [];
  if (roomId.includes('201') || roomId.includes('205')) {
    boxes.push(BED, CABINET);
  } else {
    boxes.push(SOFA, TABLE);
  }
  if (roomId.includes('203')) boxes.push(KITCHEN_COUNTER);
  if (roomId.includes('204')) boxes.push(STUDY_DESK, STUDY_CHAIR);
  return boxes;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function pushOutBox(point: Point2, box: BoxCollider, radius: number): Point2 {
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
  radius: number,
  isOpen: (linkId: string) => boolean
): DoorPort | null {
  let best: DoorPort | null = null;
  let bestDistance = Infinity;
  for (const port of room.ports) {
    if (port.side !== side) continue;
    if (port.kind !== 'door' && port.kind !== 'breach') continue;
    if (!isOpen(port.linkId)) continue;
    // 门框净宽扣除角色半径；旧实现固定 0.46，宽门/窄门都用同一余量，
    // 会让角色中心在偏离门洞时仍穿到墙的另一侧。
    const passHalf = Math.max(0.16, port.width / 2 - radius - 0.035);
    const distance = Math.abs(along - port.offset);
    if (distance > passHalf || distance >= bestDistance) continue;
    best = port;
    bestDistance = distance;
  }
  return best;
}

export function constrainOnFloor(
  fromRoomId: string,
  world: Point2,
  plan: FloorPlan,
  isOpen: (linkId: string) => boolean,
  opts: { radius?: number; thresholdDepth?: number; previous?: Point2 } = {}
): { point: Point2; roomId: string } {
  const radius = opts.radius ?? 0.26;
  const depth = opts.thresholdDepth ?? THRESHOLD_DEPTH;
  const room = plan.byId[fromRoomId] ?? plan.rooms[0];
  const local = toLocal(room, world);
  const previous = opts.previous ? toLocal(room, opts.previous) : local;

  // 同时检查上一位置：跨门的一帧不能因为目标点已经越过墙，就丢失门洞约束。
  // 只在当前/上一位置至少有一个对齐门洞时放行，斜向撞墙仍会被夹住并沿墙滑动。
  const eastPort = openPortAt(room, 'east', local.z, radius, isOpen)
    ?? (previous.x > WALL_INNER - 0.4
      ? openPortAt(room, 'east', previous.z, radius, isOpen)
      : null);
  const westPort = openPortAt(room, 'west', local.z, radius, isOpen)
    ?? (previous.x < -WALL_INNER + 0.4
      ? openPortAt(room, 'west', previous.z, radius, isOpen)
      : null);
  const northPort = openPortAt(room, 'north', local.x, radius, isOpen)
    ?? (previous.z > WALL_INNER - 0.4
      ? openPortAt(room, 'north', previous.x, radius, isOpen)
      : null);
  const southPort = openPortAt(room, 'south', local.x, radius, isOpen)
    ?? (previous.z < -WALL_INNER + 0.4
      ? openPortAt(room, 'south', previous.x, radius, isOpen)
      : null);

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

  // 门洞内的横向位置也必须受限。只放宽墙的法向轴会让角色在穿越时
  // 沿墙滑到门框外；按当前使用的门洞夹住切向坐标。
  const crossingEast = eastPort !== null && local.x > WALL_INNER - 0.08;
  const crossingWest = westPort !== null && local.x < -WALL_INNER + 0.08;
  if (crossingEast || crossingWest) {
    const port = eastPort ?? westPort!;
    const passHalf = Math.max(0.16, port.width / 2 - radius - 0.035);
    z = clamp(z, port.offset - passHalf, port.offset + passHalf);
  }
  const crossingNorth = northPort !== null && local.z > WALL_INNER - 0.08;
  const crossingSouth = southPort !== null && local.z < -WALL_INNER + 0.08;
  if (crossingNorth || crossingSouth) {
    const port = northPort ?? southPort!;
    const passHalf = Math.max(0.16, port.width / 2 - radius - 0.035);
    x = clamp(x, port.offset - passHalf, port.offset + passHalf);
  }

  if (room.kind === 'room') {
    const boxes = furnitureForRoom(room.id);
    for (let i = 0; i < 2; i++) {
      for (const box of boxes) ({ x, z } = pushOutBox({ x, z }, box, radius));
      if (!room.id.includes('201') && !room.id.includes('203') && !room.id.includes('204') && !room.id.includes('205')) {
        ({ x, z } = pushOutCircle({ x, z }, DRUM, DRUM.r + radius));
      }
    }
  }

  const point = { x: room.center.x + x, z: room.center.z + z };
  const next = roomAt(plan, point.x, point.z);
  return { point, roomId: next?.id ?? room.id };
}
