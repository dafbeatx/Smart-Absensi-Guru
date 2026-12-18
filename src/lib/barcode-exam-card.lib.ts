/**
 * SMART ABSENSI GURU - BARCODE & EXAM CARD GENERATOR LIBRARY
 * Supports:
 * 1. Format KARTU_ASAS_SINKRON (4 Kartu / Lembar A4 + Jadwal Ujian & Paraf Pengawas)
 * 2. ISO/IEC 7810 ID-1 KTP Standard Size (85.6mm x 54mm, 8 Kartu / Lembar A4)
 * Print Engine with SMP Terpadu Al-Ittihadiyah & SMA Terpadu As Salaam Level Segregation.
 */

import JsBarcode from 'jsbarcode';
import { SIGNATORY_OFFICIALS } from './excel-generator.lib';
import { SMP_AL_ITTIHADIYAH_LOGO_BASE64 } from '../assets/logo-smp-terpadu';
import { SMA_AS_SALAAM_LOGO_BASE64 } from '../assets/logo-sma-terpadu';
import type { StudentItem } from '../types/database.types';
import { resolveSchoolLevel } from '../utils/class.utils';
import {
  escapeHtml,
  formatNppHtmlLine,
  getLevelSchoolBranding,
  getUnifiedSchoolBranding,
  openHtmlBlobPrintWindow,
  resolvePrintAssetUrl,
} from '../utils/html.utils';
import { exportHtmlToPdf } from './pdf-export.lib';

export type EducationLevel = 'SMP' | 'SMA';
export type ExamCardLevelScope = EducationLevel | 'ALL';
export type ExamCardLayoutMode = '4_PER_A4_ASAS' | '8_PER_A4_KTP';

export interface ExamScheduleSessionSlot {
  waktu: string;
  mapel: string;
}

export interface ExamScheduleDayItem {
  no: number;
  hariTanggal: string;
  slots: ExamScheduleSessionSlot[];
}

export const DEFAULT_ASAS_SCHEDULE_SMP: ExamScheduleDayItem[] = [
  {
    no: 1,
    hariTanggal: 'Senin, 07 Desember 2026',
    slots: [
      { waktu: '08.00 - 09.30', mapel: '1. PAI & BP' },
      { waktu: '10.00 - 11.30', mapel: '2. IPA' },
    ],
  },
  {
    no: 2,
    hariTanggal: 'Selasa, 08 Desember 2026',
    slots: [
      { waktu: '08.00 - 09.30', mapel: '1. Matematika' },
      { waktu: '10.00 - 11.00', mapel: '2. Pendidikan Pancasila' },
      { waktu: '11.00 - 12.00', mapel: '3. Bahasa Arab' },
    ],
  },
  {
    no: 3,
    hariTanggal: 'Rabu, 09 Desember 2026',
    slots: [
      { waktu: '08.00 - 09.30', mapel: '1. Bahasa Indonesia' },
      { waktu: '10.00 - 11.00', mapel: '2. IPS' },
      { waktu: '11.00 - 12.00', mapel: '3. SBPK' },
    ],
  },
  {
    no: 4,
    hariTanggal: 'Kamis, 10 Desember 2026',
    slots: [
      { waktu: '08.00 - 09.30', mapel: '1. Bahasa Inggris' },
      { waktu: '10.00 - 11.00', mapel: '2. Informatika' },
    ],
  },
  {
    no: 5,
    hariTanggal: "Jum'at, 11 Desember 2026",
    slots: [
      { waktu: '08.00 - 09.30', mapel: '1. Hadits' },
      { waktu: '10.00 - 11.00', mapel: '2. BK' },
    ],
  },
];

export const DEFAULT_ASAS_SCHEDULE_SMA: ExamScheduleDayItem[] = [
  {
    no: 1,
    hariTanggal: 'Senin, 07 Desember 2026',
    slots: [
      { waktu: '08.00 - 09.30', mapel: '1. PAI & BP' },
      { waktu: '10.00 - 11.30', mapel: '2. IPA' },
    ],
  },
  {
    no: 2,
    hariTanggal: 'Selasa, 08 Desember 2026',
    slots: [
      { waktu: '08.00 - 09.30', mapel: '1. Matematika' },
      { waktu: '10.00 - 11.00', mapel: '2. Pendidikan Pancasila' },
      { waktu: '11.00 - 12.00', mapel: '3. Bahasa Arab' },
    ],
  },
  {
    no: 3,
    hariTanggal: 'Rabu, 09 Desember 2026',
    slots: [
      { waktu: '08.00 - 09.30', mapel: '1. Bahasa Indonesia' },
      { waktu: '10.00 - 11.00', mapel: '2. Akutansi' },
      { waktu: '11.00 - 12.00', mapel: '3. Ekonomi' },
    ],
  },
  {
    no: 4,
    hariTanggal: 'Kamis, 10 Desember 2026',
    slots: [
      { waktu: '08.00 - 09.30', mapel: '1. Bahasa Inggris' },
      { waktu: '10.00 - 11.00', mapel: '2. Informatika' },
    ],
  },
  {
    no: 5,
    hariTanggal: "Jum'at, 11 Desember 2026",
    slots: [
      { waktu: '08.00 - 09.30', mapel: '1. Hadits' },
      { waktu: '10.00 - 11.00', mapel: '2. BK' },
    ],
  },
];

export function getDefaultAsasSchedule(level: EducationLevel): ExamScheduleDayItem[] {
  const source = level === 'SMA' ? DEFAULT_ASAS_SCHEDULE_SMA : DEFAULT_ASAS_SCHEDULE_SMP;
  return source.map((day) => ({
    ...day,
    slots: day.slots.map((s) => ({ ...s })),
  }));
}

