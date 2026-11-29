/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { supabase } from '../lib/supabase';
import {
  CbtActiveQuestion,
  CbtQuestionEvaluation,
  CbtTestConfig,
  CbtTestResult,
  CbtTestSession,
  QuestionBankFilterParams,
  QuestionBankImageItem,
  QuestionBankRecord,
  QuestionCBTStatus,
  QuestionOptionRecord
} from '../types';
import {
  resolveQuestionImage,
  resolveQuestionImageUrl,
  getCachedSignedUrl
} from './imageService';

export { resolveQuestionImage, resolveQuestionImageUrl, getCachedSignedUrl };

/**
 * In-memory / localStorage cache for past completed tests
 */
const STORAGE_KEY_TEST_HISTORY = 'cbt_test_history_v2';

/**
 * Convert the safe public_question_bank options object into the option records
 * used by the existing renderers. The view intentionally returns no answer key.
 */
function normalizeQuestionOptions(value: unknown, questionId: string): QuestionOptionRecord[] {
  if (Array.isArray(value)) {
    return value
      .map((option: any, index: number) => ({
        ...option,
        question_id: option.question_id || questionId,
        option_key: String(option.option_key || String.fromCharCode(65 + index)),
        option_text: String(option.option_text ?? option.option_html ?? ''),
        option_html: option.option_html || null,
        sort_order: option.sort_order ?? index
      }))
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.option_key.localeCompare(b.option_key));
  }

  if (!value || typeof value !== 'object') return [];

  return Object.entries(value as Record<string, unknown>)
    .map(([key, rawValue], index) => {
      const rendered = typeof rawValue === 'string' ? rawValue : String(rawValue ?? '');
      const plainText = rendered
        .replace(/<br\s*\/?\s*>/gi, ' ')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/\s+/g, ' ')
        .trim();

      return {
        question_id: questionId,
        option_key: key,
        option_text: plainText || rendered,
        option_html: /<[^>]+>/.test(rendered) ? rendered : null,
        sort_order: index
      } as QuestionOptionRecord;
    })
    .sort((a, b) => a.option_key.localeCompare(b.option_key));
}

/**
 * Merges legacy inline image data with the safe visual_assets projection supplied
 * by public_question_bank. Raw question_images relationship embeds are not used.
 */
export function mergeQuestionImages(row: any): QuestionBankImageItem[] {
  const safeAssets: any[] = Array.isArray(row.visual_assets) ? row.visual_assets : [];
  const rawImages: any[] = Array.isArray(row.images)
    ? row.images
    : row.images
      ? [row.images]
      : [];

  const result: QuestionBankImageItem[] = [];
  const usedAssetIds = new Set<string>();

  for (let index = 0; index < rawImages.length; index++) {
    const raw = typeof rawImages[index] === 'string' ? { url: rawImages[index] } : rawImages[index];
    const rawLocalPath = raw.source_local_path || raw.local_path;
    const rawOriginalUrl = raw.source_original_url || raw.original_url;

    // Imported figure URLs and Supabase object paths intentionally use different
    // filenames. Match on the source identifiers preserved alongside each
    // question_images row, not by comparing those unrelated storage filenames.
    const match = safeAssets.find((asset) =>
      (raw.id && asset.id === raw.id) ||
      (raw.storage_path && asset.storage_path === raw.storage_path) ||
      (rawLocalPath && asset.source_local_path && asset.source_local_path === rawLocalPath) ||
      (rawOriginalUrl && asset.source_original_url && asset.source_original_url === rawOriginalUrl) ||
      (raw.local_path && asset.storage_path?.endsWith(String(raw.local_path).split('/').pop() || '')) ||
      (raw.original_url && asset.storage_path?.endsWith(String(raw.original_url).split('/').pop() || ''))
    );

    if (match?.id) usedAssetIds.add(match.id);
    result.push({
      ...raw,
      ...(match || {}),
      question_code: row.question_code,
      storage_bucket: match?.storage_bucket || raw.storage_bucket || 'neet-source-pdfs',
      storage_path: match?.storage_path || raw.storage_path,
      is_available: match?.is_available ?? raw.is_available ?? Boolean(match?.storage_path || raw.storage_path),
      source_original_url: raw.source_original_url || raw.original_url,
      source_local_path: raw.source_local_path || raw.local_path
    });
  }

  for (const asset of safeAssets) {
    if (asset.id && usedAssetIds.has(asset.id)) continue;
    result.push({
      ...asset,
      question_code: row.question_code,
      storage_bucket: asset.storage_bucket || 'neet-source-pdfs',
      storage_path: asset.storage_path,
      is_available: asset.is_available ?? true
    });
  }

  return result;
}

