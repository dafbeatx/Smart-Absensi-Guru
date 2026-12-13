import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Delete,
  Keyboard,
  CornerDownLeft,
  FileText,
  ListChecks,
} from 'lucide-react';
import { isAnswerKeyMatch } from '../../../utils/scoring.utils';
import { computeEssayKeypadScores, type KeyboardPadMode } from '../../../utils/exam-keyboard.utils';

export interface CorrectionKeyboardPadProps {
  variant: 'desktop' | 'mobile';
  padMode?: KeyboardPadMode;
  onSwitchMode?: (mode: KeyboardPadMode) => void;
  hasPg?: boolean;
  hasEssay?: boolean;
  // PG props
  questionNumber: number;
  totalQuestions: number;
  filledPgCount?: number;
  currentAnswer?: string;
  correctKey?: string;
  availableOptions: string[];
  onSelectOption: (opt: string) => void;
  onBackspace: () => void;
  onPrev: () => void;
  onNext: () => void;
  // Essay props
  essayNumber?: number;
  essayCount?: number;
  currentEssayScore?: number;
  maxEssayPerItem?: number;
  totalEssayRaw?: number;
  maxEssayTotal?: number;
  essayRubricHint?: string;
  onSelectEssayScore?: (score: number) => void;
  onEssayBackspace?: () => void;
  onEssayPrev?: () => void;
  onEssayNext?: () => void;
  // Shared props
  isExpanded: boolean;
  onToggleExpanded: () => void;
  onSaveShortcut?: () => void;
  canSaveShortcut?: boolean;
  flashKey?: string | null;
  disabled?: boolean;
}

