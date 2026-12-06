import type { BuildingGraph, RoomBounds, RoomLink } from '../spatial/rooms';
import {
  adjacentSide,
  doorPort,
  roomCenter,
  roomKind,
  type Point2,
  type Side,
} from '../spatial/floorLayout';
import { SHAFT_LEVEL_H } from '../spatial/stairGeometry';

/** 可通过交互锚点完成的特殊通行；普通门仍由楼层平面直接处理。 */
export type AccessKind = 'window' | 'ladder' | 'breach' | 'internalStair';

/** 普通门也复用同一套墙口几何，但不扩大上层特殊通行的 AccessKind 联合。 */
export type DoorAccessKind = AccessKind | 'door';

export interface AccessAnchor<K extends string = AccessKind> {
  kind: K;
  linkId: string;
  fromRoomId: string;
  toRoomId: string;
  /** 起点与落点均为整层世界 XZ；Y 为世界脚底高度。 */
  approach: Point2;
  exit: Point2;
  fromY: number;
  toY: number;
}

export interface AccessPosition extends Point2 {
  y: number;
}

const EPS = 0.05;
const WALL_APPROACH = 0.95;
const WALL_EXIT = 0.95;
const SOUTH_LADDER_INSET = 1.2;

const OPPOSITE: Record<Side, Side> = {
  north: 'south',
  south: 'north',
  east: 'west',
  west: 'east',
};

const NORMAL: Record<Side, Point2> = {
  east: { x: 1, z: 0 },
  west: { x: -1, z: 0 },
  north: { x: 0, z: 1 },
  south: { x: 0, z: -1 },
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function overlap(a: RoomBounds, b: RoomBounds): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  widthX: number;
  depthZ: number;
} {
  const minX = Math.max(a.x, b.x);
  const maxX = Math.min(a.x + a.w, b.x + b.w);
  const minZ = Math.max(a.z, b.z);
  const maxZ = Math.min(a.z + a.d, b.z + b.d);
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    widthX: Math.max(0, maxX - minX),
    depthZ: Math.max(0, maxZ - minZ),
  };
}

/**
 * 竖向通道在重叠平面上的 XZ：优先南侧重叠区，避免梯子落在房间中央或北侧家具区。
 * 只有一轴相接时，沿共享边取南段；完全不重叠时回落到 from 房间中心。
 */
function verticalAccessXZ(a: RoomBounds, b: RoomBounds): Point2 {
  const area = overlap(a, b);
  const ca = roomCenter({ bounds: a });
  if (area.widthX > EPS && area.depthZ > EPS) {
    return {
      x: (area.minX + area.maxX) / 2,
      z: area.minZ + Math.min(SOUTH_LADDER_INSET, area.depthZ / 2),
    };
  }
  if (area.widthX > EPS) {
    return {
      x: (area.minX + area.maxX) / 2,
      z: clamp(ca.z, Math.min(a.z, b.z), Math.max(a.z + a.d, b.z + b.d)),
    };
  }
  if (area.depthZ > EPS) {
    return {
      x: clamp(ca.x, Math.min(a.x, b.x), Math.max(a.x + a.w, b.x + b.w)),
      z: (area.minZ + area.maxZ) / 2,
    };
  }
  return ca;
}

function wallAnchor(
  graph: BuildingGraph,
  link: RoomLink,
  from: 'a' | 'b',
  fromRoomId: string,
  toRoomId: string,
  fromY: number,
  toY: number,
  kind: DoorAccessKind
): AccessAnchor<DoorAccessKind> | null {
  const ports = doorPort(graph, link);
  const ra = graph.rooms[fromRoomId];
  const rb = graph.rooms[toRoomId];
  if (!ports || !ra || !rb) return null;

  const port = from === 'a' ? ports.a : ports.b;
  const center = roomCenter({ bounds: ra.bounds });
  const halfW = ra.bounds.w / 2;
  const halfD = ra.bounds.d / 2;
  const mid: Point2 =
    port.side === 'east'
      ? { x: center.x + halfW, z: center.z + port.offset }
      : port.side === 'west'
        ? { x: center.x - halfW, z: center.z + port.offset }
        : port.side === 'north'
          ? { x: center.x + port.offset, z: center.z + halfD }
          : { x: center.x + port.offset, z: center.z - halfD };
  const normal = NORMAL[port.side];
  const wallX = mid.x;
  const wallZ = mid.z;

  // 防止显式 offset 把落点推出共享墙段；几何仍保留调用方指定的沿墙位置。
  const side = adjacentSide(ra.bounds, rb.bounds) ?? port.side;
  if (side === 'east' || side === 'west') {
    mid.z = clamp(mid.z, Math.max(ra.bounds.z, rb.bounds.z), Math.min(ra.bounds.z + ra.bounds.d, rb.bounds.z + rb.bounds.d));
  } else {
    mid.x = clamp(mid.x, Math.max(ra.bounds.x, rb.bounds.x), Math.min(ra.bounds.x + ra.bounds.w, rb.bounds.x + rb.bounds.w));
  }

  return {
    kind,
    linkId: link.id,
    fromRoomId,
    toRoomId,
    approach: {
      x: wallX - normal.x * WALL_APPROACH + (mid.x - wallX),
      z: wallZ - normal.z * WALL_APPROACH + (mid.z - wallZ),
    },
    exit: {
      x: wallX + normal.x * WALL_EXIT + (mid.x - wallX),
      z: wallZ + normal.z * WALL_EXIT + (mid.z - wallZ),
    },
    fromY,
    toY,
  };
}

