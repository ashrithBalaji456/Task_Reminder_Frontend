package com.taskreminder.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Base64;
import android.util.Log;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@CapacitorPlugin(name = "TaskAlarm")
public class TaskAlarmPlugin extends Plugin {

    private static final String TAG = "TaskAlarmPlugin";
    private static final int NOTIF_PERM_REQ = 2001;

    @PluginMethod
    public void armTaskAlarm(PluginCall call) {
        String taskId = call.getString("taskId");
        String title = call.getString("title", "Task Reminder");
        String description = call.getString("description", "");
        String priority = call.getString("priority", "MEDIUM");
        String dueDate = call.getString("dueDate", "");
        String dueTime = call.getString("dueTime", "");
        String dueDateTime = call.getString("dueDateTime", "");
        Double triggerDouble = call.getDouble("triggerAtMillis");
        boolean isSnoozed = Boolean.TRUE.equals(call.getBoolean("isSnoozed", false));

        if (taskId == null || taskId.trim().isEmpty() || triggerDouble == null) {
            call.reject("taskId and triggerAtMillis are required");
            return;
        }

        long triggerAtMillis = triggerDouble.longValue();
        Context context = getContext();

        TaskAlarmManager.getInstance().armTaskAlarm(
            context, taskId, title, description, priority, dueDate, dueTime, dueDateTime, triggerAtMillis, isSnoozed
        );

        JSObject ret = new JSObject();
        ret.put("armed", true);
        ret.put("taskId", taskId);
        ret.put("triggerAtMillis", triggerAtMillis);
        call.resolve(ret);
    }

    @PluginMethod
    public void syncTaskAlarms(PluginCall call) {
        Context context = getContext();
        JSArray tasksArray = call.getArray("tasks");
        if (tasksArray == null) {
            call.resolve(new JSObject().put("synced", 0));
            return;
        }

        Set<String> incomingIds = new HashSet<>();
        int syncedCount = 0;

        try {
            // Preserve active snoozed timers unless task was removed/completed
            List<JSONObject> existing = TaskAlarmManager.getInstance().getActiveAlarms(context);
            Set<String> snoozedIds = new HashSet<>();
            for (JSONObject ex : existing) {
                if (ex.optBoolean("isSnoozed", false) && ex.optLong("triggerAtMillis", 0L) > System.currentTimeMillis()) {
                    snoozedIds.add(ex.optString("taskId", ""));
                }
            }

            for (int i = 0; i < tasksArray.length(); i++) {
                JSONObject item = tasksArray.getJSONObject(i);
                String taskId = item.optString("taskId", "");
                if (taskId.isEmpty()) continue;
                incomingIds.add(taskId);

                // Don't overwrite an active snooze timer with the original due time
                if (snoozedIds.contains(taskId)) {
                    syncedCount++;
                    continue;
                }

                long triggerAtMillis = item.optLong("triggerAtMillis", 0L);
                if (triggerAtMillis > System.currentTimeMillis()) {
                    TaskAlarmManager.getInstance().armTaskAlarm(
                        context,
                        taskId,
                        item.optString("title", "Task Reminder"),
                        item.optString("description", ""),
                        item.optString("priority", "MEDIUM"),
                        item.optString("dueDate", ""),
                        item.optString("dueTime", ""),
                        item.optString("dueDateTime", ""),
                        triggerAtMillis,
                        false
                    );
                    syncedCount++;
                }

                long reminderTriggerMillis = item.optLong("reminderTriggerMillis", 0L);
                String reminderTitle = item.optString("reminderTitle", "");
                String reminderBody = item.optString("reminderBody", "");
                if (reminderTriggerMillis > System.currentTimeMillis() && !reminderTitle.isEmpty()) {
                    TaskAlarmManager.getInstance().scheduleNotification(
                        context,
                        "reminder_" + taskId,
                        reminderTitle,
                        reminderBody,
                        reminderTriggerMillis,
                        taskId
                    );
                }
            }

            // Cancel alarms for tasks no longer in pending/armed set
            for (JSONObject ex : existing) {
                String exId = ex.optString("taskId", "");
                if (!exId.isEmpty() && !incomingIds.contains(exId) && !ex.optBoolean("isSnoozed", false)) {
                    TaskAlarmManager.getInstance().cancelTaskAlarm(context, exId);
                }
            }
        } catch (Exception e) {
            Log.e(TAG, "syncTaskAlarms failed: " + e.getMessage());
        }

        JSObject ret = new JSObject();
        ret.put("synced", syncedCount);
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelTaskAlarm(PluginCall call) {
        String taskId = call.getString("taskId");
        Context context = getContext();
        if (taskId != null && !taskId.trim().isEmpty()) {
            TaskAlarmManager.getInstance().cancelTaskAlarm(context, taskId);
        } else {
            TaskAlarmManager.getInstance().cancelAllAlarms(context);
        }
        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelAllAlarms(PluginCall call) {
        TaskAlarmManager.getInstance().cancelAllAlarms(getContext());
        call.resolve(new JSObject().put("cancelled", true));
    }

    @PluginMethod
    public void getActiveAlarms(PluginCall call) {
        List<JSONObject> alarms = TaskAlarmManager.getInstance().getActiveAlarms(getContext());
        JSArray arr = new JSArray();
        for (JSONObject obj : alarms) {
            try {
                arr.put(new JSObject(obj.toString()));
            } catch (Exception ignored) {}
        }
        JSObject ret = new JSObject();
        ret.put("alarms", arr);
        call.resolve(ret);
    }

    @PluginMethod
    public void startAlarm(PluginCall call) {
        Context context = getContext();
        String taskId = call.getString("taskId", "test_alarm");
        String title = call.getString("title", "Task Reminder Alarm");
        String description = call.getString("description", "");
        String priority = call.getString("priority", "HIGH");
        String dueDate = call.getString("dueDate", "");
        String dueTime = call.getString("dueTime", "");
        String dueDateTime = call.getString("dueDateTime", "");
        boolean isTestAlarm = Boolean.TRUE.equals(call.getBoolean("isTestAlarm", false));

        Intent serviceIntent = new Intent(context, TaskAlarmForegroundService.class);
        serviceIntent.putExtra("taskId", taskId);
        serviceIntent.putExtra("title", title);
        serviceIntent.putExtra("description", description);
        serviceIntent.putExtra("priority", priority);
        serviceIntent.putExtra("dueDate", dueDate);
        serviceIntent.putExtra("dueTime", dueTime);
        serviceIntent.putExtra("dueDateTime", dueDateTime);
        serviceIntent.putExtra("isTestAlarm", isTestAlarm);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent);
            } else {
                context.startService(serviceIntent);
            }
        } catch (Exception ex) {
            TaskAlarmSoundPlayer.getInstance().startAlarm(context);
        }

