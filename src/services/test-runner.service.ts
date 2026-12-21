/**
 * SMART ABSENSI GURU - MASTER TEST RUNNER SERVICE
 * Centralized test executor aggregating all 5 system test suites.
 */

import { runAttendanceEngineTestSuite } from './__tests__/attendance-engine.test';
import { runLeaveApprovalTestSuite } from './__tests__/leave-approval-engine.test';
import { runAnalyticsReportTestSuite } from './__tests__/analytics-report.test';
import { runAuditWhatsAppTestSuite } from './__tests__/audit-whatsapp.test';
import { runFeatureFlagsTestSuite } from '../config/__tests__/feature-flags.test';
import { runSecurityConsistencyTestSuite } from './__tests__/security-consistency.test';
import { runGroqAITestSuite } from './__tests__/groq-ai.test';
import { runPWAGeofenceTestSuite } from './__tests__/pwa-geofence.test';
import { runMobileUIE2ETestSuite } from './__tests__/mobile-ui-e2e.test';
import { runGeocodingTestSuite } from './__tests__/geocoding.test';
import { runBiometricAttendanceTestSuite } from './__tests__/biometric-attendance.test';
import { runBiometric200GateTestSuite } from './__tests__/biometric-200-gate.test';
import { runPermissionGuardTestSuite } from './__tests__/permission-guard.test';
import { runNotificationVoiceOverhaulTestSuite } from './__tests__/notification-voice-overhaul.test';
import { runTeacherPointsTestSuite } from './__tests__/teacher-points.test';
import { runSarprasInventoryTestSuite } from './__tests__/sarpras-inventory.test';
import { runStudentBehaviorIntegrityTestSuite } from './__tests__/student-behavior-integrity.test';
import { runTeachingScheduleOverhaulTestSuite } from './__tests__/teaching-schedule-overhaul.test';
import { runNotificationRealtimeReadStateTestSuite } from './__tests__/notification-realtime-read-state.test';
import { runWebTrafficTestSuite } from './__tests__/web-traffic.test';
import { runAttendanceReportViewTestSuite } from './__tests__/attendance-report-view.test';
import { runDexieOfflineSyncTestSuite } from './__tests__/dexie-offline-sync.test';
import { runPdfStamperTestSuite } from './__tests__/pdf-stamper.test';
import { runBarcodeExamCardTestSuite } from './__tests__/barcode-exam-card.test';
import { runSettingsSyncTestSuite } from './__tests__/settings-sync.test';
import { runQuestionCorrectionTestSuite } from './__tests__/question-correction.test';
import { runPushSubscriptionSecurityTestSuite } from './__tests__/push-subscription-security.test';
import { runAuthHardeningSessionTestSuite } from './__tests__/auth-hardening-session.test';
import { runHomeroomAuthorizationTestSuite } from './__tests__/homeroom-authorization.test';
import { runSystemHealthTestSuite } from './__tests__/system-health-suite.test';
import { runUsersPublicViewEgressTestSuite } from './__tests__/users-public-view-egress.test';
import { runZeroTrustSecretsTestSuite } from './__tests__/zero-trust-secrets.test';
import { runAttendancePenaltiesTestSuite } from './__tests__/attendance-penalties.test';
import { runDutyTeacherLeaveTasksTestSuite } from './__tests__/duty-teacher-leave-tasks.test';
import { runAdministrationModulesTestSuite } from './__tests__/administration-modules.test';
import { runWhatsAppGroupNotificationTestSuite } from './__tests__/whatsapp-group-notification.test';
import { runExamSchedulerTestSuite } from './__tests__/exam-scheduler.test';
import { runExamMatrixTestSuite } from './__tests__/exam-matrix-builder.test';
import { runExamAIGeneratorTestSuite } from './__tests__/exam-ai-generator.test';
import { runTeachingAssignmentTestSuite } from './__tests__/teaching-assignment-integration.test';
import { runExamAdministrativeDocsTestSuite } from './__tests__/exam-administrative-docs.test';
import { runStudentSyncDedupTestSuite } from './__tests__/student-sync-dedup.test';
import { runMeetingMinutesTestSuite } from './__tests__/meeting-minutes.test';
import { runAttendanceTimeWindowTestSuite } from './__tests__/attendance-time-window.test';
import { runResearchSurveyTestSuite } from './__tests__/research-survey.test';
import { runOfficialStudentsAndArabicTestSuite } from './__tests__/official-students-and-arabic.test';
import { runTeacherPointsAuditTestSuite } from './__tests__/teacher-points-audit.test';
import { runExamCorrectionAuditTestSuite } from './__tests__/exam-correction-audit.test';
import { runPaydayNotificationAntiSpamTestSuite } from './__tests__/payday-notification-antispam.test';
import { runExamPeriodToggleTestSuite } from './__tests__/exam-period-toggle.test';
import { runGradeMasterScoreSyncTestSuite } from './__tests__/grademaster-score-sync.test';
import { runUniversalExcelGradingTestSuite } from './__tests__/universal-excel-grading.test';
import { runOralExamAssessmentTestSuite } from './__tests__/oral-exam-assessment.test';
import { runComplaintRepositorySyncTestSuite } from './__tests__/complaint-repository-sync.test';
import { runOnlineAttendanceGeofenceFixTestSuite } from './__tests__/online-attendance-geofence-fix.test';
import { runGpsStabilityAntiJumpTestSuite } from './__tests__/gps-stability-antijump.test';
import { runAnnouncementBroadcastTestSuite } from './__tests__/announcement-broadcast.test';
import { runAttendanceReminderSettingsTestSuite } from './__tests__/attendance-reminder-settings.test';
import { runAttendanceCorrectionNotificationExclusionTestSuite } from './__tests__/attendance-correction-notification-exclusion.test';

