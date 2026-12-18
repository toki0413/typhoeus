/** 202 救援实验：目标、结局与复盘均来自本局真实状态。 */

import { labCoverageReview, labSectorCoverage } from './rescueLabSectors';
import { labDoorReview, type LabDoorState } from './rescueLabDoor';
import { labFlowReview } from './rescueLabFlow';
import { labRadioReview } from './rescueLabRadio';
import { labCrewHoldReview, labCrewOrderReview } from './rescueLabCrew';
import { labMisconceptions, labSkills, type LabSkill } from './rescueLabCompetency';
import { labVariantById, labVariantReview } from './rescueLabVariant';
import { labProcessScore, labScoreReview, type LabProcessScore } from './rescueLabScore';

export interface RescueLabResident {
  id: string;
  health: number;
  dead: boolean;
  rescued: boolean;
  escorted: boolean;
  hidden: boolean;
}

export interface RescueLabEvidence {
  doorOpened: boolean;
  lowStanceSeconds: number;
  searchCount: number;
  /** 已覆盖的扇区 id；缺省时回退到 searchCount 的旧文案。 */
  searchedSectors?: string[];
  /** 开门瞬间的门板状态与回燃结果；旧检查点没有这些字段。 */
  doorRiskAtOpen?: number;
  doorTempAtOpen?: number;
  doorWetAtOpen?: number;
  doorCooledSeconds?: number;
  doorBackdraftPending?: boolean;
  backdraft?: boolean;
  /** 门控烟流：开门累计时长、关门次数与走廊烟量峰值。 */
  doorOpenSeconds?: number;
  doorClosedCount?: number;
  corridorSmokePeak?: number;
  /** 本局收到的无线电报告条数。 */
  radioHeard?: number;
  /** 班组在门口接手的居民数。 */
  crewHandoffs?: number;
  /** 班组守门：是否下达过、按烟量关门次数、门内关闭时长与回门冷却等待。 */
  crewHoldUsed?: boolean;
  crewHoldClosedCount?: number;
  crewHoldClosedSeconds?: number;
  crewReopenDelay?: number;
  /** 班组指令：按指令完成的关门/搜索次数，以及班组无法确认的盲区。 */
  crewCloseOrders?: number;
  crewSearches?: number;
  crewUncertain?: string[];
  /** 本局变式 id；旧检查点或旧链接没有这个字段。 */
  labVariant?: string;
  firstConfirmAt: number | null;
  secondConfirmAt: number | null;
}

export interface RescueLabInput {
  elapsed: number;
  air: number;
  downed: boolean;
  residents: RescueLabResident[];
  evidence: RescueLabEvidence;
}

export type RescueLabStatus = 'playing' | 'complete' | 'partial' | 'failed';

export interface RescueLabReviewItem {
  title: string;
  body: string;
  tone: 'good' | 'warn' | 'danger' | 'info';
}

export interface RescueLabResult {
  status: RescueLabStatus;
  title: string;
  summary: string;
  rescued: number;
  lost: number;
  waiting: number;
  review: RescueLabReviewItem[];
  /** 能力画像：本局证据对应到的能力状态。 */
  competencies: LabSkill[];
  /** 过程分：只按本局动作与证据计算。 */
  score: LabProcessScore;
}

export function evaluateRescueLab(input: RescueLabInput): RescueLabResult {
  const residents = input.residents;
  const rescued = residents.filter((item) => item.rescued).length;
  const lost = residents.filter((item) => item.dead && !item.rescued).length;
  const waiting = residents.length - rescued - lost;
  const review = buildReview(input, rescued);
  const competencies = labSkills(input.evidence);
  const score = labProcessScore(input.evidence);

  if (input.downed) {
    return {
      status: 'failed',
      title: '烟热或空呼耗尽，你失去了行动能力',
      summary: '烟热累积或空呼耗尽让行动中断。回到开门前，重新安排姿态、搜索和救援顺序。',
      rescued,
      lost,
      waiting,
      review,
      competencies,
      score,
    };
  }
  if (residents.length > 0 && rescued === residents.length) {
    return {
      status: 'complete',
      title: '两名居民已在门口完成交接',
      summary: `用时 ${Math.round(input.elapsed)} 秒，剩余空气 ${Math.round(input.air * 100)}%。这不是唯一解法，看看哪个决定还能改变结果。`,
      rescued,
      lost,
      waiting,
      review,
      competencies,
      score,
    };
  }
  if (residents.length > 0 && lost === residents.length) {
    return {
      status: 'failed',
      title: '两名居民都没能活着离开',
      summary: '等待、搜索和救援方式都会占用时间。回到第一次救援前，尝试调整搜索顺序或立即带离。',
      rescued,
      lost,
      waiting,
      review,
      competencies,
      score,
    };
  }
  if (waiting === 0 && lost > 0) {
    return {
      status: 'partial',
      title: `${rescued} 人获救，${lost} 人失去生命迹象`,
      summary: '本局已经结束。结果来自每一次等待、搜索和撤离选择，而不是最后一次评分。',
      rescued,
      lost,
      waiting,
      review,
      competencies,
      score,
    };
  }
  return {
    status: 'playing',
    title: '',
    summary: '',
    rescued,
    lost,
    waiting,
    review,
    competencies,
    score,
  };
}

