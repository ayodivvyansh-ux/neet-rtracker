import type { Subject } from '../types';

export type LearningSubject = 'Physics' | 'Chemistry' | 'Botany' | 'Zoology';

export type BacklogChapterInput = {
  id: string;
  name: string;
  stream: 'Physics' | 'Chemistry' | 'Biology';
  book: string;
  ncertChapter: number;
  bankSubject: 'PHYSICS' | 'CHEMISTRY' | 'BOTANY' | 'ZOOLOGY';
  bankSlugs: string[];
  state: 'not_started' | 'read_once' | 'revised' | 'confident';
  classLevel: '11th' | '12th';
  subject: Subject;
  questionCount: number;
  mastered?: boolean;
  diagnosticAccuracy?: number | null;
  questionsAttempted?: number;
  correctAnswers?: number;
  masteryEstimate?: number | null;
  learningStatus?: string;
};

type ExistingTask = {
  id: string;
  type?: string;
  title?: string;
  chapterId?: string;
  chapterSlugs?: string[];
  learningSubject?: string;
  revisionKind?: string;
  revisionPriority?: string;
  sourceAssessmentTestId?: string;
  detail?: string;
  durationMinutes?: number;
  scheduledStartTime?: string;
  scheduledEndTime?: string;
  week?: number;
  hours?: number;
  date?: string;
  completed?: boolean;
  completedAt?: string | null;
  score?: number;
  accuracy?: number;
  testId?: string;
  questionTarget?: number;
};

type BuildInput = {
  chapters: BacklogChapterInput[];
  startDate: string;
  examDate: string;
  syllabusCompletionDate?: string;
  dailyStudyHours: number;
  targetRank: number;
  targetScore: number;
  studyDayStartTime?: string;
  completedChapterIds?: string[];
  existingTasks?: ExistingTask[];
};

const SUBJECT_ORDER: LearningSubject[] = ['Physics', 'Chemistry', 'Botany', 'Zoology'];
const QUESTION_TARGET_BY_EVIDENCE = (value: number | null | undefined) =>
  value == null ? 30 : value < 50 ? 40 : value < 75 ? 30 : 20;

function parseDate(value: string): Date {
  return new Date(`${value}T12:00:00`);
}

function formatDate(value: Date): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

function addDays(date: string, days: number): string {
  const value = parseDate(date);
  value.setDate(value.getDate() + days);
  return formatDate(value);
}

function addWeekdays(startDate: string, weekdayOffset: number): string {
  let date = startDate;
  if (parseDate(date).getDay() === 0) date = addDays(date, 1);
  let remaining = Math.max(0, weekdayOffset);
  while (remaining > 0) {
    date = addDays(date, 1);
    if (parseDate(date).getDay() !== 0) remaining -= 1;
  }
  return date;
}

function getStudyDates(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  for (let date = startDate; date <= endDate; date = addDays(date, 1)) {
    if (parseDate(date).getDay() !== 0) dates.push(date); // Sunday is protected for cumulative testing and recovery.
  }
  return dates;
}

function getNextSunday(date: string): string {
  const day = parseDate(date).getDay();
  return addDays(date, day === 0 ? 0 : 7 - day);
}

