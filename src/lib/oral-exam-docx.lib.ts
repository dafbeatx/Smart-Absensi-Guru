/**
 * SMART ABSENSI GURU — ORAL EXAM OFFICIAL WORD (.DOCX) & SHARED PRINT CONTEXT
 * Menghasilkan file Microsoft Word OOXML (.docx) asli menggunakan fflate tanpa dependensi eksternal tambahan.
 * Cocok untuk blangko/format penilaian manual (ketika penguji tidak menginput di web)
 * maupun dokumen rekap penilaian resmi berbasis 3 kriteria (skala 0-100 & predikat A-D).
 */

import { zipSync, strToU8 } from 'fflate';
import { resolveSchoolLevel } from '../utils/class.utils';
import { escapeXml, getLevelSchoolBranding, sanitizeNpp, triggerBlobDownload } from '../utils/html.utils';
import {
  getBtqScopeShortLabel,
  getEffectiveStudentBtqScope,
  getEffectiveSubjectScope,
  getOralExamSessionTrack,
  ORAL_EXAM_SCHEDULE_LABEL,
  resolveCriteriaLabels,
  type OralExamAssignment,
  type OralExamCriteriaLabels,
  type OralExamCriteriaScores,
  type OralExamGrade,
  type OralExamSession,
  type OralExamSubjectScope,
  type OralExamTrack,
} from '../types/oral-exam.types';
import {
  calculateCriteriaAverageAndPredicate,
  calculateDirectScorePredicate,
  resolveDefaultOralExamDate,
} from '../utils/oral-exam-scoring.utils';

export type OralExamPrintMode = 'AUTO' | 'BLANK' | 'FILLED';

export interface SubjectExportCellValues {
  c1: string;
  c2: string;
  c3: string;
  finalScore: string;
  predicate: string;
}

export interface ResolvedStudentExportRow {
  number: number;
  studentName: string;
  nisn: string;
  className: string;
  btqScopeLabel: string;
  skipBtq: boolean;
  skipHafalan: boolean;
  english: SubjectExportCellValues;
  arabic: SubjectExportCellValues;
  btq: SubjectExportCellValues;
  hafalan: SubjectExportCellValues;
  notes: string;
}

export interface OralExamExportContext {
  session: OralExamSession;
  track: OralExamTrack;
  isBahasa: boolean;
  scope: OralExamSubjectScope;
  showEnglish: boolean;
  showArabic: boolean;
  showBtq: boolean;
  showHafalan: boolean;
  isLandscape: boolean;
  criteriaLabels: OralExamCriteriaLabels;
  hasAnyAssessedScore: boolean;
  isBlankSheet: boolean;
  level: 'SMP' | 'SMA';
  institutionName: string;
  schoolAddress: string;
  logoPath: string;
  classDisplay: string;
  scopeDisplay: string;
  docTitle: string;
  examinerNpp: string | null;
  formattedDate: string;
  signatureDateText: string;
  metadataDateText: string;
  isMixedBtqScope: boolean;
  rows: ResolvedStudentExportRow[];
}

function resolveSubjectValues(
  criteria: OralExamCriteriaScores | undefined,
  storedScore: number | null | undefined,
  storedPredicate: OralExamGrade | null | undefined,
  assessedFlag: boolean | undefined,
  allowLegacyZeroWithoutFlag: boolean,
  emptyToken: string
): SubjectExportCellValues & { hasValue: boolean } {
  const calc = calculateCriteriaAverageAndPredicate(criteria);
  if (calc.filledCount > 0) {
    return {
      hasValue: true,
      c1: calc.scores[0] !== null ? String(calc.scores[0]) : emptyToken,
      c2: calc.scores[1] !== null ? String(calc.scores[1]) : emptyToken,
      c3: calc.scores[2] !== null ? String(calc.scores[2]) : emptyToken,
      finalScore: calc.averageScore !== null ? String(calc.averageScore) : emptyToken,
      predicate: calc.predicate || emptyToken,
    };
  }

  const hasLegacyScore =
    assessedFlag !== false &&
    typeof storedScore === 'number' &&
    !Number.isNaN(storedScore) &&
    (allowLegacyZeroWithoutFlag || assessedFlag === true || storedScore > 0);

  if (hasLegacyScore) {
    return {
      hasValue: true,
      c1: emptyToken,
      c2: emptyToken,
      c3: emptyToken,
      finalScore: String(storedScore),
      predicate: storedPredicate || calculateDirectScorePredicate(storedScore) || emptyToken,
    };
  }

  return {
    hasValue: false,
    c1: emptyToken,
    c2: emptyToken,
    c3: emptyToken,
    finalScore: emptyToken,
    predicate: emptyToken,
  };
}

/**
 * Membangun objek OralExamSession siap-cetak/unduh langsung dari data Penempatan Penguji (OralExamAssignment)
 * tanpa mewajibkan penguji membuka atau menyimpan sesi di web terlebih dahulu.
 */
