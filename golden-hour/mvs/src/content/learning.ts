/**
 * 应急科普学习矩阵与前后测题库：纯数据，不碰 DOM、模拟与随机。
 * 大众版覆盖 8 个知识点，专业版补充 6 个训练要点；前后测共用各自 5 道题。
 * 依据来自公开消防科普共识；不写标准编号，具体口径以当地消防部门培训为准。
 */

export type LearningAudience = 'public' | 'professional';

export type ReviewStatus = 'pending' | 'reviewed';

/** 内容审校标记：没有真实专家复核前一律保持 pending。 */
export interface ContentReview {
  status: ReviewStatus;
  reviewer?: string;
  updatedAt?: string;
  note: string;
}

export interface LearningTopic {
  id: string;
  audience: LearningAudience;
  /** 知识点标题 */
  title: string;
  /** 学习目标：希望学习者能做什么 */
  goal: string;
  /** 典型误区 */
  misconception: string;
  /** 正确做法 */
  correct: string;
  /** 现实后果：做错会发生什么 */
  reality: string;
  /** 依据说明，避免伪造标准编号 */
  sourceNote: string;
  /** 审校状态；未复核时明确标注 */
  review: ContentReview;
}

/** 统一免责声明：所有前后测与学习矩阵底部都要展示。 */
export const DISCLAIMER = '模拟教学，不替代专业培训/认证。';

/** 审校提示：和免责声明一起展示，避免把待审内容当成正式教材。 */
export const REVIEW_NOTICE = '内容待消防专家复核，当前仅作模拟教学使用。';

function pendingReview(note = '待消防专家复核；当前为公开科普口径整理。'): ContentReview {
  return { status: 'pending', note };
}

