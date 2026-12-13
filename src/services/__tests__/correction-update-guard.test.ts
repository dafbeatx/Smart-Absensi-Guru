import { AutoUpdateService } from '../auto-update.service';
import {
  clearCorrectionDraft,
  hasRecoverableCorrectionDraft,
  readCorrectionDraft,
  writeCorrectionDraft,
  CORRECTION_DRAFT_TTL_MS,
} from '../../utils/correction-draft.utils';

interface TestResultItem {
  testName: string;
  status: 'PASS' | 'FAIL';
  details?: string;
}

export async function runCorrectionUpdateGuardTestSuite(): Promise<{
  suiteName: string;
  passed: number;
  failed: number;
  results: TestResultItem[];
}> {
  const results: TestResultItem[] = [];

  const runCase = (name: string, fn: () => string | void) => {
    try {
      const details = fn();
      results.push({ testName: name, status: 'PASS', details: details || undefined });
    } catch (err: unknown) {
      results.push({
        testName: name,
        status: 'FAIL',
        details: err instanceof Error ? err.message : String(err),
      });
    }
  };

  // Setup mock window + localStorage in Node CLI test environment
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const memStore: Record<string, string> = {};
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => (k in memStore ? memStore[k] : null),
      setItem: (k: string, v: string) => {
        memStore[k] = v;
      },
      removeItem: (k: string) => {
        delete memStore[k];
      },
    },
  };

  try {
    runCase('AutoUpdate Guard: Defers update reload while QuestionCorrectionModal is open', () => {
      let isModalOpen = true;
      const unreg = AutoUpdateService.registerUnsavedGuard('test-qc-guard', () => isModalOpen);
      AutoUpdateService.triggerAutoReload();
      if (!AutoUpdateService.hasUnsavedWork() || !AutoUpdateService.hasPendingUpdate()) {
        unreg();
        throw new Error('Expected AutoUpdateService to hold pending update when correction modal is active');
      }
      isModalOpen = false;
      unreg();
      if (AutoUpdateService.hasUnsavedWork()) {
        throw new Error('Expected unsaved guard to clear after modal closed');
      }
      return 'Guard deferred reload safely while active';
    });

    runCase('AutoUpdate Flush: Executes synchronous draft flush before forced chunk reload', () => {
      let flushed = false;
      const unregFlush = AutoUpdateService.registerBeforeReloadFlush('test-qc-flush', () => {
        flushed = true;
      });
      AutoUpdateService.flushBeforeReload();
      unregFlush();
      if (!flushed) {
        throw new Error('Expected beforeReloadFlush hook to execute synchronously');
      }
      return 'Flush hook executed cleanly';
    });

    runCase('Correction Draft Persistence: Saves and restores session, student, PG answers & Essay scores', () => {
      const baseTime = 1797174000000;
      writeCorrectionDraft({
        version: 1,
        userId: 'usr_guru_1',
        wasModalOpen: true,
        sessionId: 'sess_inf_8a',
        activeTab: 'grading',
        studentName: 'Ahmad Zaky',
        studentUserId: 'std_001',
        userAnswers: { 1: 'A', 2: 'C', 3: 'D' },
        essayScores: [4, 3, 4, 2, 4],
        manualScore: null,
        activeQuestionNum: 4,
        activeEssayNum: 2,
        keypadMode: 'PG',
        updatedAt: baseTime,
      });

      if (!hasRecoverableCorrectionDraft('usr_guru_1', baseTime + 5000)) {
        throw new Error('Expected recoverable correction draft to be detected');
      }
      const restored = readCorrectionDraft('usr_guru_1', baseTime + 5000);
      if (!restored || restored.sessionId !== 'sess_inf_8a' || restored.studentName !== 'Ahmad Zaky') {
        throw new Error('Draft metadata mismatch');
      }
      if (restored.userAnswers[2] !== 'C' || restored.essayScores[1] !== 3 || restored.activeQuestionNum !== 4) {
        throw new Error('Draft answers or cursor mismatch');
      }

      // Expired draft (> 12h) should auto-clean
      if (hasRecoverableCorrectionDraft('usr_guru_1', baseTime + CORRECTION_DRAFT_TTL_MS + 1000)) {
        throw new Error('Expired draft should not be recovered');
      }

      // Explicit close cleanup
      writeCorrectionDraft({ ...restored, updatedAt: baseTime });
      clearCorrectionDraft('usr_guru_1');
      if (hasRecoverableCorrectionDraft('usr_guru_1', baseTime + 1000)) {
        throw new Error('Expected clearCorrectionDraft to remove draft on clean close');
      }
      return 'Draft roundtrip, TTL expiry, and cleanup passed';
    });
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  }

  return {
    suiteName: 'Correction Auto-Update Guard & Draft Recovery Suite',
    passed: results.filter((r) => r.status === 'PASS').length,
    failed: results.filter((r) => r.status === 'FAIL').length,
    results,
  };
}
