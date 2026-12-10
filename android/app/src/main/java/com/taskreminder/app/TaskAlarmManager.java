package com.taskreminder.app;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;

import androidx.core.app.NotificationCompat;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;

/**
 * TaskAlarmManager:
 * Manages exact native Android alarms & reminder notifications for Daily Planner tasks.
 * Persists armed alarms in SharedPreferences so they survive app kills and device reboots.
 */
public class TaskAlarmManager {

    private static final String TAG = "TaskAlarmManager";
    public static final String PREFS_NAME = "task_reminder_alarm_prefs";
    public static final String PREF_ALARMS_MAP = "task_alarms_map_json";
    public static final String PREF_NOTIFS_MAP = "task_notifs_map_json";
    public static final String REMINDER_CHANNEL_ID = "task_reminder_alerts_v1";
    public static final String REMINDER_CHANNEL_NAME = "Task Reminders & Alerts";

    private static TaskAlarmManager instance;

    public static synchronized TaskAlarmManager getInstance() {
        if (instance == null) {
            instance = new TaskAlarmManager();
        }
        return instance;
    }

    public static int getAlarmReqCode(String taskId) {
        String key = "ALARM_" + (taskId != null ? taskId : "0");
        return 10000 + (Math.abs(key.hashCode()) % 30000);
    }

    public static int getPreWakeReqCode(String taskId) {
        String key = "PREWAKE_" + (taskId != null ? taskId : "0");
        return 40000 + (Math.abs(key.hashCode()) % 30000);
    }

    public static int getNotifReqCode(String notifId) {
        String key = "NOTIF_" + (notifId != null ? notifId : "0");
        return 70000 + (Math.abs(key.hashCode()) % 25000);
    }