/** 大众版学习矩阵：受众 × 目标 × 误区 × 正确做法 × 现实后果。 */
export const LEARNING_MATRIX: LearningTopic[] = [
  {
    id: 'smoke-deadlier',
    audience: 'public',
    title: '烟比火更致命',
    goal: '把避烟放在逃生判断的第一位。',
    misconception: '火灾里最危险的是火焰，先想办法灭火或冲过火点。',
    correct: '先判断烟气方向，避开浓烟，尽快进入安全区域或房间关门待援。',
    reality: '烟气上升快并含一氧化碳等有毒气体，人往往先因缺氧和中毒失去行动能力。',
    sourceNote: '公开消防科普共识：住宅火灾死亡多与烟气窒息、中毒有关。',
    review: pendingReview(),
  },
  {
    id: 'low-stance',
    audience: 'public',
    title: '低姿逃生',
    goal: '在必须穿过烟层时贴着地面移动。',
    misconception: '屏住呼吸直立快跑，穿过烟层就没事。',
    correct: '弯腰或匍匐，用湿毛巾捂住口鼻，沿墙边低姿快速通过。',
    reality: '热烟聚在上层，直立时头部正好处在高温浓烟中，几口烟就可能让人失去方向。',
    sourceNote: '公开消防科普共识：烟气分层，贴近地面空气相对清洁。',
    review: pendingReview(),
  },
  {
    id: 'close-door',
    audience: 'public',
    title: '关门隔烟',
    goal: '无法立即撤离时，用关门为自己争取时间。',
    misconception: '把房门打开查看火势，或者打开所有门窗散烟。',
    correct: '关紧房门，用湿布、衣物堵住门缝，到窗口发出求救信号。',
    reality: '一扇关紧的门能短时挡住烟热；开门会让新鲜空气涌入，可能加速轰燃或回燃。',
    sourceNote: '公开消防科普共识：关门是延缓烟火蔓延的有效措施。',
    review: pendingReview(),
  },
  {
    id: 'no-elevator',
    audience: 'public',
    title: '不乘电梯',
    goal: '火灾时优先走安全楼梯，不把命运交给电梯。',
    misconception: '电梯又快又省力，着火时坐电梯下楼最快。',
    correct: '选择安全楼梯向下撤离；楼梯被烟封堵时退回房间关门待援。',
    reality: '火灾常伴随断电，电梯可能停在楼层之间；电梯井还会形成烟囱效应，把烟热抽上来。',
    sourceNote: '公开消防科普共识：火灾时电梯不可靠，且可能成为烟气通道。',
    review: pendingReview(),
  },
  {
    id: 'address',
    audience: 'public',
    title: '报警说清地址',
    goal: '用最短时间让接警员锁定位置和风险。',
    misconception: '先拍视频发群，或者只说小区名等对方自己找。',
    correct: '说清详细地址、楼层、着火物和是否有人被困，保持电话畅通。',
    reality: '地址不清会耽误最近的消防力量到场；被困信息决定到场后的搜救优先级。',
    sourceNote: '公开消防科普共识：报警信息越具体，调度与到场展开越快。',
    review: pendingReview(),
  },
  {
    id: 'extinguisher',
    audience: 'public',
    title: '灭火器四步',
    goal: '在火势初起、退路安全时正确使用灭火器。',
    misconception: '拿起灭火器对着火焰上方猛喷，或者火大了仍独自硬扛。',
    correct: '提、拔、握、压：站在上风方向，对准火焰根部左右扫射，先确认退路。',
    reality: '只喷火焰上方没有切断燃烧，火会迅速复燃；火势超过初起阶段应立即撤离报警。',
    sourceNote: '公开消防科普共识：灭火器只适用于初起火灾，且要先保证退路。',
    review: pendingReview(),
  },
  {
    id: 'kitchen-oil',
    audience: 'public',
    title: '油锅火先盖盖',
    goal: '油锅起火时用窒息法处理，绝不泼水。',
    misconception: '端起水盆往油锅里泼水，或者端着着火的锅往外跑。',
    correct: '关火，用锅盖或灭火毯从侧面盖住油锅，隔绝空气并等待降温。',
    reality: '水遇到高温热油会瞬间汽化，把燃烧的油溅开，火势会猛地扩大。',
    sourceNote: '公开消防科普共识：油锅火优先盖盖或灭火毯，禁止泼水。',
    review: pendingReview(),
  },
  {
    id: 'electrical',
    audience: 'public',
    title: '电器火先断电',
    goal: '处理电器火灾前先切断电源，避免触电与复燃。',
    misconception: '电器还在冒火时直接用水或泡沫灭火器扑救。',
    correct: '在安全前提下先断电；无法断电时保持距离、撤离并报警，等专业人员处理。',
    reality: '带电扑救可能触电；水还会让电器短路复燃，扩大损失。',
    sourceNote: '公开消防科普共识：电器火灾应先断电，再选择合适灭火方式。',
    review: pendingReview(),
  },
];

