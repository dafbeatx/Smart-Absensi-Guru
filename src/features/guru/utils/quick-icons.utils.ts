import React from 'react';
import {
  SagaAdminHubIcon,
  SagaAspirationIcon,
  SagaBimtekIcon,
  SagaBookMaterialIcon,
  SagaCalendarAgendaIcon,
  SagaCheckBadgeIcon,
  SagaClassroomIcon,
  SagaClockStatusIcon,
  SagaCounselingIcon,
  SagaCreateExamIcon,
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
  SagaMoodFaceIcon,
  SagaMoreAppsIcon,
  SagaNotulenIcon,
  SagaOralExamIcon,
  SagaRfidKioskIcon,
  SagaSarprasIcon,
  SagaScheduleIcon,
  SagaSparkAiIcon,
  SagaStudentsIcon,
  SagaSwotQuadrantIcon,
} from '../../../components/ui/SagaServiceIcons';
import type { UserProfile } from '../../../types/database.types';
import { isUserSarprasOfficer } from '../../sarpras/utils/sarpras-access.utils';

const MoodQuickIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) =>
  React.createElement(SagaMoodFaceIcon, { mood: 'VERY_HAPPY', className });

export interface QuickIconItem {
  id: string;
  title: string;
  category: 'Presensi & Waktu' | 'Akademik & Nilai' | 'Kesiswaan & Rombel' | 'Bantuan & Komunikasi';
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  colorClass: string;
}

