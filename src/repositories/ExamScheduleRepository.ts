import * as XLSX from 'xlsx';
import type {
  ExamScheduleData,
  ExamSubjectScheduleItem,
  ExamProctorItem,
  ExamOfficeSupervisorItem,
} from '../types/exam-schedule.types';
import { useSettingsStore } from '../store/useSettingsStore';
import { logger } from '../utils/logger.utils';
import { ProviderFactory } from '../providers/provider-factory';
import {
  CANONICAL_ASAS_OFFICE_SUPERVISORS_FALLBACK,
  resolveCanonicalProctorCodeStr,
} from '../constants/exam-proctor-codes';
import { resolveSchoolLevel } from '../utils/class.utils';

export const EXAM_SCHEDULE_STORAGE_PREFIX = 'smart_absensi_exam_schedule_';
export const EXAM_SCHEDULE_UPDATED_EVENT = 'smart_absensi_exam_schedule_updated';
export const EXAM_SCHEDULE_PUBLISHED_EVENT = 'smart_absensi_exam_schedule_published';

export interface CanonicalSmaSlot {
  dayName: string;
  dayIndex: number;
  date: string;
  sessionNumber: number;
  subject: string;
  startTime: string;
  endTime: string;
  roomName: string;
  className: string;
  proctorId: string;
  proctorName: string;
  proctorCode: string;
}

export interface CanonicalSmpSlot {
  dayIndex: number;
  date: string;
  dayName: string;
  sessionNumber: number;
  subject: string;
  startTime: string;
  endTime: string;
  roomName: string;
  className: string;
  proctorId: string;
  proctorName: string;
  proctorCode: string;
}

export interface CrossLevelConflictItem {
  dayName: string;
  date: string;
  sessionNumber: number;
  timeRange: string;
  teacherId: string;
  teacherName: string;
  smpDuty: {
    roomName: string;
    className: string;
    subject: string;
    proctorCode: string;
  };
  smaDuty: {
    roomName: string;
    className: string;
    subject: string;
    proctorCode: string;
  };
  availableReplacementTeachers: Array<{
    userId: string;
    fullName: string;
    smpCode?: string;
  }>;
}

export const CANONICAL_SMA_SLOTS: CanonicalSmaSlot[] = [
  // ── SENIN, 28 SEPTEMBER 2026 ──────────────────────────────────────────────
  // Sesi 1 (07:30 - 09:00): PAI -> Pengawas 04 (Nurul Farhiya, S.Pd., G.r)
  { dayIndex: 0, date: '2026-09-28', dayName: 'Senin', sessionNumber: 1, subject: 'PAI', startTime: '07:30', endTime: '09:00', roomName: 'Ruang 06', className: '10, 11, 12', proctorId: 'usr_guru_006', proctorName: 'Nurul Farhiya, S.Pd., G.r', proctorCode: '04' },
  // Sesi 2 (09:30 - 11:00): Biologi -> Pengawas 05 (Qodiatul Asrof Ramadhoni, S.E., G.r)
  { dayIndex: 0, date: '2026-09-28', dayName: 'Senin', sessionNumber: 2, subject: 'Biologi', startTime: '09:30', endTime: '11:00', roomName: 'Ruang 06', className: '10, 11, 12', proctorId: 'usr_op_002', proctorName: 'Qodiatul Asrof Ramadhoni, S.E., G.r', proctorCode: '05' },

  // ── SELASA, 29 SEPTEMBER 2026 ─────────────────────────────────────────────
  // Sesi 1 (07:30 - 09:00): Matematika -> Pengawas 05 (Qodiatul Asrof Ramadhoni, S.E., G.r)
  { dayIndex: 1, date: '2026-09-29', dayName: 'Selasa', sessionNumber: 1, subject: 'Matematika', startTime: '07:30', endTime: '09:00', roomName: 'Ruang 06', className: '10, 11, 12', proctorId: 'usr_op_002', proctorName: 'Qodiatul Asrof Ramadhoni, S.E., G.r', proctorCode: '05' },
  // Sesi 2 (09:30 - 11:00): Pendidikan Pancasila -> Pengawas 01 (Dafa Maulana, S.Pd)
  { dayIndex: 1, date: '2026-09-29', dayName: 'Selasa', sessionNumber: 2, subject: 'Pendidikan Pancasila', startTime: '09:30', endTime: '11:00', roomName: 'Ruang 06', className: '10, 11, 12', proctorId: 'usr_admin_001', proctorName: 'Dafa Maulana, S.Pd', proctorCode: '01' },

  // ── RABU, 30 SEPTEMBER 2026 ───────────────────────────────────────────────
  // Sesi 1 (07:30 - 09:00): B. Indonesia -> Pengawas 05 (Qodiatul Asrof Ramadhoni, S.E., G.r)
  { dayIndex: 2, date: '2026-09-30', dayName: 'Rabu', sessionNumber: 1, subject: 'B. Indonesia', startTime: '07:30', endTime: '09:00', roomName: 'Ruang 06', className: '10, 11, 12', proctorId: 'usr_op_002', proctorName: 'Qodiatul Asrof Ramadhoni, S.E., G.r', proctorCode: '05' },
  // Sesi 2 (09:30 - 11:00): Akuntansi -> Pengawas 02 (Mawar Andinia, S.Pd., G.r)
  { dayIndex: 2, date: '2026-09-30', dayName: 'Rabu', sessionNumber: 2, subject: 'Akuntansi', startTime: '09:30', endTime: '11:00', roomName: 'Ruang 06', className: '10, 11, 12', proctorId: 'usr_guru_010', proctorName: 'Mawar Andinia, S.Pd., G.r', proctorCode: '02' },
  // Sesi 3 (11:15 - 12:45): B. Arab -> Pengawas 06 (Ridho Maulana Al Farizi)
  { dayIndex: 2, date: '2026-09-30', dayName: 'Rabu', sessionNumber: 3, subject: 'B. Arab', startTime: '11:15', endTime: '12:45', roomName: 'Ruang 06', className: '10, 11, 12', proctorId: 'usr_1786512137742', proctorName: 'Ridho Maulana Al Farizi', proctorCode: '06' },

  // ── KAMIS, 1 OKTOBER 2026 ─────────────────────────────────────────────────
  // Sesi 1 (07:30 - 09:00): B. Inggris -> Pengawas 06 (Ridho Maulana Al Farizi)
  { dayIndex: 3, date: '2026-10-01', dayName: 'Kamis', sessionNumber: 1, subject: 'B. Inggris', startTime: '07:30', endTime: '09:00', roomName: 'Ruang 06', className: '10, 11, 12', proctorId: 'usr_1786512137742', proctorName: 'Ridho Maulana Al Farizi', proctorCode: '06' },
  // Sesi 2 (09:30 - 11:00): Ekonomi -> Pengawas 03 (Muhammad Iqbal Gustiawan, S.Pd., G.r)
  { dayIndex: 3, date: '2026-10-01', dayName: 'Kamis', sessionNumber: 2, subject: 'Ekonomi', startTime: '09:30', endTime: '11:00', roomName: 'Ruang 06', className: '10, 11, 12', proctorId: 'usr_guru_002', proctorName: 'Muhammad Iqbal Gustiawan, S.Pd., G.r', proctorCode: '03' },
  // Sesi 3 (11:15 - 12:45): Informatika -> Pengawas 04 (Nurul Farhiya, S.Pd., G.r)
  { dayIndex: 3, date: '2026-10-01', dayName: 'Kamis', sessionNumber: 3, subject: 'Informatika', startTime: '11:15', endTime: '12:45', roomName: 'Ruang 06', className: '10, 11, 12', proctorId: 'usr_guru_006', proctorName: 'Nurul Farhiya, S.Pd., G.r', proctorCode: '04' },

  // ── JUM'AT, 2 OKTOBER 2026 ────────────────────────────────────────────────
  // Sesi 1 (07:15 - 08:45): Hadits -> Pengawas 03 (Muhammad Iqbal Gustiawan, S.Pd., G.r)
  { dayIndex: 4, date: '2026-10-02', dayName: 'Jumat', sessionNumber: 1, subject: 'Hadits', startTime: '07:15', endTime: '08:45', roomName: 'Ruang 06', className: '10, 11, 12', proctorId: 'usr_guru_002', proctorName: 'Muhammad Iqbal Gustiawan, S.Pd., G.r', proctorCode: '03' },
  // Sesi 2 (09:00 - 10:30): BTQ -> Pengawas 06 (Ridho Maulana Al Farizi)
  { dayIndex: 4, date: '2026-10-02', dayName: 'Jumat', sessionNumber: 2, subject: 'BTQ', startTime: '09:00', endTime: '10:30', roomName: 'Ruang 06', className: '10, 11, 12', proctorId: 'usr_1786512137742', proctorName: 'Ridho Maulana Al Farizi', proctorCode: '06' },
];

/**
 * Matriks Pengawas Resmi ASTS Ganjil SMP Terpadu Al-Ittihadiyah (Ruang 1 s.d. Ruang 5)
 * Sesuai dokumen resmi fisik jadwal pengawas di papan sekolah:
 * 01: Adi Prasetyo, S.Pd., G.r
 * 02: Dafa Maulana, S.Pd
 * 03: Fitri Ani Rahayu, S.Mat
 * 04: M. Iqbal Gustiawan, S.Pd., G.r.
 * 05: Mawar Andinia, S.Pd., G.r
 * 06: Mira Nurdianti, S.Pd
 * 07: Nurul Farhiya, S.Pd., G.r
 * 08: Qodiatul Asrof Ramadhoni, S.E., G.r
 * 09: Ridho Maulana Al Farizi
 * 10: Septi Nur Aeni, S.E
 * 11: Widianingsih, S.I., G.r
 */
