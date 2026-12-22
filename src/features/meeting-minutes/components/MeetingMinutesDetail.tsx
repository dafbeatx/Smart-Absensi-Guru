import React, { useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Copy,
  Edit3,
  FileText,
  Layers,
  ListTodo,
  Lock,
  MapPin,
  Printer,
  Shield,
  Sparkles,
  Trash2,
  Unlock,
  User,
  Users,
} from 'lucide-react';
import type { UserProfile } from '../../../types/database.types';
import type { MeetingMinute } from '../../../types/meeting-minutes.types';
import { MEETING_TYPE_LABELS } from '../../../types/meeting-minutes.types';
import {
  canDeleteMeetingMinute,
  canEditMeetingMinuteContent,
  canLockOrUnlockMeetingMinute,
  canToggleMeetingActionItem,
  isMinuteFinalStatus,
} from '../../../utils/meeting-minutes-rbac.utils';
import {
  formatMeetingDateTimeWib,
  formatMeetingDateWib,
  summarizeMeetingAttendees,
} from '../../../utils/meeting-minutes-draft.utils';
import { MeetingTypeIcon } from './MeetingTypeIcon';

export interface MeetingMinutesDetailProps {
  minute: MeetingMinute;
  currentUser?: UserProfile | null;
  isCopied: boolean;
  isPrinting: boolean;
  isLockUpdating: boolean;
  onBack: () => void;
  onCopyText: (minute: MeetingMinute) => void;
  onPrintA4: (minute: MeetingMinute) => void;
  onEditDraft: (minute: MeetingMinute) => void;
  onLockOrUnlock: (minute: MeetingMinute, mode: 'LOCK' | 'UNLOCK') => void;
  onRequestDelete: (minute: MeetingMinute) => void;
  onToggleActionItem: (minuteId: string, actionItemId: string) => void;
}

