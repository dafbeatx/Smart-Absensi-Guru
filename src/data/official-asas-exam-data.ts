/**
 * SMART ABSENSI GURU — DATA RESMI DOKUMEN ADMINISTRASI UJIAN ASAS 2026/2027
 * Sumber kanonik: Daftar_Hadir_Peserta_ASAS_2026-2027_A4 & KARTU_ASAS_SINKRON.xlsx
 * - Ruang 01–05: SMP Terpadu Al-Ittihadiyah (101 peserta, 13-0820-001 s.d. 13-0820-101)
 * - Ruang 06: Gabungan SMP (20 peserta, 13-0820-102 s.d. 13-0820-121) + SMA (3 peserta, 13-0820-021 s.d. 13-0820-023)
 * - Ruang 07: SMA Terpadu Assalam (20 peserta, 13-0820-001 s.d. 13-0820-020)
 */

import type { ExamScheduleData } from '../types/exam-schedule.types';

export interface AsasRoomStudentEntry {
  urut: number;
  participantNumber: string;
  fullName: string;
  gender: 'L' | 'P';
  className: 'SMP' | 'SMA';
}

export type AsasRoomVariant = 'SMP' | 'MIXED' | 'SMA';

export const ASAS_SMP_INSTITUTION_NAME = 'SMP TERPADU AL-ITTIHADIYAH';
export const ASAS_SMA_INSTITUTION_NAME = 'SMA TERPADU ASSALAM';
export const ASAS_MIXED_INSTITUTION_NAME = 'SMP TERPADU AL-ITTIHADIYAH / SMA TERPADU ASSALAM';
export const ASAS_UNIFIED_INSTITUTION_NAME = 'SMP TERPADU AL-ITTIHADIYAH & SMA TERPADU ASSALAM';

export const OFFICIAL_ASAS_ROSTER_SUBJECTS_BY_VARIANT: Record<AsasRoomVariant, string[]> = {
  SMP: ['PAI & BP', 'IPA', 'MTK', 'Pancasila', 'B. Arab', 'B. Indo', 'IPS', 'SBPK', 'B. Ingg', 'Informatika', 'Hadits', 'BK'],
  MIXED: ['PAI & BP', 'IPA', 'MTK', 'Pancasila', 'B. Arab', 'B. Indo', 'IPS / Akuntansi', 'SBPK / Ekonomi', 'B. Ingg', 'Informatika', 'Hadits', 'BK'],
  SMA: ['PAI & BP', 'IPA', 'MTK', 'Pancasila', 'B. Arab', 'B. Indo', 'Akuntansi', 'Ekonomi', 'B. Ingg', 'Informatika', 'Hadits', 'BK'],
};

export const OFFICIAL_ASAS_SUMMARY_SUBJECTS_BY_VARIANT: Record<AsasRoomVariant, string[]> = {
  SMP: [
    'PAI & BP',
    'IPA',
    'Matematika',
    'Pendidikan Pancasila',
    'Bahasa Arab',
    'Bahasa Indonesia',
    'IPS',
    'SBPK',
    'Bahasa Inggris',
    'Informatika',
    'Hadits',
    'BK',
  ],
  MIXED: [
    'PAI & BP',
    'IPA',
    'Matematika',
    'Pendidikan Pancasila',
    'Bahasa Arab',
    'Bahasa Indonesia',
    'IPS / Akuntansi',
    'SBPK / Ekonomi',
    'Bahasa Inggris',
    'Informatika',
    'Hadits',
    'BK',
  ],
  SMA: [
    'PAI & BP',
    'IPA',
    'Matematika',
    'Pendidikan Pancasila',
    'Bahasa Arab',
    'Bahasa Indonesia',
    'Akuntansi',
    'Ekonomi',
    'Bahasa Inggris',
    'Informatika',
    'Hadits',
    'BK',
  ],
};

