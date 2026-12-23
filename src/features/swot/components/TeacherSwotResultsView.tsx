import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Compass,
  EyeOff,
  Layers,
  Printer,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type {
  SwotCampaignDetailPayload,
  SwotIfasEfasSummary,
  SwotRespondentUnit,
} from '../../../types/teacher-swot.types';
import { SWOT_RATING_DIMENSIONS } from '../../../types/teacher-swot.types';
import {
  formatMeetingDateTimeWib,
  formatMeetingDateWib,
} from '../../../utils/meeting-minutes-draft.utils';

export interface TeacherSwotResultsViewProps {
  detail: SwotCampaignDetailPayload;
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
    <div className="space-y-3">
      <div className="rounded-xl bg-slate-50 p-2 sm:p-3">
        <svg
          viewBox="0 0 320 264"
          role="img"
          aria-label={`Grafik Kuadran Kartesius SWOT: X=${ifasEfas.xAxis}, Y=${ifasEfas.yAxis}`}
          className="w-full max-w-[320px] mx-auto h-auto block"
        >
          <rect x="28" y="24" width="132" height="108" rx="4" fill="#E0F2FE" fillOpacity="0.65" />
          <rect x="160" y="24" width="132" height="108" rx="4" fill="#DCFCE7" fillOpacity="0.7" />
          <rect x="28" y="132" width="132" height="108" rx="4" fill="#FFE4E6" fillOpacity="0.6" />
          <rect x="160" y="132" width="132" height="108" rx="4" fill="#FEF3C7" fillOpacity="0.7" />

          <rect
            x="28"
            y="24"
            width="264"
            height="216"
            rx="4"
            fill="none"
            stroke="#94A3B8"
            strokeWidth="1.25"
          />

          <line x1="28" y1={centerY} x2="292" y2={centerY} stroke="#1E293B" strokeWidth="1.5" />
          <line x1={centerX} y1="24" x2={centerX} y2="240" stroke="#1E293B" strokeWidth="1.5" />

          <text x={centerX} y="16" textAnchor="middle" fill="#0F172A" fontSize="11.5" fontWeight="700">
            O (+) Peluang
          </text>
          <text x={centerX} y="256" textAnchor="middle" fill="#0F172A" fontSize="11.5" fontWeight="700">
            T (-) Ancaman
          </text>
          <text x="34" y={centerY - 6} textAnchor="start" fill="#334155" fontSize="11" fontWeight="700">
            W (-)
          </text>
          <text x="286" y={centerY - 6} textAnchor="end" fill="#334155" fontSize="11" fontWeight="700">
            S (+)
          </text>

          <text x="36" y="40" textAnchor="start" fill="#0369A1" fontSize="11" fontWeight="700">
            II. WO
          </text>
          <text x="284" y="40" textAnchor="end" fill="#065F46" fontSize="11" fontWeight="700">
            I. SO
          </text>
          <text x="36" y="230" textAnchor="start" fill="#9F1239" fontSize="11" fontWeight="700">
            III. WT
          </text>
          <text x="284" y="230" textAnchor="end" fill="#92400E" fontSize="11" fontWeight="700">
            IV. ST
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
              <circle cx={pointX} cy={pointY} r="9" fill="#0D5C46" fillOpacity="0.2" />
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

      <div className="border-l-2 border-[#0D5C46] pl-3 py-0.5 space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-sm font-semibold text-slate-900">{ifasEfas.quadrantLabel}</span>
          <span className="text-xs font-semibold text-[#0D5C46] tabular-nums">
            X = {ifasEfas.xAxis.toFixed(2)} · Y = {ifasEfas.yAxis.toFixed(2)}
          </span>
        </div>
        <p className="text-sm text-slate-700 leading-relaxed">
          {ifasEfas.quadrantStrategyFocus}
        </p>
      </div>
    </div>
  );
};

