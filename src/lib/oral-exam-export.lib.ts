/**
 * SMART ABSENSI GURU - ORAL EXAM EXPORT SERVICE (PDF, WORD .DOCX BRIDGE & EXCEL)
 * Menghasilkan berkas cetak PDF A4 resmi berstandar sekolah (termasuk blangko siap tulis tangan),
 * dokumen Word (.docx) melalui OralExamDocxService, dan rekap Excel (.xlsx).
 */

import * as XLSXModule from 'xlsx-js-style';
const XLSX: any = (XLSXModule as any).default || XLSXModule;
import { exportHtmlToPdf } from './pdf-export.lib';
import {
  buildOralExamExportFilename,
  resolveOralExamExportContext,
  type OralExamExportContext,
  type OralExamPrintMode,
  type ResolvedStudentExportRow,
  type SubjectExportCellValues,
} from './oral-exam-docx.lib';
import { escapeHtml, formatNppHtmlLine, resolvePrintAssetUrl } from '../utils/html.utils';
import {
  getBtqScopeShortLabel,
  getEffectiveStudentBtqScope,
  getEffectiveSubjectScope,
  getOralExamSessionTrack,
  ORAL_EXAM_SCHEDULE_LABEL,
  resolveCriteriaLabels,
  type OralExamSession,
  type OralExamTrack,
} from '../types/oral-exam.types';

