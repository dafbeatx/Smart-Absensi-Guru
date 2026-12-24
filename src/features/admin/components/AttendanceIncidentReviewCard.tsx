import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Eye,
  FileWarning,
  RefreshCw,
  X,
} from 'lucide-react';
import { AttendanceRepository } from '../../../repositories/AttendanceRepository';
import { ProviderFactory } from '../../../providers/provider-factory';
import { useAuthStore } from '../../../store/useAuthStore';
import { useToastStore } from '../../../store/useToastStore';
import { useBackHandler, BACK_PRIORITIES } from '../../../hooks/useBackNavigation';
import type {
  AttendanceIncidentCategory,
  AttendanceIncidentItem,
  AttendanceIncidentStatus,
} from '../../../types/database.types';

const CATEGORY_LABELS: Record<AttendanceIncidentCategory, string> = {
  NO_BIOMETRIC_SENSOR: 'HP Tanpa Sensor Sidik Jari',
  CAMERA_QR_ERROR: 'Kamera / QR Bermasalah',
  GPS_INDOOR_WEAK: 'Sinyal GPS Gedung Lemah',
  NETWORK_ERROR: 'Kendala Jaringan Seluler',
};

const FILTER_TABS: Array<{ value: AttendanceIncidentStatus | 'ALL'; label: string }> = [
  { value: 'PENDING', label: 'Menunggu' },
  { value: 'APPROVED', label: 'Disetujui' },
  { value: 'REJECTED', label: 'Ditolak' },
  { value: 'ALL', label: 'Semua' },
];