export const OFFICIAL_ASAS_ROOM_STUDENTS: Record<string, AsasRoomStudentEntry[]> = {
  'Ruang 01': [
    { urut: 1, participantNumber: '13-0820-001', fullName: 'ADIBA KHANZSA AZ-ZAHRA', gender: 'P', className: 'SMP' },
    { urut: 2, participantNumber: '13-0820-002', fullName: 'AMANDA HASNA MIRZA', gender: 'P', className: 'SMP' },
    { urut: 3, participantNumber: '13-0820-003', fullName: 'ABILA YAZID', gender: 'L', className: 'SMP' },
    { urut: 4, participantNumber: '13-0820-004', fullName: 'ANDIKA PRATAMA', gender: 'L', className: 'SMP' },
    { urut: 5, participantNumber: '13-0820-005', fullName: 'AFTHAR SYAKIL', gender: 'L', className: 'SMP' },
    { urut: 6, participantNumber: '13-0820-006', fullName: 'BILQIS AINUNNISA', gender: 'P', className: 'SMP' },
    { urut: 7, participantNumber: '13-0820-007', fullName: 'ADRIAN PUTRA NUGRAHA', gender: 'L', className: 'SMP' },
    { urut: 8, participantNumber: '13-0820-008', fullName: 'ARIIQ SAFWAN ALBARRA', gender: 'L', className: 'SMP' },
    { urut: 9, participantNumber: '13-0820-009', fullName: 'AKBAR AZHI MUGHNI', gender: 'L', className: 'SMP' },
    { urut: 10, participantNumber: '13-0820-010', fullName: 'CASKIA APRILIAN', gender: 'P', className: 'SMP' },
    { urut: 11, participantNumber: '13-0820-011', fullName: 'AFNAN SYAKIR AZZAKWAN', gender: 'L', className: 'SMP' },
    { urut: 12, participantNumber: '13-0820-012', fullName: 'AZPIA MAULUDIN ILHAM', gender: 'L', className: 'SMP' },
    { urut: 13, participantNumber: '13-0820-013', fullName: 'AL-DAFI PUTRA ASYABANI', gender: 'L', className: 'SMP' },
    { urut: 14, participantNumber: '13-0820-014', fullName: 'FAKIH SIROJUL MUFTHI', gender: 'L', className: 'SMP' },
    { urut: 15, participantNumber: '13-0820-015', fullName: 'FAIRUZ PRASETYA', gender: 'L', className: 'SMP' },
    { urut: 16, participantNumber: '13-0820-016', fullName: 'CARISA CANIA MARYAM', gender: 'P', className: 'SMP' },
    { urut: 17, participantNumber: '13-0820-017', fullName: 'DELISA QEREN SURFINA', gender: 'P', className: 'SMP' },
    { urut: 18, participantNumber: '13-0820-018', fullName: 'FARDAN HANIF', gender: 'L', className: 'SMP' },
    { urut: 19, participantNumber: '13-0820-019', fullName: 'FARIZ ABQORI', gender: 'L', className: 'SMP' },
    { urut: 20, participantNumber: '13-0820-020', fullName: 'FATURRAHMAN RANGGA', gender: 'L', className: 'SMP' },
  ],
  'Ruang 02': [
    { urut: 1, participantNumber: '13-0820-021', fullName: 'FITRIANI AZZAHRA', gender: 'P', className: 'SMP' },
    { urut: 2, participantNumber: '13-0820-022', fullName: 'KIRANA AURA ANWARUDIN', gender: 'P', className: 'SMP' },
    { urut: 3, participantNumber: '13-0820-023', fullName: 'FAUZI FADILAH', gender: 'L', className: 'SMP' },
    { urut: 4, participantNumber: '13-0820-024', fullName: 'FITRA RAMADHAN', gender: 'L', className: 'SMP' },
    { urut: 5, participantNumber: '13-0820-025', fullName: 'GIBRAN SYAIR', gender: 'L', className: 'SMP' },
    { urut: 6, participantNumber: '13-0820-026', fullName: 'NAJWA NUR FADILLAH', gender: 'P', className: 'SMP' },
    { urut: 7, participantNumber: '13-0820-027', fullName: 'FERDIANSYAH', gender: 'L', className: 'SMP' },
    { urut: 8, participantNumber: '13-0820-028', fullName: 'M. AZKA PRATAMA', gender: 'L', className: 'SMP' },
    { urut: 9, participantNumber: '13-0820-029', fullName: 'HANIFAH AL-QUSYARI', gender: 'L', className: 'SMP' },
    { urut: 10, participantNumber: '13-0820-030', fullName: 'NATASYA KHOLIFAH', gender: 'P', className: 'SMP' },
    { urut: 11, participantNumber: '13-0820-031', fullName: 'LEONEL PUTRA PRATAMA', gender: 'L', className: 'SMP' },
    { urut: 12, participantNumber: '13-0820-032', fullName: 'M. AINUL YAQIN', gender: 'L', className: 'SMP' },
    { urut: 13, participantNumber: '13-0820-033', fullName: 'HILYA HIMMATUL ALIYAH', gender: 'P', className: 'SMP' },
    { urut: 14, participantNumber: '13-0820-034', fullName: 'LUTHFI ADITIA', gender: 'L', className: 'SMP' },
    { urut: 15, participantNumber: '13-0820-035', fullName: 'M. ALFIN', gender: 'L', className: 'SMP' },
    { urut: 16, participantNumber: '13-0820-036', fullName: 'IFHAM FATHAR MUBAROK', gender: 'L', className: 'SMP' },
    { urut: 17, participantNumber: '13-0820-037', fullName: 'KEISHA PUTRI ELIANA', gender: 'P', className: 'SMP' },
    { urut: 18, participantNumber: '13-0820-038', fullName: 'M. AKBAR NURRIZKI', gender: 'L', className: 'SMP' },
    { urut: 19, participantNumber: '13-0820-039', fullName: 'M. SAEPUL AMRI', gender: 'L', className: 'SMP' },
    { urut: 20, participantNumber: '13-0820-040', fullName: 'KINARA AZZAHRA', gender: 'P', className: 'SMP' },
  ],
  'Ruang 03': [
    { urut: 1, participantNumber: '13-0820-041', fullName: 'M. ARDHIANSYAH', gender: 'L', className: 'SMP' },
    { urut: 2, participantNumber: '13-0820-042', fullName: 'RADISTI PUTRI', gender: 'P', className: 'SMP' },
    { urut: 3, participantNumber: '13-0820-043', fullName: 'M. FIRDAUS AKBAR', gender: 'L', className: 'SMP' },
    { urut: 4, participantNumber: '13-0820-044', fullName: 'M. SANDI ALFATIH', gender: 'L', className: 'SMP' },
    { urut: 5, participantNumber: '13-0820-045', fullName: 'M. IBNU ZIKRA', gender: 'L', className: 'SMP' },
    { urut: 6, participantNumber: '13-0820-046', fullName: 'RIZKA LIANA HAKIM', gender: 'P', className: 'SMP' },
    { urut: 7, participantNumber: '13-0820-047', fullName: 'M. GIBRAN AL HABSYI', gender: 'L', className: 'SMP' },
    { urut: 8, participantNumber: '13-0820-048', fullName: 'M. AKMALLUDIN MAULANA', gender: 'L', className: 'SMP' },
    { urut: 9, participantNumber: '13-0820-049', fullName: 'M. MILAN AZKA', gender: 'L', className: 'SMP' },
    { urut: 10, participantNumber: '13-0820-050', fullName: 'SANTIKA', gender: 'P', className: 'SMP' },
    { urut: 11, participantNumber: '13-0820-051', fullName: 'M. KHOIRUL AZAM', gender: 'L', className: 'SMP' },
    { urut: 12, participantNumber: '13-0820-052', fullName: 'M. AQIEL ARDHABILLY', gender: 'L', className: 'SMP' },
    { urut: 13, participantNumber: '13-0820-053', fullName: 'M. RIDWAN AULAH', gender: 'L', className: 'SMP' },
    { urut: 14, participantNumber: '13-0820-054', fullName: 'M. RAKA ADITIA', gender: 'L', className: 'SMP' },
    { urut: 15, participantNumber: '13-0820-055', fullName: 'M. NURDIN', gender: 'L', className: 'SMP' },
    { urut: 16, participantNumber: '13-0820-056', fullName: 'M. HAMDAN ZULFAN', gender: 'L', className: 'SMP' },
    { urut: 17, participantNumber: '13-0820-057', fullName: 'M. NABIEL ALQARANI', gender: 'L', className: 'SMP' },
    { urut: 18, participantNumber: '13-0820-058', fullName: 'MARVHEL PUTRA IHSANUL ALIM', gender: 'L', className: 'SMP' },
    { urut: 19, participantNumber: '13-0820-059', fullName: 'M. RAFFA', gender: 'L', className: 'SMP' },
    { urut: 20, participantNumber: '13-0820-060', fullName: 'M. RIAN', gender: 'L', className: 'SMP' },
  ],
  'Ruang 04': [
    { urut: 1, participantNumber: '13-0820-061', fullName: 'NAIRA RUBIATUL HIKMAH', gender: 'P', className: 'SMP' },
    { urut: 2, participantNumber: '13-0820-062', fullName: 'SITI RUKOYAH', gender: 'P', className: 'SMP' },
    { urut: 3, participantNumber: '13-0820-063', fullName: 'M. ADWA AL FATAH', gender: 'L', className: 'SMP' },
    { urut: 4, participantNumber: '13-0820-064', fullName: 'M. RAFFA JULYANA', gender: 'L', className: 'SMP' },
    { urut: 5, participantNumber: '13-0820-065', fullName: 'NAZMA MARATUN SOLIHAH', gender: 'P', className: 'SMP' },
    { urut: 6, participantNumber: '13-0820-066', fullName: 'SUCI RAHMAWATI', gender: 'P', className: 'SMP' },
    { urut: 7, participantNumber: '13-0820-067', fullName: 'M. ALFAZRI', gender: 'L', className: 'SMP' },
    { urut: 8, participantNumber: '13-0820-068', fullName: 'REVAN AL ASQOLANI', gender: 'L', className: 'SMP' },
    { urut: 9, participantNumber: '13-0820-069', fullName: 'SELA MUTIA NUR AZIMAH', gender: 'P', className: 'SMP' },
    { urut: 10, participantNumber: '13-0820-070', fullName: 'TASYIRA AFIFAH', gender: 'P', className: 'SMP' },
    { urut: 11, participantNumber: '13-0820-071', fullName: 'GALIH HAKIKI', gender: 'L', className: 'SMP' },
    { urut: 12, participantNumber: '13-0820-072', fullName: 'M. SYAHRUL ADI PUTRA', gender: 'L', className: 'SMP' },
    { urut: 13, participantNumber: '13-0820-073', fullName: 'SHIRIN FATINA JASMIN', gender: 'P', className: 'SMP' },
    { urut: 14, participantNumber: '13-0820-074', fullName: 'M. HAFIDZ TRI HENDRIAWAN', gender: 'L', className: 'SMP' },
    { urut: 15, participantNumber: '13-0820-075', fullName: 'NAZRUL ILHAM', gender: 'L', className: 'SMP' },
    { urut: 16, participantNumber: '13-0820-076', fullName: 'SITI NADIPATUL MALA', gender: 'P', className: 'SMP' },
    { urut: 17, participantNumber: '13-0820-077', fullName: 'M. ILHAM AZZIKRA', gender: 'L', className: 'SMP' },
    { urut: 18, participantNumber: '13-0820-078', fullName: 'RIDHO PERMANA', gender: 'L', className: 'SMP' },
    { urut: 19, participantNumber: '13-0820-079', fullName: 'SYADATUN NISA', gender: 'P', className: 'SMP' },
    { urut: 20, participantNumber: '13-0820-080', fullName: 'M. KAHRIL ZIBRAN', gender: 'L', className: 'SMP' },
  ],
  'Ruang 05': [
    { urut: 1, participantNumber: '13-0820-081', fullName: 'TASYA NURASRI SETIAWAN', gender: 'P', className: 'SMP' },
    { urut: 2, participantNumber: '13-0820-082', fullName: 'WANDA INDRIANI', gender: 'P', className: 'SMP' },
    { urut: 3, participantNumber: '13-0820-083', fullName: 'M. MUSYAF IKRAMUDDIN', gender: 'L', className: 'SMP' },
    { urut: 4, participantNumber: '13-0820-084', fullName: 'SONAJI', gender: 'L', className: 'SMP' },
    { urut: 5, participantNumber: '13-0820-085', fullName: 'VIODORA SYHAKILA NUR ZAFIRA', gender: 'P', className: 'SMP' },
    { urut: 6, participantNumber: '13-0820-086', fullName: 'YOLA AULIA', gender: 'P', className: 'SMP' },
    { urut: 7, participantNumber: '13-0820-087', fullName: 'M. RIZAL PRATAMA', gender: 'L', className: 'SMP' },
    { urut: 8, participantNumber: '13-0820-088', fullName: 'SYARIF ALAMSYAH', gender: 'L', className: 'SMP' },
    { urut: 9, participantNumber: '13-0820-089', fullName: 'ZAHROFAL MAULA', gender: 'P', className: 'SMP' },
    { urut: 10, participantNumber: '13-0820-090', fullName: 'YUNA HANDAYANI', gender: 'P', className: 'SMP' },
    { urut: 11, participantNumber: '13-0820-091', fullName: 'M. ZIBAN AL-ABROR', gender: 'L', className: 'SMP' },
    { urut: 12, participantNumber: '13-0820-092', fullName: 'WILDAN KHOER BASUKI', gender: 'L', className: 'SMP' },
    { urut: 13, participantNumber: '13-0820-093', fullName: 'NAFIL KHAIRIL', gender: 'L', className: 'SMP' },
    { urut: 14, participantNumber: '13-0820-094', fullName: 'RATU SITI MAGHFIROH', gender: 'P', className: 'SMP' },
    { urut: 15, participantNumber: '13-0820-095', fullName: 'ROMADHONI', gender: 'L', className: 'SMP' },
    { urut: 16, participantNumber: '13-0820-096', fullName: 'SITI HANNA', gender: 'P', className: 'SMP' },
    { urut: 17, participantNumber: '13-0820-097', fullName: 'SATRIA AQILA', gender: 'L', className: 'SMP' },
    { urut: 18, participantNumber: '13-0820-098', fullName: 'YUGATA RADHAN', gender: 'L', className: 'SMP' },
    { urut: 19, participantNumber: '13-0820-099', fullName: 'SYAHRUL FAUZAN', gender: 'L', className: 'SMP' },
    { urut: 20, participantNumber: '13-0820-100', fullName: 'YUSUF SAPUTRA', gender: 'L', className: 'SMP' },
    { urut: 21, participantNumber: '13-0820-101', fullName: 'M. NAZRIL', gender: 'L', className: 'SMP' },
  ],
  'Ruang 06': [
    { urut: 1, participantNumber: '13-0820-102', fullName: 'ADELIA ZAFIRAH BILQIZ', gender: 'P', className: 'SMP' },
    { urut: 2, participantNumber: '13-0820-103', fullName: 'AJENG ALIFATUL KHOIR', gender: 'P', className: 'SMP' },
    { urut: 3, participantNumber: '13-0820-104', fullName: 'ALIKA SAYLA INDRILIAWAN', gender: 'P', className: 'SMP' },
    { urut: 4, participantNumber: '13-0820-105', fullName: 'AMANDA SINTA RAHMAN', gender: 'P', className: 'SMP' },
    { urut: 5, participantNumber: '13-0820-106', fullName: 'AZZAHRA ASHILA ROHMAH', gender: 'P', className: 'SMP' },
    { urut: 6, participantNumber: '13-0820-107', fullName: 'BERYL CALLYSTA AL VINA', gender: 'P', className: 'SMP' },
    { urut: 7, participantNumber: '13-0820-108', fullName: 'FUJI HIKMAH', gender: 'P', className: 'SMP' },
    { urut: 8, participantNumber: '13-0820-109', fullName: 'NAJWA PUTRI AZ ZAHWA', gender: 'P', className: 'SMP' },
    { urut: 9, participantNumber: '13-0820-110', fullName: 'NASYWA AULIUL KAMILAH', gender: 'P', className: 'SMP' },
    { urut: 10, participantNumber: '13-0820-111', fullName: 'NENDEN SEKAR ARUM', gender: 'P', className: 'SMP' },
    { urut: 11, participantNumber: '13-0820-112', fullName: 'PUTRI HAFSOH RABANI', gender: 'P', className: 'SMP' },
    { urut: 12, participantNumber: '13-0820-113', fullName: 'RAHMA NUR ALIPAH', gender: 'P', className: 'SMP' },
    { urut: 13, participantNumber: '13-0820-114', fullName: 'REFNA NAPISA', gender: 'P', className: 'SMP' },
    { urut: 14, participantNumber: '13-0820-115', fullName: 'RENI KEYLA', gender: 'P', className: 'SMP' },
    { urut: 15, participantNumber: '13-0820-116', fullName: 'SALWA NAILATUL PUTRI', gender: 'P', className: 'SMP' },
    { urut: 16, participantNumber: '13-0820-117', fullName: 'SEPTI MUJIANTI', gender: 'P', className: 'SMP' },
    { urut: 17, participantNumber: '13-0820-118', fullName: 'SIFA NURKHALIFAH', gender: 'P', className: 'SMP' },
    { urut: 18, participantNumber: '13-0820-119', fullName: 'SITI NAJWA AL ZAJIRA', gender: 'P', className: 'SMP' },
    { urut: 19, participantNumber: '13-0820-120', fullName: 'SYARIFA LUTFIANA', gender: 'P', className: 'SMP' },
    { urut: 20, participantNumber: '13-0820-121', fullName: 'TIYA APRIYANI', gender: 'P', className: 'SMP' },
    { urut: 21, participantNumber: '13-0820-021', fullName: 'QUENNESA SABANIAH HARYANI (SMA)', gender: 'P', className: 'SMA' },
    { urut: 22, participantNumber: '13-0820-022', fullName: 'WINARSIH TRINIFISKA PUTRI (SMA)', gender: 'P', className: 'SMA' },
    { urut: 23, participantNumber: '13-0820-023', fullName: 'ZAKI AHMAD ALFARIZKI (SMA)', gender: 'L', className: 'SMA' },
  ],
  'Ruang 07': [
    { urut: 1, participantNumber: '13-0820-001', fullName: 'ARNESTA HADIWINATA', gender: 'P', className: 'SMA' },
    { urut: 2, participantNumber: '13-0820-002', fullName: 'AWULIA SOLIHATUN ZAHWA', gender: 'P', className: 'SMA' },
    { urut: 3, participantNumber: '13-0820-003', fullName: 'EVIANA', gender: 'P', className: 'SMA' },
    { urut: 4, participantNumber: '13-0820-004', fullName: 'FAHIRA', gender: 'P', className: 'SMA' },
    { urut: 5, participantNumber: '13-0820-005', fullName: 'HAYATUSSIFA', gender: 'P', className: 'SMA' },
    { urut: 6, participantNumber: '13-0820-006', fullName: 'INTAN CAHYANI PUTRI', gender: 'P', className: 'SMA' },
    { urut: 7, participantNumber: '13-0820-007', fullName: 'KESSYA SIFAUR ROHMAH', gender: 'P', className: 'SMA' },
    { urut: 8, participantNumber: '13-0820-008', fullName: 'M. FAZRIL FATURRAHMAN', gender: 'L', className: 'SMA' },
    { urut: 9, participantNumber: '13-0820-009', fullName: 'M. RIZKY ZAELANI', gender: 'L', className: 'SMA' },
    { urut: 10, participantNumber: '13-0820-010', fullName: 'M. SAYYID AGIL', gender: 'L', className: 'SMA' },
    { urut: 11, participantNumber: '13-0820-011', fullName: 'M. TAHFIDZ', gender: 'L', className: 'SMA' },
    { urut: 12, participantNumber: '13-0820-012', fullName: 'MUTIARA', gender: 'P', className: 'SMA' },
    { urut: 13, participantNumber: '13-0820-013', fullName: 'NAZWATUNNISA', gender: 'P', className: 'SMA' },
    { urut: 14, participantNumber: '13-0820-014', fullName: 'NIHAWANDA NADZIRA', gender: 'P', className: 'SMA' },
    { urut: 15, participantNumber: '13-0820-015', fullName: 'NUR AZIZAH SOBIHAH', gender: 'P', className: 'SMA' },
    { urut: 16, participantNumber: '13-0820-016', fullName: 'NYIMAS RANI', gender: 'P', className: 'SMA' },
    { urut: 17, participantNumber: '13-0820-017', fullName: 'PUTRI WIEKE', gender: 'P', className: 'SMA' },
    { urut: 18, participantNumber: '13-0820-018', fullName: 'SANDRA PUTRI', gender: 'P', className: 'SMA' },
    { urut: 19, participantNumber: '13-0820-019', fullName: 'SILFIA RANI', gender: 'P', className: 'SMA' },
    { urut: 20, participantNumber: '13-0820-020', fullName: 'SITI NUR ASIAH', gender: 'P', className: 'SMA' },
  ],
};

