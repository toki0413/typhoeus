import * as THREE from 'three';
import { CELL_SIZE, clamp01, type RoomState } from '../sim/spatial/fields';
import { ROOM_SIZE_M } from '../sim/spatial/coords';
import { STANCE_EYE, type Stance } from '../sim/spatial/actor';
import type { DoorPort, FloorPlan, RoomPlan, Side } from '../sim/spatial/floorLayout';
import { loadCrewModel, type CrewModel } from './glbCrew';
import { constrainToRoom } from './roomCollision';
import { createFloorWorld, type FloorWorld } from './floorWorld';
import { roomAt } from '../sim/spatial/floorLayout';
import { smokeBand } from './smokeField';
import { createStairShaft, SHAFT_LEVEL_H } from './stairShaft';
import { walkCycleRate } from '../app/movementFeel';
import { boneDirectionQuaternion, leadGripTarget, leadReachPoint, leadRopeSag, leadSideForLateral, ropeCurvePoints, solveTwoBoneIK } from './armIK';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * 建筑页的第三人称 3D 视图：整层房间一次性建成实景，当前房间叠加火、烟、
 * 居民与补给等动态细节；相机用弹簧臂避开墙体，拖动环绕、滚轮/双指缩放。
 * 点击拾取由调用方换算成地面路径；相机朝向决定 WASD 的世界方向。
 * 只负责画面与输入，不写模拟状态；WebGL 不可用时返回 null，由入口回退到 2D 娃娃屋。
 */

/** 相机被墙体/家具压近时隐藏角色，避免模型在近裁面旁形成半透明遮挡。 */
export function characterFadeForCameraDistance(distance: number): number {
  if (!Number.isFinite(distance) || distance <= 1) return 0;
  return clamp01((distance - 1) / 0.8);
}

export type ResidentTone =
  | 'calm'
  | 'panic'
  | 'hidden'
  | 'unconscious'
  | 'dead'
  | 'rescued';

export interface ThirdPersonMarker {
  id: string;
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

export interface ThirdPersonSceneResident {
  id: string;
  x: number;
  z: number;
  escorted: boolean;
  carried: boolean;
  rescued: boolean;
  dead: boolean;
  mood: string;
}

export interface ThirdPersonSceneAction {
  spraying: boolean;
  agent: 'water' | 'dryPowder';
  target: { x: number; y: number } | null;
  /** 火格的世界坐标；由主入口按当前楼层换算，避免楼梯间重复加房间中心。 */
  targetWorld?: { x: number; y: number; z: number } | null;
  /** 命中火格时的脉冲，用于水柱末端亮斑。 */
  hitPulse?: number;
  residents: ThirdPersonSceneResident[];
  rescueProgress?: number;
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
  /** 点击自动行走时让镜头自动回到角色身后。 */
  follow?: boolean;
  /** 本层所有房间的模拟状态；用于邻房火场实时上色。 */
  rooms?: Record<string, RoomState>;
  /** 场景内直接动作：喷射、救援进度与居民跟随/背负。 */
  sceneAction?: ThirdPersonSceneAction;
  /** 教学关居民外观：去掉头盔、空呼、反光条与消防服配色。 */
  role?: 'resident' | 'firefighter';
  /** 教学关：更积极地淡出让门外镜头看不到室内的墙段。 */
  lesson?: boolean;
  /** 近距离搜索点的局部坐标与完成状态。 */
  searchPoints?: Array<{ id: string; x: number; z: number; label: string; searched: boolean }>;
}

/** 点击拾取结果：地面点、所在房间，或点中的门。 */
export interface PickResult {
  point: { x: number; z: number };
  roomId: string | null;
  doorLinkId: string | null;
  residentId?: string | null;
}

/** 房间里可走到的补给点；used 后变暗且不再响应交互。 */
export type StagePropKind = 'extinguisher' | 'towel' | 'hydrant';

export interface StageProp {
  id: string;
  kind: StagePropKind;
  x: number;
  z: number;
  used: boolean;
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
  /** 当前房间与它的全局中心。 */
  room: string | null;
  center: { x: number; z: number };
  /** 场景动作调试状态。 */
  spraying: boolean;
  rescueProgress: number;
  /** 牵引 IK 端点（调试用）。 */
  leadRig?: {
    ropes: boolean[];
    firefighter: Record<string, { shoulder: number[]; hand: number[] }>;
    residents: Array<{ root: number[]; leftHand: number[]; rightHand: number[] }>;
  };
  /** 班组队员位置与等待状态。 */
  crew: { visible: boolean; x: number; z: number; waiting: boolean };
}

export interface StageCrew {
  /** 当前房间本地坐标。 */
  x: number;
  z: number;
  visible: boolean;
  /** 被烟阻挡、在楼梯口等待。 */
  waiting: boolean;
}

export interface ThirdPersonStage {
  sync(input: ThirdPersonSyncInput): void;
  render(): void;
  resize(): void;
  dispose(): void;
  /** 相机水平朝向（弧度）。移动输入据此旋转到世界方向。 */
  cameraYaw(): number;
  /** 角色当前朝向（弧度），供场景喷射选点。 */
  actorHeading(): number;
  /** 移动层直接设置目标朝向；渲染层做角度阻尼。 */
  faceHeading(target: number, dt: number): void;
  /** 让角色朝向 (dx,dz)，镜头转到角色身后；进入房间或开始上楼时用。 */
  faceDirection(dx: number, dz: number): void;
  /** 手动环视后一键回到角色身后，并恢复默认俯角。 */
  recenterCamera(): void;
  /** 设置当前房间的补给点；同 id 重复设置不会重建几何。 */
  setProps(props: StageProp[]): void;
  /** 设置同层平面；states 用于给邻房地砖上色。 */
  setFloor(plan: FloorPlan | null, states?: Record<string, RoomState>): void;
  /** 切换当前房间；只移动动态细节组，整层实景不重建。 */
  setRoom(roomId: string): void;
  /** 已打开的门 link id 列表。 */
  setDoors(openIds: string[]): void;
  /** 班组队员：房间本地坐标；等待时显示脚下光环。 */
  setCrew(crew: StageCrew | null): void;
  /** 画布点击拾取：地面点、房间与门。 */
  pick(ndc: { x: number; y: number }): PickResult | null;
  /** 世界点投影到页面坐标，供调试与自动化验证。 */
  project(x: number, y: number, z: number): { x: number; y: number; visible: boolean };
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
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // 三层火舌：外层暗橙、中层橙黄、内层淡黄。都比纯白更耐看，也更像火。
    const tongues = [
      { cx: 64, cy: 82, w: 34, h: 58, inner: 'rgba(255,120,32,0.55)', outer: 'rgba(190,52,6,0)' },
      { cx: 58, cy: 74, w: 26, h: 48, inner: 'rgba(255,168,64,0.62)', outer: 'rgba(220,90,14,0)' },
      { cx: 69, cy: 68, w: 18, h: 38, inner: 'rgba(255,224,140,0.7)', outer: 'rgba(255,150,50,0)' },
    ];
    for (const tongue of tongues) {
      const grad = ctx.createRadialGradient(
        tongue.cx,
        tongue.cy + tongue.h * 0.25,
        2,
        tongue.cx,
        tongue.cy,
        tongue.h
      );
      grad.addColorStop(0, tongue.inner);
      grad.addColorStop(0.55, tongue.inner);
      grad.addColorStop(1, tongue.outer);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(tongue.cx, tongue.cy - tongue.h);
      ctx.bezierCurveTo(
        tongue.cx + tongue.w,
        tongue.cy - tongue.h * 0.45,
        tongue.cx + tongue.w * 0.8,
        tongue.cy + tongue.h * 0.25,
        tongue.cx,
        tongue.cy + tongue.h * 0.35
      );
      ctx.bezierCurveTo(
        tongue.cx - tongue.w * 0.8,
        tongue.cy + tongue.h * 0.25,
        tongue.cx - tongue.w,
        tongue.cy - tongue.h * 0.45,
        tongue.cx,
        tongue.cy - tongue.h
      );
      ctx.fill();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** 烟气纹理：多层柔和团块 + 边缘淡出，铺在水平烟板上不会出现硬边。 */
function makeSmokeTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  let seed = 991;
  const rnd = (): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let i = 0; i < 26; i += 1) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 26 + rnd() * 58;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(255,255,255,${0.1 + rnd() * 0.14})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const edge = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.2,
    size / 2,
    size / 2,
    size * 0.5
  );
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

interface HumanFigure {  group: THREE.Group;
  pivot: THREE.Group;
  /** 上衣材质：居民按状态改色时改这一份，头发/皮肤不受影响。 */
  coat: THREE.MeshStandardMaterial;
  sleeve: THREE.MeshStandardMaterial;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
}

/**
 * 居民/便装玩家的低模人形：胶囊躯干 + 四肢 + 鞋，比单个胶囊更容易读出“人”。
 * 所有部件共用一份上衣材质，状态变色只改这一处。
 */
function createHumanFigure(): HumanFigure {
  const group = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.position.y = 0.95;
  group.add(pivot);

  const coat = new THREE.MeshStandardMaterial({ color: 0x6fbf9a, roughness: 0.86 });
  // 袖子比躯干略深一档，背面看也能分辨手臂轮廓。
  const sleeve = coat.clone();
  sleeve.color.multiplyScalar(0.82);
  const skin = new THREE.MeshStandardMaterial({ color: 0xd2a184, roughness: 0.8 });
  const hairMaterial = new THREE.MeshStandardMaterial({ color: 0x2b2320, roughness: 0.95 });
  const eyeMaterial = new THREE.MeshStandardMaterial({ color: 0x1a1b1f, roughness: 0.5 });
  const trousers = new THREE.MeshStandardMaterial({ color: 0x39414b, roughness: 0.94 });
  const shoes = new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.9 });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.42, 5, 10), coat);
  torso.position.y = 0.05;
  torso.scale.z = 0.82;
  pivot.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 12), skin);
  head.position.y = 0.53;
  pivot.add(head);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.09, 10), skin);
  neck.position.y = 0.4;
  pivot.add(neck);
  // 眼睛给正面一个可读的朝向，近看不再是一颗光头球。
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), eyeMaterial);
    eye.position.set(side * 0.052, 0.555, 0.138);
    pivot.add(eye);
  }
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.163, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMaterial
  );
  hair.position.y = 0.565;
  hair.scale.z = 1.04;
  pivot.add(hair);

  const arms: THREE.Mesh[] = [];
  const legs: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    // 肩头与手掌：让手臂有起点和终点，不是两根悬空的管子。
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.078, 10, 8), coat);
    shoulder.position.set(side * 0.215, 0.16, 0);
    pivot.add(shoulder);

    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.38, 4, 8), sleeve);
    arm.position.set(side * 0.24, 0.02, 0);
    arm.rotation.z = side * 0.09;
    pivot.add(arm);
    arms.push(arm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), skin);
    hand.position.set(side * 0.255, -0.24, 0.01);
    pivot.add(hand);

    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.42, 4, 8), trousers);
    leg.position.set(side * 0.1, -0.48, 0);
    pivot.add(leg);
    legs.push(leg);

    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.24), shoes);
    foot.position.set(side * 0.1, -0.76, 0.05);
    pivot.add(foot);
  }

  group.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });

  return {
    group,
    pivot,
    coat,
    sleeve,
    leftArm: arms[0],
    rightArm: arms[1],
    leftLeg: legs[0],
    rightLeg: legs[1],
  };
}

