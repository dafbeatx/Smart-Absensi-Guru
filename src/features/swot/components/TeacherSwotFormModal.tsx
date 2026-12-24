import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  EyeOff,
  Lightbulb,
  Lock,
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
  SwotTeacherDirectoryItem,
} from '../../../types/teacher-swot.types';
import {
  isSwotCampaignManagerRole,
  SWOT_RATING_DIMENSIONS,
  SWOT_TOPIC_TAGS,
} from '../../../types/teacher-swot.types';
import { formatMeetingDateTimeWib } from '../../../utils/meeting-minutes-draft.utils';
import {
  clearSwotLocalDraft,
  loadSwotLocalDraft,
  saveSwotLocalDraft,
  TeacherSwotRepository,
} from '../../../repositories/TeacherSwotRepository';
import {
  evaluateSwotWizardSubmitGuard,
  SWOT_STEP_TRANSITION_COOLDOWN_MS,
  SWOT_TOTAL_STEPS,
  validateSwotWizardStep2,
} from '../../../utils/swot-wizard-guard.utils';
import { BACK_PRIORITIES, useBackHandler } from '../../../hooks/useBackNavigation';

export interface TeacherSwotFormModalProps {
  campaign: SwotCampaignSummary;
  currentUser?: UserProfile | null;
  teachers: UserProfile[];
  authToken?: string;
  onSubmit: (dto: SubmitSwotResponseDTO) => Promise<void>;
  onClose: (hadSavedDraft?: boolean) => void;
}

type WizardStep = 1 | 2 | 3 | 4;

const STEP_LABELS: Record<WizardStep, string> = {
  1: 'Identitas & Unit',
  2: 'Bidang Sorotan',
  3: 'Penilaian & SWOT',
  4: 'Konfirmasi & Kirim',
};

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

