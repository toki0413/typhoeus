/** 202 实验的检查点快照、右侧引导与独立结局层。 */

import type { ActorState } from '../sim/spatial/actor';
import type { CrowdState } from '../sim/agents/crowd';
import type { DirectorState } from '../sim/events/director';
import type { CarryLoadout } from '../sim/interaction/tools';
import type { ScenarioDefinition } from '../sim/spatial/scene';
import type { SearchProgress } from './sceneActions';
import type { RescueLabEvidence, RescueLabResult } from './rescueLab';
import type { RescueLabWarning } from './rescueLabFeedback';
import { LAB_SECTORS, labSectorCoverage } from './rescueLabSectors';
import type { LabRadioState } from './rescueLabRadio';
import type { LabCrewState } from './rescueLabCrew';
import { labDecisionChain } from './rescueLabDebrief';
import { labVariantById, labVariantProgress, recordLabVariantDone } from './rescueLabVariant';

export type RescueLabCheckpointKind = 'door' | 'firstRescue' | 'secondRescue';

export interface RescueLabSearchState {
  searchedPointIds: string[];
  /** 保存中断时的进度；恢复入口会按设计清空当前持续搜索。 */
  progress: SearchProgress | null;
}

export interface RescueLabCheckpoint {
  version: 1;
  kind: RescueLabCheckpointKind;
  def: ScenarioDefinition;
  director: DirectorState;
  /** 固定风向日程游标，恢复后不会漏触发或重复触发。 */
  windCursor: number;
  actor: ActorState;
  crowd: CrowdState;
  openedLinks: string[];
  currentRoom: string;
  position: { x: number; z: number };
  elapsed: number;
  evidence: RescueLabEvidence;
  loadout: CarryLoadout;
  usedPropIds: string[];
  walkedLinkIds: string[];
  search: RescueLabSearchState;
  /** 无线电去重与冷却；旧检查点缺省时按空状态恢复。 */
  radio?: LabRadioState;
  /** 班组接应状态；旧检查点缺省时回到待命。 */
  crew?: LabCrewState;
}

export type RescueLabCheckpoints = Record<RescueLabCheckpointKind, RescueLabCheckpoint | null>;
export type RescueLabCheckpointInput = Omit<RescueLabCheckpoint, 'version' | 'kind'>;

export function emptyRescueLabCheckpoints(): RescueLabCheckpoints {
  return { door: null, firstRescue: null, secondRescue: null };
}

/** door 由开局快照保证始终可用；其余节点建立后才可点击。 */
export function canRestoreRescueLabCheckpoint(
  checkpoints: RescueLabCheckpoints,
  kind: RescueLabCheckpointKind
): boolean {
  return kind === 'door' || checkpoints[kind] !== null;
}

/**
 * 回溯会放弃当前分支上更晚的节点。否则“第二次救援前”可能恢复到
 * 上一条时间线里的居民、空气和门状态；当前恢复的节点本身保留，便于反复比较。
 */
export function checkpointsAfterRescueLabRestore(
  checkpoints: RescueLabCheckpoints,
  kind: RescueLabCheckpointKind
): RescueLabCheckpoints {
  if (kind === 'door') return { ...checkpoints, firstRescue: null, secondRescue: null };
  if (kind === 'firstRescue') return { ...checkpoints, secondRescue: null };
  return checkpoints;
}

/** 在动作发生前拍快照；调用方决定提交到哪个节点。 */
export function createRescueLabCheckpoint(
  kind: RescueLabCheckpointKind,
  input: RescueLabCheckpointInput
): RescueLabCheckpoint {
  return { version: 1, kind, ...structuredClone(input) };
}

export interface RescueLabPanelOptions {
  residentList: HTMLElement;
  onRestore: (kind: RescueLabCheckpointKind) => void;
  onRestart: () => void;
  /** 把门口已带出的居民交给班组。 */
  onCrewOrder?: () => void;
  /** 切换班组守门（烟高自动关门）。 */
  onCrewHold?: () => void;
  /** 指令：班组去关 202 门。 */
  onCrewClose?: () => void;
  /** 指令：班组搜索未确认的扇区。 */
  onCrewSearch?: () => void;
  /** 换一个变式局面重开。 */
  onVariantRestart?: () => void;
}