function formatDateTimeWib(isoStr?: string): string {
  if (!isoStr) return '-';
  try {
    const dt = new Date(isoStr);
    const d = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(dt);
    const t = dt
      .toLocaleTimeString('id-ID', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
      .replace('.', ':');
    return `${d} · ${t} WIB`;
  } catch {
    return '-';
  }
}

export const AttendanceIncidentReviewCard: React.FC<{ onReviewed?: () => void }> = ({
  onReviewed,
}) => {
  const { token } = useAuthStore();
  const { showToast } = useToastStore();

  const [statusFilter, setStatusFilter] = useState<AttendanceIncidentStatus | 'ALL'>('PENDING');
  const [items, setItems] = useState<AttendanceIncidentItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // On-demand Signed URL memory cache (TTL < 4 min) to avoid redundant Signed URL requests
  const signedUrlCacheRef = useRef<Map<string, { url: string; fetchedAt: number }>>(new Map());
  const [lightboxState, setLightboxState] = useState<{
    isOpen: boolean;
    title: string;
    subtitle: string;
    url: string | null;
    isLoading: boolean;
    error: string | null;
  }>({
    isOpen: false,
    title: '',
    subtitle: '',
    url: null,
    isLoading: false,
    error: null,
  });

  useBackHandler({
    id: 'attendance_incident_photo_lightbox',
    isOpen: lightboxState.isOpen,
    priority: BACK_PRIORITIES.MODAL + 10,
    title: 'Pratinjau Foto Kendala',
    onBack: () => setLightboxState((prev) => ({ ...prev, isOpen: false })),
  });

  const loadList = useCallback(async (forceRefresh = false) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      if (forceRefresh) {
        ProviderFactory.getProvider().invalidateAttendanceIncidentCache?.();
      }
      const rows = await AttendanceRepository.getAttendanceIncidents(
        { status: statusFilter, limit: 30 },
        token || undefined
      );
      setItems(rows);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memuat daftar pengajuan kendala.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, token]);

  useEffect(() => {
    loadList(false);
  }, [loadList]);

  useEffect(() => {
    const handleEvent = () => loadList(true);
    window.addEventListener('smart_absensi_incidents_updated', handleEvent);
    return () => window.removeEventListener('smart_absensi_incidents_updated', handleEvent);
  }, [loadList]);

  const handleOpenPhoto = async (item: AttendanceIncidentItem) => {
    const cached = signedUrlCacheRef.current.get(item.id);
    if (cached && Date.now() - cached.fetchedAt < 240_000) {
      setLightboxState({
        isOpen: true,
        title: item.user_name,
        subtitle: `${CATEGORY_LABELS[item.reason_category] || item.reason_category} · ${formatDateTimeWib(item.created_at)}`,
        url: cached.url,
        isLoading: false,
        error: null,
      });
      return;
    }

    setLightboxState({
      isOpen: true,
      title: item.user_name,
      subtitle: `${CATEGORY_LABELS[item.reason_category] || item.reason_category} · ${formatDateTimeWib(item.created_at)}`,
      url: null,
      isLoading: true,
      error: null,
    });

    try {
      const res = await AttendanceRepository.getAttendanceIncidentPhotoUrl(
        item.id,
        token || undefined
      );
      signedUrlCacheRef.current.set(item.id, { url: res.signedUrl, fetchedAt: Date.now() });
      setLightboxState((prev) => ({
        ...prev,
        url: res.signedUrl,
        isLoading: false,
      }));
    } catch (err: unknown) {
      setLightboxState((prev) => ({
        ...prev,
        isLoading: false,
        error: err instanceof Error ? err.message : 'Gagal memuat foto bukti.',
      }));
    }
  };

  const handleApprove = async (item: AttendanceIncidentItem) => {
    setBusyId(item.id);
    try {
      await AttendanceRepository.reviewAttendanceIncident(
        {
          incident_id: item.id,
          decision: 'APPROVED',
          reviewer_notes: 'Kendala diverifikasi sah oleh Admin/Operator/Kepala Sekolah.',
        },
        token || undefined
      );
      showToast(
        'success',
        'Kendala Disetujui',
        `Presensi ${item.attempt_action === 'CHECK_OUT' ? 'pulang' : 'masuk'} ${item.user_name} tercatat sebagai VERIFIED_FALLBACK.`
      );
      await loadList(true);
      onReviewed?.();
    } catch (err: unknown) {
      showToast(
        'error',
        'Gagal Menyetujui',
        err instanceof Error ? err.message : 'Terjadi kesalahan saat verifikasi.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async (item: AttendanceIncidentItem) => {
    if (rejectReason.trim().length < 4) {
      showToast('warning', 'Alasan Diperlukan', 'Tuliskan alasan penolakan minimal 4 karakter.');
      return;
    }
    setBusyId(item.id);
    try {
      await AttendanceRepository.reviewAttendanceIncident(
        {
          incident_id: item.id,
          decision: 'REJECTED',
          reviewer_notes: rejectReason.trim(),
        },
        token || undefined
      );
      setRejectTargetId(null);
      setRejectReason('');
      showToast('info', 'Pengajuan Ditolak', `Pengajuan ${item.user_name} telah ditolak dengan catatan.`);
      await loadList(true);
      onReviewed?.();
    } catch (err: unknown) {
      showToast(
        'error',
        'Gagal Menolak',
        err instanceof Error ? err.message : 'Terjadi kesalahan saat menolak pengajuan.'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5 text-left">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5 min-w-0">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileWarning className="w-4 h-4 text-[#0D5C46] shrink-0" />
              <span>Verifikasi Kendala Presensi Guru</span>
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Foto bukti dimuat hanya saat tombol Lihat Foto diketuk untuk menjaga kuota server tetap hemat.
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadList(true)}
            disabled={isLoading}
            className="min-h-11 min-w-11 px-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer shrink-0"
            title="Segarkan daftar kendala"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Filter Chips */}
        <div className="flex flex-wrap gap-2">
          {FILTER_TABS.map((tab) => {
            const active = statusFilter === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => setStatusFilter(tab.value)}
                className={`min-h-10 px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {errorMsg}
          </div>
        )}

        {isLoading ? (
          <p className="text-xs text-slate-500 py-4 text-center">Memuat daftar pengajuan kendala...</p>
        ) : items.length === 0 ? (
          <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-4 text-center">
            Tidak ada pengajuan kendala presensi pada filter ini.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-2xl overflow-hidden">
            {items.map((item) => {
              const isPending = item.status === 'PENDING';
              const isBusy = busyId === item.id;
              const badgeTone =
                item.status === 'APPROVED'
                  ? 'bg-emerald-50 text-[#0D5C46] border-emerald-200'
                  : item.status === 'REJECTED'
                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                  : 'bg-amber-50 text-amber-900 border-amber-200';
              const badgeLabel =
                item.status === 'APPROVED'
                  ? 'Disetujui'
                  : item.status === 'REJECTED'
                  ? 'Ditolak'
                  : 'Menunggu';

              return (
                <div key={item.id} className="p-3.5 bg-white space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{item.user_name}</p>
                      <p className="text-xs text-slate-600">
                        {item.attempt_action === 'CHECK_OUT' ? 'Pulang' : 'Masuk'} · {CATEGORY_LABELS[item.reason_category] || item.reason_category}
                      </p>
                      <p className="text-xs text-slate-500">{formatDateTimeWib(item.created_at)}</p>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border shrink-0 ${badgeTone}`}>
                      {badgeLabel}
                    </span>
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    {item.reason_detail}
                  </p>

                  {item.reviewer_notes && (
                    <p className="text-xs text-slate-600">
                      Catatan Verifikator ({item.reviewer_name || 'Operator'}): {item.reviewer_notes}
                    </p>
                  )}

                  {rejectTargetId === item.id && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
                      <label className="block text-xs font-bold text-rose-900">
                        Alasan Penolakan (Min. 4 Karakter)
                      </label>
                      <input
                        type="text"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Contoh: Guru belum tampak di area sekolah, silakan ulangi presensi."
                        className="w-full min-h-11 px-3 py-2 bg-white border border-rose-300 rounded-xl text-base sm:text-xs text-slate-900"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setRejectTargetId(null);
                            setRejectReason('');
                          }}
                          className="min-h-11 px-3 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleConfirmReject(item)}
                          className="flex-1 min-h-11 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                        >
                          Konfirmasi Tolak
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    {item.has_photo && (
                      <button
                        type="button"
                        onClick={() => handleOpenPhoto(item)}
                        className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-4 h-4 text-[#0D5C46]" />
                        <span>Lihat Foto</span>
                      </button>
                    )}

                    {isPending && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleApprove(item)}
                          className="flex-1 min-h-11 px-3.5 py-2 rounded-xl bg-[#0D5C46] hover:bg-[#094736] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <Check className="w-4 h-4" />
                          <span>Setujui</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setRejectTargetId(item.id);
                            setRejectReason('');
                          }}
                          className="min-h-11 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                          <span>Tolak</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* On-Demand Lightbox Modal via createPortal z-[95] */}
      {lightboxState.isOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[95] bg-slate-950/80 flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau Foto Bukti Kendala"
        >
          <div className="w-full max-w-md bg-white rounded-2xl overflow-hidden border border-slate-200 shadow-2xl">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-slate-900 truncate">{lightboxState.title}</h4>
                <p className="text-xs text-slate-500 truncate">{lightboxState.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxState((prev) => ({ ...prev, isOpen: false }))}
                className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer shrink-0"
                aria-label="Tutup Foto"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-slate-900 min-h-56 flex items-center justify-center">
              {lightboxState.isLoading ? (
                <p className="text-xs text-slate-200">Mengambil tautan foto terenkripsi...</p>
              ) : lightboxState.error ? (
                <p className="text-xs text-rose-300 text-center px-3">{lightboxState.error}</p>
              ) : lightboxState.url ? (
                <img
                  src={lightboxState.url}
                  alt="Bukti kendala presensi"
                  className="max-h-[65dvh] w-auto object-contain rounded-lg"
                />
              ) : null}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
