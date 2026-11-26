/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { User, Award, Flame, Target, Shield, BookOpen, CheckCircle, AlertTriangle, Plus, Trash2 } from 'lucide-react';
import { CbtTestSession } from '../../types';
import { getSavedTestHistory } from '../../services/questionBankService';

interface StudentProfileViewProps {
  onViewPastResult: (session: CbtTestSession) => void;
}

export const StudentProfileView: React.FC<StudentProfileViewProps> = ({ onViewPastResult }) => {
  const [testHistory, setTestHistory] = useState<CbtTestSession[]>([]);
  const [mustDoChapters, setMustDoChapters] = useState<string[]>(['Rotational Motion', 'Chemical Equilibrium', 'Plant Physiology']);
  const [greenZoneChapters, setGreenZoneChapters] = useState<string[]>(['Human Physiology', 'Morphology of Flowering Plants', 'Current Electricity']);
  const [newChapterInput, setNewChapterInput] = useState<string>('');
  const [targetList, setTargetList] = useState<'mustDo' | 'greenZone'>('mustDo');

  useEffect(() => {
    const history = getSavedTestHistory();
    setTestHistory(history);

    try {
      const savedMustDo = localStorage.getItem('zenneet_must_do_v1');
      if (savedMustDo) setMustDoChapters(JSON.parse(savedMustDo));
      const savedGreen = localStorage.getItem('zenneet_green_zone_v1');
      if (savedGreen) setGreenZoneChapters(JSON.parse(savedGreen));
    } catch (e) {}
  }, []);

  const saveLists = (mustDo: string[], green: string[]) => {
    setMustDoChapters(mustDo);
    setGreenZoneChapters(green);
    try {
      localStorage.setItem('zenneet_must_do_v1', JSON.stringify(mustDo));
      localStorage.setItem('zenneet_green_zone_v1', JSON.stringify(green));
    } catch (e) {}
  };

  const handleAddChapter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChapterInput.trim()) return;
    if (targetList === 'mustDo') {
      if (!mustDoChapters.includes(newChapterInput.trim())) {
        saveLists([...mustDoChapters, newChapterInput.trim()], greenZoneChapters);
      }
    } else {
      if (!greenZoneChapters.includes(newChapterInput.trim())) {
        saveLists(mustDoChapters, [...greenZoneChapters, newChapterInput.trim()]);
      }
    }
    setNewChapterInput('');
  };

  const removeChapter = (listType: 'mustDo' | 'greenZone', ch: string) => {
    if (listType === 'mustDo') {
      saveLists(mustDoChapters.filter((c) => c !== ch), greenZoneChapters);
    } else {
      saveLists(mustDoChapters, greenZoneChapters.filter((c) => c !== ch));
    }
  };

  // Stats calculation
  const totalTests = testHistory.length;
  const bestScore = totalTests > 0 ? Math.max(...testHistory.map((t) => t.result?.totalScore || 0)) : 0;
  const avgScore = totalTests > 0 ? Math.round(testHistory.reduce((acc, t) => acc + (t.result?.totalScore || 0), 0) / totalTests) : 0;
  const avgAccuracy = totalTests > 0 ? Math.round(testHistory.reduce((acc, t) => acc + (t.result?.accuracy || 0), 0) / totalTests) : 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 font-sans">
      {/* Profile Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 shadow-xs flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="flex items-center space-x-5">
          <div className="w-20 h-20 rounded-2xl bg-black text-white font-black flex items-center justify-center text-2xl shadow-md">
            NZ
          </div>
          <div className="space-y-1">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-md">
              NEET UG Aspirant
            </span>
            <h1 className="text-2xl font-editorial-serif font-bold text-slate-950 mt-1">
              Aspirant Scholar
            </h1>
            <p className="text-xs text-slate-500 font-mono">@aspirant_scholar • Member since Nov 2026</p>
          </div>
        </div>

        {/* Aggregate Stats Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 w-full md:w-auto">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center">
            <span className="text-[10px] uppercase font-mono text-slate-400 block">Tests Attempted</span>
            <span className="text-lg font-bold font-mono text-slate-900">{totalTests}</span>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center">
            <span className="text-[10px] uppercase font-mono text-slate-400 block">Best Score</span>
            <span className="text-lg font-bold font-mono text-emerald-700">{bestScore}</span>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center">
            <span className="text-[10px] uppercase font-mono text-slate-400 block">Avg Score</span>
            <span className="text-lg font-bold font-mono text-indigo-700">{avgScore}</span>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center">
            <span className="text-[10px] uppercase font-mono text-slate-400 block">Accuracy</span>
            <span className="text-lg font-bold font-mono text-purple-700">{avgAccuracy}%</span>
          </div>
        </div>
      </div>

      {/* Must Do vs Green Zone Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {/* Must Do Chapters */}
        <div className="bg-white rounded-2xl border border-rose-200 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-rose-100">
            <h2 className="text-base font-bold font-editorial-serif text-rose-950 flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <span>MUST DO — Weak Chapters ({mustDoChapters.length})</span>
            </h2>
          </div>

          <div className="space-y-2">
            {mustDoChapters.map((ch) => (
              <div key={ch} className="flex items-center justify-between p-3 bg-rose-50/50 rounded-xl border border-rose-100 text-xs">
                <span className="font-bold text-rose-950">{ch}</span>
                <button
                  type="button"
                  onClick={() => removeChapter('mustDo', ch)}
                  className="text-rose-400 hover:text-rose-700 p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Green Zone Chapters */}
        <div className="bg-white rounded-2xl border border-emerald-200 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-emerald-100">
            <h2 className="text-base font-bold font-editorial-serif text-emerald-950 flex items-center space-x-2">
              <CheckCircle className="w-4 h-4 text-emerald-600" />
              <span>GREEN ZONE — Mastered Chapters ({greenZoneChapters.length})</span>
            </h2>
          </div>

          <div className="space-y-2">
            {greenZoneChapters.map((ch) => (
              <div key={ch} className="flex items-center justify-between p-3 bg-emerald-50/50 rounded-xl border border-emerald-100 text-xs">
                <span className="font-bold text-emerald-950">{ch}</span>
                <button
                  type="button"
                  onClick={() => removeChapter('greenZone', ch)}
                  className="text-emerald-400 hover:text-emerald-700 p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Add Chapter Form */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900">Classify Chapter Manually</h3>
        <form onSubmit={handleAddChapter} className="flex flex-col sm:flex-row items-center gap-3">
          <input
            type="text"
            placeholder="Chapter name..."
            value={newChapterInput}
            onChange={(e) => setNewChapterInput(e.target.value)}
            className="flex-1 w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900"
          />
          <select
            value={targetList}
            onChange={(e) => setTargetList(e.target.value as any)}
            className="w-full sm:w-auto p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900"
          >
            <option value="mustDo">Add to Must Do</option>
            <option value="greenZone">Add to Green Zone</option>
          </select>
          <button
            type="submit"
            className="w-full sm:w-auto px-6 py-3 bg-black hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition shadow-xs"
          >
            Classify Chapter
          </button>
        </form>
      </div>

      {/* Test History Section */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <h2 className="text-base font-bold font-editorial-serif text-slate-950">Past Mock Test History</h2>
        {testHistory.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">No completed mock tests recorded yet. Take a test to build your history!</p>
        ) : (
          <div className="space-y-3">
            {testHistory.map((s) => (
              <div key={s.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-200 gap-3">
                <div>
                  <span className="text-[10px] font-mono text-slate-400 uppercase block">{new Date(s.completedAt || s.startedAt).toLocaleDateString()}</span>
                  <h3 className="text-xs font-bold text-slate-900">{s.title}</h3>
                </div>
                <div className="flex items-center space-x-4">
                  <div className="text-right font-mono text-xs">
                    <span className="font-bold text-slate-950 block">{s.result?.totalScore || 0} Marks</span>
                    <span className="text-[10px] text-slate-500">{s.result?.accuracy || 0}% Accuracy</span>
                  </div>
                  {s.result && (
                    <button
                      type="button"
                      onClick={() => onViewPastResult(s)}
                      className="px-3 py-1.5 bg-black text-white rounded-lg text-xs font-semibold hover:bg-slate-800 transition"
                    >
                      View Report
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
