import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ClipboardList,
  Compass,
  EyeOff,
  Layers,
  Loader2,
  Lock,
  Printer,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type {
  SwotCampaignDetailPayload,
  SwotCampaignSummary,
  SwotCartesianQuadrant,
  SwotIfasEfasSummary,
  SwotRespondentUnit,
} from '../../../types/teacher-swot.types';
import { SWOT_RATING_DIMENSIONS } from '../../../types/teacher-swot.types';
import {
  formatMeetingDateTimeWib,
  formatMeetingDateWib,
} from '../../../utils/meeting-minutes-draft.utils';

export interface TeacherSwotResultsViewProps {
  detail?: SwotCampaignDetailPayload | null;
  loadingCampaign?: SwotCampaignSummary | null;
  isLoading?: boolean;
  canGenerateAi?: boolean;
  isSynthesizingAi: boolean;
  onSynthesizeAi: () => void;
  onPrintA4: () => void;
  onBack: () => void;
}

type ResultsTabId = 'RINGKASAN' | 'STRATEGI' | 'RINCIAN';

const FALLBACK_REASON_ID: Record<string, string> = {
  UNAUTHENTICATED: 'Sesi AI tidak aktif atau belum terotorisasi.',
  RATE_LIMITED: 'Batas permintaan layanan AI sedang penuh.',
  API_UNAVAILABLE: 'Kunci layanan AI peladen sedang tidak tersedia.',
  TIMEOUT: 'Peladen AI melebihi batas waktu tunggu 20 detik.',
  INVALID_AI_JSON: 'Format jawaban AI tidak terbaca utuh.',
  NETWORK_ERROR: 'Koneksi ke peladen AI sedang luring.',
  EMPTY_RESPONSES: 'Belum ada masukan guru yang dapat dirangkum.',
};

const QUADRANT_HEADLINE_ID: Record<SwotCartesianQuadrant, string> = {
  I: 'Kuadran I — Agresif (Kuat & Berpeluang)',
  II: 'Kuadran II — Pembenahan (Benahi Kendala Internal)',
  III: 'Kuadran III — Bertahan (Mitigasi Risiko)',
  IV: 'Kuadran IV — Diversifikasi (Kuat Menghadapi Tantangan)',
  NEUTRAL: 'Belum Cukup Data',
};

const SwotCartesianChart: React.FC<{ ifasEfas: SwotIfasEfasSummary }> = ({ ifasEfas }) => {
  const plotRadius = 92;
  const centerX = 160;
  const centerY = 132;
  const maxAxis = 5;

  const clampedX = Math.max(-maxAxis, Math.min(maxAxis, ifasEfas.xAxis || 0));
  const clampedY = Math.max(-maxAxis, Math.min(maxAxis, ifasEfas.yAxis || 0));
  const pointX = centerX + (clampedX / maxAxis) * plotRadius;
  const pointY = centerY - (clampedY / maxAxis) * plotRadius;

  const hasPoint = ifasEfas.quadrant !== 'NEUTRAL';

  return (
    <div className="rounded-xl bg-[#F4FBF7] border border-[#D1E7DD] p-2 sm:p-3">
      <svg
        viewBox="0 0 320 264"
        role="img"
        aria-label={`Grafik Kuadran Kartesius SWOT: X=${ifasEfas.xAxis}, Y=${ifasEfas.yAxis}`}
        className="w-full max-w-80 mx-auto h-auto block"
      >
        <rect x="24" y="24" width="136" height="108" rx="4" fill="#F4FBF7" />
        <rect x="160" y="24" width="136" height="108" rx="4" fill="#EBF9C5" fillOpacity="0.85" />
        <rect x="24" y="132" width="136" height="108" rx="4" fill="#FFFFFF" />
        <rect x="160" y="132" width="136" height="108" rx="4" fill="#EEF9F4" />

        <rect
          x="24"
          y="24"
          width="272"
          height="216"
          rx="4"
          fill="none"
          stroke="#A3D9C3"
          strokeWidth="1.25"
        />

        <line x1="24" y1={centerY} x2="296" y2={centerY} stroke="#0D5C46" strokeWidth="1.5" />
        <line x1={centerX} y1="24" x2={centerX} y2="240" stroke="#0D5C46" strokeWidth="1.5" />

        <text x={centerX} y="16" textAnchor="middle" fill="#0B291F" fontSize="11.5" fontWeight="700">
          Peluang Tinggi (+)
        </text>
        <text x={centerX} y="256" textAnchor="middle" fill="#0B291F" fontSize="11.5" fontWeight="700">
          Ancaman Tinggi (-)
        </text>
        <text x="30" y={centerY - 6} textAnchor="start" fill="#4A7364" fontSize="10.5" fontWeight="700">
          Kelemahan
        </text>
        <text x="290" y={centerY - 6} textAnchor="end" fill="#4A7364" fontSize="10.5" fontWeight="700">
          Kekuatan
        </text>

        <text x="32" y="40" textAnchor="start" fill="#0D5C46" fontSize="10.5" fontWeight="700">
          II · Pembenahan
        </text>
        <text x="288" y="40" textAnchor="end" fill="#0B291F" fontSize="10.5" fontWeight="700">
          I · Agresif
        </text>
        <text x="32" y="231" textAnchor="start" fill="#4A7364" fontSize="10.5" fontWeight="700">
          III · Bertahan
        </text>
        <text x="288" y="231" textAnchor="end" fill="#0D5C46" fontSize="10.5" fontWeight="700">
          IV · Diversifikasi
        </text>

        {hasPoint && (
          <>
            <line
              x1={centerX}
              y1={centerY}
              x2={pointX}
              y2={pointY}
              stroke="#0D5C46"
              strokeWidth="2"
              strokeDasharray="4 3"
            />
            <circle cx={pointX} cy={pointY} r="10" fill="#DEF022" fillOpacity="0.65" />
            <circle
              cx={pointX}
              cy={pointY}
              r="5.5"
              fill="#0D5C46"
              stroke="#FFFFFF"
              strokeWidth="2"
            />
          </>
        )}
      </svg>
    </div>
  );
};