export const MeetingMinutesDetail: React.FC<MeetingMinutesDetailProps> = ({
  minute,
  currentUser,
  isCopied,
  isPrinting,
  isLockUpdating,
  onBack,
  onCopyText,
  onPrintA4,
  onEditDraft,
  onLockOrUnlock,
  onRequestDelete,
  onToggleActionItem,
}) => {
  const [showRawNotes, setShowRawNotes] = useState(false);

  const typeMeta = MEETING_TYPE_LABELS[minute.meetingType] || MEETING_TYPE_LABELS.LAINNYA;
  const isFinal = isMinuteFinalStatus(minute.status);
  const canEdit = canEditMeetingMinuteContent(minute, currentUser);
  const canDelete = canDeleteMeetingMinute(minute, currentUser);
  const canLockUnlock = canLockOrUnlockMeetingMinute(currentUser);
  const isLeadershipOnly = minute.sensitivity === 'LEADERSHIP_ONLY';
  const attendeesList = Array.isArray(minute.attendeesList) ? minute.attendeesList : [];

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-slate-50 h-dvh md:static md:inset-auto md:z-auto md:h-auto md:bg-transparent">
      {/* 1. STICKY HEADER */}
      <header className="h-14 sm:h-16 px-4 sm:px-6 bg-white/95 backdrop-blur-md border-b border-slate-200 flex items-center justify-between gap-2 shrink-0 sticky top-0 z-20 pt-[env(safe-area-inset-top)] md:rounded-2xl md:mb-5 md:border md:shadow-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Kembali ke Arsip"
            className="min-h-11 min-w-11 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold transition-all cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Arsip</span>
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`px-2 py-0.5 rounded-lg text-[10px] sm:text-xs font-extrabold border inline-flex items-center gap-1 ${typeMeta.badgeClass}`}
              >
                <MeetingTypeIcon type={minute.meetingType} />
                <span className="truncate max-w-44">{typeMeta.label}</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border inline-flex items-center gap-1 ${
                  isFinal
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {isFinal ? <Lock className="w-3 h-3" /> : null}
                <span>{isFinal ? 'Disahkan (Final)' : 'Draf'}</span>
              </span>
              {isLeadershipOnly && (
                <span className="px-2 py-0.5 rounded-full bg-slate-800 text-white text-[10px] font-bold inline-flex items-center gap-1">
                  <Shield className="w-3 h-3" />
                  <span>Khusus Pimpinan</span>
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canEdit && (
            <button
              type="button"
              onClick={() => onEditDraft(minute)}
              className="min-h-11 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-4 h-4" />
              <span className="hidden sm:inline">Sunting Draf</span>
            </button>
          )}

          {canLockUnlock && (
            <button
              type="button"
              disabled={isLockUpdating}
              onClick={() => onLockOrUnlock(minute, isFinal ? 'UNLOCK' : 'LOCK')}
              className={`min-h-11 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                isFinal
                  ? 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800'
                  : 'bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white'
              }`}
            >
              {isFinal ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              <span className="hidden sm:inline">
                {isLockUpdating
                  ? 'Memproses...'
                  : isFinal
                    ? 'Buka Kunci Revisi'
                    : 'Sahkan Final'}
              </span>
            </button>
          )}

          {canDelete && (
            <button
              type="button"
              onClick={() => onRequestDelete(minute)}
              aria-label="Hapus Notulen"
              className="min-h-11 min-w-11 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span className="hidden md:inline">Hapus</span>
            </button>
          )}
        </div>
      </header>

      {/* 2. SCROLLABLE WORKSPACE */}
      <main className="flex-1 overflow-y-auto px-4 py-4 md:px-0 md:py-0">
        <div className="w-full max-w-7xl mx-auto space-y-5 pb-6">
          {/* Ringkasan Eksekutif */}
          <section className="bg-linear-to-r from-teal-50 via-white to-sky-50 rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-teal-200 shadow-card space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-teal-900 text-xs font-black uppercase tracking-wider">
                <Sparkles className="w-4 h-4 text-teal-600" />
                <span>Ringkasan Eksekutif Risalah</span>
              </div>
              <span className="text-[11px] font-bold text-slate-500">
                Revisi v{minute.version || 1} | {formatMeetingDateTimeWib(minute.updatedAt)}
              </span>
            </div>
            <h1 className="text-lg sm:text-2xl font-black text-slate-900 leading-snug">
              {minute.title}
            </h1>
            <p className="text-sm sm:text-base text-slate-800 leading-relaxed">
              {minute.formattedContent?.executiveSummary || '-'}
            </p>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* KOLOM KIRI */}
            <div className="lg:col-span-7 space-y-5">
              {/* Pokok Agenda */}
              <section className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-card space-y-3">
                <div className="flex items-center gap-2 text-slate-900 text-xs font-black uppercase tracking-wider">
                  <FileText className="w-4 h-4 text-indigo-600" />
                  <span>Pokok Agenda &amp; Pembahasan</span>
                </div>
                {(minute.formattedContent?.agendaPoints || []).length === 0 ? (
                  <p className="text-xs sm:text-sm text-slate-500 italic">
                    Belum ada butir agenda tertulis.
                  </p>
                ) : (
                  <ul className="space-y-2 text-sm text-slate-700">
                    {minute.formattedContent.agendaPoints.map((point, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50/80 border border-slate-100"
                      >
                        <span className="w-6 h-6 rounded-lg bg-indigo-50 text-indigo-800 font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <span className="leading-relaxed font-medium">{point}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Keputusan Resmi */}
              <section className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border-2 border-emerald-200 shadow-card space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-emerald-900 text-xs font-black uppercase tracking-wider">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Keputusan Resmi Rapat</span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-xs font-black">
                    {(minute.formattedContent?.keyDecisions || []).length} Putusan
                  </span>
                </div>
                {(minute.formattedContent?.keyDecisions || []).length === 0 ? (
                  <p className="text-xs sm:text-sm text-slate-500 italic">
                    Belum ada keputusan rapat tercatat.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {minute.formattedContent.keyDecisions.map((decision, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 flex items-start gap-2.5 text-sm text-slate-900"
                      >
                        <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        <span className="font-semibold leading-relaxed">{decision}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Catatan Kasar Notulis */}
              <section className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-card overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowRawNotes((prev) => !prev)}
                  className="w-full min-h-12 px-4 sm:px-6 flex items-center justify-between text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Layers className="w-4 h-4 text-slate-500" />
                    <span>Catatan Kasar Notulis (Teks Asli)</span>
                  </span>
                  {showRawNotes ? (
                    <ChevronUp className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500" />
                  )}
                </button>
                {showRawNotes && (
                  <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-100 text-xs sm:text-sm text-slate-700 font-mono whitespace-pre-wrap leading-relaxed">
                    {minute.roughNotes || '-'}
                  </div>
                )}
              </section>
            </div>

            {/* KOLOM KANAN */}
            <div className="lg:col-span-5 space-y-5">
              {/* Metadata Rapat */}
              <section className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-card space-y-3">
                <h2 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                  Informasi Pelaksanaan
                </h2>
                <dl className="space-y-2.5 text-xs sm:text-sm">
                  <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                    <dt className="text-slate-500 inline-flex items-center gap-1.5 shrink-0">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Tanggal</span>
                    </dt>
                    <dd className="font-bold text-slate-900 text-right">
                      {formatMeetingDateWib(minute.date)}
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                    <dt className="text-slate-500 shrink-0">Waktu</dt>
                    <dd className="font-bold text-slate-900 text-right">
                      {minute.startTime} - {minute.endTime} WIB
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                    <dt className="text-slate-500 inline-flex items-center gap-1.5 shrink-0">
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Lokasi</span>
                    </dt>
                    <dd className="font-bold text-slate-900 text-right">{minute.location}</dd>
                  </div>
                  <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                    <dt className="text-slate-500 inline-flex items-center gap-1.5 shrink-0">
                      <User className="w-3.5 h-3.5" />
                      <span>Pimpinan</span>
                    </dt>
                    <dd className="font-bold text-slate-900 text-right">{minute.leaderName}</dd>
                  </div>
                  <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                    <dt className="text-slate-500 shrink-0">Notulis</dt>
                    <dd className="font-bold text-slate-900 text-right">{minute.secretaryName}</dd>
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <dt className="text-slate-500 inline-flex items-center gap-1.5 shrink-0">
                      <Users className="w-3.5 h-3.5" />
                      <span>Kehadiran</span>
                    </dt>
                    <dd className="font-bold text-slate-900 text-right">
                      {summarizeMeetingAttendees(minute.attendeesList, minute.attendeesSummary)}
                    </dd>
                  </div>
                </dl>

                {attendeesList.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <span className="text-xs font-extrabold text-slate-700 block">
                      Daftar Hadir Terstruktur ({attendeesList.length} Orang)
                    </span>
                    <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                      {attendeesList.map((att) => (
                        <span
                          key={att.userId}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                            att.status === 'HADIR'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : att.status === 'IZIN'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-rose-50 text-rose-800 border-rose-200'
                          }`}
                        >
                          {att.fullNameSnapshot} ({att.status === 'TIDAK_HADIR' ? 'Tidak Hadir' : att.status === 'IZIN' ? 'Izin' : 'Hadir'})
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              {/* Tindak Lanjut & PIC */}
              <section className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-card space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-slate-900 text-xs font-black uppercase tracking-wider">
                    <ListTodo className="w-4 h-4 text-teal-700" />
                    <span>Tindak Lanjut &amp; PIC</span>
                  </div>
                </div>

                {(minute.formattedContent?.actionItems || []).length === 0 ? (
                  <p className="text-xs sm:text-sm text-slate-500 italic">
                    Tidak ada tugas tindak lanjut khusus.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {minute.formattedContent.actionItems.map((item) => {
                      const isDone = item.status === 'COMPLETED';
                      const canToggle = canToggleMeetingActionItem(minute, item, currentUser);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={!canToggle}
                          onClick={() => onToggleActionItem(minute.id, item.id)}
                          className={`w-full min-h-11 p-3.5 rounded-2xl border text-left transition-all flex items-start gap-3 ${
                            canToggle ? 'cursor-pointer active:scale-[0.99]' : 'cursor-default opacity-85'
                          } ${
                            isDone
                              ? 'bg-slate-50 border-slate-200 text-slate-500'
                              : 'bg-white border-amber-200 hover:border-amber-300 text-slate-900'
                          }`}
                        >
                          <span className="mt-0.5 shrink-0">
                            {isDone ? (
                              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                            ) : (
                              <Circle className="w-5 h-5 text-amber-500" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span
                              className={`block text-xs sm:text-sm font-bold leading-snug ${
                                isDone ? 'line-through text-slate-400' : 'text-slate-900'
                              }`}
                            >
                              {item.task}
                            </span>
                            <span className="flex items-center gap-2 mt-1.5 flex-wrap text-[11px]">
                              <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200/80 font-bold">
                                PIC: {item.pic}
                              </span>
                              {item.deadline && (
                                <span className="text-slate-500">
                                  Target: <strong className="text-slate-700">{item.deadline}</strong>
                                </span>
                              )}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {minute.formattedContent?.additionalNotes && (
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 space-y-1">
                    <span className="font-bold text-slate-800 block">Catatan Tambahan:</span>
                    <p className="leading-relaxed">{minute.formattedContent.additionalNotes}</p>
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      </main>

      {/* 3. STICKY BOTTOM ACTION BAR (Mobile-Ergonomic Thumb Zone + Desktop Bar) */}
      <footer className="sticky bottom-0 z-20 shrink-0 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))] md:rounded-2xl md:border md:shadow-xs md:mt-5">
        <div className="max-w-7xl mx-auto grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onCopyText(minute)}
            className="min-h-12 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-slate-800 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            {isCopied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" />
                <span className="text-emerald-800">Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-slate-600" />
                <span>Salin Teks WA</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isPrinting}
            onClick={() => onPrintA4(minute)}
            className="min-h-12 px-4 rounded-xl bg-[#023246] hover:bg-[#03445e] active:scale-[0.98] text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-60"
          >
            <Printer className="w-4 h-4" />
            <span>{isPrinting ? 'Menyiapkan A4...' : 'Cetak / PDF A4'}</span>
          </button>
        </div>
      </footer>
    </div>
  );
};
