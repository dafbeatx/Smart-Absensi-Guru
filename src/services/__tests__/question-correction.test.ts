/**
 * SMART ABSENSI GURU — QUESTION CORRECTION & GRADING ENGINE TEST SUITE
 * Memvalidasi parsing kunci jawaban, kalkulasi nilai (PG, Essay, CSI, LPS), dan integrasi repository
 */

import * as fflate from 'fflate';
import {
  parseAnswerKey,
  validateAnswerKey,
  calculateStudentResult,
  getScoreLabel,
  getCsiLabel,
  getLpsLabel,
  generateAutoPgAnswers,
  generateAutoEssayScores,
  isAnswerKeyMatch,
  resolveSessionExamFormat,
  resolveEffectiveEssayCount,
  normalizeScoringConfig,
  isSessionReadyForGrading,
  shouldUpgradeEmptySessionToPgAndEssay,
  upgradeEmptySessionsToPgAndEssay,
} from '../../utils/scoring.utils';
import { DEFAULT_ESSAY_COUNT } from '../../types/database.types';
import { parseExamDocumentBytes } from '../exam-document-parser.service';
import { isSemesterMatch } from '../grademaster-sync.service';
import { ALL_EXAM_SUBJECTS, OFFICIAL_SCHOOL_SUBJECTS } from '../../config/school-subjects.config';
import { ExamCorrectionRepository } from '../../repositories/ExamCorrectionRepository';
import type { CreateExamSessionDTO, SaveGradedStudentDTO } from '../../types/database.types';
import {
  normalizeClassCode,
  areClassCodesEqual,
  formatClassDisplay,
  resolveSchoolLevel,
} from '../../utils/class.utils';
import { SemesterGradingExcelService } from '../semester-grading-excel.service';
import {
  computeSessionGradingProgress,
  buildSubjectProgressCards,
  computeOverallCorrectionSummary,
} from '../../utils/exam-progress.utils';
import type { ExamSessionRecord } from '../../types/database.types';
import {
  normalizeAcademicYearString,
  detectAcademicYearFromText,
  detectAcademicYearFromDate,
  resolveSessionAcademicYear,
  isAcademicYearMatch,
  isClassMatch,
  isSessionSearchMatch,
  resolveSessionExamType,
  isExamTypeMatch,
} from '../../utils/academic-year.utils';