export const CorrectionKeyboardPad: React.FC<CorrectionKeyboardPadProps> = ({
  variant,
  padMode = 'PG',
  onSwitchMode,
  hasPg = true,
  hasEssay = false,
  questionNumber,
  totalQuestions,
  filledPgCount = 0,
  currentAnswer,
  correctKey = '',
  availableOptions,
  onSelectOption,
  onBackspace,
  onPrev,
  onNext,
  essayNumber = 1,
  essayCount = 0,
  currentEssayScore = 0,
  maxEssayPerItem = 4,
  totalEssayRaw = 0,
  maxEssayTotal = 20,
  essayRubricHint = '',
  onSelectEssayScore,
  onEssayBackspace,
  onEssayPrev,
  onEssayNext,
  isExpanded,
  onToggleExpanded,
  onSaveShortcut,
  canSaveShortcut = false,
  flashKey = null,
  disabled = false,
}) => {
  const effectiveMode: KeyboardPadMode =
    padMode === 'ESSAY' && hasEssay ? 'ESSAY' : hasPg ? 'PG' : hasEssay ? 'ESSAY' : 'PG';

  if (effectiveMode === 'PG' && totalQuestions <= 0 && !hasEssay) return null;
  if (effectiveMode === 'ESSAY' && essayCount <= 0) return null;

  const isBonus = correctKey.trim() === '*';
  const hasAnswer = Boolean(currentAnswer);
  const isCorrect = isBonus || (hasAnswer && isAnswerKeyMatch(currentAnswer, correctKey));

  const pgStatusPill = isBonus ? (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap shrink-0">
      Bonus
    </span>
  ) : !hasAnswer ? (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap shrink-0">
      Kosong
    </span>
  ) : isCorrect ? (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap shrink-0">
      {currentAnswer} · Benar
    </span>
  ) : (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap shrink-0">
      {currentAnswer} · Salah
    </span>
  );

  const essayScoresGrid = computeEssayKeypadScores(maxEssayPerItem);
  const essayScorePill = (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-teal-50 text-teal-800 border border-teal-200 whitespace-nowrap shrink-0 tabular-nums">
      Nilai: {currentEssayScore}/{maxEssayPerItem}
    </span>
  );

  // =========================================================================
  // MOBILE VIEW (Zero-Overlap Infinix Note 8 Thumb Dock)
  // =========================================================================
  if (variant === 'mobile') {
    if (!isExpanded) {
      return (
        <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onToggleExpanded}
            className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer py-1 min-w-0"
          >
            <Keyboard className="w-4 h-4 text-teal-700 shrink-0" />
            <span className="tabular-nums truncate">
              {effectiveMode === 'ESSAY'
                ? `Papan Essay #${essayNumber}/${essayCount}`
                : `Papan A–D Soal #${questionNumber}/${totalQuestions}`}
            </span>
            {effectiveMode === 'ESSAY' ? essayScorePill : pgStatusPill}
          </button>
          <button
            type="button"
            onClick={onToggleExpanded}
            aria-label="Buka papan keyboard koreksi"
            className="px-2.5 py-1 rounded-lg bg-teal-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
          >
            <span>{effectiveMode === 'ESSAY' ? 'Buka 1–4' : 'Buka A–D'}</span>
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
        </div>
      );
    }

    const canPrev = effectiveMode === 'ESSAY' ? essayNumber > 1 : questionNumber > 1;
    const canNext =
      effectiveMode === 'ESSAY' ? essayNumber < essayCount : questionNumber < totalQuestions;

    return (
      <div className="px-3 pt-2 pb-2.5 bg-slate-50 border-b border-slate-200 space-y-2">
        {/* Row 1: Dedicated Status + Mode Switch + Collapse (Zero overlap on 360px Infinix Note 8) */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <span className="px-2 py-0.5 rounded-lg bg-[#023246] text-white text-[11px] font-black tabular-nums shrink-0">
              {effectiveMode === 'ESSAY'
                ? `Essay #${essayNumber}/${essayCount}`
                : `No. ${questionNumber}/${totalQuestions}`}
            </span>
            {effectiveMode === 'PG' ? (
              <>
                <span className="text-[11px] font-semibold text-slate-600 whitespace-nowrap shrink-0">
                  Kunci: <strong className="text-slate-900">{isBonus ? '*' : correctKey || '-'}</strong>
                </span>
                {pgStatusPill}
              </>
            ) : (
              <>
                <span className="text-[11px] font-semibold text-slate-600 whitespace-nowrap shrink-0 tabular-nums">
                  Total: <strong className="text-slate-900">{totalEssayRaw}/{maxEssayTotal}</strong>
                </span>
                {essayScorePill}
              </>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {hasPg && hasEssay && onSwitchMode && (
              <button
                type="button"
                onClick={() => onSwitchMode(effectiveMode === 'PG' ? 'ESSAY' : 'PG')}
                className="h-7 px-2 rounded-lg bg-white border border-teal-300 text-teal-800 hover:bg-teal-50 text-[10px] font-extrabold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                title={effectiveMode === 'PG' ? 'Buka papan penilaian Essay (1–4)' : 'Kembali ke papan PG (A–D)'}
              >
                {effectiveMode === 'PG' ? (
                  <>
                    <FileText className="w-3 h-3" />
                    <span>Essay</span>
                  </>
                ) : (
                  <>
                    <ListChecks className="w-3 h-3" />
                    <span>PG</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onToggleExpanded}
              aria-label="Sembunyikan papan keyboard"
              className="w-8 h-7 rounded-lg bg-white border border-slate-200 text-slate-500 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Row 2: Main Tactile Thumb Buttons (A-D for PG OR 0..4 for Essay) */}
        {effectiveMode === 'PG' ? (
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
                  className={`h-11 rounded-xl font-black text-lg transition-all flex items-center justify-center border border-b-[3px] cursor-pointer active:translate-y-0.5 active:border-b disabled:opacity-50 ${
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
        ) : (
          <div className="space-y-1.5">
            {essayRubricHint && (
              <p className="text-[10px] text-slate-600 bg-white border border-slate-200 rounded-lg px-2 py-1 truncate">
                Rubrik #{essayNumber}: {essayRubricHint}
              </p>
            )}
            <div
              className={`grid gap-1.5 ${
                essayScoresGrid.length >= 6 ? 'grid-cols-6' : 'grid-cols-5'
              }`}
            >
              {essayScoresGrid.map((scoreVal) => {
                const isSelected = currentEssayScore === scoreVal;
                const isFlashing = flashKey === String(scoreVal);

                return (
                  <button
                    key={scoreVal}
                    type="button"
                    disabled={disabled}
                    onClick={() => onSelectEssayScore?.(scoreVal)}
                    aria-label={`Beri nilai ${scoreVal} untuk soal essay nomor ${essayNumber}`}
                    className={`h-11 rounded-xl font-black text-base tabular-nums transition-all flex items-center justify-center border border-b-[3px] cursor-pointer active:translate-y-0.5 active:border-b disabled:opacity-50 ${
                      isSelected
                        ? 'bg-teal-700 text-white border-teal-900 shadow-xs'
                        : isFlashing
                        ? 'bg-emerald-600 text-white border-emerald-800'
                        : 'bg-white text-slate-900 border-slate-300 hover:bg-slate-100 shadow-2xs'
                    }`}
                  >
                    {scoreVal}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Row 3: Clean Equal 3-Column Utility Bar (Mundur | Hapus | Lanjut) */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={disabled || !canPrev}
            onClick={effectiveMode === 'ESSAY' ? onEssayPrev : onPrev}
            aria-label={effectiveMode === 'ESSAY' ? 'Essay sebelumnya' : 'Soal sebelumnya'}
            className="h-9 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer active:scale-95"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Mundur</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={effectiveMode === 'ESSAY' ? onEssayBackspace : onBackspace}
            aria-label={effectiveMode === 'ESSAY' ? 'Nolkan atau mundur essay' : 'Hapus atau mundur'}
            className="h-9 rounded-xl bg-white border border-slate-200 text-rose-700 hover:bg-rose-50 hover:border-rose-200 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer active:scale-95"
          >
            <Delete className="w-3.5 h-3.5" />
            <span>{effectiveMode === 'ESSAY' ? 'Nolkan' : 'Hapus'}</span>
          </button>
          <button
            type="button"
            disabled={disabled || !canNext}
            onClick={effectiveMode === 'ESSAY' ? onEssayNext : onNext}
            aria-label={effectiveMode === 'ESSAY' ? 'Essay berikutnya' : 'Soal berikutnya'}
            className="h-9 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer active:scale-95"
          >
            <span>Lanjut</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // DESKTOP VIEW (PG A-D + Essay 1-4 Keyboard Dock)
  // =========================================================================
  const canPrevDesktop = effectiveMode === 'ESSAY' ? essayNumber > 1 : questionNumber > 1;
  const canNextDesktop =
    effectiveMode === 'ESSAY' ? essayNumber < essayCount : questionNumber < totalQuestions;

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
                {effectiveMode === 'ESSAY'
                  ? `Essay #${essayNumber} / ${essayCount}`
                  : `Soal No. ${questionNumber} / ${totalQuestions}`}
              </span>
              {effectiveMode === 'PG' ? (
                <>
                  <span className="text-[11px] font-semibold text-slate-600">
                    Kunci: <strong className="text-slate-900">{isBonus ? 'Bonus (*)' : correctKey || '-'}</strong>
                  </span>
                  {pgStatusPill}
                </>
              ) : (
                <>
                  <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                    Total Essay: <strong className="text-slate-900">{totalEssayRaw}/{maxEssayTotal}</strong>
                  </span>
                  {essayScorePill}
                </>
              )}
            </div>
            <p className="text-[10px] text-slate-500 mt-0.5">
              {effectiveMode === 'ESSAY' ? (
                <>
                  Ketik angka <strong className="text-slate-700">1 – 4</strong> (atau{' '}
                  <strong className="text-slate-700">0</strong>) di keyboard untuk isi skor &amp; lanjut soal essay berikutnya,{' '}
                  <strong className="text-slate-700">Backspace</strong> untuk nolkan,{' '}
                  <strong className="text-slate-700">Enter</strong> untuk simpan.
                </>
              ) : (
                <>
                  Tekan tombol keyboard <strong className="text-slate-700">A / B / C / D</strong> untuk isi &amp; lanjut otomatis,{' '}
                  <strong className="text-slate-700">Backspace</strong> untuk hapus/mundur,{' '}
                  <strong className="text-slate-700">← / →</strong> pindah soal,{' '}
                  <strong className="text-slate-700">Enter</strong> simpan.
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {hasPg && hasEssay && onSwitchMode && (
            <div className="flex items-center bg-slate-200/80 p-0.5 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => onSwitchMode('PG')}
                className={`px-2 py-1 rounded-md text-[10px] font-extrabold transition-colors cursor-pointer ${
                  effectiveMode === 'PG'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                PG ({filledPgCount}/{totalQuestions})
              </button>
              <button
                type="button"
                onClick={() => onSwitchMode('ESSAY')}
                className={`px-2 py-1 rounded-md text-[10px] font-extrabold transition-colors cursor-pointer ${
                  effectiveMode === 'ESSAY'
                    ? 'bg-teal-700 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Essay ({essayCount})
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleExpanded}
            className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 flex items-center gap-1 cursor-pointer shrink-0"
          >
            <span>{isExpanded ? 'Sembunyikan' : 'Tampilkan Keyboard'}</span>
            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-0.5">
          {effectiveMode === 'PG' ? (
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
          ) : (
            <div
              className={`grid gap-2 flex-1 ${
                essayScoresGrid.length >= 6 ? 'grid-cols-6' : 'grid-cols-5'
              }`}
            >
              {essayScoresGrid.map((scoreVal) => {
                const isSelected = currentEssayScore === scoreVal;
                const isFlashing = flashKey === String(scoreVal);

                return (
                  <button
                    key={scoreVal}
                    type="button"
                    disabled={disabled}
                    onClick={() => onSelectEssayScore?.(scoreVal)}
                    aria-label={`Beri skor ${scoreVal} untuk soal essay nomor ${essayNumber}`}
                    className={`relative h-12 rounded-xl font-black text-base tabular-nums transition-all flex items-center justify-center border border-b-[3px] cursor-pointer active:translate-y-0.5 active:border-b disabled:opacity-50 ${
                      isSelected
                        ? 'bg-teal-700 text-white border-teal-900 shadow-xs'
                        : isFlashing
                        ? 'bg-emerald-600 text-white border-emerald-800 scale-[0.98]'
                        : 'bg-white text-slate-900 border-slate-300 hover:bg-slate-100 shadow-2xs'
                    }`}
                  >
                    <span>{scoreVal}</span>
                    <span
                      className={`absolute top-1 right-1.5 text-[9px] font-bold ${
                        isSelected || isFlashing ? 'text-white/80' : 'text-slate-400'
                      }`}
                    >
                      {scoreVal === 0 ? '0' : 'pt'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Navigation & Backspace Cluster */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={disabled || !canPrevDesktop}
              onClick={effectiveMode === 'ESSAY' ? onEssayPrev : onPrev}
              title="Sebelumnya (Panah Kiri)"
              className="h-12 px-3 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-40 border border-slate-300 border-b-[3px] active:translate-y-0.5 active:border-b text-xs font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Mundur</span>
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={effectiveMode === 'ESSAY' ? onEssayBackspace : onBackspace}
              title="Hapus atau nolkan lalu mundur (Backspace)"
              className="h-12 px-3 rounded-xl bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 disabled:opacity-40 border border-slate-300 border-b-[3px] active:translate-y-0.5 active:border-b text-xs font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
            >
              <Delete className="w-4 h-4" />
              <span>{effectiveMode === 'ESSAY' ? 'Nolkan' : 'Hapus'}</span>
            </button>
            <button
              type="button"
              disabled={disabled || !canNextDesktop}
              onClick={effectiveMode === 'ESSAY' ? onEssayNext : onNext}
              title="Berikutnya (Panah Kanan / Spasi)"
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
