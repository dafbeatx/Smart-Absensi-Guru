import React from 'react';
import { CalendarClock, ChevronRight, Clock, MapPin } from 'lucide-react';

export interface GuruScheduleSlotPreview {
  subject: string;
  className: string;
  timeText: string;
  room: string;
}

export interface GuruTodayScheduleCardProps {
  todayDayName: string;
  totalTodaySlots: number;
  activeSlot: GuruScheduleSlotPreview | null;
  slotStatus: 'CURRENT' | 'NEXT' | 'FINISHED' | 'UPCOMING' | null;
  hasOtherDays?: boolean;
  otherDaysSummary?: string;
  onOpenSchedule: () => void;
}

export const GuruTodayScheduleCard: React.FC<GuruTodayScheduleCardProps> = ({
  todayDayName,
  totalTodaySlots,
  activeSlot,
  slotStatus,
  onOpenSchedule,
}) => {
  if (totalTodaySlots === 0 || !activeSlot) {
    return (
      <button
        type="button"
        onClick={onOpenSchedule}
        aria-label="Jadwal Mengajar Hari Ini"
        className="w-full min-h-12 bg-white hover:bg-[#F4FBF7] rounded-2xl px-3.5 py-2.5 border border-[#D1E7DD] flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0">
            <CalendarClock className="w-4 h-4" aria-hidden="true" />
          </div>
          <span className="text-xs font-semibold text-[#0B291F] truncate">
            Tidak ada jadwal mengajar ({todayDayName})
          </span>
        </div>

        <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0D5C46] shrink-0 whitespace-nowrap">
          <span>Jadwal</span>
          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      </button>
    );
  }

  const badgeText =
    slotStatus === 'CURRENT'
      ? 'Berlangsung'
      : slotStatus === 'NEXT'
      ? 'Berikutnya'
      : slotStatus === 'FINISHED'
      ? 'Selesai'
      : 'Mendatang';

  const badgeStyle =
    slotStatus === 'CURRENT'
      ? 'bg-[#DEF022] text-[#0B291F] border-[#DEF022]'
      : slotStatus === 'NEXT'
      ? 'bg-[#EBF9C5] text-[#0B291F] border-[#DEF022]'
      : 'bg-[#EEF9F4] text-[#0D5C46] border-[#D1E7DD]';

  return (
    <section
      aria-label="Jadwal Mengajar Hari Ini"
      className="bg-white rounded-2xl p-3.5 border border-[#D1E7DD] space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-baseline gap-1.5">
          <h3 className="text-sm font-bold text-[#0D5C46]">Jadwal Hari Ini</h3>
          <span className="text-xs font-medium text-[#4A7364]">
            {todayDayName}
            {totalTodaySlots > 1 ? ` · ${totalTodaySlots} sesi` : ''}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenSchedule}
          className="min-h-8 px-1.5 -mr-1 rounded-lg text-xs font-semibold text-[#0D5C46] hover:bg-[#F4FBF7] inline-flex items-center gap-0.5 shrink-0 transition-colors cursor-pointer"
        >
          <span>Semua</span>
          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <button
        type="button"
        onClick={onOpenSchedule}
        className="w-full bg-[#F4FBF7] hover:bg-[#EEF9F4] border border-[#D1E7DD] rounded-xl p-3 text-left space-y-1.5 transition-colors cursor-pointer"
      >
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-[#0B291F] truncate">{activeSlot.subject}</h4>
          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${badgeStyle}`}>
            {badgeText}
          </span>
        </div>

        <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-xs text-[#4A7364] font-medium">
          <span className="font-semibold text-[#0B291F]">{activeSlot.className}</span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Clock className="w-3.5 h-3.5 text-[#0D5C46]" aria-hidden="true" />
            <span>{activeSlot.timeText}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-[#0D5C46]" aria-hidden="true" />
            <span>{activeSlot.room}</span>
          </span>
        </div>
      </button>
    </section>
  );
};
