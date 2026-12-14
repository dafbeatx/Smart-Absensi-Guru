import {
  DEFAULT_ESSAY_COUNT,
  DEFAULT_SCORING_CONFIG,
  type ExamSessionFormat,
  type ExamSessionRecord,
  type ScoringConfig,
  type StudentCalculationResult,
} from '../types/database.types';

export const DEFAULT_PG_OPTIONS: readonly ['A', 'B', 'C', 'D'] = ['A', 'B', 'C', 'D'];
export const VALID_OPTIONS = new Set<string>(DEFAULT_PG_OPTIONS);

/**
 * Normalizes a single answer-key cell/token:
 * - Single letter: "a" -> "A"
 * - Multi-key: "A / B*", "A|D", "a,b" -> "A/B", "A/D"
 * - Bonus item: "*", "–", "BONUS" -> "*"
 * Returns null if invalid.
 */
export function normalizeAnswerKeySpec(raw: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed) return null;

  if (trimmed === '*' || trimmed === 'BONUS' || trimmed === '–' || trimmed === '-') {
    return '*';
  }

  // Strip trailing/leading '*' marker when paired with letter choices like "A/B*" or "A*"
  const cleaned = trimmed.replace(/\*/g, '').replace(/\s+/g, '');
  if (!cleaned) return '*';

  if (VALID_OPTIONS.has(cleaned)) {
    return cleaned;
  }

  // Multi-key separated by /, |, or +
  if (/[|+/]/.test(cleaned)) {
    const parts = cleaned.split(/[|+/]+/).filter(Boolean);
    if (parts.length > 0 && parts.every((p) => VALID_OPTIONS.has(p))) {
      const uniqueSorted = Array.from(new Set(parts)).sort();
      return uniqueSorted.join('/');
    }
  }

  return null;
}

/**
 * Returns accepted option letters for UI highlighting; ['*'] for bonus items.
 */
export function getAcceptedAnswerOptions(keySpec?: string): string[] {
  const norm = normalizeAnswerKeySpec(keySpec || '');
  if (!norm) return [];
  if (norm === '*') return ['*'];
  return norm.split('/');
}

/**
 * Checks whether a student's chosen option satisfies single, multi-key, or bonus items.
 */
export function isAnswerKeyMatch(studentAnswer: string | undefined, correctKeySpec: string): boolean {
  const accepted = getAcceptedAnswerOptions(correctKeySpec);
  if (accepted.length === 0) return false;
  if (accepted.includes('*')) return true;

  const studentNorm = (studentAnswer || '').trim().toUpperCase();
  if (!studentNorm) return false;
  return accepted.includes(studentNorm);
}

export interface AnswerKeyValidationResult {
  isValid: boolean;
  keys: string[];
  totalQuestions: number;
  errors: string[];
  gaps: number[];
  duplicates: number[];
  invalidOptions: Array<{ num?: number; value: string }>;
}

/**
 * Validates and inspects answer key input strictly.
 * - Enforces contiguous question numbers without gaps (e.g. 1, 2, 4 is rejected).
 * - Enforces uniqueness of question numbers (no duplicate definitions like 1.A and 1.B).
 * - Validates options strictly against A, B, C, D, multi-key (A/B, A/B*), or bonus (*).
 */
