/**
 * 3D 场景直接动作的纯逻辑：持续喷射节流、最近可救居民和救援进度。
 * 不依赖 DOM、three 或随机数；输入与渲染层只负责采集和表现。
 */

export type SceneTool = 'hose' | 'extinguisher';

export interface SceneResident {
  id: string;
  x: number;
  z: number;
  mood: string;
  health: number;
  dead: boolean;
  rescued: boolean;
  escorted: boolean;
  hidden: boolean;
  /** 躲藏者只有被搜到后才可交互，由调用方根据距离判定。 */
  discovered?: boolean;
}

export interface RescueTarget {
  id: string;
  verb: 'lead' | 'carry';
  distance: number;
}

/** 与居民交互的距离；略大于模拟层 reach，避免提示出现后仍差一小步。 */
export const SCENE_RESCUE_REACH = 1.35;
/** 救援动作时长，与原面板 rescueResident/escortResident 的时间成本一致。 */
export const SCENE_RESCUE_SECONDS = { lead: 3, carry: 4 } as const;

/** 持续喷射的结算频率；每次只作用一个小格，避免一次范围伤害过大。 */
export const SPRAY_TICK_SECONDS = 0.12;
export const SPRAY_CHARGE_PER_SECOND = 0.02;
export const SPRAY_AMOUNT_PER_TICK = 0.034;

/** 每 tick 对最近火源使用半径 1，只压制附近一小片。 */
export const SPRAY_RADIUS = 1;

export interface FireCellLike {
  x: number;
  y: number;
  fire: number;
}

export interface WorldPoint {
  x: number;
  z: number;
}

/**
 * 软瞄准：优先角色朝向约 ±75° 内的火；贴身火允许大角度，避免被墙挡住时无法自救。
 * 不再从全房间随机选一个“最远/最大”的火。
 */
export function selectSprayTarget(
  cells: readonly FireCellLike[],
  actor: WorldPoint,
  forward: WorldPoint,
  toWorld: (cell: FireCellLike) => WorldPoint,
  maxDistance = 4.6
): FireCellLike | null {
  const forwardLength = Math.hypot(forward.x, forward.z);
  if (forwardLength <= 1e-6) return null;
  const fx = forward.x / forwardLength;
  const fz = forward.z / forwardLength;
  let best: { cell: FireCellLike; score: number } | null = null;

  for (const cell of cells) {
    if (cell.fire <= 0.02) continue;
    const world = toWorld(cell);
    const dx = world.x - actor.x;
    const dz = world.z - actor.z;
    const distance = Math.hypot(dx, dz);
    if (distance > maxDistance) continue;
    const alignment = distance > 0.001 ? (dx * fx + dz * fz) / distance : 1;
    const closeEmergency = distance <= 1.6 && alignment > -0.35;
    if (alignment < 0.25 && !closeEmergency) continue;
    const score = alignment * 2.2 - distance * 0.1 + cell.fire + (closeEmergency ? 0.35 : 0);
    if (!best || score > best.score) best = { cell, score };
  }
  return best?.cell ?? null;
}

export function nearestResident(
  residents: readonly SceneResident[],
  actor: { x: number; z: number },
  reach = SCENE_RESCUE_REACH
): RescueTarget | null {
  let best: RescueTarget | null = null;
  for (const resident of residents) {
    if (resident.rescued || resident.dead || resident.escorted) continue;
    if (resident.hidden && resident.discovered !== true) continue;
    const distance = Math.hypot(resident.x - actor.x, resident.z - actor.z);
    if (distance > reach) continue;
    const verb: 'lead' | 'carry' =
      resident.mood === 'unconscious' || resident.health <= 0 ? 'carry' : 'lead';
    if (
      !best ||
      distance < best.distance - 1e-9 ||
      (Math.abs(distance - best.distance) < 1e-9 && resident.id < best.id)
    ) {
      best = { id: resident.id, verb, distance };
    }
  }
  return best;
}

