/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { AuthScreen } from './components/auth/AuthScreen';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { hasPendingGuestPasswordSetup, initializeAuthSession, subscribeToAuthState } from './services/auth';
import { CBTExamInterface } from './components/CBTExamInterface';
import { CreateTest } from './components/CreateTest';
import { Dashboard } from './components/Dashboard';
import { MainNavView, Navbar } from './components/Navbar';
import { PreExamInstructions } from './components/PreExamInstructions';
import { TestResults } from './components/TestResults';
import { QuizModeView } from './components/QuizModeView';
import { MistakeRevisionView } from './components/MistakeRevisionView';
import type { ChapterQuizSession, QuizSubject } from './services/chapterQuizService';
import { createBacklogMasteryQuiz, createBacklogStudyQuiz } from './services/chapterQuizService';
import { SyllabusTrackerView } from './components/syllabus/SyllabusTrackerView';
import { TrendAnalyticsView } from './components/trend/TrendAnalyticsView';
import { StudentProfileView } from './components/profile/StudentProfileView';
import { BacklogBusterView } from './components/BacklogBusterView';
import { MellowReminderService } from './components/MellowReminderService';
import {
  generateBaselineDiagnosticSession,
  generateCbtTestSession,
  generateBacklogScheduledTestSession,
  submitAndScoreCbtTest
} from './services/questionBankService';
import {
  CbtTestResult,
  CbtTestSession,
  QuestionCBTStatus,
  Subject
} from './types';

export default function App() {
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured());
  const [authSession, setAuthSession] = useState<Session | null>(null);
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.hash.replace(/^#/, '')).get('type') === 'recovery';
  });

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeToAuthState((nextSession, event) => {
      if (!active) return;
      setAuthSession(nextSession);
      if (event === 'PASSWORD_RECOVERY') setPasswordRecoveryMode(true);
      if (event === 'SIGNED_OUT') setPasswordRecoveryMode(false);
    });

    initializeAuthSession()
      .then((session) => {
        if (!active) return;
        setAuthSession(session);
        setAuthReady(true);
      })
      .catch((error) => {
        console.error('[Auth] Could not restore the saved session:', error);
        if (active) setAuthReady(true);
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  if (isSupabaseConfigured() && !authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f7f8f2] text-sm font-semibold text-slate-500">
        Restoring your secure study session…
      </div>
    );
  }

  const finishGuestAccountSetup = Boolean(authSession && !authSession.user.is_anonymous && hasPendingGuestPasswordSetup());

  if (passwordRecoveryMode || finishGuestAccountSetup || !authSession || authSession.user.is_anonymous || !isSupabaseConfigured()) {
    return (
      <AuthScreen
        recoveryMode={passwordRecoveryMode || finishGuestAccountSetup}
        isGuestSession={Boolean(authSession?.user.is_anonymous)}
        onPasswordUpdated={() => {
          setPasswordRecoveryMode(false);
          if (typeof window !== 'undefined' && window.location.hash.includes('type=recovery')) {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
          }
        }}
      />
    );
  }

  return <AuthenticatedApp authSession={authSession} />;
}

