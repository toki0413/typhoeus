/**
 * 画布鼠标手势：短按地面移动，按住持续喷射，明显拖动后取消点击。
 * 用单一 mode 路由一次按压，避免 click、mousedown 与 window mouseup 互相抢占。
 */

export interface PointerActionOptions {
  holdMs?: number;
  moveTolerance?: number;
  /** 非目标房间也应允许短按移动；仅决定长按能否进入喷射。 */
  canSpray: () => boolean;
  onClick: (clientX: number, clientY: number) => void;
  onSprayStart: () => void;
  onSprayEnd: () => void;
}

type Mode = 'idle' | 'pending' | 'spraying' | 'cancelled';

export interface PointerActionInput {
  dispose: () => void;
}

export function createPointerActionInput(
  win: Window,
  canvas: HTMLCanvasElement,
  options: PointerActionOptions
): PointerActionInput {
  const holdMs = options.holdMs ?? 180;
  const tolerance = options.moveTolerance ?? 6;
  let mode: Mode = 'idle';
  let pointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const cleanups: Array<() => void> = [];

  function clearTimer(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  function endSpray(): void {
    if (mode === 'spraying') options.onSprayEnd();
  }

  function reset(): void {
    clearTimer();
    mode = 'idle';
    pointerId = null;
  }

  function onPointerDown(event: PointerEvent): void {
    if (mode !== 'idle' || event.button !== 0 || event.pointerType !== 'mouse') return;
    mode = 'pending';
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      if (mode !== 'pending' || !options.canSpray()) return;
      mode = 'spraying';
      options.onSprayStart();
    }, holdMs);
  }

  function onPointerMove(event: PointerEvent): void {
    if (mode !== 'pending' || event.pointerId !== pointerId) return;
    if (Math.hypot(event.clientX - startX, event.clientY - startY) <= tolerance) return;
    mode = 'cancelled';
    clearTimer();
  }

  function onPointerUp(event: PointerEvent): void {
    if (event.pointerId !== pointerId || mode === 'idle') return;
    const wasPending = mode === 'pending';
    const x = event.clientX;
    const y = event.clientY;
    endSpray();
    reset();
    // 只有没有拖动、没有进入喷射的完整短按才转化为地面点击。
    if (wasPending) options.onClick(x, y);
  }

  function onPointerCancel(event: PointerEvent): void {
    if (event.pointerId !== pointerId) return;
    endSpray();
    reset();
  }

  function onBlur(): void {
    endSpray();
    reset();
  }

  function listen<K extends keyof WindowEventMap>(target: Window, type: K, handler: (event: WindowEventMap[K]) => void): void;
  function listen<K extends keyof HTMLElementEventMap>(target: HTMLCanvasElement, type: K, handler: (event: HTMLElementEventMap[K]) => void): void;
  function listen(target: Window | HTMLCanvasElement, type: string, handler: EventListener): void {
    target.addEventListener(type, handler);
    cleanups.push(() => target.removeEventListener(type, handler));
  }

  listen(canvas, 'pointerdown', onPointerDown);
  listen(win, 'pointermove', onPointerMove);
  listen(win, 'pointerup', onPointerUp);
  listen(win, 'pointercancel', onPointerCancel);
  listen(win, 'blur', onBlur);

  return {
    dispose() {
      endSpray();
      reset();
      for (const cleanup of cleanups) cleanup();
      cleanups.length = 0;
    },
  };
}
