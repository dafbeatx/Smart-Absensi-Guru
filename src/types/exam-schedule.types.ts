/**
 * SMART ABSENSI GURU — EXAM & INVIGILATOR SCHEDULING SYSTEM
 * Types and interfaces for ASTS/ASAS exam scheduler, committee authorization, and AI allocation.
 */

export type ExamType = 'ASTS' | 'ASAS' | 'ASAJ' | 'HARIAN';

export type EducationLevel = 'SMP' | 'SMA';

export type CommitteeRole = 'PENANGGUNG_JAWAB' | 'KETUA' | 'SEKRETARIS' | 'BENDAHARA' | 'ANGGOTA';

export interface ExamCommitteeMember {
  id: string;
  userId: string;
  fullName: string;
  npp?: string;
  role: CommitteeRole;
  academicYear: string;
  isActive: boolean;
  createdAt?: string;
}

export interface SessionTimeSlot {
  sessionNumber: number;
  sessionName: string;
  startTime: string; // HH:mm format, e.g. "07:30"
  endTime: string;   // HH:mm format, e.g. "09:30"
}

export interface ExamSubjectScheduleItem {
  id: string;
  date: string; // YYYY-MM-DD
  dayName: string; // e.g. "Senin"
  sessionNumber: number;
  startTime: string;
  endTime: string;
  className: string;
  subject: string;
  roomName?: string; // e.g. "Ruang 1", "Ruang 01"
  isLabRequired?: boolean;
}

export interface ExamProctorItem {
  id: string;
  date: string; // YYYY-MM-DD
  dayName: string;
  sessionNumber: number;
  startTime: string;
  endTime: string;
  roomName: string;
  className: string;
  subject: string;
  mainProctorId: string;
  mainProctorName: string;
  secondaryProctorId?: string;
  secondaryProctorName?: string;
  backupProctorId?: string;
  backupProctorName?: string;
  isSwapped?: boolean;
  swapNote?: string;
  educationLevel?: EducationLevel;
}

export interface DaySessionOverride {
  date: string; // YYYY-MM-DD
  dayName: string; // e.g. "Senin", "Jumat"
  sessionsCount: number; // 1, 2, 3, or 4
  sessionSlots?: SessionTimeSlot[]; // Optional custom start/end times for this specific day
}

export interface ExamScheduleFormConfig {
  examPeriodId?: string;
  educationLevel?: EducationLevel; // 'SMP' | 'SMA' (Terpisah antar jenjang)
  examType: ExamType;
  examTitle: string;
  academicYear: string;
  semester: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  includeSaturday?: boolean; // Default false (Sekolah 5 Hari Kerja: Senin s/d Jumat)
  sessionsPerDay: number;
  sessionSlots: SessionTimeSlot[];
  dayOverrides?: DaySessionOverride[];
  selectedClasses: string[];
  totalRooms?: number; // Setting admin: Jumlah ruangan ujian (Ruang 1 s/d Ruang X)
  roomFormat?: 'NUMERIC' | 'DOUBLE_DIGIT'; // 'Ruang 1' vs 'Ruang 01'
  classRoomMapping?: Record<string, string>; // Mapping rombel/kelas ke nomor ruangan
  selectedSubjects: string[];
  selectedTeacherIds: string[];
  proctorsPerRoom: 1 | 2;
  excludeOwnSubject: boolean;
  excludeCommitteeProctor: boolean;
  assignBackupProctor: boolean;
  aiCustomPrompt?: string;
  customSubjectProctors?: Record<string, string[]>; // Alokasi eksak pengawas per mapel & ruang [P1, P2, P3, ...]
  customRoomNumbers?: number[]; // Nomor ruangan ujian yang terdeteksi dari matriks alokasi (misal [6] untuk SMA Ruang 6)
  skipProctorAssignment?: boolean; // Jika prompt AI tidak menyebutkan guru/pengawas, roster pengawas tidak dibuat
  existingCrossLevelProctors?: ExamProctorItem[]; // Jadwal pengawas dari jenjang lain (misal SMA Ruang 6 saat susun SMP) agar 100% bebas bentrok
  isCustomSchedule?: boolean; // Menandakan jadwal dikustomisasi via AI prompt atau konfigurasi kustom (anti-overwrite)
}

