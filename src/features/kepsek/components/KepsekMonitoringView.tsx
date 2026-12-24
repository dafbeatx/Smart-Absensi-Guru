import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Lock,
  RefreshCw,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import type {
  AttendanceRecord,
  HolidayRecord,
  LeaveRequest,
  SystemSettings,
  UserProfile,
} from '../../../types/database.types';
import type { HistoricalUnabsentedRecord } from '../../../services/analytics.service';
import {
  computeAttendanceTrendData,
  computeExecutiveDailySummary,
  computeRecentScannedTeachers,
  type ExecutiveTimeRangeOption,
} from '../../../utils/executive-analytics.utils';
import { formatTimeForInput, getTodayDateInJakarta, isDateOffDay } from '../../../utils/time.utils';
import type { BiometricPointsGateResult } from '../../../utils/biometric-gate.utils';
import { VerifiedBadge } from '../../../components/ui/VerifiedBadge';
import {
  SagaEmptyListIllustration,
  SagaFingerprintIcon,
  SagaLeavePermitIcon,
  SagaMapPinIcon,
  SagaScanQrIcon,
} from '../../../components/ui/SagaServiceIcons';
import { EarlyWarningSystemWidget } from '../../../components/dashboard/EarlyWarningSystemWidget';
import { ExecutiveSurveySummaryWidget } from '../../../components/dashboard/ExecutiveSurveySummaryWidget';
import { BurnoutEarlyWarningWidget } from './BurnoutEarlyWarningWidget';
import { PendingApprovalWidget } from '../../leave/components/PendingApprovalWidget';
import { AttendanceIncidentReviewCard } from '../../admin/components/AttendanceIncidentReviewCard';

export type KepsekMonitoringSubTab = 'ANALYTICS' | 'UNABSENTED' | 'APPROVALS' | 'MY_ATTENDANCE';
export type UnabsentedFilterScope = 'TODAY' | 'PAST_DAYS' | 'ALFA' | 'ALL_7_DAYS';

export interface KepsekMonitoringViewProps {
  subTab: KepsekMonitoringSubTab;
  onChangeSubTab: (tab: KepsekMonitoringSubTab) => void;
  teachers: UserProfile[];
  attendanceRecords: AttendanceRecord[];
  pendingRequests: LeaveRequest[];
  allLeaves: LeaveRequest[];
  holidays: HolidayRecord[];
  settings: SystemSettings;
  todayAttendance: AttendanceRecord | null;
  myAttendanceHistory: AttendanceRecord[];
  isLoadingMyAttendance: boolean;
  dataSyncStatus: 'LIVE' | 'OFFLINE_CACHED' | 'ERROR_FALLBACK';
  lastSyncedTime: string | null;
  isSyncing: boolean;
  attendanceSyncStatus: 'SYNCED' | 'ERROR' | 'SYNCING';
  unabsentedCount: number;
  unabsentedFilterScope: UnabsentedFilterScope;
  onChangeUnabsentedFilter: (scope: UnabsentedFilterScope) => void;
  displayedUnabsentedList: HistoricalUnabsentedRecord[];
  historicalUnabsentedCount: number;
  historicalPastCount: number;
  historicalAlfaCount: number;
  onManualRefresh: () => void;
  onRefreshLeaves: () => void;
  onOpenScanner?: () => void;
  onOpenBiometric: () => void;
  biometricGate?: BiometricPointsGateResult;
  onOpenLocation: () => void;
  onOpenTeachers: () => void;
  onOpenSurveyAnalytics: () => void;
}

