/**
 * 202 实验的班组接应：队员在楼梯口待命，玩家把居民带到门口后可交给班组。
 * 走廊烟量过高时队员会被烟阻挡，必须先把门关上控烟；这与门控、回燃共用同一套现场条件。
 */

import type { RescueLabEvidence, RescueLabReviewItem } from './rescueLab';

export type LabCrewPhase =
  | 'idle'
  | 'relay'
  | 'blocked'
  | 'closing'
  | 'searching'
  | 'done';

/** 班组能执行的指令；回执由调用方转成日志、无线电和面板文案。 */
export type LabCrewCommand = 'relay' | 'close' | 'search';

export interface LabCrewHoldState {
  /** 玩家是否让班组在 202 门口守门。 */
  active: boolean;
  /** 门是班组按烟量关上的；只有这种门会由班组冷却后重开。 */
  closed: boolean;
  /** 玩家回到门口后，班组冷却门板的累计时间。 */
  cooling: number;
}

export interface LabCrewState {
  phase: LabCrewPhase;
  /** 正在接应的居民；idle/done 时为 null。 */
  residentId: string | null;
  /** 当前指令已经推进的模拟秒数。 */
  elapsed: number;
  /** 本局已接手的居民数。 */
  handoffs: number;
  hold: LabCrewHoldState;
  /** 搜索指令要确认的扇区数；其它指令为 0。 */
  searchTotal?: number;
}

export const LAB_CREW_SMOKE_LIMIT = 0.45;
/** 烟量回落到这个值以下才恢复接应，避免在阈值附近反复切换。 */
export const LAB_CREW_SMOKE_RESUME = 0.4;
/** 班组从门口接手到送往出口所需时间。 */
export const LAB_CREW_SECONDS = 2.5;
/** 走廊烟量达到这里（与面板的警戒线一致），守门的班组会主动关门控烟。 */
export const LAB_CREW_CLOSE_SMOKE = 0.3;
/** 玩家回到门口后，班组冷却门板再开门的时间。 */
export const LAB_CREW_OPEN_DELAY = 1.2;
/** 班组从接到关门指令到把门关上的时间。 */
export const LAB_CREW_CLOSE_SECONDS = 1.2;
/** 班组确认一个扇区所需时间。 */
export const LAB_CREW_SEARCH_SECONDS = 1.6;

/** 班组是否正在执行指令；忙碌时不接受新指令，避免任务互相打断。 */
export function labCrewBusy(state: LabCrewState): boolean {
  return state.phase !== 'idle' && state.phase !== 'done';
}

export function createLabCrewState(): LabCrewState {
  return {
    phase: 'idle',
    residentId: null,
    elapsed: 0,
    handoffs: 0,
    hold: { active: false, closed: false, cooling: 0 },
  };
}

/** 开/关守门指令；接应进行中不允许切换，避免任务互相打断。 */
export function setLabCrewHold(state: LabCrewState, active: boolean): LabCrewState {
  if (labCrewBusy(state)) return state;
  return {
    ...state,
    hold: {
      active,
      closed: active ? state.hold.closed : false,
      cooling: 0,
    },
  };
}

export interface LabCrewHoldStep {
  state: LabCrewState;
  /** 班组本步应关门控烟。 */
  closeDoor: boolean;
  /** 班组本步应冷却后开门。 */
  openDoor: boolean;
}

/**
 * 守门：门开且烟高、玩家不在门口时关门；玩家回到门口后先冷却再开。
 * 只接管“班组自己关上的门”，不会把玩家手动关的门擅自打开。
 */
export function stepLabCrewHold(
  state: LabCrewState,
  dt: number,
  input: { doorOpen: boolean; smoke: number; playerNear: boolean }
): LabCrewHoldStep {
  const hold = state.hold;
  if (!hold.active || state.phase === 'relay' || state.phase === 'blocked') {
    return { state, closeDoor: false, openDoor: false };
  }
  if (input.doorOpen) {
    if (hold.closed) {
      return {
        state: { ...state, hold: { ...hold, closed: false, cooling: 0 } },
        closeDoor: false,
        openDoor: false,
      };
    }
    if (input.smoke >= LAB_CREW_CLOSE_SMOKE && !input.playerNear) {
      return {
        state: { ...state, hold: { ...hold, closed: true, cooling: 0 } },
        closeDoor: true,
        openDoor: false,
      };
    }
    return { state, closeDoor: false, openDoor: false };
  }
  if (!hold.closed) return { state, closeDoor: false, openDoor: false };
  if (!input.playerNear) {
    return {
      state: hold.cooling > 0 ? { ...state, hold: { ...hold, cooling: 0 } } : state,
      closeDoor: false,
      openDoor: false,
    };
  }
  const cooling = hold.cooling + Math.max(0, dt);
  if (cooling >= LAB_CREW_OPEN_DELAY) {
    return {
      state: { ...state, hold: { ...hold, closed: false, cooling: 0 } },
      closeDoor: false,
      openDoor: true,
    };
  }
  return {
    state: { ...state, hold: { ...hold, cooling } },
    closeDoor: false,
    openDoor: false,
  };
}

