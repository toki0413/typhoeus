import { describe, it, expect } from 'vitest';
import {
  createLessonProgress,
  evaluateLesson,
  recordLessonAction,
  type LessonProgress,
} from '../src/app/lessonProgress';

function allResident(route: 'low' | 'shelter'): LessonProgress {
  let p = createLessonProgress('resident');
  for (const id of ['alarm:address', 'alarm:floor-fire', 'alarm:trapped']) {
    p = recordLessonAction(p, id, 1);
  }
  if (route === 'low') {
    p = recordLessonAction(p, 'route:low-stance', 10);
  } else {
    for (const id of ['shelter:close-door', 'shelter:seal-gap', 'shelter:window-signal']) {
      p = recordLessonAction(p, id, 10);
    }
  }
  return p;
}

function allFire(): LessonProgress {
  let p = createLessonProgress('firefighter');
  for (const id of [
    'radio:location', 'radio:fire', 'radio:trapped', 'radio:need',
    'door:measure', 'door:cool', 'door:control',
    'search:202-complete', 'search:mark', 'air:return',
  ]) p = recordLessonAction(p, id, 10);
  return p;
}

describe('lessonProgress', () => {
  it('居民低姿路线：报警与浓烟掌握，待援不适用', () => {
    const result = evaluateLesson(allResident('low'), true);
    expect(result.mastered).toBe(2);
    expect(result.total).toBe(2);
    expect(result.items.find((i) => i.id === 'shelter')?.status).toBe('not-applicable');
    expect(result.items.find((i) => i.id === 'smoke-route')?.status).toBe('mastered');
  });

  it('居民待援路线：封门三步骤掌握，穿烟项不适用', () => {
    const result = evaluateLesson(allResident('shelter'), true);
    expect(result.mastered).toBe(2);
    expect(result.items.find((i) => i.id === 'smoke-route')?.status).toBe('not-applicable');
    expect(result.items.find((i) => i.id === 'shelter')?.status).toBe('mastered');
  });

  it('报警漏项保持待补做，不把任务完成等同于动作掌握', () => {
    let p = recordLessonAction(createLessonProgress('resident'), 'alarm:address', 1);
    p = recordLessonAction(p, 'route:low-stance', 5);
    const result = evaluateLesson(p, true);
    expect(result.taskCompleted).toBe(true);
    expect(result.items.find((i) => i.id === 'alarm')?.status).toBe('pending');
    expect(result.mastered).toBe(1);
  });

  it('直立穿烟即使到出口也标为有风险且留痕', () => {
    let p = allResident('low');
    p = recordLessonAction(p, 'route:run-smoke', 9, { hazard: true });
    const result = evaluateLesson(p, true);
    expect(result.items.find((i) => i.id === 'smoke-route')?.status).toBe('risky');
    expect(result.hazards.map((h) => h.id)).toContain('route:run-smoke');
  });

  it('消防四项全完成后为 4/4', () => {
    const result = evaluateLesson(allFire(), true);
    expect(result.total).toBe(4);
    expect(result.mastered).toBe(4);
    expect(result.risky).toBe(0);
  });

  it('未测温开门使门控项有风险，后续补做不覆盖首次风险', () => {
    let p = createLessonProgress('firefighter');
    p = recordLessonAction(p, 'door:unmeasured-open', 5, { hazard: true });
    for (const id of ['door:measure', 'door:cool', 'door:control']) {
      p = recordLessonAction(p, id, 6);
    }
    const result = evaluateLesson(p, true);
    expect(result.items.find((i) => i.id === 'door-control')?.status).toBe('risky');
    expect(result.hazards).toHaveLength(1);
  });

  it('重复记录同一动作不会复制危险留痕', () => {
    let p = createLessonProgress('firefighter');
    p = recordLessonAction(p, 'air:ignore-warning', 1, { hazard: true });
    p = recordLessonAction(p, 'air:ignore-warning', 2);
    expect(Object.values(p.actions)).toHaveLength(1);
    expect(evaluateLesson(p, false).hazards).toHaveLength(1);
  });

  it('未完成任务仍返回可展示的能力状态', () => {
    const result = evaluateLesson(createLessonProgress('firefighter'), false);
    expect(result.taskCompleted).toBe(false);
    expect(result.items).toHaveLength(4);
    expect(result.mastered).toBe(0);
  });
});
