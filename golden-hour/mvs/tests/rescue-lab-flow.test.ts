import { describe, expect, it } from 'vitest';
import { LAYOUTS } from '../src/content/layouts';
import { createScenarioForBuilding } from '../src/sim/spatial/scene';
import { roomSummary } from '../src/sim/spatial/fields';
import {
  LAB_CORRIDOR_SMOKE_CAP,
  labCorridorSmoke,
  labFlowReview,
  labFlowText,
  labMovementFactor,
  labSmokeLevel,
  stepLabSmoke,
} from '../src/app/rescueLabFlow';

function labScenario() {
  const layout = LAYOUTS.find((item) => item.id === 'classic')!;
  return createScenarioForBuilding(layout.build(), layout.entrance, layout.target);
}

function seed(def: ReturnType<typeof labScenario>, room202: number, corridor: number) {
  for (const cell of def.building.rooms['room-202-F1'].room.cells) cell.smoke = room202;
  for (const cell of def.building.rooms['corridor-F1'].room.cells) cell.smoke = corridor;
}

function run(def: ReturnType<typeof labScenario>, seconds: number) {
  const steps = Math.round(seconds / 0.1);
  for (let i = 0; i < steps; i += 1) stepLabSmoke(def.building, 0.1);
  return roomSummary(def.building.rooms['corridor-F1'].room).smoke;
}

describe('202 门控烟流', () => {
  it('关门时只留渗漏，开门后走廊烟量明显上升', () => {
    const closed = labScenario();
    seed(closed, 0.6, 0.2);
    const closedSmoke = run(closed, 10);

    const open = labScenario();
    seed(open, 0.6, 0.2);
    open.building.rooms['room-202-F1'].room.openings.door.open = true;
    open.building.rooms['corridor-F1'].room.openings.door.open = true;
    const openSmoke = run(open, 10);

    expect(closedSmoke - 0.2).toBeLessThan(0.05);
    expect(openSmoke).toBeGreaterThan(closedSmoke + 0.15);
  });

  it('关门后走廊烟量会缓慢下降，但不会超过上限', () => {
    const capped = labScenario();
    seed(capped, 0.95, 0.2);
    capped.building.rooms['room-202-F1'].room.openings.door.open = true;
    capped.building.rooms['corridor-F1'].room.openings.door.open = true;
    const high = run(capped, 20);
    expect(high).toBeLessThanOrEqual(LAB_CORRIDOR_SMOKE_CAP + 0.01);

    capped.building.rooms['room-202-F1'].room.openings.door.open = false;
    capped.building.rooms['corridor-F1'].room.openings.door.open = false;
    seed(capped, high, high);
    const afterClose = run(capped, 30);
    expect(afterClose).toBeLessThan(high - 0.05);
  });

  it('面板文案与等级随烟量变化，开门时提示 Q 关门', () => {
    expect(labSmokeLevel(0.2)).toBe('safe');
    expect(labSmokeLevel(0.34)).toBe('warn');
    expect(labSmokeLevel(0.5)).toBe('danger');
    expect(labFlowText(0.34, true)).toContain('Q 关门控烟');
    expect(labFlowText(0.34, false)).not.toContain('Q 关门控烟');
    expect(labFlowText(0.5, false)).toContain('撤离路线受影响');
    expect(labFlowText(0.5, true)).toContain('移动明显变慢');
    expect(labFlowText(0.34, false)).toContain('移动变慢');
    const probe = labScenario();
    seed(probe, 0.5, 0.3);
    expect(labCorridorSmoke(probe.building).smoke).toBeCloseTo(0.3, 1);
    expect(labCorridorSmoke(probe.building).visibility).toBeLessThanOrEqual(1);
  });

  it('走廊烟量越高移动越慢，但保留完成救援的底线速度', () => {
    expect(labMovementFactor(0.2)).toBe(1);
    expect(labMovementFactor(0.35)).toBeLessThan(1);
    expect(labMovementFactor(0.55)).toBeCloseTo(0.75, 2);
    expect(labMovementFactor(0.9)).toBeCloseTo(0.75, 2);
  });

  it('复盘区分关门控烟、放任烟流和短时开门三种结果', () => {
    expect(labFlowReview({ peak: 0.4, openSeconds: 20, closedCount: 1 }).tone).toBe('good');
    expect(labFlowReview({ peak: 0.5, openSeconds: 30, closedCount: 0 }).tone).toBe('warn');
    expect(labFlowReview({ peak: 0.2, openSeconds: 4, closedCount: 0 }).tone).toBe('info');
    expect(labFlowReview({ peak: 0.4, openSeconds: 20, closedCount: 1 }).title).toContain('关门');
  });
});