export interface StudentCardData {
  id: string;
  nama?: string;
  fullName?: string;
  nisn?: string;
  kelas?: string;
  className?: string;
  gender?: string;
  nomor_peserta?: string;
  ruang?: string;
  sesi?: string;
}

export type AnyStudentData = StudentItem | StudentCardData;

export interface ExamCardRenderOptions {
  level?: ExamCardLevelScope;
  layoutMode?: ExamCardLayoutMode;
  examTitle?: string;
  namaUjian?: string;
  academicYear?: string;
  tahunAjaran?: string;
  semester?: 'Ganjil' | 'Genap' | string;
  roomName?: string;
  ruangDefault?: string;
  institutionName?: string;
  namaSekolah?: string;
  institutionAddress?: string;
  principalName?: string;
  kepalaSekolah?: string;
  nipKepalaSekolah?: string;
  kotaTanggal?: string;
  scheduleSmp?: ExamScheduleDayItem[];
  scheduleSma?: ExamScheduleDayItem[];
}

export type ExamCardConfig = ExamCardRenderOptions;

export function detectEducationLevel(className?: string): EducationLevel {
  return resolveSchoolLevel(className);
}

export function filterStudentsByLevel<T extends AnyStudentData>(students: T[], level: ExamCardLevelScope): T[] {
  if (level === 'ALL') return students;
  return students.filter((s) => {
    const cls = (s as any).className || (s as any).kelas || '';
    return detectEducationLevel(cls) === level;
  });
}

export class BarcodeExamCardService {
  public static formatExamParticipantNumber(
    studentOrClass: AnyStudentData | string,
    indexOrNisn?: number | string,
    nisnParam?: string
  ): string {
    let rawClass = 'X';
    let studentIdx = '001';
    let nisnVal = '0000';

    if (typeof studentOrClass === 'string') {
      rawClass = studentOrClass.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      const num = typeof indexOrNisn === 'number' ? indexOrNisn : parseInt(String(indexOrNisn || '1'), 10);
      studentIdx = String(num).padStart(3, '0');
      nisnVal = nisnParam || '0000';
    } else if (studentOrClass && typeof studentOrClass === 'object') {
      const cls = (studentOrClass as any).className || (studentOrClass as any).kelas || 'X';
      rawClass = cls.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      const idx = typeof indexOrNisn === 'number' ? indexOrNisn + 1 : 1;
      studentIdx = String(idx).padStart(3, '0');
      nisnVal = (studentOrClass as any).nisn || '0000';
    }

    return `01-026-${rawClass}-${studentIdx}-${nisnVal}`;
  }

  public static formatAsasParticipantNumber(student: AnyStudentData, zeroBasedIndex: number): string {
    const customNo = (student as any)?.nomor_peserta;
    if (customNo && String(customNo).trim().length > 0) {
      return String(customNo).trim();
    }
    return `13-0820-${String(zeroBasedIndex + 1).padStart(3, '0')}`;
  }

  public static generateBarcodeSVG(
    code: string,
    options?: { width?: number; height?: number; displayValue?: boolean }
  ): string {
    const cleanCode = (code || '1234567890').trim();
    const barcodeWidth = options?.width || 1.1;
    const barcodeHeight = options?.height || 22;
    const showText = options?.displayValue !== false;

    if (typeof document !== 'undefined') {
      try {
        const svgNode = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        JsBarcode(svgNode, cleanCode, {
          format: 'CODE128',
          width: barcodeWidth,
          height: barcodeHeight,
          displayValue: showText,
          fontSize: 8.5,
          font: 'monospace',
          textMargin: 1,
          margin: 0,
          lineColor: '#0f172a',
        });
        return svgNode.outerHTML;
      } catch (err) {
        console.warn('JsBarcode DOM rendering failed, using pure SVG fallback:', err);
      }
    }

    return this.generateDeterministicCode128SVG(cleanCode, barcodeWidth, barcodeHeight, showText);
  }

