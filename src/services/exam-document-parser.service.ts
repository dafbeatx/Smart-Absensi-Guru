/**
 * SMART ABSENSI GURU — EXAM DOCUMENT PARSER & ANSWER KEY EXTRACTOR SERVICE
 *
 * Ekstraktor dokumen ujian berbasis browser (tanpa dependency tambahan & kompatibel offline/PWA):
 * - Membaca file soal/kisi-kisi .docx (fflate ZIP + XML parser), .xlsx/.xls (xlsx), .pdf (pdf-lib ToUnicode + stream), .txt/.csv, dan fallback .doc.
 * - Mampu memisahkan naskah soal PG dari blok/tabel Kunci Jawaban sehingga meski file berisi soal PG lengkap,
 *   sistem tetap mengekstrak kunci jawabannya secara akurat tanpa tertukar huruf opsi soal.
 * - Mendeteksi soal Essay (termasuk ujian 100% Essay / 0 PG), jumlah butir, bobot PG vs Essay, rubrik essay,
 *   serta kunci ganda (A/B, A/B*) dan soal bonus (*).
 * - Menyediakan bantuan penyelesaian kunci draf berbasis AI (/api/ai) jika naskah soal PG belum mencantumkan KJ.
 */

import * as fflate from 'fflate';
import * as XLSX from 'xlsx';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFRef,
  decodePDFRawStream,
} from 'pdf-lib';
import { ALL_EXAM_SUBJECTS, normalizeSubjectName } from '../config/school-subjects.config';
import { normalizeAnswerKeySpec } from '../utils/scoring.utils';
import { buildAuthenticatedFetchOptions } from '../utils/api-auth.utils';
import {
  DEFAULT_ESSAY_COUNT,
  type EssayRubricItem,
  type ExamSessionFormat,
} from '../types/database.types';
import { logger } from '../utils/logger.utils';

export type ExamKeyExtractionStatus =
  | 'COMPLETE'
  | 'PARTIAL_GAPS'
  | 'ESSAY_ONLY'
  | 'MISSING_KEYS_WITH_PG'
  | 'EMPTY_OR_UNREADABLE';

export interface ParsedKeySection {
  label: string;
  classHint?: string;
  keysMap: Record<number, string>;
  totalDetected: number;
  maxQuestionNumber: number;
  gaps: number[];
  anomalies: Array<{ number: number; rawValue: string; normalized: string; note: string }>;
}

export interface ParsedMcqQuestionItem {
  number: number;
  blockText: string;
  options: Record<string, string>;
}

export interface ParsedExamDocumentResult {
  fileName: string;
  fileType: 'docx' | 'pdf' | 'xlsx' | 'xls' | 'txt' | 'csv' | 'doc' | 'unknown';
  status: ExamKeyExtractionStatus;
  suggestedSubject: string;
  suggestedClass: string;
  suggestedExamType: string;
  suggestedAcademicYear: string;
  suggestedSemester: 'Ganjil' | 'Genap';
  suggestedFormat: ExamSessionFormat;
  answerKeys: string[];
  formattedKeyString: string;
  rawKeyMap: Record<number, string>;
  keyGaps: number[];
  detectedMcqCount: number;
  detectedEssayCount: number;
  pgWeightPercent: number;
  essayWeightPercent: number;
  essayMaxScore: number;
  essayRubrics: EssayRubricItem[];
  mcqQuestions: ParsedMcqQuestionItem[];
  keySections: ParsedKeySection[];
  anomalies: Array<{ number: number; rawValue: string; normalized: string; note: string }>;
  warnings: string[];
  rawTextPreview: string;
}

interface ExtractedRawTable {
  rows: string[][];
  contextBefore?: string;
}

interface ExtractedRawContent {
  paragraphs: string[];
  tables: ExtractedRawTable[];
  boldOptionHints: Map<number, string>;
  warnings: string[];
  isScannedPdf?: boolean;
}

// ---------------------------------------------------------------------------
// XML & Formatting Helpers (Pure JS — safe in Browser & Node.js tests)
// ---------------------------------------------------------------------------

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)));
}

function cleanInlineText(text: string): string {
  return text
    .replace(/\u00a0/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function extractParagraphRuns(pXml: string): { text: string; hasBold: boolean } {
  let out = '';
  let hasBold = false;
  const runRegex = /<w:r\b[^>]*>([\s\S]*?)<\/w:r>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>/g;
  let m: RegExpExecArray | null;
  while ((m = runRegex.exec(pXml)) !== null) {
    if (!m[1]) {
      out += m[0].includes('w:tab') ? ' ' : '\n';
      continue;
    }
    const runBody = m[1];
    const rPrMatch = runBody.match(/<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/);
    const runBold = Boolean(
      rPrMatch &&
        (/<w:b\b(?![^>]*w:val="(?:false|0)")/i.test(rPrMatch[1]) ||
          /<w:highlight\b|<w:u\b/i.test(rPrMatch[1]))
    );
    const textRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:delText\b[^>]*>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>/g;
    let tm: RegExpExecArray | null;
    while ((tm = textRegex.exec(runBody)) !== null) {
      if (tm[1] !== undefined) {
        const piece = decodeXmlEntities(tm[1]);
        out += piece;
        if (runBold && piece.trim()) hasBold = true;
      } else if (tm[0].includes('w:tab')) {
        out += ' ';
      } else if (tm[0].includes('w:br')) {
        out += '\n';
      }
    }
  }
  return { text: cleanInlineText(out), hasBold };
}

function extractParagraphsFromXmlChunk(xmlChunk: string): {
  paragraphs: string[];
  boldFlags: boolean[];
} {
  const paragraphs: string[] = [];
  const boldFlags: boolean[] = [];
  const pRegex = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
  let pm: RegExpExecArray | null;
  while ((pm = pRegex.exec(xmlChunk)) !== null) {
    const { text, hasBold } = extractParagraphRuns(pm[1]);
    if (text) {
      paragraphs.push(text);
      boldFlags.push(hasBold);
    }
  }
  return { paragraphs, boldFlags };
}

function extractTableRowsFromXml(tblXml: string): string[][] {
  const rows: string[][] = [];
  // Only split top-level rows of this table (handle simple nested tables safely)
  const trRegex = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g;
  let rm: RegExpExecArray | null;
  while ((rm = trRegex.exec(tblXml)) !== null) {
    const cells: string[] = [];
    const tcRegex = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g;
    let cm: RegExpExecArray | null;
    while ((cm = tcRegex.exec(rm[1])) !== null) {
      const { paragraphs } = extractParagraphsFromXmlChunk(cm[1]);
      cells.push(cleanInlineText(paragraphs.join(' ')));
    }
    if (cells.some((c) => c.length > 0)) {
      rows.push(cells);
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// File Type Extractors (.docx, .xlsx, .pdf, .doc, .txt)
// ---------------------------------------------------------------------------

export function extractFromDocxBytes(bytes: Uint8Array): ExtractedRawContent {
  const warnings: string[] = [];
  let files: Record<string, Uint8Array>;
  try {
    files = fflate.unzipSync(bytes);
  } catch (err: any) {
    throw new Error(`File .docx tidak dapat dibaca (ZIP rusak atau terenkripsi): ${err?.message || 'Error'}`);
  }

  const docXmlBytes = files['word/document.xml'];
  if (!docXmlBytes) {
    throw new Error('Struktur .docx tidak valid (word/document.xml tidak ditemukan).');
  }

  const docXml = fflate.strFromU8(docXmlBytes);
  const paragraphs: string[] = [];
  const boldFlags: boolean[] = [];
  const tables: ExtractedRawTable[] = [];

  // Scan header files first for metadata
  for (const name of Object.keys(files).sort()) {
    if (/^word\/header\d*\.xml$/i.test(name)) {
      const hdrXml = fflate.strFromU8(files[name]);
      const hdrRes = extractParagraphsFromXmlChunk(hdrXml);
      hdrRes.paragraphs.forEach((p, idx) => {
        paragraphs.push(p);
        boldFlags.push(hdrRes.boldFlags[idx]);
      });
    }
  }

  // Extract body preserving top-level order between <w:tbl> and standalone <w:p>
  const bodyMatch = docXml.match(/<w:body\b[^>]*>([\s\S]*)<\/w:body>/);
  const bodyXml = bodyMatch ? bodyMatch[1] : docXml;

  let cursor = 0;
  while (cursor < bodyXml.length) {
    const nextTblStart = bodyXml.indexOf('<w:tbl', cursor);
    const segment = nextTblStart === -1 ? bodyXml.slice(cursor) : bodyXml.slice(cursor, nextTblStart);
    if (segment) {
      const segRes = extractParagraphsFromXmlChunk(segment);
      segRes.paragraphs.forEach((p, idx) => {
        paragraphs.push(p);
        boldFlags.push(segRes.boldFlags[idx]);
      });
    }
    if (nextTblStart === -1) break;

    // Match balanced <w:tbl> ... </w:tbl> in case of nested tables
    let depth = 0;
    let searchPos = nextTblStart;
    let tblEnd = -1;
    while (searchPos < bodyXml.length) {
      const openIdx = bodyXml.indexOf('<w:tbl', searchPos);
      const closeIdx = bodyXml.indexOf('</w:tbl>', searchPos);
      if (closeIdx === -1) break;
      if (openIdx !== -1 && openIdx < closeIdx) {
        const after = bodyXml[openIdx + 6];
        if (after === '>' || after === ' ' || after === '/') {
          depth++;
        }
        searchPos = openIdx + 6;
      } else {
        depth--;
        searchPos = closeIdx + 8;
        if (depth <= 0) {
          tblEnd = searchPos;
          break;
        }
      }
    }

    if (tblEnd === -1) {
      const fallbackEnd = bodyXml.indexOf('</w:tbl>', nextTblStart);
      tblEnd = fallbackEnd === -1 ? bodyXml.length : fallbackEnd + 8;
    }

    const tblXml = bodyXml.slice(nextTblStart, tblEnd);
    const rows = extractTableRowsFromXml(tblXml);
    if (rows.length > 0) {
      const recentNonTable = paragraphs.filter((p) => !p.includes(' | ')).slice(-3);
      const recentHdrTable = tables
        .slice(-3)
        .flatMap((t) => t.rows.slice(0, 2).flat());
      const contextBefore = cleanInlineText([...recentHdrTable, ...recentNonTable].join(' '));
      tables.push({ rows, contextBefore });
      // Also mirror clean single-row or multi-cell lines into paragraphs with pipe markers
      for (const r of rows) {
        paragraphs.push(r.join(' | '));
        boldFlags.push(false);
      }
    }
    cursor = tblEnd;
  }

  // Scan bold option hints inside question flow: when only ONE option A/B/C/D under a numbered Q is bold
  const boldOptionHints = new Map<number, string>();
  let currentQ = 0;
  let currentBoldOpts: string[] = [];
  let totalOptsForQ = 0;

  const commitQuestionHint = () => {
    if (currentQ > 0 && totalOptsForQ >= 3 && currentBoldOpts.length === 1) {
      boldOptionHints.set(currentQ, currentBoldOpts[0]);
    }
    currentBoldOpts = [];
    totalOptsForQ = 0;
  };

  for (let i = 0; i < paragraphs.length; i++) {
    const line = paragraphs[i];
    if (line.includes('|')) continue; // skip table mirrors

    const qStart = line.match(/^(\d{1,2})\s*[.)]\s+(.+)/);
    if (qStart && qStart[2].length > 8) {
      commitQuestionHint();
      currentQ = parseInt(qStart[1], 10);
      continue;
    }

    if (currentQ > 0) {
      const optMatch = line.match(/^([A-Da-d])\s*[.)]\s+(.+)/);
      if (optMatch) {
        totalOptsForQ++;
        if (boldFlags[i]) {
          currentBoldOpts.push(optMatch[1].toUpperCase());
        }
      }
    }
  }
  commitQuestionHint();

  return {
    paragraphs,
    tables,
    boldOptionHints,
    warnings,
  };
}

export function extractFromSpreadsheetBytes(bytes: Uint8Array): ExtractedRawContent {
  const wb = XLSX.read(bytes, { type: 'array' });
  const paragraphs: string[] = [];
  const tables: ExtractedRawTable[] = [];

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;
    const rawRows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: '' });
    const rows: string[][] = [];

    paragraphs.push(`[Sheet: ${sheetName}]`);
    for (const r of rawRows) {
      const strCells = (Array.isArray(r) ? r : []).map((c) => cleanInlineText(String(c ?? '')));
      if (strCells.some((c) => c.length > 0)) {
        rows.push(strCells);
        paragraphs.push(strCells.join(' | '));
      }
    }
    if (rows.length > 0) {
      tables.push({ rows });
    }
  }

  return {
    paragraphs,
    tables,
    boldOptionHints: new Map(),
    warnings: [],
  };
}

