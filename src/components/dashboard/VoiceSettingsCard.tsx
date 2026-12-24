import React, { useState, useEffect } from 'react';
import {
  Volume2,
  VolumeX,
  Bot,
  Settings2,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  LogOut,
  SunMedium,
  RotateCcw,
  Save,
  Mic,
  Sliders,
  Sparkles,
  Zap,
  Bell,
} from 'lucide-react';
import { SpeechService, DEFAULT_VOICE_CONFIG } from '../../services/speech.service';
import type { VoiceConfig } from '../../services/speech.service';
import { SoundService } from '../../services/audio.service';
import { ProviderFactory } from '../../providers/provider-factory';
import { NotificationService } from '../../services/notification-permission.service';
import { useAuthStore } from '../../store/useAuthStore';
import { useToastStore } from '../../store/useToastStore';
import type { NotificationPreferences } from '../../types/database.types';

export interface VoiceSettingsCardProps {
  teacherName?: string;
  institutionName?: string;
}

export const VoiceSettingsCard: React.FC<VoiceSettingsCardProps> = ({
  teacherName = 'Guru',
  institutionName = 'SMP Terpadu Al-Ittihadiyah',
}) => {
  const { user, token } = useAuthStore();
  const { showToast } = useToastStore();
  const [config, setConfig] = useState<VoiceConfig>(SpeechService.getConfig());
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [isTesting, setIsTesting] = useState<boolean>(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState<boolean>(false);
  const [activeTestType, setActiveTestType] = useState<'WELCOME' | 'CHECK_IN' | 'CHECK_OUT' | null>(null);

  // Sound effect mute states
  const [chimeMuted, setChimeMutedState] = useState<boolean>(() => SoundService.getIsChimeMuted());
  const [attendanceSoundMuted, setAttendanceSoundMutedState] = useState<boolean>(() => SoundService.getIsAttendanceSoundMuted());

  // Track currently active text input for inserting placeholder tags on tap
  const [lastFocusedField, setLastFocusedField] = useState<'welcomeTemplate' | 'checkInTemplate' | 'checkOutTemplate'>('welcomeTemplate');

  const syncFromCloud = React.useCallback(async () => {
    if (!user?.id) return;
    const prefs = await NotificationService.syncPreferencesFromCloud(user.id, token || undefined);
    if (prefs) {
      setConfig(SpeechService.getConfig());
      setChimeMutedState(SoundService.getIsChimeMuted());
      setAttendanceSoundMutedState(SoundService.getIsAttendanceSoundMuted());
    }
  }, [user?.id, token]);

  useEffect(() => {
    SpeechService.setUser(user?.id);
    setConfig(SpeechService.getConfig());
    syncFromCloud();

    const loadVoices = () => {
      const voices = SpeechService.getAvailableVoices();
      setAvailableVoices(voices);
    };

    loadVoices();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }

    const handleRemotePrefs = () => {
      syncFromCloud();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('smart_absensi_prefs_updated', handleRemotePrefs);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('smart_absensi_prefs_updated', handleRemotePrefs);
      }
    };
  }, [user?.id, syncFromCloud]);

  const persistCloudVoicePrefs = async (
    patch: Partial<NotificationPreferences>,
    silentError = false
  ): Promise<boolean> => {
    if (!user?.id) return true;
    setIsSyncingCloud(true);
    try {
      const provider = ProviderFactory.getProvider();
      const res = await provider.saveNotificationPreferences(user.id, patch, token || '');
      const ok = res === true || (typeof res === 'object' && res !== null && 'user_id' in res);
      if (!ok && !silentError) {
        showToast(
          'warning',
          'Sinkronisasi Cloud Tertunda',
          'Perubahan tersimpan di perangkat ini, namun gagal menyinkronkan ke cloud.'
        );
      }
      return ok;
    } catch {
      if (!silentError) {
        showToast(
          'warning',
          'Sinkronisasi Cloud Tertunda',
          'Perubahan tersimpan di perangkat ini, namun koneksi cloud bermasalah.'
        );
      }
      return false;
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleToggle = () => {
    const nextEnabled = !config.isEnabled;
    const updated = SpeechService.updateConfig({ isEnabled: nextEnabled });
    setConfig(updated);
    persistCloudVoicePrefs({
      voice_enabled: nextEnabled,
      voice_config: updated,
    });
    if (nextEnabled) {
      SpeechService.speak(`Pengumuman suara Bahasa Indonesia diaktifkan.`);
      showToast('info', 'Pengumuman Suara Aktif', 'Pengumuman suara disinkronkan ke seluruh perangkat Anda.');
    } else {
      SpeechService.cancel();
      showToast('info', 'Pengumuman Suara Nonaktif', 'Pengumuman suara otomatis dimatikan.');
    }
  };

  const handleToggleChime = () => {
    const next = !chimeMuted;
    SoundService.setChimeMuted(next);
    setChimeMutedState(next);
    persistCloudVoicePrefs({ chime_enabled: !next });
    showToast(
      'info',
      next ? 'Nada Chime Dimatikan' : 'Nada Chime Diaktifkan',
      next ? 'Dering notifikasi dibisukan di akun Anda.' : 'Dering notifikasi berbunyi saat ada pesan baru.'
    );
  };

  const handleToggleAttendanceSound = () => {
    const next = !attendanceSoundMuted;
    SoundService.setAttendanceSoundMuted(next);
    setAttendanceSoundMutedState(next);
    persistCloudVoicePrefs({ attendance_sound_enabled: !next });
    showToast(
      'info',
      next ? 'Suara Presensi Dimatikan' : 'Suara Presensi Diaktifkan',
      next ? 'Efek nada sukses presensi dibisukan.' : 'Efek nada sukses presensi berbunyi saat scan.'
    );
  };

  const handleChange = (key: keyof VoiceConfig, value: unknown) => {
    const updated = SpeechService.updateConfig({ [key]: value });
    setConfig(updated);
  };

  const handleTestVoice = (type: 'WELCOME' | 'CHECK_IN' | 'CHECK_OUT') => {
    setIsTesting(true);
    setActiveTestType(type);
    if (type === 'WELCOME') {
      SpeechService.speakWelcomeGreeting(teacherName, institutionName);
    } else if (type === 'CHECK_IN') {
      SpeechService.speakAttendanceSuccess(teacherName, 'CHECK_IN');
    } else {
      SpeechService.speakAttendanceSuccess(teacherName, 'CHECK_OUT');
    }
    setTimeout(() => {
      setIsTesting(false);
      setActiveTestType(null);
    }, 3200);
  };

  const handleApplyPreset = (pitch: number, rate: number, label: string) => {
    const updated = SpeechService.updateConfig({ pitch, rate });
    setConfig(updated);
    persistCloudVoicePrefs({ voice_enabled: updated.isEnabled, voice_config: updated }, true);
    showToast('success', `Preset ${label} Diterapkan`, `Pitch set ke ${pitch}, Kecepatan set ke ${rate}x`);
  };

  const handleInsertVariable = (variableTag: string) => {
    const currentVal = config[lastFocusedField] || '';
    const updatedVal = currentVal ? `${currentVal} ${variableTag}` : variableTag;
    handleChange(lastFocusedField, updatedVal);
    showToast('info', 'Variabel Disisipkan', `Menambahkan ${variableTag} ke template ucapan.`);
  };

  const handleResetDefault = () => {
    const reset = SpeechService.resetToDefault();
    setConfig(reset);
    persistCloudVoicePrefs({ voice_enabled: reset.isEnabled, voice_config: reset }, true);
    showToast('info', 'Pengaturan Suara Direset', 'Semua model suara dan teks ucapan telah kembali ke default.');
  };

  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-white border border-[#D1E7DD] shadow-xs transition-all space-y-3.5">
      {/* Top Header & Master Quick Toggle */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-all border ${
              config.isEnabled
                ? 'bg-[#0D5C46] text-[#DEF022] border-[#0D5C46]'
                : 'bg-[#F4FBF7] text-[#4A7364] border-[#D1E7DD]'
            }`}
          >
            {config.isEnabled ? <Bot className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
          </div>

          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="font-semibold text-[#0B291F] text-sm tracking-tight leading-snug">
                Pengumuman Suara
              </h3>
              <span className="px-2 py-0.5 text-xs font-semibold bg-[#EBF9C5] text-[#0B291F] rounded-full border border-[#DEF022] leading-none">
                ID-ID
              </span>
            </div>
            <p className="text-xs text-[#4A7364] font-medium leading-snug">
              Sapaan nama guru &amp; konfirmasi presensi bersuara.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggle}
          aria-label={config.isEnabled ? 'Matikan Pengumuman Suara' : 'Aktifkan Pengumuman Suara'}
          className={`min-h-11 px-3.5 rounded-xl font-bold text-xs transition-all shrink-0 cursor-pointer flex items-center gap-1.5 border active:scale-95 ${
            config.isEnabled
              ? 'bg-[#0D5C46] hover:bg-[#0A4333] text-white border-[#0D5C46]'
              : 'bg-[#F4FBF7] hover:bg-[#EEF9F4] text-[#4A7364] border-[#D1E7DD]'
          }`}
        >
          {config.isEnabled ? <Volume2 className="w-4 h-4 text-[#DEF022]" /> : <VolumeX className="w-4 h-4" />}
          <span>{config.isEnabled ? 'Aktif' : 'Nonaktif'}</span>
        </button>
      </div>

      {config.isEnabled && (
        <div className="pt-3 border-t border-[#E6F2EC] space-y-3">
          {/* Audio Chimes Quick Bar */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleToggleChime}
              className={`min-h-10 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer active:scale-95 ${
                !chimeMuted
                  ? 'bg-[#EBF9C5] text-[#0B291F] border-[#DEF022]'
                  : 'bg-[#F4FBF7] text-[#4A7364] border-[#D1E7DD]'
              }`}
            >
              <Bell className="w-3.5 h-3.5 text-[#0D5C46]" />
              <span>Dering Notifikasi: {!chimeMuted ? 'Aktif' : 'Bisu'}</span>
            </button>
            <button
              type="button"
              onClick={handleToggleAttendanceSound}
              className={`min-h-10 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer active:scale-95 ${
                !attendanceSoundMuted
                  ? 'bg-[#EBF9C5] text-[#0B291F] border-[#DEF022]'
                  : 'bg-[#F4FBF7] text-[#4A7364] border-[#D1E7DD]'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5 text-[#0D5C46]" />
              <span>Efek Presensi: {!attendanceSoundMuted ? 'Aktif' : 'Bisu'}</span>
            </button>
          </div>
          {/* Sub-header & Expand Drawer Bar */}
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-[#0B291F] flex items-center gap-1.5 text-xs">
              <Settings2 className="w-4 h-4 text-[#0D5C46]" />
              <span>Pengaturan Model &amp; Sapaan</span>
            </span>

            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="min-h-10 px-3 py-1.5 text-[#0D5C46] hover:text-[#0A4333] font-semibold text-xs bg-[#F4FBF7] hover:bg-[#EEF9F4] rounded-xl transition-all cursor-pointer flex items-center gap-1 border border-[#D1E7DD] shrink-0"
            >
              <span>{isExpanded ? 'Tutup Pengaturan' : 'Buka Pengaturan'}</span>
              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          {/* Quick Test Voice Buttons Grid */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => handleTestVoice('WELCOME')}
              disabled={isTesting}
              className={`min-h-11 py-2 px-2 rounded-xl border text-xs font-semibold transition-all flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 active:scale-95 ${
                activeTestType === 'WELCOME'
                  ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                  : 'bg-[#F4FBF7] hover:bg-[#EEF9F4] text-[#0B291F] border-[#D1E7DD]'
              }`}
            >
              {activeTestType === 'WELCOME' ? (
                <Volume2 className="w-3.5 h-3.5 animate-bounce text-[#DEF022]" />
              ) : (
                <SunMedium className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
              )}
              <span className="truncate">Tes Sapaan</span>
            </button>

            <button
              type="button"
              onClick={() => handleTestVoice('CHECK_IN')}
              disabled={isTesting}
              className={`min-h-11 py-2 px-2 rounded-xl border text-xs font-semibold transition-all flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 active:scale-95 ${
                activeTestType === 'CHECK_IN'
                  ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                  : 'bg-[#F4FBF7] hover:bg-[#EEF9F4] text-[#0B291F] border-[#D1E7DD]'
              }`}
            >
              {activeTestType === 'CHECK_IN' ? (
                <Volume2 className="w-3.5 h-3.5 animate-bounce text-[#DEF022]" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
              )}
              <span className="truncate">Tes Masuk</span>
            </button>

            <button
              type="button"
              onClick={() => handleTestVoice('CHECK_OUT')}
              disabled={isTesting}
              className={`min-h-11 py-2 px-2 rounded-xl border text-xs font-semibold transition-all flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 active:scale-95 ${
                activeTestType === 'CHECK_OUT'
                  ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                  : 'bg-[#F4FBF7] hover:bg-[#EEF9F4] text-[#0B291F] border-[#D1E7DD]'
              }`}
            >
              {activeTestType === 'CHECK_OUT' ? (
                <Volume2 className="w-3.5 h-3.5 animate-bounce text-[#DEF022]" />
              ) : (
                <LogOut className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
              )}
              <span className="truncate">Tes Pulang</span>
            </button>
          </div>

          {/* Expanded Advanced Voice Model & Text Customization Controls */}
          {isExpanded && (
            <div className="p-3.5 sm:p-4 bg-[#F4FBF7] rounded-2xl border border-[#D1E7DD] space-y-4 animate-fadeIn">
              {/* 1. Voice Model Selector */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-[#0B291F]">
                  <Mic className="w-3.5 h-3.5 text-[#0D5C46]" />
                  <span>Model Suara Synthesizer:</span>
                </label>
                <select
                  value={config.selectedVoiceURI}
                  onChange={(e) => handleChange('selectedVoiceURI', e.target.value)}
                  className="w-full min-h-11 p-2.5 bg-white border border-[#D1E7DD] text-base sm:text-sm font-medium text-[#0B291F] rounded-xl outline-none focus:ring-2 focus:ring-[#0D5C46] transition-all"
                >
                  <option value="DEFAULT_ID">Otomatis (Bahasa Indonesia Standar)</option>
                  {availableVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang}) {v.lang.includes('id') || v.name.toLowerCase().includes('indonesia') ? '[Bahasa Indonesia]' : ''}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-[#4A7364] font-medium leading-normal flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
                  <span>Sistem otomatis mendeteksi model suara Bahasa Indonesia dari HP/Laptop Anda.</span>
                </p>
              </div>

              {/* 2. Preset Suara Cepat (1-Tap Presets) */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-xs font-semibold text-[#0B291F]">
                  <span className="flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5 text-[#0D5C46]" />
                    <span>Preset Karakter Suara:</span>
                  </span>
                  <span className="text-xs text-[#4A7364] font-medium">1-Tap Atur Suara</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleApplyPreset(1.0, 0.95, 'Standard')}
                    className="min-h-11 p-2 bg-white hover:bg-[#EBF9C5] border border-[#D1E7DD] rounded-xl text-xs font-semibold text-[#0B291F] text-center transition-all cursor-pointer"
                  >
                    Standar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyPreset(1.25, 1.0, 'Wanita')}
                    className="min-h-11 p-2 bg-white hover:bg-[#EBF9C5] border border-[#D1E7DD] rounded-xl text-xs font-semibold text-[#0B291F] text-center transition-all cursor-pointer"
                  >
                    Wanita
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyPreset(1.38, 1.05, 'Tinggi')}
                    className="min-h-11 p-2 bg-[#F2FBC2] hover:bg-[#DEF022] border border-[#DEF022] rounded-xl text-xs font-semibold text-[#0B291F] text-center transition-all cursor-pointer col-span-2 sm:col-span-1"
                  >
                    Tinggi (1.38)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyPreset(0.85, 0.9, 'Pria')}
                    className="min-h-11 p-2 bg-white hover:bg-[#EBF9C5] border border-[#D1E7DD] rounded-xl text-xs font-semibold text-[#0B291F] text-center transition-all cursor-pointer"
                  >
                    Pria (Berat)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyPreset(1.0, 1.15, 'Cepat')}
                    className="min-h-11 p-2 bg-white hover:bg-[#EBF9C5] border border-[#D1E7DD] rounded-xl text-xs font-semibold text-[#0B291F] text-center transition-all cursor-pointer"
                  >
                    Cepat (1.15x)
                  </button>
                </div>
              </div>

              {/* 3. Pitch & Speed Sliders */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                <div className="space-y-1.5 p-3 bg-white rounded-xl border border-[#D1E7DD]">
                  <div className="flex justify-between text-xs font-semibold text-[#0B291F]">
                    <span className="flex items-center gap-1">
                      <Sliders className="w-3.5 h-3.5 text-[#0D5C46]" />
                      <span>Nada Suara (Pitch)</span>
                    </span>
                    <span className="font-mono text-[#0B291F] bg-[#EBF9C5] px-2 py-0.5 rounded-full text-xs">
                      {config.pitch}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.5"
                    max="1.5"
                    step="0.05"
                    value={config.pitch}
                    onChange={(e) => handleChange('pitch', parseFloat(e.target.value))}
                    className="w-full accent-[#0D5C46] cursor-pointer h-2 bg-[#EEF9F4] rounded-lg"
                  />
                  <div className="flex justify-between text-xs text-[#4A7364] font-medium">
                    <span>Berat / Pria (0.5)</span>
                    <span>Tinggi / Wanita (1.5)</span>
                  </div>
                </div>

                <div className="space-y-1.5 p-3 bg-white rounded-xl border border-[#D1E7DD]">
                  <div className="flex justify-between text-xs font-semibold text-[#0B291F]">
                    <span className="flex items-center gap-1">
                      <Zap className="w-3.5 h-3.5 text-[#0D5C46]" />
                      <span>Kecepatan (Rate)</span>
                    </span>
                    <span className="font-mono text-[#0B291F] bg-[#EBF9C5] px-2 py-0.5 rounded-full text-xs">
                      {config.rate}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.7"
                    max="1.3"
                    step="0.05"
                    value={config.rate}
                    onChange={(e) => handleChange('rate', parseFloat(e.target.value))}
                    className="w-full accent-[#0D5C46] cursor-pointer h-2 bg-[#EEF9F4] rounded-lg"
                  />
                  <div className="flex justify-between text-xs text-[#4A7364] font-medium">
                    <span>Santai (0.7x)</span>
                    <span>Cepat (1.3x)</span>
                  </div>
                </div>
              </div>

              {/* 4. Text Template Editors */}
              <div className="space-y-3 pt-2 border-t border-[#E6F2EC]">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between flex-wrap gap-1">
                    <span className="font-semibold text-xs text-[#0B291F]">
                      Kustomisasi Teks Pengumuman Suara:
                    </span>
                    <span className="text-xs text-[#4A7364] font-medium">
                      Ketuk chip untuk menyisipkan variabel:
                    </span>
                  </div>

                  {/* Interactive Variable Tag Chips for Mobile */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleInsertVariable('{nama}')}
                      className="min-h-9 px-2.5 py-1 text-xs font-mono font-semibold bg-[#EBF9C5] hover:bg-[#DEF022] text-[#0B291F] rounded-full border border-[#DEF022] transition-all cursor-pointer active:scale-95"
                    >
                      + &#123;nama&#125;
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInsertVariable('{sapaan}')}
                      className="min-h-9 px-2.5 py-1 text-xs font-mono font-semibold bg-[#EEF9F4] hover:bg-[#EBF9C5] text-[#0D5C46] rounded-full border border-[#D1E7DD] transition-all cursor-pointer active:scale-95"
                    >
                      + &#123;sapaan&#125;
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInsertVariable('{sekolah}')}
                      className="min-h-9 px-2.5 py-1 text-xs font-mono font-semibold bg-[#EEF9F4] hover:bg-[#EBF9C5] text-[#0D5C46] rounded-full border border-[#D1E7DD] transition-all cursor-pointer active:scale-95"
                    >
                      + &#123;sekolah&#125;
                    </button>
                  </div>
                </div>

                {/* Welcome Template Input */}
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#0B291F]">
                    1. Teks Sapaan Selamat Datang:
                  </label>
                  <input
                    type="text"
                    value={config.welcomeTemplate}
                    onFocus={() => setLastFocusedField('welcomeTemplate')}
                    onChange={(e) => handleChange('welcomeTemplate', e.target.value)}
                    placeholder={DEFAULT_VOICE_CONFIG.welcomeTemplate}
                    className="w-full min-h-11 p-2.5 bg-white border border-[#D1E7DD] text-base sm:text-sm font-medium text-[#0B291F] rounded-xl outline-none focus:ring-2 focus:ring-[#0D5C46] transition-all"
                  />
                </div>

                {/* Check-In Template Input */}
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#0B291F]">
                    2. Teks Konfirmasi Absen Masuk:
                  </label>
                  <input
                    type="text"
                    value={config.checkInTemplate}
                    onFocus={() => setLastFocusedField('checkInTemplate')}
                    onChange={(e) => handleChange('checkInTemplate', e.target.value)}
                    placeholder={DEFAULT_VOICE_CONFIG.checkInTemplate}
                    className="w-full min-h-11 p-2.5 bg-white border border-[#D1E7DD] text-base sm:text-sm font-medium text-[#0B291F] rounded-xl outline-none focus:ring-2 focus:ring-[#0D5C46] transition-all"
                  />
                </div>

                {/* Check-Out Template Input */}
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#0B291F]">
                    3. Teks Konfirmasi Absen Pulang:
                  </label>
                  <input
                    type="text"
                    value={config.checkOutTemplate}
                    onFocus={() => setLastFocusedField('checkOutTemplate')}
                    onChange={(e) => handleChange('checkOutTemplate', e.target.value)}
                    placeholder={DEFAULT_VOICE_CONFIG.checkOutTemplate}
                    className="w-full min-h-11 p-2.5 bg-white border border-[#D1E7DD] text-base sm:text-sm font-medium text-[#0B291F] rounded-xl outline-none focus:ring-2 focus:ring-[#0D5C46] transition-all"
                  />
                </div>
              </div>

              {/* Action Buttons Footer */}
              <div className="flex flex-col-reverse xs:flex-row items-center justify-between gap-2 pt-2 border-t border-[#E6F2EC]">
                <button
                  type="button"
                  onClick={handleResetDefault}
                  className="w-full xs:w-auto min-h-11 px-3.5 py-2 bg-white hover:bg-[#EEF9F4] text-[#0B291F] font-semibold text-xs rounded-xl border border-[#D1E7DD] transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-95"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#0D5C46]" />
                  <span>Reset Standar</span>
                </button>

                <button
                  type="button"
                  disabled={isSyncingCloud}
                  onClick={async () => {
                    const ok = await persistCloudVoicePrefs({
                      voice_enabled: config.isEnabled,
                      chime_enabled: !chimeMuted,
                      attendance_sound_enabled: !attendanceSoundMuted,
                      voice_config: config,
                    });
                    handleTestVoice('WELCOME');
                    if (ok) {
                      showToast(
                        'success',
                        'Pengaturan Disimpan Global',
                        'Pengaturan suara & audio berhasil disinkronkan antar perangkat.'
                      );
                    }
                  }}
                  className="w-full xs:w-auto min-h-11 px-4 py-2 bg-[#0D5C46] hover:bg-[#0A4333] text-white font-semibold text-xs rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-95 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5 text-[#DEF022]" />
                  <span>{isSyncingCloud ? 'Menyimpan...' : 'Simpan & Tes Suara'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

