import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
} from 'lucide-react';
import type { HomeroomStudentDevelopmentItem } from '../../../types/homeroom.types';
import { GroqAIService } from '../../../services/groq-ai.service';
import {
  buildBulkEraporClipboardText,
  exportEraporNotesToExcel,
  generateAutomaticEraporNote,
  type EraporExamScope,
  type EraporNoteRowExport,
  type EraporNoteTone,
  type EraporSemester,
} from '../../../utils/homeroom-erapor-notes.utils';

export interface HomeroomEraporNotesTabProps {
  className: string;
  academicYear: string;
  teacherName: string;
  students: HomeroomStudentDevelopmentItem[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  examScope: EraporExamScope;
  onExamScopeChange: (scope: EraporExamScope) => void;
  semester: EraporSemester;
  onSemesterChange: (semester: EraporSemester) => void;
  tone: EraporNoteTone;
  onToneChange: (tone: EraporNoteTone) => void;
  noteOverrides: Record<string, string>;
  onUpdateOverride: (studentId: string, note: string) => void;
  onResetOverride: (studentId: string) => void;
  onResetAllOverrides: () => void;
  copiedIds: string[];
  onMarkCopied: (studentId: string) => void;
  onToggleCopied: (studentId: string) => void;
}

type CopyFilter = 'ALL' | 'UNCOPIED' | 'COPIED' | 'EDITED';

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    if (typeof document !== 'undefined') {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    }
    return false;
  } catch {
    return false;
  }
}