import { runBimtekTestSuite } from './__tests__/bimtek-engine.test';
import { runCounselingBkTestSuite } from './__tests__/counseling-bk.test';
import { runBackNavigationTestSuite } from './__tests__/back-navigation.test';
import { runGamePidTestSuite } from './__tests__/game-pid.test';
import { runAutoAttendanceRuleTestSuite } from './__tests__/auto-attendance-rule.test';
import { runWave2CSecurityTestSuite } from './__tests__/wave-2c-security.test';
import { runBroadcastWaves2To4TestSuite } from './__tests__/broadcast-waves-2to4.test';
import { runWeatherFeatureTestSuite } from './__tests__/weather-feature.test';
import { runSupabaseEgressLogGuardTestSuite } from './__tests__/supabase-egress-log-guard.test';
import { runHomeroomEraporNotesTestSuite } from './__tests__/homeroom-erapor-notes.test';
export interface TestResultItem {
  testName: string;
  status: 'PASS' | 'FAIL';
  details?: string;
}

export interface TestSuiteResult {
  suiteName: string;
  passed: number;
  failed: number;
  results: TestResultItem[];
}

export interface MasterTestSummary {
  totalPassed: number;
  totalFailed: number;
  totalSuites: number;
  durationMs: number;
  suites: TestSuiteResult[];
}

import { ProviderFactory } from '../providers/provider-factory';
import { MockProvider } from '../providers/mock-provider.service';

export interface TestProgressInfo {
  currentIndex: number;
  totalSuites: number;
  currentSuiteName: string;
  totalPassed: number;
  totalFailed: number;
}

