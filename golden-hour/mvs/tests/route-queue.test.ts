import { describe, expect, it } from 'vitest';
import { routeQueueAfterMovement } from '../src/app/routeQueue';

describe('通行中的路线队列', () => {
  it('有方向输入时取消后续路线，但不改变当前通行状态', () => {
    const pending = [{ id: 'window-1' }, { id: 'door-2' }];
    expect(routeQueueAfterMovement(pending, { x: 1, z: 0 })).toEqual([]);
  });

  it('没有方向输入时保留后续路线', () => {
    const pending = [{ id: 'window-1' }, { id: 'door-2' }];
    expect(routeQueueAfterMovement(pending, null)).toBe(pending);
  });
});
