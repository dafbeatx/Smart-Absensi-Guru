import React, { useState, useEffect, useMemo, useCallback } from 'react';
import type { HolidayRecord } from '../../../types/database.types';
import { ProviderFactory } from '../../../providers/provider-factory';
import { useSettingsStore } from '../../../store/useSettingsStore';
import { SoundService } from '../../../services/audio.service';
import { SpeechService } from '../../../services/speech.service';
import {
  doesDateRangeIncludeSaturday,
  formatHolidayDateRange,
  getTodayDateInJakarta,
  isHolidayRangeMatch,
  isOfficialHolidayEntry,
} from '../../../utils/time.utils';
import {
  Building2,
  Calendar,
  CalendarCheck2,
  CalendarDays,
  CalendarOff,
  GraduationCap,
  Landmark,
  Lightbulb,
  Megaphone,
  RefreshCw,
  Search,
  Users,
  Volume2,
  Wallet,
  X,
} from 'lucide-react';

interface SchoolEventsCalendarModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialHolidays?: HolidayRecord[];
}

type EventCategory = 'ALL' | 'AGENDA' | 'LIBUR' | 'RAPAT' | 'UPACARA' | 'UJIAN' | 'WORKSHOP';

export const SchoolEventsCalendarModal: React.FC<SchoolEventsCalendarModalProps> = ({
  isOpen,
  onClose,
  initialHolidays,
}) => {
  const [holidays, setHolidays] = useState<HolidayRecord[]>(initialHolidays || []);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<EventCategory>('ALL');
  const { settings } = useSettingsStore();
  const saturdayIsHoliday = settings?.saturday_is_holiday !== false;

  const todayStr = getTodayDateInJakarta();

  // Load latest holidays from backend provider
  const loadHolidays = useCallback(async (forceRefresh = false) => {
    setIsLoading(true);
    try {
      const provider = ProviderFactory.getProvider();
      const list = await provider.getHolidays(undefined, forceRefresh);
      if (Array.isArray(list)) {
        const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
        setHolidays(sorted);
      }
    } catch (err) {
      console.warn('Gagal memuat kalender akademik sekolah:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Fetch when opened
  useEffect(() => {
    if (isOpen) {
      if (initialHolidays && initialHolidays.length > 0) {
        setHolidays([...initialHolidays].sort((a, b) => a.date.localeCompare(b.date)));
      }
      void loadHolidays(false);
    }
  }, [isOpen, initialHolidays, loadHolidays]);

  // Live listener for admin updates
  useEffect(() => {
    const handleHolidaysUpdated = () => {
      void loadHolidays(true);
    };

    window.addEventListener('smart_absensi_holidays_updated', handleHolidaysUpdated);
    window.addEventListener('smart_absensi_records_updated', handleHolidaysUpdated);
    window.addEventListener('storage', handleHolidaysUpdated);

    return () => {
      window.removeEventListener('smart_absensi_holidays_updated', handleHolidaysUpdated);
      window.removeEventListener('smart_absensi_records_updated', handleHolidaysUpdated);
      window.removeEventListener('storage', handleHolidaysUpdated);
    };
  }, [loadHolidays]);

  const isScheduleEvent = useCallback((item: HolidayRecord): boolean => {
    if (!isOfficialHolidayEntry(item)) return true;
    if (item.category_type === 'HOLIDAY' || item.is_holiday === true) return false;
    const text = `${item.name} ${item.description || ''}`.toLowerCase();
    return (
      text.includes('rapat') ||
      text.includes('upacara') ||
      text.includes('ujian') ||
      text.includes('pts') ||
      text.includes('pas') ||
      text.includes('workshop') ||
      text.includes('bimtek')
    );
  }, []);

  const getEventCategory = useCallback(
    (item: HolidayRecord): EventCategory => {
      if (item.type === 'RAPAT') return 'RAPAT';
      if (item.type === 'UPACARA') return 'UPACARA';
      if (item.type === 'UJIAN') return 'UJIAN';
      if (item.type === 'WORKSHOP') return 'WORKSHOP';

      if (item.category_type === 'HOLIDAY' || item.is_holiday === true) {
        return 'LIBUR';
      }

      const text = `${item.name} ${item.description || ''}`.toLowerCase();
      if (
        text.includes('rapat') ||
        text.includes('evaluasi') ||
        text.includes('koordinasi') ||
        text.includes('musyawarah')
      ) {
        return 'RAPAT';
      }
      if (
        text.includes('upacara') ||
        text.includes('apel') ||
        text.includes('harlah') ||
        text.includes('peringatan hari')
      ) {
        return 'UPACARA';
      }
      if (
        text.includes('ujian') ||
        text.includes('pts') ||
        text.includes('pas') ||
        text.includes('pat') ||
        text.includes('asesmen') ||
        text.includes('cbt') ||
        text.includes('tes')
      ) {
        return 'UJIAN';
      }
      if (
        text.includes('workshop') ||
        text.includes('pelatihan') ||
        text.includes('bimtek') ||
        text.includes('seminar') ||
        text.includes('iht') ||
        text.includes('lokakarya')
      ) {
        return 'WORKSHOP';
      }
      if (
        item.type === 'NATIONAL_HOLIDAY' ||
        item.type === 'SCHOOL_HOLIDAY' ||
        item.type === 'CUTI_BERSAMA'
      ) {
        return 'LIBUR';
      }
      return isScheduleEvent(item) ? 'AGENDA' : 'LIBUR';
    },
    [isScheduleEvent]
  );

  const filteredEvents = useMemo(() => {
    return holidays.filter((item) => {
      const isSched = isScheduleEvent(item);
      const category = getEventCategory(item);

      let matchCategory = false;
      if (selectedCategory === 'ALL') {
        matchCategory = true;
      } else if (selectedCategory === 'AGENDA') {
        matchCategory = isSched;
      } else if (selectedCategory === 'LIBUR') {
        matchCategory = !isSched;
      } else {
        matchCategory = category === selectedCategory;
      }

      const q = searchQuery.toLowerCase().trim();
      const matchQuery =
        !q ||
        item.name.toLowerCase().includes(q) ||
        (item.description && item.description.toLowerCase().includes(q)) ||
        item.date.includes(q) ||
        Boolean(item.end_date && item.end_date.includes(q));

      return matchCategory && matchQuery;
    });
  }, [holidays, selectedCategory, searchQuery, getEventCategory, isScheduleEvent]);

  const getCategoryBadge = (item: HolidayRecord) => {
    if (item.name.toLowerCase().includes('gajian') || item.name.toLowerCase().includes('gaji')) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-100 text-emerald-950 border border-emerald-300 text-xs font-semibold rounded-lg shrink-0">
          <Wallet className="w-3.5 h-3.5 shrink-0" />
          <span>Hari Gajian</span>
        </span>
      );
    }
    const cat = getEventCategory(item);
    switch (cat) {
      case 'RAPAT':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-blue-50 text-blue-800 border border-blue-200 text-xs font-semibold rounded-lg shrink-0">
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span>Rapat Guru</span>
          </span>
        );
      case 'UPACARA':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold rounded-lg shrink-0">
            <Landmark className="w-3.5 h-3.5 shrink-0" />
            <span>Upacara</span>
          </span>
        );
      case 'UJIAN':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-slate-100 text-slate-800 border border-slate-200 text-xs font-semibold rounded-lg shrink-0">
            <GraduationCap className="w-3.5 h-3.5 shrink-0" />
            <span>Ujian PTS/PAS</span>
          </span>
        );
      case 'WORKSHOP':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold rounded-lg shrink-0">
            <Lightbulb className="w-3.5 h-3.5 shrink-0" />
            <span>Workshop</span>
          </span>
        );
      case 'LIBUR':
        if (item.type === 'NATIONAL_HOLIDAY') {
          return (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-rose-50 text-rose-800 border border-rose-200 text-xs font-semibold rounded-lg shrink-0">
              <CalendarOff className="w-3.5 h-3.5 shrink-0" />
              <span>Libur Nasional</span>
            </span>
          );
        }
        if (item.type === 'CUTI_BERSAMA') {
          return (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-orange-50 text-orange-800 border border-orange-200 text-xs font-semibold rounded-lg shrink-0">
              <CalendarDays className="w-3.5 h-3.5 shrink-0" />
              <span>Cuti Bersama</span>
            </span>
          );
        }
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-rose-50 text-rose-800 border border-rose-200 text-xs font-semibold rounded-lg shrink-0">
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            <span>Libur Sekolah</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-cyan-50 text-cyan-800 border border-cyan-200 text-xs font-semibold rounded-lg shrink-0">
            <Megaphone className="w-3.5 h-3.5 shrink-0" />
            <span>Agenda Sekolah</span>
          </span>
        );
    }
  };

  const getTimelineStatusBadge = (item: HolidayRecord) => {
    const endDate = item.end_date && item.end_date >= item.date ? item.end_date : item.date;
    if (isHolidayRangeMatch(item, todayStr)) {
      return (
        <span className="px-2 py-0.5 bg-[#0D5C46] text-white text-xs font-semibold rounded-full">
          Hari Ini
        </span>
      );
    }
    if (endDate > todayStr) {
      return (
        <span className="px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold rounded-md">
          Akan Datang
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 bg-slate-100 text-slate-600 text-xs font-medium rounded-md">
        Terlewat
      </span>
    );
  };

  const nextUpcomingEvent = useMemo(() => {
    return holidays.find((h) => {
      const endDate = h.end_date && h.end_date >= h.date ? h.end_date : h.date;
      return endDate >= todayStr;
    });
  }, [holidays, todayStr]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/80 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-120 h-dvh sm:h-auto sm:max-h-[90vh] sm:rounded-3xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="bg-[#023246] text-white p-4 px-5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 bg-[#0D5C46] rounded-2xl flex items-center justify-center text-white shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold leading-tight truncate">
                Kalender Acara &amp; Libur
              </h3>
              <p className="text-xs text-emerald-200 font-medium truncate">
                {isLoading ? 'Menyelaraskan data...' : `${holidays.length} agenda resmi terpadu`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadHolidays(true)}
              disabled={isLoading}
              aria-label="Perbarui Kalender"
              className="w-10 h-10 flex items-center justify-center bg-white/10 hover:bg-white/20 rounded-full text-slate-200 transition-colors cursor-pointer"
              title="Perbarui Sinkronisasi"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-emerald-200' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Kalender"
              className="w-10 h-10 flex items-center justify-center bg-white/10 hover:bg-white/20 rounded-full text-slate-200 transition-colors cursor-pointer"
              title="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Search & Filter Pills */}
        <div className="p-3.5 px-4 bg-slate-50 border-b border-slate-200 space-y-2.5 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari acara, tanggal, atau kegiatan..."
              className="w-full min-h-11 pl-9 pr-9 py-2 bg-white border border-slate-200 rounded-xl text-base sm:text-sm font-medium placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus pencarian"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { key: 'ALL', label: 'Semua' },
              { key: 'AGENDA', label: 'Agenda' },
              { key: 'LIBUR', label: 'Hari Libur' },
              { key: 'RAPAT', label: 'Rapat' },
              { key: 'UPACARA', label: 'Upacara' },
              { key: 'UJIAN', label: 'Ujian' },
              { key: 'WORKSHOP', label: 'Workshop' },
            ].map((cat) => (
              <button
                key={cat.key}
                type="button"
                onClick={() => setSelectedCategory(cat.key as EventCategory)}
                className={`min-h-10 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  selectedCategory === cat.key
                    ? 'bg-[#0D5C46] text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Content List */}
        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          {isLoading && holidays.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-center space-y-2 text-slate-500">
              <div className="w-8 h-8 border-3 border-[#0D5C46] border-t-transparent rounded-full animate-spin" />
              <p className="text-sm font-semibold text-slate-700">Menyinkronkan Kalender Sekolah...</p>
              <p className="text-xs text-slate-500">Mengambil agenda resmi yang diatur oleh Admin</p>
            </div>
          ) : filteredEvents.length === 0 ? (
            <div className="py-12 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 p-6 space-y-2">
              <CalendarDays className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="font-bold text-slate-700 text-sm">Tidak Ada Agenda Ditemukan</p>
              <p className="text-xs text-slate-500 leading-relaxed max-w-xs mx-auto">
                {searchQuery
                  ? `Tidak ada agenda yang cocok dengan kata kunci "${searchQuery}".`
                  : 'Belum ada agenda pada kategori ini. Seluruh pembaruan dari Admin akan langsung muncul di sini.'}
              </p>
            </div>
          ) : (
            filteredEvents.map((evt) => {
              const isTodayInEvent = isHolidayRangeMatch(evt, todayStr);
              const effectiveEnd = evt.end_date && evt.end_date >= evt.date ? evt.end_date : evt.date;
              const isSched = isScheduleEvent(evt);
              const isOpenOverride = Boolean(evt.allow_attendance);
              const isSatClosedSched =
                isSched && !isOpenOverride && saturdayIsHoliday && doesDateRangeIncludeSaturday(evt.date, evt.end_date);

              return (
                <div
                  key={evt.id}
                  className={`p-4 bg-white rounded-2xl border transition-all space-y-2.5 ${
                    isTodayInEvent
                      ? 'border-emerald-300 ring-1 ring-emerald-400/30 bg-emerald-50/20'
                      : effectiveEnd > todayStr
                      ? 'border-slate-200'
                      : 'border-slate-100 opacity-85'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200/80 px-2 py-0.5 rounded-md">
                          <Calendar className="w-3.5 h-3.5 shrink-0" />
                          <span>{formatHolidayDateRange(evt.date, evt.end_date)}</span>
                        </span>
                        {getTimelineStatusBadge(evt)}
                      </div>
                      <h4 className="font-bold text-sm text-[#023246] leading-snug">{evt.name}</h4>
                    </div>
                    {getCategoryBadge(evt)}
                  </div>

                  {evt.description && (
                    <p className="text-sm text-slate-600 leading-relaxed">{evt.description}</p>
                  )}

                  <div className="bg-slate-50 px-3 py-2 rounded-xl border border-slate-200/80 flex items-center justify-between text-xs font-semibold">
                    {isOpenOverride ? (
                      <span className="text-[#0D5C46] flex items-center gap-1.5">
                        <CalendarCheck2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isSched
                            ? 'Pengecualian Libur · Presensi Dibuka Khusus'
                            : 'Presensi Dibuka Khusus oleh Sekolah'}
                        </span>
                      </span>
                    ) : isSatClosedSched ? (
                      <span className="text-amber-800 flex items-center gap-1.5">
                        <CalendarOff className="w-3.5 h-3.5 shrink-0" />
                        <span>Agenda di Hari Sabtu (Mengikuti Libur Sabtu)</span>
                      </span>
                    ) : isSched ? (
                      <span className="text-blue-700 flex items-center gap-1.5">
                        <Megaphone className="w-3.5 h-3.5 shrink-0" />
                        <span>Agenda Sekolah (Tetap Masuk &amp; Presensi)</span>
                      </span>
                    ) : (
                      <span className="text-rose-700 flex items-center gap-1.5">
                        <CalendarOff className="w-3.5 h-3.5 shrink-0" />
                        <span>Libur Resmi (Presensi Diliburkan)</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {/* Quick Alarm & Announcement Test Tool */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 flex items-center justify-between gap-3 text-xs mt-2">
            <div className="space-y-0.5 min-w-0">
              <h5 className="font-bold text-sm text-[#023246] truncate">
                Pengingat Audio Kalender
              </h5>
              <p className="text-xs text-slate-600 truncate">
                {nextUpcomingEvent
                  ? `Agenda terdekat: ${nextUpcomingEvent.name}`
                  : 'Uji suara pengumuman agenda sekolah'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                SoundService.playNotificationChime();
                if (nextUpcomingEvent) {
                  SpeechService.speak(
                    `Pengingat Kalender Sekolah: ${nextUpcomingEvent.name}, pada tanggal ${formatHolidayDateRange(
                      nextUpcomingEvent.date,
                      nextUpcomingEvent.end_date
                    )}.`
                  );
                } else {
                  SpeechService.speak(
                    'Pengingat KBM: Jadwal KBM dan kegiatan sekolah berjalan sesuai kalender akademik.'
                  );
                }
              }}
              className="min-h-11 px-3.5 py-2 bg-[#0D5C46] hover:bg-[#094736] text-white text-xs font-semibold rounded-xl cursor-pointer transition-colors shrink-0 flex items-center gap-1.5"
            >
              <Volume2 className="w-4 h-4 shrink-0" />
              <span>Uji Suara</span>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="p-3.5 px-4 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-11 bg-[#023246] hover:bg-slate-900 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer flex items-center justify-center"
          >
            Tutup Kalender
          </button>
        </div>
      </div>
    </div>
  );
};
