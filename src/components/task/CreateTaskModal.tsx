import React, { useState, useEffect, useMemo } from 'react';
import { Modal } from '../common/Modal';
import { AnimatedButton } from '../common/AnimatedButton';
import { GlassSelect } from '../common/GlassSelect';
import { GlassDatePicker } from '../common/GlassDatePicker';
import { Priority, ReminderOption, TaskResponse, CreateTaskRequest } from '../../types';
import { Calendar, Clock, Bell, Repeat, AlertTriangle, Check, Volume2, Mail, AlarmClock } from 'lucide-react';
import { formatTime12Hour } from '../../utils/timeFormat';

import { GlassTimePicker } from '../common/GlassTimePicker';

interface CreateTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateTaskRequest) => Promise<void>;
  editTask?: TaskResponse | null;
  defaultDate?: string;
}

export const CreateTaskModal: React.FC<CreateTaskModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  editTask,
  defaultDate,
}) => {
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const currentTimeStr = useMemo(() => {
    const d = new Date();
    const hrs = String(d.getHours()).padStart(2, '0');
    const mins = String(d.getMinutes()).padStart(2, '0');
    return `${hrs}:${mins}`;
  }, []);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<Priority>('MEDIUM');
  const [dueDate, setDueDate] = useState(() => defaultDate || todayStr);
  const [dueTime, setDueTime] = useState('09:00');
  const [recurring, setRecurring] = useState(false);
  const [reminderOption, setReminderOption] = useState<ReminderOption>('TEN_MINUTES');
  const [customReminderMinutes, setCustomReminderMinutes] = useState<number | undefined>(undefined);
  const [notifyByEmail, setNotifyByEmail] = useState(true);
  const [notifyByPush, setNotifyByPush] = useState(true);

  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (editTask) {
      setTitle(editTask.title || '');
      setDescription(editTask.description || '');
      setPriority(editTask.priority || 'MEDIUM');
      setDueDate(editTask.dueDate || defaultDate || todayStr);
      setDueTime(editTask.dueTime ? editTask.dueTime.substring(0, 5) : '09:00');
      setRecurring(editTask.recurring || false);
      setReminderOption(editTask.reminderOption || 'TEN_MINUTES');
      setCustomReminderMinutes(editTask.customReminderMinutes);
      setNotifyByEmail(editTask.notifyByEmail ?? true);
      setNotifyByPush(editTask.notifyByPush ?? true);
    } else {
      setTitle('');
      setDescription('');
      setPriority('MEDIUM');
      setDueDate(defaultDate || todayStr);
      // If default date is today, default time to 15 mins from now
      const now = new Date();
      now.setMinutes(now.getMinutes() + 15);
      const defaultTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      setDueTime(defaultTime);
      setRecurring(false);
      setReminderOption('TEN_MINUTES');
      setCustomReminderMinutes(undefined);
      setNotifyByEmail(true);
      setNotifyByPush(true);
    }
  }, [editTask, defaultDate, isOpen, todayStr]);

  // Real-time Date/Time Validation
  const validationError = useMemo(() => {
    if (dueDate < todayStr) {
      return 'Task date cannot be in the past. Please select today or a future date.';
    }
    if (dueDate === todayStr) {
      const now = new Date();
      const currentHrs = now.getHours();
      const currentMins = now.getMinutes();

      const [selectedHrs, selectedMins] = dueTime.split(':').map(Number);
      if (
        selectedHrs < currentHrs ||
        (selectedHrs === currentHrs && selectedMins <= currentMins)
      ) {
        return `The selected time (${formatTime12Hour(dueTime)}) has already passed for today. Please choose a future time.`;
      }
    }
    return null;
  }, [dueDate, dueTime, todayStr]);

  // Calculate First Reminder Offset Minutes
  const firstReminderOffsetMinutes = useMemo(() => {
    switch (reminderOption) {
      case 'TEN_MINUTES': return 10;
      case 'THIRTY_MINUTES': return 30;
      case 'ONE_HOUR': return 60;
      case 'TWO_HOURS': return 120;
      case 'ONE_DAY': return 1440;
      case 'CUSTOM': return customReminderMinutes || 0;
      default: return 0;
    }
  }, [reminderOption, customReminderMinutes]);

  // Exact 12-hour alarm trigger preview
  const alarmTriggerDisplay = useMemo(() => {
    if (validationError || !dueDate || !dueTime) return null;
    try {
      const [hrs, mins] = dueTime.split(':').map(Number);
      const taskDate = new Date(`${dueDate}T${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:00`);
      const alarmDate =
        reminderOption !== 'NONE' && firstReminderOffsetMinutes > 0
          ? new Date(taskDate.getTime() - firstReminderOffsetMinutes * 60 * 1000)
          : taskDate;

      const effectiveDate = alarmDate.getTime() > Date.now() ? alarmDate : taskDate;
      return effectiveDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
    } catch {
      return formatTime12Hour(dueTime);
    }
  }, [dueDate, dueTime, reminderOption, firstReminderOffsetMinutes, validationError]);

  const handleQuickDate = (type: 'today' | 'tomorrow') => {
    const d = new Date();
    if (type === 'tomorrow') {
      d.setDate(d.getDate() + 1);
    }
    setDueDate(d.toISOString().split('T')[0]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || validationError) return;

    setIsLoading(true);
    try {
      const payload: CreateTaskRequest = {
        title: title.trim(),
        description: description.trim() || undefined,
        priority,
        dueDate,
        dueTime: dueTime.length === 5 ? `${dueTime}:00` : dueTime,
        recurring,
        recurrenceType: recurring ? 'DAILY' : undefined,
        reminderOption,
        customReminderMinutes: reminderOption === 'CUSTOM' ? customReminderMinutes : undefined,
        repeatFrequencyMinutes: undefined,
        repeatStopCondition: undefined,
        maxReminderCount: undefined,
        notifyByEmail,
        notifyByPush,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      };

      await onSubmit(payload);
      onClose();
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editTask ? 'Edit Task' : 'Create New Task'}
      subtitle={editTask ? 'Update task options and reminder schedule' : 'Add a new task occurrence with smart repeat reminders'}
      maxWidth="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Validation Warning Banner */}
        {validationError && (
          <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-300/60 text-rose-900 flex items-center gap-3 text-xs font-semibold animate-shake">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        {/* Title */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
            Task Title *
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Team Standup & Morning Sync"
            className="w-full px-4 py-3 rounded-2xl glass-input text-sm font-medium"
            required
          />
        </div>

        {/* Description */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
            Description (Optional)
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Add notes or subtasks..."
            rows={2}
            className="w-full px-4 py-3 rounded-2xl glass-input text-sm"
          />
        </div>

        {/* Priority & Recurrence Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
              Priority
            </label>
            <GlassSelect
              options={[
                { value: 'HIGH', label: '🔴 High Priority' },
                { value: 'MEDIUM', label: '🟡 Medium Priority' },
                { value: 'LOW', label: '🟢 Low Priority' },
              ]}
              value={priority}
              onChange={(val) => setPriority(val as Priority)}
            />
          </div>

          <div className="flex items-center pt-2">
            <label className="flex flex-col gap-1 cursor-pointer p-3 rounded-2xl bg-purple-50/60 border border-purple-100 w-full hover:bg-purple-50 transition-colors">
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={recurring}
                  onChange={(e) => setRecurring(e.target.checked)}
                  className="w-4 h-4 text-purple-600 rounded-sm focus:ring-purple-500 cursor-pointer"
                />
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                  <Repeat className="w-4 h-4 text-purple-600" />
                  <span>Daily Recurring Task</span>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 pl-7 font-medium">
                {recurring
                  ? '🔁 Repeats every morning. Uncheck this box to stop daily recurrence for future dates.'
                  : '✨ Check this box to automatically repeat this task every day.'}
              </p>
            </label>
          </div>
        </div>

        {/* Date Selection */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
              Due Date *
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleQuickDate('today')}
                className="text-[11px] font-bold text-rose-600 hover:text-rose-700 bg-rose-50 px-2.5 py-1 rounded-xl cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => handleQuickDate('tomorrow')}
                className="text-[11px] font-bold text-purple-600 hover:text-purple-700 bg-purple-50 px-2.5 py-1 rounded-xl cursor-pointer"
              >
                Tomorrow
              </button>
            </div>
          </div>
          <GlassDatePicker
            value={dueDate}
            min={todayStr}
            onChange={setDueDate}
            placeholder="Select task date..."
            popoverPosition="top"
          />
        </div>

        {/* Time & Initial Email Reminder Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
              Due Time *
            </label>
            <GlassTimePicker
              value={dueTime}
              onChange={setDueTime}
              popoverPosition="top"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
              Alarm / Reminder Time
            </label>
            <GlassSelect
              options={[
                { value: 'NONE', label: 'At Due Time (No Early Alarm)' },
                { value: 'TEN_MINUTES', label: '10 Minutes Before' },
                { value: 'THIRTY_MINUTES', label: '30 Minutes Before' },
                { value: 'ONE_HOUR', label: '1 Hour Before' },
                { value: 'TWO_HOURS', label: '2 Hours Before' },
                { value: 'ONE_DAY', label: '1 Day Before' },
                { value: 'CUSTOM', label: 'Custom Minutes' },
              ]}
              value={reminderOption}
              onChange={(val) => setReminderOption(val as ReminderOption)}
              icon={<Bell className="w-5 h-5 text-slate-700" />}
              popoverPosition="top"
            />
          </div>
        </div>

        {reminderOption === 'CUSTOM' && (
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
              Custom Alarm Minutes Before Due Time
            </label>
            <input
              type="number"
              min="1"
              max="10080"
              value={customReminderMinutes || ''}
              onChange={(e) => setCustomReminderMinutes(parseInt(e.target.value) || undefined)}
              placeholder="e.g. 45"
              className="w-full px-4 py-3 rounded-2xl glass-input text-sm"
              required
            />
          </div>
        )}

        {/* Alarm Schedule & Notification Channels */}
        <div className="p-4 rounded-2xl bg-purple-50/40 border border-purple-100/80 space-y-3">
          {alarmTriggerDisplay && (
            <div className="flex items-center gap-2.5 p-3 rounded-xl bg-white/85 border border-purple-200/80 text-xs font-bold text-purple-900">
              <AlarmClock className="w-4 h-4 text-rose-600 shrink-0" />
              <span>
                Alarm will ring continuously at <strong className="text-rose-600">{alarmTriggerDisplay}</strong> (Due {formatTime12Hour(dueTime)}) until you Stop or Snooze.
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Notification Channels
            </label>
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={notifyByPush}
                  onChange={(e) => setNotifyByPush(e.target.checked)}
                  className="w-4 h-4 text-purple-600 rounded-sm cursor-pointer"
                />
                <Volume2 className="w-4 h-4 text-purple-600" />
                <span>Mobile Alarm &amp; Push</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={notifyByEmail}
                  onChange={(e) => setNotifyByEmail(e.target.checked)}
                  className="w-4 h-4 text-rose-600 rounded-sm cursor-pointer"
                />
                <Mail className="w-4 h-4 text-rose-600" />
                <span>Brevo Email</span>
              </label>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-rose-100/60">
          <AnimatedButton type="button" variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </AnimatedButton>
          <AnimatedButton
            type="submit"
            size="sm"
            isLoading={isLoading}
            disabled={!!validationError}
          >
            {editTask ? 'Save Changes' : 'Create Task'}
          </AnimatedButton>
        </div>
      </form>
    </Modal>
  );
};
