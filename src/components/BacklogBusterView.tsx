import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, ArrowRight, BookOpen, CalendarDays, Flame, Loader2, LockKeyhole, RefreshCw, ShieldCheck, Target } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { NEET_CHAPTERS } from '../data/neetSyllabus';
import type { Subject } from '../types';
import { fetchChapterPracticeCatalog, type QuizSubject } from '../services/chapterQuizService';
import { buildBacklogPlanV2, type BacklogChapterInput } from '../services/backlogPlanBuilder';
import { PreparationRoadmap } from './planner/PreparationRoadmap';

const TODAY = () => localDate(new Date());
const DEFAULT_EXAM_DATE = '2027-05-02';
const DEFAULT_SYLLABUS_DATE = '2027-03-31';
const SUBJECT_ORDER: Subject[] = ['Physics', 'Chemistry', 'Botany', 'Zoology'];
const SUBJECT_TO_BANK: Record<Subject, QuizSubject> = {
  Physics: 'PHYSICS', Chemistry: 'CHEMISTRY', Botany: 'BOTANY', Zoology: 'ZOOLOGY'
};
const STATUS_LABELS: Record<string, string> = {
  not_started: 'Not started', read_once: 'Read once', revised: 'Revised', confident: 'Self-reported confident'
};
const inputClass = 'mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-900 outline-none focus:border-lime-500 focus:ring-4 focus:ring-lime-100';

function localDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function slugify(value: string): string {
  return value.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
function normalize(value: string): string {
  return value.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}
function safeBaseline(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'Not recorded';
  const score = Number(value);
  if (!Number.isFinite(score)) return 'Not recorded';
  return String(Math.max(0, Math.min(720, Math.round(score))));
}
function logicalSubjectFromChapterId(id: string, bankSubject: string): Subject {
  // Saved chapter ids encode the original NCERT book; bankSubject may intentionally
  // point to another Biology table when imported questions are catalogued there.
  const match = id.match(/^(?:11th|12th)-(physics|chemistry|botany|zoology)-/i);
  if (match) {
    const key = match[1].toLowerCase();
    return key === 'physics' ? 'Physics' : key === 'chemistry' ? 'Chemistry' : key === 'botany' ? 'Botany' : 'Zoology';
  }
  return bankSubject === 'PHYSICS' ? 'Physics' : bankSubject === 'CHEMISTRY' ? 'Chemistry' : bankSubject === 'BOTANY' ? 'Botany' : 'Zoology';
}
const BANK_ALIASES: Record<string, { bankSubject: QuizSubject; slugs: string[] }> = {
  'Physics|Units and Measurements': { bankSubject: 'PHYSICS', slugs: ['units-and-dimensions'] },
  'Physics|Motion in a Straight Line': { bankSubject: 'PHYSICS', slugs: ['motion-in-one-dimension'] },
  'Physics|Motion in a Plane': { bankSubject: 'PHYSICS', slugs: ['motion-in-two-dimensions'] },
  'Physics|Work, Energy and Power': { bankSubject: 'PHYSICS', slugs: ['work-power-energy'] },
  'Physics|Dual Nature of Radiation and Matter': { bankSubject: 'PHYSICS', slugs: ['dual-nature-of-matter'] },
  'Physics|Waves': { bankSubject: 'PHYSICS', slugs: ['waves-and-sound'] },
  'Physics|Electric Charges and Fields': { bankSubject: 'PHYSICS', slugs: ['electrostatics'] },
  'Physics|Electrostatic Potential and Capacitance': { bankSubject: 'PHYSICS', slugs: ['capacitance'] },
  'Physics|Moving Charges and Magnetism': { bankSubject: 'PHYSICS', slugs: ['magnetic-effects-of-current'] },
  'Physics|Magnetism and Matter': { bankSubject: 'PHYSICS', slugs: ['magnetic-properties-of-matter'] },
  'Physics|Ray Optics and Optical Instruments': { bankSubject: 'PHYSICS', slugs: ['ray-optics'] },
  'Physics|Atoms': { bankSubject: 'PHYSICS', slugs: ['atomic-physics'] },
  'Physics|Nuclei': { bankSubject: 'PHYSICS', slugs: ['nuclear-physics'] },
  'Physics|Semiconductor Electronics: Materials and Devices': { bankSubject: 'PHYSICS', slugs: ['semiconductors'] },
  'Physics|Experimental Skills': { bankSubject: 'PHYSICS', slugs: ['experimental-physics'] },
  'Chemistry|Chemical Thermodynamics': { bankSubject: 'CHEMISTRY', slugs: ['thermodynamics-c'] },
  'Chemistry|Equilibrium': { bankSubject: 'CHEMISTRY', slugs: ['chemical-equilibrium', 'ionic-equilibrium'] },
  'Chemistry|Principles Related to Practical Chemistry': { bankSubject: 'CHEMISTRY', slugs: ['practical-chemistry'] },
  'Chemistry|Organic Chemistry: Some Basic Principles and Techniques': { bankSubject: 'CHEMISTRY', slugs: ['general-organic-chemistry'] },
  'Chemistry|Aldehydes, Ketones and Carboxylic Acids': { bankSubject: 'CHEMISTRY', slugs: ['aldehydes-and-ketones', 'carboxylic-acid-derivatives'] },
  'Chemistry|Biomolecules (Chem)': { bankSubject: 'CHEMISTRY', slugs: ['biomolecules-b'] },
  'Botany|Principles of Inheritance and Variation': { bankSubject: 'ZOOLOGY', slugs: ['principles-of-inheritance-and-variation'] },
  'Botany|Molecular Basis of Inheritance': { bankSubject: 'ZOOLOGY', slugs: ['molecular-basis-of-inheritance'] },
  'Botany|Microbes in Human Welfare': { bankSubject: 'ZOOLOGY', slugs: ['microbes-in-human-welfare'] },
  'Botany|Organisms and Populations': { bankSubject: 'ZOOLOGY', slugs: ['organisms-and-populations'] },
  'Zoology|Biomolecules (Bio)': { bankSubject: 'BOTANY', slugs: ['biomolecules'] },
  'Zoology|Evolution': { bankSubject: 'BOTANY', slugs: ['evolution'] },
  'Zoology|Human Health and Disease': { bankSubject: 'ZOOLOGY', slugs: ['human-health-and-diseases'] }
};

function matchCatalog(subject: Subject, chapterName: string, catalogs: Record<Subject, Array<{chapter_slug:string;chapter_name:string;question_count:number}>>): { bankSubject: QuizSubject; slugs:string[]; count:number } | null {
  const alias = BANK_ALIASES[`${subject}|${chapterName}`];
  if (alias) {
    const rows = catalogs[alias.bankSubject === 'PHYSICS' ? 'Physics' : alias.bankSubject === 'CHEMISTRY' ? 'Chemistry' : alias.bankSubject === 'BOTANY' ? 'Botany' : 'Zoology'];
    const valid = alias.slugs.filter((slug) => rows.some((row) => row.chapter_slug === slug));
    if (valid.length) return { bankSubject: alias.bankSubject, slugs: valid, count: rows.filter((row) => valid.includes(row.chapter_slug)).reduce((sum,row)=>sum+row.question_count,0) };
  }
  const catalog = catalogs[subject];
  const target = normalize(chapterName);
  const exact = catalog.find((row) => normalize(row.chapter_name) === target || normalize(row.chapter_slug.replace(/-/g, ' ')) === target);
  if (exact) return { bankSubject: SUBJECT_TO_BANK[subject], slugs: [exact.chapter_slug], count: exact.question_count };

  // Biology imports are not always stored under the textbook's Botany/Zoology
  // split. After checking explicit aliases and the native subject, allow an exact
  // chapter-name match in the other Biology bank only. Never cross Physics/Chemistry.
  if (subject === 'Botany' || subject === 'Zoology') {
    const otherSubject: Subject = subject === 'Botany' ? 'Zoology' : 'Botany';
    const otherExact = catalogs[otherSubject].find((row) =>
      normalize(row.chapter_name) === target || normalize(row.chapter_slug.replace(/-/g, ' ')) === target
    );
    if (otherExact) return { bankSubject: SUBJECT_TO_BANK[otherSubject], slugs: [otherExact.chapter_slug], count: otherExact.question_count };
  }
  const tokens = target.split(' ').filter(Boolean);
  if (tokens.length < 2) return null;
  let best: typeof catalog[number] | null = null;
  let bestRatio = 0;
  for (const row of catalog) {
    const candidate = normalize(`${row.chapter_name} ${row.chapter_slug.replace(/-/g, ' ')}`).split(' ').filter(Boolean);
    const shared = tokens.filter((token) => candidate.includes(token)).length;
    const ratio = shared / Math.min(tokens.length, candidate.length || 1);
    if (shared >= 2 && ratio > bestRatio) { best = row; bestRatio = ratio; }
  }
  return best && bestRatio >= 0.8 ? { bankSubject: SUBJECT_TO_BANK[subject], slugs: [best.chapter_slug], count: best.question_count } : null;
}

async function buildInitialChapterCatalogue(): Promise<BacklogChapterInput[]> {
  const requests = await Promise.allSettled([
    fetchChapterPracticeCatalog('NEET', 'PHYSICS'),
    fetchChapterPracticeCatalog('NEET', 'CHEMISTRY'),
    fetchChapterPracticeCatalog('NEET', 'BOTANY'),
    fetchChapterPracticeCatalog('NEET', 'ZOOLOGY')
  ]);
  const [physics, chemistry, botany, zoology] = requests.map((result, index) => {
    if (result.status === 'fulfilled') return result.value;
    console.warn(`[ZALE] Could not load ${['Physics','Chemistry','Botany','Zoology'][index]} question catalogue:`, result.reason);
    return [];
  });
  if (![physics, chemistry, botany, zoology].some((catalog) => catalog.length > 0)) {
    throw new Error('Zenneet could not read any NEET question-bank chapter catalogues. The planner has not overwritten your saved preparation data.');
  }
  const catalogs = { Physics: physics, Chemistry: chemistry, Botany: botany, Zoology: zoology };
  const biologyChapterOffsets: Record<string, number> = { '11th': 0, '12th': 0 };
  for (const subject of ['Botany', 'Zoology'] as const) {
    for (const level of ['11th', '12th'] as const) {
      if (subject === 'Zoology') {
        biologyChapterOffsets[level] = NEET_CHAPTERS.Botany.filter((item) => item.classLevel === level).length;
      }
    }
  }

  const rows: BacklogChapterInput[] = [];
  for (const subject of SUBJECT_ORDER) {
    const subjectRows = NEET_CHAPTERS[subject];
    const levelCounts: Record<string, number> = { '11th': 0, '12th': 0 };
    for (const chapter of subjectRows) {
      const level = chapter.classLevel;
      const withinLevel = ++levelCounts[level];
      const mapped = matchCatalog(subject, chapter.name, catalogs);
      const stream = subject === 'Botany' || subject === 'Zoology' ? 'Biology' : subject;
      const classRoman = level === '11th' ? 'XI' : 'XII';
      const biologyNumber = withinLevel + (subject === 'Zoology' ? biologyChapterOffsets[level] : 0);
      rows.push({
        id: `${level}-${slugify(subject)}-${withinLevel}-${slugify(chapter.name)}`,
        name: chapter.name,
        stream,
        book: `NCERT ${stream} ${classRoman}`,
        ncertChapter: subject === 'Zoology' || subject === 'Botany' ? biologyNumber : withinLevel,
        bankSubject: mapped?.bankSubject || SUBJECT_TO_BANK[subject],
        bankSlugs: mapped?.slugs || [],
        state: 'not_started',
        classLevel: level,
        subject,
        questionCount: mapped?.count || 0
      });
    }
  }
  // The planner's global route is textbook-first: Class XI across the four books, then Class XII.
  return rows.sort((a, b) => {
    const cls = (a.classLevel === '11th' ? 0 : 1) - (b.classLevel === '11th' ? 0 : 1);
    if (cls) return cls;
    const subject = SUBJECT_ORDER.indexOf(a.subject) - SUBJECT_ORDER.indexOf(b.subject);
    return subject || a.ncertChapter - b.ncertChapter;
  });
}

type IntakeChapter = BacklogChapterInput & {
  diagnosticQuestions?: number;
  diagnosticCorrect?: number;
  diagnosticAccuracy?: number | null;
  questionsAttempted?: number;
  correctAnswers?: number;
  masteredAt?: string | null;
  masteryAccuracy?: number | null;
};
type PlanTask = {
  id: string; type: 'study'|'chapter_mastery'|'chapter_test'|'part_test'|'full_mock';
  title: string; date: string; week: number; chapterId?: string; chapterSlugs?: string[];
  questionTarget?: number; durationMinutes?: number; hours?: number; blockNumber?: number;
  learningSubject?: string; scheduledStartTime?: string; scheduledEndTime?: string; weekly?: boolean; assessmentKind?: string;
  detail?: string; completed?: boolean; completedAt?: string | null; score?: number; accuracy?: number;
};
type ActivePlan = {
  id: string; status: string; targetRank: number; targetScore: number; examDate: string;
  dailyStudyHours: number; currentScore: number | null; planVersion: number; planData: any;
};

type Props = {
  onStartStudy: (taskId: string) => void;
  onStartMastery: (chapterId: string) => void;
  onStartTest: (taskId: string) => void;
  onStartBaselineDiagnostic: () => void;
  onStartRevision: () => void;
};

export const BacklogBusterView: React.FC<Props> = ({ onStartStudy, onStartMastery, onStartTest, onStartBaselineDiagnostic, onStartRevision }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<any>(null);
  const [intake, setIntake] = useState<any>(null);
  const [chapters, setChapters] = useState<IntakeChapter[]>([]);
  const [plan, setPlan] = useState<ActivePlan | null>(null);
  const [intelligence, setIntelligence] = useState<any>(null);
  const [targetRank, setTargetRank] = useState('7000');
  const [targetScore, setTargetScore] = useState('620');
  const [examDate, setExamDate] = useState(DEFAULT_EXAM_DATE);
  const [syllabusCompletionDate, setSyllabusCompletionDate] = useState(DEFAULT_SYLLABUS_DATE);
  const [studyDayStartTime, setStudyDayStartTime] = useState('08:00');
  const [dailyHours, setDailyHours] = useState('8');
  const [currentState, setCurrentState] = useState('partial_syllabus');
  const [chapterFilter, setChapterFilter] = useState<Subject | 'All'>('All');
  const [showAllChapters, setShowAllChapters] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [statusResult, intakeResult, planResult, intelligenceResult] = await Promise.all([
        supabase.rpc('get_my_backlog_status'),
        supabase.rpc('get_my_backlog_intake'),
        supabase.rpc('get_my_active_backlog_plan'),
        supabase.rpc('get_my_backlog_learning_intelligence')
      ]);
      if (statusResult.error) throw statusResult.error;
      if (intakeResult.error) throw intakeResult.error;
      if (planResult.error) throw planResult.error;
      if (intelligenceResult.error && !/student_backlog_chapter_states|does not exist/i.test(intelligenceResult.error.message)) throw intelligenceResult.error;

      const loadedStatus = statusResult.data || {};
      const loadedIntake = intakeResult.data || {};
      setStatus(loadedStatus); setIntake(loadedIntake);
      setPlan(planResult.data || null);
      setIntelligence(intelligenceResult.data || null);
      const profile = loadedIntake.profile || loadedStatus.profile || {};
      if (profile.targetRank) setTargetRank(String(profile.targetRank));
      if (profile.targetScore) setTargetScore(String(profile.targetScore));
      if (profile.examDate) setExamDate(String(profile.examDate).slice(0, 10));
      const activePlanData = planResult.data?.planData || loadedStatus.activePlan?.planData || null;
      if (activePlanData?.syllabusCompletionDate) setSyllabusCompletionDate(String(activePlanData.syllabusCompletionDate).slice(0, 10));
      if (activePlanData?.studyDayStartTime) setStudyDayStartTime(String(activePlanData.studyDayStartTime));
      if (planResult.data?.dailyStudyHours || profile.dailyStudyHours) setDailyHours(String(planResult.data?.dailyStudyHours || profile.dailyStudyHours));
      if (profile.currentState) setCurrentState(profile.currentState);

      // Always rebuild the canonical NCERT catalogue from the current question-bank
      // catalogues, then merge saved student evidence into it. Older saved rows can
      // have blank names or stale empty bank_slugs; trusting them made the planner
      // display anonymous, permanently locked chapters even when questions existed.
      let resolvedChapters: IntakeChapter[];
      const canonicalChapters = await buildInitialChapterCatalogue();
      const savedRows: any[] = Array.isArray(loadedIntake.chapters) ? loadedIntake.chapters : [];
      const savedById = new Map(savedRows.map((row) => [String(row.id || ''), row]));
      const savedByName = new Map<string, any>();
      for (const row of savedRows) {
        const savedSubject = (row.learningSubject as Subject) || logicalSubjectFromChapterId(String(row.id || ''), String(row.bankSubject || ''));
        const savedName = normalize(String(row.name || row.chapterName || ''));
        if (savedName) savedByName.set(`${savedSubject}|${savedName}`, row);
      }
      const sourceLearning = new Map((intelligenceResult.data?.chapters || []).map((row: any) => [row.chapterId, row]));
      resolvedChapters = canonicalChapters.map((canonical) => {
        const saved: any = savedById.get(canonical.id) || savedByName.get(`${canonical.subject}|${normalize(canonical.name)}`) || {};
        const learned: any = sourceLearning.get(canonical.id);
        const savedSlugs = Array.isArray(saved.bankSlugs) ? saved.bankSlugs : [];
        const useFreshMapping = canonical.bankSlugs.length > 0;
        const bankSubject = useFreshMapping ? canonical.bankSubject : (saved.bankSubject || canonical.bankSubject);
        const bankSlugs = useFreshMapping ? canonical.bankSlugs : savedSlugs;
        return {
          ...canonical,
          state: saved.state || 'not_started',
          bankSubject,
          bankSlugs,
          questionCount: useFreshMapping ? canonical.questionCount : Number(saved.questionCount || 0),
          mastered: learned?.status === 'mastered' || Boolean(saved.masteredAt),
          diagnosticQuestions: learned?.diagnosticQuestions ?? saved.diagnosticQuestions ?? 0,
          diagnosticCorrect: learned?.diagnosticCorrect ?? saved.diagnosticCorrect ?? 0,
          diagnosticAccuracy: learned?.diagnosticAccuracy ?? saved.diagnosticAccuracy ?? null,
          questionsAttempted: learned?.attempted ?? saved.questionsAttempted ?? 0,
          correctAnswers: learned?.correct ?? saved.correctAnswers ?? 0,
          masteryEstimate: learned?.masteryEstimate ?? null,
          learningStatus: learned?.status || 'unmeasured',
          masteredAt: saved.masteredAt || null,
          masteryAccuracy: saved.masteryAccuracy ?? null
        } as IntakeChapter;
      });
      setChapters(resolvedChapters);

      // Repair old plans whose saved roadmap contains anonymous chapters or empty
      // bank slugs even though the live catalogue now has verified questions. This
      // is an in-place repair: completed task IDs, scores and mastery evidence are
      // handed to the planner so the student does not lose history or start over.
      let currentPlanData = planResult.data?.planData || loadedStatus.activePlan?.planData || null;
      let currentPlanTasks = Array.isArray(currentPlanData?.tasks) ? currentPlanData.tasks : [];
      const today = TODAY();
      const profileForPlan = loadedIntake.profile || loadedStatus.profile || {};
      const canonicalById = new Map(resolvedChapters.map((chapter) => [chapter.id, chapter]));
      const savedRoute = Array.isArray(currentPlanData?.chapterRoadmap) ? currentPlanData.chapterRoadmap : [];
      const isLegacyPlanV1 = Number(currentPlanData?.version || planResult.data?.planVersion || 0) === 1;
      const legacyCompletedTaskCount = currentPlanTasks.filter((task: any) => Boolean(task.completed)).length;
      const savedPlanNeedsRepair = isLegacyPlanV1 || savedRoute.some((row: any) => {
        const canonical = canonicalById.get(String(row.id));
        return Boolean(canonical && (!row.name || (canonical.bankSlugs.length > 0 && (!Array.isArray(row.bankSlugs) || row.bankSlugs.length === 0))));
      });
      const safeToMigrateLegacy = !isLegacyPlanV1 || legacyCompletedTaskCount === 0;
      if (savedPlanNeedsRepair && (currentPlanData?.version === 2 || isLegacyPlanV1) && safeToMigrateLegacy && profileForPlan?.baselineCompletedAt
          && resolvedChapters.some((chapter) => chapter.bankSlugs.length > 0)) {
        try {
          const chapterStates = resolvedChapters.map((chapter) => ({
            id: chapter.id, name: chapter.name, stream: chapter.stream, book: chapter.book,
            ncertChapter: chapter.ncertChapter, bankSubject: chapter.bankSubject,
            learningSubject: chapter.subject, bankSlugs: chapter.bankSlugs, state: chapter.state
          }));
          const { error: intakeRepairError } = await supabase.rpc('save_my_backlog_intake', {
            p_target_rank: Number(planResult.data?.targetRank || profileForPlan.targetRank || 7000),
            p_target_score: Number(planResult.data?.targetScore || profileForPlan.targetScore || 620),
            p_exam_date: String(planResult.data?.examDate || profileForPlan.examDate || DEFAULT_EXAM_DATE).slice(0,10),
            p_daily_study_hours: Number(planResult.data?.dailyStudyHours || currentPlanData.dailyStudyHours || profileForPlan.dailyStudyHours || 8),
            p_current_state: String(profileForPlan.currentState || 'partial_syllabus'),
            p_chapter_states: chapterStates
          });
          if (intakeRepairError) throw intakeRepairError;
          const repairedPlan = buildBacklogPlanV2({
            chapters: resolvedChapters,
            startDate: today,
            examDate: String(planResult.data?.examDate || profileForPlan.examDate || currentPlanData.examDate || DEFAULT_EXAM_DATE).slice(0,10),
            syllabusCompletionDate: String(currentPlanData.syllabusCompletionDate || DEFAULT_SYLLABUS_DATE).slice(0,10),
            dailyStudyHours: Number(planResult.data?.dailyStudyHours || currentPlanData.dailyStudyHours || profileForPlan.dailyStudyHours || 8),
            studyDayStartTime: String(currentPlanData.studyDayStartTime || '08:00'),
            targetRank: Number(planResult.data?.targetRank || profileForPlan.targetRank || currentPlanData.targetRank || 7000),
            targetScore: Number(planResult.data?.targetScore || profileForPlan.targetScore || currentPlanData.targetScore || 620),
            completedChapterIds: (intelligenceResult.data?.chapters || []).filter((row: any) => row.status === 'mastered').map((row: any) => row.chapterId),
            existingTasks: currentPlanTasks
          });
          const migratedPlan = isLegacyPlanV1 ? {
            ...repairedPlan,
            legacyMigration: {
              fromVersion: 1,
              migratedAt: new Date().toISOString(),
              previousTaskCount: currentPlanTasks.length,
              previousCompletedTaskCount: legacyCompletedTaskCount,
              previousPlanFeasibility: currentPlanData?.feasibility || 'unknown',
              note: 'The legacy plan had no completed tasks. Its schedule was replaced in place; baseline and question/test history remain in their original records.'
            }
          } : repairedPlan;
          const { error: planRepairError } = await supabase.rpc('update_my_active_backlog_plan', { p_plan_data: migratedPlan });
          if (planRepairError) throw planRepairError;
          currentPlanData = migratedPlan;
          currentPlanTasks = migratedPlan.tasks;
          setPlan({ ...planResult.data, planVersion: 2, planData: migratedPlan } as ActivePlan);
          setIntake({ ...loadedIntake, profile: { ...profileForPlan, dailyStudyHours: migratedPlan.dailyStudyHours }, chapters: resolvedChapters });
          const { data: refreshedIntelligence, error: intelligenceRefreshError } = await supabase.rpc('get_my_backlog_learning_intelligence');
          if (!intelligenceRefreshError && refreshedIntelligence) setIntelligence(refreshedIntelligence);
          console.info('[ZALE] Migrated the legacy plan and rebuilt the weekly programme in place.');
        } catch (repairError: any) {
          const message = repairError?.message || 'Unknown migration error';
          console.warn('[ZALE] Automatic plan migration was not saved:', message);
          setError(`Your existing preparation plan could not be upgraded automatically: ${message}. Your previous plan and learning history have not been deleted.`);
        }
      }

      // Rebase only open work when a student has fallen behind. Completed task IDs
      // and their evidence are passed through unchanged; the plan record itself is
      // updated in place so it does not create a competing programme.
      const hasOverdueWork = currentPlanData?.scheduleVersion === 3 && currentPlanTasks.some((task: any) =>
        !task.completed && task.date < today && ['study', 'chapter_mastery', 'chapter_test', 'part_test'].includes(task.type)
      );
      if (hasOverdueWork && currentPlanData?.version === 2 && profile?.baselineCompletedAt) {
        const completedChapterIds = (intelligenceResult.data?.chapters || [])
          .filter((row: any) => row.status === 'mastered').map((row: any) => row.chapterId);
        const recalibrated = buildBacklogPlanV2({
          chapters: resolvedChapters,
          startDate: today,
          examDate: String(profile.examDate || planResult.data?.examDate || DEFAULT_EXAM_DATE).slice(0, 10),
          syllabusCompletionDate: String(currentPlanData.syllabusCompletionDate || DEFAULT_SYLLABUS_DATE).slice(0, 10),
          dailyStudyHours: Number(profile.dailyStudyHours || planResult.data?.dailyStudyHours || 8),
          studyDayStartTime: String(currentPlanData.studyDayStartTime || '08:00'),
          targetRank: Number(profile.targetRank || planResult.data?.targetRank || 7000),
          targetScore: Number(profile.targetScore || planResult.data?.targetScore || 620),
          completedChapterIds,
          existingTasks: currentPlanTasks
        });
        const { error: recalibrationError } = await supabase.rpc('update_my_active_backlog_plan', { p_plan_data: recalibrated });
        if (recalibrationError) {
          console.warn('[ZALE] Automatic schedule recalibration was not saved:', recalibrationError.message);
        } else {
          const nextPlan = { ...planResult.data, planData: recalibrated };
          setPlan(nextPlan as ActivePlan);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Could not load your learning plan.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const baseline = status?.baseline || null;
  const baselineComplete = Boolean(status?.baselineComplete || intake?.profile?.baselineCompletedAt);
  const setupComplete = Boolean(status?.setupComplete && Array.isArray(intake?.chapters) && intake.chapters.length);
  const activePlanData = plan?.planData || null;
  const tasks: PlanTask[] = activePlanData?.tasks || [];
  const canonicalById = new Map<string, IntakeChapter>(chapters.map((chapter): [string, IntakeChapter] => [chapter.id, chapter]));
  const savedRoadmap: any[] = activePlanData?.chapterRoadmap || [];
  const needsPlanRepair = Number(activePlanData?.version || plan?.planVersion || 0) === 1 || savedRoadmap.some((row: any) => {
    const canonical = canonicalById.get(String(row.id));
    return Boolean(canonical && (!row.name || (canonical.bankSlugs.length > 0 && (!Array.isArray(row.bankSlugs) || row.bankSlugs.length === 0))));
  });
  const roadmap: any[] = savedRoadmap.map((row: any) => {
    const canonical = canonicalById.get(String(row.id));
    return canonical ? {
      ...row,
      name: row.name || canonical.name,
      stream: row.stream || canonical.stream,
      learningSubject: row.learningSubject || canonical.subject,
      book: row.book || canonical.book,
      ncertChapter: row.ncertChapter || canonical.ncertChapter,
      bankSubject: row.bankSubject || canonical.bankSubject,
      bankSlugs: Array.isArray(row.bankSlugs) && row.bankSlugs.length ? row.bankSlugs : canonical.bankSlugs
    } : row;
  });
  const today = TODAY();
  const dueTasks = tasks.filter((task) => !task.completed && task.date <= today);
  const nextChapter = intelligence?.nextRecommendedChapter;
  const summary = intelligence?.summary || {};
  const masteredCount = Number(summary.masteredChapters || 0);
  const totalChapterCount = Number(summary.totalChapters || roadmap.length || 0);
  const mappedCount = chapters.filter((chapter) => chapter.bankSlugs.length > 0).length;
  const unmappedCount = chapters.length - mappedCount;
  const masteredChapterIds = (intelligence?.chapters || []).filter((row: any) => row.status === 'mastered').map((row: any) => row.chapterId);
  const planPreview = useMemo(() => buildBacklogPlanV2({
    chapters, startDate: today, examDate, syllabusCompletionDate,
    dailyStudyHours: Number(dailyHours), studyDayStartTime,
    targetRank: Number(targetRank), targetScore: Number(targetScore), completedChapterIds: masteredChapterIds
  }), [chapters, today, examDate, syllabusCompletionDate, dailyHours, studyDayStartTime, targetRank, targetScore, intelligence]);
  const filteredChapters = useMemo(() => chapters.filter((chapter) => chapterFilter === 'All' || chapter.subject === chapterFilter), [chapters, chapterFilter]);
  const shownChapters = showAllChapters ? filteredChapters : filteredChapters.slice(0, 18);

  const updateChapterState = (id: string, value: IntakeChapter['state']) => {
    setChapters((previous) => previous.map((chapter) => chapter.id === id ? { ...chapter, state: value } : chapter));
  };

  const saveIntake = async () => {
    setSaving(true); setError('');
    try {
      const chapterStates = chapters.map((chapter) => ({
        id: chapter.id,
        name: chapter.name,
        stream: chapter.stream,
        book: chapter.book,
        ncertChapter: chapter.ncertChapter,
        bankSubject: chapter.bankSubject,
        learningSubject: chapter.subject,
        bankSlugs: chapter.bankSlugs,
        state: chapter.state
      }));
      const { error: saveError } = await supabase.rpc('save_my_backlog_intake', {
        p_target_rank: Number(targetRank),
        p_target_score: Number(targetScore),
        p_exam_date: examDate,
        p_daily_study_hours: Number(dailyHours),
        p_current_state: currentState,
        p_chapter_states: chapterStates
      });
      if (saveError) throw saveError;
      await load();
    } catch (err: any) {
      setError(err?.message || 'Could not save your preparation baseline.');
    } finally { setSaving(false); }
  };

  const persistCanonicalIntake = async () => {
    const chapterStates = chapters.map((chapter) => ({
      id: chapter.id, name: chapter.name, stream: chapter.stream, book: chapter.book,
      ncertChapter: chapter.ncertChapter, bankSubject: chapter.bankSubject,
      learningSubject: chapter.subject, bankSlugs: chapter.bankSlugs, state: chapter.state
    }));
    const { error: saveError } = await supabase.rpc('save_my_backlog_intake', {
      p_target_rank: Number(targetRank), p_target_score: Number(targetScore),
      p_exam_date: examDate, p_daily_study_hours: Number(dailyHours),
      p_current_state: currentState, p_chapter_states: chapterStates
    });
    if (saveError) throw saveError;
  };

  const repairAndRebuildPlan = async () => {
    setSaving(true); setError('');
    try {
      if (Number(activePlanData?.version || plan?.planVersion || 0) === 1 && tasks.some((task:any) => task.completed)) {
        throw new Error('This older plan contains completed tasks. Automatic migration is paused to protect that history; contact support before rebuilding it.');
      }
      if (mappedCount === 0) throw new Error('The question-bank catalogue returned no verified chapter links. Your existing plan has not been changed. Refresh the page and check the database question-bank catalogues before rebuilding.');
      await persistCanonicalIntake();
      if (plan?.id && activePlanData) {
        const completedChapterIds = (intelligence?.chapters || [])
          .filter((row: any) => row.status === 'mastered').map((row: any) => row.chapterId);
        const repaired = buildBacklogPlanV2({
          chapters, startDate: today, examDate: String(plan.examDate || examDate).slice(0,10),
          syllabusCompletionDate: String(activePlanData.syllabusCompletionDate || syllabusCompletionDate).slice(0,10),
          dailyStudyHours: Number(plan.dailyStudyHours || dailyHours),
          studyDayStartTime: String(activePlanData.studyDayStartTime || studyDayStartTime),
          targetRank: Number(plan.targetRank || targetRank), targetScore: Number(plan.targetScore || targetScore),
          completedChapterIds, existingTasks: tasks
        });
        const { error: updateError } = await supabase.rpc('update_my_active_backlog_plan', { p_plan_data: repaired });
        if (updateError) throw updateError;
      }
      await load();
    } catch (err: any) {
      setError(err?.message || 'Could not repair your NCERT chapter map.');
    } finally { setSaving(false); }
  };

  const generatePlan = async () => {
    setSaving(true); setError('');
    try {
      const planData = planPreview;
      if (!planData.schedule.fitsSyllabusDeadline) {
        const pressure = (['Physics','Chemistry','Botany','Zoology'] as const).filter((subject) => planData.schedule.estimatedDemandHours[subject] > planData.schedule.subjectCapacityHours[subject]);
        throw new Error(`Your ${syllabusCompletionDate} syllabus-finish target is too tight for the current ${dailyHours}-hour day. ${pressure.join(', ')} need more time than the available study capacity. Increase daily study time or move the syllabus deadline; Zenneet will not create a schedule that pretends this workload fits.`);
      }
      if (!planData.chapterRoadmap.length || !planData.tasks.length) {
        throw new Error('No chapters have a verified question-bank mapping yet. Zenneet cannot create an executable study plan until the chapter mapping is available.');
      }
      // Persist canonical chapter names and freshly verified bank mappings before
      // saving a plan, so server-side quiz RPCs use the same chapter map.
      await persistCanonicalIntake();
      const { data, error: saveError } = await supabase.rpc('save_my_backlog_plan', {
        p_target_rank: Number(targetRank),
        p_target_score: Number(targetScore),
        p_exam_date: examDate,
        p_daily_study_hours: Number(dailyHours),
        p_current_score: (baseline?.estimatedScore720 ?? intake?.profile?.baselineScore) == null
          ? null
          : Number(baseline?.estimatedScore720 ?? intake?.profile?.baselineScore),
        p_plan_data: planData
      });
      if (saveError) throw saveError;
      if (!data?.id) throw new Error('The database saved no plan identifier; activation was not attempted.');
      const { error: activateError } = await supabase.rpc('activate_my_backlog_plan', { p_plan_id: data.id });
      if (activateError) throw activateError;
      await load();
    } catch (err: any) {
      setError(err?.message || 'Could not generate and activate the NCERT route.');
    } finally { setSaving(false); }
  };

  const refreshEvidence = async () => { await load(); };
  const beginStudyBlock = (taskId: string) => {
    const confirmed = window.confirm('Have you completed the assigned NCERT reading and a closed-book recall of the chapter? The next screen starts a fresh, graded question block.');
    if (confirmed) onStartStudy(taskId);
  };
  const startPlannerTask = (task: Pick<PlanTask, 'id' | 'type' | 'chapterId'>) => {
    if (task.type === 'study') beginStudyBlock(task.id);
    else if (task.type === 'chapter_mastery' && task.chapterId) onStartMastery(task.chapterId);
    else if (['chapter_test','part_test','full_mock'].includes(task.type)) onStartTest(task.id);
  };

  if (loading) return <div className="mx-auto flex max-w-5xl items-center justify-center py-28 text-sm font-semibold text-slate-500"><Loader2 className="mr-2 h-4 w-4 animate-spin"/>Loading your learning intelligence…</div>;

  return <div className="mx-auto max-w-7xl space-y-5 px-4 pb-10 sm:px-6">
    <section className="overflow-hidden rounded-[28px] bg-slate-950 p-6 text-white sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[.2em] text-lime-300"><Flame className="h-4 w-4"/> Zenneet Preparation System</div>
          <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">My preparation plan<span className="text-lime-400">.</span></h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-300">Your personal NEET roadmap. Zenneet turns your current level and NCERT coverage into daily learning missions, verified practice and chapter mastery checks.</p>
        </div>
        <button onClick={refreshEvidence} className="rounded-xl border border-white/20 px-3 py-2 text-xs font-bold text-white hover:bg-white/10"><RefreshCw className="mr-1 inline h-3.5 w-3.5"/> Refresh evidence</button>
      </div>
      <div className="mt-6 grid gap-3 sm:grid-cols-4">
        <DarkMetric label="Baseline" value={baselineComplete ? `${safeBaseline(baseline?.estimatedScore720 ?? intake?.profile?.baselineScore)}/720` : 'Pending'}/>
        <DarkMetric label="Question-ready chapters" value={`${mappedCount}/${chapters.length}`}/>
        <DarkMetric label="Mastered chapters" value={`${masteredCount}/${totalChapterCount || '—'}`}/>
        <DarkMetric label="Due learning tasks" value={String(dueTasks.length)}/>
      </div>
    </section>

    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs leading-5 text-rose-800">{error}</div>}

    {!setupComplete ? <section className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex items-start gap-3"><BookOpen className="mt-1 h-5 w-5 text-lime-700"/><div><h2 className="text-xl font-black text-slate-950">Step 1 · Record your actual starting point</h2><p className="mt-1 max-w-3xl text-xs leading-5 text-slate-500">This is preparation intake, not mastery. Your self-reported chapter status is saved separately from diagnostic and graded performance evidence.</p></div></div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Target AIR"><input className={inputClass} type="number" min="1" max="1000000" value={targetRank} onChange={(event)=>setTargetRank(event.target.value)}/></Field>
        <Field label="Target score / 720"><input className={inputClass} type="number" min="0" max="720" value={targetScore} onChange={(event)=>setTargetScore(event.target.value)}/></Field>
        <Field label="Target exam date"><input className={inputClass} type="date" min={today} value={examDate} onChange={(event)=>setExamDate(event.target.value)}/></Field>
        <Field label="Finish syllabus by"><input className={inputClass} type="date" min={today} max={examDate} value={syllabusCompletionDate} onChange={(event)=>setSyllabusCompletionDate(event.target.value)}/></Field>
        <Field label="Daily study start time"><input className={inputClass} type="time" value={studyDayStartTime} onChange={(event)=>setStudyDayStartTime(event.target.value)}/></Field>
        <Field label="Realistic daily study hours"><input className={inputClass} type="number" min="1" max="16" step="0.5" value={dailyHours} onChange={(event)=>setDailyHours(event.target.value)}/></Field>
        <Field label="Current preparation state"><select className={inputClass} value={currentState} onChange={(event)=>setCurrentState(event.target.value)}><option value="starting_fresh">Starting fresh</option><option value="returning_after_break">Returning after a break</option><option value="partial_syllabus">Partial syllabus completed</option><option value="first_pass_done">First pass completed</option></select></Field>
      </div>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-3"><div><h3 className="text-sm font-black text-slate-900">Chapter coverage · current Zenneet syllabus catalogue</h3><p className="mt-1 text-[11px] text-slate-500">Question-bank mapping is matched by chapter name within the subject. Unmapped chapters remain visible and are not marked complete.</p></div><div className="flex flex-wrap gap-2">{(['All', ...SUBJECT_ORDER] as const).map((subject)=><button key={subject} onClick={()=>setChapterFilter(subject)} className={`rounded-full px-3 py-2 text-[10px] font-black ${chapterFilter===subject?'bg-slate-950 text-white':'bg-slate-100 text-slate-600'}`}>{subject}</button>)}</div></div>
      <div className="mt-4 space-y-2">
        {shownChapters.map((chapter)=> <div key={chapter.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-100 p-3">
          <div className="min-w-0 flex-1"><div className="text-xs font-bold text-slate-900">{chapter.name}</div><div className="mt-1 text-[10px] text-slate-500">Class {chapter.classLevel} · {chapter.subject} · {chapter.bankSlugs.length ? `${chapter.questionCount} catalogue questions mapped` : 'No verified chapter mapping found'}</div></div>
          {!chapter.bankSlugs.length && <span className="rounded-full bg-amber-50 px-2 py-1 text-[9px] font-bold text-amber-800">Unmapped</span>}
          <select aria-label={`Coverage for ${chapter.name}`} value={chapter.state} onChange={(event)=>updateChapterState(chapter.id,event.target.value as IntakeChapter['state'])} className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-[10px] font-semibold text-slate-700"><option value="not_started">Not started</option><option value="read_once">Read once</option><option value="revised">Revised</option><option value="confident">Self-reported confident</option></select>
        </div>)}
      </div>
      {filteredChapters.length>18 && <button onClick={()=>setShowAllChapters(!showAllChapters)} className="mt-3 text-xs font-bold text-lime-800">{showAllChapters?'Show fewer chapters':'Show all chapters'}</button>}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4"><p className="max-w-2xl text-[10px] leading-4 text-slate-500">{unmappedCount} chapters currently have no exact mapping. The app will not invent practice questions or mastery for them. The current syllabus catalogue should be rechecked against the official exam-year bulletin.</p><button disabled={saving || !targetRank || !targetScore || !examDate || !syllabusCompletionDate || syllabusCompletionDate > examDate || !dailyHours} onClick={saveIntake} className="rounded-xl bg-slate-950 px-5 py-3 text-xs font-black text-white disabled:opacity-40">{saving?<Loader2 className="inline h-4 w-4 animate-spin"/>:'Save intake and continue'} <ArrowRight className="ml-1 inline h-4 w-4"/></button></div>
    </section> : !baselineComplete ? <section className="rounded-[24px] border border-indigo-100 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex items-start gap-3"><Target className="mt-1 h-5 w-5 text-indigo-700"/><div><h2 className="text-xl font-black text-slate-950">Step 2 · Establish your baseline</h2><p className="mt-1 max-w-3xl text-xs leading-5 text-slate-500">A balanced 60-question diagnostic selects 15 questions from each NEET subject. It uses the secure CBT scoring path. Its raw score is scaled to a /720 planning index and labelled low-confidence; it is not a full mock, mastery certificate or rank predictor.</p></div></div>
      <div className="mt-5 grid gap-3 sm:grid-cols-4">{['Physics · 15','Chemistry · 15','Botany · 15','Zoology · 15'].map((label)=><div key={label} className="rounded-xl bg-slate-50 p-4 text-center text-xs font-black text-slate-800">{label}</div>)}</div>
      <button onClick={onStartBaselineDiagnostic} className="mt-5 rounded-xl bg-indigo-700 px-5 py-3 text-xs font-black text-white hover:bg-indigo-800">Start 60-question baseline <ArrowRight className="ml-1 inline h-4 w-4"/></button>
    </section> : !plan ? <section className="rounded-[24px] border border-emerald-100 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex items-start gap-3"><ShieldCheck className="mt-1 h-5 w-5 text-emerald-700"/><div><h2 className="text-xl font-black text-slate-950">Step 3 · Build your NCERT recovery route</h2><p className="mt-1 max-w-3xl text-xs leading-5 text-slate-500">The route is created from the saved chapter intake and actual question-bank mappings. Each mapped chapter gets an NCERT study block followed by a server-scored mastery gate. Chapters without mapped answer-keyed practice stay out of the executable route.</p></div></div>
      <div className="mt-5 grid gap-3 sm:grid-cols-3"><LightMetric label="Mapped chapters" value={String(mappedCount)}/><LightMetric label="Unmapped chapters" value={String(unmappedCount)}/><LightMetric label="Diagnostic baseline" value={`${safeBaseline(baseline?.estimatedScore720 ?? intake?.profile?.baselineScore)}/720`}/></div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3"><LightMetric label="Estimated core hours" value={`${planPreview.schedule.estimatedCoreHours}h`}/><LightMetric label="Days to syllabus deadline" value={String(planPreview.schedule.daysUntilSyllabusDeadline)}/><LightMetric label="Daily time per subject" value={`${planPreview.schedule.perSubjectDailyHours}h`}/></div>
      <div className="mt-3 grid gap-2 sm:grid-cols-4">{(['Physics','Chemistry','Botany','Zoology'] as const).map((subject)=><div key={subject} className="rounded-xl bg-slate-50 p-3"><div className="text-[10px] font-black text-slate-700">{subject}</div><div className="mt-1 text-xs font-bold text-slate-900">{planPreview.schedule.subjectSlots[subject].start}–{planPreview.schedule.subjectSlots[subject].end}</div><div className="mt-1 text-[9px] text-slate-500">{planPreview.schedule.estimatedDemandHours[subject]}h estimated workload</div></div>)}</div>
      <p className="mt-3 text-[11px] leading-5 text-slate-600">Zenneet runs four independent NCERT lanes. Each weekday contains one mission per subject; Sunday is reserved for cumulative testing, mistake review and recovery. Workload estimates use chapter complexity, available question coverage and performance evidence, with a 25% buffer.</p>
      {!planPreview.schedule.fitsSyllabusDeadline && <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-[11px] leading-5 text-amber-900">Your syllabus-finish target is not feasible with the selected daily hours. Increase available time or move the syllabus deadline. Zenneet will not pretend the workload fits.</p>}
      <button disabled={saving || !mappedCount || !planPreview.schedule.fitsSyllabusDeadline || syllabusCompletionDate > examDate} onClick={generatePlan} className="mt-5 rounded-xl bg-emerald-700 px-5 py-3 text-xs font-black text-white hover:bg-emerald-800 disabled:opacity-40">{saving?<Loader2 className="inline h-4 w-4 animate-spin"/>:'Generate and activate my plan'} <ArrowRight className="ml-1 inline h-4 w-4"/></button>
      {unmappedCount>0 && <p className="mt-3 text-[10px] leading-4 text-amber-800">Note: {unmappedCount} chapters are retained in your intake but not placed in the route because their question-bank mapping could not be verified. This is a coverage gap, not a mastery result.</p>}
    </section> : <>
      <PreparationRoadmap
        tasks={tasks}
        today={today}
        examDate={String(plan.examDate || examDate).slice(0,10)}
        syllabusCompletionDate={String(activePlanData.syllabusCompletionDate || syllabusCompletionDate).slice(0,10)}
        onStart={startPlannerTask}
      />

      {needsPlanRepair && <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
        <div className="min-w-0"><div className="text-xs font-black text-amber-950">Your chapter map needs repair</div><p className="mt-1 max-w-3xl text-[11px] leading-5 text-amber-900">Your saved plan was built from an incomplete chapter map. Zenneet has now matched the canonical NCERT chapter list against the live question-bank catalogue. Rebuild the plan so the weekly missions and question links use the corrected mapping. Existing completed test records are preserved.</p></div>
        <button disabled={saving} onClick={repairAndRebuildPlan} className="shrink-0 rounded-xl bg-amber-900 px-4 py-2.5 text-[10px] font-black text-white disabled:opacity-50">{saving?'Repairing…':'Repair my chapter map'}</button>
      </section>}

      <section className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><div className="text-[10px] font-black uppercase tracking-[.16em] text-lime-700">Active NCERT route · version {plan.planVersion}</div><h2 className="mt-1 text-xl font-black text-slate-950">Your next chapter is evidence-led.</h2></div><span className={`rounded-full px-3 py-1 text-[10px] font-black ${plan.status==='completed'?'bg-emerald-100 text-emerald-800':'bg-lime-100 text-lime-900'}`}>{plan.status}</span></div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4"><LightMetric label="Target AIR" value={Number(plan.targetRank).toLocaleString('en-IN')}/><LightMetric label="Target score" value={`${plan.targetScore}/720`}/><LightMetric label="Daily time" value={`${plan.dailyStudyHours}h`}/><LightMetric label="Exam date" value={String(plan.examDate).slice(0,10)}/></div>
          {nextChapter && <div className="mt-4 rounded-2xl border border-lime-200 bg-lime-50 p-4"><div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-lime-900"><Activity className="h-4 w-4"/> Live learning recommendation</div><div className="mt-2 text-base font-black text-slate-950">{nextChapter.chapterName}</div><div className="mt-1 text-xs text-slate-600">{nextChapter.stream} · {nextChapter.book} · Chapter {nextChapter.ncertChapter}</div><p className="mt-2 text-[11px] leading-5 text-slate-700">{recommendationReason(nextChapter.reason)}</p></div>}
          <div className="mt-4"><div className="flex items-center justify-between text-xs"><span className="font-bold text-slate-700">Verified mastery gates passed</span><span className="font-black text-slate-900">{masteredCount}/{totalChapterCount}</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{width:`${Number(summary.masteryCoveragePercent||0)}%`}}/></div><p className="mt-2 text-[10px] text-slate-500">Mastery coverage: {Number(summary.masteryCoveragePercent||0)}%. The mastery estimate is a transparent heuristic; the separate server-side mastery gate controls progression.</p></div>
        </div>
        <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-sky-700"/><h3 className="text-sm font-black text-slate-950">Execution now</h3></div><div className="mt-3 text-2xl font-black text-slate-950">{dueTasks.length}</div><p className="text-[10px] text-slate-500">open tasks due or overdue</p><div className="mt-3 space-y-2">{dueTasks.slice(0,4).map((task)=><div key={task.id} className="rounded-xl bg-slate-50 p-2.5"><div className="text-[10px] font-bold text-slate-900">{task.title}</div><div className="mt-1 text-[9px] text-slate-500">Due {task.date}</div></div>)}{!dueTasks.length&&<p className="text-xs text-slate-500">No due tasks. The next scheduled block is visible below.</p>}</div><button onClick={onStartRevision} className="mt-4 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">Open mistake revision</button></div>
      </section>

      <section className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-black text-slate-950">Chapter-by-chapter progression</h2><p className="mt-1 text-xs text-slate-500">Each mapped chapter follows NCERT order. A study session and a separate mastery assessment are required.</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-[10px] font-bold text-slate-600">{roadmap.length} chapters in route</span></div>
        <div className="mt-4 space-y-2">{roadmap.map((chapter:any,index:number)=>{
          const chapterTasks = tasks.filter((task)=>task.chapterId===chapter.id);
          const studyTasks = chapterTasks.filter((task)=>task.type==='study').sort((a,b)=>Number(a.blockNumber||0)-Number(b.blockNumber||0));
          const nextStudy = studyTasks.find((task)=>!task.completed);
          const masteryTask = chapterTasks.find((task)=>task.type==='chapter_mastery');
          const learning = intelligence?.chapters?.find((row:any)=>row.chapterId===chapter.id);
          const laneNext = (intelligence?.nextRecommendedChapters || []).find((row:any)=>row.chapterId===chapter.id) || (nextChapter?.chapterId===chapter.id ? nextChapter : null);
          const isCurrent = Boolean(laneNext);
          const mastered = Boolean(chapter.completed || learning?.status==='mastered');
          const masteryReady = studyTasks.length>0 && studyTasks.every((task)=>Boolean(task.completed));
          const evidenceStatus = learning?.status || 'unmeasured';
          return <div key={chapter.id} className={`rounded-2xl border p-3 ${mastered?'border-emerald-100 bg-emerald-50/40':isCurrent?'border-lime-200 bg-lime-50/30':'border-slate-100 bg-white'}`}>
            <div className="flex flex-wrap items-center gap-3"><div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[10px] font-black text-slate-600">{index+1}</div><div className="min-w-0 flex-1"><div className="text-xs font-black text-slate-900">{chapter.name}</div><div className="mt-1 text-[10px] text-slate-500">{chapter.stream} · {chapter.book} · {chapter.bankSlugs?.length||0} linked bank slug(s)</div></div><span className={`rounded-full px-2.5 py-1 text-[9px] font-black ${mastered?'bg-emerald-100 text-emerald-800':isCurrent?'bg-lime-100 text-lime-900':'bg-slate-100 text-slate-600'}`}>{mastered?'Mastered':isCurrent?'Current chapter':'Locked by sequence'}</span></div>
            <div className="mt-3 flex flex-wrap gap-2 pl-11">{nextStudy && <button disabled={nextStudy.date>today || !isCurrent} onClick={()=>beginStudyBlock(nextStudy.id)} className="rounded-lg bg-slate-950 px-3 py-2 text-[10px] font-black text-white disabled:cursor-not-allowed disabled:opacity-40">{`Start block ${nextStudy.blockNumber || 1} · ${nextStudy.questionTarget} questions`}</button>}{masteryTask && <button disabled={mastered || !masteryReady || !isCurrent} onClick={()=>onStartMastery(chapter.id)} className="rounded-lg border border-lime-300 bg-white px-3 py-2 text-[10px] font-black text-lime-900 disabled:cursor-not-allowed disabled:opacity-40">{mastered?'Mastery gate passed':masteryReady?'Take mastery check':`${studyTasks.filter((task)=>task.completed).length}/${studyTasks.length} study blocks recorded`}</button>}{!chapter.bankSlugs?.length && <span className="text-[10px] text-amber-800">No verified question-bank mapping</span>}</div>
            <div className="mt-2 pl-11 text-[10px] text-slate-500">{studyTasks.length ? `${studyTasks.filter((task)=>task.completed).length}/${studyTasks.length} NCERT practice blocks recorded · ${nextStudy ? `next: ${nextStudy.questionTarget} questions, ${nextStudy.hours}h, ${nextStudy.date}` : 'all study blocks complete'}` : 'No executable study block'} {masteryTask?.completed?'· Mastery assessment passed.':''}{learning?.masteryEstimate != null ? ` · Evidence ${Number(learning.masteryEstimate).toFixed(1)}% · ${learning.attempted || 0} graded attempts · ${evidenceStatus.replace(/_/g, ' ')}` : ' · Not enough scored evidence yet'}</div>
          </div>;
        })}</div>
      </section>

      {tasks.some((task) => ['chapter_test','part_test','full_mock'].includes(task.type)) && <section className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-black text-slate-950">Scheduled assessments</h2>
        <p className="mt-1 text-xs text-slate-500">These tests are created from the exact plan task in Supabase. A completed test is linked back to its originating task after secure scoring.</p>
        <div className="mt-4 space-y-2">{tasks.filter((task)=>['chapter_test','part_test','full_mock'].includes(task.type)).map((task)=><div key={task.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-100 p-3"><div className="min-w-0 flex-1"><div className="text-xs font-black text-slate-900">{task.title}</div><div className="mt-1 text-[10px] text-slate-500">{task.date} · {task.questionTarget} questions · {task.durationMinutes || 60} minutes</div></div><button disabled={Boolean(task.completed) || task.date>today} onClick={()=>onStartTest(task.id)} className="rounded-lg bg-slate-950 px-3 py-2 text-[10px] font-black text-white disabled:opacity-40">{task.completed?'Submitted':'Start test'}</button></div>)}</div>
      </section>}

      <section className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center gap-2"><LockKeyhole className="h-4 w-4 text-indigo-700"/><h2 className="text-sm font-black text-slate-950">What the intelligence score means</h2></div><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{[['Diagnostic evidence','20%'],['Practice accuracy','45%'],['Confidence','15%'],['Practice volume','10%'],['Recency','10%']].map(([label,weight])=><div key={label} className="rounded-xl bg-slate-50 p-3"><div className="text-lg font-black text-slate-900">{weight}</div><div className="mt-1 text-[10px] text-slate-500">{label}</div></div>)}</div><p className="mt-3 text-[10px] leading-5 text-slate-500">The live ZALE rules engine updates estimates from scored records. An estimate of 75% or above means “ready for mastery check,” not mastered; only the server-side chapter assessment sets the mastered state. This is a progress heuristic, not an exam-score or rank prediction.</p></section>
    </>}
    <p className="px-1 text-[10px] leading-4 text-slate-400">Each subject advances independently through its NCERT sequence. When work falls overdue, Zenneet keeps completed evidence and recalculates the remaining programme against your syllabus deadline; the 25% recovery buffer is protected where possible.</p>
  </div>;
};

function recommendationReason(reason: string): string {
  switch (reason) {
    case 'start_with_foundation': return 'No diagnostic or practice evidence is recorded for this chapter yet. Start with the NCERT foundation block.';
    case 'rebuild_concepts': return 'Your confidence signal is low. Rebuild the concepts from NCERT before increasing question difficulty.';
    case 'targeted_practice': return 'Recent graded accuracy is below the practice threshold. Focus on worked examples and targeted questions.';
    default: return 'Complete the scheduled NCERT learning block, then demonstrate recall through the mastery check.';
  }
}
function Field({label,children}:{label:string;children:React.ReactNode}){return <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500">{label}{children}</label>;}
function DarkMetric({label,value}:{label:string;value:string}){return <div className="rounded-2xl bg-white/10 p-3"><div className="text-xl font-black text-white">{value}</div><div className="mt-1 text-[9px] font-bold uppercase tracking-wider text-slate-300">{label}</div></div>;}
function LightMetric({label,value}:{label:string;value:string}){return <div className="rounded-xl bg-slate-50 p-3"><div className="text-lg font-black text-slate-950">{value}</div><div className="mt-1 text-[9px] font-bold uppercase tracking-wider text-slate-500">{label}</div></div>;}
