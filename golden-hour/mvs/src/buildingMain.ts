import { clamp01, cellAt, computeBackdraftRisk, roomSummary, type RoomState } from './sim/spatial/fields';
import { isMovingVelocity, smoothMoveVelocity, type MoveVector } from './app/movementFeel';
import { FIXED_DT } from './sim/spatial/spread';
import { createActor, actorSpeed, moveActor, stepActor, AIR_DRAIN_PER_SECOND } from './sim/spatial/actor';
import {
  createResident,
  findResident,
  type ResidentState,
} from './sim/agents/resident';
import {
  confirmResident,
  createCrowd,
  escortResident,
  rescueResident,
  RESCUE_REACH,
  stepCrowd,
  ZONE_EXIT,
  CONFIRM_RADIUS,
  type CrowdState,
  type RescueVerb,
} from './sim/agents/crowd';
import { gridToWorld } from './sim/spatial/coords';
import {
  createScenarioForBuilding,
  createZoneScenario,
  snapshotScenario,
  stepScenario,
} from './sim/spatial/scene';
import { stepLinkSmoke } from './sim/spatial/ventilation';
import {
  createHousehold,
  householdSummary,
  stepHousehold,
  type HouseholdState,
} from './sim/agents/household';
import { LAYOUTS, layoutById, layoutFireProfile } from './content/layouts';
import { MISSIONS, missionById, type MissionContext } from './content/missions';
import type { LearningAudience } from './content/learning';
import { buildingToolActions, type BuildingToolAction } from './app/buildingTools';
import { runPhase, zoneLabel, zoneStatuses } from './app/zonePlan';
import { emptyProgress, isUnlocked, loadProgress, recordRun, saveProgress } from './app/progress';
import {
  createSave,
  deserializeSave,
  serializeSave,
  type GameSave,
} from './app/save';
import { compareRuns, scoreRun, type RunResult } from './eval/score';
import { createToolLoadout, consumeTool, toolAvailable, CARRY_CONDITION_FACTOR, type CarryLoadout } from './sim/interaction/tools';
import { executeVerb } from './sim/interaction/multiSolution';
import { spray } from './sim/spatial/verbs';
import {
  SPRAY_AMOUNT_PER_TICK,
  SPRAY_CHARGE_PER_SECOND,
  SPRAY_RADIUS,
  SPRAY_TICK_SECONDS,
  advanceRescueProgress,
  advanceSearchProgress,
  consumeSprayTicks,
  nearestEscorted,
  nearestResident,
  nearestSearchPoint,
  sceneActionsAvailable,
  selectSprayTarget,
  type RescueProgress,
  type RescueTarget,
  type SearchPoint,
  type SearchProgress,
  type SceneTool,
} from './app/sceneActions';
import {
  createDirector,
  COLLAPSE_SECONDS,
  setWind,
  stepDirector,
  type DirectorEvent,
} from './sim/events/director';
import { sampleRoom, buildDebrief, type ActionRecord } from './eval/causal';
import { trimCurve, type CurveSample } from './eval/curves';
import {
  BRIEFING,
  RADIO_LINES,
  zoneDoneLine,
  zoneEnterLine,
} from './content/narrative';
import { findRoutes, type Route } from './sim/nav/graph';
import type { RoomLink } from './sim/spatial/rooms';
import { advanceTransitActor, preflightRoute, travelRoute } from './sim/nav/travel';
import { takeLink as consumeLinkCost } from './sim/nav/movement';
import {
  accessAnchor,
  accessPositionAt,
  type AccessAnchor,
} from './sim/nav/accessPath';
import { planStairWalk } from './sim/nav/stairRoute';
import { createBuildingView } from './render/buildingView';
import { createThirdPersonStage, type ThirdPersonStage } from './render/thirdPersonView';
import { residentFollowPoint, residentMarkers, residentVisualState, type ResidentVisualState } from './render/residents';
import { installDiagnostics } from './app/diagnostics';
import { createMovementInput } from './app/buildingInput';
import { createPointerActionInput } from './app/pointerActions';
import { rescueApproachPoint } from './app/contextInteraction';
import {
  createSmokeTrainingRun,
  formatSmokeObservation,
  isSmokeTrainingZone,
  observeSmoke,
  recordSmokeFrame,
  smokeTrainingRoomSmoke,
  smokeTrainingResult,
  type SmokeTrainingRun,
} from './app/smokeTraining';
import { createBuildingAudio } from './audio/buildingAudio';
import { STANCE_LABEL, nextStance } from './app/stance';
import { nearestProp, roomProps, type RoomProp } from './app/roomProps';
import {
  isStairExitApproach,
  moveOnStairs,
  nearestStairSurface,
  SHAFT_ANCHOR_X,
  SHAFT_ANCHOR_Z,
  stairEntryFeetY,
} from './sim/spatial/stairGeometry';
import {
  buildFloorPlan,
  doorPort,
  entryPoint,
  roomCenter,
  toGlobal,
  toLocal,
  type DoorPort,
  type FloorPlan,
  type RoomPlan,
} from './sim/spatial/floorLayout';
import { constrainOnFloor } from './sim/spatial/floorCollision';
import { findFloorPath, nextPathIndexForRoom, type PathStep } from './sim/spatial/floorPath';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from './app/prefs';
import {
  bestStorageKey,
  readBest,
  saveStorageKey,
  writeBest,
  type BestRecord,
} from './app/buildingStorage';
import {
  RESIDENT_STATE_TEXT,
  ZONE_STATUS_TEXT,
  confirmReasonText,
  rescueReasonText,
  routeInteractionHint,
  windText,
} from './app/buildingText';
import {
  renderCurve,
  renderDebrief,
  renderScore,
} from './app/buildingOutcome';
import { createHudView, updateHud as paintHud } from './app/buildingHud';
import { startBuildingFrame, type FrameHandle } from './app/buildingFrame';
import { routeQueueAfterMovement } from './app/routeQueue';
import { openQuiz } from './app/learningPanel';
import type { QuizResult } from './app/learningQuiz';
import { missionProgress } from './app/missionObjectives';
import { createMissionScript, skipMissionScript, stepMissionScript } from './app/missionScript';
import { createMissionHud, renderMissionHud } from './app/missionHud';
import {
  createLessonProgress,
  evaluateLesson,
  recordLessonAction,
  type LessonProgress,
  type LessonRole,
} from './app/lessonProgress';
import { createLessonDialog, type LessonDialogApi } from './app/lessonDialog';
import { renderLessonReport } from './app/lessonOutcome';
import {
  encounterFor,
  type EncounterChoice,
  type LessonEncounter,
} from './content/lessonEncounters';
import type { RescueLabEvidence } from './app/rescueLab';
import type {
  RescueLabFeedbackState,
  RescueLabFeedbackResident,
} from './app/rescueLabFeedback';
import type {
  RescueLabCheckpoint,
  RescueLabCheckpointKind,
  RescueLabCheckpoints,
  RescueLabPanelApi,
} from './app/rescueLabPanel';
import type { LabSector } from './app/rescueLabSectors';
import type { LabDoorState } from './app/rescueLabDoor';
import type { LabRadioState } from './app/rescueLabRadio';
import type { LabCrewMessage, LabCrewState } from './app/rescueLabCrew';

/** 仅实验模式加载的代码块；普通建筑与课程不下载这些界面和复盘逻辑。 */
type RescueLabRuntime = typeof import('./app/rescueLabRuntime');
let labRuntime: RescueLabRuntime | null = null;
let labRuntimePromise: Promise<RescueLabRuntime> | null = null;
function loadRescueLabRuntime(): Promise<RescueLabRuntime> {
  if (labRuntime) return Promise.resolve(labRuntime);
  labRuntimePromise ??= import('./app/rescueLabRuntime').then((module) => {
    labRuntime = module;
    return module;
  });
  return labRuntimePromise;
}

/** 版本、全局错误与匿名运行摘要；只写本地环形缓冲。 */
const diag = installDiagnostics(window);

const canvas = document.getElementById('building-canvas') as HTMLCanvasElement;
/** 优先 3D 第三人称；WebGL 不可用时回退到 2D 娃娃屋视图。 */
const stage3d = createThirdPersonStage(canvas, {
  onPick: handleCanvasPick,
});
const view2d = stage3d ? null : createBuildingView(canvas);
document.body.dataset.stage = stage3d ? '3d' : '2d';
if (stage3d) document.body.classList.add('stage-3d');

declare global {
  interface Window {
    __ghStage?: {
      mode: '3d';
      debug: () => ReturnType<ThirdPersonStage['debug']>;
      pick: (x: number, y: number) => ReturnType<ThirdPersonStage['pick']>;
      project: (x: number, y: number, z: number) => ReturnType<ThirdPersonStage['project']>;
      face: (x: number, z: number) => void;
      lesson?: () => unknown;
    };
  }
}
if (stage3d) {
  window.__ghStage = {
    mode: '3d',
    debug: () => stage3d.debug(),
    pick: (x, y) => stage3d.pick({ x, y }),
    project: (x, y, z) => stage3d.project(x, y, z),
    face: (x, z) => stage3d.faceDirection(x, z),
    lesson: () => ({
      actor: { x: actor.x, z: actor.z },
      autoWalk,
      autoPath: autoPath.map((point) => ({ x: point.x, z: point.z, room: point.roomId, link: point.linkId })),
      autoIndex,
      activePathLinkId,
      pendingTransitLink: pendingTransitLink?.id ?? null,
      lastMove,
      doors: [...openedLinks],
      pendingRescue: pendingLessonRescue,
      pendingSearch: pendingLessonSearchPoint,
      rescueHold,
      rescueProgress,
      searchHold,
      searchProgress,
      move: movement.vector(),
      quizOpen,
      fadeLock,
      ended,
      room: currentRoom,
      stance: actor.stance,
      transit: Boolean(transitAction),
      stairWalk: Boolean(stairWalk),
      smokeTraining: smokeTrainingMode ? { ...smokeRun, finished: smokeFinished } : null,
      residents: (crowd?.residents ?? []).map((item) => ({
        id: item.id, x: item.x, z: item.z, hidden: item.hidden,
        escorted: item.escorted, rescued: item.rescued, dead: item.dead,
        health: +item.health.toFixed(2), panic: +item.panic.toFixed(2),
      })),
      searchedSectors: [...lessonSearchedPoints],
      labCoverage: labRuntime
        ? labRuntime.labSectorCoverage(lessonSearchedPoints).covered.length
        : 0,
      labDoor:
        isRescueLab && labRuntime
          ? (() => {
              const door = labRuntime.labDoorState(roomOf(LAB_ROOM));
              return {
                risk: +door.risk.toFixed(3),
                temp: +door.temp.toFixed(3),
                wet: +door.wet.toFixed(3),
                level: door.level,
                open: door.open,
                backdraft: Boolean(labEvidence.backdraft),
                cooledSeconds: labEvidence.doorCooledSeconds ?? 0,
                near: labDoorNear(),
                spraying,
                tool: sceneTool,
                hose: +loadout.hose.charge.toFixed(3),
              };
            })()
          : null,
      labFlow:
        isRescueLab && labRuntime
          ? (() => {
              const flow = labRuntime.labCorridorSmoke(def.building);
              return {
                smoke: +flow.smoke.toFixed(3),
                visibility: +flow.visibility.toFixed(3),
                moveFactor: +(labRuntime?.labMovementFactor(flow.smoke) ?? 1).toFixed(3),
                doorOpen: roomOf(LAB_ROOM).openings.door.open,
                openSeconds: +(labEvidence.doorOpenSeconds ?? 0).toFixed(2),
                closedCount: labEvidence.doorClosedCount ?? 0,
                peak: +(labEvidence.corridorSmokePeak ?? 0).toFixed(3),
              };
            })()
          : null,
      labRadio: isRescueLab
        ? { heard: labEvidence.radioHeard ?? 0, line: labRadioLine, tone: labRadioTone }
        : null,
      labCrew: isRescueLab
        ? { ...labCrew, handoffs: labEvidence.crewHandoffs ?? labCrew.handoffs, visual: labCrewVisual() }
        : null,
      /** 守门复盘事实：关门次数、门内关闭时长与回门冷却等待。 */
      labHold: isRescueLab
        ? {
            used: Boolean(labEvidence.crewHoldUsed),
            closedCount: labEvidence.crewHoldClosedCount ?? 0,
            closedSeconds: +(labEvidence.crewHoldClosedSeconds ?? 0).toFixed(2),
            reopenDelay: +(labEvidence.crewReopenDelay ?? 0).toFixed(2),
            waiting: +labCrewWait.toFixed(2),
          }
        : null,
      /** 班组指令回执与复盘事实：完成的关门/搜索次数、无法确认的扇区。 */
      labOrders: isRescueLab
        ? {
            closeOrders: labEvidence.crewCloseOrders ?? 0,
            searches: labEvidence.crewSearches ?? 0,
            uncertain: [...(labEvidence.crewUncertain ?? [])],
            receipt: labCrewReceipt && labElapsed < labCrewReceiptUntil ? labCrewReceipt : '',
          }
        : null,
    }),
  };
}
const params = new URLSearchParams(window.location.search);
/** 独立短局：?scenario=202-rescue；不读取旧存档，也不写课程/最佳成绩。 */
const isRescueLab = params.get('scenario') === '202-rescue';
/** 双身份教学关：?lesson=resident|firefighter。 */
const lessonParam = isRescueLab ? '' : params.get('lesson') ?? '';
const lessonRole: LessonRole | null =
  lessonParam === 'resident' || lessonParam === 'firefighter' ? lessonParam : null;
const isLesson = lessonRole !== null;
/** 课程专项实训：只在明确带 unit 参数时启用，不影响原有双身份剧情。 */
const courseUnit = isRescueLab ? '' : params.get('unit') ?? '';
const smokeTrainingMode = isLesson && lessonRole === 'resident' && courseUnit === 'resident-smoke';
/** ?audience=professional（或 pro）切换专业版题库，默认大众版。 */
const audienceParam = params.get('audience') ?? '';
const audience: LearningAudience =
  audienceParam === 'professional' || audienceParam === 'pro' ? 'professional' : 'public';
/** 手工任务优先：选择任务时直接使用其户型，不受解锁限制。教学关不加载旧任务。 */
const mission = isLesson || isRescueLab ? null : missionById(params.get('mission') ?? '');
/** 从查询串选择户型；未解锁或未知 id 回退到第一个已解锁户型。 */
const requestedLayout = isLesson || isRescueLab
  ? 'classic'
  : mission?.layoutId ?? params.get('layout') ?? '';
/** 每日挑战与普通局共用同一解锁进度，按分数解锁，不额外区分。 */
let progress = isRescueLab ? emptyProgress() : loadProgress();
const layoutIds = LAYOUTS.map((item) => item.id);
const requested = layoutById(requestedLayout);
const layout =
  requested && (isLesson || isRescueLab || mission || isUnlocked(progress, layoutIds, requested.id))
    ? requested
    : LAYOUTS.find((item) => isUnlocked(progress, layoutIds, item.id)) ?? LAYOUTS[0];
/** 每日挑战用当天日期（YYYYMMDD）当种子；普通局用 seed 参数，非法则回退 1。 */
const daily = !isLesson && !isRescueLab && params.get('daily') === '1';
/** 默认 5 区 10 人；?zones=single 回退单区域旧玩法。教学关与实验固定单区域。 */
const multi = !isLesson && !isRescueLab && params.get('zones') !== 'single';
/** 存档与最佳记录按模式加后缀，避免教学关、多区域和旧任务互相覆盖。 */
const mode = isRescueLab ? 'rescue-lab-202' : isLesson ? `lesson-${lessonRole}` : multi ? 'multi5' : 'single';
/** ?perf=1 时显示帧率与固定步长耗时，便于桌面 60fps 实测。 */
const perfMode = params.get('perf') === '1';
const seedParam = Number(params.get('seed'));
const seed = daily
  ? Number(new Date().toISOString().slice(0, 10).replace(/-/g, ''))
  : isLesson || isRescueLab
    ? 1
    : Number.isFinite(seedParam) && seedParam > 0
      ? Math.floor(seedParam)
      : 1;
/** 多区域场景只点燃声明了火源的区域；单区域保持原有目标房间起火。 */
let def = multi
  ? createZoneScenario(
      layout.build(),
      layout.entrance,
      layout.zones,
      'layout-' + layout.id,
      seed
    )
  : createScenarioForBuilding(
      layout.build(),
      layout.entrance,
      layout.target,
      isRescueLab ? 'rescue-lab-202' : isLesson ? 'lesson-dual-identity' : 'layout-' + layout.id,
      seed,
      layoutFireProfile(layout)
    );
// 居民从 201 开始，但“安全出口”仍是一层 entrance，不能把起点误当撤离终点。
if (isLesson) {
  def.startRoom = layout.entrance;
  // 单区域模式不会自动串烟；为走廊与楼梯间补上可见烟场，避免“文字说有烟、
  // 画面却干净”。数值只用于教学气氛与暴露，不改变火的蔓延结构。
  const smokeSeed: Record<string, number> = {
    'room-201-F1': 0.08,
    'corridor-F1': 0.34,
    'stair-F1': 0.52,
    'stair-F0': 0.12,
  };
  for (const [roomId, amount] of Object.entries(smokeSeed)) {
    const room = def.building.rooms[roomId]?.room;
    if (!room) continue;
    room.cells.forEach((cell, index) => {
      const pattern = (index % room.config.cols) + Math.floor(index / room.config.cols);
      cell.smoke = Math.max(cell.smoke, amount * (0.75 + (pattern % 3) * 0.1));
    });
  }
  // 教学烟量用于视觉与决策；居民的实际暴露由下方教学倍率单独控制，
  // 避免 20 秒楼梯动画累积成不可完成的判定。
}
if (isRescueLab) {
  // 实验开局已有可见烟热，但不把走廊变成致命区；202 的火源仍按原模型发展。
  const smokeSeed: Record<string, { smoke: number; heat: number }> = {
    'corridor-F1': { smoke: 0.24, heat: 0.025 },
    'room-202-F1': { smoke: 0.34, heat: 0.16 },
  };
  for (const [roomId, amount] of Object.entries(smokeSeed)) {
    const room = def.building.rooms[roomId]?.room;
    if (!room) continue;
    room.cells.forEach((cell, index) => {
      const pattern = (index % room.config.cols) + Math.floor(index / room.config.cols);
      const variation = 0.8 + (pattern % 3) * 0.1;
      cell.smoke = Math.max(cell.smoke, amount.smoke * variation);
      cell.heat = Math.max(cell.heat, amount.heat * variation);
    });
  }
}
let actor = createActor();
/** 随身器材；工具动作会消耗 charge，用空后按钮禁用。 */
let loadout: CarryLoadout = createToolLoadout();
// 仅居民教学关不佩戴空呼；旧模式沿用消防员防护，消防教学关与实验满瓶开始。
actor.masked = !isLesson || lessonRole === 'firefighter' || isRescueLab;
actor.air = 1;