function normalizePublicQuestionRow(row: any): QuestionBankRecord {
  const rawChapterName = row.chapter_name || row.chapter_slug || 'General';
  const rawDifficulty = String(row.difficulty || 'medium').toLowerCase();
  const difficulty: QuestionBankRecord['difficulty'] = rawDifficulty === 'easy'
    ? 'Easy'
    : rawDifficulty === 'hard'
      ? 'Hard'
      : 'Medium';

  return {
    ...row,
    difficulty,
    chapter_name: formatChapterDisplayName(rawChapterName, row.chapter_slug, row.subject),
    images: mergeQuestionImages(row),
    options: normalizeQuestionOptions(row.options, row.id)
  } as QuestionBankRecord;
}

/**
 * Fetch paginated questions from the safe public_question_bank view.
 */
export async function fetchQuestionBankList(params: QuestionBankFilterParams): Promise<{
  questions: QuestionBankRecord[];
  totalCount: number;
  page: number;
  pageSize: number;
}> {
  const page = Math.max(1, params.page || 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize || 20));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('public_question_bank')
    .select(
      'id, question_code, exam_source, subject, chapter_slug, chapter_name, year, paper_slug, source_question_id, source_name, source_url, question_type, difficulty, question_text, question_html, options, images, visual_assets, difficulty_source, answer_format, created_at, updated_at',
      { count: 'exact' }
    );

  if (params.exam_source && params.exam_source !== 'All') {
    const examFilter = params.exam_source.replace(/\s+/g, '_');
    query = query.ilike('exam_source', `%${examFilter}%`);
  }
  if (params.subject && params.subject !== 'All') {
    if (params.subject.toLowerCase() === 'biology') {
      query = query.in('subject', ['BOTANY', 'ZOOLOGY']);
    } else {
      query = query.ilike('subject', `%${params.subject}%`);
    }
  }
  if (params.chapter_slug && params.chapter_slug !== 'All') {
    query = query.eq('chapter_slug', params.chapter_slug);
  } else if (params.chapter_name && params.chapter_name !== 'All') {
    query = query.eq('chapter_name', params.chapter_name);
  }
  if (params.year && params.year !== 'All') query = query.eq('year', Number(params.year));
  if (params.difficulty && params.difficulty !== 'All') query = query.ilike('difficulty', params.difficulty);
  if (params.search && params.search.trim()) {
    const term = params.search.trim().replace(/[,%()]/g, ' ');
    query = query.or(`question_code.ilike.%${term}%,question_text.ilike.%${term}%`);
  }

  query = query.order('created_at', { ascending: false }).range(from, to);
  const { data, count, error } = await query;

  if (error) {
    console.error('[Question Bank] Fetch error:', error);
    if (error.code === '42501') {
      throw new Error('The safe Question Library view is not accessible to this session. Do not grant access to the protected question_bank table; verify the public_question_bank view permissions instead.');
    }
    throw new Error(`Failed to query question bank: ${error.message}`);
  }

  return {
    questions: (data || []).map(normalizePublicQuestionRow),
    totalCount: count || 0,
    page,
    pageSize
  };
}

/**
 * Fetch one question by UUID or question code from the safe public view.
 */
export async function fetchQuestionById(idOrCode: string): Promise<QuestionBankRecord | null> {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrCode);
  let query = supabase
    .from('public_question_bank')
    .select('id, question_code, exam_source, subject, chapter_slug, chapter_name, year, paper_slug, source_question_id, source_name, source_url, question_type, difficulty, question_text, question_html, options, images, visual_assets, difficulty_source, answer_format, created_at, updated_at');

  query = isUuid ? query.eq('id', idOrCode) : query.eq('question_code', idOrCode);
  const { data, error } = await query.maybeSingle();
  if (error) {
    console.error(`[Question Bank] Error fetching question ${idOrCode}:`, error);
    if (error.code === '42501') {
      throw new Error('The safe Question Library view is not accessible to this session. Do not grant access to the protected question_bank table; verify the public_question_bank view permissions instead.');
    }
    throw new Error(`Could not retrieve question: ${error.message}`);
  }
  return data ? normalizePublicQuestionRow(data) : null;
}

