/** 202 实验的局内反馈：只读真实居民/空气状态，不改模拟数值。 */

export type RescueLabResidentPhase =
  | 'rescued'
  | 'dead'
  | 'unconscious'
  | 'critical'
  | 'panic'
  | 'escorted'
  | 'hidden'
  | 'stable';

export interface RescueLabFeedbackResident {
  id: string;
  health: number;
  panic: number;
  dead: boolean;
  rescued: boolean;
  escorted: boolean;
  hidden: boolean;
  /** 隐藏者进入 2m 搜索范围后，可按已发现居民称呼。 */
  discovered?: boolean;
  mood?: string;
  displayName?: string;
}

export type RescueLabWarningTone = 'info' | 'warn' | 'danger';

export interface RescueLabWarning {
  tone: RescueLabWarningTone;
  text: string;
}

export interface RescueLabFeedbackEvent extends RescueLabWarning {
  key: string;
  sound: 'knock' | 'alarm';
}

export interface RescueLabFeedbackState {
  air: number;
  residents: Record<string, RescueLabResidentPhase>;
}

export const LAB_AIR_WARNING = 0.28;
export const LAB_AIR_CRITICAL = 0.12;
const CRITICAL_HEALTH = 0.35;

export function rescueLabResidentPhase(
  resident: RescueLabFeedbackResident
): RescueLabResidentPhase {
  if (resident.rescued) return 'rescued';
  if (resident.dead) return 'dead';
  if (resident.health <= 0 || resident.mood === 'unconscious') return 'unconscious';
  if (resident.escorted) return 'escorted';
  if (resident.health <= CRITICAL_HEALTH) return 'critical';
  if (resident.hidden) return 'hidden';
  if (resident.panic > 0.4 || resident.mood === 'panic') return 'panic';
  return 'stable';
}

export function rescueLabResidentStatus(resident: RescueLabFeedbackResident): {
  phase: RescueLabResidentPhase;
  label: string;
  tone: RescueLabWarningTone | 'good';
} {
  const phase = rescueLabResidentPhase(resident);
  if (phase === 'rescued') return { phase, label: '已交接', tone: 'good' };
  if (phase === 'dead') return { phase, label: '已无生命迹象', tone: 'danger' };
  if (phase === 'unconscious') return { phase, label: '昏迷 · 只能背', tone: 'danger' };
  if (phase === 'critical') return { phase, label: '危重 · 尽快处理', tone: 'danger' };
  if (phase === 'escorted') return { phase, label: '已带出 · 待交接', tone: 'warn' };
  if (phase === 'hidden') {
    return {
      phase,
      label: resident.panic > 0.4 || resident.mood === 'panic' ? '躲藏 · 有动静' : '躲藏 · 待确认',
      tone: 'warn',
    };
  }
  if (phase === 'panic') return { phase, label: '恐慌 · 等待中', tone: 'warn' };
  return { phase, label: '平静 · 等待中', tone: 'info' };
}

const nameOf = (resident: RescueLabFeedbackResident): string =>
  resident.hidden && !resident.discovered ? '未确认位置的居民' : resident.displayName ?? resident.id;

function airWarning(air: number): RescueLabWarning | null {
  const percent = Math.round(air * 100);
  if (air <= 0) return { tone: 'danger', text: '空呼耗尽，防护失效；立即改变行动或回到较早节点。' };
  if (air <= LAB_AIR_CRITICAL) {
    return { tone: 'danger', text: `空气约剩 ${percent}%。带人返程更慢，停止非必要搜索，优先到门口。` };
  }
  if (air <= LAB_AIR_WARNING) {
    return { tone: 'warn', text: `空气约剩 ${percent}%，低于 28%。预留牵引、背负和返回门口的时间。` };
  }
  return null;
}

/** 引导卡只呈现当前最需要行动的一条；空气由 HUD 持续显示百分比。 */
export function rescueLabCurrentWarning(
  residents: readonly RescueLabFeedbackResident[],
  air: number
): RescueLabWarning | null {
  const waiting = residents.filter((resident) => !resident.rescued);
  const phaseOf = (phase: RescueLabResidentPhase) =>
    waiting.find((resident) => rescueLabResidentPhase(resident) === phase);
  const unconscious = phaseOf('unconscious');
  if (unconscious) {
    return { tone: 'danger', text: `${nameOf(unconscious)}已昏迷，只能背负；尽快到门口交接。` };
  }
  const critical = phaseOf('critical');
  if (critical) {
    return { tone: 'danger', text: `${nameOf(critical)}伤势危重，继续等待可能失去生命；立即决定救援顺序。` };
  }
  const lowAir = airWarning(air);
  if (lowAir && air <= LAB_AIR_CRITICAL) return lowAir;

  const dead = waiting.find((resident) => resident.dead);
  if (dead) {
    return { tone: 'danger', text: `${nameOf(dead)}已无生命迹象。可先救其他人，或回到较早节点改变顺序。` };
  }
  if (lowAir) return lowAir;

  const panicked = phaseOf('panic');
  if (panicked) {
    return { tone: 'warn', text: `${nameOf(panicked)}恐慌加剧；等待和重复搜索仍在消耗救援窗口。` };
  }
  return null;
}

export function createRescueLabFeedbackState(
  air: number,
  residents: readonly RescueLabFeedbackResident[]
): RescueLabFeedbackState {
  return {
    air,
    residents: Object.fromEntries(
      residents.map((resident) => [resident.id, rescueLabResidentPhase(resident)])
    ),
  };
}

/** 只在状态首次恶化时产生事件；null 基线用于回溯后避免补发旧警报。 */
export function diffRescueLabFeedback(
  previous: RescueLabFeedbackState | null,
  air: number,
  residents: readonly RescueLabFeedbackResident[]
): { state: RescueLabFeedbackState; events: RescueLabFeedbackEvent[] } {
  const state = createRescueLabFeedbackState(air, residents);
  const events: RescueLabFeedbackEvent[] = [];
  if (!previous) return { state, events };

  if (previous.air > LAB_AIR_WARNING && air <= LAB_AIR_WARNING) {
    events.push({ key: 'air-28', tone: 'warn', sound: 'alarm', text: '空呼低于 28%，预留带人返程时间。' });
  }
  if (previous.air > LAB_AIR_CRITICAL && air <= LAB_AIR_CRITICAL) {
    events.push({ key: 'air-12', tone: 'danger', sound: 'alarm', text: '空呼低于 12%，停止非必要搜索。' });
  }
  if (previous.air > 0 && air <= 0) {
    events.push({ key: 'air-empty', tone: 'danger', sound: 'alarm', text: '空呼耗尽，防护开始失效。' });
  }

  for (const resident of residents) {
    if (resident.rescued) continue;
    const phase = rescueLabResidentPhase(resident);
    const oldPhase = previous.residents[resident.id];
    if (phase === oldPhase) continue;
    const name = nameOf(resident);
    const event = (suffix: string, text: string): void => {
      events.push({ key: `${resident.id}:${suffix}`, tone: 'danger', sound: 'knock', text });
    };
    if (phase === 'critical') event('critical', `${name}伤势危重，继续等待可能失去生命。`);
    else if (phase === 'unconscious') event('unconscious', `${name}已昏迷，只能背负。`);
    else if (phase === 'dead') event('dead', `${name}已无生命迹象，可回到较早节点改变顺序。`);
  }
  return { state, events };
}