function parsePdfToUnicodeCMap(cmapText: string): Map<string, string> {
  const map = new Map<string, string>();
  const decodeHexUtf16 = (hex: string): string => {
    let out = '';
    if (hex.length <= 2) {
      return String.fromCodePoint(parseInt(hex, 16));
    }
    for (let i = 0; i < hex.length; i += 4) {
      const chunk = hex.slice(i, i + 4);
      if (chunk) {
        out += String.fromCharCode(parseInt(chunk, 16));
      }
    }
    return out;
  };

  for (const block of cmapText.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const m of block[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      map.set(m[1].toUpperCase(), decodeHexUtf16(m[2]));
    }
  }

  for (const block of cmapText.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    const lines = block[1].split(/\r?\n/);
    for (const line of lines) {
      const rangeDirect = line.match(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/);
      if (rangeDirect) {
        const start = parseInt(rangeDirect[1], 16);
        const end = parseInt(rangeDirect[2], 16);
        const pad = rangeDirect[1].length;
        let dst = parseInt(rangeDirect[3], 16);
        for (let c = start; c <= end && c - start < 2048; c++, dst++) {
          map.set(c.toString(16).toUpperCase().padStart(pad, '0'), String.fromCodePoint(dst));
        }
        continue;
      }

      const rangeArray = line.match(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([^\]]+)\]/);
      if (rangeArray) {
        const start = parseInt(rangeArray[1], 16);
        const end = parseInt(rangeArray[2], 16);
        const pad = rangeArray[1].length;
        const targets = Array.from(rangeArray[3].matchAll(/<([0-9A-Fa-f]+)>/g)).map((m) =>
          decodeHexUtf16(m[1])
        );
        for (let c = start, idx = 0; c <= end && idx < targets.length; c++, idx++) {
          map.set(c.toString(16).toUpperCase().padStart(pad, '0'), targets[idx]);
        }
      }
    }
  }
  return map;
}

function decodePdfLiteralString(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\' && i + 1 < raw.length) {
      const next = raw[++i];
      if (next === 'n') out += '\n';
      else if (next === 'r') out += '\r';
      else if (next === 't') out += '\t';
      else if (next === 'b') out += '\b';
      else if (next === 'f') out += '\f';
      else if (/[0-7]/.test(next)) {
        let oct = next;
        while (oct.length < 3 && i + 1 < raw.length && /[0-7]/.test(raw[i + 1])) {
          oct += raw[++i];
        }
        out += String.fromCharCode(parseInt(oct, 8));
      } else {
        out += next;
      }
    } else {
      out += ch;
    }
  }
  return out;
}

function decodePdfHexToken(hexRaw: string, cmap?: Map<string, string>): string {
  const hex = hexRaw.replace(/\s+/g, '').toUpperCase();
  if (!hex) return '';
  if (cmap && cmap.size > 0) {
    // Determine key length (typically 4 hex chars = 2 bytes for CID/Type0, or 2 hex chars = 1 byte)
    const sampleKey = cmap.keys().next().value as string | undefined;
    const keyLen = sampleKey && sampleKey.length === 2 ? 2 : 4;
    let out = '';
    for (let i = 0; i + keyLen <= hex.length; i += keyLen) {
      const code = hex.slice(i, i + keyLen);
      const mapped = cmap.get(code) ?? cmap.get(code.replace(/^0+/, '') || '0');
      if (mapped !== undefined) {
        out += mapped;
      } else {
        const val = parseInt(code, 16);
        if (val >= 32 && val <= 126) out += String.fromCharCode(val);
      }
    }
    return out;
  }
  // Fallback ASCII/Latin-1
  let fallback = '';
  const step = hex.length % 4 === 0 && hex.slice(0, 2) === '00' ? 4 : 2;
  for (let i = 0; i + step <= hex.length; i += step) {
    const val = parseInt(hex.slice(i, i + step), 16);
    if (val >= 32 && val <= 255) fallback += String.fromCharCode(val);
  }
  return fallback;
}

interface PdfTextFragment {
  x: number;
  y: number;
  text: string;
}

