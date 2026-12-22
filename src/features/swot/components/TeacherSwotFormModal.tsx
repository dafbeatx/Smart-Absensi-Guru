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
import { SWOT_RATING_DIMENSIONS, SWOT_TOPIC_TAGS } from '../../../types/teacher-swot.types';
import { isLeadershipRole } from '../../../utils/meeting-minutes-rbac.utils';
import { formatMeetingDateTimeWib } from '../../../utils/meeting-minutes-draft.utils';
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
  const isLeadership = isLeadershipRole(currentUser?.role);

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
      'Perlu peremajaan sebagian perangkat proyektor/Wi-Fi kelas agar media ajar digital lebih lancar.'
    );
    setOpportunities(
      'Pelatihan pemanfaatan AI dan integrasi bank soal digital memudahkan penyusunan asesmen guru.'
    );
    setThreats(
      'Kurangnya kontrol penggunaan gawai anak di rumah memengaruhi konsentrasi belajar di kelas.'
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
        'Mohon isi minimal satu kolom analisis SWOT (Kekuatan, Kelemahan, Peluang, atau Ancaman).'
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
            ? isLeadership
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

  const selectableTeachers = teachers.length > 0
    ? teachers
    : currentUser
      ? [currentUser]
      : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 md:p-4 md:backdrop-blur-xs">
      <form
        onSubmit={handleFormSubmit}
        className="w-full h-dvh md:h-auto md:max-h-[92vh] md:max-w-3xl bg-slate-50 md:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* ZONE 1: STICKY HEADER */}
        <header className="h-14 sm:h-16 px-4 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0 sticky top-0 z-20 pt-[env(safe-area-inset-top)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Formulir SWOT"
              className="min-h-11 min-w-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black text-slate-900 truncate">
                Isi Survei Analisis SWOT
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {autosavedLabel
                  ? `Draf tersimpan otomatis (${autosavedLabel})`
                  : campaign.title}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasDraft && (
              <button
                type="button"
                onClick={handleDiscardDraft}
                className="min-h-11 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Bersihkan</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleFillSampleGuide}
              className="min-h-11 px-3 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Contoh</span>
            </button>
          </div>
        </header>

        {/* ZONE 2: SCROLLABLE BODY */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {formError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs sm:text-sm flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* PILIHAN IDENTITAS: ANONIM VS DROPDOWN NAMA */}
          <section className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                1. Identitas Pengirim
              </h3>
              <span className="text-[11px] font-bold text-[#0D5C46] inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Aman &amp; Terlindung</span>
              </span>
            </div>

            {campaign.identityPolicy === 'CHOICE' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setIdentityChoice('ANONYMOUS')}
                  className={`min-h-12 p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                    identityChoice === 'ANONYMOUS'
                      ? 'bg-[#0D5C46] text-white border-[#0D5C46] shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <EyeOff className="w-4 h-4 shrink-0" />
                  <div>
                    <span className="text-xs sm:text-sm font-black block">
                      Kirim sebagai Anonim
                    </span>
                    <span
                      className={`text-[11px] block ${
                        identityChoice === 'ANONYMOUS' ? 'text-emerald-100' : 'text-slate-500'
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
                  className={`min-h-12 p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                    identityChoice === 'NAMED'
                      ? 'bg-[#023246] text-white border-[#023246] shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <UserCheck className="w-4 h-4 shrink-0" />
                  <div>
                    <span className="text-xs sm:text-sm font-black block">
                      Pilih Nama (Dropdown)
                    </span>
                    <span
                      className={`text-[11px] block ${
                        identityChoice === 'NAMED' ? 'text-sky-100' : 'text-slate-500'
                      }`}
                    >
                      Tampilkan nama guru pengisi
                    </span>
                  </div>
                </button>
              </div>
            ) : (
              <p className="text-xs sm:text-sm text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200 font-semibold">
                {campaign.identityPolicy === 'ANONYMOUS_ONLY'
                  ? 'Survei periode ini dikunci sebagai Anonim penuh demi objektivitas masukan.'
                  : 'Survei periode ini mewajibkan pencantuman Nama Guru.'}
              </p>
            )}

            {/* Dropdown Nama + Unit Pengajar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {identityChoice === 'NAMED' && (
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5">
                    Pilih Nama Guru
                  </label>
                  <select
                    value={selectedUserId || currentUser?.id || ''}
                    disabled={!isLeadership && Boolean(currentUser?.id)}
                    onChange={(e) => setSelectedUserId(e.target.value)}
                    className="w-full min-h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D5C46] disabled:opacity-90"
                  >
                    {selectableTeachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.full_name} ({t.position || t.role})
                      </option>
                    ))}
                  </select>
                  {!isLeadership && (
                    <span className="text-[11px] text-slate-500 mt-1 block">
                      Otomatis terkunci pada akun Anda untuk mencegah salah pilih nama rekan.
                    </span>
                  )}
                </div>
              )}

              <div className={identityChoice === 'ANONYMOUS' ? 'sm:col-span-2' : ''}>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">
                  Unit / Jenjang Tugas Anda
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['SMP', 'SMA', 'UMUM'] as const).map((unitOpt) => (
                    <button
                      key={unitOpt}
                      type="button"
                      onClick={() => setRespondentUnit(unitOpt)}
                      className={`min-h-11 rounded-xl border text-xs sm:text-sm font-bold cursor-pointer transition-all ${
                        respondentUnit === unitOpt
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {unitOpt === 'UMUM' ? 'Lintas Unit' : unitOpt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* BIDANG / TOPIK FOKUS */}
          <section className="bg-white rounded-2xl p-4 border border-slate-200 space-y-2.5">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
              2. Bidang yang Paling Ingin Disorot (Pilih Boleh Lebih dari Satu)
            </h3>
            <div className="flex flex-wrap gap-2">
              {SWOT_TOPIC_TAGS.map((tag) => {
                const selected = topicTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`min-h-11 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      selected
                        ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </section>

          {/* PENILAIAN SKALA SINGKAT (OPSIONAL) */}
          <section className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3">
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                3. Penilaian Cepat Kondisi Sekolah (1 = Kurang Sekali, 5 = Sangat Baik)
              </h3>
            </div>
            <div className="space-y-3">
              {SWOT_RATING_DIMENSIONS.map((dim) => {
                const activeVal = ratings[dim.key];
                return (
                  <div
                    key={dim.key}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2"
                  >
                    <div>
                      <p className="text-xs sm:text-sm font-bold text-slate-900">{dim.label}</p>
                      <p className="text-[11px] text-slate-500">{dim.hint}</p>
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {[1, 2, 3, 4, 5].map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => handleSetScore(dim.key, num)}
                          className={`min-h-11 rounded-xl border text-sm font-black cursor-pointer transition-all ${
                            activeVal === num
                              ? 'bg-[#023246] text-white border-[#023246]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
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

          {/* 4 KUADRAN ANALISIS SWOT */}
          <section className="bg-white rounded-2xl p-4 border border-slate-200 space-y-4">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
              4. Masukan 4 Kuadran Analisis SWOT
            </h3>

            <div className="space-y-1.5 p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200">
              <label className="text-xs sm:text-sm font-black text-emerald-950 block">
                S — Kekuatan Internal Sekolah (Strengths)
              </label>
              <p className="text-[11px] text-emerald-800">
                Apa keunggulan utama sekolah/rekan guru yang sudah baik dan layak dipertahankan?
              </p>
              <textarea
                rows={3}
                value={strengths}
                onChange={(e) => setStrengths(e.target.value)}
                placeholder="Contoh: Kekompakan guru, kedisiplinan pagi, dan komunikasi wali murid sudah solid..."
                className="w-full p-3 rounded-xl bg-white border border-emerald-200 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
              />
            </div>

            <div className="space-y-1.5 p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200">
              <label className="text-xs sm:text-sm font-black text-amber-950 block">
                W — Kelemahan / Kendala Internal (Weaknesses)
              </label>
              <p className="text-[11px] text-amber-900">
                Kendala KBM, fasilitas, aturan, atau beban administrasi apa yang paling terasa menghambat?
              </p>
              <textarea
                rows={3}
                value={weaknesses}
                onChange={(e) => setWeaknesses(e.target.value)}
                placeholder="Contoh: Wi-Fi kelas lantai 2 kurang stabil atau jadwal rapat mendadak..."
                className="w-full p-3 rounded-xl bg-white border border-amber-200 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#023246]"
              />
            </div>

            <div className="space-y-1.5 p-3.5 rounded-2xl bg-sky-50/70 border border-sky-200">
              <label className="text-xs sm:text-sm font-black text-sky-950 block">
                O — Peluang Pengembangan (Opportunities)
              </label>
              <p className="text-[11px] text-sky-900">
                Kesempatan apa dari luar/teknologi/program pelatihan yang bisa dimanfaatkan sekolah?
              </p>
              <textarea
                rows={3}
                value={opportunities}
                onChange={(e) => setOpportunities(e.target.value)}
                placeholder="Contoh: Pelatihan AI ajar untuk guru atau sinergi program orang tua..."
                className="w-full p-3 rounded-xl bg-white border border-sky-200 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#023246]"
              />
            </div>

            <div className="space-y-1.5 p-3.5 rounded-2xl bg-rose-50/70 border border-rose-200">
              <label className="text-xs sm:text-sm font-black text-rose-950 block">
                T — Ancaman / Tantangan Eksternal (Threats)
              </label>
              <p className="text-[11px] text-rose-900">
                Faktor luar apa (gawai siswa, lingkungan, cuaca, persaingan) yang perlu diantisipasi?
              </p>
              <textarea
                rows={3}
                value={threats}
                onChange={(e) => setThreats(e.target.value)}
                placeholder="Contoh: Kecanduan gawai di rumah membuat fokus belajar siswa menurun..."
                className="w-full p-3 rounded-xl bg-white border border-rose-200 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 block">
                Saran Tambahan untuk Pimpinan (Opsional)
              </label>
              <input
                type="text"
                value={suggestion}
                onChange={(e) => setSuggestion(e.target.value)}
                placeholder="Usulan singkat tindakan nyata yang diharapkan segera..."
                className="w-full min-h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
              />
            </div>
          </section>
        </div>

        {/* ZONE 3: STICKY BOTTOM BAR */}
        <footer className="sticky bottom-0 z-20 shrink-0 bg-white border-t border-slate-200 px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-12 px-4 rounded-xl bg-[#0D5C46] hover:bg-[#094333] disabled:opacity-60 active:scale-[0.98] text-white text-sm font-black inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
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
        </footer>
      </form>
    </div>
  );
};
