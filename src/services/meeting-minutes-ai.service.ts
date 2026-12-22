// src/services/meeting-minutes-ai.service.ts
import type { MeetingFormattedContent, MeetingActionItem } from '../types/meeting-minutes.types';
import { buildAuthenticatedFetchOptions } from '../utils/api-auth.utils';
import { getTodayDateInJakarta } from '../utils/time.utils';

export interface AIRestructureInput {
  title: string;
  roughNotes: string;
  meetingType?: string;
  leaderName?: string;
  secretaryName?: string;
  date?: string;
  attendeesSummary?: string;
  token?: string;
}

export type AIFallbackReason =
  | 'EMPTY_INPUT'
  | 'UNAUTHENTICATED'
  | 'TIMEOUT'
  | 'RATE_LIMITED'
  | 'API_UNAVAILABLE'
  | 'INVALID_AI_JSON'
  | 'NETWORK_ERROR';

export interface AIRestructureResult {
  formattedContent: MeetingFormattedContent;
  source: 'AI_GROQ' | 'LOCAL_RULE_PARSER';
  fallbackReason?: AIFallbackReason;
  inputTruncatedForAI?: boolean;
}

const AI_TIMEOUT_MS = 20000;
const MAX_ROUGH_NOTES_FOR_AI = 6000;

/**
 * Extracts a balanced JSON object from noisy LLM responses that may include
 * `<think>...</think>` reasoning blocks, markdown code fences, or conversational prose.
 */
export function extractJsonObjectFromAIResponse(rawText: string): Record<string, any> | null {
  if (!rawText || typeof rawText !== 'string') return null;

  // 1. Strip reasoning blocks (<think>...</think>) and trim
  let cleaned = rawText
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim();

  // 2. Strip markdown fences if present
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    cleaned = fenceMatch[1].trim();
  } else {
    cleaned = cleaned
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  }

  // 3. Direct parse attempt
  try {
    const direct = JSON.parse(cleaned);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return direct as Record<string, any>;
    }
  } catch {
    // Fall through to balanced brace scanner
  }

  // 4. Balanced brace extraction ignoring braces inside JSON string literals
  const startIdx = cleaned.indexOf('{');
  if (startIdx < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = startIdx; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;

    if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        const candidate = cleaned.slice(startIdx, i + 1);
        try {
          const parsed = JSON.parse(candidate);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed as Record<string, any>;
          }
        } catch {
          return null;
        }
      }
    }
  }

  return null;
}

export class MeetingMinutesAIService {
  /**
   * Main entry point to format rough notes into professional Indonesian school meeting minutes.
   * Leverages authenticated serverless proxy /api/ai with timeout, JSON repair, and deterministic fallback.
   * Never mutates or discards the caller's original `roughNotes`.
   */
  public static async restructureNotes(input: AIRestructureInput): Promise<AIRestructureResult> {
    const cleanRough = (input.roughNotes || '').trim();
    if (!cleanRough) {
      return {
        formattedContent: {
          executiveSummary: 'Belum ada catatan rapat yang diinputkan.',
          agendaPoints: ['Pencatatan rapat belum dimulai.'],
          keyDecisions: ['Belum ada keputusan resmi yang disepakati.'],
          actionItems: [],
          additionalNotes: 'Silakan ketikkan poin-poin jalannya rapat pada kolom catatan.',
        },
        source: 'LOCAL_RULE_PARSER',
        fallbackReason: 'EMPTY_INPUT',
      };
    }

    const proxyOutcome = await this.callAIProxy(input);
    if (proxyOutcome.formattedContent) {
      return {
        formattedContent: proxyOutcome.formattedContent,
        source: 'AI_GROQ',
        inputTruncatedForAI: proxyOutcome.inputTruncatedForAI,
      };
    }

    // Deterministic fallback parser preserves full roughNotes (never truncated)
    const fallbackResult = this.parseRoughNotesDeterministic(input);
    return {
      formattedContent: fallbackResult,
      source: 'LOCAL_RULE_PARSER',
      fallbackReason: proxyOutcome.fallbackReason || 'NETWORK_ERROR',
      inputTruncatedForAI: proxyOutcome.inputTruncatedForAI,
    };
  }

