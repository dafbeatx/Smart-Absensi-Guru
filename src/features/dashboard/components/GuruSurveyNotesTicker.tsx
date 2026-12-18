import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Pause, Play } from 'lucide-react';
import {
  ResearchSurveyService,
  getPreviousMonthYear,
  normalizeSurveyTickerNotes,
  type SurveyTickerNote,
} from '../../../services/research-survey.service';
import { getTodayDateInJakarta } from '../../../utils/time.utils';

export interface GuruSurveyNotesTickerProps {
  onOpenFeedback: (month: number, year: number) => void;
}

const SHORT_MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function getCurrentJakartaMonthYear(): { month: number; year: number } {
  const today = getTodayDateInJakarta();
  const match = String(today).match(/^(\d{4})-(\d{2})/);
  if (match) {
    return {
      year: parseInt(match[1], 10),
      month: parseInt(match[2], 10),
    };
  }
  const now = new Date();
  return { month: now.getMonth() + 1, year: now.getFullYear() };
}

function readInitialCachedTicker(): {
  notes: SurveyTickerNote[];
  period: { month: number; year: number };
} {
  const current = getCurrentJakartaMonthYear();
  const curSummary = ResearchSurveyService.getCachedMonthlySummary(current.month, current.year);
  const curNotes = normalizeSurveyTickerNotes(curSummary?.evaluations);
  if (curNotes.length > 0) {
    return { notes: curNotes, period: current };
  }

  const prev = getPreviousMonthYear(current.month, current.year);
  const prevSummary = ResearchSurveyService.getCachedMonthlySummary(prev.month, prev.year);
  const prevNotes = normalizeSurveyTickerNotes(prevSummary?.evaluations);
  if (prevNotes.length > 0) {
    return { notes: prevNotes, period: prev };
  }

  return { notes: [], period: current };
}