  private static generateDeterministicCode128SVG(
    text: string,
    barWidth: number,
    height: number,
    showText: boolean
  ): string {
    const bars: number[] = [];
    bars.push(2, 1, 1, 4, 1, 2);
    for (let i = 0; i < text.length; i++) {
      const charCode = text.charCodeAt(i);
      const mod = charCode % 4;
      bars.push(1 + mod, 2 - (mod % 2), 1 + ((charCode >> 1) % 3), 2, 1, 1);
    }
    bars.push(2, 3, 3, 1, 1, 1, 2);

    let x = 0;
    const rects: string[] = [];
    bars.forEach((w, idx) => {
      const widthPx = w * barWidth;
      if (idx % 2 === 0) {
        rects.push(`<rect x="${x.toFixed(1)}" y="0" width="${widthPx.toFixed(1)}" height="${height}" fill="#0f172a" />`);
      }
      x += widthPx;
    });

    const totalWidth = x;
    const totalHeight = showText ? height + 11 : height;
    const textElement = showText
      ? `<text x="${(totalWidth / 2).toFixed(1)}" y="${totalHeight - 1}" text-anchor="middle" font-family="monospace" font-size="8.5" font-weight="700" fill="#0f172a">${escapeHtml(text)}</text>`
      : '';

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth.toFixed(1)} ${totalHeight}" width="${totalWidth.toFixed(1)}" height="${totalHeight}" style="display: block; margin: 0 auto;">${rects.join('')}${textElement}</svg>`;
  }
  /**
   * Format KARTU_ASAS_SINKRON:
   * 4 Kartu Ujian per Lembar A4 Portrait (disusun vertikal penuh 198mm x 67.5mm tiap kartu).
   * Kiri: KARTU PESERTA + No. Peserta + Nama + Kelas/Ruang + Pasfoto 3x4 + Barcode + TTD Kepala Sekolah
   * Kanan: JADWAL PELAJARAN + No. Urut + Tabel Hari/Tanggal, Waktu, Mata Pelajaran, Paraf Pengawas
   */
  public static generateExamCards4PerA4AsasHTML(
    students: AnyStudentData[],
    options: ExamCardRenderOptions
  ): string {
    const requestedScope: ExamCardLevelScope = options.level || 'SMP';
    const isUnifiedScope = requestedScope === 'ALL';
    const singleFallbackLevel: EducationLevel = requestedScope === 'SMA' ? 'SMA' : 'SMP';
    const levelBranding = isUnifiedScope
      ? getUnifiedSchoolBranding(options.institutionName || options.namaSekolah, options.institutionAddress)
      : getLevelSchoolBranding(
          singleFallbackLevel,
          options.institutionName || options.namaSekolah,
          options.institutionAddress
        );

    const schoolName = levelBranding.institutionName;
    const headerColor = levelBranding.accentColor;
    const scopeDisplayLabel = isUnifiedScope ? 'SMP & SMA' : requestedScope;
    const scopeFileSlug = isUnifiedScope ? 'SMP_SMA' : requestedScope;

    const kepsekName = options.principalName || options.kepalaSekolah || SIGNATORY_OFFICIALS.KEPSEK_NAME;
    const rawTitle = options.examTitle || options.namaUjian || 'ASESMEN SUMATIF AKHIR SEMESTER';
    const title = rawTitle.toUpperCase();
    const academicYear = options.academicYear || options.tahunAjaran || '2026/2027';
    const cleanAcademicYear = academicYear.replace(/\//g, '-');
    const defaultRoom = (options.roomName || options.ruangDefault || '01').replace(/^Ruang\s+/i, '').trim() || '01';
    const kotaTanggal = options.kotaTanggal || 'Bogor, Desember 2026';

    const smpSchedule = options.scheduleSmp && options.scheduleSmp.length > 0
      ? options.scheduleSmp
      : DEFAULT_ASAS_SCHEDULE_SMP;
    const smaSchedule = options.scheduleSma && options.scheduleSma.length > 0
      ? options.scheduleSma
      : DEFAULT_ASAS_SCHEDULE_SMA;

    const activeStudents = options.level ? filterStudentsByLevel(students, options.level) : students;

    if (!activeStudents || activeStudents.length === 0) {
      return `
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Kartu Peserta Ujian (4/A4) - ${escapeHtml(schoolName)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    body { font-family: 'Inter', sans-serif; text-align: center; padding: 50px; color: #475569; }
  </style>
</head>
<body>
  <h2>Tidak ada data peserta ujian yang ditemukan untuk cakupan ${escapeHtml(scopeDisplayLabel)}.</h2>
  <p>Silakan pilih jenjang atau rombel kelas yang sesuai.</p>
</body>
</html>
      `.trim();
    }

    const chunkSize = 4;
    const pages: AnyStudentData[][] = [];
    for (let i = 0; i < activeStudents.length; i += chunkSize) {
      pages.push(activeStudents.slice(i, i + chunkSize));
    }

    return `
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Kartu Peserta Ujian ASAS 4/A4 (${escapeHtml(scopeDisplayLabel)}) - ${escapeHtml(schoolName)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 5mm 6mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      margin: 0;
      padding: 0;
      font-family: 'Inter', Arial, sans-serif;
      color: #0f172a;
      background: #f1f5f9;
    }
    .print-bar {
      background: ${headerColor};
      color: #ffffff;
      padding: 10px 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      position: sticky;
      top: 0;
      z-index: 1000;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.15);
    }
    .btn-print {
      background: #16a34a;
      color: #ffffff;
      border: none;
      padding: 7px 16px;
      border-radius: 8px;
      font-weight: 800;
      font-size: 12px;
      cursor: pointer;
    }
    .btn-download {
      background: #0284c7;
      color: #ffffff;
      border: none;
      padding: 7px 16px;
      border-radius: 8px;
      font-weight: 800;
      font-size: 12px;
      cursor: pointer;
    }
    .a4-sheet {
      width: 210mm;
      max-width: 210mm;
      min-height: 297mm;
      margin: 8mm auto;
      padding: 5mm 6mm;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      justify-content: flex-start;
      gap: 3.5mm;
      box-shadow: 0 4px 12px rgba(15, 23, 42, 0.08);
    }
    .a4-sheet:not(:last-child) {
      page-break-after: always;
      break-after: page;
    }
    @media print {
      body { background: #ffffff; }
      .a4-sheet {
        margin: 0;
        padding: 4mm 5mm;
        box-shadow: none;
        width: 100%;
        min-height: 100%;
      }
      .no-print { display: none !important; }
    }
    .asas-card-wrapper {
      position: relative;
      width: 198mm;
      height: 67.5mm;
      max-height: 67.5mm;
      border: 1px dashed #94a3b8;
      padding: 0.8mm;
      background: #ffffff;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .cut-guide {
      position: absolute;
      top: -4px;
      left: -3px;
      font-size: 7px;
      color: #64748b;
    }
    .asas-card {
      width: 100%;
      height: 100%;
      border: 1.5px solid #0f172a;
      display: grid;
      grid-template-columns: 79mm 1fr;
      background: #ffffff;
      overflow: hidden;
    }
    .asas-left {
      border-right: 1.5px solid #0f172a;
      padding: 1.5mm 2mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-width: 0;
    }
    .asas-kop {
      display: flex;
      align-items: center;
      gap: 1.8mm;
      border-bottom: 2px double #0f172a;
      padding-bottom: 1.2mm;
    }
    .asas-kop img {
      width: 8.5mm;
      height: 8.5mm;
      object-fit: contain;
      flex-shrink: 0;
    }
    .asas-kop-text {
      flex: 1;
      text-align: center;
      min-width: 0;
      line-height: 1.15;
    }
    .asas-kop-title {
      font-size: 7.5px;
      font-weight: 900;
      color: #0f172a;
      letter-spacing: 0.2px;
    }
    .asas-kop-exam {
      font-size: 6.7px;
      font-weight: 800;
      color: #0f172a;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .asas-kop-school {
      font-size: 6.9px;
      font-weight: 900;
      color: #0f172a;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .asas-kop-year {
      font-size: 6px;
      font-weight: 700;
      color: #334155;
    }
    .asas-info-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 7px;
      line-height: 1.3;
      margin: 1mm 0;
    }
    .asas-info-table td {
      padding: 0.6mm 0.5mm;
      vertical-align: top;
    }
    .asas-lbl {
      width: 17mm;
      font-weight: 700;
      color: #334155;
    }
    .asas-sep {
      width: 2mm;
      text-align: center;
      font-weight: 700;
    }
    .asas-val {
      font-weight: 800;
      color: #0f172a;
    }
    .asas-left-bottom {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 1.5mm;
      padding-top: 0.8mm;
    }
    .asas-photo-barcode {
      display: flex;
      align-items: flex-end;
      gap: 1.5mm;
      min-width: 0;
    }
    .asas-photo {
      width: 12mm;
      height: 15.5mm;
      border: 1px solid #64748b;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 5.5px;
      font-weight: 700;
      color: #64748b;
      text-align: center;
      flex-shrink: 0;
      background: #f8fafc;
    }
    .asas-barcode-wrap {
      max-width: 26mm;
      overflow: hidden;
    }
    .asas-sig {
      text-align: left;
      width: 34mm;
      font-size: 6px;
      line-height: 1.15;
      position: relative;
      flex-shrink: 0;
    }
    .asas-stamp {
      position: absolute;
      top: 4px;
      left: 10px;
      width: 34px;
      height: 28px;
      pointer-events: none;
      opacity: 0.92;
      z-index: 1;
    }
    .asas-sig-name {
      margin-top: 11px;
      font-weight: 900;
      text-decoration: underline;
      font-size: 6px;
      color: #0f172a;
      position: relative;
      z-index: 2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .asas-right {
      padding: 1.2mm 1.5mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-width: 0;
    }
    .asas-right-header {
      display: flex;
      align-items: stretch;
      justify-content: space-between;
      gap: 1.5mm;
      margin-bottom: 1mm;
    }
    .asas-right-title {
      flex: 1;
      text-align: center;
      line-height: 1.12;
      min-width: 0;
    }
    .asas-urut-box {
      width: 14mm;
      border: 1.2px solid #0f172a;
      display: flex;
      flex-direction: column;
      text-align: center;
      flex-shrink: 0;
    }
    .asas-urut-lbl {
      font-size: 5.5px;
      font-weight: 800;
      background: #f1f5f9;
      border-bottom: 1px solid #0f172a;
      padding: 0.4mm 0;
    }
    .asas-urut-val {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 10px;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
    }
    .schedule-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 5.6px;
      line-height: 1.12;
      table-layout: fixed;
    }
    .schedule-table th,
    .schedule-table td {
      border: 1px solid #0f172a;
      padding: 0.45mm 0.8mm;
      vertical-align: middle;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .schedule-table th {
      background: #f1f5f9;
      font-weight: 900;
      text-align: center;
      font-size: 5.8px;
    }
    .col-no { width: 5mm; text-align: center; font-weight: 800; }
    .col-hari { width: 27mm; font-weight: 700; }
    .col-waktu { width: 19mm; text-align: center; font-variant-numeric: tabular-nums; }
    .col-mapel { width: 34mm; font-weight: 700; }
    .col-paraf { width: 22mm; }
  </style>
</head>
<body>
  <div class="print-bar no-print">
    <div>
      <div style="font-weight: 800; font-size: 14px;">Kartu Peserta Ujian Format ASAS (${escapeHtml(scopeDisplayLabel)}) • 4 Kartu / Lembar A4</div>
      <div style="font-size: 11px; opacity: 0.9;">${escapeHtml(schoolName)} • Total ${activeStudents.length} Siswa (${pages.length} Halaman A4) • Lengkap Jadwal &amp; Paraf Pengawas</div>
    </div>
    <div style="display: flex; gap: 8px;">
      <button class="btn-print" onclick="window.print()">Cetak Semua Kartu (${escapeHtml(scopeDisplayLabel)})</button>
      <button class="btn-download" onclick="downloadAllCardsFile()">Unduh PDF (4 Kartu/A4)</button>
    </div>
  </div>
  ${pages
    .map((pageStudents, pageIdx) => {
      const cardsHtml = pageStudents
        .map((student, cardIdx) => {
          const globalIdx = pageIdx * chunkSize + cardIdx;
          const studentName = (student as any).fullName || (student as any).nama || 'Siswa';
          const studentClass = (student as any).className || (student as any).kelas || '-';
          const rawRoom = (student as any).ruang || defaultRoom;
          const studentRoom = String(rawRoom).replace(/^Ruang\s+/i, '').trim() || defaultRoom;
          const cardLevel: EducationLevel = isUnifiedScope
            ? detectEducationLevel(studentClass)
            : singleFallbackLevel;
          const cardBranding = isUnifiedScope
            ? getLevelSchoolBranding(cardLevel, undefined, options.institutionAddress)
            : levelBranding;
          const cardIsSmp = cardLevel === 'SMP';
          const cardSchoolName = cardBranding.institutionName;
          const cardLogoSrc = resolvePrintAssetUrl(
            cardIsSmp ? SMP_AL_ITTIHADIYAH_LOGO_BASE64 : SMA_AS_SALAAM_LOGO_BASE64
          );
          const cardStampSrc = cardBranding.stampPath
            ? resolvePrintAssetUrl(cardBranding.stampPath)
            : null;
          const examNumber = BarcodeExamCardService.formatAsasParticipantNumber(student, globalIdx);
          const barcodeSvg = BarcodeExamCardService.generateBarcodeSVG(student.nisn || student.id, {
            width: 0.72,
            height: 14,
            displayValue: true,
          });
          const activeSchedule = cardIsSmp ? smpSchedule : smaSchedule;

          const scheduleRowsHtml = activeSchedule
            .map((day) => {
              const slots = day.slots && day.slots.length > 0 ? day.slots : [{ waktu: '-', mapel: '-' }];
              return slots
                .map((slot, slotIdx) => {
                  if (slotIdx === 0) {
                    return `
                      <tr>
                        <td class="col-no" rowspan="${slots.length}">${day.no}</td>
                        <td class="col-hari" rowspan="${slots.length}">${escapeHtml(day.hariTanggal)}</td>
                        <td class="col-waktu">${escapeHtml(slot.waktu)}</td>
                        <td class="col-mapel">${escapeHtml(slot.mapel)}</td>
                        <td class="col-paraf"></td>
                      </tr>
                    `;
                  }
                  return `
                    <tr>
                      <td class="col-waktu">${escapeHtml(slot.waktu)}</td>
                      <td class="col-mapel">${escapeHtml(slot.mapel)}</td>
                      <td class="col-paraf"></td>
                    </tr>
                  `;
                })
                .join('');
            })
            .join('');

          return `
            <div class="asas-card-wrapper">
              <span class="cut-guide">✂️</span>
              <div class="asas-card">
                <div class="asas-left">
                  <div>
                    <div class="asas-kop">
                      <img src="${escapeHtml(cardLogoSrc)}" alt="Logo ${escapeHtml(cardLevel)}" />
                      <div class="asas-kop-text">
                        <div class="asas-kop-title">KARTU PESERTA</div>
                        <div class="asas-kop-exam">${escapeHtml(title)}</div>
                        <div class="asas-kop-school">${escapeHtml(cardSchoolName)}</div>
                        <div class="asas-kop-year">TAHUN PELAJARAN ${escapeHtml(academicYear)}</div>
                      </div>
                    </div>

                    <table class="asas-info-table">
                      <tr>
                        <td class="asas-lbl">No. Peserta</td>
                        <td class="asas-sep">:</td>
                        <td class="asas-val" style="font-family: monospace;">${escapeHtml(examNumber)}</td>
                      </tr>
                      <tr>
                        <td class="asas-lbl">Nama</td>
                        <td class="asas-sep">:</td>
                        <td class="asas-val" style="text-transform: uppercase;">${escapeHtml(studentName)}</td>
                      </tr>
                      <tr>
                        <td class="asas-lbl">Ruang / Kelas</td>
                        <td class="asas-sep">:</td>
                        <td class="asas-val">${escapeHtml(studentRoom)} &bull; ${escapeHtml(studentClass)}</td>
                      </tr>
                    </table>
                  </div>

                  <div class="asas-left-bottom">
                    <div class="asas-photo-barcode">
                      <div class="asas-photo">FOTO<br/>3 x 4</div>
                      <div class="asas-barcode-wrap">${barcodeSvg}</div>
                    </div>

                    <div class="asas-sig">
                      <div>${escapeHtml(kotaTanggal)}</div>
                      <div style="font-weight: 700;">Kepala Sekolah,</div>
                      ${cardStampSrc ? `<img class="asas-stamp" src="${escapeHtml(cardStampSrc)}" alt="Stempel &amp; TTD Kepala Sekolah" />` : ''}
                      <div class="asas-sig-name">${escapeHtml(kepsekName)}</div>
                    </div>
                  </div>
                </div>

                <div class="asas-right">
                  <div class="asas-right-header">
                    <div class="asas-right-title">
                      <div class="asas-kop-title">JADWAL PELAJARAN</div>
                      <div class="asas-kop-exam">${escapeHtml(title)}</div>
                      <div class="asas-kop-school">${escapeHtml(cardSchoolName)}</div>
                      <div class="asas-kop-year">TAHUN PELAJARAN ${escapeHtml(academicYear)}</div>
                    </div>
                    <div class="asas-urut-box">
                      <div class="asas-urut-lbl">No.Urut</div>
                      <div class="asas-urut-val">${globalIdx + 1}</div>
                    </div>
                  </div>

                  <table class="schedule-table">
                    <thead>
                      <tr>
                        <th class="col-no">No</th>
                        <th class="col-hari">Hari/Tanggal</th>
                        <th class="col-waktu">Waktu</th>
                        <th class="col-mapel">Mata Pelajaran</th>
                        <th class="col-paraf">Paraf Pengawas</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${scheduleRowsHtml}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          `;
        })
        .join('');

      return `<div class="a4-sheet">${cardsHtml}</div>`;
    })
    .join('')}
  <script>
    function downloadAllCardsFile() {
      if (window.opener && window.opener.__exportHtmlToPdf) {
        window.opener.__exportHtmlToPdf(document.documentElement.outerHTML, {
          filename: ${JSON.stringify(`Kartu_Peserta_4perA4_${scopeFileSlug}_${cleanAcademicYear}.pdf`)},
          orientation: 'portrait'
        });
      } else {
        window.print();
      }
    }
  </script>
</body>
</html>
    `.trim();
  }
  /**
   * Generates Exam Card A4 HTML document.
   * Dispatches to 4-Card ASAS Format when options.layoutMode === '4_PER_A4_ASAS',
   * or ISO/IEC 7810 ID-1 KTP Size (85.6mm x 54mm, 8 Cards/A4) by default/explicit '8_PER_A4_KTP'.
   */
  public static generateExamCardsA4HTML(
    students: AnyStudentData[],
    options: ExamCardRenderOptions
  ): string {
    if (options.layoutMode === '4_PER_A4_ASAS') {
      return this.generateExamCards4PerA4AsasHTML(students, options);
    }

    const requestedScope: ExamCardLevelScope = options.level || 'SMP';
    const isUnifiedScope = requestedScope === 'ALL';
    const singleFallbackLevel: EducationLevel = requestedScope === 'SMA' ? 'SMA' : 'SMP';
    const levelBranding = isUnifiedScope
      ? getUnifiedSchoolBranding(options.institutionName || options.namaSekolah, options.institutionAddress)
      : getLevelSchoolBranding(
          singleFallbackLevel,
          options.institutionName || options.namaSekolah,
          options.institutionAddress
        );

    const schoolName = levelBranding.institutionName;
    const headerColor = levelBranding.accentColor;
    const scopeDisplayLabel = isUnifiedScope ? 'SMP & SMA' : requestedScope;
    const scopeFileSlug = isUnifiedScope ? 'SMP_SMA' : requestedScope;

    const kepsekName = options.principalName || options.kepalaSekolah || SIGNATORY_OFFICIALS.KEPSEK_NAME;
    const rawTitle = options.examTitle || options.namaUjian || 'PENILAIAN AKHIR SEMESTER (PAS) GANJIL';
    const title = rawTitle.toUpperCase();
    const academicYear = options.academicYear || options.tahunAjaran || '2026/2027';
    const cleanAcademicYear = academicYear.replace(/\//g, '-');
    const semesterStr = (options.semester || 'Ganjil').toUpperCase();
    const defaultRoom = options.roomName || options.ruangDefault || 'Ruang 01';
    const kepsekNppHtml = formatNppHtmlLine(options.nipKepalaSekolah, {
      style: 'font-size: 5px; color: #64748b;',
    });

    const activeStudents = options.level ? filterStudentsByLevel(students, options.level) : students;

    if (!activeStudents || activeStudents.length === 0) {
      return `
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Kartu Peserta Ujian - ${escapeHtml(schoolName)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    body { font-family: 'Inter', sans-serif; text-align: center; padding: 50px; color: #475569; }
  </style>
</head>
<body>
  <h2>Tidak ada data peserta ujian yang ditemukan untuk cakupan ${escapeHtml(scopeDisplayLabel)}.</h2>
  <p>Silakan pilih jenjang atau rombel kelas yang sesuai.</p>
</body>
</html>
      `.trim();
    }

    const chunkSize = 8;
    const pages: AnyStudentData[][] = [];
    for (let i = 0; i < activeStudents.length; i += chunkSize) {
      pages.push(activeStudents.slice(i, i + chunkSize));
    }

    return `
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Kartu Peserta Ujian (${escapeHtml(scopeDisplayLabel)}) - ${escapeHtml(schoolName)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 8mm 10mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      margin: 0;
      padding: 0;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      color: #0f172a;
      background: #f8fafc;
    }
    .a4-sheet {
      width: 210mm;
      max-width: 210mm;
      min-height: 297mm;
      margin: 0 auto 12mm auto;
      padding: 8mm 10mm;
      background: #ffffff;
      display: grid;
      grid-template-columns: repeat(2, 85.6mm);
      grid-auto-rows: 54mm;
      gap: 5mm 8mm;
      justify-content: center;
      box-shadow: 0 4px 12px rgba(0,0,0,0.08);
      box-sizing: border-box;
    }
    .a4-sheet:not(:last-child) {
      page-break-after: always;
      break-after: page;
    }
    @media print {
      body { background: #ffffff; }
      .a4-sheet {
        margin: 0;
        padding: 6mm 8mm;
        box-shadow: none;
        width: 100%;
        min-height: 100%;
      }
      .no-print { display: none !important; }
    }
    .exam-card-wrapper {
      position: relative;
      width: 85.6mm;
      height: 54mm;
      max-width: 85.6mm;
      max-height: 54mm;
      box-sizing: border-box;
      border: 1px dashed #94a3b8;
      padding: 1.2mm;
      border-radius: 3.5mm;
      background: #ffffff;
    }
    .exam-card {
      background: #ffffff;
      border: 1.2px solid ${headerColor};
      border-radius: 3mm;
      padding: 2mm 3mm;
      width: 100%;
      height: 100%;
      box-sizing: border-box;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      position: relative;
      overflow: hidden;
    }
    .card-header {
      display: flex;
      align-items: center;
      gap: 2.5mm;
      border-bottom: 1.5px solid ${headerColor};
      padding-bottom: 1.5mm;
      margin-bottom: 1.5mm;
      position: relative;
    }
    .card-header .logo-box {
      width: 11mm;
      height: 11mm;
      flex-shrink: 0;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .card-header .logo-box img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
    }
    .card-header .header-text {
      flex: 1;
      text-align: center;
      min-width: 0;
    }
    .card-header .inst-name {
      font-size: 7.2px;
      font-weight: 900;
      color: ${headerColor};
      text-transform: uppercase;
      letter-spacing: 0.2px;
      line-height: 1.15;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .card-header .doc-title {
      font-size: 6.8px;
      font-weight: 800;
      color: #0f172a;
      text-transform: uppercase;
      margin-top: 0.5px;
      line-height: 1.1;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .card-header .doc-sub {
      font-size: 5.5px;
      font-weight: 600;
      color: #475569;
      line-height: 1;
      margin-top: 0.5px;
    }
    .card-body {
      display: flex;
      gap: 2.5mm;
      align-items: center;
      flex: 1;
      min-height: 0;
    }
    .photo-box {
      width: 15mm;
      height: 20mm;
      border: 1px solid #cbd5e1;
      border-radius: 2mm;
      background: #f8fafc;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      font-size: 6px;
      font-weight: 700;
      color: #64748b;
      text-align: center;
      overflow: hidden;
      flex-shrink: 0;
    }
    .info-table {
      flex: 1;
      font-size: 6.4px;
      border-collapse: collapse;
      width: 100%;
      line-height: 1.25;
    }
    .info-table td { padding: 0.8px 1px; vertical-align: top; }
    .info-table .lbl { width: 18mm; color: #475569; font-weight: 600; }
    .info-table .sep { width: 2mm; text-align: center; font-weight: bold; }
    .info-table .val { color: #0f172a; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 42mm; }
    .card-footer {
      border-top: 1px dashed #cbd5e1;
      padding-top: 1.5mm;
      margin-top: 1mm;
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 2mm;
    }
    .barcode-container { display: flex; flex-direction: column; align-items: flex-start; max-width: 44mm; overflow: hidden; }
    .barcode-svg { max-height: 22px; }
    .signature-area { text-align: center; position: relative; width: 28mm; font-size: 5.5px; line-height: 1.1; flex-shrink: 0; }
    .stamp-container { position: absolute; top: 2px; left: 50%; transform: translateX(-50%); width: 42px; height: 36px; pointer-events: none; opacity: 0.95; z-index: 10; }
    .sig-name { font-weight: 800; color: #0f172a; text-decoration: underline; margin-top: 14px; font-size: 5.8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cut-guide { position: absolute; top: -4px; left: -4px; font-size: 7px; color: #94a3b8; }
    .print-bar { background: ${headerColor}; color: white; padding: 10px 20px; display: flex; justify-content: space-between; align-items: center; position: sticky; top: 0; z-index: 1000; box-shadow: 0 4px 10px rgba(0,0,0,0.15); }
    .btn-print { background: #16a34a; color: white; border: none; padding: 7px 16px; border-radius: 8px; font-weight: 800; font-size: 12px; cursor: pointer; display: flex; align-items: center; gap: 6px; }
    .btn-print:hover { background: #15803d; }
    .btn-download { background: #0284c7; color: white; border: none; padding: 7px 16px; border-radius: 8px; font-weight: 800; font-size: 12px; cursor: pointer; display: flex; align-items: center; gap: 6px; }
    .btn-download:hover { background: #0369a1; }
  </style>
</head>
<body>
  <div class="print-bar no-print">
    <div>
      <div style="font-weight: 800; font-size: 14px;">Kartu Peserta Ujian ${escapeHtml(scopeDisplayLabel)} (Ukuran Standar KTP 85.6mm x 54mm)</div>
      <div style="font-size: 11px; opacity: 0.9;">${escapeHtml(schoolName)} • Total ${activeStudents.length} Siswa • Layout 8 Kartu / Lembar A4 Siap Gunting</div>
    </div>
    <div style="display: flex; gap: 8px;">
      <button class="btn-print" onclick="window.print()">
        Cetak Semua Kartu (${escapeHtml(scopeDisplayLabel)})
      </button>
      <button class="btn-download" onclick="downloadAllCardsFile()">
        Unduh File Kartu (A4)
      </button>
    </div>
  </div>

  ${pages
    .map((pageStudents, pageIdx) => {
      const cardsHtml = pageStudents
        .map((student, cardIdx) => {
          const globalIdx = pageIdx * chunkSize + cardIdx;
          const studentName = (student as any).fullName || (student as any).nama || 'Siswa';
          const studentClass = (student as any).className || (student as any).kelas || '-';
          const studentRoom = (student as any).ruang || defaultRoom;
          const studentNisn = student.nisn || '-';
          const cardLevel: EducationLevel = isUnifiedScope
            ? detectEducationLevel(studentClass)
            : singleFallbackLevel;
          const cardBranding = isUnifiedScope
            ? getLevelSchoolBranding(cardLevel, undefined, options.institutionAddress)
            : levelBranding;
          const cardIsSmp = cardLevel === 'SMP';
          const cardSchoolName = cardBranding.institutionName;
          const cardAddress = cardBranding.address;
          const cardColor = cardBranding.accentColor;
          const cardLogoSrc = resolvePrintAssetUrl(
            cardIsSmp ? SMP_AL_ITTIHADIYAH_LOGO_BASE64 : SMA_AS_SALAAM_LOGO_BASE64
          );
          const cardStampSrc = cardBranding.stampPath
            ? resolvePrintAssetUrl(cardBranding.stampPath)
            : null;
          const examNumber =
            (student as any).nomor_peserta ||
            BarcodeExamCardService.formatExamParticipantNumber(student, globalIdx);
          const barcodeSvg = BarcodeExamCardService.generateBarcodeSVG(student.nisn || student.id, {
            width: 0.95,
            height: 18,
            displayValue: true,
          });

          return `
            <div class="exam-card-wrapper">
              <span class="cut-guide">✂️</span>
              <div class="exam-card" style="border-color: ${cardColor};">
                <div class="card-header" style="border-bottom-color: ${cardColor};">
                  <div class="logo-box">
                    <img src="${escapeHtml(cardLogoSrc)}" alt="Logo ${escapeHtml(cardLevel)}" />
                  </div>
                  <div class="header-text">
                    <div class="inst-name" style="color: ${cardColor};">${escapeHtml(cardSchoolName)}</div>
                    <div class="doc-title">${escapeHtml(title)}</div>
                    <div class="doc-sub">TA ${escapeHtml(academicYear)} • SEMESTER ${escapeHtml(semesterStr)} • ${escapeHtml(cardAddress)}</div>
                  </div>
                </div>

                <div class="card-body">
                  <div class="photo-box">
                    <span style="font-size: 18px; line-height: 1;">${student.gender === 'P' ? '👩‍🎓' : '🧑‍🎓'}</span>
                    <span style="font-size: 5.5px; margin-top: 2px; color: #94a3b8;">FOTO 3x4</span>
                  </div>

                  <table class="info-table">
                    <tr>
                      <td class="lbl">No. Peserta</td>
                      <td class="sep">:</td>
                      <td class="val" style="color: ${cardColor}; font-family: monospace;">${escapeHtml(examNumber)}</td>
                    </tr>
                    <tr>
                      <td class="lbl">Nama Siswa</td>
                      <td class="sep">:</td>
                      <td class="val" style="font-size: 6.8px;">${escapeHtml(studentName)}</td>
                    </tr>
                    <tr>
                      <td class="lbl">NISN</td>
                      <td class="sep">:</td>
                      <td class="val" style="font-family: monospace;">${escapeHtml(studentNisn)}</td>
                    </tr>
                    <tr>
                      <td class="lbl">Kelas / Rombel</td>
                      <td class="sep">:</td>
                      <td class="val">${escapeHtml(studentClass)}</td>
                    </tr>
                    <tr>
                      <td class="lbl">Ruang Ujian</td>
                      <td class="sep">:</td>
                      <td class="val">${escapeHtml(studentRoom)}</td>
                    </tr>
                  </table>
                </div>

                <div class="card-footer">
                  <div class="barcode-container">
                    <div class="barcode-svg">${barcodeSvg}</div>
                  </div>

                  <div class="signature-area">
                    <div>Mengetahui,</div>
                    <div style="font-weight: bold; margin-bottom: 12px;">Kepala Sekolah</div>
                    <div class="stamp-container">
                      ${cardStampSrc ? `<img src="${escapeHtml(cardStampSrc)}" alt="Stempel &amp; TTD Kepala Sekolah" style="width: 100%; height: 100%; object-fit: contain;" />` : ''}
                    </div>
                    <div class="sig-name">${escapeHtml(kepsekName)}</div>
                    ${kepsekNppHtml}
                  </div>
                </div>
              </div>
            </div>
          `;
        })
        .join('');

      return `<div class="a4-sheet">${cardsHtml}</div>`;
    })
    .join('')}
  <script>
    function downloadAllCardsFile() {
      if (window.opener && window.opener.__exportHtmlToPdf) {
        window.opener.__exportHtmlToPdf(document.documentElement.outerHTML, {
          filename: ${JSON.stringify(`Kartu_Peserta_${scopeFileSlug}_${cleanAcademicYear}.pdf`)},
          orientation: 'portrait'
        });
      } else {
        window.print();
      }
    }
  </script>
</body>
</html>
    `.trim();
  }

  public static printExamCards(
    students: AnyStudentData[],
    options: ExamCardRenderOptions
  ): boolean {
    if (typeof window === 'undefined') return false;
    const html = this.generateExamCardsA4HTML(students, options);

    const win = openHtmlBlobPrintWindow(html, {
      autoPrint: false,
      windowFeatures: 'width=1000,height=800',
    });
    if (win) return true;

    void this.downloadExamCardsA4(students, options);
    return false;
  }

  public static async downloadExamCardsA4(
    students: AnyStudentData[],
    options: ExamCardRenderOptions,
    filenameOverride?: string
  ): Promise<void> {
    if (typeof window === 'undefined') return;
    const html = this.generateExamCardsA4HTML(students, options);
    const scopeSlug = options.level === 'ALL' ? 'SMP_SMA' : options.level || 'SMP';
    const year = (options.tahunAjaran || options.academicYear || '2026-2027').replace('/', '-');
    const defaultPrefix = options.layoutMode === '4_PER_A4_ASAS' ? 'Kartu_Peserta_4perA4' : 'Kartu_Peserta';
    const filename = filenameOverride
      ? filenameOverride.replace(/\.html$/i, '.pdf')
      : `${defaultPrefix}_${scopeSlug}_${year}.pdf`;

    await exportHtmlToPdf(html, {
      filename,
      orientation: 'portrait',
    });
  }
}
