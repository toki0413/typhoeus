import { getCourseUnit, type CourseUnit } from '../content/course';
import type { StorageLike } from './prefs';

const PROGRESS_KEY = 'golden-hour.course.progress.v1';
const MISTAKE_PENALTY = 15;

export interface CourseRun {
  unitId: string;
  stepIndex: number;
  selectedChoice: string | null;
  selectedItems: string[];
  answers: Record<string, number>;
  passed: boolean;
  feedback: string;
  mistakes: number;
  quizCorrect: number;
  firstPassPerfect: boolean;
  simulationCompleted: boolean;
  simulationMastered: boolean;
  simulationScore: number | null;
  completed: boolean;
}

export interface UnitProgress {
  completed: boolean;
  mastered: boolean;
  bestScore: number;
  runs: number;
  lastAt: number;
}

export interface CourseProgress {
  units: Record<string, UnitProgress>;
}

export function emptyCourseProgress(): CourseProgress {
  return { units: {} };
}

export function createCourseRun(unitId: string): CourseRun {
  return {
    unitId,
    stepIndex: 0,
    selectedChoice: null,
    selectedItems: [],
    answers: {},
    passed: false,
    feedback: '',
    mistakes: 0,
    quizCorrect: 0,
    firstPassPerfect: true,
    simulationCompleted: false,
    simulationMastered: false,
    simulationScore: null,
    completed: false,
  };
}

function currentStep(unit: CourseUnit, run: CourseRun) {
  return unit.steps[run.stepIndex];
}

function registerMistake(run: CourseRun): CourseRun {
  return { ...run, mistakes: run.mistakes + 1, firstPassPerfect: false };
}

export function chooseScenario(run: CourseRun, choiceId: string): CourseRun {
  return { ...run, selectedChoice: choiceId, passed: false, feedback: '' };
}

export function toggleChecklistItem(run: CourseRun, itemId: string): CourseRun {
  const selected = run.selectedItems.includes(itemId)
    ? run.selectedItems.filter((id) => id !== itemId)
    : [...run.selectedItems, itemId];
  return { ...run, selectedItems: selected, passed: false, feedback: '' };
}

export function answerQuiz(run: CourseRun, questionId: string, answerIndex: number): CourseRun {
  return {
    ...run,
    answers: { ...run.answers, [questionId]: answerIndex },
    passed: false,
    feedback: '',
  };
}

export function submitCurrentStep(unit: CourseUnit, run: CourseRun): CourseRun {
  const step = currentStep(unit, run);
  if (!step || run.completed) return run;

  if (step.kind === 'brief') return { ...run, passed: true };

  if (step.kind === 'simulation') {
    return run.simulationCompleted
      ? { ...run, passed: true }
      : { ...run, passed: false, feedback: '请先进入 3D 场景并完成撤离；中途返回不会记为完成。' };
  }

  if (step.kind === 'scenario') {
    const choice = step.choices.find((item) => item.id === run.selectedChoice);
    if (!choice) return { ...run, feedback: '请先选择一个做法。' };
    if (choice.correct) {
      return { ...run, passed: true, feedback: choice.feedback };
    }
    return { ...registerMistake(run), passed: false, feedback: choice.feedback };
  }

  if (step.kind === 'checklist') {
    const selected = new Set(run.selectedItems);
    const required = new Set(step.requiredIds);
    const missing = step.options.filter((item) => required.has(item.id) && !selected.has(item.id));
    const extra = step.options.filter((item) => !required.has(item.id) && selected.has(item.id));
    if (missing.length === 0 && extra.length === 0) {
      return { ...run, passed: true, feedback: step.explanation };
    }
    const feedback = missing.length > 0
      ? `还漏了：${missing.map((item) => item.label).join('；')}`
      : `有无关或不当选项：${extra.map((item) => item.label).join('；')}`;
    return { ...registerMistake(run), passed: false, feedback };
  }

  let correct = 0;
  for (const question of step.questions) {
    if (run.answers[question.id] === question.answerIndex) correct += 1;
  }
  if (correct === step.questions.length) {
    return { ...run, quizCorrect: correct, passed: true, feedback: '全部答对，可以完成本单元。' };
  }
  const firstWrong = step.questions.find((question) => run.answers[question.id] !== question.answerIndex);
  const unanswered = step.questions.some((question) => run.answers[question.id] === undefined);
  const feedback = unanswered
    ? '还有题目未作答。'
    : `答对 ${correct}/${step.questions.length} 题。${firstWrong ? `请回看：${firstWrong.explanation}` : ''}`;
  return { ...registerMistake(run), quizCorrect: correct, passed: false, feedback };
}

