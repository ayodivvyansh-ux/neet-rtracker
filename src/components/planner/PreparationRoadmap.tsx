import React, { useMemo, useState } from 'react';
import {
  ArrowLeft, ArrowRight, BookOpen, Brain, CalendarDays, CheckCircle2,
  Clock3, FlaskConical, Leaf, Microscope, Target, Trophy, Zap
} from 'lucide-react';

type Mission = {
  id: string;
  type: 'study' | 'chapter_mastery' | 'chapter_test' | 'part_test' | 'full_mock';
  title: string;
  date: string;
  learningSubject?: string;
  chapterId?: string;
  questionTarget?: number;
  durationMinutes?: number;
  hours?: number;
  scheduledStartTime?: string;
  completed?: boolean;
  assessmentKind?: string;
  weekly?: boolean;
  chapterSlugs?: string[];
  revisionKind?: string;
};

type Props = {
  tasks: Mission[];
  today: string;
  examDate: string;
  syllabusCompletionDate: string;
  onStart: (task: Mission) => void;
};

const SUBJECT_TONE: Record<string, { bg: string; text: string; icon: React.ElementType }> = {
  Physics: { bg: 'bg-sky-50', text: 'text-sky-800', icon: Zap },
  Chemistry: { bg: 'bg-amber-50', text: 'text-amber-800', icon: FlaskConical },
  Botany: { bg: 'bg-emerald-50', text: 'text-emerald-800', icon: Leaf },
  Zoology: { bg: 'bg-violet-50', text: 'text-violet-800', icon: Microscope }
};

