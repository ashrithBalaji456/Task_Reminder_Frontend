package com.taskreminder.app;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;

public class StopTaskAlarmReceiver extends BroadcastReceiver {
    public static final String ACTION_STOP_ALARM = "com.taskreminder.app.ACTION_STOP_ALARM";

    @Override
    public void onReceive(Context context, Intent intent) {
        Log.d("StopTaskAlarmReceiver", "STOP ALARM triggered from notification action");

        SharedPreferences prefs = context.getSharedPreferences(TaskAlarmManager.PREFS_NAME, Context.MODE_PRIVATE);
        String taskId = prefs.getString("ringing_task_id", "");
        String title = prefs.getString("ringing_title", "Task");

        try {
            context.stopService(new Intent(context, TaskAlarmForegroundService.class));
        } catch (Exception ignored) {}

        TaskAlarmSoundPlayer.getInstance().stopAlarm(context);
        TaskAlarmForegroundService.clearRingingPrefs(context);

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(TaskAlarmForegroundService.NOTIFICATION_ID);
        }

        if (taskId != null && !taskId.isEmpty() && !"test_alarm".equals(taskId)) {
            TaskAlarmManager.getInstance().cancelTaskAlarm(context, taskId);
        }

        TaskAlarmManager.postSystemNotification(
            context,
            "🛑 Alarm Stopped",
            "Alarm is stopped for \"" + title + "\". Complete the task!",
            7798,
            taskId
        );

        MainActivity.dismissFromLockScreenIfLocked();
    }
}
