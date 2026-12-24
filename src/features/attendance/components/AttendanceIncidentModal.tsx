import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  FileWarning,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { AttendanceRepository } from '../../../repositories/AttendanceRepository';
import { ProviderFactory } from '../../../providers/provider-factory';
import { SoundService } from '../../../services/audio.service';
import { useAuthStore } from '../../../store/useAuthStore';
import { useBackHandler, BACK_PRIORITIES } from '../../../hooks/useBackNavigation';
import { getOrCreateDeviceUUID } from '../../../utils/device.utils';
import { getTodayDateInJakarta } from '../../../utils/time.utils';
import {
  compressIncidentPhoto,
  type CompressedIncidentPhotoResult,
} from '../../../utils/incident-photo.utils';
import type {
  AttendanceIncidentCategory,
  AttendanceIncidentItem,
} from '../../../types/database.types';

export interface AttendanceIncidentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (item: AttendanceIncidentItem) => void;
}

const CATEGORY_OPTIONS: Array<{ value: AttendanceIncidentCategory; label: string; hint: string }> = [
  {
    value: 'NO_BIOMETRIC_SENSOR',
    label: 'HP Tidak Mendukung Sidik Jari',
    hint: 'Perangkat tidak memiliki sensor sidik jari aktif atau kunci layar.',
  },
  {
    value: 'CAMERA_QR_ERROR',
    label: 'Kamera / QR Code Bermasalah',
    hint: 'Kamera gagal dibuka oleh browser atau poster tidak terbaca.',
  },
  {
    value: 'GPS_INDOOR_WEAK',
    label: 'Sinyal GPS Lemah di Dalam Gedung',
    hint: 'Lokasi sulit mengunci meski sudah berada di area sekolah.',
  },
  {
    value: 'NETWORK_ERROR',
    label: 'Kendala Jaringan Seluler / Internet',
    hint: 'Koneksi lambat atau terputus saat mencatat kehadiran.',
  },
];

function formatIncidentTimeWib(isoStr?: string): string {
  if (!isoStr) return '-';
  try {
    return (
      new Date(isoStr).toLocaleTimeString('id-ID', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
      }) + ' WIB'
    );
  } catch {
    return '-';
  }
}

