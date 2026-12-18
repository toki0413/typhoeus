// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { Opening, RoomState } from '../src/sim/spatial/fields';
import {
  applyLabVariant,
  labVariantById,
  labVariantFor,
  labVariantProgress,
  labVariantReview,
  recordLabVariantDone,
} from '../src/app/rescueLabVariant';

function scene() {
  const corridor = {
    cells: [{ smoke: 0.02 }, { smoke: 0.05 }, { smoke: 0 }],
  } as unknown as RoomState;
  const door = {
    id: 'door',
    x: 0,
    y: 0,
    open: false,
    broken: false,
    temp: 0,
    wet: 0,
    backdraftTrigger: true,
  } as Opening;
  const residents = [
    { id: 'lab-202-a', x: 0.15, z: 1.15 },
    { id: 'lab-202-b', x: -1.45, z: -1.25 },
  ];
  return { corridor, door, residents };
}

beforeEach(() => {
  window.localStorage.clear();
});

describe('202 变式局', () => {
  it('按种子轮换四种变式，默认种子对应标准开局', () => {
    expect(labVariantFor(1).id).toBe('standard');
    expect(labVariantFor(2).id).toBe('smoky');
    expect(labVariantFor(3).id).toBe('deep');
    expect(labVariantFor(4).id).toBe('wetted');
    expect(labVariantFor(5).id).toBe('standard');
    expect(labVariantById('smoky')?.label).toContain('走廊已有烟');
    expect(labVariantById('unknown')).toBeNull();
  });

  it('走廊有烟变式提高初始烟量，湿门变式提高门板湿度', () => {
    const smoky = scene();
    applyLabVariant(labVariantFor(2), smoky);
    expect(smoky.corridor.cells.every((cell) => cell.smoke >= 0.32)).toBe(true);

    const wetted = scene();
    applyLabVariant(labVariantFor(4), wetted);
    expect(wetted.door.wet).toBeCloseTo(0.85);
    expect(wetted.corridor.cells[0]!.smoke).toBeCloseTo(0.02);
  });

  it('深藏变式把两人都往房间更深处挪，但不改隐藏规则', () => {
    const deep = scene();
    applyLabVariant(labVariantFor(3), deep);
    expect(deep.residents[0]).toEqual({ id: 'lab-202-a', x: 0.45, z: 0.95 });
    expect(deep.residents[1]).toEqual({ id: 'lab-202-b', x: -1.62, z: -1.12 });
    const cabinet = { x: -1.75, z: -1.55 };
    const distance = Math.hypot(deep.residents[1]!.x - cabinet.x, deep.residents[1]!.z - cabinet.z);
    expect(distance).toBeLessThan(1.9);
  });

  it('记录已结束的变式，进度只统计去重后的局面', () => {
    expect(labVariantProgress()).toEqual({ done: 0, total: 4 });
    recordLabVariantDone('smoky');
    recordLabVariantDone('smoky');
    recordLabVariantDone('nope');
    recordLabVariantDone('deep');
    expect(labVariantProgress()).toEqual({ done: 2, total: 4 });
  });

  it('变式复盘说明这次换了什么，并强调规则不变', () => {
    const review = labVariantReview(labVariantFor(2));
    expect(review.title).toContain('变式');
    expect(review.title).toContain('走廊已有烟');
    expect(review.body).toContain('规则');
    expect(review.tone).toBe('info');
  });
});
