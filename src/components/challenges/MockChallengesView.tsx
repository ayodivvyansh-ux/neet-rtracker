/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Users, Swords, Trophy, CheckCircle, Clock, Plus, UserPlus, ArrowRight, Shield } from 'lucide-react';
import { CbtTestSession } from '../../types';

interface Friend {
  id: string;
  username: string;
  displayName: string;
  testsCompleted: number;
}

interface MockChallenge {
  id: string;
  challengerName: string;
  challengedName: string;
  testTitle: string;
  status: 'pending' | 'accepted' | 'completed';
  challengerScore?: number;
  challengedScore?: number;
  winner?: string;
  createdAt: number;
}

const DEFAULT_FRIENDS: Friend[] = [
  { id: 'f1', username: 'aarav_phy', displayName: 'Aarav Sharma', testsCompleted: 24 },
  { id: 'f2', username: 'priya_med', displayName: 'Priya Patel', testsCompleted: 31 },
  { id: 'f3', username: 'rohan_bio', displayName: 'Rohan Verma', testsCompleted: 19 }
];

const DEFAULT_CHALLENGES: MockChallenge[] = [
  {
    id: 'c1',
    challengerName: 'Aarav Sharma',
    challengedName: 'You',
    testTitle: 'Human Physiology Grand Test',
    status: 'completed',
    challengerScore: 610,
    challengedScore: 645,
    winner: 'You',
    createdAt: Date.now() - 86400000
  },
  {
    id: 'c2',
    challengedName: 'Priya Patel',
    challengerName: 'You',
    testTitle: 'Mechanics & Gravitation Sprint',
    status: 'pending',
    createdAt: Date.now() - 3600000
  }
];

interface MockChallengesViewProps {
  onStartChallengeTest: (session: CbtTestSession) => void;
}

