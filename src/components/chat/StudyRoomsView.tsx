/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { MessageSquare, Users, Send, Plus, Shield, Hash, Sparkles, AlertCircle } from 'lucide-react';

interface ChatMessage {
  id: string;
  roomId: string;
  senderName: string;
  text: string;
  timestamp: number;
}

interface StudyRoom {
  id: string;
  name: string;
  category: string;
  description: string;
  membersCount: number;
}

const DEFAULT_STUDY_ROOMS: StudyRoom[] = [
  { id: 'room_general', name: 'General NEET Discussion', category: 'General', description: 'Strategy, motivation, exam updates, and peer support.', membersCount: 142 },
  { id: 'room_physics', name: 'Physics Doubt Solving', category: 'Physics', description: 'Mechanics, Electrodynamics, Optics, and Modern Physics.', membersCount: 98 },
  { id: 'room_org_chem', name: 'Organic Chemistry Reactions', category: 'Chemistry', description: 'Name reactions, mechanisms, and reagents.', membersCount: 86 },
  { id: 'room_inorg_chem', name: 'Inorganic Chemistry & NCERT', category: 'Chemistry', description: 'Periodic table, chemical bonding, coordination compounds.', membersCount: 112 },
  { id: 'room_botany', name: 'Botany & Genetics Masterclass', category: 'Botany', description: 'Genetics, plant physiology, and morphology notes.', membersCount: 124 },
  { id: 'room_zoology', name: 'Zoology Human Physiology', category: 'Zoology', description: 'Circulatory, nervous, and endocrine systems.', membersCount: 135 }
];

export const StudyRoomsView: React.FC = () => {
  const [rooms, setRooms] = useState<StudyRoom[]>(DEFAULT_STUDY_ROOMS);
  const [activeRoomId, setActiveRoomId] = useState<string>('room_general');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState<string>('');
  const [userName, setUserName] = useState<string>('NEET Aspirant');
  const [newRoomName, setNewRoomName] = useState<string>('');
  const [newRoomCategory, setNewRoomCategory] = useState<string>('General');
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Load chat messages from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem('zenneet_study_rooms_messages_v1');
      if (saved) {
        setMessages(JSON.parse(saved));
      } else {
        // Initial welcome messages
        const initial: ChatMessage[] = [
          { id: 'm1', roomId: 'room_general', senderName: 'Dr. Manish (Mentor)', text: 'Welcome everyone to the zenneet study rooms! Feel free to discuss doubts and share high-yield notes.', timestamp: Date.now() - 3600000 },
          { id: 'm2', roomId: 'room_physics', senderName: 'Aarav Sharma', text: 'Does anyone have a clean shortcut for rotational motion moment of inertia problems?', timestamp: Date.now() - 1800000 }
        ];
        setMessages(initial);
        localStorage.setItem('zenneet_study_rooms_messages_v1', JSON.stringify(initial));
      }
    } catch (e) {
      console.warn('Failed to load chat history', e);
    }
  }, []);

  // Auto scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, activeRoomId]);

  const activeRoom = rooms.find((r) => r.id === activeRoomId) || rooms[0];
  const activeMessages = messages.filter((m) => m.roomId === activeRoomId);

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    const newMsg: ChatMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      roomId: activeRoomId,
      senderName: userName || 'NEET Aspirant',
      text: inputText.trim(),
      timestamp: Date.now()
    };

    const updated = [...messages, newMsg];
    setMessages(updated);
    setInputText('');
    try {
      localStorage.setItem('zenneet_study_rooms_messages_v1', JSON.stringify(updated));
    } catch (err) {
      console.warn('Failed to save chat message', err);
    }
  };

  const handleCreateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoomName.trim()) return;

    const newRoom: StudyRoom = {
      id: `room_${Date.now()}`,
      name: newRoomName.trim(),
      category: newRoomCategory,
      description: 'Peer study discussion room.',
      membersCount: 1
    };

    setRooms([...rooms, newRoom]);
    setActiveRoomId(newRoom.id);
    setNewRoomName('');
    setShowCreateModal(false);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 font-sans">
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 h-[78vh] bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        {/* Left Sidebar: Rooms List */}
        <div className="lg:col-span-1 border-r border-slate-200 flex flex-col bg-slate-50/50">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold font-editorial-serif text-slate-950">Study Rooms</h2>
              <span className="text-[10px] font-mono text-slate-400">Realtime Peer Community</span>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="p-1.5 bg-black hover:bg-slate-800 text-white rounded-lg text-xs transition"
              title="Create Study Room"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {rooms.map((room) => {
              const isActive = room.id === activeRoomId;
              return (
                <button
                  key={room.id}
                  onClick={() => setActiveRoomId(room.id)}
                  className={`w-full text-left p-3 rounded-xl transition flex flex-col space-y-1 border ${
                    isActive
                      ? 'bg-black text-white border-black shadow-xs'
                      : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-200/80'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold truncate">{room.name}</span>
                    <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${isActive ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-600'}`}>
                      {room.category}
                    </span>
                  </div>
                  <span className={`text-[11px] line-clamp-1 ${isActive ? 'text-slate-300' : 'text-slate-500'}`}>
                    {room.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right 3 Cols: Active Chat Window */}
        <div className="lg:col-span-3 flex flex-col bg-white">
          {/* Chat Room Header */}
          <div className="p-4 border-b border-slate-200 flex items-center justify-between shrink-0 bg-white">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-700 font-bold">
                <Hash className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-950">{activeRoom.name}</h3>
                <span className="text-xs text-slate-500">{activeRoom.description}</span>
              </div>
            </div>
            <div className="flex items-center space-x-2 text-xs text-slate-600 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200 font-mono">
              <Users className="w-3.5 h-3.5 text-indigo-600" />
              <span>{activeRoom.membersCount} Active Aspirants</span>
            </div>
          </div>

          {/* Messages Feed */}
          <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-slate-50/30">
            {activeMessages.map((msg) => {
              const isMe = msg.senderName === (userName || 'NEET Aspirant');
              return (
                <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                  <div className="flex items-center space-x-2 mb-1 px-1">
                    <span className="text-xs font-bold text-slate-900">{msg.senderName}</span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <div
                    className={`max-w-md p-3.5 rounded-2xl text-xs leading-relaxed ${
                      isMe
                        ? 'bg-black text-white rounded-br-xs shadow-xs'
                        : 'bg-white text-slate-800 border border-slate-200/80 rounded-bl-xs shadow-2xs'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Bar */}
          <form onSubmit={handleSendMessage} className="p-4 border-t border-slate-200 bg-white flex items-center space-x-3 shrink-0">
            <input
              type="text"
              placeholder="Type your message or doubt..."
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-black/10"
            />
            <button
              type="submit"
              className="px-5 py-3 bg-black hover:bg-slate-900 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-sm shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>

      {/* Create Room Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold font-editorial-serif text-slate-950">Create Study Room</h3>
            <form onSubmit={handleCreateRoom} className="space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Room Name</label>
                <input
                  type="text"
                  placeholder="e.g. Inorganic Exceptions Club"
                  value={newRoomName}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
                  required
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Category</label>
                <select
                  value={newRoomCategory}
                  onChange={(e) => setNewRoomCategory(e.target.value)}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900"
                >
                  <option value="General">General</option>
                  <option value="Physics">Physics</option>
                  <option value="Chemistry">Chemistry</option>
                  <option value="Botany">Botany</option>
                  <option value="Zoology">Zoology</option>
                </select>
              </div>
              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-black text-white rounded-lg font-bold shadow-xs"
                >
                  Create Room
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
