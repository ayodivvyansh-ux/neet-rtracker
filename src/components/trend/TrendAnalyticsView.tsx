/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity, BarChart3, BookOpen, CheckCircle2, ChevronRight,
  CircleHelp, Layers, Loader2, Search, Target, TrendingUp
} from 'lucide-react';
import type { Subject } from '../../types';
import { fetchStudentInsights } from '../../services/socialService';
import type { InsightSubject, InsightTopic, StudentInsights } from '../../services/socialService';
import type { QuizExamSource } from '../../services/chapterQuizService';

interface TrendAnalyticsViewProps {
  onStartPractice: (subject: Subject, chapter: string, examSource?: QuizExamSource) => void;
}

const SUBJECT_LABELS: Record<string, Subject> = {
  PHYSICS: 'Physics', CHEMISTRY: 'Chemistry', BOTANY: 'Botany', ZOOLOGY: 'Zoology'
};
const SUBJECT_TONES: Record<string, { chip: string; bar: string; dot: string; stroke: string }> = {
  PHYSICS: { chip: 'bg-sky-50 text-sky-700', bar: 'bg-sky-500', dot: 'bg-sky-500', stroke: '#2563eb' },
  CHEMISTRY: { chip: 'bg-violet-50 text-violet-700', bar: 'bg-violet-500', dot: 'bg-violet-500', stroke: '#8b5cf6' },
  BOTANY: { chip: 'bg-emerald-50 text-emerald-700', bar: 'bg-emerald-500', dot: 'bg-emerald-500', stroke: '#16a34a' },
  ZOOLOGY: { chip: 'bg-amber-50 text-amber-700', bar: 'bg-amber-500', dot: 'bg-amber-500', stroke: '#f59e0b' }
};

type YearFilter = 'ALL' | 'LAST_3' | 'LAST_5' | 'LATEST' | `YEAR:${number}`;
type SortBy = 'questions' | 'attempts' | 'accuracy' | 'name';

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-IN').format(value || 0);
}


function sumYearCounts(topic: InsightTopic, years: number[]): number {
  if (years.length === 0) return topic.allYearQuestionCount;
  return years.reduce((total, year) => total + Number(topic.yearlyFrequency[String(year)] || 0), 0);
}

function getAccuracy(correct: number, incorrect: number): number {
  return correct + incorrect > 0 ? Math.round((correct / (correct + incorrect)) * 100) : 0;
}

