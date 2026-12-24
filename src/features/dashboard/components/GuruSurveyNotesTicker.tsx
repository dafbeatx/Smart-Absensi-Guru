import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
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
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [dragOffsetX, setDragOffsetX] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const isMountedRef = useRef(true);
  const touchStartRef = useRef<{ x: number; y: number; lockedAxis: 'x' | 'y' | null }>({
    x: 0,
    y: 0,
    lockedAxis: null,
  });
  const justSwipedRef = useRef(false);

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

    window.addEventListener('smart_absensi_survey_completed', handleSurveyCompleted);
    return () => {
      isMountedRef.current = false;
      window.removeEventListener('smart_absensi_survey_completed', handleSurveyCompleted);
    };
  }, [loadNotes]);

  useEffect(() => {
    if (notes.length === 0) {
      setActiveIndex(0);
    } else if (activeIndex >= notes.length) {
      setActiveIndex(0);
    }
  }, [notes.length, activeIndex]);

  if (notes.length === 0) {
    return null;
  }

  const safeIndex = Math.min(activeIndex, notes.length - 1);
  const activeNote = notes[safeIndex];
  const isPreviousMonth =
    period.month !== currentPeriod.month || period.year !== currentPeriod.year;
  const periodHint = SHORT_MONTH_LABELS[period.month - 1]
    ? SHORT_MONTH_LABELS[period.month - 1]
    : '';

  const handlePrev = () => {
    setActiveIndex((prev) => (prev - 1 + notes.length) % notes.length);
  };

  const handleNext = () => {
    setActiveIndex((prev) => (prev + 1) % notes.length);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLButtonElement>) => {
    if (notes.length <= 1 || e.touches.length !== 1) return;
    const touch = e.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY, lockedAxis: null };
    justSwipedRef.current = false;
    setIsDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLButtonElement>) => {
    if (notes.length <= 1 || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - touchStartRef.current.x;
    const dy = touch.clientY - touchStartRef.current.y;

    if (!touchStartRef.current.lockedAxis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      touchStartRef.current.lockedAxis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    }

    if (touchStartRef.current.lockedAxis === 'x') {
      const clamped = Math.max(-56, Math.min(56, dx * 0.72));
      setDragOffsetX(clamped);
    }
  };

  const handleTouchEnd = () => {
    if (notes.length <= 1) return;
    const threshold = 32;
    if (Math.abs(dragOffsetX) >= threshold) {
      justSwipedRef.current = true;
      if (dragOffsetX < 0) {
        handleNext();
      } else {
        handlePrev();
      }
    }
    setIsDragging(false);
    setDragOffsetX(0);
    touchStartRef.current.lockedAxis = null;
  };

  const handleFrontCardClick = () => {
    if (justSwipedRef.current) {
      justSwipedRef.current = false;
      return;
    }
    onOpenFeedback(period.month, period.year);
  };

  const dragProgress = Math.min(1, Math.abs(dragOffsetX) / 48);
  const middleLayerScale = 0.96 + dragProgress * 0.035;
  const middleLayerY = 6 - dragProgress * 4;
  const backLayerScale = 0.92 + dragProgress * 0.035;
  const backLayerY = 12 - dragProgress * 4;
  const stackBottomPadding =
    notes.length >= 3 ? 'pb-5' : notes.length === 2 ? 'pb-4' : 'pb-3';

  return (
    <section
      id="guru-survey-notes-ticker"
      aria-label="Catatan masukan guru dari survei"
      className="w-full bg-white border border-[#D1E7DD] rounded-2xl overflow-hidden"
    >
      <div className="px-3.5 pt-3 pb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span className="text-sm font-bold text-[#0D5C46] tracking-tight whitespace-nowrap shrink-0">
            Catatan Survei
          </span>
          <span className="px-2 py-0.5 rounded-full bg-[#DEF022] text-[#0B291F] text-[11px] font-bold tabular-nums whitespace-nowrap shrink-0">
            {notes.length} masukan{isPreviousMonth && periodHint ? ` · ${periodHint}` : ''}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {notes.length > 1 && (
            <div className="inline-flex items-center gap-0.5 mr-0.5">
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Catatan survei sebelumnya"
                title="Catatan sebelumnya"
                className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-[#4A7364] hover:text-[#0D5C46] hover:bg-[#F4FBF7] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0D5C46]"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <span className="text-[11px] font-medium text-[#4A7364] tabular-nums px-0.5 select-none">
                {safeIndex + 1}/{notes.length}
              </span>
              <button
                type="button"
                onClick={handleNext}
                aria-label="Catatan survei berikutnya"
                title="Catatan berikutnya"
                className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-[#4A7364] hover:text-[#0D5C46] hover:bg-[#F4FBF7] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0D5C46]"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => onOpenFeedback(period.month, period.year)}
            className="min-h-8 px-2 inline-flex items-center gap-0.5 rounded-lg text-xs font-medium text-[#0D5C46] hover:bg-[#F4FBF7] transition-colors cursor-pointer shrink-0 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0D5C46]"
          >
            <span>Semua</span>
            <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className={`px-3.5 ${stackBottomPadding}`}>
        <div className="relative">
          {notes.length >= 3 && (
            <div
              aria-hidden="true"
              style={{
                transform: `translate3d(0, ${backLayerY}px, 0) scale(${backLayerScale})`,
              }}
              className="pointer-events-none absolute inset-x-0 top-0 h-full origin-bottom rounded-xl bg-[#EEF9F4] border border-[#D1E7DD] transition-transform duration-200 ease-out"
            />
          )}

          {notes.length >= 2 && (
            <div
              aria-hidden="true"
              style={{
                transform: `translate3d(0, ${middleLayerY}px, 0) scale(${middleLayerScale})`,
              }}
              className="pointer-events-none absolute inset-x-0 top-0 h-full origin-bottom rounded-xl bg-[#EEF9F4] border border-[#A3D9C3] shadow-2xs transition-transform duration-200 ease-out"
            />
          )}

          <button
            key={activeNote.id || safeIndex}
            type="button"
            onClick={handleFrontCardClick}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchEnd}
            style={{
              transform:
                dragOffsetX !== 0
                  ? `translate3d(${dragOffsetX}px, 0, 0) rotate(${dragOffsetX * 0.04}deg)`
                  : 'translate3d(0, 0, 0)',
            }}
            title="Geser kiri/kanan untuk ganti kartu, atau ketuk untuk baca semua masukan"
            className={`relative z-10 w-full px-3.5 py-3 rounded-xl bg-[#F4FBF7] border border-[#A3D9C3] hover:border-[#0D5C46]/55 shadow-xs text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0D5C46] space-y-2 touch-pan-y select-none ${
              isDragging ? 'transition-none' : 'transition-[transform,border-color] duration-200 ease-out active:scale-[0.99]'
            }`}
          >
            <p className="text-xs leading-relaxed text-[#2D4F42] line-clamp-2 min-h-10">
              &ldquo;{activeNote.text}&rdquo;
            </p>
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#4A7364] tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#0D5C46] shrink-0" aria-hidden="true" />
                <span>Masukan #{String(safeIndex + 1).padStart(2, '0')}</span>
              </span>
              <span className="whitespace-nowrap">
                {activeNote.shortDate || (notes.length > 1 ? 'Geser kartu' : 'Suara Guru')}
              </span>
            </div>
          </button>
        </div>
      </div>
    </section>
  );
};
