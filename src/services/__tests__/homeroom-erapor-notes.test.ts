import type { HomeroomStudentDevelopmentItem } from '../../types/homeroom.types';
import {
  buildBulkEraporClipboardText,
  formatStudentDisplayName,
  generateAutomaticEraporNote,
  scopeStudentScoresByExam,
} from '../../utils/homeroom-erapor-notes.utils';
import { GroqAIService } from '../groq-ai.service';
import type { TestResultItem, TestSuiteResult } from '../test-runner.service';

function makeStudent(overrides: Partial<HomeroomStudentDevelopmentItem> = {}): HomeroomStudentDevelopmentItem {
  return {
    studentId: 'stu_01',
    nis: '2026001',
    nisn: '0091234567',
    fullName: 'ALYA PUTRI RAMADHANI',
    className: '9A',
    gender: 'P',
    avatarUrl: null,
    averageScore: 89,
    gradedSubjectsCount: 3,
    passedSubjectsCount: 3,
    remedialSubjectsCount: 0,
    subjectScores: [
      {
        sessionId: 's1',
        sessionName: 'ASAS Informatika 9A',
        subject: 'Informatika',
        examType: 'ASAS',
        academicYear: '2026/2027',
        kkm: 75,
        finalScore: 94,
        mcqScore: 70,
        essayScore: 24,
        remedialStatus: 'PASSED',
      },
      {
        sessionId: 's2',
        sessionName: 'ASAS Matematika 9A',
        subject: 'Matematika',
        examType: 'ASAS',
        academicYear: '2026/2027',
        kkm: 75,
        finalScore: 88,
        mcqScore: 65,
        essayScore: 23,
        remedialStatus: 'PASSED',
      },
      {
        sessionId: 's3',
        sessionName: 'ASTS Bahasa Indonesia 9A',
        subject: 'Bahasa Indonesia',
        examType: 'ASTS',
        academicYear: '2026/2027',
        kkm: 75,
        finalScore: 85,
        mcqScore: 63,
        essayScore: 22,
        remedialStatus: 'PASSED',
      },
    ],
    nawasenaPoints: 35,
    pointsUsedToday: 0,
    syncedWithNawasena: true,
    recentBehaviorLogs: [],
    counselingCount: 0,
    publicToNawasenaCount: 0,
    developmentStatus: 'BERPRESTASI',
    attentionReasons: ['Capaian nilai & karakter unggul'],
    ...overrides,
  };
}

