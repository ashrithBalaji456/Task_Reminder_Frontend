import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativeTaskAlarmPermissions {
  notifications: boolean;
  overlay: boolean;
  exactAlarm: boolean;
  batteryOptimization: boolean;
}

export interface NativeTaskAlarmRingingState {
  isRinging: boolean;
  taskId?: string;
  title?: string;
  description?: string;
  priority?: string;
  dueDate?: string;
  dueTime?: string;
  dueDateTime?: string;
  isSnoozed?: boolean;
  customSoundName?: string;
}

export interface TaskAlarmPluginInterface {
  armTaskAlarm(options: {
    taskId: string;
    title: string;
    description?: string;
    priority: string;
    dueDate: string;
    dueTime: string;
    dueDateTime?: string;
    triggerAtMillis: number;
    isSnoozed?: boolean;
  }): Promise<{ armed: boolean; taskId: string; triggerAtMillis: number }>;

  syncTaskAlarms(options: {
    tasks: Array<{
      taskId: string;
      title: string;
      description?: string;
      priority: string;
      dueDate: string;
      dueTime: string;
      dueDateTime?: string;
      triggerAtMillis: number;
      reminderTriggerMillis?: number;
      reminderTitle?: string;
      reminderBody?: string;
    }>;
  }): Promise<{ synced: number }>;

  cancelTaskAlarm(options: { taskId?: string }): Promise<{ cancelled: boolean }>;
  cancelAllAlarms(): Promise<{ cancelled: boolean }>;
  getActiveAlarms(): Promise<{ alarms: any[] }>;

  startAlarm(options: {
    taskId: string;
    title: string;
    description?: string;
    priority: string;
    dueDate: string;
    dueTime: string;
    dueDateTime?: string;
    isTestAlarm?: boolean;
  }): Promise<{ started: boolean }>;

  stopAlarm(options?: { taskId?: string }): Promise<{ stopped: boolean }>;

  snoozeAlarm(options: {
    minutes?: number;
    triggerAtMillis?: number;
    taskId?: string;
    title?: string;
    description?: string;
    priority?: string;
    dueDate?: string;
    dueTime?: string;
    dueDateTime?: string;
  }): Promise<{ snoozed: boolean; snoozeMinutes: number; nextTriggerMillis: number }>;

  isAlarmRinging(): Promise<NativeTaskAlarmRingingState>;

  sendNotification(options: {
    title: string;
    body: string;
    id?: number;
    taskId?: string;
  }): Promise<{ sent: boolean }>;

  scheduleNotification(options: {
    notifId: string;
    title: string;
    body: string;
    triggerAtMillis: number;
    taskId?: string;
  }): Promise<{ scheduled: boolean }>;

  checkPermissions(): Promise<NativeTaskAlarmPermissions>;
  requestNotificationPermission(): Promise<{ requested: boolean; alreadyGranted?: boolean }>;
  openNotificationSettings(): Promise<{ opened: boolean }>;
  requestOverlayPermission(): Promise<{ openedSettings?: boolean; alreadyGranted?: boolean }>;
  requestExactAlarmPermission(): Promise<{ openedSettings?: boolean; alreadyGranted?: boolean }>;
  requestBatteryOptimizationExemption(): Promise<{ openedSettings?: boolean; alreadyGranted?: boolean }>;
  startCustomAudioUpload(options?: { soundName?: string }): Promise<{ ready: boolean }>;
  appendCustomAudioChunk(options: { chunk: string; isLast: boolean }): Promise<{ saved: boolean; isComplete: boolean; size?: number }>;
  setCustomAlarmAudio(options: { base64: string; soundName?: string }): Promise<{ saved: boolean; size: number }>;
  clearCustomAlarmAudio(): Promise<{ cleared: boolean }>;
}

const TaskAlarm = registerPlugin<TaskAlarmPluginInterface>('TaskAlarm');

const callNative = async <T = any>(methodName: string, options: any = {}): Promise<T> => {
  const win = typeof window !== 'undefined' ? (window as any) : null;
  const cap = win?.Capacitor;

  if (cap && typeof cap.nativePromise === 'function') {
    return await cap.nativePromise('TaskAlarm', methodName, options);
  }
  if (cap?.Plugins?.TaskAlarm && typeof cap.Plugins.TaskAlarm[methodName] === 'function') {
    return await cap.Plugins.TaskAlarm[methodName](options);
  }
  if (TaskAlarm && typeof (TaskAlarm as any)[methodName] === 'function') {
    return await (TaskAlarm as any)[methodName](options);
  }

  throw new Error(`TaskAlarm.${methodName} is not available on this platform.`);
};

export const isNativeApp = (): boolean => {
  return Capacitor.isNativePlatform();
};

export const armNativeTaskAlarm = async (options: {
  taskId: string;
  title: string;
  description?: string;
  priority: string;
  dueDate: string;
  dueTime: string;
  dueDateTime?: string;
  triggerAtMillis: number;
  isSnoozed?: boolean;
}) => {
  if (!isNativeApp()) return null;
  try {
    return await callNative('armTaskAlarm', options);
  } catch (e) {
    console.warn('[NativeTaskAlarm] armTaskAlarm failed:', e);
    return null;
  }
};

export const syncNativeTaskAlarms = async (
  tasks: Array<{
    taskId: string;
    title: string;
    description?: string;
    priority: string;
    dueDate: string;
    dueTime: string;
    dueDateTime?: string;
    triggerAtMillis: number;
    reminderTriggerMillis?: number;
    reminderTitle?: string;
    reminderBody?: string;
  }>
) => {
  if (!isNativeApp()) return null;
  try {
    return await callNative('syncTaskAlarms', { tasks });
  } catch (e) {
    console.warn('[NativeTaskAlarm] syncTaskAlarms failed:', e);
    return null;
  }
};