function buildReview(input: RescueLabInput, rescued: number): RescueLabReviewItem[] {
  const items: RescueLabReviewItem[] = [];
  const lowStanceSeconds = input.evidence.lowStanceSeconds;
  const airPercent = Math.round(input.air * 100);
  items.push({
    title: `空气：剩余 ${airPercent}%`,
    body: input.air < 0.28
      ? '返程和带人移动都需要空气。低于约 28% 才开始撤离，会压缩搜索与纠正错误的余量；下次在进入前先估算停留时间。'
      : '你保留了较充足的空气余量。空呼消耗随移动增加，牵引或背负又会降低速度，因此“还剩多少”必须和返程所需时间一起判断。',
    tone: input.air < 0.28 ? 'danger' : 'good',
  });

  items.push({
    title: `低姿通过：${Math.round(lowStanceSeconds)} 秒`,
    body: lowStanceSeconds >= 3
      ? '你在低姿或匍匐状态停留了一段时间。贴近地面能减少烟气暴露，但移动更慢；应结合烟层高度、能见度和撤离距离选择姿态，而不是全程保持同一姿势。'
      : '本局很少使用低姿。高温和有毒烟气常聚集在上层空间，直立移动会增加暴露；进入浓烟或视线下降区域时，应主动降低重心并观察地面通道。',
    tone: lowStanceSeconds >= 3 ? 'good' : 'warn',
  });

  if (input.evidence.searchedSectors) {
    items.push(labCoverageReview(labSectorCoverage(input.evidence.searchedSectors)));
  } else if (input.evidence.searchCount === 0) {
    items.push({
      title: '搜索：没有完成角落排查',
      body: '未排查柜侧、桌下和卫生间等位置时，不能根据第一眼判断屋内无人。呼救声、敲击声和居民回应可以缩小范围；标记已查区域能避免重复搜索。',
      tone: 'warn',
    });
  } else {
    items.push({
      title: `搜索：完成 ${input.evidence.searchCount} 个观察点`,
      body: '你通过靠近和观察排除了部分盲区。真实搜救中还要区分“看过”和“确认无人”，并把未查区域、居民位置和撤离路线及时报告给后续队员。',
      tone: 'info',
    });
  }

  // 误区放在门控与烟流解释之前：先点出可避免的动作，再给事实依据。
  for (const item of labMisconceptions(input.evidence)) {
    items.push({ title: item.title, body: item.body, tone: item.tone });
  }

  if (input.evidence.doorOpened && input.evidence.doorRiskAtOpen !== undefined) {
    items.push(
      labDoorReview({
        backdraft: Boolean(input.evidence.backdraft),
        tempAtOpen: input.evidence.doorTempAtOpen ?? 0,
        wetAtOpen: input.evidence.doorWetAtOpen ?? 0,
        cooledSeconds: input.evidence.doorCooledSeconds ?? 0,
      })
    );
  }

  if (input.evidence.doorOpened && input.evidence.corridorSmokePeak !== undefined) {
    items.push(
      labFlowReview({
        peak: input.evidence.corridorSmokePeak,
        openSeconds: input.evidence.doorOpenSeconds ?? 0,
        closedCount: input.evidence.doorClosedCount ?? 0,
      })
    );
  }

  if (input.evidence.radioHeard !== undefined) {
    items.push(
      labRadioReview({
        heard: input.evidence.radioHeard,
        actedOnSmoke: (input.evidence.doorClosedCount ?? 0) > 0,
        backdraft: Boolean(input.evidence.backdraft),
      })
    );
  }

  if (input.evidence.crewHoldUsed) {
    items.push(
      labCrewHoldReview({
        closedCount: input.evidence.crewHoldClosedCount ?? 0,
        closedSeconds: input.evidence.crewHoldClosedSeconds ?? 0,
        reopenDelay: input.evidence.crewReopenDelay ?? 0,
      })
    );
  }

  const crewOrders = labCrewOrderReview({
    closeOrders: input.evidence.crewCloseOrders ?? 0,
    searches: input.evidence.crewSearches ?? 0,
    uncertain: input.evidence.crewUncertain ?? [],
  });
  if (crewOrders) items.push(crewOrders);

  if (rescued > 0) {
    const intervals = [input.evidence.firstConfirmAt, input.evidence.secondConfirmAt]
      .filter((value): value is number => Number.isFinite(value));
    const span = intervals.length === 2 ? Math.max(0, intervals[1]! - intervals[0]!) : null;
    items.push({
      title: span === null ? '救援：完成一次门口交接' : `救援：两次交接相隔 ${Math.round(span)} 秒`,
      body: '牵引适合仍能配合行走的人，昏迷或失去行动能力者需要背负。带人会降低移动速度，因此先救谁、是否等待支援、何时撤出，都要把第二名居民的等待时间计算在内。',
      tone: 'info',
    });
  }

  const variant = labVariantById(input.evidence.labVariant);
  if (variant) items.push(labVariantReview(variant));

  items.push(labScoreReview(labProcessScore(input.evidence)));

  return items;
}