/** 声音与姿态偏好沿用全局设置；隐私模式下读不到就退回默认值。 */
let settings = (() => {
  try {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    return loadSettings(window.localStorage, reduced);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
})();
const audio = createBuildingAudio({ muted: settings.muted, volume: settings.volume });
/** 浏览器要求用户手势后才能出声：第一次按键/点击时解锁。 */
const unlockAudio = (): void => audio.unlock();
window.addEventListener('pointerdown', unlockAudio, { once: true });
window.addEventListener('keydown', unlockAudio, { once: true });

/** 在 202 的指定格放置一名居民，并写入初始健康/恐慌。 */
function residentAt(
  id: string,
  gx: number,
  gy: number,
  health: number,
  panic: number
): ResidentState {
  const point = gridToWorld(gx, gy);
  const resident = createResident(def.targetRoom, point.x, point.z, id);
  resident.health = health;
  resident.panic = panic;
  return resident;
}

/** 单区域用固定三名居民；多区域改由 createHousehold 按区域内容生成。 */
let crowd: CrowdState | null = null;
let household: HouseholdState | null = multi
  ? createHousehold(layout.zones, seed)
  : null;

/** 多区域是否全部处理完；单区域恒为 false。 */
const allZonesDone = () =>
  !!household && householdSummary(household).done === household.zones.length;

if (isRescueLab) {
  // A 清醒并在门内附近；B 受伤、隐蔽在柜侧。位置沿用课程 202 的既有可达点。
  const labA = residentAt('lab-202-a', 2, 3, 1, 0.35);
  labA.x = 0.15;
  labA.z = 1.15;
  labA.holdPosition = true;
  const labB = residentAt('lab-202-b', 2, 2, 0.72, 0.25);
  labB.x = -1.45;
  labB.z = -1.25;
  labB.hidden = true;
  labB.holdPosition = true;
  crowd = createCrowd(def.targetRoom, [labA, labB], seed);
} else if (isLesson && lessonRole === 'firefighter') {
  // 两名被困者：A 在门边可见，B 躲在里侧；未完成角落排查前不自行恶化。
  const lessonA = residentAt('lesson-202-a', 2, 3, 1, 0.4);
  // A 在房间内侧，救起后必须真正牵引回门口，而不是进门即交接。
  lessonA.x = 0.15;
  lessonA.z = 1.15;
  lessonA.holdPosition = true;
  const lessonB = residentAt('lesson-202-b', 2, 2, 1, 0.25);
  // B 藏在柜侧；与第一个近距搜索点重合，避免“搜到了却不在现场”。
  lessonB.x = -1.45;
  lessonB.z = -1.25;
  lessonB.hidden = true;
  lessonB.holdPosition = true;
  crowd = createCrowd(def.targetRoom, [lessonA, lessonB], seed);
} else if (!multi && !isLesson) {
  /** 居民 C 初始就躲在下侧中段；血线略高，留给“发现 + 走过去”的窗口。 */
  const residentC = residentAt('C', 3, 6, 0.6, 0.3);
  residentC.hidden = true;

  crowd = createCrowd(
    def.targetRoom,
    [
      residentAt('A', 2, 5, 1, 0),
      residentAt('B', 2, 2, 0.45, 0.6),
      residentC,
    ],
    seed
  );
}

/** 娃娃屋地图标签缓存；读档后重建。 */
let roomLabelCache = roomLabels();

/** 存档键：与最佳记录一样按户型 + 种子 + 模式隔离，只在同模式下恢复。 */
const SAVE_KEY = saveStorageKey(layout.id, seed, mode);

let currentRoom = isRescueLab || smokeTrainingMode
  ? 'corridor-F1'
  : isLesson && lessonRole === 'resident' ? 'room-201-F1' : def.startRoom;
/** 进入过任务目标房间后保持为 true，离开回入口时目标不会倒扣。 */
let visitedTarget = false;
let routes: Route[] = [];
let ended = false;
/** 课前测打开时暂停模拟，避免答题期间火势继续蔓延。 */
let quizOpen = false;
/** 本次会话的课前测成绩；跳过或未提交时为 null，后测只显示课后得分。 */
let preQuizResult: QuizResult | null = null;
let acc = 0;
/** 主循环句柄；读档后用它重置计时基准。 */
let loop: FrameHandle | null = null;
let logs: { text: string; kind: 'info' | 'ok' | 'danger' }[] = [];

/** 事件导演：风向、窗户失效与坍塌都由它决定，完全确定性。 */
let director = createDirector(seed);
/** 任务节拍游标；自由演练为 null。读档时按当前时间跳过已过去的台词。 */
let missionScript = mission ? createMissionScript(mission) : null;
/** 按 verb id 统计成功工具使用次数，供任务目标判定。 */
const toolUses: Record<string, number> = {};
/** 本局已取用的房间补给点；一次性，换房间不重置。 */
const usedProps = new Set<string>();

/** 当前房间所在楼层；未知房间回落到 0 层。 */
function roomFloor(id: string): number {
  return def.building.rooms[id]?.floor ?? 0;
}

/** 楼梯井楼层；普通房间为 null。 */
function shaftLevel(): number | null {
  return stage3d && currentRoom.startsWith('stair') ? roomFloor(currentRoom) : null;
}

/** 当前房间的补给点，叠加本局取用状态；楼梯井里不摆补给。 */
function currentProps(): RoomProp[] {
  return shaftLevel() === null ? roomProps(currentRoom) : [];
}

/** 角色脚边可用的补给点；已取用或距离过远返回 null。 */
function nearestUsableProp(): RoomProp | null {
  if (!stage3d || ended || quizOpen || fadeLock || transitAction || stairWalk) return null;
  const prop = nearestProp(currentProps(), actor.x, actor.z);
  return prop && !usedProps.has(prop.id) ? prop : null;
}

/** 当前楼层的可行走平面；2D 与 3D 共用，构建失败时回退旧单房间逻辑。 */
let floorPlan: FloorPlan | null = null;
let floorKey = '';
/** 已打开的门/窗与已凿开的破拆口 link id。 */
const openedLinks = new Set<string>();
/** 刚刚穿过的门：进门后不再立刻提示“回去”，直到走向别的门。 */
let lastDoorLinkId: string | null = null;

interface TransitAction {
  link: RoomLink;
  anchor: AccessAnchor<string>;
  mode: 'access' | 'breach';
  elapsed: number;
  time: number;
  at: number;
  before: ReturnType<typeof sampleRoom>;
}

interface StairWalk {
  link: RoomLink;
  direction: 1 | -1;
  waypoints: Array<{ x: number; z: number }>;
  index: number;
  at: number;
  before: ReturnType<typeof sampleRoom>;
}

/** 整条非门路线的剩余连接；门段可一次快进，特殊段必须逐段真实完成。 */
let routeQueue: RoomLink[] = [];
let pendingTransitLink: RoomLink | null = null;
let activePathLinkId: string | null = null;
let transitAction: TransitAction | null = null;
let stairWalk: StairWalk | null = null;
/** 点击“去门口”后要自动交接的居民；不写入存档。 */
let pendingConfirmId: string | null = null;
/** 翻窗/爬梯/破拆时的世界脚底高度；普通地面与楼梯分别使用 null/stairFeetY。 */
let accessFeetY: number | null = null;

/* ------------------------- 双身份教学关运行态 ------------------------- */

const lessonDialogRoot = document.getElementById('lesson-dialog-root');
const lessonDialog: LessonDialogApi | null = lessonDialogRoot
  ? createLessonDialog(lessonDialogRoot)
  : null;
let lessonProgress: LessonProgress | null = lessonRole
  ? createLessonProgress(lessonRole)
  : null;
let lessonTaskCompleted = false;
let smokeRun: SmokeTrainingRun = createSmokeTrainingRun();
let smokeFinished = false;
let smokeObservation = '';
let smokeLastHud = 0;
let lessonShelterStage = 0;
let lessonMarked202 = false;
let lessonCornersChecked = false;
let pendingEncounterLink: RoomLink | null = null;
let pendingLessonRescue: string | null = null;
/** 自动寻路完成后只提示“已到位”，不直接结算搜索。 */
let pendingLessonSearchPoint: string | null = null;
/** 近距离搜索：已完成点位与当前持续进度。 */
const lessonSearchedPoints = new Set<string>();
let searchProgress: SearchProgress | null = null;
let searchHold = false;
/** 202 的三个搜索位置；与家具/被困者位置对应。 */
const LESSON_SEARCH_POINTS: SearchPoint[] = [
  { id: 'cabinet', label: '柜侧', x: -1.75, z: -1.55 },
  { id: 'sofa', label: '沙发后', x: 1.45, z: 1.3 },
  { id: 'table', label: '桌下', x: 1.35, z: -0.45 },
];
/** 每个搜索点对应的发现台词；A 一开始在门边，B 藏在柜侧。 */
const LESSON_POINT_DISCOVERY: Record<string, string> = {
  cabinet: '柜侧发现被困者 B。靠近后按住 E 牵引，带到门口交接。',
  sofa: '沙发后没有发现人，但区域已排查。继续检查其余位置。',
  table: '桌下已检查，没有遗漏。完成全部点位后做搜索标记。',
};
let lessonActionsSig = '';
let lessonAlarmDone = false;
let lessonReportSent = false;
let lessonDoorMeasured = false;
let lessonDoorCooled = false;
let lessonDoorControlled = false;
let lessonAt202Door = false;
let lessonReturnStarted = false;
/** 点击“前往”后沿路线自动续走；遇到决策点、目标房间或手动输入时停下。 */
let lessonAutoRoute = false;
let lessonAutoPauseUntil = 0;
const lessonEncounterSeen = new Set<string>();

/* ------------------------- 202 救援实验运行态 ------------------------- */

const LAB_ROOM = 'room-202-F1';
const LAB_CORRIDOR = 'corridor-F1';
const labEvidence: RescueLabEvidence = {
  doorOpened: false,
  lowStanceSeconds: 0,
  searchCount: 0,
  firstConfirmAt: null,
  secondConfirmAt: null,
};
let labElapsed = 0;
let labCheckpoints: RescueLabCheckpoints = { door: null, firstRescue: null, secondRescue: null };
let labPanel: RescueLabPanelApi | null = null;
/** 居民列表里的“牵/背”是持续意图：自动走到身边后执行所选动作。 */
let pendingLabRescue: { id: string; verb: RescueVerb } | null = null;
/** 上一次 HUD 的危险阶段；null 表示回溯后需重建基线。 */
let labFeedback: RescueLabFeedbackState | null = null;
/** 门板回燃前兆只提示一次；回溯/重开后可以再次提示。 */
let labDoorWarned = false;
/** 无线电去重与冷却；检查点会一起恢复。 */
let labRadioState: LabRadioState = { seenAt: {}, lastAt: -6 };
let labRadioLine = '';
let labRadioTone: 'info' | 'warn' | 'danger' = 'info';
/** 班组接应状态；检查点会一起恢复。 */
let labCrew: LabCrewState = {
  phase: 'idle',
  residentId: null,
  elapsed: 0,
  handoffs: 0,
  hold: { active: false, closed: false, cooling: 0 },
};
/** 玩家在门口等待班组冷却门板的累计秒数；只用于复盘事实，不参与状态机。 */
let labCrewWait = 0;
/** 班组指令回执：在模拟时间内短暂覆盖面板上的班组行，形成“指令—执行—回报”闭环。 */
let labCrewReceipt = '';
let labCrewReceiptUntil = 0;
function setLabCrewReceipt(text: string, seconds = 6): void {
  labCrewReceipt = text;
  labCrewReceiptUntil = labElapsed + seconds;
}

function labFeedbackResident(item: ResidentState): RescueLabFeedbackResident {
  return {
    id: item.id,
    displayName: residentDisplayName(item),
    health: item.health,
    panic: item.panic,
    dead: item.dead,
    rescued: item.rescued,
    escorted: item.escorted,
    hidden: item.hidden,
    discovered: findResident(item, actor),
    mood: item.mood,
  };
}

function resetLabFeedbackBaseline(): void {
  if (!isRescueLab || !crowd) {
    labFeedback = null;
    return;
  }
  labFeedback = labRuntime?.createRescueLabFeedbackState(
    actor.air,
    crowd.residents.map(labFeedbackResident)
  ) ?? null;
}

function isLab202Link(link: RoomLink | null | undefined): boolean {
  return Boolean(
    link?.kind === 'door' &&
      ((link.a === LAB_CORRIDOR && link.b === LAB_ROOM) ||
        (link.b === LAB_CORRIDOR && link.a === LAB_ROOM))
  );
}

function lab202Link(): RoomLink | null {
  return def.building.links.find((link) => isLab202Link(link)) ?? null;
}

function captureLabCheckpoint(kind: RescueLabCheckpointKind): RescueLabCheckpoint {
  if (!labRuntime) throw new Error('rescue lab runtime not loaded');
  return labRuntime.createRescueLabCheckpoint(kind, {
    def,
    director,
    windCursor,
    actor,
    crowd: crowd as CrowdState,
    openedLinks: [...openedLinks],
    currentRoom,
    position: { x: actor.x, z: actor.z },
    elapsed: labElapsed,
    evidence: { ...labEvidence },
    loadout,
    usedPropIds: [...usedProps],
    walkedLinkIds: [...walkedLinkIds],
    search: {
      searchedPointIds: [...lessonSearchedPoints],
      progress: searchProgress ? { ...searchProgress } : null,
    },
    radio: structuredClone(labRadioState),
    crew: structuredClone(labCrew),
  });
}

function ensureLabDoorCheckpoint(refresh = false): void {
  if (!isRescueLab || (labCheckpoints.door && !refresh)) return;
  if (!labRuntime) {
    void loadRescueLabRuntime().then(() => ensureLabDoorCheckpoint(refresh));
    return;
  }
  labCheckpoints = { ...labCheckpoints, door: captureLabCheckpoint('door') };
}

function restoreLabCheckpoint(kind: RescueLabCheckpointKind): void {
  if (!isRescueLab) return;
  const checkpoint = labCheckpoints[kind];
  if (!checkpoint || !checkpoint.crowd) return;

  def = structuredClone(checkpoint.def);
  director = structuredClone(checkpoint.director);
  windCursor = checkpoint.windCursor ?? 0;
  actor = structuredClone(checkpoint.actor);
  paintStance();
  crowd = structuredClone(checkpoint.crowd);
  household = null;
  loadout = structuredClone(checkpoint.loadout);
  actor.x = checkpoint.position.x;
  actor.z = checkpoint.position.z;
  currentRoom = checkpoint.currentRoom;
  labElapsed = checkpoint.elapsed;
  Object.assign(labEvidence, checkpoint.evidence);
  if (kind === 'door') {
    // 回到开门前：清掉上一分支留下的门控结果，允许重新判断或冷却。
    delete labEvidence.doorRiskAtOpen;
    delete labEvidence.doorTempAtOpen;
    delete labEvidence.doorWetAtOpen;
    delete labEvidence.doorBackdraftPending;
    delete labEvidence.backdraft;
    delete labEvidence.doorOpenSeconds;
    delete labEvidence.doorClosedCount;
    delete labEvidence.radioHeard;
    delete labEvidence.crewHandoffs;
    delete labEvidence.crewHoldUsed;
    delete labEvidence.crewHoldClosedCount;
    delete labEvidence.crewHoldClosedSeconds;
    delete labEvidence.crewReopenDelay;
    delete labEvidence.crewCloseOrders;
    delete labEvidence.crewSearches;
    delete labEvidence.crewUncertain;
    labEvidence.doorCooledSeconds = 0;
    labEvidence.corridorSmokePeak = 0;
  }
  labDoorWarned = false;
  labRadioState = checkpoint.radio
    ? structuredClone(checkpoint.radio)
    : labRuntime?.createLabRadioState() ?? { seenAt: {}, lastAt: -6 };
  labRadioLine = '';
  labRadioTone = 'info';
  labCrew = checkpoint.crew
    ? structuredClone(checkpoint.crew)
    : labRuntime?.createLabCrewState() ?? {
        phase: 'idle',
        residentId: null,
        elapsed: 0,
        handoffs: 0,
        hold: { active: false, closed: false, cooling: 0 },
      };
  if (!labCrew.hold) labCrew = { ...labCrew, hold: { active: false, closed: false, cooling: 0 } };
  labCrewWait = 0;
  labCrewReceipt = '';
  labCrewReceiptUntil = 0;
  lessonSearchedPoints.clear();
  for (const id of checkpoint.search.searchedPointIds) lessonSearchedPoints.add(id);
  usedProps.clear();
  for (const id of checkpoint.usedPropIds) usedProps.add(id);
  walkedLinkIds.clear();
  for (const id of checkpoint.walkedLinkIds ?? []) walkedLinkIds.add(id);

  openedLinks.clear();
  for (const id of checkpoint.openedLinks) openedLinks.add(id);
  for (const link of def.building.links) {
    if (link.kind === 'breach') link.sealed = !openedLinks.has(link.id);
    if (link.kind === 'door') {
      const open = openedLinks.has(link.id);
      const a = def.building.rooms[link.a]?.room;
      const b = def.building.rooms[link.b]?.room;
      if (a) a.openings.door.open = open;
      if (b) b.openings.door.open = open;
    }
  }

  // 回到较早分支后，丢弃更晚时间线的节点，避免把旧快照当成当前进度。
  if (labRuntime) {
    labCheckpoints = labRuntime.checkpointsAfterRescueLabRestore(labCheckpoints, kind);
  }

  ended = false;
  quizOpen = false;
  resetLabFeedbackBaseline();
  pendingEncounterLink = null;
  pendingLessonRescue = null;
  pendingLessonSearchPoint = null;
  pendingConfirmId = null;
  pendingTransitLink = null;
  activePathLinkId = null;
  transitAction = null;
  stairWalk = null;
  routeQueue = [];
  accessFeetY = null;
  lastDoorLinkId = null;
  lastMove = null;
  moveVelocity = { x: 0, z: 0 };
  autoFollowing = false;
  pendingFace = false;
  doorPushHold = false;
  doorPushLinkId = null;
  doorPushOriginRoom = null;
  rescueHold = false;
  rescueProgress = null;
  pendingLabRescue = null;
  searchHold = false;
  searchProgress = null;
  spraying = false;
  sprayAccumulator = 0;
  sprayTarget = null;
  sprayTargetWorld = null;
  sprayTargetScreen = null;
  fadeLock = false;
  document.getElementById('scene-fade')?.classList.remove('show');
  clearAutoPathOnly();
  stairFeetY = currentRoom.startsWith('stair') ? stairEntryFeetY(roomFloor(currentRoom)) : null;
  acc = 0;
  loop?.reset();

  floorKey = '';
  floorPlan = null;
  ensureFloorPlan();
  roomLabelCache = roomLabels();
  visitedTarget = currentRoom === def.targetRoom || (crowd?.rescued ?? 0) > 0;
  residentsSig = '';
  toolsSig = '';
  actions.length = 0;
  actionSeq = 0;
  lostIds.clear();
  exposureSamples.length = 0;
  lastSampleT = -1;
  seenEvents = director.events.length;
  zoneEventCursor = 0;
  zoneWatchRoom = null;
  evacAnnounced = false;
  out.outcome.classList.remove('show');
  labPanel?.hideResult();
  renderZones();
  recalcRoutes();
  syncResidents();
  refreshTools();
  syncPanelTab();
  updateHud();
  addLog(`已回到${kind === 'door' ? '开门前' : kind === 'firstRescue' ? '第一次救援前' : '第二次救援前'}。`, 'ok');
}

function restartRescueLab(): void {
  window.location.assign('./building.html?scenario=202-rescue');
}

function showRescueLabResult(): void {
  if (!isRescueLab || !crowd || !labRuntime) return;
  const evidence: RescueLabEvidence = {
    ...labEvidence,
    searchedSectors: [...lessonSearchedPoints],
  };
  const result = labRuntime.evaluateRescueLab({
    elapsed: labElapsed,
    air: actor.air,
    downed: actor.downed,
    residents: crowd.residents.map((resident) => ({
      id: resident.id,
      health: resident.health,
      dead: resident.dead,
      rescued: resident.rescued,
      escorted: resident.escorted,
      hidden: resident.hidden,
    })),
    evidence,
  });
  if (result.status === 'playing') return;
  ended = true;
  routeQueue = [];
  clearAutoPathOnly();
  stopSceneActions();
  rescueHold = false;
  searchHold = false;
  searchProgress = null;
  updateHud();
  labPanel?.showResult(
    result,
    evidence,
    labElapsed,
    actor.air,
    labCheckpoints,
    crowd.residents.map((resident) => ({
      x: resident.x,
      z: resident.z,
      state: resident.rescued ? 'rescued' : resident.dead ? 'lost' : 'waiting',
      label: residentDisplayName(resident),
    }))
  );
}

function lessonAt(at = roomOf(targetRoom()).t): number {
  return Number.isFinite(at) ? at : 0;
}

function rememberLessonAction(
  actionId: string,
  options: { hazard?: boolean } = {}
): void {
  if (!lessonProgress) return;
  lessonProgress = recordLessonAction(lessonProgress, actionId, lessonAt(), options);
  updateHud();
}

function lessonActionDone(actionId: string): boolean {
  return Boolean(lessonProgress?.actions[actionId]);
}

/** 202 门温：读取走廊侧房门附近的真实热量，兜底使用教学初值。 */
function lesson202DoorTemp(): number {
  const corridor = def.building.rooms['corridor-F1']?.room;
  if (!corridor) return 0.55;
  const link = def.building.links.find(
    (item) =>
      item.kind === 'door' &&
      ((item.a === 'corridor-F1' && item.b === 'room-202-F1') ||
        (item.b === 'corridor-F1' && item.a === 'room-202-F1'))
  );
  const ports = link ? doorPort(def.building, link) : null;
  if (!link || !ports) return 0.55;
  const port = link.a === 'corridor-F1' ? ports.a : ports.b;
  let gx: number;
  let gy: number;
  if (port.side === 'east' || port.side === 'west') {
    gx = port.side === 'east' ? corridor.config.cols - 1 : 0;
    gy = Math.max(0, Math.min(corridor.config.rows - 1, Math.round(port.offset + 3.5)));
  } else {
    gx = Math.max(0, Math.min(corridor.config.cols - 1, Math.round(port.offset + 3.5)));
    gy = port.side === 'south' ? 0 : corridor.config.rows - 1;
  }
  const cell = corridor.cells[gy * corridor.config.cols + gx];
  const measured = clamp01(cell?.heat ?? 0.55);
  // 教学场景只模拟 202 起火；走廊门温用固定基准补足未做串烟模拟的部分。
  return lessonDoorCooled ? Math.min(0.28, measured) : Math.max(0.48, measured);
}

/** 居民楼梯口烟量；低姿决策必须基于现场，而不是固定剧情标志。 */
function lessonSmokeAtStairDoor(): number {
  const roomId = currentRoom === 'room-201-F1' ? 'corridor-F1' : currentRoom;
  const room = def.building.rooms[roomId]?.room;
  if (!room) return smokeTrainingRoomSmoke(roomId, 0.4);
  let sum = 0;
  let count = 0;
  for (const [index, cell] of room.cells.entries()) {
    const x = index % room.config.cols;
    const y = Math.floor(index / room.config.cols);
    if (x < 4 || y < 4) continue;
    sum += cell.smoke;
    count += 1;
  }
  const measured = count ? sum / count : 0;
  if (!smokeTrainingMode) return Math.max(0.42, measured);
  // 专项训练让楼梯段也有清晰的烟量梯度；原居民剧情仍沿用 0.42 决策基准。
  return smokeTrainingRoomSmoke(roomId, measured);
}

function closeLessonDialog(): void {
  lessonDialog?.close();
  quizOpen = false;
  pendingEncounterLink = null;
  acc = 0;
  updateHud();
}

function cancelLessonModal(encounterId?: string): void {
  document.dispatchEvent(new Event('lesson-modal-close'));
  if (encounterId) lessonEncounterSeen.delete(encounterId);
  quizOpen = false;
  pendingEncounterLink = null;
  pendingTransitLink = null;
  activePathLinkId = null;
  routeQueue = [];
  lessonAutoRoute = false;
  clearAutoPathOnly();
  acc = 0;
  updateHud();
}

function openLessonAlarm(): void {
  if (!lessonRole || !lessonDialog) return;
  quizOpen = true;
  acc = 0;
  pendingEncounterLink = null;
  const reportPrefix = lessonRole === 'resident' ? 'alarm:' : 'radio:';
  const checked = Object.keys(lessonProgress?.actions ?? {}).filter((id) =>
    id.startsWith(reportPrefix)
  );
  lessonDialog.openAlarm(
    lessonRole,
    (selected) => {
      quizOpen = false;
      for (const actionId of selected) rememberLessonAction(actionId);
      const complete =
        lessonRole === 'resident'
          ? ['alarm:address', 'alarm:floor-fire', 'alarm:trapped'].every((id) =>
              selected.includes(id) || lessonActionDone(id)
            )
          : ['radio:location', 'radio:fire', 'radio:trapped', 'radio:need'].every((id) =>
              selected.includes(id) || lessonActionDone(id)
            );
      if (lessonRole === 'resident') {
        lessonAlarmDone = complete;
        addLog(
          complete
            ? '119 报警信息已补全：地址、楼层火情和被困位置。'
            : '报警已记录，但还有漏项；可随时点击“补报信息”。',
          complete ? 'ok' : 'danger'
        );
      } else {
        lessonReportSent = complete;
        addLog(
          complete
            ? '到场报告已完整发送：位置、火情、被困与支援需求。'
            : '到场报告还有漏项；可随时点击“补报信息”。',
          complete ? 'ok' : 'danger'
        );
      }
      acc = 0;
      updateHud();
    },
    () => cancelLessonModal(),
    checked
  );
}

function currentLessonEncounter(): LessonEncounter | null {
  if (!isLesson || !lessonRole || lessonTaskCompleted || ended) return null;
  const destination = pendingEncounterLink
    ? pendingEncounterLink.a === currentRoom
      ? pendingEncounterLink.b
      : pendingEncounterLink.a
    : null;
  const encounter = encounterFor({
    role: lessonRole,
    currentRoom,
    destinationId: destination,
    doorTemp: lesson202DoorTemp(),
    air: actor.air,
    rescued: crowd?.rescued ?? 0,
    taskCompleted: lessonTaskCompleted,
  });
  if (!encounter || lessonEncounterSeen.has(encounter.id)) return null;
  if (encounter.id === 'firefighter-air-return' && lessonReturnStarted) return null;
  if (encounter.id === 'resident-stair-smoke' && lessonShelterStage > 0) return null;
  return encounter;
}

function showLessonEncounter(encounter: LessonEncounter): void {
  if (!lessonDialog) return;
  lessonEncounterSeen.add(encounter.id);
  lessonAutoRoute = false;
  quizOpen = true;
  acc = 0;
  lessonDialog.openEncounter(
    encounter,
    (choice) => applyEncounterChoice(encounter, choice),
    () => cancelLessonModal(encounter.id)
  );
}

function applyEncounterChoice(encounter: LessonEncounter, choice: EncounterChoice): void {
  quizOpen = false;
  acc = 0;
  if (choice.hazard) {
    const hazardId =
      choice.id === 'run-through'
        ? 'route:run-smoke'
        : choice.id === 'open-now'
          ? 'door:unmeasured-open'
          : 'air:ignore-warning';
    rememberLessonAction(hazardId, { hazard: true });
  }
  if (choice.exposure) {
    actor.exposure.smoke = clamp01(actor.exposure.smoke + choice.exposure);
  }
  if (choice.doorTemp !== undefined) {
    const room = def.building.rooms['room-202-F1']?.room;
    if (room) {
      for (const cell of room.cells) {
        cell.heat = clamp01(cell.heat + choice.doorTemp! * 0.35);
      }
    }
    lessonDoorCooled = choice.id === 'cool-control';
  }
  if (choice.stance) {
    actor.stance = choice.stance;
    paintStance();
    if (choice.stance === 'low') rememberLessonAction('route:low-stance');
  }
  if (choice.travel) {
    const ticks = Math.max(1, Math.round(choice.travel / FIXED_DT));
    for (let i = 0; i < ticks; i++) advanceWorld(FIXED_DT, false);
  }

  if (choice.shelter && lessonRole === 'resident') {
    pendingEncounterLink = null;
    routeQueue = [];
    returnToLessonRoom201();
    return;
  }

  if (choice.returnRoute && lessonRole === 'firefighter') {
    const total = crowd?.residents.length ?? 0;
    if ((crowd?.rescued ?? 0) < total) {
      pendingEncounterLink = null;
      addLog('202 仍有被困者未完成交接，不能提前返程。先完成搜索与门口确认。', 'danger');
      updateHud();
      return;
    }
    rememberLessonAction('air:return');
    lessonReturnStarted = true;
    lessonTaskCompleted = true;
    pendingEncounterLink = null;
    const route = findRoutes(def.building, currentRoom, def.startRoom, actor, 1)[0];
    if (route) startRouteQueue(route);
    else addLog('找不到返回一层的路线，请沿来路撤离。', 'danger');
    updateHud();
    return;
  }

  const link = pendingEncounterLink;
  pendingEncounterLink = null;
  if (!choice.proceed || !link) {
    if (!choice.proceed) {
      routeQueue = [];
      lessonAutoRoute = false;
    }
    updateHud();
    return;
  }

  if (encounter.id === 'firefighter-hot-door') {
    if (choice.id === 'cool-control') {
      lessonDoorMeasured = true;
      lessonDoorCooled = true;
      lessonDoorControlled = true;
      for (const id of ['door:measure', 'door:cool', 'door:control']) {
        rememberLessonAction(id);
      }
    } else if (choice.id === 'open-now') {
      lessonDoorControlled = true;
    }
  }

  // 居民在楼梯口做出决策后，当前连接继续；消防热门完成门控后再通行。
  if (link.kind === 'stair') {
    beginAccessApproach(link, routeQueue.length > 0 || true);
  } else {
    takeLessonDoor(link, true);
  }
  updateHud();
}

/** 居民放弃穿烟：沿走廊回到 201，并进入封门待援阶段。 */
function returnToLessonRoom201(): void {
  if (!floorPlan) ensureFloorPlan();
  const route = findRoutes(def.building, currentRoom, 'room-201-F1', actor, 1)[0];
  if (route && currentRoom !== 'room-201-F1') {
    // 回程只做空间切换，不重复触发“前方有烟”的对话框。
    lessonShelterStage = 1;
    startRouteQueue(route);
    const first = route.steps[0];
    if (first?.kind === 'door') {
      // 队列会把同层门直接快进；到达 201 后由 finishWalk/advance 保持阶段。
    }
    addLog('你退回 201，先关门隔烟。', 'info');
  } else {
    currentRoom = 'room-201-F1';
    lessonShelterStage = 1;
    actor.x = 1.2;
    actor.z = 1.4;
    floorKey = '';
    ensureFloorPlan();
    addLog('你退回 201，先关门隔烟。', 'info');
    updateHud();
  }
}

/** 教学关唯一的门/楼梯准入判断；返回 false 表示已拦下并打开决策。 */
function allowLessonAccess(link: RoomLink, proceed: () => void): boolean {
  if (!isLesson || ended) return true;

  if (lessonRole === 'resident' && lessonShelterStage === 0 && !smokeTrainingMode) {
    const goingTowardExit =
      currentRoom === 'room-201-F1' ||
      currentRoom === 'corridor-F1' ||
      currentRoom === 'stair-F1' ||
      link.a === 'stair-F0' ||
      link.b === 'stair-F0';
    if (
      goingTowardExit &&
      (link.kind === 'stair' ||
        link.a === 'corridor-F1' ||
        link.b === 'corridor-F1' ||
        link.a === 'stair-F1' ||
        link.b === 'stair-F1') &&
      lessonSmokeAtStairDoor() >= 0.08 &&
      !lessonActionDone('route:low-stance') &&
      !lessonActionDone('route:run-smoke') &&
      !lessonEncounterSeen.has('resident-stair-smoke')
    ) {
      pendingEncounterLink = link;
      pendingTransitLink = null;
      activePathLinkId = null;
      const encounter = encounterFor({
        role: 'resident',
        currentRoom,
        destinationId: link.a === currentRoom ? link.b : link.a,
      });
      if (encounter) {
        showLessonEncounter(encounter);
        return false;
      }
      pendingEncounterLink = null;
    }
  }

  if (
    lessonRole === 'firefighter' &&
    !lessonTaskCompleted &&
    !lessonDoorControlled &&
    link.kind === 'door' &&
    currentRoom === 'corridor-F1' &&
    (link.a === 'corridor-F1' || link.b === 'corridor-F1') &&
    (link.a === 'room-202-F1' || link.b === 'room-202-F1') &&
    lesson202DoorTemp() >= 0.3 &&
    !lessonEncounterSeen.has('firefighter-hot-door')
  ) {
    pendingEncounterLink = link;
    pendingTransitLink = null;
    activePathLinkId = null;
    const encounter = encounterFor({
      role: 'firefighter',
      currentRoom,
      destinationId: 'room-202-F1',
      doorTemp: lesson202DoorTemp(),
    });
    if (encounter) {
      showLessonEncounter(encounter);
      return false;
    }
    pendingEncounterLink = null;
  }

  proceed();
  return true;
}

function takeLessonDoor(link: RoomLink, keepQueue = false): void {
  const proceed = () => {
    if (link.kind === 'door') {
      // 教学门使用真实门口接近与穿门，避免整段路线瞬移。
      beginAccessApproach(link, keepQueue);
    } else {
      beginAccessApproach(link, keepQueue);
    }
  };
  allowLessonAccess(link, proceed);
}

function takeLessonStair(link: RoomLink, direction: 1 | -1): void {
  if (link.kind !== 'stair') return;
  const proceedStair = () => {
    pendingEncounterLink = null;
    routeQueue = [];
    if (currentRoom.startsWith('stair')) {
      pendingTransitLink = link;
      startStairWalk(direction, true);
      if (!stairWalk) {
        pendingTransitLink = null;
        // 某些楼梯连接在图中只有楼层切换语义；教学关直接完成这一梯段。
        finishLessonStairTransition(link);
      }
      return;
    }
    // 从走廊进入楼梯间：先穿过楼梯门，下一次点击再爬梯段。
    startTransitAction(link, true);
  };
  allowLessonAccess(link, proceedStair);
}

/** 教学楼梯的兜底楼层切换：保持与真实梯段相同的落点、日志和结算检查。 */
function finishLessonStairTransition(link: RoomLink): void {
  const otherId = link.a === currentRoom ? link.b : link.a;
  if (!otherId.startsWith('stair')) return;
  currentRoom = otherId;
  actor.x = SHAFT_ANCHOR_X;
  actor.z = SHAFT_ANCHOR_Z;
  stairFeetY = stairEntryFeetY(roomFloor(currentRoom));
  floorKey = '';
  ensureFloorPlan();
  syncPanelTab();
  addLog(`沿楼梯到达 ${roomDisplayName(currentRoom)}`, 'ok');
  recalcRoutes();
  updateHud();
  checkOutcome();
}

/** 教学按钮的接近阶段：只负责走到点位，真正的搜索/牵引仍需玩家确认。 */
function beginLessonApproach(request: { kind: 'search'; pointId: string } | { kind: 'rescue'; residentId: string }): void {
  const room = floorPlan?.byId[currentRoom];
  if (!room || currentRoom !== 'room-202-F1') {
    addLog('进入 202 后才能靠近搜索。', 'danger');
    return;
  }
  let target: { x: number; z: number } | null = null;
  if (request.kind === 'search') {
    const point = LESSON_SEARCH_POINTS.find((item) => item.id === request.pointId);
    if (!point) return;
    if (Math.hypot(point.x - actor.x, point.z - actor.z) <= 1.8) {
      if (searchProgress?.id !== point.id) searchProgress = null;
      searchHold = true;
      return;
    }
    // 搜索点可能贴近沙发/柜侧；停在交互半径内的近侧，不要求走到家具中心。
    const dx = actor.x - point.x;
    const dz = actor.z - point.z;
    const len = Math.hypot(dx, dz) || 1;
    target = {
      x: Math.max(-2.45, Math.min(2.45, point.x + (dx / len) * 1.15)),
      z: Math.max(-2.45, Math.min(2.45, point.z + (dz / len) * 1.15)),
    };
    pendingLessonSearchPoint = point.id;
    pendingLessonRescue = null;
  } else {
    const resident = crowd?.residents.find((item) => item.id === request.residentId);
    if (!resident) return;
    target = {
      x: Math.max(-2.45, Math.min(2.45, resident.x - 0.75)),
      z: Math.max(-2.45, Math.min(2.45, resident.z)),
    };
    pendingLessonRescue = resident.id;
    pendingLessonSearchPoint = null;
  }
  clearAutoPathOnly();
  routeQueue = [];
  if (!startAutoWalk(toGlobal(room, { x: actor.x, z: actor.z }), toGlobal(room, target))) {
    pendingLessonSearchPoint = null;
    pendingLessonRescue = null;
    addLog('无法自动靠近，请用 WASD 或方向键走到目标旁边。', 'danger');
  } else {
    showCaption('消防员', request.kind === 'search' ? '正在接近搜索点。到位后按 E 或点击排查。' : '正在靠近被困者。到位后按住 E 牵引。');
    updateHud();
  }
}

/** 教学动作按钮；具体按钮由 renderLessonActions 按阶段给出。 */
function runLessonAction(action: string): void {
  if (!lessonRole || ended) return;
  if (action === 'alarm' || action === 'radio') {
    openLessonAlarm();
    return;
  }
  if (action === 'approach-202') {
    const link = def.building.links.find(
      (item) =>
        item.kind === 'door' &&
        ((item.a === 'corridor-F1' && item.b === 'room-202-F1') ||
          (item.b === 'corridor-F1' && item.a === 'room-202-F1'))
    );
    if (link) {
      routeQueue = [];
      beginAccessApproach(link, true);
    }
    return;
  }
  if (action === 'next-route') {
    lessonAutoRoute = true;
    lessonAutoPauseUntil = 0;
    takeRoute(0);
    return;
  }
  if (action === 'measure-door') {
    lessonDoorMeasured = true;
    rememberLessonAction('door:measure');
    showCaption('消防员', `门温 ${(lesson202DoorTemp() * 100).toFixed(0)}%，偏高。先冷却，再侧身控门。`);
    addLog(`门温 ${(lesson202DoorTemp() * 100).toFixed(0)}%：偏高，继续冷却并控制开门。`, 'info');
    updateHud();
    return;
  }
  if (action === 'cool-door') {
    if (!lessonDoorMeasured) {
      addLog('先测温，再决定是否冷却。', 'danger');
      return;
    }
    lessonDoorCooled = true;
    rememberLessonAction('door:cool');
    const room = def.building.rooms['room-202-F1']?.room;
    for (const cell of room?.cells ?? []) cell.heat = clamp01(cell.heat - 0.12);
    showCaption('消防员', '门板已降温。保持侧身，小幅度控制开门。');
    addLog('门板已冷却，开门时保持侧身并控制幅度。', 'ok');
    updateHud();
    return;
  }
  if (action === 'control-door') {
    if (!lessonDoorMeasured || !lessonDoorCooled) {
      addLog('热门处置顺序：先测温，再冷却，最后控制开门。', 'danger');
      return;
    }
    lessonDoorControlled = true;
    rememberLessonAction('door:control');
    showCaption('消防员', '门已受控打开。先观察上层烟气，再低姿进入搜索。');
    addLog('门已受控打开，可以进入 202。', 'ok');
    const link = def.building.links.find(
      (item) =>
        item.kind === 'door' &&
        ((item.a === 'corridor-F1' && item.b === 'room-202-F1') ||
          (item.b === 'corridor-F1' && item.a === 'room-202-F1'))
    );
    if (link) {
      routeQueue = [];
      pendingEncounterLink = null;
      beginAccessApproach(link, false);
    }
    return;
  }
  if (action === 'search-corners') {
    // 低帧率下玩家/自动化可能连点；路径尚未结束时不要重设目标，避免反复取消接近。
    if (autoWalk && pendingLessonSearchPoint) return;
    if (currentRoom !== 'room-202-F1') {
      addLog('进入 202 后才能排查角落。', 'danger');
      return;
    }
    const point = nearestSearchPoint(LESSON_SEARCH_POINTS, lessonSearchedPoints, actor, 1.8);
    if (point) {
      pendingLessonSearchPoint = null;
      if (searchProgress?.id !== point.id) searchProgress = null;
      searchHold = true;
      return;
    }
    const next = LESSON_SEARCH_POINTS.find((item) => !lessonSearchedPoints.has(item.id));
    if (next) beginLessonApproach({ kind: 'search', pointId: next.id });
    return;
  }
  if (action.startsWith('search-point:')) {
    const point = LESSON_SEARCH_POINTS.find((item) => item.id === action.slice('search-point:'.length));
    if (!point || lessonSearchedPoints.has(point.id)) return;
    if (Math.hypot(point.x - actor.x, point.z - actor.z) > 1.8) {
      beginLessonApproach({ kind: 'search', pointId: point.id });
      return;
    }
    if (searchProgress?.id !== point.id) searchProgress = null;
    searchHold = true;
    pendingLessonSearchPoint = null;
    return;
  }
  if (action === 'mark-search') {
    if (currentRoom !== 'room-202-F1' || !lessonCornersChecked) {
      addLog('先完成 202 角落排查，再做搜索标记。', 'danger');
      return;
    }
    lessonMarked202 = true;
    rememberLessonAction('search:mark');
    showCaption('消防员', '202 已标记为主要区域排查完成。靠近被困者，带至门口交接。');
    addLog('202 门口已做搜索标记：主要区域已排查。', 'ok');
    updateHud();
    return;
  }
  if (action === 'shelter-close') {
    rememberLessonAction('shelter:close-door');
    showCaption('201 住户', '先关门隔烟。用湿毛巾或衣物堵住门缝，再退到窗边。');
    addLog('房门已关闭，用湿毛巾或衣物封堵门缝。', 'ok');
    updateHud();
    return;
  }
  if (action === 'shelter-seal') {
    if (!lessonActionDone('shelter:close-door')) {
      addLog('先退回房间并关门。', 'danger');
      return;
    }
    rememberLessonAction('shelter:seal-gap');
    showCaption('201 住户', '门缝已封堵。保持低姿，到窗口发出清晰的求救信号。');
    addLog('门缝已封堵，尽量停留在较低、靠窗口的位置。', 'ok');
    updateHud();
    return;
  }
  if (action === 'window-signal') {
    if (!lessonActionDone('shelter:seal-gap')) {
      addLog('先关门并封堵门缝，再到窗口求救。', 'danger');
      return;
    }
    rememberLessonAction('shelter:window-signal');
    showCaption('201 住户', '已在窗口发出求救信号。保持低姿、电话畅通，等待救援。');
    addLog('已到窗口挥动亮色衣物并呼救，保持电话畅通。', 'ok');
    lessonTaskCompleted = true;
    updateHud();
    checkOutcome();
    return;
  }
  if (action === 'air-return') {
    const total = crowd?.residents.length ?? 0;
    if ((crowd?.rescued ?? 0) <= 0) {
      addLog('至少完成一名被困者交接后再报告返程。', 'danger');
      return;
    }
    if ((crowd?.rescued ?? 0) < total) {
      addLog('202 仍有被困者未完成交接，先完成搜救与门口确认。', 'danger');
      return;
    }
    rememberLessonAction('air:return');
    lessonReturnStarted = true;
    lessonTaskCompleted = true;
    pendingEncounterLink = null;
    routeQueue = [];
    showCaption('消防员', '报告指挥：两名被困者已交接，空呼接近警戒，立即沿原路撤回一层。');
    addLog('报告：202 搜救与交接完成，开始沿原路返回一层。', 'ok');
    lessonAutoRoute = true;
    lessonAutoPauseUntil = performance.now() + 900;
    updateHud();
    checkOutcome();
    return;
  }
  if (action === 'return-exit') {
    lessonTaskCompleted = true;
    const route = findRoutes(def.building, currentRoom, def.startRoom, actor, 1)[0];
    if (route) startRouteQueue(route);
    return;
  }
  if (action === 'lesson-confirm-a' || action === 'lesson-confirm-b') {
    const id = action === 'lesson-confirm-a' ? 'lesson-202-a' : 'lesson-202-b';
    requestConfirm(id);
    return;
  }
  if (action === 'lesson-rescue-a' || action === 'lesson-rescue-b') {
    const id = action === 'lesson-rescue-a' ? 'lesson-202-a' : 'lesson-202-b';
    if (autoWalk && pendingLessonRescue === id) return;
    const resident = crowd?.residents.find((item) => item.id === id);
    if (!resident) return;
    if (!lessonCornersChecked || !lessonMarked202) {
      addLog('先完成 202 角落排查与搜索标记，再牵引被困者。', 'danger');
      return;
    }
    const distance = Math.hypot(resident.x - actor.x, resident.z - actor.z);
    if (distance > 1.35) {
      beginLessonApproach({ kind: 'rescue', residentId: id });
      return;
    }
    // 到位后先进入持续牵引；重复点击同一人不会清空已有进度。
    pendingLessonRescue = null;
    if (rescueHold && rescueProgress?.id === id) return;
    rescueHold = true;
    rescueProgress = rescueProgress?.id === id ? rescueProgress : null;
    showCaption('消防员', `正在牵引${residentDisplayName(resident)}，保持位置；移动可中断。`);
  }
}

function lessonActionButton(
  id: string,
  label: string,
  hint = '',
  primary = false,
  disabled = false
): string {
  return `<button type="button" data-lesson-action="${id}" class="${primary ? 'primary' : ''}"${
    disabled ? ' disabled aria-busy="true"' : ''
  }>
    <b>${label}</b>${hint ? `<small>${hint}</small>` : ''}
  </button>`;
}

function finishLessonSearchPoint(point: SearchPoint): void {
  if (currentRoom !== LAB_ROOM || lessonSearchedPoints.has(point.id)) return;
  lessonSearchedPoints.add(point.id);
  pendingLessonSearchPoint = null;
  if (isRescueLab) {
    labEvidence.searchCount += 1;
    labEvidence.searchedSectors = [...lessonSearchedPoints];
    if (point.id === 'cabinet') {
      const hidden = crowd?.residents.find((item) => item.id === 'lab-202-b');
      if (hidden && !hidden.rescued) hidden.hidden = false;
    }
    const coverage = labRuntime?.labSectorCoverage(lessonSearchedPoints);
    addLog(
      coverage
        ? `已排查${point.label}（覆盖 ${coverage.covered.length}/${coverage.total}）。`
        : `已排查${point.label}。`,
      'ok'
    );
    syncResidents();
    updateHud();
    return;
  }
  const discovered = point.id === 'cabinet';
  if (discovered) {
    const hidden = crowd?.residents.find((item) => item.id === 'lesson-202-b');
    if (hidden && !hidden.rescued) hidden.hidden = false;
  }
  const remaining = LESSON_SEARCH_POINTS.filter((item) => !lessonSearchedPoints.has(item.id)).length;
  addLog(`已排查${point.label}。${LESSON_POINT_DISCOVERY[point.id] ?? ''}`, 'ok');
  showCaption('消防员', LESSON_POINT_DISCOVERY[point.id] ?? `${point.label}已排查。`);
  if (remaining === 0) {
    lessonCornersChecked = true;
    rememberLessonAction('search:202-complete');
    showCaption('消防员', '三处点位排查完成。先在门口做搜索标记，再靠近被困者实施牵引。');
    addLog('202 搜索完成：柜侧、沙发后、桌下均已检查。', 'ok');
  }
  syncResidents();
  updateHud();
}

function lessonNearestSearch(): SearchPoint | null {
  if (currentRoom !== LAB_ROOM) return null;
  if (isRescueLab) {
    // 实验用扇区覆盖：站进臂展并大致面向该侧，才允许按住 E 推进。
    if (!labRuntime) return null;
    const near = labRuntime.nearestLabSector(actor, lessonSearchedPoints);
    if (!near) return null;
    if (!labRuntime.labSectorFacing(actor, stage3d ? stage3d.cameraYaw() : 0, near.sector)) return null;
    return { id: near.sector.id, label: near.sector.label, x: near.sector.x, z: near.sector.z };
  }
  if (!isLesson || lessonRole !== 'firefighter') return null;
  return nearestSearchPoint(LESSON_SEARCH_POINTS, lessonSearchedPoints, actor, 1.8);
}

/** 站在未覆盖扇区旁但背对它时，给出可执行的转身提示，而不是静默无反应。 */
function labFacingHint(): LabSector | null {
  if (!isRescueLab || !labRuntime || currentRoom !== LAB_ROOM) return null;
  const near = labRuntime.nearestLabSector(actor, lessonSearchedPoints);
  if (!near) return null;
  return labRuntime.labSectorFacing(actor, stage3d ? stage3d.cameraYaw() : 0, near.sector)
    ? null
    : near.sector;
}

function updateLessonSearch(dt: number): boolean {
  const point = lessonNearestSearch();
  if (!searchHold || !point || movement.vector()) {
    searchHold = false;
    searchProgress = null;
    return false;
  }
  const next = advanceSearchProgress(searchProgress, point, dt);
  searchProgress = next.progress;
  if (next.completed) {
    searchHold = false;
    searchProgress = null;
    finishLessonSearchPoint(next.completed);
  }
  return true;
}

/** 门板温度随火场累积；延迟回燃兑现后立刻结算后果。 */
function stepLabDoorSim(): void {
  if (!isRescueLab || !labRuntime) return;
  const room = roomOf(LAB_ROOM);
  labRuntime.syncLabDoorHeat(room);
  if (labEvidence.doorBackdraftPending && room.backdraftAt !== null) {
    resolveLabBackdraft();
  }
}

/** 回燃不是结算面板里的数字，而是当场的热浪、居民伤情和火势扩大。 */
function resolveLabBackdraft(): void {
  if (!labRuntime) return;
  const state: LabDoorState = {
    open: true,
    risk: labEvidence.doorRiskAtOpen ?? 0.5,
    temp: labEvidence.doorTempAtOpen ?? 0.5,
    wet: labEvidence.doorWetAtOpen ?? 0,
    fuelRich: false,
    level: 'hot',
  };
  const flash = labRuntime.labDoorFlash(state);
  labEvidence.doorBackdraftPending = false;
  labEvidence.backdraft = true;
  if (currentRoom === LAB_ROOM || currentRoom === LAB_CORRIDOR) {
    actor.exposure.heat = clamp01(actor.exposure.heat + flash.heat);
    actor.air = clamp01(actor.air - flash.air);
  }
  if (crowd) {
    for (const resident of crowd.residents) {
      if (resident.rescued || resident.dead) continue;
      resident.health = Math.max(0.02, resident.health - flash.residentDamage);
      resident.panic = clamp01(resident.panic + flash.panic);
    }
  }
  addLog('开门瞬间回燃：热浪沿门洞扑出，火势扩大。', 'danger');
  showCaption('消防员', '回燃！后退、贴地，等热浪过去再进入。');
  audio.cue('alarm');
  syncResidents();
}

/** 站在指定房间的 202 门边（门内侧或走廊侧）。 */
function labDoorPointIn(roomId: string): boolean {
  if (!isRescueLab || currentRoom !== roomId || !floorPlan) return false;
  const link = lab202Link();
  if (!link) return false;
  const ports = doorPort(def.building, link);
  const plan = floorPlan.byId[roomId];
  const port = ports && plan ? (link.a === roomId ? ports.a : ports.b) : null;
  if (!plan || !port) return false;
  const point = entryPoint(plan, port, 0.9);
  return Math.hypot(actor.x - point.x, actor.z - point.z) <= 1.8;
}

/** 走廊侧门边：隔门冷却只在这里进行。 */
function labDoorNear(): boolean {
  return labDoorPointIn(LAB_CORRIDOR);
}

function labDoorAnyNear(): boolean {
  return labDoorPointIn(LAB_ROOM) || labDoorPointIn(LAB_CORRIDOR);
}

/**
 * 关门控烟：切断烟流，但门内重新进入缺氧闷烧，再开门要重新评估回燃。
 * byCrew 区分“烟量触发”与“班组按指令执行”，日志与回执不同。
 */
function closeLab202Door(byCrew = false, ordered = false): void {
  const link = lab202Link();
  if (!link) return;
  const a = def.building.rooms[link.a]?.room;
  const b = def.building.rooms[link.b]?.room;
  if (a) a.openings.door.open = false;
  if (b) b.openings.door.open = false;
  openedLinks.delete(link.id);
  labEvidence.doorClosedCount = (labEvidence.doorClosedCount ?? 0) + 1;
  stage3d?.setDoors([...openedLinks]);
  audio.cue('door');
  // 班组按指令关门的回执由 stepLabCrewSim 统一应用，这里只处理烟量触发与玩家手动关门。
  if (byCrew && !ordered) {
    labEvidence.crewHoldClosedCount = (labEvidence.crewHoldClosedCount ?? 0) + 1;
    addLog('班组按烟量关闭 202 门，切断烟流。', 'ok');
    setLabCrewReceipt('烟量到警戒线，已关门控烟。');
    showCaption('无线电', '走廊烟量高，班组关门控烟。');
  } else if (!byCrew) {
    addLog('202 门已关闭：烟流被切断，门内重新闷烧。', 'ok');
    showCaption('消防员', '门关上了，烟流被切断；再开门前先看门温。');
  }
  updateHud();
}

/** Q：只在门已打开且站在门边时关门；开门仍走 E，避免误触。 */
function toggleLab202Door(): void {
  if (!isRescueLab || !labDoorAnyNear()) return;
  const room = roomOf(LAB_ROOM);
  if (!room.openings.door.open) return;
  closeLab202Door();
}

/** 班组重开自己关上的门：先打湿门板，避免把热门重新拉开。 */
function crewOpenDoor(): void {
  const link = lab202Link();
  if (!link || !floorPlan) return;
  const room = roomOf(LAB_ROOM);
  room.openings.door.wet = Math.max(room.openings.door.wet, 0.7);
  room.openings.door.temp = Math.min(room.openings.door.temp, 0.12);
  const ports = doorPort(def.building, link);
  const plan = floorPlan.byId[currentRoom];
  const port = ports && plan ? (link.a === currentRoom ? ports.a : ports.b) : null;
  if (!port) return;
  openDoor(port);
  addLog('班组已冷却门板并打开 202 门。', 'ok');
  showCaption('无线电', '门板已冷却，班组开门。');
}

/** 切换班组守门：烟高时自动关门，玩家回到门口后冷却再开。 */
function toggleLabCrewHold(): void {
  if (!isRescueLab || !labRuntime) return;
  if (labRuntime.labCrewBusy(labCrew)) {
    addLog('班组正在执行指令，等回报后再切换守门。', 'danger');
    return;
  }
  const wasClosed = labCrew.hold.closed;
  labCrew = labRuntime.setLabCrewHold(labCrew, !labCrew.hold.active);
  if (labCrew.hold.active) labEvidence.crewHoldUsed = true;
  if (!labCrew.hold.active && wasClosed && !roomOf(LAB_ROOM).openings.door.open) {
    // 取消守门前把班组关上的门冷却打开，避免把玩家关在室内。
    crewOpenDoor();
    addLog('班组离开前已冷却并打开 202 门。', 'info');
  }
  addLog(
    labCrew.hold.active
      ? '班组已到门口守门：烟量高时会自动关门。'
      : '班组已取消守门，返回楼梯口。',
    'ok'
  );
  updateHud();
}

/** 班组空闲时才接受新指令；烟量过高时连门口都无法靠近。 */
function labCrewCommandable(): boolean {
  if (!labRuntime) return false;
  return !labRuntime.labCrewBusy(labCrew);
}

function labCrewSmokeBlocked(): boolean {
  if (!labRuntime) return false;
  return labRuntime.labCorridorSmoke(def.building).smoke >= labRuntime.LAB_CREW_SMOKE_LIMIT;
}

/** 把按需加载模块里的指令文案落到日志、字幕与面板回执上。 */
function applyLabCrewMessage(message: LabCrewMessage): void {
  addLog(message.log, message.tone);
  if (message.caption) showCaption(message.speaker ?? '无线电', message.caption);
  if (message.receipt) setLabCrewReceipt(message.receipt);
}

/** 指令：班组去把 202 门关上，完成后由无线电回执。 */
function orderLabCrewClose(): void {
  if (!isRescueLab || !labRuntime) return;
  const reason = !labCrewCommandable()
    ? 'busy'
    : !roomOf(LAB_ROOM).openings.door.open
      ? 'closed'
      : labCrewSmokeBlocked()
        ? 'smoke'
        : 'accepted';
  applyLabCrewMessage(labRuntime.labCrewCommandMessage('close', reason));
  if (reason !== 'accepted') return;
  labCrew = labRuntime.orderLabCrewClose(labCrew);
  labCrewReceipt = '';
  updateHud();
}

/** 指令：班组搜索尚未确认的扇区；遮挡位置仍会回报“无法确认”。 */
function orderLabCrewSearch(): void {
  if (!isRescueLab || !labRuntime) return;
  const missed = labRuntime.labSectorCoverage(lessonSearchedPoints).missed;
  const reason = !labCrewCommandable()
    ? 'busy'
    : missed.length === 0
      ? 'no-target'
      : !roomOf(LAB_ROOM).openings.door.open
        ? 'door-closed'
        : labCrewSmokeBlocked()
          ? 'smoke'
          : 'accepted';
  applyLabCrewMessage(labRuntime.labCrewCommandMessage('search', reason, missed.length));
  if (reason !== 'accepted') return;
  labCrew = labRuntime.orderLabCrewSearch(labCrew, missed.length);
  labCrewReceipt = '';
  updateHud();
}

/** 实验烟流：开门把 202 的烟带进走廊；关门后走廊缓慢排烟。 */
function stepLabFlow(dt: number): void {
  if (!isRescueLab || !labRuntime) return;
  labRuntime.stepLabSmoke(def.building, dt);
  const smoke = labRuntime.labCorridorSmoke(def.building).smoke;
  labEvidence.corridorSmokePeak = Math.max(labEvidence.corridorSmokePeak ?? 0, smoke);
  if (roomOf(LAB_ROOM).openings.door.open) {
    labEvidence.doorOpenSeconds = (labEvidence.doorOpenSeconds ?? 0) + dt;
  }
}

/** 班组搜索回报：能确认的扇区直接标为已覆盖；遮挡处只提示，不替玩家确认。 */
function completeLabCrewSearch(): void {
  if (!labRuntime || !crowd) return;
  const missed = labRuntime.labSectorCoverage(lessonSearchedPoints).missed;
  const uncertain: LabSector[] = [];
  const confirmed: LabSector[] = [];
  for (const sector of missed) {
    const hidden = crowd.residents.some(
      (item) =>
        item.hidden &&
        !item.dead &&
        !item.rescued &&
        Math.hypot(item.x - sector.x, item.z - sector.z) <= sector.radius
    );
    (hidden ? uncertain : confirmed).push(sector);
  }
  for (const sector of confirmed) lessonSearchedPoints.add(sector.id);
  labEvidence.crewSearches = (labEvidence.crewSearches ?? 0) + 1;
  if (uncertain.length > 0) {
    labEvidence.crewUncertain = [
      ...new Set([...(labEvidence.crewUncertain ?? []), ...uncertain.map((sector) => sector.blind)]),
    ];
  }
  applyLabCrewMessage(
    labRuntime.labCrewSearchReport(
      confirmed.map((sector) => sector.blind),
      uncertain.map((sector) => sector.blind)
    )
  );
  updateHud();
}

/** 班组接应：把居民带到门口后交给队员，玩家可以立即返回。 */
function stepLabCrewSim(dt: number): void {
  if (!isRescueLab || !labRuntime || !crowd) return;
  const resident = labCrew.residentId
    ? crowd.residents.find((item) => item.id === labCrew.residentId)
    : null;
  if (
    labCrew.residentId &&
    (!resident || !resident.escorted || resident.dead || resident.rescued)
  ) {
    labCrew = labRuntime.cancelLabCrew(labCrew);
    return;
  }
  const smoke = labRuntime.labCorridorSmoke(def.building).smoke;
  const doorOpen = roomOf(LAB_ROOM).openings.door.open;
  const playerNear = labDoorPointIn(LAB_ROOM) || labDoorPointIn(LAB_CORRIDOR);
  // 守门指令先于接应推进：烟高且玩家不在门口时由班组关门。
  if (!doorOpen && labCrew.hold.closed) {
    // 复盘事实：班组关着的门持续了多久，玩家在门口等了多久。
    labEvidence.crewHoldClosedSeconds = (labEvidence.crewHoldClosedSeconds ?? 0) + dt;
    if (playerNear) labCrewWait += dt;
  } else if (doorOpen) {
    labCrewWait = 0;
  }
  const hold = labRuntime.stepLabCrewHold(labCrew, dt, { doorOpen, smoke, playerNear });
  labCrew = hold.state;
  if (hold.closeDoor) closeLab202Door(true);
  if (hold.openDoor) {
    if (labCrewWait > 0) {
      labEvidence.crewReopenDelay = Math.max(labEvidence.crewReopenDelay ?? 0, labCrewWait);
    }
    labCrewWait = 0;
    crewOpenDoor();
  }
  const step = labRuntime.stepLabCrew(labCrew, dt, smoke);
  labCrew = step.state;
  if (step.completedCommand === 'close') {
    labEvidence.crewCloseOrders = (labEvidence.crewCloseOrders ?? 0) + 1;
    const wasOpen = roomOf(LAB_ROOM).openings.door.open;
    if (wasOpen) closeLab202Door(true, true);
    applyLabCrewMessage(labRuntime.labCrewCloseReport(!wasOpen));
    updateHud();
    return;
  }
  if (step.completedCommand === 'search') {
    completeLabCrewSearch();
    return;
  }
  if (!step.completedId) return;
  // 玩家已经把居民带到门口，班组接手后由队员完成交接。
  const result = confirmResident(crowd, step.completedId, {
    ...actor,
    x: ZONE_EXIT.x,
    z: ZONE_EXIT.z,
  });
  if (!result.ok) return;
  labEvidence.crewHandoffs = (labEvidence.crewHandoffs ?? 0) + 1;
  addLog('班组已接手，正把居民带往出口。', 'ok');
  showCaption('无线电', '班组已接手，继续搜索。');
  syncResidents();
  updateHud();
}

/** 只有把居民带到 202 门口、且班组空闲时才能下达接应。 */
function labCrewOrderable(): string | null {
  if (!isRescueLab || !labRuntime || !crowd) return null;
  if (labRuntime.labCrewBusy(labCrew)) return null;
  const escorted = crowd.residents.find(
    (item) => item.escorted && !item.rescued && !item.dead
  );
  if (!escorted) return null;
  if (Math.hypot(actor.x - ZONE_EXIT.x, actor.z - ZONE_EXIT.z) > CONFIRM_RADIUS + 0.35) {
    return null;
  }
  return escorted.id;
}

function orderLabCrew(): void {
  const id = labCrewOrderable();
  if (!id || !labRuntime) return;
  const smoke = labRuntime.labCorridorSmoke(def.building).smoke;
  labCrew = labRuntime.orderLabCrewRelay(labCrew, id, smoke);
  labCrewReceipt = '';
  addLog(
    labCrew.phase === 'blocked'
      ? '班组在楼梯口被烟挡住，先关门控烟。'
      : '已通知班组到门口接应。',
    labCrew.phase === 'blocked' ? 'danger' : 'ok'
  );
  updateHud();
}

/** 班组在走廊里的可见位置：待命/受阻在楼梯口，接应时移到 202 门口。 */
function labCrewVisual(): { x: number; z: number; visible: boolean; waiting: boolean } | null {
  if (!isRescueLab || currentRoom !== LAB_CORRIDOR || !floorPlan) return null;
  const plan = floorPlan.byId[LAB_CORRIDOR];
  const doorLink = lab202Link();
  const stairLink = def.building.links.find(
    (link) =>
      (link.a === LAB_CORRIDOR && link.b === 'stair-F1') ||
      (link.b === LAB_CORRIDOR && link.a === 'stair-F1')
  );
  const portIn = (link: RoomLink) => {
    const ports = doorPort(def.building, link);
    return ports && plan ? (link.a === LAB_CORRIDOR ? ports.a : ports.b) : null;
  };
  if (!plan || !doorLink || !stairLink) return null;
  const doorEntry = portIn(doorLink);
  const stairEntry = portIn(stairLink);
  if (!doorEntry || !stairEntry) return null;
  const point =
    labCrew.phase === 'relay' ||
    labCrew.phase === 'closing' ||
    labCrew.phase === 'searching' ||
    labCrew.hold.active
      ? entryPoint(plan, doorEntry, 1.1)
      : entryPoint(plan, stairEntry, 1.2);
  return {
    x: point.x,
    z: point.z,
    visible: true,
    waiting: labCrew.phase === 'blocked',
  };
}

/** 隔着关闭的 202 门板浇水：消耗水带，降低门温并把门打湿。 */
function updateLabDoorCooling(dt: number): boolean {
  const room = roomOf(LAB_ROOM);
  if (room.openings.door.open || labEvidence.doorOpened) {
    sceneHint = '';
    return false;
  }
  if (!spraying) {
    sceneHint = '';
    sprayAccumulator = 0;
    sprayTarget = null;
    return false;
  }
  stopAutoWalk();
  if (sceneTool !== 'hose') {
    sceneHint = '按 2 换水枪，才能打湿门板';
    return false;
  }
  if (!toolAvailable(loadout, 'hose')) {
    spraying = false;
    sceneHint = '水带已用尽';
    return false;
  }
  const ticking = consumeSprayTicks(sprayAccumulator, dt);
  sprayAccumulator = ticking.rest;
  if (ticking.ticks > 0) {
    const door = room.openings.door;
    for (let i = 0; i < ticking.ticks; i += 1) {
      if (!consumeTool(loadout, 'hose', SPRAY_CHARGE_PER_SECOND * SPRAY_TICK_SECONDS)) break;
      spray(room, 'water', door.x, door.y, {
        radius: 1.4,
        amount: SPRAY_AMOUNT_PER_TICK,
        free: true,
      });
    }
    labEvidence.doorCooledSeconds =
      (labEvidence.doorCooledSeconds ?? 0) + ticking.ticks * SPRAY_TICK_SECONDS;
    // 准星落在门板上，让“隔门冷却”有明确指向。
    const plan = floorPlan?.byId[LAB_ROOM];
    if (plan) {
      const wx = (door.x + 0.5) * 0.75 - 3;
      const wz = (door.y + 0.5) * 0.75 - 3;
      const global = toGlobal(plan, { x: wx, z: wz });
      sprayTargetWorld = { x: global.x, y: 0.9, z: global.z };
      sprayTargetScreen = stage3d ? stage3d.project(global.x, 0.9, global.z) : null;
    }
    sprayTarget = { x: door.x, y: door.y };
    sprayHitPulse = 0.6;
  }
  const state = labRuntime?.labDoorState(room);
  sceneHint = state
    ? state.wet >= 0.5
      ? '门板已打湿 · 可以开门'
      : `正在冷却 202 门板 · 已打湿 ${Math.round(state.wet * 100)}%`
    : '正在冷却 202 门板…';
  return false;
}

/** 路线是真实可执行的下一步；教学卡内按钮避免玩家在多个旧路线按钮间猜选。 */
function lessonNextRouteButton(): string {
  const route = routes[0];
  if (!route || route.steps.length === 0) return '';
  const first = route.steps[0];
  const destination = first.a === currentRoom ? first.b : first.a;
  return lessonActionButton(
    'next-route',
    `前往${roomDisplayName(destination)}`,
    `${ROUTE_STEP_LABEL[first.kind] ?? first.kind} · 约 ${first.time.toFixed(0)} 秒`,
    true
  );
}

/** 教学任务卡：按身份、房间和阶段提供明确的下一步，不依赖旧任务目标。 */
function renderLessonActions(): void {
  const box = document.getElementById('lesson-actions');
  const competencies = document.getElementById('lesson-competencies');
  if (!box || !competencies || !lessonRole || !lessonProgress) return;

  const at202 = currentRoom === 'room-202-F1';
  const at202Door = currentRoom === 'corridor-F1';
  const rescued = crowd?.rescued ?? 0;
  const allCrowdRescued = (crowd?.residents.length ?? 0) > 0 && rescued >= (crowd?.residents.length ?? 0);
  const escorted = crowd?.residents.some((item) => item.escorted) ?? false;
  const residentRows = (crowd?.residents ?? [])
    .filter((item) => !item.rescued && !item.dead)
    .map((item) => {
      const known = !item.hidden || lessonCornersChecked;
      return { item, known };
    })
    .filter((entry) => entry.known);

  let actions = '';
  let guide = '';
  const searchTarget = at202 ? lessonNearestSearch() : null;
  const searching = Boolean(searchProgress);
  const searchRemaining = LESSON_SEARCH_POINTS.filter((point) => !lessonSearchedPoints.has(point.id)).length;
  const traveling = Boolean(transitAction || stairWalk || autoWalk);

  if (lessonRole === 'resident') {
    const alarmComplete = ['alarm:address', 'alarm:floor-fire', 'alarm:trapped'].every(
      lessonActionDone
    );
    if (!alarmComplete) {
      guide = lessonAlarmDone
        ? '报警还有漏项，可补报；也可以先沿路线撤离。'
        : '第一步：拨打 119，说清地址、楼层火情和被困位置。';
      actions += lessonActionButton(
        'alarm',
        lessonAlarmDone ? '补报漏项' : '拨打 119',
        '地址 · 火情 · 被困',
        !lessonAlarmDone
      );
    }
    if (lessonShelterStage === 0) {
      guide =
        currentRoom === 'room-201-F1'
          ? '离开 201，沿路线前往一层出口。遇到浓烟时选择低姿通过或退回待援。'
          : '沿路线向一层出口移动；到楼梯口时先判断烟量。';
      actions += lessonNextRouteButton();
    } else if (lessonShelterStage === 1 && currentRoom !== 'room-201-F1') {
      guide = '正在退回 201。先沿路线回到房间，再关门封缝。';
      actions += lessonNextRouteButton();
    } else if (lessonShelterStage > 0 && !lessonActionDone('shelter:window-signal')) {
      guide = '已回到 201：依次关门、封堵门缝、到窗口求救。';
      actions += [
        !lessonActionDone('shelter:close-door')
          ? lessonActionButton('shelter-close', '退回并关上房门', '阻止烟气进入', true)
          : '',
        lessonActionDone('shelter:close-door') && !lessonActionDone('shelter:seal-gap')
          ? lessonActionButton('shelter-seal', '封堵门缝', '湿毛巾或衣物')
          : '',
        lessonActionDone('shelter:seal-gap') && !lessonActionDone('shelter:window-signal')
          ? lessonActionButton('window-signal', '到窗口发出求救信号', '亮色衣物 + 呼救', true)
          : '',
      ].join('');
    } else if (lessonActionDone('shelter:window-signal')) {
      guide = '求救动作已完成，保持在窗边安全位置，等待救援。';
    }
  } else {
    const radioComplete = ['radio:location', 'radio:fire', 'radio:trapped', 'radio:need'].every(
      lessonActionDone
    );
    if (!radioComplete) {
      guide = lessonReportSent
        ? '到场报告还有漏项，可补报；搜救流程仍可继续。'
        : '第一步：完成到场无线电报告：位置、火情、被困、支援。';
      actions += lessonActionButton(
        'radio',
        lessonReportSent ? '补报漏项' : '到场无线电报告',
        '位置 · 火情 · 被困 · 支援',
        !lessonReportSent
      );
    }
    if (!lessonTaskCompleted) {
      if (!at202) {
        if (!radioComplete) guide += ' 完成报告后沿路线前往 202。';
        else if (currentRoom === 'corridor-F1') guide = '202 就在走廊东侧。到门前先测温、冷却、控制开门。';
        else guide = '沿路线经门厅、0F 楼梯间上到 1F，再进入走廊前往 202。';
        if (currentRoom === 'corridor-F1' && !lessonDoorControlled) {
          actions += lessonActionButton('approach-202', '前往 202 房门', '靠近后进行测温与冷却', true);
        } else if (currentRoom !== 'corridor-F1') {
          actions += lessonNextRouteButton();
        }
      }
      if (at202Door && !at202 && !lessonDoorControlled) {
        guide = '到达 202 门外：先测门温，再冷却，最后控制开门。';
        actions += [
          !lessonDoorMeasured ? lessonActionButton('measure-door', '测量 202 门温', '手背/测温仪', true) : '',
          lessonDoorMeasured && !lessonDoorCooled
            ? lessonActionButton('cool-door', '冷却门板', '降温并降低回燃风险', true)
            : '',
          lessonDoorMeasured && lessonDoorCooled && !lessonDoorControlled
            ? lessonActionButton('control-door', '侧身控制开门', '小幅度、慢开门', true)
            : '',
        ].join('');
      }
      if (at202) {
        const allRescued = allCrowdRescued;
        guide = !lessonCornersChecked
          ? searchTarget
            ? `已到${searchTarget.label}：按住 E 或“开始排查”，检查此处。`
            : `近距离排查 202 的三个位置，还剩 ${searchRemaining} 处；可走近后按 E。`
          : !lessonMarked202
            ? '三处已排查。先完成门口搜索标记，再逐一靠近、牵引并交接两名被困者。'
            : allRescued
              ? '两名被困者均已交接，报告返程并撤回一层。'
              : '靠近被困者并按住 E 牵引；带至门口后按 E 或点击“确认交接”。';
        actions += [
          !lessonCornersChecked
            ? searchTarget
              ? lessonActionButton(
                  'search-corners',
                  `排查${searchTarget.label}<span class="lesson-search-pct"></span>`,
                  searching ? '保持位置；移动可中断' : '按住 E / 点击开始；移动可中断',
                  true
                )
              : lessonActionButton(
                  'search-corners',
                  pendingLessonSearchPoint
                    ? `前往${LESSON_SEARCH_POINTS.find((point) => point.id === pendingLessonSearchPoint)?.label ?? '搜索点'}`
                    : `寻找下一处搜索点（剩 ${searchRemaining} 处）`,
                  '自动走到位置；也可用 WASD 靠近后按 E',
                  true
                )
            : '',
          lessonCornersChecked && !lessonMarked202
            ? lessonActionButton('mark-search', '完成搜索标记', '避免遗漏与重复进入', true)
            : '',
          ...(lessonCornersChecked && lessonMarked202
            ? residentRows.map(({ item }) =>
                item.escorted
                  ? lessonActionButton(
                      `lesson-confirm-${item.id.endsWith('a') ? 'a' : 'b'}`,
                      `确认交接${item.id.endsWith('a') ? '被困者 A' : '被困者 B'}`,
                      '自动走到门口并交给急救组',
                      true
                    )
                  : lessonActionButton(
                      `lesson-rescue-${item.id.endsWith('a') ? 'a' : 'b'}`,
                      `靠近并牵引${item.id.endsWith('a') ? '被困者 A' : '被困者 B'}`,
                      '到位后按住 E 牵引 · 移动可中断'
                    )
              )
            : []),
          allRescued
            ? lessonActionButton('air-return', '报告搜救完成并返程', '两名被困者已交接', true)
            : '',
        ]
          .filter(Boolean)
          .join('');
      }
    } else if (currentRoom === def.startRoom) {
      guide = '已撤回一层安全出口，等待复盘。';
    } else {
      guide = '沿来路返回一层安全出口；每段路确认后继续。';
      actions += lessonNextRouteButton();
    }
  }

  const sig = [
    currentRoom,
    lessonShelterStage,
    lessonAlarmDone,
    lessonReportSent,
    lessonDoorMeasured,
    lessonDoorCooled,
    lessonDoorControlled,
    lessonCornersChecked,
    lessonMarked202,
    lessonTaskCompleted,
    rescued,
    allCrowdRescued,
    escorted,
    Object.keys(lessonProgress.actions).sort().join(','),
    residentRows.map(({ item }) => `${item.id}:${item.escorted}`).join('|'),
    guide,
    actions,
    searching ? 'searching' : 'idle',
    rescueProgress?.id ?? '',
    [...lessonSearchedPoints].join(','),
    pendingLessonSearchPoint ?? '',
    pendingLessonRescue ?? '',
  ].join('§');
  if (sig !== lessonActionsSig) {
    lessonActionsSig = sig;
    const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const manualHint = traveling
      ? ''
      : coarsePointer
        ? '<p class="lesson-manual-hint">可用左下方向键移动，单指拖动画面环视；点操作按钮会自动走到对应位置。</p>'
        : '<p class="lesson-manual-hint">可用 WASD / 方向键移动，左键点地面寻路、点居民牵引、点门接近；右键拖动环视，<kbd>V</kbd> 键回正镜头。</p>';
    box.innerHTML = `<p class="lesson-guide">${guide}</p><div class="lesson-action-buttons">${actions}</div>${manualHint}`;
    box.hidden = false;
  }
  const searchPct = box.querySelector<HTMLElement>('.lesson-search-pct');
  if (searchPct) {
    searchPct.textContent = searching
      ? ` ${Math.round(clamp01((searchProgress?.elapsed ?? 0) / (searchProgress?.duration ?? 1)) * 100)}%`
      : '';
  }
  document.body.classList.toggle('lesson-traveling', traveling);
  const travelingGuide = traveling
    ? searching
      ? `正在排查${searchTarget?.label ?? '搜索点'}……`
      : stairWalk
        ? '正在沿楼梯移动，注意脚下与烟层……'
        : autoWalk
          ? '正在前往目标位置……'
          : '正在开门并通过……'
    : '';
  if (travelingGuide) {
    const guideNode = box.querySelector<HTMLElement>('.lesson-guide');
    if (guideNode && guideNode.dataset.traveling !== '1') {
      guideNode.dataset.traveling = '1';
      guideNode.textContent = travelingGuide;
    }
  } else {
    const guideNode = box.querySelector<HTMLElement>('.lesson-guide');
    if (guideNode?.dataset.traveling === '1') {
      delete guideNode.dataset.traveling;
      guideNode.textContent = guide;
    }
  }

  const evaluation = evaluateLesson(
    lessonProgress,
    lessonTaskCompleted || lessonActionDone('shelter:window-signal')
  );
  const compSig = evaluation.items
    .map((item) => `${item.id}:${item.status}`)
    .join('|');
  if (competencies.dataset.sig !== compSig) {
    competencies.dataset.sig = compSig;
    competencies.innerHTML = evaluation.items
      .map(
        (item) => `<div class="lesson-comp ${item.status}" data-competency="${item.id}">
          <span>${item.title}</span><b>${
            item.status === 'mastered'
              ? '✓ 已掌握'
              : item.status === 'risky'
                ? '! 有风险'
                : item.status === 'not-applicable'
                  ? '— 不适用'
                  : '○ 待完成'
          }</b></div>`
      )
      .join('');
  }
  competencies.hidden = false;
}

function lessonTaskTarget(): string {
  if (smokeTrainingMode) return layout.entrance;
  if (lessonRole === 'resident') {
    if (lessonShelterStage > 0) {
      return currentRoom === 'room-201-F1' ? currentRoom : 'room-201-F1';
    }
    return layout.entrance;
  }
  return lessonTaskCompleted ? def.startRoom : def.targetRoom;
}

function lessonRoomName(roomId: string): string | null {
  if (roomId === layout.entrance) return '一层安全出口';
  if (roomId === 'room-201-F1') return '201 房间';
  if (roomId === 'room-202-F1') return '202 起火房间';
  return null;
}

function lessonRescueUpdate(): void {
  if (!pendingLessonRescue || autoWalk || transitAction || stairWalk) return;
  const id = pendingLessonRescue;
  const resident = crowd?.residents.find((item) => item.id === id);
  if (!resident || resident.rescued) {
    pendingLessonRescue = null;
    return;
  }
  if (Math.hypot(resident.x - actor.x, resident.z - actor.z) > 1.6) {
    pendingLessonRescue = null;
    addLog('还没靠近被困者，请继续走到其身边。', 'danger');
    return;
  }
  pendingLessonRescue = null;
  rescueHold = false;
  rescueProgress = null;
  showCaption('消防员', `已靠近${residentDisplayName(resident)}。按住 E 或再次点击“开始牵引”。`);
  updateHud();
}

function lessonOnEscortConfirmed(id: string): void {
  if (!isLesson) return;
  addLog('被困者已在门口完成交接。现在报告返程，不要继续深入。', 'ok');
  updateHud();
  const encounter = encounterFor({
    role: 'firefighter',
    currentRoom,
    air: actor.air,
    rescued: crowd?.rescued ?? 0,
  });
  const allRescued = (crowd?.residents.length ?? 0) > 0 && (crowd?.rescued ?? 0) >= (crowd?.residents.length ?? 0);
  if ((allRescued || actor.air <= 0.28) && encounter && !lessonEncounterSeen.has(encounter.id)) {
    pendingEncounterLink = null;
    showLessonEncounter(encounter);
  }
}

function lessonFinish(completed = true, failureTitle?: string, failureBody?: string): void {
  if (ended || !lessonProgress || !lessonRole) return;
  lessonTaskCompleted = completed;
  const evaluation = evaluateLesson(lessonProgress, completed);
  ended = true;
  routeQueue = [];
  clearAutoPathOnly();
  quizOpen = false;
  out.outcomeTitle.textContent = failureTitle
    ? failureTitle
    : lessonRole === 'resident'
      ? '201 被困 · 处置完成'
      : '202 搜救 · 任务完成';
  out.outcomeBody.textContent = failureBody
    ? failureBody
    : lessonRole === 'resident'
      ? '报警与现场决策已记录。任务完成不等于每个动作都规范，查看下方掌握情况。'
      : '搜救、标记、交接与返程已记录。查看四项动作掌握情况和危险操作留痕。';
  const report = document.getElementById('lesson-outcome');
  if (report) renderLessonReport(report, evaluation);
  const score = document.getElementById('outcome-score');
  const curve = document.getElementById('outcome-curve');
  const debrief = document.getElementById('outcome-debrief');
  const quiz = document.getElementById('outcome-quiz');
  if (score) score.hidden = true;
  if (curve) curve.hidden = true;
  if (debrief) debrief.hidden = true;
  if (quiz) quiz.hidden = true;
  let links = document.getElementById('lesson-outcome-links');
  if (!links) {
    links = document.createElement('div');
    links.id = 'lesson-outcome-links';
    links.className = 'lesson-outcome-links';
    out.outcome.querySelector('.card')?.appendChild(links);
  }
  const otherRole = lessonRole === 'resident' ? 'firefighter' : 'resident';
  links.innerHTML = `<a class="lesson-outcome-link primary" href="./building.html?lesson=${otherRole}${otherRole === 'firefighter' ? '&amp;audience=professional' : ''}">切换到${otherRole === 'resident' ? '居民线' : '消防线'}</a>
    <a class="lesson-outcome-link" href="./course.html">返回课程地图</a>
    <a class="lesson-outcome-link" href="./">训练首页</a>`;
  out.outcome.classList.add('show');
  updateHud();
  const reset = document.getElementById('outcome-reset') as HTMLButtonElement | null;
  if (reset) {
    reset.textContent = '再练一次';
    reset.focus({ preventScroll: true });
  }
}


function roomLinkById(id: string): RoomLink | null {
  return def.building.links.find((link) => link.id === id) ?? null;
}

/** 整层所有房间的模拟状态，供邻房地砖上色。 */
function roomStates(): Record<string, RoomState> {
  const states: Record<string, RoomState> = {};
  for (const [id, node] of Object.entries(def.building.rooms)) states[id] = node.room;
  return states;
}

/** 楼层变化才重建整层平面；2D/3D 共用寻路，3D 另同步实景。 */
function ensureFloorPlan(): void {
  const key = `floor:${roomFloor(currentRoom)}`;
  if (key === floorKey && floorPlan) {
    stage3d?.setRoom(currentRoom);
    stage3d?.setDoors([...openedLinks]);
    return;
  }
  floorKey = key;
  floorPlan = buildFloorPlan(def.building, roomFloor(currentRoom));
  if (!stage3d) return;
  stage3d.setFloor(floorPlan, roomStates());
  stage3d.setRoom(currentRoom);
  stage3d.setDoors([...openedLinks]);
}

/** 墙边最近的门、窗或破拆口；封闭 breach 也要能显示并开始破拆。 */
function nearestPort(kinds: Array<'door' | 'window' | 'breach'>): {
  port: DoorPort;
  room: RoomPlan;
} | null {
  if (!floorPlan || ended || quizOpen || fadeLock || transitAction || stairWalk) return null;
  const room = floorPlan.byId[currentRoom];
  if (!room) return null;
  // 走远后解除“刚穿过的门”的抑制，允许原路返回。
  if (lastDoorLinkId) {
    const lastPort = room.ports.find((port) => port.linkId === lastDoorLinkId);
    if (!lastPort) {
      lastDoorLinkId = null;
    } else {
      const point = entryPoint(room, lastPort, 0.7);
      if (Math.hypot(actor.x - point.x, actor.z - point.z) > 1.8) lastDoorLinkId = null;
    }
  }
  const routeId = nextLink()?.id ?? null;
  let best: { port: DoorPort; room: RoomPlan } | null = null;
  let bestDistance = 1;
  let fallback: { port: DoorPort; room: RoomPlan } | null = null;
  let fallbackDistance = 1;
  for (const link of def.building.links) {
    if (link.blocked || !kinds.includes(link.kind as 'door' | 'window' | 'breach')) continue;
    if (link.a !== currentRoom && link.b !== currentRoom) continue;
    const ports = doorPort(def.building, link);
    if (!ports) continue;
    const port = link.a === currentRoom ? ports.a : ports.b;
    const local = entryPoint(room, port, 0.7);
    const distance = Math.hypot(actor.x - local.x, actor.z - local.z);
    if (distance >= bestDistance) continue;
    if (routeId && port.linkId === routeId) {
      best = { port, room };
      bestDistance = distance;
    } else if (port.linkId !== lastDoorLinkId && distance < fallbackDistance) {
      fallback = { port, room };
      fallbackDistance = distance;
    }
  }
  return best ?? fallback;
}

/** 开门：记录 link、同步两端房间的门开启位与渲染。 */
function openDoor(port: DoorPort): void {
  const linkBeforeOpen = roomLinkById(port.linkId);
  const lab202Open = isRescueLab && isLab202Link(linkBeforeOpen);
  const firstLab202Open = lab202Open && !labEvidence.doorOpened;
  if (firstLab202Open) ensureLabDoorCheckpoint();
  // 每次打开 202 门都重新判定回燃；首次开门同时留下复盘用的门板条件。
  if (lab202Open && labRuntime) {
    const labRoom = roomOf(LAB_ROOM);
    const doorState = labRuntime.syncLabDoorHeat(labRoom);
    if (firstLab202Open) {
      labEvidence.doorRiskAtOpen = doorState.risk;
      labEvidence.doorTempAtOpen = doorState.temp;
      labEvidence.doorWetAtOpen = doorState.wet;
    }
    if (!labEvidence.backdraft && labRuntime.labDoorBackdraft(doorState)) {
      labEvidence.doorBackdraftPending = true;
      labRoom.pendingBackdraft = true;
      labRoom.lastOpened = 'door';
      labRoom.lastOpenedAt = labRoom.t;
    }
  }
  openedLinks.add(port.linkId);
  if (firstLab202Open) labEvidence.doorOpened = true;
  const link = linkBeforeOpen;
  if (link) {
    const a = def.building.rooms[link.a]?.room;
    const b = def.building.rooms[link.b]?.room;
    if (a) a.openings.door.open = true;
    if (b) b.openings.door.open = true;
  }
  stage3d?.setDoors([...openedLinks]);
  audio.cue('door');
  addLog('门已打开。', 'ok');
}

/** 一条门连接只在真实跨过门槛时结算一次，不重复扣成本或写因果。 */
const walkedLinkIds = new Set<string>();

/** 走进邻房：不黑场，换房间并写一条行走因果记录。 */
function finishWalk(link: RoomLink, destId: string, local: { x: number; z: number }): void {
  // 换房后不能继续执行上一个房间的“去门口确认”。
  pendingConfirmId = null;
  if (isLesson && lessonRole === 'resident' && destId === 'room-201-F1' && lessonShelterStage > 0) {
    actor.x = 1.2;
    actor.z = 1.4;
  }
  // 队列可能在换房过程中被手动输入清掉；只延续进入破拆口前捕获的队列。
  const breachQueued = link.kind === 'breach' && routeQueue.length > 0;
  const at = roomOf(targetRoom()).t;
  const before = sampleRoom(roomOf(targetRoom()));
  const firstTraversal = !walkedLinkIds.has(link.id);
  walkedLinkIds.add(link.id);
  if (firstTraversal && link.kind === 'door') consumeLinkCost(actor, link, openedLinks);
  if (link.kind === 'breach') {
    link.sealed = false;
    openedLinks.add(link.id);
    floorKey = '';
  }
  currentRoom = destId;
  if (autoWalk) {
    autoIndex = nextPathIndexForRoom(autoPath, autoIndex, destId);
  } else {
    activePathLinkId = null;
    pendingTransitLink = null;
  }
  accessFeetY = null;
  if (destId.startsWith('stair')) stairFeetY = stairEntryFeetY(roomFloor(destId));
  else stairFeetY = null;
  if (link.kind === 'door') lastDoorLinkId = link.id;
  if (currentRoom === def.targetRoom) visitedTarget = true;
  actor.x = local.x;
  actor.z = local.z;
  syncPanelTab();
  ensureFloorPlan();
  actions.push({
    id: 'walk-' + ++actionSeq,
    at,
    action: 'walk:' + link.kind,
    roomId: targetRoom(),
    before,
    after: sampleRoom(roomOf(targetRoom())),
  });
  addLog(`进入 ${roomDisplayName(currentRoom)}`);
  recalcRoutes();
  // 走路进门时先保持镜头方向；等角色停下再转向下一道门，避免按住 W 被带偏。
  pendingFace = true;
  pendingFaceAt = performance.now();
  syncResidents();
  refreshTools();
  updateHud();
  checkOutcome();
  if (breachQueued && !ended) advanceRouteQueue();
}

/** 进入房间后让镜头朝向下一段路线的门；没有路线时朝向房间中心。 */
function faceNextExit(): void {
  pendingFace = false;
  if (!stage3d || !floorPlan) return;
  const room = floorPlan.byId[currentRoom];
  if (!room) return;
  const link = nextLink();
  const port = link ? room.ports.find((item) => item.linkId === link.id) ?? null : null;
  if (port) {
    const target = entryPoint(room, port, 0.8);
    stage3d.faceDirection(target.x - actor.x, target.z - actor.z);
    return;
  }
  stage3d.faceDirection(-actor.x, -actor.z);
}

/** 楼梯间里的世界脚底高度；普通房间为 null。 */
let stairFeetY: number | null = null;
/** 固定风向日程：按模拟时间触发，每条只生效一次。 */
const WIND_SCHEDULE = [
  { at: 15, x: 1, y: 0, speed: 0.7 },
  { at: 30, x: 0, y: 1, speed: 0.8 },
];
let windCursor = 0;
let seenEvents = 0;
/** household.events 的读取游标与上一次目标区域，用于区域日志与面板刷新。 */
let zoneEventCursor = 0;
let zoneWatchRoom: string | null = household ? household.activeRoomId : null;
/** 撤离阶段只播报一次，避免每帧重复写日志与刷新。 */
let evacAnnounced = false;
/** 因果复盘用的动作记录；按发生顺序追加。 */
const actions: ActionRecord[] = [];
let actionSeq = 0;
/** 对非 A 类火使用水枪的次数；先只维护，供后续评分使用。 */
let wrongAgent = 0;
/** 结算暴露曲线的采样；每 0.5 秒一条。 */
const exposureSamples: CurveSample[] = [];
let lastSampleT = -1;
let radioCursor = 0;
/** 三类前兆只提示一次，避免在 HUD 节流循环里重复刷屏。 */
let airWarned = false;
let backdraftWarned = false;
let collapseWarned = false;
/** 已写入因果复盘的失去居民 id，防止同一人重复记录。 */
const lostIds = new Set<string>();

const out = createHudView(document);
const missionHud = createMissionHud(document);
if (isRescueLab) {
  const actionRoot = document.getElementById('lesson-actions');
  void loadRescueLabRuntime().then((runtime) => {
    resetLabFeedbackBaseline();
    if (actionRoot && !labPanel) {
      labPanel = runtime.createRescueLabPanel(document, actionRoot, {
        residentList: out.residents,
        onRestore: restoreLabCheckpoint,
        onRestart: restartRescueLab,
        onCrewOrder: orderLabCrew,
        onCrewHold: toggleLabCrewHold,
        onCrewClose: orderLabCrewClose,
        onCrewSearch: orderLabCrewSearch,
      });
    }
    ensureLabDoorCheckpoint();
    updateHud();
  });
}

/** 户型下拉：选项来自 LAYOUTS，切换后带查询串重新载入入口。 */
const layoutSelect = document.getElementById('layout-select') as HTMLSelectElement | null;
if (layoutSelect) {
  layoutSelect.innerHTML = LAYOUTS.map((item) => {
    const unlocked = isUnlocked(progress, layoutIds, item.id);
    const label = unlocked ? item.label : `${item.label}（未解锁）`;
    return `<option value="${item.id}"${
      item.id === layout.id ? ' selected' : ''
    }${unlocked ? '' : ' disabled'}>${label}</option>`;
  }).join('');
  layoutSelect.addEventListener('change', () => {
    if (isLesson) return;
    const url = new URL(window.location.href);
    url.searchParams.set('layout', layoutSelect.value);
    // 手动换户型即退出任务模式，避免任务与户型互相矛盾。
    url.searchParams.delete('mission');
    window.location.assign(url.toString());
  });
}

/** 任务下拉：自由演练 + 3 个手工任务；切换后带 mission 重新载入。 */
const missionSelect = document.getElementById('mission-select') as HTMLSelectElement | null;
if (missionSelect) {
  missionSelect.innerHTML =
    '<option value="">自由演练</option>' +
    MISSIONS.map(
      (item) =>
        `<option value="${item.id}"${item.id === mission?.id ? ' selected' : ''}>${item.label}</option>`
    ).join('');
  missionSelect.addEventListener('change', () => {
    if (isLesson) return;
    const url = new URL(window.location.href);
    if (missionSelect.value) {
      url.searchParams.set('mission', missionSelect.value);
      url.searchParams.delete('layout');
    } else {
      url.searchParams.delete('mission');
    }
    window.location.assign(url.toString());
  });
}

/** 任务简报：没有任务时给出自由演练提示。 */
const missionBrief = document.getElementById('mission-brief');
if (missionBrief) {
  missionBrief.textContent = isLesson
    ? smokeTrainingMode
      ? '专项实训：观察烟量并保持低姿，经走廊和楼梯间撤到一层出口。'
      : lessonRole === 'resident'
        ? '居民线：201 被困。报警后判断楼梯浓烟，选择低姿撤离或关门待援。'
        : '消防线：202 搜救。报告、测温冷却、搜索标记、交接并安全返程。'
    : mission
      ? mission.brief
      : '自由演练：按现场判断选择路线与救援顺序。';
}
if (isRescueLab) {
  const title = document.querySelector('#meters h1 + span');
  if (title) title.textContent = '202 救援实验';
  const reset = document.getElementById('reset-btn');
  if (reset) reset.textContent = '重新开始';
  const routesTitle = document.querySelector<HTMLElement>('[data-panel="routes"] h2');
  if (routesTitle) routesTitle.textContent = '现场救援';
}
if (isLesson) {
  const missionSelect = document.getElementById('mission-select');
  if (missionSelect) missionSelect.hidden = true;
  const reset = document.getElementById('reset-btn');
  if (reset) reset.textContent = '重开本关';
  const title = document.querySelector('#meters h1 + span');
  if (title) {
    title.textContent = smokeTrainingMode
      ? '居民课程 · 浓烟撤离实训'
      : lessonRole === 'resident' ? '居民 · 201 被困' : '消防 · 202 搜救';
  }
}

/** 每日挑战入口：带当前户型跳到当天种子，清掉旧查询串。 */
const dailyLink = document.getElementById('daily-link') as HTMLAnchorElement | null;
if (dailyLink) {
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('daily', '1');
  url.searchParams.set('layout', layout.id);
  dailyLink.href = url.toString();
}

const singleLink = document.getElementById('single-link') as HTMLAnchorElement | null;
if (singleLink) {
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('layout', layout.id);
  url.searchParams.set('zones', 'single');
  if (daily) url.searchParams.set('daily', '1');
  else url.searchParams.set('seed', String(seed));
  singleLink.href = url.toString();
}

/** 右侧任务面板分页：路线 / 目标 / 居民 / 工具。 */
const panelTabs = Array.from(
  document.querySelectorAll<HTMLButtonElement>('[data-panel-tab]')
);
const tabPanels = Array.from(document.querySelectorAll<HTMLElement>('[data-panel]'));

function setPanelTab(name: string): void {
  for (const tab of panelTabs) {
    tab.setAttribute('aria-pressed', String(tab.dataset.panelTab === name));
  }
  for (const panel of tabPanels) {
    panel.hidden = panel.dataset.panel !== name;
  }
}

for (const tab of panelTabs) {
  tab.addEventListener('click', () => {
    const name = tab.dataset.panelTab;
    if (name) setPanelTab(name);
  });
}
setPanelTab('routes');

/** 根据当前房间自动切页：进入目标房间看居民，其余情况看路线。 */
function syncPanelTab(): void {
  // 实验把居民行嵌入引导卡，路线、目标与工具页均不参与本局。
  if (isRescueLab) {
    setPanelTab('routes');
    return;
  }
  // 教学关已移除旧的居民/工具页；进入 202 后也必须保留搜索与交接行动卡。
  if (isLesson) {
    setPanelTab('routes');
    return;
  }
  setPanelTab(allZonesDone() || currentRoom !== targetRoom() ? 'routes' : 'residents');
}

/** 键盘/触控移动；快捷动作交给入口处理。 */
const movement = createMovementInput(window, document, (key) => {
  // 课前测打开时不响应路线快捷键。
  if (quizOpen) return;
  if (key === '1') {
    sceneTool = 'extinguisher';
    addLog('已切换：干粉灭火器。按住 F 或场景喷射键。');
  }
  if (key === '2') {
    sceneTool = 'hose';
    addLog('已切换：水枪。按住 F 或场景喷射键。');
  }
  if (key === '3') takeRoute(0);
  if (key === 'r') recalcRoutes();
  if (key === 'e') {
    if (isRescueLab || isLesson) {
      if (!startSceneRescue()) interact();
    } else {
      doorPushHold = true;
      if (!startSceneRescue()) startDoorPush();
    }
  }
  if (key === 'c') cycleStance();
  if (key === 'q' && isRescueLab) toggleLab202Door();
  if (key === 'q' && smokeTrainingMode) observeSmokeAtStair();
  if (key === 'v' && stage3d) {
    stage3d.recenterCamera();
    addLog('镜头已回到角色身后。');
  }
  if (key === 'm') toggleSound();
});

/** 按下 E：附近有居民/待交接者时进入按住救援；否则走原来的门交互。 */
function startSceneRescue(): boolean {
  if (!sceneCanAct()) return false;
  const crowdNow = activeCrowd();
  const residents = crowdNow?.residents ?? [];
  const target = nearestResident(
    residents.map((resident) => ({ ...resident, discovered: findResident(resident, actor) })),
    actor
  );
  const escorted = household || isLesson || isRescueLab
    ? nearestEscorted(residents, actor, ZONE_EXIT, CONFIRM_RADIUS)
    : null;
  if (escorted) {
    // 门口已有待交接者时，E 优先确认，不会被旁边另一名未救居民抢走。
    handleConfirm(escorted.id);
    return true;
  }
  const searchTarget = lessonNearestSearch();
  const targetResident = target
    ? residents.find((resident) => resident.id === target.id)
    : null;
  // 柜侧躲藏者会在接近后“被发现”，但首次 E 应先完成排查；可见居民仍可直接救。
  const hiddenSearchTarget = Boolean(isRescueLab && searchTarget && targetResident?.hidden);
  if (searchTarget && (!target || hiddenSearchTarget)) {
    searchHold = true;
    searchProgress = null;
    stopAutoWalk();
    return true;
  }
  if (!target) {
    const facing = labFacingHint();
    if (facing) {
      showCaption('消防员', `转身面向${facing.label}再排查；背对区域不算检查过。`);
      addLog(`未面向${facing.label}，搜索没有推进。`, 'info');
      return true;
    }
    return false;
  }
  rescueHold = true;
  rescueProgress = null;
  stopAutoWalk();
  return true;
}

window.addEventListener('keydown', (event) => {
  if (event.repeat || quizOpen || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.code === 'KeyF') {
    spraying = true;
    stopAutoWalk();
  }
});
// 左键短按地面移动、按住喷射；右键拖动视角，触屏轻点仍由舞台直接拾取。
createPointerActionInput(window, canvas, {
  canSpray: sceneCanAct,
  onClick: (clientX, clientY) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    handleCanvasPick({
      x: ((clientX - rect.left) / rect.width) * 2 - 1,
      y: -((clientY - rect.top) / rect.height) * 2 + 1,
    });
  },
  onSprayStart: () => {
    spraying = true;
    stopAutoWalk();
  },
  onSprayEnd: () => {
    spraying = false;
  },
});
window.addEventListener('keyup', (event) => {
  if (event.code === 'KeyF') spraying = false;
  if (event.code === 'KeyE') {
    rescueHold = false;
    rescueProgress = null;
    searchHold = false;
    searchProgress = null;
    doorPushHold = false;
    doorPushLinkId = null;
    doorPushOriginRoom = null;
    clearAutoPathOnly();
  }
});
window.addEventListener('blur', () => {
  stopSceneActions();
  doorPushHold = false;
  doorPushLinkId = null;
  doorPushOriginRoom = null;
  clearAutoPathOnly();
});

