// api/_shared/swot-analytics-core.ts
// Pure, deterministic SWOT quantitative calculation engine (IFAS, EFAS, normalized weights = 1.00,
// Cartesian X = S - W, Y = O - T, and NaN/zero-division safety guards).
// Shared cleanly by Serverless Proxy (api/_shared/) and Frontend / PDF Print (src/utils/).

export type SwotCoreFactorGroup = 'STRENGTH' | 'WEAKNESS' | 'OPPORTUNITY' | 'THREAT';
export type SwotCoreCartesianQuadrant = 'I' | 'II' | 'III' | 'IV' | 'NEUTRAL';
export type SwotCoreUnit = 'SMP' | 'SMA' | 'UMUM';

export interface SwotCoreRatings {
  management?: number;
  facilities?: number;
  curriculum?: number;
  workClimate?: number;
}

export interface SwotCoreResponseInput {
  isAnonymous: boolean;
  respondentUnit: SwotCoreUnit;
  topicTags?: string[];
  ratings?: SwotCoreRatings;
  strengths?: string;
  weaknesses?: string;
  opportunities?: string;
  threats?: string;
}

export interface SwotCoreWeightedFactor {
  id: string;
  group: SwotCoreFactorGroup;
  label: string;
  weight: number;
  rating: number;
  weightedScore: number;
  mentionCount: number;
}

export interface SwotCoreIfasEfasSummary {
  ifasFactors: SwotCoreWeightedFactor[];
  efasFactors: SwotCoreWeightedFactor[];
  internalWeightTotal: number;
  externalWeightTotal: number;
  strengthScore: number;
  weaknessScore: number;
  opportunityScore: number;
  threatScore: number;
  totalIfasScore: number;
  totalEfasScore: number;
  xAxis: number;
  yAxis: number;
  quadrant: SwotCoreCartesianQuadrant;
  quadrantLabel: string;
  quadrantStrategyFocus: string;
}

export interface SwotCoreAggregateStats {
  totalResponses: number;
  anonymousCount: number;
  namedCount: number;
  unitBreakdown: Record<SwotCoreUnit, number>;
  ratingAverages: {
    management: number;
    facilities: number;
    curriculum: number;
    workClimate: number;
    overall: number;
  };
  topTopics: Array<{ topic: string; count: number }>;
  ifasEfas: SwotCoreIfasEfasSummary;
}

export interface RawSwotFactorSeed {
  id: string;
  group: SwotCoreFactorGroup;
  label: string;
  rawWeight: number;
  rating: number;
  mentionCount: number;
}

const OPPORTUNITY_TOPIC_TAGS = new Set([
  'Teknologi & Smart Absensi',
  'Pengembangan Kompetensi Guru',
  'Hubungan Orang Tua & Masyarakat',
]);

const THREAT_TOPIC_TAGS = new Set([
  'Kedisiplinan Siswa',
  'Administrasi & Beban Kerja',
]);

