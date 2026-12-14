// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPointerActionInput } from '../src/app/pointerActions';

function mouse(
  target: EventTarget,
  type: string,
  init: { x?: number; y?: number; button?: number; pointerType?: string } = {}
): void {
  const event = new MouseEvent(type, {
    bubbles: true,
    button: init.button ?? 0,
    clientX: init.x ?? 100,
    clientY: init.y ?? 200,
  });
  Object.defineProperties(event, {
    pointerId: { value: 1 },
    pointerType: { value: init.pointerType ?? 'mouse' },
  });
  target.dispatchEvent(event);
}

function setup(canSpray = () => true) {
  const canvas = document.createElement('canvas');
  document.body.append(canvas);
  const onClick = vi.fn();
  const onSprayStart = vi.fn();
  const onSprayEnd = vi.fn();
  const input = createPointerActionInput(window, canvas, {
    holdMs: 180,
    moveTolerance: 6,
    canSpray,
    onClick,
    onSprayStart,
    onSprayEnd,
  });
  return { canvas, onClick, onSprayStart, onSprayEnd, input };
}

describe('画布鼠标手势', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('左键短按只触发一次地面点击，不开始喷射', () => {
    const { canvas, onClick, onSprayStart, onSprayEnd, input } = setup();
    mouse(canvas, 'pointerdown');
    vi.advanceTimersByTime(120);
    mouse(window, 'pointerup');
    expect(onClick).toHaveBeenCalledWith(100, 200);
    expect(onSprayStart).not.toHaveBeenCalled();
    expect(onSprayEnd).not.toHaveBeenCalled();
    input.dispose();
  });

  it('按住超过阈值后持续喷射，松开结束且不触发移动', () => {
    const { canvas, onClick, onSprayStart, onSprayEnd, input } = setup();
    mouse(canvas, 'pointerdown');
    vi.advanceTimersByTime(200);
    expect(onSprayStart).toHaveBeenCalledTimes(1);
    mouse(window, 'pointerup');
    expect(onSprayEnd).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
    input.dispose();
  });

  it('判定为拖动后取消点击和喷射', () => {
    const { canvas, onClick, onSprayStart, onSprayEnd, input } = setup();
    mouse(canvas, 'pointerdown');
    mouse(window, 'pointermove', { x: 112, y: 200 });
    vi.advanceTimersByTime(250);
    mouse(window, 'pointerup');
    expect(onClick).not.toHaveBeenCalled();
    expect(onSprayStart).not.toHaveBeenCalled();
    expect(onSprayEnd).not.toHaveBeenCalled();
    input.dispose();
  });

  it('非主键、触屏和不可喷射状态不会误启动喷射', () => {
    const { canvas, onSprayStart, input } = setup(() => false);
    mouse(canvas, 'pointerdown', { button: 2 });
    mouse(window, 'pointerup');
    mouse(canvas, 'pointerdown', { pointerType: 'touch' });
    vi.advanceTimersByTime(250);
    mouse(window, 'pointerup');
    mouse(canvas, 'pointerdown');
    vi.advanceTimersByTime(250);
    expect(onSprayStart).not.toHaveBeenCalled();
    input.dispose();
  });

  it('窗口失焦时结束喷射，避免按键状态卡住', () => {
    const { canvas, onSprayEnd, input } = setup();
    mouse(canvas, 'pointerdown');
    vi.advanceTimersByTime(200);
    window.dispatchEvent(new Event('blur'));
    expect(onSprayEnd).toHaveBeenCalledTimes(1);
    input.dispose();
  });
});
