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
  SwotRespondentUnit,
} from '../../../types/teacher-swot.types';
import { SWOT_RATING_DIMENSIONS } from '../../../types/teacher-swot.types';
import { formatMeetingDateTimeWib, formatMeetingDateWib } from '../../../utils/meeting-minutes-draft.utils';

export interface TeacherSwotResultsViewProps {
  detail: SwotCampaignDetailPayload;
  isSynthesizingAi: boolean;
  onSynthesizeAi: () => void;
  onPrintA4: () => void;
  onBack: () => void;
}

export const TeacherSwotResultsView: React.FC<TeacherSwotResultsViewProps> = ({
  detail,
  isSynthesizingAi,
  onSynthesizeAi,
  onPrintA4,
  onBack,
}) => {
  const [unitFilter, setUnitFilter] = useState<'ALL' | SwotRespondentUnit>('ALL');
  const { campaign, stats, responses, aiMatrix } = detail;

  const filteredResponses = useMemo(() => {
    if (unitFilter === 'ALL') return responses;
    return responses.filter((r) => r.respondentUnit === unitFilter);
  }, [responses, unitFilter]);

  const participationPct =
    campaign.targetTeacherCount > 0
      ? Math.min(100, Math.round((stats.totalResponses / campaign.targetTeacherCount) * 100))
      : 0;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-slate-50 h-dvh md:static md:inset-auto md:z-auto md:h-auto md:bg-transparent">
      {/* 1. STICKY HEADER */}
      <header className="h-14 sm:h-16 px-4 sm:px-6 bg-white/95 backdrop-blur-md border-b border-slate-200 flex items-center justify-between gap-2 shrink-0 sticky top-0 z-20 pt-[env(safe-area-inset-top)] md:rounded-2xl md:mb-5 md:border">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Kembali ke Daftar Survei"
            className="min-h-11 min-w-11 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Daftar</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-lg font-black text-slate-900 truncate">
              Rekap &amp; Matriks SWOT Sekolah
            </h1>
            <p className="text-[11px] text-slate-500 truncate">{campaign.title}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isSynthesizingAi || responses.length === 0}
            onClick={onSynthesizeAi}
            className="min-h-11 px-3.5 rounded-xl bg-[#0D5C46] hover:bg-[#094333] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className={`w-4 h-4 ${isSynthesizingAi ? 'animate-spin' : ''}`} />
            <span>{isSynthesizingAi ? 'Menyusun...' : aiMatrix ? 'Perbarui AI' : 'Susun Matriks AI'}</span>
          </button>

          <button
            type="button"
            onClick={onPrintA4}
            className="min-h-11 min-w-11 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span className="hidden sm:inline">PDF A4</span>
          </button>
        </div>
      </header>

      {/* 2. SCROLLABLE BODY */}
      <main className="flex-1 overflow-y-auto px-4 py-4 md:px-0 md:py-0">
        <div className="w-full max-w-7xl mx-auto space-y-5 pb-10">
          {/* RINGKASAN PARTISIPASI & SKOR */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-slate-700 inline-flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-[#0D5C46]" />
                  <span>Partisipasi Dewan Guru</span>
                </span>
                <span className="text-xs font-bold text-slate-500">
                  {formatMeetingDateWib(campaign.startDate)}
                </span>
              </div>

              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black text-slate-900">{stats.totalResponses}</span>
                <span className="text-xs sm:text-sm text-slate-500 font-semibold">
                  Responden masuk
                  {campaign.targetTeacherCount > 0
                    ? ` (dari ${campaign.targetTeacherCount} guru • ${participationPct}%)`
                    : ''}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[11px] text-slate-500 block">Anonim</span>
                  <span className="text-base font-black text-slate-900">{stats.anonymousCount}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[11px] text-slate-500 block">Dengan Nama</span>
                  <span className="text-base font-black text-slate-900">{stats.namedCount}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200">
                  <span className="text-[11px] text-teal-800 block">Skor Rata-rata</span>
                  <span className="text-base font-black text-teal-950">
                    {stats.ratingAverages.overall > 0
                      ? `${stats.ratingAverages.overall.toFixed(1)}/5`
                      : '-'}
                  </span>
                </div>
              </div>

              {stats.topTopics.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-1.5">
                  <span className="text-[11px] font-bold text-slate-600 block">
                    Topik Terbanyak Disorot:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {stats.topTopics.map((item) => (
                      <span
                        key={item.topic}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-[11px] font-bold"
                      >
                        {item.topic} ({item.count})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-slate-700 inline-flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-[#023246]" />
                  <span>Indeks Penilaian Sekolah per Aspek</span>
                </span>
                <span className="text-[11px] font-semibold text-slate-500">
                  SMP: {stats.unitBreakdown.SMP} | SMA: {stats.unitBreakdown.SMA} | Lintas:{' '}
                  {stats.unitBreakdown.UMUM}
                </span>
              </div>

              <div className="space-y-3">
                {SWOT_RATING_DIMENSIONS.map((dim) => {
                  const score = stats.ratingAverages[dim.key] || 0;
                  const pct = Math.round((score / 5) * 100);
                  return (
                    <div key={dim.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs sm:text-sm">
                        <span className="font-bold text-slate-800">{dim.label}</span>
                        <span className="font-black text-slate-900">
                          {score > 0 ? `${score.toFixed(2)} / 5.00` : 'Belum dinilai'}
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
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

          {/* MATRIKS SWOT & STRATEGI SO / WO / ST / WT */}
          {aiMatrix ? (
            <section className="bg-white rounded-2xl p-4 sm:p-6 border-2 border-teal-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2 text-teal-900">
                  <Sparkles className="w-4 h-4 text-[#0D5C46]" />
                  <h2 className="text-sm sm:text-base font-black">
                    Sintesis Matriks SWOT &amp; Rekomendasi Strategi Sekolah
                  </h2>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-teal-50 text-teal-900 border border-teal-200 text-[11px] font-bold">
                  {aiMatrix.source === 'AI_GROQ' ? 'Analisis AI Groq' : 'Penyusun Lokal Otomatis'} •{' '}
                  {formatMeetingDateTimeWib(aiMatrix.generatedAt)}
                </span>
              </div>

              {aiMatrix.fallbackReason && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Peladen AI sedang sibuk/luring ({aiMatrix.fallbackReason}), sehingga sintesis
                    ini disusun otomatis secara lokal dari masukan guru.
                  </span>
                </div>
              )}

              <p className="text-xs sm:text-sm text-slate-800 bg-slate-50 p-3.5 rounded-xl border border-slate-200 leading-relaxed font-medium">
                {aiMatrix.executiveInsight}
              </p>

              {/* 4 KUADRAN RINGKASAN */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-2">
                  <h3 className="text-xs font-black uppercase tracking-wider text-emerald-950">
                    S — Kekuatan Utama (Strengths)
                  </h3>
                  <ul className="list-disc pl-4 space-y-1 text-xs sm:text-sm text-slate-800">
                    {aiMatrix.strengths.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200 space-y-2">
                  <h3 className="text-xs font-black uppercase tracking-wider text-amber-950">
                    W — Kelemahan Prioritas (Weaknesses)
                  </h3>
                  <ul className="list-disc pl-4 space-y-1 text-xs sm:text-sm text-slate-800">
                    {aiMatrix.weaknesses.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-4 rounded-2xl bg-sky-50/60 border border-sky-200 space-y-2">
                  <h3 className="text-xs font-black uppercase tracking-wider text-sky-950">
                    O — Peluang Eksternal (Opportunities)
                  </h3>
                  <ul className="list-disc pl-4 space-y-1 text-xs sm:text-sm text-slate-800">
                    {aiMatrix.opportunities.map((o, i) => (
                      <li key={i}>{o}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-4 rounded-2xl bg-rose-50/60 border border-rose-200 space-y-2">
                  <h3 className="text-xs font-black uppercase tracking-wider text-rose-950">
                    T — Ancaman / Tantangan (Threats)
                  </h3>
                  <ul className="list-disc pl-4 space-y-1 text-xs sm:text-sm text-slate-800">
                    {aiMatrix.threats.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* STRATEGI SO / WO / ST / WT */}
              <div className="pt-2 space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 inline-flex items-center gap-1.5">
                  <Compass className="w-4 h-4 text-[#023246]" />
                  <span>Rekomendasi Strategi Tindak Lanjut (SO, WO, ST, WT)</span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                    <span className="text-xs font-black text-emerald-900 block">
                      Strategi SO (Kekuatan + Peluang)
                    </span>
                    <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                      {aiMatrix.strategies.so.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                    <span className="text-xs font-black text-sky-900 block">
                      Strategi WO (Benahi Kelemahan + Peluang)
                    </span>
                    <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                      {aiMatrix.strategies.wo.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                    <span className="text-xs font-black text-amber-900 block">
                      Strategi ST (Kekuatan + Redam Ancaman)
                    </span>
                    <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                      {aiMatrix.strategies.st.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                    <span className="text-xs font-black text-rose-900 block">
                      Strategi WT (Mitigasi Kelemahan + Ancaman)
                    </span>
                    <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                      {aiMatrix.strategies.wt.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </section>
          ) : (
            <section className="bg-white rounded-2xl p-5 border border-dashed border-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Layers className="w-5 h-5 text-[#0D5C46] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-black text-slate-900">
                    Matriks Strategi SWOT Sekolah Belum Disusun
                  </h2>
                  <p className="text-xs text-slate-500">
                    Klik tombol Susun Matriks AI di kanan atas untuk merangkum semua masukan guru
                    menjadi Strategi SO, WO, ST, dan WT.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSynthesizingAi || responses.length === 0}
                onClick={onSynthesizeAi}
                className="min-h-11 px-4 rounded-xl bg-[#0D5C46] hover:bg-[#094333] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <Sparkles className="w-4 h-4" />
                <span>Susun Sekarang</span>
              </button>
            </section>
          )}

          {/* DAFTAR MASUKAN GURU */}
          <section className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-sm sm:text-base font-black text-slate-900">
                Rincian Masukan Dewan Guru ({filteredResponses.length})
              </h2>

              <div className="flex items-center gap-1.5 overflow-x-auto">
                {(['ALL', 'SMP', 'SMA', 'UMUM'] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => setUnitFilter(unit)}
                    className={`min-h-11 px-3 rounded-xl text-xs font-bold cursor-pointer shrink-0 ${
                      unitFilter === unit
                        ? 'bg-[#023246] text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {unit === 'ALL' ? 'Semua Unit' : unit === 'UMUM' ? 'Lintas Unit' : unit}
                  </button>
                ))}
              </div>
            </div>

            {filteredResponses.length === 0 ? (
              <div className="p-8 text-center text-xs sm:text-sm text-slate-500">
                <ShieldAlert className="w-6 h-6 text-slate-400 mx-auto mb-2" />
                <p>Belum ada jawaban responden pada filter ini.</p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {filteredResponses.map((resp) => (
                  <article
                    key={resp.id}
                    className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
                            resp.isAnonymous
                              ? 'bg-slate-200 text-slate-800'
                              : 'bg-teal-100 text-teal-900'
                          }`}
                        >
                          {resp.isAnonymous ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <UserCheck className="w-3.5 h-3.5" />
                          )}
                          <span>{resp.respondentName}</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-bold text-slate-600">
                          {resp.respondentUnit === 'UMUM' ? 'Lintas Unit' : resp.respondentUnit}
                        </span>
                      </div>

                      <span className="text-[11px] text-slate-500">
                        {formatMeetingDateTimeWib(resp.createdAt)}
                      </span>
                    </div>

                    {resp.topicTags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {resp.topicTags.map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-semibold text-slate-700"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs sm:text-sm">
                      {resp.strengths && (
                        <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                          <strong className="text-emerald-900 block text-[11px]">
                            S — Kekuatan:
                          </strong>
                          <span className="text-slate-800">{resp.strengths}</span>
                        </div>
                      )}
                      {resp.weaknesses && (
                        <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200">
                          <strong className="text-amber-900 block text-[11px]">
                            W — Kelemahan:
                          </strong>
                          <span className="text-slate-800">{resp.weaknesses}</span>
                        </div>
                      )}
                      {resp.opportunities && (
                        <div className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-200">
                          <strong className="text-sky-900 block text-[11px]">
                            O — Peluang:
                          </strong>
                          <span className="text-slate-800">{resp.opportunities}</span>
                        </div>
                      )}
                      {resp.threats && (
                        <div className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200">
                          <strong className="text-rose-900 block text-[11px]">
                            T — Ancaman:
                          </strong>
                          <span className="text-slate-800">{resp.threats}</span>
                        </div>
                      )}
                    </div>

                    {resp.suggestion && (
                      <p className="text-xs text-slate-700 bg-white p-2.5 rounded-xl border border-slate-200">
                        <strong>Saran:</strong> {resp.suggestion}
                      </p>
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