function renderSheetHeaderHtml(ctx: OralExamExportContext, isContinuation: boolean, pageNumber: number, totalPages: number): string {
  const logoUrl = escapeHtml(resolvePrintAssetUrl(ctx.logoPath));

  if (isContinuation) {
    return `
      <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #0F172A; padding-bottom: 8px; margin-bottom: 12px;">
        <div>
          <div style="font-size: 11px; font-weight: 800; color: #0F172A; text-transform: uppercase;">${escapeHtml(ctx.docTitle)}</div>
          <div style="font-size: 10px; color: #475569; margin-top: 2px;">
            ${escapeHtml(ctx.institutionName)} • Penguji: <strong>${escapeHtml(ctx.session.examinerName)}</strong> • ${escapeHtml(ctx.classDisplay)}${ctx.session.roomNumber ? ` • ${escapeHtml(ctx.session.roomNumber)}` : ''}
          </div>
        </div>
        <div style="font-size: 10px; font-weight: 700; color: #334155; white-space: nowrap;">
          Halaman ${pageNumber} / ${totalPages}
        </div>
      </div>
    `;
  }

  return `
    <!-- KOP SURAT RESMI SEKOLAH -->
    <div style="display: flex; align-items: center; gap: 14px; border-bottom: 3px double #0F172A; padding-bottom: 10px; margin-bottom: 12px;">
      <img src="${logoUrl}" alt="Logo Sekolah" style="width: 56px; height: 56px; object-fit: contain; flex-shrink: 0;" />
      <div style="flex: 1; text-align: center; padding-right: 56px;">
        <div style="font-size: 10.5px; font-weight: 700; letter-spacing: 0.8px; color: #334155; text-transform: uppercase;">${escapeHtml(ctx.foundationName)}</div>
        <h2 style="margin: 2px 0 0 0; font-size: 15px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; color: #0F172A;">${escapeHtml(ctx.institutionName)}</h2>
        <p style="margin: 2px 0 0 0; font-size: 10px; color: #475569;">${escapeHtml(ctx.schoolAddress)}</p>
      </div>
    </div>

    <!-- JUDUL DOKUMEN -->
    <div style="text-align: center; margin-bottom: 12px;">
      <h1 style="margin: 0; font-size: 13.5px; font-weight: 900; text-transform: uppercase; text-decoration: underline; letter-spacing: 0.3px; color: #0F172A;">
        ${escapeHtml(ctx.docTitle)}
      </h1>
      <p style="margin: 4px 0 0 0; font-size: 10.5px; font-weight: 700; color: #334155;">
        Tahun Ajaran ${escapeHtml(ctx.session.academicYear)} &nbsp;|&nbsp; Semester ${escapeHtml(ctx.session.semester)} &nbsp;|&nbsp; Pelaksanaan: ${escapeHtml(ORAL_EXAM_SCHEDULE_LABEL)}
      </p>
    </div>

    <!-- TABEL IDENTITAS PENGUJI & RUANG -->
    <table style="width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 10.5px; border: 1px solid #CBD5E1;">
      <tbody>
        <tr>
          <td style="width: 14%; padding: 5px 8px; background: #F8FAFC; border: 1px solid #E2E8F0; font-weight: 700; color: #334155;">Penguji</td>
          <td style="width: 36%; padding: 5px 8px; border: 1px solid #E2E8F0; font-weight: 800; color: #0F172A;">: ${escapeHtml(ctx.session.examinerName)}</td>
          <td style="width: 15%; padding: 5px 8px; background: #F8FAFC; border: 1px solid #E2E8F0; font-weight: 700; color: #334155;">Kelas / Jenjang</td>
          <td style="width: 35%; padding: 5px 8px; border: 1px solid #E2E8F0; font-weight: 700; color: #0F172A;">: ${escapeHtml(ctx.classDisplay)}</td>
        </tr>
        <tr>
          <td style="padding: 5px 8px; background: #F8FAFC; border: 1px solid #E2E8F0; font-weight: 700; color: #334155;">NPP / NIP</td>
          <td style="padding: 5px 8px; border: 1px solid #E2E8F0; color: #0F172A;">: ${escapeHtml(ctx.examinerNpp || '........................................')}</td>
          <td style="padding: 5px 8px; background: #F8FAFC; border: 1px solid #E2E8F0; font-weight: 700; color: #334155;">Ruang Ujian</td>
          <td style="padding: 5px 8px; border: 1px solid #E2E8F0; font-weight: 700; color: #0F172A;">: ${escapeHtml(ctx.session.roomNumber || '................................')}</td>
        </tr>
        <tr>
          <td style="padding: 5px 8px; background: #F8FAFC; border: 1px solid #E2E8F0; font-weight: 700; color: #334155;">Mata Uji</td>
          <td style="padding: 5px 8px; border: 1px solid #E2E8F0; font-weight: 700; color: #0F172A;">: ${escapeHtml(ctx.scopeDisplay)}</td>
          <td style="padding: 5px 8px; background: #F8FAFC; border: 1px solid #E2E8F0; font-weight: 700; color: #334155;">Tanggal Ujian</td>
          <td style="padding: 5px 8px; border: 1px solid #E2E8F0; color: #0F172A;">: ${escapeHtml(ctx.metadataDateText)}</td>
        </tr>
      </tbody>
    </table>

    <!-- PANDUAN 3 KRITERIA & SKALA PREDIKAT -->
    <div style="border: 1px solid #0D5C46; border-radius: 6px; padding: 8px 12px; background-color: #F0FDF4; margin-bottom: 12px; font-size: 10px;">
      <div style="margin-bottom: 6px; color: #0F172A;">
        <strong style="display: block; font-size: 10.5px; color: #0D5C46; margin-bottom: 2px;">KRITERIA PENILAIAN UJIAN LISAN (3 KRITERIA • SKALA 0 – 100):</strong>
        <span style="font-size: 10px; font-weight: 600;">
          1. ${escapeHtml(ctx.criteriaLabels[0])} &nbsp;|&nbsp; 2. ${escapeHtml(ctx.criteriaLabels[1])} &nbsp;|&nbsp; 3. ${escapeHtml(ctx.criteriaLabels[2])} &nbsp;(Nilai Akhir = Rata-rata 3 Kriteria)
        </span>
      </div>
      <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px;">
        <div style="background: #ffffff; border: 1px solid #86EFAC; padding: 4px 6px; border-radius: 4px; text-align: center;">
          <strong style="color: #166534;">A (91 – 100)</strong><br><span style="font-size: 9.5px; color: #475569;">Sangat Baik</span>
        </div>
        <div style="background: #ffffff; border: 1px solid #93C5FD; padding: 4px 6px; border-radius: 4px; text-align: center;">
          <strong style="color: #1E40AF;">B (81 – 90)</strong><br><span style="font-size: 9.5px; color: #475569;">Baik</span>
        </div>
        <div style="background: #ffffff; border: 1px solid #FDE047; padding: 4px 6px; border-radius: 4px; text-align: center;">
          <strong style="color: #854D0E;">C (61 – 80)</strong><br><span style="font-size: 9.5px; color: #475569;">Cukup</span>
        </div>
        <div style="background: #ffffff; border: 1px solid #FCA5A5; padding: 4px 6px; border-radius: 4px; text-align: center;">
          <strong style="color: #991B1B;">D (0 – 60)</strong><br><span style="font-size: 9.5px; color: #475569;">Perlu Bimbingan</span>
        </div>
      </div>
    </div>
  `;
}