export function rescueLabGuidance(
  roomId: string,
  residents: RescueLabResident[],
  evidence: RescueLabEvidence,
  door?: LabDoorState | null,
  corridorSmoke?: number
): string {
  if (
    corridorSmoke !== undefined &&
    corridorSmoke >= 0.4 &&
    (roomId === 'room-202-F1' || roomId === 'corridor-F1')
  ) {
    return roomId === 'room-202-F1'
      ? `走廊烟量 ${Math.round(corridorSmoke * 100)}%：继续开门搜索会把烟送进出路。到门边按 Q 关门控烟，再决定是否继续。`
      : `走廊烟量 ${Math.round(corridorSmoke * 100)}%，撤离路线受影响。到 202 门边按 Q 关门控烟。`;
  }
  if (roomId === 'corridor-F1' && !evidence.doorOpened) {
    if (door?.level === 'hot') {
      return '门板烫手、门缝向内吸风：直接开门可能回燃。按 2 换水枪，对着门板按住 F 冷却约 1 秒，再侧身低姿开门。';
    }
    if (door?.level === 'warm') {
      return '202 房门就在前方，门板已经温热。条件允许先用 2 号水枪打湿门板，再低姿侧身开门；确认准备后再进入。';
    }
    return '202 房门就在前方。门后情况未知，开门会带进烟气；确认准备后再进入，门后可能有人。';
  }
  if (roomId !== 'room-202-F1') return '保持低姿，沿现场路线接近 202。';
  const escorted = residents.find((item) => item.escorted && !item.rescued);
  if (escorted) return '已带出一人：回到房间门口完成交接，再决定是否返回寻找另一人。';
  const hidden = residents.some((item) => item.hidden && !item.rescued && !item.dead);
  if (hidden) return '屋内仍有未确认的位置。循着敲击声和呼救方向，靠近柜侧、桌下搜索；不要把“没看见”当成“没有人”。';
  if (residents.some((item) => !item.rescued && !item.dead)) {
    return evidence.firstConfirmAt === null
      ? '发现居民：能配合者可牵引，昏迷者只能背负。带向门口完成交接。'
      : '一人已交接。根据空气、烟热和另一名居民的状态，决定立即返回还是先撤离。';
  }
  const coverage = evidence.searchedSectors ? labSectorCoverage(evidence.searchedSectors) : null;
  if (coverage && coverage.missed.length > 0) {
    return `还有 ${coverage.missed.length} 个扇区未确认（${coverage.missed
      .map((sector) => sector.blind)
      .join('、')}）。带着已知的人撤离，还是继续搜完，由你判断。`;
  }
  return '确认现场已无等待者，准备在门口完成交接。';
}