export function isAsasExamSchedule(scheduleData?: ExamScheduleData | null): boolean {
  return scheduleData?.config?.examType?.trim().toUpperCase() === 'ASAS';
}

function parseAsasRoomNumber(roomName?: string): number {
  return parseInt((roomName || '').replace(/[^\d]/g, ''), 10) || 0;
}

/**
 * Resolves whether an ASAS student row belongs to SMA or SMP based on className or `(SMA)` suffix.
 */
export function isAsasSmaStudent(st: { className?: string; fullName?: string }): boolean {
  const cls = (st.className || '').trim().toUpperCase();
  if (cls === 'SMA' || /^10|^11|^12/.test(cls)) return true;
  if (cls === 'SMP') return false;
  return /\(SMA\)/i.test(st.fullName || '');
}

/**
 * Resolves room variant for ASAS documents:
 * - Ruang 01–05: 'SMP'
 * - Ruang 06: 'MIXED' when levelScope is 'ALL'/undefined, or 'SMP'/'SMA' when filtered
 * - Ruang 07: 'SMA'
 */
export function getAsasRoomVariant(
  roomName: string,
  levelScope?: 'ALL' | 'SMP' | 'SMA',
  students?: Array<{ className?: string; fullName?: string }>
): AsasRoomVariant {
  if (levelScope === 'SMP') return 'SMP';
  if (levelScope === 'SMA') return 'SMA';

  const roomNum = parseAsasRoomNumber(roomName);
  if (students && students.length > 0) {
    const hasSma = students.some(isAsasSmaStudent);
    const hasSmp = students.some((s) => !isAsasSmaStudent(s));
    if (hasSma && hasSmp) return 'MIXED';
    if (hasSma) return 'SMA';
    if (hasSmp) return 'SMP';
  }

  if (roomNum === 7) return 'SMA';
  if (roomNum === 6) return 'MIXED';
  return 'SMP';
}

