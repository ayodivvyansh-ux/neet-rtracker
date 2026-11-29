/**
 * Database-backed community, friendships, challenges and student insights.
 * Social records are only read/written through SECURITY DEFINER RPCs; the
 * underlying tables remain unavailable to direct browser queries.
 */
import { supabase } from '../lib/supabase';
import { getCurrentUserId } from './auth';
import type { CbtActiveQuestion, CbtTestSession, QuestionCBTStatus } from '../types';
import { mergeQuestionImages } from './questionBankService';
import { resolveQuestionImage } from './imageService';

export interface StudyRoom {
  id: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  membersCount: number;
  isJoined: boolean;
  createdAt: string;
}

export interface SharedQuestionPayload {
  id: string;
  question_code: string;
  exam_source: string;
  subject: string;
  chapter_name: string;
  chapter_slug: string;
  year?: number | null;
  difficulty: string;
  question_type: string;
  answer_format?: string | null;
  question_text: string;
  question_html?: string | null;
  images?: any[];
  visual_assets?: any[];
  options: Record<string, string>;
}

export interface StudyRoomMessage {
  id: string;
  roomId: string;
  userId: string;
  senderName: string;
  username: string;
  text: string;
  messageType: 'text' | 'question';
  questionPayload: SharedQuestionPayload | null;
  createdAt: string;
}

export interface StudentProfileHit {
  id: string;
  username: string;
  displayName: string;
  friendshipId?: string;
}

export interface FriendRequest {
  requestId: string;
  id: string;
  username: string;
  displayName: string;
  createdAt: string;
}

export interface SocialOverview {
  friends: StudentProfileHit[];
  incomingRequests: FriendRequest[];
  outgoingRequests: FriendRequest[];
}

export interface StudyChallenge {
  id: string;
  title: string;
  status: 'pending' | 'accepted' | 'declined' | 'completed';
  examSource: 'NEET' | 'JEE_MAIN';
  subject: string;
  chapterSlug: string;
  chapterName: string;
  difficulty: string;
  questionCount: number;
  durationMinutes: number;
  createdAt: string;
  isIncoming: boolean;
  creatorId: string;
  opponentId: string;
  creatorName: string;
  opponentName: string;
  myAttemptStatus: 'active' | 'completed' | null;
  opponentAttemptStatus: 'active' | 'completed' | null;
  myScore: number | null;
  opponentScore: number | null;
  myCorrect: number | null;
  opponentCorrect: number | null;
  winnerId: string | null;
  winnerName: string | null;
}

export interface InsightTopic {
  subject: string;
  chapterSlug: string;
  chapterName: string;
  questionCount: number;
  allYearQuestionCount: number;
  weightagePercent: number;
  yearlyFrequency: Record<string, number>;
  attempts: number;
  correctCount: number;
  incorrectCount: number;
  unattemptedCount: number;
  accuracy: number;
}

export interface InsightSubject {
  subject: string;
  topicCount: number;
  questionCount: number;
  attempts: number;
  correctCount: number;
  incorrectCount: number;
  accuracy: number;
}

export interface StudentInsights {
  examSource: 'NEET' | 'JEE_MAIN';
  selectedYear: number | null;
  years: number[];
  totalQuestionCount: number;
  topicCount: number;
  topics: InsightTopic[];
  subjects: InsightSubject[];
  activity: {
    activeDays: number;
    totalAttempts: number;
    days: Array<{ date: string; attempts: number; dayLabel: string }>;
  };
}

async function ensureSocialSession(): Promise<void> {
  const userId = await getCurrentUserId();
  if (!userId || userId === 'local-user') {
    throw new Error('Connect to Supabase and refresh the app to use community features.');
  }
}

function rpcError(prefix: string, error: { message?: string } | null): never {
  throw new Error(`${prefix}: ${error?.message || 'Unknown server error'}`);
}

export async function fetchStudyRooms(): Promise<StudyRoom[]> {
  await ensureSocialSession();
  const { data, error } = await supabase.rpc('get_study_rooms');
  if (error) rpcError('Could not load study rooms', error);
  return (Array.isArray(data) ? data : []).map((room: any) => ({
    id: String(room.id),
    slug: String(room.slug || ''),
    name: String(room.name || 'Study Room'),
    category: String(room.category || 'General'),
    description: String(room.description || ''),
    membersCount: Number(room.membersCount || 0),
    isJoined: Boolean(room.isJoined),
    createdAt: String(room.createdAt || '')
  }));
}

export async function joinStudyRoom(roomId: string): Promise<void> {
  await ensureSocialSession();
  const { error } = await supabase.rpc('join_study_room', { p_room_id: roomId });
  if (error) rpcError('Could not join this room', error);
}