export interface RescueLabPanelUpdate {
  guidance: string;
  warning?: RescueLabWarning | null;
  /** 搜索覆盖摘要；未查扇区会直接点名。 */
  coverage?: string;
  /** 202 门板状态；只在走廊且未开门时显示。 */
  door?: string;
  doorTone?: 'safe' | 'warm' | 'hot';
  /** 走廊烟量与关门控烟提示。 */
  flow?: string;
  flowTone?: 'safe' | 'warn' | 'danger';
  /** 最近一条无线电；没有新消息时保留上一条。 */
  radio?: string;
  radioTone?: 'info' | 'warn' | 'danger';
  /** 班组状态；接应按钮只在门口可下达时出现。 */
  crew?: string;
  crewOrder?: boolean;
  crewOrderLabel?: string;
  /** 班组守门按钮：接应进行中不可切换。 */
  crewHold?: string;
  crewHoldActive?: boolean;
  crewHoldAvailable?: boolean;
  /** 班组指令按钮：班组忙碌时隐藏，避免打断当前任务。 */
  crewCloseAvailable?: boolean;
  crewSearchAvailable?: boolean;
  /** 本局变式标签；没有变式信息时不显示。 */
  variant?: string;
}

/** 复盘平面图上的居民位置；state 决定颜色。 */
export interface RescueLabMapMark {
  x: number;
  z: number;
  state: 'rescued' | 'lost' | 'waiting';
  label: string;
}

export interface RescueLabPanelApi {
  update: (state: RescueLabPanelUpdate) => void;
  showResult: (
    result: RescueLabResult,
    evidence: RescueLabEvidence,
    elapsed: number,
    air: number,
    checkpoints: RescueLabCheckpoints,
    marks?: RescueLabMapMark[]
  ) => void;
  hideResult: () => void;
}

const STYLE_ID = 'rescue-lab-panel-style';

