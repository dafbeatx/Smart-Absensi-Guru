import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  EyeOff,
  Lightbulb,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type { UserProfile } from '../../../types/database.types';
import type {
  SubmitSwotResponseDTO,
  SwotCampaignSummary,
  SwotIdentityChoice,
  SwotRatings,
  SwotRespondentUnit,
} from '../../../types/teacher-swot.types';
import {
  isSwotCampaignManagerRole,
  SWOT_RATING_DIMENSIONS,
  SWOT_TOPIC_TAGS,
} from '../../../types/teacher-swot.types';
import {
  formatMeetingDateTimeWib,
  formatMeetingDateWib,
} from '../../../utils/meeting-minutes-draft.utils';
import {
  clearSwotLocalDraft,
  loadSwotLocalDraft,
  saveSwotLocalDraft,
} from '../../../repositories/TeacherSwotRepository';

export interface TeacherSwotFormModalProps {
  campaign: SwotCampaignSummary;
  currentUser?: UserProfile | null;
  teachers: UserProfile[];
  onSubmit: (dto: SubmitSwotResponseDTO) => Promise<void>;
  onClose: (hadSavedDraft?: boolean) => void;
}

const LIKERT_SCALE_OPTIONS: ReadonlyArray<{
  score: number;
  label: string;
  description: string;
}> = [
  { score: 5, label: 'Sangat Baik', description: 'Konsisten berjalan dan menjadi keunggulan' },
  { score: 4, label: 'Baik', description: 'Berjalan lancar sesuai kebutuhan sekolah' },
  { score: 3, label: 'Cukup', description: 'Memadai, masih perlu penyempurnaan' },
  { score: 2, label: 'Kurang', description: 'Masih sering ditemui kendala teknis' },
  { score: 1, label: 'Sangat Kurang', description: 'Membutuhkan perbaikan segera' },
];

const UNIT_OPTIONS: ReadonlyArray<{
  value: SwotRespondentUnit;
  title: string;
  subtitle: string;
}> = [
  { value: 'SMP', title: 'Unit SMP', subtitle: 'SMP Terpadu Al-Ittihadiyah' },
  { value: 'SMA', title: 'Unit SMA', subtitle: 'SMA Terpadu As Salaam' },
  { value: 'UMUM', title: 'Lintas Unit / Umum', subtitle: 'Mengajar di kedua unit atau manajemen' },
];

function inferDefaultUnit(user?: UserProfile | null): SwotRespondentUnit {
  const txt = `${user?.position || ''} ${
    Array.isArray(user?.teaching_assignment)
      ? user?.teaching_assignment.join(' ')
      : user?.teaching_assignment || ''
  }`.toUpperCase();
  if (txt.includes('SMA') || txt.includes('SALAAM')) return 'SMA';
  if (txt.includes('SMP') || txt.includes('ITTIHADIYAH')) return 'SMP';
  return 'UMUM';
}

