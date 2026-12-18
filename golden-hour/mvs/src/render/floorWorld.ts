/**
 * 整层实景：把当前楼层所有房间一次性建成真实几何。
 *
 * 共享墙只建一次；门洞由两端房间的 port 推导，门板按 link id 开合。
 * 这样相机不再靠“隐藏墙”看进屋，邻房也不是黑壳。
 */

import * as THREE from 'three';
import { ROOM_SIZE_M } from '../sim/spatial/coords';
import { CELL_SIZE, clamp01, type RoomState } from '../sim/spatial/fields';
import type { DoorPort, FloorPlan, RoomPlan, Side } from '../sim/spatial/floorLayout';
import {
  createBed,
  createBookshelf,
  createChair,
  createCoffeeTable,
  createDesk,
  createDrum,
  createFridge,
  createFurnitureMaterials,
  createKitchenCounter,
  createNightstand,
  createPlant,
  createRug,
  createShoeRack,
  createSofa,
  createTvStand,
  createWardrobe,
} from './furniture';

const ROOM = ROOM_SIZE_M;
const WALL_H = 2.7;
const WALL_THICK = 0.12;
const EPS = 0.05;

const BASE = new THREE.Color(0x242b32);
const HOT = new THREE.Color(0x8f2f10);
const FIRE = new THREE.Color(0xff7a1a);
const SMOKE = new THREE.Color(0x4a4f55);
const WATER = new THREE.Color(0x2a6296);
const STEAM = new THREE.Color(0xbfc7cf);

const SIDE_AXIS: Record<Side, 'x' | 'z'> = {
  east: 'z',
  west: 'z',
  north: 'x',
  south: 'x',
};

export interface FloorWorld {
  group: THREE.Group;
  /** 相机弹簧臂的遮挡物。 */
  colliders: THREE.Object3D[];
  /** 已打开的门 link id。 */
  setDoors(openIds: string[]): void;
  /** 所有房间的地砖按当前火场状态重新上色。 */
  updateStates(states: Record<string, RoomState>): void;
  /** 推进门板动画。 */
  update(dt: number): void;
  /** 命中的门板对应的 link id；不是门返回 null。 */
  doorLinkAt(object: THREE.Object3D): string | null;
  /** 门洞专用命中区；不参与相机遮挡，只用于点击拾取。 */
  doorHits: THREE.Object3D[];
  dispose(): void;
}

interface DoorVisual {
  mesh: THREE.Mesh;
  base: THREE.Vector3;
  axis: 'x' | 'z';
  width: number;
  open: number;
  target: number;
}

function sideCoord(room: RoomPlan, side: Side): number {
  if (side === 'east') return room.bounds.x + room.bounds.w;
  if (side === 'west') return room.bounds.x;
  if (side === 'north') return room.bounds.z + room.bounds.d;
  return room.bounds.z;
}

function overlap(a: RoomPlan, b: RoomPlan, side: Side): number {
  if (side === 'east' || side === 'west') {
    return Math.min(a.bounds.z + a.bounds.d, b.bounds.z + b.bounds.d) - Math.max(a.bounds.z, b.bounds.z);
  }
  return Math.min(a.bounds.x + a.bounds.w, b.bounds.x + b.bounds.w) - Math.max(a.bounds.x, b.bounds.x);
}

/** 与 room 在 side 方向共边的房间；没有返回 null。 */
function neighbor(plan: FloorPlan, room: RoomPlan, side: Side): RoomPlan | null {
  for (const other of plan.rooms) {
    if (other.id === room.id) continue;
    if (side === 'east') {
      if (Math.abs(room.bounds.x + room.bounds.w - other.bounds.x) > EPS) continue;
    } else if (side === 'west') {
      if (Math.abs(other.bounds.x + other.bounds.w - room.bounds.x) > EPS) continue;
    } else if (side === 'north') {
      if (Math.abs(room.bounds.z + room.bounds.d - other.bounds.z) > EPS) continue;
    } else if (Math.abs(other.bounds.z + other.bounds.d - room.bounds.z) > EPS) {
      continue;
    }
    if (overlap(room, other, side) > 0.9) return other;
  }
  return null;
}

/** 共享墙只让一侧建房；楼梯间不建墙，由楼梯井自己围护。 */
function ownsSide(plan: FloorPlan, room: RoomPlan, side: Side): boolean {
  if (room.kind === 'stair') return false;
  const other = neighbor(plan, room, side);
  if (!other) return true;
  if (other.kind === 'stair') return true;
  return other.id > room.id;
}

