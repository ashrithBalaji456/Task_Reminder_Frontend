package com.taskreminder.app;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;

import java.io.File;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * TaskAlarmSoundPlayer:
 * High-reliability hardware alarm audio player for Daily Planner.
 * Uses Android STREAM_ALARM / USAGE_ALARM with exclusive AudioFocus,
 * looping hardware vibration, and a watchdog so alarms never stop silently until stopped or snoozed.
 */
public class TaskAlarmSoundPlayer {
    private static final String TAG = "TaskAlarmSoundPlayer";
    private static TaskAlarmSoundPlayer instance;

    private MediaPlayer mediaPlayer;
    private Ringtone fallbackRingtone;
    private Vibrator vibrator;
    private PowerManager.WakeLock cpuWakeLock;
    private PowerManager.WakeLock screenWakeLock;
    private AudioFocusRequest audioFocusRequest;
    private volatile boolean isPlaying = false;
    private ScheduledExecutorService watchdogExecutor;
    private Context appContext;

    private TaskAlarmSoundPlayer() {}

    public static synchronized TaskAlarmSoundPlayer getInstance() {
        if (instance == null) {
            instance = new TaskAlarmSoundPlayer();
        }
        return instance;
    }

    public synchronized void startAlarm(Context context) {
        if (context != null) {
            this.appContext = context.getApplicationContext();
        }
        if (this.appContext == null) {
            this.appContext = context;
        }

        if (isPlaying && mediaPlayer != null) {
            try {
                if (mediaPlayer.isPlaying()) {
                    Log.d(TAG, "Alarm is already actively playing");
                    return;
                }
            } catch (Exception ignored) {}
        }

        Log.d(TAG, "Starting robust task alarm audio & vibration...");

        try {
            PowerManager pm = (PowerManager) appContext.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                if (cpuWakeLock == null || !cpuWakeLock.isHeld()) {
                    cpuWakeLock = pm.newWakeLock(
                        PowerManager.PARTIAL_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP,
                        "taskreminder:alarm_sound_cpu_wakelock"
                    );
                    cpuWakeLock.acquire(15 * 60 * 1000L);
                }
                if (screenWakeLock == null || !screenWakeLock.isHeld()) {
                    screenWakeLock = pm.newWakeLock(
                        PowerManager.SCREEN_BRIGHT_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP | PowerManager.ON_AFTER_RELEASE,
                        "taskreminder:alarm_sound_screen_wakelock"
                    );
                    screenWakeLock.acquire(15 * 60 * 1000L);
                }
            }

            AudioManager am = (AudioManager) appContext.getSystemService(Context.AUDIO_SERVICE);
            AudioAttributes audioAttributes = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();

            if (am != null) {
                try {
                    int maxVol = am.getStreamMaxVolume(AudioManager.STREAM_ALARM);
                    int curVol = am.getStreamVolume(AudioManager.STREAM_ALARM);
                    if (curVol < (int) (maxVol * 0.80)) {
                        am.setStreamVolume(AudioManager.STREAM_ALARM, (int) (maxVol * 0.90), 0);
                    }
                } catch (Exception volEx) {
                    Log.w(TAG, "Volume adjustment bypassed: " + volEx.getMessage());
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
                        .setAudioAttributes(audioAttributes)
                        .setAcceptsDelayedFocusGain(false)
                        .setOnAudioFocusChangeListener(focusChange -> {
                            if (focusChange == AudioManager.AUDIOFOCUS_LOSS || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
                                if (isPlaying && am != null && audioFocusRequest != null) {
                                    try {
                                        am.requestAudioFocus(audioFocusRequest);
                                    } catch (Exception ignored) {}
                                }
                            }
                        })
                        .build();
                    am.requestAudioFocus(audioFocusRequest);
                } else {
                    am.requestAudioFocus(null, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE);
                }
            }

            startHardwareVibration(appContext);
            stopMediaPlayerOnly();

            boolean sourceSet = false;

            // 1. Play user-uploaded full song if configured
            File customFile = new File(appContext.getFilesDir(), "custom_alarm_sound.mp3");
            if (customFile.exists() && customFile.length() > 1024) {
                try {
                    Log.d(TAG, "Playing custom uploaded song: " + customFile.getAbsolutePath() + " (" + customFile.length() + " bytes)");
                    mediaPlayer = new MediaPlayer();
                    mediaPlayer.setWakeMode(appContext, PowerManager.PARTIAL_WAKE_LOCK);
                    mediaPlayer.setAudioAttributes(audioAttributes);
                    mediaPlayer.setDataSource(customFile.getAbsolutePath());
                    mediaPlayer.setLooping(true);
                    mediaPlayer.prepare();
                    mediaPlayer.start();
                    sourceSet = true;
                } catch (Exception customEx) {
                    Log.w(TAG, "Failed loading custom song, falling back: " + customEx.getMessage());
                    stopMediaPlayerOnly();
                }
            }

            // 2. Fallback to bundled raw alarm sound
            if (!sourceSet) {
                try {
                    int rawId = appContext.getResources().getIdentifier("alarm_alert", "raw", appContext.getPackageName());
                    if (rawId != 0) {
                        MediaPlayer rawPlayer = null;
                        if (am != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                            rawPlayer = MediaPlayer.create(appContext, rawId, audioAttributes, am.generateAudioSessionId());
                        }
                        if (rawPlayer == null) {
                            rawPlayer = MediaPlayer.create(appContext, rawId);
                        }
                        if (rawPlayer != null) {
                            mediaPlayer = rawPlayer;
                            mediaPlayer.setWakeMode(appContext, PowerManager.PARTIAL_WAKE_LOCK);
                            mediaPlayer.setLooping(true);
                            mediaPlayer.start();
                            sourceSet = true;
                            Log.d(TAG, "Playing bundled R.raw.alarm_alert on STREAM_ALARM");
                        }
                    }
                } catch (Exception rawEx) {
                    Log.w(TAG, "Raw alarm asset failed: " + rawEx.getMessage());
                    stopMediaPlayerOnly();
                }
            }

            if (!sourceSet) {
                Uri soundUri = RingtoneManager.getActualDefaultRingtoneUri(appContext, RingtoneManager.TYPE_ALARM);
                if (soundUri == null) soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
                if (soundUri == null) soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
                try {
                    mediaPlayer = new MediaPlayer();
                    mediaPlayer.setWakeMode(appContext, PowerManager.PARTIAL_WAKE_LOCK);
                    mediaPlayer.setAudioAttributes(audioAttributes);
                    mediaPlayer.setDataSource(appContext, soundUri);
                    mediaPlayer.setLooping(true);
                    mediaPlayer.prepare();
                    mediaPlayer.start();
                    sourceSet = true;
                } catch (Exception uriEx) {
                    Log.w(TAG, "System URI playback failed: " + uriEx.getMessage());
                    stopMediaPlayerOnly();
                }
            }

            if (mediaPlayer != null) {
                mediaPlayer.setOnErrorListener((mp, what, extra) -> {
                    stopMediaPlayerOnly();
                    startRingtoneFallback(appContext);
                    return true;
                });
                mediaPlayer.setOnCompletionListener(mp -> {
                    try {
                        mp.seekTo(0);
                        mp.start();
                    } catch (Exception ex) {
                        stopMediaPlayerOnly();
                        startAlarm(appContext);
                    }
                });
            }

            isPlaying = true;
            startWatchdog();
        } catch (Exception e) {
            Log.e(TAG, "MediaPlayer failed, using Ringtone fallback: " + e.getMessage(), e);
            startRingtoneFallback(appContext);
        }
    }

    private void startHardwareVibration(Context context) {
        try {
            vibrator = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
            if (vibrator != null && vibrator.hasVibrator()) {
                long[] pattern = {0, 800, 400, 800, 400, 1200};
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
                } else {
                    vibrator.vibrate(pattern, 0);
                }
            }
        } catch (Exception vex) {
            Log.w(TAG, "Vibration start warning: " + vex.getMessage());
        }
    }

    private synchronized void startRingtoneFallback(Context context) {
        try {
            startHardwareVibration(context);
            if (fallbackRingtone == null || !fallbackRingtone.isPlaying()) {
                Uri ringtoneUri = RingtoneManager.getActualDefaultRingtoneUri(context, RingtoneManager.TYPE_ALARM);
                if (ringtoneUri == null) ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
                if (ringtoneUri == null) ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
                fallbackRingtone = RingtoneManager.getRingtone(context, ringtoneUri);
                if (fallbackRingtone != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        fallbackRingtone.setLooping(true);
                    }
                    AudioAttributes aa = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build();
                    fallbackRingtone.setAudioAttributes(aa);
                    fallbackRingtone.play();
                    isPlaying = true;
                }
            }
            startWatchdog();
        } catch (Exception ex) {
            Log.e(TAG, "Ringtone fallback failed: " + ex.getMessage(), ex);
        }
    }

    private synchronized void startWatchdog() {
        stopWatchdog();
        watchdogExecutor = Executors.newSingleThreadScheduledExecutor();
        watchdogExecutor.scheduleWithFixedDelay(() -> {
            if (!isPlaying) return;
            try {
                boolean audioActive = false;
                if (mediaPlayer != null) {
                    try {
                        if (mediaPlayer.isPlaying()) {
                            audioActive = true;
                        } else {
                            mediaPlayer.seekTo(0);
                            mediaPlayer.start();
                            audioActive = true;
                        }
                    } catch (Exception mpEx) {
                        stopMediaPlayerOnly();
                    }
                }
                if (!audioActive && fallbackRingtone != null) {
                    try {
                        if (fallbackRingtone.isPlaying()) {
                            audioActive = true;
                        } else {
                            fallbackRingtone.play();
                            audioActive = true;
                        }
                    } catch (Exception ignored) {}
                }
                if (!audioActive && appContext != null) {
                    startAlarm(appContext);
                }
                if (vibrator == null && appContext != null) {
                    startHardwareVibration(appContext);
                }
            } catch (Exception ignored) {}
        }, 1, 1, TimeUnit.SECONDS);
    }

    private synchronized void stopWatchdog() {
        if (watchdogExecutor != null) {
            try {
                watchdogExecutor.shutdownNow();
            } catch (Exception ignored) {}
            watchdogExecutor = null;
        }
    }

    public synchronized void stopAlarm() {
        stopAlarm(null);
    }

    public synchronized void stopAlarm(Context context) {
        isPlaying = false;
        stopWatchdog();
        stopMediaPlayerOnly();

        if (fallbackRingtone != null) {
            try {
                if (fallbackRingtone.isPlaying()) {
                    fallbackRingtone.stop();
                }
            } catch (Exception ignored) {}
            fallbackRingtone = null;
        }

        if (vibrator != null) {
            try {
                vibrator.cancel();
            } catch (Exception ignored) {}
            vibrator = null;
        }

        Context ctx = context != null ? context : appContext;
        if (ctx != null && audioFocusRequest != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
            if (am != null) {
                try {
                    am.abandonAudioFocusRequest(audioFocusRequest);
                } catch (Exception ignored) {}
            }
            audioFocusRequest = null;
        }

        if (cpuWakeLock != null && cpuWakeLock.isHeld()) {
            try {
                cpuWakeLock.release();
            } catch (Exception ignored) {}
            cpuWakeLock = null;
        }
        if (screenWakeLock != null && screenWakeLock.isHeld()) {
            try {
                screenWakeLock.release();
            } catch (Exception ignored) {}
            screenWakeLock = null;
        }
    }

    private void stopMediaPlayerOnly() {
        if (mediaPlayer != null) {
            try {
                if (mediaPlayer.isPlaying()) mediaPlayer.stop();
            } catch (Exception ignored) {}
            try {
                mediaPlayer.reset();
            } catch (Exception ignored) {}
            try {
                mediaPlayer.release();
            } catch (Exception ignored) {}
            mediaPlayer = null;
        }
    }

    public synchronized boolean isPlaying() {
        return isPlaying;
    }
}
