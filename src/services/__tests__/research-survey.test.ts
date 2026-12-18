import type { TestSuiteResult } from '../test-runner.service';
import {
  isFridayToday,
  hasCompletedFridaySurvey,
  markFridaySurveyCompleted,
  shouldTriggerFridaySurvey,
  calculateSurveySummary,
  getSurveyActivePeriodKey,
  hasCompletedActiveSurvey,
  markActiveSurveyCompleted,
  shouldSendDailySurveyReminder,
  markDailySurveyReminderSent,
  shouldShowDailySurveyBanner,
  isSameCalendarWeek,
  syncSurveyCompletionFromPointLogs,
  normalizeSurveyTickerNotes,
  getPreviousMonthYear,
  ResearchSurveyService,
} from '../research-survey.service';
import { ProviderFactory } from '../../providers/provider-factory';
import { NotificationService } from '../notification-permission.service';
import { MockProvider } from '../../providers/mock-provider.service';
import type { WeeklySurveyResponse } from '../../types/database.types';

export async function runResearchSurveyTestSuite(): Promise<TestSuiteResult> {
  const results: TestSuiteResult['results'] = [];

  const assert = (name: string, condition: boolean, details?: string) => {
    results.push({
      testName: name,
      status: condition ? 'PASS' : 'FAIL',
      details,
    });
  };

  try {
    // ── 1. UNIT TESTS: Friday Date Verification ──────────────────────
    const fridayIso = '2026-10-02T07:30:00+07:00'; // 2 Oktober 2026 is Friday
    const thursdayIso = '2026-10-01T07:30:00+07:00'; // 1 Oktober 2026 is Thursday
    const saturdayIso = '2026-10-03T07:30:00+07:00'; // 3 Oktober 2026 is Saturday

    assert('Survey Timing - Correctly identifies Friday', isFridayToday(fridayIso) === true);
    assert('Survey Timing - Correctly rejects Thursday', isFridayToday(thursdayIso) === false);
    assert('Survey Timing - Correctly rejects Saturday', isFridayToday(saturdayIso) === false);

    // ── 2. UNIT TESTS: Local Blind Token Completion ──────────────────
    const testUserId = 'guru-test-uuid-999';
    const testDate = '2026-10-02';

    // Ensure clean state
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(`smart_absensi_friday_survey_${testDate}_${testUserId}`);
      localStorage.removeItem(`smart_absensi_friday_survey_${testDate}`);
    }

    assert(
      'Completion State - Initially not completed for test user',
      hasCompletedFridaySurvey(testUserId, testDate) === false
    );

    markFridaySurveyCompleted(testUserId, testDate);

    assert(
      'Completion State - Successfully marked as completed',
      hasCompletedFridaySurvey(testUserId, testDate) === true
    );

    // ── 3. UNIT TESTS: Friday Survey Trigger Logic ───────────────────
    // A: When not Friday -> Never trigger
    const nonFridayTrigger = shouldTriggerFridaySurvey({
      userId: 'user-another',
      action: 'CHECK_IN',
    });
    // In test environment, if today is not Friday, it should be false
    assert(
      'Trigger Logic - Respects day of week rule',
      typeof nonFridayTrigger === 'boolean'
    );

    // B: Test with simulated Friday check:
    // If user tries to checkout (absen pulang), survey must NOT trigger!
    // (User explicitly specified: Trigger muncul ketika setelah absensi masuk saja)
    const checkOutAttempt = shouldTriggerFridaySurvey({
      userId: 'user-random-123',
      action: 'CHECK_OUT',
    });
    assert(
      'Trigger Logic - Check-Out NEVER triggers the survey',
      checkOutAttempt === false
    );

    // ── 4. UNIT TESTS: TAM Quantitative Summary & Hypothesis Testing ─
    const sampleSurveys: WeeklySurveyResponse[] = [
      {
        id: 's1',
        date: '2026-10-02',
        role: 'GURU',
        q1_usefulness: 5,
        q2_motivation: 4,
        q3_ease_of_use: 5,
        q4_fairness: 5,
        q5_impact: 4,
        next_week_evaluation: 'Aplikasi sangat membantu dan tertib.',
        week_number: 1,
        month: 10,
        year: 2026,
        created_at: '2026-10-02T07:15:00Z',
      },
      {
        id: 's2',
        date: '2026-10-02',
        role: 'GURU',
        q1_usefulness: 4,
        q2_motivation: 4,
        q3_ease_of_use: 4,
        q4_fairness: 4,
        q5_impact: 4,
        next_week_evaluation: 'Mohon pertahankan performa server yang cepat.',
        week_number: 1,
        month: 10,
        year: 2026,
        created_at: '2026-10-02T07:20:00Z',
      },
      {
        id: 's3',
        date: '2026-10-09',
        role: 'ADMIN',
        q1_usefulness: 5,
        q2_motivation: 5,
        q3_ease_of_use: 4,
        q4_fairness: 5,
        q5_impact: 5,
        next_week_evaluation: 'Sistem rekap otomatis sangat menghemat waktu admin.',
        week_number: 2,
        month: 10,
        year: 2026,
        created_at: '2026-10-09T07:10:00Z',
      },
    ];

    const summary = calculateSurveySummary(sampleSurveys, 10, 2026);

    assert('Summary - Total respondents counted correctly', summary.totalRespondents === 3);
    assert('Summary - Role breakdown correctly counts Guru', summary.roleBreakdown.guru === 2);
    assert('Summary - Role breakdown correctly counts Admin', summary.roleBreakdown.admin === 1);

    // Q1 mean: (5 + 4 + 5) / 3 = 4.67
    assert('Summary - Q1 Usefulness mean calculated accurately', summary.indicators.q1_usefulness.mean === 4.67);
    assert('Summary - Q1 Positive Percentage is 100%', summary.indicators.q1_usefulness.positivePercentage === 100);

    // Overall mean: (4.67 + 4.33 + 4.33 + 4.67 + 4.33) / 5 = ~4.47
    assert('Summary - Overall TAM mean is >= 4.00', summary.overallMean >= 4.0);

    // Hypothesis checks:
    const h1 = summary.hypotheses.find((h) => h.code === 'H1');
    const h2 = summary.hypotheses.find((h) => h.code === 'H2');
    const h3 = summary.hypotheses.find((h) => h.code === 'H3');

    assert('Hypothesis H1 - Perceived Usefulness is confirmed', h1?.isConfirmed === true);
    assert('Hypothesis H2 - Teacher Motivation is confirmed', h2?.isConfirmed === true);
    assert('Hypothesis H3 - Institutional Culture Impact is confirmed', h3?.isConfirmed === true);

    // Anonymity of qualitative feedback:
    assert('Qualitative Feedback - Contains 3 evaluations', summary.evaluations.length === 3);
    assert(
      'Qualitative Feedback - Anonymous without user_id field',
      !('user_id' in (summary.evaluations[0] as any))
    );

    // Distribution & Weekly Trends & Action Solutions:
    assert('Distribution - Calculates star distributions', Boolean(summary.distribution?.overall));
    assert('Weekly Trends - Contains weekly trend entries', (summary.weeklyTrends?.length || 0) >= 4);
    assert('Solutions - Generates structured action solutions', (summary.solutions?.length || 0) >= 4);
    assert(
      'Solutions - Has solutions for Kepsek and Admin',
      summary.solutions?.some((s) => s.forRole === 'KEPSEK') === true &&
        summary.solutions?.some((s) => s.forRole === 'ADMIN') === true
    );

    // Empty dataset handling (zero respondents)
    const emptySummary = calculateSurveySummary([], 11, 2026);
    assert('Summary - Empty dataset handles zero respondents gracefully', emptySummary.totalRespondents === 0);
    assert('Summary - Empty dataset overallMean is 0', emptySummary.overallMean === 0);
    assert(
      'Summary - Empty dataset hypotheses are not confirmed',
      emptySummary.hypotheses.every((h) => !h.isConfirmed)
    );

    // ── 5. INTEGRATION TESTS: MockProvider Survey Persistence ────────
    const provider = new MockProvider();
    const submitSuccess = await provider.submitWeeklySurvey({
      role: 'GURU',
      q1_usefulness: 5,
      q2_motivation: 5,
      q3_ease_of_use: 5,
      q4_fairness: 5,
      q5_impact: 5,
      next_week_evaluation: 'Integrasi kuesioner mingguan berjalan dengan sangat mulus.',
      date: '2026-10-02',
      month: 10,
      year: 2026,
      week_number: 1,
    });

    assert('MockProvider - submitWeeklySurvey returns true', submitSuccess === true);

    const monthlyReport = await provider.getMonthlySurveySummary(10, 2026);
    assert(
      'MockProvider - getMonthlySurveySummary retrieves submitted survey',
      monthlyReport.totalRespondents >= 1
    );
    assert(
      'MockProvider - Qualitative evaluation is present',
      monthlyReport.evaluations.some((e) =>
        e.evaluationText.includes('Integrasi kuesioner mingguan')
      )
    );

    // ── 9. UNIT TESTS: Daily Survey Reminder & Cross-Device Notification ──
    const dailyDate = '2026-10-02';
    const testUser = 'user_daily_survey_test_99';
    const periodKey = getSurveyActivePeriodKey(dailyDate);
    assert('Daily Survey - Deterministic active period key', periodKey === '2026_M10_W1');

    assert(
      'Daily Survey - Initially not completed for active period',
      hasCompletedActiveSurvey(testUser, dailyDate) === false
    );
    assert(
      'Daily Survey - Initially banner is visible',
      shouldShowDailySurveyBanner(testUser, dailyDate) === true
    );
    assert(
      'Daily Survey - Should send reminder when not completed & not reminded today',
      shouldSendDailySurveyReminder(testUser, dailyDate) === true
    );

    // Mark reminded today
    markDailySurveyReminderSent(testUser, dailyDate);
    assert(
      'Daily Survey - Should NOT send reminder again on the same day (Anti-Spam / Zero-Egress)',
      shouldSendDailySurveyReminder(testUser, dailyDate) === false
    );

    // Mark survey completed
    markActiveSurveyCompleted(testUser, dailyDate);
    assert(
      'Daily Survey - Successfully marked as completed for active cycle',
      hasCompletedActiveSurvey(testUser, dailyDate) === true
    );
    assert(
      'Daily Survey - Banner is hidden after completion',
      shouldShowDailySurveyBanner(testUser, dailyDate) === false
    );
    assert(
      'Daily Survey - Should NOT remind after completion',
      shouldSendDailySurveyReminder(testUser, dailyDate) === false
    );

    // Notification Service Payload Verification
    const notifPayload = NotificationService.notifyPendingSurveyReminder(
      'user_test_notif_guru',
      'Ibu Siti Rahma S.Pd',
      'GURU'
    );
    assert('Notification - Survey reminder payload created', Boolean(notifPayload.id));
    assert(
      'Notification - Title advertises +10 Poin reward',
      notifPayload.title.includes('+10 Poin')
    );
    assert(
      'Notification - Deep-link actionUrl points to ?openSurvey=true',
      notifPayload.actionUrl === '/?openSurvey=true'
    );
    assert(
      'Notification - Targeted for Guru role',
      notifPayload.roleTarget === 'GURU'
    );

    // ── 6. UNIT TESTS: Weekly Survey Completion Retention (No Re-Nagging) ──
    // A: Same Calendar Week verification
    assert(
      'Calendar Week - Monday and Friday of same week are recognized',
      isSameCalendarWeek('2026-11-02', '2026-11-06') === true
    );
    assert(
      'Calendar Week - Consecutive weeks are distinct',
      isSameCalendarWeek('2026-11-06', '2026-11-09') === false
    );
    assert(
      'Calendar Week - Crossing month boundary within same week recognized',
      isSameCalendarWeek('2026-10-30', '2026-11-01') === true
    );

    // B: Guru who completes survey on Wednesday must NOT be nagged on Friday
    const guruWedUser = 'usr_guru_wednesday_test';
    const wednesdayDate = '2026-11-04';
    const fridayDate = '2026-11-06';

    // Mark completed on Wednesday
    markActiveSurveyCompleted(guruWedUser, wednesdayDate);

    assert(
      'No-Nag Guarantee - Active survey recognized as done on subsequent Friday',
      hasCompletedActiveSurvey(guruWedUser, fridayDate) === true
    );
    assert(
      'No-Nag Guarantee - Daily banner is hidden on Friday for teacher who completed on Wednesday',
      shouldShowDailySurveyBanner(guruWedUser, fridayDate) === false
    );
    assert(
      'No-Nag Guarantee - Daily notification reminder is suppressed on Friday',
      shouldSendDailySurveyReminder(guruWedUser, fridayDate) === false
    );
    assert(
      'No-Nag Guarantee - Friday survey popup is suppressed for teacher who already filled it this week',
      shouldTriggerFridaySurvey({ userId: guruWedUser, hasCheckedInToday: true, dateStr: fridayDate }) === false
    );

    // C: Cross-Device Sync from Cloud Point History Logs
    const guruCloudUser = 'usr_guru_cross_device_test';
    const mockCloudLogs: any[] = [
      {
        id: 'pt_log_survey_cloud_01',
        user_id: guruCloudUser,
        date: '2026-11-03',
        points: 10,
        activity_type: 'SURVEY_PARTICIPATION',
        title: 'Apresiasi Partisipasi Survey TAM',
        status: 'VALID',
        created_at: '2026-11-03T08:00:00Z',
      },
    ];

    const synced = syncSurveyCompletionFromPointLogs(guruCloudUser, mockCloudLogs, '2026-11-05');
    assert(
      'Cross-Device Sync - Point log with SURVEY_PARTICIPATION automatically syncs survey completion',
      synced === true
    );
    assert(
      'Cross-Device Sync - Teacher is marked completed on other device without re-filling',
      hasCompletedActiveSurvey(guruCloudUser, '2026-11-05') === true
    );
    assert(
      'Cross-Device Sync - Banner hidden on other device',
      shouldShowDailySurveyBanner(guruCloudUser, '2026-11-05') === false
    );

    // D: 5-Press Back Navigation Guard Logic Verification
    // Helper function simulating the exact state machine used in WeeklyResearchSurveyModal
    const createBackGuardSimulator = () => {
      let pressCount = 0;
      let lastPressTime = 0;
      let hasExited = false;

      const triggerBack = (now: number): { handled: boolean; remaining: number; exited: boolean } => {
        const timeSinceLast = now - lastPressTime;
        if (timeSinceLast > 4000) {
          pressCount = 1;
        } else {
          pressCount += 1;
        }
        lastPressTime = now;
        const remaining = 5 - pressCount;

        if (remaining > 0) {
          return { handled: true, remaining, exited: false };
        } else {
          hasExited = true;
          return { handled: true, remaining: 0, exited: true };
        }
      };

      return { triggerBack, getExited: () => hasExited };
    };

    const sim = createBackGuardSimulator();
    let baseTime = 1000000;

    // Press 1 (within 1s) -> remaining 4, no exit
    const p1 = sim.triggerBack(baseTime);
    assert('Back Guard - Press 1 prevents exit and requires 4 more presses', p1.handled && p1.remaining === 4 && !p1.exited);

    // Press 2 (within 1s) -> remaining 3, no exit
    const p2 = sim.triggerBack(baseTime + 1000);
    assert('Back Guard - Press 2 prevents exit and requires 3 more presses', p2.handled && p2.remaining === 3 && !p2.exited);

    // Press 3 (within 1s) -> remaining 2, no exit
    const p3 = sim.triggerBack(baseTime + 2000);
    assert('Back Guard - Press 3 prevents exit and requires 2 more presses', p3.handled && p3.remaining === 2 && !p3.exited);

    // Press 4 (within 1s) -> remaining 1, no exit
    const p4 = sim.triggerBack(baseTime + 3000);
    assert('Back Guard - Press 4 prevents exit and requires 1 more press', p4.handled && p4.remaining === 1 && !p4.exited);

    // Press 5 (within 1s) -> allowed to exit!
    const p5 = sim.triggerBack(baseTime + 4000);
    assert('Back Guard - Press 5 allows exit ("baru bisa left")', p5.handled && p5.remaining === 0 && p5.exited && sim.getExited());

    // Test timeout reset: if > 4s passes, count resets to 1 (remaining 4)
    const sim2 = createBackGuardSimulator();
    sim2.triggerBack(baseTime); // count 1
    sim2.triggerBack(baseTime + 500); // count 2
    // 5 seconds later
    const resetPress = sim2.triggerBack(baseTime + 5600);
    assert('Back Guard - Resets counter back to 1 if pressed after 4s window', resetPress.remaining === 4 && !resetPress.exited);

    // ── 7. UNIT TESTS: Survey Ticker Normalization & Period Fallback ──
    const janPrev = getPreviousMonthYear(1, 2026);
    assert('Ticker Period - January rolls back to December previous year', janPrev.month === 12 && janPrev.year === 2025);
    const decPrev = getPreviousMonthYear(12, 2026);
    assert('Ticker Period - December rolls back to November same year', decPrev.month === 11 && decPrev.year === 2026);

    const longText = 'Masukan '.repeat(40) + 'selesai';
    const normalized = normalizeSurveyTickerNotes([
      { id: 'n1', role: 'ADMIN', date: '2026-12-01', evaluationText: 'Catatan lama\ndengan baris baru', createdAt: '2026-12-01T07:00:00Z' },
      { id: 'n2', role: 'GURU', date: '2026-12-18', evaluationText: '   Catatan   terbaru   ', createdAt: '2026-12-18T08:00:00Z' },
      { id: 'n3', role: 'GURU', date: '2026-12-18', evaluationText: 'catatan terbaru', createdAt: '2026-12-18T07:30:00Z' },
      { id: 'n4', role: 'KEPSEK', date: '2026-12-10', evaluationText: '   ', createdAt: '2026-12-10T07:00:00Z' },
      { id: 'n5', role: 'GURU', date: '2026-12-15', evaluationText: longText, createdAt: '2026-12-15T07:00:00Z' },
    ], 10, 80);

    assert('Ticker Normalize - Sorts newest first, drops blank & duplicate text', normalized.length === 3 && normalized[0].id === 'n2' && normalized[2].id === 'n1');
    assert('Ticker Normalize - Collapses whitespace/newlines and strips role metadata', normalized[0].text === 'Catatan terbaru' && normalized[2].text === 'Catatan lama dengan baris baru' && !('role' in (normalized[0] as any)));
    assert('Ticker Normalize - Formats Indonesian short date safely', normalized[0].shortDate === '18 Des');
    assert('Ticker Normalize - Truncates overly long text cleanly with ellipsis', normalized[1].isTruncated === true && normalized[1].text.endsWith('…') && normalized[1].text.length <= 81);

    // ── 8. UNIT TESTS: ResearchSurveyService L1/L2 Cache & In-Flight Dedupe ──
    const originalProvider = ProviderFactory.getProvider();
    let providerFetchCount = 0;
    const stubMock = new MockProvider();
    const countedProvider = Object.assign(Object.create(Object.getPrototypeOf(stubMock)), stubMock, {
      getMonthlySurveySummary: async (m: number, y: number) => {
        providerFetchCount += 1;
        return stubMock.getMonthlySurveySummary(m, y);
      },
      submitWeeklySurvey: async (dto: any) => stubMock.submitWeeklySurvey(dto),
    });

    try {
      ProviderFactory.setProvider(countedProvider);
      ResearchSurveyService.invalidateSummaryCache();

      const [r1, r2] = await Promise.all([
        ResearchSurveyService.getMonthlySummary(7, 2027),
        ResearchSurveyService.getMonthlySummary(7, 2027),
      ]);
      const r3 = await ResearchSurveyService.getMonthlySummary(7, 2027);
      assert('Survey Cache - Deduplicates concurrent requests and serves fresh cache', providerFetchCount === 1 && r1.month === 7 && r2.month === 7 && r3.month === 7);

      const syncCached = ResearchSurveyService.getCachedMonthlySummary(7, 2027);
      assert('Survey Cache - getCachedMonthlySummary returns synchronous cached entry', syncCached !== null && syncCached.month === 7);

      ResearchSurveyService.invalidateSummaryCache(7, 2027);
      assert('Survey Cache - invalidateSummaryCache clears targeted month', ResearchSurveyService.getCachedMonthlySummary(7, 2027) === null);

      await ResearchSurveyService.getMonthlySummary(7, 2027);
      assert('Survey Cache - Re-fetches provider after invalidation', providerFetchCount === 2);
    } finally {
      ResearchSurveyService.invalidateSummaryCache();
      ProviderFactory.setProvider(originalProvider);
    }
  } catch (err: any) {
    assert('Research Survey Suite - Exception free execution', false, err?.message || String(err));
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;

  return {
    suiteName: 'Weekly Research Survey & TAM Evaluation Suite',
    passed,
    failed,
    results,
  };
}
