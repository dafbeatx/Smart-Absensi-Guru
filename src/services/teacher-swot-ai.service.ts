import { buildAuthenticatedFetchOptions } from '../utils/api-auth.utils';
import { extractJsonObjectFromAIResponse } from './meeting-minutes-ai.service';
import type { SwotAiMatrix, SwotResponseItem } from '../types/teacher-swot.types';

const AI_TIMEOUT_MS = 20000;
const MAX_RESPONSES_FOR_PROMPT = 35;

export interface SynthesizeSwotResult {
  matrix: SwotAiMatrix;
  source: 'AI_GROQ' | 'LOCAL_DETERMINISTIC';
  fallbackReason?: string;
}

function topUniqueLines(items: string[], limit = 6): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = String(raw || '').trim().replace(/\s+/g, ' ');
    if (clean.length < 4) continue;
    const key = clean.toLowerCase().slice(0, 72);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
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
 * Synthesizes aggregated teacher SWOT responses locally without AI network dependency.
 */
export function buildDeterministicSwotMatrix(
  campaignTitle: string,
  responses: SwotResponseItem[]
): SwotAiMatrix {
  const strengths = topUniqueLines(responses.map((r) => r.strengths), 6);
  const weaknesses = topUniqueLines(responses.map((r) => r.weaknesses), 6);
  const opportunities = topUniqueLines(responses.map((r) => r.opportunities), 6);
  const threats = topUniqueLines(responses.map((r) => r.threats), 6);

  const topicCounter = new Map<string, number>();
  responses.forEach((r) => {
    (r.topicTags || []).forEach((tag) => {
      topicCounter.set(tag, (topicCounter.get(tag) || 0) + 1);
    });
  });
  const topThemes = Array.from(topicCounter.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([topic]) => topic);

  const sList = strengths.length > 0 ? strengths : ['Kekompakan dewan guru dan budaya kerja positif'];
  const wList = weaknesses.length > 0 ? weaknesses : ['Perlu optimalisasi sarana pembelajaran dan efisiensi koordinasi'];
  const oList = opportunities.length > 0 ? opportunities : ['Pemanfaatan teknologi pembelajaran serta kolaborasi orang tua'];
  const tList = threats.length > 0 ? threats : ['Dinamika fokus belajar siswa di luar jam sekolah'];

  const themeHint = topThemes.length > 0 ? topThemes.join(', ') : 'mutu KBM dan tata kelola sekolah';

  return {
    executiveInsight: `Berdasarkan ${responses.length} masukan guru pada "${campaignTitle}", fokus utama tertuju pada aspek ${themeHint}. Penguatan keunggulan internal serta pembenahan kendala teknis menjadi kunci peningkatan kualitas sekolah.`,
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
   * Calls authenticated POST /api/ai to synthesize teacher SWOT inputs into a School SWOT Matrix
   * and actionable SO / WO / ST / WT strategies, with honest local deterministic fallback.
   */
  public static async synthesizeCampaign(params: {
    campaignTitle: string;
    responses: SwotResponseItem[];
  }): Promise<SynthesizeSwotResult> {
    const localMatrix = buildDeterministicSwotMatrix(params.campaignTitle, params.responses);
    if (params.responses.length === 0) {
      return {
        matrix: localMatrix,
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

    const samplePayload = params.responses.slice(0, MAX_RESPONSES_FOR_PROMPT).map((r, idx) => ({
      no: idx + 1,
      unit: r.respondentUnit,
      topics: r.topicTags,
      S: r.strengths.slice(0, 260),
      W: r.weaknesses.slice(0, 260),
      O: r.opportunities.slice(0, 260),
      T: r.threats.slice(0, 260),
    }));

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);

    try {
      const fetchOptions = buildAuthenticatedFetchOptions('POST', {
        type: 'GENERIC',
        prompt: `Anda adalah Konsultan Manajemen Pendidikan & Kepala Perencana Sekolah di Indonesia.
Tugas Anda: Analisis hasil survei SWOT dari ${params.responses.length} guru untuk tema "${params.campaignTitle}".

DATA MASUKAN GURU:
${JSON.stringify(samplePayload)}

Kembalikan HANYA JSON murni valid (tanpa markdown fence dan tanpa teks pengantar) dengan struktur persis:
{
  "executiveInsight": "2-3 kalimat ringkasan strategis bahasa Indonesia baku.",
  "topThemes": ["Maksimal 4 tema terkuat yang sering disebut guru"],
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
}`,
      });
      fetchOptions.signal = controller.signal;

      const resp = await fetch('/api/ai', fetchOptions);
      if (!resp.ok) {
        const reason = `HTTP_${resp.status}`;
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
