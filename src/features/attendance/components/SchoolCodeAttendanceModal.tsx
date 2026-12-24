import React, { useEffect, useState, useCallback } from 'react';
import { CheckCircle2, KeyRound, RefreshCw, ShieldAlert, Clock } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { AttendanceRepository } from '../../../repositories/AttendanceRepository';
import { GPSService } from '../../../services/gps.service';
import { SoundService } from '../../../services/audio.service';
import { NotificationService } from '../../../services/notification-permission.service';
import { useAuthStore } from '../../../store/useAuthStore';
import { ProviderFactory } from '../../../providers/provider-factory';
import { getOrCreateDeviceUUID } from '../../../utils/device.utils';
import type { SchoolAttendanceCodeStatusResult } from '../../../types/database.types';

export interface SchoolCodeAttendanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (data: { timestamp: string; distance: number; status: string }) => void;
}

const SESSION_LABELS: Record<string, string> = {
  DAILY: 'Berlaku Seharian (WIB)',
  MORNING: 'Sesi Masuk Pagi',
  CHECKOUT: 'Sesi Pulang Sekolah',
};

function formatWibExpiry(expiresAtIso?: string): string {
  if (!expiresAtIso) return '-';
  try {
    return (
      new Date(expiresAtIso).toLocaleTimeString('id-ID', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
      }) + ' WIB'
    );
  } catch {
    return '-';
  }
}