export const ALL_QUICK_ICONS: QuickIconItem[] = [
  {
    id: 'presensi',
    title: 'Presensi',
    category: 'Presensi & Waktu',
    description: 'Pilihan metode presensi masuk dan pulang (QR / Biometrik)',
    icon: SagaFingerprintIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'izin_cuti',
    title: 'Izin Cuti',
    category: 'Presensi & Waktu',
    description: 'Pengajuan surat permohonan izin, sakit, dan dinas luar',
    icon: SagaLeavePermitIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'jurnal',
    title: 'Jurnal',
    category: 'Presensi & Waktu',
    description: 'Jadwal KBM harian dan jurnal pengajaran guru',
    icon: SagaScheduleIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'tukar_poin',
    title: 'Tukar Poin',
    category: 'Presensi & Waktu',
    description: 'Lihat akumulasi poin bulanan dan penukaran Sidik Jari HP',
    icon: SagaCheckBadgeIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'jadwal',
    title: 'Jadwal KBM',
    category: 'Presensi & Waktu',
    description: 'Jadwal jam mengajar harian dan ruangan kelas',
    icon: SagaScheduleIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'rekap',
    title: 'Rekap',
    category: 'Presensi & Waktu',
    description: 'Rekapitulasi riwayat presensi bulanan dan ketepatan waktu',
    icon: SagaHistoryIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'riwayat',
    title: 'Riwayat',
    category: 'Presensi & Waktu',
    description: 'Catatan log presensi masuk, pulang, dan status bulanan',
    icon: SagaHistoryIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'koreksi',
    title: 'Koreksi Absen',
    category: 'Presensi & Waktu',
    description: 'Pengajuan koreksi presensi jika lupa atau kendala GPS',
    icon: SagaEditPencilIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'location',
    title: 'Peta Lokasi',
    category: 'Presensi & Waktu',
    description: 'Pantau koordinat GPS gerbang sekolah dan radius presensi',
    icon: SagaMapPinIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'survey_hasil',
    title: 'Hasil Survey',
    category: 'Presensi & Waktu',
    description: 'Hasil survey anonim seluruh guru, grafik TAM, & rekomendasi solusi',
    icon: SagaCheckBadgeIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'kalender',
    title: 'Kalender Agenda',
    category: 'Akademik & Nilai',
    description: 'Kalender akademik sekolah, hari libur nasional, dan ujian',
    icon: SagaCalendarAgendaIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'materials',
    title: 'Bahan Ajar',
    category: 'Akademik & Nilai',
    description: 'Bank materi modul pembelajaran & referensi KBM',
    icon: SagaBookMaterialIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'classroom',
    title: 'Ruang Kelas',
    category: 'Kesiswaan & Rombel',
    description: 'Daftar rombongan belajar dan ruangan kelas sekolah',
    icon: SagaClassroomIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'koreksi_soal',
    title: 'Koreksi Soal',
    category: 'Akademik & Nilai',
    description: 'Aplikasi koreksi lembar ujian & rekap nilai siswa',
    icon: SagaGradingIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'buat_soal_ai',
    title: 'Buat Soal',
    category: 'Akademik & Nilai',
    description: 'Pembuat naskah soal, kisi-kisi, dan kunci jawaban ujian',
    icon: SagaCreateExamIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'administrasi',
    title: 'Administrasi',
    category: 'Akademik & Nilai',
    description: 'Pusat administrasi KBM, ujian, modul ajar, dan berkas sekolah',
    icon: SagaAdminHubIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'exam_card',
    title: 'Kartu Ujian',
    category: 'Akademik & Nilai',
    description: 'Cetak kartu peserta ujian & barcode NISN siswa otomatis (A4)',
    icon: SagaExamCardIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'oral_exam',
    title: 'Ujian Lisan',
    category: 'Akademik & Nilai',
    description: 'Penilaian Ujian Lisan Bahasa & BTQ sesuai penempatan penguji dari Admin',
    icon: SagaOralExamIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'jadwal_ujian_ngawas',
    title: 'Jadwal Ujian & Ngawas',
    category: 'Akademik & Nilai',
    description: 'Jadwal ujian ASTS/ASAS & pembagian tugas pengawas guru berbasis AI (Hak Panitia)',
    icon: SagaScheduleIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'notulen',
    title: 'Notulen',
    category: 'Akademik & Nilai',
    description: 'Notulen rapat AI & arsip risalah rapat sekolah untuk seluruh guru',
    icon: SagaNotulenIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'bimtek',
    title: 'Bimtek & Diklat',
    category: 'Akademik & Nilai',
    description: 'Pencatatan bimbingan teknis, diklat, workshop, JP, dan sertifikat resmi guru',
    icon: SagaBimtekIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'game_pid',
    title: 'Game PID',
    category: 'Akademik & Nilai',
    description: 'Arena permainan edukasi & kuis interaktif digital sekolah (PID)',
    icon: SagaGamePidIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'counseling_bk',
    title: 'Catatan BK',
    category: 'Kesiswaan & Rombel',
    description: 'Catatan bimbingan konseling siswa terintegrasi dengan Nawasena Platform Siswa',
    icon: SagaCounselingIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'direktori_siswa',
    title: 'Direktori Siswa',
    category: 'Kesiswaan & Rombel',
    description: 'Database siswa, rombel kelas, kontak wali, dan kartu RFID',
    icon: SagaStudentsIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'homeroom_plan',
    title: 'Ruang Wali Kelas',
    category: 'Kesiswaan & Rombel',
    description: 'Perkembangan nilai, poin Nawasena, BK & rencana studi murid kelas binaan',
    icon: SagaHomeroomIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'student_room',
    title: 'Ruang Murid',
    category: 'Kesiswaan & Rombel',
    description: 'Portal siswa & Arena Belajar terintegrasi nawasena-platform-siswa.vercel.app',
    icon: SagaGamePidIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'student_kiosk',
    title: 'Kiosk RFID',
    category: 'Kesiswaan & Rombel',
    description: 'Terminal pemindaian tap kartu RFID siswa untuk guru piket',
    icon: SagaRfidKioskIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'student_good',
    title: '+ Kebaikan',
    category: 'Kesiswaan & Rombel',
    description: 'Poin apresiasi prestasi & perilaku terpuji siswa',
    icon: SagaSparkAiIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'student_discipline',
    title: '- Disiplin',
    category: 'Kesiswaan & Rombel',
    description: 'Poin pelanggaran tata tertib & kedisiplinan siswa',
    icon: SagaClockStatusIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'emergency',
    title: 'Darurat SOS',
    category: 'Bantuan & Komunikasi',
    description: 'Panggilan bantuan darurat kelas instan ke Guru Piket & UKS',
    icon: SagaEmergencySosIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'complaint',
    title: 'Kotak Aspirasi',
    category: 'Bantuan & Komunikasi',
    description: 'Sampaikan aspirasi & masukan secara anonim ke Kepala Sekolah',
    icon: SagaAspirationIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'mood',
    title: 'Mood Harian',
    category: 'Bantuan & Komunikasi',
    description: 'Catat kesiapan energi dan suasana hati sebelum mengajar',
    icon: MoodQuickIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'swot_survey',
    title: 'Survei SWOT',
    category: 'Bantuan & Komunikasi',
    description: 'Isi analisis SWOT sekolah (Anonim / Nama) & lihat hasil rekap bersama',
    icon: SagaSwotQuadrantIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'lainnya',
    title: 'Lainnya',
    category: 'Bantuan & Komunikasi',
    description: 'Daftar lengkap seluruh fitur dan pengaturan sekolah',
    icon: SagaMoreAppsIcon,
    colorClass: 'bg-white border-slate-200',
  },
  {
    id: 'sarpras_inventory',
    title: 'Sarpras',
    category: 'Presensi & Waktu',
    description: 'Inventaris sarana & prasarana sekolah (Wakasek Sarpras)',
    icon: SagaSarprasIcon,
    colorClass: 'bg-white border-slate-200',
  },
];

