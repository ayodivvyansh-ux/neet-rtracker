/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Atom,
  Award,
  BookOpen,
  BrainCircuit,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FlaskConical,
  GraduationCap,
  Leaf,
  LibraryBig,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
  Zap
} from 'lucide-react';
import {
  fetchQuestionBankOverview,
  generateCbtTestSession,
  getSavedTestHistory,
  QuestionBankOverview
} from '../services/questionBankService';
import { CbtTestSession } from '../types';

interface DashboardProps {
  onNavigateToCreateTest: () => void;
  onNavigateToQuiz: (subject?: string) => void;
  onStartExam: (session: CbtTestSession) => void;
  onViewPastResult: (session: CbtTestSession) => void;
}

const subjectMeta = [
  { key: 'PHYSICS', title: 'Physics', note: 'Understand the why', color: 'lime', icon: Atom, subject: 'Physics' },
  { key: 'CHEMISTRY', title: 'Chemistry', note: 'Connect the concepts', color: 'sky', icon: FlaskConical, subject: 'Chemistry' },
  { key: 'BOTANY', title: 'Botany', note: 'Build NCERT recall', color: 'emerald', icon: Leaf, subject: 'Botany' },
  { key: 'ZOOLOGY', title: 'Zoology', note: 'Make every detail stick', color: 'violet', icon: BrainCircuit, subject: 'Zoology' }
] as const;

const number = (value: number) => new Intl.NumberFormat('en-IN').format(value || 0);

const localDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

const getWeekDays = (referenceDate: Date) => {
  const start = new Date(referenceDate);
  start.setHours(0, 0, 0, 0);
  const mondayOffset = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - mondayOffset);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
};

const colorClasses: Record<string, { icon: string; bar: string; pill: string; glow: string }> = {
  lime: { icon: 'bg-lime-100 text-lime-700', bar: 'bg-lime-400', pill: 'bg-lime-50 text-lime-800', glow: 'from-lime-100/80' },
  sky: { icon: 'bg-sky-100 text-sky-700', bar: 'bg-sky-400', pill: 'bg-sky-50 text-sky-800', glow: 'from-sky-100/80' },
  emerald: { icon: 'bg-emerald-100 text-emerald-700', bar: 'bg-emerald-400', pill: 'bg-emerald-50 text-emerald-800', glow: 'from-emerald-100/80' },
  violet: { icon: 'bg-violet-100 text-violet-700', bar: 'bg-violet-400', pill: 'bg-violet-50 text-violet-800', glow: 'from-violet-100/80' }
};