const sprayButton = document.getElementById('scene-spray') as HTMLButtonElement | null;
if (sprayButton) {
  const start = (event: Event): void => {
    event.preventDefault();
    spraying = true;
    stopAutoWalk();
  };
  const end = (): void => {
    spraying = false;
  };
  sprayButton.addEventListener('pointerdown', start);
  sprayButton.addEventListener('pointerup', end);
  sprayButton.addEventListener('pointercancel', end);
  sprayButton.addEventListener('pointerleave', end);
}

document.getElementById('smoke-observe')?.addEventListener('click', observeSmokeAtStair);
document.getElementById('smoke-route')?.addEventListener('click', navigateSmokeTraining);

const rescueButton = document.getElementById('scene-rescue') as HTMLButtonElement | null;
if (rescueButton) {
  rescueButton.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    if (!startSceneRescue()) interact();
  });
  const end = (): void => {
    rescueHold = false;
    searchHold = false;
    searchProgress = null;
  };
  rescueButton.addEventListener('pointerup', end);
  rescueButton.addEventListener('pointercancel', end);
  rescueButton.addEventListener('pointerleave', end);
}

function addLog(text: string, kind: 'info' | 'ok' | 'danger' = 'info'): void {
  logs = [{ text, kind }, ...logs].slice(0, 6);
  out.log.innerHTML = logs
    .map((entry) => `<p class="${entry.kind}">${entry.text}</p>`)
    .join('');
}