export function validateAnswerKey(input: string): AnswerKeyValidationResult {
  if (!input || !input.trim()) {
    return {
      isValid: false,
      keys: [],
      totalQuestions: 0,
      errors: ['Kunci jawaban tidak boleh kosong.'],
      gaps: [],
      duplicates: [],
      invalidOptions: [],
    };
  }

  const normalized = input
    .replace(/\r\n/g, ' ')
    .replace(/\n/g, ' ')
    .replace(/\t/g, ' ')
    .replace(/\s*([|+/])\s*/g, '$1')
    .trim();

  const errors: string[] = [];
  const gaps: number[] = [];
  const duplicates: number[] = [];
  const invalidOptions: Array<{ num?: number; value: string }> = [];

  // Strategy 1: Numbered format — "1.A 2.B", "1) A/B*", "1:*", "1-A"
  const numberedPattern = /(\d+)\s*[.:\-)\s]\s*([A-Za-z0-9*–|+/]+)/g;
  const numberedMap = new Map<number, string>();
  let match: RegExpExecArray | null;
  let hasNumbered = false;

  while ((match = numberedPattern.exec(normalized)) !== null) {
    hasNumbered = true;
    const num = parseInt(match[1], 10);
    const rawVal = match[2].toUpperCase().trim();
    const normSpec = normalizeAnswerKeySpec(rawVal);

    if (numberedMap.has(num)) {
      duplicates.push(num);
    } else {
      numberedMap.set(num, normSpec || rawVal);
    }

    if (!normSpec) {
      invalidOptions.push({ num, value: rawVal });
    }
  }

  if (hasNumbered) {
    if (duplicates.length > 0) {
      const dupList = Array.from(new Set(duplicates)).sort((a, b) => a - b).join(', ');
      errors.push(`Ditemukan nomor soal duplikat: [${dupList}]. Setiap nomor soal harus unik.`);
    }

    if (invalidOptions.length > 0) {
      const invList = invalidOptions.map((o) => `Soal #${o.num}: '${o.value}'`).join(', ');
      errors.push(`Pilihan jawaban tidak valid (hanya A-D, multi-kunci A/B, atau bonus * yang diperbolehkan): ${invList}.`);
    }

    const nums = Array.from(numberedMap.keys()).sort((a, b) => a - b);
    if (nums.length > 0) {
      if (nums[0] !== 1) {
        errors.push(`Nomor soal harus dimulai dari 1 (ditemukan nomor awal: ${nums[0]}).`);
      }

      const maxNum = nums[nums.length - 1];
      for (let expected = 1; expected <= maxNum; expected++) {
        if (!numberedMap.has(expected)) {
          gaps.push(expected);
        }
      }

      if (gaps.length > 0) {
        errors.push(`Nomor soal tidak berurutan / berlubang pada nomor: [${gaps.join(', ')}]. Dilarang melewati nomor soal.`);
      }
    }

    const isValid = errors.length === 0;
    const keys: string[] = [];
    if (isValid) {
      for (let i = 1; i <= numberedMap.size; i++) {
        keys.push(numberedMap.get(i)!);
      }
    }

    return {
      isValid,
      keys,
      totalQuestions: keys.length,
      errors,
      gaps,
      duplicates,
      invalidOptions,
    };
  }

  // Strategy 2: Separated tokens — "A B C D", "A, B, A/B, *", "A;B;C;D"
  const tokens = normalized.split(/[,;\s]+/).map((t) => t.trim().toUpperCase()).filter(Boolean);
  const parsedTokens: string[] = [];
  let allTokensValid = tokens.length > 0;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const normSpec = normalizeAnswerKeySpec(tok);
    if (!normSpec) {
      allTokensValid = false;
      invalidOptions.push({ num: i + 1, value: tok });
    } else {
      parsedTokens.push(normSpec);
    }
  }

  if (allTokensValid) {
    return {
      isValid: true,
      keys: parsedTokens,
      totalQuestions: parsedTokens.length,
      errors: [],
      gaps: [],
      duplicates: [],
      invalidOptions: [],
    };
  }

  // Strategy 3: Continuous string — "ABCDABCD"
  const compact = normalized.toUpperCase().replace(/\s+/g, '');
  if (compact.length > 0 && /^[A-D*]+$/.test(compact)) {
    const chars = compact.split('');
    return {
      isValid: true,
      keys: chars,
      totalQuestions: chars.length,
      errors: [],
      gaps: [],
      duplicates: [],
      invalidOptions: [],
    };
  }

  return {
    isValid: false,
    keys: [],
    totalQuestions: 0,
    errors: ['Format kunci jawaban tidak dapat dikenali. Gunakan format "1.A 2.B 3.C" atau "A B C D".'],
    gaps,
    duplicates,
    invalidOptions,
  };
}