export function safeFinite(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function round2(val: number): number {
  const clean = safeFinite(val, 0);
  return Math.round(clean * 100) / 100;
}

function round4(val: number): number {
  const clean = safeFinite(val, 0);
  return Math.round(clean * 10000) / 10000;
}

function clampRating(val: number): number {
  const clean = safeFinite(val, 3);
  return round2(Math.min(5, Math.max(1, clean)));
}

/**
 * Normalizes a group of factors (e.g. Internal S+W or External O+T) so their weights sum strictly to 1.00.
 */
export function normalizeSwotGroupFactors(seeds: RawSwotFactorSeed[]): {
  factors: SwotCoreWeightedFactor[];
  weightTotal: number;
} {
  const valid = seeds.filter(
    (item) => Number.isFinite(item.rawWeight) && item.rawWeight > 0 && Number.isFinite(item.rating)
  );
  if (valid.length === 0) {
    return { factors: [], weightTotal: 0 };
  }

  const rawSum = valid.reduce((acc, item) => acc + item.rawWeight, 0);
  if (!Number.isFinite(rawSum) || rawSum <= 0) {
    return { factors: [], weightTotal: 0 };
  }

  const normalizedWeights = valid.map((item) => round4(item.rawWeight / rawSum));
  const currentSum = round4(normalizedWeights.reduce((acc, w) => acc + w, 0));
  const diff = round4(1 - currentSum);
  if (diff !== 0) {
    let maxIdx = 0;
    for (let i = 1; i < normalizedWeights.length; i += 1) {
      if (normalizedWeights[i] > normalizedWeights[maxIdx]) {
        maxIdx = i;
      }
    }
    normalizedWeights[maxIdx] = Math.max(0, round4(normalizedWeights[maxIdx] + diff));
  }

  const factors: SwotCoreWeightedFactor[] = valid.map((item, idx) => {
    const weight = normalizedWeights[idx];
    const rating = clampRating(item.rating);
    const weightedScore = round4(weight * rating);
    return {
      id: item.id,
      group: item.group,
      label: item.label,
      weight,
      rating,
      weightedScore,
      mentionCount: Math.max(0, Math.round(safeFinite(item.mentionCount, 0))),
    };
  });

  const weightTotal = round2(factors.reduce((acc, f) => acc + f.weight, 0));
  return { factors, weightTotal };
}

/**
 * Resolves Cartesian quadrant (I SO, II WO, III WT, IV ST) strictly from net scores X = S - W, Y = O - T.
 */
export function resolveSwotCartesianQuadrant(
  xRaw: number,
  yRaw: number,
  hasSignal: boolean
): {
  xAxis: number;
  yAxis: number;
  quadrant: SwotCoreCartesianQuadrant;
  quadrantLabel: string;
  quadrantStrategyFocus: string;
} {
  const xAxis = round2(xRaw);
  const yAxis = round2(yRaw);

  if (!hasSignal) {
    return {
      xAxis: 0,
      yAxis: 0,
      quadrant: 'NEUTRAL',
      quadrantLabel: 'Belum Cukup Data',
      quadrantStrategyFocus: 'Kumpulkan masukan guru untuk memetakan posisi strategi sekolah.',
    };
  }

  if (xAxis >= 0 && yAxis >= 0) {
    return {
      xAxis,
      yAxis,
      quadrant: 'I',
      quadrantLabel: 'Kuadran I — Agresif / Ekspansi (SO)',
      quadrantStrategyFocus:
        'Sekolah memiliki kekuatan internal dan peluang eksternal besar. Prioritaskan inovasi dan pengembangan program unggulan.',
    };
  }
  if (xAxis < 0 && yAxis >= 0) {
    return {
      xAxis,
      yAxis,
      quadrant: 'II',
      quadrantLabel: 'Kuadran II — Pembenahan / Turn-around (WO)',
      quadrantStrategyFocus:
        'Peluang eksternal besar, namun kendala internal perlu dibenahi terlebih dahulu agar peluang bisa ditangkap optimal.',
    };
  }
  if (xAxis < 0 && yAxis < 0) {
    return {
      xAxis,
      yAxis,
      quadrant: 'III',
      quadrantLabel: 'Kuadran III — Defensif / Mitigasi Risiko (WT)',
      quadrantStrategyFocus:
        'Kendala internal dan tantangan eksternal sama-sama menekan. Fokus pada perbaikan mendesak, penyederhanaan proses, dan perlindungan KBM.',
    };
  }

  return {
    xAxis,
    yAxis,
    quadrant: 'IV',
    quadrantLabel: 'Kuadran IV — Diversifikasi (ST)',
    quadrantStrategyFocus:
      'Kekuatan internal sekolah solid untuk menghadapi tantangan luar. Manfaatkan keunggulan tim guru untuk meredam risiko eksternal.',
  };
}

/**
 * Computes IFAS/EFAS scores from explicitly supplied factor seeds (useful for deterministic matrix checks).
 */
export function computeSwotFromFactorSeeds(params: {
  ifasSeeds: RawSwotFactorSeed[];
  efasSeeds: RawSwotFactorSeed[];
}): SwotCoreIfasEfasSummary {
  const internal = normalizeSwotGroupFactors(params.ifasSeeds);
  const external = normalizeSwotGroupFactors(params.efasSeeds);

  const sumGroup = (list: SwotCoreWeightedFactor[], group: SwotCoreFactorGroup) =>
    round2(list.filter((f) => f.group === group).reduce((acc, f) => acc + f.weightedScore, 0));

  const strengthScore = sumGroup(internal.factors, 'STRENGTH');
  const weaknessScore = sumGroup(internal.factors, 'WEAKNESS');
  const opportunityScore = sumGroup(external.factors, 'OPPORTUNITY');
  const threatScore = sumGroup(external.factors, 'THREAT');

  const totalIfasScore = round2(strengthScore + weaknessScore);
  const totalEfasScore = round2(opportunityScore + threatScore);
  const hasSignal = internal.factors.length > 0 || external.factors.length > 0;
  const quad = resolveSwotCartesianQuadrant(
    strengthScore - weaknessScore,
    opportunityScore - threatScore,
    hasSignal
  );

  return {
    ifasFactors: internal.factors,
    efasFactors: external.factors,
    internalWeightTotal: internal.weightTotal,
    externalWeightTotal: external.weightTotal,
    strengthScore,
    weaknessScore,
    opportunityScore,
    threatScore,
    totalIfasScore,
    totalEfasScore,
    ...quad,
  };
}

/**
 * Computes IFAS, EFAS, normalized weights (1.00 each), and Cartesian coordinates directly from teacher responses.
 * Backward compatible with older responses that may omit numeric ratings or one or more text quadrants.
 */
export function computeSwotIfasEfasMetrics(
  responses: SwotCoreResponseInput[]
): SwotCoreIfasEfasSummary {
  if (!Array.isArray(responses) || responses.length === 0) {
    return computeSwotFromFactorSeeds({ ifasSeeds: [], efasSeeds: [] });
  }

  const total = responses.length;
  const dims: Array<{ key: keyof SwotCoreRatings; label: string }> = [
    { key: 'curriculum', label: 'Kualitas KBM & Perangkat Kurikulum' },
    { key: 'facilities', label: 'Sarana Prasarana & Fasilitas Belajar' },
    { key: 'management', label: 'Manajemen & Komunikasi Sekolah' },
    { key: 'workClimate', label: 'Iklim Kerja & Kebersamaan Guru' },
  ];

  let sMentions = 0;
  let wMentions = 0;
  let oMentions = 0;
  let tMentions = 0;
  let oppTagMentions = 0;
  let threatTagMentions = 0;

  const dimSums: Record<keyof SwotCoreRatings, number> = {
    curriculum: 0,
    facilities: 0,
    management: 0,
    workClimate: 0,
  };
  const dimCounts: Record<keyof SwotCoreRatings, number> = {
    curriculum: 0,
    facilities: 0,
    management: 0,
    workClimate: 0,
  };

  for (const r of responses) {
    if (String(r.strengths || '').trim().length >= 3) sMentions += 1;
    if (String(r.weaknesses || '').trim().length >= 3) wMentions += 1;
    if (String(r.opportunities || '').trim().length >= 3) oMentions += 1;
    if (String(r.threats || '').trim().length >= 3) tMentions += 1;

    for (const tag of r.topicTags || []) {
      if (OPPORTUNITY_TOPIC_TAGS.has(tag)) oppTagMentions += 1;
      if (THREAT_TOPIC_TAGS.has(tag)) threatTagMentions += 1;
    }

    for (const d of dims) {
      const val = Number(r.ratings?.[d.key]);
      if (Number.isFinite(val) && val >= 1 && val <= 5) {
        dimSums[d.key] += val;
        dimCounts[d.key] += 1;
      }
    }
  }

  const ifasSeeds: RawSwotFactorSeed[] = [];
  let sDimCount = 0;
  let wDimCount = 0;
  let totalInternalScoreSum = 0;
  let totalInternalScoreCount = 0;

  // Map internal rating dimensions by polarity (>= 3.25 = Strength, < 3.25 = Weakness severity 6 - avg)
  for (const d of dims) {
    const cnt = dimCounts[d.key];
    if (cnt <= 0) continue;
    const avg = dimSums[d.key] / cnt;
    totalInternalScoreSum += dimSums[d.key];
    totalInternalScoreCount += cnt;

    if (avg >= 3.25) {
      sDimCount += 1;
      ifasSeeds.push({
        id: `ifas_s_${d.key}`,
        group: 'STRENGTH',
        label: d.label,
        rawWeight: cnt * (0.7 + avg / 5),
        rating: avg,
        mentionCount: cnt,
      });
    } else {
      wDimCount += 1;
      const severity = clampRating(6 - avg);
      ifasSeeds.push({
        id: `ifas_w_${d.key}`,
        group: 'WEAKNESS',
        label: `Kendala ${d.label}`,
        rawWeight: cnt * (0.7 + severity / 5),
        rating: severity,
        mentionCount: cnt,
      });
    }
  }

  const avgInternalOverall =
    totalInternalScoreCount > 0 ? totalInternalScoreSum / totalInternalScoreCount : 0;

  // Include qualitative teacher S & W evidence cleanly without overwriting dimensional signals
  if (sMentions > 0 && (sDimCount === 0 || sMentions >= Math.ceil(total * 0.4))) {
    const sRatio = sMentions / total;
    const ratingFromDims =
      avgInternalOverall >= 3 ? avgInternalOverall : clampRating(3.2 + 1.3 * sRatio);
    ifasSeeds.push({
      id: 'ifas_s_qualitative',
      group: 'STRENGTH',
      label: 'Aspirasi Kekuatan Internal Dewan Guru',
      rawWeight: sMentions * (sDimCount === 0 ? 1.5 : 0.6),
      rating: ratingFromDims,
      mentionCount: sMentions,
    });
  }

  if (wMentions > 0) {
    const wRatio = wMentions / total;
    // Higher mentions of weaknesses with lower internal ratings yields higher weakness severity
    const baseSeverity =
      avgInternalOverall > 0 ? clampRating(Math.max(1.5, 5.2 - avgInternalOverall + wRatio * 1.4)) : clampRating(2.4 + 2.0 * wRatio);
    const weightFactor = wDimCount > 0 ? 0.55 : avgInternalOverall >= 4 ? 0.35 : 0.95;
    ifasSeeds.push({
      id: 'ifas_w_qualitative',
      group: 'WEAKNESS',
      label: 'Temuan Kendala Internal Lapangan',
      rawWeight: wMentions * weightFactor,
      rating: baseSeverity,
      mentionCount: wMentions,
    });
  }

  // External EFAS factors (Opportunities O vs Threats T)
  const efasSeeds: RawSwotFactorSeed[] = [];
  if (oMentions > 0) {
    const oRatio = oMentions / total;
    const oppSupportBoost = oppTagMentions > 0 ? Math.min(0.6, (oppTagMentions / total) * 0.4) : 0;
    const oppRating = clampRating(3.0 + 1.6 * oRatio + oppSupportBoost);
    efasSeeds.push({
      id: 'efas_o_mentions',
      group: 'OPPORTUNITY',
      label: 'Peluang Pengembangan Program, Teknologi & Kemitraan',
      rawWeight: oMentions + oppTagMentions * 0.35,
      rating: oppRating,
      mentionCount: oMentions,
    });
  } else if (oppTagMentions > 0) {
    efasSeeds.push({
      id: 'efas_o_topics',
      group: 'OPPORTUNITY',
      label: 'Inisiatif Teknologi & Peningkatan Kompetensi Guru',
      rawWeight: oppTagMentions * 0.6,
      rating: 3.5,
      mentionCount: oppTagMentions,
    });
  }

  if (tMentions > 0) {
    const tRatio = tMentions / total;
    const threatBoost = threatTagMentions > 0 ? Math.min(0.6, (threatTagMentions / total) * 0.4) : 0;
    const climateMitigation = avgInternalOverall >= 4 ? -0.4 : avgInternalOverall > 0 && avgInternalOverall < 3 ? 0.4 : 0;
    const threatRating = clampRating(2.8 + 1.6 * tRatio + threatBoost + climateMitigation);
    efasSeeds.push({
      id: 'efas_t_mentions',
      group: 'THREAT',
      label: 'Tantangan & Risiko Eksternal Sekolah',
      rawWeight: tMentions + threatTagMentions * 0.35,
      rating: threatRating,
      mentionCount: tMentions,
    });
  } else if (threatTagMentions > 0) {
    efasSeeds.push({
      id: 'efas_t_topics',
      group: 'THREAT',
      label: 'Tantangan Kedisiplinan & Beban Eksternal',
      rawWeight: threatTagMentions * 0.6,
      rating: 3.1,
      mentionCount: threatTagMentions,
    });
  }

  return computeSwotFromFactorSeeds({ ifasSeeds, efasSeeds });
}

/**
 * Computes complete server/client-aligned aggregate SWOT statistics (ratings, unit counts, topics, IFAS/EFAS).
 */
export function buildSwotAggregateStats(
  responses: SwotCoreResponseInput[]
): SwotCoreAggregateStats {
  const safeList = Array.isArray(responses) ? responses : [];
  const unitBreakdown: Record<SwotCoreUnit, number> = { SMP: 0, SMA: 0, UMUM: 0 };
  const sums = { management: 0, facilities: 0, curriculum: 0, workClimate: 0 };
  const counts = { management: 0, facilities: 0, curriculum: 0, workClimate: 0 };
  const topicCounts = new Map<string, number>();

  let anonymousCount = 0;
  let namedCount = 0;

  for (const r of safeList) {
    if (r.isAnonymous) anonymousCount += 1;
    else namedCount += 1;

    const unit: SwotCoreUnit =
      r.respondentUnit === 'SMP' || r.respondentUnit === 'SMA' ? r.respondentUnit : 'UMUM';
    unitBreakdown[unit] += 1;

    (['management', 'facilities', 'curriculum', 'workClimate'] as const).forEach((dim) => {
      const score = Number(r.ratings?.[dim]);
      if (Number.isFinite(score) && score >= 1 && score <= 5) {
        sums[dim] += score;
        counts[dim] += 1;
      }
    });

    for (const tag of r.topicTags || []) {
      const cleanTag = String(tag || '').trim();
      if (!cleanTag) continue;
      topicCounts.set(cleanTag, (topicCounts.get(cleanTag) || 0) + 1);
    }
  }

  const avg = (sum: number, count: number) =>
    count > 0 && Number.isFinite(sum / count) ? round2(sum / count) : 0;

  const management = avg(sums.management, counts.management);
  const facilities = avg(sums.facilities, counts.facilities);
  const curriculum = avg(sums.curriculum, counts.curriculum);
  const workClimate = avg(sums.workClimate, counts.workClimate);
  const activeDims = [management, facilities, curriculum, workClimate].filter((v) => v > 0);
  const overall =
    activeDims.length > 0
      ? round2(activeDims.reduce((a, b) => a + b, 0) / activeDims.length)
      : 0;

  const topTopics = Array.from(topicCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([topic, count]) => ({ topic, count }));

  const ifasEfas = computeSwotIfasEfasMetrics(safeList);

  return {
    totalResponses: safeList.length,
    anonymousCount,
    namedCount,
    unitBreakdown,
    ratingAverages: {
      management,
      facilities,
      curriculum,
      workClimate,
      overall,
    },
    topTopics,
    ifasEfas,
  };
}
