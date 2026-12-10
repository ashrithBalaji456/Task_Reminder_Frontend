package com.taskreminder.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.PowerManager;
import android.util.Log;

import org.json.JSONObject;

import java.util.List;

public class TaskAlarmReceiver extends BroadcastReceiver {

    private static final String TAG = "TaskAlarmReceiver";
    public static final String ACTION_PREWAKE = "com.taskreminder.app.ACTION_PREWAKE";
    public static final String ACTION_TASK_NOTIFICATION = "com.taskreminder.app.ACTION_TASK_NOTIFICATION";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();

        // 1. Re-schedule armed alarms and notifications cleanly after reboot
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)) {
            Log.d(TAG, "Device rebooted — rescheduling armed task alarms.");
            long now = System.currentTimeMillis();
            try {
                List<JSONObject> alarms = TaskAlarmManager.getInstance().getActiveAlarms(context);
                for (JSONObject alarm : alarms) {
                    String tid = alarm.optString("taskId", "");
                    long targetMs = alarm.optLong("triggerAtMillis", 0L);
                    if (!tid.isEmpty() && targetMs > now - 5 * 60 * 1000L) {
                        TaskAlarmManager.getInstance().scheduleExactAlarmClock(
                            context,
                            tid,
                            alarm.optString("title", "Task Reminder"),
                            alarm.optString("description", ""),
                            alarm.optString("priority", "MEDIUM"),
                            alarm.optString("dueDate", ""),
                            alarm.optString("dueTime", ""),
                            alarm.optString("dueDateTime", ""),
                            Math.max(now + 10000L, targetMs),
                            alarm.optBoolean("isSnoozed", false),
                            false
                        );
                    }
                }
                List<JSONObject> notifs = TaskAlarmManager.getInstance().getScheduledNotifications(context);
                for (JSONObject notif : notifs) {
                    String nid = notif.optString("notifId", "");
                    long targetMs = notif.optLong("triggerAtMillis", 0L);
                    if (!nid.isEmpty() && targetMs > now) {
                        TaskAlarmManager.getInstance().scheduleNotification(
                            context,
                            nid,
                            notif.optString("title", "Task Reminder"),
                            notif.optString("body", ""),
                            targetMs,
                            notif.optString("taskId", "")
                        );
                    }
                }
            } catch (Exception e) {
                Log.w(TAG, "BOOT_COMPLETED reschedule error: " + e.getMessage());
            }
            return;
        }

        // 2. Pre-wakeup CPU warm-up
        if (ACTION_PREWAKE.equals(action)) {
            try {
                PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    PowerManager.WakeLock cpuLock = pm.newWakeLock(
                        PowerManager.PARTIAL_WAKE_LOCK,
                        "taskreminder:prewake_cpu"
                    );
                    cpuLock.acquire(12000L);
                }
            } catch (Exception ignored) {}
            return;
        }

        // 3. Standard scheduled notification (e.g., 10 mins before task due time)
        if (ACTION_TASK_NOTIFICATION.equals(action)) {
            String notifId = intent.getStringExtra("notifId");
            String title = intent.getStringExtra("title");
            String body = intent.getStringExtra("body");
            String taskId = intent.getStringExtra("taskId");
            if (title != null && body != null) {
                int idHash = notifId != null ? (3000 + Math.abs(notifId.hashCode()) % 3000) : 7702;
                TaskAlarmManager.postSystemNotification(context, title, body, idHash, taskId);
            }
            if (notifId != null) {
                TaskAlarmManager.getInstance().cancelScheduledNotification(context, notifId);
            }
            return;
        }

        // 4. Exact Task Timer Alarm Trigger
        String taskId = intent.getStringExtra("taskId");
        boolean isTestAlarm = intent.getBooleanExtra("isTestAlarm", false);

        if (!isTestAlarm) {
            if (taskId == null || taskId.trim().isEmpty()) {
                Log.w(TAG, "Aborting task alarm with missing taskId");
                return;
            }
            SharedPreferences prefs = context.getSharedPreferences(TaskAlarmManager.PREFS_NAME, Context.MODE_PRIVATE);
            JSONObject alarmsMap = TaskAlarmManager.getJsonMap(prefs, TaskAlarmManager.PREF_ALARMS_MAP);
            if (!alarmsMap.has(taskId)) {
                Log.w(TAG, "Aborting alarm for task [" + taskId + "]: already completed or cancelled.");
                return;
            }
        }

        // Wake CPU and screen
        try {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                PowerManager.WakeLock cpuLock = pm.newWakeLock(
                    PowerManager.PARTIAL_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP,
                    "taskreminder:alarm_receiver_cpu"
                );
                cpuLock.acquire(20000L);

                PowerManager.WakeLock screenLock = pm.newWakeLock(
                    PowerManager.SCREEN_BRIGHT_WAKE_LOCK |
                    PowerManager.ACQUIRE_CAUSES_WAKEUP |
                    PowerManager.ON_AFTER_RELEASE,
                    "taskreminder:alarm_receiver_screen"
                );
                screenLock.acquire(10000L);
            }
        } catch (Exception ex) {
            Log.w(TAG, "WakeLock warning: " + ex.getMessage());
        }

        Intent serviceIntent = new Intent(context, TaskAlarmForegroundService.class);
        serviceIntent.putExtra("taskId", taskId);
        serviceIntent.putExtra("title", intent.getStringExtra("title"));
        serviceIntent.putExtra("description", intent.getStringExtra("description"));
        serviceIntent.putExtra("priority", intent.getStringExtra("priority"));
        serviceIntent.putExtra("dueDate", intent.getStringExtra("dueDate"));
        serviceIntent.putExtra("dueTime", intent.getStringExtra("dueTime"));
        serviceIntent.putExtra("dueDateTime", intent.getStringExtra("dueDateTime"));
        serviceIntent.putExtra("isSnoozed", intent.getBooleanExtra("isSnoozed", false));
        serviceIntent.putExtra("isTestAlarm", isTestAlarm);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent);
            } else {
                context.startService(serviceIntent);
            }
        } catch (Exception ex) {
            Log.e(TAG, "Failed starting TaskAlarmForegroundService: " + ex.getMessage());
            TaskAlarmSoundPlayer.getInstance().startAlarm(context);
        }
    }
}