/** 3D 视图的画幅、片名与字幕是 DOM 覆盖层，不占用画布。 */
const cinemaCaption = document.getElementById('cinema-caption');
const cinemaIntro = document.getElementById('cinema-intro');
let captionTimer = 0;

// —— 场景内直接动作：按住喷射、靠近居民后持续救援 ——
let sceneTool: SceneTool = 'extinguisher';
let spraying = false;
let sprayAccumulator = 0;
let sprayLogAt = 0;
let rescueProgress: RescueProgress | null = null;
let rescueHold = false;
/** 普通模式按住 E：门打开后持续向门口移动，松开立即交还控制权。 */
let doorPushHold = false;
let doorPushLinkId: string | null = null;
let doorPushOriginRoom: string | null = null;
let sceneHint = '';
let moveVelocity: MoveVector = { x: 0, z: 0 };
let actorHeading: number | null = null;
let sprayTarget: { x: number; y: number } | null = null;
let sprayTargetWorld: { x: number; y: number; z: number } | null = null;
let sprayHitPulse = 0;
let sprayTargetScreen: { x: number; y: number; visible: boolean } | null = null;

function sceneCanAct(): boolean {
  return sceneActionsAvailable({
    active: !ended && !transitAction && !stairWalk,
    inTargetRoom: currentRoom === targetRoom(),
    quizOpen,
    fadeLocked: fadeLock,
  });
}

/** 选择角色朝向附近的明火格；贴身火允许大角度自救。 */
function frontFireCell(room: RoomState): { x: number; y: number } | null {
  const heading = stage3d ? stage3d.actorHeading() : actorHeading ?? 0;
  const cells = [];
  for (let y = 0; y < room.config.rows; y++) {
    for (let x = 0; x < room.config.cols; x++) {
      const cell = cellAt(room, x, y);
      cells.push({ x, y, fire: cell.fire });
    }
  }
  return selectSprayTarget(
    cells,
    actor,
    { x: Math.sin(heading), z: Math.cos(heading) },
    (cell) => ({ x: (cell.x + 0.5) * 0.75 - 3, z: (cell.y + 0.5) * 0.75 - 3 })
  );
}

function stopSceneActions(): void {
  spraying = false;
  rescueHold = false;
  rescueProgress = null;
  sprayAccumulator = 0;
  sprayTarget = null;
  sprayTargetWorld = null;
  sprayTargetScreen = null;
}

/** 每帧由移动更新调用；返回 true 时本帧禁止移动（救援引导/背起中）。 */
function updateSceneActions(dt: number): boolean {
  // 走廊隔门冷却不属于“进入目标房间后的场景动作”，单独处理。
  if (isRescueLab && currentRoom === LAB_CORRIDOR && labDoorNear()) {
    return updateLabDoorCooling(dt);
  }
  if (!sceneCanAct()) {
    stopSceneActions();
    return false;
  }
  const crowdNow = activeCrowd();
  const residents = crowdNow?.residents ?? [];
  if ((isRescueLab || (isLesson && lessonRole === 'firefighter')) && currentRoom === LAB_ROOM) {
    if (updateLessonSearch(dt)) return true;
  }
  // 移动优先于持续动作：按方向键立即中断救援，避免角色被“吸”在居民身边。
  if (rescueHold && movement.vector()) {
    rescueHold = false;
    rescueProgress = null;
    return false;
  }
  const nearby = residents.map((resident) => ({
    ...resident,
    discovered: findResident(resident, actor),
  }));
  // 持续救援锁定当前目标，避免旁边更近的居民把进度“吸”走。
  const target = rescueProgress
    ? nearestResident(nearby.filter((resident) => resident.id === rescueProgress?.id), actor)
    : nearestResident(nearby, actor);
  const escorted = household || isLesson || isRescueLab
    ? nearestEscorted(residents, actor, ZONE_EXIT, CONFIRM_RADIUS)
    : null;

  if (rescueHold && escorted) {
    rescueHold = false;
    rescueProgress = null;
    handleConfirm(escorted.id);
    return false;
  }
  if (rescueHold && target) {
    const next = advanceRescueProgress(rescueProgress, target, dt);
    rescueProgress = next.progress;
    if (next.completed) {
      rescueHold = false;
      rescueProgress = null;
      handleRescue(target.id, target.verb);
      if (isLesson) showCaption('消防员', '已接上被困者。带至门口，按 E 或点击“确认交接”。');
    }
    return true;
  }
  if (rescueHold && !target) {
    rescueHold = false;
    rescueProgress = null;
  }
  if (!rescueHold) rescueProgress = null;

  // 教学与实验牵引：已带离者在玩家身后排队跟随，到门口附近停下等待交接。
  if (isLesson || isRescueLab) {
    const heading = stage3d?.actorHeading() ?? actorHeading ?? 0;
    const escortedResidents = residents.filter((item) => item.escorted && !item.rescued && !item.dead);
    escortedResidents.forEach((resident, index) => {
      const targetPoint = residentFollowPoint(actor, heading, index);
      const atExit = Math.hypot(actor.x - ZONE_EXIT.x, actor.z - ZONE_EXIT.z) <= CONFIRM_RADIUS;
      const destination = atExit ? { x: ZONE_EXIT.x + 0.65 + index * 0.45, z: ZONE_EXIT.z + 0.8 + index * 0.4 } : targetPoint;
      const follow = 1 - Math.exp(-8 * dt);
      resident.x += (destination.x - resident.x) * follow;
      resident.z += (destination.z - resident.z) * follow;
    });
  }

  if (!spraying) {
    sprayAccumulator = 0;
    sceneHint = '';
    return false;
  }
  sceneHint = '';
  const room = roomOf(currentRoom);
  const toolId: 'hose' | 'extinguisher' = sceneTool;
  if (!toolAvailable(loadout, toolId)) {
    spraying = false;
    sceneHint = toolId === 'hose' ? '水带已用尽' : '灭火器已用尽';
    return false;
  }
  const targetCell = frontFireCell(room);
  sprayTarget = targetCell;
  sprayTargetWorld = null;
  sprayTargetScreen = null;
  if (targetCell && floorPlan) {
    const wx = (targetCell.x + 0.5) * 0.75 - 3;
    const wz = (targetCell.y + 0.5) * 0.75 - 3;
    const roomPlan = floorPlan.byId[currentRoom];
    if (roomPlan) {
      const global = toGlobal(roomPlan, { x: wx, z: wz });
      sprayTargetWorld = { x: global.x, y: (stairFeetY ?? 0) + 0.8, z: global.z };
      sprayTargetScreen = stage3d
        ? stage3d.project(global.x, sprayTargetWorld.y, global.z)
        : null;
    }
  }
  if (targetCell && stage3d && Math.hypot(lastMove?.x ?? 0, lastMove?.z ?? 0) < 0.08) {
    const wx = (targetCell.x + 0.5) * 0.75 - 3;
    const wz = (targetCell.y + 0.5) * 0.75 - 3;
    const aimHeading = Math.atan2(wx - actor.x, wz - actor.z);
    actorHeading = aimHeading;
    stage3d.faceHeading(aimHeading, dt);
  }
  if (!targetCell) {
    sceneHint = '面前没有明火，转向火源';
    return false;
  }
  if (dt <= 0) return false;
  const ticking = consumeSprayTicks(sprayAccumulator, dt);
  sprayAccumulator = ticking.rest;
  if (ticking.ticks > 0) {
    const agent = toolId === 'hose' ? 'water' : 'dryPowder';
    const conditionFactor = CARRY_CONDITION_FACTOR[loadout[toolId].condition] ?? 1;
    const perTickCharge = SPRAY_CHARGE_PER_SECOND * SPRAY_TICK_SECONDS;
    let applied = 0;
    const wetNonA = room.cells.some((cell) => cell.fire > 0 && cell.fireClass !== 'A');
    for (let i = 0; i < ticking.ticks; i++) {
      if (!consumeTool(loadout, toolId, perTickCharge)) break;
      const result = spray(room, agent, targetCell.x, targetCell.y, {
        radius: SPRAY_RADIUS,
        amount: SPRAY_AMOUNT_PER_TICK * conditionFactor,
        free: true,
      });
      applied += result.effect;
    }
    if (applied > 0.0001) sprayHitPulse = 1;
    if (applied <= 0.0001) sceneHint = '这个距离喷不到，再靠近一点';
    const now = performance.now();
    if (now - sprayLogAt > 1600) {
      sprayLogAt = now;
      actions.push({
        id: 'scene-spray-' + ++actionSeq,
        at: room.t,
        action: toolId === 'hose' ? 'tool:fire-water' : 'tool:fire-powder',
        roomId: currentRoom,
        before: sampleRoom(room),
        after: sampleRoom(room),
      });
      const verbId = toolId === 'hose' ? 'fire-water' : 'fire-powder';
      toolUses[verbId] = (toolUses[verbId] ?? 0) + 1;
      if (toolId === 'hose' && wetNonA) wrongAgent += 1;
    }
    refreshTools();
    updateHud();
  }
  return false;
}

/** 供场景提示使用：当前可救援对象、交接对象或持续动作进度。 */
function sceneActionState(): {
  resident: RescueTarget | null;
  escorted: boolean;
  progress: RescueProgress | null;
  searchProgress: SearchProgress | null;
  spraying: boolean;
  tool: SceneTool;
  hint: string;
} {
  const crowdNow = activeCrowd();
  const residents = crowdNow?.residents ?? [];
  return {
    resident: sceneCanAct()
      ? nearestResident(
          residents.map((item) => ({ ...item, discovered: findResident(item, actor) })),
          actor
        )
      : null,
    escorted: Boolean(
      (household || isLesson || isRescueLab) &&
        sceneCanAct() &&
        nearestEscorted(residents, actor, ZONE_EXIT, CONFIRM_RADIUS)
    ),
    progress: rescueProgress,
    searchProgress,
    spraying: spraying && sceneCanAct(),
    tool: sceneTool,
    hint: sceneHint,
  };
}

function showCinemaCaption(speaker: string, text: string): void {
  if (!cinemaCaption) return;
  cinemaCaption.textContent = `${speaker}：${text}`;
  cinemaCaption.classList.add('show');
  window.clearTimeout(captionTimer);
  captionTimer = window.setTimeout(() => cinemaCaption.classList.remove('show'), 4400);
}

function showCinemaIntro(): void {
  if (!cinemaIntro) return;
  cinemaIntro.classList.add('show');
  window.setTimeout(() => cinemaIntro.classList.remove('show'), 3000);
}

function playIntro(): void {
  if (stage3d) showCinemaIntro();
  else view2d?.playIntro();
}

/** 电影字幕与无障碍播报：任务台词、无线电与危险事件。 */
function showCaption(speaker: string, text: string): void {
  if (stage3d) showCinemaCaption(speaker, text);
  else view2d?.setCaption({ speaker, text, at: performance.now() });
  const sr = document.getElementById('sr-caption');
  if (sr) sr.textContent = `${speaker}：${text}`;
}

function roomOf(id: string) {
  return def.building.rooms[id].room;
}

/** 内部居民 id 不直接展示；同一房间内按生成顺序称为被困者 A/B。 */
function residentDisplayName(resident: { id: string }): string {
  const crowd = activeCrowd();
  const index = crowd?.residents.findIndex((item) => item.id === resident.id) ?? -1;
  return `被困者 ${String.fromCharCode(65 + Math.max(0, index))}`;
}

/** 给 HUD 与地图用的房间名：入口、区域标签，公共空间用中文，其他回退 id。 */
function roomDisplayName(roomId: string): string {
  const lessonName = isLesson ? lessonRoomName(roomId) : null;
  if (lessonName) return lessonName;
  if (roomId === def.startRoom) return '入口';
  const floor = def.building.rooms[roomId]?.floor;
  if (roomId.startsWith('stair')) {
    // 专项课程按居民楼层口径：F1 是二层，F0 是一层；原剧情文案保持不变。
    const displayFloor = smokeTrainingMode ? (floor ?? 0) + 1 : floor ?? 0;
    return `${displayFloor}F 楼梯间`;
  }
  if (household) {
    const label = zoneLabel(household, roomId);
    if (label !== roomId) return label;
  }
  const common: [string, string][] = [
    ['corridor', '走廊'],
    ['lobby', '门厅'],
    ['hall', '走廊'],
    ['escape', '消防梯'],
    ['roof', '屋顶'],
    ['courtyard', '内院'],
    ['balcony', '阳台'],
    ['garden', '花园'],
  ];
  for (const [prefix, label] of common) {
    if (roomId.startsWith(prefix)) return label;
  }
  const match = roomId.match(/^room-(\d+)-F(\d+)$/);
  if (match) return `${match[1]} 房`;
  return roomId;
}

/** 娃娃屋地图的房间标签表；一次构建，供渲染层读取。 */
function roomLabels(): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const id of Object.keys(def.building.rooms)) {
    labels[id] = roomDisplayName(id);
  }
  return labels;
}

function targetRoom(): string {
  if (isLesson) return lessonTaskTarget();
  if (household) {
    // 全部区域处理完后，目标改为返回入口撤离。
    if (allZonesDone()) return def.startRoom;
    return household.activeRoomId ?? household.zones[0]?.roomId ?? def.targetRoom;
  }
  return def.targetRoom;
}

/** 当前区域的人群；单区域返回唯一人群，多区域按目标房间取，撤离阶段为空。 */
function activeCrowd(): CrowdState | null {
  if (household) {
    if (allZonesDone()) return null;
    return household.crowds[targetRoom()] ?? null;
  }
  return crowd;
}

/** 全部区域的人群；单区域只有一支，多区域按区域顺序返回。 */
function allCrowds(): CrowdState[] {
  if (household) return Object.values(household.crowds);
  return crowd ? [crowd] : [];
}

/** 把当前运行态整理成任务判定上下文；非任务模式返回 null。 */
function missionContext(): MissionContext | null {
  if (!mission) return null;

  if (household) {
    const summary = householdSummary(household);
    return {
      t: roomOf(targetRoom()).t,
      currentRoom,
      targetRoom: def.targetRoom,
      visitedTarget,
      rescued: summary.rescued,
      lost: summary.lost,
      total: summary.total,
      zonesDone: summary.done,
      zonesTotal: household.zones.length,
      evacuated:
        summary.done === household.zones.length && currentRoom === def.startRoom,
      wrongAgent,
      toolUses,
      downed: actor.downed,
    };
  }

  if (crowd) {
    return {
      t: roomOf(targetRoom()).t,
      currentRoom,
      targetRoom: def.targetRoom,
      visitedTarget,
      rescued: crowd.rescued,
      lost: crowd.lost,
      total: crowd.residents.length,
      zonesDone: 0,
      zonesTotal: 0,
      evacuated:
        crowd.rescued + crowd.lost >= crowd.residents.length &&
        currentRoom === def.startRoom,
      wrongAgent,
      toolUses,
      downed: actor.downed,
    };
  }

  return null;
}

