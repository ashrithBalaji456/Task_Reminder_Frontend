package com.taskreminder.app;

import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

/**
 * TaskAlarmForegroundService:
 * Continuous foreground alarm service so task alarms ring reliably even when
 * the screen is locked or the app is closed.
 */
public class TaskAlarmForegroundService extends Service {

    public static final String CHANNEL_ID = "task_reminder_urgent_alarm_v1";
    public static final String CHANNEL_NAME = "Task Timer Alarms";
    public static final int NOTIFICATION_ID = 9901;
    public static final String ACTION_STOP = "com.taskreminder.app.ACTION_STOP_FOREGROUND_ALARM";
    private static final String TAG = "TaskAlarmForegroundSvc";

    private PowerManager.WakeLock wakeLock;
    private PowerManager.WakeLock screenWakeLock;
    private android.media.session.MediaSession mediaSession;

    @Override
    public void onCreate() {
        super.onCreate();
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP,
                "taskreminder:alarm_fg_wakelock"
            );
            wakeLock.acquire(15 * 60 * 1000L);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            try {
                mediaSession = new android.media.session.MediaSession(this, "TaskReminderAlarmSession");
                android.media.session.PlaybackState.Builder pb = new android.media.session.PlaybackState.Builder()
                    .setState(android.media.session.PlaybackState.STATE_PLAYING, android.media.session.PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1.0f)
                    .setActions(android.media.session.PlaybackState.ACTION_PLAY | android.media.session.PlaybackState.ACTION_PAUSE | android.media.session.PlaybackState.ACTION_STOP);
                mediaSession.setPlaybackState(pb.build());
                mediaSession.setActive(true);
            } catch (Exception ex) {
                Log.w(TAG, "MediaSession setup: " + ex.getMessage());
            }
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            stopSelf();
            return START_NOT_STICKY;
        }

        if (ACTION_STOP.equals(intent.getAction())) {
            stopAlarm();
            return START_NOT_STICKY;
        }

        String taskId = intent.getStringExtra("taskId");
        String title = intent.getStringExtra("title");
        String description = intent.getStringExtra("description");
        String priority = intent.getStringExtra("priority");
        String dueDate = intent.getStringExtra("dueDate");
        String dueTime = intent.getStringExtra("dueTime");
        String dueDateTime = intent.getStringExtra("dueDateTime");
        boolean isSnoozed = intent.getBooleanExtra("isSnoozed", false);
        boolean isTestAlarm = intent.getBooleanExtra("isTestAlarm", false);

        if (!isTestAlarm && (taskId == null || taskId.trim().isEmpty())) {
            Log.w(TAG, "Missing taskId in TaskAlarmForegroundService; stopping cleanly.");
            stopSelf();
            return START_NOT_STICKY;
        }

        if (taskId == null || taskId.trim().isEmpty()) {
            taskId = "test_alarm";
        }
        if (title == null || title.trim().isEmpty()) {
            title = "Task Timer Complete";
        }
        if (priority == null || priority.trim().isEmpty()) {
            priority = "MEDIUM";
        }
        if (dueTime == null) dueTime = "";
        if (dueDate == null) dueDate = "";
        if (description == null) description = "";
        if (dueDateTime == null) dueDateTime = "";

        // Persist active ringing task details so React UI & notification actions always know what's ringing
        SharedPreferences prefs = getSharedPreferences(TaskAlarmManager.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
                .putString("ringing_task_id", taskId)
                .putString("ringing_title", title)
                .putString("ringing_description", description)
                .putString("ringing_priority", priority)
                .putString("ringing_due_date", dueDate)
                .putString("ringing_due_time", dueTime)
                .putString("ringing_due_date_time", dueDateTime)
                .putBoolean("ringing_is_snoozed", isSnoozed)
                .apply();

        String priorityBadge = "HIGH".equalsIgnoreCase(priority)
                ? "🔴 HIGH"
                : "LOW".equalsIgnoreCase(priority) ? "🟢 LOW" : "🟡 MEDIUM";
        String notifTitle = "⏰ " + title + " • " + priorityBadge;
        String timePart = !dueTime.isEmpty() ? dueTime : "Due now";
        String datePart = !dueDate.isEmpty() ? " (" + dueDate + ")" : "";
        String notifBody = "Due at " + timePart + datePart + " — Task still pending! Tap Stop or Snooze.";

        Notification notification = buildForegroundNotification(notifTitle, notifBody, taskId);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            int serviceType = 0;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                serviceType = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK;
            }
            try {
                startForeground(NOTIFICATION_ID, notification, serviceType);
            } catch (Exception ex) {
                startForeground(NOTIFICATION_ID, notification);
            }
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }

        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.notify(NOTIFICATION_ID, notification);
        }

        // Wake screen bright
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                if (screenWakeLock == null) {
                    screenWakeLock = pm.newWakeLock(
                        PowerManager.SCREEN_BRIGHT_WAKE_LOCK |
                        PowerManager.ACQUIRE_CAUSES_WAKEUP |
                        PowerManager.ON_AFTER_RELEASE,
                        "taskreminder:alarm_ring_screen_wake"
                    );
                }
                if (!screenWakeLock.isHeld()) {
                    screenWakeLock.acquire(15000L);
                }
            }
        } catch (Exception ignored) {}

        TaskAlarmSoundPlayer.getInstance().startAlarm(this);

        // Bring MainActivity over lock screen if locked or screen off
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            boolean isScreenOn = pm != null && pm.isInteractive();
            boolean isLocked = km != null && km.isKeyguardLocked();
            if (!isScreenOn || isLocked) {
                Intent mainIntent = new Intent(this, MainActivity.class);
                mainIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                mainIntent.putExtra("from_alarm", true);
                mainIntent.putExtra("taskId", taskId);
                startActivity(mainIntent);
            }
        } catch (Exception ex) {
            Log.w(TAG, "Could not launch MainActivity over lock screen: " + ex.getMessage());
        }

        return START_NOT_STICKY;
    }

    private Notification buildForegroundNotification(String title, String body, String taskId) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm != null) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                CHANNEL_NAME,
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Continuous task timer alarms");
            channel.enableVibration(true);
            channel.setVibrationPattern(new long[]{0, 500, 250, 500, 250, 1000});
            channel.setSound(null, null);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            channel.setBypassDnd(true);
            nm.createNotificationChannel(channel);
        }

        Intent mainIntent = new Intent(this, MainActivity.class);
        mainIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        mainIntent.putExtra("from_alarm", true);
        mainIntent.putExtra("taskId", taskId);
        PendingIntent fullScreenPi = PendingIntent.getActivity(
            this,
            1001,
            mainIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent stopIntent = new Intent(this, StopTaskAlarmReceiver.class);
        stopIntent.setAction(StopTaskAlarmReceiver.ACTION_STOP_ALARM);
        PendingIntent stopPi = PendingIntent.getBroadcast(
            this,
            1002,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent snoozeIntent = new Intent(this, SnoozeTaskAlarmReceiver.class);
        snoozeIntent.setAction(SnoozeTaskAlarmReceiver.ACTION_SNOOZE_5M);
        PendingIntent snoozePi = PendingIntent.getBroadcast(
            this,
            1003,
            snoozeIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        int iconRes = getApplicationInfo().icon != 0
                ? getApplicationInfo().icon
                : android.R.drawable.ic_dialog_info;

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(iconRes)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setSound(null)
            .setContentIntent(fullScreenPi)
            .setFullScreenIntent(fullScreenPi, true)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "🛑 STOP", stopPi)
            .addAction(android.R.drawable.ic_popup_reminder, "💤 SNOOZE 5m", snoozePi)
            .build();
    }

    public void stopAlarm() {
        TaskAlarmSoundPlayer.getInstance().stopAlarm(this);
        stopForeground(true);

        if (mediaSession != null) {
            try {
                mediaSession.setActive(false);
                mediaSession.release();
            } catch (Exception ignored) {}
            mediaSession = null;
        }

        clearRingingPrefs(this);
        releaseWakeLocks();
        stopSelf();
    }

    public static void clearRingingPrefs(Context context) {
        context.getSharedPreferences(TaskAlarmManager.PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .remove("ringing_task_id")
                .remove("ringing_title")
                .remove("ringing_description")
                .remove("ringing_priority")
                .remove("ringing_due_date")
                .remove("ringing_due_time")
                .remove("ringing_due_date_time")
                .remove("ringing_is_snoozed")
                .apply();
    }

    private void releaseWakeLocks() {
        if (wakeLock != null && wakeLock.isHeld()) {
            try { wakeLock.release(); } catch (Exception ignored) {}
        }
        if (screenWakeLock != null && screenWakeLock.isHeld()) {
            try { screenWakeLock.release(); } catch (Exception ignored) {}
        }
    }

    @Override
    public void onDestroy() {
        TaskAlarmSoundPlayer.getInstance().stopAlarm(this);
        if (mediaSession != null) {
            try {
                mediaSession.setActive(false);
                mediaSession.release();
            } catch (Exception ignored) {}
            mediaSession = null;
        }
        releaseWakeLocks();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
