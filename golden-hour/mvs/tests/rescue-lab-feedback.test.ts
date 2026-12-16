import { describe, expect, it } from 'vitest';
import {
  LAB_AIR_CRITICAL,
  LAB_AIR_WARNING,
  createRescueLabFeedbackState,
  diffRescueLabFeedback,
  rescueLabCurrentWarning,
  rescueLabResidentStatus,
  type RescueLabFeedbackResident,
} from '../src/app/rescueLabFeedback';

function resident(
  id: string,
  overrides: Partial<RescueLabFeedbackResident> = {}
): RescueLabFeedbackResident {
  return {
    id,
    displayName: id === 'lab-202-a' ? '被困者 A' : '被困者 B',
    health: 0.8,
    panic: 0.1,
    dead: false,
    rescued: false,
    escorted: false,
    hidden: false,
    mood: 'calm',
    ...overrides,
  };
}

describe('202 实验居民现场状态', () => {
  it('把真实健康、恐慌和昏迷映射为可行动状态，不提供精确死亡倒计时', () => {
    expect(rescueLabResidentStatus(resident('a')).label).toContain('平静');
    expect(rescueLabResidentStatus(resident('a', { panic: 0.6 })).label).toContain('恐慌');
    expect(rescueLabResidentStatus(resident('a', { health: 0.9, panic: 1 })).label).toContain('恐慌');
    expect(rescueLabResidentStatus(resident('a', { health: 0.3 })).label).toContain('危重');
    expect(
      rescueLabResidentStatus(resident('a', { health: 0, mood: 'unconscious' })).label
    ).toBe('昏迷 · 只能背');
    expect(rescueLabResidentStatus(resident('a', { dead: true, health: 0 })).label).toBe(
      '已无生命迹象'
    );
    expect(rescueLabResidentStatus(resident('a', { escorted: true })).label).toContain('待交接');
  });

  it('未发现且状态稳定的躲藏者不提前报警；危重时使用匿名文案', () => {
    const hidden = resident('lab-202-b', { hidden: true });
    expect(rescueLabResidentStatus(hidden).label).toContain('待确认');
    expect(rescueLabCurrentWarning([hidden], 0.5)).toBeNull();
    const critical = rescueLabCurrentWarning([{ ...hidden, health: 0.2 }], 0.5);
    expect(critical?.text).toContain('未确认位置的居民');
    expect(critical?.text).not.toContain('被困者 B');
  });

  it('当前警告优先处理昏迷和危重，其次是空气与死亡，避免多条提示堆叠', () => {
    const unconscious = resident('a', { health: 0, mood: 'unconscious' });
    const critical = resident('b', { health: 0.2 });
    expect(rescueLabCurrentWarning([critical, unconscious], 0.05)?.text).toContain('只能背负');
    expect(rescueLabCurrentWarning([critical], 0.05)?.text).toContain('伤势危重');
    expect(rescueLabCurrentWarning([resident('a', { dead: true })], 0.05)?.text).toContain('空气');
    expect(rescueLabCurrentWarning([resident('a')], 0.2)?.text).toContain('28%');
    expect(rescueLabCurrentWarning([resident('a')], 0.5)).toBeNull();
  });

  it('空气阈值与设计一致', () => {
    expect(LAB_AIR_WARNING).toBe(0.28);
    expect(LAB_AIR_CRITICAL).toBe(0.12);
  });
});

describe('202 实验一次性反馈事件', () => {
  it('首次建立基线不补发警报；同一阶段重复检查不重复触发', () => {
    const initial = [resident('a')];
    const baseline = createRescueLabFeedbackState(0.9, initial);
    expect(diffRescueLabFeedback(baseline, 0.9, initial).events).toHaveLength(0);

    const critical = [resident('a', { health: 0.3 })];
    const changed = diffRescueLabFeedback(baseline, 0.9, critical);
    expect(changed.events.map((event) => event.key)).toEqual(['a:critical']);
    expect(diffRescueLabFeedback(changed.state, 0.9, critical).events).toHaveLength(0);
  });

  it('危重、昏迷、死亡按真实阶段各提醒一次，并使用敲击音', () => {
    let state = createRescueLabFeedbackState(1, [resident('a')]);
    let result = diffRescueLabFeedback(state, 1, [resident('a', { health: 0.3 })]);
    expect(result.events[0]).toMatchObject({ sound: 'knock', tone: 'danger' });
    state = result.state;
    result = diffRescueLabFeedback(state, 1, [resident('a', { health: 0, mood: 'unconscious' })]);
    expect(result.events.map((event) => event.key)).toEqual(['a:unconscious']);
    state = result.state;
    result = diffRescueLabFeedback(state, 1, [
      resident('a', { health: 0, mood: 'unconscious', dead: true }),
    ]);
    expect(result.events.map((event) => event.key)).toEqual(['a:dead']);
  });

  it('空气跨阈值各触发一次；一次长动作跨档也不会漏掉', () => {
    let state = createRescueLabFeedbackState(0.3, [resident('a')]);
    let result = diffRescueLabFeedback(state, 0.27, [resident('a')]);
    expect(result.events.map((event) => event.key)).toEqual(['air-28']);
    state = result.state;
    result = diffRescueLabFeedback(state, 0.1, [resident('a')]);
    expect(result.events.map((event) => event.key)).toEqual(['air-12']);
    state = result.state;
    expect(diffRescueLabFeedback(state, 0.09, [resident('a')]).events).toHaveLength(0);

    state = createRescueLabFeedbackState(0.4, [resident('a')]);
    result = diffRescueLabFeedback(state, 0, [resident('a')]);
    expect(result.events.map((event) => event.key)).toEqual(['air-28', 'air-12', 'air-empty']);
  });

  it('回溯后以恢复状态重建基线，不把旧时间线的危险当成新变化', () => {
    const restored = [resident('a')];
    const baseline = createRescueLabFeedbackState(1, restored);
    const afterRestore = diffRescueLabFeedback(null, 1, restored);
    expect(afterRestore.events).toHaveLength(0);
    expect(afterRestore.state).toEqual(baseline);
  });
});
