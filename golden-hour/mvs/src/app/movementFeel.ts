/**
 * 角色移动手感：把瞬时输入变成有加速/减速的速度。
 * 纯函数、固定单位（米/秒的归一化倍率），不依赖 DOM/three。
 */

export interface MoveVector {
  x: number;
  z: number;
}

export const MOVE_ACCEL_RATE = 13;
export const MOVE_DECEL_RATE = 17;
export const MOVE_STOP_EPSILON = 0.018;

export function normalizedMove(input: MoveVector | null): MoveVector | null {
  if (!input) return null;
  const length = Math.hypot(input.x, input.z);
  if (length <= 1e-6) return null;
  return { x: input.x / length, z: input.z / length };
}

/**
 * @param current 当前速度向量（长度 0..1，1 为满速）
 * @param input 本帧输入；斜向会先归一化
 * @param dt 秒
 */
export function smoothMoveVelocity(
  current: MoveVector,
  input: MoveVector | null,
  dt: number
): MoveVector {
  const target = normalizedMove(input);
  if (dt <= 0) return current;
  if (!target) {
    const blend = 1 - Math.exp(-MOVE_DECEL_RATE * dt);
    const next = {
      x: current.x * (1 - blend),
      z: current.z * (1 - blend),
    };
    if (Math.hypot(next.x, next.z) < MOVE_STOP_EPSILON) return { x: 0, z: 0 };
    return next;
  }

  // 反向移动先抵消旧速度再向新方向加速，避免角色继续向前滑。
  const alignment = current.x * target.x + current.z * target.z;
  const opposing = alignment < -0.2;
  if (opposing) {
    const brake = 1 - Math.exp(-MOVE_DECEL_RATE * 1.8 * dt);
    const stopped = {
      x: current.x * (1 - brake),
      z: current.z * (1 - brake),
    };
    const rate = MOVE_ACCEL_RATE * 1.25;
    const blend = 1 - Math.exp(-rate * dt);
    const next = {
      x: stopped.x + target.x * blend,
      z: stopped.z + target.z * blend,
    };
    const length = Math.hypot(next.x, next.z);
    if (length > 1) return { x: next.x / length, z: next.z / length };
    return next;
  }
  const rate = MOVE_ACCEL_RATE;
  const blend = 1 - Math.exp(-rate * dt);
  const next = {
    x: current.x + (target.x - current.x) * blend,
    z: current.z + (target.z - current.z) * blend,
  };
  const length = Math.hypot(next.x, next.z);
  if (length > 1) return { x: next.x / length, z: next.z / length };
  return next;
}

export function moveSpeed(velocity: MoveVector | null): number {
  return velocity ? Math.hypot(velocity.x, velocity.z) : 0;
}

/** 超过该速度才视为正在移动；减速末段与极短输入不再触发移动状态。 */
export function isMovingVelocity(velocity: MoveVector | null): boolean {
  return moveSpeed(velocity) > MOVE_STOP_EPSILON;
}

/** 步态频率随实际速度变化，避免起步时仍按满速播放走路动画。 */
export function walkCycleRate(speed: number): number {
  return 4.5 + 6.5 * Math.min(1, Math.max(0, speed));
}
