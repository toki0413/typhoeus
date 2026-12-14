/**
 * Phase 5 · P5.2 户型。
 *
 * 纯内容数据：用房间规格与连接规格描述几种可选的建筑布局，
 * 不碰渲染、输入与随机数。房间场由 fields 层的 createRoom 初始化。
 */

import { SOFA_CELLS, createRoom, type FireClass } from '../sim/spatial/fields';
import type { BuildingGraph, LinkKind, RoomLink, RoomNode } from '../sim/spatial/rooms';
import { materialsByClass, type Material } from './materials';
import type { TargetFireProfile } from '../sim/spatial/scene';
import { resident, zone, type ZoneFireSpec, type ZoneSpec } from './zones';

export type { TargetFireProfile };

export interface LayoutDefinition {
  id: string;
  label: string;
  /** 入口房间 id */
  entrance: string;
  /** 目标房间 id */
  target: string;
  /** 该户型目标房间的火灾类别，决定用哪种灭火剂 */
  targetFireClass: FireClass;
  /** 救援区域列表；第一个区域即 target，后续为串烟区 */
  zones: ZoneSpec[];
  build(): BuildingGraph;
}

/** 取该火类中产烟最高材料的理化属性；与 layoutFireProfile 同规则。 */
function fireProfileFor(cls: FireClass): { combustibility: number; smokeYield: number } {
  const candidates = materialsByClass(cls);
  // 平手时按 MATERIALS 顺序取先出现者，保证确定性。
  let material: Material | undefined;
  for (const item of candidates) {
    if (!material || item.smokeYield > material.smokeYield) material = item;
  }
  if (!material) return { combustibility: 0.8, smokeYield: 1.4 };
  return { combustibility: material.combustibility, smokeYield: material.smokeYield };
}

/** 首火区统一用沙发格起火，强度和最热源格按户型微调。 */
function sofaFire(cls: FireClass, intensity: number, sourceIntensity: number): ZoneFireSpec {
  return {
    cells: SOFA_CELLS,
    intensity,
    source: [5, 4],
    sourceIntensity,
    ...fireProfileFor(cls),
  };
}

/** 每区固定 2 人：可见者靠近门口，躲藏者靠在里侧。 */
function zoneResidents(roomId: string, primary: boolean): ZoneSpec['residents'] {
  return [
    resident({
      id: `${roomId}-a`,
      x: 2,
      y: 2,
      health: primary ? 1.0 : 0.9,
      panic: primary ? 0.6 : 0.2,
      hidden: false,
    }),
    resident({
      id: `${roomId}-b`,
      x: 3,
      y: 6,
      health: primary ? 0.6 : 0.65,
      panic: primary ? 0.3 : 0.15,
      hidden: true,
    }),
  ];
}

interface RoomSpec {
  id: string;
  floor: number;
  x: number;
  z: number;
}

interface LinkSpec {
  a: string;
  b: string;
  kind: LinkKind;
  time: number;
  risk: number;
  sealed?: boolean;
  aOffset?: number;
  bOffset?: number;
}

interface GraphSpec {
  rooms: RoomSpec[];
  links: LinkSpec[];
}

/** 由规格搭出建筑图；连接 id 每次从 L1 起编号，保证重复构建稳定。 */
function buildGraph(spec: GraphSpec): BuildingGraph {
  const rooms: Record<string, RoomNode> = {};
  for (const room of spec.rooms) {
    rooms[room.id] = {
      id: room.id,
      floor: room.floor,
      bounds: { x: room.x, z: room.z, w: 6, d: 6 },
      room: createRoom(),
    };
  }

  const links: RoomLink[] = spec.links.map((link, i) => ({
    id: `L${i + 1}`,
    a: link.a,
    b: link.b,
    kind: link.kind,
    time: link.time,
    risk: link.risk,
    blocked: false,
    sealed: link.sealed ?? link.kind === 'breach',
    aOffset: link.aOffset,
    bOffset: link.bOffset,
    // TODO(P5.5): 接入移动与渲染时，再按房间边界推导真实锚点。
    aAnchor: { x: 0, z: 0 },
    bAnchor: { x: 0, z: 0 },
  }));

  return { rooms, links };
}

