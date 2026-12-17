import { describe, expect, it } from 'vitest';
import {
  LAB_CREW_SECONDS,
  cancelLabCrew,
  createLabCrewState,
  labCrewText,
  orderLabCrewRelay,
  stepLabCrew,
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
    expect(labCrewText({ phase: 'done', residentId: null, elapsed: 0, handoffs: 2 }, '')).toContain('2 人');
  });
});
