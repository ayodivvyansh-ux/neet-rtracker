import { supabase } from '../lib/supabase';
import { getCurrentUserId } from './auth';

export interface StudentProfileRecord {
  id: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  isDiscoverable: boolean;
  targetExam: 'NEET' | 'JEE_MAIN';
  targetYear: number | null;
  targetScore: number | null;
  dailyStudyGoalMinutes: number;
  createdAt: string;
}

export interface ProfileSubjectStat {
  subject: string;
  attempts: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  accuracy: number;
}

export interface ProfileChapterStat {
  subject: string;
  chapterSlug: string;
  chapterName: string;
  attempts: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  accuracy: number;
}

export interface ProfileAnalytics {
  overview: {
    totalAnswered: number;
    correct: number;
    incorrect: number;
    unattempted: number;
    unknownKeys: number;
    accuracy: number;
    completedMockTests: number;
    bestMockScore: number;
    averageMockScore: number;
    averageMockAccuracy: number;
    totalCbtTimeSeconds: number;
    averageCbtQuestionSeconds: number;
    quizSessions: number;
    mistakesToReview: number;
    masteredMistakes: number;
  };
  subjects: ProfileSubjectStat[];
  chapters: ProfileChapterStat[];
  difficulty: Array<{ difficulty: string; attempts: number; correct: number; incorrect: number; accuracy: number }>;
  activity: {
    activeDaysLast30: number;
    answeredLast30: number;
    currentStreak: number;
    longestStreak: number;
    days: Array<{ date: string; attempts: number; dayLabel: string; isToday: boolean }>;
  };
  tests: Array<{
    testId: string;
    title: string;
    mode: string;
    subject: string | null;
    score: number;
    maxScore: number;
    accuracy: number;
    correct: number;
    incorrect: number;
    unattempted: number;
    completedAt: string;
  }>;
  improvement: {
    recentAccuracy: number;
    previousAccuracy: number;
    recentTests: number;
    previousTests: number;
    delta: number;
  };
  revision: {
    active: number;
    mastered: number;
    recordedWrongAnswers: number;
    reviews: number;
    correctReviews: number;
    incorrectReviews: number;
    reviewAccuracy: number;
  };
  hourlyActivity: Array<{ hour: number; attempts: number }>;
  analysis: {
    dataMaturity: 'starting' | 'building' | 'established';
    strongestSubject: { subject: string; accuracy: number; attempts: number } | null;
    focusSubject: { subject: string; accuracy: number; attempts: number } | null;
    strongestChapter: { subject: string; chapterName: string; accuracy: number; attempts: number } | null;
    focusChapter: { subject: string; chapterName: string; accuracy: number; attempts: number } | null;
    improvementLabel: string;
    sampleNote: string;
  };
}

async function ensureAuthenticated(): Promise<void> {
  const userId = await getCurrentUserId();
  if (!userId || userId === 'local-user') {
    throw new Error('Sign in to load your account profile and performance analysis.');
  }
}

export async function fetchStudentProfile(): Promise<StudentProfileRecord> {
  await ensureAuthenticated();
  const { data, error } = await supabase.rpc('get_my_student_profile');
  if (error) throw new Error(`Could not load your profile: ${error.message}`);
  return data as StudentProfileRecord;
}

export async function saveStudentProfile(input: {
  username: string;
  displayName: string;
  bio: string;
  targetExam: 'NEET' | 'JEE_MAIN';
  targetYear: number | null;
  targetScore: number | null;
  dailyStudyGoalMinutes: number;
}): Promise<StudentProfileRecord> {
  await ensureAuthenticated();
  const { data, error } = await supabase.rpc('save_my_student_profile', {
    p_username: input.username,
    p_display_name: input.displayName,
    p_bio: input.bio,
    p_target_exam: input.targetExam,
    p_target_year: input.targetYear,
    p_target_score: input.targetScore,
    p_daily_study_goal_minutes: input.dailyStudyGoalMinutes
  });
  if (error) throw new Error(`Could not save your profile: ${error.message}`);
  return data as StudentProfileRecord;
}

export async function fetchStudentProfileAnalytics(): Promise<ProfileAnalytics> {
  await ensureAuthenticated();
  const { data, error } = await supabase.rpc('get_student_profile_analytics');
  if (error) throw new Error(`Could not load your performance analysis: ${error.message}`);
  return data as ProfileAnalytics;
}
