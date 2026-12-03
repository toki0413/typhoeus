/** 房间里可走到的补给点：灭火器、湿毛巾、消火栓。 */

export type PropKind = 'extinguisher' | 'towel' | 'hydrant';

export interface RoomProp {
  id: string;
  kind: PropKind;
  label: string;
  x: number;
  z: number;
}

const PLACES: Record<PropKind, { x: number; z: number; label: string }> = {
  extinguisher: { x: -2.2, z: -2.0, label: '更换灭火器' },
  towel: { x: 1.4, z: 1.7, label: '取湿毛巾' },
  hydrant: { x: 2.35, z: -2.2, label: '接消火栓' },
};

/** 按房间用途摆放补给：住宅与目标房间有毛巾，楼梯/门厅/202 有消火栓。 */
export function roomProps(roomId: string): RoomProp[] {
  const kinds: PropKind[] = ['extinguisher'];
  if (roomId.startsWith('room-') || roomId.startsWith('escape')) kinds.push('towel');
  if (
    roomId.startsWith('stair') ||
    roomId.startsWith('lobby') ||
    roomId.startsWith('room-202')
  ) {
    kinds.push('hydrant');
  }
  return kinds.map((kind) => ({
    id: `${roomId}:${kind}`,
    kind,
    label: PLACES[kind].label,
    x: PLACES[kind].x,
    z: PLACES[kind].z,
  }));
}

/** 最近的可交互补给；超出范围返回 null。 */
export function nearestProp(
  props: RoomProp[],
  x: number,
  z: number,
  radius = 0.8
): RoomProp | null {
  let best: RoomProp | null = null;
  let bestDistance = radius;
  for (const prop of props) {
    const distance = Math.hypot(prop.x - x, prop.z - z);
    if (distance <= bestDistance) {
      best = prop;
      bestDistance = distance;
    }
  }
  return best;
}
