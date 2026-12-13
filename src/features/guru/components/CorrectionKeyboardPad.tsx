import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Delete,
  Keyboard,
  CornerDownLeft,
} from 'lucide-react';
import { isAnswerKeyMatch } from '../../../utils/scoring.utils';

export interface CorrectionKeyboardPadProps {
  variant: 'desktop' | 'mobile';
  questionNumber: number;
  totalQuestions: number;
  currentAnswer?: string;
  correctKey?: string;
  availableOptions: string[];
  isExpanded: boolean;
  onToggleExpanded: () => void;
  onSelectOption: (opt: string) => void;
  onBackspace: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSaveShortcut?: () => void;
  canSaveShortcut?: boolean;
  flashKey?: string | null;
  disabled?: boolean;
}

export const CorrectionKeyboardPad: React.FC<CorrectionKeyboardPadProps> = ({
  variant,
  questionNumber,
  totalQuestions,
  currentAnswer,
  correctKey = '',
  availableOptions,
  isExpanded,
  onToggleExpanded,
  onSelectOption,
  onBackspace,
  onPrev,
  onNext,
  onSaveShortcut,
  canSaveShortcut = false,
  flashKey = null,
  disabled = false,
}) => {
  if (totalQuestions <= 0) return null;

  const isBonus = correctKey.trim() === '*';
  const hasAnswer = Boolean(currentAnswer);
  const isCorrect = isBonus || (hasAnswer && isAnswerKeyMatch(currentAnswer, correctKey));

  const statusPill = isBonus ? (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
      Bonus
    </span>
  ) : !hasAnswer ? (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
      Kosong
    </span>
  ) : isCorrect ? (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
      {currentAnswer} · Benar
    </span>
  ) : (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-50 text-rose-700 border border-rose-200">
      {currentAnswer} · Salah
    </span>
  );

  if (variant === 'mobile') {
    if (!isExpanded) {
      return (
        <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onToggleExpanded}
            className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer py-1"
          >
            <Keyboard className="w-4 h-4 text-teal-700 shrink-0" />
            <span className="tabular-nums">
              Papan Ketik Soal #{questionNumber}/{totalQuestions}
            </span>
            {statusPill}
          </button>
          <button
            type="button"
            onClick={onToggleExpanded}
            aria-label="Buka papan keyboard A B C D"
            className="px-2.5 py-1 rounded-lg bg-teal-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
          >
            <span>Buka A–D</span>
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
        </div>
      );
    }

    return (
      <div className="px-3 pt-2 pb-2.5 bg-slate-50 border-b border-slate-200 space-y-2">
        {/* Status & Mini Navigation Bar */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              disabled={disabled || questionNumber <= 1}
              onClick={onPrev}
              aria-label="Soal sebelumnya"
              className="w-8 h-8 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer active:scale-95"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="px-2 py-0.5 rounded-lg bg-[#023246] text-white text-[11px] font-black tabular-nums shrink-0">
                No. {questionNumber}/{totalQuestions}
              </span>
              <span className="text-[11px] font-semibold text-slate-600 shrink-0">
                Kunci: <strong className="text-slate-900">{isBonus ? '*' : correctKey || '-'}</strong>
              </span>
              {statusPill}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={disabled}
              onClick={onBackspace}
              aria-label="Hapus atau mundur"
              title="Hapus jawaban (Backspace)"
              className="h-8 px-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer active:scale-95"
            >
              <Delete className="w-3.5 h-3.5" />
              <span>Hapus</span>
            </button>
            <button
              type="button"
              disabled={disabled || questionNumber >= totalQuestions}
              onClick={onNext}
              aria-label="Soal berikutnya"
              className="w-8 h-8 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 flex items-center justify-center cursor-pointer active:scale-95"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleExpanded}
              aria-label="Sembunyikan papan keyboard"
              className="w-8 h-8 rounded-lg bg-white border border-slate-200 text-slate-500 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Ergonomic Thumb Keycaps A - B - C - D */}
        <div className="grid grid-cols-4 gap-2">
          {availableOptions.map((opt) => {
            const isSelected = currentAnswer === opt;
            const isOptMatch = isBonus || isAnswerKeyMatch(opt, correctKey);
            const isFlashing = flashKey === opt;

            return (
              <button
                key={opt}
                type="button"
                disabled={disabled}
                onClick={() => onSelectOption(opt)}
                aria-label={`Pilih jawaban ${opt} untuk soal nomor ${questionNumber}`}
                className={`h-12 rounded-xl font-black text-lg transition-all flex items-center justify-center border border-b-[3px] cursor-pointer active:translate-y-0.5 active:border-b disabled:opacity-50 ${
                  isSelected
                    ? isOptMatch
                      ? 'bg-emerald-600 text-white border-emerald-800 shadow-xs'
                      : 'bg-rose-600 text-white border-rose-800 shadow-xs'
                    : isFlashing
                    ? 'bg-teal-600 text-white border-teal-800'
                    : isOptMatch && (correctKey.includes('/') || correctKey.includes('*'))
                    ? 'bg-teal-50 text-teal-900 border-teal-300 hover:bg-teal-100'
                    : 'bg-white text-slate-900 border-slate-300 hover:bg-slate-100 shadow-2xs'
                }`}
              >
                {opt}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // DESKTOP KEYCAP DOCK
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/95 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0">
            <Keyboard className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-extrabold text-slate-900">
                Papan Keyboard Koreksi Cepat
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[#023246] text-white text-[10px] font-black tabular-nums">
                Soal No. {questionNumber} / {totalQuestions}
              </span>
              <span className="text-[11px] font-semibold text-slate-600">
                Kunci: <strong className="text-slate-900">{isBonus ? 'Bonus (*)' : correctKey || '-'}</strong>
              </span>
              {statusPill}
            </div>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Tekan tombol keyboard <strong className="text-slate-700">A / B / C / D</strong> untuk isi &amp; lanjut otomatis,{' '}
              <strong className="text-slate-700">Backspace</strong> untuk hapus/mundur,{' '}
              <strong className="text-slate-700">← / →</strong> untuk pindah soal,{' '}
              <strong className="text-slate-700">Enter</strong> untuk simpan.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleExpanded}
          className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 flex items-center gap-1 cursor-pointer shrink-0"
        >
          <span>{isExpanded ? 'Sembunyikan' : 'Tampilkan Keyboard'}</span>
          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {isExpanded && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-0.5">
          {/* Keycaps A, B, C, D */}
          <div className="grid grid-cols-4 gap-2 flex-1">
            {availableOptions.map((opt) => {
              const isSelected = currentAnswer === opt;
              const isOptMatch = isBonus || isAnswerKeyMatch(opt, correctKey);
              const isFlashing = flashKey === opt;

              return (
                <button
                  key={opt}
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelectOption(opt)}
                  aria-label={`Pilih jawaban ${opt} untuk soal nomor ${questionNumber}`}
                  className={`relative h-12 rounded-xl font-black text-base transition-all flex items-center justify-center border border-b-[3px] cursor-pointer active:translate-y-0.5 active:border-b disabled:opacity-50 ${
                    isSelected
                      ? isOptMatch
                        ? 'bg-emerald-600 text-white border-emerald-800 shadow-xs'
                        : 'bg-rose-600 text-white border-rose-800 shadow-xs'
                      : isFlashing
                      ? 'bg-teal-600 text-white border-teal-800 scale-[0.98]'
                      : isOptMatch && (correctKey.includes('/') || correctKey.includes('*'))
                      ? 'bg-teal-50 text-teal-900 border-teal-300 hover:bg-teal-100'
                      : 'bg-white text-slate-900 border-slate-300 hover:bg-slate-100 shadow-2xs'
                  }`}
                >
                  <span>{opt}</span>
                  <span
                    className={`absolute top-1 right-1.5 text-[9px] font-bold ${
                      isSelected || isFlashing ? 'text-white/80' : 'text-slate-400'
                    }`}
                  >
                    {opt}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Navigation & Backspace Cluster */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={disabled || questionNumber <= 1}
              onClick={onPrev}
              title="Soal sebelumnya (Panah Kiri)"
              className="h-12 px-3 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-40 border border-slate-300 border-b-[3px] active:translate-y-0.5 active:border-b text-xs font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Mundur</span>
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={onBackspace}
              title="Hapus jawaban aktif atau mundur 1 nomor (Backspace)"
              className="h-12 px-3 rounded-xl bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 disabled:opacity-40 border border-slate-300 border-b-[3px] active:translate-y-0.5 active:border-b text-xs font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
            >
              <Delete className="w-4 h-4" />
              <span>Hapus</span>
            </button>
            <button
              type="button"
              disabled={disabled || questionNumber >= totalQuestions}
              onClick={onNext}
              title="Lewati ke soal berikutnya (Panah Kanan / Spasi)"
              className="h-12 px-3 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-40 border border-slate-300 border-b-[3px] active:translate-y-0.5 active:border-b text-xs font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
            >
              <span>Lanjut</span>
              <ChevronRight className="w-4 h-4" />
            </button>
            {onSaveShortcut && (
              <button
                type="button"
                disabled={disabled || !canSaveShortcut}
                onClick={onSaveShortcut}
                title="Simpan nilai siswa aktif (Enter)"
                className="h-12 px-3 rounded-xl bg-[#0D5C46] hover:bg-[#094333] disabled:opacity-40 text-white border border-[#073327] border-b-[3px] active:translate-y-0.5 active:border-b text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <CornerDownLeft className="w-3.5 h-3.5" />
                <span>Simpan</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
