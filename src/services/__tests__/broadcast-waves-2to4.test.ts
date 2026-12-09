/**
 * SMART ABSENSI GURU — BROADCAST & NOTIFICATION WAVES 2–4 CLIENT TEST SUITE
 * Covers Wave 2 (cross-device preferences sync & read isolation), Wave 3 (idempotency,
 * deleted broadcast removal, malformed localStorage defense), and Wave 4 (SMP/SMA/Wali Kelas
 * sub-targeting & XSS/dangerous URL scheme sanitization).
 */

import type { TestResultItem } from '../test-runner.service';
import { MockProvider } from '../../providers/mock-provider.service';
import { ProviderFactory } from '../../providers/provider-factory';
import { AnnouncementRepository } from '../../repositories/AnnouncementRepository';
import { NotificationService } from '../notification-permission.service';
import { SoundService } from '../audio.service';
import { SpeechService } from '../speech.service';
import {
  isDangerousUrlScheme,
  sanitizeNotificationActionUrl,
  validateCustomActionUrlInput,
  matchesNotificationAudience,
} from '../../utils/notification-sanitize.utils';
import type { UserProfile } from '../../types/database.types';

export async function runBroadcastWaves2To4TestSuite(): Promise<{
  passed: number;
  failed: number;
  results: TestResultItem[];
}> {
  const results: TestResultItem[] = [];
  let passed = 0;
  let failed = 0;

  const assert = (testName: string, condition: boolean, details?: string) => {
    if (condition) {
      passed++;
      results.push({ testName, status: 'PASS', details });
    } else {
      failed++;
      results.push({ testName, status: 'FAIL', details });
    }
  };

  const prevProvider = ProviderFactory.getProvider();
  const mockProvider = new MockProvider();
  ProviderFactory.setProvider(mockProvider);
  AnnouncementRepository.clearCooldown();
  AnnouncementRepository.clearHistory();

  try {
    // ── 1. XSS & Dangerous URL Scheme Sanitization (Wave 4) ────────────────────
    const dangerousInputs = [
      'javascript:alert(document.cookie)',
      '  JaVaScRiPt:alert(1)',
      '&#106;avascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      '//evil.example.com/phish',
      'https://evil.example.com/redirect',
    ];

    const allBlocked = dangerousInputs.every(
      (raw) => sanitizeNotificationActionUrl(raw, '/?tab=BERANDA') === '/?tab=BERANDA'
    );
    const schemeDetected =
      isDangerousUrlScheme('javascript:alert(1)') &&
      isDangerousUrlScheme('&#x6a;avascript:alert(1)') &&
      isDangerousUrlScheme('data:text/html,hi') &&
      !isDangerousUrlScheme('/?tab=JADWAL');

    const safeCheck = validateCustomActionUrlInput('/?tab=KOTAK_ASPIRASI');
    const badCheck = validateCustomActionUrlInput('javascript:alert(1)');

    assert(
      'Wave4 XSS-01: Blocks javascript:/data:/vbscript:/protocol-relative/external URLs cleanly',
      allBlocked && schemeDetected && safeCheck.valid && !badCheck.valid,
      `allBlocked=${allBlocked}, safeValid=${safeCheck.valid}, badValid=${badCheck.valid}`
    );

    const adminUser: UserProfile = {
      id: 'usr_w4_admin_01',
      nip: '19810101',
      full_name: 'Admin Pengumuman',
      phone_number: '08111111111',
      role: 'ADMIN',
      position: 'Administrator',
      avatar_url: null,
      is_active: true,
      created_at: new Date().toISOString(),
    };

    let dangerousRepoBlocked = false;
    try {
      await AnnouncementRepository.publishAnnouncement({
        title: 'Uji Link Berbahaya',
        message: 'Mencoba mengirim skema berbahaya.',
        severity: 'INFO',
        audience_role: 'GURU',
        action_url: 'javascript:alert(1)',
        user: adminUser,
        token: 'MOCK_TOKEN',
      });
    } catch {
      dangerousRepoBlocked = true;
    }

    assert(
      'Wave4 XSS-02: AnnouncementRepository explicitly rejects dangerous action_url schemes',
      dangerousRepoBlocked,
      `blocked=${dangerousRepoBlocked}`
    );

    // ── 2. SMP / SMA / Wali Kelas Sub-Targeting (Wave 4) ───────────────────────
    const smpTeacher = await mockProvider.createUser(
      {
        full_name: 'Guru Matematika SMP',
        nip: 'NPP_SMP_01',
        phone_number: '08120001',
        role: 'GURU',
        position: 'Guru Mata Pelajaran',
        teaching_assignment: 'Matematika (SMP)',
      },
      'MOCK_TOKEN'
    );

    const smaTeacher = await mockProvider.createUser(
      {
        full_name: 'Guru Biologi SMA',
        nip: 'NPP_SMA_01',
        phone_number: '08120002',
        role: 'GURU',
        position: 'Guru Mata Pelajaran',
        teaching_assignment: ['Biologi SMA'],
      },
      'MOCK_TOKEN'
    );

    const waliTeacher = await mockProvider.createUser(
      {
        full_name: 'Wali Kelas 9A',
        nip: 'NPP_WALI_01',
        phone_number: '08120003',
        role: 'GURU',
        position: 'Wali Kelas IX-A',
        teaching_assignment: 'IPA SMP',
      },
      'MOCK_TOKEN'
    );

    // Publish SMP-only broadcast
    AnnouncementRepository.clearCooldown();
    const smpBroadcast = await AnnouncementRepository.publishAnnouncement({
      title: 'Rapat Kurikulum Jenjang SMP',
      message: 'Pertemuan koordinasi khusus dewan guru SMP pukul 13.00 WIB.',
      severity: 'INFO',
      audience_role: 'GURU_SMP',
      action_url: '/?tab=JADWAL',
      user: adminUser,
      token: 'MOCK_TOKEN',
    });

    AnnouncementRepository.clearCooldown();
    const smaBroadcast = await AnnouncementRepository.publishAnnouncement({
      title: 'Asesmen Praktikum SMA',
      message: 'Penjadwalan laboratorium khusus dewan guru SMA.',
      severity: 'INFO',
      audience_role: 'GURU_SMA',
      action_url: '/?tab=JADWAL',
      user: adminUser,
      token: 'MOCK_TOKEN',
    });

    AnnouncementRepository.clearCooldown();
    const waliBroadcast = await AnnouncementRepository.publishAnnouncement({
      title: 'Rekap Rapor Wali Kelas',
      message: 'Mohon seluruh wali kelas melengkapi catatan rapor akhir semester.',
      severity: 'WARNING',
      audience_role: 'WALI_KELAS',
      action_url: '/?tab=BERANDA',
      user: adminUser,
      token: 'MOCK_TOKEN',
    });

    const smpFeed = await mockProvider.getNotifications(smpTeacher.id, 'MOCK_TOKEN', 'GURU', true);
    const smaFeed = await mockProvider.getNotifications(smaTeacher.id, 'MOCK_TOKEN', 'GURU', true);
    const waliFeed = await mockProvider.getNotifications(waliTeacher.id, 'MOCK_TOKEN', 'GURU', true);

    assert(
      'Wave4 SubTarget-01: GURU_SMP broadcast delivered to SMP teacher and excluded from SMA teacher',
      smpFeed.some((n) => n.id === smpBroadcast.notificationId) &&
        !smaFeed.some((n) => n.id === smpBroadcast.notificationId),
      `smpHas=${smpFeed.some((n) => n.id === smpBroadcast.notificationId)}, smaHas=${smaFeed.some((n) => n.id === smpBroadcast.notificationId)}`
    );

    assert(
      'Wave4 SubTarget-02: GURU_SMA broadcast delivered to SMA teacher and excluded from SMP teacher',
      smaFeed.some((n) => n.id === smaBroadcast.notificationId) &&
        !smpFeed.some((n) => n.id === smaBroadcast.notificationId),
      `smaHas=${smaFeed.some((n) => n.id === smaBroadcast.notificationId)}`
    );

    const directHomeroomMatch = matchesNotificationAudience(
      { userId: 'u_w1', userRole: 'GURU', isHomeroomTeacher: true, homeroomClass: '11-A' },
      { audience_role: 'WALI_KELAS' }
    );
    const nonHomeroomMatch = matchesNotificationAudience(
      { userId: 'u_g1', userRole: 'GURU', isHomeroomTeacher: false },
      { audience_role: 'WALI_KELAS' }
    );

    assert(
      'Wave4 SubTarget-03: WALI_KELAS broadcast delivered to active Wali Kelas and excluded from non-homeroom guru',
      waliFeed.some((n) => n.id === waliBroadcast.notificationId) &&
        !smaFeed.some((n) => n.id === waliBroadcast.notificationId) &&
        directHomeroomMatch &&
        !nonHomeroomMatch,
      `waliFeedHas=${waliFeed.some((n) => n.id === waliBroadcast.notificationId)}`
    );

    // ── 3. Idempotency & Deleted Broadcast Cleanup (Wave 3) ────────────────────
    AnnouncementRepository.clearCooldown();
    const idempFirst = await mockProvider.createBroadcastNotification({
      title: 'Siaran Idempoten',
      message: 'Pesan tidak boleh tercetak ganda walau tombol tertekan dua kali.',
      audience_role: 'ALL',
      client_request_id: 'req_unique_001',
    });
    const idempSecond = await mockProvider.createBroadcastNotification({
      title: 'Siaran Idempoten',
      message: 'Pesan tidak boleh tercetak ganda walau tombol tertekan dua kali.',
      audience_role: 'ALL',
      client_request_id: 'req_unique_001',
    });

    assert(
      'Wave3 Idempotency-01: Repeated submission with same client_request_id returns deduplicated existing ID',
      Boolean(idempFirst.notificationId) && idempFirst.notificationId === idempSecond.notificationId,
      `id1=${idempFirst.notificationId}, id2=${idempSecond.notificationId}`
    );

    if (smpBroadcast.notificationId) {
      await AnnouncementRepository.deleteAnnouncement(smpBroadcast.notificationId, adminUser, 'MOCK_TOKEN');
    }
    const smpFeedAfterDelete = await mockProvider.getNotifications(smpTeacher.id, 'MOCK_TOKEN', 'GURU', true);
    const historyAfterDelete = await AnnouncementRepository.getBroadcastHistory('MOCK_TOKEN', 50);

    assert(
      'Wave3 DeleteSync-01: Deleted broadcast is purged immediately from both admin history and teacher feed',
      !smpFeedAfterDelete.some((n) => n.id === smpBroadcast.notificationId) &&
        !historyAfterDelete.some((n) => n.id === smpBroadcast.notificationId),
      `removedId=${smpBroadcast.notificationId}`
    );

    // ── 4. Cross-Device Preferences Sync & Corrupt Storage Safety (Waves 2 & 3) ─
    await mockProvider.saveNotificationPreferences(
      smpTeacher.id,
      {
        push_enabled: true,
        attendance_enabled: false,
        leave_enabled: true,
        schedule_enabled: false,
        sound_enabled: true,
        chime_enabled: false,
        attendance_sound_enabled: false,
        voice_enabled: false,
        quiet_hours_enabled: false,
        voice_config: { pitch: 1.15, rate: 1.05, selectedVoiceURI: 'DEFAULT_ID' },
      },
      'MOCK_TOKEN'
    );

    const syncedPrefs = await NotificationService.syncPreferencesFromCloud(smpTeacher.id, 'MOCK_TOKEN');

    assert(
      'Wave2/3 PrefSync-01: Cloud notification & audio preferences sync accurately to SoundService & SpeechService',
      Boolean(syncedPrefs) &&
        syncedPrefs?.attendance_enabled === false &&
        syncedPrefs?.chime_enabled === false &&
        syncedPrefs?.quiet_hours_start === null &&
        SoundService.getIsChimeMuted() === true &&
        SoundService.getIsAttendanceSoundMuted() === true &&
        SpeechService.getIsEnabled() === false,
      `chimeMuted=${SoundService.getIsChimeMuted()}, attMuted=${SoundService.getIsAttendanceSoundMuted()}, voiceEnabled=${SpeechService.getIsEnabled()}`
    );

    // Malformed localStorage resilience check
    let corruptHandledSafely = true;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('smart_absensi_voice_config_corrupt_probe', '{{not_valid_json');
      }
      SpeechService.setUser('corrupt_probe');
      const fallbackCfg = SpeechService.getConfig();
      if (!fallbackCfg || typeof fallbackCfg.pitch !== 'number') {
        corruptHandledSafely = false;
      }
    } catch {
      corruptHandledSafely = false;
    }

    assert(
      'Wave3 StorageGuard-01: Malformed localStorage JSON recovers cleanly to safe defaults without crashing',
      corruptHandledSafely,
      `safeRecovery=${corruptHandledSafely}`
    );

    // Restore default audio/speech service states for downstream tests
    SoundService.setMuted(false);
    SoundService.setChimeMuted(false);
    SoundService.setAttendanceSoundMuted(false);
    SpeechService.setEnabled(true);

    // ── 5. Batch Read State Isolation (Wave 2 & 4) ─────────────────────────────
    if (smaBroadcast.notificationId && waliBroadcast.notificationId) {
      await mockProvider.markNotificationsAsRead(
        {
          user_id: waliTeacher.id,
          notification_ids: [smaBroadcast.notificationId, waliBroadcast.notificationId],
        },
        'MOCK_TOKEN'
      );

      const waliRefetched = await mockProvider.getNotifications(waliTeacher.id, 'MOCK_TOKEN', 'GURU', true);
      const smaTeacherRefetched = await mockProvider.getNotifications(smaTeacher.id, 'MOCK_TOKEN', 'GURU', true);
      const waliItem = waliRefetched.find((n) => n.id === waliBroadcast.notificationId);
      const smaItem = smaTeacherRefetched.find((n) => n.id === smaBroadcast.notificationId);

      assert(
        'Wave2/4 UnreadIsolation-01: Batch mark-as-read persists per user without polluting other teachers',
        waliItem?.is_read === true && smaItem?.is_read === false,
        `waliRead=${waliItem?.is_read}, smaRead=${smaItem?.is_read}`
      );
    }

    // ── 6. Cross-Phone Check-In & Leave Visibility (Wave 5) ────────────────────
    const activityRes = await mockProvider.createActivityNotification({
      activity_kind: 'CHECK_IN',
      time_str: '06:55 WIB',
      status_label: 'HADIR',
      client_request_id: 'wave5_client_checkin_01',
    });
    const smpAfterActivity = await mockProvider.getNotifications(smpTeacher.id, 'MOCK_TOKEN', 'GURU', true);
    const smaAfterActivity = await mockProvider.getNotifications(smaTeacher.id, 'MOCK_TOKEN', 'GURU', true);
    const adminAfterActivity = await mockProvider.getNotifications(adminUser.id, 'MOCK_TOKEN', 'ADMIN', true);

    const leaveBcast = NotificationService.broadcastTeacherLeaveAnnouncement(
      'Rina Wati, S.Pd.',
      'IZIN',
      '2026-12-09',
      '2026-12-09',
      'Izin urusan keluarga',
      'Kelas VII-B kerjakan halaman 24'
    );

    assert(
      'Wave5 CrossPhoneFeed-01: Attendance & Leave broadcasts reach every role feed (SMP Guru, SMA Guru, Admin) without hiding notifications',
      Boolean(activityRes.notificationId) &&
        smpAfterActivity.some((n) => n.id === activityRes.notificationId) &&
        smaAfterActivity.some((n) => n.id === activityRes.notificationId) &&
        adminAfterActivity.some((n) => n.id === activityRes.notificationId) &&
        leaveBcast.roleTarget === 'ALL',
      `actId=${activityRes.notificationId}, leaveRole=${leaveBcast.roleTarget}`
    );
  } finally {
    AnnouncementRepository.clearCooldown();
    AnnouncementRepository.clearHistory();
    ProviderFactory.setProvider(prevProvider);
  }

  return { passed, failed, results };
}
