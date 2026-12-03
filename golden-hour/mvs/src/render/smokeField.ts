import { clamp01 } from '../sim/spatial/fields';

export interface SmokeBand {
  /** 烟层底面高度（米）。 */
  bottom: number;
  /** 烟层从底面到天花板的厚度。 */
  height: number;
  /** 主体浓度（0 时不渲染）。 */
  opacity: number;
  /** 贴天花板的高浓度带。 */
  capOpacity: number;
}

/**
 * 烟层从天花板向下压：烟越浓，可呼吸净空越低。
 * 站立时头部很快没入烟层；低姿与匍匐能把视线留在烟层下方。
 */
export function smokeBand(smoke: number, ceiling = 2.7): SmokeBand {
  const s = clamp01(smoke);
  const bottom = ceiling - 1.9 * s;
  const height = Math.max(0.001, ceiling - bottom);
  const dense = s <= 0.02 ? 0 : s;
  return {
    bottom,
    height,
    opacity: dense === 0 ? 0 : 0.06 + 0.4 * dense,
    capOpacity: dense === 0 ? 0 : 0.12 + 0.34 * dense,
  };
}
