/**
 * SMART ABSENSI GURU - ORAL EXAM (PENILAIAN UJIAN LISAN) TEST SUITE
 * Suite 52: Verifikasi lengkap kalkulasi penilaian, kriteria predikat resmi,
 * persistensi repositori, dan generator ekspor HTML cetak fisik.
 */

import {
  calculateDirectScorePredicate,
  calculateCriteriaAverageAndPredicate,
  calculateOralExamSummaryStats,
  getOralExamPeriodStatus,
  isStudentOralExamCompleted,
  resolveDefaultOralExamDate,
  summarizeStudentBtqScopes,
} from '../../utils/oral-exam-scoring.utils';
import { OralExamRepository } from '../../repositories/OralExamRepository';
import { OralExamAssignmentRepository } from '../../repositories/OralExamAssignmentRepository';
import { unzipSync, strFromU8 } from 'fflate';
import { OralExamExportService } from '../../lib/oral-exam-export.lib';
import {
  OralExamDocxService,
  buildOralExamSessionFromAssignment,
  buildSessionsFromAssignments,
  resolveOralExamAttendanceDescriptor,
} from '../../lib/oral-exam-docx.lib';
import {
  ORAL_EXAM_OFFICIAL_GROUPS,
  findMatchingOfficialOralGroup,
  getDefaultOralExamAssignments,
  findAssignmentsForTeacher,
  hydrateOralExamAssignmentsWithTeachers,
  reconcileMissingOfficialOralExamStudents,
  reconcileOfficialOralExamSessions,
  resolveAssignmentDisplayForUser,
} from '../../data/oral-exam-groups';
import { ProviderFactory } from '../../providers/provider-factory';
import { MockProvider } from '../../providers/mock-provider.service';
import { AutoUpdateService } from '../auto-update.service';
import { setServerSupabaseClient, resetServerSupabaseClient } from '../../../api/_shared/session-auth';
import { handleSaveOralExamAssignments } from '../../../api/_shared/exam-admin-settings';
import {
  handleListOralExamSessions,
  handleSaveOralExamSession,
  handleDeleteOralExamSession,
} from '../../../api/_shared/oral-exam-cloud';
import {
  getEffectiveStudentBtqScope,
  getEffectiveSubjectScope,
  getOralExamSessionTrack,
  ORAL_EXAM_SCHEDULE_DAYS,
  ORAL_EXAM_SCHEDULE_LABEL,
  type OralExamSession,
  type OralExamAssignment,
} from '../../types/oral-exam.types';
import type { UserProfile } from '../../types/database.types';
import type { TestResultItem } from '../test-runner.service';