function parsePdfContentStreamToFragments(
  streamText: string,
  fontCMaps: Map<string, Map<string, string>>
): PdfTextFragment[] {
  const fragments: PdfTextFragment[] = [];
  let inText = false;
  let currentFont = '';
  let textX = 0;
  let textY = 0;
  let lastYScale = 1;
  let flippedY = false;

  // Detect page-level vertical flip matrix (e.g. "q 1 0 0 -1 0 841.9 cm" used by WPS/Skia)
  if (/1\s+0\s+0\s+-1\s+0\s+[\d.]+\s+cm\b/.test(streamText)) {
    flippedY = true;
  }

  // Tokenize PDF text blocks cleanly
  const btRegex = /BT([\s\S]*?)ET/g;
  let btMatch: RegExpExecArray | null;
  while ((btMatch = btRegex.exec(streamText)) !== null) {
    inText = true;
    const block = btMatch[1];
    textX = 0;
    textY = 0;
    let lineStartX = 0;
    let lineStartY = 0;
    let textScaleX = 1;
    let leading = 14;

    // Scan operators inside BT..ET in sequence
    const opRegex =
      /(\/(?:[^\s/<>()[\]]+)|\[(?:[^[\]]|\([^)]*\)|<[0-9A-Fa-f\s]*>)*\]|\((?:\\.|[^\\()])*\)|<[0-9A-Fa-f\s]+>|-?\d+(?:\.\d+)?)\s*(Tf|Tm|TD|Td|T\*|TJ|Tj|'|"|TL)?/g;
    const operands: string[] = [];
    let tok: RegExpExecArray | null;

    while ((tok = opRegex.exec(block)) !== null) {
      const val = tok[1];
      const op = tok[2];
      operands.push(val);

      if (!op) continue;

      if (op === 'Tf' && operands.length >= 2) {
        const fontOperand = operands[operands.length - 2];
        if (fontOperand.startsWith('/')) {
          currentFont = fontOperand.slice(1);
        }
        operands.length = 0;
      } else if (op === 'TL' && operands.length >= 1) {
        leading = Math.abs(parseFloat(operands[operands.length - 1])) || leading;
        operands.length = 0;
      } else if (op === 'Tm' && operands.length >= 6) {
        const a = parseFloat(operands[operands.length - 6]) || 1;
        const d = parseFloat(operands[operands.length - 3]) || 1;
        const e = parseFloat(operands[operands.length - 2]) || 0;
        const f = parseFloat(operands[operands.length - 1]) || 0;
        textScaleX = Math.abs(a) > 0.001 ? Math.abs(a) : 1;
        lastYScale = d;
        textX = e;
        textY = flippedY || d < 0 ? f : -f;
        lineStartX = textX;
        lineStartY = textY;
        operands.length = 0;
      } else if ((op === 'Td' || op === 'TD') && operands.length >= 2) {
        const tx = parseFloat(operands[operands.length - 2]) || 0;
        const ty = parseFloat(operands[operands.length - 1]) || 0;
        // Td / TD translate in text-space units, so scale by Tm's [a, d] factors!
        const yFactor = Math.abs(lastYScale) > 0.001 ? Math.abs(lastYScale) : 1;
        textX = lineStartX + tx * textScaleX;
        textY = lineStartY + (flippedY || lastYScale < 0 ? ty * yFactor : -ty * yFactor);
        lineStartX = textX;
        lineStartY = textY;
        if (op === 'TD') leading = Math.abs(ty) || leading;
        operands.length = 0;
      } else if (op === 'T*') {
        const yFactor = Math.abs(lastYScale) > 0.001 ? Math.abs(lastYScale) : 1;
        textX = lineStartX;
        textY = lineStartY + leading * yFactor;
        lineStartY = textY;
        operands.length = 0;
      } else if ((op === 'Tj' || op === "'" || op === '"') && operands.length >= 1) {
        const rawArg = operands[operands.length - 1];
        const cmap = fontCMaps.get(currentFont);
        let decoded = '';
        if (rawArg.startsWith('<') && rawArg.endsWith('>')) {
          decoded = decodePdfHexToken(rawArg.slice(1, -1), cmap);
        } else if (rawArg.startsWith('(') && rawArg.endsWith(')')) {
          const lit = decodePdfLiteralString(rawArg.slice(1, -1));
          decoded = lit;
        }
        if (decoded) {
          fragments.push({ x: textX, y: textY, text: decoded });
        }
        operands.length = 0;
      } else if (op === 'TJ' && operands.length >= 1) {
        const arrToken = operands[operands.length - 1];
        const cmap = fontCMaps.get(currentFont);
        if (arrToken.startsWith('[') && arrToken.endsWith(']')) {
          let combined = '';
          const inner = arrToken.slice(1, -1);
          const partRegex = /(\((?:\\.|[^\\()])*\)|<[0-9A-Fa-f\s]+>|-?\d+(?:\.\d+)?)/g;
          let pm: RegExpExecArray | null;
          while ((pm = partRegex.exec(inner)) !== null) {
            const p = pm[1];
            if (p.startsWith('(') && p.endsWith(')')) {
              combined += decodePdfLiteralString(p.slice(1, -1));
            } else if (p.startsWith('<') && p.endsWith('>')) {
              combined += decodePdfHexToken(p.slice(1, -1), cmap);
            } else {
              const kern = parseFloat(p);
              if (!Number.isNaN(kern) && kern < -180) {
                combined += ' ';
              }
            }
          }
          if (combined) {
            fragments.push({ x: textX, y: textY, text: combined });
          }
        }
        operands.length = 0;
      } else {
        // Keep trailing operands trimmed cleanly
        if (operands.length > 8) operands.splice(0, operands.length - 6);
      }
    }
  }
  void inText;
  return fragments;
}

export async function extractFromPdfBytes(bytes: Uint8Array): Promise<ExtractedRawContent> {
  const warnings: string[] = [];
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = doc.getPages();
  const paragraphs: string[] = [];
  const tables: ExtractedRawTable[] = [];

  for (const page of pages) {
    const fontCMaps = new Map<string, Map<string, string>>();
    try {
      const res = page.node.Resources();
      const fontsObj = res?.lookup(PDFName.of('Font'));
      if (fontsObj instanceof PDFDict) {
        for (const [fontNameObj, fontRefOrDict] of fontsObj.entries()) {
          const fontDict =
            fontRefOrDict instanceof PDFRef ? doc.context.lookup(fontRefOrDict) : fontRefOrDict;
          if (fontDict instanceof PDFDict) {
            const tu = fontDict.lookup(PDFName.of('ToUnicode'));
            if (tu instanceof PDFRawStream) {
              const decodedBytes = decodePDFRawStream(tu).decode();
              const cmapStr = new TextDecoder('latin1').decode(decodedBytes);
              const parsedMap = parsePdfToUnicodeCMap(cmapStr);
              const fontKey = fontNameObj.asString().replace(/^\//, '');
              fontCMaps.set(fontKey, parsedMap);
            }
          }
        }
      }
    } catch {
      // Proceed even if a font resource dictionary is minimal
    }

    const contents = page.node.Contents();
    if (!contents) continue;
    const lookedUp = contents instanceof PDFRef ? doc.context.lookup(contents) : contents;
    const streams =
      lookedUp instanceof PDFArray
        ? lookedUp.asArray().map((r) => (r instanceof PDFRef ? doc.context.lookup(r) : r))
        : [lookedUp];

    let fullPageStream = '';
    for (const st of streams) {
      if (st instanceof PDFRawStream) {
        const decoded = decodePDFRawStream(st).decode();
        fullPageStream += new TextDecoder('latin1').decode(decoded) + '\n';
      }
    }

    const fragments = parsePdfContentStreamToFragments(fullPageStream, fontCMaps);
    if (fragments.length === 0) continue;

    // Group fragments into visual lines (tolerance 2.2pt on Y)
    fragments.sort((a, b) => a.y - b.y || a.x - b.x);
    const lines: Array<{ y: number; items: PdfTextFragment[] }> = [];
    for (const frag of fragments) {
      const existing = lines.find((ln) => Math.abs(ln.y - frag.y) <= 2.2);
      if (existing) {
        existing.items.push(frag);
      } else {
        lines.push({ y: frag.y, items: [frag] });
      }
    }

    const pageRows: string[][] = [];
    for (const ln of lines) {
      ln.items.sort((a, b) => a.x - b.x);
      // Merge horizontally close glyphs/words into cells (gap > 11pt separates table cells)
      const cells: string[] = [];
      let currentCell = '';
      let prevEndX = -999;

      for (const item of ln.items) {
        const gap = prevEndX > -900 ? item.x - prevEndX : 0;
        if (prevEndX > -900 && gap > 12 && currentCell.trim()) {
          cells.push(cleanInlineText(currentCell));
          currentCell = item.text;
        } else {
          if (currentCell && !currentCell.endsWith(' ') && !item.text.startsWith(' ') && gap > 2.2) {
            currentCell += ' ' + item.text;
          } else {
            currentCell += item.text;
          }
        }
        // Estimate rendered text width in pt cleanly (preserves narrow WPS column separation)
        prevEndX = item.x + Math.max(3.0, item.text.length * 4.5);
      }
      if (currentCell.trim()) {
        cells.push(cleanInlineText(currentCell));
      }

      if (cells.length >= 2) {
        pageRows.push(cells);
        paragraphs.push(cells.join(' | '));
      } else if (cells.length === 1) {
        paragraphs.push(cells[0]);
      }
    }

    if (pageRows.length > 0) {
      tables.push({ rows: pageRows });
    }
  }

  const totalChars = paragraphs.reduce((acc, p) => acc + p.length, 0);
  const isScannedPdf = pages.length > 0 && totalChars < 30;
  if (isScannedPdf) {
    warnings.push(
      'File PDF ini tampaknya berupa hasil pindaian gambar (scan) tanpa teks yang bisa dipilih. Silakan gunakan file Word (.docx), PDF berbasis teks, atau tempel kunci/soal.'
    );
  }

  return {
    paragraphs,
    tables,
    boldOptionHints: new Map(),
    warnings,
    isScannedPdf,
  };
}

export function extractFromLegacyDocBytes(bytes: Uint8Array): ExtractedRawContent {
  const warnings: string[] = [
    'File .doc (Word 97-2003 biner) memiliki struktur lama. Jika ekstraksi tidak penuh, mohon buka di Word lalu Save As sebagai .docx.',
  ];
  const paragraphs: string[] = [];

  // Extract UTF-16LE readable sequences (Word binary stores Unicode runs in UTF-16LE)
  const utf16Lines: string[] = [];
  let buf = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const code = bytes[i] | (bytes[i + 1] << 8);
    if ((code >= 32 && code <= 126) || code === 10 || code === 13 || code === 9) {
      buf += String.fromCharCode(code);
    } else {
      if (buf.trim().length >= 4) {
        utf16Lines.push(buf);
      }
      buf = '';
    }
  }
  if (buf.trim().length >= 4) utf16Lines.push(buf);

  const combined = utf16Lines.join('\n').split('\u0007').join('\n');
  for (const rawLine of combined.split(/[\r\n]+/)) {
    const clean = cleanInlineText(rawLine);
    if (clean.length >= 2 && /[A-Za-z0-9]/.test(clean)) {
      paragraphs.push(clean);
    }
  }

  return {
    paragraphs,
    tables: [],
    boldOptionHints: new Map(),
    warnings,
  };
}

