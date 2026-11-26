/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  BookOpen,
  Brain,
  GraduationCap,
  Hexagon,
  House,
  Menu,
  Swords,
  Target,
  UserRound,
  X
} from 'lucide-react';

export type MainNavView =
  | 'dashboard'
  | 'quiz'
  | 'revision'
  | 'create_test'
  | 'syllabus'
  | 'trends'
  | 'study_rooms'
  | 'challenges'
  | 'profile';

interface NavbarProps {
  currentView: MainNavView;
  onNavigate: (view: MainNavView) => void;
  onQuickStartTest?: () => void;
}

const navItems: { id: MainNavView; label: string; icon: React.ElementType }[] = [
  { id: 'dashboard', label: 'Home', icon: House },
  { id: 'syllabus', label: 'Syllabus', icon: BookOpen },
  { id: 'trends', label: 'Insights', icon: Activity },
  { id: 'study_rooms', label: 'Study rooms', icon: GraduationCap },
  { id: 'challenges', label: 'Duels', icon: Swords },
  { id: 'quiz', label: 'Quiz Mode', icon: Target },
  { id: 'revision', label: 'Mistakes', icon: Brain },
  { id: 'profile', label: 'Profile', icon: UserRound }
];

const pageTitles: Record<MainNavView, string> = {
  dashboard: 'Your study space',
  quiz: 'Chapter-wise quiz practice',
  revision: 'Mistake revision queue',
  create_test: 'Build a practice test',
  syllabus: 'Syllabus tracker',
  trends: 'Study insights',
  study_rooms: 'Study rooms',
  challenges: 'Mock test duels',
  profile: 'Your profile'
};

export const Navbar: React.FC<NavbarProps> = ({ currentView, onNavigate, onQuickStartTest }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navigate = (view: MainNavView) => {
    onNavigate(view);
    setMobileMenuOpen(false);
  };
  const mobileItems = [
    navItems.find((item) => item.id === 'dashboard')!,
    navItems.find((item) => item.id === 'syllabus')!,
    { id: 'create_test' as MainNavView, label: 'Practice', icon: Target },
    navItems.find((item) => item.id === 'revision')!,
    navItems.find((item) => item.id === 'profile')!
  ];

  return (
    <>
      <header className="z-navbar sticky top-0 z-40 border-b border-white/80 bg-[#fbfcf8]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-[68px] max-w-[1440px] items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3 sm:gap-5">
            <button onClick={() => navigate('dashboard')} className="group flex shrink-0 items-center gap-2.5" aria-label="Go to home">
              <span className="relative flex h-9 w-9 items-center justify-center rounded-[13px] bg-slate-950 text-lime-300 shadow-[0_5px_14px_rgba(15,23,42,0.18)] transition group-hover:-rotate-6 group-hover:scale-105">
                <Hexagon className="h-[19px] w-[19px] fill-current stroke-[2.4]" />
                <span className="absolute h-1.5 w-1.5 rounded-full bg-white" />
              </span>
              <span className="text-[17px] font-black tracking-[-0.065em] text-slate-950">zenneet<span className="text-lime-600">.</span></span>
            </button>
            <span className="hidden h-7 w-px bg-slate-200 sm:block" />
            <div className="hidden min-w-0 sm:block">
              <div className="text-[9px] font-bold uppercase tracking-[0.17em] text-slate-400">Your learning companion</div>
              <div className="mt-0.5 truncate text-xs font-bold text-slate-700">{pageTitles[currentView]}</div>
            </div>
          </div>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
            {navItems.map((item) => {
              const isActive = currentView === item.id;
              return (
                <button key={item.id} onClick={() => navigate(item.id)} className={`relative whitespace-nowrap rounded-full px-3 py-2 text-[11px] font-bold transition-colors ${isActive ? 'text-slate-950' : 'text-slate-500 hover:bg-white hover:text-slate-900'}`}>
                  {isActive && <motion.span layoutId="zenneet-nav-active" className="absolute inset-0 rounded-full border border-lime-200 bg-lime-100/75" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <button onClick={() => (onQuickStartTest ? onQuickStartTest() : navigate('create_test'))} className="hidden items-center gap-2 rounded-full bg-slate-950 px-4 py-2.5 text-[11px] font-bold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-lime-800 sm:inline-flex">
              <Target className="h-3.5 w-3.5 text-lime-300" /> Start a session
            </button>
            <button onClick={() => navigate('profile')} className={`hidden h-9 w-9 items-center justify-center rounded-full border transition sm:flex ${currentView === 'profile' ? 'border-lime-300 bg-lime-100 text-lime-900' : 'border-slate-200 bg-white text-slate-600 hover:border-lime-200 hover:text-lime-800'}`} aria-label="Open profile">
              <UserRound className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => setMobileMenuOpen((value) => !value)} className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:border-lime-200 lg:hidden" aria-label="Toggle navigation">
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22 }} className="overflow-hidden border-t border-slate-100 bg-[#fbfcf8] lg:hidden">
              <div className="grid grid-cols-2 gap-2 px-4 py-4 sm:grid-cols-3">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = currentView === item.id;
                  return <button key={item.id} onClick={() => navigate(item.id)} className={`flex items-center gap-2 rounded-xl px-3 py-3 text-left text-xs font-bold transition ${active ? 'bg-lime-100 text-lime-950' : 'bg-white text-slate-600 hover:bg-slate-100'}`}><Icon className="h-4 w-4" />{item.label}</button>;
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Mobile thumb-friendly dock */}
      <nav className="z-mobile-dock fixed inset-x-3 bottom-3 z-50 flex items-center justify-around rounded-[22px] border border-white/90 bg-white/90 px-2 py-2 shadow-[0_12px_40px_rgba(15,23,42,0.16)] backdrop-blur-xl lg:hidden" aria-label="Mobile navigation">
        {mobileItems.map((item) => {
          const Icon = item.icon;
          const active = currentView === item.id;
          const isPractice = item.id === 'create_test';
          if (isPractice) {
            return <button key={item.id} onClick={() => navigate(item.id)} className="-mt-6 flex h-[54px] w-[58px] flex-col items-center justify-center rounded-[19px] bg-lime-400 text-slate-950 shadow-[0_8px_20px_rgba(132,204,22,0.32)] transition active:scale-95"><Icon className="h-5 w-5" /><span className="mt-0.5 text-[8px] font-extrabold">Practice</span></button>;
          }
          return <button key={item.id} onClick={() => navigate(item.id)} className={`flex min-w-[48px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 transition ${active ? 'text-lime-800' : 'text-slate-400 hover:text-slate-700'}`}><Icon className={`h-[18px] w-[18px] ${active ? 'stroke-[2.5]' : ''}`} /><span className={`text-[8px] font-bold ${active ? 'text-lime-800' : 'text-slate-400'}`}>{item.label}</span></button>;
        })}
      </nav>
    </>
  );
};
