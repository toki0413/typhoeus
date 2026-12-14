export type CourseTrack = 'resident' | 'firefighter';

export interface CourseChoice {
  id: string;
  label: string;
  hint: string;
  correct: boolean;
  feedback: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: [string, string, string, string];
  answerIndex: number;
  explanation: string;
}

export type CourseStep =
  | {
      kind: 'brief';
      title: string;
      body: string;
      keyPoints: string[];
    }
  | {
      kind: 'scenario';
      title: string;
      prompt: string;
      choices: CourseChoice[];
    }
  | {
      kind: 'checklist';
      title: string;
      prompt: string;
      options: Array<{ id: string; label: string }>;
      requiredIds: string[];
      explanation: string;
    }
  | {
      kind: 'quiz';
      title: string;
      questions: QuizQuestion[];
    };

export interface CourseUnit {
  id: string;
  track: CourseTrack;
  order: number;
  title: string;
  subtitle: string;
  durationMinutes: number;
  summary: string;
  outcomes: string[];
  available: boolean;
  simulationHref?: string;
  simulationLabel?: string;
  steps: CourseStep[];
}

const RESIDENT_ALARM: CourseUnit = {
  id: 'resident-alarm',
  track: 'resident',
  order: 1,
  title: '正确报警：把救援信息说清楚',
  subtitle: '居民线 · 第 1 单元',
  durationMinutes: 6,
  summary: '从慌乱求助转为结构化报警，让接警员快速锁定地址、风险和被困位置。',
  outcomes: ['说清详细地址', '说明火情与被困情况', '保持电话畅通并按提示行动'],
  available: true,
  simulationHref: './building.html?lesson=resident',
  simulationLabel: '进入 3D 报警与撤离演练',
  steps: [
    {
      kind: 'brief',
      title: '报警不是只说“着火了”',
      body: '接警员需要先确定位置，再判断派遣力量和救援优先级。信息不完整时，救援人员可能要在现场反复核实。',
      keyPoints: [
        '详细地址：小区、楼栋、单元、楼层和房号；周边明显地标可帮助定位。',
        '现场情况：起火楼层、烟雾或火焰、是否有人被困以及大致位置。',
        '留下联系方式：保持电话畅通，按接警员提示行动，不擅自返回火场取物。',
      ],
    },
    {
      kind: 'scenario',
      title: '情景：电话刚接通',
      prompt: '你在 5 楼家中闻到烟味，门外走廊有烟。电话接通后，第一句话最合适的是什么？',
      choices: [
        {
          id: 'address-first',
          label: '“这里是安平里 8 号楼 2 单元 502，5 楼有烟。”',
          hint: '先给可定位的信息，再补充现场情况。',
          correct: true,
          feedback: '正确。先锁定具体位置，再接续说明火情和被困情况，能减少接警员追问。',
        },
        {
          id: 'only-fire',
          label: '“快来！着火了！很大！”',
          hint: '情绪可以理解，但缺少最关键的位置。',
          correct: false,
          feedback: '只说“着火了”无法确定派遣地点。请先稳定语气，说出完整地址和楼层。',
        },
        {
          id: 'video-first',
          label: '先拍视频发给家人，再打电话',
          hint: '拍摄会占用撤离和报警时间。',
          correct: false,
          feedback: '不要先拍摄或发群。先报警并撤离到安全位置，现场影像不能替代准确地址。',
        },
      ],
    },
    {
      kind: 'scenario',
      title: '追问：是否有人被困？',
      prompt: '接警员问你屋内还有几人。你只知道父亲在卧室，不确定是否已经离开。怎样回答最准确？',
      choices: [
        {
          id: 'uncertain-last-seen',
          label: '“确定父亲最后在卧室；是否已离开不确定，我没有看到其他人。”',
          hint: '把确定事实、不确定部分和观察范围分开。',
          correct: true,
          feedback: '正确。这样的回答能帮助接警员和现场人员优先核查卧室，同时避免把猜测当成事实。',
        },
        {
          id: 'guess-two',
          label: '“应该有两个人，你们按两个人找。”',
          hint: '没有依据的人数可能误导搜救优先级。',
          correct: false,
          feedback: '人数不能靠猜测补齐。应说明最后看到谁、在哪里，以及哪些情况尚未确认。',
        },
        {
          id: 'hang-up-search',
          label: '挂断电话，先逐个房间寻找父亲',
          hint: '挂断会中断关键信息，自行搜索也可能切断撤离路线。',
          correct: false,
          feedback: '不要挂断或自行深入火场寻人。保持通话并提供已知位置，在安全前提下按接警员提示行动。',
        },
      ],
    },
    {
      kind: 'checklist',
      title: '完成一次完整报警',
      prompt: '请选出报警时应提供的全部信息；不要选择无关或会妨碍后续联系的做法。',
      options: [
        { id: 'address', label: '小区、楼栋、单元、房号与楼层' },
        { id: 'fire', label: '哪里冒烟或起火、烟势如何' },
        { id: 'trapped', label: '是否有人被困及大致位置' },
        { id: 'phone', label: '回拨号码并保持电话畅通' },
        { id: 'only-name', label: '只说小区名称，其余等对方自己查' },
        { id: 'hang-up', label: '说完一句就立即挂断并关机' },
      ],
      requiredIds: ['address', 'fire', 'trapped', 'phone'],
      explanation: '完整报警包括位置、火情、被困信息和联系方式。若不确定是否有人被困，也应明确说“不确定”，不要编造。',
    },
    {
      kind: 'quiz',
      title: '随堂测：报警信息',
      questions: [
        {
          id: 'alarm-q1',
          prompt: '报警时哪种地址信息最有帮助？',
          options: ['“我在一个小区里”', '“安平里 8 号楼附近”', '“8 号楼 2 单元 502，5 楼”', '“你们快点来就知道了”'],
          answerIndex: 2,
          explanation: '楼栋、单元、房号和楼层能帮助救援力量直接定位；信息不确定时可补充地标，但不能只给模糊名称。',
        },
        {
          id: 'alarm-q2',
          prompt: '不确定屋内是否还有人时，应该怎么说？',
          options: [
            '肯定没有人，避免麻烦',
            '明确说“不确定”，并说明最后看到家人的位置',
            '猜测一个人数和位置',
            '不提人员情况，只说火很大',
          ],
          answerIndex: 1,
          explanation: '不确定的信息要如实表达。最后出现位置和是否可能被困，比猜测更有助于现场搜索判断。',
        },
        {
          id: 'alarm-q3',
          prompt: '报警后正确的做法是什么？',
          options: [
            '立即返回火场拿贵重物品',
            '挂断电话并关机，避免被打扰',
            '保持电话畅通，按接警员提示行动并尽快到安全位置',
            '打开所有门窗散烟',
          ],
          answerIndex: 2,
          explanation: '保持联系、听从调度并确保自身安全。不要返回火场取物，也不要贸然开门或开窗改变烟气流动。',
        },
      ],
    },
  ],
};