export function advanceCourseRun(unit: CourseUnit, run: CourseRun): CourseRun {
  if (run.completed) return run;
  const step = currentStep(unit, run);
  if (!step) return { ...run, completed: true };
  if (step.kind !== 'brief' && !run.passed) return run;

  if (run.stepIndex >= unit.steps.length - 1) {
    return { ...run, completed: true, passed: true, feedback: '本单元训练完成。' };
  }
  return {
    ...run,
    stepIndex: run.stepIndex + 1,
    selectedChoice: null,
    selectedItems: [],
    answers: {},
    passed: false,
    feedback: '',
    quizCorrect: 0,
    simulationCompleted: run.simulationCompleted,
    simulationMastered: run.simulationMastered,
    simulationScore: run.simulationScore,
  };
}

export function applySimulationResult(
  run: CourseRun,
  result: { completed: boolean; mastered: boolean; score: number }
): CourseRun {
  if (!result.completed) return run;
  return {
    ...run,
    simulationCompleted: true,
    simulationMastered: result.mastered,
    simulationScore: Math.max(0, Math.min(100, Math.round(result.score))),
    firstPassPerfect: run.firstPassPerfect && result.mastered,
  };
}

/** 从会话快照恢复理论尝试与实训成绩；当前步骤的答案和通过状态仍由课程页重建。 */
export function restoreCourseRunScoring(
  run: CourseRun,
  saved: Partial<CourseRun> | null | undefined
): CourseRun {
  if (!saved || saved.unitId !== run.unitId) return run;
  const mistakes = Number.isFinite(saved.mistakes)
    ? Math.max(0, Math.round(saved.mistakes!))
    : run.mistakes;
  const simulationScore = saved.simulationCompleted === true && Number.isFinite(saved.simulationScore)
    ? Math.max(0, Math.min(100, Math.round(saved.simulationScore!)))
    : null;
  const simulationCompleted = simulationScore !== null;
  return {
    ...run,
    mistakes,
    firstPassPerfect: mistakes === 0 && saved.firstPassPerfect !== false,
    quizCorrect: Number.isFinite(saved.quizCorrect)
      ? Math.max(0, Math.round(saved.quizCorrect!))
      : run.quizCorrect,
    simulationCompleted,
    simulationMastered: simulationCompleted && saved.simulationMastered === true,
    simulationScore,
  };
}

export function courseScore(run: CourseRun): number {
  const quizScore = Math.max(0, 100 - run.mistakes * MISTAKE_PENALTY);
  if (run.simulationScore === null) return quizScore;
  return Math.round(quizScore * 0.5 + run.simulationScore * 0.5);
}

export function completeUnitProgress(
  progress: CourseProgress,
  unit: CourseUnit,
  run: CourseRun,
  at: number
): CourseProgress {
  if (!run.completed || run.unitId !== unit.id) return progress;
  const previous = progress.units[unit.id];
  const score = courseScore(run);
  const next: UnitProgress = {
    completed: true,
    mastered: Boolean(previous?.mastered) ||
      (run.firstPassPerfect && (run.simulationScore === null || run.simulationMastered)),
    bestScore: Math.max(previous?.bestScore ?? 0, score),
    runs: (previous?.runs ?? 0) + 1,
    lastAt: Number.isFinite(at) ? at : Date.now(),
  };
  return { ...progress, units: { ...progress.units, [unit.id]: next } };
}

function readUnit(value: unknown): UnitProgress | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Partial<UnitProgress>;
  if (typeof row.completed !== 'boolean' || typeof row.mastered !== 'boolean') return null;
  return {
    completed: row.completed,
    mastered: row.mastered,
    bestScore: typeof row.bestScore === 'number' && Number.isFinite(row.bestScore)
      ? Math.max(0, Math.min(100, row.bestScore))
      : 0,
    runs: typeof row.runs === 'number' && Number.isFinite(row.runs) ? Math.max(0, Math.round(row.runs)) : 0,
    lastAt: typeof row.lastAt === 'number' && Number.isFinite(row.lastAt) ? row.lastAt : 0,
  };
}

export function loadCourseProgress(storage: StorageLike | null): CourseProgress {
  if (!storage) return emptyCourseProgress();
  try {
    const raw = storage.getItem(PROGRESS_KEY);
    if (!raw) return emptyCourseProgress();
    const parsed = JSON.parse(raw) as { units?: unknown };
    if (!parsed.units || typeof parsed.units !== 'object') return emptyCourseProgress();
    const units: Record<string, UnitProgress> = {};
    for (const [id, value] of Object.entries(parsed.units)) {
      if (!getCourseUnit(id)?.available) continue;
      const unit = readUnit(value);
      if (unit) units[id] = unit;
    }
    return { units };
  } catch {
    return emptyCourseProgress();
  }
}

export function saveCourseProgress(storage: StorageLike | null, progress: CourseProgress): void {
  if (!storage) return;
  try {
    storage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // 存储不可用不阻塞当次训练。
  }
}