export const TeacherSwotResultsView: React.FC<TeacherSwotResultsViewProps> = ({
  detail,
  loadingCampaign,
  isLoading = false,
  canGenerateAi = false,
  isSynthesizingAi,
  onSynthesizeAi,
  onPrintA4,
  onBack,
}) => {
  const [activeTab, setActiveTab] = useState<ResultsTabId>('RINGKASAN');
  const [unitFilter, setUnitFilter] = useState<'ALL' | SwotRespondentUnit>('ALL');
  const [showTechDetails, setShowTechDetails] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 639px)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const handleChange = (ev: MediaQueryListEvent) => setIsMobileViewport(ev.matches);
    setIsMobileViewport(mq.matches);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  // Lock background page scroll while mobile fullscreen sheet is active
  useEffect(() => {
    if (!isMobileViewport || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isMobileViewport]);

  const campaign = detail?.campaign || loadingCampaign;
  const stats = detail?.stats;
  const responses = useMemo(() => detail?.responses || [], [detail?.responses]);
  const responsesRestricted = detail?.responsesRestricted ?? false;
  const aiMatrix = detail?.aiMatrix ?? null;
  const isBusyLoading = isLoading || !detail || !stats;

  const filteredResponses = useMemo(() => {
    if (unitFilter === 'ALL') return responses;
    return responses.filter((r) => r.respondentUnit === unitFilter);
  }, [responses, unitFilter]);

  const coachingNotes = useMemo(
    () =>
      responses
        .filter((r) => Boolean(r.coachingFeedback))
        .map((r) => ({
          id: r.id,
          createdAt: r.createdAt,
          feedback: r.coachingFeedback!,
        })),
    [responses]
  );

  const participationPct =
    campaign && campaign.targetTeacherCount > 0 && stats
      ? Math.min(100, Math.round((stats.totalResponses / campaign.targetTeacherCount) * 100))
      : 0;

  const ifasEfas = stats?.ifasEfas;
  const hasResponses = Boolean(stats && stats.totalResponses > 0);

  const tabs: Array<{ id: ResultsTabId; label: string }> = [
    { id: 'RINGKASAN', label: 'Ringkasan' },
    { id: 'STRATEGI', label: 'Strategi' },
    ...(!isBusyLoading && !responsesRestricted
      ? [{ id: 'RINCIAN' as const, label: `Rincian (${responses.length})` }]
      : []),
  ];

  const resultsContent = (
    <div
      className={
        isMobileViewport
          ? 'fixed inset-0 z-80 h-dvh bg-white flex flex-col overflow-hidden'
          : 'w-full flex flex-col'
      }
    >
      {/* 1. STICKY HEADER LEGA (IKON KEMBALI + JUDUL 1 BARIS + IKON CETAK) */}
      <header className="bg-white border-b border-[#D1E7DD] shrink-0 sticky top-0 z-20 pt-[max(8px,env(safe-area-inset-top))] sm:rounded-2xl sm:border sm:max-w-4xl sm:w-full sm:mx-auto sm:mt-5">
        <div className="h-12 px-3.5 sm:px-5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Kembali ke Daftar Survei"
              className="w-10 h-10 min-w-10 min-h-10 rounded-xl bg-[#F4FBF7] hover:bg-[#EEF9F4] border border-[#D1E7DD] text-[#0D5C46] inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <h1 className="text-base font-semibold text-[#0D5C46] whitespace-nowrap leading-snug">
              Hasil Evaluasi SWOT
            </h1>
          </div>

          <button
            type="button"
            onClick={onPrintA4}
            disabled={isBusyLoading}
            aria-label="Cetak PDF A4"
            className="min-w-10 min-h-10 px-2.5 sm:px-3 rounded-xl bg-[#EEF9F4] hover:bg-[#EBF9C5] border border-[#D1E7DD] disabled:opacity-50 text-[#0D5C46] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <Printer className="w-4 h-4" />
            <span className="hidden sm:inline">PDF A4</span>
          </button>
        </div>

        {/* Subjudul Siklus Rapi */}
        {campaign && (
          <div className="px-3.5 sm:px-5 pb-2.5">
            <p className="text-xs text-[#4A7364] leading-snug">
              <span className="font-semibold text-[#0B291F]">{campaign.title}</span> · TA{' '}
              {campaign.academicYear} ({campaign.semester}) ·{' '}
              {formatMeetingDateWib(campaign.startDate)}
            </p>
          </div>
        )}

        {/* Tab Datar Penuh Lebar */}
        <nav
          aria-label="Navigasi Hasil SWOT"
          className={`grid border-t border-[#D1E7DD] ${
            tabs.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                disabled={isBusyLoading}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-11 px-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                  active
                    ? 'border-[#0D5C46] text-[#0D5C46] bg-[#EEF9F4]'
                    : 'border-transparent text-[#4A7364] hover:text-[#0D5C46]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* 2. SCROLLABLE CONTENT — BEBAS TUTUPAN BOTTOM NAVBAR & TOMBOL SAGA */}
      <main className="flex-1 overflow-y-auto px-3.5 sm:px-5 py-2 sm:py-5 sm:overflow-visible">
        <div className="w-full sm:max-w-4xl sm:mx-auto pb-[max(40px,env(safe-area-inset-bottom))] sm:pb-10 sm:space-y-4">
          {isBusyLoading || !stats || !ifasEfas || !campaign ? (
            <section
              aria-busy="true"
              aria-live="polite"
              className="py-5 space-y-4 sm:bg-white sm:rounded-2xl sm:p-6 sm:border sm:border-[#D1E7DD]"
            >
              <div className="flex items-center justify-center gap-2 py-2 text-sm font-medium text-[#0D5C46]">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>Memuat hasil evaluasi SWOT...</span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 animate-pulse">
                <div className="h-20 rounded-xl bg-[#F4FBF7]" />
                <div className="h-20 rounded-xl bg-[#F4FBF7]" />
              </div>

              <div className="flex gap-2 animate-pulse">
                <div className="h-7 w-16 rounded-lg bg-[#F4FBF7]" />
                <div className="h-7 w-16 rounded-lg bg-[#F4FBF7]" />
                <div className="h-7 w-20 rounded-lg bg-[#F4FBF7]" />
              </div>

              <div className="space-y-2.5 pt-2 animate-pulse">
                <div className="h-4 w-44 rounded bg-[#F4FBF7]" />
                <div className="h-48 w-full rounded-xl bg-[#F4FBF7]" />
              </div>

              <div className="space-y-2 pt-2 animate-pulse">
                <div className="h-4 w-36 rounded bg-[#F4FBF7]" />
                <div className="h-10 w-full rounded-xl bg-[#F4FBF7]" />
                <div className="h-10 w-full rounded-xl bg-[#F4FBF7]" />
              </div>
            </section>
          ) : (
            <>
              {activeTab === 'RINGKASAN' && (
            <>
              {/* RINGKASAN ATAS: 2 KARTU KPI + CHIP SEBARAN UNIT ANTI-PECAH */}
              <section className="py-3.5 border-b border-[#D1E7DD] space-y-3 sm:bg-white sm:rounded-2xl sm:p-5 sm:border sm:border-[#D1E7DD]">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl bg-[#F4FBF7] border border-[#D1E7DD] px-3 py-2.5 space-y-0.5">
                    <span className="text-xs text-[#4A7364] block">Partisipasi</span>
                    <span className="text-xl font-semibold tabular-nums whitespace-nowrap text-[#0B291F] block">
                      {stats.totalResponses}
                      {campaign.targetTeacherCount > 0 ? ` / ${campaign.targetTeacherCount}` : ''}
                    </span>
                    <span className="text-xs text-[#4A7364] block">
                      {!hasResponses
                        ? '0 guru mengisi'
                        : stats.anonymousCount > 0
                          ? `${participationPct}% · Anonim ${stats.anonymousCount}`
                          : `${stats.totalResponses} guru mengisi`}
                    </span>
                  </div>

                  <div className="rounded-xl bg-[#EEF9F4] border border-[#A3D9C3] px-3 py-2.5 space-y-0.5">
                    <span className="text-xs text-[#3A6655] block">Skor Rata-rata</span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[#DEF022] text-xl font-semibold tabular-nums whitespace-nowrap text-[#0B291F]">
                      {stats.ratingAverages.overall > 0
                        ? stats.ratingAverages.overall.toFixed(1).replace('.', ',')
                        : '-'}
                    </span>
                    <span className="text-xs text-[#3A6655] block">Skala 1–5</span>
                  </div>
                </div>

                {/* Sebaran Unit pada Baris Chip Terpisah Anti Pecah Angka */}
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-[#4A7364]">
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 rounded-lg bg-[#F4FBF7] border border-[#D1E7DD] text-[#0D5C46] font-medium">
                    <span>SMP</span>
                    <strong className="tabular-nums text-[#0B291F]">{stats.unitBreakdown.SMP}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 rounded-lg bg-[#F4FBF7] border border-[#D1E7DD] text-[#0D5C46] font-medium">
                    <span>SMA</span>
                    <strong className="tabular-nums text-[#0B291F]">{stats.unitBreakdown.SMA}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 rounded-lg bg-[#F4FBF7] border border-[#D1E7DD] text-[#0D5C46] font-medium">
                    <span>Umum</span>
                    <strong className="tabular-nums text-[#0B291F]">{stats.unitBreakdown.UMUM}</strong>
                  </span>
                </div>
              </section>

              {!hasResponses ? (
                /* KONDISI KOSONG (0 RESPONDEN) — TENANG & INFORMATIF */
                <section className="py-10 px-2 text-center space-y-2.5 sm:bg-white sm:rounded-2xl sm:p-8 sm:border sm:border-[#D1E7DD]">
                  <ClipboardList className="w-9 h-9 text-[#0D5C46] mx-auto" />
                  <h2 className="text-sm font-semibold text-[#0B291F]">
                    Belum Ada Masukan Guru
                  </h2>
                  <p className="text-sm text-[#4A7364] leading-relaxed max-w-sm mx-auto">
                    Hasil pemetaan kuadran SWOT dan indeks penilaian per aspek akan muncul otomatis
                    setelah minimal 1 guru mengisi survei.
                  </p>
                </section>
              ) : (
                <>
                  {/* POSISI STRATEGI SEKOLAH (KESIMPULAN DULU) + GRAFIK KUADRAN */}
                  <section className="py-4 border-b border-[#D1E7DD] space-y-3 sm:bg-white sm:rounded-2xl sm:p-5 sm:border sm:border-[#D1E7DD]">
                    <div className="space-y-1">
                      <h2 className="text-sm font-semibold text-[#0D5C46] inline-flex items-center gap-1.5">
                        <Compass className="w-4 h-4 text-[#0D5C46] shrink-0" />
                        <span>Posisi Strategi Sekolah</span>
                      </h2>
                      <div className="border-l-2 border-[#0D5C46] pl-3 py-0.5 space-y-1">
                        <p className="text-sm font-semibold text-[#0B291F] leading-snug">
                          Posisi Sekolah: {QUADRANT_HEADLINE_ID[ifasEfas.quadrant]}
                        </p>
                        <p className="text-sm text-[#2D4F42] leading-relaxed">
                          {ifasEfas.quadrantStrategyFocus}
                        </p>
                      </div>
                    </div>

                    <SwotCartesianChart ifasEfas={ifasEfas} />
                  </section>

                  {/* RINGKASAN 4 FAKTOR SWOT (1 NILAI PER KOTAK, BAHASA SEHARI-HARI) + COLLAPSIBLE IFAS/EFAS */}
                  <section className="py-4 border-b border-[#D1E7DD] space-y-3 sm:bg-white sm:rounded-2xl sm:p-5 sm:border sm:border-[#D1E7DD]">
                    <h2 className="text-sm font-semibold text-[#0D5C46]">
                      Ringkasan 4 Faktor SWOT
                    </h2>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-xl bg-[#EEF9F4] border border-[#A3D9C3] px-3 py-2.5 space-y-0.5">
                        <span className="text-xs font-medium text-[#0D5C46] block">
                          Kekuatan (S)
                        </span>
                        <span className="text-lg font-semibold tabular-nums whitespace-nowrap text-[#0B291F] block">
                          {ifasEfas.strengthScore.toFixed(2).replace('.', ',')}
                        </span>
                      </div>

                      <div className="rounded-xl bg-[#F4FBF7] border border-[#D1E7DD] px-3 py-2.5 space-y-0.5">
                        <span className="text-xs font-medium text-[#4A7364] block">
                          Kelemahan (W)
                        </span>
                        <span className="text-lg font-semibold tabular-nums whitespace-nowrap text-[#0B291F] block">
                          {ifasEfas.weaknessScore.toFixed(2).replace('.', ',')}
                        </span>
                      </div>

                      <div className="rounded-xl bg-[#EBF9C5] border border-[#A3D9C3] px-3 py-2.5 space-y-0.5">
                        <span className="text-xs font-medium text-[#0D5C46] block">
                          Peluang (O)
                        </span>
                        <span className="text-lg font-semibold tabular-nums whitespace-nowrap text-[#0B291F] block">
                          {ifasEfas.opportunityScore.toFixed(2).replace('.', ',')}
                        </span>
                      </div>

                      <div className="rounded-xl bg-[#F2FBC2] border border-[#D1E7DD] px-3 py-2.5 space-y-0.5">
                        <span className="text-xs font-medium text-[#3A6655] block">
                          Ancaman (T)
                        </span>
                        <span className="text-lg font-semibold tabular-nums whitespace-nowrap text-[#0B291F] block">
                          {ifasEfas.threatScore.toFixed(2).replace('.', ',')}
                        </span>
                      </div>
                    </div>

                    {/* Accordion Rincian Matematis Teknis (Tertutup Bawaan) */}
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setShowTechDetails((prev) => !prev)}
                        aria-expanded={showTechDetails}
                        className="min-h-11 w-full px-3 rounded-xl bg-[#F4FBF7] hover:bg-[#EEF9F4] border border-[#D1E7DD] text-xs font-semibold text-[#0D5C46] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                      >
                        <span>Lihat Rincian Perhitungan (IFAS &amp; EFAS)</span>
                        <ChevronDown
                          className={`w-4 h-4 text-[#0D5C46] transition-transform ${
                            showTechDetails ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {showTechDetails && (
                        <div className="mt-2.5 px-3 py-3 rounded-xl bg-[#F4FBF7] border border-[#D1E7DD] space-y-2 text-xs text-[#2D4F42] leading-relaxed">
                          <div className="flex items-center justify-between gap-2">
                            <span>Skor Internal (IFAS)</span>
                            <strong className="tabular-nums whitespace-nowrap text-[#0B291F]">
                              {ifasEfas.totalIfasScore.toFixed(2)} (Bobot{' '}
                              {ifasEfas.internalWeightTotal.toFixed(2)})
                            </strong>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span>Skor Eksternal (EFAS)</span>
                            <strong className="tabular-nums whitespace-nowrap text-[#0B291F]">
                              {ifasEfas.totalEfasScore.toFixed(2)} (Bobot{' '}
                              {ifasEfas.externalWeightTotal.toFixed(2)})
                            </strong>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span>Koordinat Sumbu X (S − W)</span>
                            <strong className="tabular-nums whitespace-nowrap text-[#0B291F]">
                              {ifasEfas.xAxis.toFixed(2)}
                            </strong>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span>Koordinat Sumbu Y (O − T)</span>
                            <strong className="tabular-nums whitespace-nowrap text-[#0B291F]">
                              {ifasEfas.yAxis.toFixed(2)}
                            </strong>
                          </div>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* INDEKS PENILAIAN PER ASPEK & TOPIK */}
                  <section className="py-4 space-y-3 sm:bg-white sm:rounded-2xl sm:p-5 sm:border sm:border-[#D1E7DD]">
                    <h2 className="text-sm font-semibold text-[#0D5C46]">
                      Indeks Penilaian per Aspek
                    </h2>
                    <div className="divide-y divide-[#D1E7DD]/60">
                      {SWOT_RATING_DIMENSIONS.map((dim) => {
                        const score = stats.ratingAverages[dim.key] || 0;
                        const pct = Math.round((score / 5) * 100);
                        return (
                          <div key={dim.key} className="py-2.5 first:pt-0 last:pb-0 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-sm">
                              <span className="font-medium text-[#0B291F]">{dim.label}</span>
                              <span className="font-semibold tabular-nums whitespace-nowrap text-[#0D5C46] shrink-0">
                                {score > 0 ? `${score.toFixed(1).replace('.', ',')} / 5` : '-'}
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-[#EEF9F4] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#0D5C46]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {stats.topTopics.length > 0 && (
                      <div className="pt-3 border-t border-[#D1E7DD]/60 space-y-2">
                        <span className="text-xs font-semibold text-[#4A7364] block">
                          Topik Paling Banyak Disorot
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {stats.topTopics.map((item) => (
                            <span
                              key={item.topic}
                              className="px-2.5 py-1 rounded-lg bg-[#EBF9C5] text-[#0B291F] text-xs font-semibold"
                            >
                              {item.topic} ({item.count})
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {responsesRestricted && (
                      <p className="pt-3 border-t border-[#D1E7DD]/60 text-xs text-[#4A7364] leading-relaxed">
                        Rincian jawaban per individu dijaga kerahasiaannya dan hanya dapat dibuka
                        oleh Admin atau Kepala Sekolah.
                      </p>
                    )}
                  </section>
                </>
              )}
            </>
          )}

          {activeTab === 'STRATEGI' && (
            <>
              {aiMatrix ? (
                <>
                  {/* RINGKASAN EKSEKUTIF + AKSI PERBARUI MATRIKS AI */}
                  <section className="py-4 border-b border-[#D1E7DD] space-y-2.5 sm:bg-white sm:rounded-2xl sm:p-5 sm:border sm:border-[#D1E7DD]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-semibold text-[#0D5C46]">
                          Ringkasan Sintesis Strategis
                        </h2>
                        <span className="text-xs text-[#4A7364]">
                          {aiMatrix.source === 'AI_GROQ' ? 'AI Groq' : 'Penyusun Lokal'} ·{' '}
                          {formatMeetingDateTimeWib(aiMatrix.generatedAt)}
                        </span>
                      </div>

                      {canGenerateAi && (
                        <button
                          type="button"
                          disabled={isSynthesizingAi || !hasResponses}
                          onClick={onSynthesizeAi}
                          className="min-h-10 px-3 rounded-xl bg-[#0D5C46] hover:bg-[#0A4333] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Sparkles
                            className={`w-4 h-4 text-[#DEF022] ${isSynthesizingAi ? 'animate-spin' : ''}`}
                          />
                          <span>{isSynthesizingAi ? 'Menyusun...' : 'Perbarui Matriks AI'}</span>
                        </button>
                      )}
                    </div>

                    {aiMatrix.fallbackReason && (
                      <div className="p-3 rounded-xl bg-[#F2FBC2] border border-[#A3D9C3] text-sm text-[#0B291F] flex items-start gap-2 leading-relaxed">
                        <AlertTriangle className="w-4 h-4 text-[#0D5C46] shrink-0 mt-0.5" />
                        <span>
                          Peladen AI belum dapat dihubungi (
                          {FALLBACK_REASON_ID[aiMatrix.fallbackReason] || aiMatrix.fallbackReason});
                          ringkasan disusun otomatis secara lokal.
                        </span>
                      </div>
                    )}

                    <p className="text-sm text-[#0B291F] leading-relaxed">
                      {aiMatrix.executiveInsight}
                    </p>
                  </section>

                  {/* 4 POIN SWOT — DAFTAR VERTIKAL BERSIH BERGARIS AKSEN KIRI */}
                  <section className="py-4 border-b border-[#D1E7DD] space-y-4 sm:bg-white sm:rounded-2xl sm:p-5 sm:border sm:border-[#D1E7DD]">
                    <div className="border-l-2 border-[#0D5C46] pl-3 space-y-1.5">
                      <h2 className="text-sm font-semibold text-[#0D5C46]">
                        S — Kekuatan Utama
                      </h2>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-[#0B291F] leading-relaxed">
                        {aiMatrix.strengths.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="border-l-2 border-[#A3D9C3] pl-3 space-y-1.5">
                      <h2 className="text-sm font-semibold text-[#0D5C46]">
                        W — Kelemahan Prioritas
                      </h2>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-[#0B291F] leading-relaxed">
                        {aiMatrix.weaknesses.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="border-l-2 border-[#DEF022] pl-3 space-y-1.5">
                      <h2 className="text-sm font-semibold text-[#0B291F]">O — Peluang Eksternal</h2>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-[#0B291F] leading-relaxed">
                        {aiMatrix.opportunities.map((o, i) => (
                          <li key={i}>{o}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="border-l-2 border-[#4A7364] pl-3 space-y-1.5">
                      <h2 className="text-sm font-semibold text-[#4A7364]">
                        T — Ancaman &amp; Tantangan
                      </h2>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-[#0B291F] leading-relaxed">
                        {aiMatrix.threats.map((t, i) => (
                          <li key={i}>{t}</li>
                        ))}
                      </ul>
                    </div>
                  </section>

                  {/* STRATEGI SO / WO / ST / WT */}
                  <section className="py-4 space-y-4 sm:bg-white sm:rounded-2xl sm:p-5 sm:border sm:border-[#D1E7DD]">
                    <div className="border-l-2 border-[#0D5C46] pl-3 space-y-1.5">
                      <h2 className="text-sm font-semibold text-[#0D5C46]">
                        Strategi SO (Kekuatan + Peluang)
                      </h2>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-[#0B291F] leading-relaxed">
                        {aiMatrix.strategies.so.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="border-l-2 border-[#DEF022] pl-3 space-y-1.5">
                      <h2 className="text-sm font-semibold text-[#0B291F]">
                        Strategi WO (Benahi Kelemahan + Peluang)
                      </h2>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-[#0B291F] leading-relaxed">
                        {aiMatrix.strategies.wo.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="border-l-2 border-[#A3D9C3] pl-3 space-y-1.5">
                      <h2 className="text-sm font-semibold text-[#0D5C46]">
                        Strategi ST (Kekuatan + Redam Ancaman)
                      </h2>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-[#0B291F] leading-relaxed">
                        {aiMatrix.strategies.st.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="border-l-2 border-[#4A7364] pl-3 space-y-1.5">
                      <h2 className="text-sm font-semibold text-[#4A7364]">
                        Strategi WT (Mitigasi Kelemahan + Ancaman)
                      </h2>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-[#0B291F] leading-relaxed">
                        {aiMatrix.strategies.wt.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </section>
                </>
              ) : (
                <section className="py-10 text-center space-y-3 sm:bg-white sm:rounded-2xl sm:p-6 sm:border sm:border-[#D1E7DD]">
                  <Layers className="w-8 h-8 text-[#0D5C46] mx-auto" />
                  <h2 className="text-sm font-semibold text-[#0B291F]">
                    Matriks Strategi Sekolah Belum Disusun
                  </h2>
                  <p className="text-sm text-[#4A7364] leading-relaxed max-w-md mx-auto">
                    {!hasResponses
                      ? 'Matriks strategi SO, WO, ST, dan WT dapat disusun setelah minimal 1 guru mengirimkan masukan survei.'
                      : canGenerateAi
                        ? 'Tekan tombol di bawah untuk merangkum seluruh masukan guru menjadi rekomendasi strategi SO, WO, ST, dan WT.'
                        : 'Admin atau Kepala Sekolah belum menerbitkan matriks strategi untuk siklus ini.'}
                  </p>
                  {canGenerateAi && (
                    <button
                      type="button"
                      disabled={isSynthesizingAi || !hasResponses}
                      onClick={onSynthesizeAi}
                      className="min-h-11 px-4 rounded-xl bg-[#0D5C46] hover:bg-[#0A4333] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className={`w-4 h-4 text-[#DEF022] ${isSynthesizingAi ? 'animate-spin' : ''}`} />
                      <span>{isSynthesizingAi ? 'Menyusun...' : 'Susun Matriks AI'}</span>
                    </button>
                  )}
                </section>
              )}
            </>
          )}

          {activeTab === 'RINCIAN' && !responsesRestricted && (
            <>
              {coachingNotes.length > 0 && (
                <section className="py-4 border-b border-[#D1E7DD] space-y-3 sm:bg-white sm:rounded-2xl sm:p-5 sm:border sm:border-[#D1E7DD]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-[#0D5C46] inline-flex items-center gap-1.5">
                      <Lock className="w-4 h-4 text-[#0D5C46] shrink-0" />
                      <span>Catatan Pembinaan (Khusus Pimpinan)</span>
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#EBF9C5] text-[#0B291F] text-xs font-semibold">
                      Rahasia · {coachingNotes.length} catatan
                    </span>
                  </div>
                  <p className="text-xs text-[#4A7364] leading-relaxed">
                    Bahan pembinaan empat mata khusus Kepala Sekolah dan Admin. Terisolasi dari
                    skor SWOT sekolah dan tidak dicetak pada laporan PDF umum.
                  </p>

                  <div className="divide-y divide-[#D1E7DD]/60">
                    {coachingNotes.map((item) => (
                      <article key={`coach_${item.id}`} className="py-3 first:pt-1 last:pb-0 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#0B291F]">
                            Untuk: {item.feedback.targetTeacherName}
                          </span>
                          <span className="text-xs text-[#4A7364]">
                            {formatMeetingDateTimeWib(item.createdAt)}
                          </span>
                        </div>
                        <p className="text-sm text-[#0B291F] leading-relaxed">
                          <span className="font-semibold text-[#0D5C46]">
                            Hal Baik Dipertahankan:{' '}
                          </span>
                          {item.feedback.strengthsToKeep}
                        </p>
                        <p className="text-sm text-[#2D4F42] leading-relaxed">
                          <span className="font-semibold text-[#0B291F]">Saran Perbaikan: </span>
                          {item.feedback.constructiveSuggestion}
                        </p>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              <section className="py-3.5 space-y-3 sm:bg-white sm:rounded-2xl sm:p-5 sm:border sm:border-[#D1E7DD]">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['ALL', 'SMP', 'SMA', 'UMUM'] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => setUnitFilter(unit)}
                    className={`min-h-10 px-3 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer ${
                      unitFilter === unit
                        ? 'bg-[#0D5C46] text-white'
                        : 'bg-[#F4FBF7] border border-[#D1E7DD] text-[#0D5C46] hover:bg-[#EEF9F4]'
                    }`}
                  >
                    {unit === 'ALL' ? 'Semua' : unit === 'UMUM' ? 'Umum' : unit}
                  </button>
                ))}
              </div>

              {filteredResponses.length === 0 ? (
                <div className="py-8 text-center text-sm text-[#4A7364] space-y-1.5">
                  <ShieldAlert className="w-6 h-6 text-[#0D5C46] mx-auto" />
                  <p>Belum ada jawaban pada unit ini.</p>
                </div>
              ) : (
                <div className="divide-y divide-[#D1E7DD]/60">
                  {filteredResponses.map((resp) => (
                    <article key={resp.id} className="py-3.5 first:pt-1 last:pb-0 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#0B291F] inline-flex items-center gap-1.5">
                          {resp.isAnonymous ? (
                            <EyeOff className="w-3.5 h-3.5 text-[#4A7364]" />
                          ) : (
                            <UserCheck className="w-3.5 h-3.5 text-[#0D5C46]" />
                          )}
                          <span>{resp.respondentName}</span>
                        </span>
                        <span className="text-xs text-[#4A7364]">
                          {resp.respondentUnit === 'UMUM' ? 'Umum' : resp.respondentUnit} ·{' '}
                          {formatMeetingDateTimeWib(resp.createdAt)}
                        </span>
                      </div>

                      {resp.topicTags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {resp.topicTags.map((tag) => (
                            <span
                              key={tag}
                              className="px-2 py-0.5 rounded-md bg-[#EEF9F4] border border-[#D1E7DD] text-[#0D5C46] text-xs font-medium"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="space-y-1.5 text-sm text-[#0B291F] leading-relaxed">
                        {resp.strengths && (
                          <p>
                            <span className="font-semibold text-[#0D5C46]">S: </span>
                            {resp.strengths}
                          </p>
                        )}
                        {resp.weaknesses && (
                          <p>
                            <span className="font-semibold text-[#4A7364]">W: </span>
                            {resp.weaknesses}
                          </p>
                        )}
                        {resp.opportunities && (
                          <p>
                            <span className="font-semibold text-[#0D5C46]">O: </span>
                            {resp.opportunities}
                          </p>
                        )}
                        {resp.threats && (
                          <p>
                            <span className="font-semibold text-[#3A6655]">T: </span>
                            {resp.threats}
                          </p>
                        )}
                        {resp.suggestion && (
                          <p className="text-[#2D4F42]">
                            <span className="font-semibold text-[#0B291F]">Saran: </span>
                            {resp.suggestion}
                          </p>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
              </section>
            </>
          )}
            </>
          )}
        </div>
      </main>
    </div>
  );

  if (isMobileViewport && typeof document !== 'undefined') {
    return createPortal(resultsContent, document.body);
  }

  return resultsContent;
};
