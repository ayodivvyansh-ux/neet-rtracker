/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { BookOpen, CheckCircle, Clock, Search, Play, Award, Layers, ChevronDown, ChevronRight } from 'lucide-react';
import { Subject } from '../../types';

interface ChapterProgressItem {
  id: string;
  subject: Subject;
  chapterName: string;
  theoryStatus: 'not_started' | 'in_progress' | 'completed';
  pyqStatus: 'not_started' | 'in_progress' | 'completed';
  samplesStatus: 'not_started' | 'in_progress' | 'completed';
}

// Comprehensive NEET UG Chapter Catalog
const DEFAULT_NEET_CHAPTERS: { subject: Subject; chapters: string[] }[] = [
  {
    subject: 'Physics',
    chapters: [
      'Units And Measurements',
      'Motion In A Straight Line',
      'Motion In A Plane',
      'Laws Of Motion',
      'Work, Energy And Power',
      'System Of Particles And Rotational Motion',
      'Gravitation',
      'Mechanical Properties Of Solids',
      'Mechanical Properties Of Fluids',
      'Thermal Properties Of Matter',
      'Thermodynamics',
      'Kinetic Theory',
      'Oscillations',
      'Waves',
      'Electric Charges And Fields',
      'Electrostatic Potential And Capacitance',
      'Current Electricity',
      'Moving Charges And Magnetism',
      'Magnetism And Matter',
      'Electromagnetic Induction',
      'Alternating Current',
      'Electromagnetic Waves',
      'Ray Optics And Optical Instruments',
      'Wave Optics',
      'Dual Nature Of Radiation And Matter',
      'Atoms',
      'Nuclei',
      'Semiconductor Electronics'
    ]
  },
  {
    subject: 'Chemistry',
    chapters: [
      'Some Basic Concepts Of Chemistry',
      'Structure Of Atom',
      'Classification Of Elements And Periodicity',
      'Chemical Bonding And Molecular Structure',
      'States Of Matter',
      'Thermodynamics',
      'Equilibrium',
      'Redox Reactions',
      'Hydrogen',
      'S-Block Elements',
      'P-Block Elements',
      'Organic Chemistry - Some Basic Principles',
      'Hydrocarbons',
      'Environmental Chemistry',
      'Solutions',
      'Electrochemistry',
      'Chemical Kinetics',
      'Surface Chemistry',
      'General Principles Of Isolation Of Elements',
      'D And F-Block Elements',
      'Coordination Compounds',
      'Haloalkanes And Haloarenes',
      'Alcohols, Phenols And Ethers',
      'Aldehydes, Ketones And Carboxylic Acids',
      'Amines',
      'Biomolecules',
      'Polymers',
      'Chemistry In Everyday Life'
    ]
  },
  {
    subject: 'Botany',
    chapters: [
      'The Living World',
      'Biological Classification',
      'Plant Kingdom',
      'Morphology Of Flowering Plants',
      'Anatomy Of Flowering Plants',
      'Cell: The Unit Of Life',
      'Biomolecules',
      'Cell Cycle And Cell Division',
      'Photosynthesis In Higher Plants',
      'Respiration In Plants',
      'Plant Growth And Development',
      'Reproduction In Organisms',
      'Sexual Reproduction In Flowering Plants',
      'Principles Of Inheritance And Variation',
      'Molecular Basis Of Inheritance',
      'Strategies For Enhancement In Food Production',
      'Microbes In Human Welfare',
      'Biotechnology: Principles And Processes',
      'Biotechnology And Its Applications',
      'Organisms And Populations',
      'Ecosystem',
      'Biodiversity And Conservation',
      'Environmental Issues'
    ]
  },
  {
    subject: 'Zoology',
    chapters: [
      'Animal Kingdom',
      'Structural Organisation In Animals',
      'Digestion And Absorption',
      'Breathing And Exchange Of Gases',
      'Body Fluids And Circulation',
      'Excretory Products And Their Elimination',
      'Locomotion And Movement',
      'Neural Control And Coordination',
      'Chemical Coordination And Integration',
      'Human Reproduction',
      'Reproductive Health',
      'Evolution',
      'Human Health And Disease'
    ]
  }
];

