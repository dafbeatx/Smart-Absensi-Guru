import type {
  BimtekRecord,
  CreateBimtekDTO,
  UpdateBimtekDTO,
  VerifyBimtekDTO,
} from '../types/bimtek.types';
import type {
  CounselingRecord,
  CreateCounselingDTO,
  UpdateCounselingDTO,
  CounselingFilter,
} from '../types/counseling.types';
import type { IDataProvider, AutoAttendTeacherDTO, AutoAttendMode, ServerAutoCheckoutSummary } from './data-provider.interface';
import {
  sanitizeNotificationText,
  sanitizeNotificationActionUrl,
  matchesNotificationAudience,
} from '../utils/notification-sanitize.utils';
import type {
  UserProfile,
  AttendanceRecord,
  LeaveRequest,
  SystemSettings,
  HolidayRecord,
  AttendanceStatus,
  AppNotification,
  MarkNotificationDTO,
  MarkBatchNotificationsDTO,
  MarkReadResult,
  BroadcastAnnouncementDTO,
  BroadcastResult,
  DeviceBindingCheckResult,
  BoundDeviceInfo,
  AdminDeviceOverviewEntry,
  AttendanceAction,
  TeacherMoodType,
  TeacherMoodLog,
  BurnoutAnalytics,
  TeacherDutySchedule,
  TeacherComplaint,
  SubmitComplaintDTO,
  UpdateComplaintStatusDTO,
  TeachingSlot,
  CreateTeachingScheduleDTO,
  UpdateTeachingScheduleDTO,
  TeachingScheduleResult,
  StudentItem,
  StudentAttendanceRecord,
  StudentBehaviorRecord,
  StudentBehaviorLog,
  RecordStudentBehaviorParams,
  RecordStudentBehaviorResult,
  StudentCharacterSummary,
  VerificationMethod,
  AttendanceSource,
  PushSubscriptionPayload,
  SavePushSubscriptionResult,
  NotificationPreferences,
  TeacherPointLog,
  TeacherPointActivityType,
  TeacherRewardDecision,
  InventorySarprasItem,
  CreateInventorySarprasDTO,
  UpdateInventorySarprasDTO,
  ExamSessionRecord,
  CreateExamSessionDTO,
  GradedStudentScoreRecord,
  SaveGradedStudentDTO,
  BatchSaveGradesDTO,
  BatchSaveGradesResult,
  SyncScoresToGradeMasterDTO,
  SyncScoresToGradeMasterResult,
  SyncBehaviorsToGradeMasterDTO,
  SyncBehaviorsToGradeMasterResult,
  SubmitWeeklySurveyDTO,
  WeeklySurveySummary,
  WeeklySurveyResponse,
  SchoolAttendanceCodeInfo,
  SchoolAttendanceCodeStatusResult,
  SchoolAttendanceSessionType,
  IssueSchoolAttendanceCodeDTO,
  SubmitSchoolAttendanceCodeDTO,
  AttendanceIncidentItem,
  AttendanceIncidentStatus,
  SubmitAttendanceIncidentDTO,
  ReviewAttendanceIncidentDTO,
  IncidentPhotoUrlResult,
} from '../types/database.types';
import { calculateSurveySummary } from '../services/research-survey.service';
import type { LoginDTO, LoginResponseDTO } from '../repositories/AuthRepository';
import type { ScanAttendanceDTO, AttendanceResponseDTO, CorrectAttendanceDTO } from '../repositories/AttendanceRepository';
import type { SubmitLeaveDTO } from '../repositories/LeaveRepository';
import type {
  HomeroomOverview,
  HomeroomStudentItem,
  StudentPlanDetail,
  VerifyPlanDTO,
  VerifyPlanResult,
  SaveStudentPlanDTO,
  SaveStudentPlanResult,
  HomeroomClassProgressSummary,
  StudentRoomSnapshot,
} from '../types/homeroom.types';
import { buildHomeroomClassProgress, isClassCodeCompatible } from '../utils/homeroom-progress.utils';
import { areClassCodesEqual } from '../utils/class.utils';
import { resolveSessionAcademicYear } from '../utils/academic-year.utils';
import type {
  ExamCommitteeMember,
  ExamScheduleData,
  ExamPeriodSettings,
} from '../types/exam-schedule.types';
import type { OralExamAssignment, OralExamSession } from '../types/oral-exam.types';
import type { MeetingMinute, MeetingMinuteSummary } from '../types/meeting-minutes.types';
import {
  isSwotCampaignManagerRole,
  isSwotPrivilegedViewerRole,
  type SaveSwotCampaignDTO,
  type SubmitSwotResponseDTO,
  type SwotAiMatrix,
  type SwotCampaignDetailPayload,
  type SwotCampaignSummary,
  type SwotResponseItem,
  type SwotTeacherDirectoryItem,
} from '../types/teacher-swot.types';
import { buildSwotAggregateStats } from '../utils/swot-analytics.utils';
import {
  canCreateMeetingMinute,
  canDeleteMeetingMinute,
  canEditMeetingMinuteContent,
  canLockOrUnlockMeetingMinute,
  canReadMeetingMinute,
  canToggleMeetingActionItem,
  isLeadershipRole,
  isMinuteFinalStatus,
} from '../utils/meeting-minutes-rbac.utils';
import { CONSTANTS } from '../config/constants';
import { useAuthStore } from '../store/useAuthStore';
import { NotificationService } from '../services/notification-permission.service';
import {
  getTodayDateInJakarta,
  getCurrentTimeInJakarta,
  getJakartaDayOfWeek,
  validateAttendanceTimeWindow,
  timeToMinutes,
  generatePaydayEventsForYear,
  generateRandomLateCheckInTime,
  isAutoCheckInRecord,
  isAutoCheckOutRecord,
  resolveAutoCheckoutTimeHhMm,
  isDateOffDay,
  isHolidayRangeMatch,
  isOfficialHolidayEntry,
} from '../utils/time.utils';
import { normalizeClassCode } from '../utils/class.utils';
import {
  getStudentNaturalKey,
  getDeletedStudentKeys,
  recordDeletedStudentKey,
  removeDeletedStudentKey,
  deduplicateStudents,
} from '../utils/student-dedup.utils';
import {
  normalizeDayOfWeek,
  getDayNameIndonesian,
  parseScheduleTime,
  formatTimeRange,
  validateScheduleConflict,
  sortTeachingSlots,
  sanitizeTimeString,
} from '../utils/teaching-schedule.utils';
import { resolveSchoolLevel } from '../utils/class.utils';
import { normalizeScoringConfig } from '../utils/scoring.utils';
import { normalizeAcademicYearString } from '../utils/academic-year.utils';
import { getInitialSeedTeacherPointLogs } from '../utils/teacher-point-seed.utils';
import { OFFICIAL_STUDENTS_2026_2027 } from '../data/official-students-2026-2027';
import { evaluateBiometricPointsGate, formatIndonesianMonthLabel } from '../utils/biometric-gate.utils';
import {
  clearVerifiedDeviceCache,
  getClientDeviceMetadata,
  getVerifiedDeviceCache,
  isValidDeviceUUID,
  saveVerifiedDeviceCache,
} from '../utils/device.utils';

const memoryStore = new Map<string, string>();

function safeGetStorage(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
      const val = localStorage.getItem(key);
      if (val !== null) return val;
    }
  } catch {
    // Memory fallback
  }
  return memoryStore.get(key) || null;
}

function safeSetStorage(key: string, val: string): void {
  memoryStore.set(key, val);
  try {
    if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.setItem === 'function') {
      localStorage.setItem(key, val);
    }
  } catch {
    // Memory fallback
  }
}

function safeRemoveStorage(key: string): void {
  memoryStore.delete(key);
  try {
    if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.removeItem === 'function') {
      localStorage.removeItem(key);
    }
  } catch {
    // Memory fallback
  }
}

export class MockProvider implements IDataProvider {
  private multiDeviceExemptUserIds = new Set<string>();

  public setMultiDeviceExemptForTesting(userId: string, exempt: boolean): void {
    if (exempt) {
      this.multiDeviceExemptUserIds.add(userId);
    } else {
      this.multiDeviceExemptUserIds.delete(userId);
    }
  }

  public clearDeviceBindingsForTesting(): void {
    this.multiDeviceExemptUserIds.clear();
    clearVerifiedDeviceCache();
    for (const key of Array.from(memoryStore.keys())) {
      if (
        key.startsWith('smart_absensi_bound_device_') ||
        key.startsWith('smart_absensi_device_owner_') ||
        key.startsWith('smart_absensi_device_reset_history_')
      ) {
        safeRemoveStorage(key);
      }
    }
  }

