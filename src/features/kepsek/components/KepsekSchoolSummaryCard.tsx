import React, { useState } from 'react';
import { ChevronRight, RefreshCw } from 'lucide-react';
import type { TeacherLeaderboardItem } from '../../../utils/teacher-appreciation.utils';
import type { ExecutiveDailySummary } from '../../../utils/executive-analytics.utils';
import { VerifiedBadge } from '../../../components/ui/VerifiedBadge';
import { SagaMedalRankIcon, SagaPrinterIcon, SagaSparkAiIcon } from '../../../components/ui/SagaServiceIcons';

export interface KepsekSchoolSummaryCardProps {
  summary: ExecutiveDailySummary;
  pendingApprovalCount: number;
  dataSyncStatus: 'LIVE' | 'OFFLINE_CACHED' | 'ERROR_FALLBACK';
  lastSyncedTime: string | null;
  isSyncing: boolean;
  onRefreshSync: () => void;
  onOpenAnalytics: () => void;
  onOpenUnabsented: () => void;
  onOpenApprovals: () => void;
  championTeacher: TeacherLeaderboardItem | null;
  activePeriodMonthYear: string;
  savedChampionReward: string | null;
  onOpenRewardModal: () => void;
  onOpenCertificateModal: () => void;
}

export const KepsekSchoolSummaryCard: React.FC<KepsekSchoolSummaryCardProps> = ({
  summary,
  pendingApprovalCount,
  dataSyncStatus,
  lastSyncedTime,
  isSyncing,
  onRefreshSync,
  onOpenAnalytics,
  onOpenUnabsented,
  onOpenApprovals,
  championTeacher,
  activePeriodMonthYear,
  savedChampionReward,
  onOpenRewardModal,
  onOpenCertificateModal,
}) => {
  const [championImgError, setChampionImgError] = useState(false);

  const syncLabel =
    dataSyncStatus === 'LIVE'
      ? 'Terhubung'
      : dataSyncStatus === 'OFFLINE_CACHED'
      ? 'Data Tersimpan'
      : 'Terputus';

  const syncBadgeClass =
    dataSyncStatus === 'LIVE'
      ? 'bg-emerald-50 text-[#0D5C46] border-emerald-200'
      : dataSyncStatus === 'OFFLINE_CACHED'
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-red-50 text-red-700 border-red-200';

  const syncDotClass =
    dataSyncStatus === 'LIVE'
      ? 'bg-emerald-500'
      : dataSyncStatus === 'OFFLINE_CACHED'
      ? 'bg-amber-500'
      : 'bg-red-500';

  return (
    <div className="space-y-4">
      {/* 1. Ringkasan Kehadiran Guru Hari Ini (Identik UI Card Guru) */}
      <section
        aria-label="Ringkasan Kehadiran Guru Hari Ini"
        className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-bold text-[#0F172A]">
              Kehadiran Sekolah Hari Ini
            </h3>
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${syncBadgeClass}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${syncDotClass}`} aria-hidden="true" />
              <span>{syncLabel}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={onRefreshSync}
            disabled={isSyncing}
            aria-label="Sinkronkan data server"
            title={lastSyncedTime ? `Terakhir diperbarui ${lastSyncedTime} WIB` : 'Sinkronkan data server'}
            className="min-h-11 min-w-11 px-2.5 -mr-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-[#0F172A] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin text-[#0D5C46]' : ''}`} aria-hidden="true" />
            <span className="hidden sm:inline">{isSyncing ? 'Memuat...' : 'Perbarui'}</span>
          </button>
        </div>

        <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-[#0D5C46] tabular-nums">
                  {summary.attendancePercentage}%
                </span>
                <span className="text-xs font-semibold text-slate-600 truncate">
                  {summary.totalPresentCount} dari {summary.totalGuruCount} Guru Masuk
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {summary.completeCheckOutCount} lengkap masuk &amp; pulang
                {lastSyncedTime ? ` • ${lastSyncedTime} WIB` : ''}
              </p>
            </div>

            {pendingApprovalCount > 0 ? (
              <button
                type="button"
                onClick={onOpenApprovals}
                className="min-h-10 px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs font-bold text-amber-900 shrink-0 transition-colors cursor-pointer tabular-nums"
              >
                {pendingApprovalCount} Izin Menunggu
              </button>
            ) : (
              <span className="px-2.5 py-1 rounded-xl bg-white border border-slate-200 text-[11px] font-semibold text-slate-600 shrink-0">
                Izin Tuntas
              </span>
            )}
          </div>

          <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-200/70">
            <button
              type="button"
              onClick={onOpenAnalytics}
              className="p-2 rounded-xl bg-white border border-slate-200/80 text-center hover:border-emerald-300 transition-colors cursor-pointer"
            >
              <p className="text-sm font-bold text-[#0D5C46] tabular-nums">{summary.hadirCount}</p>
              <p className="text-[11px] font-medium text-slate-600 mt-0.5">Hadir</p>
            </button>
            <button
              type="button"
              onClick={onOpenAnalytics}
              className="p-2 rounded-xl bg-white border border-slate-200/80 text-center hover:border-amber-300 transition-colors cursor-pointer"
            >
              <p className="text-sm font-bold text-amber-700 tabular-nums">{summary.terlambatCount}</p>
              <p className="text-[11px] font-medium text-slate-600 mt-0.5">Telat</p>
            </button>
            <button
              type="button"
              onClick={onOpenApprovals}
              className="p-2 rounded-xl bg-white border border-slate-200/80 text-center hover:border-sky-300 transition-colors cursor-pointer"
            >
              <p className="text-sm font-bold text-sky-700 tabular-nums">{summary.izinCount}</p>
              <p className="text-[11px] font-medium text-slate-600 mt-0.5">Izin</p>
            </button>
            <button
              type="button"
              onClick={onOpenUnabsented}
              className="p-2 rounded-xl bg-white border border-slate-200/80 text-center hover:border-rose-300 transition-colors cursor-pointer"
            >
              <p
                className={`text-sm font-bold tabular-nums ${
                  summary.belumAbsenCount > 0 ? 'text-[#DC2626]' : 'text-slate-700'
                }`}
              >
                {summary.belumAbsenCount}
              </p>
              <p className="text-[11px] font-medium text-slate-600 mt-0.5">Belum</p>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenAnalytics}
          className="w-full min-h-11 px-2 rounded-xl hover:bg-slate-50 text-xs sm:text-sm font-semibold text-[#0D5C46] flex items-center justify-between transition-colors cursor-pointer"
        >
          <span>Lihat grafik tren, EWS &amp; kesejahteraan guru</span>
          <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
        </button>
      </section>

      {/* 2. Apresiasi Juara 1 Disiplin Guru (Hak Prerogatif Kepala Sekolah - Bersih Gaya Guru) */}
      {championTeacher && (
        <section
          aria-label="Apresiasi Juara 1 Disiplin Guru"
          className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                <SagaMedalRankIcon rank={1} className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#0F172A] truncate">
                  Juara 1 Disiplin Bulan Ini
                </h3>
                <p className="text-[11px] font-medium text-slate-500">
                  Periode {activePeriodMonthYear}
                </p>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#0D5C46] border border-emerald-200 text-xs font-bold tabular-nums shrink-0">
              {championTeacher.totalPoints.toLocaleString('id-ID')} poin
            </span>
          </div>

          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-emerald-50 text-[#0D5C46] border border-emerald-200 flex items-center justify-center font-bold text-sm shrink-0 overflow-hidden">
              {championTeacher.avatar_url && !championImgError ? (
                <img
                  src={championTeacher.avatar_url}
                  alt={championTeacher.name}
                  className="w-full h-full object-cover"
                  onError={() => setChampionImgError(true)}
                />
              ) : (
                <span>{championTeacher.name.charAt(0).toUpperCase()}</span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <p className="text-sm font-bold text-[#0F172A] truncate">{championTeacher.name}</p>
                <VerifiedBadge role="GURU" size="xs" className="shrink-0" />
              </div>
              <p className="text-xs text-slate-600 truncate mt-0.5">
                {savedChampionReward
                  ? `Hadiah ditetapkan: ${savedChampionReward}`
                  : 'Hadiah apresiasi belum ditetapkan Kepala Sekolah'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onOpenRewardModal}
              className="min-h-11 px-3 py-2 rounded-xl bg-[#0D5C46] hover:bg-[#094736] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <SagaSparkAiIcon tone="dark" className="w-4 h-4 shrink-0" />
              <span>{savedChampionReward ? 'Ubah Hadiah AI' : 'Beri Hadiah AI'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenCertificateModal}
              className="min-h-11 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-[#0F172A] border border-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <SagaPrinterIcon className="w-4 h-4 shrink-0" />
              <span>Cetak Piagam</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
