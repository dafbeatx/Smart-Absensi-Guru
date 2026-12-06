import React, { useRef, useState } from 'react';
import {
  Upload,
  FileText,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  RefreshCw,
  X,
  BookOpen,
} from 'lucide-react';
import {
  parseExamDocumentFile,
  solveMcqKeysWithAi,
  type ParsedExamDocumentResult,
  type ParsedKeySection,
} from '../../../services/exam-document-parser.service';

interface ExamDocumentUploadBoxProps {
  subjectHint?: string;
  onApplyParsedDocument: (
    result: ParsedExamDocumentResult,
    overrideKeyString?: string,
    overrideCount?: number
  ) => void;
  compact?: boolean;
}

export const ExamDocumentUploadBox: React.FC<ExamDocumentUploadBoxProps> = ({
  subjectHint,
  onApplyParsedDocument,
  compact = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isAiSolving, setIsAiSolving] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [parsedResult, setParsedResult] = useState<ParsedExamDocumentResult | null>(null);
  const [selectedSectionIndex, setSelectedSectionIndex] = useState<number>(0);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setIsParsing(true);
    setErrorText(null);
    setSelectedSectionIndex(0);

    try {
      const result = await parseExamDocumentFile(file);
      setParsedResult(result);
      onApplyParsedDocument(result);
    } catch (err: any) {
      setParsedResult(null);
      setErrorText(err?.message || 'Gagal membaca file soal.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleSelectSection = (idx: number) => {
    if (!parsedResult || !parsedResult.keySections[idx]) return;
    setSelectedSectionIndex(idx);
    const sec: ParsedKeySection = parsedResult.keySections[idx];
    const formatted = Array.from({ length: sec.maxQuestionNumber }, (_, i) => i + 1)
      .filter((n) => Boolean(sec.keysMap[n]))
      .map((n) => `${n}.${sec.keysMap[n]}`)
      .join(' ');
    const patched: ParsedExamDocumentResult = {
      ...parsedResult,
      suggestedClass: sec.classHint || parsedResult.suggestedClass,
      rawKeyMap: sec.keysMap,
      keyGaps: sec.gaps,
      anomalies: sec.anomalies,
      formattedKeyString: formatted,
      detectedMcqCount: sec.maxQuestionNumber,
    };
    setParsedResult(patched);
    onApplyParsedDocument(patched, formatted, sec.maxQuestionNumber);
  };

  const handleAiSolveMissingKeys = async () => {
    if (!parsedResult || parsedResult.mcqQuestions.length === 0) return;
    setIsAiSolving(true);
    setErrorText(null);
    try {
      const targetNums = parsedResult.keyGaps.length > 0 ? parsedResult.keyGaps : undefined;
      const aiRes = await solveMcqKeysWithAi(
        parsedResult.mcqQuestions,
        parsedResult.suggestedSubject || subjectHint || 'Umum',
        targetNums
      );

      const mergedMap: Record<number, string> = {
        ...parsedResult.rawKeyMap,
        ...aiRes.keyMap,
      };
      const maxNum = Math.max(
        parsedResult.detectedMcqCount,
        ...Object.keys(mergedMap).map(Number),
        0
      );
      const nextGaps: number[] = [];
      for (let q = 1; q <= maxNum; q++) {
        if (!mergedMap[q]) nextGaps.push(q);
      }
      const nextFormatted = Array.from({ length: maxNum }, (_, i) => i + 1)
        .filter((n) => Boolean(mergedMap[n]))
        .map((n) => `${n}.${mergedMap[n]}`)
        .join(' ');

      const updated: ParsedExamDocumentResult = {
        ...parsedResult,
        rawKeyMap: mergedMap,
        keyGaps: nextGaps,
        formattedKeyString: nextFormatted,
        status: nextGaps.length === 0 && maxNum > 0 ? 'COMPLETE' : parsedResult.status,
        warnings:
          aiRes.errors.length > 0
            ? [...parsedResult.warnings, ...aiRes.errors]
            : [
                ...parsedResult.warnings.filter((w) => !w.includes('Kunci Jawaban belum tertulis')),
                'Draf kunci PG dilengkapi oleh AI (/api/ai) — mohon periksa kembali sebelum menyimpan.',
              ],
      };
      setParsedResult(updated);
      onApplyParsedDocument(updated, nextFormatted, maxNum);
    } catch (err: any) {
      setErrorText(err?.message || 'Gagal menganalisis soal dengan AI.');
    } finally {
      setIsAiSolving(false);
    }
  };

  const triggerPicker = () => {
    fileInputRef.current?.click();
  };

  const clearUploaded = () => {
    setParsedResult(null);
    setErrorText(null);
  };

  return (
    <div className="rounded-xl border border-slate-300 bg-slate-50/70 p-3.5 space-y-3">
      <input
        ref={fileInputRef}
        type="file"
        accept=".docx,.pdf,.xlsx,.xls,.txt,.csv,.doc"
        onChange={handleFileChange}
        className="hidden"
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#023246] text-white flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-bold text-slate-900">
              {compact ? 'Muat Kunci dari File Soal' : 'Upload File Soal / Kisi-Kisi (.docx, .pdf, .xlsx)'}
            </h4>
            <p className="text-[11px] text-slate-600 leading-snug mt-0.5">
              Meski file memuat naskah soal PG penuh, sistem otomatis membaca kunci PG serta memisahkan bobot &amp; butir Essay.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={triggerPicker}
          disabled={isParsing || isAiSolving}
          className="h-11 px-4 rounded-xl bg-[#023246] hover:bg-[#034560] disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 shrink-0 transition-colors cursor-pointer"
        >
          {isParsing ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : (
            <Upload className="w-4 h-4" />
          )}
          <span>{isParsing ? 'Membaca File...' : parsedResult ? 'Ganti File' : 'Pilih File Soal'}</span>
        </button>
      </div>

      {/* Error State with recovery action */}
      {errorText && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-start justify-between gap-2 text-xs text-rose-900">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{errorText}</span>
          </div>
          <button
            type="button"
            onClick={clearUploaded}
            className="text-rose-700 hover:text-rose-900 p-1"
            aria-label="Tutup pesan error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Parsed Result Summary & States */}
      {parsedResult && (
        <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {parsedResult.status === 'COMPLETE' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : parsedResult.status === 'ESSAY_ONLY' ? (
                <BookOpen className="w-4 h-4 text-teal-700 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              )}
              <span className="font-bold text-slate-900 truncate">{parsedResult.fileName}</span>
            </div>
            <button
              type="button"
              onClick={clearUploaded}
              className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 px-2 py-1 rounded hover:bg-slate-100 shrink-0"
            >
              Reset
            </button>
          </div>

          {/* Metrics Badges */}
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 font-semibold border border-slate-200">
              Format:{' '}
              {parsedResult.suggestedFormat === 'ESSAY_ONLY'
                ? 'Khusus Essay (0 PG)'
                : parsedResult.suggestedFormat === 'PG_AND_ESSAY'
                ? `PG (${parsedResult.pgWeightPercent}%) + Essay (${parsedResult.essayWeightPercent}%)`
                : 'PG Saja (100%)'}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 font-bold border border-teal-200">
              Kunci PG: {Object.keys(parsedResult.rawKeyMap).length}
              {parsedResult.detectedMcqCount > Object.keys(parsedResult.rawKeyMap).length
                ? ` / ${parsedResult.detectedMcqCount}`
                : ''}{' '}
              Butir
            </span>
            {parsedResult.detectedEssayCount > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 font-bold border border-indigo-200">
                Essay: {parsedResult.detectedEssayCount} Soal (Maks {parsedResult.essayMaxScore} Poin)
              </span>
            )}
          </div>

          {/* Multi-Section Selector (e.g. IPA / Hadits combined file) */}
          {parsedResult.keySections.length > 1 && (
            <div className="pt-1 space-y-1.5">
              <span className="text-[11px] font-bold text-slate-700 block">
                File memuat beberapa tabel kelas/paket kunci. Pilih salah satu:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {parsedResult.keySections.map((sec, idx) => (
                  <button
                    key={`${sec.label}_${idx}`}
                    type="button"
                    onClick={() => handleSelectSection(idx)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                      selectedSectionIndex === idx
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {sec.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Essay-Only Clear Notice */}
          {parsedResult.status === 'ESSAY_ONLY' && (
            <div className="p-2.5 rounded-lg bg-teal-50 border border-teal-200 text-[11px] text-teal-900 leading-relaxed">
              Terdeteksi ujian <strong>Khusus Essay (0 PG)</strong> sebanyak{' '}
              <strong>{parsedResult.detectedEssayCount} butir soal</strong>. Penilaian akan memakai skor per butir/rubrik Essay (100% Essay) tanpa kunci PG.
            </div>
          )}

          {/* Warnings & Anomalies */}
          {(parsedResult.warnings.length > 0 || parsedResult.anomalies.length > 0) && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 space-y-1 text-[11px] text-amber-900">
              {parsedResult.warnings.map((w, idx) => (
                <p key={`w_${idx}`}>• {w}</p>
              ))}
              {parsedResult.anomalies.length > 0 && (
                <p>
                  • Terdeteksi kunci khusus/bonus:{' '}
                  <strong>
                    {parsedResult.anomalies.map((a) => `#${a.number} (${a.normalized})`).join(', ')}
                  </strong>
                  . Sistem mendukung penilaian multi-kunci &amp; bonus.
                </p>
              )}
            </div>
          )}

          {/* AI Solver Recovery CTA when PG questions exist without complete keys */}
          {parsedResult.mcqQuestions.length > 0 &&
            (parsedResult.status === 'MISSING_KEYS_WITH_PG' || parsedResult.keyGaps.length > 0) && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-slate-600">
                  {parsedResult.keyGaps.length > 0
                    ? `Lengkapi ${parsedResult.keyGaps.length} nomor yang belum terisi dari naskah soal:`
                    : `Bantu buatkan draf kunci dari ${parsedResult.mcqQuestions.length} soal PG:`}
                </span>
                <button
                  type="button"
                  onClick={handleAiSolveMissingKeys}
                  disabled={isAiSolving}
                  className="h-10 px-3.5 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {isAiSolving ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>{isAiSolving ? 'Menganalisis Soal...' : 'Deteksi Kunci Cerdas AI'}</span>
                </button>
              </div>
            )}
        </div>
      )}
    </div>
  );
};
