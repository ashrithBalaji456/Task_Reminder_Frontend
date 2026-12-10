import { Priority } from '../types';
import { isNativeApp, startNativeTaskAlarm, stopNativeTaskAlarm } from './nativeTaskAlarmBridge';

export interface ActiveTaskAlarmInfo {
  isPlaying: boolean;
  taskId: string;
  title: string;
  description?: string;
  priority: Priority;
  dueDate: string;
  dueTime: string;
  dueDateTime?: string;
  isSnoozed?: boolean;
  isTestAlarm?: boolean;
  startedAt?: number;
}

class TaskAlarmAudioService {
  private audioCtx: AudioContext | null = null;
  private isAlarmPlaying = false;
  private alarmInterval: any = null;
  private vibrationInterval: any = null;
  private wakeLockSentinel: any = null;
  private currentAlarmInfo: ActiveTaskAlarmInfo | null = null;

  getActiveAlarmInfo(): ActiveTaskAlarmInfo | null {
    return this.currentAlarmInfo;
  }

  private getAudioContext(): AudioContext {
    if (!this.audioCtx) {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      this.audioCtx = new AudioContextClass();
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  async acquireWakeLock(): Promise<void> {
    try {
      if ('wakeLock' in navigator && (navigator as any).wakeLock?.request) {
        this.wakeLockSentinel = await (navigator as any).wakeLock.request('screen');
      }
    } catch {
      // Ignore if unsupported
    }
  }

  releaseWakeLock(): void {
    try {
      if (this.wakeLockSentinel) {
        this.wakeLockSentinel.release();
        this.wakeLockSentinel = null;
      }
    } catch {
      // Ignore
    }
  }

  private playAlarmChimePulse(priority: Priority = 'MEDIUM'): void {
    try {
      const ctx = this.getAudioContext();
      const now = ctx.currentTime;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      if (priority === 'HIGH') {
        osc1.type = 'sawtooth';
        osc2.type = 'square';
        osc1.frequency.setValueAtTime(987.77, now); // B5
        osc1.frequency.setValueAtTime(1318.51, now + 0.18); // E6
        osc2.frequency.setValueAtTime(493.88, now);
      } else {
        osc1.type = 'square';
        osc2.type = 'triangle';
        osc1.frequency.setValueAtTime(880, now); // A5
        osc1.frequency.setValueAtTime(1174.66, now + 0.18); // D6
        osc2.frequency.setValueAtTime(440, now);
      }

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.6, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.42);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.44);
      osc2.stop(now + 0.44);
    } catch {
      // Autoplay blocked in browser tab until user gesture
    }
  }

  startContinuousAlarm(options: Omit<ActiveTaskAlarmInfo, 'isPlaying'>): void {
    if (this.isAlarmPlaying && this.currentAlarmInfo?.taskId === options.taskId) {
      return;
    }

    this.stopLocalLoopsOnly();
    this.isAlarmPlaying = true;
    this.acquireWakeLock();

    const info: ActiveTaskAlarmInfo = {
      ...options,
      isPlaying: true,
      startedAt: Date.now(),
    };
    this.currentAlarmInfo = info;

    if (isNativeApp()) {
      // Native Android Foreground Service owns hardware STREAM_ALARM playback & vibration
      startNativeTaskAlarm({
        taskId: options.taskId,
        title: options.title,
        description: options.description,
        priority: options.priority,
        dueDate: options.dueDate,
        dueTime: options.dueTime,
        dueDateTime: options.dueDateTime,
        isTestAlarm: options.isTestAlarm,
      });
    } else {
      // Web Browser Audio + Vibration + Notification
      this.playAlarmChimePulse(options.priority);
      this.alarmInterval = setInterval(() => {
        if (!this.isAlarmPlaying) return;
        this.playAlarmChimePulse(options.priority);
      }, 750);

      if ('vibrate' in navigator) {
        try {
          navigator.vibrate([500, 200, 500, 200, 800]);
          this.vibrationInterval = setInterval(() => {
            if (!this.isAlarmPlaying) return;
            navigator.vibrate([500, 200, 500, 200, 800]);
          }, 2600);
        } catch {}
      }

      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        try {
          const prioIcon = options.priority === 'HIGH' ? '🔴' : options.priority === 'LOW' ? '🟢' : '🟡';
          new Notification(`⏰ ${options.title} (${prioIcon} ${options.priority})`, {
            body: `Task due at ${options.dueTime || 'now'} — Tap to open, Stop, or Snooze.`,
            icon: '/pwa-192x192.png',
            tag: `task-alarm-${options.taskId}`,
            requireInteraction: true,
          });
        } catch {}
      }
    }

    this.broadcastState(info);
  }

  private stopLocalLoopsOnly(): void {
    if (this.alarmInterval) {
      clearInterval(this.alarmInterval);
      this.alarmInterval = null;
    }
    if (this.vibrationInterval) {
      clearInterval(this.vibrationInterval);
      this.vibrationInterval = null;
    }
    if (!isNativeApp() && 'vibrate' in navigator) {
      try {
        navigator.vibrate(0);
      } catch {}
    }
    this.releaseWakeLock();
  }

  stopAlarm(taskId?: string): void {
    this.isAlarmPlaying = false;
    this.stopLocalLoopsOnly();
    this.currentAlarmInfo = null;

    if (isNativeApp()) {
      stopNativeTaskAlarm(taskId);
    }

    this.broadcastState(null);
  }

  private broadcastState(info: ActiveTaskAlarmInfo | null): void {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('task-alarm-state', { detail: info }));
    }
  }
}

export const taskAlarmAudioService = new TaskAlarmAudioService();
export default taskAlarmAudioService;