export async function fetchStudyRoomMessages(roomId: string): Promise<StudyRoomMessage[]> {
  await ensureSocialSession();
  const { data, error } = await supabase.rpc('get_study_room_messages', {
    p_room_id: roomId,
    p_limit: 100
  });
  if (error) rpcError('Could not load room messages', error);
  return (Array.isArray(data) ? data : []).map((message: any) => ({
    id: String(message.id),
    roomId: String(message.roomId),
    userId: String(message.userId),
    senderName: String(message.senderName || 'Student'),
    username: String(message.username || 'student'),
    text: String(message.text || ''),
    messageType: message.messageType === 'question' ? 'question' : 'text',
    questionPayload: message.questionPayload && typeof message.questionPayload === 'object' ? message.questionPayload as SharedQuestionPayload : null,
    createdAt: String(message.createdAt || '')
  }));
}

export async function sendStudyRoomMessage(roomId: string, message: string): Promise<StudyRoomMessage> {
  await ensureSocialSession();
  const { data, error } = await supabase.rpc('send_study_room_message', {
    p_room_id: roomId,
    p_message: message
  });
  if (error) rpcError('Could not send message', error);
  return {
    id: String(data.id), roomId: String(data.roomId), userId: String(data.userId),
    senderName: String(data.senderName || 'Student'), username: String(data.username || 'student'),
    text: String(data.text || ''), messageType: 'text', questionPayload: null, createdAt: String(data.createdAt || '')
  };
}

export async function shareQuestionToStudyRoom(roomId: string, questionId: string, caption = ''): Promise<StudyRoomMessage> {
  await ensureSocialSession();
  const { data, error } = await supabase.rpc('share_question_to_study_room', {
    p_room_id: roomId,
    p_question_id: questionId,
    p_caption: caption.trim() || null
  });
  if (error) rpcError('Could not share this question', error);
  return {
    id: String(data.id), roomId: String(data.roomId), userId: String(data.userId),
    senderName: String(data.senderName || 'Student'), username: String(data.username || 'student'),
    text: String(data.text || 'Shared a question'), messageType: 'question',
    questionPayload: data.questionPayload as SharedQuestionPayload, createdAt: String(data.createdAt || '')
  };
}

export async function createStudyRoom(input: { name: string; category: string; description?: string }): Promise<string> {
  await ensureSocialSession();
  const { data, error } = await supabase.rpc('create_study_room', {
    p_name: input.name,
    p_category: input.category,
    p_description: input.description || ''
  });
  if (error) rpcError('Could not create study room', error);
  return String(data?.roomId || '');
}

export interface MySocialProfile {
  id: string;
  username: string;
  displayName: string;
  isDiscoverable: boolean;
}

export async function fetchMySocialProfile(): Promise<MySocialProfile> {
  await ensureSocialSession();
  const { data, error } = await supabase.rpc('get_my_social_profile');
  if (error) rpcError('Could not load your study profile', error);
  return {
    id: String(data?.id || ''),
    username: String(data?.username || ''),
    displayName: String(data?.displayName || 'Student'),
    isDiscoverable: Boolean(data?.isDiscoverable)
  };
}

export async function saveMySocialProfile(input: { username: string; displayName: string; isDiscoverable: boolean }): Promise<MySocialProfile> {
  await ensureSocialSession();
  const { data, error } = await supabase.rpc('save_my_social_profile', {
    p_username: input.username,
    p_display_name: input.displayName,
    p_is_discoverable: input.isDiscoverable
  });
  if (error) rpcError('Could not save your study profile', error);
  return {
    id: String(data?.id || ''),
    username: String(data?.username || input.username),
    displayName: String(data?.displayName || input.displayName),
    isDiscoverable: Boolean(data?.isDiscoverable)
  };
}

export async function fetchSocialOverview(): Promise<SocialOverview> {
  await ensureSocialSession();
  const { data, error } = await supabase.rpc('get_social_overview');
  if (error) rpcError('Could not load your study partners', error);
  const parseProfiles = (rows: any[] = []) => rows.map((row: any) => ({
    id: String(row.id), username: String(row.username || ''),
    displayName: String(row.displayName || row.display_name || 'Student'),
    friendshipId: row.friendshipId ? String(row.friendshipId) : undefined
  }));
  const parseRequests = (rows: any[] = []) => rows.map((row: any) => ({
    requestId: String(row.requestId), id: String(row.id), username: String(row.username || ''),
    displayName: String(row.displayName || 'Student'), createdAt: String(row.createdAt || '')
  }));
  return {
    friends: parseProfiles(data?.friends || []),
    incomingRequests: parseRequests(data?.incomingRequests || []),
    outgoingRequests: parseRequests(data?.outgoingRequests || [])
  };
}