/** 任务 HUD：任务进度、压力与动态威胁线。 */
function renderMission(): void {
  if (!missionHud) return;
  if (isRescueLab) {
    const pressure = clamp01(actor.exposure.smoke + actor.exposure.heat);
    missionHud.mission.textContent = '202 救援实验 · 门口交接';
    missionHud.pressure.textContent = `${Math.round(pressure * 100)}%`;
    missionHud.threat.textContent = actor.downed
      ? '行动已中断。可回到开门前或救援决定前。'
      : actor.air < 0.28
        ? '空气不足 28%；带人返回门口也需要时间。'
        : currentRoom === LAB_CORRIDOR
          ? '普通开门即可进入；不做门温测试或冷却要求。'
          : '把居民带到 202 门口，按“确认送达”完成交接。';
    missionHud.objectives.innerHTML = '';
    return;
  }
  const ctx = missionContext();
  const pressure = clamp01(actor.exposure.smoke + actor.exposure.heat);
  const fire = roomSummary(roomOf(def.targetRoom)).fire;
  let threatText = mission?.pressureHint ?? '风向会改变烟路。';
  if (isLesson) {
    threatText =
      smokeTrainingMode
        ? '先观察烟量；烟区移动保持低姿，沿楼梯向一层出口撤离。'
        : lessonRole === 'resident'
        ? lessonShelterStage > 0
          ? '已退回房间：关门、封缝、窗口求救，保持低姿。'
          : '楼梯口有烟：先判断，不盲目直立穿烟。'
        : lessonTaskCompleted
          ? '搜救与交接完成，沿来路撤回一层。'
          : actor.air < 0.4
            ? `空呼剩余 ${Math.round(actor.air * 100)}%，预留返程余量。`
            : '先测温冷却、控制开门；搜索角落并完成标记。';
  }
  if (actor.downed) {
    threatText = '你已被烟热压倒，任务失败。';
  } else if (fire > 0.6) {
    threatText = '目标房间火势正在扩大，先压制或撤离。';
  } else if (pressure > 0.6) {
    threatText = '烟热逼近上限，别硬撑。';
  }

  renderMissionHud(missionHud, {
    mission: mission ?? null,
    progress: mission && ctx ? missionProgress(mission, ctx) : null,
    pressurePct: pressure * 100,
    threatText,
    lesson: isLesson,
  });
}

/** 触发到点的任务台词；每轮只写一次日志。 */
function flushMissionBeats(): void {
  if (!missionScript || isLesson) return;
  const t = roomOf(targetRoom()).t;
  for (const beat of stepMissionScript(missionScript, t)) {
    addLog(`【${beat.speaker}】${beat.text}`, beat.kind ?? 'info');
    showCaption(beat.speaker, beat.text);
  }
}

/** 按模拟时间触发固定风向日程，每条只触发一次。 */
function applyWindSchedule(): void {
  while (
    windCursor < WIND_SCHEDULE.length &&
    director.t >= WIND_SCHEDULE[windCursor].at
  ) {
    const next = WIND_SCHEDULE[windCursor];
    setWind(director, next.x, next.y, next.speed);
    windCursor += 1;
  }
}

/** 把导演的新事件写进日志；坍塌会封锁链路，需要立刻刷新路线。 */
function flushDirectorEvents(): void {
  if (isLesson || isRescueLab) return;
  for (; seenEvents < director.events.length; seenEvents++) {
    const event: DirectorEvent = director.events[seenEvents];
    addLog(event.detail, event.kind === 'collapse' ? 'danger' : 'info');
    if (event.kind === 'collapse') {
      showCaption('现场', event.detail);
      recalcRoutes();
    }
  }
}

/**
 * 把区域完成事件写进日志；目标区域变化时同步路线、居民、工具与 HUD。
 * 提前返回可避免单区域模式反复遍历无关状态。
 */
function flushZoneEvents(): void {
  if (!household) return;

  for (; zoneEventCursor < household.events.length; zoneEventCursor++) {
    const event = household.events[zoneEventCursor];
    const line = zoneDoneLine(zoneLabel(household, event.roomId));
    addLog(`【${line.speaker}】${line.text}`, 'info');
  }

  if (household.activeRoomId === zoneWatchRoom) return;
  zoneWatchRoom = household.activeRoomId;
  renderZones();
  recalcRoutes();
  syncResidents();
  refreshTools();
  updateHud();
  if (household.activeRoomId) {
    const label = zoneLabel(household, household.activeRoomId);
    addLog('前往 ' + label, 'info');
    const line = zoneEnterLine(label);
    addLog(`【${line.speaker}】${line.text}`, 'info');
  }
}

/**
 * 每 0.5 秒采样一次目标房间与玩家的烟热暴露；
 * 同时把到点的无线电写进日志，每条只触发一次。
 */
function sampleRun(): void {
  const target = roomOf(targetRoom());
  const t = target.t;
  if (!isLesson && t - lastSampleT >= 0.5) {
    lastSampleT = t;
    exposureSamples.push({
      t,
      smoke: actor.exposure.smoke,
      heat: actor.exposure.heat,
      fire: roomSummary(target).fire,
    });
  }
  if (isLesson || isRescueLab) return;
  while (radioCursor < RADIO_LINES.length && RADIO_LINES[radioCursor].at <= t) {
    const line = RADIO_LINES[radioCursor];
    radioCursor += 1;
    addLog(`【${line.speaker}】${line.text}`);
    showCaption(line.speaker, line.text);
  }
}

/**
 * 把新失去的居民写进因果复盘；每人只记一次。
 * 多区域遍历全部人群，日志与复盘条目仍归属各自房间。
 */
function recordLosses(): void {
  for (const item of allCrowds()) {
    for (const resident of item.residents) {
      if (!resident.dead || resident.rescued) continue;
      if (lostIds.has(resident.id)) continue;
      lostIds.add(resident.id);
      const room = roomOf(item.roomId);
      const current = sampleRoom(room);
      actions.push({
        id: 'lost-' + resident.id,
        at: room.t,
        action: 'lost:' + resident.id,
        roomId: item.roomId,
        before: current,
        after: current,
      });
    }
  }
}

/**
 * 推进一个固定步长。
 * 多区域：风向日程 → 火场 → 串烟 → 人群 → 事件导演 → 区域/导演日志 → 采样。
 * 单区域：保持原有顺序，不增加串烟与 household。
 */
function advanceWorld(dt: number, stepCrowdNow = true): void {
  if (isRescueLab && !ended && !quizOpen) {
    labElapsed += dt;
    if (actor.stance !== 'upright') labEvidence.lowStanceSeconds += dt;
  }
  applyWindSchedule();
  stepScenario(def, dt);
  // 实验的门板温度与延迟回燃跟火场同一步推进，检查点保存的也是同一时刻。
  stepLabDoorSim();
  stepLabFlow(dt);
  stepLabCrewSim(dt);
  if (household) {
    // 串烟是场景级过程，救援补时间时也要继续推进。
    stepLinkSmoke(def.building, dt, director.wind);
    // 救援动作内部已推进过人群，外部补时间时只补火场、烟流与导演。
    stepHousehold(household, def.building, stepCrowdNow ? dt : 0);
  } else if (stepCrowdNow && crowd) {
    const timeScale = isLesson && lessonRole === 'firefighter' ? 0.25 : 1;
    stepCrowd(crowd, roomOf(def.targetRoom), dt * timeScale, (resident) => {
      // 教学关仅让被困者保持位置；烟热伤害仍由 resident 模型正常结算。
      return true;
    });
  }
  stepDirector(director, def.building, dt);
  flushDirectorEvents();
  flushZoneEvents();
  sampleRun();
  flushMissionBeats();
  recordLosses();
}

function recalcRoutes(): void {
  routes =
    currentRoom === targetRoom()
      ? []
      : findRoutes(def.building, currentRoom, targetRoom(), actor, 3);
  renderRoutes();
}

/** 当前房间所有可主动接近的特殊通道；封闭破拆口也包含在内。 */
function availableAccessLinks(): RoomLink[] {
  return def.building.links.filter(
    (link) =>
      !link.blocked &&
      (link.a === currentRoom || link.b === currentRoom) &&
      (link.kind === 'window' ||
        link.kind === 'ladder' ||
        link.kind === 'breach' ||
        link.kind === 'stair')
  );
}

function accessLinkLabel(link: RoomLink): string {
  if (link.kind === 'window') return '翻窗';
  if (link.kind === 'ladder') return '攀爬消防梯';
  if (link.kind === 'breach') return '破拆或穿过破口';
  const otherId = link.a === currentRoom ? link.b : link.a;
  const direction = roomFloor(otherId) >= roomFloor(currentRoom) ? '上楼' : '下楼';
  return `沿楼梯${direction}`;
}

/** 路线步骤的中文名，避免把 door/stair 这类内部 id 直接给玩家看。 */
const ROUTE_STEP_LABEL: Record<string, string> = {
  door: '门',
  stair: '楼梯',
  window: '窗',
  ladder: '消防梯',
  breach: '破拆',
};

function routeStepText(route: Route): string {
  return route.steps.map((step) => ROUTE_STEP_LABEL[step.kind] ?? step.kind).join(' → ');
}

function routeRiskText(risk: number): string {
  return risk >= 0.5 ? '高风险' : risk >= 0.25 ? '中风险' : '低风险';
}

function renderRoutes(): void {
  const accessLinks = availableAccessLinks();
  const accessHtml = accessLinks
    .map(
      (link) =>
        `<button data-access-link="${link.id}" aria-label="${accessLinkLabel(link)}">
        <b>${accessLinkLabel(link)}</b>
        <small>${roomDisplayName(link.a === currentRoom ? link.b : link.a)}</small>
      </button>`
    )
    .join('');
  if (allZonesDone() && currentRoom === def.startRoom) {
    out.routes.innerHTML = '<p class="hint">已到入口，撤离完成。</p>' + accessHtml;
    return;
  }
  if (isLesson && lessonRole === 'resident' && lessonShelterStage > 0 && currentRoom === 'room-201-F1') {
    out.routes.innerHTML = '<p class="hint">已回到 201：在上方“分步动作”中关门、封缝并到窗口求救。</p>';
    return;
  }
  if (currentRoom === targetRoom()) {
    const escortHint = household || isLesson || isRescueLab ? '带离后点“去门口”，会自动走到门口并确认送达。' : '';
    out.routes.innerHTML =
      `<p class="hint">在目标房间：WASD/方向键或右下方向键移动，靠近居民后牵出或背出；角落可能有躲藏者。工具在右侧面板。${escortHint}</p>` +
      accessHtml;
    return;
  }
  // 2D 平面图只有房间级映射，不能承诺房间内“点地面移动”。
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const hint = routeInteractionHint(stage3d ? '3d' : '2d', touch);
  const routesHtml = routes
    .map((route, index) => {
      const text = routeStepText(route);
      return `<button data-route="${index}" aria-label="选择路线 ${index + 1}：${text}">
        <span class="route-index" aria-hidden="true">${index + 1}</span>
        <b>${text}</b>
        <small>${route.time.toFixed(0)} 秒 · ${routeRiskText(route.risk)}</small>
      </button>`;
    })
    .join('');
  const empty = routes.length ? '' : '<p class="hint">没有可行路线，先休息恢复体力。</p>';
  out.routes.innerHTML = `<p class="hint">${hint}</p>${empty}${routesHtml}${accessHtml}`;
}

/** 多区域模式下渲染区域条；单区域隐藏，保持原有布局。 */
function renderZones(): void {
  if (!household) {
    out.zones.hidden = true;
    return;
  }

  const statuses = zoneStatuses(household);
  out.zones.hidden = false;
  const chips = household.zones
    .map(
      (zone) =>
        `<span class="zone-chip ${statuses[zone.roomId]}" data-zone="${zone.roomId}">${
          zone.label
        }<small>${ZONE_STATUS_TEXT[statuses[zone.roomId]]}</small></span>`
    )
    .join('');
  // 撤离阶段在区域条末尾追加一个目标 chip，提示返回入口。
  const evac = allZonesDone()
    ? `<span class="zone-chip active">${
        currentRoom === def.startRoom ? '撤离完成' : '返回入口撤离'
      }</span>`
    : '';
  out.zones.innerHTML = chips + evac;
}

/** 把 #residents 渲染成当前区域每个未获救居民一行，附牵/背按钮。 */
function renderResidents(): void {
  residentsSig = residentSignature();
  if (ended) {
    out.residents.innerHTML = '<p class="hint">本轮已结束。</p>';
    return;
  }
  if (allZonesDone()) {
    out.residents.innerHTML =
      '<p class="hint">所有区域已处理完，返回入口撤离。</p>';
    return;
  }
  if (currentRoom !== targetRoom()) {
    out.residents.innerHTML = isRescueLab
      ? '<p class="hint">门已在前方。点画面中的门或按 E 开门，进入后这里会显示居民。</p>'
      : '<p class="hint">抵达目标房间后可选择牵出或背出。</p>';
    return;
  }

  const crowdNow = activeCrowd();
  if (!crowdNow) {
    out.residents.innerHTML = '<p class="hint">当前没有可救援的居民。</p>';
    return;
  }
  const rows = crowdNow.residents
    .filter((resident) => !resident.rescued)
    .filter((resident) => !resident.hidden || findResident(resident, actor))
    .map((resident) => {
      const state = residentVisualState(resident);
      const isDead = state === 'dead';
      const canLead = state !== 'unconscious' && !isDead;
      // 已带离的居民只等门口确认；未带离的仍按牵/背处理。
      const atExit =
        Math.hypot(actor.x - ZONE_EXIT.x, actor.z - ZONE_EXIT.z) <= CONFIRM_RADIUS;
      const labStatus = isRescueLab
        ? labRuntime?.rescueLabResidentStatus(labFeedbackResident(resident)) ?? null
        : null;
      const label = resident.escorted
        ? atExit
          ? '待确认'
          : '请先到门口'
        : labStatus?.label ?? RESIDENT_STATE_TEXT[state];
      const displayName = residentDisplayName(resident);
      const actions = resident.escorted
        ? `<button data-confirm="${resident.id}" aria-label="${
            atExit ? '确认送达' : '前往门口并确认'
          }${displayName}"${isDead ? ' disabled' : ''}>${
            atExit ? '确认送达' : '去门口'
          }</button>`
        : `<button data-rescue="${resident.id}:lead" aria-label="牵出${displayName}"${
            canLead ? '' : ' disabled'
          }>牵</button>
          <button data-rescue="${resident.id}:carry" aria-label="背出${displayName}"${
            isDead ? ' disabled' : ''
          }>背</button>`;
      return `<div class="resident-row" data-resident-row="${resident.id}">
        <span class="resident-name">${displayName}</span>
        <span class="resident-meta" data-resident-meta="${resident.id}"${
          labStatus ? ` data-tone="${labStatus.tone}"` : ''
        }>${Math.round(resident.health * 100)}% · ${label}</span>
        <span class="resident-actions">${actions}</span>
      </div>`;
    })
    .join('');

  if (rows) {
    out.residents.innerHTML = rows;
    return;
  }
  const resolved = crowdNow.rescued + crowdNow.lost >= crowdNow.residents.length;
  if (household && resolved) {
    out.residents.innerHTML =
      '<p class="hint">' +
      (household.activeRoomId ? '当前区域已处理完，前往下一区域。' : '所有区域已处理完。') +
      '</p>';
    return;
  }
  out.residents.innerHTML = '<p class="hint">房间角落可能有居民，靠近搜索。</p>';
}

let residentsSig = '';

/** 列表结构与按钮状态指纹；连续血量只更新文本，避免每秒重建按钮。 */
function residentSignature(): string {
  const visibleCrowd = activeCrowd();
  const people = (visibleCrowd?.residents ?? [])
    .filter((resident) => !resident.rescued)
    .filter((resident) => !resident.hidden || findResident(resident, actor))
    .map(
      (resident) =>
        `${resident.id}:${resident.dead ? 1 : 0}:${resident.escorted ? 1 : 0}:${
          resident.mood
        }:${findResident(resident, actor) ? 1 : 0}`
    )
    .join(',');
  return `${currentRoom}|${allZonesDone() ? 1 : 0}|${ended ? 1 : 0}|${
    household?.activeRoomId ?? 'none'
  }|${pendingConfirmId ?? 'none'}|${people}`;
}

/** 血量是连续数值；只改对应行的 meta，不替换玩家正要点的按钮。 */
function updateResidentHealth(): void {
  const crowdNow = activeCrowd();
  if (!crowdNow || currentRoom !== targetRoom()) return;
  const atExit = Math.hypot(actor.x - ZONE_EXIT.x, actor.z - ZONE_EXIT.z) <= CONFIRM_RADIUS;
  for (const resident of crowdNow.residents) {
    const meta = out.residents.querySelector<HTMLElement>(
      `[data-resident-meta="${resident.id}"]`
    );
    if (!meta) continue;
    const state = residentVisualState(resident);
    const labStatus = isRescueLab
      ? labRuntime?.rescueLabResidentStatus(labFeedbackResident(resident)) ?? null
      : null;
    const label = resident.escorted
      ? atExit
        ? '待确认'
        : '请先到门口'
      : labStatus?.label ?? RESIDENT_STATE_TEXT[state];
    meta.textContent = `${Math.round(resident.health * 100)}% · ${label}`;
    if (labStatus) meta.dataset.tone = labStatus.tone;
    else delete meta.dataset.tone;
    const confirm = out.residents.querySelector<HTMLButtonElement>(
      `[data-confirm="${resident.id}"]`
    );
    if (confirm) {
      confirm.textContent = atExit ? '确认送达' : '去门口';
      confirm.setAttribute(
        'aria-label',
        `${atExit ? '确认送达' : '前往门口并确认'}${residentDisplayName(resident)}`
      );
    }
  }
}

function syncResidents(): void {
  if (residentSignature() === residentsSig) {
    updateResidentHealth();
    return;
  }
  renderResidents();
}

let toolsSig = '';

/** 工具面板的内容指纹：房间、结束状态、可用性与余量百分比。 */
function toolsSignature(actions: BuildingToolAction[], inactive: boolean): string {
  const parts = actions.map(
    (action) => `${action.verbId}:${action.enabled ? 1 : 0}:${Math.round(action.charge * 100)}`
  );
  return `${inactive ? 1 : 0}|${parts.join(',')}`;
}

/** 渲染右侧工具面板；不在目标房间、撤离阶段或已结束时全部禁用。 */
function refreshTools(): void {
  const inactive = ended || allZonesDone() || currentRoom !== targetRoom();
  const actions = buildingToolActions(roomOf(targetRoom()), loadout);
  const sig = toolsSignature(actions, inactive);
  if (sig === toolsSig) return;
  toolsSig = sig;

  out.tools.innerHTML = actions
    .map((action) => {
      const enabled = action.enabled && !inactive;
      const percent = Math.round(action.charge * 100);
      return `<button data-verb="${action.verbId}" aria-label="${action.label}，余量 ${percent}%"${
        enabled ? '' : ' disabled'
      }>${action.label}<small>${percent}%</small></button>`;
    })
    .join('');
}

/** 执行一次工具动作，并记录因果复盘与用错灭火剂的次数。 */
function runToolAction(action: BuildingToolAction): void {
  if (ended || currentRoom !== targetRoom()) return;

  const room = roomOf(targetRoom());
  const before = sampleRoom(room);
  const at = room.t;
  // 是否“用错水”，取决于动作发生时正在燃烧的火类。
  const wetNonA = room.cells.some((cell) => cell.fire > 0 && cell.fireClass !== 'A');
  const result = executeVerb(action.verbId, {
    room,
    loadout,
    actor,
    target: action.target,
  });

  actions.push({
    id: 'tool-' + action.verbId + '-' + ++actionSeq,
    at,
    action: 'tool:' + action.verbId,
    roomId: targetRoom(),
    before,
    after: sampleRoom(room),
  });

  addLog(result.lesson, result.ok ? 'ok' : 'danger');
  if (result.ok) toolUses[action.verbId] = (toolUses[action.verbId] ?? 0) + 1;
  if (action.verbId === 'fire-water' && result.ok && wetNonA) wrongAgent += 1;

  refreshTools();
  updateHud();
}

function routeFromSteps(steps: RoomLink[]): Route {
  return {
    steps,
    time: steps.reduce((sum, link) => sum + link.time, 0),
    risk: steps.reduce((sum, link) => sum + link.risk, 0),
    score: 0,
  };
}

function routeBlockedMessage(link: RoomLink): void {
  if (link.kind === 'ladder') {
    addLog('体力或负重不足以攀爬消防梯，先休息或卸下装备。', 'danger');
  } else {
    addLog('这条通道现在过不去，重新规划。', 'danger');
  }
}

/** 教学关通行总闸：只拦截浓烟、热门和返程三个决策点。 */
function lessonAccessGate(link: RoomLink, proceed: () => void): void {
  if (isLesson && lessonRole === 'resident' && lessonShelterStage === 0 && !smokeTrainingMode) {
    const nearExit = link.a === 'stair-F0' || link.b === 'stair-F0';
    const atSmokeDecision =
      link.kind === 'stair' ||
      link.a === 'corridor-F1' ||
      link.b === 'corridor-F1' ||
      link.a === 'stair-F1' ||
      link.b === 'stair-F1';
    if (!(nearExit && (currentRoom === 'stair-F0' || currentRoom === 'entrance')) && atSmokeDecision) {
      allowLessonAccess(link, proceed);
      return;
    }
  }
  if (isLesson && lessonRole === 'firefighter' && link.kind === 'door' && !lessonTaskCompleted) {
    const is202 =
      (link.a === 'corridor-F1' && link.b === 'room-202-F1') ||
      (link.b === 'corridor-F1' && link.a === 'room-202-F1');
    if (is202 && currentRoom === 'corridor-F1') {
      allowLessonAccess(link, proceed);
      return;
    }
  }
  proceed();
}

function takeRoute(index: number): void {
  if (ended || quizOpen || fadeLock || transitAction || stairWalk) return;
  const route = routes[index];
  if (!route) return;

  stopAutoWalk();
  if (isLesson && pendingEncounterLink) {
    const link = pendingEncounterLink;
    pendingEncounterLink = null;
    if (link.kind === 'door') takeLessonDoor(link, true);
    else if (link.kind === 'stair') {
      const other = link.a === currentRoom ? link.b : link.a;
      takeLessonStair(link, roomFloor(other) >= roomFloor(currentRoom) ? 1 : -1);
    } else beginAccessApproach(link, true);
    return;
  }
  if (isLesson) {
    // 教学关只执行玩家选中的当前一段；到达后重新显示下一步路线。
    const first = route.steps[0];
    if (!first) return;
    routeQueue = [];
    if (first.kind === 'door') {
      takeLessonDoor(first, true);
    } else if (first.kind === 'stair') {
      const other = first.a === currentRoom ? first.b : first.a;
      const direction = roomFloor(other) >= roomFloor(currentRoom) ? 1 : -1;
      takeLessonStair(first, direction);
    } else {
      beginAccessApproach(first, true);
    }
    return;
  }

  // 所有连接都逐段真实接近；连续门也不能用结算代替角色移动。
  startRouteQueue(route);
}

/** 预检整条路线后建立逐段真实通行队列。 */
function startRouteQueue(route: Route): void {
  const failed = preflightRoute(route, actor);
  if (failed) {
    routeBlockedMessage(failed);
    return;
  }
  const sealedBreach = route.steps.find(
    (step) => step.kind === 'breach' && !openedLinks.has(step.id) && step.sealed !== false
  );
  if (sealedBreach && !toolAvailable(loadout, 'axe')) {
    addLog('破拆口尚未凿开，但没有可用的破拆斧。', 'danger');
    audio.cue('lock');
    return;
  }
  routeQueue = [...route.steps];
  pendingTransitLink = null;
  activePathLinkId = null;
  advanceRouteQueue();
}

/** 每次只接近一个连接；门和楼梯都由角色真实走过，不再整段瞬移。 */
function advanceRouteQueue(): void {
  if (ended || quizOpen || fadeLock || transitAction || stairWalk) return;
  clearAutoPathOnly();
  pendingTransitLink = null;
  activePathLinkId = null;

  const next = routeQueue.shift();
  if (!next) return;
  if (isLesson && next.kind === 'door') {
    takeLessonDoor(next, true);
    return;
  }
  beginAccessApproach(next, true);
}

/** 普通门已打开时，沿本层路径走到门另一侧；不进入固定动作或黑场。 */
function walkThroughOpenDoor(link: RoomLink, keepQueue = false): boolean {
  if (!floorPlan || link.kind !== 'door') return false;
  const room = floorPlan.byId[currentRoom];
  const destId = link.a === currentRoom ? link.b : link.b === currentRoom ? link.a : null;
  const dest = destId ? floorPlan.byId[destId] : null;
  const destPort = dest?.ports.find((port) => port.linkId === link.id) ?? null;
  if (!room || !dest || !destPort) return false;
  if (!keepQueue) routeQueue = [];
  pendingTransitLink = null;
  activePathLinkId = link.id;
  clearAutoPathOnly();
  const from = toGlobal(room, { x: actor.x, z: actor.z });
  const to = toGlobal(dest, entryPoint(dest, destPort, 1.05));
  return startAutoWalk(from, to, true, link.id);
}

function singleRoute(link: RoomLink): Route {
  return routeFromSteps([link]);
}

/** 走到特殊连接的真实锚点；到点后由自动行走更新启动动作或楼梯。 */
function beginAccessApproach(link: RoomLink, keepQueue = false): void {
  if (ended || quizOpen || fadeLock || transitAction || stairWalk || pendingTransitLink) return;
  if (isLesson && link.kind === 'door') {
    // 准入检查通过后仍走下面的真实接近路径；到锚点再开始穿门。
    if (!allowLessonAccess(link, () => undefined)) return;
  }
  if (isRescueLab && currentRoom === LAB_CORRIDOR && isLab202Link(link) && !labEvidence.doorOpened) {
    ensureLabDoorCheckpoint(true);
  }
  // 手动选择其他通道会取消尚未完成的门口交接。
  pendingConfirmId = null;
  if (link.blocked || (link.a !== currentRoom && link.b !== currentRoom)) {
    if (!keepQueue && !(isLesson && routeQueue[0]?.id === link.id)) routeQueue = [];
    return;
  }
  if (!keepQueue && !(isLesson && routeQueue[0]?.id === link.id)) routeQueue = [];
  clearAutoPathOnly();
  pendingTransitLink = null;
  activePathLinkId = null;
  stopSceneActions();

  const preflight = preflightRoute(singleRoute(link), actor);
  if (preflight) {
    routeBlockedMessage(preflight);
    routeQueue = [];
    return;
  }
  if (link.kind === 'breach' && !openedLinks.has(link.id) && link.sealed !== false) {
    if (!toolAvailable(loadout, 'axe')) {
      addLog('这个破拆口还封着，需要破拆斧。', 'danger');
      audio.cue('lock');
      routeQueue = [];
      return;
    }
  }

  ensureFloorPlan();
  const room = floorPlan?.byId[currentRoom] ?? null;
  if (!room) {
    addLog('这里没有可通行的楼层平面。', 'danger');
    routeQueue = [];
    return;
  }

  const otherId = link.a === currentRoom ? link.b : link.a;
  if (link.kind === 'door') {
    const anchor = accessAnchor(def.building, link, currentRoom);
    if (!anchor) {
      addLog('找不到这扇门的实际位置。', 'danger');
      routeQueue = [];
      return;
    }
    const room = floorPlan?.byId[currentRoom] ?? null;
    if (!room) return;
    const from = toGlobal(room, { x: actor.x, z: actor.z });
    pendingTransitLink = link;
    activePathLinkId = link.id;
    if (Math.hypot(from.x - anchor.approach.x, from.z - anchor.approach.z) <= 0.22) {
      if (!openedLinks.has(link.id)) {
        const ports = doorPort(def.building, link);
        const port = ports ? (link.a === currentRoom ? ports.a : ports.b) : null;
        if (port) openDoor(port);
      }
      pendingTransitLink = null;
      walkThroughOpenDoor(link, keepQueue);
      return;
    }
    if (!startAutoWalk(from, anchor.approach, keepQueue, link.id)) {
      pendingTransitLink = null;
      activePathLinkId = null;
      routeQueue = [];
      addLog('无法沿楼层平面接近这扇门。', 'danger');
    }
    return;
  }
  if (link.kind === 'stair' && currentRoom.startsWith('stair')) {
    const direction: 1 | -1 = roomFloor(otherId) >= roomFloor(currentRoom) ? 1 : -1;
    const target = toGlobal(room, { x: SHAFT_ANCHOR_X, z: SHAFT_ANCHOR_Z });
    const from = toGlobal(room, { x: actor.x, z: actor.z });
    pendingTransitLink = link;
    activePathLinkId = link.id;
    if (Math.hypot(from.x - target.x, from.z - target.z) <= 0.3) {
      startStairWalk(direction, keepQueue);
      return;
    }
    // 西侧梯段井口有碰撞限制：先走到南侧平台，再沿 z=-2.4 南缘向西，
    // 不能从楼梯间中心斜穿 x<-1.55 的井口护栏。
    const staging = toGlobal(room, { x: -1.15, z: -2.65 });
    if (startAutoWalk(from, staging, keepQueue, link.id)) {
      autoPath.push({ ...target, roomId: currentRoom });
    } else {
      pendingTransitLink = null;
      activePathLinkId = null;
      routeQueue = [];
      addLog('无法接近楼梯口。', 'danger');
    }
    return;
  }

  const anchor = accessAnchor(def.building, link, currentRoom);
  if (!anchor) {
    addLog('找不到这条通道的实际位置。', 'danger');
    routeQueue = [];
    return;
  }
  const from = toGlobal(room, { x: actor.x, z: actor.z });
  pendingTransitLink = link;
  activePathLinkId = link.id;
  if (Math.hypot(from.x - anchor.approach.x, from.z - anchor.approach.z) <= 0.22) {
    startTransitAction(link, keepQueue);
    return;
  }
  if (!startAutoWalk(from, anchor.approach, keepQueue, link.id)) {
    pendingTransitLink = null;
    activePathLinkId = null;
    routeQueue = [];
    addLog('无法沿楼层平面接近这条通道。', 'danger');
  }
}

/** 从楼梯井南侧锚点开始完整 U 型攀爬；体力只在进入时结算一次。 */
function startStairWalk(direction: 1 | -1, keepQueue = false): void {
  const link = pendingTransitLink;
  if (!link || link.kind !== 'stair' || ended || transitAction || stairWalk) return;
  if (!keepQueue && !(isLesson && routeQueue[0]?.id === link.id)) routeQueue = [];
  if (!consumeLinkCost(actor, link, openedLinks)) {
    routeBlockedMessage(link);
    pendingTransitLink = null;
    activePathLinkId = null;
    routeQueue = [];
    return;
  }

  const plan = planStairWalk(direction);
  const waypoints = plan.waypoints.map((point) => ({ ...point }));
  const at = roomOf(targetRoom()).t;
  const before = sampleRoom(roomOf(targetRoom()));
  actor.x = SHAFT_ANCHOR_X;
  actor.z = SHAFT_ANCHOR_Z;
  stairFeetY = stairEntryFeetY(roomFloor(currentRoom));
  accessFeetY = null;
  moveVelocity = { x: 0, z: 0 };
  lastMove = null;
  clearAutoPathOnly();
  pendingTransitLink = null;
  activePathLinkId = null;
  stopSceneActions();
  stairWalk = { link, direction, waypoints, index: 1, at, before };
  audio.cue('stair');
}

function updateStairWalk(dt: number): void {
  const walk = stairWalk;
  if (!walk || ended) return;
  if (walk.index >= walk.waypoints.length) {
    finishStairWalk();
    return;
  }

  const target = walk.waypoints[walk.index];
  const dx = target.x - actor.x;
  const dz = target.z - actor.z;
  const distance = Math.hypot(dx, dz);
  if (distance <= 0.08) {
    walk.index += 1;
    return;
  }

  const floor = roomFloor(currentRoom);
  if (stairFeetY === null) stairFeetY = stairEntryFeetY(floor);
  const step = actorSpeed(actor, 2.2) * dt * 0.72;
  const scale = Math.min(distance, step) / distance;
  const move = moveOnStairs(
    { x: actor.x, z: actor.z },
    { x: actor.x + dx * scale, z: actor.z + dz * scale },
    roomFloor(currentRoom),
    stairFeetY,
    0.26
  );
  actor.x = move.x;
  actor.z = move.z;
  stairFeetY = move.feetY;
  accessFeetY = null;
  const heading = Math.atan2(dx, dz);
  actorHeading = heading;
  stage3d?.faceHeading(heading, 0);
  moveVelocity = { x: dx / distance, z: dz / distance };
  lastMove = { ...moveVelocity };
  autoFollowing = true;

  if (move.floorDelta !== 0) finishStairFloor(move.floorDelta);
  if (Math.hypot(target.x - actor.x, target.z - actor.z) <= 0.16) walk.index += 1;
  if (walk.index >= walk.waypoints.length) finishStairWalk();
}

function finishStairWalk(): void {
  const walk = stairWalk;
  if (!walk) return;
  const { link, at, before } = walk;
  stairWalk = null;
  pendingTransitLink = null;
  activePathLinkId = null;
  routeQueue = [...routeQueue];
  actor.x = SHAFT_ANCHOR_X;
  actor.z = SHAFT_ANCHOR_Z;
  stairFeetY = stairEntryFeetY(roomFloor(currentRoom));
  accessFeetY = null;
  moveVelocity = { x: 0, z: 0 };
  lastMove = null;
  ensureFloorPlan();

  actions.push({
    id: 'travel-' + ++actionSeq,
    at,
    action: 'travel:stair',
    roomId: targetRoom(),
    before,
    after: sampleRoom(roomOf(targetRoom())),
  });
  addLog(`沿楼梯到达 ${roomDisplayName(currentRoom)}`, 'ok');
  recalcRoutes();
  syncResidents();
  refreshTools();
  updateHud();
  checkOutcome();
  if (isLesson) {
    if (!smokeTrainingMode) routeQueue = [];
    if (smokeTrainingMode) {
      lessonAutoRoute = !smokeFinished
        && currentRoom !== layout.entrance
        && currentRoom !== 'stair-F1'
        && currentRoom !== 'stair-F0';
      lessonAutoPauseUntil = performance.now() + 360;
    } else if (currentRoom === targetRoom() && lessonRole === 'firefighter') {
      lessonAutoRoute = false;
    } else if (lessonAutoRoute) {
      lessonAutoPauseUntil = performance.now() + 420;
    }
  } else if (!ended && routeQueue.length > 0) advanceRouteQueue();
}

