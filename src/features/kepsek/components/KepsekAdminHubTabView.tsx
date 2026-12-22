import React from 'react';
import { ChevronRight } from 'lucide-react';
import {
  SagaAspirationIcon,
  SagaBellIcon,
  SagaBimtekIcon,
  SagaClockStatusIcon,
  SagaCounselingIcon,
  SagaDeviceShieldIcon,
  SagaGamePidIcon,
  SagaGradingIcon,
  SagaHistoryIcon,
  SagaHomeroomIcon,
  SagaLeavePermitIcon,
  SagaMapPinIcon,
  SagaMedalRankIcon,
  SagaNotulenIcon,
  SagaOralExamIcon,
  SagaPrinterIcon,
  SagaSarprasIcon,
  SagaScanQrIcon,
  SagaStudentsIcon,
  SagaSwotQuadrantIcon,
} from '../../../components/ui/SagaServiceIcons';

export interface KepsekHubActionItem {
  id: string;
  title: string;
  subtitle: string;
  badge?: string;
  tileClass: string;
  icon: React.ReactNode;
  onClick: () => void;
}

export interface KepsekAdminHubTabViewProps {
  pendingApprovalsCount: number;
  unabsentedCount: number;
  pendingComplaintsCount: number;
  oralExamBadgeText: string;
  oralExamSubtitle: string;
  totalTeachersCount: number;
  championTeacherName?: string | null;
  championPoints?: number;
  showDevTest?: boolean;
  onOpenApprovals: () => void;
  onOpenUnabsented: () => void;
  onOpenAnalytics: () => void;
  onOpenComplaints: () => void;
  onOpenBroadcast: () => void;
  onOpenSurveyAnalytics: () => void;
  onOpenSwotSurvey?: () => void;
  onOpenOralExam: () => void;
  onOpenQuestionCorrection: () => void;
  onOpenTeachers: () => void;
  onOpenSarpras: () => void;
  onOpenBimtek: () => void;
  onOpenHomeroom?: () => void;
  onOpenStudentRoom?: () => void;
  onOpenCounseling: () => void;
  onOpenNotulen: () => void;
  onOpenGamePid: () => void;
  onOpenQrGenerator: () => void;
  onOpenPresentation3D?: () => void;
  onOpenTeacherBoard: () => void;
  onOpenLocation: () => void;
  onOpenMyAttendance: () => void;
  onOpenLeaderboard: () => void;
  onOpenRewardModal: () => void;
  onOpenDevTest: () => void;
}

