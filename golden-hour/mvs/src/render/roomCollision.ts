/**
 * 房间内的碰撞约束：墙体、门/窗洞口、家具与楼梯。
 *
 * 纯函数，不依赖 DOM / three / 模拟状态，便于单元测试。
 * 3D 视图在角色移动后调用，保证角色贴墙停住、从门洞通过、不穿沙发和楼梯。
 */

export interface Point2 {
  x: number;
  z: number;
}

export interface CollisionOptions {
  /** 西门是否打开且允许跨过门槛 */
  doorOpen: boolean;
  /** 东窗是否打开且允许跨过 */
  windowOpen: boolean;
  /** 西北角是否摆着楼梯 */
  stairs: boolean;
  /** 角色碰撞半径，默认 0.26m */
  radius?: number;
}

export const ROOM_HALF = 3;
/** 墙厚 0.12m，内表面在 ±2.94。 */
export const WALL_INNER = 2.94;
/** 门/窗洞口总宽 1.2m，角色中心可通行的半宽。 */
export const GAP_PASS_HALF = 0.34;
/** 允许跨过门槛的深度，用于触发房间切换。 */
export const THRESHOLD_DEPTH = 0.9;

/** 沙发与油桶的占地，与 thirdPersonView 的家具一致（沙发避开四边门洞）。 */
const SOFA = { minX: 0.9, maxX: 2.4, minZ: 1.1, maxZ: 2.5 };
const DRUM = { x: -1.45, z: 1.05, r: 0.26 };
const STAIRS = { minX: -2.95, maxX: -1.9, minZ: 0.8, maxZ: 2.85 };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 把点推出轴对齐矩形（已按半径扩张）。 */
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

/** 把点推出圆形障碍。 */
function pushOutCircle(
  point: Point2,
  circle: { x: number; z: number },
  radius: number
): Point2 {
  const dx = point.x - circle.x;
  const dz = point.z - circle.z;
  const distance = Math.hypot(dx, dz);
  if (distance >= radius) return point;
  if (distance < 1e-4) return { x: circle.x + radius, z: circle.z };
  const scale = radius / distance;
  return { x: circle.x + dx * scale, z: circle.z + dz * scale };
}

export function constrainToRoom(point: Point2, options: CollisionOptions): Point2 {
  const radius = options.radius ?? 0.26;
  const inLane = Math.abs(point.z) < GAP_PASS_HALF;
  const westOpen = options.doorOpen && inLane;
  const eastOpen = options.windowOpen && inLane;

  let x = clamp(
    point.x,
    westOpen ? -ROOM_HALF - THRESHOLD_DEPTH : -WALL_INNER + radius,
    eastOpen ? ROOM_HALF + THRESHOLD_DEPTH : WALL_INNER - radius
  );
  let z = clamp(point.z, -WALL_INNER + radius, WALL_INNER - radius);

  // 家具阻挡：迭代两次，避免推出一个障碍后又被另一个挡住。
  for (let i = 0; i < 2; i++) {
    ({ x, z } = pushOutBox({ x, z }, SOFA, radius));
    ({ x, z } = pushOutCircle({ x, z }, DRUM, DRUM.r + radius));
    if (options.stairs) ({ x, z } = pushOutBox({ x, z }, STAIRS, radius));
  }

  return { x, z };
}
