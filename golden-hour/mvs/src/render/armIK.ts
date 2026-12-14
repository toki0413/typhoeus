import * as THREE from 'three';

export interface TwoBoneIKResult {
  elbow: THREE.Vector3;
  wrist: THREE.Vector3;
  upperDirection: THREE.Vector3;
  lowerDirection: THREE.Vector3;
}

const _toTarget = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _bend = new THREE.Vector3();

/**
 * 标准两段式 IK：肩 → 肘 → 腕。
 * 只输出世界位置与方向；骨骼局部旋转由调用方在自己的坐标系中转换。
 */
export function solveTwoBoneIK(
  shoulder: THREE.Vector3,
  target: THREE.Vector3,
  poleHint: THREE.Vector3,
  upperLength: number,
  lowerLength: number
): TwoBoneIKResult {
  const upper = Math.max(0.001, upperLength);
  const lower = Math.max(0.001, lowerLength);
  _toTarget.subVectors(target, shoulder);
  const rawDistance = _toTarget.length();
  const direction = rawDistance > 1e-6 ? _toTarget.multiplyScalar(1 / rawDistance) : new THREE.Vector3(0, 0, 1);
  const maxReach = upper + lower - 1e-6;
  const distance = Math.min(maxReach, Math.max(Math.abs(upper - lower) + 1e-4, rawDistance));
  const wrist = shoulder.clone().addScaledVector(direction, distance);

  // 余弦定理求肩关节到肘在目标方向上的投影，以及偏离目标轴的高度。
  const along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
  const height = Math.sqrt(Math.max(0, upper * upper - along * along));
  _pole.copy(poleHint);
  if (_pole.lengthSq() < 1e-6) _pole.set(1, 0, 0);
  _pole.normalize();
  _bend.copy(_pole).addScaledVector(direction, -_pole.dot(direction));
  if (_bend.lengthSq() < 1e-5) {
    _bend.set(1, 0, 0).addScaledVector(direction, -direction.x);
    if (_bend.lengthSq() < 1e-5) _bend.set(0, 0, 1).addScaledVector(direction, -direction.z);
  }
  _bend.normalize();

  const elbow = shoulder.clone().addScaledVector(direction, along).addScaledVector(_bend, height);
  return {
    elbow,
    wrist,
    upperDirection: elbow.clone().sub(shoulder).normalize(),
    lowerDirection: wrist.clone().sub(elbow).normalize(),
  };
}

const LOCAL_Y = new THREE.Vector3(0, 1, 0);
const LOCAL_NEG_Y = new THREE.Vector3(0, -1, 0);

/** 把骨骼的长度轴（+Y；简模手臂为 -Y）转向给定世界方向。 */
export function boneDirectionQuaternion(direction: THREE.Vector3, axisSign: 1 | -1 = 1): THREE.Quaternion {
  const dir = direction.lengthSq() > 1e-8 ? direction.clone().normalize() : new THREE.Vector3(0, -1, 0);
  return new THREE.Quaternion().setFromUnitVectors(axisSign < 0 ? LOCAL_NEG_Y : LOCAL_Y, dir);
}

/**
 * 消防员握住绳头的位置：沿肩→居民手方向留出一段可见短绳。
 * 双方过近时夹到肩膀，不越过肩膀指向反方向；不修改传入的肩膀坐标。
 */
export function leadGripTarget(
  shoulder: THREE.Vector3,
  residentHand: THREE.Vector3,
  gap: number
): THREE.Vector3 {
  const offset = residentHand.clone().sub(shoulder);
  const distance = offset.length();
  if (distance < 1e-6) return shoulder.clone();
  const gripDistance = Math.max(0, distance - Math.max(0, gap));
  return shoulder.clone().addScaledVector(offset, gripDistance / distance);
}

/** 居民朝救援者抬手，但保留双方约 32cm 的间距，避免穿模。 */
export function leadReachPoint(
  ownShoulder: THREE.Vector3,
  firefighterShoulder: THREE.Vector3,
  reach: number
): THREE.Vector3 {
  const offset = firefighterShoulder.clone().sub(ownShoulder);
  const distance = offset.length();
  if (distance < 1e-6) return ownShoulder.clone();
  const travel = Math.min(Math.max(0, reach), Math.max(0, distance - 0.32));
  return ownShoulder.clone().addScaledVector(offset, travel / distance);
}

/** 角色局部 X 轴：左侧为负、右侧为正；0 时默认用左手。 */
export function leadSideForLateral(lateral: number): 'left' | 'right' {
  return lateral > 0.05 ? 'right' : 'left';
}

/** 绳越远越沉；即使只有很短的绳头也保留可见松弛。 */
export function leadRopeSag(handsDistance: number): number {
  return Math.min(0.28, 0.1 + Math.max(0, handsDistance - 0.45) * 0.12);
}

/** 牵引绳的二次贝塞尔采样；sag 为中点额外下垂米数。 */
export function ropeCurvePoints(
  start: THREE.Vector3,
  end: THREE.Vector3,
  sag: number,
  segments = 10
): THREE.Vector3[] {
  const control = start.clone().lerp(end, 0.5);
  // 二次曲线中点只保留控制点下垂的一半；按“中点 sag”定义反推控制点。
  control.y -= Math.max(0, sag) * 2;
  const count = Math.max(1, Math.round(segments));
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const a = (1 - t) * (1 - t);
    const b = 2 * (1 - t) * t;
    const c = t * t;
    points.push(new THREE.Vector3(
      start.x * a + control.x * b + end.x * c,
      start.y * a + control.y * b + end.y * c,
      start.z * a + control.z * b + end.z * c
    ));
  }
  return points;
}
