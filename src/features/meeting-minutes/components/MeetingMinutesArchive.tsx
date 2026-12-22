import React, { useMemo } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  FileText,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import type { UserProfile } from '../../../types/database.types';
import type { MeetingMinute, MeetingType } from '../../../types/meeting-minutes.types';
import { MEETING_TYPE_LABELS } from '../../../types/meeting-minutes.types';
import {
  canDeleteMeetingMinute,
  isMinuteFinalStatus,
} from '../../../utils/meeting-minutes-rbac.utils';
import { formatMeetingDateWib } from '../../../utils/meeting-minutes-draft.utils';
import { MeetingTypeIcon } from './MeetingTypeIcon';

export interface MeetingMinutesArchiveProps {
  currentUser?: UserProfile | null;
  minutes: MeetingMinute[];
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  selectedTypeFilter: 'ALL' | MeetingType;
  onTypeFilterChange: (type: 'ALL' | MeetingType) => void;
  isSyncingCloud: boolean;
  onManualSync: () => void;
  onSelectMinute: (minuteId: string) => void;
  onCreateNew: () => void;
  onRequestDelete: (minute: MeetingMinute) => void;
  onBack: () => void;
}

export const MeetingMinutesArchive: React.FC<MeetingMinutesArchiveProps> = ({
  currentUser,
  minutes,
  searchQuery,
  onSearchQueryChange,
  selectedTypeFilter,
  onTypeFilterChange,
  isSyncingCloud,
  onManualSync,
  onSelectMinute,
  onCreateNew,
  onRequestDelete,
  onBack,
}) => {
  const filteredMinutes = useMemo(() => {
    let result = minutes;
    if (selectedTypeFilter !== 'ALL') {
      result = result.filter((m) => m.meetingType === selectedTypeFilter);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (m) =>
          m.title.toLowerCase().includes(q) ||
          m.leaderName.toLowerCase().includes(q) ||
          m.secretaryName.toLowerCase().includes(q) ||
          (m.formattedContent?.executiveSummary || '').toLowerCase().includes(q) ||
          (m.roughNotes || '').toLowerCase().includes(q)
      );
    }
    return result;
  }, [minutes, selectedTypeFilter, searchQuery]);

  const stats = useMemo(() => {
    const total = minutes.length;
    const finalized = minutes.filter((m) => isMinuteFinalStatus(m.status)).length;
    const drafts = minutes.filter((m) => !isMinuteFinalStatus(m.status)).length;
    const unread = minutes.filter(
      (m) => currentUser?.id && !(m.readBy || []).includes(currentUser.id)
    ).length;
    const pendingActions = minutes.reduce(
      (acc, m) =>
        acc +
        (m.formattedContent?.actionItems?.filter((a) => a.status === 'PENDING').length || 0),
      0
    );
    return { total, finalized, drafts, unread, pendingActions };
  }, [minutes, currentUser?.id]);

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-5 pb-24 text-[#023246]">
      {/* Header & Ringkasan */}
      <header className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-card space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onBack}
                className="min-h-11 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Kembali</span>
              </button>
              <span className="px-2.5 py-1 bg-teal-50 text-teal-800 font-extrabold text-[11px] rounded-full border border-teal-200 inline-flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-teal-600" />
                <span>AI Notulen Sekolah</span>
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              Notulen &amp; Risalah Rapat
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 leading-relaxed max-w-2xl">
              Arsip keputusan musyawarah resmi, tindak lanjut PIC, dan penyusunan risalah otomatis.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onManualSync}
              disabled={isSyncingCloud}
              className="min-h-11 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 active:scale-95 text-xs sm:text-sm font-bold text-slate-700 inline-flex items-center gap-2 transition-all cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-4 h-4 text-teal-700 ${isSyncingCloud ? 'animate-spin' : ''}`}
              />
              <span>{isSyncingCloud ? 'Menyinkronkan...' : 'Sinkron Cloud'}</span>
            </button>

            <button
              type="button"
              onClick={onCreateNew}
              className="min-h-11 px-4 rounded-xl bg-[#023246] hover:bg-[#03445e] active:scale-95 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-sm transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Catat Rapat Baru</span>
            </button>
          </div>
        </div>

        {/* Statistik Ringkas Responsif */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="text-[11px] font-bold text-slate-500 block">Total Risalah</span>
            <span className="text-lg sm:text-xl font-black text-slate-900">{stats.total}</span>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
            <span className="text-[11px] font-bold text-emerald-700 block">Sudah Disahkan</span>
            <span className="text-lg sm:text-xl font-black text-emerald-900">{stats.finalized}</span>
          </div>
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80">
            <span className="text-[11px] font-bold text-amber-800 block">Berstatus Draf</span>
            <span className="text-lg sm:text-xl font-black text-amber-950">{stats.drafts}</span>
          </div>
          <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200/80">
            <span className="text-[11px] font-bold text-rose-700 block">Belum Dibaca</span>
            <span className="text-lg sm:text-xl font-black text-rose-900">{stats.unread}</span>
          </div>
          <div className="col-span-2 sm:col-span-1 p-3 rounded-xl bg-sky-50/70 border border-sky-200/80">
            <span className="text-[11px] font-bold text-sky-700 block">Tugas Pending</span>
            <span className="text-lg sm:text-xl font-black text-sky-900">{stats.pendingActions}</span>
          </div>
        </div>
      </header>

      {/* Bar Pencarian & Filter */}
      <section className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-slate-200 shadow-card space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Cari topik, pimpinan rapat, notulis, atau kata kunci keputusan..."
              className="w-full min-h-11 pl-10 pr-4 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#023246]"
            />
          </div>
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchQueryChange('')}
              className="min-h-11 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs sm:text-sm font-bold text-slate-700 cursor-pointer shrink-0"
            >
              Atur Ulang
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => onTypeFilterChange('ALL')}
            className={`min-h-11 px-3.5 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer ${
              selectedTypeFilter === 'ALL'
                ? 'bg-[#023246] text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Semua Kategori ({minutes.length})
          </button>
          {(Object.keys(MEETING_TYPE_LABELS) as MeetingType[]).map((typeKey) => {
            const count = minutes.filter((m) => m.meetingType === typeKey).length;
            return (
              <button
                key={typeKey}
                type="button"
                onClick={() => onTypeFilterChange(typeKey)}
                className={`min-h-11 px-3.5 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                  selectedTypeFilter === typeKey
                    ? 'bg-[#023246] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <MeetingTypeIcon type={typeKey} />
                <span>{MEETING_TYPE_LABELS[typeKey].label.replace('Rapat ', '')}</span>
                <span className="opacity-75">({count})</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Daftar Kartu Arsip */}
      {filteredMinutes.length === 0 ? (
        <div className="p-8 sm:p-12 text-center bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-card space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center">
            <FileText className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-slate-900">Tidak Ada Risalah Rapat</h3>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
            Belum ada risalah yang cocok dengan filter atau kata kunci Anda. Tekan tombol Catat Rapat Baru untuk membuat notulen.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
          {filteredMinutes.map((minute) => {
            const isReadByUser =
              Boolean(currentUser?.id) && Boolean(minute.readBy?.includes(currentUser!.id));
            const typeMeta = MEETING_TYPE_LABELS[minute.meetingType] || MEETING_TYPE_LABELS.LAINNYA;
            const isFinal = isMinuteFinalStatus(minute.status);
            const isLeadershipOnly = minute.sensitivity === 'LEADERSHIP_ONLY';
            const pendingTasks =
              minute.formattedContent?.actionItems?.filter((a) => a.status === 'PENDING').length ||
              0;

            return (
              <article
                key={minute.id}
                onClick={() => onSelectMinute(minute.id)}
                className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-slate-200 shadow-card hover:border-teal-400 hover:shadow-md transition-all cursor-pointer space-y-3.5 flex flex-col justify-between group active:scale-[0.99]"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border inline-flex items-center gap-1.5 ${typeMeta.badgeClass}`}
                    >
                      <MeetingTypeIcon type={minute.meetingType} />
                      <span>{typeMeta.label}</span>
                    </span>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {!isReadByUser && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black">
                          Belum Dibaca
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border inline-flex items-center gap-1 ${
                          isFinal
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {isFinal ? <Lock className="w-2.5 h-2.5" /> : null}
                        <span>{isFinal ? 'Final' : 'Draf'}</span>
                      </span>
                      {isLeadershipOnly && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-800 text-white text-[10px] font-bold inline-flex items-center gap-1">
                          <Shield className="w-2.5 h-2.5" />
                          <span>Pimpinan</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <h2 className="text-base font-black text-slate-900 group-hover:text-teal-900 transition-colors leading-snug line-clamp-2">
                    {minute.title}
                  </h2>

                  <p className="text-xs sm:text-sm text-slate-600 line-clamp-3 leading-relaxed">
                    {minute.formattedContent?.executiveSummary || '-'}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>
                        {formatMeetingDateWib(minute.date)} ({minute.startTime} WIB)
                      </span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-slate-500">
                    <div className="flex items-center gap-1.5 truncate">
                      <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{minute.leaderName}</span>
                    </div>

                    {pendingTasks > 0 ? (
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 text-amber-900 border border-amber-200 shrink-0">
                        {pendingTasks} Tugas Pending
                      </span>
                    ) : (
                      <span className="text-[11px] text-emerald-700 font-semibold shrink-0">
                        Tindak Lanjut Aman
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    {canDeleteMeetingMinute(minute, currentUser) ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRequestDelete(minute);
                        }}
                        aria-label={`Hapus notulen ${minute.title}`}
                        className="min-h-11 min-w-11 px-3 rounded-xl text-slate-500 hover:text-rose-700 hover:bg-rose-50 active:scale-95 transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 text-xs font-bold"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>Hapus</span>
                      </button>
                    ) : (
                      <span />
                    )}

                    <span className="min-h-11 px-3 rounded-xl bg-teal-50 text-teal-900 font-bold inline-flex items-center gap-1.5 text-xs group-hover:bg-teal-100 transition-colors">
                      <span>Buka Risalah</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