/** 开始翻窗、爬梯、穿破口或房间内跃层楼梯。 */
function startTransitAction(link: RoomLink, keepQueue = false): void {
  if (ended || quizOpen || fadeLock || transitAction || stairWalk) return;
  if (!keepQueue && !(isLesson && routeQueue[0]?.id === link.id)) routeQueue = [];

  if (isLesson && link.kind === 'door') {
    // 教学门复用真实接近/穿门动作，避免点击后瞬间换房。
    const anchor = accessAnchor(def.building, link, currentRoom);
    if (!anchor) {
      addLog('找不到这扇门的位置，请手动走到门口。', 'danger');
      return;
    }
    routeQueue = [];
    if (!openedLinks.has(link.id)) {
      const ports = doorPort(def.building, link);
      const room = floorPlan?.byId[currentRoom];
      const port = ports && room ? (link.a === currentRoom ? ports.a : ports.b) : null;
      if (port && room) openDoor(port);
    }
    const actionTime = Math.min(2.4, Math.max(1.1, link.time * 0.55));
    const at = roomOf(targetRoom()).t;
    const before = sampleRoom(roomOf(targetRoom()));
    transitAction = {
      link,
      anchor,
      mode: 'access',
      elapsed: 0,
      time: actionTime,
      at,
      before,
    };
    pendingTransitLink = null;
    activePathLinkId = null;
    clearAutoPathOnly();
    stopSceneActions();
    moveVelocity = { x: 0, z: 0 };
    lastMove = null;
    const room = floorPlan?.byId[currentRoom];
    if (room) {
      const local = toLocal(room, anchor.approach);
      actor.x = local.x;
      actor.z = local.z;
    }
    audio.cue('door');
    return;
  }

  const anchor = accessAnchor(def.building, link, currentRoom);
  if (!anchor) {
    addLog('找不到这条通道的实际位置。', 'danger');
    routeQueue = [];
    return;
  }

  const firstOpening = link.kind === 'breach' && !openedLinks.has(link.id);
  if (firstOpening) {
    const amount = Math.min(0.18, link.time * 0.025);
    if (!consumeTool(loadout, 'axe', amount)) {
      addLog('破拆斧不可用，无法凿开这个破拆口。', 'danger');
      routeQueue = [];
      pendingTransitLink = null;
      activePathLinkId = null;
      return;
    }
  }

  const actionTime =
    link.kind === 'breach' && openedLinks.has(link.id) ? 0.1 : link.time;
  const costLink =
    link.kind === 'breach'
      ? { ...link, sealed: false, time: actionTime }
      : link;
  const costOpened =
    link.kind === 'breach' ? new Set([...openedLinks, link.id]) : openedLinks;
  if (!consumeLinkCost(actor, costLink, costOpened)) {
    routeBlockedMessage(link);
    routeQueue = [];
    pendingTransitLink = null;
    activePathLinkId = null;
    return;
  }

  const at = roomOf(targetRoom()).t;
  const before = sampleRoom(roomOf(targetRoom()));
  transitAction = {
    link,
    anchor,
    mode: link.kind === 'breach' ? 'breach' : 'access',
    elapsed: 0,
    time: Math.max(0.05, actionTime),
    at,
    before,
  };
  pendingTransitLink = null;
  activePathLinkId = null;
  clearAutoPathOnly();
  stopSceneActions();
  moveVelocity = { x: 0, z: 0 };
  lastMove = null;
  accessFeetY = anchor.fromY;
  const room = floorPlan?.byId[currentRoom];
  if (room) {
    const local = toLocal(room, anchor.approach);
    actor.x = local.x;
    actor.z = local.z;
  }
  if (link.kind === 'window') audio.cue('door');
  else if (link.kind === 'ladder' || link.kind === 'stair') audio.cue('stair');
}

function updateTransitAction(dt: number): void {
  const action = transitAction;
  if (!action || ended) return;
  action.elapsed += dt;
  const progress = clamp01(action.elapsed / action.time);
  const position =
    action.mode === 'breach'
      ? { x: action.anchor.approach.x, z: action.anchor.approach.z, y: action.anchor.fromY }
      : accessPositionAt(action.anchor, progress);
  const room = floorPlan?.byId[currentRoom];
  if (room) {
    const local = toLocal(room, position);
    actor.x = local.x;
    actor.z = local.z;
  }
  accessFeetY = position.y;
  if (action.elapsed + 1e-9 >= action.time) finishTransitAction();
}

function finishTransitAction(): void {
  const action = transitAction;
  if (!action) return;
  const { link, anchor, at, before } = action;
  transitAction = null;
  pendingTransitLink = null;
  activePathLinkId = null;
  moveVelocity = { x: 0, z: 0 };
  lastMove = null;

  if (link.kind === 'breach') {
    const firstOpening = !openedLinks.has(link.id);
    link.sealed = false;
    openedLinks.add(link.id);
    floorKey = '';
    ensureFloorPlan();
    actions.push({
      id: 'travel-' + ++actionSeq,
      at,
      action: firstOpening ? 'travel:breach-open' : 'travel:breach',
      roomId: targetRoom(),
      before,
      after: sampleRoom(roomOf(targetRoom())),
    });
    addLog(firstOpening ? '破拆口已凿开，可以穿过。' : '穿过破口。', 'ok');
    recalcRoutes();
    refreshTools();
    updateHud();
    walkThroughBreach(link, routeQueue.length > 0);
    return;
  }

  const toRoomId = anchor.toRoomId;
  const destPlan = buildFloorPlan(def.building, roomFloor(toRoomId));
  const destRoom = destPlan?.byId[toRoomId] ?? null;
  const local = destRoom ? toLocal(destRoom, anchor.exit) : { x: 0, z: 0 };
  currentRoom = toRoomId;
  actor.x = local.x;
  actor.z = local.z;
  accessFeetY = null;
  stairFeetY = currentRoom.startsWith('stair') ? stairEntryFeetY(roomFloor(currentRoom)) : null;
  if (currentRoom === def.targetRoom) visitedTarget = true;
  if (link.kind === 'window') {
    for (const id of [link.a, link.b]) {
      const opening = roomOf(id).openings.window;
      if (opening) opening.broken = true;
    }
    openedLinks.add(link.id);
  }
  syncPanelTab();
  ensureFloorPlan();
  actions.push({
    id: 'travel-' + ++actionSeq,
    at,
    action: 'travel:' + link.kind,
    roomId: targetRoom(),
    before,
    after: sampleRoom(roomOf(targetRoom())),
  });
  if (isLesson) {
    const roomName = roomDisplayName(currentRoom);
    showCaption(
      lessonRole === 'resident' ? '201 住户' : '消防员',
      currentRoom === 'corridor-F1' && lessonRole === 'resident'
        ? '楼梯口有烟。压低身体，不要深呼吸。'
        : `已到达${roomName}。${lessonRole === 'resident' ? '留意出口与退路。' : '按任务卡顺序处置。'}`
    );
    if (lessonRole === 'resident') actor.exposure.smoke = clamp01(actor.exposure.smoke + 0.012);
  }
  recalcRoutes();
  syncResidents();
  refreshTools();
  updateHud();
  checkOutcome();
  if (isLesson) {
    routeQueue = [];
    pendingFace = true;
    pendingFaceAt = performance.now();
    if (smokeTrainingMode) {
      lessonAutoRoute = !smokeFinished
        && currentRoom !== layout.entrance
        && currentRoom !== 'corridor-F1'
        && currentRoom !== 'stair-F1';
      lessonAutoPauseUntil = performance.now() + 360;
    } else if (currentRoom === 'corridor-F1' && lessonRole === 'firefighter' && !lessonTaskCompleted) {
      lessonAutoRoute = false;
    } else if (currentRoom === targetRoom() && lessonRole === 'firefighter') {
      lessonAutoRoute = false;
    } else if (lessonAutoRoute) {
      lessonAutoPauseUntil = performance.now() + 420;
    }
  } else if (!ended && routeQueue.length > 0) advanceRouteQueue();
  else {
    pendingFace = true;
    pendingFaceAt = performance.now();
  }
}

/** 破拆完成后沿真实洞口走到另一侧；寻路失败才回落到锚点换房。 */
function walkThroughBreach(link: RoomLink, keepQueue: boolean): void {
  const toRoomId = link.a === currentRoom ? link.b : link.a;
  const destPlan = buildFloorPlan(def.building, roomFloor(toRoomId));
  const destRoom = destPlan?.byId[toRoomId] ?? null;
  const ports = doorPort(def.building, link);
  const destPort = ports
    ? link.a === currentRoom
      ? ports.b
      : ports.a
    : destRoom?.ports.find((port) => port.linkId === link.id) ?? null;
  if (!destPlan || !destRoom || !destPort || !floorPlan) {
    finishWalk(link, toRoomId, { x: 0, z: 0 });
    return;
  }
  const local = entryPoint(destRoom, destPort, 0.9);
  const target = toGlobal(destRoom, local);
  const fromRoom = floorPlan.byId[currentRoom];
  if (!fromRoom) {
    finishWalk(link, toRoomId, local);
    return;
  }
  const from = toGlobal(fromRoom, { x: actor.x, z: actor.z });
  if (!startAutoWalk(from, target, keepQueue, link.id)) {
    finishWalk(link, toRoomId, local);
  }
}

const interactButton = document.getElementById('interact') as HTMLButtonElement | null;
const interactLabel = document.getElementById('interact-label');
const sceneFade = document.getElementById('scene-fade');
/** 黑场期间锁住移动与交互，避免转场中被重复触发。 */
let fadeLock = false;

/** 当前正在接近或路线规划中的下一条通道；没有路线时返回 null。 */
function nextLink(): RoomLink | null {
  if (ended || transitAction || stairWalk) return null;
  if (pendingTransitLink) return pendingTransitLink;
  if (currentRoom === targetRoom()) return null;
  return routes[0]?.steps[0] ?? null;
}

/** 消防梯/楼梯没有墙口，只有走到实际锚点附近才显示交互。 */
function nearestVerticalAccess(): RoomLink | null {
  if (!floorPlan || pendingTransitLink || transitAction || stairWalk) return null;
  const room = floorPlan.byId[currentRoom];
  if (!room) return null;
  const routeId = nextLink()?.id ?? null;
  let best: RoomLink | null = null;
  let bestDistance = 1.35;
  for (const link of availableAccessLinks()) {
    if (link.kind !== 'ladder' && link.kind !== 'stair') continue;
    const anchor = accessAnchor(def.building, link, currentRoom);
    let point = anchor ? toLocal(room, anchor.approach) : null;
    if (link.kind === 'stair' && currentRoom.startsWith('stair')) {
      point = { x: SHAFT_ANCHOR_X, z: SHAFT_ANCHOR_Z };
    }
    if (!point) continue;
    const distance = Math.hypot(actor.x - point.x, actor.z - point.z);
    if (distance > bestDistance) continue;
    if (best && link.id !== routeId && best.id === routeId) continue;
    best = link;
    bestDistance = distance;
  }
  return best;
}

/** 出口类型对应的动作词。 */
function exitVerb(kind: RoomLink['kind']): string {
  if (kind === 'stair') return '上楼';
  if (kind === 'window') return '翻窗';
  if (kind === 'ladder') return '攀爬';
  if (kind === 'breach') return '破拆进入';
  return '开门';
}

/** 根据角色与出口/补给点的位置显示/隐藏世界内交互提示。 */
function updateInteract(): void {
  if (!stage3d) return;
  ensureFloorPlan();
  const link = quizOpen || ended || fadeLock || transitAction || stairWalk ? null : nextLink();
  if (interactButton) {
    interactButton.classList.toggle(
      'show',
      !transitAction && !stairWalk && !ended && !quizOpen && !fadeLock
    );
  }
  if (transitAction || stairWalk) {
    document.getElementById('scene-rescue')?.classList.remove('show');
    document.getElementById('scene-spray')?.classList.remove('show');
    document.getElementById('scene-tool')?.classList.remove('show');
  }
  if (!interactButton) return;

  // 居民交互优先于门提示；按住 E 的进度由独立胶囊按钮显示。
  const scene = sceneActionState();
  const sceneRescue = document.getElementById('scene-rescue');
  const sceneRescueLabel = document.getElementById('scene-rescue-label');
  const sceneRescueProgress = document.getElementById('scene-rescue-progress') as HTMLProgressElement | null;
  if (sceneRescue && sceneRescueLabel) {
    const searchTarget = lessonNearestSearch();
    const facingHint = searchTarget ? null : labFacingHint();
    const show = Boolean(scene.resident || scene.escorted || scene.progress || searchTarget || facingHint);
    sceneRescue.classList.toggle('show', show);
    sceneRescue.setAttribute('aria-hidden', String(!show));
    if (scene.searchProgress && searchTarget) {
      sceneRescueLabel.textContent = `正在排查${searchTarget.label}… ${Math.round(
        clamp01(scene.searchProgress.elapsed / scene.searchProgress.duration) * 100
      )}%`;
      if (sceneRescueProgress) {
        sceneRescueProgress.hidden = false;
        sceneRescueProgress.max = 1;
        sceneRescueProgress.value = clamp01(scene.searchProgress.elapsed / scene.searchProgress.duration);
      }
    } else if (searchTarget) {
      sceneRescueLabel.textContent = `排查${searchTarget.label} · 按住 E`;
      if (sceneRescueProgress) sceneRescueProgress.hidden = true;
    } else if (facingHint) {
      sceneRescueLabel.textContent = `转身面向${facingHint.label}`;
      if (sceneRescueProgress) sceneRescueProgress.hidden = true;
    } else if (scene.progress) {
      sceneRescueLabel.textContent = scene.progress.verb === 'carry' ? '背起中…' : '扶起中…';
      if (sceneRescueProgress) {
        sceneRescueProgress.hidden = false;
        sceneRescueProgress.max = 1;
        sceneRescueProgress.value = clamp01(scene.progress.elapsed / scene.progress.duration);
      }
    } else {
      sceneRescueLabel.textContent = scene.escorted
        ? '确认送达'
        : scene.resident?.verb === 'carry'
          ? `背起居民 · E`
          : `引导居民 · E`;
      if (sceneRescueProgress) sceneRescueProgress.hidden = true;
    }
  }

  const sprayButton = document.getElementById('scene-spray');
  const toolBadge = document.getElementById('scene-tool');
  const canSpray =
    !isLesson &&
    (sceneCanAct() || (isRescueLab && currentRoom === LAB_CORRIDOR && labDoorNear())) &&
    !smokeTrainingMode;
  sprayButton?.classList.toggle('show', canSpray);
  sprayButton?.classList.toggle('active', scene.spraying);
  toolBadge?.classList.toggle('show', canSpray);
  if (toolBadge) {
    const charge = Math.round((scene.tool === 'hose' ? loadout.hose.charge : loadout.extinguisher.charge) * 100);
    toolBadge.textContent = sceneHint || `${scene.tool === 'hose' ? '水枪 · 2' : '灭火器 · 1'} · ${charge}%`;
  }
  const reticle = document.getElementById('scene-reticle');
  if (reticle) {
    const showReticle = scene.spraying || spraying;
    const point = sprayTargetScreen;
    reticle.style.display = showReticle && point?.visible ? 'block' : 'none';
    if (point) {
      reticle.style.left = `${point.x}px`;
      reticle.style.top = `${point.y}px`;
    }
    reticle.classList.toggle('hit', sprayHitPulse > 0.2);
    reticle.classList.toggle('no-target', !sprayTarget);
    sprayHitPulse = Math.max(0, sprayHitPulse - 0.08);
  }

  let label: string | null = null;
  // 同层门/窗/破拆口：用真实墙口判断远近，封闭破拆口也可交互。
  const portHit = nearestPort(['door', 'window', 'breach']);
  if (portHit && !(isLesson && currentRoom === targetRoom())) {
    const target = roomDisplayName(portHit.port.to);
    const portLink = roomLinkById(portHit.port.linkId);
    if (portHit.port.kind === 'window') {
      label = `翻窗 · ${target}`;
    } else if (portHit.port.kind === 'breach') {
      label = `${accessLinkLabel(portLink!)} · ${target}`;
    } else if (openedLinks.has(portHit.port.linkId)) {
      label = isLesson || isRescueLab ? `进入 · ${target}` : `按住 E 进入 · ${target}`;
    } else {
      label = isLesson || isRescueLab ? `开门 · ${target}` : `按住 E 开门 · ${target}`;
    }
  }
  const vertical = label ? null : nearestVerticalAccess();
  if (!label && vertical) {
    const nextRoom = vertical.a === currentRoom ? vertical.b : vertical.a;
    label = `${accessLinkLabel(vertical)} · ${roomDisplayName(nextRoom)}`;
  }
  if (!label && !vertical && link && (link.kind === 'ladder' || link.kind === 'breach')) {
    // 路线指示仍可告诉玩家目标，但点击后先接近真实锚点。
    const nextRoom = link.a === currentRoom ? link.b : link.a;
    label = `前往${exitVerb(link.kind)}位置 · ${roomDisplayName(nextRoom)}`;
  }
  if (!label) {
    const prop = nearestUsableProp();
    if (prop) label = prop.label;
  }

  if (!label) {
    interactButton.classList.remove('show');
    return;
  }
  if (interactLabel && interactLabel.textContent !== label) interactLabel.textContent = label;
  interactButton.setAttribute('aria-label', label);
  interactButton.classList.add('show');
}

/** 普通模式按住 E：自动走到门前、开门并穿过；方向输入优先并立即接管。 */
function startDoorPush(): void {
  if ((isLesson || isRescueLab) || ended || quizOpen || fadeLock || transitAction || stairWalk) return;
  const portHit = nearestPort(['door']);
  if (!portHit) {
    const vertical = nearestVerticalAccess();
    if (vertical?.kind === 'stair') beginAccessApproach(vertical);
    return;
  }
  const link = roomLinkById(portHit.port.linkId);
  if (!link) return;
  doorPushLinkId = link.id;
  doorPushOriginRoom = currentRoom;
  if (!openedLinks.has(link.id)) openDoor(portHit.port);
  walkThroughOpenDoor(link, false);
}

/** E 键 / 点击提示：门直接开/走，特殊通道先接近真实锚点。 */
function interact(): void {
  if (!stage3d || ended || quizOpen || fadeLock || transitAction || stairWalk) return;
  const portHit = nearestPort(['door', 'window', 'breach']);
  if (portHit) {
    const link = roomLinkById(portHit.port.linkId);
    if (!link) return;
    if (isLesson && (link.kind === 'door' || link.kind === 'stair')) {
      lessonAccessGate(link, () => {
        if (link.kind === 'door') {
          if (!openedLinks.has(link.id)) {
            openDoor(portHit.port);
            updateInteract();
          } else {
            beginAccessApproach(link, routeQueue[0]?.id === link.id);
          }
        } else {
          beginAccessApproach(link, routeQueue[0]?.id === link.id);
        }
      });
      return;
    }
    if (portHit.port.kind === 'window' || portHit.port.kind === 'breach') {
      beginAccessApproach(link);
      return;
    }
    if (isRescueLab && link.kind === 'door') {
      // 普通门一次点击即沿真实锚点接近、开门并连续穿过；没有测温/冷却门控。
      beginAccessApproach(link, routeQueue[0]?.id === link.id);
      return;
    }
    if (!openedLinks.has(portHit.port.linkId)) {
      openDoor(portHit.port);
      if (!isLesson) {
        walkThroughOpenDoor(link, routeQueue[0]?.id === link.id);
      }
      updateInteract();
      return;
    }
    // 门已开：沿门洞走到邻房门内侧，不再瞬移。
    const room = floorPlan?.byId[currentRoom] ?? null;
    const dest = floorPlan?.byId[portHit.port.to] ?? null;
    const destPort = dest?.ports.find((item) => item.linkId === portHit.port.linkId) ?? null;
    if (room && dest && destPort) {
      const local = entryPoint(dest, destPort, 1.1);
      startAutoWalk(
        toGlobal(room, { x: actor.x, z: actor.z }),
        toGlobal(dest, local)
      );
    } else {
      takeLink(link, true);
    }
    return;
  }
  const vertical = nearestVerticalAccess();
  const link = vertical ?? nextLink();
  if (
    link &&
    (link.kind === 'ladder' || link.kind === 'breach' || link.kind === 'stair' || link.kind === 'window')
  ) {
    beginAccessApproach(link);
    return;
  }
  const prop = nearestUsableProp();
  if (prop) useProp(prop);
}

/** 取用一次房间补给：灭火器/消火栓补满余量，湿毛巾立刻降低烟气暴露。 */
function useProp(prop: RoomProp): void {
  if (usedProps.has(prop.id)) return;
  if (prop.kind === 'extinguisher') {
    if (loadout.extinguisher.charge >= 0.999) {
      audio.cue('lock');
      addLog('灭火器还是满的，先留着。');
      return;
    }
    loadout.extinguisher.charge = 1;
    loadout.extinguisher.condition = 'ok';
    addLog('更换灭火器：干粉满瓶。', 'ok');
  } else if (prop.kind === 'hydrant') {
    if (loadout.hose.charge >= 0.999) {
      audio.cue('lock');
      addLog('水带还是满的，先留着。');
      return;
    }
    loadout.hose.charge = 1;
    loadout.hose.condition = 'ok';
    addLog('接好消火栓：水带满压。', 'ok');
  } else {
    actor.exposure.smoke = clamp01(actor.exposure.smoke - 0.12);
    addLog('湿毛巾捂住口鼻，烟感减轻。', 'ok');
  }
  usedProps.add(prop.id);
  audio.cue('use');
  refreshTools();
  updateHud();
  updateInteract();
}

/** 门的旧快进 fallback；特殊连接统一走真实接近与动作，不再黑场瞬移。 */
function takeLink(link: RoomLink, soft = false): void {
  if (ended || fadeLock || transitAction || stairWalk || pendingTransitLink) return;
  if (isLesson) {
    lessonAccessGate(link, () => {
      stopAutoWalk();
      if (link.kind !== 'door') beginAccessApproach(link, routeQueue[0]?.id === link.id);
      else beginAccessApproach(link, routeQueue[0]?.id === link.id);
    });
    return;
  }
  stopAutoWalk();
  if (link.kind !== 'door') {
    beginAccessApproach(link);
    return;
  }
  const single: Route = {
    steps: [link],
    time: link.time,
    risk: link.risk,
    score: link.time + link.risk * 20,
  };
  const travel = travelRoute(def.building, single, actor, currentRoom, openedLinks);
  if (!travel.ok) {
    audio.cue('lock');
    addLog('这条通道现在过不去，重新规划。', 'danger');
    recalcRoutes();
    return;
  }
  const before = sampleRoom(roomOf(targetRoom()));
  const at = roomOf(targetRoom()).t;
  const stepLabel = ROUTE_STEP_LABEL[link.kind] ?? link.kind;

  const fade = soft ? beginSoftFade : beginFade;
  fade(() => {
    currentRoom = travel.roomId;
    openedLinks.add(link.id);
    if (currentRoom.startsWith('stair')) stairFeetY = stairEntryFeetY(roomFloor(currentRoom));
    if (link.kind === 'door') lastDoorLinkId = link.id;
    if (currentRoom === def.targetRoom) visitedTarget = true;
    syncPanelTab();
    const destRoom =
      buildFloorPlan(def.building, roomFloor(currentRoom))?.byId[currentRoom] ?? null;
    const destPort = destRoom?.ports.find((port) => port.linkId === link.id) ?? null;
    // 楼梯间直接落在楼梯口；同层房间落在门内侧；否则沿用旧落点。
    if (currentRoom.startsWith('stair')) {
      actor.x = SHAFT_ANCHOR_X;
      actor.z = SHAFT_ANCHOR_Z;
      stairFeetY = stairEntryFeetY(roomFloor(currentRoom));
    } else if (destRoom && destPort) {
      const local = entryPoint(destRoom, destPort, 1.1);
      actor.x = local.x;
      actor.z = local.z;
    } else if (
      currentRoom === targetRoom() ||
      (allZonesDone() && currentRoom === def.startRoom)
    ) {
      actor.x = -2.4;
      actor.z = 0;
    } else {
      actor.x = 0;
      actor.z = 0;
    }
    floorKey = '';
    ensureFloorPlan();

    const ticks = Math.max(1, Math.round(travel.time / FIXED_DT));
    for (let i = 0; i < ticks; i++) {
      advanceWorld(FIXED_DT);
    }

    actions.push({
      id: 'travel-' + ++actionSeq,
      at,
      action: 'travel:' + stepLabel,
      roomId: targetRoom(),
      before,
      after: sampleRoom(roomOf(targetRoom())),
    });

    addLog(`通过 ${stepLabel}，到达 ${roomDisplayName(currentRoom)}`, 'ok');
    recalcRoutes();
    faceNextExit();
    syncResidents();
    refreshTools();
    updateHud();
    checkOutcome();
  });
}

/** 沿楼梯跨层：切到同一座楼梯井在目标楼层的房间，保持局部坐标与脚底高度。 */
function finishStairFloor(delta: number): void {
  const fromFloor = roomFloor(currentRoom);
  const toFloor = fromFloor + delta;
  if (toFloor < 0 || toFloor > 2) return;
  const here = floorPlan?.byId[currentRoom];
  const plan = buildFloorPlan(def.building, toFloor);
  if (!here || !plan) return;
  // 同一座楼梯在上下层的位置一致，按中心匹配。
  const target = plan.rooms.find(
    (room) =>
      room.kind === 'stair' &&
      Math.abs(room.center.x - here.center.x) < 0.01 &&
      Math.abs(room.center.z - here.center.z) < 0.01
  );
  if (!target) return;
  currentRoom = target.id;
  if (currentRoom === def.targetRoom) visitedTarget = true;
  floorKey = '';
  ensureFloorPlan();
  syncPanelTab();
  recalcRoutes();
  syncResidents();
  refreshTools();
  updateHud();
  checkOutcome();
}

/** 黑场 200ms 后换房间，遮住单房间渲染的切换。 */
function beginFade(swap: () => void): void {
  if (!sceneFade) {
    swap();
    return;
  }
  fadeLock = true;
  interactButton?.classList.remove('show');
  sceneFade.classList.add('show');
  window.setTimeout(() => {
    swap();
    sceneFade.classList.remove('show');
    fadeLock = false;
    lastMove = null;
  }, 200);
}

/** 短促半透明过渡：只用于进入/离开楼梯间，不做全黑。 */
function beginSoftFade(swap: () => void): void {
  if (!sceneFade) {
    swap();
    return;
  }
  fadeLock = true;
  interactButton?.classList.remove('show');
  sceneFade.animate(
    [{ opacity: 0 }, { opacity: 0.55 }, { opacity: 0 }],
    { duration: 220, easing: 'ease-in-out' }
  );
  window.setTimeout(() => {
    swap();
    fadeLock = false;
    lastMove = null;
  }, 110);
}

interactButton?.addEventListener('click', interact);

// —— 姿态与声音：键盘 C/M 与 HUD 按钮共用同一入口 ——
const stanceButton = document.getElementById('stance-toggle') as HTMLButtonElement | null;
const soundButton = document.getElementById('sound-toggle') as HTMLButtonElement | null;

function observeSmokeAtStair(): void {
  if (!smokeTrainingMode || ended || quizOpen) return;
  if (!isSmokeTrainingZone(currentRoom, smokeTrainingRoomSmoke(currentRoom, 0))) {
    addLog('请在二层走廊或楼梯间观察烟量。', 'info');
    return;
  }
  const smoke = lessonSmokeAtStairDoor();
  smokeRun = observeSmoke(smokeRun, smoke, roomOf(currentRoom).t);
  const observation = formatSmokeObservation(smoke);
  smokeObservation = `${observation.level}。${observation.advice}`;
  showCaption('现场观察', smokeObservation);
  addLog(`烟量观察：${smokeObservation}`, 'info');
  updateSmokeTrainingHud(true);
}

function navigateSmokeTraining(): void {
  if (!smokeTrainingMode || ended || quizOpen || transitAction || stairWalk || pendingTransitLink) return;
  // 到二层楼梯间、一层楼梯间分别停一下，让玩家确认下一段；门厅后连续撤到出口。
  lessonAutoRoute = currentRoom !== 'corridor-F1' && currentRoom !== 'stair-F1';
  lessonAutoPauseUntil = performance.now() + 300;
  const links = def.building.links.filter((link) =>
    link.a === currentRoom || link.b === currentRoom
  );
  if (currentRoom === 'corridor-F1') {
    const stairDoor = links.find((link) =>
      link.kind === 'door' &&
      (link.a === 'stair-F1' || link.b === 'stair-F1')
    );
    if (stairDoor) {
      beginAccessApproach(stairDoor);
      showCaption('撤离导航', '沿走廊前往楼梯间；移动时保持低姿。');
    }
    return;
  }
  if (currentRoom === 'stair-F1') {
    const down = links.find((link) =>
      link.kind === 'stair' &&
      (link.a === 'stair-F0' || link.b === 'stair-F0')
    );
    if (down) {
      beginAccessApproach(down);
      showCaption('撤离导航', '沿楼梯下行；低姿通过梯段，到一层后继续前往出口。');
    }
    return;
  }
  const route = findRoutes(def.building, currentRoom, layout.entrance, actor, 1)[0];
  if (route) {
    routeQueue = [];
    startRouteQueue(route);
    showCaption('撤离导航', '沿路线前往一层安全出口。');
  }
}

function updateSmokeTrainingHud(force = false): void {
  if (!smokeTrainingMode) return;
  const hud = document.getElementById('smoke-training-hud');
  if (hud) hud.hidden = false;
  const now = performance.now();
  if (!force && now - smokeLastHud < 180) return;
  smokeLastHud = now;
  const ratio = smokeRun.smokeMovingSeconds > 0
    ? Math.round((smokeRun.lowStanceSeconds / smokeRun.smokeMovingSeconds) * 100)
    : null;
  const checkpoint = currentRoom === 'corridor-F1'
    ? (smokeRun.observed ? '已观察 · 前往楼梯间' : '走廊观察点')
    : currentRoom === 'stair-F1' ? '二层楼梯间 · 低姿下行'
      : currentRoom === 'stair-F0' ? '一层楼梯间 · 继续到出口'
        : currentRoom === 'entrance' ? '一层安全出口' : '撤离路线';
  const setText = (id: string, text: string): void => {
    const node = document.getElementById(id);
    if (node) node.textContent = text;
  };
  setText('smoke-training-checkpoint', checkpoint);
  setText('smoke-training-observed', smokeRun.observed
    ? `烟量 ${Math.round(smokeRun.observedSmoke * 100)}% · 已观察`
    : '烟量未观察 · 按 Q');
  setText('smoke-training-stance', `姿态：${STANCE_LABEL[actor.stance]}`);
  setText('smoke-training-ratio', ratio === null
    ? '低姿 — · 直立 0.0s'
    : `低姿 ${ratio}% · 直立 ${smokeRun.uprightSeconds.toFixed(1)}s`);
  setText('smoke-training-guide', smokeFinished
    ? '已到达安全区域，正在返回课程复盘……'
    : smokeObservation || (smokeRun.observed
      ? '保持低姿，沿走廊进入楼梯间并下到一层；不要在烟中站立停留。'
      : '先按 Q 或点击“观察烟量”，再决定是否压低身体撤离。'));
  const routeButton = document.getElementById('smoke-route');
  if (routeButton) {
    routeButton.textContent = currentRoom === 'corridor-F1'
      ? '导航到楼梯口'
      : currentRoom.startsWith('stair-F1') ? '开始下楼'
        : currentRoom.startsWith('stair-F0') ? '继续前往出口' : '导航到一层出口';
  }
  const observe = document.getElementById('smoke-observe') as HTMLButtonElement | null;
  if (observe) observe.hidden = smokeRun.observed;
}

function paintStance(): void {
  if (!stanceButton) return;
  stanceButton.textContent = `姿态 · ${STANCE_LABEL[actor.stance]}`;
  stanceButton.setAttribute('aria-label', `当前${STANCE_LABEL[actor.stance]}，按 C 切换姿态`);
}

function cycleStance(): void {
  if (ended || quizOpen || fadeLock) return;
  actor.stance = nextStance(actor.stance);
  paintStance();
  updateInteract();
}

function paintSound(): void {
  if (!soundButton) return;
  soundButton.textContent = settings.muted ? '声音 关' : '声音 开';
  soundButton.setAttribute('aria-pressed', String(!settings.muted));
}

function toggleSound(): void {
  settings = { ...settings, muted: !settings.muted };
  audio.setMuted(settings.muted);
  try {
    saveSettings(window.localStorage, settings);
  } catch {
    // 隐私模式写不进去不影响本局。
  }
  paintSound();
}

stanceButton?.addEventListener('click', cycleStance);
soundButton?.addEventListener('click', toggleSound);
paintStance();
paintSound();

/** 实验里的居民按钮代表完整意图：距离不够时先自动接近，到位再结算所选动作。 */
function requestLabRescue(id: string, verb: RescueVerb): void {
  if (!isRescueLab) {
    handleRescue(id, verb);
    return;
  }
  if (ended || transitAction || stairWalk) return;
  const crowdNow = activeCrowd();
  const resident = crowdNow?.residents.find((item) => item.id === id);
  if (!resident || resident.dead || resident.rescued || resident.escorted) return;
  if (currentRoom !== targetRoom()) {
    addLog('先进入居民所在房间。', 'danger');
    return;
  }

  const distance = Math.hypot(resident.x - actor.x, resident.z - actor.z);
  if (distance <= RESCUE_REACH && findResident(resident, actor)) {
    handleRescue(id, verb);
    return;
  }

  const room = floorPlan?.byId[currentRoom];
  if (!room) return;
  stopAutoWalk();
  rescueHold = false;
  rescueProgress = null;
  searchHold = false;
  searchProgress = null;
  const localTarget = rescueApproachPoint(actor, resident, 0.95);
  const from = toGlobal(room, { x: actor.x, z: actor.z });
  const to = toGlobal(room, localTarget);
  if (!startAutoWalk(from, to)) {
    addLog('无法走到这名居民身边，请手动靠近。', 'danger');
    return;
  }
  pendingLabRescue = { id, verb };
  showCaption(
    '消防员',
    `正在靠近${residentDisplayName(resident)}，到位后自动${verb === 'carry' ? '背起' : '牵引'}；移动可取消。`
  );
}