export const GuruSurveyNotesTicker: React.FC<GuruSurveyNotesTickerProps> = ({
  onOpenFeedback,
}) => {
  const currentPeriod = useMemo(() => getCurrentJakartaMonthYear(), []);
  const initialState = useMemo(() => readInitialCachedTicker(), []);

  const [notes, setNotes] = useState<SurveyTickerNote[]>(initialState.notes);
  const [period, setPeriod] = useState<{ month: number; year: number }>(initialState.period);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isHolding, setIsHolding] = useState<boolean>(false);
  const isMountedRef = useRef(true);
  const [isDocHidden, setIsDocHidden] = useState<boolean>(
    () => typeof document !== 'undefined' && document.hidden
  );

  const loadNotes = useCallback(async (forceRefresh = false) => {
    const active = getCurrentJakartaMonthYear();
    try {
      const curSummary = await ResearchSurveyService.getMonthlySummary(
        active.month,
        active.year,
        { forceRefresh }
      );
      const curNotes = normalizeSurveyTickerNotes(curSummary?.evaluations);
      if (!isMountedRef.current) return;
      if (curNotes.length > 0) {
        setNotes(curNotes);
        setPeriod(active);
        return;
      }

      // Saat awal bulan belum ada masukan baru, tampilkan catatan bulan sebelumnya (tetap ter-cache 15m).
      const prev = getPreviousMonthYear(active.month, active.year);
      const prevSummary = await ResearchSurveyService.getMonthlySummary(prev.month, prev.year);
      const prevNotes = normalizeSurveyTickerNotes(prevSummary?.evaluations);
      if (!isMountedRef.current) return;
      if (prevNotes.length > 0) {
        setNotes(prevNotes);
        setPeriod(prev);
        return;
      }

      setNotes([]);
      setPeriod(active);
    } catch {
      // Pertahankan data cache bila sedang offline/gagal jaringan agar beranda tetap tenang.
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    void loadNotes(false);

    const handleSurveyCompleted = () => {
      void loadNotes(true);
    };

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined') {
        setIsDocHidden(document.hidden);
      }
    };

    window.addEventListener('smart_absensi_survey_completed', handleSurveyCompleted);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      isMountedRef.current = false;
      window.removeEventListener('smart_absensi_survey_completed', handleSurveyCompleted);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [loadNotes]);

  const { repeatCount, durationSec } = useMemo(() => {
    if (notes.length === 0) return { repeatCount: 1, durationSec: 28 };
    const onePassPx = notes.reduce(
      (sum, item) => sum + Math.max(156, item.text.length * 7.2 + 104),
      0
    );
    const copies = Math.max(1, Math.min(4, Math.ceil(860 / onePassPx)));
    const totalHalfPx = onePassPx * copies;
    const seconds = Math.max(20, Math.min(96, Math.round(totalHalfPx / 38)));
    return { repeatCount: copies, durationSec: seconds };
  }, [notes]);

  if (notes.length === 0) {
    return null;
  }

  const isPreviousMonth =
    period.month !== currentPeriod.month || period.year !== currentPeriod.year;
  const periodHint = SHORT_MONTH_LABELS[period.month - 1]
    ? `${SHORT_MONTH_LABELS[period.month - 1]} ${period.year}`
    : '';
  const effectivelyPaused = isPaused || isHolding || isDocHidden;

  const trackStyle = {
    '--saga-marquee-duration': `${durationSec}s`,
  } as React.CSSProperties;

  const renderHalf = (isCloneHalf: boolean) => {
    const copies = Array.from({ length: repeatCount }, (_, copyIdx) => copyIdx);
    return (
      <div
        className={`flex items-center gap-2.5 pr-2.5 shrink-0${isCloneHalf ? ' saga-survey-marquee-clone' : ''}`}
        aria-hidden={isCloneHalf || undefined}
      >
        {copies.map((copyIdx) => {
          const isDuplicate = isCloneHalf || copyIdx > 0;
          return notes.map((note, idx) => (
            <button
              key={`${isCloneHalf ? 'b' : 'a'}-${copyIdx}-${note.id}`}
              type="button"
              tabIndex={isDuplicate ? -1 : 0}
              aria-hidden={isDuplicate || undefined}
              onClick={() => onOpenFeedback(period.month, period.year)}
              title="Ketuk untuk membaca seluruh catatan survei di Kotak Aspirasi"
              className={`saga-survey-note-slip shrink-0 min-h-10 px-3.5 py-2 rounded-xl bg-[#FDFCFA] border border-[#E5E0D5] inline-flex items-baseline gap-2 text-left transition-colors active:scale-[0.99] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0D5C46]${!isCloneHalf && copyIdx > 0 ? ' saga-survey-marquee-clone' : ''}`}
            >
              <span className="text-[11px] font-bold text-[#0D5C46] tabular-nums shrink-0">
                {String(idx + 1).padStart(2, '0')}
              </span>
              <span className="text-[13px] font-medium text-[#18181B] whitespace-nowrap leading-snug">
                &ldquo;{note.text}&rdquo;
              </span>
              {note.shortDate && (
                <span className="text-[11px] font-medium text-[#5C574F] tabular-nums shrink-0 whitespace-nowrap">
                  {note.shortDate}
                </span>
              )}
            </button>
          ));
        })}
      </div>
    );
  };

  const releaseHold = () => {
    setIsHolding(false);
  };

  return (
    <section
      id="guru-survey-notes-ticker"
      aria-label="Catatan masukan guru dari survei"
      className="w-full bg-[#F5F3EE] border border-[#E5E0D5] rounded-2xl overflow-hidden"
    >
      <div className="px-3.5 sm:px-4 pt-2.5 pb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <svg
            viewBox="0 0 16 16"
            fill="currentColor"
            className="w-3.5 h-3.5 text-[#0D5C46] shrink-0"
            aria-hidden="true"
          >
            <path d="M6.4 3.2C4.1 4.4 2.8 6.3 2.8 8.9c0 2 1.2 3.4 2.8 3.4 1.4 0 2.4-1 2.4-2.3 0-1.3-.9-2.2-2.1-2.2-.3 0-.6.1-.8.2.2-1.4 1-2.5 2.2-3.2L6.4 3.2Zm6.5 0C10.6 4.4 9.3 6.3 9.3 8.9c0 2 1.2 3.4 2.8 3.4 1.4 0 2.4-1 2.4-2.3 0-1.3-.9-2.2-2.1-2.2-.3 0-.6.1-.8.2.2-1.4 1-2.5 2.2-3.2l-.9-1.6Z" />
          </svg>
          <span className="text-xs font-bold text-[#0F172A] tracking-tight shrink-0">
            Catatan Survei
          </span>
          <span className="text-[11px] font-medium text-[#5C574F] truncate tabular-nums">
            &middot; {notes.length} masukan
            {isPreviousMonth && periodHint ? ` · ${periodHint}` : ''}
            {isPaused ? ' · Dijeda' : ''}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsPaused((prev) => !prev)}
            aria-pressed={isPaused}
            aria-label={isPaused ? 'Lanjutkan gulir catatan survei' : 'Jeda gulir catatan survei'}
            title={isPaused ? 'Lanjutkan gulir' : 'Jeda gulir'}
            className="min-w-11 min-h-11 -my-2 inline-flex items-center justify-center rounded-lg text-[#4B463F] hover:text-[#0F172A] hover:bg-[#EAE5DA] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0D5C46]"
          >
            {isPaused ? (
              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            ) : (
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onOpenFeedback(period.month, period.year)}
            className="min-h-11 -my-2 px-1.5 inline-flex items-center gap-0.5 rounded-lg text-xs font-semibold text-[#0D5C46] hover:bg-[#EAE5DA] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0D5C46]"
          >
            <span>Semua</span>
            <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        className="saga-survey-marquee-viewport pb-3 pt-0.5"
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse') setIsHolding(true);
        }}
        onPointerUp={releaseHold}
        onPointerCancel={releaseHold}
        onPointerLeave={releaseHold}
      >
        <div
          className="saga-survey-marquee-track"
          data-paused={effectivelyPaused ? 'true' : 'false'}
          style={trackStyle}
        >
          {renderHalf(false)}
          {renderHalf(true)}
        </div>
      </div>
    </section>
  );
};