export const CANONICAL_SMP_SLOTS: CanonicalSmpSlot[] = [
  // ── SENIN, 28 SEPTEMBER 2026 ──────────────────────────────────────────────
  // Sesi 1 (08:00 - 09:30): PAI
  { dayIndex: 0, date: '2026-09-28', dayName: 'Senin', sessionNumber: 1, subject: 'PAI', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_admin_001', proctorName: 'Dafa Maulana, S.Pd', proctorCode: '02' },
  { dayIndex: 0, date: '2026-09-28', dayName: 'Senin', sessionNumber: 1, subject: 'PAI', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_op_002', proctorName: 'Qodiatul Asrof Ramadhoni, S.E., G.r', proctorCode: '08' },
  { dayIndex: 0, date: '2026-09-28', dayName: 'Senin', sessionNumber: 1, subject: 'PAI', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_guru_009', proctorName: 'Widianingsih, S.I., G.r', proctorCode: '11' },
  { dayIndex: 0, date: '2026-09-28', dayName: 'Senin', sessionNumber: 1, subject: 'PAI', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_guru_003', proctorName: 'Adi Prasetyo, S.Pd., G.r', proctorCode: '01' },
  { dayIndex: 0, date: '2026-09-28', dayName: 'Senin', sessionNumber: 1, subject: 'PAI', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 5', className: '9A, 9B', proctorId: 'usr_guru_002', proctorName: 'M. Iqbal Gustiawan, S.Pd., G.r.', proctorCode: '04' },

  // Sesi 2 (10:00 - 11:00): IPA
  { dayIndex: 0, date: '2026-09-28', dayName: 'Senin', sessionNumber: 2, subject: 'IPA', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_009', proctorName: 'Widianingsih, S.I., G.r', proctorCode: '11' },
  { dayIndex: 0, date: '2026-09-28', dayName: 'Senin', sessionNumber: 2, subject: 'IPA', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_006', proctorName: 'Nurul Farhiya, S.Pd., G.r', proctorCode: '07' },
  { dayIndex: 0, date: '2026-09-28', dayName: 'Senin', sessionNumber: 2, subject: 'IPA', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_1786512137742', proctorName: 'Ridho Maulana Al Farizi', proctorCode: '09' },
  { dayIndex: 0, date: '2026-09-28', dayName: 'Senin', sessionNumber: 2, subject: 'IPA', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_op_002', proctorName: 'Qodiatul Asrof Ramadhoni, S.E., G.r', proctorCode: '08' },
  { dayIndex: 0, date: '2026-09-28', dayName: 'Senin', sessionNumber: 2, subject: 'IPA', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 5', className: '9A, 9B', proctorId: 'usr_guru_003', proctorName: 'Adi Prasetyo, S.Pd., G.r', proctorCode: '01' },

  // ── SELASA, 29 SEPTEMBER 2026 ─────────────────────────────────────────────
  // Sesi 1 (08:00 - 09:30): MTK
  { dayIndex: 1, date: '2026-09-29', dayName: 'Selasa', sessionNumber: 1, subject: 'MTK', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_006', proctorName: 'Nurul Farhiya, S.Pd., G.r', proctorCode: '07' },
  { dayIndex: 1, date: '2026-09-29', dayName: 'Selasa', sessionNumber: 1, subject: 'MTK', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_005', proctorName: 'Fitri Ani Rahayu, S.Mat', proctorCode: '03' },
  { dayIndex: 1, date: '2026-09-29', dayName: 'Selasa', sessionNumber: 1, subject: 'MTK', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_guru_002', proctorName: 'M. Iqbal Gustiawan, S.Pd., G.r.', proctorCode: '04' },
  { dayIndex: 1, date: '2026-09-29', dayName: 'Selasa', sessionNumber: 1, subject: 'MTK', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_guru_004', proctorName: 'Mira Nurdianti, S.Pd', proctorCode: '06' },
  { dayIndex: 1, date: '2026-09-29', dayName: 'Selasa', sessionNumber: 1, subject: 'MTK', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 5', className: '9A, 9B', proctorId: 'usr_guru_003', proctorName: 'Adi Prasetyo, S.Pd., G.r', proctorCode: '01' },

  // Sesi 2 (10:00 - 11:00): PP
  { dayIndex: 1, date: '2026-09-29', dayName: 'Selasa', sessionNumber: 2, subject: 'PP', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_009', proctorName: 'Widianingsih, S.I., G.r', proctorCode: '11' },
  { dayIndex: 1, date: '2026-09-29', dayName: 'Selasa', sessionNumber: 2, subject: 'PP', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_1786512137742', proctorName: 'Ridho Maulana Al Farizi', proctorCode: '09' },
  { dayIndex: 1, date: '2026-09-29', dayName: 'Selasa', sessionNumber: 2, subject: 'PP', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_guru_007', proctorName: 'Septi Nur Aeni, S.E', proctorCode: '10' },
  { dayIndex: 1, date: '2026-09-29', dayName: 'Selasa', sessionNumber: 2, subject: 'PP', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_guru_005', proctorName: 'Fitri Ani Rahayu, S.Mat', proctorCode: '03' },
  { dayIndex: 1, date: '2026-09-29', dayName: 'Selasa', sessionNumber: 2, subject: 'PP', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 5', className: '9A, 9B', proctorId: 'usr_guru_006', proctorName: 'Nurul Farhiya, S.Pd., G.r', proctorCode: '07' },

  // ── RABU, 30 SEPTEMBER 2026 ───────────────────────────────────────────────
  // Sesi 1 (08:00 - 09:30): B. Indonesia
  { dayIndex: 2, date: '2026-09-30', dayName: 'Rabu', sessionNumber: 1, subject: 'B. Indonesia', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_002', proctorName: 'M. Iqbal Gustiawan, S.Pd., G.r.', proctorCode: '04' },
  { dayIndex: 2, date: '2026-09-30', dayName: 'Rabu', sessionNumber: 1, subject: 'B. Indonesia', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_admin_001', proctorName: 'Dafa Maulana, S.Pd', proctorCode: '02' },
  { dayIndex: 2, date: '2026-09-30', dayName: 'Rabu', sessionNumber: 1, subject: 'B. Indonesia', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_guru_005', proctorName: 'Fitri Ani Rahayu, S.Mat', proctorCode: '03' },
  { dayIndex: 2, date: '2026-09-30', dayName: 'Rabu', sessionNumber: 1, subject: 'B. Indonesia', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_guru_010', proctorName: 'Mawar Andinia, S.Pd., G.r', proctorCode: '05' },
  { dayIndex: 2, date: '2026-09-30', dayName: 'Rabu', sessionNumber: 1, subject: 'B. Indonesia', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 5', className: '9A, 9B', proctorId: 'usr_guru_003', proctorName: 'Adi Prasetyo, S.Pd., G.r', proctorCode: '01' },

  // Sesi 2 (10:00 - 11:00): IPS
  { dayIndex: 2, date: '2026-09-30', dayName: 'Rabu', sessionNumber: 2, subject: 'IPS', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_1786512137742', proctorName: 'Ridho Maulana Al Farizi', proctorCode: '09' },
  { dayIndex: 2, date: '2026-09-30', dayName: 'Rabu', sessionNumber: 2, subject: 'IPS', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_007', proctorName: 'Septi Nur Aeni, S.E', proctorCode: '10' },
  { dayIndex: 2, date: '2026-09-30', dayName: 'Rabu', sessionNumber: 2, subject: 'IPS', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_guru_009', proctorName: 'Widianingsih, S.I., G.r', proctorCode: '11' },
  { dayIndex: 2, date: '2026-09-30', dayName: 'Rabu', sessionNumber: 2, subject: 'IPS', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_guru_003', proctorName: 'Adi Prasetyo, S.Pd., G.r', proctorCode: '01' },
  { dayIndex: 2, date: '2026-09-30', dayName: 'Rabu', sessionNumber: 2, subject: 'IPS', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 5', className: '9A, 9B', proctorId: 'usr_guru_005', proctorName: 'Fitri Ani Rahayu, S.Mat', proctorCode: '03' },

  // Sesi 3 (11:00 - 12:00): B. Arab
  { dayIndex: 2, date: '2026-09-30', dayName: 'Rabu', sessionNumber: 3, subject: 'B. Arab', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_op_002', proctorName: 'Qodiatul Asrof Ramadhoni, S.E., G.r', proctorCode: '08' },
  { dayIndex: 2, date: '2026-09-30', dayName: 'Rabu', sessionNumber: 3, subject: 'B. Arab', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_009', proctorName: 'Widianingsih, S.I., G.r', proctorCode: '11' },
  { dayIndex: 2, date: '2026-09-30', dayName: 'Rabu', sessionNumber: 3, subject: 'B. Arab', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_guru_007', proctorName: 'Septi Nur Aeni, S.E', proctorCode: '10' },
  { dayIndex: 2, date: '2026-09-30', dayName: 'Rabu', sessionNumber: 3, subject: 'B. Arab', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_guru_002', proctorName: 'M. Iqbal Gustiawan, S.Pd., G.r.', proctorCode: '04' },
  { dayIndex: 2, date: '2026-09-30', dayName: 'Rabu', sessionNumber: 3, subject: 'B. Arab', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 5', className: '9A, 9B', proctorId: 'usr_guru_003', proctorName: 'Adi Prasetyo, S.Pd., G.r', proctorCode: '01' },

  // ── KAMIS, 1 OKTOBER 2026 ─────────────────────────────────────────────────
  // Sesi 1 (08:00 - 09:30): B. Inggris
  { dayIndex: 3, date: '2026-10-01', dayName: 'Kamis', sessionNumber: 1, subject: 'B. Inggris', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_006', proctorName: 'Nurul Farhiya, S.Pd., G.r', proctorCode: '07' },
  { dayIndex: 3, date: '2026-10-01', dayName: 'Kamis', sessionNumber: 1, subject: 'B. Inggris', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_009', proctorName: 'Widianingsih, S.I., G.r', proctorCode: '11' },
  { dayIndex: 3, date: '2026-10-01', dayName: 'Kamis', sessionNumber: 1, subject: 'B. Inggris', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_guru_005', proctorName: 'Fitri Ani Rahayu, S.Mat', proctorCode: '03' },
  { dayIndex: 3, date: '2026-10-01', dayName: 'Kamis', sessionNumber: 1, subject: 'B. Inggris', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_guru_004', proctorName: 'Mira Nurdianti, S.Pd', proctorCode: '06' },
  { dayIndex: 3, date: '2026-10-01', dayName: 'Kamis', sessionNumber: 1, subject: 'B. Inggris', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 5', className: '9A, 9B', proctorId: 'usr_guru_003', proctorName: 'Adi Prasetyo, S.Pd., G.r', proctorCode: '01' },

  // Sesi 2 (10:00 - 11:00): SBPK
  { dayIndex: 3, date: '2026-10-01', dayName: 'Kamis', sessionNumber: 2, subject: 'SBPK', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_005', proctorName: 'Fitri Ani Rahayu, S.Mat', proctorCode: '03' },
  { dayIndex: 3, date: '2026-10-01', dayName: 'Kamis', sessionNumber: 2, subject: 'SBPK', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_010', proctorName: 'Mawar Andinia, S.Pd., G.r', proctorCode: '05' },
  { dayIndex: 3, date: '2026-10-01', dayName: 'Kamis', sessionNumber: 2, subject: 'SBPK', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_op_002', proctorName: 'Qodiatul Asrof Ramadhoni, S.E., G.r', proctorCode: '08' },
  { dayIndex: 3, date: '2026-10-01', dayName: 'Kamis', sessionNumber: 2, subject: 'SBPK', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_guru_003', proctorName: 'Adi Prasetyo, S.Pd., G.r', proctorCode: '01' },
  { dayIndex: 3, date: '2026-10-01', dayName: 'Kamis', sessionNumber: 2, subject: 'SBPK', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 5', className: '9A, 9B', proctorId: 'usr_guru_009', proctorName: 'Widianingsih, S.I., G.r', proctorCode: '11' },

  // Sesi 3 (11:00 - 12:00): Informatika
  { dayIndex: 3, date: '2026-10-01', dayName: 'Kamis', sessionNumber: 3, subject: 'Informatika', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_op_002', proctorName: 'Qodiatul Asrof Ramadhoni, S.E., G.r', proctorCode: '08' },
  { dayIndex: 3, date: '2026-10-01', dayName: 'Kamis', sessionNumber: 3, subject: 'Informatika', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_007', proctorName: 'Septi Nur Aeni, S.E', proctorCode: '10' },
  { dayIndex: 3, date: '2026-10-01', dayName: 'Kamis', sessionNumber: 3, subject: 'Informatika', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_admin_001', proctorName: 'Dafa Maulana, S.Pd', proctorCode: '02' },
  { dayIndex: 3, date: '2026-10-01', dayName: 'Kamis', sessionNumber: 3, subject: 'Informatika', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_guru_005', proctorName: 'Fitri Ani Rahayu, S.Mat', proctorCode: '03' },
  { dayIndex: 3, date: '2026-10-01', dayName: 'Kamis', sessionNumber: 3, subject: 'Informatika', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 5', className: '9A, 9B', proctorId: 'usr_guru_002', proctorName: 'M. Iqbal Gustiawan, S.Pd., G.r.', proctorCode: '04' },

  // ── JUM'AT, 2 OKTOBER 2026 ────────────────────────────────────────────────
  // Sesi 1 (08:00 - 09:30): Hadits
  { dayIndex: 4, date: '2026-10-02', dayName: 'Jumat', sessionNumber: 1, subject: 'Hadits', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_009', proctorName: 'Widianingsih, S.I., G.r', proctorCode: '11' },
  { dayIndex: 4, date: '2026-10-02', dayName: 'Jumat', sessionNumber: 1, subject: 'Hadits', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_010', proctorName: 'Mawar Andinia, S.Pd., G.r', proctorCode: '05' },
  { dayIndex: 4, date: '2026-10-02', dayName: 'Jumat', sessionNumber: 1, subject: 'Hadits', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_1786512137742', proctorName: 'Ridho Maulana Al Farizi', proctorCode: '09' },
  { dayIndex: 4, date: '2026-10-02', dayName: 'Jumat', sessionNumber: 1, subject: 'Hadits', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_guru_006', proctorName: 'Nurul Farhiya, S.Pd., G.r', proctorCode: '07' },
  { dayIndex: 4, date: '2026-10-02', dayName: 'Jumat', sessionNumber: 1, subject: 'Hadits', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 5', className: '9A, 9B', proctorId: 'usr_guru_004', proctorName: 'Mira Nurdianti, S.Pd', proctorCode: '06' },

  // Sesi 2 (10:00 - 11:00): BTQ
  { dayIndex: 4, date: '2026-10-02', dayName: 'Jumat', sessionNumber: 2, subject: 'BTQ', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_006', proctorName: 'Nurul Farhiya, S.Pd., G.r', proctorCode: '07' },
  { dayIndex: 4, date: '2026-10-02', dayName: 'Jumat', sessionNumber: 2, subject: 'BTQ', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_004', proctorName: 'Mira Nurdianti, S.Pd', proctorCode: '06' },
  { dayIndex: 4, date: '2026-10-02', dayName: 'Jumat', sessionNumber: 2, subject: 'BTQ', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_op_002', proctorName: 'Qodiatul Asrof Ramadhoni, S.E., G.r', proctorCode: '08' },
  { dayIndex: 4, date: '2026-10-02', dayName: 'Jumat', sessionNumber: 2, subject: 'BTQ', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_guru_005', proctorName: 'Fitri Ani Rahayu, S.Mat', proctorCode: '03' },
  { dayIndex: 4, date: '2026-10-02', dayName: 'Jumat', sessionNumber: 2, subject: 'BTQ', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 5', className: '9A, 9B', proctorId: 'usr_guru_010', proctorName: 'Mawar Andinia, S.Pd., G.r', proctorCode: '05' },
];

/**
 * Matriks Pengawas Resmi ASAS Ganjil 2026/2027 (Ruang 1 s.d. Ruang 7)
 * Sumber Berkas: JADWAL NGAWAS ASAS.xlsx (Senin-Jumat, 07 - 11 Desember 2026)
 * Total: 84 slot pengawas terbagi ke dalam 12 sesi ujian (Bebas Bentrok 100%).
 */
export const CANONICAL_ASAS_OFFICE_SUPERVISORS: ExamOfficeSupervisorItem[] =
  CANONICAL_ASAS_OFFICE_SUPERVISORS_FALLBACK.map((item) => ({ ...item }));

export const CANONICAL_ASAS_SLOTS: CanonicalSmpSlot[] = [
  // ── SENIN, 2026-12-07 ──
  // Sesi 1 (08:00 - 09:30): PAI & BP
  { dayIndex: 0, date: '2026-12-07', dayName: 'Senin', sessionNumber: 1, subject: 'PAI & BP', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_1786512137742', proctorName: 'Ridho Maulana Al Farizi', proctorCode: '13' },
  { dayIndex: 0, date: '2026-12-07', dayName: 'Senin', sessionNumber: 1, subject: 'PAI & BP', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_002', proctorName: 'M. Iqbal Gustiawan, S.Pd., G.r.', proctorCode: '07' },
  { dayIndex: 0, date: '2026-12-07', dayName: 'Senin', sessionNumber: 1, subject: 'PAI & BP', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_guru_005', proctorName: 'Fitri Ani Rahayu, S.Mat', proctorCode: '04' },
  { dayIndex: 0, date: '2026-12-07', dayName: 'Senin', sessionNumber: 1, subject: 'PAI & BP', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_guru_009', proctorName: 'Widianingsih, S.Si., G.r', proctorCode: '10' },
  { dayIndex: 0, date: '2026-12-07', dayName: 'Senin', sessionNumber: 1, subject: 'PAI & BP', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 5', className: '9A', proctorId: 'usr_guru_007', proctorName: 'Septi Nur Aeni, S.E', proctorCode: '09' },
  { dayIndex: 0, date: '2026-12-07', dayName: 'Senin', sessionNumber: 1, subject: 'PAI & BP', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 6', className: '9B', proctorId: 'usr_guru_006', proctorName: 'Nurul Farhiya, S.Pd., G.r', proctorCode: '03' },
  { dayIndex: 0, date: '2026-12-07', dayName: 'Senin', sessionNumber: 1, subject: 'PAI & BP', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 7', className: 'Ruang 7', proctorId: 'usr_op_002', proctorName: 'Qodiatul Asrof Ramadhoni, S.E., G.r', proctorCode: '02' },
  // ── SENIN, 2026-12-07 ──
  // Sesi 2 (10:00 - 11:30): IPA
  { dayIndex: 0, date: '2026-12-07', dayName: 'Senin', sessionNumber: 2, subject: 'IPA', startTime: '10:00', endTime: '11:30', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_010', proctorName: 'Mawar Andinia, S.Pd., G.r', proctorCode: '12' },
  { dayIndex: 0, date: '2026-12-07', dayName: 'Senin', sessionNumber: 2, subject: 'IPA', startTime: '10:00', endTime: '11:30', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_005', proctorName: 'Fitri Ani Rahayu, S.Mat', proctorCode: '04' },
  { dayIndex: 0, date: '2026-12-07', dayName: 'Senin', sessionNumber: 2, subject: 'IPA', startTime: '10:00', endTime: '11:30', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_guru_007', proctorName: 'Septi Nur Aeni, S.E', proctorCode: '09' },
  { dayIndex: 0, date: '2026-12-07', dayName: 'Senin', sessionNumber: 2, subject: 'IPA', startTime: '10:00', endTime: '11:30', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_op_002', proctorName: 'Qodiatul Asrof Ramadhoni, S.E., G.r', proctorCode: '02' },
  { dayIndex: 0, date: '2026-12-07', dayName: 'Senin', sessionNumber: 2, subject: 'IPA', startTime: '10:00', endTime: '11:30', roomName: 'Ruang 5', className: '9A', proctorId: 'usr_guru_006', proctorName: 'Nurul Farhiya, S.Pd., G.r', proctorCode: '03' },
  { dayIndex: 0, date: '2026-12-07', dayName: 'Senin', sessionNumber: 2, subject: 'IPA', startTime: '10:00', endTime: '11:30', roomName: 'Ruang 6', className: '9B', proctorId: 'usr_1786512137742', proctorName: 'Ridho Maulana Al Farizi', proctorCode: '13' },
  { dayIndex: 0, date: '2026-12-07', dayName: 'Senin', sessionNumber: 2, subject: 'IPA', startTime: '10:00', endTime: '11:30', roomName: 'Ruang 7', className: 'Ruang 7', proctorId: 'usr_guru_009', proctorName: 'Widianingsih, S.Si., G.r', proctorCode: '10' },
  // ── SELASA, 2026-12-08 ──
  // Sesi 1 (08:00 - 09:30): Matematika
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 1, subject: 'Matematika', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_004', proctorName: 'Mira Nurdianti, S.Pd', proctorCode: '06' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 1, subject: 'Matematika', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_007', proctorName: 'Septi Nur Aeni, S.E', proctorCode: '09' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 1, subject: 'Matematika', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_op_002', proctorName: 'Qodiatul Asrof Ramadhoni, S.E., G.r', proctorCode: '02' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 1, subject: 'Matematika', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_admin_001', proctorName: 'Dafa Maulana, S.Pd', proctorCode: '11' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 1, subject: 'Matematika', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 5', className: '9A', proctorId: 'usr_guru_009', proctorName: 'Widianingsih, S.Si., G.r', proctorCode: '10' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 1, subject: 'Matematika', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 6', className: '9B', proctorId: 'usr_guru_003', proctorName: 'Adi Prasetyo, S.Pd., G.r', proctorCode: '08' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 1, subject: 'Matematika', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 7', className: 'Ruang 7', proctorId: 'usr_guru_006', proctorName: 'Nurul Farhiya, S.Pd., G.r', proctorCode: '03' },
  // ── SELASA, 2026-12-08 ──
  // Sesi 2 (10:00 - 11:00): Pendidikan Pancasila
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 2, subject: 'Pendidikan Pancasila', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_003', proctorName: 'Adi Prasetyo, S.Pd., G.r', proctorCode: '08' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 2, subject: 'Pendidikan Pancasila', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_008', proctorName: 'Windiani, S.E., G.r', proctorCode: '05' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 2, subject: 'Pendidikan Pancasila', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_guru_009', proctorName: 'Widianingsih, S.Si., G.r', proctorCode: '10' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 2, subject: 'Pendidikan Pancasila', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_op_002', proctorName: 'Qodiatul Asrof Ramadhoni, S.E., G.r', proctorCode: '02' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 2, subject: 'Pendidikan Pancasila', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 5', className: '9A', proctorId: 'usr_guru_004', proctorName: 'Mira Nurdianti, S.Pd', proctorCode: '06' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 2, subject: 'Pendidikan Pancasila', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 6', className: '9B', proctorId: 'usr_admin_001', proctorName: 'Dafa Maulana, S.Pd', proctorCode: '11' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 2, subject: 'Pendidikan Pancasila', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 7', className: 'Ruang 7', proctorId: 'usr_guru_005', proctorName: 'Fitri Ani Rahayu, S.Mat', proctorCode: '04' },
  // ── SELASA, 2026-12-08 ──
  // Sesi 3 (11:00 - 12:00): Bahasa Arab
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 3, subject: 'Bahasa Arab', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_003', proctorName: 'Adi Prasetyo, S.Pd., G.r', proctorCode: '08' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 3, subject: 'Bahasa Arab', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_008', proctorName: 'Windiani, S.E., G.r', proctorCode: '05' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 3, subject: 'Bahasa Arab', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_guru_009', proctorName: 'Widianingsih, S.Si., G.r', proctorCode: '10' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 3, subject: 'Bahasa Arab', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_op_002', proctorName: 'Qodiatul Asrof Ramadhoni, S.E., G.r', proctorCode: '02' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 3, subject: 'Bahasa Arab', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 5', className: '9A', proctorId: 'usr_guru_004', proctorName: 'Mira Nurdianti, S.Pd', proctorCode: '06' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 3, subject: 'Bahasa Arab', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 6', className: '9B', proctorId: 'usr_admin_001', proctorName: 'Dafa Maulana, S.Pd', proctorCode: '11' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 3, subject: 'Bahasa Arab', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 7', className: 'Ruang 7', proctorId: 'usr_guru_005', proctorName: 'Fitri Ani Rahayu, S.Mat', proctorCode: '04' },
  // ── RABU, 2026-12-09 ──
  // Sesi 1 (08:00 - 09:30): Bahasa Indonesia
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 1, subject: 'Bahasa Indonesia', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_007', proctorName: 'Septi Nur Aeni, S.E', proctorCode: '09' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 1, subject: 'Bahasa Indonesia', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_003', proctorName: 'Adi Prasetyo, S.Pd., G.r', proctorCode: '08' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 1, subject: 'Bahasa Indonesia', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_guru_005', proctorName: 'Fitri Ani Rahayu, S.Mat', proctorCode: '04' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 1, subject: 'Bahasa Indonesia', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_1786512137742', proctorName: 'Ridho Maulana Al Farizi', proctorCode: '13' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 1, subject: 'Bahasa Indonesia', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 5', className: '9A', proctorId: 'usr_guru_002', proctorName: 'M. Iqbal Gustiawan, S.Pd., G.r.', proctorCode: '07' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 1, subject: 'Bahasa Indonesia', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 6', className: '9B', proctorId: 'usr_guru_010', proctorName: 'Mawar Andinia, S.Pd., G.r', proctorCode: '12' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 1, subject: 'Bahasa Indonesia', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 7', className: 'Ruang 7', proctorId: 'usr_guru_009', proctorName: 'Widianingsih, S.Si., G.r', proctorCode: '10' },
  // ── RABU, 2026-12-09 ──
  // Sesi 2 (10:00 - 11:00): Akuntansi
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 2, subject: 'Akuntansi', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_008', proctorName: 'Windiani, S.E., G.r', proctorCode: '05' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 2, subject: 'Akuntansi', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_010', proctorName: 'Mawar Andinia, S.Pd., G.r', proctorCode: '12' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 2, subject: 'Akuntansi', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_1786512137742', proctorName: 'Ridho Maulana Al Farizi', proctorCode: '13' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 2, subject: 'Akuntansi', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_guru_002', proctorName: 'M. Iqbal Gustiawan, S.Pd., G.r.', proctorCode: '07' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 2, subject: 'Akuntansi', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 5', className: '9A', proctorId: 'usr_admin_001', proctorName: 'Dafa Maulana, S.Pd', proctorCode: '11' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 2, subject: 'Akuntansi', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 6', className: '9B', proctorId: 'usr_guru_003', proctorName: 'Adi Prasetyo, S.Pd., G.r', proctorCode: '08' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 2, subject: 'Akuntansi', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 7', className: 'Ruang 7', proctorId: 'usr_guru_004', proctorName: 'Mira Nurdianti, S.Pd', proctorCode: '06' },
  // ── RABU, 2026-12-09 ──
  // Sesi 3 (11:00 - 12:00): Ekonomi
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 3, subject: 'Ekonomi', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_008', proctorName: 'Windiani, S.E., G.r', proctorCode: '05' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 3, subject: 'Ekonomi', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_010', proctorName: 'Mawar Andinia, S.Pd., G.r', proctorCode: '12' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 3, subject: 'Ekonomi', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_1786512137742', proctorName: 'Ridho Maulana Al Farizi', proctorCode: '13' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 3, subject: 'Ekonomi', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_guru_002', proctorName: 'M. Iqbal Gustiawan, S.Pd., G.r.', proctorCode: '07' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 3, subject: 'Ekonomi', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 5', className: '9A', proctorId: 'usr_admin_001', proctorName: 'Dafa Maulana, S.Pd', proctorCode: '11' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 3, subject: 'Ekonomi', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 6', className: '9B', proctorId: 'usr_guru_003', proctorName: 'Adi Prasetyo, S.Pd., G.r', proctorCode: '08' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 3, subject: 'Ekonomi', startTime: '11:00', endTime: '12:00', roomName: 'Ruang 7', className: 'Ruang 7', proctorId: 'usr_guru_004', proctorName: 'Mira Nurdianti, S.Pd', proctorCode: '06' },
  // ── KAMIS, 2026-12-10 ──
  // Sesi 1 (08:00 - 09:30): Bahasa Inggris
  { dayIndex: 3, date: '2026-12-10', dayName: 'Kamis', sessionNumber: 1, subject: 'Bahasa Inggris', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_010', proctorName: 'Mawar Andinia, S.Pd., G.r', proctorCode: '12' },
  { dayIndex: 3, date: '2026-12-10', dayName: 'Kamis', sessionNumber: 1, subject: 'Bahasa Inggris', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_002', proctorName: 'M. Iqbal Gustiawan, S.Pd., G.r.', proctorCode: '07' },
  { dayIndex: 3, date: '2026-12-10', dayName: 'Kamis', sessionNumber: 1, subject: 'Bahasa Inggris', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_1786512137742', proctorName: 'Ridho Maulana Al Farizi', proctorCode: '13' },
  { dayIndex: 3, date: '2026-12-10', dayName: 'Kamis', sessionNumber: 1, subject: 'Bahasa Inggris', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_guru_007', proctorName: 'Septi Nur Aeni, S.E', proctorCode: '09' },
  { dayIndex: 3, date: '2026-12-10', dayName: 'Kamis', sessionNumber: 1, subject: 'Bahasa Inggris', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 5', className: '9A', proctorId: 'usr_guru_003', proctorName: 'Adi Prasetyo, S.Pd., G.r', proctorCode: '08' },
  { dayIndex: 3, date: '2026-12-10', dayName: 'Kamis', sessionNumber: 1, subject: 'Bahasa Inggris', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 6', className: '9B', proctorId: 'usr_guru_006', proctorName: 'Nurul Farhiya, S.Pd., G.r', proctorCode: '03' },
  { dayIndex: 3, date: '2026-12-10', dayName: 'Kamis', sessionNumber: 1, subject: 'Bahasa Inggris', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 7', className: 'Ruang 7', proctorId: 'usr_guru_008', proctorName: 'Windiani, S.E., G.r', proctorCode: '05' },
  // ── KAMIS, 2026-12-10 ──
  // Sesi 2 (10:00 - 11:00): Informatika
  { dayIndex: 3, date: '2026-12-10', dayName: 'Kamis', sessionNumber: 2, subject: 'Informatika', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_005', proctorName: 'Fitri Ani Rahayu, S.Mat', proctorCode: '04' },
  { dayIndex: 3, date: '2026-12-10', dayName: 'Kamis', sessionNumber: 2, subject: 'Informatika', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_007', proctorName: 'Septi Nur Aeni, S.E', proctorCode: '09' },
  { dayIndex: 3, date: '2026-12-10', dayName: 'Kamis', sessionNumber: 2, subject: 'Informatika', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_guru_004', proctorName: 'Mira Nurdianti, S.Pd', proctorCode: '06' },
  { dayIndex: 3, date: '2026-12-10', dayName: 'Kamis', sessionNumber: 2, subject: 'Informatika', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_guru_003', proctorName: 'Adi Prasetyo, S.Pd., G.r', proctorCode: '08' },
  { dayIndex: 3, date: '2026-12-10', dayName: 'Kamis', sessionNumber: 2, subject: 'Informatika', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 5', className: '9A', proctorId: 'usr_guru_006', proctorName: 'Nurul Farhiya, S.Pd., G.r', proctorCode: '03' },
  { dayIndex: 3, date: '2026-12-10', dayName: 'Kamis', sessionNumber: 2, subject: 'Informatika', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 6', className: '9B', proctorId: 'usr_1786512137742', proctorName: 'Ridho Maulana Al Farizi', proctorCode: '13' },
  { dayIndex: 3, date: '2026-12-10', dayName: 'Kamis', sessionNumber: 2, subject: 'Informatika', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 7', className: 'Ruang 7', proctorId: 'usr_guru_002', proctorName: 'M. Iqbal Gustiawan, S.Pd., G.r.', proctorCode: '07' },
  // ── JUMAT, 2026-12-11 ──
  // Sesi 1 (08:00 - 09:30): Hadits
  { dayIndex: 4, date: '2026-12-11', dayName: 'Jumat', sessionNumber: 1, subject: 'Hadits', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_006', proctorName: 'Nurul Farhiya, S.Pd., G.r', proctorCode: '03' },
  { dayIndex: 4, date: '2026-12-11', dayName: 'Jumat', sessionNumber: 1, subject: 'Hadits', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_005', proctorName: 'Fitri Ani Rahayu, S.Mat', proctorCode: '04' },
  { dayIndex: 4, date: '2026-12-11', dayName: 'Jumat', sessionNumber: 1, subject: 'Hadits', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_guru_008', proctorName: 'Windiani, S.E., G.r', proctorCode: '05' },
  { dayIndex: 4, date: '2026-12-11', dayName: 'Jumat', sessionNumber: 1, subject: 'Hadits', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_op_002', proctorName: 'Qodiatul Asrof Ramadhoni, S.E., G.r', proctorCode: '02' },
  { dayIndex: 4, date: '2026-12-11', dayName: 'Jumat', sessionNumber: 1, subject: 'Hadits', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 5', className: '9A', proctorId: 'usr_admin_001', proctorName: 'Dafa Maulana, S.Pd', proctorCode: '11' },
  { dayIndex: 4, date: '2026-12-11', dayName: 'Jumat', sessionNumber: 1, subject: 'Hadits', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 6', className: '9B', proctorId: 'usr_guru_010', proctorName: 'Mawar Andinia, S.Pd., G.r', proctorCode: '12' },
  { dayIndex: 4, date: '2026-12-11', dayName: 'Jumat', sessionNumber: 1, subject: 'Hadits', startTime: '08:00', endTime: '09:30', roomName: 'Ruang 7', className: 'Ruang 7', proctorId: 'usr_guru_009', proctorName: 'Widianingsih, S.Si., G.r', proctorCode: '10' },
  // ── JUMAT, 2026-12-11 ──
  // Sesi 2 (10:00 - 11:00): BK
  { dayIndex: 4, date: '2026-12-11', dayName: 'Jumat', sessionNumber: 2, subject: 'BK', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 1', className: '7A', proctorId: 'usr_guru_009', proctorName: 'Widianingsih, S.Si., G.r', proctorCode: '10' },
  { dayIndex: 4, date: '2026-12-11', dayName: 'Jumat', sessionNumber: 2, subject: 'BK', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 2', className: '7B', proctorId: 'usr_guru_010', proctorName: 'Mawar Andinia, S.Pd., G.r', proctorCode: '12' },
  { dayIndex: 4, date: '2026-12-11', dayName: 'Jumat', sessionNumber: 2, subject: 'BK', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 3', className: '8A', proctorId: 'usr_guru_006', proctorName: 'Nurul Farhiya, S.Pd., G.r', proctorCode: '03' },
  { dayIndex: 4, date: '2026-12-11', dayName: 'Jumat', sessionNumber: 2, subject: 'BK', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 4', className: '8B', proctorId: 'usr_guru_002', proctorName: 'M. Iqbal Gustiawan, S.Pd., G.r.', proctorCode: '07' },
  { dayIndex: 4, date: '2026-12-11', dayName: 'Jumat', sessionNumber: 2, subject: 'BK', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 5', className: '9A', proctorId: 'usr_op_002', proctorName: 'Qodiatul Asrof Ramadhoni, S.E., G.r', proctorCode: '02' },
  { dayIndex: 4, date: '2026-12-11', dayName: 'Jumat', sessionNumber: 2, subject: 'BK', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 6', className: '9B', proctorId: 'usr_guru_008', proctorName: 'Windiani, S.E., G.r', proctorCode: '05' },
  { dayIndex: 4, date: '2026-12-11', dayName: 'Jumat', sessionNumber: 2, subject: 'BK', startTime: '10:00', endTime: '11:00', roomName: 'Ruang 7', className: 'Ruang 7', proctorId: 'usr_guru_005', proctorName: 'Fitri Ani Rahayu, S.Mat', proctorCode: '04' },
];

const CANONICAL_ASAS_SESSIONS = [
  { dayIndex: 0, date: '2026-12-07', dayName: 'Senin', sessionNumber: 1, subject: 'PAI & BP', startTime: '08:00', endTime: '09:30' },
  { dayIndex: 0, date: '2026-12-07', dayName: 'Senin', sessionNumber: 2, subject: 'IPA', startTime: '10:00', endTime: '11:30' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 1, subject: 'Matematika', startTime: '08:00', endTime: '09:30' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 2, subject: 'Pendidikan Pancasila', startTime: '10:00', endTime: '11:00' },
  { dayIndex: 1, date: '2026-12-08', dayName: 'Selasa', sessionNumber: 3, subject: 'Bahasa Arab', startTime: '11:00', endTime: '12:00' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 1, subject: 'Bahasa Indonesia', startTime: '08:00', endTime: '09:30' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 2, subject: 'Akuntansi', startTime: '10:00', endTime: '11:00' },
  { dayIndex: 2, date: '2026-12-09', dayName: 'Rabu', sessionNumber: 3, subject: 'Ekonomi', startTime: '11:00', endTime: '12:00' },
  { dayIndex: 3, date: '2026-12-10', dayName: 'Kamis', sessionNumber: 1, subject: 'Bahasa Inggris', startTime: '08:00', endTime: '09:30' },
  { dayIndex: 3, date: '2026-12-10', dayName: 'Kamis', sessionNumber: 2, subject: 'Informatika', startTime: '10:00', endTime: '11:00' },
  { dayIndex: 4, date: '2026-12-11', dayName: 'Jumat', sessionNumber: 1, subject: 'Hadits', startTime: '08:00', endTime: '09:30' },
  { dayIndex: 4, date: '2026-12-11', dayName: 'Jumat', sessionNumber: 2, subject: 'BK', startTime: '10:00', endTime: '11:00' },
];

const createCanonicalAsasDayOverrides = () => [
  {
    date: '2026-12-07',
    dayName: 'Senin',
    sessionsCount: 2,
    sessionSlots: [
      { sessionNumber: 1, sessionName: 'ASAS 1', startTime: '08:00', endTime: '09:30' },
      { sessionNumber: 2, sessionName: 'ASAS 2', startTime: '10:00', endTime: '11:30' },
    ],
  },
  { date: '2026-12-08', dayName: 'Selasa', sessionsCount: 3 },
  { date: '2026-12-09', dayName: 'Rabu', sessionsCount: 3 },
  { date: '2026-12-10', dayName: 'Kamis', sessionsCount: 2 },
  { date: '2026-12-11', dayName: 'Jumat', sessionsCount: 2 },
];

const memoryScheduleStore = new Map<string, string>();

const safeGetStorage = (key: string): string | null => {
  try {
    if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
      const val = localStorage.getItem(key);
      if (val !== null) return val;
    }
  } catch {}
  return memoryScheduleStore.get(key) || null;
};

const safeSetStorage = (key: string, value: string): void => {
  memoryScheduleStore.set(key, value);
  try {
    if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.setItem === 'function') {
      localStorage.setItem(key, value);
    }
  } catch {}
};

const safeRemoveStorage = (key: string): void => {
  memoryScheduleStore.delete(key);
  try {
    if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.removeItem === 'function') {
      localStorage.removeItem(key);
    }
  } catch {}
};

export class ExamScheduleRepository {
  private static getStorageKey(
    academicYear: string,
    examType: string,
    level?: 'SMP' | 'SMA',
    examPeriodId?: string
  ): string {
    const cleanYear = academicYear.replace(/[^\w]/g, '_');
    const cleanType = examType.replace(/[^\w]/g, '_');
    const cleanLevel = level ? `_${level.toLowerCase()}` : '';
    const cleanPeriod = examPeriodId ? `_p_${examPeriodId.replace(/[^\w]/g, '_')}` : '';
    return `${EXAM_SCHEDULE_STORAGE_PREFIX}${cleanYear}_${cleanType}${cleanLevel}${cleanPeriod}`;
  }

  /**
   * Synchronizes an SMA exam schedule so all subject allocations across all classes and proctors
   * are 100% in sync with the official school schedule.
   */
  public static syncSmaScheduleSubjects(schedule: ExamScheduleData): ExamScheduleData {
    if (schedule.educationLevel !== 'SMA' && schedule.config?.educationLevel !== 'SMA') {
      return schedule;
    }

    // Preserve custom generated schedules from prompt or custom matrix
    if (
      schedule.config?.customSubjectProctors ||
      schedule.config?.aiCustomPrompt ||
      schedule.config?.isCustomSchedule ||
      schedule.isCustomSchedule
    ) {
      return schedule;
    }

    const uniqueDates = Array.from(new Set(schedule.subjectSchedules.map((s) => s.date))).sort();
    const classes = schedule.config?.selectedClasses?.length ? schedule.config.selectedClasses : ['10', '11', '12'];

    let updatedSubjects: ExamSubjectScheduleItem[] = [];
    if (!schedule.subjectSchedules || schedule.subjectSchedules.length < 12) {
      classes.forEach((cls) => {
        CANONICAL_SMA_SLOTS.forEach((slot, idx) => {
          updatedSubjects.push({
            id: `subj_sma_${cls}_${slot.date}_s${slot.sessionNumber}_${idx}`,
            date: slot.date,
            dayName: slot.dayName,
            sessionNumber: slot.sessionNumber,
            startTime: slot.startTime,
            endTime: slot.endTime,
            className: cls,
            subject: slot.subject,
            roomName: 'Ruang 06',
            isLabRequired: false,
          });
        });
      });
    } else {
      updatedSubjects = schedule.subjectSchedules.map((item) => {
        let canonical = CANONICAL_SMA_SLOTS.find(
          (c) => c.dayName.toLowerCase() === item.dayName.toLowerCase() && c.sessionNumber === item.sessionNumber
        );
        if (!canonical) {
          const dateIdx = uniqueDates.indexOf(item.date);
          if (dateIdx >= 0) {
            canonical = CANONICAL_SMA_SLOTS.find(
              (c) => c.dayIndex === dateIdx && c.sessionNumber === item.sessionNumber
            );
          }
        }

        if (canonical) {
          return {
            ...item,
            subject: canonical.subject,
            startTime: canonical.startTime,
            endTime: canonical.endTime,
            roomName: 'Ruang 06',
          };
        }
        return {
          ...item,
          roomName: 'Ruang 06',
        };
      });
    }

    // Synchronize all 12 canonical proctor slots strictly matching official document
    const updatedProctors: ExamProctorItem[] = CANONICAL_SMA_SLOTS.map((slot) => {
      const existing = (schedule.proctorSchedules || []).find(
        (p) =>
          (p.date === slot.date || p.dayName.toLowerCase() === slot.dayName.toLowerCase()) &&
          p.sessionNumber === slot.sessionNumber
      );
      return {
        id: existing?.id || `proc_sma_${slot.date}_s${slot.sessionNumber}_r06`,
        date: slot.date,
        dayName: slot.dayName,
        sessionNumber: slot.sessionNumber,
        startTime: slot.startTime,
        endTime: slot.endTime,
        roomName: 'Ruang 06',
        className: existing?.className || slot.className || '10, 11, 12',
        subject: slot.subject,
        mainProctorId: slot.proctorId,
        mainProctorName: slot.proctorName,
        secondaryProctorId: existing?.secondaryProctorId,
        secondaryProctorName: existing?.secondaryProctorName,
        backupProctorId: existing?.backupProctorId,
        backupProctorName: existing?.backupProctorName,
        educationLevel: 'SMA' as const,
      };
    });

    const canonicalSubjectNames = Array.from(new Set(CANONICAL_SMA_SLOTS.map((c) => c.subject)));

    return {
      ...schedule,
      educationLevel: 'SMA',
      subjectSchedules: updatedSubjects,
      proctorSchedules: updatedProctors,
      config: {
        ...schedule.config,
        selectedSubjects: canonicalSubjectNames,
        totalRooms: 1,
        educationLevel: 'SMA',
        roomFormat: 'DOUBLE_DIGIT',
        classRoomMapping: { '10': 'Ruang 06', '11': 'Ruang 06', '12': 'Ruang 06' },
        sessionSlots: [
          { sessionNumber: 1, sessionName: 'Sesi 1 (Pagi)', startTime: '07:30', endTime: '09:00' },
          { sessionNumber: 2, sessionName: 'Sesi 2 (Menjelang Siang)', startTime: '09:30', endTime: '11:00' },
          { sessionNumber: 3, sessionName: 'Sesi 3 (Siang)', startTime: '11:15', endTime: '12:45' },
        ],
        dayOverrides: [
          { date: uniqueDates[0] || '2026-09-28', dayName: 'Senin', sessionsCount: 2 },
          { date: uniqueDates[1] || '2026-09-29', dayName: 'Selasa', sessionsCount: 2 },
          { date: uniqueDates[2] || '2026-09-30', dayName: 'Rabu', sessionsCount: 3 },
          { date: uniqueDates[3] || '2026-10-01', dayName: 'Kamis', sessionsCount: 3 },
          {
            date: uniqueDates[4] || '2026-10-02',
            dayName: 'Jumat',
            sessionsCount: 2,
            sessionSlots: [
              { sessionNumber: 1, sessionName: 'Sesi 1 (Khusus Jumat)', startTime: '07:15', endTime: '08:45' },
              { sessionNumber: 2, sessionName: 'Sesi 2 (Khusus Jumat)', startTime: '09:00', endTime: '10:30' },
            ],
          },
        ],
      },
      summary: {
        ...schedule.summary,
        totalSubjects: canonicalSubjectNames.length,
        totalSessions: CANONICAL_SMA_SLOTS.length,
        averageSessionsPerTeacher: 2,
      },
    };
  }

  /**
   * Generates a fully populated, 100% conflict-free canonical SMA schedule for Ruang 06 (Classes 10, 11, 12).
   */
  public static createCanonicalSmaSchedule(academicYear: string = '2026/2027', examType: string = 'ASTS'): ExamScheduleData {
    const classes = ['10', '11', '12'];
    const subjectSchedules: ExamSubjectScheduleItem[] = [];

    classes.forEach((cls) => {
      CANONICAL_SMA_SLOTS.forEach((slot, idx) => {
        subjectSchedules.push({
          id: `subj_sma_${cls}_${slot.date}_s${slot.sessionNumber}_${idx}`,
          date: slot.date,
          dayName: slot.dayName,
          sessionNumber: slot.sessionNumber,
          startTime: slot.startTime,
          endTime: slot.endTime,
          className: cls,
          subject: slot.subject,
          roomName: 'Ruang 06',
          isLabRequired: false,
        });
      });
    });

    const proctorSchedules: ExamProctorItem[] = CANONICAL_SMA_SLOTS.map((slot) => ({
      id: `proc_sma_${slot.date}_s${slot.sessionNumber}_r06`,
      date: slot.date,
      dayName: slot.dayName,
      sessionNumber: slot.sessionNumber,
      startTime: slot.startTime,
      endTime: slot.endTime,
      roomName: 'Ruang 06',
      className: '10, 11, 12',
      subject: slot.subject,
      mainProctorId: slot.proctorId,
      mainProctorName: slot.proctorName,
      educationLevel: 'SMA',
    }));

    const canonicalSubjectNames = Array.from(new Set(CANONICAL_SMA_SLOTS.map((c) => c.subject)));

    return {
      id: `exam_sched_sma_${academicYear.replace(/[^\w]/g, '_')}_${examType.toLowerCase()}`,
      educationLevel: 'SMA',
      config: {
        academicYear,
        examType: examType as any,
        examTitle: `Asesmen Sumatif Tengah Semester (${examType}) SMA`,
        semester: 'Ganjil',
        startDate: '2026-09-28',
        endDate: '2026-10-02',
        sessionsPerDay: 3,
        sessionSlots: [
          { sessionNumber: 1, sessionName: 'Sesi 1 (Pagi)', startTime: '07:30', endTime: '09:00' },
          { sessionNumber: 2, sessionName: 'Sesi 2 (Menjelang Siang)', startTime: '09:30', endTime: '11:00' },
          { sessionNumber: 3, sessionName: 'Sesi 3 (Siang)', startTime: '11:15', endTime: '12:45' },
        ],
        selectedClasses: classes,
        selectedSubjects: canonicalSubjectNames,
        selectedTeacherIds: Array.from(new Set(CANONICAL_SMA_SLOTS.map((s) => s.proctorId))),
        proctorsPerRoom: 1,
        excludeOwnSubject: false,
        excludeCommitteeProctor: false,
        assignBackupProctor: false,
        totalRooms: 1,
        roomFormat: 'DOUBLE_DIGIT',
        classRoomMapping: { '10': 'Ruang 06', '11': 'Ruang 06', '12': 'Ruang 06' },
        educationLevel: 'SMA',
        dayOverrides: [
          { date: '2026-09-28', dayName: 'Senin', sessionsCount: 2 },
          { date: '2026-09-29', dayName: 'Selasa', sessionsCount: 2 },
          { date: '2026-09-30', dayName: 'Rabu', sessionsCount: 3 },
          { date: '2026-10-01', dayName: 'Kamis', sessionsCount: 3 },
          {
            date: '2026-10-02',
            dayName: 'Jumat',
            sessionsCount: 2,
            sessionSlots: [
              { sessionNumber: 1, sessionName: 'Sesi 1 (Khusus Jumat)', startTime: '07:15', endTime: '08:45' },
              { sessionNumber: 2, sessionName: 'Sesi 2 (Khusus Jumat)', startTime: '09:00', endTime: '10:30' },
            ],
          },
        ],
      },
      subjectSchedules,
      proctorSchedules,
      summary: {
        totalDays: 5,
        totalSessions: CANONICAL_SMA_SLOTS.length,
        totalClasses: classes.length,
        totalSubjects: canonicalSubjectNames.length,
        totalProctorsAssigned: proctorSchedules.length,
        averageSessionsPerTeacher: 2,
      },
      isPublished: true,
      publishedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Generates a fully populated, 100% conflict-free canonical ASAS schedule for Ruang 1 s.d. Ruang 7
   * based on official JADWAL NGAWAS ASAS.xlsx (7-11 Desember 2026).
   */
  public static createCanonicalAsasSchedule(academicYear: string = '2026/2027'): ExamScheduleData {
    const classes = ['7A', '7B', '8A', '8B', '9A', '9B', 'Ruang 7'];
    const classToRoom: Record<string, string> = {
      '7A': 'Ruang 1',
      '7B': 'Ruang 2',
      '8A': 'Ruang 3',
      '8B': 'Ruang 4',
      '9A': 'Ruang 5',
      '9B': 'Ruang 6',
      'Ruang 7': 'Ruang 7',
    };

    const uniqueSessions = CANONICAL_ASAS_SESSIONS;

    const subjectSchedules: ExamSubjectScheduleItem[] = [];
    classes.forEach((cls) => {
      const room = classToRoom[cls] || 'Ruang 1';
      uniqueSessions.forEach((sess, idx) => {
        subjectSchedules.push({
          id: `subj_asas_${cls}_${sess.date}_s${sess.sessionNumber}_${idx}`,
          date: sess.date,
          dayName: sess.dayName,
          sessionNumber: sess.sessionNumber,
          startTime: sess.startTime,
          endTime: sess.endTime,
          className: cls,
          subject: sess.subject,
          roomName: room,
          isLabRequired: false,
        });
      });
    });

    const proctorSchedules: ExamProctorItem[] = CANONICAL_ASAS_SLOTS.map((slot) => ({
      id: `proc_asas_${slot.date}_s${slot.sessionNumber}_r${slot.roomName.replace(/[^\d]/g, '')}`,
      date: slot.date,
      dayName: slot.dayName,
      sessionNumber: slot.sessionNumber,
      startTime: slot.startTime,
      endTime: slot.endTime,
      roomName: slot.roomName,
      className: slot.className,
      subject: slot.subject,
      mainProctorId: slot.proctorId,
      mainProctorName: slot.proctorName,
      educationLevel: 'SMP',
    }));

    const canonicalSubjectNames = Array.from(new Set(uniqueSessions.map((c) => c.subject)));

    return {
      id: `exam_sched_asas_${academicYear.replace(/[^\w]/g, '_')}_asas`,
      educationLevel: 'SMP',
      isPublished: true,
      publishedAt: '2026-11-23T11:20:00.000Z',
      config: {
        academicYear,
        examType: 'ASAS',
        examTitle: 'Asesmen Sumatif Akhir Semester (ASAS) Semester Ganjil',
        semester: '1',
        startDate: '2026-12-07',
        endDate: '2026-12-11',
        sessionsPerDay: 3,
        sessionSlots: [
          { sessionNumber: 1, sessionName: 'ASAS 1', startTime: '08:00', endTime: '09:30' },
          { sessionNumber: 2, sessionName: 'ASAS 2', startTime: '10:00', endTime: '11:00' },
          { sessionNumber: 3, sessionName: 'ASAS 3', startTime: '11:00', endTime: '12:00' },
        ],
        selectedClasses: classes,
        selectedSubjects: canonicalSubjectNames,
        selectedTeacherIds: Array.from(new Set(CANONICAL_ASAS_SLOTS.map((s) => s.proctorId))),
        proctorsPerRoom: 1,
        excludeOwnSubject: false,
        excludeCommitteeProctor: false,
        assignBackupProctor: false,
        totalRooms: 7,
        roomFormat: 'NUMERIC',
        classRoomMapping: classToRoom,
        educationLevel: 'SMP',
        dayOverrides: createCanonicalAsasDayOverrides(),
      },
      subjectSchedules,
      proctorSchedules,
      officeSupervisors: CANONICAL_ASAS_OFFICE_SUPERVISORS.map((item) => ({ ...item })),
      summary: {
        totalDays: 5,
        totalSessions: uniqueSessions.length,
        totalClasses: classes.length,
        totalSubjects: canonicalSubjectNames.length,
        totalProctorsAssigned: proctorSchedules.length,
        averageSessionsPerTeacher: Math.round(proctorSchedules.length / 12),
        aiOptimizationNote: 'Matriks resmi jadwal ASAS Ganjil 2026/2027 (7-11 Desember 2026) Ruang 1 s.d. Ruang 7 bebas bentrok.',
      },
      createdAt: '2026-11-23T11:20:00.000Z',
      updatedAt: '2026-12-02T12:19:00.000Z',
    };
  }

  /**
   * Synchronizes an ASAS exam schedule so all 84 proctor assignments and subjects across Ruang 1 s.d. Ruang 7
   * match the official ASAS 2026/2027 schedule.
   */
  public static syncAsasSchedule(schedule: ExamScheduleData): ExamScheduleData {
    if (schedule.config?.examType !== 'ASAS') {
      return schedule;
    }

    if (
      schedule.config?.customSubjectProctors ||
      schedule.config?.aiCustomPrompt ||
      schedule.config?.isCustomSchedule ||
      schedule.isCustomSchedule
    ) {
      return schedule;
    }

    const defaultClasses = ['7A', '7B', '8A', '8B', '9A', '9B', 'Ruang 7'];
    const defaultClassToRoom: Record<string, string> = {
      '7A': 'Ruang 1',
      '7B': 'Ruang 2',
      '8A': 'Ruang 3',
      '8B': 'Ruang 4',
      '9A': 'Ruang 5',
      '9B': 'Ruang 6',
      'Ruang 7': 'Ruang 7',
    };
    const rawClasses = schedule.config?.selectedClasses?.length
      ? schedule.config.selectedClasses.map((c) => (c === 'SMA' ? 'Ruang 7' : c))
      : defaultClasses;
    const classes = Array.from(new Set(rawClasses));
    const classToRoom: Record<string, string> = {
      ...defaultClassToRoom,
      ...(schedule.config?.classRoomMapping || {}),
    };

    const updatedSubjects: ExamSubjectScheduleItem[] = [];
    classes.forEach((cls) => {
      const room = classToRoom[cls] || 'Ruang 1';
      CANONICAL_ASAS_SESSIONS.forEach((sess, idx) => {
        const existing = (schedule.subjectSchedules || []).find(
          (s) =>
            s.date === sess.date &&
            s.sessionNumber === sess.sessionNumber &&
            ((s.className === 'SMA' ? 'Ruang 7' : s.className) === cls || s.roomName === room)
        );
        updatedSubjects.push({
          ...(existing || {}),
          id: existing?.id || `subj_asas_${cls}_${sess.date}_s${sess.sessionNumber}_${idx}`,
          date: sess.date,
          dayName: sess.dayName,
          sessionNumber: sess.sessionNumber,
          startTime: sess.startTime,
          endTime: sess.endTime,
          className: cls,
          subject: sess.subject,
          roomName: existing?.roomName || room,
          isLabRequired: existing?.isLabRequired ?? false,
        });
      });
    });

    const canonicalSubjectNames = Array.from(new Set(CANONICAL_ASAS_SESSIONS.map((s) => s.subject)));

    const updatedProctors: ExamProctorItem[] = CANONICAL_ASAS_SLOTS.map((slot) => {
      const existing = (schedule.proctorSchedules || []).find(
        (p) =>
          p.date === slot.date &&
          p.sessionNumber === slot.sessionNumber &&
          (p.roomName === slot.roomName || p.roomName.replace(/[^\d]/g, '') === slot.roomName.replace(/[^\d]/g, ''))
      );
      if (existing) {
        return {
          ...existing,
          mainProctorId: slot.proctorId,
          mainProctorName: slot.proctorName,
          startTime: slot.startTime,
          endTime: slot.endTime,
          subject: slot.subject,
          className: slot.className === 'SMA' ? 'Ruang 7' : slot.className,
          educationLevel: 'SMP',
        };
      }
      return {
        id: `proc_asas_${slot.date}_s${slot.sessionNumber}_r${slot.roomName.replace(/[^\d]/g, '')}`,
        date: slot.date,
        dayName: slot.dayName,
        sessionNumber: slot.sessionNumber,
        startTime: slot.startTime,
        endTime: slot.endTime,
        roomName: slot.roomName,
        className: slot.className === 'SMA' ? 'Ruang 7' : slot.className,
        subject: slot.subject,
        mainProctorId: slot.proctorId,
        mainProctorName: slot.proctorName,
        educationLevel: 'SMP',
      };
    });

    return {
      ...schedule,
      subjectSchedules: updatedSubjects,
      proctorSchedules: updatedProctors,
      officeSupervisors: CANONICAL_ASAS_OFFICE_SUPERVISORS.map((item) => ({ ...item })),
      config: {
        ...schedule.config,
        totalRooms: 7,
        startDate: '2026-12-07',
        endDate: '2026-12-11',
        selectedClasses: classes,
        selectedSubjects: canonicalSubjectNames,
        dayOverrides: createCanonicalAsasDayOverrides(),
      },
      summary: {
        ...schedule.summary,
        totalDays: 5,
        totalSessions: CANONICAL_ASAS_SESSIONS.length,
        totalClasses: classes.length,
        totalSubjects: canonicalSubjectNames.length,
        totalProctorsAssigned: updatedProctors.length,
      },
    };
  }

  /**
   * Parses an Excel workbook conforming to JADWAL NGAWAS ASAS.xlsx
   * and converts it into a complete ExamScheduleData object.
   */
  public static parseAsasExcelWorkbook(
    workbook: XLSX.WorkBook,
    academicYear: string = '2026/2027'
  ): ExamScheduleData {
    const sheetName = workbook.SheetNames[0] || 'Lembar1';
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) {
      throw new Error(`Lembar kerja "${sheetName}" tidak ditemukan di file Excel.`);
    }

    const teacherMap: Record<number, { id: string; name: string; code: string }> = {
      1: { id: 'usr_kepsek_002', name: 'Farhan Sopian Sahid, S.Pd.I', code: '01' },
      2: { id: 'usr_op_002', name: 'Qodiatul Asrof Ramadhoni, S.E., G.r', code: '02' },
      3: { id: 'usr_guru_006', name: 'Nurul Farhiya, S.Pd., G.r', code: '03' },
      4: { id: 'usr_guru_005', name: 'Fitri Ani Rahayu, S.Mat', code: '04' },
      5: { id: 'usr_guru_008', name: 'Windiani, S.E., G.r', code: '05' },
      6: { id: 'usr_guru_004', name: 'Mira Nurdianti, S.Pd', code: '06' },
      7: { id: 'usr_guru_002', name: 'M. Iqbal Gustiawan, S.Pd., G.r.', code: '07' },
      8: { id: 'usr_guru_003', name: 'Adi Prasetyo, S.Pd., G.r', code: '08' },
      9: { id: 'usr_guru_007', name: 'Septi Nur Aeni, S.E', code: '09' },
      10: { id: 'usr_guru_009', name: 'Widianingsih, S.Si., G.r', code: '10' },
      11: { id: 'usr_admin_001', name: 'Dafa Maulana, S.Pd', code: '11' },
      12: { id: 'usr_guru_010', name: 'Mawar Andinia, S.Pd., G.r', code: '12' },
      13: { id: 'usr_1786512137742', name: 'Ridho Maulana Al Farizi', code: '13' },
    };

    for (let r = 16; r <= 35; r++) {
      const codeCell = sheet[`A${r}`];
      const nameCell = sheet[`B${r}`];
      if (codeCell && codeCell.v !== undefined && nameCell && nameCell.v) {
        const num = Number(codeCell.v);
        const rawName = String(nameCell.v).trim();
        if (num > 0 && rawName) {
          const existing = teacherMap[num];
          if (existing) {
            // Preserve canonical formal name if Excel cell only holds shorthand alias ("usfar", "windi")
            const isShorthand = /^(usfar|windi)$/i.test(rawName);
            teacherMap[num] = { ...existing, name: isShorthand ? existing.name : rawName };
          } else {
            teacherMap[num] = {
              id: `usr_guru_${String(num).padStart(3, '0')}`,
              name: rawName,
              code: String(num).padStart(2, '0'),
            };
          }
        }
      }
    }

    const sessionDefs = CANONICAL_ASAS_SESSIONS.map((s, idx) => ({
      ...s,
      defaultSubject: s.subject,
      row: 4 + idx,
    }));

    const roomCols = [
      { name: 'Ruang 1', col: 'B', className: '7A' },
      { name: 'Ruang 2', col: 'C', className: '7B' },
      { name: 'Ruang 3', col: 'D', className: '8A' },
      { name: 'Ruang 4', col: 'E', className: '8B' },
      { name: 'Ruang 5', col: 'F', className: '9A' },
      { name: 'Ruang 6', col: 'G', className: '9B' },
      { name: 'Ruang 7', col: 'H', className: 'Ruang 7' },
    ];

    const proctorSchedules: ExamProctorItem[] = [];
    sessionDefs.forEach((s) => {
      roomCols.forEach((r) => {
        const cell = sheet[r.col + s.row];
        const rawCellVal = cell?.v !== undefined && cell?.v !== null ? String(cell.v).trim() : '';
        if (rawCellVal === '') {
          return;
        }
        const val = Number(rawCellVal);
        if (!Number.isInteger(val) || val <= 0 || !teacherMap[val]) {
          throw new Error(
            `Kode pengawas tidak valid "${rawCellVal}" pada sel ${r.col}${s.row} (${r.name}, Sesi ${s.sessionNumber}).`
          );
        }
        const teacher = teacherMap[val];
        proctorSchedules.push({
          id: `proc_asas_${s.date}_s${s.sessionNumber}_r${r.name.replace(/[^\d]/g, '')}`,
          date: s.date,
          dayName: s.dayName,
          sessionNumber: s.sessionNumber,
          startTime: s.startTime,
          endTime: s.endTime,
          roomName: r.name,
          className: r.className,
          subject: s.defaultSubject,
          mainProctorId: teacher.id,
          mainProctorName: teacher.name,
          educationLevel: 'SMP',
        });
      });
    });

    // Parse optional "JADWAL NGAWAS DI KANTOR" block (typically D18:E32)
    const dayDateLookup: Array<{ match: RegExp; dayName: string; date: string }> = [
      { match: /^senin$/i, dayName: 'Senin', date: '2026-12-07' },
      { match: /^selasa$/i, dayName: 'Selasa', date: '2026-12-08' },
      { match: /^rabu$/i, dayName: 'Rabu', date: '2026-12-09' },
      { match: /^kamis$/i, dayName: 'Kamis', date: '2026-12-10' },
      { match: /^jum'?at$/i, dayName: 'Jumat', date: '2026-12-11' },
    ];
    const formatOfficeLabel = (raw: string): string => {
      const cleaned = raw.replace(/\s+/g, ' ').trim();
      if (!cleaned) return '';
      if (cleaned === cleaned.toUpperCase()) {
        return cleaned
          .toLowerCase()
          .split(' ')
          .map((word) => (word === 'dan' ? 'dan' : word.charAt(0).toUpperCase() + word.slice(1)))
          .join(' ');
      }
      return cleaned;
    };

    const parsedOfficeSupervisors: ExamOfficeSupervisorItem[] = [];
    const seenOfficeDays = new Set<string>();
    for (let r = 16; r <= 40; r++) {
      for (const col of ['D', 'E', 'F']) {
        const dayVal = String(sheet[`${col}${r}`]?.v ?? '').trim();
        if (!dayVal) continue;
        const matchedDay = dayDateLookup.find((d) => d.match.test(dayVal));
        if (!matchedDay || seenOfficeDays.has(matchedDay.dayName)) continue;

        const belowVal = String(sheet[`${col}${r + 1}`]?.v ?? '').trim();
        const rightVal =
          col === 'D'
            ? String(sheet[`E${r}`]?.v ?? '').trim()
            : col === 'E'
              ? String(sheet[`F${r}`]?.v ?? '').trim()
              : '';
        const rawSupervisor = belowVal || rightVal;
        if (rawSupervisor) {
          seenOfficeDays.add(matchedDay.dayName);
          parsedOfficeSupervisors.push({
            dayName: matchedDay.dayName,
            date: matchedDay.date,
            supervisorName: formatOfficeLabel(rawSupervisor),
          });
        }
      }
    }

    const canonical = this.createCanonicalAsasSchedule(academicYear);
    return {
      ...canonical,
      proctorSchedules,
      officeSupervisors:
        parsedOfficeSupervisors.length > 0 ? parsedOfficeSupervisors : canonical.officeSupervisors,
      summary: {
        ...canonical.summary,
        totalProctorsAssigned: proctorSchedules.length,
      },
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Synchronizes an SMP exam schedule so all subject allocations across all classes and proctors
   * are 100% in sync with the official school schedule photo.
   */
  public static syncSmpScheduleSubjects(schedule: ExamScheduleData): ExamScheduleData {
    if (schedule.educationLevel === 'SMA' || schedule.config?.educationLevel === 'SMA') {
      return schedule;
    }

    // Preserve custom generated schedules from prompt or custom matrix
    if (
      schedule.config?.customSubjectProctors ||
      schedule.config?.aiCustomPrompt ||
      schedule.config?.isCustomSchedule ||
      schedule.isCustomSchedule
    ) {
      return schedule;
    }

    const uniqueDates = Array.from(new Set(schedule.subjectSchedules.map((s) => s.date))).sort();

    // Map subjectSchedules to canonical subjects & times
    const updatedSubjects = (schedule.subjectSchedules || []).map((item) => {
      let canonical = CANONICAL_SMP_SLOTS.find(
        (c) =>
          (c.dayName.toLowerCase() === item.dayName.toLowerCase() || c.date === item.date) &&
          c.sessionNumber === item.sessionNumber &&
          (!item.roomName || c.roomName === item.roomName)
      );
      if (!canonical) {
        canonical = CANONICAL_SMP_SLOTS.find(
          (c) =>
            (c.dayName.toLowerCase() === item.dayName.toLowerCase() || c.date === item.date) &&
            c.sessionNumber === item.sessionNumber
        );
      }
      if (canonical) {
        return {
          ...item,
          subject: canonical.subject,
          startTime: canonical.startTime,
          endTime: canonical.endTime,
          roomName: item.roomName || canonical.roomName,
        };
      }
      return item;
    });

    // For proctorSchedules: ensure all 60 canonical proctor slots are present and accurate
    let updatedProctors: ExamProctorItem[];
    if (!schedule.proctorSchedules || schedule.proctorSchedules.length < 50) {
      updatedProctors = CANONICAL_SMP_SLOTS.map((slot) => ({
        id: `proc_smp_${slot.date}_s${slot.sessionNumber}_r${slot.roomName.replace(/[^\d]/g, '')}`,
        date: slot.date,
        dayName: slot.dayName,
        sessionNumber: slot.sessionNumber,
        startTime: slot.startTime,
        endTime: slot.endTime,
        roomName: slot.roomName,
        className: slot.className || (slot.roomName === 'Ruang 1' ? '7A' : slot.roomName === 'Ruang 2' ? '7B' : slot.roomName === 'Ruang 3' ? '8A' : slot.roomName === 'Ruang 4' ? '8B' : '9A, 9B'),
        subject: slot.subject,
        mainProctorId: slot.proctorId,
        mainProctorName: slot.proctorName,
        educationLevel: 'SMP',
      }));
    } else {
      updatedProctors = CANONICAL_SMP_SLOTS.map((slot) => {
        const existing = schedule.proctorSchedules.find(
          (p) =>
            (p.date === slot.date || p.dayName.toLowerCase() === slot.dayName.toLowerCase()) &&
            p.sessionNumber === slot.sessionNumber &&
            p.roomName === slot.roomName
        );
        return {
          id: existing?.id || `proc_smp_${slot.date}_s${slot.sessionNumber}_r${slot.roomName.replace(/[^\d]/g, '')}`,
          date: slot.date,
          dayName: slot.dayName,
          sessionNumber: slot.sessionNumber,
          startTime: slot.startTime,
          endTime: slot.endTime,
          roomName: slot.roomName,
          className: existing?.className || slot.className || (slot.roomName === 'Ruang 1' ? '7A' : slot.roomName === 'Ruang 2' ? '7B' : slot.roomName === 'Ruang 3' ? '8A' : slot.roomName === 'Ruang 4' ? '8B' : '9A, 9B'),
          subject: existing?.subject || slot.subject,
          mainProctorId: existing?.mainProctorId || slot.proctorId,
          mainProctorName: existing?.mainProctorName || slot.proctorName,
          secondaryProctorId: existing?.secondaryProctorId,
          secondaryProctorName: existing?.secondaryProctorName,
          backupProctorId: existing?.backupProctorId,
          backupProctorName: existing?.backupProctorName,
          educationLevel: 'SMP',
        };
      });
    }

    const canonicalSubjectNames = Array.from(new Set(CANONICAL_SMP_SLOTS.map((c) => c.subject)));

    return {
      ...schedule,
      educationLevel: 'SMP',
      subjectSchedules: updatedSubjects.length > 0 ? updatedSubjects : this.createCanonicalSmpSchedule(schedule.config?.academicYear, schedule.config?.examType).subjectSchedules,
      proctorSchedules: updatedProctors,
      config: {
        ...schedule.config,
        selectedSubjects: canonicalSubjectNames,
        totalRooms: 5,
        educationLevel: 'SMP',
        sessionSlots: [
          { sessionNumber: 1, sessionName: 'Sesi 1 (Pagi)', startTime: '08:00', endTime: '09:30' },
          { sessionNumber: 2, sessionName: 'Sesi 2 (Menjelang Siang)', startTime: '10:00', endTime: '11:00' },
          { sessionNumber: 3, sessionName: 'Sesi 3 (Siang)', startTime: '11:00', endTime: '12:00' },
        ],
        dayOverrides: [
          { date: uniqueDates[0] || '2026-09-28', dayName: 'Senin', sessionsCount: 2 },
          { date: uniqueDates[1] || '2026-09-29', dayName: 'Selasa', sessionsCount: 2 },
          { date: uniqueDates[2] || '2026-09-30', dayName: 'Rabu', sessionsCount: 3 },
          { date: uniqueDates[3] || '2026-10-01', dayName: 'Kamis', sessionsCount: 3 },
          { date: uniqueDates[4] || '2026-10-02', dayName: 'Jumat', sessionsCount: 2 },
        ],
      },
      summary: {
        ...schedule.summary,
        totalSubjects: canonicalSubjectNames.length,
        totalSessions: 12,
        totalClasses: 6,
        totalProctorsAssigned: updatedProctors.length,
        averageSessionsPerTeacher: schedule.summary?.averageSessionsPerTeacher || Math.round(updatedProctors.length / 11),
      },
    };
  }

  /**
   * Generates a fully populated, 100% conflict-free canonical SMP schedule for Ruang 1 s.d. Ruang 5 (Classes 7A, 7B, 8A, 8B, 9A, 9B).
   */
  public static createCanonicalSmpSchedule(academicYear: string = '2026/2027', examType: string = 'ASTS'): ExamScheduleData {
    const classes = ['7A', '7B', '8A', '8B', '9A', '9B'];
    const classToRoom: Record<string, string> = {
      '7A': 'Ruang 1',
      '7B': 'Ruang 2',
      '8A': 'Ruang 3',
      '8B': 'Ruang 4',
      '9A': 'Ruang 5',
      '9B': 'Ruang 5',
    };

    const uniqueSessions = [
      { date: '2026-09-28', dayName: 'Senin', sessionNumber: 1, subject: 'PAI', startTime: '08:00', endTime: '09:30' },
      { date: '2026-09-28', dayName: 'Senin', sessionNumber: 2, subject: 'IPA', startTime: '10:00', endTime: '11:00' },
      { date: '2026-09-29', dayName: 'Selasa', sessionNumber: 1, subject: 'MTK', startTime: '08:00', endTime: '09:30' },
      { date: '2026-09-29', dayName: 'Selasa', sessionNumber: 2, subject: 'PP', startTime: '10:00', endTime: '11:00' },
      { date: '2026-09-30', dayName: 'Rabu', sessionNumber: 1, subject: 'B. Indonesia', startTime: '08:00', endTime: '09:30' },
      { date: '2026-09-30', dayName: 'Rabu', sessionNumber: 2, subject: 'IPS', startTime: '10:00', endTime: '11:00' },
      { date: '2026-09-30', dayName: 'Rabu', sessionNumber: 3, subject: 'B. Arab', startTime: '11:00', endTime: '12:00' },
      { date: '2026-10-01', dayName: 'Kamis', sessionNumber: 1, subject: 'B. Inggris', startTime: '08:00', endTime: '09:30' },
      { date: '2026-10-01', dayName: 'Kamis', sessionNumber: 2, subject: 'SBPK', startTime: '10:00', endTime: '11:00' },
      { date: '2026-10-01', dayName: 'Kamis', sessionNumber: 3, subject: 'Informatika', startTime: '11:00', endTime: '12:00' },
      { date: '2026-10-02', dayName: 'Jumat', sessionNumber: 1, subject: 'Hadits', startTime: '08:00', endTime: '09:30' },
      { date: '2026-10-02', dayName: 'Jumat', sessionNumber: 2, subject: 'BTQ', startTime: '10:00', endTime: '11:00' },
    ];

    const subjectSchedules: ExamSubjectScheduleItem[] = [];
    classes.forEach((cls) => {
      const room = classToRoom[cls] || 'Ruang 1';
      uniqueSessions.forEach((sess, idx) => {
        subjectSchedules.push({
          id: `subj_smp_${cls}_${sess.date}_s${sess.sessionNumber}_${idx}`,
          date: sess.date,
          dayName: sess.dayName,
          sessionNumber: sess.sessionNumber,
          startTime: sess.startTime,
          endTime: sess.endTime,
          className: cls,
          subject: sess.subject,
          roomName: room,
          isLabRequired: false,
        });
      });
    });

    const proctorSchedules: ExamProctorItem[] = CANONICAL_SMP_SLOTS.map((slot) => ({
      id: `proc_smp_${slot.date}_s${slot.sessionNumber}_r${slot.roomName.replace(/[^\d]/g, '')}`,
      date: slot.date,
      dayName: slot.dayName,
      sessionNumber: slot.sessionNumber,
      startTime: slot.startTime,
      endTime: slot.endTime,
      roomName: slot.roomName,
      className: slot.className || (slot.roomName === 'Ruang 1' ? '7A' : slot.roomName === 'Ruang 2' ? '7B' : slot.roomName === 'Ruang 3' ? '8A' : slot.roomName === 'Ruang 4' ? '8B' : '9A, 9B'),
      subject: slot.subject,
      mainProctorId: slot.proctorId,
      mainProctorName: slot.proctorName,
      educationLevel: 'SMP',
    }));

    const canonicalSubjectNames = Array.from(new Set(uniqueSessions.map((c) => c.subject)));

    return {
      id: `exam_sched_smp_${academicYear.replace(/[^\w]/g, '_')}_${examType.toLowerCase()}`,
      educationLevel: 'SMP',
      config: {
        academicYear,
        examType: examType as any,
        examTitle: `Asesmen Sumatif Tengah Semester (${examType}) SMP`,
        semester: '1',
        startDate: '2026-09-28',
        endDate: '2026-10-02',
        sessionsPerDay: 3,
        sessionSlots: [
          { sessionNumber: 1, sessionName: 'Sesi 1 (Pagi)', startTime: '08:00', endTime: '09:30' },
          { sessionNumber: 2, sessionName: 'Sesi 2 (Menjelang Siang)', startTime: '10:00', endTime: '11:00' },
          { sessionNumber: 3, sessionName: 'Sesi 3 (Siang)', startTime: '11:00', endTime: '12:00' },
        ],
        selectedClasses: classes,
        selectedSubjects: canonicalSubjectNames,
        selectedTeacherIds: Array.from(new Set(CANONICAL_SMP_SLOTS.map((s) => s.proctorId))),
        proctorsPerRoom: 1,
        excludeOwnSubject: false,
        excludeCommitteeProctor: false,
        assignBackupProctor: false,
        totalRooms: 5,
        roomFormat: 'NUMERIC',
        classRoomMapping: classToRoom,
        educationLevel: 'SMP',
        dayOverrides: [
          { date: '2026-09-28', dayName: 'Senin', sessionsCount: 2 },
          { date: '2026-09-29', dayName: 'Selasa', sessionsCount: 2 },
          { date: '2026-09-30', dayName: 'Rabu', sessionsCount: 3 },
          { date: '2026-10-01', dayName: 'Kamis', sessionsCount: 3 },
          { date: '2026-10-02', dayName: 'Jumat', sessionsCount: 2 },
        ],
      },
      subjectSchedules,
      proctorSchedules,
      summary: {
        totalDays: 5,
        totalSessions: uniqueSessions.length,
        totalClasses: classes.length,
        totalSubjects: canonicalSubjectNames.length,
        totalProctorsAssigned: proctorSchedules.length,
        averageSessionsPerTeacher: Math.round(proctorSchedules.length / 11),
      },
      isPublished: true,
      publishedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Normalizes exam schedule session hours to standard school timetable:
   * Sesi 1: 08:00 - 09:30
   * Sesi 2: 10:00 - 11:00
   * Sesi 3: 11:00 - 12:00
   */
  public static normalizeScheduleSessionTimes(schedule: ExamScheduleData): ExamScheduleData {
    if (!schedule) return schedule;

    // Do not mutate custom schedule
    if (
      schedule.config?.customSubjectProctors ||
      schedule.config?.aiCustomPrompt ||
      schedule.config?.isCustomSchedule ||
      schedule.isCustomSchedule
    ) {
      return schedule;
    }

    // For SMA, preserve canonical timetable matching physical photo strictly
    if (schedule.educationLevel === 'SMA' || schedule.config?.educationLevel === 'SMA') {
      return this.syncSmaScheduleSubjects(schedule);
    }

    const isAsasMonday = (dateStr?: string, dayName?: string) =>
      schedule.config?.examType === 'ASAS' &&
      (dateStr === '2026-12-07' || dayName?.trim().toLowerCase() === 'senin');

    const getCanonicalTimes = (sNum: number, dateStr?: string, dayName?: string) => {
      if (sNum === 1) return { startTime: '08:00', endTime: '09:30' };
      if (sNum === 2) {
        return isAsasMonday(dateStr, dayName)
          ? { startTime: '10:00', endTime: '11:30' }
          : { startTime: '10:00', endTime: '11:00' };
      }
      if (sNum === 3) return { startTime: '11:00', endTime: '12:00' };
      return null;
    };

    const updatedSlots = (schedule.config?.sessionSlots || []).map((slot) => {
      const canonical = getCanonicalTimes(slot.sessionNumber);
      if (canonical) {
        return {
          ...slot,
          startTime: canonical.startTime,
          endTime: canonical.endTime,
        };
      }
      return slot;
    });

    const updatedDayOverrides = (schedule.config?.dayOverrides || []).map((ov) => {
      if (ov.sessionSlots && ov.sessionSlots.length > 0) {
        return {
          ...ov,
          sessionSlots: ov.sessionSlots.map((s) => {
            const canonical = getCanonicalTimes(s.sessionNumber, ov.date, ov.dayName);
            return canonical ? { ...s, startTime: canonical.startTime, endTime: canonical.endTime } : s;
          }),
        };
      }
      if (isAsasMonday(ov.date, ov.dayName)) {
        return {
          ...ov,
          sessionSlots: [
            { sessionNumber: 1, sessionName: 'ASAS 1', startTime: '08:00', endTime: '09:30' },
            { sessionNumber: 2, sessionName: 'ASAS 2', startTime: '10:00', endTime: '11:30' },
          ],
        };
      }
      return ov;
    });

    const updatedSubjects = (schedule.subjectSchedules || []).map((subj) => {
      const canonical = getCanonicalTimes(subj.sessionNumber, subj.date, subj.dayName);
      if (canonical) {
        return {
          ...subj,
          startTime: canonical.startTime,
          endTime: canonical.endTime,
        };
      }
      return subj;
    });

    const updatedProctors = (schedule.proctorSchedules || []).map((p) => {
      const canonical = getCanonicalTimes(p.sessionNumber, p.date, p.dayName);
      if (canonical) {
        return {
          ...p,
          startTime: canonical.startTime,
          endTime: canonical.endTime,
        };
      }
      return p;
    });

    return {
      ...schedule,
      config: {
        ...schedule.config,
        sessionSlots: updatedSlots.length > 0 ? updatedSlots : [
          { sessionNumber: 1, sessionName: 'Sesi 1 (Pagi)', startTime: '08:00', endTime: '09:30' },
          { sessionNumber: 2, sessionName: 'Sesi 2 (Menjelang Siang)', startTime: '10:00', endTime: '11:00' },
          { sessionNumber: 3, sessionName: 'Sesi 3 (Siang)', startTime: '11:00', endTime: '12:00' },
        ],
        dayOverrides: updatedDayOverrides,
      },
      subjectSchedules: updatedSubjects,
      proctorSchedules: updatedProctors,
    };
  }

  /**
   * Retrieves saved exam schedule for a specific academic year and exam type.
   */
  public static async getSchedule(
    academicYear: string,
    examType: string,
    level?: 'SMP' | 'SMA',
    examPeriodId?: string
  ): Promise<ExamScheduleData | null> {
    let schedule: ExamScheduleData | null = null;

    // 1. Fetch from cloud provider (unless explicitly isolated by an unstored custom period key only)
    try {
      const provider = ProviderFactory.getProvider();
      const remoteSchedule = await provider.getExamSchedule(academicYear, examType, undefined, level);
      if (remoteSchedule && (!examPeriodId || remoteSchedule.config?.examPeriodId === examPeriodId)) {
        schedule = remoteSchedule;
      }
    } catch (err) {
      logger.warn('ExamScheduleRepository', 'Cloud schedule fetch error, falling back to local:', err);
    }

    // 2. Fallback to local storage
    if (!schedule) {
      try {
        const key = this.getStorageKey(academicYear, examType, level, examPeriodId);
        const raw = safeGetStorage(key);
        if (raw) {
          schedule = JSON.parse(raw);
        } else if (!examPeriodId && level === 'SMP') {
          // Fallback for SMP to legacy key without level suffix
          const legacyKey = this.getStorageKey(academicYear, examType);
          const legacyRaw = safeGetStorage(legacyKey);
          if (legacyRaw) {
            schedule = JSON.parse(legacyRaw);
          }
        }
      } catch (err) {
        logger.error('ExamScheduleRepository', 'Failed to parse exam schedule:', err);
      }
    }

    const isCustomSchedule = Boolean(
      schedule?.config?.customSubjectProctors ||
      schedule?.config?.aiCustomPrompt ||
      schedule?.config?.isCustomSchedule ||
      schedule?.isCustomSchedule
    );

    // 3. For ASAS: Return synced ASAS schedule if saved across all 7 rooms (SMP Only, zero SMA)
    if (examType.toUpperCase() === 'ASAS') {
      // Jadwal ngawas ASAS murni untuk SMP (Ruang 1 s.d. 7). Tidak ada jadwal mengawas di SMA.
      if (level === 'SMA') {
        return null;
      }
      if (schedule) {
        if (isCustomSchedule) return schedule;
        const synced = this.normalizeScheduleSessionTimes(this.syncAsasSchedule(schedule));
        const key = this.getStorageKey(academicYear, examType, 'SMP', examPeriodId);
        safeSetStorage(key, JSON.stringify(synced));
        return synced;
      }
      return null;
    }

    // 4. For SMA: Synchronize subjects when schedule exists
    if (level === 'SMA') {
      if (schedule) {
        if (isCustomSchedule) {
          return schedule;
        }
        const synced = this.normalizeScheduleSessionTimes(this.syncSmaScheduleSubjects(schedule));
        const key = this.getStorageKey(academicYear, examType, 'SMA', examPeriodId);
        safeSetStorage(key, JSON.stringify(synced));
        return synced;
      }
      return null;
    }

    // 4. For SMP: Synchronize subjects and proctor assignments when schedule exists
    if (level === 'SMP') {
      if (schedule) {
        if (isCustomSchedule) {
          return schedule;
        }
        const synced = this.normalizeScheduleSessionTimes(this.syncSmpScheduleSubjects(schedule));
        const key = this.getStorageKey(academicYear, examType, 'SMP', examPeriodId);
        safeSetStorage(key, JSON.stringify(synced));
        return synced;
      }
      return null;
    }

    if (schedule) {
      if (isCustomSchedule) {
        return schedule;
      }
      return this.normalizeScheduleSessionTimes(schedule);
    }

    return null;
  }

  /**
   * Saves or updates an exam schedule.
   */
  public static async saveSchedule(schedule: ExamScheduleData, level?: 'SMP' | 'SMA'): Promise<boolean> {
    try {
      let effectiveLevel = level || schedule.config.educationLevel || schedule.educationLevel;
      // Jadwal ASAS selalu dikunci ke level SMP (Ruang 1 s.d. 7, zero SMA)
      if (schedule.config?.examType?.toUpperCase() === 'ASAS') {
        effectiveLevel = 'SMP';
        schedule.educationLevel = 'SMP';
        if (schedule.config) schedule.config.educationLevel = 'SMP';
        const staleSmaKey = this.getStorageKey(schedule.config.academicYear, 'ASAS', 'SMA');
        try {
          if (typeof localStorage !== 'undefined' && localStorage) {
            localStorage.removeItem(staleSmaKey);
          }
        } catch {}
        memoryScheduleStore.delete(staleSmaKey);
      }
      const isCustomSchedule = Boolean(
        schedule.config?.customSubjectProctors ||
        schedule.config?.aiCustomPrompt ||
        schedule.config?.isCustomSchedule ||
        schedule.isCustomSchedule
      );

      const finalSchedule = isCustomSchedule
        ? schedule
        : this.normalizeScheduleSessionTimes(
            schedule.config?.examType === 'ASAS'
              ? this.syncAsasSchedule(schedule)
              : effectiveLevel === 'SMA'
              ? this.syncSmaScheduleSubjects(schedule)
              : effectiveLevel === 'SMP'
              ? this.syncSmpScheduleSubjects(schedule)
              : schedule
          );

      const periodId = finalSchedule.config?.examPeriodId;
      const key = this.getStorageKey(finalSchedule.config.academicYear, finalSchedule.config.examType, effectiveLevel, periodId);
      const prevRaw = safeGetStorage(key);
      safeSetStorage(key, JSON.stringify(finalSchedule));

      // Persist to Supabase Cloud Provider
      let cloudOk = false;
      try {
        const provider = ProviderFactory.getProvider();
        cloudOk = await provider.saveExamSchedule(finalSchedule, undefined, effectiveLevel);
      } catch (cloudErr) {
        logger.warn('ExamScheduleRepository', 'Failed to save schedule to cloud provider:', cloudErr);
        cloudOk = false;
      }

      if (!cloudOk) {
        if (prevRaw !== null) safeSetStorage(key, prevRaw);
        else safeRemoveStorage(key);
        return false;
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent(EXAM_SCHEDULE_UPDATED_EVENT, { detail: finalSchedule })
        );
      }
      return true;
    } catch (err) {
      logger.error('ExamScheduleRepository', 'Failed to save exam schedule:', err);
      return false;
    }
  }

  /**
   * Publishes an exam schedule to teachers, updates publication metadata, and broadcasts event.
   */
  public static async publishSchedule(
    schedule: ExamScheduleData,
    level?: 'SMP' | 'SMA'
  ): Promise<boolean> {
    schedule.isPublished = true;
    schedule.publishedAt = new Date().toISOString();
    schedule.updatedAt = new Date().toISOString();

    const saved = await this.saveSchedule(schedule, level);
    if (saved && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(EXAM_SCHEDULE_PUBLISHED_EVENT, { detail: schedule })
      );
    }
    return saved;
  }

  /**
   * Normalizes a teacher name by removing academic titles and non-alphanumeric chars for robust matching.
   */
  public static normalizeTeacherName(name?: string): string {
    if (!name) return '';
    return name
      .toLowerCase()
      .replace(/(,\s*s\.pd.*|,\s*s\.mat.*|,\s*s\.e.*|,\s*s\.i.*|,\s*g\.r.*)/gi, '')
      .replace(/[^a-z0-9]/g, ' ')
      .trim();
  }

  /**
   * Helper to retrieve all active exam duties for a teacher across both levels or specified level.
   */
  public static async getTeacherExamDuties(
    teacherIdOrName: string,
    academicYear: string,
    level?: 'SMP' | 'SMA',
    teacherFullName?: string
  ): Promise<{
    schedule: ExamScheduleData;
    duties: ExamScheduleData['proctorSchedules'];
    teacherCode?: string;
  } | null> {
    const examTypes = ['ASAS', 'ASTS'];
    const targetKey = (teacherIdOrName || '').toLowerCase().trim();
    const targetName = (teacherFullName || '').toLowerCase().trim();
    const cleanTargetName = this.normalizeTeacherName(teacherFullName || (!teacherIdOrName.startsWith('usr_') ? teacherIdOrName : ''));
    if (!targetKey && !targetName && !cleanTargetName) return null;

    // If level is not specified, aggregate duties across both SMP and SMA
    if (!level) {
      const allDuties: ExamProctorItem[] = [];
      let baseSchedule: ExamScheduleData | null = null;
      let primaryTeacherCode: string | undefined = undefined;

      for (const lvl of ['SMP', 'SMA'] as const) {
        for (const eType of examTypes) {
          const schedule = await this.getSchedule(academicYear, eType, lvl);
          if (!schedule || !schedule.proctorSchedules || schedule.proctorSchedules.length === 0) {
            continue;
          }
          if (!baseSchedule) baseSchedule = schedule;

          const duties = schedule.proctorSchedules.filter((p) => {
            const matchMainId = Boolean(targetKey && p.mainProctorId?.toLowerCase().trim() === targetKey);
            const matchSecId = Boolean(targetKey && p.secondaryProctorId?.toLowerCase().trim() === targetKey);
            const matchBackupId = Boolean(targetKey && p.backupProctorId?.toLowerCase().trim() === targetKey);

            const mainTrimmed = p.mainProctorName?.toLowerCase().trim();
            const secTrimmed = p.secondaryProctorName?.toLowerCase().trim();

            const pMainClean = this.normalizeTeacherName(p.mainProctorName);
            const pSecClean = this.normalizeTeacherName(p.secondaryProctorName);

            const matchMainName = Boolean(
              mainTrimmed && mainTrimmed.length > 2 && (
                (targetName && (mainTrimmed.includes(targetName) || targetName.includes(mainTrimmed))) ||
                (cleanTargetName && pMainClean && (pMainClean.includes(cleanTargetName) || cleanTargetName.includes(pMainClean)))
              )
            );

            const matchSecName = Boolean(
              secTrimmed && secTrimmed.length > 2 && (
                (targetName && (secTrimmed.includes(targetName) || targetName.includes(secTrimmed))) ||
                (cleanTargetName && pSecClean && (pSecClean.includes(cleanTargetName) || cleanTargetName.includes(pSecClean)))
              )
            );

            return matchMainId || matchMainName || matchSecId || matchSecName || matchBackupId;
          }).map((d) => ({
            ...d,
            educationLevel: lvl,
          }));

          if (duties.length > 0) {
            allDuties.push(...duties);

            if (!primaryTeacherCode) {
              // Try canonical global code first
              const canonicalCode = resolveCanonicalProctorCodeStr(teacherFullName || teacherIdOrName, teacherIdOrName);
              if (canonicalCode) {
                primaryTeacherCode = canonicalCode;
              } else {
                const allProctorNames = Array.from(
                  new Set(schedule.proctorSchedules.map((p) => p.mainProctorName.trim()))
                ).sort((a, b) => a.localeCompare(b, 'id'));
                const idx = allProctorNames.findIndex((n) => {
                  const nTrim = n.toLowerCase().trim();
                  const nClean = this.normalizeTeacherName(n);
                  return (
                    (targetName && nTrim.length > 2 && (nTrim.includes(targetName) || targetName.includes(nTrim))) ||
                    (cleanTargetName && nClean.length > 2 && (nClean.includes(cleanTargetName) || cleanTargetName.includes(nClean)))
                  );
                });
                if (idx !== -1) primaryTeacherCode = String(idx + 1).padStart(2, '0');
              }
            }
          }
        }
      }

      if (allDuties.length > 0 && baseSchedule) {
        allDuties.sort((a, b) => {
          const dateCmp = a.date.localeCompare(b.date);
          if (dateCmp !== 0) return dateCmp;
          return a.sessionNumber - b.sessionNumber;
        });
        return {
          schedule: baseSchedule,
          duties: allDuties,
          teacherCode: primaryTeacherCode,
        };
      }
      return null;
    }

    // Specific single level requested
    for (const eType of examTypes) {
      const schedule = await this.getSchedule(academicYear, eType, level);
      if (!schedule || !schedule.proctorSchedules || schedule.proctorSchedules.length === 0) {
        continue;
      }

      const duties = schedule.proctorSchedules.filter((p) => {
        const matchMainId = Boolean(targetKey && p.mainProctorId?.toLowerCase().trim() === targetKey);
        const matchSecId = Boolean(targetKey && p.secondaryProctorId?.toLowerCase().trim() === targetKey);
        const matchBackupId = Boolean(targetKey && p.backupProctorId?.toLowerCase().trim() === targetKey);

        const mainTrimmed = p.mainProctorName?.toLowerCase().trim();
        const secTrimmed = p.secondaryProctorName?.toLowerCase().trim();

        const pMainClean = this.normalizeTeacherName(p.mainProctorName);
        const pSecClean = this.normalizeTeacherName(p.secondaryProctorName);

        const matchMainName = Boolean(
          mainTrimmed && mainTrimmed.length > 2 && (
            (targetName && (mainTrimmed.includes(targetName) || targetName.includes(mainTrimmed))) ||
            (cleanTargetName && pMainClean && (pMainClean.includes(cleanTargetName) || cleanTargetName.includes(pMainClean)))
          )
        );

        const matchSecName = Boolean(
          secTrimmed && secTrimmed.length > 2 && (
            (targetName && (secTrimmed.includes(targetName) || targetName.includes(secTrimmed))) ||
            (cleanTargetName && pSecClean && (pSecClean.includes(cleanTargetName) || cleanTargetName.includes(pSecClean)))
          )
        );

        return matchMainId || matchMainName || matchSecId || matchSecName || matchBackupId;
      }).map((d) => ({
        ...d,
        educationLevel: level,
      }));

      if (duties.length > 0) {
        // Derive deterministic teacher code matching canonical schedule
        const canonicalSlots = level === 'SMA' ? CANONICAL_SMA_SLOTS : CANONICAL_SMP_SLOTS;
        const matchedCanonical = canonicalSlots.find((s) => {
          const sTrim = s.proctorName.toLowerCase().trim();
          const sClean = this.normalizeTeacherName(s.proctorName);
          return (
            (targetName && sTrim.length > 2 && (sTrim.includes(targetName) || targetName.includes(sTrim))) ||
            (cleanTargetName && sClean.length > 2 && (sClean.includes(cleanTargetName) || cleanTargetName.includes(sClean)))
          );
        });

        const allProctorNames = Array.from(
          new Set(schedule.proctorSchedules.map((p) => p.mainProctorName.trim()))
        ).sort((a, b) => a.localeCompare(b, 'id'));
        const idx = allProctorNames.findIndex((n) => {
          const nTrim = n.toLowerCase().trim();
          const nClean = this.normalizeTeacherName(n);
          return (
            (targetName && nTrim.length > 2 && (nTrim.includes(targetName) || targetName.includes(nTrim))) ||
            (cleanTargetName && nClean.length > 2 && (nClean.includes(cleanTargetName) || cleanTargetName.includes(nClean)))
          );
        });
        const fallbackCode = idx !== -1 ? String(idx + 1).padStart(2, '0') : undefined;
        // Canonical global code takes priority over both canonical-slot and sequential fallback
        const canonicalGlobalCode = resolveCanonicalProctorCodeStr(teacherFullName || teacherIdOrName, teacherIdOrName);
        const teacherCode = canonicalGlobalCode ?? matchedCanonical?.proctorCode ?? fallbackCode;

        return {
          schedule,
          duties,
          teacherCode,
        };
      }
    }

    return null;
  }

  /**
   * Diagnoses cross-level proctor conflicts between SMP and SMA schedules.
   * Compares each session where the same teacher is scheduled simultaneously in both schools.
   */
  public static detectCrossLevelProctorConflicts(
    smpSchedule: ExamScheduleData | null,
    smaSchedule: ExamScheduleData | null
  ): CrossLevelConflictItem[] {
    if (!smpSchedule || !smaSchedule) return [];

    const conflicts: CrossLevelConflictItem[] = [];

    // Distinct teachers across SMP canonical roster to compute free teachers
    const allSmpTeachers = Array.from(
      new Map(
        CANONICAL_SMP_SLOTS.map((s) => [
          s.proctorId || this.normalizeTeacherName(s.proctorName),
          { userId: s.proctorId, fullName: s.proctorName, smpCode: s.proctorCode },
        ])
      ).values()
    );

    (smaSchedule.proctorSchedules || []).forEach((smaSlot) => {
      const smaTeacherClean = this.normalizeTeacherName(smaSlot.mainProctorName);
      if (!smaTeacherClean) return;

      const overlappingSmpSlots = (smpSchedule.proctorSchedules || []).filter(
        (smpSlot) =>
          (smpSlot.date === smaSlot.date || smpSlot.dayName.toLowerCase() === smaSlot.dayName.toLowerCase()) &&
          smpSlot.sessionNumber === smaSlot.sessionNumber
      );

      overlappingSmpSlots.forEach((smpSlot) => {
        const smpTeacherClean = this.normalizeTeacherName(smpSlot.mainProctorName);
        const isSameTeacher =
          (smaSlot.mainProctorId && smpSlot.mainProctorId && smaSlot.mainProctorId === smpSlot.mainProctorId) ||
          smaTeacherClean === smpTeacherClean ||
          (smaTeacherClean.length >= 4 && smpTeacherClean.length >= 4 && (smaTeacherClean.includes(smpTeacherClean) || smpTeacherClean.includes(smaTeacherClean)));

        if (isSameTeacher) {
          // Identify teachers who are completely free during this session in both schools
          const busyIdsOrNames = new Set<string>();
          overlappingSmpSlots.forEach((s) => {
            busyIdsOrNames.add(s.mainProctorId);
            busyIdsOrNames.add(this.normalizeTeacherName(s.mainProctorName));
          });
          busyIdsOrNames.add(smaSlot.mainProctorId);
          busyIdsOrNames.add(smaTeacherClean);

          const freeTeachers = allSmpTeachers.filter((t) => {
            const tNorm = this.normalizeTeacherName(t.fullName);
            return !busyIdsOrNames.has(t.userId) && !busyIdsOrNames.has(tNorm);
          });

          const smpCanonical = CANONICAL_SMP_SLOTS.find(
            (c) =>
              (c.date === smpSlot.date || c.dayName.toLowerCase() === smpSlot.dayName.toLowerCase()) &&
              c.sessionNumber === smpSlot.sessionNumber &&
              c.roomName === smpSlot.roomName
          );
          const smaCanonical = CANONICAL_SMA_SLOTS.find(
            (c) =>
              (c.date === smaSlot.date || c.dayName.toLowerCase() === smaSlot.dayName.toLowerCase()) &&
              c.sessionNumber === smaSlot.sessionNumber
          );

          conflicts.push({
            dayName: smaSlot.dayName,
            date: smaSlot.date,
            sessionNumber: smaSlot.sessionNumber,
            timeRange: `${smaSlot.startTime || '09:30'} - ${smaSlot.endTime || '11:00'}`,
            teacherId: smaSlot.mainProctorId,
            teacherName: smaSlot.mainProctorName,
            smpDuty: {
              roomName: smpSlot.roomName,
              className: smpSlot.className || '-',
              subject: smpSlot.subject,
              proctorCode: smpCanonical?.proctorCode || '08',
            },
            smaDuty: {
              roomName: smaSlot.roomName,
              className: smaSlot.className || '10, 11, 12',
              subject: smaSlot.subject,
              proctorCode: smaCanonical?.proctorCode || '05',
            },
            availableReplacementTeachers: freeTeachers,
          });
        }
      });
    });

    return conflicts;
  }

  /**
   * Deletes an exam schedule.
   */
  public static async deleteSchedule(
    academicYear: string,
    examType: string,
    level?: 'SMP' | 'SMA',
    examPeriodId?: string
  ): Promise<boolean> {
    const key = this.getStorageKey(academicYear, examType, level, examPeriodId);
    const prevRaw = safeGetStorage(key);
    const legacyKey = !examPeriodId && (level === 'SMP' || !level) ? this.getStorageKey(academicYear, examType) : null;
    const prevLegacyRaw = legacyKey ? safeGetStorage(legacyKey) : null;

    try {
      safeRemoveStorage(key);

      // Clean legacy key if SMP or unspecified
      if (legacyKey) {
        safeRemoveStorage(legacyKey);
      }

      // Delete from Supabase Cloud Provider
      let cloudOk = false;
      try {
        const provider = ProviderFactory.getProvider();
        cloudOk = await provider.deleteExamSchedule(academicYear, examType, undefined, level);
      } catch (cloudErr) {
        logger.warn('ExamScheduleRepository', 'Failed to delete schedule from cloud provider:', cloudErr);
        cloudOk = false;
      }

      if (!cloudOk) {
        if (prevRaw !== null) safeSetStorage(key, prevRaw);
        if (legacyKey && prevLegacyRaw !== null) safeSetStorage(legacyKey, prevLegacyRaw);
        return false;
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent(EXAM_SCHEDULE_UPDATED_EVENT, { detail: null })
        );
      }
      return true;
    } catch (err) {
      logger.error('ExamScheduleRepository', 'Failed to delete exam schedule:', err);
      if (prevRaw !== null) safeSetStorage(key, prevRaw);
      if (legacyKey && prevLegacyRaw !== null) safeSetStorage(legacyKey, prevLegacyRaw);
      return false;
    }
  }

  /**
   * Exports both Exam Subject Schedule and Teacher Proctor Roster to a professional multi-sheet Excel workbook.
   */
  public static exportToExcel(schedule: ExamScheduleData): void {
    const appSettings = useSettingsStore.getState().settings;
    const effectiveLevel = schedule.config.educationLevel || schedule.educationLevel;
    const detectedLevels = new Set<'SMP' | 'SMA'>();
    (schedule.config.selectedClasses || []).forEach((cls) => {
      if (cls && !/^ruang\s*\d+$/i.test(cls.trim())) {
        detectedLevels.add(resolveSchoolLevel(cls, effectiveLevel));
      }
    });
    (schedule.proctorSchedules || []).forEach((p) => {
      if (p.educationLevel === 'SMP' || p.educationLevel === 'SMA') {
        detectedLevels.add(p.educationLevel);
      } else if (p.className && !/^ruang\s*\d+$/i.test(p.className.trim())) {
        detectedLevels.add(resolveSchoolLevel(p.className, effectiveLevel));
      }
    });

    let defaultInstitution = 'SMP Terpadu Al-Ittihadiyah & SMA Terpadu As Salaam';
    if (detectedLevels.has('SMP') && detectedLevels.has('SMA')) {
      defaultInstitution = 'SMP Terpadu Al-Ittihadiyah & SMA Terpadu As Salaam';
    } else if (effectiveLevel === 'SMP' && !detectedLevels.has('SMA')) {
      defaultInstitution = 'SMP Terpadu Al-Ittihadiyah';
    } else if (effectiveLevel === 'SMA' && !detectedLevels.has('SMP')) {
      defaultInstitution = 'SMA Terpadu As Salaam';
    }
    const institutionName = appSettings.institution_name || defaultInstitution;

    const { config, subjectSchedules, proctorSchedules } = schedule;

    const levelDisplay =
      detectedLevels.has('SMP') && detectedLevels.has('SMA')
        ? 'SMP & SMA'
        : effectiveLevel || '';

    // --- SHEET 1: JADWAL UJIAN MAPEL SISWA ---
    const subjectRows: (string | number)[][] = [
      [institutionName.toUpperCase()],
      [`JADWAL UJIAN MATA PELAJARAN — ${config.examTitle || config.examType}${levelDisplay ? ` (${levelDisplay})` : ''}`],
      [`Tahun Ajaran: ${config.academicYear} | Semester: ${config.semester}`],
      [`Periode Pelaksanaan: ${config.startDate} s.d. ${config.endDate}`],
      [''],
      [
        'No',
        'Hari',
        'Tanggal',
        'Sesi',
        'Waktu',
        'Kelas / Rombel',
        'Mata Pelajaran',
        'Ruangan',
      ],
    ];

    subjectSchedules.forEach((item, idx) => {
      subjectRows.push([
        idx + 1,
        item.dayName,
        item.date,
        `Sesi ${item.sessionNumber}`,
        `${item.startTime} - ${item.endTime}`,
        item.className,
        item.subject,
        item.roomName || 'Ruang 1',
      ]);
    });

    const subjectWs = XLSX.utils.aoa_to_sheet(subjectRows);
    subjectWs['!cols'] = [
      { wch: 6 },  // No
      { wch: 12 }, // Hari
      { wch: 14 }, // Tanggal
      { wch: 10 }, // Sesi
      { wch: 16 }, // Waktu
      { wch: 16 }, // Kelas
      { wch: 28 }, // Mata Pelajaran
      { wch: 22 }, // Keterangan
    ];

    // --- SHEET 2: JADWAL PENGAWAS GURU ---
    const proctorRows: (string | number)[][] = [
      [institutionName.toUpperCase()],
      [`JADWAL TUGAS MENGAWAS UJIAN GURU — ${config.examTitle || config.examType}${levelDisplay ? ` (${levelDisplay})` : ''}`],
      [`Tahun Ajaran: ${config.academicYear} | Semester: ${config.semester}`],
      [''],
      [
        'No',
        'Hari',
        'Tanggal',
        'Sesi',
        'Waktu',
        'Ruangan / Kelas',
        'Mata Pelajaran',
        'Pengawas Utama',
        'Pengawas Cadangan / Piket',
      ],
    ];

    proctorSchedules.forEach((item, idx) => {
      proctorRows.push([
        idx + 1,
        item.dayName,
        item.date,
        `Sesi ${item.sessionNumber}`,
        `${item.startTime} - ${item.endTime}`,
        `${item.roomName} (${item.className})`,
        item.subject,
        item.mainProctorName,
        item.backupProctorName || '-',
      ]);
    });

    const proctorWs = XLSX.utils.aoa_to_sheet(proctorRows);
    proctorWs['!cols'] = [
      { wch: 6 },  // No
      { wch: 12 }, // Hari
      { wch: 14 }, // Tanggal
      { wch: 10 }, // Sesi
      { wch: 16 }, // Waktu
      { wch: 18 }, // Ruangan
      { wch: 26 }, // Mata Pelajaran
      { wch: 28 }, // Pengawas Utama
      { wch: 28 }, // Pengawas Cadangan
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, subjectWs, `Jadwal Ujian ${effectiveLevel || 'Mapel'}`);
    XLSX.utils.book_append_sheet(wb, proctorWs, `Jadwal Pengawas ${effectiveLevel || 'Guru'}`);

    const levelStr = effectiveLevel ? `_${effectiveLevel}` : '';
    const filename = `Jadwal_${config.examType}${levelStr}_${config.academicYear.replace('/', '-')}.xlsx`.replace(/\s+/g, '_');
    XLSX.writeFile(wb, filename);
  }
}