function AuthenticatedApp({ authSession }: { authSession: Session | null }) {
  // Navigation view state
  const [currentView, setCurrentView] = useState<MainNavView>('dashboard');

  // Optional subject/chapter preset when Quiz Mode is opened from another module.
  const [quizPreset, setQuizPreset] = useState<{ examSource?: 'NEET' | 'JEE_MAIN'; subject?: QuizSubject; chapterName?: string } | null>(null);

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
  const [backlogQuizSession, setBacklogQuizSession] = useState<ChapterQuizSession | null>(null);

  // Start CBT Examination
  const handleStartExam = (session: CbtTestSession) => {
    setActiveTestResult(null);
    setPendingInstructionSession(session);
  };

  // Syllabus and Trends chapter actions open untimed Quiz Mode with the
  // selected subject/chapter prefilled. The NTA CBT engine remains separate.
  const handleStartChapterPractice = (subject: Subject, chapter: string, examSource: 'NEET' | 'JEE_MAIN' = 'NEET') => {
    setQuizPreset({ examSource, subject: subject.toUpperCase() as QuizSubject, chapterName: chapter });
    setActiveTestResult(null);
    setCurrentView('quiz');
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

      let persistenceWarning: string | null = null;
      if (activeTestSession.mode === 'backlog_diagnostic') {
        const { error: diagnosticError } = await supabase.rpc('record_my_backlog_diagnostic', {
          p_test_id: activeTestSession.id
        });
        if (diagnosticError) {
          console.error('[Baseline Diagnostic] Baseline persistence failed:', diagnosticError);
          persistenceWarning = `The test was scored, but its baseline summary could not be recorded: ${diagnosticError.message}`;
        }
      }
      if (activeTestSession.backlogTaskId) {
        const { error: taskError } = await supabase.rpc('complete_my_backlog_test_task', {
          p_task_id: activeTestSession.backlogTaskId,
          p_test_id: activeTestSession.id
        });
        if (taskError) {
          console.error('[Backlog Buster] Scheduled assessment task completion failed:', taskError);
          persistenceWarning = `The test was scored, but the linked plan task was not marked complete: ${taskError.message}`;
        }
      }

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
      if (persistenceWarning) setErrorBanner(persistenceWarning);
      setActiveTestSession(null);
    } catch (err: any) {
      setErrorBanner(err.message || 'Error evaluating test submission.');
    }
  };

  // Exit Exam without saving
  const handleExitWithoutSaving = () => {
    const shouldReturnToBacklog = Boolean(activeTestSession &&
      ['backlog_diagnostic', 'backlog_scheduled_test'].includes(activeTestSession.mode));
    setActiveTestSession(null);
    setCurrentView(shouldReturnToBacklog ? 'backlog_buster' : 'dashboard');
  };

  // Retake full exam
  const handleRetakeFullTest = async () => {
    if (!activeTestResult) return;
    const oldSession = activeTestResult.session;
    if (oldSession.backlogTaskId) {
      setErrorBanner('This assessment is permanently linked to its completed NCERT plan task. It cannot be cloned as a second scheduled attempt; use the regular CBT builder for additional practice. The original score and task history have been preserved.');
      return;
    }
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
    if (oldSession.backlogTaskId) {
      setErrorBanner('Incorrect-question retakes from a linked scheduled assessment are not yet persisted as a secure CBT session. Use the Mistake Revision queue for tracked retakes; the original scheduled-test result remains intact.');
      return;
    }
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
            if (view !== 'quiz') setQuizPreset(null);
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
              const returnView = ['backlog_diagnostic', 'backlog_scheduled_test'].includes(activeTestResult?.session.mode || '') ? 'backlog_buster' : 'dashboard';
              setActiveTestResult(null);
              setCurrentView(returnView);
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

  // 4. Default Application Views with Navbar
  return (
    <div className="z-app-shell min-h-screen flex flex-col font-sans">
      <Navbar
        currentView={currentView}
        onNavigate={(view) => {
          if (view !== 'quiz') setQuizPreset(null);
          setCurrentView(view);
        }}
        onQuickStartTest={() => { setQuizPreset(null); setCurrentView('create_test'); }}
      />

      <main className="flex-1 py-5 pb-28 md:pb-8 sm:py-7">
        {currentView === 'backlog_buster' && (
          <BacklogBusterView
            onStartStudy={(taskId) => {
              void createBacklogStudyQuiz(taskId)
                .then((session) => { setBacklogQuizSession(session); setQuizPreset(null); setCurrentView('quiz'); })
                .catch((err:any) => setErrorBanner(err?.message || 'Could not start this NCERT study block.'));
            }}
            onStartMastery={(chapterId) => {
              void createBacklogMasteryQuiz(chapterId, 20)
                .then((session) => { setBacklogQuizSession(session); setQuizPreset(null); setCurrentView('quiz'); })
                .catch((err:any) => setErrorBanner(err?.message || 'Could not start this mastery check.'));
            }}
            onStartRevision={() => setCurrentView('revision')}
            onStartBaselineDiagnostic={() => {
              void generateBaselineDiagnosticSession()
                .then(handleStartExam)
                .catch((err:any) => setErrorBanner(err?.message || 'Could not start the baseline diagnostic.'));
            }}
            onStartTest={(taskId) => {
              void generateBacklogScheduledTestSession(taskId)
                .then(handleStartExam)
                .catch((err:any) => setErrorBanner(err?.message || 'Could not start the scheduled assessment.'));
            }}
          />
        )}

        {currentView === 'dashboard' && (
          <Dashboard
            studentName={String(authSession?.user.user_metadata?.full_name || authSession?.user.email?.split('@')[0] || '')}
            onNavigateToBacklog={() => setCurrentView('backlog_buster')}
            onNavigateToQuiz={(subject) => {
              setQuizPreset(subject ? { subject: subject.toUpperCase() as QuizSubject } : null);
              setCurrentView('quiz');
            }}
            onNavigateToCreateTest={() => setCurrentView('create_test')}
            onNavigateToRevision={() => setCurrentView('revision')}
            onNavigateToSyllabus={() => setCurrentView('syllabus')}
            onNavigateToInsights={() => setCurrentView('trends')}
            onStartStudy={(taskId) => {
              void createBacklogStudyQuiz(taskId)
                .then((session) => { setBacklogQuizSession(session); setQuizPreset(null); setCurrentView('quiz'); })
                .catch((err: any) => setErrorBanner(err?.message || 'Could not start this learning mission.'));
            }}
            onStartMastery={(chapterId) => {
              void createBacklogMasteryQuiz(chapterId, 20)
                .then((session) => { setBacklogQuizSession(session); setQuizPreset(null); setCurrentView('quiz'); })
                .catch((err: any) => setErrorBanner(err?.message || 'Could not start this mastery check.'));
            }}
            onStartTest={(taskId) => {
              void generateBacklogScheduledTestSession(taskId)
                .then(handleStartExam)
                .catch((err: any) => setErrorBanner(err?.message || 'Could not start the scheduled assessment.'));
            }}
            onStartBaselineDiagnostic={() => {
              void generateBaselineDiagnosticSession()
                .then(handleStartExam)
                .catch((err: any) => setErrorBanner(err?.message || 'Could not start the baseline diagnostic.'));
            }}
          />
        )}

        {currentView === 'quiz' && (
          <QuizModeView
            initialExamSource={quizPreset?.examSource}
            initialSubject={quizPreset?.subject}
            initialChapterName={quizPreset?.chapterName}
            initialSession={backlogQuizSession}
            onExitBacklog={() => { setBacklogQuizSession(null); setCurrentView('backlog_buster'); }}
          />
        )}

        {currentView === 'revision' && <MistakeRevisionView />}

        {currentView === 'create_test' && (
          <CreateTest
            onStartExam={handleStartExam}
            onNavigateToQuiz={() => {
              setQuizPreset(null);
              setCurrentView('quiz');
            }}
          />
        )}

        {currentView === 'syllabus' && (
          <SyllabusTrackerView onStartPractice={handleStartChapterPractice} />
        )}

        {currentView === 'trends' && (
          <TrendAnalyticsView onStartPractice={handleStartChapterPractice} />
        )}


        {currentView === 'profile' && (
          <StudentProfileView
            authUser={authSession?.user || null}
            onSignOut={() => setCurrentView('dashboard')}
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

      <MellowReminderService
        studentId={authSession?.user.id || ''}
        onOpenPlan={() => setCurrentView('backlog_buster')}
        onStartTask={(task) => {
          if (task.type === 'study') {
            void createBacklogStudyQuiz(task.id)
              .then((session) => { setBacklogQuizSession(session); setQuizPreset(null); setCurrentView('quiz'); })
              .catch((err:any) => setErrorBanner(err?.message || 'Could not start this Mellow mission.'));
          } else if (task.type === 'chapter_mastery' && task.chapterId) {
            void createBacklogMasteryQuiz(task.chapterId, 20)
              .then((session) => { setBacklogQuizSession(session); setQuizPreset(null); setCurrentView('quiz'); })
              .catch((err:any) => setErrorBanner(err?.message || 'Could not start this mastery check.'));
          } else if (['chapter_test','part_test','full_mock'].includes(task.type)) {
            void generateBacklogScheduledTestSession(task.id)
              .then(handleStartExam)
              .catch((err:any) => setErrorBanner(err?.message || 'Could not start this scheduled assessment.'));
          }
        }}
      />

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
