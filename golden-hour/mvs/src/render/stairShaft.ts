import * as THREE from 'three';
import type { DoorPort, Side } from '../sim/spatial/floorLayout';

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
  /** 相机退到墙外时隐藏对应围护墙。 */
  updateWalls(cameraX: number, cameraZ: number): void;
  /** 已打开的门 link id；门板滑动让出洞口。 */
  setDoors(openIds: string[]): void;
}

const HALF = 3.1;
const STRIP_MIN_X = -2.9;
const STRIP_MAX_X = -1.7;
const STAIR_WIDTH = STRIP_MAX_X - STRIP_MIN_X;
const STAIR_CENTER_X = (STRIP_MIN_X + STRIP_MAX_X) / 2;
const WALL_LENGTH = HALF * 2 + 0.2;

interface SideSpec {
  side: Side;
  axis: 'x' | 'z';
  sign: -1 | 1;
}

const SIDES: SideSpec[] = [
  { side: 'east', axis: 'x', sign: 1 },
  { side: 'west', axis: 'x', sign: -1 },
  { side: 'north', axis: 'z', sign: 1 },
  { side: 'south', axis: 'z', sign: -1 },
];

/** 楼层标识贴图：深色底 + 暖色 BIG 字。 */
function signTexture(label: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 120;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#0b0f13';
  ctx.fillRect(0, 0, 192, 120);
  ctx.strokeStyle = '#e5b567';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 176, 104);
  ctx.fillStyle = '#e5b567';
  ctx.font = '700 66px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 96, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createStairShaft(
  options: { floor?: number; ports?: DoorPort[] } = {}
): StairShaft {
  const floor = options.floor ?? 0;
  const ports = options.ports ?? [];
  const group = new THREE.Group();
  group.visible = false;

  const concrete = new THREE.MeshStandardMaterial({
    color: 0x3a4048,
    roughness: 0.92,
    metalness: 0.06,
  });
  const wallMaterial = new THREE.MeshStandardMaterial({
    color: 0x2b323a,
    roughness: 0.95,
    metalness: 0.04,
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
  const glass = new THREE.MeshStandardMaterial({
    color: 0x8fb6cc,
    roughness: 0.2,
    metalness: 0.1,
    transparent: true,
    opacity: 0.28,
  });
  const edgeLight = new THREE.MeshStandardMaterial({
    color: 0xe5b567,
    emissive: 0x3a2a10,
    roughness: 0.5,
  });
  const doorMaterial = new THREE.MeshStandardMaterial({
    color: 0x5a4630,
    roughness: 0.75,
    metalness: 0.08,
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

  // —— 围护墙：四面墙包围楼梯井，本层门洞处留缺口 ——
  const wallGroups = {} as Record<Side, THREE.Group>;
  for (const spec of SIDES) {
    const sideGroup = new THREE.Group();
    sideGroup.position.set(
      spec.axis === 'x' ? spec.sign * (HALF - 0.1) : 0,
      0,
      spec.axis === 'z' ? spec.sign * (HALF - 0.1) : 0
    );
    group.add(sideGroup);
    wallGroups[spec.side] = sideGroup;
  }

  const addWall = (
    target: THREE.Group,
    axis: 'x' | 'z',
    from: number,
    to: number,
    y0: number,
    y1: number
  ): void => {
    const len = to - from;
    const height = y1 - y0;
    if (len <= 0.001 || height <= 0.001) return;
    const center = (from + to) / 2;
    const mesh =
      axis === 'x'
        ? new THREE.Mesh(new THREE.BoxGeometry(0.14, height, len), wallMaterial)
        : new THREE.Mesh(new THREE.BoxGeometry(len, height, 0.14), wallMaterial);
    mesh.position.set(axis === 'x' ? 0 : center, (y0 + y1) / 2, axis === 'x' ? center : 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    target.add(mesh);
  };

  for (const spec of SIDES) {
    const target = wallGroups[spec.side];
    const sidePorts = ports.filter((port) => port.side === spec.side);
    for (let level = 0; level < SHAFT_LEVELS; level++) {
      const y0 = level * SHAFT_LEVEL_H;
      const y1 = y0 + SHAFT_LEVEL_H;
      const active = level === floor ? [...sidePorts].sort((a, b) => a.offset - b.offset) : [];
      let cursor = -WALL_LENGTH / 2;
      for (const port of active) {
        const start = port.offset - port.width / 2;
        const end = port.offset + port.width / 2;
        if (start > cursor) addWall(target, spec.axis, cursor, start, y0, y1);
        addWall(target, spec.axis, start, end, y0 + 2.05, y1);
        if (port.kind === 'window') addWall(target, spec.axis, start, end, y0, y0 + 0.82);
        cursor = end;

        // 门框 / 窗框。
        const frameHeight = port.kind === 'window' ? 1.2 : 2.05;
        const frameY = port.kind === 'window' ? y0 + 0.82 : y0;
        for (const edge of [start, end]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, frameHeight, 0.1), metal);
          post.position.set(
            spec.axis === 'x' ? 0 : edge,
            frameY + frameHeight / 2,
            spec.axis === 'x' ? edge : 0
          );
          target.add(post);
        }
        if (port.kind === 'window') {
          const pane =
            spec.axis === 'x'
              ? new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.1, port.width * 0.92), glass)
              : new THREE.Mesh(new THREE.BoxGeometry(port.width * 0.92, 1.1, 0.05), glass);
          pane.position.set(
            spec.axis === 'x' ? 0 : port.offset,
            y0 + 1.42,
            spec.axis === 'x' ? port.offset : 0
          );
          target.add(pane);
        }
      }
      if (cursor < WALL_LENGTH / 2) addWall(target, spec.axis, cursor, WALL_LENGTH / 2, y0, y1);
    }
  }

  // —— 本层门板：关着时堵住洞口，打开后沿墙滑开 ——
  interface ShaftDoor {
    linkId: string;
    mesh: THREE.Mesh;
    axis: 'x' | 'z';
    base: THREE.Vector3;
    width: number;
    open: number;
    target: number;
  }
  const shaftDoors: ShaftDoor[] = [];
  for (const port of ports) {
    if (port.kind !== 'door') continue;
    const spec = SIDES.find((item) => item.side === port.side);
    if (!spec) continue;
    const width = port.width * 0.94;
    const geometry =
      spec.axis === 'x'
        ? new THREE.BoxGeometry(0.07, 2.0, width)
        : new THREE.BoxGeometry(width, 2.0, 0.07);
    const mesh = new THREE.Mesh(geometry, doorMaterial);
    mesh.position.set(
      spec.axis === 'x' ? 0 : port.offset,
      floor * SHAFT_LEVEL_H + 1.01,
      spec.axis === 'x' ? port.offset : 0
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    wallGroups[port.side].add(mesh);
    shaftDoors.push({
      linkId: port.linkId,
      mesh,
      axis: spec.axis,
      base: mesh.position.clone(),
      width,
      open: 0,
      target: 0,
    });
  }
  let lastTime = 0;

  // —— 楼层标识：东墙每层一块发光层牌 ——
  for (let level = 0; level < SHAFT_LEVELS; level++) {
    const texture = signTexture(`${level}F`);
    if (!texture) continue;
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.98, 0.62),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true })
    );
    panel.position.set(-0.09, level * SHAFT_LEVEL_H + 1.95, 2.05);
    panel.rotation.y = -Math.PI / 2;
    wallGroups.east.add(panel);
    // 层牌下方一条暖光，夜间也能辨认。
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.9), edgeLight);
    strip.position.set(-0.09, level * SHAFT_LEVEL_H + 1.58, 2.05);
    wallGroups.east.add(strip);
  }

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
      box(
        0.22,
        SHAFT_LEVELS * SHAFT_LEVEL_H + 0.4,
        0.22,
        sx * 3.0,
        (SHAFT_LEVELS * SHAFT_LEVEL_H) / 2,
        sz * 3.0,
        concrete
      );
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
      // 门板滑动。
      const delta = Math.max(0, Math.min(0.1, time - lastTime));
      lastTime = time;
      for (const door of shaftDoors) {
        door.open += (door.target - door.open) * Math.min(1, delta * 12);
        const shift = door.width * door.open;
        if (door.axis === 'x') {
          door.mesh.position.set(door.base.x, door.base.y, door.base.z + shift);
        } else {
          door.mesh.position.set(door.base.x + shift, door.base.y, door.base.z);
        }
      }
    },
    updateWalls(cameraX, cameraZ) {
      const localX = cameraX - group.position.x;
      const localZ = cameraZ - group.position.z;
      for (const spec of SIDES) {
        const coord = spec.axis === 'x' ? localX : localZ;
        wallGroups[spec.side].visible =
          spec.sign < 0 ? coord >= -(HALF - 0.12) : coord <= HALF - 0.12;
      }
    },
    setDoors(openIds) {
      const open = new Set(openIds);
      for (const door of shaftDoors) {
        door.target = open.has(door.linkId) ? 1 : 0;
      }
    },
  };
}