function minutesToTime(totalMinutes: number): string {
  const safe = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

function timeToMinutes(value: string): number {
  const match = value.match(/^(\d{2}):(\d{2})$/);
  if (!match) return 8 * 60;
  return Math.min(23 * 60 + 45, Math.max(5 * 60, Number(match[1]) * 60 + Number(match[2])));
}

function subjectSlots(dailyStudyHours: number, startTime: string) {
  const perSubjectHours = dailyStudyHours / 4;
  let cursor = timeToMinutes(startTime);
  return Object.fromEntries(SUBJECT_ORDER.map((subject, index) => {
    const start = cursor;
    const end = start + perSubjectHours * 60;
    cursor = end + (index === 1 ? 45 : 15); // longer lunch break after Chemistry
    return [subject, {
      start: minutesToTime(start),
      end: minutesToTime(end),
      hours: Math.round(perSubjectHours * 100) / 100
    }];
  })) as Record<LearningSubject, { start: string; end: string; hours: number }>;
}

function chapterWeight(chapter: BacklogChapterInput): number {
  const subjectBase: Record<LearningSubject, number> = {
    Physics: 1.2,
    Chemistry: 1.05,
    Botany: 0.92,
    Zoology: 0.92
  };
  const complexity = [
    [/rotational|equilibrium|chemical bonding|molecular basis|inheritance/i, 1.28],
    [/thermodynamic|electrochemistry|current electricity|ray optics|animal kingdom/i, 1.14],
    [/experimental|practical|living world|biodiversity/i, 0.82]
  ] as const;
  const text = `${chapter.name} ${chapter.book}`;
  const complexityFactor = complexity.find(([pattern]) => pattern.test(text))?.[1] ?? 1;
  const questionVolume = Math.min(1.25, Math.max(0.82, 0.82 + Math.log2(Math.max(1, chapter.questionCount) / 30 + 1) * 0.16));
  const evidence = chapter.masteryEstimate ?? chapter.diagnosticAccuracy;
  const evidenceFactor = evidence == null ? 1.08 : evidence < 50 ? 1.3 : evidence < 75 ? 1.12 : evidence >= 90 ? 0.9 : 1;
  const selfReportedFactor = chapter.state === 'confident' ? 0.96 : chapter.state === 'not_started' ? 1.05 : 1;
  return subjectBase[chapter.subject] * complexityFactor * questionVolume * evidenceFactor * selfReportedFactor;
}

function preserveTask(task: any, existing: Map<string, ExistingTask>) {
  const previous = existing.get(task.id);
  return previous ? {
    ...task,
    ...(previous.completed && previous.date ? { date: previous.date } : {}),
    completed: Boolean(previous.completed),
    ...(previous.completedAt ? { completedAt: previous.completedAt } : {}),
    ...(previous.questionTarget != null ? { questionTarget: Math.max(Number(task.questionTarget || 0), Number((previous as any).questionTarget || 0)) } : {}),
    ...(previous.score != null ? { score: previous.score } : {}),
    ...(previous.accuracy != null ? { accuracy: previous.accuracy } : {}),
    ...(previous.testId ? { testId: previous.testId } : {})
  } : task;
}

/**
 * Creates a strict-but-flexible, four-lane NEET preparation programme.
 * Each subject has its own ordered NCERT route and advances independently.
 * The daily-hours budget is split evenly across Physics, Chemistry, Botany and Zoology.
 * Sunday is reserved for cumulative testing, mistake review and recovery.
 *
 * The time budget is deadline-led: 75% of each subject's available study capacity is
 * allocated across its remaining mapped chapters by transparent workload weights.
 * The unused 25% is deliberately held back for slow chapters, remediation and slippage.
 */
export function buildBacklogPlanV2(input: BuildInput) {
  const completed = new Set(input.completedChapterIds || []);
  const existing = new Map((input.existingTasks || []).map((task) => [task.id, task]));
  const dailyHours = Math.max(1, Math.min(16, Number(input.dailyStudyHours) || 4));
  const syllabusCompletionDate = input.syllabusCompletionDate || input.examDate;
  const startTime = input.studyDayStartTime || '08:00';
  const perSubjectHours = dailyHours / 4;
  const slots = subjectSlots(dailyHours, startTime);
  const ordered = [...input.chapters].sort((a, b) => {
    const subjectOrder = SUBJECT_ORDER.indexOf(a.subject as LearningSubject) - SUBJECT_ORDER.indexOf(b.subject as LearningSubject);
    if (subjectOrder) return subjectOrder;
    const classOrder = (a.classLevel === '11th' ? 0 : 1) - (b.classLevel === '11th' ? 0 : 1);
    return classOrder || a.ncertChapter - b.ncertChapter || a.id.localeCompare(b.id);
  });

  const eligible = ordered.filter((chapter) => chapter.bankSlugs.length > 0 && chapter.questionCount >= 5);
  const completedIds = new Set([...completed, ...eligible.filter((chapter) => chapter.mastered).map((chapter) => chapter.id)]);
  const remainingBySubject = Object.fromEntries(SUBJECT_ORDER.map((subject) => [
    subject,
    eligible.filter((chapter) => chapter.subject === subject && !completedIds.has(chapter.id))
  ])) as Record<LearningSubject, BacklogChapterInput[]>;

  const deadlineStudyDates = getStudyDates(input.startDate, syllabusCompletionDate);
  const availableStudyDays = deadlineStudyDates.length;
  const heldBackRatio = 0.25;
  const estimatedHoursByChapter = new Map<string, number>();
  const capacityBySubject: Record<LearningSubject, number> = {} as any;
  const demandBySubject: Record<LearningSubject, number> = {} as any;
  const subjectFit: Record<LearningSubject, boolean> = {} as any;

  for (const subject of SUBJECT_ORDER) {
    const capacity = availableStudyDays * perSubjectHours * (1 - heldBackRatio);
    const rows = remainingBySubject[subject];
    const totalWeight = rows.reduce((sum, chapter) => sum + chapterWeight(chapter), 0);
    const minimumHours = subject === 'Physics' ? 2 : 1.5;
    const allocations = rows.map((chapter) => totalWeight > 0 ? capacity * chapterWeight(chapter) / totalWeight : 0);
    const demand = allocations.reduce((sum, hours) => sum + Math.max(minimumHours, hours), 0);
    capacityBySubject[subject] = Math.round(capacity * 10) / 10;
    demandBySubject[subject] = Math.round(demand * 10) / 10;
    subjectFit[subject] = demand <= capacity + 0.01;
    rows.forEach((chapter, index) => {
      estimatedHoursByChapter.set(chapter.id, Math.max(minimumHours, allocations[index]));
    });
  }

  const chapterRoadmap = ordered.map((chapter) => ({
    id: chapter.id,
    name: chapter.name,
    stream: chapter.stream,
    learningSubject: chapter.subject,
    book: chapter.book,
    ncertChapter: chapter.ncertChapter,
    bankSubject: chapter.bankSubject,
    bankSlugs: chapter.bankSlugs,
    estimatedHours: Math.round((estimatedHoursByChapter.get(chapter.id) || 0) * 10) / 10,
    completed: completedIds.has(chapter.id)
  }));

  const tasks: any[] = [];
  const lastDateBySubject: Record<LearningSubject, string | null> = {
    Physics: null, Chemistry: null, Botany: null, Zoology: null
  };
  const estimatedCoreHours = { Physics: 0, Chemistry: 0, Botany: 0, Zoology: 0 } as Record<LearningSubject, number>;

  for (const subject of SUBJECT_ORDER) {
    const rows = remainingBySubject[subject];
    let weekdayOffset = 0;
    for (const chapter of rows) {
      const expectedHours = estimatedHoursByChapter.get(chapter.id) || perSubjectHours;
      const priorStudyTasks = (input.existingTasks || []).filter((task) =>
        task.id === `study-${chapter.id}` || task.id.startsWith(`study-${chapter.id}-b`)
      );
      const allPriorStudyBlocksCompleted = priorStudyTasks.length > 0 && priorStudyTasks.every((task) => task.completed);
      const expectedBlockCount = Math.max(1, Math.ceil(expectedHours / perSubjectHours));
      const priorBlockCount = priorStudyTasks.length;
      // Keep completed study rows in the active plan: the server mastery RPC checks
      // that the chapter has study rows and every one of them is completed.
      // If all previous blocks were completed, mastery becomes due immediately.
      const blockCount = allPriorStudyBlocksCompleted
        ? priorBlockCount
        : Math.max(1, Math.min(chapter.questionCount, Math.max(expectedBlockCount, priorBlockCount)));
      const totalQuestionTarget = Math.min(
        chapter.questionCount,
        Math.max(blockCount, QUESTION_TARGET_BY_EVIDENCE(chapter.masteryEstimate ?? chapter.diagnosticAccuracy))
      );
      const basePerBlock = Math.max(1, Math.ceil(totalQuestionTarget / Math.max(1, blockCount)));
      let questionsRemaining = totalQuestionTarget;
      let chapterLastDate = allPriorStudyBlocksCompleted ? input.startDate : addWeekdays(input.startDate, weekdayOffset);

      for (let blockNumber = 1; blockNumber <= blockCount; blockNumber += 1) {
        const date = addWeekdays(input.startDate, weekdayOffset + blockNumber - 1);
        if (!allPriorStudyBlocksCompleted) chapterLastDate = date;
        const questionTarget = Math.min(questionsRemaining > 0 ? questionsRemaining : 1, basePerBlock);
        questionsRemaining = Math.max(0, questionsRemaining - questionTarget);
        const hours = Math.min(perSubjectHours, Math.max(0.25, expectedHours - (blockNumber - 1) * perSubjectHours));
        const id = blockNumber === 1 ? `study-${chapter.id}` : `study-${chapter.id}-b${blockNumber}`;
        const task = {
          id,
          type: 'study',
          title: `NCERT study block: ${chapter.name}`,
          date,
          week: Math.floor(Math.round((parseDate(date).getTime() - parseDate(input.startDate).getTime()) / 86400000) / 7) + 1,
          chapterId: chapter.id,
          learningSubject: subject,
          chapterSlugs: chapter.bankSlugs,
          blockNumber,
          questionTarget,
          hours: Math.round(hours * 100) / 100,
          scheduledStartTime: slots[subject].start,
          scheduledEndTime: slots[subject].end,
          detail: `Study ${chapter.name} from ${chapter.book} for about ${hours.toFixed(1)} hours, make closed-book recall notes, then solve ${questionTarget} fresh questions from this chapter. This is block ${blockNumber} of ${blockCount}.`,
          completed: false
        };
        tasks.push(preserveTask(task, existing));
        estimatedCoreHours[subject] += hours;
      }

      const masteryTask = {
        id: `mastery-${chapter.id}`,
        type: 'chapter_mastery',
        title: `Prove mastery: ${chapter.name}`,
        date: chapterLastDate,
        week: Math.floor(Math.round((parseDate(chapterLastDate).getTime() - parseDate(input.startDate).getTime()) / 86400000) / 7) + 1,
        chapterId: chapter.id,
        learningSubject: subject,
        chapterSlugs: chapter.bankSlugs,
        questionTarget: Math.min(20, chapter.questionCount),
        hours: 0.5,
        scheduledStartTime: slots[subject].end,
        scheduledEndTime: minutesToTime(timeToMinutes(slots[subject].end) + 30),
        detail: 'After every study block for this chapter is recorded, take the secure mastery assessment. A server-scored pass is required before this subject can unlock its next NCERT chapter.',
        completed: false
      };
      tasks.push(preserveTask(masteryTask, existing));
      lastDateBySubject[subject] = chapterLastDate;
      weekdayOffset += allPriorStudyBlocksCompleted ? 1 : Math.max(1, blockCount);
    }
  }

  // Keep the revision assignments created by Sunday assessment analysis. These
  // are evidence-driven tasks owned by the backend, not disposable planner output.
  const revisionTaskIds = new Set<string>();
  for (const previous of input.existingTasks || []) {
    if (previous.type !== 'chapter_test' || !['weak_sunday_revisit', 'weekly_consolidation', 'monthly_strong_recall'].includes(String(previous.revisionKind || ''))) continue;
    if (tasks.some((task) => task.id === previous.id) || revisionTaskIds.has(previous.id)) continue;
    revisionTaskIds.add(previous.id);
    const oldDate = String(previous.date || input.startDate);
    const nextSunday = getNextSunday(input.startDate);
    const revisionDate = previous.completed || oldDate >= input.startDate
      ? oldDate
      : (nextSunday <= input.examDate ? nextSunday : input.examDate);
    tasks.push({
      ...previous,
      date: revisionDate,
      week: Math.floor(Math.round((parseDate(revisionDate).getTime() - parseDate(input.startDate).getTime()) / 86400000) / 7) + 1,
      completed: Boolean(previous.completed),
      chapterSlugs: previous.chapterSlugs || [],
      detail: previous.detail || 'Revisit this chapter using your saved mistakes, then complete the scheduled evidence check.'
    });
  }

  // One cumulative test task per Sunday. The server fills its chapter snapshot
  // from chapters actually mastered at test-generation time, not predicted ones.
  for (let date = getNextSunday(input.startDate); date <= input.examDate; date = addDays(date, 7)) {
    const task = {
      id: `weekly-test-${date}`,
      type: 'part_test',
      title: `Sunday cumulative NEET assessment · ${date}`,
      date,
      week: Math.floor(Math.round((parseDate(date).getTime() - parseDate(input.startDate).getTime()) / 86400000) / 7) + 1,
      chapterSlugs: [],
      questionTarget: 60,
      durationMinutes: 90,
      scheduledStartTime: '10:00',
      weekly: true,
      assessmentKind: 'weekly_cumulative',
      detail: 'Generated on Sunday from chapters that have actually passed their mastery gate by the time this test is created. Unfinished chapters are excluded.',
      completed: false
    };
    tasks.push(preserveTask(task, existing));
  }

  tasks.sort((a, b) => a.date.localeCompare(b.date)
    || (a.type === 'part_test' ? 1 : b.type === 'part_test' ? -1 : SUBJECT_ORDER.indexOf(a.learningSubject) - SUBJECT_ORDER.indexOf(b.learningSubject))
    || Number(a.blockNumber || 0) - Number(b.blockNumber || 0));

  const finalDates = SUBJECT_ORDER.map((subject) => lastDateBySubject[subject]).filter(Boolean) as string[];
  const lastScheduledDate = finalDates.sort().at(-1) || input.startDate;
  const daysUntilSyllabusDeadline = Math.max(0, Math.floor((parseDate(syllabusCompletionDate).getTime() - parseDate(input.startDate).getTime()) / 86400000) + 1);
  const daysUntilExam = Math.max(0, Math.floor((parseDate(input.examDate).getTime() - parseDate(input.startDate).getTime()) / 86400000) + 1);
  const studyDaysRequiredBySubject = Object.fromEntries(SUBJECT_ORDER.map((subject) => [
    subject,
    Math.ceil(estimatedCoreHours[subject] / perSubjectHours)
  ]));
  const schedule = {
    dailyStudyHours: dailyHours,
    perSubjectDailyHours: Math.round(perSubjectHours * 100) / 100,
    startTime,
    subjectSlots: slots,
    estimatedCoreHours: Math.round(Object.values(estimatedCoreHours).reduce((a, b) => a + b, 0) * 10) / 10,
    availableStudyDays,
    daysUntilSyllabusDeadline,
    daysUntilExam,
    lastScheduledDate,
    fitsSyllabusDeadline: SUBJECT_ORDER.every((subject) => subjectFit[subject]) && lastScheduledDate <= syllabusCompletionDate,
    fitsExamWindow: lastScheduledDate <= input.examDate,
    subjectCapacityHours: capacityBySubject,
    estimatedDemandHours: demandBySubject,
    estimatedStudyDaysBySubject: studyDaysRequiredBySubject,
    bufferPercent: 25,
    subjectCompletionDates: lastDateBySubject
  };

  const weeksCount = Math.max(1, Math.ceil(Math.max(1, Math.floor((parseDate(input.examDate).getTime() - parseDate(input.startDate).getTime()) / 86400000) + 1) / 7));
  const weeks = Array.from({ length: weeksCount }, (_, index) => {
    const startDate = addDays(input.startDate, index * 7);
    const endDate = addDays(input.startDate, index * 7 + 6);
    return {
      week: index + 1,
      startDate,
      endDate,
      focus: endDate <= syllabusCompletionDate ? `NCERT progression · week ${index + 1}` : startDate > syllabusCompletionDate ? `Revision, cumulative testing and exam readiness · week ${index + 1}` : `NCERT completion and revision transition · week ${index + 1}`, 
      taskIds: tasks.filter((task) => task.week === index + 1).map((task) => task.id)
    };
  });

  const unmappedChapters = ordered.filter((chapter) => chapter.bankSlugs.length === 0 || chapter.questionCount < 5).map((chapter) => ({
    id: chapter.id,
    name: chapter.name,
    subject: chapter.subject,
    reason: chapter.bankSlugs.length === 0
      ? 'No exact NEET question-bank mapping was found. It remains visible and is not silently marked mastered.'
      : `Only ${chapter.questionCount} mapped questions are available; the mastery assessment needs at least five. This chapter is not included in the executable route.`
  }));

  return {
    version: 2,
    scheduleVersion: 3,
    generatedAt: new Date().toISOString(),
    methodology: 'Zenneet deterministic four-lane NCERT programme. Each subject progresses in its own NCERT order. Deadline-based workload allocation reserves 25% of capacity for remediation and schedule slippage. Daily study blocks and Sunday cumulative assessments are generated without an LLM.',
    targetRank: input.targetRank,
    targetScore: input.targetScore,
    dailyStudyHours: dailyHours,
    studyDayStartTime: startTime,
    syllabusCompletionDate,
    examDate: input.examDate,
    schedule,
    chapterRoadmap,
    tasks,
    weeks,
    unmappedChapters,
    assumptions: [
      'The four subjects have independent NCERT progression gates. Physics, Chemistry, Botany and Zoology can advance in parallel; a failed chapter gate only blocks the next chapter in that same subject.',
      'Daily available study time is divided equally among the four subjects. Study sessions run Monday through Saturday; Sunday is reserved for a cumulative test, mistake review and recovery.',
      'Per-chapter hours are allocated from the syllabus completion deadline, remaining mapped chapters, available subject-hours and transparent chapter weights. They are starting estimates, not promises of how long every student will take.',
      'The programme reserves 25% of the study-hour capacity for remediation, slower-than-expected chapters and missed days. If even this protected allocation does not fit, Zenneet flags the deadline as at risk.',
      'Question targets are spread across each chapter’s daily blocks and capped by currently mapped question-bank coverage. Every question must be answered through the server-scored plan-owned practice flow.',
      'Self-reported reading status, time spent and diagnostic estimates do not mark a chapter mastered. Only the server-side chapter assessment gate does that.',
      'Sunday cumulative tests snapshot only chapters that have actually passed mastery at generation time. The server does not trust the predicted chapter calendar.',
      'Unmapped chapters and chapters with fewer than five usable questions remain visible and are excluded from the executable mastery route; they are never silently treated as completed.'
    ]
  };
}