export const runQuestionCorrectionTestSuite = async (): Promise<{
  passed: number;
  failed: number;
  results: Array<{ testName: string; status: 'PASS' | 'FAIL'; details?: string }>;
}> => {
  const results: Array<{ testName: string; status: 'PASS' | 'FAIL'; details?: string }> = [];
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

  try {
    // ── Test 1: parseAnswerKey dengan format bernomor (dot & parenthesis) & penolakan opsi E
    const r1 = parseAnswerKey('1.A 2.B 3.C 4.D 5.A');
    const r2 = parseAnswerKey('1) A 2) B 3) C 4) D');
    const invalidE = validateAnswerKey('1.A 2.B 3.C 4.D 5.E');
    assert(
      'Parser Kunci: Mem-parsing format bernomor titik dan kurung (A-D) serta menolak opsi E',
      r1.length === 5 && r1[0] === 'A' && r1[4] === 'A' && r2.length === 4 && r2[3] === 'D' && !invalidE.isValid,
      `Hasil: ${r1.join(',')} dan ${r2.join(',')}, validE=${invalidE.isValid}`
    );

    // ── Test 2: parseAnswerKey dengan format spasi, koma, dan karakter beruntun
    const r3 = parseAnswerKey('A B C D A');
    const r4 = parseAnswerKey('A, B, C, D');
    const r5 = parseAnswerKey('ABCDABCD');
    assert(
      'Parser Kunci: Mem-parsing format spasi, koma, dan karakter string beruntun',
      r3.length === 5 && r4.length === 4 && r5.length === 8 && r5[7] === 'D',
      `Hasil r5: ${r5.length} butir`
    );

    // ── Test 3: Edge Case Parser Input Kosong
    const rEmpty = parseAnswerKey('');
    assert(
      'Parser Kunci: Input kosong menghasilkan array kosong aman tanpa error',
      Array.isArray(rEmpty) && rEmpty.length === 0
    );

    // ── Test 4: Kalkulasi Skor Siswa Sempurna (100% PG + 100% Essay)
    const allKeys = ['A', 'B', 'C', 'D', 'A'];
    const perfectAnswers = { 1: 'A', 2: 'B', 3: 'C', 4: 'D', 5: 'A' };
    const perfectEssay = [4, 4, 4, 4, 4]; // 20 / 20 = 100%
    const perfectCalc = calculateStudentResult(allKeys, perfectAnswers, perfectEssay, {
      pgWeight: 0.7,
      essayWeight: 0.3,
      essayMaxScore: 20,
      essayCount: 5,
    });
    assert(
      'Kalkulasi Nilai: Skor sempurna menghasilkan skor 100 dan CSI/LPS 100',
      perfectCalc.correct === 5 &&
        perfectCalc.wrong === 0 &&
        perfectCalc.score === 100 &&
        perfectCalc.essayScore === 100 &&
        perfectCalc.finalScore === 100 &&
        perfectCalc.csi === 100 &&
        perfectCalc.lps === 100,
      `Skor: ${perfectCalc.finalScore}, CSI: ${perfectCalc.csi}`
    );

    // ── Test 5: Kalkulasi Skor Parsial dan Bobot Komposit
    const partialAnswers = { 1: 'A', 2: 'B', 3: 'C', 4: 'B', 5: 'C' }; // 3 benar, 2 salah -> PG = 60%
    const partialEssay = [2, 2, 2, 2, 2]; // 10 / 20 = 50%
    // Final score: (60 * 0.7) + (50 * 0.3) = 42 + 15 = 57
    const partialCalc = calculateStudentResult(allKeys, partialAnswers, partialEssay, {
      pgWeight: 0.7,
      essayWeight: 0.3,
      essayMaxScore: 20,
      essayCount: 5,
    });
    assert(
      'Kalkulasi Nilai: Skor parsial terhitung tepat sesuai formula bobot 70% PG & 30% Essay',
      partialCalc.correct === 3 &&
        partialCalc.wrong === 2 &&
        partialCalc.score === 60 &&
        partialCalc.essayScore === 50 &&
        partialCalc.finalScore === 57,
      `Hasil final: ${partialCalc.finalScore}`
    );

    // ── Test 6: Label Predikat Kualitatif Skor & CSI
    assert(
      'Predikat Nilai & Kognitif: Memberikan predikat kualitatif yang valid',
      getScoreLabel(95) === 'Sangat Baik' &&
        getScoreLabel(75) === 'Cukup' &&
        getScoreLabel(50) === 'Sangat Kurang' &&
        getCsiLabel(90) === 'Mahir' &&
        getCsiLabel(45) === 'Perlu Bimbingan' &&
        getLpsLabel(90) === 'Di Atas Rata-rata'
    );

    // ── Test 7: Simpan & Muat Sesi Ujian di Repository
    const sessionDTO: CreateExamSessionDTO = {
      session_name: 'PTS Informatika 8A Ganjil 2025/2026',
      teacher: 'Dafa Maulana',
      subject: 'Informatika',
      class_name: '8A',
      school_level: 'SMP',
      answer_key: ['A', 'B', 'C', 'D', 'A'],
      student_list: ['Ahmad', 'Budi', 'Citra'],
      kkm: 75,
      academic_year: '2025/2026',
      semester: 'Ganjil',
      exam_type: 'PTS',
    };
    const createdSession = await ExamCorrectionRepository.saveSession(sessionDTO);
    assert(
      'Sesi Ujian: Sesi baru berhasil disimpan dan memiliki ID valid',
      Boolean(createdSession && createdSession.id && createdSession.session_name === sessionDTO.session_name),
      `Session ID: ${createdSession.id}`
    );

    const allSessions = await ExamCorrectionRepository.getSessions();
    assert(
      'Sesi Ujian: Daftar sesi termuat dari provider dan mencakup sesi yang baru dibuat',
      allSessions.some((s) => s.id === createdSession.id)
    );

    // ── Test 8: Simpan Nilai Siswa & Komputasi Ringkasan Kelas
    const grade1: SaveGradedStudentDTO = {
      session_id: createdSession.id,
      name: 'Ahmad Syarif',
      mcq_answers: { 1: 'A', 2: 'B', 3: 'C', 4: 'D', 5: 'A' },
      essay_scores: [4, 4, 4, 4, 4],
      mcq_score: 100,
      essay_score: 100,
      final_score: 100,
      csi: 100,
      lps: 100,
      correct: 5,
      wrong: 0,
      answer_key: createdSession.answer_key,
    };

    const grade2: SaveGradedStudentDTO = {
      session_id: createdSession.id,
      name: 'Budi Santoso',
      mcq_answers: { 1: 'A', 2: 'A', 3: 'A', 4: 'A', 5: 'A' },
      essay_scores: [0, 0, 0, 0, 0],
      mcq_score: 40,
      essay_score: 0,
      final_score: 28,
      csi: 40,
      lps: 24,
      correct: 2,
      wrong: 3,
      answer_key: createdSession.answer_key,
    };

    await ExamCorrectionRepository.saveGradedStudent(grade1);
    await ExamCorrectionRepository.saveGradedStudent(grade2);

    const gradedStudents = await ExamCorrectionRepository.getGradedStudents(createdSession.id);
    assert(
      'Penilaian Siswa: Nilai kedua siswa berhasil disimpan ke provider',
      gradedStudents.length >= 2 && gradedStudents.some((s) => s.name === 'Ahmad Syarif')
    );

    const summary = ExamCorrectionRepository.computeClassSummary(gradedStudents, 75, 2);
    assert(
      'Ringkasan Kelas: Statistik rata-rata, tuntas, dan remedial terhitung presisi',
      summary.gradedCount === 2 &&
        summary.highestScore === 100 &&
        summary.lowestScore === 28 &&
        summary.passedCount === 1 &&
        summary.remedialCount === 1 &&
        summary.passRate === 50,
      `Rata-rata: ${summary.averageScore}, Pass rate: ${summary.passRate}%`
    );

    // ── Test 9: Ekspor Rekapitulasi Nilai ke CSV
    const csvContent = ExamCorrectionRepository.exportToCSV(createdSession, gradedStudents);
    assert(
      'Ekspor CSV: Menghasilkan konten CSV valid dengan BOM UTF-8 dan nama siswa terenkapsulasi',
      csvContent.startsWith('\uFEFF') &&
        csvContent.includes('Ahmad Syarif') &&
        csvContent.includes('TUNTAS') &&
        csvContent.includes('REMEDIAL')
    );

    // ── Test 10: Penghapusan Nilai Siswa & Sesi Ujian (Cleanup)
    const targetStudent = gradedStudents.find((s) => s.name === 'Ahmad Syarif');
    if (targetStudent) {
      await ExamCorrectionRepository.deleteGradedStudent(targetStudent.id);
    }
    const afterDeleteStudent = await ExamCorrectionRepository.getGradedStudents(createdSession.id);
    assert(
      'Hapus Nilai: Data siswa berhasil dihapus dari sesi',
      !afterDeleteStudent.some((s) => s.name === 'Ahmad Syarif')
    );

    await ExamCorrectionRepository.deleteSession(createdSession.id);
    const afterDeleteSession = await ExamCorrectionRepository.getSessions();
    assert(
      'Hapus Sesi: Sesi ujian beserta rekap terkait berhasil dihapus',
      !afterDeleteSession.some((s) => s.id === createdSession.id)
    );

    // ── Test 11: Normalisasi Kode Kelas Romawi & Prefix (normalizeClassCode)
    const norm1 = normalizeClassCode('Kelas VIII-A');
    const norm2 = normalizeClassCode('kls XII IPA 1');
    const norm3 = normalizeClassCode('VII.B');
    const norm4 = normalizeClassCode('X - 1');
    assert(
      'Normalisasi Kelas: Mengonversi angka romawi (XII, VIII, VII, X) dan menghapus prefix Kelas/Kls',
      norm1 === '8A' && norm2 === '12IPA1' && norm3 === '7B' && norm4 === '101',
      `Hasil: ${norm1}, ${norm2}, ${norm3}, ${norm4}`
    );

    // ── Test 12: Normalisasi Kode Kelas Bersihkan Tanda Baca & Case Insensitive
    const norm5 = normalizeClassCode('kelas viii - b');
    const norm6 = normalizeClassCode('IX_C');
    const norm7 = normalizeClassCode('  8 . A  ');
    assert(
      'Normalisasi Kelas: Membersihkan spasi liar, strip, garis bawah, dan dot',
      norm5 === '8B' && norm6 === '9C' && norm7 === '8A',
      `Hasil: ${norm5}, ${norm6}, ${norm7}`
    );

    // ── Test 13: Normalisasi Edge Cases (Empty, Null, Undefined, Non-Roman)
    const normEmpty = normalizeClassCode('');
    const normNull = normalizeClassCode(null);
    const normUndef = normalizeClassCode(undefined);
    const normSMA = normalizeClassCode('SMA');
    assert(
      'Normalisasi Kelas Edge Cases: Menangani input null, empty, undefined, dan jenjang umum tanpa crash',
      normEmpty === '' && normNull === '' && normUndef === '' && normSMA === 'SMA'
    );

    // ── Test 14: Perbandingan Kesetaraan Kelas (areClassCodesEqual)
    const eq1 = areClassCodesEqual('Kelas VIII-A', '8A');
    const eq2 = areClassCodesEqual('kls 7-B', 'VII.B');
    const eq3 = areClassCodesEqual('XII MIPA 1', '12-MIPA-1');
    const eqDiff = areClassCodesEqual('8A', '8B');
    const eqEmpty = areClassCodesEqual('', '8A');
    assert(
      'Perbandingan Kelas (areClassCodesEqual): Memvalidasi kesetaraan format kelas yang bervariasi',
      eq1 === true && eq2 === true && eq3 === true && eqDiff === false && eqEmpty === false,
      `Hasil: eq1=${eq1}, eq2=${eq2}, eq3=${eq3}, eqDiff=${eqDiff}`
    );

    // ── Test 15: Format Tampilan Kelas Humanis (formatClassDisplay)
    const disp1 = formatClassDisplay('8A');
    const disp2 = formatClassDisplay('VIII-A');
    const disp3 = formatClassDisplay('SMA');
    const disp4 = formatClassDisplay('');
    assert(
      'Format Tampilan Kelas (formatClassDisplay): Menghasilkan label ramah pengguna',
      disp1 === 'Kelas 8A' && disp2 === 'Kelas 8A' && disp3 === 'SMA' && disp4 === '-',
      `Hasil: ${disp1}, ${disp2}, ${disp3}, ${disp4}`
    );

    // ── Test 15B: Resolusi Sinkronisasi Jenjang (resolveSchoolLevel)
    const lvl8A = resolveSchoolLevel('8A', 'SMA'); // Bahkan jika database salah simpan 'SMA', tetap disanitasi jadi 'SMP'
    const lvl8B = resolveSchoolLevel('Kelas VIII-A');
    const lvl7A = resolveSchoolLevel('7A');
    const lvl9B = resolveSchoolLevel('Kelas IX-B');
    const lvl10 = resolveSchoolLevel('10A');
    const lvlSMA = resolveSchoolLevel('SMA');
    const lvlXII = resolveSchoolLevel('Kelas XII IPS');
    assert(
      'Resolusi Jenjang (resolveSchoolLevel): Kelas 8A murni SMP dan tidak pernah desinkronisasi menjadi SMA',
      lvl8A === 'SMP' && lvl8B === 'SMP' && lvl7A === 'SMP' && lvl9B === 'SMP' && lvl10 === 'SMA' && lvlSMA === 'SMA' && lvlXII === 'SMA',
      `Hasil: 8A=${lvl8A}, VIII-A=${lvl8B}, 7A=${lvl7A}, 9B=${lvl9B}, 10A=${lvl10}, SMA=${lvlSMA}`
    );

    // ── Test 16: State Machine Repository getSessionsWithStatus
    const sessionStatusResult = await ExamCorrectionRepository.getSessionsWithStatus();
    assert(
      'Repository Status Machine: getSessionsWithStatus mengembalikan status eksplisit (ok/offline_cache/error)',
      sessionStatusResult &&
        Array.isArray(sessionStatusResult.data) &&
        (sessionStatusResult.status === 'ok' || sessionStatusResult.status === 'offline_cache'),
      `Status sesi: ${sessionStatusResult.status}, Total: ${sessionStatusResult.data?.length}`
    );

    // ── Test 17: State Machine Repository getGradedStudentsWithStatus
    const dummySess = await ExamCorrectionRepository.saveSession({
      session_name: 'Ujian Status Test 7B',
      teacher: 'Guru Test',
      subject: 'Matematika',
      class_name: '7B',
      school_level: 'SMP',
      answer_key: ['A', 'B'],
      student_list: ['Siswa 1'],
      kkm: 75,
    });
    const studentsStatusResult = await ExamCorrectionRepository.getGradedStudentsWithStatus(dummySess.id);
    assert(
      'Repository Status Machine: getGradedStudentsWithStatus mengembalikan status valid tanpa silent mock fallback',
      studentsStatusResult &&
        Array.isArray(studentsStatusResult.data) &&
        studentsStatusResult.data.length === 0 &&
        (studentsStatusResult.status === 'ok' || studentsStatusResult.status === 'offline_cache'),
      `Status graded: ${studentsStatusResult.status}, Data count: ${studentsStatusResult.data?.length}`
    );
    await ExamCorrectionRepository.deleteSession(dummySess.id);

    // ── Test 18: Role Guard & Permission Verification
    // Helper to evaluate access rules used in QuestionCorrectionModal
    const evaluateRoleAccess = (userRole?: string) => {
      const normalized = (userRole || '').toUpperCase();
      const isAllowedRole = ['GURU', 'ADMIN', 'OPERATOR', 'KEPSEK'].includes(normalized);
      const isReadOnly = !isAllowedRole;
      const canEdit = isAllowedRole && !isReadOnly;
      return { isAllowedRole, isReadOnly, canEdit };
    };

    const guruAccess = evaluateRoleAccess('GURU');
    const adminAccess = evaluateRoleAccess('ADMIN');
    const operatorAccess = evaluateRoleAccess('OPERATOR');
    const kepsekAccess = evaluateRoleAccess('KEPSEK');
    const siswaAccess = evaluateRoleAccess('SISWA');
    const guestAccess = evaluateRoleAccess(undefined);

    assert(
      'Role Guard Logic: Guru, Admin, Operator, dan Kepsek memiliki full edit; Siswa & Guest terblokir',
      guruAccess.isAllowedRole && guruAccess.canEdit && !guruAccess.isReadOnly &&
      adminAccess.isAllowedRole && adminAccess.canEdit && !adminAccess.isReadOnly &&
      operatorAccess.isAllowedRole && operatorAccess.canEdit && !operatorAccess.isReadOnly &&
      kepsekAccess.isAllowedRole && kepsekAccess.canEdit && !kepsekAccess.isReadOnly &&
      !siswaAccess.isAllowedRole && !siswaAccess.canEdit &&
      !guestAccess.isAllowedRole && !guestAccess.canEdit,
      `Guru: ${guruAccess.canEdit}, Kepsek CanEdit: ${kepsekAccess.canEdit} (ReadOnly: ${kepsekAccess.isReadOnly}), Siswa Allowed: ${siswaAccess.isAllowedRole}`
    );

    // ── Test 19: Kalkulasi Ujian Pilihan Ganda Murni (essayCount = 0 / 100% PG)
    const pgOnlyCalc = calculateStudentResult(
      ['A', 'B', 'C', 'D', 'A'],
      { 1: 'A', 2: 'B', 3: 'C', 4: 'D', 5: 'A' },
      [0, 0, 0, 0, 0],
      {
        pgWeight: 1.0,
        essayWeight: 0,
        essayMaxScore: 0,
        essayCount: 0,
      }
    );
    assert(
      'Ujian PG Murni: Menghitung skor sempurna 100 tanpa penalti 30% essay',
      pgOnlyCalc.finalScore === 100 && pgOnlyCalc.lps === 100 && pgOnlyCalc.score === 100,
      `Skor PG Murni: ${pgOnlyCalc.finalScore}, LPS: ${pgOnlyCalc.lps}`
    );

    // ── Test 20: Ujian PG Murni dengan Skor Parsial (4/5 = 80%)
    const pgOnlyPartial = calculateStudentResult(
      ['A', 'B', 'C', 'D', 'A'],
      { 1: 'A', 2: 'B', 3: 'C', 4: 'D', 5: 'B' },
      [0, 0, 0, 0, 0],
      {
        pgWeight: 1.0,
        essayWeight: 0,
        essayMaxScore: 0,
        essayCount: 0,
      }
    );
    assert(
      'Ujian PG Murni: Menghitung skor parsial 80% secara akurat (4/5 benar = 80)',
      pgOnlyPartial.finalScore === 80 && pgOnlyPartial.correct === 4 && pgOnlyPartial.wrong === 1,
      `Skor Parsial: ${pgOnlyPartial.finalScore}`
    );

    // ── Test 21: Ekspor CSV Memuat Header CSI dan LPS
    const testSession: any = {
      id: 'test_csv_session',
      session_name: 'Simulasi CSV',
      teacher: 'Guru Dafa',
      subject: 'Informatika',
      class_name: '8A',
      school_level: 'SMP',
      answer_key: ['A', 'B'],
      student_list: [],
      kkm: 75,
    };
    const testGraded: any[] = [
      {
        id: 'g1',
        session_id: 'test_csv_session',
        name: 'Citra Dewi',
        correct: 2,
        wrong: 0,
        mcq_score: 100,
        essay_score: 0,
        final_score: 100,
        csi: 100,
        lps: 100,
      },
    ];
    const csvWithMetrics = ExamCorrectionRepository.exportToCSV(testSession, testGraded);
    assert(
      'Ekspor CSV Metrics: Header dan data CSV menyertakan kolom CSI dan LPS',
      csvWithMetrics.includes('CSI,LPS') && csvWithMetrics.includes(',100,100'),
      `Preview CSV: ${csvWithMetrics.slice(0, 150)}`
    );

    // ── Test 22: SemesterGradingExcelService - Normalisasi Nama Sheet Kelas
    const n7 = SemesterGradingExcelService.normalizeSheetClassName('Kelas 7');
    const n8a = SemesterGradingExcelService.normalizeSheetClassName('Kelas 8A');
    const nsma = SemesterGradingExcelService.normalizeSheetClassName('Kelas SMA');
    assert(
      'Semester Excel: Menormalkan nama kelas agar sesuai sheet template (7, 8A, SMA)',
      n7 === '7' && n8a === '8A' && nsma === 'SMA',
      `Hasil normalisasi: 7->${n7}, 8A->${n8a}, SMA->${nsma}`
    );

    // ── Test 23: Master Template Path & Canonical Classes
    assert(
      'Semester Excel: Memvalidasi kelas kanonikal (7, 8A, 8B, 9A, 9B, SMA) & template path',
      SemesterGradingExcelService.CANONICAL_CLASSES.length === 6 &&
        SemesterGradingExcelService.CANONICAL_CLASSES.includes('8A') &&
        SemesterGradingExcelService.TEMPLATE_PATH.includes('FORMAT_PENILAIAN_ASTS_ASAS'),
      `Canonical: ${SemesterGradingExcelService.CANONICAL_CLASSES.join(', ')}`
    );

    // ── Test 24: generateAutoPgAnswers - 100% Score Sempurna
    const sampleKey20 = ['A', 'B', 'C', 'D', 'A', 'B', 'C', 'D', 'A', 'B', 'C', 'D', 'A', 'B', 'C', 'D', 'A', 'B', 'C', 'D'];
    const auto100 = generateAutoPgAnswers(sampleKey20, 100, ['A', 'B', 'C', 'D']);
    const calc100 = calculateStudentResult(sampleKey20, auto100, [], { pgWeight: 1, essayWeight: 0, essayMaxScore: 0, essayCount: 0 });
    assert(
      'Auto PG 01: Nilai manual 100 mengisi seluruh butir soal dengan kunci jawaban benar (20 Benar, 0 Salah, Skor 100)',
      calc100.correct === 20 && calc100.wrong === 0 && calc100.score === 100,
      `Hasil kalkulasi: Benar ${calc100.correct}, Salah ${calc100.wrong}, Skor ${calc100.score}`
    );

    // ── Test 25: generateAutoPgAnswers - Skor Parsial 80% (16 Benar, 4 Salah)
    const auto80 = generateAutoPgAnswers(sampleKey20, 80, ['A', 'B', 'C', 'D']);
    const calc80 = calculateStudentResult(sampleKey20, auto80, [], { pgWeight: 1, essayWeight: 0, essayMaxScore: 0, essayCount: 0 });
    assert(
      'Auto PG 02: Nilai manual 80 mengisi 16 butir benar dan 4 butir salah terdistribusi dengan opsi valid',
      calc80.correct === 16 && calc80.wrong === 4 && calc80.score === 80,
      `Hasil kalkulasi: Benar ${calc80.correct}, Salah ${calc80.wrong}, Skor ${calc80.score}`
    );

    // ── Test 26: generateAutoPgAnswers - Skor 0% & Edge Case Input Negatif / Over 100
    const auto0 = generateAutoPgAnswers(sampleKey20, 0, ['A', 'B', 'C', 'D']);
    const calc0 = calculateStudentResult(sampleKey20, auto0, [], { pgWeight: 1, essayWeight: 0, essayMaxScore: 0, essayCount: 0 });
    const autoOver = generateAutoPgAnswers(sampleKey20, 120, ['A', 'B', 'C', 'D']);
    const calcOver = calculateStudentResult(sampleKey20, autoOver, [], { pgWeight: 1, essayWeight: 0, essayMaxScore: 0, essayCount: 0 });
    assert(
      'Auto PG 03: Skor 0 menghasilkan 0 benar 20 salah; Skor > 100 dibatasi aman ke 100',
      calc0.correct === 0 && calc0.wrong === 20 && calc0.score === 0 && calcOver.correct === 20 && calcOver.score === 100,
      `calc0: Benar ${calc0.correct}, calcOver: Benar ${calcOver.correct}`
    );

    // ── Test 27: generateAutoPgAnswers - Default Global 4 Pilihan (A-D) termasuk jenjang SMA
    const sampleKeySMA = ['A', 'D', 'C', 'D', 'B', 'A', 'A', 'C', 'B', 'D'];
    const autoSMA = generateAutoPgAnswers(sampleKeySMA, 70);
    const calcSMA = calculateStudentResult(sampleKeySMA, autoSMA, [], { pgWeight: 1, essayWeight: 0, essayMaxScore: 0, essayCount: 0 });
    const allValidSMA = Object.values(autoSMA).every((opt) => ['A', 'B', 'C', 'D'].includes(opt));
    assert(
      'Auto PG 04: Nilai manual 70 pada soal SMA (default global opsi A-D) menghasilkan 7 Benar, 3 Salah dengan opsi A-D valid',
      calcSMA.correct === 7 && calcSMA.wrong === 3 && calcSMA.score === 70 && allValidSMA,
      `calcSMA: Benar ${calcSMA.correct}, Salah ${calcSMA.wrong}, Skor ${calcSMA.score}, Valid Opsi: ${allValidSMA}`
    );

    // ── Test 28: generateAutoEssayScores - Nilai Sempurna 100%
    const autoEssay100 = generateAutoEssayScores(100, 5, 20);
    const sumEssay100 = autoEssay100.reduce((a, b) => a + b, 0);
    const calcEssay100 = calculateStudentResult([], {}, autoEssay100, { pgWeight: 0, essayWeight: 1, essayMaxScore: 20, essayCount: 5 });
    assert(
      'Auto Essay 01: Nilai manual 100 mengisi seluruh butir essay dengan poin maksimal (5 butir x 4 poin = 20, skor 100)',
      autoEssay100.length === 5 && sumEssay100 === 20 && calcEssay100.essayScore === 100 && autoEssay100.every((s) => s === 4),
      `autoEssay100: [${autoEssay100.join(', ')}], sum: ${sumEssay100}, score: ${calcEssay100.essayScore}`
    );

    // ── Test 29: generateAutoEssayScores - Nilai Parsial 80% (16/20 poin)
    const autoEssay80 = generateAutoEssayScores(80, 5, 20);
    const sumEssay80 = autoEssay80.reduce((a, b) => a + b, 0);
    const calcEssay80 = calculateStudentResult([], {}, autoEssay80, { pgWeight: 0, essayWeight: 1, essayMaxScore: 20, essayCount: 5 });
    assert(
      'Auto Essay 02: Nilai manual 80 terdistribusi merata (16 poin: [4, 3, 3, 3, 3]), skor 80',
      autoEssay80.length === 5 && sumEssay80 === 16 && calcEssay80.essayScore === 80,
      `autoEssay80: [${autoEssay80.join(', ')}], sum: ${sumEssay80}, score: ${calcEssay80.essayScore}`
    );

    // ── Test 30: Koreksi Nilai Manual Sinkron - PG + Essay Terpadu
    // Saat guru mengetik nilai manual 80, PG 80% dan Essay 80% menghasilkan Final Score persis 80
    const autoPgFor80 = generateAutoPgAnswers(sampleKey20, 80, ['A', 'B', 'C', 'D']);
    const autoEssayFor80 = generateAutoEssayScores(80, 5, 20);
    const combinedCalc = calculateStudentResult(
      sampleKey20,
      autoPgFor80,
      autoEssayFor80,
      { pgWeight: 0.7, essayWeight: 0.3, essayMaxScore: 20, essayCount: 5 }
    );
    const autoEssayEdge0 = generateAutoEssayScores(0, 5, 20);
    const autoEssayEdgeOver = generateAutoEssayScores(150, 5, 20);
    assert(
      'Auto Grading 03: Nilai manual 80 mengisi PG (80%) dan Essay (80%) secara sinkron menghasilkan Final Score 80',
      combinedCalc.score === 80 &&
        combinedCalc.essayScore === 80 &&
        combinedCalc.finalScore === 80 &&
        autoEssayEdge0.every((s) => s === 0) &&
        autoEssayEdgeOver.reduce((a, b) => a + b, 0) === 20,
      `combined: PG ${combinedCalc.score}, Essay ${combinedCalc.essayScore}, Final ${combinedCalc.finalScore}`
    );

    // ── Test 31: Session Subject Filter & Canonical Alias Resolution
    // Memvalidasi grouping mapel, alias Bahasa Arab, mapel custom, dan filtering sesi
    const dummySessions = [
      { id: '1', subject: 'Bahasa Arab', session_name: 'Sesi Arab 1', class_name: '8A' },
      { id: '2', subject: 'B. Arab – Bahasa Arab', session_name: 'Sesi Arab 2', class_name: '8B' },
      { id: '3', subject: 'Informatika', session_name: 'Sesi Info 1', class_name: '7A' },
      { id: '4', subject: 'Tahfidz Al-Quran', session_name: 'Sesi Tahfidz', class_name: '9A' },
    ];

    // Simulasi grouping dan counting seperti pada QuestionCorrectionModal
    const counts: Record<string, number> = {};
    const subjectDisplayNames: Record<string, string> = {};

    dummySessions.forEach((s) => {
      const raw = (s.subject || '').trim();
      const official = [
        { name: 'Bahasa Arab', aliases: ['B. Arab – Bahasa Arab', 'B. Arab'] },
        { name: 'Informatika', aliases: ['TIK', 'Komputer'] },
      ].find((sub) => sub.name.toLowerCase() === raw.toLowerCase() || sub.aliases.some((a) => a.toLowerCase() === raw.toLowerCase()));

      const canonicalKey = official ? official.name.toLowerCase() : raw.toLowerCase();
      const displayName = official ? official.name : raw;

      if (!subjectDisplayNames[canonicalKey]) {
        subjectDisplayNames[canonicalKey] = displayName;
      }
      counts[canonicalKey] = (counts[canonicalKey] || 0) + 1;
    });

    const uniqueSubjects = Object.keys(subjectDisplayNames)
      .map((key) => subjectDisplayNames[key])
      .sort((a, b) => a.localeCompare(b));

    const finalCounts: Record<string, number> = {};
    Object.keys(subjectDisplayNames).forEach((key) => {
      finalCounts[subjectDisplayNames[key]] = counts[key];
    });

    // Filter Bahasa Arab harus menangkap sesi 1 dan 2
    const arabSessions = dummySessions.filter(
      (s) => s.subject.toLowerCase().includes('arab')
    );

    assert(
      'Session Filter 01: Canonical subject grouping & alias resolution menghitung 3 kategori unik (Bahasa Arab=2, Informatika=1, Tahfidz=1)',
      uniqueSubjects.length === 3 &&
        finalCounts['Bahasa Arab'] === 2 &&
        finalCounts['Informatika'] === 1 &&
        finalCounts['Tahfidz Al-Quran'] === 1 &&
        arabSessions.length === 2,
      `unique: ${uniqueSubjects.join(', ')}, Arab count: ${finalCounts['Bahasa Arab']}`
    );

    // ── Test 32: Normalisasi Format Tahun Ajaran (normalizeAcademicYearString)
    const y1 = normalizeAcademicYearString('2026/2027');
    const y2 = normalizeAcademicYearString('2026-2027');
    const y3 = normalizeAcademicYearString('2026 - 2027');
    const y4 = normalizeAcademicYearString('2026 / 2027');
    const y5 = normalizeAcademicYearString('26/27');
    const y6 = normalizeAcademicYearString('26-27');
    const y7 = normalizeAcademicYearString('2026');
    const y8 = normalizeAcademicYearString('TA 2026/2027');
    assert(
      'Smart Year 01: Normalisasi berbagai format penulisan tahun ajaran menjadi kanonikal 2026/2027',
      y1 === '2026/2027' &&
        y2 === '2026/2027' &&
        y3 === '2026/2027' &&
        y4 === '2026/2027' &&
        y5 === '2026/2027' &&
        y6 === '2026/2027' &&
        y7 === '2026/2027' &&
        y8 === '2026/2027',
      `Hasil: y1=${y1}, y2=${y2}, y5=${y5}, y7=${y7}`
    );

    // ── Test 33: Deteksi Tahun Ajaran dari Nama Sesi / Teks (detectAcademicYearFromText)
    const dt1 = detectAcademicYearFromText('ASTS Ganjil 2026/2027');
    const dt2 = detectAcademicYearFromText('PTS Informatika 8A 2026-2027');
    const dt3 = detectAcademicYearFromText('Ujian Harian Matematika 2026');
    const dt4 = detectAcademicYearFromText('Simulasi Penilaian 25/26');
    const dtNull = detectAcademicYearFromText('Penilaian Harian Bab 1');
    assert(
      'Smart Year 02: Ekstraksi tahun ajaran otomatis dari nama/judul sesi ujian',
      dt1 === '2026/2027' &&
        dt2 === '2026/2027' &&
        dt3 === '2026/2027' &&
        dt4 === '2025/2026' &&
        dtNull === null,
      `Hasil: dt1=${dt1}, dt2=${dt2}, dt3=${dt3}, dt4=${dt4}`
    );

    // ── Test 34: Inferensi Tahun Ajaran dari Timestamp created_at (detectAcademicYearFromDate)
    // Kalender pendidikan Indonesia dimulai 1 Juli hingga 30 Juni
    const dd1 = detectAcademicYearFromDate('2026-10-04T10:00:00Z'); // Semester Ganjil 2026/2027
    const dd2 = detectAcademicYearFromDate('2027-03-15T08:00:00Z'); // Semester Genap 2026/2027
    const dd3 = detectAcademicYearFromDate('2025-09-01T07:00:00Z'); // Semester Ganjil 2025/2026
    const dd4 = detectAcademicYearFromDate('2026-05-20T07:00:00Z'); // Semester Genap 2025/2026
    assert(
      'Smart Year 03: Inferensi tahun ajaran tepat dari tanggal pembuatan (Juli-Des: Ganjil, Jan-Jun: Genap)',
      dd1 === '2026/2027' && dd2 === '2026/2027' && dd3 === '2025/2026' && dd4 === '2025/2026',
      `Hasil: dd1=${dd1}, dd2=${dd2}, dd3=${dd3}, dd4=${dd4}`
    );

    // ── Test 35: Resolusi Cerdas Tahun Sesi Tanpa Data Hilang (resolveSessionAcademicYear)
    // Kasus krusial: Sesi tanpa field academic_year tetapi dibuat pada 2026 harus otomatis 2026/2027
    const resA = resolveSessionAcademicYear(undefined, 'Ujian IPA', '2026-10-04T12:00:00Z');
    const resB = resolveSessionAcademicYear('', 'ASTS Informatika 2026/2027', undefined);
    const resC = resolveSessionAcademicYear('2026-2027', 'Sesi Biasa', undefined);
    const resD = resolveSessionAcademicYear(undefined, 'Sesi Tanpa Info', undefined); // Fallback ke tahun aktif
    assert(
      'Smart Year 04: resolveSessionAcademicYear menyelesaikan sesi tanpa explicit year ke 2026/2027 (Zero Data Loss)',
      resA === '2026/2027' && resB === '2026/2027' && resC === '2026/2027' && resD === '2026/2027',
      `Hasil: resA=${resA}, resB=${resB}, resC=${resC}, resD=${resD}`
    );

    // ── Test 36: Filter Cerdas Tahun Ajaran (isAcademicYearMatch)
    // Memastikan sesi yang difilter 2026/2027 tidak hilang meski format tahun variatif
    const sess2026_1 = { academic_year: '2026/2027', session_name: 'ASTS 1' };
    const sess2026_2 = { academic_year: '2026-2027', session_name: 'ASTS 2' };
    const sess2026_3 = { academic_year: undefined, session_name: 'PTS Informatika 2026/2027' };
    const sess2026_4 = { academic_year: undefined, session_name: 'Ujian Harian', created_at: '2026-10-04T12:00:00Z' };
    const sess2025 = { academic_year: '2025/2026', session_name: 'PAS 2025/2026' };

    const match1 = isAcademicYearMatch(sess2026_1, '2026/2027');
    const match2 = isAcademicYearMatch(sess2026_2, '2026/2027');
    const match3 = isAcademicYearMatch(sess2026_3, '2026/2027');
    const match4 = isAcademicYearMatch(sess2026_4, '2026/2027');
    const matchOld = isAcademicYearMatch(sess2025, '2026/2027');
    const matchAll = isAcademicYearMatch(sess2025, 'ALL');

    assert(
      'Smart Year 05: isAcademicYearMatch menangkap seluruh variasi data 2026/2027 dan memisahkan arsip 2025/2026',
      match1 && match2 && match3 && match4 && !matchOld && matchAll,
      `match1=${match1}, match2=${match2}, match3=${match3}, match4=${match4}, matchOld=${matchOld}, matchAll=${matchAll}`
    );

    // ── Test 37: Filter Cerdas Kesetaraan Kelas (isClassMatch)
    // Kelas 7 dan 7A/7B saling ekuivalen dalam penyaringan agar sesi tidak hilang
    const matchCls1 = isClassMatch('7', '7A');
    const matchCls2 = isClassMatch('7A', '7');
    const matchCls3 = isClassMatch('Kelas VIII-A', '8A');
    const matchCls4 = isClassMatch('8A', '8B');
    const matchClsAll = isClassMatch('8A', 'ALL');

    assert(
      'Smart Filter 06: isClassMatch mendukung ekuivalensi kelas 7 <-> 7A/7B dan normalisasi romawi',
      matchCls1 && matchCls2 && matchCls3 && !matchCls4 && matchClsAll,
      `7->7A: ${matchCls1}, 7A->7: ${matchCls2}, VIII-A->8A: ${matchCls3}`
    );

    // ── Test 38: Pencarian Multi-Field Cerdas (isSessionSearchMatch)
    const testSessionSearch: any = {
      session_name: 'ASTS Informatika Ganjil',
      subject: 'Informatika',
      teacher: 'Dafa Maulana',
      class_name: '8A',
      class_code: '8A',
      academic_year: '2026/2027',
      semester: 'Ganjil',
      exam_type: 'ASTS',
      school_level: 'SMP',
    };

    const sMatchYear = isSessionSearchMatch(testSessionSearch, '2026/2027');
    const sMatchSubj = isSessionSearchMatch(testSessionSearch, 'info');
    const sMatchSem = isSessionSearchMatch(testSessionSearch, 'ganjil');
    const sMatchExam = isSessionSearchMatch(testSessionSearch, 'asts');
    const sMatchTeacher = isSessionSearchMatch(testSessionSearch, 'dafa');
    const sMatchNone = isSessionSearchMatch(testSessionSearch, 'Biologi');

    assert(
      'Smart Search 07: isSessionSearchMatch menelusuri nama, mapel, guru, kelas, tahun ajaran, semester, dan jenis ujian',
      sMatchYear && sMatchSubj && sMatchSem && sMatchExam && sMatchTeacher && !sMatchNone,
      `Year: ${sMatchYear}, Subj: ${sMatchSubj}, Sem: ${sMatchSem}, Exam: ${sMatchExam}`
    );

    // ── Test 39: Multi-Key (A/B, C/D*) & Soal Bonus (*) Validation & Scoring
    const multiValidation = validateAnswerKey('1.A/B 2.C/D* 3.* 4.BONUS 5.D');
    const multiKeys = parseAnswerKey('1.A/B 2.C/D* 3.* 4.BONUS 5.D');
    const multiCalcB = calculateStudentResult(
      multiKeys,
      { 1: 'B', 2: 'D', 3: 'C', 4: 'A', 5: 'D' },
      [],
      { pgWeight: 1, essayWeight: 0, essayCount: 0, essayMaxScore: 0 }
    );
    const multiCalcPartial = calculateStudentResult(
      multiKeys,
      { 1: 'C', 2: 'A', 3: 'B', 4: 'C', 5: 'D' }, // #1 salah, #2 salah, #3 bonus(+), #4 bonus(+), #5 benar => 3/5 = 60
      [],
      { pgWeight: 1, essayWeight: 0, essayCount: 0, essayMaxScore: 0 }
    );
    assert(
      'Multi-Key & Bonus 08: Mendukung kunci ganda (A/B, C/D*) dan soal bonus (*) secara ketat & deterministik',
      multiValidation.isValid &&
        multiKeys.length === 5 &&
        isAnswerKeyMatch('A', 'A/B') &&
        isAnswerKeyMatch('B', 'A/B') &&
        !isAnswerKeyMatch('C', 'A/B') &&
        isAnswerKeyMatch('D', '*') &&
        multiCalcB.correct === 5 &&
        multiCalcB.finalScore === 100 &&
        multiCalcPartial.correct === 3 &&
        multiCalcPartial.finalScore === 60,
      `valid=${multiValidation.isValid}, B=${multiCalcB.finalScore}, Partial=${multiCalcPartial.finalScore}`
    );

    // ── Test 40: ESSAY_ONLY (0 PG, 100% Essay) Scoring & Readiness
    const essayOnlyCfg = {
      format: 'ESSAY_ONLY' as const,
      pgWeight: 0,
      essayWeight: 1,
      essayCount: 5,
      essayMaxScore: 100,
    };
    const essayOnlyCalc = calculateStudentResult([], {}, [20, 15, 20, 15, 10], essayOnlyCfg);
    const essayOnlyFmt = resolveSessionExamFormat(essayOnlyCfg, 0);
    const essayOnlyReady = isSessionReadyForGrading({ answer_key: [], scoring_config: essayOnlyCfg });
    assert(
      'ESSAY_ONLY 09: Sesi 0 PG + 100% Essay siap dinilai langsung dengan CSI/LPS/Skor Akhir = EssayScore',
      essayOnlyFmt === 'ESSAY_ONLY' &&
        essayOnlyReady &&
        essayOnlyCalc.score === 0 &&
        essayOnlyCalc.essayScore === 80 &&
        essayOnlyCalc.finalScore === 80 &&
        essayOnlyCalc.csi === 80 &&
        essayOnlyCalc.lps === 80,
      `fmt=${essayOnlyFmt}, ready=${essayOnlyReady}, final=${essayOnlyCalc.finalScore}, csi=${essayOnlyCalc.csi}, lps=${essayOnlyCalc.lps}`
    );

    // ── Test 41: Semester Filter Isolation untuk ASAS Ganjil vs Genap
    const asasGanjilSess = { semester: 'Ganjil', session_name: 'ASAS - Matematika - 8A (2026/2027)' };
    assert(
      'Semester Filter 10: Sesi ASAS Ganjil cocok filter Ganjil dan tidak bocor ke filter Genap',
      isSemesterMatch(asasGanjilSess, 'Ganjil') && !isSemesterMatch(asasGanjilSess, 'Genap') && isSemesterMatch(asasGanjilSess, 'ALL')
    );

    // Helper mini builder DOCX sintetis untuk menguji ekstraktor file soal (tanpa dependency fs)
    const buildSyntheticDocx = (documentXmlBody: string): Uint8Array => {
      const fullXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${documentXmlBody}</w:body>
</w:document>`;
      return fflate.zipSync({
        'word/document.xml': fflate.strToU8(fullXml),
      });
    };

    const xmlP = (txt: string) =>
      `<w:p><w:r><w:t>${txt.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</w:t></w:r></w:p>`;
    const xmlTbl = (rows: string[][]) =>
      `<w:tbl>${rows
        .map(
          (row) =>
            `<w:tr>${row
              .map((cell) => `<w:tc>${xmlP(cell)}</w:tc>`)
              .join('')}</w:tr>`
        )
        .join('')}</w:tbl>`;

    // ── Test 42: ExamDocumentParser memisahkan naskah PG + grid LJK dari tabel Kunci Jawaban resmi
    const docxPgWithKey = buildSyntheticDocx([
      xmlP('ASESMEN SUMATIF AKHIR SEMESTER (ASAS) GANJIL 2026/2027'),
      xmlP('Mata Pelajaran: Matematika'),
      xmlP('Kelas: VIII'),
      xmlP('I. Pilihan Ganda'),
      xmlP('1. Hasil dari 2 + 3 adalah ...'),
      xmlP('A. 4  B. 5  C. 6  D. 7'),
      xmlP('2. Nilai 5 x 2 adalah ...'),
      xmlP('A. 10  B. 12  C. 15  D. 20'),
      // Simulasi grid opsi PG (jangan sampai terbaca sebagai kunci jawaban!)
      xmlTbl([
        ['1', 'A', 'B', 'C', 'D'],
        ['2', 'A', 'B', 'C', 'D'],
        ['3', 'A', 'B', 'C', 'D'],
      ]),
      xmlP('II. Essay / Uraian'),
      xmlP('1. Jelaskan konsep rasio sederhana!'),
      xmlP('2. Hitung luas persegi panjang 8x5 cm!'),
      xmlP('3. Sederhanakan pecahan 12/18!'),
      xmlP('4. Tentukan nilai x jika 2x = 14!'),
      xmlP('5. Buatlah contoh perbandingan senilai!'),
      xmlP('Bobot Penilaian: Pilihan Ganda 60% dan Essay 40%.'),
      xmlP('KUNCI JAWABAN PILIHAN GANDA'),
      xmlTbl([
        ['No', 'Kunci'],
        ['1', 'B'],
        ['2', 'A/C'],
        ['3', '*'],
        ['4', 'D'],
        ['5', 'A'],
      ]),
    ].join(''));

    const parsedDocx = await parseExamDocumentBytes('SOAL_ASAS_MTK_KELAS_8.docx', docxPgWithKey);
    assert(
      'Document Parser 11: Memisahkan naskah soal/LJK PG dari tabel KJ (multi-key, bonus, bobot 60/40, 5 essay)',
      parsedDocx.status === 'COMPLETE' &&
        parsedDocx.suggestedSubject === 'MTK – Matematika' &&
        parsedDocx.suggestedClass === '8A' &&
        parsedDocx.suggestedFormat === 'PG_AND_ESSAY' &&
        parsedDocx.answerKeys.join(',') === 'B,A/C,*,D,A' &&
        parsedDocx.pgWeightPercent === 60 &&
        parsedDocx.essayWeightPercent === 40 &&
        parsedDocx.detectedEssayCount === 5,
      `status=${parsedDocx.status}, subj=${parsedDocx.suggestedSubject}, cls=${parsedDocx.suggestedClass}, fmt=${parsedDocx.suggestedFormat}, keys=${parsedDocx.answerKeys.join(',')}, w=${parsedDocx.pgWeightPercent}/${parsedDocx.essayWeightPercent}, es=${parsedDocx.detectedEssayCount}`
    );

    // ── Test 43: ExamDocumentParser mendeteksi naskah 100% Essay (0 PG)
    const docxEssayOnly = buildSyntheticDocx([
      xmlP('ASESMEN SUMATIF AKHIR SEMESTER (ASAS) GANJIL 2026/2027'),
      xmlP('Mata Pelajaran: Biologi'),
      xmlP('Kelas: SMA'),
      xmlP('Jawablah pertanyaan uraian berikut dengan tepat!'),
      xmlP('1. Jelaskan struktur sel eukariotik!'),
      xmlP('2. Sebutkan fungsi mitokondria!'),
      xmlP('3. Jelaskan perbedaan mitosis dan meiosis!'),
      xmlP('4. Uraikan proses fotosintesis reaksi terang!'),
      xmlP('5. Mengapa enzim dipengaruhi suhu?'),
    ].join(''));
    const parsedEssayOnly = await parseExamDocumentBytes('BIOLOGI_SMA_URAIAN.docx', docxEssayOnly);
    assert(
      'Document Parser 12: Mendeteksi dokumen soal uraian murni sebagai ESSAY_ONLY (0 PG, 100% Essay)',
      parsedEssayOnly.status === 'ESSAY_ONLY' &&
        parsedEssayOnly.suggestedFormat === 'ESSAY_ONLY' &&
        parsedEssayOnly.suggestedSubject === 'Biologi' &&
        parsedEssayOnly.suggestedClass === 'SMA' &&
        parsedEssayOnly.answerKeys.length === 0 &&
        parsedEssayOnly.pgWeightPercent === 0 &&
        parsedEssayOnly.essayWeightPercent === 100 &&
        parsedEssayOnly.detectedEssayCount >= 5,
      `status=${parsedEssayOnly.status}, fmt=${parsedEssayOnly.suggestedFormat}, es=${parsedEssayOnly.detectedEssayCount}`
    );

    // ── Test 44: ExamDocumentParser mendeteksi naskah PG tanpa KJ tertulis (MISSING_KEYS_WITH_PG)
    const docxMissingKey = buildSyntheticDocx([
      xmlP('SOAL ASAS BAHASA INDONESIA KELAS 7'),
      xmlP('1. Kalimat utama pada paragraf tersebut adalah ...'),
      xmlP('A. Kalimat pertama'),
      xmlP('B. Kalimat kedua'),
      xmlP('C. Kalimat ketiga'),
      xmlP('D. Kalimat keempat'),
      xmlP('2. Makna kata konotasi adalah ...'),
      xmlP('A. Makna sebenarnya'),
      xmlP('B. Makna kiasan'),
      xmlP('C. Makna kamus'),
      xmlP('D. Makna leksikal'),
    ].join(''));
    const parsedMissing = await parseExamDocumentBytes('SOAL_ASAS_BINDO_7.docx', docxMissingKey);
    assert(
      'Document Parser 13: Naskah PG tanpa kunci tertulis berstatus MISSING_KEYS_WITH_PG & mengekstrak daftar soal',
      parsedMissing.status === 'MISSING_KEYS_WITH_PG' &&
        parsedMissing.suggestedSubject === 'B. Indonesia – Bahasa Indonesia' &&
        parsedMissing.mcqQuestions.length === 2,
      `status=${parsedMissing.status}, subj=${parsedMissing.suggestedSubject}, qCount=${parsedMissing.mcqQuestions.length}`
    );

    // ── Test 45: Katalog mapel sekolah mempertahankan 12 mapel inti + mapel ujian ASAS tambahan
    assert(
      'Katalog Mapel 14: OFFICIAL_SCHOOL_SUBJECTS tetap 12 mapel inti dan ALL_EXAM_SUBJECTS mencakup BK, Biologi, Ekonomi, Akuntansi, PJOK',
      OFFICIAL_SCHOOL_SUBJECTS.length === 12 &&
        ALL_EXAM_SUBJECTS.some((s) => s.code === 'BK') &&
        ALL_EXAM_SUBJECTS.some((s) => s.code === 'Biologi') &&
        ALL_EXAM_SUBJECTS.some((s) => s.code === 'Ekonomi') &&
        ALL_EXAM_SUBJECTS.some((s) => s.code === 'Akuntansi') &&
        ALL_EXAM_SUBJECTS.some((s) => s.code === 'PJOK'),
      `core=${OFFICIAL_SCHOOL_SUBJECTS.length}, all=${ALL_EXAM_SUBJECTS.length}`
    );

    // ── Test 46: Filter Multi-Kriteria Mobile/Desktop (Jenis Ujian ASTS/ASAS + Semester Ganjil/Genap + Kelas + Tahun Ajaran)
    const sampleAsas8a = {
      session_name: 'ASAS - MTK - Matematika - 8A (2026/2027)',
      exam_type: 'ASAS',
      semester: 'Ganjil',
      academic_year: '2026/2027',
      class_name: '8A',
    };
    const sampleAsts8a = {
      session_name: 'ASTS - MTK - Matematika - 8A (2026/2027)',
      exam_type: 'ASTS',
      semester: 'Ganjil',
      academic_year: '2026/2027',
      class_name: '8A',
    };
    const samplePatOld = {
      session_name: 'PAT ASAS B.ARAB Kelas 7',
      exam_type: 'PAS / UAS',
      semester: 'Genap',
      academic_year: '2025/2026',
      class_name: '7',
    };
    assert(
      'Filter Multi-Kriteria 15: resolveSessionExamType & isExamTypeMatch memisahkan ASAS vs ASTS vs PAS/UAS lintas semester & tahun ajaran',
      resolveSessionExamType(sampleAsas8a.exam_type, sampleAsas8a.session_name) === 'ASAS' &&
        resolveSessionExamType(samplePatOld.exam_type, samplePatOld.session_name) === 'PAS / UAS' &&
        isExamTypeMatch(sampleAsas8a, 'ASAS') &&
        !isExamTypeMatch(sampleAsas8a, 'ASTS') &&
        isExamTypeMatch(sampleAsts8a, 'ASTS') &&
        isSemesterMatch(sampleAsas8a, 'Ganjil') &&
        !isSemesterMatch(sampleAsas8a, 'Genap') &&
        isAcademicYearMatch(sampleAsas8a, '2026/2027') &&
        !isAcademicYearMatch(samplePatOld, '2026/2027') &&
        isClassMatch(sampleAsas8a.class_name, '8A'),
      `patType=${resolveSessionExamType(samplePatOld.exam_type, samplePatOld.session_name)}`
    );

    // ── Test 47: Default Essay Count = 5 di Scoring Helpers & Normalisasi Config
    const normPgEssay = normalizeScoringConfig({ format: 'PG_AND_ESSAY', pgWeight: 0.7, essayWeight: 0.3, essayCount: 0, essayMaxScore: 0 }, 40);
    const normEssayOnly = normalizeScoringConfig({ format: 'ESSAY_ONLY', pgWeight: 0, essayWeight: 1, essayCount: 0, essayMaxScore: 0 }, 0);
    const normPgOnly = normalizeScoringConfig({ format: 'PG_ONLY', pgWeight: 1, essayWeight: 0, essayCount: 0, essayMaxScore: 0 }, 40);
    assert(
      'Essay Default 16: DEFAULT_ESSAY_COUNT = 5 dan normalizeScoringConfig mengunci default 5 soal saat Essay aktif tanpa menimpa PG_ONLY',
      DEFAULT_ESSAY_COUNT === 5 &&
        normPgEssay.essayCount === 5 &&
        normPgEssay.essayMaxScore === 20 &&
        normEssayOnly.essayCount === 5 &&
        normEssayOnly.essayMaxScore === 100 &&
        normPgOnly.essayCount === 0 &&
        resolveEffectiveEssayCount(normPgEssay, 40) === 5 &&
        resolveEffectiveEssayCount(normPgOnly, 40) === 0,
      `pgEssay=${normPgEssay.essayCount}, essayOnly=${normEssayOnly.essayCount}, pgOnly=${normPgOnly.essayCount}`
    );

    // ── Test 48: Parser anti-inflasi Essay (tidak terbaca 10/3 secara keliru dari kunci/sub-daftar Informatika)
    const docxNoisyEssayWithKeys = buildSyntheticDocx([
      xmlP('ASESMEN SUMATIF AKHIR SEMESTER (ASAS) GANJIL 2026/2027'),
      xmlP('Mata Pelajaran: Informatika'),
      xmlP('Kelas: VII'),
      xmlP('B. Essay'),
      xmlP('1. Jelaskan pengertian web browser!'),
      xmlP('2. Sebutkan fungsi search engine!'),
      xmlP('3. Mengapa kita harus menjaga privasi?'),
      xmlP('4. Sebutkan 5 jenis izin browser!'),
      xmlP('5. Analisis kasus izin kamera!'),
      xmlP('KUNCI JAWABAN'),
      xmlP('6. Jawaban tambahan enam untuk materi ini'),
      xmlP('7. Jawaban tambahan tujuh untuk materi ini'),
      xmlP('8. Jawaban tambahan delapan untuk materi ini'),
      xmlP('9. Jawaban tambahan sembilan untuk materi ini'),
      xmlP('10. Jawaban tambahan sepuluh untuk materi ini'),
      xmlP('1. A  2. B  3. C  4. D  5. A'),
    ].join(''));
    const parsedNoisyInfo = await parseExamDocumentBytes(
      'INFORMATIKA_ASAS_GANJIL_KELAS_VII.docx',
      docxNoisyEssayWithKeys
    );

    const docxPartialEssay3 = buildSyntheticDocx([
      xmlP('ASESMEN SUMATIF AKHIR SEMESTER (ASAS) GANJIL 2026/2027'),
      xmlP('Mata Pelajaran: Informatika'),
      xmlP('Kelas: SMA'),
      xmlP('II. Essay'),
      xmlP('1. Jelaskan topologi jaringan komputer!'),
      xmlP('2. Jelaskan fungsi router dalam jaringan!'),
      xmlP('3. Jelaskan keamanan siber dasar!'),
      xmlP('KUNCI JAWABAN PILIHAN GANDA'),
      xmlP('1. C 2. B 3. C 4. B 5. B'),
    ].join(''));
    const parsedPartialSma = await parseExamDocumentBytes(
      'INFORMATIKA_ASAS_GANJIL_KELAS_SMA.docx',
      docxPartialEssay3
    );

    const docxExplicit10Essay = buildSyntheticDocx([
      xmlP('ASESMEN SUMATIF AKHIR SEMESTER'),
      xmlP('Mata Pelajaran: Matematika'),
      xmlP('Kelas: SMA'),
      xmlP('Bentuk Soal: 10 Soal Essay'),
      xmlP('1. Hitung turunan fungsi aljabar berikut!'),
    ].join(''));
    const parsedExplicit10 = await parseExamDocumentBytes(
      'MATEMATIKA_SMA_10_ESSAY.docx',
      docxExplicit10Essay
    );

    assert(
      'Essay Default 17: Parser mengembalikan default 5 soal untuk naskah Informatika berekor kunci/parsial, sambil menghormati deklarasi eksplisit 10 Soal Essay',
      parsedNoisyInfo.detectedEssayCount === 5 &&
        parsedNoisyInfo.essayRubrics.length <= 5 &&
        parsedPartialSma.detectedEssayCount === 5 &&
        parsedExplicit10.detectedEssayCount === 10,
      `noisyInfo=${parsedNoisyInfo.detectedEssayCount}, partialSma=${parsedPartialSma.detectedEssayCount}, explicit10=${parsedExplicit10.detectedEssayCount}`
    );

    // ── Test 49: Legacy / partial scoring_config dengan bobot essay > 0 tanpa format eksplisit tetap PG_AND_ESSAY (5 Essay)
    const legacyPgEssayFormat = resolveSessionExamFormat(
      { pgWeight: 0.7, essayWeight: 0.3, essayCount: 0, essayMaxScore: 0 },
      40
    );
    const legacyPgEssayNorm = normalizeScoringConfig(
      { pgWeight: 0.7, essayWeight: 0.3, essayCount: 0, essayMaxScore: 0 },
      40
    );
    const legacyPgZeroEssayFormat = resolveSessionExamFormat(
      { pgWeight: 0.7, essayWeight: 0.3, essayCount: 5, essayMaxScore: 20 },
      0
    );
    const legacyEssayOnlyFormat = resolveSessionExamFormat(
      { pgWeight: 0, essayWeight: 1, essayCount: 0, essayMaxScore: 0 },
      0
    );
    const intentionalPgOnlyFormat = resolveSessionExamFormat(
      { pgWeight: 1, essayWeight: 0, essayCount: 0, essayMaxScore: 0 },
      40
    );
    const intentionalPgOnlyNorm = normalizeScoringConfig(
      { format: 'PG_ONLY', pgWeight: 1, essayWeight: 0, essayCount: 5, essayMaxScore: 20 },
      40
    );
    assert(
      'Essay Default 18: Legacy config berbobot Essay > 0 pulih ke PG_AND_ESSAY (5 soal), sedangkan PG_ONLY intensional tetap tanpa Essay',
      legacyPgEssayFormat === 'PG_AND_ESSAY' &&
        legacyPgEssayNorm.format === 'PG_AND_ESSAY' &&
        legacyPgEssayNorm.essayCount === 5 &&
        legacyPgEssayNorm.essayMaxScore === 20 &&
        legacyPgZeroEssayFormat === 'PG_AND_ESSAY' &&
        legacyEssayOnlyFormat === 'ESSAY_ONLY' &&
        intentionalPgOnlyFormat === 'PG_ONLY' &&
        intentionalPgOnlyNorm.format === 'PG_ONLY' &&
        intentionalPgOnlyNorm.essayCount === 0,
      `fmt=${legacyPgEssayFormat}, count=${legacyPgEssayNorm.essayCount}, zeroKey=${legacyPgZeroEssayFormat}, essayOnly=${legacyEssayOnlyFormat}, pgOnly=${intentionalPgOnlyFormat}`
    );

    // ── Test 50: Utilitas Progres Penilaian Per Sesi & Per Mapel (exam-progress.utils)
    const makeMockSession = (
      id: string,
      subject: string,
      className: string,
      studentList: string[] = []
    ): ExamSessionRecord => ({
      id,
      session_name: `ASAS ${subject} ${className}`,
      teacher: 'Guru Test',
      subject,
      class_name: className,
      school_level: 'SMP',
      academic_year: '2026/2027',
      semester: 'Ganjil',
      exam_type: 'ASAS',
      answer_key: ['A', 'B', 'C', 'D'],
      student_list: studentList,
      kkm: 75,
      created_at: new Date().toISOString(),
    });

    const sessMtk7A = makeMockSession('s-mtk-7a', 'Matematika', '7A', ['S1', 'S2', 'S3', 'S4']);
    const sessMtk7B = makeMockSession('s-mtk-7b', 'Matematika', '7B', []);
    const sessIpa7A = makeMockSession('s-ipa-7a', 'IPA', '7A', []);
    const sessBindoNoTarget = makeMockSession('s-bindo-8a', 'Bahasa Indonesia', '8A', []);

    const progCountMap = {
      's-mtk-7a': 4, // 4/4 -> DONE
      's-mtk-7b': 2, // 2/5 -> IN_PROGRESS (dari classRosterCountMap['7B'] = 5)
      's-ipa-7a': 0, // 0/4 -> NOT_STARTED
      's-bindo-8a': 3, // no expected roster -> GRADED_NO_TARGET
    };
    const rosterMap = { '7A': 4, '7B': 5 };

    const pMtk7A = computeSessionGradingProgress(sessMtk7A, progCountMap, rosterMap);
    const pMtk7B = computeSessionGradingProgress(sessMtk7B, progCountMap, rosterMap);
    const pIpa7A = computeSessionGradingProgress(sessIpa7A, progCountMap, rosterMap);
    const pBindo = computeSessionGradingProgress(sessBindoNoTarget, progCountMap, rosterMap);

    assert(
      'Exam Progress 1: Status DONE, IN_PROGRESS, NOT_STARTED, dan GRADED_NO_TARGET terhitung jujur sesuai target rombel',
      pMtk7A.status === 'DONE' &&
        pMtk7A.percentage === 100 &&
        pMtk7B.status === 'IN_PROGRESS' &&
        pMtk7B.percentage === 40 &&
        pIpa7A.status === 'NOT_STARTED' &&
        pIpa7A.percentage === 0 &&
        pBindo.status === 'GRADED_NO_TARGET' &&
        pBindo.gradedCount === 3 &&
        pBindo.expectedCount === 0,
      `7A=${pMtk7A.status}(${pMtk7A.percentage}%), 7B=${pMtk7B.status}(${pMtk7B.percentage}%), IPA=${pIpa7A.status}, BINDO=${pBindo.status}`
    );

    const subjectCards = buildSubjectProgressCards(
      [sessIpa7A, sessMtk7A, sessMtk7B],
      progCountMap,
      rosterMap,
      'Matematika'
    );
    const mtkCard = subjectCards.find((c) => c.shortCode.toLowerCase().includes('mtk') || c.displayName === 'Matematika');
    const overallProg = computeOverallCorrectionSummary(subjectCards);

    assert(
      'Exam Progress 2: Agregasi kartu per mapel memprioritaskan Mapel Anda dan menghitung breakdown kelas secara akurat',
      subjectCards.length === 2 &&
        subjectCards[0]?.isTeachingMatch === true &&
        Boolean(mtkCard) &&
        mtkCard!.gradedCount === 6 &&
        mtkCard!.expectedCount === 9 &&
        mtkCard!.completedSessionCount === 1 &&
        mtkCard!.inProgressSessionCount === 1 &&
        mtkCard!.classBreakdowns.length === 2 &&
        overallProg.totalSessions === 3 &&
        overallProg.completedSessions === 1 &&
        overallProg.totalGraded === 6,
      `cards=${subjectCards.length}, mtkGraded=${mtkCard?.gradedCount}/${mtkCard?.expectedCount}, overallSessions=${overallProg.completedSessions}/${overallProg.totalSessions}`
    );

    // ── Test 51: Repository & MockProvider getExamSessionProgressSummary
    const progSess1 = await ExamCorrectionRepository.saveSession({
      session_name: 'Progress Summary Sesi 1',
      teacher: 'Guru Progres',
      subject: 'Matematika',
      class_name: '7A',
      school_level: 'SMP',
      answer_key: ['A', 'B', 'C', 'D'],
      student_list: ['Ani', 'Budi'],
      kkm: 75,
    });
    const progSess2 = await ExamCorrectionRepository.saveSession({
      session_name: 'Progress Summary Sesi 2',
      teacher: 'Guru Progres',
      subject: 'IPA',
      class_name: '7B',
      school_level: 'SMP',
      answer_key: ['A', 'B', 'C', 'D'],
      student_list: ['Citra'],
      kkm: 75,
    });
    await ExamCorrectionRepository.saveGradedStudent({
      session_id: progSess1.id,
      name: 'Ani',
      mcq_answers: { 1: 'A', 2: 'B', 3: 'C', 4: 'D' },
      mcq_score: 100,
      essay_score: 0,
      final_score: 100,
      correct: 4,
      wrong: 0,
      csi: 0,
      lps: 0,
      essay_scores: [],
    });
    await ExamCorrectionRepository.saveGradedStudent({
      session_id: progSess1.id,
      name: 'Budi',
      mcq_answers: { 1: 'A', 2: 'A', 3: 'A', 4: 'A' },
      mcq_score: 25,
      essay_score: 0,
      final_score: 25,
      correct: 1,
      wrong: 3,
      csi: 0,
      lps: 0,
      essay_scores: [],
    });

    const summaryMap = await ExamCorrectionRepository.getSessionProgressSummary([
      progSess1.id,
      progSess2.id,
    ]);
    assert(
      'Exam Progress 3: ExamCorrectionRepository.getSessionProgressSummary menghitung jumlah siswa ternilai per session_id',
      summaryMap[progSess1.id] === 2 && summaryMap[progSess2.id] === 0,
      `s1=${summaryMap[progSess1.id]}, s2=${summaryMap[progSess2.id]}`
    );

    await ExamCorrectionRepository.deleteSession(progSess1.id);
    await ExamCorrectionRepository.deleteSession(progSess2.id);

    // ── Test 44: SupabaseProvider.getExamSessionProgressSummary paginates > 1,000 rows, handles > 250 sessions & ignores soft-deleted rows
    const { SupabaseProvider } = await import('../../providers/supabase-provider.service');
    const supaProvider = new SupabaseProvider();
    const allManyIds = Array.from({ length: 280 }, (_, idx) => `sess_${String(idx + 1).padStart(3, '0')}`);
    const info9AId = allManyIds[270];
    const info7Id = allManyIds[274];

    const mockRows: Array<{ id: number; session_id: string; is_deleted: boolean }> = [];
    for (let i = 0; i < 1200; i++) {
      mockRows.push({
        id: i + 1,
        session_id: i % 10 === 0 ? allManyIds[1] : allManyIds[0],
        is_deleted: false,
      });
    }
    for (let i = 0; i < 20; i++) {
      mockRows.push({ id: 2000 + i, session_id: info9AId, is_deleted: false });
    }
    for (let i = 0; i < 4; i++) {
      mockRows.push({ id: 2100 + i, session_id: info7Id, is_deleted: false });
    }
    mockRows.push({ id: 2200, session_id: info7Id, is_deleted: true });
    mockRows.push({ id: 2201, session_id: info9AId, is_deleted: true });

    let rpcFailMode = true;
    let rangeQueriesExecuted = 0;
    const fakeSupabaseClient = {
      rpc: async (_fn: string, params: { p_session_ids: string[] | null }) => {
        if (rpcFailMode) {
          return { data: null, error: { message: 'function not installed' } };
        }
        const rpcCounts = new Map<string, number>();
        for (const row of mockRows) {
          if (row.is_deleted) continue;
          if (!params.p_session_ids || params.p_session_ids.includes(row.session_id)) {
            rpcCounts.set(row.session_id, (rpcCounts.get(row.session_id) || 0) + 1);
          }
        }
        return {
          data: Array.from(rpcCounts.entries()).map(([session_id, graded_count]) => ({
            session_id,
            graded_count,
          })),
          error: null,
        };
      },
      from: (_table: string) => {
        let filterSessionIds: string[] = [];
        return {
          select: (_cols: string) => ({
            in: (_col: string, vals: string[]) => {
              filterSessionIds = vals;
              return {
                order: (_orderCol: string) => ({
                  range: async (from: number, to: number) => {
                    rangeQueriesExecuted += 1;
                    const matching = mockRows.filter((r) => filterSessionIds.includes(r.session_id));
                    return { data: matching.slice(from, to + 1), error: null };
                  },
                }),
              };
            },
          }),
        };
      },
    };
    (supaProvider as any).client = fakeSupabaseClient;

    const paginatedCounts = await supaProvider.getExamSessionProgressSummary(allManyIds, undefined, true);
    assert(
      'Exam Progress 4: SupabaseProvider tidak terpotong batas 1.000 baris atau batas 250 sesi serta mengabaikan is_deleted',
      paginatedCounts[info9AId] === 20 &&
        paginatedCounts[info7Id] === 4 &&
        rangeQueriesExecuted >= 3,
      `info9A=${paginatedCounts[info9AId]}, info7=${paginatedCounts[info7Id]}, pages=${rangeQueriesExecuted}`
    );

    // ── Test 45: Fast SQL RPC path + forceRefresh cache bypass
    rpcFailMode = false;
    const beforeRangeQueries = rangeQueriesExecuted;
    const rpcCountsResult = await supaProvider.getExamSessionProgressSummary(
      [info9AId, info7Id, 'sess_empty'],
      undefined,
      true
    );
    assert(
      'Exam Progress 5: RPC get_gm_session_graded_counts dipakai terlebih dahulu tanpa query tabel penuh & tetap akurat',
      rpcCountsResult[info9AId] === 20 &&
        rpcCountsResult[info7Id] === 4 &&
        rpcCountsResult['sess_empty'] === 0 &&
        rangeQueriesExecuted === beforeRangeQueries,
      `rpc9A=${rpcCountsResult[info9AId]}, rpc7=${rpcCountsResult[info7Id]}, deltaQueries=${rangeQueriesExecuted - beforeRangeQueries}`
    );

    // ── Test 46 & 47: Papan Keyboard Koreksi Cepat (A, B, C, D) helpers
    const {
      mapKeyboardEventToCorrectionAction,
      computeNextCursorAfterSelect,
      computePrevCursorAfterBackspace,
    } = await import('../../utils/exam-keyboard.utils');

    const opts = ['A', 'B', 'C', 'D'];
    const actA = mapKeyboardEventToCorrectionAction({ key: 'a', targetTagName: 'BODY' }, opts);
    const actD = mapKeyboardEventToCorrectionAction({ key: 'D', targetTagName: 'DIV' }, opts);
    const actE = mapKeyboardEventToCorrectionAction({ key: 'E', targetTagName: 'DIV' }, opts);
    const actBlockedInput = mapKeyboardEventToCorrectionAction({ key: 'a', targetTagName: 'INPUT' }, opts);
    const actBlockedCtrlA = mapKeyboardEventToCorrectionAction({ key: 'a', ctrlKey: true, targetTagName: 'BODY' }, opts);
    const actUndo = mapKeyboardEventToCorrectionAction({ key: 'z', ctrlKey: true, targetTagName: 'BODY' }, opts);
    const actBs = mapKeyboardEventToCorrectionAction({ key: 'Backspace', targetTagName: 'BODY' }, opts);
    const actPrev = mapKeyboardEventToCorrectionAction({ key: 'ArrowLeft', targetTagName: 'BODY' }, opts);
    const actNext = mapKeyboardEventToCorrectionAction({ key: 'ArrowRight', targetTagName: 'BODY' }, opts);
    const actSave = mapKeyboardEventToCorrectionAction({ key: 'Enter', targetTagName: 'BODY' }, opts);

    assert(
      'Keyboard Koreksi 1: Tombol A-D dipetakan akurat, E ditolak, dan aman diabaikan saat mengetik di INPUT atau Ctrl+A',
      actA?.type === 'SELECT_OPTION' &&
        actA.option === 'A' &&
        actD?.type === 'SELECT_OPTION' &&
        actD.option === 'D' &&
        actE === null &&
        actBlockedInput === null &&
        actBlockedCtrlA === null &&
        actUndo?.type === 'UNDO' &&
        actBs?.type === 'BACKSPACE' &&
        actPrev?.type === 'PREV' &&
        actNext?.type === 'NEXT' &&
        actSave?.type === 'SAVE'
    );

    const nextQ1 = computeNextCursorAfterSelect(1, 30);
    const nextQ30 = computeNextCursorAfterSelect(30, 30);
    const bsEmptyAt2 = computePrevCursorAfterBackspace(2, false);
    const bsFilledAt2 = computePrevCursorAfterBackspace(2, true);
    assert(
      'Keyboard Koreksi 2: Auto-advance cursor (1->2, clamp 30->30) & Backspace pintar hapus nomor sekarang atau mundur 1 nomor',
      nextQ1 === 2 &&
        nextQ30 === 30 &&
        bsEmptyAt2.targetQuestion === 1 &&
        bsEmptyAt2.nextCursor === 1 &&
        bsFilledAt2.targetQuestion === 2 &&
        bsFilledAt2.nextCursor === 2,
      `nextQ1=${nextQ1}, bsEmpty=${bsEmptyAt2.targetQuestion}, bsFilled=${bsFilledAt2.targetQuestion}`
    );

    const { computeEssayKeypadScores, isAllPgQuestionsAnswered } = await import('../../utils/exam-keyboard.utils');
    const essayAct3 = mapKeyboardEventToCorrectionAction({ key: '3', targetTagName: 'BODY' }, opts, 'ESSAY', 4);
    const essayActOver = mapKeyboardEventToCorrectionAction({ key: '6', targetTagName: 'BODY' }, opts, 'ESSAY', 4);
    const grid4 = computeEssayKeypadScores(4);
    const grid10 = computeEssayKeypadScores(10);
    const doneAll = isAllPgQuestionsAnswered(3, { 1: 'A', 2: 'B', 3: 'C' });
    const notDoneAll = isAllPgQuestionsAnswered(3, { 1: 'A', 3: 'C' });

    assert(
      'Keyboard Koreksi 3: Mode Essay mendukung ketik angka 1-4, preset [0,1,2,3,4], dan deteksi tuntas PG untuk transisi otomatis',
      essayAct3?.type === 'SELECT_ESSAY_SCORE' &&
        essayAct3.score === 3 &&
        essayActOver === null &&
        grid4.join(',') === '0,1,2,3,4' &&
        grid10.join(',') === '0,1,2,3,4,10' &&
        doneAll === true &&
        notDoneAll === false,
      `grid4=${grid4.join(',')}, doneAll=${doneAll}`
    );

    // ── Test 55: Default Global PG + Essay & Upgrade Hanya Sesi Kosong (0 Data Siswa)
    const fallbackUnconfigured = resolveSessionExamFormat(undefined, 40);
    const fallbackEmptyCfg = resolveSessionExamFormat({}, 40);
    const docPgOnlyNoEssayText = await parseExamDocumentBytes('KJ_INF_8B.docx', docxMissingKey);

    const mockEmptyPgOnlySession: ExamSessionRecord = makeMockSession('sess_empty_pg', 'Informatika', '8B', []);
    mockEmptyPgOnlySession.scoring_config = {
      format: 'PG_ONLY',
      pgWeight: 1,
      essayWeight: 0,
      essayCount: 0,
      essayMaxScore: 0,
      sourceFileName: 'INFORMATIKA_8B.docx',
    };

    const mockGradedPgOnlySession: ExamSessionRecord = makeMockSession('sess_graded_pg', 'PAI', '9A', []);
    mockGradedPgOnlySession.scoring_config = {
      format: 'PG_ONLY',
      pgWeight: 1,
      essayWeight: 0,
      essayCount: 0,
      essayMaxScore: 0,
    };

    const mockEmptyEssayOnlySession: ExamSessionRecord = makeMockSession('sess_empty_essay', 'Biologi', 'SMA', []);
    mockEmptyEssayOnlySession.answer_key = [];
    mockEmptyEssayOnlySession.scoring_config = {
      format: 'ESSAY_ONLY',
      pgWeight: 0,
      essayWeight: 1,
      essayCount: 15,
      essayMaxScore: 100,
    };

    const upgradeResult = upgradeEmptySessionsToPgAndEssay(
      [mockEmptyPgOnlySession, mockGradedPgOnlySession, mockEmptyEssayOnlySession],
      { sess_empty_pg: 0, sess_graded_pg: 20, sess_empty_essay: 0 }
    );
    const upEmpty = upgradeResult.sessions.find((s) => s.id === 'sess_empty_pg');
    const keptGraded = upgradeResult.sessions.find((s) => s.id === 'sess_graded_pg');
    const keptEssayOnly = upgradeResult.sessions.find((s) => s.id === 'sess_empty_essay');

    assert(
      'Global PG+Essay 1: Default unconfigured & parser PG menjadi PG_AND_ESSAY, dan auto-upgrade hanya mengubah sesi kosong (0 siswa)',
      fallbackUnconfigured === 'PG_AND_ESSAY' &&
        fallbackEmptyCfg === 'PG_AND_ESSAY' &&
        docPgOnlyNoEssayText.suggestedFormat === 'PG_AND_ESSAY' &&
        docPgOnlyNoEssayText.detectedEssayCount === 5 &&
        docPgOnlyNoEssayText.pgWeightPercent === 70 &&
        docPgOnlyNoEssayText.essayWeightPercent === 30 &&
        shouldUpgradeEmptySessionToPgAndEssay(mockEmptyPgOnlySession, 0) === true &&
        shouldUpgradeEmptySessionToPgAndEssay(mockGradedPgOnlySession, 20) === false &&
        upgradeResult.upgradedSessions.length === 1 &&
        upEmpty?.scoring_config?.format === 'PG_AND_ESSAY' &&
        upEmpty?.scoring_config?.pgWeight === 0.7 &&
        upEmpty?.scoring_config?.essayWeight === 0.3 &&
        upEmpty?.scoring_config?.essayCount === 5 &&
        upEmpty?.scoring_config?.essayMaxScore === 20 &&
        upEmpty?.scoring_config?.sourceFileName === 'INFORMATIKA_8B.docx' &&
        keptGraded?.scoring_config?.format === 'PG_ONLY' &&
        keptEssayOnly?.scoring_config?.format === 'ESSAY_ONLY',
      `unconf=${fallbackUnconfigured}, docFmt=${docPgOnlyNoEssayText.suggestedFormat}, upgraded=${upgradeResult.upgradedSessions.length}, emptyFmt=${upEmpty?.scoring_config?.format}, gradedFmt=${keptGraded?.scoring_config?.format}`
    );
  } catch (err: any) {
    assert('Fatal Execution: Question Correction Test Suite threw an uncaught error', false, err?.message);
  }

  return { passed, failed, results };
};
