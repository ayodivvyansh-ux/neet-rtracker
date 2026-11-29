import React, { useState } from 'react';
import { CheckCircle2, Loader2, Share2, X } from 'lucide-react';
import { fetchStudyRooms, joinStudyRoom, shareQuestionToStudyRoom, type StudyRoom } from '../../services/socialService';

interface ShareQuestionButtonProps {
  questionId: string;
  questionCode?: string;
  className?: string;
}

export const ShareQuestionButton: React.FC<ShareQuestionButtonProps> = ({ questionId, questionCode, className = '' }) => {
  const [open, setOpen] = useState(false);
  const [rooms, setRooms] = useState<StudyRoom[]>([]);
  const [loading, setLoading] = useState(false);
  const [sharingRoomId, setSharingRoomId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleOpen = async () => {
    setOpen(true);
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      setRooms(await fetchStudyRooms());
    } catch (err: any) {
      setError(err?.message || 'Could not load your chats.');
    } finally {
      setLoading(false);
    }
  };

  const handleShare = async (room: StudyRoom) => {
    if (sharingRoomId) return;
    setSharingRoomId(room.id);
    setError('');
    try {
      if (!room.isJoined) await joinStudyRoom(room.id);
      await shareQuestionToStudyRoom(room.id, questionId);
      setSuccess(`Question shared in ${room.name}.`);
      setRooms((previous) => previous.map((item) => item.id === room.id ? { ...item, isJoined: true, membersCount: item.membersCount + (room.isJoined ? 0 : 1) } : item));
    } catch (err: any) {
      setError(err?.message || 'Could not share this question.');
    } finally {
      setSharingRoomId(null);
    }
  };

  return (
    <>
      <button type="button" onClick={() => void handleOpen()} className={`inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-600 transition hover:border-lime-300 hover:bg-lime-50 hover:text-slate-950 ${className}`}>
        <Share2 className="h-3.5 w-3.5" /> Share question
      </button>

      {open && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.16em] text-lime-700">Send to chat</p>
                <h3 className="mt-1 text-base font-black text-slate-950">Share this question</h3>
                <p className="mt-1 text-[11px] text-slate-500">{questionCode || 'Question'} · Answer keys and solutions stay hidden.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-900"><X className="h-4 w-4" /></button>
            </div>

            <div className="max-h-[55vh] space-y-2 overflow-y-auto p-4">
              {loading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400"><Loader2 className="h-4 w-4 animate-spin" /> Loading your chats…</div>
              ) : rooms.length === 0 ? (
                <div className="rounded-2xl bg-slate-50 px-4 py-8 text-center text-xs leading-5 text-slate-500">No study rooms are available yet. Open Study Rooms and join a channel first.</div>
              ) : rooms.map((room) => (
                <div key={room.id} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 p-3.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-900">{room.name}</p>
                    <p className="mt-1 text-[10px] text-slate-400">{room.category} · {room.membersCount} members · {room.isJoined ? 'Joined' : 'Open room'}</p>
                  </div>
                  <button type="button" onClick={() => void handleShare(room)} disabled={Boolean(sharingRoomId)} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-950 px-3 py-2.5 text-[10px] font-bold text-white transition hover:bg-lime-700 disabled:opacity-50">
                    {sharingRoomId === room.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : room.isJoined ? <Share2 className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                    {room.isJoined ? 'Share' : 'Join & share'}
                  </button>
                </div>
              ))}
            </div>

            {error && <p role="alert" className="mx-4 mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-[11px] leading-5 text-rose-800">{error}</p>}
            {success && <p role="status" className="mx-4 mb-3 inline-flex w-[calc(100%-2rem)] items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[11px] leading-5 text-emerald-900"><CheckCircle2 className="h-4 w-4 shrink-0" />{success}</p>}
            <div className="flex justify-end border-t border-slate-100 p-4"><button type="button" onClick={() => setOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50">Close</button></div>
          </div>
        </div>
      )}
    </>
  );
};
