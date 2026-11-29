/**
 * Chapter-wise instant-feedback quiz API.
 * Question payloads are answer-key-free; answers are checked by PostgreSQL RPCs.
 */
import { supabase } from '../lib/supabase';
import { getCurrentUserId } from './auth';
import { mergeQuestionImages } from './questionBankService';
import type { QuestionBankImageItem } from '../types';

export type QuizExamSource = 'NEET' | 'JEE_MAIN';
export type QuizSubject = 'PHYSICS' | 'CHEMISTRY' | 'BOTANY' | 'ZOOLOGY';
export type QuizDifficulty = 'ALL' | 'EASY' | 'MEDIUM' | 'HARD';

export interface ChapterPracticeCatalogItem {
  chapter_slug: string;
  chapter_name: string;
  question_count: number;
  mcq_count: number;
  numerical_count: number;
}

export interface ChapterQuizQuestion {
  id: string;
  question_code: string;
  exam_source: string;
  subject: string;
  chapter_slug: string;
  chapter_name: string;
  question_type: string;
  answer_format: string;
  difficulty: string;
  question_text: string;
  question_html?: string | null;
  images: QuestionBankImageItem[];
  options: Record<string, string>;
}

export interface ChapterQuizSession {
  sessionId: string;
  examSource: QuizExamSource;
  subject: QuizSubject;
  chapterSlug: string;
  chapterName: string;
  difficulty: QuizDifficulty;
  questionCount: number;
  questions: ChapterQuizQuestion[];
  backlogMode?: 'study' | 'mastery';
  backlogTaskId?: string;
  backlogChapterId?: string;
  masteryThreshold?: number;
}

export interface ChapterQuizAnswerResult {
  questionId: string;
  submittedAnswer: string;
  isCorrect: boolean | null;
  status: 'correct' | 'incorrect' | 'answer_key_unavailable';
  correctAnswer: string | null;
  solutionText: string | null;
  solutionHtml: string | null;
  answeredCount: number;
  correctCount: number;
  incorrectCount: number;
  questionCount: number;
  isComplete: boolean;
}

function throwRpcError(prefix: string, error: { message: string; code?: string } | null): never {
  const message = error?.message || 'Unknown server error';
  if (error?.code === '42501') {
    throw new Error('Your practice session could not be authenticated. Refresh the app and try again.');
  }
  throw new Error(`${prefix}: ${message}`);
}

async function ensureQuizSession() {
  const userId = await getCurrentUserId();
  if (!userId || userId === 'local-user') {
    throw new Error('Quiz Mode needs an active Supabase session. Refresh the app and try again.');
  }
}

export async function fetchChapterPracticeCatalog(
  examSource: QuizExamSource,
  subject: QuizSubject
): Promise<ChapterPracticeCatalogItem[]> {
  await ensureQuizSession();
  const { data, error } = await supabase.rpc('get_chapter_practice_catalog', {
    p_exam_source: examSource,
    p_subject: subject
  });
  if (error) throwRpcError('Could not load chapters', error);
  return ((data || []) as any[]).map((item) => ({
    chapter_slug: String(item.chapter_slug),
    chapter_name: String(item.chapter_name || item.chapter_slug),
    question_count: Number(item.question_count || 0),
    mcq_count: Number(item.mcq_count || 0),
    numerical_count: Number(item.numerical_count || 0)
  }));
}

export async function createChapterQuiz(input: {
  examSource: QuizExamSource;
  subject: QuizSubject;
  chapterSlug: string;
  difficulty: QuizDifficulty;
  questionCount: number;
}): Promise<ChapterQuizSession> {
  await ensureQuizSession();
  const { data, error } = await supabase.rpc('create_chapter_practice_quiz', {
    p_exam_source: input.examSource,
    p_subject: input.subject,
    p_chapter_slug: input.chapterSlug,
    p_difficulty: input.difficulty,
    p_question_count: input.questionCount
  });
  if (error) throwRpcError('Could not start chapter quiz', error);
  if (!data?.sessionId || !Array.isArray(data.questions) || data.questions.length === 0) {
    throw new Error('No questions were returned for this chapter. Try another difficulty or question count.');
  }

  const questions: ChapterQuizQuestion[] = data.questions.map((row: any) => {
    const normalizedImages = mergeQuestionImages(row);
    const options = row.options && typeof row.options === 'object' && !Array.isArray(row.options)
      ? Object.fromEntries(Object.entries(row.options).map(([key, value]) => [key, String(value ?? '')]))
      : {};
    return {
      id: String(row.id),
      question_code: String(row.question_code || ''),
      exam_source: String(row.exam_source || data.examSource),
      subject: String(row.subject || data.subject),
      chapter_slug: String(row.chapter_slug || data.chapterSlug),
      chapter_name: String(row.chapter_name || data.chapterName),
      question_type: String(row.question_type || 'single'),
      answer_format: String(row.answer_format || 'SINGLE_CHOICE'),
      difficulty: String(row.difficulty || 'medium'),
      question_text: String(row.question_text || ''),
      question_html: row.question_html || null,
      images: normalizedImages,
      options
    };
  });

  return {
    sessionId: String(data.sessionId),
    examSource: data.examSource,
    subject: data.subject,
    chapterSlug: data.chapterSlug,
    chapterName: data.chapterName,
    difficulty: data.difficulty,
    questionCount: Number(data.questionCount || questions.length),
    questions
  };
}