function dateAtNoon(value: string) { return new Date(`${value}T12:00:00`); }
function keyOf(date: Date) { return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`; }
function addDays(value: string, days: number) { const date = dateAtNoon(value); date.setDate(date.getDate()+days); return keyOf(date); }
function mondayOf(value: string) { const date = dateAtNoon(value); const offset = (date.getDay()+6)%7; date.setDate(date.getDate()-offset); return keyOf(date); }
function dayLabel(value: string, short = false) { return dateAtNoon(value).toLocaleDateString('en-IN', short ? { weekday:'short' } : { weekday:'long', day:'numeric', month:'short' }); }
function niceDate(value: string) { return dateAtNoon(value).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}); }
function daysBetween(from: string, to: string) { return Math.max(0, Math.ceil((dateAtNoon(to).getTime()-dateAtNoon(from).getTime())/86400000)); }
function taskLabel(task: Mission) {
  if (task.type === 'study') return task.title.replace(/^NCERT study block:\s*/i,'').replace(/^NCERT reading \+ targeted practice:\s*/i,'');
  if (task.type === 'chapter_mastery') return `Mastery check · ${task.title.replace(/^Prove mastery:\s*/i,'')}`;
  if (task.assessmentKind === 'weekly_cumulative') return 'Sunday cumulative test';
  if (task.revisionKind) return task.title;
  return task.title;
}
function taskKind(task: Mission) {
  if (task.type === 'study') return 'NCERT + questions';
  if (task.type === 'chapter_mastery') return 'Chapter mastery';
  if (task.assessmentKind === 'weekly_cumulative') return 'Weekly assessment';
  if (task.revisionKind) return 'Smart revision';
  return 'Assessment';
}

export const PreparationRoadmap: React.FC<Props> = ({ tasks, today, examDate, syllabusCompletionDate, onStart }) => {
  const [weekOffset, setWeekOffset] = useState(0);
  const currentMonday = mondayOf(today);
  const weekStart = addDays(currentMonday, weekOffset*7);
  const weekEnd = addDays(weekStart, 6);
  const weekTasks = useMemo(() => tasks
    .filter((task) => task.date >= weekStart && task.date <= weekEnd)
    .sort((a,b) => a.date.localeCompare(b.date) || String(a.scheduledStartTime||'99:99').localeCompare(String(b.scheduledStartTime||'99:99'))), [tasks,weekStart,weekEnd]);
  const completed = weekTasks.filter((task) => task.completed).length;
  const open = weekTasks.length-completed;
  const percent = weekTasks.length ? Math.round(completed/weekTasks.length*100) : 0;
  const plannedHours = weekTasks.reduce((sum,task)=>sum+Number(task.hours||((task.durationMinutes||0)/60)),0);
  const clearedHours = weekTasks.filter(task=>task.completed).reduce((sum,task)=>sum+Number(task.hours||((task.durationMinutes||0)/60)),0);
  const plannedQuestions = weekTasks.reduce((sum,task)=>sum+Number(task.questionTarget||0),0);
  const clearedQuestions = weekTasks.filter(task=>task.completed).reduce((sum,task)=>sum+Number(task.questionTarget||0),0);
  const days = Array.from({length:7},(_,index)=>addDays(weekStart,index));
  const daysToExam = daysBetween(today,examDate);
  const examIsPast = examDate < today;
  const syllabusIsPast = syllabusCompletionDate < today;
  const weeksLeft = Math.max(0,Math.ceil(daysToExam/7));
  const mockPhaseStart = addDays(examDate,-28);
  const firstPassTasks = tasks.filter((task) => ['study','chapter_mastery'].includes(task.type) && task.date <= syllabusCompletionDate);
  const firstPassDone = firstPassTasks.length > 0 && firstPassTasks.every((task) => task.completed);
  const phases = [
    { title:'NCERT first pass', date:syllabusCompletionDate, detail:'Finish the planned chapter sequence, daily question blocks and chapter mastery checks.', state:firstPassDone?'complete':syllabusIsPast?'overdue':'active', icon:BookOpen },
    { title:'Revision & weak-chapter repair', date:addDays(syllabusCompletionDate,Math.max(1,Math.floor(Math.max(0,daysBetween(syllabusCompletionDate,examDate))*0.55))), detail:'Bring weak chapters back into the weekly loop and strengthen long-term recall.', state:today>=syllabusCompletionDate&&today<mockPhaseStart?'active':today>=mockPhaseStart?'complete':'upcoming', icon:Brain },
    { title:'Full-syllabus exam practice', date:mockPhaseStart, detail:'Shift the emphasis to timed full-length papers, analysis and targeted correction.', state:today>=mockPhaseStart&&!examIsPast?'active':'upcoming', icon:Target },
    { title:'NEET examination', date:examDate, detail:'Your target date. The plan should protect sleep, confidence and final recall before this point.', state:examIsPast?'complete':'upcoming', icon:Trophy }
  ];

  return <div className="space-y-5">
    <section className="overflow-hidden rounded-[26px] border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 p-5 sm:p-6">
        <div>
          <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[.17em] text-lime-800"><CalendarDays className="h-4 w-4"/> Your week, already planned</div>
          <h2 className="mt-2 text-xl font-black tracking-tight text-slate-950 sm:text-2xl">This is what you need to do.</h2>
          <p className="mt-1 text-xs leading-5 text-slate-500">One clear mission at a time. Read the chapter, solve its assigned questions, then prove what you remember.</p>
        </div>
        <div className="flex items-center gap-2">
          <button aria-label="Previous week" onClick={()=>setWeekOffset((value)=>value-1)} className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50"><ArrowLeft className="h-4 w-4"/></button>
          <div className="min-w-[130px] text-center"><div className="text-xs font-black text-slate-900">{weekOffset===0?'This week':weekOffset===1?'Next week':weekOffset===-1?'Last week':`Week ${weekOffset>0?'+':''}${weekOffset}`}</div><div className="mt-0.5 text-[10px] text-slate-500">{niceDate(weekStart)} – {niceDate(weekEnd)}</div></div>
          <button aria-label="Next week" onClick={()=>setWeekOffset((value)=>value+1)} className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50"><ArrowRight className="h-4 w-4"/></button>
          {weekOffset!==0&&<button onClick={()=>setWeekOffset(0)} className="rounded-full bg-lime-50 px-3 py-2 text-[10px] font-black text-lime-900">Today</button>}
        </div>
      </div>

      <div className="grid gap-3 border-b border-slate-100 bg-slate-50/70 p-5 sm:grid-cols-3 sm:p-6">
        <div className="rounded-2xl bg-white p-3"><div className="flex items-center justify-between text-[10px] font-bold text-slate-500"><span>Weekly mission goal</span><span>{percent}%</span></div><div className="mt-2 text-2xl font-black text-slate-950">{completed}<span className="text-sm font-semibold text-slate-400"> / {weekTasks.length}</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-lime-500 transition-all" style={{width:`${percent}%`}}/></div><div className="mt-1.5 text-[10px] text-slate-500">{open} missions left this week</div></div>
        <div className="rounded-2xl bg-white p-3"><div className="text-[10px] font-bold text-slate-500">Planned study time</div><div className="mt-2 text-2xl font-black text-slate-950">{clearedHours.toFixed(1)}<span className="text-sm font-semibold text-slate-400"> / {plannedHours.toFixed(1)}h</span></div><div className="mt-1.5 text-[10px] text-slate-500">Time assigned to this week's missions</div></div>
        <div className="rounded-2xl bg-white p-3"><div className="text-[10px] font-bold text-slate-500">Question goal</div><div className="mt-2 text-2xl font-black text-slate-950">{clearedQuestions}<span className="text-sm font-semibold text-slate-400"> / {plannedQuestions}</span></div><div className="mt-1.5 text-[10px] text-slate-500">Questions attached to completed missions</div></div>
      </div>

      <div className="grid gap-3 p-5 sm:p-6 lg:grid-cols-2">
        {days.map((date,index)=>{
          const dayTasks=weekTasks.filter(task=>task.date===date);
          const done=dayTasks.length>0&&dayTasks.every(task=>task.completed);
          const isToday=date===today;
          const isSunday=index===6;
          return <div key={date} className={`rounded-2xl border p-3.5 ${isToday?'border-lime-300 bg-lime-50/40':done?'border-emerald-100 bg-emerald-50/30':'border-slate-100 bg-white'}`}>
            <div className="mb-3 flex items-center justify-between"><div className="flex items-center gap-2"><span className="text-xs font-black text-slate-900">{dayLabel(date,true)}</span><span className="text-[10px] text-slate-400">{dateAtNoon(date).getDate()}</span>{isToday&&<span className="rounded-full bg-lime-200 px-2 py-0.5 text-[8px] font-black uppercase text-lime-950">Today</span>}</div>{done?<span className="flex items-center gap-1 text-[9px] font-bold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5"/> Done</span>:<span className="text-[9px] text-slate-400">{dayTasks.length?`${dayTasks.filter(t=>t.completed).length}/${dayTasks.length} done`:isSunday?'Review & recovery':'Rest / buffer'}</span>}</div>
            {dayTasks.length===0?<div className="rounded-xl bg-slate-50 px-3 py-3 text-[10px] leading-4 text-slate-500">{isSunday?'Keep Sunday for the cumulative test, mistake review and recovery.':'No mission scheduled. Use this space to catch up or rest.'}</div>:<div className="space-y-2">
              {dayTasks.map(task=>{
                const tone=SUBJECT_TONE[task.learningSubject||'']||{bg:'bg-slate-100',text:'text-slate-700',icon:Target};
                const Icon=tone.icon;
                const chapterStudyTasks = task.chapterId ? tasks.filter((candidate) => candidate.type === 'study' && candidate.chapterId === task.chapterId) : [];
                const masteryReady = task.type !== 'chapter_mastery' || (chapterStudyTasks.length > 0 && chapterStudyTasks.every((candidate) => candidate.completed));
                const weeklyWaiting = Boolean(task.weekly && task.assessmentKind === 'weekly_cumulative' && !task.chapterSlugs?.length);
                const actionable=!task.completed&&date<=today&&masteryReady&&!weeklyWaiting;
                return <div key={task.id} className="flex items-center gap-2.5 rounded-xl border border-slate-100 bg-white p-2.5">
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone.bg} ${tone.text}`}><Icon className="h-4 w-4"/></span>
                  <div className="min-w-0 flex-1"><div className="text-[8px] font-black uppercase tracking-wider text-slate-400">{task.learningSubject||taskKind(task)}{task.scheduledStartTime?` · ${task.scheduledStartTime}`:''}</div><div className="truncate text-[11px] font-extrabold text-slate-900">{taskLabel(task)}</div><div className="mt-0.5 text-[9px] text-slate-500">{task.questionTarget?`${task.questionTarget} questions`:task.durationMinutes?`${task.durationMinutes} min`:'Learning mission'}{task.hours?` · ${task.hours}h`:''}</div></div>
                  {task.completed?<CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600"/>:actionable?<button onClick={()=>onStart(task)} className="shrink-0 rounded-lg bg-slate-950 px-3 py-2 text-[9px] font-black text-white hover:bg-lime-800">Start</button>:<span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[8px] font-bold text-slate-500">{weeklyWaiting?'Waiting for Sunday snapshot':!masteryReady?'Finish study blocks first':'Upcoming'}</span>}
                </div>;
              })}
            </div>}
          </div>;
        })}
      </div>
    </section>

    <section className="rounded-[26px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[.17em] text-lime-800"><Target className="h-4 w-4"/> The road to NEET</div><h2 className="mt-2 text-xl font-black text-slate-950 sm:text-2xl">Your entire preparation, in one direction.</h2><p className="mt-1 text-xs text-slate-500">A milestone view from the current plan to your examination date.</p></div><div className="rounded-2xl bg-slate-950 px-4 py-3 text-white"><div className="text-[9px] font-bold uppercase tracking-wider text-lime-300">Time remaining</div><div className="mt-1 text-2xl font-black">{examIsPast?'—':daysToExam}<span className="ml-1 text-xs font-semibold text-slate-300">days</span></div><div className="text-[9px] text-slate-300">{weeksLeft} weeks to target date</div></div></div>
      <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {phases.map((phase,index)=>{
          const Icon=phase.icon;
          const active=phase.state==='active';
          const complete=phase.state==='complete';
          const overdue=phase.state==='overdue';
          return <div key={phase.title} className={`relative rounded-2xl border p-4 ${active?'border-lime-300 bg-lime-50/60':complete?'border-emerald-100 bg-emerald-50/40':overdue?'border-amber-200 bg-amber-50/60':'border-slate-100 bg-slate-50/60'}`}>
            <div className="flex items-center justify-between"><span className={`flex h-9 w-9 items-center justify-center rounded-xl ${active?'bg-lime-200 text-lime-950':complete?'bg-emerald-100 text-emerald-800':overdue?'bg-amber-100 text-amber-900':'bg-white text-slate-500'}`}><Icon className="h-4 w-4"/></span><span className={`rounded-full px-2 py-1 text-[8px] font-black uppercase ${active?'bg-lime-200 text-lime-950':complete?'bg-emerald-100 text-emerald-800':overdue?'bg-amber-100 text-amber-900':'bg-white text-slate-500'}`}>{active?'Current phase':complete?'Complete':overdue?'Behind schedule':'Upcoming'}</span></div>
            <div className="mt-4 text-xs font-black text-slate-950">{phase.title}</div><div className="mt-1 text-[10px] font-bold text-slate-500">{niceDate(phase.date)}</div><p className="mt-2 text-[10px] leading-4 text-slate-600">{phase.detail}</p>
            {index<phases.length-1&&<div className="mt-3 h-1 rounded-full bg-slate-200"><div className={`h-full rounded-full ${complete||active?'bg-lime-500':'bg-slate-200'}`} style={{width:complete?'100%':active?'45%':'0%'}}/></div>}
          </div>;
        })}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl bg-slate-50 px-4 py-3 text-[10px] text-slate-600"><span><strong className="text-slate-900">Syllabus target:</strong> {niceDate(syllabusCompletionDate)}</span><span><strong className="text-slate-900">NEET target:</strong> {niceDate(examDate)}</span><span><strong className="text-slate-900">Weekly rhythm:</strong> Monday–Saturday learning · Sunday assessment and recovery</span></div>
    </section>
  </div>;
};
