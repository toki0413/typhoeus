import * as THREE from 'three';

/**
 * 连续楼梯井：三层（F0/F1/F2）叠在同一空间里，楼梯方向逐层交替。
 * 楼层之间没有黑场——玩家沿踏步真实上下移动，房间状态在中途交接。
 */

export const SHAFT_LEVEL_H = 3;
export const SHAFT_LEVELS = 3;
export const SHAFT_ANCHOR_X = -2.3;

/** 每层的楼梯口：偶数层在南端，奇数层在北端。 */
export function stairAnchorZ(level: number): number {
  return level % 2 === 0 ? -2.55 : 2.55;
}

export interface ClimbPose {
  x: number;
  z: number;
  y: number;
}

/** 从 fromLevel 沿楼梯走到 toLevel 的插值位置；t 为 0..1。 */
export function climbPose(fromLevel: number, toLevel: number, t: number): ClimbPose {
  const p = Math.min(1, Math.max(0, t));
  const eased = p * p * (3 - 2 * p);
  const startZ = stairAnchorZ(fromLevel);
  const endZ = -startZ;
  return {
    x: SHAFT_ANCHOR_X,
    z: startZ + (endZ - startZ) * eased,
    y: fromLevel * SHAFT_LEVEL_H + (toLevel - fromLevel) * SHAFT_LEVEL_H * eased,
  };
}

export interface StairShaft {
  group: THREE.Group;
  /** time 用于呼吸灯；level 为当前楼层；smoke 为当前房间烟浓度 0..1。 */
  update(time: number, level: number, smoke: number): void;
}

const HALF = 3.1;
const STRIP_MIN_X = -2.9;
const STRIP_MAX_X = -1.7;
const STAIR_WIDTH = STRIP_MAX_X - STRIP_MIN_X;
const STAIR_CENTER_X = (STRIP_MIN_X + STRIP_MAX_X) / 2;

