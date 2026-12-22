import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCheck,
  CheckCircle2,
  Lightbulb,
  Lock,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { UserProfile } from '../../../types/database.types';
import type {
  MeetingAttendeeEntry,
  MeetingFormattedContent,
  MeetingMinuteStatus,
  MeetingSensitivity,
  MeetingType,
} from '../../../types/meeting-minutes.types';
import { MEETING_TYPE_LABELS } from '../../../types/meeting-minutes.types';
import { isLeadershipRole } from '../../../utils/meeting-minutes-rbac.utils';
import { formatTimeForInput } from '../../../utils/time.utils';
import {
  removeMeetingAttendee,
  summarizeMeetingAttendees,
  upsertMeetingAttendee,
} from '../../../utils/meeting-minutes-draft.utils';

export interface MeetingMinutesFormProps {
  currentUser?: UserProfile | null;
  editingMinuteId: string | null;
  teachers: UserProfile[];
  title: string;
  onTitleChange: (v: string) => void;
  meetingType: MeetingType;
  onMeetingTypeChange: (v: MeetingType) => void;
  date: string;
  onDateChange: (v: string) => void;
  startTime: string;
  onStartTimeChange: (v: string) => void;
  endTime: string;
  onEndTimeChange: (v: string) => void;
  location: string;
  onLocationChange: (v: string) => void;
  leaderName: string;
  onLeaderNameChange: (v: string) => void;
  secretaryName: string;
  onSecretaryNameChange: (v: string) => void;
  attendeesSummary: string;
  onAttendeesSummaryChange: (v: string) => void;
  attendeesList: MeetingAttendeeEntry[];
  onAttendeesListChange: (next: MeetingAttendeeEntry[]) => void;
  roughNotes: string;
  onRoughNotesChange: (v: string) => void;
  sensitivity: MeetingSensitivity;
  onSensitivityChange: (v: MeetingSensitivity) => void;
  saveStatusChoice: MeetingMinuteStatus;
  onSaveStatusChoiceChange: (v: MeetingMinuteStatus) => void;
  previewFormatted: MeetingFormattedContent | null;
  onClearPreview: () => void;
  aiSource: string | null;
  aiFallbackReason: string | null;
  hasLocalDraft: boolean;
  autosavedAtLabel: string | null;
  conflictError: string | null;
  onReloadLatestOnConflict: () => void;
  onDismissConflict: () => void;
  isProcessingAI: boolean;
  isSaving: boolean;
  onInsertTemplate: () => void;
  onDiscardDraft: () => void;
  onTriggerAI: () => void;
  onSave: () => void;
  onBack: () => void;
}

