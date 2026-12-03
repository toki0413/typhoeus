import * as THREE from 'three';
import type { DoorPort, Side } from '../sim/spatial/floorLayout';

/**
 * 连续楼梯井：三层（F0/F1/F2）共用同一个 U 型楼梯空间。
 *
 * 每个楼层都是两条并排梯段：东侧梯段从南平台升到北侧半平台，
 * 西侧梯段再从北半平台升到下一层的南平台。上下行各占一条梯段，
 * 不再把两段楼梯叠在同一位置，方向没有歧义。
 */

export const SHAFT_LEVEL_H = 3;
export const SHAFT_LEVELS = 3;
/** 南侧休息平台中心：每层都在同一端进出。 */
export const SHAFT_ANCHOR_X = -1.8;
export const SHAFT_ANCHOR_Z = -2.4;
/** 两条并排梯段的中心 x。 */
export const EAST_LANE_X = -1.2;
export const WEST_LANE_X = -2.4;

/** 每层的楼梯口都在南平台，保留旧签名供调用方使用。 */
export function stairAnchorZ(_level: number): number {
  return SHAFT_ANCHOR_Z;
}

export interface ClimbPose {
  x: number;
  z: number;
  y: number;
  /** 当前梯段方向，供镜头顺着楼梯转。 */
  dirX: number;
  dirZ: number;
}

interface PathPoint {
  x: number;
  z: number;
  y: number;
}

const FLIGHT_MIN_Z = -1.9;
const FLIGHT_MAX_Z = 1.9;
const LANDING_Z = 2.4;

/** U 型攀爬折线：南平台 → 东/西梯段 → 北半平台 → 另一条梯段 → 对面南平台。 */
function climbPath(
  fromLevel: number,
  toLevel: number,
  startX: number,
  startZ: number
): PathPoint[] {
  const fromY = fromLevel * SHAFT_LEVEL_H;
  const up = toLevel > fromLevel;
  const firstX = up ? EAST_LANE_X : WEST_LANE_X;
  const secondX = up ? WEST_LANE_X : EAST_LANE_X;
  const midY = fromY + (up ? 1.5 : -1.5);
  const endY = fromY + (up ? SHAFT_LEVEL_H : -SHAFT_LEVEL_H);
  return [
    { x: startX, z: startZ, y: fromY },
    { x: firstX, z: SHAFT_ANCHOR_Z, y: fromY },
    { x: firstX, z: FLIGHT_MAX_Z, y: midY },
    { x: secondX, z: LANDING_Z, y: midY },
    { x: secondX, z: FLIGHT_MIN_Z, y: endY },
    { x: secondX, z: SHAFT_ANCHOR_Z, y: endY },
    { x: SHAFT_ANCHOR_X, z: SHAFT_ANCHOR_Z, y: endY },
  ];
}