export class MasterTestRunner {
  public static async runAll(onProgress?: (progress: TestProgressInfo) => void): Promise<MasterTestSummary> {
    // ⚠️ CRITICAL: Save the original live provider BEFORE switching to MockProvider.
    // Without this, the MockProvider permanently overwrites the SupabaseProvider singleton,
    // causing the logged-in admin session to be replaced by mock user data (e.g. "Rina Fitriani").
    const originalProvider = ProviderFactory.getProvider();

    // Switch to isolated MockProvider for test execution only
    const testMockProvider = new MockProvider();
    ProviderFactory.setProvider(testMockProvider);

    const startTime = Date.now();
    const suites: TestSuiteResult[] = [];

    const suitesToRun = [
      { name: 'Attendance Engine & State Machine', fn: runAttendanceEngineTestSuite },
      { name: 'Leave & Approval State Machine', fn: runLeaveApprovalTestSuite },
      { name: 'Analytics & Multi-Sheet Report Engine', fn: runAnalyticsReportTestSuite },
      { name: 'Audit Log & WhatsApp Integration', fn: runAuditWhatsAppTestSuite },
      { name: 'Feature Flag System', fn: runFeatureFlagsTestSuite },
      { name: 'Groq AI Engine & Smart Assistant', fn: runGroqAITestSuite },
      { name: 'Security & Consistency Engine', fn: runSecurityConsistencyTestSuite },
      { name: 'PWA & Interactive Geofence Map', fn: runPWAGeofenceTestSuite },
      { name: 'Automated End-to-End (E2E) Mobile UI & QA', fn: runMobileUIE2ETestSuite },
      { name: 'Reverse Geocoding & OpenStreetMap Engine', fn: runGeocodingTestSuite },
      { name: 'Geofenced Biometric Fingerprint Attendance Engine', fn: runBiometricAttendanceTestSuite },
      { name: 'Biometric 200-Point Monthly Lock & Strict Radius', fn: runBiometric200GateTestSuite },
      { name: 'Permission Guard & Attendance Blocking Engine', fn: runPermissionGuardTestSuite },
      { name: 'Notification & Voice Overhaul System', fn: runNotificationVoiceOverhaulTestSuite },
      { name: 'Teacher Points & Gamification Ledger Engine', fn: runTeacherPointsTestSuite },
      { name: 'Sarana & Prasarana (Sarpras) Inventory System', fn: runSarprasInventoryTestSuite },
      { name: 'Student Behavior & Character Points Integrity Engine', fn: runStudentBehaviorIntegrityTestSuite },
      { name: 'Teaching Schedule Relational Overhaul & Smart Class Alarm', fn: runTeachingScheduleOverhaulTestSuite },
      { name: 'Notification Real-time & Read-State Overhaul Engine', fn: runNotificationRealtimeReadStateTestSuite },
      { name: 'Web Traffic & Educational Activity Tracker', fn: runWebTrafficTestSuite },
      { name: 'Attendance Report In-Page View & Aggregation Engine', fn: runAttendanceReportViewTestSuite },
      { name: 'Dexie.js Offline Database & Rapid PWA Sync', fn: runDexieOfflineSyncTestSuite },
      { name: 'PDF-Lib Digital Stamp & Document Verification Engine', fn: runPdfStamperTestSuite },
      { name: 'Barcode Engine & Student Exam Card Generator', fn: runBarcodeExamCardTestSuite },
      { name: 'Dynamic Settings & Realtime Branding Sync Engine', fn: runSettingsSyncTestSuite },
      { name: 'Question Correction & Grading Engine (Web-Input-Nilai)', fn: runQuestionCorrectionTestSuite },
      { name: 'Push Subscription Security & RLS Compliance', fn: runPushSubscriptionSecurityTestSuite },
      { name: 'Authentication Hardening & Database Session Store (Phase 4.2)', fn: runAuthHardeningSessionTestSuite },
      { name: 'Ruang Wali Kelas & Continuation Authorization Security (Phase 4.3)', fn: runHomeroomAuthorizationTestSuite },
      { name: 'Cloud Infrastructure & AI Health Monitor (Supabase & Vercel)', fn: runSystemHealthTestSuite },
      { name: 'Users Public View & Egress Bandwidth Protection (Phase 4.4)', fn: runUsersPublicViewEgressTestSuite },
      { name: 'Zero-Trust Secret Management & Anti-Credential Leak Engine (Phase 4.5)', fn: runZeroTrustSecretsTestSuite },
      { name: 'Universal Attendance Penalties Engine (TAP & ALPA Discipline)', fn: runAttendancePenaltiesTestSuite },
      { name: 'Duty Teacher Leave Tasks & Broadcast Engine', fn: runDutyTeacherLeaveTasksTestSuite },
      { name: 'Administration Hub & Academic Year Module Engine', fn: runAdministrationModulesTestSuite },
      { name: 'WhatsApp Group Attendance Notification Engine (Anti-Ban & Text-Only)', fn: runWhatsAppGroupNotificationTestSuite },
      { name: 'Exam Scheduler, Proctor Balancer & Committee AI Engine (Phase 4.6)', fn: runExamSchedulerTestSuite },
      { name: 'Exam Invigilation Matrix & Word Exporter Engine (Official Paper Format)', fn: runExamMatrixTestSuite },
      { name: 'Exam AI Prompt Master Scheduler & Heuristic NLP Engine (Phase 4.7)', fn: runExamAIGeneratorTestSuite },
      { name: 'Teacher Teaching Assignment Engine & Prepopulation (Phase 4.8)', fn: runTeachingAssignmentTestSuite },
      { name: 'Exam Administrative Physical Documents Engine (A4/Word/Excel Suite 41)', fn: runExamAdministrativeDocsTestSuite },
      { name: 'Student Directory & Sync Deduplication Engine (Zero Duplicate & Tombstone)', fn: runStudentSyncDedupTestSuite },
      { name: 'Meeting Minutes & Notulen Rapat AI Restructuring Engine (Phase 4.9)', fn: runMeetingMinutesTestSuite },
      { name: 'Attendance Jakarta Time Window & Double Attendance Prevention (Phase 5.0)', fn: runAttendanceTimeWindowTestSuite },
      { name: 'Weekly Research Survey & Quantitative TAM Evaluation Engine (Phase 5.1)', fn: runResearchSurveyTestSuite },
      { name: 'Master Data Siswa 2026/2027 & Mapel Bahasa Arab', fn: runOfficialStudentsAndArabicTestSuite },
      { name: 'Teacher Points Audit & Verified Leaderboard Suite (15 Regresi Kasus Wajib)', fn: runTeacherPointsAuditTestSuite },
      { name: 'Exam Correction & Grade Audit Overhaul Suite (14 Regresi Kasus Wajib)', fn: runExamCorrectionAuditTestSuite },
      { name: 'Payday Notification Anti-Spam & Deduplication Engine', fn: runPaydayNotificationAntiSpamTestSuite },
      { name: 'Exam Period Settings & Auto-Expiry Engine (Phase 5.2)', fn: runExamPeriodToggleTestSuite },
      { name: 'GradeMaster Score Sync Suite (TA 2026/2027)', fn: runGradeMasterScoreSyncTestSuite },
      { name: 'Universal Excel Grading & Auto Session Importer Suite', fn: runUniversalExcelGradingTestSuite },
      { name: 'Oral Exam Assessment Engine (3 Kriteria: Bahasa & BTQ/Hafalan)', fn: runOralExamAssessmentTestSuite },
      { name: 'Kotak Aspirasi & Keluhan Guru Cross-Device Sync Suite (Phase 5.3)', fn: runComplaintRepositorySyncTestSuite },
      { name: 'Online Attendance Geofence Sanitization & 500m Safety Buffer Suite (Fix Penolakan Data)', fn: runOnlineAttendanceGeofenceFixTestSuite },
      { name: 'GPS Anti-Jump, Clock Skew, & Bounded B_max Stability Suite', fn: runGpsStabilityAntiJumpTestSuite },
      { name: 'Pengumuman Notifikasi Push Guru & Anti-Spam Safeguards Suite (Phase 5.4)', fn: runAnnouncementBroadcastTestSuite },
      { name: 'Attendance Reminder Settings & 13:00 Accuracy Engine', fn: runAttendanceReminderSettingsTestSuite },
      { name: 'Bimtek & Diklat Guru Recording Engine (Phase 5.5)', fn: runBimtekTestSuite },
      { name: 'Catatan Bimbingan Konseling (BK) & Nawasena Sync Engine (Phase 5.6)', fn: runCounselingBkTestSuite },
      { name: 'Attendance Correction & Leave Notification Exclusion Engine', fn: runAttendanceCorrectionNotificationExclusionTestSuite },
      { name: 'Mobile Hardware & Gesture Back Navigation Engine (Phase 5.7)', fn: runBackNavigationTestSuite },
      { name: 'Game PID & School Slice 3D Integration Engine (Phase 5.8)', fn: runGamePidTestSuite },
      { name: 'Auto Attendance Unabsented Rule Engine (Terlambat - 0 Poin)', fn: runAutoAttendanceRuleTestSuite },
      { name: 'Gelombang 2C Security, RLS & Document Verification Suite', fn: runWave2CSecurityTestSuite },
      { name: 'Broadcast & Notification Waves 2–4 Feature & Sync Suite', fn: runBroadcastWaves2To4TestSuite },
      { name: 'School Weather Service & Zero-Egress Cache Suite', fn: runWeatherFeatureTestSuite },
      { name: 'Supabase Egress & Log Ingestion Guard Suite', fn: runSupabaseEgressLogGuardTestSuite },
      { name: 'Catatan Wali Kelas Otomatis E-Rapor Suite', fn: runHomeroomEraporNotesTestSuite },
    ];

    let totalPassed = 0;
    let totalFailed = 0;

    try {
      for (let i = 0; i < suitesToRun.length; i++) {
        const suite = suitesToRun[i];
        if (onProgress) {
          onProgress({
            currentIndex: i + 1,
            totalSuites: suitesToRun.length,
            currentSuiteName: suite.name,
            totalPassed,
            totalFailed,
          });
        }
        try {
          const res = await suite.fn();
          totalPassed += res.passed;
          totalFailed += res.failed;
          suites.push({
            suiteName: suite.name,
            passed: res.passed,
            failed: res.failed,
            results: res.results,
          });
        } catch (err: unknown) {
          totalFailed += 1;
          const errMsg = err instanceof Error ? err.message : String(err);
          suites.push({
            suiteName: suite.name,
            passed: 0,
            failed: 1,
            results: [{ testName: `${suite.name} (Crash Error)`, status: 'FAIL', details: errMsg }],
          });
        }
      }
    } finally {
      // ✅ CRITICAL: ALWAYS restore the original provider after test run completes.
      // This ensures the live Supabase session and admin login are never corrupted.
      ProviderFactory.setProvider(originalProvider);
    }

    const durationMs = Date.now() - startTime;
    return {
      totalPassed,
      totalFailed,
      totalSuites: suitesToRun.length,
      durationMs,
      suites,
    };
  }
}

