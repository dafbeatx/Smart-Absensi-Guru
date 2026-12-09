import React, { useState, useEffect, useMemo } from 'react';
import type { UserProfile, TeachingSlot } from '../../../types/database.types';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { SearchableSelect, type SelectOption } from '../../../components/ui/SearchableSelect';
import { useToastStore } from '../../../store/useToastStore';
import { useAuthStore } from '../../../store/useAuthStore';
import { TeachingScheduleRepository } from '../../../repositories/TeachingScheduleRepository';
import { SubjectManagementModal } from './SubjectManagementModal';
import {
  DEFAULT_SUBJECTS,
  SUBJECTS_STORAGE_KEY,
  type SubjectItem,
} from '../utils/subject-management.utils';
import {
  validateScheduleConflict,
  normalizeDayOfWeek,
  timeStringToMinutes,
  normalizeClassName,
  sanitizeTimeString,
  getDayNameIndonesian,
} from '../../../utils/teaching-schedule.utils';
import { normalizeSubjectName } from '../../../config/school-subjects.config';

export interface ExtendedTeachingSlot extends TeachingSlot {
  user_id?: string; // Associated teacher user ID or NIP
  teacher_name?: string;
}

export interface TeachingScheduleManagementProps {
  teachers: UserProfile[];
}

const STORAGE_KEY = 'smart_absensi_teaching_schedules';
const DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const FILTER_DAYS = ['Semua', ...DAYS];

// Standard KBM Schedule: 1 JP = 40 Menit, 08:00 - 12:00 (Senin - Jumat), 4 Mata Pelajaran
// Waktu Istirahat Resmi: 09.30 - 10.00 WIB (Dilindungi dari jadwal KBM)
const TIME_PRESETS = [
  { label: 'Mapel 1 (08:00 - 08:40)', start: '08:00', end: '08:40' },
  { label: 'Mapel 2 (08:40 - 09:20)', start: '08:40', end: '09:20' },
  { label: 'Mapel 2 Alt (08:50 - 09:30)', start: '08:50', end: '09:30' },
  { label: 'Mapel 3 (10:00 - 10:40)', start: '10:00', end: '10:40' },
  { label: 'Mapel 4 (10:40 - 11:20)', start: '10:40', end: '11:20' },
  { label: 'Mapel 4 Alt (11:20 - 12:00)', start: '11:20', end: '12:00' },
  { label: '2 JP Pagi (08:00 - 09:20)', start: '08:00', end: '09:20' },
  { label: '2 JP Siang (10:00 - 11:20)', start: '10:00', end: '11:20' },
  { label: '2 JP Akhir (10:40 - 12:00)', start: '10:40', end: '12:00' },
];

// Kelas 7 disatukan menjadi 'Kelas VII' saja (tanpa split A/B)
const CLASS_PRESETS = [
  'Kelas VII',
  'Kelas VIII-A',
  'Kelas VIII-B',
  'Kelas IX-A',
  'Kelas IX-B',
];

const ROOM_PRESETS = [
  'Ruang Kelas VII',
  'Ruang Kelas VIII-A',
  'Ruang Kelas VIII-B',
  'Ruang Kelas IX-A',
  'Ruang Kelas IX-B',
  'Lab Komputer',
  'Lab IPA',
  'Lapangan',
];

