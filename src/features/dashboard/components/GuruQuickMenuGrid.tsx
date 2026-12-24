import React from 'react';
import { BookOpenText, CalendarDays, Gift, LayoutGrid } from 'lucide-react';
import {
  SagaAdminHubIcon,
  SagaAspirationIcon,
  SagaBellIcon,
  SagaBimtekIcon,
  SagaBookMaterialIcon,
  SagaClassroomIcon,
  SagaClockStatusIcon,
  SagaCounselingIcon,
  SagaCreateExamIcon,
  SagaDeviceShieldIcon,
  SagaEditPencilIcon,
  SagaEmergencySosIcon,
  SagaExamCardIcon,
  SagaFingerprintIcon,
  SagaGamePidIcon,
  SagaGradingIcon,
  SagaHistoryIcon,
  SagaHomeroomIcon,
  SagaLeavePermitIcon,
  SagaMapPinIcon,
  SagaMedalRankIcon,
  SagaMoodFaceIcon,
  SagaMoreAppsIcon,
  SagaNotulenIcon,
  SagaOralExamIcon,
  SagaRfidKioskIcon,
  SagaSarprasIcon,
  SagaScheduleIcon,
  SagaStudentsIcon,
} from '../../../components/ui/SagaServiceIcons';

interface QuickMenuVisualMeta {
  id: string;
  label: string;
  tileClass: string;
  icon: React.ReactNode;
}

const WHITE_DOODLE_TILE = 'bg-white border-[#D1E7DD] hover:border-[#0D5C46]/40 shadow-2xs';

