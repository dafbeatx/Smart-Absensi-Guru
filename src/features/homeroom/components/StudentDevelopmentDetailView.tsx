import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  HeartHandshake,
  Sparkles,
  X,
} from 'lucide-react';
import type { HomeroomStudentDevelopmentItem } from '../../../types/homeroom.types';
import { DEFAULT_GAME_PID_URL } from '../../../config/game-pid.config';

export interface StudentDevelopmentDetailViewProps {
  student: HomeroomStudentDevelopmentItem | null;
  nawasenaUrl?: string;
  onClose: () => void;
  onOpenNawasenaPortal?: () => void;
}

export const StudentDevelopmentDetailView: React.FC<StudentDevelopmentDetailViewProps> = ({
  student,
  nawasenaUrl = DEFAULT_GAME_PID_URL,
  onClose,
  onOpenNawasenaPortal,
}) => {
  if (!student) return null;

  const statusMeta =
    student.developmentStatus === 'BERPRESTASI'
      ? { label: 'Berprestasi', cls: 'bg-emerald-50 text-[#0D5C46] border-emerald-200' }
      : student.developmentStatus === 'PERLU_PENDAMPINGAN'
      ? { label: 'Perlu Pendampingan', cls: 'bg-amber-50 text-amber-900 border-amber-300' }
      : { label: 'Perkembangan Baik', cls: 'bg-sky-50 text-sky-900 border-sky-200' };

  return (
    <div
      className="fixed inset-0 z-70 flex items-center justify-center bg-slate-900/60 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-dev-detail-title"
    >
      <div className="w-full h-dvh md:h-auto md:max-h-[90dvh] md:max-w-2xl bg-white md:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Sticky Header */}
        <header className="h-14 sm:h-16 px-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 pt-[env(safe-area-inset-top)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Kembali"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h3 id="student-dev-detail-title" className="text-sm sm:text-base font-bold text-[#0F172A] truncate">
                {student.fullName}
              </h3>
              <p className="text-xs text-slate-500 font-medium truncate">
                Kelas {student.className} {student.nisn ? `• NISN ${student.nisn}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail murid"
            className="w-10 h-10 rounded-xl hidden sm:flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#F8FAFC]">
          {/* Summary Strip */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${statusMeta.cls}`}>
                {statusMeta.label}
              </span>
              {student.syncedWithNawasena && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-[#0D5C46]">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>Tersinkron Nawasena</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <p className="text-[11px] font-semibold text-slate-500">Rata-rata Nilai</p>
                <p className="text-xl font-bold text-[#0F172A] tabular-nums mt-0.5">
                  {student.averageScore !== null ? student.averageScore : '-'}
                </p>
                <p className="text-[11px] text-slate-500 tabular-nums">
                  {student.gradedSubjectsCount} mapel
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <p className="text-[11px] font-semibold text-slate-500">Poin Nawasena</p>
                <p
                  className={`text-xl font-bold tabular-nums mt-0.5 ${
                    student.nawasenaPoints >= 0 ? 'text-[#0D5C46]' : 'text-[#DC2626]'
                  }`}
                >
                  {student.nawasenaPoints > 0 ? `+${student.nawasenaPoints}` : student.nawasenaPoints}
                </p>
                <p className="text-[11px] text-slate-500">Karakter</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <p className="text-[11px] font-semibold text-slate-500">Remedial</p>
                <p
                  className={`text-xl font-bold tabular-nums mt-0.5 ${
                    student.remedialSubjectsCount > 0 ? 'text-amber-700' : 'text-[#0D5C46]'
                  }`}
                >
                  {student.remedialSubjectsCount}
                </p>
                <p className="text-[11px] text-slate-500">Di bawah KKM</p>
              </div>
            </div>

            {student.attentionReasons.length > 0 && (
              <p className="text-xs text-slate-600 font-medium">
                Catatan ringkas: {student.attentionReasons.join(' • ')}
              </p>
            )}
          </div>

          {/* Rincian Nilai Mata Pelajaran */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#0D5C46]" />
                <span>Perkembangan Nilai Mata Pelajaran</span>
              </h4>
              <span className="text-xs text-slate-500 font-semibold tabular-nums">
                {student.passedSubjectsCount}/{student.gradedSubjectsCount} Tuntas
              </span>
            </div>

            {student.subjectScores.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center bg-slate-50 rounded-xl border border-slate-200/70">
                Belum ada nilai ujian yang tercatat untuk murid ini di tahun ajaran aktif.
              </p>
            ) : (
              <div className="space-y-2">
                {student.subjectScores.map((sc) => {
                  const isPassed = sc.finalScore >= sc.kkm;
                  return (
                    <div
                      key={sc.sessionId}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-[#0F172A] truncate">
                          {sc.subject}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          {sc.examType} • KKM {sc.kkm}
                          {sc.mcqScore > 0 || sc.essayScore > 0
                            ? ` • PG ${sc.mcqScore} / Essay ${sc.essayScore}`
                            : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                            isPassed
                              ? 'bg-emerald-50 text-[#0D5C46] border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {isPassed ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <AlertTriangle className="w-3 h-3" />
                          )}
                          <span>{isPassed ? 'Tuntas' : 'Perlu Bimbingan'}</span>
                        </span>
                        <span className="text-base font-bold text-[#0F172A] tabular-nums w-9 text-right">
                          {sc.finalScore}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Catatan Poin Karakter Nawasena */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3">
            <h4 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
              <Award className="w-4 h-4 text-[#0D5C46]" />
              <span>Jejak Perilaku &amp; Poin Nawasena</span>
            </h4>
            {student.recentBehaviorLogs.length === 0 ? (
              <p className="text-xs text-slate-500 py-3 px-3 bg-slate-50 rounded-xl border border-slate-200/70">
                Belum ada riwayat log perilaku khusus tercatat untuk murid ini.
              </p>
            ) : (
              <div className="space-y-2">
                {student.recentBehaviorLogs.map((log, idx) => (
                  <div
                    key={`${log.label}-${idx}`}
                    className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#0F172A] truncate">{log.label}</p>
                      <p className="text-[11px] text-slate-500">
                        Sumber: {log.source === 'NAWASENA' ? 'Nawasena Siswa' : 'Smart Absensi'}
                        {log.date ? ` • ${String(log.date).slice(0, 10)}` : ''}
                      </p>
                    </div>
                    <span
                      className={`font-bold tabular-nums px-2 py-0.5 rounded-md ${
                        log.points >= 0
                          ? 'bg-emerald-50 text-[#0D5C46]'
                          : 'bg-rose-50 text-[#DC2626]'
                      }`}
                    >
                      {log.points >= 0 ? `+${log.points}` : log.points}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Catatan BK */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-2">
            <h4 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
              <HeartHandshake className="w-4 h-4 text-[#0D5C46]" />
              <span>Bimbingan Konseling (BK)</span>
            </h4>
            {student.counselingCount === 0 ? (
              <p className="text-xs text-slate-500">
                Tidak ada catatan bimbingan konseling untuk murid ini.
              </p>
            ) : (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs space-y-1">
                <p className="font-bold text-[#0F172A]">
                  {student.counselingCount} catatan konseling ({student.publicToNawasenaCount} terbuka di Nawasena)
                </p>
                {student.latestCounselingTopic && (
                  <p className="text-slate-600">
                    Topik terakhir ({student.latestCounselingDate || '-'}): {student.latestCounselingTopic}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Bottom Action Bar */}
        <footer className="px-4 py-3 bg-white border-t border-slate-200 flex items-center gap-2.5 shrink-0 pb-[max(12px,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold cursor-pointer transition-colors"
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
              <span>Buka di Portal Nawasena</span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </button>
          ) : (
            <a
              href={nawasenaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-h-12 px-4 rounded-xl bg-[#0D5C46] hover:bg-[#094736] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <span>Buka Portal Nawasena</span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </a>
          )}
        </footer>
      </div>
    </div>
  );
};