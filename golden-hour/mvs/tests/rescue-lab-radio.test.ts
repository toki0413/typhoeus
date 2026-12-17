import { describe, expect, it } from 'vitest';
import {
  createLabRadioState,
  labRadioReview,
  stepLabRadio,
  type LabRadioSnapshot,
} from '../src/app/rescueLabRadio';

function snapshot(patch: Partial<LabRadioSnapshot> = {}): LabRadioSnapshot {
  return {
    room: 'corridor-F1',
    door: { open: false, risk: 0.2, temp: 0.2, wet: 0, fuelRich: false, level: 'safe' },
    corridorSmoke: 0.2,
    air: 0.9,
    backdraft: false,
    doorOpenSeconds: 0,
    residents: [
      { id: 'a', name: '居民 A', health: 0.9, dead: false, rescued: false, hidden: false },
    ],
    ...patch,
  };
}

describe('202 无线电事实层', () => {
  it('现场平稳时保持安静，不生成模板台词', () => {
    const result = stepLabRadio(createLabRadioState(), snapshot(), 10);
    expect(result.message).toBeNull();
  });

  it('门板烫手时优先报告回燃风险，并在冷却时间内不重复', () => {
    const state = createLabRadioState();
    const hot = snapshot({
      door: { open: false, risk: 0.55, temp: 0.5, wet: 0, fuelRich: true, level: 'hot' },
    });
    const first = stepLabRadio(state, hot, 10);
    expect(first.message?.id).toBe('door-hot');
    expect(first.message?.text).toContain('冷却');
    const second = stepLabRadio(first.state, hot, 14);
    expect(second.message).toBeNull();
    const third = stepLabRadio(first.state, hot, 30);
    expect(third.message?.id).toBe('door-hot');
  });

  it('回燃报告优先于烟量，且一局只播一次', () => {
    const smokeHigh = snapshot({
      corridorSmoke: 0.5,
      door: { open: true, risk: 0.6, temp: 0.6, wet: 0, fuelRich: true, level: 'safe' },
      backdraft: true,
    });
    const first = stepLabRadio(createLabRadioState(), smokeHigh, 12);
    expect(first.message?.id).toBe('backdraft');
    const later = stepLabRadio(first.state, smokeHigh, 60);
    expect(later.message?.id).toBe('smoke-high');
  });

  it('危重居民先报姓名，躲藏者只说“未确认位置”', () => {
    const visible = stepLabRadio(
      createLabRadioState(),
      snapshot({
        residents: [
          { id: 'a', name: '居民 A', health: 0.3, dead: false, rescued: false, hidden: false },
        ],
      }),
      8
    );
    expect(visible.message?.text).toContain('居民 A');
    const hidden = stepLabRadio(
      createLabRadioState(),
      snapshot({
        residents: [
          { id: 'b', name: '居民 B', health: 0.3, dead: false, rescued: false, hidden: true },
        ],
      }),
      8
    );
    expect(hidden.message?.text).toContain('未确认位置');
    expect(hidden.message?.text).not.toContain('居民 B');
  });

  it('全局间隔防止连续播报', () => {
    const state = { seenAt: {}, lastAt: 10 };
    const result = stepLabRadio(state, snapshot({ air: 0.2 }), 13);
    expect(result.message).toBeNull();
    expect(stepLabRadio(state, snapshot({ air: 0.2 }), 17).message?.id).toBe('air-low');
  });

  it('复盘区分为处理过烟流、仅收到报告和没有通信', () => {
    expect(labRadioReview({ heard: 2, actedOnSmoke: true, backdraft: false }).tone).toBe('good');
    expect(labRadioReview({ heard: 1, actedOnSmoke: false, backdraft: false }).tone).toBe('info');
    expect(labRadioReview({ heard: 0, actedOnSmoke: false, backdraft: false }).tone).toBe('warn');
    expect(labRadioReview({ heard: 3, actedOnSmoke: true, backdraft: true }).tone).toBe('danger');
  });
});