/**
 * Deterministic answer key parser.
 * Strict mode prevents question shifting or silent data corruption from gaps/duplicates.
 */
export function parseAnswerKey(input: string, options?: { throwOnError?: boolean }): string[] {
  const validation = validateAnswerKey(input);
  if (!validation.isValid) {
    if (options?.throwOnError) {
      throw new Error(`Kunci jawaban tidak valid: ${validation.errors.join(' ')}`);
    }
    return [];
  }
  return validation.keys;
}

/**
 * Calculates student exam scores including PG, Essay, CSI, and LPS.
 * Strictly clamps all scores to 0..100 and validates per-item essay bounds.
 */
export function calculateStudentResult(
  answerKey: string[],
  studentAnswers: Record<number, string>,
  essayScores: number[],
  config: ScoringConfig = DEFAULT_SCORING_CONFIG
): StudentCalculationResult {
  const totalQuestions = answerKey.length;

  let correct = 0;
  let wrong = 0;
  let unanswered = 0;

  for (let i = 0; i < totalQuestions; i++) {
    const qNum = i + 1;
    const studentAns = studentAnswers[qNum];
    const correctAns = answerKey[i] || '';
    const isBonusItem = normalizeAnswerKeySpec(correctAns) === '*';

    if (isBonusItem) {
      correct++;
    } else if (!studentAns || studentAns.trim() === '') {
      unanswered++;
    } else if (isAnswerKeyMatch(studentAns, correctAns)) {
      correct++;
    } else {
      wrong++;
    }
  }

  // PG Score (0 - 100) strictly clamped
  const rawPgScore = totalQuestions > 0 ? (correct / totalQuestions) * 100 : 0;
  const pgScore = Math.max(0, Math.min(100, rawPgScore));

  // Essay Score (0 - 100 normalized)
  const essayCount = config.essayCount ?? DEFAULT_ESSAY_COUNT;
  const essayMaxScore = config.essayMaxScore ?? 20;
  const maxPerItem = essayCount > 0 ? essayMaxScore / essayCount : essayMaxScore;
  const itemMax = maxPerItem > 0 ? maxPerItem : essayMaxScore;

  // Validate and clamp each individual essay score to non-negative and max per item
  const clampedEssayScores = (essayScores || []).map((score) => {
    const num = Number(score) || 0;
    return Math.max(0, Math.min(itemMax, num));
  });

  const totalEssayRaw = clampedEssayScores.reduce((a, b) => a + b, 0);
  const rawEssayScore =
    essayMaxScore > 0
      ? (totalEssayRaw / essayMaxScore) * 100
      : 0;
  const essayScore = Math.max(0, Math.min(100, Math.round(rawEssayScore * 10) / 10));

  // Final Score = weighted combination (with native 100% Essay / 0 PG support)
  const hasEssay = (config.essayCount ?? 0) > 0 && (config.essayMaxScore ?? 0) > 0;
  const isEssayOnly = totalQuestions === 0 && hasEssay;
  const pgWeight = isEssayOnly ? 0 : hasEssay ? (config.pgWeight ?? 0.7) : 1.0;
  const essayWeight = isEssayOnly ? 1.0 : hasEssay ? (config.essayWeight ?? 0.3) : 0;

  const rawFinalScore = Math.round(pgScore * pgWeight + essayScore * essayWeight);
  const finalScore = Math.max(0, Math.min(100, rawFinalScore));
  const percentage = finalScore;

  // CSI — Cognitive Skill Index (Accuracy & Answer Completeness)
  const completeness = totalQuestions > 0 ? ((correct + wrong) / totalQuestions) * 100 : 0;
  const accuracy = totalQuestions > 0 ? (correct / totalQuestions) * 100 : 0;
  const csi = isEssayOnly
    ? Math.max(0, Math.min(100, Math.round(essayScore)))
    : Math.max(0, Math.min(100, Math.round(accuracy * 0.7 + completeness * 0.3)));

  // LPS — Learning Performance Score (PG + Essay composite)
  const rawLps = isEssayOnly
    ? Math.round(essayScore)
    : hasEssay
    ? Math.round(pgScore * 0.6 + essayScore * 0.4)
    : Math.round(pgScore);
  const lps = Math.max(0, Math.min(100, rawLps));

  return {
    correct,
    wrong,
    unanswered,
    score: pgScore,
    essayScore,
    finalScore,
    percentage,
    csi,
    lps,
  };
}

