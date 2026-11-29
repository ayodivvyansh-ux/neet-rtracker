import React, { useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  Activity, Award, BarChart3, BookOpen, CalendarDays, CheckCircle2, ChevronRight,
  Clock3, Flame, Gauge, GraduationCap, KeyRound, LockKeyhole, LogOut, Mail,
  Save, ShieldCheck, Sparkles, Target, TrendingDown, TrendingUp, AlertTriangle,
  RefreshCw
} from 'lucide-react';
import type { CbtTestSession } from '../../types';
import { getSavedTestHistory } from '../../services/questionBankService';
import {
  fetchStudentProfile,
  fetchStudentProfileAnalytics,
  saveStudentProfile,
  type ProfileAnalytics,
  type StudentProfileRecord
} from '../../services/profileService';
import {
  sendPasswordReset,
  signOut,
  updateAccountPassword
} from '../../services/auth';

interface StudentProfileViewProps {
  authUser: User | null;
  onSignOut: () => void;
  onViewPastResult: (session: CbtTestSession) => void;
}

const SUBJECT_LABELS: Record<string, string> = {
  PHYSICS: 'Physics', CHEMISTRY: 'Chemistry', BOTANY: 'Botany', ZOOLOGY: 'Zoology'
};

const SUBJECT_TONES: Record<string, { bar: string; soft: string; text: string }> = {
  PHYSICS: { bar: 'bg-indigo-500', soft: 'bg-indigo-50', text: 'text-indigo-700' },
  CHEMISTRY: { bar: 'bg-amber-500', soft: 'bg-amber-50', text: 'text-amber-700' },
  BOTANY: { bar: 'bg-emerald-500', soft: 'bg-emerald-50', text: 'text-emerald-700' },
  ZOOLOGY: { bar: 'bg-rose-500', soft: 'bg-rose-50', text: 'text-rose-700' }
};

const number = (value: number | null | undefined) => Number.isFinite(Number(value)) ? Number(value) : 0;
const initials = (value: string) => value.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() || '').join('') || 'Z';
const formatMinutes = (seconds: number) => {
  const mins = Math.round(seconds / 60);
  if (!mins) return '—';
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
};
const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

