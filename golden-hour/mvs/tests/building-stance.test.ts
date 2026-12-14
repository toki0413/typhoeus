import { describe, it, expect } from 'vitest';
import { STANCE_EYE, type Stance } from '../src/sim/spatial/actor';
import { STANCE_LABEL, nextStance } from '../src/app/stance';
import { smokeBand } from '../src/render/smokeField';
import { createBuildingAudio } from '../src/audio/buildingAudio';

describe('姿态循环', () => {
  it('站姿 → 低姿 → 匍匐 → 站姿', () => {
    expect(nextStance('upright')).toBe('low');
    expect(nextStance('low')).toBe('crawl');
    expect(nextStance('crawl')).toBe('upright');
  });

  it('三种姿态都有中文名与视线高度', () => {
    const stances: Stance[] = ['upright', 'low', 'crawl'];
    for (const stance of stances) {
      expect(STANCE_LABEL[stance].length).toBeGreaterThan(0);
      expect(STANCE_EYE[stance]).toBeGreaterThan(0);
    }
  });

  it('姿态越低视线越低', () => {
    expect(STANCE_EYE.low).toBeLessThan(STANCE_EYE.upright);
    expect(STANCE_EYE.crawl).toBeLessThan(STANCE_EYE.low);
  });
});

describe('烟层高度', () => {
  it('无烟时烟层贴顶且不渲染', () => {
    const band = smokeBand(0, 2.7);
    expect(band.bottom).toBeCloseTo(2.7, 5);
    expect(band.opacity).toBe(0);
    expect(band.capOpacity).toBe(0);
  });

  it('烟越浓净空越低', () => {
    const light = smokeBand(0.3, 2.7);
    const dense = smokeBand(0.9, 2.7);
    expect(dense.bottom).toBeLessThan(light.bottom);
    expect(dense.opacity).toBeGreaterThan(light.opacity);
  });

  it('浓烟下匍匐视线仍在烟层下方', () => {
    const dense = smokeBand(0.9, 2.7);
    expect(STANCE_EYE.crawl).toBeLessThan(dense.bottom);
    expect(STANCE_EYE.upright).toBeGreaterThan(dense.bottom);
  });

  it('输入越界会被夹住', () => {
    expect(smokeBand(-1, 2.7).bottom).toBeCloseTo(2.7, 5);
    expect(smokeBand(2, 2.7).bottom).toBeCloseTo(0.8, 5);
  });
});

describe('建筑音效', () => {
  it('没有 WebAudio 时所有调用都安全降级', () => {
    const audio = createBuildingAudio({ muted: false, volume: 0.6 });
    expect(() => audio.unlock()).not.toThrow();
    expect(() =>
      audio.update({ active: true, fire: 0.5, smoke: 0.6, stance: 'low', moving: true }, 0.016)
    ).not.toThrow();
    expect(() => audio.cue('door')).not.toThrow();
    expect(() => audio.setMuted(true)).not.toThrow();
    expect(() => audio.dispose()).not.toThrow();
  });
});
