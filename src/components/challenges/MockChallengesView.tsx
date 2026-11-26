/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle, ArrowLeftRight, Check, ChevronDown, Clock3, Loader2,
  Plus, RefreshCw, Search, ShieldCheck, Swords, Trophy, UserPlus, Users, X
} from 'lucide-react';
import type { CbtTestSession } from '../../types';
import {
  createStudyChallenge, fetchSocialOverview, fetchStudyChallenges,
  respondToFriendRequest, respondToStudyChallenge, searchStudents,
  sendFriendRequest, startStudyChallenge, fetchMySocialProfile, saveMySocialProfile
} from '../../services/socialService';
import type { FriendRequest, MySocialProfile, SocialOverview, StudyChallenge, StudentProfileHit } from '../../services/socialService';
import { fetchChapterPracticeCatalog } from '../../services/chapterQuizService';
import type { ChapterPracticeCatalogItem, QuizExamSource, QuizSubject } from '../../services/chapterQuizService';

interface MockChallengesViewProps {
  onStartChallengeTest: (session: CbtTestSession) => void;
}

const SUBJECTS: Array<{ value: QuizSubject; label: string }> = [
  { value: 'PHYSICS', label: 'Physics' },
  { value: 'CHEMISTRY', label: 'Chemistry' },
  { value: 'BOTANY', label: 'Botany' },
  { value: 'ZOOLOGY', label: 'Zoology' }
];
const DIFFICULTIES = ['ALL', 'EASY', 'MEDIUM', 'HARD'];

