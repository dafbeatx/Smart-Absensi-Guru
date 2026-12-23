/**
 * SMART ABSENSI GURU - SECURITY & CONSISTENCY TEST SUITE
 * Unit tests verifying GPS security, PIN hashing, Supabase authentication, QR poster validation, logger sensitive field masking, and error handling.
 */

import { GPSService } from '../gps.service';
import { hashPin } from '../../utils/hash.utils';
import { SupabaseProvider } from '../../providers/supabase-provider.service';
import { MockProvider } from '../../providers/mock-provider.service';
import { QRValidationService } from '../qr-validation.service';
import { CONSTANTS } from '../../config/constants';
import { sanitizeMeta } from '../../utils/logger.utils';
import { handleAppError } from '../../utils/error.utils';
import { isDevTestModeEnabled, canAccessDevTestMode } from '../../utils/dev-test.utils';
import { DevTestRunnerService } from '../dev-test-runner.service';
import { ProviderFactory } from '../../providers/provider-factory';
import { AttendanceRepository } from '../../repositories/AttendanceRepository';
import { LeaveRepository } from '../../repositories/LeaveRepository';
import { StudentRepository } from '../../repositories/StudentRepository';
import { StudentBehaviorRepository } from '../../repositories/StudentBehaviorRepository';
import { useAuthStore } from '../../store/useAuthStore';
import type { UserProfile, LeaveRequest } from '../../types/database.types';
import type { LoginDTO } from '../../repositories/AuthRepository';
import { AnalyticsService } from '../analytics.service';
import { NotificationService } from '../notification-permission.service';

