// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createLessonDialog } from '../src/app/lessonDialog';
import type { LessonEncounter } from '../src/content/lessonEncounters';

beforeEach(() => { document.body.innerHTML = '<div id="root" hidden></div>'; });

const encounter: LessonEncounter = {
  id: 'resident-stair-smoke', title: '楼梯口有烟，怎么走？', speaker: '现场提示',
  body: '测试', choices: [
    { id: 'low', label: '低姿通过', hint: '低姿', proceed: true },
    { id: 'back', label: '退回房间', hint: '待援', shelter: true },
  ],
};

describe('lessonDialog', () => {
  it('打开遭遇后写入 dialog 语义并把焦点放到首个选项', async () => {
    const root = document.getElementById('root')!;
    const api = createLessonDialog(root);
    api.openEncounter(encounter, () => {});
    await Promise.resolve();
    expect(root.hidden).toBe(false);
    expect(root.getAttribute('role')).toBe('dialog');
    expect(root.getAttribute('aria-modal')).toBe('true');
    expect(root.textContent).toContain('楼梯口有烟');
    expect(document.activeElement?.textContent).toContain('低姿通过');
  });

  it('选择后关闭并回调对应选项，同时恢复焦点', () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener); opener.focus();
    const root = document.getElementById('root')!;
    const api = createLessonDialog(root);
    const onChoice = vi.fn();
    api.openEncounter(encounter, onChoice);
    (root.querySelectorAll('.lesson-choice')[1] as HTMLButtonElement).click();
    expect(onChoice).toHaveBeenCalledWith(expect.objectContaining({ id: 'back' }));
    expect(root.hidden).toBe(true);
    expect(root.hasAttribute('role')).toBe(false);
    expect(document.activeElement).toBe(opener);
  });

  it('Esc 关闭并触发 onCancel，避免移动继续暂停', () => {
    const root = document.getElementById('root')!;
    const api = createLessonDialog(root);
    const onCancel = vi.fn();
    api.openEncounter(encounter, () => {}, onCancel);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(api.isOpen()).toBe(false);
  });

  it('报警表单返回复选的动作 id，空选时不提交', () => {
    const root = document.getElementById('root')!;
    const api = createLessonDialog(root);
    const onSubmit = vi.fn();
    api.openAlarm('resident', onSubmit);
    (root.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(onSubmit).not.toHaveBeenCalled();
    const boxes = root.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    boxes.forEach((box) => { box.checked = true; });
    (root.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(onSubmit).toHaveBeenCalledWith(['alarm:address', 'alarm:floor-fire', 'alarm:trapped']);
    expect(root.hidden).toBe(true);
  });

  it('消防报警包含四项报告', () => {
    const root = document.getElementById('root')!;
    const api = createLessonDialog(root);
    api.openAlarm('firefighter', () => {});
    expect(root.querySelectorAll('input[type="checkbox"]').length).toBe(4);
    expect(root.textContent).toContain('所需支援');
  });

  it('补报时回填已记录的选项，取消后可再次打开', () => {
    const root = document.getElementById('root')!;
    const api = createLessonDialog(root);
    api.openAlarm('resident', () => {}, undefined, ['alarm:address']);
    const checked = root.querySelectorAll<HTMLInputElement>('input[name="lesson-report"]:checked');
    expect([...checked].map((input) => input.value)).toEqual(['alarm:address']);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(api.isOpen()).toBe(false);
    api.openAlarm('resident', () => {}, undefined, ['alarm:address']);
    expect(root.querySelectorAll('input[name="lesson-report"]').length).toBe(3);
    expect(api.isOpen()).toBe(true);
  });
});