/** 专业版学习矩阵：面向消防/安全背景人员的训练要点。 */
export const PRO_LEARNING_MATRIX: LearningTopic[] = [
  {
    id: 'scba-budget',
    audience: 'professional',
    title: '空呼余量管理',
    goal: '按最远距离预留返程气量，不让救援者变成待救者。',
    misconception: '看到居民就继续深入，等空呼报警再考虑撤离。',
    correct: '入场前估算往返时间，至少留出三分之一余量；报警即撤，换组再进。',
    reality: '空呼耗尽后烟热暴露骤增，内攻人员会在几分钟内失去行动能力。',
    sourceNote: '公开消防训练共识：空呼管理以返程余量为底线。',
    review: pendingReview('待消防专家复核；空呼阈值需按当地训练规程校准。'),
  },
  {
    id: 'door-control',
    audience: 'professional',
    title: '门控与开门判断',
    goal: '开门前用手背测温、看烟压与门缝气流，控制开门角度。',
    misconception: '直接推门进入，靠感觉判断门后火势。',
    correct: '先测温、观察烟色与烟压，必要时冷却门板；站在门侧缓慢开启并控制通风。',
    reality: '富燃料环境突然开门会引入氧气，可能触发回燃或加速火势。',
    sourceNote: '公开消防训练共识：门控是内攻安全与通风管理的一部分。',
    review: pendingReview('待消防专家复核；门控流程需结合当地内攻规程。'),
  },
  {
    id: 'backdraft-signs',
    audience: 'professional',
    title: '回燃征兆与冷却',
    goal: '识别门缝吸风、烟色转黄、门板发烫等回燃征兆。',
    misconception: '看到烟变小就以为火灭了，立即开门进入。',
    correct: '先冷却门板与上部烟层，站在门侧、保持退路，再缓慢控制开门。',
    reality: '回燃会在开门瞬间形成火球，正面人员几乎没有躲避时间。',
    sourceNote: '公开消防训练共识：回燃征兆出现时先冷却、后开门。',
    review: pendingReview('待消防专家复核；回燃处置需按实战规程演练。'),
  },
  {
    id: 'search-priority',
    audience: 'professional',
    title: '搜救优先级与标记',
    goal: '先搜可到达、存活概率高的区域，并做标记避免重复。',
    misconception: '只追声音最大的位置，忽略已搜区域标记。',
    correct: '按区域推进，门口做标记，优先卧室与封闭房间，边搜边报进度。',
    reality: '重复搜索会浪费空呼与时间，真正被困者可能错过窗口期。',
    sourceNote: '公开消防训练共识：区域标记与搜索顺序影响搜救效率。',
    review: pendingReview('待消防专家复核；搜索顺序需结合建筑类型。'),
  },
  {
    id: 'ventilation-coupling',
    audience: 'professional',
    title: '通风与火势耦合',
    goal: '理解破拆通风会引入氧气并改变火势，必须与内攻协同。',
    misconception: '一进场就破窗排烟，认为通风总是有利。',
    correct: '先控制火源与内攻路线，再选择开口位置；避免在下风方向形成进风口。',
    reality: '不当通风会把火引向未燃区域，甚至改变烟气流向困住内攻人员。',
    sourceNote: '公开消防训练共识：通风与内攻需要协同，开口位置会改变火势。',
    review: pendingReview('待消防专家复核；通风策略需按建筑与风向评估。'),
  },
  {
    id: 'radio-report',
    audience: 'professional',
    title: '火场无线电报告',
    goal: '用结构化信息报告位置、火情、人员与需求。',
    misconception: '只喊“火很大，快来”，信息不足。',
    correct: '按位置、火情、人员、需求、预计时间的顺序报告，保持简短与复诵。',
    reality: '信息不清会拖慢调度与内攻协同，现场指挥无法判断资源缺口。',
    sourceNote: '公开消防训练共识：结构化报告能减少火场沟通误差。',
    review: pendingReview('待消防专家复核；通信口径需按当地规程统一。'),
  },
];

export const MATRICES: Record<LearningAudience, LearningTopic[]> = {
  public: LEARNING_MATRIX,
  professional: PRO_LEARNING_MATRIX,
};

export function matrixForAudience(audience: LearningAudience): LearningTopic[] {
  return MATRICES[audience] ?? LEARNING_MATRIX;
}

export interface QuizQuestion {
  id: string;
  /** 对应学习矩阵中的知识点 id */
  topicId: string;
  prompt: string;
  /** 固定四个选项，前端按顺序渲染 */
  options: [string, string, string, string];
  answerIndex: number;
  /** 典型误区选项下标；必须不同于正确答案 */
  misconceptionIndex: number;
  explanation: string;
}

