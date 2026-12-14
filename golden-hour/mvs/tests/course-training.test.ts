import { describe, expect, it } from 'vitest';
import {
  COURSE_UNITS,
  getCourseUnit,
  type CourseUnit,
} from '../src/content/course';
import {
  advanceCourseRun,
  answerQuiz,
  applySimulationResult,
  chooseScenario,
  completeUnitProgress,
  courseScore,
  createCourseRun,
  restoreCourseRunScoring,
  emptyCourseProgress,
  loadCourseProgress,
  saveCourseProgress,
  submitCurrentStep,
  toggleChecklistItem,
  type CourseProgress,
  type CourseRun,
} from '../src/app/courseTraining';
import type { StorageLike } from '../src/app/prefs';

function availableUnit(): CourseUnit {
  return COURSE_UNITS.find((unit) => unit.available)!;
}

function quizStep(unit: CourseUnit) {
  const step = unit.steps.find((item) => item.kind === 'quiz');
  if (!step || step.kind !== 'quiz') throw new Error('缺少测验步骤');
  return step;
}

function runToQuiz(unit: CourseUnit): CourseRun {
  let run = createCourseRun(unit.id);
  const decisions = unit.steps.filter((step) => step.kind === 'scenario');
  const checklist = unit.steps.find((step) => step.kind === 'checklist');
  if (decisions.length === 0 || !checklist || checklist.kind !== 'checklist') {
    throw new Error('训练步骤不完整');
  }
  run = advanceCourseRun(unit, run);
  for (const decision of decisions) {
    if (decision.kind !== 'scenario') throw new Error('情景类型错误');
    run = chooseScenario(run, decision.choices.find((choice) => choice.correct)!.id);
    run = submitCurrentStep(unit, run);
    run = advanceCourseRun(unit, run);
  }
  run = { ...run, selectedItems: [...checklist.requiredIds] };
  run = submitCurrentStep(unit, run);
  run = advanceCourseRun(unit, run);
  return run;
}

function answerAllCorrect(unit: CourseUnit, run: CourseRun): CourseRun {
  const quiz = quizStep(unit);
  for (const question of quiz.questions) run = answerQuiz(run, question.id, question.answerIndex);
  return submitCurrentStep(unit, run);
}

describe('课程地图与训练内容', () => {
  it('两条身份线各 4 单元，居民第二单元含 3D 实训并已开放', () => {
    expect(COURSE_UNITS).toHaveLength(8);
    expect(COURSE_UNITS.filter((unit) => unit.track === 'resident')).toHaveLength(4);
    expect(COURSE_UNITS.filter((unit) => unit.track === 'firefighter')).toHaveLength(4);
    const available = COURSE_UNITS.filter((unit) => unit.available);
    expect(available.map((unit) => unit.id)).toEqual(['resident-alarm', 'resident-smoke', 'fire-report']);
    const smoke = getCourseUnit('resident-smoke')!;
    expect(smoke.steps.filter((step) => step.kind === 'simulation')).toHaveLength(1);
    expect(smoke.simulationHref).toContain('unit=resident-smoke');
  });

  it('开放单元都有讲解、决策、信息清单和至少 2 道测验题', () => {
    for (const unit of COURSE_UNITS.filter((item) => item.available)) {
      expect(unit.steps[0].kind).toBe('brief');
      expect(unit.steps.filter((step) => step.kind === 'scenario').length).toBeGreaterThanOrEqual(1);
      if (unit.id !== 'resident-smoke') {
        expect(unit.steps.filter((step) => step.kind === 'scenario')).toHaveLength(2);
      }
      expect(unit.steps.some((step) => step.kind === 'checklist')).toBe(true);
      const quiz = quizStep(unit);
      expect(quiz.questions.length).toBeGreaterThanOrEqual(2);
      expect(unit.simulationHref).toContain('building.html?lesson=');
      for (const question of quiz.questions) {
        expect(question.options).toHaveLength(4);
        expect(question.explanation.length).toBeGreaterThan(10);
      }
    }
  });
});

describe('训练状态机', () => {
  it('情景选错不能前进，记录错误；改选正确后可继续', () => {
    const unit = availableUnit();
    const decision = unit.steps.find((step) => step.kind === 'scenario');
    if (!decision || decision.kind !== 'scenario') throw new Error('缺少情景');
    let run = advanceCourseRun(unit, createCourseRun(unit.id));
    const wrong = decision.choices.find((choice) => !choice.correct)!;
    const right = decision.choices.find((choice) => choice.correct)!;
    run = chooseScenario(run, wrong.id);
    run = submitCurrentStep(unit, run);
    expect(run.passed).toBe(false);
    expect(run.mistakes).toBe(1);
    expect(run.feedback).toContain(wrong.feedback);
    expect(advanceCourseRun(unit, run).stepIndex).toBe(run.stepIndex);
    run = chooseScenario(run, right.id);
    run = submitCurrentStep(unit, run);
    expect(run.passed).toBe(true);
    expect(run.mistakes).toBe(1);
    expect(advanceCourseRun(unit, run).stepIndex).toBe(run.stepIndex + 1);
  });

  it('信息清单漏项或多选无关项都不能通过', () => {
    const unit = availableUnit();
    const checklist = unit.steps.find((step) => step.kind === 'checklist');
    if (!checklist || checklist.kind !== 'checklist') throw new Error('缺少清单');
    let run = runToQuiz(unit);
    // runToQuiz 已进入测验；单独构造清单步骤。
    run = { ...createCourseRun(unit.id), stepIndex: unit.steps.indexOf(checklist) };
    run = toggleChecklistItem(run, checklist.requiredIds[0]);
    run = submitCurrentStep(unit, run);
    expect(run.passed).toBe(false);
    const wrongId = checklist.options.find((item) => !checklist.requiredIds.includes(item.id))!.id;
    run = { ...run, selectedItems: [...checklist.requiredIds, wrongId] };
    run = submitCurrentStep(unit, run);
    expect(run.passed).toBe(false);
    run = { ...run, selectedItems: [...checklist.requiredIds] };
    run = submitCurrentStep(unit, run);
    expect(run.passed).toBe(true);
  });

  it('测验需全部答对才通过，可根据解析改错；首次全对才算一次通过', () => {
    const unit = availableUnit();
    const quiz = quizStep(unit);
    let run = runToQuiz(unit);
    const first = quiz.questions[0];
    const wrong = (first.answerIndex + 1) % 4;
    run = answerQuiz(run, first.id, wrong);
    for (const question of quiz.questions.slice(1)) {
      run = answerQuiz(run, question.id, question.answerIndex);
    }
    run = submitCurrentStep(unit, run);
    expect(run.passed).toBe(false);
    expect(run.quizCorrect).toBe(quiz.questions.length - 1);
    expect(run.firstPassPerfect).toBe(false);
    run = answerQuiz(run, first.id, first.answerIndex);
    run = submitCurrentStep(unit, run);
    expect(run.passed).toBe(true);
    expect(run.completed).toBe(false);
    const finished = advanceCourseRun(unit, run);
    expect(finished.completed).toBe(true);
  });
});

