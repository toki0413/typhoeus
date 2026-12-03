import type { Stance } from '../sim/spatial/actor';

export type { Stance };

/** 低姿循环顺序：站立 → 低姿 → 匍匐 → 站立。 */
export const STANCE_ORDER: readonly Stance[] = ['upright', 'low', 'crawl'];

export const STANCE_LABEL: Record<Stance, string> = {
  upright: '站姿',
  low: '低姿',
  crawl: '匍匐',
};

/** 按键/按钮循环到下一姿态；未知值回落到站立。 */
export function nextStance(current: Stance): Stance {
  const index = STANCE_ORDER.indexOf(current);
  return STANCE_ORDER[(index + 1) % STANCE_ORDER.length];
}

/** 第三人称镜头看向的高度：姿态越低，视线越贴近地面，越能避开上层烟。 */
export { STANCE_EYE } from '../sim/spatial/actor';