/** 大众版前测与后测共用的 5 道题；每题带一个典型误区选项。 */
export const QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: 'q-smoke',
    topicId: 'smoke-deadlier',
    prompt: '住宅火灾中，最常导致人员死亡的因素是什么？',
    options: ['火焰直接烧伤', '烟气窒息与中毒', '建筑整体倒塌', '电器爆炸冲击'],
    answerIndex: 1,
    misconceptionIndex: 0,
    explanation:
      '火场烟气上升快，含一氧化碳等有毒气体，多数遇难者先因烟气失去行动能力。逃生时要把避烟放在第一位。',
  },
  {
    id: 'q-low-stance',
    topicId: 'low-stance',
    prompt: '楼道已被浓烟充满时，较安全的通过方式是哪一种？',
    options: [
      '直立快速冲过烟层',
      '弯腰低姿，用湿毛巾捂住口鼻，沿墙撤离',
      '打开沿途所有门窗通风',
      '退回房间乘坐电梯下楼',
    ],
    answerIndex: 1,
    misconceptionIndex: 0,
    explanation:
      '热烟聚在上层，贴近地面空气相对清洁。湿毛巾只能短时减少刺激，不能替代低姿和尽快离开。',
  },
  {
    id: 'q-close-door',
    topicId: 'close-door',
    prompt: '火势封住门口、暂时无法撤离时，应该优先怎么做？',
    options: [
      '打开房门观察火势',
      '关紧房门，用湿布堵住门缝，到窗口呼救',
      '躲进衣柜等待救援',
      '把房间里的可燃物堆到门口',
    ],
    answerIndex: 1,
    misconceptionIndex: 0,
    explanation:
      '关紧的门能短时阻挡烟热，堵门缝减少漏烟；到窗口便于被消防员发现。开门查看会让新鲜空气涌入，可能加速轰燃或回燃。',
  },
  {
    id: 'q-elevator',
    topicId: 'no-elevator',
    prompt: '火灾发生时，为什么不能乘坐电梯逃生？',
    options: [
      '电梯速度太快容易晕厥',
      '断电或烟热进入电梯井会把人困住',
      '电梯只能向上运行',
      '电梯门无法在火灾时关闭',
    ],
    answerIndex: 1,
    misconceptionIndex: 0,
    explanation:
      '火灾常伴随断电，电梯可能停在楼层之间；电梯井还会形成烟囱效应，把烟热抽上来。应走安全楼梯。',
  },
  {
    id: 'q-address',
    topicId: 'address',
    prompt: '拨打 119 报警时，最需要先讲清楚的是什么？',
    options: [
      '着火的大致范围和燃烧物',
      '详细地址、楼层与是否有人被困',
      '自己的姓名和身份证号',
      '先拍视频再报警',
    ],
    answerIndex: 1,
    misconceptionIndex: 3,
    explanation:
      '接警员需要按详细地址派出最近的消防力量；楼层、着火物和被困信息能帮助到场后快速展开。先拍视频会耽误报警。',
  },
];

/** 专业版前测与后测共用的 5 道题。 */
export const PRO_QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: 'pq-scba',
    topicId: 'scba-budget',
    prompt: '内攻时空呼管理的底线是什么？',
    options: [
      '看到居民就继续深入，空呼报警再撤',
      '入场前估算往返时间，至少留出三分之一余量',
      '空呼越大越好，不需要估算距离',
      '只盯压力表，不看返程时间',
    ],
    answerIndex: 1,
    misconceptionIndex: 0,
    explanation:
      '空呼是内攻人员的生命线。应按最远距离预留返程气量，报警即撤，换组再进，避免救援者变成待救者。',
  },
  {
    id: 'pq-backdraft',
    topicId: 'backdraft-signs',
    prompt: '门缝向内吸风、烟色转黄、门板发烫，最可能是什么？',
    options: [
      '火快熄灭了，可以立即开门',
      '可能发生回燃，先冷却门板再控制开门',
      '只是烟太大，开窗就能解决',
      '必须马上破门进入',
    ],
    answerIndex: 1,
    misconceptionIndex: 0,
    explanation:
      '这些是回燃的典型征兆。应先冷却门板与上部烟层，站在门侧并保持退路，再缓慢控制开门。',
  },
  {
    id: 'pq-vent',
    topicId: 'ventilation-coupling',
    prompt: '内攻时破窗排烟，最需要避免什么？',
    options: [
      '在任意位置破窗，越快越好',
      '在下风方向形成进风口，把火引向未燃区域',
      '与内攻协同后再通风',
      '先确认窗户材质',
    ],
    answerIndex: 1,
    misconceptionIndex: 0,
    explanation:
      '通风会引入氧气并改变火势。开口位置必须与内攻协同，避免在下风方向形成进风口，把火推向未燃区域或内攻人员。',
  },
  {
    id: 'pq-search',
    topicId: 'search-priority',
    prompt: '进入一层多个房间时，怎样避免重复搜救？',
    options: [
      '凭记忆，感觉搜过就跳过',
      '门口做标记，按区域推进并记录',
      '只搜有声音的房间',
      '一次冲完整层再回头',
    ],
    answerIndex: 1,
    misconceptionIndex: 0,
    explanation:
      '区域标记与固定推进顺序能减少重复搜索，节省空呼与时间。只追声音会漏掉封闭房间里的被困者。',
  },
  {
    id: 'pq-radio',
    topicId: 'radio-report',
    prompt: '无线电报告火场情况，最有效的说法是？',
    options: [
      '火很大，快来',
      '位置、火情、人员、需求，按顺序报告',
      '先描述自己的紧张程度',
      '等任务结束再统一汇报',
    ],
    answerIndex: 1,
    misconceptionIndex: 0,
    explanation:
      '结构化报告能减少沟通误差：先报位置，再报火情与人员，最后说清需要什么支援和预计时间。',
  },
];