export function createStairShaft(): StairShaft {
  const group = new THREE.Group();
  group.visible = false;

  const concrete = new THREE.MeshStandardMaterial({
    color: 0x3a4048,
    roughness: 0.92,
    metalness: 0.06,
  });
  const stepMaterial = new THREE.MeshStandardMaterial({
    color: 0x4a525b,
    roughness: 0.8,
    metalness: 0.18,
  });
  const metal = new THREE.MeshStandardMaterial({
    color: 0x9aa4ad,
    roughness: 0.38,
    metalness: 0.62,
  });
  const edgeLight = new THREE.MeshStandardMaterial({
    color: 0xe5b567,
    emissive: 0x3a2a10,
    roughness: 0.5,
  });

  const box = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // 楼层板：西侧留出楼梯井，东侧整块，南北各留一个休息平台。
  for (let level = 0; level < SHAFT_LEVELS; level++) {
    const floorY = level * SHAFT_LEVEL_H;
    const eastWidth = HALF - STRIP_MAX_X;
    box(
      eastWidth,
      0.18,
      HALF * 2,
      STRIP_MAX_X + eastWidth / 2,
      floorY - 0.09,
      0,
      concrete
    );
    // 楼梯井最西侧的窄边，避免整层悬空。
    box(0.2, 0.18, HALF * 2, -3.0, floorY - 0.09, 0, concrete);
    // 南北休息平台。
    for (const sign of [-1, 1] as const) {
      box(STAIR_WIDTH + 0.2, 0.18, 0.7, STAIR_CENTER_X, floorY - 0.09, sign * 2.75, concrete);
    }
    // 楼层边缘的暖色灯带，帮助判断高度。
    box(0.06, 0.03, HALF * 2 - 0.6, STRIP_MAX_X, floorY + 0.02, 0, edgeLight);
    // 东侧通往本层楼面的门洞，玩家从这里离开楼梯井。
    box(0.12, 2.1, 0.12, 2.98, floorY + 1.05, -0.7, metal);
    box(0.12, 2.1, 0.12, 2.98, floorY + 1.05, 0.7, metal);
    box(0.12, 0.12, 1.52, 2.98, floorY + 2.16, 0, metal);
    box(0.06, 1.9, 1.2, 3.0, floorY + 0.95, 0, edgeLight);
  }
  // 顶层封板。
  box(HALF * 2, 0.2, HALF * 2, 0, SHAFT_LEVELS * SHAFT_LEVEL_H, 0, concrete);

  // 两段楼梯：0→1 由南向北，1→2 由北向南。
  const STEP_COUNT = 16;
  const rise = SHAFT_LEVEL_H / STEP_COUNT;
  const run = 5.0 / STEP_COUNT;
  for (let flight = 0; flight < SHAFT_LEVELS - 1; flight++) {
    const dir = flight % 2 === 0 ? 1 : -1;
    const baseZ = dir === 1 ? -2.5 : 2.5;
    const baseY = flight * SHAFT_LEVEL_H;
    for (let i = 0; i < STEP_COUNT; i++) {
      const top = baseY + (i + 1) * rise;
      box(
        STAIR_WIDTH,
        rise + 0.02,
        run + 0.02,
        STAIR_CENTER_X,
        top - rise / 2,
        baseZ + dir * (i + 0.5) * run,
        stepMaterial
      );
      if (i % 3 === 0) {
        // 踏步防滑条。
        box(
          STAIR_WIDTH - 0.1,
          0.015,
          0.04,
          STAIR_CENTER_X,
          top + 0.005,
          baseZ + dir * (i + 0.5) * run,
          edgeLight
        );
      }
    }
    // 两侧斜扶手：一条直杆按坡度旋转。
    const length = Math.hypot(5.0, SHAFT_LEVEL_H);
    const angle = Math.atan2(SHAFT_LEVEL_H, 5.0) * dir;
    for (const railX of [STRIP_MIN_X - 0.06, STRIP_MAX_X + 0.06]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, length), metal);
      rail.position.set(railX, baseY + SHAFT_LEVEL_H / 2 + 0.95, 0);
      rail.rotation.x = -angle;
      group.add(rail);
      for (let i = 0; i <= 4; i++) {
        const z = -2.5 + i * 1.25;
        const fraction = dir === 1 ? (z + 2.5) / 5 : (2.5 - z) / 5;
        const postY = baseY + Math.max(0, Math.min(1, fraction)) * SHAFT_LEVEL_H;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.95, 0.04), metal);
        post.position.set(railX, postY + 0.47, z);
        group.add(post);
      }
    }
  }

  // 四角立柱，给楼梯井一个轮廓。
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      box(0.22, SHAFT_LEVELS * SHAFT_LEVEL_H + 0.4, 0.22, sx * 3.0, (SHAFT_LEVELS * SHAFT_LEVEL_H) / 2, sz * 3.0, concrete);
    }
  }

  // 当前楼层的烟层。
  const smokeMaterial = new THREE.MeshBasicMaterial({
    color: 0xa9b4bf,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.BackSide,
  });
  const smokeMesh = new THREE.Mesh(
    new THREE.BoxGeometry(HALF * 2 - 0.1, 1, HALF * 2 - 0.1),
    smokeMaterial
  );
  group.add(smokeMesh);

  return {
    group,
    update(time, level, smoke) {
      const s = Math.max(0, Math.min(1, smoke));
      smokeMaterial.opacity = s <= 0.02 ? 0 : 0.08 + 0.34 * s;
      const bottom = level * SHAFT_LEVEL_H + Math.max(0.9, SHAFT_LEVEL_H - 1.9 * s);
      const top = (level + 1) * SHAFT_LEVEL_H;
      smokeMesh.scale.y = Math.max(0.05, top - bottom);
      smokeMesh.position.y = (top + bottom) / 2;
      // 灯带随火场缓慢呼吸，提示这里仍在燃烧的楼体里。
      edgeLight.emissiveIntensity = 0.7 + 0.3 * Math.sin(time * 1.4);
    },
  };
}
