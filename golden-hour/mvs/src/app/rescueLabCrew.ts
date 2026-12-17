/**
 * 202 实验的班组接应：队员在楼梯口待命，玩家把居民带到门口后可交给班组。
 * 走廊烟量过高时队员会被烟阻挡，必须先把门关上控烟；这与门控、回燃共用同一套现场条件。
 */

export type LabCrewPhase = 'idle' | 'relay' | 'blocked' | 'done';

export interface LabCrewState {
  phase: LabCrewPhase;
  /** 正在接应的居民；idle/done 时为 null。 */
  residentId: string | null;
  /** 当前接应已经推进的模拟秒数。 */
  elapsed: number;
  /** 本局已接手的居民数。 */
  handoffs: number;
}

export const LAB_CREW_SMOKE_LIMIT = 0.45;
/** 烟量回落到这个值以下才恢复接应，避免在阈值附近反复切换。 */
export const LAB_CREW_SMOKE_RESUME = 0.4;
/** 班组从门口接手到送往出口所需时间。 */
export const LAB_CREW_SECONDS = 2.5;

export function createLabCrewState(): LabCrewState {
  return { phase: 'idle', residentId: null, elapsed: 0, handoffs: 0 };
}

/** 下达到门口的接应指令；烟太大时直接进入等待，而不是拒绝。 */
export function orderLabCrewRelay(
  state: LabCrewState,
  residentId: string,
  smoke: number
): LabCrewState {
  if (state.phase === 'relay' || state.phase === 'blocked') return state;
  return {
    ...state,
    phase: smoke >= LAB_CREW_SMOKE_LIMIT ? 'blocked' : 'relay',
    residentId,
    elapsed: 0,
  };
}

export interface LabCrewStep {
  state: LabCrewState;
  /** 完成的居民 id；null 表示还没完成。 */
  completedId: string | null;
  /** 本步是否因烟量被挡住。 */
  blocked: boolean;
}

export function stepLabCrew(state: LabCrewState, dt: number, smoke: number): LabCrewStep {
  if (!state.residentId || state.phase === 'idle' || state.phase === 'done') {
    return { state, completedId: null, blocked: false };
  }
  if (smoke >= LAB_CREW_SMOKE_LIMIT) {
    return {
      state: state.phase === 'blocked' ? state : { ...state, phase: 'blocked' },
      completedId: null,
      blocked: true,
    };
  }
  if (state.phase === 'blocked' && smoke > LAB_CREW_SMOKE_RESUME) {
    return { state, completedId: null, blocked: true };
  }
  const elapsed = state.elapsed + Math.max(0, dt);
  if (elapsed >= LAB_CREW_SECONDS) {
    return {
      state: {
        ...state,
        phase: 'done',
        residentId: null,
        elapsed: 0,
        handoffs: state.handoffs + 1,
      },
      completedId: state.residentId,
      blocked: false,
    };
  }
  return { state: { ...state, phase: 'relay', elapsed }, completedId: null, blocked: false };
}

/** 居民被放下、救出或玩家离开门口时取消当前指令。 */
export function cancelLabCrew(state: LabCrewState): LabCrewState {
  if (state.phase === 'relay' || state.phase === 'blocked') {
    return { ...state, phase: 'idle', residentId: null, elapsed: 0 };
  }
  return state;
}

export function labCrewText(state: LabCrewState, residentName: string): string {
  if (state.phase === 'relay') {
    return `班组：正在门口接应${residentName ? ` ${residentName}` : ''}…`;
  }
  if (state.phase === 'blocked') {
    return '班组：楼梯口被烟阻挡，先关门控烟';
  }
  if (state.handoffs > 0) {
    return `班组：已接手 ${state.handoffs} 人`;
  }
  return '班组：楼梯口待命';
}
