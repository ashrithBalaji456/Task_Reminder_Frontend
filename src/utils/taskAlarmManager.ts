import { Priority, TaskResponse } from '../types';
import {
  isNativeApp,
  syncNativeTaskAlarms,
  cancelNativeTaskAlarm,
  snoozeNativeTaskAlarm,
  armNativeTaskAlarm,
  sendNativeNotification,
} from './nativeTaskAlarmBridge';
import { taskAlarmAudioService } from './taskAlarmAudioService';
import { formatTime12Hour, formatEpoch12Hour } from './timeFormat';

export interface ArmedTaskAlarm {
  taskId: string;
  title: string;
  description?: string;
  priority: Priority;
  dueDate: string;
  dueTime: string;
  dueDateTime?: string;
  triggerAtMillis: number;
  reminderTriggerMillis?: number;
  taskSignature?: string;
  isSnoozed?: boolean;
}

const ARMED_STORAGE_KEY = 'task_armed_alarms_v1';
const MUTED_STORAGE_KEY = 'task_muted_alarms_v1';
const DISMISSED_STORAGE_KEY = 'task_dismissed_alarms_v1';
const SNOOZED_STORAGE_KEY = 'task_snoozed_alarms_v1';

export const pushTaskNotification = (
  title: string,
  body: string,
  id: number,
  taskId: string,
  tag?: string
): void => {
  try {
    if (isNativeApp()) {
      sendNativeNotification(title, body, id, taskId);
    } else if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(title, {
        body,
        icon: '/pwa-192x192.png',
        tag: tag || `task-notif-${taskId}-${id}`,
      });
    }
  } catch {}
};

class TaskAlarmManager {
  private tickerId: any = null;
  private firedReminderKeys = new Set<string>();
  private initialized = false;

