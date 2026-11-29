import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, BellOff, CalendarClock, X } from 'lucide-react';
import { supabase } from '../lib/supabase';

type ReminderTask = {
  id: string;
  title: string;
  type: string;
  date: string;
  completed?: boolean;
  learningSubject?: string;
  chapterId?: string;
  scheduledStartTime?: string;
  weekly?: boolean;
  assessmentKind?: string;
  questionTarget?: number;
  hours?: number;
  chapterSlugs?: string[];
};

type Props = {
  studentId: string;
  onOpenPlan: () => void;
  onStartTask: (task: ReminderTask) => void;
};

const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/**
 * App-level mentor reminders. This stays mounted while the student navigates
 * between Zenneet screens. It intentionally does not claim to send push while
 * the browser/app is closed; that requires a push subscription + VAPID setup.
 */
export const MellowReminderService: React.FC<Props> = ({ studentId, onOpenPlan, onStartTask }) => {
  const [tasks, setTasks] = useState<ReminderTask[]>([]);
  const [notice, setNotice] = useState<{ message: string; expression: 'winking' | 'thinking' | 'ready'; task: ReminderTask } | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('default');
  const firedThisSession = useRef(new Set<string>());

  const refreshPlan = useCallback(async () => {
    const { data, error } = await supabase.rpc('get_my_active_backlog_plan');
    if (error) {
      console.warn('[Mellow] Could not refresh the active mission schedule:', error.message);
      return;
    }
    const rows = Array.isArray(data?.planData?.tasks) ? data.planData.tasks : [];
    setTasks(rows.map((row: any) => ({
      id: String(row.id || ''),
      title: String(row.title || 'Study mission'),
      type: String(row.type || ''),
      date: String(row.date || ''),
      completed: Boolean(row.completed),
      learningSubject: row.learningSubject ? String(row.learningSubject) : undefined,
      chapterId: row.chapterId ? String(row.chapterId) : undefined,
      questionTarget: Number(row.questionTarget || 0),
      hours: Number(row.hours || 0),
      scheduledStartTime: row.scheduledStartTime ? String(row.scheduledStartTime) : undefined,
      weekly: Boolean(row.weekly),
      assessmentKind: row.assessmentKind ? String(row.assessmentKind) : undefined,
      chapterSlugs: Array.isArray(row.chapterSlugs) ? row.chapterSlugs.map(String) : []
    })).filter((row: ReminderTask) => row.id && row.date));
  }, []);

  useEffect(() => {
    setPermission(typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported');
    setTasks([]);
    setNotice(null);
    void refreshPlan();
    const refreshId = window.setInterval(() => void refreshPlan(), 5 * 60_000);
    const onVisible = () => { if (document.visibilityState === 'visible') void refreshPlan(); };
    document.addEventListener('visibilitychange', onVisible);
    const onPermissionChange = () => {
      setPermission(typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported');
    };
    window.addEventListener('zenneet:notifications-changed', onPermissionChange);
    return () => {
      window.clearInterval(refreshId);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('zenneet:notifications-changed', onPermissionChange);
    };
  }, [refreshPlan, studentId]);

  useEffect(() => {
    const check = () => {
      const now = new Date();
      const today = localDate(now);
      const candidates = tasks
        .filter((task) => {
          if (task.completed || task.date !== today || !task.scheduledStartTime) return false;
          if (!['study', 'chapter_mastery', 'chapter_test', 'part_test', 'full_mock'].includes(task.type)) return false;
          if (task.type === 'chapter_mastery') {
            const blocks = tasks.filter((candidate) => candidate.type === 'study' && candidate.chapterId === task.chapterId);
            if (!blocks.length || !blocks.every((block) => block.completed)) return false;
          }
          if (task.weekly && task.assessmentKind === 'weekly_cumulative' && !task.chapterSlugs?.length) return false;
          return true;
        })
        .sort((a, b) => String(a.scheduledStartTime).localeCompare(String(b.scheduledStartTime)));

      for (const task of candidates) {
        const [hour, minute] = String(task.scheduledStartTime).split(':').map(Number);
        if (!Number.isFinite(hour) || !Number.isFinite(minute)) continue;
        const start = new Date(now);
        start.setHours(hour, minute, 0, 0);
        const minutesUntil = Math.round((start.getTime() - now.getTime()) / 60_000);
        const phase = minutesUntil > 0 && minutesUntil <= 15
          ? 'soon'
          : minutesUntil <= 0 && minutesUntil > -45
            ? 'start'
            : minutesUntil <= -45 && minutesUntil > -180
              ? 'followup'
              : null;
        if (!phase) continue;

        const key = `${studentId}:${today}:${task.id}:${phase}`;
        if (firedThisSession.current.has(key)) continue;
        try {
          if (window.localStorage.getItem(`zenneet:mellow:${key}`)) {
            firedThisSession.current.add(key);
            continue;
          }
          window.localStorage.setItem(`zenneet:mellow:${key}`, '1');
        } catch { /* keep the in-memory guard when storage is unavailable */ }
        firedThisSession.current.add(key);

        const subject = task.learningSubject || 'Your next subject';
        const chapter = task.title
          .replace(/^NCERT study block: /, '')
          .replace(/^Prove mastery: /, '')
          .replace(/^Mellow follow-up: /, '');
        const questions = task.questionTarget ? ` Then solve ${task.questionTarget} questions` : '';
        const message = phase === 'soon'
          ? `${subject} begins in ${minutesUntil} minutes: ${chapter}. Keep your NCERT and notes ready.${questions}.`
          : phase === 'start'
            ? `${subject} is due now: ${chapter}. Start the NCERT block${questions}; record your answers so I can update your plan.`
            : `You still have not recorded ${chapter}. Start this ${subject} mission${questions}; I will keep the rest of your plan realistic.`;
        const expression = phase === 'soon' ? 'winking' : phase === 'start' ? 'ready' : 'thinking';
        setNotice({ message, expression, task });

        if (permission === 'granted' && 'Notification' in window) {
          try {
            new Notification('Mellow · Zenneet', {
              body: message,
              icon: `/mellow/${expression}.png`,
              tag: key,
              data: { taskId: task.id }
            });
          } catch (error) {
            console.warn('[Mellow] Browser notification could not be displayed:', error);
          }
        }
        break;
      }
    };

    check();
    const reminderId = window.setInterval(check, 30_000);
    return () => window.clearInterval(reminderId);
  }, [tasks, permission, studentId]);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 24_000);
    return () => window.clearTimeout(id);
  }, [notice]);

  if (!notice) return null;
  return (
    <aside className="z-mellow-toast fixed bottom-24 right-4 z-[70] w-[min(390px,calc(100vw-2rem))]" aria-live="polite">
      <div className="relative overflow-hidden rounded-[24px] border border-lime-200 bg-[#f3f8ea] p-4 shadow-[0_18px_55px_rgba(15,23,42,.18)]">
        <div className="absolute -right-8 -top-10 h-28 w-28 rounded-full bg-white/80 blur-2xl" />
        <div className="relative flex items-start gap-3">
          <img src={`/mellow/${notice.expression}.png`} alt={`Mellow is ${notice.expression}`} className="w-[76px] shrink-0 drop-shadow-sm" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-[.17em] text-lime-900">
              <CalendarClock className="h-3.5 w-3.5" /> Mellow · Time to move
            </div>
            <p className="mt-1.5 text-[12px] font-semibold leading-5 text-slate-800">{notice.message}</p>
            <div className="mt-3 flex items-center gap-2">
              <button onClick={() => onStartTask(notice.task)} className="rounded-xl bg-slate-950 px-3 py-2 text-[10px] font-extrabold text-white transition hover:bg-lime-900">Start this mission</button>
              <button onClick={onOpenPlan} className="rounded-xl border border-lime-900/15 bg-white px-3 py-2 text-[10px] font-extrabold text-slate-700 transition hover:bg-lime-50">Open plan</button>
              {permission === 'granted'
                ? <span className="inline-flex items-center gap-1 text-[9px] font-bold text-emerald-800"><Bell className="h-3 w-3"/> Reminders enabled</span>
                : <span className="inline-flex items-center gap-1 text-[9px] font-bold text-slate-500"><BellOff className="h-3 w-3"/> In-app reminder</span>}
            </div>
          </div>
          <button onClick={() => setNotice(null)} aria-label="Dismiss Mellow reminder" className="relative rounded-full p-1 text-slate-500 transition hover:bg-white hover:text-slate-900"><X className="h-4 w-4"/></button>
        </div>
      </div>
    </aside>
  );
};