export const AttendanceIncidentModal: React.FC<AttendanceIncidentModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { user, token, deviceUUID } = useAuthStore();

  const [attemptAction, setAttemptAction] = useState<'CHECK_IN' | 'CHECK_OUT'>('CHECK_IN');
  const [reasonCategory, setReasonCategory] = useState<AttendanceIncidentCategory>('CAMERA_QR_ERROR');
  const [reasonDetail, setReasonDetail] = useState('');
  const [photoResult, setPhotoResult] = useState<CompressedIncidentPhotoResult | null>(null);
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedItem, setSubmittedItem] = useState<AttendanceIncidentItem | null>(null);
  const [todayHistory, setTodayHistory] = useState<AttendanceIncidentItem[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  useBackHandler({
    id: 'attendance_incident_modal',
    isOpen,
    priority: BACK_PRIORITIES.MODAL,
    title: 'Ajukan Kendala Presensi',
    onBack: onClose,
  });

  const loadMyTodayHistory = useCallback(async (forceRefresh = false) => {
    setIsLoadingHistory(true);
    try {
      if (forceRefresh) {
        ProviderFactory.getProvider().invalidateAttendanceIncidentCache?.();
      }
      const todayWib = getTodayDateInJakarta();
      const rows = await AttendanceRepository.getAttendanceIncidents(
        { date: todayWib, limit: 10 },
        token || undefined
      );
      setTodayHistory(rows);
    } catch {
      setTodayHistory([]);
    } finally {
      setIsLoadingHistory(false);
    }
  }, [token]);

  useEffect(() => {
    if (!isOpen) return;
    document.body.style.overflow = 'hidden';
    setErrorMsg(null);
    setSubmittedItem(null);
    setReasonDetail('');
    setPhotoResult(null);
    loadMyTodayHistory(false);

    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, loadMyTodayHistory]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setIsCompressingPhoto(true);
    try {
      const compressed = await compressIncidentPhoto(file, {
        teacherName: user?.full_name || 'Guru',
      });
      setPhotoResult(compressed);
    } catch (err: unknown) {
      setPhotoResult(null);
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengompresi foto bukti.'
      );
    } finally {
      setIsCompressingPhoto(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (reasonDetail.trim().length < 8) {
      setErrorMsg('Tuliskan keterangan singkat kondisi kendala minimal 8 karakter.');
      return;
    }

    setIsSubmitting(true);
    try {
      const activeDeviceUuid = deviceUUID || getOrCreateDeviceUUID();
      const created = await AttendanceRepository.submitAttendanceIncident(
        {
          attempt_action: attemptAction,
          reason_category: reasonCategory,
          reason_detail: reasonDetail.trim(),
          device_uuid: activeDeviceUuid,
          ...(photoResult
            ? {
                photo_base64: photoResult.base64Data,
                photo_mime_type: photoResult.mimeType,
              }
            : {}),
        },
        token || undefined
      );

      SoundService.playSuccess();
      setSubmittedItem(created);
      await loadMyTodayHistory(true);
      onSuccess?.(created);
    } catch (err: unknown) {
      SoundService.playError();
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal mengirim pengajuan kendala presensi.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  const selectedCategoryHint =
    CATEGORY_OPTIONS.find((opt) => opt.value === reasonCategory)?.hint || '';

  return createPortal(
    <div
      className="fixed inset-0 z-[80] bg-slate-900/60 flex items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Ajukan Kendala Presensi"
    >
      <div
        className="w-full max-w-lg h-dvh sm:h-auto sm:max-h-[90dvh] bg-white sm:rounded-3xl flex flex-col overflow-hidden border-0 sm:border sm:border-slate-200 shadow-2xl"
      >
        {/* Sticky Header */}
        <header className="shrink-0 bg-white border-b border-slate-200 px-4 pb-3 pt-[max(14px,env(safe-area-inset-top))] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center cursor-pointer shrink-0"
              aria-label="Kembali"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">
                Ajukan Kendala Presensi
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Jalur resmi terverifikasi oleh Operator atau Kepala Sekolah
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => loadMyTodayHistory(true)}
            disabled={isLoadingHistory}
            className="w-10 h-10 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center cursor-pointer shrink-0"
            title="Segarkan status pengajuan"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingHistory ? 'animate-spin' : ''}`} />
          </button>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {submittedItem ? (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2 text-center">
              <div className="w-12 h-12 mx-auto rounded-full bg-[#0D5C46] text-white flex items-center justify-center">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-slate-900">
                Pengajuan Kendala Terkirim
              </h3>
              <p className="text-sm text-slate-700 leading-relaxed">
                Laporan kendala <strong>{submittedItem.attempt_action === 'CHECK_OUT' ? 'Pulang' : 'Masuk'}</strong> Anda telah tercatat dan menunggu verifikasi Admin/Operator/Kepala Sekolah.
              </p>
            </div>
          ) : (
            <form id="attendance-incident-form" onSubmit={handleSubmit} className="space-y-4">
              {errorMsg && (
                <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <p className="leading-relaxed font-medium">{errorMsg}</p>
                </div>
              )}

              {/* Jenis Presensi */}
              <div className="space-y-1.5">
                <span className="block text-sm font-bold text-slate-800">
                  Jenis Presensi yang Terkendala
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setAttemptAction('CHECK_IN')}
                    className={`min-h-11 px-3 py-2.5 rounded-xl border text-sm font-bold cursor-pointer transition-colors ${
                      attemptAction === 'CHECK_IN'
                        ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    Presensi Masuk
                  </button>
                  <button
                    type="button"
                    onClick={() => setAttemptAction('CHECK_OUT')}
                    className={`min-h-11 px-3 py-2.5 rounded-xl border text-sm font-bold cursor-pointer transition-colors ${
                      attemptAction === 'CHECK_OUT'
                        ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    Presensi Pulang
                  </button>
                </div>
              </div>

              {/* Kategori Kendala */}
              <div className="space-y-1.5">
                <label htmlFor="incident-category" className="block text-sm font-bold text-slate-800">
                  Jenis Kendala Perangkat
                </label>
                <select
                  id="incident-category"
                  value={reasonCategory}
                  onChange={(e) => setReasonCategory(e.target.value as AttendanceIncidentCategory)}
                  className="w-full min-h-11 px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-base sm:text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {selectedCategoryHint && (
                  <p className="text-xs text-slate-500 leading-relaxed">{selectedCategoryHint}</p>
                )}
              </div>

              {/* Keterangan Singkat */}
              <div className="space-y-1.5">
                <label htmlFor="incident-detail" className="block text-sm font-bold text-slate-800">
                  Keterangan Singkat (Wajib)
                </label>
                <textarea
                  id="incident-detail"
                  rows={3}
                  maxLength={400}
                  value={reasonDetail}
                  onChange={(e) => setReasonDetail(e.target.value)}
                  placeholder="Contoh: Kamera tidak terbuka di browser dan saya sudah berada di ruang guru lantai 1."
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base sm:text-sm text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                  required
                />
                <div className="flex justify-between text-xs text-slate-500">
                  <span>Minimal 8 karakter</span>
                  <span>{reasonDetail.length}/400</span>
                </div>
              </div>

              {/* Unggah Foto Bukti Terkompresi (Maks 45 KB + Watermark WIB) */}
              <div className="space-y-2 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <Camera className="w-4 h-4 text-[#0D5C46]" />
                    <span>Foto Bukti di Lokasi (Opsional)</span>
                  </span>
                  <span className="text-xs text-slate-500">Otomatis ≤ 45 KB</span>
                </div>

                {!photoResult ? (
                  <label className="min-h-12 px-4 py-3 rounded-xl border border-dashed border-slate-300 bg-white hover:bg-slate-50 flex items-center justify-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer">
                    <Camera className="w-4 h-4 text-[#0D5C46]" />
                    <span>{isCompressingPhoto ? 'Mengompresi Foto...' : 'Ambil atau Pilih Foto'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleFileChange}
                      disabled={isCompressingPhoto}
                      className="hidden"
                    />
                  </label>
                ) : (
                  <div className="space-y-2">
                    <img
                      src={photoResult.dataUrl}
                      alt="Pratinjau foto kendala terkompresi"
                      className="w-full max-h-48 object-contain rounded-xl border border-slate-200 bg-slate-900"
                    />
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[#0D5C46] font-semibold">
                        {(photoResult.sizeBytes / 1024).toFixed(1)} KB · {photoResult.mimeType === 'image/webp' ? 'WebP' : 'JPEG'} · Tertera watermark WIB
                      </span>
                      <button
                        type="button"
                        onClick={() => setPhotoResult(null)}
                        className="min-h-9 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </form>
          )}

          {/* Riwayat Pengajuan Hari Ini */}
          <section className="pt-2 border-t border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-slate-600" />
                <span>Status Pengajuan Hari Ini</span>
              </h3>
              <span className="text-xs text-slate-500">Maks. 2 per hari WIB</span>
            </div>

            {todayHistory.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3">
                Belum ada pengajuan kendala presensi hari ini.
              </p>
            ) : (
              <div className="space-y-2">
                {todayHistory.map((item) => {
                  const statusTone =
                    item.status === 'APPROVED'
                      ? 'bg-emerald-50 text-[#0D5C46] border-emerald-200'
                      : item.status === 'REJECTED'
                      ? 'bg-rose-50 text-rose-800 border-rose-200'
                      : 'bg-amber-50 text-amber-900 border-amber-200';
                  const statusText =
                    item.status === 'APPROVED'
                      ? 'Disetujui'
                      : item.status === 'REJECTED'
                      ? 'Ditolak'
                      : 'Menunggu Verifikasi';

                  return (
                    <div
                      key={item.id}
                      className="p-3 rounded-xl border border-slate-200 bg-white space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          {item.attempt_action === 'CHECK_OUT' ? 'Pulang' : 'Masuk'} · {formatIncidentTimeWib(item.created_at)}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold border ${statusTone}`}>
                          {statusText}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">{item.reason_detail}</p>
                      {item.reviewer_notes && (
                        <p className="text-xs text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-200">
                          Catatan Verifikator: {item.reviewer_notes}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Sticky Bottom Action Bar */}
        <footer className="shrink-0 bg-white border-t border-slate-200 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] flex flex-col sm:flex-row gap-2.5">
          {submittedItem ? (
            <Button
              type="button"
              variant="primary"
              onClick={onClose}
              className="w-full min-h-12 bg-[#0D5C46] hover:bg-[#094736] text-sm font-bold"
            >
              Selesai &amp; Tutup
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="secondary"
                onClick={onClose}
                disabled={isSubmitting}
                className="w-full sm:w-auto min-h-12 text-sm font-bold"
              >
                Batal
              </Button>
              <Button
                type="submit"
                form="attendance-incident-form"
                variant="primary"
                isLoading={isSubmitting}
                disabled={isSubmitting || isCompressingPhoto || reasonDetail.trim().length < 8}
                leftIcon={<FileWarning className="w-4 h-4 shrink-0" />}
                className="w-full sm:flex-1 min-h-12 bg-[#0D5C46] hover:bg-[#094736] text-sm font-bold"
              >
                Kirim Pengajuan Kendala
              </Button>
            </>
          )}
        </footer>
      </div>
    </div>,
    document.body
  );
};
