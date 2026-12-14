import type { Stance } from './stance';

export interface SmokeZone {
  roomId: string;
  label: string;
  /** 局部坐标中的训练通道；用于屏幕提示，不替代真实碰撞。 */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export const SMOKE_ZONES: SmokeZone[] = [
  { roomId: 'corridor-F1', label: '二层走廊', bounds: { minX: -3, maxX: 3, minZ: -3, maxZ: 3 } },
  { roomId: 'stair-F1', label: '二层楼梯间', bounds: { minX: -3, maxX: 0.2, minZ: -3, maxZ: 3 } },
  { roomId: 'stair-F0', label: '一层楼梯间', bounds: { minX: -3, maxX: 0.2, minZ: -3, maxZ: 3 } },
];

/** 超过该烟量才计入“冒烟路段”，避免起点低烟房间影响姿态比例。 */
export const SMOKE_TRAINING_THRESHOLD = 0.2;
/** 规范掌握：烟区移动时低姿比例至少 85%，直立累计不超过 1.5 秒。 */
export const LOW_STANCE_RATIO_TARGET = 0.85;
export const UPRIGHT_LIMIT_SECONDS = 1.5;

export interface SmokeTrainingRun {
  observed: boolean;
  observedSmoke: number;
  observedAt: number | null;
  smokeMovingSeconds: number;
  lowStanceSeconds: number;
  uprightSeconds: number;
}

export interface SmokeFrame {
  roomId: string;
  x: number;
  z: number;
  moving: boolean;
  stance: Stance;
  smoke: number;
  dt: number;
}

export interface SmokeTrainingResult {
  completed: boolean;
  mastered: boolean;
  score: number;
  lowStanceRatio: number;
  reasons: string[];
}

export function createSmokeTrainingRun(): SmokeTrainingRun {
  return {
    observed: false,
    observedSmoke: 0,
    observedAt: null,
    smokeMovingSeconds: 0,
    lowStanceSeconds: 0,
    uprightSeconds: 0,
  };
}

export function formatSmokeObservation(smoke: number): { level: string; advice: string } {
  if (smoke < 0.25) {
    return { level: '较轻，但仍应贴近地面', advice: '先确认楼梯口和退路，再压低身体快速通过。' };
  }
  if (smoke < 0.6) {
    return { level: '较浓，上层烟气明显', advice: '切换低姿或匍匐，缩短在烟中的停留；不要直立快跑。' };
  }
  return { level: '浓密，直视路线困难', advice: '优先退回安全房间待援；若必须通过，用匍匐并沿墙确认方向。' };
}

export function observeSmoke(run: SmokeTrainingRun, smoke: number, at: number): SmokeTrainingRun {
  return {
    ...run,
    observed: true,
    observedSmoke: Number.isFinite(smoke) ? smoke : run.observedSmoke,
    observedAt: Number.isFinite(at) ? at : run.observedAt,
  };
}

const LESSON_SMOKE_BASELINE: Record<string, number> = {
  'corridor-F1': 0.42,
  'stair-F1': 0.38,
  'stair-F0': 0.24,
};

/** 教学烟气尚未扩散到楼梯时保留可判断的烟量；真实场更高时以实测为准。 */
export function smokeTrainingRoomSmoke(roomId: string, measuredSmoke: number): number {
  const measured = Number.isFinite(measuredSmoke) ? Math.max(0, measuredSmoke) : 0;
  return Math.max(measured, LESSON_SMOKE_BASELINE[roomId] ?? 0);
}

export function isSmokeTrainingZone(roomId: string, smoke: number): boolean {
  return SMOKE_ZONES.some((zone) => zone.roomId === roomId) && smoke >= SMOKE_TRAINING_THRESHOLD;
}

export function recordSmokeFrame(run: SmokeTrainingRun, frame: SmokeFrame): SmokeTrainingRun {
  if (frame.dt <= 0 || !frame.moving || !isSmokeTrainingZone(frame.roomId, frame.smoke)) return run;
  const dt = frame.dt;
  const low = frame.stance === 'low' || frame.stance === 'crawl';
  return {
    ...run,
    smokeMovingSeconds: run.smokeMovingSeconds + dt,
    lowStanceSeconds: run.lowStanceSeconds + (low ? dt : 0),
    uprightSeconds: run.uprightSeconds + (low ? 0 : dt),
  };
}

export function smokeTrainingResult(run: SmokeTrainingRun, reachedExit: boolean): SmokeTrainingResult {
  const seconds = run.smokeMovingSeconds;
  const lowStanceRatio = seconds > 0 ? run.lowStanceSeconds / seconds : 0;
  const reasons: string[] = [];
  if (!reachedExit) reasons.push('尚未到达一层安全出口。');
  if (!run.observed) reasons.push('未先在楼梯口观察烟量。');
  if (seconds < 2) reasons.push('烟区移动样本不足，请实际穿过走廊和楼梯间。');
  if (lowStanceRatio < LOW_STANCE_RATIO_TARGET) reasons.push('烟区低姿通过比例不足 85%。');
  if (run.uprightSeconds > UPRIGHT_LIMIT_SECONDS) {
    reasons.push(`直立穿烟 ${run.uprightSeconds.toFixed(1)} 秒，过长；应及时压低身体。`);
  }
  const completed = reachedExit;
  const mastered = completed
    && run.observed
    && seconds >= 2
    && lowStanceRatio >= LOW_STANCE_RATIO_TARGET
    && run.uprightSeconds <= UPRIGHT_LIMIT_SECONDS;
  const score = Math.max(0, Math.round(
    100
    - (run.observed ? 0 : 20)
    - Math.max(0, (LOW_STANCE_RATIO_TARGET - lowStanceRatio) * 80)
    - Math.max(0, run.uprightSeconds - UPRIGHT_LIMIT_SECONDS) * 3
    - (reachedExit ? 0 : 30)
  ));
  return { completed, mastered, score, lowStanceRatio, reasons };
}
