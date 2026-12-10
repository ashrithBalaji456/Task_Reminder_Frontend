import React, { useState, useMemo } from 'react';
import {
  Bell,
  AlertOctagon,
  Check,
  Clock,
  Volume2,
  Calendar,
  Flag,
  CheckCircle2,
  Timer,
  X,
  Music,
} from 'lucide-react';
import { Priority } from '../../types';
import { formatTime12Hour } from '../../utils/timeFormat';

interface RingingTaskAlarmOverlayProps {
  isOpen: boolean;
  taskId: string;
  title: string;
  description?: string;
  priority: Priority;
  dueDate: string;
  dueTime: string;
  isSnoozed?: boolean;
  isTestAlarm?: boolean;
  customSoundName?: string;
  onStop: () => void;
  onCompleteAndStop?: () => void;
  onSnooze5Mins: () => void;
  onSnoozeSpecific: (options: { minutes?: number; targetTimestamp?: number; label: string }) => void;
}

export const RingingTaskAlarmOverlay: React.FC<RingingTaskAlarmOverlayProps> = ({
  isOpen,
  taskId,
  title,
  description,
  priority,
  dueDate,
  dueTime,
  isSnoozed,
  isTestAlarm,
  customSoundName,
  onStop,
  onCompleteAndStop,
  onSnooze5Mins,
  onSnoozeSpecific,
}) => {
  const [showCustomSnooze, setShowCustomSnooze] = useState(false);
  const [customMinutes, setCustomMinutes] = useState<string>('15');
  const [specificTime, setSpecificTime] = useState<string>(() => {
    const d = new Date(Date.now() + 15 * 60 * 1000);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  });

  const priorityConfig = useMemo(() => {
    switch (priority) {
      case 'HIGH':
        return {
          label: 'HIGH PRIORITY',
          badgeClass: 'bg-rose-500/30 text-rose-100 border-rose-400/70',
          dotClass: 'bg-rose-400',
          bgGradient: 'from-rose-950 via-red-950 to-slate-950',
        };
      case 'LOW':
        return {
          label: 'LOW PRIORITY',
          badgeClass: 'bg-emerald-500/30 text-emerald-100 border-emerald-400/70',
          dotClass: 'bg-emerald-400',
          bgGradient: 'from-purple-950 via-slate-900 to-emerald-950',
        };
      default:
        return {
          label: 'MEDIUM PRIORITY',
          badgeClass: 'bg-amber-500/30 text-amber-100 border-amber-400/70',
          dotClass: 'bg-amber-400',
          bgGradient: 'from-rose-950 via-purple-950 to-slate-950',
        };
    }
  }, [priority]);

  if (!isOpen) return null;

  const handleSpecificMinutesSubmit = (mins: number) => {
    const validMins = Math.max(1, Math.min(1440, Math.round(mins)));
    onSnoozeSpecific({
      minutes: validMins,
      label: `${validMins} min${validMins === 1 ? '' : 's'}`,
    });
    setShowCustomSnooze(false);
  };

  const handleSpecificTimeSubmit = () => {
    if (!specificTime || !specificTime.includes(':')) return;
    const [hrs, mins] = specificTime.split(':').map(Number);
    if (Number.isNaN(hrs) || Number.isNaN(mins)) return;

    const target = new Date();
    target.setHours(hrs, mins, 0, 0);
    if (target.getTime() <= Date.now() + 5000) {
      // Selected clock time already passed today -> schedule for tomorrow
      target.setDate(target.getDate() + 1);
    }

    const formatted = target.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
    onSnoozeSpecific({
      targetTimestamp: target.getTime(),
      label: formatted,
    });
    setShowCustomSnooze(false);
  };

  return (
    <div
      className={`fixed inset-0 z-[200] bg-gradient-to-b ${priorityConfig.bgGradient} flex flex-col items-center justify-between p-5 sm:p-8 text-white select-none overflow-y-auto`}
    >
      {/* Top Bar Warning */}
      <div className="w-full max-w-xl flex items-center justify-between bg-black/55 backdrop-blur-md border border-rose-500/50 rounded-2xl px-4 py-3 shrink-0">
        <div className="flex items-center gap-2 text-amber-300 font-extrabold text-xs sm:text-sm">
          <AlertOctagon className="w-5 h-5 animate-spin shrink-0" />
          <span>{isTestAlarm ? 'TEST TASK ALARM' : 'TASK TIMER COMPLETE'}</span>
        </div>
        <div className="flex items-center gap-1.5 bg-rose-600 px-3 py-1 rounded-full text-[11px] font-black tracking-widest uppercase animate-pulse">
          <Volume2 className="w-3.5 h-3.5 animate-bounce" />
          <span>RINGING</span>
        </div>
      </div>

      {/* Center Task Details */}
      <div className="w-full max-w-xl text-center space-y-5 my-auto py-4">
        <div className="inline-flex p-5 sm:p-6 rounded-full bg-gradient-to-tr from-rose-600 to-purple-600 border-4 border-white/80 shadow-2xl shadow-rose-500/50 animate-bounce">
          <Bell className="w-14 h-14 sm:w-16 sm:h-16 text-white fill-white" />
        </div>

        {/* Priority Badge */}
        <div className="flex items-center justify-center gap-2 flex-wrap">
          <span
            className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full border text-xs sm:text-sm font-black uppercase tracking-wider shadow-lg ${priorityConfig.badgeClass}`}
          >
            <Flag className="w-4 h-4" />
            <span>{priorityConfig.label}</span>
          </span>
          {isSnoozed && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-500/30 text-indigo-100 border border-indigo-400/50 text-xs font-bold uppercase">
              <Timer className="w-3.5 h-3.5" />
              Snoozed Reminder
            </span>
          )}
          {customSoundName && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-purple-500/30 text-purple-100 border border-purple-400/50 text-xs font-bold max-w-[260px] truncate">
              <Music className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{customSoundName}</span>
            </span>
          )}
        </div>

        {/* Task Title & Description */}
        <div className="space-y-2 px-2">
          <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight leading-tight break-words">
            {title || 'Task Reminder'}
          </h1>
          {description && (
            <p className="text-sm sm:text-base text-rose-100/90 max-w-md mx-auto leading-relaxed">
              {description}
            </p>
          )}
        </div>

        {/* Time & Schedule Metrics */}
        <div className="grid grid-cols-2 gap-3 bg-black/45 backdrop-blur-md border border-white/20 rounded-2xl p-4">
          <div className="text-center border-r border-white/15 pr-2">
            <span className="flex items-center justify-center gap-1 text-[11px] text-slate-300 uppercase font-bold mb-1">
              <Clock className="w-3.5 h-3.5 text-amber-300" />
              Scheduled Time
            </span>
            <span className="text-xl sm:text-2xl font-black text-amber-300">
              {formatTime12Hour(dueTime, 'Due Now')}
            </span>
          </div>
          <div className="text-center pl-2">
            <span className="flex items-center justify-center gap-1 text-[11px] text-slate-300 uppercase font-bold mb-1">
              <Calendar className="w-3.5 h-3.5 text-sky-300" />
              Due Date
            </span>
            <span className="text-xl sm:text-2xl font-black text-white">
              {dueDate || 'Today'}
            </span>
          </div>
        </div>

        {/* Inline Specific-Time Snooze Panel */}
        {showCustomSnooze && (
          <div className="bg-slate-900/95 border border-purple-400/50 rounded-2xl p-4 text-left space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-xs sm:text-sm font-black uppercase tracking-wider text-purple-200 flex items-center gap-2">
                <Timer className="w-4 h-4 text-purple-400" />
                Snooze For Specific Time
              </span>
              <button
                type="button"
                onClick={() => setShowCustomSnooze(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Minute Presets */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-slate-300 uppercase">Quick Duration</span>
              <div className="grid grid-cols-4 gap-2">
                {[10, 15, 30, 60].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => handleSpecificMinutesSubmit(mins)}
                    className="py-2 rounded-xl bg-purple-600/30 hover:bg-purple-600/60 border border-purple-400/40 text-xs font-extrabold text-white transition cursor-pointer active:scale-95"
                  >
                    {mins === 60 ? '1 Hour' : `${mins}m`}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Minutes */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-slate-300 uppercase">Or Enter Minutes</span>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/20 text-white text-sm font-bold focus:outline-none focus:border-purple-400"
                  placeholder="Minutes (e.g. 20)"
                />
                <button
                  type="button"
                  onClick={() => handleSpecificMinutesSubmit(parseInt(customMinutes, 10) || 10)}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black uppercase cursor-pointer active:scale-95"
                >
                  Set Mins
                </button>
              </div>
            </div>

            {/* Specific Clock Time (12-hr AM/PM) */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-slate-300 uppercase">
                Or Pick Exact Clock Time ({formatTime12Hour(specificTime, '12:00 PM')})
              </span>
              <div className="flex gap-2">
                <input
                  type="time"
                  value={specificTime}
                  onChange={(e) => setSpecificTime(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/20 text-white text-sm font-bold focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={handleSpecificTimeSubmit}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black uppercase cursor-pointer active:scale-95"
                >
                  Ring at {formatTime12Hour(specificTime, 'Time')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Action Buttons */}
      <div className="w-full max-w-xl pt-2 space-y-2.5 shrink-0">
        {/* Primary STOP button */}
        <button
          type="button"
          onClick={onStop}
          className="w-full py-4 sm:py-5 px-6 rounded-2xl bg-white hover:bg-rose-50 text-rose-700 hover:text-rose-800 text-base sm:text-xl font-black uppercase tracking-wider shadow-2xl flex items-center justify-center gap-3 transition-transform active:scale-95 cursor-pointer"
        >
          <Check className="w-6 h-6 stroke-[3]" />
          <span>STOP ALARM</span>
        </button>

        {/* Mark Complete + Stop (for real pending tasks) */}
        {!isTestAlarm && taskId && onCompleteAndStop && (
          <button
            type="button"
            onClick={onCompleteAndStop}
            className="w-full py-3 px-5 rounded-xl bg-emerald-500/25 hover:bg-emerald-500/40 text-emerald-100 border border-emerald-400/50 text-xs sm:text-sm font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-300" />
            <span>Mark Task Completed &amp; Stop Alarm</span>
          </button>
        )}

        {/* Dual Snooze Row: 5 Mins + Specific Time */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onSnooze5Mins}
            className="w-full py-3.5 px-4 rounded-xl bg-black/55 hover:bg-black/75 text-amber-300 border border-amber-400/50 text-xs sm:text-sm font-extrabold uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer"
          >
            <Clock className="w-4 h-4 text-amber-300 shrink-0" />
            <span>Snooze 5 Mins</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCustomSnooze((prev) => !prev)}
            className="w-full py-3.5 px-4 rounded-xl bg-purple-900/75 hover:bg-purple-800/90 text-purple-100 border border-purple-400/60 text-xs sm:text-sm font-extrabold uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer"
          >
            <Timer className="w-4 h-4 text-purple-300 shrink-0" />
            <span>Snooze Specific Time</span>
          </button>
        </div>
      </div>
    </div>
  );
};
