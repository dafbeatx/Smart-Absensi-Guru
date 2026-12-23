import React from 'react';
import { CalendarCheck2, CalendarOff, Lock } from 'lucide-react';
import {
  SagaAttendanceStatusIcon,
  type SagaAttendanceStatusVariant,
  SagaFingerprintIcon,
  SagaLeavePermitIcon,
  SagaMapPinIcon,
  SagaScanQrIcon,
} from '../../../components/ui/SagaServiceIcons';

export interface GuruAttendanceHeroCardProps {
  statusVariant: SagaAttendanceStatusVariant;
  statusHeadline: string;
  scheduleHint: string;
  currentTimeLabel: string;
  isOnline: boolean;
  gpsStatus: 'READY' | 'REFINING' | 'OFF' | 'INVALID';
  gpsText: string;
  thirdActionLabel?: string;
  thirdActionIcon?: React.ReactNode;
  thirdActionBadge?: number;
  isBiometricLocked?: boolean;
  biometricCurrentPoints?: number;
  biometricRequiredPoints?: number;
  isAttendanceBlockedHoliday?: boolean;
  holidayBlockReason?: string;
  isHolidayAttendanceOpen?: boolean;
  holidayOpenName?: string;
  onScanQr: () => void;
  onBiometric: () => void;
  onLeave: () => void;
  onOpenLocation: () => void;
  onOpenTeacherBoard: () => void;
}