// ---------------------------------------------------------------------------
// Metadata Detection Helpers
// ---------------------------------------------------------------------------

function detectSubjectFromText(fileName: string, bodyText: string): string {
  const orderedPatterns: Array<{ regex: RegExp; subject: string }> = [
    { regex: /\b(?:pendidikan\s+agama\s+islam|\bpai\b)/i, subject: 'PAI – Pendidikan Agama Islam' },
    { regex: /\b(?:p[ea]?ndidikan\s+pancasila|ppkn|pkn|\bpp\b)/i, subject: 'PP – Pendidikan Pancasila' },
    { regex: /\b(?:bahasa\s+indonesia|b\.?\s*indo)\b/i, subject: 'B. Indonesia – Bahasa Indonesia' },
    { regex: /\b(?:bahasa\s+inggris|b\.?\s*ing(?:gris)?)\b/i, subject: 'B. Inggris – Bahasa Inggris' },
    { regex: /\b(?:bahasa\s+arab|b\.?\s*arab|b\.?a\b)\b/i, subject: 'B. Arab – Bahasa Arab' },
    { regex: /\b(?:matematika|\bmtk\b|\bmat\b)\b/i, subject: 'MTK – Matematika' },
    { regex: /\b(?:ilmu\s+pengetahuan\s+alam|\bipa\b)\b/i, subject: 'IPA – Ilmu Pengetahuan Alam' },
    { regex: /\b(?:ilmu\s+pengetahuan\s+sosial|\bips\b)\b/i, subject: 'IPS – Ilmu Pengetahuan Sosial' },
    { regex: /\b(?:seni\s+budaya(?:\s+dan\s+prakarya)?|sbpk|prakarya)\b/i, subject: 'SBPK – Seni Budaya dan Prakarya' },
    { regex: /\b(?:informatika|\btik\b)\b/i, subject: 'Informatika' },
    { regex: /\b(?:hadi[ts]s?|hadist)\b/i, subject: 'Hadits' },
    { regex: /\b(?:btq|baca\s+tulis\s+al[-\s]?qur['’]?an)\b/i, subject: "BTQ – Baca Tulis Al-Qur'an" },
    { regex: /\b(?:bimbingan\s+(?:dan\s+)?konseling|\bbk\b)\b/i, subject: 'BK – Bimbingan Konseling' },
    { regex: /\bbiologi\b/i, subject: 'Biologi' },
    { regex: /\bakuntansi\b/i, subject: 'Akuntansi' },
    { regex: /\bekonomi\b/i, subject: 'Ekonomi' },
    { regex: /\b(?:pjok|penjas)\b/i, subject: 'PJOK' },
  ];

  // 1. Prioritaskan baris "Mata Pelajaran: ..." di header dokumen
  const headerLine = bodyText
    .slice(0, 2500)
    .match(/(?:mata\s*pelajaran|mapel|mata\s*uji)\s*[:-]\s*([^\n|]+)/i);
  if (headerLine && headerLine[1]) {
    const rawVal = cleanInlineText(headerLine[1]);
    const normalized = normalizeSubjectName(rawVal);
    if (
      ALL_EXAM_SUBJECTS.some(
        (s) => s.label.toLowerCase() === normalized.toLowerCase() || s.code.toLowerCase() === rawVal.toLowerCase()
      )
    ) {
      return normalized;
    }
    for (const item of orderedPatterns) {
      if (item.regex.test(rawVal)) return item.subject;
    }
  }

  // 2. Prioritaskan nama file sebelum menelusuri isi teks panjang (ganti _ menjadi spasi agar \b akurat)
  const cleanFileName = fileName.replace(/[_-]+/g, ' ');
  for (const item of orderedPatterns) {
    if (item.regex.test(cleanFileName)) return item.subject;
  }

  // 3. Fallback ke header 1000 karakter pertama dengan posisi kecocokan paling awal
  const head = bodyText.slice(0, 1000);
  let bestSubject = '';
  let earliestIdx = Number.MAX_SAFE_INTEGER;
  for (const item of orderedPatterns) {
    const idx = head.search(item.regex);
    if (idx !== -1 && idx < earliestIdx) {
      earliestIdx = idx;
      bestSubject = item.subject;
    }
  }
  return bestSubject;
}

function detectClassFromText(text: string): string {
  const head = text.slice(0, 3500).replace(/[_]+/g, ' ');
  if (/\bsma\b|\bkelas(?:\s*\/\s*semester)?\s*[:-]?\s*(?:x|xi|xii|10|11|12)\b/i.test(head)) return 'SMA';
  if (/\b(?:8\s*a|viii\s*a)\b/i.test(head)) return '8A';
  if (/\b(?:8\s*b|viii\s*b)\b/i.test(head)) return '8B';
  if (/\b(?:9\s*a|ix\s*a)\b/i.test(head)) return '9A';
  if (/\b(?:9\s*b|ix\s*b)\b/i.test(head)) return '9B';
  if (/\b(?:kelas|kls)(?:\s*\/\s*semester)?\s*[:-]?\s*(?:ix|9)\b|\b(?:ix|9)\s*[/-]\s*(?:i|ganjil)/i.test(head)) return '9A';
  if (/\b(?:kelas|kls)(?:\s*\/\s*semester)?\s*[:-]?\s*(?:viii|8)\b|\b(?:viii|8)\s*[/-]\s*(?:i|ganjil)/i.test(head)) return '8A';
  if (/\b(?:kelas|kls)(?:\s*\/\s*semester)?\s*[:-]?\s*(?:vii|7)\b|\b(?:vii|7)\s*[/-]\s*(?:i|ganjil)/i.test(head)) return '7';

  // Filename fallback patterns like "MATEMATIKA KELAS 7" or "7. KISI & KJ"
  const numClass = head.match(/(?:^|\b)(?:kelas|kls)\s*[:-]?\s*(7|8|9)\b/i) || head.match(/^(7|8|9)\b/);
  if (numClass) {
    if (numClass[1] === '7') return '7';
    if (numClass[1] === '8') return '8A';
    if (numClass[1] === '9') return '9A';
  }
  return '';
}

function detectExamTypeFromText(text: string): string {
  const head = text.slice(0, 2500);
  if (/\bASAS\b|asesmen\s+sumatif\s+akhir\s+semester/i.test(head)) return 'ASAS';
  if (/\bASTS\b|asesmen\s+sumatif\s+tengah\s+semester/i.test(head)) return 'ASTS';
  if (/\bASAJ\b|asesmen\s+sumatif\s+akhir\s+jenjang/i.test(head)) return 'ASAJ';
  if (/\b(?:PAS|UAS)\b|penilaian\s+akhir\s+semester/i.test(head)) return 'PAS / UAS';
  if (/\b(?:PTS|UTS)\b|penilaian\s+tengah\s+semester/i.test(head)) return 'PTS / UTS';
  return 'ASAS';
}

function detectAcademicYearAndSemester(text: string): {
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
} {
  const head = text.slice(0, 2500);
  const yrMatch = head.match(/(20\d{2})\s*[/-]\s*(20\d{2})/);
  const academicYear = yrMatch ? `${yrMatch[1]}/${yrMatch[2]}` : '2026/2027';
  const semester: 'Ganjil' | 'Genap' = /\bgenap\b|\bsemester\s*(?:ii|2)\b/i.test(head)
    ? 'Genap'
    : 'Ganjil';
  return { academicYear, semester };
}

// ---------------------------------------------------------------------------
// Answer Key Extraction (Strict Separation of Question Options vs Answer Keys)
// ---------------------------------------------------------------------------

function extractKeysFromTables(tables: ExtractedRawTable[]): {
  sections: ParsedKeySection[];
  bestSection: ParsedKeySection | null;
} {
  const sections: ParsedKeySection[] = [];

  const isMetadataTableHeader = (row: string[]): boolean => {
    const joined = row.join(' ').toLowerCase();
    return (
      joined.includes('materi') ||
      joined.includes('indikator') ||
      joined.includes('level kognitif') ||
      joined.includes('kompetensi') ||
      joined.includes('langkah') ||
      joined.includes('kriteria penilaian')
    );
  };

  const isBlankLjkBubbleTable = (rows: string[][]): boolean => {
    let ljkRowHits = 0;
    for (const r of rows.slice(0, 6)) {
      const joined = r.map((c) => c.trim().toUpperCase()).join('|');
      if (/(?:^|\|)\d{1,2}\|A\|B\|C(?:\|D)?(?:\|E)?(?:\||$)/.test(joined)) {
        ljkRowHits++;
      }
    }
    return ljkRowHits >= 2;
  };

  for (let tIdx = 0; tIdx < tables.length; tIdx++) {
    const rows = tables[tIdx].rows;
    if (rows.length === 0) continue;
    // Skip Lembar Jawaban Siswa (LJK) empty bubble grids: | 1 | A | B | C | D | ...
    if (isBlankLjkBubbleTable(rows)) continue;

    const firstJoined = rows[0].join(' ').toLowerCase();
    // Strategy A1: Multi-column paired grid ("1 | B | 2 | C | ..." or "No | Kunci | No | Kunci | Pembahasan")
    const hasKunciHeader = /kunci|jawaban|\bkj\b/i.test(firstJoined);
    const hasMetadataHeader = isMetadataTableHeader(rows[0]);

    const keysMap: Record<number, string> = {};
    const anomalies: ParsedKeySection['anomalies'] = [];

    if (hasMetadataHeader && rows[0].length >= 4) {
      // Check if one of the later columns actually holds single-letter keys (like PP VIII's "Bentuk" column holding A/B/C/D!)
      const headerRow = rows[0].map((c) => c.toLowerCase());
      const numCol = headerRow.findIndex((c) => /^no\.?$/i.test(c));
      if (numCol !== -1) {
        for (let col = 0; col < rows[0].length; col++) {
          if (col === numCol) continue;
          let validCount = 0;
          let candidateRows = 0;
          const tempMap: Record<number, string> = {};
          for (let r = 1; r < rows.length; r++) {
            const numRaw = rows[r][numCol]?.trim() || '';
            const valRaw = rows[r][col]?.trim() || '';
            if (/^\d{1,3}$/.test(numRaw)) {
              const num = parseInt(numRaw, 10);
              if (num >= 1 && num <= 80 && valRaw) {
                candidateRows++;
                const norm = normalizeAnswerKeySpec(valRaw);
                if (norm && norm !== '*') {
                  validCount++;
                  tempMap[num] = norm;
                }
              }
            }
          }
          // Strictly require >= 10 entries and >= 75% key purity (filters out "C1/C2/C3", "PG", etc.)
          if (validCount >= 10 && candidateRows > 0 && validCount / candidateRows >= 0.75) {
            Object.assign(keysMap, tempMap);
            break;
          }
        }
      }
    } else {
      // General key table / horizontal paired grid scan
      // Check if table is "No | Kunci | Pembahasan" (1 pair per row) vs paired columns ("1 | A | 11 | B | 21 | C")
      const headerLower = rows[0].map((c) => c.toLowerCase().trim());
      const noCol = headerLower.findIndex((c) => /^(?:no\.?|nomor)$/i.test(c));
      const kjCol = headerLower.findIndex((c) => /(?:kunci|kj|jawaban)/i.test(c));
      const multipleNoCols = headerLower.filter((c) => /^(?:no\.?|nomor)$/i.test(c)).length >= 2;

      if (!multipleNoCols && noCol !== -1 && kjCol !== -1 && kjCol === noCol + 1) {
        // Explicit "No | Kunci | [Pembahasan]" vertical table (like Matematika 8/9 & IPA 7/8/9 KJ!)
        for (let r = 1; r < rows.length; r++) {
          const numRaw = rows[r][noCol]?.trim() || '';
          const ansRaw = rows[r][kjCol]?.trim() || '';
          const qMatch = numRaw.match(/^(\d{1,3})\.?$/);
          if (!qMatch) continue;
          const qNum = parseInt(qMatch[1], 10);
          if (qNum < 1 || qNum > 80) continue;

          // Ignore Essay/Uraian key rows that happen to have numbered questions >= 31 after PG stopped
          // unless normalized to A-D / multi-key / bonus
          const norm = normalizeAnswerKeySpec(ansRaw);
          if (norm) {
            keysMap[qNum] = norm;
            if (norm === '*' || norm.includes('/')) {
              anomalies.push({
                number: qNum,
                rawValue: ansRaw,
                normalized: norm,
                note: norm === '*' ? 'Ditandai bonus (*)' : `Multi-kunci (${norm})`,
              });
            }
          }
        }
      } else {
        // Multi-column paired grid or inline "1. A | 11. B | 21. C"
        for (let r = hasKunciHeader ? 1 : 0; r < rows.length; r++) {
          const row = rows[r];
          // Case 1: Inline numbered token inside individual cell ("1. A", "16. A/B*", etc.)
          let matchedInlineCell = false;
          for (const cell of row) {
            const cellMatches = Array.from(
              cell.matchAll(/(?:^|\s)(\d{1,2})\s*[.:)\-\s]\s*([A-D](?:\s*[/|+]\s*[A-D])*\*?|\*)\b/gi)
            );
            if (cellMatches.length > 0 && cell.length < 40) {
              for (const m of cellMatches) {
                const qNum = parseInt(m[1], 10);
                const norm = normalizeAnswerKeySpec(m[2]);
                if (qNum >= 1 && qNum <= 80 && norm) {
                  keysMap[qNum] = norm;
                  matchedInlineCell = true;
                }
              }
            }
          }

          if (matchedInlineCell) continue;

          // Case 2: Adjacent pairs [col c = number] -> [col c+1 = option]
          for (let c = 0; c + 1 < row.length; c++) {
            const numMatch = row[c].trim().match(/^(\d{1,2})\.?$/);
            if (!numMatch) continue;
            const qNum = parseInt(numMatch[1], 10);
            if (qNum < 1 || qNum > 80) continue;
            const valCell = row[c + 1].trim();
            // Reject Essay numbers or sentences
            if (valCell.length > 14 && !/^\s*[A-D]\s*[/|]\s*[A-D]/i.test(valCell)) continue;
            const norm = normalizeAnswerKeySpec(valCell);
            if (norm) {
              keysMap[qNum] = norm;
              if (norm === '*' || norm.includes('/')) {
                anomalies.push({
                  number: qNum,
                  rawValue: valCell,
                  normalized: norm,
                  note: norm === '*' ? 'Ditandai bonus (*)' : `Multi-kunci (${norm})`,
                });
              }
              c++; // skip paired answer column
            }
          }
        }
      }
    }

    const nums = Object.keys(keysMap)
      .map(Number)
      .sort((a, b) => a - b);

    if (nums.length >= 5) {
      const maxNum = nums[nums.length - 1];
      const gaps: number[] = [];
      for (let k = 1; k <= maxNum; k++) {
        if (!keysMap[k]) gaps.push(k);
      }
      const ctx = tables[tIdx].contextBefore || '';
      const clsHint = detectClassFromText(ctx);
      const baseLabel = hasKunciHeader ? `Tabel Kunci #${tIdx + 1}` : `Tabel #${tIdx + 1}`;
      const labelWithClass = clsHint
        ? `Kelas ${clsHint === '7' ? '7' : clsHint === 'SMA' ? 'SMA' : clsHint.replace(/[AB]$/, '')} (${nums.length} PG)`
        : `${baseLabel} (${nums.length} PG)`;
      sections.push({
        label: labelWithClass,
        classHint: clsHint || undefined,
        keysMap,
        totalDetected: nums.length,
        maxQuestionNumber: maxNum,
        gaps,
        anomalies,
      });
    }
  }

  // Prefer section with explicit Kunci header or valid start at 1
  const sorted = [...sections].sort((a, b) => {
    const aStartsAt1 = a.keysMap[1] ? 1 : 0;
    const bStartsAt1 = b.keysMap[1] ? 1 : 0;
    if (bStartsAt1 !== aStartsAt1) return bStartsAt1 - aStartsAt1;
    return b.totalDetected - a.totalDetected;
  });

  return {
    sections,
    bestSection: sorted[0] || null,
  };
}

function extractKeysFromKeySectionText(paragraphs: string[]): Record<number, string> {
  // Find explicit "KUNCI JAWABAN" section block(s) in plain paragraphs
  const keyMap: Record<number, string> = {};
  let inKeySection = false;
  const collectedLines: string[] = [];

  for (const rawLine of paragraphs) {
    const line = rawLine.trim();
    if (!line) continue;

    if (
      /^(?:[A-Z0-9.-]*\s*)?(?:KUNCI\s+JAWABAN|KUNCI\s+DAN\s+PEMBAHASAN|KEY\s+ANSWER|JAWABAN\s+PILIHAN\s+GANDA)\b/i.test(
        line
      )
    ) {
      inKeySection = true;
      collectedLines.push(line);
      continue;
    }

    if (inKeySection) {
      // Stop when entering Uraian/Essay answer section or Rubrik
      if (
        /^(?:[IVX]+\.\s*)?(?:KUNCI\s+)?(?:ESSAY|ESAI|URAIAN|ISIAN|RUBRIK\s+PENILAIAN)\b/i.test(line)
      ) {
        inKeySection = false;
        continue;
      }
      collectedLines.push(line);
    }
  }

  // Join and parse numbered patterns strictly inside key section
  const blockText = collectedLines
    .join(' ')
    .replace(/\|/g, ' ')
    .replace(/\s*([/|+])\s*/g, '$1');

  const numberedMatches = blockText.matchAll(
    /(?:^|\s)(\d{1,2})\s*[.:\-)\s]\s*([A-D](?:[/|+][A-D])*\*?|\*|BONUS)\b/gi
  );
  for (const m of numberedMatches) {
    const num = parseInt(m[1], 10);
    const norm = normalizeAnswerKeySpec(m[2]);
    if (num >= 1 && num <= 80 && norm) {
      keyMap[num] = norm;
    }
  }

  // Fallback: Headerless separated tokens directly following "Kunci Jawaban:" on same or next lines
  if (Object.keys(keyMap).length === 0 && collectedLines.length > 0) {
    const afterHeader = collectedLines
      .join(' ')
      .replace(/^.*?kunci\s*(?:jawaban)?\s*[:-]?\s*/i, '')
      .trim();
    const tokens = afterHeader.split(/[,;\s|]+/).filter(Boolean);
    if (tokens.length >= 5 && tokens.every((t) => normalizeAnswerKeySpec(t) !== null)) {
      tokens.forEach((t, idx) => {
        const norm = normalizeAnswerKeySpec(t);
        if (norm) keyMap[idx + 1] = norm;
      });
    }
  }

  return keyMap;
}

function extractInlineMarkersAndMcqQuestions(
  paragraphs: string[],
  boldHints: Map<number, string>
): {
  mcqQuestions: ParsedMcqQuestionItem[];
  inlineKeyMap: Record<number, string>;
} {
  const mcqQuestions: ParsedMcqQuestionItem[] = [];
  const inlineKeyMap: Record<number, string> = {};

  let inEssaySection = false;
  let inKeySection = false;
  let currentQ: ParsedMcqQuestionItem | null = null;

  const commitCurrentQ = () => {
    if (currentQ && Object.keys(currentQ.options).length >= 2) {
      mcqQuestions.push(currentQ);
    }
    currentQ = null;
  };

  for (const rawLine of paragraphs) {
    const line = rawLine.trim();
    if (!line || line.includes(' | ')) continue; // skip table mirrors during stem extraction

    if (/^(?:[IVX]+\.|[B-C]\.)?\s*(?:ESSAY|ESAI|URAIAN|ISIAN\s+SINGKAT)\b/i.test(line)) {
      commitCurrentQ();
      inEssaySection = true;
      continue;
    }
    if (/^(?:KUNCI\s+JAWABAN|PEMBAHASAN|KISI\s*-?\s*KISI)\b/i.test(line)) {
      commitCurrentQ();
      inKeySection = true;
      continue;
    }
    if (inEssaySection || inKeySection) continue;

    // Detect explicit inline key marker like "(Kunci: B)" or "Jawaban: C"
    const inlineTag = line.match(/(?:kunci|jawaban)\s*[:=]\s*([A-D](?:\s*[/|+]\s*[A-D])?|\*)\b/i);
    if (inlineTag && currentQ) {
      const norm = normalizeAnswerKeySpec(inlineTag[1]);
      if (norm) inlineKeyMap[currentQ.number] = norm;
    }

    const qMatch = line.match(/^(\d{1,2})\s*[.)]\s+(.+)/);
    if (qMatch) {
      const qNum = parseInt(qMatch[1], 10);
      if (qNum >= 1 && qNum <= 80 && qMatch[2].length >= 6) {
        // Avoid misreading expected sequential numbering jumps inside Kisi-Kisi
        commitCurrentQ();
        currentQ = {
          number: qNum,
          blockText: qMatch[2].trim(),
          options: {},
        };
        continue;
      }
    }

    if (currentQ) {
      // Handle one or multiple options per line: e.g., "a. Teks  b. Teks" or "A. Teks*"
      const optRegex = /(?:^|\s)([A-Da-d])\s*[.)]\s+([^]*?)(?=(?:\s+[A-Da-d]\s*[.)]\s+)|$)/g;
      let matchedAnyOpt = false;
      let om: RegExpExecArray | null;
      while ((om = optRegex.exec(line)) !== null) {
        const letter = om[1].toUpperCase();
        const optText = om[2].trim();
        if (optText) {
          currentQ.options[letter] = optText.replace(/\*\s*$/, '').trim();
          matchedAnyOpt = true;
          if (/\*$/.test(optText) || /\((?:kunci|benar)\)/i.test(optText)) {
            inlineKeyMap[currentQ.number] = letter;
          }
        }
      }
      if (!matchedAnyOpt) {
        currentQ.blockText += ' ' + line;
      }
    }
  }
  commitCurrentQ();

  // Merge bold hints from DOCX if no other inline marker exists
  if (Object.keys(inlineKeyMap).length === 0 && boldHints.size >= 3) {
    for (const [qNum, letter] of boldHints.entries()) {
      inlineKeyMap[qNum] = letter;
    }
  }

  return { mcqQuestions, inlineKeyMap };
}