const classic: LayoutDefinition = {
  id: 'classic',
  label: '经典两层',
  entrance: 'entrance',
  target: 'room-202-F1',
  targetFireClass: 'A',
  zones: [
    zone({
      roomId: 'room-202-F1',
      label: '202 客厅',
      fireClass: 'A',
      fire: sofaFire('A', 0.2, 0.45),
      residents: zoneResidents('room-202-F1', true),
    }),
    zone({
      roomId: 'room-201-F1',
      label: '201 卧室',
      fireClass: 'A',
      residents: zoneResidents('room-201-F1', false),
    }),
    zone({
      roomId: 'room-203-F1',
      label: '203 厨房',
      fireClass: 'F',
      residents: zoneResidents('room-203-F1', false),
    }),
    zone({
      roomId: 'room-204-F1',
      label: '204 书房',
      fireClass: 'A',
      residents: zoneResidents('room-204-F1', false),
    }),
    zone({
      roomId: 'room-205-F1',
      label: '205 儿童房',
      fireClass: 'A',
      residents: zoneResidents('room-205-F1', false),
    }),
  ],
  build: () =>
    buildGraph({
      rooms: [
        { id: 'entrance', floor: 0, x: -2, z: 2 },
        { id: 'lobby-F0', floor: 0, x: 4, z: 2 },
        { id: 'stair-F0', floor: 0, x: 4, z: 8 },
        { id: 'stair-F1', floor: 1, x: 4, z: 8 },
        // 同层公共走廊：楼梯口与各住户都开向这里。
        { id: 'corridor-F1', floor: 1, x: 4, z: 2 },
        { id: 'room-202-F1', floor: 1, x: 10, z: 2 },
        { id: 'room-201-F1', floor: 1, x: -2, z: 2 },
        { id: 'room-203-F1', floor: 1, x: 4, z: -4 },
        { id: 'room-204-F1', floor: 1, x: 10, z: 8 },
        { id: 'room-205-F1', floor: 1, x: 10, z: -4 },
        { id: 'escape-F1', floor: 1, x: 16, z: 2 },
        { id: 'roof', floor: 2, x: 16, z: 8 },
      ],
      links: [
        { a: 'entrance', b: 'lobby-F0', kind: 'door', time: 2, risk: 0.02 },
        { a: 'lobby-F0', b: 'stair-F0', kind: 'door', time: 3, risk: 0.03 },
        { a: 'stair-F0', b: 'stair-F1', kind: 'stair', time: 8, risk: 0.08 },
        { a: 'stair-F1', b: 'corridor-F1', kind: 'door', time: 2, risk: 0.06 },
        { a: 'corridor-F1', b: 'room-201-F1', kind: 'door', time: 3, risk: 0.12 },
        { a: 'corridor-F1', b: 'room-202-F1', kind: 'door', time: 3, risk: 0.15 },
        // 与普通门分开的第二个墙口：南侧破拆点，两端偏移均为 -1.8。
        {
          a: 'corridor-F1',
          b: 'room-202-F1',
          kind: 'breach',
          time: 5,
          risk: 0.28,
          aOffset: -1.8,
          bOffset: -1.8,
        },
        { a: 'corridor-F1', b: 'room-203-F1', kind: 'door', time: 3, risk: 0.15 },
        { a: 'room-202-F1', b: 'room-204-F1', kind: 'door', time: 3, risk: 0.2 },
        { a: 'room-202-F1', b: 'room-205-F1', kind: 'door', time: 3, risk: 0.2 },
        { a: 'room-202-F1', b: 'escape-F1', kind: 'window', time: 2, risk: 0.3 },
        { a: 'escape-F1', b: 'roof', kind: 'ladder', time: 6, risk: 0.35 },
      ],
    }),
};

