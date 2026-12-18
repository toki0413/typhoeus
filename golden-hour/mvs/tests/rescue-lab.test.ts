import { describe, expect, it } from 'vitest';
import {
  evaluateRescueLab,
  rescueLabGuidance,
  type RescueLabEvidence,
  type RescueLabResident,
} from '../src/app/rescueLab';

function resident(id: string, patch: Partial<RescueLabResident> = {}): RescueLabResident {
  return { id, health: 1, dead: false, rescued: false, escorted: false, hidden: false, ...patch };
}

const evidence: RescueLabEvidence = {
  doorOpened: false,
  lowStanceSeconds: 0,
  searchCount: 0,
  firstConfirmAt: null,
  secondConfirmAt: null,
};

describe('202 救援实验结局', () => {
  it('玩家倒地立即失败，即使居民已全部救出', () => {
    const result = evaluateRescueLab({
      elapsed: 80,
      air: 0.2,
      downed: true,
      residents: [resident('a', { rescued: true }), resident('b', { rescued: true })],
      evidence,
    });
    expect(result.status).toBe('failed');
    expect(result.title).toContain('烟热');
  });

  it('两人交接后完成；全部死亡则失败；一死一获救为部分成功', () => {
    const both = evaluateRescueLab({
      elapsed: 70, air: 0.3, downed: false,
      residents: [resident('a', { rescued: true }), resident('b', { rescued: true })], evidence,
    });
    expect(both.status).toBe('complete');
    expect(both.rescued).toBe(2);

    const allLost = evaluateRescueLab({
      elapsed: 70, air: 0.3, downed: false,
      residents: [resident('a', { dead: true }), resident('b', { dead: true })], evidence,
    });
    expect(allLost.status).toBe('failed');

    const partial = evaluateRescueLab({
      elapsed: 70, air: 0.3, downed: false,
      residents: [resident('a', { rescued: true }), resident('b', { dead: true })], evidence,
    });
    expect(partial.status).toBe('partial');
    expect(partial.rescued).toBe(1);
    expect(partial.lost).toBe(1);
  });

  it('仍有等待救援者时继续，不因一人死亡提前结束', () => {
    const result = evaluateRescueLab({
      elapsed: 45, air: 0.5, downed: false,
      residents: [resident('a', { rescued: true }), resident('b', { health: 0.3 })], evidence,
    });
    expect(result.status).toBe('playing');
    expect(result.waiting).toBe(1);
  });

  it('复盘使用本局空气、搜索和低姿事实，不生成固定满分评语', () => {
    const result = evaluateRescueLab({
      elapsed: 95, air: 0.12, downed: false,
      residents: [resident('a', { rescued: true }), resident('b', { rescued: true })],
      evidence: { ...evidence, lowStanceSeconds: 2, searchCount: 0, secondConfirmAt: 90 },
    });
    expect(result.review.some((item) => item.title.includes('空气'))).toBe(true);
    expect(result.review.some((item) => item.body.includes('低姿'))).toBe(true);
    expect(result.review.every((item) => item.body.length > 20)).toBe(true);
  });

  it('有扇区证据时复盘点名漏查位置，而不是只说完成数量', () => {
    const result = evaluateRescueLab({
      elapsed: 60, air: 0.4, downed: false,
      residents: [resident('a', { rescued: true }), resident('b', { rescued: true })],
      evidence: { ...evidence, searchedSectors: ['cabinet'] },
    });
    const search = result.review.find((item) => item.title.includes('搜索'));
    expect(search?.title).toContain('1/3');
    expect(search?.title).toContain('沙发后');
    expect(search?.tone).toBe('warn');
  });

  it('门控证据会把回燃或冷却写进复盘，而不是只报救出人数', () => {
    const hot = evaluateRescueLab({
      elapsed: 60, air: 0.4, downed: false,
      residents: [resident('a', { rescued: true }), resident('b', { rescued: true })],
      evidence: {
        ...evidence,
        doorOpened: true,
        doorRiskAtOpen: 0.55,
        doorTempAtOpen: 0.5,
        doorWetAtOpen: 0,
        backdraft: true,
      },
    });
    const door = hot.review.find((item) => item.title.includes('门控'));
    expect(door?.title).toContain('回燃');
    expect(door?.tone).toBe('danger');

    const cooled = evaluateRescueLab({
      elapsed: 60, air: 0.4, downed: false,
      residents: [resident('a', { rescued: true }), resident('b', { rescued: true })],
      evidence: {
        ...evidence,
        doorOpened: true,
        doorRiskAtOpen: 0.2,
        doorTempAtOpen: 0.18,
        doorWetAtOpen: 0.7,
        doorCooledSeconds: 0.8,
      },
    });
    expect(cooled.review.find((item) => item.title.includes('门控'))?.tone).toBe('good');
  });

  it('烟流证据会把“关门控烟”写进复盘，而不是只报时间', () => {
    const flowed = evaluateRescueLab({
      elapsed: 60, air: 0.4, downed: false,
      residents: [resident('a', { rescued: true }), resident('b', { rescued: true })],
      evidence: {
        ...evidence,
        doorOpened: true,
        doorRiskAtOpen: 0.2,
        doorTempAtOpen: 0.2,
        doorWetAtOpen: 0.7,
        doorCooledSeconds: 1,
        corridorSmokePeak: 0.5,
        doorOpenSeconds: 30,
        doorClosedCount: 0,
      },
    });
    const flow = flowed.review.find((item) => item.title.includes('控烟'));
    expect(flow?.title).toContain('全程未关门');
    expect(flow?.tone).toBe('warn');

    const closed = evaluateRescueLab({
      elapsed: 60, air: 0.4, downed: false,
      residents: [resident('a', { rescued: true }), resident('b', { rescued: true })],
      evidence: {
        ...evidence,
        doorOpened: true,
        doorRiskAtOpen: 0.2,
        doorTempAtOpen: 0.2,
        doorWetAtOpen: 0.7,
        corridorSmokePeak: 0.4,
        doorOpenSeconds: 20,
        doorClosedCount: 1,
      },
    });
    expect(closed.review.find((item) => item.title.includes('控烟'))?.tone).toBe('good');
  });

  it('无线电证据说明报告是否真的转成了动作', () => {
    const acted = evaluateRescueLab({
      elapsed: 60, air: 0.4, downed: false,
      residents: [resident('a', { rescued: true })],
      evidence: {
        ...evidence,
        doorOpened: true,
        doorClosedCount: 1,
        radioHeard: 2,
      },
    });
    expect(acted.review.find((item) => item.title.includes('无线电'))?.tone).toBe('good');

    const silent = evaluateRescueLab({
      elapsed: 60, air: 0.4, downed: false,
      residents: [resident('a', { rescued: true })],
      evidence: { ...evidence, doorOpened: true, radioHeard: 0 },
    });
    expect(silent.review.find((item) => item.title.includes('无线电'))?.tone).toBe('warn');
  });

  it('班组守门证据记录关门次数、关闭时长与回门等待', () => {
    const held = evaluateRescueLab({
      elapsed: 60, air: 0.4, downed: false,
      residents: [resident('a', { rescued: true })],
      evidence: {
        ...evidence,
        doorOpened: true,
        doorClosedCount: 1,
        crewHoldUsed: true,
        crewHoldClosedCount: 1,
        crewHoldClosedSeconds: 12.4,
        crewReopenDelay: 1.6,
      },
    });
    const hold = held.review.find((item) => item.title.includes('班组守门'));
    expect(hold?.title).toContain('关门 1 次');
    expect(hold?.title).toContain('12 秒');
    expect(hold?.body).toContain('1.6 秒');
    expect(hold?.tone).toBe('good');

    const idle = evaluateRescueLab({
      elapsed: 60, air: 0.4, downed: false,
      residents: [resident('a', { rescued: true })],
      evidence: { ...evidence, doorOpened: true, crewHoldUsed: true },
    });
    expect(idle.review.find((item) => item.title.includes('班组守门'))?.tone).toBe('info');
    expect(evidence).not.toHaveProperty('crewHoldUsed');
  });

  it('复盘输出五项能力画像，并点名可避免的误区', () => {
    const result = evaluateRescueLab({
      elapsed: 90, air: 0.35, downed: false,
      residents: [resident('a', { rescued: true })],
      evidence: {
        ...evidence,
        doorOpened: true,
        doorRiskAtOpen: 0.55,
        doorTempAtOpen: 0.5,
        doorWetAtOpen: 0,
        doorOpenSeconds: 60,
        corridorSmokePeak: 0.5,
        radioHeard: 2,
        searchedSectors: ['cabinet'],
      },
    });
    expect(result.competencies).toHaveLength(5);
    expect(result.competencies.find((item) => item.id === 'door-control')?.status).toBe('risky');
    expect(result.competencies.find((item) => item.id === 'search-coverage')?.status).toBe('risky');
    const titles = result.review.map((item) => item.title);
    expect(titles.some((title) => title.includes('误区：门板还热就开门'))).toBe(true);
    expect(titles.some((title) => title.includes('漏查'))).toBe(true);
    expect(titles.some((title) => title.includes('忽略无线电') || title.includes('没行动'))).toBe(true);
  });

  it('班组指令写进复盘，并说明代劳不等于确认', () => {
    const result = evaluateRescueLab({
      elapsed: 60, air: 0.4, downed: false,
      residents: [resident('a', { rescued: true })],
      evidence: {
        ...evidence,
        doorOpened: true,
        crewCloseOrders: 1,
        crewSearches: 1,
        crewUncertain: ['柜侧与床沿'],
      },
    });
    const item = result.review.find((entry) => entry.title.includes('班组指令'));
    expect(item?.title).toContain('关门 1 次');
    expect(item?.title).toContain('搜索 1 次');
    expect(item?.body).toContain('柜侧与床沿');
    expect(item?.body).toContain('代劳不等于确认');
    expect(item?.tone).toBe('info');
  });

  it('复盘带上本局变式说明', () => {
    const result = evaluateRescueLab({
      elapsed: 60, air: 0.4, downed: false,
      residents: [resident('a', { rescued: true })],
      evidence: { ...evidence, labVariant: 'deep' },
    });
    const item = result.review.find((entry) => entry.title.includes('变式'));
    expect(item?.title).toContain('居民更靠里');
    expect(item?.body).toContain('规则');
  });
});

