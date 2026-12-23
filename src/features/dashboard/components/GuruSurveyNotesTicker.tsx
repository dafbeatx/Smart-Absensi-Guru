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
  const isMountedRef = useRef(true);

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
        setActiveIndex(0);
        return;
      }

      const prev = getPreviousMonthYear(active.month, active.year);
      const prevSummary = await ResearchSurveyService.getMonthlySummary(prev.month, prev.year);
      const prevNotes = normalizeSurveyTickerNotes(prevSummary?.evaluations);
      if (!isMountedRef.current) return;
      if (prevNotes.length > 0) {
        setNotes(prevNotes);
        setPeriod(prev);
        setActiveIndex(0);
        return;
      }

      setNotes([]);
      setPeriod(active);
    } catch {
      // Pertahankan data cache bila sedang offline/gagal jaringan.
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

  if (notes.length === 0) {
    return null;
  }

  const safeIndex = ((activeIndex % notes.length) + notes.length) % notes.length;
  const activeNote = notes[safeIndex];
  const isPreviousMonth =
    period.month !== currentPeriod.month || period.year !== currentPeriod.year;
  const periodHint = SHORT_MONTH_LABELS[period.month - 1]
    ? SHORT_MONTH_LABELS[period.month - 1]
    : '';

  const handlePrevNote = () => {
    setActiveIndex((prev) => (prev - 1 + notes.length) % notes.length);
  };

  const handleNextNote = () => {
    setActiveIndex((prev) => (prev + 1) % notes.length);
  };

  return (
    <section
      id="guru-survey-notes-ticker"
      aria-label="Catatan masukan guru dari survei"
      className="w-full bg-[#F5F3EE] border border-[#E5E0D5] rounded-2xl overflow-hidden"
    >
      <div className="px-3.5 pt-2.5 pb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
          <svg
            viewBox="0 0 16 16"
            fill="currentColor"
            className="w-3.5 h-3.5 text-[#0D5C46] shrink-0"
            aria-hidden="true"
          >
            <path d="M6.4 3.2C4.1 4.4 2.8 6.3 2.8 8.9c0 2 1.2 3.4 2.8 3.4 1.4 0 2.4-1 2.4-2.3 0-1.3-.9-2.2-2.1-2.2-.3 0-.6.1-.8.2.2-1.4 1-2.5 2.2-3.2L6.4 3.2Zm6.5 0C10.6 4.4 9.3 6.3 9.3 8.9c0 2 1.2 3.4 2.8 3.4 1.4 0 2.4-1 2.4-2.3 0-1.3-.9-2.2-2.1-2.2-.3 0-.6.1-.8.2.2-1.4 1-2.5 2.2-3.2l-.9-1.6Z" />
          </svg>
          <span className="text-xs font-bold text-[#0F172A] tracking-tight whitespace-nowrap shrink-0">
            Catatan Survei
          </span>
          <span className="px-2 py-0.5 rounded-full bg-[#EAE5DA] text-[#0F172A] text-xs font-semibold tabular-nums whitespace-nowrap shrink-0">
            {notes.length} masukan{isPreviousMonth && periodHint ? ` · ${periodHint}` : ''}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onOpenFeedback(period.month, period.year)}
          className="min-h-9 px-2 inline-flex items-center gap-0.5 rounded-lg text-xs font-semibold text-[#0D5C46] hover:bg-[#EAE5DA] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          <span>Semua</span>
          <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        </button>
      </div>

      <div className="px-3.5 pb-3 pt-0.5">
        <div className="rounded-xl bg-[#FDFCFA] border border-[#E5E0D5] px-3 py-2.5 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenFeedback(period.month, period.year)}
            title="Ketuk untuk membaca seluruh catatan survei di Kotak Aspirasi"
            className="min-w-0 flex-1 text-left space-y-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0D5C46]"
          >
            <p className="text-xs sm:text-sm font-medium text-[#18181B] leading-relaxed line-clamp-2">
              &ldquo;{activeNote.text}&rdquo;
            </p>
            <div className="flex items-center gap-2 text-xs text-[#5C574F] tabular-nums">
              <span className="font-bold text-[#0D5C46]">
                {String(safeIndex + 1).padStart(2, '0')}/{String(notes.length).padStart(2, '0')}
              </span>
              {activeNote.shortDate && <span>&bull; {activeNote.shortDate}</span>}
            </div>
          </button>

          {notes.length > 1 && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handlePrevNote}
                aria-label="Catatan sebelumnya"
                className="w-8 h-8 rounded-lg bg-[#F5F3EE] hover:bg-[#EAE5DA] text-[#0F172A] inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNextNote}
                aria-label="Catatan berikutnya"
                className="w-8 h-8 rounded-lg bg-[#F5F3EE] hover:bg-[#EAE5DA] text-[#0F172A] inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