function mapServerQuizSession(data: any, backlogMode: 'study' | 'mastery', taskId?: string): ChapterQuizSession {
  if (!data?.sessionId || !Array.isArray(data.questions) || data.questions.length === 0) {
    throw new Error('The learning engine did not return any verified questions for this block. Check the chapter mapping and question-bank coverage.');
  }
  const questions: ChapterQuizQuestion[] = data.questions.map((row: any) => {
    const options = row.options && typeof row.options === 'object' && !Array.isArray(row.options)
      ? Object.fromEntries(Object.entries(row.options).map(([key, value]) => [key, String(value ?? '')]))
      : {};
    return {
      id: String(row.id),
      question_code: String(row.question_code || ''),
      exam_source: String(row.exam_source || data.examSource || 'NEET'),
      subject: String(row.subject || data.subject || 'PHYSICS'),
      chapter_slug: String(row.chapter_slug || data.chapterSlug || ''),
      chapter_name: String(row.chapter_name || data.chapterName || ''),
      question_type: String(row.question_type || 'single'),
      answer_format: String(row.answer_format || 'SINGLE_CHOICE'),
      difficulty: String(row.difficulty || data.difficulty || 'ALL'),
      question_text: String(row.question_text || ''),
      question_html: row.question_html || null,
      images: mergeQuestionImages(row),
      options
    };
  });
  return {
    sessionId: String(data.sessionId),
    examSource: 'NEET',
    subject: String(data.subject || 'PHYSICS').toUpperCase() as QuizSubject,
    chapterSlug: String(data.chapterSlug || questions[0]?.chapter_slug || ''),
    chapterName: String(data.chapterName || questions[0]?.chapter_name || 'NCERT chapter'),
    difficulty: 'ALL',
    questionCount: Number(data.questionCount || questions.length),
    questions,
    backlogMode,
    backlogTaskId: taskId || data.taskId || undefined,
    backlogChapterId: data.chapterId || undefined,
    masteryThreshold: data.masteryThreshold == null ? undefined : Number(data.masteryThreshold)
  };
}

export async function createBacklogStudyQuiz(taskId: string): Promise<ChapterQuizSession> {
  await ensureQuizSession();
  const { data, error } = await supabase.rpc('create_backlog_study_quiz', {
    p_task_id: taskId,
    p_confirmed_ncert_reading: true
  });
  if (error) throwRpcError('Could not start the NCERT study block', error);
  return mapServerQuizSession(data, 'study', taskId);
}

export async function createBacklogMasteryQuiz(chapterId: string, questionCount = 20): Promise<ChapterQuizSession> {
  await ensureQuizSession();
  const { data, error } = await supabase.rpc('create_backlog_chapter_quiz', {
    p_chapter_id: chapterId,
    p_question_count: Math.max(5, Math.min(30, questionCount))
  });
  if (error) throwRpcError('Could not start the chapter mastery check', error);
  return mapServerQuizSession(data, 'mastery');
}

export async function submitChapterQuizAnswer(
  sessionId: string,
  questionId: string,
  answer: string
): Promise<ChapterQuizAnswerResult> {
  await ensureQuizSession();
  const { data, error } = await supabase.rpc('submit_chapter_practice_answer', {
    p_session_id: sessionId,
    p_question_id: questionId,
    p_answer: answer
  });
  if (error) throwRpcError('Could not check your answer', error);
  return {
    questionId: String(data.questionId),
    submittedAnswer: String(data.submittedAnswer ?? answer),
    isCorrect: typeof data.isCorrect === 'boolean' ? data.isCorrect : null,
    status: data.status,
    correctAnswer: data.correctAnswer == null ? null : String(data.correctAnswer),
    solutionText: data.solutionText || null,
    solutionHtml: data.solutionHtml || null,
    answeredCount: Number(data.answeredCount || 0),
    correctCount: Number(data.correctCount || 0),
    incorrectCount: Number(data.incorrectCount || 0),
    questionCount: Number(data.questionCount || 0),
    isComplete: Boolean(data.isComplete)
  };
}

