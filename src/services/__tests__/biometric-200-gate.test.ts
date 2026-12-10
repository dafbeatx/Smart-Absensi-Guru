/**
 * SMART ABSENSI GURU — BIOMETRIC 200-POINT MONTHLY GATE & STRICT GEOFENCE TEST SUITE
 * Memvalidasi:
 * 1. Syarat minimal 200 poin pada bulan berjalan waktu Jakarta (Asia/Jakarta, YYYY-MM).
 * 2. Reset otomatis saat pergantian bulan WIB (log bulan lalu & VOIDED tidak dihitung).
 * 3. Pemberlakuan seragam untuk seluruh role (GURU, ADMIN, KEPSEK, OPERATOR).
 * 4. Pengurangan penalti net points & anti double-counting saat penggabungan log.
 * 5. Radius Biometrik ketat 50m–100m (terpisah dari buffer QR Poster Pintu 500m).
 * 6. Invarian source code bahwa seluruh dashboard & SupabaseProvider menegakkan gerbang ini.
 */

import type { TestSuiteResult } from '../test-runner.service';
import type { TeacherPointLog } from '../../types/database.types';
import {
  BIOMETRIC_UNLOCK_MIN_POINTS,
  calculateCurrentJakartaMonthPoints,
  evaluateBiometricPointsGate,
  mergeUniquePointLogs,
} from '../../utils/biometric-gate.utils';
import {
  BIOMETRIC_MAX_RADIUS_METERS,
  BIOMETRIC_MIN_RADIUS_METERS,
  evaluateServerGeofenceGate,
  getBiometricAllowedRadius,
  getEffectiveAllowedRadius,
} from '../../utils/geofence.utils';

function makePointLog(overrides: Partial<TeacherPointLog>): TeacherPointLog {
  const idx = Math.random().toString(36).slice(2, 8);
  return {
    id: `pt_${idx}`,
    user_id: 'usr_guru_1',
    date: '2026-12-10',
    points: 20,
    activity_type: 'CHECK_IN_ON_TIME',
    created_at: '2026-12-10T06:45:00+07:00',
    status: 'VALID',
    ...overrides,
  };
}

