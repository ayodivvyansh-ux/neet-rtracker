import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBacklogPlanV2 } from '../src/services/backlogPlanBuilder.ts';

const chapters = [
  { id:'chem-12', name:'Solutions', stream:'Chemistry', book:'NCERT Chemistry XII', ncertChapter:1, bankSubject:'CHEMISTRY', bankSlugs:['solutions'], state:'not_started', classLevel:'12th', subject:'Chemistry', questionCount:57 },
  { id:'zoo-11-1', name:'Animal Kingdom', stream:'Biology', book:'NCERT Biology XI', ncertChapter:1, bankSubject:'ZOOLOGY', bankSlugs:['animal-kingdom'], state:'not_started', classLevel:'11th', subject:'Zoology', questionCount:114 },
  { id:'bot-11-1', name:'The Living World', stream:'Biology', book:'NCERT Biology XI', ncertChapter:1, bankSubject:'BOTANY', bankSlugs:['the-living-world'], state:'not_started', classLevel:'11th', subject:'Botany', questionCount:25 },
  { id:'phy-11-2', name:'Motion in a Straight Line', stream:'Physics', book:'NCERT Physics XI', ncertChapter:2, bankSubject:'PHYSICS', bankSlugs:['motion-in-one-dimension'], state:'read_once', classLevel:'11th', subject:'Physics', questionCount:45 },
  { id:'bio-unmapped', name:'Unmapped chapter', stream:'Biology', book:'NCERT Biology', ncertChapter:2, bankSubject:'BOTANY', bankSlugs:[], state:'not_started', classLevel:'11th', subject:'Botany', questionCount:0 },
  { id:'phy-11-1', name:'Units and Measurements', stream:'Physics', book:'NCERT Physics XI', ncertChapter:1, bankSubject:'PHYSICS', bankSlugs:['units-and-dimensions'], state:'not_started', classLevel:'11th', subject:'Physics', questionCount:48 }
] as const;

function build(overrides: Record<string, unknown> = {}) {
  return buildBacklogPlanV2({
    chapters: chapters as any,
    startDate:'2026-11-27',
    syllabusCompletionDate:'2027-03-31',
    examDate:'2027-05-02',
    dailyStudyHours:8,
    targetRank:7000,
    targetScore:620,
    ...overrides
  } as any);
}

test('plan stays on the server-compatible v2 contract while declaring the parallel schedule version', () => {
  const plan = build();
  assert.equal(plan.version, 2);
  assert.equal(plan.scheduleVersion, 3);
  assert.ok(Array.isArray(plan.chapterRoadmap));
  assert.ok(Array.isArray(plan.weeks));
  assert.ok(Array.isArray(plan.tasks));
  assert.ok(plan.chapterRoadmap.every((row:any)=>row.id && row.name && row.learningSubject));
  assert.ok(plan.tasks.every((task:any)=>['study','chapter_mastery','chapter_test','part_test','full_mock'].includes(task.type)));
  assert.equal(plan.unmappedChapters.length, 1);
});

test('the first day assigns one active NCERT chapter to each of the four independent subject lanes', () => {
  const plan = build();
  const firstDay = plan.tasks.filter((task:any)=>task.type==='study' && task.date==='2026-11-27');
  assert.deepEqual(firstDay.map((task:any)=>task.learningSubject).sort(), ['Botany','Chemistry','Physics','Zoology']);
  assert.ok(firstDay.every((task:any)=>task.hours <= 2));
  assert.deepEqual(new Set(firstDay.map((task:any)=>task.chapterId)).size, 4);
});

test('chapters advance in NCERT order independently within each subject', () => {
  const plan = build();
  const physics = plan.tasks.filter((task:any)=>task.type==='study' && task.learningSubject==='Physics');
  const firstPhysics = physics.filter((task:any)=>task.chapterId==='phy-11-1');
  const secondPhysics = physics.filter((task:any)=>task.chapterId==='phy-11-2');
  assert.ok(firstPhysics.length > 0 && secondPhysics.length > 0);
  assert.ok(Math.max(...firstPhysics.map((task:any)=>task.date.localeCompare('2026-11-27'))) >= 0);
  assert.ok(secondPhysics[0].date > firstPhysics[firstPhysics.length - 1].date);
});

test('every Sunday through the NEET exam receives a cumulative test task whose chapter snapshot is left to the server', () => {
  const plan = build({ startDate:'2026-11-29', syllabusCompletionDate:'2026-12-15' });
  const weekly = plan.tasks.filter((task:any)=>task.assessmentKind==='weekly_cumulative');
  assert.deepEqual(weekly.slice(0,3).map((task:any)=>task.date), ['2026-11-29','2026-12-06','2026-12-13']);
  assert.equal(weekly.at(-1)?.date, '2027-05-02');
  assert.ok(weekly.some((task:any)=>task.date>'2026-12-15'));
  assert.ok(weekly.every((task:any)=>task.type==='part_test' && task.chapterSlugs.length===0));
});