function prettyStatus(status: StudyChallenge['status']): string {
  return status === 'pending' ? 'Pending' : status === 'accepted' ? 'In progress' : status === 'completed' ? 'Completed' : 'Declined';
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export const MockChallengesView: React.FC<MockChallengesViewProps> = ({ onStartChallengeTest }) => {
  const [myProfile, setMyProfile] = useState<MySocialProfile | null>(null);
  const [profileUsername, setProfileUsername] = useState('');
  const [profileDisplayName, setProfileDisplayName] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [overview, setOverview] = useState<SocialOverview>({ friends: [], incomingRequests: [], outgoingRequests: [] });
  const [challenges, setChallenges] = useState<StudyChallenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [showFriendModal, setShowFriendModal] = useState(false);
  const [showChallengeModal, setShowChallengeModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<StudentProfileHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState('');
  const [examSource, setExamSource] = useState<QuizExamSource>('NEET');
  const [subject, setSubject] = useState<QuizSubject>('PHYSICS');
  const [chapters, setChapters] = useState<ChapterPracticeCatalogItem[]>([]);
  const [chapterSlug, setChapterSlug] = useState('');
  const [difficulty, setDifficulty] = useState('ALL');
  const [questionCount, setQuestionCount] = useState(10);
  const [duration, setDuration] = useState(20);
  const [opponentId, setOpponentId] = useState('');
  const [challengeTitle, setChallengeTitle] = useState('');
  const [loadingChapters, setLoadingChapters] = useState(false);
  const [creatingChallenge, setCreatingChallenge] = useState(false);

  const loadData = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      const profile = await fetchMySocialProfile();
      setMyProfile(profile);
      if (!profile.isDiscoverable) {
        setOverview({ friends: [], incomingRequests: [], outgoingRequests: [] });
        setChallenges([]);
        setProfileUsername(profile.username.length <= 24 ? profile.username : '');
        setProfileDisplayName(profile.displayName || '');
        return;
      }
      const [social, duelRows] = await Promise.all([fetchSocialOverview(), fetchStudyChallenges()]);
      setOverview(social);
      setChallenges(duelRows);
      setOpponentId((current) => current || social.friends[0]?.id || '');
    } catch (err) {
      setError(errorText(err));
      setOverview({ friends: [], incomingRequests: [], outgoingRequests: [] });
      setChallenges([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  useEffect(() => {
    let cancelled = false;
    setLoadingChapters(true);
    setChapterSlug('');
    fetchChapterPracticeCatalog(examSource, subject)
      .then((rows) => {
        if (cancelled) return;
        setChapters(rows);
        setChapterSlug(rows[0]?.chapter_slug || '');
      })
      .catch((err) => {
        if (!cancelled) {
          setChapters([]);
          setError(errorText(err));
        }
      })
      .finally(() => { if (!cancelled) setLoadingChapters(false); });
    return () => { cancelled = true; };
  }, [examSource, subject]);

  const availableSubjects = useMemo(
    () => examSource === 'JEE_MAIN' ? SUBJECTS.filter((item) => item.value === 'PHYSICS' || item.value === 'CHEMISTRY') : SUBJECTS,
    [examSource]
  );

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    setError('');
    try {
      const saved = await saveMySocialProfile({
        username: profileUsername.trim().toLowerCase(),
        displayName: profileDisplayName.trim(),
        isDiscoverable: true
      });
      setMyProfile(saved);
      if (saved.isDiscoverable) await loadData(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSearch = async (event: React.FormEvent) => {
    event.preventDefault();
    if (searchQuery.trim().length < 3) {
      setSearchMessage('Enter at least three characters to search.');
      return;
    }
    setSearching(true);
    setSearchMessage('');
    try {
      const rows = await searchStudents(searchQuery.trim());
      setSearchResults(rows);
      setSearchMessage(rows.length ? `${rows.length} matching student${rows.length === 1 ? '' : 's'} found.` : 'No students with discoverable study profiles matched that search.');
    } catch (err) {
      setSearchResults([]);
      setSearchMessage(errorText(err));
    } finally {
      setSearching(false);
    }
  };

  const handleSendRequest = async (student: StudentProfileHit) => {
    setBusyId(student.id);
    try {
      const result = await sendFriendRequest(student.id);
      setSearchMessage(result.message);
      await loadData(true);
    } catch (err) { setSearchMessage(errorText(err)); }
    finally { setBusyId(null); }
  };

  const handleFriendResponse = async (request: FriendRequest, accept: boolean) => {
    setBusyId(request.requestId);
    setError('');
    try {
      await respondToFriendRequest(request.requestId, accept);
      await loadData(true);
    } catch (err) { setError(errorText(err)); }
    finally { setBusyId(null); }
  };

  const handleChallengeResponse = async (challenge: StudyChallenge, accept: boolean) => {
    setBusyId(challenge.id);
    setError('');
    try {
      await respondToStudyChallenge(challenge.id, accept);
      await loadData(true);
    } catch (err) { setError(errorText(err)); }
    finally { setBusyId(null); }
  };

  const handleCreateChallenge = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!opponentId || !chapterSlug || creatingChallenge) return;
    setCreatingChallenge(true);
    setError('');
    try {
      const chapter = chapters.find((row) => row.chapter_slug === chapterSlug);
      await createStudyChallenge({
        opponentId, examSource, subject, chapterSlug, difficulty,
        questionCount: Math.max(1, Math.min(50, questionCount)),
        durationMinutes: Math.max(1, Math.min(180, duration)),
        title: challengeTitle.trim() || `${chapter?.chapter_name || 'Chapter'} Duel`
      });
      setShowChallengeModal(false);
      setChallengeTitle('');
      await loadData(true);
    } catch (err) { setError(errorText(err)); }
    finally { setCreatingChallenge(false); }
  };

  const handleStartChallenge = async (challenge: StudyChallenge) => {
    setBusyId(challenge.id);
    setError('');
    try {
      const session = await startStudyChallenge(challenge.id);
      onStartChallengeTest(session);
    } catch (err) { setError(errorText(err)); }
    finally { setBusyId(null); }
  };

  const pendingCount = challenges.filter((item) => item.status === 'pending').length;
  const activeCount = challenges.filter((item) => item.status === 'accepted').length;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-7 font-sans sm:px-6 lg:px-8">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <span className="inline-flex rounded-full bg-lime-100 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-lime-800">Study community</span>
          <h1 className="mt-3 font-editorial-serif text-2xl font-bold text-slate-950 sm:text-3xl">Study partners & duels</h1>
          <p className="mt-1 text-sm text-slate-500">Connect with students who opt in and compete on the same question set.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {myProfile?.isDiscoverable && <>
            <button onClick={() => setShowFriendModal(true)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50"><UserPlus className="h-4 w-4" /> Add study partner</button>
            <button onClick={() => { setShowChallengeModal(true); }} disabled={overview.friends.length === 0} title={overview.friends.length === 0 ? 'Connect with a study partner first' : undefined} className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"><Swords className="h-4 w-4 text-lime-300" /> Create duel</button>
          </>}
          <button onClick={() => void loadData(true)} disabled={refreshing} aria-label="Refresh" className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-500 hover:bg-slate-50"><RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /></button>
        </div>
      </header>

      {error && <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><div><p className="font-bold">Could not complete that action</p><p className="mt-0.5">{error}</p></div></div>}

      {myProfile && !myProfile.isDiscoverable ? (
        <section className="mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-lime-100 text-lime-800"><ShieldCheck className="h-6 w-6" /></div>
          <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-lime-700">Your student identity</span>
          <h2 className="mt-2 text-xl font-bold text-slate-950">Set up your study profile</h2>
          <p className="mt-2 text-sm leading-6 text-slate-500">Choose a username and display name so classmates can find you. Only students who explicitly opt in appear in search. Existing anonymous test sessions and placeholder profiles stay hidden.</p>
          <form onSubmit={handleSaveProfile} className="mt-6 space-y-4">
            <div><label className="mb-1.5 block text-xs font-semibold text-slate-700">Display name</label><input value={profileDisplayName} onChange={(event) => setProfileDisplayName(event.target.value)} minLength={2} maxLength={40} required placeholder="How classmates will see you" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs outline-none focus:border-lime-400" /></div>
            <div><label className="mb-1.5 block text-xs font-semibold text-slate-700">Username</label><div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 px-3.5"><span className="text-xs text-slate-400">@</span><input value={profileUsername} onChange={(event) => setProfileUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24))} minLength={3} maxLength={24} pattern="[a-z0-9_]{3,24}" required placeholder="e.g. physics_ninja" className="w-full bg-transparent px-2 py-3 text-xs outline-none" /></div><p className="mt-1 text-[10px] text-slate-400">3–24 characters · lowercase letters, numbers, underscores</p></div>
            <p className="rounded-xl border border-lime-100 bg-lime-50/60 p-3 text-[10px] leading-5 text-lime-900">Saving this form opts your profile into student search. Only your display name and username are shared; email and private study data are never shown.</p>
            <button type="submit" disabled={savingProfile || !profileUsername.trim() || profileDisplayName.trim().length < 2} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-3 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50">{savingProfile ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4 text-lime-300" />} Save & enable study partners</button>
          </form>
        </section>
      ) : (
        <>
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-2 text-xs font-semibold text-slate-500"><Users className="h-4 w-4" /> Study partners</div><div className="mt-2 text-3xl font-bold tabular-nums text-slate-950">{overview.friends.length}</div><p className="mt-1 text-[11px] text-slate-400">Accepted connections</p></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-2 text-xs font-semibold text-slate-500"><Clock3 className="h-4 w-4" /> Pending invitations</div><div className="mt-2 text-3xl font-bold tabular-nums text-slate-950">{pendingCount + overview.incomingRequests.length}</div><p className="mt-1 text-[11px] text-slate-400">Awaiting a response</p></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-2 text-xs font-semibold text-slate-500"><Swords className="h-4 w-4" /> Active duels</div><div className="mt-2 text-3xl font-bold tabular-nums text-slate-950">{activeCount}</div><p className="mt-1 text-[11px] text-slate-400">Accepted challenges</p></div>
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,0.8fr)]">
            <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6"><div><h2 className="text-sm font-bold text-slate-950">Your duels</h2><p className="mt-1 text-xs text-slate-500">Shared question sets · verified results</p></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600">{challenges.length} total</span></div>
              <div className="space-y-3 p-4 sm:p-5">
                {loading ? <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400"><Loader2 className="h-4 w-4 animate-spin" /> Loading your duels</div> : challenges.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-200 px-5 py-12 text-center"><Trophy className="mx-auto h-7 w-7 text-slate-300" /><h3 className="mt-3 text-sm font-bold text-slate-800">No duels yet</h3><p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-slate-500">Connect with another registered student to send your first chapter challenge. This list will only show real invitations and results.</p></div> : challenges.map((challenge) => {
                  const otherName = challenge.isIncoming ? challenge.creatorName : challenge.opponentName;
                  const myFinished = challenge.myAttemptStatus === 'completed';
                  const canStart = challenge.status === 'accepted' && !myFinished;
                  return <article key={challenge.id} className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider ${challenge.status === 'completed' ? 'bg-emerald-100 text-emerald-800' : challenge.status === 'accepted' ? 'bg-lime-100 text-lime-800' : challenge.status === 'pending' ? 'bg-amber-100 text-amber-800' : 'bg-slate-200 text-slate-600'}`}>{prettyStatus(challenge.status)}</span><span className="text-[10px] text-slate-400">{challenge.examSource === 'JEE_MAIN' ? 'JEE Main' : 'NEET'} · {challenge.questionCount} questions · {challenge.durationMinutes} min</span></div><h3 className="mt-2 truncate text-sm font-bold text-slate-950">{challenge.title}</h3><p className="mt-1 text-xs text-slate-500">{challenge.chapterName} <span className="px-1 text-slate-300">·</span> {challenge.subject}</p><p className="mt-1 text-[10px] text-slate-400">{challenge.isIncoming ? `Invited by ${otherName}` : `Sent to ${otherName}`}</p></div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {challenge.status === 'pending' && challenge.isIncoming ? <><button onClick={() => void handleChallengeResponse(challenge, false)} disabled={busyId === challenge.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-600 hover:bg-slate-100">Decline</button><button onClick={() => void handleChallengeResponse(challenge, true)} disabled={busyId === challenge.id} className="rounded-lg bg-slate-950 px-3 py-2 text-[11px] font-bold text-white hover:bg-slate-800">Accept</button></> : null}
                        {canStart && <button onClick={() => void handleStartChallenge(challenge)} disabled={busyId === challenge.id} className="inline-flex items-center gap-2 rounded-lg bg-lime-400 px-3.5 py-2 text-[11px] font-bold text-slate-950 hover:bg-lime-300">{busyId === challenge.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Swords className="h-3.5 w-3.5" />}{challenge.myAttemptStatus === 'active' ? 'Continue duel' : 'Start duel'}</button>}
                        {challenge.status === 'accepted' && myFinished && challenge.opponentAttemptStatus !== 'completed' && <span className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[10px] font-semibold text-slate-500">Waiting for opponent</span>}
                      </div>
                    </div>
                    {challenge.status === 'completed' && <div className="mt-4 flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-white p-3"><div><p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Your score</p><p className="mt-0.5 text-lg font-bold tabular-nums text-slate-950">{challenge.myScore ?? '—'}</p></div><ArrowLeftRight className="h-4 w-4 text-slate-300" /><div><p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Opponent</p><p className="mt-0.5 text-lg font-bold tabular-nums text-slate-950">{challenge.opponentScore ?? '—'}</p></div><div className="ml-auto flex items-center gap-1.5 text-xs font-bold text-emerald-700"><Trophy className="h-4 w-4" /> {challenge.winnerName || 'Completed'}</div></div>}
                    {challenge.status === 'accepted' && (challenge.myAttemptStatus === 'completed' || challenge.opponentAttemptStatus === 'completed') && <p className="mt-3 text-[10px] text-slate-500">{challenge.myAttemptStatus === 'completed' ? 'Your attempt is submitted.' : 'Your opponent has submitted their attempt.'} Duel results appear after both students finish.</p>}
                  </article>;
                })}
              </div>
            </section>

            <aside className="space-y-5">
              <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><div className="flex items-center justify-between"><div><h2 className="text-sm font-bold text-slate-950">Friend requests</h2><p className="mt-1 text-xs text-slate-500">Only real registered students</p></div><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-600">{overview.incomingRequests.length}</span></div>
                {overview.incomingRequests.length === 0 ? <p className="mt-5 rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-400">No incoming requests.</p> : <div className="mt-4 space-y-2">{overview.incomingRequests.map((request) => <div key={request.requestId} className="rounded-xl border border-slate-100 p-3"><p className="text-xs font-bold text-slate-900">{request.displayName}</p><p className="text-[10px] text-slate-400">@{request.username}</p><div className="mt-2 flex gap-2"><button onClick={() => void handleFriendResponse(request, false)} disabled={busyId === request.requestId} className="flex-1 rounded-lg border border-slate-200 px-2 py-1.5 text-[10px] font-bold text-slate-600">Decline</button><button onClick={() => void handleFriendResponse(request, true)} disabled={busyId === request.requestId} className="flex-1 rounded-lg bg-lime-400 px-2 py-1.5 text-[10px] font-bold text-slate-950">Accept</button></div></div>)}</div>}
              </section>
              <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><div className="flex items-center justify-between"><div><h2 className="text-sm font-bold text-slate-950">Study partners</h2><p className="mt-1 text-xs text-slate-500">Your accepted connections</p></div><Users className="h-4 w-4 text-slate-400" /></div>
                {overview.friends.length === 0 ? <div className="mt-5 rounded-xl border border-dashed border-slate-200 px-3 py-6 text-center"><Users className="mx-auto h-5 w-5 text-slate-300" /><p className="mt-2 text-xs font-semibold text-slate-700">No study partners yet</p><p className="mt-1 text-[10px] text-slate-400">Search by their Zenneet username.</p><button onClick={() => setShowFriendModal(true)} className="mt-3 text-[11px] font-bold text-lime-700 hover:text-lime-800">Find students</button></div> : <div className="mt-4 space-y-2">{overview.friends.map((friend) => <div key={friend.id} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3"><div className="flex h-9 w-9 items-center justify-center rounded-full bg-lime-100 text-xs font-bold text-lime-800">{friend.displayName.slice(0,1).toUpperCase()}</div><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-slate-900">{friend.displayName}</p><p className="truncate text-[10px] text-slate-400">@{friend.username}</p></div><Check className="h-4 w-4 text-emerald-600" /></div>)}</div>}
              </section>
            </aside>
          </div>
        </>
      )}

      {showFriendModal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"><div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6"><div className="flex items-start justify-between"><div><h3 className="text-lg font-bold text-slate-950">Find a study partner</h3><p className="mt-1 text-xs text-slate-500">Search by an exact Zenneet username or display name.</p></div><button onClick={() => setShowFriendModal(false)} aria-label="Close" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X className="h-4 w-4" /></button></div><form onSubmit={handleSearch} className="mt-5 flex gap-2"><div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><input autoFocus value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} minLength={3} placeholder="Search username or name" className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-3 text-xs outline-none focus:border-lime-400" /></div><button type="submit" disabled={searching || searchQuery.trim().length < 3} className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 text-xs font-bold text-white disabled:opacity-50">{searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}Search</button></form>{searchMessage && <p className="mt-3 text-xs text-slate-500">{searchMessage}</p>}<div className="mt-4 max-h-72 space-y-2 overflow-y-auto">{searchResults.map((student) => <div key={student.id} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3"><div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">{student.displayName.slice(0,1).toUpperCase()}</div><div className="min-w-0 flex-1"><p className="text-xs font-bold text-slate-900">{student.displayName}</p><p className="text-[10px] text-slate-400">@{student.username}</p></div><button onClick={() => void handleSendRequest(student)} disabled={busyId === student.id || overview.friends.some((friend) => friend.id === student.id)} className="inline-flex items-center gap-1.5 rounded-lg bg-lime-400 px-3 py-2 text-[10px] font-bold text-slate-950 disabled:opacity-40">{busyId === student.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}Add</button></div>)}</div></div></div>}

      {showChallengeModal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"><div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6"><div className="flex items-start justify-between"><div><h3 className="text-lg font-bold text-slate-950">Create a chapter duel</h3><p className="mt-1 text-xs text-slate-500">Both students receive the same question set.</p></div><button onClick={() => setShowChallengeModal(false)} aria-label="Close" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X className="h-4 w-4" /></button></div><form onSubmit={handleCreateChallenge} className="mt-5 space-y-4"><div><label className="mb-1.5 block text-xs font-semibold text-slate-700">Challenge a partner</label><select value={opponentId} onChange={(event) => setOpponentId(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-xs"><option value="">Choose a study partner</option>{overview.friends.map((friend) => <option key={friend.id} value={friend.id}>{friend.displayName} (@{friend.username})</option>)}</select></div><div className="grid grid-cols-2 gap-3"><div><label className="mb-1.5 block text-xs font-semibold text-slate-700">Exam</label><select value={examSource} onChange={(event) => { const next = event.target.value as QuizExamSource; setExamSource(next); if (next === 'JEE_MAIN' && (subject === 'BOTANY' || subject === 'ZOOLOGY')) setSubject('PHYSICS'); }} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-xs"><option value="NEET">NEET</option><option value="JEE_MAIN">JEE Main</option></select></div><div><label className="mb-1.5 block text-xs font-semibold text-slate-700">Subject</label><select value={subject} onChange={(event) => setSubject(event.target.value as QuizSubject)} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-xs">{availableSubjects.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div></div><div><label className="mb-1.5 block text-xs font-semibold text-slate-700">Chapter</label><select value={chapterSlug} onChange={(event) => setChapterSlug(event.target.value)} disabled={loadingChapters || chapters.length === 0} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-xs"><option value="">{loadingChapters ? 'Loading chapters…' : 'Choose a chapter'}</option>{chapters.map((chapter) => <option key={chapter.chapter_slug} value={chapter.chapter_slug}>{chapter.chapter_name} ({chapter.question_count})</option>)}</select></div><div><label className="mb-1.5 block text-xs font-semibold text-slate-700">Challenge title <span className="font-normal text-slate-400">(optional)</span></label><input value={challengeTitle} onChange={(event) => setChallengeTitle(event.target.value)} maxLength={100} placeholder="e.g. Current Electricity Sprint" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-xs outline-none focus:border-lime-400" /></div><div className="grid grid-cols-3 gap-3"><div><label className="mb-1.5 block text-xs font-semibold text-slate-700">Difficulty</label><select value={difficulty} onChange={(event) => setDifficulty(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-3 text-xs">{DIFFICULTIES.map((item) => <option key={item} value={item}>{item === 'ALL' ? 'All' : item[0] + item.slice(1).toLowerCase()}</option>)}</select></div><div><label className="mb-1.5 block text-xs font-semibold text-slate-700">Questions</label><input type="number" min={1} max={50} value={questionCount} onChange={(event) => setQuestionCount(Number(event.target.value))} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-3 text-xs" /></div><div><label className="mb-1.5 block text-xs font-semibold text-slate-700">Minutes</label><input type="number" min={1} max={180} value={duration} onChange={(event) => setDuration(Number(event.target.value))} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-3 text-xs" /></div></div><p className="text-[10px] leading-5 text-slate-400">The same questions are used for both players. Scores are compared only after both students submit.</p><div className="flex justify-end gap-2 pt-1"><button type="button" onClick={() => setShowChallengeModal(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600">Cancel</button><button type="submit" disabled={creatingChallenge || loadingChapters || !opponentId || !chapterSlug || chapters.length === 0} className="inline-flex items-center gap-2 rounded-xl bg-lime-400 px-4 py-2.5 text-xs font-bold text-slate-950 disabled:opacity-50">{creatingChallenge ? <Loader2 className="h-4 w-4 animate-spin" /> : <Swords className="h-4 w-4" />}Send duel invitation</button></div></form></div></div>}
    </div>
  );
};
