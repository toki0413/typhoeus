/** 202 的搜索扇区：覆盖来自真实站位与朝向，而不是固定点位计数。 */

export interface LabSector {
  id: string;
  label: string;
  x: number;
  z: number;
  radius: number;
  /** 复盘里使用的盲区说法，和现场家具对应。 */
  blind: string;
}

/** 进入臂展后按住 E 才算开始排查。 */
export const LAB_SECTOR_REACH = 1.9;
/**
 * 宽松朝向：镜头背对超过 120° 才判为“没看这一侧”。
 * 保留“要转身看”的含义，又不会因为镜头微偏卡住操作。
 */
export const LAB_SECTOR_MIN_DOT = -0.5;

export const LAB_SECTORS: readonly LabSector[] = [
  { id: 'cabinet', label: '柜侧深处', x: -1.75, z: -1.55, radius: 1.9, blind: '柜侧与床沿' },
  { id: 'sofa', label: '沙发一侧', x: 1.45, z: 1.3, radius: 1.9, blind: '沙发后' },
  { id: 'table', label: '桌下区域', x: 1.35, z: -0.45, radius: 1.8, blind: '桌下' },
];

export interface LabSectorCoverage {
  covered: LabSector[];
  missed: LabSector[];
  total: number;
  ratio: number;
}

export function labSectorById(id: string): LabSector | null {
  return LAB_SECTORS.find((sector) => sector.id === id) ?? null;
}

export function labSectorCoverage(searched: Iterable<string>): LabSectorCoverage {
  const set = new Set(searched);
  const covered = LAB_SECTORS.filter((sector) => set.has(sector.id));
  const missed = LAB_SECTORS.filter((sector) => !set.has(sector.id));
  return {
    covered,
    missed,
    total: LAB_SECTORS.length,
    ratio: covered.length / LAB_SECTORS.length,
  };
}

/** 离玩家最近、仍在臂展内的未覆盖扇区；同距离按固定顺序取第一个。 */
export function nearestLabSector(
  actor: { x: number; z: number },
  searched: Iterable<string>,
  reach = LAB_SECTOR_REACH
): { sector: LabSector; distance: number } | null {
  const set = new Set(searched);
  let best: { sector: LabSector; distance: number } | null = null;
  for (const sector of LAB_SECTORS) {
    if (set.has(sector.id)) continue;
    const distance = Math.hypot(sector.x - actor.x, sector.z - actor.z);
    if (distance > Math.min(reach, sector.radius)) continue;
    if (best && distance >= best.distance - 1e-9) continue;
    best = { sector, distance };
  }
  return best;
}

/**
 * 镜头是否大致看向该扇区。yaw 为镜头水平角，前进方向为 (-sin, -cos)。
 * 站在扇区中心时朝向不再有意义，直接判为有效。
 */
export function labSectorFacing(
  actor: { x: number; z: number },
  yaw: number,
  sector: LabSector,
  minDot = LAB_SECTOR_MIN_DOT
): boolean {
  const dx = sector.x - actor.x;
  const dz = sector.z - actor.z;
  const length = Math.hypot(dx, dz);
  if (length < 0.35) return true;
  const dot = (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / length;
  return dot >= minDot;
}

/** 面板里的一行覆盖摘要；未查区域直接点名，避免只报一个数字。 */
export function labCoverageText(coverage: LabSectorCoverage): string {
  if (coverage.missed.length === 0) {
    return `搜索覆盖 ${coverage.total}/${coverage.total} · 全屋已确认`;
  }
  const missed = coverage.missed.map((sector) => sector.blind).join('、');
  return `搜索覆盖 ${coverage.covered.length}/${coverage.total} · 未查：${missed}`;
}

/** 复盘时把覆盖情况翻译成一句能行动的结论。 */
export function labCoverageReview(coverage: LabSectorCoverage): {
  title: string;
  body: string;
  tone: 'good' | 'warn' | 'danger' | 'info';
} {
  if (coverage.covered.length === 0) {
    return {
      title: `搜索覆盖 0/${coverage.total}：没有排查任何扇区`,
      body: `未覆盖${coverage.missed.map((sector) => sector.blind).join('、')}。第一眼看不到人，不等于屋内无人；未排查区域不能据此判定安全。`,
      tone: 'warn',
    };
  }
  if (coverage.missed.length > 0) {
    return {
      title: `搜索覆盖 ${coverage.covered.length}/${coverage.total}：漏查${coverage.missed
        .map((sector) => sector.blind)
        .join('、')}`,
      body: '你确认了部分区域，但未覆盖的位置仍可能藏人。真实搜救要按扇区推进并标记已查范围，避免重复搜索和遗漏。',
      tone: 'warn',
    };
  }
  return {
    title: `搜索覆盖 ${coverage.total}/${coverage.total}：全屋已确认`,
    body: '三个扇区都已完成排查，可以据此判断屋内是否还有人。全面覆盖会消耗空气和时间，什么时候值得搜完，本身就是取舍。',
    tone: 'good',
  };
}