export const KepsekMonitoringView: React.FC<KepsekMonitoringViewProps> = ({
  subTab,
  onChangeSubTab,
  teachers,
  attendanceRecords,
  pendingRequests,
  allLeaves,
  holidays,
  settings,
  todayAttendance,
  myAttendanceHistory,
  isLoadingMyAttendance,
  dataSyncStatus,
  lastSyncedTime,
  isSyncing,
  attendanceSyncStatus,
  unabsentedCount,
  unabsentedFilterScope,
  onChangeUnabsentedFilter,
  displayedUnabsentedList,
  historicalUnabsentedCount,
  historicalPastCount,
  historicalAlfaCount,
  onManualRefresh,
  onRefreshLeaves,
  onOpenScanner,
  onOpenBiometric,
  biometricGate,
  onOpenLocation,
  onOpenTeachers,
  onOpenSurveyAnalytics,
}) => {
  const todayStr = useMemo(() => getTodayDateInJakarta(), []);
  const checkinEnd = (settings.work_checkin_end || '07:30').slice(0, 5);
  const [timeRange, setTimeRange] = useState<ExecutiveTimeRangeOption>('7_DAYS');
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});

  const summary = useMemo(
    () =>
      computeExecutiveDailySummary({
        teachers,
        attendanceRecords,
        allLeaves,
        pendingRequests,
        todayStr,
        checkinEnd,
      }),
    [teachers, attendanceRecords, allLeaves, pendingRequests, todayStr, checkinEnd]
  );

  const trendData = useMemo(
    () =>
      computeAttendanceTrendData({
        attendanceRecords,
        totalGuruCount: summary.totalGuruCount,
        timeRange,
        todayStr,
      }),
    [attendanceRecords, summary.totalGuruCount, timeRange, todayStr]
  );

  const recentlyScannedTeachers = useMemo(
    () =>
      computeRecentScannedTeachers({
        teachers,
        attendanceRecords,
        todayStr,
        checkinEnd,
        limit: 5,
      }),
    [teachers, attendanceRecords, todayStr, checkinEnd]
  );

  const offCheck = useMemo(() => isDateOffDay(todayStr, settings, holidays), [todayStr, settings, holidays]);

  const timeRangeOptions: Array<{ id: ExecutiveTimeRangeOption; shortLabel: string; caption: string }> = [
    { id: '1_DAY', shortLabel: '1H', caption: 'Hari Ini' },
    { id: '7_DAYS', shortLabel: '7H', caption: '7 Hari' },
    { id: '1_MONTH', shortLabel: '1B', caption: '1 Bulan' },
    { id: '1_YEAR', shortLabel: '1T', caption: '1 Tahun' },
  ];

  const activeRangeCaption =
    timeRangeOptions.find((o) => o.id === timeRange)?.caption || '7 Hari';

  return (
    <section aria-label="Monitoring dan Statistik Kepsek" className="space-y-4">
      {/* Segmented Sub-Tab Pill Bar (Gaya identik Guru RIWAYAT) */}
      <div className="bg-white p-1.5 rounded-2xl border border-slate-200 grid grid-cols-4 gap-1">
        <button
          type="button"
          onClick={() => onChangeSubTab('ANALYTICS')}
          className={`min-h-11 px-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            subTab === 'ANALYTICS'
              ? 'bg-[#0D5C46] text-white'
              : 'text-slate-600 hover:bg-slate-50 hover:text-[#0F172A]'
          }`}
        >
          Statistik
        </button>

        <button
          type="button"
          onClick={() => onChangeSubTab('UNABSENTED')}
          className={`min-h-11 px-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1 ${
            subTab === 'UNABSENTED'
              ? 'bg-[#0D5C46] text-white'
              : 'text-slate-600 hover:bg-slate-50 hover:text-[#0F172A]'
          }`}
        >
          <span>Belum</span>
          {unabsentedCount > 0 && (
            <span
              className={`min-w-4.5 h-4.5 px-1 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums ${
                subTab === 'UNABSENTED' ? 'bg-white text-[#0D5C46]' : 'bg-[#DC2626] text-white'
              }`}
            >
              {unabsentedCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onChangeSubTab('APPROVALS')}
          className={`min-h-11 px-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1 ${
            subTab === 'APPROVALS'
              ? 'bg-[#0D5C46] text-white'
              : 'text-slate-600 hover:bg-slate-50 hover:text-[#0F172A]'
          }`}
        >
          <span>Izin</span>
          {pendingRequests.length > 0 && (
            <span
              className={`min-w-4.5 h-4.5 px-1 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums ${
                subTab === 'APPROVALS' ? 'bg-white text-[#0D5C46]' : 'bg-[#DC2626] text-white'
              }`}
            >
              {pendingRequests.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onChangeSubTab('MY_ATTENDANCE')}
          className={`min-h-11 px-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            subTab === 'MY_ATTENDANCE'
              ? 'bg-[#0D5C46] text-white'
              : 'text-slate-600 hover:bg-slate-50 hover:text-[#0F172A]'
          }`}
        >
          Pribadi
        </button>
      </div>

      {/* ── SUB-TAB 1: STATISTIK, GRAFIK, EWS & BURNOUT ────────────────── */}
      {subTab === 'ANALYTICS' && (
        <div className="space-y-4">
          {/* Bar Status Sinkronisasi */}
          <div className="bg-white rounded-2xl p-3.5 border border-slate-200 flex items-center justify-between gap-2.5 flex-wrap">
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                  dataSyncStatus === 'LIVE'
                    ? 'bg-emerald-50 text-[#0D5C46] border-emerald-200'
                    : dataSyncStatus === 'OFFLINE_CACHED'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-red-50 text-red-700 border-red-200'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    dataSyncStatus === 'LIVE'
                      ? 'bg-emerald-500'
                      : dataSyncStatus === 'OFFLINE_CACHED'
                      ? 'bg-amber-500'
                      : 'bg-red-500'
                  }`}
                />
                <span>
                  {dataSyncStatus === 'LIVE'
                    ? 'Terhubung ke Server'
                    : dataSyncStatus === 'OFFLINE_CACHED'
                    ? 'Data Tersimpan'
                    : 'Offline'}
                </span>
              </span>
              {lastSyncedTime && (
                <span className="text-xs text-slate-500 font-medium tabular-nums">
                  Diperbarui {lastSyncedTime} WIB
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={onManualRefresh}
              disabled={isSyncing || attendanceSyncStatus === 'SYNCING'}
              className="min-h-11 px-3.5 py-2 rounded-xl bg-[#0D5C46] hover:bg-[#094736] text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isSyncing || attendanceSyncStatus === 'SYNCING' ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isSyncing || attendanceSyncStatus === 'SYNCING' ? 'Menyinkronkan...' : 'Sinkronkan'}</span>
            </button>
          </div>

          {/* 5 Kartu Metrik Kehadiran Sekolah */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between">
                <Users className="w-4 h-4 text-[#0D5C46]" aria-hidden="true" />
                <span className="text-[11px] font-medium text-slate-500">100%</span>
              </div>
              <p className="text-xl font-bold text-[#0F172A] tabular-nums">{summary.totalGuruCount}</p>
              <p className="text-xs font-medium text-slate-600">Total Guru</p>
            </div>

            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                <span className="text-[11px] font-medium text-slate-500 tabular-nums">{summary.hadirPercentage}%</span>
              </div>
              <p className="text-xl font-bold text-[#0D5C46] tabular-nums">{summary.hadirCount}</p>
              <p className="text-xs font-medium text-slate-600">Hadir Tepat</p>
            </div>

            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between">
                <Clock className="w-4 h-4 text-amber-600" aria-hidden="true" />
                <span className="text-[11px] font-medium text-slate-500 tabular-nums">{summary.terlambatPercentage}%</span>
              </div>
              <p className="text-xl font-bold text-amber-700 tabular-nums">{summary.terlambatCount}</p>
              <p className="text-xs font-medium text-slate-600">Terlambat</p>
            </div>

            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between">
                <UserCheck className="w-4 h-4 text-sky-600" aria-hidden="true" />
                <span className="text-[11px] font-medium text-slate-500 tabular-nums">{summary.izinPercentage}%</span>
              </div>
              <p className="text-xl font-bold text-sky-700 tabular-nums">{summary.izinCount}</p>
              <p className="text-xs font-medium text-slate-600">Izin / Sakit</p>
            </div>

            <div className="col-span-2 sm:col-span-1 bg-white p-3.5 rounded-2xl border border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between">
                <UserX className="w-4 h-4 text-rose-600" aria-hidden="true" />
                <span className="text-[11px] font-medium text-slate-500 tabular-nums">{summary.belumPercentage}%</span>
              </div>
              <p className="text-xl font-bold text-[#DC2626] tabular-nums">{summary.belumAbsenCount}</p>
              <p className="text-xs font-medium text-slate-600">Belum Absen</p>
            </div>
          </div>

          {/* Donut Chart Kelengkapan + Tren Kehadiran */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Donut Kelengkapan */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-col justify-between space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">Kelengkapan Presensi Hari Ini</h3>
                <p className="text-xs text-slate-500 mt-0.5">Bobot penuh untuk absen masuk dan pulang</p>
              </div>

              <div className="flex flex-col items-center justify-center py-1">
                <div className="relative w-32 h-32 flex items-center justify-center">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                    <path
                      className="text-slate-100"
                      strokeWidth="3.5"
                      stroke="currentColor"
                      fill="none"
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    />
                    <path
                      className="text-[#0D5C46] transition-all duration-700"
                      strokeDasharray={`${summary.attendancePercentage}, 100`}
                      strokeWidth="3.8"
                      strokeLinecap="round"
                      stroke="currentColor"
                      fill="none"
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-2xl font-bold text-[#0F172A] tabular-nums">
                      {summary.attendancePercentage}%
                    </span>
                    <span className="text-[11px] font-semibold text-[#0D5C46]">
                      {summary.completeCheckOutCount}/{summary.totalGuruCount} Lengkap
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs text-slate-600">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#0D5C46]" />
                  <span>Lengkap ({summary.completeCheckOutCount})</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
                  <span>Masuk Saja ({summary.pendingCheckOutCount})</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-sky-600" />
                  <span>Izin/Sakit ({summary.izinCount})</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-slate-300" />
                  <span>Belum ({summary.belumAbsenCount})</span>
                </div>
              </div>
            </div>

            {/* Grafik Tren Kehadiran (Segmented Buttons tanpa select bawaan browser) */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-col justify-between space-y-4 overflow-hidden">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[#0F172A] truncate">
                    Tren Kehadiran ({activeRangeCaption})
                  </h3>
                  <p className="text-xs text-slate-500 truncate">Grafik presensi real-time</p>
                </div>

                <div className="bg-slate-100 p-1 rounded-xl flex items-center gap-0.5 shrink-0">
                  {timeRangeOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTimeRange(opt.id)}
                      className={`min-h-8 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                        timeRange === opt.id
                          ? 'bg-white text-[#0D5C46] shadow-2xs'
                          : 'text-slate-600 hover:text-[#0F172A]'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-44 border-b border-l border-slate-200 relative flex items-end justify-between px-1 pb-1 pt-5 gap-1">
                {trendData.map((item, idx) => {
                  const barHeight = item.percentage > 0 ? Math.max(8, item.percentage) : 0;
                  const barBg =
                    item.percentage >= 80
                      ? 'bg-[#0D5C46]'
                      : item.percentage >= 50
                      ? 'bg-amber-500'
                      : item.percentage > 0
                      ? 'bg-rose-500'
                      : 'bg-slate-200';

                  return (
                    <div
                      key={idx}
                      className="flex-1 min-w-0 flex flex-col items-center justify-end h-full group relative"
                      title={`${item.label}: ${item.info}`}
                    >
                      {item.percentage > 0 ? (
                        <div
                          style={{ height: `${barHeight}%` }}
                          className={`w-full max-w-8 ${barBg} rounded-t-sm transition-all flex items-start justify-center pt-0.5`}
                        >
                          <span className="text-[9px] font-bold text-white leading-none tabular-nums hidden sm:inline">
                            {item.percentage}%
                          </span>
                        </div>
                      ) : (
                        <div className="w-full max-w-8 h-0.5 bg-slate-200 rounded-full" />
                      )}
                      <span className="text-[10px] font-medium text-slate-600 mt-1.5 truncate max-w-full leading-none tabular-nums">
                        {item.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 5 Guru Terbaru Absen */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#0F172A]">Aktivitas Presensi Terbaru</h3>
                <p className="text-xs text-slate-500 truncate">
                  {recentlyScannedTeachers.length > 0
                    ? `${recentlyScannedTeachers.length} guru terakhir yang tercatat hari ini`
                    : offCheck.isOff
                    ? `Hari Libur (${offCheck.reason || 'Akhir Pekan'})`
                    : 'Belum ada guru yang melakukan scan hari ini'}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenTeachers}
                className="min-h-11 px-2 -mr-2 rounded-xl text-xs font-semibold text-[#0D5C46] hover:bg-slate-50 inline-flex items-center gap-0.5 shrink-0 transition-colors cursor-pointer"
              >
                <span>Semua Guru</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {recentlyScannedTeachers.length === 0 ? (
              <div className="p-4 text-xs text-slate-600 text-center">
                {offCheck.isOff
                  ? 'Tidak ada kewajiban presensi pada hari libur.'
                  : 'Menunggu presensi masuk guru hari ini.'}
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recentlyScannedTeachers.map(({ teacher, record, status }, idx) => {
                  const avatarKey = `${teacher.id}:${teacher.avatar_url || ''}`;
                  const showPhoto = Boolean(teacher.avatar_url) && !failedAvatars[avatarKey];

                  return (
                    <li
                      key={record.id || idx}
                      className="px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-10 h-10 rounded-full bg-emerald-50 text-[#0D5C46] border border-emerald-200 flex items-center justify-center font-bold text-xs shrink-0 overflow-hidden">
                          {showPhoto && teacher.avatar_url ? (
                            <img
                              src={teacher.avatar_url}
                              alt={teacher.full_name}
                              className="w-full h-full object-cover"
                              onError={() =>
                                setFailedAvatars((prev) => ({ ...prev, [avatarKey]: true }))
                              }
                            />
                          ) : (
                            <span>{teacher.full_name.charAt(0).toUpperCase()}</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1 min-w-0">
                            <p className="text-sm font-semibold text-[#0F172A] truncate">
                              {teacher.full_name}
                            </p>
                            <VerifiedBadge role={teacher.role} size="xs" className="shrink-0" />
                          </div>
                          <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                            <span className="tabular-nums">
                              Masuk {record.check_in_time ? record.check_in_time.slice(0, 5) : '--:--'} WIB
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                              {record.verification_method === 'BIOMETRIC_GPS' ? 'Sidik Jari' : 'QR'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <span
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border shrink-0 ${
                          status === 'HADIR'
                            ? 'bg-emerald-50 text-[#0D5C46] border-emerald-200'
                            : status === 'TERLAMBAT'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-sky-50 text-sky-800 border-sky-200'
                        }`}
                      >
                        {status === 'HADIR' ? 'Hadir' : status === 'TERLAMBAT' ? 'Terlambat' : status}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <EarlyWarningSystemWidget teachers={teachers} attendanceRecords={attendanceRecords} />
          <BurnoutEarlyWarningWidget />
          <ExecutiveSurveySummaryWidget onOpenSurveyModal={onOpenSurveyAnalytics} />
        </div>
      )}

      {/* ── SUB-TAB 2: DAFTAR BELUM ABSEN & ALFA ────────────────────────── */}
      {subTab === 'UNABSENTED' && (
        <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-4">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-[#0F172A]">
                Daftar Guru Belum Absen
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Pemantauan real-time dan audit hari kerja bulan ini
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-200 text-xs font-bold shrink-0 tabular-nums">
              {unabsentedCount} Hari Ini
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {[
              { id: 'TODAY' as const, label: `Hari Ini (${unabsentedCount})` },
              { id: 'ALL_7_DAYS' as const, label: `Bulan Ini (${historicalUnabsentedCount})` },
              { id: 'PAST_DAYS' as const, label: `Kemarin (${historicalPastCount})` },
              { id: 'ALFA' as const, label: `Tanpa Ket. (${historicalAlfaCount})` },
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => onChangeUnabsentedFilter(st.id)}
                className={`min-h-10 px-2.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer truncate ${
                  unabsentedFilterScope === st.id
                    ? 'bg-[#0D5C46] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          {displayedUnabsentedList.length === 0 ? (
            <div className="p-6 text-center bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
              <SagaEmptyListIllustration className="w-12 h-12 mx-auto" />
              <p className="text-sm font-bold text-[#0F172A]">Semua Presensi Lengkap</p>
              <p className="text-xs text-slate-600">
                Tidak ada guru yang belum absen atau tanpa keterangan pada filter ini.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {displayedUnabsentedList.map((item, idx) => (
                <div
                  key={`${item.teacher.id}_${item.date}_${idx}`}
                  className={`p-3.5 rounded-2xl border space-y-2.5 ${
                    item.status === 'ALFA'
                      ? 'bg-rose-50/50 border-rose-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-[#0D5C46] text-white flex items-center justify-center font-bold text-sm shrink-0">
                        {item.teacher.full_name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-[#0F172A] truncate">
                          {item.teacher.full_name}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          NPP: {item.teacher.nip && !item.teacher.nip.startsWith('NIP_') ? item.teacher.nip : '-'}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border shrink-0 ${
                        item.status === 'ALFA'
                          ? 'bg-rose-100 text-rose-800 border-rose-200'
                          : 'bg-red-100 text-red-700 border-red-200'
                      }`}
                    >
                      {item.status === 'ALFA' ? 'Tanpa Ket.' : 'Belum Absen'}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between text-xs text-slate-600 font-medium">
                    <span className="tabular-nums">{item.dateFormatted}</span>
                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px] font-semibold text-slate-700">
                      {item.dayName}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── SUB-TAB 3: PERSETUJUAN IZIN & CUTI GURU ─────────────────────── */}
      {subTab === 'APPROVALS' && (
        <div className="space-y-4">
          <AttendanceIncidentReviewCard onReviewed={onManualRefresh} />

          <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                <SagaLeavePermitIcon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-[#0F172A] truncate">
                  Persetujuan Izin &amp; Cuti Guru
                </h3>
                <p className="text-xs text-slate-500">
                  {pendingRequests.length > 0
                    ? `${pendingRequests.length} pengajuan menunggu keputusan Anda`
                    : 'Semua pengajuan telah diproses'}
                </p>
              </div>
            </div>
          </div>

          <PendingApprovalWidget
            requests={allLeaves.length > 0 ? allLeaves : pendingRequests}
            teachers={teachers}
            onRefresh={onRefreshLeaves}
          />
          </div>
        </div>
      )}

      {/* ── SUB-TAB 4: ABSENSI PRIBADI & RIWAYAT KEPALA SEKOLAH ──────────── */}
      {subTab === 'MY_ATTENDANCE' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between gap-3 flex-wrap pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-[#0F172A]">
                  Absensi Pribadi Kepala Sekolah
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kehadiran resmi Anda hari ini tercatat dalam sistem presensi sekolah.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenLocation}
                className="min-h-10 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <SagaMapPinIcon className="w-4 h-4 shrink-0" />
                <span>Lokasi GPS</span>
              </button>
            </div>

            {isLoadingMyAttendance ? (
              <div className="py-6 flex justify-center">
                <div className="w-7 h-7 border-3 border-[#0D5C46] border-t-transparent rounded-full animate-spin" />
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                  <p className="text-xs text-slate-500 font-medium">Status Hari Ini</p>
                  <p className="text-sm font-bold text-[#0F172A]">
                    {todayAttendance
                      ? todayAttendance.status === 'HADIR'
                        ? 'Hadir Tepat Waktu'
                        : todayAttendance.status === 'TERLAMBAT'
                        ? 'Hadir (Terlambat)'
                        : todayAttendance.status
                      : offCheck.isOff
                      ? 'Hari Libur Sekolah'
                      : 'Belum Absen'}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                  <p className="text-xs text-slate-500 font-medium">Jam Masuk</p>
                  <p className="text-sm font-bold text-[#0F172A] tabular-nums">
                    {todayAttendance?.check_in_time
                      ? `${formatTimeForInput(todayAttendance.check_in_time)} WIB`
                      : '--:-- WIB'}
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                  <p className="text-xs text-slate-500 font-medium">Jam Pulang</p>
                  <p className="text-sm font-bold text-[#0F172A] tabular-nums">
                    {todayAttendance?.check_out_time
                      ? `${formatTimeForInput(todayAttendance.check_out_time)} WIB`
                      : '--:-- WIB'}
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={onOpenBiometric}
                className={`min-h-12 px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  biometricGate && !biometricGate.isUnlocked
                    ? 'bg-slate-200 hover:bg-slate-300 text-slate-800 border border-slate-300'
                    : 'bg-[#0D5C46] hover:bg-[#094736] text-white'
                }`}
                title={
                  biometricGate && !biometricGate.isUnlocked
                    ? `Sidik Jari terkunci (${biometricGate.currentPoints}/${biometricGate.requiredPoints} poin bulan ini)`
                    : 'Presensi Cepat Sidik Jari HP'
                }
              >
                {biometricGate && !biometricGate.isUnlocked ? (
                  <Lock className="w-4 h-4 shrink-0 text-amber-600" />
                ) : (
                  <SagaFingerprintIcon tone="dark" className="w-5 h-5 shrink-0" />
                )}
                <span>
                  {biometricGate && !biometricGate.isUnlocked
                    ? `Terkunci (${biometricGate.currentPoints}/${biometricGate.requiredPoints})`
                    : 'Sidik Jari HP'}
                </span>
              </button>
              {onOpenScanner && (
                <button
                  type="button"
                  onClick={onOpenScanner}
                  className="min-h-12 px-3 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-[#0F172A] border border-slate-200 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <SagaScanQrIcon className="w-5 h-5 shrink-0" />
                  <span>Scan QR</span>
                </button>
              )}
            </div>
          </div>

          {/* Riwayat Kehadiran Pribadi Kepala Sekolah */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
            <h3 className="text-sm font-bold text-[#0F172A]">Riwayat Presensi Bulan Ini</h3>
            {myAttendanceHistory.length === 0 ? (
              <p className="text-xs text-slate-500 py-3 text-center">
                Belum ada riwayat presensi pribadi yang tercatat pada bulan ini.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {myAttendanceHistory.slice(0, 15).map((rec, idx) => (
                  <li key={rec.id || idx} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#0F172A] tabular-nums">{rec.date}</p>
                      <p className="text-slate-500 tabular-nums">
                        Masuk {rec.check_in_time ? formatTimeForInput(rec.check_in_time) : '--:--'} • Pulang{' '}
                        {rec.check_out_time ? formatTimeForInput(rec.check_out_time) : '--:--'}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-lg font-bold border shrink-0 ${
                        rec.status === 'HADIR'
                          ? 'bg-emerald-50 text-[#0D5C46] border-emerald-200'
                          : rec.status === 'TERLAMBAT'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {rec.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
