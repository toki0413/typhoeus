/**
 * 教学弹窗：报警/无线电清单与现场遭遇共用一套对话框外壳。
 * 只负责表单、焦点与取消；是否推进剧情由调用方回调决定。
 */

import type { EncounterChoice, LessonEncounter } from '../content/lessonEncounters';

export interface AlarmItem {
  id: string;
  label: string;
  hint: string;
}

export interface LessonDialogApi {
  openEncounter: (
    encounter: LessonEncounter,
    onChoice: (choice: EncounterChoice) => void,
    onCancel?: () => void
  ) => void;
  openAlarm: (
    role: 'resident' | 'firefighter',
    onSubmit: (checked: string[]) => void,
    onCancel?: () => void,
    checkedIds?: readonly string[]
  ) => void;
  close: () => void;
  isOpen: () => boolean;
}

function el(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createLessonDialog(root: HTMLElement): LessonDialogApi {
  let restoreFocus: HTMLElement | null = null;
  let cancelHandler: (() => void) | null = null;
  let open = false;

  function close(): void {
    if (!open) return;
    root.innerHTML = '';
    root.hidden = true;
    root.removeAttribute('role');
    root.removeAttribute('aria-modal');
    root.removeAttribute('aria-label');
    document.removeEventListener('keydown', onKeyDown, true);
    open = false;
    cancelHandler = null;
    const target = restoreFocus;
    restoreFocus = null;
    target?.focus?.({ preventScroll: true });
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      const cancel = cancelHandler;
      close();
      cancel?.();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(
      root.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), [tabindex="0"]'
      )
    );
    if (focusable.length === 0) {
      event.preventDefault();
      root.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !root.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function mount(label: string, content: HTMLElement, onCancel?: () => void): void {
    if (open) close();
    restoreFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelHandler = onCancel ?? null;
    root.innerHTML = '';
    root.hidden = false;
    root.className = 'lesson-dialog-backdrop';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', label);
    const card = el('div', 'lesson-dialog');
    card.tabIndex = -1;
    card.appendChild(content);
    root.appendChild(card);
    document.addEventListener('keydown', onKeyDown, true);
    open = true;
    queueMicrotask(() => {
      const initial = card.querySelector<HTMLElement>(
        'button.primary, input:not([disabled]), button:not([disabled])'
      );
      (initial ?? card).focus({ preventScroll: true });
    });
  }

  function openEncounter(
    encounter: LessonEncounter,
    onChoice: (choice: EncounterChoice) => void,
    onCancel?: () => void
  ): void {
    const content = el('div', 'lesson-dialog-content');
    content.appendChild(el('p', 'lesson-kicker', encounter.speaker));
    content.appendChild(el('h2', 'lesson-dialog-title', encounter.title));
    content.appendChild(el('p', 'lesson-dialog-body', encounter.body));
    const list = el('div', 'lesson-choice-list');
    for (const choice of encounter.choices) {
      const button = el('button', `lesson-choice${choice.hazard ? ' lesson-choice-risk' : ''}`) as HTMLButtonElement;
      button.type = 'button';
      const title = el('b', '', choice.label);
      const hint = el('small', '', choice.hint);
      button.append(title, hint);
      button.addEventListener('click', () => {
        close();
        onChoice(choice);
      });
      list.appendChild(button);
    }
    content.appendChild(list);
    mount(encounter.title, content, onCancel);
  }

  function openAlarm(
    role: 'resident' | 'firefighter',
    onSubmit: (checked: string[]) => void,
    onCancel?: () => void,
    checkedIds: readonly string[] = []
  ): void {
    const items: AlarmItem[] =
      role === 'resident'
        ? [
            { id: 'alarm:address', label: '详细地址', hint: '小区、楼栋、单元与门牌。' },
            { id: 'alarm:floor-fire', label: '楼层与火情', hint: '几楼起火、烟和火大概多大。' },
            { id: 'alarm:trapped', label: '被困情况', hint: '201 有人被困，说明具体位置。' },
          ]
        : [
            { id: 'radio:location', label: '到场位置', hint: '已到达 2 层走廊/202 门外。' },
            { id: 'radio:fire', label: '火情', hint: '202 有烟火，门温偏高。' },
            { id: 'radio:trapped', label: '被困情况', hint: '已知 202 内有被困者，正在搜救。' },
            { id: 'radio:need', label: '所需支援', hint: '请求增援、照明与急救待命。' },
          ];

    const form = el('form', 'lesson-alarm-form');
    form.appendChild(
      el('p', 'lesson-kicker', role === 'resident' ? '拨打 119' : '到场无线电')
    );
    form.appendChild(
      el(
        'h2',
        'lesson-dialog-title',
        role === 'resident' ? '报警时，必须说清哪些信息？' : '向指挥员报告哪四项？'
      )
    );
    form.appendChild(
      el(
        'p',
        'lesson-dialog-body',
        role === 'resident'
          ? '勾选并完整报告。漏项可以在复盘前补报，但第一次报警的失误会留痕。'
          : '逐项完成到场报告。漏报不会阻断搜救，但会影响动作掌握评价。'
      )
    );

    const fields = el('fieldset', 'lesson-check-list');
    const legend = el('legend', 'sr-only', '报告项目');
    fields.appendChild(legend);
    for (const item of items) {
      const label = el('label', 'lesson-check');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.name = 'lesson-report';
      input.value = item.id;
      input.checked = checkedIds.includes(item.id);
      const text = el('span', '');
      text.append(el('b', '', item.label), el('small', '', item.hint));
      label.append(input, text);
      fields.appendChild(label);
    }
    form.appendChild(fields);

    const error = el('p', 'lesson-form-error');
    error.hidden = true;
    error.setAttribute('role', 'alert');
    form.appendChild(error);

    const actions = el('div', 'lesson-dialog-actions');
    const cancel = el('button', '', '稍后再说') as HTMLButtonElement;
    cancel.type = 'button';
    cancel.addEventListener('click', () => {
      close();
      onCancel?.();
    });
    const submit = el('button', 'primary', role === 'resident' ? '完成报警' : '发送报告') as HTMLButtonElement;
    submit.type = 'submit';
    actions.append(cancel, submit);
    form.appendChild(actions);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const checked = Array.from(
        form.querySelectorAll<HTMLInputElement>('input[name="lesson-report"]:checked')
      ).map((input) => input.value);
      if (checked.length === 0) {
        error.textContent = '至少选择一项后再发送。';
        error.hidden = false;
        return;
      }
      close();
      onSubmit(checked);
    });

    mount(role === 'resident' ? '拨打 119' : '到场无线电报告', form, onCancel);
  }

  return {
    openEncounter,
    openAlarm,
    close,
    isOpen: () => open,
  };
}