function handleRescue(id: string, verb: RescueVerb): void {
  if (ended || transitAction || stairWalk) return;
  pendingConfirmId = null;
  if (allZonesDone()) return;
  if (currentRoom !== targetRoom()) {
    addLog('先到目标房间才能救人。', 'danger');
    return;
  }

  // 救援前后各取一次当前区域的聚合场，用于因果复盘。
  const crowdNow = activeCrowd();
  if (!crowdNow) return;
  const room = roomOf(targetRoom());
  const before = sampleRoom(room);
  const at = room.t;
  const t0 = crowdNow.t;
  // 实验节点必须落在动作前；失败的校验不会提交快照。
  const targetBeforeAction = crowdNow.residents.find((resident) => resident.id === id);
  const pendingFirstLab = isRescueLab && labRuntime && !labCheckpoints.firstRescue
    ? captureLabCheckpoint('firstRescue')
    : null;
  const pendingSecondLab = isRescueLab && labRuntime &&
      labCheckpoints.firstRescue !== null &&
      !labCheckpoints.secondRescue &&
      targetBeforeAction &&
      !targetBeforeAction.escorted &&
      !targetBeforeAction.rescued
    ? captureLabCheckpoint('secondRescue')
    : null;

  // 多区域、教学关与实验先带离、到门口再确认；旧单区域沿用原子救援。
  const escortMode = Boolean(household || isLesson || isRescueLab);
  const result = escortMode
    ? escortResident(crowdNow, id, actor, room, verb)
    : rescueResident(crowdNow, id, actor, room, verb);
  const elapsed = crowdNow.t - t0;

  // 救援消耗的模拟时间同样推进火场与玩家暴露，让取舍有真实代价。
  const ticks = Math.max(0, Math.round(elapsed / FIXED_DT));
  for (let i = 0; i < ticks; i++) {
    advanceWorld(FIXED_DT, false);
    stepActor(actor, roomOf(currentRoom), FIXED_DT, true, 'work');
  }

  actions.push({
    id: 'rescue-' + id + '-' + ++actionSeq,
    at,
    action: verb === 'carry' ? 'carry' : 'lead',
    roomId: targetRoom(),
    before,
    after: sampleRoom(room),
  });

  const displayName = residentDisplayName({ id });
  if (result.ok) {
    if (isRescueLab) {
      labCheckpoints = {
        ...labCheckpoints,
        firstRescue: labCheckpoints.firstRescue ?? pendingFirstLab,
        secondRescue: labCheckpoints.secondRescue ?? pendingSecondLab,
      };
    }
    if (household || isLesson || isRescueLab) {
      addLog(`${displayName} 已带离，走到门口确认送达。`, 'ok');
    } else {
      addLog(`${verb === 'carry' ? '已背出' : '已牵出'}${displayName}`, 'ok');
    }
    // 救援内部推进过世界，工具余量可能随动作变化，刷新面板。
    refreshTools();
  } else {
    addLog(`${rescueReasonText(result.reason)}（${displayName}）`, 'danger');
  }

  recordLosses();
  syncResidents();
  updateHud();
  checkOutcome();
}

/** 远处点“去门口”时先自动走到出口；已经在范围内才直接确认。 */
function requestConfirm(id: string): void {
  if ((!household && !isLesson && !isRescueLab) || ended || transitAction || stairWalk) return;
  const crowdNow = activeCrowd();
  const resident = crowdNow?.residents.find((item) => item.id === id);
  if (!resident?.escorted || resident.rescued || resident.dead) {
    handleConfirm(id);
    return;
  }
  if (Math.hypot(actor.x - ZONE_EXIT.x, actor.z - ZONE_EXIT.z) <= CONFIRM_RADIUS) {
    pendingConfirmId = null;
    handleConfirm(id);
    return;
  }

  const room = floorPlan?.byId[currentRoom];
  if (!room || currentRoom !== targetRoom()) {
    addLog('先回到目标房间门口才能确认送达。', 'danger');
    return;
  }
  const destination = toGlobal(room, ZONE_EXIT);
  pendingConfirmId = id;
  if (isLesson && Math.hypot(actor.x - ZONE_EXIT.x, actor.z - ZONE_EXIT.z) <= CONFIRM_RADIUS) {
    pendingConfirmId = null;
    handleConfirm(id);
    return;
  }
  if (!startAutoWalk(toGlobal(room, { x: actor.x, z: actor.z }), destination)) {
    pendingConfirmId = null;
    addLog('找不到通往房间门口的路，请手动走到门口。', 'danger');
    return;
  }
  addLog('带被困者前往门口，到达后自动确认。', 'info');
  syncResidents();
}

/** 多区域专属：在门口把已带离的居民转为已救出。 */
function handleConfirm(id: string): void {
  if ((!household && !isLesson && !isRescueLab) || ended || transitAction || stairWalk) return;
  if (allZonesDone()) return;
  if (currentRoom !== targetRoom()) {
    addLog('先到目标房间才能确认送达。', 'danger');
    return;
  }

  const crowdNow = activeCrowd();
  if (!crowdNow) return;
  const room = roomOf(targetRoom());
  const before = sampleRoom(room);
  const at = room.t;
  const result = confirmResident(crowdNow, id, actor);
  if (pendingConfirmId === id) pendingConfirmId = null;

  actions.push({
    id: 'confirm-' + id + '-' + ++actionSeq,
    at,
    action: 'confirm',
    roomId: targetRoom(),
    before,
    after: sampleRoom(room),
  });

  const displayName = residentDisplayName({ id });
  if (result.ok) {
    if (isRescueLab && crowdNow) {
      const confirmedAt = crowdNow.t;
      if (labEvidence.firstConfirmAt === null) {
        labEvidence.firstConfirmAt = confirmedAt;
      } else if (labEvidence.secondConfirmAt === null) {
        labEvidence.secondConfirmAt = confirmedAt;
      }
      const resident = crowdNow.residents.find((item) => item.id === id);
      if (resident) {
        resident.escorted = false;
        resident.carried = false;
      }
      // “第二次救援前”是第一次交接完成后的决策点；快照里不能留下
      // 已计入 rescued 却仍处于 escorted 的中间态。
      if (!labCheckpoints.secondRescue && labRuntime) {
        labCheckpoints = { ...labCheckpoints, secondRescue: captureLabCheckpoint('secondRescue') };
      }
      showCaption('消防员', `${displayName} 已在 202 门口完成交接。`);
    }
    if (isLesson) {
      const resident = crowdNow.residents.find((item) => item.id === id);
      if (resident) {
        // 交接后立即退出牵引队列，避免模型继续站在门口跟随。
        resident.escorted = false;
        resident.carried = false;
      }
      showCaption('消防员', `${displayName} 已交给急救组。返回继续搜索或报告返程。`);
    }
    addLog(`${displayName} 已送达门口`, 'ok');
    if (isLesson) lessonOnEscortConfirmed(id);
  } else {
    addLog(`${confirmReasonText(result.reason)}（${displayName}）`, 'danger');
  }

  recordLosses();
  syncResidents();
  refreshTools();
  updateHud();
  checkOutcome();
}

function updateHud(): void {
  const exposure = clamp01(actor.exposure.smoke + actor.exposure.heat);
  let phase = '搜救';
  if (isRescueLab) {
    phase = actor.downed ? '已倒地' : currentRoom === LAB_ROOM ? '搜救与交接' : '接近 202';
  } else if (smokeTrainingMode) {
    phase = '低姿撤离';
  } else if (isLesson && lessonRole === 'resident') {
    phase = lessonShelterStage > 0 ? '关门待援' : '撤离';
  } else if (isLesson && lessonRole === 'firefighter') {
    phase = lessonTaskCompleted ? '返程' : currentRoom === 'room-202-F1' ? '搜救' : '接近';
  } else if (household) {
    const current = runPhase(allZonesDone(), currentRoom === def.startRoom);
    phase = current === 'rescue' ? '搜救' : current === 'evacuate' ? '返回入口' : '撤离完成';
  }
  let residentLabel = '';
  const compact = window.innerWidth <= 640;
  if (household) {
    const summary = householdSummary(household);
    residentLabel = compact
      ? `救出 ${summary.rescued}/${summary.total}`
      : `救出 ${summary.rescued}/${summary.total} · 区域 ${summary.done}/${household.zones.length}`;
  } else if (smokeTrainingMode) {
    residentLabel = '专项训练 · 到达一层出口';
  } else if (isLesson && lessonRole === 'resident') {
    residentLabel = lessonShelterStage > 0 ? '已退回 201 · 等待救援' : '201 被困者 · 正在撤离';
  } else if (crowd) {
    const remaining = crowd.residents.length - crowd.rescued - crowd.lost;
    residentLabel = isRescueLab
      ? `交接 ${crowd.rescued}/${crowd.residents.length} · 等待 ${remaining}`
      : isLesson
      ? compact
        ? `交接 ${crowd.rescued} · 待救 ${remaining}`
        : `已交接 ${crowd.rescued} · 待救 ${remaining}`
      : compact
        ? `救出 ${crowd.rescued} · 待救 ${remaining}`
        : `${crowd.rescued} 救出 · ${crowd.lost} 失去 · ${remaining} 待救`;
  }
  paintHud(out, {
    room: roomDisplayName(currentRoom),
    target: roomDisplayName(targetRoom()),
    phase,
    seedLabel: isRescueLab
      ? '202 实验'
      : isLesson
      ? smokeTrainingMode ? '浓烟实训' : lessonRole === 'resident' ? '居民身份' : '消防身份'
      : daily ? `每日 #${seed}` : `种子 ${seed}`,
    staminaPct: Math.round(actor.stamina * 100),
    airPct: Math.round(actor.air * 100),
    exposurePct: Math.round(exposure * 100),
    windLabel: windText(director.wind),
    residentLabel,
    timeSeconds: isRescueLab ? labElapsed : roomOf(targetRoom()).t,
  });
  renderMission();
  if (isRescueLab && crowd && labRuntime) {
    const feedbackResidents = crowd.residents.map(labFeedbackResident);
    const feedback = labRuntime.diffRescueLabFeedback(labFeedback, actor.air, feedbackResidents);
    labFeedback = feedback.state;
    for (const event of feedback.events) {
      addLog(event.text, event.tone === 'danger' ? 'danger' : 'info');
      audio.cue(event.sound);
    }
    labEvidence.searchedSectors = [...lessonSearchedPoints];
    const doorState = labRuntime.labDoorState(roomOf(LAB_ROOM));
    const doorLine =
      currentRoom === LAB_CORRIDOR && !labEvidence.doorOpened && !doorState.open
        ? labRuntime.labDoorText(doorState)
        : '';
    const flow = labRuntime.labCorridorSmoke(def.building);
    const flowLine =
      currentRoom === LAB_ROOM || currentRoom === LAB_CORRIDOR
        ? labRuntime.labFlowText(flow.smoke, doorState.open)
        : '';
    const crewResident = labCrew.residentId
      ? crowd.residents.find((resident) => resident.id === labCrew.residentId) ?? null
      : null;
    const crewOrderId = labCrewOrderable();
    const radioStep = labRuntime.stepLabRadio(
      labRadioState,
      {
        room: currentRoom,
        door: doorState,
        corridorSmoke: flow.smoke,
        air: actor.air,
        backdraft: Boolean(labEvidence.backdraft),
        doorOpenSeconds: labEvidence.doorOpenSeconds ?? 0,
        residents: crowd.residents.map((resident) => ({
          id: resident.id,
          name: residentDisplayName(resident),
          health: resident.health,
          dead: resident.dead,
          rescued: resident.rescued,
          hidden: resident.hidden,
        })),
        crewBlocked: labCrew.phase === 'blocked',
      },
      labElapsed
    );
    labRadioState = radioStep.state;
    if (radioStep.message) {
      labRadioLine = radioStep.message.text;
      labRadioTone = radioStep.message.tone;
      labEvidence.radioHeard = (labEvidence.radioHeard ?? 0) + 1;
      addLog(
        `无线电：${radioStep.message.text}`,
        radioStep.message.tone === 'danger' ? 'danger' : 'info'
      );
    }
    labPanel?.update({
      guidance: labRuntime.rescueLabGuidance(
        currentRoom,
        crowd.residents,
        labEvidence,
        doorState,
        flow.smoke
      ),
      warning: labRuntime.rescueLabCurrentWarning(feedbackResidents, actor.air),
      coverage: labRuntime.labCoverageText(labRuntime.labSectorCoverage(lessonSearchedPoints)),
      door: doorLine,
      doorTone: doorState.level,
      flow: flowLine,
      flowTone: labRuntime.labSmokeLevel(flow.smoke),
      radio: labRadioLine,
      radioTone: labRadioTone,
      crew:
        labCrewReceipt && labElapsed < labCrewReceiptUntil
          ? `班组回报：${labCrewReceipt}`
          : labRuntime.labCrewText(
              labCrew,
              crewResident ? residentDisplayName(crewResident) : ''
            ),
      crewOrder: Boolean(crewOrderId),
      crewHold: labRuntime.labCrewHoldLabel(labCrew),
      crewHoldActive: labCrew.hold.active,
      crewHoldAvailable: !labRuntime.labCrewBusy(labCrew),
      crewCloseAvailable:
        !labRuntime.labCrewBusy(labCrew) && roomOf(LAB_ROOM).openings.door.open,
      crewSearchAvailable:
        !labRuntime.labCrewBusy(labCrew) &&
        labRuntime.labSectorCoverage(lessonSearchedPoints).missed.length > 0,
    });
    if (
      !labDoorWarned &&
      currentRoom === LAB_CORRIDOR &&
      !labEvidence.doorOpened &&
      doorState.level === 'hot'
    ) {
      labDoorWarned = true;
      addLog('门板烫手、门缝向内吸风：直接开门可能回燃。先按 2 换水枪冷却门板。', 'danger');
      showCaption('消防员', '门板烫手，门缝在吸气——先冷却再开门。');
      audio.cue('alarm');
    }
  }
  if (isLesson && !smokeTrainingMode) renderLessonActions();
  const corridorSmokeNow =
    isRescueLab && labRuntime ? labRuntime.labCorridorSmoke(def.building).smoke : 0;
  document.body.classList.toggle('lab-smoke-warn', isRescueLab && corridorSmokeNow >= 0.3);
  document.body.classList.toggle('lab-smoke-heavy', isRescueLab && corridorSmokeNow >= 0.45);
  stage3d?.setCrew(isRescueLab ? labCrewVisual() : null);
  // 任意房间都能走动：触屏方向键在未结束、未答题时保持可用。
  document.body.classList.toggle('can-move', !ended && !quizOpen);
  document.body.classList.toggle('lesson-mode', isLesson);
  document.body.classList.toggle('smoke-training', smokeTrainingMode);
  document.body.dataset.lessonRole = lessonRole ?? '';
}

function setupLessonChrome(): void {
  if (isRescueLab) {
    const saveButton = document.getElementById('save-btn');
    const continueButton = document.getElementById('continue-btn');
    if (saveButton) saveButton.hidden = true;
    if (continueButton) continueButton.hidden = true;
    const routePanel = document.querySelector<HTMLElement>('[data-panel="routes"]');
    if (routePanel) routePanel.hidden = false;
    const dock = document.getElementById('routes-panel');
    if (dock) {
      const syncLabClearance = (): void => {
        document.body.style.setProperty('--rescue-lab-dock-clearance', `${dock.offsetHeight + 12}px`);
      };
      syncLabClearance();
      if ('ResizeObserver' in window) new ResizeObserver(syncLabClearance).observe(dock);
      window.addEventListener('resize', syncLabClearance);
    }
    return;
  }
  if (!isLesson) return;
  document.querySelector<HTMLElement>('.panel-tabs')?.remove();
  document.querySelector<HTMLElement>('[data-panel="objectives"]')?.remove();
  document.querySelector<HTMLElement>('[data-panel="residents"]')?.remove();
  document.querySelector<HTMLElement>('[data-panel="tools"]')?.remove();
  document.querySelector<HTMLElement>('[data-panel="routes"] h2')?.remove();
  const oldRouteHint = document.querySelector<HTMLElement>('[data-panel="routes"] .flow-help');
  if (oldRouteHint) oldRouteHint.hidden = true;
  if (smokeTrainingMode) {
    const actionBox = document.getElementById('lesson-actions');
    const guide = document.querySelector<HTMLElement>('.lesson-guide');
    const competencies = document.getElementById('lesson-competencies');
    const tabs = document.querySelector<HTMLElement>('.panel-tabs');
    if (actionBox) actionBox.hidden = true;
    if (guide) guide.hidden = true;
    if (competencies) competencies.hidden = true;
    if (tabs) tabs.hidden = true;
    const routeTitle = document.querySelector<HTMLElement>('[data-panel="routes"] h2');
    if (routeTitle) routeTitle.textContent = '浓烟实训';
    const routeList = document.getElementById('routes');
    if (routeList) routeList.hidden = true;
  }
  const actionButtons = document.querySelector<HTMLElement>('#routes-panel .actions');
  if (actionButtons) {
    // 教学关只保留“重开本关”；不用 CSS 覆盖 hidden，避免可见按钮与
    // 无障碍隐藏状态不一致。
    actionButtons.hidden = false;
    const saveButton = document.getElementById('save-btn');
    const continueButton = document.getElementById('continue-btn');
    if (saveButton) saveButton.hidden = true;
    if (continueButton) continueButton.hidden = true;
  }
  const daily = document.getElementById('daily-link');
  const single = document.getElementById('single-link');
  if (daily) daily.hidden = true;
  if (single) single.hidden = true;
  document.querySelectorAll<HTMLElement>('#routes-panel .scene-link a').forEach((link) => {
    if (link.getAttribute('href') !== './') link.hidden = true;
  });
  const hint = document.getElementById('hint');
  if (hint) hint.hidden = true;
  const routePanel = document.querySelector<HTMLElement>('[data-panel="routes"]');
  if (routePanel) routePanel.hidden = false;

  // 行动条高度随按钮换行变化；让 E 提示和字幕始终停在面板上方，不遮挡题干。
  const dock = document.getElementById('routes-panel');
  if (dock) {
    const syncClearance = (): void => {
      document.body.style.setProperty('--lesson-dock-clearance', `${dock.offsetHeight + 28}px`);
    };
    syncClearance();
    if ('ResizeObserver' in window) new ResizeObserver(syncClearance).observe(dock);
    window.addEventListener('resize', syncClearance);
  }
}

/** 课前测：任务开始时弹出，答题期间暂停固定步推进。 */
function startPreQuiz(): void {
  const box = document.getElementById('quiz');
  if (!box) return;
  quizOpen = true;
  acc = 0;
  box.classList.add('show');
  openQuiz(box, {
    mode: 'pre',
    audience,
    mission: mission ?? null,
    onSubmit: (result) => {
      preQuizResult = result;
    },
    onClose: () => {
      quizOpen = false;
      acc = 0;
      box.classList.remove('show');
      updateHud();
      // 关闭课前测后播一次开场片名。
      playIntro();
    },
  });
  const labEntry = document.createElement('p');
  labEntry.className = 'rescue-lab-prequiz-entry';
  labEntry.style.cssText = 'margin-top:14px;text-align:center;font-size:12px';
  labEntry.innerHTML = '<a href="./building.html?scenario=202-rescue" style="color:var(--accent);text-underline-offset:4px">202 救援实验 · 独立短局（不计课程成绩）</a>';
  box.appendChild(labEntry);
}

/** 课后测：嵌在结算卡片里，复用同一套题与前测成绩算增益。 */
function startPostQuiz(): void {
  const box = document.getElementById('outcome-quiz');
  if (!box) return;
  box.innerHTML = '';
  openQuiz(box, {
    mode: 'post',
    audience,
    mission: mission ?? null,
    preResult: preQuizResult,
  });
}

function finishSmokeTraining(): void {
  if (smokeFinished) return;
  smokeFinished = true;
  const result = smokeTrainingResult(smokeRun, true);
  const payload = {
    unitId: 'resident-smoke',
    completed: result.completed,
    mastered: result.mastered,
    score: result.score,
    observed: smokeRun.observed,
    lowStanceRatio: result.lowStanceRatio,
    uprightSeconds: smokeRun.uprightSeconds,
    reasons: result.reasons,
  };
  try {
    sessionStorage.setItem('golden-hour.course.simulation-result', JSON.stringify(payload));
  } catch {
    // 回跳仍可进行；课程页会提示手动查看结果。
  }
  showCaption('训练完成', result.mastered
    ? `低姿通过 ${Math.round(result.lowStanceRatio * 100)}%，正在返回课程复盘。`
    : '已完成撤离。返回课程查看哪些动作还需要修正。');
  updateSmokeTrainingHud(true);
  window.setTimeout(() => {
    window.location.href = './course.html?unit=resident-smoke&simulation=complete';
  }, 1600);
}

function checkOutcome(): void {
  if (ended) return;
  if (isLesson && lessonRole) {
    if (actor.downed) {
      lessonFinish(
        false,
        lessonRole === 'resident' ? '撤离失败：被烟气压倒' : '搜救失败：空呼或烟热达到极限',
        '本次流程未完成。复盘会保留已完成步骤与危险操作，重开后可按提示修正。'
      );
    }
    if (
      lessonRole === 'resident' &&
      lessonShelterStage === 0 &&
      !smokeTrainingMode &&
      currentRoom === layout.entrance &&
      (lessonActionDone('route:low-stance') || lessonActionDone('route:run-smoke'))
    ) {
      lessonFinish();
      return;
    }
    if (
      lessonRole === 'resident' &&
      lessonActionDone('shelter:window-signal') &&
      lessonShelterStage > 0
    ) {
      lessonFinish();
      return;
    }
    if (
      lessonRole === 'firefighter' &&
      lessonTaskCompleted &&
      currentRoom === def.startRoom
    ) {
      lessonFinish();
    }
    return;
  }
  if (household) {
    if (allZonesDone()) {
      const summary = householdSummary(household);
      if (currentRoom === def.startRoom) {
        const seconds = roomOf(def.startRoom).t;
        end(
          `救出 ${summary.rescued}/${summary.total} · 已撤离`,
          `所有区域已处理完，已返回入口撤离。用时 ${seconds.toFixed(1)} 秒。`
        );
      } else if (actor.downed) {
        // 撤离路上烟热仍在累积；倒地同样按失败结算。
        end('你被烟和热压倒了', '撤离路上烟热仍在累积，没能回到入口。');
      } else if (!evacAnnounced) {
        evacAnnounced = true;
        addLog('所有区域已处理完，返回入口撤离。', 'ok');
        recalcRoutes();
        renderZones();
        updateHud();
      }
      return;
    }
  } else if (crowd) {
    const total = crowd.residents.length;
    if (isRescueLab) {
      if (actor.downed || crowd.rescued + crowd.lost >= total) {
        showRescueLabResult();
      }
      return;
    }
    // 先结算“所有人都有了结果”，避免最后一救后被随后累积的暴露覆盖成绩。
    if (crowd.rescued + crowd.lost >= total) {
      const seconds = def.building.rooms[def.startRoom].room.t;
      end(
        `救出 ${crowd.rescued} / ${total}`,
        `失去 ${crowd.lost} 人，用时 ${seconds.toFixed(1)} 秒。结果来自行动顺序与火场压力。`
      );
      return;
    }
  }
  if (actor.downed) {
    end('你被烟和热压倒了', '路线不是免费的：烟层、体力都会改变可选路径。');
  }
}

/** 最佳记录按户型 + 种子 + 模式隔离，避免每日挑战与普通局互相覆盖。 */
const BEST_KEY = bestStorageKey(layout.id, seed, mode);

/** 汇总本局结果：时间取目标区域时钟，峰值暴露取采样中烟+热的最大值。 */
function collectRun(): RunResult {
  let peak = 0;
  for (const sample of exposureSamples) {
    peak = Math.max(peak, sample.smoke + sample.heat);
  }
  // 任务目标只影响结算加分；自由演练为 null，不改变原有评分。
  const ctx = missionContext();
  const objectives = mission && ctx ? missionProgress(mission, ctx) : null;

  if (household) {
    const summary = householdSummary(household);
    return {
      rescued: summary.rescued,
      lost: summary.lost,
      total: summary.total,
      seconds: def.building.rooms[targetRoom()].room.t,
      peakExposure: clamp01(peak),
      wrongAgent,
      airLeft: actor.air,
      zonesDone: summary.done,
      zonesTotal: household.zones.length,
      objectivesDone: objectives?.done,
      objectivesTotal: objectives?.total,
    };
  }

  const crowdNow = crowd as CrowdState;
  return {
    rescued: crowdNow.rescued,
    lost: crowdNow.lost,
    total: crowdNow.residents.length,
    seconds: def.building.rooms[def.startRoom].room.t,
    peakExposure: clamp01(peak),
    wrongAgent,
    airLeft: actor.air,
    objectivesDone: objectives?.done,
    objectivesTotal: objectives?.total,
  };
}

/** 把存档写回运行期状态；只刷新入口面板，不改动模拟层。 */
function restoreFromSave(save: GameSave): void {
  def = save.def;
  actor = save.actor;
  paintStance();
  // 旧存档没有器材余量：保留当前新建的一套。
  if (save.loadout) loadout = save.loadout;
  // 多区域存档恢复 household；单区域存档恢复唯一人群。
  household = save.households ?? null;
  crowd = save.households ? null : save.crowd ?? null;
  director = save.director;
  currentRoom = save.currentRoom;
  openedLinks.clear();
  for (const id of save.openedLinks ?? []) openedLinks.add(id);
  for (const link of def.building.links) {
    if (link.kind === 'breach') link.sealed = !openedLinks.has(link.id);
  }
  stopAutoWalk();
  routeQueue = [];
  pendingTransitLink = null;
  activePathLinkId = null;
  transitAction = null;
  stairWalk = null;
  searchHold = false;
  searchProgress = null;
  pendingConfirmId = null;
  accessFeetY = null;
  moveVelocity = { x: 0, z: 0 };
  lastMove = null;
  stopSceneActions();
  stairFeetY = currentRoom.startsWith('stair') ? stairEntryFeetY(roomFloor(currentRoom)) : null;
  floorKey = '';
  floorPlan = null;
  ensureFloorPlan();
  // 存档没有记录“是否到过目标房间”；用位置与已救人数恢复完成状态。
  const rescuedSoFar = household
    ? householdSummary(household).rescued
    : crowd?.rescued ?? 0;
  visitedTarget = currentRoom === def.targetRoom || rescuedSoFar > 0;
  roomLabelCache = roomLabels();

  // 工具使用统计不在存档里，恢复后从零开始，避免任务目标被旧局数据误判。
  for (const key of Object.keys(toolUses)) delete toolUses[key];
  missionScript = mission ? createMissionScript(mission) : null;

  // 重置运行期状态，避免把上一局的时间轴与面板指纹带进来。
  ended = false;
  acc = 0;
  loop?.reset();
  seenEvents = director.events.length;
  zoneEventCursor = household ? household.events.length : 0;
  zoneWatchRoom = household ? household.activeRoomId : null;
  evacAnnounced = false;
  // 无线电与任务节拍按已走过的模拟时刻推进，恢复后不重播旧台词。
  const t = roomOf(targetRoom()).t;
  radioCursor = 0;
  while (radioCursor < RADIO_LINES.length && RADIO_LINES[radioCursor].at <= t) {
    radioCursor += 1;
  }
  if (missionScript) skipMissionScript(missionScript, t);
  lastSampleT = -1;
  exposureSamples.length = 0;
  actions.length = 0;
  actionSeq = 0;
  wrongAgent = 0;
  lostIds.clear();
  residentsSig = '';

  out.outcome.classList.remove('show');
  renderZones();
  recalcRoutes();
  syncResidents();
  refreshTools();
  updateHud();
  syncPanelTab();
  addLog('已恢复上一局。', 'ok');
}

/** 保存当前进度；已经结束的局没有恢复价值，直接拒绝。 */
function saveCurrent(): void {
  if (isRescueLab) return;
  if (ended) {
    addLog('本局已结束，无法保存。', 'danger');
    return;
  }
  if (transitAction || stairWalk) {
    addLog('通行动作进行中，完成后再保存。', 'danger');
    return;
  }
  const openedLinkIds = [...openedLinks];
  const save = createSave(
    household
      ? {
          def,
          actor,
          households: household,
          director,
          currentRoom,
          loadout,
          openedLinks: openedLinkIds,
        }
      : {
          def,
          actor,
          crowd: crowd ?? undefined,
          director,
          currentRoom,
          loadout,
          openedLinks: openedLinkIds,
        }
  );
  try {
    window.localStorage.setItem(SAVE_KEY, serializeSave(save));
  } catch {
    addLog('保存失败：浏览器存储不可用。', 'danger');
    return;
  }
  addLog('已保存当前进度。', 'ok');
}

function end(title: string, body: string): void {
  ended = true;
  out.outcomeTitle.textContent = title;
  out.outcomeBody.textContent = body;
  const run = collectRun();
  const breakdown = scoreRun(run);
  // 匿名运行摘要：不包含玩家输入与个人信息。
  diag.record(
    'run',
    JSON.stringify({
      layout: layout.id,
      mode,
      rescued: run.rescued,
      lost: run.lost,
      total: run.total,
      seconds: Math.round(run.seconds),
      score: breakdown.score,
      peakExposure: Number(run.peakExposure.toFixed(2)),
      wrongAgent: run.wrongAgent,
    })
  );
  const previous = readBest(window.localStorage, BEST_KEY);
  const comparison = previous ? compareRuns(run, previous.run) : null;
  // 首次记录或刷新最佳时，连同截断后的曲线一起写回。
  const record: BestRecord =
    !previous || comparison?.better
      ? { run, curve: trimCurve(exposureSamples, 150) }
      : previous;
  if (!previous || comparison?.better)
    writeBest(window.localStorage, BEST_KEY, record);
  // 解锁进度按户型记最高分；每日挑战与普通局共用同一份进度。
  progress = recordRun(progress, layout.id, breakdown.score);
  saveProgress(progress);
  renderScore(out.outcomeScore, breakdown, comparison, progress.best[layout.id]);
  renderCurve(out.curve, exposureSamples, record.curve);
  // 取最近 6 条动作，逐条给出前后场差异与中文因果解释。
  const debrief = buildDebrief(actions).slice(-6);
  // 多区域用区域显示名，单区域保持原始房间 id。
  renderDebrief(out.debrief, debrief, (roomId) =>
    household ? zoneLabel(household, roomId) : roomId
  );
  // 课后测在结算内展示；有前测成绩时同时给出学习增益。
  startPostQuiz();
  out.outcome.classList.add('show');
  renderZones();
  renderResidents();
  refreshTools();
  // 长卡片里的课后测和按钮在底部：保留键盘焦点，但不能让浏览器
  // 为了显示“再来一次”自动滚过标题、成绩和复盘。
  const outcomeCard = out.outcome.querySelector<HTMLElement>('.card');
  if (outcomeCard) outcomeCard.scrollTop = 0;
  (document.getElementById('outcome-reset') as HTMLButtonElement | null)?.focus({
    preventScroll: true,
  });
  if (outcomeCard) outcomeCard.scrollTop = 0;
}

/** ?perf=1 的统计窗口：每秒刷新一次 FPS 与固定步长耗时。 */
let perfFrames = 0;
let perfElapsed = 0;
let perfStepMs = 0;

/** 输入在当前房间内始终可用；镜头朝向决定 WASD 的世界方向。 */
let lastMove: { x: number; z: number } | null = null;

/** 点击自动行走的折线与当前段；WASD 会立即接管。 */
let autoPath: PathStep[] = [];
let autoIndex = 0;
let autoWalk = false;
/** 点击居民后的连续意图：自动走到身边并开始牵引，无需再点一次。 */
let pendingCanvasRescue: string | null = null;
/** 本帧是否由自动行走驱动，供镜头自动跟随。 */
let autoFollowing = false;
/** 走进新房间后，等角色停下来再转向下一道门，避免按住方向键时被抢镜头。 */
let pendingFace = false;
let pendingFaceAt = 0;

function clearAutoPathOnly(): void {
  autoPath = [];
  autoIndex = 0;
  autoWalk = false;
  autoFollowing = false;
  pendingCanvasRescue = null;
  pendingLabRescue = null;
}

function stopAutoWalk(): void {
  clearAutoPathOnly();
  doorPushHold = false;
  doorPushLinkId = null;
  doorPushOriginRoom = null;
  pendingCanvasRescue = null;
  if (isLesson) {
    pendingLessonSearchPoint = null;
    pendingLessonRescue = null;
  }
  if (isLesson && pendingEncounterLink) return;
  routeQueue = [];
  pendingTransitLink = null;
  activePathLinkId = null;
  pendingConfirmId = null;
}

/**
 * 从 from 走到 to。keepQueue 用于路线队列中的特殊连接；
 * preferredLinkId 保证门与破拆口并存时走路线选中的那个洞口。
 */
function startAutoWalk(
  from: { x: number; z: number },
  to: { x: number; z: number },
  keepQueue = false,
  preferredLinkId?: string
): boolean {
  if (!floorPlan) return false;
  if (!keepQueue) routeQueue = [];
  const steps = findFloorPath(floorPlan, currentRoom, from, to, preferredLinkId);
  if (!steps || steps.length === 0) return false;
  autoPath = steps;
  autoIndex = 0;
  autoWalk = true;
  pendingCanvasRescue = null;
  activePathLinkId = preferredLinkId ?? null;
  return true;
}

/** 画布轻点：地面寻路；居民接近后救援；门/通道复用真实交互。 */
function handleCanvasPick(ndc: { x: number; y: number }): void {
  if (!stage3d || ended || quizOpen || fadeLock || transitAction || stairWalk) return;
  ensureFloorPlan();
  if (!floorPlan) return;
  const hit = stage3d.pick(ndc);
  if (!hit) return;
  lessonAutoRoute = false;
  // 点居民时保留同一目标的救援进度；地面/门等新意图直接取消旧动作。
  if (!hit.residentId) stopSceneActions();
  else {
    spraying = false;
    sprayAccumulator = 0;
    searchHold = false;
    searchProgress = null;
  }

  if (hit.doorLinkId) {
    const link = roomLinkById(hit.doorLinkId);
    if (link && (link.a === currentRoom || link.b === currentRoom)) {
      const activate = (): void => {
        const roomPlan = floorPlan?.byId[currentRoom];
        const ports = doorPort(def.building, link);
        const port = roomPlan && ports
          ? (link.a === currentRoom ? ports.a : ports.b)
          : null;
        const nearDoor = port && roomPlan
          ? Math.hypot(
            actor.x - entryPoint(roomPlan, port, 0.7).x,
            actor.z - entryPoint(roomPlan, port, 0.7).z
          ) <= 1.25
          : false;
        if (link.kind === 'door' && port && nearDoor && !openedLinks.has(link.id) && !isRescueLab) {
          openDoor(port);
          updateInteract();
          return;
        }
        beginAccessApproach(link);
      };
      if (isLesson && (link.kind === 'door' || link.kind === 'stair')) {
        lessonAccessGate(link, activate);
      } else {
        activate();
      }
    }
    return;
  }

  if (hit.residentId) {
    handleCanvasResident(hit.residentId);
    return;
  }

  if (!hit.roomId) return;
  const room = floorPlan.byId[currentRoom];
  if (!room) return;
  stopAutoWalk();
  // 点在楼梯井里也按地面点走过去，梯段高度由 moveOnStairs 接管。
  startAutoWalk(toGlobal(room, { x: actor.x, z: actor.z }), hit.point);
}