export function getScoreLabel(score: number): string {
  if (score >= 90) return 'Sangat Baik';
  if (score >= 80) return 'Baik';
  if (score >= 70) return 'Cukup';
  if (score >= 60) return 'Kurang';
  return 'Sangat Kurang';
}

export function getCsiLabel(csi: number): string {
  if (csi >= 85) return 'Mahir';
  if (csi >= 70) return 'Cakap';
  if (csi >= 55) return 'Berkembang';
  return 'Perlu Bimbingan';
}

export function getLpsLabel(lps: number): string {
  if (lps >= 85) return 'Di Atas Rata-rata';
  if (lps >= 70) return 'Rata-rata';
  if (lps >= 55) return 'Di Bawah Rata-rata';
  return 'Perlu Perhatian';
}

/**
 * Generates automated student answers (Pilihan Ganda) to match a desired target score (0 - 100).
 * - Distributes correct and incorrect answers realistically across the answer key.
 * - Guarantees that incorrect answers pick an alternate option (e.g. B instead of A) from availableOptions.
 * - Guarantees that calculating scores from these answers produces the expected correct count and target score.
 *
 * @param answerKey List of correct answers per question, e.g. ['A', 'B', 'C', 'D', ...]
 * @param targetScore Score between 0 and 100
 * @param availableOptions List of available choices, defaults to ['A', 'B', 'C', 'D']
 * @returns Record<number, string> mapping question number (1-based) to selected option
 */
export function generateAutoPgAnswers(
  answerKey: string[],
  targetScore: number,
  availableOptions: string[] = ['A', 'B', 'C', 'D']
): Record<number, string> {
  const total = answerKey.length;
  if (total === 0) return {};

  const clampedScore = Math.max(0, Math.min(100, Math.round(targetScore)));
  const targetCorrect = Math.max(0, Math.min(total, Math.round((clampedScore / 100) * total)));
  const targetWrong = total - targetCorrect;

  // Determine which question indices (0-based) should be wrong
  const wrongIndices = new Set<number>();
  if (targetWrong > 0) {
    if (targetWrong >= total) {
      for (let i = 0; i < total; i++) {
        wrongIndices.add(i);
      }
    } else {
      // Distribute wrong answers evenly across the test with a slight offset
      const step = total / targetWrong;
      for (let w = 0; w < targetWrong; w++) {
        const idx = Math.min(total - 1, Math.floor((w + 0.5) * step));
        wrongIndices.add(idx);
      }
      // If rounding caused fewer than targetWrong indices, fill from the end backwards
      let fallbackIdx = total - 1;
      while (wrongIndices.size < targetWrong && fallbackIdx >= 0) {
        wrongIndices.add(fallbackIdx);
        fallbackIdx--;
      }
    }
  }

  const result: Record<number, string> = {};
  for (let i = 0; i < total; i++) {
    const qNum = i + 1;
    const rawKey = (answerKey[i] || 'A').toUpperCase().trim();
    const accepted = getAcceptedAnswerOptions(rawKey);
    const primaryCorrect = accepted.includes('*')
      ? availableOptions[0] || 'A'
      : accepted[0] || 'A';

    if (wrongIndices.has(i) && !accepted.includes('*')) {
      // Pick an alternate option that is definitely not any accepted key
      const wrongChoices = availableOptions.filter(
        (opt) => !accepted.includes(opt.toUpperCase().trim())
      );
      const chosenWrong =
        wrongChoices.length > 0
          ? wrongChoices[i % wrongChoices.length]
          : primaryCorrect === 'A'
          ? 'B'
          : 'A';
      result[qNum] = chosenWrong;
    } else {
      result[qNum] = primaryCorrect;
    }
  }

  return result;
}