function tileColor(state: RoomState | undefined, index: number): THREE.Color {
  const color = BASE.clone();
  const cell = state?.cells[index];
  if (!cell) return color;
  color.lerp(HOT, clamp01(cell.heat * 0.8));
  color.lerp(FIRE, clamp01(cell.fire * 1.1));
  color.lerp(SMOKE, clamp01(cell.smoke * 0.5));
  color.lerp(WATER, clamp01(cell.water * 0.55));
  color.lerp(STEAM, clamp01(cell.steam * 0.45));
  return color;
}

export function createFloorWorld(
  plan: FloorPlan,
  states: Record<string, RoomState> = {}
): FloorWorld {
  const group = new THREE.Group();
  const colliders: THREE.Object3D[] = [];
  const doorVisuals = new Map<string, DoorVisual>();
  const doorMeshLinks = new Map<THREE.Object3D, string>();
  const doorHits: THREE.Object3D[] = [];
  /** 每个房间的地砖材质，供火场状态实时上色。 */
  const roomTileMaterials = new Map<string, THREE.MeshStandardMaterial[]>();

  const wallMaterial = new THREE.MeshStandardMaterial({
    color: 0x333d47,
    roughness: 0.9,
    metalness: 0.03,
  });
  const slabMaterial = new THREE.MeshStandardMaterial({ color: 0x121820, roughness: 1 });
  const doorMaterial = new THREE.MeshStandardMaterial({
    color: 0x5a4630,
    roughness: 0.75,
    metalness: 0.08,
  });
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0x8fb6cc,
    roughness: 0.18,
    metalness: 0.1,
    transparent: true,
    opacity: 0.32,
  });
  /** 家具统一走倒角资产与配套材质，避免盒子叠盒子的“灰模感”。 */
  const mats = createFurnitureMaterials();
  const trimMaterial = new THREE.MeshStandardMaterial({ color: 0xb9b2a4, roughness: 0.7, metalness: 0.02 });
  const paintingMaterial = new THREE.MeshStandardMaterial({ color: 0x6d7f86, roughness: 0.85 });

  const addMesh = (
    mesh: THREE.Mesh,
    parent: THREE.Object3D = group,
    collide = true
  ): THREE.Mesh => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    if (collide) colliders.push(mesh);
    return mesh;
  };

  const addFloor = (room: RoomPlan): void => {
    const slab = addMesh(
      new THREE.Mesh(new THREE.BoxGeometry(ROOM + 0.12, 0.14, ROOM + 0.12), slabMaterial),
      group,
      false
    );
    slab.position.set(room.center.x, -0.075, room.center.z);

    const cols = Math.round(ROOM / CELL_SIZE);
    const geometry = new THREE.PlaneGeometry(CELL_SIZE * 0.96, CELL_SIZE * 0.96);
    const state = states[room.id];
    const materials: THREE.MeshStandardMaterial[] = [];
    for (let y = 0; y < cols; y++) {
      for (let x = 0; x < cols; x++) {
        const index = y * cols + x;
        const material = new THREE.MeshStandardMaterial({
          color: tileColor(state, index),
          roughness: 0.92,
          metalness: 0.04,
        });
        materials.push(material);
        const tile = new THREE.Mesh(geometry, material);
        tile.rotation.x = -Math.PI / 2;
        tile.position.set(
          room.center.x + (x + 0.5) * CELL_SIZE - ROOM / 2,
          0.006,
          room.center.z + (y + 0.5) * CELL_SIZE - ROOM / 2
        );
        tile.receiveShadow = true;
        group.add(tile);
      }
    }
    roomTileMaterials.set(room.id, materials);
  };

  const addWallSide = (room: RoomPlan, side: Side, ports: DoorPort[]): void => {
    const axis = SIDE_AXIS[side];
    const boundary = sideCoord(room, side);
    const size = axis === 'z' ? room.bounds.d : room.bounds.w;
    const center = axis === 'z' ? room.center.z : room.center.x;
    const half = size / 2 + 0.12;
    const sorted = [...ports].sort((a, b) => a.offset - b.offset);
    let cursor = -half;
    /** 每面墙最多一幅挂画，避免整墙相框。 */
    let picturePlaced = false;

    /** 墙体朝向房间内侧的方向；踢脚线与门套都贴在这一面。 */
    const inward =
      axis === 'z'
        ? Math.sign(room.center.z - boundary) || 1
        : Math.sign(room.center.x - boundary) || 1;
    const innerFace = WALL_THICK / 2 + 0.02;

    const skirting = (from: number, to: number): void => {
      const length = to - from;
      if (length <= 0.02) return;
      const mesh = new THREE.Mesh(
        axis === 'z'
          ? new THREE.BoxGeometry(0.035, 0.1, length)
          : new THREE.BoxGeometry(length, 0.1, 0.035),
        trimMaterial
      );
      const along = center + (from + to) / 2;
      mesh.position.set(
        axis === 'z' ? boundary + inward * innerFace : along,
        0.05,
        axis === 'z' ? along : boundary + inward * innerFace
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    };

    const segment = (from: number, to: number, y0: number, y1: number): void => {
      const length = to - from;
      if (length <= 0.001 || y1 - y0 <= 0.001) return;
      const mesh =
        axis === 'z'
          ? new THREE.Mesh(
              new THREE.BoxGeometry(WALL_THICK, y1 - y0, length),
              wallMaterial
            )
          : new THREE.Mesh(
              new THREE.BoxGeometry(length, y1 - y0, WALL_THICK),
              wallMaterial
            );
      const along = center + (from + to) / 2;
      mesh.position.set(
        axis === 'z' ? boundary : along,
        (y0 + y1) / 2,
        axis === 'z' ? along : boundary
      );
      // 每段墙独立材质，镜头遮挡时只淡出挡视线的那一段，不影响整层墙体。
      mesh.material = wallMaterial.clone();
      mesh.userData.wallOccluder = true;
      addMesh(mesh);
      // 落地墙段补踢脚线；门窗上方过梁不补。
      if (y0 === 0) skirting(from, to);
      // 完整墙面才有资格挂东西；门窗过梁与窗下墙不挂。
      if (y0 === 0 && y1 >= WALL_H - 0.01 && length > 1.5) {
        wallDetails(from, to);
      }
    };

    /** 墙面小件：插座、挂画。位置按墙段长度推算，避开门窗。 */
    const wallDetails = (from: number, to: number): void => {
      const length = to - from;
      const face = boundary + inward * innerFace;
      const fixture = (
        along: number,
        y: number,
        w: number,
        h: number,
        d: number,
        material: THREE.Material
      ): THREE.Mesh => {
        const mesh = new THREE.Mesh(
          axis === 'z'
            ? new THREE.BoxGeometry(d, h, w)
            : new THREE.BoxGeometry(w, h, d),
          material
        );
        mesh.position.set(
          axis === 'z' ? face : center + along,
          y,
          axis === 'z' ? center + along : face
        );
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
        return mesh;
      };

      // 插座：靠墙脚，每段墙最多两个。
      fixture(from + length * 0.28, 0.3, 0.086, 0.086, 0.014, mats.ceramic);
      if (length > 3) fixture(from + length * 0.72, 0.3, 0.086, 0.086, 0.014, mats.ceramic);

      // 挂画：每面墙最多一幅，尺寸随墙段长度收敛。
      if (length > 2.3 && !picturePlaced) {
        picturePlaced = true;
        const pictureWidth = Math.min(0.78, length * 0.32);
        const pictureHeight = pictureWidth * 0.72;
        fixture(from + length * 0.62, 1.6, pictureWidth, pictureHeight, 0.03, mats.woodDark);
        fixture(
          from + length * 0.62,
          1.6,
          pictureWidth - 0.1,
          pictureHeight - 0.1,
          0.038,
          paintingMaterial
        );
      }
    };

    /** 门洞内侧的门套：两条立边 + 一条上边，遮住墙板断面的毛边。 */
    const doorCasing = (port: DoorPort): void => {
      if (port.kind !== 'door') return;
      const face = boundary + inward * innerFace;
      const trimAt = (along: number, height: number, y: number, alongSize: number): void => {
        const mesh = new THREE.Mesh(
          axis === 'z'
            ? new THREE.BoxGeometry(0.03, height, alongSize)
            : new THREE.BoxGeometry(alongSize, height, 0.03),
          trimMaterial
        );
        mesh.position.set(
          axis === 'z' ? face : center + along,
          y,
          axis === 'z' ? center + along : face
        );
        mesh.castShadow = true;
        group.add(mesh);
      };
      trimAt(port.offset - port.width / 2 - 0.035, 2.14, 1.07, 0.07);
      trimAt(port.offset + port.width / 2 + 0.035, 2.14, 1.07, 0.07);
      trimAt(port.offset, 0.07, 2.1, port.width + 0.15);

      // 门边开关：进门一伸手就能碰到的高度。
      const switchAlong = port.offset + port.width / 2 + 0.3;
      const switchPlate = new THREE.Mesh(
        axis === 'z'
          ? new THREE.BoxGeometry(0.018, 0.12, 0.09)
          : new THREE.BoxGeometry(0.09, 0.12, 0.018),
        mats.ceramic
      );
      switchPlate.position.set(
        axis === 'z' ? face : center + switchAlong,
        1.26,
        axis === 'z' ? center + switchAlong : face
      );
      switchPlate.castShadow = true;
      group.add(switchPlate);
    };

    for (const port of sorted) {
      const start = port.offset - port.width / 2;
      const end = port.offset + port.width / 2;
      if (start > cursor) segment(cursor, start, 0, WALL_H);
      segment(start, end, 2.05, WALL_H);
      if (port.kind === 'window') segment(start, end, 0, 0.82);
      cursor = end;

      const along = center + port.offset;
      doorCasing(port);
      // 门洞/打开后的门板也需要可点；透明命中区不参与镜头遮挡。
      const doorHit = new THREE.Mesh(
        new THREE.BoxGeometry(
          axis === 'z' ? 0.16 : port.width,
          2.05,
          axis === 'z' ? port.width : 0.16
        ),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      );
      doorHit.position.set(
        axis === 'z' ? boundary : along,
        1.025,
        axis === 'z' ? along : boundary
      );
      addMesh(doorHit, group, false);
      doorMeshLinks.set(doorHit, port.linkId);
      doorHits.push(doorHit);
      if (port.kind === 'window') {
        const pane = new THREE.Mesh(
          new THREE.BoxGeometry(
            axis === 'z' ? 0.05 : port.width * 0.94,
            1.2,
            axis === 'z' ? port.width * 0.94 : 0.05
          ),
          glassMaterial
        );
        pane.position.set(
          axis === 'z' ? boundary : along,
          1.42,
          axis === 'z' ? along : boundary
        );
        addMesh(pane, group, false);
        // 窗帘：一根杆 + 两片布，窗外不一定有景，但窗内要有生活痕迹。
        const face = boundary + inward * innerFace;
        const rod = new THREE.Mesh(
          axis === 'z'
            ? new THREE.CylinderGeometry(0.014, 0.014, port.width + 0.34, 8)
            : new THREE.CylinderGeometry(0.014, 0.014, port.width + 0.34, 8),
          mats.metal
        );
        if (axis === 'z') rod.rotation.x = Math.PI / 2;
        else rod.rotation.z = Math.PI / 2;
        rod.position.set(
          axis === 'z' ? face : along,
          2.16,
          axis === 'z' ? along : face
        );
        group.add(rod);
        for (const direction of [-1, 1]) {
          const curtain = new THREE.Mesh(
            axis === 'z'
              ? new THREE.BoxGeometry(0.05, 1.42, 0.34)
              : new THREE.BoxGeometry(0.34, 1.42, 0.05),
            mats.fabricDark
          );
          curtain.position.set(
            axis === 'z' ? face - inward * 0.03 : along + direction * (port.width / 2 + 0.05),
            1.42,
            axis === 'z' ? along + direction * (port.width / 2 + 0.05) : face - inward * 0.03
          );
          curtain.castShadow = true;
          group.add(curtain);
        }
      } else {
        const width = port.width * 0.94;
        const panel = new THREE.Mesh(
          new THREE.BoxGeometry(
            axis === 'z' ? 0.06 : width,
            2,
            axis === 'z' ? width : 0.06
          ),
          doorMaterial
        );
        panel.position.set(
          axis === 'z' ? boundary : along,
          1.01,
          axis === 'z' ? along : boundary
        );
        panel.material = doorMaterial.clone();
        panel.userData.wallOccluder = true;
        panel.userData.doorOccluder = true;
        addMesh(panel);
        // 门把手随门板一起滑动，位置按门板局部坐标算，避免开门后把手留在原地。
        for (const face of [-1, 1]) {
          const handle = new THREE.Mesh(
            new THREE.CylinderGeometry(0.011, 0.011, 0.13, 8),
            mats.metal
          );
          if (axis === 'z') {
            handle.rotation.x = Math.PI / 2;
            handle.position.set(face * 0.045, 0.04, width / 2 - 0.11);
          } else {
            handle.rotation.z = Math.PI / 2;
            handle.position.set(width / 2 - 0.11, 0.04, face * 0.045);
          }
          panel.add(handle);
        }
        doorMeshLinks.set(panel, port.linkId);
        doorVisuals.set(port.linkId, {
          mesh: panel,
          base: panel.position.clone(),
          axis,
          width,
          open: 0,
          target: 0,
        });
      }
    }
    if (cursor < half) segment(cursor, half, 0, WALL_H);
  };

  const addFurniture = (room: RoomPlan): void => {
    if (room.kind !== 'room') return;
    const isBedroom = room.id.includes('201') || room.id.includes('205');
    const isKitchen = room.id.includes('203');
    const isStudy = room.id.includes('204');
    const cx = room.center.x;
    const cz = room.center.z;

    /**
     * 摆放资产：整组加入层世界，组内每个实心网格都登记为相机遮挡物，
     * 接触阴影贴片（noCollide）不参与射线，否则相机贴地时会被“空气墙”顶住。
     */
    const place = (object: THREE.Object3D, x: number, z: number, rotationY = 0): void => {
      object.position.set(x, 0, z);
      object.rotation.y = rotationY;
      group.add(object);
      object.traverse((child) => {
        if (child instanceof THREE.Mesh && !child.userData.noCollide) colliders.push(child);
      });
    };

    if (isBedroom) {
      place(createBed(mats), cx + 1.45, cz - 1.35);
      place(createNightstand(mats), cx + 0.4, cz - 2.3);
      place(createWardrobe(mats), cx - 2.3, cz + 1.5, Math.PI);
      place(createChair(mats), cx - 1.55, cz - 0.35, -Math.PI / 2);
      place(createRug(mats, 2.2, 1.5), cx + 1.2, cz + 0.35);
    } else {
      place(createSofa(mats), cx + 1.5, cz + 1.6, Math.PI);
      place(createCoffeeTable(mats), cx + 1.4, cz + 0.45);
      place(createTvStand(mats), cx + 1.4, cz - 2.5);
      place(createBookshelf(mats), cx - 2.35, cz - 0.6, Math.PI / 2);
      place(createDrum(mats), cx - 1.9, cz + 1.6);
      place(createRug(mats, 2.7, 1.9), cx + 1.25, cz + 0.85);
    }

    if (isKitchen) {
      place(createKitchenCounter(mats), cx + 0.7, cz - 2.4);
      place(createFridge(mats), cx - 1.9, cz - 2.45);
    } else if (isStudy) {
      place(createDesk(mats), cx - 1.3, cz - 2.1);
      place(createChair(mats), cx - 1.3, cz - 1.4, Math.PI);
      place(createBookshelf(mats), cx + 2.35, cz - 0.3, -Math.PI / 2);
    }

    // 门侧鞋架、角落绿植与顶部补光：低遮挡，不阻挡可行走路径。
    place(createShoeRack(mats), cx - 2.35, cz - 1.95, Math.PI / 2);
    place(createPlant(mats), cx - 2.45, cz + 2.35);
    // 顶部补光不投影：补房间上部的暗角，让墙不再一半死黑。
    const ceilingLight = new THREE.PointLight(0xffcf9a, 15, 10, 2);
    ceilingLight.position.set(cx, 2.42, cz);
    group.add(ceilingLight);
  };

  for (const room of plan.rooms) {
    if (room.kind === 'stair') continue;
    addFloor(room);
    for (const side of ['north', 'south', 'east', 'west'] as Side[]) {
      if (!ownsSide(plan, room, side)) continue;
      addWallSide(
        room,
        side,
        room.ports.filter((port) => port.side === side)
      );
    }
    addFurniture(room);
  }

  function setDoors(openIds: string[]): void {
    const open = new Set(openIds);
    for (const [linkId, visual] of doorVisuals) {
      visual.target = open.has(linkId) ? 1 : 0;
    }
  }

  function update(dt: number): void {
    const blend = 1 - Math.exp(-12 * Math.max(0, dt));
    for (const visual of doorVisuals.values()) {
      visual.open += (visual.target - visual.open) * blend;
      const shift = visual.width * visual.open;
      if (visual.axis === 'z') {
        visual.mesh.position.set(visual.base.x, visual.base.y, visual.base.z + shift);
      } else {
        visual.mesh.position.set(visual.base.x + shift, visual.base.y, visual.base.z);
      }
    }
    group.updateMatrixWorld(true);
  }

  function dispose(): void {
    group.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.dispose();
    });
  }

  function updateStates(states: Record<string, RoomState>): void {
    for (const [roomId, materials] of roomTileMaterials) {
      const state = states[roomId];
      for (let i = 0; i < materials.length; i++) {
        materials[i].color.copy(tileColor(state, i));
      }
    }
  }

  function doorLinkAt(object: THREE.Object3D): string | null {
    let node: THREE.Object3D | null = object;
    while (node) {
      const linkId = doorMeshLinks.get(node);
      if (linkId) return linkId;
      node = node.parent;
    }
    return null;
  }

  return { group, colliders, setDoors, updateStates, update, doorLinkAt, doorHits, dispose };
}