export const Dashboard: React.FC<DashboardProps> = ({
  onNavigateToCreateTest,
  onNavigateToQuiz,
  onStartExam,
  onViewPastResult
}) => {
  const [overview, setOverview] = useState<QuestionBankOverview | null>(null);
  const [pastTests, setPastTests] = useState<CbtTestSession[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [quickLaunchLoading, setQuickLaunchLoading] = useState<string | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [calendarOffset, setCalendarOffset] = useState(0);

  useEffect(() => {
    let mounted = true;
    async function loadData() {
      setLoadingOverview(true);
      try {
        const [stats] = await Promise.all([fetchQuestionBankOverview()]);
        if (mounted) setOverview(stats);
      } catch (error) {
        console.warn('Could not load question bank overview:', error);
      } finally {
        if (mounted) setLoadingOverview(false);
      }
    }
    loadData();
    setPastTests(getSavedTestHistory());
    return () => { mounted = false; };
  }, []);

  const today = new Date();
  const calendarDate = new Date(today);
  calendarDate.setDate(today.getDate() + calendarOffset * 7);
  const weekDays = useMemo(() => getWeekDays(calendarDate), [calendarOffset]);
  const testsByDate = useMemo(() => {
    const map = new Map<string, number>();
    pastTests.forEach((session) => {
      const date = new Date(session.completedAt || session.startedAt);
      const key = localDateKey(date);
      map.set(key, (map.get(key) || 0) + 1);
    });
    return map;
  }, [pastTests]);

  const currentWeekCount = weekDays.reduce((sum, day) => sum + (testsByDate.get(localDateKey(day)) || 0), 0);
  const weeklyGoal = 5;
  const weeklyPercent = Math.min(100, Math.round((currentWeekCount / weeklyGoal) * 100));
  const questionsPractised = pastTests.reduce((sum, session) => sum + (session.questions?.length || 0), 0);
  const bestScore = pastTests.reduce((best, session) => Math.max(best, session.result?.totalScore || 0), 0);
  const averageAccuracy = pastTests.length
    ? Math.round(pastTests.reduce((sum, session) => sum + (session.result?.accuracy || 0), 0) / pastTests.length)
    : 0;
  const weekLabel = `${weekDays[0].toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })} – ${weekDays[6].toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}`;

  const handleQuickLaunch = async (
    title: string,
    exam: 'NEET' | 'JEE Main',
    subject: string,
    difficulty: 'Easy' | 'Medium' | 'Hard',
    count: number,
    duration: number
  ) => {
    setLaunchError(null);
    setQuickLaunchLoading(title);
    try {
      const session = await generateCbtTestSession({
        title,
        exam,
        subject: subject as any,
        selectedChapters: [],
        difficulty,
        questionCount: count,
        durationMinutes: duration,
        mode: 'full_syllabus'
      });
      onStartExam(session);
    } catch (error: any) {
      setLaunchError(error?.message || 'Could not prepare this practice session. Please try again.');
    } finally {
      setQuickLaunchLoading(null);
    }
  };

  const presets = [
    {
      id: 'neet-full', eyebrow: 'Full-length simulation', title: 'NEET mock test', text: 'A complete exam-style run to practise your pace and decision-making.', questions: '180 questions', time: '200 min', accent: 'lime', icon: GraduationCap,
      action: () => handleQuickLaunch('NEET Official Mock Test (180 Qs)', 'NEET', 'All', 'Medium', 180, 200),
      label: 'Start full mock'
    },
    {
      id: 'hard-pool', eyebrow: 'Stretch your limits', title: 'Hard question mix', text: 'NEET hard questions with JEE Main Physics and Chemistry practice.', questions: '45 questions', time: '60 min', accent: 'violet', icon: Zap,
      action: () => handleQuickLaunch('High-Yield Hard Challenge (45 Qs)', 'NEET', 'All', 'Hard', 45, 60),
      label: 'Take the challenge'
    },
    {
      id: 'physics', eyebrow: 'Focused practice', title: 'Physics sprint', text: 'Build speed across mechanics, electrodynamics and optics.', questions: '45 questions', time: '45 min', accent: 'sky', icon: Atom,
      action: () => handleQuickLaunch('Physics Core Sprint (45 Qs)', 'NEET', 'Physics', 'Medium', 45, 45),
      label: 'Start Physics'
    },
    {
      id: 'biology', eyebrow: 'NCERT recall', title: 'Biology sprint', text: 'A balanced Botany and Zoology set for high-volume revision.', questions: '90 questions', time: '90 min', accent: 'emerald', icon: Leaf,
      action: () => handleQuickLaunch('Biology Sprint (90 Qs)', 'NEET', 'Biology', 'Medium', 90, 90),
      label: 'Start Biology'
    }
  ];

  const statCards = [
    { label: 'Practice questions available', value: loadingOverview ? '—' : number(overview?.totalQuestions || 0), detail: 'NEET + JEE Main', icon: LibraryBig, tone: 'lime' },
    { label: 'Questions practised', value: number(questionsPractised), detail: 'From your saved tests', icon: BookOpen, tone: 'sky' },
    { label: 'Mock tests completed', value: number(pastTests.length), detail: 'Your practice history', icon: Check, tone: 'violet' },
    { label: 'Best score', value: bestScore ? number(bestScore) : '—', detail: averageAccuracy ? `${averageAccuracy}% average accuracy` : 'Your next milestone', icon: Trophy, tone: 'amber' }
  ];

  return (
    <div className="z-dashboard mx-auto w-full max-w-[1440px] px-4 pb-8 pt-5 sm:px-6 sm:pt-7 lg:px-8">
      {/* Greeting + date */}
      <motion.div
        className="mb-6 flex flex-col justify-between gap-4 sm:mb-7 sm:flex-row sm:items-end"
        initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: 'easeOut' }}
      >
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-lime-200 bg-white/80 px-3 py-1 text-[11px] font-semibold text-slate-600 shadow-sm">
            <span className="h-2 w-2 rounded-full bg-lime-500 shadow-[0_0_0_4px_rgba(163,230,53,0.16)]" />
            Your study space · NEET & JEE
          </div>
          <h1 className="text-[30px] font-extrabold tracking-[-0.055em] text-slate-900 sm:text-[38px]">
            {getGreeting()}, <span className="text-lime-700">scholar.</span>
          </h1>
          <p className="mt-1 max-w-xl text-sm leading-6 text-slate-500">A little progress every day adds up. Here’s your learning snapshot.</p>
        </div>
        <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white bg-white shadow-sm"><CalendarDays className="h-4 w-4 text-lime-700" /></span>
          <span>{today.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        </div>
      </motion.div>

      {/* Main two-column study overview */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,0.85fr)]">
        <div className="space-y-5">
          {/* Weekly progress hero */}
          <motion.section
            className="z-weekly-hero relative isolate overflow-hidden rounded-[30px] p-6 text-slate-900 shadow-[0_20px_60px_-32px_rgba(132,204,22,0.55)] sm:p-8"
            initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08, duration: 0.5 }}
          >
            <div className="pointer-events-none absolute -right-12 -top-20 -z-10 h-64 w-64 rounded-full border-[34px] border-white/20" />
            <div className="pointer-events-none absolute -bottom-28 right-24 -z-10 h-56 w-56 rounded-full bg-white/20 blur-2xl" />
            <div className="flex flex-col justify-between gap-7 sm:flex-row sm:items-center">
              <div className="max-w-[430px]">
                <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/55 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.15em] text-lime-950">
                  <Sparkles className="h-3.5 w-3.5" /> Weekly momentum
                </div>
                <h2 className="max-w-sm text-[26px] font-extrabold leading-[1.12] tracking-[-0.045em] sm:text-[32px]">Your week is yours to shape.</h2>
                <p className="mt-3 max-w-sm text-sm leading-6 text-lime-950/75">Keep showing up for your chapters. Every focused session moves you closer to exam day.</p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <motion.button whileHover={{ y: -2, scale: 1.02 }} whileTap={{ scale: 0.98 }} onClick={onNavigateToCreateTest} className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 py-3 text-xs font-bold text-white shadow-lg shadow-lime-900/15 transition hover:bg-slate-800">
                    <Play className="h-3.5 w-3.5 fill-current" /> Build a study test <ArrowRight className="h-3.5 w-3.5" />
                  </motion.button>
                  <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }} onClick={() => onNavigateToQuiz()} className="inline-flex items-center gap-2 rounded-xl border border-lime-900/10 bg-white/45 px-4 py-3 text-xs font-bold text-lime-950 transition hover:bg-white/65">
                    Open Quiz Mode <ArrowUpRight className="h-3.5 w-3.5" />
                  </motion.button>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-5 rounded-[24px] border border-white/35 bg-white/35 p-4 backdrop-blur-sm sm:flex-col sm:gap-3 sm:p-5">
                <div className="relative flex h-[112px] w-[112px] items-center justify-center rounded-full" style={{ background: `conic-gradient(#4d7c0f ${weeklyPercent}%, rgba(255,255,255,0.5) ${weeklyPercent}% 100%)` }}>
                  <div className="flex h-[88px] w-[88px] flex-col items-center justify-center rounded-full bg-[#d8f5a2] shadow-inner">
                    <span className="text-[27px] font-extrabold leading-none tracking-tight">{currentWeekCount}</span>
                    <span className="mt-1 text-[9px] font-bold uppercase tracking-[0.13em] text-lime-900/65">of {weeklyGoal} tests</span>
                  </div>
                </div>
                <div className="sm:text-center">
                  <div className="text-[11px] font-bold text-lime-950">Weekly goal</div>
                  <div className="mt-1 text-[10px] text-lime-950/65">{weeklyPercent}% completed</div>
                  <div className="mt-2 text-[10px] font-semibold text-lime-950/75">{Math.max(0, weeklyGoal - currentWeekCount)} to go</div>
                </div>
              </div>
            </div>
          </motion.section>

          {/* Stats row */}
          <motion.div className="grid grid-cols-2 gap-3 lg:grid-cols-4" initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.15 } } }}>
            {statCards.map((item) => {
              const Icon = item.icon;
              const tone = item.tone === 'lime' ? 'bg-lime-100 text-lime-700' : item.tone === 'sky' ? 'bg-sky-100 text-sky-700' : item.tone === 'violet' ? 'bg-violet-100 text-violet-700' : 'bg-amber-100 text-amber-700';
              return (
                <motion.div key={item.label} variants={{ hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0 } }} whileHover={{ y: -4 }} className="z-soft-card rounded-[22px] border border-white/90 bg-white p-4 sm:p-5">
                  <div className={`mb-4 flex h-9 w-9 items-center justify-center rounded-xl ${tone}`}><Icon className="h-4 w-4" /></div>
                  <div className="text-[23px] font-extrabold tracking-[-0.05em] text-slate-900 sm:text-[26px]">{item.value}</div>
                  <div className="mt-1 text-[11px] font-bold text-slate-700">{item.label}</div>
                  <div className="mt-1 text-[10px] text-slate-400">{item.detail}</div>
                </motion.div>
              );
            })}
          </motion.div>

          {/* Study by subject */}
          <motion.section className="z-soft-card rounded-[26px] border border-white bg-white p-5 sm:p-6" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.22, duration: 0.5 }}>
            <div className="mb-5 flex items-end justify-between gap-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-lime-700">Chapter-wise practice</div>
                <h2 className="mt-1 text-xl font-extrabold tracking-[-0.04em] text-slate-900">Pick up a subject</h2>
                <p className="mt-1 text-xs text-slate-500">Jump straight into questions from your subject pool.</p>
              </div>
              <button onClick={() => onNavigateToQuiz()} className="hidden items-center gap-1 text-xs font-bold text-lime-800 transition hover:text-lime-950 sm:inline-flex">Open Quiz Mode <ArrowRight className="h-3.5 w-3.5" /></button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {subjectMeta.map((subject, index) => {
                const Icon = subject.icon;
                const count = overview?.questionsBySubject?.[subject.key] || 0;
                const maximum = Math.max(1, ...subjectMeta.map((entry) => overview?.questionsBySubject?.[entry.key] || 0));
                const style = colorClasses[subject.color];
                return (
                  <motion.button
                    key={subject.key}
                    onClick={() => onNavigateToQuiz(subject.title)}
                    whileHover={{ y: -3, scale: 1.01 }} whileTap={{ scale: 0.99 }}
                    className={`group relative overflow-hidden rounded-[20px] border border-slate-100 bg-gradient-to-br ${style.glow} to-white p-4 text-left transition hover:border-slate-200 hover:shadow-md`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className={`flex h-10 w-10 items-center justify-center rounded-[14px] ${style.icon}`}><Icon className="h-5 w-5" /></div>
                      <ArrowUpRight className="h-4 w-4 text-slate-300 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-slate-700" />
                    </div>
                    <div className="mt-4 flex items-end justify-between gap-2">
                      <div>
                        <div className="text-sm font-extrabold text-slate-900">{subject.title}</div>
                        <div className="mt-0.5 text-[10px] text-slate-500">{subject.note}</div>
                      </div>
                      <div className="text-right"><div className="text-lg font-extrabold tracking-tight text-slate-900">{loadingOverview ? '—' : number(count)}</div><div className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">questions</div></div>
                    </div>
                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100"><motion.div initial={{ width: 0 }} animate={{ width: `${Math.max(4, (count / maximum) * 100)}%` }} transition={{ duration: 0.8, delay: 0.25 + index * 0.08 }} className={`h-full rounded-full ${style.bar}`} /></div>
                  </motion.button>
                );
              })}
            </div>
            <button onClick={() => onNavigateToQuiz()} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 py-3 text-xs font-bold text-slate-600 transition hover:border-lime-200 hover:bg-lime-50 hover:text-lime-900 sm:hidden">Browse chapters in Quiz Mode <ArrowRight className="h-3.5 w-3.5" /></button>
          </motion.section>
        </div>

        {/* Right rail: weekly activity + quick study tools */}
        <div className="space-y-5">
          <motion.section className="z-soft-card rounded-[26px] border border-white bg-white p-5 sm:p-6" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.16, duration: 0.5 }}>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Consistency tracker</div>
                <h2 className="mt-1 text-lg font-extrabold tracking-[-0.04em] text-slate-900">Study activity</h2>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime-50 text-lime-700"><Activity className="h-4 w-4" /></div>
            </div>
            <div className="mt-5 flex items-end justify-between">
              <div><span className="text-3xl font-extrabold tracking-[-0.06em] text-slate-900">{currentWeekCount}</span><span className="ml-2 text-xs text-slate-400">tests this week</span></div>
              <div className="rounded-full bg-lime-50 px-2.5 py-1 text-[10px] font-bold text-lime-800">{weekLabel}</div>
            </div>
            <div className="mt-5 flex h-[118px] items-end justify-between gap-2 border-b border-slate-100 pb-2">
              {weekDays.map((day, index) => {
                const count = testsByDate.get(localDateKey(day)) || 0;
                const isToday = localDateKey(day) === localDateKey(today);
                const height = count === 0 ? 12 : Math.min(100, 24 + count * 25);
                return (
                  <div key={localDateKey(day)} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                    <div className="flex h-[88px] w-full items-end justify-center rounded-full bg-slate-50">
                      <motion.div initial={{ height: 0 }} animate={{ height: `${height}%` }} transition={{ duration: 0.65, delay: index * 0.06 }} className={`w-[58%] min-w-[12px] rounded-full ${count ? 'bg-lime-400' : 'bg-slate-200'} ${isToday ? 'ring-4 ring-lime-100' : ''}`} />
                    </div>
                    <span className={`text-[9px] font-semibold ${isToday ? 'text-lime-800' : 'text-slate-400'}`}>{day.toLocaleDateString('en-IN', { weekday: 'short' })}</span>
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex items-center justify-between text-[10px] text-slate-400">
              <button onClick={() => setCalendarOffset((value) => value - 1)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-slate-50 hover:text-slate-700"><ChevronLeft className="h-3.5 w-3.5" /> Previous</button>
              <button onClick={() => setCalendarOffset(0)} disabled={calendarOffset === 0} className="rounded-lg px-2 py-1 font-semibold text-lime-800 hover:bg-lime-50 disabled:opacity-35">This week</button>
              <button onClick={() => setCalendarOffset((value) => Math.min(0, value + 1))} disabled={calendarOffset === 0} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-slate-50 hover:text-slate-700 disabled:opacity-35">Next <ChevronRight className="h-3.5 w-3.5" /></button>
            </div>
          </motion.section>

          <motion.section className="z-soft-card rounded-[26px] border border-white bg-white p-5 sm:p-6" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.24, duration: 0.5 }}>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Make today count</div>
                <h2 className="mt-1 text-lg font-extrabold tracking-[-0.04em] text-slate-900">Quick study moves</h2>
              </div>
              <Target className="h-5 w-5 text-lime-600" />
            </div>
            <div className="space-y-2.5">
              <motion.button whileHover={{ x: 3 }} onClick={onNavigateToCreateTest} className="group flex w-full items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 p-3 text-left transition hover:border-lime-200 hover:bg-lime-50/60">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-lime-100 text-lime-800"><BrainCircuit className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1"><span className="block text-xs font-extrabold text-slate-800">Build a custom test</span><span className="mt-0.5 block text-[10px] text-slate-400">Choose subject, chapters and difficulty</span></span>
                <ArrowRight className="h-4 w-4 text-slate-300 transition group-hover:text-lime-800" />
              </motion.button>
              <motion.button whileHover={{ x: 3 }} onClick={() => onNavigateToQuiz()} className="group flex w-full items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 p-3 text-left transition hover:border-sky-200 hover:bg-sky-50/60">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-800"><LibraryBig className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1"><span className="block text-xs font-extrabold text-slate-800">Explore Quiz Mode</span><span className="mt-0.5 block text-[10px] text-slate-400">Practise questions chapter by chapter</span></span>
                <ArrowRight className="h-4 w-4 text-slate-300 transition group-hover:text-sky-800" />
              </motion.button>
            </div>
            <div className="mt-4 rounded-2xl bg-[#f1f8e8] p-4">
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.12em] text-lime-900"><Sparkles className="h-3.5 w-3.5" /> A gentle reminder</div>
              <p className="mt-2 text-xs leading-5 text-lime-950/75">Don’t aim for a perfect day. Aim for one focused session you can repeat tomorrow.</p>
            </div>
          </motion.section>
        </div>
      </div>

      {/* Quick launch presets */}
      <motion.section className="mt-6" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.28, duration: 0.5 }}>
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div><div className="text-[10px] font-bold uppercase tracking-[0.16em] text-lime-700">Ready when you are</div><h2 className="mt-1 text-xl font-extrabold tracking-[-0.045em] text-slate-900 sm:text-2xl">Choose your next session</h2><p className="mt-1 text-xs text-slate-500">Quick-start a familiar format or build your own.</p></div>
          <button onClick={onNavigateToCreateTest} className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[11px] font-bold text-slate-700 shadow-sm transition hover:border-lime-200 hover:text-lime-800 sm:self-auto">Customise test <ArrowUpRight className="h-3.5 w-3.5" /></button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {presets.map((preset, index) => {
            const Icon = preset.icon;
            const isLoading = quickLaunchLoading === preset.title || quickLaunchLoading === (preset.id === 'neet-full' ? 'NEET Official Mock Test (180 Qs)' : preset.id === 'hard-pool' ? 'High-Yield Hard Challenge (45 Qs)' : preset.id === 'physics' ? 'Physics Core Sprint (45 Qs)' : 'Biology Sprint (90 Qs)');
            const tone = preset.accent === 'lime' ? 'bg-lime-100 text-lime-800' : preset.accent === 'violet' ? 'bg-violet-100 text-violet-800' : preset.accent === 'sky' ? 'bg-sky-100 text-sky-800' : 'bg-emerald-100 text-emerald-800';
            return (
              <motion.article key={preset.id} whileHover={{ y: -5 }} transition={{ type: 'spring', stiffness: 300, damping: 22 }} className="z-soft-card flex flex-col rounded-[22px] border border-white bg-white p-5">
                <div className="flex items-start justify-between"><span className={`flex h-10 w-10 items-center justify-center rounded-[14px] ${tone}`}><Icon className="h-5 w-5" /></span><span className="rounded-full bg-slate-50 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.1em] text-slate-400">{preset.eyebrow}</span></div>
                <h3 className="mt-4 text-[15px] font-extrabold tracking-tight text-slate-900">{preset.title}</h3>
                <p className="mt-1 min-h-[48px] text-[11px] leading-5 text-slate-500">{preset.text}</p>
                <div className="mt-4 flex items-center gap-3 border-t border-slate-100 pt-3 text-[10px] font-semibold text-slate-500"><span className="inline-flex items-center gap-1"><BookOpen className="h-3 w-3" />{preset.questions}</span><span className="inline-flex items-center gap-1"><Clock3 className="h-3 w-3" />{preset.time}</span></div>
                <motion.button whileTap={{ scale: 0.98 }} onClick={preset.action} disabled={!!quickLaunchLoading} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-3 py-3 text-[11px] font-bold text-white shadow-sm transition hover:bg-lime-800 disabled:cursor-wait disabled:opacity-70">
                  {isLoading ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Preparing session...</> : <>{preset.label} <ArrowRight className="h-3.5 w-3.5" /></>}
                </motion.button>
              </motion.article>
            );
          })}
        </div>
        <AnimatePresence>
          {launchError && <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"><RefreshCw className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span className="flex-1 leading-5">{launchError}</span><button onClick={() => setLaunchError(null)} className="font-bold underline underline-offset-2">Dismiss</button></motion.div>}
        </AnimatePresence>
      </motion.section>

      {/* Recent tests */}
      {pastTests.length > 0 && (
        <motion.section className="z-soft-card mt-6 rounded-[26px] border border-white bg-white p-5 sm:p-6" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.34, duration: 0.5 }}>
          <div className="mb-4 flex items-end justify-between gap-3"><div><div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Look how far you’ve come</div><h2 className="mt-1 text-lg font-extrabold tracking-[-0.04em] text-slate-900">Recent practice</h2></div><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700"><Award className="h-4 w-4" /></div></div>
          <div className="divide-y divide-slate-100">
            {pastTests.slice(0, 4).map((session, index) => (
              <motion.div key={session.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.38 + index * 0.06 }} className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 items-center gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-lime-50 text-lime-800"><GraduationCap className="h-5 w-5" /></div><div className="min-w-0"><div className="truncate text-xs font-extrabold text-slate-800">{session.title}</div><div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-400"><span>{new Date(session.completedAt || session.startedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span><span>·</span><span>{session.questions.length} questions</span><span>·</span><span>{session.result?.accuracy ?? 0}% accuracy</span></div></div></div>
                <div className="flex items-center justify-between gap-3 sm:justify-end"><div className="text-right"><div className="text-sm font-extrabold text-slate-900">{session.result?.totalScore ?? '—'} <span className="text-[10px] font-medium text-slate-400">/ {session.result?.maxScore ?? '—'}</span></div><div className="text-[9px] uppercase tracking-wider text-slate-400">Score</div></div><button onClick={() => onViewPastResult(session)} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-2 text-[10px] font-bold text-slate-700 transition hover:bg-lime-100 hover:text-lime-900">View report <ArrowUpRight className="h-3 w-3" /></button></div>
              </motion.div>
            ))}
          </div>
        </motion.section>
      )}
    </div>
  );
};