export const TrendAnalyticsView: React.FC<TrendAnalyticsViewProps> = ({ onStartPractice }) => {
  const [examSource, setExamSource] = useState<QuizExamSource>('NEET');
  const [yearFilter, setYearFilter] = useState<YearFilter>('ALL');
  const [selectedSubject, setSelectedSubject] = useState('ALL');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('questions');
  const [selectedTopicKey, setSelectedTopicKey] = useState('');
  const [insights, setInsights] = useState<StudentInsights | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Load the complete historical dataset once per exam. Year presets are then
  // calculated from the per-topic year counts returned by the database.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    setYearFilter('ALL');
    setSelectedSubject('ALL');
    setSearch('');
    fetchStudentInsights(examSource, null)
      .then((data) => {
        if (!cancelled) {
          setInsights(data);
          setSelectedTopicKey(data.topics[0] ? `${data.topics[0].subject}:${data.topics[0].chapterSlug}` : '');
        }
      })
      .catch((err: any) => { if (!cancelled) setError(err?.message || 'Could not load insights.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [examSource]);

  const years = insights?.years || [];
  const activeYears = useMemo(() => {
    if (yearFilter === 'ALL') return years;
    if (yearFilter === 'LATEST') return years.slice(0, 1);
    if (yearFilter === 'LAST_3') return years.slice(0, 3);
    if (yearFilter === 'LAST_5') return years.slice(0, 5);
    if (yearFilter.startsWith('YEAR:')) return [Number(yearFilter.slice(5))];
    return years;
  }, [years, yearFilter]);

  const yearLabel = useMemo(() => {
    if (yearFilter === 'ALL') return 'All years (historical)';
    if (activeYears.length === 1) return `${activeYears[0]} only`;
    if (activeYears.length > 1) return `Last ${activeYears.length} years (${Math.min(...activeYears)}–${Math.max(...activeYears)})`;
    return 'No years available';
  }, [activeYears, yearFilter]);

  const periodTopics = useMemo(() => (insights?.topics || []).map((topic) => ({
    ...topic,
    questionCount: sumYearCounts(topic, activeYears),
    weightagePercent: 0
  })).map((topic, _index, rows) => ({
    ...topic,
    weightagePercent: rows.reduce((sum, row) => sum + row.questionCount, 0) > 0
      ? Math.round((topic.questionCount / rows.reduce((sum, row) => sum + row.questionCount, 0)) * 10000) / 100
      : 0
  })), [insights, activeYears]);

  const totalQuestions = periodTopics.reduce((sum, topic) => sum + topic.questionCount, 0);
  const totalTopics = periodTopics.length;

  const subjectRows: InsightSubject[] = useMemo(() => {
    const groups = new Map<string, InsightSubject>();
    periodTopics.forEach((topic) => {
      const row = groups.get(topic.subject) || {
        subject: topic.subject, topicCount: 0, questionCount: 0,
        attempts: 0, correctCount: 0, incorrectCount: 0, accuracy: 0
      };
      row.topicCount += 1;
      row.questionCount += topic.questionCount;
      row.attempts += topic.attempts;
      row.correctCount += topic.correctCount;
      row.incorrectCount += topic.incorrectCount;
      row.accuracy = getAccuracy(row.correctCount, row.incorrectCount);
      groups.set(topic.subject, row);
    });
    return Array.from(groups.values()).sort((a, b) => a.subject.localeCompare(b.subject));
  }, [periodTopics]);

  const filteredTopics = useMemo(() => {
    const rows = periodTopics.filter((topic) => {
      const subjectMatches = selectedSubject === 'ALL' || topic.subject === selectedSubject;
      const searchMatches = !search.trim() || topic.chapterName.toLowerCase().includes(search.trim().toLowerCase());
      return subjectMatches && searchMatches;
    });
    return rows.sort((a, b) => {
      if (sortBy === 'attempts') return b.attempts - a.attempts || a.chapterName.localeCompare(b.chapterName);
      if (sortBy === 'accuracy') return b.accuracy - a.accuracy || b.attempts - a.attempts;
      if (sortBy === 'name') return a.chapterName.localeCompare(b.chapterName);
      return b.questionCount - a.questionCount || a.chapterName.localeCompare(b.chapterName);
    });
  }, [periodTopics, selectedSubject, search, sortBy]);

  const selectedTopic: InsightTopic | null = useMemo(() => {
    const match = filteredTopics.find((topic) => `${topic.subject}:${topic.chapterSlug}` === selectedTopicKey);
    return match || filteredTopics[0] || null;
  }, [filteredTopics, selectedTopicKey]);

  const topTopics = useMemo(() => periodTopics
    .filter((topic) => topic.questionCount > 0)
    .sort((a, b) => b.questionCount - a.questionCount || a.chapterName.localeCompare(b.chapterName))
    .slice(0, 15), [periodTopics]);
  const maxTopQuestions = Math.max(1, ...topTopics.map((topic) => topic.questionCount));
  const subjectDistribution = subjectRows.filter((row) => row.questionCount > 0);
  const maxDayAttempts = Math.max(1, ...(insights?.activity.days || []).map((day) => day.attempts));
  const activeDays = Math.max(0, Math.min(7, insights?.activity.activeDays || 0));
  const circumference = 2 * Math.PI * 43;
  const dashOffset = circumference * (1 - activeDays / 7);
  const correctTotal = subjectRows.reduce((sum, row) => sum + row.correctCount, 0);
  const incorrectTotal = subjectRows.reduce((sum, row) => sum + row.incorrectCount, 0);
  const totalAttempts = subjectRows.reduce((sum, row) => sum + row.attempts, 0);
  const totalAccuracy = correctTotal + incorrectTotal > 0 ? Math.round((correctTotal / (correctTotal + incorrectTotal)) * 100) : null;
  const highestChapter = topTopics[0] || null;

  const selectTopic = (topic: InsightTopic) => setSelectedTopicKey(`${topic.subject}:${topic.chapterSlug}`);
  const selectChartTopic = (topic: InsightTopic) => {
    setSelectedSubject(topic.subject);
    setSearch('');
    selectTopic(topic);
  };
  const startSelectedTopic = () => {
    if (!selectedTopic) return;
    const subject = SUBJECT_LABELS[selectedTopic.subject];
    if (subject) onStartPractice(subject, selectedTopic.chapterName, examSource);
  };

  // Donut segments use the same live counts as the subject legend and top-chapter chart.
  const donutSegments = useMemo(() => {
    const total = subjectDistribution.reduce((sum, row) => sum + row.questionCount, 0);
    const radius = 37;
    const ringLength = 2 * Math.PI * radius;
    let offset = 0;
    return subjectDistribution.map((row) => {
      const length = total > 0 ? (row.questionCount / total) * ringLength : 0;
      const segment = {
        ...row,
        color: SUBJECT_TONES[row.subject]?.stroke || '#94a3b8',
        dashArray: `${length} ${Math.max(0, ringLength - length)}`,
        dashOffset: -offset,
        share: total > 0 ? (row.questionCount / total) * 100 : 0
      };
      offset += length;
      return segment;
    });
  }, [subjectDistribution]);

  const applyYearFilter = (filter: YearFilter) => setYearFilter(filter);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-7 font-sans sm:px-6 lg:px-8">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 lg:flex-row lg:items-end">
        <div>
          <span className="inline-flex rounded-full bg-lime-100 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-lime-800">Research & insights</span>
          <h1 className="mt-3 font-editorial-serif text-2xl font-bold text-slate-950 sm:text-3xl">NEET / JEE chapter weightage & trends</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">Explore every subject and chapter, compare historical question distribution, and inspect your own recorded practice performance.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-white p-1">
            {(['NEET', 'JEE_MAIN'] as const).map((exam) => (
              <button key={exam} onClick={() => setExamSource(exam)} className={`rounded-lg px-3.5 py-2 text-xs font-bold transition ${examSource === exam ? 'bg-slate-950 text-white' : 'text-slate-500 hover:bg-slate-50'}`}>
                {exam === 'JEE_MAIN' ? 'JEE Main' : 'NEET (UG)'}
              </button>
            ))}
          </div>
        </div>
      </header>

      {error && <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}</div>}

      {loading && !insights ? (
        <div className="flex items-center justify-center gap-2 rounded-3xl border border-slate-200 bg-white py-24 text-sm text-slate-400"><Loader2 className="h-5 w-5 animate-spin" /> Loading live question-bank insights…</div>
      ) : (
        <>
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div><p className="text-xs font-bold text-slate-800">Quick year presets</p><p className="mt-1 text-[10px] text-slate-400">Filters use the years actually present in the question bank.</p></div>
              <div className="flex flex-wrap gap-2">
                {([
                  { value: 'ALL' as const, label: 'All years' },
                  { value: 'LAST_3' as const, label: years.length ? `Last 3 (${Math.min(...years.slice(0, 3))}–${Math.max(...years.slice(0, 3))})` : 'Last 3 years' },
                  { value: 'LAST_5' as const, label: years.length ? `Last 5 (${Math.min(...years.slice(0, 5))}–${Math.max(...years.slice(0, 5))})` : 'Last 5 years' },
                  { value: 'LATEST' as const, label: years[0] ? `${years[0]} only` : 'Latest year' }
                ]).map((preset) => (
                  <button key={preset.value} onClick={() => applyYearFilter(preset.value)} className={`rounded-full border px-3 py-2 text-[10px] font-bold transition ${yearFilter === preset.value ? 'border-lime-400 bg-lime-100 text-lime-900' : 'border-slate-200 bg-white text-slate-600 hover:border-lime-300'}`}>
                    {preset.label}
                  </button>
                ))}
                <select
                  aria-label="Choose a specific exam year"
                  value={yearFilter.startsWith('YEAR:') ? yearFilter.slice(5) : 'RANGE'}
                  onChange={(event) => applyYearFilter(event.target.value === 'RANGE' ? 'ALL' : `YEAR:${Number(event.target.value)}`)}
                  className="rounded-full border border-slate-200 bg-white px-3 py-2 text-[10px] font-semibold text-slate-700 outline-none focus:border-lime-400"
                >
                  <option value="RANGE" disabled>Choose one year</option>
                  {years.map((year) => <option key={year} value={year}>{year}</option>)}
                </select>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3">
              <div className="flex items-center gap-2"><span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Subject</span><select value={selectedSubject} onChange={(event) => setSelectedSubject(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700"><option value="ALL">All subjects</option>{subjectRows.map((row) => <option key={row.subject} value={row.subject}>{SUBJECT_LABELS[row.subject] || row.subject}</option>)}</select></div>
              <span className="text-[10px] text-slate-500">Showing <strong className="text-slate-900">{formatNumber(totalQuestions)}</strong> questions · {yearLabel}</span>
            </div>
          </section>

          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-2 text-xs font-semibold text-slate-500"><BookOpen className="h-4 w-4" /> Total questions</div><p className="mt-2 text-3xl font-bold tabular-nums text-slate-950">{formatNumber(totalQuestions)}</p><p className="mt-1 text-[11px] text-slate-400">{yearLabel}</p></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-2 text-xs font-semibold text-slate-500"><Target className="h-4 w-4" /> Top high-yield chapter</div><p className="mt-2 truncate text-lg font-bold text-slate-950">{highestChapter?.chapterName || '—'}</p><p className="mt-1 text-[11px] text-slate-400">{highestChapter ? `${formatNumber(highestChapter.questionCount)} questions · ${highestChapter.weightagePercent.toFixed(2)}% bank share` : 'No data in this filter'}</p></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-2 text-xs font-semibold text-slate-500"><Layers className="h-4 w-4" /> Chapters analyzed</div><p className="mt-2 text-3xl font-bold tabular-nums text-slate-950">{formatNumber(totalTopics)}</p><p className="mt-1 text-[11px] text-slate-400">Across {subjectRows.length} subjects</p></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-2 text-xs font-semibold text-slate-500"><CheckCircle2 className="h-4 w-4" /> Your practice accuracy</div><p className="mt-2 text-3xl font-bold tabular-nums text-slate-950">{totalAccuracy == null ? '—' : `${totalAccuracy}%`}</p><p className="mt-1 text-[11px] text-slate-400">{formatNumber(totalAttempts)} answered questions · all sessions</p></div>
          </section>

          <section className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)]">
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-center justify-between gap-3"><div><h2 className="text-sm font-bold text-slate-950">Top 15 most asked chapters</h2><p className="mt-1 text-xs text-slate-500">Ranked by question count for {yearLabel.toLowerCase()}.</p></div><BarChart3 className="h-4 w-4 text-slate-400" /></div>
              <div className="mt-5 space-y-3">
                {topTopics.length === 0 ? <p className="rounded-xl bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">No chapter questions match this year range.</p> : topTopics.map((topic, index) => {
                  const tone = SUBJECT_TONES[topic.subject] || SUBJECT_TONES.PHYSICS;
                  const isSelected = selectedTopicKey === `${topic.subject}:${topic.chapterSlug}`;
                  return <button key={`${topic.subject}:${topic.chapterSlug}`} onClick={() => selectChartTopic(topic)} className="group grid w-full grid-cols-[20px_minmax(0,1fr)_42px] items-center gap-3 text-left">
                    <span className="text-right text-[10px] font-semibold tabular-nums text-slate-400">{index + 1}</span>
                    <span className="min-w-0"><span className={`mb-1 flex items-center justify-between gap-2 text-[10px] font-semibold ${isSelected ? 'text-slate-950' : 'text-slate-600 group-hover:text-slate-950'}`}><span className="truncate">{topic.chapterName}</span><span className="shrink-0 text-[9px] text-slate-400">{SUBJECT_LABELS[topic.subject] || topic.subject}</span></span><span className="block h-2.5 overflow-hidden rounded-full bg-slate-100"><span className={`block h-full rounded-full transition-all duration-500 ${tone.bar} ${isSelected ? 'ring-2 ring-lime-200' : ''}`} style={{ width: `${Math.max(1, (topic.questionCount / maxTopQuestions) * 100)}%` }} /></span></span>
                    <span className="text-right text-[10px] font-bold tabular-nums text-slate-700">{formatNumber(topic.questionCount)}</span>
                  </button>;
                })}
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-center justify-between gap-3"><div><h2 className="text-sm font-bold text-slate-950">Subject weightage distribution</h2><p className="mt-1 text-xs text-slate-500">Share of questions in the selected year range.</p></div><TrendingUp className="h-4 w-4 text-slate-400" /></div>
              <div className="mt-5 flex flex-col items-center gap-5 sm:flex-row xl:flex-col 2xl:flex-row">
                <div className="relative h-48 w-48 shrink-0">
                  <svg viewBox="0 0 100 100" className="h-full w-full" role="img" aria-label="Donut chart of question distribution by subject">
                    <circle cx="50" cy="50" r="37" fill="none" stroke="#f1f5f9" strokeWidth="15" />
                    {donutSegments.map((segment) => <circle key={segment.subject} cx="50" cy="50" r="37" fill="none" stroke={segment.color} strokeWidth="15" strokeDasharray={segment.dashArray} strokeDashoffset={segment.dashOffset} transform="rotate(-90 50 50)" className="transition-all duration-500" />)}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center"><span className="text-2xl font-bold tabular-nums text-slate-950">{formatNumber(totalQuestions)}</span><span className="mt-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-400">Questions</span></div>
                </div>
                <div className="min-w-0 flex-1 space-y-2.5">
                  {subjectDistribution.length === 0 ? <p className="text-xs text-slate-400">No subject distribution for this range.</p> : subjectDistribution.map((row) => {
                    const segment = donutSegments.find((item) => item.subject === row.subject);
                    const active = selectedSubject === row.subject;
                    return <button key={row.subject} onClick={() => setSelectedSubject(active ? 'ALL' : row.subject)} className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left transition ${active ? 'bg-lime-50 ring-1 ring-lime-200' : 'hover:bg-slate-50'}`}><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: segment?.color }} /><span className="min-w-0 flex-1"><span className="block text-[11px] font-bold text-slate-800">{SUBJECT_LABELS[row.subject] || row.subject}</span><span className="block text-[9px] text-slate-400">{formatNumber(row.questionCount)} questions</span></span><span className="text-xs font-bold tabular-nums text-slate-800">{(segment?.share || 0).toFixed(1)}%</span></button>;
                  })}
                </div>
              </div>
              <p className="mt-4 rounded-xl bg-slate-50 p-3 text-[10px] leading-5 text-slate-500">Distribution is calculated from questions currently stored in the selected exam bank. It is historical coverage, not a prediction of the next paper.</p>
            </div>
          </section>

          <section className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(300px,0.8fr)]">
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-start justify-between gap-3"><div><h2 className="text-sm font-bold text-slate-950">Your weekly consistency</h2><p className="mt-1 text-xs text-slate-500">Unique days with at least one answer recorded in the last 7 days.</p></div><span className="rounded-full bg-lime-50 px-2.5 py-1 text-[10px] font-bold text-lime-800">Last 7 days</span></div>
              <div className="mt-5 flex flex-col items-center gap-7 sm:flex-row sm:items-center">
                <div className="relative h-36 w-36 shrink-0">
                  <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" role="img" aria-label={`${activeDays} active days out of 7`}>
                    <circle cx="50" cy="50" r="43" fill="none" stroke="#e8efd9" strokeWidth="9" />
                    <circle cx="50" cy="50" r="43" fill="none" stroke="#9bd83c" strokeWidth="9" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={dashOffset} className="transition-all duration-700" />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center"><span className="text-4xl font-bold tabular-nums tracking-tight text-slate-950">{activeDays}<span className="text-lg text-slate-400">/7</span></span><span className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">Active days</span></div>
                </div>
                <div className="min-w-0 w-full flex-1">
                  <div className="mb-3 flex items-end justify-between"><div><p className="text-2xl font-bold tabular-nums text-slate-950">{formatNumber(insights?.activity.totalAttempts || 0)}</p><p className="text-[11px] text-slate-500">Questions answered this week</p></div><Activity className="h-5 w-5 text-lime-600" /></div>
                  <div className="grid grid-cols-7 items-end gap-2">{(insights?.activity.days || []).map((day) => {
                    const height = day.attempts > 0 ? Math.max(8, (day.attempts / maxDayAttempts) * 66) : 4;
                    const isToday = day.date === new Date().toISOString().slice(0, 10);
                    return <div key={day.date} className="flex min-w-0 flex-col items-center gap-2"><span className="text-[9px] font-semibold tabular-nums text-slate-400">{day.attempts || ''}</span><div className="flex h-[70px] w-full items-end justify-center"><div style={{ height: `${height}px` }} className={`w-full max-w-7 rounded-t-md transition-all ${day.attempts ? 'bg-lime-400' : 'bg-slate-100'}`} /></div><span className={`text-[9px] font-bold ${isToday ? 'text-slate-950' : 'text-slate-400'}`}>{day.dayLabel.slice(0, 2)}</span></div>;
                  })}</div>
                  <p className="mt-3 text-[10px] text-slate-400">Unattempted CBT questions do not count as study activity.</p>
                </div>
              </div>
            </div>
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-center justify-between"><div><h2 className="text-sm font-bold text-slate-950">Subject performance</h2><p className="mt-1 text-xs text-slate-500">Your actual practice attempts across all years.</p></div><Target className="h-4 w-4 text-slate-400" /></div>
              <div className="mt-4 space-y-2">{subjectRows.map((row) => {
                const tone = SUBJECT_TONES[row.subject] || SUBJECT_TONES.PHYSICS;
                const selected = selectedSubject === row.subject;
                return <button key={row.subject} onClick={() => setSelectedSubject(selected ? 'ALL' : row.subject)} className={`w-full rounded-xl border p-3 text-left transition ${selected ? 'border-lime-300 bg-lime-50/60' : 'border-slate-100 hover:border-slate-200 hover:bg-slate-50'}`}><div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${tone.dot}`} /><span className="text-xs font-bold text-slate-800">{SUBJECT_LABELS[row.subject] || row.subject}</span></div><span className="text-[10px] text-slate-400">{row.topicCount} topics</span></div><div className="mt-2 flex items-center justify-between text-[10px] text-slate-500"><span>{formatNumber(row.questionCount)} questions in filter</span><span>{row.attempts ? `${row.accuracy}% accuracy` : 'Not attempted yet'}</span></div></button>;
              })}</div>
              <button onClick={() => setSelectedSubject('ALL')} className="mt-3 text-[11px] font-bold text-lime-700 hover:text-lime-800">View all subjects <ChevronRight className="ml-1 inline h-3.5 w-3.5" /></button>
            </div>
          </section>

          <section className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(300px,0.7fr)]">
            <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 p-5 sm:p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h2 className="text-sm font-bold text-slate-950">All topics & chapters</h2><p className="mt-1 text-xs text-slate-500">{filteredTopics.length} of {totalTopics} chapters · every chapter stays searchable</p></div><div className="flex flex-wrap gap-2"><div className="relative min-w-[180px] flex-1"><Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search every chapter…" className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-[11px] outline-none focus:border-lime-400" /></div><select value={selectedSubject} onChange={(event) => setSelectedSubject(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700"><option value="ALL">All subjects</option>{subjectRows.map((row) => <option key={row.subject} value={row.subject}>{SUBJECT_LABELS[row.subject] || row.subject}</option>)}</select><select value={sortBy} onChange={(event) => setSortBy(event.target.value as SortBy)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700"><option value="questions">Most questions</option><option value="attempts">Most attempted</option><option value="accuracy">Highest accuracy</option><option value="name">A–Z</option></select></div></div>
              </div>
              <div className="max-h-[680px] divide-y divide-slate-100 overflow-y-auto">{filteredTopics.length === 0 ? <div className="px-6 py-14 text-center"><CircleHelp className="mx-auto h-6 w-6 text-slate-300" /><p className="mt-2 text-xs text-slate-500">No chapters match this search.</p></div> : filteredTopics.map((topic) => {
                const isSelected = selectedTopic && selectedTopic.chapterSlug === topic.chapterSlug && selectedTopic.subject === topic.subject;
                const tone = SUBJECT_TONES[topic.subject] || SUBJECT_TONES.PHYSICS;
                return <button key={`${topic.subject}:${topic.chapterSlug}`} onClick={() => selectTopic(topic)} className={`flex w-full items-center gap-3 px-5 py-3.5 text-left transition sm:px-6 ${isSelected ? 'bg-lime-50/70' : 'hover:bg-slate-50'}`}><span className={`h-2 w-2 shrink-0 rounded-full ${tone.dot}`} /><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="truncate text-xs font-bold text-slate-900">{topic.chapterName}</span><span className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold ${tone.chip}`}>{SUBJECT_LABELS[topic.subject] || topic.subject}</span></div><p className="mt-1 text-[10px] text-slate-400">{topic.attempts ? `${topic.attempts} attempts · ${topic.correctCount} correct · ${topic.incorrectCount} incorrect` : 'No recorded attempts yet'}</p></div><div className="shrink-0 text-right"><p className="text-xs font-bold tabular-nums text-slate-800">{formatNumber(topic.questionCount)}</p><p className="text-[9px] text-slate-400">questions</p></div><ChevronRight className={`h-4 w-4 shrink-0 ${isSelected ? 'text-lime-700' : 'text-slate-300'}`} /></button>;
              })}</div>
            </div>

            <aside className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              {!selectedTopic ? <div className="py-14 text-center"><BookOpen className="mx-auto h-6 w-6 text-slate-300" /><p className="mt-2 text-xs text-slate-500">Select a chapter to inspect its history.</p></div> : <>
                <div className="flex items-start justify-between gap-3"><div><span className={`inline-flex rounded-md px-2 py-1 text-[9px] font-bold uppercase ${SUBJECT_TONES[selectedTopic.subject]?.chip || 'bg-slate-100 text-slate-600'}`}>{SUBJECT_LABELS[selectedTopic.subject] || selectedTopic.subject}</span><h2 className="mt-2 text-base font-bold leading-snug text-slate-950">{selectedTopic.chapterName}</h2><p className="mt-1 text-[10px] text-slate-400">{examSource === 'JEE_MAIN' ? 'JEE Main' : 'NEET'} question-bank breakdown</p></div><span className="rounded-xl bg-lime-50 p-2 text-lime-700"><BookOpen className="h-4 w-4" /></span></div>
                <div className="mt-5 grid grid-cols-2 gap-2"><div className="rounded-xl bg-slate-50 p-3"><p className="text-[9px] font-bold uppercase text-slate-400">Questions</p><p className="mt-1 text-xl font-bold tabular-nums text-slate-950">{formatNumber(selectedTopic.questionCount)}</p><p className="text-[9px] text-slate-400">{yearLabel}</p></div><div className="rounded-xl bg-slate-50 p-3"><p className="text-[9px] font-bold uppercase text-slate-400">Bank share</p><p className="mt-1 text-xl font-bold tabular-nums text-slate-950">{selectedTopic.weightagePercent.toFixed(2)}%</p><p className="text-[9px] text-slate-400">Of filtered bank</p></div></div>
                <div className="mt-5"><div className="flex items-center justify-between"><h3 className="text-xs font-bold text-slate-800">Your practice record</h3><span className="text-[10px] text-slate-400">All sessions</span></div><div className="mt-3 grid grid-cols-3 gap-2"><div className="rounded-xl border border-slate-100 p-2.5"><p className="text-[9px] text-slate-400">Attempts</p><p className="mt-1 text-lg font-bold tabular-nums text-slate-900">{selectedTopic.attempts}</p></div><div className="rounded-xl border border-slate-100 p-2.5"><p className="text-[9px] text-slate-400">Correct</p><p className="mt-1 text-lg font-bold tabular-nums text-emerald-700">{selectedTopic.correctCount}</p></div><div className="rounded-xl border border-slate-100 p-2.5"><p className="text-[9px] text-slate-400">Accuracy</p><p className="mt-1 text-lg font-bold tabular-nums text-slate-900">{selectedTopic.attempts ? `${selectedTopic.accuracy}%` : '—'}</p></div></div></div>
                <div className="mt-5"><div className="flex items-center justify-between"><h3 className="text-xs font-bold text-slate-800">Year-wise PYQ count</h3><span className="text-[9px] text-slate-400">Actual stored questions</span></div><div className="mt-3 max-h-72 space-y-2 overflow-y-auto">{Object.entries(selectedTopic.yearlyFrequency).sort(([a], [b]) => Number(a) - Number(b)).map(([year, count]) => {
                  const max = Math.max(1, ...Object.values(selectedTopic.yearlyFrequency));
                  return <div key={year} className="grid grid-cols-[36px_minmax(0,1fr)_30px] items-center gap-2"><span className="text-[9px] tabular-nums text-slate-400">{year}</span><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-lime-400" style={{ width: `${(count / max) * 100}%` }} /></div><span className="text-right text-[9px] font-semibold tabular-nums text-slate-600">{count}</span></div>;
                })}</div></div>
                <div className="mt-5 rounded-xl border border-amber-100 bg-amber-50/60 p-3"><p className="text-[10px] leading-5 text-amber-900">Bank share describes this chapter’s share of questions currently stored for the selected exam and year range. It is not a prediction of the next exam’s weightage.</p></div>
                <button onClick={startSelectedTopic} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-3 text-xs font-bold text-white transition hover:bg-slate-800"><BookOpen className="h-4 w-4 text-lime-300" /> Practice this chapter</button>
              </>}
            </aside>
          </section>
        </>
      )}
    </div>
  );
};
