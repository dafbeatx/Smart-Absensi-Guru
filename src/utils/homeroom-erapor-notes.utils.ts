import * as XLSX from 'xlsx';
import type { HomeroomStudentDevelopmentItem } from '../types/homeroom.types';
import { triggerBlobDownload } from './html.utils';

export type EraporSemester = 'GANJIL' | 'GENAP';
export type EraporNoteTone = 'FORMAL' | 'MOTIVASI' | 'RINGKAS';
export type EraporExamScope = 'ALL' | 'ASAS' | 'ASTS';

export interface EraporNoteOptions {
  semester: EraporSemester;
  tone: EraporNoteTone;
  className?: string;
  academicYear?: string;
}

export interface EraporNoteRowExport {
  student: HomeroomStudentDevelopmentItem;
  note: string;
  isEdited: boolean;
}

const STORAGE_NOTES_PREFIX = 'saga_homeroom_erapor_notes_v1';
const STORAGE_COPIED_PREFIX = 'saga_homeroom_erapor_copied_v1';

/**
 * Formats student name for formal e-Rapor prose.
 * Converts ALL-CAPS names (e.g. "ALYA PUTRI") to Title Case while preserving mixed-case input.
 */
export function formatStudentDisplayName(rawName: string): string {
  const trimmed = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (!trimmed) return 'Siswa';
  const isAllUpper = trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed);
  if (!isAllUpper) return trimmed;
  return trimmed
    .toLowerCase()
    .split(' ')
    .map((word) => (word ? word.charAt(0).toUpperCase() + word.slice(1) : ''))
    .join(' ');
}

/**
 * Deterministic hash so consecutive students receive varied natural openings
 * without randomness flickering on re-render.
 */
