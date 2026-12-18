// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { evaluateRescueLab, type RescueLabEvidence } from '../src/app/rescueLab';
import {
  canRestoreRescueLabCheckpoint,
  createRescueLabPanel,
  emptyRescueLabCheckpoints,
  formatRescueLabTime,
  rescueLabReviewItems,
} from '../src/app/rescueLabPanel';

const evidence: RescueLabEvidence = {
  doorOpened: true,
  lowStanceSeconds: 4,
  searchCount: 1,
  firstConfirmAt: 30,
  secondConfirmAt: null,
};

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div><div id="residents"></div>';
  document.head.innerHTML = '';
  window.localStorage.clear();
});

describe('救援实验结局面板', () => {
  it('时间使用模拟秒格式化，复盘固定四项且来自证据', () => {
    expect(formatRescueLabTime(65.4)).toBe('1 分 5 秒');
    expect(formatRescueLabTime(0)).toBe('0 秒');
    const result = evaluateRescueLab({
      elapsed: 65.4,
      air: 0.42,
      downed: false,
      residents: [
        { id: 'a', health: 1, dead: false, rescued: true, escorted: false, hidden: false },
        { id: 'b', health: 1, dead: false, rescued: false, escorted: false, hidden: false },
      ],
      evidence,
    });
    const items = rescueLabReviewItems(result, evidence);
    expect(items).toHaveLength(5);
    expect(items.some((item) => item.title.includes('空气：剩余 42%'))).toBe(true);
    expect(items.some((item) => item.title.includes('低姿通过：4 秒'))).toBe(true);
    expect(items.some((item) => item.title.includes('完成 1 个'))).toBe(true);
    expect(items.some((item) => item.title.includes('救援：完成一次门口交接'))).toBe(true);
    expect(items.some((item) => item.title.includes('过程分'))).toBe(true);
  });

  it('显示救出/失去/等待、空气与三个回溯按钮，并按节点禁用', () => {
    const root = document.getElementById('root')!;
    const residents = document.getElementById('residents')!;
    const onRestore = vi.fn();
    const onRestart = vi.fn();
    const panel = createRescueLabPanel(document, root, {
      residentList: residents,
      onRestore,
      onRestart,
    });
    const checkpoints = emptyRescueLabCheckpoints();
    const result = evaluateRescueLab({
      elapsed: 80,
      air: 0.2,
      downed: false,
      residents: [
        { id: 'a', health: 1, dead: false, rescued: true, escorted: false, hidden: false },
        { id: 'b', health: 0, dead: true, rescued: false, escorted: false, hidden: false },
      ],
      evidence,
    });
    panel.showResult(result, evidence, 80, 0.2, checkpoints);
    const outcome = document.getElementById('rescue-lab-outcome')!;
    expect(outcome.textContent).toContain('救出 1');
    expect(outcome.textContent).toContain('失去 1');
    expect(outcome.textContent).toContain('等待 0');
    expect(outcome.textContent).toContain('剩余空气 20%');
    expect(outcome.textContent).toContain('过程分');
    expect(outcome.querySelector('[data-lab-model]')).not.toBeNull();
    expect(outcome.textContent).toContain('教学刻度');
    const first = outcome.querySelector<HTMLButtonElement>('[data-lab-result-checkpoint="firstRescue"]')!;
    const second = outcome.querySelector<HTMLButtonElement>('[data-lab-result-checkpoint="secondRescue"]')!;
    expect(first.disabled).toBe(true);
    expect(second.disabled).toBe(true);
    const door = outcome.querySelector<HTMLButtonElement>('[data-lab-result-checkpoint="door"]')!;
    door.click();
    expect(onRestore).toHaveBeenCalledWith('door');
    outcome.querySelector<HTMLButtonElement>('[data-lab-result-restart]')!.click();
    expect(onRestart).toHaveBeenCalledTimes(1);
    panel.hideResult();
    expect(outcome.hidden).toBe(true);
  });

  it('覆盖行点名未查区域，结局卡片给出扇区平面图', () => {
    const root = document.getElementById('root')!;
    const residents = document.getElementById('residents')!;
    const panel = createRescueLabPanel(document, root, {
      residentList: residents,
      onRestore: vi.fn(),
      onRestart: vi.fn(),
    });
    panel.update({
      guidance: '继续',
      coverage: '搜索覆盖 1/3 · 未查：沙发后、桌下',
      door: '202 门板：烫手 · 回燃风险 44%',
      doorTone: 'hot',
    });
    const line = root.querySelector<HTMLElement>('[data-rescue-lab-coverage]')!;
    expect(line.hidden).toBe(false);
    expect(line.textContent).toContain('1/3');
    expect(line.textContent).toContain('沙发后');
    const door = root.querySelector<HTMLElement>('[data-rescue-lab-door]')!;
    expect(door.hidden).toBe(false);
    expect(door.textContent).toContain('回燃风险');
    expect(door.dataset.tone).toBe('hot');
    panel.update({ guidance: '继续' });
    expect(door.hidden).toBe(true);
    panel.update({ guidance: '继续', flow: '走廊烟量 38% · Q 关门控烟', flowTone: 'warn' });
    const flow = root.querySelector<HTMLElement>('[data-rescue-lab-flow]')!;
    expect(flow.hidden).toBe(false);
    expect(flow.textContent).toContain('Q 关门控烟');
    expect(flow.dataset.tone).toBe('warn');
    panel.update({ guidance: '继续', radio: '走廊烟量 38%，考虑关门。', radioTone: 'warn' });
    const radio = root.querySelector<HTMLElement>('[data-rescue-lab-radio]')!;
    expect(radio.hidden).toBe(false);
    expect(radio.textContent).toContain('无线电：');
    expect(radio.textContent).toContain('关门');
    expect(radio.dataset.tone).toBe('warn');

    const coverageEvidence: RescueLabEvidence = { ...evidence, searchedSectors: ['cabinet'] };
    const result = evaluateRescueLab({
      elapsed: 60,
      air: 0.4,
      downed: false,
      residents: [
        { id: 'a', health: 1, dead: false, rescued: true, escorted: false, hidden: false },
      ],
      evidence: coverageEvidence,
    });
    panel.showResult(result, coverageEvidence, 60, 0.4, emptyRescueLabCheckpoints(), [
      { x: -1.7, z: -1.5, state: 'rescued', label: '居民 A' },
    ]);
    const outcome = document.getElementById('rescue-lab-outcome')!;
    const map = outcome.querySelector('.rescue-lab-map');
    expect(map).not.toBeNull();
    expect(map!.textContent).toContain('柜侧深处');
    expect(map!.textContent).toContain('居民 A');
    expect(outcome.textContent).toContain('未覆盖');
    expect(outcome.textContent).toContain('漏查');
    expect(outcome.querySelectorAll('.rescue-lab-chain span')).toHaveLength(7);
  });

  it('复盘把班组守门、关闭时长与回门冷却写进结论', () => {
    const root = document.getElementById('root')!;
    const panel = createRescueLabPanel(document, root, {
      residentList: document.getElementById('residents')!,
      onRestore: vi.fn(),
      onRestart: vi.fn(),
    });
    const held: RescueLabEvidence = {
      ...evidence,
      doorClosedCount: 1,
      crewHoldUsed: true,
      crewHoldClosedCount: 1,
      crewHoldClosedSeconds: 12.4,
      crewReopenDelay: 1.4,
    };
    const result = evaluateRescueLab({
      elapsed: 60,
      air: 0.5,
      downed: false,
      residents: [
        { id: 'a', health: 1, dead: false, rescued: true, escorted: false, hidden: false },
      ],
      evidence: held,
    });
    panel.showResult(result, held, 60, 0.5, emptyRescueLabCheckpoints());
    const outcome = document.getElementById('rescue-lab-outcome')!;
    expect(outcome.textContent).toContain('班组守门');
    expect(outcome.textContent).toContain('12 秒');
    expect(outcome.textContent).toContain('1.4 秒');
    expect(outcome.textContent).toContain('冷却');
    expect(outcome.querySelectorAll('.rescue-lab-chain span')).toHaveLength(7);
  });

  it('复盘展示能力画像与状态', () => {
    const root = document.getElementById('root')!;
    const panel = createRescueLabPanel(document, root, {
      residentList: document.getElementById('residents')!,
      onRestore: vi.fn(),
      onRestart: vi.fn(),
    });
    const skilled: RescueLabEvidence = {
      ...evidence,
      doorRiskAtOpen: 0.2,
      doorTempAtOpen: 0.2,
      doorWetAtOpen: 0.7,
      doorCooledSeconds: 1,
      corridorSmokePeak: 0.32,
      doorOpenSeconds: 10,
      doorClosedCount: 1,
      radioHeard: 1,
      searchedSectors: ['cabinet', 'sofa', 'table'],
      crewHandoffs: 1,
    };
    const result = evaluateRescueLab({
      elapsed: 70,
      air: 0.5,
      downed: false,
      residents: [
        { id: 'a', health: 1, dead: false, rescued: true, escorted: false, hidden: false },
      ],
      evidence: skilled,
    });
    panel.showResult(result, skilled, 70, 0.5, emptyRescueLabCheckpoints());
    const outcome = document.getElementById('rescue-lab-outcome')!;
    expect(outcome.textContent).toContain('能力画像');
    expect(outcome.querySelectorAll('.rescue-lab-skill')).toHaveLength(5);
    expect(outcome.querySelectorAll('.rescue-lab-skill[data-status="mastered"]')).toHaveLength(5);
    expect(outcome.textContent).toContain('熟练');
    expect(outcome.textContent).toContain('门控与开门判断');
  });

  it('变式标签在局内与复盘可见，结局面板可换一个局面', () => {
    const root = document.getElementById('root')!;
    const onVariantRestart = vi.fn();
    const panel = createRescueLabPanel(document, root, {
      residentList: document.getElementById('residents')!,
      onRestore: vi.fn(),
      onRestart: vi.fn(),
      onVariantRestart,
    });
    panel.update({ guidance: '继续', variant: '变式 B · 走廊已有烟' });
    const line = root.querySelector<HTMLElement>('[data-rescue-lab-variant]')!;
    expect(line.hidden).toBe(false);
    expect(line.textContent).toContain('走廊已有烟');
    panel.update({ guidance: '继续' });
    expect(line.hidden).toBe(true);

    const evidenceWithVariant: RescueLabEvidence = { ...evidence, labVariant: 'smoky' };
    const result = evaluateRescueLab({
      elapsed: 60,
      air: 0.5,
      downed: false,
      residents: [
        { id: 'a', health: 1, dead: false, rescued: true, escorted: false, hidden: false },
      ],
      evidence: evidenceWithVariant,
    });
    panel.showResult(result, evidenceWithVariant, 60, 0.5, emptyRescueLabCheckpoints());
    const outcome = document.getElementById('rescue-lab-outcome')!;
    expect(outcome.textContent).toContain('变式 B');
    expect(outcome.textContent).toContain('变式进度 1/4');
    expect(outcome.textContent).toContain('变式：');
    outcome.querySelector<HTMLButtonElement>('[data-lab-result-restart]')!.click();
    expect(onVariantRestart).toHaveBeenCalledTimes(1);
  });

  it('班组状态与接应按钮只在可下达时出现', () => {
    const root = document.getElementById('root')!;
    const residents = document.getElementById('residents')!;
    const onCrewOrder = vi.fn();
    const onCrewHold = vi.fn();
    const onCrewClose = vi.fn();
    const onCrewSearch = vi.fn();
    const panel = createRescueLabPanel(document, root, {
      residentList: residents,
      onRestore: vi.fn(),
      onRestart: vi.fn(),
      onCrewOrder,
      onCrewHold,
      onCrewClose,
      onCrewSearch,
    });
    panel.update({
      guidance: '继续',
      crew: '班组：正在门口接应 居民 A…',
      crewOrder: true,
      crewHold: '班组守门（烟高自动关门）',
      crewHoldAvailable: true,
      crewCloseAvailable: true,
      crewSearchAvailable: true,
    });
    const line = root.querySelector<HTMLElement>('[data-rescue-lab-crew]')!;
    const button = root.querySelector<HTMLButtonElement>('[data-lab-crew]')!;
    const holdButton = root.querySelector<HTMLButtonElement>('[data-lab-hold]')!;
    const commandRow = root.querySelector<HTMLElement>('[data-lab-crew-commands]')!;
    const closeButton = root.querySelector<HTMLButtonElement>('[data-lab-close]')!;
    const searchButton = root.querySelector<HTMLButtonElement>('[data-lab-search]')!;
    expect(line.hidden).toBe(false);
    expect(line.textContent).toContain('接应');
    expect(button.hidden).toBe(false);
    button.click();
    expect(onCrewOrder).toHaveBeenCalledTimes(1);
    expect(holdButton.hidden).toBe(false);
    expect(holdButton.textContent).toContain('守门');
    holdButton.click();
    expect(onCrewHold).toHaveBeenCalledTimes(1);
    expect(commandRow.hidden).toBe(false);
    expect(closeButton.hidden).toBe(false);
    expect(closeButton.textContent).toContain('关门');
    closeButton.click();
    expect(onCrewClose).toHaveBeenCalledTimes(1);
    expect(searchButton.hidden).toBe(false);
    expect(searchButton.textContent).toContain('搜索');
    searchButton.click();
    expect(onCrewSearch).toHaveBeenCalledTimes(1);
    panel.update({
      guidance: '继续',
      crew: '班组：守门中 · 已关门控烟',
      crewHold: '取消班组守门',
      crewHoldActive: true,
      crewHoldAvailable: true,
    });
    expect(holdButton.textContent).toContain('取消');
    expect(holdButton.classList.contains('active')).toBe(true);
    panel.update({ guidance: '继续', crew: '班组：楼梯口待命', crewHoldAvailable: false });
    expect(button.hidden).toBe(true);
    expect(holdButton.hidden).toBe(true);
    expect(closeButton.hidden).toBe(true);
    expect(searchButton.hidden).toBe(true);
    expect(commandRow.hidden).toBe(true);
  });

  it('进行中只渲染引导和居民列表，不显示旧路线或常驻回溯按钮', () => {
    const root = document.getElementById('root')!;
    const residents = document.getElementById('residents')!;
    const panel = createRescueLabPanel(document, root, {
      residentList: residents,
      onRestore: vi.fn(),
      onRestart: vi.fn(),
    });
    panel.update({
      guidance: '靠近门口',
      warning: { tone: 'danger', text: '被困者 A 已昏迷，只能背负。' },
    });
    expect(root.textContent).toContain('靠近门口');
    const warning = root.querySelector<HTMLElement>('[data-rescue-lab-warning]')!;
    expect(warning.hidden).toBe(false);
    expect(warning.textContent).toContain('只能背负');
    expect(warning.classList.contains('danger')).toBe(true);
    panel.update({ guidance: '继续' });
    expect(warning.hidden).toBe(true);
    expect(warning.textContent).toBe('');
    expect(root.querySelector('[data-lab-checkpoint]')).toBeNull();
    expect(root.contains(residents)).toBe(true);
    expect(document.body.classList.contains('rescue-lab-mode')).toBe(true);
  });
});

describe('救援实验检查点可用性', () => {
  it('door 始终允许尝试，first/second 只有建立后可用', () => {
    const points = emptyRescueLabCheckpoints();
    expect(canRestoreRescueLabCheckpoint(points, 'door')).toBe(true);
    expect(canRestoreRescueLabCheckpoint(points, 'firstRescue')).toBe(false);
    expect(canRestoreRescueLabCheckpoint(points, 'secondRescue')).toBe(false);
  });
});