function resolveQuickMenuVisual(id: string): QuickMenuVisualMeta {
  switch (id) {
    case 'jurnal':
      return {
        id,
        label: 'Jurnal',
        tileClass: WHITE_DOODLE_TILE,
        icon: <BookOpenText className="w-6 h-6 text-[#0D5C46]" strokeWidth={2} />,
      };
    case 'tukar_poin':
      return {
        id,
        label: 'Tukar Poin',
        tileClass: WHITE_DOODLE_TILE,
        icon: <Gift className="w-6 h-6 text-[#0D5C46]" strokeWidth={2} />,
      };
    case 'jadwal':
      return {
        id,
        label: 'Jadwal',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaScheduleIcon className="w-8 h-8" />,
      };
    case 'rekap':
      return {
        id,
        label: 'Rekap',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaHistoryIcon className="w-8 h-8" />,
      };
    case 'riwayat':
      return {
        id,
        label: 'Riwayat',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaHistoryIcon className="w-8 h-8" />,
      };
    case 'administrasi':
      return {
        id,
        label: 'Administrasi',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaAdminHubIcon className="w-8 h-8" />,
      };
    case 'homeroom_plan':
      return {
        id,
        label: 'Wali Kelas',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaHomeroomIcon className="w-8 h-8" />,
      };
    case 'student_room':
      return {
        id,
        label: 'Ruang Murid',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaGamePidIcon className="w-8 h-8" />,
      };
    case 'oral_exam':
      return {
        id,
        label: 'Ujian Lisan',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaOralExamIcon className="w-8 h-8" />,
      };
    case 'buat_soal_ai':
      return {
        id,
        label: 'Buat Soal',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaCreateExamIcon className="w-8 h-8" />,
      };
    case 'koreksi_soal':
      return {
        id,
        label: 'Koreksi',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaGradingIcon className="w-8 h-8" />,
      };
    case 'direktori_siswa':
      return {
        id,
        label: 'Siswa',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaStudentsIcon className="w-8 h-8" />,
      };
    case 'presensi':
      return {
        id,
        label: 'Absensi',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaFingerprintIcon className="w-8 h-8" />,
      };
    case 'izin_cuti':
      return {
        id,
        label: 'Izin Cuti',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaLeavePermitIcon className="w-8 h-8" />,
      };
    case 'koreksi':
      return {
        id,
        label: 'Koreksi Absen',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaEditPencilIcon className="w-8 h-8" />,
      };
    case 'location':
      return {
        id,
        label: 'Lokasi GPS',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaMapPinIcon className="w-8 h-8" />,
      };
    case 'kalender':
      return {
        id,
        label: 'Kalender',
        tileClass: WHITE_DOODLE_TILE,
        icon: <CalendarDays className="w-6 h-6 text-[#0D5C46]" strokeWidth={2} />,
      };
    case 'materials':
      return {
        id,
        label: 'Bahan Ajar',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaBookMaterialIcon className="w-8 h-8" />,
      };
    case 'classroom':
      return {
        id,
        label: 'Ruang Kelas',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaClassroomIcon className="w-8 h-8" />,
      };
    case 'exam_card':
      return {
        id,
        label: 'Kartu Ujian',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaExamCardIcon className="w-8 h-8" />,
      };
    case 'jadwal_ujian_ngawas':
      return {
        id,
        label: 'Jadwal Ujian',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaScheduleIcon className="w-8 h-8" />,
      };
    case 'notulen':
      return {
        id,
        label: 'Notulen',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaNotulenIcon className="w-8 h-8" />,
      };
    case 'bimtek':
      return {
        id,
        label: 'Bimtek',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaBimtekIcon className="w-8 h-8" />,
      };
    case 'game_pid':
      return {
        id,
        label: 'Game PID',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaGamePidIcon className="w-8 h-8" />,
      };
    case 'counseling_bk':
      return {
        id,
        label: 'Catatan BK',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaCounselingIcon className="w-8 h-8" />,
      };
    case 'student_kiosk':
      return {
        id,
        label: 'Kiosk RFID',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaRfidKioskIcon className="w-8 h-8" />,
      };
    case 'student_good':
    case 'student_discipline':
      return {
        id,
        label: id === 'student_good' ? 'Poin Baik' : 'Disiplin',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaStudentsIcon className="w-8 h-8" />,
      };
    case 'emergency':
      return {
        id,
        label: 'Darurat SOS',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaEmergencySosIcon className="w-8 h-8" />,
      };
    case 'complaint':
      return {
        id,
        label: 'Aspirasi',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaAspirationIcon className="w-8 h-8" />,
      };
    case 'mood':
      return {
        id,
        label: 'Mood Harian',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaMoodFaceIcon mood="VERY_HAPPY" className="w-8 h-8" />,
      };
    case 'survey_hasil':
      return {
        id,
        label: 'Suara Guru',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaAspirationIcon className="w-8 h-8" />,
      };
    case 'swot_survey':
      return {
        id,
        label: 'SWOT',
        tileClass: WHITE_DOODLE_TILE,
        icon: <LayoutGrid className="w-6 h-6 text-[#0D5C46]" strokeWidth={2} />,
      };
    case 'sarpras_inventory':
    case 'sarpras':
      return {
        id,
        label: 'Sarpras',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaSarprasIcon className="w-8 h-8" />,
      };
    case 'approvals':
      return {
        id,
        label: 'Approval',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaLeavePermitIcon className="w-8 h-8" />,
      };
    case 'unabsented':
      return {
        id,
        label: 'Belum Absen',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaClockStatusIcon className="w-8 h-8" />,
      };
    case 'monitoring':
      return {
        id,
        label: 'Statistik',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaHistoryIcon className="w-8 h-8" />,
      };
    case 'teachers':
      return {
        id,
        label: 'Data Guru',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaStudentsIcon className="w-8 h-8" />,
      };
    case 'broadcast':
      return {
        id,
        label: 'Broadcast',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaBellIcon className="w-8 h-8" />,
      };
    case 'poster_qr':
      return {
        id,
        label: 'Poster QR',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaScheduleIcon className="w-8 h-8" />,
      };
    case 'kepsek_reward':
      return {
        id,
        label: 'Juara 1 AI',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaMedalRankIcon className="w-8 h-8" />,
      };
    case 'dev_test':
      return {
        id,
        label: 'Mode Tes',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaDeviceShieldIcon className="w-8 h-8" />,
      };
    case 'lainnya':
    default:
      return {
        id: 'lainnya',
        label: 'Lainnya',
        tileClass: WHITE_DOODLE_TILE,
        icon: <SagaMoreAppsIcon className="w-8 h-8" />,
      };
  }
}

