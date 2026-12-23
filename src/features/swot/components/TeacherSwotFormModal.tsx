import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  EyeOff,
  Lightbulb,
  Send,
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

const SCORE_SHORT_LABELS: Record<number, string> = {
  1: 'Sangat Kurang',
  2: 'Kurang',
  3: 'Cukup',
  4: 'Baik',
  5: 'Sangat Baik',
};

const UNIT_SEGMENTS: ReadonlyArray<{ value: SwotRespondentUnit; label: string }> = [
  { value: 'SMP', label: 'SMP' },
  { value: 'SMA', label: 'SMA' },
  { value: 'UMUM', label: 'Umum' },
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

  const step1Done = Boolean(respondentUnit);
  const step2Done = topicTags.length > 0;
  const step3Done = Object.values(ratings).some((v) => typeof v === 'number');
  const step4Done = [strengths, weaknesses, opportunities, threats].some(
    (txt) => txt.trim().length >= 3
  );
  const completedSteps = [step1Done, step2Done, step3Done, step4Done].filter(Boolean).length;
  const progressPct = Math.round((completedSteps / 4) * 100);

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
      {/* ZONE 1: STICKY HEADER RAMPING */}
      <header className="bg-white border-b border-slate-200 shrink-0 sticky top-0 z-20 pt-[env(safe-area-inset-top)]">
        <div className="min-h-13 px-3 sm:px-5 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="Kembali ke Daftar Survei"
              className="min-h-10 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 inline-flex items-center gap-1.5 text-sm font-semibold cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali</span>
            </button>
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 leading-snug">
              Isi Survei SWOT
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {hasDraft && (
              <button
                type="button"
                onClick={handleDiscardDraft}
                aria-label="Hapus Draf Tersimpan"
                className="min-h-10 px-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleFillSampleGuide}
              className="min-h-10 px-3 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              <span>Contoh</span>
            </button>
          </div>
        </div>

        <div className="px-3 sm:px-5 pb-2 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-slate-600">
            <span className="font-medium">Progres: {completedSteps} dari 4 bagian</span>
            {autosavedLabel && (
              <span className="font-medium text-[#0D5C46]">
                Tersimpan otomatis ({autosavedLabel})
              </span>
            )}
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#0D5C46] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </header>

      {/* ZONE 2: SCROLLABLE BODY LEGA & TANPA KOTAK BERLAPIS */}
      <main className="flex-1 overflow-y-auto px-3 sm:px-5 py-3.5 sm:py-5">
        <div className="w-full max-w-xl mx-auto space-y-3.5 pb-6">
          {/* PENGANTAR RINGKAS */}
          <div className="bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200 space-y-1.5">
            <p className="text-xs font-semibold text-[#0D5C46]">
              TA {campaign.academicYear} ({campaign.semester}) · Mulai{' '}
              {formatMeetingDateWib(campaign.startDate)}
            </p>
            <h2 className="text-sm font-semibold text-slate-900 leading-snug">{campaign.title}</h2>
            {campaign.description && (
              <p className="text-sm text-slate-600 leading-relaxed">{campaign.description}</p>
            )}
          </div>

          {formError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-sm font-medium flex items-start gap-2.5 leading-relaxed"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* BAGIAN 1: IDENTITAS & UNIT */}
          <section className="bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">1. Identitas &amp; Unit Tugas</h3>
              <span className="text-xs text-slate-600">Bagian 1/4</span>
            </div>

            {campaign.identityPolicy === 'CHOICE' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIdentityChoice('ANONYMOUS')}
                  className={`min-h-11 px-3.5 py-2.5 rounded-xl text-left cursor-pointer transition-colors flex items-center gap-2.5 ${
                    identityChoice === 'ANONYMOUS'
                      ? 'bg-[#0D5C46] text-white'
                      : 'bg-slate-50 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <EyeOff className="w-4 h-4 shrink-0" />
                  <div>
                    <span className="text-sm font-semibold block leading-tight">Mode Anonim</span>
                    <span
                      className={`text-xs block ${
                        identityChoice === 'ANONYMOUS' ? 'text-emerald-100' : 'text-slate-600'
                      }`}
                    >
                      Nama dirahasiakan penuh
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
                  className={`min-h-11 px-3.5 py-2.5 rounded-xl text-left cursor-pointer transition-colors flex items-center gap-2.5 ${
                    identityChoice === 'NAMED'
                      ? 'bg-[#023246] text-white'
                      : 'bg-slate-50 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <UserCheck className="w-4 h-4 shrink-0" />
                  <div>
                    <span className="text-sm font-semibold block leading-tight">
                      Cantumkan Nama
                    </span>
                    <span
                      className={`text-xs block ${
                        identityChoice === 'NAMED' ? 'text-sky-100' : 'text-slate-600'
                      }`}
                    >
                      Pilih nama guru pengisi
                    </span>
                  </div>
                </button>
              </div>
            ) : (
              <p className="text-sm text-slate-600 bg-slate-50 px-3.5 py-2.5 rounded-xl leading-relaxed">
                {campaign.identityPolicy === 'ANONYMOUS_ONLY'
                  ? 'Survei ini bersifat anonim penuh.'
                  : 'Survei ini mewajibkan pencantuman nama guru.'}
              </p>
            )}

            {identityChoice === 'NAMED' && (
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-800 block">Nama Guru</label>
                <select
                  value={selectedUserId || currentUser?.id || ''}
                  disabled={!canSelectAnyUser && Boolean(currentUser?.id)}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="w-full min-h-11 px-3 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-sm font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D5C46] disabled:opacity-80"
                >
                  {selectableTeachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name} ({t.position || t.role})
                    </option>
                  ))}
                </select>
                {!canSelectAnyUser && (
                  <p className="text-xs text-slate-600">
                    Nama mengikuti akun Anda agar tidak tertukar.
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5 pt-1">
              <label className="text-sm font-semibold text-slate-800 block">Unit Tugas</label>
              <div className="grid grid-cols-3 gap-2">
                {UNIT_SEGMENTS.map((seg) => (
                  <button
                    key={seg.value}
                    type="button"
                    onClick={() => setRespondentUnit(seg.value)}
                    className={`min-h-11 rounded-xl text-sm font-semibold cursor-pointer transition-colors ${
                      respondentUnit === seg.value
                        ? 'bg-[#023246] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {seg.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* BAGIAN 2: BIDANG SOROTAN */}
          <section className="bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">2. Bidang Sorotan</h3>
              <span className="text-xs text-slate-600">Bagian 2/4</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Pilih satu atau lebih aspek yang paling relevan saat ini.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SWOT_TOPIC_TAGS.map((tag) => {
                const selected = topicTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`min-h-10 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#0D5C46] text-white'
                        : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </section>

          {/* BAGIAN 3: PENILAIAN CEPAT SKALA 1-5 YANG RINGKAS */}
          <section className="bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200">
            <div className="flex items-center justify-between gap-2 pb-2">
              <h3 className="text-sm font-semibold text-slate-900">3. Penilaian Kondisi Sekolah</h3>
              <span className="text-xs text-slate-600">Bagian 3/4</span>
            </div>

            <div className="divide-y divide-slate-100">
              {SWOT_RATING_DIMENSIONS.map((dim) => {
                const activeVal = ratings[dim.key];
                return (
                  <div key={dim.key} className="py-3 first:pt-1 last:pb-0 space-y-2">
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold text-slate-900 leading-snug">
                        {dim.label}
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed">{dim.hint}</p>
                    </div>

                    <div className="grid grid-cols-5 gap-1.5">
                      {[1, 2, 3, 4, 5].map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => handleSetScore(dim.key, num)}
                          className={`min-h-11 rounded-xl text-sm font-semibold cursor-pointer transition-colors ${
                            activeVal === num
                              ? 'bg-[#023246] text-white'
                              : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                          }`}
                        >
                          {num}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                      <span>1 Sangat Kurang</span>
                      <span className="font-semibold text-[#0D5C46]">
                        {activeVal ? `Pilihan: ${activeVal} · ${SCORE_SHORT_LABELS[activeVal]}` : 'Opsional'}
                      </span>
                      <span>5 Sangat Baik</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* BAGIAN 4: 4 KUADRAN ANALISIS SWOT (FLAT TANPA KOTAK BERLAPIS) */}
          <section className="bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200 divide-y divide-slate-100">
            <div className="pb-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">4. Uraian Analisis SWOT</h3>
                <span className="text-xs text-slate-600">Bagian 4/4</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Tuliskan poin singkat dengan bahasa sehari-hari (minimal isi 1 bidang).
              </p>
            </div>

            <div className="py-3 space-y-1.5">
              <label className="text-sm font-semibold text-emerald-900 block">
                S — Kekuatan Internal
              </label>
              <p className="text-xs text-slate-600 leading-relaxed">
                Hal baik yang sudah berjalan dan patut dipertahankan.
              </p>
              <textarea
                rows={3}
                value={strengths}
                onChange={(e) => setStrengths(e.target.value)}
                placeholder="Contoh: Kekompakan guru dan kedisiplinan pagi sudah berjalan solid..."
                className="w-full p-3 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-sm text-slate-900 leading-relaxed focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
              />
            </div>

            <div className="py-3 space-y-1.5">
              <label className="text-sm font-semibold text-amber-900 block">
                W — Kelemahan / Kendala Internal
              </label>
              <p className="text-xs text-slate-600 leading-relaxed">
                Kendala KBM, fasilitas, aturan, atau beban administrasi yang perlu dibenahi.
              </p>
              <textarea
                rows={3}
                value={weaknesses}
                onChange={(e) => setWeaknesses(e.target.value)}
                placeholder="Contoh: Wi-Fi lantai 2 kurang stabil atau jadwal rapat terkadang mendadak..."
                className="w-full p-3 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-sm text-slate-900 leading-relaxed focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#023246]"
              />
            </div>

            <div className="py-3 space-y-1.5">
              <label className="text-sm font-semibold text-sky-900 block">
                O — Peluang Pengembangan
              </label>
              <p className="text-xs text-slate-600 leading-relaxed">
                Kesempatan pelatihan, teknologi, atau dukungan orang tua yang bisa dimanfaatkan.
              </p>
              <textarea
                rows={3}
                value={opportunities}
                onChange={(e) => setOpportunities(e.target.value)}
                placeholder="Contoh: Pelatihan AI ajar untuk guru atau sinergi program wali murid..."
                className="w-full p-3 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-sm text-slate-900 leading-relaxed focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#023246]"
              />
            </div>

            <div className="py-3 space-y-1.5">
              <label className="text-sm font-semibold text-rose-900 block">
                T — Ancaman / Tantangan Eksternal
              </label>
              <p className="text-xs text-slate-600 leading-relaxed">
                Tantangan dari luar sekolah (gawai siswa, lingkungan, cuaca) yang perlu diwaspadai.
              </p>
              <textarea
                rows={3}
                value={threats}
                onChange={(e) => setThreats(e.target.value)}
                placeholder="Contoh: Kurangnya pengawasan gawai siswa di rumah menurunkan fokus belajar..."
                className="w-full p-3 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-sm text-slate-900 leading-relaxed focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-600"
              />
            </div>

            <div className="pt-3 space-y-1.5">
              <label className="text-sm font-semibold text-slate-900 block">
                Saran Nyata untuk Sekolah (Opsional)
              </label>
              <textarea
                rows={2}
                value={suggestion}
                onChange={(e) => setSuggestion(e.target.value)}
                placeholder="Usulan tindakan cepat yang paling Anda harapkan..."
                className="w-full p-3 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-sm text-slate-900 leading-relaxed focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
              />
            </div>
          </section>
        </div>
      </main>

      {/* ZONE 3: STICKY BOTTOM BAR TIPIS */}
      <footer className="sticky bottom-0 z-20 shrink-0 bg-white border-t border-slate-200 px-3 sm:px-5 py-2.5 pb-[max(10px,env(safe-area-inset-bottom))]">
        <div className="w-full max-w-xl mx-auto">
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-11 px-4 rounded-xl bg-[#0D5C46] hover:bg-[#094333] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <CheckCircle2 className="w-4 h-4 animate-pulse" />
                <span>Mengirim Masukan SWOT...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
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