function ensureStyles(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    body.rescue-lab-mode .panel-tabs,
    body.rescue-lab-mode [data-panel="objectives"],
    body.rescue-lab-mode [data-panel="tools"],
    body.rescue-lab-mode [data-panel="routes"] > h2,
    body.rescue-lab-mode #routes,
    body.rescue-lab-mode .flow-help,
    body.rescue-lab-mode #zones,
    body.rescue-lab-mode #hint,
    body.rescue-lab-mode #save-btn,
    body.rescue-lab-mode #continue-btn,
    body.rescue-lab-mode #daily-link,
    body.rescue-lab-mode #single-link,
    body.rescue-lab-mode #mission-select,
    body.rescue-lab-mode #layout-select,
    body.rescue-lab-mode #rescue-lab-entry,
    body.rescue-lab-mode .hud-field:has(#mission-select),
    body.rescue-lab-mode .hud-field:has(#layout-select),
    body.rescue-lab-mode #hud-wind,
    body.rescue-lab-mode .telemetry > div:has(#hud-wind),
    body.rescue-lab-mode #routes-panel .mission-summary,
    body.rescue-lab-mode #routes-panel .telemetry,
    body.rescue-lab-mode #routes-panel .actions,
    body.rescue-lab-mode #routes-panel .scene-link { display: none !important; }
    body.rescue-lab-mode #lesson-actions { display: grid; gap: 9px; }
    .rescue-lab-topline { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 5px; }
    .rescue-lab-topline > span { color: #7f8790; white-space: nowrap; font: 10px/1.3 var(--mono, monospace); letter-spacing: .08em; }
    .rescue-lab-topline .rescue-lab-restart { width: auto; min-width: 82px; min-height: 30px; flex: 0 0 auto; padding: 4px 9px; text-align: center; border: 1px solid #303842; border-radius: 7px; background: transparent; color: #aeb6bf; font: 10px/1.2 var(--sans, sans-serif); cursor: pointer; }
    .rescue-lab-restart:hover { border-color: #e5b567; color: #e5b567; }
    .rescue-lab-guide { margin: 0; color: var(--accent, #e5b567); font: 12px/1.65 var(--sans, sans-serif); }
    .rescue-lab-variant { margin: 4px 0 0; color: #8f99a3; font: 10px/1.4 var(--mono, monospace); }
    .rescue-lab-variant[hidden] { display: none; }
    .rescue-lab-coverage { margin: 4px 0 0; color: #98a1aa; font: 10px/1.45 var(--mono, monospace); }
    .rescue-lab-coverage[hidden] { display: none; }
    .rescue-lab-door { margin: 4px 0 0; color: #98a1aa; font: 10px/1.45 var(--mono, monospace); }
    .rescue-lab-door[hidden] { display: none; }
    .rescue-lab-door[data-tone="warm"] { color: #e5b567; }
    .rescue-lab-door[data-tone="hot"] { color: #f0a08c; }
    .rescue-lab-flow { margin: 4px 0 0; color: #98a1aa; font: 10px/1.45 var(--mono, monospace); }
    .rescue-lab-flow[hidden] { display: none; }
    .rescue-lab-flow[data-tone="warn"] { color: #e5b567; }
    .rescue-lab-flow[data-tone="danger"] { color: #f0a08c; }
    .rescue-lab-radio { margin: 4px 0 0; padding: 4px 7px; border-left: 2px solid #72a7d8; border-radius: 4px; background: rgba(114,167,216,.07); color: #b9cbd9; font: 10px/1.5 var(--mono, monospace); }
    .rescue-lab-radio[hidden] { display: none; }
    .rescue-lab-radio[data-tone="warn"] { border-left-color: #e5b567; color: #efd39b; background: rgba(229,181,103,.07); }
    .rescue-lab-radio[data-tone="danger"] { border-left-color: #e06a4a; color: #f2c0b2; background: rgba(224,106,74,.08); }
    .rescue-lab-crew { margin: 4px 0 0; color: #8f99a3; font: 10px/1.45 var(--mono, monospace); }
    .rescue-lab-crew[hidden] { display: none; }
    .rescue-lab-crew-order { width: 100%; margin: 7px 0 2px; padding: 8px 10px; border: 1px solid #72a7d8; border-radius: 8px; background: rgba(114,167,216,.08); color: #bcd5eb; font: 12px/1.3 var(--sans, sans-serif); cursor: pointer; }
    .rescue-lab-crew-order[hidden] { display: none; }
    .rescue-lab-crew-order:disabled { opacity: .4; cursor: default; }
    .rescue-lab-crew-order.active { border-color: #6fbf9a; color: #a9dcc4; background: rgba(111,191,154,.08); }
    .rescue-lab-crew-row { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; margin: 7px 0 2px; }
    .rescue-lab-crew-row[hidden] { display: none; }
    .rescue-lab-crew-row .rescue-lab-crew-order { width: 100%; margin: 0; }
    body.rescue-lab-mode.lab-smoke-warn::after,
    body.rescue-lab-mode.lab-smoke-heavy::after { content: ''; position: fixed; inset: 0; z-index: 2; pointer-events: none; }
    body.rescue-lab-mode.lab-smoke-warn::after { background: radial-gradient(ellipse at center, rgba(18,20,22,0) 45%, rgba(18,20,22,.34) 100%); }
    body.rescue-lab-mode.lab-smoke-heavy::after { background: radial-gradient(ellipse at center, rgba(18,20,22,.06) 30%, rgba(18,20,22,.62) 100%); }
    .rescue-lab-map { display: block; width: 100%; max-width: 330px; height: auto; margin: 10px auto 0; border-radius: 8px; background: rgba(255,255,255,.02); }
    .rescue-lab-map-legend { display: flex; justify-content: center; gap: 12px; margin: 6px 0 2px; color: #8f99a3; font: 10px/1.3 var(--sans, sans-serif); }
    .rescue-lab-map-legend i { display: inline-block; width: 7px; height: 7px; margin-right: 4px; border-radius: 50%; vertical-align: middle; }
    .rescue-lab-map-legend .ok i { background: #6fbf9a; }
    .rescue-lab-map-legend .bad i { background: #c8563f; }
    .rescue-lab-map-legend .who i { background: #e5b567; }
    .rescue-lab-warning { display: none; margin: 7px 0 0; padding: 7px 9px; border-left: 2px solid #e5b567; border-radius: 5px; background: rgba(229,181,103,.08); color: #efd39b; font: 12px/1.55 var(--sans, sans-serif); }
    .rescue-lab-warning.show { display: block; }
    .rescue-lab-warning.danger { border-left-color: #e06a4a; background: rgba(224,106,74,.1); color: #f2c0b2; }
    .rescue-lab-warning.info { border-left-color: #72a7d8; color: #bcd5eb; }
    #residents .resident-meta[data-tone="danger"] { color: #f0a08c; }
    #residents .resident-meta[data-tone="warn"] { color: #e5b567; }
    #residents .resident-meta[data-tone="good"] { color: #8bd0ac; }
    .rescue-lab-checkpoints { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px; }
    .rescue-lab-checkpoints button { min-width: 0; padding: 7px 5px; border: 1px solid var(--panel-border, #303842); border-radius: 7px; background: rgba(255,255,255,.035); color: var(--ink, #e9e4da); font: 10px/1.35 var(--sans, sans-serif); cursor: pointer; }
    .rescue-lab-checkpoints button:disabled { opacity: .38; cursor: default; }
    .rescue-lab-checkpoints button:not(:disabled):hover { border-color: var(--accent, #e5b567); color: var(--accent, #e5b567); }
    #rescue-lab-outcome { position: fixed; inset: 0; z-index: 20; display: grid; place-items: center; padding: 18px; background: rgba(5,7,9,.78); backdrop-filter: blur(6px); }
    #rescue-lab-outcome[hidden] { display: none !important; }
    #rescue-lab-outcome .rescue-lab-card { width: min(590px, 94vw); max-height: 90vh; overflow-y: auto; padding: 22px 24px; border: 1px solid rgba(229,181,103,.38); border-radius: 16px; background: #11171d; color: #e9e4da; box-shadow: 0 24px 80px rgba(0,0,0,.5); }
    #rescue-lab-outcome h2 { margin: 5px 0 8px; font-size: 21px; line-height: 1.35; }
    #rescue-lab-outcome .rescue-lab-kicker { margin: 0; color: #e5b567; font: 11px/1.4 monospace; letter-spacing: .08em; }
    #rescue-lab-outcome .rescue-lab-summary { margin: 0 0 10px; color: #aeb6bf; font: 13px/1.7 sans-serif; }
    #rescue-lab-outcome .rescue-lab-stats { margin: 0 0 15px; padding: 9px 11px; border: 1px solid #303842; border-radius: 9px; color: #e5b567; font: 12px/1.6 monospace; }
    #rescue-lab-outcome .rescue-lab-chain { display: flex; flex-wrap: wrap; gap: 5px; margin: 0 0 12px; }
    #rescue-lab-outcome .rescue-lab-chain span { padding: 3px 7px; border: 1px solid #3a444e; border-radius: 999px; color: #8f99a3; font: 10px/1.3 var(--sans, sans-serif); }
    #rescue-lab-outcome .rescue-lab-chain span[data-state="done"] { border-color: #6fbf9a; color: #a9dcc4; background: rgba(111,191,154,.08); }
    #rescue-lab-outcome .rescue-lab-chain span[data-state="missed"] { border-color: #c8563f; color: #f0a08c; background: rgba(200,86,63,.08); }
    #rescue-lab-outcome .rescue-lab-skills { display: grid; gap: 6px; margin: 0 0 12px; }    #rescue-lab-outcome .rescue-lab-skills-head { margin: 0; color: #7f8790; font: 10px/1.3 var(--mono, monospace); letter-spacing: .06em; }
    #rescue-lab-outcome .rescue-lab-skill { display: grid; grid-template-columns: auto 1fr; gap: 2px 8px; padding: 7px 9px; border: 1px solid #303842; border-radius: 8px; }
    #rescue-lab-outcome .rescue-lab-skill b { color: #d9e2ea; font: 11px/1.4 var(--sans, sans-serif); font-weight: 600; }
    #rescue-lab-outcome .rescue-lab-skill em { justify-self: end; color: #8f99a3; font: 10px/1.4 var(--sans, sans-serif); font-style: normal; }
    #rescue-lab-outcome .rescue-lab-skill small { grid-column: 1 / -1; color: #98a1aa; font: 10px/1.45 var(--sans, sans-serif); }
    #rescue-lab-outcome .rescue-lab-skill[data-status="mastered"] { border-color: rgba(111,191,154,.45); }
    #rescue-lab-outcome .rescue-lab-skill[data-status="mastered"] em { color: #a9dcc4; }
    #rescue-lab-outcome .rescue-lab-skill[data-status="risky"] { border-color: rgba(229,181,103,.45); }
    #rescue-lab-outcome .rescue-lab-skill[data-status="risky"] em { color: #efd39b; }
    #rescue-lab-outcome .rescue-lab-variant-progress { margin: 0 0 12px; color: #8f99a3; font: 10px/1.4 var(--mono, monospace); }
    #rescue-lab-outcome .rescue-lab-model { margin: 0 0 12px; padding: 8px 10px; border: 1px solid #303842; border-radius: 9px; color: #98a1aa; font: 10px/1.55 var(--sans, sans-serif); }
    #rescue-lab-outcome .rescue-lab-model summary { cursor: pointer; color: #b9cbd9; }
    #rescue-lab-outcome .rescue-lab-model ul { display: grid; gap: 4px; margin: 6px 0 0; padding-left: 16px; }
    #rescue-lab-outcome ol { display: grid; gap: 9px; margin: 0 0 18px; padding: 0; list-style: none; text-align: left; }
    #rescue-lab-outcome li { padding: 9px 11px; border-left: 2px solid #65717d; background: rgba(255,255,255,.035); }
    #rescue-lab-outcome li.good { border-left-color: #6fbf9a; }
    #rescue-lab-outcome li.warn { border-left-color: #e5b567; }
    #rescue-lab-outcome li.danger { border-left-color: #e06a4a; }
    #rescue-lab-outcome li.info { border-left-color: #72a7d8; }
    #rescue-lab-outcome li b { display: block; margin-bottom: 3px; font-size: 12px; }
    #rescue-lab-outcome li p { margin: 0; color: #aeb6bf; font: 12px/1.65 sans-serif; }
    #rescue-lab-outcome .rescue-lab-actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }
    #rescue-lab-outcome .rescue-lab-actions button { min-height: 40px; padding: 9px 13px; border: 1px solid #65717d; border-radius: 9px; background: rgba(255,255,255,.05); color: #e9e4da; font: 12px/1.3 sans-serif; cursor: pointer; }
    #rescue-lab-outcome .rescue-lab-actions button.primary { border-color: #e5b567; color: #e5b567; background: rgba(229,181,103,.1); }
    #rescue-lab-outcome .rescue-lab-actions button:disabled { opacity: .35; cursor: default; }
    @media (min-width: 901px) {
      body.rescue-lab-mode #routes-panel { top: 84px; bottom: 12px; width: 340px; }
      body.rescue-lab-mode #lesson-actions { align-content: start; }
    }
    @media (max-width: 900px) {
      body.rescue-lab-mode #routes-panel { top: auto; left: 8px; right: 8px; bottom: 8px; width: auto; max-height: 40vh; overflow-y: auto; padding: 10px 12px; }
      body.rescue-lab-mode #building-canvas { top: 116px; left: 0; width: 100vw; height: calc(100dvh - 124px); }
    }
    @media (max-width: 640px) {
      body.rescue-lab-mode #meters { top: 6px; left: 6px; right: 6px; padding: 8px 10px; }
      body.rescue-lab-mode #building-canvas { top: 164px; height: calc(100dvh - 164px); }
      body.rescue-lab-mode #routes-panel { left: 0; right: 0; bottom: 0; max-height: 38dvh; padding: 9px 12px calc(9px + env(safe-area-inset-bottom)); border-radius: 15px 15px 0 0; }
      body.rescue-lab-mode #routes-panel [data-panel="routes"] { overflow: visible; }
      body.rescue-lab-mode #lesson-actions { gap: 6px; }
      .rescue-lab-topline { margin-bottom: 2px; }
      .rescue-lab-guide { font-size: 12px; line-height: 1.5; }
      body.rescue-lab-mode #residents .resident-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 3px 8px; margin-bottom: 5px; padding: 7px 9px; }
      body.rescue-lab-mode #residents .resident-name { font-size: 12px; }
      body.rescue-lab-mode #residents .resident-meta { grid-column: 1; font-size: 10px; }
      body.rescue-lab-mode #residents .resident-actions { grid-column: 2; grid-row: 1 / span 2; align-self: center; }
      body.rescue-lab-mode #residents button { min-width: 46px; min-height: 40px; padding: 6px 10px; font-size: 12px; }
      body.rescue-lab-mode #residents p.hint { margin: 4px 0 0; padding: 7px 9px; font-size: 11px; line-height: 1.45; }
      body.rescue-lab-mode #residents:has(.resident-row) p.hint { display: none; }
      /* 实验的下一步已写进底部引导卡，电影字幕不再压住方向键。 */
      body.rescue-lab-mode #cinema-caption { display: none; }
      body.rescue-lab-mode #move-pad { bottom: calc(var(--rescue-lab-dock-clearance, 170px) - 8px); }
      body.rescue-lab-mode #interact,
      body.rescue-lab-mode #scene-rescue { left: 12px; right: auto; bottom: calc(var(--rescue-lab-dock-clearance, 170px) + 104px); min-height: 42px; max-width: calc(100vw - 24px); transform: none; white-space: normal; }
      body.rescue-lab-mode #scene-spray { bottom: calc(var(--rescue-lab-dock-clearance, 170px) + 4px); }
      body.rescue-lab-mode #scene-tool { bottom: calc(var(--rescue-lab-dock-clearance, 170px) + 80px); }
      #rescue-lab-outcome { padding: 10px; }
      #rescue-lab-outcome .rescue-lab-card { max-height: 94dvh; padding: 17px; }
      #rescue-lab-outcome h2 { font-size: 18px; }
      #rescue-lab-outcome .rescue-lab-actions { display: grid; grid-template-columns: 1fr 1fr; }
      #rescue-lab-outcome .rescue-lab-actions button { min-height: 44px; }
      #rescue-lab-outcome .rescue-lab-actions .primary { grid-column: 1 / -1; }
      .rescue-lab-checkpoints { grid-template-columns: 1fr; }
    }
    @media (max-width: 380px) {
      body.rescue-lab-mode #meters .hud-stats { gap: 4px 6px; }
      body.rescue-lab-mode .rescue-lab-guide { font-size: 11px; }
    }
  `;
  doc.head.appendChild(style);
}

export function formatRescueLabTime(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const total = Math.round(safe);
  const minutes = Math.floor(total / 60);
  const remainder = total % 60;
  return minutes > 0 ? `${minutes} 分 ${remainder} 秒` : `${remainder} 秒`;
}

/** evaluateRescueLab 在零成功交接时只有三条；补一条真实的开门/交接事实。 */
export function rescueLabReviewItems(
  result: RescueLabResult,
  evidence: RescueLabEvidence
): Array<{ title: string; body: string; tone: 'good' | 'warn' | 'danger' | 'info' }> {
  const items = result.review.map((item) => ({ ...item }));
  if (items.length < 4) {
    const body = evidence.doorOpened
      ? evidence.firstConfirmAt === null
        ? '202 门已经打开，但还没有完成门口交接。进入、搜索和牵引都不是终点；把已带出的人送到门口，才会计入救出。'
        : '202 门已打开，且已有居民完成门口交接。回溯到第一次或第二次决定前，可以比较搜索顺序、等待时间与撤离选择。'
      : '本局尚未打开 202 房门。房门是进入与形成救援决策的节点；回到开门前，可以重新观察烟气并选择进入时机。';
    items.push({ title: '开门与交接：按实际通行记录', body, tone: 'info' });
  }
  return items;
}

/** 结局平面图：绿=已覆盖、红=未覆盖，居民点按状态着色。 */
function rescueLabMap(evidence: RescueLabEvidence, marks: RescueLabMapMark[]): string {
  const covered = new Set(labSectorCoverage(evidence.searchedSectors ?? []).covered.map((s) => s.id));
  const sectors = LAB_SECTORS.map((sector) => {
    const color = covered.has(sector.id) ? '#6fbf9a' : '#c8563f';
    return `<g>
      <circle cx="${sector.x}" cy="${sector.z}" r="${(sector.radius * 0.55).toFixed(2)}" fill="${color}" fill-opacity=".16" stroke="${color}" stroke-opacity=".7" stroke-width=".05"/>
      <text x="${sector.x}" y="${(sector.z + 0.09).toFixed(2)}" text-anchor="middle" font-size=".26" fill="#d7dee5">${sector.label}</text>
    </g>`;
  }).join('');
  const people = marks.map((mark) => {
    const color = mark.state === 'rescued' ? '#6fbf9a' : mark.state === 'lost' ? '#c8563f' : '#e5b567';
    return `<circle cx="${mark.x.toFixed(2)}" cy="${mark.z.toFixed(2)}" r=".15" fill="${color}" stroke="#0d1216" stroke-width=".04"><title>${mark.label}</title></circle>`;
  }).join('');
  return `<svg class="rescue-lab-map" viewBox="-2.7 -2.4 5.4 4.8" role="img" aria-label="202 房间搜索覆盖示意">
    <rect x="-2.5" y="-2.2" width="5" height="4.4" rx=".08" fill="rgba(255,255,255,.03)" stroke="#3a444e" stroke-width=".06"/>
    <line x1="-2.5" y1="-.6" x2="-2.5" y2=".6" stroke="#e5b567" stroke-width=".12"/>
    <text x="-2.32" y=".08" font-size=".2" fill="#e5b567">门</text>
    ${sectors}
    ${people}
  </svg>
  <div class="rescue-lab-map-legend"><span class="ok"><i></i>已覆盖</span><span class="bad"><i></i>未覆盖</span><span class="who"><i></i>居民位置</span></div>`;
}

export function createRescueLabPanel(
  doc: Document,
  root: HTMLElement,
  options: RescueLabPanelOptions
): RescueLabPanelApi {
  ensureStyles(doc);
  doc.body.classList.add('rescue-lab-mode');
  root.hidden = false;
  root.innerHTML = `
    <div class="rescue-lab-topline">
      <span>202 现场 · 自由救援</span>
      <button type="button" class="rescue-lab-restart" data-lab-restart>重开本局</button>
    </div>
    <p class="rescue-lab-guide" data-rescue-lab-guide></p>
    <p class="rescue-lab-variant" data-rescue-lab-variant hidden></p>
    <p class="rescue-lab-door" data-rescue-lab-door hidden></p>
    <p class="rescue-lab-flow" data-rescue-lab-flow hidden></p>
    <p class="rescue-lab-radio" data-rescue-lab-radio hidden></p>
    <p class="rescue-lab-crew" data-rescue-lab-crew hidden></p>
    <button type="button" class="rescue-lab-crew-order" data-lab-crew hidden>交给班组接应</button>
    <button type="button" class="rescue-lab-crew-order" data-lab-hold hidden>班组守门（烟高自动关门）</button>
    <div class="rescue-lab-crew-row" data-lab-crew-commands hidden>
      <button type="button" class="rescue-lab-crew-order" data-lab-close hidden>班组关门控烟</button>
      <button type="button" class="rescue-lab-crew-order" data-lab-search hidden>班组搜索 202</button>
    </div>
    <p class="rescue-lab-coverage" data-rescue-lab-coverage></p>
    <p class="rescue-lab-warning" data-rescue-lab-warning role="status" aria-live="polite" hidden></p>
    <div data-rescue-lab-residents></div>
  `;
  root.querySelector('[data-lab-restart]')?.addEventListener('click', options.onRestart);
  const residentSlot = root.querySelector<HTMLElement>('[data-rescue-lab-residents]')!;
  residentSlot.appendChild(options.residentList);
  options.residentList.hidden = false;

  const guide = root.querySelector<HTMLElement>('[data-rescue-lab-guide]')!;
  const variantLine = root.querySelector<HTMLElement>('[data-rescue-lab-variant]')!;
  const doorLine = root.querySelector<HTMLElement>('[data-rescue-lab-door]')!;
  const flowLine = root.querySelector<HTMLElement>('[data-rescue-lab-flow]')!;
  const radioLine = root.querySelector<HTMLElement>('[data-rescue-lab-radio]')!;
  const crewLine = root.querySelector<HTMLElement>('[data-rescue-lab-crew]')!;
  const crewButton = root.querySelector<HTMLButtonElement>('[data-lab-crew]')!;
  const holdButton = root.querySelector<HTMLButtonElement>('[data-lab-hold]')!;
  const commandRow = root.querySelector<HTMLElement>('[data-lab-crew-commands]')!;
  const closeButton = root.querySelector<HTMLButtonElement>('[data-lab-close]')!;
  const searchButton = root.querySelector<HTMLButtonElement>('[data-lab-search]')!;
  crewButton.addEventListener('click', () => options.onCrewOrder?.());
  holdButton.addEventListener('click', () => options.onCrewHold?.());
  closeButton.addEventListener('click', () => options.onCrewClose?.());
  searchButton.addEventListener('click', () => options.onCrewSearch?.());
  const coverageLine = root.querySelector<HTMLElement>('[data-rescue-lab-coverage]')!;
  const warning = root.querySelector<HTMLElement>('[data-rescue-lab-warning]')!;

  const outcome = doc.createElement('section');
  outcome.id = 'rescue-lab-outcome';
  outcome.setAttribute('role', 'dialog');
  outcome.setAttribute('aria-modal', 'true');
  outcome.setAttribute('aria-labelledby', 'rescue-lab-outcome-title');
  outcome.hidden = true;
  doc.body.appendChild(outcome);

  return {
    update(state) {
      guide.textContent = state.guidance;
      variantLine.textContent = state.variant ?? '';
      variantLine.hidden = !state.variant;
      doorLine.textContent = state.door ?? '';
      doorLine.hidden = !state.door;
      doorLine.dataset.tone = state.doorTone ?? 'safe';
      flowLine.textContent = state.flow ?? '';
      flowLine.hidden = !state.flow;
      flowLine.dataset.tone = state.flowTone ?? 'safe';
      radioLine.textContent = state.radio ? `无线电：${state.radio}` : '';
      radioLine.hidden = !state.radio;
      radioLine.dataset.tone = state.radioTone ?? 'info';
      crewLine.textContent = state.crew ?? '';
      crewLine.hidden = !state.crew;
      crewButton.hidden = !state.crewOrder;
      crewButton.disabled = !state.crewOrder;
      crewButton.textContent = state.crewOrderLabel ?? '交给班组接应';
      holdButton.hidden = !state.crewHoldAvailable;
      holdButton.textContent = state.crewHold ?? '班组守门（烟高自动关门）';
      holdButton.classList.toggle('active', Boolean(state.crewHoldActive));
      holdButton.disabled = !state.crewHoldAvailable;
      closeButton.hidden = !state.crewCloseAvailable;
      closeButton.disabled = !state.crewCloseAvailable;
      searchButton.hidden = !state.crewSearchAvailable;
      searchButton.disabled = !state.crewSearchAvailable;
      commandRow.hidden = !(state.crewCloseAvailable || state.crewSearchAvailable);
      coverageLine.textContent = state.coverage ?? '';
      coverageLine.hidden = !state.coverage;
      const nextWarning = state.warning ?? null;
      warning.textContent = nextWarning?.text ?? '';
      warning.hidden = !nextWarning;
      warning.classList.toggle('show', Boolean(nextWarning));
      warning.classList.toggle('danger', nextWarning?.tone === 'danger');
      warning.classList.toggle('info', nextWarning?.tone === 'info');
    },
    showResult(result, evidence, elapsed, air, checkpoints, marks = []) {
      const review = rescueLabReviewItems(result, evidence);
      const map = rescueLabMap(evidence, marks);
      const variant = labVariantById(evidence.labVariant);
      if (variant && result.status !== 'playing') recordLabVariantDone(variant.id);
      const progress = labVariantProgress();
      const chain = `<div class="rescue-lab-chain">${labDecisionChain(evidence)
        .map((step) => `<span data-state="${step.state}">${step.label}</span>`)
        .join('')}</div>`;
      const skillStatus = { mastered: '熟练', risky: '需复练', pending: '未涉及' } as const;
      const skills = result.competencies ?? [];
      const skillsHtml = skills.length
        ? `<div class="rescue-lab-skills">
            <p class="rescue-lab-skills-head">能力画像 · 来自本局证据</p>
            ${skills
              .map(
                (skill) => `<div class="rescue-lab-skill" data-status="${skill.status}">
                  <b>${skill.title}</b><em>${skillStatus[skill.status]}</em>
                  <small>${skill.detail}</small>
                </div>`
              )
              .join('')}
          </div>`
        : '';
      outcome.innerHTML = `
        <div class="rescue-lab-card">
          <p class="rescue-lab-kicker">202 救援实验 · 本局记录${variant ? ` · ${variant.label}` : ''}</p>
          <h2 id="rescue-lab-outcome-title">${result.title}</h2>
          <p class="rescue-lab-summary">${result.summary}</p>
          <p class="rescue-lab-stats">救出 ${result.rescued} · 失去 ${result.lost} · 等待 ${result.waiting}<br>用时 ${formatRescueLabTime(elapsed)} · 剩余空气 ${Math.round(air * 100)}%<br>过程分 ${result.score.total}/${result.score.max}</p>
          ${chain}
          ${skillsHtml}
          ${map}
          ${variant ? `<p class="rescue-lab-variant-progress">变式进度 ${progress.done}/${progress.total} · 换个局面再验证同一原则</p>` : ''}
          <ol>${review.map((item) => `
            <li class="${item.tone}"><b>${item.title}</b><p>${item.body}</p></li>
          `).join('')}</ol>
          <details class="rescue-lab-model" data-lab-model>
            <summary>模拟说明（哪些被简化）</summary>
            <ul>
              <li>烟量、门温、回燃风险都是 0–100% 的教学刻度，用来表达相对变化，不是现实测量值。</li>
              <li>模型简化了建筑结构、风向、燃烧化学与人员状态；同一动作在真实火场的后果会因建筑和时机不同。</li>
              <li>过程分只描述本局动作，不构成能力认证；训练与实战请遵循属地消防规程。</li>
            </ul>
          </details>
          <div class="rescue-lab-actions">
            <button type="button" class="primary" data-lab-result-restart>换一个局面（变式）</button>
            <button type="button" data-lab-result-checkpoint="door">回到开门前</button>
            <button type="button" data-lab-result-checkpoint="firstRescue"${checkpoints.firstRescue ? '' : ' disabled'}>回到第一次救援前</button>
            <button type="button" data-lab-result-checkpoint="secondRescue"${checkpoints.secondRescue ? '' : ' disabled'}>回到第二次救援前</button>
          </div>
        </div>
      `;
      outcome.hidden = false;
      outcome.querySelector('[data-lab-result-restart]')?.addEventListener('click', () =>
        (options.onVariantRestart ?? options.onRestart)()
      );
      outcome.querySelectorAll<HTMLButtonElement>('[data-lab-result-checkpoint]').forEach((button) => {
        button.addEventListener('click', () => {
          const kind = button.dataset.labResultCheckpoint as RescueLabCheckpointKind;
          if (!button.disabled) options.onRestore(kind);
        });
      });
      outcome.querySelector<HTMLButtonElement>('[data-lab-result-restart]')?.focus({ preventScroll: true });
    },
    hideResult() {
      outcome.hidden = true;
      outcome.innerHTML = '';
    },
  };
}
