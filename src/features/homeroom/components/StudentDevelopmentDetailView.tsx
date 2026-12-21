import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  HeartHandshake,
  X,
} from 'lucide-react';
import type { HomeroomStudentDevelopmentItem } from '../../../types/homeroom.types';
import { DEFAULT_GAME_PID_URL } from '../../../config/game-pid.config';
import {
  generateAutomaticEraporNote,
  type EraporNoteTone,
  type EraporSemester,
} from '../../../utils/homeroom-erapor-notes.utils';

export interface StudentDevelopmentDetailViewProps {
  student: HomeroomStudentDevelopmentItem | null;
  nawasenaUrl?: string;
  onClose: () => void;
  onOpenNawasenaPortal?: () => void;
  eraporNoteOverride?: string;
  eraporSemester?: EraporSemester;
  eraporTone?: EraporNoteTone;
  onCopyEraporNote?: (studentId: string) => void;
  onOpenEraporTab?: () => void;
}

export const StudentDevelopmentDetailView: React.FC<StudentDevelopmentDetailViewProps> = ({
  student,
  nawasenaUrl = DEFAULT_GAME_PID_URL,
  onClose,
  onOpenNawasenaPortal,
  eraporNoteOverride,
  eraporSemester = 'GANJIL',
  eraporTone = 'FORMAL',
  onCopyEraporNote,
  onOpenEraporTab,
}) => {
  const [copiedReport, setCopiedReport] = useState(false);
  const [copiedErapor, setCopiedErapor] = useState(false);

  if (!student) return null;

  const statusMeta =
    student.developmentStatus === 'BERPRESTASI'
      ? { label: 'Berprestasi', cls: 'bg-emerald-50 text-[#0D5C46] border-emerald-200' }
      : student.developmentStatus === 'PERLU_PENDAMPINGAN'
      ? { label: 'Perlu Dibantu Belajar', cls: 'bg-amber-50 text-amber-900 border-amber-300' }
      : { label: 'Perkembangan Baik', cls: 'bg-sky-50 text-sky-900 border-sky-200' };

  const parentSummaryText = (() => {
    if (student.remedialSubjectsCount > 0) {
      return `Ananda ${student.fullName} perlu pendampingan belajar pada ${student.remedialSubjectsCount} mata pelajaran yang masih di bawah batas tuntas.`;
    }
    if (student.developmentStatus === 'BERPRESTASI' && student.averageScore !== null) {
      return `Perkembangan Ananda ${student.fullName} sangat baik dengan rata-rata nilai ${student.averageScore} dan seluruh mata pelajaran sudah tuntas.`;
    }
    if (student.gradedSubjectsCount > 0) {
      return `Perkembangan belajar Ananda ${student.fullName} baik. Seluruh mata pelajaran yang dinilai sudah mencapai batas tuntas.`;
    }
    return `Catatan sikap Ananda ${student.fullName} terpantau dengan ${student.nawasenaPoints >= 0 ? `+${student.nawasenaPoints}` : student.nawasenaPoints} poin kebaikan.`;
  })();

  const remedialSubjects = student.subjectScores.filter((sc) => sc.finalScore < sc.kkm);

  const buildParentWhatsappReport = (): string => {
    const lines = [
      `*LAPORAN PERKEMBANGAN ANANDA*`,
      `Nama: ${student.fullName}`,
      `Kelas: ${student.className}`,
      `Status Umum: ${statusMeta.label}`,
      `Rata-rata Nilai: ${student.averageScore !== null ? student.averageScore.toFixed(1) : 'Belum ada nilai ujian'}`,
      `Ketuntasan Mapel: ${student.passedSubjectsCount} dari ${student.gradedSubjectsCount} mapel sudah tuntas`,
      `Poin Sikap Baik: ${student.nawasenaPoints >= 0 ? `+${student.nawasenaPoints}` : student.nawasenaPoints} poin`,
    ];

    if (remedialSubjects.length > 0) {
      lines.push(
        `Mapel perlu didampingi: ${remedialSubjects.map((s) => `${s.subject} (${s.finalScore}/${s.kkm})`).join(', ')}`,
      );
    }

    if (student.latestCounselingTopic) {
      lines.push(`Catatan Guru/BK: ${student.latestCounselingTopic}`);
    }

    lines.push(`Portal Siswa & Orang Tua: ${nawasenaUrl}`);
    return lines.join('\n');
  };

  const handleCopyParentReport = () => {
    const report = buildParentWhatsappReport();
    try {
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(report);
      } else {
        const ta = document.createElement('textarea');
        ta.value = report;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedReport(true);
      window.setTimeout(() => setCopiedReport(false), 2200);
    } catch {
      // Abaikan kegagalan clipboard
    }
  };

  const eraporNoteText =
    typeof eraporNoteOverride === 'string'
      ? eraporNoteOverride
      : generateAutomaticEraporNote(student, {
          semester: eraporSemester,
          tone: eraporTone,
          className: student.className,
        });

  const handleCopyErapor = () => {
    try {
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(eraporNoteText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = eraporNoteText;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      onCopyEraporNote?.(student.studentId);
      setCopiedErapor(true);
      window.setTimeout(() => setCopiedErapor(false), 2200);
    } catch {
      // Abaikan kegagalan clipboard
    }
  };

  return (
    <div
      className="fixed inset-0 z-70 flex flex-col bg-[#F8FAFC] w-full h-dvh overflow-hidden overflow-x-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-dev-detail-title"
    >
      <div className="w-full h-full bg-[#F8FAFC] flex flex-col overflow-hidden">
        {/* Sticky Header */}
        <header className="px-3.5 sm:px-6 py-3 bg-white border-b border-slate-200 shrink-0 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <div className="w-full max-w-4xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onClose}
                aria-label="Kembali"
                className="w-11 h-11 rounded-xl border border-slate-200 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h3
                  id="student-dev-detail-title"
                  className="text-base sm:text-lg font-extrabold text-slate-900 truncate"
                >
                  {student.fullName}
                </h3>
                <p className="text-xs text-slate-600 font-medium truncate">
                  Kelas {student.className} {student.nisn ? `• NISN ${student.nisn}` : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup detail murid"
              className="w-11 h-11 rounded-xl hidden md:flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 sm:px-6 py-4">
          <div className="w-full max-w-4xl mx-auto space-y-4">
          {/* Ringkasan Bahasa Orang Tua */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className={`px-3 py-1 rounded-lg border text-xs font-bold ${statusMeta.cls}`}>
                {statusMeta.label}
              </span>
              {student.syncedWithNawasena && (
                <span className="text-xs font-semibold text-[#0D5C46]">
                  Terhubung Portal Siswa
                </span>
              )}
            </div>

            <p className="text-sm text-slate-800 leading-relaxed font-medium">
              {parentSummaryText}
            </p>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-xs font-semibold text-slate-600">Rata-rata Nilai</p>
                <p className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">
                  {student.averageScore !== null ? student.averageScore.toFixed(1) : '-'}
                </p>
                <p className="text-xs text-slate-600 tabular-nums mt-0.5">
                  {student.passedSubjectsCount} dari {student.gradedSubjectsCount} mapel tuntas
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-xs font-semibold text-slate-600">Poin Sikap Baik</p>
                <p
                  className={`text-2xl font-extrabold tabular-nums mt-1 ${
                    student.nawasenaPoints >= 0 ? 'text-[#0D5C46]' : 'text-rose-700'
                  }`}
                >
                  {student.nawasenaPoints > 0 ? `+${student.nawasenaPoints}` : student.nawasenaPoints}
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  {student.remedialSubjectsCount > 0
                    ? `${student.remedialSubjectsCount} mapel perlu dibantu`
                    : 'Semua nilai aman'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopyParentReport}
              className="w-full min-h-12 px-4 rounded-xl border border-[#0D5C46] bg-emerald-50 hover:bg-emerald-100 text-[#0D5C46] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {copiedReport ? (
                <Check className="w-4 h-4 shrink-0" />
              ) : (
                <Copy className="w-4 h-4 shrink-0" />
              )}
              <span>
                {copiedReport
                  ? 'Laporan Tersalin — Siap Kirim WhatsApp'
                  : 'Salin Laporan untuk Orang Tua'}
              </span>
            </button>
          </div>

          {/* Catatan Wali Kelas Otomatis untuk E-Rapor */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#0D5C46]" />
                <span>Catatan Wali Kelas (E-Rapor)</span>
              </h4>
              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                {eraporNoteText.length} karakter
              </span>
            </div>

            <p className="text-sm text-slate-800 leading-relaxed bg-slate-50 border border-slate-200 rounded-xl p-3.5">
              {eraporNoteText}
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyErapor}
                className="flex-1 min-w-44 min-h-11 px-3.5 rounded-xl bg-[#0D5C46] hover:bg-[#094736] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                {copiedErapor ? (
                  <Check className="w-4 h-4 shrink-0" />
                ) : (
                  <Copy className="w-4 h-4 shrink-0" />
                )}
                <span>{copiedErapor ? 'Catatan Tersalin!' : 'Salin untuk E-Rapor'}</span>
              </button>
              {onOpenEraporTab && (
                <button
                  type="button"
                  onClick={onOpenEraporTab}
                  className="min-h-11 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer shrink-0"
                >
                  Ubah / Semua Siswa
                </button>
              )}
            </div>
          </div>

          {/* Rincian Nilai Mata Pelajaran */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#0D5C46]" />
                <span>Nilai Mata Pelajaran</span>
              </h4>
              <span className="text-xs text-slate-600 font-bold tabular-nums">
                {student.gradedSubjectsCount} mapel
              </span>
            </div>

            {student.subjectScores.length === 0 ? (
              <p className="text-sm text-slate-600 py-5 px-4 text-center bg-slate-50 rounded-xl border border-slate-200">
                Belum ada nilai ujian yang dimasukkan untuk murid ini.
              </p>
            ) : (
              <div className="space-y-2.5">
                {student.subjectScores.map((sc) => {
                  const isPassed = sc.finalScore >= sc.kkm;
                  return (
                    <div
                      key={sc.sessionId}
                      className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2.5 min-w-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-slate-900 truncate">{sc.subject}</p>
                        <p className="text-xs text-slate-600 mt-0.5 tabular-nums truncate">
                          {sc.examType} • Batas Tuntas {sc.kkm}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border ${
                            isPassed
                              ? 'bg-emerald-50 text-[#0D5C46] border-emerald-200'
                              : 'bg-amber-50 text-amber-900 border-amber-300'
                          }`}
                        >
                          {isPassed ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          )}
                          <span>{isPassed ? 'Tuntas' : 'Dibantu'}</span>
                        </span>
                        <span className="text-lg font-extrabold text-slate-900 tabular-nums w-10 text-right">
                          {sc.finalScore}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Catatan Poin Sikap */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3">
            <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-[#0D5C46]" />
              <span>Catatan Sikap &amp; Perilaku</span>
            </h4>
            {student.recentBehaviorLogs.length === 0 ? (
              <p className="text-sm text-slate-600 py-3.5 px-3.5 bg-slate-50 rounded-xl border border-slate-200">
                Belum ada catatan sikap khusus yang masuk.
              </p>
            ) : (
              <div className="space-y-2.5">
                {student.recentBehaviorLogs.map((log, idx) => (
                  <div
                    key={`${log.label}-${idx}`}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{log.label}</p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {log.source === 'NAWASENA' ? 'Portal Siswa' : 'Catatan Guru'}
                        {log.date ? ` • ${String(log.date).slice(0, 10)}` : ''}
                      </p>
                    </div>
                    <span
                      className={`text-sm font-extrabold tabular-nums px-2.5 py-1 rounded-lg shrink-0 ${
                        log.points >= 0
                          ? 'bg-emerald-50 text-[#0D5C46]'
                          : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {log.points >= 0 ? `+${log.points}` : log.points}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Catatan Bimbingan Konseling */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-2.5">
            <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <HeartHandshake className="w-4 h-4 text-[#0D5C46]" />
              <span>Catatan Pembinaan &amp; BK</span>
            </h4>
            {student.counselingCount === 0 ? (
              <p className="text-sm text-slate-600">
                Tidak ada catatan bimbingan konseling. Sikap anak terpantau aman.
              </p>
            ) : (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm space-y-1">
                <p className="font-bold text-slate-900">
                  Ada {student.counselingCount} catatan pembinaan
                </p>
                {student.latestCounselingTopic && (
                  <p className="text-slate-700 leading-relaxed">
                    Topik terbaru ({student.latestCounselingDate || '-'}):{' '}
                    {student.latestCounselingTopic}
                  </p>
                )}
              </div>
            )}
          </div>
          </div>
        </div>

        {/* Sticky Bottom Action Bar */}
        <footer className="px-3.5 sm:px-6 py-3 bg-white border-t border-slate-200 shrink-0 pb-[max(12px,env(safe-area-inset-bottom))]">
          <div className="w-full max-w-4xl mx-auto flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-12 px-5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold cursor-pointer transition-colors"
            >
              Tutup
            </button>
            {onOpenNawasenaPortal ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenNawasenaPortal();
                }}
                className="flex-1 min-h-12 px-4 rounded-xl bg-[#0D5C46] hover:bg-[#094736] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <span>Buka Portal Siswa</span>
                <ExternalLink className="w-4 h-4 shrink-0" />
              </button>
            ) : (
              <a
                href={nawasenaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-12 px-4 rounded-xl bg-[#0D5C46] hover:bg-[#094736] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <span>Buka Portal Siswa</span>
                <ExternalLink className="w-4 h-4 shrink-0" />
              </a>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
};