import type { KeyboardPadMode } from './exam-keyboard.utils';

export const CORRECTION_DRAFT_KEY_PREFIX = 'smart_absensi_qc_active_draft_';
export const CORRECTION_DRAFT_TTL_MS = 12 * 60 * 60 * 1000; // 12 jam

export interface QuestionCorrectionDraft {
  version: 1;
  userId: string;
  wasModalOpen: boolean;
  sessionId: string | null;
  activeTab: 'sessions' | 'grading' | 'recap' | 'grademaster_web';
  studentName: string;
  studentUserId: string;
  userAnswers: Record<number, string>;
  essayScores: number[];
  manualScore: number | null;
  activeQuestionNum: number;
  activeEssayNum: number;
  keypadMode: KeyboardPadMode;
  updatedAt: number;
}

export function getCorrectionDraftKey(userId: string): string {
  return `${CORRECTION_DRAFT_KEY_PREFIX}${userId}`;
}

export function readCorrectionDraft(
  userId?: string | null,
  nowMs: number = Date.now()
): QuestionCorrectionDraft | null {
  if (!userId || typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(getCorrectionDraftKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<QuestionCorrectionDraft>;
    if (!parsed || parsed.version !== 1 || parsed.userId !== userId) return null;
    if (!parsed.updatedAt || nowMs - parsed.updatedAt > CORRECTION_DRAFT_TTL_MS) {
      window.localStorage.removeItem(getCorrectionDraftKey(userId));
      return null;
    }
    return {
      version: 1,
      userId,
      wasModalOpen: Boolean(parsed.wasModalOpen),
      sessionId: typeof parsed.sessionId === 'string' ? parsed.sessionId : null,
      activeTab:
        parsed.activeTab === 'grading' ||
        parsed.activeTab === 'recap' ||
        parsed.activeTab === 'grademaster_web'
          ? parsed.activeTab
          : 'sessions',
      studentName: typeof parsed.studentName === 'string' ? parsed.studentName : '',
      studentUserId: typeof parsed.studentUserId === 'string' ? parsed.studentUserId : '',
      userAnswers:
        parsed.userAnswers && typeof parsed.userAnswers === 'object' ? parsed.userAnswers : {},
      essayScores: Array.isArray(parsed.essayScores)
        ? parsed.essayScores.map((n) => Number(n) || 0)
        : [],
      manualScore: typeof parsed.manualScore === 'number' ? parsed.manualScore : null,
      activeQuestionNum:
        typeof parsed.activeQuestionNum === 'number' && parsed.activeQuestionNum >= 1
          ? parsed.activeQuestionNum
          : 1,
      activeEssayNum:
        typeof parsed.activeEssayNum === 'number' && parsed.activeEssayNum >= 1
          ? parsed.activeEssayNum
          : 1,
      keypadMode: parsed.keypadMode === 'ESSAY' ? 'ESSAY' : 'PG',
      updatedAt: Number(parsed.updatedAt),
    };
  } catch {
    return null;
  }
}

export function writeCorrectionDraft(draft: QuestionCorrectionDraft): void {
  if (!draft?.userId || typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(getCorrectionDraftKey(draft.userId), JSON.stringify(draft));
  } catch {
    // Ignore quota/storage errors silently
  }
}

export function clearCorrectionDraft(userId?: string | null): void {
  if (!userId || typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(getCorrectionDraftKey(userId));
  } catch {
    // Ignore storage removal errors
  }
}

export function hasRecoverableCorrectionDraft(
  userId?: string | null,
  nowMs: number = Date.now()
): boolean {
  const draft = readCorrectionDraft(userId, nowMs);
  return Boolean(draft && draft.wasModalOpen);
}