export const TeachingScheduleManagement: React.FC<TeachingScheduleManagementProps> = ({ teachers }) => {
  const { showToast } = useToastStore();

  const [schedules, setSchedules] = useState<ExtendedTeachingSlot[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {
        console.warn('Failed to parse cached schedules:', e);
      }
    }
    return [];
  });

  // Master Data: Subjects List
  const [subjects, setSubjects] = useState<SubjectItem[]>(() => {
    const saved = localStorage.getItem(SUBJECTS_STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) {
        console.warn('Failed to parse cached subjects:', e);
      }
    }
    return DEFAULT_SUBJECTS;
  });

  const [selectedTeacherId, setSelectedTeacherId] = useState<string>('ALL');
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('ALL');
  const [selectedDay, setSelectedDay] = useState<string>('Semua');
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState<string>('ALL');

  // Modal State for Add / Edit Schedule
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeletingId, setIsDeletingId] = useState<string | null>(null);

  // Modal State for Subject Management
  const [isSubjectModalOpen, setIsSubjectModalOpen] = useState(false);

  // Form Fields (Defaults: 1 JP 40m 08:00 - 08:40, Kelas VII, Ruang Kelas VII)
  const [formTeacherId, setFormTeacherId] = useState<string>('');
  const [formDay, setFormDay] = useState<string>('Senin');
  const [formTimeStart, setFormTimeStart] = useState<string>('08:00');
  const [formTimeEnd, setFormTimeEnd] = useState<string>('08:40');
  const [formClassName, setFormClassName] = useState<string>('Kelas VII');
  const [formSubject, setFormSubject] = useState<string>('');
  const [formRoom, setFormRoom] = useState<string>('Ruang Kelas VII');

  // Initial load from cloud provider repository with cache fallback
  useEffect(() => {
    TeachingScheduleRepository.getSchedules().then((fetched) => {
      if (Array.isArray(fetched)) {
        setSchedules(fetched);
      }
    });
  }, []);

  // Live Conflict Detection for the Modal Form
  const formConflict = useMemo(() => {
    if (!formTeacherId || !formTimeStart || !formTimeEnd || !formClassName) return null;
    if (timeStringToMinutes(formTimeStart) >= timeStringToMinutes(formTimeEnd)) {
      return {
        conflict_type: 'TEACHER' as const,
        conflicting_schedule: {} as any,
        message: 'Jam selesai harus lebih akhir dari jam mulai.',
      };
    }
    return validateScheduleConflict(
      {
        id: editingId || undefined,
        teacher_user_id: formTeacherId,
        day_of_week: normalizeDayOfWeek(formDay),
        start_time: formTimeStart,
        end_time: formTimeEnd,
        class_name: formClassName,
        room: formRoom,
      },
      schedules
    );
  }, [formTeacherId, formDay, formTimeStart, formTimeEnd, formClassName, formRoom, editingId, schedules]);

  // Handle subjects update
  const handleUpdateSubjects = (newSubjects: SubjectItem[]) => {
    setSubjects(newSubjects);
    localStorage.setItem(SUBJECTS_STORAGE_KEY, JSON.stringify(newSubjects));
    window.dispatchEvent(new CustomEvent('smart_absensi_subjects_updated', { detail: newSubjects }));
  };

  // Sync subjects across tabs / events
  useEffect(() => {
    const onSubjectsUpdated = (e: any) => {
      if (e.detail && Array.isArray(e.detail)) {
        setSubjects(e.detail);
      } else {
        const saved = localStorage.getItem(SUBJECTS_STORAGE_KEY);
        if (saved) {
          try {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed)) setSubjects(parsed);
          } catch (err) {
            console.warn('Failed to re-sync subjects:', err);
          }
        }
      }
    };
    window.addEventListener('smart_absensi_subjects_updated', onSubjectsUpdated);
    return () => window.removeEventListener('smart_absensi_subjects_updated', onSubjectsUpdated);
  }, []);

  // Select class chip with automatic room synchronization to avoid room conflict traps
  const handleSelectClass = (cls: string) => {
    const normalized = normalizeClassName(cls);
    setFormClassName(normalized);
    if (!formRoom || formRoom.startsWith('Ruang Kelas') || formRoom.startsWith('Ruang Teori')) {
      setFormRoom(`Ruang ${normalized}`);
    }
  };

  // Helper to find first available non-conflicting time slot for selected class & teacher
  const findFirstAvailableSlot = (cls: string, teacherId?: string) => {
    const candidateDays = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat'];
    const candidateTimes = [
      { start: '08:00', end: '08:40' },
      { start: '08:40', end: '09:20' },
      { start: '10:00', end: '10:40' },
      { start: '10:40', end: '11:20' },
    ];
    for (const d of candidateDays) {
      for (const t of candidateTimes) {
        const conflict = validateScheduleConflict(
          {
            teacher_user_id: teacherId || '',
            day_of_week: normalizeDayOfWeek(d),
            start_time: t.start,
            end_time: t.end,
            class_name: cls,
            room: `Ruang ${cls}`,
          },
          schedules
        );
        if (!conflict) {
          return { day: d, start: t.start, end: t.end };
        }
      }
    }
    return { day: 'Senin', start: '08:00', end: '08:40' };
  };

  const handleOpenAddModal = () => {
    setEditingId(null);
    const initialClass = 'Kelas VII';
    const firstTeacher = teachers[0];
    const initialTeacherId = firstTeacher?.id || '';
    const freeSlot = findFirstAvailableSlot(initialClass, initialTeacherId);

    setFormTeacherId(initialTeacherId);
    setFormDay(freeSlot.day);
    setFormTimeStart(freeSlot.start);
    setFormTimeEnd(freeSlot.end);
    setFormClassName(initialClass);

    if (firstTeacher?.teaching_assignment) {
      const firstSubject = Array.isArray(firstTeacher.teaching_assignment)
        ? firstTeacher.teaching_assignment[0]
        : firstTeacher.teaching_assignment.split(',')[0].trim();
      if (firstSubject) {
        const normalized = normalizeSubjectName(firstSubject);
        const matched = subjects.find(
          (s) =>
            s.name.toLowerCase() === firstSubject.toLowerCase() ||
            s.name.toLowerCase() === normalized.toLowerCase() ||
            (s.code && s.code.toLowerCase() === firstSubject.toLowerCase())
        );
        setFormSubject(matched ? matched.name : normalized);
      } else {
        setFormSubject(subjects[0]?.name || '');
      }
    } else {
      setFormSubject(subjects[0]?.name || '');
    }

    setFormRoom('Ruang Kelas VII');
    setIsModalOpen(true);
  };

  const handleTeacherChange = (teacherId: string) => {
    setFormTeacherId(teacherId);
    const selectedT = (teachers || []).find((t) => t.id === teacherId);
    if (selectedT?.teaching_assignment) {
      const firstSubject = Array.isArray(selectedT.teaching_assignment)
        ? selectedT.teaching_assignment[0]
        : selectedT.teaching_assignment.split(',')[0].trim();
      if (firstSubject) {
        const normalized = normalizeSubjectName(firstSubject);
        const matched = subjects.find(
          (s) =>
            s.name.toLowerCase() === firstSubject.toLowerCase() ||
            s.name.toLowerCase() === normalized.toLowerCase() ||
            (s.code && s.code.toLowerCase() === firstSubject.toLowerCase())
        );
        setFormSubject(matched ? matched.name : normalized);
      }
    }
  };

  const handleOpenEditModal = (slot: ExtendedTeachingSlot) => {
    setEditingId(slot.id);
    setFormTeacherId(slot.teacher_user_id || slot.user_id || '');
    setFormDay(slot.day || (slot.day_of_week != null ? getDayNameIndonesian(slot.day_of_week) : 'Senin'));

    if (slot.start_time && slot.end_time) {
      setFormTimeStart(sanitizeTimeString(slot.start_time));
      setFormTimeEnd(sanitizeTimeString(slot.end_time));
    } else if (slot.time) {
      const parts = slot.time.replace(' WIB', '').split('-');
      if (parts.length === 2) {
        setFormTimeStart(sanitizeTimeString(parts[0].trim()));
        setFormTimeEnd(sanitizeTimeString(parts[1].trim()));
      }
    }

    setFormClassName(slot.className || slot.class_name || '');
    setFormSubject(slot.subject || '');
    setFormRoom(slot.room || '');
    setIsModalOpen(true);
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formTeacherId) {
      showToast('error', 'Pilih Guru', 'Pilih nama guru yang akan diajukan jadwalnya.');
      return;
    }
    if (!formSubject.trim()) {
      showToast('error', 'Mata Pelajaran Wajib', 'Pilih mata pelajaran yang diajarkan.');
      return;
    }
    if (!formClassName.trim()) {
      showToast('error', 'Kelas Wajib', 'Masukkan nama kelas.');
      return;
    }
    if (timeStringToMinutes(formTimeStart) >= timeStringToMinutes(formTimeEnd)) {
      showToast('error', 'Waktu Tidak Valid', 'Jam selesai harus lebih akhir dari jam mulai.');
      return;
    }
    if (formConflict) {
      showToast('error', 'Konflik Jadwal', formConflict.message);
      return;
    }

    setIsSaving(true);
    const token = useAuthStore.getState().token || undefined;
    const sanitizedClass = normalizeClassName(formClassName) || formClassName.trim();
    const sanitizedRoom = formRoom.trim() || `Ruang ${sanitizedClass}`;
    const selectedTeacher = (teachers || []).find((t) => t.id === formTeacherId);
    const teacherName = selectedTeacher?.full_name || undefined;
    const cleanStart = sanitizeTimeString(formTimeStart);
    const cleanEnd = sanitizeTimeString(formTimeEnd);

    try {
      if (editingId) {
        const currentSlot = schedules.find((s) => s.id === editingId);
        const result = await TeachingScheduleRepository.updateSchedule(
          {
            id: editingId,
            teacher_user_id: formTeacherId,
            teacher_name: teacherName,
            day_of_week: normalizeDayOfWeek(formDay),
            day: formDay,
            start_time: cleanStart,
            end_time: cleanEnd,
            class_name: sanitizedClass,
            subject: formSubject,
            room: sanitizedRoom,
            version: currentSlot?.version || 1,
          },
          token
        );

        if (!result.success) {
          showToast('error', 'Gagal Memperbarui', result.error || 'Terjadi kesalahan sistem.');
          return;
        }

        showToast('success', 'Jadwal Diperbarui', 'Jadwal mengajar berhasil diperbarui di database.');
      } else {
        const result = await TeachingScheduleRepository.createSchedule(
          {
            teacher_user_id: formTeacherId,
            teacher_name: teacherName,
            day_of_week: normalizeDayOfWeek(formDay),
            day: formDay,
            start_time: cleanStart,
            end_time: cleanEnd,
            class_name: sanitizedClass,
            subject: formSubject,
            room: sanitizedRoom,
          },
          token
        );

        if (!result.success) {
          showToast('error', 'Gagal Menambahkan', result.error || 'Terjadi kesalahan sistem.');
          return;
        }

        showToast('success', 'Jadwal Ditambahkan', 'Jadwal mengajar baru berhasil disimpan di database.');
      }

      // Reload schedules from repository
      const refreshed = await TeachingScheduleRepository.getSchedules(token);
      setSchedules(refreshed);
      setIsModalOpen(false);
    } catch (err: any) {
      showToast('error', 'Error Menyimpan', err?.message || 'Gagal menyimpan jadwal ke server.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteSchedule = async (id: string) => {
    if (!window.confirm('Apakah Anda yakin ingin menghapus jam mengajar ini?')) return;
    setIsDeletingId(id);
    const token = useAuthStore.getState().token || undefined;
    try {
      const ok = await TeachingScheduleRepository.deleteSchedule(id, token);
      if (ok) {
        setSchedules((prev) => prev.filter((s) => s.id !== id));
        showToast('success', 'Jadwal Dihapus', 'Jam mengajar berhasil dihapus.');
      } else {
        showToast('error', 'Gagal Menghapus', 'Tidak dapat menghapus jadwal dari database.');
      }
    } catch (err: any) {
      showToast('error', 'Error Menghapus', err?.message || 'Gagal menghapus jadwal.');
    } finally {
      setIsDeletingId(null);
    }
  };

  // Helper to extract initials
  const getInitials = (name?: string | null) => {
    if (!name) return 'GP';
    return name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((n) => n[0])
      .join('')
      .toUpperCase();
  };

  // Teacher Options for SearchableSelect
  const teacherOptions: SelectOption[] = useMemo(() => {
    return (teachers || []).filter(Boolean).map((t) => {
      const mapel = t.teaching_assignment
        ? (Array.isArray(t.teaching_assignment) ? t.teaching_assignment.join(', ') : t.teaching_assignment)
        : '';
      const subtitleParts = [t.position || 'Guru Pengajar'];
      if (mapel) subtitleParts.push(`Mapel: ${mapel}`);

      return {
        value: t.id,
        label: t.full_name || 'Guru Pengajar',
        subtitle: subtitleParts.join(' • '),
        avatarText: getInitials(t.full_name),
        avatarUrl: t.avatar_url || undefined,
        badge: t.role === 'KEPSEK' ? 'Kepsek' : t.role === 'ADMIN' ? 'Admin' : undefined,
        badgeClass: t.role === 'KEPSEK' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700',
      };
    });
  }, [teachers]);

  // Subject Options for SearchableSelect
  const subjectOptions: SelectOption[] = useMemo(() => {
    const list: SelectOption[] = subjects.map((s) => ({
      value: s.name,
      label: s.name,
      badge: s.category,
      badgeClass:
        s.category === 'Keagamaan'
          ? 'bg-amber-50 text-amber-800 border border-amber-200'
          : s.category === 'Muatan Lokal'
          ? 'bg-purple-50 text-purple-800 border border-purple-200'
          : s.category === 'Peminatan / Kejuruan'
          ? 'bg-blue-50 text-blue-800 border border-blue-200'
          : 'bg-emerald-50 text-emerald-800 border border-emerald-200',
      subtitle: s.code ? `Kode: ${s.code}` : undefined,
    }));

    // If editing a slot with custom subject not in standard list
    if (formSubject && !subjects.some((s) => s.name.toLowerCase() === formSubject.toLowerCase())) {
      list.unshift({
        value: formSubject,
        label: `${formSubject} (Kustom)`,
        badge: 'Kustom',
        badgeClass: 'bg-slate-100 text-slate-700',
      });
    }

    return list;
  }, [subjects, formSubject]);

  // Filtered List
  const filteredSchedules = schedules.filter((s) => {
    const matchTeacher =
      selectedTeacherId === 'ALL' ||
      s.teacher_user_id === selectedTeacherId ||
      s.user_id === selectedTeacherId;
    const matchDay = selectedDay === 'Semua' || s.day === selectedDay;
    const matchSubject = selectedSubjectFilter === 'ALL' || s.subject === selectedSubjectFilter;
    const matchClass =
      selectedClassFilter === 'ALL' ||
      normalizeClassName(s.className || s.class_name) === normalizeClassName(selectedClassFilter);
    return matchTeacher && matchDay && matchSubject && matchClass;
  });

  return (
    <div className="space-y-5 bg-white p-5 rounded-3xl border border-[#D4D4CE]/40 shadow-card">
      {/* Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-black text-[#023246]">🗓️ Kelola Jadwal Mengajar Guru</h2>
            <span className="px-2.5 py-0.5 text-[10px] font-black bg-emerald-100 text-[#0D7A5F] rounded-full border border-emerald-200">
              1 JP = 40 Menit
            </span>
          </div>
          <p className="text-xs text-slate-500 font-medium">
            Waktu KBM: 08.00 - 12.00 WIB (Senin – Jumat) • Istirahat: 09.30 - 10.00 • Mapel 3 (10.00-10.40) & 4 (10.40-11.20) • Kelas VII Tunggal
          </p>
        </div>

        {/* Action Buttons: Kelola Mapel & Tambah Jadwal */}
        <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setIsSubjectModalOpen(true)}
            className="px-3.5 py-2.5 text-xs font-extrabold text-[#023246] bg-slate-100 hover:bg-slate-200 border border-slate-300/80 rounded-xl transition-all shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95"
            title="Kelola master daftar mata pelajaran sekolah"
          >
            <span>📚</span> Kelola Mata Pelajaran
          </button>

          <Button
            variant="primary"
            onClick={handleOpenAddModal}
            className="px-4 py-2.5 text-xs font-extrabold rounded-xl shadow-md flex items-center gap-1.5 cursor-pointer active:scale-95"
          >
            <span>➕</span> Tambah Jadwal Mengajar
          </Button>
        </div>
      </div>

      {/* Filter Control Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-200/80">
        {/* Teacher Filter */}
        <div className="space-y-1">
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider">
            Filter Guru:
          </label>
          <select
            value={selectedTeacherId}
            onChange={(e) => setSelectedTeacherId(e.target.value)}
            className="w-full text-xs font-bold text-slate-800 bg-white border border-slate-300 rounded-xl px-3 py-2 outline-none cursor-pointer"
          >
            <option value="ALL">👥 Semua Guru ({teachers.length})</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name} ({t.position || 'Guru'})
              </option>
            ))}
          </select>
        </div>

        {/* Class Filter */}
        <div className="space-y-1">
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider">
            Filter Kelas:
          </label>
          <select
            value={selectedClassFilter}
            onChange={(e) => setSelectedClassFilter(e.target.value)}
            className="w-full text-xs font-bold text-slate-800 bg-white border border-slate-300 rounded-xl px-3 py-2 outline-none cursor-pointer"
          >
            <option value="ALL">🏫 Semua Kelas</option>
            {CLASS_PRESETS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {/* Subject Filter */}
        <div className="space-y-1">
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider">
            Filter Mata Pelajaran:
          </label>
          <select
            value={selectedSubjectFilter}
            onChange={(e) => setSelectedSubjectFilter(e.target.value)}
            className="w-full text-xs font-bold text-slate-800 bg-white border border-slate-300 rounded-xl px-3 py-2 outline-none cursor-pointer"
          >
            <option value="ALL">📚 Semua Mata Pelajaran</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {/* Day Filter */}
        <div className="space-y-1">
          <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider">
            Filter Hari:
          </label>
          <div className="flex gap-1 overflow-x-auto no-scrollbar">
            {FILTER_DAYS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setSelectedDay(d)}
                className={`py-2 px-2 rounded-xl text-[10px] font-extrabold transition-all cursor-pointer whitespace-nowrap flex-1 text-center ${
                  selectedDay === d
                    ? 'bg-[#023246] text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Schedule Items Grid / Table */}
      <div className="space-y-3">
        {filteredSchedules.length === 0 ? (
          <div className="text-center py-12 bg-slate-50/70 rounded-2xl border border-dashed border-slate-200 text-xs text-slate-500 font-medium space-y-2">
            <span className="text-3xl block">☕</span>
            <p className="font-bold text-[#023246]">Belum Ada Jadwal Mengajar</p>
            <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
              Klik tombol <strong className="text-emerald-700">"Tambah Jadwal Mengajar"</strong> di atas untuk menginput jadwal kelas untuk guru.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredSchedules.map((slot) => (
              <div
                key={slot.id}
                className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs hover:border-emerald-300 transition-all flex flex-col justify-between space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 text-[9px] font-black uppercase bg-emerald-100 text-[#0D7A5F] rounded-md border border-emerald-200 shrink-0">
                        {slot.day || (slot.day_of_week != null ? getDayNameIndonesian(slot.day_of_week) : 'Senin')}
                      </span>
                      <span className="text-xs font-black text-[#023246] truncate">
                        {slot.className}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-800 truncate">
                      📖 {slot.subject}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 truncate">
                      👤 {slot.teacher_name || 'Guru'}
                    </p>
                  </div>

                  <div className="text-right space-y-1 shrink-0">
                    <span className="inline-block px-2.5 py-1 text-[10px] font-mono font-bold bg-slate-100 text-slate-800 rounded-lg border border-slate-200">
                      ⏱️ {slot.start_time && slot.end_time
                        ? `${sanitizeTimeString(slot.start_time)} - ${sanitizeTimeString(slot.end_time)}`
                        : slot.time
                          ? slot.time.replace(' WIB', '').split('-').map((t) => sanitizeTimeString(t.trim())).join(' - ')
                          : '08:00 - 08:40'}
                    </span>
                    <p className="text-[10px] text-slate-400 font-medium">📍 {slot.room}</p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    onClick={() => handleOpenEditModal(slot)}
                    className="px-2.5 py-1 text-[11px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-lg border border-amber-200 transition-colors cursor-pointer"
                  >
                    ✏️ Edit
                  </button>
                  <button
                    onClick={() => handleDeleteSchedule(slot.id)}
                    disabled={isDeletingId === slot.id}
                    className="px-2.5 py-1 text-[11px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg border border-rose-200 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isDeletingId === slot.id ? '⏳ Menghapus...' : '🗑️ Hapus'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modern Add / Edit Schedule Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        maxWidth="lg"
      >
        <div className="space-y-4">
          {/* Modal Header */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#023246] text-white flex items-center justify-center text-lg shadow-xs">
                🗓️
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#023246]">
                  {editingId ? 'Edit Jadwal Mengajar' : 'Tambah Jadwal Mengajar Guru'}
                </h3>
                <p className="text-[11px] text-slate-500 font-medium">
                  Atur alokasi pengajar, mata pelajaran, waktu, dan ruang kelas
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 font-bold transition-colors cursor-pointer text-sm"
            >
              ✕
            </button>
          </div>

          <form onSubmit={handleSaveSchedule} className="space-y-4 max-h-[72vh] overflow-y-auto pr-1">
            {/* Section 1: Guru Pengajar & Mata Pelajaran */}
            <div className="p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-3">
              <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider block">
                1. Pengajar & Mata Pelajaran
              </span>

              {/* Custom Searchable Teacher Selector */}
              <SearchableSelect
                label="Pilih Guru Pengajar"
                placeholder="-- Pilih Guru Pengajar --"
                options={teacherOptions}
                value={formTeacherId}
                onChange={handleTeacherChange}
                required
                emptyText="Nama guru tidak ditemukan"
              />

              {/* Custom Searchable Subject Selector */}
              <SearchableSelect
                label="Mata Pelajaran"
                placeholder="-- Pilih Mata Pelajaran --"
                options={subjectOptions}
                value={formSubject}
                onChange={setFormSubject}
                required
                actionButton={{
                  label: '➕ Kelola Mapel',
                  onClick: () => setIsSubjectModalOpen(true),
                }}
                emptyText="Mata pelajaran tidak ditemukan"
              />
            </div>

            {/* Section 2: Waktu & Alokasi Hari */}
            <div className="p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider">
                  2. Hari & Jam Mengajar (1 JP = 40 Menit)
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                    ☕ Istirahat: 09.30 - 10.00
                  </span>
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                    08.00 - 12.00 (4 Mapel)
                  </span>
                </div>
              </div>

              {/* Day Segmented Selector */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">Hari Mengajar *</label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {DAYS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setFormDay(d)}
                      className={`py-2 px-2 rounded-xl text-xs font-bold transition-all cursor-pointer text-center ${
                        formDay === d
                          ? 'bg-[#023246] text-white shadow-xs'
                          : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              {/* Time Pickers */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">Jam Mulai *</label>
                  <Input
                    type="time"
                    value={formTimeStart}
                    onChange={(e) => setFormTimeStart(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">Jam Selesai *</label>
                  <Input
                    type="time"
                    value={formTimeEnd}
                    onChange={(e) => setFormTimeEnd(e.target.value)}
                    required
                  />
                </div>
              </div>

              {/* Time Presets */}
              <div className="space-y-1.5 pt-0.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-400 block">Pilihan Jam / Sesi Pelajaran:</span>
                  <span className="text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                    ☕ 09.30 - 10.00 WIB (Istirahat)
                  </span>
                </div>
                <div className="flex gap-1.5 flex-wrap">
                  {TIME_PRESETS.map((p) => {
                    const isSelected = formTimeStart === p.start && formTimeEnd === p.end;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          setFormTimeStart(p.start);
                          setFormTimeEnd(p.end);
                        }}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-100 text-emerald-900 border border-emerald-300 shadow-xs'
                            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Section 3: Kelas & Ruangan */}
            <div className="p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-3">
              <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider block">
                3. Ruang & Alokasi Kelas
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-700">Kelas *</label>
                    <span className="text-[10px] font-bold text-emerald-700">
                      Kelas 7 disatukan: Kelas VII
                    </span>
                  </div>
                  <Input
                    value={formClassName}
                    onChange={(e) => setFormClassName(e.target.value)}
                    placeholder="Contoh: Kelas VII"
                    required
                  />
                  {/* Quick Class Chips */}
                  <div className="flex gap-1 overflow-x-auto no-scrollbar pt-1">
                    {CLASS_PRESETS.map((cls) => (
                      <button
                        key={cls}
                        type="button"
                        onClick={() => handleSelectClass(cls)}
                        className={`px-2 py-1 text-[10px] font-extrabold rounded-md border transition-colors cursor-pointer shrink-0 ${
                          normalizeClassName(formClassName) === cls
                            ? 'bg-[#023246] text-white border-[#023246]'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {cls}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">Ruangan / Lab</label>
                  <Input
                    value={formRoom}
                    onChange={(e) => setFormRoom(e.target.value)}
                    placeholder="Contoh: Ruang Kelas VII"
                  />
                  {/* Quick Room Chips */}
                  <div className="flex gap-1 overflow-x-auto no-scrollbar pt-1">
                    {ROOM_PRESETS.slice(0, 5).map((rm) => (
                      <button
                        key={rm}
                        type="button"
                        onClick={() => setFormRoom(rm)}
                        className={`px-2 py-1 text-[9px] font-bold rounded-md border transition-colors cursor-pointer shrink-0 ${
                          formRoom === rm
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {rm.replace('Ruang Kelas ', '').replace('Ruang ', '')}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Live Conflict Warning Box */}
            {formConflict && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-2 text-rose-800 text-xs">
                <span className="text-base leading-none">⚠️</span>
                <div>
                  <strong className="font-black block">Terdeteksi Konflik Jadwal!</strong>
                  <span>{formConflict.message}</span>
                </div>
              </div>
            )}

            {/* Modal Actions */}
            <div className="pt-2 flex items-center justify-end gap-2.5">
              <Button
                variant="secondary"
                type="button"
                onClick={() => setIsModalOpen(false)}
                disabled={isSaving}
              >
                Batal
              </Button>
              <Button
                variant="primary"
                type="submit"
                disabled={isSaving || !!formConflict}
                className="px-5"
              >
                {isSaving ? (
                  <span className="flex items-center gap-1.5">
                    <span className="animate-spin text-sm">⏳</span> Menyimpan...
                  </span>
                ) : editingId ? (
                  '💾 Simpan Perubahan'
                ) : (
                  '➕ Tambah Jadwal'
                )}
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      {/* Subject Management Modal */}
      <SubjectManagementModal
        isOpen={isSubjectModalOpen}
        onClose={() => setIsSubjectModalOpen(false)}
        subjects={subjects}
        onUpdateSubjects={handleUpdateSubjects}
        schedules={schedules}
      />
    </div>
  );
};