        call.resolve(new JSObject().put("started", true));
    }

    @PluginMethod
    public void stopAlarm(PluginCall call) {
        Context context = getContext();
        String taskId = call.getString("taskId", "");

        try {
            context.stopService(new Intent(context, TaskAlarmForegroundService.class));
        } catch (Exception ignored) {}

        TaskAlarmSoundPlayer.getInstance().stopAlarm(context);

        android.app.NotificationManager nm = (android.app.NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(TaskAlarmForegroundService.NOTIFICATION_ID);
        }

        SharedPreferences prefs = context.getSharedPreferences(TaskAlarmManager.PREFS_NAME, Context.MODE_PRIVATE);
        if (taskId == null || taskId.isEmpty()) {
            taskId = prefs.getString("ringing_task_id", "");
        }
        if (taskId != null && !taskId.isEmpty() && !"test_alarm".equals(taskId)) {
            TaskAlarmManager.getInstance().cancelTaskAlarm(context, taskId);
        }

        TaskAlarmForegroundService.clearRingingPrefs(context);
        MainActivity.dismissFromLockScreenIfLocked();

        call.resolve(new JSObject().put("stopped", true));
    }

    @PluginMethod
    public void snoozeAlarm(PluginCall call) {
        Context context = getContext();
        Integer minutesObj = call.getInt("minutes");
        Double triggerAtDouble = call.getDouble("triggerAtMillis");

        SharedPreferences prefs = context.getSharedPreferences(TaskAlarmManager.PREFS_NAME, Context.MODE_PRIVATE);
        String taskId = call.getString("taskId");
        if (taskId == null || taskId.isEmpty()) {
            taskId = prefs.getString("ringing_task_id", "snoozed_task");
        }
        String title = call.getString("title");
        if (title == null || title.isEmpty()) {
            title = prefs.getString("ringing_title", "Task Reminder");
        }
        String description = call.getString("description");
        if (description == null) {
            description = prefs.getString("ringing_description", "");
        }
        String priority = call.getString("priority");
        if (priority == null || priority.isEmpty()) {
            priority = prefs.getString("ringing_priority", "MEDIUM");
        }
        String dueDate = call.getString("dueDate");
        if (dueDate == null) {
            dueDate = prefs.getString("ringing_due_date", "");
        }
        String dueTime = call.getString("dueTime");
        if (dueTime == null) {
            dueTime = prefs.getString("ringing_due_time", "");
        }
        String dueDateTime = call.getString("dueDateTime");
        if (dueDateTime == null) {
            dueDateTime = prefs.getString("ringing_due_date_time", "");
        }

        try {
            context.stopService(new Intent(context, TaskAlarmForegroundService.class));
        } catch (Exception ignored) {}
        TaskAlarmSoundPlayer.getInstance().stopAlarm(context);

        android.app.NotificationManager nm = (android.app.NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(TaskAlarmForegroundService.NOTIFICATION_ID);
        }

        TaskAlarmForegroundService.clearRingingPrefs(context);
        MainActivity.dismissFromLockScreenIfLocked();

        long now = System.currentTimeMillis();
        long nextTriggerMillis;
        int snoozeMinutes;
        if (triggerAtDouble != null && triggerAtDouble.longValue() > now) {
            nextTriggerMillis = triggerAtDouble.longValue();
            snoozeMinutes = Math.max(1, (int) Math.round((nextTriggerMillis - now) / 60000.0));
        } else {
            snoozeMinutes = (minutesObj != null && minutesObj > 0) ? minutesObj : 5;
            nextTriggerMillis = now + (snoozeMinutes * 60 * 1000L);
        }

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

        JSObject ret = new JSObject();
        ret.put("snoozed", true);
        ret.put("snoozeMinutes", snoozeMinutes);
        ret.put("nextTriggerMillis", nextTriggerMillis);
        call.resolve(ret);
    }

    @PluginMethod
    public void isAlarmRinging(PluginCall call) {
        boolean isPlaying = TaskAlarmSoundPlayer.getInstance().isPlaying();
        SharedPreferences prefs = getContext().getSharedPreferences(TaskAlarmManager.PREFS_NAME, Context.MODE_PRIVATE);

        String taskId = prefs.getString("ringing_task_id", "");
        String title = prefs.getString("ringing_title", "");
        String description = prefs.getString("ringing_description", "");
        String priority = prefs.getString("ringing_priority", "MEDIUM");
        String dueDate = prefs.getString("ringing_due_date", "");
        String dueTime = prefs.getString("ringing_due_time", "");
        String dueDateTime = prefs.getString("ringing_due_date_time", "");
        boolean isSnoozed = prefs.getBoolean("ringing_is_snoozed", false);

        JSObject ret = new JSObject();
        ret.put("isRinging", isPlaying && taskId != null && !taskId.isEmpty());
        ret.put("taskId", taskId);
        ret.put("title", title);
        ret.put("description", description);
        ret.put("priority", priority);
        ret.put("dueDate", dueDate);
        ret.put("dueTime", dueTime);
        ret.put("dueDateTime", dueDateTime);
        ret.put("isSnoozed", isSnoozed);
        ret.put("customSoundName", prefs.getString("custom_sound_name", ""));
        call.resolve(ret);
    }

    @PluginMethod
    public void startCustomAudioUpload(PluginCall call) {
        if (TaskAlarmSoundPlayer.getInstance().isPlaying()) {
            JSObject ret = new JSObject();
            ret.put("ready", false);
            ret.put("skipped", true);
            call.resolve(ret);
            return;
        }
        String soundName = call.getString("soundName", "");
        try {
            File tempFile = new File(getContext().getFilesDir(), "custom_alarm_sound.mp3.tmp");
            if (tempFile.exists()) {
                tempFile.delete();
            }
            tempFile.createNewFile();
            if (soundName != null && !soundName.isEmpty()) {
                getContext().getSharedPreferences(TaskAlarmManager.PREFS_NAME, Context.MODE_PRIVATE)
                        .edit()
                        .putString("pending_custom_sound_name", soundName)
                        .apply();
            }
            call.resolve(new JSObject().put("ready", true));
        } catch (Exception e) {
            call.reject("Failed initializing custom audio upload: " + e.getMessage());
        }
    }

    @PluginMethod
    public void appendCustomAudioChunk(PluginCall call) {
        if (TaskAlarmSoundPlayer.getInstance().isPlaying()) {
            JSObject ret = new JSObject();
            ret.put("saved", false);
            ret.put("skipped", true);
            call.resolve(ret);
            return;
        }
        String chunkBase64 = call.getString("chunk", "");
        Boolean isLast = call.getBoolean("isLast", false);

        try {
            File tempFile = new File(getContext().getFilesDir(), "custom_alarm_sound.mp3.tmp");
            if (chunkBase64 != null && !chunkBase64.isEmpty()) {
                byte[] chunkBytes = Base64.decode(chunkBase64, Base64.DEFAULT);
                try (FileOutputStream fos = new FileOutputStream(tempFile, true)) {
                    fos.write(chunkBytes);
                    fos.flush();
                }
            }

            if (Boolean.TRUE.equals(isLast)) {
                File targetFile = new File(getContext().getFilesDir(), "custom_alarm_sound.mp3");
                if (targetFile.exists()) {
                    targetFile.delete();
                }
                boolean renamed = tempFile.renameTo(targetFile);
                if (!renamed) {
                    try (FileInputStream fis = new FileInputStream(tempFile);
                         FileOutputStream fos = new FileOutputStream(targetFile)) {
                        byte[] buf = new byte[8192];
                        int r;
                        while ((r = fis.read(buf)) != -1) {
                            fos.write(buf, 0, r);
                        }
                        fos.flush();
                    }
                    tempFile.delete();
                }
                SharedPreferences prefs = getContext().getSharedPreferences(TaskAlarmManager.PREFS_NAME, Context.MODE_PRIVATE);
                String pendingName = prefs.getString("pending_custom_sound_name", "Custom Ringtone");
                prefs.edit()
                        .putString("custom_sound_name", pendingName)
                        .remove("pending_custom_sound_name")
                        .apply();

                JSObject ret = new JSObject();
                ret.put("saved", true);
                ret.put("isComplete", true);
                ret.put("size", targetFile.length());
                call.resolve(ret);
            } else {
                JSObject ret = new JSObject();
                ret.put("saved", true);
                ret.put("isComplete", false);
                ret.put("currentSize", tempFile.length());
                call.resolve(ret);
            }
        } catch (Exception e) {
            call.reject("Failed appending audio chunk: " + e.getMessage());
        }
    }

    @PluginMethod
    public void setCustomAlarmAudio(PluginCall call) {
        String base64Data = call.getString("base64");
        String soundName = call.getString("soundName", "Custom Ringtone");
        if (base64Data == null || base64Data.isEmpty()) {
            call.reject("base64 audio data required");
            return;
        }
        try {
            byte[] audioBytes = Base64.decode(base64Data, Base64.DEFAULT);
            File audioFile = new File(getContext().getFilesDir(), "custom_alarm_sound.mp3");
            try (FileOutputStream fos = new FileOutputStream(audioFile)) {
                fos.write(audioBytes);
                fos.flush();
            }
            getContext().getSharedPreferences(TaskAlarmManager.PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .putString("custom_sound_name", soundName)
                    .apply();

            JSObject ret = new JSObject();
            ret.put("saved", true);
            ret.put("size", audioBytes.length);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed saving custom audio: " + e.getMessage());
        }
    }

    @PluginMethod
    public void clearCustomAlarmAudio(PluginCall call) {
        try {
            File audioFile = new File(getContext().getFilesDir(), "custom_alarm_sound.mp3");
            if (audioFile.exists()) {
                audioFile.delete();
            }
            getContext().getSharedPreferences(TaskAlarmManager.PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .remove("custom_sound_name")
                    .remove("pending_custom_sound_name")
                    .apply();
            call.resolve(new JSObject().put("cleared", true));
        } catch (Exception e) {
            call.reject("Failed clearing custom audio: " + e.getMessage());
        }
    }

    @PluginMethod
    public void sendNotification(PluginCall call) {
        Context context = getContext();
        String title = call.getString("title", "Daily Planner Notification");
        String body = call.getString("body", "You have an upcoming task reminder.");
        int id = call.getInt("id", 7701);
        String taskId = call.getString("taskId", "");

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                Activity activity = getActivity();
                if (activity != null) {
                    ActivityCompat.requestPermissions(activity, new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIF_PERM_REQ);
                }
                call.reject("POST_NOTIFICATIONS permission not granted.");
                return;
            }
        }

        TaskAlarmManager.postSystemNotification(context, title, body, id, taskId);
        call.resolve(new JSObject().put("sent", true));
    }

    @PluginMethod
    public void scheduleNotification(PluginCall call) {
        Context context = getContext();
        String notifId = call.getString("notifId", "notif_" + System.currentTimeMillis());
        String title = call.getString("title", "Task Reminder");
        String body = call.getString("body", "Upcoming task due soon.");
        Double triggerDouble = call.getDouble("triggerAtMillis");
        String taskId = call.getString("taskId", "");

        if (triggerDouble == null) {
            call.reject("triggerAtMillis is required");
            return;
        }
        TaskAlarmManager.getInstance().scheduleNotification(
            context, notifId, title, body, triggerDouble.longValue(), taskId
        );
        call.resolve(new JSObject().put("scheduled", true));
    }

    @PluginMethod
    public void checkPermissions(PluginCall call) {
        Context context = getContext();
        boolean notificationsGranted = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            notificationsGranted = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        }

        boolean overlayGranted = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            overlayGranted = Settings.canDrawOverlays(context);
        }

        boolean exactAlarmGranted = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                exactAlarmGranted = am.canScheduleExactAlarms();
            }
        }

        boolean batteryOptimizationIgnored = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                batteryOptimizationIgnored = pm.isIgnoringBatteryOptimizations(context.getPackageName());
            }
        }

        JSObject ret = new JSObject();
        ret.put("notifications", notificationsGranted);
        ret.put("overlay", overlayGranted);
        ret.put("exactAlarm", exactAlarmGranted);
        ret.put("batteryOptimization", batteryOptimizationIgnored);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        Context context = getContext();
        Activity activity = getActivity();
        boolean alreadyGranted = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            alreadyGranted = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
            if (!alreadyGranted && activity != null) {
                ActivityCompat.requestPermissions(activity, new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIF_PERM_REQ);
            }
        }
        JSObject ret = new JSObject();
        ret.put("requested", true);
        ret.put("alreadyGranted", alreadyGranted);
        call.resolve(ret);
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        Context context = getContext();
        Activity activity = getActivity();
        boolean opened = false;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                try {
                    Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                    intent.putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
                    if (activity != null) activity.startActivity(intent);
                    else {
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(intent);
                    }
                    opened = true;
                } catch (Exception ignored) {}
            }
            if (!opened) {
                Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + context.getPackageName()));
                if (activity != null) activity.startActivity(intent);
                else {
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                }
                opened = true;
            }
        } catch (Exception ignored) {}
        call.resolve(new JSObject().put("opened", opened));
    }

    @PluginMethod
    public void requestOverlayPermission(PluginCall call) {
        Context context = getContext();
        Activity activity = getActivity();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(context)) {
            boolean opened = false;
            try {
                Intent intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + context.getPackageName()));
                if (activity != null) activity.startActivity(intent);
                else {
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                }
                opened = true;
            } catch (Exception ignored) {}
            if (!opened) {
                try {
                    Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + context.getPackageName()));
                    if (activity != null) activity.startActivity(intent);
                    else {
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(intent);
                    }
                    opened = true;
                } catch (Exception ignored) {}
            }
            call.resolve(new JSObject().put("openedSettings", opened));
            return;
        }
        call.resolve(new JSObject().put("alreadyGranted", true));
    }

    @PluginMethod
    public void requestExactAlarmPermission(PluginCall call) {
        Context context = getContext();
        Activity activity = getActivity();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am != null && !am.canScheduleExactAlarms()) {
                boolean opened = false;
                try {
                    Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + context.getPackageName()));
                    if (activity != null) activity.startActivity(intent);
                    else {
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(intent);
                    }
                    opened = true;
                } catch (Exception ignored) {}
                call.resolve(new JSObject().put("openedSettings", opened));
                return;
            }
        }
        call.resolve(new JSObject().put("alreadyGranted", true));
    }

    @PluginMethod
    public void requestBatteryOptimizationExemption(PluginCall call) {
        Context context = getContext();
        Activity activity = getActivity();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null && pm.isIgnoringBatteryOptimizations(context.getPackageName())) {
                call.resolve(new JSObject().put("alreadyGranted", true));
                return;
            }
            boolean opened = false;
            try {
                Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + context.getPackageName()));
                if (activity != null) activity.startActivity(intent);
                else {
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                }
                opened = true;
            } catch (Exception ignored) {}
            if (!opened) {
                try {
                    Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                    if (activity != null) activity.startActivity(intent);
                    else {
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(intent);
                    }
                    opened = true;
                } catch (Exception ignored) {}
            }
            call.resolve(new JSObject().put("openedSettings", opened));
            return;
        }
        call.resolve(new JSObject().put("alreadyGranted", true));
    }
}
