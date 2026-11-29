import React from 'react';
import { Bell, BellOff, Sparkles } from 'lucide-react';

export type MellowExpression =
  | 'happy' | 'thinking' | 'proud' | 'celebrating' | 'winking'
  | 'confused' | 'sad' | 'exhausted' | 'diagnosing' | 'ready'
  | 'chill' | 'shy' | 'disgusted' | 'mischievous' | 'loving' | 'curious'
  | 'angry' | 'laughing' | 'sleepy' | 'panicked' | 'cool' | 'shocked';

type Props = {
  message: string;
  expression?: MellowExpression;
  permission?: NotificationPermission | 'unsupported';
  onEnableNotifications?: () => void;
  compact?: boolean;
};

/** Mellow is the student's mentor voice, not a decorative mascot badge. */
export const MellowMentor: React.FC<Props> = ({
  message,
  expression = 'happy',
  permission = 'default',
  onEnableNotifications,
  compact = false
}) => {
  const notificationsEnabled = permission === 'granted';
  const canAsk = permission === 'default';

  return (
    <section className={`relative overflow-hidden rounded-[26px] border border-lime-100 bg-[#f1f8e8] ${compact ? 'p-4' : 'p-5 sm:p-6'}`} aria-label="Mellow, your preparation mentor">
      <div className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-white/70 blur-2xl" />
      <div className="relative flex items-center gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-lime-800 shadow-sm">
          <Sparkles className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-extrabold uppercase tracking-[.17em] text-lime-900">Mellow · Your study mentor</div>
          <div className="mt-0.5 text-[10px] text-lime-900/60">Knows your plan. Keeps you moving.</div>
        </div>
        {notificationsEnabled ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-1 text-[9px] font-bold text-emerald-800"><Bell className="h-3 w-3"/> Reminders on</span>
        ) : permission === 'unsupported' || permission === 'denied' ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-white/70 px-2.5 py-1 text-[9px] font-bold text-slate-500"><BellOff className="h-3 w-3"/> In-app only</span>
        ) : null}
      </div>
      <div className={`relative mt-3 flex items-center ${compact ? 'gap-2' : 'gap-4'}`}>
        <div className={`flex min-w-0 flex-1 items-center rounded-2xl border border-white/90 bg-white/80 ${compact ? 'p-3' : 'p-4'}`}>
          <p className={`${compact ? 'text-xs leading-5' : 'text-[13px] leading-6'} font-semibold tracking-[-.015em] text-slate-800`}>
            “{message}”
          </p>
        </div>
        <div className={`shrink-0 ${compact ? 'w-[92px]' : 'w-[118px] sm:w-[138px]'}`}>
          <img
            src={`/mellow/${expression}.png`}
            alt={`Mellow looking ${expression}`}
            className="h-auto w-full drop-shadow-sm"
            loading="lazy"
          />
        </div>
      </div>
      {canAsk && onEnableNotifications && (
        <div className="relative mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-lime-900/10 pt-3">
          <span className="text-[10px] leading-4 text-lime-950/65">Let Mellow remind you when a study block is about to begin.</span>
          <button onClick={onEnableNotifications} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-3 py-2 text-[10px] font-extrabold text-white transition hover:bg-lime-900">
            <Bell className="h-3 w-3"/> Enable reminders
          </button>
        </div>
      )}
      {permission === 'denied' && (
        <p className="relative mt-3 border-t border-lime-900/10 pt-3 text-[10px] leading-4 text-lime-950/60">
          Browser notifications are blocked. You can re-enable them in your browser's site settings; Mellow will still give guidance while Zenneet is open.
        </p>
      )}
    </section>
  );
};
