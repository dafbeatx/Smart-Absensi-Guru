export type SwotTargetAudience = 'ALL' | 'GURU_SMP' | 'GURU_SMA' | 'WALI_KELAS';

export type SwotIdentityPolicy = 'CHOICE' | 'ANONYMOUS_ONLY' | 'NAMED_ONLY';

export type SwotCampaignStatus = 'DRAFT' | 'ACTIVE' | 'CLOSED';

export type SwotRespondentUnit = 'SMP' | 'SMA' | 'UMUM';

export type SwotIdentityChoice = 'ANONYMOUS' | 'NAMED';

export type SwotFactorGroup = 'STRENGTH' | 'WEAKNESS' | 'OPPORTUNITY' | 'THREAT';

export type SwotCartesianQuadrant = 'I' | 'II' | 'III' | 'IV' | 'NEUTRAL';

export interface SwotWeightedFactor {
  id: string;
  group: SwotFactorGroup;
  label: string;
  weight: number;
  rating: number;
  weightedScore: number;
  mentionCount: number;
}

export interface SwotIfasEfasSummary {
  ifasFactors: SwotWeightedFactor[];
  efasFactors: SwotWeightedFactor[];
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
  quadrant: SwotCartesianQuadrant;
  quadrantLabel: string;
  quadrantStrategyFocus: string;
}

export interface SwotRatings {
  management?: number; // Manajemen & kepemimpinan sekolah (1-5)
  facilities?: number; // Sarana prasarana & lingkungan belajar (1-5)
  curriculum?: number; // Kualitas KBM & perangkat pembelajaran (1-5)
  workClimate?: number; // Iklim kebersamaan & kesejahteraan kerja (1-5)
}

export interface SwotAiStrategyGroup {
  so: string[]; // Maksimalkan Kekuatan untuk menangkap Peluang
  wo: string[]; // Atasi Kelemahan dengan memanfaatkan Peluang
  st: string[]; // Gunakan Kekuatan untuk menghadapi Ancaman
  wt: string[]; // Minimalkan Kelemahan dan cegah Ancaman
}

export interface SwotAiMatrix {
  executiveInsight: string;
  topThemes: string[];
  strengths: string[];
  weaknesses: string[];
  opportunities: string[];
  threats: string[];
  strategies: SwotAiStrategyGroup;
  source: 'AI_GROQ' | 'LOCAL_DETERMINISTIC';
  generatedAt: string;
  fallbackReason?: string;
}