export function getAsasRoomInstitutionName(
  roomName: string,
  levelScope?: 'ALL' | 'SMP' | 'SMA',
  students?: Array<{ className?: string; fullName?: string }>
): string {
  const variant = getAsasRoomVariant(roomName, levelScope, students);
  if (variant === 'MIXED') return ASAS_MIXED_INSTITUTION_NAME;
  if (variant === 'SMA') return ASAS_SMA_INSTITUTION_NAME;
  return ASAS_SMP_INSTITUTION_NAME;
}

export function getAsasSubjectsForRoom(
  roomName: string,
  levelScope?: 'ALL' | 'SMP' | 'SMA',
  students?: Array<{ className?: string; fullName?: string }>
): string[] {
  const variant = getAsasRoomVariant(roomName, levelScope, students);
  return [...OFFICIAL_ASAS_ROSTER_SUBJECTS_BY_VARIANT[variant]];
}

export function getAsasSummarySubjects(levelScope?: 'ALL' | 'SMP' | 'SMA'): string[] {
  const variant: AsasRoomVariant =
    levelScope === 'SMP' ? 'SMP' : levelScope === 'SMA' ? 'SMA' : 'MIXED';
  return [...OFFICIAL_ASAS_SUMMARY_SUBJECTS_BY_VARIANT[variant]];
}