export interface MistakeRevisionItem {
  revisionId: string;
  question: ChapterQuizQuestion;
  examSource: QuizExamSource;
  subject: QuizSubject;
  chapterSlug: string;
  chapterName: string;
  wrongCount: number;
  correctStreak: number;
  nextReviewAt: string | null;
  firstWrongAt: string;
  lastWrongAt: string;
  lastReviewedAt: string | null;
  lastSource: 'chapter_quiz' | 'cbt_exam';
  status: 'active' | 'mastered' | 'dismissed';
  isDue: boolean;
}

export interface MistakeRevisionQueue {
  activeCount: number;
  dueCount: number;
  upcomingCount: number;
  masteredCount: number;
  items: MistakeRevisionItem[];
}

export interface MistakeRevisionAnswerResult {
  revisionId: string;
  submittedAnswer: string;
  isCorrect: boolean;
  correctAnswer: string;
  solutionText: string | null;
  solutionHtml: string | null;
  correctStreak: number;
  status: 'active' | 'mastered';
  nextReviewAt: string | null;
  mastered: boolean;
  idempotentReplay: boolean;
}

export async function fetchMistakeRevisionQueue(limit = 100): Promise<MistakeRevisionQueue> {
  await ensureQuizSession();
  const { data, error } = await supabase.rpc('get_mistake_revision_queue', {
    p_limit: Math.max(1, Math.min(100, limit))
  });
  if (error) throwRpcError('Could not load your mistake revision queue', error);

  const items: MistakeRevisionItem[] = (Array.isArray(data?.items) ? data.items : []).map((row: any) => {
    const normalizedImages = mergeQuestionImages(row);
    const options = row.options && typeof row.options === 'object' && !Array.isArray(row.options)
      ? Object.fromEntries(Object.entries(row.options).map(([key, value]) => [key, String(value ?? '')]))
      : {};
    const question: ChapterQuizQuestion = {
      id: String(row.questionId),
      question_code: String(row.question_code || ''),
      exam_source: String(row.examSource || 'NEET'),
      subject: String(row.subject || ''),
      chapter_slug: String(row.chapterSlug || ''),
      chapter_name: String(row.chapterName || ''),
      question_type: String(row.question_type || 'single'),
      answer_format: String(row.answer_format || 'SINGLE_CHOICE'),
      difficulty: String(row.difficulty || 'medium'),
      question_text: String(row.question_text || ''),
      question_html: row.question_html || null,
      images: normalizedImages,
      options
    };
    return {
      revisionId: String(row.revisionId),
      question,
      examSource: row.examSource === 'JEE_MAIN' ? 'JEE_MAIN' : 'NEET',
      subject: String(row.subject || 'PHYSICS').toUpperCase() as QuizSubject,
      chapterSlug: String(row.chapterSlug || ''),
      chapterName: String(row.chapterName || ''),
      wrongCount: Number(row.wrongCount || 1),
      correctStreak: Number(row.correctStreak || 0),
      nextReviewAt: row.nextReviewAt || null,
      firstWrongAt: String(row.firstWrongAt || ''),
      lastWrongAt: String(row.lastWrongAt || ''),
      lastReviewedAt: row.lastReviewedAt || null,
      lastSource: row.lastSource === 'cbt_exam' ? 'cbt_exam' : 'chapter_quiz',
      status: row.status === 'mastered' ? 'mastered' : 'active',
      isDue: Boolean(row.isDue)
    };
  });

  return {
    activeCount: Number(data?.activeCount || 0),
    dueCount: Number(data?.dueCount || 0),
    upcomingCount: Number(data?.upcomingCount || 0),
    masteredCount: Number(data?.masteredCount || 0),
    items
  };
}

export async function submitMistakeRevisionAnswer(
  revisionId: string,
  answer: string,
  requestId: string
): Promise<MistakeRevisionAnswerResult> {
  await ensureQuizSession();
  const { data, error } = await supabase.rpc('submit_mistake_revision_answer', {
    p_revision_id: revisionId,
    p_answer: answer,
    p_request_id: requestId
  });
  if (error) throwRpcError('Could not check your revision answer', error);
  return {
    revisionId: String(data.revisionId),
    submittedAnswer: String(data.submittedAnswer ?? answer),
    isCorrect: Boolean(data.isCorrect),
    correctAnswer: String(data.correctAnswer ?? ''),
    solutionText: data.solutionText || null,
    solutionHtml: data.solutionHtml || null,
    correctStreak: Number(data.correctStreak || 0),
    status: data.status === 'mastered' ? 'mastered' : 'active',
    nextReviewAt: data.nextReviewAt || null,
    mastered: Boolean(data.mastered),
    idempotentReplay: Boolean(data.idempotentReplay)
  };
}