// ---------------------------------------------------------------------------
// Essay Count, Weighting Formula & Rubric Extractor ("kecuali essay penilaiannya berbeda")
// ---------------------------------------------------------------------------

function extractEssayAndWeightConfig(
  fullText: string,
  tables: ExtractedRawTable[],
  pgCount: number
): {
  essayCount: number;
  pgWeightPercent: number;
  essayWeightPercent: number;
  essayMaxScore: number;
  essayRubrics: EssayRubricItem[];
} {
  let pgWeightPercent = pgCount > 0 ? 70 : 0;
  let essayWeightPercent = pgCount > 0 ? 30 : 100;
  let explicitDeclaredCount = 0;
  let hasExplicitEssayWeight = false;
  let essayMaxScore = pgCount > 0 ? 20 : 100;
  const essayRubrics: EssayRubricItem[] = [];

  // 1. Parse explicit weight formulas in prose / tables
  // Pattern 0: "(40 soal × 1,5 poin = 60,0 poin + 5 soal × 8,0 poin = 40,0 poin; maksimal 100,0 poin)"
  const combinedFormula = fullText.match(
    /\b\d{1,2}\s*soal\s*[×x*]\s*[\d.,]+\s*poin\s*=\s*(\d+(?:[.,]\d+)?)\s*poin\s*\+\s*(\d{1,2})\s*soal\s*[×x*]\s*[\d.,]+\s*poin\s*=\s*(\d+(?:[.,]\d+)?)\s*poin/i
  );
  const pgScoreLine = fullText.match(/pilihan\s*ganda\s*[^;\n]{0,40}?=\s*(\d+(?:[.,]\d+)?)\s*(?:poin|%|skor)/i);
  const essayScoreLine = fullText.match(/(?:essay|esai|uraian)\s*[^;\n]{0,40}?=\s*(\d+(?:[.,]\d+)?)\s*(?:poin|%|skor)/i);
  if (combinedFormula) {
    const pgPts = Math.round(parseFloat(combinedFormula[1].replace(',', '.')));
    const esCnt = parseInt(combinedFormula[2], 10);
    const esPts = Math.round(parseFloat(combinedFormula[3].replace(',', '.')));
    if (pgPts + esPts === 100 && pgPts >= 0 && esPts >= 0) {
      pgWeightPercent = pgPts;
      essayWeightPercent = esPts;
      essayMaxScore = esPts;
      hasExplicitEssayWeight = esPts > 0;
      if (esCnt > 0 && esCnt <= 30) explicitDeclaredCount = esCnt;
    }
  } else if (pgScoreLine && essayScoreLine) {
    const pgPts = Math.round(parseFloat(pgScoreLine[1].replace(',', '.')));
    const esPts = Math.round(parseFloat(essayScoreLine[1].replace(',', '.')));
    if (pgPts + esPts === 100 && pgPts >= 0 && esPts >= 0) {
      pgWeightPercent = pgPts;
      essayWeightPercent = esPts;
      essayMaxScore = esPts;
      hasExplicitEssayWeight = esPts > 0;
    }
  } else {
    // Pattern B: Table row lookup ("Pilihan Ganda | 40 | ... | 80" + "Esai | 5 | ... | 20" or "30 | 2 | 60 | 30")
    for (const tbl of tables) {
      let pgRowNums: number[] = [];
      let esRowNums: number[] = [];
      let esRowCount = -1;
      for (const row of tbl.rows) {
        const label = (row[0] || '').toLowerCase();
        const nums = row
          .slice(1)
          .map((c) => parseFloat(c.replace(',', '.')))
          .filter((n) => !Number.isNaN(n) && n > 0);
        if (label.includes('pilihan ganda') && nums.length > 0) {
          pgRowNums = nums;
        } else if ((label === 'esai' || label === 'essay' || label === 'uraian') && nums.length > 0) {
          esRowCount = Math.round(nums[0]);
          esRowNums = nums;
        }
      }
      if (pgRowNums.length > 0 && esRowNums.length > 0) {
        let matched = false;
        for (const pv of [...pgRowNums].reverse()) {
          for (const ev of [...esRowNums].reverse()) {
            if (pv >= 10 && ev >= 10 && Math.round(pv + ev) === 100) {
              pgWeightPercent = Math.round(pv);
              essayWeightPercent = Math.round(ev);
              essayMaxScore = Math.round(ev);
              hasExplicitEssayWeight = true;
              if (esRowCount > 0 && esRowCount <= 30) explicitDeclaredCount = esRowCount;
              matched = true;
              break;
            }
          }
          if (matched) break;
        }
        if (matched) break;
      }
    }
  }

  // Pattern C: "Bobot PG 60% / Essay 40%", "Pilihan Ganda 60% dan Essay 40%", "70% PG + 30% Essay"
  if (pgCount > 0) {
    const directPct =
      fullText.match(/(?:bobot\s*)?(?:pilihan\s*ganda|\bpg)\s*[:=]?\s*(\d{1,2})\s*%[^.\n]*?(?:essay|esai|uraian)\s*[:=]?\s*(\d{1,2})\s*%/i) ||
      fullText.match(/(\d{1,2})\s*%\s*(?:pilihan\s*ganda|\bpg)\b[^.\n]*?(\d{1,2})\s*%\s*(?:essay|esai|uraian)\b/i);
    if (directPct) {
      const p = parseInt(directPct[1], 10);
      const e = parseInt(directPct[2], 10);
      if (p + e === 100) {
        pgWeightPercent = p;
        essayWeightPercent = e;
        if (e > 0) hasExplicitEssayWeight = true;
      }
    }
  }

  // Explicit essay count hint from header ("5 Soal Essay", "40 Pilihan Ganda & 5 Essay", "Jumlah Essay: 5")
  const explicitCountMatch =
    fullText.match(/(?:^|[^\d–-])(\d{1,2})\s*(?:soal|butir)\s*(?:essay|esai|uraian|isian)\b/i) ||
    fullText.match(/\b\d{1,2}\s*(?:pg|pilihan\s*ganda)\s*(?:dan|&|\+|,|\/)\s*(\d{1,2})\s*(?:essay|esai|uraian|isian)\b/i) ||
    fullText.match(/(?:jumlah\s*(?:soal\s*)?(?:essay|esai|uraian|isian)|(?:essay|esai|uraian|isian)\s*[:=]\s*jumlah)\s*[:=]?\s*(\d{1,2})\b/i);
  if (explicitDeclaredCount === 0 && explicitCountMatch) {
    const n = parseInt(explicitCountMatch[1], 10);
    if (n >= 1 && n <= 25) explicitDeclaredCount = n;
  }

  // 2. Detect Essay items & rubrics from text or tables (stop strictly before keys/rubrics/notes)
  const essayPromptsMatch = fullText.match(/(?:^|\n|\b)(?:B\.|C\.|II\.|III\.|SOAL)\s*(?:ESSAY|ESAI|URAIAN|ISIAN)\b([\s\S]{0,6000})/i);
  if (essayPromptsMatch) {
    const essaySection = essayPromptsMatch[1].split(
      /(?:^|\n)\s*(?:[IVXA-Z0-9.-]{1,5}\s*)?(?:KUNCI(?:\s+JAWABAN)?|PEMBAHASAN|PEDOMAN(?:\s+PENSKORAN)?|RUBRIK(?:\s+PENILAIAN)?|KISI\s*-?\s*KISI|LEMBAR\s+JAWABAN|CATATAN\s+PENILAIAN)\b/i
    )[0];
    const items = Array.from(essaySection.matchAll(/(?:^|\n)\s*(\d{1,2})\s*[.)]\s+([^\n|]+)/g));
    const seen = new Set<number>();
    const maxRubricCap = explicitDeclaredCount > 0 ? explicitDeclaredCount : DEFAULT_ESSAY_COUNT;
    for (const m of items) {
      const rawNum = parseInt(m[1], 10);
      const normNum = pgCount > 0 && rawNum > pgCount && rawNum <= pgCount + 25 ? rawNum - pgCount : rawNum;
      const text = cleanInlineText(m[2]);
      const isContiguous = normNum === 1 || seen.has(normNum - 1);
      if (normNum >= 1 && normNum <= maxRubricCap && text.length >= 6 && isContiguous && !seen.has(normNum)) {
        seen.add(normNum);
        essayRubrics.push({ number: normNum, question: text });
      }
    }
  }

  // Check tables for Essay rubric items (e.g. "No | Uraian Jawaban" or "Soal 1 (..) | ...")
  for (const tbl of tables) {
    const hdr = tbl.rows[0]?.join(' ').toLowerCase() || '';
    if (hdr.includes('uraian') || hdr.includes('rubrik') || hdr.includes('esai') || hdr.includes('essay')) {
      const maxRubricCap = explicitDeclaredCount > 0 ? explicitDeclaredCount : DEFAULT_ESSAY_COUNT;
      for (let r = 1; r < tbl.rows.length; r++) {
        const row = tbl.rows[r];
        const first = row[0] || '';
        const qNumM = first.match(/(\d{1,2})/);
        if (qNumM && row.length >= 2) {
          const num = parseInt(qNumM[1], 10);
          if (num >= 1 && num <= 45) {
            const mappedIdx = num > 30 ? num - pgCount : num;
            const normNum = mappedIdx >= 1 && mappedIdx <= maxRubricCap ? mappedIdx : essayRubrics.length + 1;
            if (normNum >= 1 && normNum <= maxRubricCap) {
              const existing = essayRubrics.find((x) => x.number === normNum);
              const expectedText = cleanInlineText(row.slice(1).join(' — '));
              if (existing) {
                existing.expectedAnswer = existing.expectedAnswer || expectedText;
              } else {
                essayRubrics.push({ number: normNum, expectedAnswer: expectedText });
              }
            }
          }
        }
      }
    }
  }

  // Strict default = DEFAULT_ESSAY_COUNT (5) whenever Essay is present and no explicit header/table count states otherwise
  const hasEssaySignal =
    explicitDeclaredCount > 0 ||
    hasExplicitEssayWeight ||
    Boolean(essayPromptsMatch) ||
    essayRubrics.length > 0 ||
    (pgCount === 0 &&
      /\b(?:e\s*s\s*s\s*a\s*y|esai|u\s*r\s*a\s*i\s*a\s*n|terjemah|menyusun\s+kalimat)\b/i.test(fullText));

  // Global default: PG + Essay (5 Essay, 70/30, maks 20) kecuali naskah murni Essay (0 PG)
  const isPureEssayDoc = pgCount === 0 && hasEssaySignal;
  const essayCount =
    explicitDeclaredCount > 0
      ? explicitDeclaredCount
      : DEFAULT_ESSAY_COUNT;

  // When 0 PG detected -> ESSAY_ONLY (100% Essay)
  if (isPureEssayDoc) {
    pgWeightPercent = 0;
    essayWeightPercent = 100;
    if (essayMaxScore === 20 || essayMaxScore === 0) {
      essayMaxScore = 100;
    }
  } else {
    if (pgWeightPercent <= 0 || pgWeightPercent >= 100) {
      pgWeightPercent = 70;
      essayWeightPercent = 30;
    }
    if (essayMaxScore <= 0) {
      essayMaxScore = 20;
    }
  }

  const trimmedRubrics = essayRubrics
    .filter((r) => essayCount > 0 && r.number >= 1 && r.number <= essayCount)
    .sort((a, b) => a.number - b.number);
  const perItemMax = essayCount > 0 ? Math.round((essayMaxScore / essayCount) * 10) / 10 : essayMaxScore;
  trimmedRubrics.forEach((r) => {
    if (r.maxScore === undefined) r.maxScore = perItemMax;
  });

  return {
    essayCount,
    pgWeightPercent,
    essayWeightPercent,
    essayMaxScore,
    essayRubrics: trimmedRubrics.slice(0, 20),
  };
}