export interface SwotCampaignSummary {
  id: string;
  title: string;
  description: string;
  academicYear: string;
  semester: string;
  targetAudience: SwotTargetAudience;
  identityPolicy: SwotIdentityPolicy;
  status: SwotCampaignStatus;
  startDate: string;
  endDate?: string | null;
  participantCount: number;
  targetTeacherCount: number;
  hasSubmitted: boolean;
  hasAiMatrix: boolean;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface SwotTeacherDirectoryItem {
  id: string;
  fullName: string;
}

export interface SwotCoachingFeedback {
  targetTeacherId: string;
  targetTeacherName: string;
  strengthsToKeep: string;
  constructiveSuggestion: string;
}

export interface SwotResponseItem {
  id: string;
  campaignId: string;
  isAnonymous: boolean;
  respondentName: string;
  respondentUnit: SwotRespondentUnit;
  topicTags: string[];
  ratings: SwotRatings;
  strengths: string;
  weaknesses: string;
  opportunities: string;
  threats: string;
  suggestion?: string;
  /** Confidential peer coaching note visible strictly to KEPSEK/ADMIN/SUPERADMIN. Never included in SWOT scores, AI, or PDF. */
  coachingFeedback?: SwotCoachingFeedback | null;
  createdAt: string;
}

export interface SwotCampaignAggregateStats {
  totalResponses: number;
  anonymousCount: number;
  namedCount: number;
  unitBreakdown: Record<SwotRespondentUnit, number>;
  ratingAverages: {
    management: number;
    facilities: number;
    curriculum: number;
    workClimate: number;
    overall: number;
  };
  topTopics: Array<{ topic: string; count: number }>;
  ifasEfas: SwotIfasEfasSummary;
}

export interface SwotCampaignDetailPayload {
  campaign: SwotCampaignSummary;
  stats: SwotCampaignAggregateStats;
  responses: SwotResponseItem[];
  responsesRestricted?: boolean;
  aiMatrix: SwotAiMatrix | null;
}

export interface SaveSwotCampaignDTO {
  id?: string;
  title: string;
  description?: string;
  academicYear?: string;
  semester?: string;
  targetAudience?: SwotTargetAudience;
  identityPolicy?: SwotIdentityPolicy;
  status?: SwotCampaignStatus;
  startDate: string;
  endDate?: string | null;
  delete?: boolean;
}

export interface SubmitSwotResponseDTO {
  campaignId: string;
  identityChoice: SwotIdentityChoice;
  selectedUserId?: string;
  respondentUnit: SwotRespondentUnit;
  topicTags: string[];
  ratings?: SwotRatings;
  strengths: string;
  weaknesses: string;
  opportunities: string;
  threats: string;
  suggestion?: string;
  coachingFeedback?: {
    targetTeacherId: string;
    strengthsToKeep: string;
    constructiveSuggestion: string;
  } | null;
}

export const SWOT_TOPIC_TAGS: readonly string[] = [
  'KBM & Kurikulum',
  'Sarpras & Ruang Kelas',
  'Kedisiplinan Siswa',
  'Administrasi & Beban Kerja',
  'Komunikasi & Kepemimpinan',
  'Teknologi & Smart Absensi',
  'Pengembangan Kompetensi Guru',
  'Hubungan Orang Tua & Masyarakat',
];

export const SWOT_RATING_DIMENSIONS: ReadonlyArray<{
  key: keyof SwotRatings;
  label: string;
  hint: string;
}> = [
  {
    key: 'curriculum',
    label: 'Kualitas KBM & Kurikulum',
    hint: 'Kelancaran belajar mengajar, asesmen, dan dukungan perangkat ajar.',
  },
  {
    key: 'facilities',
    label: 'Sarana & Prasarana Sekolah',
    hint: 'Ketersediaan ruang kelas, proyektor, internet, dan kebersihan fasilitas.',
  },
  {
    key: 'management',
    label: 'Manajemen & Komunikasi Sekolah',
    hint: 'Kejelasan koordinasi, pembagian tugas, dan keterbukaan aspirasi guru.',
  },
  {
    key: 'workClimate',
    label: 'Iklim Kerja & Kebersamaan',
    hint: 'Kenyamanan suasana kerja antar-guru, dukungan tim, dan budaya saling menghargai.',
  },
];

export const SWOT_AUDIENCE_LABELS: Record<SwotTargetAudience, string> = {
  ALL: 'Semua Guru & Staf',
  GURU_SMP: 'Khusus Guru SMP',
  GURU_SMA: 'Khusus Guru SMA',
  WALI_KELAS: 'Khusus Wali Kelas',
};

export const SWOT_IDENTITY_POLICY_LABELS: Record<SwotIdentityPolicy, string> = {
  CHOICE: 'Bebas Pilih (Anonim / Dropdown Nama)',
  ANONYMOUS_ONLY: 'Wajib Anonim',
  NAMED_ONLY: 'Wajib Dropdown Nama',
};

/**
 * Only ADMIN (or SUPERADMIN) is authorized to create, edit, close, or delete SWOT survey cycles.
 */
export function isSwotCampaignManagerRole(role?: string | null): boolean {
  const normalized = String(role || '').trim().toUpperCase();
  return normalized === 'ADMIN' || normalized === 'SUPERADMIN';
}

/**
 * ADMIN, SUPERADMIN, and KEPSEK are authorized to read individual teacher SWOT responses
 * and synthesize/overwrite the official school SWOT AI matrix.
 */
export function isSwotPrivilegedViewerRole(role?: string | null): boolean {
  const normalized = String(role || '').trim().toUpperCase();
  return normalized === 'ADMIN' || normalized === 'SUPERADMIN' || normalized === 'KEPSEK';
}