function renderScoringTableHtml(ctx: OralExamExportContext, sliceRows: ResolvedStudentExportRow[]): string {
  const buildMetricSubHeaders = () => `
    <th style="border: 1px solid #0F172A; font-size: 8.5px; font-weight: 700; padding: 4px 3px; width: 46px; background: #F8FAFC; color: #0F172A;">${escapeHtml(ctx.criteriaLabels[0])}</th>
    <th style="border: 1px solid #0F172A; font-size: 8.5px; font-weight: 700; padding: 4px 3px; width: 46px; background: #F8FAFC; color: #0F172A;">${escapeHtml(ctx.criteriaLabels[1])}</th>
    <th style="border: 1px solid #0F172A; font-size: 8.5px; font-weight: 700; padding: 4px 3px; width: 46px; background: #F8FAFC; color: #0F172A;">${escapeHtml(ctx.criteriaLabels[2])}</th>
    <th style="border: 1px solid #0F172A; font-size: 8.5px; font-weight: 700; padding: 4px 3px; width: 40px; background: #F1F5F9; color: #0F172A;">Nilai Akhir</th>
    <th style="border: 1px solid #0F172A; font-size: 8.5px; font-weight: 700; padding: 4px 3px; width: 32px; background: #F1F5F9; color: #0F172A;">Pred</th>
  `;

  const renderSubjectCells = (data: SubjectExportCellValues) => `
    <td style="border: 1px solid #0F172A; text-align: center; font-size: 10px; color: #0F172A;">${escapeHtml(data.c1)}</td>
    <td style="border: 1px solid #0F172A; text-align: center; font-size: 10px; color: #0F172A;">${escapeHtml(data.c2)}</td>
    <td style="border: 1px solid #0F172A; text-align: center; font-size: 10px; color: #0F172A;">${escapeHtml(data.c3)}</td>
    <td style="border: 1px solid #0F172A; text-align: center; font-size: 10.5px; font-weight: 800; background: ${data.finalScore ? '#F8FAFC' : '#FFFFFF'}; color: #0F172A;">${escapeHtml(data.finalScore)}</td>
    <td style="border: 1px solid #0F172A; text-align: center; font-size: 10.5px; font-weight: 800; color: #0F172A;">${escapeHtml(data.predicate)}</td>
  `;

  const skippedCell = (label: string) =>
    `<td colspan="5" style="border: 1px solid #0F172A; text-align: center; font-size: 9px; font-style: italic; color: #475569; background: #F8FAFC;">${escapeHtml(label)}</td>`;

  const rowHeight = ctx.isBlankSheet ? 30 : 25;
  const rowsHtml =
    sliceRows.length > 0
      ? sliceRows
          .map(
            (r) => `
      <tr style="height: ${rowHeight}px;">
        <td style="border: 1px solid #0F172A; text-align: center; font-size: 10px; color: #0F172A;">${r.number}</td>
        <td style="border: 1px solid #0F172A; padding: 4px 7px; font-size: 10px; font-weight: 700; color: #0F172A; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 185px;">${escapeHtml(r.studentName)}</td>
        ${ctx.showEnglish ? renderSubjectCells(r.english) : ''}
        ${ctx.showArabic ? renderSubjectCells(r.arabic) : ''}
        ${ctx.showBtq ? (r.skipBtq ? skippedCell('Tidak Ikut (Khusus Hafalan)') : renderSubjectCells(r.btq)) : ''}
        ${ctx.showHafalan ? (r.skipHafalan ? skippedCell('Tidak Ikut (Khusus BTQ)') : renderSubjectCells(r.hafalan)) : ''}
        <td style="border: 1px solid #0F172A; padding: 4px 6px; font-size: 9.5px; font-style: italic; color: #334155;">${escapeHtml(r.notes)}</td>
      </tr>
    `
          )
          .join('')
      : `<tr style="height: 36px;"><td colspan="20" style="border: 1px solid #0F172A; text-align: center; font-size: 10px; color: #64748B;">Belum ada peserta ujian terdaftar.</td></tr>`;

  return `
    <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 10px; border: 1.5px solid #0F172A;">
      <thead>
        <tr style="background-color: #E2E8F0; text-align: center; color: #0F172A;">
          <th rowspan="2" style="border: 1px solid #0F172A; width: 28px; padding: 5px 4px; font-weight: 800;">No</th>
          <th rowspan="2" style="border: 1px solid #0F172A; padding: 5px 7px; min-width: 150px; font-weight: 800;">Nama Peserta Didik</th>
          ${ctx.showEnglish ? '<th colspan="5" style="border: 1px solid #0F172A; padding: 5px; background: #EFF6FF; font-weight: 800; color: #1E3A8A;">BAHASA INGGRIS (3 KRITERIA)</th>' : ''}
          ${ctx.showArabic ? '<th colspan="5" style="border: 1px solid #0F172A; padding: 5px; background: #F0FDF4; font-weight: 800; color: #065F46;">BAHASA ARAB (3 KRITERIA)</th>' : ''}
          ${ctx.showBtq ? '<th colspan="5" style="border: 1px solid #0F172A; padding: 5px; background: #ECFDF5; font-weight: 800; color: #065F46;">BTQ (3 KRITERIA)</th>' : ''}
          ${ctx.showHafalan ? '<th colspan="5" style="border: 1px solid #0F172A; padding: 5px; background: #EFF6FF; font-weight: 800; color: #1E3A8A;">HAFALAN (3 KRITERIA)</th>' : ''}
          <th rowspan="2" style="border: 1px solid #0F172A; padding: 5px; min-width: 90px; font-weight: 800;">Catatan / Paraf</th>
        </tr>
        <tr style="background-color: #F8FAFC; text-align: center;">
          ${ctx.showEnglish ? buildMetricSubHeaders() : ''}
          ${ctx.showArabic ? buildMetricSubHeaders() : ''}
          ${ctx.showBtq ? buildMetricSubHeaders() : ''}
          ${ctx.showHafalan ? buildMetricSubHeaders() : ''}
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>
  `;
}