function hashStudentSeed(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * Scopes a student's subject scores by exam type (ALL / ASAS / ASTS)
 * and recalculates aggregate counters consistently.
 */
export function scopeStudentScoresByExam(
  student: HomeroomStudentDevelopmentItem,
  examScope: EraporExamScope
): HomeroomStudentDevelopmentItem {
  if (examScope === 'ALL') return student;
  const scopedScores = student.subjectScores.filter(
    (sc) => sc.examType.toUpperCase() === examScope
  );
  if (scopedScores.length === 0) {
    return {
      ...student,
      subjectScores: [],
      averageScore: null,
      gradedSubjectsCount: 0,
      passedSubjectsCount: 0,
      remedialSubjectsCount: 0,
    };
  }
  const total = scopedScores.reduce((acc, sc) => acc + sc.finalScore, 0);
  const passed = scopedScores.filter((sc) => sc.finalScore >= sc.kkm).length;
  return {
    ...student,
    subjectScores: scopedScores,
    averageScore: Number((total / scopedScores.length).toFixed(1)),
    gradedSubjectsCount: scopedScores.length,
    passedSubjectsCount: passed,
    remedialSubjectsCount: scopedScores.length - passed,
  };
}

function joinIndonesianList(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} dan ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, serta ${items[items.length - 1]}`;
}

function buildClosingSentence(
  semester: EraporSemester,
  tone: EraporNoteTone,
  className: string | undefined,
  status: HomeroomStudentDevelopmentItem['developmentStatus']
): string {
  const isFinalGrade = /^(9|9A|9B|XII|12|SMA)$/i.test(String(className || '').trim());

  if (tone === 'RINGKAS') {
    if (status === 'PERLU_PENDAMPINGAN') {
      return semester === 'GENAP'
        ? 'Perlu pendampingan belajar intensif bersama orang tua sebelum tahun ajaran berikutnya.'
        : 'Tingkatkan kedisiplinan belajar dan komunikasi dengan wali kelas di semester genap.';
    }
    return semester === 'GENAP'
      ? isFinalGrade
        ? 'Pertahankan prestasi baik ini sebagai bekal melanjutkan ke jenjang berikutnya.'
        : 'Pertahankan capaian positif ini untuk menghadapi jenjang kelas berikutnya.'
      : 'Pertahankan semangat belajar agar capaian pada semester berikutnya semakin optimal.';
  }

  if (status === 'PERLU_PENDAMPINGAN') {
    if (tone === 'MOTIVASI') {
      return semester === 'GENAP'
        ? 'Dengan bimbingan rutin di sekolah dan dukungan penuh orang tua di rumah, Ananda diyakini mampu menunjukkan kemajuan yang lebih baik.'
        : 'Mari terus bersemangat memperbaiki kebiasaan belajar dan berkonsultasi dengan guru mapel agar hasil semester genap jauh lebih maksimal.';
    }
    return semester === 'GENAP'
      ? 'Kerja sama orang tua dalam mendampingi kebiasaan belajar di rumah sangat diharapkan untuk kesiapan belajar pada jenjang berikutnya.'
      : 'Diharapkan kerja sama orang tua dan kedisiplinan belajar mandiri agar ketuntasan belajar pada semester berikutnya dapat terpenuhi.';
  }

  if (status === 'BERPRESTASI') {
    if (tone === 'MOTIVASI') {
      return semester === 'GENAP'
        ? isFinalGrade
          ? 'Teruslah berkarya dan jaga kerendahan hati sebagai bekal meraih cita-cita di jenjang pendidikan selanjutnya.'
          : 'Teruslah menginspirasi teman sebaya dan pertahankan semangat belajar yang luar biasa ini di kelas berikutnya.'
        : 'Terus kembangkan potensi terbaik Ananda dan jadikan capaian semester ini sebagai pijakan prestasi yang lebih tinggi.';
    }
    return semester === 'GENAP'
      ? isFinalGrade
        ? 'Pertahankan prestasi akademik dan akhlak mulia ini sebagai bekal menuju jenjang pendidikan selanjutnya.'
        : 'Pertahankan prestasi serta keteladanan ini agar terus berkembang pada jenjang kelas berikutnya.'
      : 'Pertahankan konsistensi belajar dan keteladanan sikap ini pada semester berikutnya.';
  }

  if (tone === 'MOTIVASI') {
    return semester === 'GENAP'
      ? 'Terus tingkatkan rasa percaya diri dan ketekunan agar potensi Ananda semakin berkembang di tingkat selanjutnya.'
      : 'Terus jaga semangat belajar dan tingkatkan ketelitian agar prestasi pada semester berikutnya semakin meningkat.';
  }

  return semester === 'GENAP'
    ? isFinalGrade
      ? 'Diharapkan terus menjaga semangat belajar dan kesiapan diri dalam menempuh jenjang pendidikan berikutnya.'
      : 'Diharapkan terus mempertahankan sikap positif dan meningkatkan ketekunan belajar di kelas berikutnya.'
    : 'Diharapkan terus menjaga konsistensi belajar dan keaktifan kelas pada semester berikutnya.';
}

/**
 * Generates an automatic, pedagogical homeroom teacher note ready to paste into e-Rapor.
 * Pure & deterministic so an entire class can be generated instantaneously offline/online.
 */
export function generateAutomaticEraporNote(
  student: HomeroomStudentDevelopmentItem,
  options: EraporNoteOptions
): string {
  const displayName = formatStudentDisplayName(student.fullName);
  const { semester, tone, className } = options;
  const variant = hashStudentSeed(`${student.studentId}_${student.fullName}_${semester}_${tone}`) % 3;

  const sortedPassed = [...student.subjectScores]
    .filter((s) => s.finalScore >= s.kkm)
    .sort((a, b) => b.finalScore - a.finalScore);
  const topSubjects = sortedPassed.slice(0, 2).map((s) => s.subject);
  const remedialSubjects = [...student.subjectScores]
    .filter((s) => s.finalScore < s.kkm)
    .sort((a, b) => a.finalScore - b.finalScore)
    .slice(0, 3)
    .map((s) => s.subject);

  const hasGrades = student.gradedSubjectsCount > 0 && student.averageScore !== null;
  const avg = student.averageScore;

  // Determine effective tone status from actual scoped data + points
  const effectiveStatus: HomeroomStudentDevelopmentItem['developmentStatus'] =
    student.remedialSubjectsCount > 0 || (avg !== null && avg < 75) || student.nawasenaPoints < 0
      ? 'PERLU_PENDAMPINGAN'
      : (avg !== null && avg >= 85 && student.nawasenaPoints >= 0) || student.nawasenaPoints >= 30
      ? 'BERPRESTASI'
      : 'BAIK';

  const attitudePhrase =
    student.nawasenaPoints >= 30
      ? tone === 'RINGKAS'
        ? 'sikap santun dan disiplin sangat baik'
        : 'menunjukkan sikap santun, disiplin, dan keteladanan yang sangat baik selama pembelajaran'
      : student.nawasenaPoints >= 0
      ? tone === 'RINGKAS'
        ? 'sikap dan kedisiplinan baik'
        : 'menunjukkan sikap sopan, kedisiplinan, dan kerja sama yang baik bersama guru maupun teman'
      : tone === 'RINGKAS'
      ? 'perlu penguatan kedisiplinan'
      : 'masih memerlukan penguatan kedisiplinan serta kepatuhan terhadap tata tertib sekolah';

  const closing = buildClosingSentence(semester, tone, className || student.className, effectiveStatus);

  // Case 1: Belum ada nilai ujian yang masuk
  if (!hasGrades) {
    if (tone === 'RINGKAS') {
      return `Ananda ${displayName} memiliki ${attitudePhrase}. ${closing}`;
    }
    return `Selama mengikuti kegiatan pembelajaran semester ini, Ananda ${displayName} ${attitudePhrase}. ${closing}`;
  }

  // Case 2: Ringkas (<= ~240 karakter untuk kolom e-Rapor yang ketat)
  if (tone === 'RINGKAS') {
    if (effectiveStatus === 'PERLU_PENDAMPINGAN') {
      const remPart =
        remedialSubjects.length > 0
          ? `perlu bimbingan lebih pada mapel ${joinIndonesianList(remedialSubjects)}`
          : `capaian nilai rata-rata ${avg} perlu ditingkatkan`;
      return `Ananda ${displayName} ${remPart} dengan ${attitudePhrase}. ${closing}`;
    }
    if (effectiveStatus === 'BERPRESTASI') {
      const topPart = topSubjects.length > 0 ? `, unggul di ${joinIndonesianList(topSubjects)}` : '';
      return `Ananda ${displayName} meraih capaian sangat baik (rata-rata ${avg}${topPart}) serta ${attitudePhrase}. ${closing}`;
    }
    return `Ananda ${displayName} menuntaskan ${student.passedSubjectsCount} dari ${student.gradedSubjectsCount} mapel dengan rata-rata ${avg} dan ${attitudePhrase}. ${closing}`;
  }

  // Case 3: Perlu Pendampingan (konstruktif, tidak menghakimi, tidak membocorkan isu privat BK)
  if (effectiveStatus === 'PERLU_PENDAMPINGAN') {
    const academicPart =
      remedialSubjects.length > 0
        ? `Ananda ${displayName} telah berupaya mengikuti pembelajaran dengan ${student.passedSubjectsCount} dari ${student.gradedSubjectsCount} mata pelajaran tuntas, namun masih perlu pendampingan khusus pada ${joinIndonesianList(remedialSubjects)}.`
        : `Ananda ${displayName} memperoleh nilai rata-rata ${avg} sehingga masih perlu peningkatan ketekunan belajar agar seluruh kompetensi tercapai optimal.`;

    const attitudePart =
      student.nawasenaPoints < 0
        ? 'Di sisi perilaku, Ananda perlu dibiasakan lebih tertib dan fokus saat kegiatan kelas berlangsung.'
        : `Dari segi karakter, Ananda ${attitudePhrase}.`;

    return `${academicPart} ${attitudePart} ${closing}`;
  }

  // Case 4: Berprestasi
  if (effectiveStatus === 'BERPRESTASI') {
    const topHighlight =
      topSubjects.length > 0 ? `, terutama pada mata pelajaran ${joinIndonesianList(topSubjects)}` : '';
    const openings = [
      `Ananda ${displayName} menunjukkan perkembangan akademik yang sangat membanggakan dengan rata-rata nilai ${avg} dan seluruh mata pelajaran tuntas${topHighlight}.`,
      `Capaian belajar Ananda ${displayName} pada semester ini sangat baik dengan nilai rata-rata ${avg}${topHighlight} serta ketuntasan penuh pada ${student.gradedSubjectsCount} mata pelajaran.`,
      `Selamat atas prestasi Ananda ${displayName} yang berhasil meraih nilai rata-rata ${avg} dengan hasil menonjol${topHighlight}.`,
    ];
    const body = tone === 'MOTIVASI' ? openings[2] : openings[variant];
    return `${body} Selain itu, Ananda ${attitudePhrase}. ${closing}`;
  }

  // Case 5: Perkembangan Baik
  const topHint = topSubjects.length > 0 ? ` dengan hasil menonjol pada ${joinIndonesianList(topSubjects)}` : '';
  const goodOpenings = [
    `Ananda ${displayName} menunjukkan perkembangan belajar yang baik dengan rata-rata nilai ${avg} (${student.passedSubjectsCount}/${student.gradedSubjectsCount} mapel tuntas)${topHint}.`,
    `Selama semester ini, Ananda ${displayName} mengikuti pembelajaran dengan stabil dan menuntaskan seluruh ${student.gradedSubjectsCount} mata pelajaran yang dinilai dengan rata-rata ${avg}${topHint}.`,
    `Perkembangan akademik Ananda ${displayName} tergolong baik dengan rata-rata ${avg}${topHint} dan ketuntasan belajar yang terjaga.`,
  ];
  const opening = tone === 'MOTIVASI' ? goodOpenings[0] : goodOpenings[variant];
  return `${opening} Ananda juga ${attitudePhrase}. ${closing}`;
}

export function buildEraporStorageKey(
  academicYear: string,
  semester: EraporSemester,
  className: string
): string {
  const safeYear = String(academicYear || '2026/2027').replace(/[^0-9a-zA-Z_-]/g, '');
  const safeClass = String(className || '9A').replace(/[^0-9a-zA-Z_-]/g, '');
  return `${safeYear}_${semester}_${safeClass}`;
}

export function loadSavedEraporNoteOverrides(scopeKey: string): Record<string, string> {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(`${STORAGE_NOTES_PREFIX}_${scopeKey}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveEraporNoteOverride(
  scopeKey: string,
  studentId: string,
  note: string
): Record<string, string> {
  const current = loadSavedEraporNoteOverrides(scopeKey);
  const next = { ...current, [studentId]: note };
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(`${STORAGE_NOTES_PREFIX}_${scopeKey}`, JSON.stringify(next));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
  return next;
}

export function removeEraporNoteOverride(
  scopeKey: string,
  studentId: string
): Record<string, string> {
  const current = loadSavedEraporNoteOverrides(scopeKey);
  const next = { ...current };
  delete next[studentId];
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(`${STORAGE_NOTES_PREFIX}_${scopeKey}`, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}

export function clearAllEraporNoteOverrides(scopeKey: string): Record<string, string> {
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(`${STORAGE_NOTES_PREFIX}_${scopeKey}`);
    } catch {
      // Ignore storage errors
    }
  }
  return {};
}

