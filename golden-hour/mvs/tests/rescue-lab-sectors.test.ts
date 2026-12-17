import { describe, expect, it } from 'vitest';
import {
  LAB_SECTORS,
  labCoverageReview,
  labCoverageText,
  labSectorCoverage,
  labSectorFacing,
  nearestLabSector,
  type LabSector,
} from '../src/app/rescueLabSectors';

const forwardSector: LabSector = { id: 'test', label: '测试扇区', x: 0, z: -1, radius: 1.9, blind: '测试盲区' };

describe('202 搜索扇区', () => {
  it('覆盖统计按扇区去重，未知 id 不会虚增数量', () => {
    const coverage = labSectorCoverage(['cabinet', 'cabinet', 'bogus']);
    expect(coverage.covered.map((sector) => sector.id)).toEqual(['cabinet']);
    expect(coverage.missed).toHaveLength(2);
    expect(coverage.total).toBe(3);
    expect(coverage.ratio).toBeCloseTo(1 / 3);
  });

  it('覆盖文案与复盘都会点名未查区域', () => {
    expect(labCoverageText(labSectorCoverage([]))).toContain('0/3');
    expect(labCoverageText(labSectorCoverage(['cabinet']))).toContain('未查：沙发后、桌下');
    const review = labCoverageReview(labSectorCoverage(['cabinet']));
    expect(review.title).toContain('漏查沙发后、桌下');
    expect(review.tone).toBe('warn');
    expect(labCoverageReview(labSectorCoverage([])).title).toContain('没有排查');
    expect(labCoverageReview(labSectorCoverage(['cabinet', 'sofa', 'table'])).tone).toBe('good');
  });

  it('只返回臂展内最近的未覆盖扇区', () => {
    const near = nearestLabSector({ x: 0.5, z: 0.2 }, []);
    expect(near?.sector.id).toBe('table');
    expect(nearestLabSector({ x: 0.5, z: 0.2 }, ['table'])?.sector.id).toBe('sofa');
    expect(nearestLabSector({ x: -1.6, z: -1.4 }, [])?.sector.id).toBe('cabinet');
    expect(nearestLabSector({ x: 0, z: 0 }, ['cabinet', 'sofa', 'table'])).toBeNull();
  });

  it('朝向判定宽松：正对和侧身都算，背对不算，站中心直接算', () => {
    const actor = { x: 0, z: 0 };
    expect(labSectorFacing(actor, 0, forwardSector)).toBe(true);
    expect(labSectorFacing(actor, Math.PI / 2, forwardSector)).toBe(true);
    expect(labSectorFacing(actor, Math.PI, forwardSector)).toBe(false);
    expect(labSectorFacing({ x: 0, z: -1 }, Math.PI, forwardSector)).toBe(true);
  });

  it('三个扇区彼此留出距离，不会一次站位覆盖两个区域', () => {
    for (let i = 0; i < LAB_SECTORS.length; i += 1) {
      for (let j = i + 1; j < LAB_SECTORS.length; j += 1) {
        const a = LAB_SECTORS[i]!;
        const b = LAB_SECTORS[j]!;
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1.6);
      }
    }
  });
});