export const cancelNativeTaskAlarm = async (taskId?: string) => {
  if (!isNativeApp()) return null;
  try {
    return await callNative('cancelTaskAlarm', taskId ? { taskId } : {});
  } catch (e) {
    console.warn('[NativeTaskAlarm] cancelTaskAlarm failed:', e);
    return null;
  }
};

export const startNativeTaskAlarm = async (options: {
  taskId: string;
  title: string;
  description?: string;
  priority: string;
  dueDate: string;
  dueTime: string;
  dueDateTime?: string;
  isTestAlarm?: boolean;
}) => {
  if (!isNativeApp()) return null;
  try {
    return await callNative('startAlarm', options);
  } catch (e) {
    console.warn('[NativeTaskAlarm] startAlarm failed:', e);
    return null;
  }
};

export const stopNativeTaskAlarm = async (taskId?: string) => {
  if (!isNativeApp()) return null;
  try {
    return await callNative('stopAlarm', taskId ? { taskId } : {});
  } catch (e) {
    console.warn('[NativeTaskAlarm] stopAlarm failed:', e);
    return null;
  }
};

export const snoozeNativeTaskAlarm = async (options: {
  minutes?: number;
  triggerAtMillis?: number;
  taskId?: string;
  title?: string;
  description?: string;
  priority?: string;
  dueDate?: string;
  dueTime?: string;
  dueDateTime?: string;
}) => {
  if (!isNativeApp()) return null;
  try {
    return await callNative('snoozeAlarm', options);
  } catch (e) {
    console.warn('[NativeTaskAlarm] snoozeAlarm failed:', e);
    return null;
  }
};

export const checkNativeAlarmRinging = async (): Promise<NativeTaskAlarmRingingState | null> => {
  if (!isNativeApp()) return null;
  try {
    return await callNative<NativeTaskAlarmRingingState>('isAlarmRinging');
  } catch {
    return null;
  }
};

export const sendNativeNotification = async (
  title: string,
  body: string,
  id: number = 7701,
  taskId: string = ''
): Promise<boolean> => {
  if (!isNativeApp()) return false;
  try {
    await callNative('sendNotification', { title, body, id, taskId });
    return true;
  } catch (e) {
    console.warn('[NativeTaskAlarm] sendNotification failed:', e);
    return false;
  }
};

export const scheduleNativeNotification = async (options: {
  notifId: string;
  title: string;
  body: string;
  triggerAtMillis: number;
  taskId?: string;
}) => {
  if (!isNativeApp()) return null;
  try {
    return await callNative('scheduleNotification', options);
  } catch (e) {
    console.warn('[NativeTaskAlarm] scheduleNotification failed:', e);
    return null;
  }
};

export const checkNativeAlarmPermissions = async (): Promise<NativeTaskAlarmPermissions | null> => {
  if (!isNativeApp()) return null;
  try {
    return await callNative<NativeTaskAlarmPermissions>('checkPermissions');
  } catch {
    return null;
  }
};

export const requestNativeNotificationPermission = async () => {
  if (!isNativeApp()) return null;
  try {
    return await callNative('requestNotificationPermission');
  } catch {
    return null;
  }
};

export const openNativeNotificationSettings = async () => {
  if (!isNativeApp()) return null;
  try {
    return await callNative('openNotificationSettings');
  } catch {
    return null;
  }
};

export const requestNativeOverlayPermission = async () => {
  if (!isNativeApp()) return null;
  try {
    return await callNative('requestOverlayPermission');
  } catch {
    return null;
  }
};

export const requestNativeExactAlarmPermission = async () => {
  if (!isNativeApp()) return null;
  try {
    return await callNative('requestExactAlarmPermission');
  } catch {
    return null;
  }
};

export const requestNativeBatteryOptimizationExemption = async () => {
  if (!isNativeApp()) return null;
  try {
    return await callNative('requestBatteryOptimizationExemption');
  } catch {
    return null;
  }
};

export const syncCustomAudioToNative = async (blob: Blob, soundName?: string): Promise<boolean> => {
  if (!isNativeApp()) return false;
  try {
    await callNative('startCustomAudioUpload', { soundName: soundName || 'Custom Ringtone' });

    const totalBytes = blob.size;
    const CHUNK_SIZE = 128 * 1024;
    let offset = 0;

    while (offset < totalBytes) {
      const end = Math.min(offset + CHUNK_SIZE, totalBytes);
      const chunkBlob = blob.slice(offset, end);
      const isLast = end >= totalBytes;

      const chunkBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const res = (reader.result as string) || '';
          const b64 = res.includes(',') ? res.split(',')[1] : res;
          resolve(b64);
        };
        reader.onerror = () => reject(new Error('FileReader read error'));
        reader.readAsDataURL(chunkBlob);
      });

      await callNative('appendCustomAudioChunk', { chunk: chunkBase64, isLast });
      offset = end;
    }
    return true;
  } catch (err) {
    console.warn('[NativeTaskAlarm] syncCustomAudioToNative failed:', err);
    return false;
  }
};

export const clearNativeCustomAudio = async (): Promise<void> => {
  if (!isNativeApp()) return;
  try {
    await callNative('clearCustomAlarmAudio');
  } catch (err) {
    console.warn('[NativeTaskAlarm] clearCustomAlarmAudio failed:', err);
  }
};