export const MeetingMinutesForm: React.FC<MeetingMinutesFormProps> = ({
  currentUser,
  editingMinuteId,
  teachers,
  title,
  onTitleChange,
  meetingType,
  onMeetingTypeChange,
  date,
  onDateChange,
  startTime,
  onStartTimeChange,
  endTime,
  onEndTimeChange,
  location,
  onLocationChange,
  leaderName,
  onLeaderNameChange,
  secretaryName,
  onSecretaryNameChange,
  attendeesSummary,
  onAttendeesSummaryChange,
  attendeesList,
  onAttendeesListChange,
  roughNotes,
  onRoughNotesChange,
  sensitivity,
  onSensitivityChange,
  saveStatusChoice,
  onSaveStatusChoiceChange,
  previewFormatted,
  onClearPreview,
  aiSource,
  aiFallbackReason,
  hasLocalDraft,
  autosavedAtLabel,
  conflictError,
  onReloadLatestOnConflict,
  onDismissConflict,
  isProcessingAI,
  isSaving,
  onInsertTemplate,
  onDiscardDraft,
  onTriggerAI,
  onSave,
  onBack,
}) => {
  const isLeadership = isLeadershipRole(currentUser?.role);
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [manualGuestName, setManualGuestName] = useState('');

  const handleAddTeacherAttendee = () => {
    if (!selectedTeacherId) return;
    const found = teachers.find((t) => t.id === selectedTeacherId);
    if (!found) return;
    const nextList = upsertMeetingAttendee(attendeesList, {
      userId: found.id,
      fullNameSnapshot: found.full_name,
      roleSnapshot: found.position || found.role,
      status: 'HADIR',
    });
    onAttendeesListChange(nextList);
    onAttendeesSummaryChange(summarizeMeetingAttendees(nextList, attendeesSummary));
    setSelectedTeacherId('');
  };

  const handleAddManualAttendee = () => {
    const cleanName = manualGuestName.trim();
    if (!cleanName) return;
    const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 32);
    const nextList = upsertMeetingAttendee(attendeesList, {
      userId: `guest_${slug}`,
      fullNameSnapshot: cleanName,
      roleSnapshot: 'Tamu / Undangan',
      status: 'HADIR',
    });
    onAttendeesListChange(nextList);
    onAttendeesSummaryChange(summarizeMeetingAttendees(nextList, attendeesSummary));
    setManualGuestName('');
  };

  const handleUpdateAttendeeStatus = (
    entry: MeetingAttendeeEntry,
    nextStatus: MeetingAttendeeEntry['status']
  ) => {
    const nextList = upsertMeetingAttendee(attendeesList, {
      ...entry,
      status: nextStatus,
    });
    onAttendeesListChange(nextList);
    onAttendeesSummaryChange(summarizeMeetingAttendees(nextList, attendeesSummary));
  };

  const handleRemoveAttendee = (userId: string) => {
    const nextList = removeMeetingAttendee(attendeesList, userId);
    onAttendeesListChange(nextList);
    onAttendeesSummaryChange(summarizeMeetingAttendees(nextList, ''));
  };

  const saveButtonLabel = isSaving
    ? 'Menyimpan...'
    : isLeadership && (saveStatusChoice === 'FINAL' || saveStatusChoice === 'PUBLISHED')
      ? 'Simpan & Sahkan Final'
      : 'Simpan Draf';

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-slate-50 h-dvh md:static md:inset-auto md:z-auto md:h-auto md:bg-transparent">
      {/* 1. STICKY HEADER (Infinix Note 8 100dvh Zone 1) */}
      <header className="h-14 sm:h-16 px-4 sm:px-6 bg-white/95 backdrop-blur-md border-b border-slate-200 flex items-center justify-between gap-2 shrink-0 sticky top-0 z-20 pt-[env(safe-area-inset-top)] md:rounded-2xl md:mb-5 md:border md:shadow-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Kembali ke Arsip"
            className="min-h-11 min-w-11 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Batal</span>
          </button>

          <div className="min-w-0">
            <h1 className="text-sm sm:text-lg font-black text-slate-900 truncate">
              {editingMinuteId ? 'Sunting Draf Notulen' : 'Catat Rapat Baru'}
            </h1>
            {autosavedAtLabel && (
              <p className="text-[11px] font-semibold text-emerald-700 truncate">
                Draf tersimpan otomatis ({autosavedAtLabel})
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasLocalDraft && (
            <button
              type="button"
              onClick={onDiscardDraft}
              className="min-h-11 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Buang Draf</span>
            </button>
          )}
          {!editingMinuteId && (
            <button
              type="button"
              onClick={onInsertTemplate}
              className="min-h-11 px-3 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Contoh</span>
            </button>
          )}
        </div>
      </header>

      {/* 2. SCROLLABLE WORKSPACE (Infinix Note 8 100dvh Zone 2) */}
      <main className="flex-1 overflow-y-auto px-4 py-4 md:px-0 md:py-0">
        <div className="w-full max-w-7xl mx-auto space-y-5 pb-6">
          {/* Peringatan Konflik 409 CONCURRENCY_CONFLICT */}
          {conflictError && (
            <div
              role="alert"
              className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-start gap-2.5 text-rose-900">
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs sm:text-sm">
                  <p className="font-black">Konflik Pembaruan Dokumen (409)</p>
                  <p className="text-rose-800 leading-relaxed">{conflictError}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {editingMinuteId && (
                  <button
                    type="button"
                    onClick={onReloadLatestOnConflict}
                    className="min-h-11 px-4 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Muat Ulang Versi Terbaru</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onDismissConflict}
                  className="min-h-11 px-4 rounded-xl bg-white border border-rose-200 text-rose-800 text-xs font-bold cursor-pointer"
                >
                  Tutup Peringatan
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* KOLOM FORM INPUT */}
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-card space-y-4">
                <div>
                  <label className="text-xs font-extrabold text-slate-700 uppercase tracking-wider block mb-1.5">
                    Judul / Topik Rapat <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => onTitleChange(e.target.value)}
                    placeholder="Contoh: Rapat Pleno Koordinasi Persiapan Evaluasi Semester"
                    className="w-full min-h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#023246]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="text-xs font-extrabold text-slate-700 uppercase tracking-wider block mb-1.5">
                      Kategori Rapat
                    </label>
                    <select
                      value={meetingType}
                      onChange={(e) => onMeetingTypeChange(e.target.value as MeetingType)}
                      className="w-full min-h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#023246]"
                    >
                      {(Object.keys(MEETING_TYPE_LABELS) as MeetingType[]).map((typeKey) => (
                        <option key={typeKey} value={typeKey}>
                          {MEETING_TYPE_LABELS[typeKey].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-extrabold text-slate-700 uppercase tracking-wider block mb-1.5">
                      Tanggal Pelaksanaan
                    </label>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => onDateChange(e.target.value)}
                      className="w-full min-h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#023246]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="text-xs font-extrabold text-slate-700 uppercase tracking-wider block mb-1.5">
                      Jam Mulai (WIB)
                    </label>
                    <input
                      type="time"
                      value={formatTimeForInput(startTime, '13:00')}
                      onChange={(e) => onStartTimeChange(formatTimeForInput(e.target.value, '13:00'))}
                      className="w-full min-h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#023246]"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-extrabold text-slate-700 uppercase tracking-wider block mb-1.5">
                      Jam Selesai (WIB)
                    </label>
                    <input
                      type="time"
                      value={formatTimeForInput(endTime, '15:00')}
                      onChange={(e) => onEndTimeChange(formatTimeForInput(e.target.value, '15:00'))}
                      className="w-full min-h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#023246]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="text-xs font-extrabold text-slate-700 uppercase tracking-wider block mb-1.5">
                      Tempat / Ruang
                    </label>
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => onLocationChange(e.target.value)}
                      placeholder="Contoh: Ruang Rapat Utama"
                      className="w-full min-h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#023246]"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-extrabold text-slate-700 uppercase tracking-wider block mb-1.5">
                      Pimpinan Rapat
                    </label>
                    <input
                      type="text"
                      value={leaderName}
                      onChange={(e) => onLeaderNameChange(e.target.value)}
                      placeholder="Contoh: Kepala Sekolah"
                      className="w-full min-h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#023246]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="text-xs font-extrabold text-slate-700 uppercase tracking-wider block mb-1.5">
                      Notulis Rapat
                    </label>
                    <input
                      type="text"
                      value={secretaryName}
                      onChange={(e) => onSecretaryNameChange(e.target.value)}
                      placeholder="Nama Notulis"
                      className="w-full min-h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#023246]"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-extrabold text-slate-700 uppercase tracking-wider block mb-1.5">
                      Ringkasan Kehadiran
                    </label>
                    <input
                      type="text"
                      value={attendeesSummary}
                      onChange={(e) => onAttendeesSummaryChange(e.target.value)}
                      placeholder="Otomatis terisi saat memilih peserta"
                      className="w-full min-h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#023246]"
                    />
                  </div>
                </div>

                {/* Visibilitas & Pengesahan RBAC */}
                {isLeadership ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                    <div>
                      <label className="text-xs font-extrabold text-slate-700 uppercase tracking-wider flex items-center gap-1.5 mb-1.5">
                        <Shield className="w-3.5 h-3.5 text-teal-700" />
                        <span>Tingkat Visibilitas</span>
                      </label>
                      <select
                        value={sensitivity}
                        onChange={(e) => onSensitivityChange(e.target.value as MeetingSensitivity)}
                        className="w-full min-h-11 px-3.5 rounded-xl bg-white border border-slate-200 text-base sm:text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#023246]"
                      >
                        <option value="PUBLIC_STAFF">Umum (Dewan Guru &amp; Staf)</option>
                        <option value="LEADERSHIP_ONLY">Khusus Pimpinan (Admin &amp; Kepsek)</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-xs font-extrabold text-slate-700 uppercase tracking-wider flex items-center gap-1.5 mb-1.5">
                        <Lock className="w-3.5 h-3.5 text-teal-700" />
                        <span>Status Publikasi</span>
                      </label>
                      <select
                        value={saveStatusChoice}
                        onChange={(e) =>
                          onSaveStatusChoiceChange(e.target.value as MeetingMinuteStatus)
                        }
                        className="w-full min-h-11 px-3.5 rounded-xl bg-white border border-slate-200 text-base sm:text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#023246]"
                      >
                        <option value="DRAFT">Simpan sebagai Draf (Bisa Disunting)</option>
                        <option value="FINAL">Sahkan &amp; Kunci Final</option>
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200 text-xs text-sky-900 flex items-start gap-2">
                    <Users className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
                    <span>
                      Notulen disimpan sebagai <strong>Draf Umum</strong> terlebih dahulu dan dapat
                      disahkan menjadi Final oleh Admin atau Kepala Sekolah.
                    </span>
                  </div>
                )}

                {/* Daftar Hadir Terstruktur */}
                <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wider inline-flex items-center gap-1.5">
                      <UserPlus className="w-4 h-4 text-teal-700" />
                      <span>Daftar Hadir Peserta Terstruktur ({attendeesList.length})</span>
                    </span>
                  </div>

                  {teachers.length > 0 && (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        value={selectedTeacherId}
                        onChange={(e) => setSelectedTeacherId(e.target.value)}
                        className="flex-1 min-h-11 px-3.5 rounded-xl bg-white border border-slate-200 text-base sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#023246]"
                      >
                        <option value="">-- Pilih Guru / Staf untuk Ditambahkan --</option>
                        {teachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.full_name} ({t.position || t.role})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!selectedTeacherId}
                        onClick={handleAddTeacherAttendee}
                        className="min-h-11 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Tambah Guru</span>
                      </button>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={manualGuestName}
                      onChange={(e) => setManualGuestName(e.target.value)}
                      placeholder="Atau ketik nama tamu / komite..."
                      className="flex-1 min-h-11 px-3.5 rounded-xl bg-white border border-slate-200 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#023246]"
                    />
                    <button
                      type="button"
                      disabled={!manualGuestName.trim()}
                      onClick={handleAddManualAttendee}
                      className="min-h-11 px-4 rounded-xl bg-slate-200 hover:bg-slate-300 disabled:opacity-50 text-slate-800 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Tambah Tamu</span>
                    </button>
                  </div>

                  {attendeesList.length > 0 && (
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {attendeesList.map((entry) => (
                        <div
                          key={entry.userId}
                          className="p-2.5 rounded-xl bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                              {entry.fullNameSnapshot}
                            </p>
                            {entry.roleSnapshot && (
                              <p className="text-[11px] text-slate-500 truncate">
                                {entry.roleSnapshot}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {(['HADIR', 'IZIN', 'TIDAK_HADIR'] as const).map((statusKey) => (
                              <button
                                key={statusKey}
                                type="button"
                                onClick={() => handleUpdateAttendeeStatus(entry, statusKey)}
                                className={`min-h-11 px-2.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                  entry.status === statusKey
                                    ? statusKey === 'HADIR'
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : statusKey === 'IZIN'
                                        ? 'bg-amber-500 text-white border-amber-500'
                                        : 'bg-rose-600 text-white border-rose-600'
                                    : 'bg-slate-50 text-slate-600 border-slate-200'
                                }`}
                              >
                                {statusKey === 'TIDAK_HADIR'
                                  ? 'Tidak'
                                  : statusKey === 'IZIN'
                                    ? 'Izin'
                                    : 'Hadir'}
                              </button>
                            ))}

                            <button
                              type="button"
                              onClick={() => handleRemoveAttendee(entry.userId)}
                              aria-label={`Hapus peserta ${entry.fullNameSnapshot}`}
                              className="min-h-11 min-w-11 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-700 inline-flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Catatan Kasar Notulis */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">
                      Catatan Kasar Notulis <span className="text-rose-500">*</span>
                    </label>
                    <span className="text-[11px] font-bold text-teal-800 inline-flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 text-teal-600" />
                      <span>Siap dirapikan AI</span>
                    </span>
                  </div>
                  <textarea
                    rows={7}
                    value={roughNotes}
                    onChange={(e) => onRoughNotesChange(e.target.value)}
                    placeholder="Ketikkan poin-poin jalannya rapat di sini..."
                    className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#023246] leading-relaxed resize-y"
                  />
                </div>

                {/* Info Jujur AI Fallback */}
                {aiFallbackReason && (
                  <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-950 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      Peladen AI sedang sibuk atau luring ({aiFallbackReason}), draf dirapikan
                      otomatis secara lokal dan catatan asli Anda tetap aman.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* KOLOM PRATINJAU HASIL AI */}
            <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-20">
              {previewFormatted ? (
                <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border-2 border-teal-300 shadow-card space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-1.5 text-teal-900 text-xs font-black uppercase tracking-wider">
                      <Sparkles className="w-4 h-4 text-teal-600" />
                      <span>Pratinjau Risalah Rapi</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-teal-100 text-teal-900 text-[11px] font-bold">
                        {aiSource === 'AI_GROQ' ? 'Groq AI' : 'Penyusun Lokal'}
                      </span>
                      <button
                        type="button"
                        onClick={onClearPreview}
                        className="min-h-9 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
                      >
                        Atur Ulang
                      </button>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-teal-50/70 border border-teal-200 text-xs sm:text-sm text-slate-800 space-y-1">
                    <span className="font-black text-teal-950 block">Ringkasan Eksekutif:</span>
                    <p className="leading-relaxed">{previewFormatted.executiveSummary}</p>
                  </div>

                  <div className="space-y-1.5 text-xs sm:text-sm">
                    <span className="font-extrabold text-slate-800 block">Pokok Agenda:</span>
                    <ul className="list-disc pl-5 space-y-1 text-slate-700">
                      {previewFormatted.agendaPoints.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-1.5 text-xs sm:text-sm">
                    <span className="font-extrabold text-emerald-900 block">Keputusan Resmi:</span>
                    <div className="space-y-1.5">
                      {previewFormatted.keyDecisions.map((k, i) => (
                        <div
                          key={i}
                          className="p-2.5 rounded-xl bg-emerald-50 text-emerald-950 font-semibold leading-relaxed"
                        >
                          {i + 1}. {k}
                        </div>
                      ))}
                    </div>
                  </div>

                  {previewFormatted.actionItems.length > 0 && (
                    <div className="space-y-1.5 text-xs sm:text-sm">
                      <span className="font-extrabold text-slate-800 block">
                        Tindak Lanjut &amp; PIC ({previewFormatted.actionItems.length}):
                      </span>
                      <div className="space-y-1.5">
                        {previewFormatted.actionItems.map((a, i) => (
                          <div
                            key={i}
                            className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                          >
                            <span className="font-bold text-slate-800">{a.task}</span>
                            <span className="text-[11px] text-teal-800 font-extrabold shrink-0 bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">
                              PIC: {a.pic}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-white rounded-2xl sm:rounded-3xl p-6 sm:p-8 border border-dashed border-slate-300 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-700 mx-auto flex items-center justify-center">
                    <Sparkles className="w-6 h-6" />
                  </div>
                  <h2 className="text-sm sm:text-base font-black text-slate-900">
                    Pratinjau Hasil Restrukturisasi AI
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 leading-relaxed max-w-sm mx-auto">
                    Ketikkan catatan kasar lalu tekan tombol Rapikan AI di bagian bawah agar risalah
                    resmi tersusun rapi sebelum disimpan.
                  </p>
                  <div className="pt-2 flex flex-col gap-2 text-xs text-slate-500 text-left max-w-xs mx-auto">
                    <div className="flex items-center gap-2">
                      <CheckCheck className="w-4 h-4 text-teal-600 shrink-0" />
                      <span>Ringkasan eksekutif &amp; agenda rapat</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCheck className="w-4 h-4 text-teal-600 shrink-0" />
                      <span>Butir keputusan resmi musyawarah</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCheck className="w-4 h-4 text-teal-600 shrink-0" />
                      <span>Tugas tindak lanjut beserta PIC</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* 3. STICKY BOTTOM ACTION BAR (Infinix Note 8 Thumb Zone: Rapikan AI & Simpan selalu terlihat) */}
      <footer className="sticky bottom-0 z-20 shrink-0 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))] md:rounded-2xl md:border md:shadow-xs md:mt-5">
        <div className="max-w-7xl mx-auto grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={isProcessingAI || !roughNotes.trim()}
            onClick={onTriggerAI}
            className="min-h-12 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-600 active:scale-[0.98] text-white text-xs sm:text-sm font-black inline-flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
          >
            <Sparkles className={`w-4 h-4 ${isProcessingAI ? 'animate-spin' : ''}`} />
            <span>{isProcessingAI ? 'Memproses AI...' : 'Rapikan AI'}</span>
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={onSave}
            className="min-h-12 px-4 rounded-xl bg-[#023246] hover:bg-[#03445e] disabled:opacity-60 active:scale-[0.98] text-white text-xs sm:text-sm font-black inline-flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>{saveButtonLabel}</span>
          </button>
        </div>
      </footer>
    </div>
  );
};