export const StudentProfileView: React.FC<StudentProfileViewProps> = ({ authUser, onSignOut, onViewPastResult }) => {
  const [profile, setProfile] = useState<StudentProfileRecord | null>(null);
  const [analytics, setAnalytics] = useState<ProfileAnalytics | null>(null);
  const [localSessions, setLocalSessions] = useState<CbtTestSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [showProfileEditor, setShowProfileEditor] = useState(false);
  const [showPasswordEditor, setShowPasswordEditor] = useState(false);

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [targetExam, setTargetExam] = useState<'NEET' | 'JEE_MAIN'>('NEET');
  const [targetYear, setTargetYear] = useState('2027');
  const [targetScore, setTargetScore] = useState('');
  const [dailyGoalHours, setDailyGoalHours] = useState('4');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const sessionById = useMemo(() => new Map(localSessions.map((session) => [session.id, session])), [localSessions]);
  const accountEmail = authUser?.email || '';
  const profileName = profile?.displayName || authUser?.user_metadata?.display_name || authUser?.user_metadata?.full_name || 'Student';
  const completedTests = analytics?.tests || [];
  const strongestSubjects = (analytics?.subjects || []).filter((subject) => subject.attempts >= 5).sort((a, b) => b.accuracy - a.accuracy);
  const focusChapters = (analytics?.chapters || []).filter((chapter) => chapter.attempts >= 3 && chapter.correct + chapter.incorrect >= 3).sort((a, b) => a.accuracy - b.accuracy || b.incorrect - a.incorrect).slice(0, 5);
  const strongChapters = (analytics?.chapters || []).filter((chapter) => chapter.attempts >= 5 && chapter.accuracy >= 75).sort((a, b) => b.accuracy - a.accuracy).slice(0, 5);
  const maxChapterAttempts = Math.max(1, ...focusChapters.map((chapter) => chapter.attempts), ...strongChapters.map((chapter) => chapter.attempts));
  const testScores = [...completedTests].reverse();

  const loadData = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const [profileData, analyticsData] = await Promise.all([
        fetchStudentProfile(),
        fetchStudentProfileAnalytics()
      ]);
      setProfile(profileData);
      setAnalytics(analyticsData);
      setUsername(profileData.username || '');
      setDisplayName(profileData.displayName || '');
      setBio(profileData.bio || '');
      setTargetExam(profileData.targetExam || 'NEET');
      setTargetYear(profileData.targetYear ? String(profileData.targetYear) : '');
      setTargetScore(profileData.targetScore != null ? String(profileData.targetScore) : '');
      setDailyGoalHours((number(profileData.dailyStudyGoalMinutes) / 60).toString());
      setLocalSessions(getSavedTestHistory());
    } catch (err: any) {
      setError(err.message || 'Could not load your student profile.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [authUser?.id, authUser?.email, authUser?.email_confirmed_at, authUser?.is_anonymous]);

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSavedNotice('');
    try {
      const updated = await saveStudentProfile({
        username: username.trim().toLowerCase(),
        displayName: displayName.trim(),
        bio: bio.trim(),
        targetExam,
        targetYear: targetYear.trim() ? Number(targetYear) : null,
        targetScore: targetScore.trim() ? Number(targetScore) : null,
        dailyStudyGoalMinutes: Math.round(Number(dailyGoalHours) * 60)
      });
      setProfile(updated);
      setShowProfileEditor(false);
      setSavedNotice('Profile saved. Your analysis will use this goal context.');
    } catch (err: any) {
      setError(err.message || 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleSetPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      setError('Your passwords do not match.');
      return;
    }
    setSaving(true);
    setError('');
    setSavedNotice('');
    try {
      await updateAccountPassword(newPassword);
      setPendingPasswordSetup(false);
      setShowPasswordEditor(false);
      setNewPassword('');
      setConfirmPassword('');
      setSavedNotice('Password saved. Your email account is ready for future sign-ins.');
    } catch (err: any) {
      setError(err.message || 'Could not update your password.');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordResetEmail = async () => {
    if (!accountEmail) return;
    setSaving(true);
    setError('');
    setSavedNotice('');
    try {
      await sendPasswordReset(accountEmail);
      setSavedNotice('Password reset email sent if this address is registered.');
    } catch (err: any) {
      setError(err.message || 'Could not send the password reset email.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await executeSignOut();
  };

  const executeSignOut = async () => {
    setSaving(true);
    setError('');
    try {
      await signOut();
      onSignOut();
    } catch (err: any) {
      setError(err.message || 'Could not sign out.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="mx-auto flex max-w-7xl items-center justify-center px-4 py-24 text-sm text-slate-500"><RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Building your performance report…</div>;
  }

  if (!analytics || !profile) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-14">
        <div className="rounded-3xl border border-amber-200 bg-white p-7 text-center shadow-sm">
          <AlertTriangle className="mx-auto mb-4 h-8 w-8 text-amber-600" />
          <h1 className="font-editorial-serif text-2xl font-bold">Your profile could not load</h1>
          <p className="mt-2 text-sm text-slate-500">{error || 'Please retry in a moment.'}</p>
          <button onClick={() => void loadData(true)} disabled={refreshing} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-slate-950 px-5 py-3 text-xs font-bold text-white"><RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Retry</button>
        </div>
      </div>
    );
  }

  const maturityLabel = analytics.analysis.dataMaturity === 'starting' ? 'Getting started' : analytics.analysis.dataMaturity === 'building' ? 'Early pattern' : 'Established profile';
  const emailConfirmed = Boolean(authUser?.email_confirmed_at);
  const overallAccuracy = number(analytics.overview.accuracy);
  const studyGoalHours = number(profile.dailyStudyGoalMinutes) / 60;

  return (
    <div className="mx-auto max-w-7xl space-y-7 px-4 py-7 font-sans sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-lime-700">Student intelligence</p>
          <h1 className="mt-2 font-editorial-serif text-3xl font-bold tracking-[-0.04em] text-slate-950 sm:text-4xl">Your performance, decoded.</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">A personal report built from your saved chapter quizzes, submitted CBTs, mistakes and revision reviews—not sample stats.</p>
        </div>
        <button onClick={() => void loadData(true)} disabled={refreshing} className="inline-flex items-center justify-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:border-lime-300 sm:self-auto"><RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh analysis</button>
      </div>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}</div>}
      {savedNotice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs leading-5 text-emerald-900">{savedNotice}</div>}

      <section className="overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-6 p-6 md:flex-row md:items-center md:justify-between md:p-8">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[22px] bg-slate-950 text-xl font-black text-lime-300 shadow-lg">{initials(profileName)}</div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-lime-100 px-2.5 py-1 text-[9px] font-black uppercase tracking-[0.14em] text-lime-900">{profile.targetExam === 'JEE_MAIN' ? 'JEE Main' : 'NEET'} {profile.targetYear || ''} aspirant</span>
                <span className={`rounded-full px-2.5 py-1 text-[9px] font-bold ${emailConfirmed ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'}`}>{emailConfirmed ? 'Email verified' : 'Email verification pending'}</span>
              </div>
              <h2 className="mt-2 truncate text-xl font-bold tracking-tight text-slate-950">{profileName}</h2>
              <p className="mt-0.5 truncate text-xs text-slate-500">@{profile.username} {accountEmail ? `· ${accountEmail}` : ''}</p>
              <p className="mt-1 text-[10px] text-slate-400">Member since {formatDate(profile.createdAt)}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="rounded-2xl bg-slate-50 px-4 py-3"><span className="block text-[9px] font-bold uppercase tracking-wider text-slate-400">Target score</span><strong className="mt-1 block text-lg font-black text-slate-900">{profile.targetScore ?? '—'}</strong></div>
            <div className="rounded-2xl bg-slate-50 px-4 py-3"><span className="block text-[9px] font-bold uppercase tracking-wider text-slate-400">Daily goal</span><strong className="mt-1 block text-lg font-black text-slate-900">{studyGoalHours}h</strong></div>
            <div className="col-span-2 rounded-2xl bg-lime-50 px-4 py-3 sm:col-span-1"><span className="block text-[9px] font-bold uppercase tracking-wider text-lime-800">Analysis depth</span><strong className="mt-1 block text-sm font-black text-lime-950">{maturityLabel}</strong></div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-[#fcfdf9] px-6 py-4 md:px-8">
          <p className="max-w-2xl text-[11px] leading-5 text-slate-500">{analytics.analysis.sampleNote}</p>
          <button onClick={() => setShowProfileEditor((value) => !value)} className="rounded-full border border-slate-200 bg-white px-4 py-2 text-[11px] font-bold text-slate-700 transition hover:border-lime-300">{showProfileEditor ? 'Close profile editor' : 'Edit profile & goals'}</button>
        </div>
        {showProfileEditor && (
          <form onSubmit={handleSaveProfile} className="grid gap-4 border-t border-slate-100 bg-white p-6 md:grid-cols-2 md:p-8">
            <Field label="Display name" value={displayName} onChange={setDisplayName} />
            <Field label="Username" value={username} onChange={(value) => setUsername(value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0,24))} />
            <Field label="Bio" value={bio} onChange={setBio} placeholder="A little about your preparation" maxLength={240} />
            <label className="block space-y-1.5"><span className="text-[11px] font-bold text-slate-700">Target exam</span><select value={targetExam} onChange={(event) => setTargetExam(event.target.value as 'NEET' | 'JEE_MAIN')} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm outline-none focus:border-lime-400"><option value="NEET">NEET UG</option><option value="JEE_MAIN">JEE Main</option></select></label>
            <Field label="Target year" value={targetYear} onChange={setTargetYear} placeholder="2027" type="number" />
            <Field label={`Target score (${targetExam === 'NEET' ? 'out of 720' : 'out of 300'})`} value={targetScore} onChange={setTargetScore} placeholder="e.g. 650" type="number" />
            <Field label="Daily study goal (hours)" value={dailyGoalHours} onChange={setDailyGoalHours} type="number" placeholder="4" />
            <div className="flex items-end"><button disabled={saving} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-3 text-xs font-bold text-white transition hover:bg-lime-800 disabled:opacity-60"><Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save profile'}</button></div>
          </form>
        )}
      </section>

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Metric icon={Target} label="Questions answered" value={analytics.overview.totalAnswered.toLocaleString()} detail={`${analytics.overview.correct} correct · ${analytics.overview.incorrect} wrong`} />
        <Metric icon={Gauge} label="Overall accuracy" value={`${overallAccuracy}%`} detail="Correct ÷ correct and incorrect" />
        <Metric icon={GraduationCap} label="Completed mock tests" value={String(analytics.overview.completedMockTests)} detail={analytics.overview.bestMockScore > 0 ? `Best score ${analytics.overview.bestMockScore}` : 'No submitted mock results yet'} />
        <Metric icon={Flame} label="Current study streak" value={`${analytics.activity.currentStreak} days`} detail={`${analytics.activity.activeDaysLast30} active days in the last 30`} />
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <SectionTitle icon={BarChart3} title="Subject performance" subtitle="Accuracy and answered volume, from your actual question attempts." />
          <div className="mt-6 space-y-5">
            {analytics.subjects.map((subject) => {
              const tone = SUBJECT_TONES[subject.subject] || SUBJECT_TONES.PHYSICS;
              return (
                <div key={subject.subject}>
                  <div className="mb-2 flex items-center justify-between gap-3"><div className="flex items-center gap-2"><span className={`rounded-lg px-2.5 py-1 text-[10px] font-black ${tone.soft} ${tone.text}`}>{SUBJECT_LABELS[subject.subject] || subject.subject}</span><span className="text-[10px] text-slate-400">{subject.attempts} attempted</span></div><strong className="text-sm font-black text-slate-900">{subject.accuracy}%</strong></div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${tone.bar} transition-all`} style={{ width: `${Math.max(0, Math.min(100, subject.accuracy))}%` }} /></div>
                  <div className="mt-1.5 flex justify-between text-[9px] text-slate-400"><span>{subject.correct} correct</span><span>{subject.incorrect} incorrect</span></div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <SectionTitle icon={Sparkles} title="Personal performance analysis" subtitle="Patterns inferred from a minimum sample—not generic motivational labels." />
          <div className="mt-5 space-y-3">
            <AnalysisCard tone="green" label="Strongest subject" icon={Award} data={analytics.analysis.strongestSubject ? `${SUBJECT_LABELS[analytics.analysis.strongestSubject.subject] || analytics.analysis.strongestSubject.subject} · ${analytics.analysis.strongestSubject.accuracy}% accuracy across ${analytics.analysis.strongestSubject.attempts} attempts` : 'Need at least 5 attempts in a subject to identify a reliable strength.'} />
            <AnalysisCard tone="rose" label="Priority subject" icon={Target} data={analytics.analysis.focusSubject ? `${SUBJECT_LABELS[analytics.analysis.focusSubject.subject] || analytics.analysis.focusSubject.subject} · ${analytics.analysis.focusSubject.accuracy}% accuracy across ${analytics.analysis.focusSubject.attempts} attempts` : 'More subject-level attempts are needed to identify your main focus.'} />
            <AnalysisCard tone="amber" label="Chapter to revisit" icon={BookOpen} data={analytics.analysis.focusChapter ? `${analytics.analysis.focusChapter.chapterName} (${SUBJECT_LABELS[analytics.analysis.focusChapter.subject] || analytics.analysis.focusChapter.subject}) · ${analytics.analysis.focusChapter.accuracy}% from ${analytics.analysis.focusChapter.attempts} attempts` : 'Answer at least 3 questions in a chapter to receive a chapter-level recommendation.'} />
            <AnalysisCard tone="blue" label="Improvement signal" icon={analytics.improvement.delta >= 0 ? TrendingUp : TrendingDown} data={analytics.analysis.improvementLabel} />
          </div>
        </div>
      </section>

      <section className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <SectionTitle icon={Gauge} title="Difficulty calibration" subtitle="How your accuracy changes across easy, medium and hard questions. This helps distinguish a concept gap from a difficulty jump." />
        {analytics.difficulty.filter((item) => item.difficulty !== 'UNKNOWN').length === 0 ? (
          <EmptyState text="Difficulty patterns will appear after you answer questions that have a difficulty label." />
        ) : (
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {analytics.difficulty.filter((item) => item.difficulty !== 'UNKNOWN').map((item) => {
              const tone = item.difficulty === 'EASY' ? 'bg-emerald-500' : item.difficulty === 'MEDIUM' ? 'bg-amber-500' : 'bg-rose-500';
              return (
                <div key={item.difficulty} className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between gap-2"><span className="text-[10px] font-black uppercase tracking-[0.15em] text-slate-500">{item.difficulty.toLowerCase()}</span><strong className="text-lg font-black text-slate-950">{item.accuracy}%</strong></div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-white"><div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(0,Math.min(100,item.accuracy))}%` }} /></div>
                  <div className="mt-2 flex justify-between text-[9px] text-slate-400"><span>{item.attempts} attempted</span><span>{item.correct} correct · {item.incorrect} wrong</span></div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="grid gap-5 xl:grid-cols-2">
        <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <SectionTitle icon={AlertTriangle} title="Topics that need attention" subtitle="Lowest accuracy first, only where you have at least 3 recorded attempts." />
          {focusChapters.length === 0 ? <EmptyState text="No chapter has enough attempts yet. Keep practising and this list will populate automatically." /> : (
            <div className="mt-5 space-y-3">{focusChapters.map((chapter) => <ChapterRow key={`${chapter.subject}-${chapter.chapterSlug}`} chapter={chapter} maxAttempts={maxChapterAttempts} variant="weak" />)}</div>
          )}
        </div>
        <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <SectionTitle icon={CheckCircle2} title="Reliable chapters" subtitle="Chapters where your current accuracy is at least 75%, with 5 or more attempts." />
          {strongChapters.length === 0 ? <EmptyState text="No chapter meets the current confidence threshold yet. This will update as your sample grows." /> : (
            <div className="mt-5 space-y-3">{strongChapters.map((chapter) => <ChapterRow key={`${chapter.subject}-${chapter.chapterSlug}`} chapter={chapter} maxAttempts={maxChapterAttempts} variant="strong" />)}</div>
          )}
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <SectionTitle icon={CalendarDays} title="30-day consistency" subtitle={`${analytics.activity.answeredLast30} answered questions · ${analytics.activity.activeDaysLast30} active days`} />
          <div className="mt-6 grid grid-cols-10 gap-1.5 sm:grid-cols-[repeat(15,minmax(0,1fr))]">
            {analytics.activity.days.map((day) => {
              const intensity = day.attempts === 0 ? 'bg-slate-100' : day.attempts < 5 ? 'bg-lime-200' : day.attempts < 15 ? 'bg-lime-400' : 'bg-lime-600';
              return <div key={day.date} title={`${day.date}: ${day.attempts} answered`} className={`aspect-square rounded-md ${intensity} ${day.isToday ? 'ring-2 ring-slate-900 ring-offset-2' : ''}`} />;
            })}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[10px] text-slate-400"><span>Less activity</span><div className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-slate-100"/><span className="h-2.5 w-2.5 rounded-sm bg-lime-200"/><span className="h-2.5 w-2.5 rounded-sm bg-lime-400"/><span className="h-2.5 w-2.5 rounded-sm bg-lime-600"/></div><span>More activity</span></div>
          <div className="mt-6 grid grid-cols-3 gap-2 border-t border-slate-100 pt-5">
            <SmallStat label="Current streak" value={`${analytics.activity.currentStreak}d`} />
            <SmallStat label="Longest streak" value={`${analytics.activity.longestStreak}d`} />
            <SmallStat label="Daily goal" value={`${studyGoalHours}h`} />
          </div>
        </div>

        <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <SectionTitle icon={Clock3} title="Practice rhythm" subtitle="When your recorded answers happen. This is activity timing, not estimated study time." />
          <div className="mt-7 flex h-36 items-end gap-1.5">{Array.from({ length: 24 }, (_, hour) => {
            const count = analytics.hourlyActivity.find((item) => item.hour === hour)?.attempts || 0;
            const max = Math.max(1, ...analytics.hourlyActivity.map((item) => item.attempts));
            const height = count === 0 ? 5 : Math.max(10, (count / max) * 100);
            return <div key={hour} className="group flex h-full flex-1 flex-col items-center justify-end gap-2" title={`${hour.toString().padStart(2,'0')}:00 · ${count} answers`}><div className={`w-full rounded-t-md ${count ? 'bg-lime-500 group-hover:bg-lime-700' : 'bg-slate-100'}`} style={{ height: `${height}%` }} /><span className="text-[8px] text-slate-400">{hour % 6 === 0 ? `${hour}` : ''}</span></div>;
          })}</div>
          <div className="mt-3 rounded-xl bg-slate-50 p-3 text-[10px] leading-5 text-slate-500">Average CBT response time: <strong className="text-slate-800">{formatMinutes(analytics.overview.averageCbtQuestionSeconds)}</strong>. Only timed CBT question data contributes to this metric.</div>
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <SectionTitle icon={TrendingUp} title="Mock test score trend" subtitle="Last 12 submitted CBT tests, oldest to newest. Scores are shown relative to each test's maximum." />
          {testScores.length === 0 ? <EmptyState text="No submitted CBT scores yet. Chapter Quiz attempts still appear in your subject and chapter analysis." /> : (
            <div className="mt-6 flex h-44 items-end gap-2">{testScores.map((test) => {
              const pct = test.maxScore > 0 ? (test.score / test.maxScore) * 100 : 0;
              const local = sessionById.get(test.testId);
              return <button key={test.testId} type="button" onClick={() => local && onViewPastResult(local)} title={`${test.title}: ${test.score}/${test.maxScore} · ${test.accuracy}% accuracy`} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2 disabled:cursor-default">
                <span className="text-[9px] font-bold text-slate-500">{Math.round(pct)}%</span>
                <div className="flex w-full items-end" style={{ height: '72%' }}><div className="w-full rounded-t-lg bg-lime-400 transition group-hover:bg-lime-600" style={{ height: `${Math.max(3, pct)}%` }} /></div>
                <span className="max-w-full truncate text-[8px] text-slate-400">{formatDate(test.completedAt).slice(0,6)}</span>
              </button>;
            })}</div>
          )}
          <div className="mt-4 flex flex-wrap gap-4 border-t border-slate-100 pt-4 text-[10px] text-slate-500"><span>Recent 5-test accuracy: <strong className="text-slate-900">{analytics.improvement.recentTests ? `${analytics.improvement.recentAccuracy}%` : '—'}</strong></span><span>Previous 5: <strong className="text-slate-900">{analytics.improvement.previousTests ? `${analytics.improvement.previousAccuracy}%` : '—'}</strong></span><span className={analytics.improvement.delta >= 0 ? 'text-emerald-700' : 'text-rose-700'}>{analytics.improvement.recentTests && analytics.improvement.previousTests ? `${analytics.improvement.delta > 0 ? '+' : ''}${analytics.improvement.delta} pp` : 'Trend pending'}</span></div>
        </div>

        <div className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <SectionTitle icon={KeyRound} title="Mistake revision health" subtitle="Progress recorded by the Mistakes revision system." />
          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-rose-50 p-4"><span className="text-[9px] font-black uppercase tracking-wider text-rose-700">To review</span><strong className="mt-1 block text-3xl font-black text-rose-950">{analytics.revision.active}</strong></div>
            <div className="rounded-2xl bg-emerald-50 p-4"><span className="text-[9px] font-black uppercase tracking-wider text-emerald-700">Mastered</span><strong className="mt-1 block text-3xl font-black text-emerald-950">{analytics.revision.mastered}</strong></div>
          </div>
          <div className="mt-4 space-y-2 text-xs text-slate-600"><div className="flex justify-between"><span>Total revision reviews</span><strong className="text-slate-950">{analytics.revision.reviews}</strong></div><div className="flex justify-between"><span>Review accuracy</span><strong className="text-slate-950">{analytics.revision.reviews ? `${analytics.revision.reviewAccuracy}%` : '—'}</strong></div><div className="flex justify-between"><span>Wrong answers recorded</span><strong className="text-slate-950">{analytics.revision.recordedWrongAnswers}</strong></div></div>
          <div className="mt-5 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${analytics.revision.active + analytics.revision.mastered > 0 ? analytics.revision.mastered / (analytics.revision.active + analytics.revision.mastered) * 100 : 0}%` }} /></div>
        </div>
      </section>

      <section className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <SectionTitle icon={GraduationCap} title="Recent submitted tests" subtitle="Results stored on your account. A full question-by-question report opens when this browser still has the corresponding review payload." />
        {completedTests.length === 0 ? <EmptyState text="No submitted tests yet. Once you finish a CBT, your score progression will appear here." /> : (
          <div className="mt-5 divide-y divide-slate-100">{completedTests.map((test) => {
            const local = sessionById.get(test.testId);
            return <div key={test.testId} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div><p className="text-xs font-bold text-slate-900">{test.title}</p><p className="mt-1 text-[10px] text-slate-400">{formatDate(test.completedAt)} · {test.mode || 'CBT'} · {test.subject || 'All subjects'}</p></div>
              <div className="flex items-center gap-5"><div className="text-right"><strong className="block text-sm font-black text-slate-950">{test.score} / {test.maxScore}</strong><span className="text-[10px] text-slate-500">{test.accuracy}% accuracy</span></div>{local && <button onClick={() => onViewPastResult(local)} className="inline-flex items-center gap-1 rounded-lg bg-slate-950 px-3 py-2 text-[10px] font-bold text-white">View report <ChevronRight className="h-3 w-3" /></button>}</div>
            </div>;
          })}</div>
        )}
      </section>

      <section className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <SectionTitle icon={ShieldCheck} title="Account & security" subtitle="Your progress belongs to your Supabase account. Keep a verified sign-in method attached to it." />
        <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_1fr]">
          <div className="rounded-2xl bg-slate-50 p-5">
            <div className="flex items-center gap-2"><Mail className="h-4 w-4 text-slate-500" /><span className="text-xs font-bold text-slate-800">Sign-in identity</span></div>
            <p className="mt-2 break-all text-sm font-bold text-slate-900">{accountEmail || 'Email sign-in'}</p>
            <p className={`mt-1 text-[10px] ${emailConfirmed ? 'text-emerald-700' : 'text-amber-700'}`}>{emailConfirmed ? 'Email verified' : 'Email verification pending'}</p>
            <p className="mt-3 text-[10px] leading-5 text-slate-500">Your saved tests, quiz answers, mistakes and performance report are linked to this student account.</p>
          </div>
          <div className="rounded-2xl border border-slate-200 p-5">
            <div className="flex items-center gap-2"><LockKeyhole className="h-4 w-4 text-slate-500" /><span className="text-xs font-bold text-slate-800">Password & session</span></div>
            {showPasswordEditor ? (
              <form onSubmit={handleSetPassword} className="mt-4 space-y-3">
                <Field label="New password" value={newPassword} onChange={setNewPassword} type="password" placeholder="At least 8 characters" />
                <Field label="Confirm password" value={confirmPassword} onChange={setConfirmPassword} type="password" placeholder="Enter it again" />
                <div className="flex gap-2"><button disabled={saving} className="flex-1 rounded-xl bg-slate-950 px-4 py-3 text-xs font-bold text-white disabled:opacity-60">{saving ? 'Saving…' : 'Save password'}</button><button type="button" onClick={() => setShowPasswordEditor(false)} className="rounded-xl border border-slate-200 px-3 py-3 text-xs font-bold text-slate-600">Cancel</button></div>
              </form>
            ) : (
              <>
                <p className="mt-2 text-xs leading-5 text-slate-500">Use a private password and sign out when using a shared device.</p>
                <div className="mt-4 flex flex-wrap gap-2"><button onClick={() => setShowPasswordEditor(true)} className="rounded-xl border border-slate-200 px-3 py-2.5 text-[10px] font-bold text-slate-700 hover:border-lime-300">Change password</button><button disabled={saving || !accountEmail} onClick={handlePasswordResetEmail} className="rounded-xl border border-slate-200 px-3 py-2.5 text-[10px] font-bold text-slate-700 hover:border-lime-300">Email reset link</button><button disabled={saving} onClick={handleLogout} className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2.5 text-[10px] font-bold text-rose-800 hover:bg-rose-100"><LogOut className="h-3.5 w-3.5" /> Sign out</button></div>
              </>
            )}
          </div>
        </div>
      </section>

      <div className="pb-4 text-center text-[10px] leading-5 text-slate-400">Analysis is descriptive, not a prediction of your exam result. Signals are based on your recorded activity and improve as your sample grows.</div>
    </div>
  );
};

const Field: React.FC<{ label: string; value: string; onChange: (value: string) => void; type?: string; placeholder?: string; maxLength?: number }> = ({ label, value, onChange, type = 'text', placeholder, maxLength }) => (
  <label className="block space-y-1.5"><span className="text-[10px] font-bold text-slate-600">{label}</span><input type={type} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} maxLength={maxLength} required={type !== 'text' || label !== 'Bio'} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs outline-none transition placeholder:text-slate-400 focus:border-lime-400 focus:ring-4 focus:ring-lime-100" /></label>
);

const Metric: React.FC<{ icon: React.ElementType; label: string; value: string; detail: string }> = ({ icon: Icon, label, value, detail }) => (
  <div className="rounded-[20px] border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><div className="flex items-center justify-between"><span className="text-[9px] font-black uppercase tracking-[0.15em] text-slate-400">{label}</span><Icon className="h-4 w-4 text-lime-700" /></div><strong className="mt-3 block text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">{value}</strong><p className="mt-1 text-[9px] leading-4 text-slate-400">{detail}</p></div>
);

const SectionTitle: React.FC<{ icon: React.ElementType; title: string; subtitle: string }> = ({ icon: Icon, title, subtitle }) => (
  <div className="flex items-start gap-3"><div className="rounded-xl bg-lime-100 p-2 text-lime-800"><Icon className="h-4 w-4" /></div><div><h3 className="text-sm font-black tracking-tight text-slate-950">{title}</h3><p className="mt-1 text-[10px] leading-5 text-slate-500">{subtitle}</p></div></div>
);

const AnalysisCard: React.FC<{ tone: 'green' | 'rose' | 'amber' | 'blue'; label: string; data: string; icon: React.ElementType }> = ({ tone, label, data, icon: Icon }) => {
  const styles = {
    green: 'border-emerald-100 bg-emerald-50/70 text-emerald-900',
    rose: 'border-rose-100 bg-rose-50/70 text-rose-900',
    amber: 'border-amber-100 bg-amber-50/70 text-amber-950',
    blue: 'border-sky-100 bg-sky-50/70 text-sky-950'
  }[tone];
  return <div className={`rounded-2xl border p-3.5 ${styles}`}><div className="flex items-center gap-2 text-[9px] font-black uppercase tracking-[0.14em]"><Icon className="h-3.5 w-3.5" />{label}</div><p className="mt-1.5 text-[11px] leading-5">{data}</p></div>;
};

const ChapterRow: React.FC<{ chapter: ProfileChapterStat; maxAttempts: number; variant: 'weak' | 'strong' }> = ({ chapter, maxAttempts, variant }) => (
  <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate text-xs font-bold text-slate-900">{chapter.chapterName}</p><p className="mt-1 text-[9px] text-slate-400">{SUBJECT_LABELS[chapter.subject] || chapter.subject} · {chapter.attempts} attempts · {chapter.correct} correct / {chapter.incorrect} wrong</p></div><strong className={`shrink-0 text-sm font-black ${variant === 'weak' ? 'text-rose-700' : 'text-emerald-700'}`}>{chapter.accuracy}%</strong></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white"><div className={`h-full rounded-full ${variant === 'weak' ? 'bg-rose-400' : 'bg-emerald-500'}`} style={{ width: `${Math.max(2, chapter.attempts / maxAttempts * 100)}%` }} /></div></div>
);

const EmptyState: React.FC<{ text: string }> = ({ text }) => <p className="mt-5 rounded-xl bg-slate-50 px-4 py-5 text-center text-[11px] leading-5 text-slate-500">{text}</p>;
const SmallStat: React.FC<{ label: string; value: string }> = ({ label, value }) => <div><span className="block text-[9px] font-bold uppercase tracking-wider text-slate-400">{label}</span><strong className="mt-1 block text-base font-black text-slate-900">{value}</strong></div>;
