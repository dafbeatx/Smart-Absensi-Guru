import React from 'react';
import {
  CalendarCheck2,
  CalendarOff,
  Fingerprint,
  KeyRound,
  Lock,
  MapPin,
  QrCode,
  Star,
} from 'lucide-react';
import {
  SagaAttendanceStatusIcon,
  type SagaAttendanceStatusVariant,
} from '../../../components/ui/SagaServiceIcons';

export interface GuruAttendanceHeroCardProps {
  statusVariant: SagaAttendanceStatusVariant;
  statusHeadline: string;
  scheduleHint: string;
  currentTimeLabel: string;
  isOnline: boolean;
  gpsStatus: 'READY' | 'REFINING' | 'OFF' | 'INVALID';
  gpsText: string;
  currentPoints?: number;
  monthlyPoints?: number;
  monthShortLabel?: string;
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
  onOpenPoints?: () => void;
}

export const GuruAttendanceHeroCard: React.FC<GuruAttendanceHeroCardProps> = ({
  statusVariant,
  statusHeadline,
  scheduleHint,
  currentTimeLabel,
  isOnline,
  gpsText,
  currentPoints = 0,
  monthlyPoints,
  monthShortLabel,
  thirdActionLabel = 'Kode / Izin',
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
  onOpenPoints,
}) => {
  const displayMonthlyPoints = typeof monthlyPoints === 'number' ? monthlyPoints : currentPoints;
  const pointsPillLabel = monthShortLabel
    ? `${monthShortLabel} · ${displayMonthlyPoints.toLocaleString('id-ID')} Poin`
    : `Bulan Ini · ${displayMonthlyPoints.toLocaleString('id-ID')} Poin`;

  return (
    <section
      aria-label="Ringkasan dan Aksi Presensi Hari Ini"
      className="bg-[#0D5C46] text-white rounded-2xl p-4 shadow-sm relative overflow-hidden space-y-3"
    >
      {/* Baris 1: Status Presensi & Jam Saat Ini + Indikator Online */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-xl bg-[#0A4333]/60 border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
            <SagaAttendanceStatusIcon
              variant={statusVariant}
              className="w-5.5 h-5.5 text-[#DEF022]"
            />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-white leading-snug">
              {statusHeadline}
            </h2>
            <p className="text-xs text-[#EAF89B] leading-snug mt-0.5">
              {scheduleHint}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <p className="text-base font-bold text-white tabular-nums leading-tight">
            {currentTimeLabel}
          </p>
          <p className="text-xs font-medium text-[#EAF89B] mt-0.5 flex items-center justify-end gap-1.5">
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full ${
                isOnline ? 'bg-[#DEF022]' : 'bg-white/60'
              }`}
            />
            <span>{isOnline ? 'Online' : 'Offline'}</span>
          </p>
        </div>
      </div>

      {/* Baris 2: Bilah Tengah Transparan (Lokasi GPS & Lencana Poin Lemon) */}
      <div className="bg-[#0A4333]/40 rounded-xl px-3 py-1.5 flex justify-between items-center gap-2 text-xs mt-2.5">
        <button
          type="button"
          onClick={onOpenLocation}
          className="min-h-8 min-w-0 flex-1 text-left flex items-center gap-1.5 text-white hover:text-[#EAF89B] transition-colors cursor-pointer"
          title="Lihat lokasi dan radius GPS sekolah"
        >
          <MapPin className="w-3.5 h-3.5 text-[#DEF022] shrink-0" aria-hidden="true" />
          <span className="truncate font-medium">{gpsText}</span>
        </button>

        <button
          type="button"
          onClick={onOpenPoints || onOpenTeacherBoard}
          className="shrink-0 inline-flex items-center gap-1.5 bg-[#DEF022] hover:bg-[#EBF53B] text-[#0B291F] px-2.5 py-0.5 rounded-full font-bold tabular-nums whitespace-nowrap transition-colors cursor-pointer min-h-7"
          title="Lihat rincian poin bulan ini & total akumulasi"
        >
          <Star className="w-3 h-3 fill-[#0B291F] text-[#0B291F] shrink-0" aria-hidden="true" />
          <span>{pointsPillLabel}</span>
        </button>
      </div>

      {isAttendanceBlockedHoliday ? (
        <div
          role="status"
          className="rounded-xl bg-[#0A4333]/65 border border-[#DEF022]/35 px-3 py-2 flex items-center gap-2 text-xs text-[#EAF89B] leading-relaxed"
        >
          <CalendarOff className="w-4 h-4 text-[#DEF022] shrink-0" aria-hidden="true" />
          <span>Presensi masuk hari ini ditutup sementara.</span>
        </div>
      ) : isHolidayAttendanceOpen ? (
        <div
          role="status"
          className="rounded-xl bg-[#0A4333]/65 border border-[#DEF022]/40 px-3 py-2 flex items-start gap-2 text-xs text-[#EAF89B] leading-relaxed"
        >
          <CalendarCheck2 className="w-4 h-4 text-[#DEF022] shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Presensi dibuka khusus oleh sekolah pada masa libur
            {holidayOpenName ? ` (${holidayOpenName})` : ''}.
          </span>
        </div>
      ) : null}

      {/* Baris 3: Tiga Tombol Aksi Datar (Scan QR Lemon + Sidik Jari & Kode/Izin Emerald) */}
      <div className="grid grid-cols-3 gap-2 pt-0.5">
        <button
          type="button"
          onClick={onScanQr}
          disabled={isAttendanceBlockedHoliday}
          title={
            isAttendanceBlockedHoliday
              ? holidayBlockReason || 'Presensi ditutup pada hari libur'
              : 'Pindai QR untuk presensi'
          }
          className={`min-h-12 rounded-xl px-2 py-2.5 bg-[#DEF022] hover:bg-[#EBF53B] text-[#0B291F] font-bold flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-xs transition-colors ${
            isAttendanceBlockedHoliday
              ? 'opacity-45 cursor-not-allowed'
              : 'cursor-pointer active:scale-[0.98]'
          }`}
        >
          <QrCode className="w-4.5 h-4.5 text-[#0B291F] shrink-0" strokeWidth={2.2} />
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
          className={`relative min-h-12 rounded-xl px-2 py-2.5 bg-[#0A4333]/50 hover:bg-[#0A4333]/75 text-white font-medium border border-white/15 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-xs transition-colors ${
            isAttendanceBlockedHoliday
              ? 'opacity-45 cursor-not-allowed'
              : 'cursor-pointer active:scale-[0.98]'
          }`}
        >
          {isBiometricLocked && (
            <span
              aria-label={`Terkunci, poin ${biometricCurrentPoints} dari ${biometricRequiredPoints}`}
              className="absolute -top-1.5 -right-1 px-1.5 h-4.5 rounded-full bg-[#DEF022] text-[#0B291F] text-[10px] font-bold flex items-center gap-0.5 ring-2 ring-[#0D5C46] tabular-nums"
            >
              <Lock className="w-2.5 h-2.5 shrink-0" />
              <span>{biometricCurrentPoints}/{biometricRequiredPoints}</span>
            </span>
          )}
          <Fingerprint className="w-4.5 h-4.5 text-[#DEF022] shrink-0" strokeWidth={2} />
          <span className="whitespace-nowrap">Sidik Jari</span>
        </button>

        <button
          type="button"
          onClick={onLeave}
          className="relative min-h-12 rounded-xl px-2 py-2.5 bg-[#0A4333]/50 hover:bg-[#0A4333]/75 text-white font-medium border border-white/15 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-xs transition-colors cursor-pointer active:scale-[0.98]"
        >
          {thirdActionIcon || (
            <KeyRound className="w-4.5 h-4.5 text-[#DEF022] shrink-0" strokeWidth={2} />
          )}
          <span className="whitespace-nowrap">{thirdActionLabel}</span>
          {thirdActionBadge > 0 && (
            <span
              aria-label={`${thirdActionBadge} menunggu persetujuan`}
              className="absolute -top-1.5 -right-1 min-w-5 h-5 px-1 rounded-full bg-[#DEF022] text-[#0B291F] text-[10px] font-bold flex items-center justify-center ring-2 ring-[#0D5C46] tabular-nums"
            >
              {thirdActionBadge > 99 ? '99+' : thirdActionBadge}
            </span>
          )}
        </button>
      </div>
    </section>
  );
};