/**
 * Formats chapter display names with distinct labels for overlapping subjects.
 * e.g., Biomolecules in Chemistry -> "Biomolecules (Chem)"
 *       Biomolecules / Biomolecules B in Biology/Botany/Zoology -> "Biomolecules (Bio)"
 */
export function formatChapterDisplayName(
  chapterName?: string | null,
  chapterSlug?: string | null,
  subject?: string | null
): string {
  const normSlug = (chapterSlug || '').toLowerCase().trim();
  const normSubj = (subject || '').toLowerCase().trim();
  const normName = (chapterName || '').trim();

  // Explicit existing labels
  if (normName === 'Biomolecules (Chem)') return 'Biomolecules (Chem)';
  if (normName === 'Biomolecules (Bio)') return 'Biomolecules (Bio)';

  // If Biomolecules B or Biology/Botany/Zoology Biomolecules -> Biomolecules (Bio)
  if (
    normSlug === 'biomolecules-b' ||
    normName.toLowerCase() === 'biomolecules b' ||
    (normSlug === 'biomolecules' && (normSubj.includes('bot') || normSubj.includes('zoo') || normSubj.includes('bio'))) ||
    (normName.toLowerCase() === 'biomolecules' && (normSubj.includes('bot') || normSubj.includes('zoo') || normSubj.includes('bio')))
  ) {
    return 'Biomolecules (Bio)';
  }

  // If Chemistry Biomolecules or general Biomolecules -> Biomolecules (Chem)
  if (
    (normSlug === 'biomolecules' && normSubj.includes('chem')) ||
    (normName.toLowerCase() === 'biomolecules' && normSubj.includes('chem')) ||
    normSlug === 'biomolecules' ||
    normName.toLowerCase() === 'biomolecules'
  ) {
    return 'Biomolecules (Chem)';
  }

  return normName || chapterSlug || 'General';
}

export interface DistinctChapterItem {
  chapter_slug: string;
  chapter_name: string;
  display_name: string;
  subject: string;
  count: number;
}

// Multi-tier In-Memory & SessionStorage Cache for Distinct Chapters
let inMemoryChaptersCache: { data: DistinctChapterItem[]; timestamp: number } | null = null;
const CHAPTERS_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes client cache
const CHAPTERS_STORAGE_KEY = 'neet_cbt_distinct_chapters_v2';

function getStoredChapters(): DistinctChapterItem[] | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(CHAPTERS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.data) && Date.now() - (parsed.timestamp || 0) < CHAPTERS_CACHE_TTL_MS) {
      return parsed.data;
    }
  } catch {
    // Ignore storage parse errors
  }
  return null;
}

function setStoredChapters(chapters: DistinctChapterItem[]) {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(
        CHAPTERS_STORAGE_KEY,
        JSON.stringify({ data: chapters, timestamp: Date.now() })
      );
    }
  } catch {
    // Ignore storage write errors
  }
}

/**
 * Direct Supabase parallel distinct chapter computation fallback
 */
async function fetchChaptersFromSupabaseDirect(): Promise<DistinctChapterItem[]> {
  const subjects = ['PHYSICS', 'CHEMISTRY', 'BOTANY', 'ZOOLOGY'];
  const fetchSubjectRows = async (subj: string) => {
    const pageSize = 1000;
    const { count, error: countError } = await supabase
      .from('public_question_bank')
      .select('id', { count: 'exact', head: true })
      .ilike('subject', `%${subj}%`);
    if (countError) throw new Error(`Could not count ${subj} questions: ${countError.message}`);
    const pages = Math.ceil((count || 0) / pageSize);
    if (pages === 0) return [];
    const promises = Array.from({ length: pages }, (_, i) =>
      supabase
        .from('public_question_bank')
        .select('chapter_slug, chapter_name, subject')
        .ilike('subject', `%${subj}%`)
        .range(i * pageSize, (i + 1) * pageSize - 1)
    );
    const res = await Promise.all(promises);
    const failed = res.find((result) => result.error);
    if (failed?.error) throw new Error(`Could not load ${subj} chapter rows: ${failed.error.message}`);
    return res.flatMap(r => r.data || []);
  };

  const allSubjResults = await Promise.all(subjects.map(fetchSubjectRows));
  const allRows = allSubjResults.flat();

  const map = new Map<string, DistinctChapterItem>();
  for (const item of allRows) {
    const slug = item.chapter_slug || item.chapter_name?.toLowerCase().replace(/[^a-z0-9]/g, '_') || 'general';
    const rawName = item.chapter_name || slug.replace(/_/g, ' ');
    let subj = item.subject || 'General';

    if (slug === 'biomolecules-b') {
      subj = 'Biology';
    }

    const displayName = formatChapterDisplayName(rawName, slug, subj);
    const key = `${subj}::${slug}`;
    if (!map.has(key)) {
      map.set(key, {
        chapter_slug: slug,
        chapter_name: rawName,
        display_name: displayName,
        subject: subj,
        count: 1
      });
    } else {
      map.get(key)!.count++;
    }
  }

  return Array.from(map.values()).sort((a, b) => a.display_name.localeCompare(b.display_name));
}

