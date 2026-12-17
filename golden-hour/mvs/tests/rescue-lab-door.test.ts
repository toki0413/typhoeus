import { describe, expect, it } from 'vitest';
import { createRoom } from '../src/sim/spatial/fields';
import {
  LAB_DOOR_SAFE_WET,
  labDoorBackdraft,
  labDoorFlash,
  labDoorReview,
  labDoorState,
  labDoorText,
  syncLabDoorHeat,
} from '../src/app/rescueLabDoor';

function labRoom(smoke = 0.34, heat = 0.16, wet = 0): ReturnType<typeof createRoom> {
  const room = createRoom();
  for (const cell of room.cells) {
    cell.fire = 0;
    cell.smoke = smoke;
    cell.heat = heat;
    cell.oxygen = 0.95;
  }
  room.openings.door.wet = wet;
  return room;
}

describe('202 门控与回燃', () => {
  it('闭门闷烧让门板升温，达到高风险后开门会回燃', () => {
    const room = labRoom();
    const state = syncLabDoorHeat(room);
    expect(state.temp).toBeGreaterThan(0.4);
    expect(state.level).toBe('hot');
    expect(state.risk).toBeGreaterThanOrEqual(0.4);
    expect(labDoorBackdraft(state)).toBe(true);
    expect(labDoorText(state)).toContain('冷却');
  });

  it('打湿门板会降温并把风险降到安全区', () => {
    const room = labRoom(0.34, 0.16, LAB_DOOR_SAFE_WET);
    const state = syncLabDoorHeat(room);
    expect(state.wet).toBeGreaterThanOrEqual(LAB_DOOR_SAFE_WET);
    expect(state.temp).toBeLessThan(0.34);
    expect(state.level).not.toBe('hot');
    expect(labDoorBackdraft(state)).toBe(false);
    expect(labDoorText(state)).toContain('打湿');
  });

  it('门打开后不再判定回燃，也不能再冷却', () => {
    const room = labRoom();
    room.openings.door.open = true;
    const state = labDoorState(room);
    expect(state.level).toBe('safe');
    expect(labDoorBackdraft(state)).toBe(false);
    expect(labDoorText(state)).toBe('');
  });

  it('回燃冲击随开门风险升高而加重', () => {
    const mild = labDoorFlash({ open: false, risk: 0.42, temp: 0.36, wet: 0, fuelRich: true, level: 'hot' });
    const severe = labDoorFlash({ open: false, risk: 0.85, temp: 0.7, wet: 0, fuelRich: true, level: 'hot' });
    expect(severe.heat).toBeGreaterThan(mild.heat);
    expect(severe.residentDamage).toBeGreaterThan(mild.residentDamage);
    expect(severe.air).toBeGreaterThan(mild.air);
  });

  it('复盘区分回燃、先冷却和常温开门三种结果', () => {
    expect(
      labDoorReview({ backdraft: true, tempAtOpen: 0.6, wetAtOpen: 0, cooledSeconds: 0 }).tone
    ).toBe('danger');
    expect(
      labDoorReview({ backdraft: false, tempAtOpen: 0.2, wetAtOpen: 0.7, cooledSeconds: 0.8 }).tone
    ).toBe('good');
    const cool = labDoorReview({ backdraft: false, tempAtOpen: 0.2, wetAtOpen: 0.7, cooledSeconds: 0.8 });
    expect(cool.title).toContain('先冷却');
    const warm = labDoorReview({ backdraft: false, tempAtOpen: 0.15, wetAtOpen: 0, cooledSeconds: 0 });
    expect(warm.tone).toBe('info');
  });
});
