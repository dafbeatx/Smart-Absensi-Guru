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
import { formatMeetingDateTimeWib, formatMeetingDateWib } from '../../../utils/meeting-minutes-draft.utils';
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
  onClose: () => void;
}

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
    const hasContent =
      Boolean(strengths.trim()) ||
      Boolean(weaknesses.trim()) ||
      Boolean(opportunities.trim()) ||
      Boolean(threats.trim()) ||
      Boolean(suggestion.trim()) ||
      topicTags.length > 0 ||
      Object.keys(ratings).length > 0;
    if (!hasContent) return;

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
      {/* ZONE 1: STICKY FULL-WIDTH HEADER */}
      <header className="min-h-14 sm:min-h-16 px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 sticky top-0 z-20 pt-[env(safe-area-inset-top)]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Kembali ke Daftar Survei"
            className="min-h-11 min-w-11 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 inline-flex items-center justify-center gap-1.5 text-sm font-bold cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-black text-slate-900 truncate">
              Pengisian Survei SWOT
            </h1>
            {autosavedLabel && (
              <p className="text-xs font-semibold text-[#0D5C46] truncate">
                Tersimpan otomatis ({autosavedLabel})
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasDraft && (
            <button
              type="button"
              onClick={handleDiscardDraft}
              className="min-h-11 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span className="hidden sm:inline">Bersihkan</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleFillSampleGuide}
            className="min-h-11 px-3 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Lightbulb className="w-4 h-4" />
            <span>Contoh</span>
          </button>
        </div>
      </header>

      {/* ZONE 2: SCROLLABLE FULL-PAGE READING CONTAINER */}
      <main className="flex-1 overflow-y-auto px-4 py-5 sm:py-6">
        <div className="w-full max-w-2xl mx-auto space-y-5 pb-8">
          {/* PENGANTAR SURVEI */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#0D5C46]">
              <span className="px-2.5 py-1 rounded-lg bg-teal-50 border border-teal-200">
                TA {campaign.academicYear} • {campaign.semester}
              </span>
              <span className="text-slate-500 font-medium">
                Mulai {formatMeetingDateWib(campaign.startDate)}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 leading-snug">
              {campaign.title}
            </h2>
            {campaign.description && (
              <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
                {campaign.description}
              </p>
            )}
          </section>

          {formError && (
            <div
              role="alert"
              className="p-4 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 text-sm font-semibold flex items-start gap-2.5 leading-relaxed"
            >
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* LANGKAH 1: IDENTITAS PENGIRIM */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <span className="text-xs font-bold text-[#0D5C46] block">
                  Langkah 1 dari 4
                </span>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                  Pilih Identitas Pengirim
                </h3>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-900 text-xs font-bold inline-flex items-center gap-1 shrink-0">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Aman</span>
              </span>
            </div>

            {campaign.identityPolicy === 'CHOICE' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setIdentityChoice('ANONYMOUS')}
                  className={`min-h-14 p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                    identityChoice === 'ANONYMOUS'
                      ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                      : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <EyeOff className="w-5 h-5 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <span className="text-sm sm:text-base font-bold block">
                      Kirim sebagai Anonim
                    </span>
                    <span
                      className={`text-xs sm:text-sm block ${
                        identityChoice === 'ANONYMOUS' ? 'text-emerald-100' : 'text-slate-600'
                      }`}
                    >
                      Nama Anda dirahasiakan penuh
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
                  className={`min-h-14 p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-3 ${
                    identityChoice === 'NAMED'
                      ? 'bg-[#023246] text-white border-[#023246]'
                      : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <UserCheck className="w-5 h-5 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <span className="text-sm sm:text-base font-bold block">
                      Pilih Nama (Dropdown)
                    </span>
                    <span
                      className={`text-xs sm:text-sm block ${
                        identityChoice === 'NAMED' ? 'text-sky-100' : 'text-slate-600'
                      }`}
                    >
                      Cantumkan nama guru pengisi
                    </span>
                  </div>
                </button>
              </div>
            ) : (
              <p className="text-sm text-slate-700 bg-slate-50 p-3.5 rounded-xl border border-slate-200 font-medium leading-relaxed">
                {campaign.identityPolicy === 'ANONYMOUS_ONLY'
                  ? 'Survei periode ini bersifat Anonim penuh demi objektivitas masukan.'
                  : 'Survei periode ini mewajibkan pemilihan Nama Guru.'}
              </p>
            )}

            <div className="space-y-4 pt-1">
              {identityChoice === 'NAMED' && (
                <div>
                  <label className="text-sm font-bold text-slate-800 block mb-1.5">
                    Pilih Nama Guru
                  </label>
                  <select
                    value={selectedUserId || currentUser?.id || ''}
                    disabled={!canSelectAnyUser && Boolean(currentUser?.id)}
                    onChange={(e) => setSelectedUserId(e.target.value)}
                    className="w-full min-h-12 px-3.5 rounded-xl bg-white border border-slate-300 text-base font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D5C46] disabled:bg-slate-50"
                  >
                    {selectableTeachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.full_name} ({t.position || t.role})
                      </option>
                    ))}
                  </select>
                  {!canSelectAnyUser && (
                    <span className="text-xs text-slate-500 mt-1.5 block leading-relaxed">
                      Nama otomatis mengikuti akun Anda agar tidak tertukar dengan guru lain.
                    </span>
                  )}
                </div>
              )}

              <div>
                <label className="text-sm font-bold text-slate-800 block mb-2">
                  Unit / Jenjang Tugas Anda
                </label>
                <div className="grid grid-cols-3 gap-2.5">
                  {(['SMP', 'SMA', 'UMUM'] as const).map((unitOpt) => (
                    <button
                      key={unitOpt}
                      type="button"
                      onClick={() => setRespondentUnit(unitOpt)}
                      className={`min-h-12 rounded-xl border text-sm font-bold cursor-pointer transition-all ${
                        respondentUnit === unitOpt
                          ? 'bg-[#023246] text-white border-[#023246]'
                          : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {unitOpt === 'UMUM' ? 'Lintas Unit' : unitOpt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* LANGKAH 2: BIDANG SOROTAN */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 space-y-3.5">
            <div className="space-y-1">
              <span className="text-xs font-bold text-[#0D5C46] block">
                Langkah 2 dari 4
              </span>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                Bidang yang Ingin Disorot
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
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
                    className={`min-h-11 px-3.5 rounded-xl text-sm font-semibold border transition-all cursor-pointer ${
                      selected
                        ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                        : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </section>

          {/* LANGKAH 3: PENILAIAN CEPAT 1-5 */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 space-y-4">
            <div className="space-y-1">
              <span className="text-xs font-bold text-[#0D5C46] block">
                Langkah 3 dari 4
              </span>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                Penilaian Kondisi Sekolah
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Skala 1 (Kurang Sekali) sampai 5 (Sangat Baik). Boleh dikosongkan bila tidak relevan.
              </p>
            </div>

            <div className="divide-y divide-slate-100">
              {SWOT_RATING_DIMENSIONS.map((dim) => {
                const activeVal = ratings[dim.key];
                return (
                  <div key={dim.key} className="py-4 first:pt-1 last:pb-0 space-y-2.5">
                    <div>
                      <p className="text-sm sm:text-base font-bold text-slate-900">{dim.label}</p>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {dim.hint}
                      </p>
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {[1, 2, 3, 4, 5].map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => handleSetScore(dim.key, num)}
                          className={`min-h-12 rounded-xl border text-base font-black cursor-pointer transition-all ${
                            activeVal === num
                              ? 'bg-[#023246] text-white border-[#023246]'
                              : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {num}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* LANGKAH 4: 4 KUADRAN ANALISIS SWOT */}
          <section className="space-y-4">
            <div className="px-1 space-y-1">
              <span className="text-xs font-bold text-[#0D5C46] block">
                Langkah 4 dari 4
              </span>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                Uraian Analisis SWOT Sekolah
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Tulis poin singkat dengan bahasa sehari-hari. Minimal isi salah satu kolom di bawah ini.
              </p>
            </div>

            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 border-l-4 border-l-emerald-600 space-y-2">
              <label className="text-base font-extrabold text-slate-900 block">
                S — Kekuatan Internal (Strengths)
              </label>
              <p className="text-sm text-slate-600 leading-relaxed">
                Hal baik apa di sekolah/rekan guru yang sudah berjalan baik dan patut dipertahankan?
              </p>
              <textarea
                rows={4}
                value={strengths}
                onChange={(e) => setStrengths(e.target.value)}
                placeholder="Contoh: Kekompakan guru, kedisiplinan pagi, dan komunikasi wali murid sudah solid..."
                className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base text-slate-900 leading-relaxed focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
              />
            </div>

            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 border-l-4 border-l-amber-500 space-y-2">
              <label className="text-base font-extrabold text-slate-900 block">
                W — Kelemahan / Kendala Internal (Weaknesses)
              </label>
              <p className="text-sm text-slate-600 leading-relaxed">
                Kendala KBM, fasilitas, aturan, atau beban administrasi apa yang paling perlu dibenahi?
              </p>
              <textarea
                rows={4}
                value={weaknesses}
                onChange={(e) => setWeaknesses(e.target.value)}
                placeholder="Contoh: Wi-Fi kelas lantai 2 kurang stabil atau jadwal rapat mendadak..."
                className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base text-slate-900 leading-relaxed focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#023246]"
              />
            </div>

            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 border-l-4 border-l-sky-600 space-y-2">
              <label className="text-base font-extrabold text-slate-900 block">
                O — Peluang Pengembangan (Opportunities)
              </label>
              <p className="text-sm text-slate-600 leading-relaxed">
                Kesempatan apa dari pelatihan, teknologi, atau dukungan orang tua yang bisa dimanfaatkan?
              </p>
              <textarea
                rows={4}
                value={opportunities}
                onChange={(e) => setOpportunities(e.target.value)}
                placeholder="Contoh: Pelatihan AI ajar untuk guru atau sinergi program wali murid..."
                className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base text-slate-900 leading-relaxed focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#023246]"
              />
            </div>

            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 border-l-4 border-l-rose-600 space-y-2">
              <label className="text-base font-extrabold text-slate-900 block">
                T — Ancaman / Tantangan Eksternal (Threats)
              </label>
              <p className="text-sm text-slate-600 leading-relaxed">
                Tantangan dari luar sekolah (gawai siswa, lingkungan, cuaca, persaingan) apa yang perlu diwaspadai?
              </p>
              <textarea
                rows={4}
                value={threats}
                onChange={(e) => setThreats(e.target.value)}
                placeholder="Contoh: Kurangnya kontrol gawai siswa di rumah membuat fokus belajar menurun..."
                className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base text-slate-900 leading-relaxed focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-600"
              />
            </div>

            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 space-y-2">
              <label className="text-sm sm:text-base font-bold text-slate-900 block">
                Saran Nyata untuk Sekolah (Opsional)
              </label>
              <textarea
                rows={2}
                value={suggestion}
                onChange={(e) => setSuggestion(e.target.value)}
                placeholder="Usulan tindakan cepat yang paling Anda harapkan..."
                className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base text-slate-900 leading-relaxed focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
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
