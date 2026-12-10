package com.taskreminder.app;

import android.Manifest;
import android.app.KeyguardManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.WindowManager;

import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;

import java.lang.ref.WeakReference;

public class MainActivity extends BridgeActivity {

    private static final String TAG = "MainActivity";
    private static final int NOTIF_REQ_CODE = 101;
    private static WeakReference<MainActivity> activeInstance;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TaskAlarmPlugin.class);
        super.onCreate(savedInstanceState);
        activeInstance = new WeakReference<>(this);

        syncLockScreenForAlarm(getIntent());

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                Log.d(TAG, "Requesting POST_NOTIFICATIONS permission on startup");
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIF_REQ_CODE);
            }
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        syncLockScreenForAlarm(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        activeInstance = new WeakReference<>(this);
        syncLockScreenForAlarm(getIntent());
    }

    @Override
    public void onDestroy() {
        if (activeInstance != null && activeInstance.get() == this) {
            activeInstance.clear();
        }
        super.onDestroy();
    }

    private void syncLockScreenForAlarm(Intent intent) {
        boolean isPlaying = TaskAlarmSoundPlayer.getInstance().isPlaying();
        boolean hasRingingPrefs = false;
        if (intent != null && intent.getBooleanExtra("from_alarm", false)) {
            String ringingId = getSharedPreferences(TaskAlarmManager.PREFS_NAME, MODE_PRIVATE)
                    .getString("ringing_task_id", "");
            hasRingingPrefs = ringingId != null && !ringingId.isEmpty();
        }
        updateLockScreenFlags(isPlaying || hasRingingPrefs);
    }

    @SuppressWarnings("deprecation")
    public void updateLockScreenFlags(boolean alarmRinging) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(alarmRinging);
            setTurnScreenOn(alarmRinging);
        }
        if (alarmRinging) {
            getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON |
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
            );
        } else {
            Intent current = getIntent();
            if (current != null) {
                current.removeExtra("from_alarm");
            }
            getWindow().clearFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON |
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON |
                WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
            );
        }
    }

    public static void dismissFromLockScreenIfLocked() {
        MainActivity activity = activeInstance != null ? activeInstance.get() : null;
        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            return;
        }
        activity.runOnUiThread(() -> {
            activity.updateLockScreenFlags(false);
            KeyguardManager km = (KeyguardManager) activity.getSystemService(KEYGUARD_SERVICE);
            if (km != null && km.isKeyguardLocked()) {
                activity.moveTaskToBack(true);
            }
        });
    }
}
