/** 教学关结算：任务是否完成与关键动作是否掌握分开呈现。 */

import {
  lessonActionLabel,
  type CompetencyResult,
  type LessonEvaluation,
} from './lessonProgress';

function statusLabel(status: CompetencyResult['status']): string {
  switch (status) {
    case 'mastered':
      return '已掌握';
    case 'risky':
      return '有风险操作';
    case 'not-applicable':
      return '本局不适用';
    default:
      return '待补做';
  }
}

export function renderLessonReport(
  container: HTMLElement,
  evaluation: LessonEvaluation
): void {
  const completedText = evaluation.taskCompleted
    ? evaluation.role === 'resident'
      ? evaluation.hazards.some((action) => action.id === 'route:run-smoke')
        ? '已穿过浓烟到达一层安全出口'
        : evaluation.items.find((item) => item.id === 'shelter')?.status !==
            'not-applicable'
          ? '已退回安全房间，关门待援'
          : '已安全撤离到一层出口'
      : '已完成搜救、交接并撤回一层'
    : '未完成全部任务流程';

  const summary = evaluation.taskCompleted
    ? `任务完成 · 动作掌握 ${evaluation.mastered}/${evaluation.total}`
    : `任务未完成 · 动作掌握 ${evaluation.mastered}/${evaluation.total}`;

  const items = evaluation.items
    .map(
      (item) => `<article class="lesson-report-item" data-competency="${item.id}" data-status="${item.status}">
        <div><b>${item.title}</b><span class="lesson-status">${statusLabel(item.status)}</span></div>
        <p>${item.detail}</p>
        <details><summary>为什么这样做</summary><p>${item.knowledge}</p></details>
      </article>`
    )
    .join('');

  const hazards = evaluation.hazards.length
    ? `<section class="lesson-hazards"><h3>本局危险操作留痕</h3><ul>${evaluation.hazards
        .map(
          (action) =>
            `<li data-hazard="${action.id}">${lessonActionLabel(action.id)} · ${action.at.toFixed(1)}s</li>`
        )
        .join('')}</ul></section>`
    : '<p class="lesson-no-hazard">本局没有记录危险操作。</p>';

  container.innerHTML = `<div class="lesson-report" data-role="${evaluation.role}" data-task-completed="${evaluation.taskCompleted}">
    <p class="lesson-kicker">DUAL IDENTITY · DEBRIEF</p>
    <h2>${summary}</h2>
    <p class="lesson-task-result">${completedText}</p>
    <div class="lesson-report-grid">${items}</div>
    ${hazards}
    <p class="lesson-report-note">“任务完成”只表示走通流程；“动作掌握”取决于关键步骤与是否出现危险操作。你可以重开另一身份或另一条路线。</p>
  </div>`;
}
