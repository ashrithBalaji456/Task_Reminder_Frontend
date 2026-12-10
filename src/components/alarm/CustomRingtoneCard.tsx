import React, { useState, useEffect, useRef } from 'react';
import { Music, Upload, Trash2, Check, Play, Square, Volume2, AlarmClock, AlertCircle } from 'lucide-react';
import { GlassCard } from '../common/GlassCard';
import { AnimatedButton } from '../common/AnimatedButton';
import { customTaskSoundService, CustomTaskSound } from '../../utils/customTaskSoundService';
import { taskAlarmAudioService } from '../../utils/taskAlarmAudioService';
import { taskAlarmManager } from '../../utils/taskAlarmManager';
import { useToast } from '../../context/ToastContext';

export const CustomRingtoneCard: React.FC = () => {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [sounds, setSounds] = useState<CustomTaskSound[]>([]);
  const [activeSoundId, setActiveSoundId] = useState<string | null>(() =>
    localStorage.getItem('task_default_custom_sound_id')
  );
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadSounds = async () => {
    const list = await customTaskSoundService.getAllSounds();
    setSounds(list);
    setActiveSoundId(localStorage.getItem('task_default_custom_sound_id'));
  };

  useEffect(() => {
    loadSounds();
    const onChanged = () => loadSounds();
    window.addEventListener('task-custom-sounds-changed', onChanged);
    return () => {
      window.removeEventListener('task-custom-sounds-changed', onChanged);
      taskAlarmAudioService.stopPreview();
    };
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);

    if (file.size > 25 * 1024 * 1024) {
      setErrorMsg('Song file is too large (maximum size is 25 MB).');
      return;
    }

    setIsUploading(true);
    try {
      const saved = await customTaskSoundService.saveSound(file);
      await loadSounds();
      toast.success(`"${saved.name}" uploaded & set as alarm ringtone! 🎵`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save audio file.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handlePlayPreview = async (sound: CustomTaskSound) => {
    if (playingId === sound.id) {
      taskAlarmAudioService.stopPreview();
      setPlayingId(null);
      return;
    }
    const url = await customTaskSoundService.getSoundBlobUrl(sound.id);
    if (url) {
      setPlayingId(sound.id);
      taskAlarmAudioService.previewCustomSound(url, () => {
        setPlayingId((prev) => (prev === sound.id ? null : prev));
      });
    }
  };

  const handleSelectSong = async (sound: CustomTaskSound) => {
    await customTaskSoundService.setDefault(sound.id);
    await loadSounds();
    toast.success(`Alarm ringtone set to "${sound.name}"! 🎶`);
  };

  const handleSelectBuiltIn = async () => {
    await customTaskSoundService.useBuiltInTone();
    await loadSounds();
    toast.info('Switched back to built-in alarm tone.');
  };

  const handleDelete = async (sound: CustomTaskSound) => {
    if (playingId === sound.id) {
      taskAlarmAudioService.stopPreview();
      setPlayingId(null);
    }
    await customTaskSoundService.deleteSound(sound.id);
    await loadSounds();
    toast.info(`Removed "${sound.name}".`);
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <GlassCard className="p-6 space-y-5 border border-purple-200/80 shadow-xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-pink-500 to-purple-600 text-white flex items-center justify-center shrink-0 shadow-md">
            <Music className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-800 tracking-tight">
              Custom Song &amp; Alarm Ringtone 🎵
            </h3>
            <p className="text-xs text-slate-500">
              Upload any MP3, WAV, M4A, or OGG song — plays the <strong>full song on loop</strong> until you Stop or Snooze.
            </p>
          </div>
        </div>

        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac"
            onChange={handleFileChange}
            className="hidden"
          />
          <AnimatedButton
            type="button"
            size="sm"
            isLoading={isUploading}
            onClick={() => fileInputRef.current?.click()}
            icon={<Upload className="w-4 h-4" />}
          >
            {isUploading ? 'Uploading Song...' : 'Upload Song'}
          </AnimatedButton>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="space-y-2.5">
        {/* Built-in default tone option */}
        <div
          onClick={handleSelectBuiltIn}
          className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
            !activeSoundId
              ? 'bg-gradient-to-r from-rose-50 to-purple-50 border-purple-400 shadow-sm'
              : 'bg-white/70 border-slate-200/80 hover:border-purple-200'
          }`}
        >
          <div className="flex items-center gap-3">
            <div
              className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                !activeSoundId ? 'bg-purple-600 border-purple-600 text-white' : 'border-slate-300'
              }`}
            >
              {!activeSoundId && <Check className="w-3 h-3 stroke-[3]" />}
            </div>
            <div>
              <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-purple-600" />
                <span>Built-in Default Alarm Tone</span>
              </div>
              <p className="text-[11px] text-slate-500">Classic repeating alarm sound</p>
            </div>
          </div>

          {!activeSoundId && (
            <span className="text-[10px] font-extrabold uppercase bg-purple-100 text-purple-700 px-2.5 py-1 rounded-full border border-purple-200">
              Active
            </span>
          )}
        </div>

        {/* Uploaded custom songs */}
        {sounds.map((sound) => {
          const isActive = activeSoundId === sound.id || (!activeSoundId && sound.isDefault);
          const isPlaying = playingId === sound.id;

          return (
            <div
              key={sound.id}
              onClick={() => handleSelectSong(sound)}
              className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                isActive
                  ? 'bg-gradient-to-r from-rose-50 to-purple-50 border-purple-400 shadow-sm'
                  : 'bg-white/70 border-slate-200/80 hover:border-purple-200'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                    isActive ? 'bg-purple-600 border-purple-600 text-white' : 'border-slate-300'
                  }`}
                >
                  {isActive && <Check className="w-3 h-3 stroke-[3]" />}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-800 truncate flex items-center gap-1.5">
                    <span>🎵 {sound.name}</span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {formatSize(sound.sizeBytes)} • Full song loops until stopped
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {isActive && (
                  <span className="text-[10px] font-extrabold uppercase bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full border border-purple-200 hidden sm:inline">
                    Active
                  </span>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handlePlayPreview(sound);
                  }}
                  title={isPlaying ? 'Stop preview' : 'Play full song preview'}
                  className={`p-2 rounded-xl border transition cursor-pointer ${
                    isPlaying
                      ? 'bg-amber-400 text-slate-950 border-amber-500 animate-pulse'
                      : 'bg-white hover:bg-purple-50 text-purple-600 border-purple-200'
                  }`}
                >
                  {isPlaying ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(sound);
                  }}
                  title="Delete song"
                  className="p-2 rounded-xl bg-white hover:bg-rose-50 text-rose-500 border border-rose-200 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="pt-2 border-t border-purple-100 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-slate-500 font-medium">
          Works offline on both Website and Android Lock Screen.
        </span>
        <AnimatedButton
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            taskAlarmAudioService.stopPreview();
            setPlayingId(null);
            taskAlarmManager.triggerTestAlarm();
          }}
          icon={<AlarmClock className="w-4 h-4 text-rose-600" />}
        >
          Test Alarm With Selected Ringtone
        </AnimatedButton>
      </div>
    </GlassCard>
  );
};