function resolveFrom(link: RoomLink, from?: string): 'a' | 'b' {
  if (from === 'b' || from === link.b) return 'b';
  return 'a';
}

/**
 * 计算一条连接的定向通行锚点。
 *
 * from 可传 'a'/'b' 或房间 id，缺省为 link.a。只有 blocked 会拒绝几何计算；
 * sealed 只表示尚未破开，仍返回墙口，供工具目标、轮廓和两侧交互使用。
 */
export function accessAnchor(
  graph: BuildingGraph,
  link: RoomLink,
  from?: string
): AccessAnchor<DoorAccessKind> | null {
  if (link.blocked) return null;
  const side = resolveFrom(link, from);
  const fromRoomId = side === 'a' ? link.a : link.b;
  const toRoomId = side === 'a' ? link.b : link.a;
  const ra = graph.rooms[fromRoomId];
  const rb = graph.rooms[toRoomId];
  if (!ra || !rb) return null;

  const fromY = ra.floor * SHAFT_LEVEL_H;
  const toY = rb.floor * SHAFT_LEVEL_H;

  if (link.kind === 'door' || link.kind === 'window' || link.kind === 'breach') {
    const kind: DoorAccessKind = link.kind;
    const wall = wallAnchor(graph, link, side, fromRoomId, toRoomId, fromY, toY, kind);
    if (wall) return wall;
    // 非共边的特殊连接仍给一个可计算的 fallback；正常经典户型不会走到这里。
    if (!adjacentSide(ra.bounds, rb.bounds)) {
      const a = roomCenter(ra);
      const b = roomCenter(rb);
      return {
        kind,
        linkId: link.id,
        fromRoomId,
        toRoomId,
        approach: a,
        exit: b,
        fromY,
        toY,
      };
    }
    return null;
  }

  if (link.kind === 'ladder') {
    const xz = verticalAccessXZ(ra.bounds, rb.bounds);
    return {
      kind: 'ladder',
      linkId: link.id,
      fromRoomId,
      toRoomId,
      approach: xz,
      exit: { ...xz },
      fromY,
      toY,
    };
  }

  if (link.kind === 'stair') {
    // 专用楼梯间由 stairRoute 的 U 型路线处理；这里只处理普通房间内的跃层楼梯。
    if (roomKind(ra.id) === 'stair' || roomKind(rb.id) === 'stair') return null;
    if (ra.floor === rb.floor) return null;
    const xz = verticalAccessXZ(ra.bounds, rb.bounds);
    return {
      kind: 'internalStair',
      linkId: link.id,
      fromRoomId,
      toRoomId,
      approach: xz,
      exit: { ...xz },
      fromY,
      toY,
    };
  }

  return null;
}

/** 取锚点上的一点；progress <0/>1 会夹到两端，XZ 与脚底 Y 同步插值。 */
export function accessPositionAt(
  anchor: AccessAnchor<string>,
  progress: number
): AccessPosition {
  const t = Number.isFinite(progress) ? clamp(progress, 0, 1) : 0;
  return {
    x: anchor.approach.x + (anchor.exit.x - anchor.approach.x) * t,
    z: anchor.approach.z + (anchor.exit.z - anchor.approach.z) * t,
    y: anchor.fromY + (anchor.toY - anchor.fromY) * t,
  };
}

/** 供调用方在另一侧复用同一 link，而不必手工交换房间。 */
export function reverseAccessAnchor<K extends string>(
  anchor: AccessAnchor<K>
): AccessAnchor<K> {
  return {
    ...anchor,
    fromRoomId: anchor.toRoomId,
    toRoomId: anchor.fromRoomId,
    approach: anchor.exit,
    exit: anchor.approach,
    fromY: anchor.toY,
    toY: anchor.fromY,
  };
}

/** 门的反方向墙口辅助：目前主要供测试/调试确认 offset 位于正确一侧。 */
export function oppositeSide(side: Side): Side {
  return OPPOSITE[side];
}