export interface GuruQuickMenuGridProps {
  menuIds: string[];
  title?: string;
  rightActionLabel?: string;
  activeEmergenciesCount?: number;
  oralAssignmentsCount?: number;
  badgeCounts?: Record<string, number>;
  labelOverrides?: Record<string, string>;
  onSelectMenu: (menuId: string) => void;
  onOpenCustomize: () => void;
}

export const GuruQuickMenuGrid: React.FC<GuruQuickMenuGridProps> = ({
  menuIds,
  title = 'Layanan Utama',
  rightActionLabel = 'Atur Menu',
  activeEmergenciesCount = 0,
  oralAssignmentsCount = 0,
  badgeCounts,
  labelOverrides,
  onSelectMenu,
  onOpenCustomize,
}) => {
  return (
    <section aria-label={title} className="pt-1">
      <div className="flex items-center justify-between px-0.5 mb-3">
        <h2 className="text-sm font-bold text-[#0D5C46]">
          {title}
        </h2>
        <button
          type="button"
          onClick={onOpenCustomize}
          className="min-h-9 px-2.5 rounded-lg text-xs font-medium text-[#0D5C46] hover:bg-[#EEF9F4] active:bg-[#D1E7DD]/40 transition-colors cursor-pointer"
        >
          {rightActionLabel}
        </button>
      </div>

      <div className="grid grid-cols-4 gap-2.5 sm:gap-3">
        {Array.from(new Set(menuIds)).slice(0, 8).map((id) => {
          const item = resolveQuickMenuVisual(id);
          const hasSosAlert = id === 'emergency' && activeEmergenciesCount > 0;
          const hasOralBadge = id === 'oral_exam' && oralAssignmentsCount > 0;
          const hasPointHighlight = id === 'tukar_poin';
          const genericBadgeCount = badgeCounts?.[id] ?? 0;

          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectMenu(id)}
              className="group min-w-0 bg-white border border-[#D1E7DD] hover:border-[#0D5C46]/40 rounded-2xl p-3 flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer active:scale-[0.98] transition-all focus-visible:outline-2 focus-visible:outline-[#0D5C46]"
            >
              <div className="relative w-10 h-10 rounded-xl bg-[#F4FBF7] border border-[#D1E7DD]/80 flex items-center justify-center">
                {item.icon}
                {hasPointHighlight && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#DEF022] ring-2 ring-white"
                  />
                )}
                {hasSosAlert && (
                  <span
                    aria-label={`${activeEmergenciesCount} panggilan darurat aktif`}
                    className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-[#DEF022] ring-2 ring-white"
                  />
                )}
                {hasOralBadge && (
                  <span
                    aria-label={`${oralAssignmentsCount} tugas penguji ujian lisan aktif`}
                    className="absolute -top-1 -right-1 min-w-4 h-4 px-1 text-[9px] font-bold bg-[#0D5C46] text-white rounded-full ring-2 ring-white flex items-center justify-center leading-none"
                  >
                    {oralAssignmentsCount}
                  </span>
                )}
                {!hasOralBadge && genericBadgeCount > 0 && (
                  <span
                    aria-label={`${genericBadgeCount} item perlu tindakan`}
                    className="absolute -top-1 -right-1 min-w-4.5 h-4.5 px-1 text-[9px] font-bold bg-[#DEF022] text-[#0B291F] rounded-full ring-2 ring-white flex items-center justify-center leading-none tabular-nums"
                  >
                    {genericBadgeCount > 99 ? '99+' : genericBadgeCount}
                  </span>
                )}
              </div>
              <span className="text-[11px] sm:text-xs font-semibold text-[#0B291F] leading-tight whitespace-nowrap truncate max-w-full">
                {labelOverrides?.[id] || item.label}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