/**
 * Resolves per-room Wednesday subjects in ASAS Handover documents (IPS vs Akuntansi, SBPK vs Ekonomi).
 */
export function getAsasHandoverSubjectOverride(
  roomName: string,
  dateStr: string,
  sessionNumber: number,
  fallbackSubject: string,
  levelScope?: 'ALL' | 'SMP' | 'SMA',
  students?: Array<{ className?: string; fullName?: string }>
): string {
  if (dateStr !== '2026-12-09') return fallbackSubject;
  const variant = getAsasRoomVariant(roomName, levelScope, students);

  if (sessionNumber === 2) {
    if (variant === 'SMP') return 'IPS';
    if (variant === 'MIXED') return 'IPS / Akuntansi';
    return 'Akuntansi';
  }
  if (sessionNumber === 3) {
    if (variant === 'SMP') return 'SBPK';
    if (variant === 'MIXED') return 'SBPK / Ekonomi';
    return 'Ekonomi';
  }
  return fallbackSubject;
}

export function filterAsasRoomStudentsByScope<T extends { className?: string; fullName?: string }>(
  students: T[],
  levelScope?: 'ALL' | 'SMP' | 'SMA'
): T[] {
  if (levelScope === 'SMP') return students.filter((s) => !isAsasSmaStudent(s));
  if (levelScope === 'SMA') return students.filter((s) => isAsasSmaStudent(s));
  return students;
}