export function loadCopiedEraporStudentIds(scopeKey: string): string[] {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${STORAGE_COPIED_PREFIX}_${scopeKey}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveCopiedEraporStudentIds(scopeKey: string, ids: string[]): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${STORAGE_COPIED_PREFIX}_${scopeKey}`, JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // Ignore storage errors
  }
}

export function buildBulkEraporClipboardText(
  rows: EraporNoteRowExport[],
  meta: { className: string; academicYear: string; semester: EraporSemester; teacherName: string }
): string {
  const semLabel = meta.semester === 'GANJIL' ? 'Semester Ganjil' : 'Semester Genap';
  const header = [
    `CATATAN WALI KELAS E-RAPOR — KELAS ${meta.className}`,
    `Tahun Ajaran: ${meta.academicYear} (${semLabel})`,
    `Wali Kelas: ${meta.teacherName}`,
    '----------------------------------------',
  ];

  const body = rows.map((row, idx) => {
    const avgLabel =
      row.student.averageScore !== null ? `Rata-rata ${row.student.averageScore.toFixed(1)}` : 'Belum ada nilai';
    return `${idx + 1}. ${row.student.fullName} (${avgLabel} | Sikap ${
      row.student.nawasenaPoints >= 0 ? `+${row.student.nawasenaPoints}` : row.student.nawasenaPoints
    })\n   ${row.note}`;
  });

  return [...header, ...body].join('\n');
}

export function exportEraporNotesToExcel(
  rows: EraporNoteRowExport[],
  meta: { className: string; academicYear: string; semester: EraporSemester; teacherName: string }
): string {
  const semLabel = meta.semester === 'GANJIL' ? 'Ganjil' : 'Genap';
  const sheetRows = rows.map((row, idx) => ({
    No: idx + 1,
    NISN: row.student.nisn || '-',
    'Nama Siswa': row.student.fullName,
    Kelas: row.student.className,
    'Rata-rata Nilai':
      row.student.averageScore !== null ? Number(row.student.averageScore.toFixed(1)) : '-',
    'Mapel Tuntas': `${row.student.passedSubjectsCount}/${row.student.gradedSubjectsCount}`,
    'Poin Sikap': row.student.nawasenaPoints,
    'Status Perkembangan':
      row.student.developmentStatus === 'BERPRESTASI'
        ? 'Berprestasi'
        : row.student.developmentStatus === 'PERLU_PENDAMPINGAN'
        ? 'Perlu Pendampingan'
        : 'Baik',
    'Catatan Wali Kelas (E-Rapor)': row.note,
    'Jumlah Karakter': row.note.length,
    Sumber: row.isEdited ? 'Diedit Wali Kelas' : 'Otomatis Sistem',
  }));

  const worksheet = XLSX.utils.json_to_sheet(sheetRows);
  worksheet['!cols'] = [
    { wch: 5 },
    { wch: 14 },
    { wch: 28 },
    { wch: 8 },
    { wch: 14 },
    { wch: 12 },
    { wch: 11 },
    { wch: 18 },
    { wch: 70 },
    { wch: 14 },
    { wch: 18 },
  ];

  const workbook = XLSX.utils.book_new();
  const safeSheetName = `Rapor ${meta.className} ${semLabel}`.slice(0, 31);
  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheetName);

  const safeClass = String(meta.className || 'Kelas').replace(/[^0-9a-zA-Z_-]/g, '');
  const safeYear = String(meta.academicYear || '2026_2027').replace(/[^0-9a-zA-Z_-]/g, '_');
  const filename = `Catatan_Wali_Kelas_E-Rapor_${safeClass}_${semLabel}_${safeYear}.xlsx`;

  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, filename);
  return filename;
}