export const KepsekAdminHubTabView: React.FC<KepsekAdminHubTabViewProps> = ({
  pendingApprovalsCount,
  unabsentedCount,
  pendingComplaintsCount,
  oralExamBadgeText,
  oralExamSubtitle,
  totalTeachersCount,
  championTeacherName,
  championPoints,
  showDevTest = false,
  onOpenApprovals,
  onOpenUnabsented,
  onOpenAnalytics,
  onOpenComplaints,
  onOpenBroadcast,
  onOpenSurveyAnalytics,
  onOpenSwotSurvey,
  onOpenOralExam,
  onOpenQuestionCorrection,
  onOpenTeachers,
  onOpenSarpras,
  onOpenBimtek,
  onOpenHomeroom,
  onOpenStudentRoom,
  onOpenCounseling,
  onOpenNotulen,
  onOpenGamePid,
  onOpenQrGenerator,
  onOpenPresentation3D,
  onOpenTeacherBoard,
  onOpenLocation,
  onOpenMyAttendance,
  onOpenLeaderboard,
  onOpenRewardModal,
  onOpenDevTest,
}) => {
  const leadershipItems: KepsekHubActionItem[] = [
    {
      id: 'approvals',
      title: 'Persetujuan Izin & Cuti',
      subtitle: 'Tinjau pengajuan izin, sakit, cuti, dan koreksi guru',
      badge: pendingApprovalsCount > 0 ? `${pendingApprovalsCount} Menunggu` : undefined,
      tileClass: 'bg-amber-50 border-amber-200 text-[#B45309]',
      icon: <SagaLeavePermitIcon className="w-6 h-6" />,
      onClick: onOpenApprovals,
    },
    {
      id: 'unabsented',
      title: 'Daftar Belum Absen & Alfa',
      subtitle: 'Pantau guru yang belum hadir hari ini dan riwayat bulan ini',
      badge: unabsentedCount > 0 ? `${unabsentedCount} Guru` : undefined,
      tileClass: 'bg-rose-50 border-rose-200 text-[#9F1239]',
      icon: <SagaClockStatusIcon className="w-6 h-6" />,
      onClick: onOpenUnabsented,
    },
    {
      id: 'monitoring',
      title: 'Analitik Kehadiran, EWS & Burnout',
      subtitle: 'Grafik tren disiplin, peringatan dini, dan kesejahteraan guru',
      tileClass: 'bg-emerald-50 border-emerald-200 text-[#0F766E]',
      icon: <SagaHistoryIcon className="w-6 h-6" />,
      onClick: onOpenAnalytics,
    },
    {
      id: 'complaints',
      title: 'Kotak Aspirasi Guru',
      subtitle: 'Baca dan tindak lanjuti masukan resmi dari pendidik',
      badge: pendingComplaintsCount > 0 ? `${pendingComplaintsCount} Baru` : undefined,
      tileClass: 'bg-sky-50 border-sky-200 text-[#0369A1]',
      icon: <SagaAspirationIcon className="w-6 h-6" />,
      onClick: onOpenComplaints,
    },
    {
      id: 'broadcast',
      title: 'Siaran Pengumuman Resmi',
      subtitle: 'Kirim notifikasi penting ke seluruh guru atau pengguna tertentu',
      tileClass: 'bg-blue-50 border-blue-200 text-[#1D4ED8]',
      icon: <SagaBellIcon className="w-6 h-6" />,
      onClick: onOpenBroadcast,
    },
    {
      id: 'survey_research',
      title: 'Hasil Survei & Solusi Guru',
      subtitle: 'Evaluasi anonim kepuasan sistem dan rencana tindak lanjut',
      tileClass: 'bg-teal-50 border-teal-200 text-[#0F766E]',
      icon: <SagaAspirationIcon className="w-6 h-6" />,
      onClick: onOpenSurveyAnalytics,
    },
  ];

  const academicAndStaffItems: KepsekHubActionItem[] = [
    {
      id: 'oral_exam',
      title: 'Ujian Lisan (Nilai & Rekap)',
      subtitle: oralExamSubtitle,
      badge: oralExamBadgeText,
      tileClass: 'bg-teal-50 border-teal-200 text-[#0F766E]',
      icon: <SagaOralExamIcon className="w-6 h-6" />,
      onClick: onOpenOralExam,
    },
    {
      id: 'question_correction',
      title: 'Koreksi Soal & Input Nilai',
      subtitle: 'Input nilai PG/Essay, pemeriksaan lembar ujian & GradeMaster',
      tileClass: 'bg-amber-50 border-amber-200 text-[#B45309]',
      icon: <SagaGradingIcon className="w-6 h-6" />,
      onClick: onOpenQuestionCorrection,
    },
    {
      id: 'teachers',
      title: 'Direktori Guru & Staf',
      subtitle: `Lihat profil, NPP, jabatan, dan poin ${totalTeachersCount} pendidik`,
      tileClass: 'bg-blue-50 border-blue-200 text-[#1D4ED8]',
      icon: <SagaStudentsIcon className="w-6 h-6" />,
      onClick: onOpenTeachers,
    },
    {
      id: 'sarpras',
      title: 'Inventaris Sarpras',
      subtitle: 'Pantau kondisi sarana prasarana dan pengadaan sekolah',
      tileClass: 'bg-amber-50 border-amber-200 text-[#B45309]',
      icon: <SagaSarprasIcon className="w-6 h-6" />,
      onClick: onOpenSarpras,
    },
    {
      id: 'bimtek',
      title: 'Validasi Bimtek & Diklat',
      subtitle: 'Validasi laporan pelatihan dan sertifikat peningkatan kompetensi',
      tileClass: 'bg-emerald-50 border-emerald-200 text-[#0F766E]',
      icon: <SagaBimtekIcon className="w-6 h-6" />,
      onClick: onOpenBimtek,
    },
    ...(onOpenHomeroom
      ? [
          {
            id: 'homeroom_plan',
            title: 'Ruang Wali Kelas',
            subtitle: 'Pantau perkembangan murid, nilai, poin Nawasena & rencana studi semua rombel',
            tileClass: 'bg-teal-50 border-teal-200 text-[#0F766E]',
            icon: <SagaHomeroomIcon className="w-6 h-6" />,
            onClick: onOpenHomeroom,
          },
        ]
      : []),
    ...(onOpenStudentRoom
      ? [
          {
            id: 'student_room',
            title: 'Ruang Murid (Nawasena)',
            subtitle: 'Portal siswa terintegrasi nawasena-platform-siswa.vercel.app & poin karakter',
            badge: 'Nawasena',
            tileClass: 'bg-emerald-50 border-emerald-200 text-[#0D5C46]',
            icon: <SagaGamePidIcon className="w-6 h-6" />,
            onClick: onOpenStudentRoom,
          },
        ]
      : []),
    {
      id: 'counseling_bk',
      title: 'Catatan BK & Nawasena',
      subtitle: 'Pemantauan bimbingan konseling terpadu peserta didik',
      tileClass: 'bg-emerald-50 border-emerald-200 text-[#0F766E]',
      icon: <SagaCounselingIcon className="w-6 h-6" />,
      onClick: onOpenCounseling,
    },
    {
      id: 'notulen',
      title: 'Notulen Rapat AI',
      subtitle: 'Susun dan tinjau risalah rapat resmi sekolah',
      tileClass: 'bg-sky-50 border-sky-200 text-[#0369A1]',
      icon: <SagaNotulenIcon className="w-6 h-6" />,
      onClick: onOpenNotulen,
    },
    ...(onOpenSwotSurvey
      ? [
          {
            id: 'swot_survey',
            title: 'Analisis SWOT Guru',
            subtitle: 'Survei kekuatan, kendala, peluang & strategi sekolah',
            badge: 'Terbuka',
            tileClass: 'bg-teal-50 border-teal-200 text-[#0D5C46]',
            icon: <SagaSwotQuadrantIcon className="w-6 h-6" />,
            onClick: onOpenSwotSurvey,
          },
        ]
      : []),
    {
      id: 'game_pid',
      title: 'Game PID (Pekan Inovasi)',
      subtitle: 'Pantau portal aktivitas Pekan Inovasi Digital',
      tileClass: 'bg-slate-100 border-slate-200 text-[#334155]',
      icon: <SagaGamePidIcon className="w-6 h-6" />,
      onClick: onOpenGamePid,
    },
  ];

  const utilityItems: KepsekHubActionItem[] = [
    ...(onOpenPresentation3D
      ? [
          {
            id: 'bahan_presentasi',
            title: 'Bahan Presentasi 3D (Pengimbasan)',
            subtitle: 'Slide interaktif 3D Smart Absensi Guru + Simulator QR & Proyektor',
            badge: '3D Interaktif',
            tileClass: 'bg-emerald-50 border-emerald-200 text-[#0E5A42]',
            icon: <SagaNotulenIcon className="w-6 h-6" />,
            onClick: onOpenPresentation3D,
          },
        ]
      : []),
    {
      id: 'poster_qr',
      title: 'Generator Poster QR Pintu',
      subtitle: 'Cetak QR Code presensi resmi area pintu sekolah',
      tileClass: 'bg-emerald-50 border-emerald-200 text-[#0F766E]',
      icon: <SagaPrinterIcon className="w-6 h-6" />,
      onClick: onOpenQrGenerator,
    },
    {
      id: 'teacher_board',
      title: 'Papan Presensi Guru Hari Ini',
      subtitle: 'Pantau status masuk, izin, dan dinas luar semua guru',
      tileClass: 'bg-teal-50 border-teal-200 text-[#0F766E]',
      icon: <SagaScanQrIcon className="w-6 h-6" />,
      onClick: onOpenTeacherBoard,
    },
    {
      id: 'location',
      title: 'Lokasi & Geofence GPS Sekolah',
      subtitle: 'Periksa koordinat dan radius area absensi sekolah',
      tileClass: 'bg-sky-50 border-sky-200 text-[#0369A1]',
      icon: <SagaMapPinIcon className="w-6 h-6" />,
      onClick: onOpenLocation,
    },
    {
      id: 'my_attendance',
      title: 'Absensi Pribadi Kepala Sekolah',
      subtitle: 'Lihat status kehadiran pribadi dan riwayat bulanan Anda',
      tileClass: 'bg-slate-100 border-slate-200 text-[#334155]',
      icon: <SagaHistoryIcon className="w-6 h-6" />,
      onClick: onOpenMyAttendance,
    },
    ...(showDevTest
      ? [
          {
            id: 'dev_test',
            title: 'Mode Tes Developer',
            subtitle: 'Jalankan suite pengujian internal sistem SAGA',
            tileClass: 'bg-slate-100 border-slate-200 text-[#334155]',
            icon: <SagaDeviceShieldIcon className="w-6 h-6" />,
            onClick: onOpenDevTest,
          },
        ]
      : []),
  ];

  const renderGroup = (title: string, items: KepsekHubActionItem[]) => (
    <div className="space-y-2.5">
      <h2 className="text-xs font-bold text-slate-500 uppercase tracking-wider px-1">
        {title}
      </h2>
      <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={item.onClick}
            className="w-full min-h-16 px-4 py-3 flex items-center gap-3.5 text-left hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
          >
            <div
              className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${item.tileClass}`}
            >
              {item.icon}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-[#0F172A] leading-snug">
                  {item.title}
                </span>
                {item.badge && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-[#0D5C46] border border-emerald-200 text-[11px] font-semibold">
                    {item.badge}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">
                {item.subtitle}
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <section aria-label="Pusat Manajemen Kepala Sekolah" className="space-y-5">
      {/* Header Pimpinan & Ringkasan Apresiasi (Identik pola GuruAdminHubTabView) */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-base sm:text-lg font-bold text-[#0F172A]">
              Manajemen Kepala Sekolah
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              Persetujuan izin, pemantauan kedisiplinan, dan kontrol akademik sekolah
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="min-h-11 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-xs font-bold text-[#0D5C46] shrink-0 transition-colors cursor-pointer"
          >
            Klasemen
          </button>
        </div>

        <button
          type="button"
          onClick={championTeacherName ? onOpenRewardModal : onOpenLeaderboard}
          className="w-full min-h-11 px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2 text-xs font-semibold text-[#0F172A] min-w-0">
            <SagaMedalRankIcon rank={1} className="w-5 h-5 shrink-0" />
            <span className="truncate">
              {championTeacherName
                ? `Juara 1: ${championTeacherName} (${championPoints ?? 0} poin)`
                : 'Lihat peringkat poin disiplin dewan guru'}
            </span>
          </span>
          <span className="text-xs font-bold text-[#0D5C46] shrink-0">
            {championTeacherName ? 'Hadiah AI' : 'Buka'}
          </span>
        </button>
      </div>

      {renderGroup('Monitoring & Keputusan Pimpinan', leadershipItems)}
      {renderGroup('Akademik, Guru & Sarpras', academicAndStaffItems)}
      {renderGroup('Utilitas & Presensi Lapangan', utilityItems)}
    </section>
  );
};
