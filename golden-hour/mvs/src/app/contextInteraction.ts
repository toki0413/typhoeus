export interface ContextPoint {
  x: number;
  z: number;
}

/** 接近居民时停在其面向玩家的一侧，避免目标点与居民模型重合。 */
export function rescueApproachPoint(
  actor: ContextPoint,
  resident: ContextPoint,
  distance = 0.9
): ContextPoint {
  const dx = actor.x - resident.x;
  const dz = actor.z - resident.z;
  const length = Math.hypot(dx, dz);
  const safeDistance = Math.max(0.3, distance);
  if (length < 1e-6) return { x: resident.x + safeDistance, z: resident.z };
  return {
    x: resident.x + (dx / length) * safeDistance,
    z: resident.z + (dz / length) * safeDistance,
  };
}