export async function searchStudents(query: string): Promise<StudentProfileHit[]> {
  await ensureSocialSession();
  const { data, error } = await supabase.rpc('search_students', { p_query: query });
  if (error) rpcError('Could not search students', error);
  return (Array.isArray(data) ? data : []).map((row: any) => ({
    id: String(row.id), username: String(row.username || ''), displayName: String(row.displayName || 'Student')
  }));
}

export async function sendFriendRequest(targetUserId: string): Promise<{ status: string; message: string }> {
  await ensureSocialSession();
  const { data, error } = await supabase.rpc('send_friend_request', { p_target_user_id: targetUserId });
  if (error) rpcError('Could not send friend request', error);
  return { status: String(data?.status || 'pending'), message: String(data?.message || 'Request updated') };
}

export async function respondToFriendRequest(requestId: string, accept: boolean): Promise<void> {
  await ensureSocialSession();
  const { error } = await supabase.rpc('respond_to_friend_request', {
    p_request_id: requestId,
    p_accept: accept
  });
  if (error) rpcError('Could not update friend request', error);
}

export async function fetchStudyChallenges(): Promise<StudyChallenge[]> {
  await ensureSocialSession();
  const { data, error } = await supabase.rpc('get_study_challenges');
  if (error) rpcError('Could not load challenges', error);
  return (Array.isArray(data) ? data : []).map((row: any) => ({
    id: String(row.id), title: String(row.title || 'Chapter Duel'), status: row.status,
    examSource: row.examSource === 'JEE_MAIN' ? 'JEE_MAIN' : 'NEET',
    subject: String(row.subject || ''), chapterSlug: String(row.chapterSlug || ''),
    chapterName: String(row.chapterName || ''), difficulty: String(row.difficulty || 'ALL'),
    questionCount: Number(row.questionCount || 0), durationMinutes: Number(row.durationMinutes || 0),
    createdAt: String(row.createdAt || ''), isIncoming: Boolean(row.isIncoming),
    creatorId: String(row.creatorId), opponentId: String(row.opponentId),
    creatorName: String(row.creatorName || 'Student'), opponentName: String(row.opponentName || 'Student'),
    myAttemptStatus: row.myAttemptStatus || null, opponentAttemptStatus: row.opponentAttemptStatus || null,
    myScore: row.myScore == null ? null : Number(row.myScore),
    opponentScore: row.opponentScore == null ? null : Number(row.opponentScore),
    myCorrect: row.myCorrect == null ? null : Number(row.myCorrect),
    opponentCorrect: row.opponentCorrect == null ? null : Number(row.opponentCorrect),
    winnerId: row.winnerId || null, winnerName: row.winnerName || null
  }));
}

export async function createStudyChallenge(input: {
  opponentId: string; examSource: 'NEET' | 'JEE_MAIN'; subject: string;
  chapterSlug: string; difficulty: string; questionCount: number; durationMinutes: number;
  title?: string;
}): Promise<void> {
  await ensureSocialSession();
  const { error } = await supabase.rpc('create_study_challenge', {
    p_opponent_id: input.opponentId,
    p_exam_source: input.examSource,
    p_subject: input.subject,
    p_chapter_slug: input.chapterSlug,
    p_difficulty: input.difficulty,
    p_question_count: input.questionCount,
    p_duration_minutes: input.durationMinutes,
    p_title: input.title || null
  });
  if (error) rpcError('Could not create duel', error);
}

export async function respondToStudyChallenge(challengeId: string, accept: boolean): Promise<void> {
  await ensureSocialSession();
  const { error } = await supabase.rpc('respond_to_study_challenge', {
    p_challenge_id: challengeId,
    p_accept: accept
  });
  if (error) rpcError('Could not respond to challenge', error);
}

