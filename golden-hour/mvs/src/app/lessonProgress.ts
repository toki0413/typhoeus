/**
 * 双身份教学关的能力记录与结算。
 * 只记录教学动作，不参与旧任务评分；错误不会被后续正确动作抹掉。
 */

export type LessonRole = 'resident' | 'firefighter';

export type CompetencyId =
  | 'alarm'
  | 'smoke-route'
  | 'shelter'
  | 'radio-report'
  | 'door-control'
  | 'search-mark'
  | 'air-return';

export type CompetencyStatus = 'mastered' | 'risky' | 'pending' | 'not-applicable';

export interface LessonActionRecord {
  id: string;
  at: number;
  hazard?: boolean;
}

export interface LessonProgress {
  role: LessonRole;
  actions: Record<string, LessonActionRecord>;
}

export interface CompetencyDefinition {
  id: CompetencyId;
  title: string;
  description: string;
  knowledge: string;
}

export interface CompetencyResult extends CompetencyDefinition {
  status: CompetencyStatus;
  detail: string;
}

export interface LessonEvaluation {
  role: LessonRole;
  taskCompleted: boolean;
  items: CompetencyResult[];
  total: number;
  mastered: number;
  risky: number;
  hazards: LessonActionRecord[];
}

export const LESSON_COMPETENCIES: Record<LessonRole, CompetencyDefinition[]> = {
  resident: [
    {
      id: 'alarm',
      title: '清晰报警',
      description: '说清地址、楼层火情和是否有人被困。',
      knowledge: '报警三要素：详细地址、起火楼层与现场情况、被困人员位置。保持电话畅通，按接警员提示行动。',
    },
    {
      id: 'smoke-route',
      title: '浓烟路线判断',
      description: '楼梯口有烟时低姿快速通过，不直立穿烟。',
      knowledge: '烟气会向上聚集。必须通过有烟区域时，尽量低姿、缩短停留；先判断烟量与出口，不盲目冲入浓烟。',
    },
    {
      id: 'shelter',
      title: '关门待援',
      description: '无法安全撤离时退回房间、关门隔烟、封堵门缝并到窗口求救。',
      knowledge: '退路被浓烟切断时，进入相对安全的房间关门隔烟，用湿毛巾、衣物等封堵门缝，到窗口发出明确求救信号。',
    },
  ],
  firefighter: [
    {
      id: 'radio-report',
      title: '到场无线电报告',
      description: '报告位置、火情、被困情况与所需支援。',
      knowledge: '到场报告四项：我在哪里、看到什么火与烟、已知或疑似被困位置、需要什么支援。信息不全时明确说“待侦察”。',
    },
    {
      id: 'door-control',
      title: '测温、冷却与控制开门',
      description: '进入起火房间前先测门温、冷却门板，再控制开门。',
      knowledge: '热门可能提示回燃风险。先测温并冷却，侧身、小幅度控制开门，避免一次性放入大量空气。',
    },
    {
      id: 'search-mark',
      title: '排查、发现与标记',
      description: '检查角落，发现躲藏者，并完成房间搜索标记。',
      knowledge: '搜索不能只看门口和床边。检查床下、柜侧、窗帘后与卫生间；确认后在门口做搜索标记，避免重复进入或遗漏。',
    },
    {
      id: 'air-return',
      title: '空呼管理与返程',
      description: '救援交接后报告返程，保留余量撤出建筑。',
      knowledge: '空呼余量必须覆盖返程。完成救援或达到警戒压力后立即报告并撤离，不在烟热环境中耗尽最后一点空气。',
    },
  ],
};

const ALARM_ACTIONS = ['alarm:address', 'alarm:floor-fire', 'alarm:trapped'] as const;
const RADIO_ACTIONS = ['radio:location', 'radio:fire', 'radio:trapped', 'radio:need'] as const;
const DOOR_ACTIONS = ['door:measure', 'door:cool', 'door:control'] as const;
const SHELTER_ACTIONS = ['shelter:close-door', 'shelter:seal-gap', 'shelter:window-signal'] as const;
const SEARCH_ACTIONS = ['search:202-complete', 'search:mark'] as const;

const ACTION_LABELS: Record<string, string> = {
  'alarm:address': '报告详细地址',
  'alarm:floor-fire': '说明楼层与火情',
  'alarm:trapped': '说明有人被困',
  'route:low-stance': '低姿通过浓烟',
  'route:run-smoke': '直立冲入浓烟',
  'shelter:close-door': '退回房间并关门',
  'shelter:seal-gap': '封堵门缝',
  'shelter:window-signal': '到窗口求救',
  'radio:location': '报告到场位置',
  'radio:fire': '报告火情',
  'radio:trapped': '报告被困情况',
  'radio:need': '报告所需支援',
  'door:measure': '测量门温',
  'door:cool': '冷却门板',
  'door:control': '控制开门',
  'door:unmeasured-open': '未测温直接打开热门',
  'search:202-complete': '排查 202 角落',
  'search:mark': '完成搜索标记',
  'air:return': '报告并执行返程',
  'air:ignore-warning': '无视空呼低量警告继续深入',
};