// ---------------------------------------------------------------------------
// Public Document Analysis API
// ---------------------------------------------------------------------------

export function analyzeExtractedExamContent(
  fileName: string,
  fileType: ParsedExamDocumentResult['fileType'],
  extracted: ExtractedRawContent
): ParsedExamDocumentResult {
  const fullText = `${fileName}\n${extracted.paragraphs.join('\n')}`;
  const warnings = [...extracted.warnings];

  const suggestedSubject = detectSubjectFromText(fileName, extracted.paragraphs.join('\n'));
  const suggestedClass = detectClassFromText(fullText);
  const suggestedExamType = detectExamTypeFromText(fullText);
  const { academicYear: suggestedAcademicYear, semester: suggestedSemester } =
    detectAcademicYearAndSemester(fullText);

  // 1. Extract PG Answer Keys using strict multi-tier separation
  const tableExtraction = extractKeysFromTables(extracted.tables);
  const keySectionMap = extractKeysFromKeySectionText(extracted.paragraphs);
  const { mcqQuestions, inlineKeyMap } = extractInlineMarkersAndMcqQuestions(
    extracted.paragraphs,
    extracted.boldOptionHints
  );

  let chosenKeyMap: Record<number, string> = {};
  const anomalies: ParsedExamDocumentResult['anomalies'] = [];

  const tableCount = tableExtraction.bestSection ? tableExtraction.bestSection.totalDetected : 0;
  const textKeyCount = Object.keys(keySectionMap).length;
  const inlineKeyCount = Object.keys(inlineKeyMap).length;

  if (tableCount >= textKeyCount && tableCount > 0 && tableExtraction.bestSection) {
    chosenKeyMap = tableExtraction.bestSection.keysMap;
    anomalies.push(...tableExtraction.bestSection.anomalies);
  } else if (textKeyCount > 0) {
    chosenKeyMap = keySectionMap;
  } else if (inlineKeyCount > 0) {
    chosenKeyMap = inlineKeyMap;
  }

  // Check if file had multiple KJ tables (e.g. IPA gabungan Kelas 7, 8, 9)
  const keySections: ParsedKeySection[] = tableExtraction.sections;
  if (keySections.length > 1) {
    warnings.push(
      `Ditemukan ${keySections.length} tabel kunci jawaban terpisah di file ini (misal untuk beda kelas). Pastikan memilih tabel yang sesuai.`
    );
  }

  const keyNumbers = Object.keys(chosenKeyMap)
    .map(Number)
    .sort((a, b) => a - b);
  const maxKeyNum = keyNumbers.length > 0 ? keyNumbers[keyNumbers.length - 1] : 0;
  const detectedMcqCount = Math.max(maxKeyNum, mcqQuestions.length);

  // Compute gaps & build ordered answerKeys array (preserving contiguous positions up to maxKeyNum)
  const keyGaps: number[] = [];
  const answerKeys: string[] = [];
  if (maxKeyNum > 0) {
    for (let q = 1; q <= maxKeyNum; q++) {
      if (chosenKeyMap[q]) {
        answerKeys.push(chosenKeyMap[q]);
      } else {
        keyGaps.push(q);
      }
    }
  }

  if (keyGaps.length > 0) {
    warnings.push(
      `Peringatan: Kunci jawaban PG tidak lengkap — nomor [${keyGaps.join(', ')}] belum terbaca/hilang (${keyNumbers.length} dari ${maxKeyNum} nomor).`
    );
  }

  const formattedKeyString =
    keyNumbers.length > 0
      ? Array.from({ length: maxKeyNum }, (_, i) => i + 1)
          .filter((n) => Boolean(chosenKeyMap[n]))
          .map((n) => `${n}.${chosenKeyMap[n]}`)
          .join(' ')
      : '';

  // 2. Essay & Weight Extraction (separate scoring mechanism for Essay)
  const essayMeta = extractEssayAndWeightConfig(fullText, extracted.tables, detectedMcqCount);

  // Determine canonical format (Global Default: PG_AND_ESSAY)
  let suggestedFormat: ExamSessionFormat = 'PG_AND_ESSAY';
  if (detectedMcqCount === 0 && essayMeta.essayWeightPercent === 100 && essayMeta.essayCount > 0) {
    suggestedFormat = 'ESSAY_ONLY';
  }

  // Determine overall extraction status
  let status: ExamKeyExtractionStatus = 'EMPTY_OR_UNREADABLE';
  if (suggestedFormat === 'ESSAY_ONLY') {
    status = 'ESSAY_ONLY';
  } else if (maxKeyNum > 0 && keyGaps.length === 0) {
    status = 'COMPLETE';
  } else if (maxKeyNum > 0 && keyGaps.length > 0) {
    status = 'PARTIAL_GAPS';
  } else if (mcqQuestions.length > 0) {
    status = 'MISSING_KEYS_WITH_PG';
    warnings.push(
      `Terdeteksi ${mcqQuestions.length} butir soal PG di naskah, namun Kunci Jawaban belum tertulis. Anda bisa menggunakan "Deteksi Kunci Cerdas AI" atau mengisinya manual.`
    );
  } else if (!extracted.isScannedPdf) {
    warnings.push(
      'Kunci jawaban PG maupun daftar soal berstruktur tidak ditemukan secara otomatis di dokumen ini.'
    );
  }

  return {
    fileName,
    fileType,
    status,
    suggestedSubject,
    suggestedClass,
    suggestedExamType,
    suggestedAcademicYear,
    suggestedSemester,
    suggestedFormat,
    answerKeys: keyGaps.length === 0 ? answerKeys : [],
    formattedKeyString,
    rawKeyMap: chosenKeyMap,
    keyGaps,
    detectedMcqCount,
    detectedEssayCount: essayMeta.essayCount,
    pgWeightPercent: essayMeta.pgWeightPercent,
    essayWeightPercent: essayMeta.essayWeightPercent,
    essayMaxScore: essayMeta.essayMaxScore,
    essayRubrics: essayMeta.essayRubrics,
    mcqQuestions,
    keySections,
    anomalies,
    warnings,
    rawTextPreview: extracted.paragraphs.slice(0, 12).join('\n'),
  };
}