export const QUIZ_BANKS: Record<LearningAudience, QuizQuestion[]> = {
  public: QUIZ_QUESTIONS,
  professional: PRO_QUIZ_QUESTIONS,
};

export function quizQuestionsForAudience(audience: LearningAudience): QuizQuestion[] {
  return QUIZ_BANKS[audience] ?? QUIZ_QUESTIONS;
}

/** 按 id 取知识点；大众版与专业版都查。 */
export function learningTopicById(id: string): LearningTopic | undefined {
  return (
    LEARNING_MATRIX.find((topic) => topic.id === id) ??
    PRO_LEARNING_MATRIX.find((topic) => topic.id === id)
  );
}

/** 错题复盘联动：知识点 → 任务目标 id 与一句行动建议。 */
export interface TopicLessonLink {
  objectiveIds: string[];
  debrief: string;
}

export const TOPIC_LESSON_LINKS: Record<string, TopicLessonLink> = {
  'smoke-deadlier': {
    objectiveIds: ['reach', 'evacuate'],
    debrief: '进入前先判断烟层，撤离时贴地避烟。',
  },
  'low-stance': {
    objectiveIds: ['reach'],
    debrief: '走低姿路线进入目标房间，别直立穿烟。',
  },
  'close-door': {
    objectiveIds: ['reach', 'rescue'],
    debrief: '控制开门与关门，别让烟热追着居民走。',
  },
  'no-elevator': {
    objectiveIds: ['evacuate'],
    debrief: '撤离走安全楼梯，不乘电梯。',
  },
  address: {
    objectiveIds: ['evacuate'],
    debrief: '撤离时把位置、楼层和被困人数报清楚。',
  },
  extinguisher: {
    objectiveIds: ['suppress'],
    debrief: '先确认退路，再对准火焰根部使用灭火器。',
  },
  'kitchen-oil': {
    objectiveIds: ['suppress'],
    debrief: '油锅火用干粉或盖盖，禁止泼水。',
  },
  electrical: {
    objectiveIds: ['suppress'],
    debrief: '电器火先断电，再用干粉压制。',
  },
  'scba-budget': {
    objectiveIds: ['reach', 'evacuate'],
    debrief: '按返程余量安排深入距离，报警即撤。',
  },
  'door-control': {
    objectiveIds: ['reach'],
    debrief: '先测温看烟压，再控制开门角度。',
  },
  'backdraft-signs': {
    objectiveIds: ['suppress', 'rescue'],
    debrief: '识别回燃征兆，先冷却门板再开门。',
  },
  'search-priority': {
    objectiveIds: ['rescue'],
    debrief: '按区域推进并做标记，避免重复搜索。',
  },
  'ventilation-coupling': {
    objectiveIds: ['suppress'],
    debrief: '通风与内攻协同，别在下风方向开口。',
  },
  'radio-report': {
    objectiveIds: ['reach', 'evacuate'],
    debrief: '用位置、火情、人员、需求做结构化报告。',
  },
};

export function topicLessonLink(topicId: string): TopicLessonLink | undefined {
  return TOPIC_LESSON_LINKS[topicId];
}