export function createLessonProgress(role: LessonRole): LessonProgress {
  return { role, actions: {} };
}

/** 新增或更新一个动作；同一动作重复记录不会覆盖首次风险留痕。 */
export function recordLessonAction(
  progress: LessonProgress,
  actionId: string,
  at: number,
  options: { hazard?: boolean } = {}
): LessonProgress {
  const previous = progress.actions[actionId];
  return {
    ...progress,
    actions: {
      ...progress.actions,
      [actionId]: {
        id: actionId,
        at: Number.isFinite(at) ? at : 0,
        ...(previous?.hazard || options.hazard ? { hazard: true } : {}),
      },
    },
  };
}

export function hasLessonAction(progress: LessonProgress, actionId: string): boolean {
  return Boolean(progress.actions[actionId]);
}

function completedCount(progress: LessonProgress, ids: readonly string[]): number {
  return ids.filter((id) => progress.actions[id]).length;
}

function statusFor(
  progress: LessonProgress,
  required: readonly string[],
  hazards: readonly string[] = []
): { status: CompetencyStatus; detail: string } {
  const done = completedCount(progress, required);
  const hazard = hazards.some((id) => progress.actions[id]?.hazard);
  if (hazard) return { status: 'risky', detail: '已尝试，但过程中出现了危险操作；复盘已保留。' };
  if (done === required.length) return { status: 'mastered', detail: '关键步骤完整，操作顺序正确。' };
  if (done > 0) return { status: 'pending', detail: `已完成 ${done}/${required.length} 个关键步骤，还可补做。` };
  return { status: 'pending', detail: '尚未完成这项训练的关键动作。' };
}

export function lessonActionLabel(actionId: string): string {
  return ACTION_LABELS[actionId] ?? actionId;
}

/** 结算只统计本局实际选择的居民路线；另一条路线标为“本局不适用”。 */
export function evaluateLesson(
  progress: LessonProgress,
  taskCompleted: boolean
): LessonEvaluation {
  const definitions = LESSON_COMPETENCIES[progress.role];
  const items: CompetencyResult[] = definitions.map((definition) => {
    if (progress.role === 'resident') {
      if (definition.id === 'alarm') {
        return { ...definition, ...statusFor(progress, ALARM_ACTIONS) };
      }
      const shelterPath = Boolean(progress.actions['shelter:close-door']);
      if (definition.id === 'smoke-route') {
        if (shelterPath) {
          return { ...definition, status: 'not-applicable', detail: '本局选择关门待援，未执行穿烟撤离。' };
        }
        const attempted = ['route:low-stance', 'route:run-smoke'].some((id) => progress.actions[id]);
        const result = statusFor(progress, ['route:low-stance'], ['route:run-smoke']);
        return {
          ...definition,
          ...(attempted
            ? result
            : { status: 'pending' as const, detail: '尚未通过楼梯口浓烟区域。' }),
        };
      }
      if (shelterPath) {
        return { ...definition, ...statusFor(progress, SHELTER_ACTIONS) };
      }
      return { ...definition, status: 'not-applicable', detail: '本局选择低姿撤离，未进入关门待援流程。' };
    }

    switch (definition.id) {
      case 'radio-report':
        return { ...definition, ...statusFor(progress, RADIO_ACTIONS) };
      case 'door-control':
        return {
          ...definition,
          ...statusFor(progress, DOOR_ACTIONS, ['door:unmeasured-open']),
        };
      case 'search-mark':
        return { ...definition, ...statusFor(progress, SEARCH_ACTIONS) };
      case 'air-return':
        return {
          ...definition,
          ...statusFor(progress, ['air:return'], ['air:ignore-warning']),
        };
      default:
        return { ...definition, status: 'pending', detail: '尚未完成这项训练的关键动作。' };
    }
  });

  const applicable = items.filter((item) => item.status !== 'not-applicable');
  const hazards = Object.values(progress.actions)
    .filter((action) => action.hazard)
    .sort((a, b) => a.at - b.at);

  return {
    role: progress.role,
    taskCompleted,
    items,
    total: applicable.length,
    mastered: applicable.filter((item) => item.status === 'mastered').length,
    risky: applicable.filter((item) => item.status === 'risky').length,
    hazards,
  };
}