export interface ExamScheduleSummary {
  totalDays: number;
  totalSessions: number;
  totalClasses: number;
  totalSubjects: number;
  totalProctorsAssigned: number;
  averageSessionsPerTeacher: number;
  aiOptimizationNote?: string;
}

export interface ExamProctorSwapHistoryItem {
  id: string;
  swappedAt: string;
  adminName: string;
  type: 'SWAP_SLOTS' | 'REASSIGN' | 'SWAP_SUBJECTS' | 'REPLACE_SUBJECT';
  reason?: string;
  slotA: {
    id: string;
    dayName: string;
    date: string;
    sessionNumber: number;
    roomName: string;
    className: string;
    subject: string;
    previousProctorId: string;
    previousProctorName: string;
    newProctorId: string;
    newProctorName: string;
  };
  slotB?: {
    id: string;
    dayName: string;
    date: string;
    sessionNumber: number;
    roomName: string;
    className: string;
    subject: string;
    previousProctorId: string;
    previousProctorName: string;
    newProctorId: string;
    newProctorName: string;
  };
}

export interface ExamOfficeSupervisorItem {
  dayName: string; // e.g., 'Senin'
  date?: string; // YYYY-MM-DD opsional agar cocok dengan tanggal pelaksanaan
  supervisorName: string; // e.g., 'Bu Mira' atau 'Bu Mira dan Bu Septi'
}

export interface ExamScheduleData {
  id: string;
  educationLevel?: EducationLevel; // 'SMP' | 'SMA'
  config: ExamScheduleFormConfig;
  subjectSchedules: ExamSubjectScheduleItem[];
  proctorSchedules: ExamProctorItem[];
  officeSupervisors?: ExamOfficeSupervisorItem[]; // Jadwal Ngawas di Kantor (opsional)
  summary: ExamScheduleSummary;
  swapHistory?: ExamProctorSwapHistoryItem[];
  isCustomSchedule?: boolean;
  isPublished?: boolean; // Status resmi diterbitkan ke guru
  publishedAt?: string;  // Waktu publikasi
  createdAt: string;
  updatedAt: string;
}

export interface SmartSwapCandidate {
  slot: ExamProctorItem;
  matchScore: number;
  isZeroConflict: boolean;
  targetDayName: string;
  isOwnSubjectForA: boolean;
  isOwnSubjectForB: boolean;
  reason: string;
}

export interface SmartReassignCandidate {
  teacherId: string;
  teacherName: string;
  npp?: string;
  teachingSubject?: string;
  isAvailable: boolean;
  currentDutyCount: number;
  isOwnSubject: boolean;
  reason: string;
}

export interface ExamPeriodSettings {
  isEnabled: boolean; // Manual master switch (true = aktif di beranda, false = nonaktif / selesai)
  autoDeactivateEnabled: boolean; // Otomatis nonaktifkan jika waktu berakhir ujian telah lewat
  endDate: string; // YYYY-MM-DD tanggal selesai pelaksanaan ujian
  endTime: string; // HH:mm batas jam selesai ujian (misal "17:00")
  examTitle?: string; // Judul asesmen (misal "Asesmen Sumatif Tengah Semester - ASTS")
  academicYear: string; // Tahun ajaran terkait (misal "2026/2027")
  hideCommitteeBanner?: boolean; // Sembunyikan banner tugas kepanitiaan di beranda (default true jika usai)
  hideExamDutiesCard?: boolean; // Sembunyikan kartu jadwal mengawas guru di beranda (default true jika usai)
  hideAdministrationModules?: boolean; // Sembunyikan modul kategori ujian di administrasi jika usai (default true)
  updatedAt: string;
  updatedBy?: string;
}

export interface ExamPeriodStatus {
  isActive: boolean; // Apakah bagian ujian dan kepanitiaan saat ini aktif ditampilkan
  isExpiredByTime: boolean; // Apakah waktu sekarang sudah melewati batas tanggal & jam selesai
  isManuallyDisabled: boolean; // Apakah dinonaktifkan secara manual via saklar toggle
  statusLabel: 'AKTIF' | 'TELAH_USAI_WAKTU' | 'NONAKTIF_MANUAL';
  remainingText?: string; // Keterangan waktu (misal: "Aktif s/d 15 Okt 2026 17:00" atau "Ujian telah usai")
  expiryFormatted?: string; // Tanggal & jam format Indonesia
}