function renderSheetFooterHtml(ctx: OralExamExportContext): string {
  const examinerNppHtml = formatNppHtmlLine(ctx.examinerNpp, {
    style: 'margin: 2px 0 0 0; font-size: 10px; color: #475569;',
  });

  return `
    <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-top: 18px; page-break-inside: avoid;">
      <div style="border: 1px solid #CBD5E1; border-radius: 6px; padding: 8px 12px; font-size: 10px; color: #334155; background: #F8FAFC; min-width: 240px;">
        <div style="font-weight: 800; color: #0F172A; margin-bottom: 4px;">Rekap Kehadiran Peserta (${ctx.rows.length} Siswa)</div>
        <div>Hadir Ujian &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;: _________ siswa</div>
        <div style="margin-top: 2px;">Susulan / Izin &nbsp;: _________ siswa</div>
      </div>

      <div style="text-align: center; width: 240px; font-size: 10.5px; color: #0F172A;">
        <p style="margin: 0 0 3px 0;">${escapeHtml(ctx.signatureDateText)}</p>
        <p style="margin: 0 0 54px 0; font-weight: 700;">Mengetahui,<br>Guru Penguji,</p>
        <p style="margin: 0; font-weight: 800; text-decoration: underline;">${escapeHtml(ctx.session.examinerName)}</p>
        ${examinerNppHtml}
      </div>
    </div>
  `;
}