export const MockChallengesView: React.FC<MockChallengesViewProps> = ({ onStartChallengeTest }) => {
  const [friends, setFriends] = useState<Friend[]>(DEFAULT_FRIENDS);
  const [challenges, setChallenges] = useState<MockChallenge[]>(DEFAULT_CHALLENGES);
  const [newFriendUsername, setNewFriendUsername] = useState<string>('');
  const [showAddFriendModal, setShowAddFriendModal] = useState<boolean>(false);
  const [showCreateChallengeModal, setShowCreateChallengeModal] = useState<boolean>(false);
  const [selectedFriendId, setSelectedFriendId] = useState<string>(DEFAULT_FRIENDS[0].id);
  const [challengeTitle, setChallengeTitle] = useState<string>('NEET Full Syllabus Mock 01');

  // Load from localStorage
  useEffect(() => {
    try {
      const savedFriends = localStorage.getItem('zenneet_friends_v1');
      if (savedFriends) setFriends(JSON.parse(savedFriends));
      const savedChallenges = localStorage.getItem('zenneet_challenges_v1');
      if (savedChallenges) setChallenges(JSON.parse(savedChallenges));
    } catch (e) {
      console.warn('Failed to load challenges data', e);
    }
  }, []);

  const saveChallenges = (updated: MockChallenge[]) => {
    setChallenges(updated);
    try {
      localStorage.setItem('zenneet_challenges_v1', JSON.stringify(updated));
    } catch (e) {
      console.warn('Failed to save challenges', e);
    }
  };

  const handleAddFriend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFriendUsername.trim()) return;
    const newF: Friend = {
      id: `friend_${Date.now()}`,
      username: newFriendUsername.trim().toLowerCase(),
      displayName: newFriendUsername.trim(),
      testsCompleted: 0
    };
    const updated = [...friends, newF];
    setFriends(updated);
    try {
      localStorage.setItem('zenneet_friends_v1', JSON.stringify(updated));
    } catch (e) {}
    setNewFriendUsername('');
    setShowAddFriendModal(false);
  };

  const handleCreateChallenge = (e: React.FormEvent) => {
    e.preventDefault();
    const friend = friends.find((f) => f.id === selectedFriendId);
    if (!friend) return;

    const newCh: MockChallenge = {
      id: `ch_${Date.now()}`,
      challengerName: 'You',
      challengedName: friend.displayName,
      testTitle: challengeTitle || 'NEET Practice Duel',
      status: 'pending',
      createdAt: Date.now()
    };

    saveChallenges([newCh, ...challenges]);
    setShowCreateChallengeModal(false);
  };

  const handleAcceptChallenge = (id: string) => {
    const updated = challenges.map((c) => (c.id === id ? { ...c, status: 'accepted' as const } : c));
    saveChallenges(updated);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 font-sans">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-rose-700 bg-rose-50 px-2.5 py-1 rounded-md">
            Competitive Arena
          </span>
          <h1 className="text-2xl sm:text-3xl font-editorial-serif font-bold text-slate-950 mt-2">
            Mock Test Challenger & Friend Duels
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Challenge your study partners, compare exam scorecards head-to-head, and climb the leaderboard.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <button
            type="button"
            onClick={() => setShowAddFriendModal(true)}
            className="px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-bold transition shadow-xs flex items-center space-x-1.5"
          >
            <UserPlus className="w-4 h-4 text-indigo-600" />
            <span>Add Friend</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreateChallengeModal(true)}
            className="px-4 py-2.5 bg-black hover:bg-slate-900 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center space-x-1.5"
          >
            <Swords className="w-4 h-4 text-rose-500" />
            <span>Create Duel</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left 2 Cols: Active & Past Challenges */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
            <h2 className="text-base font-bold font-editorial-serif text-slate-950 flex items-center space-x-2">
              <Trophy className="w-4 h-4 text-amber-600" />
              <span>Active & Recent Duels</span>
            </h2>

            <div className="space-y-4">
              {challenges.map((ch) => (
                <div key={ch.id} className="p-5 rounded-2xl border border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2">
                      <span className="text-xs font-mono font-bold uppercase tracking-wider text-indigo-600">
                        {ch.challengerName} vs {ch.challengedName}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          ch.status === 'completed'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : ch.status === 'accepted'
                            ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        {ch.status}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 font-sans">{ch.testTitle}</h3>
                  </div>

                  {ch.status === 'completed' ? (
                    <div className="flex items-center space-x-4 bg-white px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-mono">
                      <div className="text-center">
                        <span className="text-[10px] text-slate-400 block">Scores</span>
                        <span className="font-bold text-slate-900">{ch.challengerScore} vs {ch.challengedScore}</span>
                      </div>
                      <div className="h-6 w-px bg-slate-200" />
                      <div className="text-center">
                        <span className="text-[10px] text-slate-400 block">Winner</span>
                        <span className="font-bold text-emerald-600">{ch.winner}</span>
                      </div>
                    </div>
                  ) : ch.status === 'pending' ? (
                    <button
                      type="button"
                      onClick={() => handleAcceptChallenge(ch.id)}
                      className="px-4 py-2 bg-black text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition"
                    >
                      Accept Challenge
                    </button>
                  ) : (
                    <span className="text-xs font-semibold text-indigo-600 font-mono">In Progress</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Col: Friends List */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
          <h2 className="text-base font-bold font-editorial-serif text-slate-950 flex items-center space-x-2">
            <Users className="w-4 h-4 text-indigo-600" />
            <span>Study Partners ({friends.length})</span>
          </h2>

          <div className="space-y-3">
            {friends.map((f) => (
              <div key={f.id} className="flex items-center justify-between p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                <div>
                  <span className="text-xs font-bold text-slate-900 block">{f.displayName}</span>
                  <span className="text-[10px] font-mono text-slate-400">@{f.username} • {f.testsCompleted} tests</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFriendId(f.id);
                    setShowCreateChallengeModal(true);
                  }}
                  className="px-3 py-1.5 bg-black hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition"
                >
                  Challenge
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Add Friend Modal */}
      {showAddFriendModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold font-editorial-serif text-slate-950">Add Study Partner</h3>
            <form onSubmit={handleAddFriend} className="space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Username</label>
                <input
                  type="text"
                  placeholder="e.g. topper_neet2026"
                  value={newFriendUsername}
                  onChange={(e) => setNewFriendUsername(e.target.value)}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
                  required
                />
              </div>
              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddFriendModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-black text-white rounded-lg font-bold shadow-xs"
                >
                  Send Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Challenge Modal */}
      {showCreateChallengeModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold font-editorial-serif text-slate-950">Create Mock Duel</h3>
            <form onSubmit={handleCreateChallenge} className="space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Select Opponent</label>
                <select
                  value={selectedFriendId}
                  onChange={(e) => setSelectedFriendId(e.target.value)}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
                >
                  {friends.map((f) => (
                    <option key={f.id} value={f.id}>{f.displayName} (@{f.username})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Test Title</label>
                <input
                  type="text"
                  value={challengeTitle}
                  onChange={(e) => setChallengeTitle(e.target.value)}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
                  required
                />
              </div>
              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateChallengeModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-black text-white rounded-lg font-bold shadow-xs"
                >
                  Send Challenge
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