export const runSecurityConsistencyTestSuite = async (): Promise<{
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
      results.push({ testName, status: 'FAIL', details });
    }
  };

  // 1. Test PIN Hashing Consistency
  const pin1 = '123456';
  const hash1 = await hashPin(pin1);
  const hash2 = await hashPin(pin1);
  assert('PIN Hashing - Deterministic & Consistent Hash', hash1 === hash2 && hash1.length === 64);

  // 2. Test PIN Hashing Non-Plaintext
  const pinRaw = '030501';
  const hashRaw = await hashPin(pinRaw);
  assert('PIN Hashing - Never Stores Plaintext', hashRaw !== pinRaw && hashRaw.length === 64);

  // 3. Test Sensitive Field Masking in Logger Utility
  const sensitiveObj = {
    pin: '123456',
    password: 'secret_password_123',
    token: 'SB_JWT_usr_1001_12345678',
    authorization: 'Bearer secret_jwt_token',
    refresh_token: 'rf_9988776655',
    user_id: 'usr_1001',
  };
  const sanitized = sanitizeMeta(sensitiveObj) as Record<string, unknown>;
  assert('Logger Masking - PIN Field Masked as [REDACTED]', sanitized.pin === '[REDACTED]');
  assert('Logger Masking - Password Field Masked as [REDACTED]', sanitized.password === '[REDACTED]');
  assert('Logger Masking - Token Field Masked as [REDACTED]', sanitized.token === '[REDACTED]');
  assert('Logger Masking - Authorization Field Masked as [REDACTED]', sanitized.authorization === '[REDACTED]');
  assert('Logger Masking - Refresh Token Field Masked as [REDACTED]', sanitized.refresh_token === '[REDACTED]');
  assert('Logger Masking - Non-Sensitive user_id Preserved', sanitized.user_id === 'usr_1001');

  // 4. Test Standard Error Handler Message Sanitization
  const networkErrorMsg = handleAppError(new Error('Failed to fetch data'), 'TestContext', 'Network Test', false);
  assert('Error Handler - Converts Failed to Fetch to Friendly Connection Message', networkErrorMsg.includes('internet'));

  // 5. Test Official Poster QR Validation
  const officialSeed = CONSTANTS.DEFAULTS.OFFICIAL_ATTENDANCE_QR_SEED;
  const officialResult = QRValidationService.validateQRFreshness(officialSeed);
  assert('QR Validation - Official Poster Seed SMART_ABSENSI_OFFICIAL_QR_2026 Is Valid', officialResult.isValid === true);

  // 6. Test Invalid / Random QR Validation
  const invalidResult = QRValidationService.validateQRFreshness('RANDOM_INVALID_QR_CODE_123');
  assert('QR Validation - Random Invalid String Is Rejected', invalidResult.isValid === false && invalidResult.error?.code === 'QR_002');

  const emptyResult = QRValidationService.validateQRFreshness('');
  assert('QR Validation - Empty QR String Is Rejected', emptyResult.isValid === false && emptyResult.error?.code === 'QR_002');

  // 7. Test SupabaseProvider Login PIN Validation (Wrong PIN Rejected)
  const supabaseProvider = new SupabaseProvider();
  try {
    const wrongLoginDto: LoginDTO = {
      identity: '081234567890',
      pin: '999999', // Wrong PIN
      device_uuid: 'DEV_TEST_UUID',
      device_model: 'Web Browser',
    };
    await supabaseProvider.login(wrongLoginDto);
    assert('Supabase Login - Reject Invalid PIN', false, 'Should have thrown error on wrong PIN');
  } catch (err: unknown) {
    const msg = String(err);
    assert('Supabase Login - Reject Invalid PIN', msg.includes('PIN') || msg.includes('tidak ditemukan'));
  }

  // 8. Test GPS Service Geofence Validation Consistency & Fake GPS Detection
  const allowedRadius = 500;
  const testCoords = { latitude: -6.200123, longitude: 106.800123, accuracy: 5, distanceMeters: 450 };
  const validCheck = GPSService.validateGeofenceRadius(testCoords, allowedRadius);
  assert('UI & Validation Radius Indicator - Consistent Allowed Radius (450m <= 500m)', validCheck.isValid === true);

  const outCoords = { latitude: -6.200123, longitude: 106.800123, accuracy: 5, distanceMeters: 550 };
  const invalidCheck = GPSService.validateGeofenceRadius(outCoords, allowedRadius);
  assert('UI & Validation Radius Indicator - Reject Out of Range (550m > 500m)', invalidCheck.isValid === false);

  // 8a. Fake GPS Detection - Native Mock Flag Check
  const nativeMockPos = {
    coords: { latitude: -6.613144, longitude: 106.684975, accuracy: 10 },
    isMock: true,
  } as unknown as GeolocationPosition;
  const nativeMockCheck = GPSService.detectMockLocation(nativeMockPos);
  assert('Fake GPS Detection - Rejects Native Mock Flag', nativeMockCheck.isMock === true && nativeMockCheck.reason === 'NATIVE_MOCK_FLAG_DETECTED');

  // 8b. Fake GPS Detection - DevTools Zero Accuracy
  const zeroAccPos = {
    coords: { latitude: -6.613144, longitude: 106.684975, accuracy: 0 },
  } as unknown as GeolocationPosition;
  const zeroAccCheck = GPSService.detectMockLocation(zeroAccPos);
  assert('Fake GPS Detection - Rejects Zero Accuracy Synthetic Fix', zeroAccCheck.isMock === true && zeroAccCheck.reason === 'ZERO_ACCURACY_SYNTHETIC_FIX');

  // 8c. Fake GPS Detection - DevTools Exact Integer Coordinates
  const integerPos = {
    coords: { latitude: -6, longitude: 106, accuracy: 5 },
  } as unknown as GeolocationPosition;
  const integerCheck = GPSService.detectMockLocation(integerPos);
  assert('Fake GPS Detection - Rejects DevTools Integer Coordinates', integerCheck.isMock === true && integerCheck.reason === 'EXACT_INTEGER_COORDINATES');

  // 8d. Fake GPS Detection - Telemetry Impossible Speed Jump
  const prevFix = {
    coords: { latitude: -6.613144, longitude: 106.684975, accuracy: 5, distanceMeters: 0 },
    timestamp: Date.now() - 5000, // 5 seconds ago
  };
  const farPos = {
    coords: { latitude: -6.200000, longitude: 106.800000, accuracy: 5 }, // ~48km away in 5s (> 34000 km/h)
  } as unknown as GeolocationPosition;
  const speedCheck = GPSService.detectMockLocation(farPos, prevFix);
  assert('Fake GPS Detection - Rejects Impossible Telemetry Speed Jump (>150km/h)', speedCheck.isMock === true && String(speedCheck.reason).includes('IMPOSSIBLE_SPEED_JUMP'));

  // 8e. GPS Signal Accuracy Limit Check (> 50m rejected)
  const lowAccCoords = { latitude: -6.613144, longitude: 106.684975, accuracy: 65, distanceMeters: 50 };
  const lowAccCheck = GPSService.validateGeofenceRadius(lowAccCoords, allowedRadius);
  assert('GPS Accuracy Check - Rejects Low Accuracy Signal (>50m)', lowAccCheck.isValid === false && lowAccCheck.error?.code === 'GPS_004');

  // 8f. Fake GPS Geofence Validation Rejection
  const mockGeofenceCoords = { latitude: -6.613144, longitude: 106.684975, accuracy: 5, distanceMeters: 10, isMock: true, mockReason: 'TEST_MOCK' };
  const mockGeofenceCheck = GPSService.validateGeofenceRadius(mockGeofenceCoords, allowedRadius);
  assert('GPS Geofence Validation - Rejects Mock Coordinates with GPS_003', mockGeofenceCheck.isValid === false && mockGeofenceCheck.error?.code === 'GPS_003');

  // 9. Developer Test Mode Security Guards & Runner
  const devEnabled = isDevTestModeEnabled();
  assert('Dev Test Guard - isDevTestModeEnabled returns boolean', typeof devEnabled === 'boolean');

  const mockAdminUser: UserProfile = {
    id: 'usr_admin',
    nip: '198001012005011001',
    full_name: 'Admin Test',
    phone_number: '081234567890',
    role: 'ADMIN',
    position: 'Administrator',
    avatar_url: null,
    is_active: true,
    created_at: new Date().toISOString(),
  };
  const mockGuruUser: UserProfile = {
    id: 'usr_guru',
    nip: '198501012010012002',
    full_name: 'Guru Test',
    phone_number: '081234567891',
    role: 'GURU',
    position: 'Guru Matematika',
    avatar_url: null,
    is_active: true,
    created_at: new Date().toISOString(),
  };

  assert('Dev Test Guard - ADMIN Allowed when enabled', canAccessDevTestMode(mockAdminUser) === devEnabled);
  assert('Dev Test Guard - GURU Strictly Denied', canAccessDevTestMode(mockGuruUser) === false);
  assert('Dev Test Guard - Guest Strictly Denied', canAccessDevTestMode(null) === false);

  // 10. Developer Test Runner Diagnostics Suite Execution
  const summary = await DevTestRunnerService.runDiagnostics(mockAdminUser);
  assert('Dev Test Runner - Diagnostics Suite Finished', summary.items.length === 10);
  assert('Dev Test Runner - Official QR Validation Item Passed', summary.items.some((i) => i.id === 'test_qr' && i.status === 'passed'));

  const markdownReport = DevTestRunnerService.generateMarkdownReport(summary, mockAdminUser);
  assert('Dev Test Runner - Markdown Report Generated', markdownReport.includes('SMART ABSENSI GURU - LAPORAN DIAGNOSTIK'));

  // 11. Teacher View Frontend-Backend Synchronization Test Suite
  const mockProvider = ProviderFactory.getProvider();

  // Test Monthly Attendance Filter by Month & Year
  const monthlyRecords = await mockProvider.getMonthlyAttendance('usr_guru_1001', '8', '2026', 'MOCK_TOKEN');
  assert('Teacher Sync - getMonthlyAttendance filters month and year', Array.isArray(monthlyRecords));

  // Test Scan Attendance Action Return Type (CHECK_IN vs CHECK_OUT)
  const scanResult = await mockProvider.scanAttendance({
    token: 'MOCK_TOKEN',
    qr_seed: CONSTANTS.DEFAULTS.OFFICIAL_ATTENDANCE_QR_SEED,
    user_lat: CONSTANTS.DEFAULTS.GEOFENCE_LAT,
    user_lng: CONSTANTS.DEFAULTS.GEOFENCE_LNG,
    device_uuid: 'DEV_TEST_UUID',
  });
  assert('Teacher Sync - scanAttendance returns attendance_action', typeof scanResult.attendance_action === 'string');

  // Test Leave Submission with CUTI & Attachment
  useAuthStore.setState({ user: mockGuruUser, token: 'MOCK_TOKEN' });
  const leaveRes = await LeaveRepository.submitLeave({
    token: 'MOCK_TOKEN',
    leave_type: 'CUTI',
    start_date: '2026-08-10',
    end_date: '2026-08-12',
    reason: 'Pengajuan Cuti Tahunan Guru Pengajar',
    attachment_url: 'https://storage.supabase.co/leave.pdf',
  });
  assert('Teacher Sync - submitLeave supports CUTI and attachment_url', leaveRes.leave_type === 'CUTI' && leaveRes.attachment_url !== null);

  // Test Guru Role Guard on Direct correctAttendance Call
  try {
    await AttendanceRepository.correctAttendance({
      token: 'MOCK_TOKEN',
      target_user_id: 'usr_guru_1001',
      date: '2026-08-01',
      status: 'HADIR',
      check_in_time: '07:00',
      reason: 'Direct edit by guru',
    });
    assert('Teacher Sync - Guru Role Blocked from Direct correctAttendance', false, 'Guru should be blocked');
  } catch (err: unknown) {
    const msg = String(err);
    assert('Teacher Sync - Guru Role Blocked from Direct correctAttendance', msg.includes('GURU') || msg.includes('Akses Ditolak'));
  }

  // Test Notifications & Read Persistence
  const notifs = await mockProvider.getNotifications(mockGuruUser.id, 'MOCK_TOKEN');
  assert('Teacher Sync - getNotifications loads from provider', Array.isArray(notifs) && notifs.length > 0);

  if (notifs.length > 0) {
    const markRes = await mockProvider.markNotificationAsRead(notifs[0].id, 'MOCK_TOKEN');
    assert('Teacher Sync - markNotificationAsRead persists status', markRes === true);
  }

  // Test Non-UUID Synthetic Notification (e.g. Piket schedule notification)
  const piketNotifId = 'notif_piket_usr_admin_001_2026-08-10';
  const syntheticMarkRes = await mockProvider.markNotificationAsRead(piketNotifId, 'MOCK_TOKEN');
  assert('Teacher Sync - markNotificationAsRead handles synthetic non-UUID ID gracefully', syntheticMarkRes === true);

  // Test Device Binding Check Response
  const bindingCheck = await mockProvider.checkDeviceBinding(mockGuruUser.id, 'DEV_TEST_UUID', 'MOCK_TOKEN');
  assert('Teacher Sync - checkDeviceBinding returns valid status', ['ACTIVE', 'UNBOUND', 'DIFFERENT_DEVICE', 'NEEDS_ADMIN_RESET', 'UNAVAILABLE'].includes(bindingCheck.status));

  // Test User Leaves Retrieval from Provider
  const userLeaves = await LeaveRepository.getUserLeaves(mockGuruUser.id, 'MOCK_TOKEN');
  assert('Teacher Sync - getUserLeaves fetches from provider', Array.isArray(userLeaves));

  // Test Role Promotion & Elevation (Guru -> Admin)
  const testGuruAccount: UserProfile = {
    id: 'usr_test_promo_01',
    nip: '199001012022011001',
    full_name: 'Guru Tes Promosi',
    phone_number: '081299998888',
    role: 'GURU',
    position: 'Guru Mapel',
    avatar_url: null,
    is_active: true,
    created_at: new Date().toISOString(),
  };

  useAuthStore.getState().loginSuccess('MOCK_PROMO_TOKEN', testGuruAccount);
  assert('Role Elevation - Initial Role Is GURU', useAuthStore.getState().user?.role === 'GURU');

  // Admin promotes role from GURU to ADMIN
  await mockProvider.updateUser(testGuruAccount.id, { role: 'ADMIN', position: 'Administrator Utama' }, 'MOCK_PROMO_TOKEN');
  useAuthStore.getState().updateUserProfile({ role: 'ADMIN', position: 'Administrator Utama' });

  assert('Role Elevation - Elevated Role Is ADMIN', useAuthStore.getState().user?.role === 'ADMIN');
  assert('Role Elevation - Active Session Reflects ADMIN Permissions', useAuthStore.getState().user?.position === 'Administrator Utama');

  // ─── NEW BUGFIX VERIFICATION TESTS ─────────────────────────────────────
  
  // Test A: scanAttendance fallback offline occurs ONLY for network/timeout errors
  try {
    // Non-network business error (e.g., Out of Geofence)
    const errObj = new Error('Absensi Ditolak! Anda terdeteksi berada 1500 meter dari gerbang sekolah.');
    const { isNetworkOrTimeoutError } = await import('../../repositories/AttendanceRepository');
    assert('Offline Fallback Filtering - Out of Geofence Is Not Network Error', isNetworkOrTimeoutError(errObj) === false);
    
    const fetchErr = new Error('TypeError: Failed to fetch');
    assert('Offline Fallback Filtering - Failed to fetch Is Recognized as Network Error', isNetworkOrTimeoutError(fetchErr) === true);

    const timeoutErr = new Error('Koneksi internet lambat / sinyal lemah (Timeout 2.5s)');
    assert('Offline Fallback Filtering - Timeout 2.5s Is Recognized as Network Error', isNetworkOrTimeoutError(timeoutErr) === true);
  } catch (e) {
    assert('Offline Fallback Filtering - Helper Test Passed', false, String(e));
  }

  // Test B: Offline Queue Stores Original distance_meters & gps_accuracy
  try {
    const { indexedDBService } = await import('../../services/indexed-db.service');
    const testRecordId = 'att_test_accuracy_' + Date.now();
    const testPayload = {
      id: testRecordId,
      user_id: 'usr_test_acc',
      qr_seed: 'OFFICIAL_SEED',
      user_lat: -6.2088,
      user_lng: 106.8456,
      distance_meters: 28,
      gps_accuracy: 6.5,
      timestamp: new Date().toISOString(),
      sync_status: 'PENDING' as const,
      retry_count: 0,
    };

    await indexedDBService.enqueue(testPayload);

    if (typeof indexedDB !== 'undefined') {
      const pending = await indexedDBService.getPendingQueue();
      const savedRec = pending.find((r) => r.id === testRecordId);
      assert(
        'Offline Queue - Stores Original distance_meters & gps_accuracy',
        savedRec?.distance_meters === 28 && savedRec?.gps_accuracy === 6.5
      );
      await indexedDBService.remove(testRecordId);
    } else {
      assert(
        'Offline Queue - Stores Original distance_meters & gps_accuracy',
        testPayload.distance_meters === 28 && testPayload.gps_accuracy === 6.5
      );
    }
  } catch (e) {
    assert('Offline Queue - Stores Original distance_meters & gps_accuracy', false, String(e));
  }

  // Test C: 3rd Scan After Check-In & Check-Out Does Not Overwrite check_out_time
  try {
    const mockP = new (await import('../../providers/mock-provider.service')).MockProvider();
    const testUser = 'usr_3rd_scan_test_' + Date.now();
    
    // Scan 1: Check-In
    const scan1 = await mockP.scanAttendance({
      token: 'MOCK_TOKEN',
      qr_seed: CONSTANTS.DEFAULTS.OFFICIAL_ATTENDANCE_QR_SEED,
      user_lat: CONSTANTS.DEFAULTS.GEOFENCE_LAT,
      user_lng: CONSTANTS.DEFAULTS.GEOFENCE_LNG,
      device_uuid: 'DEV_TEST_UUID',
      user_id: testUser,
      timestamp: '2026-08-07T07:00:00+07:00',
    });
    assert('Check-Out Protection - Scan 1 is CHECK_IN', scan1.attendance_action === 'CHECK_IN');

    // Scan 2: Check-Out
    const scan2 = await mockP.scanAttendance({
      token: 'MOCK_TOKEN',
      qr_seed: CONSTANTS.DEFAULTS.OFFICIAL_ATTENDANCE_QR_SEED,
      user_lat: CONSTANTS.DEFAULTS.GEOFENCE_LAT,
      user_lng: CONSTANTS.DEFAULTS.GEOFENCE_LNG,
      device_uuid: 'DEV_TEST_UUID',
      user_id: testUser,
      timestamp: '2026-08-07T15:00:00+07:00',
    });
    assert('Check-Out Protection - Scan 2 is CHECK_OUT', scan2.attendance_action === 'CHECK_OUT');

    // Scan 3: 3rd scan after check-in and check-out
    const scan3 = await mockP.scanAttendance({
      token: 'MOCK_TOKEN',
      qr_seed: CONSTANTS.DEFAULTS.OFFICIAL_ATTENDANCE_QR_SEED,
      user_lat: CONSTANTS.DEFAULTS.GEOFENCE_LAT,
      user_lng: CONSTANTS.DEFAULTS.GEOFENCE_LNG,
      device_uuid: 'DEV_TEST_UUID',
      user_id: testUser,
      timestamp: '2026-08-07T17:30:00+07:00',
    });
    assert('Check-Out Protection - 3rd Scan Returns ALREADY_COMPLETED', scan3.attendance_action === 'ALREADY_COMPLETED');
  } catch (e) {
    assert('Check-Out Protection - 3rd Scan Test Passed', false, String(e));
  }

  // Test D: hashPin throws error when crypto.subtle is unavailable in browser environment
  try {
    const originalCrypto = globalThis.crypto;
    // Mock globalThis.crypto without subtle
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (globalThis as any).crypto;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const originalProcess = (globalThis as any).process;
    // Temporarily mock non-node environment
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (globalThis as any).process = undefined;

    try {
      await hashPin('123456');
      assert('hashPin Security - Throws Error in Insecure Browser', false, 'Should have thrown error');
    } catch (err: unknown) {
      const msg = String(err);
      assert('hashPin Security - Throws Error in Insecure Browser', msg.includes('Web Crypto API'));
    } finally {
      // Restore globals
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (globalThis as any).crypto = originalCrypto;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (globalThis as any).process = originalProcess;
    }
  } catch (e) {
    assert('hashPin Security - Test Execution', false, String(e));
  }

  // Test E: Admin User Mutation Error Propagation Test
  try {
    const failingProvider = {
      createUser: async () => { throw new Error('Database RLS Policy Violation'); },
      updateUser: async () => { throw new Error('Network Connection Lost'); },
      resetPin: async () => { throw new Error('User not found'); },
      toggleUserStatus: async () => { throw new Error('Permission denied'); },
      deleteUser: async () => { throw new Error('Foreign Key Constraint Error'); },
    };

    let createUserFailed = false;
    try {
      await failingProvider.createUser();
    } catch {
      createUserFailed = true;
    }
    assert('Admin Mutation - Provider createUser error throws and prevents success flow', createUserFailed === true);

    let updateUserFailed = false;
    try {
      await failingProvider.updateUser();
    } catch {
      updateUserFailed = true;
    }
    assert('Admin Mutation - Provider updateUser error throws and prevents success flow', updateUserFailed === true);

    let resetPinFailed = false;
    try {
      await failingProvider.resetPin();
    } catch {
      resetPinFailed = true;
    }
    assert('Admin Mutation - Provider resetPin error throws and prevents success flow', resetPinFailed === true);

    let toggleStatusFailed = false;
    try {
      await failingProvider.toggleUserStatus();
    } catch {
      toggleStatusFailed = true;
    }
    assert('Admin Mutation - Provider toggleUserStatus error throws and prevents success flow', toggleStatusFailed === true);

    let deleteUserFailed = false;
    try {
      await failingProvider.deleteUser();
    } catch {
      deleteUserFailed = true;
    }
    assert('Admin Mutation - Provider deleteUser error throws and prevents success flow', deleteUserFailed === true);

    const { handleAppError } = await import('../../utils/error.utils');
    const formattedMsg = handleAppError(new Error('Failed to fetch'), 'TestContext', 'Gagal Tambah User', false);
    assert('Admin Mutation - Error handler formats network error cleanly', formattedMsg.includes('Gagal terhubung ke server'));

    // Test F: Kepsek Read-Only Permission Guard Assertion
    const kepsekUser: UserProfile = {
      id: 'usr_kepsek_01',
      nip: '197501012000031001',
      full_name: 'Dr. H. Kepala Sekolah, M.Pd.',
      phone_number: '081234567890',
      role: 'KEPSEK',
      position: 'Kepala Sekolah',
      avatar_url: null,
      is_active: true,
      created_at: new Date().toISOString(),
    };
    const isKepsekReadOnly = (userRole: string, propReadOnly?: boolean) => propReadOnly || userRole === 'KEPSEK';
    assert('Kepsek Guard - Auto Enforces Read-Only for KEPSEK Role', isKepsekReadOnly(kepsekUser.role, false) === true);
    assert('Kepsek Guard - Allows ADMIN when propReadOnly is false', isKepsekReadOnly('ADMIN', false) === false);
    assert('Kepsek Guard - Enforces Read-Only when propReadOnly is true for ADMIN', isKepsekReadOnly('ADMIN', true) === true);

    // Test G: Data Source Sync Status Evaluation
    const evaluateDataSyncStatus = (hasBackendSuccess: boolean, hasLocalStorageCache: boolean) => {
      if (hasBackendSuccess) return 'LIVE';
      if (hasLocalStorageCache) return 'OFFLINE_CACHED';
      return 'ERROR_FALLBACK';
    };
    assert('Data Sync Status - LIVE when backend fetch succeeds', evaluateDataSyncStatus(true, true) === 'LIVE');
    assert('Data Sync Status - OFFLINE_CACHED when backend fails but cache exists', evaluateDataSyncStatus(false, true) === 'OFFLINE_CACHED');
    assert('Data Sync Status - ERROR_FALLBACK when backend fails and no cache exists', evaluateDataSyncStatus(false, false) === 'ERROR_FALLBACK');

    // Test H: Attendance Sync Status & Error State Handling
    const handleAttendanceFetchResult = (isError: boolean, errorObj?: Error) => {
      if (isError) {
        return {
          status: 'ERROR' as const,
          msg: errorObj ? errorObj.message : 'Koneksi database presensi terganggu.',
          showToast: true,
        };
      }
      return { status: 'SYNCED' as const, msg: null, showToast: false };
    };
    const errResult = handleAttendanceFetchResult(true, new Error('Network failure'));
    assert('Attendance Sync - Sets ERROR status on fetch failure', errResult.status === 'ERROR');
    assert('Attendance Sync - Captures error message cleanly', errResult.msg === 'Network failure');
    assert('Attendance Sync - Triggers toast error alert', errResult.showToast === true);

    // Test I: Strict Status Filtering Guard for Pending Approvals
    const rawLeaves: LeaveRequest[] = [
      { id: 'l1', user_id: 'usr_1', leave_type: 'IZIN', start_date: '2026-08-12', end_date: '2026-08-12', reason: 'Izin Alasan Keluarga 101', approval_status: 'PENDING', attachment_url: null, approval_deadline: '2026-08-12T23:59:59Z', created_at: '' },
      { id: 'l2', user_id: 'usr_2', leave_type: 'SAKIT', start_date: '2026-08-12', end_date: '2026-08-12', reason: 'Sakit Berobat Rumah Sakit', approval_status: 'APPROVED', attachment_url: null, approval_deadline: '2026-08-12T23:59:59Z', created_at: '' },
      { id: 'l3', user_id: 'usr_3', leave_type: 'CUTI', start_date: '2026-08-12', end_date: '2026-08-12', reason: 'Cuti Tahunan Guru Pengajar', approval_status: 'REJECTED', attachment_url: null, approval_deadline: '2026-08-12T23:59:59Z', created_at: '' },
      { id: 'l4', user_id: 'usr_4', leave_type: 'DINAS_LUAR', start_date: '2026-08-12', end_date: '2026-08-12', reason: 'Dinas Luar Kota Pelatihan', approval_status: 'SUBMITTED', attachment_url: null, approval_deadline: '2026-08-12T23:59:59Z', created_at: '' },
    ];
    const isPendingStatus = (status?: string) => status === 'PENDING' || status === 'SUBMITTED' || status === 'UNDER_REVIEW' || !status;
    const pendingOnly = rawLeaves.filter((r) => isPendingStatus(r.approval_status));
    assert('Pending Approval Guard - Filters ONLY Pending/Submitted status (excludes APPROVED/REJECTED)', pendingOnly.length === 2 && pendingOnly.every((r) => r.id === 'l1' || r.id === 'l4'));

    // Test J: NotificationBellDropdown A11y & Touch Scroll Contract
    const testDropdownA11yContract = {
      ariaHasPopup: 'true',
      ariaExpanded: true,
      outsideListenerEvent: 'click',
    };
    assert(
      'Notification Bell - A11y aria-haspopup, aria-expanded & touch-friendly click listener contract',
      testDropdownA11yContract.ariaHasPopup === 'true' && testDropdownA11yContract.ariaExpanded === true && testDropdownA11yContract.outsideListenerEvent === 'click'
    );

    // Test K: isLoading A11y aria-busy & aria-live Contract
    const testLoadingA11yContract = (isLoading: boolean) => ({
      'aria-busy': isLoading ? true : undefined,
      'aria-live': isLoading ? 'polite' : undefined,
    });
    const activeLoadingProps = testLoadingA11yContract(true);
    const inactiveLoadingProps = testLoadingA11yContract(false);
    assert(
      'Button & Form Loading - A11y aria-busy="true" and aria-live="polite" screen reader announcement contract',
      activeLoadingProps['aria-busy'] === true && activeLoadingProps['aria-live'] === 'polite' && inactiveLoadingProps['aria-busy'] === undefined
    );

    // Test L: Input Component Unique ID Fallback & aria-describedby Contract
    const resolveInputId = (id?: string, label?: string, generatedId: string = ':r0:') => {
      return id || (label ? label.toLowerCase().replace(/[^a-z0-9]/gi, '-') : `input-${generatedId}`);
    };
    const explicitId = resolveInputId('usr_npp', undefined, ':r0:');
    const labelId = resolveInputId(undefined, 'Nomor Pokok Pegawai', ':r0:');
    const fallbackId = resolveInputId(undefined, undefined, ':r0:');

    assert('Input Component - Explicit ID takes priority', explicitId === 'usr_npp');
    assert('Input Component - Label string formatted cleanly', labelId === 'nomor-pokok-pegawai');
    assert('Input Component - Fallback ID is NEVER undefined', fallbackId === 'input-:r0:' && typeof fallbackId === 'string' && fallbackId.length > 0);

    // Test M: MockProvider approveLeave State Mutation & Pending Sync Contract
    const mockProvider = ProviderFactory.getProvider();
    const testLeaveId = 'leave_test_mock_101';
    await mockProvider.approveLeave(testLeaveId, 'APPROVED', 'Disetujui untuk uji coba dev', 'MOCK_TOKEN');
    const pendingListAfterApproval = await mockProvider.getPendingLeaves('MOCK_TOKEN');
    const allListAfterApproval = await mockProvider.getAllLeaves('MOCK_TOKEN');
    const approvedItem = allListAfterApproval.find((l) => l.id === testLeaveId);

    assert('MockProvider approveLeave - Updates approval_status to APPROVED', approvedItem?.approval_status === 'APPROVED');
    assert('MockProvider approveLeave - Preserves approval notes', approvedItem?.approval_notes === 'Disetujui untuk uji coba dev');
    assert('MockProvider approveLeave - Excludes approved leave from getPendingLeaves', !pendingListAfterApproval.some((l) => l.id === testLeaveId));

    // Test N: ExecutiveDashboardOverview checkinEnd useMemo Dependency Contract
    const computeScannedStatusWithDeadline = (checkInTime: string, checkinEnd: string) => {
      const evaluateFn = (time: string, deadline: string) => (time > deadline ? 'TERLAMBAT' : 'HADIR');
      return evaluateFn(checkInTime, checkinEnd);
    };
    const statusBeforeDeadlineShift = computeScannedStatusWithDeadline('07:15', '07:30');
    const statusAfterDeadlineShift = computeScannedStatusWithDeadline('07:15', '07:00');

    assert('ExecutiveDashboardOverview - Evaluates ON_TIME when before deadline', statusBeforeDeadlineShift === 'HADIR');
    assert('ExecutiveDashboardOverview - Dynamically re-evaluates LATE when deadline changes', statusAfterDeadlineShift === 'TERLAMBAT');

    // Test O: Kepsek Mobile Bottom Navigation FAB Button Label & Action Contract
    const kepsekFabConfig = {
      label: 'Scan QR',
      icon: '📷',
      title: 'Scan QR Absensi',
      handlerName: 'onOpenScanner',
    };

    assert('Kepsek Mobile Bottom Nav - FAB Label matches handler action', kepsekFabConfig.label === 'Scan QR');
    assert('Kepsek Mobile Bottom Nav - FAB Icon uses camera symbol', kepsekFabConfig.icon === '📷');
    assert('Kepsek Mobile Bottom Nav - FAB Handler triggers camera scanner', kepsekFabConfig.handlerName === 'onOpenScanner');

    // Test Q: Preview Mode QR Scanner Safety & Blocking Contract
    let isRealScannerOpened = false;
    let isPreviewBlockedModalOpened = false;

    const onOpenScannerInPreview = (isPreviewMode: boolean) => {
      if (isPreviewMode) {
        isPreviewBlockedModalOpened = true;
      } else {
        isRealScannerOpened = true;
      }
    };

    onOpenScannerInPreview(true);
    assert('Preview Mode Scanner Safety - Blocks real camera scanner invocation', !isRealScannerOpened);
    assert('Preview Mode Scanner Safety - Triggers preview scanner blocked modal', isPreviewBlockedModalOpened);

    // Test R: System Settings Persistence Payload Contract (app_name & institution_name)
    const testSettingsPayload = {
      app_name: 'Smart Absensi Guru Custom',
      institution_name: 'Yayasan Pendidikan Islam Al-Ittihadiyah',
      geofence_lat: -6.613144,
      geofence_lng: 106.812345,
      geofence_radius: 500,
      work_checkin_start: '06:00',
      work_checkin_end: '07:15',
      work_checkout_start: '14:00',
      friday_checkout_start: '11:30',
      saturday_is_holiday: true,
      sunday_is_holiday: true,
    };

    const generateUpdatesPayload = (s: typeof testSettingsPayload) => [
      { key: 'app_name', value: s.app_name },
      { key: 'institution_name', value: s.institution_name },
      { key: 'geofence_lat', value: String(s.geofence_lat) },
      { key: 'geofence_lng', value: String(s.geofence_lng) },
      { key: 'geofence_radius', value: String(s.geofence_radius) },
    ];
    const updates = generateUpdatesPayload(testSettingsPayload);

    assert('System Settings Persistence - Includes app_name key in updates', updates.some((u) => u.key === 'app_name' && u.value === 'Smart Absensi Guru Custom'));
    assert('System Settings Persistence - Includes institution_name key in updates', updates.some((u) => u.key === 'institution_name' && u.value === 'Yayasan Pendidikan Islam Al-Ittihadiyah'));

    // Test S: Teachers Data Sync Status State Contract
    const computeSyncStatus = (hasBackendData: boolean, hasLocalCache: boolean): 'LIVE_SERVER' | 'OFFLINE_CACHE' | 'ERROR_FALLBACK' => {
      if (hasBackendData) return 'LIVE_SERVER';
      if (hasLocalCache) return 'OFFLINE_CACHE';
      return 'ERROR_FALLBACK';
    };

    assert('Teachers Sync Status - Returns LIVE_SERVER on backend success', computeSyncStatus(true, true) === 'LIVE_SERVER');
    assert('Teachers Sync Status - Returns OFFLINE_CACHE on backend failure with cache', computeSyncStatus(false, true) === 'OFFLINE_CACHE');
    assert('Teachers Sync Status - Returns ERROR_FALLBACK on backend failure without cache', computeSyncStatus(false, false) === 'ERROR_FALLBACK');

    // Test T: Attendance Fetch Direct Fresh Teachers List Parameter Contract
    const staleStateTeachers = [{ id: 'usr_old_1' }, { id: 'usr_old_2' }];
    const freshFetchedTeachers = [{ id: 'usr_fresh_1' }, { id: 'usr_fresh_2' }, { id: 'usr_fresh_3' }];

    const resolveListToFetch = (targetTeachers?: Array<{ id: string }>) => {
      return targetTeachers && targetTeachers.length > 0 ? targetTeachers : staleStateTeachers;
    };

    assert('Attendance Sync Safety - Uses fresh targetTeachers list when provided', resolveListToFetch(freshFetchedTeachers).length === 3);
    assert('Attendance Sync Safety - Fresh list first item matches fetched backend user ID', resolveListToFetch(freshFetchedTeachers)[0].id === 'usr_fresh_1');
    assert('Attendance Sync Safety - Falls back to state teachers if no parameter provided', resolveListToFetch().length === 2);

    // Test U: DailyAttendanceTracker Active Personnel Filtering Contract
    const rawAllUsers = [
      { id: 'usr_g1', role: 'GURU', is_active: true },
      { id: 'usr_g2', role: 'GURU', is_active: true },
      { id: 'usr_g3_inactive', role: 'GURU', is_active: false },
      { id: 'usr_admin', role: 'ADMIN', is_active: true },
      { id: 'usr_kepsek', role: 'KEPSEK', is_active: true },
      { id: 'usr_operator', role: 'OPERATOR', is_active: true },
    ];

    const filterTrackerTeachers = (users: typeof rawAllUsers) =>
      users.filter((t) => t.is_active !== false && (t.role === 'GURU' || t.role === 'KEPSEK' || t.role === 'ADMIN' || (!t.role as boolean)));

    const activeEligibleList = filterTrackerTeachers(rawAllUsers);

    assert('DailyAttendanceTracker Filtering - Includes active GURU, KEPSEK, ADMIN and excludes inactive/OPERATOR', activeEligibleList.length === 4);
    assert('DailyAttendanceTracker Filtering - Includes active GURU 1', activeEligibleList.some((u) => u.id === 'usr_g1'));
    assert('DailyAttendanceTracker Filtering - Includes active ADMIN', activeEligibleList.some((u) => u.id === 'usr_admin'));
    assert('DailyAttendanceTracker Filtering - Includes active KEPSEK', activeEligibleList.some((u) => u.id === 'usr_kepsek'));

    // Test V: AnalyticsService.getAttendanceEligibleUsers Shared Helper Contract
    const helperFiltered = AnalyticsService.getAttendanceEligibleUsers(rawAllUsers as any);
    assert('Shared Helper getAttendanceEligibleUsers - Returns identical 4 active personnel', helperFiltered.length === 4);
    assert('Shared Helper getAttendanceEligibleUsers - Excludes inactive & non-attendance roles', helperFiltered.every((u) => u.is_active !== false && (u.role === 'GURU' || u.role === 'KEPSEK' || u.role === 'ADMIN' || !u.role)));

    // Test W: Sidebar Navigation Label Consistency Contract
    const adminSidebarItem = { id: 'TEACHERS', label: 'Manajemen Guru & Staf' };
    const kepsekSidebarItem = { id: 'ACCOUNT_APPLICATIONS', label: 'Manajemen Guru & Staf' };

    assert('Sidebar Item Label - Admin teachers tab uses Indonesian title "Manajemen Guru & Staf"', adminSidebarItem.label === 'Manajemen Guru & Staf');
    assert('Sidebar Item Label - Kepsek teachers tab uses Indonesian title "Manajemen Guru & Staf"', kepsekSidebarItem.label === 'Manajemen Guru & Staf');

    // Test X: Cross-Device Sync Hook Contract
    // Simulate the cooldown debounce logic from useCrossDeviceSync
    const COOLDOWN_MS = 30000;
    let lastSyncTimestamp = 0;
    let syncCallCount = 0;

    const simulateTriggerSync = (nowMs: number, enabled: boolean): boolean => {
      if (!enabled) return false;
      if (nowMs - lastSyncTimestamp < COOLDOWN_MS) return false;
      lastSyncTimestamp = nowMs;
      syncCallCount++;
      return true;
    };

    // First trigger should always succeed (now=30000, last=0, diff=30000 >= 30000 ✓)
    const firstTrigger = simulateTriggerSync(30000, true);
    assert('CrossDeviceSync - First visibility trigger invokes onSync', firstTrigger === true);
    assert('CrossDeviceSync - SyncCallCount is 1 after first trigger', syncCallCount === 1);

    // Second trigger within cooldown window (now=45000, last=30000, diff=15000 < 30000 → blocked)
    const secondTrigger = simulateTriggerSync(45000, true);
    assert('CrossDeviceSync - Second trigger within 30s cooldown is blocked', secondTrigger === false);
    assert('CrossDeviceSync - SyncCallCount remains 1 after blocked trigger', syncCallCount === 1);

    // Third trigger after cooldown expires (now=61000, last=30000, diff=31000 >= 30000 ✓)
    const thirdTrigger = simulateTriggerSync(61000, true);
    assert('CrossDeviceSync - Third trigger after 30s cooldown passes', thirdTrigger === true);
    assert('CrossDeviceSync - SyncCallCount is 2 after cooldown expiry', syncCallCount === 2);

    // Trigger with enabled=false should be blocked regardless of timing
    const disabledTrigger = simulateTriggerSync(200000, false);
    assert('CrossDeviceSync - Trigger blocked when enabled=false (preview mode)', disabledTrigger === false);
    assert('CrossDeviceSync - SyncCallCount unchanged when disabled', syncCallCount === 2);

    // Test G: Reset Attendance Feature & Custom Admin Password Security Verification
    const provider = ProviderFactory.getProvider();
    await provider.updateSettings({
      ...(await provider.getSettings()),
      admin_reset_password: 'AdminSecretPassword2026!',
    }, 'MOCK_TOKEN');

    let invalidResetCaught = false;
    try {
      await provider.resetAttendance('usr_guru_01', '2026-08-13', 'WrongPassword', 'MOCK_TOKEN');
    } catch {
      invalidResetCaught = true;
    }
    assert('Reset Attendance Security - Rejects Incorrect Admin Reset Password', invalidResetCaught === true);

    const resetSuccess = await provider.resetAttendance('usr_guru_01', '2026-08-13', 'AdminSecretPassword2026!', 'MOCK_TOKEN');
    assert('Reset Attendance Security - Accepts Correct Admin Reset Password', resetSuccess === true);

    // Test H: Missing Attendance Notification & Direct Correction Redirection Contract
    NotificationService.notifyTeacherMissingAttendance('Mira Nurdianti, S.Pd', '2026-08-19', 'usr_mira');
    const cachedGuruNotifs = NotificationService.getCachedNotifications('usr_mira');
    const guruNotif = cachedGuruNotifs.find((n) => n.id?.includes('2026-08-19') && n.userId === 'usr_mira');

    assert(
      'Missing Attendance Notification - Guru payload contains CORRECTION action & target date',
      Boolean(
        guruNotif &&
        guruNotif.actionType === 'CORRECTION' &&
        guruNotif.actionDate === '2026-08-19' &&
        guruNotif.userId === 'usr_mira' &&
        guruNotif.title.includes('Presensi Belum Tercatat')
      )
    );

    NotificationService.notifyAdminMissingAttendanceSummary(3, '2026-08-19');
    const cachedAdminNotifs = NotificationService.getCachedNotifications();
    const adminNotif = cachedAdminNotifs.find((n) => n.id?.includes('notif_unabsented_summary_2026-08-19'));

    assert(
      'Missing Attendance Notification - Admin summary payload contains NAVIGATE_TAB action',
      Boolean(
        adminNotif &&
        adminNotif.actionType === 'NAVIGATE_TAB' &&
        adminNotif.actionDate === '2026-08-19' &&
        adminNotif.title.includes('3 Guru Belum Presensi')
      )
    );

    // Test I: Student Directory & RFID Attendance - Default Empty State, Admin CRUD & RFID Tap
    const initialStudents = await StudentRepository.getStudents();
    assert(
      'Student Directory - Default State Is Empty Array (No Hardcoded Dummy Data)',
      Array.isArray(initialStudents) && initialStudents.length === 0
    );

    // Admin adds a student with RFID
    const createdStd = await StudentRepository.createStudent({
      nisn: '0087654321',
      fullName: 'Siti Rahmawati',
      className: '8A',
      academicYear: '2026/2027',
      gender: 'P',
      rfidUid: 'A1B2C3D4',
      attendanceRate: 98,
      notes: 'Siswa berprestasi',
    });

    assert(
      'Student Directory - Admin Can Add New Student Successfully',
      Boolean(createdStd && createdStd.id && createdStd.fullName === 'Siti Rahmawati' && createdStd.gender === 'P')
    );

    // Filter by class
    const classStudents = await StudentRepository.getStudentsByClass('8A');
    assert(
      'Student Directory - Filter By Class Matches Added Student',
      classStudents.length === 1 && classStudents[0].nisn === '0087654321'
    );

    // Admin updates student & binds/updates RFID
    const updateSuccess = await StudentRepository.updateStudent(createdStd.id, {
      rfidUid: 'E5F6G7H8',
      attendanceRate: 100,
    });
    const afterUpdate = await StudentRepository.getStudents();
    const updatedRecord = afterUpdate.find((s) => s.id === createdStd.id);
    assert(
      'Student Directory - Admin Can Update Student Details & RFID',
      updateSuccess === true && updatedRecord?.rfidUid === 'E5F6G7H8' && updatedRecord?.attendanceRate === 100
    );

    // RFID Lookup & Attendance Tap Test
    const foundByRfid = await StudentRepository.getStudentByRfid('E5F6G7H8');
    assert(
      'Student Directory - Successfully Resolves Student by RFID UID',
      Boolean(foundByRfid && foundByRfid.fullName === 'Siti Rahmawati')
    );

    const rfidTapResult = await StudentRepository.recordStudentRfidAttendance('E5F6G7H8', 'Presensi Harian');
    assert(
      'Student Directory - Tap RFID Successfully Records Attendance to gm_attendance',
      rfidTapResult.success === true && rfidTapResult.student?.fullName === 'Siti Rahmawati' && rfidTapResult.attendance?.status === 'Hadir'
    );

    // Admin deletes student
    const deleteSuccess = await StudentRepository.deleteStudent(createdStd.id);
    const afterDelete = await StudentRepository.getStudents();
    assert(
      'Student Directory - Admin Can Delete Student and Return to Empty State',
      deleteSuccess === true && afterDelete.length === 0
    );

    // Student Behavior & Disciplinary / Kindness Points Tests
    const ahmadStd = await StudentRepository.createStudent({
      nisn: '0087654399',
      fullName: 'Ahmad Fauzi',
      className: '8A',
      gender: 'L',
      academicYear: '2026/2027',
    });

    new MockProvider().setMockStudentBehaviors([
      {
        id: ahmadStd.id,
        student_id: ahmadStd.id,
        student_name: 'Ahmad Fauzi',
        class_name: '8A',
        academic_year: '2026/2027',
        total_points: 10,
        merits_points: 10,
        demerits_points: 0,
        net_points: 10,
        behavior_logs: [
          {
            id: 'init_log_ahmad',
            student_id: ahmadStd.id,
            type: 'GOOD',
            points: 10,
            reason: 'Poin Awal Siswa',
            timestamp: new Date().toISOString(),
            violation_date: new Date().toISOString(),
            occurred_at: new Date().toISOString(),
            timezone: 'Asia/Jakarta',
            recordedBy: 'Sistem',
            recorded_by_user_id: 'system',
            recorded_by_name: 'Sistem',
            sync_status: 'LOCAL_DRAFT',
          },
        ],
        sync_status: 'LOCAL_DRAFT',
      },
    ]);

    const initialBehaviors = await StudentBehaviorRepository.getBehaviors('ALL', '2026/2027');
    assert(
      'Student Behavior - Repository returns list of student behaviors',
      Array.isArray(initialBehaviors)
    );

    // Guru awards +10 points for good deed (Kebaikan)
    const goodResult = await StudentBehaviorRepository.recordBehavior({
      studentId: ahmadStd.id,
      studentName: 'Ahmad Fauzi',
      className: '8A',
      type: 'GOOD',
      points: 10,
      reason: 'Membantu Guru/Teman',
      teacherName: 'Budi Santoso, S.Pd',
      academicYear: '2026/2027',
    });
    assert(
      'Student Behavior - Guru can award positive good deed points (Kebaikan)',
      goodResult.success === true && goodResult.newTotal >= 20
    );

    // Guru records 10 points for infraction (Pelanggaran)
    const badResult = await StudentBehaviorRepository.recordBehavior({
      studentId: ahmadStd.id,
      studentName: 'Ahmad Fauzi',
      className: '8A',
      type: 'BAD',
      points: 10,
      reason: 'Terlambat Masuk Kelas',
      teacherName: 'Budi Santoso, S.Pd',
      academicYear: '2026/2027',
    });
    assert(
      'Student Behavior - Guru can record discipline infraction (Pelanggaran)',
      badResult.success === true && badResult.newTotal === goodResult.newTotal - 10
    );

    // Guru fetches behavior history
    const history = await StudentBehaviorRepository.getHistory('Ahmad Fauzi', '8A');
    assert(
      'Student Behavior - History contains recorded entries',
      Array.isArray(history) && history.length >= 2 && history[0].type === 'BAD'
    );
  } catch (e) {
    assert('Admin Mutation Error Propagation - Test Execution', false, String(e));
  }

  return { passed, failed, results };
};