export function buildOralExamSessionFromAssignment(
  assignment: OralExamAssignment,
  track: OralExamTrack,
  options?: {
    academicYear?: string;
    semester?: 'GANJIL' | 'GENAP';
    date?: string;
  }
): OralExamSession {
  const isBahasa = track === 'BAHASA';
  const scope: OralExamSubjectScope = isBahasa ? assignment.bahasaScope : assignment.btqScope;
  const criteria = resolveCriteriaLabels(
    isBahasa ? assignment.bahasaCriteria : assignment.btqCriteria,
    track
  );
  const year = options?.academicYear || assignment.academicYear || '2026/2027';
  const semester = options?.semester || 'GANJIL';
  const classDisplay = assignment.className === 'SMA' ? 'SMA' : `Kelas ${assignment.className}`;

  const scopeTitle =
    scope === 'ENGLISH_ONLY'
      ? 'FORMAT PENILAIAN UJIAN LISAN BAHASA INGGRIS'
      : scope === 'ARABIC_ONLY'
        ? 'FORMAT PENILAIAN UJIAN LISAN BAHASA ARAB'
        : isBahasa
          ? 'FORMAT PENILAIAN UJIAN LISAN BAHASA INGGRIS & BAHASA ARAB'
          : scope === 'BTQ_ONLY'
            ? 'FORMAT PENILAIAN UJIAN BTQ'
            : scope === 'HAFALAN_ONLY'
              ? 'FORMAT PENILAIAN UJIAN HAFALAN'
              : 'FORMAT PENILAIAN BTQ DAN HAFALAN';

  const nowIso = new Date().toISOString();
  return {
    id: `template_${assignment.id}_${track}`,
    templateType: isBahasa ? 'BAHASA_INGGRIS_ARAB' : 'BTQ_HAFALAN',
    subjectScope: scope,
    criteriaLabels: criteria,
    groupId: assignment.id,
    title: `${scopeTitle} - ${classDisplay}`,
    academicYear: year,
    semester,
    examinerUserId: assignment.examinerUserId ?? null,
    examinerName: assignment.examinerName || 'Guru Penguji',
    examinerNpp: assignment.examinerNpp ?? null,
    roomNumber: assignment.roomNumber,
    className: assignment.className,
    date: options?.date || resolveDefaultOralExamDate(),
    totalQuestions: 3,
    students: (assignment.students || []).map((st, idx) => ({
      studentId: st.studentId || `${assignment.id}_st_${idx + 1}`,
      studentName: st.studentName,
      nisn: st.nisn,
      className: st.className || assignment.className,
      btqScope: st.btqScope,
    })),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Mengonversi daftar Penempatan Penguji menjadi daftar OralExamSession sesuai jalur aktif (atau semua jalur tiap penguji).
 */
export function buildSessionsFromAssignments(
  assignments: OralExamAssignment[],
  options?: {
    track?: OralExamTrack;
    existingSessions?: OralExamSession[];
    academicYear?: string;
    semester?: 'GANJIL' | 'GENAP';
    preferExistingScores?: boolean;
  }
): OralExamSession[] {
  const result: OralExamSession[] = [];
  const existingList = options?.existingSessions || [];

  assignments.forEach((grp) => {
    if (!grp.isActive) return;
    const tracks: OralExamTrack[] = options?.track
      ? grp.examTracks.includes(options.track)
        ? [options.track]
        : []
      : grp.examTracks;

    tracks.forEach((track) => {
      if (options?.preferExistingScores) {
        const matched = existingList.find((s) => {
          if (getOralExamSessionTrack(s) !== track) return false;
          if (s.groupId && s.groupId === grp.id) return true;
          return (
            s.className === grp.className &&
            (s.roomNumber || '') === (grp.roomNumber || '') &&
            s.examinerName.trim().toLowerCase() === grp.examinerName.trim().toLowerCase()
          );
        });
        if (matched) {
          const existingIds = new Set(matched.students.map((st) => st.studentId));
          const existingNames = new Set(
            matched.students.map((st) => st.studentName.trim().toLowerCase())
          );
          const missingAssignedStudents = (grp.students || []).filter(
            (as) =>
              !existingIds.has(as.studentId) &&
              !existingNames.has(as.studentName.trim().toLowerCase())
          );
          if (missingAssignedStudents.length > 0) {
            result.push({
              ...matched,
              students: [
                ...matched.students,
                ...missingAssignedStudents.map((st, idx) => ({
                  studentId: st.studentId || `${grp.id}_st_${matched.students.length + idx + 1}`,
                  studentName: st.studentName,
                  nisn: st.nisn,
                  className: st.className || grp.className,
                  btqScope: st.btqScope,
                })),
              ],
            });
          } else {
            result.push(matched);
          }
          return;
        }
      }
      result.push(
        buildOralExamSessionFromAssignment(grp, track, {
          academicYear: options?.academicYear,
          semester: options?.semester,
        })
      );
    });
  });

  return result;
}

/**
 * Memetakan seluruh data sesi menjadi struktur siap cetak/ekspor yang konsisten antara PDF dan DOCX.
 */
export function resolveOralExamExportContext(
  session: OralExamSession,
  mode: OralExamPrintMode = 'AUTO',
  options?: { emptyCellToken?: string }
): OralExamExportContext {
  const track = getOralExamSessionTrack(session);
  const isBahasa = track === 'BAHASA';
  const scope = getEffectiveSubjectScope(session);

  const showEnglish = isBahasa && scope !== 'ARABIC_ONLY';
  const showArabic = isBahasa && scope !== 'ENGLISH_ONLY';
  const showBtq =
    !isBahasa &&
    (session.students.length > 0
      ? session.students.some((st) => getEffectiveStudentBtqScope(st, scope) !== 'HAFALAN_ONLY')
      : scope !== 'HAFALAN_ONLY');
  const showHafalan =
    !isBahasa &&
    (session.students.length > 0
      ? session.students.some((st) => getEffectiveStudentBtqScope(st, scope) !== 'BTQ_ONLY')
      : scope !== 'BTQ_ONLY');

  const isLandscape = (showEnglish && showArabic) || (showBtq && showHafalan);
  const criteriaLabels = resolveCriteriaLabels(session.criteriaLabels, track);

  let detectedAssessed = false;
  if (mode !== 'BLANK') {
    for (const s of session.students) {
      const hasCriteriaOrScore =
        (showEnglish &&
          resolveSubjectValues(s.englishCriteria, s.englishScore, s.englishPredicate, s.englishAssessed, false, '').hasValue) ||
        (showArabic &&
          resolveSubjectValues(s.arabicCriteria, s.arabicScore, s.arabicPredicate, s.arabicAssessed, false, '').hasValue) ||
        (showBtq && resolveSubjectValues(s.btqCriteria, s.btqScore, s.btqPredicate, undefined, true, '').hasValue) ||
        (showHafalan &&
          resolveSubjectValues(s.hafalanCriteria, s.hafalanScore, s.hafalanPredicate, undefined, true, '').hasValue);
      if (hasCriteriaOrScore || Boolean(s.notes && s.notes.trim())) {
        detectedAssessed = true;
        break;
      }
    }
  }

  const isBlankSheet = mode === 'BLANK' ? true : mode === 'FILLED' ? false : !detectedAssessed;
  const emptyToken = isBlankSheet ? '' : options?.emptyCellToken ?? '';

  const rows: ResolvedStudentExportRow[] = session.students.map((s, idx) => {
    const studentBtqScope = !isBahasa ? getEffectiveStudentBtqScope(s, scope) : 'BOTH';
    const skipBtq = !isBahasa && studentBtqScope === 'HAFALAN_ONLY';
    const skipHafalan = !isBahasa && studentBtqScope === 'BTQ_ONLY';

    const emptyVals: SubjectExportCellValues = {
      c1: emptyToken,
      c2: emptyToken,
      c3: emptyToken,
      finalScore: emptyToken,
      predicate: emptyToken,
    };

    const engVals = isBlankSheet
      ? emptyVals
      : resolveSubjectValues(s.englishCriteria, s.englishScore, s.englishPredicate, s.englishAssessed, false, emptyToken);
    const araVals = isBlankSheet
      ? emptyVals
      : resolveSubjectValues(s.arabicCriteria, s.arabicScore, s.arabicPredicate, s.arabicAssessed, false, emptyToken);
    const btqVals = isBlankSheet
      ? emptyVals
      : resolveSubjectValues(s.btqCriteria, s.btqScore, s.btqPredicate, undefined, true, emptyToken);
    const hafVals = isBlankSheet
      ? emptyVals
      : resolveSubjectValues(s.hafalanCriteria, s.hafalanScore, s.hafalanPredicate, undefined, true, emptyToken);

    return {
      number: idx + 1,
      studentName: s.studentName,
      nisn: s.nisn || '',
      className: s.className || session.className,
      btqScopeLabel: getBtqScopeShortLabel(studentBtqScope),
      skipBtq,
      skipHafalan,
      english: engVals,
      arabic: araVals,
      btq: btqVals,
      hafalan: hafVals,
      notes: isBlankSheet ? '' : s.notes?.trim() || '',
    };
  });

  const level = resolveSchoolLevel(session.className);
  const levelBranding = getLevelSchoolBranding(level);
  const schoolAddress =
    level === 'SMA'
      ? 'Bogor, Jawa Barat'
      : 'Jl. Raya Ciampea No. 12, Ciampea, Kab. Bogor, Jawa Barat 16620';

  const parsedDate = session.date ? new Date(`${session.date}T12:00:00+07:00`) : new Date();
  const formattedDate = (Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate).toLocaleDateString(
    'id-ID',
    {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    }
  );

  const classDisplay = session.className === 'SMA' ? 'Jenjang SMA' : `Kelas ${session.className}`;
  const scopeDisplay = isBahasa
    ? showEnglish && showArabic
      ? 'Bahasa Inggris & Bahasa Arab'
      : showEnglish
        ? 'Bahasa Inggris'
        : 'Bahasa Arab'
    : showBtq && showHafalan
      ? 'BTQ & Hafalan'
      : showBtq
        ? "BTQ (Baca Tulis Al-Qur'an)"
        : 'Hafalan / Tahfidz';

  const defaultDocTitle = isBlankSheet
    ? isBahasa
      ? showEnglish && showArabic
        ? 'FORMAT PENILAIAN UJIAN LISAN BAHASA INGGRIS & BAHASA ARAB'
        : showEnglish
          ? 'FORMAT PENILAIAN UJIAN LISAN BAHASA INGGRIS'
          : 'FORMAT PENILAIAN UJIAN LISAN BAHASA ARAB'
      : showBtq && showHafalan
        ? 'FORMAT PENILAIAN BTQ DAN HAFALAN'
        : showBtq
          ? 'FORMAT PENILAIAN UJIAN BTQ'
          : 'FORMAT PENILAIAN UJIAN HAFALAN'
    : isBahasa
      ? showEnglish && showArabic
        ? 'DAFTAR PENILAIAN UJIAN LISAN BAHASA INGGRIS & BAHASA ARAB'
        : showEnglish
          ? 'DAFTAR PENILAIAN UJIAN LISAN BAHASA INGGRIS'
          : 'DAFTAR PENILAIAN UJIAN LISAN BAHASA ARAB'
      : showBtq && showHafalan
        ? 'DAFTAR PENILAIAN BTQ DAN HAFALAN'
        : showBtq
          ? 'DAFTAR PENILAIAN UJIAN BTQ'
          : 'DAFTAR PENILAIAN UJIAN HAFALAN';

  const normalizedCustomTitle = session.title?.trim() || '';
  let docTitle = normalizedCustomTitle || defaultDocTitle;
  if (isBlankSheet) {
    if (!normalizedCustomTitle) {
      docTitle = defaultDocTitle;
    } else if (/^(?:DAFTAR\s+)?PENILAIAN\b/i.test(normalizedCustomTitle)) {
      docTitle = normalizedCustomTitle.replace(/^(?:DAFTAR\s+)?PENILAIAN\b/i, 'FORMAT PENILAIAN').toUpperCase();
    } else if (/^UJIAN LISAN\b/i.test(normalizedCustomTitle)) {
      docTitle = normalizedCustomTitle.replace(/^UJIAN LISAN\b/i, 'FORMAT PENILAIAN UJIAN LISAN').toUpperCase();
    } else if (/^FORMAT\s+PENILAIAN/i.test(normalizedCustomTitle)) {
      docTitle = normalizedCustomTitle.toUpperCase();
    } else {
      docTitle = `FORMAT PENILAIAN ${normalizedCustomTitle.toUpperCase()}`;
    }
  }

  const isMixedBtqScope =
    !isBahasa && rows.some((r) => r.skipBtq || r.skipHafalan);

  return {
    session,
    track,
    isBahasa,
    scope,
    showEnglish,
    showArabic,
    showBtq,
    showHafalan,
    isLandscape,
    criteriaLabels,
    hasAnyAssessedScore: detectedAssessed,
    isBlankSheet,
    level,
    institutionName: levelBranding.institutionName,
    schoolAddress,
    logoPath: levelBranding.logoPath,
    classDisplay,
    scopeDisplay,
    docTitle,
    examinerNpp: sanitizeNpp(session.examinerNpp),
    formattedDate,
    metadataDateText: isBlankSheet
      ? '.................................. (30 Nov – 04 Des 2026)'
      : formattedDate,
    signatureDateText: isBlankSheet
      ? 'Bogor, ...................................... 2026'
      : `Bogor, ${formattedDate}`,
    isMixedBtqScope,
    rows,
  };
}

// ============================================================================
// OOXML WORD (.DOCX) BUILDER ENGINE
// ============================================================================

const CONTENT_TYPES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

const ROOT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const DOCUMENT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>
        <w:color w:val="0F172A"/>
        <w:sz w:val="20"/>
        <w:szCs w:val="20"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
  </w:style>
</w:styles>`;

interface ParagraphRunOptions {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  sizePt?: number;
  color?: string;
}

interface ParagraphOptions extends ParagraphRunOptions {
  align?: 'left' | 'center' | 'right' | 'both';
  spaceBefore?: number;
  spaceAfter?: number;
  lineSpacing?: number;
  keepNext?: boolean;
  doubleBottomBorder?: boolean;
}

function buildRunXml(text: string, opts: ParagraphRunOptions = {}): string {
  const halfPts = Math.round((opts.sizePt ?? 10) * 2);
  const color = opts.color ?? '0F172A';
  return `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>${opts.bold ? '<w:b/>' : ''}${opts.italic ? '<w:i/>' : ''}<w:color w:val="${color}"/><w:sz w:val="${halfPts}"/><w:szCs w:val="${halfPts}"/>${opts.underline ? '<w:u w:val="single"/>' : ''}</w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function buildParagraphXml(runsXml: string, opts: ParagraphOptions = {}): string {
  const pBdr = opts.doubleBottomBorder
    ? `<w:pBdr><w:bottom w:val="double" w:sz="8" w:space="4" w:color="0F172A"/></w:pBdr>`
    : '';
  const spacing = `<w:spacing w:before="${opts.spaceBefore ?? 0}" w:after="${opts.spaceAfter ?? 0}" w:line="${opts.lineSpacing ?? 240}" w:lineRule="auto"/>`;
  const jc = opts.align ? `<w:jc w:val="${opts.align}"/>` : '';
  const keepNext = opts.keepNext ? '<w:keepNext/>' : '';
  return `<w:p><w:pPr>${keepNext}${pBdr}${spacing}${jc}</w:pPr>${runsXml}</w:p>`;
}

function buildTextParagraphXml(text: string, opts: ParagraphOptions = {}): string {
  if (!text) {
    return buildParagraphXml('', opts);
  }
  return buildParagraphXml(buildRunXml(text, opts), opts);
}

interface TableCellOptions {
  widthDxa: number;
  gridSpan?: number;
  vMerge?: 'restart' | 'continue';
  shading?: string;
  vAlign?: 'top' | 'center' | 'bottom';
  marginTop?: number;
  marginBottom?: number;
  marginLeft?: number;
  marginRight?: number;
  noBorders?: boolean;
}

function buildCellXml(contentXml: string, opts: TableCellOptions): string {
  const gridSpan = opts.gridSpan && opts.gridSpan > 1 ? `<w:gridSpan w:val="${opts.gridSpan}"/>` : '';
  const vMerge =
    opts.vMerge === 'restart'
      ? '<w:vMerge w:val="restart"/>'
      : opts.vMerge === 'continue'
        ? '<w:vMerge/>'
        : '';
  const tcBorders = opts.noBorders
    ? `<w:tcBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/></w:tcBorders>`
    : '';
  const shd = opts.shading ? `<w:shd w:val="clear" w:color="auto" w:fill="${opts.shading}"/>` : '';
  const tcMar = `<w:tcMar><w:top w:w="${opts.marginTop ?? 60}" w:type="dxa"/><w:left w:w="${opts.marginLeft ?? 85}" w:type="dxa"/><w:bottom w:w="${opts.marginBottom ?? 60}" w:type="dxa"/><w:right w:w="${opts.marginRight ?? 85}" w:type="dxa"/></w:tcMar>`;
  const vAlign = `<w:vAlign w:val="${opts.vAlign ?? 'center'}"/>`;

  return `<w:tc><w:tcPr><w:tcW w:w="${opts.widthDxa}" w:type="dxa"/>${gridSpan}${vMerge}${tcBorders}${shd}${tcMar}${vAlign}</w:tcPr>${contentXml || '<w:p/>'}</w:tc>`;
}

function buildRowXml(
  cellsXml: string,
  options?: { heightDxa?: number; isHeader?: boolean; cantSplit?: boolean }
): string {
  const cantSplit = options?.cantSplit === false ? '' : '<w:cantSplit/>';
  const trHeight = options?.heightDxa
    ? `<w:trHeight w:val="${options.heightDxa}" w:hRule="atLeast"/>`
    : '';
  const tblHeader = options?.isHeader ? '<w:tblHeader/>' : '';
  const trPr = cantSplit || trHeight || tblHeader ? `<w:trPr>${cantSplit}${trHeight}${tblHeader}</w:trPr>` : '';
  return `<w:tr>${trPr}${cellsXml}</w:tr>`;
}

function buildSectionPrXml(isLandscape: boolean): string {
  const pgSz = isLandscape
    ? '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>'
    : '<w:pgSz w:w="11906" w:h="16838"/>';
  return `<w:sectPr>${pgSz}<w:pgMar w:top="720" w:right="794" w:bottom="720" w:left="794" w:header="400" w:footer="400" w:gutter="0"/></w:sectPr>`;
}

function buildSubjectDocxSectionXml(ctx: OralExamExportContext): {
  bodyXml: string;
  sectPrXml: string;
} {
  const usableWidth = ctx.isLandscape ? 15250 : 10318;
  const subjectCount = (ctx.showEnglish ? 1 : 0) + (ctx.showArabic ? 1 : 0) + (ctx.showBtq ? 1 : 0) + (ctx.showHafalan ? 1 : 0);

  // 1. Official School Letterhead (KOP)
  const kopXml = [
    buildTextParagraphXml(ctx.institutionName, {
      align: 'center',
      sizePt: 14,
      bold: true,
      color: '0F172A',
      spaceAfter: 25,
    }),
    buildTextParagraphXml(ctx.schoolAddress, {
      align: 'center',
      sizePt: 9,
      color: '475569',
      spaceAfter: 120,
      doubleBottomBorder: true,
    }),
  ].join('');

  // 2. Document Title & Academic Year / Schedule Line
  const titleXml = [
    buildTextParagraphXml(ctx.docTitle, {
      align: 'center',
      sizePt: 11.5,
      bold: true,
      underline: true,
      spaceBefore: 100,
      spaceAfter: 30,
      keepNext: true,
    }),
    buildTextParagraphXml(
      `Tahun Ajaran ${ctx.session.academicYear}  |  Semester ${ctx.session.semester}  |  Pelaksanaan: ${ORAL_EXAM_SCHEDULE_LABEL}`,
      {
        align: 'center',
        sizePt: 9.5,
        bold: true,
        color: '334155',
        spaceAfter: 120,
        keepNext: true,
      }
    ),
  ].join('');

  // 3. Structured 4-Column Identity Box
  const mCol1 = Math.round(usableWidth * 0.14);
  const mCol2 = Math.round(usableWidth * 0.36);
  const mCol3 = Math.round(usableWidth * 0.15);
  const mCol4 = usableWidth - mCol1 - mCol2 - mCol3;

  const metaCell = (label: string, val: string, width: number, isLabel: boolean) =>
    buildCellXml(
      buildTextParagraphXml(isLabel ? label : val, {
        sizePt: 9.5,
        bold: isLabel || label === 'Penguji',
        color: isLabel ? '334155' : '0F172A',
      }),
      {
        widthDxa: width,
        shading: isLabel ? 'F8FAFC' : undefined,
        marginTop: 45,
        marginBottom: 45,
        marginLeft: 80,
        marginRight: 80,
      }
    );

  const metaRowsXml = [
    buildRowXml(
      metaCell('Penguji', '', mCol1, true) +
        metaCell('Penguji', `: ${ctx.session.examinerName}`, mCol2, false) +
        metaCell('Kelas / Jenjang', '', mCol3, true) +
        metaCell('', `: ${ctx.classDisplay}`, mCol4, false),
      { heightDxa: 280 }
    ),
    buildRowXml(
      metaCell('NPP / NIP', '', mCol1, true) +
        metaCell('', `: ${ctx.examinerNpp || '........................................'}`, mCol2, false) +
        metaCell('Ruang Ujian', '', mCol3, true) +
        metaCell('', `: ${ctx.session.roomNumber || '................................'}`, mCol4, false),
      { heightDxa: 280 }
    ),
    buildRowXml(
      metaCell('Mata Uji', '', mCol1, true) +
        metaCell('', `: ${ctx.scopeDisplay}`, mCol2, false) +
        metaCell('Tanggal Ujian', '', mCol3, true) +
        metaCell('', `: ${ctx.metadataDateText}`, mCol4, false),
      { heightDxa: 280 }
    ),
  ].join('');

  const metaTableXml = `<w:tbl><w:tblPr><w:tblW w:w="${usableWidth}" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/></w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="${mCol1}"/><w:gridCol w:w="${mCol2}"/><w:gridCol w:w="${mCol3}"/><w:gridCol w:w="${mCol4}"/></w:tblGrid>${metaRowsXml}</w:tbl>`;

  // 4. Criteria & Grade Conversion Box
  const qColWidth = Math.floor(usableWidth / 4);
  const qLastWidth = usableWidth - qColWidth * 3;
  const rubricHeaderPara =
    buildTextParagraphXml(
      `KRITERIA PENILAIAN UJIAN LISAN (3 KRITERIA • SKALA 0 – 100):`,
      { sizePt: 9, bold: true, color: '0D5C46', spaceAfter: 25, keepNext: true }
    ) +
    buildTextParagraphXml(
      `K1 = ${ctx.criteriaLabels[0]}   |   K2 = ${ctx.criteriaLabels[1]}   |   K3 = ${ctx.criteriaLabels[2]}   (Nilai Akhir = Rata-rata (K1 + K2 + K3) ÷ 3)`,
      { sizePt: 8.5, bold: true, color: '0F172A', keepNext: true }
    );

  const rubricRow1 = buildRowXml(
    buildCellXml(rubricHeaderPara, {
      widthDxa: usableWidth,
      gridSpan: 4,
      shading: 'F0FDF4',
      marginTop: 55,
      marginBottom: 55,
    })
  );
  const rubricLevels = [
    'A (91 – 100) : Sangat Baik',
    'B (81 – 90) : Baik',
    'C (61 – 80) : Cukup',
    'D (0 – 60) : Perlu Bimbingan',
  ];
  const rubricRow2 = buildRowXml(
    rubricLevels
      .map((label, idx) =>
        buildCellXml(
          buildTextParagraphXml(label, { align: 'center', sizePt: 8.5, bold: true, color: '1E293B', keepNext: true }),
          {
            widthDxa: idx === 3 ? qLastWidth : qColWidth,
            shading: 'FFFFFF',
            marginTop: 40,
            marginBottom: 40,
          }
        )
      )
      .join('')
  );

  const rubricTableXml = `<w:tbl><w:tblPr><w:tblW w:w="${usableWidth}" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="6" w:space="0" w:color="0D5C46"/><w:left w:val="single" w:sz="6" w:space="0" w:color="0D5C46"/><w:bottom w:val="single" w:sz="6" w:space="0" w:color="0D5C46"/><w:right w:val="single" w:sz="6" w:space="0" w:color="0D5C46"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="BBF7D0"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="BBF7D0"/></w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="${qColWidth}"/><w:gridCol w:w="${qColWidth}"/><w:gridCol w:w="${qColWidth}"/><w:gridCol w:w="${qLastWidth}"/></w:tblGrid>${rubricRow1}${rubricRow2}</w:tbl>`;

  // 5. Main Scoring Table
  const isTwoSubjects = subjectCount >= 2;
  const colNo = isTwoSubjects ? 500 : 480;
  const colName = isTwoSubjects ? 3300 : 3100;
  const colNote = isTwoSubjects ? 2130 : 1498;
  const subCols = isTwoSubjects
    ? [1020, 1020, 1020, 880, 720] // total 4660 x 2 = 9320 (+ 500 + 3300 + 2130 = 15250 exact!)
    : [1180, 1180, 1180, 980, 720]; // total 5240 (+ 480 + 3100 + 1498 = 10318 exact!)
  const subGroupWidth = subCols.reduce((a, b) => a + b, 0);

  const activeSubjects: Array<{
    key: 'english' | 'arabic' | 'btq' | 'hafalan';
    headerTitle: string;
    headerFill: string;
  }> = [];
  if (ctx.showEnglish) {
    activeSubjects.push({ key: 'english', headerTitle: 'BAHASA INGGRIS (3 KRITERIA)', headerFill: 'EFF6FF' });
  }
  if (ctx.showArabic) {
    activeSubjects.push({ key: 'arabic', headerTitle: 'BAHASA ARAB (3 KRITERIA)', headerFill: 'F0FDF4' });
  }
  if (ctx.showBtq) {
    activeSubjects.push({ key: 'btq', headerTitle: 'BTQ (3 KRITERIA)', headerFill: 'ECFDF5' });
  }
  if (ctx.showHafalan) {
    activeSubjects.push({ key: 'hafalan', headerTitle: 'HAFALAN (3 KRITERIA)', headerFill: 'EFF6FF' });
  }

  const gridColsXml = [
    `<w:gridCol w:w="${colNo}"/>`,
    `<w:gridCol w:w="${colName}"/>`,
    ...activeSubjects.flatMap(() => subCols.map((w) => `<w:gridCol w:w="${w}"/>`)),
    `<w:gridCol w:w="${colNote}"/>`,
  ].join('');

  const headerRow1Cells = [
    buildCellXml(
      buildTextParagraphXml('No', { align: 'center', sizePt: 9, bold: true }),
      { widthDxa: colNo, vMerge: 'restart', shading: 'E2E8F0' }
    ),
    buildCellXml(
      buildTextParagraphXml('Nama Peserta Didik', { align: 'center', sizePt: 9, bold: true }),
      { widthDxa: colName, vMerge: 'restart', shading: 'E2E8F0' }
    ),
    ...activeSubjects.map((subj) =>
      buildCellXml(
        buildTextParagraphXml(subj.headerTitle, { align: 'center', sizePt: 9, bold: true }),
        { widthDxa: subGroupWidth, gridSpan: 5, shading: subj.headerFill }
      )
    ),
    buildCellXml(
      buildTextParagraphXml('Catatan / Paraf', { align: 'center', sizePt: 9, bold: true }),
      { widthDxa: colNote, vMerge: 'restart', shading: 'E2E8F0' }
    ),
  ].join('');

  const subHeaderTexts = [
    ctx.criteriaLabels[0],
    ctx.criteriaLabels[1],
    ctx.criteriaLabels[2],
    'Nilai Akhir',
    'Pred',
  ];

  const headerRow2Cells = [
    buildCellXml('<w:p/>', { widthDxa: colNo, vMerge: 'continue', shading: 'E2E8F0' }),
    buildCellXml('<w:p/>', { widthDxa: colName, vMerge: 'continue', shading: 'E2E8F0' }),
    ...activeSubjects.flatMap(() =>
      subHeaderTexts.map((text, idx) =>
        buildCellXml(
          buildTextParagraphXml(text, { align: 'center', sizePt: 8, bold: true, color: '1E293B' }),
          {
            widthDxa: subCols[idx],
            shading: idx >= 3 ? 'F1F5F9' : 'F8FAFC',
            marginTop: 45,
            marginBottom: 45,
            marginLeft: 40,
            marginRight: 40,
          }
        )
      )
    ),
    buildCellXml('<w:p/>', { widthDxa: colNote, vMerge: 'continue', shading: 'E2E8F0' }),
  ].join('');

  const bodyRowsXml =
    ctx.rows.length > 0
      ? ctx.rows
          .map((row) => {
            const nameRun = row.className
              ? `${row.studentName}`
              : row.studentName;
            const subjectCellsXml = activeSubjects
              .map((subj) => {
                const skippedText =
                  subj.key === 'btq' && row.skipBtq
                    ? 'Tidak Ikut (Khusus Hafalan)'
                    : subj.key === 'hafalan' && row.skipHafalan
                      ? 'Tidak Ikut (Khusus BTQ)'
                      : null;

                if (skippedText) {
                  return buildCellXml(
                    buildTextParagraphXml(skippedText, {
                      align: 'center',
                      sizePt: 8.5,
                      italic: true,
                      color: '475569',
                    }),
                    { widthDxa: subGroupWidth, gridSpan: 5, shading: 'F8FAFC' }
                  );
                }

                const vals = row[subj.key];
                const cellValues = [vals.c1, vals.c2, vals.c3, vals.finalScore, vals.predicate];
                return cellValues
                  .map((v, cIdx) =>
                    buildCellXml(
                      buildTextParagraphXml(v, {
                        align: 'center',
                        sizePt: cIdx >= 3 ? 9.5 : 9,
                        bold: cIdx >= 3,
                      }),
                      {
                        widthDxa: subCols[cIdx],
                        shading: cIdx === 3 && v ? 'F8FAFC' : undefined,
                        marginTop: 55,
                        marginBottom: 55,
                        marginLeft: 40,
                        marginRight: 40,
                      }
                    )
                  )
                  .join('');
              })
              .join('');

            const rowCells = [
              buildCellXml(
                buildTextParagraphXml(String(row.number), { align: 'center', sizePt: 9 }),
                { widthDxa: colNo }
              ),
              buildCellXml(
                buildTextParagraphXml(nameRun, { align: 'left', sizePt: 9.5, bold: true }),
                { widthDxa: colName }
              ),
              subjectCellsXml,
              buildCellXml(
                buildTextParagraphXml(row.notes, { align: 'left', sizePt: 8.5, italic: Boolean(row.notes), color: '334155' }),
                { widthDxa: colNote }
              ),
            ].join('');

            return buildRowXml(rowCells, { heightDxa: ctx.isBlankSheet ? 440 : 360 });
          })
          .join('')
      : buildRowXml(
          buildCellXml(
            buildTextParagraphXml('Belum ada data peserta didik pada daftar ini.', {
              align: 'center',
              sizePt: 9.5,
              italic: true,
              color: '64748B',
            }),
            { widthDxa: usableWidth, gridSpan: 3 + activeSubjects.length * 5 }
          ),
          { heightDxa: 440 }
        );

  const mainTableXml = `<w:tbl><w:tblPr><w:tblW w:w="${usableWidth}" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="8" w:space="0" w:color="0F172A"/><w:left w:val="single" w:sz="8" w:space="0" w:color="0F172A"/><w:bottom w:val="single" w:sz="8" w:space="0" w:color="0F172A"/><w:right w:val="single" w:sz="8" w:space="0" w:color="0F172A"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="334155"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="334155"/></w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${gridColsXml}</w:tblGrid>${buildRowXml(headerRow1Cells, { isHeader: true, heightDxa: 340 })}${buildRowXml(headerRow2Cells, { isHeader: true, heightDxa: 340 })}${bodyRowsXml}</w:tbl>`;

  // 6. Attendance Recap Box + Official Signature Block (Right)
  const sigLeftWidth = usableWidth - 4200;
  const sigRightWidth = 4200;
  const leftSummaryXml =
    buildTextParagraphXml(`Rekap Kehadiran Peserta (Total: ${ctx.rows.length} Siswa)`, {
      sizePt: 9,
      bold: true,
      color: '334155',
      spaceAfter: 50,
    }) +
    buildTextParagraphXml('Hadir Ujian     : _______ siswa', { sizePt: 9, color: '1E293B', spaceAfter: 35 }) +
    buildTextParagraphXml('Susulan / Izin : _______ siswa', { sizePt: 9, color: '1E293B', spaceAfter: 35 }) +
    buildTextParagraphXml('Serahkan lembar ini kepada Panitia Ujian setelah selesai.', {
      sizePt: 8,
      italic: true,
      color: '64748B',
    });

  const rightSignXml =
    buildTextParagraphXml(ctx.signatureDateText, { align: 'center', sizePt: 9.5, spaceAfter: 25 }) +
    buildTextParagraphXml('Mengetahui,', { align: 'center', sizePt: 9.5, bold: true, spaceAfter: 15 }) +
    buildTextParagraphXml('Guru Penguji,', { align: 'center', sizePt: 9.5, bold: true, spaceAfter: 560 }) +
    buildTextParagraphXml(ctx.session.examinerName, {
      align: 'center',
      sizePt: 10,
      bold: true,
      underline: true,
      spaceAfter: 20,
    }) +
    (ctx.examinerNpp
      ? buildTextParagraphXml(`NPP. ${ctx.examinerNpp}`, { align: 'center', sizePt: 9, color: '475569' })
      : '');

  const signatureTableXml = `<w:tbl><w:tblPr><w:tblW w:w="${usableWidth}" w:type="dxa"/><w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="${sigLeftWidth}"/><w:gridCol w:w="${sigRightWidth}"/></w:tblGrid>${buildRowXml(
    buildCellXml(leftSummaryXml, { widthDxa: sigLeftWidth, noBorders: true, vAlign: 'top' }) +
      buildCellXml(rightSignXml, { widthDxa: sigRightWidth, noBorders: true, vAlign: 'top' })
  )}</w:tbl>`;

  const spacer = (afterTwips = 100) => buildParagraphXml('', { spaceAfter: afterTwips });

  return {
    bodyXml: [kopXml, titleXml, metaTableXml, spacer(90), rubricTableXml, spacer(90), mainTableXml, spacer(140), signatureTableXml].join(''),
    sectPrXml: buildSectionPrXml(ctx.isLandscape),
  };
}

export interface OralExamAttendanceDescriptor {
  assignmentId: string;
  examinerDisplay: string;
  roomDisplay: string;
  subtitleUppercase: string;
  footerSubjectTitle: string;
  studentNames: string[];
}

const ATTENDANCE_SUBTITLE_MAP: Array<{
  matches: (tracks: Array<'BAHASA' | 'BTQ'>, bahasaScope: string, btqScope: string) => boolean;
  upper: string;
  titleCase: string;
}> = [
  {
    matches: (tracks, bahasaScope) =>
      tracks.length === 1 && tracks[0] === 'BAHASA' && bahasaScope === 'ENGLISH_ONLY',
    upper: 'UJIAN LISAN BAHASA INGGRIS',
    titleCase: 'Ujian Lisan Bahasa Inggris',
  },
  {
    matches: (tracks, bahasaScope) =>
      tracks.length === 1 && tracks[0] === 'BAHASA' && bahasaScope === 'ARABIC_ONLY',
    upper: 'UJIAN LISAN BAHASA ARAB',
    titleCase: 'Ujian Lisan Bahasa Arab',
  },
  {
    matches: (tracks) => tracks.length === 1 && tracks[0] === 'BAHASA',
    upper: 'UJIAN LISAN BAHASA INGGRIS & BAHASA ARAB',
    titleCase: 'Ujian Lisan Bahasa Inggris & Bahasa Arab',
  },
  {
    matches: (tracks, _b, btqScope) =>
      tracks.length === 1 && tracks[0] === 'BTQ' && btqScope === 'BTQ_ONLY',
    upper: 'UJIAN LISAN BTQ',
    titleCase: 'Ujian Lisan BTQ',
  },
  {
    matches: (tracks, _b, btqScope) =>
      tracks.length === 1 && tracks[0] === 'BTQ' && btqScope === 'HAFALAN_ONLY',
    upper: 'UJIAN LISAN HAFALAN',
    titleCase: 'Ujian Lisan Hafalan',
  },
  {
    matches: (tracks) => tracks.length === 1 && tracks[0] === 'BTQ',
    upper: 'UJIAN LISAN BTQ & HAFALAN',
    titleCase: 'Ujian Lisan BTQ & Hafalan',
  },
  {
    matches: (_tracks, bahasaScope) => bahasaScope === 'ENGLISH_ONLY',
    upper: 'UJIAN LISAN BAHASA INGGRIS & BTQ',
    titleCase: 'Ujian Lisan Bahasa Inggris & BTQ',
  },
];

export function formatAttendanceExaminerDisplay(rawName?: string | null): string {
  const clean = (rawName || '').trim() || 'Guru Penguji';
  const commaIdx = clean.indexOf(',');
  const head = commaIdx >= 0 ? clean.slice(0, commaIdx) : clean;
  const tail = commaIdx >= 0 ? clean.slice(commaIdx) : '';
  const formattedHead = head.replace(/\bUst\.\s*/gi, '@@UST@@').toUpperCase().replace('@@UST@@', 'Ust. ');
  return `${formattedHead}${tail}`;
}

export function resolveOralExamAttendanceDescriptor(
  assignment: OralExamAssignment
): OralExamAttendanceDescriptor {
  const tracks: Array<'BAHASA' | 'BTQ'> =
    Array.isArray(assignment.examTracks) && assignment.examTracks.length > 0
      ? assignment.examTracks
      : ['BAHASA', 'BTQ'];
  const bahasaScope = assignment.bahasaScope || 'ENGLISH_ONLY';
  const btqScope = assignment.btqScope || 'BOTH';

  const matched = ATTENDANCE_SUBTITLE_MAP.find((entry) =>
    entry.matches(tracks, bahasaScope, btqScope)
  );
  const subtitleUppercase = matched?.upper || 'UJIAN LISAN BAHASA & BTQ';
  const footerSubjectTitle = matched?.titleCase || 'Ujian Lisan Bahasa & BTQ';

  const rawRoom = (assignment.roomNumber || '').trim();
  const roomDisplay = rawRoom
    ? rawRoom.toUpperCase()
    : assignment.className === 'SMA'
      ? 'RUANG SMA'
      : `KELAS ${String(assignment.className || '').toUpperCase()}`;

  return {
    assignmentId: assignment.id,
    examinerDisplay: formatAttendanceExaminerDisplay(assignment.examinerName),
    roomDisplay,
    subtitleUppercase,
    footerSubjectTitle,
    studentNames: (assignment.students || [])
      .map((st) => (st?.studentName || '').trim())
      .filter(Boolean),
  };
}

function buildAttendanceRosterDocxSectionXml(
  assignment: OralExamAssignment,
  sheetIndex: number,
  totalSheets: number
): {
  bodyXml: string;
  sectPrXml: string;
} {
  const desc = resolveOralExamAttendanceDescriptor(assignment);
  const usableWidth = 10318;
  const isCompactList = desc.studentNames.length > 18;
  const rowHeightDxa = isCompactList ? 305 : desc.studentNames.length > 13 ? 345 : 390;

  const titleXml = [
    buildTextParagraphXml('DAFTAR HADIR PESERTA UJIAN', {
      align: 'center',
      sizePt: 15,
      bold: true,
      color: '0D5C46',
      spaceAfter: 35,
    }),
    buildParagraphXml(buildRunXml(desc.subtitleUppercase, { sizePt: 10.5, bold: true, color: '1E293B' }), {
      align: 'center',
      spaceAfter: 120,
      doubleBottomBorder: true,
    }),
  ].join('');

  const metaLeftW = 6300;
  const metaRightW = usableWidth - metaLeftW;
  const metaRow = (lLabel: string, lVal: string, lBold: boolean, rLabel: string, rVal: string, rBold: boolean) =>
    buildRowXml(
      buildCellXml(
        buildParagraphXml(
          `${buildRunXml(lLabel, { sizePt: 9.5, color: '334155' })}${buildRunXml(lVal, {
            sizePt: 9.5,
            bold: lBold,
            color: '0F172A',
          })}`,
          { spaceAfter: 30 }
        ),
        { widthDxa: metaLeftW, noBorders: true, marginTop: 20, marginBottom: 20, marginLeft: 0, marginRight: 60 }
      ) +
        buildCellXml(
          buildParagraphXml(
            `${buildRunXml(rLabel, { sizePt: 9.5, color: '334155' })}${buildRunXml(rVal, {
              sizePt: 9.5,
              bold: rBold,
              color: '0F172A',
            })}`,
            { spaceAfter: 30 }
          ),
          { widthDxa: metaRightW, noBorders: true, marginTop: 20, marginBottom: 20, marginLeft: 0, marginRight: 0 }
        ),
      { heightDxa: 240 }
    );

  const metaTableXml = `<w:tbl><w:tblPr><w:tblW w:w="${usableWidth}" w:type="dxa"/><w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="${metaLeftW}"/><w:gridCol w:w="${metaRightW}"/></w:tblGrid>${metaRow(
    'Penguji          : ',
    desc.examinerDisplay,
    true,
    'Ruang             : ',
    desc.roomDisplay,
    true
  )}${metaRow(
    'Hari / Tanggal  : ',
    '...................................................................',
    false,
    'Jumlah Peserta : ',
    `${desc.studentNames.length} Siswa`,
    false
  )}</w:tbl>`;

  const colNo = 620;
  const colName = 4398;
  const colSigHalf = 1550;
  const colKet = usableWidth - colNo - colName - colSigHalf * 2;
  const gridColsXml = [colNo, colName, colSigHalf, colSigHalf, colKet]
    .map((w) => `<w:gridCol w:w="${w}"/>`)
    .join('');

  const headerRowXml = buildRowXml(
    [
      buildCellXml(
        buildTextParagraphXml('NO', { align: 'center', sizePt: 9.5, bold: true, color: 'FFFFFF' }),
        { widthDxa: colNo, shading: '0D5C46', marginTop: 70, marginBottom: 70 }
      ),
      buildCellXml(
        buildTextParagraphXml('NAMA PESERTA', { align: 'center', sizePt: 9.5, bold: true, color: 'FFFFFF' }),
        { widthDxa: colName, shading: '0D5C46', marginTop: 70, marginBottom: 70 }
      ),
      buildCellXml(
        buildTextParagraphXml('TANDA TANGAN', { align: 'center', sizePt: 9.5, bold: true, color: 'FFFFFF' }),
        { widthDxa: colSigHalf * 2, gridSpan: 2, shading: '0D5C46', marginTop: 70, marginBottom: 70 }
      ),
      buildCellXml(
        buildTextParagraphXml('KETERANGAN', { align: 'center', sizePt: 9.5, bold: true, color: 'FFFFFF' }),
        { widthDxa: colKet, shading: '0D5C46', marginTop: 70, marginBottom: 70 }
      ),
    ].join(''),
    { isHeader: true, heightDxa: 360 }
  );

  const cellMarginY = isCompactList ? 32 : 48;
  const bodyRowsXml =
    desc.studentNames.length > 0
      ? desc.studentNames
          .map((studentName, idx) => {
            const num = idx + 1;
            const isOdd = idx % 2 === 0;
            return buildRowXml(
              [
                buildCellXml(
                  buildTextParagraphXml(String(num), { align: 'center', sizePt: 9.5, bold: true }),
                  { widthDxa: colNo, marginTop: cellMarginY, marginBottom: cellMarginY }
                ),
                buildCellXml(
                  buildTextParagraphXml(studentName, { align: 'left', sizePt: 9.5 }),
                  { widthDxa: colName, marginTop: cellMarginY, marginBottom: cellMarginY }
                ),
                buildCellXml(
                  buildTextParagraphXml(isOdd ? `${num}.` : '', {
                    align: 'left',
                    sizePt: 8.5,
                    color: '475569',
                  }),
                  { widthDxa: colSigHalf, marginTop: cellMarginY, marginBottom: cellMarginY }
                ),
                buildCellXml(
                  buildTextParagraphXml(isOdd ? '' : `${num}.`, {
                    align: 'left',
                    sizePt: 8.5,
                    color: '475569',
                  }),
                  { widthDxa: colSigHalf, marginTop: cellMarginY, marginBottom: cellMarginY }
                ),
                buildCellXml(buildTextParagraphXml('', { sizePt: 9 }), {
                  widthDxa: colKet,
                  marginTop: cellMarginY,
                  marginBottom: cellMarginY,
                }),
              ].join(''),
              { heightDxa: rowHeightDxa }
            );
          })
          .join('')
      : buildRowXml(
          buildCellXml(
            buildTextParagraphXml('Belum ada peserta terdaftar pada kelompok ini.', {
              align: 'center',
              sizePt: 9.5,
              italic: true,
              color: '64748B',
            }),
            { widthDxa: usableWidth, gridSpan: 5 }
          ),
          { heightDxa: 400 }
        );

  const mainTableXml = `<w:tbl><w:tblPr><w:tblW w:w="${usableWidth}" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="8" w:space="0" w:color="334155"/><w:left w:val="single" w:sz="8" w:space="0" w:color="334155"/><w:bottom w:val="single" w:sz="8" w:space="0" w:color="334155"/><w:right w:val="single" w:sz="8" w:space="0" w:color="334155"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="64748B"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="64748B"/></w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${gridColsXml}</w:tblGrid>${headerRowXml}${bodyRowsXml}</w:tbl>`;

  const recapLeftW = 4600;
  const recapSpacerW = usableWidth - recapLeftW - 3900;
  const signRightW = 3900;

  const recapInnerRow = (label: string, val: string, boldVal = false) =>
    buildRowXml(
      buildCellXml(buildTextParagraphXml(label, { sizePt: 8.5, color: '1E293B' }), {
        widthDxa: 2900,
        marginTop: 40,
        marginBottom: 40,
      }) +
        buildCellXml(
          buildTextParagraphXml(val, { align: 'right', sizePt: 8.5, bold: boldVal, color: '0F172A' }),
          { widthDxa: recapLeftW - 2900, marginTop: 40, marginBottom: 40 }
        ),
      { heightDxa: 250 }
    );

  const recapTableXml = `<w:tbl><w:tblPr><w:tblW w:w="${recapLeftW}" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="6" w:space="0" w:color="64748B"/><w:left w:val="single" w:sz="6" w:space="0" w:color="64748B"/><w:bottom w:val="single" w:sz="6" w:space="0" w:color="64748B"/><w:right w:val="single" w:sz="6" w:space="0" w:color="64748B"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/></w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="2900"/><w:gridCol w:w="${recapLeftW - 2900}"/></w:tblGrid>${buildRowXml(
    buildCellXml(
      buildTextParagraphXml('REKAPITULASI KEHADIRAN', { sizePt: 8.5, bold: true, color: '0D5C46' }),
      { widthDxa: recapLeftW, gridSpan: 2, shading: 'E2E8F0', marginTop: 45, marginBottom: 45 }
    ),
    { heightDxa: 260 }
  )}${recapInnerRow('Jumlah Peserta Terdaftar', `${desc.studentNames.length} siswa`, true)}${recapInnerRow(
    'Hadir',
    '......... siswa'
  )}${recapInnerRow('Tidak Hadir (S / I / A)', '......... siswa')}</w:tbl>`;

  const sigBlockXml =
    buildTextParagraphXml('..........................., ......................... 20....', {
      align: 'center',
      sizePt: 9,
      spaceAfter: 25,
    }) +
    buildTextParagraphXml('Penguji,', { align: 'center', sizePt: 9.5, bold: true, spaceAfter: 520 }) +
    buildTextParagraphXml(desc.examinerDisplay, {
      align: 'center',
      sizePt: 9.5,
      bold: true,
      underline: true,
    });

  const bottomGridXml = `<w:tbl><w:tblPr><w:tblW w:w="${usableWidth}" w:type="dxa"/><w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="${recapLeftW}"/><w:gridCol w:w="${recapSpacerW}"/><w:gridCol w:w="${signRightW}"/></w:tblGrid>${buildRowXml(
    buildCellXml(recapTableXml, { widthDxa: recapLeftW, noBorders: true, vAlign: 'top', marginLeft: 0, marginRight: 0 }) +
      buildCellXml(buildTextParagraphXml('', { sizePt: 8 }), { widthDxa: recapSpacerW, noBorders: true }) +
      buildCellXml(sigBlockXml, { widthDxa: signRightW, noBorders: true, vAlign: 'top', marginLeft: 0, marginRight: 0 })
  )}</w:tbl>`;

  const footerNoteXml = buildParagraphXml(
    `${buildRunXml(`Daftar Hadir — ${desc.footerSubjectTitle} (${desc.roomDisplay})`, {
      sizePt: 8,
      color: '64748B',
    })}${buildRunXml(`          Lembar ${sheetIndex + 1} dari ${totalSheets}`, {
      sizePt: 8,
      color: '64748B',
    })}`,
    { spaceBefore: 110, align: 'left' }
  );

  const spacer = (afterTwips = 80) => buildParagraphXml('', { spaceAfter: afterTwips });

  return {
    bodyXml: [titleXml, metaTableXml, spacer(70), mainTableXml, spacer(110), bottomGridXml, footerNoteXml].join(''),
    sectPrXml: buildSectionPrXml(false),
  };
}

function packageDocxSectionsToBytes(
  sections: Array<{ bodyXml: string; sectPrXml: string }>
): Uint8Array {
  const bodyChildrenXml = sections
    .map((sec, idx) => {
      if (idx < sections.length - 1) {
        return `${sec.bodyXml}<w:p><w:pPr>${sec.sectPrXml}</w:pPr></w:p>`;
      }
      return `${sec.bodyXml}${sec.sectPrXml}`;
    })
    .join('');

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${bodyChildrenXml}</w:body>
</w:document>`;

  return zipSync(
    {
      '[Content_Types].xml': strToU8(CONTENT_TYPES_XML),
      '_rels/.rels': strToU8(ROOT_RELS_XML),
      'word/_rels/document.xml.rels': strToU8(DOCUMENT_RELS_XML),
      'word/styles.xml': strToU8(STYLES_XML),
      'word/document.xml': strToU8(documentXml),
    },
    { level: 6 }
  );
}

export function buildOralExamExportFilename(
  baseName: string,
  extension?: string
): string {
  const stem = baseName.replace(/[^\w-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  if (!extension) return stem;
  const normalizedExt = extension.startsWith('.') ? extension : `.${extension}`;
  return `${stem}${normalizedExt}`;
}

function downloadDocxBytes(bytes: Uint8Array, safeName: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  triggerBlobDownload(blob, safeName);
}

export class OralExamDocxService {
  /**
   * Membangun byte array berkas OOXML (.docx) resmi untuk 1 sesi atau beberapa sesi (1 penguji per halaman/seksi).
   */
  public static buildDocxBytes(
    sessionsInput: OralExamSession | OralExamSession[],
    options?: { mode?: OralExamPrintMode }
  ): Uint8Array {
    const sessions = Array.isArray(sessionsInput) ? sessionsInput : [sessionsInput];
    const mode = options?.mode ?? 'AUTO';

    const sections = sessions.map((session) => {
      const ctx = resolveOralExamExportContext(session, mode, { emptyCellToken: '' });
      return buildSubjectDocxSectionXml(ctx);
    });

    return packageDocxSectionsToBytes(sections);
  }

  /**
   * Membangun byte array OOXML (.docx) Daftar Hadir Peserta Ujian Lisan sesuai format revisi resmi (1 penguji per halaman).
   */
  public static buildAttendanceDocxBytes(
    assignmentsInput: OralExamAssignment | OralExamAssignment[]
  ): Uint8Array {
    const list = Array.isArray(assignmentsInput) ? assignmentsInput : [assignmentsInput];
    const sections = list.map((grp, idx) =>
      buildAttendanceRosterDocxSectionXml(grp, idx, list.length)
    );
    return packageDocxSectionsToBytes(sections);
  }

  /**
   * Mengunduh Daftar Hadir Peserta Ujian Lisan (.docx) untuk 1 atau semua kelompok penguji.
   */
  public static exportAttendanceBatchToDocx(
    assignments: OralExamAssignment[],
    options?: { filename?: string; label?: string }
  ): void {
    if (assignments.length === 0) return;
    const bytes = this.buildAttendanceDocxBytes(assignments);
    const year = (assignments[0].academicYear || '2026/2027').replace('/', '-');
    const rawName =
      options?.filename ||
      (assignments.length === 1
        ? `Daftar_Hadir_Ujian_Lisan_${assignments[0].roomNumber || assignments[0].className}_${assignments[0].examinerName}_${year}`
        : `Daftar_Hadir_Peserta_Ujian_Lisan_${options?.label || 'Semua_Penguji'}_${year}`);
    downloadDocxBytes(bytes, buildOralExamExportFilename(rawName, 'docx'));
  }

  /**
   * Mengunduh format penilaian Word (.docx) untuk 1 sesi atau penempatan penguji.
   */
  public static exportToDocx(
    session: OralExamSession,
    options?: { mode?: OralExamPrintMode; filename?: string }
  ): void {
    const bytes = this.buildDocxBytes(session, { mode: options?.mode ?? 'AUTO' });
    const ctx = resolveOralExamExportContext(session, options?.mode ?? 'AUTO');
    const prefix = ctx.isBlankSheet ? 'Format_Penilaian_Lisan' : 'Daftar_Nilai_Lisan';
    const rawName =
      options?.filename ||
      `${prefix}_${session.roomNumber || session.className}_${session.examinerName}_${ctx.scope}_${session.academicYear.replace('/', '-')}`;
    downloadDocxBytes(bytes, buildOralExamExportFilename(rawName, 'docx'));
  }

  /**
   * Mengunduh bundel .docx berisi seluruh penguji / kelompok (tiap penguji terpisah halaman baru).
   */
  public static exportBatchToDocx(
    sessions: OralExamSession[],
    options?: { mode?: OralExamPrintMode; filename?: string; label?: string }
  ): void {
    if (sessions.length === 0) return;
    if (sessions.length === 1 && !options?.filename) {
      this.exportToDocx(sessions[0], { mode: options?.mode ?? 'AUTO' });
      return;
    }

    const bytes = this.buildDocxBytes(sessions, { mode: options?.mode ?? 'AUTO' });
    const year = (sessions[0].academicYear || '2026/2027').replace('/', '-');
    const rawName = options?.filename || `Format_Penilaian_Semua_Penguji_${options?.label || 'Ujian_Lisan'}_${year}`;
    downloadDocxBytes(bytes, buildOralExamExportFilename(rawName, 'docx'));
  }
}