export const DEFAULT_8_QUICK_ICONS = [
  'jadwal',
  'oral_exam',
  'administrasi',
  'buat_soal_ai',
  'koreksi_soal',
  'direktori_siswa',
  'riwayat',
  'lainnya',
];

export function getEffectiveQuickIcons(currentUser?: UserProfile | null): QuickIconItem[] {
  const isOfficer = isUserSarprasOfficer(currentUser);
  if (isOfficer) return ALL_QUICK_ICONS;
  return ALL_QUICK_ICONS.filter((icon) => icon.id !== 'sarpras_inventory');
}

export interface QuickIconStep {
  id: number;
  title: string;
  category: string;
  itemIds: string[];
}

export const QUICK_ICON_STEPS: QuickIconStep[] = [
  {
    id: 1,
    title: 'Presensi Inti',
    category: 'Presensi & Waktu',
    itemIds: ['presensi', 'izin_cuti', 'jurnal', 'jadwal', 'tukar_poin', 'rekap', 'riwayat'],
  },
  {
    id: 2,
    title: 'Presensi & Fasilitas',
    category: 'Presensi & Waktu',
    itemIds: ['koreksi', 'location', 'kalender', 'sarpras_inventory'],
  },
  {
    id: 3,
    title: 'Akademik & KBM',
    category: 'Akademik & Nilai',
    itemIds: ['administrasi', 'exam_card', 'oral_exam', 'jadwal_ujian_ngawas', 'buat_soal_ai', 'materials', 'classroom', 'koreksi_soal'],
  },
  {
    id: 4,
    title: 'Kesiswaan & Rombel',
    category: 'Kesiswaan & Rombel',
    itemIds: ['direktori_siswa', 'homeroom_plan', 'student_room', 'student_kiosk', 'student_good', 'student_discipline'],
  },
  {
    id: 5,
    title: 'Bantuan & Kesejahteraan',
    category: 'Bantuan & Komunikasi',
    itemIds: ['emergency', 'complaint', 'mood', 'swot_survey', 'lainnya'],
  },
];

export function getEffectiveQuickIconSteps(currentUser?: UserProfile | null): QuickIconStep[] {
  const isOfficer = isUserSarprasOfficer(currentUser);
  return QUICK_ICON_STEPS.map((step) => ({
    ...step,
    itemIds: isOfficer ? step.itemIds : step.itemIds.filter((id) => id !== 'sarpras_inventory'),
  }));
}

export function sanitizeQuickIconIds(
  rawIds: unknown,
  allowSarpras: boolean,
  fallbackIds: readonly string[] = DEFAULT_8_QUICK_ICONS
): string[] {
  const validSet = new Set(
    ALL_QUICK_ICONS.filter((item) => item.id !== 'sarpras_inventory' || allowSarpras).map(
      (item) => item.id
    )
  );
  const result: string[] = [];

  if (Array.isArray(rawIds)) {
    for (const raw of rawIds) {
      if (typeof raw !== 'string') continue;
      const normalized = raw === 'sarpras_inventory' && !allowSarpras ? 'kalender' : raw;
      if (validSet.has(normalized) && !result.includes(normalized)) {
        result.push(normalized);
      }
      if (result.length >= 8) break;
    }
  }

  for (const candidate of [...fallbackIds, ...DEFAULT_8_QUICK_ICONS]) {
    if (result.length >= 8) break;
    if (validSet.has(candidate) && !result.includes(candidate)) {
      result.push(candidate);
    }
  }

  return result.slice(0, 8);
}
