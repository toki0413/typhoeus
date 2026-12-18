import { describe, expect, it } from 'vitest';
import {
  LAB_CREW_CLOSE_SECONDS,
  LAB_CREW_OPEN_DELAY,
  LAB_CREW_SEARCH_SECONDS,
  LAB_CREW_SECONDS,
  cancelLabCrew,
  createLabCrewState,
  labCrewBusy,
  labCrewHoldLabel,
  labCrewText,
  labCrewOrderReason,
  orderLabCrewClose,
  orderLabCrewRelay,
  orderLabCrewSearch,
  setLabCrewHold,
  stepLabCrew,
  stepLabCrewHold,
} from '../src/app/rescueLabCrew';

describe('202 班组接应', () => {
  it('烟量正常时按时间完成接手，并累计人数', () => {
    let state = orderLabCrewRelay(createLabCrewState(), 'a', 0.2);
    expect(state.phase).toBe('relay');
    let result = stepLabCrew(state, 1, 0.2);
    state = result.state;
    expect(result.completedId).toBeNull();
    result = stepLabCrew(state, LAB_CREW_SECONDS, 0.2);
    expect(result.completedId).toBe('a');
    expect(result.state.phase).toBe('done');
    expect(result.state.handoffs).toBe(1);
    expect(result.state.residentId).toBeNull();
  });

  it('走廊烟量高时先等待，降到恢复线以下才继续', () => {
    let state = orderLabCrewRelay(createLabCrewState(), 'a', 0.5);
    expect(state.phase).toBe('blocked');
    let result = stepLabCrew(state, 1, 0.5);
    expect(result.blocked).toBe(true);
    expect(result.completedId).toBeNull();
    state = result.state;
    result = stepLabCrew(state, 1, 0.42);
    expect(result.blocked).toBe(true);
    state = result.state;
    result = stepLabCrew(state, LAB_CREW_SECONDS, 0.35);
    expect(result.completedId).toBe('a');
  });

  it('取消接应或重复下单不会叠加任务', () => {
    const ordered = orderLabCrewRelay(createLabCrewState(), 'a', 0.2);
    const again = orderLabCrewRelay(ordered, 'b', 0.2);
    expect(again.residentId).toBe('a');
    const cancelled = cancelLabCrew(ordered);
    expect(cancelled.phase).toBe('idle');
    expect(cancelled.residentId).toBeNull();
    expect(cancelLabCrew(cancelled)).toBe(cancelled);
  });

  it('面板文案说明待命、接应、被烟阻挡和已接手', () => {
    expect(labCrewText(createLabCrewState(), '')).toContain('待命');
    expect(labCrewText(orderLabCrewRelay(createLabCrewState(), 'a', 0.2), '居民 A')).toContain('接应');
    expect(labCrewText(orderLabCrewRelay(createLabCrewState(), 'a', 0.6), '居民 A')).toContain('被烟阻挡');
    expect(labCrewText({ phase: 'done', residentId: null, elapsed: 0, handoffs: 2, hold: { active: false, closed: false, cooling: 0 } }, '')).toContain('2 人');
  });

  it('守门只在烟高且玩家不在门口时关门，玩家返回后冷却再开', () => {
    let state = setLabCrewHold(createLabCrewState(), true);
    expect(state.hold.active).toBe(true);
    let step = stepLabCrewHold(state, 0.1, { doorOpen: true, smoke: 0.28, playerNear: false });
    expect(step.closeDoor).toBe(false);
    step = stepLabCrewHold(state, 0.1, { doorOpen: true, smoke: 0.32, playerNear: false });
    expect(step.closeDoor).toBe(true);
    expect(step.state.hold.closed).toBe(true);
    state = step.state;
    step = stepLabCrewHold(state, 0.1, { doorOpen: false, smoke: 0.2, playerNear: false });
    expect(step.openDoor).toBe(false);
    step = stepLabCrewHold(state, LAB_CREW_OPEN_DELAY, { doorOpen: false, smoke: 0.2, playerNear: true });
    expect(step.openDoor).toBe(true);
    expect(step.state.hold.closed).toBe(false);
  });

  it('烟高时不会把玩家关在门口，接应中也不能切换守门', () => {
    const active = setLabCrewHold(createLabCrewState(), true);
    const near = stepLabCrewHold(active, 0.1, { doorOpen: true, smoke: 0.6, playerNear: true });
    expect(near.closeDoor).toBe(false);
    const relay = orderLabCrewRelay(active, 'a', 0.2);
    expect(setLabCrewHold(relay, false)).toBe(relay);
    const hold = stepLabCrewHold(relay, 0.1, { doorOpen: true, smoke: 0.6, playerNear: false });
    expect(hold.closeDoor).toBe(false);
    expect(labCrewHoldLabel(active)).toContain('取消');
    expect(labCrewHoldLabel(relay)).toContain('正在执行指令');
  });

  it('关门与搜索指令都有执行时间，完成后才回报', () => {
    let close = orderLabCrewClose(createLabCrewState());
    expect(close.phase).toBe('closing');
    expect(labCrewText(close, '')).toContain('关门');
    let step = stepLabCrew(close, LAB_CREW_CLOSE_SECONDS - 0.1, 0.2);
    expect(step.completedCommand).toBeNull();
    step = stepLabCrew(step.state, 0.2, 0.2);
    expect(step.completedCommand).toBe('close');
    expect(step.state.phase).toBe('idle');

    let search = orderLabCrewSearch(createLabCrewState(), 2);
    expect(search.phase).toBe('searching');
    expect(labCrewText(search, '')).toContain('搜索');
    step = stepLabCrew(search, LAB_CREW_SEARCH_SECONDS * 2 - 0.1, 0.2);
    expect(step.completedCommand).toBeNull();
    step = stepLabCrew(step.state, 0.2, 0.2);
    expect(step.completedCommand).toBe('search');
    expect(step.state.searchTotal).toBe(0);
    expect(step.state.phase).toBe('idle');
  });

  it('执行中拒绝新指令，取消后回到待命', () => {
    const closing = orderLabCrewClose(createLabCrewState());
    expect(labCrewBusy(closing)).toBe(true);
    expect(orderLabCrewSearch(closing, 2)).toBe(closing);
    expect(orderLabCrewRelay(closing, 'a', 0.2)).toBe(closing);
    expect(setLabCrewHold(closing, true)).toBe(closing);
    const idle = cancelLabCrew(closing);
    expect(idle.phase).toBe('idle');
    expect(labCrewBusy(idle)).toBe(false);
    expect(orderLabCrewSearch(createLabCrewState(), 0).phase).toBe('idle');
  });

  it('指令条件按忙碌、门态、烟量与目标数给出拒绝理由', () => {
    const open = { busy: false, doorOpen: true, smoke: 0.2, missed: 2 };
    expect(labCrewOrderReason('close', open)).toBe('accepted');
    expect(labCrewOrderReason('close', { ...open, busy: true })).toBe('busy');
    expect(labCrewOrderReason('close', { ...open, doorOpen: false })).toBe('closed');
    expect(labCrewOrderReason('close', { ...open, smoke: 0.5 })).toBe('smoke');
    expect(labCrewOrderReason('search', { ...open, missed: 0 })).toBe('no-target');
    expect(labCrewOrderReason('search', { ...open, doorOpen: false })).toBe('door-closed');
    expect(labCrewOrderReason('search', { ...open, smoke: 0.5 })).toBe('smoke');
  });
});