/**
 * Resolves the canonical grading format of an exam session: PG_ONLY, PG_AND_ESSAY, or ESSAY_ONLY.
 */
export function resolveSessionExamFormat(
  config?: Partial<ScoringConfig> | null,
  answerKeyLength: number = 0
): 'PG_ONLY' | 'PG_AND_ESSAY' | 'ESSAY_ONLY' {
  if (config?.format === 'ESSAY_ONLY') return 'ESSAY_ONLY';
  if (config?.format === 'PG_ONLY') return 'PG_ONLY';
  const essayWeight = config?.essayWeight ?? 0;
  if (config?.format === 'PG_AND_ESSAY') {
    return answerKeyLength === 0 && essayWeight >= 1 ? 'ESSAY_ONLY' : 'PG_AND_ESSAY';
  }
  const hasExplicitEssayConfig =
    essayWeight > 0 ||
    ((config?.essayCount ?? 0) > 0 && (config?.essayMaxScore ?? 0) > 0);
  if (answerKeyLength === 0 && (config?.pgWeight ?? 0) === 0 && hasExplicitEssayConfig) {
    return 'ESSAY_ONLY';
  }
  if (hasExplicitEssayConfig && essayWeight > 0) {
    return 'PG_AND_ESSAY';
  }
  if (hasExplicitEssayConfig && config?.pgWeight === undefined && config?.essayWeight === undefined) {
    return 'PG_AND_ESSAY';
  }
  if (
    answerKeyLength > 0 &&
    config?.pgWeight === 1 &&
    (config?.essayWeight ?? 0) === 0 &&
    (config?.essayCount ?? 0) === 0
  ) {
    return 'PG_ONLY';
  }
  return 'PG_AND_ESSAY';
}

/**
 * Determines whether a session has sufficient configuration to grade students immediately
 * (either PG keys exist, or it is configured as ESSAY_ONLY).
 */
export function isSessionReadyForGrading(session: {
  answer_key?: string[] | null;
  scoring_config?: Partial<ScoringConfig> | null;
}): boolean {
  const keyLen = Array.isArray(session.answer_key) ? session.answer_key.length : 0;
  if (keyLen > 0) return true;
  return resolveSessionExamFormat(session.scoring_config, 0) === 'ESSAY_ONLY';
}


/**
 * Resolves the effective essay question count for a session/config:
 * - PG_ONLY -> 0
 * - PG_AND_ESSAY / ESSAY_ONLY -> configured positive count, defaulting strictly to DEFAULT_ESSAY_COUNT (5)
 */
export function resolveEffectiveEssayCount(
  config?: Partial<ScoringConfig> | null,
  answerKeyLength: number = 0
): number {
  const fmt = resolveSessionExamFormat(config, answerKeyLength);
  if (fmt === 'PG_ONLY') return 0;
  const rawCount = Number(config?.essayCount);
  if (Number.isFinite(rawCount) && rawCount > 0) {
    return Math.round(rawCount);
  }
  return DEFAULT_ESSAY_COUNT;
}

/**
 * Normalizes any exam ScoringConfig so active Essay modes always default to 5 questions
 * and consistent weights/maxScore values without mutating valid custom settings.
 */
