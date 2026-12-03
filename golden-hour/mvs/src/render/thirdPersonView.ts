import * as THREE from 'three';
import { CELL_SIZE, clamp01, type RoomState } from '../sim/spatial/fields';
import { ROOM_SIZE_M } from '../sim/spatial/coords';
import { STANCE_EYE, type Stance } from '../sim/spatial/actor';
import { loadCrewModel, type CrewModel } from './glbCrew';
import { constrainToRoom } from './roomCollision';
import { smokeBand } from './smokeField';
import {
  createStairShaft,
  SHAFT_ANCHOR_X,
  SHAFT_LEVEL_H,
  stairAnchorZ,
} from './stairShaft';

/**
 * 建筑页的第三人称 3D 视图：只渲染当前房间，消防员在房间内行走，
 * 相机在其身后平滑跟随，拖动环绕、滚轮/双指缩放。
 * 相机朝向决定 WASD 的世界方向，由调用方通过 cameraYaw() 换算。
 * 只负责画面与输入，不写模拟状态；WebGL 不可用时返回 null，由入口回退到 2D 娃娃屋。
 */

export type ResidentTone =
  | 'calm'
  | 'panic'
  | 'hidden'
  | 'unconscious'
  | 'dead'
  | 'rescued';

export interface ThirdPersonMarker {
  x: number;
  z: number;
  state: ResidentTone;
}

export interface ThirdPersonActor {
  x: number;
  z: number;
  stance?: Stance;
  downed?: boolean;
}

export interface ThirdPersonSyncInput {
  room: RoomState;
  actor: ThirdPersonActor;
  /** 帧间隔，秒；用于相机平滑与动画。 */
  dt: number;
  /** 世界坐标下的移动方向；null 表示站立。 */
  moving: { x: number; z: number } | null;
  /** 当前房间内的居民标记。 */
  markers?: ThirdPersonMarker[];
  /** 楼梯井内的世界脚底高度（米）；普通房间忽略。 */
  feetY?: number;
}

export type ExitKind = 'door' | 'stair' | 'window' | 'ladder' | 'breach';

/** 房间里可走到的补给点；used 后变暗且不再响应交互。 */
export type StagePropKind = 'extinguisher' | 'towel' | 'hydrant';

export interface StageProp {
  id: string;
  kind: StagePropKind;
  x: number;
  z: number;
  used: boolean;
}

/** 当前房间通往下一房间的出口；由路线第一步决定。 */
export interface ExitInfo {
  linkId: string;
  kind: ExitKind;
}

export interface ExitState {
  kind: ExitKind | null;
  /** 角色是否站在出口附近，可显示交互提示。 */
  near: boolean;
  /** 门是否已打开（楼梯/窗/破拆视为已开）。 */
  open: boolean;
  /** 是否已跨过门槛或站上楼梯口，可进入下一房间。 */
  threshold: boolean;
}

export interface ThirdPersonDebug {
  mode: '3d';
  glb: boolean;
  char: { x: number; y: number; z: number; visible: boolean; heading: number };
  camera: { x: number; y: number; z: number };
  /** 角色视线点投影到画布后的像素坐标，用于验证“角色在画面中央”。 */
  screen: { x: number; y: number; width: number; height: number };
  yaw: number;
  pitch: number;
  distance: number;
  /** 当前姿态与镜头视线高度（米），用于验证低姿是否真的降低视线。 */
  stance: Stance;
  eye: number;
  /** 当前烟层底面高度；越高说明净空越大。 */
  smokeBottom: number;
  /** 当前房间可见的补给点数量，用于验证世界内道具已摆放。 */
  props: number;
  /** 楼梯井楼层；普通房间为 null。 */
  shaft: number | null;
  /** 角色脚底世界高度（米）。 */
  feetY: number;
}

export interface ThirdPersonStage {
  sync(input: ThirdPersonSyncInput): void;
  render(): void;
  resize(): void;
  dispose(): void;
  /** 相机水平朝向（弧度）。移动输入据此旋转到世界方向。 */
  cameraYaw(): number;
  /** 设置当前房间的出口；同一 linkId 重复设置不会重置门的状态。 */
  setExit(exit: ExitInfo | null): void;
  /** 角色与出口的相对状态。 */
  exitState(actor: ThirdPersonActor): ExitState;
  /** 打开门（楼梯/窗/破拆无需调用）。 */
  openExit(): void;
  /** 移动后约束角色：墙体、门洞、家具与楼梯碰撞。 */
  constrain(actor: { x: number; z: number }): void;
  /** 设置当前房间的补给点；同 id 重复设置不会重建几何。 */
  setProps(props: StageProp[]): void;
  /** 进入/退出连续楼梯井；level 为当前楼层，null 表示普通房间。 */
  setShaft(level: number | null): void;
  debug(): ThirdPersonDebug;
}