export const TeacherSwotResultsView: React.FC<TeacherSwotResultsViewProps> = ({
  detail,
  canGenerateAi = false,
  isSynthesizingAi,
  onSynthesizeAi,
  onPrintA4,
  onBack,
}) => {
  const [activeTab, setActiveTab] = useState<ResultsTabId>('RINGKASAN');
  const [unitFilter, setUnitFilter] = useState<'ALL' | SwotRespondentUnit>('ALL');
  const { campaign, stats, responses, responsesRestricted, aiMatrix } = detail;

  const filteredResponses = useMemo(() => {
    if (unitFilter === 'ALL') return responses;
    return responses.filter((r) => r.respondentUnit === unitFilter);
  }, [responses, unitFilter]);

  const participationPct =
    campaign.targetTeacherCount > 0
      ? Math.min(100, Math.round((stats.totalResponses / campaign.targetTeacherCount) * 100))
      : 0;

  const ifasEfas = stats.ifasEfas;

  const tabs: Array<{ id: ResultsTabId; label: string }> = [
    { id: 'RINGKASAN', label: 'Ringkasan' },
    { id: 'STRATEGI', label: 'Strategi' },
    ...(!responsesRestricted
      ? [{ id: 'RINCIAN' as const, label: `Rincian (${responses.length})` }]
      : []),
  ];

  return (
    <div className="fixed inset-0 z-40 h-dvh bg-white flex flex-col overflow-hidden sm:static sm:inset-auto sm:z-auto sm:h-auto sm:bg-transparent sm:overflow-visible">
      {/* 1. STICKY HEADER RAMPING + TAB PENUH LEBAR */}
      <header className="bg-white border-b border-slate-200 shrink-0 sticky top-0 z-20 pt-[max(8px,env(safe-area-inset-top))] sm:rounded-2xl sm:border sm:max-w-4xl sm:w-full sm:mx-auto sm:mt-5">
        <div className="min-h-12 px-3.5 sm:px-5 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Kembali ke Daftar Survei"
              className="min-h-10 px-2.5 sm:px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 inline-flex items-center gap-1.5 text-sm font-semibold cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali</span>
            </button>
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 leading-snug">
              Hasil SWOT
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {canGenerateAi && (
              <button
                type="button"
                disabled={isSynthesizingAi || stats.totalResponses === 0}
                onClick={onSynthesizeAi}
                className="min-h-10 px-3 rounded-xl bg-[#0D5C46] hover:bg-[#094333] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className={`w-4 h-4 ${isSynthesizingAi ? 'animate-spin' : ''}`} />
                <span>{isSynthesizingAi ? 'Menyusun...' : aiMatrix ? 'Perbarui AI' : 'Matriks AI'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onPrintA4}
              aria-label="Cetak PDF A4"
              className="min-h-10 px-2.5 sm:px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span className="hidden sm:inline">PDF A4</span>
            </button>
          </div>
        </div>

        {/* Judul Siklus Ringkas */}
        <div className="px-3.5 sm:px-5 pb-2">
          <p className="text-xs text-slate-600 leading-snug">
            <span className="font-semibold text-slate-800">{campaign.title}</span> · TA{' '}
            {campaign.academicYear} ({campaign.semester}) ·{' '}
            {formatMeetingDateWib(campaign.startDate)}
          </p>
        </div>

        {/* Tab Datar Penuh Lebar */}
        <nav
          aria-label="Navigasi Hasil SWOT"
          className={`grid border-t border-slate-100 ${
            tabs.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-11 px-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#0D5C46] text-[#0D5C46] bg-teal-50/30'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* 2. SCROLLABLE CONTENT — PENUH LEBAR 360px TANPA KOTAK BERLAPIS */}
      <main className="flex-1 overflow-y-auto px-3.5 sm:px-5 py-2 sm:py-5 sm:overflow-visible">
        <div className="w-full sm:max-w-4xl sm:mx-auto pb-8 sm:space-y-4">
          {activeTab === 'RINGKASAN' && (
            <>
              {/* ANGKA KUNCI 2 KOLOM FLAT TANPA BORDER TEBAL */}
              <section className="py-3.5 border-b border-slate-100 space-y-2.5 sm:bg-white sm:rounded-2xl sm:p-5 sm:border sm:border-slate-200">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl bg-slate-50 px-3 py-2.5 space-y-0.5">
                    <span className="text-xs text-slate-600 block">Partisipasi Guru</span>
                    <span className="text-lg sm:text-xl font-semibold tabular-nums text-slate-900 block">
                      {stats.totalResponses}
                      {campaign.targetTeacherCount > 0 ? ` / ${campaign.targetTeacherCount}` : ''}
                    </span>
                    <span className="text-xs text-slate-600 block">
                      {participationPct > 0 ? `${participationPct}%` : 'Responden'} · Anonim{' '}
                      {stats.anonymousCount}
                    </span>
                  </div>

                  <div className="rounded-xl bg-slate-50 px-3 py-2.5 space-y-0.5">
                    <span className="text-xs text-slate-600 block">Skor Rata-rata</span>
                    <span className="text-lg sm:text-xl font-semibold tabular-nums text-slate-900 block">
                      {stats.ratingAverages.overall > 0
                        ? `${stats.ratingAverages.overall.toFixed(2)} / 5`
                        : '-'}
                    </span>
                    <span className="text-xs text-slate-600 block">
                      SMP {stats.unitBreakdown.SMP} · SMA {stats.unitBreakdown.SMA} · Umum{' '}
                      {stats.unitBreakdown.UMUM}
                    </span>
                  </div>
                </div>

                {/* SKOR IFAS & EFAS RINGKAS */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl bg-emerald-50/50 px-3 py-2.5 space-y-0.5">
                    <span className="text-xs font-semibold text-emerald-900 block">
                      Internal (IFAS)
                    </span>
                    <span className="text-lg sm:text-xl font-semibold tabular-nums text-slate-900 block">
                      S {ifasEfas.strengthScore.toFixed(2)} · W {ifasEfas.weaknessScore.toFixed(2)}
                    </span>
                    <span className="text-xs text-slate-600 block tabular-nums">
                      Sumbu X = {ifasEfas.xAxis.toFixed(2)}
                    </span>
                  </div>

                  <div className="rounded-xl bg-sky-50/50 px-3 py-2.5 space-y-0.5">
                    <span className="text-xs font-semibold text-sky-900 block">
                      Eksternal (EFAS)
                    </span>
                    <span className="text-lg sm:text-xl font-semibold tabular-nums text-slate-900 block">
                      O {ifasEfas.opportunityScore.toFixed(2)} · T {ifasEfas.threatScore.toFixed(2)}
                    </span>
                    <span className="text-xs text-slate-600 block tabular-nums">
                      Sumbu Y = {ifasEfas.yAxis.toFixed(2)}
                    </span>
                  </div>
                </div>
              </section>

              {/* GRAFIK KUADRAN KARTESIUS SVG */}
              <section className="py-4 border-b border-slate-100 space-y-3 sm:bg-white sm:rounded-2xl sm:p-5 sm:border sm:border-slate-200">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
                    <Compass className="w-4 h-4 text-[#0D5C46] shrink-0" />
                    <span>Kuadran Kartesius Sekolah</span>
                  </h2>
                  <span className="text-xs text-slate-600 tabular-nums">
                    Bobot {ifasEfas.internalWeightTotal.toFixed(2)} /{' '}
                    {ifasEfas.externalWeightTotal.toFixed(2)}
                  </span>
                </div>
                <SwotCartesianChart ifasEfas={ifasEfas} />
              </section>

              {/* INDEKS PENILAIAN PER ASPEK & TOPIK */}
              <section className="py-4 space-y-3 sm:bg-white sm:rounded-2xl sm:p-5 sm:border sm:border-slate-200">
                <h2 className="text-sm font-semibold text-slate-900">
                  Indeks Penilaian per Aspek
                </h2>
                <div className="divide-y divide-slate-100">
                  {SWOT_RATING_DIMENSIONS.map((dim) => {
                    const score = stats.ratingAverages[dim.key] || 0;
                    const pct = Math.round((score / 5) * 100);
                    return (
                      <div key={dim.key} className="py-2.5 first:pt-0 last:pb-0 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="font-medium text-slate-800">{dim.label}</span>
                          <span className="font-semibold tabular-nums text-slate-900 shrink-0">
                            {score > 0 ? `${score.toFixed(2)} / 5` : '-'}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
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
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <span className="text-xs font-semibold text-slate-600 block">
                      Topik Paling Banyak Disorot
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {stats.topTopics.map((item) => (
                        <span
                          key={item.topic}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-xs font-medium"
                        >
                          {item.topic} ({item.count})
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {responsesRestricted && (
                  <p className="pt-3 border-t border-slate-100 text-xs text-slate-600 leading-relaxed">
                    Rincian jawaban per individu dijaga kerahasiaannya dan hanya dapat dibuka oleh
                    Admin atau Kepala Sekolah.
                  </p>
                )}
              </section>
            </>
          )}

          {activeTab === 'STRATEGI' && (
            <>
              {aiMatrix ? (
                <>
                  {/* RINGKASAN EKSEKUTIF */}
                  <section className="py-4 border-b border-slate-100 space-y-2.5 sm:bg-white sm:rounded-2xl sm:p-5 sm:border sm:border-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold text-slate-900">
                        Ringkasan Sintesis Strategis
                      </h2>
                      <span className="text-xs text-slate-600">
                        {aiMatrix.source === 'AI_GROQ' ? 'AI Groq' : 'Penyusun Lokal'} ·{' '}
                        {formatMeetingDateTimeWib(aiMatrix.generatedAt)}
                      </span>
                    </div>

                    {aiMatrix.fallbackReason && (
                      <div className="p-3 rounded-xl bg-amber-50 text-sm text-amber-950 flex items-start gap-2 leading-relaxed">
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <span>
                          Peladen AI belum dapat dihubungi (
                          {FALLBACK_REASON_ID[aiMatrix.fallbackReason] || aiMatrix.fallbackReason});
                          ringkasan disusun otomatis secara lokal.
                        </span>
                      </div>
                    )}

                    <p className="text-sm text-slate-800 leading-relaxed">
                      {aiMatrix.executiveInsight}
                    </p>
                  </section>

                  {/* 4 POIN SWOT — DAFTAR VERTIKAL BERSIH BERGARIS AKSEN KIRI */}
                  <section className="py-4 border-b border-slate-100 space-y-4 sm:bg-white sm:rounded-2xl sm:p-5 sm:border sm:border-slate-200">
                    <div className="border-l-2 border-emerald-500 pl-3 space-y-1.5">
                      <h2 className="text-sm font-semibold text-emerald-900">
                        S — Kekuatan Utama
                      </h2>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-slate-800 leading-relaxed">
                        {aiMatrix.strengths.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="border-l-2 border-amber-500 pl-3 space-y-1.5">
                      <h2 className="text-sm font-semibold text-amber-900">
                        W — Kelemahan Prioritas
                      </h2>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-slate-800 leading-relaxed">
                        {aiMatrix.weaknesses.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="border-l-2 border-sky-500 pl-3 space-y-1.5">
                      <h2 className="text-sm font-semibold text-sky-900">O — Peluang Eksternal</h2>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-slate-800 leading-relaxed">
                        {aiMatrix.opportunities.map((o, i) => (
                          <li key={i}>{o}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="border-l-2 border-rose-500 pl-3 space-y-1.5">
                      <h2 className="text-sm font-semibold text-rose-900">
                        T — Ancaman &amp; Tantangan
                      </h2>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-slate-800 leading-relaxed">
                        {aiMatrix.threats.map((t, i) => (
                          <li key={i}>{t}</li>
                        ))}
                      </ul>
                    </div>
                  </section>

                  {/* STRATEGI SO / WO / ST / WT */}
                  <section className="py-4 space-y-4 sm:bg-white sm:rounded-2xl sm:p-5 sm:border sm:border-slate-200">
                    <div className="border-l-2 border-emerald-600 pl-3 space-y-1.5">
                      <h2 className="text-sm font-semibold text-slate-900">
                        Strategi SO (Kekuatan + Peluang)
                      </h2>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-slate-800 leading-relaxed">
                        {aiMatrix.strategies.so.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="border-l-2 border-sky-600 pl-3 space-y-1.5">
                      <h2 className="text-sm font-semibold text-slate-900">
                        Strategi WO (Benahi Kelemahan + Peluang)
                      </h2>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-slate-800 leading-relaxed">
                        {aiMatrix.strategies.wo.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="border-l-2 border-amber-600 pl-3 space-y-1.5">
                      <h2 className="text-sm font-semibold text-slate-900">
                        Strategi ST (Kekuatan + Redam Ancaman)
                      </h2>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-slate-800 leading-relaxed">
                        {aiMatrix.strategies.st.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="border-l-2 border-rose-600 pl-3 space-y-1.5">
                      <h2 className="text-sm font-semibold text-slate-900">
                        Strategi WT (Mitigasi Kelemahan + Ancaman)
                      </h2>
                      <ul className="list-disc pl-4 space-y-1 text-sm text-slate-800 leading-relaxed">
                        {aiMatrix.strategies.wt.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </section>
                </>
              ) : (
                <section className="py-8 text-center space-y-3 sm:bg-white sm:rounded-2xl sm:p-6 sm:border sm:border-slate-200">
                  <Layers className="w-8 h-8 text-[#0D5C46] mx-auto" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Matriks Strategi Sekolah Belum Disusun
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
                    {canGenerateAi
                      ? 'Tekan tombol Susun Matriks AI untuk merangkum seluruh masukan guru menjadi strategi SO, WO, ST, dan WT.'
                      : 'Admin atau Kepala Sekolah belum menerbitkan matriks strategi untuk siklus ini.'}
                  </p>
                  {canGenerateAi && (
                    <button
                      type="button"
                      disabled={isSynthesizingAi || stats.totalResponses === 0}
                      onClick={onSynthesizeAi}
                      className="min-h-11 px-4 rounded-xl bg-[#0D5C46] hover:bg-[#094333] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Susun Matriks AI</span>
                    </button>
                  )}
                </section>
              )}
            </>
          )}

          {activeTab === 'RINCIAN' && !responsesRestricted && (
            <section className="py-3.5 space-y-3 sm:bg-white sm:rounded-2xl sm:p-5 sm:border sm:border-slate-200">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['ALL', 'SMP', 'SMA', 'UMUM'] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => setUnitFilter(unit)}
                    className={`min-h-10 px-3 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer ${
                      unitFilter === unit
                        ? 'bg-[#023246] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {unit === 'ALL' ? 'Semua' : unit === 'UMUM' ? 'Umum' : unit}
                  </button>
                ))}
              </div>

              {filteredResponses.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-600 space-y-1.5">
                  <ShieldAlert className="w-6 h-6 text-slate-400 mx-auto" />
                  <p>Belum ada jawaban pada unit ini.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredResponses.map((resp) => (
                    <article key={resp.id} className="py-3.5 first:pt-1 last:pb-0 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
                          {resp.isAnonymous ? (
                            <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                          ) : (
                            <UserCheck className="w-3.5 h-3.5 text-[#0D5C46]" />
                          )}
                          <span>{resp.respondentName}</span>
                        </span>
                        <span className="text-xs text-slate-600">
                          {resp.respondentUnit === 'UMUM' ? 'Umum' : resp.respondentUnit} ·{' '}
                          {formatMeetingDateTimeWib(resp.createdAt)}
                        </span>
                      </div>

                      {resp.topicTags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {resp.topicTags.map((tag) => (
                            <span
                              key={tag}
                              className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-medium"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="space-y-1.5 text-sm text-slate-800 leading-relaxed">
                        {resp.strengths && (
                          <p>
                            <span className="font-semibold text-emerald-900">S: </span>
                            {resp.strengths}
                          </p>
                        )}
                        {resp.weaknesses && (
                          <p>
                            <span className="font-semibold text-amber-900">W: </span>
                            {resp.weaknesses}
                          </p>
                        )}
                        {resp.opportunities && (
                          <p>
                            <span className="font-semibold text-sky-900">O: </span>
                            {resp.opportunities}
                          </p>
                        )}
                        {resp.threats && (
                          <p>
                            <span className="font-semibold text-rose-900">T: </span>
                            {resp.threats}
                          </p>
                        )}
                        {resp.suggestion && (
                          <p className="text-slate-700">
                            <span className="font-semibold text-slate-900">Saran: </span>
                            {resp.suggestion}
                          </p>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
};