function buildPaginatedSheetsForContext(
  ctx: OralExamExportContext,
  useLandscapeSheetBox: boolean
): string[] {
  const sheetWidth = useLandscapeSheetBox ? '1123px' : '794px';
  const sheetMinHeight = useLandscapeSheetBox ? '794px' : '1122px';
  const sheetPadding = useLandscapeSheetBox ? '24px 30px' : '28px 34px';

  const firstPageCap = useLandscapeSheetBox
    ? ctx.isBlankSheet
      ? 11
      : 13
    : ctx.isBlankSheet
      ? 17
      : 20;
  const contPageCap = useLandscapeSheetBox
    ? ctx.isBlankSheet
      ? 16
      : 19
    : ctx.isBlankSheet
      ? 24
      : 28;

  const chunks: ResolvedStudentExportRow[][] = [];
  if (ctx.rows.length === 0) {
    chunks.push([]);
  } else {
    chunks.push(ctx.rows.slice(0, firstPageCap));
    let cursor = firstPageCap;
    while (cursor < ctx.rows.length) {
      chunks.push(ctx.rows.slice(cursor, cursor + contPageCap));
      cursor += contPageCap;
    }
  }

  return chunks.map((chunk, idx) => {
    const isLast = idx === chunks.length - 1;
    return `
      <div class="a4-sheet" style="width: ${sheetWidth}; min-height: ${sheetMinHeight}; padding: ${sheetPadding}; box-sizing: border-box; font-family: Arial, Helvetica, sans-serif; color: #0F172A; background: #FFFFFF; line-height: 1.35; display: flex; flex-direction: column; justify-content: space-between;">
        <div>
          ${renderSheetHeaderHtml(ctx, idx > 0, idx + 1, chunks.length)}
          ${renderScoringTableHtml(ctx, chunk)}
        </div>
        ${isLast ? renderSheetFooterHtml(ctx) : `<div style="text-align: right; font-size: 9.5px; color: #64748B; margin-top: 8px;">Bersambung ke halaman ${idx + 2}...</div>`}
      </div>
    `;
  });
}

export class OralExamExportService {
  /**
   * Menghasilkan string HTML dokumen cetak A4 resmi untuk ujian lisan berbasis 3 kriteria.
   */
  public static generatePrintHtml(
    session: OralExamSession,
    options?: { mode?: OralExamPrintMode; forceLandscape?: boolean }
  ): string {
    const ctx = resolveOralExamExportContext(session, options?.mode ?? 'AUTO', { emptyCellToken: '' });
    const useLandscape = options?.forceLandscape ?? ctx.isLandscape;
    return buildPaginatedSheetsForContext(ctx, useLandscape).join('\n');
  }

  /**
   * Mengunduh berkas PDF A4 siap cetak (mendukung mode blangko kosong maupun hasil terisi)
   */
  public static async exportToPdf(
    session: OralExamSession,
    options?: { mode?: OralExamPrintMode; filename?: string }
  ): Promise<void> {
    const ctx = resolveOralExamExportContext(session, options?.mode ?? 'AUTO', { emptyCellToken: '' });
    const html = buildPaginatedSheetsForContext(ctx, ctx.isLandscape).join('\n');
    const prefix = ctx.isBlankSheet ? 'Format_Penilaian_Lisan' : 'Daftar_Nilai_Lisan';
    const rawName =
      options?.filename ||
      `${prefix}_${session.roomNumber || session.className}_${session.examinerName}_${ctx.scope}_${session.academicYear.replace('/', '-')}`;
    const cleanFilename = buildOralExamExportFilename(rawName);

    await exportHtmlToPdf(html, {
      filename: cleanFilename,
      orientation: ctx.isLandscape ? 'landscape' : 'portrait',
      format: 'a4',
      scale: 2,
    });
  }

  /**
   * Mengunduh bundel PDF resmi berisi seluruh penguji/kelompok yang dipilih (setiap penguji dimulai halaman baru)
   */
  public static async exportBatchToPdf(
    sessions: OralExamSession[],
    options?: { mode?: OralExamPrintMode; filename?: string; label?: string }
  ): Promise<void> {
    if (sessions.length === 0) return;
    if (sessions.length === 1 && !options?.filename) {
      await this.exportToPdf(sessions[0], { mode: options?.mode ?? 'AUTO' });
      return;
    }

    const mode = options?.mode ?? 'AUTO';
    const contexts = sessions.map((s) => resolveOralExamExportContext(s, mode, { emptyCellToken: '' }));
    const anyLandscape = contexts.some((c) => c.isLandscape);

    const allSheets = contexts
      .flatMap((ctx) => buildPaginatedSheetsForContext(ctx, anyLandscape))
      .join('\n');

    const year = (sessions[0].academicYear || '2026/2027').replace('/', '-');
    const rawName = options?.filename || `Format_Penilaian_Semua_Penguji_${options?.label || 'Ujian_Lisan'}_${year}`;
    const cleanFilename = buildOralExamExportFilename(rawName);

    await exportHtmlToPdf(allSheets, {
      filename: cleanFilename,
      orientation: anyLandscape ? 'landscape' : 'portrait',
      format: 'a4',
      scale: 2,
    });
  }

