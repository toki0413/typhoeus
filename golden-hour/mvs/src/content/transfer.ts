/**
 * 迁移场景题：不复述前测原题，而是把同样的原则换到新情境里。
 * 纯数据，用于小规模验证中的“迁移”一栏；不参与课前/课后增益计算。
 */

import type { LearningAudience } from './learning';

export interface TransferScenario {
  id: string;
  audience: LearningAudience;
  /** 对应学习矩阵知识点 id */
  topicId: string;
  /** 情境描述 */
  situation: string;
  prompt: string;
  options: [string, string, string, string];
  answerIndex: number;
  /** 典型误区选项下标 */
  misconceptionIndex: number;
  explanation: string;
}

/** 4 个大众向迁移场景，覆盖避烟、关门、油锅火与电器火。 */
export const TRANSFER_SCENARIOS: TransferScenario[] = [
  {
    id: 'ts-stairwell-smoke',
    audience: 'public',
    topicId: 'low-stance',
    situation: '夜里，你在六楼家中闻到焦味，打开门发现楼道里已经有浓烟，但楼梯口还能看到。',
    prompt: '这时最稳妥的通过方式是什么？',
    options: [
      '直立快跑，屏住呼吸冲下六层',
      '弯腰低姿、用湿毛巾捂住口鼻，沿墙向楼梯口移动',
      '返回房间打开所有窗户散烟',
      '乘坐电梯下楼',
    ],
    answerIndex: 1,
    misconceptionIndex: 0,
    explanation:
      '热烟聚在上层，直立会正对高温浓烟；低姿沿墙能减少吸入并保持方向。电梯在火灾中不可靠。',
  },
  {
    id: 'ts-trapped-room',
    audience: 'public',
    topicId: 'close-door',
    situation: '火已经从客厅烧到走廊，你被困在卧室，门把手摸上去很烫。',
    prompt: '接下来最应该做什么？',
    options: [
      '打开房门看看走廊火势',
      '关紧房门，用湿布堵门缝，到窗口呼救',
      '躲进衣柜里等消防员',
      '打开窗户后继续在房间里找出口',
    ],
    answerIndex: 1,
    misconceptionIndex: 0,
    explanation:
      '关紧的门能短时挡烟热，堵门缝减少漏烟；到窗口便于被发现。开门查看会让新鲜空气涌入，可能加速轰燃。',
  },
  {
    id: 'ts-wok-fire',
    audience: 'public',
    topicId: 'kitchen-oil',
    situation: '餐厅后厨油锅起火，火苗窜到抽油烟机，旁边就是水槽。',
    prompt: '第一反应应该是什么？',
    options: [
      '接一盆水浇进油锅',
      '关火，用锅盖或灭火毯从侧面盖住油锅',
      '端着着火的锅往门外跑',
      '打开抽油烟机把火抽走',
    ],
    answerIndex: 1,
    misconceptionIndex: 0,
    explanation:
      '水遇高温热油会瞬间汽化并把燃烧的油溅开；盖盖或灭火毯隔绝空气才是油锅火的正确处理。',
  },
  {
    id: 'ts-socket-fire',
    audience: 'public',
    topicId: 'electrical',
    situation: '办公室插线板冒火，同事已经拿起水杯准备泼过去。',
    prompt: '你应该先做什么？',
    options: [
      '让他泼水，水最方便',
      '先切断电源，再用干粉灭火器或撤离报警',
      '用湿毛巾直接盖住插线板',
      '打开窗户让火自己灭',
    ],
    answerIndex: 1,
    misconceptionIndex: 0,
    explanation:
      '带电扑救可能触电，水还会让电器短路复燃。应先断电；无法断电时保持距离、撤离并报警。',
  },
];

export function transferScenarioById(id: string): TransferScenario | undefined {
  return TRANSFER_SCENARIOS.find((scenario) => scenario.id === id);
}
