/**
 * Zenneet Command Centre
 * The homepage is the student's daily execution surface, not a feature directory.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity, ArrowRight, BellRing, BookOpen, Brain, CalendarCheck, CheckCircle2,
  ChevronRight, Clock3, Flame, GraduationCap, ListChecks, Loader2, RefreshCw,
  Sparkles, Target, Timer, Trophy, Zap
} from 'lucide-react';
import { MellowMentor, type MellowExpression } from './MellowMentor';
import { supabase } from '../lib/supabase';
import { getSavedTestHistory } from '../services/questionBankService';
import type { CbtTestSession, Subject } from '../types';
import { buildBacklogPlanV2, type BacklogChapterInput } from '../services/backlogPlanBuilder';
import { fetchChapterPracticeCatalog, type QuizSubject } from '../services/chapterQuizService';

type PlanTask = {
  id: string;
  type: 'study' | 'chapter_mastery' | 'chapter_test' | 'part_test' | 'full_mock' | string;
  title: string;
  date: string;
  chapterId?: string;
  chapterSlugs?: string[];
  questionTarget?: number;
  durationMinutes?: number;
  hours?: number;
  blockNumber?: number;
  learningSubject?: string;
  scheduledStartTime?: string;
  scheduledEndTime?: string;
  weekly?: boolean;
  assessmentKind?: string;
  completed?: boolean;
  completedAt?: string | null;
  accuracy?: number;
  score?: number;
};

type DashboardProps = {
  studentName?: string;
  onNavigateToCreateTest: () => void;
  onNavigateToBacklog: () => void;
  onNavigateToQuiz: (subject?: string) => void;
  onNavigateToRevision: () => void;
  onNavigateToSyllabus: () => void;
  onNavigateToInsights: () => void;
  onStartStudy: (taskId: string) => void;
  onStartMastery: (chapterId: string) => void;
  onStartTest: (taskId: string) => void;
  onStartBaselineDiagnostic: () => void;
};

const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const fmtDate = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const greeting = () => {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};
const relativeDue = (date: string, today: string) => {
  if (date < today) {
    const days = Math.max(1, Math.floor((new Date(`${today}T12:00:00`).getTime() - new Date(`${date}T12:00:00`).getTime()) / 86400000));
    return `${days} day${days === 1 ? '' : 's'} overdue`;
  }
  return date === today ? 'Due today' : `Due ${fmtDate(date)}`;
};
const cleanTitle = (task: PlanTask) => {
  const prefix = 'NCERT reading + targeted practice: ';
  return task.title.startsWith(prefix) ? task.title.slice(prefix.length) : task.title;
};

export const Dashboard: React.FC<DashboardProps> = ({
  studentName,
  onNavigateToCreateTest,
  onNavigateToBacklog,
  onNavigateToQuiz,
  onNavigateToRevision,
  onNavigateToSyllabus,
  onNavigateToInsights,
  onStartStudy,
  onStartMastery,
  onStartTest,
  onStartBaselineDiagnostic
}) => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<any>(null);
  const [plan, setPlan] = useState<any>(null);
  const [intelligence, setIntelligence] = useState<any>(null);
  const [pastTests, setPastTests] = useState<CbtTestSession[]>([]);
  const [showAllTasks, setShowAllTasks] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>('default');
  const [mellowLiveMessage, setMellowLiveMessage] = useState('');
  const [weeklyAssessment, setWeeklyAssessment] = useState<any>(null);
  const weeklyAttemptRef = useRef<string>('');
  const today = localDate(new Date());

  const load = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      const [statusResult, planResult, intelligenceResult, intakeResult] = await Promise.all([
        supabase.rpc('get_my_backlog_status'),
        supabase.rpc('get_my_active_backlog_plan'),
        supabase.rpc('get_my_backlog_learning_intelligence'),
        supabase.rpc('get_my_backlog_intake')
      ]);
      const historyResult = getSavedTestHistory();
      if (statusResult.error) throw statusResult.error;
      if (planResult.error) throw planResult.error;
      if (intelligenceResult.error) throw intelligenceResult.error;
      if (intakeResult.error) throw intakeResult.error;

      const loadedStatus = statusResult.data || null;
      const loadedIntelligence = intelligenceResult.data || null;
      const loadedIntake = intakeResult.data || {};
      let loadedPlan = planResult.data || null;
      const planData = loadedPlan?.planData || null;
      const todayKey = localDate(new Date());
      const planTasks = Array.isArray(planData?.tasks) ? planData.tasks : [];
      const needsRecalibration = planData?.version === 2
        && planData?.scheduleVersion === 3
        && planTasks.some((task: any) => !task.completed && task.date < todayKey && ['study','chapter_mastery','chapter_test','part_test'].includes(task.type));

      if (needsRecalibration && Array.isArray(loadedIntake.chapters) && loadedIntake.chapters.length) {
        const [physics, chemistry, botany, zoology] = await Promise.all([
          fetchChapterPracticeCatalog('NEET', 'PHYSICS'),
          fetchChapterPracticeCatalog('NEET', 'CHEMISTRY'),
          fetchChapterPracticeCatalog('NEET', 'BOTANY'),
          fetchChapterPracticeCatalog('NEET', 'ZOOLOGY')
        ]);
        const catalogs: Record<QuizSubject, typeof physics> = {
          PHYSICS: physics, CHEMISTRY: chemistry, BOTANY: botany, ZOOLOGY: zoology
        };
        const evidenceById = new Map((loadedIntelligence?.chapters || []).map((row: any) => [row.chapterId, row]));
        const normalizedChapters: BacklogChapterInput[] = loadedIntake.chapters.map((row: any) => {
          const evidence: any = evidenceById.get(row.id);
          const id = String(row.id || '');
          const subject = (row.learningSubject as Subject) || (() => {
            const match = id.match(/^(?:11th|12th)-(physics|chemistry|botany|zoology)-/i);
            const key = match?.[1]?.toLowerCase();
            if (key === 'physics') return 'Physics';
            if (key === 'chemistry') return 'Chemistry';
            if (key === 'botany') return 'Botany';
            if (key === 'zoology') return 'Zoology';
            return row.bankSubject === 'PHYSICS' ? 'Physics' : row.bankSubject === 'CHEMISTRY' ? 'Chemistry' : row.bankSubject === 'BOTANY' ? 'Botany' : 'Zoology';
          })();
          const bankSubject = row.bankSubject as QuizSubject;
          const bankRows = catalogs[bankSubject] || [];
          const bankSlugs = Array.isArray(row.bankSlugs) ? row.bankSlugs : [];
          const questionCount = bankSlugs.reduce((sum: number, slug: string) => sum + Number(bankRows.find((item: any) => item.chapter_slug === slug)?.question_count || 0), 0);
          return {
            ...row,
            id,
            subject,
            classLevel: String(row.book || '').includes('XII') ? '12th' : '11th',
            questionCount,
            bankSlugs,
            state: row.state || 'not_started',
            mastered: evidence?.status === 'mastered' || Boolean(row.masteredAt),
            diagnosticAccuracy: evidence?.diagnosticAccuracy ?? row.diagnosticAccuracy ?? null,
            questionsAttempted: evidence?.attempted ?? row.questionsAttempted ?? 0,
            correctAnswers: evidence?.correct ?? row.correctAnswers ?? 0,
            masteryEstimate: evidence?.masteryEstimate ?? null
          } as BacklogChapterInput;
        });
        const completedChapterIds = (loadedIntelligence?.chapters || [])
          .filter((row: any) => row.status === 'mastered').map((row: any) => row.chapterId);
        const profile = loadedIntake.profile || loadedStatus?.profile || {};
        const recalibrated = buildBacklogPlanV2({
          chapters: normalizedChapters,
          startDate: todayKey,
          examDate: String(profile.examDate || loadedPlan?.examDate || planData.examDate).slice(0,10),
          syllabusCompletionDate: String(planData.syllabusCompletionDate || planData.examDate || loadedPlan?.examDate).slice(0,10),
          dailyStudyHours: Number(profile.dailyStudyHours || loadedPlan?.dailyStudyHours || planData.dailyStudyHours || 8),
          studyDayStartTime: String(planData.studyDayStartTime || '08:00'),
          targetRank: Number(profile.targetRank || loadedPlan?.targetRank || planData.targetRank || 7000),
          targetScore: Number(profile.targetScore || loadedPlan?.targetScore || planData.targetScore || 620),
          completedChapterIds,
          existingTasks: planTasks
        });
        const { error: recalibrationError } = await supabase.rpc('update_my_active_backlog_plan', { p_plan_data: recalibrated });
        if (recalibrationError) {
          console.warn('[ZALE] Dashboard recalibration was not saved:', recalibrationError.message);
        } else {
          loadedPlan = { ...loadedPlan, planData: recalibrated };
          console.info('[ZALE] Recalibrated overdue missions without removing completed evidence.');
        }
      }

      setStatus(loadedStatus);
      setPlan(loadedPlan);
      setIntelligence(loadedIntelligence);
      setPastTests(Array.isArray(historyResult) ? historyResult : []);
    } catch (err: any) {
      setError(err?.message || 'We could not refresh your preparation state.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) { setNotificationPermission('unsupported'); return; }
    setNotificationPermission(Notification.permission);
  }, []);

  const enableMellowNotifications = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) { setNotificationPermission('unsupported'); return; }
    try {
      setNotificationPermission(await Notification.requestPermission());
      window.dispatchEvent(new Event('zenneet:notifications-changed'));
    } catch {
      setNotificationPermission('denied');
      window.dispatchEvent(new Event('zenneet:notifications-changed'));
    }
  }, []);

  const baseline = status?.baseline || null;
  const profile = status?.profile || null;
  const planData = plan?.planData || status?.activePlan?.planData || null;
  const tasks: PlanTask[] = Array.isArray(planData?.tasks) ? planData.tasks : [];
  const roadmap: any[] = Array.isArray(planData?.chapterRoadmap) ? planData.chapterRoadmap : [];
  const chapters: any[] = Array.isArray(intelligence?.chapters) ? intelligence.chapters : [];
  const isSetupComplete = Boolean(status?.setupComplete || profile);
  const baselineComplete = Boolean(status?.baselineComplete || baseline || profile?.baselineCompletedAt);
  const planActive = Boolean(plan?.id || status?.activePlan?.id);
  const nextChapter = intelligence?.nextRecommendedChapter || null;
  const nextRecommendedChapters: any[] = Array.isArray(intelligence?.nextRecommendedChapters)
    ? intelligence.nextRecommendedChapters
    : (nextChapter ? [nextChapter] : []);
  const activeLaneChapterIds = useMemo(() => new Set(nextRecommendedChapters.map((row) => row.chapterId)), [intelligence]);
  const weeklyTask = useMemo(() => tasks.find((task) => task.weekly && task.assessmentKind === 'weekly_cumulative' && task.date === today && !task.completed) || null, [tasks, today]);
  const masteredCount = Number(intelligence?.summary?.masteredChapters || roadmap.filter((row) => row.completed).length || 0);
  const totalCount = Number(intelligence?.summary?.totalChapters || roadmap.length || 0);
  const dueTasks = useMemo(() => tasks
    .filter((task) => !task.completed && task.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date) || tasks.indexOf(a) - tasks.indexOf(b)), [tasks, today]);
  const upcomingTasks = useMemo(() => tasks
    .filter((task) => !task.completed && task.date > today)
    .sort((a, b) => a.date.localeCompare(b.date) || tasks.indexOf(a) - tasks.indexOf(b)), [tasks, today]);

  useEffect(() => {
    if (!weeklyTask || new Date().getDay() !== 0 || !planActive) return;
    const key = `${today}:${weeklyTask.id}`;
    if (weeklyAttemptRef.current === key) return;
    weeklyAttemptRef.current = key;
    setWeeklyAssessment({ loading: true, taskId: weeklyTask.id, ready: false });
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('create_my_weekly_assessment', { p_task_id: weeklyTask.id });
        if (error) throw error;
        setWeeklyAssessment({ ...data, loading: false, taskId: weeklyTask.id });
        if (data?.ready) setMellowLiveMessage('Your Sunday cumulative test is ready. It only includes chapters you have actually mastered. Let’s see what stayed with you.');
        else setMellowLiveMessage(data?.reason || 'Sunday is your review and recovery day. Finish any open chapter work, then your cumulative test will be ready.');
      } catch (error: any) {
        console.error('[Mellow] Sunday assessment could not be generated:', error);
        setWeeklyAssessment({ loading: false, ready: false, taskId: weeklyTask.id, reason: error?.message || 'The Sunday assessment could not be generated.' });
      }
    })();
  }, [weeklyTask?.id, today, planActive]);

  const executableTask = useMemo(() => {
    const laneStudyTasks = [...dueTasks, ...upcomingTasks]
      .filter((task) => task.type === 'study' && (!activeLaneChapterIds.size || activeLaneChapterIds.has(task.chapterId || '')))
      .sort((a, b) => a.date.localeCompare(b.date)
        || String(a.scheduledStartTime || '99:99').localeCompare(String(b.scheduledStartTime || '99:99')));
    const canMaster = (task: PlanTask) => {
      if (task.type !== 'chapter_mastery' || !task.chapterId || !activeLaneChapterIds.has(task.chapterId)) return false;
      const blocks = tasks.filter((candidate) => candidate.type === 'study' && candidate.chapterId === task.chapterId);
      return blocks.length > 0 && blocks.every((block) => Boolean(block.completed));
    };
    return laneStudyTasks.find((task) => task.date <= today)
      || dueTasks.find((task) => canMaster(task))
      || dueTasks.find((task) => ['chapter_test', 'part_test', 'full_mock'].includes(task.type))
      || laneStudyTasks[0]
      || upcomingTasks.find((task) => canMaster(task))
      || upcomingTasks.find((task) => ['chapter_test', 'part_test', 'full_mock'].includes(task.type))
      || null;
  }, [dueTasks, upcomingTasks, tasks, activeLaneChapterIds, today]);

  const reminder = useMemo(() => {
    if (!planActive) return 'Tell me where you are starting from. I’ll map the NCERT route and turn it into daily missions.';
    if (weeklyAssessment?.ready) return 'Your Sunday cumulative test is ready. I picked questions only from chapters you have passed. Let’s check what you can still recall.';
    if (weeklyAssessment?.loading) return 'I’m building your Sunday test from the chapters you have actually mastered. One moment.';
    const overdue = dueTasks.filter((task) => task.date < today);
    if (overdue.length) return `${overdue.length} mission${overdue.length === 1 ? '' : 's'} slipped past their planned date. Don’t panic and don’t cram them all into today. Start with the next subject mission; I’ve recalculated the remaining route against your syllabus deadline.`;
    if (dueTasks.length) return `You have ${dueTasks.length} learning missions due today. I’ve arranged one path for each subject. Start with ${executableTask?.learningSubject || 'your next subject'} and record the work as you go.`;
    if (executableTask) return `Your next mission is ${executableTask.learningSubject || 'ready'} at ${executableTask.scheduledStartTime || 'your planned time'}. Use the space before then for recall or mistake revision.`;
    if (plan?.status === 'completed' || planData?.tasks?.every((task: PlanTask) => task.completed)) return 'You have completed this preparation phase. Let’s review the results and set the next target.';
    const weak = chapters.find((chapter) => chapter.revisionPriority === 'high')
      || chapters.find((chapter) => ['needs_foundation', 'needs_practice'].includes(chapter.status));
    if (weak) return `${weak.chapterName} needs another look. I’ve put it into your revision cycle while you continue with the next unlocked chapters.`;
    return 'Your four subject lanes are active. I’ll keep your next chapter, practice target and revision schedule connected to your actual performance.';
  }, [planActive, dueTasks, executableTask, today, plan, planData, weeklyAssessment, chapters]);

  const mellowExpression: MellowExpression = weeklyAssessment?.ready
    ? 'celebrating'
    : dueTasks.some((task) => task.date < today)
      ? 'thinking'
      : chapters.some((chapter) => chapter.revisionPriority === 'high' || chapter.status === 'needs_foundation')
        ? 'diagnosing'
        : dueTasks.length ? 'ready' : 'happy';

  const startTask = (task: PlanTask) => {
    if (task.type === 'study') {
      const confirmed = window.confirm(`Before starting ${cleanTitle(task)}: have you completed the assigned NCERT reading and a closed-book recall? Your answers will be graded and recorded against this mission.`);
      if (confirmed) onStartStudy(task.id);
    } else if (task.type === 'chapter_mastery' && task.chapterId) {
      onStartMastery(task.chapterId);
    } else if (['chapter_test', 'part_test', 'full_mock'].includes(task.type)) {
      onStartTest(task.id);
    }
  };

  const latestTest = [...pastTests].filter((item) => item.result).sort((a, b) => Number(b.completedAt || 0) - Number(a.completedAt || 0))[0];
  const testCountThisWeek = pastTests.filter((item) => {
    const when = new Date(Number(item.completedAt || 0));
    const now = new Date();
    const sinceMonday = (now.getDay() + 6) % 7;
    const monday = new Date(now); monday.setHours(0, 0, 0, 0); monday.setDate(now.getDate() - sinceMonday);
    return when >= monday;
  }).length;
  const weekStart = (() => { const date = new Date(); date.setHours(12,0,0,0); date.setDate(date.getDate() - ((date.getDay()+6)%7)); return localDate(date); })();
  const weekEnd = (() => { const date = new Date(`${weekStart}T12:00:00`); date.setDate(date.getDate()+6); return localDate(date); })();
  const thisWeekTasks = tasks.filter((task) => task.date >= weekStart && task.date <= weekEnd);
  const weekDone = thisWeekTasks.filter((task) => task.completed).length;
  const weekPercent = thisWeekTasks.length ? Math.round(weekDone / thisWeekTasks.length * 100) : 0;
  const weekQuestionGoal = thisWeekTasks.reduce((sum, task) => sum + Number(task.questionTarget || 0), 0);
  const weekQuestionDone = thisWeekTasks.filter((task) => task.completed).reduce((sum, task) => sum + Number(task.questionTarget || 0), 0);
  const weekHoursGoal = thisWeekTasks.reduce((sum, task) => sum + Number(task.hours || ((task.durationMinutes || 0) / 60)), 0);

  if (loading) return <div className="mx-auto flex max-w-7xl items-center justify-center px-4 py-32 text-sm font-semibold text-slate-500"><Loader2 className="mr-2 h-4 w-4 animate-spin"/>Preparing your command centre…</div>;

  return (
    <div className="z-dashboard mx-auto max-w-[1440px] space-y-6 px-4 pb-12 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.2em] text-lime-800"><span className="h-2 w-2 rounded-full bg-lime-500 shadow-[0_0_0_4px_rgba(163,230,53,.16)]"/> Preparation command centre</div>
          <h1 className="mt-2 text-[27px] font-extrabold tracking-[-0.055em] text-slate-950 sm:text-[34px]">{greeting()}{studentName ? `, ${studentName.split(' ')[0]}` : ''}<span className="text-lime-600">.</span></h1>
          <p className="mt-1 text-sm text-slate-500">Your direction for today, your progress for the week, and the next step toward NEET.</p>
        </div>
        <button onClick={() => void load(true)} disabled={refreshing} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-2.5 text-[11px] font-bold text-slate-600 shadow-sm transition hover:border-lime-300 hover:text-slate-900 disabled:opacity-60">
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}/> Refresh progress
        </button>
      </div>

      {error && <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">{error}</div>}

      {!baselineComplete || !planActive ? (
        <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="z-weekly-hero relative overflow-hidden rounded-[30px] p-6 sm:p-8 lg:p-10">
          <div className="pointer-events-none absolute -right-12 -top-16 h-64 w-64 rounded-full border-[30px] border-white/25"/>
          <div className="pointer-events-none absolute right-20 top-20 h-24 w-24 rounded-full bg-white/25 blur-2xl"/>
          <div className="relative grid gap-8 lg:grid-cols-[1.2fr_.8fr] lg:items-center">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/60 bg-white/45 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[.16em] text-lime-950"><Sparkles className="h-3.5 w-3.5"/> Your preparation starts here</div>
              <h2 className="mt-4 text-3xl font-extrabold leading-[1.08] tracking-[-.055em] text-slate-950 sm:text-[42px]">You focus on learning.<br/>We’ll give you the direction.</h2>
              <p className="mt-4 max-w-xl text-sm leading-6 text-slate-700">Tell Zenneet where you stand, complete a balanced starting assessment, and get a chapter-by-chapter NCERT route with daily missions, practice and mastery checks.</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button onClick={onNavigateToBacklog} className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-5 py-3 text-xs font-extrabold text-white shadow-lg shadow-lime-950/10 transition hover:-translate-y-0.5 hover:bg-slate-800">{isSetupComplete ? (baselineComplete ? 'Build my study plan' : 'Continue my setup') : 'Set up my preparation'}<ArrowRight className="h-4 w-4"/></button>
                {isSetupComplete && !baselineComplete && <button onClick={onStartBaselineDiagnostic} className="rounded-xl border border-lime-950/15 bg-white/55 px-4 py-3 text-xs font-bold text-lime-950 hover:bg-white">Start baseline assessment</button>}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              {[
                { icon: GraduationCap, label: 'Your starting point', value: baselineComplete ? 'Recorded' : 'To discover' },
                { icon: BookOpen, label: 'NCERT roadmap', value: isSetupComplete ? 'Ready to build' : 'Personalised' },
                { icon: CalendarCheck, label: 'Daily missions', value: 'Day by day' },
                { icon: Target, label: 'Mastery checks', value: 'Evidence-led' }
              ].map((item, index) => <div key={item.label} className={`rounded-[20px] border border-white/60 bg-white/45 p-4 backdrop-blur-sm ${index === 1 || index === 2 ? 'translate-y-3' : ''}`}><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/65 text-lime-900"><item.icon className="h-4 w-4"/></div><div className="mt-4 text-[10px] font-bold uppercase tracking-wide text-lime-950/60">{item.label}</div><div className="mt-1 text-sm font-extrabold text-slate-900">{item.value}</div></div>)}
            </div>
          </div>
        </motion.section>
      ) : (
        <>
          <section className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(310px,.8fr)]">
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="relative overflow-hidden rounded-[30px] border border-slate-900 bg-[#17231d] p-6 text-white shadow-[0_16px_45px_rgba(24,39,29,.12)] sm:p-8">
              <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full border-[1px] border-white/10"/>
              <div className="pointer-events-none absolute right-4 top-8 h-36 w-36 rounded-full bg-lime-300/10 blur-3xl"/>
              <div className="relative">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[.18em] text-lime-300"><Zap className="h-3.5 w-3.5 fill-current"/> Your next mission</div>
                  <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[10px] font-bold text-slate-300">{dueTasks.length ? `${dueTasks.length} due / overdue` : 'On schedule'}</span>
                </div>
                {executableTask ? (
                  <>
                    <div className="mt-6 flex items-start gap-4">
                      <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-lime-300/15 text-lime-300 sm:flex">{executableTask.type === 'study' ? <BookOpen className="h-5 w-5"/> : executableTask.type === 'chapter_mastery' ? <Brain className="h-5 w-5"/> : <Target className="h-5 w-5"/>}</div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-lime-200">{executableTask.type === 'study' ? 'LEARN + PRACTISE' : executableTask.type === 'chapter_mastery' ? 'PROVE YOUR UNDERSTANDING' : 'SCHEDULED ASSESSMENT'}</div>
                        <h2 className="mt-2 max-w-2xl text-[26px] font-extrabold leading-tight tracking-[-.045em] sm:text-[34px]">{executableTask.type === 'study' ? cleanTitle(executableTask) : executableTask.title}</h2>
                        <p className="mt-2 text-xs leading-5 text-slate-300">{executableTask.type === 'study' ? `Complete your NCERT reading and closed-book recall, then solve ${executableTask.questionTarget || 'the assigned'} fresh questions. Your answers are graded and recorded against this chapter.` : executableTask.type === 'chapter_mastery' ? 'Your study block is recorded. Now take the chapter assessment to demonstrate understanding and unlock the next step.' : 'This assessment is part of your active preparation plan and will be linked to its task after submission.'}</p>
                      </div>
                    </div>
                    <div className="mt-6 flex flex-wrap items-center gap-3">
                      <button disabled={Boolean(executableTask.weekly && !weeklyAssessment?.ready)} onClick={() => executableTask.date > today ? onNavigateToBacklog() : startTask(executableTask)} className="inline-flex items-center gap-2 rounded-xl bg-lime-300 px-5 py-3 text-xs font-extrabold text-slate-950 shadow-lg shadow-black/10 transition hover:-translate-y-0.5 hover:bg-lime-200">{executableTask.weekly && !weeklyAssessment?.ready ? 'Waiting for completed chapters' : executableTask.date > today ? 'Review upcoming mission' : executableTask.type === 'study' ? 'Start learning block' : executableTask.type === 'chapter_mastery' ? 'Take mastery check' : 'Start assessment'}<ArrowRight className="h-4 w-4"/></button>
                      <div className="flex items-center gap-2 text-[10px] font-semibold text-slate-400"><Clock3 className="h-3.5 w-3.5"/>{relativeDue(executableTask.date, today)}{executableTask.hours ? ` · ${executableTask.hours}h planned` : ''}</div>
                    </div>
                  </>
                ) : (
                  <div className="mt-7 max-w-xl">
                    <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">You’ve cleared your current queue.</h2>
                    <p className="mt-2 text-sm leading-6 text-slate-300">Use this space to strengthen retention before your next scheduled mission. Review mistakes or revisit a chapter that needs attention.</p>
                    <button onClick={onNavigateToRevision} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-lime-300 px-4 py-3 text-xs font-extrabold text-slate-950 transition hover:bg-lime-200">Review my mistakes<ArrowRight className="h-4 w-4"/></button>
                  </div>
                )}
                <div className="mt-7 border-t border-white/10 pt-4 text-[10px] font-medium leading-5 text-slate-400">{planData?.methodology ? 'Zenneet schedules from your NCERT route and updates learning evidence from server-scored practice.' : 'Your preparation state is read from your active plan and scored learning records.'}</div>
              </div>
            </motion.div>

            <motion.div initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: .08 }}>
              <MellowMentor message={mellowLiveMessage || reminder} expression={mellowExpression} permission={notificationPermission} onEnableNotifications={enableMellowNotifications}/>
              <div className="mt-3 flex items-center justify-between px-2 text-[10px] text-slate-400"><span>Guidance changes with your actual progress</span><button onClick={onNavigateToBacklog} className="inline-flex items-center gap-1 font-extrabold text-lime-900 hover:text-lime-700">Open my plan<ChevronRight className="h-3.5 w-3.5"/></button></div>
            </motion.div>
          </section>

          <section className="rounded-[26px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div><div className="text-[10px] font-extrabold uppercase tracking-[.16em] text-lime-800">Your weekly commitment</div><h2 className="mt-1 text-lg font-extrabold tracking-[-.04em] text-slate-950">One week at a time. One chapter at a time.</h2><p className="mt-1 text-xs text-slate-500">{thisWeekTasks.length ? `${weekDone} of ${thisWeekTasks.length} planned missions completed this week.` : 'Your weekly programme is being prepared.'}</p></div>
              <button onClick={onNavigateToBacklog} className="rounded-xl border border-slate-200 px-3 py-2 text-[10px] font-extrabold text-slate-700 hover:border-lime-300 hover:bg-lime-50">Open full weekly planner <ArrowRight className="ml-1 inline h-3.5 w-3.5"/></button>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-5">
              <div className="min-w-[220px] flex-1"><div className="flex items-center justify-between text-[10px] font-bold text-slate-500"><span>Weekly mission progress</span><span className="text-slate-900">{weekPercent}%</span></div><div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-lime-500 transition-all" style={{width:`${weekPercent}%`}}/></div></div>
              <div className="text-[10px] text-slate-500"><strong className="text-slate-900">{weekQuestionDone}/{weekQuestionGoal}</strong> planned questions cleared</div>
              <div className="text-[10px] text-slate-500"><strong className="text-slate-900">{weekHoursGoal.toFixed(1)}h</strong> planned study time</div>
            </div>
          </section>

          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <MetricCard icon={Trophy} label="Chapters mastered" value={`${masteredCount}/${totalCount || '—'}`} detail="Passed server-side mastery checks" tone="lime"/>
            <MetricCard icon={ListChecks} label="Missions due" value={String(dueTasks.length)} detail={dueTasks.some((task) => task.date < today) ? 'Includes overdue work' : 'For today and earlier'} tone={dueTasks.length ? 'amber' : 'lime'}/>
            <MetricCard icon={Clock3} label="Daily study target" value={`${plan?.dailyStudyHours || profile?.dailyStudyHours || planData?.dailyStudyHours || '—'}h`} detail="Your planned daily capacity" tone="sky"/>
            <MetricCard icon={Activity} label="Tests this week" value={String(testCountThisWeek)} detail={latestTest?.result ? `Latest score ${Math.round(latestTest.result.totalScore ?? 0)}` : 'No scored test this week'} tone="violet"/>
          </section>

          <section className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,.65fr)]">
            <div className="z-soft-card rounded-[26px] border border-white bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div><div className="text-[10px] font-extrabold uppercase tracking-[.16em] text-lime-700">Your execution queue</div><h2 className="mt-1 text-xl font-extrabold tracking-[-.04em] text-slate-950">What needs your attention</h2><p className="mt-1 text-xs text-slate-500">Work in order. Complete the evidence before moving forward.</p></div>
                <button onClick={() => setShowAllTasks((value) => !value)} className="text-[11px] font-bold text-lime-800 hover:text-lime-950">{showAllTasks ? 'Show less' : 'View full queue'}<ArrowRight className="ml-1 inline h-3.5 w-3.5"/></button>
              </div>
              <div className="mt-5 space-y-2.5">
                <AnimatePresence initial={false}>
                  {(showAllTasks ? [...dueTasks, ...upcomingTasks].slice(0, 8) : [...dueTasks, ...upcomingTasks].slice(0, 4)).map((task, index) => {
                    const chapterStudyBlocks = tasks.filter((candidate) => candidate.type === 'study' && candidate.chapterId === task.chapterId);
                    const masteryReady = task.type === 'chapter_mastery' && chapterStudyBlocks.length > 0 && chapterStudyBlocks.every((candidate) => Boolean(candidate.completed));
                    const isCurrentLane = !activeLaneChapterIds.size || activeLaneChapterIds.has(task.chapterId || '');
                    const weeklyWaiting = Boolean(task.weekly && task.assessmentKind === 'weekly_cumulative' && !weeklyAssessment?.ready);
                    const isActionable = !weeklyWaiting && ((task.type === 'study' && isCurrentLane) || (task.type === 'chapter_mastery' && masteryReady && isCurrentLane) || ['chapter_test','part_test','full_mock'].includes(task.type));
                    const typeLabel = task.type === 'study' ? 'NCERT + practice' : task.type === 'chapter_mastery' ? 'Mastery check' : 'Assessment';
                    return <motion.div layout key={task.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className={`flex flex-wrap items-center gap-3 rounded-2xl border p-3.5 transition ${task.date < today ? 'border-amber-200 bg-amber-50/60' : index === 0 ? 'border-lime-200 bg-lime-50/45' : 'border-slate-100 bg-white'}`}>
                      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${task.type === 'study' ? 'bg-white text-lime-800' : task.type === 'chapter_mastery' ? 'bg-white text-violet-700' : 'bg-white text-sky-700'}`}>{task.type === 'study' ? <BookOpen className="h-4 w-4"/> : task.type === 'chapter_mastery' ? <Brain className="h-4 w-4"/> : <Target className="h-4 w-4"/>}</div>
                      <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">{typeLabel}</span><span className={`text-[9px] font-bold ${task.date < today ? 'text-amber-800' : task.date === today ? 'text-lime-800' : 'text-slate-400'}`}>{relativeDue(task.date, today)}</span></div><div className="mt-1 truncate text-xs font-extrabold text-slate-900">{task.type === 'study' ? cleanTitle(task) : task.title}</div><div className="mt-1 text-[10px] text-slate-500">{task.questionTarget ? `${task.questionTarget} questions` : task.durationMinutes ? `${task.durationMinutes} minutes` : 'Learning mission'}{task.hours ? ` · ${task.hours} hours` : ''}{task.scheduledStartTime ? ` · ${task.scheduledStartTime}` : ''}{task.learningSubject ? ` · ${task.learningSubject}` : ''}{task.type === 'chapter_mastery' && !masteryReady ? ' · Complete all study blocks first' : ''}</div></div>
                      {isActionable ? <button onClick={() => task.date > today ? onNavigateToBacklog() : startTask(task)} className="rounded-lg bg-slate-950 px-3 py-2 text-[10px] font-extrabold text-white transition hover:bg-lime-800">{task.date > today ? 'View' : task.type === 'study' ? 'Start' : task.type === 'chapter_mastery' ? 'Assess' : 'Open'}</button> : <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[9px] font-bold text-slate-500">{weeklyWaiting ? 'Waiting for mastered chapters' : 'Locked'}</span>}
                    </motion.div>;
                  })}
                </AnimatePresence>
                {!dueTasks.length && !upcomingTasks.length && <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center"><CheckCircle2 className="mx-auto h-7 w-7 text-lime-700"/><div className="mt-2 text-sm font-extrabold text-slate-900">No open missions</div><p className="mt-1 text-xs text-slate-500">Your active plan has no pending tasks. Review your results or update your next phase.</p></div>}
              </div>
            </div>

            <div className="space-y-4">
              <div className="z-soft-card rounded-[26px] border border-white bg-white p-5 sm:p-6">
                <div className="flex items-center justify-between"><div><div className="text-[10px] font-extrabold uppercase tracking-[.16em] text-slate-400">Curriculum progress</div><h2 className="mt-1 text-lg font-extrabold tracking-[-.04em] text-slate-950">Your NCERT route</h2></div><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime-50 text-lime-800"><BookOpen className="h-4 w-4"/></div></div>
                <div className="mt-5 flex items-end justify-between"><div><span className="text-3xl font-extrabold tracking-[-.06em] text-slate-950">{masteredCount}</span><span className="ml-2 text-xs text-slate-400">chapters mastered</span></div><span className="text-xs font-extrabold text-lime-800">{totalCount ? Math.round(masteredCount / totalCount * 100) : 0}%</span></div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><motion.div initial={{ width: 0 }} animate={{ width: `${totalCount ? Math.min(100, masteredCount / totalCount * 100) : 0}%` }} transition={{ duration: .8 }} className="h-full rounded-full bg-lime-400"/></div>
                {nextRecommendedChapters.length > 0 && <div className="mt-4 space-y-2">{nextRecommendedChapters.map((item:any)=><div key={item.chapterId} className="rounded-xl bg-slate-50 p-3"><div className="text-[9px] font-extrabold uppercase tracking-wider text-lime-800">Next · {item.learningSubject || item.stream}</div><div className="mt-1 text-xs font-extrabold text-slate-900">{item.chapterName}</div><div className="mt-1 text-[10px] text-slate-500">{item.book} · Chapter {item.ncertChapter}</div></div>)}</div>}
                <button onClick={onNavigateToBacklog} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 py-3 text-[11px] font-bold text-slate-700 transition hover:border-lime-200 hover:bg-lime-50">Open full preparation plan<ChevronRight className="h-3.5 w-3.5"/></button>
              </div>

              <div className="z-soft-card rounded-[26px] border border-white bg-white p-5 sm:p-6">
                <div className="flex items-center gap-2"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700"><CalendarCheck className="h-4 w-4"/></div><div><div className="text-[10px] font-extrabold uppercase tracking-[.14em] text-slate-400">Weekly rhythm</div><h3 className="text-sm font-extrabold text-slate-950">Keep the loop moving</h3></div></div>
                {weeklyTask && new Date().getDay() === 0 && <div className="mt-4 rounded-xl border border-lime-100 bg-lime-50/70 p-3"><div className="text-[9px] font-extrabold uppercase tracking-wider text-lime-900">Sunday cumulative test</div><div className="mt-1 text-xs font-bold text-slate-800">{weeklyAssessment?.ready ? 'Assessment generated from mastered chapters' : weeklyAssessment?.loading ? 'Building your assessment…' : 'Complete your open study or revision work'}</div>{weeklyAssessment?.reason && !weeklyAssessment?.ready && <p className="mt-1 text-[10px] leading-4 text-slate-500">{weeklyAssessment.reason}</p>}</div>}
                <div className="mt-4 grid grid-cols-2 gap-2"><QuickAction icon={Brain} label="Revise mistakes" onClick={onNavigateToRevision}/><QuickAction icon={Target} label="Practice questions" onClick={() => onNavigateToQuiz()}/><QuickAction icon={GraduationCap} label="View curriculum" onClick={onNavigateToSyllabus}/><QuickAction icon={Activity} label="Review insights" onClick={onNavigateToInsights}/></div>
                <button onClick={onNavigateToCreateTest} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-3 py-3 text-[11px] font-extrabold text-white transition hover:bg-lime-800"><ListChecks className="h-3.5 w-3.5 text-lime-300"/>Build an extra practice test<ArrowRight className="h-3.5 w-3.5"/></button>
              </div>
            </div>
          </section>
        </>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-2 px-1 pt-1 text-[10px] text-slate-400"><span>Zenneet · Your preparation, with direction.</span><span>Learning evidence updates after server-scored sessions.</span></footer>
    </div>
  );
};

function MetricCard({ icon: Icon, label, value, detail, tone }: { icon: React.ElementType; label: string; value: string; detail: string; tone: 'lime'|'amber'|'sky'|'violet' }) {
  const tones = {
    lime: 'bg-lime-50 text-lime-800',
    amber: 'bg-amber-50 text-amber-800',
    sky: 'bg-sky-50 text-sky-800',
    violet: 'bg-violet-50 text-violet-800'
  };
  return <motion.div whileHover={{ y: -3 }} className="z-soft-card rounded-[22px] border border-white bg-white p-4 sm:p-5"><div className={`mb-4 flex h-9 w-9 items-center justify-center rounded-xl ${tones[tone]}`}><Icon className="h-4 w-4"/></div><div className="text-[23px] font-extrabold tracking-[-.05em] text-slate-950 sm:text-[26px]">{value}</div><div className="mt-1 text-[11px] font-extrabold text-slate-700">{label}</div><div className="mt-1 text-[10px] text-slate-400">{detail}</div></motion.div>;
}
function QuickAction({ icon: Icon, label, onClick }: { icon: React.ElementType; label: string; onClick: () => void }) {
  return <button onClick={onClick} className="flex min-h-[58px] items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2.5 text-left text-[10px] font-extrabold text-slate-700 transition hover:border-lime-200 hover:bg-lime-50 hover:text-lime-900"><Icon className="h-4 w-4 shrink-0 text-lime-800"/>{label}</button>;
}
