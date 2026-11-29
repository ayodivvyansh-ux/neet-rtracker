/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity, BookOpen, Brain, CalendarDays, Command, House, Menu, Target,
  UserRound, X
} from 'lucide-react';

export type MainNavView =
  | 'dashboard'
  | 'quiz'
  | 'revision'
  | 'create_test'
  | 'syllabus'
  | 'trends'
  | 'profile'
  | 'backlog_buster';

interface NavbarProps {
  currentView: MainNavView;
  onNavigate: (view: MainNavView) => void;
  onQuickStartTest?: () => void;
}

const navItems: { id: MainNavView; label: string; icon: React.ElementType }[] = [
  { id: 'dashboard', label: 'Today', icon: House },
  { id: 'backlog_buster', label: 'Weekly plan', icon: CalendarDays },
  { id: 'syllabus', label: 'Curriculum', icon: BookOpen },
  { id: 'quiz', label: 'Practice', icon: Target },
  { id: 'revision', label: 'Revision', icon: Brain },
  { id: 'create_test', label: 'Exams', icon: Command },
  { id: 'trends', label: 'Insights', icon: Activity }
];

const pageTitles: Record<MainNavView, string> = {
  dashboard: 'Your daily direction',
  backlog_buster: 'Your weekly planner and NEET roadmap',
  quiz: 'Practice with purpose',
  revision: 'Your mistake revision queue',
  create_test: 'Assess your preparation',
  syllabus: 'Your NCERT curriculum',
  trends: 'Your learning insights',
  profile: 'Your student profile'
};

export const Navbar: React.FC<NavbarProps> = ({ currentView, onNavigate, onQuickStartTest }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navigate = (view: MainNavView) => {
    onNavigate(view);
    setMobileMenuOpen(false);
  };
  const mobileItems = [
    navItems[0], navItems[1], navItems[3], navItems[4],
    { id: 'profile' as MainNavView, label: 'Profile', icon: UserRound }
  ];

  return (
    <>
      <header className="z-navbar sticky top-0 z-40 border-b border-white/80 bg-[#fbfcf8]/88 backdrop-blur-2xl">
        <div className="mx-auto flex h-[72px] max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3 sm:gap-5">
            <button onClick={() => navigate('dashboard')} className="group flex shrink-0 items-center gap-2.5" aria-label="Go to command centre">
              <span className="relative flex h-9 w-9 items-center justify-center rounded-[13px] bg-slate-950 text-lime-300 shadow-[0_5px_14px_rgba(15,23,42,0.18)] transition duration-300 group-hover:-rotate-6 group-hover:scale-105">
                <span className="absolute inset-[6px] rounded-[7px] border border-lime-300/45" />
                <Command className="relative h-[17px] w-[17px] stroke-[2.5]" />
              </span>
              <span className="text-[17px] font-black tracking-[-0.065em] text-slate-950">zenneet<span className="text-lime-600">.</span></span>
            </button>
            <span className="hidden h-7 w-px bg-slate-200 sm:block" />
            <div className="hidden min-w-0 sm:block">
              <div className="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-[0.17em] text-lime-800"><span className="h-1.5 w-1.5 rounded-full bg-lime-500"/> Your preparation system</div>
              <div className="mt-0.5 truncate text-xs font-bold text-slate-700">{pageTitles[currentView]}</div>
            </div>
          </div>

          <nav className="hidden items-center gap-0.5 xl:flex" aria-label="Main navigation">
            {navItems.map((item) => {
              const isActive = currentView === item.id;
              return (
                <button key={item.id} onClick={() => navigate(item.id)} className={`relative whitespace-nowrap rounded-full px-3 py-2.5 text-[11px] font-bold transition-colors ${isActive ? 'text-slate-950' : 'text-slate-500 hover:bg-white hover:text-slate-900'}`}>
                  {isActive && <motion.span layoutId="zenneet-nav-active" className="absolute inset-0 rounded-full border border-lime-200 bg-lime-100/75" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <button onClick={() => (onQuickStartTest ? onQuickStartTest() : navigate('create_test'))} className="hidden items-center gap-2 rounded-full bg-slate-950 px-4 py-2.5 text-[11px] font-extrabold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-lime-800 sm:inline-flex">
              <Target className="h-3.5 w-3.5 text-lime-300"/> Extra practice
            </button>
            <button onClick={() => navigate('profile')} className={`hidden h-9 w-9 items-center justify-center rounded-full border transition sm:flex ${currentView === 'profile' ? 'border-lime-300 bg-lime-100 text-lime-900' : 'border-slate-200 bg-white text-slate-600 hover:border-lime-200 hover:text-lime-800'}`} aria-label="Open profile">
              <UserRound className="h-4 w-4"/>
            </button>
            <button type="button" onClick={() => setMobileMenuOpen((value) => !value)} className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:border-lime-200 xl:hidden" aria-label="Toggle navigation">
              {mobileMenuOpen ? <X className="h-4 w-4"/> : <Menu className="h-4 w-4"/>}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22 }} className="overflow-hidden border-t border-slate-100 bg-[#fbfcf8] xl:hidden">
              <div className="grid grid-cols-2 gap-2 px-4 py-4 sm:grid-cols-3">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = currentView === item.id;
                  return <button key={item.id} onClick={() => navigate(item.id)} className={`flex items-center gap-2 rounded-xl px-3 py-3 text-left text-xs font-bold transition ${active ? 'bg-lime-100 text-lime-950' : 'bg-white text-slate-600 hover:bg-slate-100'}`}><Icon className="h-4 w-4"/>{item.label}</button>;
                })}
                <button onClick={() => navigate('profile')} className={`flex items-center gap-2 rounded-xl px-3 py-3 text-left text-xs font-bold transition ${currentView === 'profile' ? 'bg-lime-100 text-lime-950' : 'bg-white text-slate-600 hover:bg-slate-100'}`}><UserRound className="h-4 w-4"/>Profile</button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <nav className="z-mobile-dock fixed inset-x-3 bottom-3 z-50 flex items-center justify-around rounded-[22px] border border-white/90 bg-white/90 px-2 py-2 shadow-[0_12px_40px_rgba(15,23,42,0.16)] backdrop-blur-xl xl:hidden" aria-label="Mobile navigation">
        {mobileItems.map((item) => {
          const Icon = item.icon;
          const active = currentView === item.id;
          const isPractice = item.id === 'quiz';
          if (isPractice) return <button key={item.id} onClick={() => navigate(item.id)} className={`-mt-6 flex h-[54px] w-[58px] flex-col items-center justify-center rounded-[19px] shadow-[0_8px_20px_rgba(132,204,22,0.24)] transition active:scale-95 ${active ? 'bg-lime-500 text-slate-950' : 'bg-slate-950 text-lime-300'}`}><Icon className="h-5 w-5"/><span className="mt-0.5 text-[8px] font-extrabold">Practice</span></button>;
          return <button key={item.id} onClick={() => navigate(item.id)} className={`flex min-w-[48px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 transition ${active ? 'text-lime-800' : 'text-slate-400 hover:text-slate-700'}`}><Icon className={`h-[18px] w-[18px] ${active ? 'stroke-[2.5]' : ''}`}/><span className={`text-[8px] font-bold ${active ? 'text-lime-800' : 'text-slate-400'}`}>{item.label}</span></button>;
        })}
      </nav>
    </>
  );
};