/**
 * Fetch dynamic distinct chapters with multi-tier high-speed caching
 */
export async function fetchDistinctChapters(subject?: string): Promise<DistinctChapterItem[]> {
  let allChapters: DistinctChapterItem[] | null = null;

  // 1. Check in-memory memory cache (<0.1ms)
  if (inMemoryChaptersCache && Date.now() - inMemoryChaptersCache.timestamp < CHAPTERS_CACHE_TTL_MS) {
    allChapters = inMemoryChaptersCache.data;
  }

  // 2. Check sessionStorage (<1ms)
  if (!allChapters) {
    const stored = getStoredChapters();
    if (stored) {
      allChapters = stored;
      inMemoryChaptersCache = { data: stored, timestamp: Date.now() };
    }
  }

  // 3. Fetch from /api/chapters endpoint (5-20ms) or direct Supabase
  if (!allChapters) {
    try {
      if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
        const res = await fetch('/api/chapters');
        if (res.ok) {
          const json = await res.json();
          if (json && Array.isArray(json.chapters)) {
            allChapters = json.chapters;
          }
        }
      }
    } catch {
      // Fallback if /api/chapters is unreachable
    }

    if (!allChapters) {
      allChapters = await fetchChaptersFromSupabaseDirect();
    }

    // Save to caches
    inMemoryChaptersCache = { data: allChapters, timestamp: Date.now() };
    setStoredChapters(allChapters);
  }

  // Filter by subject if requested
  if (subject && subject !== 'All') {
    const norm = subject.toLowerCase();
    if (norm === 'biology') {
      return allChapters.filter(
        c =>
          c.subject.toLowerCase() === 'botany' ||
          c.subject.toLowerCase() === 'zoology' ||
          c.subject.toLowerCase() === 'biology' ||
          c.chapter_slug === 'biomolecules-b'
      );
    }
    return allChapters.filter(c => c.subject.toLowerCase() === norm);
  }

  return allChapters;
}

/**
 * Fetch dynamic distinct years from question_bank
 */
export async function fetchDistinctYears(): Promise<number[]> {
  const { data, error } = await supabase
    .from('public_question_bank')
    .select('year')
    .not('year', 'is', null)
    .limit(2000);

  if (error || !data) {
    return [];
  }

  const yearsSet = new Set<number>();
  for (const row of data) {
    if (row.year) {
      const y = Number(row.year);
      if (!isNaN(y) && y > 1990 && y < 2100) {
        yearsSet.add(y);
      }
    }
  }

  return Array.from(yearsSet).sort((a, b) => b - a);
}

/**
 * Fetch distinct exam sources from question_bank
 */
export async function fetchDistinctExams(): Promise<string[]> {
  const { data, error } = await supabase
    .from('public_question_bank')
    .select('exam_source')
    .not('exam_source', 'is', null)
    .limit(2000);

  if (error || !data) {
    return ['NEET', 'JEE Main'];
  }

  const examsSet = new Set<string>();
  for (const row of data) {
    if (!row.exam_source || !row.exam_source.trim()) continue;
    const source = row.exam_source.trim();
    examsSet.add(source.toUpperCase() === 'JEE_MAIN' ? 'JEE Main' : source.toUpperCase());
  }

  if (!examsSet.has('NEET')) examsSet.add('NEET');
  if (!examsSet.has('JEE Main')) examsSet.add('JEE Main');

  return Array.from(examsSet);
}