export const SchoolCodeAttendanceModal: React.FC<SchoolCodeAttendanceModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { user, token, deviceUUID } = useAuthStore();

  const [codeInput, setCodeInput] = useState('');
  const [statusData, setStatusData] = useState<SchoolAttendanceCodeStatusResult | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successData, setSuccessData] = useState<{
    timestamp: string;
    status: string;
    action: string;
  } | null>(null);

  const loadCodeStatus = useCallback(async (forceRefresh = false) => {
    setIsLoadingStatus(true);
    try {
      if (forceRefresh) {
        const provider = ProviderFactory.getProvider();
        provider.invalidateSchoolCodeCache?.();
      }
      const res = await AttendanceRepository.getSchoolAttendanceCodeStatus(token || undefined);
      setStatusData(res);
    } catch {
      setStatusData(null);
    } finally {
      setIsLoadingStatus(false);
    }
  }, [token]);

  useEffect(() => {
    if (isOpen) {
      setCodeInput('');
      setErrorMsg(null);
      setSuccessData(null);
      loadCodeStatus(false);
    }
  }, [isOpen, loadCodeStatus]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleaned = codeInput.toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
    if (cleaned.length < 4) {
      setErrorMsg('Masukkan Kode Presensi Sekolah minimal 4 karakter sesuai informasi Operator/Admin.');
      return;
    }

    setIsSubmitting(true);
    try {
      // Optionally capture quick cached/best-effort GPS without blocking if indoor GPS fails
      let userLat: number | undefined;
      let userLng: number | undefined;
      let gpsAccuracy: number | undefined;
      try {
        const quickCoords = await GPSService.getCurrentPosition(undefined, undefined, {
          mode: 'QR_SCAN',
          minSamples: 1,
          maxSamples: 1,
          hardTimeoutMs: 1800,
          enableIndoorFallback: true,
        });
        if (quickCoords && !quickCoords.isMock) {
          userLat = quickCoords.latitude;
          userLng = quickCoords.longitude;
          gpsAccuracy = quickCoords.accuracy;
        }
      } catch {
        // School Code specifically assists indoor/sensor-constrained phones without blocking on GPS timeout
      }

      const activeDeviceUuid = deviceUUID || getOrCreateDeviceUUID();
      const res = await AttendanceRepository.submitSchoolAttendanceCode(
        {
          code: cleaned,
          device_uuid: activeDeviceUuid,
          user_id: user?.id,
          user_lat: userLat,
          user_lng: userLng,
          gps_accuracy: gpsAccuracy,
        },
        token || undefined
      );

      SoundService.playSuccess();
      const timestamp = res.timestamp || 'Tercatat WIB';
      const status = res.status || 'HADIR';
      const action =
        res.attendance_action === 'CHECK_OUT'
          ? 'Presensi Pulang Berhasil'
          : res.attendance_action === 'ALREADY_COMPLETED'
          ? 'Presensi Hari Ini Sudah Lengkap'
          : 'Presensi Masuk Berhasil';

      if (res.attendance_action !== 'ALREADY_COMPLETED' && user?.id) {
        NotificationService.broadcastAttendanceActivity({
          action: res.attendance_action === 'CHECK_OUT' ? 'CHECK_OUT' : 'CHECK_IN',
          actorUserId: user.id,
          actorName: user.full_name || 'Guru',
          actorRole: user.role || 'GURU',
          timeStr: timestamp,
          statusLabel: status,
          verificationMethod: 'SCHOOL_CODE',
          token: token || undefined,
        }).catch(() => {});
      }

      setSuccessData({ timestamp, status, action });
      onSuccess?.({ timestamp, distance: res.distance_meters ?? 0, status });
    } catch (err: unknown) {
      SoundService.playError();
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: string }).message)
          : 'Gagal memverifikasi Kode Presensi Sekolah. Periksa koneksi Anda.';
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const sessionLabel = statusData?.activeCode?.session_type
    ? SESSION_LABELS[statusData.activeCode.session_type] || 'Berlaku Hari Ini'
    : 'Berlaku Hari Ini';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Kode Presensi Sekolah"
      maxWidth="md"
      mobileFullscreen
      modalId="school_code_attendance_modal"
    >
      {successData ? (
        <div className="flex flex-col justify-between min-h-full gap-4 py-2">
          <div className="space-y-4">
            <div className="p-5 rounded-2xl bg-[#EEF9F4] border border-[#A3D9C3] text-center space-y-2.5">
              <div className="w-14 h-14 mx-auto rounded-full bg-[#0D5C46] text-[#DEF022] flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h4 className="text-base font-bold text-[#0B291F]">{successData.action}</h4>
              <p className="text-sm text-[#2D4F42] leading-relaxed">
                Kehadiran Anda tercatat sah pada <strong>{successData.timestamp}</strong> dengan status{' '}
                <strong>{successData.status}</strong> melalui metode <strong>Kode Presensi Sekolah</strong>.
              </p>
            </div>
          </div>

          <div className="sticky bottom-0 bg-white pt-3 pb-[max(4px,env(safe-area-inset-bottom))] border-t border-[#D1E7DD]">
            <Button
              type="button"
              variant="primary"
              onClick={onClose}
              className="w-full min-h-12 bg-[#0D5C46] hover:bg-[#0A4333] text-white text-sm font-bold"
            >
              Selesai &amp; Tutup
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col justify-between min-h-full gap-4 py-2">
          <div className="space-y-4">
            <p className="text-sm text-[#4A7364] leading-relaxed">
              Gunakan jalur resmi ini apabila kamera pemindai QR, sensor sidik jari, atau sinyal GPS di dalam ruang kelas mengalami kendala.
            </p>

            {/* Active Status Card */}
            <div className="p-3.5 rounded-2xl bg-[#F4FBF7] border border-[#D1E7DD] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0B291F] flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#0D5C46] shrink-0" />
                  <span>Status Kode Hari Ini</span>
                </span>
                <button
                  type="button"
                  onClick={() => loadCodeStatus(true)}
                  disabled={isLoadingStatus}
                  className="min-h-11 px-2 text-xs font-bold text-[#0D5C46] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingStatus ? 'animate-spin' : ''}`} />
                  <span>Muat Ulang</span>
                </button>
              </div>

              {isLoadingStatus ? (
                <p className="text-xs text-[#4A7364]">Memeriksa status kode dari server...</p>
              ) : statusData?.hasActiveCode && statusData.activeCode ? (
                <div className="p-2.5 rounded-xl bg-[#EEF9F4] border border-[#A3D9C3] text-xs text-[#0B291F] space-y-0.5">
                  <p className="font-bold text-[#0D5C46]">Kode Presensi Aktif Tersedia</p>
                  <p className="text-[#2D4F42]">
                    {sessionLabel} (s.d. {formatWibExpiry(statusData.activeCode.expires_at)})
                  </p>
                </div>
              ) : (
                <div className="p-2.5 rounded-xl bg-[#F2FBC2] border border-[#A3D9C3] text-xs text-[#0B291F] space-y-0.5">
                  <p className="font-bold text-[#0B291F]">Belum Ada Kode Aktif Saat Ini</p>
                  <p className="text-[#2D4F42] leading-relaxed">
                    Minta Operator, Admin, atau Kepala Sekolah untuk menerbitkan Kode Presensi Sekolah hari ini.
                  </p>
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="p-3.5 rounded-2xl bg-[#F2FBC2] border border-[#0D5C46] text-[#0B291F] text-xs flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-[#0D5C46] shrink-0 mt-0.5" />
                <p className="leading-relaxed font-semibold">{errorMsg}</p>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="school-attendance-code-input" className="block text-sm font-bold text-[#0B291F]">
                Masukkan Kode Presensi (6 Karakter)
              </label>
              <input
                id="school-attendance-code-input"
                type="text"
                autoComplete="one-time-code"
                autoCapitalize="characters"
                maxLength={12}
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="CONTOH: K7M9P2"
                className="w-full min-h-12 px-4 py-3 bg-white border border-[#D1E7DD] rounded-xl text-base sm:text-sm font-mono font-bold text-center tracking-[0.25em] text-[#0B291F] uppercase focus:outline-none focus:ring-2 focus:ring-[#0D5C46] focus:border-[#0D5C46]"
                required
              />
              <p className="text-xs text-[#4A7364] leading-relaxed">
                Kode bersifat dinamis dan terikat dengan perangkat HP Anda yang terdaftar serta ketentuan hari kerja sekolah.
              </p>
            </div>
          </div>

          <div className="sticky bottom-0 bg-white pt-3 pb-[max(4px,env(safe-area-inset-bottom))] border-t border-[#D1E7DD] flex flex-col sm:flex-row gap-2.5">
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={isSubmitting}
              className="w-full sm:w-auto min-h-12 bg-white border border-[#D1E7DD] text-[#0D5C46] hover:bg-[#F4FBF7] text-sm font-bold"
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isSubmitting}
              disabled={isSubmitting || codeInput.trim().length < 4}
              leftIcon={<KeyRound className="w-4 h-4 text-[#0B291F] shrink-0" />}
              className="w-full sm:flex-1 min-h-12 bg-[#DEF022] hover:bg-[#EBF53B] text-[#0B291F] text-sm font-bold"
            >
              Verifikasi &amp; Catat Presensi
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};
