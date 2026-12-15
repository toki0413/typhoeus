/**
 * 楼层内点击寻路：把“从当前房间走到目标点”拆成洞口中点和房间中心的折线。
 *
 * 纯函数，无 DOM / three / 随机数。可走普通门和已开启的破拆口，不处理窗和楼梯；
 * 门是否已开不参与寻路——点击移动会在接近时自动开门。
 */

import type { DoorPort, FloorPlan, Point2, RoomPlan } from './floorLayout';
import { roomAt } from './floorLayout';

export interface PathStep extends Point2 {
  roomId: string;
  /** 这一步是门洞时记录 link id，接近时自动开门。 */
  linkId?: string;
}

/** 门洞在世界坐标里的中点。 */
export function portPoint(room: RoomPlan, port: DoorPort): Point2 {
  const halfW = room.bounds.w / 2;
  const halfD = room.bounds.d / 2;
  if (port.side === 'east') return { x: room.center.x + halfW, z: room.center.z + port.offset };
  if (port.side === 'west') return { x: room.center.x - halfW, z: room.center.z + port.offset };
  if (port.side === 'north') return { x: room.center.x + port.offset, z: room.center.z + halfD };
  return { x: room.center.x + port.offset, z: room.center.z - halfD };
}

/** 换房后把路径游标推进到当前房间的第一个节点，禁止回头瞄准旧房门。 */
export function nextPathIndexForRoom(
  path: PathStep[],
  currentIndex: number,
  roomId: string
): number {
  let index = Math.max(0, currentIndex);
  while (index < path.length && path[index].roomId !== roomId) index += 1;
  return index;
}

interface Hop {
  from: RoomPlan;
  port: DoorPort;
}

function isWalkablePort(port: DoorPort): boolean {
  return port.kind === 'door' || port.kind === 'breach';
}

/**
 * 沿同层门洞做 BFS，返回从 fromRoomId 到 to 所在房间的换房顺序。
 * preferredLinkId 只约束进入目标房间的最后一跳：同一对房间既有门又有破拆时，
 * 路线计划选中哪条连接，点击移动就走哪个真实洞口。
 */
function roomRoute(
  plan: FloorPlan,
  fromRoomId: string,
  to: RoomPlan,
  preferredLinkId?: string
): Hop[] | null {
  if (fromRoomId === to.id) return [];
  const queue: string[] = [fromRoomId];
  const seen = new Set<string>([fromRoomId]);
  const prev = new Map<string, Hop>();

  while (queue.length > 0) {
    const id = queue.shift()!;
    const room = plan.byId[id];
    if (!room) continue;
    for (const port of room.ports) {
      if (!isWalkablePort(port)) continue;
      const next = plan.byId[port.to];
      if (!next) continue;
      if (next.id === to.id && preferredLinkId && port.linkId !== preferredLinkId) continue;
      if (seen.has(next.id)) continue;
      seen.add(next.id);
      prev.set(next.id, { from: room, port });
      if (next.id === to.id) {
        const hops: Hop[] = [];
        let cursor = next.id;
        while (cursor !== fromRoomId) {
          const hop = prev.get(cursor);
          if (!hop) return null;
          hops.push(hop);
          cursor = hop.from.id;
        }
        return hops.reverse();
      }
      queue.push(next.id);
    }
  }
  return null;
}

/**
 * 从 from 走到 to 的折线；不可达或目标不在本层返回 null。
 * 每穿过一道洞口，先到门口中点，再进下一个房间中心，最后到目标点。
 */
export function findFloorPath(
  plan: FloorPlan,
  fromRoomId: string,
  from: Point2,
  to: Point2,
  preferredLinkId?: string
): PathStep[] | null {
  const target = roomAt(plan, to.x, to.z);
  if (!target) return null;
  const fromRoom = plan.byId[fromRoomId];
  if (!fromRoom) return null;

  const hops = roomRoute(plan, fromRoom.id, target, preferredLinkId);
  if (!hops) return null;

  const steps: PathStep[] = [];
  let room = fromRoom;
  for (let i = 0; i < hops.length; i++) {
    const hop = hops[i];
    const mid = portPoint(hop.from, hop.port);
    // 先走到门口正前方，再垂直穿门；否则斜线会沿墙滑到门框外卡住。
    const normal =
      hop.port.side === 'east'
        ? { x: 1, z: 0 }
        : hop.port.side === 'west'
          ? { x: -1, z: 0 }
          : hop.port.side === 'north'
            ? { x: 0, z: 1 }
            : { x: 0, z: -1 };
    steps.push({
      x: mid.x - normal.x * 0.95,
      z: mid.z - normal.z * 0.95,
      roomId: hop.from.id,
    });
    steps.push({ ...mid, roomId: hop.from.id, linkId: hop.port.linkId });
    room = plan.byId[hop.port.to] ?? room;
    // 穿门后先沿门洞方向再走 0.9m，确保整个人进了邻房，避免斜线蹭门框。
    steps.push({
      x: mid.x + normal.x * 0.9,
      z: mid.z + normal.z * 0.9,
      roomId: room.id,
    });
    // 换房后先回到房间中心，再走向下一道门，避免斜线切墙或蹭到家具。
    if (i < hops.length - 1) {
      steps.push({ x: room.center.x, z: room.center.z, roomId: room.id });
    }
  }
  steps.push({ x: to.x, z: to.z, roomId: target.id });
  return steps;
}
