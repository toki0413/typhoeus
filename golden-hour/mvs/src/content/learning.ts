/**
 * 应急科普学习矩阵与前后测题库：纯数据，不碰 DOM、模拟与随机。
 * 大众版先覆盖 8 个知识点；前测与后测共用同一套 5 道题，便于计算学习增益。
 * 依据来自公开消防科普共识；不写标准编号，具体口径以当地消防部门培训为准。
 */

export type LearningAudience = 'public' | 'professional';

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
}

/** 统一免责声明：所有前后测与学习矩阵底部都要展示。 */
export const DISCLAIMER = '模拟教学，不替代专业培训/认证。';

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
  },
];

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

/** 前测与后测共用的 5 道题；每题带一个典型误区选项。 */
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

/** 按 id 取知识点；未知 id 返回 undefined，便于测试与复盘映射。 */
export function learningTopicById(id: string): LearningTopic | undefined {
  return LEARNING_MATRIX.find((topic) => topic.id === id);
}