describe('3D 实训成绩', () => {
  it('未完成撤离时不能通过实训步骤', () => {
    const unit = getCourseUnit('resident-smoke')!;
    const index = unit.steps.findIndex((step) => step.kind === 'simulation');
    let run = { ...createCourseRun(unit.id), stepIndex: index };
    run = submitCurrentStep(unit, run);
    expect(run.passed).toBe(false);
    expect(advanceCourseRun(unit, run).stepIndex).toBe(index);
  });

  it('离开课程进入 3D 后恢复此前失误，不把补正误记为一次通过', () => {
    const unit = getCourseUnit('resident-smoke')!;
    const index = unit.steps.findIndex((step) => step.kind === 'simulation');
    let before = { ...createCourseRun(unit.id), stepIndex: index, mistakes: 1, firstPassPerfect: false };
    before = applySimulationResult(before, { completed: true, mastered: false, score: 70 });
    const resumed = restoreCourseRunScoring(createCourseRun(unit.id), before);
    expect(resumed.mistakes).toBe(1);
    expect(resumed.firstPassPerfect).toBe(false);
    expect(resumed.simulationScore).toBe(70);
    expect(resumed.simulationMastered).toBe(false);
  });

  it('确认实训步骤时保留现场观察、低姿比例和修正原因', () => {
    const unit = getCourseUnit('resident-smoke')!;
    const index = unit.steps.findIndex((step) => step.kind === 'simulation');
    let run = { ...createCourseRun(unit.id), stepIndex: index };
    run = applySimulationResult(run, { completed: true, mastered: false, score: 72 });
    run.feedback = '低姿通过 62%，直立穿烟 3.2 秒。烟区低姿通过比例不足 85%。';
    run.passed = true;
    run = submitCurrentStep(unit, run);
    expect(run.passed).toBe(true);
    expect(run.feedback).toContain('62%');
    expect(run.feedback).toContain('不足 85%');
  });

  it('实训成绩与理论成绩各占一半，实训不规范会阻止掌握', () => {
    const unit = getCourseUnit('resident-smoke')!;
    let run = createCourseRun(unit.id);
    run = applySimulationResult(run, { completed: true, mastered: false, score: 60 });
    expect(run.simulationCompleted).toBe(true);
    expect(run.firstPassPerfect).toBe(false);
    expect(courseScore(run)).toBe(80);
    let progress = completeUnitProgress(emptyCourseProgress(), unit, { ...run, completed: true }, 1);
    expect(progress.units[unit.id].mastered).toBe(false);

    const perfect = applySimulationResult(createCourseRun(unit.id), {
      completed: true, mastered: true, score: 100,
    });
    progress = completeUnitProgress(emptyCourseProgress(), unit, { ...perfect, completed: true }, 2);
    expect(progress.units[unit.id].mastered).toBe(true);
  });
});

describe('学习进度持久化', () => {
  it('完成但有错误与一次全对掌握分开记录，保留最高分和次数', () => {
    const unit = availableUnit();
    let run = createCourseRun(unit.id);
    run = { ...run, mistakes: 1, firstPassPerfect: false, completed: true };
    let progress = emptyCourseProgress();
    progress = completeUnitProgress(progress, unit, run, 100);
    expect(progress.units[unit.id]).toMatchObject({ completed: true, mastered: false, runs: 1, bestScore: 85 });

    const perfect = { ...run, mistakes: 0, firstPassPerfect: true };
    progress = completeUnitProgress(progress, unit, perfect, 200);
    expect(progress.units[unit.id]).toMatchObject({ mastered: true, runs: 2, bestScore: 100, lastAt: 200 });
  });

  it('损坏或未知字段安全回退，保存后可恢复', () => {
    const storage = new Map<string, string>();
    const fake: StorageLike = {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => void storage.set(key, value),
    };
    storage.set('golden-hour.course.progress.v1', '{bad json');
    expect(loadCourseProgress(fake)).toEqual(emptyCourseProgress());
    const progress: CourseProgress = {
      units: { 'resident-alarm': { completed: true, mastered: true, bestScore: 100, runs: 1, lastAt: 1 } },
    };
    saveCourseProgress(fake, progress);
    expect(loadCourseProgress(fake)).toEqual(progress);
    expect(loadCourseProgress(null)).toEqual(emptyCourseProgress());
  });
});