/** 守门按钮文案。 */
export function labCrewHoldLabel(state: LabCrewState): string {
  if (labCrewBusy(state)) return '班组正在执行指令';
  return state.hold.active ? '取消班组守门' : '班组守门（烟高自动关门）';
}

/** 下达到门口的接应指令；烟太大时直接进入等待，而不是拒绝。 */
export function orderLabCrewRelay(
  state: LabCrewState,
  residentId: string,
  smoke: number
): LabCrewState {
  if (labCrewBusy(state)) return state;
  return {
    ...state,
    phase: smoke >= LAB_CREW_SMOKE_LIMIT ? 'blocked' : 'relay',
    residentId,
    elapsed: 0,
    searchTotal: 0,
  };
}

/** 关门指令：班组走到门口把 202 门关上，执行需要时间，完成后由调用方回执。 */
export function orderLabCrewClose(state: LabCrewState): LabCrewState {
  if (labCrewBusy(state)) return state;
  return {
    ...state,
    phase: 'closing',
    residentId: null,
    elapsed: 0,
    searchTotal: 0,
  };
}

/** 搜索指令：班组逐个确认未覆盖的扇区，数量决定执行时间。 */
export function orderLabCrewSearch(state: LabCrewState, sectorCount: number): LabCrewState {
  if (labCrewBusy(state) || sectorCount <= 0) return state;
  return {
    ...state,
    phase: 'searching',
    residentId: null,
    elapsed: 0,
    searchTotal: sectorCount,
  };
}

export interface LabCrewStep {
  state: LabCrewState;
  /** 完成的居民 id；null 表示不是接应完成。 */
  completedId: string | null;
  /** 本步完成的指令；null 表示还没完成。 */
  completedCommand: LabCrewCommand | null;
  /** 本步是否因烟量被挡住。 */
  blocked: boolean;
}

export function stepLabCrew(state: LabCrewState, dt: number, smoke: number): LabCrewStep {
  if (state.phase === 'idle' || state.phase === 'done') {
    return { state, completedId: null, completedCommand: null, blocked: false };
  }
  if (state.phase === 'closing') {
    const elapsed = state.elapsed + Math.max(0, dt);
    if (elapsed >= LAB_CREW_CLOSE_SECONDS) {
      return {
        state: { ...state, phase: 'idle', elapsed: 0 },
        completedId: null,
        completedCommand: 'close',
        blocked: false,
      };
    }
    return { state: { ...state, elapsed }, completedId: null, completedCommand: null, blocked: false };
  }
  if (state.phase === 'searching') {
    const total = Math.max(1, state.searchTotal ?? 1);
    const elapsed = state.elapsed + Math.max(0, dt);
    if (elapsed >= total * LAB_CREW_SEARCH_SECONDS) {
      return {
        state: { ...state, phase: 'idle', elapsed: 0, searchTotal: 0 },
        completedId: null,
        completedCommand: 'search',
        blocked: false,
      };
    }
    return { state: { ...state, elapsed }, completedId: null, completedCommand: null, blocked: false };
  }
  if (!state.residentId) {
    return { state, completedId: null, completedCommand: null, blocked: false };
  }
  if (smoke >= LAB_CREW_SMOKE_LIMIT) {
    return {
      state: state.phase === 'blocked' ? state : { ...state, phase: 'blocked' },
      completedId: null,
      completedCommand: null,
      blocked: true,
    };
  }
  if (state.phase === 'blocked' && smoke > LAB_CREW_SMOKE_RESUME) {
    return { state, completedId: null, completedCommand: null, blocked: true };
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
      completedCommand: 'relay',
      blocked: false,
    };
  }
  return {
    state: { ...state, phase: 'relay', elapsed },
    completedId: null,
    completedCommand: null,
    blocked: false,
  };
}