const narrow: LayoutDefinition = {
  id: 'narrow',
  label: '窄楼梯',
  entrance: 'entrance',
  target: 'room-202-F1',
  targetFireClass: 'F',
  zones: [
    zone({
      roomId: 'room-202-F1',
      label: '202 厨房',
      fireClass: 'F',
      fire: sofaFire('F', 0.18, 0.4),
      residents: zoneResidents('room-202-F1', true),
    }),
    zone({
      roomId: 'room-201-F1',
      label: '201 卧室',
      fireClass: 'A',
      residents: zoneResidents('room-201-F1', false),
    }),
    zone({
      roomId: 'room-203-F1',
      label: '203 储物间',
      fireClass: 'A',
      residents: zoneResidents('room-203-F1', false),
    }),
    zone({
      roomId: 'room-204-F1',
      label: '204 卧室',
      fireClass: 'A',
      residents: zoneResidents('room-204-F1', false),
    }),
    zone({
      roomId: 'room-205-F1',
      label: '205 儿童房',
      fireClass: 'A',
      residents: zoneResidents('room-205-F1', false),
    }),
  ],
  build: () =>
    buildGraph({
      rooms: [
        { id: 'entrance', floor: 0, x: -2, z: 2 },
        { id: 'hall-F0', floor: 0, x: 4, z: 2 },
        { id: 'stair-narrow-F0', floor: 0, x: 4, z: 8 },
        { id: 'stair-narrow-F1', floor: 1, x: 4, z: 8 },
        { id: 'corridor-F1', floor: 1, x: 4, z: 2 },
        { id: 'room-202-F1', floor: 1, x: 10, z: 2 },
        { id: 'room-201-F1', floor: 1, x: -2, z: 2 },
        { id: 'room-203-F1', floor: 1, x: 4, z: -4 },
        { id: 'room-204-F1', floor: 1, x: 10, z: 8 },
        { id: 'room-205-F1', floor: 1, x: 10, z: -4 },
        { id: 'escape-narrow-F1', floor: 1, x: 16, z: 2 },
      ],
      links: [
        { a: 'entrance', b: 'hall-F0', kind: 'door', time: 2, risk: 0.02 },
        { a: 'hall-F0', b: 'stair-narrow-F0', kind: 'door', time: 2, risk: 0.03 },
        { a: 'stair-narrow-F0', b: 'stair-narrow-F1', kind: 'stair', time: 7, risk: 0.1 },
        { a: 'stair-narrow-F1', b: 'corridor-F1', kind: 'door', time: 2, risk: 0.07 },
        { a: 'corridor-F1', b: 'room-201-F1', kind: 'door', time: 3, risk: 0.12 },
        { a: 'corridor-F1', b: 'room-202-F1', kind: 'door', time: 3, risk: 0.15 },
        { a: 'corridor-F1', b: 'room-203-F1', kind: 'door', time: 3, risk: 0.18 },
        { a: 'room-202-F1', b: 'room-204-F1', kind: 'door', time: 3, risk: 0.2 },
        { a: 'room-202-F1', b: 'room-205-F1', kind: 'door', time: 3, risk: 0.2 },
        { a: 'room-202-F1', b: 'escape-narrow-F1', kind: 'window', time: 2, risk: 0.3 },
      ],
    }),
};

