import React, { useState, useEffect } from 'react';
import { Bell, ShieldCheck, CheckCircle2, Smartphone, BatteryCharging, AlarmClock, ExternalLink, ArrowRight, X } from 'lucide-react';
import { pushNotificationService } from '../../pwa/notifications/pushNotificationService';
import { preferencesApi } from '../../api/preferences.api';
import {
  isNativeApp,
  checkNativeAlarmPermissions,
  requestNativeNotificationPermission,
  openNativeNotificationSettings,
  requestNativeOverlayPermission,
  requestNativeExactAlarmPermission,
  requestNativeBatteryOptimizationExemption,
  NativeTaskAlarmPermissions,
} from '../../utils/nativeTaskAlarmBridge';

interface NotificationPromptModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export const NotificationPromptModal: React.FC<NotificationPromptModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [nativePerms, setNativePerms] = useState<NativeTaskAlarmPermissions | null>(null);

  const native = isNativeApp();

  useEffect(() => {
    if (!isOpen || !native) return;

    const refreshPerms = async () => {
      const perms = await checkNativeAlarmPermissions();
      if (perms) {
        setNativePerms(perms);
        if (perms.notifications && perms.overlay && perms.exactAlarm && perms.batteryOptimization) {
          if (onSuccess) onSuccess();
          onClose();
        }
      }
    };

    refreshPerms();
    const interval = setInterval(refreshPerms, 2000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshPerms();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isOpen, native, onClose, onSuccess]);

  if (!isOpen) return null;

  const handleTurnOnWeb = async () => {
    setErrorMessage(null);

    let perm: NotificationPermission = 'default';
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        perm = await Notification.requestPermission();
      } catch (e) {
        console.warn('Error during Notification.requestPermission():', e);
      }
    }

    if (perm !== 'granted') {
      if (perm === 'denied') {
        setErrorMessage('Notification permission was blocked in browser settings. Please allow notifications for this origin.');
      } else {
        setErrorMessage(`Notification permission was not granted (Permission state: '${perm}').`);
      }
      return;
    }

    setIsLoading(true);
    try {
      await pushNotificationService.subscribeToPushNotifications();

      try {
        await preferencesApi.updateUserPreferences({ pushNotificationEnabled: true });
      } catch {}

      if (onSuccess) onSuccess();
      onClose();
    } catch (err: any) {
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'denied') {
        setErrorMessage('Notification permission was blocked in browser settings.');
      } else {
        setErrorMessage(err?.message || 'Failed to enable push notifications.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleNotNow = () => {
    sessionStorage.setItem('notification_prompt_dismissed', 'true');
    onClose();
  };

  if (native) {
    return (
      <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
        <div className="relative w-full max-w-md overflow-hidden rounded-3xl bg-slate-900 border border-purple-500/40 p-5 sm:p-6 shadow-2xl text-white space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-purple-500/20 border border-purple-400/30 flex items-center justify-center text-purple-300 shrink-0">
                <Bell className="w-5 h-5 animate-pulse" />
              </div>
              <div>
                <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-purple-500/20 text-purple-300 border border-purple-500/30 mb-0.5">
                  <ShieldCheck className="w-3 h-3" />
                  <span>Android Alarm Setup</span>
                </div>
                <h3 className="text-base font-black text-white">Enable Notifications &amp; Alarms</h3>
              </div>
            </div>
            <button
              type="button"
              onClick={handleNotNow}
              className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            Allow these permissions so task notifications and ringing alarms wake your phone reliably even when the app is closed or locked:
          </p>

          <div className="space-y-2.5">
            {/* 1. Notifications */}
            <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Bell className="w-4 h-4 text-purple-400 shrink-0" />
                <div>
                  <h4 className="text-xs font-bold text-white">1. Mobile Notifications</h4>
                  <p className="text-[10px] text-slate-400">Heads-up task reminders &amp; alarm controls</p>
                </div>
              </div>
              {nativePerms?.notifications ? (
                <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1 bg-emerald-500/10 px-2 py-1 rounded-lg border border-emerald-500/30">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Granted
                </span>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await requestNativeNotificationPermission();
                    if (!res?.alreadyGranted) {
                      setTimeout(async () => {
                        const p = await checkNativeAlarmPermissions();
                        if (!p?.notifications) {
                          openNativeNotificationSettings();
                        }
                      }, 800);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-rose-500 to-purple-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <span>Allow</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* 2. Exact Alarms */}
            <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlarmClock className="w-4 h-4 text-rose-400 shrink-0" />
                <div>
                  <h4 className="text-xs font-bold text-white">2. Exact Alarm Timing</h4>
                  <p className="text-[10px] text-slate-400">Rings at exact task timer &amp; snooze time</p>
                </div>
              </div>
              {nativePerms?.exactAlarm ? (
                <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1 bg-emerald-500/10 px-2 py-1 rounded-lg border border-emerald-500/30">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Granted
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => requestNativeExactAlarmPermission()}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/40 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <span>Enable</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* 3. Display Over Other Apps */}
            <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <h4 className="text-xs font-bold text-white">3. Display Over Other Apps</h4>
                  <p className="text-[10px] text-slate-400">Shows Stop &amp; Snooze screen over lock screen</p>
                </div>
              </div>
              {nativePerms?.overlay ? (
                <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1 bg-emerald-500/10 px-2 py-1 rounded-lg border border-emerald-500/30">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Granted
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => requestNativeOverlayPermission()}
                  className="px-3 py-1.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <span>Enable</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* 4. Unrestricted Battery */}
            <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <BatteryCharging className="w-4 h-4 text-emerald-400 shrink-0" />
                <div>
                  <h4 className="text-xs font-bold text-white">4. Unrestricted Battery</h4>
                  <p className="text-[10px] text-slate-400">Prevents Android Doze from delaying alarms</p>
                </div>
              </div>
              {nativePerms?.batteryOptimization ? (
                <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1 bg-emerald-500/10 px-2 py-1 rounded-lg border border-emerald-500/30">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Granted
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => requestNativeBatteryOptimizationExemption()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <span>Allow</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleNotNow}
            className="w-full py-2.5 text-slate-400 hover:text-white text-xs font-bold cursor-pointer"
          >
            Done / Remind Me Later
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in">
      <div className="relative w-full max-w-sm overflow-hidden rounded-3xl bg-slate-900 border border-slate-800 p-6 sm:p-8 shadow-2xl text-center text-white transform transition-all animate-scale-up">
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-48 h-48 bg-gradient-to-tr from-pink-500 to-purple-600 rounded-full blur-3xl opacity-30 pointer-events-none" />

        <div className="relative mx-auto mb-6 w-32 h-32 flex items-center justify-center">
          <div className="w-28 h-28 rounded-2xl bg-gradient-to-b from-slate-800 to-slate-900 border border-slate-700/60 shadow-xl flex flex-col items-center justify-center p-3 relative overflow-hidden">
            <div className="w-10 h-1 bg-slate-700 rounded-full mb-3" />
            <div className="w-full bg-slate-800/90 border border-purple-500/30 rounded-xl p-2.5 flex items-center justify-center gap-2 shadow-lg mb-2">
              <span className="text-lg animate-bounce">⏰</span>
              <span className="text-lg">🌸</span>
              <span className="text-lg">🔔</span>
            </div>
            <div className="w-12 h-6 bg-gradient-to-r from-pink-500 to-purple-600 rounded-full p-0.5 flex items-center justify-end shadow-inner">
              <div className="w-5 h-5 bg-white rounded-full shadow-md transform transition-transform" />
            </div>
          </div>
        </div>

        <h3 className="text-2xl font-extrabold text-white tracking-tight mb-2">
          Your notifications are off
        </h3>
        <p className="text-sm text-slate-400 leading-relaxed mb-6">
          Don't miss urgent task reminders, daily productivity alerts, and scheduled report updates.
        </p>

        {errorMessage && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-medium">
            {errorMessage}
          </div>
        )}

        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={handleTurnOnWeb}
            disabled={isLoading}
            className="w-full py-3.5 px-6 rounded-2xl font-bold bg-gradient-to-r from-indigo-500 via-purple-600 to-pink-500 text-white shadow-lg shadow-purple-500/25 hover:shadow-purple-500/40 hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {isLoading ? (
              <>
                <svg className="animate-spin h-5 w-5 text-white" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
                <span>Enabling...</span>
              </>
            ) : (
              <span>Turn on</span>
            )}
          </button>

          <button
            type="button"
            onClick={handleNotNow}
            disabled={isLoading}
            className="w-full py-2.5 text-slate-400 hover:text-white text-sm font-semibold transition-colors"
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
};