export const TeacherSwotFormModal: React.FC<TeacherSwotFormModalProps> = ({
  campaign,
  currentUser,
  teachers,
  onSubmit,
  onClose,
}) => {
  const userId = currentUser?.id || 'anon';
  const canSelectAnyUser = isSwotCampaignManagerRole(currentUser?.role);

  const forcedPolicy = campaign.identityPolicy;
  const defaultIdentity: SwotIdentityChoice =
    forcedPolicy === 'NAMED_ONLY' ? 'NAMED' : 'ANONYMOUS';

  const [identityChoice, setIdentityChoice] = useState<SwotIdentityChoice>(defaultIdentity);
  const [selectedUserId, setSelectedUserId] = useState<string>(currentUser?.id || '');
  const [respondentUnit, setRespondentUnit] = useState<SwotRespondentUnit>(() =>
    inferDefaultUnit(currentUser)
  );
  const [topicTags, setTopicTags] = useState<string[]>([]);
  const [ratings, setRatings] = useState<SwotRatings>({});
  const [strengths, setStrengths] = useState('');
  const [weaknesses, setWeaknesses] = useState('');
  const [opportunities, setOpportunities] = useState('');
  const [threats, setThreats] = useState('');
  const [suggestion, setSuggestion] = useState('');

  const [hasDraft, setHasDraft] = useState(false);
  const [autosavedLabel, setAutosavedLabel] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const hasTypedContent =
    Boolean(strengths.trim()) ||
    Boolean(weaknesses.trim()) ||
    Boolean(opportunities.trim()) ||
    Boolean(threats.trim()) ||
    Boolean(suggestion.trim()) ||
    topicTags.length > 0 ||
    Object.values(ratings).some((v) => typeof v === 'number');

  // Step readiness indicators (visual 4-part progress bar)
  const step1Done = Boolean(respondentUnit);
  const step2Done = topicTags.length > 0;
  const step3Done = Object.values(ratings).some((v) => typeof v === 'number');
  const step4Done = [strengths, weaknesses, opportunities, threats].some(
    (txt) => txt.trim().length >= 3
  );
  const completedSteps = [step1Done, step2Done, step3Done, step4Done].filter(Boolean).length;
  const progressPct = Math.round((completedSteps / 4) * 100);

  // Restore local draft on open
  useEffect(() => {
    const saved = loadSwotLocalDraft(userId, campaign.id);
    if (!saved) return;
    if (forcedPolicy === 'CHOICE') {
      setIdentityChoice(saved.identityChoice || 'ANONYMOUS');
    } else if (forcedPolicy === 'ANONYMOUS_ONLY') {
      setIdentityChoice('ANONYMOUS');
    } else {
      setIdentityChoice('NAMED');
    }
    if (saved.selectedUserId) setSelectedUserId(saved.selectedUserId);
    if (saved.respondentUnit) setRespondentUnit(saved.respondentUnit);
    setTopicTags(saved.topicTags || []);
    setRatings(saved.ratings || {});
    setStrengths(saved.strengths || '');
    setWeaknesses(saved.weaknesses || '');
    setOpportunities(saved.opportunities || '');
    setThreats(saved.threats || '');
    setSuggestion(saved.suggestion || '');
    setHasDraft(true);
    setAutosavedLabel(formatMeetingDateTimeWib(saved.updatedAtIso));
  }, [userId, campaign.id, forcedPolicy]);

  // Autosave draft on changes
  useEffect(() => {
    if (!hasTypedContent) return;

    const timer = setTimeout(() => {
      const nowIso = new Date().toISOString();
      const ok = saveSwotLocalDraft(userId, {
        campaignId: campaign.id,
        identityChoice,
        selectedUserId,
        respondentUnit,
        topicTags,
        ratings,
        strengths,
        weaknesses,
        opportunities,
        threats,
        suggestion,
        updatedAtIso: nowIso,
      });
      if (ok) {
        setHasDraft(true);
        setAutosavedLabel(formatMeetingDateTimeWib(nowIso));
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [
    hasTypedContent,
    userId,
    campaign.id,
    identityChoice,
    selectedUserId,
    respondentUnit,
    topicTags,
    ratings,
    strengths,
    weaknesses,
    opportunities,
    threats,
    suggestion,
  ]);

  const toggleTag = (tag: string) => {
    setTopicTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const handleSetScore = (dim: keyof SwotRatings, val: number) => {
    setRatings((prev) => ({
      ...prev,
      [dim]: prev[dim] === val ? undefined : val,
    }));
  };

  const handleFillSampleGuide = () => {
    setTopicTags(['KBM & Kurikulum', 'Sarpras & Ruang Kelas']);
    setRatings({ curriculum: 4, facilities: 3, management: 4, workClimate: 5 });
    setStrengths(
      'Kekompakan guru dalam mendampingi pembiasaan karakter dan kedisiplinan siswa berjalan sangat baik.'
    );
    setWeaknesses(
      'Perlu peremajaan sebagian perangkat proyektor dan jaringan Wi-Fi kelas agar media ajar digital lebih lancar.'
    );
    setOpportunities(
      'Pelatihan pemanfaatan AI dan integrasi bank soal digital memudahkan guru menyusun asesmen.'
    );
    setThreats(
      'Kurangnya pengawasan penggunaan gawai anak di rumah memengaruhi fokus belajar di kelas.'
    );
    setSuggestion('Jadwalkan pengecekan rutin perangkat kelas setiap awal bulan.');
  };

  const handleDiscardDraft = () => {
    clearSwotLocalDraft(userId, campaign.id);
    setTopicTags([]);
    setRatings({});
    setStrengths('');
    setWeaknesses('');
    setOpportunities('');
    setThreats('');
    setSuggestion('');
    setHasDraft(false);
    setAutosavedLabel(null);
    setFormError(null);
  };

  const handleRequestClose = () => {
    let savedNow = hasDraft;
    if (hasTypedContent) {
      const nowIso = new Date().toISOString();
      savedNow = saveSwotLocalDraft(userId, {
        campaignId: campaign.id,
        identityChoice,
        selectedUserId,
        respondentUnit,
        topicTags,
        ratings,
        strengths,
        weaknesses,
        opportunities,
        threats,
        suggestion,
        updatedAtIso: nowIso,
      });
    }
    onClose(savedNow);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (
      [strengths, weaknesses, opportunities, threats].every((v) => v.trim().length < 3)
    ) {
      setFormError(
        'Mohon isi minimal satu kotak analisis SWOT (Kekuatan, Kelemahan, Peluang, atau Ancaman).'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit({
        campaignId: campaign.id,
        identityChoice,
        selectedUserId:
          identityChoice === 'NAMED'
            ? canSelectAnyUser
              ? selectedUserId || currentUser?.id
              : currentUser?.id
            : undefined,
        respondentUnit,
        topicTags,
        ratings,
        strengths: strengths.trim(),
        weaknesses: weaknesses.trim(),
        opportunities: opportunities.trim(),
        threats: threats.trim(),
        suggestion: suggestion.trim(),
      });
      clearSwotLocalDraft(userId, campaign.id);
    } catch (err: any) {
      setFormError(err?.message || 'Gagal mengirim survei SWOT. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectableTeachers =
    teachers.length > 0 ? teachers : currentUser ? [currentUser] : [];

  return (
    <form
      onSubmit={handleFormSubmit}
      className="fixed inset-0 z-50 w-full h-dvh bg-[#F4F6F8] flex flex-col overflow-hidden"
    >
      {/* ZONE 1: STICKY HEADER + PROGRESS BAR */}
      <header className="bg-white border-b border-slate-200 shrink-0 sticky top-0 z-20 pt-[env(safe-area-inset-top)]">
        <div className="min-h-14 sm:min-h-16 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="Kembali ke Daftar Survei"
              className="min-h-11 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 inline-flex items-center justify-center gap-2 text-sm font-bold cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali</span>
            </button>
            <h1 className="text-base sm:text-lg font-black text-slate-900 leading-snug">
              Pengisian Survei SWOT
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {hasDraft && (
              <button
                type="button"
                onClick={handleDiscardDraft}
                className="min-h-11 px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Hapus Draf</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleFillSampleGuide}
              className="min-h-11 px-3.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Lightbulb className="w-4 h-4" />
              <span>Contoh Isi</span>
            </button>
          </div>
        </div>

        {/* Visual Step Progress Indicator */}
        <div className="px-4 sm:px-6 pb-3 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] sm:text-sm">
            <span className="font-bold text-slate-800">
              Progres Pengisian: {completedSteps} dari 4 bagian terisi
            </span>
            {autosavedLabel && (
              <span className="font-semibold text-[#0D5C46]">
                Draf tersimpan otomatis di perangkat ini ({autosavedLabel})
              </span>
            )}
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#0D5C46] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </header>

      {/* ZONE 2: SCROLLABLE FULL-PAGE READING CONTAINER */}
      <main className="flex-1 overflow-y-auto px-4 py-5 sm:py-6">
        <div className="w-full max-w-2xl mx-auto space-y-4 pb-8">
          {/* PENGANTAR SURVEI */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-[13px] sm:text-sm font-bold text-[#0D5C46]">
              <span className="px-3 py-1 rounded-lg bg-teal-50 border border-teal-200">
                Tahun Ajaran {campaign.academicYear} — {campaign.semester}
              </span>
              <span className="text-slate-700 font-medium">
                Mulai {formatMeetingDateWib(campaign.startDate)}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 leading-snug">
              {campaign.title}
            </h2>
            {campaign.description && (
              <p className="text-[15px] sm:text-base text-slate-700 leading-relaxed">
                {campaign.description}
              </p>
            )}
          </section>

          {formError && (
            <div
              role="alert"
              className="p-4 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 text-[15px] font-semibold flex items-start gap-3 leading-relaxed"
            >
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* BAGIAN 1: IDENTITAS PENGIRIM */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <span className="text-sm font-bold text-[#0D5C46] block">
                  Bagian 1 dari 4
                </span>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug">
                  Pilih Identitas Pengirim
                </h3>
              </div>
              <span className="px-3 py-1 rounded-lg bg-emerald-50 text-emerald-900 text-[13px] font-bold inline-flex items-center gap-1.5 shrink-0">
                <ShieldCheck className="w-4 h-4" />
                <span>Terlindungi</span>
              </span>
            </div>

            {campaign.identityPolicy === 'CHOICE' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setIdentityChoice('ANONYMOUS')}
                  className={`min-h-14 p-4 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                    identityChoice === 'ANONYMOUS'
                      ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                      : 'bg-slate-50 text-slate-900 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <EyeOff className="w-5 h-5 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <span className="text-[15px] sm:text-base font-bold block leading-snug">
                      Kirim sebagai Anonim
                    </span>
                    <span
                      className={`text-sm block leading-relaxed ${
                        identityChoice === 'ANONYMOUS' ? 'text-emerald-100' : 'text-slate-700'
                      }`}
                    >
                      Nama Anda tidak akan dicatat pada hasil survei
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIdentityChoice('NAMED');
                    if (!selectedUserId && currentUser?.id) {
                      setSelectedUserId(currentUser.id);
                    }
                  }}
                  className={`min-h-14 p-4 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                    identityChoice === 'NAMED'
                      ? 'bg-[#023246] text-white border-[#023246]'
                      : 'bg-slate-50 text-slate-900 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <UserCheck className="w-5 h-5 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <span className="text-[15px] sm:text-base font-bold block leading-snug">
                      Pilih Nama (Dropdown)
                    </span>
                    <span
                      className={`text-sm block leading-relaxed ${
                        identityChoice === 'NAMED' ? 'text-sky-100' : 'text-slate-700'
                      }`}
                    >
                      Cantumkan nama guru pengisi secara resmi
                    </span>
                  </div>
                </button>
              </div>
            ) : (
              <p className="text-[15px] text-slate-800 bg-slate-50 p-4 rounded-xl border border-slate-200 font-medium leading-relaxed">
                {campaign.identityPolicy === 'ANONYMOUS_ONLY'
                  ? 'Survei periode ini bersifat Anonim penuh demi objektivitas masukan.'
                  : 'Survei periode ini mewajibkan pencantuman Nama Guru.'}
              </p>
            )}

            <div className="space-y-4 pt-1">
              {identityChoice === 'NAMED' && (
                <div>
                  <label className="text-[15px] font-bold text-slate-900 block mb-2">
                    Nama Guru Pengisi
                  </label>
                  <select
                    value={selectedUserId || currentUser?.id || ''}
                    disabled={!canSelectAnyUser && Boolean(currentUser?.id)}
                    onChange={(e) => setSelectedUserId(e.target.value)}
                    className="w-full min-h-12 px-3.5 rounded-xl bg-white border border-slate-300 text-base sm:text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D5C46] disabled:bg-slate-50"
                  >
                    {selectableTeachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.full_name} ({t.position || t.role})
                      </option>
                    ))}
                  </select>
                  {!canSelectAnyUser && (
                    <span className="text-[13px] sm:text-sm text-slate-700 mt-2 block leading-relaxed">
                      Nama otomatis mengikuti akun Anda agar tidak tertukar dengan rekan guru lain.
                    </span>
                  )}
                </div>
              )}

              <div>
                <label className="text-[15px] font-bold text-slate-900 block mb-2">
                  Unit atau Jenjang Tugas Anda
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {UNIT_OPTIONS.map((unitOpt) => {
                    const selected = respondentUnit === unitOpt.value;
                    return (
                      <button
                        key={unitOpt.value}
                        type="button"
                        onClick={() => setRespondentUnit(unitOpt.value)}
                        className={`min-h-12 p-3.5 rounded-xl border text-left cursor-pointer transition-all ${
                          selected
                            ? 'bg-[#023246] text-white border-[#023246]'
                            : 'bg-slate-50 text-slate-900 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <span className="text-[15px] font-bold block leading-snug">
                          {unitOpt.title}
                        </span>
                        <span
                          className={`text-[13px] block mt-0.5 leading-snug ${
                            selected ? 'text-sky-100' : 'text-slate-600'
                          }`}
                        >
                          {unitOpt.subtitle}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* BAGIAN 2: BIDANG SOROTAN */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 space-y-4">
            <div className="space-y-1.5">
              <span className="text-sm font-bold text-[#0D5C46] block">
                Bagian 2 dari 4
              </span>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug">
                Bidang yang Ingin Disorot
              </h3>
              <p className="text-[15px] sm:text-base text-slate-700 leading-relaxed">
                Ketuk satu atau lebih topik yang paling relevan dengan kondisi sekolah saat ini.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {SWOT_TOPIC_TAGS.map((tag) => {
                const selected = topicTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`min-h-11 px-4 py-2 rounded-xl text-[14px] sm:text-[15px] font-semibold border transition-all cursor-pointer text-left ${
                      selected
                        ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                        : 'bg-slate-50 text-slate-900 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </section>

          {/* BAGIAN 3: PENILAIAN KONDISI SEKOLAH (PILIHAN PENUH RAMAH JEMPOL) */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 space-y-4">
            <div className="space-y-1.5">
              <span className="text-sm font-bold text-[#0D5C46] block">
                Bagian 3 dari 4
              </span>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug">
                Penilaian Kondisi Sekolah
              </h3>
              <p className="text-[15px] sm:text-base text-slate-700 leading-relaxed">
                Pilih penilaian kondisi tiap aspek berikut. Ketuk ulang pilihan yang sama untuk
                membatalkan bila aspek belum relevan.
              </p>
            </div>

            <div className="divide-y divide-slate-200">
              {SWOT_RATING_DIMENSIONS.map((dim) => {
                const activeVal = ratings[dim.key];
                return (
                  <div key={dim.key} className="py-5 first:pt-1 last:pb-0 space-y-3">
                    <div className="space-y-1">
                      <p className="text-base font-extrabold text-slate-900 leading-snug">
                        {dim.label}
                      </p>
                      <p className="text-[15px] text-slate-700 leading-relaxed">{dim.hint}</p>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5">
                      {LIKERT_SCALE_OPTIONS.map((opt) => {
                        const isSelected = activeVal === opt.score;
                        return (
                          <button
                            key={opt.score}
                            type="button"
                            onClick={() => handleSetScore(dim.key, opt.score)}
                            className={`min-h-12 w-full px-4 py-3 rounded-xl border text-left cursor-pointer transition-all flex items-center justify-between gap-3 ${
                              isSelected
                                ? 'bg-[#023246] text-white border-[#023246]'
                                : 'bg-slate-50 text-slate-900 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className={`w-9 h-9 rounded-lg text-base font-black flex items-center justify-center shrink-0 ${
                                  isSelected
                                    ? 'bg-white text-[#023246]'
                                    : 'bg-white border border-slate-300 text-slate-900'
                                }`}
                              >
                                {opt.score}
                              </span>
                              <div className="space-y-0.5 min-w-0">
                                <span className="text-[15px] sm:text-base font-bold block leading-snug">
                                  {opt.score} — {opt.label}
                                </span>
                                <span
                                  className={`text-[13px] sm:text-sm block leading-relaxed ${
                                    isSelected ? 'text-sky-100' : 'text-slate-700'
                                  }`}
                                >
                                  {opt.description}
                                </span>
                              </div>
                            </div>

                            {isSelected && (
                              <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* BAGIAN 4: 4 KUADRAN ANALISIS SWOT */}
          <section className="space-y-4">
            <div className="px-1 space-y-1.5">
              <span className="text-sm font-bold text-[#0D5C46] block">
                Bagian 4 dari 4
              </span>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug">
                Uraian Analisis SWOT Sekolah
              </h3>
              <p className="text-[15px] sm:text-base text-slate-700 leading-relaxed">
                Tuliskan poin dengan bahasa sehari-hari yang jelas. Minimal isi salah satu kotak
                di bawah ini.
              </p>
            </div>

            <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 border-l-4 border-l-emerald-600 space-y-2.5">
              <label className="text-base font-extrabold text-slate-900 block leading-snug">
                S — Kekuatan Internal (Strengths)
              </label>
              <p className="text-[15px] text-slate-700 leading-relaxed">
                Hal baik apa di sekolah atau rekan guru yang sudah berjalan baik dan patut
                dipertahankan?
              </p>
              <textarea
                rows={4}
                value={strengths}
                onChange={(e) => setStrengths(e.target.value)}
                placeholder="Contoh: Kekompakan guru, kedisiplinan pagi, dan komunikasi wali murid sudah berjalan solid..."
                className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-sm text-slate-900 leading-relaxed focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
              />
            </div>

            <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 border-l-4 border-l-amber-500 space-y-2.5">
              <label className="text-base font-extrabold text-slate-900 block leading-snug">
                W — Kelemahan atau Kendala Internal (Weaknesses)
              </label>
              <p className="text-[15px] text-slate-700 leading-relaxed">
                Kendala KBM, fasilitas, aturan, atau beban administrasi apa yang paling perlu
                segera dibenahi?
              </p>
              <textarea
                rows={4}
                value={weaknesses}
                onChange={(e) => setWeaknesses(e.target.value)}
                placeholder="Contoh: Wi-Fi kelas lantai 2 kurang stabil atau jadwal rapat terkadang mendadak..."
                className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-sm text-slate-900 leading-relaxed focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#023246]"
              />
            </div>

            <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 border-l-4 border-l-sky-600 space-y-2.5">
              <label className="text-base font-extrabold text-slate-900 block leading-snug">
                O — Peluang Pengembangan (Opportunities)
              </label>
              <p className="text-[15px] text-slate-700 leading-relaxed">
                Kesempatan apa dari pelatihan, teknologi, atau dukungan orang tua yang dapat
                dimanfaatkan?
              </p>
              <textarea
                rows={4}
                value={opportunities}
                onChange={(e) => setOpportunities(e.target.value)}
                placeholder="Contoh: Pelatihan pemanfaatan AI untuk perangkat ajar atau sinergi program wali murid..."
                className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-sm text-slate-900 leading-relaxed focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#023246]"
              />
            </div>

            <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 border-l-4 border-l-rose-600 space-y-2.5">
              <label className="text-base font-extrabold text-slate-900 block leading-snug">
                T — Ancaman atau Tantangan Eksternal (Threats)
              </label>
              <p className="text-[15px] text-slate-700 leading-relaxed">
                Tantangan dari luar sekolah (gawai siswa, lingkungan, cuaca, atau hal lain) apa yang
                perlu diwaspadai?
              </p>
              <textarea
                rows={4}
                value={threats}
                onChange={(e) => setThreats(e.target.value)}
                placeholder="Contoh: Kurangnya pengawasan gawai siswa di rumah membuat konsentrasi belajar menurun..."
                className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-sm text-slate-900 leading-relaxed focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-600"
              />
            </div>

            <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 space-y-2.5">
              <label className="text-base font-bold text-slate-900 block leading-snug">
                Saran Nyata untuk Sekolah (Opsional)
              </label>
              <textarea
                rows={3}
                value={suggestion}
                onChange={(e) => setSuggestion(e.target.value)}
                placeholder="Usulan tindakan cepat yang paling Anda harapkan..."
                className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-sm text-slate-900 leading-relaxed focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
              />
            </div>
          </section>
        </div>
      </main>

      {/* ZONE 3: STICKY BOTTOM SUBMIT BAR */}
      <footer className="sticky bottom-0 z-20 shrink-0 bg-white border-t border-slate-200 px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <div className="w-full max-w-2xl mx-auto">
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-12 px-4 rounded-xl bg-[#0D5C46] hover:bg-[#094333] disabled:opacity-60 active:scale-[0.98] text-white text-base font-black inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <CheckCircle2 className="w-5 h-5 animate-pulse" />
                <span>Mengirim Masukan SWOT...</span>
              </>
            ) : (
              <>
                <Send className="w-5 h-5" />
                <span>
                  {identityChoice === 'ANONYMOUS'
                    ? 'Kirim Analisis SWOT (Anonim)'
                    : 'Kirim Analisis SWOT (Dengan Nama)'}
                </span>
              </>
            )}
          </button>
        </div>
      </footer>
    </form>
  );
};