export async function startStudyChallenge(challengeId: string): Promise<CbtTestSession> {
  await ensureSocialSession();
  const { data, error } = await supabase.rpc('start_study_challenge', { p_challenge_id: challengeId });
  if (error) rpcError('Could not start challenge', error);
  if (!data?.id || !Array.isArray(data.questions) || data.questions.length === 0) {
    throw new Error('The challenge did not return a valid question set.');
  }

  const questions: CbtActiveQuestion[] = data.questions.map((row: any) => {
    const options = row.options && typeof row.options === 'object' ? row.options : {};
    const optionsHtml = row.optionsHtml && typeof row.optionsHtml === 'object' ? row.optionsHtml : {};
    return {
      id: String(row.id),
      question_code: String(row.question_code || ''),
      exam_source: String(row.exam_source || data.exam),
      subject: String(row.subject || data.subject).toUpperCase(),
      chapter_name: String(row.chapter_name || 'Chapter'),
      chapter_slug: String(row.chapter_slug || ''),
      year: row.year == null ? null : Number(row.year),
      paper_slug: row.paper_slug || null,
      difficulty: String(row.difficulty || 'Medium') as CbtActiveQuestion['difficulty'],
      question_type: String(row.question_type || 'single'),
      question_text: String(row.question_text || ''),
      question_html: row.question_html || null,
      images: mergeQuestionImages(row),
      options: { A: '', B: '', C: '', D: '', ...Object.fromEntries(Object.entries(options).map(([k, v]) => [k, String(v ?? '')])) },
      optionsHtml: Object.fromEntries(Object.entries(optionsHtml).map(([k, v]) => [k, v == null ? null : String(v)]))
    };
  });

  // Resolve private Storage images the same way as the regular CBT generator.
  await Promise.all(questions.slice(0, 6).flatMap((question) =>
    (question.images || []).map(async (image: any) => {
      if (!image.storage_path || image.is_available === false) return;
      try {
        const resolved = await resolveQuestionImage(image, question.question_code);
        if (resolved.url) image.url = resolved.url;
      } catch {
        // The question renderer displays its normal fallback for unavailable assets.
      }
    })
  ));

  const userResponses: Record<string, string | null> = {};
  const questionStatuses: Record<string, QuestionCBTStatus> = {};
  const timeSpentPerQuestion: Record<string, number> = {};
  questions.forEach((question, index) => {
    userResponses[question.id] = null;
    questionStatuses[question.id] = index === 0 ? 'NOT_ANSWERED' : 'NOT_VISITED';
    timeSpentPerQuestion[question.id] = 0;
  });

  return {
    id: String(data.id), title: String(data.title || 'Study Duel'),
    exam: String(data.exam || 'NEET'), subject: String(data.subject || 'All'),
    difficulty: String(data.difficulty || 'ALL'), mode: 'custom', questions,
    durationMinutes: Number(data.durationMinutes || questions.length),
    startedAt: Number(data.startedAt || Date.now()), userResponses,
    questionStatuses, timeSpentPerQuestion, isSubmitted: false
  };
}

export async function fetchStudentInsights(
  examSource: 'NEET' | 'JEE_MAIN',
  year: number | null
): Promise<StudentInsights> {
  await ensureSocialSession();
  const { data, error } = await supabase.rpc('get_student_insights', {
    p_exam_source: examSource,
    p_year: year
  });
  if (error) rpcError('Could not load student insights', error);
  return {
    examSource: data.examSource === 'JEE_MAIN' ? 'JEE_MAIN' : 'NEET',
    selectedYear: data.selectedYear == null ? null : Number(data.selectedYear),
    years: Array.isArray(data.years) ? data.years.map(Number) : [],
    totalQuestionCount: Number(data.totalQuestionCount || 0),
    topicCount: Number(data.topicCount || 0),
    topics: (Array.isArray(data.topics) ? data.topics : []).map((row: any) => ({
      subject: String(row.subject || ''), chapterSlug: String(row.chapterSlug || ''),
      chapterName: String(row.chapterName || ''), questionCount: Number(row.questionCount || 0),
      allYearQuestionCount: Number(row.allYearQuestionCount || 0),
      weightagePercent: Number(row.weightagePercent || 0),
      yearlyFrequency: row.yearlyFrequency && typeof row.yearlyFrequency === 'object'
        ? Object.fromEntries(Object.entries(row.yearlyFrequency).map(([k, v]) => [k, Number(v)])) : {},
      attempts: Number(row.attempts || 0), correctCount: Number(row.correctCount || 0),
      incorrectCount: Number(row.incorrectCount || 0), unattemptedCount: Number(row.unattemptedCount || 0),
      accuracy: Number(row.accuracy || 0)
    })),
    subjects: (Array.isArray(data.subjects) ? data.subjects : []).map((row: any) => ({
      subject: String(row.subject || ''), topicCount: Number(row.topicCount || 0),
      questionCount: Number(row.questionCount || 0), attempts: Number(row.attempts || 0),
      correctCount: Number(row.correctCount || 0), incorrectCount: Number(row.incorrectCount || 0),
      accuracy: Number(row.accuracy || 0)
    })),
    activity: {
      activeDays: Number(data.activity?.activeDays || 0),
      totalAttempts: Number(data.activity?.totalAttempts || 0),
      days: (Array.isArray(data.activity?.days) ? data.activity.days : []).map((day: any) => ({
        date: String(day.date || ''), attempts: Number(day.attempts || 0), dayLabel: String(day.dayLabel || '')
      }))
    }
  };
}