test('mastered chapters stay complete and do not create open tasks', () => {
  const plan = build({ completedChapterIds:['phy-11-1'] });
  assert.equal(plan.chapterRoadmap.find((row:any)=>row.id==='phy-11-1')?.completed, true);
  assert.ok(!plan.tasks.some((task:any)=>task.chapterId==='phy-11-1'));
});

test('question targets are distributed across blocks and never exceed chapter-bank coverage', () => {
  const plan = build();
  for (const chapter of chapters.filter((row:any)=>row.bankSlugs.length)) {
    const tasks = plan.tasks.filter((task:any)=>task.type==='study' && task.chapterId===chapter.id);
    const target = tasks.reduce((sum:number, task:any)=>sum+task.questionTarget,0);
    assert.ok(target <= chapter.questionCount);
    assert.ok(tasks.every((task:any)=>task.questionTarget >= 1));
  }
});

test('recalibration preserves stable task IDs, completion evidence and existing partial-block targets', () => {
  const first = build();
  const study = first.tasks.find((task:any)=>task.type==='study' && task.chapterId==='phy-11-1');
  const second = build({
    startDate:'2026-11-30',
    completedChapterIds:[],
    existingTasks:[{ id:study.id, completed:false, questionTarget:study.questionTarget + 5 } as any]
  });
  const same = second.tasks.find((task:any)=>task.id===study.id);
  assert.ok(same);
  assert.equal(same.questionTarget, study.questionTarget + 5);
});

test('unmapped or under-covered chapters remain visible but are not scheduled as executable work', () => {
  const lowCoverage = { ...chapters[2], id:'low-coverage', questionCount:4 };
  const plan = build({ chapters:[lowCoverage] });
  assert.equal(plan.unmappedChapters.length, 1);
  assert.equal(plan.tasks.filter((task:any)=>task.type==='study').length, 0);
});

test('deadline allocation reports whether all four lanes can fit before the syllabus date', () => {
  const tight = build({
    chapters:Array.from({length:40},(_,i)=>({ ...chapters[0], id:`c${i}`, name:`Chapter ${i}`, classLevel:'11th', ncertChapter:i+1 })),
    syllabusCompletionDate:'2026-12-01',
    dailyStudyHours:4
  });
  assert.equal(tight.schedule.fitsSyllabusDeadline, false);
  assert.equal(tight.schedule.daysUntilExam > tight.schedule.daysUntilSyllabusDeadline, true);
});

test('completed study blocks remain in the recalibrated plan and make mastery due immediately', () => {
  const first = build();
  const completedBlocks = first.tasks
    .filter((task:any)=>task.type==='study' && task.chapterId==='phy-11-1')
    .map((task:any)=>({ id:task.id, date:task.date, completed:true, questionTarget:task.questionTarget }));
  const recalibrated = build({ startDate:'2026-11-30', existingTasks:completedBlocks });
  const retained = recalibrated.tasks.filter((task:any)=>task.type==='study' && task.chapterId==='phy-11-1');
  const mastery = recalibrated.tasks.find((task:any)=>task.type==='chapter_mastery' && task.chapterId==='phy-11-1');
  assert.equal(retained.length, completedBlocks.length);
  assert.ok(retained.every((task:any)=>task.completed));
  assert.equal(mastery.date, '2026-11-30');
  const nextPhysics = recalibrated.tasks.find((task:any)=>task.type==='study' && task.learningSubject==='Physics' && task.chapterId==='phy-11-2');
  assert.equal(nextPhysics?.date, '2026-12-01');
});

test('the student may set a realistic daily budget below four hours without the planner silently increasing it', () => {
  const plan = build({ dailyStudyHours: 2 });
  assert.equal(plan.dailyStudyHours, 2);
  assert.equal(plan.schedule.perSubjectDailyHours, 0.5);
  assert.ok(Object.values(plan.schedule.subjectSlots).every((slot:any)=>slot.hours === 0.5));
});


test('performance-driven Sunday revision tasks survive a missed-day recalibration', () => {
  const revision = {
    id: 'revision-phy-11-1-20261129', type: 'chapter_test',
    title: 'Mellow follow-up: Units and Measurements', date: '2026-11-29',
    week: 1, chapterId: 'phy-11-1', learningSubject: 'Physics',
    chapterSlugs: ['units-and-dimensions'], questionTarget: 10,
    durationMinutes: 30, scheduledStartTime: '08:30',
    revisionKind: 'weak_sunday_revisit', revisionPriority: 'high',
    completed: false, detail: 'Review the mistakes and retest.'
  };
  const plan = build({ startDate: '2026-11-30', existingTasks: [revision] });
  const preserved = plan.tasks.find((task:any) => task.id === revision.id);
  assert.ok(preserved);
  assert.equal(preserved.type, 'chapter_test');
  assert.equal(preserved.revisionKind, 'weak_sunday_revisit');
  assert.equal(preserved.date, '2026-12-06');
});