export function normalizeScoringConfig(
  config?: Partial<ScoringConfig> | null,
  answerKeyLength: number = 0
): ScoringConfig {
  if (!config) {
    return {
      format: 'PG_AND_ESSAY',
      ...DEFAULT_SCORING_CONFIG,
    };
  }
  const fmt: ExamSessionFormat = resolveSessionExamFormat(config, answerKeyLength);
  if (fmt === 'PG_ONLY') {
    return {
      format: 'PG_ONLY',
      pgWeight: 1,
      essayWeight: 0,
      essayMaxScore: 0,
      essayCount: 0,
      ...(config?.sourceFileName ? { sourceFileName: config.sourceFileName } : {}),
      ...(config?.keyWarnings ? { keyWarnings: config.keyWarnings } : {}),
    };
  }

  const rawCount = Number(config?.essayCount);
  const essayCount = Number.isFinite(rawCount) && rawCount > 0 ? Math.round(rawCount) : DEFAULT_ESSAY_COUNT;
  const rawMax = Number(config?.essayMaxScore);
  const defaultMax = fmt === 'ESSAY_ONLY' ? 100 : 20;
  const essayMaxScore = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : defaultMax;

  if (fmt === 'ESSAY_ONLY') {
    return {
      format: 'ESSAY_ONLY',
      pgWeight: 0,
      essayWeight: 1,
      essayMaxScore,
      essayCount,
      ...(config?.essayRubrics ? { essayRubrics: config.essayRubrics } : {}),
      ...(config?.sourceFileName ? { sourceFileName: config.sourceFileName } : {}),
      ...(config?.keyWarnings ? { keyWarnings: config.keyWarnings } : {}),
    };
  }

  const rawPgW = Number(config?.pgWeight);
  const pgWeight =
    Number.isFinite(rawPgW) && rawPgW > 0 && rawPgW < 1 ? rawPgW : DEFAULT_SCORING_CONFIG.pgWeight;
  const essayWeight = Number((1 - pgWeight).toFixed(2));

  return {
    format: 'PG_AND_ESSAY',
    pgWeight,
    essayWeight,
    essayMaxScore,
    essayCount,
    ...(config?.essayRubrics ? { essayRubrics: config.essayRubrics } : {}),
    ...(config?.sourceFileName ? { sourceFileName: config.sourceFileName } : {}),
    ...(config?.keyWarnings ? { keyWarnings: config.keyWarnings } : {}),
  };
}

/**
 * Builds the canonical global default PG + Essay ScoringConfig (70% PG, 30% Essay, 5 items @ max 20),
 * preserving valid custom PG_AND_ESSAY weights/metadata when present.
 */
export function buildDefaultPgAndEssayScoringConfig(
  prevConfig?: Partial<ScoringConfig> | null
): ScoringConfig {
  const rawPgW = Number(prevConfig?.pgWeight);
  const hasCustomSplit = Number.isFinite(rawPgW) && rawPgW > 0 && rawPgW < 1;
  const pgWeight = hasCustomSplit ? rawPgW : DEFAULT_SCORING_CONFIG.pgWeight;
  const essayWeight = hasCustomSplit
    ? Number((1 - pgWeight).toFixed(2))
    : DEFAULT_SCORING_CONFIG.essayWeight;
  const rawCount = Number(prevConfig?.essayCount);
  const essayCount = Number.isFinite(rawCount) && rawCount > 0 ? Math.round(rawCount) : DEFAULT_ESSAY_COUNT;
  const rawMax = Number(prevConfig?.essayMaxScore);
  const essayMaxScore =
    Number.isFinite(rawMax) && rawMax > 0 && rawMax < 100
      ? rawMax
      : DEFAULT_SCORING_CONFIG.essayMaxScore;

  return {
    format: 'PG_AND_ESSAY',
    pgWeight,
    essayWeight,
    essayMaxScore,
    essayCount,
    ...(prevConfig?.essayRubrics?.length ? { essayRubrics: prevConfig.essayRubrics } : {}),
    ...(prevConfig?.sourceFileName ? { sourceFileName: prevConfig.sourceFileName } : {}),
    ...(prevConfig?.keyWarnings?.length ? { keyWarnings: prevConfig.keyWarnings } : {}),
  };
}

