/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle, ArrowUpRight, Hash, Loader2, MessageSquare, Plus,
  RefreshCw, Send, Users, X
} from 'lucide-react';
import { getCurrentUserId } from '../../services/auth';
import { MathRenderer } from '../MathRenderer';
import { QuestionImage } from '../QuestionImage';
import { getStandaloneQuestionImages } from '../../services/imageService';
import { mergeQuestionImages } from '../../services/questionBankService';
import {
  createStudyRoom,
  fetchStudyRoomMessages,
  fetchStudyRooms,
  joinStudyRoom,
  sendStudyRoomMessage,
  StudyRoom,
  StudyRoomMessage
} from '../../services/socialService';

const ROOM_CATEGORIES = ['General', 'Physics', 'Chemistry', 'Botany', 'Zoology'];

function formatMessageTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const StudyRoomsView: React.FC = () => {
  const [rooms, setRooms] = useState<StudyRoom[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [messages, setMessages] = useState<StudyRoomMessage[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [inputText, setInputText] = useState('');
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomCategory, setNewRoomCategory] = useState('General');
  const [newRoomDescription, setNewRoomDescription] = useState('');
  const [creatingRoom, setCreatingRoom] = useState(false);

  const activeRoom = useMemo(
    () => rooms.find((room) => room.id === activeRoomId) || null,
    [rooms, activeRoomId]
  );

  const loadRooms = useCallback(async (keepSelection = true) => {
    setLoadingRooms(true);
    setError(null);
    try {
      const [roomRows, userId] = await Promise.all([fetchStudyRooms(), getCurrentUserId()]);
      setRooms(roomRows);
      setCurrentUserId(userId);
      const selectedStillExists = keepSelection && roomRows.some((room) => room.id === activeRoomId);
      if (!selectedStillExists) setActiveRoomId(roomRows[0]?.id || null);
    } catch (err: any) {
      setError(err?.message || 'Could not load study rooms.');
      setRooms([]);
      setActiveRoomId(null);
    } finally {
      setLoadingRooms(false);
    }
  }, [activeRoomId]);

  const loadMessages = useCallback(async (roomId: string, silent = false) => {
    if (!silent) setLoadingMessages(true);
    try {
      const rows = await fetchStudyRoomMessages(roomId);
      setMessages(rows);
    } catch (err: any) {
      if (!silent) setError(err?.message || 'Could not load messages.');
    } finally {
      if (!silent) setLoadingMessages(false);
    }
  }, []);

  useEffect(() => {
    void loadRooms(false);
  }, []);

  useEffect(() => {
    setMessages([]);
    setError(null);
    if (!activeRoom?.isJoined) return;
    void loadMessages(activeRoom.id);
    // Poll the RPC instead of exposing chat tables to direct client SELECTs.
    const pollId = window.setInterval(() => void loadMessages(activeRoom.id, true), 7000);
    return () => window.clearInterval(pollId);
  }, [activeRoom?.id, activeRoom?.isJoined, loadMessages]);

  const handleSelectRoom = (room: StudyRoom) => {
    setActiveRoomId(room.id);
    setError(null);
  };

  const handleJoinRoom = async () => {
    if (!activeRoom) return;
    setJoining(true);
    setError(null);
    try {
      await joinStudyRoom(activeRoom.id);
      setRooms((previous) => previous.map((room) => room.id === activeRoom.id
        ? { ...room, isJoined: true, membersCount: room.membersCount + 1 }
        : room));
      await loadMessages(activeRoom.id);
    } catch (err: any) {
      setError(err?.message || 'Could not join this room.');
    } finally {
      setJoining(false);
    }
  };

  const handleSendMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeRoom || !inputText.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      await sendStudyRoomMessage(activeRoom.id, inputText.trim());
      setInputText('');
      await loadMessages(activeRoom.id, true);
    } catch (err: any) {
      setError(err?.message || 'Message could not be sent.');
    } finally {
      setSending(false);
    }
  };

  const handleCreateRoom = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!newRoomName.trim() || creatingRoom) return;
    setCreatingRoom(true);
    setError(null);
    try {
      const createdRoomId = await createStudyRoom({
        name: newRoomName.trim(),
        category: newRoomCategory,
        description: newRoomDescription.trim()
      });
      setShowCreateModal(false);
      setNewRoomName('');
      setNewRoomDescription('');
      await loadRooms(false);
      if (createdRoomId) setActiveRoomId(createdRoomId);
    } catch (err: any) {
      setError(err?.message || 'Could not create room.');
    } finally {
      setCreatingRoom(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-8 font-sans">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <span className="inline-flex items-center rounded-full bg-lime-100 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-lime-800">
            Community
          </span>
          <h1 className="mt-3 font-editorial-serif text-2xl sm:text-3xl font-bold text-slate-950">Study Rooms</h1>
          <p className="mt-1 text-sm text-slate-500">Real discussions from students. No sample users or pre-written messages.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" /> Create room
        </button>
      </div>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid min-h-[620px] grid-cols-1 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="flex min-h-[260px] flex-col border-b border-slate-200 bg-slate-50/70 lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-sm font-bold text-slate-950">Rooms</h2>
              <p className="mt-0.5 text-[11px] text-slate-400">{rooms.length} public channels</p>
            </div>
            <button
              type="button"
              onClick={() => void loadRooms()}
              disabled={loadingRooms}
              aria-label="Refresh rooms"
              className="rounded-lg p-2 text-slate-500 transition hover:bg-white hover:text-slate-900 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${loadingRooms ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto p-3">
            {loadingRooms ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400"><Loader2 className="h-4 w-4 animate-spin" /> Loading rooms</div>
            ) : rooms.length === 0 ? (
              <div className="px-3 py-8 text-center text-xs text-slate-500">No rooms are available right now.</div>
            ) : rooms.map((room) => {
              const selected = room.id === activeRoomId;
              return (
                <button
                  type="button"
                  key={room.id}
                  onClick={() => handleSelectRoom(room)}
                  className={`w-full rounded-2xl border p-3.5 text-left transition ${selected
                    ? 'border-slate-950 bg-slate-950 text-white shadow-sm'
                    : 'border-transparent bg-white text-slate-800 hover:border-slate-200 hover:bg-white'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold">{room.name}</span>
                    <span className={`rounded-md px-1.5 py-0.5 text-[9px] font-semibold ${selected ? 'bg-white/10 text-lime-200' : 'bg-slate-100 text-slate-500'}`}>{room.category}</span>
                  </div>
                  <p className={`mt-1.5 line-clamp-2 text-[11px] leading-relaxed ${selected ? 'text-slate-300' : 'text-slate-500'}`}>{room.description}</p>
                  <div className={`mt-3 flex items-center justify-between text-[10px] ${selected ? 'text-slate-300' : 'text-slate-400'}`}>
                    <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" /> {room.membersCount} members</span>
                    {room.isJoined ? <span className="font-semibold text-lime-600">Joined</span> : <span>Open room</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        <section className="flex min-h-[560px] flex-col bg-white">
          {activeRoom ? (
            <>
              <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-lime-100 text-lime-800"><Hash className="h-5 w-5" /></div>
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-bold text-slate-950">{activeRoom.name}</h2>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500">{activeRoom.membersCount} members · {activeRoom.description}</p>
                  </div>
                </div>
                <span className="hidden rounded-full border border-slate-200 px-3 py-1 text-[10px] font-semibold text-slate-500 sm:inline-flex">{activeRoom.category}</span>
              </header>

              {!activeRoom.isJoined ? (
                <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-lime-100 text-lime-800"><MessageSquare className="h-6 w-6" /></div>
                  <h3 className="text-base font-bold text-slate-950">Join this room to participate</h3>
                  <p className="mt-2 max-w-sm text-xs leading-relaxed text-slate-500">Messages are shared with actual members of this room. Join to read the conversation and send your own messages.</p>
                  <button type="button" onClick={() => void handleJoinRoom()} disabled={joining} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-slate-950 px-5 py-3 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50">
                    {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUpRight className="h-4 w-4" />} Join room
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex-1 space-y-4 overflow-y-auto bg-[#fbfcf8] px-4 py-5 sm:px-6">
                    {loadingMessages && messages.length === 0 ? (
                      <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400"><Loader2 className="h-4 w-4 animate-spin" /> Loading messages</div>
                    ) : messages.length === 0 ? (
                      <div className="flex h-full min-h-[280px] flex-col items-center justify-center text-center">
                        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-400"><MessageSquare className="h-5 w-5" /></div>
                        <h3 className="text-sm font-bold text-slate-800">No messages yet</h3>
                        <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">This is a real room with an empty conversation. Start it with a doubt, explanation, or useful resource.</p>
                      </div>
                    ) : messages.map((message) => {
                      const isMe = message.userId === currentUserId;
                      return (
                        <div key={message.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                          <div className={`max-w-[min(85%,620px)] ${isMe ? 'items-end' : 'items-start'} flex flex-col`}>
                            <div className="mb-1 flex items-center gap-2 px-1">
                              <span className="text-[11px] font-bold text-slate-700">{isMe ? 'You' : message.senderName}</span>
                              {!isMe && <span className="text-[10px] text-slate-400">@{message.username}</span>}
                              <span className="text-[10px] text-slate-400">{formatMessageTime(message.createdAt)}</span>
                            </div>
                            {message.messageType === 'question' && message.questionPayload ? (() => {
                              const sharedQuestion = message.questionPayload!;
                              const sharedImages = mergeQuestionImages(sharedQuestion);
                              const sharedStandaloneImages = getStandaloneQuestionImages(sharedImages, sharedQuestion.question_html);
                              const sharedOptions = Object.entries(sharedQuestion.options || {}).sort(([a], [b]) => a.localeCompare(b));
                              return (
                                <div className="w-full max-w-[min(88vw,640px)] overflow-hidden rounded-2xl border border-lime-200 bg-white shadow-sm">
                                  <div className="flex items-center justify-between gap-3 border-b border-lime-100 bg-lime-50/70 px-4 py-3">
                                    <div><p className="text-[9px] font-black uppercase tracking-[0.15em] text-lime-800">Shared question</p><p className="mt-0.5 text-[10px] font-semibold text-slate-500">{sharedQuestion.question_code} · {sharedQuestion.subject} · {sharedQuestion.chapter_name}</p></div>
                                    <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[9px] font-bold text-slate-500">{sharedQuestion.exam_source === 'JEE_MAIN' ? 'JEE Main' : 'NEET'}{sharedQuestion.year ? ` · ${sharedQuestion.year}` : ''}</span>
                                  </div>
                                  <div className="space-y-3 p-4">
                                    {message.text && message.text !== 'Shared a question' && <p className="text-[11px] leading-5 text-slate-600">{message.text}</p>}
                                    <div className="text-[13px] leading-7 text-slate-900"><MathRenderer content={sharedQuestion.question_html || sharedQuestion.question_text} images={sharedImages as any} questionCode={sharedQuestion.question_code} /></div>
                                    {sharedStandaloneImages.length > 0 && <div className="space-y-2">{sharedStandaloneImages.map((img: any, index: number) => <QuestionImage key={img.id || index} image={img} questionCode={sharedQuestion.question_code} alt={`Visual for ${sharedQuestion.question_code}`} />)}</div>}
                                    {sharedOptions.length > 0 && <div className="grid gap-2 sm:grid-cols-2">{sharedOptions.map(([key, value]) => <div key={key} className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white text-[9px] font-black text-slate-500">{key}</span><div className="min-w-0 text-[11px] leading-5 text-slate-700"><MathRenderer content={value} images={sharedImages as any} questionCode={sharedQuestion.question_code} isOption /></div></div>)}</div>}
                                    <p className="border-t border-slate-100 pt-2 text-[9px] text-slate-400">Answer key and explanation are not shared.</p>
                                  </div>
                                </div>
                              );
                            })() : (
                              <div className={`rounded-2xl px-4 py-3 text-xs leading-relaxed shadow-xs ${isMe
                                ? 'rounded-br-md bg-slate-950 text-white'
                                : 'rounded-bl-md border border-slate-200 bg-white text-slate-800'}`}>
                                {message.text}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <form onSubmit={handleSendMessage} className="flex items-center gap-2 border-t border-slate-200 bg-white p-3 sm:p-4">
                    <input
                      value={inputText}
                      onChange={(event) => setInputText(event.target.value)}
                      maxLength={2000}
                      placeholder="Write a message or ask a doubt…"
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-900 outline-none transition focus:border-lime-400 focus:bg-white focus:ring-2 focus:ring-lime-100"
                    />
                    <button type="submit" disabled={!inputText.trim() || sending} className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-lime-400 px-4 text-xs font-bold text-slate-950 transition hover:bg-lime-300 disabled:cursor-not-allowed disabled:opacity-50">
                      {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}<span className="hidden sm:inline">Send</span>
                    </button>
                  </form>
                </>
              )}
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400"><Hash className="h-6 w-6" /></div>
              <h3 className="text-sm font-bold text-slate-800">Select a study room</h3>
              <p className="mt-1 text-xs text-slate-500">Choose a channel on the left to get started.</p>
            </div>
          )}
        </section>
      </div>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <div><h3 className="text-lg font-bold text-slate-950">Create a study room</h3><p className="mt-1 text-xs text-slate-500">A real public room other students can join.</p></div>
              <button type="button" onClick={() => setShowCreateModal(false)} aria-label="Close" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-800"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleCreateRoom} className="space-y-4">
              <div><label className="mb-1.5 block text-xs font-semibold text-slate-700">Room name</label><input value={newRoomName} onChange={(event) => setNewRoomName(event.target.value)} minLength={3} maxLength={80} required placeholder="e.g. Electrostatics Doubt Club" className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-900 outline-none focus:border-lime-400 focus:ring-2 focus:ring-lime-100" /></div>
              <div><label className="mb-1.5 block text-xs font-semibold text-slate-700">Subject</label><select value={newRoomCategory} onChange={(event) => setNewRoomCategory(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-900 outline-none focus:border-lime-400">{ROOM_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}</select></div>
              <div><label className="mb-1.5 block text-xs font-semibold text-slate-700">Description <span className="font-normal text-slate-400">(optional)</span></label><textarea value={newRoomDescription} onChange={(event) => setNewRoomDescription(event.target.value)} maxLength={240} rows={3} placeholder="What should students discuss here?" className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-900 outline-none focus:border-lime-400" /></div>
              <div className="flex justify-end gap-2 pt-1"><button type="button" onClick={() => setShowCreateModal(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">Cancel</button><button type="submit" disabled={!newRoomName.trim() || creatingRoom} className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50">{creatingRoom && <Loader2 className="h-4 w-4 animate-spin" />} Create room</button></div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