const FIRE_REPORT: CourseUnit = {
  id: 'fire-report',
  track: 'firefighter',
  order: 1,
  title: '到场报告与初步侦察',
  subtitle: '消防线 · 第 1 单元',
  durationMinutes: 7,
  summary: '用结构化无线电报告建立现场图景，并在进入门前完成位置、烟气、门温和被困信息侦察。',
  outcomes: ['完成位置—火情—人员—需求报告', '识别未知信息并明确待侦察', '保持退路与门控意识'],
  available: true,
  simulationHref: './building.html?lesson=firefighter&audience=professional',
  simulationLabel: '进入 3D 到场报告与门控演练',
  steps: [
    {
      kind: 'brief',
      title: '先报告事实，不补写猜测',
      body: '首批到场人员的报告会影响指挥决策和后续力量分配。看到什么就说什么；尚未确认的信息要明确标记为“待侦察”。',
      keyPoints: [
        '位置：楼栋、楼层、房间或出入口，以及当前所在位置。',
        '火情：烟、火、温度和烟气流动；人员：已知、疑似或未知的被困情况。',
        '需求：支援、供水、破拆、急救或疏散等；报告后保持通信简短并复诵关键指令。',
      ],
    },
    {
      kind: 'scenario',
      title: '情景：到达 202 门外',
      prompt: '走廊有烟，202 门板偏热，尚未进入，也没有确认屋内人数。哪份报告最适合作为首次到场报告？',
      choices: [
        {
          id: 'structured',
          label: '“202 门外，走廊有烟、门温偏高；被困人数待侦察，请求急救与支援，暂不贸然进入。”',
          hint: '事实、未知信息、需求和下一步都清楚。',
          correct: true,
          feedback: '正确。报告区分了已观察事实与待核实信息，并给出门控和支援需求。',
        },
        {
          id: 'assume',
          label: '“202 有两个人，火很大，马上进来救人。”',
          hint: '人数尚未确认，“马上进入”也忽略了热门风险。',
          correct: false,
          feedback: '未确认的人数不能当成事实。应报告“疑似/待侦察”，并先处理门温和烟气风险。',
        },
        {
          id: 'vague',
          label: '“这里火很大，需要帮助。”',
          hint: '缺少位置、人员和具体需求。',
          correct: false,
          feedback: '指挥无法从这句话判断地点、风险和所需资源。至少补齐位置、火情、人员与需求。',
        },
      ],
    },
    {
      kind: 'scenario',
      title: '侦察更新：发现被困者',
      prompt: '控制开门后，你看到一名居民在卧室窗口挥手，暂未确认其他房间。怎样更新报告最合适？',
      choices: [
        {
          id: 'update-position-state',
          label: '“202 卧室窗口发现一名成年居民，意识清醒；其余房间正在搜索，请求急救组待命。”',
          hint: '更新位置、状态、未完成事项和支援需求。',
          correct: true,
          feedback: '正确。新的侦察信息要及时更新，同时说明搜索尚未完成，避免指挥误以为全屋已确认。',
        },
        {
          id: 'report-all-clear',
          label: '“已经全部搜完，只有一个人。”',
          hint: '其他房间尚未检查，不能报告全部完成。',
          correct: false,
          feedback: '只看到一名居民不等于全屋搜索完成。已检查区域、待查区域和人员状态都应如实报告。',
        },
        {
          id: 'radio-silent',
          label: '保持静默，先把人拖出来再说',
          hint: '指挥和急救组无法根据未知信息安排接应。',
          correct: false,
          feedback: '发现人员后应尽快简要更新位置、状态和需求，再按现场分工实施救援。',
        },
      ],
    },
    {
      kind: 'checklist',
      title: '组织首次到场报告',
      prompt: '请选出首次报告应包含的要素。未知内容可以报告为“待侦察”，但不能编造。',
      options: [
        { id: 'location', label: '当前位置：202 门外及所在楼层' },
        { id: 'fire', label: '观察到的烟、火、门温和烟气流动' },
        { id: 'trapped', label: '已知/疑似被困信息；未知就说待侦察' },
        { id: 'need', label: '需要的支援、急救、供水或破拆' },
        { id: 'certainty', label: '把猜测的人数和起火物说成已确认事实' },
        { id: 'long-call', label: '长时间占用频道描述无关细节' },
      ],
      requiredIds: ['location', 'fire', 'trapped', 'need'],
      explanation: '结构化报告为后续侦察留下基准。门温、烟压和被困位置会随侦察更新，应在有新事实时再次报告。',
    },
    {
      kind: 'quiz',
      title: '随堂测：报告与侦察',
      questions: [
        {
          id: 'report-q1',
          prompt: '首次报告时还不知道屋内是否有人，正确做法是什么？',
          options: ['假定无人，减少支援需求', '假定有两人并要求立即内攻', '明确报告“被困情况待侦察”', '等救出人后再报告'],
          answerIndex: 2,
          explanation: '未知不等于无人。把未知项清楚报告为待侦察，既能保留资源需求，也能避免错误指挥。',
        },
        {
          id: 'report-q2',
          prompt: '发现 202 门温偏高、门缝有吸气现象时，下一步更合适的是？',
          options: [
            '立即猛地开门散烟',
            '先报告风险，测温、冷却并从门侧控制开门',
            '不做判断，直接冲入寻找居民',
            '打开走廊所有窗户，不考虑烟气流动',
          ],
          answerIndex: 1,
          explanation: '热门与异常气流提示回燃风险。先冷却和控制通风，保持侧身与退路，避免一次性放入大量空气。',
        },
        {
          id: 'report-q3',
          prompt: '侦察后发现一名居民在卧室呼救，首先应怎样更新报告？',
          options: [
            '只说“有人”，位置和状态等救出后再说',
            '报告居民的大致位置、状态和所需救援支持',
            '保持无线电静默，避免影响救援',
            '把尚未确认的人数扩大为十人',
          ],
          answerIndex: 1,
          explanation: '更新被困者位置、状态和需求，有助于指挥安排搜救、急救与轮换；信息仍应基于实际观察。',
        },
      ],
    },
  ],
};