interface SyllabusTrackerViewProps {
  onStartPractice: (subject: Subject, chapter: string) => void;
}

export const SyllabusTrackerView: React.FC<SyllabusTrackerViewProps> = ({ onStartPractice }) => {
  const [selectedSubject, setSelectedSubject] = useState<string>('ALL');
  const [openSubjects, setOpenSubjects] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [progressMap, setProgressMap] = useState<Record<string, { theory: string; pyq: string; samples: string }>>({});

  // Load progress from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem('zenneet_syllabus_progress_v1');
      if (saved) {
        setProgressMap(JSON.parse(saved));
      }
    } catch (e) {
      console.warn('Failed to load syllabus progress', e);
    }
  }, []);

  // Save progress to localStorage
  const updateStatus = (key: string, field: 'theory' | 'pyq' | 'samples', value: string) => {
    setProgressMap((prev) => {
      const current = prev[key] || { theory: 'not_started', pyq: 'not_started', samples: 'not_started' };
      const updated = { ...current, [field]: value };
      const nextMap = { ...prev, [key]: updated };
      try {
        localStorage.setItem('zenneet_syllabus_progress_v1', JSON.stringify(nextMap));
      } catch (e) {
        console.warn('Failed to save syllabus progress', e);
      }
      return nextMap;
    });
  };

  // Flatten all chapters for stats
  const allChaptersList: { key: string; subject: Subject; chapterName: string }[] = [];
  DEFAULT_NEET_CHAPTERS.forEach((sec) => {
    sec.chapters.forEach((ch) => {
      const key = `${sec.subject}_${ch}`.toLowerCase().replace(/\s+/g, '_');
      allChaptersList.push({ key, subject: sec.subject, chapterName: ch });
    });
  });

  const totalChapters = allChaptersList.length;

  // Calculate completion stats
  let completedCount = 0;
  let inProgressCount = 0;
  let theoryCompleted = 0;
  let pyqCompleted = 0;
  let samplesCompleted = 0;

  allChaptersList.forEach((ch) => {
    const item = progressMap[ch.key] || { theory: 'not_started', pyq: 'not_started', samples: 'not_started' };
    if (item.theory === 'completed') theoryCompleted++;
    if (item.pyq === 'completed') pyqCompleted++;
    if (item.samples === 'completed') samplesCompleted++;

    if (item.theory === 'completed' && item.pyq === 'completed' && item.samples === 'completed') {
      completedCount++;
    } else if (item.theory !== 'not_started' || item.pyq !== 'not_started' || item.samples !== 'not_started') {
      inProgressCount++;
    }
  });

  const notStartedCount = totalChapters - completedCount - inProgressCount;
  const overallPercentage = Math.round((completedCount / totalChapters) * 100);

  // Filtered chapters for display
  const filteredSections = DEFAULT_NEET_CHAPTERS.map((sec) => {
    if (selectedSubject !== 'ALL' && sec.subject.toUpperCase() !== selectedSubject.toUpperCase()) {
      return null;
    }
    const filteredChs = sec.chapters.filter((ch) =>
      ch.toLowerCase().includes(searchQuery.toLowerCase())
    );
    if (filteredChs.length === 0) return null;
    return { subject: sec.subject, chapters: filteredChs };
  }).filter(Boolean);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 font-sans">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-md">
            NEET UG Master Roadmap
          </span>
          <h1 className="text-2xl sm:text-3xl font-editorial-serif font-bold text-slate-950 mt-2">
            Interactive Syllabus Tracker
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Track your mastery across Theory, PYQs, and Sample Practice for every NEET UG chapter.
          </p>
        </div>

        {/* Global Progress Pill */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex items-center space-x-4">
          <div className="w-12 h-12 rounded-full bg-indigo-50 border-4 border-indigo-600 flex items-center justify-center font-mono font-bold text-xs text-indigo-900">
            {overallPercentage}%
          </div>
          <div>
            <span className="text-[11px] text-slate-400 font-mono uppercase block">Overall Completion</span>
            <span className="text-sm font-bold text-slate-900">{completedCount} of {totalChapters} Chapters Mastered</span>
          </div>
        </div>
      </div>

      {/* Sub-metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2">
          <span className="text-[11px] font-mono uppercase text-slate-400">Theory Coverage</span>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono text-slate-950">{theoryCompleted} / {totalChapters}</span>
            <span className="text-xs text-emerald-600 font-semibold">{Math.round((theoryCompleted/totalChapters)*100)}%</span>
          </div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
            <div className="bg-emerald-600 h-full rounded-full" style={{ width: `${(theoryCompleted/totalChapters)*100}%` }} />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2">
          <span className="text-[11px] font-mono uppercase text-slate-400">PYQs Solved</span>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono text-slate-950">{pyqCompleted} / {totalChapters}</span>
            <span className="text-xs text-indigo-600 font-semibold">{Math.round((pyqCompleted/totalChapters)*100)}%</span>
          </div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
            <div className="bg-indigo-600 h-full rounded-full" style={{ width: `${(pyqCompleted/totalChapters)*100}%` }} />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2">
          <span className="text-[11px] font-mono uppercase text-slate-400">Sample Practice</span>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono text-slate-950">{samplesCompleted} / {totalChapters}</span>
            <span className="text-xs text-purple-600 font-semibold">{Math.round((samplesCompleted/totalChapters)*100)}%</span>
          </div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
            <div className="bg-purple-600 h-full rounded-full" style={{ width: `${(samplesCompleted/totalChapters)*100}%` }} />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2">
          <span className="text-[11px] font-mono uppercase text-slate-400">Chapter Status Breakdown</span>
          <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
            <span className="font-semibold text-emerald-700">Done: {completedCount}</span>
            <span className="font-semibold text-amber-700">In Progress: {inProgressCount}</span>
            <span className="font-semibold text-slate-500">Todo: {notStartedCount}</span>
          </div>
        </div>
      </div>

      {/* Filters & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <label htmlFor="syllabus-subject-filter" className="shrink-0 text-[11px] font-bold text-slate-500">Subject</label>
          <select
            id="syllabus-subject-filter"
            value={selectedSubject}
            onChange={(e) => {
              const next = e.target.value;
              setSelectedSubject(next);
              if (next !== 'ALL') setOpenSubjects((previous) => previous.includes(next) ? previous : [...previous, next]);
            }}
            className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-lime-400"
          >
            <option value="ALL">All subjects</option>
            {DEFAULT_NEET_CHAPTERS.map((section) => <option key={section.subject} value={section.subject}>{section.subject}</option>)}
          </select>
          <span className="hidden text-[10px] text-slate-400 sm:inline">Expand a subject to see its chapters</span>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search chapters..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-lime-200"
          />
        </div>
      </div>

      {/* Subject accordions keep the syllabus compact until a section is opened. */}
      <div className="space-y-3">
        {filteredSections.map((sec) => {
          const subjectKey = sec!.subject;
          const isOpen = searchQuery.trim().length > 0 || openSubjects.includes(subjectKey);
          const subjectChapters = DEFAULT_NEET_CHAPTERS.find((section) => section.subject === subjectKey)?.chapters || [];
          const subjectDone = subjectChapters.filter((chapter) => {
            const key = `${subjectKey}_${chapter}`.toLowerCase().replace(/\s+/g, '_');
            const progress = progressMap[key] || { theory: 'not_started', pyq: 'not_started', samples: 'not_started' };
            return progress.theory === 'completed' && progress.pyq === 'completed' && progress.samples === 'completed';
          }).length;
          return (
          <div key={subjectKey} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <button
              type="button"
              onClick={() => setOpenSubjects((previous) => previous.includes(subjectKey) ? previous.filter((item) => item !== subjectKey) : [...previous, subjectKey])}
              aria-expanded={isOpen}
              className="flex w-full items-center gap-4 px-4 py-4 text-left transition hover:bg-slate-50 sm:px-5"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lime-100 text-lime-800"><BookOpen className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2"><span className="text-sm font-bold text-slate-950">{subjectKey}</span><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-semibold text-slate-500">{subjectChapters.length} chapters</span><span className="text-[10px] text-slate-400">{subjectDone} mastered</span></span>
                <span className="mt-2 block h-1.5 max-w-xs overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-lime-400" style={{ width: `${subjectChapters.length ? subjectDone / subjectChapters.length * 100 : 0}%` }} /></span>
              </span>
              <span className="text-[10px] font-semibold text-slate-400">{isOpen ? 'Hide chapters' : 'Show chapters'}</span>
              {isOpen ? <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" /> : <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />}
            </button>

            {isOpen && <div className="border-t border-slate-100 bg-slate-50/50 p-3 sm:p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {sec!.chapters.map((ch) => {
                const key = `${sec!.subject}_${ch}`.toLowerCase().replace(/\s+/g, '_');
                const item = progressMap[key] || { theory: 'not_started', pyq: 'not_started', samples: 'not_started' };

                return (
                  <div key={ch} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4 hover:border-slate-300 transition">
                    <div className="flex items-start justify-between">
                      <h3 className="text-sm font-bold text-slate-900 font-sans">{ch}</h3>
                      <button
                        type="button"
                        onClick={() => onStartPractice(sec!.subject as Subject, ch)}
                        className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-xs font-bold transition flex items-center space-x-1 shrink-0"
                      >
                        <Play className="w-3 h-3 fill-indigo-700" />
                        <span>Practice</span>
                      </button>
                    </div>

                    {/* 3 Activities Trackers */}
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-[11px]">
                      {/* Theory */}
                      <div className="space-y-1">
                        <span className="text-slate-400 font-mono block">Theory</span>
                        <select
                          value={item.theory}
                          onChange={(e) => updateStatus(key, 'theory', e.target.value)}
                          className={`w-full p-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            item.theory === 'completed'
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                              : item.theory === 'in_progress'
                              ? 'bg-amber-50 border-amber-300 text-amber-800'
                              : 'bg-slate-50 border-slate-200 text-slate-600'
                          }`}
                        >
                          <option value="not_started">Todo</option>
                          <option value="in_progress">In Progress</option>
                          <option value="completed">Completed</option>
                        </select>
                      </div>

                      {/* PYQs */}
                      <div className="space-y-1">
                        <span className="text-slate-400 font-mono block">PYQs</span>
                        <select
                          value={item.pyq}
                          onChange={(e) => updateStatus(key, 'pyq', e.target.value)}
                          className={`w-full p-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            item.pyq === 'completed'
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                              : item.pyq === 'in_progress'
                              ? 'bg-amber-50 border-amber-300 text-amber-800'
                              : 'bg-slate-50 border-slate-200 text-slate-600'
                          }`}
                        >
                          <option value="not_started">Todo</option>
                          <option value="in_progress">In Progress</option>
                          <option value="completed">Completed</option>
                        </select>
                      </div>

                      {/* Samples */}
                      <div className="space-y-1">
                        <span className="text-slate-400 font-mono block">Samples</span>
                        <select
                          value={item.samples}
                          onChange={(e) => updateStatus(key, 'samples', e.target.value)}
                          className={`w-full p-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            item.samples === 'completed'
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                              : item.samples === 'in_progress'
                              ? 'bg-amber-50 border-amber-300 text-amber-800'
                              : 'bg-slate-50 border-slate-200 text-slate-600'
                          }`}
                        >
                          <option value="not_started">Todo</option>
                          <option value="in_progress">In Progress</option>
                          <option value="completed">Completed</option>
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            </div>}
          </div>
          );
        })}
      </div>
    </div>
  );
};
