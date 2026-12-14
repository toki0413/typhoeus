import { describe, expect, it } from 'vitest';
import {
  SCENE_RESCUE_SECONDS,
  advanceRescueProgress,
  consumeSprayTicks,
  nearestEscorted,
  nearestResident,
  nearestSearchPoint,
  advanceSearchProgress,
  sceneActionsAvailable,
  selectSprayTarget,
  type SceneResident,
} from '../src/app/sceneActions';

function resident(overrides: Partial<SceneResident> = {}): SceneResident {
  return {
    id: 'a',
    x: 0.5,
    z: 0,
    mood: 'calm',
    health: 1,
    dead: false,
    rescued: false,
    escorted: false,
    hidden: false,
    ...overrides,
  };
}

describe('sceneActions nearestResident', () => {
  it('选择最近的可救居民，并按状态决定引导或背负', () => {
    const target = nearestResident(
      [
        resident({ id: 'far', x: 1.1, mood: 'unconscious', health: 0 }),
        resident({ id: 'near', x: 0.4 }),
      ],
      { x: 0, z: 0 }
    );
    expect(target).toMatchObject({ id: 'near', verb: 'lead' });

    const unconscious = nearestResident([resident({ health: 0, mood: 'unconscious' })], {
      x: 0,
      z: 0,
    });
    expect(unconscious?.verb).toBe('carry');
  });

  it('排除已救、已死亡、已带离和躲藏者', () => {
    const entries = [
      resident({ id: 'rescued', rescued: true }),
      resident({ id: 'dead', dead: true }),
      resident({ id: 'escorted', escorted: true }),
      resident({ id: 'hidden', hidden: true }),
    ];
    expect(nearestResident(entries, { x: 0, z: 0 })).toBeNull();
  });

  it('超出交互距离不提示', () => {
    expect(nearestResident([resident({ x: 2 })], { x: 0, z: 0 })).toBeNull();
  });
});

describe('sceneActions rescue progress', () => {
  it('累计到对应动作时长后只完成一次', () => {
    const target = { id: 'a', verb: 'carry' as const, distance: 0.8 };
    let state = advanceRescueProgress(null, target, 0.1);
    expect(state.progress?.elapsed).toBeCloseTo(0.1);
    for (let i = 0; i < 100 && !state.completed; i++) {
      state = advanceRescueProgress(state.progress, target, 0.1);
    }
    expect(state.completed?.id).toBe('a');
    expect(state.progress).toBeNull();
    expect(SCENE_RESCUE_SECONDS.carry).toBe(4);
  });

  it('目标切换后重新计时，松开/离开会清空进度', () => {
    const a = { id: 'a', verb: 'lead' as const, distance: 0.8 };
    const b = { id: 'b', verb: 'lead' as const, distance: 0.8 };
    const state = advanceRescueProgress({ id: 'a', verb: 'lead', elapsed: 2, duration: 3 }, b, 0.1);
    expect(state.progress).toMatchObject({ id: 'b', elapsed: 0.1 });
    expect(advanceRescueProgress(state.progress, null, 0.1).progress).toBeNull();
  });
});

describe('sceneActions close search', () => {
  const points = [
    { id: 'bed', x: 1.4, z: -1.5, label: '床下' },
    { id: 'cabinet', x: -1.7, z: -1.6, label: '柜侧' },
    { id: 'window', x: 1.8, z: 1.6, label: '窗帘后' },
  ];

  it('只在未搜索点的交互距离内返回最近目标', () => {
    expect(nearestSearchPoint(points, new Set(), { x: 1.4, z: -1.5 })?.id).toBe('bed');
    expect(nearestSearchPoint(points, new Set(), { x: 0, z: 0 })).toBeNull();
    expect(nearestSearchPoint(points, new Set(['bed']), { x: 1.4, z: -1.5 })).toBeNull();
  });

  it('搜索进度按点独立累计，离开或换点不会沿用完成状态', () => {
    const point = points[0];
    let state = advanceSearchProgress(null, point, 0.5);
    expect(state.progress).toMatchObject({ id: 'bed', elapsed: 0.5 });
    state = advanceSearchProgress(state.progress, point, 1.4);
    expect(state.completed?.id).toBe('bed');
    expect(state.progress).toBeNull();

    const other = advanceSearchProgress(state.progress, points[1], 0.2);
    expect(other.progress?.id).toBe('cabinet');
    expect(advanceSearchProgress(other.progress, null, 1).progress).toBeNull();
  });
});

describe('sceneActions spray ticks', () => {
  it('按固定间隔结算，余量跨帧保留', () => {
    const first = consumeSprayTicks(0, 0.1);
    expect(first.ticks).toBe(0);
    const second = consumeSprayTicks(first.rest, 0.1);
    expect(second.ticks).toBe(1);
    expect(second.rest).toBeCloseTo(0.08);
  });

  it('卡顿时最多补 3 次，避免一次喷射爆发', () => {
    expect(consumeSprayTicks(0.4, 0.25).ticks).toBe(3);
  });
});

describe('selectSprayTarget', () => {
  const cells = [
    { x: 0, y: 0, fire: 0.8 },
    { x: 1, y: 0, fire: 0.4 },
    { x: 0, y: 2, fire: 0.9 },
  ];
  const toWorld = (cell: { x: number; y: number }) => ({ x: cell.x, z: cell.y });

  it('优先选择角色前方的火，而不是身后更大的火', () => {
    const target = selectSprayTarget(cells, { x: 0, z: 1 }, { x: 0, z: -1 }, toWorld);
    expect(target).toMatchObject({ x: 0, y: 0 });
  });

  it('贴身火允许大角度自救，远处身后火不选', () => {
    const target = selectSprayTarget(
      [{ x: 0, y: 0, fire: 0.8 }],
      { x: 0, z: 0.8 },
      { x: 0, z: -1 },
      toWorld
    );
    expect(target).not.toBeNull();
    const behind = selectSprayTarget(
      [{ x: 0, y: 4, fire: 0.8 }],
      { x: 0, z: 1 },
      { x: 0, z: -1 },
      toWorld
    );
    expect(behind).toBeNull();
  });

  it('忽略已熄灭和超过射程的火', () => {
    expect(
      selectSprayTarget([{ x: 0, y: 0, fire: 0 }], { x: 0, z: 0 }, { x: 0, z: 1 }, toWorld)
    ).toBeNull();
    expect(
      selectSprayTarget([{ x: 0, y: 9, fire: 0.8 }], { x: 0, z: 0 }, { x: 0, z: 1 }, toWorld)
    ).toBeNull();
  });
});

describe('sceneActions escort and availability', () => {
  it('只有在出口半径内才提示交接', () => {
    const escorted = [resident({ escorted: true })];
    expect(nearestEscorted(escorted, { x: 0, z: 0 }, { x: 0, z: 0 }, 1.5)?.id).toBe('a');
    expect(nearestEscorted(escorted, { x: 3, z: 0 }, { x: 0, z: 0 }, 1.5)).toBeNull();
  });

  it('答题、转场、结束或非目标区域禁用场景动作', () => {
    expect(
      sceneActionsAvailable({ active: true, inTargetRoom: true, quizOpen: false, fadeLocked: false })
    ).toBe(true);
    expect(
      sceneActionsAvailable({ active: true, inTargetRoom: false, quizOpen: false, fadeLocked: false })
    ).toBe(false);
    expect(
      sceneActionsAvailable({ active: true, inTargetRoom: true, quizOpen: true, fadeLocked: false })
    ).toBe(false);
  });
});
