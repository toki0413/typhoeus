/**
 * 202 实验的变式局：同一套规则换开局条件，检验玩家理解的是条件还是按键顺序。
 * 变式只调整走廊烟量、隐藏居民位置与门板湿度，不改变任何规则阈值。
 */

import type { Opening, RoomState } from '../sim/spatial/fields';
import { clamp01 } from '../sim/spatial/fields';

export type LabVariantId = 'standard' | 'smoky' | 'deep' | 'wetted';

export interface LabVariant {
  id: LabVariantId;
  /** 面板与复盘里的一行标签。 */
  label: string;
  /** 复盘里的变式说明：这次换了什么、规则为什么不变。 */
  detail: string;
}

export const LAB_VARIANTS: readonly LabVariant[] = [
  {
    id: 'standard',
    label: '变式 A · 标准开局',
    detail: '走廊只有少量烟，门板从常温开始。这是基准局面，适合第一次练习开门顺序。',
  },
  {
    id: 'smoky',
    label: '变式 B · 走廊已有烟',
    detail: '开局走廊就有薄烟，能见度和移动余量更少。规则没变，但留给你犹豫的时间更短了。',
  },
  {
    id: 'deep',
    label: '变式 C · 居民更靠里',
    detail: '清醒居民离门口更远，隐蔽居民更贴柜侧。牵引距离变长，空气和烟热的余量都会更紧。',
  },
  {
    id: 'wetted',
    label: '变式 D · 门板已被打湿',
    detail:
      '门板开局就是湿的，冷却步骤可以省；但湿气会随时间蒸发，门内闷烧仍在继续。省下的时间该用在哪里，是这局的判断点。',
  },
];

export function labVariantFor(seed: number): LabVariant {
  const safe = Number.isFinite(seed) ? Math.floor(seed) : 1;
  const index = ((safe - 1) % LAB_VARIANTS.length + LAB_VARIANTS.length) % LAB_VARIANTS.length;
  return LAB_VARIANTS[index]!;
}

export function labVariantById(id: string | undefined): LabVariant | null {
  return LAB_VARIANTS.find((variant) => variant.id === id) ?? null;
}

export interface LabVariantScene {
  corridor: RoomState;
  door: Opening;
  residents: Array<{ id: string; x: number; z: number }>;
}

/** 把变式落到开局现场；只改初始条件，不改阈值与规则。 */
export function applyLabVariant(variant: LabVariant, scene: LabVariantScene): void {
  if (variant.id === 'smoky') {
    // 基准走廊约 20%，这里抬到警戒线附近，让“开局就有烟”可被看见且影响判断。
    for (const cell of scene.corridor.cells) cell.smoke = clamp01(Math.max(cell.smoke, 0.32));
    return;
  }
  if (variant.id === 'wetted') {
    scene.door.wet = Math.max(scene.door.wet, 0.85);
    return;
  }
  if (variant.id === 'deep') {
    const a = scene.residents.find((item) => item.id === 'lab-202-a');
    const b = scene.residents.find((item) => item.id === 'lab-202-b');
    if (a) {
      a.x = 0.45;
      a.z = 0.95;
    }
    if (b) {
      b.x = -1.62;
      b.z = -1.12;
    }
  }
}

/** 按种子选中并应用变式，返回标签供面板与复盘显示。 */
export function applyLabVariantForSeed(seed: number, scene: LabVariantScene): LabVariant {
  const variant = labVariantFor(seed);
  applyLabVariant(variant, scene);
  return variant;
}

/** 复盘里的变式结论：说明换了什么，并提示换局面验证迁移。 */
export function labVariantReview(variant: LabVariant): {
  title: string;
  body: string;
  tone: 'info';
} {
  return {
    title: `变式：${variant.label}`,
    body: `${variant.detail}规则和阈值没有变，变的是条件；能在不同局面下做出同样的判断，才算真的掌握。`,
    tone: 'info',
  };
}

const VARIANT_KEY = 'gh-lab-202-variants';

interface VariantRecord {
  /** 已结束过的变式 id。 */
  done: string[];
}

function readRecord(): VariantRecord {
  try {
    const raw = window.localStorage.getItem(VARIANT_KEY);
    if (!raw) return { done: [] };
    const parsed = JSON.parse(raw) as Partial<VariantRecord>;
    return { done: Array.isArray(parsed.done) ? parsed.done.filter((id) => typeof id === 'string') : [] };
  } catch {
    return { done: [] };
  }
}

/** 记录一次已结束的变式；只统计“体验过哪些局面”，不排名。 */
export function recordLabVariantDone(id: string): void {
  if (!labVariantById(id)) return;
  try {
    const record = readRecord();
    if (record.done.includes(id)) return;
    record.done.push(id);
    window.localStorage.setItem(VARIANT_KEY, JSON.stringify(record));
  } catch {
    // 隐私模式或禁用存储时静默跳过，不影响本局复盘。
  }
}

/** 已体验的变式进度，用于提示“换个局面再验证一次”。 */
export function labVariantProgress(): { done: number; total: number } {
  return { done: readRecord().done.length, total: LAB_VARIANTS.length };
}