export function createThirdPersonStage(
  canvas: HTMLCanvasElement,
  options: { onPick?: (ndc: { x: number; y: number }) => void } = {}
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
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  canvas.style.touchAction = 'none';

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x06080b);
  scene.fog = new THREE.Fog(0x0b0f14, 13, 30);

  // 环境反射：室内 PBR 材质需要一个可反射的环境，否则金属与哑光面会退化成塑料片。
  // RoomEnvironment 是纯几何软装环境，体积为零，可以在浏览器里实时烘焙成 PMREM。
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.26;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 60);

  scene.add(new THREE.HemisphereLight(0xc6d8ea, 0x30251d, 1.25));
  const keyLight = new THREE.DirectionalLight(0xffe0b8, 2.65);
  keyLight.position.set(4.5, 8, 4.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -8;
  keyLight.shadow.camera.right = 8;
  keyLight.shadow.camera.top = 8;
  keyLight.shadow.camera.bottom = -8;
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 26;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.018;
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x7fa8cc, 0.7);
  rimLight.position.set(-5, 4, -4);
  scene.add(rimLight);
  // 角色近景补光：避免消防服和居民外观陷在阴影里。
  const characterLight = new THREE.PointLight(0xffd9ad, 2.4, 8, 2);
  scene.add(characterLight);
  // 门内/转角的柔和补光：不模拟真实灯具，只保证教学时能看清门口与去路。
  const fillLight = new THREE.PointLight(0xa9c6e2, 1.5, 10, 2);
  scene.add(fillLight);

  /** 普通房间的全部几何；进入楼梯井时整体隐藏。 */
  const floorRoot = new THREE.Group();
  scene.add(floorRoot);
  const roomGroup = new THREE.Group();
  floorRoot.add(roomGroup);

  // —— 当前房间的动态地砖：底板与邻房由整层实景负责 ——
  const cols = 8;
  const rows = 8;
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
    side: Side;
  }
  const wallSides: WallSide[] = [];
  const makeSide = (axis: 'x' | 'z', sign: -1 | 1, side: Side): WallSide => {
    const group = new THREE.Group();
    roomGroup.add(group);
    const entry: WallSide = { group, axis, sign, side };
    wallSides.push(entry);
    return entry;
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

  const south = makeSide('z', -1, 'south');
  const north = makeSide('z', 1, 'north');
  const west = makeSide('x', -1, 'west');
  const east = makeSide('x', 1, 'east');
  west.group.position.x = -ROOM / 2;
  east.group.position.x = ROOM / 2;
  south.group.position.z = -ROOM / 2;
  north.group.position.z = ROOM / 2;

  const doorRoot = new THREE.Group();
  roomGroup.add(doorRoot);
  /** 同层其他房间的精简外壳：只提供空间轮廓。 */
  const shellRoot = new THREE.Group();
  floorRoot.add(shellRoot);

  interface DoorVisual {
    linkId: string;
    kind: DoorPort['kind'];
    mesh: THREE.Mesh;
    axis: 'x' | 'z';
    base: THREE.Vector3;
    width: number;
    open: number;
    target: number;
  }
  const doorVisuals: DoorVisual[] = [];
  const shellMaterial = new THREE.MeshBasicMaterial({ color: 0x141a20 });

  function clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children.pop();
      if (!child) continue;
      group.remove(child);
      child.traverse((object) => {
        if (object instanceof THREE.Mesh) object.geometry.dispose();
      });
    }
  }

  /** 按端口在四面墙上切门洞/窗洞，并放门板与玻璃。 */
  function buildWallSide(target: WallSide, ports: DoorPort[]): void {
    const length = ROOM + 0.24;
    const sorted = [...ports].sort((a, b) => a.offset - b.offset);
    let cursor = -length / 2;

    const addSegment = (from: number, to: number, y0: number, y1: number): void => {
      const len = to - from;
      if (len <= 0.001) return;
      const center = (from + to) / 2;
      const height = y1 - y0;
      const y = (y0 + y1) / 2;
      if (target.axis === 'x') {
        addBox(target.group, 0.12, height, len, 0, y, center);
      } else {
        addBox(target.group, len, height, 0.12, center, y, 0);
      }
    };

    for (const port of sorted) {
      const start = port.offset - port.width / 2;
      const end = port.offset + port.width / 2;
      if (start > cursor) addSegment(cursor, start, 0, WALL_H);
      addSegment(start, end, 2.05, WALL_H);
      if (port.kind === 'window') addSegment(start, end, 0, 0.82);
      cursor = end;

      const isWindow = port.kind === 'window';
      const geometry = isWindow
        ? new THREE.BoxGeometry(
            target.axis === 'x' ? 0.05 : port.width * 0.94,
            1.2,
            target.axis === 'x' ? port.width * 0.94 : 0.05
          )
        : new THREE.BoxGeometry(
            target.axis === 'x' ? 0.06 : port.width * 0.94,
            2.0,
            target.axis === 'x' ? port.width * 0.94 : 0.06
          );
      const mesh = new THREE.Mesh(geometry, isWindow ? windowMat : doorMat);
      const boundary = target.sign * (ROOM / 2);
      mesh.position.set(
        target.axis === 'x' ? boundary : port.offset,
        isWindow ? 1.42 : 1.01,
        target.axis === 'x' ? port.offset : boundary
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      doorRoot.add(mesh);
      doorVisuals.push({
        linkId: port.linkId,
        kind: port.kind,
        mesh,
        axis: target.axis,
        base: mesh.position.clone(),
        width: port.width * 0.94,
        open: 0,
        target: 0,
      });
    }
    if (cursor < length / 2) addSegment(cursor, length / 2, 0, WALL_H);
  }

  function rebuildWalls(roomPlan: RoomPlan | null): void {
    for (const side of wallSides) clearGroup(side.group);
    clearGroup(doorRoot);
    doorVisuals.length = 0;
    if (!roomPlan) {
      // 旧存档/回退：保持原来的“西侧门、东侧窗”。
      buildWallSide(west, [
        { linkId: 'legacy-west', kind: 'door', side: 'west', offset: 0, width: GAP, to: '' },
      ]);
      buildWallSide(east, [
        { linkId: 'legacy-east', kind: 'window', side: 'east', offset: 0, width: GAP, to: '' },
      ]);
      buildWallSide(south, []);
      buildWallSide(north, []);
      return;
    }
    for (const side of wallSides) {
      buildWallSide(
        side,
        roomPlan.ports.filter((port) => port.side === side.side)
      );
    }
  }

  /** 同层其他房间的暗色外壳；朝向当前房间的一侧不建墙，避免与细节墙重叠。 */
  function rebuildShells(): void {
    clearGroup(shellRoot);
    if (!floorPlan || !currentRoomId) return;
    const current = floorPlan.byId[currentRoomId];
    if (!current) return;
    for (const room of floorPlan.rooms) {
      if (room.id === currentRoomId) continue;
      const group = new THREE.Group();
      group.position.set(room.center.x, floorY, room.center.z);
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(ROOM + 0.2, 0.12, ROOM + 0.2),
        shellMaterial
      );
      slab.position.y = -0.06;
      group.add(slab);
      const dx = current.center.x - room.center.x;
      const dz = current.center.z - room.center.z;
      for (const side of wallSides) {
        const facingCurrent =
          (side.side === 'east' && dx > 0) ||
          (side.side === 'west' && dx < 0) ||
          (side.side === 'north' && dz > 0) ||
          (side.side === 'south' && dz < 0);
        if (facingCurrent) continue;
        if (side.axis === 'x') {
          const wall = new THREE.Mesh(
            new THREE.BoxGeometry(0.12, WALL_H, ROOM + 0.24),
            shellMaterial
          );
          wall.position.set(side.sign * (ROOM / 2), WALL_H / 2, 0);
          group.add(wall);
        } else {
          const wall = new THREE.Mesh(
            new THREE.BoxGeometry(ROOM + 0.24, WALL_H, 0.12),
            shellMaterial
          );
          wall.position.set(0, WALL_H / 2, side.sign * (ROOM / 2));
          group.add(wall);
        }
      }
      shellRoot.add(group);
    }
  }

  let floorPlan: FloorPlan | null = null;
  let currentRoomId: string | null = null;
  let openDoorIds: string[] = [];
  let floorWorld: FloorWorld | null = null;
  let worldStates: Record<string, RoomState> = {};
  /** 相机弹簧臂的遮挡物：整层墙体、门板、家具与楼梯井。 */
  let cameraObstacles: THREE.Object3D[] = [];
  const roomCenter = { x: 0, z: 0 };
  let floorY = 0;

  /** 重建整层实景；只在楼层变化时调用。 */
  function rebuildWorld(): void {
    if (floorWorld) {
      floorRoot.remove(floorWorld.group);
      floorWorld.dispose();
      floorWorld = null;
    }
    if (!floorPlan) {
      cameraObstacles = [];
      return;
    }
    floorWorld = createFloorWorld(floorPlan, worldStates);
    wallFadeState.clear();
    floorWorld.group.position.y = floorPlan.floor * SHAFT_LEVEL_H;
    floorRoot.add(floorWorld.group);
    floorWorld.setDoors(openDoorIds);
    cameraObstacles = [...floorWorld.colliders];
  }

  /** 楼梯间与同层邻房共边的方向；这些墙由整层实景统一建，楼梯井不能重复建。 */
  function sharedSidesFor(room: RoomPlan): Side[] {
    if (!floorPlan) return [];
    const sides: Side[] = [];
    for (const side of ['north', 'south', 'east', 'west'] as Side[]) {
      let shared = false;
      for (const other of floorPlan.rooms) {
        if (other.id === room.id) continue;
        const overlapZ =
          Math.min(room.bounds.z + room.bounds.d, other.bounds.z + other.bounds.d) -
          Math.max(room.bounds.z, other.bounds.z);
        const overlapX =
          Math.min(room.bounds.x + room.bounds.w, other.bounds.x + other.bounds.w) -
          Math.max(room.bounds.x, other.bounds.x);
        if (side === 'east' || side === 'west') {
          const touch =
            side === 'east'
              ? Math.abs(room.bounds.x + room.bounds.w - other.bounds.x) < 0.05
              : Math.abs(other.bounds.x + other.bounds.w - room.bounds.x) < 0.05;
          if (touch && overlapZ > 0.9) shared = true;
        } else {
          const touch =
            side === 'north'
              ? Math.abs(room.bounds.z + room.bounds.d - other.bounds.z) < 0.05
              : Math.abs(other.bounds.z + other.bounds.d - room.bounds.z) < 0.05;
          if (touch && overlapX > 0.9) shared = true;
        }
        if (shared) break;
      }
      if (shared) sides.push(side);
    }
    return sides;
  }

  /** 楼层里每座楼梯间都放一个楼梯井；不在本层的隐藏。 */
  function ensureShafts(): void {
    if (!floorPlan) {
      for (const shaft of shaftInstances.values()) shaft.group.visible = false;
      activeShaftIds = new Set();
      return;
    }
    const ids = new Set<string>();
    for (const room of floorPlan.rooms) {
      if (room.kind !== 'stair') continue;
      ids.add(room.id);
      let shaft = shaftInstances.get(room.id);
      if (!shaft) {
        shaft = createStairShaft({
          floor: room.floor,
          ports: room.ports,
          sharedSides: sharedSidesFor(room),
        });
        shaftRoot.add(shaft.group);
        shaftInstances.set(room.id, shaft);
      }
      shaft.setDoors(openDoorIds);
      shaft.group.position.set(room.center.x, 0, room.center.z);
      shaft.group.visible = true;
    }
    for (const [id, shaft] of shaftInstances) {
      if (!ids.has(id)) shaft.group.visible = false;
    }
    activeShaftIds = ids;
    cameraObstacles = floorWorld ? [...floorWorld.colliders] : [];
    for (const id of ids) {
      const shaft = shaftInstances.get(id);
      if (shaft) cameraObstacles.push(shaft.group);
    }
  }

  function applyRoomTransform(): void {
    const room = floorPlan && currentRoomId ? floorPlan.byId[currentRoomId] ?? null : null;
    floorY = floorPlan ? floorPlan.floor * SHAFT_LEVEL_H : 0;
    if (room) {
      roomCenter.x = room.center.x;
      roomCenter.z = room.center.z;
      roomGroup.position.set(room.center.x, floorY, room.center.z);
      // 楼梯间用楼梯井代替当前房间的动态细节，整层墙体仍由实景负责。
      roomGroup.visible = room.kind !== 'stair';
    } else {
      roomCenter.x = 0;
      roomCenter.z = 0;
      roomGroup.position.set(0, 0, 0);
      roomGroup.visible = true;
    }
    ensureShafts();
  }

  function setFloor(plan: FloorPlan | null, states: Record<string, RoomState> = {}): void {
    const nextFloor = plan?.floor ?? 0;
    const changed = !floorPlan || !plan || floorPlan.floor !== nextFloor;
    floorPlan = plan;
    worldStates = states;
    if (plan && (!currentRoomId || !plan.byId[currentRoomId])) {
      currentRoomId = plan.rooms[0]?.id ?? null;
    }
    if (changed) {
      rebuildWorld();
      // 换层后镜头直接对齐新楼层，避免用上一层的机位穿墙过渡。
      camReady = false;
    }
    applyRoomTransform();
  }

  function setRoom(roomId: string): void {
    if (roomId === currentRoomId) return;
    currentRoomId = roomId;
    applyRoomTransform();
  }

  function setDoors(openIds: string[]): void {
    openDoorIds = [...openIds];
    floorWorld?.setDoors(openDoorIds);
    for (const shaft of shaftInstances.values()) shaft.setDoors(openDoorIds);
  }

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
  // 用带噪声纹理的水平烟板代替“整块半透明盒体”：盒体会在相机进入时糊满全屏，
  // 烟板只在头顶形成一层有边缘的烟气，房间不再被冲成一片灰白。
  const smokeSheetTexture = makeSmokeTexture();
  const smokeBandMaterial = new THREE.MeshBasicMaterial({
    color: 0xb3bcc6,
    map: smokeSheetTexture,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const smokeBandMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(ROOM - 0.1, ROOM - 0.1),
    smokeBandMaterial
  );
  smokeBandMesh.rotation.x = -Math.PI / 2;
  roomGroup.add(smokeBandMesh);
  const smokeCapMaterial = new THREE.MeshBasicMaterial({
    color: 0xc7ced6,
    map: smokeSheetTexture,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const smokeCapMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(ROOM - 0.14, ROOM - 0.14),
    smokeCapMaterial
  );
  smokeCapMesh.rotation.x = -Math.PI / 2;
  roomGroup.add(smokeCapMesh);

  // —— 火焰：固定数量的加法混合精灵，按最旺的格子分配 ——
  const flameMap = flameTexture();
  const flames: THREE.Sprite[] = [];
  for (let i = 0; i < 8; i++) {
    const material = new THREE.SpriteMaterial({
      map: flameMap,
      color: 0xffffff,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    material.rotation = ((i * 1.7) % 0.5) - 0.25;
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

  // —— 班组队员：只在走廊门口接应/等待时出现，同样用低模人形 + 头盔 ——
  const crewRoot = new THREE.Group();
  crewRoot.visible = false;
  scene.add(crewRoot);
  let crewTarget: StageCrew | null = null;
  let crewTime = 0;
  const crewFigure = createHumanFigure();
  crewFigure.coat.color.setHex(0x4a5f6e);
  crewRoot.add(crewFigure.group);
  const crewHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.205, 14, 12),
    new THREE.MeshStandardMaterial({ color: 0xf0c26a, roughness: 0.4, metalness: 0.15 })
  );
  crewHead.position.y = 1.5;
  crewHead.castShadow = true;
  crewRoot.add(crewHead);
  const crewRingMaterial = new THREE.MeshBasicMaterial({
    color: 0xe5b567,
    transparent: true,
    opacity: 0.4,
    side: THREE.DoubleSide,
  });
  const crewRing = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.38, 24), crewRingMaterial);
  crewRing.rotation.x = -Math.PI / 2;
  crewRing.position.y = 0.02;
  crewRing.visible = false;
  crewRoot.add(crewRing);

  // —— 玩家：优先 GLB，失败或未加载完时用低模消防员人形占位 ——
  const playerRoot = new THREE.Group();
  scene.add(playerRoot);
  /** 姿态枢轴：只负责低姿/匍匐的压缩与前倾，不影响玩家朝向。 */
  const bodyPivot = new THREE.Group();
  playerRoot.add(bodyPivot);

  const fallbackFigure = createHumanFigure();
  fallbackFigure.coat.color.setHex(0x2f5a4c);
  const fallback = fallbackFigure.group;
  // 头盔用“半球 + 帽檐”，不要整颗球：球盔会让低模人也像不倒翁。
  const helmetMaterial = new THREE.MeshStandardMaterial({
    color: 0xe0b055,
    roughness: 0.35,
    metalness: 0.2,
  });
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.215, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    helmetMaterial
  );
  dome.position.y = 1.52;
  dome.scale.y = 1.1;
  dome.castShadow = true;
  fallback.add(dome);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.31, 0.035, 18), helmetMaterial);
  brim.position.y = 1.49;
  brim.castShadow = true;
  fallback.add(brim);
  const stripe = new THREE.Mesh(
    new THREE.TorusGeometry(0.225, 0.026, 8, 20),
    new THREE.MeshStandardMaterial({ color: 0xdfe6ee, emissive: 0x2a2f34 })
  );
  stripe.rotation.x = Math.PI / 2;
  stripe.position.y = 0.97;
  fallback.add(stripe);
  bodyPivot.add(fallback);

  // —— 居民教学使用独立便装形象，不与消防头盔/空呼共用材质 ——
  const residentFigure = createHumanFigure();
  residentFigure.coat.color.setHex(0x8a674c);
  residentFigure.group.visible = false;
  const residentAvatar = residentFigure.group;
  const residentArmLeft = residentFigure.leftArm;
  const residentArmRight = residentFigure.rightArm;
  const residentLegLeft = residentFigure.leftLeg;
  const residentLegRight = residentFigure.rightLeg;
  bodyPivot.add(residentAvatar);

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

  // —— 居民：最多 8 个低模人形，按状态着色 ——
  const residentHitMeshes: THREE.Mesh[] = [];
  const residentMeshes = Array.from({ length: 8 }, (_, index) => {
    const figure = createHumanFigure();
    figure.group.userData.coat = figure.coat;
    figure.group.userData.sleeve = figure.sleeve;
    figure.group.userData.pivot = figure.pivot;
    figure.group.visible = false;
    roomGroup.add(figure.group);
    const hit = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.3, 0.85, 4, 8),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hit.visible = false;
    hit.userData.residentIndex = index;
    roomGroup.add(hit);
    residentHitMeshes.push(hit);
    return figure.group;
  });

  // —— 场景内救援：已带离居民跟随/背负，不占普通居民标记槽位 ——
  interface EscortArm {
    shoulder: THREE.Group;
    elbow: THREE.Group;
    hand: THREE.Mesh;
    restShoulderQ: THREE.Quaternion;
    restElbowQ: THREE.Quaternion;
  }
  interface EscortVisual {
    root: THREE.Group;
    body: THREE.Mesh;
    head: THREE.Mesh;
    arms: { left: EscortArm; right: EscortArm };
    hit: THREE.Mesh;
  }
  const makeEscortArm = (side: -1 | 1, coat: THREE.Material, skin: THREE.Material): EscortArm => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.27, 1.06, 0);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.28, 4, 8), coat);
    upper.position.y = -0.17;
    shoulder.add(upper);
    const elbow = new THREE.Group();
    elbow.position.y = -0.34;
    const lower = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.25, 4, 8), skin);
    lower.position.y = -0.15;
    elbow.add(lower);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), skin);
    hand.position.y = -0.32;
    elbow.add(hand);
    shoulder.add(elbow);
    return {
      shoulder, elbow, hand,
      restShoulderQ: shoulder.quaternion.clone(),
      restElbowQ: elbow.quaternion.clone(),
    };
  };
  const makeEscortVisual = (): EscortVisual => {
    const root = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.19, 0.58, 6, 10),
      new THREE.MeshStandardMaterial({ color: 0xd08a63, roughness: 0.88 })
    );
    body.position.y = 0.72;
    body.castShadow = true;
    root.add(body);
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xe0b08c, roughness: 0.8 })
    );
    head.position.y = 1.28;
    root.add(head);
    const coat = new THREE.MeshStandardMaterial({ color: 0x8a674c, roughness: 0.92 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xc99772, roughness: 0.82 });
    const arms = {
      left: makeEscortArm(-1, coat, skin),
      right: makeEscortArm(1, coat, skin),
    };
    root.add(arms.left.shoulder, arms.right.shoulder);
    const hit = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.34, 0.85, 4, 8),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hit.position.y = 0.85;
    root.add(hit);
    root.visible = false;
    scene.add(root);
    return { root, body, head, arms, hit };
  };
  const escortVisuals = [makeEscortVisual(), makeEscortVisual(), makeEscortVisual(), makeEscortVisual()];
  const leadRopes = Array.from({ length: escortVisuals.length }, () => {
    const rope = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshStandardMaterial({ color: 0xd8c39a, roughness: 0.92 })
    );
    rope.visible = false;
    rope.castShadow = true;
    scene.add(rope);
    return rope;
  });

  // —— 教学近距搜索点：地面圆环 + 光柱，完成后变暗绿 ——
  const searchVisuals = new Map<string, THREE.Group>();
  function ensureSearchVisual(id: string): THREE.Group {
    const existing = searchVisuals.get(id);
    if (existing) return existing;
    const group = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.56, 28),
      new THREE.MeshBasicMaterial({ color: 0xe5b567, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.025;
    group.add(ring);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.28, 1.25, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xe5b567, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false })
    );
    beam.position.y = 0.64;
    group.add(beam);
    roomGroup.add(group);
    searchVisuals.set(id, group);
    return group;
  }

  // —— 持续喷射：一条细水柱或一团干粉雾 ——
  const sprayRoot = new THREE.Group();
  scene.add(sprayRoot);
  const sprayMaterial = new THREE.MeshBasicMaterial({
    color: 0xa9d8f2,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const sprayStream = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.055, 1, 8, 1, true),
    sprayMaterial
  );
  sprayRoot.add(sprayStream);
  const powderMaterial = new THREE.MeshBasicMaterial({
    color: 0xe4e0d2,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const powderCloud = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), powderMaterial);
  sprayRoot.add(powderCloud);
  const hitMaterial = new THREE.MeshBasicMaterial({
    color: 0xdff4ff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const hitGlow = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), hitMaterial);
  sprayRoot.add(hitGlow);
  sprayRoot.visible = false;
  let sprayVisualAmount = 0;
  let sprayAim = new THREE.Vector3();
  let hitPulseVisual = 0;

  // —— 连续楼梯井：按房间 id 复用，三层共用同一空间 ——
  const shaftRoot = new THREE.Group();
  scene.add(shaftRoot);
  const shaftInstances = new Map<string, ReturnType<typeof createStairShaft>>();
  let activeShaftIds = new Set<string>();
  let feetY = 0;

  let model: CrewModel | null = null;
  const firefighterBones: Partial<Record<'left' | 'right', {
    upper: THREE.Bone;
    lower: THREE.Bone;
    hand: THREE.Bone;
    upperLength: number;
    lowerLength: number;
  }>> = {};
  const firefighterRestArmQ = new Map<THREE.Bone, THREE.Quaternion>();
  let ropeGeometryAccumulator = 0;
  let role: 'resident' | 'firefighter' = 'firefighter';
  let lessonView = false;
  let configuredRole = '';
  let currentClip = '';
  let disposed = false;
  let heading = Math.PI / 2;
  let headingTarget: number | null = null;
  let walkPhase = 0;
  let stance: Stance = 'upright';
  let eye = STANCE_EYE.upright;
  let smokeBottom = WALL_H;
  /** 上次手动拖拽镜头的时间；自动跟随时短暂让位给手动环视。 */
  let lastLookAt = 0;
  /** V 键回正会持续到接近目标，角色站定时也能完成。 */
  let cameraRecenterRequested = false;
  /** 上次刷新邻房地砖火场配色的时间。 */
  let lastWorldPaint = 0;

  /** 居民使用便装低模；消防员保留骨骼动画模型。 */
  function applyRoleAppearance(nextRole: 'resident' | 'firefighter'): void {
    role = nextRole;
    if (configuredRole !== nextRole) {
      configuredRole = nextRole;
      distance = nextRole === 'resident' ? 4.15 : 3.85;
    }
    const isResident = role === 'resident';
    residentAvatar.visible = isResident;
    fallback.visible = !model && !isResident;
    if (model) model.root.visible = !isResident;
  }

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
      root.updateMatrixWorld(true);
      for (const side of ['left', 'right'] as const) {
        const suffix = side === 'left' ? 'L' : 'R';
        // GLTFLoader 的属性名清理会把 upper_arm.L 改为 upper_armL。
        const findArmBone = (base: string): THREE.Bone | null => {
          const object = root.getObjectByName(`${base}.${suffix}`) ?? root.getObjectByName(`${base}${suffix}`);
          return object instanceof THREE.Bone ? object : null;
        };
        const upper = findArmBone('upper_arm');
        const lower = findArmBone('forearm');
        const hand = findArmBone('hand');
        if (upper && lower && hand) {
          const upperWorld = upper.getWorldPosition(new THREE.Vector3());
          const lowerWorld = lower.getWorldPosition(new THREE.Vector3());
          const handWorld = hand.getWorldPosition(new THREE.Vector3());
          firefighterBones[side] = {
            upper, lower, hand,
            upperLength: upperWorld.distanceTo(lowerWorld),
            lowerLength: lowerWorld.distanceTo(handWorld),
          };
          firefighterRestArmQ.set(upper, upper.quaternion.clone());
          firefighterRestArmQ.set(lower, lower.quaternion.clone());
          firefighterRestArmQ.set(hand, hand.quaternion.clone());
        }
      }
      model = loaded;
      fallback.visible = false;
      // 新模型的材质要重新套用当前的淡出状态。
      charFadeApplied = -1;
      charFadeTransparent = false;
      playClip('Idle');
      applyRoleAppearance(role);
    })
    .catch(() => {
      // GLB 不可用：保留胶囊角色，玩法不受影响。
    });

  // —— 相机状态与触控 ——
  let yaw = -Math.PI / 2;
  let pitch = 0.38;
  // 教学第三人称保留足够视野看到门、地面路线和角色；弹簧臂仍会在窄处收近。
  let distance = 3.85;
  /** 弹簧臂当前长度：被挡时立即缩短，障碍消失后缓慢弹回。 */
  let armLength = distance;
  /** 楼梯井里因空间不足而平滑抬高的量（米）。 */
  let extraLift = 0;
  /** 楼梯井里绕开身后墙面/梯段的侧摆角（弧度）。 */
  let swing = 0;
  /** 0..1，进入楼梯井时平滑过渡。 */
  let stairBlend = 0;
  /** 镜头离角色太近时把角色淡出，避免头盔糊满屏幕。 */
  let charFade = 1;
  /** 0..1，楼梯井里弹簧臂被压死时切到井内开阔角的程度。 */
  let crushBlend = 0;
  /** 当前选用的井内兜底机位（房间局部坐标）。 */
  let shaftAnchor: [number, number] = [1.9, 1.9];
  let charFadeApplied = -1;
  let charFadeTransparent = false;
  let camReady = false;
  const camPos = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  let lastActorX = Number.NaN;
  let lastActorZ = Number.NaN;
  /** 普通房间墙体的遮挡淡出状态；key 为墙段，value 为当前不透明度。 */
  const wallFadeState = new Map<THREE.Mesh, number>();

  const pointers = new Map<number, { x: number; y: number }>();
  let dragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let pinchSpan = 0;
  let pinchDistance = distance;
  let pressX = 0;
  let pressY = 0;
  let pressAt = 0;
  let pressMoved = false;
  let pressButton = 0;

  function pointerSpan(): number {
    const values = [...pointers.values()];
    if (values.length < 2) return 0;
    return Math.hypot(values[0].x - values[1].x, values[0].y - values[1].y);
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.target !== canvas) return;
    pressButton = event.button;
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
      pressX = event.clientX;
      pressY = event.clientY;
      pressAt = performance.now();
      pressMoved = false;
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
        distance = clamp(pinchDistance * (pinchSpan / span), 1.9, 4.2);
      }
      return;
    }
    if (!dragging || pressButton === 0 && event.pointerType === 'mouse') return;
    const dx = event.clientX - lastPointerX;
    const dy = event.clientY - lastPointerY;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    if (Math.hypot(event.clientX - pressX, event.clientY - pressY) > 6) pressMoved = true;
    yaw -= dx * 0.006;
    pitch = clamp(pitch + dy * 0.0045, 0.08, 1.12);
    cameraRecenterRequested = false;
    lastLookAt = performance.now();
  }

  function onPointerEnd(event: PointerEvent): void {
    pointers.delete(event.pointerId);
    pinchSpan = 0;
    if (pointers.size === 0) {
      dragging = false;
      // 鼠标左键留给持续喷射，右键拖动环视；触屏轻点仍可走路。
      const clickToMove = event.pointerType !== 'mouse';
      if (clickToMove && event.type === 'pointerup' && !pressMoved && performance.now() - pressAt < 450 && options.onPick) {
        const rect = canvas.getBoundingClientRect();
        options.onPick({
          x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
          y: -(((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1),
        });
      }
      return;
    }
    const rest = [...pointers.values()][0];
    lastPointerX = rest.x;
    lastPointerY = rest.y;
    dragging = true;
  }

  function onWheel(event: WheelEvent): void {
    event.preventDefault();
    distance = clamp(distance + Math.sign(event.deltaY) * 0.35, 1.9, 4.2);
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerEnd);
  canvas.addEventListener('pointercancel', onPointerEnd);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  function resize(): void {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  }

  resize();
  window.addEventListener('resize', resize);

  /** 相机探测半径：用一圈偏移射线近似球体扫掠，避免从栏杆/墙角漏过去。 */
  const CAMERA_PROBE_RADIUS = 0.22;

  /** 按当前 yaw/pitch 生成一根弹簧臂（方向 + 可用长度）。 */
  function cameraRig(
    yawOffset: number,
    ceiling: number,
    baseY: number,
    lookY: number
  ): { dir: THREE.Vector3; dist: number } {
    const cosPitch = Math.cos(pitch);
    const raw = new THREE.Vector3(
      Math.sin(yaw + yawOffset) * cosPitch * distance,
      Math.sin(pitch) * distance,
      Math.cos(yaw + yawOffset) * cosPitch * distance
    );
    raw.y = clamp(raw.y, baseY + 0.75 - lookY, ceiling - lookY);
    const dist = Math.max(0.3, raw.length());
    return { dir: raw.multiplyScalar(1 / dist), dist };
  }

  /**
   * 相机弹簧臂碰撞：多点射线近似球体扫掠。
   * multi=true 用中心+上下左右 5 条射线，代价略高，只给最终位置用。
   */
  function armClearDistance(
    look: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    multi: boolean
  ): number {
    if (cameraObstacles.length === 0) return maxDist;
    let best = maxDist;
    const up =
      Math.abs(dir.y) > 0.98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3().crossVectors(dir, up);
    if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
    side.normalize();
    const vertical = new THREE.Vector3().crossVectors(side, dir).normalize();
    const r = CAMERA_PROBE_RADIUS;
    const samples = multi
      ? ([
          [0, 0],
          [r, 0],
          [-r, 0],
          [0, r],
          [0, -r],
        ] as const)
      : ([[0, 0]] as const);
    for (const [sx, sy] of samples) {
      const origin = look.clone().addScaledVector(side, sx).addScaledVector(vertical, sy);
      raycaster.set(origin, dir);
      raycaster.near = 0.05;
      raycaster.far = maxDist + r + 0.3;
      const hits = raycaster.intersectObjects(cameraObstacles, true);
      if (hits.length > 0) {
        best = Math.min(best, Math.max(0.45, hits[0].distance - r - 0.1));
      }
    }
    return best;
  }

  /** 越肩镜头被压到角色身上时，平滑淡出角色本体（保留脚下影子）。 */
  function applyCharacterFade(value: number): void {
    if (Math.abs(value - charFadeApplied) < 0.02) return;
    charFadeApplied = value;
    const transparent = value < 0.995;
    if (transparent !== charFadeTransparent) {
      charFadeTransparent = transparent;
      bodyPivot.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if (!(material instanceof THREE.Material)) continue;
          if (material.userData.baseTransparent === undefined) {
            material.userData.baseTransparent = material.transparent;
          }
          material.transparent = transparent || material.userData.baseTransparent === true;
          material.needsUpdate = true;
        }
      });
    }
    bodyPivot.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (!(material instanceof THREE.Material)) continue;
        if (material.userData.baseOpacity === undefined) {
          material.userData.baseOpacity = material.opacity;
        }
        material.opacity = (material.userData.baseOpacity as number) * value;
        material.depthWrite = value > 0.6;
      }
    });
  }

  /** 相机与角色之间的外墙淡出；只处理实体墙，门、家具与楼梯仍参与碰撞。 */
  function updateWallOcclusion(
    look: THREE.Vector3,
    cameraPosition: THREE.Vector3,
    baseY: number,
    dt: number,
    snap: boolean
  ): void {
    if (!floorWorld) return;
    const world = floorWorld;
    // 从胸口而不是视线焦点发射：镜头俯角较大时，从眼部向上的射线会越过
    // 墙顶，导致整面墙挡住画面却没有触发淡出。
    const origin = look.clone();
    origin.y = baseY + 1.05;
    const offset = cameraPosition.clone().sub(origin);
    const reach = offset.length();
    if (reach < 0.35) return;
    const dir = offset.multiplyScalar(1 / reach);
    raycaster.set(origin, dir);
    raycaster.near = 0.05;
    raycaster.far = reach;
    const hits = raycaster.intersectObjects(world.colliders, true);
    const occluders = new Set<THREE.Mesh>();
    const collectWall = (object: THREE.Object3D): void => {
      let node: THREE.Object3D | null = object;
      while (node && node !== world.group) {
        if (node.userData.doorOccluder && !lessonView) return;
        if (node.userData.wallOccluder && node instanceof THREE.Mesh) {
          occluders.add(node);
          break;
        }
        node = node.parent;
      }
    };
    for (const hit of hits) collectWall(hit.object);
    if (lessonView && floorPlan && currentRoomId) {
      const room = floorPlan.byId[currentRoomId];
      // 角色已进屋而镜头仍在走廊时，沿角色→相机方向补探一次；即使射线
      // 先命中门板/门框，也把这一侧墙淡出，避免画面只剩一条门洞。
      const cameraOutsideRoom =
        room &&
        (Math.abs(cameraPosition.x - room.center.x) > ROOM / 2 + 0.35 ||
          Math.abs(cameraPosition.z - room.center.z) > ROOM / 2 + 0.35);
      if (cameraOutsideRoom) {
        // 射线可能恰好从门洞穿过；教学关直接淡出朝向镜头的整面墙，
        // 保证搜索时能看到室内，而不是只看到门洞中的一条画面。
        const dx = cameraPosition.x - room.center.x;
        const dz = cameraPosition.z - room.center.z;
        const facingSide: Side =
          Math.abs(dx) >= Math.abs(dz) ? (dx < 0 ? 'west' : 'east') : dz < 0 ? 'south' : 'north';
        const boundary =
          facingSide === 'west'
            ? room.bounds.x
            : facingSide === 'east'
              ? room.bounds.x + room.bounds.w
              : facingSide === 'south'
                ? room.bounds.z
                : room.bounds.z + room.bounds.d;
        for (const object of world.colliders) {
          if (
            object.userData.wallOccluder &&
            object instanceof THREE.Mesh
          ) {
            // 共享墙可能由走廊一侧持有，因此按当前房间的几何边界匹配，
            // 而不是只检查 mesh 所属的 room id。
            const along = facingSide === 'east' || facingSide === 'west'
              ? object.position.z
              : object.position.x;
            const cross = facingSide === 'east' || facingSide === 'west'
              ? object.position.x
              : object.position.z;
            const alongMin = facingSide === 'east' || facingSide === 'west'
              ? room.bounds.z
              : room.bounds.x;
            const alongMax = facingSide === 'east' || facingSide === 'west'
              ? room.bounds.z + room.bounds.d
              : room.bounds.x + room.bounds.w;
            if (
              Math.abs(cross - boundary) < 0.3 &&
              along > alongMin - 0.2 &&
              along < alongMax + 0.2
            ) {
              occluders.add(object);
            }
          }
        }
      }
    }
    const fadeRate = snap ? 100 : 10;
    for (const [mesh, current] of wallFadeState) {
      if (occluders.has(mesh)) continue;
      const material = mesh.material as THREE.MeshStandardMaterial;
      const next = current + (1 - current) * (1 - Math.exp(-6 * dt));
      if (next > 0.985) {
        material.opacity = 1;
        material.transparent = false;
        material.depthWrite = true;
        material.needsUpdate = true;
        wallFadeState.delete(mesh);
      } else {
        material.opacity = next;
        wallFadeState.set(mesh, next);
      }
    }
    for (const mesh of occluders) {
      const material = mesh.material as THREE.MeshStandardMaterial;
      if (!material.userData.wallFadeBase) {
        material.userData.wallFadeBase = material.opacity;
      }
      const current = wallFadeState.get(mesh) ?? material.opacity;
      const target = lessonView ? 0.08 : 0.16;
      const next = current + (target - current) * (1 - Math.exp(-fadeRate * Math.max(dt, 0.25)));
      material.transparent = true;
      material.depthWrite = next > 0.55;
      material.opacity = next;
      material.needsUpdate = true;
      wallFadeState.set(mesh, next);
    }
  }

  function updateCamera(
    px: number,
    pz: number,
    dt: number,
    snap: boolean,
    eye: number,
    baseY: number
  ): void {
    const stair = inStairRoom();
    if (snap) {
      stairBlend = stair ? 1 : 0;
      extraLift = 0;
      swing = 0;
    } else {
      stairBlend += ((stair ? 1 : 0) - stairBlend) * (1 - Math.exp(-8 * dt));
    }
    // 楼梯井里视线略抬高一点，兼顾脚下踏步与前方平台。
    const look = new THREE.Vector3(px, baseY + eye + 0.12 * stairBlend, pz);
    // 镜头最多抬到脚底上方约一层，避免穿进上一层的楼板。
    const ceiling = stair ? baseY + SHAFT_LEVEL_H - 0.3 : baseY + WALL_H + 2.6;

    // 楼梯井太窄时，先看正后方够不够；不够就向两侧转，绕开墙面与梯段。
    let targetSwing = 0;
    if (stairBlend > 0.02 && cameraObstacles.length > 0) {
      const straight = cameraRig(0, ceiling, baseY, look.y);
      const straightClear = armClearDistance(look, straight.dir, straight.dist, false);
      if (straightClear < Math.min(straight.dist, 1.9) - 0.05) {
        let bestScore = straightClear;
        let bestOffset = 0;
        for (const offset of [0.45, -0.45, 0.9, -0.9, 1.05, -1.05]) {
          const candidate = cameraRig(offset, ceiling, baseY, look.y);
          const clear = armClearDistance(look, candidate.dir, candidate.dist, false);
          // 保持当前侧，避免左右来回跳。
          const sameSide = Math.sign(offset) === Math.sign(swing) ? 0.1 : 0;
          const score = clear + sameSide - Math.abs(offset) * 0.1;
          if (score > bestScore + 0.05) {
            bestScore = score;
            bestOffset = offset;
          }
        }
        if (bestOffset !== 0 && bestScore > straightClear + 0.3) {
          targetSwing = bestOffset * stairBlend;
        }
      }
    }
    const swingRate = Math.abs(targetSwing) > Math.abs(swing) ? 10 : 3;
    swing += (targetSwing - swing) * (1 - Math.exp(-swingRate * dt));

    // 弹簧臂：多点射线近似球体扫掠，被挡的瞬间收近，绝不穿进墙/栏杆。
    const rig = cameraRig(swing, ceiling, baseY, look.y);
    const targetArm = armClearDistance(look, rig.dir, rig.dist, true);
    const previousArm = armLength;
    if (!camReady || snap) {
      armLength = targetArm;
    } else if (targetArm < armLength) {
      armLength = targetArm;
    } else {
      // 障碍消失后缓慢弹回，避免“啪”地弹开。
      armLength += (targetArm - armLength) * (1 - Math.exp(-3 * dt));
    }
    armLength = Math.min(armLength, rig.dist);

    // 楼梯井空间窄：镜头被压近时按“缺多少”平滑抬高，形成越肩俯角；
    // 离开窄处再缓慢落回，不再突然跳到天花板。
    const tight = stairBlend > 0.01 ? clamp((1.7 - armLength) / 1.7, 0, 1) : 0;
    const liftTarget = tight * 1.0;
    if (snap || !camReady) {
      extraLift = liftTarget;
    } else {
      extraLift += (liftTarget - extraLift) * (1 - Math.exp(-4.5 * dt));
    }

    let desired = look.clone().addScaledVector(rig.dir, armLength);
    desired.y = Math.min(ceiling, desired.y + extraLift);

    // 抬高后的位置再探一次，避免镜头落进梯段或扶手。
    const finalOffset = desired.clone().sub(look);
    const finalReach = finalOffset.length();
    if (finalReach > 0.01) {
      const finalDir = finalOffset.clone().multiplyScalar(1 / finalReach);
      const clear = armClearDistance(look, finalDir, finalReach, true);
      if (clear < finalReach) desired = look.clone().addScaledVector(finalDir, clear);
    }

    // 楼梯井兜底：弹簧臂被墙/梯段压到角色身上时，改退到井内东侧开阔地的一角。
    // 单纯抬高会变成俯视，镜头离头太近还会钻进头盔，所以换机位而不是继续挤。
    let crushTarget = 0;
    if (stairBlend > 0.01) {
      const effective = Math.min(targetArm, armLength, rig.dist);
      crushTarget = stairBlend * clamp((1.15 - effective) / 0.65, 0, 1);
    }
    if (snap || !camReady) {
      crushBlend = crushTarget;
    } else {
      crushBlend += (crushTarget - crushBlend) * (1 - Math.exp(-6 * dt));
    }
    if (crushBlend > 0.001) {
      const localX = px - roomCenter.x;
      const localZ = pz - roomCenter.z;
      const candidates: Array<[number, number]> = [
        [1.9, 1.9],
        [1.9, -1.9],
        [0.1, 2.2],
        [0.1, -2.2],
      ];
      let best = shaftAnchor;
      let bestScore = -Infinity;
      for (const candidate of candidates) {
        const gap = Math.hypot(candidate[0] - localX, candidate[1] - localZ);
        const same =
          candidate[0] === shaftAnchor[0] && candidate[1] === shaftAnchor[1] ? 0.9 : 0;
        // 太贴近角色时宁可换角，也不要把镜头放在角色脸上。
        const score = gap + same - (gap < 1.2 ? 2 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = candidate;
        }
      }
      shaftAnchor = best;
      const anchor = new THREE.Vector3(
        roomCenter.x + best[0],
        Math.min(ceiling, baseY + 2.35),
        roomCenter.z + best[1]
      );
      desired.lerp(anchor, crushBlend);
    }

    // 镜头离得太近时淡出角色，保证还能看见前方梯段。
    const finalDistance = desired.distanceTo(look);
    const fadeTarget = characterFadeForCameraDistance(finalDistance);
    if (snap || !camReady) {
      charFade = fadeTarget;
    } else {
      charFade += (fadeTarget - charFade) * (1 - Math.exp(-9 * dt));
    }
    applyCharacterFade(charFade);

    // 只平滑推远和横向移动；拉近已经立即到位。
    if (!camReady || snap || armLength < previousArm) {
      camPos.copy(desired);
      camReady = true;
    } else {
      camPos.lerp(desired, 1 - Math.exp(-9 * dt));
    }
    camera.position.copy(camPos);
    camera.lookAt(look);
    updateWallOcclusion(look, camPos, baseY, dt, snap);
  }

  function sync(input: ThirdPersonSyncInput): void {
    const { room, actor, markers } = input;
    lessonView = input.lesson === true;
    const dt = clamp(input.dt, 0, 0.1);
    // 主循环已按小步推进逻辑，但渲染每帧只调用一次。相机阻尼若也截到
    // 0.1s，软件渲染的长帧会让镜头迟迟无法绕开墙体；使用真实帧时间。
    const cameraDt = clamp(input.dt, 0, 1);
    // 楼层细节与外壳在所属楼层高度；爬楼梯时用输入的脚底世界高度。
    const groundY = input.feetY ?? floorY;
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
    // 水平烟板：下缘跟随烟层底面，顶面贴天花板；不再用盒体缩放。
    smokeBandMesh.position.y = Math.max(0.4, band.bottom);
    smokeBandMaterial.opacity = band.opacity * 0.8;
    smokeCapMesh.position.y = WALL_H - 0.05;
    smokeCapMaterial.opacity = band.capOpacity * 0.75;
    smokeBottom = band.bottom;
    if (floorPlan) {
      for (const id of activeShaftIds) {
        const instance = shaftInstances.get(id);
        if (!instance) continue;
        instance.update(room.t, floorPlan.floor, smokeAvg);
        instance.updateWalls(camPos.x, camPos.z);
      }
    }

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
      const scale = (0.42 + entry.cell.fire * 1.15) * flicker;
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

    // 门板由整层实景统一开合；邻房火场每 150ms 重新上色。
    floorWorld?.update(dt);
    const paintNow = performance.now();
    if (floorWorld && input.rooms && paintNow - lastWorldPaint > 150) {
      floorWorld.updateStates(input.rooms);
      lastWorldPaint = paintNow;
    }

    // 玩家位置与朝向；跨房间传送时直接吸附镜头。
    // 玩家使用全局平面坐标：房间中心 + 房间内局部坐标。
    const px = roomCenter.x + actor.x;
    const pz = roomCenter.z + actor.z;
    const snap =
      !Number.isFinite(lastActorX) || Math.hypot(px - lastActorX, pz - lastActorZ) > 2;
    lastActorX = px;
    lastActorZ = pz;
    playerRoot.position.set(px, groundY, pz);
    characterLight.position.set(px, groundY + 2.4, pz + 1.2);
    fillLight.position.set(px, groundY + 3.1, pz - 1.6);
    applyRoleAppearance(input.role ?? 'firefighter');
    // 班组：在楼梯口与 202 门口之间平滑移动；被烟挡住时留在原地闪环。
    if (crewTarget?.visible) {
      crewTime += cameraDt;
      const cx = roomCenter.x + crewTarget.x;
      const cz = roomCenter.z + crewTarget.z;
      if (!crewRoot.visible) {
        crewRoot.position.set(cx, groundY, cz);
      } else {
        const k = 1 - Math.exp(-6 * cameraDt);
        crewRoot.position.x += (cx - crewRoot.position.x) * k;
        crewRoot.position.z += (cz - crewRoot.position.z) * k;
      }
      crewRoot.position.y = groundY;
      crewRoot.visible = true;
      const cdx = playerRoot.position.x - crewRoot.position.x;
      const cdz = playerRoot.position.z - crewRoot.position.z;
      if (Math.hypot(cdx, cdz) > 0.08) crewRoot.rotation.y = Math.atan2(cdx, cdz);
      crewRing.visible = crewTarget.waiting;
      crewRingMaterial.opacity = crewTarget.waiting
        ? 0.32 + Math.sin(crewTime * 4) * 0.14
        : 0;
    } else {
      crewRoot.visible = false;
    }
    // 瞬移/跨房间或镜头重置时，角色朝向镜头正前方，避免面对墙。
    if (snap) {
      heading = yaw + Math.PI;
      headingTarget = null;
    }
    if (input.moving) {
      const moveHeading = Math.atan2(input.moving.x, input.moving.z);
      headingTarget = moveHeading;
      heading = dampAngle(heading, moveHeading, 16, dt);
    } else if (headingTarget !== null) {
      heading = dampAngle(heading, headingTarget, 16, dt);
    }
    // 键盘移动、自动寻路和 V 键共用回正通道；手动拖动期间始终让路。
    const shouldFollow = input.follow && !dragging && performance.now() - lastLookAt > 700;
    if ((shouldFollow || cameraRecenterRequested) && !dragging) {
      yaw = dampAngle(yaw, heading + Math.PI, cameraRecenterRequested ? 7 : 3.4, dt);
      pitch += (0.38 - pitch) * (1 - Math.exp(-5 * dt));
      const yawError = Math.abs(Math.atan2(
        Math.sin(heading + Math.PI - yaw),
        Math.cos(heading + Math.PI - yaw)
      ));
      if (cameraRecenterRequested && yawError < 0.015 && Math.abs(pitch - 0.38) < 0.01) {
        cameraRecenterRequested = false;
      }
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

    const walking = Math.min(1, Math.hypot(input.moving?.x ?? 0, input.moving?.z ?? 0));
    if (model) {
      // 先恢复绑定姿态，再由动画混合覆盖，最后叠加本帧牵引 IK。
      for (const [bone, rest] of firefighterRestArmQ) bone.quaternion.copy(rest);
      playClip(walking > 0.04 ? 'Walk' : 'Idle');
      model.mixer.update(dt * (0.55 + walking * 0.75));
    } else {
      walkPhase += dt * (walking > 0.02 ? walkCycleRate(walking) : 0);
      const bob = walking > 0.02 ? Math.abs(Math.sin(walkPhase)) * 0.045 * walking : 0;
      fallback.position.y += (bob - fallback.position.y) * (1 - Math.exp(-14 * dt));
      fallback.rotation.z = walking > 0.02 ? Math.sin(walkPhase) * 0.035 * walking : 0;
      if (role === 'resident') {
        const swing = Math.sin(walkPhase) * 0.45 * walking;
        residentArmLeft.rotation.x = swing;
        residentArmRight.rotation.x = -swing;
        residentLegLeft.rotation.x = -swing * 0.7;
        residentLegRight.rotation.x = swing * 0.7;
        residentAvatar.position.y = Math.abs(Math.sin(walkPhase)) * 0.025 * walking;
      }
    }

    // 居民：按状态摆放；昏迷/死亡躺倒。
    const visible = (markers ?? []).slice(0, residentMeshes.length);
    for (let i = 0; i < residentMeshes.length; i++) {
      const mesh = residentMeshes[i];
      const marker = visible[i];
      const hit = residentHitMeshes[i];
      if (!marker) {
        mesh.visible = false;
        if (hit) hit.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.userData.residentId = marker.id;
      if (hit) {
        hit.visible = true;
        hit.userData.residentId = marker.id;
        hit.position.set(marker.x, 0.85, marker.z);
      }
      mesh.position.set(marker.x, 0, marker.z);
      const pivot = mesh.userData.pivot as THREE.Object3D | undefined;
      const down = marker.state === 'unconscious' || marker.state === 'dead';
      if (pivot) pivot.rotation.z = down ? Math.PI / 2 : 0;
      (mesh.userData.coat as THREE.MeshStandardMaterial).color.setHex(MARKER_COLORS[marker.state]);
      const sleeve = mesh.userData.sleeve as THREE.MeshStandardMaterial | undefined;
      if (sleeve) sleeve.color.setHex(MARKER_COLORS[marker.state]).multiplyScalar(0.82);
    }

    const activeSearchIds = new Set<string>();
    for (const point of input.searchPoints ?? []) {
      if (currentRoomId !== 'room-202-F1') continue;
      activeSearchIds.add(point.id);
      const visual = ensureSearchVisual(point.id);
      visual.visible = true;
      visual.position.set(point.x, 0, point.z);
      const ring = visual.children[0] as THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
      ring.material.color.setHex(point.searched ? 0x6fbf9a : 0xe5b567);
      ring.material.opacity = point.searched ? 0.32 : 0.72 + Math.sin(performance.now() * 0.004) * 0.14;
    }
    for (const [id, visual] of searchVisuals) {
      if (!activeSearchIds.has(id)) visual.visible = false;
    }

    updateSceneActionVisuals(input.sceneAction, px, pz, groundY, dt);
    if (input.lesson && (input.role ?? 'firefighter') === 'firefighter') updateLeadRig(input.sceneAction ?? {
      spraying: false, agent: 'dryPowder', target: null, residents: [],
    }, px, pz, groundY, dt);
    updateCamera(px, pz, cameraDt, snap, eye, groundY);
  }

  const _ikShoulder = new THREE.Vector3();
  const _ikTarget = new THREE.Vector3();
  const _ikPole = new THREE.Vector3();
  const _ikInverse = new THREE.Quaternion();
  const _ikWorldQ = new THREE.Quaternion();

  function aimBone(bone: THREE.Object3D, worldDirection: THREE.Vector3, axisSign: 1 | -1 = 1): void {
    bone.parent?.getWorldQuaternion(_ikInverse).invert();
    // 世界旋转 = 父级世界旋转 × 局部旋转，因此局部 = 父级逆 × 目标世界旋转。
    _ikWorldQ.copy(_ikInverse).multiply(boneDirectionQuaternion(worldDirection, axisSign));
    bone.quaternion.copy(_ikWorldQ);
  }

  function updateLeadRig(
    action: ThirdPersonSceneAction,
    px: number,
    pz: number,
    groundY: number,
    dt: number
  ): void {
    const followers = action.residents.filter((item) => item.escorted && !item.rescued && !item.dead);
    ropeGeometryAccumulator -= dt;
    const rebuildRope = ropeGeometryAccumulator <= 0 || leadRopes.some((rope) => !rope.geometry.boundingSphere);
    if (rebuildRope) ropeGeometryAccumulator = 0.08;
    playerRoot.updateMatrixWorld(true);
    const usedSides = new Set<'left' | 'right'>();
    for (const [index, rope] of leadRopes.entries()) {
      const follower = followers[index];
      const visual = escortVisuals[index];
      if (!follower || !visual?.root.visible) {
        rope.visible = false;
        continue;
      }
      // 跟随点常在角色侧后方：按实际横向位置选最近的手；两人同侧时另一只手补上。
      const dx = visual.root.position.x - playerRoot.position.x;
      const dz = visual.root.position.z - playerRoot.position.z;
      const sin = Math.sin(heading);
      const cos = Math.cos(heading);
      const lateral = cos * dx - sin * dz;
      let side = leadSideForLateral(lateral);
      if (usedSides.has(side)) side = side === 'left' ? 'right' : 'left';
      usedSides.add(side);
      const bones = firefighterBones[side];
      const shoulder = bones?.upper;
      if (shoulder) shoulder.getWorldPosition(_ikShoulder);
      else _ikShoulder.set(px + (side === 'left' ? -0.32 : 0.32), groundY + 1.35, pz);

      // 居民先抬靠近救援者一侧的手臂，再让消防员去够这只手。
      const residentArm = side === 'left' ? visual.arms.right : visual.arms.left;
      const residentShoulderPos = residentArm.shoulder.getWorldPosition(new THREE.Vector3());
      const residentHandTarget = leadReachPoint(residentShoulderPos, _ikShoulder, 0.5);
      const residentSolved = solveTwoBoneIK(
        residentShoulderPos,
        residentHandTarget,
        new THREE.Vector3(side === 'left' ? 1 : -1, 0.2, 0.2),
        0.34,
        0.32
      );
      aimBone(residentArm.shoulder, residentSolved.upperDirection, -1);
      residentArm.shoulder.updateMatrixWorld(true);
      aimBone(residentArm.elbow, residentSolved.lowerDirection, -1);
      residentArm.elbow.updateMatrixWorld(true);
      const residentHand = residentArm.hand;
      residentHand.getWorldPosition(_ikTarget);

      _ikPole.set(side === 'left' ? -1 : 1, 0.25, 0.35).applyQuaternion(playerRoot.quaternion);
      const gripTarget = leadGripTarget(_ikShoulder, _ikTarget, 0.24);
      const solved = solveTwoBoneIK(
        _ikShoulder,
        gripTarget,
        _ikPole,
        bones?.upperLength ?? 0.34,
        bones?.lowerLength ?? 0.32
      );
      if (bones) {
        aimBone(bones.upper, solved.upperDirection);
        bones.upper.updateMatrixWorld(true);
        aimBone(bones.lower, solved.lowerDirection);
        const handRest = firefighterRestArmQ.get(bones.hand);
        if (handRest) bones.hand.quaternion.copy(handRest);
        bones.hand.updateMatrixWorld(true);
      }

      const start = bones?.hand.getWorldPosition(new THREE.Vector3()) ??
        new THREE.Vector3(px + (side === 'left' ? -0.34 : 0.34), groundY + 1.05, pz);
      const distance = start.distanceTo(_ikTarget);
      const sag = leadRopeSag(distance);
      const curve = new THREE.CatmullRomCurve3(ropeCurvePoints(start, _ikTarget, sag, 10));
      if (rebuildRope || !rope.geometry.boundingSphere) {
        rope.geometry.dispose();
        rope.geometry = new THREE.TubeGeometry(curve, 12, 0.016, 5, false);
      }
      rope.visible = true;
    }
  }

  function updateSceneActionVisuals(
    action: ThirdPersonSceneAction | undefined,
    px: number,
    pz: number,
    groundY: number,
    dt: number
  ): void {
    if (!action) {
      for (const visual of escortVisuals) visual.root.visible = false;
      for (const rope of leadRopes) rope.visible = false;
      sprayRoot.visible = false;
      return;
    }
    for (const visual of escortVisuals) {
      visual.root.visible = false;
      for (const arm of [visual.arms.left, visual.arms.right]) {
        arm.shoulder.quaternion.copy(arm.restShoulderQ);
        arm.elbow.quaternion.copy(arm.restElbowQ);
      }
    }
    for (const rope of leadRopes) rope.visible = false;
    const followers = action.residents.filter((item) => item.escorted && !item.rescued && !item.dead);
    followers.slice(0, escortVisuals.length).forEach((follower, index) => {
      const visual = escortVisuals[index];
      visual.root.visible = true;
      visual.hit.userData.residentId = follower.id;
      // 主逻辑已维护跟随坐标；渲染层只做平滑，避免模拟位置和画面各走一套。
      const tx = roomCenter.x + follower.x;
      const tz = roomCenter.z + follower.z;
      const blend = 1 - Math.exp(-10 * dt);
      if (visual.root.position.lengthSq() < 0.01) visual.root.position.set(tx, groundY, tz);
      visual.root.position.x += (tx - visual.root.position.x) * blend;
      visual.root.position.z += (tz - visual.root.position.z) * blend;
      visual.root.position.y = groundY;
      visual.root.rotation.set(0, heading, 0);
      visual.body.rotation.x = 0;
      visual.head.position.set(0, 1.28, 0);
    });

    sprayVisualAmount += (((action.spraying ? 1 : 0) - sprayVisualAmount) * (1 - Math.exp(-16 * dt)));
    hitPulseVisual = Math.max(0, hitPulseVisual - dt * 4.5);
    if ((action.hitPulse ?? 0) > 0.5) hitPulseVisual = 1;
    sprayRoot.visible = sprayVisualAmount > 0.03 && Boolean(action.target);
    if (!action.target) return;
    const tx = action.targetWorld?.x ?? roomCenter.x + (action.target.x + 0.5) * CELL_SIZE - ROOM / 2;
    const tz = action.targetWorld?.z ?? roomCenter.z + (action.target.y + 0.5) * CELL_SIZE - ROOM / 2;
    const targetY = action.targetWorld?.y ?? groundY + 0.62;
    const start = new THREE.Vector3(px, groundY + 1.12, pz);
    const wantedEnd = new THREE.Vector3(tx, targetY - 0.18, tz);
    if (sprayAim.lengthSq() < 0.01) sprayAim.copy(wantedEnd);
    sprayAim.lerp(wantedEnd, 1 - Math.exp(-22 * dt));
    const direction = sprayAim.clone().sub(start);
    const length = Math.max(0.2, direction.length());
    sprayRoot.position.copy(start);
    sprayRoot.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.clone().normalize()
    );
    sprayStream.visible = action.agent === 'water';
    powderCloud.visible = action.agent === 'dryPowder';
    sprayStream.scale.set(1, length, 1);
    sprayStream.position.y = length / 2;
    sprayMaterial.opacity = 0.5 * sprayVisualAmount;
    powderCloud.position.y = length;
    powderCloud.scale.setScalar(0.8 + Math.sin(performance.now() * 0.02) * 0.08);
    powderMaterial.opacity = 0.3 * sprayVisualAmount;
    hitGlow.position.y = length;
    hitGlow.visible = hitPulseVisual > 0.02;
    hitGlow.scale.setScalar(0.7 + hitPulseVisual * 0.8);
    hitMaterial.opacity = 0.4 * hitPulseVisual * sprayVisualAmount;
  }

  /** 当前是否站在楼梯间（楼梯井代替房间细节）。 */
  function inStairRoom(): boolean {
    const room = floorPlan && currentRoomId ? floorPlan.byId[currentRoomId] : null;
    if (room) return room.kind === 'stair';
    return Boolean(currentRoomId?.startsWith('stair'));
  }

  function stairFloor(): number {
    return floorPlan?.floor ?? 0;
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
      shaft: inStairRoom() ? stairFloor() : null,
      feetY,
      room: currentRoomId,
      center: { x: roomCenter.x, z: roomCenter.z },
      spraying: sprayVisualAmount > 0.5,
      rescueProgress: 0,
      leadRig: {
        ropes: leadRopes.map((rope) => rope.visible),
        firefighter: Object.fromEntries((['left', 'right'] as const).flatMap((side) => {
          const bones = firefighterBones[side];
          if (!bones) return [];
          return [[side, {
            shoulder: bones.upper.getWorldPosition(new THREE.Vector3()).toArray(),
            hand: bones.hand.getWorldPosition(new THREE.Vector3()).toArray(),
          }]];
        })),
        residents: escortVisuals.map((visual) => ({
          root: visual.root.getWorldPosition(new THREE.Vector3()).toArray(),
          leftHand: visual.arms.left.hand.getWorldPosition(new THREE.Vector3()).toArray(),
          rightHand: visual.arms.right.hand.getWorldPosition(new THREE.Vector3()).toArray(),
        })),
      },
      crew: {
        visible: crewRoot.visible,
        x: crewRoot.position.x,
        z: crewRoot.position.z,
        waiting: crewRing.visible,
      },
    };
  }

  /** 角色朝 (dx,dz)，镜头放到角色身后；yaw 与 heading 同步，避免上楼时横着走。 */
  function faceDirection(dx: number, dz: number): void {
    const len = Math.hypot(dx, dz);
    if (!Number.isFinite(len) || len < 1e-4) return;
    heading = Math.atan2(dx / len, dz / len);
    headingTarget = heading;
    yaw = heading + Math.PI;
    cameraRecenterRequested = false;
  }

  /** 世界点投影到页面坐标（客户端像素），供调试与自动化点击。 */
  function project(
    worldX: number,
    worldY: number,
    worldZ: number
  ): { x: number; y: number; visible: boolean } {
    camera.updateMatrixWorld();
    const point = new THREE.Vector3(worldX, worldY, worldZ).project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + ((point.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - point.y) / 2) * rect.height,
      visible: point.z < 1,
    };
  }

  /** 画布点击：优先拾取门板，否则把射线落到本层地面上。 */
  function pick(ndc: { x: number; y: number }): PickResult | null {
    if (!floorPlan) return null;
    camera.updateMatrixWorld();
    raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
    raycaster.near = 0.05;
    raycaster.far = 40;

    const hits = cameraObstacles.length > 0 ? raycaster.intersectObjects(cameraObstacles, true) : [];
    const first = hits[0] ?? null;
    const doorHit = floorWorld
      ? raycaster.intersectObjects(floorWorld.doorHits, false)[0] ?? null
      : null;
    if (doorHit && (!first || doorHit.distance < first.distance + 0.08)) {
      const linkId = floorWorld?.doorLinkAt(doorHit.object);
      if (linkId) {
        const point = { x: doorHit.point.x, z: doorHit.point.z };
        return { point, roomId: currentRoomId, doorLinkId: linkId };
      }
    }
    const escortHits = escortVisuals.map((visual) => visual.hit);
    const residentHits = raycaster.intersectObjects([...residentHitMeshes, ...escortHits], false);
    const residentHit = residentHits.find((hit) => hit.object.visible && hit.object.userData.residentId);
    // 墙体/门板/家具比居民更近时，不允许隔着障碍物点人。
    if (residentHit && (!first || residentHit.distance < first.distance - 0.05)) {
      return {
        point: { x: residentHit.point.x, z: residentHit.point.z },
        roomId: currentRoomId,
        doorLinkId: null,
        residentId: residentHit.object.userData.residentId as string,
      };
    }

    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -floorY);
    const floorPoint = new THREE.Vector3();
    const hitFloor = raycaster.ray.intersectPlane(plane, floorPoint);

    if (first && floorWorld) {
      const linkId = floorWorld.doorLinkAt(first.object);
      if (linkId) {
        // 点在门上：目标落到门后方 0.9m，进门后继续走向房间内部。
        const dir = raycaster.ray.direction;
        const point = {
          x: first.point.x + dir.x * 0.9,
          z: first.point.z + dir.z * 0.9,
        };
        return { point, roomId: roomAt(floorPlan, point.x, point.z)?.id ?? null, doorLinkId: linkId };
      }
      const floorDistance = hitFloor ? raycaster.ray.origin.distanceTo(floorPoint) : Infinity;
      // 点在墙上：走到墙前一点，不穿到墙后的房间。
      if (first.distance < floorDistance - 0.05) {
        const toPlayer = new THREE.Vector3(
          playerRoot.position.x,
          floorY + 1,
          playerRoot.position.z
        )
          .sub(first.point)
          .normalize();
        const point = {
          x: first.point.x + toPlayer.x * 0.45,
          z: first.point.z + toPlayer.z * 0.45,
        };
        const room = roomAt(floorPlan, point.x, point.z);
        return { point, roomId: room?.id ?? currentRoomId, doorLinkId: null };
      }
    }
    if (!hitFloor) return null;
    const room = roomAt(floorPlan, floorPoint.x, floorPoint.z);
    return {
      point: { x: floorPoint.x, z: floorPoint.z },
      roomId: room?.id ?? null,
      doorLinkId: null,
    };
  }

  return {
    sync,
    render,
    resize,
    dispose,
    cameraYaw: () => yaw,
    actorHeading: () => heading,
    faceHeading(target: number, dt: number) {
      headingTarget = target;
      if (dt <= 0) heading = target;
    },
    faceDirection,
    recenterCamera() {
      cameraRecenterRequested = true;
      lastLookAt = 0;
    },
    setProps,
    setFloor,
    setRoom,
    setDoors,
    setCrew(crew: StageCrew | null) {
      crewTarget = crew ? { ...crew } : null;
    },
    pick,
    project,
    debug,
  };
}