export const HomeroomEraporNotesTab: React.FC<HomeroomEraporNotesTabProps> = ({
  className,
  academicYear,
  teacherName,
  students,
  loading,
  error,
  onRetry,
  examScope,
  onExamScopeChange,
  semester,
  onSemesterChange,
  tone,
  onToneChange,
  noteOverrides,
  onUpdateOverride,
  onResetOverride,
  onResetAllOverrides,
  copiedIds,
  onMarkCopied,
  onToggleCopied,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [copyFilter, setCopyFilter] = useState<CopyFilter>('ALL');
  const [justCopiedId, setJustCopiedId] = useState<string | null>(null);
  const [bulkCopied, setBulkCopied] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [aiLoadingId, setAiLoadingId] = useState<string | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const copiedSet = useMemo(() => new Set(copiedIds), [copiedIds]);

  const noteEntries = useMemo<EraporNoteRowExport[]>(() => {
    return students.map((student) => {
      const custom = noteOverrides[student.studentId];
      const hasOverride = typeof custom === 'string';
      const note = hasOverride
        ? custom
        : generateAutomaticEraporNote(student, {
            semester,
            tone,
            className,
            academicYear,
          });
      return {
        student,
        note,
        isEdited: hasOverride,
      };
    });
  }, [students, noteOverrides, semester, tone, className, academicYear]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return noteEntries.filter((entry) => {
      const isCopied = copiedSet.has(entry.student.studentId);
      if (copyFilter === 'COPIED' && !isCopied) return false;
      if (copyFilter === 'UNCOPIED' && isCopied) return false;
      if (copyFilter === 'EDITED' && !entry.isEdited) return false;
      if (!q) return true;
      return (
        entry.student.fullName.toLowerCase().includes(q) ||
        (entry.student.nisn || '').toLowerCase().includes(q) ||
        entry.note.toLowerCase().includes(q)
      );
    });
  }, [noteEntries, copyFilter, searchQuery, copiedSet]);

  const stats = useMemo(() => {
    const total = noteEntries.length;
    const copiedCount = noteEntries.filter((e) => copiedSet.has(e.student.studentId)).length;
    const editedCount = noteEntries.filter((e) => e.isEdited).length;
    return { total, copiedCount, editedCount };
  }, [noteEntries, copiedSet]);

  const handleCopySingle = async (studentId: string, note: string) => {
    const ok = await copyTextToClipboard(note);
    if (ok) {
      onMarkCopied(studentId);
      setJustCopiedId(studentId);
      window.setTimeout(() => {
        setJustCopiedId((prev) => (prev === studentId ? null : prev));
      }, 2000);
    }
  };

  const handleCopyAll = async () => {
    if (filteredEntries.length === 0) return;
    const payload = buildBulkEraporClipboardText(filteredEntries, {
      className,
      academicYear,
      semester,
      teacherName,
    });
    const ok = await copyTextToClipboard(payload);
    if (ok) {
      setBulkCopied(true);
      window.setTimeout(() => setBulkCopied(false), 2200);
    }
  };

  const handleExportExcel = () => {
    if (noteEntries.length === 0) return;
    const filename = exportEraporNotesToExcel(noteEntries, {
      className,
      academicYear,
      semester,
      teacherName,
    });
    setExportNotice(`File ${filename} berhasil diunduh.`);
    window.setTimeout(() => setExportNotice(null), 3500);
  };

  const handlePolishWithAI = async (entry: EraporNoteRowExport) => {
    if (aiLoadingId) return;
    setAiLoadingId(entry.student.studentId);
    try {
      const result = await GroqAIService.generateHomeroomEraporNote({
        student: entry.student,
        semester,
        tone,
        className,
        academicYear,
        currentDraft: entry.note,
      });
      onUpdateOverride(entry.student.studentId, result.note);
    } finally {
      setAiLoadingId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="bg-white rounded-2xl border border-slate-200 p-4 animate-pulse space-y-3"
          >
            <div className="h-4 w-1/2 bg-slate-200 rounded" />
            <div className="h-20 bg-slate-100 rounded-xl" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-6 text-center space-y-3">
        <AlertTriangle className="w-8 h-8 text-rose-600 mx-auto" />
        <p className="text-sm font-semibold text-rose-800">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 min-h-12 px-5 py-2.5 rounded-xl bg-[#0D5C46] text-white text-sm font-bold cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Muat Ulang Data</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Ringkasan Progres Pengisian E-Rapor */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 space-y-3">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-extrabold text-slate-900">
              Catatan Wali Kelas E-Rapor
            </h3>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              Otomatis disusun dari nilai ujian, ketuntasan mapel, dan poin sikap siswa Kelas{' '}
              {className}.
            </p>
          </div>
          <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-50 text-[#0D5C46] border border-emerald-200 tabular-nums shrink-0">
            {stats.copiedCount}/{stats.total} Disalin
          </span>
        </div>

        {/* Pengaturan Semester, Gaya Bahasa, Sumber Nilai */}
        <div className="space-y-2.5 pt-1 border-t border-slate-100">
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'GANJIL', label: 'Semester Ganjil' },
                { id: 'GENAP', label: 'Semester Genap' },
              ] as { id: EraporSemester; label: string }[]
            ).map((sem) => (
              <button
                key={sem.id}
                type="button"
                onClick={() => onSemesterChange(sem.id)}
                className={`min-h-11 px-2.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                  semester === sem.id
                    ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {sem.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'FORMAL', label: 'Formal Rapor' },
                  { id: 'MOTIVASI', label: 'Motivasi' },
                  { id: 'RINGKAS', label: 'Ringkas' },
                ] as { id: EraporNoteTone; label: string }[]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onToneChange(t.id)}
                  className={`min-h-11 px-1.5 rounded-xl text-[11px] sm:text-xs font-bold leading-tight text-center border cursor-pointer transition-colors ${
                    tone === t.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'ALL', label: 'Semua Nilai' },
                  { id: 'ASAS', label: 'Nilai ASAS' },
                  { id: 'ASTS', label: 'Nilai ASTS' },
                ] as { id: EraporExamScope; label: string }[]
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onExamScopeChange(mode.id)}
                  className={`min-h-11 px-1.5 rounded-xl text-[11px] sm:text-xs font-bold leading-tight text-center border cursor-pointer transition-colors ${
                    examScope === mode.id
                      ? 'bg-emerald-50 text-[#0D5C46] border-[#0D5C46]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Tombol Ekspor & Salin Massal */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => void handleCopyAll()}
            disabled={filteredEntries.length === 0}
            className="min-h-11 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-bold text-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {bulkCopied ? (
              <Check className="w-4 h-4 text-[#0D5C46] shrink-0" />
            ) : (
              <Copy className="w-4 h-4 shrink-0" />
            )}
            <span>{bulkCopied ? 'Semua Tersalin' : 'Salin Semua'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            disabled={noteEntries.length === 0}
            className="min-h-11 px-3 rounded-xl bg-[#0D5C46] hover:bg-[#094736] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>Unduh Excel</span>
          </button>
        </div>

        {exportNotice && (
          <p className="text-xs font-semibold text-[#0D5C46] bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
            {exportNotice}
          </p>
        )}

        {stats.editedCount > 0 && (
          <div className="pt-1">
            {!confirmResetAll ? (
              <button
                type="button"
                onClick={() => setConfirmResetAll(true)}
                className="w-full min-h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Kembalikan {stats.editedCount} Catatan Diedit ke Otomatis</span>
              </button>
            ) : (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2">
                <p className="text-xs font-semibold text-amber-900">
                  Reset semua editan manual dan gunakan catatan otomatis terbaru?
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmResetAll(false)}
                    className="min-h-10 px-3 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetAllOverrides();
                      setConfirmResetAll(false);
                    }}
                    className="min-h-10 px-3 rounded-lg bg-amber-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Ya, Reset Semua
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Cari & Filter Progres */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Cari nama murid kelas ${className}...`}
            className="w-full min-h-12 pl-10 pr-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]/30 text-base text-slate-900"
          />
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {(
            [
              { id: 'ALL', label: 'Semua' },
              { id: 'UNCOPIED', label: 'Belum' },
              { id: 'COPIED', label: 'Disalin' },
              { id: 'EDITED', label: 'Diedit' },
            ] as { id: CopyFilter; label: string }[]
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setCopyFilter(f.id)}
              className={`min-h-10 px-1 rounded-xl text-[11px] sm:text-xs font-bold border cursor-pointer transition-colors ${
                copyFilter === f.id
                  ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Daftar Catatan Per Siswa */}
      {filteredEntries.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
          <FileText className="w-9 h-9 text-slate-300 mx-auto" />
          <p className="text-base font-bold text-slate-800">Tidak ada catatan yang cocok</p>
          <p className="text-sm text-slate-600">
            Ubah kata kunci pencarian atau pilih filter status lainnya.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {filteredEntries.map((entry) => {
            const { student, note, isEdited } = entry;
            const isCopied = copiedSet.has(student.studentId);
            const isJustCopied = justCopiedId === student.studentId;
            const isPolishing = aiLoadingId === student.studentId;
            const charCount = note.length;

            return (
              <div
                key={student.studentId}
                className={`bg-white rounded-2xl border p-3.5 sm:p-4 space-y-3 transition-colors min-w-0 flex flex-col justify-between ${
                  isCopied ? 'border-emerald-300 bg-emerald-50/20' : 'border-slate-200'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="text-base font-extrabold text-slate-900 leading-snug wrap-break-word">
                        {student.fullName}
                      </h4>
                      <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                        Rata-rata:{' '}
                        <strong className="text-slate-900">
                          {student.averageScore !== null ? student.averageScore.toFixed(1) : '-'}
                        </strong>{' '}
                        • Tuntas {student.passedSubjectsCount}/{student.gradedSubjectsCount} • Sikap{' '}
                        <strong className="text-slate-900">
                          {student.nawasenaPoints >= 0
                            ? `+${student.nawasenaPoints}`
                            : student.nawasenaPoints}
                        </strong>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleCopied(student.studentId)}
                      title="Tandai sudah dimasukkan ke e-Rapor"
                      className={`min-h-10 px-2.5 py-1 rounded-lg text-xs font-bold border inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                        isCopied
                          ? 'bg-emerald-50 text-[#0D5C46] border-emerald-200'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{isCopied ? 'Sudah' : 'Tandai'}</span>
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <textarea
                      rows={4}
                      value={note}
                      onChange={(e) => onUpdateOverride(student.studentId, e.target.value)}
                      aria-label={`Catatan e-Rapor untuk ${student.fullName}`}
                      className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]/30 text-base sm:text-sm text-slate-900 leading-relaxed resize-y"
                    />

                    <div className="flex items-center justify-between text-xs">
                      <span
                        className={`font-semibold ${
                          isEdited ? 'text-sky-700' : 'text-slate-500'
                        }`}
                      >
                        {isEdited ? 'Diedit manual' : 'Dibuat otomatis'}
                      </span>
                      <span
                        className={`tabular-nums font-semibold ${
                          charCount > 400 ? 'text-amber-700' : 'text-slate-500'
                        }`}
                      >
                        {charCount} karakter
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopySingle(student.studentId, note)}
                    className={`flex-1 min-w-36 min-h-11 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      isJustCopied
                        ? 'bg-emerald-700 text-white'
                        : 'bg-[#0D5C46] hover:bg-[#094736] text-white'
                    }`}
                  >
                    {isJustCopied ? (
                      <Check className="w-4 h-4 shrink-0" />
                    ) : (
                      <Copy className="w-4 h-4 shrink-0" />
                    )}
                    <span>{isJustCopied ? 'Tersalin!' : 'Salin E-Rapor'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handlePolishWithAI(entry)}
                    disabled={Boolean(aiLoadingId)}
                    className="min-h-11 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-bold text-slate-800 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Sparkles
                      className={`w-4 h-4 text-[#0D5C46] ${isPolishing ? 'animate-spin' : ''}`}
                    />
                    <span>{isPolishing ? 'Menyusun...' : 'Variasi AI'}</span>
                  </button>

                  {isEdited && (
                    <button
                      type="button"
                      onClick={() => onResetOverride(student.studentId)}
                      aria-label={`Kembalikan catatan otomatis ${student.fullName}`}
                      title="Kembalikan catatan otomatis"
                      className="min-h-11 w-11 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 inline-flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