export async function parseExamDocumentBytes(
  fileName: string,
  bytes: Uint8Array
): Promise<ParsedExamDocumentResult> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.docx')) {
    const ext = extractFromDocxBytes(bytes);
    return analyzeExtractedExamContent(fileName, 'docx', ext);
  }
  if (lower.endsWith('.xlsx')) {
    const ext = extractFromSpreadsheetBytes(bytes);
    return analyzeExtractedExamContent(fileName, 'xlsx', ext);
  }
  if (lower.endsWith('.xls')) {
    const ext = extractFromSpreadsheetBytes(bytes);
    return analyzeExtractedExamContent(fileName, 'xls', ext);
  }
  if (lower.endsWith('.pdf')) {
    const ext = await extractFromPdfBytes(bytes);
    return analyzeExtractedExamContent(fileName, 'pdf', ext);
  }
  if (lower.endsWith('.doc')) {
    const ext = extractFromLegacyDocBytes(bytes);
    return analyzeExtractedExamContent(fileName, 'doc', ext);
  }
  if (lower.endsWith('.txt') || lower.endsWith('.csv')) {
    const txt = new TextDecoder('utf-8').decode(bytes);
    const paragraphs = txt
      .split(/\r?\n/)
      .map((l) => cleanInlineText(l))
      .filter(Boolean);
    return analyzeExtractedExamContent(fileName, lower.endsWith('.csv') ? 'csv' : 'txt', {
      paragraphs,
      tables: [],
      boldOptionHints: new Map(),
      warnings: [],
    });
  }

  throw new Error('Format file belum didukung. Gunakan .docx, .pdf, .xlsx, .xls, atau .txt');
}