function handleCanvasResident(id: string): void {
  const resident = activeCrowd()?.residents.find((item) => item.id === id);
  if (!resident || resident.dead || resident.rescued) return;
  if (resident.escorted) {
    stopSceneActions();
    requestConfirm(id);
    return;
  }
  if (currentRoom !== targetRoom()) {
    addLog('先进入居民所在房间。', 'danger');
    return;
  }
  if (isLesson && lessonRole === 'firefighter' && (!lessonCornersChecked || !lessonMarked202)) {
    addLog('先完成 202 角落排查与搜索标记，再牵引被困者。', 'danger');
    return;
  }
  // 实验不强制搜索或标记；发现居民后可直接选择牵/背。

  const distance = Math.hypot(resident.x - actor.x, resident.z - actor.z);
  stopAutoWalk();
  if (distance <= 1.2) {
    rescueHold = true;
    rescueProgress = rescueProgress?.id === id ? rescueProgress : null;
    showCaption('消防员', `正在牵引${residentDisplayName(resident)}，保持位置；移动可中断。`);
    return;
  }

  const room = floorPlan?.byId[currentRoom];
  if (!room) return;
  rescueHold = false;
  rescueProgress = null;
  const localTarget = rescueApproachPoint(actor, resident, 0.95);
  pendingLessonRescue = null;
  pendingLessonSearchPoint = null;
  routeQueue = [];
  const from = toGlobal(room, { x: actor.x, z: actor.z });
  const to = toGlobal(room, localTarget);
  if (!startAutoWalk(from, to)) {
    pendingCanvasRescue = null;
    addLog('无法走到这名居民身边，请手动靠近。', 'danger');
    return;
  }
  pendingCanvasRescue = id;
  showCaption('消防员', `正在靠近${residentDisplayName(resident)}，到位后自动开始牵引。`);
}

/** 自动行走一帧：返回世界方向，并处理接近门洞时自动开门。 */
function stepAutoWalk(dt: number): { x: number; z: number } | null {
  if (!autoWalk || !floorPlan) return null;
  // 搜索/救援只要求进入交互半径；目标在家具旁时不必精确走到不可达坐标。
  if (pendingLessonSearchPoint) {
    const point = LESSON_SEARCH_POINTS.find((item) => item.id === pendingLessonSearchPoint);
    if (point && Math.hypot(point.x - actor.x, point.z - actor.z) <= 1.65) {
      clearAutoPathOnly();
      pendingLessonSearchPoint = null;
      searchProgress = null;
      showCaption('消防员', `已到${point.label}。按住 E 或点击“排查${point.label}”开始。`);
      updateHud();
      return null;
    }
  }
  if (pendingLessonRescue) {
    const resident = crowd?.residents.find((item) => item.id === pendingLessonRescue);
    if (resident && Math.hypot(resident.x - actor.x, resident.z - actor.z) <= 1.25) {
      clearAutoPathOnly();
      lessonRescueUpdate();
      return null;
    }
  }
  if (pendingLabRescue) {
    const intent = pendingLabRescue;
    const resident = activeCrowd()?.residents.find((item) => item.id === intent.id);
    if (resident && !resident.escorted && !resident.rescued && !resident.dead &&
        findResident(resident, actor) &&
        Math.hypot(resident.x - actor.x, resident.z - actor.z) <= RESCUE_REACH) {
      clearAutoPathOnly();
      handleRescue(intent.id, intent.verb);
      return null;
    }
  }
  if (autoIndex >= autoPath.length) {
    const reachedRescueId = pendingCanvasRescue;
    const reachedLabRescue = pendingLabRescue;
    const completedLinkId = activePathLinkId;
    clearAutoPathOnly();
    if (reachedLabRescue) {
      addLog('已到建议位置，但居民被家具挡住，请再靠近一些。', 'danger');
    }
    if (reachedRescueId) {
      const id = reachedRescueId;
      const resident = activeCrowd()?.residents.find((item) => item.id === id);
      if (resident && !resident.escorted && !resident.rescued && !resident.dead &&
          Math.hypot(resident.x - actor.x, resident.z - actor.z) <= 1.45) {
        rescueHold = true;
        rescueProgress = null;
        showCaption('消防员', `已靠近${residentDisplayName(resident)}，开始牵引；移动可中断。`);
      } else {
        addLog('已到点击位置，但居民被家具挡住，请再靠近一些。', 'danger');
      }
    }
    if (!isLesson && !pendingTransitLink && completedLinkId && routeQueue.length > 0 && !ended) {
      activePathLinkId = null;
      pendingTransitLink = null;
      advanceRouteQueue();
      return null;
    }
    if (isLesson) {
      lessonRescueUpdate();
      if (pendingTransitLink && !transitAction && !stairWalk) {
        const pending = pendingTransitLink;
        if (pending.kind === 'stair' && currentRoom.startsWith('stair')) {
          const otherId = pending.a === currentRoom ? pending.b : pending.a;
          takeLessonStair(pending, roomFloor(otherId) >= roomFloor(currentRoom) ? 1 : -1);
        } else {
          startTransitAction(pending, true);
        }
      }
    }
    return null;
  }
  const node = def.building.rooms[currentRoom];
  if (!node) {
    clearAutoPathOnly();
    return null;
  }
  const center = roomCenter(node);
  const point = autoPath[autoIndex];
  const global = { x: center.x + actor.x, z: center.z + actor.z };
  const dx = point.x - global.x;
  const dz = point.z - global.z;
  const distance = Math.hypot(dx, dz);
  // 低帧率时一帧可能跨过整段；按本帧步长放宽到达判定，避免漏掉门洞拐点。
  const advance = Math.max(0.28, actorSpeed(actor, 2.2) * Math.min(dt, 0.25) * 1.15);
  if (distance < advance) {
    autoIndex += 1;
    return stepAutoWalk(dt);
  }
  // 只有普通门会在接近时自动打开；破拆口必须先完成破拆。
  if (point.linkId && !openedLinks.has(point.linkId) && distance < 1.5) {
    const link = roomLinkById(point.linkId);
    const room = floorPlan.byId[currentRoom];
    const port =
      link?.kind === 'door'
        ? room?.ports.find((item) => item.linkId === point.linkId) ?? null
        : null;
    if (port) {
      if (isLesson) {
        // 教学热门必须先完成测温/冷却/控制，不能在寻路接近时自动打开。
        const link = roomLinkById(point.linkId);
        const is202 = link &&
          ((link.a === 'corridor-F1' && link.b === 'room-202-F1') ||
            (link.b === 'corridor-F1' && link.a === 'room-202-F1'));
        if (!is202 || lessonDoorControlled || lessonRole !== 'firefighter') openDoor(port);
      } else {
        openDoor(port);
      }
    }
  }
  return { x: dx / distance, z: dz / distance };
}

/** 屏幕方向 → 世界方向：按第三人称镜头的水平朝向旋转。 */
function worldMove(input: { x: number; z: number }): { x: number; z: number } {
  const yaw = stage3d ? stage3d.cameraYaw() : 0;
  if (!yaw) return input;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  return {
    x: input.x * cos + input.z * sin,
    z: -input.x * sin + input.z * cos,
  };
}

/** 可变步长更新：移动输入、真实通行、固定步推进与结算判定。 */
function updateWorld(dt: number): void {
  // 课前测/转场时冻结移动与模拟，避免答题或黑场期间继续消耗局面。
  if (ended || quizOpen || fadeLock) {
    lastMove = null;
    return;
  }

  ensureFloorPlan();
  const transitAtFrameStart = Boolean(transitAction || stairWalk);

  if (transitAction) {
    // 动作中按方向键只取消后续队列，不能中断当前翻窗/破拆/攀爬。
    routeQueue = routeQueueAfterMovement(routeQueue, movement.vector());
    moveVelocity = { x: 0, z: 0 };
    lastMove = null;
    autoFollowing = false;
    updateTransitAction(dt);
  } else if (stairWalk) {
    const manualInput = movement.vector();
    routeQueue = routeQueueAfterMovement(routeQueue, manualInput);
    if (manualInput && !isLesson) {
      // 普通模式方向键立即接管楼梯；保留当前脚底高度，不瞬移回平台。
      stairWalk = null;
      pendingTransitLink = null;
      activePathLinkId = null;
      moveVelocity = { x: 0, z: 0 };
      lastMove = null;
      autoFollowing = false;
    } else {
      moveVelocity = { x: 0, z: 0 };
      lastMove = null;
      autoFollowing = false;
      updateStairWalk(dt);
    }
  } else {
    const rescueLocked = updateSceneActions(dt);
    // 救援引导/背起过程中锁住移动；喷射仍可微调站位。
    const input = rescueLocked ? null : movement.vector();
    if (input) {
      if (isLesson) lessonAutoRoute = false;
      stopAutoWalk();
      const desired = worldMove(input);
      moveVelocity = smoothMoveVelocity(moveVelocity, desired, dt);
      lastMove = { x: moveVelocity.x, z: moveVelocity.z };
      autoFollowing = true;
      const speed = Math.hypot(lastMove.x, lastMove.z);
      if (speed > 0.02) {
        const targetHeading = Math.atan2(lastMove.x, lastMove.z);
        actorHeading = targetHeading;
        if (stage3d) stage3d.faceHeading(targetHeading, dt);
      }
    } else if (!rescueLocked && doorPushHold && doorPushLinkId) {
      const pushLink = roomLinkById(doorPushLinkId);
      if (!pushLink
        || (pushLink.a !== currentRoom && pushLink.b !== currentRoom)
        || (doorPushOriginRoom !== null && currentRoom !== doorPushOriginRoom)) {
        doorPushLinkId = null;
        doorPushOriginRoom = null;
        doorPushHold = false;
        clearAutoPathOnly();
        moveVelocity = smoothMoveVelocity(moveVelocity, null, dt);
        lastMove = moveVelocity;
      } else {
        if (!autoWalk) walkThroughOpenDoor(pushLink, false);
        const autoDirection = stepAutoWalk(dt);
        moveVelocity = smoothMoveVelocity(moveVelocity, autoDirection, dt);
        lastMove = autoDirection ? { x: moveVelocity.x, z: moveVelocity.z } : null;
        autoFollowing = isMovingVelocity(lastMove);
      }
    } else if (!rescueLocked && autoWalk) {
      const autoDirection = stepAutoWalk(dt);
      moveVelocity = smoothMoveVelocity(moveVelocity, autoDirection, dt);
      lastMove = autoDirection ? { x: moveVelocity.x, z: moveVelocity.z } : null;
      autoFollowing = isMovingVelocity(lastMove);
    } else {
      moveVelocity = smoothMoveVelocity(moveVelocity, null, dt);
      lastMove = moveVelocity;
      autoFollowing = false;
    }

    const moving = isMovingVelocity(lastMove);
    const room = floorPlan?.byId[currentRoom] ?? null;
    const stairRoom = room !== null && room.kind === 'stair';
    if (floorPlan && room) {
      if (stairRoom) {
        const floor = roomFloor(currentRoom);
        if (stairFeetY === null) stairFeetY = stairEntryFeetY(floor);
        if (moving && lastMove) {
          const len = Math.hypot(lastMove.x, lastMove.z) || 1;
          const speedScale = Math.min(1, len);
          const step = actorSpeed(actor, 2.2) * dt * speedScale;
          const targetLocal = {
            x: actor.x + (lastMove.x / len) * step,
            z: actor.z + (lastMove.z / len) * step,
          };
          if (isStairExitApproach({ x: actor.x, z: actor.z }, targetLocal)) {
            const node = def.building.rooms[currentRoom];
            const center = roomCenter(node);
            const result = constrainOnFloor(
              currentRoom,
              { x: center.x + targetLocal.x, z: center.z + targetLocal.z },
              floorPlan,
              (id) => openedLinks.has(id),
              { radius: 0.26, previous: { x: center.x + actor.x, z: center.z + actor.z } }
            );
            const dest = floorPlan.byId[result.roomId];
            const local = toLocal(dest ?? room, result.point);
            if (dest && dest.id !== currentRoom) {
              const link = def.building.links.find((item) =>
                (item.a === currentRoom && item.b === dest.id)
                || (item.b === currentRoom && item.a === dest.id)
              );
              if (link) finishWalk(link, dest.id, local);
            } else {
              actor.x = local.x;
              actor.z = local.z;
            }
            stairFeetY = stairEntryFeetY(floor);
          } else {
            const move = moveOnStairs(
              { x: actor.x, z: actor.z },
              targetLocal,
              floor,
              stairFeetY,
              0.26
            );
            actor.x = move.x;
            actor.z = move.z;
            stairFeetY = move.feetY;
            if (move.floorDelta !== 0) {
              finishStairFloor(move.floorDelta);
              showCaption('楼梯间', `已到 ${roomDisplayName(currentRoom)}`);
              addLog(`沿楼梯到达 ${roomDisplayName(currentRoom)}`, 'ok');
            }
          }
        } else {
          const surface = nearestStairSurface(actor.x, actor.z, floor, stairFeetY);
          if (surface) stairFeetY = surface.y;
        }
      } else {
        stairFeetY = null;
        if (moving && lastMove) {
          // 同层连续移动：建筑中心世界坐标 → 楼层碰撞 → 按目标房间决定是否换房。
          const node = def.building.rooms[currentRoom];
          const center = roomCenter(node);
          const global = { x: center.x + actor.x, z: center.z + actor.z };
          const len = Math.hypot(lastMove.x, lastMove.z) || 1;
          // 速度向量长度表示加减速程度；归一化只用于方向。
          const smokeSlow =
            isRescueLab && currentRoom === LAB_CORRIDOR && labRuntime
              ? labRuntime.labMovementFactor(
                  labRuntime.labCorridorSmoke(def.building).smoke
                )
              : 1;
          const step = actorSpeed(actor, 2.2) * dt * Math.min(1, len) * smokeSlow;
          const target = {
            x: global.x + (lastMove.x / len) * step,
            z: global.z + (lastMove.z / len) * step,
          };
          const result = constrainOnFloor(currentRoom, target, floorPlan, (id) =>
            openedLinks.has(id), { previous: global }
          );
          const dest = floorPlan.byId[result.roomId];
          if (dest && dest.id !== currentRoom) {
            const candidates = def.building.links.filter(
              (item) =>
                (item.a === currentRoom && item.b === dest.id) ||
                (item.b === currentRoom && item.a === dest.id)
            );
            const link =
              candidates.find((item) => item.id === activePathLinkId) ??
              candidates.find((item) => item.kind === 'door') ??
              candidates[0] ??
              null;
            const local = toLocal(dest, result.point);
            if (link) finishWalk(link, dest.id, local);
            else {
              actor.x = local.x;
              actor.z = local.z;
            }
          } else {
            const local = toLocal(room, result.point);
            actor.x = local.x;
            actor.z = local.z;
          }
        }
      }
    } else {
      stairFeetY = null;
      if (moving && lastMove) {
        const speedScale = Math.min(1, Math.hypot(lastMove.x, lastMove.z));
        moveActor(actor, lastMove.x, lastMove.z, dt * speedScale, undefined, stage3d ? -0.6 : undefined);
      }
      if (stage3d) {
        actor.x = Math.max(-2.7, Math.min(2.7, actor.x));
        actor.z = Math.max(-2.7, Math.min(2.7, actor.z));
      }
    }

    // 自动到门口后交接；若被碰撞停在半径外，取消等待并提示手动靠近。
    if (pendingConfirmId && !autoWalk && !transitAction && !stairWalk) {
      const confirmId = pendingConfirmId;
      if (currentRoom !== targetRoom()) {
        pendingConfirmId = null;
      } else if (
        Math.hypot(actor.x - ZONE_EXIT.x, actor.z - ZONE_EXIT.z) <= CONFIRM_RADIUS
      ) {
        handleConfirm(confirmId);
      } else {
        pendingConfirmId = null;
        addLog('还没走到门口，请继续靠近出口后确认。', 'danger');
        syncResidents();
      }
    }

    // 自动接近到点后，路径已清空但 pending 仍在；现在启动真实动作。
    if (
      pendingTransitLink &&
      !autoWalk &&
      !transitAction &&
      !stairWalk
    ) {
      const pending = pendingTransitLink;
      if (pending.kind === 'door') {
        const room = floorPlan?.byId[currentRoom];
        const ports = doorPort(def.building, pending);
        const port = room && ports
          ? (pending.a === currentRoom ? ports.a : ports.b)
          : null;
        if (port && !openedLinks.has(pending.id)) openDoor(port);
        walkThroughOpenDoor(pending, routeQueue.length > 0);
      } else if (pending.kind === 'stair' && currentRoom.startsWith('stair')) {
        const otherId = pending.a === currentRoom ? pending.b : pending.a;
        const direction = roomFloor(otherId) >= roomFloor(currentRoom) ? 1 : -1;
        if (isLesson) takeLessonStair(pending, direction);
        else startStairWalk(direction, true);
      } else {
        startTransitAction(pending, true);
      }
    }
  }

  if (smokeTrainingMode && !ended && !quizOpen && !fadeLock) {
    const trainingRoom = roomOf(currentRoom);
    const localSmoke = trainingRoom.cells.length > 0
      ? trainingRoom.cells.reduce((sum, cell) => sum + cell.smoke, 0) / trainingRoom.cells.length
      : 0;
    // 穿门动作本身不计姿态；楼梯自动下行时 lastMove 为空，以 stairWalk 判定移动。
    const trainingMoving = Boolean(stairWalk) || isMovingVelocity(lastMove);
    smokeRun = recordSmokeFrame(smokeRun, {
      roomId: currentRoom,
      x: actor.x,
      z: actor.z,
      moving: trainingMoving,
      stance: actor.stance,
      smoke: smokeTrainingRoomSmoke(currentRoom, localSmoke),
      dt: Math.min(dt, 0.1),
    });
    updateSmokeTrainingHud();
    if (currentRoom === layout.entrance && !smokeFinished) finishSmokeTraining();
  }

  // 教学自动续走：每段抵达后短暂停顿，让玩家看清房间与提示；遇到决策点即停。
  if (
    isLesson &&
    lessonAutoRoute &&
    !ended &&
    !quizOpen &&
    !transitAction &&
    !stairWalk &&
    !autoWalk &&
    !pendingTransitLink &&
    !pendingEncounterLink &&
    !pendingConfirmId &&
    performance.now() >= lessonAutoPauseUntil
  ) {
    if (lessonRole === 'resident' && lessonShelterStage > 0 && currentRoom === 'room-201-F1') {
      lessonAutoRoute = false;
    } else if (
      lessonRole === 'firefighter' &&
      !lessonTaskCompleted &&
      currentRoom === 'corridor-F1'
    ) {
      lessonAutoRoute = false;
    } else if (lessonRole === 'firefighter' && !lessonTaskCompleted && currentRoom === targetRoom()) {
      lessonAutoRoute = false;
    } else if (routes[0]) {
      takeRoute(0);
    } else {
      lessonAutoRoute = false;
    }
  }

  const stepStart = perfMode ? performance.now() : 0;
  const inTransitStep = transitAtFrameStart || Boolean(transitAction || stairWalk);
  acc += dt;
  while (acc >= FIXED_DT) {
    advanceWorld(FIXED_DT);
    if (inTransitStep) {
      // 特殊通行的体力已在进入连接时一次性结算，固定步只推进空气/烟热。
      const exposureBeforeTransit = actor.exposure.smoke + actor.exposure.heat;
      advanceTransitActor(actor, roomOf(currentRoom), FIXED_DT);
      if (isLesson && lessonRole === 'resident') {
        const gained = actor.exposure.smoke + actor.exposure.heat - exposureBeforeTransit;
        actor.exposure.smoke = Math.max(0, actor.exposure.smoke - gained * 0.82);
      }
    } else {
      const moving = isLesson ? isMovingVelocity(lastMove) : lastMove !== null;
      const exposureBefore = actor.exposure.smoke + actor.exposure.heat;
      stepActor(actor, roomOf(currentRoom), FIXED_DT, moving);
      if (isLesson && lessonRole === 'resident') {
        // 居民教学的核心是路线选择，不是被烟量数值秒杀；保留暴露与风险反馈，
        // 但把长楼梯/读题时间的累积压到可完成范围。
        const gained = actor.exposure.smoke + actor.exposure.heat - exposureBefore;
        actor.exposure.smoke = Math.max(0, actor.exposure.smoke - gained * 0.72);
      }
      if (isLesson && lessonRole === 'firefighter' && !moving) {
        // 读题、思考和站定观察不额外消耗教学关空呼；移动与救援仍有成本。
        actor.air = clamp01(actor.air + AIR_DRAIN_PER_SECOND * FIXED_DT);
      }
    }
    acc -= FIXED_DT;
  }
  if (perfMode) perfStepMs += performance.now() - stepStart;
  checkOutcome();
}

/** 当前房间平均燃烧强度，供音效层调节火焰底噪。 */
function roomFireAverage(): number {
  const room = roomOf(currentRoom);
  let sum = 0;
  for (const cell of room.cells) sum += cell.fire;
  return sum / Math.max(1, room.cells.length);
}

/** 每帧渲染：3D 第三人称或 2D 娃娃屋，加性能面板。 */
function renderWorld(dt: number): void {
  if (stage3d) {
    // 多区域合并所有区域的标记，只保留当前房间里的居民。
    const hh = household;
    const markers = (
      hh
        ? hh.zones.flatMap((zone) => residentMarkers(hh.crowds[zone.roomId].residents, actor))
        : residentMarkers(crowd ? crowd.residents : [], actor)
    )
      .filter((marker) => marker.roomId === currentRoom)
      .map((marker) => {
        const source = activeCrowd()?.residents.find((item) => item.id === marker.id);
        return source?.escorted ? null : { id: marker.id, x: marker.x, z: marker.z, state: marker.state };
      })
      .filter((marker): marker is { id: string; x: number; z: number; state: ResidentVisualState } => marker !== null);
    ensureFloorPlan();
    stage3d.setProps(
      currentProps().map((prop) => ({ ...prop, used: usedProps.has(prop.id) }))
    );
    const currentRoomState = roomOf(currentRoom);
    const trainingSmokeFloor = smokeTrainingMode ? smokeTrainingRoomSmoke(currentRoom, 0) : 0;
    const viewRoom = trainingSmokeFloor > 0
      ? {
          ...currentRoomState,
          cells: currentRoomState.cells.map((cell) => ({
            ...cell,
            smoke: Math.max(cell.smoke, trainingSmokeFloor),
          })),
        }
      : currentRoomState;
    stage3d.sync({
      room: viewRoom,
      actor,
      dt,
      moving: lastMove,
      markers,
      feetY: accessFeetY ?? stairFeetY ?? undefined,
      follow: autoFollowing,
      rooms: roomStates(),
      role: lessonRole === 'resident' ? 'resident' : 'firefighter',
      lesson: isLesson,
      searchPoints: (isLesson || isRescueLab) && currentRoom === LAB_ROOM
        ? LESSON_SEARCH_POINTS.map((point) => ({ ...point, searched: lessonSearchedPoints.has(point.id) }))
        : [],
      sceneAction: {
        spraying: sceneActionState().spraying,
        agent: sceneTool === 'hose' ? 'water' : 'dryPowder',
        target: sprayTarget,
        targetWorld: sprayTargetWorld,
        hitPulse: sprayHitPulse,
        residents: (activeCrowd()?.residents ?? []).map((resident) => ({
          id: resident.id,
          x: resident.x,
          z: resident.z,
          escorted: resident.escorted,
          carried: resident.carried,
          rescued: resident.rescued,
          dead: resident.dead,
          mood: resident.mood,
        })),
        rescueProgress: rescueProgress ? rescueProgress.elapsed / rescueProgress.duration : 0,
      },
    });
    stage3d.render();
    updateInteract();
  } else {
    const snap = snapshotScenario(def, currentRoom, actor);
    // 多区域合并所有区域的标记；单区域保持原来的唯一人群。
    const hh = household;
    const markers = hh
      ? hh.zones.flatMap((zone) => residentMarkers(hh.crowds[zone.roomId].residents, actor))
      : residentMarkers(crowd ? crowd.residents : [], actor);
    view2d!.sync(
      def.building,
      snap,
      currentRoom,
      targetRoom(),
      isRescueLab ? [] : routes[0]?.steps.map((step) => step.id) ?? [],
      markers,
      { x: actor.x, z: actor.z },
      roomLabelCache
    );
    view2d!.render();
  }

  // 音效跟随当前房间与角色状态；答题、结算与黑场期间静音。
  audio.update(
    {
      active: !ended && !quizOpen && !fadeLock,
      fire: roomFireAverage(),
      smoke: clamp01(actor.exposure.smoke),
      stance: actor.stance,
      moving: lastMove !== null,
    },
    dt
  );

  // 性能面板：只在 ?perf=1 时显示，避免影响正常 HUD。
  perfFrames += 1;
  perfElapsed += dt;
  if (perfMode && perfElapsed >= 1) {
    out.perf.hidden = false;
    out.perf.textContent = `FPS ${Math.round(perfFrames / perfElapsed)} · 模拟 ${(
      perfStepMs / perfFrames
    ).toFixed(2)} ms/帧`;
    perfFrames = 0;
    perfElapsed = 0;
    perfStepMs = 0;
  }
}

/** 节流 HUD：面板、居民、工具与一次性前兆提示。 */
function hudTick(): void {
  updateHud();
  syncResidents();
  refreshTools();

  // 三类前兆只在首次满足条件时提示，避免节流循环刷屏。
  if (actor.air <= 0 && !airWarned) {
    addLog('空呼耗尽，防护下降。', 'danger');
    airWarned = true;
  }
  if (!isRescueLab && computeBackdraftRisk(roomOf(targetRoom())) > 0.55 && !backdraftWarned) {
    addLog('门缝在吸风，可能回燃。先冷却门板。', 'danger');
    backdraftWarned = true;
  }
  if (
    !isRescueLab &&
    (director.weakFor[targetRoom()] ?? 0) >= COLLAPSE_SECONDS / 2 &&
    !collapseWarned
  ) {
    addLog('结构在响，可能坍塌。', 'danger');
    collapseWarned = true;
  }
}

document.getElementById('lesson-actions')?.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-lesson-action]');
  if (!button || button.disabled) return;
  const action = button.dataset.lessonAction;
  if (action) runLessonAction(action);
});

document.getElementById('routes')!.addEventListener('click', (event) => {
  const target = (event.target as HTMLElement).closest('button');
  if (!target) return;
  const accessId = target.dataset.accessLink;
  if (accessId) {
    const link = roomLinkById(accessId);
    if (link) beginAccessApproach(link);
    return;
  }
  const index = Number(target.dataset.route);
  if (Number.isInteger(index)) takeRoute(index);
});

out.residents.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest('button');
  if (!button || (button as HTMLButtonElement).disabled) return;
  // 先处理门口确认，再回落到牵/背。
  const confirmId = button.dataset.confirm;
  if (confirmId) {
    requestConfirm(confirmId);
    return;
  }
  const spec = button.dataset.rescue;
  if (!spec) return;
  const [id, verb] = spec.split(':');
  if (id && (verb === 'lead' || verb === 'carry')) requestLabRescue(id, verb);
});

out.tools.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest('button');
  if (!button || (button as HTMLButtonElement).disabled) return;
  const verbId = button.dataset.verb;
  if (!verbId) return;
  // 每次点击都按当前场态重算目标格，避免火势移动后仍打旧位置。
  const action = buildingToolActions(roomOf(targetRoom()), loadout).find(
    (entry) => entry.verbId === verbId
  );
  if (action) runToolAction(action);
});

document.getElementById('reset-btn')!.addEventListener('click', () => {
  if (isRescueLab) restartRescueLab();
  else window.location.reload();
});
document.getElementById('outcome-reset')!.addEventListener('click', () => window.location.reload());

const saveBtn = document.getElementById('save-btn');
saveBtn?.addEventListener('click', saveCurrent);

/** 启动时若存在可解析的存档，就放出“继续上一局”入口。 */
const continueBtn = document.getElementById('continue-btn') as HTMLButtonElement | null;
if (!isRescueLab) {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (raw) {
      deserializeSave(raw);
      if (continueBtn) continueBtn.hidden = false;
    }
  } catch {
    // 存档损坏或不可读：保持隐藏，不影响新开一局。
  }
}

continueBtn?.addEventListener('click', () => {
  if (isRescueLab) return;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(SAVE_KEY);
  } catch {
    raw = null;
  }
  if (!raw) {
    addLog('没有可恢复的存档。', 'danger');
    continueBtn.hidden = true;
    return;
  }
  try {
    restoreFromSave(deserializeSave(raw));
  } catch {
    addLog('存档已损坏，无法恢复。', 'danger');
    continueBtn.hidden = true;
  }
});

if (!isLesson && !isRescueLab) {
  addLog(`到场：入口。目标 ${targetRoom()}，楼梯、消防梯、破拆三条路线。`);
  for (const line of BRIEFING) addLog(`【${line.speaker}】${line.text}`);
}
if (mission) addLog(`【任务】${mission.label}：${mission.brief}`, 'info');
if (audience === 'professional' && !isLesson) addLog('前后测使用专业版题库。', 'info');
renderZones();
recalcRoutes();
syncResidents();
refreshTools();
setupLessonChrome();
updateHud();
// 实验与渲染方式无关：统一按 202 门的走廊侧真实锚点出生。
if (isRescueLab) {
  const plan = buildFloorPlan(def.building, roomFloor(currentRoom));
  const room = plan?.byId[currentRoom] ?? null;
  const labDoor = lab202Link();
  const anchor = labDoor ? accessAnchor(def.building, labDoor, LAB_CORRIDOR) : null;
  if (anchor && room) {
    const local = toLocal(room, anchor.approach);
    actor.x = local.x;
    actor.z = local.z;
  } else if (labDoor && room) {
    const ports = doorPort(def.building, labDoor);
    const port = ports && (labDoor.a === LAB_CORRIDOR ? ports.a : ports.b);
    if (port) {
      const local = entryPoint(room, port, 0.95);
      actor.x = local.x;
      actor.z = local.z;
    }
  }
  actor.stance = 'upright';
  actor.masked = true;
  actor.air = 1;
  paintStance();
  ensureLabDoorCheckpoint();
}
// 旧模式开局落在第一个门洞内侧，避免从入口另一侧横穿整间房。
if (stage3d) {
  const plan = buildFloorPlan(def.building, roomFloor(currentRoom));
  const room = plan?.byId[currentRoom] ?? null;
  const first = routes[0]?.steps[0] ?? null;
  const port = room && first ? room.ports.find((item) => item.linkId === first.id) ?? null : null;
  if (smokeTrainingMode) {
    actor.x = -1.8;
    actor.z = 1.4;
    actor.stance = 'upright';
    const stairDoor = def.building.links.find((link) =>
      link.kind === 'door' &&
      ((link.a === 'corridor-F1' && link.b === 'stair-F1') ||
       (link.b === 'corridor-F1' && link.a === 'stair-F1'))
    );
    if (stairDoor) {
      openedLinks.add(stairDoor.id);
      const ports = doorPort(def.building, stairDoor);
      const port = ports && room
        ? (stairDoor.a === currentRoom ? ports.a : ports.b)
        : null;
      if (port) openDoor(port);
    }
  } else if (room && port) {
    const local = entryPoint(room, port, 1.3);
    actor.x = local.x;
    actor.z = local.z;
  }
  stairFeetY = currentRoom.startsWith('stair') ? stairEntryFeetY(roomFloor(currentRoom)) : null;
  floorPlan = plan;
  floorKey = `floor:${roomFloor(currentRoom)}`;
  stage3d.setFloor(plan, roomStates());
  stage3d.setRoom(currentRoom);
  stage3d.setDoors([...openedLinks]);
  faceNextExit();
}
loop = startBuildingFrame({ update: updateWorld, render: renderWorld, hud: hudTick });
if (isRescueLab) {
  playIntro();
  const introTitle = document.querySelector('#cinema-intro b');
  const introSub = document.querySelector('#cinema-intro span');
  if (introTitle) introTitle.textContent = '202 救援实验';
  if (introSub) introSub.textContent = '开门 → 搜索或直接救援 → 带到 202 门口交接';
  addLog('202 救援实验：先看门温，门板烫手时按 2 换水枪冷却；开门后搜索或直接救援，带到 202 门口交接。门边按 Q 可关门控烟。', 'info');
  updateHud();
} else if (isLesson) {
  // 教学关不做课前测，直接进入身份简报。
  playIntro();
  if (smokeTrainingMode) {
    addLog('专项训练：先观察烟量，再按 C 低姿通过走廊和楼梯间，到达一层入口。', 'info');
    updateSmokeTrainingHud(true);
  } else if (lessonRole === 'resident') {
    addLog('你是 201 住户：先报警，再根据楼梯口烟量决定撤离或待援。', 'info');
  } else {
    addLog('你是首批搜救消防员：先报告，再处置 202 热门，完成搜索与交接。', 'info');
  }
  updateHud();
  showLessonBriefing();
} else {
  startPreQuiz();
}

/** 开局只交代身份、风险和第一步，不堆旧任务简报。 */
function showLessonBriefing(): void {
  if (!lessonRole) return;
  const resident = lessonRole === 'resident';
  if (smokeTrainingMode) {
    const introTitle = document.querySelector('#cinema-intro b');
    const introSub = document.querySelector('#cinema-intro span');
    if (introTitle) introTitle.textContent = '课程实训 · 浓烟判断与低姿撤离';
    if (introSub) introSub.textContent = '观察烟量 → 压低身体 → 沿楼梯撤到一层';
    return;
  }
  const introTitle = document.querySelector('#cinema-intro b');
  const introSub = document.querySelector('#cinema-intro span');
  if (introTitle) introTitle.textContent = resident ? '居民线 · 201 被困' : '消防线 · 202 搜救';
  if (introSub) {
    introSub.textContent = resident
      ? '你没有空呼：先报警，再决定低姿撤离或关门待援'
      : '报告 → 控门 → 搜索 → 交接 → 返程';
  }
  const intro = document.getElementById('cinema-intro');
  if (!intro) return;
  intro.classList.add('show');
  window.setTimeout(() => intro.classList.remove('show'), 2400);
}
