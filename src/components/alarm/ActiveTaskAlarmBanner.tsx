import React, { useState, useEffect } from 'react';
import { VolumeX, Clock, ShieldAlert } from 'lucide-react';
import { taskAlarmAudioService, ActiveTaskAlarmInfo } from '../../utils/taskAlarmAudioService';
import { checkNativeAlarmRinging, sendNativeNotification, isNativeApp } from '../../utils/nativeTaskAlarmBridge';
import { taskAlarmManager } from '../../utils/taskAlarmManager';
import { RingingTaskAlarmOverlay } from './RingingTaskAlarmOverlay';
import { tasksApi } from '../../api/tasks.api';
import { Priority } from '../../types';
import { useToast } from '../../context/ToastContext';

export const ActiveTaskAlarmBanner: React.FC = () => {
  const toast = useToast();
  const [alarmInfo, setAlarmInfo] = useState<ActiveTaskAlarmInfo | null>(() => {
    return taskAlarmAudioService.getActiveAlarmInfo();
  });

  useEffect(() => {
    taskAlarmManager.init();

    const handleAlarmState = (e: any) => {
      const detail = e.detail as ActiveTaskAlarmInfo | null;
      if (detail && detail.isPlaying) {
        setAlarmInfo(detail);
      } else {
        setAlarmInfo(null);
      }
    };

    window.addEventListener('task-alarm-state', handleAlarmState);
    return () => {
      window.removeEventListener('task-alarm-state', handleAlarmState);
    };
  }, []);

  useEffect(() => {
    if (!isNativeApp()) return;

    const pollNativeAlarm = async () => {
      try {
        const res = await checkNativeAlarmRinging();
        if (res && res.isRinging && res.taskId) {
          setAlarmInfo({
            isPlaying: true,
            taskId: res.taskId,
            title: res.title || 'Task Reminder',
            description: res.description || '',
            priority: ((res.priority || 'MEDIUM').toUpperCase() as Priority),
            dueDate: res.dueDate || '',
            dueTime: res.dueTime || 'Due Now',
            dueDateTime: res.dueDateTime || '',
            isSnoozed: res.isSnoozed,
            isTestAlarm: res.taskId === 'test_alarm',
            customSoundName: res.customSoundName || undefined,
          });
        } else if (res && !res.isRinging) {
          // If native alarm was stopped/snoozed from notification bar while app was open
          setAlarmInfo((prev) => (prev ? null : prev));
        }
      } catch {}
    };

    pollNativeAlarm();
    const interval = setInterval(pollNativeAlarm, 1500);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        pollNativeAlarm();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', pollNativeAlarm);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', pollNativeAlarm);
    };
  }, []);

  // Periodic task sync when logged in so pending tasks created on web also arm on mobile & vice versa
  useEffect(() => {
    const syncUpcomingTasks = async () => {
      const token = localStorage.getItem('accessToken');
      if (!token) return;
      try {
        await tasksApi.getTodayTasks();
      } catch {}
    };

    syncUpcomingTasks();
    const syncInterval = setInterval(syncUpcomingTasks, 60000);
    return () => clearInterval(syncInterval);
  }, []);

  if (!alarmInfo || !alarmInfo.isPlaying) {
    return null;
  }

  const handleStop = () => {
    taskAlarmManager.stopRingingAlarm(alarmInfo.taskId);
    setAlarmInfo(null);
    toast.info(`Stopped alarm for "${alarmInfo.title}".`);
  };

  const handleCompleteAndStop = async () => {
    const numericId = Number(alarmInfo.taskId);
    taskAlarmManager.stopRingingAlarm(alarmInfo.taskId);
    setAlarmInfo(null);
    if (!Number.isNaN(numericId) && numericId > 0) {
      try {
        await tasksApi.completeTask(numericId);
        toast.success(`"${alarmInfo.title}" marked as completed! 🎉`);
      } catch {
        toast.error('Stopped alarm, but could not mark task completed.');
      }
    }
  };

  const handleSnooze5Mins = async () => {
    const nextMs = await taskAlarmManager.snoozeAlarm(
      {
        taskId: alarmInfo.taskId,
        title: alarmInfo.title,
        description: alarmInfo.description,
        priority: alarmInfo.priority,
        dueDate: alarmInfo.dueDate,
        dueTime: alarmInfo.dueTime,
        dueDateTime: alarmInfo.dueDateTime,
      },
      { minutes: 5 }
    );
    setAlarmInfo(null);
    const nextTime = new Date(nextMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
    toast.info(`Snoozed "${alarmInfo.title}" for 5 mins (rings at ${nextTime}).`);
    if (isNativeApp()) {
      sendNativeNotification('💤 Snoozed for 5 mins', `"${alarmInfo.title}" will ring again at ${nextTime}.`, 7799, alarmInfo.taskId);
    }
  };

  const handleSnoozeSpecific = async (options: { minutes?: number; targetTimestamp?: number; label: string }) => {
    const nextMs = await taskAlarmManager.snoozeAlarm(
      {
        taskId: alarmInfo.taskId,
        title: alarmInfo.title,
        description: alarmInfo.description,
        priority: alarmInfo.priority,
        dueDate: alarmInfo.dueDate,
        dueTime: alarmInfo.dueTime,
        dueDateTime: alarmInfo.dueDateTime,
      },
      { minutes: options.minutes, targetTimestamp: options.targetTimestamp }
    );
    setAlarmInfo(null);
    const nextTime = new Date(nextMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
    toast.info(`Snoozed "${alarmInfo.title}" until ${nextTime}.`);
    if (isNativeApp()) {
      sendNativeNotification('⏱️ Alarm Snoozed', `"${alarmInfo.title}" will ring again at ${nextTime}.`, 7799, alarmInfo.taskId);
    }
  };

  return (
    <>
      <div className="fixed top-0 left-0 right-0 z-[190] bg-gradient-to-b from-slate-950 via-rose-950 to-red-900 text-white shadow-2xl border-b-2 border-rose-500/80 pt-8 pb-3 sm:pt-3 sm:pb-3 px-3 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/30 border border-rose-400/50 flex items-center justify-center shrink-0 animate-bounce">
              <ShieldAlert className="w-6 h-6 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-amber-400 text-slate-950">
                  ⏰ TASK ALARM RINGING
                </span>
                <span className="text-[11px] font-bold text-rose-200">{alarmInfo.priority}</span>
                {alarmInfo.customSoundName && (
                  <span className="text-[10px] font-bold bg-white/15 px-2 py-0.5 rounded-full text-amber-200 border border-white/20 truncate max-w-[160px]">
                    🎵 {alarmInfo.customSoundName}
                  </span>
                )}
              </div>
              <h3 className="text-sm font-black text-white mt-0.5">{alarmInfo.title}</h3>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSnooze5Mins}
              className="px-3.5 py-2 rounded-xl bg-black/50 hover:bg-black/70 border border-white/20 text-xs font-bold text-amber-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Snooze 5m</span>
            </button>
            <button
              type="button"
              onClick={handleStop}
              className="px-4 py-2 rounded-xl bg-white text-rose-700 text-xs font-black flex items-center gap-1.5 cursor-pointer uppercase"
            >
              <VolumeX className="w-4 h-4" />
              <span>Stop</span>
            </button>
          </div>
        </div>
      </div>

      <RingingTaskAlarmOverlay
        isOpen={Boolean(alarmInfo && alarmInfo.isPlaying)}
        taskId={alarmInfo.taskId}
        title={alarmInfo.title}
        description={alarmInfo.description}
        priority={alarmInfo.priority}
        dueDate={alarmInfo.dueDate}
        dueTime={alarmInfo.dueTime}
        isSnoozed={alarmInfo.isSnoozed}
        isTestAlarm={alarmInfo.isTestAlarm}
        customSoundName={alarmInfo.customSoundName}
        onStop={handleStop}
        onCompleteAndStop={handleCompleteAndStop}
        onSnooze5Mins={handleSnooze5Mins}
        onSnoozeSpecific={handleSnoozeSpecific}
      />
    </>
  );
};