/** 从 fromLevel 沿 U 型楼梯走到 toLevel 的插值位置；t 为 0..1。 */
export function climbPose(
  fromLevel: number,
  toLevel: number,
  t: number,
  startX = SHAFT_ANCHOR_X,
  startZ = SHAFT_ANCHOR_Z
): ClimbPose {
  const p = Math.min(1, Math.max(0, t));
  const eased = p * p * (3 - 2 * p);
  const points = climbPath(fromLevel, toLevel, startX, startZ);
  const lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const length = Math.hypot(
      points[i].x - points[i - 1].x,
      points[i].z - points[i - 1].z,
      points[i].y - points[i - 1].y
    );
    lengths.push(length);
    total += length;
  }
  let remaining = eased * total;
  for (let i = 0; i < lengths.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const length = lengths[i];
    if (remaining <= length || i === lengths.length - 1) {
      const ratio = length > 1e-6 ? Math.min(1, remaining / length) : 1;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const horizontal = Math.hypot(dx, dz) || 1;
      return {
        x: a.x + dx * ratio,
        y: a.y + (b.y - a.y) * ratio,
        z: a.z + dz * ratio,
        dirX: dx / horizontal,
        dirZ: dz / horizontal,
      };
    }
    remaining -= length;
  }
  const last = points[points.length - 1];
  return { x: last.x, z: last.z, y: last.y, dirX: 0, dirZ: -1 };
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
const LANE_WIDTH = 1.0;
const LANE_MIN_X = -2.9;
const LANE_MAX_X = -0.7;
const EAST_FLOOR_MIN = -0.7;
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
      // 本层有门洞的墙由整层实景统一建（含门板），这里不再重复。
      if (level === floor && sidePorts.length > 0) continue;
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

  // 本层门板由整层实景统一创建，楼梯井内不再重复。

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

  // —— 楼层板与 U 型梯段：东梯段上行、西梯段继续上行，北侧半平台折返 ——
  const STEP_COUNT = 8;
  const HALF_RISE = SHAFT_LEVEL_H / 2;
  const rise = HALF_RISE / STEP_COUNT;
  const run = (FLIGHT_MAX_Z - FLIGHT_MIN_Z) / STEP_COUNT;
  const landingWidth = LANE_MAX_X - LANE_MIN_X;
  const landingCenterX = (LANE_MIN_X + LANE_MAX_X) / 2;

  for (let level = 0; level < SHAFT_LEVELS; level++) {
    const floorY = level * SHAFT_LEVEL_H;
    // 东侧房间地面。
    const eastWidth = HALF - EAST_FLOOR_MIN;
    box(eastWidth, 0.18, HALF * 2, EAST_FLOOR_MIN + eastWidth / 2, floorY - 0.09, 0, concrete);
    // 南平台：每层进出与下行的起点。
    box(landingWidth, 0.18, 1.0, landingCenterX, floorY - 0.09, SHAFT_ANCHOR_Z, concrete);
    // 楼层边缘暖色灯带。
    box(0.06, 0.03, HALF * 2 - 0.6, EAST_FLOOR_MIN, floorY + 0.02, 0, edgeLight);

    if (level >= SHAFT_LEVELS - 1) continue;
    // 北侧半平台：东梯段到顶后转向西梯段。
    box(landingWidth, 0.18, 1.0, landingCenterX, floorY + HALF_RISE - 0.09, LANDING_Z, concrete);
    // 东梯段：南 → 北，半层。
    for (let i = 0; i < STEP_COUNT; i++) {
      const top = floorY + (i + 1) * rise;
      const z = FLIGHT_MIN_Z + (i + 0.5) * run;
      box(LANE_WIDTH, rise + 0.02, run + 0.02, EAST_LANE_X, top - rise / 2, z, stepMaterial);
      if (i % 2 === 0) {
        box(LANE_WIDTH - 0.1, 0.015, 0.04, EAST_LANE_X, top + 0.005, z, edgeLight);
      }
    }
    // 西梯段：北 → 南，再升半层，落到上一层南平台。
    for (let i = 0; i < STEP_COUNT; i++) {
      const top = floorY + HALF_RISE + (i + 1) * rise;
      const z = FLIGHT_MAX_Z - (i + 0.5) * run;
      box(LANE_WIDTH, rise + 0.02, run + 0.02, WEST_LANE_X, top - rise / 2, z, stepMaterial);
      if (i % 2 === 0) {
        box(LANE_WIDTH - 0.1, 0.015, 0.04, WEST_LANE_X, top + 0.005, z, edgeLight);
      }
    }
    // 两条梯段各自的斜扶手与立柱，中间自然形成分隔。
    const railSpan = FLIGHT_MAX_Z - FLIGHT_MIN_Z;
    const railLength = Math.hypot(railSpan, HALF_RISE);
    const railAngle = Math.atan2(HALF_RISE, railSpan);
    for (const [laneX, dir, baseY] of [
      [EAST_LANE_X, 1, floorY],
      [WEST_LANE_X, -1, floorY + HALF_RISE],
    ] as const) {
      for (const offset of [-LANE_WIDTH / 2, LANE_WIDTH / 2]) {
        const railX = laneX + offset;
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, railLength), metal);
        rail.position.set(railX, baseY + HALF_RISE / 2 + 0.95, 0);
        rail.rotation.x = -railAngle * dir;
        group.add(rail);
        for (let i = 0; i <= 3; i++) {
          const z = FLIGHT_MIN_Z + i * (railSpan / 3);
          const fraction =
            dir === 1 ? (z - FLIGHT_MIN_Z) / railSpan : (FLIGHT_MAX_Z - z) / railSpan;
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.95, 0.04), metal);
          post.position.set(railX, baseY + fraction * HALF_RISE + 0.47, z);
          group.add(post);
        }
      }
    }
  }
  // 顶层封板。
  box(HALF * 2, 0.2, HALF * 2, 0, SHAFT_LEVELS * SHAFT_LEVEL_H, 0, concrete);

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
  // 烟层不参与相机遮挡射线。
  smokeMesh.raycast = () => {};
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
    updateWalls(cameraX, cameraZ) {
      const localX = cameraX - group.position.x;
      const localZ = cameraZ - group.position.z;
      for (const spec of SIDES) {
        const coord = spec.axis === 'x' ? localX : localZ;
        wallGroups[spec.side].visible =
          spec.sign < 0 ? coord >= -(HALF - 0.12) : coord <= HALF - 0.12;
      }
    },
    setDoors() {
      // 本层门板已由整层实景接管。
    },
  };
}
