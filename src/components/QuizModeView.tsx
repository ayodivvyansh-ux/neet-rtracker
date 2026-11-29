/**
 * Zenneet chapter-wise Quiz Mode.
 * Unlike the NTA CBT screen, each answer is submitted and checked independently.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, BookOpen, Check, CheckCircle2, ChevronDown,
  CircleHelp, Clock3, Flame, GraduationCap, Loader2, LockKeyhole,
  RotateCcw, Sparkles, Target, X, XCircle
} from 'lucide-react';
import { MathRenderer } from './MathRenderer';
import { QuestionImage } from './QuestionImage';
import { ShareQuestionButton } from './chat/ShareQuestionButton';
import { getStandaloneQuestionImages } from '../services/imageService';
import {
  ChapterPracticeCatalogItem,
  ChapterQuizAnswerResult,
  ChapterQuizQuestion,
  ChapterQuizSession,
  QuizDifficulty,
  QuizExamSource,
  QuizSubject,
  createChapterQuiz,
  fetchChapterPracticeCatalog,
  submitChapterQuizAnswer
} from '../services/chapterQuizService';

const SUBJECTS: { id: QuizSubject; label: string; short: string; icon: string; tint: string }[] = [
  { id: 'PHYSICS', label: 'Physics', short: 'PHY', icon: '◉', tint: 'from-sky-50 to-blue-50' },
  { id: 'CHEMISTRY', label: 'Chemistry', short: 'CHEM', icon: '⚗', tint: 'from-violet-50 to-fuchsia-50' },
  { id: 'BOTANY', label: 'Botany', short: 'BOT', icon: '✳', tint: 'from-lime-50 to-emerald-50' },
  { id: 'ZOOLOGY', label: 'Zoology', short: 'ZOO', icon: '⌘', tint: 'from-amber-50 to-orange-50' }
];
const DIFFICULTIES: { value: QuizDifficulty; label: string }[] = [
  { value: 'ALL', label: 'All levels' },
  { value: 'EASY', label: 'Easy' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HARD', label: 'Hard' }
];
const QUESTION_COUNTS = [5, 10, 15, 20, 30];

function isNumericQuestion(question: ChapterQuizQuestion): boolean {
  return ['integer', 'numerical'].includes(question.question_type.toLowerCase())
    || ['INTEGER', 'NUMERICAL'].includes(question.answer_format.toUpperCase());
}

function prettySubject(subject: string): string {
  return subject.charAt(0) + subject.slice(1).toLowerCase();
}

function prettyExam(exam: QuizExamSource): string {
  return exam === 'JEE_MAIN' ? 'JEE Main' : 'NEET';
}

interface QuizOptionProps {
  optionKey: string;
  value: string;
  selected: boolean;
  disabled: boolean;
  state: 'idle' | 'correct' | 'wrong' | 'answer';
  onClick: () => void;
  question: ChapterQuizQuestion;
}

const QuizOption: React.FC<QuizOptionProps> = ({
  optionKey, value, selected, disabled, state, onClick, question
}) => {
  const stateClass = state === 'correct'
    ? 'border-emerald-400 bg-emerald-50 ring-2 ring-emerald-100 text-emerald-950'
    : state === 'wrong'
      ? 'border-rose-300 bg-rose-50 ring-2 ring-rose-100 text-rose-950'
      : state === 'answer'
        ? 'border-emerald-300 bg-emerald-50/70 text-emerald-950'
        : selected
          ? 'border-lime-500 bg-lime-50 ring-2 ring-lime-100 text-slate-950'
          : 'border-slate-200 bg-white hover:border-lime-300 hover:bg-lime-50/40 text-slate-800';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`group w-full flex items-start gap-3 rounded-2xl border p-4 sm:p-5 text-left transition-all duration-200 ${stateClass} ${disabled ? 'cursor-default' : 'hover:-translate-y-0.5 hover:shadow-sm'}`}
    >
      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border text-xs font-black transition-colors ${
        state === 'correct' || state === 'answer' ? 'border-emerald-600 bg-emerald-600 text-white'
        : state === 'wrong' ? 'border-rose-500 bg-rose-500 text-white'
        : selected ? 'border-lime-600 bg-lime-500 text-slate-950'
        : 'border-slate-200 bg-slate-50 text-slate-500 group-hover:border-lime-300'
      }`}>
        {state === 'correct' || state === 'answer' ? <Check className="h-4 w-4" />
          : state === 'wrong' ? <X className="h-4 w-4" /> : optionKey}
      </span>
      <span className="min-w-0 flex-1 pt-1 text-sm leading-6">
        <MathRenderer
          text={value}
          html={value.includes('<') ? value : null}
          questionCode={question.question_code}
          images={question.images}
          isOption
        />
      </span>
      {state === 'correct' && <span className="shrink-0 pt-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700">Correct</span>}
      {state === 'wrong' && <span className="shrink-0 pt-1 text-[10px] font-bold uppercase tracking-wider text-rose-700">Your answer</span>}
      {state === 'answer' && <span className="shrink-0 pt-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700">Answer</span>}
    </button>
  );
};

interface QuizModeViewProps {
  initialExamSource?: QuizExamSource;
  initialSubject?: QuizSubject;
  initialChapterName?: string;
  initialSession?: ChapterQuizSession | null;
  onExitBacklog?: () => void;
}

function normalizeChapterLabel(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function findPreferredChapter(
  items: ChapterPracticeCatalogItem[],
  requestedChapter: string
): ChapterPracticeCatalogItem | undefined {
  const requested = normalizeChapterLabel(requestedChapter);
  if (!requested) return undefined;

  const exact = items.find((item) =>
    normalizeChapterLabel(item.chapter_slug) === requested
    || normalizeChapterLabel(item.chapter_name) === requested
  );
  if (exact) return exact;

  // Syllabus labels sometimes use a longer NCERT title than the imported PYQ catalog.
  // Match only strong token overlap, within the already-selected subject.
  const ignored = new Set(['and', 'of', 'the', 'in', 'a', 'an', 'for', 'its', 'of']);
  const requestedTokens = new Set(requested.split(' ').filter((token) => token && !ignored.has(token)));
  if (requestedTokens.size < 2) return undefined;

  let best: ChapterPracticeCatalogItem | undefined;
  let bestScore = 0;
  for (const item of items) {
    const candidate = new Set(
      normalizeChapterLabel(`${item.chapter_name} ${item.chapter_slug.replace(/-/g, ' ')}`)
        .split(' ')
        .filter((token) => token && !ignored.has(token))
    );
    let overlap = 0;
    requestedTokens.forEach((token) => { if (candidate.has(token)) overlap += 1; });
    const score = overlap / Math.min(requestedTokens.size, candidate.size || 1);
    if (overlap >= 2 && score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return bestScore >= 0.75 ? best : undefined;
}

export const QuizModeView: React.FC<QuizModeViewProps> = ({ initialExamSource, initialSubject, initialChapterName, initialSession, onExitBacklog }) => {
  const [examSource, setExamSource] = useState<QuizExamSource>(initialExamSource || 'NEET');
  const [subject, setSubject] = useState<QuizSubject>(initialSubject || 'PHYSICS');
  const pendingInitialChapter = useRef(initialChapterName || '');
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('ALL');
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [chapterSlug, setChapterSlug] = useState<string>('');
  const [catalog, setCatalog] = useState<ChapterPracticeCatalogItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState<boolean>(true);
  const [starting, setStarting] = useState<boolean>(false);
  const [session, setSession] = useState<ChapterQuizSession | null>(initialSession || null);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [answerResults, setAnswerResults] = useState<Record<string, ChapterQuizAnswerResult>>({});
  const [selectedAnswer, setSelectedAnswer] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [showSummary, setShowSummary] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialSession) {
      setSession(initialSession);
      setCurrentIndex(0);
      setDraftAnswers({});
      setAnswerResults({});
      setSelectedAnswer('');
      setShowSummary(false);
      setError(null);
      setCatalogLoading(false);
      return;
    }
    let cancelled = false;
    setSession(null);
    setCatalogLoading(true);
    setChapterSlug('');
    setError(null);
    fetchChapterPracticeCatalog(examSource, subject)
      .then((items) => {
        if (cancelled) return;
        setCatalog(items);
        const requestedChapter = pendingInitialChapter.current;
        const preferredChapter = requestedChapter && subject === initialSubject
          ? findPreferredChapter(items, requestedChapter)
          : undefined;
        pendingInitialChapter.current = '';
        setChapterSlug(preferredChapter?.chapter_slug || items[0]?.chapter_slug || '');
      })
      .catch((err: any) => {
        if (!cancelled) setError(err.message || 'Could not load chapter list.');
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => { cancelled = true; };
  }, [examSource, subject, initialSession, initialSubject]);

  useEffect(() => {
    if (!session) return;
    const question = session.questions[currentIndex];
    if (!question) return;
    setSelectedAnswer(answerResults[question.id]?.submittedAnswer || draftAnswers[question.id] || '');
  }, [currentIndex, session, answerResults, draftAnswers]);

  const currentQuestion = session?.questions[currentIndex] || null;
  const currentResult = currentQuestion ? answerResults[currentQuestion.id] : undefined;
  const answeredCount = Object.keys(answerResults).length;
  const correctCount = Object.values(answerResults).filter((result) => result.status === 'correct').length;
  const incorrectCount = Object.values(answerResults).filter((result) => result.status === 'incorrect').length;
  const checkedCount = correctCount + incorrectCount;
  const unavailableCount = Object.values(answerResults).filter((result) => result.status === 'answer_key_unavailable').length;
  const unansweredCount = session ? Math.max(0, session.questions.length - answeredCount) : 0;
  const progress = session ? Math.round((answeredCount / session.questions.length) * 100) : 0;

  const filteredCatalog = useMemo(() => catalog.filter((item) => item.question_count > 0), [catalog]);
  const selectedChapter = filteredCatalog.find((item) => item.chapter_slug === chapterSlug);
  const isNumeric = currentQuestion ? isNumericQuestion(currentQuestion) : false;
  const currentOptionEntries = currentQuestion
    ? Object.entries(currentQuestion.options || {}).filter(([, value]) => Boolean(value)).sort(([a], [b]) => a.localeCompare(b))
    : [];
  const standaloneImages = currentQuestion
    ? getStandaloneQuestionImages(currentQuestion.images || [], currentQuestion.question_html)
    : [];

  const handleStartQuiz = async () => {
    if (!chapterSlug) return;
    setStarting(true);
    setError(null);
    try {
      const nextSession = await createChapterQuiz({
        examSource,
        subject,
        chapterSlug,
        difficulty,
        questionCount
      });
      setSession(nextSession);
      setCurrentIndex(0);
      setDraftAnswers({});
      setAnswerResults({});
      setSelectedAnswer('');
      setShowSummary(false);
    } catch (err: any) {
      setError(err.message || 'Could not start this quiz.');
    } finally {
      setStarting(false);
    }
  };

  const handleSubmitAnswer = async () => {
    if (!session || !currentQuestion || !selectedAnswer.trim() || currentResult || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await submitChapterQuizAnswer(session.sessionId, currentQuestion.id, selectedAnswer);
      setAnswerResults((previous) => ({ ...previous, [currentQuestion.id]: result }));
      setDraftAnswers((previous) => ({ ...previous, [currentQuestion.id]: selectedAnswer }));
    } catch (err: any) {
      setError(err.message || 'Could not check this answer. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const goToQuestion = (index: number) => {
    if (!session || index < 0 || index >= session.questions.length) return;
    setCurrentIndex(index);
    setError(null);
  };

  const startAnotherQuiz = () => {
    if (session?.backlogMode && onExitBacklog) {
      onExitBacklog();
      return;
    }
    setSession(null);
    setAnswerResults({});
    setDraftAnswers({});
    setSelectedAnswer('');
    setCurrentIndex(0);
    setShowSummary(false);
    setError(null);
  };

  if (session && showSummary) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-7 sm:px-6 sm:py-10">
        <div className="overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-[0_24px_70px_rgba(15,23,42,0.07)]">
          <div className="relative overflow-hidden bg-gradient-to-br from-lime-200 via-lime-100 to-emerald-50 px-6 py-9 sm:px-10">
            <div className="absolute -right-12 -top-20 h-64 w-64 rounded-full border-[34px] border-white/30" />
            <div className="relative">
              <span className="inline-flex items-center gap-2 rounded-full border border-lime-700/10 bg-white/60 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-lime-900">
                <Sparkles className="h-3.5 w-3.5" /> Practice complete
              </span>
              <h1 className="mt-4 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Good work. Keep the momentum.</h1>
              <p className="mt-2 text-sm text-slate-700">{prettyExam(session.examSource)} · {prettySubject(session.subject)} · {session.chapterName}</p>
              <div className="mt-7 flex items-end gap-3">
                <span className="text-6xl font-black leading-none tracking-tight text-slate-950">{correctCount}</span>
                <span className="pb-1 text-sm font-semibold text-slate-700">correct out of {session.questions.length}</span>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-4 sm:p-8">
            <div className="rounded-2xl bg-emerald-50 p-4"><p className="text-xs font-semibold text-emerald-700">Correct</p><p className="mt-1 text-3xl font-black text-emerald-900">{correctCount}</p></div>
            <div className="rounded-2xl bg-rose-50 p-4"><p className="text-xs font-semibold text-rose-700">Incorrect</p><p className="mt-1 text-3xl font-black text-rose-900">{incorrectCount}</p></div>
            <div className="rounded-2xl bg-slate-100 p-4"><p className="text-xs font-semibold text-slate-600">Skipped</p><p className="mt-1 text-3xl font-black text-slate-900">{unansweredCount}</p></div>
            <div className="rounded-2xl bg-amber-50 p-4"><p className="text-xs font-semibold text-amber-700">Key unavailable</p><p className="mt-1 text-3xl font-black text-amber-900">{unavailableCount}</p></div>
          </div>
          <div className="px-5 pb-7 sm:px-8">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>Answered {answeredCount} of {session.questions.length}</span>
              <span className="font-bold text-slate-800">{checkedCount ? Math.round((correctCount / checkedCount) * 100) : 0}% accuracy on checked answers</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-lime-500 transition-all" style={{ width: `${progress}%` }} /></div>
            {session.backlogMode && <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-xs leading-5 text-indigo-950">
              {session.backlogMode === 'study'
                ? 'Your answers have been submitted against this NCERT study block. The database marks the block complete only when its assigned graded-question target has been reached; return to the plan to check the saved task state.'
                : `This is a server-owned mastery attempt${session.masteryThreshold ? ` with a ${session.masteryThreshold}% pass threshold` : ''}. The chapter is marked mastered only after the full check is graded and the database gate confirms the pass. Refresh the plan to verify the outcome.`}
            </div>}
            {incorrectCount > 0 && (
              <p className="mb-5 rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-xs font-semibold leading-5 text-rose-800">
                {incorrectCount} {incorrectCount === 1 ? 'incorrect answer has' : 'incorrect answers have'} been saved to Mistake Revision. Your first spaced review is scheduled for tomorrow.
              </p>
            )}
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <button onClick={() => setShowSummary(false)} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50"><ArrowLeft className="h-4 w-4" /> Review questions</button>
              {unansweredCount > 0 && <button onClick={() => { const next = session.questions.findIndex((q) => !answerResults[q.id]); setShowSummary(false); if (next >= 0) goToQuestion(next); }} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-lime-400 px-5 py-3 text-sm font-black text-slate-950 transition hover:bg-lime-300">Continue unanswered <ArrowRight className="h-4 w-4" /></button>}
              <button onClick={startAnotherQuiz} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white transition hover:bg-slate-800"><RotateCcw className="h-4 w-4" /> {session.backlogMode ? 'Return to plan' : 'New quiz'}</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (session && currentQuestion) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-9">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={startAnotherQuiz} className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 transition hover:text-slate-950"><ArrowLeft className="h-4 w-4" /> {session.backlogMode ? 'Return to plan' : 'Quiz setup'}</button>
          <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-600 shadow-sm"><LockKeyhole className="h-3.5 w-3.5 text-lime-600" /> Answers checked securely</div>
        </div>

        <div className="mb-6 overflow-hidden rounded-[1.7rem] border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-7">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-lime-700">Chapter practice</p>
              <h1 className="mt-1 text-xl font-black tracking-tight text-slate-950 sm:text-2xl">{session.chapterName}</h1>
              <p className="mt-1 text-xs text-slate-500">{prettyExam(session.examSource)} · {prettySubject(session.subject)} · {session.questions.length} questions</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-emerald-50 px-3 py-2 text-center"><p className="text-[9px] font-bold uppercase tracking-wider text-emerald-700">Right</p><p className="text-xl font-black text-emerald-900">{correctCount}</p></div>
              <div className="rounded-xl bg-rose-50 px-3 py-2 text-center"><p className="text-[9px] font-bold uppercase tracking-wider text-rose-700">Wrong</p><p className="text-xl font-black text-rose-900">{incorrectCount}</p></div>
              <div className="rounded-xl bg-slate-100 px-3 py-2 text-center"><p className="text-[9px] font-bold uppercase tracking-wider text-slate-600">Done</p><p className="text-xl font-black text-slate-900">{answeredCount}/{session.questions.length}</p></div>
            </div>
          </div>
          <div className="h-1.5 bg-slate-100"><div className="h-full rounded-r-full bg-lime-500 transition-all duration-500" style={{ width: `${progress}%` }} /></div>
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
          <section className="min-w-0">
            <div key={currentQuestion.id} className="animate-[quizEnter_260ms_ease-out] rounded-[1.7rem] border border-slate-200 bg-white p-5 shadow-[0_12px_38px_rgba(15,23,42,0.05)] sm:p-8">
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="rounded-lg bg-slate-950 px-3 py-1.5 text-xs font-black text-white">Q{currentIndex + 1}</span>
                  <span className="text-xs font-semibold text-slate-500">of {session.questions.length}</span>
                  <span className="h-1 w-1 rounded-full bg-slate-300" />
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{currentQuestion.question_code}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-lime-50 px-2.5 py-1 text-[10px] font-bold text-lime-800">{String(currentQuestion.difficulty).toUpperCase()}</span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600">{isNumeric ? 'Numerical' : 'Single choice'}</span>
                </div>
              </div>

              <div className="mb-7 text-[15px] leading-8 text-slate-900 sm:text-base">
                <MathRenderer
                  text={currentQuestion.question_text}
                  html={currentQuestion.question_html}
                  images={currentQuestion.images}
                  questionCode={currentQuestion.question_code}
                />
              </div>
              {standaloneImages.length > 0 && <div className="mb-7 space-y-3">{standaloneImages.map((image, index) => <QuestionImage key={`${currentQuestion.id}-image-${index}`} image={image} questionCode={currentQuestion.question_code} alt={`Visual for ${currentQuestion.question_code}`} />)}</div>}

              <div className="mb-6 border-b border-slate-100 pb-4"><ShareQuestionButton questionId={currentQuestion.id} questionCode={currentQuestion.question_code} /></div>

              <div className="space-y-3">
                <div className="mb-2 flex items-center justify-between"><h2 className="text-[11px] font-black uppercase tracking-[0.18em] text-slate-400">{isNumeric ? 'Enter your answer' : 'Choose one answer'}</h2>{currentResult && <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500"><LockKeyhole className="h-3 w-3" /> Submitted</span>}</div>
                {isNumeric ? (
                  <div className="max-w-sm">
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      value={selectedAnswer}
                      disabled={Boolean(currentResult) || submitting}
                      onChange={(event) => {
                        const value = event.target.value;
                        setSelectedAnswer(value);
                        setDraftAnswers((previous) => ({ ...previous, [currentQuestion.id]: value }));
                      }}
                      placeholder="Type numerical value"
                      className={`w-full rounded-2xl border px-4 py-4 text-lg font-bold outline-none transition placeholder:text-sm placeholder:font-medium ${currentResult?.isCorrect === true ? 'border-emerald-300 bg-emerald-50' : currentResult?.isCorrect === false ? 'border-rose-300 bg-rose-50' : 'border-slate-200 bg-slate-50 focus:border-lime-400 focus:bg-white focus:ring-4 focus:ring-lime-100'}`}
                    />
                    <p className="mt-2 text-[11px] text-slate-400">Use a decimal point where needed. Your response is checked instantly when submitted.</p>
                  </div>
                ) : (
                  <div className="grid gap-3">
                    {currentOptionEntries.map(([key, value]) => {
                      let state: 'idle' | 'correct' | 'wrong' | 'answer' = 'idle';
                      if (currentResult) {
                        if (key === currentResult.correctAnswer) state = key === currentResult.submittedAnswer ? 'correct' : 'answer';
                        else if (key === currentResult.submittedAnswer && currentResult.isCorrect === false) state = 'wrong';
                      }
                      return <QuizOption key={key} optionKey={key} value={value} selected={selectedAnswer === key} disabled={Boolean(currentResult) || submitting} state={state} onClick={() => { setSelectedAnswer(key); setDraftAnswers((previous) => ({ ...previous, [currentQuestion.id]: key })); }} question={currentQuestion} />;
                    })}
                  </div>
                )}
              </div>

              {currentResult && (
                <div className={`mt-6 animate-[quizEnter_220ms_ease-out] rounded-2xl border p-4 sm:p-5 ${currentResult.status === 'correct' ? 'border-emerald-200 bg-emerald-50/80' : currentResult.status === 'incorrect' ? 'border-rose-200 bg-rose-50/80' : 'border-amber-200 bg-amber-50/80'}`}>
                  <div className="flex items-start gap-3">
                    {currentResult.status === 'correct' ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" /> : currentResult.status === 'incorrect' ? <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" /> : <CircleHelp className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />}
                    <div className="min-w-0 flex-1">
                      <h3 className={`text-sm font-black ${currentResult.status === 'correct' ? 'text-emerald-900' : currentResult.status === 'incorrect' ? 'text-rose-900' : 'text-amber-900'}`}>
                        {currentResult.status === 'correct' ? 'Correct answer — nicely done!' : currentResult.status === 'incorrect' ? 'Not quite. Learn from this one.' : 'Answer key unavailable'}
                      </h3>
                      {currentResult.status !== 'answer_key_unavailable' && (
                        <p className="mt-1 text-xs leading-5 text-slate-700">{isNumeric ? 'Correct value:' : 'Correct option:'} <strong>{currentResult.correctAnswer || 'Not available'}</strong>{!isNumeric && currentResult.correctAnswer && currentQuestion.options[currentResult.correctAnswer] ? <span> — <MathRenderer as="span" text={currentQuestion.options[currentResult.correctAnswer]} html={currentQuestion.options[currentResult.correctAnswer].includes('<') ? currentQuestion.options[currentResult.correctAnswer] : null} questionCode={currentQuestion.question_code} images={currentQuestion.images} isOption /></span> : null}</p>
                      )}
                      {currentResult.status === 'incorrect' && (
                        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-rose-100/80 px-3 py-1.5 text-[10px] font-bold text-rose-800">
                          <RotateCcw className="h-3 w-3" /> Saved to Mistake Revision · first review tomorrow
                        </p>
                      )}
                      {currentResult.solutionHtml || currentResult.solutionText ? (
                        <div className="mt-3 border-t border-current/10 pt-3 text-xs leading-6 text-slate-700">
                          <p className="mb-1 text-[10px] font-black uppercase tracking-wider text-slate-500">Explanation</p>
                          <MathRenderer text={currentResult.solutionText || undefined} html={currentResult.solutionHtml || undefined} questionCode={currentQuestion.question_code} images={currentQuestion.images} />
                        </div>
                      ) : (
                        <p className="mt-2 text-xs leading-5 text-slate-600">{currentResult.status === 'answer_key_unavailable' ? 'This question has no verified answer key yet. It has been recorded separately and will not affect your correct or incorrect count.' : 'Review the correct option and move on. Repeating questions is how weak concepts become strong.'}</p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {!currentResult && (
                <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <button
                    type="button"
                    onClick={() => currentIndex < session.questions.length - 1 ? goToQuestion(currentIndex + 1) : setShowSummary(true)}
                    className="text-center text-xs font-bold text-slate-400 underline decoration-slate-300 underline-offset-4 transition hover:text-slate-700"
                  >
                    Skip for now
                  </button>
                  <button type="button" onClick={handleSubmitAnswer} disabled={!selectedAnswer.trim() || submitting} className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-950 px-6 py-3 text-sm font-black text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40">
                    {submitting ? <><Loader2 className="h-4 w-4 animate-spin" /> Checking…</> : <><CheckCircle2 className="h-4 w-4" /> Submit answer</>}
                  </button>
                </div>
              )}

              {currentResult && (
                <div className="mt-7 flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
                  <button type="button" disabled={currentIndex === 0} onClick={() => goToQuestion(currentIndex - 1)} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-30"><ArrowLeft className="h-4 w-4" /> Previous</button>
                  {answeredCount === session.questions.length ? (
                    <button type="button" onClick={() => setShowSummary(true)} className="inline-flex items-center justify-center gap-2 rounded-xl bg-lime-400 px-6 py-3 text-sm font-black text-slate-950 transition hover:bg-lime-300">See quiz summary <ArrowRight className="h-4 w-4" /></button>
                  ) : (
                    <button type="button" onClick={() => goToQuestion(Math.min(currentIndex + 1, session.questions.length - 1))} disabled={currentIndex === session.questions.length - 1} className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-950 px-6 py-3 text-sm font-black text-white transition hover:bg-slate-800 disabled:opacity-30">Next question <ArrowRight className="h-4 w-4" /></button>
                  )}
                </div>
              )}
            </div>
          </section>

          <aside className="space-y-4">
            <div className="rounded-[1.5rem] border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="mb-4 flex items-center justify-between"><h3 className="text-xs font-black text-slate-900">Question map</h3><span className="text-[10px] font-semibold text-slate-400">{answeredCount}/{session.questions.length}</span></div>
              <div className="grid grid-cols-5 gap-2">
                {session.questions.map((question, index) => {
                  const result = answerResults[question.id];
                  const active = currentIndex === index;
                  const colour = result?.status === 'correct' ? 'bg-emerald-500 border-emerald-500 text-white'
                    : result?.status === 'incorrect' ? 'bg-rose-500 border-rose-500 text-white'
                    : result?.status === 'answer_key_unavailable' ? 'bg-amber-400 border-amber-400 text-slate-950'
                    : active ? 'bg-lime-300 border-lime-500 text-slate-950'
                    : 'bg-slate-50 border-slate-200 text-slate-500 hover:border-lime-300';
                  return <button key={question.id} type="button" onClick={() => goToQuestion(index)} className={`aspect-square rounded-xl border text-xs font-black transition hover:-translate-y-0.5 ${colour} ${active ? 'ring-2 ring-lime-200 ring-offset-1' : ''}`}>{index + 1}</button>;
                })}
              </div>
              <div className="mt-4 flex flex-wrap gap-x-3 gap-y-2 text-[9px] font-semibold text-slate-400"><span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-emerald-500" /> Correct</span><span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-rose-500" /> Wrong</span><span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-lime-300" /> Current</span><span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-slate-200" /> Pending</span></div>
            </div>
            <div className="rounded-[1.5rem] border border-lime-200 bg-gradient-to-br from-lime-100 to-emerald-50 p-5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/80 text-lime-800 shadow-sm"><Target className="h-5 w-5" /></div>
              <h3 className="mt-3 text-sm font-black text-slate-950">Small steps. Strong recall.</h3>
              <p className="mt-1 text-xs leading-5 text-slate-600">Answer each question, understand the feedback, and build accuracy one concept at a time.</p>
              {unansweredCount > 0 && <button type="button" onClick={() => setShowSummary(true)} className="mt-4 text-xs font-black text-slate-900 underline decoration-lime-600 underline-offset-4">Pause and view progress</button>}
            </div>
          </aside>
        </div>
        {error && <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">{error}</div>}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-10">
      <div className="relative mb-7 overflow-hidden rounded-[2rem] bg-gradient-to-br from-lime-200 via-lime-100 to-emerald-50 p-6 shadow-[0_16px_50px_rgba(132,204,22,0.14)] sm:p-9">
        <div className="absolute -right-12 -top-20 h-64 w-64 rounded-full border-[36px] border-white/30" />
        <div className="absolute -bottom-28 right-32 h-64 w-64 rounded-full border-[28px] border-white/20" />
        <div className="relative flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-lime-800/10 bg-white/60 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-lime-900"><Sparkles className="h-3.5 w-3.5" /> Practice mode</span>
            <h1 className="mt-4 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Learn a little. Get better every day.</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-slate-700">Choose a chapter, answer one question at a time, and see instantly whether you got it right. No exam timer. No pressure.</p>
          </div>
          <div className="flex items-center gap-3 self-start rounded-2xl border border-white/70 bg-white/65 px-4 py-3 shadow-sm md:self-auto">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-lime-300 text-slate-900"><BookOpen className="h-5 w-5" /></div>
            <div><p className="text-xl font-black leading-none text-slate-950">15,815</p><p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Practice questions</p></div>
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_310px]">
        <section className="rounded-[1.7rem] border border-slate-200 bg-white p-5 shadow-[0_10px_34px_rgba(15,23,42,0.04)] sm:p-7">
          <div className="mb-6 flex items-start justify-between gap-4"><div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-lime-700">Build your session</p><h2 className="mt-1 text-xl font-black tracking-tight text-slate-950">Choose what to practise</h2><p className="mt-1 text-xs text-slate-500">Pick an exam, subject and chapter to begin.</p></div><div className="hidden h-11 w-11 items-center justify-center rounded-2xl bg-lime-50 text-lime-700 sm:flex"><GraduationCap className="h-6 w-6" /></div></div>

          <div className="space-y-6">
            <div>
              <label className="mb-2 block text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Exam source</label>
              <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1.5">
                {(['NEET','JEE_MAIN'] as QuizExamSource[]).map((exam) => <button key={exam} type="button" onClick={() => { setExamSource(exam); if (exam === 'JEE_MAIN' && !['PHYSICS','CHEMISTRY'].includes(subject)) setSubject('PHYSICS'); }} className={`rounded-xl px-4 py-3 text-sm font-black transition ${examSource === exam ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}>{prettyExam(exam)}</button>)}
              </div>
            </div>

            <div>
              <label className="mb-2 block text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Subject</label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {SUBJECTS.filter((item) => examSource === 'NEET' || ['PHYSICS','CHEMISTRY'].includes(item.id)).map((item) => <button key={item.id} type="button" onClick={() => setSubject(item.id)} className={`rounded-2xl border p-3 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm ${subject === item.id ? 'border-lime-400 bg-gradient-to-br from-lime-50 to-white ring-2 ring-lime-100' : 'border-slate-200 bg-white hover:border-lime-200'}`}><span className={`mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br ${item.tint} text-lg text-slate-700`}>{item.icon}</span><span className="block text-xs font-black text-slate-900">{item.label}</span><span className="mt-0.5 block text-[9px] font-bold tracking-wider text-slate-400">{item.short}</span></button>)}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between"><label className="block text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Chapter</label>{!catalogLoading && <span className="text-[10px] font-semibold text-slate-400">{filteredCatalog.length} available</span>}</div>
              {catalogLoading ? <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-6 text-xs font-semibold text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading chapters…</div> : filteredCatalog.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-7 text-center"><CircleHelp className="mx-auto h-6 w-6 text-slate-300" /><p className="mt-2 text-sm font-bold text-slate-700">No chapters found</p><p className="mt-1 text-xs text-slate-500">Try another subject or exam source.</p></div> : <div className="grid max-h-[330px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">{filteredCatalog.map((chapter) => <button key={chapter.chapter_slug} type="button" onClick={() => setChapterSlug(chapter.chapter_slug)} className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-all ${chapterSlug === chapter.chapter_slug ? 'border-lime-400 bg-lime-50 shadow-sm' : 'border-slate-200 bg-white hover:border-lime-200 hover:bg-lime-50/30'}`}><span className="min-w-0"><span className="block truncate text-xs font-bold text-slate-800">{chapter.chapter_name}</span><span className="mt-0.5 block text-[10px] text-slate-400">{chapter.mcq_count} MCQ{chapter.numerical_count ? ` · ${chapter.numerical_count} numerical` : ''}</span></span><span className={`shrink-0 rounded-lg px-2 py-1 text-[10px] font-black ${chapterSlug === chapter.chapter_slug ? 'bg-lime-300 text-slate-950' : 'bg-slate-100 text-slate-500'}`}>{chapter.question_count}</span></button>)}</div>}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div><label className="mb-2 block text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Difficulty</label><div className="relative"><select value={difficulty} onChange={(event) => setDifficulty(event.target.value as QuizDifficulty)} className="w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-800 outline-none transition focus:border-lime-400 focus:bg-white"><option value="ALL">All levels</option><option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option></select><ChevronDown className="pointer-events-none absolute right-3 top-3.5 h-4 w-4 text-slate-400" /></div></div>
              <div><label className="mb-2 block text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Number of questions</label><div className="grid grid-cols-5 gap-1.5 rounded-xl bg-slate-100 p-1">{QUESTION_COUNTS.map((count) => <button key={count} type="button" onClick={() => setQuestionCount(count)} className={`rounded-lg py-2.5 text-[11px] font-black transition ${questionCount === count ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}>{count}</button>)}</div></div>
            </div>

            {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">{error}</div>}

            <button type="button" onClick={handleStartQuiz} disabled={!chapterSlug || catalogLoading || starting} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-950 px-6 py-4 text-sm font-black text-white shadow-[0_9px_22px_rgba(15,23,42,0.16)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40">
              {starting ? <><Loader2 className="h-4 w-4 animate-spin" /> Preparing your quiz…</> : <><Flame className="h-4 w-4 text-lime-300" /> Start chapter quiz <ArrowRight className="h-4 w-4" /></>}
            </button>
            {selectedChapter && <p className="text-center text-[10px] text-slate-400">Up to {Math.min(questionCount, selectedChapter.question_count)} questions from {selectedChapter.chapter_name}. Your answers are checked one at a time.</p>}
          </div>
        </section>

        <aside className="space-y-4">
          <div className="rounded-[1.7rem] border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-lime-100 text-lime-800"><CheckCircle2 className="h-5 w-5" /></div>
            <h3 className="mt-4 text-sm font-black text-slate-950">Instant feedback</h3>
            <p className="mt-1 text-xs leading-5 text-slate-500">Submit an answer and see right away whether it is correct, along with the correct answer and explanation when available.</p>
            <div className="mt-4 space-y-3 border-t border-slate-100 pt-4"><div className="flex items-center gap-3"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700"><Check className="h-4 w-4" /></span><div><p className="text-[11px] font-bold text-slate-800">Learn as you go</p><p className="text-[10px] text-slate-400">No need to finish the whole set first.</p></div></div><div className="flex items-center gap-3"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-rose-700"><X className="h-4 w-4" /></span><div><p className="text-[11px] font-bold text-slate-800">Spot weak areas</p><p className="text-[10px] text-slate-400">Keep track of correct and incorrect answers.</p></div></div><div className="flex items-center gap-3"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-700"><Clock3 className="h-4 w-4" /></span><div><p className="text-[11px] font-bold text-slate-800">No exam timer</p><p className="text-[10px] text-slate-400">Practise at your own pace.</p></div></div></div>
          </div>
          <div className="rounded-[1.7rem] border border-lime-200 bg-gradient-to-br from-lime-100 to-emerald-50 p-5"><Sparkles className="h-5 w-5 text-lime-800" /><h3 className="mt-3 text-sm font-black text-slate-950">Practice, don't just browse.</h3><p className="mt-1 text-xs leading-5 text-slate-600">Pick one chapter and turn your question time into active recall.</p></div>
        </aside>
      </div>
      <style>{`@keyframes quizEnter { from { opacity: 0; transform: translateY(9px) scale(.995); } to { opacity: 1; transform: translateY(0) scale(1); } } @media (prefers-reduced-motion: reduce) { .animate-\\[quizEnter_260ms_ease-out\\], .animate-\\[quizEnter_220ms_ease-out\\] { animation: none !important; } }`}</style>
    </div>
  );
};
