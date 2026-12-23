import { ProviderFactory } from '../providers/provider-factory';
import type {
  SaveSwotCampaignDTO,
  SubmitSwotResponseDTO,
  SwotAiMatrix,
  SwotCampaignDetailPayload,
  SwotCampaignSummary,
  SwotIdentityChoice,
  SwotRatings,
  SwotRespondentUnit,
  SwotResponseItem,
  SwotTeacherDirectoryItem,
} from '../types/teacher-swot.types';

export const SWOT_UPDATED_EVENT = 'smart_absensi_swot_updated';
const SWOT_DRAFT_PREFIX = 'smart_absensi_swot_draft_v1:';

export interface SwotFormLocalDraft {
  campaignId: string;
  currentStep?: 1 | 2 | 3 | 4;
  identityChoice: SwotIdentityChoice;
  selectedUserId: string;
  respondentUnit: SwotRespondentUnit;
  topicTags: string[];
  ratings: SwotRatings;
  strengths: string;
  weaknesses: string;
  opportunities: string;
  threats: string;
  suggestion: string;
  coachingEnabled?: boolean;
  coachingTargetTeacherId?: string;
  coachingStrengthsToKeep?: string;
  coachingConstructiveSuggestion?: string;
  updatedAtIso: string;
}

export function buildSwotDraftKey(userId?: string | null, campaignId?: string | null): string {
  const safeUser = String(userId || 'anon').trim() || 'anon';
  const safeCampaign = String(campaignId || 'default').trim() || 'default';
  return `${SWOT_DRAFT_PREFIX}${safeUser}:${safeCampaign}`;
}

export function saveSwotLocalDraft(
  userId: string | null | undefined,
  draft: SwotFormLocalDraft
): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    window.localStorage.setItem(buildSwotDraftKey(userId, draft.campaignId), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function loadSwotLocalDraft(
  userId: string | null | undefined,
  campaignId: string
): SwotFormLocalDraft | null {
  if (typeof window === 'undefined' || !window.localStorage || !campaignId) return null;
  try {
    const raw = window.localStorage.getItem(buildSwotDraftKey(userId, campaignId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SwotFormLocalDraft;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      ...parsed,
      topicTags: Array.isArray(parsed.topicTags) ? parsed.topicTags : [],
      ratings: parsed.ratings && typeof parsed.ratings === 'object' ? parsed.ratings : {},
    };
  } catch {
    return null;
  }
}

export function clearSwotLocalDraft(
  userId: string | null | undefined,
  campaignId: string
): void {
  if (typeof window === 'undefined' || !window.localStorage || !campaignId) return;
  try {
    window.localStorage.removeItem(buildSwotDraftKey(userId, campaignId));
  } catch {
    // ignore storage failures
  }
}

export class TeacherSwotRepository {
  private static dispatchUpdated(): void {
    if (typeof window === 'undefined') return;
    try {
      window.dispatchEvent(new CustomEvent(SWOT_UPDATED_EVENT));
    } catch {
      // ignore
    }
  }

  public static async getCampaigns(token?: string): Promise<SwotCampaignSummary[]> {
    const provider = ProviderFactory.getProvider();
    if (typeof provider.getSwotCampaigns !== 'function') {
      return [];
    }
    return provider.getSwotCampaigns(token);
  }

  public static async getCampaignDetail(
    campaignId: string,
    token?: string
  ): Promise<SwotCampaignDetailPayload | null> {
    const provider = ProviderFactory.getProvider();
    if (typeof provider.getSwotCampaignDetail !== 'function') {
      return null;
    }
    return provider.getSwotCampaignDetail(campaignId, token);
  }

  public static async saveCampaign(
    dto: SaveSwotCampaignDTO,
    token?: string
  ): Promise<SwotCampaignSummary | boolean> {
    const provider = ProviderFactory.getProvider();
    if (typeof provider.saveSwotCampaign !== 'function') {
      throw new Error('Provider aktif belum mendukung manajemen survei SWOT.');
    }
    const result = await provider.saveSwotCampaign(dto, token);
    this.dispatchUpdated();
    return result;
  }

  public static async submitResponse(
    dto: SubmitSwotResponseDTO,
    token?: string
  ): Promise<SwotResponseItem> {
    const provider = ProviderFactory.getProvider();
    if (typeof provider.submitSwotResponse !== 'function') {
      throw new Error('Provider aktif belum mendukung pengiriman jawaban SWOT.');
    }
    const saved = await provider.submitSwotResponse(dto, token);
    this.dispatchUpdated();
    return saved;
  }

  public static async saveAiMatrix(
    campaignId: string,
    aiMatrix: SwotAiMatrix,
    token?: string
  ): Promise<SwotAiMatrix> {
    const provider = ProviderFactory.getProvider();
    if (typeof provider.saveSwotAiMatrix !== 'function') {
      return aiMatrix;
    }
    const saved = await provider.saveSwotAiMatrix(campaignId, aiMatrix, token);
    this.dispatchUpdated();
    return saved;
  }

  public static async getTeacherDirectory(token?: string): Promise<SwotTeacherDirectoryItem[]> {
    const provider = ProviderFactory.getProvider();
    if (typeof provider.getSwotTeacherDirectory !== 'function') {
      return [];
    }
    return provider.getSwotTeacherDirectory(token);
  }
}
