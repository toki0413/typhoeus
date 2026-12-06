import {
  EAST_LANE_X,
  FLIGHT_MAX_Z,
  FLIGHT_MIN_Z,
  SHAFT_ANCHOR_X,
  SHAFT_ANCHOR_Z,
  WEST_LANE_X,
} from '../spatial/stairGeometry';

export type StairDirection = 'up' | 'down';

export interface StairWalkPoint {
  x: number;
  z: number;
}

export interface StairWalkPlan extends Array<StairWalkPoint> {
  direction: StairDirection;
  /** +1 上行，-1 下行。 */
  floorDelta: 1 | -1;
  /** 以下别名指向同一组连续路径点，便于调用方按既有命名接入。 */
  readonly points: StairWalkPoint[];
  readonly waypoints: StairWalkPoint[];
  readonly path: StairWalkPoint[];
  readonly steps: StairWalkPoint[];
}

const NORTH_Z = 2.35;
const ENTRY_Z = -1.75;
const Z_STEP = 0.32;

function pushZ(points: StairWalkPoint[], x: number, from: number, to: number): void {
  const distance = to - from;
  const count = Math.max(1, Math.ceil(Math.abs(distance) / Z_STEP));
  for (let i = 1; i <= count; i++) {
    const z = from + (distance * i) / count;
    points.push({ x, z });
  }
}

function normalizeDirection(direction: StairDirection | 1 | -1 | 'ascend' | 'descend'): StairDirection {
  if (direction === 'down' || direction === -1 || direction === 'descend') return 'down';
  return 'up';
}

/**
 * 生成 U 型楼梯从南侧锚点出发、到另一层同一锚点结束的连续路径。
 *
 * 上行：东梯 → 北平台 → 西梯 → 南平台；下行：西梯 → 北平台 → 东梯 → 南平台。
 * z 方向按小步长离散，保证 moveOnStairs 每一步都能在高差容差内取到下一段面。
 */
export function planStairWalk(
  direction: StairDirection | 1 | -1 | 'ascend' | 'descend'
): StairWalkPlan {
  const dir = normalizeDirection(direction);
  const up = dir === 'up';
  const firstLane = up ? EAST_LANE_X : WEST_LANE_X;
  const secondLane = up ? WEST_LANE_X : EAST_LANE_X;
  const points: StairWalkPoint[] = [{ x: SHAFT_ANCHOR_X, z: SHAFT_ANCHOR_Z }];

  // 先在本层南平台对准第一条梯段。
  points.push({ x: firstLane, z: SHAFT_ANCHOR_Z });
  pushZ(points, firstLane, SHAFT_ANCHOR_Z, ENTRY_Z);

  // 从 z=-1.75 的梯段入口继续向北；FLIGHT_MAX_Z 之后是平的北平台。
  pushZ(points, firstLane, ENTRY_Z, FLIGHT_MAX_Z);
  pushZ(points, firstLane, FLIGHT_MAX_Z, NORTH_Z);

  // 北平台横移到另一条梯段。
  points.push({ x: secondLane, z: NORTH_Z });

  if (up) {
    // 西梯继续升高并回到上一层南平台。
    pushZ(points, secondLane, NORTH_Z, FLIGHT_MAX_Z);
    pushZ(points, secondLane, FLIGHT_MAX_Z, FLIGHT_MIN_Z);
    pushZ(points, secondLane, FLIGHT_MIN_Z, SHAFT_ANCHOR_Z);
  } else {
    // 东梯向下回到下一层南平台。
    pushZ(points, secondLane, NORTH_Z, FLIGHT_MAX_Z);
    pushZ(points, secondLane, FLIGHT_MAX_Z, FLIGHT_MIN_Z);
    pushZ(points, secondLane, FLIGHT_MIN_Z, SHAFT_ANCHOR_Z);
  }

  // 南平台回到统一锚点；这一步之后 floorDelta 已由 moveOnStairs 给出。
  points.push({ x: SHAFT_ANCHOR_X, z: SHAFT_ANCHOR_Z });

  const plan = points as StairWalkPlan;
  Object.defineProperties(plan, {
    direction: { value: dir, enumerable: false },
    floorDelta: { value: up ? 1 : -1, enumerable: false },
    points: { get: () => points, enumerable: false },
    waypoints: { get: () => points, enumerable: false },
    path: { get: () => points, enumerable: false },
    steps: { get: () => points, enumerable: false },
  });
  return plan;
}