export const runOralExamAssessmentTestSuite = async (): Promise<{
  passed: number;
  failed: number;
  results: TestResultItem[];
}> => {
  const results: TestResultItem[] = [];
  let passed = 0;
  let failed = 0;

  const assert = (testName: string, condition: boolean, details?: string) => {
    if (condition) {
      passed++;
      results.push({ testName, status: 'PASS', details });
    } else {
      failed++;
      results.push({ testName, status: 'FAIL', details });
    }
  };

  // =========================================================================
  // Test 1: Model 1 (BTQ & Hafalan) - Kalkulasi Predikat Nilai Langsung
  // Kriteria: A: 91-100, B: 81-90, C: 61-80, D: 0-60
  // =========================================================================
  assert(
    'Model A: Nilai 95 menghasilkan Predikat A (Sangat Baik)',
    calculateDirectScorePredicate(95) === 'A',
    `Hasil: ${calculateDirectScorePredicate(95)}`
  );

  assert(
    'Model A: Nilai batas 91 menghasilkan Predikat A',
    calculateDirectScorePredicate(91) === 'A',
    `Hasil: ${calculateDirectScorePredicate(91)}`
  );

  assert(
    'Model A: Nilai 85 dan 81 menghasilkan Predikat B (Baik)',
    calculateDirectScorePredicate(85) === 'B' && calculateDirectScorePredicate(81) === 'B',
    `Hasil: ${calculateDirectScorePredicate(85)}, ${calculateDirectScorePredicate(81)}`
  );

  assert(
    'Model A: Nilai 75 dan 61 menghasilkan Predikat C (Cukup)',
    calculateDirectScorePredicate(75) === 'C' && calculateDirectScorePredicate(61) === 'C',
    `Hasil: ${calculateDirectScorePredicate(75)}, ${calculateDirectScorePredicate(61)}`
  );

  assert(
    'Model A: Nilai 60 dan 25 menghasilkan Predikat D (Perlu Bimbingan)',
    calculateDirectScorePredicate(60) === 'D' && calculateDirectScorePredicate(25) === 'D',
    `Hasil: ${calculateDirectScorePredicate(60)}, ${calculateDirectScorePredicate(25)}`
  );

  assert(
    'Model A: Nilai null / undefined aman mengembalikan null',
    calculateDirectScorePredicate(null) === null && calculateDirectScorePredicate(undefined) === null,
    'Null safety checked'
  );

  // =========================================================================
  // Test 2: Penilaian Langsung 3 Kriteria (Rata-rata Skala 0-100 & Predikat A/B/C/D)
  // =========================================================================
  const critA = calculateCriteriaAverageAndPredicate([95, 92, 90]); // sum 277 / 3 = 92.33 -> 92 (A)
  assert(
    '3 Kriteria: Nilai [95, 92, 90] menghasilkan Rata-rata 92, Predikat A, dan lengkap 3/3',
    critA.isComplete && critA.filledCount === 3 && critA.averageScore === 92 && critA.predicate === 'A',
    `Complete: ${critA.isComplete}, Avg: ${critA.averageScore}, Pred: ${critA.predicate}`
  );

  const critB = calculateCriteriaAverageAndPredicate([85, 85, 80]); // sum 250 / 3 = 83.33 -> 83 (B)
  assert(
    '3 Kriteria: Nilai [85, 85, 80] menghasilkan Rata-rata 83 dan Predikat B',
    critB.isComplete && critB.averageScore === 83 && critB.predicate === 'B',
    `Avg: ${critB.averageScore}, Pred: ${critB.predicate}`
  );

  const critC = calculateCriteriaAverageAndPredicate([70, 75, 65]); // 70 (C)
  assert(
    '3 Kriteria: Nilai [70, 75, 65] menghasilkan Rata-rata 70 dan Predikat C',
    critC.isComplete && critC.averageScore === 70 && critC.predicate === 'C',
    `Avg: ${critC.averageScore}, Pred: ${critC.predicate}`
  );

  const critD = calculateCriteriaAverageAndPredicate([50, 55, 60]); // 55 (D)
  assert(
    '3 Kriteria: Nilai [50, 55, 60] menghasilkan Rata-rata 55 dan Predikat D',
    critD.isComplete && critD.averageScore === 55 && critD.predicate === 'D',
    `Avg: ${critD.averageScore}, Pred: ${critD.predicate}`
  );

  const critPartial = calculateCriteriaAverageAndPredicate([90, 80, null]);
  assert(
    '3 Kriteria Parsial: [90, 80, null] menghitung sementara 85 (B) dan menandai belum lengkap (2/3)',
    !critPartial.isComplete &&
      critPartial.filledCount === 2 &&
      critPartial.averageScore === 85 &&
      critPartial.predicate === 'B',
    `Complete: ${critPartial.isComplete}, Filled: ${critPartial.filledCount}, Avg: ${critPartial.averageScore}`
  );

  const critClamped = calculateCriteriaAverageAndPredicate([120, -10, 90]); // clamped [100, 0, 90] -> avg 63 (C)
  const critEmpty = calculateCriteriaAverageAndPredicate([null, undefined, null]);
  assert(
    '3 Kriteria Batas & Null: Input di luar rentang 0-100 dijaga [0..100] dan kosong aman mengembalikan null',
    critClamped.isComplete &&
      critClamped.scores[0] === 100 &&
      critClamped.scores[1] === 0 &&
      critClamped.averageScore === 63 &&
      critClamped.predicate === 'C' &&
      critEmpty.filledCount === 0 &&
      critEmpty.averageScore === null &&
      critEmpty.predicate === null,
    `ClampedAvg: ${critClamped.averageScore}, EmptyAvg: ${critEmpty.averageScore}`
  );

  // =========================================================================
  // Test 3–13: Repository Cloud Persistence via ProviderFactory, Admin Setup,
  // Guru Siap Pakai, Staff Sync, & Supabase API RBAC Verification
  // =========================================================================
  const prevProvider = ProviderFactory.getProvider();
  const mockProv = new MockProvider();
  ProviderFactory.setProvider(mockProv);

  try {
    const testSession: OralExamSession = {
      id: `session_test_${Date.now()}`,
      templateType: 'BTQ_HAFALAN',
      criteriaLabels: ['Tajwid & Makhraj', 'Kelancaran Bacaan', 'Hafalan & Adab'],
      title: 'Ujian Lisan BTQ & Tahfidz Terpadu',
      academicYear: '2026/2027',
      semester: 'GANJIL',
      examinerName: 'Ibu Mira Nurdianti, S.Pd',
      roomNumber: 'Ruang 01',
      className: '7A',
      date: '2026-10-12',
      totalQuestions: 3,
      students: [
        {
          studentId: 'st_1',
          studentName: 'Muhammad Nabiel Alqarani',
          className: '7A',
          btqCriteria: [94, 92, 90],
          btqScore: 92,
          btqPredicate: 'A',
          hafalanCriteria: [85, 86, 84],
          hafalanScore: 85,
          hafalanPredicate: 'B',
        },
        {
          studentId: 'st_2',
          studentName: 'Sela Mutia Nur Azimah',
          className: '7A',
          btqCriteria: [78, 80, 76],
          btqScore: 78,
          btqPredicate: 'C',
          hafalanCriteria: [60, 62, 58],
          hafalanScore: 60,
          hafalanPredicate: 'D',
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const saved = await OralExamRepository.saveSession(testSession, 'MOCK_TOKEN');
    assert(
      'Repository: Berhasil menyimpan sesi penilaian ujian lisan melalui Provider Cloud',
      saved.id === testSession.id,
      `Saved ID: ${saved.id}`
    );

    const found = await OralExamRepository.getSessionById(testSession.id, '2026/2027', 'MOCK_TOKEN');
    assert(
      'Repository: Berhasil mengambil sesi berdasarkan ID secara akurat',
      found !== null && found.students.length === 2 && found.students[0].btqScore === 92,
      `Found student count: ${found?.students.length}`
    );

    const allFiltered = await OralExamRepository.getAllSessions('2026/2027', 'MOCK_TOKEN');
    assert(
      'Repository: Filter berdasarkan tahun ajaran 2026/2027 berfungsi',
      allFiltered.some((s) => s.id === testSession.id),
      `Count 2026/2027: ${allFiltered.length}`
    );

    // =========================================================================
    // Test 4: Kalkulasi Statistik Ringkasan Sesi
    // =========================================================================
    const stats = calculateOralExamSummaryStats(testSession.students, false);
    assert(
      'Statistik: Menghitung total siswa, rata-rata BTQ (85) dan Hafalan (73) serta distribusi predikat',
      stats.totalStudents === 2 &&
        stats.completedStudents === 2 &&
        stats.averageScore1 === 85 && // (92 + 78) / 2 = 85
        stats.averageScore2 === 73 && // (85 + 60) / 2 = 72.5 -> 73
        stats.gradeDistribution.A === 1 &&
        stats.gradeDistribution.B === 1 &&
        stats.gradeDistribution.C === 1 &&
        stats.gradeDistribution.D === 1,
      `Avg1: ${stats.averageScore1}, Avg2: ${stats.averageScore2}`
    );

    // =========================================================================
    // Test 5: Generator HTML Cetak Resmi Berstandar Sekolah
    // =========================================================================
    const printHtmlBtq = OralExamExportService.generatePrintHtml(testSession);
    assert(
      'Generator HTML BTQ 3 Kriteria: Memuat Kop Resmi, Nama Penguji, 3 Kriteria BTQ, Skala 0-100, dan Siswa',
      printHtmlBtq.includes('SMP TERPADU AL-ITTIHADIYAH') &&
        printHtmlBtq.includes('Ibu Mira Nurdianti, S.Pd') &&
        printHtmlBtq.includes('Muhammad Nabiel Alqarani') &&
        printHtmlBtq.includes('KRITERIA PENILAIAN UJIAN LISAN (3 KRITERIA • SKALA 0 – 100)') &&
        printHtmlBtq.includes('Tajwid &amp; Makhraj') &&
        printHtmlBtq.includes('Kelancaran Bacaan') &&
        printHtmlBtq.includes('Hafalan &amp; Adab') &&
        printHtmlBtq.includes('Mengetahui'),
      'Template HTML BTQ 3 kriteria terverifikasi'
    );

    const bahasaSession: OralExamSession = {
      ...testSession,
      id: `session_bahasa_${Date.now()}`,
      templateType: 'BAHASA_INGGRIS_ARAB',
      criteriaLabels: ['Pelafalan', 'Kelancaran', 'Pemahaman & Kosakata'],
      examinerName: 'Ibu Septi Nur Aeni, S.E',
      students: [
        {
          studentId: 'st_1',
          studentName: 'Adiba Khansa Az-Zahra',
          className: '7A',
          englishCriteria: [95, 92, 95],
          englishScore: 94,
          englishPredicate: 'A',
          englishAssessed: true,
          arabicCriteria: [84, 85, 86],
          arabicScore: 85,
          arabicPredicate: 'B',
          arabicAssessed: true,
        },
      ],
    };

    const printHtmlBahasa = OralExamExportService.generatePrintHtml(bahasaSession);
    assert(
      'Generator HTML Bahasa 3 Kriteria: Memuat 3 Kriteria Bahasa Inggris & Arab tanpa kolom 15 butir soal',
      printHtmlBahasa.includes('BAHASA INGGRIS (3 KRITERIA)') &&
        printHtmlBahasa.includes('BAHASA ARAB (3 KRITERIA)') &&
        printHtmlBahasa.includes('Pelafalan') &&
        printHtmlBahasa.includes('Kelancaran') &&
        printHtmlBahasa.includes('Pemahaman &amp; Kosakata') &&
        !printHtmlBahasa.includes('15 BUTIR SOAL') &&
        !printHtmlBahasa.includes('14 – 15 Benar') &&
        printHtmlBahasa.includes('Ibu Septi Nur Aeni, S.E'),
      'Template HTML Bahasa 3 kriteria terverifikasi'
    );

    // Cleanup test session
    await OralExamRepository.deleteSession(testSession.id, 'MOCK_TOKEN');
    await OralExamRepository.deleteSession(bahasaSession.id, 'MOCK_TOKEN');

    assert(
      'Repository: Berhasil menghapus sesi pengujian secara bersih',
      (await OralExamRepository.getSessionById(testSession.id, '2026/2027', 'MOCK_TOKEN')) === null,
      'Session cleanup verified'
    );

    // =========================================================================
    // Test 6: 12 Kelompok Penguji Resmi (121 SMP + 24 SMA per Jalur) & Auto-Matching
    // =========================================================================
    const totalOfficialGroupStudents = ORAL_EXAM_OFFICIAL_GROUPS.reduce(
      (acc, grp) => acc + grp.students.length,
      0
    );
    const uniqueOfficialStudentsCount = new Set(
      ORAL_EXAM_OFFICIAL_GROUPS.flatMap((grp) =>
        grp.students.map((st) => st.studentName.trim().toLowerCase())
      )
    ).size;
    const matchAdi = findMatchingOfficialOralGroup('Adi Prastyo, S.Pd');
    const matchAdiRealProfile = findMatchingOfficialOralGroup('Adi Prasetyo, S.Pd., G.r');
    const matchAsrof = findMatchingOfficialOralGroup('Qodiatul Asrof Ramadhoni, S.E., G.r');
    const matchFarhan = findMatchingOfficialOralGroup('Farhan Sopian Sahid, S.Pd.I');

    const freshDefaultsForCheck = getDefaultOralExamAssignments('2026/2027');
    const defaultAsrof = freshDefaultsForCheck.find((g) => g.id === 'oral_grp_11_asrof');
    const defaultFarhan = freshDefaultsForCheck.find((g) => g.id === 'oral_grp_12_farhan');
    const defaultAdi = freshDefaultsForCheck.find((g) => g.id === 'oral_grp_01_adi');

    const legacyAdiCloud = freshDefaultsForCheck.map((g) =>
      g.id === 'oral_grp_01_adi'
        ? {
            ...g,
            examinerName: 'Adi Prastyo, S.Pd',
            updatedAt: '2026-11-29T10:00:00.000Z',
            students: g.students.filter((st) => st.studentName !== 'Gibran Syair Ramadhan'),
          }
        : g
    );
    const reconciledLegacy = reconcileMissingOfficialOralExamStudents(legacyAdiCloud);
    const reconciledAdi = reconciledLegacy.find((g) => g.id === 'oral_grp_01_adi');

    const postCutoffCustomAdi = legacyAdiCloud.map((g) =>
      g.id === 'oral_grp_01_adi'
        ? { ...g, examinerName: 'Adi Prasetyo, S.Pd', updatedAt: '2026-12-01T08:00:00.000Z' }
        : g
    );
    const untouchedCustomAdi = reconcileMissingOfficialOralExamStudents(postCutoffCustomAdi).find(
      (g) => g.id === 'oral_grp_01_adi'
    );

    const asrofNames = new Set((matchAsrof?.students || []).map((s) => s.studentName.trim().toLowerCase()));
    const farhanNames = new Set((matchFarhan?.students || []).map((s) => s.studentName.trim().toLowerCase()));
    const smaSetsIdentical =
      asrofNames.size === 24 &&
      farhanNames.size === 24 &&
      Array.from(asrofNames).every((n) => farhanNames.has(n)) &&
      asrofNames.has('fadli adriansyah') &&
      matchAsrof?.students[3]?.studentName === 'Fadli Adriansyah' &&
      matchFarhan?.students[3]?.studentName === 'Fadli Adriansyah';

    assert(
      'Official Groups: 12 kelompok penguji (121 SMP + 24 SMA Bahasa Qodiatul Asrof + 24 SMA BTQ Farhan) & backfill aman untuk cloud lama',
      ORAL_EXAM_OFFICIAL_GROUPS.length === 12 &&
        totalOfficialGroupStudents === 169 &&
        uniqueOfficialStudentsCount === 145 &&
        Boolean(matchAdi && matchAdi.roomNumber === 'Ruang 01' && matchAdi.students.length === 12) &&
        Boolean(matchAdiRealProfile && matchAdiRealProfile.id === 'oral_grp_01_adi') &&
        Boolean(
          matchAdi?.students.some(
            (s) => s.studentId === 'oral_grp_01_adi_s12' && s.studentName === 'Gibran Syair Ramadhan'
          )
        ) &&
        Boolean(
          reconciledAdi &&
            reconciledAdi.students.length === 12 &&
            reconciledAdi.examinerName === 'Adi Prasetyo, S.Pd'
        ) &&
        Boolean(untouchedCustomAdi && untouchedCustomAdi.students.length === 11) &&
        Boolean(
          matchAsrof &&
            matchAsrof.className === 'SMA' &&
            matchAsrof.examinerName === 'Qodiatul Asrof Ramadhoni, S.E' &&
            matchAsrof.students.length === 24
        ) &&
        Boolean(matchFarhan && matchFarhan.className === 'SMA' && matchFarhan.students.length === 24) &&
        smaSetsIdentical &&
        defaultAsrof?.examTracks.length === 1 &&
        defaultAsrof.examTracks[0] === 'BAHASA' &&
        defaultAsrof.bahasaScope === 'ENGLISH_ONLY' &&
        defaultFarhan?.examTracks.length === 1 &&
        defaultFarhan.examTracks[0] === 'BTQ' &&
        defaultFarhan.btqScope === 'BTQ_ONLY' &&
        defaultAdi?.examTracks.length === 2,
      `Groups=${ORAL_EXAM_OFFICIAL_GROUPS.length}, TotalAssign=${totalOfficialGroupStudents}, Unique=${uniqueOfficialStudentsCount}, Asrof=${defaultAsrof?.examTracks.join('/')}:${matchAsrof?.students.length}, Farhan=${defaultFarhan?.examTracks.join('/')}:${matchFarhan?.students.length}`
    );

    // =========================================================================
    // Test 7: Pemisahan Track BAHASA vs BTQ & Scope Terpisah (ENGLISH_ONLY / BTQ_ONLY)
    // =========================================================================
    const englishOnlySession = await OralExamRepository.createNewSession(
      {
        templateType: 'BAHASA_INGGRIS_ARAB',
        subjectScope: 'ENGLISH_ONLY',
        groupId: 'oral_grp_11_asrof',
        title: 'Ujian Lisan Bahasa Inggris - SMA',
        academicYear: '2026/2027',
        semester: 'GANJIL',
        examinerName: 'Qodiatul Asrof Ramadoni, S.E',
        roomNumber: 'Ruang SMA',
        className: 'SMA',
        date: '2026-11-27',
        students: [
          { studentId: 'sma_1', studentName: 'Arnesta Hadiwinata', className: 'SMA' },
          { studentId: 'sma_2', studentName: 'Muhamad Tahfidz', className: 'SMA' },
        ],
      },
      'MOCK_TOKEN'
    );

    // Nilai hanya Bahasa Inggris 3 kriteria lengkap pada siswa 1; siswa 2 baru isi 2/3 kriteria pada Arab
    englishOnlySession.students[0].englishCriteria = [95, 90, 92];
    englishOnlySession.students[0].englishScore = 92;
    englishOnlySession.students[0].englishPredicate = 'A';
    englishOnlySession.students[0].englishAssessed = true;
    // Walaupun siswa 2 memiliki arabicAssessed, di scope ENGLISH_ONLY tidak dihitung selesai
    englishOnlySession.students[1].arabicCriteria = [80, 80, 80];
    englishOnlySession.students[1].arabicAssessed = true;
    englishOnlySession.students[1].arabicScore = 80;
    await OralExamRepository.saveSession(englishOnlySession, 'MOCK_TOKEN');

    const engScopeStats = calculateOralExamSummaryStats(
      englishOnlySession.students,
      true,
      getEffectiveSubjectScope(englishOnlySession)
    );
    const btqOnlySession = await OralExamRepository.createNewSession(
      {
        templateType: 'BTQ_HAFALAN',
        subjectScope: 'BTQ_ONLY',
        title: 'Ujian Lisan BTQ - Kelas 7',
        academicYear: '2026/2027',
        semester: 'GANJIL',
        examinerName: 'Adi Prastyo, S.Pd',
        roomNumber: 'Ruang 01',
        className: '7',
        date: '2026-11-27',
        students: [
          { studentId: 'k7_1', studentName: 'Afhtar Shakil', className: '7' },
          { studentId: 'k7_2', studentName: 'Akbar Azhi Mughni', className: '7' },
        ],
      },
      'MOCK_TOKEN'
    );
    btqOnlySession.students[0].btqCriteria = [94, 96, 92];
    btqOnlySession.students[0].btqScore = 94;
    btqOnlySession.students[0].btqPredicate = 'A';
    // Siswa kedua baru 2 dari 3 kriteria -> belum terhitung lengkap
    btqOnlySession.students[1].btqCriteria = [88, 90, null];
    btqOnlySession.students[1].btqScore = 89;
    btqOnlySession.students[1].btqPredicate = 'B';
    await OralExamRepository.saveSession(btqOnlySession, 'MOCK_TOKEN');

    assert(
      'Track Separation: BAHASA vs BTQ terpisah tegas, dan ENGLISH_ONLY / BTQ_ONLY mewajibkan 3/3 kriteria lengkap',
      getOralExamSessionTrack(englishOnlySession) === 'BAHASA' &&
        getOralExamSessionTrack(btqOnlySession) === 'BTQ' &&
        isStudentOralExamCompleted(englishOnlySession.students[0], 'BAHASA_INGGRIS_ARAB', 'ENGLISH_ONLY') === true &&
        isStudentOralExamCompleted(englishOnlySession.students[1], 'BAHASA_INGGRIS_ARAB', 'ENGLISH_ONLY') === false &&
        engScopeStats.completedStudents === 1 &&
        engScopeStats.averageScore1 === 92 &&
        isStudentOralExamCompleted(btqOnlySession.students[0], 'BTQ_HAFALAN', 'BTQ_ONLY') === true &&
        isStudentOralExamCompleted(btqOnlySession.students[1], 'BTQ_HAFALAN', 'BTQ_ONLY') === false,
      `TrackEng=${getOralExamSessionTrack(englishOnlySession)}, TrackBtq=${getOralExamSessionTrack(btqOnlySession)}, Completed=${engScopeStats.completedStudents}`
    );

    // =========================================================================
    // Test 8: Ekspor HTML Fokus Scope & Dukungan Kelas SMA
    // =========================================================================
    const engOnlyHtml = OralExamExportService.generatePrintHtml(englishOnlySession);
    const btqOnlyHtml = OralExamExportService.generatePrintHtml(btqOnlySession);

    await OralExamRepository.deleteSession(englishOnlySession.id, 'MOCK_TOKEN');
    await OralExamRepository.deleteSession(btqOnlySession.id, 'MOCK_TOKEN');

    assert(
      'Export Focused Scope & SMA: HTML ENGLISH_ONLY tidak memuat kolom Arab + memakai Ruang SMA; HTML BTQ_ONLY tidak memuat kolom Hafalan',
      engOnlyHtml.includes('BAHASA INGGRIS') &&
        !engOnlyHtml.includes('BAHASA ARAB') &&
        engOnlyHtml.includes('Ruang SMA') &&
        engOnlyHtml.includes('SMA TERPADU AS SALAAM') &&
        engOnlyHtml.includes(ORAL_EXAM_SCHEDULE_LABEL) &&
        btqOnlyHtml.includes('BTQ') &&
        !btqOnlyHtml.includes('HAFALAN'),
      `HasEng=${engOnlyHtml.includes('BAHASA INGGRIS')}, NoArab=${!engOnlyHtml.includes('BAHASA ARAB')}, HasSma=${engOnlyHtml.includes('SMA TERPADU AS SALAAM')}, NoHaf=${!btqOnlyHtml.includes('HAFALAN')}`
    );
    // 9a: Default 12 assignments from official groups
    const defaultAssignments = getDefaultOralExamAssignments('2026/2027');

    // 9b: Server endpoint RBAC check + DB upsert verification
    const upsertedKv: Array<{ key: string; value: string }> = [];
    const fakeServerDb = {
      from: (table: string) => {
        const chain: any = {
          select: () => chain,
          eq: () => chain,
          in: () => chain,
          limit: () => Promise.resolve({ data: [], error: null }),
          upsert: (row: { key: string; value: string }) => {
            if (table === 'system_settings') upsertedKv.push(row);
            return Promise.resolve({ error: null });
          },
          then: (resolve: any, reject?: any) => Promise.resolve({ data: [], error: null }).then(resolve, reject),
        };
        return chain;
      },
    };

    let forbiddenStatus = 0;
    let adminSaveStatus = 0;
    try {
      setServerSupabaseClient(fakeServerDb);
      const guruAttempt = await handleSaveOralExamAssignments(
        { academicYear: '2026/2027', assignments: defaultAssignments },
        {
          ok: true,
          userId: 'usr_guru_only',
          role: 'GURU',
          sessionId: 'sess_test_guru',
          user: {
            id: 'usr_guru_only',
            nip: null,
            full_name: 'Guru Penguji',
            role: 'GURU',
            position: 'Guru',
            avatar_url: null,
            phone_number: null,
          },
        }
      );
      forbiddenStatus = guruAttempt.status;

      const adminAttempt = await handleSaveOralExamAssignments(
        { academicYear: '2026/2027', assignments: defaultAssignments },
        {
          ok: true,
          userId: 'usr_admin_1',
          role: 'ADMIN',
          sessionId: 'sess_test_admin',
          user: {
            id: 'usr_admin_1',
            nip: null,
            full_name: 'Administrator',
            role: 'ADMIN',
            position: 'Admin',
            avatar_url: null,
            phone_number: null,
          },
        }
      );
      adminSaveStatus = adminAttempt.status;
    } finally {
      resetServerSupabaseClient();
    }

    // 9c: Repository round-trip via MockProvider
    const customAssignment: OralExamAssignment = {
      id: 'assign_custom_uji',
      examinerUserId: 'usr_guru_khusus_99',
      examinerName: 'Ust. Ahmad Fauzi, M.Pd',
      examinerNpp: '19880101',
      roomNumber: 'Ruang 07',
      className: '8B',
      examTracks: ['BAHASA'],
      bahasaScope: 'ENGLISH_ONLY',
      btqScope: 'BOTH',
      bahasaCriteria: ['Pronunciation', 'Fluency', 'Comprehension'],
      btqCriteria: ['Tajwid', 'Makhraj', 'Adab'],
      students: [
        { studentId: 'st_a1', studentName: 'Abila Yazid Rizaki', className: '8B' },
        { studentId: 'st_a2', studentName: 'Adrian Putra Nugraha', className: '8B' },
      ],
      academicYear: '2026/2027',
      isActive: true,
      updatedAt: new Date().toISOString(),
    };
    const inactiveAssignment: OralExamAssignment = {
      ...customAssignment,
      id: 'assign_inactive_uji',
      examinerUserId: 'usr_guru_nonaktif',
      examinerName: 'Guru Nonaktif',
      isActive: false,
    };

    await OralExamAssignmentRepository.saveAssignments(
      [...defaultAssignments, customAssignment, inactiveAssignment],
      '2026/2027',
      'MOCK_TOKEN'
    );
    const reloadedAssignments = await OralExamAssignmentRepository.getAssignments('2026/2027');

    assert(
      'Admin Placement & Cloud Auth: Endpoint server menolak role GURU (403), menyimpan untuk ADMIN (200), dan Repository sinkron lewat Provider',
      forbiddenStatus === 403 &&
        adminSaveStatus === 200 &&
        upsertedKv.some((k) => k.key === 'exam_oral_assignments_2026_2027') &&
        reloadedAssignments.length === 14 &&
        reloadedAssignments.some((a) => a.id === 'assign_custom_uji' && a.roomNumber === 'Ruang 07'),
      `forbidden=${forbiddenStatus}, admin=${adminSaveStatus}, kvCount=${upsertedKv.length}, total=${reloadedAssignments.length}`
    );

    // Test 10: Pencocokan penugasan guru (ID exact, fallback nama, nonaktif/kosong terisolasi)
    const matchedById = findAssignmentsForTeacher(reloadedAssignments, {
      id: 'usr_guru_khusus_99',
      full_name: 'Nama Lain Sama Sekali',
    });
    const matchedByName = findAssignmentsForTeacher(reloadedAssignments, {
      id: 'usr_adi_login',
      full_name: 'Adi Prastyo, S.Pd',
    });
    const matchedUnassigned = findAssignmentsForTeacher(reloadedAssignments, {
      id: 'usr_random_teacher',
      full_name: 'Guru Tidak Bertugas',
    });
    const matchedInactive = findAssignmentsForTeacher(reloadedAssignments, {
      id: 'usr_guru_nonaktif',
      full_name: 'Guru Nonaktif',
    });

    assert(
      'Teacher Placement Matching: Akun guru dicocokkan via User ID atau nama resmi, dan guru nonaktif / tidak ditugaskan tidak bocor',
      matchedById.length === 1 &&
        matchedById[0].id === 'assign_custom_uji' &&
        matchedByName.length === 1 &&
        matchedByName[0].roomNumber === 'Ruang 01' &&
        matchedUnassigned.length === 0 &&
        matchedInactive.length === 0,
      `byId=${matchedById.length}, byName=${matchedByName.length}, unreg=${matchedUnassigned.length}, inactive=${matchedInactive.length}`
    );

    // Test 11: Siap Pakai Guru (openOrSyncAssignedSession) membuat sesi instan & menjaga nilai lama saat Admin tambah siswa
    const firstReady = await OralExamRepository.openOrSyncAssignedSession(
      {
        assignment: customAssignment,
        track: 'BAHASA',
        academicYear: '2026/2027',
        semester: 'GANJIL',
        examinerNpp: '19880101',
        date: '2026-11-27',
      },
      'MOCK_TOKEN'
    );

    // Simulasi guru menilai siswa pertama dengan 3 kriteria sebelum Admin mengedit penempatan
    firstReady.students[0].englishCriteria = [96, 94, 98];
    firstReady.students[0].englishScore = 96;
    firstReady.students[0].englishPredicate = 'A';
    firstReady.students[0].englishAssessed = true;
    await OralExamRepository.saveSession(firstReady, 'MOCK_TOKEN');

    const updatedByAdmin: OralExamAssignment = {
      ...customAssignment,
      roomNumber: 'Ruang 09',
      bahasaScope: 'BOTH',
      bahasaCriteria: ['Pelafalan Khusus', 'Kelancaran Khusus', 'Kosakata Khusus'],
      students: [
        ...customAssignment.students,
        { studentId: 'st_a3', studentName: 'Siswa Tambahan Admin', className: '8B' },
      ],
    };
    const resyncedSession = await OralExamRepository.openOrSyncAssignedSession(
      {
        assignment: updatedByAdmin,
        track: 'BAHASA',
        academicYear: '2026/2027',
        semester: 'GANJIL',
        examinerNpp: '19880101',
        date: '2026-11-27',
      },
      'MOCK_TOKEN'
    );

    await OralExamRepository.deleteSession(resyncedSession.id, 'MOCK_TOKEN');

    assert(
      'Guru Siap Pakai Sync: openOrSyncAssignedSession menyinkronkan 3 kriteria & menjaga nilai 3 kriteria lama saat Admin update',
      firstReady.students.length === 2 &&
        firstReady.criteriaLabels?.[0] === 'Pronunciation' &&
        resyncedSession.id === firstReady.id &&
        resyncedSession.roomNumber === 'Ruang 09' &&
        resyncedSession.subjectScope === 'BOTH' &&
        resyncedSession.criteriaLabels?.[0] === 'Pelafalan Khusus' &&
        resyncedSession.students.length === 3 &&
        resyncedSession.students[0].englishScore === 96 &&
        resyncedSession.students[0].englishCriteria?.[2] === 98 &&
        resyncedSession.students[2].studentName === 'Siswa Tambahan Admin',
      `room=${resyncedSession.roomNumber}, crit0=${resyncedSession.criteriaLabels?.[0]}, count=${resyncedSession.students.length}, preserved=${resyncedSession.students[0].englishScore}`
    );

    // Test 11b: Ceklis Massal Penguji Admin (openOrSyncBatchSessions anti-duplikasi & jaga nilai)
    const batchTargets = defaultAssignments.slice(0, 3);
    const firstPass = await OralExamRepository.openOrSyncBatchSessions(
      {
        assignments: [batchTargets[0]],
        track: 'BAHASA',
        academicYear: '2026/2027',
        semester: 'GANJIL',
        date: '2026-11-28',
      },
      'MOCK_TOKEN'
    );
    if (firstPass.sessions[0]) {
      firstPass.sessions[0].students[0].englishCriteria = [90, 92, 88];
      firstPass.sessions[0].students[0].englishScore = 90;
      firstPass.sessions[0].students[0].englishPredicate = 'B';
      firstPass.sessions[0].students[0].englishAssessed = true;
      await OralExamRepository.saveSession(firstPass.sessions[0], 'MOCK_TOKEN');
    }

    const secondPass = await OralExamRepository.openOrSyncBatchSessions(
      {
        assignments: batchTargets,
        track: 'BAHASA',
        academicYear: '2026/2027',
        semester: 'GANJIL',
        date: '2026-11-28',
        subjectScopeOverride: 'ENGLISH_ONLY',
      },
      'MOCK_TOKEN'
    );
    const batchPreservedScore = secondPass.sessions[0]?.students[0]?.englishScore;
    for (const bs of secondPass.sessions) {
      await OralExamRepository.deleteSession(bs.id, 'MOCK_TOKEN');
    }

    assert(
      'Batch Examiner Checklist: openOrSyncBatchSessions membuat sesi baru untuk penguji lain & menyinkronkan sesi lama tanpa duplikasi',
      firstPass.createdCount === 1 &&
        secondPass.sessions.length === 3 &&
        secondPass.createdCount === 2 &&
        secondPass.syncedCount === 1 &&
        batchPreservedScore === 90,
      `created=${secondPass.createdCount}, synced=${secondPass.syncedCount}, preserved=${batchPreservedScore}`
    );

    // Test 12: Sinkronisasi Nama Penguji dari Data Manajemen Guru & Staf
    const prevGetAllUsers = mockProv.getAllUsers.bind(mockProv);
    const mockStaffFromManagement: UserProfile[] = [
      {
        id: 'usr_mgm_adi',
        nip: '1991041201',
        full_name: 'Adi Prasetyo, S.Pd., M.Pd',
        phone_number: '0811111111',
        role: 'GURU',
        position: 'Guru Bahasa Inggris',
        avatar_url: null,
        is_active: true,
        created_at: new Date().toISOString(),
      },
      {
        id: 'usr_mgm_dafa',
        nip: '1995020102',
        full_name: 'Dafa Maulana, S.Pd',
        phone_number: '0822222222',
        role: 'GURU',
        position: 'Guru PJOK',
        avatar_url: null,
        is_active: true,
        created_at: new Date().toISOString(),
      },
      {
        id: 'usr_mgm_nonaktif',
        nip: '1980010100',
        full_name: 'Staf Resign Nonaktif',
        phone_number: '0833333333',
        role: 'GURU',
        position: 'Guru',
        avatar_url: null,
        is_active: false,
        created_at: new Date().toISOString(),
      },
    ];

    let staffDir: UserProfile[] = [];
    try {
      (mockProv as any).getAllUsers = async () => mockStaffFromManagement;
      staffDir = await OralExamAssignmentRepository.getStaffDirectory('MOCK_TOKEN');
    } finally {
      (mockProv as any).getAllUsers = prevGetAllUsers;
    }

    const hydratedDefaults = getDefaultOralExamAssignments('2026/2027', staffDir);
    const grpAdi = hydratedDefaults.find((g) => g.id === 'oral_grp_01_adi');
    const grpDafa = hydratedDefaults.find((g) => g.id === 'oral_grp_06_dafa');

    // Simulasi nama di Manajemen Guru & Staf diedit menjadi bergelar baru -> wajib ikut terbarui
    const renamedHydrated = hydrateOralExamAssignmentsWithTeachers(hydratedDefaults, [
      {
        ...mockStaffFromManagement[1],
        full_name: 'Dafa Maulana, M.Pd',
      },
    ]);
    const grpDafaRenamed = renamedHydrated.find((g) => g.id === 'oral_grp_06_dafa');

    const guruDisplayResolved = resolveAssignmentDisplayForUser(
      defaultAssignments.find((g) => g.id === 'oral_grp_03_nurul')!,
      {
        id: 'usr_nurul_official',
        full_name: 'Nurul Farhiyah, S.Pd., Gr',
        nip: '1993050503',
      }
    );

    assert(
      'Manajemen Guru & Staf Sync: getStaffDirectory memfilter staf nonaktif, menautkan ID/NPP & nama resmi terbaru otomatis ke penugasan',
      staffDir.length === 2 &&
        staffDir[0].full_name === 'Adi Prasetyo, S.Pd., M.Pd' &&
        grpAdi?.examinerUserId === 'usr_mgm_adi' &&
        grpAdi?.examinerName === 'Adi Prasetyo, S.Pd., M.Pd' &&
        grpAdi?.examinerNpp === '1991041201' &&
        grpDafa?.examinerUserId === 'usr_mgm_dafa' &&
        grpDafaRenamed?.examinerName === 'Dafa Maulana, M.Pd' &&
        guruDisplayResolved.examinerName === 'Nurul Farhiyah, S.Pd., Gr' &&
        guruDisplayResolved.examinerNpp === '1993050503',
      `staff=${staffDir.length}, adiId=${grpAdi?.examinerUserId}, renamed=${grpDafaRenamed?.examinerName}, resolved=${guruDisplayResolved.examinerName}`
    );

    // Test 13: Supabase Cloud Oral Exam Sessions Endpoint (RBAC, Relational + Pre-Migration Fallback, Zero localStorage)
    const relationalRows = new Map<string, any>();
    const kvRows = new Map<string, any>();
    let simulateMissingTable = true;

    const fakeCloudDb = {
      from: (table: string) => {
        const filters: Record<string, any> = {};
        let likePattern = '';
        const makeResult = () => {
          if (table === 'oral_exam_sessions') {
            if (simulateMissingTable) {
              return { data: null, error: { code: '42P01', message: 'relation "public.oral_exam_sessions" does not exist' } };
            }
            let arr = Array.from(relationalRows.values());
            if (filters.academic_year) arr = arr.filter((r) => r.academic_year === filters.academic_year);
            return { data: arr, error: null };
          }
          if (table === 'system_settings') {
            let arr = Array.from(kvRows.values());
            if (filters.key) arr = arr.filter((r) => r.key === filters.key);
            if (likePattern) {
              const prefix = likePattern.replace(/%$/g, '');
              arr = arr.filter((r) => String(r.key).startsWith(prefix));
            }
            return { data: arr, error: null };
          }
          return { data: [], error: null };
        };

        const chain: any = {
          select: () => chain,
          eq: (col: string, val: any) => {
            filters[col] = val;
            return chain;
          },
          like: (_col: string, pat: string) => {
            likePattern = pat;
            return chain;
          },
          in: () => chain,
          order: () => chain,
          limit: () => Promise.resolve(makeResult()),
          maybeSingle: () => {
            const res = makeResult();
            return Promise.resolve({ data: res.data?.[0] ?? null, error: res.error });
          },
          upsert: (row: any) => {
            if (table === 'oral_exam_sessions') {
              if (simulateMissingTable) {
                return Promise.resolve({
                  error: { code: '42P01', message: 'relation "public.oral_exam_sessions" does not exist' },
                });
              }
              relationalRows.set(row.id, row);
              return Promise.resolve({ error: null });
            }
            if (table === 'system_settings') {
              kvRows.set(row.key, row);
              return Promise.resolve({ error: null });
            }
            return Promise.resolve({ error: null });
          },
          delete: () => ({
            eq: (_col: string, val: any) => {
              if (table === 'oral_exam_sessions') relationalRows.delete(val);
              if (table === 'system_settings') kvRows.delete(val);
              return Promise.resolve({ error: null });
            },
          }),
          then: (resolve: any, reject?: any) => Promise.resolve(makeResult()).then(resolve, reject),
        };
        return chain;
      },
    };

    const guruAdiAuth = {
      ok: true as const,
      userId: 'usr_adi_cloud',
      role: 'GURU',
      sessionId: 'sess_adi_1',
      user: {
        id: 'usr_adi_cloud',
        nip: '1991041201',
        full_name: 'Adi Prastyo, S.Pd',
        role: 'GURU',
        position: 'Guru',
        avatar_url: null,
        phone_number: null,
      },
    };
    const guruOtherAuth = {
      ok: true as const,
      userId: 'usr_other_99',
      role: 'GURU',
      sessionId: 'sess_other_1',
      user: {
        id: 'usr_other_99',
        nip: null,
        full_name: 'Guru Lain Bukan Penguji',
        role: 'GURU',
        position: 'Guru',
        avatar_url: null,
        phone_number: null,
      },
    };
    const kepsekAuth = {
      ok: true as const,
      userId: 'usr_kepsek_ro',
      role: 'KEPSEK',
      sessionId: 'sess_kepsek_1',
      user: {
        id: 'usr_kepsek_ro',
        nip: null,
        full_name: 'Kepala Sekolah',
        role: 'KEPSEK',
        position: 'Kepsek',
        avatar_url: null,
        phone_number: null,
      },
    };
    const adminAuth = {
      ok: true as const,
      userId: 'usr_admin_cloud',
      role: 'ADMIN',
      sessionId: 'sess_admin_1',
      user: {
        id: 'usr_admin_cloud',
        nip: null,
        full_name: 'Administrator',
        role: 'ADMIN',
        position: 'Admin',
        avatar_url: null,
        phone_number: null,
      },
    };

    const cloudSessionPayload = {
      id: 'oral_session_cloud_test_1',
      templateType: 'BTQ_HAFALAN',
      subjectScope: 'BTQ_ONLY',
      criteriaLabels: ['Tajwid & Makhraj', 'Kelancaran Bacaan', 'Hafalan & Adab'],
      groupId: 'oral_grp_01_adi',
      title: 'Ujian Lisan BTQ - Kelas 7',
      academicYear: '2026/2027',
      semester: 'GANJIL',
      examinerUserId: 'usr_adi_cloud',
      examinerName: 'Adi Prastyo, S.Pd',
      examinerNpp: '1991041201',
      roomNumber: 'Ruang 01',
      className: '7',
      date: '2026-11-27',
      totalQuestions: 3,
      students: [
        {
          studentId: 'k7_1',
          studentName: 'Afhtar Shakil',
          btqCriteria: [95, 94, 96],
          btqScore: 95,
          btqPredicate: 'A',
        },
      ],
    };

    let kvSaveStatus = 0;
    let kvSavedBeforeMigration = false;
    let relSaveStatus = 0;
    let relCleanedLegacyKv = false;
    let otherGuruForbidden = 0;
    let kepsekForbidden = 0;
    let kepsekOwnSaveStatus = 0;
    let guruDeleteForbidden = 0;
    let kepsekDeleteForbidden = 0;
    let adiVisibleCount = 0;
    let otherVisibleCount = 0;
    let kepsekVisibleCount = 0;
    let adminVisibleCount = 0;
    let adminDeleteStatus = 0;

    const kepsekOwnSessionPayload = {
      ...cloudSessionPayload,
      id: 'oral_session_cloud_kepsek_1',
      groupId: 'oral_grp_kepsek_uji',
      title: 'Ujian Lisan BTQ - Ruang Kepala Sekolah',
      examinerUserId: kepsekAuth.userId,
      examinerName: kepsekAuth.user.full_name,
      examinerNpp: null,
      roomNumber: 'Ruang Kepala Sekolah',
    };

    try {
      setServerSupabaseClient(fakeCloudDb);
      // 13a: Sebelum migrasi 73 dijalankan (42P01), nilai tetap tersimpan di Supabase system_settings
      const kvRes = await handleSaveOralExamSession({ session: cloudSessionPayload }, guruAdiAuth);
      kvSaveStatus = kvRes.status;
      kvSavedBeforeMigration = kvRows.has(`oral_exam_session_${cloudSessionPayload.id}`);

      // 13b: Setelah migrasi 73 dijalankan, nilai tersimpan langsung di tabel relational oral_exam_sessions
      simulateMissingTable = false;
      const relRes = await handleSaveOralExamSession(
        {
          session: {
            ...cloudSessionPayload,
            students: [{ studentId: 'k7_1', studentName: 'Afhtar Shakil', btqScore: 98, btqPredicate: 'A' }],
          },
        },
        guruAdiAuth
      );
      relSaveStatus = relRes.status;
      relCleanedLegacyKv = !kvRows.has(`oral_exam_session_${cloudSessionPayload.id}`);

      // 13c: RBAC enforcement:
      // - Guru lain & Kepsek tetap ditolak mengubah sesi penguji lain (403)
      // - Kepsek DAPAT menginput nilai pada sesi penguji miliknya sendiri (200), namun tetap tidak boleh menghapus sesi (403)
      otherGuruForbidden = (await handleSaveOralExamSession({ session: cloudSessionPayload }, guruOtherAuth)).status;
      kepsekForbidden = (await handleSaveOralExamSession({ session: cloudSessionPayload }, kepsekAuth)).status;
      kepsekOwnSaveStatus = (await handleSaveOralExamSession({ session: kepsekOwnSessionPayload }, kepsekAuth)).status;
      guruDeleteForbidden = (await handleDeleteOralExamSession({ sessionId: cloudSessionPayload.id }, guruAdiAuth)).status;
      kepsekDeleteForbidden = (await handleDeleteOralExamSession({ sessionId: kepsekOwnSessionPayload.id }, kepsekAuth)).status;

      // 13d: Transparansi Baca: Semua peran (Penguji, Guru lain, Kepsek, & Admin) dapat melihat seluruh hasil penilaian,
      // sedangkan mutasi tetap dikunci strictly per penguji/admin
      adiVisibleCount = (await handleListOralExamSessions('2026/2027', guruAdiAuth)).body.sessions?.length || 0;
      otherVisibleCount = (await handleListOralExamSessions('2026/2027', guruOtherAuth)).body.sessions?.length || 0;
      kepsekVisibleCount = (await handleListOralExamSessions('2026/2027', kepsekAuth)).body.sessions?.length || 0;
      adminVisibleCount = (await handleListOralExamSessions('2026/2027', adminAuth)).body.sessions?.length || 0;

      // 13e: Admin delete cleans relational & fallback
      adminDeleteStatus = (await handleDeleteOralExamSession({ sessionId: cloudSessionPayload.id }, adminAuth)).status;
      await handleDeleteOralExamSession({ sessionId: kepsekOwnSessionPayload.id }, adminAuth);
    } finally {
      resetServerSupabaseClient();
    }

    assert(
      'Supabase Cloud Sessions: Semua Guru & Kepsek dapat memantau semua hasil, Kepsek dapat menginput pada sesinya sendiri, dan mutasi sesi lain tetap ditolak (403)',
      kvSaveStatus === 200 &&
        kvSavedBeforeMigration &&
        relSaveStatus === 200 &&
        relCleanedLegacyKv &&
        otherGuruForbidden === 403 &&
        kepsekForbidden === 403 &&
        kepsekOwnSaveStatus === 200 &&
        guruDeleteForbidden === 403 &&
        kepsekDeleteForbidden === 403 &&
        adiVisibleCount === 2 &&
        otherVisibleCount === 2 &&
        kepsekVisibleCount === 2 &&
        adminVisibleCount === 2 &&
        adminDeleteStatus === 200 &&
        relationalRows.size === 0,
      `kv=${kvSaveStatus}(${kvSavedBeforeMigration}), rel=${relSaveStatus}(clean=${relCleanedLegacyKv}), other403=${otherGuruForbidden}, kepsekOther403=${kepsekForbidden}, kepsekOwn200=${kepsekOwnSaveStatus}, del403=${guruDeleteForbidden}/${kepsekDeleteForbidden}, lists=${adiVisibleCount}/${otherVisibleCount}/${kepsekVisibleCount}/${adminVisibleCount}`
    );

    await OralExamAssignmentRepository.resetToOfficialDefaults('2026/2027', 'MOCK_TOKEN');

    // =========================================================================
    // Test 14: Jadwal Resmi Pelaksanaan Ujian Lisan (30 Nov - 04 Des 2026)
    // =========================================================================
    const upcomingStatus = getOralExamPeriodStatus('2026-11-28');
    const ongoingDay3Status = getOralExamPeriodStatus('2026-12-02');
    const completedStatus = getOralExamPeriodStatus('2026-12-05');

    assert(
      'Jadwal Pelaksanaan 30 Nov - 04 Des 2026: Rentang 5 hari, default date clamp, & status periode akurat',
      ORAL_EXAM_SCHEDULE_DAYS.length === 5 &&
        ORAL_EXAM_SCHEDULE_DAYS[0].date === '2026-11-30' &&
        ORAL_EXAM_SCHEDULE_DAYS[4].date === '2026-12-04' &&
        resolveDefaultOralExamDate('2026-11-28') === '2026-11-30' &&
        resolveDefaultOralExamDate('2026-12-02') === '2026-12-02' &&
        resolveDefaultOralExamDate('2026-12-10') === '2026-12-04' &&
        upcomingStatus.phase === 'UPCOMING' &&
        ongoingDay3Status.phase === 'ONGOING' &&
        ongoingDay3Status.activeDayNumber === 3 &&
        completedStatus.phase === 'COMPLETED',
      `days=${ORAL_EXAM_SCHEDULE_DAYS.length}, before=${resolveDefaultOralExamDate('2026-11-28')}, mid=${resolveDefaultOralExamDate('2026-12-02')}, after=${resolveDefaultOralExamDate('2026-12-10')}, phases=${upcomingStatus.phase}/${ongoingDay3Status.phase}(d${ongoingDay3Status.activeDayNumber})/${completedStatus.phase}`
    );

    // =========================================================================
    // Test 15: Penanda Jalur Per Siswa di Ujian BTQ (BTQ Saja vs Hafalan Saja)
    // =========================================================================
    const mixedBtqAssignment: OralExamAssignment = {
      id: 'assign_mixed_btq_test',
      examinerUserId: 'usr_adi_mix',
      examinerName: 'Adi Prastyo, S.Pd',
      examinerNpp: '1991041201',
      roomNumber: 'Ruang 01',
      className: '7',
      examTracks: ['BTQ'],
      bahasaScope: 'ENGLISH_ONLY',
      btqScope: 'BOTH',
      students: [
        { studentId: 'mix_1', studentName: 'Siswa Khusus BTQ', className: '7', btqScope: 'BTQ_ONLY' },
        { studentId: 'mix_2', studentName: 'Siswa Khusus Hafalan', className: '7', btqScope: 'HAFALAN_ONLY' },
        { studentId: 'mix_3', studentName: 'Siswa Ikut Keduanya', className: '7', btqScope: 'BOTH' },
      ],
      academicYear: '2026/2027',
      isActive: true,
      updatedAt: new Date().toISOString(),
    };

    const syncedMixedSession = await OralExamRepository.openOrSyncAssignedSession(
      {
        assignment: mixedBtqAssignment,
        track: 'BTQ',
        academicYear: '2026/2027',
        semester: 'GANJIL',
      },
      'MOCK_TOKEN'
    );

    // Siswa 1 (BTQ_ONLY) isi BTQ 90; biarpun ada nilai hafalan tersisa, harus diabaikan oleh scope BTQ_ONLY
    syncedMixedSession.students[0].btqCriteria = [90, 90, 90];
    syncedMixedSession.students[0].btqScore = 90;
    syncedMixedSession.students[0].btqPredicate = 'B';
    // Siswa 2 (HAFALAN_ONLY) hanya isi Hafalan 94; tidak punya nilai BTQ namun wajib terhitung selesai
    syncedMixedSession.students[1].hafalanCriteria = [94, 94, 94];
    syncedMixedSession.students[1].hafalanScore = 94;
    syncedMixedSession.students[1].hafalanPredicate = 'A';
    // Siswa 3 (BOTH) isi Hafalan saja -> terhitung selesai, dan scope default terjaga
    syncedMixedSession.students[2].hafalanCriteria = [82, 82, 82];
    syncedMixedSession.students[2].hafalanScore = 82;
    syncedMixedSession.students[2].hafalanPredicate = 'B';
    await OralExamRepository.saveSession(syncedMixedSession, 'MOCK_TOKEN');

    const mixedStats = calculateOralExamSummaryStats(
      syncedMixedSession.students,
      false,
      getEffectiveSubjectScope(syncedMixedSession)
    );
    const mixedMixSummary = summarizeStudentBtqScopes(syncedMixedSession.students, 'BOTH');
    const mixedPrintHtml = OralExamExportService.generatePrintHtml(syncedMixedSession);
    await OralExamRepository.deleteSession(syncedMixedSession.id, 'MOCK_TOKEN');

    // Verify backend assignment sanitizer preserves per-student btqScope
    const savedKvPayloads: Array<{ key: string; value: string }> = [];
    const fakeMixedDb = {
      from: (table: string) => {
        const chain: any = {
          select: () => chain,
          eq: () => chain,
          in: () => chain,
          limit: () => Promise.resolve({ data: [], error: null }),
          upsert: (row: { key: string; value: string }) => {
            if (table === 'system_settings') savedKvPayloads.push(row);
            return Promise.resolve({ error: null });
          },
          then: (resolve: any, reject?: any) => Promise.resolve({ data: [], error: null }).then(resolve, reject),
        };
        return chain;
      },
    };
    let parsedSavedStudents: Array<{ studentId: string; btqScope?: string }> = [];
    try {
      setServerSupabaseClient(fakeMixedDb);
      await handleSaveOralExamAssignments(
        { academicYear: '2026/2027', assignments: [mixedBtqAssignment] },
        {
          ok: true,
          userId: 'usr_admin_mix',
          role: 'ADMIN',
          sessionId: 'sess_mix_admin',
          user: {
            id: 'usr_admin_mix',
            nip: null,
            full_name: 'Admin Mix',
            role: 'ADMIN',
            position: 'Admin',
            avatar_url: null,
            phone_number: null,
          },
        }
      );
      const rawKv = savedKvPayloads.find((p) => p.key === 'exam_oral_assignments_2026_2027')?.value;
      if (rawKv) {
        const arr = JSON.parse(rawKv);
        parsedSavedStudents = arr[0]?.students || [];
      }
    } finally {
      resetServerSupabaseClient();
    }

    assert(
      'Per-Student BTQ vs Hafalan Scope: jalur per siswa tersinkron, progress akurat, ekspor cetak "Tidak Ikut", dan server menjaga btqScope',
      getEffectiveStudentBtqScope(syncedMixedSession.students[0], 'BOTH') === 'BTQ_ONLY' &&
        getEffectiveStudentBtqScope(syncedMixedSession.students[1], 'BOTH') === 'HAFALAN_ONLY' &&
        isStudentOralExamCompleted(syncedMixedSession.students[0], 'BTQ_HAFALAN', 'BOTH') === true &&
        isStudentOralExamCompleted(syncedMixedSession.students[1], 'BTQ_HAFALAN', 'BOTH') === true &&
        mixedStats.completedStudents === 3 &&
        mixedStats.averageScore1 === 90 &&
        mixedStats.averageScore2 === 88 && // (94 + 82) / 2 = 88
        mixedMixSummary.isMixed &&
        mixedMixSummary.btqOnly === 1 &&
        mixedMixSummary.hafalanOnly === 1 &&
        mixedMixSummary.both === 1 &&
        mixedPrintHtml.includes('Tidak Ikut (Khusus BTQ)') &&
        mixedPrintHtml.includes('Tidak Ikut (Khusus Hafalan)') &&
        parsedSavedStudents[0]?.btqScope === 'BTQ_ONLY' &&
        parsedSavedStudents[1]?.btqScope === 'HAFALAN_ONLY',
      `completed=${mixedStats.completedStudents}, avg1=${mixedStats.averageScore1}, avg2=${mixedStats.averageScore2}, saved0=${parsedSavedStudents[0]?.btqScope}, saved1=${parsedSavedStudents[1]?.btqScope}`
    );

    // =========================================================================
    // Test 16: Official Word (.docx) OOXML & Blank Printable PDF Form Builder
    // =========================================================================
    const blankBahasaFromAssign = buildOralExamSessionFromAssignment(mixedBtqAssignment, 'BAHASA', {
      academicYear: '2026/2027',
      semester: 'GANJIL',
    });
    const packetSessions = buildSessionsFromAssignments([mixedBtqAssignment], {
      academicYear: '2026/2027',
      semester: 'GANJIL',
    });

    // Build genuine OOXML .docx (both single blank sheet + multi-section batch)
    const docxSingleBytes = OralExamDocxService.buildDocxBytes(syncedMixedSession, { mode: 'BLANK' });
    const docxBatchBytes = OralExamDocxService.buildDocxBytes(packetSessions, { mode: 'BLANK' });
    const unzippedSingle = unzipSync(docxSingleBytes);
    const unzippedBatch = unzipSync(docxBatchBytes);
    const singleDocXml = unzippedSingle['word/document.xml']
      ? strFromU8(unzippedSingle['word/document.xml'])
      : '';
    const batchDocXml = unzippedBatch['word/document.xml']
      ? strFromU8(unzippedBatch['word/document.xml'])
      : '';

    const blankPdfHtml = OralExamExportService.generatePrintHtml(
      {
        ...blankBahasaFromAssign,
        students: Array.from({ length: 22 }, (_, i) => ({
          studentId: `st_pag_${i + 1}`,
          studentName: `Peserta Uji Lisan ${i + 1}`,
          className: '7A',
        })),
      },
      { mode: 'BLANK' }
    );
    const sheetMatches = blankPdfHtml.match(/class="a4-sheet"/g) || [];

    assert(
      'Official Blank Format (.docx OOXML & .pdf Paginated): Valid zip XML parts, empty write-in cells, per-student BTQ scope, no emoji tofu, and multi-page A4 PDF pagination',
      Boolean(unzippedSingle['[Content_Types].xml']) &&
        Boolean(unzippedSingle['_rels/.rels']) &&
        Boolean(unzippedSingle['word/_rels/document.xml.rels']) &&
        Boolean(unzippedSingle['word/styles.xml']) &&
        Boolean(unzippedSingle['word/document.xml']) &&
        singleDocXml.includes('FORMAT PENILAIAN') &&
        !singleDocXml.includes('YAYASAN') &&
        singleDocXml.includes('Tidak Ikut (Khusus BTQ)') &&
        singleDocXml.includes('Tidak Ikut (Khusus Hafalan)') &&
        !singleDocXml.includes('>88<') && // mode=BLANK clears scores
        batchDocXml.includes('w:orient="landscape"') &&
        sheetMatches.length === 2 &&
        blankPdfHtml.includes('FORMAT PENILAIAN') &&
        !blankPdfHtml.includes('YAYASAN') &&
        blankPdfHtml.includes('Peserta Uji Lisan 22') &&
        !blankPdfHtml.includes('🇬🇧') &&
        !blankPdfHtml.includes('🇸🇦') &&
        !blankPdfHtml.includes('📖'),
      `DocxEntries=${Object.keys(unzippedSingle).length}, BatchLen=${packetSessions.length}, BlankPdfSheets=${sheetMatches.length}`
    );

    // =========================================================================
    // Test 17: SMA Examiner Track Separation (Farhan = BTQ Only, Asrof = Bahasa Only, All 24 SMA)
    // =========================================================================
    const legacySmaCloudAssignments = freshDefaultsForCheck.map((g) => {
      if (g.id === 'oral_grp_11_asrof') {
        return {
          ...g,
          examinerName: 'Qodiatul Asrof Ramadoni, S.E',
          examTracks: ['BAHASA', 'BTQ'] as Array<'BAHASA' | 'BTQ'>,
          updatedAt: '2026-11-30T10:00:00.000Z',
          students: [
            { studentId: 'oral_grp_11_asrof_s01', studentName: 'Arnesta Hadiwinata', className: 'SMA', nisn: '0099' },
            { studentId: 'oral_grp_11_asrof_s02', studentName: 'Muhamad Tahfidz', className: 'SMA' },
          ],
        };
      }
      if (g.id === 'oral_grp_12_farhan') {
        return {
          ...g,
          examTracks: ['BAHASA', 'BTQ'] as Array<'BAHASA' | 'BTQ'>,
          btqScope: 'BOTH' as const,
          updatedAt: '2026-12-01T10:00:00.000Z',
          students: [
            { studentId: 'oral_grp_12_farhan_s04', studentName: 'Quennesa Sabaniah Haryani', className: 'SMA', btqScope: 'BOTH' as const },
            { studentId: 'oral_grp_12_farhan_s01', studentName: 'M. Fazril Faturrahman', className: 'SMA', btqScope: 'BOTH' as const },
          ],
        };
      }
      return g;
    });

    const reconciledSmaAssignments = reconcileMissingOfficialOralExamStudents(legacySmaCloudAssignments);
    const reconciledAsrof = reconciledSmaAssignments.find((g) => g.id === 'oral_grp_11_asrof');
    const reconciledFarhan = reconciledSmaAssignments.find((g) => g.id === 'oral_grp_12_farhan');
    const preservedArnestaNisn = reconciledAsrof?.students.find(
      (s) => s.studentName === 'Arnesta Hadiwinata'
    )?.nisn;

    const postCutoffCustomSma = legacySmaCloudAssignments.map((g) =>
      g.id === 'oral_grp_12_farhan'
        ? { ...g, updatedAt: '2026-12-02T08:00:00.000Z' }
        : g
    );
    const untouchedCustomFarhan = reconcileMissingOfficialOralExamStudents(postCutoffCustomSma).find(
      (g) => g.id === 'oral_grp_12_farhan'
    );

    const smaPair = [defaultAsrof!, defaultFarhan!];
    const smaDocxSessions = buildSessionsFromAssignments(smaPair, {
      academicYear: '2026/2027',
      semester: 'GANJIL',
    });

    // Batch session creation must filter by assignment.examTracks so Farhan never gets a Bahasa sheet and Asrof never gets BTQ
    const mockProviderIsolation = new MockProvider();
    ProviderFactory.setProvider(mockProviderIsolation);
    const batchBahasaSma = await OralExamRepository.openOrSyncBatchSessions({
      assignments: smaPair,
      track: 'BAHASA',
      academicYear: '2026/2027',
      semester: 'GANJIL',
    });
    const batchBtqSma = await OralExamRepository.openOrSyncBatchSessions({
      assignments: smaPair,
      track: 'BTQ',
      academicYear: '2026/2027',
      semester: 'GANJIL',
    });

    // Simulate existing stale 'BOTH' session for Farhan (entered BTQ score must be preserved while upgrading to BTQ_ONLY)
    const staleFarhanSession: OralExamSession = {
      ...batchBtqSma.sessions[0],
      subjectScope: 'BOTH',
      students: batchBtqSma.sessions[0].students.map((st, i) =>
        i === 0 ? { ...st, btqScope: 'BOTH', btqCriteria: [88, 90, 92], btqScore: 90, btqPredicate: 'B' } : st
      ),
    };
    await OralExamRepository.saveSession(staleFarhanSession, 'MOCK_TOKEN');
    const syncedFarhanSession = await OralExamRepository.openOrSyncAssignedSession(
      {
        assignment: reconciledFarhan!,
        track: 'BTQ',
        academicYear: '2026/2027',
        semester: 'GANJIL',
      },
      'MOCK_TOKEN'
    );

    // Simulate pre-cutoff partial/reordered cloud sessions (Quennesa was at _s04 before Fadli Adriansyah was inserted at #4)
    const stalePartialSessions: OralExamSession[] = [
      {
        ...batchBahasaSma.sessions[0],
        id: 'stale_asrof_sess',
        groupId: 'oral_grp_custom_asrof',
        examinerName: 'Qodiatul Asrof Ramadhoni, S.E., G.r',
        subjectScope: 'BOTH',
        updatedAt: '2026-12-01T15:00:00.000Z',
        students: [
          {
            ...batchBahasaSma.sessions[0].students[0],
            englishScore: 88,
            englishCriteria: [88, 88, 88],
            englishPredicate: 'B',
            englishAssessed: true,
          },
          {
            ...batchBahasaSma.sessions[0].students[11],
            studentId: 'oral_grp_11_asrof_s02',
            studentName: 'Muhamad Tahfidz',
            englishScore: 93,
            englishCriteria: [93, 93, 93],
            englishPredicate: 'A',
            englishAssessed: true,
          },
        ],
      },
      {
        ...batchBtqSma.sessions[0],
        id: 'stale_farhan_sess',
        groupId: 'oral_grp_custom_farhan',
        examinerName: 'Farhan Sopian Sahid, S.Pd.I',
        subjectScope: 'BOTH',
        updatedAt: '2026-12-01T15:00:00.000Z',
        students: [
          {
            ...batchBtqSma.sessions[0].students[8],
            studentId: 'oral_grp_12_farhan_s01',
            studentName: 'M. Fazril Faturrahman',
            btqScope: 'BOTH',
            btqScore: 91,
            btqCriteria: [91, 91, 91],
            btqPredicate: 'A',
          },
          {
            ...batchBtqSma.sessions[0].students[18],
            studentId: 'oral_grp_12_farhan_s04',
            studentName: 'Quennesa Sabaniah Haryani',
            btqScope: 'BOTH',
            btqScore: 95,
            btqCriteria: [95, 95, 95],
            btqPredicate: 'A',
          },
        ],
      },
    ];
    const reconciledSessions = reconcileOfficialOralExamSessions(stalePartialSessions, smaPair);
    const syncedAsrofFadli = reconciledSessions[0]?.students[3];
    const syncedAsrofTahfidz = reconciledSessions[0]?.students[11];
    const syncedFarhanFadli = reconciledSessions[1]?.students[3];
    const syncedFarhanFazril = reconciledSessions[1]?.students.find(
      (s) => s.studentName === 'M. Fazril Faturrahman'
    );
    const syncedFarhanQuennesa = reconciledSessions[1]?.students.find(
      (s) => s.studentName === 'Quennesa Sabaniah Haryani'
    );

    assert(
      'SMA Track Separation: Cloud lama Asrof (Bahasa Inggris) & Farhan (BTQ Saja) tersinkron ke 24 siswa abjad A-Z (+Fadli) tanpa membocorkan nilai antar indeks',
      Boolean(
        reconciledAsrof &&
          reconciledAsrof.examinerName === 'Qodiatul Asrof Ramadhoni, S.E' &&
          reconciledAsrof.examTracks.length === 1 &&
          reconciledAsrof.examTracks[0] === 'BAHASA' &&
          reconciledAsrof.students.length === 24 &&
          reconciledAsrof.students[3]?.studentName === 'Fadli Adriansyah' &&
          preservedArnestaNisn === '0099'
      ) &&
        Boolean(
          reconciledFarhan &&
            reconciledFarhan.examTracks.length === 1 &&
            reconciledFarhan.examTracks[0] === 'BTQ' &&
            reconciledFarhan.btqScope === 'BTQ_ONLY' &&
            reconciledFarhan.students.length === 24 &&
            reconciledFarhan.students[3]?.studentName === 'Fadli Adriansyah' &&
            reconciledFarhan.students.every((s) => !s.btqScope)
        ) &&
        Boolean(
          untouchedCustomFarhan &&
            untouchedCustomFarhan.examTracks.length === 2 &&
            untouchedCustomFarhan.students.length === 2
        ) &&
        smaDocxSessions.length === 2 &&
        batchBahasaSma.sessions.length === 1 &&
        batchBahasaSma.sessions[0].groupId === 'oral_grp_11_asrof' &&
        batchBahasaSma.sessions[0].students.length === 24 &&
        batchBtqSma.sessions.length === 1 &&
        batchBtqSma.sessions[0].groupId === 'oral_grp_12_farhan' &&
        batchBtqSma.sessions[0].subjectScope === 'BTQ_ONLY' &&
        batchBtqSma.sessions[0].students.length === 24 &&
        syncedFarhanSession.subjectScope === 'BTQ_ONLY' &&
        syncedFarhanSession.students[0].btqScore === 90 &&
        !syncedFarhanSession.students[0].btqScope &&
        reconciledSessions[0]?.students.length === 24 &&
        reconciledSessions[0]?.subjectScope === 'ENGLISH_ONLY' &&
        reconciledSessions[0]?.students[0]?.englishScore === 88 &&
        syncedAsrofFadli?.studentName === 'Fadli Adriansyah' &&
        syncedAsrofFadli?.englishScore === null &&
        syncedAsrofTahfidz?.studentName === 'Muhamad Tahfidz' &&
        syncedAsrofTahfidz?.englishScore === 93 &&
        reconciledSessions[1]?.students.length === 24 &&
        reconciledSessions[1]?.subjectScope === 'BTQ_ONLY' &&
        syncedFarhanFadli?.studentName === 'Fadli Adriansyah' &&
        syncedFarhanFadli?.btqScore === null &&
        syncedFarhanFazril?.btqScore === 91 &&
        syncedFarhanQuennesa?.btqScore === 95 &&
        !syncedFarhanQuennesa?.btqScope,
      `ReconciledAsrof=${reconciledAsrof?.examTracks.join('/')}:${reconciledAsrof?.students.length}, ReconciledFarhan=${reconciledFarhan?.examTracks.join('/')}/${reconciledFarhan?.btqScope}:${reconciledFarhan?.students.length}, FadliBtq=${syncedFarhanFadli?.btqScore}, QuennesaBtq=${syncedFarhanQuennesa?.btqScore}`
    );

    // =========================================================================
    // Test 18: Daftar Hadir Peserta Ujian Lisan Exporter (PDF HTML & DOCX OOXML)
    // =========================================================================
    const descAdi = resolveOralExamAttendanceDescriptor(defaultAdi!);
    const descAsrof = resolveOralExamAttendanceDescriptor(defaultAsrof!);
    const descFarhan = resolveOralExamAttendanceDescriptor(defaultFarhan!);
    const attendanceHtml = OralExamExportService.generateAttendancePrintHtml(freshDefaultsForCheck);
    const attendanceDocxBytes = OralExamDocxService.buildAttendanceDocxBytes(freshDefaultsForCheck);
    const attendanceUnzipped = unzipSync(attendanceDocxBytes);
    const attendanceXml = attendanceUnzipped['word/document.xml']
      ? strFromU8(attendanceUnzipped['word/document.xml'])
      : '';

    assert(
      'Daftar Hadir Export: PDF & DOCX memuat 12 lembar penguji sesuai revisi (24 SMA Asrof B.Inggris, 24 SMA Farhan BTQ, Fadli + Gibran utuh)',
      descAdi.subtitleUppercase === 'UJIAN LISAN BAHASA INGGRIS & BTQ' &&
        descAdi.roomDisplay === 'RUANG 01' &&
        descAdi.examinerDisplay === 'ADI PRASETYO, S.Pd' &&
        descAdi.studentNames.length === 12 &&
        descAsrof.subtitleUppercase === 'UJIAN LISAN BAHASA INGGRIS' &&
        descAsrof.roomDisplay === 'RUANG SMA' &&
        descAsrof.examinerDisplay === 'QODIATUL ASROF RAMADHONI, S.E' &&
        descAsrof.studentNames.length === 24 &&
        descFarhan.subtitleUppercase === 'UJIAN LISAN BTQ' &&
        descFarhan.examinerDisplay === 'Ust. FARHAN SOPIAN SAHID, S.Pd.I' &&
        descFarhan.studentNames.length === 24 &&
        attendanceHtml.includes('DAFTAR HADIR PESERTA UJIAN') &&
        attendanceHtml.includes('UJIAN LISAN BAHASA INGGRIS') &&
        attendanceHtml.includes('UJIAN LISAN BTQ') &&
        attendanceHtml.includes('Fadli Adriansyah') &&
        attendanceHtml.includes('Gibran Syair Ramadhan') &&
        attendanceHtml.includes('Lembar 11 dari 12') &&
        attendanceHtml.includes('Lembar 12 dari 12') &&
        !attendanceHtml.includes('SMA TERPADU ASSALAM') &&
        attendanceXml.includes('DAFTAR HADIR PESERTA UJIAN') &&
        attendanceXml.includes('UJIAN LISAN BAHASA INGGRIS') &&
        attendanceXml.includes('UJIAN LISAN BTQ') &&
        attendanceXml.includes('Fadli Adriansyah') &&
        attendanceXml.includes('QODIATUL ASROF RAMADHONI, S.E') &&
        attendanceXml.includes('Ust. FARHAN SOPIAN SAHID, S.Pd.I'),
      `Adi=${descAdi.studentNames.length}, Asrof=${descAsrof.subtitleUppercase}:${descAsrof.studentNames.length}, Farhan=${descFarhan.subtitleUppercase}:${descFarhan.studentNames.length}, XmlLen=${attendanceXml.length}`
    );

    // =========================================================================
    // Test 19: Pemulihan 15/24 Nilai Farhan SMA yang Tertinggal di Field Hafalan
    // =========================================================================
    const farhanBrokenPostCutoffSession: OralExamSession = {
      ...batchBtqSma.sessions[0],
      id: 'oral_session_1795867064112_expjw',
      groupId: 'oral_grp_12_farhan',
      subjectScope: 'BTQ_ONLY',
      updatedAt: '2026-12-07T03:08:28.296Z',
      students: batchBtqSma.sessions[0].students.map((st, idx) => {
        if (idx < 9) {
          return {
            ...st,
            btqCriteria: [88, 90, 92],
            btqScore: 90,
            btqPredicate: 'B',
            hafalanCriteria: [75, 75, 75],
            hafalanScore: 75,
            hafalanPredicate: 'C',
          };
        }
        return {
          ...st,
          ...(idx === 0 || idx === 9 ? { btqScope: 'HAFALAN_ONLY' as const } : {}),
          btqCriteria: [null, null, null],
          btqScore: null,
          btqPredicate: null,
          hafalanCriteria: [80, 85, 80],
          hafalanScore: 82,
          hafalanPredicate: 'B',
        };
      }),
    };

    const recoveredFarhanSessions = reconcileOfficialOralExamSessions(
      [farhanBrokenPostCutoffSession],
      smaPair
    );
    const recoveredFarhan = recoveredFarhanSessions[0];
    const recoveredSummary = recoveredFarhan
      ? calculateOralExamSummaryStats(
          recoveredFarhan.students,
          false,
          recoveredFarhan.subjectScope
        )
      : null;

    const mockProviderRecovery = new MockProvider();
    ProviderFactory.setProvider(mockProviderRecovery);
    await OralExamRepository.saveSession(farhanBrokenPostCutoffSession, 'MOCK_TOKEN');
    const syncedRecoveredFarhan = await OralExamRepository.openOrSyncAssignedSession(
      {
        assignment: defaultFarhan!,
        track: 'BTQ',
        academicYear: '2026/2027',
        semester: 'GANJIL',
      },
      'MOCK_TOKEN'
    );
    const syncedRecoveredSummary = calculateOralExamSummaryStats(
      syncedRecoveredFarhan.students,
      false,
      syncedRecoveredFarhan.subjectScope
    );

    assert(
      'Recovery Farhan SMA BTQ: 15 nilai dari hafalan* dipulihkan ke btq*, 9 nilai btq* eksisting tetap utuh (90), dan total 24/24 siswa selesai',
      Boolean(recoveredFarhan) &&
        recoveredFarhan.students.length === 24 &&
        recoveredSummary?.completedStudents === 24 &&
        recoveredFarhan.students[0]?.btqScore === 90 &&
        recoveredFarhan.students[9]?.btqScore === 82 &&
        recoveredFarhan.students[9]?.btqCriteria?.[0] === 80 &&
        recoveredFarhan.students[9]?.btqPredicate === 'B' &&
        !recoveredFarhan.students[9]?.btqScope &&
        syncedRecoveredSummary.completedStudents === 24 &&
        syncedRecoveredFarhan.students[10]?.btqScore === 82,
      `ReconciledCompleted=${recoveredSummary?.completedStudents}, FirstBtq=${recoveredFarhan?.students[0]?.btqScore}, RecoveredIdx9=${recoveredFarhan?.students[9]?.btqScore}, RepoSyncedCompleted=${syncedRecoveredSummary.completedStudents}`
    );

    // =========================================================================
    // Test 20: AutoUpdateService Guard Menahan Muat Ulang Saat Nilai Belum Tersimpan
    // =========================================================================
    let isGuardDirty = true;
    const unregisterTestGuard = AutoUpdateService.registerUnsavedGuard(
      'test-oral-exam-dirty',
      () => isGuardDirty
    );
    AutoUpdateService.triggerAutoReload();
    const blockedWhileDirty =
      AutoUpdateService.hasUnsavedWork() && AutoUpdateService.hasPendingUpdate();
    isGuardDirty = false;
    unregisterTestGuard();
    const cleanedAfterUnregister = !AutoUpdateService.hasUnsavedWork();

    assert(
      'AutoUpdateService Unsaved Guard: Menunda reload otomatis saat form penilaian dirty dan melepas penjaga dengan bersih',
      blockedWhileDirty && cleanedAfterUnregister,
      `BlockedWhileDirty=${blockedWhileDirty}, CleanedAfterUnregister=${cleanedAfterUnregister}`
    );
  } finally {
    ProviderFactory.setProvider(prevProvider);
  }

  return { passed, failed, results };
};