/**
 * Determines whether an exam session should be upgraded to the global default PG_AND_ESSAY format:
 * - Strictly requires gradedCount === 0 (never modifies sessions that already have student data).
 * - Leaves pure ESSAY_ONLY sessions with 0 PG keys untouched so grading readiness stays intact.
 */
export function shouldUpgradeEmptySessionToPgAndEssay(
  session: Pick<ExamSessionRecord, 'answer_key' | 'scoring_config'>,
  gradedCount: number
): boolean {
  if ((Number(gradedCount) || 0) > 0) return false;

  const keyLen = Array.isArray(session.answer_key) ? session.answer_key.length : 0;
  const cfg = session.scoring_config;
  const resolvedFmt = resolveSessionExamFormat(cfg, keyLen);

  if (keyLen === 0 && resolvedFmt === 'ESSAY_ONLY') {
    return false;
  }

  return (
    resolvedFmt !== 'PG_AND_ESSAY' ||
    cfg?.format !== 'PG_AND_ESSAY' ||
    (cfg?.essayCount ?? 0) <= 0 ||
    (cfg?.essayMaxScore ?? 0) <= 0
  );
}

/**
 * Upgrades empty (ungraded) sessions to global default PG_AND_ESSAY immutably,
 * leaving every session with existing student grades untouched.
 */
export function upgradeEmptySessionsToPgAndEssay(
  sessions: ExamSessionRecord[],
  gradedCountMap: Record<string, number>
): { sessions: ExamSessionRecord[]; upgradedSessions: ExamSessionRecord[] } {
  const upgradedSessions: ExamSessionRecord[] = [];
  const nextSessions = sessions.map((session) => {
    const gradedCount = Math.max(0, Number(gradedCountMap[session.id] ?? 0));
    if (!shouldUpgradeEmptySessionToPgAndEssay(session, gradedCount)) {
      return session;
    }
    const nextSession: ExamSessionRecord = {
      ...session,
      scoring_config: buildDefaultPgAndEssayScoringConfig(session.scoring_config),
    };
    upgradedSessions.push(nextSession);
    return nextSession;
  });

  return { sessions: nextSessions, upgradedSessions };
}

/**
 * Generates automated student essay scores per item to match a desired target score (0 - 100).
 * - Distributes scores evenly across essay questions so the total raw essay score produces the target percentage.
 * - Guarantees that each item score does not exceed maxPerItem and is >= 0.
 * - Distributes remainder points smoothly starting from the first questions.
 *
 * @param targetScore Score percentage between 0 and 100
 * @param essayCount Number of essay questions (default 5)
 * @param essayMaxScore Total maximum raw points for all essay questions (default 20)
 * @returns Array of numbers representing raw points per essay item, length equal to essayCount
 */
export function generateAutoEssayScores(
  targetScore: number,
  essayCount: number = DEFAULT_ESSAY_COUNT,
  essayMaxScore: number = 20
): number[] {
  const count = Math.max(0, essayCount);
  if (count === 0) return [];

  const maxScore = Math.max(1, essayMaxScore);
  const clampedScore = Math.max(0, Math.min(100, Math.round(targetScore)));

  const targetRaw = Math.min(maxScore, Math.max(0, Math.round((clampedScore / 100) * maxScore)));
  if (targetRaw <= 0) {
    return Array(count).fill(0);
  }

  const maxPerItem = Math.max(1, Math.ceil(maxScore / count));
  const baseScore = Math.min(maxPerItem, Math.floor(targetRaw / count));
  let remainder = targetRaw - baseScore * count;

  const result: number[] = Array(count).fill(baseScore);

  for (let i = 0; i < count && remainder > 0; i++) {
    if (result[i] < maxPerItem) {
      result[i] += 1;
      remainder -= 1;
    }
  }

  let idx = 0;
  while (remainder > 0 && idx < count) {
    if (result[idx] < maxPerItem) {
      result[idx] += 1;
      remainder -= 1;
    }
    idx++;
  }

  return result;
}


