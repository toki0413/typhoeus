/**
 * U 型楼梯井的纯几何与行走高度：渲染和移动共用同一套尺寸。
 *
 * 每层两条并排梯段：
 * - 东梯段：南平台（本层地面）→ 北半平台，升高半层；
 * - 西梯段：北半平台 → 南平台（上一层地面），再升高半层。
 * 楼梯井里同一位置可能叠着上下几层梯段，行走时按当前脚底高度取最近的一层。
 */

export const SHAFT_LEVEL_H = 3;
export const SHAFT_LEVELS = 3;
/** 南侧平台中心：每层都在同一端进出。 */
export const SHAFT_ANCHOR_X = -1.8;
export const SHAFT_ANCHOR_Z = -2.4;
/** 两条并排梯段的中心 x。 */
export const EAST_LANE_X = -1.2;
export const WEST_LANE_X = -2.4;
export const LANE_WIDTH = 1.0;
export const LANE_MIN_X = -2.9;
export const LANE_MAX_X = -0.7;
export const EAST_FLOOR_MIN = -0.7;
export const FLIGHT_MIN_Z = -1.9;
export const FLIGHT_MAX_Z = 1.9;

const HALF_RISE = SHAFT_LEVEL_H / 2;
const FLIGHT_SPAN = FLIGHT_MAX_Z - FLIGHT_MIN_Z;

export type StairSurfaceKind =
  | 'eastFloor'
  | 'southLanding'
  | 'northLanding'
  | 'eastLane'
  | 'westLane';

export interface StairSurface {
  /** 世界脚底高度（米）。 */
  y: number;
  kind: StairSurfaceKind;
}

export interface StairMove {
  x: number;
  z: number;
  feetY: number;
  /** 是否跨层：+1 上一层，-1 下一层，0 本层。 */
  floorDelta: number;
  kind: StairSurfaceKind | null;
}

/** 某层在某点的所有可站立面（会叠着上下层）。 */
function surfacesAt(x: number, z: number, floor: number): StairSurface[] {
  const out: StairSurface[] = [];
  const inLanes = x >= LANE_MIN_X && x <= LANE_MAX_X;
  const inEastLane = x >= EAST_LANE_X - LANE_WIDTH / 2 && x <= EAST_LANE_X + LANE_WIDTH / 2;
  const inWestLane = x >= WEST_LANE_X - LANE_WIDTH / 2 && x <= WEST_LANE_X + LANE_WIDTH / 2;

  for (const level of [floor - 1, floor, floor + 1]) {
    const base = level * SHAFT_LEVEL_H;
    if (x >= EAST_FLOOR_MIN) {
      out.push({ y: base, kind: 'eastFloor' });
    }
    if (!inLanes) continue;
    if (z <= FLIGHT_MIN_Z) {
      out.push({ y: base, kind: 'southLanding' });
      continue;
    }
    if (z >= FLIGHT_MAX_Z) {
      out.push({ y: base + HALF_RISE, kind: 'northLanding' });
      continue;
    }
    if (inEastLane) {
      const t = (z - FLIGHT_MIN_Z) / FLIGHT_SPAN;
      out.push({ y: base + t * HALF_RISE, kind: 'eastLane' });
    } else if (inWestLane) {
      const t = (FLIGHT_MAX_Z - z) / FLIGHT_SPAN;
      out.push({ y: base + HALF_RISE + t * HALF_RISE, kind: 'westLane' });
    }
  }
  return out;
}

/** 按当前脚底高度取最近的梯段面；超出容差返回 null。 */
export function nearestStairSurface(
  x: number,
  z: number,
  floor: number,
  feetY: number,
  tolerance = 0.7
): StairSurface | null {
  let best: StairSurface | null = null;
  let bestDiff = Infinity;
  for (const surface of surfacesAt(x, z, floor)) {
    const diff = Math.abs(surface.y - feetY);
    if (diff <= tolerance && diff < bestDiff) {
      best = surface;
      bestDiff = diff;
    }
  }
  return best;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 楼梯井内的可行走范围：四周留出角色半径。 */
function clampStairPoint(point: { x: number; z: number }, radius: number): { x: number; z: number } {
  return {
    x: clamp(point.x, -3.0 + radius, 3.0 - radius),
    z: clamp(point.z, -3.0 + radius, 3.0 - radius),
  };
}

/**
 * 在楼梯井里移动一步：优先走完整目标，被梯段高差挡住时沿 x/z 滑动。
 * 返回落脚点和脚底高度；跨到另一层时 floorDelta 非 0。
 */
export function moveOnStairs(
  from: { x: number; z: number },
  to: { x: number; z: number },
  floor: number,
  feetY: number,
  radius = 0.26
): StairMove {
  const target = clampStairPoint(to, radius);
  const candidates: Array<{ x: number; z: number; surface: StairSurface }> = [];
  const tryPoint = (point: { x: number; z: number }): void => {
    const surface = nearestStairSurface(point.x, point.z, floor, feetY);
    if (surface) candidates.push({ ...point, surface });
  };
  tryPoint(target);
  tryPoint({ x: target.x, z: from.z });
  tryPoint({ x: from.x, z: target.z });

  if (candidates.length === 0) {
    return { x: from.x, z: from.z, feetY, floorDelta: 0, kind: null };
  }
  // 先保证朝目标实际推进；只有明显更远的绕行点才比较距离。
  // 否则小步靠近梯段入口时，原地候选会因高差更小而胜出，造成软锁。
  candidates.sort((a, b) => {
    const da = Math.hypot(a.x - target.x, a.z - target.z);
    const db = Math.hypot(b.x - target.x, b.z - target.z);
    const distanceDelta = da - db;
    if (Math.abs(distanceDelta) > 1e-6) return distanceDelta;
    return Math.abs(a.surface.y - feetY) - Math.abs(b.surface.y - feetY);
  });
  const chosen = candidates[0];
  const surfaceFloor = Math.round(chosen.surface.y / SHAFT_LEVEL_H);
  const onSouthLanding = chosen.surface.kind === 'southLanding';
  const floorDelta = onSouthLanding ? surfaceFloor - floor : 0;
  return {
    x: chosen.x,
    z: chosen.z,
    feetY: chosen.surface.y,
    floorDelta,
    kind: chosen.surface.kind,
  };
}

/** 南平台到房门的最后一段属于普通地面，不应被踏步边界夹住。 */
export function isStairExitApproach(
  from: { x: number; z: number },
  to: { x: number; z: number }
): boolean {
  return from.z <= FLIGHT_MIN_Z - 0.25
    && to.z < from.z - 0.01
    && Math.abs(to.x - from.x) <= Math.max(0.35, Math.abs(to.z - from.z) * 0.6);
}

/** 进入楼梯间时的默认脚底高度。 */
export function stairEntryFeetY(floor: number): number {
  return floor * SHAFT_LEVEL_H;
}
