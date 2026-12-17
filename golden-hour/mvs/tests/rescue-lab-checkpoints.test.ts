import { describe, expect, it } from 'vitest';
import { LAYOUTS } from '../src/content/layouts';
import { createScenarioForBuilding } from '../src/sim/spatial/scene';
import { createActor } from '../src/sim/spatial/actor';
import { createCrowd } from '../src/sim/agents/crowd';
import { createResident } from '../src/sim/agents/resident';
import { createDirector } from '../src/sim/events/director';
import { createToolLoadout } from '../src/sim/interaction/tools';
import {
  checkpointsAfterRescueLabRestore,
  createRescueLabCheckpoint,
  emptyRescueLabCheckpoints,
} from '../src/app/rescueLabPanel';

describe('救援实验检查点快照', () => {
  it('深拷贝场景、居民、证据、位置、搜索和器材，后续修改不污染节点', () => {
    const layout = LAYOUTS.find((item) => item.id === 'classic')!;
    const def = createScenarioForBuilding(layout.build(), layout.entrance, layout.target);
    const actor = createActor(1.2, -0.4);
    const resident = createResident('room-202-F1', 0.15, 1.15, 'a');
    const crowd = createCrowd(def.targetRoom, [resident], 1);
    const input = {
      def,
      director: createDirector(1),
      windCursor: 1,
      actor,
      crowd,
      openedLinks: ['L6'],
      currentRoom: 'corridor-F1',
      position: { x: actor.x, z: actor.z },
      elapsed: 12.5,
      evidence: {
        doorOpened: false,
        lowStanceSeconds: 2.5,
        searchCount: 1,
        firstConfirmAt: null,
        secondConfirmAt: null,
      },
      loadout: createToolLoadout(),
      usedPropIds: ['prop-1'],
      walkedLinkIds: ['L5'],
      search: { searchedPointIds: ['cabinet'], progress: { id: 'sofa', elapsed: 0.4, duration: 1.6 } },
      radio: { seenAt: { 'door-hot': 3 }, lastAt: 3 },
      crew: {
        phase: 'relay' as const,
        residentId: 'a',
        elapsed: 1,
        handoffs: 0,
        hold: { active: true, closed: false, cooling: 0 },
      },
    };
    const checkpoint = createRescueLabCheckpoint('door', input);

    actor.x = 99;
    crowd.residents[0].health = 0;
    def.building.rooms[def.targetRoom].room.t = 999;
    input.openedLinks.push('L7');
    input.evidence.doorOpened = true;
    input.search.searchedPointIds.push('table');
    input.loadout.extinguisher.charge = 0;
    input.radio.seenAt['door-hot'] = 99;
    input.crew.elapsed = 9;

    expect(checkpoint.version).toBe(1);
    expect(checkpoint.kind).toBe('door');
    expect(checkpoint.actor.x).toBe(1.2);
    expect(checkpoint.position).toEqual({ x: 1.2, z: -0.4 });
    expect(checkpoint.crowd.residents[0].health).toBe(1);
    expect(checkpoint.def.building.rooms[def.targetRoom].room.t).toBe(0);
    expect(checkpoint.openedLinks).toEqual(['L6']);
    expect(checkpoint.walkedLinkIds).toEqual(['L5']);
    expect(checkpoint.elapsed).toBe(12.5);
    expect(checkpoint.evidence).toMatchObject({ doorOpened: false, lowStanceSeconds: 2.5, searchCount: 1 });
    expect(checkpoint.usedPropIds).toEqual(['prop-1']);
    expect(checkpoint.search.searchedPointIds).toEqual(['cabinet']);
    expect(checkpoint.search.progress).toEqual({ id: 'sofa', elapsed: 0.4, duration: 1.6 });
    expect(checkpoint.loadout.extinguisher.charge).toBe(1);
    expect(checkpoint.radio?.seenAt['door-hot']).toBe(3);
    expect(checkpoint.crew).toEqual({
      phase: 'relay',
      residentId: 'a',
      elapsed: 1,
      handoffs: 0,
      hold: { active: true, closed: false, cooling: 0 },
    });
    expect(() => structuredClone(checkpoint)).not.toThrow();
  });

  it('回到开门前或第一次救援前会废弃更晚分支，保留当前节点供反复比较', () => {
    const base = emptyRescueLabCheckpoints();
    const fake = { kind: 'door' } as never;
    const checkpoints = { door: fake, firstRescue: fake, secondRescue: fake };

    expect(checkpointsAfterRescueLabRestore(checkpoints, 'door')).toMatchObject({
      door: fake,
      firstRescue: null,
      secondRescue: null,
    });
    expect(checkpointsAfterRescueLabRestore(checkpoints, 'firstRescue')).toMatchObject({
      door: fake,
      firstRescue: fake,
      secondRescue: null,
    });
    expect(checkpointsAfterRescueLabRestore(checkpoints, 'secondRescue')).toBe(checkpoints);
    // 不原地修改旧记录，结局按钮仍可显示当前时间线的可用节点。
    expect(checkpoints.firstRescue).toBe(fake);
    expect(base).toEqual({ door: null, firstRescue: null, secondRescue: null });
  });
});