const ROOM = ROOM_SIZE_M;
const WALL_H = 2.7;
const GAP = 1.2;

const COLORS = {
  base: new THREE.Color(0x151a20),
  hot: new THREE.Color(0x8f2f10),
  fire: new THREE.Color(0xff7a1a),
  smoke: new THREE.Color(0x4a4f55),
  water: new THREE.Color(0x2a6296),
  steam: new THREE.Color(0xbfc7cf),
};

const MARKER_COLORS: Record<ResidentTone, number> = {
  calm: 0x6fbf9a,
  panic: 0xe5b567,
  hidden: 0xc39a7f,
  unconscious: 0xe06a4a,
  dead: 0x5a2a2a,
  rescued: 0x6fbf9a,
};

function supportsWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    return Boolean(probe.getContext('webgl2') ?? probe.getContext('webgl'));
  } catch {
    return false;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 按最短弧线把角度插值到目标，避免绕过 180° 时甩头。 */
function dampAngle(current: number, target: number, rate: number, dt: number): number {
  const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + delta * (1 - Math.exp(-rate * dt));
}

function flameTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 40, 2, 32, 34, 30);
    grad.addColorStop(0, 'rgba(255, 244, 200, 1)');
    grad.addColorStop(0.32, 'rgba(255, 170, 70, 0.92)');
    grad.addColorStop(0.68, 'rgba(232, 92, 20, 0.38)');
    grad.addColorStop(1, 'rgba(170, 36, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(32, 36, 20, 28, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createThirdPersonStage(
  canvas: HTMLCanvasElement
): ThirdPersonStage | null {
  if (!supportsWebGL()) return null;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
  } catch {
    return null;
  }

  renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  canvas.style.touchAction = 'none';

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x06080b);
  scene.fog = new THREE.Fog(0x06080b, 10, 24);

  const camera = new THREE.PerspectiveCamera(58, 1, 0.05, 60);

  scene.add(new THREE.HemisphereLight(0x8fa6bd, 0x0a0d11, 0.9));
  const keyLight = new THREE.DirectionalLight(0xffe0b8, 1.15);
  keyLight.position.set(4.5, 8, 4.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -7;
  keyLight.shadow.camera.right = 7;
  keyLight.shadow.camera.top = 7;
  keyLight.shadow.camera.bottom = -7;
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 24;
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x5d8db3, 0.4);
  rimLight.position.set(-5, 4, -4);
  scene.add(rimLight);

  /** 普通房间的全部几何；进入楼梯井时整体隐藏。 */
  const roomGroup = new THREE.Group();
  scene.add(roomGroup);

  // —— 地面：按格着色的地砖 + 深色底板 ——
  const cols = 8;
  const rows = 8;
  const baseSlab = new THREE.Mesh(
    new THREE.BoxGeometry(ROOM + 0.8, 0.14, ROOM + 0.8),
    new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 1 })
  );
  baseSlab.position.y = -0.075;
  baseSlab.receiveShadow = true;
  roomGroup.add(baseSlab);

  const tiles: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>[] = [];
  const tileGeometry = new THREE.PlaneGeometry(CELL_SIZE * 0.96, CELL_SIZE * 0.96);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const material = new THREE.MeshStandardMaterial({
        color: COLORS.base.clone(),
        roughness: 0.92,
        metalness: 0.04,
      });
      const tile = new THREE.Mesh(tileGeometry, material);
      tile.rotation.x = -Math.PI / 2;
      tile.position.set(
        (x + 0.5) * CELL_SIZE - ROOM / 2,
        0.012,
        (y + 0.5) * CELL_SIZE - ROOM / 2
      );
      tile.receiveShadow = true;
      roomGroup.add(tile);
      tiles.push(tile);
    }
  }

  // —— 四面墙：门在 -X 侧，窗在 +X 侧；相机退到墙外时隐藏遮挡墙 ——
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x262d35,
    roughness: 0.9,
    metalness: 0.03,
  });
  const doorMat = new THREE.MeshStandardMaterial({
    color: 0x5a4630,
    roughness: 0.75,
    metalness: 0.08,
  });
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0x8fb6cc,
    roughness: 0.18,
    metalness: 0.1,
    transparent: true,
    opacity: 0.32,
  });

  interface WallSide {
    group: THREE.Group;
    axis: 'x' | 'z';
    sign: -1 | 1;
  }
  const wallSides: WallSide[] = [];
  const makeSide = (axis: 'x' | 'z', sign: -1 | 1): THREE.Group => {
    const group = new THREE.Group();
    roomGroup.add(group);
    wallSides.push({ group, axis, sign });
    return group;
  };

  const addBox = (
    group: THREE.Group,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material = wallMat
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  // 南北两面整墙
  const south = makeSide('z', -1);
  addBox(south, ROOM + 0.24, WALL_H, 0.12, 0, WALL_H / 2, -ROOM / 2);
  const north = makeSide('z', 1);
  addBox(north, ROOM + 0.24, WALL_H, 0.12, 0, WALL_H / 2, ROOM / 2);

  // 东西两面留出门/窗洞口
  const west = makeSide('x', -1);
  const east = makeSide('x', 1);
  const segment = (ROOM - GAP) / 2;
  for (const side of [west, east]) {
    addBox(side, 0.12, WALL_H, segment, 0, WALL_H / 2, -(GAP / 2 + segment / 2));
    addBox(side, 0.12, WALL_H, segment, 0, WALL_H / 2, GAP / 2 + segment / 2);
    addBox(side, 0.12, WALL_H - 2.05, GAP, 0, 2.05 + (WALL_H - 2.05) / 2, 0);
  }
  // 两段侧墙的盒子都在局部 x=0，整组平移到 ±ROOM/2。
  west.position.x = -ROOM / 2;
  east.position.x = ROOM / 2;

  // 门：铰链在洞口一侧，开门时向房内摆开。
  const doorPivot = new THREE.Group();
  doorPivot.position.set(0, 0, GAP / 2 - 0.03);
  const doorPanel = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 2.02, GAP * 0.94),
    doorMat
  );
  doorPanel.position.set(0, 1.01, -GAP * 0.47);
  doorPanel.castShadow = true;
  doorPanel.receiveShadow = true;
  doorPivot.add(doorPanel);
  west.add(doorPivot);

  const windowPane = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 1.3, GAP * 0.94),
    windowMat
  );
  windowPane.position.set(0, 1.42, 0);
  east.add(windowPane);

  // —— 家具：沙发（A 类）与油桶（B 类）只是现场陈设 ——
  const sofa = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.5, 1.4),
    new THREE.MeshStandardMaterial({ color: 0x4a3b34, roughness: 0.95 })
  );
  sofa.position.set(1.65, 0.25, 0.4);
  sofa.castShadow = true;
  sofa.receiveShadow = true;
  roomGroup.add(sofa);

  const drum = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.26, 0.62, 14),
    new THREE.MeshStandardMaterial({ color: 0x3c4a3a, metalness: 0.4, roughness: 0.5 })
  );
  drum.position.set(-1.45, 0.31, 1.05);
  drum.castShadow = true;
  roomGroup.add(drum);

  // —— 楼梯：只在出口是“上楼/下楼”时出现在西北角 ——
  const stairGroup = new THREE.Group();
  stairGroup.visible = false;
  roomGroup.add(stairGroup);
  const stepMaterial = new THREE.MeshStandardMaterial({
    color: 0x3b434b,
    roughness: 0.82,
    metalness: 0.22,
  });
  const stepEdge = new THREE.MeshStandardMaterial({
    color: 0xe5b567,
    emissive: 0x3a2a10,
    roughness: 0.45,
  });
  for (let i = 0; i < 5; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.16, 0.34), stepMaterial);
    step.position.set(-2.45, 0.08 + i * 0.16, 1.02 + i * 0.32);
    step.castShadow = true;
    step.receiveShadow = true;
    stairGroup.add(step);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.02, 0.05), stepEdge);
    edge.position.set(-2.45, 0.165 + i * 0.16, 0.86 + i * 0.32);
    stairGroup.add(edge);
  }
  const landing = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.16, 0.5), stepMaterial);
  landing.position.set(-2.45, 0.88, 2.6);
  landing.castShadow = true;
  stairGroup.add(landing);

  // —— 补给点：灭火器、湿毛巾、消火栓；每种只保留一个实例，按房间显隐 ——
  interface PropVisual {
    group: THREE.Group;
    parts: THREE.Mesh[];
    colors: number[];
  }
  const propVisuals = {} as Record<StagePropKind, PropVisual>;
  let visibleProps = 0;
  const buildProp = (kind: StagePropKind): PropVisual => {
    const group = new THREE.Group();
    const parts: THREE.Mesh[] = [];
    const colors: number[] = [];
    const add = (mesh: THREE.Mesh, color: number): void => {
      mesh.material = new THREE.MeshStandardMaterial({
        color,
        roughness: kind === 'towel' ? 0.85 : 0.55,
        metalness: kind === 'towel' ? 0.02 : 0.35,
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      parts.push(mesh);
      colors.push(color);
    };
    if (kind === 'extinguisher') {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.5, 12));
      body.position.y = 0.27;
      add(body, 0xb3241f);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 8));
      neck.position.y = 0.58;
      add(neck, 0x2a2f34);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.04, 0.05));
      handle.position.set(0.02, 0.64, 0);
      add(handle, 0x1b1f24);
    } else if (kind === 'towel') {
      const table = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.34));
      table.position.y = 0.2;
      add(table, 0x5a4630);
      const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.28));
      cloth.position.y = 0.43;
      add(cloth, 0xd7dee4);
    } else {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.62, 12));
      body.position.y = 0.31;
      add(body, 0xb3241f);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8));
      cap.position.y = 0.66;
      add(cap, 0x8d1d19);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.36));
      arm.position.y = 0.46;
      add(arm, 0xb3241f);
    }
    group.visible = false;
    roomGroup.add(group);
    return { group, parts, colors };
  };
  propVisuals.extinguisher = buildProp('extinguisher');
  propVisuals.towel = buildProp('towel');
  propVisuals.hydrant = buildProp('hydrant');

  function setProps(props: StageProp[]): void {
    const byKind = new Map<StagePropKind, StageProp>();
    for (const prop of props) byKind.set(prop.kind, prop);
    visibleProps = 0;
    for (const kind of ['extinguisher', 'towel', 'hydrant'] as StagePropKind[]) {
      const visual = propVisuals[kind];
      const prop = byKind.get(kind);
      if (!prop) {
        visual.group.visible = false;
        continue;
      }
      visual.group.visible = true;
      visual.group.position.set(prop.x, 0, prop.z);
      for (let i = 0; i < visual.parts.length; i++) {
        const material = visual.parts[i].material as THREE.MeshStandardMaterial;
        material.color.setHex(prop.used ? 0x4a4f55 : visual.colors[i]);
      }
      visibleProps += 1;
    }
  }

  // —— 烟层：贴天花板向下压，低姿能把视线留在烟层下方 ——
  const smokeBandMaterial = new THREE.MeshBasicMaterial({
    color: 0xa9b4bf,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.BackSide,
  });
  const smokeBandMesh = new THREE.Mesh(
    new THREE.BoxGeometry(ROOM - 0.12, 1, ROOM - 0.12),
    smokeBandMaterial
  );
  roomGroup.add(smokeBandMesh);
  const smokeCapMaterial = new THREE.MeshBasicMaterial({
    color: 0xc2cad1,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.BackSide,
  });
  const smokeCapMesh = new THREE.Mesh(
    new THREE.BoxGeometry(ROOM - 0.16, 1, ROOM - 0.16),
    smokeCapMaterial
  );
  roomGroup.add(smokeCapMesh);

  // —— 火焰：固定数量的加法混合精灵，按最旺的格子分配 ——
  const flameMap = flameTexture();
  const flames: THREE.Sprite[] = [];
  for (let i = 0; i < 8; i++) {
    const material = new THREE.SpriteMaterial({
      map: flameMap,
      color: 0xffffff,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sprite = new THREE.Sprite(material);
    sprite.visible = false;
    roomGroup.add(sprite);
    flames.push(sprite);
  }

  const fireLights = [
    new THREE.PointLight(0xff6a1a, 0, 7, 2),
    new THREE.PointLight(0xff8a2a, 0, 6, 2),
  ];
  for (const light of fireLights) roomGroup.add(light);

  // —— 玩家：优先 GLB，失败或未加载完时用胶囊占位 ——
  const playerRoot = new THREE.Group();
  scene.add(playerRoot);
  /** 姿态枢轴：只负责低姿/匍匐的压缩与前倾，不影响玩家朝向。 */
  const bodyPivot = new THREE.Group();
  playerRoot.add(bodyPivot);

  const fallback = new THREE.Group();
  const suitMaterial = new THREE.MeshStandardMaterial({
    color: 0x3f6f5c,
    roughness: 0.78,
    metalness: 0.08,
  });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.62, 6, 12), suitMaterial);
  body.position.y = 0.78;
  body.castShadow = true;
  fallback.add(body);
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xe5b567, roughness: 0.35, metalness: 0.2 })
  );
  helmet.position.y = 1.45;
  helmet.castShadow = true;
  fallback.add(helmet);
  const stripe = new THREE.Mesh(
    new THREE.TorusGeometry(0.245, 0.03, 8, 20),
    new THREE.MeshStandardMaterial({ color: 0xdfe6ee, emissive: 0x2a2f34 })
  );
  stripe.rotation.x = Math.PI / 2;
  stripe.position.y = 0.9;
  fallback.add(stripe);
  bodyPivot.add(fallback);

  const blobShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 24),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    })
  );
  blobShadow.rotation.x = -Math.PI / 2;
  blobShadow.position.y = 0.018;
  playerRoot.add(blobShadow);

  // —— 居民：最多 4 个胶囊，按状态着色 ——
  const residentMeshes = Array.from({ length: 4 }, () => {
    const material = new THREE.MeshStandardMaterial({
      color: 0x6fbf9a,
      roughness: 0.85,
    });
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.7, 6, 10), material);
    mesh.castShadow = true;
    mesh.visible = false;
    roomGroup.add(mesh);
    return mesh;
  });

  // —— 连续楼梯井：只在楼梯间显示，三层共用同一空间 ——
  const shaft = createStairShaft();
  scene.add(shaft.group);
  let shaftLevel: number | null = null;
  let feetY = 0;

  let model: CrewModel | null = null;
  let currentClip = '';
  let disposed = false;
  let heading = Math.PI / 2;
  let walkPhase = 0;
  let stance: Stance = 'upright';
  let eye = STANCE_EYE.upright;
  let smokeBottom = WALL_H;
  let exitInfo: ExitInfo | null = null;
  let doorOpen = false;

  function playClip(name: string): void {
    if (!model || currentClip === name) return;
    const next = model.actions.get(name);
    if (!next) return;
    const previous = currentClip ? model.actions.get(currentClip) : null;
    if (previous) previous.fadeOut(0.2);
    next.reset();
    next.setEffectiveWeight(1);
    next.setLoop(THREE.LoopRepeat, Infinity);
    next.timeScale = name === 'Walk' ? 1.25 : 1;
    next.fadeIn(0.2).play();
    currentClip = name;
  }

  void loadCrewModel(`${import.meta.env.BASE_URL}assets/firefighter.glb`)
    .then((loaded) => {
      if (!loaded || disposed) return;
      const root = loaded.root;
      // 资产原点在脚底：只按身高缩放，不按包围盒平移。
      // 绑定姿势常带不对称（侧持器材、迈步），水平平移会把角色推离镜头中心。
      const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
      if (size.y > 0.001) root.scale.multiplyScalar(1.72 / size.y);
      const normalized = new THREE.Box3().setFromObject(root);
      root.position.y = -normalized.min.y;
      root.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.castShadow = true;
          object.receiveShadow = true;
          object.frustumCulled = false;
        }
      });
      bodyPivot.add(root);
      model = loaded;
      fallback.visible = false;
      playClip('Idle');
    })
    .catch(() => {
      // GLB 不可用：保留胶囊角色，玩法不受影响。
    });

  // —— 相机状态与触控 ——
  let yaw = -Math.PI / 2;
  let pitch = 0.34;
  let distance = 3.6;
  let camReady = false;
  const camPos = new THREE.Vector3();
  let lastActorX = Number.NaN;
  let lastActorZ = Number.NaN;

  const pointers = new Map<number, { x: number; y: number }>();
  let dragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let pinchSpan = 0;
  let pinchDistance = distance;

  function pointerSpan(): number {
    const values = [...pointers.values()];
    if (values.length < 2) return 0;
    return Math.hypot(values[0].x - values[1].x, values[0].y - values[1].y);
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.target !== canvas) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // 某些内嵌浏览器不支持捕获，拖动仍可用。
    }
    if (pointers.size === 1) {
      dragging = true;
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
    } else if (pointers.size === 2) {
      dragging = false;
      pinchSpan = pointerSpan();
      pinchDistance = distance;
    }
  }

  function onPointerMove(event: PointerEvent): void {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size >= 2) {
      const span = pointerSpan();
      if (pinchSpan > 0 && span > 0) {
        distance = clamp(pinchDistance * (pinchSpan / span), 2.2, 5.2);
      }
      return;
    }
    if (!dragging) return;
    const dx = event.clientX - lastPointerX;
    const dy = event.clientY - lastPointerY;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    yaw -= dx * 0.006;
    pitch = clamp(pitch + dy * 0.0045, 0.08, 1.12);
  }

  function onPointerEnd(event: PointerEvent): void {
    pointers.delete(event.pointerId);
    pinchSpan = 0;
    if (pointers.size === 0) {
      dragging = false;
      return;
    }
    const rest = [...pointers.values()][0];
    lastPointerX = rest.x;
    lastPointerY = rest.y;
    dragging = true;
  }

  function onWheel(event: WheelEvent): void {
    event.preventDefault();
    distance = clamp(distance + Math.sign(event.deltaY) * 0.35, 2.2, 5.2);
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerEnd);
  canvas.addEventListener('pointercancel', onPointerEnd);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  function resize(): void {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  }

  resize();
  window.addEventListener('resize', resize);

  function updateCamera(
    px: number,
    pz: number,
    dt: number,
    snap: boolean,
    eye: number,
    baseY: number
  ): void {
    const targetY = baseY + eye;
    const cosPitch = Math.cos(pitch);
    const desired = new THREE.Vector3(
      px + Math.sin(yaw) * cosPitch * distance,
      targetY + Math.sin(pitch) * distance,
      pz + Math.cos(yaw) * cosPitch * distance
    );
    // 贴墙时把镜头抬高，避免钻进角色肩膀；退到墙外时由墙体隐藏解决遮挡。
    const horizontal = Math.hypot(desired.x - px, desired.z - pz);
    if (horizontal < 1.2) desired.y += (1.2 - horizontal) * 1.1;
    desired.y = clamp(desired.y, baseY + 0.75, baseY + WALL_H + 2.6);

    // 只平滑相机位置；视线每帧直接锁定角色当前位置。
    // 若连视线一起平滑，角色移动时会滞后于镜头，画面上就会偏离中心。
    const look = new THREE.Vector3(px, targetY, pz);
    if (!camReady || snap) {
      camPos.copy(desired);
      camReady = true;
    } else {
      camPos.lerp(desired, 1 - Math.exp(-9 * dt));
    }
    camera.position.copy(camPos);
    camera.lookAt(look);

    // 只看相机在哪一侧：在墙外就隐藏该墙，让第三人称镜头能看进房间。
    // 楼梯井没有外墙，隐藏逻辑只对普通房间生效。
    if (shaftLevel === null) {
      for (const side of wallSides) {
        const coord = side.axis === 'x' ? camPos.x : camPos.z;
        side.group.visible =
          side.sign < 0 ? coord >= -ROOM / 2 + 0.02 : coord <= ROOM / 2 - 0.02;
      }
    }
  }

  function sync(input: ThirdPersonSyncInput): void {
    const { room, actor, markers } = input;
    const dt = clamp(input.dt, 0, 0.1);
    const groundY =
      shaftLevel === null ? 0 : input.feetY ?? shaftLevel * SHAFT_LEVEL_H;
    feetY = groundY;

    // 地砖颜色：热、火、烟、水、蒸汽依次叠色。
    for (let i = 0; i < tiles.length; i++) {
      const cell = room.cells[i];
      const color = COLORS.base.clone();
      if (cell) {
        color.lerp(COLORS.hot, clamp01(cell.heat * 0.8));
        color.lerp(COLORS.fire, clamp01(cell.fire * 1.1));
        color.lerp(COLORS.smoke, clamp01(cell.smoke * 0.5));
        color.lerp(COLORS.water, clamp01(cell.water * 0.55));
        color.lerp(COLORS.steam, clamp01(cell.steam * 0.45));
      }
      tiles[i].material.color.copy(color);
    }

    let smokeAvg = 0;
    for (const cell of room.cells) smokeAvg += cell.smoke;
    smokeAvg /= Math.max(1, room.cells.length);
    const band = smokeBand(smokeAvg, WALL_H);
    smokeBandMesh.scale.y = band.height;
    smokeBandMesh.position.y = band.bottom + band.height / 2;
    smokeBandMaterial.opacity = band.opacity;
    // 贴天花板的一层更浓，俯视时能看出“上面全是烟”。
    const capHeight = 0.6;
    smokeCapMesh.scale.y = capHeight;
    smokeCapMesh.position.y = WALL_H - capHeight / 2;
    smokeCapMaterial.opacity = band.capOpacity;
    smokeBottom = band.bottom;
    if (shaftLevel !== null) shaft.update(room.t, shaftLevel, smokeAvg);

    // 火焰：按燃烧强度取前 8 格。
    const burning = room.cells
      .map((cell, index) => ({ cell, index }))
      .filter((entry) => entry.cell.fire > 0.02)
      .sort((a, b) => b.cell.fire - a.cell.fire)
      .slice(0, flames.length);
    for (let i = 0; i < flames.length; i++) {
      const sprite = flames[i];
      const entry = burning[i];
      if (!entry) {
        sprite.visible = false;
        continue;
      }
      const gx = entry.index % cols;
      const gy = Math.floor(entry.index / cols);
      const flicker = 0.88 + 0.12 * Math.sin(room.t * 9 + i * 1.7);
      const scale = (0.55 + entry.cell.fire * 1.5) * flicker;
      sprite.visible = true;
      sprite.position.set(
        (gx + 0.5) * CELL_SIZE - ROOM / 2,
        0.35 + scale * 0.45,
        (gy + 0.5) * CELL_SIZE - ROOM / 2
      );
      sprite.scale.set(scale * 0.85, scale * 1.15, 1);
    }
    for (let i = 0; i < fireLights.length; i++) {
      const entry = burning[i];
      const light = fireLights[i];
      if (!entry) {
        light.intensity = 0;
        continue;
      }
      const gx = entry.index % cols;
      const gy = Math.floor(entry.index / cols);
      light.position.set(
        (gx + 0.5) * CELL_SIZE - ROOM / 2,
        1.1,
        (gy + 0.5) * CELL_SIZE - ROOM / 2
      );
      light.intensity = clamp01(entry.cell.fire) * 3.2;
    }

    const doorTarget =
      doorOpen || room.openings.door.open || room.openings.door.broken ? -1.35 : 0;
    doorPivot.rotation.y +=
      (doorTarget - doorPivot.rotation.y) * (1 - Math.exp(-12 * dt));
    windowPane.visible =
      exitInfo?.kind !== 'window' &&
      !room.openings.window.open &&
      !room.openings.window.broken;

    // 玩家位置与朝向；跨房间传送时直接吸附镜头。
    const px = actor.x;
    const pz = actor.z;
    const snap =
      !Number.isFinite(lastActorX) || Math.hypot(px - lastActorX, pz - lastActorZ) > 2;
    lastActorX = px;
    lastActorZ = pz;
    playerRoot.position.set(px, groundY, pz);
    // 刚进入房间时朝向房内（+X），避免带着上一房间的朝向面对墙。
    if (snap) heading = Math.PI / 2;
    if (input.moving) {
      heading = dampAngle(heading, Math.atan2(input.moving.x, input.moving.z), 12, dt);
    }
    playerRoot.rotation.y = heading;

    // 姿态：低姿压缩并微前倾，匍匐把身体放平；镜头视线同步降低。
    stance = actor.stance ?? 'upright';
    const targetScaleY = stance === 'low' ? 0.78 : 1;
    const targetPitch = stance === 'crawl' ? 1.32 : stance === 'low' ? 0.12 : 0;
    const stanceBlend = 1 - Math.exp(-10 * dt);
    bodyPivot.scale.y += (targetScaleY - bodyPivot.scale.y) * stanceBlend;
    bodyPivot.rotation.x += (targetPitch - bodyPivot.rotation.x) * stanceBlend;
    bodyPivot.position.y += ((stance === 'crawl' ? 0.06 : 0) - bodyPivot.position.y) * stanceBlend;
    eye += (STANCE_EYE[stance] - eye) * stanceBlend;

    const walking = Boolean(input.moving);
    if (model) {
      playClip(walking ? 'Walk' : 'Idle');
      model.mixer.update(dt);
    } else {
      walkPhase += dt * (walking ? 9 : 0);
      const bob = walking ? Math.abs(Math.sin(walkPhase)) * 0.05 : 0;
      fallback.position.y = bob;
      fallback.rotation.z = walking ? Math.sin(walkPhase) * 0.04 : 0;
    }

    // 居民：按状态摆放；昏迷/死亡躺倒。
    const visible = (markers ?? []).slice(0, residentMeshes.length);
    for (let i = 0; i < residentMeshes.length; i++) {
      const mesh = residentMeshes[i];
      const marker = visible[i];
      if (!marker) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.position.set(marker.x, groundY + 0.24, marker.z);
      mesh.rotation.z =
        marker.state === 'unconscious' || marker.state === 'dead' ? Math.PI / 2 : 0;
      (mesh.material as THREE.MeshStandardMaterial).color.setHex(MARKER_COLORS[marker.state]);
    }

    updateCamera(px, pz, dt, snap, eye, groundY);
  }

  /** 设置当前房间的出口；同一 linkId 只重置一次门的状态。 */
  function setExit(next: ExitInfo | null): void {
    if (!next && !exitInfo) return;
    if (next && exitInfo && next.linkId === exitInfo.linkId && next.kind === exitInfo.kind) {
      return;
    }
    exitInfo = next;
    // 楼梯/窗/破拆不经过西门；消防梯与破拆把西门视为已开。
    doorOpen = next ? next.kind === 'ladder' || next.kind === 'breach' : false;
    stairGroup.visible = next?.kind === 'stair';
  }

  /** 进入/退出连续楼梯井；同层重复调用不重置。 */
  function setShaft(level: number | null): void {
    if (level === shaftLevel) return;
    shaftLevel = level;
    roomGroup.visible = level === null;
    shaft.group.visible = level !== null;
    if (level !== null) feetY = level * SHAFT_LEVEL_H;
  }

  function openExit(): void {
    if (!exitInfo) return;
    if (exitInfo.kind === 'door' || exitInfo.kind === 'ladder' || exitInfo.kind === 'breach') {
      doorOpen = true;
    }
  }

  function anchorFor(kind: ExitKind): { x: number; z: number } {
    if (kind === 'window') return { x: 2.55, z: 0 };
    if (kind === 'stair') {
      return shaftLevel === null
        ? { x: -2.42, z: 0.5 }
        : { x: SHAFT_ANCHOR_X, z: stairAnchorZ(shaftLevel) };
    }
    // 楼梯井里没有西墙门：从本层平台东侧的门洞离开。
    if (shaftLevel !== null) return { x: 2.35, z: 0 };
    return { x: -2.55, z: 0 };
  }

  function exitState(actor: ThirdPersonActor): ExitState {
    const kind = exitInfo?.kind ?? null;
    if (!kind) return { kind: null, near: false, open: false, threshold: false };
    const anchor = anchorFor(kind);
    const near = Math.hypot(actor.x - anchor.x, actor.z - anchor.z) < 1.15;
    const open = kind !== 'door' || doorOpen;
    let threshold = false;
    if (kind === 'window') {
      threshold = actor.x > 2.92 && Math.abs(actor.z) < 0.32;
    } else if (kind === 'stair') {
      // 楼梯井里由“上楼/下楼”提示触发攀爬，不再靠跨门槛自动进入。
      threshold = shaftLevel === null && near && Math.abs(actor.z) < 0.85;
    } else {
      threshold = actor.x < -2.92 && Math.abs(actor.z) < 0.32;
    }
    // 楼梯井的出口在东侧平台，必须按键确认，不靠跨门槛自动切换。
    if (shaftLevel !== null && kind !== 'stair') threshold = false;
    return { kind, near, open, threshold };
  }

  /** 移动后把角色约束在墙体、家具与门洞之间，避免穿模和空气墙。 */
  function constrain(actor: { x: number; z: number }): void {
    if (shaftLevel !== null) {
      // 楼梯井：限制在楼层内，楼梯井西侧只留南北休息平台可站。
      actor.x = clamp(actor.x, -2.75, 2.75);
      actor.z = clamp(actor.z, -2.95, 2.95);
      if (actor.x < -1.55 && Math.abs(actor.z) < 2.4) actor.x = -1.55;
      return;
    }
    const result = constrainToRoom(actor, {
      doorOpen:
        doorOpen &&
        (exitInfo?.kind === 'door' ||
          exitInfo?.kind === 'ladder' ||
          exitInfo?.kind === 'breach'),
      windowOpen: exitInfo?.kind === 'window',
      stairs: exitInfo?.kind === 'stair',
    });
    actor.x = result.x;
    actor.z = result.z;
  }

  function render(): void {
    renderer.render(scene, camera);
  }

  function dispose(): void {
    disposed = true;
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerEnd);
    canvas.removeEventListener('pointercancel', onPointerEnd);
    canvas.removeEventListener('wheel', onWheel);
    window.removeEventListener('resize', resize);
    flameMap.dispose();
    renderer.dispose();
  }

  function debug(): ThirdPersonDebug {
    camera.updateMatrixWorld();
    const width = canvas.clientWidth || window.innerWidth || 1;
    const height = canvas.clientHeight || window.innerHeight || 1;
    const projected = new THREE.Vector3(
      playerRoot.position.x,
      feetY + eye,
      playerRoot.position.z
    ).project(camera);
    return {
      mode: '3d',
      glb: Boolean(model),
      char: {
        x: playerRoot.position.x,
        y: playerRoot.position.y,
        z: playerRoot.position.z,
        visible: fallback.visible || Boolean(model),
        heading,
      },
      camera: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
      screen: {
        x: ((projected.x + 1) / 2) * width,
        y: ((1 - projected.y) / 2) * height,
        width,
        height,
      },
      yaw,
      pitch,
      distance,
      stance,
      eye,
      smokeBottom,
      props: visibleProps,
      shaft: shaftLevel,
      feetY,
    };
  }

  return {
    sync,
    render,
    resize,
    dispose,
    cameraYaw: () => yaw,
    setExit,
    exitState,
    openExit,
    constrain,
    setProps,
    setShaft,
    debug,
  };
}
