import { buildAuthenticatedFetchOptions } from '../utils/api-auth.utils';
import { buildSwotAggregateStats } from '../utils/swot-analytics.utils';
import { extractJsonObjectFromAIResponse } from './meeting-minutes-ai.service';
import type {
  SwotAiMatrix,
  SwotCampaignAggregateStats,
  SwotResponseItem,
} from '../types/teacher-swot.types';

const AI_TIMEOUT_MS = 20000;
const MAX_CLUSTER_POINTS_PER_QUADRANT = 8;
const MAX_POINT_CHARS = 160;
const MAX_USER_PROMPT_CHARS = 5800;

export interface SynthesizeSwotResult {
  matrix: SwotAiMatrix;
  source: 'AI_GROQ' | 'LOCAL_DETERMINISTIC';
  fallbackReason?: string;
}

function topUniqueLines(items: string[], limit = 6, maxChars = MAX_POINT_CHARS): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = String(raw || '').trim().replace(/\s+/g, ' ');
    if (clean.length < 4) continue;
    const clipped = clean.length > maxChars ? `${clean.slice(0, maxChars - 3).trim()}...` : clean;
    const key = clipped.toLowerCase().slice(0, 72);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clipped);
    if (out.length >= limit) break;
  }
  return out;
}

function sanitizeStringArray(raw: unknown, fallback: string[]): string[] {
  if (!Array.isArray(raw)) return fallback;
  const cleaned = raw
    .map((item) => String(item || '').trim())
    .filter((item) => item.length >= 4)
    .slice(0, 6);
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * Builds an aggregated summary payload for `/api/ai` (IFAS/EFAS scores, Cartesian coordinates,
 * top themes, and deduplicated S/W/O/T clusters) strictly below 6,000 characters.
 */
export function buildAggregatedSwotAiPrompt(params: {
  campaignTitle: string;
  responses: SwotResponseItem[];
  stats?: SwotCampaignAggregateStats;
}): string {
  const stats = params.stats || buildSwotAggregateStats(params.responses);
  const { ifasEfas, ratingAverages, unitBreakdown, topTopics } = stats;

  const clusterS = topUniqueLines(
    params.responses.map((r) => r.strengths),
    MAX_CLUSTER_POINTS_PER_QUADRANT
  );
  const clusterW = topUniqueLines(
    params.responses.map((r) => r.weaknesses),
    MAX_CLUSTER_POINTS_PER_QUADRANT
  );
  const clusterO = topUniqueLines(
    params.responses.map((r) => r.opportunities),
    MAX_CLUSTER_POINTS_PER_QUADRANT
  );
  const clusterT = topUniqueLines(
    params.responses.map((r) => r.threats),
    MAX_CLUSTER_POINTS_PER_QUADRANT
  );

  const aggregatedSummary = {
    temaSurvei: params.campaignTitle,
    totalResponden: stats.totalResponses,
    komposisiIdentitas: { anonim: stats.anonymousCount, bernama: stats.namedCount },
    sebaranUnit: unitBreakdown,
    rataRataAspek1Sampai5: ratingAverages,
    ifasEfas: {
      skorKekuatan_S: ifasEfas.strengthScore,
      skorKelemahan_W: ifasEfas.weaknessScore,
      skorPeluang_O: ifasEfas.opportunityScore,
      skorAncaman_T: ifasEfas.threatScore,
      sumbuKartesius_X: ifasEfas.xAxis,
      sumbuKartesius_Y: ifasEfas.yAxis,
      posisiKuadran: ifasEfas.quadrantLabel,
      fokusStrategi: ifasEfas.quadrantStrategyFocus,
    },
    topikUtama: topTopics.slice(0, 6),
    klasterMasukanGuru: {
      kekuatan_S: clusterS,
      kelemahan_W: clusterW,
      peluang_O: clusterO,
      ancaman_T: clusterT,
    },
  };

  const rawPrompt = `Analisis hasil survei SWOT guru berikut berdasarkan agregasi kuantitatif IFAS/EFAS, posisi Kuadran Kartesius, dan klaster masukan utama guru:

DATA AGREGASI SWOT:
${JSON.stringify(aggregatedSummary)}

Kembalikan HANYA JSON murni valid (tanpa markdown fence dan tanpa teks pengantar) dengan struktur persis:
{
  "executiveInsight": "2-3 kalimat ringkasan strategis bahasa Indonesia baku sesuai posisi kuadran sekolah.",
  "topThemes": ["Maksimal 4 tema terkuat yang paling sering disorot guru"],
  "strengths": ["3-5 poin kekuatan utama sekolah hasil sintesis"],
  "weaknesses": ["3-5 poin kelemahan/kendala prioritas yang perlu diperbaiki"],
  "opportunities": ["3-5 poin peluang pengembangan sekolah"],
  "threats": ["3-5 poin tantangan/risiko eksternal"],
  "strategies": {
    "so": ["2-3 strategi SO (Maksimalkan Kekuatan + Peluang)"],
    "wo": ["2-3 strategi WO (Perbaiki Kelemahan + Manfaatkan Peluang)"],
    "st": ["2-3 strategi ST (Gunakan Kekuatan + Redam Ancaman)"],
    "wt": ["2-3 strategi WT (Mitigasi Kelemahan + Hindari Ancaman)"]
  }
}`;

  return rawPrompt.slice(0, MAX_USER_PROMPT_CHARS);
}

/**
 * Synthesizes aggregated teacher SWOT responses locally without AI network dependency.
 */
export function buildDeterministicSwotMatrix(
  campaignTitle: string,
  responses: SwotResponseItem[],
  providedStats?: SwotCampaignAggregateStats
): SwotAiMatrix {
  const stats = providedStats || buildSwotAggregateStats(responses);
  const strengths = topUniqueLines(responses.map((r) => r.strengths), 6, 220);
  const weaknesses = topUniqueLines(responses.map((r) => r.weaknesses), 6, 220);
  const opportunities = topUniqueLines(responses.map((r) => r.opportunities), 6, 220);
  const threats = topUniqueLines(responses.map((r) => r.threats), 6, 220);

  const topThemes = stats.topTopics.slice(0, 4).map((t) => t.topic);

  const sList = strengths.length > 0 ? strengths : ['Kekompakan dewan guru dan budaya kerja positif'];
  const wList =
    weaknesses.length > 0
      ? weaknesses
      : ['Perlu optimalisasi sarana pembelajaran dan efisiensi koordinasi'];
  const oList =
    opportunities.length > 0
      ? opportunities
      : ['Pemanfaatan teknologi pembelajaran serta kolaborasi orang tua'];
  const tList =
    threats.length > 0 ? threats : ['Dinamika fokus belajar siswa di luar jam sekolah'];

  const themeHint = topThemes.length > 0 ? topThemes.join(', ') : 'mutu KBM dan tata kelola sekolah';
  const quadrantNote =
    stats.ifasEfas.quadrant !== 'NEUTRAL'
      ? ` Posisi sekolah berada pada ${stats.ifasEfas.quadrantLabel} (X = ${stats.ifasEfas.xAxis}, Y = ${stats.ifasEfas.yAxis}).`
      : '';

  return {
    executiveInsight: `Berdasarkan ${stats.totalResponses || responses.length} masukan guru pada "${campaignTitle}", fokus utama tertuju pada aspek ${themeHint}.${quadrantNote} Penguatan keunggulan internal serta pembenahan kendala teknis menjadi kunci peningkatan mutu sekolah.`,
    topThemes,
    strengths: sList,
    weaknesses: wList,
    opportunities: oList,
    threats: tList,
    strategies: {
      so: [
        `Mengoptimalkan kekuatan internal (${sList[0].slice(0, 75)}) untuk menangkap peluang pengembangan sekolah.`,
        'Mendorong kolaborasi rutin antarguru dalam pelatihan dan inovasi pembelajaran berbasis digital.',
      ],
      wo: [
        `Membenahi kendala prioritas (${wList[0].slice(0, 75)}) melalui dukungan teknologi dan program peningkatan kompetensi.`,
        'Menyederhanakan alur administrasi serta menjadwalkan pemeliharaan sarana prasarana secara berkala.',
      ],
      st: [
        'Memperkuat komunikasi wali kelas dan pimpinan untuk meredam tantangan eksternal kedisiplinan siswa.',
        'Menjaga konsistensi budaya sekolah yang positif sebagai benteng menghadapi gangguan fokus belajar.',
      ],
      wt: [
        'Menetapkan skala prioritas perbaikan fasilitas mendesak sebelum pelaksanaan asesmen atau program besar sekolah.',
        'Mengadakan evaluasi berkala dengan guru untuk mencegah kelelahan kerja dan penumpukan kendala teknis.',
      ],
    },
    source: 'LOCAL_DETERMINISTIC',
    generatedAt: new Date().toISOString(),
  };
}

export class TeacherSwotAIService {
  /**
   * Calls authenticated POST /api/ai using `{ messages, temperature, max_tokens }` contract
   * with aggregated SWOT metrics/clusters (< 6,000 chars) and explicit session token.
   */
  public static async synthesizeCampaign(params: {
    campaignTitle: string;
    responses: SwotResponseItem[];
    stats?: SwotCampaignAggregateStats;
    token?: string;
  }): Promise<SynthesizeSwotResult> {
    const computedStats = params.stats || buildSwotAggregateStats(params.responses);
    const localMatrix = buildDeterministicSwotMatrix(
      params.campaignTitle,
      params.responses,
      computedStats
    );

    if (params.responses.length === 0 && computedStats.totalResponses === 0) {
      return {
        matrix: { ...localMatrix, fallbackReason: 'EMPTY_RESPONSES' },
        source: 'LOCAL_DETERMINISTIC',
        fallbackReason: 'EMPTY_RESPONSES',
      };
    }

    if (typeof window === 'undefined' || typeof fetch !== 'function') {
      return {
        matrix: { ...localMatrix, fallbackReason: 'NO_FETCH_RUNTIME' },
        source: 'LOCAL_DETERMINISTIC',
        fallbackReason: 'NO_FETCH_RUNTIME',
      };
    }

    const userPrompt = buildAggregatedSwotAiPrompt({
      campaignTitle: params.campaignTitle,
      responses: params.responses,
      stats: computedStats,
    });

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);

    try {
      const payload = {
        messages: [
          {
            role: 'system' as const,
            content:
              'Anda adalah Konsultan Manajemen Pendidikan & Kepala Perencana Sekolah di Indonesia. Balas HANYA JSON murni yang valid dalam bahasa Indonesia baku tanpa markdown fence maupun teks tambahan.',
          },
          {
            role: 'user' as const,
            content: userPrompt,
          },
        ],
        temperature: 0.4,
        max_tokens: 1400,
      };

      const fetchOptions = buildAuthenticatedFetchOptions('POST', payload, params.token);
      fetchOptions.signal = controller.signal;

      const resp = await fetch('/api/ai', fetchOptions);
      if (!resp.ok) {
        const reason =
          resp.status === 401 || resp.status === 403
            ? 'UNAUTHENTICATED'
            : resp.status === 429
              ? 'RATE_LIMITED'
              : resp.status === 503
                ? 'API_UNAVAILABLE'
                : `HTTP_${resp.status}`;
        return {
          matrix: { ...localMatrix, fallbackReason: reason },
          source: 'LOCAL_DETERMINISTIC',
          fallbackReason: reason,
        };
      }

      const json = await resp.json().catch(() => null);
      const rawText = String(json?.text || json?.content || json?.result || '').trim();
      const parsed = extractJsonObjectFromAIResponse(rawText);
      if (!parsed) {
        return {
          matrix: { ...localMatrix, fallbackReason: 'INVALID_AI_JSON' },
          source: 'LOCAL_DETERMINISTIC',
          fallbackReason: 'INVALID_AI_JSON',
        };
      }

      const strategiesRaw =
        parsed.strategies && typeof parsed.strategies === 'object' ? parsed.strategies : {};

      const aiMatrix: SwotAiMatrix = {
        executiveInsight:
          typeof parsed.executiveInsight === 'string' && parsed.executiveInsight.trim().length > 10
            ? parsed.executiveInsight.trim()
            : localMatrix.executiveInsight,
        topThemes: sanitizeStringArray(parsed.topThemes, localMatrix.topThemes),
        strengths: sanitizeStringArray(parsed.strengths, localMatrix.strengths),
        weaknesses: sanitizeStringArray(parsed.weaknesses, localMatrix.weaknesses),
        opportunities: sanitizeStringArray(parsed.opportunities, localMatrix.opportunities),
        threats: sanitizeStringArray(parsed.threats, localMatrix.threats),
        strategies: {
          so: sanitizeStringArray(strategiesRaw.so, localMatrix.strategies.so),
          wo: sanitizeStringArray(strategiesRaw.wo, localMatrix.strategies.wo),
          st: sanitizeStringArray(strategiesRaw.st, localMatrix.strategies.st),
          wt: sanitizeStringArray(strategiesRaw.wt, localMatrix.strategies.wt),
        },
        source: 'AI_GROQ',
        generatedAt: new Date().toISOString(),
      };

      return {
        matrix: aiMatrix,
        source: 'AI_GROQ',
      };
    } catch (err: any) {
      const reason = err?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_ERROR';
      return {
        matrix: { ...localMatrix, fallbackReason: reason },
        source: 'LOCAL_DETERMINISTIC',
        fallbackReason: reason,
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
