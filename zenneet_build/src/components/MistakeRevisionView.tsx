/**
 * Personal Mistake Revision queue.
 * Questions and answer keys are served by secure database RPCs; the browser
 * never reads answer columns directly.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle, ArrowRight, Brain, CalendarClock, Check, CheckCircle2,
  Clock3, Flame, Loader2, RotateCcw, Sparkles, Target, XCircle
} from 'lucide-react';
import { MathRenderer } from './MathRenderer';
import { QuestionImage } from './QuestionImage';
import { ShareQuestionButton } from './chat/ShareQuestionButton';
import { getStandaloneQuestionImages } from '../services/imageService';
import {
  MistakeRevisionAnswerResult,
  MistakeRevisionItem,
  MistakeRevisionQueue,
  fetchMistakeRevisionQueue,
  submitMistakeRevisionAnswer
} from '../services/chapterQuizService';

function isNumericQuestion(question: MistakeRevisionItem['question']): boolean {
  return ['integer', 'numerical'].includes(question.question_type.toLowerCase())
    || ['INTEGER', 'NUMERICAL'].includes(question.answer_format.toUpperCase());
}

function dateLabel(value: string | null): string {
  if (!value) return 'Mastered';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Scheduled';
  const now = Date.now();
  if (date.getTime() <= now) return 'Due now';
  const diffHours = Math.ceil((date.getTime() - now) / 3_600_000);
  if (diffHours < 24) return `Due in ${diffHours}h`;
  if (diffHours < 48) return 'Due tomorrow';
  return `Due ${date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
}

function makeRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    return (char === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
}

function OptionButton({
  optionKey,
  value,
  selected,
  disabled,
  result,
  onClick
}: {
  optionKey: string;
  value: string;
  selected: boolean;
  disabled: boolean;
  result?: MistakeRevisionAnswerResult | null;
  onClick: () => void;
}) {
  const isCorrectOption = Boolean(result && optionKey === result.correctAnswer);
  const isWrongChoice = Boolean(result && !result.isCorrect && optionKey === result.submittedAnswer);
  const classes = isCorrectOption
    ? 'border-emerald-400 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-100'
    : isWrongChoice
      ? 'border-rose-300 bg-rose-50 text-rose-950 ring-2 ring-rose-100'
      : selected
        ? 'border-lime-500 bg-lime-50 text-slate-950 ring-2 ring-lime-100'
        : 'border-slate-200 bg-white text-slate-800 hover:border-lime-300 hover:bg-lime-50/40';

  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`flex w-full items-start gap-3 rounded-2xl border p-4 text-left transition-all ${classes} ${disabled ? 'cursor-default' : 'hover:-translate-y-0.5 hover:shadow-sm'}`}>
      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border text-xs font-black ${
        isCorrectOption ? 'border-emerald-600 bg-emerald-600 text-white'
          : isWrongChoice ? 'border-rose-500 bg-rose-500 text-white'
            : selected ? 'border-lime-600 bg-lime-500 text-slate-950'
              : 'border-slate-200 bg-slate-50 text-slate-500'
      }`}>
        {isCorrectOption ? <Check className="h-4 w-4" /> : optionKey}
      </span>
      <span className="min-w-0 flex-1 pt-1 text-sm leading-6"><MathRenderer text={value} html={value.includes('<') ? value : null} isOption /></span>
    </button>
  );
}

export const MistakeRevisionView: React.FC = () => {
  const [queue, setQueue] = useState<MistakeRevisionQueue>({
    activeCount: 0, dueCount: 0, upcomingCount: 0, masteredCount: 0, items: []
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedRevisionId, setSelectedRevisionId] = useState<string | null>(null);
  const [selectedAnswer, setSelectedAnswer] = useState('');
  const [result, setResult] = useState<MistakeRevisionAnswerResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [requestId, setRequestId] = useState(makeRequestId);
  const [error, setError] = useState<string | null>(null);

  const loadQueue = async (background = false) => {
    if (background) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const nextQueue = await fetchMistakeRevisionQueue(100);
      setQueue(nextQueue);
      setSelectedRevisionId((current) => {
        if (current && nextQueue.items.some((item) => item.revisionId === current)) return current;
        return nextQueue.items[0]?.revisionId || null;
      });
    } catch (err: any) {
      setError(err.message || 'Could not load your revision queue.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadQueue();
    // Queue is loaded once on entry; explicit refresh keeps updates deterministic.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedItem = useMemo(
    () => queue.items.find((item) => item.revisionId === selectedRevisionId) || null,
    [queue.items, selectedRevisionId]
  );
  const question = selectedItem?.question || null;
  const numeric = question ? isNumericQuestion(question) : false;
  const options = question
    ? Object.entries(question.options || {}).filter(([, value]) => Boolean(value)).sort(([a], [b]) => a.localeCompare(b))
    : [];
  const standaloneImages = question
    ? getStandaloneQuestionImages(question.images || [], question.question_html)
    : [];

  const selectItem = (item: MistakeRevisionItem) => {
    setSelectedRevisionId(item.revisionId);
    setSelectedAnswer('');
    setResult(null);
    setRequestId(makeRequestId());
    setError(null);
  };

  const handleSubmit = async () => {
    if (!selectedItem || !selectedAnswer.trim() || submitting || result) return;
    setSubmitting(true);
    setError(null);
    try {
      const answerResult = await submitMistakeRevisionAnswer(selectedItem.revisionId, selectedAnswer, requestId);
      setResult(answerResult);
      setQueue((current) => {
        const items = current.items.map((item) => item.revisionId === selectedItem.revisionId
          ? {
              ...item,
              correctStreak: answerResult.correctStreak,
              nextReviewAt: answerResult.nextReviewAt,
              isDue: false,
              status: answerResult.status
            }
          : item);
        return {
          ...current,
          activeCount: Math.max(0, current.activeCount - (answerResult.mastered ? 1 : 0)),
          dueCount: Math.max(0, current.dueCount - (selectedItem.isDue ? 1 : 0)),
          upcomingCount: Math.max(0, current.upcomingCount + (selectedItem.isDue ? (answerResult.mastered ? 0 : 1) : (answerResult.mastered ? -1 : 0))),
          masteredCount: current.masteredCount + (answerResult.mastered ? 1 : 0),
          items
        };
      });
    } catch (err: any) {
      setError(err.message || 'Could not check this revision. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const moveToNext = () => {
    const candidates = queue.items.filter((item) => item.revisionId !== selectedRevisionId && item.status === 'active');
    const next = candidates.find((item) => item.isDue) || candidates[0];
    if (next) selectItem(next);
    else {
      setSelectedRevisionId(null);
      setResult(null);
      setSelectedAnswer('');
    }
  };

  const currentResult = selectedItem && result?.revisionId === selectedItem.revisionId ? result : null;

  if (loading) {
    return <div className="mx-auto flex min-h-[55vh] max-w-5xl items-center justify-center px-4"><div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm font-semibold text-slate-600 shadow-sm"><Loader2 className="h-5 w-5 animate-spin text-lime-600" /> Loading your revision queue…</div></div>;
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-9">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-lime-200 bg-lime-50 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-lime-800">
            <Brain className="h-3.5 w-3.5" /> Personal learning loop
          </div>
          <h1 className="mt-3 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Mistake Revision</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">Every wrong answer is saved here automatically. Revisit it on a spaced schedule until you can solve it consistently.</p>
        </div>
        <button type="button" onClick={() => void loadQueue(true)} disabled={refreshing}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-sm transition hover:border-lime-300 hover:text-slate-950 disabled:opacity-50">
          <RotateCcw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh queue
        </button>
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-[1.5rem] border border-rose-100 bg-gradient-to-br from-rose-50 to-white p-5">
          <div className="flex items-center justify-between"><span className="text-xs font-bold text-rose-700">Due now</span><Clock3 className="h-4 w-4 text-rose-500" /></div>
          <div className="mt-2 text-3xl font-black tracking-tight text-rose-950">{queue.dueCount}</div>
          <p className="mt-1 text-[11px] text-rose-700/75">Ready for another attempt</p>
        </div>
        <div className="rounded-[1.5rem] border border-amber-100 bg-gradient-to-br from-amber-50 to-white p-5">
          <div className="flex items-center justify-between"><span className="text-xs font-bold text-amber-700">In rotation</span><CalendarClock className="h-4 w-4 text-amber-500" /></div>
          <div className="mt-2 text-3xl font-black tracking-tight text-amber-950">{queue.upcomingCount}</div>
          <p className="mt-1 text-[11px] text-amber-700/75">Scheduled for upcoming days</p>
        </div>
        <div className="rounded-[1.5rem] border border-emerald-100 bg-gradient-to-br from-emerald-50 to-white p-5">
          <div className="flex items-center justify-between"><span className="text-xs font-bold text-emerald-700">Mastered</span><CheckCircle2 className="h-4 w-4 text-emerald-600" /></div>
          <div className="mt-2 text-3xl font-black tracking-tight text-emerald-950">{queue.masteredCount}</div>
          <p className="mt-1 text-[11px] text-emerald-700/75">Five successful spaced reviews</p>
        </div>
      </div>

      {error && <div className="mb-5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}

      {queue.items.length === 0 ? (
        <div className="rounded-[2rem] border border-slate-200 bg-white px-6 py-14 text-center shadow-sm sm:px-12">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-lime-100 text-lime-800"><Sparkles className="h-7 w-7" /></div>
          <h2 className="mt-5 text-xl font-black text-slate-950">{queue.masteredCount > 0 ? 'You’re clear for now.' : 'Your revision queue is empty.'}</h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-500">{queue.masteredCount > 0 ? `You’ve mastered ${queue.masteredCount} saved questions. New mistakes from Chapter Quiz and NTA CBT will appear here automatically.` : 'Questions you get wrong in Chapter Quiz or NTA CBT will appear here automatically, with the first review scheduled for the next day.'}</p>
          <div className="mt-6 inline-flex items-center gap-2 rounded-full bg-lime-50 px-4 py-2 text-xs font-bold text-lime-800"><Target className="h-3.5 w-3.5" /> Keep practising</div>
        </div>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
          <section className="min-w-0">
            {selectedItem && question ? (
              <div className="overflow-hidden rounded-[1.8rem] border border-slate-200 bg-white shadow-[0_18px_50px_rgba(15,23,42,0.06)]">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-7">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-black ${selectedItem.isDue ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-800'}`}>{dateLabel(selectedItem.nextReviewAt)}</span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600">{selectedItem.examSource === 'JEE_MAIN' ? 'JEE Main' : 'NEET'}</span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600">{selectedItem.lastSource === 'cbt_exam' ? 'NTA CBT' : 'Chapter Quiz'}</span>
                    </div>
                    <h2 className="mt-2 text-lg font-black tracking-tight text-slate-950">{selectedItem.chapterName}</h2>
                    <p className="mt-0.5 text-[11px] text-slate-500">{selectedItem.subject.charAt(0) + selectedItem.subject.slice(1).toLowerCase()} · {question.question_code || 'Saved question'} · {String(question.difficulty).toUpperCase()}</p>
                  </div>
                  <div className="rounded-xl bg-lime-50 px-3 py-2 text-center">
                    <p className="text-[9px] font-black uppercase tracking-wider text-lime-800">Recall streak</p>
                    <div className="mt-1 flex items-center justify-center gap-1">
                      {Array.from({ length: 5 }).map((_, index) => <span key={index} className={`h-2 w-2 rounded-full ${index < selectedItem.correctStreak ? 'bg-lime-600' : 'bg-lime-200'}`} />)}
                    </div>
                    <p className="mt-1 text-[10px] font-bold text-lime-900">{selectedItem.correctStreak}/5</p>
                  </div>
                </div>

                <div className="p-5 sm:p-7">
                  <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-lg bg-slate-950 px-3 py-1.5 text-xs font-black text-white">Revision question</span>
                    <span className="text-[10px] font-semibold text-slate-400">Missed {selectedItem.wrongCount} {selectedItem.wrongCount === 1 ? 'time' : 'times'}</span>
                  </div>
                  <div className="mb-6 text-[15px] leading-8 text-slate-900 sm:text-base">
                    <MathRenderer text={question.question_text} html={question.question_html} images={question.images} questionCode={question.question_code} />
                  </div>
                  {standaloneImages.length > 0 && <div className="mb-6 space-y-3">{standaloneImages.map((image, index) => <QuestionImage key={`${question.id}-revision-${index}`} image={image} questionCode={question.question_code} alt={`Visual for ${question.question_code}`} />)}</div>}

                  <div className="mb-6 border-b border-slate-100 pb-4"><ShareQuestionButton questionId={question.id} questionCode={question.question_code} /></div>

                  <div className="space-y-3">
                    <div className="mb-2 flex items-center justify-between"><h3 className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">{numeric ? 'Enter your answer' : 'Choose one answer'}</h3>{currentResult && <span className="text-[10px] font-bold text-slate-500">Checked securely</span>}</div>
                    {numeric ? (
                      <div className="max-w-sm">
                        <input type="number" inputMode="decimal" step="any" value={selectedAnswer}
                          disabled={Boolean(currentResult) || submitting}
                          onChange={(event) => setSelectedAnswer(event.target.value)}
                          placeholder="Type numerical value"
                          className={`w-full rounded-2xl border px-4 py-4 text-lg font-bold outline-none transition placeholder:text-sm placeholder:font-medium ${currentResult?.isCorrect ? 'border-emerald-300 bg-emerald-50' : currentResult && !currentResult.isCorrect ? 'border-rose-300 bg-rose-50' : 'border-slate-200 bg-slate-50 focus:border-lime-400 focus:bg-white focus:ring-4 focus:ring-lime-100'}`} />
                        <p className="mt-2 text-[11px] text-slate-400">Use a decimal point where needed.</p>
                      </div>
                    ) : (
                      <div className="grid gap-3">
                        {options.map(([key, value]) => <OptionButton key={key} optionKey={key} value={value} selected={selectedAnswer === key} disabled={Boolean(currentResult) || submitting} result={currentResult} onClick={() => setSelectedAnswer(key)} />)}
                      </div>
                    )}
                  </div>

                  {currentResult && (
                    <div className={`mt-6 rounded-2xl border p-4 sm:p-5 ${currentResult.isCorrect ? 'border-emerald-200 bg-emerald-50/80' : 'border-rose-200 bg-rose-50/80'}`}>
                      <div className="flex items-start gap-3">
                        {currentResult.isCorrect ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" /> : <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />}
                        <div className="min-w-0 flex-1">
                          <h3 className={`text-sm font-black ${currentResult.isCorrect ? 'text-emerald-900' : 'text-rose-900'}`}>{currentResult.isCorrect ? 'Correct. Your recall is getting stronger.' : 'Not yet. This question is back in tomorrow’s queue.'}</h3>
                          <p className="mt-1 text-xs leading-5 text-slate-700">Correct {numeric ? 'value' : 'option'}: <strong>{currentResult.correctAnswer}</strong>{!numeric && question.options[currentResult.correctAnswer] ? <span> — <MathRenderer as="span" text={question.options[currentResult.correctAnswer]} html={question.options[currentResult.correctAnswer].includes('<') ? question.options[currentResult.correctAnswer] : null} questionCode={question.question_code} images={question.images} isOption /></span> : null}</p>
                          {currentResult.solutionHtml || currentResult.solutionText ? <div className="mt-3 border-t border-current/10 pt-3 text-xs leading-6 text-slate-700"><p className="mb-1 text-[10px] font-black uppercase tracking-wider text-slate-500">Explanation</p><MathRenderer text={currentResult.solutionText || undefined} html={currentResult.solutionHtml || undefined} questionCode={question.question_code} images={question.images} /></div> : <p className="mt-2 text-xs text-slate-600">Review the correct answer before moving on.</p>}
                          {currentResult.mastered ? <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1.5 text-[10px] font-black text-emerald-800"><CheckCircle2 className="h-3.5 w-3.5" /> Mastered after five successful spaced reviews</p> : <p className="mt-3 text-[11px] font-bold text-slate-600">Next review: {dateLabel(currentResult.nextReviewAt)}</p>}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <button type="button" onClick={moveToNext} className="text-center text-xs font-bold text-slate-500 underline decoration-slate-300 underline-offset-4 hover:text-slate-950">Skip this question</button>
                    {currentResult ? (
                      <button type="button" onClick={moveToNext} className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-950 px-6 py-3 text-sm font-black text-white transition hover:bg-slate-800">Next revision <ArrowRight className="h-4 w-4" /></button>
                    ) : (
                      <button type="button" onClick={handleSubmit} disabled={!selectedAnswer.trim() || submitting} className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-950 px-6 py-3 text-sm font-black text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40">{submitting ? <><Loader2 className="h-4 w-4 animate-spin" /> Checking…</> : <>Check answer <Check className="h-4 w-4 text-lime-300" /></>}</button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-[1.8rem] border border-slate-200 bg-white p-8 text-center shadow-sm">
                <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-500" />
                <h2 className="mt-3 text-lg font-black text-slate-950">Nothing left in this queue.</h2>
                <p className="mt-1 text-sm text-slate-500">Your next mistake will be added automatically.</p>
              </div>
            )}
          </section>

          <aside className="space-y-4">
            <div className="rounded-[1.6rem] border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between"><h2 className="text-sm font-black text-slate-950">Your queue</h2><span className="text-[10px] font-bold text-slate-400">{queue.activeCount} active</span></div>
              <p className="mt-1 text-[11px] leading-5 text-slate-500">Due questions appear first. You can also review an upcoming item early.</p>
              <div className="mt-4 space-y-2">
                {queue.items.filter((item) => item.status === 'active').map((item) => {
                  const active = item.revisionId === selectedRevisionId;
                  return <button key={item.revisionId} type="button" onClick={() => selectItem(item)} className={`w-full rounded-xl border p-3 text-left transition ${active ? 'border-lime-300 bg-lime-50' : 'border-slate-100 bg-slate-50 hover:border-lime-200 hover:bg-white'}`}>
                    <div className="flex items-start justify-between gap-2"><span className="line-clamp-2 text-xs font-black leading-5 text-slate-800">{item.chapterName}</span><span className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-black ${item.isDue ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'}`}>{dateLabel(item.nextReviewAt)}</span></div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-500"><span>{item.subject} · {item.question.question_code || 'Question'}</span><span className="font-bold">{item.correctStreak}/5</span></div>
                  </button>;
                })}
              </div>
              {queue.activeCount > queue.items.filter((item) => item.status === 'active').length && <p className="mt-3 text-[10px] text-slate-400">Showing {queue.items.filter((item) => item.status === 'active').length} of {queue.activeCount}. Complete some reviews to load the next set.</p>}
              {queue.items.length === 0 && <div className="mt-5 rounded-xl bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">All currently active mistakes have been mastered.</div>}
            </div>

            <div className="rounded-[1.6rem] border border-slate-200 bg-[#f7f9f1] p-5">
              <div className="flex items-center gap-2 text-slate-900"><Flame className="h-4 w-4 text-lime-700" /><h3 className="text-xs font-black">How the schedule works</h3></div>
              <div className="mt-3 grid grid-cols-5 gap-1.5">
                {['1d','3d','7d','14d','30d'].map((interval, index) => <div key={interval} className="rounded-lg bg-white px-1 py-2 text-center"><div className="text-[10px] font-black text-slate-900">{interval}</div><div className="mt-1 text-[8px] font-bold text-slate-400">{index + 1 === 1 ? 'First' : `Step ${index + 1}`}</div></div>)}
              </div>
              <p className="mt-3 text-[10px] leading-5 text-slate-500">A wrong review resets the streak and schedules the question for tomorrow. Five successful reviews move it to Mastered.</p>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
