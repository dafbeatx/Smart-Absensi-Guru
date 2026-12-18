/**
 * SMART ABSENSI GURU - TEACHER POINT & GAMIFICATION ENGINE TEST SUITE
 * Unit tests verifying point recording, idempotency, history retrieval,
 * appreciation score accumulation, and dynamic discipline leaderboard ranking.
 */

import { MockProvider } from '../../providers/mock-provider.service';
import { TeacherPointReconciliationService } from '../teacher-point-reconciliation.service';
import { TeacherChallengeService } from '../teacher-challenge.service';
import {
  calculateTeacherAppreciationScore,
  getTeacherDisciplineLeaderboard,
  getDisciplinePeriodMetadata,
} from '../../utils/teacher-appreciation.utils';
import { evaluateDisciplinePeriodTiming, getTomorrowDateInJakarta } from '../../utils/time.utils';
import { generateExcellenceCertificateHTML } from '../../lib/certificate-generator.lib';
import { GroqAIService } from '../groq-ai.service';
import { repairUtf8Mojibake } from '../../utils/mojibake.utils';
import type {
  UserProfile,
  AttendanceRecord,
  TeacherPointLog,
  TeacherAppreciationScore,
  TeacherDutySchedule,
} from '../../types/database.types';

export const runTeacherPointsTestSuite = async (): Promise<{
  passed: number;
  failed: number;
  results: Array<{ testName: string; status: 'PASS' | 'FAIL'; details?: string }>;
}> => {
  const results: Array<{ testName: string; status: 'PASS' | 'FAIL'; details?: string }> = [];
  let passed = 0;
  let failed = 0;

  const assert = (testName: string, condition: boolean, details?: string) => {
    if (condition) {
      passed++;
      results.push({ testName, status: 'PASS', details });
    } else {
      failed++;
      results.push({ testName, status: 'FAIL', details: details || 'Assertion failed' });
    }
  };

  const provider = new MockProvider();
  const testUserId = 'usr-guru-test-points-1';
  const testDate = '2026-09-09';

  // 1. Record on-time attendance point (+15)
  try {
    const onTimeLog = await provider.recordTeacherPoint({
      user_id: testUserId,
      activity_type: 'CHECK_IN_ON_TIME',
      points: 15,
      title: 'Presensi Masuk Tepat Waktu',
      description: 'Presensi Masuk Tepat Waktu (+15 Poin)',
      date: testDate,
    });

    assert(
      'Point Engine: Record CHECK_IN_ON_TIME awards 15 points',
      onTimeLog !== null && onTimeLog.points === 15 && onTimeLog.activity_type === 'CHECK_IN_ON_TIME',
      `Got points: ${onTimeLog?.points}`
    );
  } catch (err: unknown) {
    assert('Point Engine: Record CHECK_IN_ON_TIME awards 15 points', false, String(err));
  }

  // 2. Idempotency check: Duplicate entry for the same user, date, activity should not duplicate
  try {
    const duplicateLog = await provider.recordTeacherPoint({
      user_id: testUserId,
      activity_type: 'CHECK_IN_ON_TIME',
      points: 15,
      title: 'Presensi Masuk Tepat Waktu',
      description: 'Presensi Masuk Tepat Waktu (Duplicate)',
      date: testDate,
    });

    const userHistory = await provider.getTeacherPointHistory(testUserId);
    const onTimeEntries = userHistory.filter(
      (l) => l.date === testDate && l.activity_type === 'CHECK_IN_ON_TIME'
    );

    assert(
      'Point Engine: Duplicate prevention (idempotency) ensures single entry per activity per day',
      duplicateLog !== null && onTimeEntries.length === 1,
      `Found ${onTimeEntries.length} on-time entries for ${testDate}`
    );
  } catch (err: unknown) {
    assert('Point Engine: Duplicate prevention', false, String(err));
  }

  // 3. Record duty piket point (+10) on the same day
  try {
    const piketLog = await provider.recordTeacherPoint({
      user_id: testUserId,
      activity_type: 'DUTY_PIKET',
      points: 10,
      title: 'Tugas Piket Harian',
      description: 'Tugas Piket Sekolah Terlaksana (+10 Poin)',
      date: testDate,
    });

    assert(
      'Point Engine: Record DUTY_PIKET awards 10 points',
      piketLog !== null && piketLog.points === 10 && piketLog.activity_type === 'DUTY_PIKET',
      `Got points: ${piketLog?.points}`
    );
  } catch (err: unknown) {
    assert('Point Engine: Record DUTY_PIKET awards 10 points', false, String(err));
  }

  // 4. Point history retrieval for specific user
  try {
    const userHistory = await provider.getTeacherPointHistory(testUserId);
    const totalUserPoints = userHistory.reduce((sum, l) => sum + l.points, 0);

    assert(
      'Point Engine: getTeacherPointHistory returns correct user logs and accumulated total',
      userHistory.length === 2 && totalUserPoints === 25,
      `Logs count: ${userHistory.length}, Total points: ${totalUserPoints}`
    );
  } catch (err: unknown) {
    assert('Point Engine: getTeacherPointHistory for specific user', false, String(err));
  }

  // 5. Point history retrieval for ALL users
  try {
    const allLogs = await provider.getTeacherPointHistory('ALL');
    const hasTestUserLogs = allLogs.some((l) => l.user_id === testUserId);

    assert(
      "Point Engine: getTeacherPointHistory('ALL') returns aggregated logs across all teachers",
      allLogs.length >= 2 && hasTestUserLogs,
      `Total all logs: ${allLogs.length}`
    );
  } catch (err: unknown) {
    assert("Point Engine: getTeacherPointHistory('ALL')", false, String(err));
  }

  // 6. calculateTeacherAppreciationScore with real pointHistory
  try {
    const sampleHistory: AttendanceRecord[] = [
      {
        id: 'att-1',
        user_id: testUserId,
        date: '2026-09-08',
        check_in_time: '06:45',
        check_out_time: null,
        status: 'HADIR',
        check_in_lat: -6.6131,
        check_in_lng: 106.8123,
        check_in_distance_meters: 10,
        verification_method: 'QR_GPS',
        attendance_source: 'QR',
        is_offline: false,
        created_at: '2026-09-08T06:45:00Z',
      },
      {
        id: 'att-2',
        user_id: testUserId,
        date: '2026-09-09',
        check_in_time: '07:05',
        check_out_time: null,
        status: 'TERLAMBAT',
        check_in_lat: -6.6131,
        check_in_lng: 106.8123,
        check_in_distance_meters: 10,
        verification_method: 'QR_GPS',
        attendance_source: 'QR',
        is_offline: false,
        created_at: '2026-09-09T07:05:00Z',
      },
    ];

    const samplePointLogs: TeacherPointLog[] = [
      {
        id: 'log-1',
        user_id: testUserId,
        activity_type: 'CHECK_IN_ON_TIME',
        points: 15,
        title: 'Tepat Waktu',
        description: 'Tepat Waktu',
        date: '2026-09-08',
        created_at: '2026-09-08T06:45:00Z',
      },
      {
        id: 'log-2',
        user_id: testUserId,
        activity_type: 'CHECK_IN_LATE',
        points: 5,
        title: 'Terlambat',
        description: 'Terlambat',
        date: '2026-09-09',
        created_at: '2026-09-09T07:05:00Z',
      },
      {
        id: 'log-3',
        user_id: testUserId,
        activity_type: 'DUTY_PIKET',
        points: 10,
        title: 'Piket',
        description: 'Piket',
        date: '2026-09-09',
        created_at: '2026-09-09T12:00:00Z',
      },
    ];

    const score = calculateTeacherAppreciationScore(
      sampleHistory,
      [],
      null,
      testUserId,
      samplePointLogs
    );

    assert(
      'Score Calculation: calculateTeacherAppreciationScore uses pointHistory logs for points and breakdowns',
      score.totalPoints === 30 &&
        score.hadirTepatWaktuCount === 1 &&
        score.terlambatCount === 1 &&
        score.piketCount === 1,
      `Calculated total: ${score.totalPoints}, onTimeCount: ${score.hadirTepatWaktuCount}, lateCount: ${score.terlambatCount}, piketCount: ${score.piketCount}`
    );
  } catch (err: unknown) {
    assert('Score Calculation: calculateTeacherAppreciationScore', false, String(err));
  }

  // 7. getTeacherDisciplineLeaderboard dynamic point aggregation
  try {
    const currentUser: UserProfile = {
      id: testUserId,
      full_name: 'Guru Penguji Teladan',
      role: 'GURU',
      position: 'Guru Matematika',
      nip: '198501012010011001',
      phone_number: '081234567890',
      avatar_url: null,
      is_active: true,
      created_at: '2026-01-01T00:00:00Z',
    };

    const mockScore: TeacherAppreciationScore = {
      totalPoints: 180,
      level: '🏆 Pendidik Teladan Utama',
      nextLevelPoints: 200,
      levelProgressPercent: 90,
      hadirTepatWaktuCount: 10,
      terlambatCount: 0,
      piketCount: 2,
      moodCheckinCount: 0,
      badges: [],
      pointHistory: [],
    };

    const logsForLeaderboard: TeacherPointLog[] = [
      {
        id: 'l-1',
        user_id: testUserId,
        activity_type: 'CHECK_IN_ON_TIME',
        points: 180,
        title: 'On-time total',
        description: 'On-time total',
        date: '2026-09-09',
        created_at: '2026-09-09T07:00:00Z',
      },
      {
        id: 'l-2',
        user_id: 'usr-guru-2',
        activity_type: 'CHECK_IN_ON_TIME',
        points: 80,
        title: 'Other teacher',
        description: 'Other teacher',
        date: '2026-09-09',
        created_at: '2026-09-09T07:00:00Z',
      },
    ];

    const leaderboard = getTeacherDisciplineLeaderboard(
      currentUser,
      mockScore,
      'CURRENT_MONTH',
      logsForLeaderboard
    );

    assert(
      'Leaderboard Engine: Aggregates points dynamically and ranks top teacher correctly',
      leaderboard.leaderboard.length > 0 &&
        leaderboard.currentUserRank === 1 &&
        leaderboard.topTeacher?.id === testUserId &&
        leaderboard.topTeacher?.totalPoints === 180,
      `Rank: ${leaderboard.currentUserRank}, Top: ${leaderboard.topTeacher?.name} (${leaderboard.topTeacher?.totalPoints} pts)`
    );
  } catch (err: unknown) {
    assert('Leaderboard Engine: Dynamic ranking', false, String(err));
  }

  // 8. TeacherPointReconciliationService: Reconcile attendance on 8 & 9 Sep into point history
  const reconUserId = 'usr-recon-teacher-test';
  try {
    const rawAttendances: AttendanceRecord[] = [
      {
        id: 'att-recon-1',
        user_id: reconUserId,
        date: '2026-09-08',
        status: 'HADIR',
        check_in_time: '07:15',
        check_out_time: '10:40',
        check_in_lat: -6.6131,
        check_in_lng: 106.8123,
        check_in_distance_meters: 10,
        verification_method: 'QR_GPS',
        attendance_source: 'QR',
        is_offline: false,
        created_at: '2026-09-08T07:15:00Z',
      },
      {
        id: 'att-recon-2',
        user_id: reconUserId,
        date: '2026-09-09',
        status: 'TERLAMBAT',
        check_in_time: '07:45',
        check_out_time: '13:00',
        check_in_lat: -6.6131,
        check_in_lng: 106.8123,
        check_in_distance_meters: 10,
        verification_method: 'QR_GPS',
        attendance_source: 'QR',
        is_offline: false,
        created_at: '2026-09-09T07:45:00Z',
      },
    ];

    const duties: TeacherDutySchedule[] = [
      {
        id: 'duty-tuesday',
        day_of_week: 2, // Tuesday = 2026-09-08
        teacher_id: reconUserId,
        teacher_name: 'Guru Recon',
        created_at: '2026-09-01T00:00:00Z',
      },
    ];

    const initialLogs: TeacherPointLog[] = [];

    const reconciledLogs = await TeacherPointReconciliationService.reconcilePoints(
      reconUserId,
      'Guru Recon',
      rawAttendances,
      initialLogs,
      duties
    );

    const hasOnTime08 = reconciledLogs.some((l) => l.date === '2026-09-08' && l.activity_type === 'CHECK_IN_ON_TIME');
    const hasCheckOut08 = reconciledLogs.some((l) => l.date === '2026-09-08' && l.activity_type === 'CHECK_OUT');
    const hasDuty08 = reconciledLogs.some((l) => l.date === '2026-09-08' && l.activity_type === 'DUTY_PIKET');
    const hasLate09 = reconciledLogs.some((l) => l.date === '2026-09-09' && l.activity_type === 'CHECK_IN_LATE');
    const hasCheckOut09 = reconciledLogs.some((l) => l.date === '2026-09-09' && l.activity_type === 'CHECK_OUT');

    const totalReconPoints = reconciledLogs.reduce((sum, l) => sum + l.points, 0);

    assert(
      'Reconciliation Engine: Automatically creates point logs for 8-9 September (On-Time, Late, Check-Out, Piket)',
      hasOnTime08 && hasCheckOut08 && hasDuty08 && hasLate09 && hasCheckOut09 && totalReconPoints === 50,
      `Reconciled ${reconciledLogs.length} logs with ${totalReconPoints} pts (expected 50 pts: 15+10+10 + 5+10)`
    );

    // 9. Idempotency test: Re-running reconciliation does NOT duplicate records
    const secondPassLogs = await TeacherPointReconciliationService.reconcilePoints(
      reconUserId,
      'Guru Recon',
      rawAttendances,
      reconciledLogs,
      duties
    );

    assert(
      'Reconciliation Engine: Re-running reconciliation is idempotent and produces zero duplicate entries',
      secondPassLogs.length === reconciledLogs.length,
      `Pass 1: ${reconciledLogs.length} logs, Pass 2: ${secondPassLogs.length} logs`
    );
  } catch (err: unknown) {
    assert('Reconciliation Engine: Automatic reconciliation', false, String(err));
  }

  // 10. TeacherChallengeService - calculateStreak
  try {
    const makeAtt = (id: string, date: string, time: string): AttendanceRecord => ({
      id,
      user_id: testUserId,
      date,
      status: 'HADIR',
      check_in_time: time,
      check_out_time: '13:00:00',
      check_in_lat: -6.6131,
      check_in_lng: 106.8123,
      check_in_distance_meters: 10,
      verification_method: 'QR_GPS',
      attendance_source: 'QR',
      is_offline: false,
      created_at: `${date}T${time}Z`,
    });

    const streakAttendances: AttendanceRecord[] = [
      makeAtt('att-s1', '2026-09-09', '07:15:00'),
      makeAtt('att-s2', '2026-09-08', '07:20:00'),
      makeAtt('att-s3', '2026-09-07', '07:10:00'),
    ];

    const streakResult = TeacherChallengeService.calculateStreak(streakAttendances);

    assert(
      'Challenge Engine: calculateStreak correctly computes on-time streak',
      streakResult.currentStreak >= 3 && streakResult.longestStreak >= 3,
      `Got currentStreak: ${streakResult.currentStreak}, longestStreak: ${streakResult.longestStreak}`
    );
  } catch (err: unknown) {
    assert('Challenge Engine: calculateStreak', false, String(err));
  }

  // 11. TeacherChallengeService - getDailyQuests
  try {
    const todayAtt: AttendanceRecord = {
      id: 'att-today',
      user_id: testUserId,
      date: '2026-09-09',
      status: 'HADIR',
      check_in_time: '07:12:00',
      check_out_time: '13:05:00',
      check_in_lat: -6.6131,
      check_in_lng: 106.8123,
      check_in_distance_meters: 10,
      verification_method: 'QR_GPS',
      attendance_source: 'QR',
      is_offline: false,
      created_at: '2026-09-09T07:12:00Z',
    };

    const quests = TeacherChallengeService.getDailyQuests(todayAtt, true);
    const morningQuest = quests.find((q) => q.id === 'quest_morning_on_time');
    const checkoutQuest = quests.find((q) => q.id === 'quest_tuntas_bertugas');
    const piketQuest = quests.find((q) => q.id === 'quest_piket_day');
    const defaultMoodQuest = quests.find((q) => q.id === 'quest_mood_checkin');
    const defaultComplaintQuest = quests.find((q) => q.id === 'quest_complaint_feedback');

    assert(
      'Challenge Engine: getDailyQuests marks completed morning, checkout, and piket quests',
      morningQuest?.status === 'COMPLETED' &&
        checkoutQuest?.status === 'COMPLETED' &&
        piketQuest?.status === 'COMPLETED' &&
        defaultMoodQuest?.status === 'PENDING' &&
        defaultComplaintQuest?.status === 'PENDING',
      `morning: ${morningQuest?.status}, checkout: ${checkoutQuest?.status}, piket: ${piketQuest?.status}, mood: ${defaultMoodQuest?.status}`
    );

    // Test with engagement completed
    const engagementQuests = TeacherChallengeService.getDailyQuests(todayAtt, true, {
      hasFilledMood: true,
      hasSubmittedComplaint: true,
      hasAwardedMerit: true,
      hasRecordedDemerit: true,
    });
    const completedMood = engagementQuests.find((q) => q.id === 'quest_mood_checkin');
    const completedComplaint = engagementQuests.find((q) => q.id === 'quest_complaint_feedback');
    const completedMerit = engagementQuests.find((q) => q.id === 'quest_student_merit');
    const completedDemerit = engagementQuests.find((q) => q.id === 'quest_student_demerit');

    assert(
      'Challenge Engine: Engagement quests reward 5 PTS each and mark completed when active',
      completedMood?.status === 'COMPLETED' &&
        completedMood?.rewardPoints === 5 &&
        completedComplaint?.status === 'COMPLETED' &&
        completedComplaint?.rewardPoints === 5 &&
        completedMerit?.status === 'COMPLETED' &&
        completedMerit?.rewardPoints === 5 &&
        completedDemerit?.status === 'COMPLETED' &&
        completedDemerit?.rewardPoints === 5,
      `mood: ${completedMood?.status} (${completedMood?.rewardPoints}), merit: ${completedMerit?.status}`
    );
  } catch (err: unknown) {
    assert('Challenge Engine: getDailyQuests', false, String(err));
  }

  // 12. TeacherChallengeService - generateNightlyMotivation (Duolingo Style)
  try {
    const testUser: UserProfile = {
      id: testUserId,
      full_name: 'Dafa Maulana, S.Pd',
      role: 'GURU',
      position: 'Guru TI',
      nip: '199001012015011001',
      phone_number: '081234567890',
      avatar_url: null,
      is_active: true,
      created_at: '2026-01-01T00:00:00Z',
    };

    const testScore: TeacherAppreciationScore = {
      totalPoints: 55,
      level: '🥈 Level 2: Pendidik Berdedikasi',
      nextLevelPoints: 65,
      levelProgressPercent: 50,
      hadirTepatWaktuCount: 3,
      terlambatCount: 1,
      piketCount: 1,
      moodCheckinCount: 0,
      badges: [],
      pointHistory: [],
    };

    const motivation = TeacherChallengeService.generateNightlyMotivation(
      testUser,
      {
        currentStreak: 5,
        longestStreak: 5,
        isStreakActiveToday: true,
        streakDaysThisWeek: [],
        streakStatusLabel: '🔥 Streak Mingguan Membara!',
      },
      testScore,
      2,
      'Widianingsih, S.Si'
    );

    assert(
      'Challenge Engine: generateNightlyMotivation outputs compelling Duolingo-style streak message',
      motivation.title.includes('🔥') && motivation.type === 'STREAK_PRESERVATION' && Boolean(motivation.callToAction),
      `Generated: ${motivation.title} | CallToAction: ${motivation.callToAction}`
    );

    // 12b. Nightly motivation suppression on holidays / off-days
    const tomorrowDateStr = getTomorrowDateInJakarta();
    assert(
      'Challenge Engine: getTomorrowDateInJakarta returns valid YYYY-MM-DD string',
      /^\d{4}-\d{2}-\d{2}$/.test(tomorrowDateStr),
      `Tomorrow date: ${tomorrowDateStr}`
    );

    // Test with explicit holiday for tomorrow
    const mockHolidays = [
      {
        date: tomorrowDateStr,
        name: 'Hari Libur Uji Coba',
        is_holiday: true,
      },
    ];

    const isOffTomorrow = TeacherChallengeService.isTomorrowOff(null, mockHolidays);
    assert(
      'Challenge Engine: isTomorrowOff returns true when tomorrow is in holiday calendar',
      isOffTomorrow === true,
      `isOffTomorrow: ${isOffTomorrow}`
    );

    // When suppressIfHoliday is active and tomorrow is an off-day, generateNightlyMotivation returns null
    const suppressedMotivation = TeacherChallengeService.generateNightlyMotivation(
      testUser,
      {
        currentStreak: 5,
        longestStreak: 5,
        isStreakActiveToday: true,
        streakDaysThisWeek: [],
        streakStatusLabel: '🔥 Streak Mingguan Membara!',
      },
      testScore,
      2,
      'Widianingsih, S.Si',
      { suppressIfHoliday: true, isTomorrowOff: true }
    );

    assert(
      'Challenge Engine: generateNightlyMotivation returns null when tomorrow is off-day / holiday',
      suppressedMotivation === null,
      `Suppressed motivation: ${JSON.stringify(suppressedMotivation)}`
    );

    // Nightly notification evaluation gracefully skips when tomorrow is holiday
    TeacherChallengeService.evaluateNightlyChallengeNotification(
      testUser,
      {
        currentStreak: 5,
        longestStreak: 5,
        isStreakActiveToday: true,
        streakDaysThisWeek: [],
        streakStatusLabel: '🔥 Streak Mingguan Membara!',
      },
      testScore,
      1,
      undefined,
      { isTomorrowOff: true }
    );
    assert(
      'Challenge Engine: evaluateNightlyChallengeNotification aborts silently without error when tomorrow is holiday',
      true,
      'Passed guard'
    );
  } catch (err: unknown) {
    assert('Challenge Engine: generateNightlyMotivation', false, String(err));
  }

  // 13. Certificate Template Specification Guard
  try {
    const certHtmlRank1 = generateExcellenceCertificateHTML({
      recipientName: 'Dafa Maulana, S.Pd',
      recipientNipOrNpp: '', // Empty: must fallback to '-'
      recipientPosition: 'Guru TI',
      periodMonthYear: 'September 2026',
      rank: 1,
    });

    const certHtmlRank2 = generateExcellenceCertificateHTML({
      recipientName: 'Widianingsih, S.Si',
      recipientNipOrNpp: '199203112020022006',
      recipientPosition: 'Guru Mapel IPA',
      periodMonthYear: 'September 2026',
      rank: 2,
    });

    const hasNoYayasan = !certHtmlRank1.includes('YAYASAN AS SALAAM & AL-ITTIHADIYAH');
    const hasCorrectSchool = certHtmlRank1.includes('SMP TERPADU AL-ITTIHADIYAH &amp; SMA TERPADU AS SALAAM');
    const hasHyphenForMissingNip = certHtmlRank1.includes('>- •') || certHtmlRank1.includes('>-<') || certHtmlRank1.includes('- • Guru TI');
    const hasNoPrivileges = !certHtmlRank1.includes('Prioritas pemilihan jadwal piket');
    const hasRank2Silver = certHtmlRank2.includes('TOP #2') && certHtmlRank2.includes('Juara 2 Disiplin');
    const hasNoAutoSignature = !certHtmlRank1.includes('digital-stamp') && !certHtmlRank1.includes('sig-handwritten');

    assert(
      'Certificate Engine: Correct school header, NPP fallback to -, no privileges, empty sig-space for wet signature, and supports Ranks 1-3',
      hasNoYayasan && hasCorrectSchool && hasHyphenForMissingNip && hasNoPrivileges && hasRank2Silver && hasNoAutoSignature,
      `noYayasan: ${hasNoYayasan}, correctSchool: ${hasCorrectSchool}, hyphenNip: ${hasHyphenForMissingNip}, noPrivileges: ${hasNoPrivileges}, rank2: ${hasRank2Silver}, noAutoSig: ${hasNoAutoSignature}`
    );
  } catch (err: unknown) {
    assert('Certificate Engine: Specification Guard', false, String(err));
  }

  // 14. GroqAIService - refinePrincipalRewardProposal
  try {
    const rawInput = 'voucher blanja 300rb dan bngkisan kluarga';
    const result = await GroqAIService.refinePrincipalRewardProposal({
      rawRewardText: rawInput,
      teacherName: 'Dafa Maulana, S.Pd',
      totalPoints: 85,
      monthName: 'September 2026',
    });

    const hasPolished = Boolean(result.polishedText) && result.polishedText.length > rawInput.length;
    const fixedTypo = result.polishedText.toLowerCase().includes('belanja') && result.polishedText.toLowerCase().includes('keluarga');

    assert(
      'AI Reward Engine: refinePrincipalRewardProposal fixes typos and polishes executive phrasing',
      hasPolished && fixedTypo,
      `Polished: ${result.polishedText} | Summary: ${result.summary}`
    );
  } catch (err: unknown) {
    assert('AI Reward Engine: refinePrincipalRewardProposal', false, String(err));
  }

  // 15. Early Bird (≤ 07:00 WIB), Streak Bonus, and 5-Tier Deterministic Tie-Breaker Guard
  try {
    const userA: UserProfile = {
      id: 'usr_tie_a',
      full_name: 'Guru A Tie Test',
      role: 'GURU',
      position: 'Guru Fisika',
      nip: '198501012010011010',
      phone_number: '081234567891',
      avatar_url: null,
      is_active: true,
      created_at: '2026-01-01T00:00:00Z',
    };

    // User A and User B both have 100 points, both have 5 on-time check-ins, 0 late.
    // But User A has 1 Early Bird (≤ 07:00) bonus, User B has 0 Early Bird.
    // Tie-breaker rule 3 must rank User A above User B!
    const tieLogs: TeacherPointLog[] = [
      // User A (100 pts)
      { id: 't-a1', user_id: 'usr_tie_a', activity_type: 'CHECK_IN_ON_TIME', points: 75, date: '2026-09-09', created_at: '2026-09-09T07:00:00Z' },
      { id: 't-a2', user_id: 'usr_tie_a', activity_type: 'CHECK_IN_ON_TIME', points: 0, date: '2026-09-08', created_at: '2026-09-08T07:00:00Z' },
      { id: 't-a3', user_id: 'usr_tie_a', activity_type: 'CHECK_IN_ON_TIME', points: 0, date: '2026-09-07', created_at: '2026-09-07T07:00:00Z' },
      { id: 't-a4', user_id: 'usr_tie_a', activity_type: 'CHECK_IN_ON_TIME', points: 0, date: '2026-09-04', created_at: '2026-09-04T07:00:00Z' },
      { id: 't-a5', user_id: 'usr_tie_a', activity_type: 'CHECK_IN_ON_TIME', points: 0, date: '2026-09-03', created_at: '2026-09-03T07:00:00Z' },
      { id: 't-a6', user_id: 'usr_tie_a', activity_type: 'EARLY_BIRD_BONUS', points: 5, date: '2026-09-09', created_at: '2026-09-09T06:55:00Z' },
      { id: 't-a7', user_id: 'usr_tie_a', activity_type: 'CHECK_OUT', points: 20, date: '2026-09-09', created_at: '2026-09-09T13:00:00Z' },

      // User B (usr_guru_009 / Widia - 100 pts, but 0 Early Bird bonus)
      { id: 't-b1', user_id: 'usr_guru_009', activity_type: 'CHECK_IN_ON_TIME', points: 75, date: '2026-09-09', created_at: '2026-09-09T07:15:00Z' },
      { id: 't-b2', user_id: 'usr_guru_009', activity_type: 'CHECK_IN_ON_TIME', points: 0, date: '2026-09-08', created_at: '2026-09-08T07:15:00Z' },
      { id: 't-b3', user_id: 'usr_guru_009', activity_type: 'CHECK_IN_ON_TIME', points: 0, date: '2026-09-07', created_at: '2026-09-07T07:15:00Z' },
      { id: 't-b4', user_id: 'usr_guru_009', activity_type: 'CHECK_IN_ON_TIME', points: 0, date: '2026-09-04', created_at: '2026-09-04T07:15:00Z' },
      { id: 't-b5', user_id: 'usr_guru_009', activity_type: 'CHECK_IN_ON_TIME', points: 0, date: '2026-09-03', created_at: '2026-09-03T07:15:00Z' },
      { id: 't-b6', user_id: 'usr_guru_009', activity_type: 'CHECK_OUT', points: 25, date: '2026-09-09', created_at: '2026-09-09T13:00:00Z' },
    ];

    const scoreA: TeacherAppreciationScore = {
      totalPoints: 100,
      level: '🏆 Pendidik Teladan Utama',
      nextLevelPoints: 150,
      levelProgressPercent: 100,
      hadirTepatWaktuCount: 5,
      terlambatCount: 0,
      piketCount: 0,
      earlyBirdCount: 1,
      streakCount: 0,
      moodCheckinCount: 0,
      badges: [],
      pointHistory: [],
    };

    const boardResult = getTeacherDisciplineLeaderboard(userA, scoreA, 'CURRENT_MONTH', tieLogs);

    const rankUserA = boardResult.leaderboard.find((t) => t.id === 'usr_tie_a')?.rank;
    const rankUserB = boardResult.leaderboard.find((t) => t.id === 'usr_guru_009')?.rank;

    const tieBreakerPassed = Boolean(rankUserA && rankUserB && rankUserA < rankUserB);

    assert(
      'Tie-Breaker Engine: Equal points resolved by Early Bird bonus count (rankUserA < rankUserB)',
      tieBreakerPassed,
      `User A (1 Early Bird) Rank: ${rankUserA}, User B (0 Early Bird) Rank: ${rankUserB}`
    );

    // Anti-Tie Engine: Equal points resolved by earlier arrival time (avgCheckInMinutes)
    const teacherA = { id: 'usr_t_early', full_name: 'Guru Fajar Utama' } as any;
    const teacherB = { id: 'usr_t_standard', full_name: 'Guru Standar Siang' } as any;
    const samePointLogs: TeacherPointLog[] = [
      // Guru A (100 pts, rata-rata 06:40 WIB)
      { id: 'ea1', user_id: 'usr_t_early', activity_type: 'CHECK_IN_ON_TIME', points: 50, date: '2026-09-01', description: 'Tercatat hadir pada pukul 06:40 via QR', status: 'VALID', created_at: '2026-09-01T06:40:00Z' },
      { id: 'ea2', user_id: 'usr_t_early', activity_type: 'CHECK_IN_ON_TIME', points: 50, date: '2026-09-02', description: 'Tercatat hadir pada pukul 06:40 via QR', status: 'VALID', created_at: '2026-09-02T06:40:00Z' },
      // Guru B (100 pts, rata-rata 07:15 WIB)
      { id: 'eb1', user_id: 'usr_t_standard', activity_type: 'CHECK_IN_ON_TIME', points: 50, date: '2026-09-01', description: 'Tercatat hadir pada pukul 07:15 via QR', status: 'VALID', created_at: '2026-09-01T07:15:00Z' },
      { id: 'eb2', user_id: 'usr_t_standard', activity_type: 'CHECK_IN_ON_TIME', points: 50, date: '2026-09-02', description: 'Tercatat hadir pada pukul 07:15 via QR', status: 'VALID', created_at: '2026-09-02T07:15:00Z' },
    ];

    const antiTieResult = getTeacherDisciplineLeaderboard(null, null, 'CURRENT_MONTH', samePointLogs, [teacherA, teacherB], {
      targetYearMonth: '2026-09',
      mode: 'PRODUCTION',
    });

    const earlyRank = antiTieResult.leaderboard.find((t) => t.id === 'usr_t_early');
    const stdRank = antiTieResult.leaderboard.find((t) => t.id === 'usr_t_standard');

    assert(
      'Anti-Tie Engine: Equal points resolved by earlier arrival time (avgCheckInMinutes)',
      earlyRank !== undefined && stdRank !== undefined && earlyRank.rank < stdRank.rank && earlyRank.isTie !== true,
      `Early Rank: ${earlyRank?.rank} (${earlyRank?.avgCheckInFormatted}), Std Rank: ${stdRank?.rank} (${stdRank?.avgCheckInFormatted})`
    );
  } catch (err: unknown) {
    assert('Tie-Breaker Engine: Guard', false, String(err));
  }

  // 16. Discipline Period Timing & End-of-Month Certificate Visibility Protocol
  try {
    // A. Tengah bulan (9 September 2026): Piagam belum boleh terbit
    const midMonthDate = new Date(2026, 8, 9, 10, 0, 0); // 9 Sep 2026 (0-indexed month 8 = Sep)
    const midMonthTiming = evaluateDisciplinePeriodTiming(midMonthDate, 2026, 9);

    assert(
      'Discipline Period Timing: Mid-month date (9 Sep) correctly evaluated as NOT end of month',
      midMonthTiming.isEndOfMonth === false &&
        midMonthTiming.currentDay === 9 &&
        midMonthTiming.totalDaysInMonth === 30 &&
        midMonthTiming.daysRemainingInMonth === 21,
      `isEndOfMonth: ${midMonthTiming.isEndOfMonth}, day: ${midMonthTiming.currentDay}, remaining: ${midMonthTiming.daysRemainingInMonth}`
    );

    // B. Akhir bulan berjalan (29 September 2026): Piagam boleh terbit
    const endMonthDate = new Date(2026, 8, 29, 10, 0, 0); // 29 Sep 2026
    const endMonthTiming = evaluateDisciplinePeriodTiming(endMonthDate, 2026, 9);

    assert(
      'Discipline Period Timing: End-of-month date (29 Sep) correctly evaluated as end of month',
      endMonthTiming.isEndOfMonth === true && endMonthTiming.isNaturalEndOfMonth === true,
      `isEndOfMonth: ${endMonthTiming.isEndOfMonth}, isNatural: ${endMonthTiming.isNaturalEndOfMonth}`
    );

    // C. Bulan lampau yang sudah selesai (Agustus 2026 dilihat saat 9 Sep 2026)
    const pastMonthTiming = evaluateDisciplinePeriodTiming(midMonthDate, 2026, 8);

    assert(
      'Discipline Period Timing: Past month (August) automatically treated as completed end-of-month',
      pastMonthTiming.isEndOfMonth === true && pastMonthTiming.isPastMonth === true,
      `isEndOfMonth: ${pastMonthTiming.isEndOfMonth}, isPastMonth: ${pastMonthTiming.isPastMonth}`
    );

    // D. Business Rule: Piagam HANYA boleh ditampilkan jika isEndOfMonth && (rank 1 s/d 3)
    // Non-podium (rank 4 ke bawah) TIDAK mendapatkan piagam, melainkan apresiasi & semangat.
    const canShowCertificate = (rank: number, isEndOfMonth: boolean) => {
      return isEndOfMonth && rank >= 1 && rank <= 3;
    };

    const midMonthRank1 = canShowCertificate(1, midMonthTiming.isEndOfMonth);
    const endMonthRank1 = canShowCertificate(1, endMonthTiming.isEndOfMonth);
    const endMonthRank3 = canShowCertificate(3, endMonthTiming.isEndOfMonth);
    const endMonthRank4 = canShowCertificate(4, endMonthTiming.isEndOfMonth);

    assert(
      'Certificate Visibility Rule: Mid-month Rank 1 cannot see certificate (hidden until end of month)',
      midMonthRank1 === false,
      `midMonthRank1: ${midMonthRank1}`
    );

    assert(
      'Certificate Visibility Rule: End-of-month Top 3 can see certificate, while Rank 4+ receives encouragement only',
      endMonthRank1 === true && endMonthRank3 === true && endMonthRank4 === false,
      `endMonthRank1: ${endMonthRank1}, endMonthRank3: ${endMonthRank3}, endMonthRank4: ${endMonthRank4}`
    );
  } catch (err: unknown) {
    assert('Discipline Period Timing: Guard', false, String(err));
  }

  // 17. Leaderboard Synchronization: Admin / Kepsek views do NOT overwrite user points to 0
  try {
    const adminUser: UserProfile = {
      id: 'usr_admin_001',
      full_name: 'Dafa Maulana, S.Pd',
      role: 'ADMIN',
      position: 'Guru Mapel Informatika',
      nip: null,
      phone_number: '081234567890',
      avatar_url: null,
      is_active: true,
      created_at: '2026-01-01T00:00:00Z',
    };

    // Saat Admin melihat leaderboard tanpa currentUserScore (null/undefined)
    const adminLeaderboard = getTeacherDisciplineLeaderboard(
      adminUser,
      null,
      'CURRENT_MONTH'
    );

    const dafaInAdmin = adminLeaderboard.leaderboard.find((t) => t.id === 'usr_admin_001');

    assert(
      'Leaderboard Synchronization: Admin viewing leaderboard preserves teacher points (> 0) without blind 0 overwrite',
      dafaInAdmin !== undefined && dafaInAdmin.totalPoints === 275,
      `Dafa totalPoints in Admin view: ${dafaInAdmin?.totalPoints}`
    );

    // Saat Kepsek melihat leaderboard
    const kepsekLeaderboard = getTeacherDisciplineLeaderboard(
      null,
      null,
      'CURRENT_MONTH'
    );
    const topTeacherInKepsek = kepsekLeaderboard.topTeacher;

    assert(
      'Leaderboard Synchronization: Kepsek view has accurate Champion points',
      topTeacherInKepsek !== undefined && topTeacherInKepsek !== null && topTeacherInKepsek.totalPoints === 385,
      `Kepsek top teacher: ${topTeacherInKepsek?.name} (${topTeacherInKepsek?.totalPoints} pts)`
    );

    // Batch reconciliation for all teachers
    const batchReconciledLogs = await TeacherPointReconciliationService.reconcileAllTeachers();
    assert(
      'Reconciliation Engine: reconcileAllTeachers executes cleanly without errors',
      Array.isArray(batchReconciledLogs) && batchReconciledLogs.length > 0,
      `Total reconciled logs: ${batchReconciledLogs.length}`
    );
  } catch (err: unknown) {
    assert('Leaderboard Synchronization & Batch Reconciliation', false, String(err));
  }

  // 19. Leaderboard Tier Hierarchy: Only Juara 1 is Teladan Utama
  try {
    const currentLeaderboard = getTeacherDisciplineLeaderboard(null, null, 'CURRENT_MONTH');
    const items = currentLeaderboard.leaderboard;

    const rank1 = items.find((t) => t.rank === 1);
    const rank2 = items.find((t) => t.rank === 2);
    const rank3 = items.find((t) => t.rank === 3);
    const rank4 = items.find((t) => t.rank === 4);
    const rank6 = items.find((t) => t.rank === 6);
    const rank7 = items.find((t) => t.rank === 7);
    const cutiTeacher = items.find((t) => t.totalPoints === 0 || t.level.includes('Cuti'));

    // Count how many teachers have '🏆 Super Disiplin'
    const superDisiplinCount = items.filter((t) => t.level.includes('Super Disiplin')).length;

    assert(
      'Leaderboard Tier Hierarchy: Only exactly Rank 1 receives "🏆 Super Disiplin"',
      superDisiplinCount === 1 && rank1?.level === '🏆 Super Disiplin',
      `Super Disiplin count: ${superDisiplinCount}, Rank 1: ${rank1?.name} (${rank1?.level})`
    );

    assert(
      'Leaderboard Tier Hierarchy: Rank 2 receives "🥈 Sangat Disiplin" and Rank 3 receives "🥉 Disiplin"',
      rank2?.level === '🥈 Sangat Disiplin' && rank3?.level === '🥉 Disiplin',
      `Rank 2: ${rank2?.level}, Rank 3: ${rank3?.level}`
    );

    assert(
      'Leaderboard Tier Hierarchy: Rank 4 receives "🎖️ Cukup Disiplin" and Rank 6 receives "🛡️ Berdedikasi Aktif"',
      rank4?.level === '🎖️ Cukup Disiplin' && rank6?.level === '🛡️ Berdedikasi Aktif',
      `Rank 4: ${rank4?.level}, Rank 6: ${rank6?.level}`
    );

    assert(
      'Leaderboard Tier Hierarchy: Rank 7 receives distinct "🌟 Berkomitmen Kuat"',
      rank7?.level === '🌟 Berkomitmen Kuat',
      `Rank 7: ${rank7?.level}`
    );

    assert(
      'Leaderboard Tier Hierarchy: Teacher with 0 points receives "🏖️ Sedang Cuti Resmi"',
      cutiTeacher?.level === '🏖️ Sedang Cuti Resmi',
      `Cuti Teacher (${cutiTeacher?.name}): ${cutiTeacher?.level}`
    );

    // Also verify previous month leaderboard tier hierarchy
    const prevLeaderboard = getTeacherDisciplineLeaderboard(null, null, 'PREVIOUS_MONTH');
    const prevSuperCount = prevLeaderboard.leaderboard.filter((t) => t.level.includes('Super Disiplin')).length;
    assert(
      'Leaderboard Tier Hierarchy: Previous Month also strictly reserves Super Disiplin for Juara 1',
      prevSuperCount === 1 && prevLeaderboard.leaderboard[0].level === '🏆 Super Disiplin',
      `Prev month Super Disiplin count: ${prevSuperCount}, Top: ${prevLeaderboard.leaderboard[0].name}`
    );
  } catch (err: unknown) {
    assert('Leaderboard Tier Hierarchy: Guard', false, String(err));
  }

  // 36. Verification of Avatar Matching in Leaderboard
  try {
    const mockRegisteredTeachers: UserProfile[] = [
      {
        id: 'usr_guru_002',
        full_name: 'Muhammad Iqbal Gustiawan, S.Pd., G.r',
        nip: null,
        position: 'Wakasek Sarana dan Prasarana',
        role: 'GURU',
        phone_number: '08123456789',
        avatar_url: 'https://example.com/photos/iqbal_avatar.jpg',
        is_active: true,
        created_at: '2024-01-01',
      },
    ];

    const lbWithAvatars = getTeacherDisciplineLeaderboard(
      null,
      null,
      'CURRENT_MONTH',
      undefined,
      mockRegisteredTeachers
    );

    const matchedTeacher = lbWithAvatars.leaderboard.find((t) =>
      t.id === 'usr_guru_002'
    );

    assert(
      'Leaderboard Avatar Matching: Correctly maps avatar_url from registered teachers into leaderboard',
      matchedTeacher !== undefined && matchedTeacher.avatar_url === 'https://example.com/photos/iqbal_avatar.jpg',
      `Matched teacher avatar_url: ${matchedTeacher?.avatar_url}`
    );
  } catch (err: unknown) {
    assert('Leaderboard Avatar Matching: Guard', false, String(err));
  }

  // 37. Leaderboard Strict Points Numeric Ordering (250 pts vs 200 pts Placement Integrity)
  try {
    const orderingLogs: TeacherPointLog[] = [
      {
        id: 'log_alpha_1',
        user_id: 'usr_alpha_250',
        date: '2026-09-09',
        points: 250,
        activity_type: 'CHECK_IN_ON_TIME',
        title: 'Akumulasi Poin Kehadiran',
        created_at: '2026-09-09T07:00:00.000Z',
      },
      {
        id: 'log_beta_1',
        user_id: 'usr_beta_200',
        date: '2026-09-09',
        points: 200,
        activity_type: 'CHECK_IN_ON_TIME',
        title: 'Akumulasi Poin Kehadiran',
        created_at: '2026-09-09T07:05:00.000Z',
      },
      {
        id: 'log_gamma_1',
        user_id: 'usr_gamma_180',
        date: '2026-09-09',
        points: 180,
        activity_type: 'CHECK_IN_ON_TIME',
        title: 'Akumulasi Poin Kehadiran',
        created_at: '2026-09-09T07:10:00.000Z',
      },
      {
        id: 'log_delta_1',
        user_id: 'usr_delta_150',
        date: '2026-09-09',
        points: 150,
        activity_type: 'CHECK_IN_ON_TIME',
        title: 'Akumulasi Poin Kehadiran',
        created_at: '2026-09-09T07:15:00.000Z',
      },
    ];

    const registeredTeachers: UserProfile[] = [
      {
        id: 'usr_alpha_250',
        full_name: 'Guru Alpha (250 Poin)',
        role: 'GURU',
        position: 'Guru Matematika',
        nip: '19850101001',
        phone_number: '0811111111',
        avatar_url: null,
        is_active: true,
        created_at: '2026-01-01',
      },
      {
        id: 'usr_beta_200',
        full_name: 'Guru Beta (200 Poin)',
        role: 'GURU',
        position: 'Guru Fisika',
        nip: '19850101002',
        phone_number: '0811111112',
        avatar_url: null,
        is_active: true,
        created_at: '2026-01-01',
      },
      {
        id: 'usr_gamma_180',
        full_name: 'Guru Gamma (180 Poin)',
        role: 'GURU',
        position: 'Guru Kimia',
        nip: '19850101003',
        phone_number: '0811111113',
        avatar_url: null,
        is_active: true,
        created_at: '2026-01-01',
      },
      {
        id: 'usr_delta_150',
        full_name: 'Guru Delta (150 Poin)',
        role: 'GURU',
        position: 'Guru Biologi',
        nip: '19850101004',
        phone_number: '0811111114',
        avatar_url: null,
        is_active: true,
        created_at: '2026-01-01',
      },
    ];

    const result = getTeacherDisciplineLeaderboard(
      null,
      null,
      'CURRENT_MONTH',
      orderingLogs,
      registeredTeachers
    );

    const rankAlpha = result.leaderboard.find((t) => t.id === 'usr_alpha_250')?.rank;
    const rankBeta = result.leaderboard.find((t) => t.id === 'usr_beta_200')?.rank;
    const rankGamma = result.leaderboard.find((t) => t.id === 'usr_gamma_180')?.rank;
    const rankDelta = result.leaderboard.find((t) => t.id === 'usr_delta_150')?.rank;

    assert(
      'Placement Integrity: Guru dengan 250 poin strictly Juara 1 dan lebih tinggi dari guru 200 poin',
      rankAlpha === 1 && rankBeta === 2,
      `Rank Alpha (250 pts): ${rankAlpha}, Rank Beta (200 pts): ${rankBeta}`
    );

    assert(
      'Placement Integrity: Guru dengan 200 poin TIDAK PERNAH salah posisi menjadi Juara 3 saat 250 & 200 ada di daftar',
      rankBeta !== 3 && rankBeta === 2 && rankGamma === 3 && (rankDelta === 4 || rankDelta === 5),
      `Rank Beta: ${rankBeta} (expected 2), Rank Gamma: ${rankGamma} (expected 3), Rank Delta: ${rankDelta} (expected 4 or 5)`
    );

    assert(
      'Placement Integrity: Peringkat berurutan ketat berdasarkan poin (250 > 200 > 180 > 150)',
      rankAlpha !== undefined && rankBeta !== undefined && rankGamma !== undefined && rankDelta !== undefined &&
      rankAlpha < rankBeta && rankBeta < rankGamma && rankGamma < rankDelta,
      `Alpha (${rankAlpha}) < Beta (${rankBeta}) < Gamma (${rankGamma}) < Delta (${rankDelta})`
    );

    assert(
      'Placement Integrity: Urutan Top 3 Podium (Juara 1, 2, 3) strictly berurutan 250, 200, 180 poin',
      result.leaderboard[0].totalPoints === 250 &&
        result.leaderboard[1].totalPoints === 200 &&
        result.leaderboard[2].totalPoints === 180 &&
        result.topTeacher?.totalPoints === 250,
      `Juara 1: ${result.leaderboard[0].totalPoints}, Juara 2: ${result.leaderboard[1].totalPoints}, Juara 3: ${result.leaderboard[2].totalPoints}`
    );
  } catch (err: unknown) {
    assert('Leaderboard Strict Points Numeric Ordering: Guard', false, String(err));
  }

  // 38. Admin vs Guru Leaderboard Cross-Device Synchronization Protocol
  try {
    const adminProfile: UserProfile = {
      id: 'usr_admin_master',
      full_name: 'Dafa Maulana, S.Pd (Admin)',
      role: 'ADMIN',
      position: 'Administrator Sistem',
      nip: null,
      phone_number: '0895351251395',
      avatar_url: null,
      is_active: true,
      created_at: '2026-01-01',
    };

    const guruProfile1: UserProfile = {
      id: 'usr_guru_real_1',
      full_name: 'Siti Rahmawati, M.Pd',
      role: 'GURU',
      position: 'Guru Seni Budaya',
      nip: '199001012020012001',
      phone_number: '081234567801',
      avatar_url: 'https://example.com/siti.jpg',
      is_active: true,
      created_at: '2026-01-01',
    };

    const guruProfile2: UserProfile = {
      id: 'usr_guru_real_2',
      full_name: 'Budi Darmawan, S.Kom',
      role: 'GURU',
      position: 'Guru TIK',
      nip: '199102022020021002',
      phone_number: '081234567802',
      avatar_url: 'https://example.com/budi.jpg',
      is_active: true,
      created_at: '2026-01-01',
    };

    const allRegisteredRoster: UserProfile[] = [adminProfile, guruProfile1, guruProfile2];

    const sharedLogs: TeacherPointLog[] = [
      {
        id: 's_log_1',
        user_id: 'usr_guru_real_1',
        date: '2026-09-08',
        points: 250,
        activity_type: 'CHECK_IN_ON_TIME',
        title: 'Presensi On Time',
        created_at: '2026-09-08T07:00:00Z',
      },
      {
        id: 's_log_2',
        user_id: 'usr_guru_real_2',
        date: '2026-09-08',
        points: 200,
        activity_type: 'CHECK_IN_ON_TIME',
        title: 'Presensi On Time',
        created_at: '2026-09-08T07:05:00Z',
      },
    ];

    const guru1Score: TeacherAppreciationScore = {
      totalPoints: 250,
      level: '🏆 Pendidik Teladan Utama',
      nextLevelPoints: 300,
      levelProgressPercent: 83,
      hadirTepatWaktuCount: 15,
      terlambatCount: 0,
      piketCount: 2,
      moodCheckinCount: 0,
      badges: [],
      pointHistory: [],
    };

    // A. Evaluasi dari sisi Admin (currentUser: Admin, score: null)
    const adminView = getTeacherDisciplineLeaderboard(
      adminProfile,
      null,
      'CURRENT_MONTH',
      sharedLogs,
      allRegisteredRoster
    );

    // B. Evaluasi dari sisi Guru 1 (currentUser: Siti, score: guru1Score)
    const guru1View = getTeacherDisciplineLeaderboard(
      guruProfile1,
      guru1Score,
      'CURRENT_MONTH',
      sharedLogs,
      allRegisteredRoster
    );

    // C. Evaluasi dari sisi Kepsek (currentUser: null, score: null)
    const kepsekView = getTeacherDisciplineLeaderboard(
      null,
      null,
      'CURRENT_MONTH',
      sharedLogs,
      allRegisteredRoster
    );

    // 1. Verifikasi seluruh guru riil muncul di tampilan Admin
    const sitiInAdmin = adminView.leaderboard.find((t) => t.id === 'usr_guru_real_1');
    const budiInAdmin = adminView.leaderboard.find((t) => t.id === 'usr_guru_real_2');

    assert(
      'Cross-Device Sync: Guru riil terdaftar dari database (Siti & Budi) 100% muncul di tampilan Admin',
      sitiInAdmin !== undefined && budiInAdmin !== undefined,
      `Siti in Admin: ${sitiInAdmin?.name} (${sitiInAdmin?.totalPoints} pts), Budi in Admin: ${budiInAdmin?.name}`
    );

    // 2. Verifikasi urutan peringkat identik 100% antara Admin dan Guru
    const rankSitiInAdmin = sitiInAdmin?.rank;
    const rankSitiInGuru1 = guru1View.currentUserRank;
    const rankSitiInKepsek = kepsekView.leaderboard.find((t) => t.id === 'usr_guru_real_1')?.rank;

    assert(
      'Cross-Device Sync: Peringkat Juara 1 Siti (250 pts) 100% identik di Admin, HP Guru, dan Kepsek',
      rankSitiInAdmin === 1 && rankSitiInGuru1 === 1 && rankSitiInKepsek === 1,
      `Admin Rank: ${rankSitiInAdmin}, Guru Rank: ${rankSitiInGuru1}, Kepsek Rank: ${rankSitiInKepsek}`
    );

    // 3. Verifikasi jumlah roster dan ID guru di semua tampilan persis sama
    const adminIds = adminView.leaderboard.map((t) => t.id).join(',');
    const guru1Ids = guru1View.leaderboard.map((t) => t.id).join(',');
    const kepsekIds = kepsekView.leaderboard.map((t) => t.id).join(',');

    assert(
      'Cross-Device Sync: Urutan seluruh peserta klasemen 100% sinkron antara Admin, Guru, dan Kepsek',
      adminIds === guru1Ids && guru1Ids === kepsekIds,
      `Rosters match exactly: ${adminIds.slice(0, 50)}...`
    );
  } catch (err: unknown) {
    assert('Admin vs Guru Cross-Device Sync: Guard', false, String(err));
  }

  // 39. Supabase Egress Protection: Reconciliation In-Memory Cache TTL
  try {
    TeacherPointReconciliationService.invalidateReconciliationCache();

    const start1 = performance.now();
    const run1 = await TeacherPointReconciliationService.reconcileAllTeachers();
    const duration1 = performance.now() - start1;

    // Pemanggilan kedua langsung mengeksekusi in-memory cache tanpa kueri ganda
    const start2 = performance.now();
    const run2 = await TeacherPointReconciliationService.reconcileAllTeachers();
    const duration2 = performance.now() - start2;

    assert(
      'Egress Protection: Pemanggilan kedua reconcileAllTeachers dilayani langsung oleh cache in-memory TTL',
      Array.isArray(run2) && run2.length === run1.length && duration2 < 10,
      `Run 1: ${duration1.toFixed(2)}ms, Run 2 (Cached): ${duration2.toFixed(2)}ms`
    );
  } catch (err: unknown) {
    assert('Supabase Egress Protection: Guard', false, String(err));
  }

  // 40. August Points Retention: Leaderboard with only September logs passed must not zero-out August points
  try {
    const septemberOnlyLogs: TeacherPointLog[] = [
      {
        id: 'sept_test_01',
        user_id: 'usr_guru_005',
        date: '2026-09-01',
        points: 15,
        activity_type: 'CHECK_IN_ON_TIME',
        title: 'Presensi Masuk',
        created_at: '2026-09-01T07:00:00.000Z',
      },
      {
        id: 'sept_test_02',
        user_id: 'usr_admin_001',
        date: '2026-09-02',
        points: 15,
        activity_type: 'CHECK_IN_ON_TIME',
        title: 'Presensi Masuk',
        created_at: '2026-09-02T07:00:00.000Z',
      },
    ];

    const prevBoard = getTeacherDisciplineLeaderboard(null, null, 'PREVIOUS_MONTH', septemberOnlyLogs, null, {
      targetYearMonth: '2026-08',
    });
    const fitriInPrev = prevBoard.leaderboard.find((t) => t.id === 'usr_guru_005');
    const dafaInPrev = prevBoard.leaderboard.find((t) => t.id === 'usr_admin_001');

    assert(
      'August Points Retention: Leaderboard bulan lalu (Agustus 2026) tidak hilang / 0 saat menerima logs September',
      fitriInPrev !== undefined && fitriInPrev.totalPoints === 415 && dafaInPrev !== undefined && dafaInPrev.totalPoints === 400,
      `Fitri: ${fitriInPrev?.totalPoints} pts (expected 415), Dafa: ${dafaInPrev?.totalPoints} pts (expected 400)`
    );
  } catch (err: unknown) {
    assert('August Points Retention: Guard', false, String(err));
  }

  // 41. Point History & Seed Engine: August official recap entries exist and are loaded properly
  try {
    const mockProv = new MockProvider();
    const allHistoryLogs = await mockProv.getTeacherPointHistory('ALL');
    const augustLogs = allHistoryLogs.filter((l) => l.date && l.date.startsWith('2026-08'));
    const fitriAugLog = augustLogs.find((l) => l.user_id === 'usr_guru_005');

    assert(
      'Point History Seed: Rekap resmi bulan Agustus 2026 termuat dan tersedia di buku besar transaksi',
      augustLogs.length > 0 && fitriAugLog !== undefined && fitriAugLog.points === 415,
      `Total August logs: ${augustLogs.length}, Fitri August points: ${fitriAugLog?.points}`
    );
  } catch (err: unknown) {
    assert('Point History Seed: Guard', false, String(err));
  }

  // 42. August Leaderboard Parity: Admin vs Guru View 100% Identik untuk Bulan Agustus
  try {
    const mockProv = new MockProvider();
    const allUsers = await mockProv.getAllUsers('mock-token');
    const allLogs = await mockProv.getTeacherPointHistory('ALL');

    const adminUser = allUsers.find((u) => u.role === 'ADMIN') || {
      id: 'usr_admin_001',
      full_name: 'Dafa Maulana, S.Pd',
      role: 'ADMIN',
    };

    const fitriUser = {
      id: 'usr_guru_005',
      full_name: 'Fitri Ani Rahayu, S.Mat',
      role: 'GURU',
    };

    // Skor September milik guru yang aktif di dashboard berjalan
    const guruSeptScore = {
      totalPoints: 330,
      hadirTepatWaktuCount: 9,
      terlambatCount: 4,
      piketCount: 3,
      badges: [],
      pointHistory: [],
    };

    const adminAugView = getTeacherDisciplineLeaderboard(
      adminUser as any,
      null,
      'PREVIOUS_MONTH',
      allLogs,
      allUsers,
      { targetYearMonth: '2026-08' }
    );

    const guruAugView = getTeacherDisciplineLeaderboard(
      fitriUser as any,
      guruSeptScore as any,
      'PREVIOUS_MONTH',
      allLogs,
      allUsers,
      { targetYearMonth: '2026-08' }
    );

    // 1. Verifikasi Juara 1 adalah Fitri Ani Rahayu dengan 415 Poin & 14 Hari On-Time di kedua tampilan
    assert(
      'August Parity: Juara 1 Agustus (Fitri Ani Rahayu, 415 Poin, 14 Hari On-Time) 100% identik di Admin dan Guru',
      adminAugView.topTeacher?.id === 'usr_guru_005' &&
      adminAugView.topTeacher?.totalPoints === 415 &&
      adminAugView.topTeacher?.hadirTepatWaktuCount === 14 &&
      guruAugView.topTeacher?.id === 'usr_guru_005' &&
      guruAugView.topTeacher?.totalPoints === 415 &&
      guruAugView.topTeacher?.hadirTepatWaktuCount === 14,
      `Admin Top: ${adminAugView.topTeacher?.name} (${adminAugView.topTeacher?.totalPoints} pts, ${adminAugView.topTeacher?.hadirTepatWaktuCount} on-time), Guru Top: ${guruAugView.topTeacher?.name} (${guruAugView.topTeacher?.totalPoints} pts, ${guruAugView.topTeacher?.hadirTepatWaktuCount} on-time)`
    );

    // 2. Verifikasi urutan peringkat dan poin seluruh guru 100% persis sama
    const adminRoster = adminAugView.leaderboard.map((t) => `${t.rank}:${t.id}:${t.totalPoints}:${t.hadirTepatWaktuCount}`).join('|');
    const guruRoster = guruAugView.leaderboard.map((t) => `${t.rank}:${t.id}:${t.totalPoints}:${t.hadirTepatWaktuCount}`).join('|');

    assert(
      'August Parity: Seluruh peringkat & perolehan poin guru bulan Agustus 100% konsisten antara Admin dan Guru',
      adminRoster === guruRoster,
      `Rosters match exactly: ${adminRoster.slice(0, 80)}...`
    );

    // 3. Verifikasi rank personal guru yang login dihitung akurat (#1 untuk Fitri)
    assert(
      'August Parity: Peringkat personal guru yang login (#1 untuk Fitri Ani Rahayu) akurat dan sinkron',
      guruAugView.currentUserRank === 1,
      `Fitri Current Rank in August: #${guruAugView.currentUserRank}`
    );
  } catch (err: unknown) {
    assert('August Leaderboard Parity: Guard', false, String(err));
  }

  // 43. Dynamic Calendar Month Engine: Automatically resolves CURRENT_MONTH to October 2026 and PREVIOUS_MONTH to September 2026
  try {
    const currentMeta = getDisciplinePeriodMetadata('CURRENT_MONTH', new Date('2026-10-15T00:00:00Z'));
    const prevMeta = getDisciplinePeriodMetadata('PREVIOUS_MONTH', new Date('2026-10-15T00:00:00Z'));

    assert(
      'Dynamic Calendar Engine: CURRENT_MONTH dynamically resolves to October 2026',
      currentMeta.yearMonth === '2026-10' &&
      currentMeta.monthName === 'Oktober' &&
      currentMeta.year === 2026 &&
      currentMeta.periodLabel.includes('Oktober 2026 (Bulan Berjalan'),
      `Resolved: ${currentMeta.yearMonth}, Label: ${currentMeta.periodLabel}`
    );

    assert(
      'Dynamic Calendar Engine: PREVIOUS_MONTH dynamically resolves to September 2026',
      prevMeta.yearMonth === '2026-09' &&
      prevMeta.monthName === 'September' &&
      prevMeta.year === 2026 &&
      prevMeta.periodLabel.includes('September 2026 (Rekap Final Penuh'),
      `Resolved: ${prevMeta.yearMonth}, Label: ${prevMeta.periodLabel}`
    );
  } catch (err: unknown) {
    assert('Dynamic Calendar Engine: Guard', false, String(err));
  }

  // 44. October 2026 Point Aggregation: Aggregates October transactions dynamically and ranks top teacher
  try {
    const octLogs: TeacherPointLog[] = [
      {
        id: 'oct-widia-1',
        user_id: 'usr_guru_009',
        points: 25,
        activity_type: 'CHECK_IN_ON_TIME',
        date: '2026-10-01',
        title: 'Presensi Masuk Tepat Waktu',
        created_at: '2026-10-01T06:55:00Z',
      },
      {
        id: 'oct-widia-2',
        user_id: 'usr_guru_009',
        points: 25,
        activity_type: 'CHECK_IN_ON_TIME',
        date: '2026-10-02',
        title: 'Presensi Masuk Tepat Waktu',
        created_at: '2026-10-02T06:50:00Z',
      },
      {
        id: 'oct-septi-1',
        user_id: 'usr_guru_007',
        points: 40,
        activity_type: 'CHECK_IN_ON_TIME',
        date: '2026-10-01',
        title: 'Presensi Masuk Tepat Waktu',
        created_at: '2026-10-01T07:00:00Z',
      },
    ];

    const octLeaderboard = getTeacherDisciplineLeaderboard(
      null,
      null,
      'CURRENT_MONTH',
      octLogs
    );

    const widia = octLeaderboard.leaderboard.find((t) => t.id === 'usr_guru_009');
    const septi = octLeaderboard.leaderboard.find((t) => t.id === 'usr_guru_007');

    assert(
      'October 2026 Points: Widianingsih earns 50 pts and ranks Juara 1 Super Disiplin in October',
      octLeaderboard.monthName === 'Oktober' &&
      octLeaderboard.year === 2026 &&
      widia?.totalPoints === 50 &&
      octLeaderboard.topTeacher?.id === 'usr_guru_009' &&
      octLeaderboard.topTeacher?.level === '🏆 Super Disiplin' &&
      septi?.totalPoints === 40 &&
      septi?.rank === 2,
      `Top: ${octLeaderboard.topTeacher?.name} (${octLeaderboard.topTeacher?.totalPoints} pts), Septi: ${septi?.totalPoints} pts (#${septi?.rank})`
    );
  } catch (err: unknown) {
    assert('October 2026 Points: Guard', false, String(err));
  }

  // 45. Zero-Touch Future Month Transition Engine: Automatically rolls over to future months without manual edits
  try {
    const novMeta = getDisciplinePeriodMetadata('CURRENT_MONTH', '2026-11-05');
    const novPrev = getDisciplinePeriodMetadata('PREVIOUS_MONTH', '2026-11-05');
    const janMeta = getDisciplinePeriodMetadata('CURRENT_MONTH', '2027-01-10');
    const janPrev = getDisciplinePeriodMetadata('PREVIOUS_MONTH', '2027-01-10');

    assert(
      'Future Transition: November 2026 rolls over automatically without manual intervention',
      novMeta.yearMonth === '2026-11' &&
      novMeta.monthName === 'November' &&
      novPrev.yearMonth === '2026-10' &&
      novPrev.monthName === 'Oktober',
      `Nov Current: ${novMeta.label}, Nov Prev: ${novPrev.label}`
    );

    assert(
      'Future Transition: Year rollover to January 2027 automatically sets previous month to December 2026',
      janMeta.yearMonth === '2027-01' &&
      janMeta.year === 2027 &&
      janMeta.monthName === 'Januari' &&
      janPrev.yearMonth === '2026-12' &&
      janPrev.year === 2026 &&
      janPrev.monthName === 'Desember',
      `Jan 2027 Current: ${janMeta.label}, Prev: ${janPrev.label}`
    );
  } catch (err: unknown) {
    assert('Future Transition: Guard', false, String(err));
  }

  // 46. Zero-Point Anti-Tie Guard: Teachers with 0 points / NO_ACTIVITY must NEVER receive tieBreakerAdvantage
  try {
    const zeroPointTeachers: UserProfile[] = [
      { id: 'usr_zero_1', full_name: 'Guru Nol A', role: 'GURU', position: 'Guru Seni', nip: null, phone_number: '08101', avatar_url: null, is_active: true, created_at: '2026-01-01' },
      { id: 'usr_zero_2', full_name: 'Guru Nol B', role: 'GURU', position: 'Guru Olahraga', nip: null, phone_number: '08102', avatar_url: null, is_active: true, created_at: '2026-01-01' },
      { id: 'usr_zero_3', full_name: 'Guru Nol C', role: 'GURU', position: 'Guru Musik', nip: null, phone_number: '08103', avatar_url: null, is_active: true, created_at: '2026-01-01' },
    ];

    const zeroResult = getTeacherDisciplineLeaderboard(
      null,
      null,
      'CURRENT_MONTH',
      [], // no logs at all for this month
      zeroPointTeachers,
      { mode: 'PRODUCTION' }
    );

    const zeroWithAdvantage = zeroResult.leaderboard.filter((t) => t.tieBreakerAdvantage !== undefined);

    assert(
      'Zero-Point Anti-Tie Guard: Guru dengan 0 poin / Belum Ada Aktivitas tidak pernah memiliki keterangan Unggul',
      zeroWithAdvantage.length === 0,
      `Guru dengan keunggulan pada 0 poin: ${zeroWithAdvantage.map((t) => `${t.name} (${t.tieBreakerAdvantage})`).join(', ') || 'Nihil (Sempurna)'}`
    );
  } catch (err: unknown) {
    assert('Zero-Point Anti-Tie Guard: Guard', false, String(err));
  }

  // 47. October Historical Data Retention: Leaderboard Oktober 2026 mempertahankan nilai resmi tanpa hilang
  try {
    const octLeaderboard = getTeacherDisciplineLeaderboard(
      null,
      null,
      'PREVIOUS_MONTH',
      undefined,
      null,
      { targetYearMonth: '2026-10', mode: 'TEST' }
    );

    const septi = octLeaderboard.leaderboard.find((t) => t.id === 'usr_guru_007');
    const widia = octLeaderboard.leaderboard.find((t) => t.id === 'usr_guru_009');
    const farhan = octLeaderboard.leaderboard.find((t) => t.id === 'usr_kepsek_002');
    const qodiatul = octLeaderboard.leaderboard.find((t) => t.id === 'usr_op_002');

    assert(
      'October Retention: Leaderboard Oktober 2026 mempertahankan skor resmi Septi (385), Widia (385), Farhan (130), Qodiatul (50)',
      septi !== undefined && septi.totalPoints === 385 && septi.rank === 1 &&
      widia !== undefined && widia.totalPoints === 385 && widia.rank === 2 &&
      farhan !== undefined && farhan.totalPoints === 130 &&
      qodiatul !== undefined && qodiatul.totalPoints === 50,
      `Septi: ${septi?.totalPoints} (Rank ${septi?.rank}), Widia: ${widia?.totalPoints} (Rank ${widia?.rank}), Farhan: ${farhan?.totalPoints}, Qodiatul: ${qodiatul?.totalPoints}`
    );
  } catch (err: unknown) {
    assert('October Retention: Guard', false, String(err));
  }

  // 48. Strict Monthly Isolation: Poin antar bulan tidak boleh disatukan atau saling bocor
  try {
    const multiMonthLogs: TeacherPointLog[] = [
      { id: 'log_oct_1', user_id: 'usr_t_iso', points: 40, activity_type: 'CHECK_IN_ON_TIME', date: '2026-10-05', created_at: '2026-10-05T07:00:00Z' },
      { id: 'log_oct_2', user_id: 'usr_t_iso', points: 25, activity_type: 'CHECK_OUT', date: '2026-10-05', created_at: '2026-10-05T14:00:00Z' },
      { id: 'log_nov_1', user_id: 'usr_t_iso', points: 15, activity_type: 'CHECK_IN_ON_TIME', date: '2026-11-02', created_at: '2026-11-02T07:00:00Z' },
    ];

    const isoUser: UserProfile = {
      id: 'usr_t_iso',
      full_name: 'Guru Isolasi Poin',
      role: 'GURU',
      position: 'Guru Fisika',
      nip: null,
      phone_number: '08123456789',
      avatar_url: null,
      is_active: true,
      created_at: '2026-01-01',
    };

    const octResult = getTeacherDisciplineLeaderboard(
      isoUser,
      null,
      'PREVIOUS_MONTH',
      multiMonthLogs,
      [isoUser],
      { targetYearMonth: '2026-10', mode: 'PRODUCTION' }
    );

    const novResult = getTeacherDisciplineLeaderboard(
      isoUser,
      null,
      'CURRENT_MONTH',
      multiMonthLogs,
      [isoUser],
      { targetYearMonth: '2026-11', mode: 'PRODUCTION' }
    );

    const octUser = octResult.leaderboard.find((t) => t.id === 'usr_t_iso');
    const novUser = novResult.leaderboard.find((t) => t.id === 'usr_t_iso');

    assert(
      'Strict Monthly Isolation: Poin Oktober murni 65 pts dan November murni 15 pts (TIDAK disatukan menjadi 80 pts)',
      octUser?.totalPoints === 65 && novUser?.totalPoints === 15,
      `Oktober: ${octUser?.totalPoints} Pts (Diharapkan 65), November: ${novUser?.totalPoints} Pts (Diharapkan 15)`
    );
  } catch (err: unknown) {
    assert('Strict Monthly Isolation: Guard', false, String(err));
  }

  // 49. TeacherPointSeed October Integrity: Seed memuat rekap resmi Oktober 2026
  try {
    const mock = new MockProvider();
    const history = await mock.getTeacherPointHistory('ALL');
    const octLogs = history.filter((l) => l.date && l.date.startsWith('2026-10'));

    assert(
      'TeacherPointSeed: Riwayat resmi bulan Oktober 2026 tersedia di buku besar transaksi',
      octLogs.length >= 12,
      `Jumlah log Oktober yang ditemukan: ${octLogs.length}`
    );
  } catch (err: unknown) {
    assert('TeacherPointSeed October Integrity: Guard', false, String(err));
  }

  // 50. UTF-8 Mojibake Recovery: Recovers corrupted Windows-1252 emoji/symbols cleanly
  try {
    const f1 = repairUtf8Mojibake('ðŸŒ… Teladan Fajar (Early Bird â‰¤ 07:00 WIB)');
    const f2 = repairUtf8Mojibake('â­  Presensi Pagi Tertib (â‰¤ 07:15 WIB)');
    const clean = repairUtf8Mojibake('🌅 Teladan Fajar (Early Bird ≤ 07:00 WIB)');
    assert(
      'Mojibake Guard: Recovers double-encoded UTF-8 point titles without altering clean UTF-8',
      f1 === '🌅 Teladan Fajar (Early Bird ≤ 07:00 WIB)' &&
        f2 === '⭐ Presensi Pagi Tertib (≤ 07:15 WIB)' &&
        clean === '🌅 Teladan Fajar (Early Bird ≤ 07:00 WIB)',
      `f1=${f1} | f2=${f2}`
    );
  } catch (err: unknown) {
    assert('Mojibake Guard: Recovery', false, String(err));
  }

  return { passed, failed, results };
};
