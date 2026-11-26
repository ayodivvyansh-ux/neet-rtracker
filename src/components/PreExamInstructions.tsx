/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { CbtTestSession } from '../types';
import { ArrowLeft, CheckCircle2, Clock, FileText, ShieldAlert, Sparkles, Award } from 'lucide-react';

interface PreExamInstructionsProps {
  testSession: CbtTestSession;
  onStartExam: (session: CbtTestSession) => void;
  onCancel: () => void;
}

export const PreExamInstructions: React.FC<PreExamInstructionsProps> = ({
  testSession,
  onStartExam,
  onCancel
}) => {
  const [acceptedDeclaration, setAcceptedDeclaration] = useState(false);

  const questions = testSession.questions || [];
  const totalQuestions = questions.length;
  const maxMarks = totalQuestions * 4;

  // Compute subject distribution
  const subjectDistribution = questions.reduce((acc, q) => {
    const subj = (q.subject || 'General').toUpperCase();
    acc[subj] = (acc[subj] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans text-slate-900">
      {/* Top Header */}
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between shadow-xs shrink-0">
        <div className="flex items-center space-x-3">
          <button
            type="button"
            onClick={onCancel}
            className="p-2 hover:bg-slate-100 rounded-lg text-slate-600 transition flex items-center space-x-1.5 text-xs font-semibold"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Dashboard</span>
          </button>
          <div className="h-4 w-px bg-slate-200" />
          <h1 className="text-base font-bold font-editorial-serif text-slate-950 flex items-center space-x-2">
            <span className="underline decoration-indigo-600 decoration-2 underline-offset-4">zenneet</span>
            <span className="text-slate-400 font-normal">| Examination Portal</span>
          </h1>
        </div>
        <div className="flex items-center space-x-2 bg-indigo-50 text-indigo-700 px-3 py-1 rounded-full text-xs font-mono font-bold">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Official NTA CBT Guidelines</span>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-5xl w-full mx-auto p-6 md:p-8 space-y-6">
        {/* Test Overview Banner */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 shadow-sm space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-100">
            <div>
              <span className="inline-block px-2.5 py-1 bg-slate-100 text-slate-700 rounded-md font-mono text-[11px] font-bold uppercase tracking-wider mb-2">
                {testSession.exam} — {testSession.mode.toUpperCase()} MODE
              </span>
              <h2 className="text-2xl md:text-3xl font-editorial-serif font-bold text-slate-950">
                {testSession.title}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-center">
                <span className="text-[10px] uppercase tracking-wider text-slate-400 font-mono block">Duration</span>
                <span className="text-base font-bold font-mono text-slate-900">{testSession.durationMinutes} Mins</span>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-center">
                <span className="text-[10px] uppercase tracking-wider text-slate-400 font-mono block">Questions</span>
                <span className="text-base font-bold font-mono text-slate-900">{totalQuestions} Qs</span>
              </div>
              <div className="bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-2.5 text-center">
                <span className="text-[10px] uppercase tracking-wider text-indigo-600 font-mono block">Max Marks</span>
                <span className="text-base font-bold font-mono text-indigo-950">+{maxMarks} Marks</span>
              </div>
            </div>
          </div>

          {/* Quick Marking Scheme */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs">
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center space-x-3 text-emerald-900">
              <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white font-bold flex items-center justify-center shrink-0 font-mono">
                +4
              </div>
              <div>
                <span className="font-bold block">Correct Answer</span>
                <span className="text-[11px] opacity-80">Awarded for every right choice</span>
              </div>
            </div>

            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 flex items-center space-x-3 text-rose-900">
              <div className="w-8 h-8 rounded-lg bg-rose-600 text-white font-bold flex items-center justify-center shrink-0 font-mono">
                -1
              </div>
              <div>
                <span className="font-bold block">Incorrect Answer</span>
                <span className="text-[11px] opacity-80">Negative marking for wrong attempt</span>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center space-x-3 text-slate-700">
              <div className="w-8 h-8 rounded-lg bg-slate-300 text-slate-800 font-bold flex items-center justify-center shrink-0 font-mono">
                0
              </div>
              <div>
                <span className="font-bold block">Unattempted</span>
                <span className="text-[11px] opacity-80">No marks deducted or added</span>
              </div>
            </div>
          </div>
        </div>

        {/* Subject Breakdown & Guidelines Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Left 2 cols: Instructions & Palette */}
          <div className="md:col-span-2 space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
              <h3 className="text-base font-bold font-editorial-serif text-slate-950 flex items-center space-x-2">
                <FileText className="w-4 h-4 text-indigo-600" />
                <span>General Instructions & CBT Navigation</span>
              </h3>
              <ul className="space-y-3 text-xs text-slate-700 leading-relaxed list-disc pl-4">
                <li>The clock has been set at the server and the countdown timer at the top right corner of screen will display the remaining time available for you to complete the examination.</li>
                <li>The Question Palette displayed on the right side of screen will show the status of each question using color-coded indicators.</li>
                <li>To answer a question, click on one of the option radio buttons (A, B, C, or D). To change your answer, click another option or click <strong>Clear Response</strong>.</li>
                <li>To save your answer and move to the next question, click <strong>Save & Next</strong>.</li>
                <li>To mark a question for review without clearing your answer (or if answered), click <strong>Mark for Review & Next</strong>. Marked questions are evaluated if answered.</li>
              </ul>
            </div>

            {/* Question Status Legend Card */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
              <h3 className="text-base font-bold font-editorial-serif text-slate-950 flex items-center space-x-2">
                <Award className="w-4 h-4 text-indigo-600" />
                <span>NTA Question Status Legend</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="flex items-center space-x-3 p-2.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <span className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-300 text-slate-500 font-bold flex items-center justify-center font-mono text-xs shrink-0">
                    1
                  </span>
                  <div>
                    <span className="font-bold text-slate-900 block">Not Visited</span>
                    <span className="text-[11px] text-slate-500">You have not visited the question yet.</span>
                  </div>
                </div>

                <div className="flex items-center space-x-3 p-2.5 bg-amber-50/50 border border-amber-200 rounded-xl">
                  <span className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 font-bold flex items-center justify-center font-mono text-xs shrink-0">
                    2
                  </span>
                  <div>
                    <span className="font-bold text-amber-950 block">Not Answered</span>
                    <span className="text-[11px] text-amber-800">Visited but answer not submitted.</span>
                  </div>
                </div>

                <div className="flex items-center space-x-3 p-2.5 bg-emerald-50/50 border border-emerald-200 rounded-xl">
                  <span className="w-7 h-7 rounded-lg bg-black text-white font-bold flex items-center justify-center font-mono text-xs shrink-0">
                    3
                  </span>
                  <div>
                    <span className="font-bold text-slate-900 block">Answered</span>
                    <span className="text-[11px] text-slate-600">Answer saved. Will be evaluated.</span>
                  </div>
                </div>

                <div className="flex items-center space-x-3 p-2.5 bg-purple-50/50 border border-purple-200 rounded-xl">
                  <span className="w-7 h-7 rounded-lg bg-purple-50 border border-purple-200 text-purple-800 font-bold flex items-center justify-center font-mono text-xs shrink-0">
                    ★
                  </span>
                  <div>
                    <span className="font-bold text-purple-950 block">Marked for Review</span>
                    <span className="text-[11px] text-purple-800">Marked without saving answer.</span>
                  </div>
                </div>

                <div className="flex items-center space-x-3 p-2.5 bg-purple-900/10 border border-purple-300 rounded-xl sm:col-span-2">
                  <span className="w-7 h-7 rounded-lg bg-purple-900 text-white font-bold flex items-center justify-center font-mono text-xs shrink-0">
                    ✪
                  </span>
                  <div>
                    <span className="font-bold text-purple-950 block">Answered & Marked for Review</span>
                    <span className="text-[11px] text-purple-800">Answer saved and marked for review. Will be considered for evaluation.</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right col: Subject distribution & Declaration */}
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
              <h3 className="text-base font-bold font-editorial-serif text-slate-950">
                Subject Distribution
              </h3>
              <div className="space-y-2.5 text-xs">
                {Object.entries(subjectDistribution).map(([subj, count]) => (
                  <div key={subj} className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200 font-mono">
                    <span className="font-bold text-slate-800">{subj}</span>
                    <span className="bg-white px-2.5 py-1 rounded-md border border-slate-200 text-slate-900 font-bold">
                      {count} Questions ({count * 4} Marks)
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Declaration Card */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
              <h3 className="text-base font-bold font-editorial-serif text-slate-950 flex items-center space-x-2">
                <ShieldAlert className="w-4 h-4 text-indigo-600" />
                <span>Declaration</span>
              </h3>
              <label className="flex items-start space-x-3 cursor-pointer text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={acceptedDeclaration}
                  onChange={(e) => setAcceptedDeclaration(e.target.checked)}
                  className="mt-0.5 w-4 h-4 text-black rounded border-slate-300 focus:ring-black"
                />
                <span className="leading-relaxed">
                  I have read all the instructions carefully. I agree not to use unfair means, and understand that my test will be auto-submitted when time expires.
                </span>
              </label>

              <button
                type="button"
                disabled={!acceptedDeclaration}
                onClick={() => onStartExam(testSession)}
                className={`w-full py-3 rounded-xl font-bold text-xs uppercase tracking-wider transition shadow-sm flex items-center justify-center space-x-2 ${
                  acceptedDeclaration
                    ? 'bg-black hover:bg-slate-900 text-white cursor-pointer'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                <span>Start Examination</span>
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