const courtyard: LayoutDefinition = {
  id: 'courtyard',
  label: '内院双梯',
  entrance: 'entrance',
  target: 'room-202-F1',
  targetFireClass: 'B',
  zones: [
    zone({
      roomId: 'room-202-F1',
      label: '202 车库',
      fireClass: 'B',
      fire: sofaFire('B', 0.22, 0.45),
      residents: zoneResidents('room-202-F1', true),
    }),
    zone({
      roomId: 'room-201-F1',
      label: '201 住户',
      fireClass: 'A',
      residents: zoneResidents('room-201-F1', false),
    }),
    zone({
      roomId: 'room-203-F1',
      label: '203 阁楼',
      fireClass: 'A',
      residents: zoneResidents('room-203-F1', false),
    }),
    zone({
      roomId: 'room-204-F1',
      label: '204 储藏间',
      fireClass: 'A',
      residents: zoneResidents('room-204-F1', false),
    }),
    zone({
      roomId: 'room-205-F1',
      label: '205 儿童房',
      fireClass: 'A',
      residents: zoneResidents('room-205-F1', false),
    }),
  ],
  build: () =>
    buildGraph({
      rooms: [
        { id: 'entrance', floor: 0, x: 10, z: 2 },
        { id: 'courtyard', floor: 0, x: 4, z: 2 },
        { id: 'stairA-F0', floor: 0, x: 4, z: 8 },
        { id: 'stairB-F0', floor: 0, x: -2, z: 2 },
        { id: 'stairA-F1', floor: 1, x: 4, z: 8 },
        { id: 'stairB-F1', floor: 1, x: -2, z: 2 },
        { id: 'corridor-F1', floor: 1, x: 4, z: 2 },
        { id: 'room-202-F1', floor: 1, x: 10, z: 2 },
        { id: 'room-201-F1', floor: 1, x: 4, z: -4 },
        { id: 'room-203-F1', floor: 1, x: -2, z: -4 },
        { id: 'room-204-F1', floor: 1, x: 10, z: 8 },
        { id: 'room-205-F1', floor: 1, x: 16, z: 2 },
        { id: 'balcony-F1', floor: 1, x: 10, z: -4 },
        { id: 'courtyard-roof', floor: 2, x: 10, z: -4 },
      ],
      links: [
        { a: 'entrance', b: 'courtyard', kind: 'door', time: 2, risk: 0.02 },
        { a: 'courtyard', b: 'stairA-F0', kind: 'door', time: 3, risk: 0.03 },
        { a: 'courtyard', b: 'stairB-F0', kind: 'door', time: 3, risk: 0.04 },
        { a: 'stairA-F0', b: 'stairA-F1', kind: 'stair', time: 8, risk: 0.08 },
        { a: 'stairB-F0', b: 'stairB-F1', kind: 'stair', time: 8, risk: 0.1 },
        { a: 'stairA-F1', b: 'corridor-F1', kind: 'door', time: 2, risk: 0.08 },
        { a: 'stairB-F1', b: 'corridor-F1', kind: 'door', time: 2, risk: 0.08 },
        { a: 'corridor-F1', b: 'room-202-F1', kind: 'door', time: 3, risk: 0.16 },
        { a: 'corridor-F1', b: 'room-201-F1', kind: 'door', time: 3, risk: 0.16 },
        { a: 'stairB-F1', b: 'room-203-F1', kind: 'door', time: 2, risk: 0.2 },
        { a: 'room-202-F1', b: 'room-204-F1', kind: 'door', time: 3, risk: 0.2 },
        { a: 'room-202-F1', b: 'room-205-F1', kind: 'door', time: 3, risk: 0.22 },
        { a: 'room-202-F1', b: 'balcony-F1', kind: 'window', time: 2, risk: 0.3 },
        { a: 'balcony-F1', b: 'courtyard-roof', kind: 'ladder', time: 6, risk: 0.35 },
      ],
    }),
};

const duplex: LayoutDefinition = {
  id: 'duplex',
  label: '跃层',
  entrance: 'entrance',
  target: 'room-202-F2',
  targetFireClass: 'E',
  zones: [
    zone({
      roomId: 'room-202-F2',
      label: '202-F2 配电',
      fireClass: 'E',
      fire: sofaFire('E', 0.2, 0.45),
      residents: zoneResidents('room-202-F2', true),
    }),
    zone({
      roomId: 'room-202-F1',
      label: '202-F1 客厅',
      fireClass: 'A',
      residents: zoneResidents('room-202-F1', false),
    }),
    zone({
      roomId: 'garden-F1',
      label: 'garden-F1 花园房',
      fireClass: 'A',
      residents: zoneResidents('garden-F1', false),
    }),
    zone({
      roomId: 'room-203-F2',
      label: '203-F2 书房',
      fireClass: 'A',
      residents: zoneResidents('room-203-F2', false),
    }),
    zone({
      roomId: 'room-205-F2',
      label: '205-F2 儿童房',
      fireClass: 'A',
      residents: zoneResidents('room-205-F2', false),
    }),
  ],
  build: () =>
    buildGraph({
      rooms: [
        { id: 'entrance', floor: 0, x: -2, z: 2 },
        { id: 'stair-F0', floor: 0, x: -2, z: 8 },
        { id: 'stair-F1', floor: 1, x: -2, z: 8 },
        { id: 'corridor-F1', floor: 1, x: 4, z: 8 },
        { id: 'room-202-F1', floor: 1, x: 10, z: 8 },
        { id: 'garden-F1', floor: 1, x: 4, z: 2 },
        { id: 'corridor-F2', floor: 2, x: 4, z: 8 },
        { id: 'room-202-F2', floor: 2, x: 10, z: 8 },
        { id: 'room-203-F2', floor: 2, x: -2, z: 8 },
        { id: 'room-205-F2', floor: 2, x: 4, z: 2 },
        { id: 'balcony-F2', floor: 2, x: 10, z: 2 },
      ],
      links: [
        { a: 'entrance', b: 'stair-F0', kind: 'door', time: 2, risk: 0.02 },
        { a: 'stair-F0', b: 'stair-F1', kind: 'stair', time: 8, risk: 0.08 },
        { a: 'stair-F1', b: 'corridor-F1', kind: 'door', time: 2, risk: 0.06 },
        { a: 'corridor-F1', b: 'room-202-F1', kind: 'door', time: 3, risk: 0.18 },
        { a: 'corridor-F1', b: 'garden-F1', kind: 'door', time: 3, risk: 0.12 },
        { a: 'room-202-F1', b: 'room-202-F2', kind: 'stair', time: 6, risk: 0.15 },
        { a: 'room-202-F2', b: 'corridor-F2', kind: 'door', time: 2, risk: 0.14 },
        { a: 'corridor-F2', b: 'room-203-F2', kind: 'door', time: 3, risk: 0.18 },
        { a: 'corridor-F2', b: 'room-205-F2', kind: 'door', time: 3, risk: 0.2 },
        { a: 'room-202-F2', b: 'balcony-F2', kind: 'window', time: 2, risk: 0.25 },
        { a: 'garden-F1', b: 'balcony-F2', kind: 'ladder', time: 6, risk: 0.3 },
      ],
    }),
};

