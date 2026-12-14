import { describe, it, expect } from 'vitest';
import { encounterFor } from '../src/content/lessonEncounters';

describe('lesson encounters', () => {
  it('居民从 201 走向走廊时触发楼梯浓烟决策', () => {
    const encounter = encounterFor({
      role: 'resident', currentRoom: 'room-201-F1', destinationId: 'corridor-F1',
    });
    expect(encounter?.id).toBe('resident-stair-smoke');
    expect(encounter?.choices.map((c) => c.id)).toContain('back-to-room');
  });

  it('居民在一层出口不再触发浓烟决策', () => {
    expect(encounterFor({ role: 'resident', currentRoom: 'entrance' })).toBeNull();
  });

  it('消防在 202 热门前触发门控，低温不触发', () => {
    const hot = encounterFor({
      role: 'firefighter', currentRoom: 'corridor-F1', destinationId: 'room-202-F1', doorTemp: 0.55,
    });
    expect(hot?.id).toBe('firefighter-hot-door');
    expect(encounterFor({
      role: 'firefighter', currentRoom: 'corridor-F1', destinationId: 'room-202-F1', doorTemp: 0.2,
    })).toBeNull();
  });

  it('消防完成交接后在 202 触发返程决策', () => {
    const encounter = encounterFor({
      role: 'firefighter', currentRoom: 'room-202-F1', air: 0.8, rescued: 1,
    });
    expect(encounter?.id).toBe('firefighter-air-return');
  });

  it('空呼过低即使尚未救人也提示返程', () => {
    expect(encounterFor({
      role: 'firefighter', currentRoom: 'room-202-F1', air: 0.2, rescued: 0,
    })?.id).toBe('firefighter-air-return');
  });

  it('任务已完成时不再重复弹出决策', () => {
    expect(encounterFor({
      role: 'firefighter', currentRoom: 'room-202-F1', air: 0.1, rescued: 1, taskCompleted: true,
    })).toBeNull();
  });
});