  /**
   * Calls /api/ai authenticated serverless proxy with AbortController timeout and strict JSON validation.
   */
  private static async callAIProxy(input: AIRestructureInput): Promise<{
    formattedContent: MeetingFormattedContent | null;
    fallbackReason?: AIFallbackReason;
    inputTruncatedForAI?: boolean;
  }> {
    const meetingDate = (input.date || '').trim() || getTodayDateInJakarta();
    const rawRough = (input.roughNotes || '').trim();
    const inputTruncatedForAI = rawRough.length > MAX_ROUGH_NOTES_FOR_AI;
    const promptRoughNotes = inputTruncatedForAI
      ? `${rawRough.slice(0, MAX_ROUGH_NOTES_FOR_AI)}\n...(catatan dipotong pada ${MAX_ROUGH_NOTES_FOR_AI} karakter untuk batas API AI)`
      : rawRough;

    const prompt = `Anda adalah Sekretaris Notulis Profesional Sekolah dan Asisten AI Resmi Administrasi Pendidikan.
Tugas Anda adalah merapikan catatan rapat sekolah yang berantakan, singkatan, coretan acak, atau teks mentah menjadi RISALAH RAPAT RESMI berbahasa Indonesia baku dan formal.

DATA RAPAT:
- Topik / Judul: ${input.title}
- Jenis Rapat: ${input.meetingType || 'Rapat Dinas'}
- Pimpinan Rapat: ${input.leaderName || 'Pimpinan Sekolah'}
- Notulis: ${input.secretaryName || 'Notulis Rapat'}
- Tanggal (WIB): ${meetingDate}
${input.attendeesSummary ? `- Kehadiran: ${input.attendeesSummary}` : ''}

CATATAN MENTAH (TEKS BERANTAKAN DARI NOTULIS):
"""
${promptRoughNotes}
"""

ATURAN RESTRUKTURISASI:
1. Perbaiki ejaan, tata bahasa, dan istilah singkatan (misal: PTS/PAS/ASTS/ASAS/KBM/BK/WKS/Kepsek/Ortu/dsb).
2. Susun menjadi format JSON murni TANPA markdown (\`\`\`json) dengan struktur persis berikut:
{
  "executiveSummary": "Ringkasan eksekutif 2-3 kalimat yang padat, formal, dan komprehensif mengenai latar belakang dan hasil inti rapat.",
  "agendaPoints": [
    "Poin pembahasan 1",
    "Poin pembahasan 2"
  ],
  "keyDecisions": [
    "Keputusan resmi rapat 1 yang telah disepakati",
    "Keputusan resmi rapat 2"
  ],
  "actionItems": [
    {
      "task": "Rincian tugas / tindak lanjut yang harus dilakukan",
      "pic": "Nama orang atau jabatan penanggung jawab (misal: Wakasek Kurikulum, Wali Kelas 9, Pak Budi, dsb)",
      "deadline": "Batas waktu atau 'Segera'"
    }
  ],
  "additionalNotes": "Catatan penutup, jadwal rapat lanjutan, atau pengingat penting bagi dewan guru."
}
HANYA kembalikan JSON valid, jangan tambahkan teks sambutan apa pun.`;

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller
      ? setTimeout(() => {
          controller.abort();
        }, AI_TIMEOUT_MS)
      : null;

    try {
      const fetchOptions = buildAuthenticatedFetchOptions(
        'POST',
        {
          messages: [
            {
              role: 'system',
              content:
                'You are an expert Indonesian educational meeting minute restructuring engine. You strictly output valid JSON only.',
            },
            {
              role: 'user',
              content: prompt,
            },
          ],
          temperature: 0.2,
          max_tokens: 1500,
        },
        input.token
      );

      if (controller) {
        fetchOptions.signal = controller.signal;
      }

      const response = await fetch('/api/ai', fetchOptions);

      if (response.status === 401 || response.status === 403) {
        return { formattedContent: null, fallbackReason: 'UNAUTHENTICATED', inputTruncatedForAI };
      }
      if (response.status === 429) {
        return { formattedContent: null, fallbackReason: 'RATE_LIMITED', inputTruncatedForAI };
      }
      if (!response.ok) {
        return { formattedContent: null, fallbackReason: 'API_UNAVAILABLE', inputTruncatedForAI };
      }

      const resJson = await response.json().catch(() => null);
      if (!resJson || !resJson.success || typeof resJson.content !== 'string') {
        return { formattedContent: null, fallbackReason: 'API_UNAVAILABLE', inputTruncatedForAI };
      }

      const parsed = extractJsonObjectFromAIResponse(resJson.content);
      if (
        !parsed ||
        typeof parsed.executiveSummary !== 'string' ||
        !parsed.executiveSummary.trim() ||
        !Array.isArray(parsed.agendaPoints)
      ) {
        return { formattedContent: null, fallbackReason: 'INVALID_AI_JSON', inputTruncatedForAI };
      }

      const agendaPoints = parsed.agendaPoints
        .map((p: unknown) => (typeof p === 'string' ? p.trim() : ''))
        .filter(Boolean);
      const keyDecisions = Array.isArray(parsed.keyDecisions)
        ? parsed.keyDecisions
            .map((k: unknown) => (typeof k === 'string' ? k.trim() : ''))
            .filter(Boolean)
        : [];
      const actionItems: MeetingActionItem[] = Array.isArray(parsed.actionItems)
        ? parsed.actionItems
            .map((item: any, idx: number) => ({
              id: `act_${Date.now()}_${idx}`,
              task: String(item?.task || item?.deskripsi || item?.tugas || '').trim(),
              pic: String(item?.pic || item?.penanggung_jawab || 'Seluruh Guru').trim(),
              deadline: item?.deadline ? String(item.deadline).trim() : undefined,
              status: 'PENDING' as const,
            }))
            .filter((item: MeetingActionItem) => item.task.length > 0)
        : [];

      return {
        formattedContent: {
          executiveSummary: parsed.executiveSummary.trim(),
          agendaPoints:
            agendaPoints.length > 0
              ? agendaPoints
              : ['Pembahasan koordinasi dan penyelarasan agenda rapat sekolah.'],
          keyDecisions:
            keyDecisions.length > 0
              ? keyDecisions
              : ['Hasil kesepakatan mengikuti arahan pimpinan rapat.'],
          actionItems,
          additionalNotes:
            typeof parsed.additionalNotes === 'string' && parsed.additionalNotes.trim()
              ? parsed.additionalNotes.trim()
              : undefined,
        },
        inputTruncatedForAI,
      };
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return { formattedContent: null, fallbackReason: 'TIMEOUT', inputTruncatedForAI };
      }
      return { formattedContent: null, fallbackReason: 'NETWORK_ERROR', inputTruncatedForAI };
    } finally {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    }
  }

  /**
   * Deterministic local rule-based restructuring engine.
   * Analyzes bullet points, keywords (PIC, deadline, keputusan, sepakat, dll) and groups into sections.
   */
  public static parseRoughNotesDeterministic(input: AIRestructureInput): MeetingFormattedContent {
    const rawLines = (input.roughNotes || '')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const agendaPoints: string[] = [];
    const keyDecisions: string[] = [];
    const actionItems: MeetingActionItem[] = [];
    const otherNotes: string[] = [];

    const decisionKeywords = [
      'putusan',
      'keputusan',
      'sepakat',
      'disepakati',
      'memutuskan',
      'hasil',
      'disetujui',
      'ditetapkan',
      'final',
    ];
    const actionKeywords = [
      'pic:',
      'pic ',
      'tugas:',
      'pj:',
      'penanggung jawab',
      'deadline:',
      'target:',
      'oleh:',
      'segera',
      'tindak lanjut',
    ];

    let actionCounter = 1;

    for (const rawLine of rawLines) {
      // Strip leading bullet marks: -, *, •, 1., 2)
      const cleanLine = rawLine.replace(/^[-*•–—]\s*/, '').replace(/^\d+[.)]\s*/, '').trim();
      if (!cleanLine) continue;

      const lower = cleanLine.toLowerCase();

      // Check if line represents an Action Item
      const hasActionKeyword = actionKeywords.some((kw) => lower.includes(kw));
      if (hasActionKeyword || lower.startsWith('tugas') || lower.startsWith('tindak')) {
        let pic = 'Pendidik / Panitia Terkait';
        let deadline: string | undefined = undefined;
        let task = cleanLine;

        const deadlineMatch = cleanLine.match(
          /(?:deadline|target|batas\s*waktu|maksimal|s\/d|tanggal)[\s*:]+([^,;.]+)/i
        );
        if (deadlineMatch && deadlineMatch[1]) {
          deadline = deadlineMatch[1].trim();
        }

        const picMatch = cleanLine.match(
          /(?:pic|pj|penanggung\s*jawab|oleh)[\s*:]+(.+?)(?=(?:\s+(?:deadline|target|batas\s*waktu|maksimal)\b|[,;]|$))/i
        );
        if (picMatch && picMatch[1]) {
          pic = picMatch[1].trim();
        }

        task = task
          .replace(/(?:deadline|target|batas\s*waktu|maksimal)[\s*:]+([^,;.]+)/gi, '')
          .replace(
            /(?:pic|pj|penanggung\s*jawab|oleh)[\s*:]+(.+?)(?=(?:\s+(?:deadline|target|batas\s*waktu|maksimal)\b|[,;]|$))/gi,
            ''
          )
          .trim()
          .replace(/^[-–—:,]\s*/, '')
          .replace(/[-–—:,]\s*$/, '')
          .trim();

        if (!task) task = cleanLine;

        actionItems.push({
          id: `act_det_${Date.now()}_${actionCounter++}`,
          task,
          pic,
          deadline: deadline || 'Sesuai Jadwal KBM',
          status: 'PENDING',
        });
        continue;
      }

      const hasDecisionKeyword = decisionKeywords.some((kw) => lower.includes(kw));
      if (hasDecisionKeyword) {
        keyDecisions.push(cleanLine);
        continue;
      }

      if (cleanLine.length > 15) {
        agendaPoints.push(cleanLine);
      } else {
        otherNotes.push(cleanLine);
      }
    }

    if (agendaPoints.length === 0 && rawLines.length > 0) {
      agendaPoints.push(...rawLines.slice(0, 5));
    }

    if (keyDecisions.length === 0) {
      if (agendaPoints.length > 0) {
        keyDecisions.push(`Seluruh peserta rapat menyepakati agenda pembahasan terkait ${input.title}.`);
      } else {
        keyDecisions.push('Kesepakatan teknis mengacu pada arahan dan koordinasi pimpinan rapat.');
      }
    }

    const executiveSummary = `Rapat koordinasi "${input.title}" telah diselenggarakan dengan pimpinan rapat ${
      input.leaderName || 'Kepala Sekolah/Wakasek'
    }. Pertemuan ini membahas ${agendaPoints.length} pokok agenda utama dan menghasilkan ${
      keyDecisions.length
    } poin keputusan bersama yang wajib ditindaklanjuti demi kelancaran kegiatan sekolah.`;

    return {
      executiveSummary,
      agendaPoints:
        agendaPoints.length > 0
          ? agendaPoints
          : ['Pembahasan koordinasi dan penyelarasan program kerja sekolah.'],
      keyDecisions,
      actionItems,
      additionalNotes:
        otherNotes.length > 0
          ? otherNotes.join('. ')
          : 'Risalah ini dicatat secara resmi dan berlaku bagi seluruh dewan guru serta staf sekolah.',
    };
  }
}
