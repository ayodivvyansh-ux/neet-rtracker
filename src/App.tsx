/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { CBTExamInterface } from './components/CBTExamInterface';
import { CreateTest } from './components/CreateTest';
import { Dashboard } from './components/Dashboard';
import { MainNavView, Navbar } from './components/Navbar';
import { PreExamInstructions } from './components/PreExamInstructions';
import { QuestionDetails } from './components/QuestionDetails';
import { QuestionLibrary } from './components/QuestionLibrary';
import { TestResults } from './components/TestResults';
import { SyllabusTrackerView } from './components/syllabus/SyllabusTrackerView';
import { TrendAnalyticsView } from './components/trend/TrendAnalyticsView';
import { StudyRoomsView } from './components/chat/StudyRoomsView';
import { MockChallengesView } from './components/challenges/MockChallengesView';
import { StudentProfileView } from './components/profile/StudentProfileView';
import {
  generateCbtTestSession,
  submitAndScoreCbtTest
} from './services/questionBankService';
import {
  CbtTestConfig,
  CbtTestResult,
  CbtTestSession,
  QuestionBankRecord,
  QuestionCBTStatus,
  Subject
} from './types';

export default function App() {
  // Navigation view state
  const [currentView, setCurrentView] = useState<MainNavView>('dashboard');

  // Currently inspected question for Question Details screen
  const [selectedQuestion, setSelectedQuestion] = useState<QuestionBankRecord | null>(null);
  const [libraryInitialSubject, setLibraryInitialSubject] = useState<string>('All');

  // Pre-exam instructions session state
  const [pendingInstructionSession, setPendingInstructionSession] = useState<CbtTestSession | null>(null);

  // Active examination state
  const [activeTestSession, setActiveTestSession] = useState<CbtTestSession | null>(null);

  // Results & scorecard state
  const [activeTestResult, setActiveTestResult] = useState<{
    session: CbtTestSession;
    result: CbtTestResult;
  } | null>(null);

  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Start CBT Examination
  const handleStartExam = (session: CbtTestSession) => {
    setActiveTestResult(null);
    setSelectedQuestion(null);
    setPendingInstructionSession(session);
  };

  const handleStartChapterPractice = async (subject: Subject, chapter: string) => {
    try {
      const session = await generateCbtTestSession({
        title: `${chapter} Practice Set`,
        exam: 'NEET',
        subject: subject,
        selectedChapters: [chapter],
        difficulty: 'Medium',
        questionCount: 15,
        durationMinutes: 30,
        mode: 'chapterwise'
      });
      handleStartExam(session);
    } catch (err: any) {
      setErrorBanner(err.message || 'Failed to generate practice session.');
    }
  };

  // Submit and Score CBT Exam
  const handleSubmitExam = async (
    userResponses: Record<string, string | null>,
    timeSpentPerQuestion: Record<string, number>,
    questionStatuses: Record<string, QuestionCBTStatus>
  ) => {
    if (!activeTestSession) return;

    try {
      const result = await submitAndScoreCbtTest(
        activeTestSession,
        userResponses,
        timeSpentPerQuestion,
        questionStatuses
      );

      const completedSession: CbtTestSession = {
        ...activeTestSession,
        completedAt: Date.now(),
        isSubmitted: true,
        userResponses,
        timeSpentPerQuestion,
        questionStatuses,
        result
      };

      setActiveTestResult({
        session: completedSession,
        result
      });
      setActiveTestSession(null);
    } catch (err: any) {
      setErrorBanner(err.message || 'Error evaluating test submission.');
    }
  };

  // Exit Exam without saving
  const handleExitWithoutSaving = () => {
    setActiveTestSession(null);
    setCurrentView('dashboard');
  };

  // Retake full exam
  const handleRetakeFullTest = async () => {
    if (!activeTestResult) return;
    const oldSession = activeTestResult.session;
    try {
      const newSession = await generateCbtTestSession({
        title: `Repeated: ${oldSession.title}`,
        exam: oldSession.exam as any,
        subject: oldSession.subject as any,
        selectedChapters: [],
        difficulty: oldSession.difficulty as any,
        questionCount: oldSession.questions.length,
        durationMinutes: oldSession.durationMinutes,
        mode: oldSession.mode as any
      });
      handleStartExam(newSession);
    } catch (err: any) {
      setErrorBanner(err.message || 'Failed to generate repeat test.');
    }
  };

  // Retake incorrect questions only
  const handleRetakeIncorrectOnly = (wrongQuestionIds: string[]) => {
    if (!activeTestResult || wrongQuestionIds.length === 0) return;
    const oldSession = activeTestResult.session;
    const filteredQuestions = oldSession.questions.filter((q) => wrongQuestionIds.includes(q.id));

    if (filteredQuestions.length === 0) return;

    const initialResponses: Record<string, string | null> = {};
    const initialStatuses: Record<string, QuestionCBTStatus> = {};
    const initialTime: Record<string, number> = {};

    filteredQuestions.forEach((q, idx) => {
      initialResponses[q.id] = null;
      initialStatuses[q.id] = idx === 0 ? 'NOT_ANSWERED' : 'NOT_VISITED';
      initialTime[q.id] = 0;
    });

    const revisionSession: CbtTestSession = {
      id: `test_rev_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      title: `Mistakes Revision (${filteredQuestions.length} Questions)`,
      exam: oldSession.exam,
      subject: oldSession.subject,
      difficulty: oldSession.difficulty,
      mode: 'revision',
      questions: filteredQuestions,
      durationMinutes: Math.max(5, filteredQuestions.length * 2),
      startedAt: Date.now(),
      userResponses: initialResponses,
      questionStatuses: initialStatuses,
      timeSpentPerQuestion: initialTime,
      isSubmitted: false
    };

    handleStartExam(revisionSession);
  };

  // 0. SCREEN: Pre-Exam Instructions Screen
  if (pendingInstructionSession) {
    return (
      <PreExamInstructions
        testSession={pendingInstructionSession}
        onStartExam={(session) => {
          setPendingInstructionSession(null);
          setActiveTestSession(session);
        }}
        onCancel={() => setPendingInstructionSession(null)}
      />
    );
  }

  // 1. SCREEN: Active CBT Exam (Full Viewport NTA Simulator)
  if (activeTestSession) {
    return (
      <CBTExamInterface
        testSession={activeTestSession}
        onSubmitExam={handleSubmitExam}
        onExitWithoutSaving={handleExitWithoutSaving}
      />
    );
  }

  // 2. SCREEN: Test Result & Detailed Question Review
  if (activeTestResult) {
    return (
      <div className="z-app-shell min-h-screen flex flex-col font-sans">
        <Navbar
          currentView={currentView}
          onNavigate={(view) => {
            setActiveTestResult(null);
            if (view === 'library') setLibraryInitialSubject('All');
            setCurrentView(view);
          }}
        />
        <main className="flex-1 py-5 pb-28 md:pb-8 sm:py-7">
          <TestResults
            session={activeTestResult.session}
            result={activeTestResult.result}
            onRetakeFullTest={handleRetakeFullTest}
            onRetakeIncorrectOnly={handleRetakeIncorrectOnly}
            onBackToDashboard={() => {
              setActiveTestResult(null);
              setCurrentView('dashboard');
            }}
            onNavigateToCreateTest={() => {
              setActiveTestResult(null);
              setCurrentView('create_test');
            }}
          />
        </main>
      </div>
    );
  }

  // 3. SCREEN: Question Details
  if (selectedQuestion) {
    return (
      <div className="z-app-shell min-h-screen flex flex-col font-sans">
        <Navbar
          currentView="library"
          onNavigate={(view) => {
            setSelectedQuestion(null);
            if (view === 'library') setLibraryInitialSubject('All');
            setCurrentView(view);
          }}
        />
        <main className="flex-1 py-5 pb-28 md:pb-8 sm:py-7">
          <QuestionDetails
            question={selectedQuestion}
            onBack={() => setSelectedQuestion(null)}
          />
        </main>
      </div>
    );
  }

  // 4. Default Application Views with Navbar
  return (
    <div className="z-app-shell min-h-screen flex flex-col font-sans">
      <Navbar
        currentView={currentView}
        onNavigate={(view) => {
          if (view === 'library') setLibraryInitialSubject('All');
          setCurrentView(view);
        }}
        onQuickStartTest={() => setCurrentView('create_test')}
      />

      <main className="flex-1 py-5 pb-28 md:pb-8 sm:py-7">
        {currentView === 'dashboard' && (
          <Dashboard
            onNavigateToLibrary={(subject) => {
              setLibraryInitialSubject(subject || 'All');
              setCurrentView('library');
            }}
            onNavigateToCreateTest={() => setCurrentView('create_test')}
            onStartExam={handleStartExam}
            onViewPastResult={(pastSession) => {
              if (pastSession.result) {
                setActiveTestResult({
                  session: pastSession,
                  result: pastSession.result
                });
              }
            }}
          />
        )}

        {currentView === 'library' && (
          <QuestionLibrary
            initialSubject={libraryInitialSubject}
            onSelectQuestion={(q) => setSelectedQuestion(q)}
          />
        )}

        {currentView === 'create_test' && (
          <CreateTest
            onStartExam={handleStartExam}
            onNavigateToLibrary={(subject) => {
              setLibraryInitialSubject(subject || 'All');
              setCurrentView('library');
            }}
          />
        )}

        {currentView === 'syllabus' && (
          <SyllabusTrackerView onStartPractice={handleStartChapterPractice} />
        )}

        {currentView === 'trends' && (
          <TrendAnalyticsView onStartPractice={handleStartChapterPractice} />
        )}

        {currentView === 'study_rooms' && (
          <StudyRoomsView />
        )}

        {currentView === 'challenges' && (
          <MockChallengesView onStartChallengeTest={handleStartExam} />
        )}

        {currentView === 'profile' && (
          <StudentProfileView
            onViewPastResult={(pastSession) => {
              if (pastSession.result) {
                setActiveTestResult({
                  session: pastSession,
                  result: pastSession.result
                });
              }
            }}
          />
        )}
      </main>

      {/* Error / Alert Notification Modal */}
      {errorBanner && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="font-editorial-serif text-lg font-bold text-red-600">Notice</h3>
            <p className="text-xs text-slate-700 leading-relaxed">{errorBanner}</p>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="px-4 py-2 bg-black text-white rounded-lg text-xs font-bold hover:bg-slate-800 transition"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