/** 已带离的居民只需要在出口交接；距离由现有 confirmResident 做最终校验。 */
export function nearestEscorted(
  residents: readonly SceneResident[],
  actor: { x: number; z: number },
  exit: { x: number; z: number },
  radius: number
): SceneResident | null {
  if (Math.hypot(actor.x - exit.x, actor.z - exit.z) > radius) return null;
  return residents.find((resident) => resident.escorted && !resident.rescued) ?? null;
}

export interface SearchPoint extends WorldPoint {
  id: string;
  label: string;
}

export const SCENE_SEARCH_REACH = 1.5;
export const SCENE_SEARCH_SECONDS = 1.6;

/** 返回当前可排查、距离最近的角落；已完成点不再提示。 */
export function nearestSearchPoint(
  points: readonly SearchPoint[],
  searched: ReadonlySet<string>,
  actor: WorldPoint,
  reach = SCENE_SEARCH_REACH
): SearchPoint | null {
  let best: SearchPoint | null = null;
  let bestDistance = Infinity;
  for (const point of points) {
    if (searched.has(point.id)) continue;
    const distance = Math.hypot(point.x - actor.x, point.z - actor.z);
    if (distance > reach || distance >= bestDistance - 1e-9) continue;
    best = point;
    bestDistance = distance;
  }
  return best;
}

export interface SearchProgress {
  id: string;
  elapsed: number;
  duration: number;
}

/** 搜索进度只属于当前点；离开、换点或松键后由调用方传入 null 重置。 */
export function advanceSearchProgress(
  current: SearchProgress | null,
  point: SearchPoint | null,
  dt: number
): { progress: SearchProgress | null; completed: SearchPoint | null } {
  if (!point || dt <= 0) return { progress: null, completed: null };
  const elapsed = (current?.id === point.id ? current.elapsed : 0) + dt;
  const duration = current?.id === point.id ? current.duration : SCENE_SEARCH_SECONDS;
  if (elapsed + 1e-9 >= duration) return { progress: null, completed: point };
  return { progress: { id: point.id, elapsed, duration }, completed: null };
}

export interface RescueProgress {
  id: string;
  verb: 'lead' | 'carry';
  elapsed: number;
  duration: number;
}

export function advanceRescueProgress(
  current: RescueProgress | null,
  target: RescueTarget | null,
  dt: number
): { progress: RescueProgress | null; completed: RescueTarget | null } {
  if (!target || dt <= 0) return { progress: null, completed: null };
  if (!current || current.id !== target.id || current.verb !== target.verb) {
    const duration = SCENE_RESCUE_SECONDS[target.verb];
    if (dt >= duration) return { progress: null, completed: target };
    return {
      progress: {
        id: target.id,
        verb: target.verb,
        elapsed: dt,
        duration,
      },
      completed: null,
    };
  }
  const elapsed = current.elapsed + dt;
  if (elapsed + 1e-9 >= current.duration) {
    return { progress: null, completed: target };
  }
  return { progress: { ...current, elapsed }, completed: null };
}

/** 累加真实帧时间，返回本次应结算的喷射 tick 数（最多 3，避免卡顿时爆发）。 */
export function consumeSprayTicks(accumulator: number, dt: number): { ticks: number; rest: number } {
  const next = accumulator + Math.max(0, Math.min(dt, 0.25));
  const ticks = Math.min(3, Math.floor(next / SPRAY_TICK_SECONDS + 1e-9));
  return { ticks, rest: next - ticks * SPRAY_TICK_SECONDS };
}

/** 场景动作是否允许启动：只在当前目标区域、未结束且未被弹窗锁住时。 */
export function sceneActionsAvailable(input: {
  active: boolean;
  inTargetRoom: boolean;
  quizOpen: boolean;
  fadeLocked: boolean;
}): boolean {
  return input.active && input.inTargetRoom && !input.quizOpen && !input.fadeLocked;
}