/**
 * Fetch dashboard overview statistics
 */
export async function fetchDashboardStats(): Promise<{
  totalQuestions: number;
  neetQuestions: number;
  jeeMainQuestions: number;
  totalChapters: number;
  questionsBySubject: Record<string, number>;
}> {
  const [chapters, total, neet, jee, physics, chemistry, botany, zoology] = await Promise.all([
    fetchDistinctChapters(),
    supabase.from('public_question_bank').select('id', { count: 'exact', head: true }),
    supabase.from('public_question_bank').select('id', { count: 'exact', head: true }).eq('exam_source', 'NEET'),
    supabase.from('public_question_bank').select('id', { count: 'exact', head: true }).eq('exam_source', 'JEE_MAIN'),
    supabase.from('public_question_bank').select('id', { count: 'exact', head: true }).eq('subject', 'PHYSICS'),
    supabase.from('public_question_bank').select('id', { count: 'exact', head: true }).eq('subject', 'CHEMISTRY'),
    supabase.from('public_question_bank').select('id', { count: 'exact', head: true }).eq('subject', 'BOTANY'),
    supabase.from('public_question_bank').select('id', { count: 'exact', head: true }).eq('subject', 'ZOOLOGY')
  ]);

  const countOrZero = (result: { count: number | null; error: any }) => {
    if (result.error) console.warn('[Question Bank] Dashboard count query failed:', result.error.message);
    return result.count || 0;
  };

  return {
    totalQuestions: countOrZero(total),
    neetQuestions: countOrZero(neet),
    jeeMainQuestions: countOrZero(jee),
    totalChapters: chapters.length,
    questionsBySubject: {
      PHYSICS: countOrZero(physics),
      CHEMISTRY: countOrZero(chemistry),
      BOTANY: countOrZero(botany),
      ZOOLOGY: countOrZero(zoology)
    }
  };
}

export type QuestionBankOverview = Awaited<ReturnType<typeof fetchDashboardStats>>;
export const fetchQuestionBankOverview = fetchDashboardStats;

/**
 * Generate a user-owned CBT session through a SECURITY DEFINER RPC.
 * The browser receives sanitized question content only; answer keys stay in PostgreSQL.
 */
export async function hydrateCbtTestSession(
  data: any,
  config: { title: string; exam: string; subject: string; difficulty: string; mode: string; durationMinutes: number }
): Promise<CbtTestSession> {
  if (!data?.testId || !Array.isArray(data.questions) || data.questions.length === 0) {
    throw new Error('The question bank did not return any questions for these test settings. Try a different difficulty, subject or chapter selection.');
  }

  const records = (data.questions as any[]).map(normalizePublicQuestionRow);
  const resolveItemImages = async (items: QuestionBankRecord[]) => {
    const tasks: Promise<void>[] = [];
    for (const question of items) {
      for (const image of question.images || []) {
        if (!image.storage_path || image.is_available === false) continue;
        tasks.push((async () => {
          try {
            const resolved = await resolveQuestionImage(image, question.question_code);
            if (resolved.url) image.url = resolved.url;
          } catch {
            // QuestionImage shows its normal fallback if signing fails.
          }
        })());
      }
    }
    await Promise.all(tasks);
  };

  await resolveItemImages(records.slice(0, 5));
  if (records.length > 5) resolveItemImages(records.slice(5)).catch(() => {});

  const questions: CbtActiveQuestion[] = records.map((question) => {
    const options: Record<string, string> = {};
    const optionsHtml: Record<string, string | null> = {};
    for (const option of question.options || []) {
      options[option.option_key] = option.option_text || '';
      optionsHtml[option.option_key] = option.option_html || null;
    }
    return {
      id: question.id,
      question_code: question.question_code,
      exam_source: question.exam_source,
      subject: question.subject,
      chapter_name: question.chapter_name,
      chapter_slug: question.chapter_slug,
      year: question.year,
      paper_slug: question.paper_slug,
      difficulty: question.difficulty,
      question_type: question.question_type || 'single',
      question_text: question.question_text,
      question_html: question.question_html,
      images: question.images,
      options: { A: '', B: '', C: '', D: '', ...options },
      optionsHtml
    };
  });

  const userResponses: Record<string, string | null> = {};
  const questionStatuses: Record<string, QuestionCBTStatus> = {};
  const timeSpentPerQuestion: Record<string, number> = {};
  questions.forEach((question, index) => {
    userResponses[question.id] = null;
    questionStatuses[question.id] = index === 0 ? 'NOT_ANSWERED' : 'NOT_VISITED';
    timeSpentPerQuestion[question.id] = 0;
  });

  return {
    id: String(data.testId),
    title: config.title || `${config.exam} CBT Exam (${config.difficulty} - ${questions.length} Questions)`,
    exam: config.exam,
    subject: config.subject,
    difficulty: config.difficulty,
    mode: config.mode,
    questions,
    durationMinutes: Number(data.durationMinutes || config.durationMinutes || questions.length),
    startedAt: Date.now(),
    userResponses,
    questionStatuses,
    timeSpentPerQuestion,
    isSubmitted: false
  };
}

