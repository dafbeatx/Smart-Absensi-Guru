import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  AlertTriangle,
  Ban,
  Building2,
  Calendar,
  CalendarCheck2,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Landmark,
  LayoutGrid,
  Lightbulb,
  List,
  Loader2,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import { ProviderFactory } from '../../../providers/provider-factory';
import { useToastStore } from '../../../store/useToastStore';
import { useAuthStore } from '../../../store/useAuthStore';
import { useSettingsStore } from '../../../store/useSettingsStore';
import { NotificationService } from '../../../services/notification-permission.service';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import type { HolidayRecord, HolidayType } from '../../../types/database.types';
import {
  doesDateRangeIncludeSaturday,
  doesDateRangeIncludeWeekend,
  formatHolidayDateRange,
  getIsoDateDayOfWeek,
  getTodayDateInJakarta,
  getUpcomingSaturdaysWib,
  isHolidayRangeMatch,
  isOfficialHolidayEntry,
} from '../../../utils/time.utils';

const DAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] as const;

export const AcademicCalendarManagement: React.FC = () => {
  const { token } = useAuthStore();
  const { showToast } = useToastStore();
  const { settings } = useSettingsStore();
  const saturdayIsHoliday = settings?.saturday_is_holiday !== false;

  const [holidays, setHolidays] = useState<HolidayRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [viewMode, setViewMode] = useState<'CALENDAR' | 'LIST'>('CALENDAR');

  const todayWib = getTodayDateInJakarta();
  const [initialYear, initialMonth] = todayWib.split('-').map(Number);

  // Month navigation for Grid view (0 = Jan, 11 = Dec)
  const [currentYear, setCurrentYear] = useState<number>(initialYear || 2026);
  const [currentMonth, setCurrentMonth] = useState<number>(
    Number.isFinite(initialMonth) ? initialMonth - 1 : new Date().getMonth()
  );

  // Search & Filters for List view
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<string>('ALL');

  // Modals state
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingHoliday, setEditingHoliday] = useState<HolidayRecord | null>(null);

  // Form Fields
  const [formData, setFormData] = useState<{
    date: string;
    end_date: string;
    name: string;
    category_type: 'HOLIDAY' | 'SCHEDULE';
    is_holiday: boolean;
    allow_attendance: boolean;
    type: HolidayType;
    description: string;
  }>({
    date: todayWib,
    end_date: todayWib,
    name: '',
    category_type: 'HOLIDAY',
    is_holiday: true,
    allow_attendance: false,
    type: 'NATIONAL_HOLIDAY',
    description: '',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Delete modal state
  const [deletingHoliday, setDeletingHoliday] = useState<HolidayRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Exclude-Saturday quick modal state
  const upcomingSaturdays = useMemo(() => getUpcomingSaturdaysWib(4, todayWib), [todayWib]);
  const defaultNextSaturday = upcomingSaturdays[0]?.dateIso || todayWib;
  const [isSaturdayModalOpen, setIsSaturdayModalOpen] = useState(false);
  const [satExcludeDate, setSatExcludeDate] = useState<string>(defaultNextSaturday);
  const [satExcludeName, setSatExcludeName] = useState<string>('Masuk Khusus Hari Sabtu');
  const [satExcludeType, setSatExcludeType] = useState<HolidayType>('OTHER');
  const [satExcludeDesc, setSatExcludeDesc] = useState<string>('');
  const [isSavingSatExclude, setIsSavingSatExclude] = useState(false);

  const saturdayExceptions = useMemo(
    () =>
      holidays
        .filter((h) => Boolean(h.allow_attendance) && doesDateRangeIncludeSaturday(h.date, h.end_date))
        .sort((a, b) => a.date.localeCompare(b.date)),
    [holidays]
  );

  const upcomingSaturdayExceptions = useMemo(
    () =>
      saturdayExceptions.filter((h) => {
        const effEnd = h.end_date && h.end_date >= h.date ? h.end_date : h.date;
        return effEnd >= todayWib;
      }),
    [saturdayExceptions, todayWib]
  );

  const selectedSatDayOfWeek = useMemo(() => getIsoDateDayOfWeek(satExcludeDate), [satExcludeDate]);
  const isSelectedDateSaturday = selectedSatDayOfWeek === 6;

  const existingEntriesOnSelectedSat = useMemo(
    () => (satExcludeDate ? holidays.filter((h) => isHolidayRangeMatch(h, satExcludeDate)) : []),
    [holidays, satExcludeDate]
  );
  const activeOpenEntryOnSelectedSat = useMemo(
    () => existingEntriesOnSelectedSat.find((h) => Boolean(h.allow_attendance)) || null,
    [existingEntriesOnSelectedSat]
  );
  const closedEntryOnSelectedSat = useMemo(
    () => existingEntriesOnSelectedSat.find((h) => !h.allow_attendance) || null,
    [existingEntriesOnSelectedSat]
  );

  const dispatchCalendarSyncEvents = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('smart_absensi_holidays_updated'));
      window.dispatchEvent(new Event('smart_absensi_records_updated'));
      window.dispatchEvent(new Event('smart_absensi_settings_updated'));
    }
  };

  const fetchHolidays = useCallback(
    async (forceRefresh = false) => {
      setIsLoading(true);
      try {
        const provider = ProviderFactory.getProvider();
        const list = await provider.getHolidays(token || undefined, forceRefresh);
        setHolidays(list || []);
      } catch (err) {
        console.error('Error fetching holidays:', err);
        showToast('error', 'Gagal Memuat Kalender', 'Gagal mengambil data kalender akademik.');
      } finally {
        setIsLoading(false);
      }
    },
    [token, showToast]
  );

  useEffect(() => {
    void fetchHolidays(false);
  }, [fetchHolidays]);

  const handleOpenAdd = (defaultDate?: string, defaultCategory: 'HOLIDAY' | 'SCHEDULE' = 'HOLIDAY') => {
    const start = defaultDate || getTodayDateInJakarta();
    setEditingHoliday(null);
    setFormData({
      date: start,
      end_date: start,
      name: '',
      category_type: defaultCategory,
      is_holiday: defaultCategory === 'HOLIDAY',
      allow_attendance: false,
      type: defaultCategory === 'HOLIDAY' ? 'NATIONAL_HOLIDAY' : 'RAPAT',
      description: '',
    });
    setIsFormModalOpen(true);
  };

  const handleOpenEdit = (item: HolidayRecord) => {
    setEditingHoliday(item);
    const isSchedule = !isOfficialHolidayEntry(item);
    const resolvedEnd = item.end_date && item.end_date >= item.date ? item.end_date : item.date;

    setFormData({
      date: item.date,
      end_date: resolvedEnd,
      name: item.name,
      category_type: item.category_type || (isSchedule ? 'SCHEDULE' : 'HOLIDAY'),
      is_holiday: item.is_holiday !== undefined ? item.is_holiday : !isSchedule,
      allow_attendance: Boolean(item.allow_attendance),
      type: item.type,
      description: item.description || '',
    });
    setIsFormModalOpen(true);
  };

  const handleStartDateChange = (newStart: string) => {
    setFormData((prev) => {
      const shouldSyncEnd = !prev.end_date || prev.end_date === prev.date || prev.end_date < newStart;
      return {
        ...prev,
        date: newStart,
        end_date: shouldSyncEnd ? newStart : prev.end_date,
      };
    });
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.date || !formData.name.trim()) {
      showToast('error', 'Input Tidak Lengkap', 'Tanggal mulai dan nama acara atau libur wajib diisi.');
      return;
    }

    const effectiveEndDate = formData.end_date?.trim() || formData.date;
    if (effectiveEndDate < formData.date) {
      showToast(
        'error',
        'Rentang Tanggal Tidak Valid',
        'Tanggal selesai tidak boleh lebih awal daripada tanggal mulai.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const provider = ProviderFactory.getProvider();
      const isHolidayCategory = formData.category_type === 'HOLIDAY';
      const payload: Omit<HolidayRecord, 'id' | 'created_at'> = {
        date: formData.date,
        end_date: effectiveEndDate,
        name: formData.name.trim(),
        type: formData.type,
        category_type: formData.category_type,
        is_holiday: isHolidayCategory,
        allow_attendance: Boolean(formData.allow_attendance),
        description: formData.description.trim() || undefined,
      };

      if (editingHoliday) {
        await provider.updateHoliday(editingHoliday.id, payload, token || undefined);
        showToast(
          'success',
          'Perubahan Disimpan',
          `"${formData.name}" (${formatHolidayDateRange(formData.date, effectiveEndDate)}) berhasil diperbarui.`
        );
      } else {
        await provider.createHoliday(payload, token || undefined);
        NotificationService.notifySchoolEvent(
          formData.name,
          formatHolidayDateRange(formData.date, effectiveEndDate),
          formData.description
        );
        showToast(
          'success',
          isHolidayCategory ? 'Hari Libur Ditambahkan' : 'Agenda Ditambahkan',
          `"${formData.name}" (${formatHolidayDateRange(formData.date, effectiveEndDate)}) berhasil disimpan.`
        );
      }
      setIsFormModalOpen(false);
      await fetchHolidays(true);
      dispatchCalendarSyncEvents();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan data kalender';
      showToast('error', 'Gagal Menyimpan', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const canToggleAttendance = (item: HolidayRecord): boolean =>
    isOfficialHolidayEntry(item) ||
    doesDateRangeIncludeWeekend(item.date, item.end_date) ||
    Boolean(item.allow_attendance);

  const handleToggleAttendance = async (item: HolidayRecord) => {
    if (!canToggleAttendance(item) || togglingId === item.id) return;
    const isOfficial = isOfficialHolidayEntry(item);
    const nextValue = !item.allow_attendance;
    setTogglingId(item.id);
    try {
      const provider = ProviderFactory.getProvider();
      let updated: HolidayRecord;
      if (provider.toggleHolidayAttendance) {
        updated = await provider.toggleHolidayAttendance(item.id, nextValue, token || undefined);
      } else {
        updated = await provider.updateHoliday(
          item.id,
          { allow_attendance: nextValue },
          token || undefined
        );
      }
      setHolidays((prev) => prev.map((h) => (h.id === item.id ? { ...h, ...updated, allow_attendance: nextValue } : h)));
      showToast(
        nextValue ? 'success' : 'info',
        nextValue
          ? isOfficial
            ? 'Presensi Saat Libur Dibuka'
            : 'Pengecualian Libur Sabtu Aktif'
          : isOfficial
            ? 'Presensi Saat Libur Ditutup'
            : 'Pengecualian Libur Sabtu Dimatikan',
        nextValue
          ? `Guru diizinkan melakukan presensi pada "${item.name}".`
          : `Presensi kembali mengikuti jadwal libur standar untuk "${item.name}".`
      );
      dispatchCalendarSyncEvents();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal mengubah status presensi kalender.';
      showToast('error', 'Gagal Mengubah Status', msg);
    } finally {
      setTogglingId(null);
    }
  };

  const handleOpenSaturdayModal = (prefillDate?: string) => {
    const target = prefillDate && getIsoDateDayOfWeek(prefillDate) === 6 ? prefillDate : defaultNextSaturday;
    setSatExcludeDate(target);
    setSatExcludeName('Masuk Khusus Hari Sabtu');
    setSatExcludeType('OTHER');
    setSatExcludeDesc('');
    setIsSaturdayModalOpen(true);
  };

  const handleSaveSaturdayExclusion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSelectedDateSaturday) {
      showToast('error', 'Tanggal Bukan Hari Sabtu', 'Pilih tanggal yang jatuh pada hari Sabtu.');
      return;
    }

    setIsSavingSatExclude(true);
    try {
      const provider = ProviderFactory.getProvider();

      if (activeOpenEntryOnSelectedSat) {
        // Already open -> no duplicate needed
        showToast(
          'info',
          'Sudah Dikecualikan',
          `Presensi pada ${formatHolidayDateRange(satExcludeDate)} sudah aktif.`
        );
        setIsSavingSatExclude(false);
        return;
      }

      if (closedEntryOnSelectedSat) {
        // Upgrade existing entry on that Saturday to allow_attendance = true (no duplicate row)
        if (provider.toggleHolidayAttendance) {
          await provider.toggleHolidayAttendance(closedEntryOnSelectedSat.id, true, token || undefined);
        } else {
          await provider.updateHoliday(
            closedEntryOnSelectedSat.id,
            { allow_attendance: true },
            token || undefined
          );
        }
        showToast(
          'success',
          'Hari Sabtu Dikecualikan',
          `Presensi dibuka pada ${formatHolidayDateRange(satExcludeDate)} untuk "${closedEntryOnSelectedSat.name}".`
        );
      } else {
        const cleanName = satExcludeName.trim() || 'Masuk Khusus Hari Sabtu';
        await provider.createHoliday(
          {
            date: satExcludeDate,
            end_date: satExcludeDate,
            name: cleanName,
            type: satExcludeType,
            category_type: 'SCHEDULE',
            is_holiday: false,
            allow_attendance: true,
            description: satExcludeDesc.trim() || 'Pengecualian khusus hari Sabtu (presensi guru dibuka).',
          },
          token || undefined
        );
        showToast(
          'success',
          'Hari Sabtu Dikecualikan',
          `Presensi guru resmi dibuka khusus pada ${formatHolidayDateRange(satExcludeDate)}.`
        );
      }

      await fetchHolidays(true);
      dispatchCalendarSyncEvents();
      setIsSaturdayModalOpen(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan pengecualian hari Sabtu.';
      showToast('error', 'Gagal Menyimpan', msg);
    } finally {
      setIsSavingSatExclude(false);
    }
  };

  const handleRequestDeleteFromEdit = () => {
    if (!editingHoliday) return;
    const target = editingHoliday;
    setIsFormModalOpen(false);
    setDeletingHoliday(target);
  };

  const handleDeleteConfirm = async () => {
    if (!deletingHoliday) return;
    setIsDeleting(true);
    try {
      const provider = ProviderFactory.getProvider();
      await provider.deleteHoliday(deletingHoliday.id, token || undefined);
      showToast('info', 'Data Dihapus', `"${deletingHoliday.name}" telah dihapus dari kalender.`);
      setDeletingHoliday(null);
      await fetchHolidays(true);
      dispatchCalendarSyncEvents();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menghapus data kalender';
      showToast('error', 'Gagal Menghapus', msg);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleLoadPresets = async () => {
    try {
      localStorage.removeItem('smart_absensi_holidays');
      await fetchHolidays(true);
      dispatchCalendarSyncEvents();
      showToast(
        'success',
        'Kalender Disinkronkan',
        'Data kalender akademik, jadwal agenda, dan hari libur telah diperbarui.'
      );
    } catch (err) {
      showToast('error', 'Gagal Menyinkronkan', String(err));
    }
  };

  // Helper formatting for holiday type badges (0 Unicode emoji)
  const getTypeBadge = (item: HolidayRecord) => {
    if (item.name.toLowerCase().includes('gajian') || item.name.toLowerCase().includes('gaji')) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-950 border border-emerald-300">
          <Wallet className="w-3.5 h-3.5 shrink-0" />
          <span>Hari Gajian</span>
        </span>
      );
    }

    const isSchedule = !isOfficialHolidayEntry(item);

    switch (item.type) {
      case 'NATIONAL_HOLIDAY':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-800 border border-red-200">
            <CalendarOff className="w-3.5 h-3.5 shrink-0" />
            <span>Libur Nasional</span>
          </span>
        );
      case 'SCHOOL_HOLIDAY':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-800 border border-slate-200">
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            <span>Libur Sekolah</span>
          </span>
        );
      case 'CUTI_BERSAMA':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
            <CalendarDays className="w-3.5 h-3.5 shrink-0" />
            <span>Cuti Bersama</span>
          </span>
        );
      case 'RAPAT':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200">
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span>Rapat Guru</span>
          </span>
        );
      case 'UJIAN':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200">
            <GraduationCap className="w-3.5 h-3.5 shrink-0" />
            <span>Ujian PTS/PAS</span>
          </span>
        );
      case 'UPACARA':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
            <Landmark className="w-3.5 h-3.5 shrink-0" />
            <span>Upacara</span>
          </span>
        );
      case 'WORKSHOP':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-cyan-50 text-cyan-800 border border-cyan-200">
            <Lightbulb className="w-3.5 h-3.5 shrink-0" />
            <span>Workshop</span>
          </span>
        );
      case 'OTHER':
      default:
        return isSchedule ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200">
            <Megaphone className="w-3.5 h-3.5 shrink-0" />
            <span>Agenda Sekolah</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-800 border border-slate-200">
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            <span>Libur Khusus</span>
          </span>
        );
    }
  };

  // Helper formatting for operational attendance impact badge
  const getAttendanceImpactBadge = (item: HolidayRecord) => {
    const isSchedule = !isOfficialHolidayEntry(item);
    const touchesSaturday = doesDateRangeIncludeSaturday(item.date, item.end_date);

    if (item.allow_attendance) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
          <CalendarCheck2 className="w-3.5 h-3.5 shrink-0" />
          <span>
            {isSchedule ? 'Sabtu/Libur Dikecualikan (Presensi ON)' : 'Presensi Dibuka Khusus (ON)'}
          </span>
        </span>
      );
    }
    if (isSchedule) {
      if (touchesSaturday && saturdayIsHoliday) {
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
            <Ban className="w-3.5 h-3.5 shrink-0" />
            <span>Agenda di Hari Sabtu (Presensi Libur OFF)</span>
          </span>
        );
      }
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Tetap Masuk (Presensi Aktif)</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-red-50 text-red-700 border border-red-200">
        <Ban className="w-3.5 h-3.5 shrink-0" />
        <span>Presensi Diliburkan (OFF)</span>
      </span>
    );
  };

  // Filtering for List view
  const filteredHolidays = holidays.filter((h) => {
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      h.name.toLowerCase().includes(q) ||
      h.date.includes(q) ||
      (h.end_date && h.end_date.includes(q));

    const isSchedule = !isOfficialHolidayEntry(h);

    let matchesType = true;
    if (filterType === 'ONLY_HOLIDAY') {
      matchesType = !isSchedule;
    } else if (filterType === 'ONLY_SCHEDULE') {
      matchesType = isSchedule;
    } else if (filterType !== 'ALL') {
      matchesType = h.type === filterType;
    }

    return matchesSearch && matchesType;
  });

  const monthNames = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];

  const getDaysInMonth = (year: number, month: number) => {
    return new Date(year, month + 1, 0).getDate();
  };

  const getFirstDayOfWeek = (year: number, month: number) => {
    const day = new Date(year, month, 1).getDay();
    return day === 0 ? 6 : day - 1;
  };

  const daysInMonth = getDaysInMonth(currentYear, currentMonth);
  const firstDay = getFirstDayOfWeek(currentYear, currentMonth);

  const pickCellHoliday = (dateIso: string): HolidayRecord | undefined => {
    const matches = holidays.filter((h) => isHolidayRangeMatch(h, dateIso));
    if (matches.length === 0) return undefined;
    return (
      matches.find((h) => isOfficialHolidayEntry(h) && h.allow_attendance === true) ||
      matches.find((h) => isOfficialHolidayEntry(h)) ||
      matches[0]
    );
  };

  const monthPrefix = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`;
  const monthEventCount = holidays.filter((h) => {
    const startMonth = h.date.slice(0, 7);
    const endMonth = (h.end_date && h.end_date >= h.date ? h.end_date : h.date).slice(0, 7);
    return startMonth <= monthPrefix && endMonth >= monthPrefix;
  }).length;

  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear((y) => y - 1);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear((y) => y + 1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  return (
    <div className="bg-white rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-card space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 text-emerald-800 font-semibold text-xs rounded-full border border-emerald-200">
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            <span>Terintegrasi Seluruh Guru &amp; Sekolah</span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900">
            Kalender Akademik &amp; Hari Libur
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Kelola hari libur nasional, rentang libur semester, izin presensi saat libur, dan agenda resmi sekolah.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleLoadPresets}
            className="min-h-11 text-xs py-2 px-3.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold rounded-xl border border-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 shrink-0" />
            <span>Segarkan Kalender</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenSaturdayModal()}
            className="min-h-11 text-xs sm:text-sm py-2 px-3.5 bg-emerald-50 hover:bg-emerald-100 text-[#0D5C46] font-semibold rounded-xl border border-emerald-200 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <CalendarCheck2 className="w-4 h-4 shrink-0" />
            <span>Kecualikan Hari Sabtu</span>
            {upcomingSaturdayExceptions.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#0D5C46] text-white text-[11px] font-bold tabular-nums leading-none">
                {upcomingSaturdayExceptions.length}
              </span>
            )}
          </button>

          <Button
            variant="primary"
            onClick={() => handleOpenAdd()}
            className="min-h-11 text-xs sm:text-sm px-4 flex items-center gap-1.5 bg-[#0D5C46] hover:bg-[#094736]"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Tambah Kalender</span>
          </Button>
        </div>
      </div>

      {/* Strip Status Sabtu & Pengecualian Aktif */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-3 rounded-2xl bg-emerald-50/60 border border-emerald-200/80">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-900">
              Status Hari Sabtu: {saturdayIsHoliday ? 'Libur Rutin' : 'Masuk Normal'}
            </span>
            {upcomingSaturdayExceptions.length > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-[#0D5C46] text-white">
                {upcomingSaturdayExceptions.length} Sabtu dikecualikan
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            {upcomingSaturdayExceptions.length > 0
              ? `Presensi dibuka khusus pada: ${upcomingSaturdayExceptions
                  .slice(0, 3)
                  .map((ex) => formatHolidayDateRange(ex.date, ex.end_date))
                  .join(', ')}${upcomingSaturdayExceptions.length > 3 ? ` (+${upcomingSaturdayExceptions.length - 3} lainnya)` : ''}.`
              : saturdayIsHoliday
                ? 'Semua hari Sabtu otomatis libur kecuali tanggal Sabtu yang Anda kecualikan di kalender.'
                : 'Sabtu rutin diset masuk di Pengaturan Sistem.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => handleOpenSaturdayModal()}
          className="min-h-10 px-3.5 py-2 rounded-xl bg-white hover:bg-emerald-100/70 text-[#0D5C46] border border-emerald-300 text-xs font-semibold shrink-0 transition-colors cursor-pointer"
        >
          Kelola Pengecualian Sabtu
        </button>
      </div>

      {/* View Selector & Summary */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-200/80">
        <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setViewMode('CALENDAR')}
            className={`flex-1 sm:flex-none min-h-11 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              viewMode === 'CALENDAR'
                ? 'bg-[#0D5C46] text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <LayoutGrid className="w-4 h-4 shrink-0" />
            <span>Grid Kalender</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('LIST')}
            className={`flex-1 sm:flex-none min-h-11 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              viewMode === 'LIST'
                ? 'bg-[#0D5C46] text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <List className="w-4 h-4 shrink-0" />
            <span>Daftar ({holidays.length})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 font-medium">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" /> Libur Tutup
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" /> Libur (Presensi ON)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" /> Agenda (Tetap Masuk)
          </span>
        </div>
      </div>

      {/* Mode 1: Interactive Grid Calendar */}
      {viewMode === 'CALENDAR' && (
        <div className="space-y-4">
          {/* Calendar Month Header Controller */}
          <div className="flex items-center justify-between bg-[#023246] text-white p-3 sm:p-4 rounded-2xl shadow-sm gap-2">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Bulan Sebelumnya"
              className="min-h-11 px-3 hover:bg-white/10 rounded-xl transition-colors font-semibold text-xs sm:text-sm cursor-pointer flex items-center gap-1"
            >
              <ChevronLeft className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Sebelumnya</span>
            </button>
            <div className="text-center min-w-0">
              <h3 className="text-sm sm:text-base font-bold tracking-wide">
                {monthNames[currentMonth]} {currentYear}
              </h3>
              <p className="text-xs text-emerald-200 font-medium mt-0.5">
                {monthEventCount} agenda atau libur di bulan ini
              </p>
            </div>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Bulan Berikutnya"
              className="min-h-11 px-3 hover:bg-white/10 rounded-xl transition-colors font-semibold text-xs sm:text-sm cursor-pointer flex items-center gap-1"
            >
              <span className="hidden sm:inline">Berikutnya</span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </button>
          </div>

          {/* Days of Week Header */}
          <div className="grid grid-cols-7 gap-1 text-center font-bold text-xs text-slate-600 bg-slate-100 p-2 rounded-xl">
            <span>Sen</span>
            <span>Sel</span>
            <span>Rab</span>
            <span>Kam</span>
            <span>Jum</span>
            <span className="text-amber-700">Sab</span>
            <span className="text-red-600">Min</span>
          </div>

          {/* Grid Cells */}
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {Array.from({ length: firstDay }).map((_, idx) => (
              <div key={`empty-${idx}`} className="min-h-20 sm:min-h-24 bg-slate-50/50 rounded-xl border border-slate-100 opacity-30" />
            ))}

            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const dayNum = idx + 1;
              const monthStr = String(currentMonth + 1).padStart(2, '0');
              const dayStr = String(dayNum).padStart(2, '0');
              const dateIso = `${currentYear}-${monthStr}-${dayStr}`;

              const isSunday = (firstDay + idx) % 7 === 6;
              const isSaturday = (firstDay + idx) % 7 === 5;
              const holiday = pickCellHoliday(dateIso);
              const isSchedule = holiday ? !isOfficialHolidayEntry(holiday) : false;
              const isOpenOverride = Boolean(holiday && holiday.allow_attendance);
              const isSaturdayClosedSchedule = Boolean(holiday && isSchedule && !isOpenOverride && isSaturday && saturdayIsHoliday);

              return (
                <button
                  type="button"
                  key={dateIso}
                  onClick={() => {
                    if (holiday) {
                      handleOpenEdit(holiday);
                    } else if (isSaturday && saturdayIsHoliday) {
                      handleOpenSaturdayModal(dateIso);
                    } else {
                      handleOpenAdd(dateIso);
                    }
                  }}
                  className={`min-h-20 sm:min-h-24 p-1.5 sm:p-2 rounded-xl border transition-all cursor-pointer flex flex-col justify-between text-left group ${
                    holiday
                      ? isOpenOverride
                        ? 'bg-emerald-50/90 border-emerald-300 hover:border-emerald-500'
                        : isSaturdayClosedSchedule
                        ? 'bg-amber-50/70 border-amber-200 hover:border-amber-400'
                        : isSchedule
                        ? 'bg-blue-50/80 border-blue-200 hover:border-blue-400'
                        : holiday.type === 'CUTI_BERSAMA'
                        ? 'bg-amber-50/80 border-amber-200 hover:border-amber-400'
                        : 'bg-red-50/80 border-red-200 hover:border-red-400'
                      : isSunday
                      ? 'bg-red-50/30 border-slate-100 hover:bg-slate-50'
                      : isSaturday
                      ? 'bg-amber-50/20 border-slate-100 hover:bg-slate-50'
                      : 'bg-white border-slate-100 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex justify-between items-start w-full">
                    <span
                      className={`text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center ${
                        holiday
                          ? isOpenOverride
                            ? 'bg-[#0D5C46] text-white'
                            : isSchedule
                            ? 'bg-blue-600 text-white'
                            : 'bg-white shadow-xs text-slate-900'
                          : isSunday
                          ? 'text-red-600'
                          : isSaturday
                          ? 'text-amber-700'
                          : 'text-slate-700'
                      }`}
                    >
                      {dayNum}
                    </span>
                    {holiday && (
                      <Pencil className="w-3 h-3 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                    )}
                  </div>

                  {holiday ? (
                    <div className="space-y-0.5 mt-1 w-full">
                      <p className="text-[11px] font-bold text-slate-900 leading-tight line-clamp-2">
                        {holiday.name}
                      </p>
                      <p className="text-[10px] font-semibold hidden sm:block">
                        {isOpenOverride ? (
                          <span className="text-[#0D5C46]">
                            {isSaturday ? 'Sabtu Masuk ON' : 'Presensi ON'}
                          </span>
                        ) : isSaturdayClosedSchedule ? (
                          <span className="text-amber-800">Sabtu Libur</span>
                        ) : isSchedule ? (
                          <span className="text-blue-700">Tetap Masuk</span>
                        ) : (
                          <span className="text-red-600">Libur Resmi</span>
                        )}
                      </p>
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity font-medium hidden sm:inline">
                      {isSaturday && saturdayIsHoliday ? '+ Buka Sabtu' : '+ Agenda'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Mode 2: List View */}
      {viewMode === 'LIST' && (
        <div className="space-y-4">
          {/* Search & Filter Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              placeholder="Cari acara, hari libur, atau tanggal..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />

            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              aria-label="Filter Kategori Kalender"
              className="w-full min-h-11 text-base sm:text-sm font-semibold px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-[#0D5C46] cursor-pointer"
            >
              <option value="ALL">Semua Kalender ({holidays.length})</option>
              <option value="ONLY_HOLIDAY">Hari Libur Saja</option>
              <option value="ONLY_SCHEDULE">Jadwal Agenda Saja</option>
              <option value="NATIONAL_HOLIDAY">Libur Nasional</option>
              <option value="SCHOOL_HOLIDAY">Libur Sekolah</option>
              <option value="CUTI_BERSAMA">Cuti Bersama</option>
              <option value="RAPAT">Rapat Guru</option>
              <option value="UJIAN">Ujian PTS/PAS</option>
              <option value="UPACARA">Upacara</option>
              <option value="WORKSHOP">Workshop</option>
            </select>
          </div>

          {isLoading ? (
            <div className="p-8 text-center bg-slate-50 rounded-2xl text-sm font-medium text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#0D5C46]" />
              <span>Memuat data kalender...</span>
            </div>
          ) : filteredHolidays.length > 0 ? (
            <>
              {/* Mobile Cards (< 768px) */}
              <div className="md:hidden space-y-3">
                {filteredHolidays.map((item) => {
                  const isOfficialHoliday = isOfficialHolidayEntry(item);
                  const isToggleable = canToggleAttendance(item);
                  const isOpen = Boolean(item.allow_attendance);
                  const isBusy = togglingId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <p className="text-xs font-semibold text-slate-600">
                            {formatHolidayDateRange(item.date, item.end_date)}
                          </p>
                          <h3 className="text-sm font-bold text-slate-900 leading-snug">
                            {item.name}
                          </h3>
                        </div>
                        <div className="shrink-0">{getTypeBadge(item)}</div>
                      </div>

                      {item.description && (
                        <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>
                      )}

                      <div>{getAttendanceImpactBadge(item)}</div>

                      {isToggleable && (
                        <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-800">
                              {isOfficialHoliday
                                ? 'Buka Presensi Saat Libur'
                                : 'Kecualikan Libur Sabtu / Akhir Pekan'}
                            </p>
                            <p className="text-xs text-slate-600">
                              {isOpen
                                ? 'ON — Guru dapat absen'
                                : isOfficialHoliday
                                  ? 'OFF — Presensi masuk ditutup'
                                  : 'OFF — Mengikuti libur akhir pekan'}
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isOpen}
                            aria-label={`Buka presensi saat ${item.name}`}
                            disabled={isBusy}
                            onClick={() => void handleToggleAttendance(item)}
                            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-60 ${
                              isOpen ? 'bg-[#0D5C46]' : 'bg-slate-300'
                            }`}
                          >
                            <span
                              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                                isOpen ? 'translate-x-6' : 'translate-x-1'
                              }`}
                            />
                          </button>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(item)}
                          className="min-h-11 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5 shrink-0" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingHoliday(item)}
                          className="min-h-11 px-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table (>= 768px) */}
              <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#023246] text-white font-semibold">
                    <tr>
                      <th className="py-3 px-4">Rentang Tanggal</th>
                      <th className="py-3 px-4">Nama Acara / Libur</th>
                      <th className="py-3 px-4">Kategori</th>
                      <th className="py-3 px-4">Dampak Presensi</th>
                      <th className="py-3 px-4 text-center">Buka Saat Libur</th>
                      <th className="py-3 px-4 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white font-medium">
                    {filteredHolidays.map((item) => {
                      const isToggleable = canToggleAttendance(item);
                      const isOpen = Boolean(item.allow_attendance);
                      const isBusy = togglingId === item.id;
                      return (
                        <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                            {formatHolidayDateRange(item.date, item.end_date)}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-bold text-slate-900">{item.name}</p>
                            {item.description && (
                              <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{item.description}</p>
                            )}
                          </td>
                          <td className="py-3 px-4">{getTypeBadge(item)}</td>
                          <td className="py-3 px-4">{getAttendanceImpactBadge(item)}</td>
                          <td className="py-3 px-4 text-center">
                            {isToggleable ? (
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={isOpen}
                                  aria-label={`Buka presensi saat ${item.name}`}
                                  disabled={isBusy}
                                  onClick={() => void handleToggleAttendance(item)}
                                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-60 ${
                                    isOpen ? 'bg-[#0D5C46]' : 'bg-slate-300'
                                  }`}
                                >
                                  <span
                                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                                      isOpen ? 'translate-x-6' : 'translate-x-1'
                                    }`}
                                  />
                                </button>
                                <span className={`text-xs font-semibold ${isOpen ? 'text-[#0D5C46]' : 'text-slate-500'}`}>
                                  {isOpen ? 'ON' : 'OFF'}
                                </span>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(item)}
                                className="min-h-9 px-2.5 py-1 bg-amber-50 text-amber-800 hover:bg-amber-100 font-semibold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1"
                              >
                                <Pencil className="w-3.5 h-3.5 shrink-0" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingHoliday(item)}
                                className="min-h-9 px-2.5 py-1 bg-red-50 text-red-700 hover:bg-red-100 font-semibold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                <span>Hapus</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="p-8 text-center bg-slate-50 rounded-2xl space-y-2 border border-slate-200">
              <CalendarDays className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="font-bold text-slate-800 text-sm">Tidak Ada Data Kalender</p>
              <p className="text-xs text-slate-500">
                Tidak ada jadwal atau libur yang sesuai dengan pencarian atau filter.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Holiday & Schedule Modal */}
      <Modal
        isOpen={isFormModalOpen}
        onClose={() => setIsFormModalOpen(false)}
        title={editingHoliday ? 'Edit Kalender / Agenda Sekolah' : 'Tambah Kalender / Agenda Baru'}
        mobileFullscreen
      >
        <form onSubmit={handleSubmitForm} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-800">
              Pilih Jenis Entri Kalender
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Mode 1: Schedule */}
              <button
                type="button"
                onClick={() =>
                  setFormData((prev) => ({
                    ...prev,
                    category_type: 'SCHEDULE',
                    is_holiday: false,
                    allow_attendance: false,
                    type:
                      prev.type === 'NATIONAL_HOLIDAY' ||
                      prev.type === 'SCHOOL_HOLIDAY' ||
                      prev.type === 'CUTI_BERSAMA'
                        ? 'RAPAT'
                        : prev.type,
                  }))
                }
                className={`min-h-11 p-3.5 rounded-2xl border text-left flex flex-col justify-between transition-all cursor-pointer ${
                  formData.category_type === 'SCHEDULE'
                    ? 'bg-blue-50/90 border-blue-400 ring-2 ring-blue-300'
                    : 'bg-white hover:bg-slate-50 border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5">
                    <Megaphone className="w-4 h-4 text-blue-700 shrink-0" />
                    <span className="text-sm font-bold text-blue-950">Jadwal Agenda</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Rapat, ujian, upacara, atau workshop sekolah.
                  </p>
                </div>
                <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 bg-blue-100/80 px-2 py-0.5 rounded-md w-fit">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Tetap Masuk &amp; Presensi</span>
                </span>
              </button>

              {/* Mode 2: Holiday */}
              <button
                type="button"
                onClick={() =>
                  setFormData((prev) => ({
                    ...prev,
                    category_type: 'HOLIDAY',
                    is_holiday: true,
                    type:
                      prev.type === 'RAPAT' ||
                      prev.type === 'UJIAN' ||
                      prev.type === 'UPACARA' ||
                      prev.type === 'WORKSHOP'
                        ? 'NATIONAL_HOLIDAY'
                        : prev.type,
                  }))
                }
                className={`min-h-11 p-3.5 rounded-2xl border text-left flex flex-col justify-between transition-all cursor-pointer ${
                  formData.category_type === 'HOLIDAY'
                    ? 'bg-red-50/90 border-red-400 ring-2 ring-red-300'
                    : 'bg-white hover:bg-slate-50 border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-center gap-1.5">
                    <CalendarOff className="w-4 h-4 text-red-700 shrink-0" />
                    <span className="text-sm font-bold text-red-950">Hari Libur</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Tanggal merah, libur semester, atau cuti bersama.
                  </p>
                </div>
                <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-red-700 bg-red-100/80 px-2 py-0.5 rounded-md w-fit">
                  <Ban className="w-3.5 h-3.5 shrink-0" />
                  <span>Presensi Diliburkan (Default)</span>
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Tanggal Mulai"
              type="date"
              required
              value={formData.date}
              onChange={(e) => handleStartDateChange(e.target.value)}
            />
            <Input
              label="Tanggal Selesai"
              type="date"
              required
              min={formData.date}
              value={formData.end_date}
              onChange={(e) => setFormData((prev) => ({ ...prev, end_date: e.target.value }))}
            />
          </div>

          <Input
            label={
              formData.category_type === 'SCHEDULE'
                ? 'Nama Acara / Agenda Sekolah'
                : 'Nama Hari Libur Resmi'
            }
            type="text"
            required
            placeholder={
              formData.category_type === 'SCHEDULE'
                ? 'Contoh: Rapat Pleno Dewan Guru / Pekan UTS'
                : 'Contoh: Libur Semester Ganjil / Cuti Bersama'
            }
            value={formData.name}
            onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
          />

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              {formData.category_type === 'SCHEDULE'
                ? 'Kategori Agenda Acara'
                : 'Kategori Hari Libur'}
            </label>
            <select
              value={formData.type}
              onChange={(e) => setFormData((prev) => ({ ...prev, type: e.target.value as HolidayType }))}
              className="w-full min-h-11 text-base sm:text-sm font-semibold px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-[#0D5C46] cursor-pointer"
            >
              {formData.category_type === 'SCHEDULE' ? (
                <>
                  <option value="RAPAT">Rapat Dinas / Koordinasi Dewan Guru</option>
                  <option value="UJIAN">Pekan Ujian Sekolah (UTS / PTS / PAS / PAT)</option>
                  <option value="UPACARA">Upacara Bendera / Peringatan Hari Besar</option>
                  <option value="WORKSHOP">Workshop / Pelatihan / Bimtek Guru</option>
                  <option value="OTHER">Kegiatan / Agenda Sekolah Lainnya</option>
                </>
              ) : (
                <>
                  <option value="NATIONAL_HOLIDAY">Libur Nasional / Tanggal Merah</option>
                  <option value="SCHOOL_HOLIDAY">Libur Sekolah / Semester</option>
                  <option value="CUTI_BERSAMA">Cuti Bersama Pemerintah</option>
                  <option value="OTHER">Libur Khusus Sekolah Lainnya</option>
                </>
              )}
            </select>
          </div>

          {(formData.category_type === 'HOLIDAY' ||
            doesDateRangeIncludeWeekend(formData.date, formData.end_date) ||
            formData.allow_attendance) && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <p className="text-sm font-bold text-slate-900">
                  {formData.category_type === 'HOLIDAY'
                    ? 'Buka Presensi Saat Libur'
                    : 'Kecualikan Libur Sabtu / Akhir Pekan'}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {formData.allow_attendance
                    ? formData.category_type === 'HOLIDAY'
                      ? 'Aktif (ON): Guru tetap diizinkan melakukan presensi masuk dan pulang pada rentang tanggal libur ini.'
                      : 'Aktif (ON): Tanggal Sabtu / akhir pekan di rentang agenda ini dikecualikan dari libur rutin sehingga guru tetap bisa presensi.'
                    : formData.category_type === 'HOLIDAY'
                      ? 'Nonaktif (OFF): Seluruh presensi masuk guru dikunci selama rentang tanggal libur ini.'
                      : 'Nonaktif (OFF): Jika agenda jatuh pada hari Sabtu/Minggu yang libur, presensi tetap tertutup mengikuti pengaturan akhir pekan.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={formData.allow_attendance}
                aria-label={
                  formData.category_type === 'HOLIDAY'
                    ? 'Buka Presensi Saat Libur'
                    : 'Kecualikan Libur Sabtu atau Akhir Pekan'
                }
                onClick={() =>
                  setFormData((prev) => ({
                    ...prev,
                    allow_attendance: !prev.allow_attendance,
                  }))
                }
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer mt-0.5 ${
                  formData.allow_attendance ? 'bg-[#0D5C46]' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    formData.allow_attendance ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Keterangan Tambahan (Opsional)
            </label>
            <textarea
              rows={3}
              className="w-full text-base sm:text-sm font-medium p-3 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-[#0D5C46]"
              placeholder={
                formData.category_type === 'SCHEDULE'
                  ? 'Catatan agenda, ruang pertemuan, atau pakaian dinas...'
                  : 'Catatan tambahan seperti edaran Kepala Sekolah atau SKB 3 Menteri...'
              }
              value={formData.description}
              onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
            />
          </div>

          <div className="sticky bottom-0 bg-white pt-3 pb-1 border-t border-slate-100 space-y-2">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                className="flex-1 min-h-11"
                disabled={isSubmitting}
                onClick={() => setIsFormModalOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="primary"
                className="flex-1 min-h-11 bg-[#0D5C46] hover:bg-[#094736]"
                isLoading={isSubmitting}
              >
                {editingHoliday ? 'Simpan Perubahan' : 'Tambah Ke Kalender'}
              </Button>
            </div>
            {editingHoliday && (
              <Button
                type="button"
                variant="danger"
                className="w-full min-h-11"
                disabled={isSubmitting}
                leftIcon={<Trash2 className="w-4 h-4" />}
                onClick={handleRequestDeleteFromEdit}
              >
                Hapus &amp; Batalkan {formData.category_type === 'HOLIDAY' ? 'Hari Libur' : 'Agenda'}
              </Button>
            )}
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={!!deletingHoliday}
        onClose={() => {
          if (!isDeleting) setDeletingHoliday(null);
        }}
        title="Konfirmasi Hapus Data Kalender"
        mobileFullscreen
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <p className="text-sm text-slate-700 leading-relaxed">
              Apakah Anda yakin ingin menghapus{' '}
              <strong className="text-slate-900">{deletingHoliday?.name}</strong> (
              {deletingHoliday
                ? formatHolidayDateRange(deletingHoliday.date, deletingHoliday.end_date)
                : ''}
              ) dari Kalender Akademik?
            </p>
          </div>

          <div className="p-3 bg-red-50 rounded-2xl border border-red-100 text-xs text-red-800 font-medium">
            Tindakan ini akan menghapus entri kalender dan memperbarui status tanggal tersebut untuk seluruh guru.
          </div>

          <div className="flex items-center gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              className="w-1/2 min-h-11"
              disabled={isDeleting}
              onClick={() => setDeletingHoliday(null)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="danger"
              className="w-1/2 min-h-11"
              isLoading={isDeleting}
              onClick={handleDeleteConfirm}
            >
              Ya, Hapus
            </Button>
          </div>
        </div>
      </Modal>

      {/* Exclude Specific Saturday Modal */}
      <Modal
        isOpen={isSaturdayModalOpen}
        onClose={() => {
          if (!isSavingSatExclude) setIsSaturdayModalOpen(false);
        }}
        title="Kecualikan Khusus Hari Sabtu"
        mobileFullscreen
      >
        <form onSubmit={handleSaveSaturdayExclusion} className="space-y-4">
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-950 leading-relaxed">
            Pilih tanggal hari <strong>Sabtu</strong> tertentu yang tetap mewajibkan presensi (misalnya pembagian rapor, rapat dinas, atau piket). Sabtu minggu lainnya tetap mengikuti status libur rutin.
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-800">
              Pilihan Cepat Sabtu Terdekat
            </label>
            <div className="flex flex-wrap gap-2">
              {upcomingSaturdays.map((opt) => {
                const isSelected = satExcludeDate === opt.dateIso;
                const alreadyOpen = holidays.some(
                  (h) => Boolean(h.allow_attendance) && isHolidayRangeMatch(h, opt.dateIso)
                );
                return (
                  <button
                    key={opt.dateIso}
                    type="button"
                    onClick={() => setSatExcludeDate(opt.dateIso)}
                    className={`min-h-11 px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                        : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {alreadyOpen && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          isSelected ? 'bg-[#DEF022] text-[#0B291F]' : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        ON
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <Input
            label="Atau Pilih Tanggal Hari Sabtu Lainnya"
            type="date"
            required
            value={satExcludeDate}
            onChange={(e) => setSatExcludeDate(e.target.value)}
          />

          {satExcludeDate && !isSelectedDateSaturday && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-semibold text-red-800">
              Tanggal yang dipilih adalah hari{' '}
              {selectedSatDayOfWeek !== null ? DAY_NAMES_ID[selectedSatDayOfWeek] : 'tidak valid'}. Silakan pilih tanggal yang jatuh pada hari Sabtu.
            </div>
          )}

          {isSelectedDateSaturday && activeOpenEntryOnSelectedSat && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 space-y-2.5">
              <div className="flex items-start gap-2">
                <CalendarCheck2 className="w-4 h-4 text-[#0D5C46] shrink-0 mt-0.5" />
                <div className="text-xs text-emerald-950 leading-relaxed">
                  <strong>Presensi Sabtu ini sudah dibuka</strong> melalui:{' '}
                  <strong>{activeOpenEntryOnSelectedSat.name}</strong>.
                </div>
              </div>
              <Button
                type="button"
                variant="secondary"
                className="w-full min-h-11"
                disabled={togglingId === activeOpenEntryOnSelectedSat.id}
                isLoading={togglingId === activeOpenEntryOnSelectedSat.id}
                onClick={() => void handleToggleAttendance(activeOpenEntryOnSelectedSat)}
              >
                Batalkan Pengecualian (Kunci Kembali)
              </Button>
            </div>
          )}

          {isSelectedDateSaturday && !activeOpenEntryOnSelectedSat && closedEntryOnSelectedSat && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-950 leading-relaxed">
              Sudah terdapat entri kalender pada tanggal ini:{' '}
              <strong>{closedEntryOnSelectedSat.name}</strong>. Klik{' '}
              <strong>Aktifkan Presensi Sabtu Ini</strong> untuk langsung membuka presensi pada entri tersebut tanpa membuat data ganda.
            </div>
          )}

          {isSelectedDateSaturday && !activeOpenEntryOnSelectedSat && !closedEntryOnSelectedSat && (
            <div className="space-y-3">
              <Input
                label="Nama Kegiatan / Alasan Masuk Sabtu"
                type="text"
                required
                placeholder="Contoh: Pembagian Rapor Semester 1 / Rapat Dinas"
                value={satExcludeName}
                onChange={(e) => setSatExcludeName(e.target.value)}
              />

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Kategori Kegiatan
                </label>
                <select
                  value={satExcludeType}
                  onChange={(e) => setSatExcludeType(e.target.value as HolidayType)}
                  className="w-full min-h-11 text-base sm:text-sm font-semibold px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-[#0D5C46] cursor-pointer"
                >
                  <option value="OTHER">Kegiatan Sekolah / Pembagian Rapor</option>
                  <option value="RAPAT">Rapat Dinas / Koordinasi Guru</option>
                  <option value="UJIAN">Pelaksanaan Ujian Sekolah</option>
                  <option value="WORKSHOP">Workshop / Pelatihan Guru</option>
                  <option value="UPACARA">Upacara / Peringatan Hari Besar</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Keterangan Tambahan (Opsional)
                </label>
                <textarea
                  rows={2}
                  className="w-full text-base sm:text-sm font-medium p-3 rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-[#0D5C46]"
                  placeholder="Contoh: Kehadiran guru wajib presensi masuk sebelum jam 07.30 WIB..."
                  value={satExcludeDesc}
                  onChange={(e) => setSatExcludeDesc(e.target.value)}
                />
              </div>
            </div>
          )}

          {saturdayExceptions.length > 0 && (
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <p className="text-xs font-bold text-slate-800">
                Daftar Sabtu yang Sedang Dikecualikan ({saturdayExceptions.length})
              </p>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {saturdayExceptions.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/50 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{ex.name}</p>
                      <p className="text-xs text-slate-600">
                        {formatHolidayDateRange(ex.date, ex.end_date)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={togglingId === ex.id}
                      onClick={() => void handleToggleAttendance(ex)}
                      className="min-h-9 px-3 rounded-lg bg-white hover:bg-red-50 text-red-700 border border-slate-200 text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      {togglingId === ex.id ? 'Menyimpan...' : 'Tutup'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="sticky bottom-0 bg-white pt-3 pb-1 border-t border-slate-100 flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-1 min-h-11"
              disabled={isSavingSatExclude}
              onClick={() => setIsSaturdayModalOpen(false)}
            >
              Tutup
            </Button>
            {!activeOpenEntryOnSelectedSat && (
              <Button
                type="submit"
                variant="primary"
                className="flex-1 min-h-11 bg-[#0D5C46] hover:bg-[#094736]"
                disabled={!isSelectedDateSaturday}
                isLoading={isSavingSatExclude}
              >
                Aktifkan Presensi Sabtu Ini
              </Button>
            )}
          </div>
        </form>
      </Modal>
    </div>
  );
};