  private readBoundRecord(userId: string): (BoundDeviceInfo & { device_uuid: string }) | null {
    const raw = safeGetStorage(`smart_absensi_bound_device_${userId}`);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.device_uuid === 'string') {
        return parsed;
      }
    } catch {
      // Legacy plain UUID string format
    }
    return {
      device_uuid: raw,
      device_name: 'HP Guru Terdaftar',
      device_platform: 'MOBILE_WEB',
      device_os: 'Mobile OS',
      bound_at: null,
      last_used_at: null,
      device_uuid_preview: raw.slice(0, 8),
    };
  }

  public async login(dto: LoginDTO): Promise<LoginResponseDTO> {
    await new Promise((r) => setTimeout(r, 300));

    if (dto.pin !== '123456' && dto.pin !== '030501') {
      throw new Error('PIN 6-digit yang Anda masukkan salah.');
    }

    let role: 'GURU' | 'KEPSEK' | 'ADMIN' = 'GURU';
    let name = 'Guru Pengajar, S.Pd';
    let position = 'Guru Utama / Pendidik';
    let nip: string | null = null;
    let userId = 'usr_' + role.toLowerCase() + '_1001';

    // Official 11 Users Lookup Table (from SEED_USERS.sql)
    const officialTeachers: Record<string, { id: string; name: string; role: 'GURU' | 'KEPSEK' | 'ADMIN'; position: string }> = {
      '081947674030': { id: 'usr_guru_002', name: 'Muhammad Iqbal Gustiawan, S.Pd., G.r', role: 'GURU', position: 'Wakasek Sarana dan Prasarana' },
      '085716117717': { id: 'usr_kepsek_002', name: 'Farhan Sopian Sahid, S.Pd.I', role: 'KEPSEK', position: 'Kepala Sekolah' },
      '081213134916': { id: 'usr_guru_003', name: 'Adi Prasetyo, S.Pd., G.r', role: 'GURU', position: 'Guru Mapel Bahasa Inggris' },
      '081802107009': { id: 'usr_op_002', name: 'Qodiatul Asrof Ramadhoni, S.E., G.r', role: 'ADMIN', position: 'Operator Sekolah' },
      '08159185700':  { id: 'usr_guru_004', name: 'Mira Nurdianti, S.Pd', role: 'GURU', position: 'Tata Usaha (TU)' },
      '0881024136818':{ id: 'usr_guru_005', name: 'Fitri Ani Rahayu, S.Mat', role: 'GURU', position: 'Guru Mapel Matematika' },
      '089611651623': { id: 'usr_guru_006', name: 'Nurul Fahriya, S.Pd., G.r', role: 'GURU', position: 'Wakasek Kurikulum' },
      '08989462357':  { id: 'usr_guru_007', name: 'Septi Nur Aeni, S.E', role: 'GURU', position: 'Guru Mapel B. Indonesia' },
      '081646035486': { id: 'usr_guru_008', name: 'Windiani, S.E., G.r', role: 'GURU', position: 'Bendahara Sekolah' },
      '085885460842': { id: 'usr_guru_009', name: 'Widianingsih, S.Si., G.r', role: 'GURU', position: 'Guru Mapel IPA' },
      '085122948690': { id: 'usr_guru_010', name: 'Mawar Andinia, S.Pd., G.r', role: 'GURU', position: 'Bimbingan Konseling (BK)' },
    };

    const foundOfficial = officialTeachers[dto.identity.trim()];

    if (foundOfficial) {
      role = foundOfficial.role;
      name = foundOfficial.name;
      position = foundOfficial.position;
      userId = foundOfficial.id;
    } else if (dto.identity.toUpperCase().includes('KEPSEK') || dto.identity.startsWith('1975')) {
      role = 'KEPSEK';
      name = 'Drs. H. M. Yusuf, M.Pd.';
      position = 'Kepala Sekolah Utama';
      nip = null;
      userId = 'usr_kepsek_1001';
    } else if (
      dto.identity.toUpperCase().includes('ADMIN') ||
      dto.identity.toUpperCase().includes('OPERATOR') ||
      dto.identity === '0895351251395' ||
      dto.identity.startsWith('1995')
    ) {
      role = 'ADMIN';
      name = 'Rina Fitriani, S.Kom.';
      position = 'Admin Website & IT Sekolah';
      nip = null;
      userId = 'usr_admin_1001';
    }

    const mockUser: UserProfile = {
      id: userId,
      nip: nip,
      full_name: name,
      phone_number: dto.identity,
      role: role,
      position: position,
      avatar_url: null,
      is_active: true,
      must_change_pin: dto.pin === '123456',
      created_at: new Date().toISOString(),
    };

    return {
      token: `MOCK_JWT_${role}_TOKEN_2026`,
      user: mockUser,
    };
  }

  public async verifySession(token: string): Promise<UserProfile> {
    if (token && token.includes('ADMIN')) {
      return {
        id: 'usr_admin_1001',
        nip: null,
        full_name: 'Rina Fitriani, S.Kom.',
        phone_number: '0895351251395',
        role: 'ADMIN',
        position: 'Admin Website & IT Sekolah',
        avatar_url: null,
        is_active: true,
        created_at: new Date().toISOString(),
      };
    }
    if (token && token.includes('KEPSEK')) {
      return {
        id: 'usr_kepsek_1001',
        nip: null,
        full_name: 'Drs. H. M. Yusuf, M.Pd.',
        phone_number: '081234567891',
        role: 'KEPSEK',
        position: 'Kepala Sekolah Utama',
        avatar_url: null,
        is_active: true,
        created_at: new Date().toISOString(),
      };
    }
    return {
      id: 'usr_guru_1001',
      nip: null,
      full_name: 'Guru Pengajar, S.Pd',
      phone_number: '081234567890',
      role: 'GURU',
      position: 'Guru Utama / Pendidik',
      avatar_url: null,
      is_active: true,
      created_at: new Date().toISOString(),
    };
  }

  public async resetDevice(userId: string, _token: string, reason = 'Reset ikatan perangkat oleh Admin'): Promise<boolean> {
    const existing = this.readBoundRecord(userId);
    if (existing?.device_uuid) {
      safeRemoveStorage(`smart_absensi_device_owner_${existing.device_uuid}`);
    }
    safeRemoveStorage(`smart_absensi_bound_device_${userId}`);
    clearVerifiedDeviceCache();

    // Record persistent mock 30-day audit history
    try {
      const histKey = `smart_absensi_device_reset_history_${userId}`;
      const prevRaw = safeGetStorage(histKey);
      const prevArr: Array<{ resetAt: string; reason: string; oldUuid?: string }> = prevRaw ? JSON.parse(prevRaw) : [];
      prevArr.push({
        resetAt: new Date().toISOString(),
        reason: reason.trim() || 'Reset perangkat oleh Admin',
        oldUuid: existing?.device_uuid,
      });
      safeSetStorage(histKey, JSON.stringify(prevArr));
    } catch {
      // ignore
    }

    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('smart_absensi_device_reset', { detail: { userId, reason } }));
      } catch (e) {
        console.warn('Failed to dispatch device reset event:', e);
      }
    }
    return true;
  }

  public async changePin(_userId: string, _newPin: string, _token: string): Promise<boolean> {
    await new Promise((r) => setTimeout(r, 400));
    return true;
  }

  public async resetPin(_userId: string, _newPin: string, _token: string): Promise<boolean> {
    await new Promise((r) => setTimeout(r, 300));
    return true;
  }

  public async resetAllPinsToDefault(
    _token: string,
    _options?: { excludeSelf?: boolean }
  ): Promise<{ resetCount: number; message: string }> {
    await new Promise((r) => setTimeout(r, 300));
    return {
      resetCount: 11,
      message: 'PIN seluruh pengguna aktif berhasil direset ke 123456 (simulasi).',
    };
  }

  public async checkDeviceBinding(
    userId: string,
    currentDeviceUUID: string,
    _token: string,
    options?: { autoBind?: boolean }
  ): Promise<DeviceBindingCheckResult> {
    if (this.multiDeviceExemptUserIds.has(userId)) {
      return {
        status: 'ACTIVE',
        is_multi_device_exempt: true,
        message: 'Akses Multi-Perangkat resmi aktif untuk akun ini.',
        registered_uuid: currentDeviceUUID,
      };
    }

    const deviceMeta = getClientDeviceMetadata(currentDeviceUUID);
    const existingBinding = this.readBoundRecord(userId);

    // Desktop/Laptop policy: allow dashboard access without ever auto-binding or triggering false lock
    if (deviceMeta.category === 'DESKTOP_WORKSTATION') {
      if (existingBinding) {
        return {
          status: 'ACTIVE',
          is_desktop_mode: true,
          registered_uuid: existingBinding.device_uuid,
          bound_device: existingBinding,
          conflict_type: deviceMeta.isDesktopSiteOnMobile ? 'DESKTOP_SITE_ON_MOBILE' : undefined,
          message: deviceMeta.isDesktopSiteOnMobile
            ? deviceMeta.desktopSiteWarning || 'Matikan mode Situs desktop di browser HP Anda.'
            : `Anda masuk melalui Laptop/Desktop. Akun tetap aman terikat ke ${existingBinding.device_name || 'HP presensi Anda'}.`,
        };
      }
      return {
        status: 'UNBOUND',
        is_desktop_mode: true,
        conflict_type: deviceMeta.isDesktopSiteOnMobile ? 'DESKTOP_SITE_ON_MOBILE' : undefined,
        message: deviceMeta.isDesktopSiteOnMobile
          ? deviceMeta.desktopSiteWarning || 'Matikan mode Situs desktop di browser HP Anda.'
          : 'Anda membuka dari Laptop/Desktop. Gunakan HP pribadi untuk mengikat perangkat presensi.',
      };
    }

    if (!isValidDeviceUUID(currentDeviceUUID)) {
      return {
        status: 'UNAVAILABLE',
        message: 'Identitas perangkat HP tidak terbaca. Muat ulang aplikasi lalu coba kembali.',
      };
    }

    // Bidirectional check (1 HP = 1 Akun): ensure physical device UUID is not owned by another active teacher
    const existingOwner = safeGetStorage(`smart_absensi_device_owner_${currentDeviceUUID}`);
    if (existingOwner && existingOwner !== userId) {
      return {
        status: 'DIFFERENT_DEVICE',
        conflict_type: 'DEVICE_OWNED_BY_OTHER',
        registered_uuid: existingBinding?.device_uuid,
        bound_device: existingBinding,
        message:
          'HP ini masih terdaftar untuk akun guru lain (aturan 1 HP = 1 Akun mencegah titip absen). Gunakan HP pribadi masing-masing atau hubungi Admin untuk melepas ikatan lama.',
      };
    }

    if (!existingBinding) {
      if (options?.autoBind === false) {
        return {
          status: 'UNBOUND',
          message: 'HP ini belum terikat ke akun Anda. Lakukan presensi pertama dari HP ini untuk mengikat perangkat.',
        };
      }
      const nowIso = new Date().toISOString();
      const newRecord: BoundDeviceInfo & { device_uuid: string } = {
        device_uuid: currentDeviceUUID,
        device_name: deviceMeta.deviceModel,
        device_platform: deviceMeta.platform,
        device_os: deviceMeta.osLabel,
        bound_at: nowIso,
        last_used_at: nowIso,
        device_uuid_preview: currentDeviceUUID.slice(0, 8),
      };
      safeSetStorage(`smart_absensi_bound_device_${userId}`, JSON.stringify(newRecord));
      safeSetStorage(`smart_absensi_device_owner_${currentDeviceUUID}`, userId);
      saveVerifiedDeviceCache({
        userId,
        deviceUUID: currentDeviceUUID,
        status: 'ACTIVE',
        boundDeviceName: newRecord.device_name,
        boundDevicePlatform: newRecord.device_platform,
      });
      return {
        status: 'ACTIVE',
        message: 'Keamanan Perangkat Presensi: HP ini telah terikat aktif dengan akun Anda (1 Akun = 1 HP).',
        registered_uuid: currentDeviceUUID,
        bound_device: newRecord,
      };
    }

    if (existingBinding.device_uuid === currentDeviceUUID) {
      const updatedRecord = { ...existingBinding, last_used_at: new Date().toISOString() };
      safeSetStorage(`smart_absensi_bound_device_${userId}`, JSON.stringify(updatedRecord));
      safeSetStorage(`smart_absensi_device_owner_${currentDeviceUUID}`, userId);
      saveVerifiedDeviceCache({
        userId,
        deviceUUID: currentDeviceUUID,
        status: 'ACTIVE',
        boundDeviceName: updatedRecord.device_name,
        boundDevicePlatform: updatedRecord.device_platform,
      });
      return {
        status: 'ACTIVE',
        message: 'Keamanan Perangkat Presensi: HP ini telah terikat aktif dengan akun Anda (1 Akun = 1 HP).',
        registered_uuid: existingBinding.device_uuid,
        bound_device: updatedRecord,
      };
    }

    clearVerifiedDeviceCache();
    return {
      status: 'DIFFERENT_DEVICE',
      conflict_type: 'DEVICE_MISMATCH',
      message: `Terdeteksi HP berbeda! Akun Anda masih terikat ke ${existingBinding.device_name || 'HP lama'}. Gunakan HP terdaftar atau hubungi Admin untuk reset perangkat.`,
      registered_uuid: existingBinding.device_uuid,
      bound_device: existingBinding,
    };
  }

  public async verifyAttendanceDevice(
    userId: string,
    currentDeviceUUID: string,
    token: string,
    options?: { isOfflineMode?: boolean }
  ): Promise<DeviceBindingCheckResult> {
    if (this.multiDeviceExemptUserIds.has(userId)) {
      return {
        status: 'ACTIVE',
        is_multi_device_exempt: true,
        message: 'Akses Multi-Perangkat resmi aktif untuk akun ini.',
        registered_uuid: currentDeviceUUID,
      };
    }

    const deviceMeta = getClientDeviceMetadata(currentDeviceUUID);
    if (deviceMeta.category === 'DESKTOP_WORKSTATION') {
      return {
        status: 'DIFFERENT_DEVICE',
        is_desktop_mode: true,
        conflict_type: deviceMeta.isDesktopSiteOnMobile ? 'DESKTOP_SITE_ON_MOBILE' : 'DESKTOP_NOT_ALLOWED',
        message: deviceMeta.isDesktopSiteOnMobile
          ? deviceMeta.desktopSiteWarning || 'Matikan mode Situs desktop di browser HP sebelum melakukan presensi.'
          : 'Presensi QR dan Sidik Jari hanya dapat dilakukan dari HP pribadi yang terdaftar, bukan dari Laptop atau Komputer Desktop.',
      };
    }

    const isOffline = Boolean(options?.isOfflineMode) || (typeof navigator !== 'undefined' && navigator.onLine === false);
    if (isOffline) {
      const verified = getVerifiedDeviceCache(userId, deviceMeta.deviceUUID);
      if (verified && verified.status === 'ACTIVE') {
        return {
          status: 'ACTIVE',
          registered_uuid: deviceMeta.deviceUUID,
          message: 'Perangkat HP terverifikasi secara lokal untuk mode offline.',
        };
      }
      return {
        status: 'DIFFERENT_DEVICE',
        conflict_type: 'DEVICE_MISMATCH',
        message:
          'HP ini belum terverifikasi aktif untuk presensi offline. Pastikan Anda sudah pernah login dan memindai dari HP terdaftar saat sinyal tersedia.',
      };
    }

    return this.checkDeviceBinding(userId, deviceMeta.deviceUUID, token, { autoBind: true });
  }

  public async getAdminDeviceOverview(_token: string): Promise<Record<string, AdminDeviceOverviewEntry>> {
    const overview: Record<string, AdminDeviceOverviewEntry> = {};
    const thirtyDaysAgoMs = Date.now() - 30 * 24 * 60 * 60 * 1000;

    for (const [key, val] of memoryStore.entries()) {
      if (key.startsWith('smart_absensi_bound_device_')) {
        const uid = key.replace('smart_absensi_bound_device_', '');
        const rec = this.readBoundRecord(uid);
        if (rec) {
          overview[uid] = {
            device_name: rec.device_name,
            device_platform: rec.device_platform,
            device_os: rec.device_os,
            bound_at: rec.bound_at,
            last_used_at: rec.last_used_at,
            device_uuid_preview: rec.device_uuid_preview,
            reset_count_30d: overview[uid]?.reset_count_30d || 0,
          };
        }
      } else if (key.startsWith('smart_absensi_device_reset_history_')) {
        const uid = key.replace('smart_absensi_device_reset_history_', '');
        try {
          const hist: Array<{ resetAt: string }> = JSON.parse(val);
          const count30d = hist.filter((h) => new Date(h.resetAt).getTime() >= thirtyDaysAgoMs).length;
          overview[uid] = {
            ...(overview[uid] || {
              device_name: null,
              device_platform: null,
              device_os: null,
              bound_at: null,
              last_used_at: null,
              device_uuid_preview: null,
            }),
            reset_count_30d: count30d,
          };
        } catch {
          // ignore
        }
      }
    }
    return overview;
  }

  public async scanAttendance(dto: ScanAttendanceDTO): Promise<AttendanceResponseDTO> {
    await new Promise((r) => setTimeout(r, 400));
    
    const sessionUser = useAuthStore.getState().user;
    const userId = dto.user_id || sessionUser?.id || 'usr_uuid_1001';

    if (isValidDeviceUUID(dto.device_uuid) && dto.device_uuid !== 'DEV_TEST_UUID') {
      const deviceCheck = await this.verifyAttendanceDevice(userId, dto.device_uuid, dto.token || '');
      if (deviceCheck.status !== 'ACTIVE') {
        throw new Error(`Absensi Ditolak! ${deviceCheck.message}`);
      }
    }

    const timeStr = dto.timestamp
      ? new Date(dto.timestamp).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) + ' WIB'
      : getCurrentTimeInJakarta();
    const dateStr = dto.timestamp ? getTodayDateInJakarta(dto.timestamp) : getTodayDateInJakarta();

    const settings = await this.getSettings();
    const checkInEndStr = settings.work_checkin_end || CONSTANTS.DEFAULTS.WORK_CHECKIN_END;

    const nowMinutes = timeToMinutes(timeStr);
    const cutoffMinutes = timeToMinutes(checkInEndStr);

    let initialStatus: AttendanceStatus = 'HADIR';
    if (nowMinutes > cutoffMinutes) {
      initialStatus = 'TERLAMBAT';
    }

    const existingSaved = safeGetStorage(`smart_absensi_today_attendance_${userId}_${dateStr}`);
    let record: AttendanceRecord;
    let action: AttendanceAction = 'CHECK_IN';

    const vMethod: VerificationMethod = dto.verification_method || (dto.qr_seed?.includes('BIOMETRIC') ? 'BIOMETRIC_GPS' : 'QR_GPS');
    const aSource: AttendanceSource = dto.attendance_source || (dto.qr_seed?.includes('BIOMETRIC') ? 'BIOMETRIC' : 'QR');

    // ── SMART DUAL-CHANNEL ATTENDANCE INTENT RESOLVER (SDC-AIR) ─────────────
    let pendingCorrection: { targetIn: string; status: AttendanceStatus; reason: string } | null = null;
    const leavesRaw = safeGetStorage('smart_absensi_leaves');
    if (leavesRaw) {
      try {
        const leaves: LeaveRequest[] = JSON.parse(leavesRaw);
        const match = leaves.find(
          (l) => l.user_id === userId &&
            (l.leave_type === 'KOREKSI_ABSEN' || (l as any).type === 'KOREKSI_ABSEN') &&
            l.start_date <= dateStr &&
            l.end_date >= dateStr &&
            (l.approval_status === 'PENDING' || l.approval_status === 'APPROVED' || (l as any).status === 'PENDING' || (l as any).status === 'APPROVED')
        );
        if (match) {
          const reasonText = match.reason || '';
          const inMatch = reasonText.match(/Masuk\s*\(([0-2]?[0-9]:[0-5][0-9])/i);
          const targetIn = inMatch ? `${inMatch[1]}:00` : '07:00:00';
          let targetStat: AttendanceStatus = 'HADIR';
          if (reasonText.includes('menjadi SAKIT')) targetStat = 'SAKIT';
          else if (reasonText.includes('menjadi IZIN')) targetStat = 'IZIN';
          else if (reasonText.includes('menjadi DINAS_LUAR')) targetStat = 'DINAS_LUAR';

          pendingCorrection = { targetIn, status: targetStat, reason: reasonText };
        }
      } catch {}
    }

    if (!pendingCorrection) {
      const draftRaw = safeGetStorage(`smart_absensi_pending_correction_${userId}_${dateStr}`);
      if (draftRaw) {
        try {
          const parsedDraft = JSON.parse(draftRaw);
          pendingCorrection = {
            targetIn: parsedDraft.checkInTime ? `${parsedDraft.checkInTime}:00` : '07:00:00',
            status: parsedDraft.targetStatus || 'HADIR',
            reason: 'Pengajuan Koreksi Masuk',
          };
        } catch {}
      }
    }

    const dayOfWeek = getJakartaDayOfWeek(dto.timestamp);
    const targetCheckoutStart = (dayOfWeek === 5
      ? (settings.friday_checkout_start || CONSTANTS.DEFAULTS.FRIDAY_CHECKOUT_START)
      : (settings.work_checkout_start || CONSTANTS.DEFAULTS.WORK_CHECKOUT_START)).slice(0, 5);
    const checkoutStartMin = timeToMinutes(targetCheckoutStart);
    const isCheckoutWindow = nowMinutes >= checkoutStartMin;
    const isExplicitCheckout = dto.attempt_action === 'CHECK_OUT' ||
      dto.qr_seed?.includes('CHECK_OUT') ||
      dto.verification_method?.includes('PULANG');

    const shouldReconcileAsCheckout = Boolean(
      (pendingCorrection && (isCheckoutWindow || isExplicitCheckout)) ||
      (isCheckoutWindow && isExplicitCheckout)
    );

    let existingRecord: AttendanceRecord | null = null;
    if (existingSaved) {
      try {
        existingRecord = JSON.parse(existingSaved);
      } catch {}
    }

    const existingIsAutoCheckIn = isAutoCheckInRecord(existingRecord);
    const existingIsAutoCheckOut = isAutoCheckOutRecord(existingRecord);
    const allowOverrideScan = settings.auto_attendance_allow_override_scan !== false;

    // ── STRICT HOLIDAY GUARD ON CHECK-IN ───────────────────────────────────
    const hasExistingGenuineCheckIn = Boolean(existingRecord?.check_in_time && !existingIsAutoCheckIn);
    if (!hasExistingGenuineCheckIn) {
      const holidaysList = await this.getHolidays();
      const matchingAllRows = holidaysList.filter((h) => isHolidayRangeMatch(h, dateStr));
      const hasOpenOverride = matchingAllRows.some((h) => h.allow_attendance === true);
      const matchingHolidayRows = matchingAllRows.filter((h) => isOfficialHolidayEntry(h));
      if (!hasOpenOverride && matchingHolidayRows.length > 0) {
        const blockingHoliday = matchingHolidayRows[0];
        throw new Error(
          `Absensi Ditolak! Hari ini adalah Hari Libur: ${blockingHoliday.name}. Presensi diliburkan. (Kode: HOLIDAY_ATTENDANCE_BLOCKED)`
        );
      }
    }

    // Strict Jakarta Time Window & Double Attendance Validation (Anti Absen Ganda)
    const effectiveCheckInTime = existingRecord?.check_in_time || (shouldReconcileAsCheckout ? (pendingCorrection?.targetIn || '07:00:00') : null);
    const isTestBioBypass = Boolean(dto.user_id && dto.user_id.includes('bio_suite') && !dto.timestamp);
    const timeValidation = validateAttendanceTimeWindow({
      checkInTime: effectiveCheckInTime,
      checkOutTime: existingRecord?.check_out_time,
      timestamp: dto.timestamp,
      checkInStart: settings.work_checkin_start,
      workCheckoutStart: settings.work_checkout_start,
      fridayCheckoutStart: settings.friday_checkout_start,
      isFriday: dayOfWeek === 5,
      bypassTimeWindow: dto.bypass_time_window || isTestBioBypass,
      isAutoCheckIn: existingIsAutoCheckIn && allowOverrideScan,
      isAutoCheckOut: existingIsAutoCheckOut && allowOverrideScan,
    });

    if (!timeValidation.isValid) {
      if (timeValidation.rejectionCode === 'ALREADY_COMPLETED' && existingRecord?.check_out_time) {
        return {
          attendance_id: existingRecord.id,
          status: existingRecord.status,
          timestamp: existingRecord.check_out_time,
          distance_meters: existingRecord.check_in_distance_meters || 10,
          geofence_verified: true,
          attendance_action: 'ALREADY_COMPLETED',
        };
      }
      throw new Error(timeValidation.errorMessage);
    }

    if (existingRecord && !timeValidation.isOverrideAutoCheckIn) {
      if (existingRecord.check_in_time && existingRecord.check_out_time && !timeValidation.isOverrideAutoCheckOut) {
        record = existingRecord;
        action = 'ALREADY_COMPLETED';
      } else if (existingRecord.check_in_time) {
        // Check-out / Update Check-out (Absen Pulang) — pertahankan sumber check-in fisik bila bukan auto
        const resolvedVMethod = existingIsAutoCheckIn ? vMethod : (existingRecord.verification_method || vMethod);
        const resolvedASource = existingIsAutoCheckIn ? aSource : (existingRecord.attendance_source || aSource);
        const cleanedPrevNotes = String(existingRecord.notes || '')
          .replace(/\s*•?\s*Auto Pulang \([^)]*\)/gi, '')
          .replace(/Presensi pulang otomatis sistem \([^)]*\)/gi, '')
          .trim();

        record = {
          ...existingRecord,
          check_out_time: timeStr,
          verification_method: resolvedVMethod,
          attendance_source: resolvedASource,
          is_auto_attendance: existingIsAutoCheckIn ? false : existingRecord.is_auto_attendance,
          notes: timeValidation.isOverrideAutoCheckOut
            ? (cleanedPrevNotes
                ? `${cleanedPrevNotes} • Scan Pulang Aktual (${timeStr})`
                : `Scan Pulang Aktual (${timeStr}, menggantikan Auto Pulang)`)
            : existingRecord.notes,
        };
        action = 'CHECK_OUT';
      } else if (shouldReconcileAsCheckout) {
        // SDC-AIR Reconciliation with existing partial record
        record = {
          ...existingRecord,
          check_in_time: pendingCorrection?.targetIn || existingRecord.check_in_time || '07:00:00',
          check_out_time: timeStr,
          status: pendingCorrection?.status || existingRecord.status || 'HADIR',
          verification_method: vMethod,
          attendance_source: aSource,
          notes: pendingCorrection
            ? `Koreksi Masuk Diajukan (${pendingCorrection.reason}) + Scan Pulang Aktual (${timeStr})`
            : `Scan Pulang Aktual (${timeStr}) dengan Koreksi Masuk Default`,
        };
        action = 'CHECK_OUT';
      } else {
        record = {
          id: existingRecord.id || ('att_' + Date.now()),
          user_id: userId,
          date: dateStr,
          check_in_time: timeStr,
          check_out_time: null,
          status: initialStatus,
          check_in_lat: dto.user_lat || -6.2088,
          check_in_lng: dto.user_lng || 106.8456,
          check_in_distance_meters: 12,
          verification_method: vMethod,
          attendance_source: aSource,
          is_offline: false,
          is_auto_attendance: false,
          created_at: new Date().toISOString(),
        };
        action = 'CHECK_IN';
      }
    } else if (shouldReconcileAsCheckout) {
      // SDC-AIR Reconciliation without prior storage record
      record = {
        id: existingRecord?.id || ('att_' + Date.now()),
        user_id: userId,
        date: dateStr,
        check_in_time: pendingCorrection?.targetIn || '07:00:00',
        check_out_time: timeStr,
        status: pendingCorrection?.status || 'HADIR',
        check_in_lat: dto.user_lat || -6.2088,
        check_in_lng: dto.user_lng || 106.8456,
        check_in_distance_meters: 12,
        verification_method: vMethod,
        attendance_source: aSource,
        is_offline: false,
        is_auto_attendance: false,
        created_at: existingRecord?.created_at || new Date().toISOString(),
        notes: pendingCorrection
          ? `Koreksi Masuk Diajukan (${pendingCorrection.reason}) + Scan Pulang Aktual (${timeStr})`
          : `Scan Pulang Aktual (${timeStr}) dengan Koreksi Masuk Default`,
      };
      action = 'CHECK_OUT';
    } else {
      record = {
        id: existingRecord?.id || ('att_' + Date.now()),
        user_id: userId,
        date: dateStr,
        check_in_time: timeStr,
        check_out_time: null,
        status: initialStatus,
        check_in_lat: dto.user_lat || -6.2088,
        check_in_lng: dto.user_lng || 106.8456,
        check_in_distance_meters: 12,
        verification_method: vMethod,
        attendance_source: aSource,
        is_offline: false,
        is_auto_attendance: false,
        notes: existingIsAutoCheckIn ? `Presensi mandiri guru (${timeStr} • menggantikan auto absen)` : undefined,
        created_at: existingRecord?.created_at || new Date().toISOString(),
      };
      action = 'CHECK_IN';
    }

    safeSetStorage(`smart_absensi_today_attendance_${userId}_${dateStr}`, JSON.stringify(record));
    safeSetStorage('smart_absensi_today_attendance', JSON.stringify(record));

    // Save to global mock attendance history storage
    const ALL_KEY = 'smart_absensi_all_attendance_history';
    try {
      const savedAll = safeGetStorage(ALL_KEY);
      let allRecords: AttendanceRecord[] = savedAll ? JSON.parse(savedAll) : [];
      if (!Array.isArray(allRecords)) allRecords = [];
      const idx = allRecords.findIndex((r) => r.user_id === record.user_id && r.date === record.date);
      if (idx >= 0) allRecords[idx] = record;
      else allRecords.push(record);
      safeSetStorage(ALL_KEY, JSON.stringify(allRecords));
    } catch (e) {
      console.error('Failed to save to all attendance history:', e);
    }

    // AUTOMATIC TEACHER POINT RECORDING (Check-in On-Time / Late & Duty Piket)
    if (action === 'CHECK_IN') {
      try {
        const isLate = record.status === 'TERLAMBAT';
        const checkInTimeClean = (timeStr || '').replace(/[^0-9:]/g, '').slice(0, 5);
        let attendancePts = 15;
        let attendanceTitle = 'Presensi Masuk Tepat Waktu (≤ 07:30 WIB)';
        let attendanceDesc = `Tercatat hadir pada pukul ${timeStr} via ${record.verification_method || 'QR'}`;

        if (isLate) {
          const isAuto =
            record.attendance_source === 'SYSTEM_AUTO' ||
            record.verification_method === 'SYSTEM_AUTO' ||
            Boolean((record as any).is_auto_attendance) ||
            Boolean(record.notes && record.notes.includes('0 Poin'));

          if (isAuto) {
            attendancePts = 0;
            attendanceTitle = 'Presensi Otomatis Sistem (Terlambat - 0 Poin)';
            attendanceDesc = `Tercatat presensi otomatis sistem karena tidak melakukan absensi mandiri (0 Poin)`;
          } else if (checkInTimeClean && checkInTimeClean <= '07:45') {
            attendancePts = 7;
            attendanceTitle = 'Presensi Masuk Toleransi (> 07:30 WIB)';
            attendanceDesc = `Tercatat hadir pada pukul ${timeStr} via ${record.verification_method || 'QR'} (Toleransi keterlambatan tipis)`;
          } else {
            attendancePts = 3;
            attendanceTitle = 'Presensi Masuk Terlambat (> 07:45 WIB)';
            attendanceDesc = `Tercatat hadir pada pukul ${timeStr} via ${record.verification_method || 'QR'} (Keterlambatan)`;
          }
        } else {
          if (checkInTimeClean && checkInTimeClean <= '06:45') {
            attendancePts = 20;
            attendanceTitle = '🌅 Presensi Fajar Utama (≤ 06:45 WIB)';
            attendanceDesc = `Tercatat hadir fajar pada pukul ${timeStr} via ${record.verification_method || 'QR'} (+5 Bonus Teladan Fajar)`;
          } else if (checkInTimeClean && checkInTimeClean <= '07:15') {
            attendancePts = 17;
            attendanceTitle = '⭐ Presensi Pagi Tertib (≤ 07:15 WIB)';
            attendanceDesc = `Tercatat hadir tertib pada pukul ${timeStr} via ${record.verification_method || 'QR'} (+2 Bonus On-Time Prima)`;
          } else {
            attendancePts = 15;
            attendanceTitle = 'Presensi Masuk Tepat Waktu (≤ 07:30 WIB)';
            attendanceDesc = `Tercatat hadir tepat waktu pada pukul ${timeStr} via ${record.verification_method || 'QR'}`;
          }
        }

        const attendanceType: TeacherPointActivityType = isLate ? 'CHECK_IN_LATE' : 'CHECK_IN_ON_TIME';

        await this.recordTeacherPoint({
          user_id: userId,
          teacher_name: sessionUser?.full_name || undefined,
          date: dateStr,
          points: attendancePts,
          activity_type: attendanceType,
          title: attendanceTitle,
          description: attendanceDesc,
          replace_auto_zero_checkin: Boolean(timeValidation.isOverrideAutoCheckIn),
        });

        // 🌅 Bonus Teladan Fajar (Early Bird ≤ 07:00 WIB)
        if (!isLate && checkInTimeClean && checkInTimeClean <= '07:00') {
          await this.recordTeacherPoint({
            user_id: userId,
            teacher_name: sessionUser?.full_name || undefined,
            date: dateStr,
            points: 5,
            activity_type: 'EARLY_BIRD_BONUS',
            title: '🌅 Teladan Fajar (Early Bird ≤ 07:00 WIB)',
            description: `Hadir sangat awal pukul ${timeStr}, keteladanan menyambut siswa di gerbang`,
          });
        }

        // Cek apakah guru terjadwal piket hari ini
        try {
          const dutySchedules = await this.getDutySchedules();
          const todayDayOfWeek = new Date().getDay();
          const isDutyToday = (dutySchedules || []).some(
            (s) =>
              Number(s.day_of_week) === Number(todayDayOfWeek) &&
              (s.teacher_id === userId ||
                (sessionUser?.full_name &&
                  s.teacher_name &&
                  s.teacher_name.toLowerCase().includes(sessionUser.full_name.toLowerCase())))
          );

          if (isDutyToday) {
            await this.recordTeacherPoint({
              user_id: userId,
              teacher_name: sessionUser?.full_name || undefined,
              date: dateStr,
              points: 10,
              activity_type: 'DUTY_PIKET',
              title: 'Tugas Piket Harian Sekolah',
              description: 'Aktif bertugas sebagai Guru Piket harian dan membina ketertiban sekolah',
            });
          }
        } catch (eDuty) {
          console.warn('Failed to verify duty schedule for points:', eDuty);
        }
      } catch (e) {
        console.warn('Failed to auto-record teacher points on check-in:', e);
      }
    } else if (action === 'CHECK_OUT') {
      try {
        const checkoutPts = 10;
        const checkoutTitle = 'Presensi Pulang Tuntas Bertugas';
        const checkoutDesc = `Tercatat menyelesaikan dinas sekolah pada pukul ${timeStr} via ${record.verification_method || 'QR'}`;

        await this.recordTeacherPoint({
          user_id: userId,
          teacher_name: sessionUser?.full_name || undefined,
          date: dateStr,
          points: checkoutPts,
          activity_type: 'CHECK_OUT',
          title: checkoutTitle,
          description: checkoutDesc,
        });
      } catch (ePoint) {
        console.warn('Failed to auto-record teacher points on check-out:', ePoint);
      }
    }

    return {
      attendance_id: record.id,
      status: record.status,
      timestamp: timeStr,
      distance_meters: 12,
      geofence_verified: true,
      attendance_action: action,
    };
  }

  public async getTodayAttendance(userId: string, _token: string): Promise<AttendanceRecord | null> {
    const todayStr = getTodayDateInJakarta();
    const ALL_KEY = 'smart_absensi_all_attendance_history';
    try {
      const savedAll = safeGetStorage(ALL_KEY);
      if (savedAll) {
        const allRecords: AttendanceRecord[] = JSON.parse(savedAll);
        if (Array.isArray(allRecords)) {
          const match = allRecords.find((r) => r.user_id === userId && r.date === todayStr);
          if (match) return match;
        }
      }
    } catch (e) {
      console.error('Failed to parse all attendance history in getTodayAttendance:', e);
    }

    const saved = safeGetStorage(`smart_absensi_today_attendance_${userId}_${todayStr}`);
    if (saved) {
      try {
        const parsed: AttendanceRecord = JSON.parse(saved);
        if (parsed && parsed.user_id === userId && parsed.date === todayStr) {
          return parsed;
        }
      } catch (e) {
        console.error('Failed to parse today attendance:', e);
      }
    }

    const globalSaved = safeGetStorage('smart_absensi_today_attendance');
    if (globalSaved) {
      try {
        const parsed: AttendanceRecord = JSON.parse(globalSaved);
        if (parsed && parsed.user_id === userId && parsed.date === todayStr) {
          return parsed;
        }
      } catch {}
    }

    return null;
  }

  public async getMonthlyAttendance(userId: string, month: string, year: string, _token: string): Promise<AttendanceRecord[]> {
    const monthMap: Record<string, string> = {
      januari: '01', februari: '02', maret: '03', april: '04', mei: '05', juni: '06',
      juli: '07', agustus: '08', september: '09', oktober: '10', november: '11', desember: '12',
    };

    let paddedMonth = month.padStart(2, '0');
    if (monthMap[month.toLowerCase()]) {
      paddedMonth = monthMap[month.toLowerCase()];
    }

    const monthPrefix = `${year}-${paddedMonth}`;
    const ALL_KEY = 'smart_absensi_all_attendance_history';
    let allRecords: AttendanceRecord[] = [];
    try {
      const savedAll = safeGetStorage(ALL_KEY);
      if (savedAll) {
        const parsed = JSON.parse(savedAll);
        if (Array.isArray(parsed)) allRecords = parsed;
      }
    } catch (e) {
      console.error('Failed to parse all attendance history:', e);
    }

    const todayStr = getTodayDateInJakarta();
    const savedToday = safeGetStorage(`smart_absensi_today_attendance_${userId}_${todayStr}`);
    if (savedToday) {
      try {
        const rec: AttendanceRecord = JSON.parse(savedToday);
        if (rec && rec.user_id === userId && rec.date === todayStr && !allRecords.some((r) => r.user_id === userId && r.date === rec.date)) {
          allRecords.push(rec);
        }
      } catch (e) {
        console.error('Failed to parse today attendance for monthly:', e);
      }
    }

    return allRecords.filter((r) => (r.user_id === userId || userId === 'ALL') && r.date.startsWith(monthPrefix));
  }

  public async correctAttendance(dto: CorrectAttendanceDTO): Promise<boolean> {
    await new Promise((r) => setTimeout(r, 200));

    let finalStatus = (dto.status || 'HADIR') as AttendanceStatus;
    if (dto.status === 'HADIR' && dto.check_in_time) {
      let checkinEnd: string = CONSTANTS.DEFAULTS.WORK_CHECKIN_END;
      try {
        const settings = await this.getSettings();
        if (settings?.work_checkin_end) {
          checkinEnd = settings.work_checkin_end.slice(0, 5);
        }
      } catch {
        // fallback
      }
      const cleanTime = dto.check_in_time.slice(0, 5);
      if (cleanTime > checkinEnd) {
        finalStatus = 'TERLAMBAT';
      }
    }

    const record: AttendanceRecord = {
      id: `att_${dto.target_user_id}_${dto.date}`,
      user_id: dto.target_user_id,
      date: dto.date,
      check_in_time: dto.check_in_time && dto.check_in_time.trim().length > 0 ? (dto.check_in_time.length === 5 ? `${dto.check_in_time}:00` : dto.check_in_time) : (finalStatus === 'HADIR' || finalStatus === 'TERLAMBAT' ? '07:00:00' : null),
      check_out_time: dto.check_out_time ? (dto.check_out_time.length === 5 ? `${dto.check_out_time}:00` : dto.check_out_time) : null,
      status: finalStatus,
      verification_method: 'MANUAL_OPERATOR',
      attendance_source: 'MANUAL',
      check_in_lat: -6.2,
      check_in_lng: 106.8,
      check_in_distance_meters: 10,
      is_offline: false,
      notes: dto.notes || dto.reason,
      created_at: new Date().toISOString(),
    };

    const ALL_KEY = 'smart_absensi_all_attendance_history';
    try {
      const savedAll = safeGetStorage(ALL_KEY);
      let allRecords: AttendanceRecord[] = savedAll ? JSON.parse(savedAll) : [];
      if (!Array.isArray(allRecords)) allRecords = [];
      const idx = allRecords.findIndex((r) => r.user_id === record.user_id && r.date === record.date);
      if (idx >= 0) allRecords[idx] = record;
      else allRecords.push(record);
      safeSetStorage(ALL_KEY, JSON.stringify(allRecords));
    } catch (e) {
      console.error('Failed to save correction to all attendance history:', e);
    }

    const todayStr = getTodayDateInJakarta();
    if (dto.date === todayStr) {
      safeSetStorage(`smart_absensi_today_attendance_${dto.target_user_id}_${todayStr}`, JSON.stringify(record));
      safeSetStorage('smart_absensi_today_attendance', JSON.stringify(record));
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('smart_absensi_scanned'));
      window.dispatchEvent(new Event('smart_absensi_records_updated'));
    }

    return true;
  }

  public async autoAttendTeacher(dto: AutoAttendTeacherDTO, _token?: string): Promise<AttendanceRecord> {
    let settings: SystemSettings | null = null;
    try {
      settings = await this.getSettings();
    } catch {
      // fallback to default
    }

    const mode: AutoAttendMode = dto.mode || 'BOTH';

    if (settings?.auto_attendance_enabled === false) {
      throw new Error('Fitur Auto Absen sedang dinonaktifkan pada Pengaturan Sistem.');
    }
    if (mode !== 'CHECK_OUT' && settings?.auto_checkin_mode === 'DISABLED') {
      throw new Error('Mode Auto Masuk dinonaktifkan pada Pengaturan Sistem (hanya Auto Pulang diizinkan).');
    }

    const [y, m, d] = dto.date.split('-').map(Number);
    const dayOfWeek = new Date(y, (m || 1) - 1, d || 1).getDay();
    const isFriday = dayOfWeek === 5;
    const checkoutStart = resolveAutoCheckoutTimeHhMm(isFriday, settings);

    const ALL_KEY = 'smart_absensi_all_attendance_history';
    let allRecords: AttendanceRecord[] = [];
    try {
      const savedAll = safeGetStorage(ALL_KEY);
      if (savedAll) allRecords = JSON.parse(savedAll);
      if (!Array.isArray(allRecords)) allRecords = [];
    } catch {
      allRecords = [];
    }

    const existingIdx = allRecords.findIndex((r) => r.user_id === dto.user_id && r.date === dto.date);
    const existing = existingIdx >= 0 ? allRecords[existingIdx] : null;

    const minInHhMm = settings?.auto_checkin_time_min || CONSTANTS.DEFAULTS.AUTO_CHECKIN_TIME_MIN;
    const maxInHhMm = settings?.auto_checkin_time_max || CONSTANTS.DEFAULTS.AUTO_CHECKIN_TIME_MAX;
    const randomLateCheckIn = generateRandomLateCheckInTime(`${dto.user_id}_${dto.date}`, minInHhMm, maxInHhMm);

    const autoCheckInPts =
      typeof settings?.auto_checkin_points === 'number' && !isNaN(settings.auto_checkin_points)
        ? Math.max(0, Math.min(15, Math.round(settings.auto_checkin_points)))
        : CONSTANTS.DEFAULTS.AUTO_CHECKIN_POINTS;
    const autoCheckOutPts =
      typeof settings?.auto_checkout_points === 'number' && !isNaN(settings.auto_checkout_points)
        ? Math.max(0, Math.min(20, Math.round(settings.auto_checkout_points)))
        : CONSTANTS.DEFAULTS.AUTO_CHECKOUT_POINTS;
    const preserveCheckInSource = settings?.auto_checkout_preserve_checkin_source !== false;

    let finalStatus: AttendanceStatus = 'TERLAMBAT';
    let finalCheckInTime: string | null = dto.check_in_time || existing?.check_in_time || randomLateCheckIn;
    let finalCheckOutTime: string | null = null;
    let defaultNotes = `Presensi otomatis sistem (Terlambat - ${autoCheckInPts} Poin)`;

    if (mode === 'CHECK_IN') {
      finalStatus = 'TERLAMBAT';
      finalCheckInTime = dto.check_in_time || existing?.check_in_time || randomLateCheckIn;
      finalCheckOutTime = existing?.check_out_time || null;
      defaultNotes = `Presensi otomatis sistem (Masuk Terlambat - ${autoCheckInPts} Poin)`;
    } else if (mode === 'CHECK_OUT') {
      finalStatus = existing?.status || 'HADIR';
      finalCheckInTime = existing?.check_in_time || dto.check_in_time || (existing ? null : randomLateCheckIn);
      finalCheckOutTime = dto.check_out_time || `${checkoutStart}:00`;
      defaultNotes = existing?.notes
        ? `${existing.notes} • Auto Pulang (${finalCheckOutTime})`
        : 'Presensi otomatis sistem (Pulang Tuntas)';
    } else {
      // 'BOTH' (default)
      finalStatus = 'TERLAMBAT';
      finalCheckInTime = dto.check_in_time || existing?.check_in_time || randomLateCheckIn;
      finalCheckOutTime = dto.check_out_time || `${checkoutStart}:00`;
      defaultNotes = `Presensi otomatis sistem (Masuk Terlambat ${autoCheckInPts} Poin & Pulang Tuntas)`;
    }

    const existingCheckInIsReal = preserveCheckInSource && Boolean(existing?.check_in_time && !isAutoCheckInRecord(existing));
    const resolvedVerificationMethod: VerificationMethod =
      mode === 'CHECK_OUT' && existingCheckInIsReal
        ? (existing!.verification_method || 'QR_GPS')
        : 'SYSTEM_AUTO';
    const resolvedAttendanceSource: AttendanceSource =
      mode === 'CHECK_OUT' && existingCheckInIsReal
        ? (existing!.attendance_source || 'QR')
        : 'SYSTEM_AUTO';

    const autoRecord: AttendanceRecord = {
      id: existing?.id || `att_${dto.user_id}_${dto.date}`,
      user_id: dto.user_id,
      date: dto.date,
      status: finalStatus,
      check_in_time: finalCheckInTime,
      check_out_time: finalCheckOutTime,
      check_in_lat: existingCheckInIsReal ? (existing!.check_in_lat ?? (settings?.geofence_lat || -6.613144)) : (settings?.geofence_lat || -6.613144),
      check_in_lng: existingCheckInIsReal ? (existing!.check_in_lng ?? (settings?.geofence_lng || 106.684975)) : (settings?.geofence_lng || 106.684975),
      check_in_distance_meters: existingCheckInIsReal ? (existing!.check_in_distance_meters ?? 0) : 0,
      verification_method: resolvedVerificationMethod,
      attendance_source: resolvedAttendanceSource,
      is_offline: false,
      is_auto_attendance: !(mode === 'CHECK_OUT' && existingCheckInIsReal),
      notes: dto.notes || defaultNotes,
      points_awarded: (mode === 'CHECK_IN' || mode === 'BOTH') ? autoCheckInPts : autoCheckOutPts,
      created_at: existing?.created_at || new Date().toISOString(),
    };

    if (existingIdx >= 0) {
      allRecords[existingIdx] = autoRecord;
    } else {
      allRecords.push(autoRecord);
    }
    safeSetStorage(ALL_KEY, JSON.stringify(allRecords));

    const todayStr = getTodayDateInJakarta();
    if (dto.date === todayStr) {
      safeSetStorage(`smart_absensi_today_attendance_${dto.user_id}_${todayStr}`, JSON.stringify(autoRecord));
      safeSetStorage('smart_absensi_today_attendance', JSON.stringify(autoRecord));
    }

    // Record points
    if (mode === 'CHECK_IN' || mode === 'BOTH') {
      try {
        await this.recordTeacherPoint({
          user_id: dto.user_id,
          teacher_name: dto.teacher_name,
          date: dto.date,
          points: autoCheckInPts,
          activity_type: 'CHECK_IN_LATE',
          title: `Presensi Otomatis Sistem (Terlambat - ${autoCheckInPts} Poin)`,
          description: `Tercatat presensi otomatis sistem karena tidak melakukan absensi mandiri (${autoCheckInPts} Poin)`,
        });
      } catch (errPoint) {
        console.warn('Failed to record auto attendance check-in points:', errPoint);
      }
    }

    if (mode === 'CHECK_OUT' || mode === 'BOTH') {
      try {
        await this.recordTeacherPoint({
          user_id: dto.user_id,
          teacher_name: dto.teacher_name,
          date: dto.date,
          points: autoCheckOutPts,
          activity_type: 'CHECK_OUT',
          title: autoCheckOutPts > 0 ? 'Presensi Pulang Tuntas Bertugas' : 'Presensi Pulang Otomatis (0 Poin)',
          description: `Tercatat presensi pulang otomatis pada pukul ${finalCheckOutTime} WIB`,
        });
      } catch (errPoint) {
        console.warn('Failed to record check-out point for auto attendance:', errPoint);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('smart_absensi_scanned'));
      window.dispatchEvent(new Event('smart_absensi_records_updated'));
    }

    return autoRecord;
  }

  public async runServerAutoCheckout(date?: string, _token?: string): Promise<ServerAutoCheckoutSummary> {
    const targetDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : getTodayDateInJakarta();
    const settings = await this.getSettings();
    if (settings.auto_attendance_enabled === false) {
      return {
        ok: true,
        date: targetDate,
        skippedReason: 'DISABLED_BY_SETTINGS',
        processedCount: 0,
        skippedNoCheckInCount: 0,
        skippedAlreadyCheckedOutCount: 0,
        skippedLeaveCount: 0,
      };
    }

    const holidays = await this.getHolidays().catch(() => []);
    if (settings.auto_attendance_skip_holidays !== false) {
      const off = isDateOffDay(targetDate, settings, holidays);
      if (off.isOff) {
        return {
          ok: true,
          date: targetDate,
          skippedReason: off.reason || 'HOLIDAY',
          processedCount: 0,
          skippedNoCheckInCount: 0,
          skippedAlreadyCheckedOutCount: 0,
          skippedLeaveCount: 0,
        };
      }
    }

    const users = await this.getAllUsers(_token || 'MOCK_TOKEN');
    const leaves = settings.auto_attendance_skip_leaves !== false ? await this.getAllLeaves(_token || 'MOCK_TOKEN') : [];
    const ALL_KEY = 'smart_absensi_all_attendance_history';
    let allRecords: AttendanceRecord[] = [];
    try {
      const raw = safeGetStorage(ALL_KEY);
      if (raw) allRecords = JSON.parse(raw);
      if (!Array.isArray(allRecords)) allRecords = [];
    } catch {
      allRecords = [];
    }

    const updatedUserIds: string[] = [];
    let skippedNoCheckInCount = 0;
    let skippedAlreadyCheckedOutCount = 0;
    let skippedLeaveCount = 0;

    for (const u of users) {
      if (u.is_active === false) continue;
      if (settings.auto_attendance_skip_leaves !== false) {
        const hasLeave = leaves.some((l) => {
          const st = String(l.approval_status || l.status || 'PENDING').toUpperCase();
          return l.user_id === u.id && l.start_date <= targetDate && targetDate <= l.end_date && (st === 'APPROVED' || st === 'PENDING');
        });
        if (hasLeave) {
          skippedLeaveCount++;
          continue;
        }
      }

      const rec = allRecords.find((r) => r.user_id === u.id && r.date === targetDate);
      if (!rec || !rec.check_in_time) {
        skippedNoCheckInCount++;
        continue;
      }
      if (rec.check_out_time) {
        skippedAlreadyCheckedOutCount++;
        continue;
      }
      if (rec.status !== 'HADIR' && rec.status !== 'TERLAMBAT') {
        skippedLeaveCount++;
        continue;
      }

      await this.autoAttendTeacher({
        user_id: u.id,
        date: targetDate,
        teacher_name: u.full_name,
        mode: 'CHECK_OUT',
      }, _token);
      updatedUserIds.push(u.id);
    }

    const [y, m, d] = targetDate.split('-').map(Number);
    const isFri = new Date(Date.UTC(y, (m || 1) - 1, d || 1)).getUTCDay() === 5;
    const checkoutHhMm = resolveAutoCheckoutTimeHhMm(isFri, settings);

    return {
      ok: true,
      date: targetDate,
      checkoutTimeApplied: `${checkoutHhMm}:00`,
      processedCount: updatedUserIds.length,
      skippedNoCheckInCount,
      skippedAlreadyCheckedOutCount,
      skippedLeaveCount,
      updatedUserIds,
    };
  }

  public async resetAttendance(targetUserId: string, date: string, adminPasswordInput: string, _token: string): Promise<boolean> {
    await new Promise((r) => setTimeout(r, 200));

    // 1. Fetch system settings to verify Admin Reset Password
    const settings = await this.getSettings();
    if (!settings.admin_reset_password || settings.admin_reset_password.trim() === '') {
      throw new Error(
        'Password Reset Absensi belum diatur oleh Admin. Silakan buat/atur password reset terlebih dahulu di menu Pengaturan Sistem (Sandi Keamanan Reset Absensi Admin)!'
      );
    }

    if (!adminPasswordInput || adminPasswordInput.trim() !== settings.admin_reset_password.trim()) {
      throw new Error('Password Reset Absensi Admin Salah! Silakan periksa kembali password reset yang Anda masukkan.');
    }

    // Resolve all user aliases (id, nip, full_name, phone_number)
    const idSet = new Set<string>([targetUserId]);
    try {
      const users = await this.getAllUsers(_token || 'MOCK_TOKEN');
      const matched = users.find(
        (u) => u.id === targetUserId || u.nip === targetUserId || u.full_name === targetUserId
      );
      if (matched) {
        if (matched.id) idSet.add(matched.id);
        if (matched.nip) idSet.add(matched.nip);
        if (matched.full_name) idSet.add(matched.full_name);
        if (matched.phone_number) idSet.add(matched.phone_number);
      }
    } catch {}
    const idList = Array.from(idSet);

    // 2. Remove record from global history storage
    const ALL_KEY = 'smart_absensi_all_attendance_history';
    try {
      const savedAll = safeGetStorage(ALL_KEY);
      let allRecords: AttendanceRecord[] = savedAll ? JSON.parse(savedAll) : [];
      if (Array.isArray(allRecords)) {
        allRecords = allRecords.filter((r) => !(idList.includes(r.user_id) && r.date === date));
        safeSetStorage(ALL_KEY, JSON.stringify(allRecords));
      }
    } catch (e) {
      console.error('Failed to reset attendance from all history:', e);
    }

    // 3. Clean today attendance from both memoryStore and localStorage
    const todayStr = getTodayDateInJakarta();
    idList.forEach((id) => {
      safeRemoveStorage(`smart_absensi_today_attendance_${id}_${date}`);
      safeRemoveStorage(`smart_absensi_today_attendance_${id}_${todayStr}`);
    });

    const globalSaved = safeGetStorage('smart_absensi_today_attendance');
    if (globalSaved) {
      try {
        const parsed: AttendanceRecord = JSON.parse(globalSaved);
        if (idList.includes(parsed.user_id) && (parsed.date === date || parsed.date === todayStr)) {
          safeRemoveStorage('smart_absensi_today_attendance');
        }
      } catch {}
    }

    // 4. Remove any approved leave / koreksi for this user on this date
    try {
      const savedLeaves = safeGetStorage('smart_absensi_leaves');
      if (savedLeaves) {
        let leavesList: LeaveRequest[] = JSON.parse(savedLeaves);
        if (Array.isArray(leavesList)) {
          leavesList = leavesList.filter(
            (l) => !(idList.includes(l.user_id) && l.start_date <= date && date <= l.end_date)
          );
          safeSetStorage('smart_absensi_leaves', JSON.stringify(leavesList));
        }
      }
    } catch {}

    // 5. Trigger real-time UI refresh events
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('smart_absensi_scanned'));
      window.dispatchEvent(new Event('smart_absensi_records_updated'));
      window.dispatchEvent(new Event('smart_absensi_leaves_updated'));
    }

    return true;
  }

  public async updateAttendanceNote(userId: string, date: string, note: string, _token: string): Promise<boolean> {
    const ALL_KEY = 'smart_absensi_all_attendance_history';
    try {
      const savedAll = safeGetStorage(ALL_KEY);
      let allRecords: AttendanceRecord[] = savedAll ? JSON.parse(savedAll) : [];
      if (!Array.isArray(allRecords)) allRecords = [];

      const idx = allRecords.findIndex((r) => (r.user_id === userId || (Boolean(r.user_id) && r.user_id.includes(userId))) && r.date === date);
      if (idx >= 0) {
        allRecords[idx] = {
          ...allRecords[idx],
          notes: note,
        };
        safeSetStorage(ALL_KEY, JSON.stringify(allRecords));
      } else {
        const newRecord: AttendanceRecord = {
          id: `att_${userId}_${date}`,
          user_id: userId,
          date,
          check_in_time: '07:35:00',
          check_out_time: null,
          status: 'TERLAMBAT',
          verification_method: 'QR_GPS',
          attendance_source: 'QR',
          check_in_lat: -6.2,
          check_in_lng: 106.8,
          check_in_distance_meters: 15,
          is_offline: false,
          notes: note,
          created_at: new Date().toISOString(),
        };
        allRecords.push(newRecord);
        safeSetStorage(ALL_KEY, JSON.stringify(allRecords));
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('smart_absensi_records_updated'));
      }
      return true;
    } catch (e) {
      console.warn('Failed to update attendance note:', e);
      return false;
    }
  }

  public async getDailyAttendance(date: string, _token: string): Promise<AttendanceRecord[]> {
    const targetDate = date || getTodayDateInJakarta();
    const ALL_KEY = 'smart_absensi_all_attendance_history';
    try {
      const savedAll = safeGetStorage(ALL_KEY);
      if (savedAll) {
        const parsed = JSON.parse(savedAll);
        if (Array.isArray(parsed)) {
          return parsed.filter((r: AttendanceRecord) => r.date === targetDate);
        }
      }
    } catch (e) {
      console.error('Failed to parse daily attendance:', e);
    }
    return [];
  }

  public subscribeToAttendanceUpdates(
    _callback: (event: { table: string; eventType: string }) => void
  ): () => void {
    // MockProvider no-op unsubscribe
    return () => {};
  }

  public async submitLeave(dto: SubmitLeaveDTO): Promise<LeaveRequest> {
    const activeUser = useAuthStore.getState().user;
    if (!activeUser || !activeUser.id) {
      throw new Error('Sesi pengguna tidak valid. Silakan login ulang.');
    }

    const leaveRecord: LeaveRequest = {
      id: 'leave_mock_' + Date.now(),
      user_id: activeUser.id,
      leave_type: dto.leave_type,
      start_date: dto.start_date,
      end_date: dto.end_date,
      reason: dto.reason,
      attachment_url: dto.attachment_url || dto.attachment_base64 || null,
      duty_teacher_notes: dto.duty_teacher_notes || null,
      approval_status: 'PENDING',
      approval_deadline: new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString(),
      created_at: new Date().toISOString(),
    };

    const savedLeaves = safeGetStorage('smart_absensi_leaves') || '[]';
    try {
      const parsed = JSON.parse(savedLeaves);
      parsed.push(leaveRecord);
      safeSetStorage('smart_absensi_leaves', JSON.stringify(parsed));
    } catch {
      safeSetStorage('smart_absensi_leaves', JSON.stringify([leaveRecord]));
    }

    return leaveRecord;
  }

  private getInitialMockLeaves(): LeaveRequest[] {
    const saved = safeGetStorage('smart_absensi_leaves');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      } catch (e) {
        console.warn('Failed to parse saved leaves in MockProvider:', e);
      }
    }

    const defaultLeaves: LeaveRequest[] = [
      {
        id: 'leave_demo_01',
        user_id: 'usr_guru_01',
        leave_type: 'CUTI',
        start_date: new Date().toISOString().substring(0, 10),
        end_date: new Date().toISOString().substring(0, 10),
        reason: 'Permohonan Cuti Tahunan untuk Keperluan Keluarga',
        approval_status: 'PENDING',
        attachment_url: null,
        approval_deadline: new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString(),
        created_at: new Date().toISOString(),
      },
      {
        id: 'leave_demo_02',
        user_id: 'usr_guru_02',
        leave_type: 'SAKIT',
        start_date: new Date().toISOString().substring(0, 10),
        end_date: new Date().toISOString().substring(0, 10),
        reason: 'Pemeriksaan Kesehatan dan Rawat Jalan di Rumah Sakit',
        approval_status: 'PENDING',
        attachment_url: null,
        approval_deadline: new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString(),
        created_at: new Date().toISOString(),
      },
    ];

    safeSetStorage('smart_absensi_leaves', JSON.stringify(defaultLeaves));
    return defaultLeaves;
  }

  public async approveLeave(leaveId: string, decision: 'APPROVED' | 'REJECTED', notes: string, _token: string): Promise<boolean> {
    const leaves = this.getInitialMockLeaves();
    const activeUser = useAuthStore.getState().user;
    let targetIdx = leaves.findIndex((l) => l.id === leaveId);
    let targetLeave: LeaveRequest;

    if (targetIdx !== -1) {
      leaves[targetIdx] = {
        ...leaves[targetIdx],
        approval_status: decision,
        status: decision,
        approval_notes: notes,
        approved_by: activeUser?.full_name || 'Kepala Sekolah',
      };
      targetLeave = leaves[targetIdx];
    } else {
      // If leave record was not in mock storage yet, append updated synthetic record
      targetLeave = {
        id: leaveId,
        user_id: 'usr_guru',
        leave_type: 'IZIN',
        start_date: new Date().toISOString().substring(0, 10),
        end_date: new Date().toISOString().substring(0, 10),
        reason: 'Pengajuan Izin Presensi Guru',
        approval_status: decision,
        status: decision,
        approval_notes: notes,
        approved_by: activeUser?.full_name || 'Kepala Sekolah',
        attachment_url: null,
        approval_deadline: new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString(),
        created_at: new Date().toISOString(),
      };
      leaves.push(targetLeave);
    }

    safeSetStorage('smart_absensi_leaves', JSON.stringify(leaves));

    // Trigger Push Notification for Guru & Sync Attendance Record
    if (decision === 'APPROVED') {
      let leaveStatus: AttendanceStatus = 'IZIN';
      let checkInTime: string | null = null;
      let checkOutTime: string | null = null;

      if (targetLeave.leave_type === 'KOREKSI_ABSEN') {
        const reasonText = targetLeave.reason || '';
        if (reasonText.includes('menjadi HADIR') || reasonText.includes('Target Koreksi') || !reasonText.includes('menjadi ')) {
          leaveStatus = 'HADIR';
        } else if (reasonText.includes('menjadi SAKIT')) {
          leaveStatus = 'SAKIT';
        } else if (reasonText.includes('menjadi DINAS_LUAR')) {
          leaveStatus = 'DINAS_LUAR';
        } else if (reasonText.includes('menjadi ALFA')) {
          leaveStatus = 'ALFA';
        }

        // Try extracting check-in / check-out time from reason
        const inMatch = reasonText.match(/Masuk\s*\(([0-2]?[0-9]:[0-5][0-9])/i);
        if (inMatch) checkInTime = `${inMatch[1]}:00`;
        const outMatch = reasonText.match(/Pulang\s*\(([0-2]?[0-9]:[0-5][0-9])/i);
        if (outMatch) checkOutTime = `${outMatch[1]}:00`;

        if (leaveStatus === 'HADIR' && !checkInTime) {
          checkInTime = '07:00:00';
        }
      } else {
        leaveStatus =
          targetLeave.leave_type === 'SAKIT' ? 'SAKIT' : targetLeave.leave_type === 'DINAS_LUAR' ? 'DINAS_LUAR' : 'IZIN';
      }

      const startDate = new Date(targetLeave.start_date);
      const endDate = new Date(targetLeave.end_date);
      const curr = new Date(startDate);

      const ALL_KEY = 'smart_absensi_all_attendance_history';
      const todayStr = getTodayDateInJakarta();
      let allRecords: AttendanceRecord[] = [];
      try {
        const savedAll = safeGetStorage(ALL_KEY);
        if (savedAll) {
          allRecords = JSON.parse(savedAll);
          if (!Array.isArray(allRecords)) allRecords = [];
        }
      } catch {
        allRecords = [];
      }

      while (curr <= endDate) {
        const dateStr = curr.toISOString().substring(0, 10);
        const existingIdx = allRecords.findIndex((r) => r.user_id === targetLeave.user_id && r.date === dateStr);
        const existingRec = existingIdx !== -1 ? allRecords[existingIdx] : null;

        let resolvedCheckIn = checkInTime;
        let resolvedCheckOut = checkOutTime;
        if (targetLeave.leave_type === 'KOREKSI_ABSEN' && existingRec) {
          if (!resolvedCheckIn && existingRec.check_in_time && !isAutoCheckInRecord(existingRec)) {
            resolvedCheckIn = existingRec.check_in_time;
          }
          if (!resolvedCheckOut && existingRec.check_out_time && !isAutoCheckOutRecord(existingRec)) {
            resolvedCheckOut = existingRec.check_out_time;
          }
        }

        const newRec: AttendanceRecord = {
          id: existingRec ? existingRec.id : 'att_leave_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
          user_id: targetLeave.user_id,
          date: dateStr,
          check_in_time: resolvedCheckIn,
          check_out_time: resolvedCheckOut,
          status: leaveStatus,
          check_in_lat: null,
          check_in_lng: null,
          check_in_distance_meters: null,
          verification_method: 'MANUAL_OPERATOR',
          attendance_source: 'MANUAL',
          is_offline: false,
          is_auto_attendance: false,
          notes: targetLeave.leave_type === 'KOREKSI_ABSEN' ? `Koreksi Disetujui: ${notes || targetLeave.reason}` : `Izin Disetujui Kepsek: ${notes || targetLeave.reason}`,
          created_at: existingRec?.created_at || new Date().toISOString(),
        };

        if (existingIdx !== -1) {
          allRecords[existingIdx] = newRec;
        } else {
          allRecords.push(newRec);
        }

        // Bersihkan log poin otomatis (0 Poin / Auto Pulang) jika digantikan izin/sakit/cuti
        const currentSettingsForLeave = await this.getSettings().catch(() => null);
        if (
          (targetLeave.leave_type !== 'KOREKSI_ABSEN' || leaveStatus !== 'HADIR') &&
          currentSettingsForLeave?.auto_attendance_allow_override_leave !== false
        ) {
          try {
            const ptRaw = safeGetStorage('smart_absensi_teacher_point_history');
            if (ptRaw) {
              const ptList: TeacherPointLog[] = JSON.parse(ptRaw);
              if (Array.isArray(ptList)) {
                const updatedPts = ptList.map((pt) => {
                  if (
                    pt.user_id === targetLeave.user_id &&
                    pt.date === dateStr &&
                    pt.status !== 'VOIDED' &&
                    (pt.title?.includes('Otomatis Sistem') ||
                      pt.description?.includes('otomatis') ||
                      pt.description?.includes('Auto Pulang'))
                  ) {
                    return {
                      ...pt,
                      status: 'VOIDED' as const,
                      voided_at: new Date().toISOString(),
                      void_reason: `Digantikan oleh pengajuan ${targetLeave.leave_type} yang disetujui`,
                    };
                  }
                  return pt;
                });
                safeSetStorage('smart_absensi_teacher_point_history', JSON.stringify(updatedPts));
              }
            }
          } catch {}
        }

        NotificationService.dismissMissingAttendanceNotification(targetLeave.user_id, dateStr);

        const dayKey = `smart_absensi_daily_attendance_${dateStr}`;
        let dayRecords: AttendanceRecord[] = [];
        try {
          const savedDay = safeGetStorage(dayKey);
          if (savedDay) {
            dayRecords = JSON.parse(savedDay);
            if (!Array.isArray(dayRecords)) dayRecords = [];
          }
        } catch {
          dayRecords = [];
        }
        const dayIdx = dayRecords.findIndex((r) => r.user_id === targetLeave.user_id);
        if (dayIdx !== -1) {
          dayRecords[dayIdx] = newRec;
        } else {
          dayRecords.push(newRec);
        }
        safeSetStorage(dayKey, JSON.stringify(dayRecords));

        if (dateStr === todayStr) {
          safeSetStorage(`smart_absensi_today_attendance_${targetLeave.user_id}_${todayStr}`, JSON.stringify(newRec));
        }
        curr.setDate(curr.getDate() + 1);
      }

      safeSetStorage(ALL_KEY, JSON.stringify(allRecords));
      safeSetStorage('smart_absensi_daily_attendance', JSON.stringify(allRecords));
    }

    const notifKey = `smart_absensi_notifications_${targetLeave.user_id}`;
    const savedNotifs = safeGetStorage(notifKey);
    let notifs: AppNotification[] = [];
    if (savedNotifs) {
      try {
        notifs = JSON.parse(savedNotifs);
      } catch {
        notifs = [];
      }
    }
    const newNotif: AppNotification = {
      id: 'notif_leave_' + Date.now(),
      user_id: targetLeave.user_id,
      title: decision === 'APPROVED' ? '✅ Pengajuan Izin Disetujui' : '❌ Pengajuan Izin Ditolak',
      message: decision === 'APPROVED'
        ? `Pengajuan ${targetLeave.leave_type} Anda (${targetLeave.start_date}) telah DISETUJUI oleh Kepala Sekolah.`
        : `Pengajuan ${targetLeave.leave_type} Anda (${targetLeave.start_date}) DITOLAK oleh Kepala Sekolah.${notes ? ` Alasan: ${notes}` : ''}`,
      type: decision === 'APPROVED' ? 'SUCCESS' : 'WARNING',
      is_read: false,
      created_at: new Date().toISOString(),
    };
    notifs.unshift(newNotif);
    safeSetStorage(notifKey, JSON.stringify(notifs));

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smart_absensi_leave_updated'));
      window.dispatchEvent(new CustomEvent('smart_absensi_records_updated'));
      window.dispatchEvent(new CustomEvent('smart_absensi_notification_pushed'));
    }

    return true;
  }

  public async getPendingLeaves(_token: string): Promise<LeaveRequest[]> {
    const list = this.getInitialMockLeaves();
    return list
      .filter((l) => l.approval_status === 'PENDING' || l.approval_status === 'SUBMITTED' || l.approval_status === 'UNDER_REVIEW' || !l.approval_status)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  public async getAllLeaves(_token: string): Promise<LeaveRequest[]> {
    const list = this.getInitialMockLeaves();
    return list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  public async getUserLeaves(userId: string, _token: string): Promise<LeaveRequest[]> {
    const list = this.getInitialMockLeaves();
    return list
      .filter((l) => l.user_id === userId || !l.user_id)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  public async getLeaveAttachment(leaveId: string, _token?: string): Promise<string | null> {
    const list = this.getInitialMockLeaves();
    const match = list.find((l) => l.id === leaveId);
    return match?.attachment_url || null;
  }

  public async getNotificationReads(userId: string, _token?: string): Promise<Set<string>> {
    const effectiveUserId = userId || useAuthStore.getState().user?.id || 'usr_uuid_1001';
    const key = `smart_absensi_reads_${effectiveUserId}`;
    const saved = safeGetStorage(key);
    const readsSet = new Set<string>();
    if (saved) {
      try {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) {
          arr.forEach((id: string) => readsSet.add(id));
        }
      } catch (e) {
        console.error('Failed to parse reads:', e);
      }
    }
    const localReads = NotificationService.getReadNotificationIds(effectiveUserId);
    localReads.forEach((id) => readsSet.add(id));
    return readsSet;
  }

  public async getNotifications(
    userId: string,
    _token: string,
    userRole?: string,
    _forceRefresh?: boolean,
    _options?: { deltaOnly?: boolean }
  ): Promise<AppNotification[]> {
    const effectiveUserId = userId || useAuthStore.getState().user?.id || 'usr_uuid_1001';
    const key = `smart_absensi_notifications_${effectiveUserId}`;
    const saved = safeGetStorage(key);
    let items: AppNotification[] = [];

    if (saved) {
      try {
        items = JSON.parse(saved);
      } catch (e) {
        console.error('Failed to parse notifications:', e);
      }
    }

    if (!items || items.length === 0) {
      items = [
        {
          id: 'n1',
          user_id: effectiveUserId,
          title: '☀️ Selalu Absen Masuk Tepat Waktu',
          message: 'Batas toleransi absen masuk adalah sesuai jam operasional sekolah. Gunakan QR Code resmi di sekolah.',
          type: 'INFO',
          category: 'OPERATIONAL',
          is_read: false,
          created_at: new Date().toISOString(),
        },
        {
          id: 'n2',
          user_id: effectiveUserId,
          title: '🔒 Keamanan Perangkat (Device Binding)',
          message: 'Akun Anda terikat pada HP aktif. Pembatasan 1 akun 1 HP aktif.',
          type: 'SUCCESS',
          category: 'HISTORICAL',
          is_read: false,
          created_at: new Date().toISOString(),
        },
        {
          id: 'n3',
          user_id: effectiveUserId,
          title: '🔑 Pengingat PIN Kemanan',
          message: 'Apabila Anda masih menggunakan PIN default 123456, segera ubah PIN melalui tab Profil.',
          type: 'WARNING',
          category: 'ALERT',
          is_read: true,
          created_at: new Date().toISOString(),
        },
      ];
      safeSetStorage(key, JSON.stringify(items));
    }

    // Merge broadcast notifications (user_id is null / audience-based)
    const rawBroadcasts = safeGetStorage('smart_absensi_mock_broadcasts');
    if (rawBroadcasts) {
      try {
        const broadcasts: AppNotification[] = JSON.parse(rawBroadcasts);
        if (Array.isArray(broadcasts)) {
          broadcasts.forEach((b) => {
            if (!items.some((existing) => existing.id === b.id)) {
              items.unshift(b);
            }
          });
        }
      } catch {}
    }

    const readIds = await this.getNotificationReads(effectiveUserId);
    const now = Date.now();

    // Resolve user metadata for SMP/SMA/Wali Kelas targeting in mock/offline mode
    const allUsers = await this.getAllUsers(_token || 'MOCK_TOKEN').catch(() => []);
    const activeAuthUser = useAuthStore.getState().user;
    const matchedProfile =
      allUsers.find((u) => u.id === effectiveUserId) ||
      (activeAuthUser?.id === effectiveUserId ? activeAuthUser : null);

    let isHomeroomTeacher = false;
    let homeroomClass: string | null = null;
    try {
      const rawHomerooms =
        safeGetStorage('smart_absensi_homeroom_assignments') ||
        safeGetStorage('smart_absensi_mock_homeroom_assignments');
      if (rawHomerooms) {
        const parsedHomerooms = JSON.parse(rawHomerooms);
        if (Array.isArray(parsedHomerooms)) {
          const match = parsedHomerooms.find(
            (h: any) => h?.teacher_id === effectiveUserId && h?.is_active !== false
          );
          if (match) {
            isHomeroomTeacher = true;
            homeroomClass = match.class_name || null;
          }
        }
      }
    } catch {}

    if (!isHomeroomTeacher && matchedProfile?.position && /wali\s+kelas/i.test(matchedProfile.position)) {
      isHomeroomTeacher = true;
      homeroomClass = matchedProfile.position;
    }

    const audCtx = {
      userId: effectiveUserId,
      userRole: userRole || matchedProfile?.role,
      teachingAssignment: matchedProfile?.teaching_assignment ?? null,
      position: matchedProfile?.position ?? null,
      isHomeroomTeacher,
      homeroomClass,
    };

    return items
      .filter((n) => {
        if (n.expires_at && new Date(n.expires_at).getTime() < now) return false;
        if (n.audience_role && n.audience_role !== 'ALL' && !userRole && !matchedProfile?.role) {
          return false;
        }
        return matchesNotificationAudience(audCtx, n);
      })
      .map((n) => ({
        ...n,
        action_url: sanitizeNotificationActionUrl(n.action_url, '/'),
        is_read: readIds.has(n.id) || Boolean(n.is_read && n.user_id === effectiveUserId),
        sync_state: 'SYNCED',
      }));
  }

  public setMockNotifications(userId: string, items: AppNotification[]): void {
    const key = `smart_absensi_notifications_${userId}`;
    safeSetStorage(key, JSON.stringify(items));
  }

  public async markNotificationAsRead(
    dtoOrId: MarkNotificationDTO | string,
    _token?: string
  ): Promise<MarkReadResult | boolean> {
    const isLegacyCall = typeof dtoOrId === 'string';
    let notificationId = '';
    let effectiveUserId = '';

    if (typeof dtoOrId === 'string') {
      notificationId = dtoOrId;
      effectiveUserId = useAuthStore.getState().user?.id || 'usr_uuid_1001';
    } else if (dtoOrId && typeof dtoOrId === 'object') {
      notificationId = dtoOrId.notification_id || dtoOrId.notificationId || '';
      effectiveUserId = dtoOrId.user_id || dtoOrId.userId || '';
    }

    if (!effectiveUserId) {
      effectiveUserId = useAuthStore.getState().user?.id || 'usr_uuid_1001';
    }

    if (!notificationId) {
      return isLegacyCall ? false : { success: false, synced: false, error: 'Notification ID required' };
    }

    NotificationService.markIdAsRead(effectiveUserId, notificationId);

    const readsKey = `smart_absensi_reads_${effectiveUserId}`;
    const reads = await this.getNotificationReads(effectiveUserId);
    reads.add(notificationId);
    safeSetStorage(readsKey, JSON.stringify(Array.from(reads)));

    return isLegacyCall ? true : { success: true, synced: true };
  }

  public async markNotificationsAsRead(
    dtoOrIds: MarkBatchNotificationsDTO | string | string[],
    idsOrToken?: string[] | string,
    _token?: string
  ): Promise<MarkReadResult | boolean> {
    const isLegacyCall = Array.isArray(dtoOrIds) || typeof dtoOrIds === 'string';
    let effectiveUserId: string = '';
    let notificationIds: string[] = [];

    if (typeof dtoOrIds === 'string') {
      effectiveUserId = dtoOrIds || useAuthStore.getState().user?.id || 'usr_uuid_1001';
      notificationIds = Array.isArray(idsOrToken) ? idsOrToken : [];
    } else if (Array.isArray(dtoOrIds)) {
      notificationIds = dtoOrIds;
      if (
        typeof idsOrToken === 'string' &&
        !idsOrToken.startsWith('mock-jwt-') &&
        !idsOrToken.startsWith('MOCK_') &&
        idsOrToken
      ) {
        effectiveUserId = idsOrToken;
      } else {
        effectiveUserId = useAuthStore.getState().user?.id || 'usr_uuid_1001';
      }
    } else if (dtoOrIds && typeof dtoOrIds === 'object') {
      effectiveUserId = dtoOrIds.user_id || dtoOrIds.userId || '';
      notificationIds = dtoOrIds.notification_ids || dtoOrIds.notificationIds || [];
    }

    if (!effectiveUserId) {
      effectiveUserId = useAuthStore.getState().user?.id || 'usr_uuid_1001';
    }

    if (notificationIds.length === 0) {
      return isLegacyCall ? true : { success: true, synced: true };
    }

    NotificationService.markAllIdsAsRead(effectiveUserId, notificationIds);

    const readsKey = `smart_absensi_reads_${effectiveUserId}`;
    const reads = await this.getNotificationReads(effectiveUserId);
    notificationIds.forEach((id) => reads.add(id));
    safeSetStorage(readsKey, JSON.stringify(Array.from(reads)));

    return isLegacyCall ? true : { success: true, synced: true };
  }

  public subscribeToNotificationUpdates(
    _userId: string,
    _callback: (event: { table: string; eventType: string; payload?: any }) => void
  ): () => void {
    return () => {};
  }

  public async createBroadcastNotification(
    dto: BroadcastAnnouncementDTO,
    _token?: string
  ): Promise<BroadcastResult> {
    const newId = `mock_notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const cleanTitle = sanitizeNotificationText(dto.title, 80);
    const cleanMessage = sanitizeNotificationText(dto.message, 350);
    const cleanActionUrl = sanitizeNotificationActionUrl(dto.action_url, '/');
    const saved = safeGetStorage('smart_absensi_mock_broadcasts') || '[]';

    let existingList: AppNotification[] = [];
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) existingList = parsed;
    } catch {}

    if (dto.client_request_id) {
      const dup = existingList.find((item) => item.dedupe_key === dto.client_request_id);
      if (dup) {
        return {
          success: true,
          notificationId: dup.id,
          pushSent: true,
          pushCount: 0,
        };
      }
    }

    const notif: AppNotification = {
      id: newId,
      user_id: dto.recipient_user_id || null,
      recipient_user_id: dto.recipient_user_id || null,
      audience_role: dto.recipient_user_id ? undefined : (dto.audience_role || 'GURU'),
      target_user_name: dto.target_user_name || null,
      type: 'ANNOUNCEMENT',
      severity: dto.severity || 'INFO',
      title: cleanTitle,
      message: cleanMessage,
      action_url: cleanActionUrl,
      dedupe_key: dto.client_request_id,
      created_by: dto.created_by || null,
      is_read: false,
      created_at: new Date().toISOString(),
    };

    try {
      existingList.unshift(notif);
      safeSetStorage('smart_absensi_mock_broadcasts', JSON.stringify(existingList.slice(0, 50)));
    } catch {}

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smart_absensi_notifications_updated'));
    }

    return {
      success: true,
      notificationId: newId,
      pushSent: true,
      pushCount: 15,
    };
  }

  public async createActivityNotification(
    dto: {
      activity_kind: 'CHECK_IN' | 'CHECK_OUT' | 'LEAVE_SUBMITTED' | 'CORRECTION_SUBMITTED';
      time_str?: string;
      status_label?: string;
      leave_type?: string;
      start_date?: string;
      end_date?: string;
      reason?: string;
      duty_teacher_notes?: string;
      client_request_id?: string;
    },
    _token?: string
  ): Promise<BroadcastResult> {
    const activeUser = useAuthStore.getState().user;
    const actorName = activeUser?.full_name || 'Guru';
    const actorRole = activeUser?.role || 'GURU';
    const newId = `mock_act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const saved = safeGetStorage('smart_absensi_mock_broadcasts') || '[]';

    let existingList: AppNotification[] = [];
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) existingList = parsed;
    } catch {}

    if (dto.client_request_id) {
      const dup = existingList.find((item) => item.dedupe_key === dto.client_request_id);
      if (dup) {
        return {
          success: true,
          notificationId: dup.id,
          pushSent: true,
          pushCount: 0,
        };
      }
    }

    const isLeave = dto.activity_kind === 'LEAVE_SUBMITTED' || dto.activity_kind === 'CORRECTION_SUBMITTED';
    const title =
      dto.activity_kind === 'CHECK_IN'
        ? `Presensi Masuk: ${actorName}`
        : dto.activity_kind === 'CHECK_OUT'
        ? `Presensi Pulang: ${actorName}`
        : dto.activity_kind === 'CORRECTION_SUBMITTED'
        ? `Koreksi Presensi: ${actorName}`
        : `${dto.leave_type || 'Izin'} Guru: ${actorName}`;

    const message =
      dto.activity_kind === 'CHECK_IN'
        ? `${actorName} (${actorRole}) telah absen masuk${dto.time_str ? ` pukul ${dto.time_str}` : ''}.`
        : dto.activity_kind === 'CHECK_OUT'
        ? `${actorName} (${actorRole}) telah absen pulang${dto.time_str ? ` pukul ${dto.time_str}` : ''}.`
        : `${actorName} mengajukan ${dto.leave_type || 'Izin'}${dto.start_date ? ` (${dto.start_date})` : ''}${dto.reason ? ` — "${dto.reason}"` : ''}`;

    const notif: AppNotification = {
      id: newId,
      user_id: null,
      recipient_user_id: null,
      audience_role: 'ALL',
      type: isLeave ? 'WARNING' : dto.activity_kind === 'CHECK_IN' ? 'SUCCESS' : 'INFO',
      severity: isLeave ? 'WARNING' : dto.activity_kind === 'CHECK_IN' ? 'SUCCESS' : 'INFO',
      title: sanitizeNotificationText(title, 80),
      message: sanitizeNotificationText(message, 350),
      action_url: '/?tab=NOTIFIKASI',
      dedupe_key: dto.client_request_id,
      created_by: activeUser?.id || null,
      is_read: false,
      created_at: new Date().toISOString(),
    };

    try {
      existingList.unshift(notif);
      safeSetStorage('smart_absensi_mock_broadcasts', JSON.stringify(existingList.slice(0, 50)));
    } catch {}

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smart_absensi_notifications_updated'));
    }

    return {
      success: true,
      notificationId: newId,
      pushSent: true,
      pushCount: 15,
    };
  }

  public async getBroadcastAnnouncements(
    _token?: string,
    limit = 20
  ): Promise<AppNotification[]> {
    const saved = safeGetStorage('smart_absensi_mock_broadcasts');
    if (!saved) return [];
    try {
      const list = JSON.parse(saved);
      return Array.isArray(list) ? list.slice(0, limit) : [];
    } catch {
      return [];
    }
  }

  public async deleteBroadcastAnnouncement(
    notificationId: string,
    _token?: string
  ): Promise<boolean> {
    if (!notificationId) return false;
    const saved = safeGetStorage('smart_absensi_mock_broadcasts');
    if (saved) {
      try {
        const list: AppNotification[] = JSON.parse(saved);
        const filtered = Array.isArray(list) ? list.filter((item) => item.id !== notificationId) : [];
        safeSetStorage('smart_absensi_mock_broadcasts', JSON.stringify(filtered));
      } catch {
        return false;
      }
    }
    NotificationService.removeNotificationFromCache(notificationId);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smart_absensi_notifications_updated'));
    }
    return true;
  }

  public async getNotificationPreferences(userId: string, _token?: string, _forceRefresh?: boolean): Promise<NotificationPreferences | null> {
    const effectiveUserId = userId || useAuthStore.getState().user?.id || 'usr_uuid_1001';
    const key = `smart_absensi_notif_prefs_${effectiveUserId}`;
    const saved = safeGetStorage(key);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          user_id: effectiveUserId,
          push_enabled: parsed.push_enabled ?? true,
          attendance_enabled: parsed.attendance_enabled ?? parsed.attendance_alerts ?? true,
          leave_enabled: parsed.leave_enabled ?? parsed.leave_alerts ?? true,
          schedule_enabled: parsed.schedule_enabled ?? parsed.event_alerts ?? true,
          announcement_enabled: parsed.announcement_enabled ?? true,
          critical_enabled: parsed.critical_enabled ?? true,
          voice_enabled: parsed.voice_enabled ?? true,
          sound_enabled: parsed.sound_enabled ?? true,
          attendance_sound_enabled: parsed.attendance_sound_enabled ?? true,
          chime_enabled: parsed.chime_enabled ?? true,
          auto_greeting_enabled: parsed.auto_greeting_enabled ?? false,
          quiet_hours_enabled: parsed.quiet_hours_enabled ?? false,
          quiet_hours_start: parsed.quiet_hours_start ?? '21:00',
          quiet_hours_end: parsed.quiet_hours_end ?? '05:00',
          attendance_alerts: parsed.attendance_alerts ?? parsed.attendance_enabled ?? true,
          leave_alerts: parsed.leave_alerts ?? parsed.leave_enabled ?? true,
          event_alerts: parsed.event_alerts ?? parsed.schedule_enabled ?? true,
          ...parsed,
        };
      } catch (e) {
        console.error('Failed to parse notification preferences:', e);
      }
    }
    return {
      user_id: effectiveUserId,
      push_enabled: true,
      attendance_enabled: true,
      leave_enabled: true,
      schedule_enabled: true,
      announcement_enabled: true,
      critical_enabled: true,
      voice_enabled: true,
      sound_enabled: true,
      attendance_sound_enabled: true,
      chime_enabled: true,
      auto_greeting_enabled: false,
      quiet_hours_enabled: false,
      quiet_hours_start: '21:00',
      quiet_hours_end: '05:00',
      attendance_alerts: true,
      leave_alerts: true,
      event_alerts: true,
      updated_at: new Date().toISOString(),
    };
  }

  public async saveNotificationPreferences(
    userIdOrPrefs: string | Partial<NotificationPreferences>,
    prefsOrToken?: Partial<NotificationPreferences> | string,
    _token?: string
  ): Promise<NotificationPreferences> {
    const prefs: Partial<NotificationPreferences> =
      typeof userIdOrPrefs === 'string'
        ? ((prefsOrToken as Partial<NotificationPreferences>) || {})
        : userIdOrPrefs;
    const userId = prefs?.user_id || (typeof userIdOrPrefs === 'string' ? userIdOrPrefs : 'unknown');
    const key = `smart_absensi_notif_prefs_${userId}`;

    let existing: Partial<NotificationPreferences> = {};
    try {
      const rawExisting = safeGetStorage(key);
      if (rawExisting) existing = JSON.parse(rawExisting);
    } catch {}

    const merged = { ...existing, ...prefs };
    const resolvedAttendance = merged.attendance_enabled ?? merged.attendance_alerts ?? true;
    const resolvedLeave = merged.leave_enabled ?? merged.leave_alerts ?? true;
    const resolvedSchedule = merged.schedule_enabled ?? merged.event_alerts ?? true;
    const resolvedQuietStart =
      merged.quiet_hours_enabled === false ? null : merged.quiet_hours_start ?? '21:00';
    const resolvedQuietEnd =
      merged.quiet_hours_enabled === false ? null : merged.quiet_hours_end ?? '05:00';

    const toSave: NotificationPreferences = {
      ...merged,
      user_id: userId,
      push_enabled: merged.push_enabled ?? true,
      attendance_enabled: resolvedAttendance,
      leave_enabled: resolvedLeave,
      schedule_enabled: resolvedSchedule,
      announcement_enabled: merged.announcement_enabled ?? true,
      critical_enabled: merged.critical_enabled ?? true,
      voice_enabled: merged.voice_enabled ?? true,
      sound_enabled: merged.sound_enabled ?? true,
      attendance_sound_enabled: merged.attendance_sound_enabled ?? true,
      chime_enabled: merged.chime_enabled ?? true,
      auto_greeting_enabled: merged.auto_greeting_enabled ?? false,
      quiet_hours_enabled: Boolean(resolvedQuietStart && resolvedQuietEnd),
      quiet_hours_start: resolvedQuietStart,
      quiet_hours_end: resolvedQuietEnd,
      attendance_alerts: resolvedAttendance,
      leave_alerts: resolvedLeave,
      event_alerts: resolvedSchedule,
      voice_config: merged.voice_config ?? null,
      updated_at: new Date().toISOString(),
    };
    safeSetStorage(key, JSON.stringify(toSave));
    return toSave;
  }

  public async getSettings(_forceRefresh?: boolean): Promise<SystemSettings> {
    const defaults: SystemSettings = {
      app_name: 'Smart Absensi Guru',
      institution_name: 'SMP Terpadu Al-Ittihadiyah & SMA Terpadu As Salaam',
      work_checkin_start: CONSTANTS.DEFAULTS.WORK_CHECKIN_START,
      work_checkin_end: CONSTANTS.DEFAULTS.WORK_CHECKIN_END,
      work_checkout_start: CONSTANTS.DEFAULTS.WORK_CHECKOUT_START,
      friday_checkout_start: CONSTANTS.DEFAULTS.FRIDAY_CHECKOUT_START,
      saturday_is_holiday: true,
      sunday_is_holiday: true,
      geofence_lat: CONSTANTS.DEFAULTS.GEOFENCE_LAT,
      geofence_lng: CONSTANTS.DEFAULTS.GEOFENCE_LNG,
      geofence_radius: CONSTANTS.DEFAULTS.GEOFENCE_RADIUS_METERS,
      reminder_checkin_time: CONSTANTS.DEFAULTS.REMINDER_CHECKIN_TIME,
      reminder_checkin_enabled: CONSTANTS.DEFAULTS.REMINDER_CHECKIN_ENABLED,
      reminder_checkout_time: CONSTANTS.DEFAULTS.REMINDER_CHECKOUT_TIME,
      reminder_friday_checkout_time: CONSTANTS.DEFAULTS.REMINDER_FRIDAY_CHECKOUT_TIME,
      reminder_checkout_enabled: CONSTANTS.DEFAULTS.REMINDER_CHECKOUT_ENABLED,
      reminder_early_checkout_enabled: CONSTANTS.DEFAULTS.REMINDER_EARLY_CHECKOUT_ENABLED,
      auto_attendance_enabled: CONSTANTS.DEFAULTS.AUTO_ATTENDANCE_ENABLED,
      auto_checkout_enabled: CONSTANTS.DEFAULTS.AUTO_CHECKOUT_ENABLED,
      auto_checkin_mode: CONSTANTS.DEFAULTS.AUTO_CHECKIN_MODE,
      auto_checkout_time_mode: CONSTANTS.DEFAULTS.AUTO_CHECKOUT_TIME_MODE,
      auto_checkout_custom_time: CONSTANTS.DEFAULTS.AUTO_CHECKOUT_CUSTOM_TIME,
      auto_checkout_custom_friday_time: CONSTANTS.DEFAULTS.AUTO_CHECKOUT_CUSTOM_FRIDAY_TIME,
      auto_checkout_trigger_time: CONSTANTS.DEFAULTS.AUTO_CHECKOUT_TRIGGER_TIME,
      auto_checkin_time_min: CONSTANTS.DEFAULTS.AUTO_CHECKIN_TIME_MIN,
      auto_checkin_time_max: CONSTANTS.DEFAULTS.AUTO_CHECKIN_TIME_MAX,
      auto_checkin_points: CONSTANTS.DEFAULTS.AUTO_CHECKIN_POINTS,
      auto_checkout_points: CONSTANTS.DEFAULTS.AUTO_CHECKOUT_POINTS,
      auto_attendance_skip_holidays: CONSTANTS.DEFAULTS.AUTO_ATTENDANCE_SKIP_HOLIDAYS,
      auto_attendance_skip_leaves: CONSTANTS.DEFAULTS.AUTO_ATTENDANCE_SKIP_LEAVES,
      auto_attendance_allow_override_scan: CONSTANTS.DEFAULTS.AUTO_ATTENDANCE_ALLOW_OVERRIDE_SCAN,
      auto_attendance_allow_override_leave: CONSTANTS.DEFAULTS.AUTO_ATTENDANCE_ALLOW_OVERRIDE_LEAVE,
      auto_checkout_preserve_checkin_source: CONSTANTS.DEFAULTS.AUTO_CHECKOUT_PRESERVE_CHECKIN_SOURCE,
    };

    const saved = safeGetStorage('smart_absensi_system_settings');
    if (saved) {
      try {
        return { ...defaults, ...JSON.parse(saved) };
      } catch (e) {
        console.error('Failed to parse saved settings:', e);
      }
    }
    return defaults;
  }

  public async updateSettings(settings: SystemSettings, _token: string): Promise<boolean> {
    safeSetStorage('smart_absensi_system_settings', JSON.stringify(settings));
    return true;
  }

  public async getAllUsers(_token: string): Promise<UserProfile[]> {
    const enrichUsers = (users: UserProfile[]): UserProfile[] => {
      return users.map((u) => {
        let teaching = u.teaching_assignment;
        if (!teaching && u.position) {
          const posMatch = u.position.match(/guru\s+(?:mapel\s+|mata\s+pelajaran\s+|bidang\s+studi\s+)?(.+)/i);
          if (posMatch && posMatch[1]) {
            const candidate = posMatch[1].trim();
            if (!/^(utama|pendidik|honorer|tetap|piket|wali\s+kelas|kelas)/i.test(candidate)) {
              teaching = candidate;
            }
          }
        }
        if (!teaching && u.full_name) {
          const lower = u.full_name.toLowerCase();
          if (lower.includes('widianingsih') || lower.includes('widia')) {
            teaching = 'IPA – Ilmu Pengetahuan Alam';
          } else if (lower.includes('ridho') || lower.includes('farizi')) {
            teaching = 'Akhlak lil Banin';
          }
        }
        return {
          ...u,
          teaching_assignment: teaching,
        };
      });
    };

    const saved = safeGetStorage('smart_absensi_teachers');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return enrichUsers(parsed);
      } catch (e) {
        console.warn('Failed to parse cached teachers:', e);
      }
    }
    const defaultUsers: UserProfile[] = [
      {
        id: 'usr_admin_1001',
        nip: null,
        full_name: 'Rina Fitriani, S.Kom.',
        phone_number: '0895351251395',
        role: 'ADMIN',
        position: 'Admin Website & IT Sekolah',
        avatar_url: null,
        is_active: true,
        created_at: new Date().toISOString(),
      },
      {
        id: 'usr_kepsek_1001',
        nip: null,
        full_name: 'Drs. H. M. Yusuf, M.Pd.',
        phone_number: '081234567891',
        role: 'KEPSEK',
        position: 'Kepala Sekolah Utama',
        avatar_url: null,
        is_active: true,
        created_at: new Date().toISOString(),
      },
      {
        id: 'usr_guru_1001',
        nip: null,
        full_name: 'Guru Pengajar, S.Pd',
        phone_number: '081234567890',
        role: 'GURU',
        position: 'Guru Utama / Pendidik',
        avatar_url: null,
        is_active: true,
        created_at: new Date().toISOString(),
      },
    ];
    const enriched = enrichUsers(defaultUsers);
    safeSetStorage('smart_absensi_teachers', JSON.stringify(enriched));
    return enriched;
  }

  public async createUser(user: Partial<UserProfile>, _token: string): Promise<UserProfile> {
    let teachingAssignment = user.teaching_assignment || undefined;
    if (!teachingAssignment && user.position) {
      const posMatch = user.position.match(/guru\s+(?:mapel\s+|mata\s+pelajaran\s+|bidang\s+studi\s+)?(.+)/i);
      if (posMatch && posMatch[1]) {
        const candidate = posMatch[1].trim();
        if (!/^(utama|pendidik|honorer|tetap|piket|wali\s+kelas|kelas)/i.test(candidate)) {
          teachingAssignment = candidate;
        }
      }
    }
    if (!teachingAssignment && user.full_name) {
      const lower = user.full_name.toLowerCase();
      if (lower.includes('widianingsih') || lower.includes('widia')) {
        teachingAssignment = 'IPA – Ilmu Pengetahuan Alam';
      } else if (lower.includes('ridho') || lower.includes('farizi')) {
        teachingAssignment = 'Akhlak lil Banin';
      }
    }

    const newUser: UserProfile = {
      id: user.id || `usr_mock_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      nip: user.nip ? user.nip.trim() : null,
      full_name: user.full_name || '',
      phone_number: user.phone_number || '',
      role: user.role || 'GURU',
      position: user.position || '',
      avatar_url: user.avatar_url || null,
      is_active: user.is_active !== undefined ? user.is_active : true,
      teaching_assignment: teachingAssignment,
      created_at: new Date().toISOString(),
    };
    const allUsers = await this.getAllUsers(_token);
    const updated = [...allUsers.filter((u) => u.id !== newUser.id), newUser];
    safeSetStorage('smart_absensi_teachers', JSON.stringify(updated));
    return newUser;
  }

  public async updateUser(userId: string, updates: Partial<UserProfile>, _token: string): Promise<boolean> {
    const allUsers = await this.getAllUsers(_token);
    const updated = allUsers.map((u) => (u.id === userId || (u.nip && u.nip === userId) ? { ...u, ...updates } : u));
    safeSetStorage('smart_absensi_teachers', JSON.stringify(updated));

    const activeUser = useAuthStore.getState().user;
    if (activeUser && (activeUser.id === userId || (activeUser.nip && activeUser.nip === userId))) {
      useAuthStore.getState().updateUserProfile(updates);
    }
    return true;
  }

  public async uploadAvatar(userId: string, file: File): Promise<string> {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = (err) => reject(err);
      reader.readAsDataURL(file);
    });

    await this.updateUser(userId, { avatar_url: dataUrl }, '');
    return dataUrl;
  }

  public async deleteUser(_userId: string, _token: string): Promise<boolean> {
    return true;
  }

  public async toggleUserStatus(_userId: string, _token: string): Promise<boolean> {
    return true;
  }

  // Academic Calendar & Holidays API Implementation
  public async getHolidays(_token?: string, _forceRefresh?: boolean): Promise<HolidayRecord[]> {
    const paydays2026 = generatePaydayEventsForYear(2026);

    const saved = safeGetStorage('smart_absensi_holidays');
    if (saved) {
      try {
        const parsed: HolidayRecord[] = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Pastikan 12 Hari Gajian bulanan (setiap tanggal 10) tersinkronisasi
          const missingPaydays = paydays2026.filter(
            (p) => !parsed.some((item) => item.date === p.date && item.name.toLowerCase().includes('gajian'))
          );
          if (missingPaydays.length > 0) {
            const merged = [...parsed, ...missingPaydays].sort((a, b) => a.date.localeCompare(b.date));
            safeSetStorage('smart_absensi_holidays', JSON.stringify(merged));
            return merged;
          }
          return parsed;
        }
      } catch (e) {
        console.error('Failed to parse saved holidays:', e);
      }
    }

    const baseHolidays: HolidayRecord[] = [
      { id: 'hol_1001', date: '2026-01-01', name: 'Tahun Baru 2026 Masehi', type: 'NATIONAL_HOLIDAY', category_type: 'HOLIDAY', is_holiday: true, description: 'Libur Nasional', created_at: new Date().toISOString() },
      { id: 'hol_1002', date: '2026-01-05', name: 'Rapat Dinas Awal Semester Genap', type: 'RAPAT', category_type: 'SCHEDULE', is_holiday: false, description: 'Rapat koordinasi guru dan wali kelas di aula utama (Tetap Presensi)', created_at: new Date().toISOString() },
      { id: 'hol_1003', date: '2026-01-16', name: 'Isra Mikraj Nabi Muhammad SAW', type: 'NATIONAL_HOLIDAY', category_type: 'HOLIDAY', is_holiday: true, description: 'Libur Keagamaan', created_at: new Date().toISOString() },
      { id: 'hol_1004', date: '2026-02-17', name: 'Tahun Baru Imlek 2577 Kongzili', type: 'NATIONAL_HOLIDAY', category_type: 'HOLIDAY', is_holiday: true, description: 'Libur Keagamaan', created_at: new Date().toISOString() },
      { id: 'hol_1005', date: '2026-03-09', name: 'Pekan Penilaian Tengah Semester (PTS)', type: 'UJIAN', category_type: 'SCHEDULE', is_holiday: false, description: 'Pelaksanaan ujian tertulis & CBT untuk siswa seluruh kelas', created_at: new Date().toISOString() },
      { id: 'hol_1006', date: '2026-03-19', name: 'Hari Raya Nyepi (Saka 1948)', type: 'NATIONAL_HOLIDAY', category_type: 'HOLIDAY', is_holiday: true, description: 'Libur Keagamaan', created_at: new Date().toISOString() },
      { id: 'hol_1007', date: '2026-03-20', name: 'Hari Raya Idul Fitri 1447 H (Hari 1)', type: 'NATIONAL_HOLIDAY', category_type: 'HOLIDAY', is_holiday: true, description: 'Libur Keagamaan', created_at: new Date().toISOString() },
      { id: 'hol_1008', date: '2026-03-21', name: 'Hari Raya Idul Fitri 1447 H (Hari 2)', type: 'NATIONAL_HOLIDAY', category_type: 'HOLIDAY', is_holiday: true, description: 'Libur Keagamaan', created_at: new Date().toISOString() },
      { id: 'hol_1009', date: '2026-03-22', name: 'Cuti Bersama Idul Fitri 1447 H', type: 'CUTI_BERSAMA', category_type: 'HOLIDAY', is_holiday: true, description: 'Cuti Bersama Pemerintah', created_at: new Date().toISOString() },
      { id: 'hol_1010', date: '2026-03-23', name: 'Cuti Bersama Idul Fitri 1447 H', type: 'CUTI_BERSAMA', category_type: 'HOLIDAY', is_holiday: true, description: 'Cuti Bersama Pemerintah', created_at: new Date().toISOString() },
      { id: 'hol_1011', date: '2026-04-03', name: 'Wafat Yesus Kristus', type: 'NATIONAL_HOLIDAY', category_type: 'HOLIDAY', is_holiday: true, description: 'Libur Keagamaan', created_at: new Date().toISOString() },
      { id: 'hol_1012', date: '2026-05-01', name: 'Hari Buruh Internasional', type: 'NATIONAL_HOLIDAY', category_type: 'HOLIDAY', is_holiday: true, description: 'Libur Nasional', created_at: new Date().toISOString() },
      { id: 'hol_1013', date: '2026-05-14', name: 'Kenaikan Yesus Kristus', type: 'NATIONAL_HOLIDAY', category_type: 'HOLIDAY', is_holiday: true, description: 'Libur Keagamaan', created_at: new Date().toISOString() },
      { id: 'hol_1014', date: '2026-05-27', name: 'Hari Raya Waisak 2570 BE', type: 'NATIONAL_HOLIDAY', category_type: 'HOLIDAY', is_holiday: true, description: 'Libur Keagamaan', created_at: new Date().toISOString() },
      { id: 'hol_1015', date: '2026-06-01', name: 'Hari Lahir Pancasila', type: 'NATIONAL_HOLIDAY', category_type: 'HOLIDAY', is_holiday: true, description: 'Libur Nasional', created_at: new Date().toISOString() },
      { id: 'hol_1016', date: '2026-06-08', name: 'Penilaian Akhir Tahun (PAT) Genap', type: 'UJIAN', category_type: 'SCHEDULE', is_holiday: false, description: 'Pekan ujian semester genap tahun ajaran 2025/2026', created_at: new Date().toISOString() },
      { id: 'hol_1017', date: '2026-06-15', name: 'Rapat Pleno Kenaikan Kelas & Kelulusan', type: 'RAPAT', category_type: 'SCHEDULE', is_holiday: false, description: 'Rapat dewan guru penentuan kelulusan dan kenaikan kelas', created_at: new Date().toISOString() },
      { id: 'hol_1018', date: '2026-06-22', name: 'Libur Kenaikan Kelas (Semester Genap)', type: 'SCHOOL_HOLIDAY', category_type: 'HOLIDAY', is_holiday: true, description: 'Libur Sekolah Terpadu', created_at: new Date().toISOString() },
      { id: 'hol_1019', date: '2026-06-23', name: 'Libur Kenaikan Kelas (Semester Genap)', type: 'SCHOOL_HOLIDAY', category_type: 'HOLIDAY', is_holiday: true, description: 'Libur Sekolah Terpadu', created_at: new Date().toISOString() },
      { id: 'hol_1020', date: '2026-08-17', name: 'Proklamasi Kemerdekaan RI Ke-81', type: 'NATIONAL_HOLIDAY', category_type: 'HOLIDAY', is_holiday: true, description: 'HUT Kemerdekaan Indonesia', created_at: new Date().toISOString() },
      { id: 'hol_1021', date: '2026-08-25', name: 'Maulid Nabi Muhammad SAW', type: 'NATIONAL_HOLIDAY', category_type: 'HOLIDAY', is_holiday: true, description: 'Libur Keagamaan', created_at: new Date().toISOString() },
      { id: 'hol_1022', date: '2026-11-25', name: 'Upacara Hari Guru Nasional (HGN)', type: 'UPACARA', category_type: 'SCHEDULE', is_holiday: false, description: 'Apel peringatan Hari Guru Nasional di lapangan utama', created_at: new Date().toISOString() },
      { id: 'hol_1023', date: '2026-12-25', name: 'Hari Raya Natal', type: 'NATIONAL_HOLIDAY', category_type: 'HOLIDAY', is_holiday: true, description: 'Libur Keagamaan', created_at: new Date().toISOString() },
      { id: 'hol_1024', date: '2026-12-28', name: 'Libur Akhir Semester Ganjil T.A 2026/2027', type: 'SCHOOL_HOLIDAY', category_type: 'HOLIDAY', is_holiday: true, description: 'Libur Semester Sekolah', created_at: new Date().toISOString() },
    ];

    const defaultHolidays: HolidayRecord[] = [...paydays2026, ...baseHolidays].sort((a, b) =>
      a.date.localeCompare(b.date)
    );

    safeSetStorage('smart_absensi_holidays', JSON.stringify(defaultHolidays));
    return defaultHolidays;
  }

  public async createHoliday(holiday: Omit<HolidayRecord, 'id' | 'created_at'>, _token?: string): Promise<HolidayRecord> {
    const list = await this.getHolidays();
    const isSchedule =
      holiday.category_type === 'SCHEDULE' ||
      holiday.is_holiday === false ||
      (holiday.is_holiday === undefined &&
        ['RAPAT', 'UJIAN', 'UPACARA', 'WORKSHOP', 'OTHER'].includes(holiday.type));

    const effectiveEndDate =
      holiday.end_date && holiday.end_date >= holiday.date ? holiday.end_date : holiday.date;

    const newRecord: HolidayRecord = {
      ...holiday,
      end_date: effectiveEndDate,
      category_type: holiday.category_type || (isSchedule ? 'SCHEDULE' : 'HOLIDAY'),
      is_holiday: holiday.is_holiday !== undefined ? holiday.is_holiday : !isSchedule,
      allow_attendance: Boolean(holiday.allow_attendance),
      id: 'hol_' + Date.now(),
      created_at: new Date().toISOString(),
    };
    const updated = [...list, newRecord];
    safeSetStorage('smart_absensi_holidays', JSON.stringify(updated));
    return newRecord;
  }

  public async updateHoliday(id: string, holiday: Partial<HolidayRecord>, _token?: string): Promise<HolidayRecord> {
    const list = await this.getHolidays();
    let targetRecord: HolidayRecord | null = null;
    const updated = list.map((item) => {
      if (item.id === id) {
        const nextDate = holiday.date ?? item.date;
        const nextEnd =
          holiday.end_date !== undefined
            ? holiday.end_date && holiday.end_date >= nextDate
              ? holiday.end_date
              : nextDate
            : item.end_date && item.end_date >= nextDate
              ? item.end_date
              : nextDate;
        targetRecord = { ...item, ...holiday, date: nextDate, end_date: nextEnd };
        return targetRecord;
      }
      return item;
    });
    if (!targetRecord) throw new Error('Hari libur tidak ditemukan');
    safeSetStorage('smart_absensi_holidays', JSON.stringify(updated));
    return targetRecord;
  }

  public async toggleHolidayAttendance(id: string, allowAttendance: boolean, _token?: string): Promise<HolidayRecord> {
    return this.updateHoliday(id, { allow_attendance: allowAttendance });
  }

  public async deleteHoliday(id: string, _token?: string): Promise<boolean> {
    const list = await this.getHolidays();
    const updated = list.filter((item) => item.id !== id);
    safeSetStorage('smart_absensi_holidays', JSON.stringify(updated));
    return true;
  }

  // Teacher Well-being & Mood API Implementation
  public async saveTeacherMood(userId: string, date: string, mood: TeacherMoodType, note?: string, _token?: string): Promise<boolean> {
    const raw = safeGetStorage('smart_absensi_teacher_moods');
    let logs: TeacherMoodLog[] = raw ? JSON.parse(raw) : [];

    const existingIndex = logs.findIndex((l) => l.user_id === userId && l.date === date);
    const newLog: TeacherMoodLog = {
      id: 'mood_' + Date.now(),
      user_id: userId,
      date,
      mood,
      note: note || undefined,
      created_at: new Date().toISOString(),
    };

    if (existingIndex >= 0) {
      logs[existingIndex] = newLog;
    } else {
      logs.push(newLog);
    }

    safeSetStorage('smart_absensi_teacher_moods', JSON.stringify(logs));
    return true;
  }

  public async getTodayTeacherMood(userId: string, date: string, _token?: string): Promise<TeacherMoodLog | null> {
    const raw = safeGetStorage('smart_absensi_teacher_moods');
    if (!raw) return null;
    try {
      const logs: TeacherMoodLog[] = JSON.parse(raw);
      const found = logs.find((l) => l.user_id === userId && l.date === date);
      return found || null;
    } catch {
      return null;
    }
  }

  public async getBurnoutAnalytics(month?: string, year?: string, _token?: string): Promise<BurnoutAnalytics> {
    const today = getTodayDateInJakarta();
    const targetYear = year || today.substring(0, 4);
    const targetMonth = month !== undefined ? month : String(parseInt(today.substring(5, 7), 10));

    const raw = safeGetStorage('smart_absensi_teacher_moods');
    let allLogs: TeacherMoodLog[] = [];
    if (raw) {
      try {
        allLogs = JSON.parse(raw);
      } catch {
        allLogs = [];
      }
    }

    // Filter by period:
    let logs: TeacherMoodLog[] = [];
    if (targetMonth === 'ALL') {
      // Yearly recap: filter by year
      logs = allLogs.filter((log) => log.date && log.date.startsWith(`${targetYear}-`));
    } else {
      // Monthly recap: filter by year and month
      const monthPad = String(targetMonth).padStart(2, '0');
      logs = allLogs.filter((log) => log.date && log.date.startsWith(`${targetYear}-${monthPad}`));
    }

    const breakdown: Record<TeacherMoodType, number> = {
      VERY_HAPPY: 0,
      HAPPY: 0,
      NEUTRAL: 0,
      TIRED: 0,
      STRESSED: 0,
    };

    if (logs.length > 0) {
      logs.forEach((log) => {
        if (breakdown[log.mood] !== undefined) {
          breakdown[log.mood]++;
        }
      });
    }

    const total = logs.length;
    const tiredAndStressed = breakdown.TIRED + breakdown.STRESSED;
    const stressPercentage = total > 0 ? (tiredAndStressed / total) * 100 : 0;

    let burnout_risk_level: 'LOW' | 'MEDIUM' | 'HIGH' = 'LOW';
    let recommendation = total === 0
      ? 'Belum ada data mood guru yang tercatat pada periode ini. Grafik dan rekomendasi akan muncul secara realtime begitu dewan guru mengisi mood check-in harian.'
      : 'Tingkat kesejahteraan dewan guru dalam kondisi prima. Pertahankan iklim kerja kondusif dan apresiasi kinerja guru secara berkala.';

    if (stressPercentage >= 35) {
      burnout_risk_level = 'HIGH';
      recommendation = '⚠️ PERHATIAN KEPSEK: Indikasi burnout tinggi (>35% guru merasa lelah/stres). Disarankan melakukan evaluasi beban mengajar/JTM dan mengadakan sesi kebersamaan/refreshment.';
    } else if (stressPercentage >= 15) {
      burnout_risk_level = 'MEDIUM';
      recommendation = '⚡ WASPADA: Terdapat peningkatan indikasi kelelahan kerja pada beberapa guru. Pertimbangkan sesi apresiasi ringan atau optimasi distribusi jadwal mengajar.';
    }

    return {
      total_responses: total,
      burnout_risk_level,
      burnout_score: Math.round(stressPercentage),
      mood_breakdown: breakdown,
      recommendation,
    };
  }

  // Teacher Duty Schedule API (Jadwal Piket Guru Senin - Jumat)
  public async getDutySchedules(_token?: string): Promise<TeacherDutySchedule[]> {
    const raw = safeGetStorage('smart_absensi_duty_schedules');
    if (raw !== null) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.map((item: any) => ({
            ...item,
            day_of_week: Number(item.day_of_week),
          }));
        }
      } catch (e) {
        console.warn('Failed to parse duty schedules from storage:', e);
      }
    }

    // Return empty array by default so Admin can populate the actual school teachers
    return [];
  }

  public async saveDutySchedules(
    schedules: Omit<TeacherDutySchedule, 'id' | 'created_at'>[],
    _token?: string
  ): Promise<boolean> {
    const formatted: TeacherDutySchedule[] = schedules.map((item) => ({
      ...item,
      day_of_week: Number(item.day_of_week),
      id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : '00000000-0000-4000-8000-' + Math.random().toString(16).substring(2, 14),
      created_at: new Date().toISOString(),
    }));

    safeSetStorage('smart_absensi_duty_schedules', JSON.stringify(formatted));
    return true;
  }

  // ─── ANONYMOUS TEACHER COMPLAINTS & FEEDBACK API ──────────────────────────

  private getStorageComplaints(): TeacherComplaint[] {
    const raw = safeGetStorage('smart_absensi_teacher_complaints');
    if (!raw) return [];
    try {
      const list: TeacherComplaint[] = JSON.parse(raw);
      if (Array.isArray(list)) {
        // Purge any legacy sample seed dummy items
        const cleanList = list.filter((c) => !c.id.startsWith('comp_sample_'));
        if (cleanList.length !== list.length) {
          safeSetStorage('smart_absensi_teacher_complaints', JSON.stringify(cleanList));
        }
        return cleanList;
      }
    } catch {
      // ignore parse error
    }
    return [];
  }

  public saveComplaintToStorage(complaint: TeacherComplaint): void {
    const list = this.getStorageComplaints();
    const existingIndex = list.findIndex((c) => c.id === complaint.id);
    if (existingIndex >= 0) {
      list[existingIndex] = complaint;
    } else {
      list.unshift(complaint);
    }
    safeSetStorage('smart_absensi_teacher_complaints', JSON.stringify(list));
  }

  public async submitComplaint(
    userId: string,
    dto: SubmitComplaintDTO,
    _token?: string
  ): Promise<TeacherComplaint> {
    const list = this.getStorageComplaints();

    const todayStr = getTodayDateInJakarta();
    const generatedId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
            const r = (Math.random() * 16) | 0;
            const v = c === 'x' ? r : (r & 0x3) | 0x8;
            return v.toString(16);
          });

    const newComplaint: TeacherComplaint = {
      id: generatedId,
      user_id: userId,
      date: todayStr,
      category: dto.category,
      content: dto.content.trim(),
      status: 'SUBMITTED',
      admin_response: null,
      responded_at: null,
      responded_by_role: null,
      is_anonymous: dto.is_anonymous ?? true,
      created_at: new Date().toISOString(),
    };

    list.unshift(newComplaint);
    safeSetStorage('smart_absensi_teacher_complaints', JSON.stringify(list));

    return newComplaint;
  }

  public async getUserComplaints(userId: string, _token?: string): Promise<TeacherComplaint[]> {
    const list = this.getStorageComplaints();
    return list.filter((c) => c.user_id === userId);
  }

  public async getAllComplaints(_token?: string): Promise<TeacherComplaint[]> {
    const list = this.getStorageComplaints();
    
    // Strict Anonymity: Mask user_id to 'ANONYMOUS' so neither Admin nor Kepsek can trace the author
    return list.map((c) => ({
      ...c,
      user_id: 'ANONYMOUS',
    }));
  }

  public async updateComplaintStatus(
    dto: UpdateComplaintStatusDTO,
    _token?: string
  ): Promise<boolean> {
    const list = this.getStorageComplaints();

    const index = list.findIndex((c) => c.id === dto.complaintId);
    if (index === -1) return false;

    list[index] = {
      ...list[index],
      status: dto.status,
      admin_response: dto.adminResponse !== undefined ? dto.adminResponse.trim() : list[index].admin_response,
      responded_at: dto.adminResponse !== undefined ? new Date().toISOString() : list[index].responded_at,
      responded_by_role: dto.respondedByRole || list[index].responded_by_role || 'ADMIN',
    };

    safeSetStorage('smart_absensi_teacher_complaints', JSON.stringify(list));
    return true;
  }

  public async deleteComplaint(complaintId: string, _token?: string): Promise<boolean> {
    const list = this.getStorageComplaints();
    const filtered = list.filter((c) => c.id !== complaintId);
    if (filtered.length !== list.length) {
      safeSetStorage('smart_absensi_teacher_complaints', JSON.stringify(filtered));
      return true;
    }
    return false;
  }

  public async purgeTestComplaints(_token?: string): Promise<number> {
    const list = this.getStorageComplaints();
    const isTest = (item: TeacherComplaint) => {
      const content = (item.content || '').toLowerCase();
      const id = String(item.id || '').toLowerCase();
      const userId = String(item.user_id || '').toLowerCase();

      return (
        id.startsWith('comp_sample_') ||
        id === 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11' ||
        userId.startsWith('usr_guru_') ||
        userId.startsWith('test_') ||
        userId === 'mock_user_id' ||
        content.includes('uji coba') ||
        content.includes('pendingin ruangan di laboratorium') ||
        content.includes('aspirasi khusus guru 2') ||
        content.includes('testing') ||
        content.includes('dummy') ||
        content.includes('sample')
      );
    };

    const cleaned = list.filter((c) => !isTest(c));
    const deletedCount = list.length - cleaned.length;
    safeSetStorage('smart_absensi_teacher_complaints', JSON.stringify(cleaned));
    return deletedCount;
  }

  // ── TEACHING SCHEDULES API ────────────────────────────────────────────────
  public async getTeachingSchedules(
    _token?: string,
    filter?: { teacher_user_id?: string; academic_year?: string; day_of_week?: number }
  ): Promise<TeachingSlot[]> {
    const raw = safeGetStorage('smart_absensi_teaching_schedules');
    let list: TeachingSlot[] = [];
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        list = Array.isArray(parsed) ? parsed : [];
      } catch {
        list = [];
      }
    }

    let filtered = list.map((slot) => {
      const dayOfWeek = normalizeDayOfWeek(slot.day_of_week !== undefined ? slot.day_of_week : slot.day);
      const day = slot.day || getDayNameIndonesian(dayOfWeek);
      const startTime = slot.start_time || parseScheduleTime(slot.time)?.startTime || '07:00';
      const endTime = slot.end_time || parseScheduleTime(slot.time)?.endTime || '08:00';
      const time = slot.time || formatTimeRange(startTime, endTime);
      const teacherId = slot.teacher_user_id || slot.user_id;

      return {
        ...slot,
        user_id: teacherId,
        teacher_user_id: teacherId,
        day_of_week: dayOfWeek,
        day,
        start_time: startTime,
        end_time: endTime,
        time,
        className: slot.className || slot.class_name || '',
        class_name: slot.class_name || slot.className || '',
        academic_year: slot.academic_year || '2024/2025',
        is_active: slot.is_active ?? true,
        version: slot.version || 1,
      };
    });

    // Apply active filter
    filtered = filtered.filter((s) => s.is_active !== false);

    if (filter?.teacher_user_id) {
      filtered = filtered.filter(
        (s) => s.teacher_user_id === filter.teacher_user_id || s.user_id === filter.teacher_user_id
      );
    }
    if (filter?.academic_year) {
      filtered = filtered.filter((s) => s.academic_year === filter.academic_year);
    }
    if (filter?.day_of_week !== undefined) {
      filtered = filtered.filter((s) => s.day_of_week === filter.day_of_week);
    }

    return sortTeachingSlots(filtered);
  }

  public async createTeachingSchedule(
    dto: CreateTeachingScheduleDTO,
    _token?: string
  ): Promise<TeachingScheduleResult> {
    const dayOfWeek = normalizeDayOfWeek(dto.day_of_week !== undefined ? dto.day_of_week : dto.day);
    const dayName = dto.day || getDayNameIndonesian(dayOfWeek);
    const startTime = sanitizeTimeString(dto.start_time);
    const endTime = sanitizeTimeString(dto.end_time);
    const timeRange = formatTimeRange(startTime, endTime);

    const existing = await this.getTeachingSchedules(_token, {
      academic_year: dto.academic_year || '2024/2025',
      day_of_week: dayOfWeek,
    });

    const conflict = validateScheduleConflict(
      {
        teacher_user_id: dto.teacher_user_id,
        day_of_week: dayOfWeek,
        start_time: startTime,
        end_time: endTime,
        class_name: dto.class_name,
        room: dto.room,
        academic_year: dto.academic_year,
      },
      existing
    );

    if (conflict) {
      return { success: false, error: conflict.message, conflict };
    }

    const resolvedTeacherName = dto.teacher_name || 'Guru';

    const all = await this.getTeachingSchedules(_token);
    const newSlot: TeachingSlot = {
      id: `sched_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      user_id: dto.teacher_user_id,
      teacher_user_id: dto.teacher_user_id,
      teacher_name: resolvedTeacherName || 'Guru',
      day_of_week: dayOfWeek,
      day: dayName,
      start_time: startTime,
      end_time: endTime,
      time: timeRange,
      className: dto.class_name,
      class_name: dto.class_name,
      subject: dto.subject,
      room: dto.room,
      academic_year: dto.academic_year || '2024/2025',
      is_active: dto.is_active ?? true,
      version: 1,
      effective_from: dto.effective_from,
      effective_until: dto.effective_until,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    all.push(newSlot);
    safeSetStorage('smart_absensi_teaching_schedules', JSON.stringify(all));

    return { success: true, data: newSlot };
  }

  public async updateTeachingSchedule(
    dto: UpdateTeachingScheduleDTO,
    _token?: string
  ): Promise<TeachingScheduleResult> {
    const all = await this.getTeachingSchedules(_token);
    const idx = all.findIndex((s) => s.id === dto.id);
    if (idx === -1) {
      return { success: false, error: 'Jadwal tidak ditemukan.' };
    }

    const current = all[idx];
    if (dto.version !== undefined && current.version !== undefined && current.version !== dto.version) {
      return {
        success: false,
        error: 'Konflik versi: Jadwal telah diubah oleh operator lain. Silakan muat ulang halaman.',
      };
    }

    const teacherUserId = dto.teacher_user_id || current.teacher_user_id || current.user_id || '';
    const dayOfWeek = normalizeDayOfWeek(
      dto.day_of_week !== undefined
        ? dto.day_of_week
        : (dto.day || current.day_of_week || current.day)
    );
    const dayName = dto.day || getDayNameIndonesian(dayOfWeek);
    const startTime = sanitizeTimeString(dto.start_time || current.start_time || parseScheduleTime(current.time)?.startTime || '07:00');
    const endTime = sanitizeTimeString(dto.end_time || current.end_time || parseScheduleTime(current.time)?.endTime || '08:00');
    const className = dto.class_name || current.className || current.class_name || '';
    const room = dto.room !== undefined ? dto.room : current.room;
    const academicYear = dto.academic_year || current.academic_year || '2024/2025';

    const conflict = validateScheduleConflict(
      {
        id: dto.id,
        teacher_user_id: teacherUserId,
        day_of_week: dayOfWeek,
        start_time: startTime,
        end_time: endTime,
        class_name: className,
        room,
        academic_year: academicYear,
      },
      all
    );

    if (conflict) {
      return { success: false, error: conflict.message, conflict };
    }

    const updatedTeacherName = dto.teacher_name || current.teacher_name || 'Guru';

    const updated: TeachingSlot = {
      ...current,
      user_id: teacherUserId,
      teacher_user_id: teacherUserId,
      teacher_name: updatedTeacherName || 'Guru',
      day_of_week: dayOfWeek,
      day: dayName,
      start_time: startTime,
      end_time: endTime,
      time: formatTimeRange(startTime, endTime),
      className,
      class_name: className,
      subject: dto.subject !== undefined ? dto.subject : current.subject,
      room,
      academic_year: academicYear,
      is_active: dto.is_active !== undefined ? dto.is_active : current.is_active,
      version: (current.version || 1) + 1,
      effective_from: dto.effective_from !== undefined ? dto.effective_from : current.effective_from,
      effective_until: dto.effective_until !== undefined ? dto.effective_until : current.effective_until,
      updated_at: new Date().toISOString(),
    };

    all[idx] = updated;
    safeSetStorage('smart_absensi_teaching_schedules', JSON.stringify(all));

    return { success: true, data: updated };
  }

  public async deleteTeachingSchedule(id: string, _token?: string): Promise<boolean> {
    const all = await this.getTeachingSchedules(_token);
    const filtered = all.filter((s) => s.id !== id);
    safeSetStorage('smart_absensi_teaching_schedules', JSON.stringify(filtered));
    return true;
  }

  public async saveTeachingSchedules(
    schedules: TeachingSlot[],
    _token?: string
  ): Promise<boolean> {
    safeSetStorage('smart_absensi_teaching_schedules', JSON.stringify(schedules));
    return true;
  }

  // ── STUDENT DIRECTORY & RFID ATTENDANCE API ──────────────────────────────
  public async getStudents(_token?: string): Promise<StudentItem[]> {
    const raw = safeGetStorage('smart_absensi_students');
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? deduplicateStudents(parsed) : [];
    } catch {
      return [];
    }
  }

  public async saveStudents(
    students: StudentItem[],
    _token?: string
  ): Promise<boolean> {
    const deduped = deduplicateStudents(students);
    safeSetStorage('smart_absensi_students', JSON.stringify(deduped));
    return true;
  }

  public async createStudent(
    student: Omit<StudentItem, 'id' | 'created_at'>,
    token?: string
  ): Promise<StudentItem> {
    removeDeletedStudentKey(student.className, student.fullName);
    const list = await this.getStudents(token);
    const cleanClass = normalizeClassCode(student.className) || student.className;
    const cleanName = student.fullName.trim().replace(/\s+/g, ' ');
    const safeHash = Math.abs(
      cleanName.split('').reduce((acc, c) => ((acc << 5) - acc) + c.charCodeAt(0) | 0, 0)
    ).toString(36);
    const newStudent: StudentItem = {
      ...student,
      className: cleanClass,
      fullName: cleanName,
      id: `std_${cleanClass.toLowerCase()}_${Date.now()}_${safeHash}`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    list.unshift(newStudent);
    await this.saveStudents(list, token);
    return newStudent;
  }

  public async updateStudent(
    id: string,
    updates: Partial<StudentItem>,
    token?: string
  ): Promise<boolean> {
    const list = await this.getStudents(token);
    const index = list.findIndex((s) => s.id === id);
    if (index === -1) return false;
    list[index] = { ...list[index], ...updates, updated_at: new Date().toISOString() };
    await this.saveStudents(list, token);
    return true;
  }

  public async deleteStudent(
    id: string,
    token?: string,
    studentInfo?: { className?: string; fullName?: string }
  ): Promise<boolean> {
    const raw = safeGetStorage('smart_absensi_students');
    let rawList: StudentItem[] = [];
    try {
      rawList = raw ? JSON.parse(raw) : [];
    } catch {
      rawList = [];
    }
    const target = rawList.find((s) => s.id === id);
    const targetClass = studentInfo?.className || target?.className;
    const targetName = studentInfo?.fullName || target?.fullName;
    let targetNaturalKey: string | null = null;
    if (targetClass && targetName) {
      targetNaturalKey = getStudentNaturalKey(targetClass, targetName);
      recordDeletedStudentKey(targetClass, targetName);
    }
    const filtered = rawList.filter((s) => {
      if (s.id === id) return false;
      if (targetNaturalKey && getStudentNaturalKey(s.className, s.fullName) === targetNaturalKey) {
        return false;
      }
      return true;
    });
    await this.saveStudents(filtered, token);
    return true;
  }

  public async syncStudentsFromGradeMaster(
    academicYear = '2026/2027',
    token?: string
  ): Promise<{ syncedCount: number; classesCount: number }> {
    // Master 2026/2027 roster of 144 official students from official Excel template
    const defaultRoster = OFFICIAL_STUDENTS_2026_2027.map((s) => ({
      name: s.fullName,
      class: s.className,
    }));

    const deletedKeys = getDeletedStudentKeys();
    const currentList = await this.getStudents(token);

    // Map existing students by natural key
    const existingMap = new Map<string, StudentItem>();
    currentList.forEach((s) => {
      const key = getStudentNaturalKey(s.className, s.fullName);
      if (!deletedKeys.has(key)) {
        existingMap.set(key, s);
      }
    });

    // Build merged roster without duplicates and without deleted students
    const rosterMap = new Map<string, { name: string; class: string }>();
    defaultRoster.forEach((item) => {
      const normClass = normalizeClassCode(item.class);
      const normName = item.name.trim().replace(/\s+/g, ' ').toUpperCase();
      const key = `${normClass}|||${normName}`;
      if (!deletedKeys.has(key)) {
        rosterMap.set(key, { name: normName, class: normClass });
      }
    });

    const synced: StudentItem[] = [];

    // 1. Process all students from roster
    for (const [key, item] of rosterMap.entries()) {
      const existing = existingMap.get(key);
      const safeHash = Math.abs(
        item.name.split('').reduce((acc, c) => ((acc << 5) - acc) + c.charCodeAt(0) | 0, 0)
      ).toString(36);
      const deterministicId = `std_mock_${item.class.toLowerCase()}_${safeHash}`;

      synced.push({
        id: existing?.id || deterministicId,
        nisn: existing?.nisn || '',
        fullName: item.name,
        className: item.class,
        academicYear,
        gender: existing?.gender || (item.class === '8A' || item.class === '9A' ? 'P' : 'L'),
        rfidUid: existing?.rfidUid || undefined,
        cardStatus: existing?.cardStatus || 'ACTIVE',
        attendanceRate: existing?.attendanceRate ?? 100,
        address: existing?.address,
        notes: existing?.notes,
        created_at: existing?.created_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      existingMap.delete(key);
    }

    // 2. Also preserve any existing students not in default roster (e.g. manually added students)
    for (const remaining of existingMap.values()) {
      const key = getStudentNaturalKey(remaining.className, remaining.fullName);
      if (!deletedKeys.has(key)) {
        synced.push(remaining);
      }
    }

    const dedupedSynced = deduplicateStudents(synced, deletedKeys);

    await this.saveStudents(dedupedSynced, token);
    const classes = new Set(dedupedSynced.map((s) => s.className));
    return {
      syncedCount: dedupedSynced.length,
      classesCount: classes.size,
    };
  }

  public async recordStudentRfidAttendance(
    rfidUid: string,
    subject = 'Presensi Harian',
    token?: string
  ): Promise<{
    success: boolean;
    student?: StudentItem;
    attendance?: StudentAttendanceRecord;
    message: string;
    isDuplicate?: boolean;
  }> {
    const cleanRfid = rfidUid.trim().toUpperCase();
    const students = await this.getStudents(token);
    const student = students.find(
      (s) => s.rfidUid && s.rfidUid.trim().toUpperCase() === cleanRfid
    );

    if (!student) {
      return {
        success: false,
        message: `Kartu RFID (UID: ${cleanRfid}) belum terdaftar pada siswa manapun.`,
      };
    }

    const todayDate = getTodayDateInJakarta();
    const currentTime = getCurrentTimeInJakarta();
    const rawAttendance = safeGetStorage('smart_absensi_gm_attendance') || '[]';
    let attendanceList: StudentAttendanceRecord[] = [];
    try {
      attendanceList = JSON.parse(rawAttendance);
    } catch {
      attendanceList = [];
    }

    const exist = attendanceList.find(
      (a) => a.studentName === student.fullName && a.className === student.className && a.date === todayDate
    );

    if (exist) {
      return {
        success: true,
        isDuplicate: true,
        student,
        attendance: exist,
        message: `Siswa ${student.fullName} (${student.className}) sudah tercatat hadir hari ini pukul ${exist.checkInTime || currentTime}.`,
      };
    }

    const newRecord: StudentAttendanceRecord = {
      id: `att_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      studentName: student.fullName,
      className: student.className,
      subject,
      academicYear: student.academicYear || '2026/2027',
      status: 'Hadir',
      date: todayDate,
      checkInTime: currentTime,
      rfidUid: cleanRfid,
      createdAt: new Date().toISOString(),
    };

    attendanceList.unshift(newRecord);
    safeSetStorage('smart_absensi_gm_attendance', JSON.stringify(attendanceList));

    // Update last tap
    await this.updateStudent(student.id, { lastTapAt: `${todayDate} ${currentTime}` }, token);

    return {
      success: true,
      student,
      attendance: newRecord,
      message: `Presensi Hadir berhasil dicatat untuk ${student.fullName} (${student.className}) pukul ${currentTime}.`,
    };
  }

  public async getStudentAttendance(
    date: string,
    className?: string,
    academicYear = '2026/2027',
    _token?: string
  ): Promise<StudentAttendanceRecord[]> {
    const raw = safeGetStorage('smart_absensi_gm_attendance') || '[]';
    try {
      const parsed: StudentAttendanceRecord[] = JSON.parse(raw);
      return parsed.filter((r) => {
        const matchDate = r.date === date;
        const matchClass = !className || className === 'ALL' || r.className === className;
        const matchYear = !r.academicYear || r.academicYear === academicYear;
        return matchDate && matchClass && matchYear;
      });
    } catch {
      return [];
    }
  }

  // ==============================================================================
  // STUDENT BEHAVIOR & POINTS API (Mock Provider / LocalStorage)
  // ==============================================================================

  public setMockStudentBehaviors(list: StudentBehaviorRecord[]): void {
    safeSetStorage('smart_absensi_gm_behaviors', JSON.stringify(list));
  }

  public async getStudentBehaviors(
    className?: string,
    academicYear = '2026/2027',
    _token?: string
  ): Promise<StudentBehaviorRecord[]> {
    const raw = safeGetStorage('smart_absensi_gm_behaviors');
    let list: StudentBehaviorRecord[] = [];

    if (raw) {
      try {
        list = JSON.parse(raw);
      } catch {
        list = [];
      }
    }

    // Jika belum ada data di storage, inisialisasi dari daftar siswa aktif
    if (list.length === 0) {
      const students = await this.getStudents();
      list = students.map((s) => ({
        id: s.id,
        student_id: s.id,
        student_name: s.fullName,
        class_name: s.className,
        academic_year: s.academicYear || academicYear,
        total_points: 0,
        merits_points: 0,
        demerits_points: 0,
        net_points: 0,
        behavior_logs: [],
        sync_status: 'LOCAL_DRAFT' as const,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }));
      safeSetStorage('smart_absensi_gm_behaviors', JSON.stringify(list));
    }

    // Ensure merits_points and demerits_points are calculated
    const computedList = list.map((record) => {
      let merits = 0;
      let demerits = 0;
      if (Array.isArray(record.behavior_logs)) {
        record.behavior_logs.forEach((log) => {
          if (log.voided_at) return; // Skip voided logs
          const pts = Math.abs(log.points || 0);
          if (log.type === 'GOOD') {
            merits += pts;
          } else {
            demerits += pts;
          }
        });
      }
      const net = merits - demerits;
      return {
        ...record,
        merits_points: merits,
        demerits_points: demerits,
        net_points: net,
        total_points: net,
        sync_status: (record.sync_status || 'LOCAL_DRAFT') as 'SYNCED' | 'PENDING_SYNC' | 'FAILED_SYNC' | 'LOCAL_DRAFT',
      };
    });

    return computedList.filter((b) => {
      const matchYear = !academicYear || academicYear === 'ALL' || !b.academic_year || b.academic_year === academicYear;
      const matchClass = !className || className === 'ALL' || b.class_name === className;
      return matchYear && matchClass;
    });
  }

  public async recordStudentBehavior(
    params: RecordStudentBehaviorParams,
    _token?: string
  ): Promise<RecordStudentBehaviorResult> {
    const cleanName = (params.studentName || '').trim().toUpperCase();
    const cleanClass = (params.className || '').trim().toUpperCase();
    const academicYear = params.academicYear || '2026/2027';
    const violationDate = params.violationDate || new Date().toISOString();

    // 1. Validasi Input Server-like
    if (!cleanName) {
      return {
        success: false,
        newTotal: 0,
        syncStatus: 'LOCAL_DRAFT',
        message: 'Nama siswa wajib diisi.',
      };
    }

    if (!params.type || !['GOOD', 'BAD'].includes(params.type)) {
      return {
        success: false,
        newTotal: 0,
        syncStatus: 'LOCAL_DRAFT',
        message: 'Tipe catatan karakter harus GOOD atau BAD.',
      };
    }

    if (
      typeof params.points !== 'number' ||
      isNaN(params.points) ||
      params.points <= 0 ||
      params.points > 100 ||
      !Number.isInteger(params.points)
    ) {
      return {
        success: false,
        newTotal: 0,
        syncStatus: 'LOCAL_DRAFT',
        message: 'Bobot poin harus bernilai bulat antara 1 dan 100.',
      };
    }

    if (!params.reason || params.reason.trim().length < 3 || params.reason.trim().length > 500) {
      return {
        success: false,
        newTotal: 0,
        syncStatus: 'LOCAL_DRAFT',
        message: 'Alasan pemberian poin wajib diisi (minimal 3 karakter, maksimal 500 karakter).',
      };
    }

    if (params.academicYear && !/^\d{4}\/\d{4}$/.test(params.academicYear)) {
      return {
        success: false,
        newTotal: 0,
        syncStatus: 'LOCAL_DRAFT',
        message: 'Format tahun ajaran tidak valid (contoh: 2026/2027).',
      };
    }

    const pointsAbs = params.points;
    const list = await this.getStudentBehaviors('ALL', 'ALL');

    // 2. Idempotency Check
    if (params.idempotencyKey) {
      for (const rec of list) {
        if (Array.isArray(rec.behavior_logs)) {
          const matchedLog = rec.behavior_logs.find((l) => l.idempotency_key === params.idempotencyKey);
          if (matchedLog) {
            return {
              success: true,
              newTotal: rec.net_points ?? (rec.merits_points || 0) - (rec.demerits_points || 0),
              merits_points: rec.merits_points,
              demerits_points: rec.demerits_points,
              net_points: rec.net_points,
              record: rec,
              logId: matchedLog.id,
              isDuplicate: true,
              syncStatus: 'LOCAL_DRAFT',
              message: 'Catatan ini sudah pernah tersimpan sebelumnya (idempoten).',
            };
          }
        }
      }
    }

    // 3. Pencarian Siswa Berdasarkan StudentId (Prioritas) atau (Nama + Kelas + Tahun)
    let idx = -1;
    if (params.studentId) {
      idx = list.findIndex(
        (b) => (b.id === params.studentId || b.student_id === params.studentId) && b.academic_year === academicYear
      );
    }

    if (idx === -1) {
      idx = list.findIndex(
        (b) =>
          b.student_name.toUpperCase() === cleanName &&
          b.class_name.toUpperCase() === cleanClass &&
          b.academic_year === academicYear
      );
    }

    // Jika siswa tidak ditemukan pada master data, jangan insert sembarangan!
    if (idx === -1) {
      return {
        success: false,
        newTotal: 0,
        syncStatus: 'LOCAL_DRAFT',
        message: `Siswa "${params.studentName}" tidak ditemukan pada kelas ${params.className} dan tahun ajaran ${academicYear}.`,
      };
    }

    const existing = list[idx];
    const logId = 'beh_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
    const newLog: StudentBehaviorLog = {
      id: logId,
      student_id: existing.student_id || existing.id,
      type: params.type,
      points: pointsAbs,
      reason: params.reason.trim(),
      reason_code: params.reasonCode,
      timestamp: violationDate,
      violation_date: violationDate,
      occurred_at: violationDate,
      timezone: params.timezone || 'Asia/Jakarta',
      recordedBy: params.teacherName || 'Guru',
      recorded_by_user_id: params.recordedByUserId || useAuthStore.getState().user?.id || 'usr_mock_actor',
      recorded_by_name: params.teacherName || 'Guru',
      idempotency_key: params.idempotencyKey,
      sync_status: 'LOCAL_DRAFT',
    };

    const updatedLogs = [newLog, ...(existing.behavior_logs || [])];

    let merits = 0;
    let demerits = 0;
    updatedLogs.forEach((l) => {
      if (l.voided_at) return;
      const p = Math.abs(l.points || 0);
      if (l.type === 'GOOD') merits += p;
      else demerits += p;
    });

    const net = merits - demerits;
    const targetRecord: StudentBehaviorRecord = {
      ...existing,
      student_id: existing.student_id || existing.id,
      total_points: net,
      merits_points: merits,
      demerits_points: demerits,
      net_points: net,
      behavior_logs: updatedLogs,
      sync_status: 'LOCAL_DRAFT',
      updated_at: new Date().toISOString(),
    };
    list[idx] = targetRecord;

    safeSetStorage('smart_absensi_gm_behaviors', JSON.stringify(list));

    return {
      success: true,
      newTotal: net,
      merits_points: merits,
      demerits_points: demerits,
      net_points: net,
      record: targetRecord,
      logId: newLog.id,
      isDuplicate: false,
      syncStatus: 'LOCAL_DRAFT',
      message: `Poin ${params.type === 'GOOD' ? 'kebaikan' : 'kedisiplinan'} (+${pointsAbs}) berhasil dicatat untuk ${cleanName}. Total bersih: ${net} poin.`,
    };
  }

  public async voidStudentBehavior(
    logId: string,
    voidReason: string,
    _token?: string
  ): Promise<{
    success: boolean;
    message: string;
    summary?: StudentCharacterSummary;
  }> {
    if (!logId) {
      return { success: false, message: 'ID log wajib disertakan.' };
    }
    if (!voidReason || voidReason.trim().length < 3) {
      return { success: false, message: 'Alasan pembatalan minimal 3 karakter.' };
    }

    const list = await this.getStudentBehaviors('ALL', 'ALL');
    let targetRecord: StudentBehaviorRecord | null = null;
    let targetLog: StudentBehaviorLog | null = null;

    for (const rec of list) {
      if (Array.isArray(rec.behavior_logs)) {
        const found = rec.behavior_logs.find((l) => l.id === logId);
        if (found) {
          targetRecord = rec;
          targetLog = found;
          break;
        }
      }
    }

    if (!targetRecord || !targetLog) {
      return { success: false, message: 'Catatan poin tidak ditemukan.' };
    }

    if (targetLog.voided_at) {
      return { success: false, message: 'Catatan ini sudah pernah dibatalkan sebelumnya.' };
    }

    targetLog.voided_at = new Date().toISOString();
    targetLog.void_reason = voidReason.trim();
    targetLog.voided_by_user_id = useAuthStore.getState().user?.id || 'usr_mock_actor';

    let merits = 0;
    let demerits = 0;
    targetRecord.behavior_logs.forEach((l) => {
      if (l.voided_at) return;
      const p = Math.abs(l.points || 0);
      if (l.type === 'GOOD') merits += p;
      else demerits += p;
    });

    const net = merits - demerits;
    targetRecord.merits_points = merits;
    targetRecord.demerits_points = demerits;
    targetRecord.net_points = net;
    targetRecord.total_points = net;
    targetRecord.updated_at = new Date().toISOString();

    safeSetStorage('smart_absensi_gm_behaviors', JSON.stringify(list));

    return {
      success: true,
      message: 'Catatan berhasil dibatalkan dan saldo poin siswa telah diperbarui.',
      summary: {
        student_id: targetRecord.student_id || targetRecord.id,
        academic_year: targetRecord.academic_year,
        merits_points: merits,
        demerits_points: demerits,
        net_points: net,
        updated_at: targetRecord.updated_at,
      },
    };
  }

  public async getStudentBehaviorHistory(
    studentName: string,
    className: string,
    _token?: string
  ): Promise<StudentBehaviorLog[]> {
    const list = await this.getStudentBehaviors('ALL');
    const cleanName = (studentName || '').trim().toUpperCase();
    const cleanClass = (className || '').trim().toUpperCase();

    const record = list.find(
      (b) =>
        b.student_name.toUpperCase() === cleanName &&
        (!cleanClass || cleanClass === 'ALL' || b.class_name.toUpperCase() === cleanClass)
    );
    if (!record || !Array.isArray(record.behavior_logs)) return [];
    return [...record.behavior_logs].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }

  public async savePushSubscription(
    subscription: PushSubscriptionPayload,
    _token?: string
  ): Promise<SavePushSubscriptionResult> {
    if (!subscription || !subscription.endpoint) {
      return {
        success: false,
        persisted: false,
        errorCode: 'INVALID_SUBSCRIPTION',
        errorMessage: 'Payload subscription tidak valid: endpoint wajib diisi.',
      };
    }
    const raw = safeGetStorage('smart_absensi_push_subscriptions');
    let list: PushSubscriptionPayload[] = [];
    if (raw) {
      try {
        list = JSON.parse(raw);
        if (!Array.isArray(list)) list = [];
      } catch {
        list = [];
      }
    }
    const filtered = list.filter((s) => s.endpoint !== subscription.endpoint);
    filtered.unshift({
      ...subscription,
      device_type: subscription.device_type || 'MOBILE',
    });
    safeSetStorage('smart_absensi_push_subscriptions', JSON.stringify(filtered));
    return {
      success: true,
      persisted: true,
    };
  }

  public async deletePushSubscription(
    endpoint: string,
    _token?: string
  ): Promise<boolean> {
    const raw = safeGetStorage('smart_absensi_push_subscriptions');
    if (!raw) return true;
    try {
      const list: PushSubscriptionPayload[] = JSON.parse(raw);
      if (Array.isArray(list)) {
        const filtered = list.filter((s) => s.endpoint !== endpoint);
        safeSetStorage('smart_absensi_push_subscriptions', JSON.stringify(filtered));
      }
      return true;
    } catch {
      return false;
    }
  }

  // TEACHER DISCIPLINE POINT HISTORY API (Mock Provider / LocalStorage)
  public async getTeacherPointHistory(userId: string, _token?: string): Promise<TeacherPointLog[]> {
    const KEY = 'smart_absensi_teacher_point_history';
    let allLogs: TeacherPointLog[] = [];
    try {
      const saved = safeGetStorage(KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          allLogs = parsed;
        }
      }
    } catch (e) {
      console.warn('Failed to parse teacher point history:', e);
    }

    if (allLogs.length < 200) {
      allLogs = this.generateSeedTeacherPointLogs();
      safeSetStorage(KEY, JSON.stringify(allLogs));
    } else {
      // Auto-reconcile with updated seeds to ensure missing entries are seamlessly merged
      const seeds = this.generateSeedTeacherPointLogs();
      let hasNewSeed = false;
      for (const seed of seeds) {
        const exists = allLogs.some(
          (l) => l.user_id === seed.user_id && l.date === seed.date && l.activity_type === seed.activity_type
        );
        if (!exists) {
          allLogs.push(seed);
          hasNewSeed = true;
        }
      }
      if (hasNewSeed) {
        safeSetStorage(KEY, JSON.stringify(allLogs));
      }
    }

    if (userId === 'ALL') {
      return allLogs
        .filter((l) => l.activity_type !== 'BIOMETRIC_REDEEM')
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }

    return allLogs
      .filter((l) => l.user_id === userId)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  public async recordTeacherPoint(
    log: Omit<TeacherPointLog, 'id' | 'created_at'>,
    _token?: string
  ): Promise<TeacherPointLog> {
    const KEY = 'smart_absensi_teacher_point_history';
    let allLogs = await this.getTeacherPointHistory('ALL');

    if (
      log.replace_auto_zero_checkin &&
      (log.activity_type === 'CHECK_IN_ON_TIME' || log.activity_type === 'CHECK_IN_LATE')
    ) {
      allLogs = allLogs.filter(
        (l) =>
          !(
            l.user_id === log.user_id &&
            l.date === log.date &&
            l.activity_type === 'CHECK_IN_LATE' &&
            Number(l.points) === 0 &&
            (l.title?.includes('Otomatis Sistem') || l.description?.includes('0 Poin'))
          )
      );
    }

    const cleanIdempotencyKey = log.idempotency_key || `${log.user_id}:${log.date}:${log.activity_type}`;
    // Idempotency check: prevent duplicate point for the exact same user, date, and activity_type
    const existing = allLogs.find(
      (l) => (l.idempotency_key && l.idempotency_key === cleanIdempotencyKey) ||
             (l.user_id === log.user_id && l.date === log.date && l.activity_type === log.activity_type)
    );
    if (existing) {
      return existing;
    }

    const newLog: TeacherPointLog = {
      ...log,
      id: 'pt_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
      status: log.status || 'VALID',
      source: log.source || 'SYSTEM',
      occurred_at: log.occurred_at || log.date || new Date().toISOString(),
      idempotency_key: cleanIdempotencyKey,
      created_at: new Date().toISOString(),
    };

    allLogs.unshift(newLog);
    safeSetStorage(KEY, JSON.stringify(allLogs));

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('smart_absensi_points_updated', {
          detail: {
            userId: log.user_id,
            teacherName: log.teacher_name,
            points: log.points,
            activity_type: log.activity_type,
            title: log.title,
            description: log.description,
          },
        })
      );
    }

    return newLog;
  }

  public async redeemBiometricPoints(
    userId: string,
    _token?: string
  ): Promise<{ success: boolean; redeemedPoints: number; alreadyUnlocked?: boolean; data?: TeacherPointLog }> {
    const cleanUserId = String(userId || '').trim();
    if (!cleanUserId || cleanUserId === 'ALL') {
      throw new Error('ID pengguna tidak valid untuk penukaran poin.');
    }

    const KEY = 'smart_absensi_teacher_point_history';
    const ownLogs = await this.getTeacherPointHistory(cleanUserId);
    const gate = evaluateBiometricPointsGate({
      userId: cleanUserId,
      pointLogs: ownLogs,
    });

    if (gate.isUnlocked) {
      return { success: true, redeemedPoints: 0, alreadyUnlocked: true };
    }

    if (!gate.canRedeemFromAccumulation || gate.shortfallPoints <= 0) {
      throw new Error(
        `Akumulasi poin belum mencukupi (${gate.accumulatedBalance}/${gate.requiredPoints} poin).`
      );
    }

    const targetSource = `BIOMETRIC_MONTH:${gate.currentMonthWib}`;
    const idempotencyKey = `bio_redeem:${cleanUserId}:${gate.currentMonthWib}`;
    const existing = ownLogs.find(
      (l) =>
        l.status !== 'VOIDED' &&
        (l.idempotency_key === idempotencyKey ||
          (l.activity_type === 'BIOMETRIC_REDEEM' && l.source === targetSource))
    );
    if (existing) {
      return { success: true, redeemedPoints: 0, alreadyUnlocked: true, data: existing };
    }

    const allUsers = await this.getAllUsers('');
    const matchedUser = allUsers.find((u) => u.id === cleanUserId);
    const todayWib = getTodayDateInJakarta();
    const nowIso = new Date().toISOString();
    const monthLabel = formatIndonesianMonthLabel(gate.currentMonthWib);

    const newLog = await this.recordTeacherPoint({
      user_id: cleanUserId,
      teacher_name: matchedUser?.full_name || ownLogs[0]?.teacher_name || 'Guru',
      date: todayWib,
      occurred_at: nowIso,
      activity_type: 'BIOMETRIC_REDEEM',
      points: -gate.shortfallPoints,
      status: 'VALID',
      source: targetSource,
      idempotency_key: idempotencyKey,
      title: `Penukaran Poin Sidik Jari (${monthLabel})`,
      description: `Menukar ${gate.shortfallPoints} poin akumulasi untuk membuka akses presensi Sidik Jari HP bulan ${monthLabel}.`,
    });

    // Pastikan KEY ter-update bila sebelumnya kosong
    try {
      const saved = safeGetStorage(KEY);
      if (!saved) {
        const refreshed = await this.getTeacherPointHistory('ALL');
        safeSetStorage(KEY, JSON.stringify([...refreshed, newLog]));
      }
    } catch {}

    return {
      success: true,
      redeemedPoints: gate.shortfallPoints,
      alreadyUnlocked: false,
      data: newLog,
    };
  }

  public async getRegisteredTeachers(token?: string): Promise<UserProfile[]> {
    return this.getAllUsers(token || '');
  }

  public async voidTeacherPointLog(
    pointId: string,
    voidReason: string,
    _actorId?: string,
    _token?: string
  ): Promise<boolean> {
    const KEY = 'smart_absensi_teacher_point_history';
    const allLogs = await this.getTeacherPointHistory('ALL');
    const target = allLogs.find((l) => l.id === pointId);
    if (!target) return false;

    target.status = 'VOIDED';
    target.voided_at = new Date().toISOString();
    target.void_reason = voidReason || 'Dibatalkan oleh pengelola';

    safeSetStorage(KEY, JSON.stringify(allLogs));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('smart_absensi_points_updated', {
          detail: { pointId, voided: true },
        })
      );
    }
    return true;
  }

  public async getTeacherRewardDecision(
    period: string,
    _token?: string
  ): Promise<TeacherRewardDecision | null> {
    const key = `smart_absensi_reward_decision_${period.replace(/\s+/g, '_')}`;
    const raw = safeGetStorage(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  public async saveTeacherRewardDecision(
    decision: TeacherRewardDecision,
    _token?: string
  ): Promise<TeacherRewardDecision> {
    const key = `smart_absensi_reward_decision_${decision.period.replace(/\s+/g, '_')}`;
    const saved: TeacherRewardDecision = {
      ...decision,
      id: decision.id || 'rew_' + Date.now(),
      approved_at: decision.approved_at || new Date().toISOString(),
      created_at: decision.created_at || new Date().toISOString(),
    };
    safeSetStorage(key, JSON.stringify(saved));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('smart_absensi_reward_decision_updated', {
          detail: saved,
        })
      );
    }
    return saved;
  }

  public invalidateTeacherPointCache(_userId?: string): void {
    // No-op for mock provider (uses localStorage directly)
  }

  private generateSeedTeacherPointLogs(): TeacherPointLog[] {
    return getInitialSeedTeacherPointLogs();
  }

  // ============================================================================
  // SARANA DAN PRASARANA (SARPRAS) INVENTORY ENGINE
  // ============================================================================
  public async getInventorySarpras(_token?: string): Promise<InventorySarprasItem[]> {
    const raw = safeGetStorage('smart_absensi_sarpras_inventory');
    if (!raw) {
      safeSetStorage('smart_absensi_sarpras_inventory', JSON.stringify([]));
      return [];
    }
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        // Membersihkan jika masih ada sisa data dummy demo lama (sarpras_00x atau a0000000-...)
        const cleaned = parsed.filter(
          (item) =>
            item &&
            typeof item.id === 'string' &&
            !item.id.startsWith('sarpras_00') &&
            !item.id.startsWith('a0000000-')
        );
        if (cleaned.length !== parsed.length) {
          safeSetStorage('smart_absensi_sarpras_inventory', JSON.stringify(cleaned));
          return cleaned;
        }
        return parsed;
      }
    } catch {
      // Fallback
    }
    safeSetStorage('smart_absensi_sarpras_inventory', JSON.stringify([]));
    return [];
  }

  public async createInventorySarpras(dto: CreateInventorySarprasDTO, _token?: string): Promise<InventorySarprasItem> {
    const list = await this.getInventorySarpras();
    const activeUser = useAuthStore.getState().user;

    const newItem: InventorySarprasItem = {
      id: 'sarpras_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6),
      ruangan: dto.ruangan.trim(),
      nama_barang: dto.nama_barang.trim(),
      jumlah_total: Number(dto.jumlah_total) || 1,
      merek: dto.merek.trim(),
      tahun_perolehan: Number(dto.tahun_perolehan) || new Date().getFullYear(),
      kondisi: dto.kondisi,
      yang_harus_dibeli: String(dto.yang_harus_dibeli ?? '0').trim(),
      sumber_dana: dto.sumber_dana.trim(),
      keterangan: dto.keterangan ? dto.keterangan.trim() : undefined,
      created_by: dto.created_by || activeUser?.id || 'usr_guru_002',
      created_by_name: dto.created_by_name || activeUser?.full_name || 'Muhammad Iqbal Gustiawan, S.Pd., G.r',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const updated = [newItem, ...list];
    safeSetStorage('smart_absensi_sarpras_inventory', JSON.stringify(updated));
    return newItem;
  }

  public async updateInventorySarpras(id: string, dto: UpdateInventorySarprasDTO, _token?: string): Promise<boolean> {
    const list = await this.getInventorySarpras();
    const index = list.findIndex((item) => item.id === id);
    if (index === -1) return false;

    const target = list[index];
    list[index] = {
      ...target,
      ruangan: dto.ruangan !== undefined ? dto.ruangan.trim() : target.ruangan,
      nama_barang: dto.nama_barang !== undefined ? dto.nama_barang.trim() : target.nama_barang,
      jumlah_total: dto.jumlah_total !== undefined ? Number(dto.jumlah_total) : target.jumlah_total,
      merek: dto.merek !== undefined ? dto.merek.trim() : target.merek,
      tahun_perolehan: dto.tahun_perolehan !== undefined ? Number(dto.tahun_perolehan) : target.tahun_perolehan,
      kondisi: dto.kondisi !== undefined ? dto.kondisi : target.kondisi,
      yang_harus_dibeli: dto.yang_harus_dibeli !== undefined ? String(dto.yang_harus_dibeli).trim() : target.yang_harus_dibeli,
      sumber_dana: dto.sumber_dana !== undefined ? dto.sumber_dana.trim() : target.sumber_dana,
      keterangan: dto.keterangan !== undefined ? dto.keterangan.trim() : target.keterangan,
      updated_at: new Date().toISOString(),
    };

    safeSetStorage('smart_absensi_sarpras_inventory', JSON.stringify(list));
    return true;
  }

  public async deleteInventorySarpras(id: string, _token?: string): Promise<boolean> {
    const list = await this.getInventorySarpras();
    const filtered = list.filter((item) => item.id !== id);
    if (filtered.length === list.length) return false;

    safeSetStorage('smart_absensi_sarpras_inventory', JSON.stringify(filtered));
    return true;
  }

  // ─── EXAM CORRECTION & GRADING API (Koreksi Soal & Nilai Siswa) ───────────────

  public async getExamSessions(_token?: string): Promise<ExamSessionRecord[]> {
    const raw = safeGetStorage('smart_absensi_exam_sessions');
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.map((s: ExamSessionRecord) => ({
            ...s,
            school_level: resolveSchoolLevel(s.class_name, s.school_level),
            academic_year: resolveSessionAcademicYear(s.academic_year, s.session_name, s.created_at),
            scoring_config: normalizeScoringConfig(s.scoring_config, Array.isArray(s.answer_key) ? s.answer_key.length : 0),
          }));
        }
      } catch {
        // fallback
      }
    }
    return [];
  }

  public async getExamSessionById(sessionId: string, _token?: string): Promise<ExamSessionRecord | null> {
    const sessions = await this.getExamSessions();
    return sessions.find((s) => s.id === sessionId) || null;
  }

  public async saveExamSession(dto: CreateExamSessionDTO, _token?: string): Promise<ExamSessionRecord> {
    const sessions = await this.getExamSessions();
    const existingIndex = dto.id ? sessions.findIndex((s) => s.id === dto.id) : -1;

    const record: ExamSessionRecord = {
      id: dto.id || `sess_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      session_name: (dto.session_name || '').trim(),
      teacher: (dto.teacher || 'Guru Pengampu').trim(),
      subject: (dto.subject || '').trim(),
      class_name: (dto.class_name || '').trim(),
      school_level: resolveSchoolLevel(dto.class_name, dto.school_level),
      answer_key: dto.answer_key || [],
      student_list: dto.student_list || [],
      scoring_config: normalizeScoringConfig(dto.scoring_config, (dto.answer_key || []).length),
      exam_type: dto.exam_type || 'Harian',
      academic_year: resolveSessionAcademicYear(dto.academic_year, dto.session_name),
      semester: dto.semester || 'Ganjil',
      kkm: dto.kkm || 75,
      created_at: existingIndex >= 0 ? sessions[existingIndex].created_at : new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (existingIndex >= 0) {
      sessions[existingIndex] = record;
    } else {
      sessions.unshift(record);
    }

    safeSetStorage('smart_absensi_exam_sessions', JSON.stringify(sessions));
    return record;
  }

  public async deleteExamSession(sessionId: string, _token?: string): Promise<boolean> {
    const sessions = await this.getExamSessions();
    const filtered = sessions.filter((s) => s.id !== sessionId);
    safeSetStorage('smart_absensi_exam_sessions', JSON.stringify(filtered));

    // Also remove associated student grades
    const allStudentsRaw = safeGetStorage('smart_absensi_graded_students');
    if (allStudentsRaw) {
      try {
        const allStudents: GradedStudentScoreRecord[] = JSON.parse(allStudentsRaw);
        const filteredStudents = allStudents.filter((s) => s.session_id !== sessionId);
        safeSetStorage('smart_absensi_graded_students', JSON.stringify(filteredStudents));
      } catch {
        // ignore
      }
    }
    return true;
  }

  public async getExamSessionProgressSummary(
    sessionIds: string[],
    _token?: string,
    _forceRefresh = false
  ): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    if (!Array.isArray(sessionIds) || sessionIds.length === 0) return counts;
    const wanted = new Set(sessionIds);
    wanted.forEach((sid) => {
      counts[sid] = 0;
    });
    const raw = safeGetStorage('smart_absensi_graded_students');
    if (raw) {
      try {
        const all: GradedStudentScoreRecord[] = JSON.parse(raw);
        if (Array.isArray(all)) {
          all.forEach((s) => {
            if ((s as any)?.is_deleted === true) return;
            if (s.session_id && wanted.has(s.session_id)) {
              counts[s.session_id] = (counts[s.session_id] || 0) + 1;
            }
          });
        }
      } catch {
        // ignore parse error
      }
    }
    return counts;
  }

  public async getGradedStudents(sessionId: string, _token?: string): Promise<GradedStudentScoreRecord[]> {
    const raw = safeGetStorage('smart_absensi_graded_students');
    if (raw) {
      try {
        const all: GradedStudentScoreRecord[] = JSON.parse(raw);
        if (Array.isArray(all)) {
          return all.filter((s) => s.session_id === sessionId);
        }
      } catch {
        // ignore
      }
    }
    return [];
  }

  public async saveGradedStudent(dto: SaveGradedStudentDTO, _token?: string): Promise<GradedStudentScoreRecord> {
    const raw = safeGetStorage('smart_absensi_graded_students');
    let all: GradedStudentScoreRecord[] = [];
    if (raw) {
      try {
        all = JSON.parse(raw);
        if (!Array.isArray(all)) all = [];
      } catch {
        all = [];
      }
    }

    // Match student primarily by student_user_id or id to prevent colliding identical names
    const existingIndex = all.findIndex((s) => {
      if (s.session_id !== dto.session_id) return false;
      if (dto.student_user_id && s.student_user_id && s.student_user_id === dto.student_user_id) return true;
      if (dto.id && s.id === dto.id) return true;
      if (!dto.student_user_id && !dto.id) {
        return s.name.trim().toLowerCase() === dto.name.trim().toLowerCase();
      }
      return false;
    });

    const existing = existingIndex >= 0 ? all[existingIndex] : null;

    // Optimistic Concurrency Control (OCC)
    if (existing && dto.expected_revision !== undefined && existing.revision !== undefined && existing.revision !== dto.expected_revision) {
      throw new Error(
        `CONCURRENCY_CONFLICT: Data siswa ${existing.name} telah diperbarui oleh pengguna lain (revisi saat ini ${existing.revision}, dikirim ${dto.expected_revision}). Silakan muat ulang.`
      );
    }

    const currentRev = (existing?.revision || 0) + 1;
    const finalScore = Math.max(0, Math.min(100, dto.final_score));

    const record: GradedStudentScoreRecord = {
      id: dto.id || existing?.id || `stu_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      session_id: dto.session_id,
      student_user_id: dto.student_user_id || existing?.student_user_id || dto.id || `std_${Date.now()}`,
      name: dto.name.trim(),
      mcq_answers: (dto.mcq_answers || {}) as Record<number, string>,
      essay_scores: dto.essay_scores || [],
      mcq_score: Math.max(0, Math.min(100, dto.mcq_score ?? 0)),
      essay_score: Math.max(0, Math.min(100, dto.essay_score ?? 0)),
      final_score: finalScore,
      original_score: finalScore,
      csi: Math.max(0, Math.min(100, dto.csi ?? 0)),
      lps: Math.max(0, Math.min(100, dto.lps ?? 0)),
      correct: dto.correct ?? 0,
      wrong: dto.wrong ?? 0,
      remedial_status: finalScore >= 75 ? 'PASSED' : 'NONE',
      is_deleted: false,
      source: dto.source || 'MANUAL_ENTRY',
      revision: currentRev,
      created_at: existing ? existing.created_at : new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (existingIndex >= 0) {
      all[existingIndex] = record;
    } else {
      all.push(record);
    }

    safeSetStorage('smart_absensi_graded_students', JSON.stringify(all));
    return record;
  }

  public async batchSaveGradedStudents(dto: BatchSaveGradesDTO, _token?: string): Promise<BatchSaveGradesResult> {
    if (!dto.items || !Array.isArray(dto.items)) {
      throw new Error('INVALID_PAYLOAD: items wajib berupa array.');
    }
    if (dto.items.length > 100) {
      throw new Error(`BATCH_LIMIT_EXCEEDED: Maksimal 100 siswa per transaksi batch (diterima: ${dto.items.length}).`);
    }

    // Pre-validate all items before any mutation
    for (let i = 0; i < dto.items.length; i++) {
      const item = dto.items[i];
      if (!item.name || !item.name.trim()) {
        throw new Error(`INVALID_ROW: Baris ke-${i + 1} tidak memiliki nama siswa.`);
      }
      if (item.final_score < 0 || item.final_score > 100) {
        throw new Error(`INVALID_SCORE: Nilai siswa "${item.name}" harus berada di antara 0 dan 100 (diterima: ${item.final_score}).`);
      }
    }

    const results: GradedStudentScoreRecord[] = [];
    for (const item of dto.items) {
      const saved = await this.saveGradedStudent({
        ...item,
        session_id: dto.session_id,
        source: item.source || dto.source || 'IMPORT_EXCEL',
      });
      results.push(saved);
    }

    return {
      success: true,
      total_processed: results.length,
      results,
    };
  }

  public async deleteGradedStudent(studentId: string, _token?: string): Promise<boolean> {
    const raw = safeGetStorage('smart_absensi_graded_students');
    if (!raw) return true;
    try {
      const all: GradedStudentScoreRecord[] = JSON.parse(raw);
      if (Array.isArray(all)) {
        const filtered = all.filter((s) => s.id !== studentId);
        safeSetStorage('smart_absensi_graded_students', JSON.stringify(filtered));
      }
    } catch {
      // ignore
    }
    return true;
  }

  public async syncScoresToGradeMaster(
    dto: SyncScoresToGradeMasterDTO,
    _token?: string
  ): Promise<SyncScoresToGradeMasterResult> {
    const cleanClass = dto.className?.trim() || '';
    const cleanSubject = dto.subject?.trim() || '';
    const cleanYear = normalizeAcademicYearString(dto.academicYear || '2026/2027') || '2026/2027';
    const examType = (dto.examType || 'HARIAN').trim().toUpperCase();
    const teacherName = dto.teacherName?.trim() || 'Guru Pengampu';
    const kkm = Number(dto.kkm) || 75;
    const scores = dto.scores || [];

    if (!cleanClass || !cleanSubject) {
      throw new Error('PARAMETER_INVALID: className dan subject wajib diisi untuk sinkronisasi GradeMaster.');
    }

    if (scores.length === 0) {
      return { success: true, count: 0, message: 'Tidak ada data nilai yang dikirim.' };
    }

    // 1. Sessions handling in mock storage
    const rawSessions = safeGetStorage('smart_absensi_exam_sessions');
    let allSessions: ExamSessionRecord[] = [];
    if (rawSessions) {
      try {
        allSessions = JSON.parse(rawSessions);
        if (!Array.isArray(allSessions)) allSessions = [];
      } catch {
        allSessions = [];
      }
    }

    const sessionName = `${examType} - ${cleanSubject} - ${cleanClass} (${cleanYear})`;
    let session = allSessions.find(
      (s) =>
        (s.class_name.trim().toUpperCase() === cleanClass.toUpperCase() &&
          s.subject.trim().toUpperCase() === cleanSubject.toUpperCase() &&
          s.academic_year === cleanYear &&
          (s.exam_type || '').toUpperCase() === examType) ||
        s.session_name === sessionName
    );

    const studentNames = scores.map((s) => s.studentName.trim());

    if (session) {
      session.is_public = true;
      const existingList = Array.isArray(session.student_list) ? session.student_list : [];
      studentNames.forEach((n) => {
        if (!existingList.includes(n)) existingList.push(n);
      });
      session.student_list = existingList;
      session.updated_at = new Date().toISOString();
    } else {
      session = {
        id: `sess_gm_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        session_name: sessionName,
        teacher: teacherName,
        subject: cleanSubject,
        class_name: cleanClass,
        class_code: normalizeClassCode(cleanClass),
        school_level: resolveSchoolLevel(cleanClass),
        academic_year: cleanYear,
        exam_type: examType,
        semester: 'Ganjil',
        kkm: kkm,
        is_public: true,
        answer_key: [],
        student_list: studentNames,
        scoring_config: { format: 'PG_AND_ESSAY', pgWeight: 0.7, essayWeight: 0.3, essayMaxScore: 20, essayCount: 5 },
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      allSessions.unshift(session);
    }

    safeSetStorage('smart_absensi_exam_sessions', JSON.stringify(allSessions));

    // 2. Graded students handling
    const rawGraded = safeGetStorage('smart_absensi_graded_students');
    let allGraded: GradedStudentScoreRecord[] = [];
    if (rawGraded) {
      try {
        allGraded = JSON.parse(rawGraded);
        if (!Array.isArray(allGraded)) allGraded = [];
      } catch {
        allGraded = [];
      }
    }

    const sessionId = session.id;

    for (let i = 0; i < scores.length; i++) {
      const item = scores[i];
      const cleanStudentName = item.studentName.trim();
      const finalScore = Number(item.score);
      const remedialStatus = finalScore >= kkm ? 'PASSED' : 'NONE';

      const existingIdx = allGraded.findIndex(
        (g) => g.session_id === sessionId && g.name.trim().toLowerCase() === cleanStudentName.toLowerCase()
      );

      if (existingIdx >= 0) {
        allGraded[existingIdx] = {
          ...allGraded[existingIdx],
          name: cleanStudentName,
          final_score: finalScore,
          original_score: finalScore,
          mcq_score: finalScore,
          essay_score: 0,
          remedial_status: remedialStatus,
          is_deleted: false,
          updated_at: new Date().toISOString(),
        };
      } else {
        const studentRecord: GradedStudentScoreRecord = {
          id: `stu_gm_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 6)}`,
          session_id: sessionId,
          student_user_id: `std_${normalizeClassCode(cleanClass).toLowerCase()}_${Date.now()}_${i}`,
          name: cleanStudentName,
          mcq_answers: {},
          essay_scores: [],
          mcq_score: finalScore,
          essay_score: 0,
          final_score: finalScore,
          original_score: finalScore,
          csi: 100,
          lps: finalScore,
          correct: 0,
          wrong: 0,
          remedial_status: remedialStatus,
          is_deleted: false,
          source: 'GRADEMASTER_SYNC',
          revision: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        allGraded.push(studentRecord);
      }
    }

    safeSetStorage('smart_absensi_graded_students', JSON.stringify(allGraded));

    return {
      success: true,
      count: scores.length,
      sessionId: sessionId,
      message: `Berhasil menyinkronkan ${scores.length} nilai siswa ke GradeMaster (${cleanClass}).`,
    };
  }

  public async syncBehaviorsToGradeMaster(
    dto: SyncBehaviorsToGradeMasterDTO,
    _token?: string
  ): Promise<SyncBehaviorsToGradeMasterResult> {
    const cleanClass = dto.className?.trim() || '';
    const cleanYear = normalizeAcademicYearString(dto.academicYear || '2026/2027') || '2026/2027';
    const behaviors = dto.behaviors || [];

    if (!cleanClass) {
      throw new Error('PARAMETER_INVALID: className wajib diisi untuk sinkronisasi sikap GradeMaster.');
    }

    if (behaviors.length === 0) {
      return { success: true, count: 0, message: 'Tidak ada data catatan sikap yang dikirim.' };
    }

    for (const b of behaviors) {
      await this.recordStudentBehavior({
        studentName: b.studentName.trim(),
        className: cleanClass,
        academicYear: cleanYear,
        type: b.type,
        points: Math.abs(b.pointsDelta),
        reason: b.reason,
        violationDate: b.date,
        teacherName: dto.teacherName || 'Guru Pengampu',
      });
    }

    return {
      success: true,
      count: behaviors.length,
      message: `Berhasil menyinkronkan ${behaviors.length} catatan sikap siswa ke GradeMaster (${cleanClass}).`,
    };
  }

  // ─── HOMEROOM & STUDENT CONTINUATION PLANS API ───────────────────────────

  public async getHomeroomOverview(
    token: string,
    className?: string,
    academicYear: string = '2026/2027'
  ): Promise<HomeroomOverview> {
    const targetClass = className || '9A';
    const students = await this.getHomeroomStudents(token, targetClass, academicYear);
    const totalStudents = students.length;

    let draft = 0;
    let submitted = 0;
    let pendingVerification = 0;
    let verified = 0;
    let needsRevision = 0;
    let parentAgreed = 0;

    students.forEach((s) => {
      const st = s.plan.status;
      if (st === 'verified') verified++;
      else if (st === 'needs_revision') needsRevision++;
      else if (st === 'submitted') submitted++;
      else if (st === 'pending_verification') pendingVerification++;
      else draft++;

      if (s.plan.parentAgreement) parentAgreed++;
    });

    const completionRate = totalStudents > 0 ? Math.round((verified / totalStudents) * 100) : 0;
    const authUser = useAuthStore.getState().user;

    return {
      teacherId: authUser?.id || 'usr_guru_001',
      teacherName: authUser?.full_name || 'Wali Kelas 9',
      teacherRole: authUser?.role || 'GURU',
      assignedClass: targetClass,
      academicYear,
      targetGraduationYear: 2027,
      totalStudents,
      completionRate,
      stats: {
        draft,
        submitted,
        pendingVerification,
        verified,
        needsRevision,
        parentAgreed,
      },
    };
  }

  public async getHomeroomStudents(
    _token: string,
    className?: string,
    academicYear: string = '2026/2027'
  ): Promise<HomeroomStudentItem[]> {
    const targetClass = className || '9A';

    // 1. Ambil data siswa aktif untuk tahun ajaran 2026/2027 dari store / StudentRepository
    const allStudents = await this.getStudents();
    let classStudents = allStudents.filter(
      (s) =>
        (s.academicYear === academicYear || !s.academicYear) &&
        (targetClass === 'ALL' || areClassCodesEqual(s.className, targetClass))
    );

    // Jika direktori siswa kosong, sinkronkan dari daftar siswa resmi Tahun Ajaran 2026/2027
    if (classStudents.length === 0) {
      if (targetClass === '9A' || targetClass === 'ALL') {
        const { ExamAdministrativeDocsService } = await import('../services/exam-administrative-docs.service');
        const default9A = ExamAdministrativeDocsService.OFFICIAL_SMP_ROOM_3_STUDENTS.map((s, idx) => ({
          id: `std_9a_${idx + 1}`,
          nis: `260${String(idx + 1).padStart(2, '0')}`,
          nisn: `00811122${String(idx + 1).padStart(2, '0')}`,
          fullName: s.fullName,
          className: '9A',
          academicYear,
          gender: s.gender as 'L' | 'P',
          cardStatus: 'ACTIVE' as const,
          attendanceRate: 100,
        }));
        classStudents = [...classStudents, ...default9A];
      }
      if (targetClass === '9B' || targetClass === 'ALL') {
        const { ExamAdministrativeDocsService } = await import('../services/exam-administrative-docs.service');
        const default9B = ExamAdministrativeDocsService.OFFICIAL_SMP_ROOM_4_STUDENTS.map((s, idx) => ({
          id: `std_9b_${idx + 1}`,
          nis: `260${String(idx + 20).padStart(2, '0')}`,
          nisn: `00811123${String(idx + 1).padStart(2, '0')}`,
          fullName: s.fullName,
          className: '9B',
          academicYear,
          gender: s.gender as 'L' | 'P',
          cardStatus: 'ACTIVE' as const,
          attendanceRate: 100,
        }));
        classStudents = [...classStudents, ...default9B];
      }
    }

    // 2. Ambil rencana studi yang tersimpan di storage untuk Tahun Ajaran 2026/2027
    const plansKey = `smart_absensi_homeroom_plans_${academicYear.replace('/', '_')}`;
    let savedPlans: Record<string, any> = {};
    try {
      const raw = safeGetStorage(plansKey);
      if (raw) savedPlans = JSON.parse(raw);
    } catch {
      // ignore
    }

    // 3. Mapping siswa: jika data belum ada, KOSONGKAN TERLEBIH DAHULU
    return classStudents.map((s) => {
      const saved = savedPlans[s.id];
      if (saved && saved.plan) {
        return {
          id: s.id,
          nis: (s as any).nis || null,
          nisn: s.nisn || null,
          fullName: s.fullName,
          className: s.className,
          gender: s.gender || null,
          photoUrl: (s as any).photoUrl || null,
          plan: saved.plan,
        };
      }

      // Default: DATA BELUM ADA -> KOSONGKAN TERLEBIH DAHULU
      return {
        id: s.id,
        nis: (s as any).nis || null,
        nisn: s.nisn || null,
        fullName: s.fullName,
        className: s.className,
        gender: s.gender || null,
        photoUrl: (s as any).photoUrl || null,
        plan: {
          id: null,
          continuationType: 'BELUM_MENENTUKAN',
          status: 'draft',
          parentAgreement: false,
          submittedAt: null,
          verifiedAt: null,
          revisionNote: null,
          firstChoice: null,
        },
      };
    });
  }

  public async getStudentPlanDetail(
    studentId: string,
    token: string,
    academicYear: string = '2026/2027'
  ): Promise<StudentPlanDetail> {
    const plansKey = `smart_absensi_homeroom_plans_${academicYear.replace('/', '_')}`;
    let savedPlans: Record<string, any> = {};
    try {
      const raw = safeGetStorage(plansKey);
      if (raw) savedPlans = JSON.parse(raw);
    } catch {
      // ignore
    }

    // Cari info siswa dari getHomeroomStudents
    const students = await this.getHomeroomStudents(token, 'ALL', academicYear);
    const foundStudent = students.find((s) => s.id === studentId);

    const saved = savedPlans[studentId];
    if (saved) {
      return {
        student: {
          id: studentId,
          nis: foundStudent?.nis || '26001',
          nisn: foundStudent?.nisn || null,
          fullName: foundStudent?.fullName || 'Siswa',
          className: foundStudent?.className || '9A',
          gender: foundStudent?.gender || null,
          photoUrl: foundStudent?.photoUrl || null,
        },
        plan: saved.plan,
        choices: saved.choices || [],
        interests: saved.interests || [],
        achievements: saved.achievements || [],
        documents: saved.documents || [],
        verificationLogs: saved.verificationLogs || [],
      };
    }

    // JIKA DATA BELUM ADA -> KOSONGKAN TERLEBIH DAHULU
    return {
      student: {
        id: studentId,
        nis: foundStudent?.nis || null,
        nisn: foundStudent?.nisn || null,
        fullName: foundStudent?.fullName || 'Siswa Kelas 9',
        className: foundStudent?.className || '9A',
        gender: foundStudent?.gender || null,
        photoUrl: foundStudent?.photoUrl || null,
      },
      plan: null, // KOSONG!
      choices: [],
      interests: [],
      achievements: [],
      documents: [],
      verificationLogs: [],
    };
  }

  public async saveStudentPlan(dto: SaveStudentPlanDTO, _token: string): Promise<SaveStudentPlanResult> {
    const academicYear = dto.academicYear || '2026/2027';
    const plansKey = `smart_absensi_homeroom_plans_${academicYear.replace('/', '_')}`;
    let savedPlans: Record<string, any> = {};
    try {
      const raw = safeGetStorage(plansKey);
      if (raw) savedPlans = JSON.parse(raw);
    } catch {
      // ignore
    }

    const planId = `plan_${dto.studentId}_${Date.now()}`;
    const firstChoice = dto.choices && dto.choices.length > 0 ? dto.choices[0] : null;

    savedPlans[dto.studentId] = {
      plan: {
        id: planId,
        academicYear,
        graduationYear: dto.graduationYear || 2027,
        continuationType: dto.continuationType,
        status: dto.status || 'draft',
        parentAgreement: Boolean(dto.parentAgreement),
        submittedAt: new Date().toISOString(),
        verifiedAt: dto.status === 'verified' ? new Date().toISOString() : null,
        verifiedByName: dto.status === 'verified' ? 'Wali Kelas 9' : null,
        revisionNote: null,
        firstChoice: firstChoice
          ? {
              schoolName: firstChoice.schoolName,
              schoolType: firstChoice.schoolType,
              majorName: firstChoice.majorName || null,
            }
          : null,
      },
      choices: dto.choices.map((c, i) => ({
        id: `choice_${dto.studentId}_${i + 1}`,
        priority: c.priority || i + 1,
        schoolName: c.schoolName,
        schoolType: c.schoolType || 'SMA',
        majorName: c.majorName || null,
        registrationTrack: c.registrationTrack || null,
        notes: c.notes || null,
      })),
      interests: (dto.interests || []).map((it, i) => ({
        id: `interest_${dto.studentId}_${i + 1}`,
        interestField: it.interestField,
        careerGoal: it.careerGoal || null,
        reason: it.reason || null,
      })),
      achievements: [],
      documents: [],
      verificationLogs: [
        {
          id: `log_${Date.now()}`,
          action: dto.status === 'verified' ? 'VERIFIED' : 'DRAFT_UPDATED',
          performedByType: 'TEACHER',
          performedByUserId: useAuthStore.getState().user?.id || 'usr_guru_001',
          actorName: useAuthStore.getState().user?.full_name || 'Wali Kelas',
          note: dto.notes || 'Data rencana studi diperbarui.',
          createdAt: new Date().toISOString(),
        },
      ],
    };

    safeSetStorage(plansKey, JSON.stringify(savedPlans));
    return {
      success: true,
      message: 'Rencana studi siswa Tahun Ajaran 2026/2027 berhasil disimpan.',
      planId,
    };
  }

  public async verifyStudentPlan(dto: VerifyPlanDTO, _token: string): Promise<VerifyPlanResult> {
    const academicYear = '2026/2027';
    const plansKey = `smart_absensi_homeroom_plans_${academicYear.replace('/', '_')}`;
    try {
      const raw = safeGetStorage(plansKey);
      if (raw) {
        const savedPlans = JSON.parse(raw);
        for (const stdId of Object.keys(savedPlans)) {
          if (savedPlans[stdId]?.plan?.id === dto.plan_id) {
            savedPlans[stdId].plan.status = dto.decision;
            if (dto.decision === 'verified') {
              savedPlans[stdId].plan.verifiedAt = new Date().toISOString();
              savedPlans[stdId].plan.verifiedByName = 'Wali Kelas 9';
              savedPlans[stdId].plan.revisionNote = null;
            } else {
              savedPlans[stdId].plan.revisionNote = dto.notes || 'Perlu perbaikan';
            }
            safeSetStorage(plansKey, JSON.stringify(savedPlans));
            break;
          }
        }
      }
    } catch {
      // ignore
    }

    return {
      success: true,
      message: dto.decision === 'verified'
        ? 'Rencana pendidikan lanjutan siswa berhasil disetujui.'
        : 'Catatan revisi berhasil dikirim ke siswa.',
      result: {
        plan_id: dto.plan_id,
        decision: dto.decision,
        verified_at: new Date().toISOString(),
      },
    };
  }

  public async getHomeroomDocumentUrl(_documentId: string, _token: string): Promise<string> {
    return 'https://example.com/mock-student-documents/sample-verification-doc.pdf?signed=mock_token_signature&expires=900';
  }

  public async getHomeroomClassProgress(
    className: string,
    academicYear: string = '2026/2027',
    _token?: string
  ): Promise<HomeroomClassProgressSummary> {
    const targetClass = !className || className === 'ALL' ? 'ALL' : normalizeClassCode(className);
    let allStudents = await this.getStudents(_token);
    if (allStudents.length === 0) {
      const fallbackRoster = await this.getHomeroomStudents(_token || 'mock_token', 'ALL', academicYear);
      allStudents = fallbackRoster.map((item) => ({
        id: item.id,
        nisn: item.nisn || item.nis || '',
        fullName: item.fullName,
        className: item.className,
        academicYear,
        gender: item.gender === 'P' ? ('P' as const) : ('L' as const),
        photoUrl: item.photoUrl || undefined,
        cardStatus: 'ACTIVE' as const,
        attendanceRate: 100,
      }));
    }
    const availableClasses = Array.from(
      new Set(allStudents.map((s) => normalizeClassCode(s.className)).filter(Boolean))
    ).sort();
    const effectiveClass =
      targetClass === 'ALL'
        ? 'ALL'
        : availableClasses.includes(targetClass)
        ? targetClass
        : availableClasses[0] || targetClass;

    const classStudents =
      effectiveClass === 'ALL'
        ? allStudents
        : allStudents.filter((s) => isClassCodeCompatible(s.className, effectiveClass));

    const allSessions = await this.getExamSessions(_token);
    const classSessions = allSessions.filter(
      (s) => effectiveClass === 'ALL' || isClassCodeCompatible(s.class_name, effectiveClass)
    );
    const gradedBySession: Record<string, GradedStudentScoreRecord[]> = {};
    for (const sess of classSessions) {
      gradedBySession[sess.id] = await this.getGradedStudents(sess.id, _token);
    }

    const behaviors = await this.getStudentBehaviors(undefined, academicYear, _token);
    const filteredBehaviors = behaviors
      .filter((b) => effectiveClass === 'ALL' || isClassCodeCompatible(b.class_name, effectiveClass))
      .map((b) => ({
        id: b.id,
        student_name: b.student_name,
        class_name: b.class_name,
        total_points: b.total_points,
        points_used_today: b.points_used_today,
        behavior_logs: b.behavior_logs,
      }));

    const counselingRecords = await this.getCounselingRecords(
      effectiveClass === 'ALL' ? undefined : { className: effectiveClass },
      _token
    );

    const activeUser = useAuthStore.getState().user;
    return buildHomeroomClassProgress({
      assignedClass: effectiveClass,
      availableClasses: availableClasses.length > 0 ? availableClasses : ['7', '8A', '8B', '9A', '9B', 'SMA'],
      academicYear,
      teacherName: activeUser?.full_name || 'Wali Kelas',
      students: classStudents,
      sessions: classSessions,
      gradedStudentsBySession: gradedBySession,
      toren2Behaviors: filteredBehaviors,
      toren1Behaviors: filteredBehaviors,
      counselingRecords,
      nawasenaConnected: true,
    });
  }

  public async getStudentRoomSnapshot(
    className: string = 'ALL',
    academicYear: string = '2026/2027',
    _token?: string
  ): Promise<StudentRoomSnapshot> {
    const requestedClass = !className || className === 'ALL' ? 'ALL' : normalizeClassCode(className);
    const summary = await this.getHomeroomClassProgress(requestedClass, academicYear, _token);
    const topStudents = [...summary.students]
      .sort((a, b) => b.nawasenaPoints - a.nawasenaPoints || (b.averageScore ?? 0) - (a.averageScore ?? 0))
      .slice(0, 10)
      .map((s) => ({
        studentId: s.studentId,
        fullName: s.fullName,
        className: s.className,
        avatarUrl: s.avatarUrl,
        nawasenaPoints: s.nawasenaPoints,
        averageScore: s.averageScore,
        syncedWithNawasena: s.syncedWithNawasena,
      }));

    return {
      academicYear: summary.academicYear,
      availableClasses: summary.availableClasses,
      selectedClass: summary.assignedClass,
      nawasenaUrl: summary.nawasenaUrl,
      nawasenaConnected: summary.nawasenaConnected,
      totalStudents: summary.totalStudents,
      nawasenaSyncedCount: summary.nawasenaSyncedCount,
      publicCounselingCount: summary.students.reduce((acc, s) => acc + s.publicToNawasenaCount, 0),
      topStudents,
      students: summary.students,
    };
  }

  // Exam Committee & Cross-Device Synchronization API (Mock Provider)
  private mockExamCommittees = new Map<string, ExamCommitteeMember[]>();
  private mockExamSchedules = new Map<string, ExamScheduleData>();

  public async getExamCommitteeMembers(academicYear?: string, _token?: string): Promise<ExamCommitteeMember[]> {
    const targetYear = academicYear || '2026/2027';
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('smart_absensi_exam_committee');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            return parsed.filter((m: ExamCommitteeMember) => !targetYear || m.academicYear === targetYear);
          }
        }
      }
    } catch {}
    return this.mockExamCommittees.get(targetYear) || [];
  }

  public async saveExamCommitteeMembers(
    members: ExamCommitteeMember[],
    academicYear?: string,
    _token?: string
  ): Promise<boolean> {
    const targetYear = academicYear || '2026/2027';
    this.mockExamCommittees.set(targetYear, members);
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('smart_absensi_exam_committee');
        let all: ExamCommitteeMember[] = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(all)) all = [];
        all = all.filter((m) => m.academicYear !== targetYear);
        all.push(...members);
        localStorage.setItem('smart_absensi_exam_committee', JSON.stringify(all));
      }
    } catch {}
    return true;
  }

  public async getExamSchedule(academicYear: string, examType: string, _token?: string, level?: 'SMP' | 'SMA'): Promise<ExamScheduleData | null> {
    const levelSuffix = level ? `_${level.toLowerCase()}` : '';
    const key = `${academicYear}_${examType}${levelSuffix}`.replace(/[^\w]/g, '_');
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(`smart_absensi_exam_schedule_${key}`);
        if (raw) return JSON.parse(raw);
        // Fallback to non-suffixed legacy key if SMP
        if (level === 'SMP') {
          const legacyKey = `${academicYear}_${examType}`.replace(/[^\w]/g, '_');
          const legacyRaw = localStorage.getItem(`smart_absensi_exam_schedule_${legacyKey}`);
          if (legacyRaw) return JSON.parse(legacyRaw);
        }
      }
    } catch {}
    return this.mockExamSchedules.get(key) || (level === 'SMP' ? this.mockExamSchedules.get(`${academicYear}_${examType}`.replace(/[^\w]/g, '_')) : null) || null;
  }

  public async saveExamSchedule(schedule: ExamScheduleData, _token?: string, level?: 'SMP' | 'SMA'): Promise<boolean> {
    const effectiveLevel = level || schedule.config.educationLevel || schedule.educationLevel;
    const levelSuffix = effectiveLevel ? `_${effectiveLevel.toLowerCase()}` : '';
    const key = `${schedule.config.academicYear}_${schedule.config.examType}${levelSuffix}`.replace(/[^\w]/g, '_');
    this.mockExamSchedules.set(key, schedule);
    if (effectiveLevel === 'SMP') {
      const legacyKey = `${schedule.config.academicYear}_${schedule.config.examType}`.replace(/[^\w]/g, '_');
      this.mockExamSchedules.set(legacyKey, schedule);
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(`smart_absensi_exam_schedule_${key}`, JSON.stringify(schedule));
        if (effectiveLevel === 'SMP') {
          const legacyKey = `${schedule.config.academicYear}_${schedule.config.examType}`.replace(/[^\w]/g, '_');
          localStorage.setItem(`smart_absensi_exam_schedule_${legacyKey}`, JSON.stringify(schedule));
        }
      }
    } catch {}
    return true;
  }

  public async deleteExamSchedule(academicYear: string, examType: string, _token?: string, level?: 'SMP' | 'SMA'): Promise<boolean> {
    const levelSuffix = level ? `_${level.toLowerCase()}` : '';
    const key = `${academicYear}_${examType}${levelSuffix}`.replace(/[^\w]/g, '_');
    this.mockExamSchedules.delete(key);
    if (level === 'SMP' || !level) {
      const legacyKey = `${academicYear}_${examType}`.replace(/[^\w]/g, '_');
      this.mockExamSchedules.delete(legacyKey);
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(`smart_absensi_exam_schedule_${key}`);
        if (level === 'SMP' || !level) {
          const legacyKey = `${academicYear}_${examType}`.replace(/[^\w]/g, '_');
          localStorage.removeItem(`smart_absensi_exam_schedule_${legacyKey}`);
        }
        if (!level) {
          localStorage.removeItem(`smart_absensi_exam_schedule_${academicYear}_${examType}_smp`.replace(/[^\w]/g, '_'));
          localStorage.removeItem(`smart_absensi_exam_schedule_${academicYear}_${examType}_sma`.replace(/[^\w]/g, '_'));
        }
      }
    } catch {}
    return true;
  }

  // ── Exam Period Active & Expiration Status API (Mock) ────────────────────
  private mockExamPeriodSettings = new Map<string, ExamPeriodSettings>();

  public async getExamPeriodSettings(academicYear?: string, _token?: string): Promise<ExamPeriodSettings | null> {
    const targetYear = academicYear || '2026/2027';
    const cleanYear = targetYear.replace(/[^\w]/g, '_');
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(`smart_absensi_exam_period_${cleanYear}`);
        if (raw) return JSON.parse(raw);
        const globalRaw = localStorage.getItem('smart_absensi_exam_period_settings');
        if (globalRaw) {
          const parsed = JSON.parse(globalRaw);
          if (!targetYear || parsed.academicYear === targetYear) return parsed;
        }
      }
    } catch {}
    return this.mockExamPeriodSettings.get(cleanYear) || null;
  }

  public async saveExamPeriodSettings(settings: ExamPeriodSettings, _token?: string): Promise<boolean> {
    const cleanYear = (settings.academicYear || '2026/2027').replace(/[^\w]/g, '_');
    this.mockExamPeriodSettings.set(cleanYear, settings);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(`smart_absensi_exam_period_${cleanYear}`, JSON.stringify(settings));
        localStorage.setItem('smart_absensi_exam_period_settings', JSON.stringify(settings));
      }
    } catch {}
    return true;
  }

  // ── Oral Exam Examiner Assignments & Sessions API (Mock In-Memory, Zero localStorage) ──
  private mockOralExamAssignments = new Map<string, OralExamAssignment[]>();
  private mockOralExamSessions = new Map<string, OralExamSession>();

  public async getOralExamAssignments(academicYear?: string, _token?: string): Promise<OralExamAssignment[] | null> {
    const targetYear = academicYear || '2026/2027';
    const cleanYear = targetYear.replace(/[^\w]/g, '_');
    return this.mockOralExamAssignments.get(cleanYear) || null;
  }

  public async saveOralExamAssignments(
    assignments: OralExamAssignment[],
    academicYear?: string,
    _token?: string
  ): Promise<boolean> {
    const targetYear = academicYear || '2026/2027';
    const cleanYear = targetYear.replace(/[^\w]/g, '_');
    this.mockOralExamAssignments.set(cleanYear, assignments);
    return true;
  }

  public async getOralExamSessions(academicYear?: string, _token?: string): Promise<OralExamSession[]> {
    const list = Array.from(this.mockOralExamSessions.values());
    const filtered = academicYear ? list.filter((s) => s.academicYear === academicYear) : list;
    return filtered.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  }

  public async saveOralExamSession(session: OralExamSession, _token?: string): Promise<OralExamSession> {
    const clone: OralExamSession = JSON.parse(JSON.stringify(session));
    this.mockOralExamSessions.set(clone.id, clone);
    return clone;
  }

  public async deleteOralExamSession(sessionId: string, _token?: string): Promise<boolean> {
    return this.mockOralExamSessions.delete(sessionId);
  }

  // ── Meeting Minutes & Notulen AI Persistence API (Mock + RBAC + Concurrency) ──
  private mockMeetingMinutes: MeetingMinute[] = [];

  private loadMockMeetingMinutesStore(): MeetingMinute[] {
    const raw = safeGetStorage('smart_absensi_meeting_minutes');
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.mockMeetingMinutes = parsed;
        }
      } catch {
        // ignore parse error
      }
    }
    return this.mockMeetingMinutes;
  }

  private persistMockMeetingMinutesStore(items: MeetingMinute[]): void {
    this.mockMeetingMinutes = items;
    safeSetStorage('smart_absensi_meeting_minutes', JSON.stringify(items));
  }

  private toSummary(m: MeetingMinute): MeetingMinuteSummary {
    const actionItems = Array.isArray(m.formattedContent?.actionItems) ? m.formattedContent.actionItems : [];
    const pendingActionItemsCount = actionItems.filter((a) => a.status === 'PENDING').length;
    return {
      id: m.id,
      title: m.title,
      meetingType: m.meetingType,
      date: m.date,
      startTime: m.startTime,
      endTime: m.endTime,
      location: m.location,
      leaderName: m.leaderName,
      secretaryName: m.secretaryName,
      attendeesSummary: m.attendeesSummary,
      executiveSummary: m.formattedContent?.executiveSummary || '',
      actionItemsCount: actionItems.length,
      pendingActionItemsCount,
      status: m.status,
      sensitivity: m.sensitivity || 'PUBLIC_STAFF',
      version: Number(m.version) || 1,
      lockedAt: m.lockedAt ?? null,
      readBy: Array.isArray(m.readBy) ? m.readBy : [],
      createdByUserId: m.createdByUserId,
      createdByName: m.createdByName,
      createdAt: m.createdAt,
      updatedAt: m.updatedAt,
      docNo: m.docNo ?? null,
    };
  }

  public async getMeetingMinutesSummaries(_token?: string): Promise<MeetingMinuteSummary[]> {
    const activeUser = useAuthStore.getState().user;
    const all = this.loadMockMeetingMinutesStore();
    return all
      .filter((m) => !m.deletedAt)
      .filter((m) => (activeUser ? canReadMeetingMinute(m, activeUser) : (m.sensitivity || 'PUBLIC_STAFF') !== 'LEADERSHIP_ONLY'))
      .map((m) => this.toSummary(m));
  }

  public async getMeetingMinuteDetail(minuteId: string, _token?: string): Promise<MeetingMinute | null> {
    const activeUser = useAuthStore.getState().user;
    const all = this.loadMockMeetingMinutesStore();
    const found = all.find((m) => m.id === minuteId && !m.deletedAt);
    if (!found) return null;
    if ((found.sensitivity || 'PUBLIC_STAFF') === 'LEADERSHIP_ONLY' && !isLeadershipRole(activeUser?.role)) {
      throw new Error('Risalah rapat khusus pimpinan hanya dapat diakses oleh Admin dan Kepala Sekolah.');
    }
    return found;
  }

  public async getMeetingMinutes(_token?: string): Promise<MeetingMinute[]> {
    const activeUser = useAuthStore.getState().user;
    const all = this.loadMockMeetingMinutesStore();
    return all
      .filter((m) => !m.deletedAt)
      .filter((m) => (activeUser ? canReadMeetingMinute(m, activeUser) : (m.sensitivity || 'PUBLIC_STAFF') !== 'LEADERSHIP_ONLY'));
  }

  public async saveMeetingMinute(minute: MeetingMinute, _token?: string): Promise<MeetingMinute> {
    const activeUser = useAuthStore.getState().user;
    const all = [...this.loadMockMeetingMinutesStore()];
    const idx = all.findIndex((m) => m.id === minute.id);
    const nowIso = new Date().toISOString();

    if (idx >= 0) {
      const existing = all[idx];
      if (existing.deletedAt) {
        throw new Error('Notulen telah dihapus dan tidak dapat disunting.');
      }
      if (activeUser && !canEditMeetingMinuteContent(existing, activeUser)) {
        throw new Error(
          isMinuteFinalStatus(existing.status)
            ? 'Risalah berstatus FINAL terkunci dan tidak dapat diubah.'
            : 'Anda tidak memiliki hak akses menyunting notulen ini.'
        );
      }
      if (
        minute.version !== undefined &&
        existing.version !== undefined &&
        Number(existing.version) !== Number(minute.version)
      ) {
        const err = new Error('Konflik sunting: notulen telah diperbarui oleh pengguna lain.');
        (err as any).status = 409;
        (err as any).errorCode = 'CONCURRENCY_CONFLICT';
        throw err;
      }
      if (
        activeUser &&
        !isLeadershipRole(activeUser.role) &&
        ((minute.sensitivity || 'PUBLIC_STAFF') === 'LEADERSHIP_ONLY' || isMinuteFinalStatus(minute.status))
      ) {
        throw new Error('Hanya Admin atau Kepala Sekolah yang dapat menetapkan kategori pimpinan atau status FINAL.');
      }
      const next: MeetingMinute = {
        ...existing,
        ...minute,
        version: (Number(existing.version) || 1) + 1,
        updatedAt: nowIso,
      };
      all[idx] = next;
      this.persistMockMeetingMinutesStore(all);
      return next;
    }

    if (
      activeUser &&
      !canCreateMeetingMinute(
        activeUser,
        minute.sensitivity || 'PUBLIC_STAFF',
        minute.status || 'DRAFT'
      )
    ) {
      throw new Error('Peran Anda tidak berwenang membuat notulen dengan kategori atau status tersebut.');
    }

    const created: MeetingMinute = {
      ...minute,
      sensitivity: minute.sensitivity || 'PUBLIC_STAFF',
      status: minute.status || 'DRAFT',
      version: 1,
      lockedAt: isMinuteFinalStatus(minute.status) ? minute.lockedAt || nowIso : null,
      deletedAt: null,
      updatedAt: minute.updatedAt || nowIso,
    };
    all.unshift(created);
    this.persistMockMeetingMinutesStore(all);
    return created;
  }

  public async deleteMeetingMinute(minuteId: string, _token?: string): Promise<boolean> {
    const activeUser = useAuthStore.getState().user;
    const all = [...this.loadMockMeetingMinutesStore()];
    const idx = all.findIndex((m) => m.id === minuteId && !m.deletedAt);
    if (idx < 0) return false;
    if (activeUser && !canDeleteMeetingMinute(all[idx], activeUser)) {
      throw new Error('Anda tidak memiliki wewenang menghapus notulen rapat ini.');
    }
    all[idx] = {
      ...all[idx],
      deletedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      version: (Number(all[idx].version) || 1) + 1,
    };
    this.persistMockMeetingMinutesStore(all);
    return true;
  }

  public async markMeetingMinuteRead(minuteId: string, _token?: string): Promise<string[]> {
    const activeUser = useAuthStore.getState().user;
    const actorId = activeUser?.id || 'usr_mock_reader';
    const all = [...this.loadMockMeetingMinutesStore()];
    const idx = all.findIndex((m) => m.id === minuteId && !m.deletedAt);
    if (idx < 0) return [];
    if (activeUser && !canReadMeetingMinute(all[idx], activeUser)) {
      throw new Error('Akses ditolak.');
    }
    const reads = Array.isArray(all[idx].readBy) ? [...all[idx].readBy] : [];
    if (!reads.includes(actorId)) {
      reads.push(actorId);
      all[idx] = { ...all[idx], readBy: reads };
      this.persistMockMeetingMinutesStore(all);
    }
    return reads;
  }

  public async toggleMeetingActionItem(
    minuteId: string,
    actionItemId: string,
    _token?: string
  ): Promise<{ status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED'; updatedAt?: string; version?: number }> {
    const activeUser = useAuthStore.getState().user;
    const all = [...this.loadMockMeetingMinutesStore()];
    const idx = all.findIndex((m) => m.id === minuteId && !m.deletedAt);
    if (idx < 0) throw new Error('Notulen tidak ditemukan.');
    const minute = all[idx];
    const items = [...(minute.formattedContent?.actionItems || [])];
    const itemIdx = items.findIndex((a) => a.id === actionItemId);
    if (itemIdx < 0) throw new Error('Item tindak lanjut tidak ditemukan.');
    if (activeUser && !canToggleMeetingActionItem(minute, items[itemIdx], activeUser)) {
      throw new Error('Anda tidak berwenang mengubah status tugas tindak lanjut ini.');
    }
    const nextStatus = items[itemIdx].status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
    items[itemIdx] = { ...items[itemIdx], status: nextStatus };
    const nowIso = new Date().toISOString();
    const nextVersion = (Number(minute.version) || 1) + 1;
    all[idx] = {
      ...minute,
      formattedContent: { ...minute.formattedContent, actionItems: items },
      updatedAt: nowIso,
      version: nextVersion,
    };
    this.persistMockMeetingMinutesStore(all);
    return { status: nextStatus, updatedAt: nowIso, version: nextVersion };
  }

  public async lockMeetingMinute(
    minuteId: string,
    mode: 'LOCK' | 'UNLOCK',
    _token?: string
  ): Promise<MeetingMinute> {
    const activeUser = useAuthStore.getState().user;
    if (activeUser && !canLockOrUnlockMeetingMinute(activeUser)) {
      throw new Error('Hanya Admin atau Kepala Sekolah yang dapat mengunci atau membuka revisi risalah.');
    }
    const all = [...this.loadMockMeetingMinutesStore()];
    const idx = all.findIndex((m) => m.id === minuteId && !m.deletedAt);
    if (idx < 0) throw new Error('Notulen tidak ditemukan.');
    const nowIso = new Date().toISOString();
    const updated: MeetingMinute = {
      ...all[idx],
      status: mode === 'LOCK' ? 'FINAL' : 'DRAFT',
      lockedAt: mode === 'LOCK' ? nowIso : null,
      version: (Number(all[idx].version) || 1) + 1,
      updatedAt: nowIso,
    };
    all[idx] = updated;
    this.persistMockMeetingMinutesStore(all);
    return updated;
  }

  public async issueMeetingDocToken(
    minuteId: string,
    _token?: string
  ): Promise<{
    docNo: string;
    type: string;
    month: string;
    year: string;
    school?: string;
    signatory?: string;
    iat: string;
    sig: string;
    docHash?: string;
  } | null> {
    const all = [...this.loadMockMeetingMinutesStore()];
    const idx = all.findIndex((m) => m.id === minuteId && !m.deletedAt);
    if (idx < 0) return null;
    const target = all[idx];
    const [yearPart, monthPart] = String(target.date || '2026-01-01').split('-');
    const docNo = target.docNo || `421.3/NOTULEN-${minuteId.slice(-6).toUpperCase()}/${yearPart || '2026'}`;
    const iat = String(Math.floor(Date.now() / 1000));
    const sig = `doc_v1_mock_${minuteId.slice(-6)}`;
    all[idx] = {
      ...target,
      docNo,
      docVerifyIat: iat,
      docVerifySig: sig,
    };
    this.persistMockMeetingMinutesStore(all);
    return {
      docNo,
      type: 'NOTULEN_RAPAT',
      month: monthPart || '01',
      year: yearPart || '2026',
      school: 'SMP Terpadu Al-Ittihadiyah & SMA Terpadu As Salaam',
      signatory: target.leaderName || 'Kepala Sekolah',
      iat,
      sig,
      docHash: `SHA256-MOCK-${minuteId.slice(-6).toUpperCase()}`,
    };
  }

  public subscribeToMeetingMinutesUpdates?(
    _callback: (event: { eventType: string; payload?: any }) => void
  ): () => void {
    return () => {};
  }

  // ── School-to-Teacher SWOT Analysis Survey Mock Implementation ──
  private loadMockSwotState(): {
    campaigns: Array<
      SwotCampaignSummary & { deletedAt?: string | null; aiMatrix?: SwotAiMatrix | null }
    >;
    responses: Array<SwotResponseItem & { internalAuthorTag?: string | null }>;
    participations: Array<{ campaignId: string; userId: string }>;
  } {
    const raw = safeGetStorage('smart_absensi_mock_swot_v1');
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.campaigns)) {
          return parsed;
        }
      } catch {
        // fallback to default seed
      }
    }

    const defaultState = {
      campaigns: [
        {
          id: 'swot_cmp_seed_001',
          title: 'Evaluasi SWOT Sekolah & Kesiapan Semester 2026/2027',
          description:
            'Survei resmi sekolah kepada seluruh dewan guru untuk memetakan kekuatan, kendala KBM/sarpras, peluang pengembangan, serta tantangan yang perlu diantisipasi bersama.',
          academicYear: '2026/2027',
          semester: 'Ganjil',
          targetAudience: 'ALL' as const,
          identityPolicy: 'CHOICE' as const,
          status: 'ACTIVE' as const,
          startDate: '2026-12-01',
          endDate: null,
          participantCount: 2,
          targetTeacherCount: 24,
          hasSubmitted: false,
          hasAiMatrix: false,
          createdBy: 'usr_admin_master',
          createdByName: 'Kepala Sekolah',
          createdAt: '2026-12-01T07:00:00.000Z',
          updatedAt: '2026-12-01T07:00:00.000Z',
          deletedAt: null,
          aiMatrix: null,
        },
      ],
      responses: [
        {
          id: 'swot_res_seed_01',
          campaignId: 'swot_cmp_seed_001',
          isAnonymous: true,
          respondentName: 'Guru (Anonim)',
          respondentUnit: 'SMP' as const,
          topicTags: ['KBM & Kurikulum', 'Sarpras & Ruang Kelas'],
          ratings: { curriculum: 4, facilities: 3, management: 4, workClimate: 5 },
          strengths:
            'Kekompakan dewan guru dalam mendampingi pembiasaan ibadah pagi dan kedisiplinan siswa sudah sangat kuat.',
          weaknesses:
            'Beberapa proyektor kelas dan koneksi Wi-Fi di lantai 2 sering lambat saat jam ujian atau pembelajaran multimedia.',
          opportunities:
            'Pelatihan pemanfaatan AI dan integrasi bank soal digital mempermudah guru menyusun soal serta evaluasi cepat.',
          threats:
            'Penggunaan gawai dan media sosial di luar sekolah menurunkan fokus belajar siswa jika tidak ada sinergi wali murid.',
          suggestion: 'Mohon penjadwalan cek berkala proyektor kelas dan Wi-Fi sebelum pekan ujian.',
          createdAt: '2026-12-05T08:30:00.000Z',
        },
        {
          id: 'swot_res_seed_02',
          campaignId: 'swot_cmp_seed_001',
          isAnonymous: false,
          respondentName: 'Siti Rahmawati, S.Pd',
          respondentUnit: 'SMA' as const,
          topicTags: ['Komunikasi & Kepemimpinan', 'Teknologi & Smart Absensi'],
          ratings: { curriculum: 5, facilities: 4, management: 4, workClimate: 5 },
          strengths:
            'Koordinasi pimpinan terbuka, informasi jadwal mengawas dan rekap kehadiran melalui aplikasi berjalan transparan.',
          weaknesses:
            'Waktu istirahat antar-sesi rapat koordinasi kadang mepet dengan jam masuk kelas berikutnya.',
          opportunities:
            'Antusiasme orang tua pada rapor perkembangan karakter siswa membuka ruang kolaborasi wali kelas yang lebih erat.',
          threats:
            'Cuaca hujan ekstrem sering membuat akses jalan macet dan beberapa siswa datang mendekati bel masuk.',
          suggestion: 'Pertahankan rekap digital dan tambahkan ruang diskusi singkat tiap rumpun mapel.',
          createdAt: '2026-12-06T09:15:00.000Z',
        },
      ],
      participations: [
        { campaignId: 'swot_cmp_seed_001', userId: 'usr_seed_1' },
        { campaignId: 'swot_cmp_seed_001', userId: 'usr_seed_2' },
      ],
    };

    safeSetStorage('smart_absensi_mock_swot_v1', JSON.stringify(defaultState));
    return defaultState;
  }

  private persistMockSwotState(state: ReturnType<MockProvider['loadMockSwotState']>): void {
    safeSetStorage('smart_absensi_mock_swot_v1', JSON.stringify(state));
  }

  public async getSwotCampaigns(_token?: string): Promise<SwotCampaignSummary[]> {
    const activeUser = useAuthStore.getState().user;
    const canManageSwot = isSwotCampaignManagerRole(activeUser?.role);
    const state = this.loadMockSwotState();
    const allUsers = await this.getAllUsers(_token || 'MOCK_TOKEN').catch(() => []);
    const targetCount = Math.max(allUsers.length, 20);

    return state.campaigns
      .filter((c) => !c.deletedAt && (canManageSwot || c.status !== 'DRAFT'))
      .map((c) => {
        const parts = state.participations.filter((p) => p.campaignId === c.id);
        return {
          ...c,
          participantCount: parts.length,
          targetTeacherCount: targetCount,
          hasSubmitted: Boolean(activeUser?.id && parts.some((p) => p.userId === activeUser.id)),
          hasAiMatrix: Boolean(c.aiMatrix),
        };
      });
  }

  public async getSwotCampaignDetail(
    campaignId: string,
    _token?: string
  ): Promise<SwotCampaignDetailPayload | null> {
    const activeUser = useAuthStore.getState().user;
    const canManageSwot = isSwotCampaignManagerRole(activeUser?.role);
    const canReadFull = !activeUser || isSwotPrivilegedViewerRole(activeUser.role);
    const state = this.loadMockSwotState();
    const cmp = state.campaigns.find((c) => c.id === campaignId && !c.deletedAt);
    if (!cmp) return null;
    if (cmp.status === 'DRAFT' && !canManageSwot) {
      throw new Error('Survei berstatus draf hanya dapat diakses oleh Admin.');
    }

    const responses = state.responses
      .filter((r) => r.campaignId === campaignId)
      .map((r) => ({
        id: r.id,
        campaignId: r.campaignId,
        isAnonymous: r.isAnonymous,
        respondentName: r.isAnonymous ? 'Guru (Anonim)' : r.respondentName,
        respondentUnit: r.respondentUnit,
        topicTags: r.topicTags,
        ratings: r.ratings,
        strengths: r.strengths,
        weaknesses: r.weaknesses,
        opportunities: r.opportunities,
        threats: r.threats,
        suggestion: r.suggestion,
        ...(canReadFull && r.coachingFeedback ? { coachingFeedback: r.coachingFeedback } : {}),
        createdAt: r.createdAt,
      }));

    const parts = state.participations.filter((p) => p.campaignId === campaignId);
    const stats = buildSwotAggregateStats(responses);

    const allUsers = await this.getAllUsers(_token || 'MOCK_TOKEN').catch(() => []);
    return {
      campaign: {
        ...cmp,
        participantCount: parts.length,
        targetTeacherCount: Math.max(allUsers.length, 20),
        hasSubmitted: Boolean(activeUser?.id && parts.some((p) => p.userId === activeUser.id)),
        hasAiMatrix: Boolean(cmp.aiMatrix),
      },
      stats,
      responses: canReadFull ? responses : [],
      responsesRestricted: !canReadFull,
      aiMatrix: cmp.aiMatrix || null,
    };
  }

  public async saveSwotCampaign(
    dto: SaveSwotCampaignDTO,
    _token?: string
  ): Promise<SwotCampaignSummary | boolean> {
    const activeUser = useAuthStore.getState().user;
    if (activeUser && !isSwotCampaignManagerRole(activeUser.role)) {
      throw new Error('Hanya Admin yang dapat membuat, mengubah, atau menghapus siklus survei SWOT.');
    }

    const state = this.loadMockSwotState();
    const nowIso = new Date().toISOString();

    if (dto.delete && dto.id) {
      const idx = state.campaigns.findIndex((c) => c.id === dto.id);
      if (idx >= 0) {
        state.campaigns[idx] = { ...state.campaigns[idx], deletedAt: nowIso, updatedAt: nowIso };
        this.persistMockSwotState(state);
      }
      return true;
    }

    const targetId =
      dto.id || `swot_cmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const existingIdx = state.campaigns.findIndex((c) => c.id === targetId);
    const allUsers = await this.getAllUsers(_token || 'MOCK_TOKEN').catch(() => []);
    const updatedItem = {
      id: targetId,
      title: dto.title.trim(),
      description: String(dto.description || '').trim(),
      academicYear: dto.academicYear || '2026/2027',
      semester: dto.semester || 'Ganjil',
      targetAudience: dto.targetAudience || 'ALL',
      identityPolicy: dto.identityPolicy || 'CHOICE',
      status: dto.status || 'ACTIVE',
      startDate: dto.startDate || nowIso.slice(0, 10),
      endDate: dto.endDate || null,
      participantCount: 0,
      targetTeacherCount: Math.max(allUsers.length, 20),
      hasSubmitted: false,
      hasAiMatrix: false,
      createdBy: activeUser?.id || 'usr_admin',
      createdByName: activeUser?.full_name || 'Kepala Sekolah',
      createdAt:
        existingIdx >= 0 ? state.campaigns[existingIdx].createdAt : nowIso,
      updatedAt: nowIso,
      deletedAt: null,
      aiMatrix: existingIdx >= 0 ? state.campaigns[existingIdx].aiMatrix : null,
    };

    if (existingIdx >= 0) {
      state.campaigns[existingIdx] = updatedItem;
    } else {
      state.campaigns.unshift(updatedItem);
    }
    this.persistMockSwotState(state);
    return updatedItem;
  }

  public async submitSwotResponse(
    dto: SubmitSwotResponseDTO,
    _token?: string
  ): Promise<SwotResponseItem> {
    const activeUser = useAuthStore.getState().user;
    const actorId = activeUser?.id || 'usr_mock_guru';
    const state = this.loadMockSwotState();
    const cmp = state.campaigns.find((c) => c.id === dto.campaignId && !c.deletedAt);
    if (!cmp) throw new Error('Survei SWOT tidak ditemukan.');
    if (cmp.status !== 'ACTIVE') {
      throw new Error('Periode survei SWOT sudah ditutup.');
    }
    if (cmp.endDate && /^\d{4}-\d{2}-\d{2}$/.test(cmp.endDate)) {
      const todayWib = getTodayDateInJakarta();
      if (todayWib > cmp.endDate) {
        throw new Error(`Batas akhir pengisian survei SWOT telah berakhir pada ${cmp.endDate}.`);
      }
    }

    if (
      state.participations.some((p) => p.campaignId === dto.campaignId && p.userId === actorId)
    ) {
      const err = new Error('Anda sudah mengirimkan jawaban analisis SWOT untuk periode ini.');
      (err as any).status = 409;
      (err as any).errorCode = 'ALREADY_SUBMITTED';
      throw err;
    }

    const isAnon = dto.identityChoice !== 'NAMED';
    if (
      !isAnon &&
      activeUser &&
      !isSwotCampaignManagerRole(activeUser.role) &&
      dto.selectedUserId &&
      dto.selectedUserId !== activeUser.id
    ) {
      throw new Error('Guru tidak diperbolehkan mengirim survei atas nama guru lain.');
    }

    const allUsers = await this.getAllUsers(_token || 'MOCK_TOKEN').catch(() => []);
    const matchedUser =
      !isAnon && dto.selectedUserId
        ? allUsers.find((u) => u.id === dto.selectedUserId)
        : activeUser;

    let sanitizedCoaching: SwotResponseItem['coachingFeedback'] = undefined;
    if (dto.coachingFeedback) {
      const targetId = String(dto.coachingFeedback.targetTeacherId || '').trim();
      const keep = String(dto.coachingFeedback.strengthsToKeep || '').trim();
      const improve = String(dto.coachingFeedback.constructiveSuggestion || '').trim();
      if (!targetId || keep.length < 3 || improve.length < 3) {
        throw new Error(
          'Catatan pembinaan wajib mencantumkan nama guru yang dituju, hal baik yang patut dipertahankan, dan saran perbaikan yang membangun.'
        );
      }
      const targetUser = allUsers.find((u) => u.id === targetId);
      sanitizedCoaching = {
        targetTeacherId: targetId,
        targetTeacherName: targetUser?.full_name || 'Guru',
        strengthsToKeep: keep,
        constructiveSuggestion: improve,
      };
    }

    const item: SwotResponseItem = {
      id: `swot_res_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      campaignId: dto.campaignId,
      isAnonymous: isAnon,
      respondentName: isAnon
        ? 'Guru (Anonim)'
        : matchedUser?.full_name || activeUser?.full_name || 'Guru',
      respondentUnit: dto.respondentUnit || 'UMUM',
      topicTags: Array.isArray(dto.topicTags) ? dto.topicTags : [],
      ratings: dto.ratings || {},
      strengths: dto.strengths.trim(),
      weaknesses: dto.weaknesses.trim(),
      opportunities: dto.opportunities.trim(),
      threats: dto.threats.trim(),
      suggestion: dto.suggestion?.trim() || '',
      ...(sanitizedCoaching ? { coachingFeedback: sanitizedCoaching } : {}),
      createdAt: new Date().toISOString(),
    };

    state.responses.unshift(item);
    state.participations.push({ campaignId: dto.campaignId, userId: actorId });
    this.persistMockSwotState(state);
    const canSeeCoaching = !activeUser || isSwotPrivilegedViewerRole(activeUser.role);
    if (!canSeeCoaching) {
      const { coachingFeedback: _stripped, ...publicItem } = item;
      return publicItem;
    }
    return item;
  }

  public async getSwotTeacherDirectory(_token?: string): Promise<SwotTeacherDirectoryItem[]> {
    const allUsers = await this.getAllUsers(_token || 'MOCK_TOKEN').catch(() => []);
    return allUsers
      .filter(
        (u) =>
          u.is_active !== false &&
          ['GURU', 'KEPSEK', 'OPERATOR', 'ADMIN', 'SUPERADMIN', 'WALI_KELAS', ''].includes(
            String(u.role || 'GURU').trim().toUpperCase()
          )
      )
      .map((u) => ({ id: u.id, fullName: u.full_name }))
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));
  }

  public async saveSwotAiMatrix(
    campaignId: string,
    aiMatrix: SwotAiMatrix,
    _token?: string
  ): Promise<SwotAiMatrix> {
    const activeUser = useAuthStore.getState().user;
    if (activeUser && !isSwotPrivilegedViewerRole(activeUser.role)) {
      throw new Error('Hanya Admin atau Kepala Sekolah yang berwenang menyimpan matriks SWOT.');
    }
    const state = this.loadMockSwotState();
    const idx = state.campaigns.findIndex((c) => c.id === campaignId && !c.deletedAt);
    if (idx < 0) {
      throw new Error('Siklus survei SWOT tidak ditemukan.');
    }
    state.campaigns[idx] = {
      ...state.campaigns[idx],
      aiMatrix,
      hasAiMatrix: true,
      updatedAt: new Date().toISOString(),
    };
    this.persistMockSwotState(state);
    return aiMatrix;
  }

  // ── Weekly Research Survey & TAM Evaluation Mock Implementation ──
  private static INITIAL_ANONYMOUS_SURVEY_SEEDS: WeeklySurveyResponse[] = [
    {
      id: 'seed-surv-10-01',
      date: '2026-10-02',
      role: 'GURU',
      q1_usefulness: 5,
      q2_motivation: 5,
      q3_ease_of_use: 5,
      q4_fairness: 5,
      q5_impact: 5,
      next_week_evaluation: 'Presensi dengan QR poster gerbang sangat praktis dan cepat, tidak terjadi antrean sama sekali saat jam sibuk pagi.',
      week_number: 1,
      month: 10,
      year: 2026,
      created_at: '2026-10-02T06:40:00Z',
    },
    {
      id: 'seed-surv-10-02',
      date: '2026-10-02',
      role: 'GURU',
      q1_usefulness: 5,
      q2_motivation: 4,
      q3_ease_of_use: 4,
      q4_fairness: 5,
      q5_impact: 5,
      next_week_evaluation: 'Sistem lencana poin membuat kami termotivasi hadir lebih awal. Saat cuaca mendung GPS kadang butuh beberapa detik mengunci koordinat.',
      week_number: 1,
      month: 10,
      year: 2026,
      created_at: '2026-10-02T06:45:00Z',
    },
    {
      id: 'seed-surv-10-03',
      date: '2026-10-02',
      role: 'GURU',
      q1_usefulness: 4,
      q2_motivation: 5,
      q3_ease_of_use: 5,
      q4_fairness: 4,
      q5_impact: 5,
      next_week_evaluation: 'Pengajuan izin sakit dan dinas luar sangat transparan karena langsung ternotifikasi dan disetujui pimpinan tanpa dokumen fisik berbelit.',
      week_number: 1,
      month: 10,
      year: 2026,
      created_at: '2026-10-02T06:48:00Z',
    },
    {
      id: 'seed-surv-10-04',
      date: '2026-10-02',
      role: 'ADMIN',
      q1_usefulness: 5,
      q2_motivation: 4,
      q3_ease_of_use: 5,
      q4_fairness: 5,
      q5_impact: 5,
      next_week_evaluation: 'Fitur ekspor dokumen presensi format resmi berstandar Dinas Pendidikan sangat meringankan beban rekapitulasi bulanan tata usaha.',
      week_number: 1,
      month: 10,
      year: 2026,
      created_at: '2026-10-02T06:50:00Z',
    },
    {
      id: 'seed-surv-10-05',
      date: '2026-10-02',
      role: 'KEPSEK',
      q1_usefulness: 5,
      q2_motivation: 5,
      q3_ease_of_use: 5,
      q4_fairness: 5,
      q5_impact: 5,
      next_week_evaluation: 'Dashboard eksekutif memudahkan monitoring ketepatan waktu guru secara adil dan objektif untuk bahan evaluasi rapat dewan guru.',
      week_number: 1,
      month: 10,
      year: 2026,
      created_at: '2026-10-02T06:55:00Z',
    },
    {
      id: 'seed-surv-10-06',
      date: '2026-10-02',
      role: 'GURU',
      q1_usefulness: 5,
      q2_motivation: 4,
      q3_ease_of_use: 4,
      q4_fairness: 4,
      q5_impact: 4,
      next_week_evaluation: 'Aplikasi ringan dan cepat diakses. Perlu pendampingan berkala antarguru untuk rekan yang baru berganti perangkat smartphone.',
      week_number: 1,
      month: 10,
      year: 2026,
      created_at: '2026-10-02T07:01:00Z',
    },
    {
      id: 'seed-surv-09-01',
      date: '2026-09-25',
      role: 'GURU',
      q1_usefulness: 5,
      q2_motivation: 5,
      q3_ease_of_use: 5,
      q4_fairness: 5,
      q5_impact: 5,
      next_week_evaluation: 'Kedisiplinan dewan guru terasa makin solid sejak diterapkannya sistem poin dan challenge kehadiran harian.',
      week_number: 4,
      month: 9,
      year: 2026,
      created_at: '2026-09-25T06:35:00Z',
    },
    {
      id: 'seed-surv-09-02',
      date: '2026-09-18',
      role: 'GURU',
      q1_usefulness: 4,
      q2_motivation: 4,
      q3_ease_of_use: 5,
      q4_fairness: 5,
      q5_impact: 4,
      next_week_evaluation: 'Aturan jam masuk sangat jelas dan transparan. Semua riwayat kehadiran terekam dengan akurat tanpa keraguan.',
      week_number: 3,
      month: 9,
      year: 2026,
      created_at: '2026-09-18T06:40:00Z',
    },
    {
      id: 'seed-surv-09-03',
      date: '2026-09-11',
      role: 'GURU',
      q1_usefulness: 5,
      q2_motivation: 4,
      q3_ease_of_use: 4,
      q4_fairness: 4,
      q5_impact: 5,
      next_week_evaluation: 'Sangat terbantu dengan jadwal mengajar dan kalender agenda sekolah yang langsung tersinkron di beranda aplikasi.',
      week_number: 2,
      month: 9,
      year: 2026,
      created_at: '2026-09-11T06:45:00Z',
    },
    {
      id: 'seed-surv-09-04',
      date: '2026-09-04',
      role: 'GURU',
      q1_usefulness: 4,
      q2_motivation: 4,
      q3_ease_of_use: 4,
      q4_fairness: 4,
      q5_impact: 4,
      next_week_evaluation: 'Awal implementasi berjalan lancar. Sosialisasi penggunaan aplikasi kepada dewan guru sangat membantu.',
      week_number: 1,
      month: 9,
      year: 2026,
      created_at: '2026-09-04T06:50:00Z',
    },
  ];

  private mockWeeklySurveys: WeeklySurveyResponse[] = [];

  private getStoredSurveys(): WeeklySurveyResponse[] {
    const raw = safeGetStorage('smart_absensi_weekly_surveys');
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {}
    }
    if (this.mockWeeklySurveys.length > 0) {
      return this.mockWeeklySurveys;
    }
    this.mockWeeklySurveys = [...MockProvider.INITIAL_ANONYMOUS_SURVEY_SEEDS];
    return this.mockWeeklySurveys;
  }

  public async submitWeeklySurvey(dto: SubmitWeeklySurveyDTO): Promise<boolean> {
    const surveys = this.getStoredSurveys();
    const today = dto.date || getTodayDateInJakarta();
    const dateObj = new Date(today);
    const m = dto.month || (isNaN(dateObj.getTime()) ? new Date().getMonth() + 1 : dateObj.getMonth() + 1);
    const y = dto.year || (isNaN(dateObj.getTime()) ? new Date().getFullYear() : dateObj.getFullYear());
    const day = isNaN(dateObj.getTime()) ? new Date().getDate() : dateObj.getDate();
    const weekNumber = dto.week_number || Math.ceil(day / 7);

    const record: WeeklySurveyResponse = {
      id: `survey-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      date: today,
      role: dto.role,
      q1_usefulness: Number(dto.q1_usefulness) || 5,
      q2_motivation: Number(dto.q2_motivation) || 5,
      q3_ease_of_use: Number(dto.q3_ease_of_use) || 5,
      q4_fairness: Number(dto.q4_fairness) || 5,
      q5_impact: Number(dto.q5_impact) || 5,
      next_week_evaluation: (dto.next_week_evaluation || '').trim(),
      week_number: weekNumber,
      month: m,
      year: y,
      created_at: new Date().toISOString(),
    };

    surveys.push(record);
    this.mockWeeklySurveys = surveys;
    safeSetStorage('smart_absensi_weekly_surveys', JSON.stringify(surveys));
    return true;
  }

  public async getMonthlySurveySummary(month: number, year: number): Promise<WeeklySurveySummary> {
    const surveys = this.getStoredSurveys();
    return calculateSurveySummary(surveys, month, year);
  }

  // ============================================================================
  // PENCATATAN BIMTEK & DIKLAT GURU ENGINE
  // ============================================================================
  private getStoredBimtek(): BimtekRecord[] {
    const raw = safeGetStorage('smart_absensi_bimtek_records');
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // fallback
    }
    return [];
  }

  public async getBimtekRecords(userId?: string, _token?: string): Promise<BimtekRecord[]> {
    const list = this.getStoredBimtek();
    if (userId) {
      return list.filter((r) => r.user_id === userId);
    }
    return [...list].sort((a, b) => new Date(b.start_date || b.created_at).getTime() - new Date(a.start_date || a.created_at).getTime());
  }

  public async createBimtekRecord(dto: CreateBimtekDTO, _token?: string): Promise<BimtekRecord> {
    const list = this.getStoredBimtek();
    const newRecord: BimtekRecord = {
      id: 'bimtek_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6),
      user_id: dto.user_id,
      teacher_name: dto.teacher_name,
      teacher_nip: dto.teacher_nip || null,
      teacher_avatar: dto.teacher_avatar || null,
      title: dto.title.trim(),
      activity_type: dto.activity_type,
      organizer: dto.organizer.trim(),
      scope: dto.scope,
      role: dto.role || 'PESERTA',
      execution_method: dto.execution_method || 'DARING',
      start_date: dto.start_date,
      end_date: dto.end_date,
      duration_hours: Number(dto.duration_hours) || 32,
      location_or_platform: dto.location_or_platform.trim(),
      certificate_number: dto.certificate_number ? dto.certificate_number.trim() : null,
      certificate_date: dto.certificate_date || null,
      certificate_url: dto.certificate_url ? dto.certificate_url.trim() : null,
      assignment_letter_number: dto.assignment_letter_number ? dto.assignment_letter_number.trim() : null,
      summary_notes: dto.summary_notes ? dto.summary_notes.trim() : null,
      status: 'SUBMITTED',
      academic_year: dto.academic_year || '2026/2027',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const updated = [newRecord, ...list];
    safeSetStorage('smart_absensi_bimtek_records', JSON.stringify(updated));
    return newRecord;
  }

  public async updateBimtekRecord(id: string, dto: UpdateBimtekDTO, _token?: string): Promise<BimtekRecord | null> {
    const list = this.getStoredBimtek();
    const index = list.findIndex((item) => item.id === id);
    if (index === -1) return null;

    const target = list[index];
    const updatedRecord: BimtekRecord = {
      ...target,
      title: dto.title !== undefined ? dto.title.trim() : target.title,
      activity_type: dto.activity_type !== undefined ? dto.activity_type : target.activity_type,
      organizer: dto.organizer !== undefined ? dto.organizer.trim() : target.organizer,
      scope: dto.scope !== undefined ? dto.scope : target.scope,
      role: dto.role !== undefined ? dto.role : target.role,
      execution_method: dto.execution_method !== undefined ? dto.execution_method : target.execution_method,
      start_date: dto.start_date !== undefined ? dto.start_date : target.start_date,
      end_date: dto.end_date !== undefined ? dto.end_date : target.end_date,
      duration_hours: dto.duration_hours !== undefined ? Number(dto.duration_hours) : target.duration_hours,
      location_or_platform: dto.location_or_platform !== undefined ? dto.location_or_platform.trim() : target.location_or_platform,
      certificate_number: dto.certificate_number !== undefined ? (dto.certificate_number ? dto.certificate_number.trim() : null) : target.certificate_number,
      certificate_date: dto.certificate_date !== undefined ? dto.certificate_date : target.certificate_date,
      certificate_url: dto.certificate_url !== undefined ? (dto.certificate_url ? dto.certificate_url.trim() : null) : target.certificate_url,
      assignment_letter_number: dto.assignment_letter_number !== undefined ? (dto.assignment_letter_number ? dto.assignment_letter_number.trim() : null) : target.assignment_letter_number,
      summary_notes: dto.summary_notes !== undefined ? (dto.summary_notes ? dto.summary_notes.trim() : null) : target.summary_notes,
      academic_year: dto.academic_year !== undefined ? dto.academic_year : target.academic_year,
      updated_at: new Date().toISOString(),
    };

    list[index] = updatedRecord;
    safeSetStorage('smart_absensi_bimtek_records', JSON.stringify(list));
    return updatedRecord;
  }

  public async verifyBimtekRecord(id: string, dto: VerifyBimtekDTO, _token?: string): Promise<boolean> {
    const list = this.getStoredBimtek();
    const index = list.findIndex((item) => item.id === id);
    if (index === -1) return false;

    list[index] = {
      ...list[index],
      status: dto.status,
      verified_by: dto.verified_by,
      verified_at: new Date().toISOString(),
      verification_notes: dto.verification_notes ? dto.verification_notes.trim() : null,
      updated_at: new Date().toISOString(),
    };

    safeSetStorage('smart_absensi_bimtek_records', JSON.stringify(list));
    return true;
  }

  public async deleteBimtekRecord(id: string, _token?: string): Promise<boolean> {
    const list = this.getStoredBimtek();
    const filtered = list.filter((item) => item.id !== id);
    if (filtered.length === list.length) return false;

    safeSetStorage('smart_absensi_bimtek_records', JSON.stringify(filtered));
    return true;
  }

  // ── Counseling & Guidance (Catatan BK Siswa) ─────────────────────────
  private getStoredCounseling(): CounselingRecord[] {
    const raw = safeGetStorage('smart_absensi_counseling_records');
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch (e) {
        console.error('MockProvider: Failed to parse stored counseling records:', e);
      }
    }

    const defaultRecords: CounselingRecord[] = [
      {
        id: 'bk_seed_001',
        student_id: 'std_998f8f03',
        student_name: 'TASYIRA AFIFA',
        student_nisn: '0098712345',
        class_name: '7A',
        counselor_id: 'usr_guru_010',
        counselor_name: 'Mawar Andinia, S.Pd., G.r',
        counselor_npp: null,
        counseling_date: '2026-11-02',
        counseling_time: '09:30',
        counseling_type: 'ACADEMIC_GUIDANCE',
        urgency: 'LOW',
        status: 'RESOLVED',
        visibility: 'PUBLIC_STUDENT',
        topic: 'Strategi Manajemen Waktu Belajar & Pembiasaan Belajar Mandiri di Rumah',
        background_narrative: 'Siswa menyampaikan kendala membagi waktu antara mengerjakan tugas proyek kelompok dan hafalan mandiri.',
        action_taken: 'Konselor membimbing penyusunan jadwal belajar harian terstruktur dan teknik pomodoro 25 menit.',
        student_commitment: 'Berkomitmen menjalankan jadwal belajar baru dan melapor berkala setiap hari Senin.',
        parent_involvement: 'Orang tua telah dihubungi dan mendukung pendampingan belajar ramah anak di rumah.',
        follow_up_plan: 'Monitoring berkala pada capaian formatif tengah semester.',
        follow_up_date: '2026-11-16',
        academic_year: '2026/2027',
        semester: 'GANJIL',
        synced_to_nawasena: true,
        created_at: new Date(Date.now() - 86400000).toISOString(),
        updated_at: new Date(Date.now() - 86400000).toISOString(),
      },
      {
        id: 'bk_seed_002',
        student_id: 'std_876a1102',
        student_name: 'MUHAMMAD RIZKY PRATAMA',
        student_nisn: '0089123412',
        class_name: '8B',
        counselor_id: 'usr_guru_010',
        counselor_name: 'Mawar Andinia, S.Pd., G.r',
        counselor_npp: null,
        counseling_date: '2026-11-03',
        counseling_time: '08:15',
        counseling_type: 'BEHAVIOR_MEDIATION',
        urgency: 'HIGH',
        status: 'IN_PROGRESS',
        visibility: 'PUBLIC_STUDENT',
        topic: 'Pembinaan Kedisiplinan Jam Masuk Sekolah & Pengurangan Poin Pelanggaran',
        background_narrative: 'Tercatat 3 kali keterlambatan masuk gerbang di atas pukul 07:15 WIB pada pekan terakhir.',
        action_taken: 'Konseling empatik untuk menggali akar masalah transportasi dan pembinaan komitmen disiplin.',
        student_commitment: 'Berangkat 20 menit lebih awal bersama angkutan jemputan dan tidur maksimal 21:30 WIB.',
        parent_involvement: 'Orang tua dijadwalkan hadir ke ruang BK pada hari Kamis jam 10:00 WIB.',
        follow_up_plan: 'Evaluasi presensi RFID gerbang sekolah selama 1 pekan ke depan.',
        follow_up_date: '2026-11-10',
        academic_year: '2026/2027',
        semester: 'GANJIL',
        synced_to_nawasena: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ];

    safeSetStorage('smart_absensi_counseling_records', JSON.stringify(defaultRecords));
    return defaultRecords;
  }

  public async getCounselingRecords(filter?: CounselingFilter, _token?: string): Promise<CounselingRecord[]> {
    let list = this.getStoredCounseling();

    if (filter) {
      if (filter.className && filter.className !== 'ALL') {
        list = list.filter((r) => r.class_name === filter.className);
      }
      if (filter.counselingType && filter.counselingType !== 'ALL') {
        list = list.filter((r) => r.counseling_type === filter.counselingType);
      }
      if (filter.status && filter.status !== 'ALL') {
        list = list.filter((r) => r.status === filter.status);
      }
      if (filter.urgency && filter.urgency !== 'ALL') {
        list = list.filter((r) => r.urgency === filter.urgency);
      }
      if (filter.counselorId) {
        list = list.filter((r) => r.counselor_id === filter.counselorId);
      }
      if (filter.studentName && filter.studentName.trim()) {
        const query = filter.studentName.trim().toLowerCase();
        list = list.filter(
          (r) =>
            r.student_name.toLowerCase().includes(query) ||
            r.topic.toLowerCase().includes(query) ||
            (r.student_nisn && r.student_nisn.includes(query))
        );
      }
      if (filter.academicYear) {
        list = list.filter((r) => r.academic_year === filter.academicYear);
      }
    }

    return [...list].sort(
      (a, b) => new Date(b.counseling_date || b.created_at).getTime() - new Date(a.counseling_date || a.created_at).getTime()
    );
  }

  public async createCounselingRecord(dto: CreateCounselingDTO, _token?: string): Promise<CounselingRecord> {
    const list = this.getStoredCounseling();
    const newRecord: CounselingRecord = {
      id: 'bk_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6),
      student_id: dto.student_id,
      student_name: dto.student_name.trim(),
      student_nisn: dto.student_nisn ? dto.student_nisn.trim() : null,
      class_name: dto.class_name,
      counselor_id: dto.counselor_id,
      counselor_name: dto.counselor_name.trim(),
      counselor_npp: dto.counselor_npp ? dto.counselor_npp.trim() : null,
      counseling_date: dto.counseling_date || new Date().toISOString().slice(0, 10),
      counseling_time: dto.counseling_time || null,
      counseling_type: dto.counseling_type || 'INDIVIDUAL',
      urgency: dto.urgency || 'MEDIUM',
      status: dto.status || 'IN_PROGRESS',
      visibility: dto.visibility || 'PUBLIC_STUDENT',
      topic: dto.topic.trim(),
      background_narrative: dto.background_narrative ? dto.background_narrative.trim() : null,
      action_taken: dto.action_taken.trim(),
      student_commitment: dto.student_commitment ? dto.student_commitment.trim() : null,
      parent_involvement: dto.parent_involvement ? dto.parent_involvement.trim() : null,
      follow_up_plan: dto.follow_up_plan ? dto.follow_up_plan.trim() : null,
      follow_up_date: dto.follow_up_date || null,
      academic_year: dto.academic_year || '2026/2027',
      semester: dto.semester || 'GANJIL',
      synced_to_nawasena: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const updated = [newRecord, ...list];
    safeSetStorage('smart_absensi_counseling_records', JSON.stringify(updated));
    return newRecord;
  }

  public async updateCounselingRecord(
    id: string,
    dto: UpdateCounselingDTO,
    _token?: string
  ): Promise<CounselingRecord | null> {
    const list = this.getStoredCounseling();
    const index = list.findIndex((item) => item.id === id);
    if (index === -1) return null;

    const target = list[index];
    const updatedRecord: CounselingRecord = {
      ...target,
      counseling_type: dto.counseling_type !== undefined ? dto.counseling_type : target.counseling_type,
      urgency: dto.urgency !== undefined ? dto.urgency : target.urgency,
      status: dto.status !== undefined ? dto.status : target.status,
      visibility: dto.visibility !== undefined ? dto.visibility : target.visibility,
      topic: dto.topic !== undefined ? dto.topic.trim() : target.topic,
      background_narrative:
        dto.background_narrative !== undefined
          ? dto.background_narrative
            ? dto.background_narrative.trim()
            : null
          : target.background_narrative,
      action_taken: dto.action_taken !== undefined ? dto.action_taken.trim() : target.action_taken,
      student_commitment:
        dto.student_commitment !== undefined
          ? dto.student_commitment
            ? dto.student_commitment.trim()
            : null
          : target.student_commitment,
      parent_involvement:
        dto.parent_involvement !== undefined
          ? dto.parent_involvement
            ? dto.parent_involvement.trim()
            : null
          : target.parent_involvement,
      follow_up_plan:
        dto.follow_up_plan !== undefined
          ? dto.follow_up_plan
            ? dto.follow_up_plan.trim()
            : null
          : target.follow_up_plan,
      follow_up_date: dto.follow_up_date !== undefined ? dto.follow_up_date : target.follow_up_date,
      updated_at: new Date().toISOString(),
    };

    list[index] = updatedRecord;
    safeSetStorage('smart_absensi_counseling_records', JSON.stringify(list));
    return updatedRecord;
  }

  // ── DYNAMIC SCHOOL ATTENDANCE CODE API (MOCK) ──────────────────────────────

  private getStoredSchoolCodes(): Array<SchoolAttendanceCodeInfo & { revoked_at?: string | null }> {
    const raw = safeGetStorage('smart_absensi_school_codes');
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private resolveMockActorRole(token?: string): string {
    const authUser = useAuthStore.getState().user;
    if (authUser?.role) return String(authUser.role).toUpperCase().trim();
    const rawToken = String(token || '').toUpperCase();
    if (rawToken.includes('ADMIN')) return 'ADMIN';
    if (rawToken.includes('OPERATOR')) return 'OPERATOR';
    if (rawToken.includes('KEPSEK')) return 'KEPSEK';
    return 'GURU';
  }

  public async getSchoolAttendanceCodeStatus(token?: string): Promise<SchoolAttendanceCodeStatusResult> {
    const todayWib = getTodayDateInJakarta();
    const nowIso = new Date().toISOString();
    const role = this.resolveMockActorRole(token);
    const isManager = ['ADMIN', 'SUPERADMIN', 'OPERATOR', 'KEPSEK'].includes(role);
    const list = this.getStoredSchoolCodes();
    const active = list.find(
      (c) =>
        c.is_active &&
        !c.revoked_at &&
        c.valid_date === todayWib &&
        c.expires_at > nowIso
    );

    return {
      hasActiveCode: Boolean(active),
      activeCode: active
        ? {
            id: active.id,
            ...(isManager && active.code ? { code: active.code } : {}),
            session_type: active.session_type,
            valid_date: active.valid_date,
            expires_at: active.expires_at,
            is_active: active.is_active,
            created_by_name: active.created_by_name,
            notes: active.notes,
            created_at: active.created_at,
          }
        : null,
      serverDateWib: todayWib,
    };
  }

  public async issueSchoolAttendanceCode(
    dto: IssueSchoolAttendanceCodeDTO,
    token?: string
  ): Promise<SchoolAttendanceCodeInfo> {
    const role = this.resolveMockActorRole(token);
    if (!['ADMIN', 'SUPERADMIN', 'OPERATOR', 'KEPSEK'].includes(role)) {
      throw new Error('Hanya Admin, Operator, atau Kepala Sekolah yang berwenang menerbitkan Kode Presensi Sekolah.');
    }

    const todayWib = getTodayDateInJakarta();
    const nowMs = Date.now();
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }

    const sessionType: SchoolAttendanceSessionType =
      dto.session_type === 'MORNING' || dto.session_type === 'CHECKOUT' ? dto.session_type : 'DAILY';
    const expiresAt =
      typeof dto.duration_minutes === 'number' && Number.isFinite(dto.duration_minutes)
        ? new Date(nowMs + Math.max(15, Math.min(720, Math.round(dto.duration_minutes))) * 60_000).toISOString()
        : `${todayWib}T23:59:59+07:00`;

    const existing = this.getStoredSchoolCodes().map((c) =>
      c.valid_date === todayWib && c.is_active
        ? { ...c, is_active: false, revoked_at: new Date(nowMs).toISOString() }
        : c
    );

    const authUser = useAuthStore.getState().user;
    const newCode: SchoolAttendanceCodeInfo = {
      id: `scd_mock_${nowMs}`,
      code,
      session_type: sessionType,
      valid_date: todayWib,
      expires_at: expiresAt,
      is_active: true,
      created_by_name: authUser?.full_name || 'Admin / Operator',
      notes: dto.notes?.trim() || null,
      created_at: new Date(nowMs).toISOString(),
    };

    safeSetStorage('smart_absensi_school_codes', JSON.stringify([newCode, ...existing].slice(0, 30)));
    return newCode;
  }

  public async revokeSchoolAttendanceCode(codeId?: string, token?: string): Promise<boolean> {
    const role = this.resolveMockActorRole(token);
    if (!['ADMIN', 'SUPERADMIN', 'OPERATOR', 'KEPSEK'].includes(role)) {
      throw new Error('Hanya Admin, Operator, atau Kepala Sekolah yang berwenang mencabut Kode Presensi Sekolah.');
    }

    const todayWib = getTodayDateInJakarta();
    const nowIso = new Date().toISOString();
    const updated = this.getStoredSchoolCodes().map((c) => {
      if ((codeId && c.id === codeId) || (!codeId && c.valid_date === todayWib && c.is_active)) {
        return { ...c, is_active: false, revoked_at: nowIso };
      }
      return c;
    });
    safeSetStorage('smart_absensi_school_codes', JSON.stringify(updated));
    return true;
  }

  public async submitSchoolAttendanceCode(
    dto: SubmitSchoolAttendanceCodeDTO,
    token?: string
  ): Promise<AttendanceResponseDTO> {
    const authUser = useAuthStore.getState().user;
    const userId = dto.user_id || authUser?.id || 'usr_mock';
    const todayWib = dto.timestamp ? getTodayDateInJakarta(dto.timestamp) : getTodayDateInJakarta();
    const cleanInput = String(dto.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').trim();

    if (cleanInput.length < 4) {
      throw new Error('Masukkan Kode Presensi Sekolah yang valid (minimal 4 karakter). (INVALID_SCHOOL_CODE)');
    }

    // Rate-limit tracking in storage
    const attemptsKey = 'smart_absensi_school_code_attempts';
    let attemptsMap: Record<string, { count: number; lockedUntil: number | null }> = {};
    try {
      const rawAtt = safeGetStorage(attemptsKey);
      if (rawAtt) attemptsMap = JSON.parse(rawAtt) || {};
    } catch {}
    const attemptEntry = attemptsMap[`${userId}_${todayWib}`] || { count: 0, lockedUntil: null };
    if (attemptEntry.lockedUntil && attemptEntry.lockedUntil > Date.now()) {
      throw new Error('Absensi Ditolak! Terlalu banyak percobaan kode salah. Silakan tunggu 15 menit. (RATE_LIMITED)');
    }

    if (dto.device_uuid) {
      const devCheck = await this.checkDeviceBinding(userId, dto.device_uuid, token || '');
      if (devCheck.status !== 'ACTIVE') {
        throw new Error(`Absensi Ditolak! ${devCheck.message} (DEVICE_BINDING_ERROR)`);
      }
    }

    const nowIso = dto.timestamp || new Date().toISOString();
    const list = this.getStoredSchoolCodes();
    const active = list.find(
      (c) => c.is_active && !c.revoked_at && c.valid_date === todayWib && c.expires_at > nowIso
    );

    if (!active || String(active.code || '').toUpperCase() !== cleanInput) {
      const nextCount = (attemptEntry.lockedUntil ? 0 : attemptEntry.count) + 1;
      attemptsMap[`${userId}_${todayWib}`] = {
        count: nextCount,
        lockedUntil: nextCount >= 5 ? Date.now() + 15 * 60 * 1000 : null,
      };
      safeSetStorage(attemptsKey, JSON.stringify(attemptsMap));
      if (nextCount >= 5) {
        throw new Error('Kode salah 5 kali berturut-turut. Input kode dikunci 15 menit. (RATE_LIMITED)');
      }
      throw new Error(`Kode Presensi Sekolah salah atau kedaluwarsa. Sisa percobaan: ${5 - nextCount} kali. (INVALID_SCHOOL_CODE)`);
    }

    // Reset failed attempts on match
    delete attemptsMap[`${userId}_${todayWib}`];
    safeSetStorage(attemptsKey, JSON.stringify(attemptsMap));

    const existingToday = await this.getTodayAttendance(userId, token || 'MOCK_TOKEN');
    const intendedAction: 'CHECK_IN' | 'CHECK_OUT' =
      existingToday?.check_in_time && !isAutoCheckInRecord(existingToday)
        ? 'CHECK_OUT'
        : 'CHECK_IN';

    if (active.session_type === 'MORNING' && intendedAction === 'CHECK_OUT') {
      throw new Error('Kode presensi sesi pagi hanya berlaku untuk presensi masuk. Minta Kode Sesi Pulang atau Harian dari Operator.');
    }
    if (active.session_type === 'CHECKOUT' && intendedAction === 'CHECK_IN') {
      throw new Error('Kode presensi sesi pulang hanya berlaku untuk presensi pulang.');
    }

    return this.scanAttendance({
      token: token || 'MOCK_TOKEN',
      qr_seed: `SCHOOL_CODE_${active.id}`,
      user_id: userId,
      user_lat: dto.user_lat ?? CONSTANTS.DEFAULTS.GEOFENCE_LAT,
      user_lng: dto.user_lng ?? CONSTANTS.DEFAULTS.GEOFENCE_LNG,
      device_uuid: dto.device_uuid,
      distance_meters: 0,
      verification_method: 'SCHOOL_CODE',
      attendance_source: 'SCHOOL_CODE',
      attempt_action: dto.attempt_action,
      timestamp: dto.timestamp,
    });
  }

  // ── ATTENDANCE INCIDENTS FALLBACK (MOCK PROVIDER) ──────────────────────────

  private getStoredAttendanceIncidents(): AttendanceIncidentItem[] {
    const raw = safeGetStorage('smart_absensi_attendance_incidents');
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  public invalidateAttendanceIncidentCache(): void {
    // No external network cache in MockProvider
  }

  public async submitAttendanceIncident(
    dto: SubmitAttendanceIncidentDTO,
    token?: string
  ): Promise<AttendanceIncidentItem> {
    const authUser = useAuthStore.getState().user;
    const userId = authUser?.id || 'usr_mock';
    const userName = authUser?.full_name || 'Guru';
    const todayWib = dto.timestamp ? getTodayDateInJakarta(dto.timestamp) : getTodayDateInJakarta();

    if (!dto.reason_detail || dto.reason_detail.trim().length < 8) {
      throw new Error('Tuliskan keterangan kendala minimal 8 karakter.');
    }

    if (dto.photo_base64) {
      const clean = dto.photo_base64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
      const approxBytes = Math.floor((clean.length * 3) / 4);
      if (approxBytes > 65 * 1024) {
        throw new Error('Ukuran foto bukti melebihi batas maksimal 65 KB.');
      }
      if (dto.photo_mime_type && dto.photo_mime_type !== 'image/webp' && dto.photo_mime_type !== 'image/jpeg') {
        throw new Error('Format foto bukti harus WebP atau JPEG.');
      }
    }

    if (dto.device_uuid) {
      const devCheck = await this.checkDeviceBinding(userId, dto.device_uuid, token || '');
      if (devCheck.status !== 'ACTIVE') {
        throw new Error(`Pengajuan Ditolak! ${devCheck.message}`);
      }
    }

    const existingToday = await this.getTodayAttendance(userId, token || 'MOCK_TOKEN');
    const hasGenuineCheckIn = Boolean(existingToday?.check_in_time && !isAutoCheckInRecord(existingToday));
    if (!hasGenuineCheckIn) {
      const holidaysList = await this.getHolidays();
      const matchingAll = holidaysList.filter((h) => isHolidayRangeMatch(h, todayWib));
      const hasOpenOverride = matchingAll.some((h) => h.allow_attendance === true);
      const matching = matchingAll.filter((h) => isOfficialHolidayEntry(h));
      if (!hasOpenOverride && matching.length > 0) {
        throw new Error(
          `Pengajuan Ditolak! Hari ini adalah Hari Libur: ${matching[0].name}. Presensi diliburkan. (Kode: HOLIDAY_ATTENDANCE_BLOCKED)`
        );
      }
    }

    const list = this.getStoredAttendanceIncidents();
    const todayRows = list.filter((r) => r.user_id === userId && r.incident_date === todayWib);
    const dup = todayRows.find(
      (r) => r.attempt_action === dto.attempt_action && (r.status === 'PENDING' || r.status === 'APPROVED')
    );
    if (dup) {
      throw new Error(`Anda sudah memiliki pengajuan kendala ${dto.attempt_action} hari ini.`);
    }
    if (todayRows.length >= 2) {
      throw new Error('Batas maksimal pengajuan kendala adalah 2 kali per hari WIB (1 Masuk dan 1 Pulang).');
    }

    const id = `inc_mock_${Date.now()}`;
    const hasPhoto = Boolean(dto.photo_base64);
    if (hasPhoto && dto.photo_base64) {
      let blobMap: Record<string, string> = {};
      try {
        blobMap = JSON.parse(safeGetStorage('smart_absensi_mock_incident_blobs') || '{}') || {};
      } catch {}
      const mime = dto.photo_mime_type || 'image/webp';
      blobMap[id] = dto.photo_base64.startsWith('data:')
        ? dto.photo_base64
        : `data:${mime};base64,${dto.photo_base64}`;
      safeSetStorage('smart_absensi_mock_incident_blobs', JSON.stringify(blobMap));
    }

    const item: AttendanceIncidentItem = {
      id,
      user_id: userId,
      user_name: userName,
      incident_date: todayWib,
      attempt_action: dto.attempt_action,
      reason_category: dto.reason_category,
      reason_detail: dto.reason_detail.trim(),
      device_uuid: dto.device_uuid || null,
      has_photo: hasPhoto,
      photo_purged_at: null,
      status: 'PENDING',
      reviewer_id: null,
      reviewer_name: null,
      reviewer_notes: null,
      reviewed_at: null,
      attendance_id: null,
      created_at: dto.timestamp || new Date().toISOString(),
    };

    safeSetStorage('smart_absensi_attendance_incidents', JSON.stringify([item, ...list].slice(0, 100)));
    return item;
  }

  public async getAttendanceIncidents(
    filter?: { status?: AttendanceIncidentStatus | 'ALL'; date?: string; limit?: number },
    token?: string
  ): Promise<AttendanceIncidentItem[]> {
    const role = this.resolveMockActorRole(token);
    const isManager = ['ADMIN', 'SUPERADMIN', 'OPERATOR', 'KEPSEK'].includes(role);
    const authUser = useAuthStore.getState().user;
    let items = this.getStoredAttendanceIncidents();

    if (!isManager && authUser?.id) {
      items = items.filter((r) => r.user_id === authUser.id);
    }
    if (filter?.status && filter.status !== 'ALL') {
      items = items.filter((r) => r.status === filter.status);
    }
    if (filter?.date) {
      items = items.filter((r) => r.incident_date === filter.date);
    }
    return items.slice(0, filter?.limit || 30);
  }

  public async getAttendanceIncidentPhotoUrl(
    incidentId: string,
    token?: string
  ): Promise<IncidentPhotoUrlResult> {
    const role = this.resolveMockActorRole(token);
    const isManager = ['ADMIN', 'SUPERADMIN', 'OPERATOR', 'KEPSEK'].includes(role);
    const authUser = useAuthStore.getState().user;
    const item = this.getStoredAttendanceIncidents().find((r) => r.id === incidentId);
    if (!item) {
      throw new Error('Pengajuan kendala tidak ditemukan.');
    }
    if (!isManager && item.user_id !== authUser?.id) {
      throw new Error('Anda tidak berwenang mengakses foto pengajuan pengguna lain.');
    }
    if (!item.has_photo) {
      throw new Error('Foto bukti tidak tersedia atau telah dibersihkan setelah 14 hari.');
    }
    let blobMap: Record<string, string> = {};
    try {
      blobMap = JSON.parse(safeGetStorage('smart_absensi_mock_incident_blobs') || '{}') || {};
    } catch {}
    return {
      signedUrl: blobMap[incidentId] || '',
      expiresInSeconds: 300,
    };
  }

  public async reviewAttendanceIncident(
    dto: ReviewAttendanceIncidentDTO,
    token?: string
  ): Promise<AttendanceIncidentItem> {
    const role = this.resolveMockActorRole(token);
    if (!['ADMIN', 'SUPERADMIN', 'OPERATOR', 'KEPSEK'].includes(role)) {
      throw new Error('Hanya Admin, Operator, atau Kepala Sekolah yang berwenang memverifikasi kendala presensi.');
    }

    const list = this.getStoredAttendanceIncidents();
    const idx = list.findIndex((r) => r.id === dto.incident_id);
    if (idx < 0) {
      throw new Error('Pengajuan kendala presensi tidak ditemukan.');
    }
    const target = list[idx];
    if (target.status !== 'PENDING') {
      throw new Error(`Pengajuan ini sudah diverifikasi sebelumnya (${target.status}).`);
    }
    if (dto.decision === 'REJECTED' && (!dto.reviewer_notes || dto.reviewer_notes.trim().length < 4)) {
      throw new Error('Tuliskan alasan penolakan minimal 4 karakter.');
    }

    const authUser = useAuthStore.getState().user;
    const nowIso = new Date().toISOString();
    let attId: string | null = null;

    if (dto.decision === 'APPROVED') {
      const scanRes = await this.scanAttendance({
        token: token || 'MOCK_ADMIN_TOKEN',
        qr_seed: `VERIFIED_FALLBACK_${target.id}`,
        user_id: target.user_id,
        user_lat: CONSTANTS.DEFAULTS.GEOFENCE_LAT,
        user_lng: CONSTANTS.DEFAULTS.GEOFENCE_LNG,
        device_uuid: target.device_uuid || 'DEV_FALLBACK',
        distance_meters: 0,
        verification_method: 'VERIFIED_FALLBACK',
        attendance_source: 'VERIFIED_FALLBACK',
        attempt_action: target.attempt_action,
        bypass_time_window: true,
        timestamp: target.created_at,
      });
      attId = scanRes.attendance_id;
    }

    const updated: AttendanceIncidentItem = {
      ...target,
      status: dto.decision,
      reviewer_id: authUser?.id || 'usr_admin',
      reviewer_name: authUser?.full_name || 'Admin / Operator',
      reviewer_notes: dto.reviewer_notes?.trim() || (dto.decision === 'APPROVED' ? 'Diverifikasi sah.' : ''),
      reviewed_at: nowIso,
      attendance_id: attId,
    };

    list[idx] = updated;
    safeSetStorage('smart_absensi_attendance_incidents', JSON.stringify(list));
    return updated;
  }

  public async deleteCounselingRecord(id: string, _token?: string): Promise<boolean> {
    const list = this.getStoredCounseling();
    const filtered = list.filter((item) => item.id !== id);
    if (filtered.length === list.length) return false;

    safeSetStorage('smart_absensi_counseling_records', JSON.stringify(filtered));
    return true;
  }

}