const SHORT_ID_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function formatShortDateWib(dateStr?: string | null): string {
  const clean = String(dateStr || '').trim();
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return clean || '-';
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (monthIdx < 0 || monthIdx > 11) return clean;
  return `${day} ${SHORT_ID_MONTHS[monthIdx]} ${year}`;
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
  authToken,
  onSubmit,
  onClose,
}) => {
  const userId = currentUser?.id || 'anon';
  const canSelectAnyUser = isSwotCampaignManagerRole(currentUser?.role);
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const enteredFinalStepAtRef = useRef<number>(0);
  const explicitSubmitIntentRef = useRef<boolean>(false);

  const forcedPolicy = campaign.identityPolicy;
  const defaultIdentity: SwotIdentityChoice =
    forcedPolicy === 'NAMED_ONLY' ? 'NAMED' : 'ANONYMOUS';

  const [currentStep, setCurrentStep] = useState<WizardStep>(1);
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

  // Optional Leadership-Only Peer Coaching Note (OFF by default)
  const [coachingEnabled, setCoachingEnabled] = useState(false);
  const [coachingTargetTeacherId, setCoachingTargetTeacherId] = useState('');
  const [coachingStrengthsToKeep, setCoachingStrengthsToKeep] = useState('');
  const [coachingConstructiveSuggestion, setCoachingConstructiveSuggestion] = useState('');
  const [directoryTeachers, setDirectoryTeachers] = useState<SwotTeacherDirectoryItem[]>([]);
  const [isLoadingDirectory, setIsLoadingDirectory] = useState(false);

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
    Object.values(ratings).some((v) => typeof v === 'number') ||
    (coachingEnabled &&
      (Boolean(coachingTargetTeacherId) ||
        Boolean(coachingStrengthsToKeep.trim()) ||
        Boolean(coachingConstructiveSuggestion.trim())));

  const scrollBodyTop = () => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Restore local draft on open (including currentStep & optional coaching fields)
  useEffect(() => {
    const saved = loadSwotLocalDraft(userId, campaign.id);
    if (!saved) return;
    if (saved.currentStep && [1, 2, 3, 4].includes(saved.currentStep)) {
      setCurrentStep(saved.currentStep);
      if (saved.currentStep === SWOT_TOTAL_STEPS) {
        enteredFinalStepAtRef.current = Date.now();
        explicitSubmitIntentRef.current = false;
      }
    }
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
    setCoachingEnabled(Boolean(saved.coachingEnabled));
    setCoachingTargetTeacherId(saved.coachingTargetTeacherId || '');
    setCoachingStrengthsToKeep(saved.coachingStrengthsToKeep || '');
    setCoachingConstructiveSuggestion(saved.coachingConstructiveSuggestion || '');
    setHasDraft(true);
    setAutosavedLabel(formatMeetingDateTimeWib(saved.updatedAtIso));
  }, [userId, campaign.id, forcedPolicy]);

  // Lazy-load complete teacher name directory ONLY when optional coaching note is turned ON
  // (Always prefers complete server directory and merges local teachers as offline fallback)
  useEffect(() => {
    if (!coachingEnabled || directoryTeachers.length > 0) return;

    let cancelled = false;
    setIsLoadingDirectory(true);

    const mergeTeachers = (serverList: SwotTeacherDirectoryItem[]): SwotTeacherDirectoryItem[] => {
      const byId = new Map<string, SwotTeacherDirectoryItem>();
      for (const item of serverList) {
        if (item?.id && item?.fullName) byId.set(item.id, item);
      }
      for (const u of teachers) {
        if (u?.id && u?.full_name && u.is_active !== false && !byId.has(u.id)) {
          byId.set(u.id, { id: u.id, fullName: u.full_name });
        }
      }
      return Array.from(byId.values()).sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));
    };

    void TeacherSwotRepository.getTeacherDirectory(authToken)
      .then((list) => {
        if (!cancelled) {
          setDirectoryTeachers(mergeTeachers(Array.isArray(list) ? list : []));
        }
      })
      .catch(() => {
        if (!cancelled && teachers.length > 0) {
          setDirectoryTeachers(mergeTeachers([]));
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingDirectory(false);
      });

    return () => {
      cancelled = true;
    };
  }, [coachingEnabled, directoryTeachers.length, teachers, authToken]);

  // Autosave draft including currentStep & coaching fields
  useEffect(() => {
    if (!hasTypedContent && currentStep === 1) return;

    const timer = setTimeout(() => {
      const nowIso = new Date().toISOString();
      const ok = saveSwotLocalDraft(userId, {
        campaignId: campaign.id,
        currentStep,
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
        coachingEnabled,
        coachingTargetTeacherId,
        coachingStrengthsToKeep,
        coachingConstructiveSuggestion,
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
    currentStep,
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
    coachingEnabled,
    coachingTargetTeacherId,
    coachingStrengthsToKeep,
    coachingConstructiveSuggestion,
  ]);

  const flushAndClose = () => {
    let savedNow = hasDraft;
    if (hasTypedContent || currentStep > 1) {
      const nowIso = new Date().toISOString();
      savedNow = saveSwotLocalDraft(userId, {
        campaignId: campaign.id,
        currentStep,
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
        coachingEnabled,
        coachingTargetTeacherId,
        coachingStrengthsToKeep,
        coachingConstructiveSuggestion,
        updatedAtIso: nowIso,
      });
    }
    onClose(savedNow);
  };

  const handleHeaderOrAndroidBack = () => {
    setFormError(null);
    if (currentStep > 1) {
      setCurrentStep((prev) => (prev > 1 ? ((prev - 1) as WizardStep) : 1));
      scrollBodyTop();
      return;
    }
    flushAndClose();
  };

  // Android Back steps backward 4 -> 3 -> 2 -> 1 before closing modal
  useBackHandler({
    id: 'teacher-swot-form-wizard-back',
    isOpen: true,
    priority: BACK_PRIORITIES.MODAL + 10,
    title: 'Langkah Survei SWOT',
    onBack: () => {
      handleHeaderOrAndroidBack();
      return true;
    },
  });

  const toggleTag = (tag: string) => {
    setFormError(null);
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
    setFormError(null);
  };

  const handleDiscardDraft = () => {
    clearSwotLocalDraft(userId, campaign.id);
    setCurrentStep(1);
    setTopicTags([]);
    setRatings({});
    setStrengths('');
    setWeaknesses('');
    setOpportunities('');
    setThreats('');
    setSuggestion('');
    setCoachingEnabled(false);
    setCoachingTargetTeacherId('');
    setCoachingStrengthsToKeep('');
    setCoachingConstructiveSuggestion('');
    setHasDraft(false);
    setAutosavedLabel(null);
    setFormError(null);
  };

  const handleNextStep = () => {
    setFormError(null);
    explicitSubmitIntentRef.current = false;

    if (currentStep === 1) {
      if (!respondentUnit) {
        setFormError('Pilih unit tugas Anda terlebih dahulu.');
        return;
      }
      if (identityChoice === 'NAMED' && !(selectedUserId || currentUser?.id)) {
        setFormError('Pilih nama guru terlebih dahulu sebelum melanjutkan.');
        return;
      }
      setCurrentStep(2);
      scrollBodyTop();
      return;
    }

    if (currentStep === 2) {
      const step2Check = validateSwotWizardStep2(topicTags);
      if (!step2Check.ok) {
        setFormError(step2Check.message);
        scrollBodyTop();
        return;
      }
      setCurrentStep(3);
      scrollBodyTop();
      return;
    }

    if (currentStep === 3) {
      if ([strengths, weaknesses, opportunities, threats].every((v) => v.trim().length < 3)) {
        setFormError(
          'Isi minimal satu kolom analisis SWOT (Kekuatan, Kelemahan, Peluang, atau Ancaman) sebelum lanjut ke langkah konfirmasi.'
        );
        return;
      }
      enteredFinalStepAtRef.current = Date.now();
      setCurrentStep(4);
      scrollBodyTop();
    }
  };

  const handlePrevStep = () => {
    setFormError(null);
    explicitSubmitIntentRef.current = false;
    if (currentStep > 1) {
      setCurrentStep((prev) => (prev - 1) as WizardStep);
      scrollBodyTop();
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const hadExplicitIntent = explicitSubmitIntentRef.current;
    explicitSubmitIntentRef.current = false;

    const decision = evaluateSwotWizardSubmitGuard({
      currentStep,
      totalSteps: SWOT_TOTAL_STEPS,
      explicitSubmitIntent: hadExplicitIntent,
      enteredFinalStepAtMs: enteredFinalStepAtRef.current,
      cooldownMs: SWOT_STEP_TRANSITION_COOLDOWN_MS,
    });

    if (!decision.allowed) {
      if (decision.action === 'ADVANCE_STEP') {
        handleNextStep();
      }
      return;
    }

    setFormError(null);

    const step2Check = validateSwotWizardStep2(topicTags);
    if (!step2Check.ok) {
      setCurrentStep(2);
      setFormError(step2Check.message);
      scrollBodyTop();
      return;
    }

    if ([strengths, weaknesses, opportunities, threats].every((v) => v.trim().length < 3)) {
      setFormError(
        'Mohon isi minimal satu kotak analisis SWOT (Kekuatan, Kelemahan, Peluang, atau Ancaman) di Langkah 3.'
      );
      return;
    }

    let coachingPayload: SubmitSwotResponseDTO['coachingFeedback'] = null;
    if (coachingEnabled) {
      if (!coachingTargetTeacherId) {
        setFormError('Pilih nama guru yang dituju pada Catatan Pembinaan, atau matikan opsi ini jika tidak ingin mengisi.');
        return;
      }
      if (coachingStrengthsToKeep.trim().length < 3 || coachingConstructiveSuggestion.trim().length < 3) {
        setFormError(
          'Agar umpan balik tetap berimbang dan membangun, isi keduanya: Hal Baik yang Patut Dipertahankan dan Saran Perbaikan.'
        );
        return;
      }
      coachingPayload = {
        targetTeacherId: coachingTargetTeacherId,
        strengthsToKeep: coachingStrengthsToKeep.trim(),
        constructiveSuggestion: coachingConstructiveSuggestion.trim(),
      };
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
        ...(coachingPayload ? { coachingFeedback: coachingPayload } : {}),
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

  const filledRatingsCount = Object.values(ratings).filter((v) => typeof v === 'number').length;
  const filledSwotQuadrants = [strengths, weaknesses, opportunities, threats].filter(
    (v) => v.trim().length >= 3
  ).length;
  const stepProgressPct = currentStep * 25;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const formContent = (
    <form
      onSubmit={handleFormSubmit}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target instanceof HTMLElement) {
          const tag = e.target.tagName.toUpperCase();
          if (tag !== 'TEXTAREA' && tag !== 'BUTTON') {
            e.preventDefault();
          }
        }
      }}
      className="fixed inset-0 z-80 w-full h-dvh bg-[#F4FBF7] flex flex-col overflow-hidden"
    >
      {/* ZONE 1: STICKY HEADER 1 BARIS RAMPING + PROGRES LEMON SINKRON */}
      <header className="bg-white border-b border-[#D1E7DD] shrink-0 sticky top-0 z-20 pt-[env(safe-area-inset-top)]">
        <div className="h-14 px-3.5 sm:px-5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={handleHeaderOrAndroidBack}
              aria-label={currentStep > 1 ? 'Kembali ke Langkah Sebelumnya' : 'Tutup Formulir Survei'}
              className="h-10 w-10 rounded-xl bg-[#F4FBF7] hover:bg-[#EEF9F4] border border-[#D1E7DD] text-[#0D5C46] inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <h1 className="text-base font-semibold text-[#0D5C46] whitespace-nowrap leading-snug">
              Isi Survei SWOT
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {hasDraft && (
              <button
                type="button"
                onClick={handleDiscardDraft}
                aria-label="Hapus Draf Tersimpan"
                className="h-9 w-9 rounded-xl bg-[#F4FBF7] hover:bg-[#EEF9F4] border border-[#D1E7DD] text-[#0D5C46] inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={handleFillSampleGuide}
              className="h-9 px-3 rounded-xl bg-[#F2FBC2] hover:bg-[#EBF9C5] text-[#0B291F] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Lightbulb className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
              <span>Contoh</span>
            </button>
          </div>
        </div>

        {/* Bilah Progres Lemon Mengikuti Langkah Aktif 1..4 */}
        <div className="px-3.5 sm:px-5 pb-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#0B291F] whitespace-nowrap">
              Langkah {currentStep} dari 4 · {STEP_LABELS[currentStep]}
            </span>
            {autosavedLabel && (
              <span className="text-[#0D5C46] font-medium truncate">
                Tersimpan otomatis
              </span>
            )}
          </div>
          <div className="h-2 w-full rounded-full bg-[#EEF9F4] overflow-hidden border border-[#D1E7DD]/60">
            <div
              className="h-full rounded-full bg-[#DEF022] transition-all duration-300"
              style={{ width: `${stepProgressPct}%` }}
            />
          </div>
        </div>
      </header>

      {/* ZONE 2: SCROLLABLE BODY — 1 LAYAR = 1 FOKUS */}
      <main ref={scrollContainerRef} className="flex-1 overflow-y-auto px-3.5 sm:px-5 py-4 sm:py-5">
        <div className="w-full max-w-xl mx-auto space-y-3.5 pb-6">
          {formError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-[#F2FBC2] border border-[#0D5C46] text-[#0B291F] text-sm font-medium flex items-start gap-2.5 leading-relaxed"
            >
              <AlertTriangle className="w-4 h-4 text-[#0D5C46] shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* ── LANGKAH 1: IDENTITAS & UNIT TUGAS ── */}
          {currentStep === 1 && (
            <>
              {/* Info Siklus Ringkas Tanpa Kotak Tebal & Tanpa Tahun Terjatuh */}
              <div className="px-0.5 space-y-1.5">
                <h2 className="text-sm font-semibold text-[#0B291F] leading-snug">
                  {campaign.title}
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2.5 py-0.5 rounded-md bg-white border border-[#D1E7DD] text-[#0D5C46] font-medium whitespace-nowrap">
                    TA {campaign.academicYear} · {campaign.semester}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-md bg-white border border-[#D1E7DD] text-[#4A7364] font-medium whitespace-nowrap">
                    Mulai {formatShortDateWib(campaign.startDate)}
                  </span>
                </div>
              </div>

              <section className="bg-white rounded-2xl p-4 sm:p-5 border border-[#D1E7DD] space-y-4">
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-[#0D5C46]">Mode Identitas Pengirim</h3>
                  <p className="text-xs text-[#4A7364] leading-relaxed">
                    Pilih cara pengiriman masukan Anda sebelum masuk ke pertanyaan survei.
                  </p>
                </div>

                {campaign.identityPolicy === 'CHOICE' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setIdentityChoice('ANONYMOUS')}
                      className={`min-h-12 px-3.5 py-3 rounded-xl text-left cursor-pointer transition-colors flex items-center gap-3 ${
                        identityChoice === 'ANONYMOUS'
                          ? 'bg-[#0D5C46] text-white'
                          : 'bg-[#F4FBF7] border border-[#D1E7DD] text-[#0B291F] hover:bg-[#EEF9F4]'
                      }`}
                    >
                      <EyeOff className={`w-4 h-4 shrink-0 ${identityChoice === 'ANONYMOUS' ? 'text-[#DEF022]' : 'text-[#0D5C46]'}`} />
                      <div>
                        <span className="text-sm font-semibold block leading-tight">
                          Mode Anonim
                        </span>
                        <span
                          className={`text-xs block mt-0.5 ${
                            identityChoice === 'ANONYMOUS' ? 'text-[#EAF89B]' : 'text-[#4A7364]'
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
                      className={`min-h-12 px-3.5 py-3 rounded-xl text-left cursor-pointer transition-colors flex items-center gap-3 ${
                        identityChoice === 'NAMED'
                          ? 'bg-[#0D5C46] text-white'
                          : 'bg-[#F4FBF7] border border-[#D1E7DD] text-[#0B291F] hover:bg-[#EEF9F4]'
                      }`}
                    >
                      <UserCheck className={`w-4 h-4 shrink-0 ${identityChoice === 'NAMED' ? 'text-[#DEF022]' : 'text-[#0D5C46]'}`} />
                      <div>
                        <span className="text-sm font-semibold block leading-tight">
                          Cantumkan Nama
                        </span>
                        <span
                          className={`text-xs block mt-0.5 ${
                            identityChoice === 'NAMED' ? 'text-[#EAF89B]' : 'text-[#4A7364]'
                          }`}
                        >
                          Pilih nama guru pengisi
                        </span>
                      </div>
                    </button>
                  </div>
                ) : (
                  <p className="text-sm text-[#0B291F] bg-[#F4FBF7] border border-[#D1E7DD] px-3.5 py-3 rounded-xl leading-relaxed">
                    {campaign.identityPolicy === 'ANONYMOUS_ONLY'
                      ? 'Survei periode ini bersifat anonim penuh.'
                      : 'Survei periode ini mewajibkan pencantuman nama guru.'}
                  </p>
                )}

                {identityChoice === 'NAMED' && (
                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-[#0B291F] block">Nama Guru</label>
                    <select
                      value={selectedUserId || currentUser?.id || ''}
                      disabled={!canSelectAnyUser && Boolean(currentUser?.id)}
                      onChange={(e) => setSelectedUserId(e.target.value)}
                      className="w-full min-h-11 px-3 rounded-xl bg-white border border-[#D1E7DD] text-base sm:text-sm font-medium text-[#0B291F] focus:outline-none focus:ring-2 focus:ring-[#0D5C46] disabled:opacity-80"
                    >
                      {selectableTeachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.full_name} ({t.position || t.role})
                        </option>
                      ))}
                    </select>
                    {!canSelectAnyUser && (
                      <p className="text-xs text-[#4A7364]">
                        Nama otomatis mengikuti akun Anda agar tidak tertukar.
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-2 pt-2 border-t border-[#D1E7DD]/60">
                  <label className="text-sm font-semibold text-[#0B291F] block">Unit Tugas</label>
                  <div className="grid grid-cols-3 gap-2">
                    {UNIT_SEGMENTS.map((seg) => (
                      <button
                        key={seg.value}
                        type="button"
                        onClick={() => setRespondentUnit(seg.value)}
                        className={`min-h-11 rounded-xl text-sm font-semibold cursor-pointer transition-colors ${
                          respondentUnit === seg.value
                            ? 'bg-[#EBF9C5] border border-[#0D5C46] text-[#0B291F]'
                            : 'bg-[#F4FBF7] border border-[#D1E7DD] text-[#4A7364] hover:bg-[#EEF9F4]'
                        }`}
                      >
                        {seg.label}
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            </>
          )}

          {/* ── LANGKAH 2: BIDANG SOROTAN ── */}
          {currentStep === 2 && (
            <section className="bg-white rounded-2xl p-4 sm:p-5 border border-[#D1E7DD] space-y-3.5">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-[#0D5C46]">
                  Bidang yang Ingin Disorot *
                </h2>
                <p className="text-sm text-[#4A7364] leading-relaxed">
                  Pilih minimal satu aspek yang paling relevan dengan kondisi sekolah saat ini
                  sebelum melanjutkan ke langkah berikutnya.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {SWOT_TOPIC_TAGS.map((tag) => {
                  const selected = topicTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={`min-h-11 px-3.5 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer text-left ${
                        selected
                          ? 'bg-[#0D5C46] text-white'
                          : 'bg-[#F4FBF7] border border-[#D1E7DD] text-[#0B291F] hover:bg-[#EEF9F4]'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* ── LANGKAH 3: PENILAIAN & ANALISIS SWOT ── */}
          {currentStep === 3 && (
            <>
              <section className="bg-white rounded-2xl p-4 sm:p-5 border border-[#D1E7DD]">
                <div className="pb-2 space-y-0.5">
                  <h2 className="text-sm font-semibold text-[#0D5C46]">
                    Penilaian Kondisi Sekolah
                  </h2>
                  <p className="text-xs text-[#4A7364]">
                    Ketuk angka 1 (Sangat Kurang) sampai 5 (Sangat Baik).
                  </p>
                </div>

                <div className="divide-y divide-[#D1E7DD]/60">
                  {SWOT_RATING_DIMENSIONS.map((dim) => {
                    const activeVal = ratings[dim.key];
                    return (
                      <div key={dim.key} className="py-3 first:pt-1 last:pb-0 space-y-2">
                        <div className="space-y-0.5">
                          <p className="text-sm font-semibold text-[#0B291F] leading-snug">
                            {dim.label}
                          </p>
                          <p className="text-xs text-[#4A7364] leading-relaxed">{dim.hint}</p>
                        </div>

                        <div className="grid grid-cols-5 gap-1.5">
                          {[1, 2, 3, 4, 5].map((num) => (
                            <button
                              key={num}
                              type="button"
                              onClick={() => handleSetScore(dim.key, num)}
                              className={`min-h-11 rounded-xl text-sm font-bold cursor-pointer transition-colors border ${
                                activeVal === num
                                  ? 'bg-[#DEF022] border-[#0D5C46] text-[#0B291F]'
                                  : 'bg-[#F4FBF7] border-[#D1E7DD] text-[#0D5C46] hover:bg-[#EEF9F4]'
                              }`}
                            >
                              {num}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center justify-between gap-2 text-xs text-[#4A7364]">
                          <span>1 Sangat Kurang</span>
                          <span className="font-semibold text-[#0D5C46]">
                            {activeVal
                              ? `Pilihan: ${activeVal} · ${SCORE_SHORT_LABELS[activeVal]}`
                              : 'Opsional'}
                          </span>
                          <span>5 Sangat Baik</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="bg-white rounded-2xl p-4 sm:p-5 border border-[#D1E7DD] divide-y divide-[#D1E7DD]/60">
                <div className="pb-3 space-y-1">
                  <h2 className="text-sm font-semibold text-[#0D5C46]">Uraian Analisis SWOT</h2>
                  <p className="text-xs text-[#4A7364] leading-relaxed">
                    Tuliskan poin singkat dengan bahasa sehari-hari (wajib isi minimal 1 kolom).
                  </p>
                </div>

                <div className="py-3 space-y-1.5">
                  <label className="text-sm font-semibold text-[#0D5C46] block">
                    S — Kekuatan Internal
                  </label>
                  <textarea
                    rows={3}
                    value={strengths}
                    onChange={(e) => setStrengths(e.target.value)}
                    placeholder="Hal baik di sekolah atau rekan guru yang patut dipertahankan..."
                    className="w-full p-3 rounded-xl bg-white border border-[#D1E7DD] text-base sm:text-sm text-[#0B291F] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                  />
                </div>

                <div className="py-3 space-y-1.5">
                  <label className="text-sm font-semibold text-[#0D5C46] block">
                    W — Kelemahan / Kendala Internal
                  </label>
                  <textarea
                    rows={3}
                    value={weaknesses}
                    onChange={(e) => setWeaknesses(e.target.value)}
                    placeholder="Kendala KBM, fasilitas, aturan, atau beban administrasi yang perlu dibenahi..."
                    className="w-full p-3 rounded-xl bg-white border border-[#D1E7DD] text-base sm:text-sm text-[#0B291F] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                  />
                </div>

                <div className="py-3 space-y-1.5">
                  <label className="text-sm font-semibold text-[#0D5C46] block">
                    O — Peluang Pengembangan
                  </label>
                  <textarea
                    rows={3}
                    value={opportunities}
                    onChange={(e) => setOpportunities(e.target.value)}
                    placeholder="Pelatihan, teknologi, atau dukungan orang tua yang bisa dimanfaatkan..."
                    className="w-full p-3 rounded-xl bg-white border border-[#D1E7DD] text-base sm:text-sm text-[#0B291F] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                  />
                </div>

                <div className="py-3 space-y-1.5">
                  <label className="text-sm font-semibold text-[#0D5C46] block">
                    T — Ancaman / Tantangan Eksternal
                  </label>
                  <textarea
                    rows={3}
                    value={threats}
                    onChange={(e) => setThreats(e.target.value)}
                    placeholder="Tantangan dari luar sekolah (gawai siswa, lingkungan, cuaca) yang perlu diwaspadai..."
                    className="w-full p-3 rounded-xl bg-white border border-[#D1E7DD] text-base sm:text-sm text-[#0B291F] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                  />
                </div>

                <div className="pt-3 space-y-1.5">
                  <label className="text-sm font-semibold text-[#0B291F] block">
                    Saran Umum untuk Sekolah (Opsional)
                  </label>
                  <textarea
                    rows={2}
                    value={suggestion}
                    onChange={(e) => setSuggestion(e.target.value)}
                    placeholder="Usulan tindakan cepat yang paling Anda harapkan..."
                    className="w-full p-3 rounded-xl bg-white border border-[#D1E7DD] text-base sm:text-sm text-[#0B291F] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                  />
                </div>
              </section>
            </>
          )}

          {/* ── LANGKAH 4: CATATAN PEMBINAAN (OPSIONAL, KHUSUS PIMPINAN) & KONFIRMASI KIRIM ── */}
          {currentStep === 4 && (
            <>
              {/* Kartu Ringkasan Kesiapan Kirim */}
              <section className="bg-white rounded-2xl p-4 sm:p-5 border border-[#D1E7DD] space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#0D5C46] shrink-0" />
                  <h2 className="text-sm font-semibold text-[#0D5C46]">
                    Ringkasan Kesiapan Kirim
                  </h2>
                </div>

                <div className="divide-y divide-[#D1E7DD]/60 text-sm">
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#4A7364]">Mode Identitas</span>
                    <span className="font-semibold text-[#0B291F]">
                      {identityChoice === 'ANONYMOUS' ? 'Anonim (Rahasia)' : 'Dengan Nama'}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#4A7364]">Unit Tugas</span>
                    <span className="font-semibold text-[#0B291F]">
                      {respondentUnit === 'UMUM' ? 'Umum / Lintas Unit' : respondentUnit}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#4A7364]">Aspek Sorotan</span>
                    <span className="font-semibold text-[#0B291F] tabular-nums">
                      {topicTags.length} dipilih
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#4A7364]">Penilaian &amp; Uraian SWOT</span>
                    <span className="font-semibold text-[#0B291F] tabular-nums">
                      {filledRatingsCount}/4 nilai · {filledSwotQuadrants}/4 kuadran
                    </span>
                  </div>
                </div>
              </section>

              {/* Opsi Tertutup Bawaan: Catatan Pembinaan Guru (Khusus Pimpinan) */}
              <section className="bg-white rounded-2xl border border-[#D1E7DD] overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    setCoachingEnabled((prev) => !prev);
                    setFormError(null);
                  }}
                  aria-expanded={coachingEnabled}
                  className="w-full p-4 sm:p-5 text-left flex items-center justify-between gap-3 hover:bg-[#F4FBF7] transition-colors cursor-pointer"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Lock className="w-4 h-4 text-[#0D5C46] shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <span className="text-sm font-semibold text-[#0B291F] block leading-snug">
                        Tambahkan Catatan Pembinaan untuk Rekan Guru
                      </span>
                      <span className="text-xs text-[#4A7364] block">
                        Opsional · Khusus Kepala Sekolah &amp; Admin
                      </span>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-[#0D5C46] shrink-0 transition-transform ${
                      coachingEnabled ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {coachingEnabled && (
                  <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-2 border-t border-[#D1E7DD]/60 space-y-3.5">
                    <div className="space-y-1.5">
                      <label className="text-sm font-semibold text-[#0B291F] block">
                        Nama Guru yang Dituju *
                      </label>
                      <select
                        value={coachingTargetTeacherId}
                        onChange={(e) => setCoachingTargetTeacherId(e.target.value)}
                        disabled={isLoadingDirectory}
                        className="w-full min-h-11 px-3 rounded-xl bg-white border border-[#D1E7DD] text-base sm:text-sm font-medium text-[#0B291F] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                      >
                        <option value="">
                          {isLoadingDirectory
                            ? 'Memuat daftar nama guru...'
                            : '-- Pilih nama guru --'}
                        </option>
                        {directoryTeachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.fullName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-sm font-semibold text-[#0D5C46] block">
                        Hal Baik yang Patut Dipertahankan *
                      </label>
                      <textarea
                        rows={3}
                        value={coachingStrengthsToKeep}
                        onChange={(e) => setCoachingStrengthsToKeep(e.target.value)}
                        placeholder="Tuliskan hal positif atau teladan baik dari rekan guru tersebut..."
                        className="w-full p-3 rounded-xl bg-white border border-[#D1E7DD] text-base sm:text-sm text-[#0B291F] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-sm font-semibold text-[#0B291F] block">
                        Saran Perbaikan yang Membangun *
                      </label>
                      <textarea
                        rows={3}
                        value={coachingConstructiveSuggestion}
                        onChange={(e) => setCoachingConstructiveSuggestion(e.target.value)}
                        placeholder="Sampaikan masukan konkret secara santun untuk pembinaan empat mata..."
                        className="w-full p-3 rounded-xl bg-white border border-[#D1E7DD] text-base sm:text-sm text-[#0B291F] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                      />
                    </div>

                    <div className="p-3 rounded-xl bg-[#F4FBF7] border border-[#D1E7DD] text-xs text-[#4A7364] leading-relaxed">
                      Catatan ini bersifat rahasia, hanya dapat dibaca oleh Kepala Sekolah/Admin
                      sebagai bahan pembinaan empat mata, tidak memengaruhi skor SWOT sekolah, dan
                      tidak ditampilkan langsung ke guru terkait.
                    </div>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </main>

      {/* ZONE 3: STICKY BOTTOM BAR SESUAI LANGKAH */}
      <footer className="sticky bottom-0 z-20 shrink-0 bg-white border-t border-[#D1E7DD] px-3.5 sm:px-5 py-2.5 pb-[max(10px,env(safe-area-inset-bottom))]">
        <div className="w-full max-w-xl mx-auto">
          {currentStep === 1 ? (
            <div key="footer-step-1">
              <button
                key="btn-start-step"
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleNextStep();
                }}
                className="w-full min-h-11 px-4 rounded-xl bg-[#0D5C46] hover:bg-[#0A4333] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <span>Lanjut ke Survei</span>
                <ArrowRight className="w-4 h-4 text-[#DEF022]" />
              </button>
            </div>
          ) : currentStep < SWOT_TOTAL_STEPS ? (
            <div key="footer-step-mid" className="grid grid-cols-2 gap-2.5">
              <button
                key="btn-prev-step"
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handlePrevStep();
                }}
                className="min-h-11 px-3 rounded-xl bg-[#F4FBF7] border border-[#D1E7DD] hover:bg-[#EEF9F4] text-[#0D5C46] text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Sebelumnya</span>
              </button>
              <button
                key="btn-next-step"
                type="button"
                aria-disabled={currentStep === 2 && topicTags.length === 0 ? true : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleNextStep();
                }}
                className={`min-h-11 px-3 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  currentStep === 2 && topicTags.length === 0
                    ? 'bg-[#EEF9F4] border border-[#D1E7DD] text-[#4A7364] hover:bg-[#EBF9C5]'
                    : 'bg-[#0D5C46] hover:bg-[#0A4333] text-white'
                }`}
              >
                <span>Lanjut</span>
                <ArrowRight className="w-4 h-4 text-[#DEF022]" />
              </button>
            </div>
          ) : (
            <div key="footer-step-final" className="flex items-center gap-2.5">
              <button
                key="btn-prev-final"
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handlePrevStep();
                }}
                disabled={isSubmitting}
                className="min-h-11 px-3.5 rounded-xl bg-[#F4FBF7] border border-[#D1E7DD] hover:bg-[#EEF9F4] disabled:opacity-60 text-[#0D5C46] text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Sebelumnya</span>
              </button>
              <button
                key="btn-submit-swot"
                type="submit"
                disabled={isSubmitting}
                onClick={() => {
                  explicitSubmitIntentRef.current = true;
                }}
                className="flex-1 min-h-11 px-3.5 rounded-xl bg-[#0D5C46] hover:bg-[#0A4333] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                {isSubmitting ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 animate-pulse shrink-0 text-[#DEF022]" />
                    <span>Mengirim...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4 shrink-0 text-[#DEF022]" />
                    <span className="truncate">
                      {identityChoice === 'ANONYMOUS'
                        ? 'Kirim Analisis SWOT (Anonim)'
                        : 'Kirim Analisis SWOT (Bernama)'}
                    </span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </footer>
    </form>
  );

  if (typeof document !== 'undefined') {
    return createPortal(formContent, document.body);
  }

  return formContent;
};