export async function runHomeroomEraporNotesTestSuite(): Promise<TestSuiteResult> {
  const results: TestResultItem[] = [];
  const check = (testName: string, condition: boolean, details?: string) => {
    results.push({
      testName,
      status: condition ? 'PASS' : 'FAIL',
      details,
    });
  };

  // 1. Title case formatting for ALL-CAPS student names
  const formattedName = formatStudentDisplayName('ALYA PUTRI RAMADHANI');
  check(
    '1. Format nama siswa huruf kapital menjadi Title Case',
    formattedName === 'Alya Putri Ramadhani',
    `name=${formattedName}`
  );

  // 2. Berprestasi note generation
  const topStudent = makeStudent();
  const topNote = generateAutomaticEraporNote(topStudent, {
    semester: 'GANJIL',
    tone: 'FORMAL',
    className: '9A',
    academicYear: '2026/2027',
  });
  check(
    '2. Catatan otomatis siswa berprestasi menyertakan nama, nilai, dan mapel unggul',
    topNote.includes('Ananda Alya Putri Ramadhani') &&
      topNote.includes('89') &&
      topNote.includes('Informatika'),
    topNote
  );

  // 3. Support student & BK privacy guard (never leaks raw private counseling topic)
  const supportStudent = makeStudent({
    studentId: 'stu_02',
    fullName: 'Rafi Pratama',
    averageScore: 71,
    gradedSubjectsCount: 2,
    passedSubjectsCount: 1,
    remedialSubjectsCount: 1,
    subjectScores: [
      {
        sessionId: 's10',
        sessionName: 'ASAS IPA 9A',
        subject: 'IPA',
        examType: 'ASAS',
        academicYear: '2026/2027',
        kkm: 75,
        finalScore: 64,
        mcqScore: 44,
        essayScore: 20,
        remedialStatus: 'NONE',
      },
      {
        sessionId: 's11',
        sessionName: 'ASAS IPS 9A',
        subject: 'IPS',
        examType: 'ASAS',
        academicYear: '2026/2027',
        kkm: 75,
        finalScore: 78,
        mcqScore: 58,
        essayScore: 20,
        remedialStatus: 'PASSED',
      },
    ],
    nawasenaPoints: -5,
    counselingCount: 1,
    latestCounselingTopic: 'MASALAH_PRIVAT_KELUARGA_SENSITIF',
    developmentStatus: 'PERLU_PENDAMPINGAN',
  });
  const supportNote = generateAutomaticEraporNote(supportStudent, {
    semester: 'GENAP',
    tone: 'FORMAL',
    className: '9A',
  });
  check(
    '3. Catatan pendampingan menyebut mapel perlu dibantu tanpa membocorkan topik privat BK',
    supportNote.includes('IPA') && !supportNote.includes('MASALAH_PRIVAT_KELUARGA_SENSITIF'),
    supportNote
  );

  // 4. Student with no exam grades yet
  const ungradedStudent = makeStudent({
    studentId: 'stu_03',
    fullName: 'Nadia Zahra',
    averageScore: null,
    gradedSubjectsCount: 0,
    passedSubjectsCount: 0,
    remedialSubjectsCount: 0,
    subjectScores: [],
    nawasenaPoints: 15,
    developmentStatus: 'BAIK',
  });
  const ungradedNote = generateAutomaticEraporNote(ungradedStudent, {
    semester: 'GANJIL',
    tone: 'MOTIVASI',
    className: '8A',
  });
  check(
    '4. Siswa tanpa nilai ujian tetap mendapat catatan sikap yang rapi',
    ungradedNote.includes('Ananda Nadia Zahra') && ungradedNote.length >= 60,
    ungradedNote
  );

  // 5. Ringkas tone stays compact for strict e-Rapor character limit
  const conciseNote = generateAutomaticEraporNote(topStudent, {
    semester: 'GENAP',
    tone: 'RINGKAS',
    className: '9A',
  });
  check(
    '5. Mode Ringkas menghasilkan catatan singkat <= 260 karakter',
    conciseNote.length > 30 && conciseNote.length <= 260,
    `len=${conciseNote.length}`
  );

  // 6. Exam scope filter recalculates averages accurately
  const astsOnly = scopeStudentScoresByExam(topStudent, 'ASTS');
  check(
    '6. Filter sumber nilai ASTS menghitung rata-rata khusus ASTS (85)',
    astsOnly.gradedSubjectsCount === 1 && astsOnly.averageScore === 85,
    `count=${astsOnly.gradedSubjectsCount}, avg=${astsOnly.averageScore}`
  );

  // 7. Bulk clipboard export contains class header and student entries
  const bulkText = buildBulkEraporClipboardText(
    [
      { student: topStudent, note: topNote, isEdited: false },
      { student: supportStudent, note: supportNote, isEdited: true },
    ],
    {
      className: '9A',
      academicYear: '2026/2027',
      semester: 'GANJIL',
      teacherName: 'Ustadzah Siti Aminah',
    }
  );
  check(
    '7. Format salin massal memuat header kelas dan daftar catatan seluruh siswa',
    bulkText.includes('KELAS 9A') &&
      bulkText.includes('1. ALYA PUTRI RAMADHANI') &&
      bulkText.includes('2. Rafi Pratama'),
    `len=${bulkText.length}`
  );

  // 8. GroqAIService offline fallback returns valid non-empty e-Rapor note
  const aiRes = await GroqAIService.generateHomeroomEraporNote({
    student: topStudent,
    semester: 'GANJIL',
    tone: 'FORMAL',
    className: '9A',
    academicYear: '2026/2027',
  });
  check(
    '8. GroqAIService.generateHomeroomEraporNote fallback offline berjalan aman',
    Boolean(aiRes.note && aiRes.note.includes('Alya Putri Ramadhani')),
    `source=${aiRes.source}, len=${aiRes.note.length}`
  );

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  return {
    suiteName: 'Catatan Wali Kelas Otomatis E-Rapor Suite',
    passed,
    failed,
    results,
  };
}