export const LAYOUTS: LayoutDefinition[] = [classic, narrow, courtyard, duplex];

/**
 * 用目标火类对应的材料推导火场剖面（取产烟最高者）。
 * 某类目暂无材料时回退 A 类默认值，保证场景仍能初始化。
 */
export function layoutFireProfile(layout: LayoutDefinition): TargetFireProfile {
  const { combustibility, smokeYield } = fireProfileFor(layout.targetFireClass);
  return { fireClass: layout.targetFireClass, combustibility, smokeYield };
}

export function layoutById(id: string): LayoutDefinition | undefined {
  return LAYOUTS.find((layout) => layout.id === id);
}

/** 未知 id 回退第一个户型。 */
export function createLayout(id: string): BuildingGraph {
  const layout = layoutById(id) ?? LAYOUTS[0];
  return layout.build();
}

/** 返回错误列表；空数组表示合法。 */
export function validateLayout(graph: BuildingGraph, entrance: string): string[] {
  const errors: string[] = [];

  for (const room of Object.values(graph.rooms)) {
    if (!Number.isInteger(room.floor) || room.floor < 0 || room.floor > 3) {
      errors.push(`房间 ${room.id} 的楼层 ${room.floor} 超出 0..3`);
    }
  }

  if (!graph.rooms[entrance]) {
    errors.push(`入口房间 ${entrance} 不存在`);
  }

  const seen = new Set<string>();
  for (const link of graph.links) {
    if (seen.has(link.id)) {
      errors.push(`连接 id 重复：${link.id}`);
    }
    seen.add(link.id);

    for (const end of [link.a, link.b]) {
      if (!graph.rooms[end]) {
        errors.push(`连接 ${link.id} 的端点 ${end} 不存在`);
      }
    }

    if (!(link.time > 0)) {
      errors.push(`连接 ${link.id} 的耗时必须大于 0`);
    }

    if (!(link.risk >= 0 && link.risk <= 1)) {
      errors.push(`连接 ${link.id} 的风险 ${link.risk} 超出 0..1`);
    }
  }

  // 从入口做广度优先，确认所有房间都能走到。
  if (graph.rooms[entrance]) {
    const visited = new Set<string>([entrance]);
    const queue: string[] = [entrance];
    while (queue.length > 0) {
      const current = queue.shift() as string;
      for (const link of graph.links) {
        if (link.blocked) continue;
        const next = link.a === current ? link.b : link.b === current ? link.a : null;
        if (next && graph.rooms[next] && !visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }

    const missing = Object.keys(graph.rooms).filter((id) => !visited.has(id));
    if (missing.length > 0) {
      errors.push(`从入口 ${entrance} 无法到达：${missing.join('、')}`);
    }
  }

  return errors;
}
