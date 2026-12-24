import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  X,
  Bell,
  Volume2,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Save,
  Loader2,
} from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { useToastStore } from '../../store/useToastStore';
import { ProviderFactory } from '../../providers/provider-factory';
import { SoundService } from '../../services/audio.service';
import { SpeechService } from '../../services/speech.service';
import type { NotificationPreferences } from '../../types/database.types';

export interface NotificationPreferencesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const NotificationPreferencesModal: React.FC<NotificationPreferencesModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { user, token } = useAuthStore();
  const { showToast } = useToastStore();

  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Canonical DB columns synced across Desktop & Mobile
  const [prefs, setPrefs] = useState<NotificationPreferences>({
    user_id: user?.id || '',
    push_enabled: true,
    attendance_enabled: true,
    leave_enabled: true,
    schedule_enabled: true,
    announcement_enabled: true,
    critical_enabled: true,
    sound_enabled: true,
    chime_enabled: true,
    attendance_sound_enabled: true,
    voice_enabled: true,
    auto_greeting_enabled: false,
    quiet_hours_enabled: false,
    quiet_hours_start: '21:00',
    quiet_hours_end: '05:00',
  });

  const applyPrefsToState = useCallback(
    (data: NotificationPreferences) => {
      const quietActive = Boolean(
        data.quiet_hours_enabled ?? (data.quiet_hours_start && data.quiet_hours_end)
      );
      const normalized: NotificationPreferences = {
        ...data,
        user_id: user?.id || data.user_id || '',
        push_enabled: data.push_enabled ?? true,
        attendance_enabled: data.attendance_enabled ?? data.attendance_alerts ?? true,
        leave_enabled: data.leave_enabled ?? data.leave_alerts ?? true,
        schedule_enabled: data.schedule_enabled ?? data.event_alerts ?? true,
        announcement_enabled: data.announcement_enabled ?? true,
        critical_enabled: data.critical_enabled ?? true,
        sound_enabled: data.sound_enabled ?? true,
        chime_enabled: data.chime_enabled ?? true,
        attendance_sound_enabled: data.attendance_sound_enabled ?? true,
        voice_enabled: data.voice_enabled ?? true,
        auto_greeting_enabled: data.auto_greeting_enabled ?? false,
        quiet_hours_enabled: quietActive,
        quiet_hours_start: data.quiet_hours_start || '21:00',
        quiet_hours_end: data.quiet_hours_end || '05:00',
      };

      setPrefs(normalized);
      SoundService.syncFromPreferences({
        sound_enabled: normalized.sound_enabled,
        chime_enabled: normalized.chime_enabled,
        attendance_sound_enabled: normalized.attendance_sound_enabled,
        quiet_hours_start: quietActive ? normalized.quiet_hours_start : null,
        quiet_hours_end: quietActive ? normalized.quiet_hours_end : null,
      });
      SpeechService.setUser(user?.id);
      SpeechService.applyRemotePreferences({
        voice_enabled: normalized.voice_enabled,
        voice_config: normalized.voice_config || null,
      });
    },
    [user?.id]
  );

  const loadPrefs = useCallback(async () => {
    if (!user?.id) return;
    setIsLoading(true);
    setSaveError(null);
    try {
      const provider = ProviderFactory.getProvider();
      const cloudPrefs = await provider.getNotificationPreferences(user.id, token || '');
      if (cloudPrefs) {
        applyPrefsToState(cloudPrefs);
      }
    } catch (err) {
      console.warn('Failed to load cloud notification preferences:', err);
    } finally {
      setIsLoading(false);
    }
  }, [user?.id, token, applyPrefsToState]);

  useEffect(() => {
    if (!isOpen) return;
    document.body.style.overflow = 'hidden';
    loadPrefs();

    const handleRemotePrefs = () => {
      loadPrefs();
    };
    window.addEventListener('smart_absensi_prefs_updated', handleRemotePrefs);

    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('smart_absensi_prefs_updated', handleRemotePrefs);
    };
  }, [isOpen, loadPrefs]);

  if (!isOpen) return null;

  const isQuietEnabled = Boolean(prefs.quiet_hours_enabled);

  const handleSave = async () => {
    if (!user?.id) return;
    setIsSaving(true);
    setSaveError(null);

    try {
      const payloadToSave: Partial<NotificationPreferences> = {
        user_id: user.id,
        push_enabled: Boolean(prefs.push_enabled),
        attendance_enabled: Boolean(prefs.attendance_enabled),
        leave_enabled: Boolean(prefs.leave_enabled),
        schedule_enabled: Boolean(prefs.schedule_enabled),
        announcement_enabled: Boolean(prefs.announcement_enabled),
        critical_enabled: Boolean(prefs.critical_enabled),
        sound_enabled: Boolean(prefs.sound_enabled),
        chime_enabled: Boolean(prefs.chime_enabled),
        attendance_sound_enabled: Boolean(prefs.attendance_sound_enabled),
        voice_enabled: Boolean(prefs.voice_enabled),
        auto_greeting_enabled: Boolean(prefs.auto_greeting_enabled),
        quiet_hours_enabled: isQuietEnabled,
        quiet_hours_start: isQuietEnabled ? prefs.quiet_hours_start || '21:00' : null,
        quiet_hours_end: isQuietEnabled ? prefs.quiet_hours_end || '05:00' : null,
        attendance_alerts: Boolean(prefs.attendance_enabled),
        leave_alerts: Boolean(prefs.leave_enabled),
        event_alerts: Boolean(prefs.schedule_enabled),
      };

      const provider = ProviderFactory.getProvider();
      const saveResult = await provider.saveNotificationPreferences(user.id, payloadToSave, token || '');

      const isSucceeded =
        saveResult === true ||
        (typeof saveResult === 'object' && saveResult !== null && 'user_id' in saveResult);

      if (!isSucceeded) {
        const errMsg = 'Gagal menyimpan preferensi notifikasi ke cloud. Periksa koneksi Anda lalu coba lagi.';
        setSaveError(errMsg);
        showToast('error', 'Gagal Menyimpan Preferensi', errMsg);
        return;
      }

      SoundService.syncFromPreferences({
        sound_enabled: payloadToSave.sound_enabled,
        chime_enabled: payloadToSave.chime_enabled,
        attendance_sound_enabled: payloadToSave.attendance_sound_enabled,
        quiet_hours_start: payloadToSave.quiet_hours_start ?? null,
        quiet_hours_end: payloadToSave.quiet_hours_end ?? null,
      });
      SpeechService.setUser(user.id);
      SpeechService.applyRemotePreferences({ voice_enabled: payloadToSave.voice_enabled });

      showToast(
        'success',
        'Preferensi Tersimpan Global',
        'Pengaturan notifikasi dan suara telah disinkronkan ke seluruh perangkat Anda.'
      );
      onClose();
    } catch (err: any) {
      const errMsg = err?.message || 'Gagal menyimpan preferensi notifikasi.';
      setSaveError(errMsg);
      showToast('error', 'Terjadi Kesalahan', errMsg);
    } finally {
      setIsSaving(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0B291F]/60 md:p-4 md:backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notif-prefs-title"
    >
      {/* Container: 100dvh Full-Screen on Mobile (Infinix Note 8 standard), Card Modal on Desktop */}
      <div className="w-full h-dvh md:h-auto md:max-h-[90dvh] md:max-w-lg bg-white md:rounded-2xl shadow-2xl flex flex-col overflow-hidden border-0 md:border md:border-[#D1E7DD]">
        {/* 1. Sticky Header */}
        <header className="h-14 sm:h-16 px-4 bg-[#0D5C46] text-white flex items-center justify-between shrink-0 sticky top-0 z-20 pt-[env(safe-area-inset-top)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Pengaturan Notifikasi"
              className="w-11 h-11 rounded-xl flex items-center justify-center text-[#EBF9C5] hover:text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5 md:hidden" />
              <X className="w-5 h-5 hidden md:block" />
            </button>
            <div className="min-w-0">
              <h2 id="notif-prefs-title" className="text-sm sm:text-base font-extrabold text-white truncate">
                Preferensi Notifikasi &amp; Audio
              </h2>
              <p className="text-[11px] text-[#EAF89B] truncate">
                Tersinkronisasi otomatis antar HP dan Laptop
              </p>
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-[#0A4333] border border-white/15 flex items-center justify-center shrink-0">
            <Bell className="w-4 h-4 text-[#DEF022]" />
          </div>
        </header>

        {/* 2. Scrollable Workspace */}
        <main className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-4 bg-[#F4FBF7]">
          {saveError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-2.5 text-xs font-semibold"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{saveError}</span>
            </div>
          )}

          {isLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-[#4A7364] text-xs font-medium">
              <Loader2 className="w-5 h-5 animate-spin text-[#0D5C46]" />
              <span>Memuat preferensi cloud...</span>
            </div>
          ) : (
            <div className="w-full max-w-lg mx-auto space-y-4">
              {/* Section 1: Alert Categories */}
              <section className="bg-white rounded-2xl border border-[#D1E7DD] p-4 space-y-2.5">
                <h3 className="text-xs font-bold text-[#0B291F] flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-[#0D5C46]" />
                  <span>Kategori Notifikasi Masuk</span>
                </h3>

                <label className="flex items-center justify-between gap-3 p-2.5 min-h-11 rounded-xl border border-[#E6F2EC] bg-[#F4FBF7] hover:bg-[#EEF9F4] cursor-pointer">
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-[#0B291F]">Push Notification Layar Kunci</p>
                    <p className="text-[11px] text-[#4A7364]">Terima dorongan notifikasi saat aplikasi ditutup</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.push_enabled)}
                    onChange={(e) => setPrefs({ ...prefs, push_enabled: e.target.checked })}
                    className="w-5 h-5 rounded border-[#D1E7DD] accent-[#0D5C46] text-[#0D5C46] focus:ring-[#0D5C46] shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 p-2.5 min-h-11 rounded-xl border border-[#E6F2EC] bg-[#F4FBF7] hover:bg-[#EEF9F4] cursor-pointer">
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-[#0B291F]">Pengingat &amp; Status Presensi</p>
                    <p className="text-[11px] text-[#4A7364]">Konfirmasi masuk, pulang, dan jadwal harian</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.attendance_enabled)}
                    onChange={(e) => setPrefs({ ...prefs, attendance_enabled: e.target.checked })}
                    className="w-5 h-5 rounded border-[#D1E7DD] accent-[#0D5C46] text-[#0D5C46] focus:ring-[#0D5C46] shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 p-2.5 min-h-11 rounded-xl border border-[#E6F2EC] bg-[#F4FBF7] hover:bg-[#EEF9F4] cursor-pointer">
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-[#0B291F]">Status Cuti, Izin &amp; Koreksi</p>
                    <p className="text-[11px] text-[#4A7364]">Notifikasi persetujuan dan pengajuan izin</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.leave_enabled)}
                    onChange={(e) => setPrefs({ ...prefs, leave_enabled: e.target.checked })}
                    className="w-5 h-5 rounded border-[#D1E7DD] accent-[#0D5C46] text-[#0D5C46] focus:ring-[#0D5C46] shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 p-2.5 min-h-11 rounded-xl border border-[#E6F2EC] bg-[#F4FBF7] hover:bg-[#EEF9F4] cursor-pointer">
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-[#0B291F]">Pengumuman Resmi Sekolah</p>
                    <p className="text-[11px] text-[#4A7364]">Siaran dari Admin &amp; Kepala Sekolah</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.announcement_enabled)}
                    onChange={(e) => setPrefs({ ...prefs, announcement_enabled: e.target.checked })}
                    className="w-5 h-5 rounded border-[#D1E7DD] accent-[#0D5C46] text-[#0D5C46] focus:ring-[#0D5C46] shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 p-2.5 min-h-11 rounded-xl border border-[#E6F2EC] bg-[#F4FBF7] hover:bg-[#EEF9F4] cursor-pointer">
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-[#0B291F]">Jadwal Mengajar &amp; Agenda</p>
                    <p className="text-[11px] text-[#4A7364]">Pengingat agenda sekolah &amp; jadwal KBM</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.schedule_enabled)}
                    onChange={(e) => setPrefs({ ...prefs, schedule_enabled: e.target.checked })}
                    className="w-5 h-5 rounded border-[#D1E7DD] accent-[#0D5C46] text-[#0D5C46] focus:ring-[#0D5C46] shrink-0"
                  />
                </label>
              </section>

              {/* Section 2: Audio & Voice Synthesis */}
              <section className="bg-white rounded-2xl border border-[#D1E7DD] p-4 space-y-2.5">
                <h3 className="text-xs font-bold text-[#0B291F] flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-[#0D5C46]" />
                  <span>Efek Audio &amp; Pengumuman Suara</span>
                </h3>

                <label className="flex items-center justify-between gap-3 p-2.5 min-h-11 rounded-xl border border-[#E6F2EC] bg-[#F4FBF7] cursor-pointer">
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-[#0B291F]">Efek Suara Aplikasi (Master Audio)</p>
                    <p className="text-[11px] text-[#4A7364]">Aktifkan seluruh nada aplikasi di perangkat</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.sound_enabled)}
                    onChange={(e) => setPrefs({ ...prefs, sound_enabled: e.target.checked })}
                    className="w-5 h-5 rounded border-[#D1E7DD] accent-[#0D5C46] text-[#0D5C46] focus:ring-[#0D5C46] shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 p-2.5 min-h-11 rounded-xl border border-[#E6F2EC] bg-[#F4FBF7] cursor-pointer">
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-[#0B291F]">Dering Notifikasi Masuk (Chime)</p>
                    <p className="text-[11px] text-[#4A7364]">Nada dering saat ada notifikasi baru</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.chime_enabled)}
                    onChange={(e) => setPrefs({ ...prefs, chime_enabled: e.target.checked })}
                    className="w-5 h-5 rounded border-[#D1E7DD] accent-[#0D5C46] text-[#0D5C46] focus:ring-[#0D5C46] shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 p-2.5 min-h-11 rounded-xl border border-[#E6F2EC] bg-[#F4FBF7] cursor-pointer">
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-[#0B291F]">Efek Nada Scan Presensi</p>
                    <p className="text-[11px] text-[#4A7364]">Nada sukses dan terima kasih setelah scan QR</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.attendance_sound_enabled)}
                    onChange={(e) => setPrefs({ ...prefs, attendance_sound_enabled: e.target.checked })}
                    className="w-5 h-5 rounded border-[#D1E7DD] accent-[#0D5C46] text-[#0D5C46] focus:ring-[#0D5C46] shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 p-2.5 min-h-11 rounded-xl border border-[#E6F2EC] bg-[#F4FBF7] cursor-pointer">
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-[#0B291F]">Asisten Suara Bahasa Indonesia</p>
                    <p className="text-[11px] text-[#4A7364]">Bacakan sapaan &amp; konfirmasi nama guru</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.voice_enabled)}
                    onChange={(e) => setPrefs({ ...prefs, voice_enabled: e.target.checked })}
                    className="w-5 h-5 rounded border-[#D1E7DD] accent-[#0D5C46] text-[#0D5C46] focus:ring-[#0D5C46] shrink-0"
                  />
                </label>
              </section>

              {/* Section 3: Quiet Hours */}
              <section className="bg-white rounded-2xl border border-[#D1E7DD] p-4 space-y-3">
                <label className="flex items-center justify-between gap-3 cursor-pointer min-h-11">
                  <div className="flex items-center gap-2 min-w-0">
                    <Clock className="w-4 h-4 text-[#0D5C46] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-extrabold text-[#0B291F]">Mode Jam Tenang (Quiet Hours)</p>
                      <p className="text-[11px] text-[#4A7364]">Senyapkan notifikasi rutin &amp; audio malam hari</p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={isQuietEnabled}
                    onChange={(e) => setPrefs({ ...prefs, quiet_hours_enabled: e.target.checked })}
                    className="w-5 h-5 rounded border-[#D1E7DD] accent-[#0D5C46] text-[#0D5C46] focus:ring-[#0D5C46] shrink-0"
                  />
                </label>

                {isQuietEnabled && (
                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#E6F2EC]">
                    <div className="space-y-1">
                      <label className="text-[11px] text-[#4A7364] font-bold block">Mulai Hening (WIB)</label>
                      <input
                        type="time"
                        value={prefs.quiet_hours_start || '21:00'}
                        onChange={(e) => setPrefs({ ...prefs, quiet_hours_start: e.target.value })}
                        className="w-full min-h-11 px-3 py-2 bg-[#F4FBF7] border border-[#D1E7DD] rounded-xl text-base sm:text-sm font-mono font-bold text-[#0B291F] focus:outline-hidden focus:ring-2 focus:ring-[#0D5C46]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-[#4A7364] font-bold block">Berakhir (WIB)</label>
                      <input
                        type="time"
                        value={prefs.quiet_hours_end || '05:00'}
                        onChange={(e) => setPrefs({ ...prefs, quiet_hours_end: e.target.value })}
                        className="w-full min-h-11 px-3 py-2 bg-[#F4FBF7] border border-[#D1E7DD] rounded-xl text-base sm:text-sm font-mono font-bold text-[#0B291F] focus:outline-hidden focus:ring-2 focus:ring-[#0D5C46]"
                      />
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-1.5 text-[11px] text-[#4A7364] pt-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
                  <span>Pengumuman berprioritas Darurat tetap diteruskan selama Jam Tenang.</span>
                </div>
              </section>
            </div>
          )}
        </main>

        {/* 3. Sticky Thumb-Zone Action Bar */}
        <footer className="sticky bottom-0 bg-white border-t border-[#D1E7DD] px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))] shrink-0 z-20 flex gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="h-11 sm:h-12 px-4 rounded-xl border border-[#D1E7DD] text-xs sm:text-sm font-bold text-[#0B291F] hover:bg-[#F4FBF7] active:scale-95 transition-all cursor-pointer disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || isLoading}
            className="flex-1 h-11 sm:h-12 px-4 rounded-xl bg-[#0D5C46] hover:bg-[#0A4333] text-white text-xs sm:text-sm font-extrabold shadow-xs active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Menyimpan...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>Simpan &amp; Sinkronkan</span>
              </>
            )}
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
};