export async function generateCbtTestSession(config: CbtTestConfig): Promise<CbtTestSession> {
  const exam = config.exam === 'JEE Main' ? 'JEE_MAIN' : 'NEET';
  const subject = config.subject || 'All';
  const selectedChapters = config.selectedChapters || [];
  const { data, error } = await supabase.rpc('create_cbt_test_session', {
    p_title: config.title || `${config.exam} CBT Exam`,
    p_exam_source: exam,
    p_subject: subject,
    p_difficulty: config.difficulty || 'Medium',
    p_chapter_slugs: config.mode === 'full_syllabus' ? [] : selectedChapters,
    p_question_count: Math.max(1, config.questionCount || 20),
    p_duration_minutes: Math.max(1, config.durationMinutes || config.questionCount || 20),
    p_mode: config.mode || 'full_syllabus'
  });

  if (error) {
    console.error('[CBT Generator] Secure generation RPC failed:', error);
    throw new Error(`Could not generate CBT test: ${error.message}`);
  }

  return hydrateCbtTestSession(data, {
    title: config.title || `${config.exam} CBT Exam`,
    exam: config.exam,
    subject: config.subject || 'All',
    difficulty: config.difficulty || 'Medium',
    mode: config.mode || 'full_syllabus',
    durationMinutes: Math.max(1, config.durationMinutes || config.questionCount || 20)
  });
}

/**
 * Creates the database-defined balanced 60-question diagnostic. The live RPC
 * selects 15 questions from each NEET subject and returns answer-key-free data.
 */
export async function generateBaselineDiagnosticSession(): Promise<CbtTestSession> {
  return generateCbtTestSession({
    title: 'Zenneet Baseline Diagnostic · 60 Questions',
    exam: 'NEET',
    subject: 'All',
    selectedChapters: [],
    difficulty: 'Medium',
    questionCount: 60,
    durationMinutes: 75,
    mode: 'backlog_diagnostic'
  });
}

/** Creates a scheduled assessment through the live plan-owned RPC. */
export async function generateBacklogScheduledTestSession(taskId: string): Promise<CbtTestSession> {
  // Sunday tasks use a separate idempotent RPC that snapshots chapters which have
  // actually passed mastery. Other planned assessments use the existing endpoint.
  const isWeeklyCumulative = taskId.startsWith('weekly-test-');
  const { data, error } = isWeeklyCumulative
    ? await supabase.rpc('create_my_weekly_assessment', { p_task_id: taskId })
    : await supabase.rpc('create_backlog_scheduled_test_session', { p_task_id: taskId });
  if (error) throw new Error(`Could not start the scheduled assessment: ${error.message}`);
  if (data?.ready === false) throw new Error(data.reason || 'Your Sunday assessment is not ready yet. Complete and pass more chapter assessments first.');
  if (data?.alreadySubmitted) throw new Error('This Sunday assessment has already been submitted. Your results are saved in your test history.');
  const session = await hydrateCbtTestSession(data, {
    title: data?.title || 'Zenneet scheduled NEET assessment',
    exam: 'NEET',
    subject: 'All',
    difficulty: 'Medium',
    mode: data?.testPurpose || 'backlog_scheduled_test',
    durationMinutes: Number(data?.durationMinutes || 60)
  });
  return { ...session, backlogTaskId: String(data?.taskId || taskId), testPurpose: String(data?.testPurpose || 'backlog_scheduled_test') };
}