    public static JSONObject getJsonMap(SharedPreferences prefs, String key) {
        try {
            String raw = prefs.getString(key, "{}");
            return new JSONObject(raw != null ? raw : "{}");
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    public synchronized void armTaskAlarm(
            Context context,
            String taskId,
            String title,
            String description,
            String priority,
            String dueDate,
            String dueTime,
            String dueDateTime,
            long triggerAtMillis,
            boolean isSnoozed
    ) {
        if (taskId == null || taskId.trim().isEmpty()) return;

        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        JSONObject alarmsMap = getJsonMap(prefs, PREF_ALARMS_MAP);

        long now = System.currentTimeMillis();
        if (triggerAtMillis <= now - 5000L) {
            Log.d(TAG, "Skipping past alarm for task " + taskId + " (" + title + ")");
            return;
        }

        try {
            JSONObject obj = new JSONObject();
            obj.put("taskId", taskId);
            obj.put("title", title != null ? title : "Task Reminder");
            obj.put("description", description != null ? description : "");
            obj.put("priority", priority != null ? priority : "MEDIUM");
            obj.put("dueDate", dueDate != null ? dueDate : "");
            obj.put("dueTime", dueTime != null ? dueTime : "");
            obj.put("dueDateTime", dueDateTime != null ? dueDateTime : "");
            obj.put("triggerAtMillis", triggerAtMillis);
            obj.put("isSnoozed", isSnoozed);
            obj.put("armedAt", now);

            alarmsMap.put(taskId, obj);
            prefs.edit().putString(PREF_ALARMS_MAP, alarmsMap.toString()).apply();

            scheduleExactAlarmClock(context, taskId, title, description, priority, dueDate, dueTime, dueDateTime, triggerAtMillis, isSnoozed, false);
        } catch (Exception e) {
            Log.e(TAG, "Failed arming alarm for task " + taskId, e);
        }
    }

    public void scheduleExactAlarmClock(
            Context context,
            String taskId,
            String title,
            String description,
            String priority,
            String dueDate,
            String dueTime,
            String dueDateTime,
            long triggerAtMillis,
            boolean isSnoozed,
            boolean isTestAlarm
    ) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;

        int reqCode = getAlarmReqCode(taskId);
        Intent intent = new Intent(context, TaskAlarmReceiver.class);
        intent.setAction("com.taskreminder.app.ACTION_TASK_ALARM");
        intent.putExtra("taskId", taskId);
        intent.putExtra("title", title != null ? title : "Task Reminder");
        intent.putExtra("description", description != null ? description : "");
        intent.putExtra("priority", priority != null ? priority : "MEDIUM");
        intent.putExtra("dueDate", dueDate != null ? dueDate : "");
        intent.putExtra("dueTime", dueTime != null ? dueTime : "");
        intent.putExtra("dueDateTime", dueDateTime != null ? dueDateTime : "");
        intent.putExtra("isSnoozed", isSnoozed);
        intent.putExtra("isTestAlarm", isTestAlarm);

        PendingIntent pendingIntent = PendingIntent.getBroadcast(
            context,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent showIntent = new Intent(context, MainActivity.class);
        showIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        showIntent.putExtra("from_alarm", true);
        showIntent.putExtra("taskId", taskId);
        PendingIntent showPendingIntent = PendingIntent.getActivity(
            context,
            reqCode,
            showIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        long effectiveMillis = Math.max(System.currentTimeMillis() + 1000L, triggerAtMillis);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                AlarmManager.AlarmClockInfo info = new AlarmManager.AlarmClockInfo(effectiveMillis, showPendingIntent);
                alarmManager.setAlarmClock(info, pendingIntent);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, effectiveMillis, pendingIntent);
            } else {
                alarmManager.setExact(AlarmManager.RTC_WAKEUP, effectiveMillis, pendingIntent);
            }
            Log.d(TAG, "Scheduled exact Task Alarm [" + taskId + " - " + title + "] at " + new Date(effectiveMillis));

            // 5-second CPU pre-wakeup
            long preWakeMillis = effectiveMillis - 5000L;
            if (preWakeMillis > System.currentTimeMillis() + 1000L) {
                Intent preIntent = new Intent(context, TaskAlarmReceiver.class);
                preIntent.setAction(TaskAlarmReceiver.ACTION_PREWAKE);
                PendingIntent prePi = PendingIntent.getBroadcast(
                    context,
                    getPreWakeReqCode(taskId),
                    preIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, preWakeMillis, prePi);
                } else {
                    alarmManager.setExact(AlarmManager.RTC_WAKEUP, preWakeMillis, prePi);
                }
            }
        } catch (SecurityException se) {
            Log.w(TAG, "Exact alarm permission missing; falling back to setAndAllowWhileIdle: " + se.getMessage());
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, effectiveMillis, pendingIntent);
                } else {
                    alarmManager.set(AlarmManager.RTC_WAKEUP, effectiveMillis, pendingIntent);
                }
            } catch (Exception ignored) {}
        } catch (Exception e) {
            Log.e(TAG, "Failed scheduling exact alarm: " + e.getMessage());
        }
    }

    public synchronized void scheduleNotification(
            Context context,
            String notifId,
            String title,
            String body,
            long triggerAtMillis,
            String taskId
    ) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;
        if (triggerAtMillis <= System.currentTimeMillis()) return;

        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            JSONObject map = getJsonMap(prefs, PREF_NOTIFS_MAP);
            JSONObject obj = new JSONObject();
            obj.put("notifId", notifId);
            obj.put("title", title);
            obj.put("body", body);
            obj.put("triggerAtMillis", triggerAtMillis);
            obj.put("taskId", taskId != null ? taskId : "");
            map.put(notifId, obj);
            prefs.edit().putString(PREF_NOTIFS_MAP, map.toString()).apply();

            int reqCode = getNotifReqCode(notifId);
            Intent intent = new Intent(context, TaskAlarmReceiver.class);
            intent.setAction(TaskAlarmReceiver.ACTION_TASK_NOTIFICATION);
            intent.putExtra("notifId", notifId);
            intent.putExtra("title", title);
            intent.putExtra("body", body);
            intent.putExtra("taskId", taskId != null ? taskId : "");

            PendingIntent pi = PendingIntent.getBroadcast(
                context,
                reqCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            } else {
                alarmManager.setExact(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            }
        } catch (Exception e) {
            Log.w(TAG, "Failed scheduling notification " + notifId + ": " + e.getMessage());
        }
    }

    public synchronized void cancelScheduledNotification(Context context, String notifId) {
        if (notifId == null) return;
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            JSONObject map = getJsonMap(prefs, PREF_NOTIFS_MAP);
            if (map.has(notifId)) {
                map.remove(notifId);
                prefs.edit().putString(PREF_NOTIFS_MAP, map.toString()).apply();
            }
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                Intent intent = new Intent(context, TaskAlarmReceiver.class);
                intent.setAction(TaskAlarmReceiver.ACTION_TASK_NOTIFICATION);
                PendingIntent pi = PendingIntent.getBroadcast(
                    context,
                    getNotifReqCode(notifId),
                    intent,
                    PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
                );
                if (pi != null) {
                    am.cancel(pi);
                    pi.cancel();
                }
            }
        } catch (Exception ignored) {}
    }

    public synchronized void cancelTaskAlarm(Context context, String taskId) {
        if (taskId == null || taskId.trim().isEmpty()) return;

        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        JSONObject alarmsMap = getJsonMap(prefs, PREF_ALARMS_MAP);
        alarmsMap.remove(taskId);
        prefs.edit().putString(PREF_ALARMS_MAP, alarmsMap.toString()).apply();

        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager != null) {
            Intent intent = new Intent(context, TaskAlarmReceiver.class);
            intent.setAction("com.taskreminder.app.ACTION_TASK_ALARM");
            PendingIntent pi = PendingIntent.getBroadcast(
                context,
                getAlarmReqCode(taskId),
                intent,
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
            );
            if (pi != null) {
                alarmManager.cancel(pi);
                pi.cancel();
            }

            Intent preIntent = new Intent(context, TaskAlarmReceiver.class);
            preIntent.setAction(TaskAlarmReceiver.ACTION_PREWAKE);
            PendingIntent prePi = PendingIntent.getBroadcast(
                context,
                getPreWakeReqCode(taskId),
                preIntent,
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
            );
            if (prePi != null) {
                alarmManager.cancel(prePi);
                prePi.cancel();
            }
        }
        cancelScheduledNotification(context, "reminder_" + taskId);
        Log.d(TAG, "Cancelled task alarm for ID [" + taskId + "]");
    }

    public synchronized void cancelAllAlarms(Context context) {
        List<JSONObject> active = getActiveAlarms(context);
        for (JSONObject obj : active) {
            String tid = obj.optString("taskId", "");
            if (!tid.isEmpty()) {
                cancelTaskAlarm(context, tid);
            }
        }
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(PREF_ALARMS_MAP, "{}").apply();
    }

    public synchronized List<JSONObject> getActiveAlarms(Context context) {
        List<JSONObject> list = new ArrayList<>();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        JSONObject map = getJsonMap(prefs, PREF_ALARMS_MAP);
        Iterator<String> keys = map.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            JSONObject obj = map.optJSONObject(key);
            if (obj != null) {
                list.add(obj);
            }
        }
        return list;
    }

    public synchronized List<JSONObject> getScheduledNotifications(Context context) {
        List<JSONObject> list = new ArrayList<>();
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        JSONObject map = getJsonMap(prefs, PREF_NOTIFS_MAP);
        Iterator<String> keys = map.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            JSONObject obj = map.optJSONObject(key);
            if (obj != null) {
                list.add(obj);
            }
        }
        return list;
    }

    public static void postSystemNotification(Context context, String title, String body, int notificationId, String taskId) {
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                REMINDER_CHANNEL_ID,
                REMINDER_CHANNEL_NAME,
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Daily Planner task reminders and urgent alerts");
            channel.enableVibration(true);
            channel.setVibrationPattern(new long[]{0, 350, 150, 350});
            channel.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(channel);
        }

        Intent mainIntent = new Intent(context, MainActivity.class);
        mainIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (taskId != null && !taskId.isEmpty()) {
            mainIntent.putExtra("taskId", taskId);
        }
        PendingIntent pi = PendingIntent.getActivity(
            context,
            notificationId,
            mainIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        int iconRes = context.getApplicationInfo().icon != 0
                ? context.getApplicationInfo().icon
                : android.R.drawable.ic_dialog_info;

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, REMINDER_CHANNEL_ID)
            .setSmallIcon(iconRes)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .setVibrate(new long[]{0, 350, 150, 350});

        nm.notify(notificationId, builder.build());
    }

    public static String formatTimeLabel(long epochMillis) {
        try {
            SimpleDateFormat sdf = new SimpleDateFormat("hh:mm a", Locale.getDefault());
            return sdf.format(new Date(epochMillis));
        } catch (Exception e) {
            return "";
        }
    }
}