  public init(): void {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    // Check every 2 seconds so timers fire on time even if browser throttles long setTimeouts
    this.tickerId = setInterval(() => {
      this.checkTimers();
    }, 2000);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.checkTimers();
      }
    });

    this.checkTimers();
  }

  public parseDueMillis(task: Pick<TaskResponse, 'dueDate' | 'dueTime' | 'dueDateTime'>): number {
    if (task.dueDateTime) {
      const parsed = Date.parse(task.dueDateTime);
      if (!Number.isNaN(parsed)) {
        return parsed;
      }
    }
    if (task.dueDate && task.dueTime) {
      const normalizedTime = task.dueTime.length === 5 ? `${task.dueTime}:00` : task.dueTime;
      const localDate = new Date(`${task.dueDate}T${normalizedTime}`);
      if (!Number.isNaN(localDate.getTime())) {
        return localDate.getTime();
      }
    }
    return 0;
  }

  public parseReminderMillis(task: TaskResponse, dueMillis: number): number {
    if (!task.reminderOption || task.reminderOption === 'NONE' || dueMillis <= 0) {
      return 0;
    }
    if (task.reminderScheduledAt) {
      const parsed = Date.parse(task.reminderScheduledAt);
      if (!Number.isNaN(parsed) && parsed > 0) {
        return parsed;
      }
    }
    let offsetMins = 0;
    switch (task.reminderOption) {
      case 'TEN_MINUTES': offsetMins = 10; break;
      case 'THIRTY_MINUTES': offsetMins = 30; break;
      case 'ONE_HOUR': offsetMins = 60; break;
      case 'TWO_HOURS': offsetMins = 120; break;
      case 'ONE_DAY': offsetMins = 1440; break;
      case 'CUSTOM': offsetMins = task.customReminderMinutes || 0; break;
    }
    return offsetMins > 0 ? dueMillis - offsetMins * 60 * 1000 : 0;
  }

  public formatDisplayTime(dueTime?: string, dueMillis?: number): string {
    if (dueTime) {
      return formatTime12Hour(dueTime, 'Due Now');
    }
    if (dueMillis && dueMillis > 0) {
      return formatEpoch12Hour(dueMillis, 'Due Now');
    }
    return 'Due Now';
  }

  /**
   * Determines the exact timestamp when the alarm should ring:
   * - If reminderOption is set (e.g. 10 mins before) and that time is still in the future, ring at reminder time!
   * - Otherwise ring at task due time (if due time is still in the future).
   */
  public computeAlarmTriggerMillis(task: TaskResponse, now = Date.now()): number {
    const dueMillis = this.parseDueMillis(task);
    const reminderMillis = this.parseReminderMillis(task, dueMillis);
    if (reminderMillis > now) {
      return reminderMillis;
    }
    return dueMillis;
  }

  public getAlarmDisplayTime(task: TaskResponse): string {
    const triggerMs = this.computeAlarmTriggerMillis(task);
    return triggerMs > Date.now() ? formatEpoch12Hour(triggerMs, '') : '';
  }

  private getMap(key: string): Record<string, any> {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  private setMap(key: string, map: Record<string, any>): void {
    try {
      localStorage.setItem(key, JSON.stringify(map));
    } catch {}
  }

  public isTaskAlarmMuted(taskId: number | string): boolean {
    const muted = this.getMap(MUTED_STORAGE_KEY);
    return Boolean(muted[String(taskId)]);
  }

  public toggleTaskAlarmMute(task: TaskResponse): boolean {
    const idStr = String(task.id);
    const muted = this.getMap(MUTED_STORAGE_KEY);
    const nextMuted = !muted[idStr];
    if (nextMuted) {
      muted[idStr] = true;
      this.setMap(MUTED_STORAGE_KEY, muted);
      this.cancelTask(task.id);
    } else {
      delete muted[idStr];
      this.setMap(MUTED_STORAGE_KEY, muted);
      // Clear any previous dismissal for this task so re-enabling arms it cleanly
      const dismissed = this.getMap(DISMISSED_STORAGE_KEY);
      delete dismissed[idStr];
      this.setMap(DISMISSED_STORAGE_KEY, dismissed);
      this.syncTasks([task], false);
    }
    this.notifyUpdated();
    return !nextMuted;
  }

  public getArmedAlarms(): ArmedTaskAlarm[] {
    const armedMap = this.getMap(ARMED_STORAGE_KEY);
    const snoozedMap = this.getMap(SNOOZED_STORAGE_KEY);
    const combined: Record<string, ArmedTaskAlarm> = { ...armedMap, ...snoozedMap };
    return Object.values(combined);
  }

  public syncTasks(tasks: TaskResponse[], replaceMissing = false): void {
    if (!Array.isArray(tasks)) return;
    const now = Date.now();
    const armedMap = replaceMissing ? {} : this.getMap(ARMED_STORAGE_KEY);
    const mutedMap = this.getMap(MUTED_STORAGE_KEY);
    const dismissedMap = this.getMap(DISMISSED_STORAGE_KEY);
    const snoozedMap = this.getMap(SNOOZED_STORAGE_KEY);

    for (const task of tasks) {
      const idStr = String(task.id);
      if (task.status !== 'PENDING') {
        delete armedMap[idStr];
        delete snoozedMap[idStr];
        if (isNativeApp()) {
          cancelNativeTaskAlarm(idStr);
        }
        continue;
      }

      if (mutedMap[idStr] || task.notifyByPush === false) {
        delete armedMap[idStr];
        continue;
      }

      // Preserve active snooze
      const activeSnooze = snoozedMap[idStr];
      if (activeSnooze && activeSnooze.triggerAtMillis > now) {
        continue;
      }

      const dueMillis = this.parseDueMillis(task);
      const alarmTriggerMillis = this.computeAlarmTriggerMillis(task, now);
      const taskSignature = `${dueMillis}_${task.reminderOption || 'NONE'}_${task.customReminderMinutes || 0}`;
      const dismissStamp = dismissedMap[idStr];
      if (dismissStamp && (dismissStamp === taskSignature || dismissStamp === alarmTriggerMillis)) {
        continue;
      }

      if (alarmTriggerMillis > now) {
        armedMap[idStr] = {
          taskId: idStr,
          title: task.title,
          description: task.description || '',
          priority: task.priority,
          dueDate: task.dueDate,
          dueTime: this.formatDisplayTime(task.dueTime, dueMillis),
          dueDateTime: task.dueDateTime,
          triggerAtMillis: alarmTriggerMillis,
          reminderTriggerMillis: 0,
          taskSignature,
          isSnoozed: false,
        };
      } else {
        delete armedMap[idStr];
      }
    }

    this.setMap(ARMED_STORAGE_KEY, armedMap);
    this.setMap(SNOOZED_STORAGE_KEY, snoozedMap);

      if (isNativeApp()) {
      const merged: ArmedTaskAlarm[] = Object.values({ ...armedMap, ...snoozedMap });
      const nativePayload = merged
        .filter((a) => a.triggerAtMillis > now)
        .map((a) => ({
          taskId: a.taskId,
          title: a.title,
          description: a.description || '',
          priority: a.priority,
          dueDate: a.dueDate,
          dueTime: a.dueTime,
          dueDateTime: a.dueDateTime || '',
          triggerAtMillis: a.triggerAtMillis,
          reminderTriggerMillis: 0,
          reminderTitle: '',
          reminderBody: '',
        }));
      syncNativeTaskAlarms(nativePayload);
    }

    this.notifyUpdated();
  }

  public cancelTask(taskId: number | string): void {
    const idStr = String(taskId);
    const armedMap = this.getMap(ARMED_STORAGE_KEY);
    const snoozedMap = this.getMap(SNOOZED_STORAGE_KEY);
    let changed = false;

    if (armedMap[idStr]) {
      delete armedMap[idStr];
      this.setMap(ARMED_STORAGE_KEY, armedMap);
      changed = true;
    }
    if (snoozedMap[idStr]) {
      delete snoozedMap[idStr];
      this.setMap(SNOOZED_STORAGE_KEY, snoozedMap);
      changed = true;
    }

    if (isNativeApp()) {
      cancelNativeTaskAlarm(idStr);
    }

    if (taskAlarmAudioService.getActiveAlarmInfo()?.taskId === idStr) {
      taskAlarmAudioService.stopAlarm(idStr);
    }

    if (changed) {
      this.notifyUpdated();
    }
  }

  public stopRingingAlarm(taskId: string, originalDueMillis?: number): void {
    const armedMap = this.getMap(ARMED_STORAGE_KEY);
    const snoozedMap = this.getMap(SNOOZED_STORAGE_KEY);
    const dismissedMap = this.getMap(DISMISSED_STORAGE_KEY);

    const existing = armedMap[taskId] || snoozedMap[taskId];
    const activeInfo = taskAlarmAudioService.getActiveAlarmInfo();
    const fallbackDueMs = activeInfo?.dueDateTime ? Date.parse(activeInfo.dueDateTime) : 0;
    const stamp = existing?.taskSignature || originalDueMillis || (fallbackDueMs > 0 ? fallbackDueMs : existing?.triggerAtMillis) || Date.now();
    if (taskId !== 'test_alarm') {
      dismissedMap[taskId] = stamp;
      this.setMap(DISMISSED_STORAGE_KEY, dismissedMap);
    }

    delete armedMap[taskId];
    delete snoozedMap[taskId];
    this.setMap(ARMED_STORAGE_KEY, armedMap);
    this.setMap(SNOOZED_STORAGE_KEY, snoozedMap);

    taskAlarmAudioService.stopAlarm(taskId);
    if (isNativeApp()) {
      cancelNativeTaskAlarm(taskId);
    }
    this.notifyUpdated();
  }

  public async snoozeAlarm(
    alarm: {
      taskId: string;
      title: string;
      description?: string;
      priority: Priority;
      dueDate: string;
      dueTime: string;
      dueDateTime?: string;
    },
    options: { minutes?: number; targetTimestamp?: number }
  ): Promise<number> {
    const now = Date.now();
    const nextTriggerMillis =
      options.targetTimestamp && options.targetTimestamp > now
        ? options.targetTimestamp
        : now + (options.minutes && options.minutes > 0 ? options.minutes : 5) * 60 * 1000;

    taskAlarmAudioService.stopAlarm(alarm.taskId, isNativeApp());

    if (isNativeApp()) {
      await snoozeNativeTaskAlarm({
        minutes: options.minutes,
        triggerAtMillis: nextTriggerMillis,
        taskId: alarm.taskId,
        title: alarm.title,
        description: alarm.description,
        priority: alarm.priority,
        dueDate: alarm.dueDate,
        dueTime: alarm.dueTime,
        dueDateTime: alarm.dueDateTime,
      });
    }

    const snoozedMap = this.getMap(SNOOZED_STORAGE_KEY);
    snoozedMap[alarm.taskId] = {
      ...alarm,
      triggerAtMillis: nextTriggerMillis,
      isSnoozed: true,
    };
    this.setMap(SNOOZED_STORAGE_KEY, snoozedMap);
    this.notifyUpdated();
    return nextTriggerMillis;
  }

  public armManualQuickAlarm(task: TaskResponse, triggerAtMillis: number): void {
    const idStr = String(task.id);
    const displayTime = this.formatDisplayTime(task.dueTime, triggerAtMillis);
    const armedMap = this.getMap(ARMED_STORAGE_KEY);
    armedMap[idStr] = {
      taskId: idStr,
      title: task.title,
      description: task.description || '',
      priority: task.priority,
      dueDate: task.dueDate,
      dueTime: displayTime,
      dueDateTime: task.dueDateTime,
      triggerAtMillis,
      isSnoozed: false,
    };
    this.setMap(ARMED_STORAGE_KEY, armedMap);

    if (isNativeApp()) {
      armNativeTaskAlarm({
        taskId: idStr,
        title: task.title,
        description: task.description || '',
        priority: task.priority,
        dueDate: task.dueDate,
        dueTime: displayTime,
        dueDateTime: task.dueDateTime || '',
        triggerAtMillis,
        isSnoozed: false,
      });
    }
    this.notifyUpdated();
  }

  public triggerTestAlarm(): void {
    const now = new Date();
    const dueTime = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
    const dueDate = now.toISOString().split('T')[0];

    taskAlarmAudioService.startContinuousAlarm({
      taskId: 'test_alarm',
      title: 'Sample Priority Task Alarm',
      description: 'This is a live test of your task alarm with Stop, Snooze 5 mins, and Specific Time Snooze.',
      priority: 'HIGH',
      dueDate,
      dueTime,
      isTestAlarm: true,
    });
  }

  private checkTimers(): void {
    const now = Date.now();
    const armedMap = this.getMap(ARMED_STORAGE_KEY);
    const snoozedMap = this.getMap(SNOOZED_STORAGE_KEY);
    const combined: ArmedTaskAlarm[] = Object.values({ ...armedMap, ...snoozedMap });

    for (const alarm of combined) {
      // 1. Pre-due reminder notification (in-app / web)
      if (
        alarm.reminderTriggerMillis &&
        alarm.reminderTriggerMillis > 0 &&
        now >= alarm.reminderTriggerMillis &&
        now - alarm.reminderTriggerMillis < 60 * 1000
      ) {
        const remKey = `${alarm.taskId}_${alarm.reminderTriggerMillis}`;
        if (!this.firedReminderKeys.has(remKey)) {
          this.firedReminderKeys.add(remKey);
          const prioEmoji = alarm.priority === 'HIGH' ? '🔴' : alarm.priority === 'LOW' ? '🟢' : '🟡';
          const title = `⏰ Upcoming Task (${prioEmoji} ${alarm.priority})`;
          const body = `"${alarm.title}" is due at ${alarm.dueTime}.`;
          pushTaskNotification(title, body, 7800 + (Number(alarm.taskId) % 500 || 1), alarm.taskId, `rem-${alarm.taskId}`);
        }
      }

      // 2. Main task timer completion -> ring alarm!
      if (alarm.triggerAtMillis > 0 && now >= alarm.triggerAtMillis) {
        // Ignore stale timers older than 15 mins (e.g. phone was turned off long ago)
        if (now - alarm.triggerAtMillis > 15 * 60 * 1000) {
          delete armedMap[alarm.taskId];
          delete snoozedMap[alarm.taskId];
          this.setMap(ARMED_STORAGE_KEY, armedMap);
          this.setMap(SNOOZED_STORAGE_KEY, snoozedMap);
          continue;
        }

        // Remove from pending queue so it doesn't double-trigger every 2s
        delete armedMap[alarm.taskId];
        delete snoozedMap[alarm.taskId];
        this.setMap(ARMED_STORAGE_KEY, armedMap);
        this.setMap(SNOOZED_STORAGE_KEY, snoozedMap);

        // Mark dismissed for this trigger signature
        const dismissedMap = this.getMap(DISMISSED_STORAGE_KEY);
        dismissedMap[alarm.taskId] = alarm.taskSignature || alarm.triggerAtMillis;
        this.setMap(DISMISSED_STORAGE_KEY, dismissedMap);

        if (!taskAlarmAudioService.getActiveAlarmInfo()?.isPlaying) {
          taskAlarmAudioService.startContinuousAlarm({
            taskId: alarm.taskId,
            title: alarm.title,
            description: alarm.description,
            priority: alarm.priority,
            dueDate: alarm.dueDate,
            dueTime: alarm.dueTime,
            dueDateTime: alarm.dueDateTime,
            isSnoozed: alarm.isSnoozed,
          });
        }
        this.notifyUpdated();
        break;
      }
    }
  }

  private notifyUpdated(): void {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('task-alarms-updated', { detail: this.getArmedAlarms() }));
    }
  }
}

export const taskAlarmManager = new TaskAlarmManager();
export default taskAlarmManager;