/** 居民被放下、救出或玩家离开门口时取消当前指令。 */
export function cancelLabCrew(state: LabCrewState): LabCrewState {
  if (state.phase !== 'idle' && state.phase !== 'done') {
    return { ...state, phase: 'idle', residentId: null, elapsed: 0, searchTotal: 0 };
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
  if (state.phase === 'closing') {
    return '班组：正在门口关门…';
  }
  if (state.phase === 'searching') {
    return '班组：正在搜索 202…';
  }
  if (state.hold.active) {
    if (state.hold.closed) {
      return state.hold.cooling > 0
        ? '班组：守门中 · 正在冷却门板…'
        : '班组：守门中 · 已关门控烟';
    }
    return '班组：守门中 · 烟高时自动关门';
  }
  if (state.handoffs > 0) {
    return `班组：已接手 ${state.handoffs} 人`;
  }
  return '班组：楼梯口待命';
}

/** 复盘里的守门结论：班组是否按烟量关门、门关了多久、回门等了多久。 */
export function labCrewHoldReview(input: {
  closedCount: number;
  closedSeconds: number;
  reopenDelay: number;
}): RescueLabReviewItem {
  if (input.closedCount <= 0) {
    return {
      title: '班组守门：烟量没有触发自动关门',
      body: '你安排了守门，但走廊烟量没有到警戒线，班组没有关门。守门不是必须动作：开门时间短、离开前自己关门，也能保住通道；关键是别让门在无人看管时长时间敞着。',
      tone: 'info',
    };
  }
  const closedSeconds = Math.max(0, Math.round(input.closedSeconds));
  const delay = Math.round(Math.max(0, input.reopenDelay) * 10) / 10;
  return {
    title: `班组守门：烟到警戒线后关门 ${input.closedCount} 次${
      closedSeconds > 0 ? `，门内关闭 ${closedSeconds} 秒` : ''
    }`,
    body: `烟量到警戒线、你又不在门口时，班组替你切断了烟流，走廊没有继续加烟。班组重开前要先冷却门板${
      delay > 0 ? `，你在门口等了约 ${delay} 秒` : ''
    }；这段等待是冷却，不是卡住——直接拉开热门，回燃风险会重新出现。`,
    tone: 'good',
  };
}

/** 复盘里的班组指令结论：代劳完成了什么、哪些位置仍无法确认。 */
export function labCrewOrderReview(input: {
  closeOrders: number;
  searches: number;
  uncertain: string[];
}): RescueLabReviewItem | null {
  if (input.closeOrders <= 0 && input.searches <= 0) return null;
  const parts: string[] = [];
  if (input.closeOrders > 0) parts.push(`关门 ${input.closeOrders} 次`);
  if (input.searches > 0) parts.push(`搜索 ${input.searches} 次`);
  const uncertain = input.uncertain.filter(Boolean);
  return {
    title: `班组指令：完成${parts.join('、')}`,
    body: uncertain.length
      ? `你把动作交给班组执行，指令有执行时间也有回报。但班组只能确认视线范围，${uncertain.join(
          '、'
        )}仍被家具或遮挡物挡住，需要本人靠近确认——代劳不等于确认。`
      : '你把关门和搜索交给班组执行，指令有执行时间也有回报。代劳能节省时间，但关键判断仍要自己确认结果，而不是只看“已下达”。',
    tone: uncertain.length ? 'info' : 'good',
  };
}

/** 指令交互文案；放在按需加载的运行时里，避免撑大建筑主包。 */
export interface LabCrewMessage {
  log: string;
  tone: 'info' | 'ok' | 'danger';
  caption?: string;
  /** 字幕说话人；缺省按无线电回报显示。 */
  speaker?: string;
  receipt?: string;
}

/** 指令条件判定：忙碌、门态、烟量与目标数决定接受还是拒绝。 */
export function labCrewOrderReason(
  command: LabCrewCommand,
  input: { busy: boolean; doorOpen: boolean; smoke: number; missed: number }
):
  | 'accepted'
  | 'busy'
  | 'closed'
  | 'no-target'
  | 'door-closed'
  | 'smoke' {
  if (input.busy) return 'busy';
  if (command === 'close' && !input.doorOpen) return 'closed';
  if (command === 'search') {
    if (input.missed <= 0) return 'no-target';
    if (!input.doorOpen) return 'door-closed';
  }
  return input.smoke >= LAB_CREW_SMOKE_LIMIT ? 'smoke' : 'accepted';
}

/** 下达指令时的接受/拒绝理由。 */
export function labCrewCommandMessage(
  command: LabCrewCommand,
  reason: 'accepted' | 'busy' | 'closed' | 'no-target' | 'door-closed' | 'smoke',
  count = 0
): LabCrewMessage {
  if (reason === 'accepted') {
    return command === 'close'
      ? {
          log: '已下达关门指令：班组去关 202 门，等回报。',
          tone: 'info',
          caption: '班组去关门，注意等回报。',
          speaker: '消防员',
        }
      : {
          log: `已下达搜索指令：班组确认 ${count} 个扇区，等回报。`,
          tone: 'info',
          caption: '班组去搜索，注意等回报。',
          speaker: '消防员',
        };
  }
  if (reason === 'busy') {
    return { log: '班组正在执行其它指令，等回报后再下达。', tone: 'danger' };
  }
  if (reason === 'closed') {
    return { log: '202 门已经是关着的，班组无需再关。', tone: 'info' };
  }
  if (reason === 'door-closed') {
    return {
      log: '202 门关着，班组无法进入搜索；先开门再下达搜索指令。',
      tone: 'danger',
      receipt: '202 门关着，班组无法进入搜索。',
    };
  }
  if (reason === 'no-target') {
    return { log: '班组回报：没有未确认的扇区。', tone: 'info' };
  }
  return command === 'close'
    ? {
        log: '走廊烟量过高，班组无法靠近门口；先自己关门或等烟降下来。',
        tone: 'danger',
        caption: '班组回报：烟太大，到不了门口。',
        receipt: '烟太大，班组到不了门口。',
      }
    : {
        log: '走廊烟量过高，班组无法进入 202 搜索；先关门控烟。',
        tone: 'danger',
        caption: '班组回报：烟太大，无法进入搜索。',
        receipt: '烟太大，班组无法进入搜索。',
      };
}

/** 搜索完成后的回执：能确认的扇区与仍被遮挡的扇区分开说。 */
export function labCrewSearchReport(
  confirmed: string[],
  uncertain: string[]
): LabCrewMessage {
  const confirmedText = confirmed.length > 0 ? `已确认 ${confirmed.join('、')}` : '';
  const uncertainText = uncertain.length > 0 ? `${uncertain.join('、')}有敲击声，无法确认` : '';
  const text = [confirmedText, uncertainText].filter(Boolean).join('；') || '没有需要确认的扇区';
  return {
    log: `班组搜索回报：${text}。`,
    tone: uncertain.length > 0 ? 'danger' : 'ok',
    caption: `班组回报：${text}。`,
    receipt: `${text}。`,
  };
}

/** 关门指令完成后的回执。 */
export function labCrewCloseReport(alreadyClosed = false): LabCrewMessage {
  return alreadyClosed
    ? {
        log: '班组回报：202 门已经关着。',
        tone: 'info',
        caption: '班组回报：门已经关着。',
        receipt: '202 门已经关着，指令完成。',
      }
    : {
        log: '班组按指令关闭 202 门，切断烟流。',
        tone: 'ok',
        caption: '班组回报：202 门已关闭。',
        receipt: '202 门已关闭。',
      };
}

/** 班组是否在 202 门口（接应、关门、搜索或守门）；渲染层据此决定站姿位置。 */
export function labCrewAtDoor(state: LabCrewState): boolean {
  return (
    state.phase === 'relay' ||
    state.phase === 'closing' ||
    state.phase === 'searching' ||
    state.hold.active
  );
}

/** 验证接口用的守门证据快照；放在运行时，避免建筑主包重复拼装。 */
export function labHoldDebug(evidence: RescueLabEvidence, waiting: number) {  return {
    used: Boolean(evidence.crewHoldUsed),
    closedCount: evidence.crewHoldClosedCount ?? 0,
    closedSeconds: +(evidence.crewHoldClosedSeconds ?? 0).toFixed(2),
    reopenDelay: +(evidence.crewReopenDelay ?? 0).toFixed(2),
    waiting: +waiting.toFixed(2),
  };
}

/** 验证接口用的指令回执快照。 */
export function labOrdersDebug(evidence: RescueLabEvidence, receipt: string) {
  return {
    closeOrders: evidence.crewCloseOrders ?? 0,
    searches: evidence.crewSearches ?? 0,
    uncertain: [...(evidence.crewUncertain ?? [])],
    receipt,
  };
}

/** 班组搜索判定：遮挡处有隐藏且未救出的居民时，只能标记为“无法确认”。 */
export function labCrewSearchOutcome(
  sectors: Array<{ id: string; x: number; z: number; radius: number }>,
  residents: Array<{ x: number; z: number; hidden: boolean; dead: boolean; rescued: boolean }>
): { confirmed: string[]; uncertain: string[] } {
  const confirmed: string[] = [];
  const uncertain: string[] = [];
  for (const sector of sectors) {
    const blocked = residents.some(
      (item) =>
        item.hidden &&
        !item.dead &&
        !item.rescued &&
        Math.hypot(item.x - sector.x, item.z - sector.z) <= sector.radius
    );
    (blocked ? uncertain : confirmed).push(sector.id);
  }
  return { confirmed, uncertain };
}