/**
 * Submit and score a test on the server. The correct answers and explanations are
 * returned only after the owned test session has been submitted successfully.
 */
export async function submitAndScoreCbtTest(
  session: CbtTestSession,
  userResponses: Record<string, string | null>,
  timeSpentPerQuestion: Record<string, number>,
  questionStatuses: Record<string, QuestionCBTStatus>
): Promise<CbtTestResult> {
  const { data, error } = await supabase.rpc('submit_and_score_exam', {
    p_test_id: session.id,
    p_user_responses: userResponses,
    p_question_statuses: questionStatuses,
    p_time_spent: timeSpentPerQuestion
  });

  if (error) {
    console.error('[CBT Scoring] Secure scoring RPC failed:', error);
    throw new Error(`Could not submit and score this test: ${error.message}`);
  }

  const serverEvaluations = new Map<string, any>(
    (Array.isArray(data?.evaluatedQuestions) ? data.evaluatedQuestions : [])
      .map((item: any) => [String(item.questionId), item])
  );
  const evaluations: CbtQuestionEvaluation[] = session.questions.map((question) => {
    const evaluation = serverEvaluations.get(question.id) || {};
    return {
      id: question.id,
      question_code: question.question_code,
      subject: question.subject,
      chapter_name: question.chapter_name,
      difficulty: question.difficulty,
      question_type: question.question_type || 'single',
      question_text: question.question_text,
      question_html: question.question_html,
      images: question.images,
      options: question.options,
      optionsHtml: question.optionsHtml,
      userResponse: evaluation.userAnswer ?? userResponses[question.id] ?? null,
      correctOption: evaluation.correctAnswer ?? '',
      isCorrect: Boolean(evaluation.isCorrect),
      isAttempted: Boolean(evaluation.isAttempted),
      marksAwarded: Number(evaluation.marksAwarded || 0),
      solution_text: evaluation.solutionText ?? null,
      solution_html: evaluation.solutionHtml ?? null,
      timeSpentSeconds: Number(evaluation.timeSpentSeconds ?? timeSpentPerQuestion[question.id] ?? 0)
    };
  });

  const subjectWise: CbtTestResult['subjectWise'] = {};
  const rawSubjectWise = data?.subjectWise && typeof data.subjectWise === 'object' ? data.subjectWise : {};
  for (const [subject, stats] of Object.entries(rawSubjectWise) as Array<[string, any]>) {
    subjectWise[subject] = {
      correct: Number(stats.correct || 0),
      incorrect: Number(stats.incorrect || 0),
      unattempted: Number(stats.unattempted || 0),
      score: Number(stats.score || 0),
      maxScore: Number(stats.maxScore || 0)
    };
  }

  const result: CbtTestResult = {
    totalScore: Number(data?.totalScore || 0),
    maxScore: Number(data?.maxScore || session.questions.length * 4),
    correctCount: Number(data?.correctCount || 0),
    incorrectCount: Number(data?.incorrectCount || 0),
    unattemptedCount: Number(data?.unattemptedCount || 0),
    accuracy: Number(data?.accuracy || 0),
    totalTimeSpentSeconds: Number(data?.totalTimeSpentSeconds || 0),
    evaluations,
    subjectWise
  };

  saveTestToHistory({
    ...session,
    completedAt: Date.now(),
    isSubmitted: true,
    userResponses,
    timeSpentPerQuestion,
    questionStatuses,
    result
  });
  return result;
}

/**
 * Save test to localStorage test history
 */
export function saveTestToHistory(session: CbtTestSession): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TEST_HISTORY);
    const list: CbtTestSession[] = raw ? JSON.parse(raw) : [];
    // remove existing session with same ID if any
    const filtered = list.filter((s) => s.id !== session.id);
    filtered.unshift(session);
    // keep max 50 recent tests
    localStorage.setItem(STORAGE_KEY_TEST_HISTORY, JSON.stringify(filtered.slice(0, 50)));
  } catch (err) {
    console.warn('Failed to save test history to localStorage:', err);
  }
}

/**
 * Get all past completed tests from localStorage
 */
export function getSavedTestHistory(): CbtTestSession[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TEST_HISTORY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.warn('Failed to read test history from localStorage:', err);
    return [];
  }
}