export const GuruAttendanceHeroCard: React.FC<GuruAttendanceHeroCardProps> = ({
  statusVariant,
  statusHeadline,
  scheduleHint,
  currentTimeLabel,
  isOnline,
  gpsStatus,
  gpsText,
  thirdActionLabel = 'Izin / Sakit',
  thirdActionIcon,
  thirdActionBadge = 0,
  isBiometricLocked = false,
  biometricCurrentPoints = 0,
  biometricRequiredPoints = 200,
  isAttendanceBlockedHoliday = false,
  holidayBlockReason,
  isHolidayAttendanceOpen = false,
  holidayOpenName,
  onScanQr,
  onBiometric,
  onLeave,
  onOpenLocation,
  onOpenTeacherBoard,
}) => {
  return (
    <section
      aria-label="Ringkasan dan Aksi Presensi Hari Ini"
      className="bg-[#0D5C46] text-white rounded-2xl p-4 sm:p-5 border border-[#094736] shadow-xs space-y-3.5"
    >
      {/* Baris Status Kehadiran & Jam WIB */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <SagaAttendanceStatusIcon
            variant={statusVariant}
            className="w-7 h-7 text-emerald-200 shrink-0 mt-0.5"
          />
          <div className="min-w-0 flex-1">
            <h2 className="text-base sm:text-lg font-bold text-white leading-snug">
              {statusHeadline}
            </h2>
            <p className="text-xs text-emerald-100 leading-relaxed mt-0.5">
              {scheduleHint}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <p className="text-base sm:text-lg font-bold text-white tabular-nums leading-snug">
            {currentTimeLabel}
          </p>
          <p className="text-[11px] font-medium text-emerald-100 mt-0.5 flex items-center justify-end gap-1.5">
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-300' : 'bg-amber-300'}`}
            />
            <span>{isOnline ? 'Online' : 'Offline'}</span>
          </p>
        </div>
      </div>

      {/* Baris GPS & Papan Guru */}
      <div className="bg-[#094736] rounded-xl px-3 py-1.5 flex items-center justify-between gap-2 text-xs text-emerald-50">
        <button
          type="button"
          onClick={onOpenLocation}
          className="min-h-9 min-w-0 flex-1 text-left flex items-center gap-1.5 hover:underline cursor-pointer"
          title="Lihat lokasi dan radius GPS sekolah"
        >
          <SagaMapPinIcon
            tone="dark"
            className="w-4.5 h-4.5 shrink-0"
          />
          <span className="truncate font-medium">
            {gpsStatus === 'READY' || gpsStatus === 'INVALID' || gpsStatus === 'OFF' ? gpsText : gpsText}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenTeacherBoard}
          className="min-h-9 px-1.5 shrink-0 font-semibold text-emerald-100 hover:text-white hover:underline cursor-pointer"
        >
          Papan Guru
        </button>
      </div>

      {isAttendanceBlockedHoliday ? (
        <div
          role="status"
          className="rounded-xl bg-[#094736] border border-amber-300/35 px-3 py-2 flex items-start gap-2 text-xs text-amber-100 leading-relaxed"
        >
          <CalendarOff className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Presensi masuk ditutup: {holidayBlockReason || 'Hari libur sekolah / akhir pekan'}.
          </span>
        </div>
      ) : isHolidayAttendanceOpen ? (
        <div
          role="status"
          className="rounded-xl bg-[#094736] border border-emerald-300/40 px-3 py-2 flex items-start gap-2 text-xs text-emerald-100 leading-relaxed"
        >
          <CalendarCheck2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Presensi dibuka khusus oleh sekolah pada masa libur
            {holidayOpenName ? ` (${holidayOpenName})` : ''}.
          </span>
        </div>
      ) : null}

      {/* Baris 3 Aksi Cepat Sejajar (Tinta Putih + Aksen Doodle Cerah di Latar #094736) */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={onScanQr}
          disabled={isAttendanceBlockedHoliday}
          title={
            isAttendanceBlockedHoliday
              ? holidayBlockReason || 'Presensi ditutup pada hari libur'
              : 'Pindai QR untuk presensi'
          }
          className={`min-h-13 rounded-xl px-2 py-2.5 saga-btn-hero-action border border-white/15 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 font-bold text-xs sm:text-sm transition-colors ${
            isAttendanceBlockedHoliday
              ? 'opacity-45 cursor-not-allowed'
              : 'cursor-pointer'
          }`}
        >
          <SagaScanQrIcon tone="dark" className="w-6.5 h-6.5 shrink-0" />
          <span className="whitespace-nowrap">Scan QR</span>
        </button>

        <button
          type="button"
          onClick={onBiometric}
          disabled={isAttendanceBlockedHoliday}
          title={
            isAttendanceBlockedHoliday
              ? holidayBlockReason || 'Presensi ditutup pada hari libur'
              : isBiometricLocked
                ? `Sidik Jari terkunci (${biometricCurrentPoints}/${biometricRequiredPoints} poin bulan ini)`
                : 'Presensi via Sidik Jari HP'
          }
          className={`relative min-h-13 rounded-xl px-2 py-2.5 saga-btn-hero-action border border-white/15 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 font-bold text-xs sm:text-sm transition-colors ${
            isAttendanceBlockedHoliday
              ? 'opacity-45 cursor-not-allowed'
              : isBiometricLocked
                ? 'opacity-80 cursor-pointer'
                : 'cursor-pointer'
          }`}
        >
          {isBiometricLocked && (
            <span
              aria-label={`Terkunci, poin ${biometricCurrentPoints} dari ${biometricRequiredPoints}`}
              className="absolute -top-1.5 -right-1 px-1.5 h-5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold flex items-center gap-0.5 ring-2 ring-[#0D5C46] tabular-nums"
            >
              <Lock className="w-2.5 h-2.5 shrink-0" />
              <span>{biometricCurrentPoints}/{biometricRequiredPoints}</span>
            </span>
          )}
          <SagaFingerprintIcon tone="dark" className="w-6.5 h-6.5 shrink-0" />
          <span className="whitespace-nowrap">Sidik Jari</span>
        </button>

        <button
          type="button"
          onClick={onLeave}
          className="relative min-h-13 rounded-xl px-2 py-2.5 saga-btn-hero-action border border-white/15 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 font-bold text-xs sm:text-sm transition-colors cursor-pointer"
        >
          {thirdActionIcon || <SagaLeavePermitIcon tone="dark" className="w-6.5 h-6.5 shrink-0" />}
          <span className="whitespace-nowrap">{thirdActionLabel}</span>
          {thirdActionBadge > 0 && (
            <span
              aria-label={`${thirdActionBadge} menunggu persetujuan`}
              className="absolute -top-1.5 -right-1 min-w-5 h-5 px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-[#0D5C46]"
            >
              {thirdActionBadge > 99 ? '99+' : thirdActionBadge}
            </span>
          )}
        </button>
      </div>
    </section>
  );
};