export async function runBiometric200GateTestSuite(): Promise<TestSuiteResult> {
  const results: TestSuiteResult['results'] = [];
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

  // 1. Ambang batas konstan = 200 poin
  assert(
    'Gate Constant - BIOMETRIC_UNLOCK_MIN_POINTS is strictly 200',
    BIOMETRIC_UNLOCK_MIN_POINTS === 200,
    `Value: ${BIOMETRIC_UNLOCK_MIN_POINTS}`
  );

  const decRefDate = new Date('2026-12-10T03:00:00Z'); // 2026-12-10 10:00 WIB

  // 2. 199 poin tetap terkunci, 200 poin langsung terbuka
  const logs199: TeacherPointLog[] = [
    makePointLog({ id: 'dec_1', date: '2026-12-01', points: 100 }),
    makePointLog({ id: 'dec_2', date: '2026-12-02', points: 99 }),
  ];
  const gate199 = evaluateBiometricPointsGate({
    userId: 'usr_guru_1',
    pointLogs: logs199,
    referenceDate: decRefDate,
  });
  assert(
    'Threshold 199 - Biometric stays LOCKED at 199 pts in active Jakarta month',
    !gate199.isUnlocked &&
      gate199.currentPoints === 199 &&
      gate199.remainingPoints === 1 &&
      gate199.currentMonthWib === '2026-12',
    `unlocked=${gate199.isUnlocked}, pts=${gate199.currentPoints}, month=${gate199.currentMonthWib}`
  );

  const logs200: TeacherPointLog[] = [
    ...logs199,
    makePointLog({ id: 'dec_3', date: '2026-12-03', points: 1 }),
  ];
  const gate200 = evaluateBiometricPointsGate({
    userId: 'usr_guru_1',
    pointLogs: logs200,
    referenceDate: decRefDate,
  });
  assert(
    'Threshold 200 - Biometric UNLOCKS at exactly 200 pts in active Jakarta month',
    gate200.isUnlocked &&
      gate200.currentPoints === 200 &&
      gate200.remainingPoints === 0 &&
      gate200.progressPct === 100,
    `unlocked=${gate200.isUnlocked}, pts=${gate200.currentPoints}`
  );

  // 3. Reset pergantian bulan berdasarkan zona waktu Jakarta (WIB UTC+7)
  // 2026-11-30T16:59:59Z === 2026-11-30 23:59:59 WIB (bulan 2026-11)
  // 2026-11-30T17:00:00Z === 2026-12-01 00:00:00 WIB (bulan 2026-12)
  const novEndWib = new Date('2026-11-30T16:59:59Z');
  const decStartWib = new Date('2026-11-30T17:00:00Z');
  const novOnlyLogs: TeacherPointLog[] = [
    makePointLog({ id: 'nov_1', date: '2026-11-15', points: 250 }),
  ];

  const gateBeforeMidnightWib = evaluateBiometricPointsGate({
    userId: 'usr_guru_1',
    pointLogs: novOnlyLogs,
    referenceDate: novEndWib,
  });
  const gateAfterMidnightWib = evaluateBiometricPointsGate({
    userId: 'usr_guru_1',
    pointLogs: novOnlyLogs,
    referenceDate: decStartWib,
  });
  assert(
    'WIB Month Reset - Previous month points unlock before 00:00 WIB and lock again at 00:00 WIB on 1st',
    gateBeforeMidnightWib.isUnlocked &&
      gateBeforeMidnightWib.currentMonthWib === '2026-11' &&
      !gateAfterMidnightWib.isUnlocked &&
      gateAfterMidnightWib.currentMonthWib === '2026-12' &&
      gateAfterMidnightWib.currentPoints === 0,
    `before=${gateBeforeMidnightWib.currentMonthWib}/${gateBeforeMidnightWib.isUnlocked}, after=${gateAfterMidnightWib.currentMonthWib}/${gateAfterMidnightWib.isUnlocked}`
  );

  // 4. Abaikan log VOIDED, log milik user lain, dan dukung penalti net negatif
  const mixedLogs: TeacherPointLog[] = [
    makePointLog({ id: 'v_1', date: '2026-12-01', points: 300, status: 'VOIDED' }),
    makePointLog({ id: 'other_1', user_id: 'usr_other', date: '2026-12-01', points: 300 }),
    makePointLog({ id: 'ok_1', date: '2026-12-04', points: 210, status: 'VALID' }),
    makePointLog({
      id: 'pen_1',
      date: '2026-12-05',
      points: -15,
      activity_type: 'PENALTY_ALFA',
      status: 'VALID',
    }),
  ];
  const mixedPoints = calculateCurrentJakartaMonthPoints('usr_guru_1', mixedLogs, decRefDate);
  const mixedGate = evaluateBiometricPointsGate({
    userId: 'usr_guru_1',
    pointLogs: mixedLogs,
    referenceDate: decRefDate,
  });
  assert(
    'Void & Penalty Integrity - Excludes VOIDED/other users and applies signed penalty (210 - 15 = 195 < 200 -> LOCKED)',
    mixedPoints.currentMonthWib === '2026-12' &&
      mixedPoints.currentPoints === 195 &&
      !mixedGate.isUnlocked,
    `month=${mixedPoints.currentMonthWib}, netPoints=${mixedPoints.currentPoints}, unlocked=${mixedGate.isUnlocked}`
  );

  // 5. Deduplikasi penggabungan primary + secondary point logs (anti double-count)
  const sharedKey = 'checkin_usr_guru_1_2026-12-05';
  const primaryHalf: TeacherPointLog[] = [
    makePointLog({ id: 'log_a', idempotency_key: sharedKey, date: '2026-12-05', points: 120 }),
  ];
  const secondaryOverlap: TeacherPointLog[] = [
    makePointLog({ id: 'log_b', idempotency_key: sharedKey, date: '2026-12-05', points: 120 }),
    makePointLog({ id: 'log_a', date: '2026-12-05', points: 120 }),
  ];
  const mergedLogs = mergeUniquePointLogs(primaryHalf, secondaryOverlap);
  const dedupedGate = evaluateBiometricPointsGate({
    userId: 'usr_guru_1',
    pointLogs: primaryHalf,
    secondaryPointLogs: secondaryOverlap,
    referenceDate: decRefDate,
  });
  assert(
    'Deduplication - Overlapping primary & secondary logs (120 + duplicate 120) do NOT double-count into 240',
    mergedLogs.length === 1 && dedupedGate.currentPoints === 120 && !dedupedGate.isUnlocked,
    `mergedCount=${mergedLogs.length}, pts=${dedupedGate.currentPoints}`
  );

  // 6. Penegakan seragam untuk semua role (GURU, ADMIN, KEPSEK, OPERATOR) tanpa pengecualian
  const roles = ['GURU', 'ADMIN', 'KEPSEK', 'OPERATOR'] as const;
  const allRolesRespect200Gate = roles.every((role) => {
    const uid = `usr_${role.toLowerCase()}`;
    const lockedGate = evaluateBiometricPointsGate({
      userId: uid,
      pointLogs: [makePointLog({ id: `low_${role}`, user_id: uid, date: '2026-12-01', points: 180 })],
      referenceDate: decRefDate,
    });
    const unlockedGate = evaluateBiometricPointsGate({
      userId: uid,
      pointLogs: [makePointLog({ id: `high_${role}`, user_id: uid, date: '2026-12-01', points: 205 })],
      referenceDate: decRefDate,
    });
    return !lockedGate.isUnlocked && unlockedGate.isUnlocked;
  });
  assert(
    'Uniform Policy - GURU, ADMIN, KEPSEK, and OPERATOR all require >= 200 monthly points uniformly',
    allRolesRespect200Gate
  );

  // 7. Geofence ketat Biometrik (50m–100m) vs Door Poster QR (500m)
  assert(
    'Strict Biometric Radius - Clamps configured radius strictly within 50m..100m (defaults to 100m)',
    BIOMETRIC_MIN_RADIUS_METERS === 50 &&
      BIOMETRIC_MAX_RADIUS_METERS === 100 &&
      getBiometricAllowedRadius(undefined) === 100 &&
      getBiometricAllowedRadius(25) === 50 &&
      getBiometricAllowedRadius(75) === 75 &&
      getBiometricAllowedRadius(500) === 100,
    `r(25)=${getBiometricAllowedRadius(25)}, r(75)=${getBiometricAllowedRadius(75)}, r(500)=${getBiometricAllowedRadius(500)}`
  );

  // Rumah guru dekat sekolah = 140m (akurasi 15m):
  // - Scan QR Poster Pintu (500m) tetap diterima.
  // - Absen Sidik Jari (max 100m + max 25m GPS compensation = 125m) WAJIB DITOLAK.
  // - Sidik Jari di dalam halaman sekolah = 70m diterima.
  const qrPosterRadius = getEffectiveAllowedRadius(100, 500);
  const bioStrictRadius = getBiometricAllowedRadius(100);

  const nearHomeQrGate = evaluateServerGeofenceGate({
    rawDistanceMeters: 140,
    gpsAccuracy: 15,
    allowedRadiusMeters: qrPosterRadius,
    isBiometric: false,
  });
  const nearHomeBioGate = evaluateServerGeofenceGate({
    rawDistanceMeters: 140,
    gpsAccuracy: 15,
    allowedRadiusMeters: bioStrictRadius,
    isBiometric: true,
  });
  const insideSchoolBioGate = evaluateServerGeofenceGate({
    rawDistanceMeters: 70,
    gpsAccuracy: 10,
    allowedRadiusMeters: bioStrictRadius,
    isBiometric: true,
  });

  assert(
    'Anti Home Check-In - Teacher 140m away (near school) passes Door Poster QR (500m) but is REJECTED by Biometric (100m), while 70m inside school passes',
    qrPosterRadius === 500 &&
      bioStrictRadius === 100 &&
      nearHomeQrGate.isAllowed &&
      !nearHomeBioGate.isAllowed &&
      insideSchoolBioGate.isAllowed,
    `qr500=${nearHomeQrGate.isAllowed}, bio140m=${nearHomeBioGate.isAllowed}, bio70m=${insideSchoolBioGate.isAllowed}`
  );

  // 8. Invarian kode sumber (Node CLI runtime only, aman terhadap browser bundle Vite)
  const isNodeRuntime =
    typeof window === 'undefined' && typeof process !== 'undefined' && Boolean(process.versions?.node);

  if (isNodeRuntime) {
    try {
      const fsModId = ['node', 'fs'].join(':');
      const pathModId = ['node', 'path'].join(':');
      const fs = (await import(/* @vite-ignore */ fsModId)) as typeof import('node:fs');
      const path = (await import(/* @vite-ignore */ pathModId)) as typeof import('node:path');
      const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

      const bioModalSrc = readSrc('src/features/guru/components/BiometricAttendanceModal.tsx');
      const supaProviderSrc = readSrc('src/providers/supabase-provider.service.ts');
      const engineSrc = readSrc('src/services/attendance-engine.service.ts');
      const guruPageSrc = readSrc('src/features/dashboard/pages/GuruDashboardPage.tsx');
      const kepsekPageSrc = readSrc('src/features/kepsek/pages/KepsekDashboardPage.tsx');
      const adminPageSrc = readSrc('src/features/admin/pages/AdminDashboardPage.tsx');

      assert(
        'Source Invariant - BiometricAttendanceModal enforces BiometricPointsGateResult, Lock icon, & getBiometricAllowedRadius',
        bioModalSrc.includes('BiometricPointsGateResult') &&
          bioModalSrc.includes('biometricGate') &&
          bioModalSrc.includes('getBiometricAllowedRadius') &&
          bioModalSrc.includes('Lock')
      );

      assert(
        'Source Invariant - SupabaseProvider enforces 200-pt gate & tight biometric radius separately from 500m QR buffer',
        supaProviderSrc.includes('evaluateBiometricPointsGate') &&
          supaProviderSrc.includes('getBiometricAllowedRadius') &&
          supaProviderSrc.includes('isBiometricAttempt')
      );

      assert(
        'Source Invariant - AttendanceEngine uses getBiometricAllowedRadius for biometric pipeline',
        engineSrc.includes('getBiometricAllowedRadius')
      );

      assert(
        'Source Invariant - Guru, Kepsek, & Admin dashboards all wire evaluateBiometricPointsGate & biometricGate prop',
        guruPageSrc.includes('evaluateBiometricPointsGate') &&
          guruPageSrc.includes('biometricGate={myBiometricPointGate}') &&
          kepsekPageSrc.includes('evaluateBiometricPointsGate') &&
          kepsekPageSrc.includes('biometricGate={kepsekBiometricGate}') &&
          adminPageSrc.includes('evaluateBiometricPointsGate') &&
          adminPageSrc.includes('biometricGate={adminBiometricGate}')
      );
    } catch (err) {
      assert('Source Invariant - Node file verification ran without exception', false, String(err));
    }
  } else {
    assert('Source Invariant - Skipped fs check in browser runtime safely', true);
  }

  return {
    suiteName: 'Biometric 200-Point Monthly Lock & Strict Radius',
    passed,
    failed,
    results,
  };
}