describe('现场目标提示', () => {
  it('按开门、搜索、救人和交接状态给出当前下一步', () => {
    expect(rescueLabGuidance('corridor-F1', [], evidence)).toContain('202');
    expect(rescueLabGuidance('room-202-F1', [resident('a'), resident('b', { hidden: true })], { ...evidence, doorOpened: true })).toContain('敲击声');
    expect(rescueLabGuidance('room-202-F1', [resident('a', { escorted: true }), resident('b', { hidden: true })], { ...evidence, doorOpened: true })).toContain('门口');
    expect(rescueLabGuidance('room-202-F1', [resident('a', { rescued: true }), resident('b')], { ...evidence, doorOpened: true, firstConfirmAt: 20 })).toContain('另一名');
  });

  it('现场无人但仍有未覆盖扇区时，提示不能据此判定清空', () => {
    const text = rescueLabGuidance(
      'room-202-F1',
      [resident('a', { rescued: true })],
      { ...evidence, doorOpened: true, searchedSectors: ['cabinet'] }
    );
    expect(text).toContain('未确认');
    expect(text).toContain('沙发后');
  });

  it('走廊里门板烫手时，先提示冷却而不是直接开门', () => {
    const hot = rescueLabGuidance('corridor-F1', [], evidence, {
      open: false,
      risk: 0.55,
      temp: 0.5,
      wet: 0,
      fuelRich: true,
      level: 'hot',
    });
    expect(hot).toContain('水枪');
    expect(hot).toContain('冷却');
    const warm = rescueLabGuidance('corridor-F1', [], evidence, {
      open: false,
      risk: 0.35,
      temp: 0.36,
      wet: 0,
      fuelRich: false,
      level: 'warm',
    });
    expect(warm).toContain('打湿');
  });

  it('走廊烟量高时，提示先关门控烟而不是继续搜索', () => {
    const inside = rescueLabGuidance('room-202-F1', [], evidence, null, 0.5);
    expect(inside).toContain('关门控烟');
    expect(inside).toContain('Q');
    const corridor = rescueLabGuidance('corridor-F1', [], evidence, null, 0.5);
    expect(corridor).toContain('撤离路线受影响');
  });
});