function lockedUnit(
  id: string,
  track: CourseTrack,
  order: number,
  title: string,
  subtitle: string,
  summary: string,
  outcomes: string[]
): CourseUnit {
  return {
    id, track, order, title, subtitle, summary, outcomes,
    durationMinutes: 6,
    available: false,
    steps: [],
  };
}

export const COURSE_UNITS: CourseUnit[] = [
  RESIDENT_ALARM,
  lockedUnit('resident-smoke', 'resident', 2, '浓烟判断与低姿撤离', '居民线 · 第 2 单元', '判断楼梯口烟量，选择低姿撤离或退回房间。', ['低姿穿越', '路线判断', '不乘电梯']),
  lockedUnit('resident-shelter', 'resident', 3, '关门待援与窗口求救', '居民线 · 第 3 单元', '封堵门缝、延缓烟气进入，并发出明确求救信号。', ['关门隔烟', '封堵门缝', '窗口求救']),
  lockedUnit('resident-final', 'resident', 4, '综合考核：撤离还是待援', '居民线 · 第 4 单元', '组合报警、烟量、路线中断与待援决策。', ['综合判断', '压力下选择', '完整复盘']),
  FIRE_REPORT,
  lockedUnit('fire-door', 'firefighter', 2, '测温、冷却与门控', '消防线 · 第 2 单元', '识别热门和回燃征兆，安全控制开门。', ['门温判断', '冷却', '侧身开门']),
  lockedUnit('fire-search', 'firefighter', 3, '搜索优先级与区域标记', '消防线 · 第 3 单元', '检查隐蔽位置、报告发现并避免重复搜索。', ['分区搜索', '发现躲藏者', '门口标记']),
  lockedUnit('fire-escort', 'firefighter', 4, '分批交接与空呼撤退', '消防线 · 第 4 单元', '安排牵引/背负、交接顺序和返程气量。', ['人员交接', '空呼余量', '安全撤离']),
];

export function getCourseUnit(id: string): CourseUnit | undefined {
  return COURSE_UNITS.find((unit) => unit.id === id);
}
