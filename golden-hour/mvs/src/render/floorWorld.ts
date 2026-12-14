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
    color: 0x3a4550,
    roughness: 0.9,
    metalness: 0.03,
  });
  const slabMaterial = new THREE.MeshStandardMaterial({ color: 0x171d23, roughness: 1 });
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
  const furnitureMaterial = new THREE.MeshStandardMaterial({ color: 0x6b5140, roughness: 0.95 });
  const fabricMaterial = new THREE.MeshStandardMaterial({ color: 0x7d6b58, roughness: 1 });
  const beddingMaterial = new THREE.MeshStandardMaterial({ color: 0x8b8579, roughness: 1 });
  const woodMaterial = new THREE.MeshStandardMaterial({ color: 0x594434, roughness: 0.88 });
  const metalMaterial = new THREE.MeshStandardMaterial({ color: 0x59636c, roughness: 0.5, metalness: 0.35 });
  const drumMaterial = new THREE.MeshStandardMaterial({
    color: 0x3c4a3a,
    metalness: 0.4,
    roughness: 0.5,
  });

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
    };

    for (const port of sorted) {
      const start = port.offset - port.width / 2;
      const end = port.offset + port.width / 2;
      if (start > cursor) segment(cursor, start, 0, WALL_H);
      segment(start, end, 2.05, WALL_H);
      if (port.kind === 'window') segment(start, end, 0, 0.82);
      cursor = end;

      const along = center + port.offset;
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

    if (isBedroom) {
      // 床架、床垫、枕头与床头柜让 201 一眼像住宅卧室。
      const frame = addMesh(new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.28, 2.15), woodMaterial));
      frame.position.set(room.center.x + 1.45, 0.22, room.center.z - 1.35);
      const mattress = addMesh(new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.24, 2.02), beddingMaterial), group, false);
      mattress.position.set(room.center.x + 1.45, 0.46, room.center.z - 1.35);
      const pillow = addMesh(new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.13, 0.38), fabricMaterial), group, false);
      pillow.position.set(room.center.x + 1.45, 0.63, room.center.z - 2.08);
      const cabinet = addMesh(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.58, 0.52), woodMaterial));
      cabinet.position.set(room.center.x - 0.1, 0.29, room.center.z - 2.15);
    } else {
      const sofa = addMesh(new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.42, 0.78), fabricMaterial));
      sofa.position.set(room.center.x + 1.55, 0.28, room.center.z + 1.72);
      const back = addMesh(new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.72, 0.18), furnitureMaterial));
      back.position.set(room.center.x + 1.55, 0.66, room.center.z + 2.05);
      const table = addMesh(new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.65), woodMaterial), group, false);
      table.position.set(room.center.x + 1.45, 0.43, room.center.z + 0.65);
      for (const dx of [-0.45, 0.45]) {
        const leg = addMesh(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.4, 0.07), woodMaterial), group, false);
        leg.position.set(room.center.x + 1.45 + dx, 0.22, room.center.z + 0.65);
      }
    }

    if (isKitchen) {
      const counter = addMesh(new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.82, 0.58), furnitureMaterial));
      counter.position.set(room.center.x + 0.8, 0.41, room.center.z - 2.25);
      const hob = addMesh(new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.035, 0.46), metalMaterial), group, false);
      hob.position.set(room.center.x + 1.1, 0.84, room.center.z - 2.25);
    } else if (isStudy) {
      const desk = addMesh(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.09, 0.7), woodMaterial));
      desk.position.set(room.center.x - 1.25, 0.74, room.center.z - 1.8);
      const chair = addMesh(new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.46, 0.48), fabricMaterial));
      chair.position.set(room.center.x - 1.25, 0.28, room.center.z - 0.95);
    } else if (!isBedroom) {
      const drum = addMesh(
        new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.62, 14), drumMaterial)
      );
      drum.position.set(room.center.x - 1.45, 0.31, room.center.z + 1.05);
    }

    // 房门侧的鞋架与墙上小牌：低遮挡，不阻挡可行走路径。
    const rack = addMesh(new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.42, 0.28), woodMaterial), group, false);
    rack.position.set(room.center.x - 2.35, 0.21, room.center.z - 1.85);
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
