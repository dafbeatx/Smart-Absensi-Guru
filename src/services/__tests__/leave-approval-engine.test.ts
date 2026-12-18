/**
 * SMART ABSENSI GURU - LEAVE & APPROVAL ENGINE TEST SUITE
 */

import { LeaveValidationService } from '../leave-validation.service';
import { ApprovalEngine } from '../approval-engine.service';
import type { LeaveRequest, UserProfile } from '../../types/database.types';
import {
  QUICK_REJECT_REASONS,
  formatLeaveDateRange,
  formatLeaveTypeLabel,
  isLeaveRelatedNotification,
  resolveLeaveTeacherDisplay,
} from '../../features/leave/utils/leave-display.utils';

export const runLeaveApprovalTestSuite = async (): Promise<{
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

  // Test 1: Leave Date Range Validation (End date before start date -> LEV_001)
  const invalidDateRange = LeaveValidationService.validateLeaveRequest(
    '2026-08-05',
    '2026-08-01',
    'Alasan berobat sakit demam tinggi'
  );
  assert(
    'Leave Validation - End Date Before Start Date Ditolak (LEV_001)',
    invalidDateRange.isValid === false && invalidDateRange.error?.code === 'LEV_001'
  );

  // Test 2: Leave Reason Minimum Length Validation (< 10 chars -> LEV_004)
  const shortReason = LeaveValidationService.validateLeaveRequest(
    '2026-08-01',
    '2026-08-02',
    'Sakit'
  );
  assert(
    'Leave Validation - Reason Under 10 Chars Ditolak (LEV_004)',
    shortReason.isValid === false && shortReason.error?.code === 'LEV_004'
  );

  // Test 3: Overlapping Active Leave Detection (LEV_003)
  const mockActiveLeaves: LeaveRequest[] = [
    {
      id: 'leave_101',
      user_id: 'usr_uuid_1001',
      leave_type: 'SAKIT',
      start_date: '2026-08-01',
      end_date: '2026-08-05',
      reason: 'Sakit dirawat di rumah sakit',
      attachment_url: null,
      approval_status: 'PENDING',
      approval_deadline: '2026-08-04T00:00:00Z',
      created_at: new Date().toISOString(),
    },
  ];

  const overlappingRequest = LeaveValidationService.validateLeaveRequest(
    '2026-08-03',
    '2026-08-07',
    'Izin keperluan keluarga mendesak',
    mockActiveLeaves
  );
  assert(
    'Leave Validation - Overlapping Leave Detection Ditolak (LEV_003)',
    overlappingRequest.isValid === false && overlappingRequest.error?.code === 'LEV_003'
  );

  // Test 4: Approval State Machine - Valid Transition (SUBMITTED -> APPROVED by KEPSEK)
  const mockLeaveReq: LeaveRequest = {
    id: 'leave_102',
    user_id: 'usr_uuid_1001',
    leave_type: 'IZIN',
    start_date: '2026-08-10',
    end_date: '2026-08-11',
    reason: 'Izin mengurus dokumen resmi keluarga',
    attachment_url: null,
    approval_status: 'PENDING',
    approval_deadline: '2026-08-13T00:00:00Z',
    created_at: new Date().toISOString(),
  };

  const validApproval = ApprovalEngine.executeStateTransition(
    mockLeaveReq,
    'APPROVE',
    'KEPSEK'
  );
  assert(
    'Approval Engine - Valid Transition SUBMITTED -> APPROVED by KEPSEK',
    validApproval.success === true && validApproval.newState === 'APPROVED'
  );

  // Test 5: Approval State Machine - Rejection requires mandatory notes
  const invalidRejection = ApprovalEngine.executeStateTransition(
    mockLeaveReq,
    'REJECT',
    'KEPSEK',
    '' // Empty notes
  );
  assert(
    'Approval Engine - Rejection Without Mandatory Notes Ditolak (LEV_004)',
    invalidRejection.success === false && invalidRejection.error?.code === 'LEV_004'
  );

  // Test 6: Live Tracking Contract - Admin Approved Leave is recognized in Daily Summary (not ALFA/Belum Absen)
  const adminUser = {
    id: 'usr_admin_1001',
    nip: '198501012010012001',
    full_name: 'Rina Fitriani, S.Kom.',
    phone_number: '0895351251395',
    role: 'ADMIN' as const,
    position: 'Admin Website & IT Sekolah',
    avatar_url: null,
    is_active: true,
    created_at: new Date().toISOString(),
  };

  const approvedAdminLeave: LeaveRequest = {
    id: 'leave_admin_999',
    user_id: 'usr_admin_1001',
    leave_type: 'SAKIT',
    start_date: '2026-09-11',
    end_date: '2026-09-11',
    reason: 'Sakit demam dan istirahat dokter',
    attachment_url: null,
    approval_status: 'APPROVED',
    approval_notes: 'Disetujui Kepsek',
    approved_by: 'Drs. H. M. Yusuf, M.Pd.',
    approval_deadline: '2026-09-13T00:00:00Z',
    created_at: new Date().toISOString(),
  };

  const { AnalyticsService, isTeacherLeaveMatch } = await import('../analytics.service');

  assert(
    'Live Tracking Matcher - Admin is matched to approved leave by ID and phone',
    isTeacherLeaveMatch(adminUser, approvedAdminLeave)
  );

  const summary = AnalyticsService.calculateDailySummary(
    '2026-09-11',
    [adminUser],
    [], // No check-in record
    [approvedAdminLeave]
  );

  assert(
    'Live Tracking Contract - Admin with approved leave is recorded as totalSick and 0 unabsented',
    summary.totalSick === 1 && summary.totalUnabsented === 0
  );

  // Test 7: Unabsented Teachers Filter - Personnel with approved leave is NOT marked Tanpa Keterangan
  const unabsented = AnalyticsService.getUnabsentedTeachers(
    '2026-09-11',
    [adminUser],
    [], // No attendance record
    [approvedAdminLeave]
  );

  assert(
    'Unabsented Tracker Contract - Personnel with approved leave is excluded from unabsented list',
    unabsented.length === 0
  );

  // Test 8: Human-readable Indonesian labels & date formatting for non-tech Kepsek UI
  const sampleSakit: LeaveRequest = {
    id: 'l_disp_1',
    user_id: 'usr_g_1',
    leave_type: 'KOREKSI_ABSEN',
    start_date: '2026-12-17',
    end_date: '2026-12-17',
    reason: 'Lupa tekan tombol absen masuk pagi',
    attachment_url: null,
    approval_status: 'PENDING',
    approval_deadline: '2026-12-20T00:00:00Z',
    created_at: '2026-12-17T06:00:00Z',
  };
  const teacherDirectory: UserProfile[] = [
    {
      id: 'usr_g_1',
      full_name: 'Siti Rahma, S.Pd.',
      npp: '20240108',
      nip: '20240108',
      role: 'GURU',
    } as UserProfile,
  ];
  const resolvedTeacher = resolveLeaveTeacherDisplay(sampleSakit, teacherDirectory);
  assert(
    'Kepsek Non-Tech Display - Formats leave types, Indonesian dates, teacher NPP, and notification routing cleanly',
    formatLeaveTypeLabel('SAKIT') === 'Sakit' &&
      formatLeaveTypeLabel('KOREKSI_ABSEN') === 'Perbaikan Jam Absen' &&
      formatLeaveDateRange('2026-12-17', '2026-12-17') === '17 Des 2026' &&
      formatLeaveDateRange('2026-12-17', '2026-12-19') === '17 Des 2026 – 19 Des 2026' &&
      resolvedTeacher.name === 'Siti Rahma, S.Pd.' &&
      resolvedTeacher.nppLabel === 'NPP: 20240108' &&
      isLeaveRelatedNotification({
        title: 'Pengajuan Izin Baru: Siti Rahma, S.Pd.',
        message: 'Perlu persetujuan Kepala Sekolah',
        type: 'WARNING',
      }) === true &&
      isLeaveRelatedNotification({
        title: 'Pengumuman Rapat Guru',
        message: 'Rapat bulanan hari Jumat',
        type: 'INFO',
      }) === false
  );

  // Test 9: Quick 1-tap reject presets always pass ApprovalEngine validation
  const quickRejectResults = QUICK_REJECT_REASONS.map((preset) =>
    ApprovalEngine.executeStateTransition(sampleSakit, 'REJECT', 'KEPSEK', preset)
  );
  assert(
    'Kepsek Quick Reject Presets - Every 1-tap preset passes ApprovalEngine validation cleanly',
    quickRejectResults.length >= 3 &&
      quickRejectResults.every((r) => r.success === true && r.newState === 'REJECTED')
  );

  // Test 10: IZIN reason clarity guard rejects generic vague reasons (LEV_005) and accepts concrete details
  const vagueIzin = LeaveValidationService.validateLeaveRequest(
    '2026-08-20',
    '2026-08-20',
    'Izin ada keperluan pribadi keluarga mendadak',
    [],
    'IZIN'
  );
  const uneditedTemplateIzin = LeaveValidationService.validateLeaveRequest(
    '2026-08-20',
    '2026-08-20',
    '[Izin Pukul 08:00–11:00 WIB] Mengantar keluarga [sebutkan siapa] ke [lokasi]',
    [],
    'IZIN'
  );
  const clearIzin = LeaveValidationService.validateLeaveRequest(
    '2026-08-20',
    '2026-08-20',
    '[Izin Pukul 08:00–11:00 WIB] Mengantar ibu kontrol berobat ke RSUD Leuwiliang',
    [],
    'IZIN'
  );
  assert(
    'Leave Validation - Vague IZIN reason or unedited template rejected (LEV_005), concrete reason accepted',
    vagueIzin.isValid === false &&
      vagueIzin.error?.code === 'LEV_005' &&
      uneditedTemplateIzin.isValid === false &&
      uneditedTemplateIzin.error?.code === 'LEV_005' &&
      clearIzin.isValid === true &&
      QUICK_REJECT_REASONS[0].toLowerCase().includes('jelaskan keperluan izin')
  );

  return { passed, failed, results };
};
