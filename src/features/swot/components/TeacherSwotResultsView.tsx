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
  TrendingUp,
  UserCheck,
  Users,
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
  // Clamp coordinates into [-5, +5] range mapped onto SVG viewBox (360 x 320), center at (180, 160)
  const plotRadius = 112;
  const centerX = 180;
  const centerY = 160;
  const maxAxis = 5;

  const clampedX = Math.max(-maxAxis, Math.min(maxAxis, ifasEfas.xAxis || 0));
  const clampedY = Math.max(-maxAxis, Math.min(maxAxis, ifasEfas.yAxis || 0));
  const pointX = centerX + (clampedX / maxAxis) * plotRadius;
  const pointY = centerY - (clampedY / maxAxis) * plotRadius;

  const hasPoint = ifasEfas.quadrant !== 'NEUTRAL';

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 sm:p-4">
        <svg
          viewBox="0 0 360 320"
          role="img"
          aria-label={`Grafik Kuadran Kartesius SWOT: X=${ifasEfas.xAxis}, Y=${ifasEfas.yAxis}`}
          className="w-full max-w-md mx-auto h-auto block"
        >
          {/* Quadrant Backgrounds */}
          <rect x="34" y="28" width="146" height="132" rx="6" fill="#E0F2FE" fillOpacity="0.65" />
          <rect x="180" y="28" width="146" height="132" rx="6" fill="#DCFCE7" fillOpacity="0.7" />
          <rect x="34" y="160" width="146" height="132" rx="6" fill="#FFE4E6" fillOpacity="0.6" />
          <rect x="180" y="160" width="146" height="132" rx="6" fill="#FEF3C7" fillOpacity="0.7" />

          {/* Grid Border */}
          <rect
            x="34"
            y="28"
            width="292"
            height="264"
            rx="6"
            fill="none"
            stroke="#94A3B8"
            strokeWidth="1.5"
          />

          {/* Cartesian Axes */}
          <line x1="34" y1={centerY} x2="326" y2={centerY} stroke="#1E293B" strokeWidth="1.75" />
          <line x1={centerX} y1="28" x2={centerX} y2="292" stroke="#1E293B" strokeWidth="1.75" />

          {/* Axis Labels (Edge-safe, non-overlapping on 360px) */}
          <text
            x={centerX}
            y="18"
            textAnchor="middle"
            fill="#0F172A"
            fontSize="12"
            fontWeight="700"
          >
            O (+) Peluang Tinggi
          </text>
          <text
            x={centerX}
            y="311"
            textAnchor="middle"
            fill="#0F172A"
            fontSize="12"
            fontWeight="700"
          >
            T (-) Ancaman Tinggi
          </text>
          <text
            x="40"
            y={centerY - 7}
            textAnchor="start"
            fill="#334155"
            fontSize="11.5"
            fontWeight="700"
          >
            W (-)
          </text>
          <text
            x="320"
            y={centerY - 7}
            textAnchor="end"
            fill="#334155"
            fontSize="11.5"
            fontWeight="700"
          >
            S (+)
          </text>

          {/* Corner Quadrant Titles */}
          <text x="44" y="47" textAnchor="start" fill="#0369A1" fontSize="11.5" fontWeight="800">
            II. Pembenahan (WO)
          </text>
          <text x="316" y="47" textAnchor="end" fill="#065F46" fontSize="11.5" fontWeight="800">
            I. Agresif (SO)
          </text>
          <text x="44" y="282" textAnchor="start" fill="#9F1239" fontSize="11.5" fontWeight="800">
            III. Defensif (WT)
          </text>
          <text x="316" y="282" textAnchor="end" fill="#92400E" fontSize="11.5" fontWeight="800">
            IV. Diversifikasi (ST)
          </text>

          {/* Coordinate Vector & School Position Marker */}
          {hasPoint && (
            <>
              <line
                x1={centerX}
                y1={centerY}
                x2={pointX}
                y2={pointY}
                stroke="#0D5C46"
                strokeWidth="2.5"
                strokeDasharray="4 3"
              />
              <circle cx={pointX} cy={pointY} r="10" fill="#0D5C46" fillOpacity="0.2" />
              <circle
                cx={pointX}
                cy={pointY}
                r="6"
                fill="#0D5C46"
                stroke="#FFFFFF"
                strokeWidth="2"
              />
            </>
          )}
        </svg>
      </div>

      <div className="p-4 rounded-xl bg-teal-50/70 border border-teal-200 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-base font-black text-teal-950">{ifasEfas.quadrantLabel}</span>
          <span className="px-3 py-1 rounded-lg bg-white border border-teal-300 text-sm font-bold text-slate-900">
            X = {ifasEfas.xAxis.toFixed(2)} | Y = {ifasEfas.yAxis.toFixed(2)}
          </span>
        </div>
        <p className="text-[15px] text-slate-800 leading-relaxed font-medium">
          {ifasEfas.quadrantStrategyFocus}
        </p>
        <p className="text-[14px] sm:text-[15px] text-slate-700 leading-relaxed pt-1 border-t border-teal-200/80">
          <strong>Panduan Baca Grafik:</strong> Sumbu mendatar (X = Skor S dikurangi W) menunjukkan
          kekuatan internal sekolah dibanding kendalanya, sedangkan sumbu tegak (Y = Skor O
          dikurangi T) mengukur peluang luar dibanding tantangannya. Titik posisi sekolah
          menentukan prioritas strategi yang paling tepat dijalankan saat ini.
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

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#F4F6F8] h-dvh overflow-hidden">
      {/* 1. STICKY HEADER */}
      <header className="min-h-14 sm:min-h-16 px-4 sm:px-6 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0 sticky top-0 z-20 pt-[max(10px,env(safe-area-inset-top))]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Kembali ke Daftar Survei"
            className="min-h-11 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 inline-flex items-center justify-center gap-2 text-sm font-bold cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali</span>
          </button>
          <h1 className="text-base sm:text-lg font-black text-slate-900 leading-snug">
            Hasil Analisis SWOT Sekolah
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canGenerateAi && (
            <button
              type="button"
              disabled={isSynthesizingAi || stats.totalResponses === 0}
              onClick={onSynthesizeAi}
              className="min-h-11 px-4 rounded-xl bg-[#0D5C46] hover:bg-[#094333] disabled:opacity-50 text-white text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
            >
              <Sparkles className={`w-4 h-4 ${isSynthesizingAi ? 'animate-spin' : ''}`} />
              <span>{isSynthesizingAi ? 'Menyusun...' : aiMatrix ? 'Perbarui AI' : 'Matriks AI'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onPrintA4}
            className="min-h-11 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak PDF A4</span>
          </button>
        </div>
      </header>

      {/* 2. SCROLLABLE BODY */}
      <main className="flex-1 overflow-y-auto px-4 py-5 sm:py-6">
        <div className="w-full max-w-4xl mx-auto space-y-5 pb-10">
          {/* IDENTITAS SIKLUS SURVEI */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 space-y-2">
            <h2 className="text-lg sm:text-xl font-black text-slate-900 leading-snug">
              {campaign.title}
            </h2>
            <p className="text-[14px] sm:text-[15px] text-slate-700 leading-relaxed">
              Tahun Ajaran {campaign.academicYear} ({campaign.semester}) — Mulai{' '}
              {formatMeetingDateWib(campaign.startDate)}
            </p>
          </section>

          {/* RINGKASAN PARTISIPASI & PENILAIAN */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 space-y-4">
              <div className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                <Users className="w-5 h-5 text-[#0D5C46] shrink-0" />
                <span>Partisipasi Dewan Guru</span>
              </div>

              <div className="space-y-1">
                <div className="text-3xl font-black text-slate-900">{stats.totalResponses} Guru</div>
                <p className="text-[15px] text-slate-700 leading-relaxed">
                  Responden masuk
                  {campaign.targetTeacherCount > 0
                    ? ` dari ${campaign.targetTeacherCount} guru aktif (${participationPct}%)`
                    : ''}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex sm:block items-center justify-between">
                  <span className="text-sm font-medium text-slate-700 block">Mode Anonim</span>
                  <span className="text-xl font-black text-slate-900">{stats.anonymousCount}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex sm:block items-center justify-between">
                  <span className="text-sm font-medium text-slate-700 block">Dengan Nama</span>
                  <span className="text-xl font-black text-slate-900">{stats.namedCount}</span>
                </div>
                <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 flex sm:block items-center justify-between">
                  <span className="text-sm font-semibold text-teal-900 block">Rata-rata Nilai</span>
                  <span className="text-xl font-black text-teal-950">
                    {stats.ratingAverages.overall > 0
                      ? `${stats.ratingAverages.overall.toFixed(1)} / 5`
                      : '-'}
                  </span>
                </div>
              </div>

              {stats.topTopics.length > 0 && (
                <div className="pt-3 border-t border-slate-200 space-y-2.5">
                  <span className="text-[14px] font-bold text-slate-900 block">
                    Topik Paling Banyak Disorot:
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {stats.topTopics.map((item) => (
                      <span
                        key={item.topic}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-900 text-[13px] sm:text-sm font-semibold"
                      >
                        {item.topic} ({item.count})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                  <TrendingUp className="w-5 h-5 text-[#023246] shrink-0" />
                  <span>Indeks Penilaian per Aspek</span>
                </div>
                <span className="text-[13px] sm:text-sm font-semibold text-slate-700">
                  SMP: {stats.unitBreakdown.SMP} • SMA: {stats.unitBreakdown.SMA} • Lintas Unit:{' '}
                  {stats.unitBreakdown.UMUM}
                </span>
              </div>

              <div className="space-y-4">
                {SWOT_RATING_DIMENSIONS.map((dim) => {
                  const score = stats.ratingAverages[dim.key] || 0;
                  const pct = Math.round((score / 5) * 100);
                  return (
                    <div key={dim.key} className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[15px]">
                        <span className="font-bold text-slate-900">{dim.label}</span>
                        <span className="font-black text-slate-900">
                          {score > 0 ? `${score.toFixed(2)} / 5,00` : 'Belum dinilai'}
                        </span>
                      </div>
                      <div className="h-3 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#0D5C46] transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* KARTU IFAS / EFAS & GRAFIK KUADRAN KARTESIUS */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2 text-base sm:text-lg font-extrabold text-slate-900">
                <Compass className="w-5 h-5 text-[#0D5C46] shrink-0" />
                <span>Posisi Kuadran Kartesius &amp; Skor IFAS–EFAS</span>
              </div>
              <span className="text-[13px] sm:text-sm font-semibold text-slate-700">
                Normalisasi Bobot: Internal {ifasEfas.internalWeightTotal.toFixed(2)} • Eksternal{' '}
                {ifasEfas.externalWeightTotal.toFixed(2)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1">
                <span className="text-sm font-bold text-emerald-950 block">S — Kekuatan (IFAS)</span>
                <span className="text-2xl font-black text-emerald-950 block">
                  {ifasEfas.strengthScore.toFixed(2)}
                </span>
              </div>
              <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1">
                <span className="text-sm font-bold text-amber-950 block">W — Kelemahan (IFAS)</span>
                <span className="text-2xl font-black text-amber-950 block">
                  {ifasEfas.weaknessScore.toFixed(2)}
                </span>
              </div>
              <div className="p-4 rounded-xl bg-sky-50/70 border border-sky-200 space-y-1">
                <span className="text-sm font-bold text-sky-950 block">O — Peluang (EFAS)</span>
                <span className="text-2xl font-black text-sky-950 block">
                  {ifasEfas.opportunityScore.toFixed(2)}
                </span>
              </div>
              <div className="p-4 rounded-xl bg-rose-50/70 border border-rose-200 space-y-1">
                <span className="text-sm font-bold text-rose-950 block">T — Ancaman (EFAS)</span>
                <span className="text-2xl font-black text-rose-950 block">
                  {ifasEfas.threatScore.toFixed(2)}
                </span>
              </div>
            </div>

            <SwotCartesianChart ifasEfas={ifasEfas} />
          </section>

          {/* MATRIKS SWOT & STRATEGI SO / WO / ST / WT */}
          {aiMatrix ? (
            <section className="bg-white rounded-2xl p-4 sm:p-6 border-2 border-teal-200 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2 text-teal-950">
                  <Sparkles className="w-5 h-5 text-[#0D5C46] shrink-0" />
                  <h2 className="text-base sm:text-lg font-black leading-snug">
                    Sintesis Matriks SWOT &amp; Rekomendasi Strategi Sekolah
                  </h2>
                </div>
                <span className="px-3 py-1.5 rounded-lg bg-teal-50 text-teal-950 border border-teal-200 text-[13px] sm:text-sm font-bold self-start">
                  {aiMatrix.source === 'AI_GROQ' ? 'Analisis AI Groq' : 'Penyusun Lokal Otomatis'} •{' '}
                  {formatMeetingDateTimeWib(aiMatrix.generatedAt)}
                </span>
              </div>

              {aiMatrix.fallbackReason && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-[15px] text-amber-950 flex items-start gap-3 leading-relaxed">
                  <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Peladen AI belum dapat dihubungi ({FALLBACK_REASON_ID[aiMatrix.fallbackReason] || aiMatrix.fallbackReason}), sehingga sintesis disusun secara lokal dari data masukan guru.
                  </span>
                </div>
              )}

              <p className="text-[15px] sm:text-base text-slate-900 bg-slate-50 p-4 rounded-xl border border-slate-200 leading-relaxed font-medium">
                {aiMatrix.executiveInsight}
              </p>

              {/* 4 KUADRAN RINGKASAN */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-2.5">
                  <h3 className="text-base font-extrabold text-emerald-950">
                    S — Kekuatan Utama (Strengths)
                  </h3>
                  <ul className="list-disc pl-5 space-y-2 text-[15px] sm:text-base text-slate-900 leading-relaxed">
                    {aiMatrix.strengths.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/60 border border-amber-200 space-y-2.5">
                  <h3 className="text-base font-extrabold text-amber-950">
                    W — Kelemahan Prioritas (Weaknesses)
                  </h3>
                  <ul className="list-disc pl-5 space-y-2 text-[15px] sm:text-base text-slate-900 leading-relaxed">
                    {aiMatrix.weaknesses.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-4 sm:p-5 rounded-2xl bg-sky-50/60 border border-sky-200 space-y-2.5">
                  <h3 className="text-base font-extrabold text-sky-950">
                    O — Peluang Eksternal (Opportunities)
                  </h3>
                  <ul className="list-disc pl-5 space-y-2 text-[15px] sm:text-base text-slate-900 leading-relaxed">
                    {aiMatrix.opportunities.map((o, i) => (
                      <li key={i}>{o}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-4 sm:p-5 rounded-2xl bg-rose-50/60 border border-rose-200 space-y-2.5">
                  <h3 className="text-base font-extrabold text-rose-950">
                    T — Ancaman dan Tantangan (Threats)
                  </h3>
                  <ul className="list-disc pl-5 space-y-2 text-[15px] sm:text-base text-slate-900 leading-relaxed">
                    {aiMatrix.threats.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* STRATEGI SO / WO / ST / WT */}
              <div className="pt-2 space-y-3.5">
                <h3 className="text-base font-extrabold text-slate-900 inline-flex items-center gap-2">
                  <Compass className="w-5 h-5 text-[#023246]" />
                  <span>Rekomendasi Strategi Tindak Lanjut (SO, WO, ST, WT)</span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <span className="text-base font-extrabold text-emerald-950 block">
                      Strategi SO (Kekuatan + Peluang)
                    </span>
                    <ul className="list-disc pl-5 space-y-2 text-[15px] sm:text-base text-slate-800 leading-relaxed">
                      {aiMatrix.strategies.so.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <span className="text-base font-extrabold text-sky-950 block">
                      Strategi WO (Benahi Kelemahan + Peluang)
                    </span>
                    <ul className="list-disc pl-5 space-y-2 text-[15px] sm:text-base text-slate-800 leading-relaxed">
                      {aiMatrix.strategies.wo.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <span className="text-base font-extrabold text-amber-950 block">
                      Strategi ST (Kekuatan + Redam Ancaman)
                    </span>
                    <ul className="list-disc pl-5 space-y-2 text-[15px] sm:text-base text-slate-800 leading-relaxed">
                      {aiMatrix.strategies.st.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <span className="text-base font-extrabold text-rose-950 block">
                      Strategi WT (Mitigasi Kelemahan + Ancaman)
                    </span>
                    <ul className="list-disc pl-5 space-y-2 text-[15px] sm:text-base text-slate-800 leading-relaxed">
                      {aiMatrix.strategies.wt.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </section>
          ) : (
            <section className="bg-white rounded-2xl p-4 sm:p-6 border border-dashed border-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Layers className="w-5 h-5 text-[#0D5C46] shrink-0 mt-1" />
                <div className="space-y-1">
                  <h2 className="text-base font-black text-slate-900">
                    Matriks Strategi SWOT Sekolah Belum Disusun
                  </h2>
                  <p className="text-[15px] text-slate-700 leading-relaxed">
                    {canGenerateAi
                      ? 'Tekan tombol Susun Matriks AI untuk merangkum seluruh masukan guru menjadi Strategi SO, WO, ST, dan WT.'
                      : 'Admin atau Kepala Sekolah belum menerbitkan sintesis Matriks Strategi SWOT untuk siklus ini.'}
                  </p>
                </div>
              </div>
              {canGenerateAi && (
                <button
                  type="button"
                  disabled={isSynthesizingAi || stats.totalResponses === 0}
                  onClick={onSynthesizeAi}
                  className="min-h-12 px-5 rounded-xl bg-[#0D5C46] hover:bg-[#094333] disabled:opacity-50 text-white text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Susun Matriks AI</span>
                </button>
              )}
            </section>
          )}

          {/* DAFTAR MASUKAN GURU */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-base sm:text-lg font-black text-slate-900">
                {responsesRestricted
                  ? 'Kerahasiaan Jawaban Responden Dijaga'
                  : `Rincian Masukan Dewan Guru (${filteredResponses.length})`}
              </h2>

              {!responsesRestricted && (
                <div className="flex flex-wrap items-center gap-2">
                  {(['ALL', 'SMP', 'SMA', 'UMUM'] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => setUnitFilter(unit)}
                      className={`min-h-11 px-3.5 rounded-xl text-sm font-bold cursor-pointer ${
                        unitFilter === unit
                          ? 'bg-[#023246] text-white'
                          : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                      }`}
                    >
                      {unit === 'ALL' ? 'Semua Unit' : unit === 'UMUM' ? 'Lintas Unit' : unit}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {responsesRestricted ? (
              <div className="p-5 text-center text-[15px] text-slate-700 bg-slate-50 rounded-2xl border border-slate-200 leading-relaxed">
                Demi melindungi kerahasiaan masukan rekan guru, daftar jawaban per individu hanya
                dapat dibuka oleh Admin dan Kepala Sekolah. Anda dapat melihat skor agregasi,
                posisi kuadran, serta matriks strategi sekolah di atas.
              </div>
            ) : filteredResponses.length === 0 ? (
              <div className="p-8 text-center text-[15px] text-slate-700 space-y-2">
                <ShieldAlert className="w-7 h-7 text-slate-500 mx-auto" />
                <p>Belum ada jawaban responden pada filter unit ini.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredResponses.map((resp) => (
                  <article
                    key={resp.id}
                    className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-3 py-1 rounded-lg text-sm font-bold inline-flex items-center gap-1.5 ${
                            resp.isAnonymous
                              ? 'bg-slate-200 text-slate-900'
                              : 'bg-teal-100 text-teal-950'
                          }`}
                        >
                          {resp.isAnonymous ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <UserCheck className="w-4 h-4" />
                          )}
                          <span>{resp.respondentName}</span>
                        </span>
                        <span className="px-2.5 py-1 rounded-md bg-white border border-slate-300 text-[13px] font-bold text-slate-800">
                          {resp.respondentUnit === 'UMUM' ? 'Lintas Unit' : resp.respondentUnit}
                        </span>
                      </div>

                      <span className="text-[13px] sm:text-sm text-slate-700 font-medium">
                        {formatMeetingDateTimeWib(resp.createdAt)}
                      </span>
                    </div>

                    {resp.topicTags.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {resp.topicTags.map((tag) => (
                          <span
                            key={tag}
                            className="px-2.5 py-1 rounded-md bg-white border border-slate-300 text-[13px] font-semibold text-slate-800"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {resp.strengths && (
                        <div className="p-3.5 rounded-xl bg-white border border-slate-200 border-l-4 border-l-emerald-600 space-y-1">
                          <strong className="text-emerald-950 block text-sm">
                            S — Kekuatan:
                          </strong>
                          <p className="text-[15px] text-slate-900 leading-relaxed">
                            {resp.strengths}
                          </p>
                        </div>
                      )}
                      {resp.weaknesses && (
                        <div className="p-3.5 rounded-xl bg-white border border-slate-200 border-l-4 border-l-amber-500 space-y-1">
                          <strong className="text-amber-950 block text-sm">
                            W — Kelemahan:
                          </strong>
                          <p className="text-[15px] text-slate-900 leading-relaxed">
                            {resp.weaknesses}
                          </p>
                        </div>
                      )}
                      {resp.opportunities && (
                        <div className="p-3.5 rounded-xl bg-white border border-slate-200 border-l-4 border-l-sky-600 space-y-1">
                          <strong className="text-sky-950 block text-sm">
                            O — Peluang:
                          </strong>
                          <p className="text-[15px] text-slate-900 leading-relaxed">
                            {resp.opportunities}
                          </p>
                        </div>
                      )}
                      {resp.threats && (
                        <div className="p-3.5 rounded-xl bg-white border border-slate-200 border-l-4 border-l-rose-600 space-y-1">
                          <strong className="text-rose-950 block text-sm">
                            T — Ancaman:
                          </strong>
                          <p className="text-[15px] text-slate-900 leading-relaxed">
                            {resp.threats}
                          </p>
                        </div>
                      )}
                    </div>

                    {resp.suggestion && (
                      <div className="text-[15px] text-slate-800 bg-white p-3.5 rounded-xl border border-slate-200 leading-relaxed">
                        <strong>Saran:</strong> {resp.suggestion}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};
