package com.taskreminder.app;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;

public class SnoozeTaskAlarmReceiver extends BroadcastReceiver {
    public static final String ACTION_SNOOZE_5M = "com.taskreminder.app.ACTION_SNOOZE_5M";

    @Override
    public void onReceive(Context context, Intent intent) {
        Log.d("SnoozeTaskAlarmReceiver", "SNOOZE 5m triggered from notification action");

        SharedPreferences prefs = context.getSharedPreferences(TaskAlarmManager.PREFS_NAME, Context.MODE_PRIVATE);
        String taskId = prefs.getString("ringing_task_id", "snoozed_task");
        String title = prefs.getString("ringing_title", "Task Reminder");
        String description = prefs.getString("ringing_description", "");
        String priority = prefs.getString("ringing_priority", "MEDIUM");
        String dueDate = prefs.getString("ringing_due_date", "");
        String dueTime = prefs.getString("ringing_due_time", "");
        String dueDateTime = prefs.getString("ringing_due_date_time", "");

        try {
            context.stopService(new Intent(context, TaskAlarmForegroundService.class));
        } catch (Exception ignored) {}

        TaskAlarmSoundPlayer.getInstance().stopAlarm(context);
        TaskAlarmForegroundService.clearRingingPrefs(context);

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(TaskAlarmForegroundService.NOTIFICATION_ID);
        }

        long nextTriggerMillis = System.currentTimeMillis() + (5 * 60 * 1000L);
        boolean isTest = "test_alarm".equals(taskId);
        if (isTest) {
            TaskAlarmManager.getInstance().scheduleExactAlarmClock(
                context, taskId, title, description, priority, dueDate, dueTime, dueDateTime, nextTriggerMillis, true, true
            );
        } else {
            TaskAlarmManager.getInstance().armTaskAlarm(
                context, taskId, title, description, priority, dueDate, dueTime, dueDateTime, nextTriggerMillis, true
            );
        }

        String nextTime = TaskAlarmManager.formatTimeLabel(nextTriggerMillis);
        TaskAlarmManager.postSystemNotification(
            context,
            "💤 Snoozed for 5 Mins",
            "\"" + title + "\" reminder pushed by 5 mins. Alarm will ring at " + nextTime + ".",
            7799,
            taskId
        );

        MainActivity.dismissFromLockScreenIfLocked();
    }
}