export async function parseExamDocumentFile(file: File): Promise<ParsedExamDocumentResult> {
  const buffer = await file.arrayBuffer();
  return parseExamDocumentBytes(file.name, new Uint8Array(buffer));
}

/**
 * Menggunakan Serverless Proxy /api/ai (Zero-Trust) untuk mengekstrak atau menjawab
 * kunci PG dari soal mentah apabila dokumen tidak mencantumkan Kunci Jawaban tertulis.
 * Diproses bertahap per batch 12 soal agar aman di bawah batas ukuran payload /api/ai.
 */
export async function solveMcqKeysWithAi(
  questions: ParsedMcqQuestionItem[],
  subject: string,
  targetNumbers?: number[]
): Promise<{ keyMap: Record<number, string>; errors: string[] }> {
  const filtered = targetNumbers?.length
    ? questions.filter((q) => targetNumbers.includes(q.number))
    : questions;

  const keyMap: Record<number, string> = {};
  const errors: string[] = [];

  if (filtered.length === 0) {
    return { keyMap, errors: ['Tidak ada butir soal PG yang terbaca untuk dianalisis AI.'] };
  }

  const batchSize = 12;
  for (let i = 0; i < filtered.length; i += batchSize) {
    const batch = filtered.slice(i, i + batchSize);
    const promptLines = batch.map((q) => {
      const opts = ['A', 'B', 'C', 'D']
        .filter((k) => Boolean(q.options[k]))
        .map((k) => `${k}. ${q.options[k]}`)
        .join(' | ');
      return `${q.number}. ${q.blockText.slice(0, 320)}\nOpsi: ${opts}`;
    });

    try {
      const res = await fetch(
        '/api/ai',
        buildAuthenticatedFetchOptions('POST', {
          temperature: 0.1,
          max_tokens: 800,
          messages: [
            {
              role: 'system',
              content:
                'Anda asisten ahli pembuat kunci jawaban ujian sekolah Indonesia. Jawab HANYA dengan JSON objek valid berbentuk {"keys":{"1":"A","2":"C"}} menggunakan huruf A, B, C, atau D saja tanpa penjelasan tambahan.',
            },
            {
              role: 'user',
              content: `Mata Pelajaran: ${subject || 'Umum'}\nTentukan kunci jawaban paling tepat untuk soal Pilihan Ganda berikut:\n\n${promptLines.join('\n\n')}`,
            },
          ],
        })
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data?.content) {
        errors.push(data?.error || `Batch ${i / batchSize + 1}: Layanan AI tidak tersedia.`);
        continue;
      }

      const rawJson = String(data.content)
        .replace(/```json/gi, '')
        .replace(/```/g, '')
        .trim();
      const matchObj = rawJson.match(/\{[\s\S]*\}/);
      if (matchObj) {
        const parsed = JSON.parse(matchObj[0]);
        const keysObj = parsed?.keys || parsed;
        if (keysObj && typeof keysObj === 'object') {
          for (const [k, v] of Object.entries(keysObj)) {
            const qNum = parseInt(k, 10);
            const norm = normalizeAnswerKeySpec(String(v || ''));
            if (!Number.isNaN(qNum) && norm) {
              keyMap[qNum] = norm;
            }
          }
        }
      }
    } catch (err: any) {
      logger.warn('ExamDocumentParserService', 'AI key extraction batch error:', err);
      errors.push(`Batch ${i / batchSize + 1}: ${err?.message || 'Gagal menghubungi /api/ai'}`);
    }
  }

  return { keyMap, errors };
}