  /**
   * Mengunduh rekap Excel (.xlsx) rapi dengan rincian 3 kriteria per mata uji
   */
  public static exportToExcel(session: OralExamSession): void {
    const ctx = resolveOralExamExportContext(session, 'FILLED', { emptyCellToken: '-' });
    const criteriaLabels = resolveCriteriaLabels(session.criteriaLabels, ctx.track);
    const headerSchoolLine =
      ctx.level === 'SMA'
        ? `${ctx.institutionName} - BOGOR`
        : `${ctx.institutionName} CIAMPEA - BOGOR`;
    const wb = XLSX.utils.book_new();

    const makeSubjectHeaders = (prefix: string) => [
      `${prefix} - ${criteriaLabels[0]}`,
      `${prefix} - ${criteriaLabels[1]}`,
      `${prefix} - ${criteriaLabels[2]}`,
      `${prefix} - Nilai Akhir`,
      `${prefix} - Predikat`,
    ];

    const rows: any[] = [];
    rows.push([headerSchoolLine]);
    rows.push([
      session.title ||
        (ctx.isBahasa ? 'DAFTAR PENILAIAN UJIAN LISAN BAHASA' : 'DAFTAR PENILAIAN BTQ DAN HAFALAN'),
    ]);
    rows.push([
      `Tahun Ajaran: ${session.academicYear}`,
      `Semester: ${session.semester}`,
      `Kelas: ${session.className}`,
      `Ruang: ${session.roomNumber || '-'}`,
    ]);
    rows.push([
      `Penguji: ${session.examinerName}`,
      `Tanggal Sesi: ${session.date}`,
      `Pelaksanaan Resmi: ${ORAL_EXAM_SCHEDULE_LABEL}`,
    ]);
    rows.push([`3 Kriteria: 1) ${criteriaLabels[0]}, 2) ${criteriaLabels[1]}, 3) ${criteriaLabels[2]}`]);
    rows.push([]);

    rows.push([
      'No',
      'Nama Siswa',
      'NISN',
      'Kelas',
      ...(!ctx.isBahasa ? ['Jalur Mengaji'] : []),
      ...(ctx.showEnglish ? makeSubjectHeaders('B.Inggris') : []),
      ...(ctx.showArabic ? makeSubjectHeaders('B.Arab') : []),
      ...(ctx.showBtq ? makeSubjectHeaders('BTQ') : []),
      ...(ctx.showHafalan ? makeSubjectHeaders('Hafalan') : []),
      'Keterangan',
    ]);

    const toSubjectRowSlice = (data: SubjectExportCellValues) => [
      data.c1,
      data.c2,
      data.c3,
      data.finalScore,
      data.predicate,
    ];
    const notParticipatingSlice = ['-', '-', '-', 'Tidak Ikut', '-'];

    ctx.rows.forEach((r) => {
      rows.push([
        r.number,
        r.studentName,
        r.nisn || '-',
        r.className,
        ...(!ctx.isBahasa ? [r.btqScopeLabel] : []),
        ...(ctx.showEnglish ? toSubjectRowSlice(r.english) : []),
        ...(ctx.showArabic ? toSubjectRowSlice(r.arabic) : []),
        ...(ctx.showBtq ? (r.skipBtq ? notParticipatingSlice : toSubjectRowSlice(r.btq)) : []),
        ...(ctx.showHafalan ? (r.skipHafalan ? notParticipatingSlice : toSubjectRowSlice(r.hafalan)) : []),
        r.notes,
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Penilaian_Lisan');

    const cleanFilename = `Rekap_Ujian_Lisan_${session.className}_${session.templateType}_${ctx.scope}_${session.academicYear.replace('/', '-')}.xlsx`;
    XLSX.writeFile(wb, cleanFilename);
  }

  /**
   * Mengunduh rekap Excel gabungan lintas semua penguji & ruang untuk 1 jalur (BAHASA atau BTQ)
   */
  public static exportAllTrackSessionsToExcel(
    sessions: OralExamSession[],
    track: OralExamTrack,
    academicYear?: string
  ): void {
    const filtered = sessions.filter((s) => getOralExamSessionTrack(s) === track);
    const isBahasa = track === 'BAHASA';
    const criteriaLabels = resolveCriteriaLabels(filtered[0]?.criteriaLabels, track);
    const yearLabel = academicYear || filtered[0]?.academicYear || '2026/2027';

    const wb = XLSX.utils.book_new();
    const makeSubHeaders = (prefix: string) => [
      `${prefix} - ${criteriaLabels[0]}`,
      `${prefix} - ${criteriaLabels[1]}`,
      `${prefix} - ${criteriaLabels[2]}`,
      `${prefix} - Nilai Akhir`,
      `${prefix} - Predikat`,
    ];

    const rows: any[] = [
      ['REKAPITULASI GABUNGAN HASIL UJIAN LISAN - SEMUA RUANG & PENGUJI'],
      [
        isBahasa ? 'Kategori: Ujian Bahasa (Bahasa Inggris & Arab)' : 'Kategori: Ujian Mengaji BTQ & Hafalan',
        `Tahun Ajaran: ${yearLabel}`,
        `Pelaksanaan: ${ORAL_EXAM_SCHEDULE_LABEL}`,
        `Jumlah Sesi: ${filtered.length}`,
      ],
      [`3 Kriteria Utama: 1) ${criteriaLabels[0]}, 2) ${criteriaLabels[1]}, 3) ${criteriaLabels[2]}`],
      [],
      [
        'No',
        'Ruang',
        'Penguji',
        'Kelas',
        'Nama Siswa',
        ...(!isBahasa ? ['Jalur Mengaji'] : []),
        ...(isBahasa
          ? [...makeSubHeaders('B.Inggris'), ...makeSubHeaders('B.Arab')]
          : [...makeSubHeaders('BTQ'), ...makeSubHeaders('Hafalan')]),
        'Keterangan',
      ],
    ];

    let rowNum = 1;
    const toSlice = (data: SubjectExportCellValues) => [
      data.c1,
      data.c2,
      data.c3,
      data.finalScore,
      data.predicate,
    ];
    const notParticipatingSlice = ['-', '-', '-', 'Tidak Ikut', '-'];

    filtered.forEach((sess) => {
      const ctx = resolveOralExamExportContext(sess, 'FILLED', { emptyCellToken: '-' });
      const sessScope = getEffectiveSubjectScope(sess);
      sess.students.forEach((st, idx) => {
        const rowModel = ctx.rows[idx];
        const studentBtqScope = !isBahasa ? getEffectiveStudentBtqScope(st, sessScope) : 'BOTH';
        const firstSlice = isBahasa
          ? toSlice(rowModel.english)
          : studentBtqScope === 'HAFALAN_ONLY'
            ? notParticipatingSlice
            : toSlice(rowModel.btq);
        const secondSlice = isBahasa
          ? toSlice(rowModel.arabic)
          : studentBtqScope === 'BTQ_ONLY'
            ? notParticipatingSlice
            : toSlice(rowModel.hafalan);

        rows.push([
          rowNum++,
          sess.roomNumber || '-',
          sess.examinerName,
          st.className || sess.className,
          st.studentName,
          ...(!isBahasa ? [getBtqScopeShortLabel(studentBtqScope)] : []),
          ...firstSlice,
          ...secondSlice,
          st.notes || '',
        ]);
      });
    });

    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, isBahasa ? 'Rekap_Bahasa' : 'Rekap_BTQ');
    const cleanFilename = `Rekap_Semua_Penguji_${track}_${yearLabel.replace('/', '-')}.xlsx`;
    XLSX.writeFile(wb, cleanFilename);
  }
}
