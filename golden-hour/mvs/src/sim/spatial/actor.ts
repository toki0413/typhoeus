import { cellAt, clamp01, type RoomState } from './fields';
import { clampToRoom, worldToGrid } from './coords';

export type Stance = 'upright' | 'low' | 'crawl';

export interface ActorState {
  x: number;
  z: number;
  stance: Stance;
  load: number;
  stamina: number;
  exposure: { smoke: number; heat: number };
  /** 佩戴空呼与防护装具：显著降低烟热累积，但仍非无敌 */
  masked: boolean;
  /** 空呼气瓶余量 0..1，1 为满瓶 */
  air: number;
  downed: boolean;
}

/** 满瓶约 120 秒；移动时按 1.5 倍消耗。 */
export const AIR_DRAIN_PER_SECOND = 1 / 120;

export function createActor(x = -2.35, z = 0): ActorState {
  return {
    x,
    z,
    stance: 'upright',
    load: 0,
    stamina: 1,
    exposure: { smoke: 0, heat: 0 },
    masked: false,
    air: 1,
    downed: false,
  };
}

const STANCE: Record<Stance, { smoke: number; heat: number; move: number; drain: number }> = {
  upright: { smoke: 0.45, heat: 0.22, move: 1, drain: 0.06 },
  low: { smoke: 0.22, heat: 0.22, move: 0.6, drain: 0.03 },
  crawl: { smoke: 0.12, heat: 0.1, move: 0.4, drain: 0.03 },
};

/** 空呼与防护装具的暴露折减；消防员能支撑多次往返，但烟热仍在累积。 */
const MASK_SMOKE_FACTOR = 0.05;
const MASK_HEAT_FACTOR = 0.08;

export function stanceFactor(stance: Stance): number {
  return STANCE[stance].smoke;
}

/** 各姿态的视线高度（米）：越低越贴近地面，可用来判断头部是否没入烟层。 */
export const STANCE_EYE: Record<Stance, number> = {
  upright: 1.05,
  low: 0.8,
  crawl: 0.58,
};

export function exposureAt(
  actor: ActorState,
  room: RoomState
): { smoke: number; heat: number } {
  const g = worldToGrid(actor.x, actor.z);
  const x = Math.min(room.config.cols - 1, Math.max(0, g.x));
  const y = Math.min(room.config.rows - 1, Math.max(0, g.y));
  const c = cellAt(room, x, y);
  return { smoke: c.smoke + c.steam * 0.5, heat: c.heat };
}

export type ActorEffort = 'walk' | 'work';

export function stepActor(
  actor: ActorState,
  room: RoomState,
  dt: number,
  moving: boolean,
  effort: ActorEffort = 'walk'
): void {
  if (!Number.isFinite(dt) || dt <= 0) return;
  if (actor.downed) return;

  // 空呼只在佩戴时消耗；气瓶耗尽后防护失效，暴露回到未佩戴水平。
  if (actor.masked) {
    const drain = AIR_DRAIN_PER_SECOND * (moving ? 1.5 : 1) * dt;
    actor.air = clamp01(actor.air - drain);
    if (actor.air <= 0) actor.masked = false;
  }

  const profile = STANCE[actor.stance];
  const env = exposureAt(actor, room);
  const smokeFactor = actor.masked ? MASK_SMOKE_FACTOR : 1;
  const heatFactor = actor.masked ? MASK_HEAT_FACTOR : 1;
  actor.exposure.smoke = clamp01(
    actor.exposure.smoke + env.smoke * profile.smoke * smokeFactor * dt
  );
  actor.exposure.heat = clamp01(
    actor.exposure.heat + env.heat * profile.heat * heatFactor * dt
  );

  if (moving && effort === 'work') {
    const drain = profile.drain * (1 + actor.load);
    actor.stamina = clamp01(actor.stamina - drain * dt);
  } else if (!moving) {
    actor.stamina = clamp01(actor.stamina + 0.04 * dt);
  }

  if (actor.exposure.smoke + actor.exposure.heat >= 1) {
    actor.downed = true;
  }
}

/** 当前姿态、负重与体力下的移动速度（米/秒）。 */
export function actorSpeed(actor: ActorState, speedBase = 1.6): number {
  const loadPenalty = 1 - Math.min(0.45, actor.load * 0.45);
  const staminaPenalty = 0.6 + actor.stamina * 0.4;
  return speedBase * STANCE[actor.stance].move * loadPenalty * staminaPenalty;
}

export function moveActor(
  actor: ActorState,
  dx: number,
  dz: number,
  dt: number,
  speedBase = 1.6,
  roomMargin?: number
): void {
  if (actor.downed) return;
  if (!Number.isFinite(dx) || !Number.isFinite(dz) || !Number.isFinite(dt)) return;
  const len = Math.hypot(dx, dz);
  if (len <= 0) return;

  const speed = actorSpeed(actor, speedBase);
  const next = clampToRoom(
    actor.x + (dx / len) * speed * dt,
    actor.z + (dz / len) * speed * dt,
    roomMargin
  );
  actor.x = next.x;
  actor.z = next.z;
}
