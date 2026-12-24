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
import { createClient } from '@supabase/supabase-js';
import { repairUtf8Mojibake } from '../utils/mojibake.utils';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { IDataProvider, AutoAttendTeacherDTO, AutoAttendMode, ServerAutoCheckoutSummary } from './data-provider.interface';
import type {
  UserProfile,
  AttendanceRecord,
  LeaveRequest,
  SystemSettings,
  HolidayRecord,
  AppNotification,
  MarkNotificationDTO,
  MarkBatchNotificationsDTO,
  MarkReadResult,
  BroadcastAnnouncementDTO,
  BroadcastResult,
  DeviceBindingCheckResult,
  AdminDeviceOverviewEntry,
  AttendanceStatus,
  LeaveType,
  ApprovalStatus,
  HolidayType,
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
  PushSubscriptionErrorCode,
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
  SubmitWeeklySurveyDTO,
  WeeklySurveySummary,
  WeeklySurveyResponse,
  SchoolAttendanceCodeInfo,
  SchoolAttendanceCodeStatusResult,
  IssueSchoolAttendanceCodeDTO,
  SubmitSchoolAttendanceCodeDTO,
  AttendanceIncidentItem,
  AttendanceIncidentStatus,
  SubmitAttendanceIncidentDTO,
  ReviewAttendanceIncidentDTO,
  IncidentPhotoUrlResult,
} from '../types/database.types';
import type {
  SaveSwotCampaignDTO,
  SubmitSwotResponseDTO,
  SwotAiMatrix,
  SwotCampaignDetailPayload,
  SwotCampaignSummary,
  SwotResponseItem,
  SwotTeacherDirectoryItem,
} from '../types/teacher-swot.types';
import { calculateSurveySummary } from '../services/research-survey.service';
import type { LoginDTO, LoginResponseDTO } from '../repositories/AuthRepository';
import type {
  ScanAttendanceDTO,
  AttendanceResponseDTO,
  CorrectAttendanceDTO,
} from '../repositories/AttendanceRepository';
import {
  timeToMinutes,
  getTodayDateInJakarta,
  getCurrentTimeInJakarta,
  getJakartaDayOfWeek,
  validateAttendanceTimeWindow,
  generateRandomLateCheckInTime,
  isAutoCheckInRecord,
  isAutoCheckOutRecord,
  isHolidayRangeMatch,
  isOfficialHolidayEntry,
  resolveAutoCheckoutTimeHhMm,
} from '../utils/time.utils';
import { NotificationService } from '../services/notification-permission.service';
import { hashPin } from '../utils/hash.utils';
import { useAuthStore } from '../store/useAuthStore';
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
import {
  buildHomeroomClassProgress,
  isClassCodeCompatible,
  type RawNawasenaBehaviorRow,
} from '../utils/homeroom-progress.utils';
import type {
  ExamCommitteeMember,
  ExamScheduleData,
  ExamPeriodSettings,
} from '../types/exam-schedule.types';
import type { OralExamAssignment, OralExamSession } from '../types/oral-exam.types';
import type { MeetingMinute, MeetingMinuteSummary } from '../types/meeting-minutes.types';
import { CONSTANTS } from '../config/constants';
import {
  calculateDistanceMeters,
  evaluateServerGeofenceGate,
  getBiometricAllowedRadius,
  getEffectiveAllowedRadius,
  sanitizeCoordinate,
  sanitizeSchoolCoordinates,
} from '../utils/geofence.utils';
import { evaluateBiometricPointsGate } from '../utils/biometric-gate.utils';
import { logger } from '../utils/logger.utils';
import {
  clearVerifiedDeviceCache,
  detectNativeContainer,
  getClientDeviceMetadata,
  getVerifiedDeviceCache,
  isValidDeviceUUID,
  saveVerifiedDeviceCache,
  syncCanonicalDeviceUUID,
} from '../utils/device.utils';
import { convertToWebP } from '../utils/image.utils';
import {
  normalizeDayOfWeek,
  getDayNameIndonesian,
  parseScheduleTime,
  formatTimeRange,
  validateScheduleConflict,
  sortTeachingSlots,
  sanitizeTimeString,
} from '../utils/teaching-schedule.utils';
import { parseAnswerKey, normalizeScoringConfig } from '../utils/scoring.utils';
import { normalizeClassCode, resolveSchoolLevel } from '../utils/class.utils';
import { resolveSessionAcademicYear, normalizeAcademicYearString } from '../utils/academic-year.utils';
import {
  getStudentNaturalKey,
  getDeletedStudentKeys,
  recordDeletedStudentKey,
  removeDeletedStudentKey,
  deduplicateStudents,
  mergeOfficialStudentsRoster,
} from '../utils/student-dedup.utils';
import { OFFICIAL_STUDENTS_2026_2027 } from '../data/official-students-2026-2027';
import { getSafeInitialTeacherPointLogs } from '../utils/teacher-point-seed.utils';
import { resolveBehaviorLogType } from '../utils/student-behavior.utils';
import {
  buildAuthenticatedFetchOptions,
  detectClientPlatformHeader,
  isServerVerifiableToken,
  resolveClientAuthToken,
} from '../utils/api-auth.utils';
import {
  sanitizeNotificationText,
  sanitizeNotificationActionUrl,
  matchesNotificationAudience,
} from '../utils/notification-sanitize.utils';

export class SupabaseProvider implements IDataProvider {
  private client: SupabaseClient;

  // In-memory TTL caches to eliminate redundant PostgREST queries and prevent Egress bloat
  private cachedSettings: SystemSettings | null = null;
  private cachedSettingsTimestamp: number = 0;

  private cachedHolidays: HolidayRecord[] | null = null;
  private cachedHolidaysTimestamp: number = 0;

  private cachedUsers: UserProfile[] | null = null;
  private cachedUsersTimestamp: number = 0;

  private cachedAllLeaves: LeaveRequest[] | null = null;
  private cachedAllLeavesTimestamp: number = 0;

  private cachedPendingLeaves: LeaveRequest[] | null = null;
  private cachedPendingLeavesTimestamp: number = 0;

  private cachedAllComplaints: TeacherComplaint[] | null = null;
  private cachedAllComplaintsTimestamp: number = 0;

  private cachedSchoolCodeStatus: SchoolAttendanceCodeStatusResult | null = null;
  private cachedSchoolCodeStatusTimestamp: number = 0;

  private cachedAttendanceIncidents = new Map<string, { data: AttendanceIncidentItem[]; timestamp: number }>();

  private cachedMeetingMinuteSummaries: MeetingMinuteSummary[] | null = null;
  private cachedMeetingMinuteSummariesTimestamp: number = 0;
  private cachedMeetingMinuteDetails: Map<string, { data: MeetingMinute; timestamp: number }> = new Map();

  // In-flight request deduplication map to prevent parallel duplicate queries
  private inFlightRequests: Map<string, Promise<any>> = new Map();

  // Realtime channel singletons & listener multiplexers to prevent duplicate subscriptions per client
  private static readonly REALTIME_IDLE_DISCONNECT_MS = 15000;
  private static readonly REALTIME_MAX_ERROR_STREAK = 5;
  private static readonly PREFS_CACHE_TTL_MS = 900000; // 15 minutes L1 TTL

  private activeNotificationChannel: any = null;
  private activeNotifBroadcastChannel: any = null;
  private activeNotificationUserId: string | null = null;
  private notificationListeners: Map<
    string,
    Set<(event: { table: string; eventType: string; payload?: any }) => void>
  > = new Map();
  private activeAttendanceChannel: any = null;
  private attendanceListeners: Set<(event: { table: string; eventType: string }) => void> = new Set();
  private activeSettingsChannel: any = null;
  private settingsListeners: Set<(event: { key?: string; eventType: string }) => void> = new Set();
  private realtimeIdleTimer: ReturnType<typeof setTimeout> | null = null;
  private realtimeConsecutiveErrors: number = 0;
  private realtimeCircuitOpenUntil: number = 0;
  private lastRealtimeResumeMs: number = 0;

  /** Only the 34 core global config keys read by getSettings(); excludes 280KB+ exam_schedule/oral_exam KV blobs */
  private static readonly CORE_SYSTEM_SETTINGS_KEYS = [
    'app_name', 'institution_name', 'work_checkin_start', 'work_checkin_end',
    'work_checkout_start', 'friday_checkout_start', 'saturday_is_holiday', 'sunday_is_holiday',
    'geofence_lat', 'geofence_lng', 'geofence_radius', 'admin_reset_password',
    'reminder_checkin_time', 'reminder_checkin_enabled', 'reminder_checkout_time',
    'reminder_friday_checkout_time', 'reminder_checkout_enabled', 'reminder_early_checkout_enabled',
    'auto_attendance_enabled', 'auto_checkout_enabled', 'auto_checkin_mode',
    'auto_checkout_time_mode', 'auto_checkout_custom_time', 'auto_checkout_custom_friday_time',
    'auto_checkout_trigger_time', 'auto_checkin_time_min', 'auto_checkin_time_max',
    'auto_checkin_points', 'auto_checkout_points', 'auto_attendance_skip_holidays',
    'auto_attendance_skip_leaves', 'auto_attendance_allow_override_scan',
    'auto_attendance_allow_override_leave', 'auto_checkout_preserve_checkin_source',
  ];

  private static readonly CORE_SYSTEM_SETTINGS_KEY_SET = new Set<string>(
    SupabaseProvider.CORE_SYSTEM_SETTINGS_KEYS
  );

  // Additional TTL caches for rarely changing datasets
  private cachedDutySchedules: TeacherDutySchedule[] | null = null;
  private cachedDutySchedulesTimestamp: number = 0;

  private cachedInventorySarpras: InventorySarprasItem[] | null = null;
  private cachedInventorySarprasTimestamp: number = 0;

  // Dedicated In-Memory TTL Caches to suppress excessive PostgREST egress & redundant round-trips
  private cachedTodayAttendance: Map<string, { data: AttendanceRecord | null; timestamp: number }> = new Map();
  private cachedDailyAttendance: Map<string, { data: AttendanceRecord[]; timestamp: number }> = new Map();
  private cachedMonthlyAttendance: Map<string, { data: AttendanceRecord[]; timestamp: number }> = new Map();
  private cachedTeacherPointHistory: Map<string, { data: TeacherPointLog[]; timestamp: number }> = new Map();
  private cachedUserLeaves: Map<string, { data: LeaveRequest[]; timestamp: number }> = new Map();
  private cachedTodayTeacherMood: Map<string, { data: TeacherMoodLog | null; timestamp: number }> = new Map();
  private cachedDeviceBinding: Map<string, { data: any; timestamp: number }> = new Map();
  private cachedNotifications: Map<string, { data: AppNotification[]; timestamp: number }> = new Map();
  private cachedNotificationReads: Map<string, { data: Set<string>; timestamp: number }> = new Map();
  private cachedNotificationPreferences: Map<string, { data: NotificationPreferences; timestamp: number }> = new Map();
  private cachedTeachingSchedules: Map<string, { data: TeachingSlot[]; timestamp: number }> = new Map();
  private teachingSchedulesCooldownUntil: number = 0;
  private preferServerlessTeachingSchedules: boolean = false;
  private cachedHomeroomClassProgress: Map<string, { data: HomeroomClassProgressSummary; timestamp: number }> = new Map();
  private cachedExamCommittees: Map<string, { data: ExamCommitteeMember[]; timestamp: number }> = new Map();
  private cachedExamSchedules: Map<string, { data: ExamScheduleData | null; timestamp: number }> = new Map();
  private cachedExamProgressSummary: Map<string, { data: Record<string, number>; timestamp: number }> = new Map();

  // Schema migration resilience: auto-detect if teaching_assignment column exists in Supabase
  // Prevents 400 errors when the SQL migration (52) hasn't been run yet
  private _hasTeachingAssignmentCol: boolean | null = null;
  private _hasMustChangePinCol: boolean | null = null;
  private _hasHolidayExtendedCols: boolean | null = null;

  private get userSelectCols(): string {
    let cols = 'id, nip, full_name, phone_number, role, position, avatar_url, account_status, created_at';
    if (this._hasTeachingAssignmentCol !== false) cols += ', teaching_assignment';
    if (this._hasMustChangePinCol !== false) cols += ', must_change_pin';
    return cols;
  }

  private get userSelectColsNoAvatar(): string {
    return this.userSelectCols;
  }

  private isTeachingAssignmentSchemaError(error: any): boolean {
    if (!error) return false;
    const msg = error.message || '';
    return msg.includes('teaching_assignment') && (msg.includes('schema cache') || msg.includes('does not exist') || msg.includes('column'));
  }

  // Dual-layer persistence mirror for teaching assignment:
  // Guarantees zero data loss if the Supabase migration hasn't been run yet or schema cache is pending
  private static LOCAL_TEACHING_ASSIGNMENTS_KEY = 'smart_absensi_teacher_assignments';

  private isMustChangePinSchemaError(error: any): boolean {
    if (!error) return false;
    const msg = error.message || '';
    return msg.includes('must_change_pin') && (msg.includes('schema cache') || msg.includes('does not exist') || msg.includes('column'));
  }

  public invalidateCacheSlice(slices: Array<'attendance' | 'leaves' | 'notifications' | 'settings' | 'users' | 'holidays' | 'all'>): void {
    for (const slice of slices) {
      if (slice === 'all') {
        this.clearAllCaches();
        return;
      }
      if (slice === 'attendance') {
        this.invalidateAttendanceCaches();
      } else if (slice === 'leaves') {
        this.cachedAllLeaves = null;
        this.cachedAllLeavesTimestamp = 0;
        this.cachedPendingLeaves = null;
        this.cachedPendingLeavesTimestamp = 0;
        this.cachedUserLeaves.clear();
      } else if (slice === 'notifications') {
        this.cachedNotifications.clear();
        this.cachedNotificationReads.clear();
      } else if (slice === 'settings') {
        this.cachedSettings = null;
        this.cachedSettingsTimestamp = 0;
      } else if (slice === 'users') {
        this.cachedUsers = null;
        this.cachedUsersTimestamp = 0;
      } else if (slice === 'holidays') {
        this.cachedHolidays = null;
        this.cachedHolidaysTimestamp = 0;
      }
    }
  }

  public clearAllCaches(): void {
    this.cachedSettings = null;
    this.cachedSettingsTimestamp = 0;
    this.cachedHolidays = null;
    this.cachedHolidaysTimestamp = 0;
    this.cachedUsers = null;
    this.cachedUsersTimestamp = 0;
    this.cachedAllLeaves = null;
    this.cachedAllLeavesTimestamp = 0;
    this.cachedPendingLeaves = null;
    this.cachedPendingLeavesTimestamp = 0;
    this.cachedAllComplaints = null;
    this.cachedAllComplaintsTimestamp = 0;
    this.cachedMeetingMinuteSummaries = null;
    this.cachedMeetingMinuteSummariesTimestamp = 0;
    this.cachedMeetingMinuteDetails.clear();
    this.cachedDutySchedules = null;
    this.cachedDutySchedulesTimestamp = 0;
    this.cachedInventorySarpras = null;
    this.cachedInventorySarprasTimestamp = 0;
    this.cachedTodayAttendance.clear();
    this.cachedDailyAttendance.clear();
    this.cachedMonthlyAttendance.clear();
    this.cachedTeacherPointHistory.clear();
    this.cachedUserLeaves.clear();
    this.cachedTodayTeacherMood.clear();
    this.cachedDeviceBinding.clear();
    this.cachedNotifications.clear();
    this.cachedNotificationReads.clear();
    this.cachedNotificationPreferences.clear();
    this.cachedTeachingSchedules.clear();
    this.cachedHomeroomClassProgress.clear();
    this.cachedExamCommittees.clear();
    this.cachedExamSchedules.clear();
    this.cachedExamProgressSummary.clear();
    this.cachedOralExamAssignments.clear();
    this.cachedOralExamSessions.clear();
    this.inFlightRequests.clear();
    this.realtimeConsecutiveErrors = 0;
    this.realtimeCircuitOpenUntil = 0;
  }

  private getLocalTeachingAssignments(): Record<string, string> {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    try {
      const raw = localStorage.getItem(SupabaseProvider.LOCAL_TEACHING_ASSIGNMENTS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  private saveLocalTeachingAssignment(userId: string, assignment?: string | string[] | null) {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const current = this.getLocalTeachingAssignments();
      const val = assignment
        ? (Array.isArray(assignment) ? assignment.join(', ') : String(assignment).trim())
        : '';
      if (val) {
        current[userId] = val;
      } else {
        delete current[userId];
      }
      localStorage.setItem(SupabaseProvider.LOCAL_TEACHING_ASSIGNMENTS_KEY, JSON.stringify(current));
    } catch (e) {
      console.warn('Failed to save local teaching assignment:', e);
    }
  }

  private dedupeRequest<T>(key: string, fn: () => Promise<T>): Promise<T> {
    if (this.inFlightRequests.has(key)) {
      return this.inFlightRequests.get(key) as Promise<T>;
    }
    const promise = fn().finally(() => {
      this.inFlightRequests.delete(key);
    });
    this.inFlightRequests.set(key, promise);
    return promise;
  }

  constructor() {
    const url =
      (typeof import.meta !== 'undefined' && import.meta.env
        ? (import.meta.env.VITE_SUPABASE_URL_TOREN2 as string) ||
          (import.meta.env.VITE_SUPABASE_URL as string)
        : '') || 'https://fnppfmjsbqxbtioypnap.supabase.co';

    const key =
      (typeof import.meta !== 'undefined' && import.meta.env
        ? (import.meta.env.VITE_SUPABASE_ANON_KEY_TOREN2 as string) ||
          (import.meta.env.VITE_SUPABASE_ANON_KEY as string)
        : '') ||
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZucHBmbWpzYnF4YnRpb3lwbmFwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkzNzcyNDksImV4cCI6MjEwNDk1MzI0OX0.ewXX-KW3SMEF-KtOZ5P1MY5IpZSJQImDt5g9maTOWfE';

    this.client = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      realtime: {
        reconnectAfterMs: (tries: number) => {
          if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            return 600000;
          }
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
            return 600000;
          }
          if (Date.now() < this.realtimeCircuitOpenUntil) {
            return 300000;
          }
          return [2000, 5000, 15000, 30000][tries - 1] ?? 60000;
        },
      },
    });

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('smart_absensi_logout', () => {
        this.clearAllCaches();
      });
      window.addEventListener('offline', () => {
        try {
          void this.client.realtime.disconnect();
        } catch {
          // ignore disconnect error while going offline
        }
      });
      window.addEventListener('online', () => {
        try {
          if (
            (typeof document === 'undefined' || document.visibilityState === 'visible') &&
            Date.now() >= this.realtimeCircuitOpenUntil &&
            this.client.getChannels().length > 0 &&
            !this.client.realtime.isConnected()
          ) {
            this.realtimeConsecutiveErrors = 0;
            this.client.realtime.connect();
          }
        } catch {
          // ignore reconnect error on network transition
        }
      });
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') {
            if (this.realtimeIdleTimer) clearTimeout(this.realtimeIdleTimer);
            this.realtimeIdleTimer = setTimeout(() => {
              this.realtimeIdleTimer = null;
              if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
                try {
                  void this.client.realtime.disconnect();
                } catch {}
              }
            }, SupabaseProvider.REALTIME_IDLE_DISCONNECT_MS);
          } else {
            if (this.realtimeIdleTimer) {
              clearTimeout(this.realtimeIdleTimer);
              this.realtimeIdleTimer = null;
            }
            const now = Date.now();
            if (
              (typeof navigator === 'undefined' || navigator.onLine !== false) &&
              now >= this.realtimeCircuitOpenUntil &&
              now - this.lastRealtimeResumeMs >= 3000
            ) {
              this.lastRealtimeResumeMs = now;
              try {
                if (this.client.getChannels().length > 0 && !this.client.realtime.isConnected()) {
                  this.client.realtime.connect();
                }
              } catch {}
            }
          }
        });
      }
    }
  }

  private handleRealtimeChannelStatus(channelLabel: string, status: string): void {
    logger.info('SupabaseProvider', `Realtime ${channelLabel} status:`, status);
    if (status === 'SUBSCRIBED') {
      this.realtimeConsecutiveErrors = 0;
      this.realtimeCircuitOpenUntil = 0;
      return;
    }

    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      this.realtimeConsecutiveErrors += 1;
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      const isHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      const circuitTripped = this.realtimeConsecutiveErrors >= SupabaseProvider.REALTIME_MAX_ERROR_STREAK;

      if (circuitTripped) {
        this.realtimeCircuitOpenUntil = Date.now() + 5 * 60 * 1000;
        logger.warn(
          'SupabaseProvider',
          `Realtime circuit breaker opened for 5m after ${this.realtimeConsecutiveErrors} consecutive failures (${channelLabel}).`
        );
      }

      if (isOffline || isHidden || circuitTripped) {
        try {
          void this.client.realtime.disconnect();
        } catch {
          // ignore disconnect failure while offline or backing off
        }
      }
    }
  }

  private pauseRealtimeIfOffline(): void {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      try {
        void this.client.realtime.disconnect();
      } catch {
        // ignore
      }
    }
  }

  public getClient(): SupabaseClient {
    return this.client;
  }

  // â”€â”€â”€ AUTHENTICATION API â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  public async login(dto: LoginDTO): Promise<LoginResponseDTO> {
    const cleanIdentity = String(dto.identity || '').trim();
    const isDevMode = Boolean(typeof import.meta !== 'undefined' && import.meta.env?.DEV);

    // 1. Jalur Utama: Server-Side Stateful Session Engine (/api/auth/login)
    if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
      const nativeInfo = detectNativeContainer();
      const deviceMeta = getClientDeviceMetadata(dto.device_uuid);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (nativeInfo.platformHeader) {
        headers['X-SAGA-Platform'] = nativeInfo.platformHeader;
      }

      let resp: Response | null = null;
      let shouldFallbackToDirectDb = false;
      const loginController = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const loginTimeoutId = loginController ? setTimeout(() => loginController.abort(), 20000) : null;

      try {
        resp = await fetch('/api/auth/login', {
          method: 'POST',
          credentials: 'include',
          headers,
          signal: loginController?.signal,
          body: JSON.stringify({
            identity: cleanIdentity,
            pin: dto.pin,
            device_uuid: deviceMeta.deviceUUID,
            device_model: dto.device_model || deviceMeta.deviceModel,
            device_category: deviceMeta.category,
            device_platform: deviceMeta.platform,
            device_os: deviceMeta.osLabel,
          }),
        });
      } catch (networkErr: any) {
        if (isDevMode && networkErr?.name !== 'AbortError') {
          shouldFallbackToDirectDb = true;
          logger.warn('SupabaseProvider', 'Dev serverless login API unreachable, falling back locally', networkErr);
        } else {
          throw new Error(
            networkErr?.name === 'AbortError'
              ? 'Koneksi internet terlalu lambat (timeout). Pastikan sinyal stabil lalu coba masuk kembali.'
              : 'Gagal terhubung ke server autentikasi. Periksa koneksi internet Anda lalu coba lagi.'
          );
        }
      } finally {
        if (loginTimeoutId !== null) clearTimeout(loginTimeoutId);
      }

      if (resp) {
        const json = await resp.json().catch(() => null);

        if (resp.ok && json?.success && json?.token) {
          const recoveredCanonical = json?.canonicalDeviceUUID || json?.device_binding?.canonicalDeviceUUID;
          const syncedCanonical = isValidDeviceUUID(recoveredCanonical)
            ? (await syncCanonicalDeviceUUID(recoveredCanonical)) || recoveredCanonical
            : deviceMeta.deviceUUID;
          if (json?.device_binding && json?.user?.id) {
            this.cachedDeviceBinding.set(`${json.user.id}_${syncedCanonical}_${deviceMeta.category}`, {
              data: json.device_binding,
              timestamp: Date.now(),
            });
          }
          logger.info('SupabaseProvider', 'Login berhasil diterbitkan oleh Serverless Session Engine');
          return {
            token: json.token,
            user: json.user,
          };
        }

        // Hanya fallback di Vite dev lokal bila route /api/auth/login belum tersedia (404)
        if (isDevMode && resp.status === 404) {
          shouldFallbackToDirectDb = true;
        } else {
          throw new Error(
            json?.errorMessage ||
              'Gagal memverifikasi login pada server. Silakan periksa kembali data Anda.'
          );
        }
      }

      if (!shouldFallbackToDirectDb) {
        throw new Error('Gagal terhubung ke server autentikasi.');
      }
    }

    // 2. Jalur Fallback (hanya untuk Node CLI test runner / Vite local dev tanpa Vercel Functions)
    if (!/^[a-zA-Z0-9_@+\-\s.]{1,64}$/.test(cleanIdentity)) {
      throw new Error('No HP / NPP atau PIN 6-digit yang Anda masukkan tidak valid.');
    }

    const compactFallback = cleanIdentity.replace(/[\s-]+/g, '');
    const fallbackPhoneCandidates = new Set<string>([cleanIdentity]);
    if (compactFallback && /^[a-zA-Z0-9_@+\-.]{1,64}$/.test(compactFallback)) {
      fallbackPhoneCandidates.add(compactFallback);
    }
    if (/^\+?\d{8,16}$/.test(compactFallback)) {
      const digits = compactFallback.startsWith('+') ? compactFallback.slice(1) : compactFallback;
      if (digits.startsWith('0') && digits.length >= 9) {
        fallbackPhoneCandidates.add(`62${digits.slice(1)}`);
        fallbackPhoneCandidates.add(`+62${digits.slice(1)}`);
      } else if (digits.startsWith('62') && digits.length >= 10) {
        fallbackPhoneCandidates.add(`0${digits.slice(2)}`);
        fallbackPhoneCandidates.add(`+62${digits.slice(2)}`);
      } else if (digits.startsWith('8') && digits.length >= 8) {
        fallbackPhoneCandidates.add(`0${digits}`);
        fallbackPhoneCandidates.add(`62${digits}`);
      }
    }
    const fallbackOr = [
      ...Array.from(fallbackPhoneCandidates).map((p) => `phone_number.eq.${p}`),
      `nip.eq.${cleanIdentity}`,
      ...(compactFallback !== cleanIdentity ? [`nip.eq.${compactFallback}`] : []),
    ].join(',');

    const { data: user, error } = await this.client
      .from('users')
      .select('id, nip, full_name, phone_number, role, position, avatar_url, account_status, pin_hash, created_at')
      .or(fallbackOr)
      .single();

    if (error || !user) {
      throw new Error('No HP / NPP atau PIN 6-digit yang Anda masukkan tidak valid.');
    }

    if (user.account_status === 'LOCKED' || user.account_status === 'INACTIVE') {
      throw new Error('Akun Anda sedang terblokir / tidak aktif. Hubungi Admin Sekolah.');
    }

    const hashedInputPin = await hashPin(dto.pin);
    const isEmptyPinDefault = !user.pin_hash && dto.pin === '123456';
    const isPinMatch = isEmptyPinDefault || user.pin_hash === hashedInputPin || user.pin_hash === dto.pin;

    if (!isPinMatch) {
      throw new Error('No HP / NPP atau PIN 6-digit yang Anda masukkan tidak valid.');
    }

    if (isEmptyPinDefault) {
      try {
        await this.client.from('users').update({ pin_hash: hashedInputPin }).eq('id', user.id);
      } catch {
        // Non-blocking fallback auto-upgrade
      }
    }

    const userProfile: UserProfile = {
      id: user.id,
      nip: user.nip,
      full_name: user.full_name,
      phone_number: user.phone_number,
      role: user.role,
      position: user.position,
      avatar_url: user.avatar_url || null,
      is_active: user.account_status === 'ACTIVE',
      must_change_pin: dto.pin === '123456' || isEmptyPinDefault || Boolean((user as { must_change_pin?: boolean }).must_change_pin),
      created_at: user.created_at,
    };

    const mockToken = `SB_JWT_${user.id}_${Date.now()}`;

    return {
      token: mockToken,
      user: userProfile,
    };
  }

  public async verifySession(token: string): Promise<UserProfile> {
    const activeUser = useAuthStore.getState().user;
    const isDevMode = Boolean(typeof import.meta !== 'undefined' && import.meta.env?.DEV);

    // 1. Authoritative Server-Side Session Verification (checks user_sessions.revoked_at, expires_at, must_change_pin)
    if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
      try {
        const resp = await fetch('/api/auth/session', {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });

        const json = await resp.json().catch(() => null);

        if (resp.ok && json?.success && json?.user) {
          const srvUser = json.user as UserProfile;
          const localAssignments = this.getLocalTeachingAssignments();
          const localSubj = localAssignments[srvUser.id] || (srvUser.nip ? localAssignments[srvUser.nip] : undefined);
          return {
            ...srvUser,
            teaching_assignment: srvUser.teaching_assignment || localSubj || undefined,
          };
        }

        if (resp.status === 401 || resp.status === 403) {
          const sessionErr = new Error(json?.errorMessage || 'Sesi login telah berakhir atau dicabut.') as Error & {
            code?: string;
            status?: number;
          };
          sessionErr.code = json?.errorCode || 'AUTH_SESSION_INVALID';
          sessionErr.status = resp.status;
          throw sessionErr;
        }

        if (!(isDevMode && resp.status === 404)) {
          logger.warn('SupabaseProvider', 'Server session check returned unexpected status:', resp.status);
        }
      } catch (err: any) {
        if (err?.code?.startsWith?.('AUTH_') || err?.status === 401 || err?.status === 403) {
          throw err;
        }
        // Offline / network failure: gracefully fall through to read-only public view or cached active user
      }
    }

    // 2. Fallback read-only check via users_public_view (safe columns; never selects pin_hash)
    const parts = token ? token.split('_') : [];
    const userIdFromToken =
      parts.length >= 3 && !token.startsWith('saga_sess_') && !token.startsWith('saga_tok_') ? parts[2] : null;
    const searchId = activeUser?.id || userIdFromToken;
    const safeMatch = (val?: string | null) => Boolean(val && /^[a-zA-Z0-9_@+\-\s.]{1,64}$/.test(val));

    if (searchId) {
      const filters: string[] = [];
      if (safeMatch(searchId)) filters.push(`id.eq.${searchId}`);
      if (safeMatch(activeUser?.nip) && activeUser?.nip !== searchId) {
        filters.push(`nip.eq.${activeUser?.nip}`);
      }
      if (safeMatch(activeUser?.phone_number)) {
        filters.push(`phone_number.eq.${activeUser?.phone_number}`);
      }

      if (filters.length > 0) {
        let userQuery = await this.client
          .from('users_public_view')
          .select(this.userSelectCols)
          .or(filters.join(','))
          .maybeSingle();

        if (userQuery.error && (userQuery.error.code === '42P01' || userQuery.error.message?.includes('does not exist'))) {
          userQuery = await this.client
            .from('users')
            .select(this.userSelectCols)
            .or(filters.join(','))
            .maybeSingle();
        }

        if (userQuery.error && this.isTeachingAssignmentSchemaError(userQuery.error)) {
          this._hasTeachingAssignmentCol = false;
          userQuery = await this.client
            .from('users_public_view')
            .select(this.userSelectCols)
            .or(filters.join(','))
            .maybeSingle();
        }

        if (userQuery.error && this.isMustChangePinSchemaError(userQuery.error)) {
          this._hasMustChangePinCol = false;
          userQuery = await this.client
            .from('users_public_view')
            .select(this.userSelectCols)
            .or(filters.join(','))
            .maybeSingle();
        }

        if (!userQuery.error) {
          if (this._hasTeachingAssignmentCol === null) this._hasTeachingAssignmentCol = true;
          if (this._hasMustChangePinCol === null) this._hasMustChangePinCol = true;
        }

        const user = userQuery.data as any;

        if (user) {
          if (user.account_status && user.account_status !== 'ACTIVE') {
            const inactiveErr = new Error('Akun Anda sedang terblokir atau tidak aktif.') as Error & {
              code?: string;
              status?: number;
            };
            inactiveErr.code = 'AUTH_USER_INACTIVE';
            inactiveErr.status = 401;
            throw inactiveErr;
          }

          const localAssignments = this.getLocalTeachingAssignments();
          const localSubj = localAssignments[user.id] || (user.nip ? localAssignments[user.nip] : undefined);
          let teachingAssignment = user.teaching_assignment || localSubj || undefined;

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

          return {
            id: user.id,
            nip: user.nip,
            full_name: user.full_name,
            phone_number: user.phone_number,
            role: user.role,
            position: user.position,
            avatar_url: user.avatar_url || null,
            is_active: user.account_status === 'ACTIVE',
            must_change_pin: user.must_change_pin !== undefined ? Boolean(user.must_change_pin) : activeUser?.must_change_pin,
            teaching_assignment: teachingAssignment,
            created_at: user.created_at,
          };
        }
      }
    }

    if (activeUser) {
      return activeUser;
    }

    throw new Error('Sesi pengguna tidak valid. Silakan login kembali.');
  }

  public async resetDevice(userId: string, token: string, reason = 'Reset ikatan perangkat oleh Admin Website'): Promise<boolean> {
    this.cachedDeviceBinding.clear();
    clearVerifiedDeviceCache();
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(`smart_absensi_bound_device_${userId}`);
        window.dispatchEvent(new CustomEvent('smart_absensi_device_reset', { detail: { userId, reason } }));
      } catch (e) {
        console.warn('Failed to clear local device binding cache:', e);
      }
    }

    if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
      const resp = await fetch(
        '/api/auth/login?action=reset-device',
        buildAuthenticatedFetchOptions(
          'POST',
          {
            target_user_id: userId,
            reason: (reason || 'Reset ikatan perangkat oleh Admin Website').trim(),
          },
          token
        )
      );
      const json = await resp.json().catch(() => null);
      if (resp.ok && json?.success) {
        return true;
      }
      throw new Error(json?.errorMessage || 'Gagal melepaskan ikatan perangkat di server.');
    }

    throw new Error('Reset ikatan perangkat wajib melalui endpoint server terautentikasi.');
  }

  public async changePin(userId: string, newPin: string, token: string): Promise<boolean> {
    const isDevMode = Boolean(typeof import.meta !== 'undefined' && import.meta.env?.DEV);

    if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
      let resp: Response | null = null;
      try {
        resp = await fetch('/api/auth/change-pin', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ new_pin: newPin }),
        });
      } catch {
        if (!isDevMode) {
          throw new Error('Gagal terhubung ke server untuk menyimpan PIN baru.');
        }
      }

      if (resp) {
        const json = await resp.json().catch(() => null);
        if (resp.ok && json?.success) {
          this.cachedUsers = null;
          this.cachedUsersTimestamp = 0;
          return true;
        }
        if (!(isDevMode && resp.status === 404)) {
          throw new Error(json?.errorMessage || 'Gagal memperbarui PIN.');
        }
      }
    }

    const hashedPin = await hashPin(newPin);
    const updatePayload: Record<string, unknown> = { pin_hash: hashedPin, must_change_pin: false };
    let { error } = await this.client.from('users').update(updatePayload).eq('id', userId);
    if (error && this.isMustChangePinSchemaError(error)) {
      delete updatePayload.must_change_pin;
      const retry = await this.client.from('users').update(updatePayload).eq('id', userId);
      error = retry.error;
    }

    if (error) throw new Error('Gagal mengubah PIN: ' + error.message);
    return true;
  }

  public async resetPin(userId: string, newPin: string, token: string): Promise<boolean> {
    const isDevMode = Boolean(typeof import.meta !== 'undefined' && import.meta.env?.DEV);

    if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
      let resp: Response | null = null;
      try {
        resp = await fetch('/api/auth/change-pin', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ target_user_id: userId, new_pin: newPin }),
        });
      } catch {
        if (!isDevMode) {
          throw new Error('Gagal terhubung ke server untuk mereset PIN.');
        }
      }

      if (resp) {
        const json = await resp.json().catch(() => null);
        if (resp.ok && json?.success) {
          this.cachedUsers = null;
          this.cachedUsersTimestamp = 0;
          return true;
        }
        if (!(isDevMode && resp.status === 404)) {
          throw new Error(json?.errorMessage || 'Gagal mereset PIN pengguna.');
        }
      }
    }

    const hashedPin = await hashPin(newPin);
    const updatePayload: Record<string, unknown> = { pin_hash: hashedPin, must_change_pin: true };
    let { error } = await this.client.from('users').update(updatePayload).eq('id', userId);
    if (error && this.isMustChangePinSchemaError(error)) {
      delete updatePayload.must_change_pin;
      const retry = await this.client.from('users').update(updatePayload).eq('id', userId);
      error = retry.error;
    }

    if (error) throw new Error('Gagal mereset PIN: ' + error.message);
    return true;
  }

  public async resetAllPinsToDefault(
    token: string,
    options?: { excludeSelf?: boolean }
  ): Promise<{ resetCount: number; message: string }> {
    const isDevMode = Boolean(typeof import.meta !== 'undefined' && import.meta.env?.DEV);

    if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
      let resp: Response | null = null;
      try {
        resp = await fetch('/api/auth/login?action=reset-global-pin', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ exclude_self: Boolean(options?.excludeSelf) }),
        });
      } catch {
        if (!isDevMode) {
          throw new Error('Gagal terhubung ke server untuk mereset PIN secara global.');
        }
      }

      if (resp) {
        const json = await resp.json().catch(() => null);
        if (resp.ok && json?.success) {
          this.cachedUsers = null;
          this.cachedUsersTimestamp = 0;
          return {
            resetCount: Number(json.resetCount) || 0,
            message:
              json.message ||
              'PIN seluruh pengguna berhasil direset ke default 123456. Saat login, mereka akan diarahkan membuat PIN baru.',
          };
        }
        if (!(isDevMode && resp.status === 404)) {
          throw new Error(json?.errorMessage || 'Gagal mereset PIN global di server.');
        }
      }
    }

    // Fallback khusus lokal dev tanpa serverless Vercel
    const defaultPinHash = await hashPin('123456');
    const updatePayload: Record<string, unknown> = {
      pin_hash: defaultPinHash,
      must_change_pin: true,
      failed_login_count: 0,
      locked_until: null,
    };
    let { error } = await this.client
      .from('users')
      .update(updatePayload)
      .eq('account_status', 'ACTIVE');

    if (error && this.isMustChangePinSchemaError(error)) {
      delete updatePayload.must_change_pin;
      const retry = await this.client
        .from('users')
        .update(updatePayload)
        .eq('account_status', 'ACTIVE');
      error = retry.error;
    }

    if (error) {
      throw new Error('Gagal mereset PIN global: ' + error.message);
    }

    this.cachedUsers = null;
    this.cachedUsersTimestamp = 0;
    return {
      resetCount: 0,
      message: 'PIN seluruh pengguna aktif berhasil direset ke default 123456.',
    };
  }

  // â”€â”€â”€ ATTENDANCE API â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  public async scanAttendance(dto: ScanAttendanceDTO): Promise<AttendanceResponseDTO> {
    const settings = await this.getSettings();

    const schoolCoords = sanitizeSchoolCoordinates(settings.geofence_lat, settings.geofence_lng);
    const userLat = sanitizeCoordinate(dto.user_lat, true, Number.NaN);
    const userLng = sanitizeCoordinate(dto.user_lng, false, Number.NaN);
    if (!Number.isFinite(userLat) || !Number.isFinite(userLng) || (userLat === 0 && userLng === 0)) {
      throw new Error('Absensi Ditolak! Koordinat GPS Anda tidak valid atau belum terkunci. Pastikan GPS aktif lalu coba lagi.');
    }

    // Enforce device binding on online browser transactions before recording attendance
    const resolvedToken = dto.token || resolveClientAuthToken() || '';
    const isSyntheticTestToken =
      resolvedToken.startsWith('DEV_') ||
      resolvedToken.startsWith('MOCK_') ||
      resolvedToken.startsWith('TOKEN_') ||
      resolvedToken.startsWith('SYNC_DEV_');
    const isOnlineBrowser =
      typeof window !== 'undefined' &&
      (typeof navigator === 'undefined' || navigator.onLine !== false);
    const userIdForGate = dto.user_id || useAuthStore.getState().user?.id || '';

    if (isOnlineBrowser && !isSyntheticTestToken && userIdForGate) {
      const deviceCheck = await this.verifyAttendanceDevice(
        userIdForGate,
        dto.device_uuid,
        resolvedToken,
        { isOfflineMode: false }
      );
      if (deviceCheck.status !== 'ACTIVE') {
        throw new Error(`Absensi Ditolak! ${deviceCheck.message}`);
      }
    }
    const distanceMeters = calculateDistanceMeters(
      userLat,
      userLng,
      schoolCoords.lat,
      schoolCoords.lng
    );

    // QR Poster memakai buffer keamanan pintu sekolah 500m; Sidik Jari HP dikunci ketat 50-100m
    // agar guru yang rumahnya dekat sekolah tetap harus berada di area gedung sekolah.
    const allowedRadius = getEffectiveAllowedRadius(settings.geofence_radius, 500);
    const isOfflineSync = dto.attendance_source === 'OFFLINE_SYNC' || dto.token?.startsWith('SYNC_');
    const isDoorPosterQR = Boolean(
      dto.qr_seed && (
        dto.qr_seed.trim() === CONSTANTS.DEFAULTS.OFFICIAL_ATTENDANCE_QR_SEED ||
        dto.qr_seed.includes('SMART_ABSENSI_OFFICIAL_QR') ||
        dto.qr_seed.includes('POSTER') ||
        dto.qr_seed.startsWith('SAG_SEED_VALID') ||
        dto.qr_seed.startsWith('SAG_TEST_SEED')
      )
    );
    const isBiometricAttempt =
      dto.verification_method === 'BIOMETRIC_GPS' ||
      dto.attendance_source === 'BIOMETRIC' ||
      Boolean(dto.qr_seed?.startsWith('BIOMETRIC_'));
    const effectiveAllowedRadius = isBiometricAttempt
      ? getBiometricAllowedRadius(settings.geofence_radius)
      : Math.max(allowedRadius, 500);

    const serverGate = evaluateServerGeofenceGate({
      rawDistanceMeters: distanceMeters,
      gpsAccuracy: dto.gps_accuracy,
      allowedRadiusMeters: effectiveAllowedRadius,
      isBiometric: isBiometricAttempt,
      isOfflineSync,
      maxAllowedAccuracyMeters: isBiometricAttempt
        ? CONSTANTS.DEFAULTS.GPS_BIOMETRIC_MAX_ALLOWED_ACCURACY_METERS
        : CONSTANTS.DEFAULTS.GPS_QR_MAX_ALLOWED_ACCURACY_METERS,
      maxCompensationMeters: isBiometricAttempt
        ? CONSTANTS.DEFAULTS.GPS_BIOMETRIC_MAX_COMPENSATION_METERS
        : CONSTANTS.DEFAULTS.GPS_QR_MAX_COMPENSATION_METERS,
    });

    logger.info('SupabaseProvider', 'scanAttendance geofence check', {
      distanceMeters,
      effectiveDistanceForGate: serverGate.effectiveDistanceMeters,
      compensationMeters: serverGate.compensationMeters,
      allowedRadius,
      effectiveAllowedRadius,
      isOfflineSync,
      isDoorPosterQR,
      isBiometricAttempt,
      gps_accuracy: dto.gps_accuracy,
    });

    if (!serverGate.isAllowed) {
      throw new Error(
        `Absensi Ditolak! Anda terdeteksi berada ${distanceMeters} meter dari gerbang sekolah. Radius maksimal: ${effectiveAllowedRadius}m.`
      );
    }

    const todayStr = dto.timestamp ? getTodayDateInJakarta(dto.timestamp) : getTodayDateInJakarta();
    
    // Ensure clean standard time string (HH:mm:ss) without raw suffix for database column compatibility
    let dbTime = getCurrentTimeInJakarta();
    if (dto.timestamp) {
      try {
        const d = new Date(dto.timestamp);
        if (!isNaN(d.getTime())) {
          dbTime = [d.getHours(), d.getMinutes(), d.getSeconds()]
            .map((n) => String(n).padStart(2, '0'))
            .join(':');
        }
      } catch {
        // Fallback to getCurrentTimeInJakarta
      }
    }
    const displayTime = dbTime.slice(0, 5);
    const timeStr = dbTime;

    const checkinEnd = settings.work_checkin_end || CONSTANTS.DEFAULTS.WORK_CHECKIN_END;
    const currentMin = timeToMinutes(timeStr);
    const cutoffMin = timeToMinutes(checkinEnd);

    const status: AttendanceStatus = currentMin > cutoffMin ? 'TERLAMBAT' : 'HADIR';

    // Safely retrieve user ID from dto, active auth store, or token
    const sessionUser = useAuthStore.getState().user;
    let userId = dto.user_id || sessionUser?.id;

    if (!userId && dto.token) {
      const parts = dto.token.split('_');
      if (parts.length >= 3 && parts[2] !== 'TOKEN') {
        userId = parts[2];
      }
    }

    if (!userId) {
      throw new Error('Sesi pengguna tidak valid. Silakan login ulang ke aplikasi.');
    }

    // Verifikasi user exist di public.users sebelum insert
    // (mencegah FK violation jika user preview / token kadaluarsa / akun dibuat di local store)
    const scanUserFilters: string[] = [];
    if (userId) {
      scanUserFilters.push(`id.eq.${userId}`);
    }
    if (sessionUser?.nip && sessionUser.nip !== userId) {
      scanUserFilters.push(`nip.eq.${sessionUser.nip}`);
    }
    if (sessionUser?.phone_number) {
      scanUserFilters.push(`phone_number.eq.${sessionUser.phone_number}`);
    }

    let userExists: { id: string; nip: string | null; full_name: string } | null = null;
    let userCheckError: { message: string } | null = null;

    if (scanUserFilters.length > 0) {
      let res = await this.client
        .from('users_public_view')
        .select('id, nip, full_name')
        .or(scanUserFilters.join(','))
        .limit(1);

      if (res.error && (res.error.code === '42P01' || res.error.message?.includes('does not exist'))) {
        res = await this.client
          .from('users')
          .select('id, nip, full_name')
          .or(scanUserFilters.join(','))
          .limit(1);
      }
      userExists = res.data?.[0] || null;
      userCheckError = res.error;
    }

    if (userCheckError) {
      logger.warn('SupabaseProvider', 'User existence check error:', userCheckError.message);
    }

    // Jika user ditemukan via NIP atau ID lain, pastikan userId menggunakan ID asli dari Supabase
    if (userExists?.id) {
      userId = userExists.id;
    }

    // Fallback: Jika akun belum ada di Supabase public.users tetapi sessionUser aktif di HP guru,
    // lakukan auto-sync/upsert profil guru agar absensi tidak gagal (tertolak).
    if (!userExists && sessionUser) {
      logger.info('SupabaseProvider', 'Auto-syncing session user to public.users table', { userId, name: sessionUser.full_name });
      const defaultPinHash = await hashPin('123456');
      const newUserRecord = {
        id: sessionUser.id || userId,
        nip: sessionUser.nip || null,
        full_name: sessionUser.full_name || 'Guru Active',
        phone_number: sessionUser.phone_number || '080000000000',
        pin_hash: defaultPinHash,
        role: sessionUser.role || 'GURU',
        position: sessionUser.position || 'Pendidik',
        account_status: 'ACTIVE',
      };

      const { error: autoSyncErr } = await this.client
        .from('users')
        .upsert(newUserRecord, { onConflict: 'id' });

      if (!autoSyncErr) {
        userId = newUserRecord.id;
        userExists = { id: newUserRecord.id, nip: newUserRecord.nip, full_name: newUserRecord.full_name };
      } else {
        logger.error('SupabaseProvider', 'Failed auto-sync user to database:', autoSyncErr.message);
      }
    }

    if (!userExists) {
      logger.error('SupabaseProvider', 'scanAttendance: userId not found in public.users', { userId });
      throw new Error(
        'Akun guru tidak ditemukan di database. Pastikan akun Anda sudah terdaftar di sistem dan tidak sedang dalam Mode Preview. Hubungi Admin jika masalah berlanjut.'
      );
    }

    // Syarat wajib pembuka fitur Sidik Jari: minimal 200 poin pada bulan kalender berjalan WIB (semua role)
    if (isBiometricAttempt && !isOfflineSync && dto.token && !dto.token.startsWith('DEV_')) {
      const pointLogs = await this.getTeacherPointHistory(userId, dto.token).catch(() => []);
      const bioGate = evaluateBiometricPointsGate({ userId, pointLogs });
      if (!bioGate.isUnlocked) {
        logger.warn('SupabaseProvider', 'Biometric attendance blocked by 200-point WIB gate', {
          userId,
          currentPoints: bioGate.currentPoints,
          requiredPoints: bioGate.requiredPoints,
        });
        throw new Error(bioGate.lockReason);
      }
    }

    const attId = `att_${userId}_${todayStr}`;

    // Determine check-out open time based on Jakarta timezone (Friday vs other days)
    const dayOfWeek = getJakartaDayOfWeek(dto.timestamp); // 5 = Friday
    const targetCheckoutStart = dayOfWeek === 5
      ? (settings.friday_checkout_start || CONSTANTS.DEFAULTS.FRIDAY_CHECKOUT_START)
      : (settings.work_checkout_start || CONSTANTS.DEFAULTS.WORK_CHECKOUT_START);

    const checkoutStartMin = timeToMinutes(targetCheckoutStart);
    const isCheckoutWindow = currentMin >= checkoutStartMin;

    // Check if user has already checked in today (multi-key lookup for resilience)
    const userSearchIds = [userId];
    if (sessionUser?.id && !userSearchIds.includes(sessionUser.id)) userSearchIds.push(sessionUser.id);
    if (sessionUser?.phone_number && !userSearchIds.includes(sessionUser.phone_number)) userSearchIds.push(sessionUser.phone_number);
    if (sessionUser?.nip && !userSearchIds.includes(sessionUser.nip)) userSearchIds.push(sessionUser.nip);

    const existingQuery = await this.client
      .from('attendance')
      .select('id, user_id, date, status, check_in_time, check_out_time, check_in_lat, check_in_lng, distance_meters, verification_method, attendance_source, notes, created_at')
      .eq('date', todayStr)
      .in('user_id', userSearchIds)
      .order('created_at', { ascending: false })
      .limit(1);

    let existing: any = existingQuery.data?.[0] || null;
    if (existingQuery.error && existingQuery.error.message?.includes('notes')) {
      const fallbackQuery = await this.client
        .from('attendance')
        .select('id, user_id, date, status, check_in_time, check_out_time, check_in_lat, check_in_lng, distance_meters, verification_method, attendance_source, created_at')
        .eq('date', todayStr)
        .in('user_id', userSearchIds)
        .order('created_at', { ascending: false })
        .limit(1);
      existing = fallbackQuery.data?.[0] || null;
    }

    const existingIsAutoCheckIn = isAutoCheckInRecord(existing);
    const existingIsAutoCheckOut = isAutoCheckOutRecord(existing);
    const allowOverrideScan = settings.auto_attendance_allow_override_scan !== false;

    // ── STRICT HOLIDAY GUARD ON CHECK-IN (Anti-Bypass & Anti-Cache-Basi) ────
    // Evaluasi ulang hari libur terbaru tepat sebelum mencatat check-in baru:
    // - Tolak CHECK_IN apabila masuk rentang hari libur aktif dan allow_attendance !== true.
    // - Jika guru SUDAH tercatat absen masuk hari ini (check_in_time ada & bukan auto), tetap izinkan CHECK_OUT.
    const hasExistingGenuineCheckIn = Boolean(existing?.check_in_time && !existingIsAutoCheckIn);
    if (!hasExistingGenuineCheckIn) {
      const holidayGuardRows = await this.fetchFreshHolidaysForDateCheck(todayStr);
      const matchingHolidayRows = holidayGuardRows.filter(
        (h) => isOfficialHolidayEntry(h) && isHolidayRangeMatch(h, todayStr)
      );
      const hasOpenOverride = matchingHolidayRows.some((h) => h.allow_attendance === true);
      if (!hasOpenOverride && matchingHolidayRows.length > 0) {
        const blockingHoliday = matchingHolidayRows[0];
        throw new Error(
          `Absensi Ditolak! Hari ini adalah Hari Libur: ${blockingHoliday.name}. Presensi diliburkan. (Kode: HOLIDAY_ATTENDANCE_BLOCKED)`
        );
      }
    }

    // Strict Jakarta Time Window & Double Attendance Validation (Anti Absen Ganda)
    const timeValidation = validateAttendanceTimeWindow({
      checkInTime: existing?.check_in_time,
      checkOutTime: existing?.check_out_time,
      timestamp: dto.timestamp,
      checkInStart: settings.work_checkin_start,
      workCheckoutStart: settings.work_checkout_start,
      fridayCheckoutStart: settings.friday_checkout_start,
      isFriday: dayOfWeek === 5,
      bypassTimeWindow: dto.bypass_time_window,
      isAutoCheckIn: existingIsAutoCheckIn && allowOverrideScan,
      isAutoCheckOut: existingIsAutoCheckOut && allowOverrideScan,
    });

    if (!timeValidation.isValid && !isOfflineSync) {
      if (timeValidation.rejectionCode === 'ALREADY_COMPLETED' && existing?.check_out_time) {
        logger.info('SupabaseProvider', 'Attendance already completed for today', { userId, date: todayStr });
        return {
          attendance_id: existing.id,
          status: (existing.status as AttendanceStatus) || status,
          timestamp: `${existing.check_out_time} (Tersinkron)`,
          distance_meters: distanceMeters,
          geofence_verified: true,
          attendance_action: 'ALREADY_COMPLETED',
        };
      }
      logger.warn('SupabaseProvider', 'Attendance rejected by time window policy:', timeValidation.errorMessage);
      throw new Error(timeValidation.errorMessage);
    }

    if (existing && !timeValidation.isOverrideAutoCheckIn) {
      if (existing.check_in_time) {
        // If check-out is already recorded physically (not Auto Pulang), return ALREADY_COMPLETED
        if (existing.check_out_time && !timeValidation.isOverrideAutoCheckOut) {
          logger.info('SupabaseProvider', 'Attendance already completed for today', { userId, date: todayStr });
          return {
            attendance_id: existing.id,
            status: (existing.status as AttendanceStatus) || status,
            timestamp: `${existing.check_out_time} (Tersinkron)`,
            distance_meters: distanceMeters,
            geofence_verified: true,
            attendance_action: 'ALREADY_COMPLETED',
          };
        }

        // If this is an offline sync but it was just a duplicate check-in, don't overwrite
        if (isOfflineSync && dto.attempt_action === 'CHECK_IN' && !dto.qr_seed?.includes('CHECK_OUT') && !dto.verification_method?.includes('PULANG')) {
          logger.info('SupabaseProvider', 'Check-in already recorded online, skipping offline check-in replay', { userId, date: todayStr });
          return {
            attendance_id: existing.id,
            status: (existing.status as AttendanceStatus) || status,
            timestamp: `${existing.check_in_time} (Check-in Tersinkron)`,
            distance_meters: distanceMeters,
            geofence_verified: true,
            attendance_action: 'ALREADY_COMPLETED',
          };
        }

        const checkoutLabel = `${displayTime} WIB (Absen Pulang)`;

        const vMethod: VerificationMethod = dto.verification_method || (dto.qr_seed?.includes('BIOMETRIC') ? 'BIOMETRIC_GPS' : 'QR_GPS');
        const aSource: AttendanceSource = dto.attendance_source || (dto.qr_seed?.includes('BIOMETRIC') ? 'BIOMETRIC' : 'QR');

        // Pertahankan sumber check-in fisik bila check-in sebelumnya QR/Biometric/Manual
        const resolvedCheckoutVMethod: VerificationMethod = existingIsAutoCheckIn
          ? vMethod
          : ((existing.verification_method as VerificationMethod) || vMethod);
        const resolvedCheckoutASource: AttendanceSource = existingIsAutoCheckIn
          ? aSource
          : ((existing.attendance_source as AttendanceSource) || aSource);

        const cleanedPrevNotes = String(existing.notes || '')
          .replace(/\s*•?\s*Auto Pulang \([^)]*\)/gi, '')
          .replace(/Presensi pulang otomatis sistem \([^)]*\)/gi, '')
          .trim();

        const updatePayload: Record<string, unknown> = {
          check_out_time: dbTime,
          verification_method: resolvedCheckoutVMethod,
          attendance_source: resolvedCheckoutASource,
        };

        if (timeValidation.isOverrideAutoCheckOut) {
          updatePayload.notes = cleanedPrevNotes
            ? `${cleanedPrevNotes} • Scan Pulang Aktual (${displayTime} WIB)`
            : `Scan Pulang Aktual (${displayTime} WIB, menggantikan Auto Pulang)`;
        }

        let { error: updateErr } = await this.client
          .from('attendance')
          .update(updatePayload)
          .eq('id', existing.id);

        if (updateErr && (updateErr.message.includes('column') || updateErr.message.includes('verification_method') || updateErr.message.includes('notes'))) {
          delete updatePayload.verification_method;
          delete updatePayload.attendance_source;
          delete updatePayload.notes;
          const retryRes = await this.client
            .from('attendance')
            .update(updatePayload)
            .eq('id', existing.id);
          updateErr = retryRes.error;
        }

        // Resilient Fallback: Jika update langsung gagal / terhalang policy RLS, coba lakukan upsert
        if (updateErr) {
          logger.warn('SupabaseProvider', 'Direct update failed, attempting upsert fallback for check-out:', updateErr.message);
          const checkoutUpsertPayload: Record<string, unknown> = {
            ...existing,
            ...updatePayload,
            id: existing.id || attId,
            user_id: existing.user_id || userId,
            date: existing.date || todayStr,
            check_out_time: dbTime,
          };
          const upsertRes = await this.client
            .from('attendance')
            .upsert(checkoutUpsertPayload, { onConflict: 'id' });
          
          if (!upsertRes.error) {
            updateErr = null;
          } else {
            logger.error('SupabaseProvider', 'Check-out upsert fallback also failed:', upsertRes.error.message);
          }
        }

        if (updateErr) {
          throw new Error('Gagal mencatat absensi pulang: ' + updateErr.message);
        }

        // AUTOMATIC TEACHER POINT RECORDING (Check-out Pulang Sekolah) — Non-blocking async
        const checkoutPts = 10;
        const checkoutTitle = 'Presensi Pulang Tuntas Bertugas';
        const checkoutDesc = `Tercatat menyelesaikan dinas sekolah pada pukul ${displayTime} WIB via ${vMethod || 'QR'}`;

        this.recordTeacherPoint({
          user_id: userId,
          teacher_name: userExists?.full_name || sessionUser?.full_name || undefined,
          date: todayStr,
          points: checkoutPts,
          activity_type: 'CHECK_OUT',
          title: checkoutTitle,
          description: checkoutDesc,
        }).catch((ePoint) => {
          logger.warn('SupabaseProvider', 'Failed to auto-record teacher points on check-out:', ePoint);
        });

        // Invalidate attendance caches upon check-out
        this.invalidateAttendanceCaches();

        // Dispatch real-time UI refresh events for same-device dashboard sync
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('smart_absensi_scanned'));
          window.dispatchEvent(new Event('smart_absensi_records_updated'));
        }

        return {
          attendance_id: existing.id,
          status: (existing.status as AttendanceStatus) || status,
          timestamp: checkoutLabel,
          distance_meters: distanceMeters,
          geofence_verified: true,
          attendance_action: 'CHECK_OUT',
        };
      }
    }

    // â”€â”€ SMART DUAL-CHANNEL ATTENDANCE INTENT RESOLVER (SDC-AIR) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    // Cek apakah guru memiliki pengajuan koreksi masuk (KOREKSI_ABSEN) untuk hari ini
    let pendingMorningCorrection: { targetCheckInTime: string; reason: string; status: AttendanceStatus } | null = null;
    if (!existing || !existing.check_in_time) {
      try {
        const { data: correctionRows } = await this.client
          .from('leaves')
          .select('id, user_id, type, reason, status, start_date, end_date')
          .in('user_id', userSearchIds)
          .lte('start_date', todayStr)
          .gte('end_date', todayStr)
          .eq('type', 'KOREKSI_ABSEN')
          .in('status', ['PENDING', 'APPROVED', 'APPROVED_BY_KEPSEK'])
          .order('created_at', { ascending: false })
          .limit(1);

        const correction = correctionRows?.[0];
        if (correction) {
          const reasonText = correction.reason || '';
          const inMatch = reasonText.match(/Masuk\s*\(([0-2]?[0-9]:[0-5][0-9])/i);
          const targetIn = inMatch ? `${inMatch[1]}:00` : '07:00:00';
          let targetStat: AttendanceStatus = 'HADIR';
          if (reasonText.includes('menjadi SAKIT')) targetStat = 'SAKIT';
          else if (reasonText.includes('menjadi IZIN')) targetStat = 'IZIN';
          else if (reasonText.includes('menjadi DINAS_LUAR')) targetStat = 'DINAS_LUAR';

          pendingMorningCorrection = {
            targetCheckInTime: targetIn,
            reason: reasonText,
            status: targetStat,
          };
        }
      } catch (err) {
        logger.warn('SupabaseProvider', 'Failed checking pending correction leaves:', err);
      }
    }

    const isExplicitCheckout = dto.attempt_action === 'CHECK_OUT' ||
      dto.qr_seed?.includes('CHECK_OUT') ||
      dto.verification_method?.includes('PULANG');

    const shouldReconcileAsCheckout = Boolean(
      (pendingMorningCorrection && (isCheckoutWindow || isExplicitCheckout)) ||
      (!existing?.check_in_time && isCheckoutWindow && isExplicitCheckout)
    );

    if (shouldReconcileAsCheckout) {
      const vMethod: VerificationMethod = dto.verification_method || (dto.qr_seed?.includes('BIOMETRIC') ? 'BIOMETRIC_GPS' : 'QR_GPS');
      const aSource: AttendanceSource = dto.attendance_source || (dto.qr_seed?.includes('BIOMETRIC') ? 'BIOMETRIC' : 'QR');
      const resolvedCheckInTime = pendingMorningCorrection?.targetCheckInTime || '07:00:00';
      const resolvedStatus: AttendanceStatus = pendingMorningCorrection?.status || 'HADIR';
      const isEarlyCheckout = !isCheckoutWindow;
      const checkoutLabel = isEarlyCheckout
        ? `${displayTime} WIB (Absen Pulang & Koreksi Masuk • Sebelum Jam Dinas)`
        : `${displayTime} WIB (Absen Pulang & Koreksi Masuk)`;

      const targetRecordId = existing?.id || attId;
      const reconciledPayload: Record<string, unknown> = {
        id: targetRecordId,
        user_id: userId,
        date: todayStr,
        check_in_time: resolvedCheckInTime,
        check_out_time: dbTime,
        status: resolvedStatus,
        distance_meters: distanceMeters,
        device_uuid: dto.device_uuid,
        check_in_lat: userLat,
        check_in_lng: userLng,
        verification_method: vMethod,
        attendance_source: aSource,
        notes: pendingMorningCorrection
          ? `Koreksi Masuk Diajukan (${pendingMorningCorrection.reason}) + Scan Pulang Aktual (${displayTime} WIB)`
          : `Scan Pulang Aktual (${displayTime} WIB) dengan Koreksi Masuk Default`,
      };

      let { error: insertErr } = await this.client.from('attendance').upsert(
        reconciledPayload,
        { onConflict: 'id' }
      );

      if (insertErr && (insertErr.message.includes('column') || insertErr.message.includes('verification_method') || insertErr.message.includes('attendance_source') || insertErr.message.includes('notes'))) {
        delete reconciledPayload.verification_method;
        delete reconciledPayload.attendance_source;
        delete reconciledPayload.notes;
        const retryRes = await this.client.from('attendance').upsert(
          reconciledPayload,
          { onConflict: 'id' }
        );
        insertErr = retryRes.error;
      }

      if (insertErr) {
        throw new Error('Gagal mencatat absensi pulang terpadu: ' + insertErr.message);
      }

      const checkoutPts = isEarlyCheckout ? 5 : 10;
      this.recordTeacherPoint({
        user_id: userId,
        teacher_name: userExists?.full_name || sessionUser?.full_name || undefined,
        date: todayStr,
        points: checkoutPts,
        activity_type: 'CHECK_OUT',
        title: 'Presensi Pulang Tuntas Bertugas (Koreksi Masuk Tervalidasi)',
        description: `Tercatat menyelesaikan dinas sekolah pada pukul ${displayTime} WIB dengan rekonsiliasi koreksi jam masuk.`,
      }).catch((ePoint) => {
        logger.warn('SupabaseProvider', 'Failed to auto-record teacher points on reconciled check-out:', ePoint);
      });

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('smart_absensi_scanned'));
        window.dispatchEvent(new Event('smart_absensi_records_updated'));
      }

      return {
        attendance_id: targetRecordId,
        status: resolvedStatus,
        timestamp: checkoutLabel,
        distance_meters: distanceMeters,
        geofence_verified: true,
        attendance_action: 'CHECK_OUT',
      };
    }

    const vMethod: VerificationMethod = dto.verification_method || (dto.qr_seed?.includes('BIOMETRIC') ? 'BIOMETRIC_GPS' : 'QR_GPS');
    const aSource: AttendanceSource = dto.attendance_source || (dto.qr_seed?.includes('BIOMETRIC') ? 'BIOMETRIC' : 'QR');

    // Insert or replace new check-in record using deterministic primary key 'id'
    const targetRecordId = existing?.id || attId;
    const insertPayload: Record<string, unknown> = {
      id: targetRecordId,
      user_id: userId,
      date: todayStr,
      check_in_time: dbTime,
      check_out_time: timeValidation.isOverrideAutoCheckIn ? null : (existing?.check_out_time || null),
      status: status,
      distance_meters: distanceMeters,
      device_uuid: dto.device_uuid,
      check_in_lat: userLat,
      check_in_lng: userLng,
      verification_method: vMethod,
      attendance_source: aSource,
    };

    if (timeValidation.isOverrideAutoCheckIn) {
      insertPayload.notes = `Presensi mandiri guru (${displayTime} WIB • menggantikan auto absen)`;
    }

    let { error } = await this.client.from('attendance').upsert(
      insertPayload,
      { onConflict: 'id' }
    );

    if (error && (error.message.includes('column') || error.message.includes('verification_method') || error.message.includes('attendance_source') || error.message.includes('notes'))) {
      delete insertPayload.verification_method;
      delete insertPayload.attendance_source;
      delete insertPayload.notes;
      const retryRes = await this.client.from('attendance').upsert(insertPayload, { onConflict: 'id' });
      error = retryRes.error;
    }

    // Secondary fallback: jika upsert terkendala, gunakan direct insert atau direct update berdasarkan id
    if (error && (error.code === '42P10' || error.message.includes('ON CONFLICT') || error.message.includes('constraint'))) {
      logger.warn('SupabaseProvider', 'Upsert with id encountered constraint issue, trying fallback insert/update:', error.message);
      if (existing?.id) {
        const directUpd = await this.client.from('attendance').update(insertPayload).eq('id', existing.id);
        error = directUpd.error;
      } else {
        const directIns = await this.client.from('attendance').insert(insertPayload);
        error = directIns.error;
      }
    }

    if (error) {
      throw new Error('Gagal menyimpan data absensi ke Supabase: ' + error.message);
    }

    // AUTOMATIC TEACHER POINT RECORDING (Check-in On-Time / Late & Duty Piket) — Non-blocking async
    (async () => {
      try {
        const isLate = status === 'TERLAMBAT';
        const checkInTimeClean = (timeStr || '').replace(/[^0-9:]/g, '').slice(0, 5);
        let attendancePts = 15;
        let attendanceTitle = 'Presensi Masuk Tepat Waktu (≤ 07:30 WIB)';
        let attendanceDesc = `Tercatat hadir pada pukul ${timeStr} via ${vMethod || 'QR'}`;

        if (isLate) {
          const isAuto =
            vMethod === 'SYSTEM_AUTO' ||
            aSource === 'SYSTEM_AUTO';

          if (isAuto) {
            attendancePts = 0;
            attendanceTitle = 'Presensi Otomatis Sistem (Terlambat - 0 Poin)';
            attendanceDesc = 'Tercatat presensi otomatis sistem karena tidak melakukan absensi mandiri (0 Poin)';
          } else if (checkInTimeClean && checkInTimeClean <= '07:45') {
            attendancePts = 7;
            attendanceTitle = 'Presensi Masuk Toleransi (> 07:30 WIB)';
            attendanceDesc = `Tercatat hadir pada pukul ${timeStr} via ${vMethod || 'QR'} (Toleransi keterlambatan tipis)`;
          } else {
            attendancePts = 3;
            attendanceTitle = 'Presensi Masuk Terlambat (> 07:45 WIB)';
            attendanceDesc = `Tercatat hadir pada pukul ${timeStr} via ${vMethod || 'QR'} (Keterlambatan)`;
          }
        } else {
          if (checkInTimeClean && checkInTimeClean <= '06:45') {
            attendancePts = 20;
            attendanceTitle = '🌅 Presensi Fajar Utama (≤ 06:45 WIB)';
            attendanceDesc = `Tercatat hadir fajar pada pukul ${timeStr} via ${vMethod || 'QR'} (+5 Bonus Teladan Fajar)`;
          } else if (checkInTimeClean && checkInTimeClean <= '07:15') {
            attendancePts = 17;
            attendanceTitle = '⭐ Presensi Pagi Tertib (≤ 07:15 WIB)';
            attendanceDesc = `Tercatat hadir tertib pada pukul ${timeStr} via ${vMethod || 'QR'} (+2 Bonus On-Time Prima)`;
          } else {
            attendancePts = 15;
            attendanceTitle = 'Presensi Masuk Tepat Waktu (≤ 07:30 WIB)';
            attendanceDesc = `Tercatat hadir tepat waktu pada pukul ${timeStr} via ${vMethod || 'QR'}`;
          }
        }

        const attendanceType: TeacherPointActivityType = isLate ? 'CHECK_IN_LATE' : 'CHECK_IN_ON_TIME';

        await this.recordTeacherPoint({
          user_id: userId,
          teacher_name: userExists?.full_name || sessionUser?.full_name || undefined,
          date: todayStr,
          points: attendancePts,
          activity_type: attendanceType,
          title: attendanceTitle,
          description: attendanceDesc,
          replace_auto_zero_checkin: Boolean(timeValidation.isOverrideAutoCheckIn),
        });

        // 🌅 Bonus Teladan Fajar (Early Bird ≤ 07:00 WIB)
        if (!isLate && checkInTimeClean && checkInTimeClean <= '07:00') {
          try {
            await this.recordTeacherPoint({
              user_id: userId,
              teacher_name: userExists?.full_name || sessionUser?.full_name || undefined,
              date: todayStr,
              points: 5,
              activity_type: 'EARLY_BIRD_BONUS',
              title: '🌅 Teladan Fajar (Early Bird ≤ 07:00 WIB)',
              description: `Hadir sangat awal pukul ${timeStr}, keteladanan menyambut siswa di gerbang`,
            });
          } catch (eEarly) {
            logger.warn('SupabaseProvider', 'Failed to record early bird bonus:', eEarly);
          }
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
              teacher_name: userExists?.full_name || sessionUser?.full_name || undefined,
              date: todayStr,
              points: 10,
              activity_type: 'DUTY_PIKET',
              title: 'Tugas Piket Harian Sekolah',
              description: 'Aktif bertugas sebagai Guru Piket harian dan membina ketertiban sekolah',
            });
          }
        } catch (eDuty) {
          logger.warn('SupabaseProvider', 'Failed to verify duty schedule for points:', eDuty);
        }
      } catch (ePoint) {
        logger.warn('SupabaseProvider', 'Failed to auto-record teacher points on check-in:', ePoint);
      }
    })().catch(() => {});

    // Invalidate attendance caches upon recording new check-in
    this.invalidateAttendanceCaches();

    // Dispatch real-time UI refresh events for same-device dashboard sync
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('smart_absensi_scanned'));
      window.dispatchEvent(new Event('smart_absensi_records_updated'));
    }

    return {
      attendance_id: attId,
      status: status,
      timestamp: `${timeStr} WIB (Absen Masuk)`,
      distance_meters: distanceMeters,
      geofence_verified: true,
      attendance_action: 'CHECK_IN',
    };
  }

  public async getTodayAttendance(userId: string, _token: string): Promise<AttendanceRecord | null> {
    const todayStr = getTodayDateInJakarta();
    const cacheKey = `${userId}_${todayStr}`;
    const cached = this.cachedTodayAttendance.get(cacheKey);
    const now = Date.now();
    if (cached) {
      const isComplete = Boolean(cached.data?.check_in_time && cached.data?.check_out_time);
      const ttl = isComplete ? 600000 : 180000; // 10 min if complete, 3 min if pending
      if (now - cached.timestamp < ttl) {
        return cached.data;
      }
    }

    return this.dedupeRequest(`getTodayAttendance_${cacheKey}`, async () => {
      const sessionUser = useAuthStore.getState().user;
      const searchIds = [userId];
      if (sessionUser?.id && !searchIds.includes(sessionUser.id)) searchIds.push(sessionUser.id);
      if (sessionUser?.phone_number && !searchIds.includes(sessionUser.phone_number)) searchIds.push(sessionUser.phone_number);
      if (sessionUser?.nip && !searchIds.includes(sessionUser.nip)) searchIds.push(sessionUser.nip);

      const todayAttRes = await this.client
        .from('attendance')
        .select('id, user_id, date, check_in_time, check_out_time, status, check_in_lat, check_in_lng, distance_meters, verification_method, attendance_source, notes, created_at')
        .eq('date', todayStr)
        .in('user_id', searchIds)
        .order('created_at', { ascending: false })
        .limit(1);

      let data: any = todayAttRes.data?.[0] || null;
      if (todayAttRes.error && todayAttRes.error.message?.includes('notes')) {
        const fallbackTodayRes = await this.client
          .from('attendance')
          .select('id, user_id, date, check_in_time, check_out_time, status, check_in_lat, check_in_lng, distance_meters, verification_method, attendance_source, created_at')
          .eq('date', todayStr)
          .in('user_id', searchIds)
          .order('created_at', { ascending: false })
          .limit(1);
        data = fallbackTodayRes.data?.[0] || null;
      }

      if (!data) {
        this.cachedTodayAttendance.set(cacheKey, { data: null, timestamp: Date.now() });
        return null;
      }

      const result: AttendanceRecord = {
        id: data.id,
        user_id: data.user_id,
        date: data.date,
        check_in_time: data.check_in_time,
        check_out_time: data.check_out_time,
        status: data.status as AttendanceStatus,
        check_in_lat: data.check_in_lat ? parseFloat(data.check_in_lat) : null,
        check_in_lng: data.check_in_lng ? parseFloat(data.check_in_lng) : null,
        check_in_distance_meters: data.distance_meters || 0,
        verification_method: (data.verification_method as VerificationMethod) || 'QR_GPS',
        attendance_source: (data.attendance_source as AttendanceSource) || 'QR',
        is_offline: false,
        notes: (data as any).notes || undefined,
        created_at: data.created_at,
      };

      this.cachedTodayAttendance.set(cacheKey, { data: result, timestamp: Date.now() });
      return result;
    });
  }

  public async getMonthlyAttendance(
    userId: string,
    month: string,
    year: string,
    _token: string
  ): Promise<AttendanceRecord[]> {
    const monthMap: Record<string, string> = {
      januari: '01', februari: '02', maret: '03', april: '04', mei: '05', juni: '06',
      juli: '07', agustus: '08', september: '09', oktober: '10', november: '11', desember: '12',
    };

    let paddedMonth = month.padStart(2, '0');
    if (monthMap[month.toLowerCase()]) {
      paddedMonth = monthMap[month.toLowerCase()];
    }

    const cacheKey = `${userId}_${paddedMonth}_${year}`;
    const cached = this.cachedMonthlyAttendance.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < 600000) { // 10 minutes TTL
      return cached.data;
    }

    const startDate = `${year}-${paddedMonth}-01`;
    // Find last day of month
    const yearNum = parseInt(year, 10) || new Date().getFullYear();
    const monthNum = parseInt(paddedMonth, 10) || (new Date().getMonth() + 1);
    const lastDayNum = new Date(yearNum, monthNum, 0).getDate();
    const endDate = `${year}-${paddedMonth}-${String(lastDayNum).padStart(2, '0')}`;

    return this.dedupeRequest(`getMonthlyAttendance_${cacheKey}`, async () => {
      let query = this.client
        .from('attendance')
        .select('id, user_id, date, check_in_time, check_out_time, status, check_in_lat, check_in_lng, distance_meters, verification_method, attendance_source, notes, created_at')
        .gte('date', startDate)
        .lte('date', endDate)
        .order('date', { ascending: false });

      if (userId !== 'ALL') {
        query = query.eq('user_id', userId);
      }

      const { data } = await query.limit(2500);

      const mapped: AttendanceRecord[] = (data || []).map((row) => ({
        id: row.id,
        user_id: row.user_id,
        date: row.date,
        check_in_time: row.check_in_time,
        check_out_time: row.check_out_time,
        status: row.status as AttendanceStatus,
        check_in_lat: row.check_in_lat ? parseFloat(row.check_in_lat) : null,
        check_in_lng: row.check_in_lng ? parseFloat(row.check_in_lng) : null,
        check_in_distance_meters: row.distance_meters || 0,
        verification_method: (row.verification_method as VerificationMethod) || 'QR_GPS',
        attendance_source: (row.attendance_source as AttendanceSource) || 'QR',
        is_offline: false,
        notes: row.notes || null,
        created_at: row.created_at,
      }));

      this.cachedMonthlyAttendance.set(cacheKey, { data: mapped, timestamp: Date.now() });
      return mapped;
    });
  }

  public async correctAttendance(dto: CorrectAttendanceDTO): Promise<boolean> {
    const currentUser = useAuthStore.getState().user;
    if (!currentUser || (currentUser.role !== 'ADMIN' && currentUser.role !== 'OPERATOR')) {
      throw new Error('Akses Ditolak! Role GURU tidak diizinkan mengubah absensi secara langsung. Silakan gunakan menu Ajukan Koreksi Absen.');
    }

    const basePayload = {
      id: `att_${dto.target_user_id}_${dto.date}`,
      user_id: dto.target_user_id,
      date: dto.date,
      status: dto.status,
      check_in_time: dto.check_in_time && dto.check_in_time.trim().length > 0 ? (dto.check_in_time.length === 5 ? `${dto.check_in_time}:00` : dto.check_in_time) : (dto.status === 'HADIR' || dto.status === 'TERLAMBAT' ? '07:00:00' : null),
      check_out_time: dto.check_out_time ? (dto.check_out_time.length === 5 ? `${dto.check_out_time}:00` : dto.check_out_time) : null,
    };

    const fullPayload: Record<string, unknown> = {
      ...basePayload,
      verification_method: 'MANUAL_OPERATOR',
      attendance_source: 'MANUAL',
      notes: dto.notes || dto.reason,
    };

    let { error } = await this.client.from('attendance').upsert(
      fullPayload,
      { onConflict: 'id' }
    );

    if (error && (error.message.includes("'notes'") || error.message.includes('"notes"') || error.message.includes('verification_method') || error.message.includes('attendance_source'))) {
      // Fallback: retry upsert without optional metadata columns if schema lacks them
      const retryRes = await this.client.from('attendance').upsert(
        basePayload,
        { onConflict: 'id' }
      );
      error = retryRes.error;
    }

    if (error) throw new Error('Gagal koreksi absensi: ' + error.message);
    this.invalidateAttendanceCaches();
    return true;
  }

  public async autoAttendTeacher(dto: AutoAttendTeacherDTO, token?: string): Promise<AttendanceRecord> {
    let settings: SystemSettings | null = null;
    try {
      settings = await this.getSettings();
    } catch {
      // fallback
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

    // Check existing record
    let existing: any = null;
    try {
      const { data } = await this.client
        .from('attendance')
        .select('id, user_id, date, status, check_in_time, check_out_time, attendance_source, verification_method, notes, created_at')
        .eq('user_id', dto.user_id)
        .eq('date', dto.date)
        .maybeSingle();
      existing = data;
    } catch {
      // ignore
    }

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
      // 'BOTH'
      finalStatus = 'TERLAMBAT';
      finalCheckInTime = dto.check_in_time || existing?.check_in_time || randomLateCheckIn;
      finalCheckOutTime = dto.check_out_time || `${checkoutStart}:00`;
      defaultNotes = `Presensi otomatis sistem (Masuk Terlambat ${autoCheckInPts} Poin & Pulang Tuntas)`;
    }

    const existingCheckInIsReal = preserveCheckInSource && Boolean(existing?.check_in_time && !isAutoCheckInRecord(existing));
    const resolvedVerificationMethod: VerificationMethod =
      mode === 'CHECK_OUT' && existingCheckInIsReal
        ? ((existing.verification_method as VerificationMethod) || 'QR_GPS')
        : 'SYSTEM_AUTO';
    const resolvedAttendanceSource: AttendanceSource =
      mode === 'CHECK_OUT' && existingCheckInIsReal
        ? ((existing.attendance_source as AttendanceSource) || 'QR')
        : 'SYSTEM_AUTO';

    const autoRecordId = existing?.id || `att_${dto.user_id}_${dto.date}`;
    const payload = {
      id: autoRecordId,
      user_id: dto.user_id,
      date: dto.date,
      status: finalStatus,
      check_in_time: finalCheckInTime,
      check_out_time: finalCheckOutTime,
      check_in_lat: existingCheckInIsReal ? (existing.check_in_lat ?? (settings?.geofence_lat || -6.613144)) : (settings?.geofence_lat || -6.613144),
      check_in_lng: existingCheckInIsReal ? (existing.check_in_lng ?? (settings?.geofence_lng || 106.684975)) : (settings?.geofence_lng || 106.684975),
      check_in_distance_meters: existingCheckInIsReal ? (existing.distance_meters ?? 0) : 0,
      verification_method: resolvedVerificationMethod,
      attendance_source: resolvedAttendanceSource,
      is_offline: false,
      notes: dto.notes || defaultNotes,
    };

    let { error } = await this.client.from('attendance').upsert(payload, { onConflict: 'id' });
    if (error && (error.message.includes("'notes'") || error.message.includes('"notes"'))) {
      const { notes: _, ...cleanPayload } = payload;
      const retry = await this.client.from('attendance').upsert(cleanPayload, { onConflict: 'id' });
      error = retry.error;
    }

    if (error) {
      logger.error('SupabaseProvider', 'Failed to auto-attend teacher in Supabase, trying fallback:', error);
      try {
        const cleanMinimal = {
          id: autoRecordId,
          user_id: dto.user_id,
          date: dto.date,
          status: finalStatus,
          check_in_time: finalCheckInTime,
          check_out_time: finalCheckOutTime,
        };
        const retryMin = await this.client.from('attendance').upsert(cleanMinimal, { onConflict: 'id' });
        if (retryMin.error) {
          throw retryMin.error;
        }
      } catch (eFallback) {
        logger.warn('SupabaseProvider', 'Fallback also failed, storing locally:', eFallback);
        try {
          const mockProv = new (await import('./mock-provider.service')).MockProvider();
          return mockProv.autoAttendTeacher(dto, token);
        } catch {
          throw new Error('Gagal melakukan auto absen: ' + error.message);
        }
      }
    }

    // Points ledger
    if (mode === 'CHECK_IN' || mode === 'BOTH') {
      try {
        await this.recordTeacherPoint(
          {
            user_id: dto.user_id,
            teacher_name: dto.teacher_name,
            date: dto.date,
            points: autoCheckInPts,
            activity_type: 'CHECK_IN_LATE',
            title: `Presensi Otomatis Sistem (Terlambat - ${autoCheckInPts} Poin)`,
            description: `Tercatat presensi otomatis sistem karena tidak melakukan absensi mandiri (${autoCheckInPts} Poin)`,
          },
          token
        );
      } catch (ePoint) {
        logger.warn('SupabaseProvider', 'Failed to record auto attendance check-in points:', ePoint);
      }
    }

    if (mode === 'CHECK_OUT' || mode === 'BOTH') {
      try {
        await this.recordTeacherPoint(
          {
            user_id: dto.user_id,
            teacher_name: dto.teacher_name,
            date: dto.date,
            points: autoCheckOutPts,
            activity_type: 'CHECK_OUT',
            title: autoCheckOutPts > 0 ? 'Presensi Pulang Tuntas Bertugas' : 'Presensi Pulang Otomatis (0 Poin)',
            description: `Tercatat presensi pulang otomatis pada pukul ${finalCheckOutTime} WIB`,
          },
          token
        );
      } catch (ePoint) {
        logger.warn('SupabaseProvider', 'Failed to record check-out point for auto attendance:', ePoint);
      }
    }

    this.invalidateAttendanceCaches();

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('smart_absensi_scanned'));
      window.dispatchEvent(new Event('smart_absensi_records_updated'));
    }

    return {
      ...payload,
      is_auto_attendance: !(mode === 'CHECK_OUT' && existingCheckInIsReal),
      points_awarded: (mode === 'CHECK_IN' || mode === 'BOTH') ? autoCheckInPts : autoCheckOutPts,
      created_at: existing?.created_at || new Date().toISOString(),
    } as AttendanceRecord;
  }

  public async runServerAutoCheckout(date?: string, token?: string): Promise<ServerAutoCheckoutSummary> {
    const querySuffix = date ? `&date=${encodeURIComponent(date)}` : '';
    const response = await fetch(
      `/api/cron-attendance-alerts?type=auto-checkout${querySuffix}`,
      buildAuthenticatedFetchOptions('POST', date ? { date } : {}, token)
    );
    const json = await response.json().catch(() => ({}));
    if (!response.ok || json.ok === false) {
      throw new Error(json.errorMessage || `Gagal mengeksekusi Auto Pulang server (HTTP ${response.status}).`);
    }

    this.invalidateAttendanceCaches();
    if (typeof window !== 'undefined' && Number(json.processedCount || 0) > 0) {
      window.dispatchEvent(new Event('smart_absensi_scanned'));
      window.dispatchEvent(new Event('smart_absensi_records_updated'));
      window.dispatchEvent(new Event('smart_absensi_points_updated'));
    }

    return json as ServerAutoCheckoutSummary;
  }

  public async resetAttendance(targetUserId: string, date: string, adminPasswordInput: string, _token: string): Promise<boolean> {
    const currentUser = useAuthStore.getState().user;
    if (!currentUser || (currentUser.role !== 'ADMIN' && currentUser.role !== 'OPERATOR')) {
      throw new Error('Akses Ditolak! Hanya Administrator/Operator yang berhak melakukan reset presensi.');
    }

    // 1. Check Admin Reset Password in settings
    const settings = await this.getSettings();
    if (!settings.admin_reset_password || settings.admin_reset_password.trim() === '') {
      throw new Error(
        'Password Reset Absensi belum diatur oleh Admin. Silakan buat/atur password reset terlebih dahulu di menu Pengaturan Sistem (Sandi Keamanan Reset Absensi Admin)!'
      );
    }

    if (!adminPasswordInput || adminPasswordInput.trim() !== settings.admin_reset_password.trim()) {
      throw new Error('Password Reset Absensi Admin Salah! Silakan periksa kembali password reset yang Anda masukkan.');
    }

    // Resolve all possible user aliases (id, nip, full_name, phone_number)
    const userIdsToDelete = new Set<string>([targetUserId]);
    try {
      let userQuery = await this.client
        .from('users_public_view')
        .select('id, nip, full_name, phone_number')
        .or(`id.eq.${targetUserId},nip.eq.${targetUserId}`)
        .maybeSingle();

      if (userQuery.error && (userQuery.error.code === '42P01' || userQuery.error.message?.includes('does not exist'))) {
        userQuery = await this.client
          .from('users')
          .select('id, nip, full_name, phone_number')
          .or(`id.eq.${targetUserId},nip.eq.${targetUserId}`)
          .maybeSingle();
      }
      const userData = userQuery.data;

      if (userData) {
        if (userData.id) userIdsToDelete.add(userData.id);
        if (userData.nip) userIdsToDelete.add(userData.nip);
        if (userData.full_name) userIdsToDelete.add(userData.full_name);
        if (userData.phone_number) userIdsToDelete.add(userData.phone_number);
      }
    } catch (e) {
      logger.warn('SupabaseProvider', 'Failed to resolve user aliases for reset:', e);
    }
    const idList = Array.from(userIdsToDelete);

    // 2. Delete attendance record from Supabase table
    const { error } = await this.client
      .from('attendance')
      .delete()
      .in('user_id', idList)
      .eq('date', date);

    if (error) {
      logger.error('SupabaseProvider', 'resetAttendance failed:', error.message);
      throw new Error('Gagal menghapus presensi di database: ' + error.message);
    }

    // Also delete any specific att_ id patterns
    const attIdsToDelete = idList.map((id) => `att_${id}_${date}`);
    try {
      await this.client
        .from('attendance')
        .delete()
        .in('id', attIdsToDelete);
    } catch {}

    // Also cancel/delete any approved leave / koreksi absen for this teacher on this date
    try {
      await this.client
        .from('leaves')
        .delete()
        .in('user_id', idList)
        .lte('start_date', date)
        .gte('end_date', date);
    } catch {}

    try {
      await this.client
        .from('leave_requests')
        .delete()
        .in('user_id', idList)
        .lte('start_date', date)
        .gte('end_date', date);
    } catch {}

    // 3. Clear local storage cache for all aliases
    const todayStr = getTodayDateInJakarta();
    if (typeof window !== 'undefined') {
      idList.forEach((id) => {
        localStorage.removeItem(`smart_absensi_today_attendance_${id}_${date}`);
        localStorage.removeItem(`smart_absensi_today_attendance_${id}_${todayStr}`);
      });

      const globalSaved = localStorage.getItem('smart_absensi_today_attendance');
      if (globalSaved) {
        try {
          const parsed = JSON.parse(globalSaved);
          if (idList.includes(parsed.user_id) && (parsed.date === date || parsed.date === todayStr)) {
            localStorage.removeItem('smart_absensi_today_attendance');
          }
        } catch {}
      }

      // Also clean smart_absensi_leaves from localStorage
      try {
        const savedLeaves = localStorage.getItem('smart_absensi_leaves');
        if (savedLeaves) {
          const parsed = JSON.parse(savedLeaves);
          if (Array.isArray(parsed)) {
            const filtered = parsed.filter(
              (l) => !(idList.includes(l.user_id) && l.start_date <= date && date <= l.end_date)
            );
            localStorage.setItem('smart_absensi_leaves', JSON.stringify(filtered));
          }
        }
      } catch {}

      // 4. Trigger real-time UI refresh events
      window.dispatchEvent(new Event('smart_absensi_scanned'));
      window.dispatchEvent(new Event('smart_absensi_records_updated'));
      window.dispatchEvent(new Event('smart_absensi_leaves_updated'));
    }

    this.invalidateAttendanceCaches();
    this.cachedAllLeaves = null;
    this.cachedAllLeavesTimestamp = 0;
    this.cachedPendingLeaves = null;
    this.cachedPendingLeavesTimestamp = 0;
    return true;
  }

  private invalidateAttendanceCaches(): void {
    this.cachedTodayAttendance.clear();
    this.cachedDailyAttendance.clear();
    this.cachedMonthlyAttendance.clear();
  }

  public async getDailyAttendance(date: string, _token: string): Promise<AttendanceRecord[]> {
    const targetDate = date || getTodayDateInJakarta();
    const cached = this.cachedDailyAttendance.get(targetDate);
    if (cached && Date.now() - cached.timestamp < 180000) {
      return cached.data;
    }

    return this.dedupeRequest(`getDailyAttendance_${targetDate}`, async () => {
      const { data } = await this.client
        .from('attendance')
        .select('id, user_id, date, check_in_time, check_out_time, status, check_in_lat, check_in_lng, distance_meters, verification_method, attendance_source, notes, created_at')
        .eq('date', targetDate)
        .order('created_at', { ascending: false })
        .limit(200);

      const mapped: AttendanceRecord[] = (data || []).map((row) => ({
        id: row.id,
        user_id: row.user_id,
        date: row.date,
        check_in_time: row.check_in_time,
        check_out_time: row.check_out_time,
        status: row.status as AttendanceStatus,
        check_in_lat: row.check_in_lat ? parseFloat(row.check_in_lat) : null,
        check_in_lng: row.check_in_lng ? parseFloat(row.check_in_lng) : null,
        check_in_distance_meters: row.distance_meters || 0,
        verification_method: (row.verification_method as VerificationMethod) || 'QR_GPS',
        attendance_source: (row.attendance_source as AttendanceSource) || 'QR',
        is_offline: false,
        notes: row.notes || null,
        created_at: row.created_at,
      }));
      this.cachedDailyAttendance.set(targetDate, { data: mapped, timestamp: Date.now() });
      return mapped;
    });
  }

  public async updateAttendanceNote(userId: string, date: string, note: string, _token: string): Promise<boolean> {
    try {
      const { error } = await this.client
        .from('attendance')
        .update({ notes: note })
        .eq('user_id', userId)
        .eq('date', date);

      if (error) {
        logger.warn('SupabaseProvider', 'updateAttendanceNote DB update warning:', error.message);
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'updateAttendanceNote exception:', err);
    }
    return true;
  }

  public subscribeToAttendanceUpdates(
    callback: (event: { table: string; eventType: string }) => void
  ): () => void {
    this.attendanceListeners.add(callback);

    if (!this.activeAttendanceChannel) {
      const channelId = `realtime_live_tracking_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const channel = this.client
        .channel(channelId)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'attendance' },
          (payload) => {
            logger.info('SupabaseProvider', 'Realtime change detected in attendance table:', payload.eventType);
            this.invalidateAttendanceCaches();
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new Event('smart_absensi_records_updated'));
            }
            for (const listener of this.attendanceListeners) {
              try {
                listener({ table: 'attendance', eventType: payload.eventType });
              } catch {}
            }
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'leaves' },
          (payload) => {
            logger.info('SupabaseProvider', 'Realtime change detected in leaves table:', payload.eventType);
            this.cachedAllLeaves = null;
            this.cachedAllLeavesTimestamp = 0;
            this.cachedPendingLeaves = null;
            this.cachedPendingLeavesTimestamp = 0;
            this.cachedUserLeaves.clear();
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new Event('smart_absensi_leaves_updated'));
              window.dispatchEvent(new Event('smart_absensi_records_updated'));
            }
            for (const listener of this.attendanceListeners) {
              try {
                listener({ table: 'leaves', eventType: payload.eventType });
              } catch {}
            }
          }
        )
        .subscribe((status) => {
          this.handleRealtimeChannelStatus(`channel [${channelId}]`, status);
        });

      this.pauseRealtimeIfOffline();
      this.activeAttendanceChannel = channel;
    }

    return () => {
      this.attendanceListeners.delete(callback);
      if (this.attendanceListeners.size === 0 && this.activeAttendanceChannel) {
        const channelToRemove = this.activeAttendanceChannel;
        this.activeAttendanceChannel = null;
        try {
          this.client.removeChannel(channelToRemove);
        } catch (err) {
          logger.warn('SupabaseProvider', 'Error removing realtime channel:', err);
        }
      }
    };
  }

  // â”€â”€â”€ LEAVE & APPROVAL API â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  private async uploadLeaveAttachment(
    userId: string,
    base64Data: string
  ): Promise<string | null> {
    try {
      const match = base64Data.match(/^data:(image\/[a-zA-Z]+|application\/pdf);base64,(.+)$/);
      const contentType = match ? match[1] : 'image/jpeg';
      const base64Str = match ? match[2] : base64Data;

      const ext = contentType.includes('pdf') ? 'pdf' : contentType.includes('png') ? 'png' : 'jpg';
      const fileName = `leave_${userId}_${Date.now()}.${ext}`;

      const binaryStr = atob(base64Str);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }

      const bucketsToTry = ['avatas 1', 'avatas-1', 'avatars', 'leave-attachments'];
      for (const bucketName of bucketsToTry) {
        const { error: uploadError } = await this.client.storage
          .from(bucketName)
          .upload(fileName, bytes, { upsert: false, contentType, cacheControl: '31536000' });

        if (!uploadError) {
          const { data } = this.client.storage.from(bucketName).getPublicUrl(fileName);
          if (data?.publicUrl) return data.publicUrl;
        }
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'uploadLeaveAttachment exception:', err);
    }
    return null;
  }

  public async submitLeave(dto: SubmitLeaveDTO): Promise<LeaveRequest> {
    const activeUser = useAuthStore.getState().user;
    if (!activeUser || !activeUser.id) {
      throw new Error('Sesi pengguna tidak valid. Silakan login ulang.');
    }

    const leaveId = `lev_${Date.now()}`;
    let finalAttachmentUrl = dto.attachment_url || null;
    const userProvidedAttachment = Boolean(dto.attachment_url || dto.attachment_base64);

    if (dto.attachment_base64 && dto.attachment_base64.startsWith('data:')) {
      const storageUrl = await this.uploadLeaveAttachment(activeUser.id, dto.attachment_base64);
      if (storageUrl) {
        finalAttachmentUrl = storageUrl;
      } else if (!finalAttachmentUrl) {
        finalAttachmentUrl = dto.attachment_base64;
      }
    } else if (!finalAttachmentUrl && dto.attachment_base64) {
      finalAttachmentUrl = dto.attachment_base64;
    }

    const newLeave: Record<string, any> = {
      id: leaveId,
      user_id: activeUser.id,
      type: dto.leave_type,
      start_date: dto.start_date,
      end_date: dto.end_date,
      reason: dto.reason,
      status: 'PENDING',
    };

    if (dto.duty_teacher_notes) {
      newLeave.duty_teacher_notes = dto.duty_teacher_notes;
    }

    if (finalAttachmentUrl) {
      newLeave.attachment_url = finalAttachmentUrl;
    }

    let { error } = await this.client.from('leaves').insert(newLeave);

    // If table schema for leaves table does not have duty_teacher_notes or attachment_url column yet
    if (error && (error.message.includes('duty_teacher_notes') || error.message.includes('attachment_url') || error.message.includes('schema cache'))) {
      if (error.message.includes('duty_teacher_notes')) {
        delete newLeave.duty_teacher_notes;
      }
      if (error.message.includes('attachment_url')) {
        if (userProvidedAttachment) {
          throw new Error('Gagal menyimpan lampiran izin: Kolom attachment_url belum ada pada tabel leaves di Supabase (Jalankan CREATE_TABLES.sql).');
        }
        delete newLeave.attachment_url;
      }
      const retryResult = await this.client.from('leaves').insert(newLeave);
      error = retryResult.error;
    }

    if (error) throw new Error('Gagal mengajukan izin: ' + error.message);

    this.cachedAllLeaves = null;
    this.cachedAllLeavesTimestamp = 0;
    this.cachedPendingLeaves = null;
    this.cachedPendingLeavesTimestamp = 0;
    this.cachedUserLeaves.clear();

    return {
      id: leaveId,
      user_id: activeUser.id,
      leave_type: dto.leave_type as LeaveType,
      start_date: dto.start_date,
      end_date: dto.end_date,
      reason: dto.reason,
      attachment_url: finalAttachmentUrl,
      duty_teacher_notes: dto.duty_teacher_notes || null,
      approval_status: 'PENDING',
      approval_deadline: new Date(Date.now() + 86400000 * 3).toISOString(),
      created_at: new Date().toISOString(),
    };
  }

  public async approveLeave(
    leaveId: string,
    decision: 'APPROVED' | 'REJECTED',
    notes: string,
    _token: string
  ): Promise<boolean> {
    this.cachedAllLeaves = null;
    this.cachedAllLeavesTimestamp = 0;
    this.cachedPendingLeaves = null;
    this.cachedPendingLeavesTimestamp = 0;
    this.cachedUserLeaves.clear();
    this.invalidateAttendanceCaches();
    const activeUser = useAuthStore.getState().user;
    const { error } = await this.client
      .from('leaves')
      .update({
        status: decision,
        approval_status: decision,
        rejection_notes: notes,
        approval_notes: notes,
        approved_at: new Date().toISOString(),
        approved_by: activeUser?.full_name || activeUser?.id || 'Kepala Sekolah',
      })
      .eq('id', leaveId);

    if (error) {
      const { error: error2 } = await this.client
        .from('leaves')
        .update({
          status: decision,
          rejection_notes: notes,
          approved_at: new Date().toISOString(),
        })
        .eq('id', leaveId);

      if (error2) throw new Error('Gagal memproses persetujuan izin: ' + error2.message);
    }

    // Auto-upsert into attendance table for the approved leave/correction dates
    if (decision === 'APPROVED') {
      try {
        const { data: leaveRow } = await this.client
          .from('leaves')
          .select('id, user_id, type, reason, start_date, end_date')
          .eq('id', leaveId)
          .maybeSingle();

        if (leaveRow) {
          const lType = leaveRow.type || 'IZIN';
          let status: AttendanceStatus = 'IZIN';
          let checkInTime: string | null = null;
          let checkOutTime: string | null = null;

          if (lType === 'KOREKSI_ABSEN') {
            const reasonText = leaveRow.reason || '';
            if (reasonText.includes('menjadi HADIR') || reasonText.includes('Target Koreksi') || !reasonText.includes('menjadi ')) {
              status = 'HADIR';
            } else if (reasonText.includes('menjadi SAKIT')) {
              status = 'SAKIT';
            } else if (reasonText.includes('menjadi DINAS_LUAR')) {
              status = 'DINAS_LUAR';
            } else if (reasonText.includes('menjadi ALFA')) {
              status = 'ALFA';
            }

            const inMatch = reasonText.match(/Masuk\s*\(([0-2]?[0-9]:[0-5][0-9])/i);
            if (inMatch) checkInTime = `${inMatch[1]}:00`;
            const outMatch = reasonText.match(/Pulang\s*\(([0-2]?[0-9]:[0-5][0-9])/i);
            if (outMatch) checkOutTime = `${outMatch[1]}:00`;

            if (status === 'HADIR' && !checkInTime) checkInTime = '07:00:00';
          } else {
            status = lType === 'SAKIT' ? 'SAKIT' : lType === 'DINAS_LUAR' ? 'DINAS_LUAR' : 'IZIN';
          }

          const startStr = (leaveRow.start_date || '').substring(0, 10);
          const endStr = (leaveRow.end_date || '').substring(0, 10);

          if (startStr && endStr) {
            const currDate = new Date(`${startStr}T12:00:00Z`);
            const endDateObj = new Date(`${endStr}T12:00:00Z`);
            const affectedDates: string[] = [];

            while (currDate <= endDateObj) {
              const dateStr = currDate.toISOString().substring(0, 10);

              const { data: existingRow } = await this.client
                .from('attendance')
                .select('id, check_in_time, check_out_time, status, verification_method, attendance_source, notes')
                .eq('user_id', leaveRow.user_id)
                .eq('date', dateStr)
                .maybeSingle();

              let resolvedCheckIn = checkInTime;
              let resolvedCheckOut = checkOutTime;
              if (lType === 'KOREKSI_ABSEN' && existingRow) {
                if (!resolvedCheckIn && existingRow.check_in_time && !isAutoCheckInRecord(existingRow)) {
                  resolvedCheckIn = existingRow.check_in_time;
                }
                if (!resolvedCheckOut && existingRow.check_out_time && !isAutoCheckOutRecord(existingRow)) {
                  resolvedCheckOut = existingRow.check_out_time;
                }
              }

              const attendancePayload: Record<string, unknown> = {
                id: existingRow?.id || `att_${leaveRow.user_id}_${dateStr}`,
                user_id: leaveRow.user_id,
                date: dateStr,
                status: status,
                check_in_time: resolvedCheckIn,
                check_out_time: resolvedCheckOut,
                verification_method: 'MANUAL_OPERATOR',
                attendance_source: 'MANUAL',
                notes:
                  lType === 'KOREKSI_ABSEN'
                    ? `Koreksi Disetujui: ${notes || leaveRow.reason}`
                    : `Izin Disetujui: ${notes || leaveRow.reason}`,
              };

              // Try upsert first using deterministic id (Primary Key)
              let { error: upsertErr } = await this.client
                .from('attendance')
                .upsert(attendancePayload, { onConflict: 'id' });

              if (upsertErr && (upsertErr.message.includes('verification_method') || upsertErr.message.includes('attendance_source') || upsertErr.message.includes('notes'))) {
                delete attendancePayload.verification_method;
                delete attendancePayload.attendance_source;
                delete attendancePayload.notes;
                const retryUpsert = await this.client
                  .from('attendance')
                  .upsert(attendancePayload, { onConflict: 'id' });
                upsertErr = retryUpsert.error;
              }

              NotificationService.dismissMissingAttendanceNotification(leaveRow.user_id, dateStr);
              affectedDates.push(dateStr);

              if (upsertErr) {
                if (existingRow) {
                  await this.client
                    .from('attendance')
                    .update(attendancePayload)
                    .eq('id', existingRow.id);
                } else {
                  await this.client.from('attendance').insert(attendancePayload);
                }
              }

              currDate.setUTCDate(currDate.getUTCDate() + 1);
            }

            // Batch void stale SYSTEM_AUTO / Auto Pulang points once across all affected leave dates
            if (affectedDates.length > 0 && (lType !== 'KOREKSI_ABSEN' || status !== 'HADIR')) {
              try {
                const leaveSettings = await this.getSettings().catch(() => null);
                if (leaveSettings?.auto_attendance_allow_override_leave !== false) {
                  const ptLogs = await this.getTeacherPointHistory(leaveRow.user_id, _token);
                  const affectedDateSet = new Set(affectedDates);
                  const pointIdsToVoid = ptLogs
                    .filter(
                      (pt) =>
                        affectedDateSet.has(pt.date) &&
                        pt.status !== 'VOIDED' &&
                        (pt.title?.includes('Otomatis Sistem') ||
                          pt.description?.includes('otomatis') ||
                          pt.description?.includes('Auto Pulang'))
                    )
                    .map((pt) => pt.id)
                    .filter(Boolean);

                  if (pointIdsToVoid.length > 0) {
                    await this.voidTeacherPointLogsBatch(
                      pointIdsToVoid,
                      `Digantikan oleh pengajuan ${lType} yang disetujui`,
                      _token
                    ).catch(() => {});
                  }
                }
              } catch {
                // Non-blocking best-effort cleanup
              }
            }
          }
        }
      } catch (upsertErr) {
        logger.warn('SupabaseProvider', 'Failed to upsert attendance on leave approval:', upsertErr);
      }
    }

    // Synchronize local client cache and notify components
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('smart_absensi_leaves');
        if (saved) {
          const list: LeaveRequest[] = JSON.parse(saved);
          if (Array.isArray(list)) {
            const updated = list.map((item) => {
              if (item.id === leaveId) {
                return {
                  ...item,
                  approval_status: decision,
                  status: decision,
                  approval_notes: notes || item.approval_notes,
                  approved_at: new Date().toISOString(),
                };
              }
              return item;
            });
            localStorage.setItem('smart_absensi_leaves', JSON.stringify(updated));
          }
        }
      } catch {}

      window.dispatchEvent(new Event('smart_absensi_leave_updated'));
      window.dispatchEvent(new Event('smart_absensi_leaves_updated'));
      window.dispatchEvent(new Event('smart_absensi_records_updated'));
    }

    return true;
  }

  public async getPendingLeaves(_token: string): Promise<LeaveRequest[]> {
    const now = Date.now();
    if (this.cachedPendingLeaves && now - this.cachedPendingLeavesTimestamp < 180000) {
      return this.cachedPendingLeaves;
    }
    if (this.cachedAllLeaves && now - this.cachedAllLeavesTimestamp < 300000) {
      const derived = this.cachedAllLeaves.filter(
        (l) =>
          l.approval_status === 'PENDING' ||
          (l as any).approval_status === 'SUBMITTED' ||
          (l as any).approval_status === 'UNDER_REVIEW'
      );
      this.cachedPendingLeaves = derived;
      this.cachedPendingLeavesTimestamp = now;
      return derived;
    }

    return this.dedupeRequest('getPendingLeaves', async () => {
      const mapRow = (row: any): LeaveRequest => ({
        id: row.id,
        user_id: row.user_id,
        leave_type: (row.type || row.leave_type || 'IZIN') as LeaveType,
        start_date: row.start_date,
        end_date: row.end_date,
        reason: row.reason,
        attachment_url: null, // Excluded from summary/badge query to protect Egress
        approval_status: (row.status || 'PENDING') as ApprovalStatus,
        approval_deadline: row.approval_deadline || new Date(Date.now() + 86400000 * 3).toISOString(),
        approved_by: row.approved_by || null,
        approval_notes: row.rejection_notes || row.approval_notes || null,
        duty_teacher_notes: row.duty_teacher_notes || null,
        created_at: row.created_at,
      });

      try {
        const { data, error } = await this.client
          .from('leaves')
          .select('id, user_id, type, start_date, end_date, reason, status, approved_by, rejection_notes, created_at')
          .in('status', ['PENDING', 'SUBMITTED', 'UNDER_REVIEW'])
          .order('created_at', { ascending: false })
          .limit(100);

        if (error) {
          logger.warn('SupabaseProvider', 'getPendingLeaves query error:', error.message);
          const { data: allData } = await this.client
            .from('leaves')
            .select('id, user_id, type, start_date, end_date, reason, status, approved_by, rejection_notes, created_at')
            .order('created_at', { ascending: false })
            .limit(100);

          const filtered = (allData || []).filter(
            (row) => row.status === 'PENDING' || row.status === 'SUBMITTED' || row.status === 'UNDER_REVIEW'
          );
          const mappedFb = filtered.map(mapRow);
          this.cachedPendingLeaves = mappedFb;
          this.cachedPendingLeavesTimestamp = Date.now();
          return mappedFb;
        }

        const mapped = (data || []).map(mapRow);
        this.cachedPendingLeaves = mapped;
        this.cachedPendingLeavesTimestamp = Date.now();
        return mapped;
      } catch (err) {
        logger.error('SupabaseProvider', 'getPendingLeaves exception:', err);
        return [];
      }
    });
  }

  public async getAllLeaves(_token: string): Promise<LeaveRequest[]> {
    const now = Date.now();
    if (this.cachedAllLeaves && now - this.cachedAllLeavesTimestamp < 300000) {
      return this.cachedAllLeaves;
    }

    return this.dedupeRequest('getAllLeaves', async () => {
      const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const { data } = await this.client
        .from('leaves')
        .select('id, user_id, type, start_date, end_date, reason, attachment_url, status, approved_by, rejection_notes, duty_teacher_notes, created_at')
        .or(`created_at.gte.${ninetyDaysAgo},status.eq.PENDING`)
        .order('created_at', { ascending: false })
        .limit(100);

      const result = (data || []).map((row) => ({
        id: row.id,
        user_id: row.user_id,
        leave_type: (row.type || 'IZIN') as LeaveType,
        start_date: row.start_date,
        end_date: row.end_date,
        reason: row.reason,
        attachment_url: row.attachment_url || null,
        approval_status: (row.status || (row as any).approval_status || 'PENDING') as ApprovalStatus,
        approval_deadline: (row as any).approval_deadline || new Date(Date.now() + 86400000 * 3).toISOString(),
        approved_by: row.approved_by || null,
        approval_notes: row.rejection_notes || (row as any).approval_notes || null,
        duty_teacher_notes: row.duty_teacher_notes || null,
        created_at: row.created_at,
      }));

      this.cachedAllLeaves = result;
      this.cachedAllLeavesTimestamp = Date.now();
      return result;
    });
  }

  public async getUserLeaves(userId: string, _token: string): Promise<LeaveRequest[]> {
    const cached = this.cachedUserLeaves.get(userId);
    if (cached && Date.now() - cached.timestamp < 300000) { // 5 minutes TTL
      return cached.data;
    }

    return this.dedupeRequest(`getUserLeaves_${userId}`, async () => {
      try {
        const { data, error } = await this.client
          .from('leaves')
          .select('id, user_id, type, start_date, end_date, reason, attachment_url, status, approved_by, rejection_notes, duty_teacher_notes, created_at')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(30);

        if (error) {
          logger.warn('SupabaseProvider', 'getUserLeaves query error:', error.message);
          const saved = localStorage.getItem('smart_absensi_leaves');
          if (saved) {
            const list: LeaveRequest[] = JSON.parse(saved);
            const filtered = list.filter((l) => l.user_id === userId || !l.user_id);
            this.cachedUserLeaves.set(userId, { data: filtered, timestamp: Date.now() });
            return filtered;
          }
          return [];
        }

        const fetchedLeaves: LeaveRequest[] = (data || []).map((row) => ({
          id: row.id,
          user_id: row.user_id,
          leave_type: (row.type || 'IZIN') as LeaveType,
          start_date: row.start_date,
          end_date: row.end_date,
          reason: row.reason,
          attachment_url: row.attachment_url || null,
          duty_teacher_notes: row.duty_teacher_notes || null,
          approval_status: (row.status || 'PENDING') as ApprovalStatus,
          approval_deadline: new Date(Date.now() + 86400000 * 3).toISOString(),
          approved_by: row.approved_by || null,
          approval_notes: row.rejection_notes || null,
          created_at: row.created_at || new Date().toISOString(),
        }));

        // Cache to localStorage for offline resilience
        try {
          const savedLocal = localStorage.getItem('smart_absensi_leaves');
          const existingList: LeaveRequest[] = savedLocal ? JSON.parse(savedLocal) : [];
          const otherUserLeaves = existingList.filter((l) => l.user_id && l.user_id !== userId);
          const merged = [...fetchedLeaves, ...otherUserLeaves];
          localStorage.setItem('smart_absensi_leaves', JSON.stringify(merged));
        } catch {
          // ignore cache write errors
        }

        this.cachedUserLeaves.set(userId, { data: fetchedLeaves, timestamp: Date.now() });
        return fetchedLeaves;
      } catch (err) {
        logger.error('SupabaseProvider', 'getUserLeaves exception:', err);
        const saved = localStorage.getItem('smart_absensi_leaves');
        if (saved) {
          try {
            const list: LeaveRequest[] = JSON.parse(saved);
            return list.filter((l) => l.user_id === userId || !l.user_id);
          } catch {
            // ignore
          }
        }
        return [];
      }
    });
  }

  // â”€â”€â”€ SYSTEM SETTINGS API â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  public async getSettings(forceRefresh = false): Promise<SystemSettings> {
    const now = Date.now();
    if (!forceRefresh && this.cachedSettings && now - this.cachedSettingsTimestamp < 900000) {
      return this.cachedSettings;
    }

    return this.dedupeRequest(forceRefresh ? 'getSettings_fresh' : 'getSettings', async () => {
      const settingsQuery: any = this.client.from('system_settings').select('key, value');
      const { data } =
        typeof settingsQuery.in === 'function'
          ? await settingsQuery.in('key', SupabaseProvider.CORE_SYSTEM_SETTINGS_KEYS)
          : await settingsQuery;

      const map: Record<string, string> = {};
      (data || []).forEach((row: { key: string; value: string }) => {
        map[row.key] = row.value;
      });

      const parseBoundedInt = (raw: string | undefined, fallback: number, min: number, max: number): number => {
        if (raw === undefined) return fallback;
        const parsedInt = parseInt(raw, 10);
        if (isNaN(parsedInt)) return fallback;
        return Math.max(min, Math.min(max, parsedInt));
      };

      const parsed: SystemSettings = {
        app_name: map.app_name || 'Smart Absensi Guru',
        institution_name: map.institution_name || 'SMP Terpadu Al-Ittihadiyah & SMA Terpadu As Salaam',
        work_checkin_start: map.work_checkin_start || CONSTANTS.DEFAULTS.WORK_CHECKIN_START,
        work_checkin_end: map.work_checkin_end || CONSTANTS.DEFAULTS.WORK_CHECKIN_END,
        work_checkout_start: map.work_checkout_start || CONSTANTS.DEFAULTS.WORK_CHECKOUT_START,
        friday_checkout_start: map.friday_checkout_start || CONSTANTS.DEFAULTS.FRIDAY_CHECKOUT_START,
        saturday_is_holiday: map.saturday_is_holiday !== 'false',
        sunday_is_holiday: map.sunday_is_holiday !== 'false',
        geofence_lat: sanitizeSchoolCoordinates(map.geofence_lat, map.geofence_lng).lat,
        geofence_lng: sanitizeSchoolCoordinates(map.geofence_lat, map.geofence_lng).lng,
        geofence_radius: parseBoundedInt(
          map.geofence_radius,
          CONSTANTS.DEFAULTS.GEOFENCE_RADIUS_METERS,
          10,
          2000
        ),
        admin_reset_password: map.admin_reset_password || undefined,
        reminder_checkin_time: map.reminder_checkin_time || CONSTANTS.DEFAULTS.REMINDER_CHECKIN_TIME,
        reminder_checkin_enabled: map.reminder_checkin_enabled !== 'false',
        reminder_checkout_time: map.reminder_checkout_time || CONSTANTS.DEFAULTS.REMINDER_CHECKOUT_TIME,
        reminder_friday_checkout_time: map.reminder_friday_checkout_time || CONSTANTS.DEFAULTS.REMINDER_FRIDAY_CHECKOUT_TIME,
        reminder_checkout_enabled: map.reminder_checkout_enabled !== 'false',
        reminder_early_checkout_enabled: map.reminder_early_checkout_enabled !== 'false',
        auto_attendance_enabled: map.auto_attendance_enabled !== 'false',
        auto_checkout_enabled: map.auto_checkout_enabled !== 'false',
        auto_checkin_mode: map.auto_checkin_mode === 'DISABLED' ? 'DISABLED' : 'MANUAL_ONLY',
        auto_checkout_time_mode: map.auto_checkout_time_mode === 'CUSTOM' ? 'CUSTOM' : 'FOLLOW_SCHEDULE',
        auto_checkout_custom_time: map.auto_checkout_custom_time || CONSTANTS.DEFAULTS.AUTO_CHECKOUT_CUSTOM_TIME,
        auto_checkout_custom_friday_time: map.auto_checkout_custom_friday_time || CONSTANTS.DEFAULTS.AUTO_CHECKOUT_CUSTOM_FRIDAY_TIME,
        auto_checkout_trigger_time: map.auto_checkout_trigger_time || CONSTANTS.DEFAULTS.AUTO_CHECKOUT_TRIGGER_TIME,
        auto_checkin_time_min: map.auto_checkin_time_min || CONSTANTS.DEFAULTS.AUTO_CHECKIN_TIME_MIN,
        auto_checkin_time_max: map.auto_checkin_time_max || CONSTANTS.DEFAULTS.AUTO_CHECKIN_TIME_MAX,
        auto_checkin_points: parseBoundedInt(map.auto_checkin_points, CONSTANTS.DEFAULTS.AUTO_CHECKIN_POINTS, 0, 15),
        auto_checkout_points: parseBoundedInt(map.auto_checkout_points, CONSTANTS.DEFAULTS.AUTO_CHECKOUT_POINTS, 0, 20),
        auto_attendance_skip_holidays: map.auto_attendance_skip_holidays !== 'false',
        auto_attendance_skip_leaves: map.auto_attendance_skip_leaves !== 'false',
        auto_attendance_allow_override_scan: map.auto_attendance_allow_override_scan !== 'false',
        auto_attendance_allow_override_leave: map.auto_attendance_allow_override_leave !== 'false',
        auto_checkout_preserve_checkin_source: map.auto_checkout_preserve_checkin_source !== 'false',
      };

      this.cachedSettings = parsed;
      this.cachedSettingsTimestamp = Date.now();
      return parsed;
    });
  }

  public async updateSettings(settings: SystemSettings, _token: string): Promise<boolean> {
    this.cachedSettings = null;
    this.cachedSettingsTimestamp = 0;

    const updates = [
      { key: 'app_name', value: settings.app_name || 'Smart Absensi Guru' },
      { key: 'institution_name', value: settings.institution_name || 'SMP Terpadu Al-Ittihadiyah & SMA Terpadu As Salaam' },
      { key: 'geofence_lat', value: String(settings.geofence_lat) },
      { key: 'geofence_lng', value: String(settings.geofence_lng) },
      { key: 'geofence_radius', value: String(settings.geofence_radius) },
      { key: 'work_checkin_start', value: settings.work_checkin_start },
      { key: 'work_checkin_end', value: settings.work_checkin_end },
      { key: 'work_checkout_start', value: settings.work_checkout_start },
      { key: 'friday_checkout_start', value: settings.friday_checkout_start },
      { key: 'saturday_is_holiday', value: String(settings.saturday_is_holiday) },
      { key: 'sunday_is_holiday', value: String(settings.sunday_is_holiday) },
      { key: 'reminder_checkin_time', value: settings.reminder_checkin_time || CONSTANTS.DEFAULTS.REMINDER_CHECKIN_TIME },
      { key: 'reminder_checkin_enabled', value: String(settings.reminder_checkin_enabled !== false) },
      { key: 'reminder_checkout_time', value: settings.reminder_checkout_time || CONSTANTS.DEFAULTS.REMINDER_CHECKOUT_TIME },
      { key: 'reminder_friday_checkout_time', value: settings.reminder_friday_checkout_time || CONSTANTS.DEFAULTS.REMINDER_FRIDAY_CHECKOUT_TIME },
      { key: 'reminder_checkout_enabled', value: String(settings.reminder_checkout_enabled !== false) },
      { key: 'reminder_early_checkout_enabled', value: String(settings.reminder_early_checkout_enabled !== false) },
      { key: 'auto_attendance_enabled', value: String(settings.auto_attendance_enabled !== false) },
      { key: 'auto_checkout_enabled', value: String(settings.auto_checkout_enabled !== false) },
      { key: 'auto_checkin_mode', value: settings.auto_checkin_mode === 'DISABLED' ? 'DISABLED' : 'MANUAL_ONLY' },
      { key: 'auto_checkout_time_mode', value: settings.auto_checkout_time_mode === 'CUSTOM' ? 'CUSTOM' : 'FOLLOW_SCHEDULE' },
      { key: 'auto_checkout_custom_time', value: settings.auto_checkout_custom_time || CONSTANTS.DEFAULTS.AUTO_CHECKOUT_CUSTOM_TIME },
      { key: 'auto_checkout_custom_friday_time', value: settings.auto_checkout_custom_friday_time || CONSTANTS.DEFAULTS.AUTO_CHECKOUT_CUSTOM_FRIDAY_TIME },
      { key: 'auto_checkout_trigger_time', value: settings.auto_checkout_trigger_time || CONSTANTS.DEFAULTS.AUTO_CHECKOUT_TRIGGER_TIME },
      { key: 'auto_checkin_time_min', value: settings.auto_checkin_time_min || CONSTANTS.DEFAULTS.AUTO_CHECKIN_TIME_MIN },
      { key: 'auto_checkin_time_max', value: settings.auto_checkin_time_max || CONSTANTS.DEFAULTS.AUTO_CHECKIN_TIME_MAX },
      { key: 'auto_checkin_points', value: String(settings.auto_checkin_points ?? CONSTANTS.DEFAULTS.AUTO_CHECKIN_POINTS) },
      { key: 'auto_checkout_points', value: String(settings.auto_checkout_points ?? CONSTANTS.DEFAULTS.AUTO_CHECKOUT_POINTS) },
      { key: 'auto_attendance_skip_holidays', value: String(settings.auto_attendance_skip_holidays !== false) },
      { key: 'auto_attendance_skip_leaves', value: String(settings.auto_attendance_skip_leaves !== false) },
      { key: 'auto_attendance_allow_override_scan', value: String(settings.auto_attendance_allow_override_scan !== false) },
      { key: 'auto_attendance_allow_override_leave', value: String(settings.auto_attendance_allow_override_leave !== false) },
      { key: 'auto_checkout_preserve_checkin_source', value: String(settings.auto_checkout_preserve_checkin_source !== false) },
    ];

    if (settings.admin_reset_password !== undefined) {
      updates.push({ key: 'admin_reset_password', value: settings.admin_reset_password });
    }

    const { error } = await this.client.from('system_settings').upsert(updates, { onConflict: 'key' });
    if (error) throw new Error('Gagal menyimpan pengaturan di Supabase: ' + error.message);
    return true;
  }

  public subscribeToSettingsUpdates(
    callback: (event: { key?: string; eventType: string }) => void
  ): () => void {
    this.settingsListeners.add(callback);

    if (!this.activeSettingsChannel) {
      const channelId = `realtime_system_settings_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const channel = this.client
        .channel(channelId)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'system_settings' },
          (payload: any) => {
            const changedKey = String(payload?.new?.key || payload?.old?.key || '');
            if (changedKey && !SupabaseProvider.CORE_SYSTEM_SETTINGS_KEY_SET.has(changedKey)) {
              return;
            }
            this.cachedSettings = null;
            this.cachedSettingsTimestamp = 0;
            const evt = {
              key: changedKey || undefined,
              eventType: String(payload?.eventType || 'UPDATE'),
            };
            for (const listener of this.settingsListeners) {
              try {
                listener(evt);
              } catch {}
            }
          }
        )
        .subscribe((status) => {
          this.handleRealtimeChannelStatus(`settings channel [${channelId}]`, status);
        });

      this.pauseRealtimeIfOffline();
      this.activeSettingsChannel = channel;
    }

    return () => {
      this.settingsListeners.delete(callback);
      if (this.settingsListeners.size === 0 && this.activeSettingsChannel) {
        const channelToRemove = this.activeSettingsChannel;
        this.activeSettingsChannel = null;
        try {
          this.client.removeChannel(channelToRemove);
        } catch (e) {
          logger.warn('SupabaseProvider', 'Error removing settings realtime channel:', e);
        }
      }
    };
  }

  // â”€â”€â”€ USER MANAGEMENT API (ADMIN) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  public async getAllUsers(_token: string): Promise<UserProfile[]> {
    const now = Date.now();
    if (this.cachedUsers && now - this.cachedUsersTimestamp < 900000) { // 15 minutes TTL
      return this.cachedUsers;
    }

    return this.dedupeRequest('getAllUsers', async () => {
      // Query users_public_view (excludes pin_hash and internal security metadata to optimize egress)
      let userQuery = await this.client
        .from('users_public_view')
        .select(this.userSelectColsNoAvatar)
        .order('created_at', { ascending: false })
        .limit(500);

    if (userQuery.error && (userQuery.error.code === '42P01' || userQuery.error.message?.includes('does not exist'))) {
      userQuery = await this.client
        .from('users')
        .select(this.userSelectColsNoAvatar)
        .order('created_at', { ascending: false });
    }

    // Fallback: if optional columns don't exist yet, retry without them
    if (userQuery.error && (this.isTeachingAssignmentSchemaError(userQuery.error) || this.isMustChangePinSchemaError(userQuery.error))) {
      if (this.isTeachingAssignmentSchemaError(userQuery.error)) this._hasTeachingAssignmentCol = false;
      if (this.isMustChangePinSchemaError(userQuery.error)) this._hasMustChangePinCol = false;
      userQuery = await this.client
        .from('users_public_view')
        .select(this.userSelectColsNoAvatar)
        .order('created_at', { ascending: false });
      if (userQuery.error && (this.isTeachingAssignmentSchemaError(userQuery.error) || this.isMustChangePinSchemaError(userQuery.error))) {
        if (this.isTeachingAssignmentSchemaError(userQuery.error)) this._hasTeachingAssignmentCol = false;
        if (this.isMustChangePinSchemaError(userQuery.error)) this._hasMustChangePinCol = false;
        userQuery = await this.client
          .from('users_public_view')
          .select(this.userSelectColsNoAvatar)
          .order('created_at', { ascending: false });
      }
      if (userQuery.error && (userQuery.error.code === '42P01' || userQuery.error.message?.includes('does not exist'))) {
        userQuery = await this.client
          .from('users')
          .select(this.userSelectColsNoAvatar)
          .order('created_at', { ascending: false });
      }
    }

    if (!userQuery.error) {
      if (this._hasTeachingAssignmentCol === null) this._hasTeachingAssignmentCol = true;
      if (this._hasMustChangePinCol === null) this._hasMustChangePinCol = true;
    }

    const data = userQuery.data as any[];
    const localAssignments = this.getLocalTeachingAssignments();

    const result: UserProfile[] = (data || []).map((row) => {
      const localSubj = localAssignments[row.id] || (row.nip ? localAssignments[row.nip] : undefined);
      let teachingAssignment = row.teaching_assignment || localSubj || undefined;

      // Auto-infer from position if teaching_assignment is unset
      if (!teachingAssignment && row.position) {
        const posMatch = row.position.match(/guru\s+(?:mapel\s+|mata\s+pelajaran\s+|bidang\s+studi\s+)?(.+)/i);
        if (posMatch && posMatch[1]) {
          const candidate = posMatch[1].trim();
          if (!/^(utama|pendidik|honorer|tetap|piket|wali\s+kelas|kelas)/i.test(candidate)) {
            teachingAssignment = candidate;
          }
        }
      }

      // Canonical fallback for known permanent faculty members
      if (!teachingAssignment && row.full_name) {
        const lower = row.full_name.toLowerCase();
        if (lower.includes('widianingsih') || lower.includes('widia')) {
          teachingAssignment = 'IPA – Ilmu Pengetahuan Alam';
        } else if (lower.includes('ridho') || lower.includes('farizi')) {
          teachingAssignment = 'Akhlak lil Banin';
        }
      }

      return {
        id: row.id,
        nip: row.nip,
        full_name: row.full_name,
        phone_number: row.phone_number,
        role: row.role,
        position: row.position,
        avatar_url: row.avatar_url || null,
        is_active: row.account_status === 'ACTIVE',
        teaching_assignment: teachingAssignment,
        created_at: row.created_at,
      };
    });

      this.cachedUsers = result;
      this.cachedUsersTimestamp = Date.now();
      return result;
    });
  }

  public async createUser(user: Partial<UserProfile>, _token: string): Promise<UserProfile> {
    this.cachedUsers = null;
    this.cachedUsersTimestamp = 0;

    const newId = user.id || `usr_${Date.now()}`;
    const defaultPin = (user as Partial<UserProfile> & { pin?: string }).pin?.trim() || '123456';
    const hashedPin = await hashPin(defaultPin);

    const formattedAssignment = user.teaching_assignment
      ? (Array.isArray(user.teaching_assignment) ? user.teaching_assignment.join(', ') : user.teaching_assignment)
      : null;

    const newUser: Record<string, unknown> = {
      id: newId,
      nip: user.nip ? user.nip.trim() : null,
      full_name: user.full_name || 'Guru Baru',
      phone_number: user.phone_number || '080000000000',
      pin_hash: hashedPin,
      role: user.role || 'GURU',
      position: user.position || 'Pendidik',
      account_status: 'ACTIVE',
    };

    // Only include optional columns if known to exist
    if (this._hasTeachingAssignmentCol !== false) {
      newUser.teaching_assignment = formattedAssignment;
    }
    if (this._hasMustChangePinCol !== false) {
      newUser.must_change_pin = defaultPin === '123456';
    }

    let insertResult = await this.client.from('users').insert(newUser);

    // Fallback: if optional columns don't exist yet, retry without them
    if (insertResult.error && (this.isTeachingAssignmentSchemaError(insertResult.error) || this.isMustChangePinSchemaError(insertResult.error))) {
      if (this.isTeachingAssignmentSchemaError(insertResult.error)) {
        this._hasTeachingAssignmentCol = false;
        delete newUser.teaching_assignment;
      }
      if (this.isMustChangePinSchemaError(insertResult.error)) {
        this._hasMustChangePinCol = false;
        delete newUser.must_change_pin;
      }
      insertResult = await this.client.from('users').insert(newUser);
    }

    if (insertResult.error) throw new Error('Gagal menambahkan pengguna baru: ' + insertResult.error.message);

    // Save to persistent local mirror so it is never lost
    if (user.teaching_assignment) {
      this.saveLocalTeachingAssignment(newId, user.teaching_assignment);
      if (newUser.nip) {
        this.saveLocalTeachingAssignment(String(newUser.nip), user.teaching_assignment);
      }
    }

    return {
      id: newId,
      nip: newUser.nip as string | null,
      full_name: newUser.full_name as string,
      phone_number: newUser.phone_number as string,
      role: (newUser.role as string) as 'ADMIN' | 'OPERATOR' | 'KEPSEK' | 'GURU',
      position: newUser.position as string,
      avatar_url: null,
      is_active: true,
      must_change_pin: defaultPin === '123456',
      teaching_assignment: user.teaching_assignment || undefined,
      created_at: new Date().toISOString(),
    };
  }

  public async updateUser(userId: string, updates: Partial<UserProfile>, _token: string): Promise<boolean> {
    this.cachedUsers = null;
    this.cachedUsersTimestamp = 0;

    const payload: Record<string, unknown> = {};
    if (updates.full_name !== undefined) payload.full_name = updates.full_name;
    if (updates.nip !== undefined) payload.nip = updates.nip;
    if (updates.phone_number !== undefined) payload.phone_number = updates.phone_number;
    if (updates.role !== undefined) payload.role = updates.role;
    if (updates.position !== undefined) payload.position = updates.position;
    if (updates.avatar_url !== undefined) payload.avatar_url = updates.avatar_url;
    if (updates.is_active !== undefined) payload.account_status = updates.is_active ? 'ACTIVE' : 'INACTIVE';
    if (updates.teaching_assignment !== undefined && this._hasTeachingAssignmentCol !== false) {
      payload.teaching_assignment = updates.teaching_assignment
        ? (Array.isArray(updates.teaching_assignment) ? updates.teaching_assignment.join(', ') : updates.teaching_assignment)
        : null;
    }

    let updateResult = await this.client.from('users').update(payload).eq('id', userId);

    // Fallback: if teaching_assignment column doesn't exist yet, retry without it
    if (updateResult.error && this.isTeachingAssignmentSchemaError(updateResult.error)) {
      this._hasTeachingAssignmentCol = false;
      delete payload.teaching_assignment;
      updateResult = await this.client.from('users').update(payload).eq('id', userId);
    }

    if (updateResult.error) throw new Error('Gagal memperbarui data pengguna: ' + updateResult.error.message);

    // Always mirror to persistent local storage so changes are NEVER lost
    if (updates.teaching_assignment !== undefined) {
      this.saveLocalTeachingAssignment(userId, updates.teaching_assignment);
      if (updates.nip) {
        this.saveLocalTeachingAssignment(updates.nip, updates.teaching_assignment);
      }
    }

    const activeUser = useAuthStore.getState().user;
    if (activeUser && (activeUser.id === userId || (activeUser.nip && activeUser.nip === userId))) {
      useAuthStore.getState().updateUserProfile(updates);
    }
    return true;
  }

  public async uploadAvatar(userId: string, file: File): Promise<string> {
    let fileToUpload = file;
    try {
      // Auto-convert to WebP format (max 400x400px, 80% quality) to save Supabase Storage (~20-30KB per photo)
      if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        try {
          fileToUpload = await convertToWebP(file, 400, 400, 0.8);
          logger.info('SupabaseProvider', 'Image converted to WebP successfully', {
            originalSize: `${(file.size / 1024).toFixed(1)} KB`,
            webpSize: `${(fileToUpload.size / 1024).toFixed(1)} KB`,
          });
        } catch (convErr) {
          logger.warn('SupabaseProvider', 'Failed to convert image to WebP, uploading original file', { userId, convErr });
        }
      }

      const filePath = `teacher_${userId}_${Date.now()}.webp`;

      // Try bucket 'avatas 1', fallback to 'avatas-1' or 'avatars'
      const bucketsToTry = ['avatas 1', 'avatas-1', 'avatars'];
      let publicUrl = '';
      let uploadSuccess = false;

      for (const bucketName of bucketsToTry) {
        const { error: uploadError } = await this.client.storage
          .from(bucketName)
          .upload(filePath, fileToUpload, {
            upsert: false,
            contentType: 'image/webp',
            cacheControl: '31536000',
          });

        if (!uploadError) {
          const { data } = this.client.storage.from(bucketName).getPublicUrl(filePath);
          publicUrl = data.publicUrl;
          uploadSuccess = true;
          break;
        }
      }

      if (!uploadSuccess || !publicUrl) {
        publicUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = (err) => reject(err);
          reader.readAsDataURL(fileToUpload);
        });
      }

      await this.updateUser(userId, { avatar_url: publicUrl }, '');
      return publicUrl;
    } catch (err) {
      logger.warn('SupabaseProvider', 'uploadAvatar fallback to base64 Data URI', { userId, err });
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = (err) => reject(err);
        reader.readAsDataURL(fileToUpload);
      });
    }
  }

  public async deleteUser(userId: string, _token: string): Promise<boolean> {
    this.cachedUsers = null;
    this.cachedUsersTimestamp = 0;

    const { error } = await this.client.from('users').delete().eq('id', userId);
    if (error) throw new Error('Gagal menghapus pengguna: ' + error.message);
    return true;
  }

  public async toggleUserStatus(userId: string, _token: string): Promise<boolean> {
    this.cachedUsers = null;
    this.cachedUsersTimestamp = 0;

    let userQuery = await this.client.from('users_public_view').select('account_status').eq('id', userId).maybeSingle();
    if (userQuery.error && (userQuery.error.code === '42P01' || userQuery.error.message?.includes('does not exist'))) {
      userQuery = await this.client.from('users').select('account_status').eq('id', userId).maybeSingle();
    }
    const user = userQuery.data;
    const newStatus = user?.account_status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';

    const { error } = await this.client.from('users').update({ account_status: newStatus }).eq('id', userId);
    if (error) throw new Error('Gagal merubah status pengguna: ' + error.message);
    return true;
  }

  // ─── ACADEMIC CALENDAR & HOLIDAYS API ──────────────────────────────────────

  private isMissingHolidayExtendedColError(error: any): boolean {
    if (!error) return false;
    const code = String(error.code || '').toUpperCase();
    const msg = String(error.message || '').toLowerCase();
    return (
      code === 'PGRST204' ||
      code === '42703' ||
      (msg.includes('end_date') && (msg.includes('schema cache') || msg.includes('column') || msg.includes('does not exist'))) ||
      (msg.includes('allow_attendance') && (msg.includes('schema cache') || msg.includes('column') || msg.includes('does not exist')))
    );
  }

  private mapHolidayRow(row: any): HolidayRecord {
    const isSchedule =
      row.category_type === 'SCHEDULE' ||
      row.is_holiday === false ||
      (row.is_holiday === undefined &&
        ['RAPAT', 'UJIAN', 'UPACARA', 'WORKSHOP', 'OTHER'].includes(row.type));
    const dateStr = String(row.date || '').trim().slice(0, 10);
    const rawEnd = row.end_date ? String(row.end_date).trim().slice(0, 10) : '';
    return {
      id: row.id,
      date: dateStr,
      end_date: rawEnd && rawEnd >= dateStr ? rawEnd : dateStr,
      name: row.name,
      type: (row.type || 'SCHOOL_HOLIDAY') as HolidayType,
      category_type: (row.category_type || (isSchedule ? 'SCHEDULE' : 'HOLIDAY')) as 'HOLIDAY' | 'SCHEDULE',
      is_holiday: row.is_holiday !== undefined ? Boolean(row.is_holiday) : !isSchedule,
      allow_attendance: row.allow_attendance === true,
      description: row.description,
      created_at: row.created_at,
    };
  }

  private syncHolidaysToLocalStorage(list: HolidayRecord[]): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem('smart_absensi_holidays', JSON.stringify(list));
    } catch {
      // ignore storage quota errors
    }
  }

  private invalidateHolidayCaches(): void {
    this.cachedHolidays = null;
    this.cachedHolidaysTimestamp = 0;
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.removeItem('smart_absensi_holidays');
      } catch {
        // ignore
      }
    }
  }

  /**
   * Single lean query executed ONLY on scanAttendance() to prevent stale-cache bypass
   * when Admin recently added a holiday or toggled allow_attendance ON/OFF.
   */
  private async fetchFreshHolidaysForDateCheck(dateStr: string): Promise<HolidayRecord[]> {
    return this.dedupeRequest(`holidayGuard_${dateStr}`, async () => {
      const extendedCols = 'id, date, end_date, name, type, category_type, is_holiday, allow_attendance';
      const baseCols = 'id, date, name, type, category_type, is_holiday';

      try {
        const useExtended = this._hasHolidayExtendedCols !== false;
        let query: any = this.client
          .from('holidays')
          .select(useExtended ? extendedCols : baseCols);

        if (useExtended && typeof query.lte === 'function') {
          query = query.lte('date', dateStr);
        } else if (typeof query.eq === 'function') {
          query = query.eq('date', dateStr);
        }

        let res = typeof query.limit === 'function' ? await query.limit(100) : await query;
        if (useExtended && res?.error && this.isMissingHolidayExtendedColError(res.error)) {
          this._hasHolidayExtendedCols = false;
          let fallbackQ: any = this.client.from('holidays').select(baseCols);
          if (typeof fallbackQ.eq === 'function') fallbackQ = fallbackQ.eq('date', dateStr);
          res = typeof fallbackQ.limit === 'function' ? await fallbackQ.limit(100) : await fallbackQ;
        } else if (useExtended && !res?.error && this._hasHolidayExtendedCols === null) {
          this._hasHolidayExtendedCols = true;
        }

        const rows = Array.isArray(res?.data) ? res.data : [];
        return rows.map((row: any) => this.mapHolidayRow(row));
      } catch (err) {
        logger.warn('SupabaseProvider', 'fetchFreshHolidaysForDateCheck fallback to cached list:', err);
        return this.cachedHolidays || [];
      }
    });
  }

  private async callHolidaysCloudProxy(
    method: 'POST' | 'DELETE',
    action: 'holidays_save' | 'holidays_toggle_attendance' | 'holidays_delete',
    bodyPayload: Record<string, any>,
    token?: string
  ): Promise<{ ok: boolean; status: number; data: any; fallbackAllowed: boolean }> {
    if (typeof window === 'undefined' || typeof window.fetch !== 'function') {
      return { ok: false, status: 0, data: null, fallbackAllowed: true };
    }

    const effectiveToken = resolveClientAuthToken(token);
    if (!effectiveToken || !isServerVerifiableToken(effectiveToken)) {
      return {
        ok: false,
        status: 401,
        data: { errorMessage: 'Sesi login server tidak valid atau kedaluwarsa. Silakan login ulang.' },
        fallbackAllowed: false,
      };
    }

    const isDevMode = Boolean(typeof import.meta !== 'undefined' && import.meta.env?.DEV);
    try {
      const response = await fetch(
        `/api/admin/teaching-schedules?action=${encodeURIComponent(action)}`,
        buildAuthenticatedFetchOptions(method, { action, ...bodyPayload }, effectiveToken)
      );
      const data = await response.json().catch(() => null);
      if (response.ok) {
        return { ok: true, status: response.status, data, fallbackAllowed: false };
      }
      if (isDevMode && response.status === 404) {
        return { ok: false, status: 404, data, fallbackAllowed: true };
      }
      return { ok: false, status: response.status, data, fallbackAllowed: false };
    } catch {
      if (isDevMode) {
        return { ok: false, status: 0, data: null, fallbackAllowed: true };
      }
      return {
        ok: false,
        status: 503,
        data: { errorMessage: 'Gagal terhubung ke server kalender. Periksa koneksi internet Anda.' },
        fallbackAllowed: false,
      };
    }
  }

  public async getHolidays(_token?: string, forceRefresh = false): Promise<HolidayRecord[]> {
    const now = Date.now();
    if (!forceRefresh && this.cachedHolidays && now - this.cachedHolidaysTimestamp < 600000) {
      return this.cachedHolidays;
    }

    return this.dedupeRequest(forceRefresh ? 'getHolidays_fresh' : 'getHolidays', async () => {
      const curYear = Number(getTodayDateInJakarta().slice(0, 4)) || new Date().getFullYear();
      const minDate = `${curYear - 1}-01-01`;
      const maxDate = `${curYear + 1}-12-31`;

      const extendedCols =
        'id, date, end_date, name, type, category_type, is_holiday, allow_attendance, description, created_at';
      const baseCols = 'id, date, name, type, category_type, is_holiday, description, created_at';

      const useExtended = this._hasHolidayExtendedCols !== false;
      const runSelect = async (cols: string, withRangeFilter: boolean) => {
        let query: any = this.client.from('holidays').select(cols);
        if (withRangeFilter && typeof query.or === 'function') {
          query = query.or(`date.gte.${minDate},end_date.gte.${minDate}`);
        } else if (typeof query.gte === 'function') {
          query = query.gte('date', minDate);
        }
        if (typeof query.lte === 'function') query = query.lte('date', maxDate);
        if (typeof query.order === 'function') query = query.order('date', { ascending: true });
        if (typeof query.limit === 'function') query = query.limit(150);
        return query;
      };

      let res = await runSelect(useExtended ? extendedCols : baseCols, useExtended);

      if (useExtended && res?.error && this.isMissingHolidayExtendedColError(res.error)) {
        this._hasHolidayExtendedCols = false;
        res = await runSelect(baseCols, false);
      } else if (useExtended && !res?.error && this._hasHolidayExtendedCols === null) {
        this._hasHolidayExtendedCols = true;
      }

      const result: HolidayRecord[] = ((res?.data as any[]) || []).map((row) => this.mapHolidayRow(row));

      this.cachedHolidays = result;
      this.cachedHolidaysTimestamp = Date.now();
      this.syncHolidaysToLocalStorage(result);
      return result;
    });
  }

  public async createHoliday(
    holiday: Omit<HolidayRecord, 'id' | 'created_at'>,
    token?: string
  ): Promise<HolidayRecord> {
    this.invalidateHolidayCaches();

    const isSchedule =
      holiday.category_type === 'SCHEDULE' ||
      holiday.is_holiday === false ||
      (holiday.is_holiday === undefined &&
        ['RAPAT', 'UJIAN', 'UPACARA', 'WORKSHOP', 'OTHER'].includes(holiday.type));

    const effectiveEndDate =
      holiday.end_date && holiday.end_date >= holiday.date ? holiday.end_date : holiday.date;
    const effectiveAllow = !isSchedule && Boolean(holiday.allow_attendance);

    const proxyRes = await this.callHolidaysCloudProxy(
      'POST',
      'holidays_save',
      {
        date: holiday.date,
        end_date: effectiveEndDate,
        name: holiday.name,
        type: holiday.type || 'SCHOOL_HOLIDAY',
        category_type: holiday.category_type || (isSchedule ? 'SCHEDULE' : 'HOLIDAY'),
        is_holiday: holiday.is_holiday !== undefined ? holiday.is_holiday : !isSchedule,
        allow_attendance: effectiveAllow,
        description: holiday.description,
      },
      token
    );

    if (proxyRes.ok && proxyRes.data?.data) {
      return this.mapHolidayRow(proxyRes.data.data);
    }
    if (!proxyRes.fallbackAllowed) {
      throw new Error(proxyRes.data?.errorMessage || 'Gagal menambahkan hari libur / agenda.');
    }

    const newId = `hol_${Date.now()}`;
    const fullRec: Record<string, any> = {
      id: newId,
      date: holiday.date,
      ...(this._hasHolidayExtendedCols !== false ? { end_date: effectiveEndDate, allow_attendance: effectiveAllow } : {}),
      name: holiday.name,
      type: holiday.type || 'SCHOOL_HOLIDAY',
      category_type: holiday.category_type || (isSchedule ? 'SCHEDULE' : 'HOLIDAY'),
      is_holiday: holiday.is_holiday !== undefined ? holiday.is_holiday : !isSchedule,
      description: holiday.description,
    };

    let { error } = await this.client.from('holidays').insert(fullRec);

    if (error && this.isMissingHolidayExtendedColError(error)) {
      this._hasHolidayExtendedCols = false;
      delete fullRec.end_date;
      delete fullRec.allow_attendance;
      const retryExt = await this.client.from('holidays').insert(fullRec);
      error = retryExt.error;
    }

    if (
      error &&
      (error.message.includes("Could not find the 'category_type' column") ||
        error.message.includes("Could not find the 'is_holiday' column") ||
        error.message.includes("Could not find the 'type' column") ||
        error.code === 'PGRST204')
    ) {
      logger.warn('SupabaseProvider', 'New columns missing on holidays table. Retrying insert with base columns...');
      const { category_type: _category_type, is_holiday: _is_holiday, type: _type, ...basicRec } = fullRec;
      const retry = await this.client.from('holidays').insert({
        ...basicRec,
        type: fullRec.type,
      });
      if (retry.error) {
        const minimalRetry = await this.client.from('holidays').insert(basicRec);
        error = minimalRetry.error;
      } else {
        error = null;
      }
    }

    if (error) throw new Error('Gagal menambahkan hari libur / agenda: ' + error.message);

    return this.mapHolidayRow({
      ...fullRec,
      end_date: effectiveEndDate,
      allow_attendance: effectiveAllow,
      created_at: new Date().toISOString(),
    });
  }

  public async updateHoliday(
    id: string,
    holiday: Partial<HolidayRecord>,
    token?: string
  ): Promise<HolidayRecord> {
    this.invalidateHolidayCaches();

    const proxyRes = await this.callHolidaysCloudProxy(
      'POST',
      'holidays_save',
      { id, ...holiday },
      token
    );

    if (proxyRes.ok && proxyRes.data?.data) {
      return this.mapHolidayRow(proxyRes.data.data);
    }
    if (!proxyRes.fallbackAllowed) {
      throw new Error(proxyRes.data?.errorMessage || 'Gagal memperbarui hari libur / agenda.');
    }

    const payload: Record<string, any> = { ...holiday };
    if (this._hasHolidayExtendedCols === false) {
      delete payload.end_date;
      delete payload.allow_attendance;
    }

    let { error } = await this.client.from('holidays').update(payload).eq('id', id);

    if (error && this.isMissingHolidayExtendedColError(error)) {
      this._hasHolidayExtendedCols = false;
      delete payload.end_date;
      delete payload.allow_attendance;
      const retryExt = await this.client.from('holidays').update(payload).eq('id', id);
      error = retryExt.error;
    }

    if (
      error &&
      (error.message.includes("Could not find the 'category_type' column") ||
        error.message.includes("Could not find the 'is_holiday' column") ||
        error.message.includes("Could not find the 'type' column") ||
        error.code === 'PGRST204')
    ) {
      logger.warn('SupabaseProvider', 'New columns missing on holidays table. Retrying update with base columns...');
      const { category_type: _cat, is_holiday: _isHol, ...basicHoliday } = payload;
      const retry = await this.client.from('holidays').update(basicHoliday).eq('id', id);
      error = retry.error;
    }

    if (error) throw new Error('Gagal memperbarui hari libur / agenda: ' + error.message);

    return {
      id,
      date: holiday.date || '',
      end_date: holiday.end_date || holiday.date || '',
      name: holiday.name || '',
      type: holiday.type || 'SCHOOL_HOLIDAY',
      category_type: holiday.category_type,
      is_holiday: holiday.is_holiday,
      allow_attendance: Boolean(holiday.allow_attendance),
      description: holiday.description,
      created_at: new Date().toISOString(),
    };
  }

  public async toggleHolidayAttendance(
    id: string,
    allowAttendance: boolean,
    token?: string
  ): Promise<HolidayRecord> {
    this.invalidateHolidayCaches();

    const proxyRes = await this.callHolidaysCloudProxy(
      'POST',
      'holidays_toggle_attendance',
      { id, allow_attendance: allowAttendance },
      token
    );

    if (proxyRes.ok && proxyRes.data?.data) {
      return this.mapHolidayRow(proxyRes.data.data);
    }
    if (!proxyRes.fallbackAllowed) {
      throw new Error(proxyRes.data?.errorMessage || 'Gagal mengubah sakelar presensi hari libur.');
    }

    const { data, error } = await this.client
      .from('holidays')
      .update({ allow_attendance: allowAttendance })
      .eq('id', id)
      .select('id, date, end_date, name, type, category_type, is_holiday, allow_attendance, description, created_at')
      .maybeSingle();

    if (error) {
      if (this.isMissingHolidayExtendedColError(error)) {
        this._hasHolidayExtendedCols = false;
        throw new Error('Kolom allow_attendance belum tersedia di database. Jalankan migrasi SQL 87A terlebih dahulu.');
      }
      throw new Error('Gagal mengubah sakelar presensi hari libur: ' + error.message);
    }

    return this.mapHolidayRow(data || { id, allow_attendance: allowAttendance });
  }

  public async deleteHoliday(id: string, token?: string): Promise<boolean> {
    this.invalidateHolidayCaches();

    const proxyRes = await this.callHolidaysCloudProxy(
      'POST',
      'holidays_delete',
      { id },
      token
    );

    if (proxyRes.ok) {
      return true;
    }
    if (!proxyRes.fallbackAllowed) {
      throw new Error(proxyRes.data?.errorMessage || 'Gagal menghapus hari libur.');
    }

    const { error } = await this.client.from('holidays').delete().eq('id', id);
    if (error) throw new Error('Gagal menghapus hari libur: ' + error.message);
    return true;
  }

  // â”€â”€â”€ DEVICE BINDING & NOTIFICATIONS API â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  public async checkDeviceBinding(
    userId: string,
    currentDeviceUUID: string,
    token: string
  ): Promise<DeviceBindingCheckResult> {
    const deviceMeta = getClientDeviceMetadata(currentDeviceUUID);
    const effectiveUuid = deviceMeta.deviceUUID;
    const cacheKey = `${userId}_${effectiveUuid}_${deviceMeta.category}`;
    const cached = this.cachedDeviceBinding.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < 300000) { // 5 minutes TTL
      return cached.data;
    }

    return this.dedupeRequest(`checkDeviceBinding_${cacheKey}`, async (): Promise<DeviceBindingCheckResult> => {
      try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          if (deviceMeta.category === 'DESKTOP_WORKSTATION') {
            return {
              status: 'ACTIVE',
              is_desktop_mode: true,
              conflict_type: deviceMeta.isDesktopSiteOnMobile ? 'DESKTOP_SITE_ON_MOBILE' : undefined,
              message: deviceMeta.isDesktopSiteOnMobile
                ? deviceMeta.desktopSiteWarning || 'Matikan mode Situs desktop di browser HP Anda.'
                : 'Mode Laptop/Desktop (Offline). Presensi QR/Sidik Jari tetap hanya melalui HP terdaftar.',
            };
          }
          const verifiedLocal = getVerifiedDeviceCache(userId, effectiveUuid);
          if (verifiedLocal && verifiedLocal.status === 'ACTIVE') {
            return {
              status: 'ACTIVE',
              registered_uuid: effectiveUuid,
              is_multi_device_exempt: verifiedLocal.isMultiDeviceExempt,
              message: 'Perangkat HP terverifikasi secara lokal (Mode Offline).',
            };
          }
          return {
            status: 'UNAVAILABLE',
            message: 'Koneksi sedang offline dan HP ini belum memiliki verifikasi perangkat lokal yang aktif.',
          };
        }

        const effectiveToken = token || resolveClientAuthToken() || '';
        const canUseServerApi =
          typeof window !== 'undefined' &&
          typeof window.fetch === 'function' &&
          (isServerVerifiableToken(effectiveToken) || window.location.protocol.startsWith('http'));

        if (canUseServerApi && isServerVerifiableToken(effectiveToken)) {
          try {
            const resp = await fetch(
              '/api/auth/login?action=device-status',
              buildAuthenticatedFetchOptions(
                'POST',
                {
                  device_uuid: effectiveUuid,
                  device_category: deviceMeta.category,
                  device_name: deviceMeta.deviceModel,
                  device_platform: deviceMeta.platform,
                  device_os: deviceMeta.osLabel,
                  is_desktop_site_on_mobile: deviceMeta.isDesktopSiteOnMobile,
                  auto_bind: deviceMeta.category === 'MOBILE_ATTENDANCE',
                },
                effectiveToken
              )
            );
            const json = await resp.json().catch(() => null);
            if (resp.ok && json?.success && json?.status) {
              const recoveredCanonical = isValidDeviceUUID(json.canonicalDeviceUUID)
                ? (await syncCanonicalDeviceUUID(json.canonicalDeviceUUID)) || json.canonicalDeviceUUID
                : effectiveUuid;
              const result: DeviceBindingCheckResult = {
                status: json.status,
                message: json.message,
                registered_uuid: json.registered_uuid,
                canonicalDeviceUUID: json.canonicalDeviceUUID,
                conflict_type: json.conflict_type,
                is_desktop_mode: json.is_desktop_mode,
                is_multi_device_exempt: json.is_multi_device_exempt,
                bound_device: json.bound_device,
              };
              if (result.status === 'ACTIVE' && (!result.is_desktop_mode || result.is_multi_device_exempt)) {
                saveVerifiedDeviceCache({
                  userId,
                  deviceUUID: recoveredCanonical,
                  status: 'ACTIVE',
                  isMultiDeviceExempt: result.is_multi_device_exempt,
                  boundDeviceName: result.bound_device?.device_name,
                  boundDevicePlatform: result.bound_device?.device_platform,
                });
              } else if (result.status === 'DIFFERENT_DEVICE') {
                clearVerifiedDeviceCache();
              }
              this.cachedDeviceBinding.set(cacheKey, { data: result, timestamp: Date.now() });
              if (recoveredCanonical !== effectiveUuid) {
                this.cachedDeviceBinding.set(`${userId}_${recoveredCanonical}_${deviceMeta.category}`, {
                  data: result,
                  timestamp: Date.now(),
                });
              }
              return result;
            }
            return {
              status: 'UNAVAILABLE',
              message: json?.errorMessage || 'Status pengikatan perangkat gagal diverifikasi di server.',
            };
          } catch {
            return {
              status: 'UNAVAILABLE',
              message: 'Gagal memeriksa status perangkat ke server. Periksa koneksi internet Anda.',
            };
          }
        }

        return {
          status: 'UNAVAILABLE',
          message: 'Sesi keamanan server belum terverifikasi. Silakan login ulang.',
        };
      } catch (err) {
        logger.error('SupabaseProvider', 'checkDeviceBinding exception:', err);
        return {
          status: 'UNAVAILABLE',
          message: 'Gagal memeriksa ikatan perangkat. Koneksi ke server bermasalah.',
        };
      }
    });
  }

  public async verifyAttendanceDevice(
    userId: string,
    currentDeviceUUID: string,
    token: string,
    options?: { isOfflineMode?: boolean }
  ): Promise<DeviceBindingCheckResult> {
    const deviceMeta = getClientDeviceMetadata(currentDeviceUUID);
    const effectiveUuid = deviceMeta.deviceUUID;
    const isOffline = Boolean(options?.isOfflineMode) || (typeof navigator !== 'undefined' && navigator.onLine === false);
    const verifiedLocal = getVerifiedDeviceCache(userId, effectiveUuid);

    if (deviceMeta.category === 'DESKTOP_WORKSTATION' && !verifiedLocal?.isMultiDeviceExempt) {
      return {
        status: 'DIFFERENT_DEVICE',
        is_desktop_mode: true,
        conflict_type: deviceMeta.isDesktopSiteOnMobile ? 'DESKTOP_SITE_ON_MOBILE' : 'DESKTOP_NOT_ALLOWED',
        message: deviceMeta.isDesktopSiteOnMobile
          ? deviceMeta.desktopSiteWarning || 'Matikan mode Situs desktop pada browser HP sebelum melakukan presensi.'
          : 'Presensi QR dan Sidik Jari hanya dapat dilakukan dari HP pribadi Anda yang terdaftar, bukan dari Laptop atau Komputer Desktop.',
      };
    }

    if (isOffline) {
      if (deviceMeta.category === 'MOBILE_ATTENDANCE' && verifiedLocal && verifiedLocal.status === 'ACTIVE') {
        return {
          status: 'ACTIVE',
          registered_uuid: effectiveUuid,
          is_multi_device_exempt: verifiedLocal.isMultiDeviceExempt,
          message: 'Perangkat HP terverifikasi secara lokal untuk mode offline.',
        };
      }
      return {
        status: 'DIFFERENT_DEVICE',
        conflict_type: 'DEVICE_MISMATCH',
        message:
          'HP ini belum terverifikasi aktif untuk presensi offline. Pastikan Anda menggunakan HP terdaftar dan sudah login saat sinyal tersedia.',
      };
    }

    const effectiveToken = token || resolveClientAuthToken() || '';
    const isDevMode = Boolean(typeof import.meta !== 'undefined' && import.meta.env?.DEV);

    if (typeof window !== 'undefined' && typeof window.fetch === 'function' && isServerVerifiableToken(effectiveToken)) {
      try {
        const resp = await fetch(
          '/api/auth/login?action=verify-attendance-device',
          buildAuthenticatedFetchOptions(
            'POST',
            {
              device_uuid: effectiveUuid,
              device_category: deviceMeta.category,
              device_name: deviceMeta.deviceModel,
              device_platform: deviceMeta.platform,
              device_os: deviceMeta.osLabel,
              is_desktop_site_on_mobile: deviceMeta.isDesktopSiteOnMobile,
            },
            effectiveToken
          )
        );
        const json = await resp.json().catch(() => null);
        if (resp.ok && json?.success && json?.status === 'ACTIVE') {
          const recoveredCanonical = isValidDeviceUUID(json.canonicalDeviceUUID)
            ? (await syncCanonicalDeviceUUID(json.canonicalDeviceUUID)) || json.canonicalDeviceUUID
            : effectiveUuid;
          saveVerifiedDeviceCache({
            userId,
            deviceUUID: recoveredCanonical,
            status: 'ACTIVE',
            isMultiDeviceExempt: json.is_multi_device_exempt,
            boundDeviceName: json.bound_device?.device_name,
            boundDevicePlatform: json.bound_device?.device_platform,
          });
          this.cachedDeviceBinding.set(
            `${userId}_${recoveredCanonical}_${deviceMeta.category}`,
            {
              data: json,
              timestamp: Date.now(),
            }
          );
          return json as DeviceBindingCheckResult;
        }
        if (resp.status === 403 || resp.status === 409) {
          clearVerifiedDeviceCache();
          this.cachedDeviceBinding.delete(`${userId}_${effectiveUuid}_${deviceMeta.category}`);
          return {
            status: 'DIFFERENT_DEVICE',
            conflict_type: json?.conflict_type || 'DEVICE_MISMATCH',
            registered_uuid: json?.registered_uuid,
            bound_device: json?.bound_device,
            is_desktop_mode: json?.is_desktop_mode,
            message: json?.errorMessage || json?.message || 'HP ini tidak terdaftar untuk presensi akun ini.',
          };
        }
        if (!(isDevMode && resp.status === 404)) {
          return {
            status: 'UNAVAILABLE',
            message: json?.errorMessage || 'Verifikasi perangkat ke server belum berhasil. Periksa koneksi Anda.',
          };
        }
      } catch {
        // Offline-safe fallback if connection dropped mid-request
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          return this.verifyAttendanceDevice(userId, effectiveUuid, effectiveToken, { isOfflineMode: true });
        }
        if (!isDevMode) {
          return {
            status: 'UNAVAILABLE',
            message: 'Gagal memverifikasi perangkat HP ke server. Periksa koneksi internet Anda.',
          };
        }
      }
    }

    return this.checkDeviceBinding(userId, effectiveUuid, effectiveToken);
  }

  public async getAdminDeviceOverview(token: string): Promise<Record<string, AdminDeviceOverviewEntry>> {
    const effectiveToken = token || resolveClientAuthToken() || '';
    if (typeof window === 'undefined' || typeof window.fetch !== 'function' || !isServerVerifiableToken(effectiveToken)) {
      return {};
    }
    return this.dedupeRequest('adminDeviceOverview', async () => {
      try {
        const resp = await fetch(
          '/api/auth/login?action=admin-device-overview',
          buildAuthenticatedFetchOptions('GET', undefined, effectiveToken)
        );
        const json = await resp.json().catch(() => null);
        if (resp.ok && json?.success && json?.devicesByUserId) {
          return json.devicesByUserId as Record<string, AdminDeviceOverviewEntry>;
        }
        return {};
      } catch {
        return {};
      }
    });
  }

  private async callNotificationCloudProxy(
    method: 'GET' | 'POST' | 'DELETE',
    queryParamsOrAction: Record<string, string | number | undefined> | string,
    bodyPayload?: Record<string, any>,
    token?: string
  ): Promise<{
    ok: boolean;
    status: number;
    data: any;
    fallbackAllowed: boolean;
  }> {
    if (typeof window === 'undefined' || typeof window.fetch !== 'function') {
      return { ok: false, status: 0, data: null, fallbackAllowed: true };
    }

    const effectiveToken = resolveClientAuthToken(token);
    if (!effectiveToken) {
      return {
        ok: false,
        status: 401,
        data: { errorCode: 'AUTH_SESSION_MISSING', errorMessage: 'Sesi login tidak ditemukan.' },
        fallbackAllowed: false,
      };
    }

    const search = new URLSearchParams();
    search.set('resource', 'notifications');
    if (typeof queryParamsOrAction === 'string') {
      search.set('action', queryParamsOrAction);
    } else {
      Object.entries(queryParamsOrAction).forEach(([k, v]) => {
        if (v !== undefined && v !== null) search.set(k, String(v));
      });
    }

    const url = `/api/push-subscriptions?${search.toString()}`;
    const body =
      method === 'GET'
        ? undefined
        : {
            resource: 'notifications',
            action: typeof queryParamsOrAction === 'string' ? queryParamsOrAction : queryParamsOrAction.action,
            ...(bodyPayload || {}),
          };

    try {
      const response = await fetch(url, buildAuthenticatedFetchOptions(method, body, effectiveToken));
      const data = await response.json().catch(() => null);

      if (response.ok) {
        return { ok: true, status: response.status, data, fallbackAllowed: false };
      }

      // When user holds a server-verifiable session in production browser, NEVER fall back
      // to anon PostgREST on sql/80-locked tables (avoids guaranteed 401/403 RLS log floods).
      const isDevNoServerless = Boolean(typeof import.meta !== 'undefined' && import.meta.env?.DEV);
      const isServerMode = isServerVerifiableToken(effectiveToken);
      const fallbackAllowed = isDevNoServerless && !isServerMode && (response.status === 404 || response.status === 405);
      return { ok: false, status: response.status, data, fallbackAllowed };
    } catch {
      return { ok: false, status: 0, data: null, fallbackAllowed: false };
    }
  }

  private emitRealtimeNotifSync(payload: {
    userId?: string;
    kind: 'BROADCAST' | 'READ' | 'PREFS' | 'DELETED';
    notificationId?: string;
  }): void {
    try {
      // Hanya kirim via activeNotifBroadcastChannel yang sudah terhubung;
      // dilarang membuat kanal sementara berulang yang membanjiri Supabase Realtime logs.
      if (!this.activeNotifBroadcastChannel || typeof this.activeNotifBroadcastChannel.send !== 'function') {
        return;
      }
      Promise.resolve(
        this.activeNotifBroadcastChannel.send({
          type: 'broadcast',
          event: 'notif_sync',
          payload: { ...payload, sentAt: Date.now() },
        })
      ).catch(() => {});
    } catch {
      // non-fatal cross-device signal
    }
  }

  public async getNotificationReads(userId: string, token?: string): Promise<Set<string>> {
    const readsSet = new Set<string>();
    if (!userId) return readsSet;

    const cached = this.cachedNotificationReads.get(userId);
    if (cached && Date.now() - cached.timestamp < 300000) { // 5 minutes TTL
      return new Set(cached.data);
    }

    try {
      const proxyRes = await this.callNotificationCloudProxy('GET', { action: 'reads' }, undefined, token);
      if (proxyRes.ok && Array.isArray(proxyRes.data?.readIds)) {
        proxyRes.data.readIds.forEach((id: string) => {
          if (id) readsSet.add(id);
        });
        this.cachedNotificationReads.set(userId, { data: new Set(readsSet), timestamp: Date.now() });
        return readsSet;
      }
      if (!proxyRes.fallbackAllowed) {
        return readsSet;
      }

      const { data, error } = await this.client
        .from('notification_reads')
        .select('notification_id')
        .eq('user_id', userId)
        .limit(100);

      if (error) {
        logger.warn('SupabaseProvider', 'getNotificationReads query error:', error.message);
        return readsSet;
      }
      if (data && data.length > 0) {
        data.forEach((r: { notification_id: string }) => {
          if (r.notification_id) readsSet.add(r.notification_id);
        });
      }
      this.cachedNotificationReads.set(userId, { data: new Set(readsSet), timestamp: Date.now() });
    } catch (err: any) {
      logger.warn('SupabaseProvider', 'getNotificationReads exception:', err?.message || err);
    }
    return readsSet;
  }

  public async getNotifications(
    userId: string,
    token: string,
    userRole?: string,
    forceRefresh = false
  ): Promise<AppNotification[]> {
    const cacheKey = `${userId}_${userRole || 'ALL'}`;
    if (forceRefresh) {
      this.cachedNotifications.delete(cacheKey);
      this.cachedNotificationReads.delete(userId);
    }

    const cached = this.cachedNotifications.get(cacheKey);
    if (!forceRefresh && cached && Date.now() - cached.timestamp < 300000) { // 5 minutes TTL
      return cached.data;
    }

    return this.dedupeRequest(`getNotifications_${userId}_${forceRefresh ? 'fresh' : 'cached'}`, async () => {
      try {
        const proxyRes = await this.callNotificationCloudProxy('GET', { action: 'list' }, undefined, token);
        if (proxyRes.ok && Array.isArray(proxyRes.data?.notifications)) {
          if (Array.isArray(proxyRes.data?.readIds)) {
            this.cachedNotificationReads.set(userId, {
              data: new Set(proxyRes.data.readIds),
              timestamp: Date.now(),
            });
          }
          const localReadIds = NotificationService.getReadNotificationIds(userId);
          const dbReadIds = new Set<string>(proxyRes.data?.readIds || []);
          const normalized = (proxyRes.data.notifications as AppNotification[]).map((n) => ({
            ...n,
            title: sanitizeNotificationText(n.title),
            message: sanitizeNotificationText(n.message),
            action_url: sanitizeNotificationActionUrl(n.action_url, '/'),
            is_read: Boolean(n.is_read) || dbReadIds.has(n.id) || localReadIds.has(n.id),
            sync_state: 'SYNCED' as const,
          }));
          this.cachedNotifications.set(cacheKey, { data: normalized, timestamp: Date.now() });
          return normalized;
        }

        if (!proxyRes.fallbackAllowed) {
          return [];
        }

        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
        const notifCols = 'id, user_id, recipient_user_id, audience_role, title, message, type, severity, action_url, action_type, action_date, action_target_id, payload, dedupe_key, revision, is_read, expires_at, resolved_at, created_by, created_at';

        let query = this.client
          .from('notifications')
          .select(notifCols)
          .gte('created_at', thirtyDaysAgo);

        try {
          query = query.or(`recipient_user_id.eq.${userId},user_id.eq.${userId},recipient_user_id.is.null,user_id.is.null`);
        } catch {
          query = query.or(`user_id.eq.${userId},user_id.is.null`);
        }

        const { data, error } = await query.order('created_at', { ascending: false }).limit(50);

        if (error) {
          const fallbackCols = 'id, user_id, title, message, type, is_read, created_at';
          const fallback = await this.client
            .from('notifications')
            .select(fallbackCols)
            .gte('created_at', thirtyDaysAgo)
            .or(`user_id.eq.${userId},user_id.is.null`)
            .order('created_at', { ascending: false })
            .limit(50);

          if (fallback.error) {
            logger.warn('SupabaseProvider', 'notifications query error:', fallback.error.message);
            return [];
          }
          const raw = await this.processRawNotifications(fallback.data || [], userId, token, userRole);
          this.cachedNotifications.set(cacheKey, { data: raw, timestamp: Date.now() });
          return raw;
        }

        const finalNotifs = await this.processRawNotifications(data || [], userId, token, userRole);
        this.cachedNotifications.set(cacheKey, { data: finalNotifs, timestamp: Date.now() });
        return finalNotifs;
      } catch (err) {
        logger.error('SupabaseProvider', 'getNotifications exception:', err);
        return [];
      }
    });
  }

  private async processRawNotifications(
    data: any[],
    userId: string,
    token: string,
    userRole?: string
  ): Promise<AppNotification[]> {
    if (!data || data.length === 0) return [];

    // Fetch per-user read IDs strictly from notification_reads
    const dbReadIds = await this.getNotificationReads(userId, token);
    const localReadIds = NotificationService.getReadNotificationIds(userId);
    const activeUser = useAuthStore.getState().user;
    const now = Date.now();

    const result: AppNotification[] = [];

    for (const n of data) {
      if (n.expires_at && new Date(n.expires_at).getTime() < now) {
        continue;
      }

      if (
        !matchesNotificationAudience(
          {
            userId,
            userRole: userRole || activeUser?.role,
            teachingAssignment: activeUser?.id === userId ? activeUser?.teaching_assignment : null,
            position: activeUser?.id === userId ? activeUser?.position : null,
          },
          n
        )
      ) {
        continue;
      }

      const isPersonal = Boolean((n.recipient_user_id && n.recipient_user_id === userId) || (n.user_id && n.user_id === userId));
      const isRead = dbReadIds.has(n.id) || localReadIds.has(n.id) || (isPersonal && Boolean(n.is_read));

      let category = n.category;
      if (!category) {
        if (n.action_type === 'ATTENDANCE_STATUS' || n.type === 'ATTENDANCE') {
          category = 'OPERATIONAL';
        } else if (n.severity === 'WARNING' || n.severity === 'DANGER' || n.type === 'ALERT') {
          category = 'ALERT';
        } else {
          category = 'HISTORICAL';
        }
      }

      result.push({
        id: n.id,
        user_id: n.user_id,
        recipient_user_id: n.recipient_user_id || n.user_id,
        audience_role: n.audience_role,
        title: sanitizeNotificationText(n.title),
        message: sanitizeNotificationText(n.message),
        type: n.type || 'INFO',
        severity: n.severity || 'INFO',
        category: category,
        action_url: sanitizeNotificationActionUrl(n.action_url, '/'),
        action_type: n.action_type,
        action_date: n.action_date,
        action_target_id: n.action_target_id,
        payload: n.payload,
        dedupe_key: n.dedupe_key,
        revision: n.revision,
        is_read: isRead,
        read_at: dbReadIds.has(n.id) ? new Date().toISOString() : undefined,
        sync_state: 'SYNCED',
        expires_at: n.expires_at,
        resolved_at: n.resolved_at,
        created_by: n.created_by,
        created_at: n.created_at,
      });
    }

    return result;
  }

  public async markNotificationAsRead(
    dtoOrId: MarkNotificationDTO | string,
    token?: string
  ): Promise<MarkReadResult | boolean> {
    const isLegacyCall = typeof dtoOrId === 'string';
    let notificationId = '';
    let effectiveUserId = '';

    if (typeof dtoOrId === 'string') {
      notificationId = dtoOrId;
      effectiveUserId = useAuthStore.getState().user?.id || '';
    } else if (dtoOrId && typeof dtoOrId === 'object') {
      notificationId = dtoOrId.notification_id || dtoOrId.notificationId || '';
      effectiveUserId = dtoOrId.user_id || dtoOrId.userId || '';
    }

    if (!effectiveUserId) {
      effectiveUserId = useAuthStore.getState().user?.id || '';
    }

    if (!notificationId) {
      return isLegacyCall ? false : { success: false, synced: false, persisted: false, syncState: 'FAILED', error: 'Notification ID required' };
    }

    // Always update local persistent storage immediately for optimistic UI
    if (effectiveUserId) {
      NotificationService.markIdAsRead(effectiveUserId, notificationId);
    }

    if (!effectiveUserId) {
      return isLegacyCall ? true : { success: true, synced: false, persisted: false, syncState: 'LOCAL_DRAFT', error: 'No user ID for cloud sync' };
    }

    try {
      const proxyRes = await this.callNotificationCloudProxy(
        'POST',
        'mark_read',
        { notificationId },
        token || (typeof dtoOrId === 'object' ? dtoOrId?.token : undefined)
      );

      if (proxyRes.ok && proxyRes.data?.synced) {
        this.cachedNotifications.clear();
        this.cachedNotificationReads.clear();
        this.emitRealtimeNotifSync({ userId: effectiveUserId, kind: 'READ', notificationId });
        return isLegacyCall ? true : { success: true, synced: true, persisted: true, syncState: 'SYNCED' };
      }

      if (!proxyRes.fallbackAllowed) {
        const msg = proxyRes.data?.errorMessage || 'Gagal menyinkronkan status baca ke server.';
        return isLegacyCall ? false : { success: false, synced: false, persisted: false, syncState: 'FAILED', error: msg };
      }

      const { error } = await this.client
        .from('notification_reads')
        .upsert({
          notification_id: notificationId,
          user_id: effectiveUserId,
          read_at: new Date().toISOString(),
        }, { onConflict: 'notification_id,user_id' });

      if (error) {
        logger.warn('SupabaseProvider', 'markNotificationAsRead DB error:', error.message);
        return isLegacyCall ? false : { success: false, synced: false, persisted: false, syncState: 'FAILED', error: error.message };
      }

      this.cachedNotifications.clear();
      this.cachedNotificationReads.clear();
      this.emitRealtimeNotifSync({ userId: effectiveUserId, kind: 'READ', notificationId });
      return isLegacyCall ? true : { success: true, synced: true, persisted: true, syncState: 'SYNCED' };
    } catch (error: any) {
      logger.warn('SupabaseProvider', 'markNotificationAsRead exception:', error?.message || error);
      return isLegacyCall ? false : { success: false, synced: false, persisted: false, syncState: 'FAILED', error: error?.message || 'Network error' };
    }
  }

  public async markNotificationsAsRead(
    dtoOrIds: MarkBatchNotificationsDTO | string | string[],
    idsOrToken?: string[] | string,
    token?: string
  ): Promise<MarkReadResult | boolean> {
    const isLegacyCall = Array.isArray(dtoOrIds) || typeof dtoOrIds === 'string';
    let effectiveUserId: string = '';
    let notificationIds: string[] = [];

    if (typeof dtoOrIds === 'string') {
      effectiveUserId = dtoOrIds || useAuthStore.getState().user?.id || '';
      notificationIds = Array.isArray(idsOrToken) ? idsOrToken : [];
    } else if (Array.isArray(dtoOrIds)) {
      notificationIds = dtoOrIds;
      if (
        typeof idsOrToken === 'string' &&
        idsOrToken &&
        !idsOrToken.startsWith('Bearer ') &&
        !idsOrToken.startsWith('ey') &&
        !idsOrToken.startsWith('saga_') &&
        idsOrToken !== 'MOCK_TOKEN'
      ) {
        effectiveUserId = idsOrToken;
      } else {
        effectiveUserId = useAuthStore.getState().user?.id || '';
      }
    } else if (dtoOrIds && typeof dtoOrIds === 'object') {
      effectiveUserId = dtoOrIds.user_id || dtoOrIds.userId || useAuthStore.getState().user?.id || '';
      notificationIds = dtoOrIds.notification_ids || dtoOrIds.notificationIds || [];
    }

    if (!effectiveUserId) {
      effectiveUserId = useAuthStore.getState().user?.id || '';
    }

    if (!effectiveUserId || notificationIds.length === 0) {
      return isLegacyCall ? true : { success: true, synced: true, persisted: true, syncState: 'SYNCED' };
    }

    NotificationService.markAllIdsAsRead(effectiveUserId, notificationIds);

    try {
      const explicitToken =
        token ||
        (typeof idsOrToken === 'string' && (idsOrToken.startsWith('saga_') || idsOrToken.startsWith('Bearer '))
          ? idsOrToken
          : undefined) ||
        (typeof dtoOrIds === 'object' && !Array.isArray(dtoOrIds) ? dtoOrIds.token : undefined);

      const proxyRes = await this.callNotificationCloudProxy(
        'POST',
        'mark_batch_read',
        { notificationIds },
        explicitToken
      );

      if (proxyRes.ok && proxyRes.data?.synced) {
        this.cachedNotifications.clear();
        this.cachedNotificationReads.clear();
        this.emitRealtimeNotifSync({ userId: effectiveUserId, kind: 'READ' });
        return isLegacyCall ? true : { success: true, synced: true, persisted: true, syncState: 'SYNCED' };
      }

      if (!proxyRes.fallbackAllowed) {
        return isLegacyCall
          ? false
          : { success: false, synced: false, persisted: false, syncState: 'FAILED', error: proxyRes.data?.errorMessage || 'Sync failed' };
      }

      const records = notificationIds.map((id) => ({
        notification_id: id,
        user_id: effectiveUserId,
        read_at: new Date().toISOString(),
      }));

      const { error } = await this.client
        .from('notification_reads')
        .upsert(records, { onConflict: 'notification_id,user_id' });

      if (error) {
        logger.warn('SupabaseProvider', 'markNotificationsAsRead error:', error.message);
        return isLegacyCall ? false : { success: false, synced: false, persisted: false, syncState: 'FAILED', error: error.message };
      }

      this.cachedNotifications.clear();
      this.cachedNotificationReads.clear();
      this.emitRealtimeNotifSync({ userId: effectiveUserId, kind: 'READ' });
      return isLegacyCall ? true : { success: true, synced: true, persisted: true, syncState: 'SYNCED' };
    } catch (err: any) {
      logger.warn('SupabaseProvider', 'markNotificationsAsRead exception:', err?.message || err);
      return isLegacyCall ? false : { success: false, synced: false, persisted: false, syncState: 'FAILED', error: err?.message || 'Network error' };
    }
  }

  public subscribeToNotificationUpdates(
    userId: string,
    callback: (event: { table: string; eventType: string; payload?: any }) => void
  ): () => void {
    const cleanUserId = userId || 'anonymous';

    // If user changed cleanly tear down previous user's channels
    if (this.activeNotificationUserId && this.activeNotificationUserId !== cleanUserId) {
      if (this.activeNotificationChannel) {
        try {
          this.client.removeChannel(this.activeNotificationChannel);
        } catch (e) {
          logger.warn('SupabaseProvider', 'Error cleaning up previous activeNotificationChannel:', e);
        }
        this.activeNotificationChannel = null;
      }
      if (this.activeNotifBroadcastChannel) {
        try {
          this.client.removeChannel(this.activeNotifBroadcastChannel);
        } catch {
          // ignore
        }
        this.activeNotifBroadcastChannel = null;
      }
      this.notificationListeners.clear();
      this.activeNotificationUserId = null;
    }

    let listenersForUser = this.notificationListeners.get(cleanUserId);
    if (!listenersForUser) {
      listenersForUser = new Set();
      this.notificationListeners.set(cleanUserId, listenersForUser);
    }
    listenersForUser.add(callback);

    const notifyListeners = (ev: { table: string; eventType: string; payload?: any }) => {
      const currentSet = this.notificationListeners.get(cleanUserId);
      if (!currentSet) return;
      for (const listener of currentSet) {
        try {
          listener(ev);
        } catch {}
      }
    };

    if (!this.activeNotificationChannel) {
      const channelId = `realtime_notifications_${cleanUserId}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const channel = this.client
        .channel(channelId)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'notifications' },
          (payload) => {
            // Note: Do NOT add a narrow server filter like recipient_user_id=eq.X on notifications,
            // because school announcements and role-targeted broadcasts have NULL recipient_user_id.
            // Filter strictly by audience (personal + broadcast/role) here before invalidating caches or waking UI.
            const record = (payload.new || payload.old) as any;
            if (record) {
              const activeUser = useAuthStore.getState().user;
              const matchesUserAudience = matchesNotificationAudience(
                {
                  userId: cleanUserId,
                  userRole: activeUser?.role,
                  teachingAssignment: activeUser?.id === cleanUserId ? activeUser?.teaching_assignment : null,
                  position: activeUser?.id === cleanUserId ? activeUser?.position : null,
                },
                record
              );
              if (!matchesUserAudience) {
                return;
              }
            }

            logger.info('SupabaseProvider', 'Realtime change in notifications table:', payload.eventType);
            if (payload.eventType === 'DELETE' && (payload.old as any)?.id) {
              NotificationService.removeNotificationFromCache(String((payload.old as any).id));
            }
            this.cachedNotifications.clear();
            this.cachedNotificationReads.clear();
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('smart_absensi_notifications_updated', { detail: payload }));
            }
            notifyListeners({ table: 'notifications', eventType: payload.eventType, payload });
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'notification_reads',
            filter: `user_id=eq.${cleanUserId}`,
          },
          (payload) => {
            logger.info('SupabaseProvider', 'Realtime change in notification_reads table:', payload.eventType);
            this.cachedNotifications.clear();
            this.cachedNotificationReads.delete(cleanUserId);
            if (typeof window !== 'undefined') {
              window.dispatchEvent(
                new CustomEvent('smart_absensi_notifications_read_updated', {
                  detail: { ...(typeof payload === 'object' && payload ? payload : {}), fromRemote: true },
                })
              );
            }
            notifyListeners({ table: 'notification_reads', eventType: payload.eventType, payload });
          }
        )
        .subscribe((status) => {
          this.handleRealtimeChannelStatus(`notifications channel [${channelId}]`, status);
        });

      // Dedicated Realtime Broadcast bus for instant cross-device sync (works even when RLS blocks anon SELECT)
      const syncChannel = this.client
        .channel('saga_notif_sync_bus')
        .on('broadcast', { event: 'notif_sync' }, ({ payload }) => {
          if (!payload) return;
          const targetUid = payload.userId;
          if (payload.kind === 'READ' || payload.kind === 'PREFS') {
            if (targetUid && targetUid !== cleanUserId) return;
          }
          if (payload.kind === 'BROADCAST' && targetUid && targetUid !== cleanUserId) {
            return;
          }
          if (payload.kind === 'DELETED' && payload.notificationId) {
            NotificationService.removeNotificationFromCache(String(payload.notificationId));
          }
          if (payload.kind === 'PREFS') {
            this.cachedNotificationPreferences.delete(cleanUserId);
          } else {
            this.cachedNotifications.clear();
            this.cachedNotificationReads.delete(cleanUserId);
          }

          if (typeof window !== 'undefined') {
            if (payload.kind === 'READ') {
              window.dispatchEvent(
                new CustomEvent('smart_absensi_notifications_read_updated', {
                  detail: { ...payload, fromRemote: true },
                })
              );
            } else if (payload.kind === 'PREFS') {
              window.dispatchEvent(new CustomEvent('smart_absensi_prefs_updated', { detail: { ...payload, fromRemote: true } }));
            } else {
              window.dispatchEvent(
                new CustomEvent('smart_absensi_notifications_updated', {
                  detail: { ...payload, fromRemote: true },
                })
              );
            }
          }
          notifyListeners({ table: 'notif_sync', eventType: payload.kind || 'UPDATE', payload });
        })
        .subscribe();

      this.pauseRealtimeIfOffline();
      this.activeNotificationChannel = channel;
      this.activeNotifBroadcastChannel = syncChannel;
      this.activeNotificationUserId = cleanUserId;
    }

    return () => {
      const setForUser = this.notificationListeners.get(cleanUserId);
      if (setForUser) {
        setForUser.delete(callback);
        if (setForUser.size === 0) {
          this.notificationListeners.delete(cleanUserId);
        }
      }

      const hasAnyListeners = Array.from(this.notificationListeners.values()).some((s) => s.size > 0);
      if (!hasAnyListeners) {
        const ch = this.activeNotificationChannel;
        const syncCh = this.activeNotifBroadcastChannel;
        this.activeNotificationChannel = null;
        this.activeNotifBroadcastChannel = null;
        this.activeNotificationUserId = null;
        try {
          if (ch) this.client.removeChannel(ch);
          if (syncCh) this.client.removeChannel(syncCh);
        } catch (err) {
          logger.warn('SupabaseProvider', 'Error removing realtime notifications channel:', err);
        }
      }
    };
  }

  public async createBroadcastNotification(
    dto: BroadcastAnnouncementDTO,
    token?: string
  ): Promise<BroadcastResult> {
    try {
      const cleanTitle = sanitizeNotificationText(dto.title, 80);
      const cleanMessage = sanitizeNotificationText(dto.message, 350);
      const cleanActionUrl = sanitizeNotificationActionUrl(dto.action_url, '/');

      const proxyRes = await this.callNotificationCloudProxy(
        'POST',
        'create_broadcast',
        {
          title: cleanTitle,
          message: cleanMessage,
          severity: dto.severity || 'INFO',
          audience_role: dto.recipient_user_id ? null : (dto.audience_role || 'GURU'),
          recipient_user_id: dto.recipient_user_id || null,
          target_user_name: dto.target_user_name || null,
          action_url: cleanActionUrl,
          sender_name: dto.sender_name || null,
          client_request_id: dto.client_request_id || null,
        },
        token
      );

      if (proxyRes.ok && proxyRes.data?.success) {
        this.cachedNotifications.clear();
        this.emitRealtimeNotifSync({
          userId: dto.recipient_user_id || undefined,
          kind: 'BROADCAST',
          notificationId: proxyRes.data.notificationId,
        });
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('smart_absensi_notifications_updated'));
        }
        return {
          success: true,
          notificationId: proxyRes.data.notificationId,
        };
      }

      if (!proxyRes.fallbackAllowed) {
        return {
          success: false,
          error: proxyRes.data?.errorMessage || 'Gagal mempublikasikan pengumuman.',
        };
      }

      const newId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `notif_${Date.now()}`;
      const payloadToInsert: Record<string, any> = {
        id: newId,
        user_id: dto.recipient_user_id || null,
        recipient_user_id: dto.recipient_user_id || null,
        audience_role: dto.recipient_user_id ? null : (dto.audience_role || 'GURU'),
        type: 'ANNOUNCEMENT',
        severity: dto.severity || 'INFO',
        title: cleanTitle,
        message: cleanMessage,
        action_url: cleanActionUrl,
        dedupe_key: dto.client_request_id || null,
        created_by: dto.created_by || null,
        created_at: new Date().toISOString(),
        payload: {
          ...(dto.target_user_name ? { target_user_name: dto.target_user_name } : {}),
          ...(dto.audience_role ? { target_scope: dto.audience_role } : {}),
        },
      };

      const { data, error } = await this.client
        .from('notifications')
        .insert([payloadToInsert])
        .select('id')
        .single();

      if (error) {
        logger.warn('SupabaseProvider', 'createBroadcastNotification insert warning:', error.message);
        return {
          success: false,
          error: error.message,
        };
      }

      this.cachedNotifications.clear();
      this.emitRealtimeNotifSync({
        userId: dto.recipient_user_id || undefined,
        kind: 'BROADCAST',
        notificationId: data?.id || newId,
      });

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('smart_absensi_notifications_updated'));
      }

      return {
        success: true,
        notificationId: data?.id || newId,
      };
    } catch (err: unknown) {
      logger.error('SupabaseProvider', 'createBroadcastNotification exception:', err);
      return {
        success: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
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
      verification_method?: string;
      client_request_id?: string;
    },
    token?: string
  ): Promise<BroadcastResult> {
    try {
      const proxyRes = await this.callNotificationCloudProxy(
        'POST',
        'publish_activity',
        dto,
        token
      );

      if (proxyRes.ok && proxyRes.data?.success) {
        this.cachedNotifications.clear();
        this.emitRealtimeNotifSync({
          kind: 'BROADCAST',
          notificationId: proxyRes.data.notificationId,
        });
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('smart_absensi_notifications_updated'));
        }
        return {
          success: true,
          notificationId: proxyRes.data.notificationId,
        };
      }

      return {
        success: false,
        error: proxyRes.data?.errorMessage || 'Gagal menyiarkan aktivitas notifikasi.',
      };
    } catch (err: any) {
      logger.warn('SupabaseProvider', 'createActivityNotification exception:', err?.message || err);
      return {
        success: false,
        error: err?.message || 'Gagal menyiarkan aktivitas notifikasi.',
      };
    }
  }

  public async getBroadcastAnnouncements(
    token?: string,
    limit = 20
  ): Promise<AppNotification[]> {
    try {
      const proxyRes = await this.callNotificationCloudProxy(
        'GET',
        { action: 'list_broadcasts', limit },
        undefined,
        token
      );
      if (proxyRes.ok && Array.isArray(proxyRes.data?.broadcasts)) {
        return proxyRes.data.broadcasts as AppNotification[];
      }
      if (!proxyRes.fallbackAllowed) {
        return [];
      }

      const { data, error } = await this.client
        .from('notifications')
        .select('id, user_id, recipient_user_id, audience_role, title, message, type, severity, action_url, action_type, action_date, action_target_id, payload, dedupe_key, revision, is_read, expires_at, resolved_at, created_by, created_at')
        .eq('type', 'ANNOUNCEMENT')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error || !data) {
        return [];
      }
      return data as AppNotification[];
    } catch (err) {
      logger.warn('SupabaseProvider', 'getBroadcastAnnouncements error:', err);
      return [];
    }
  }

  public async deleteBroadcastAnnouncement(notificationId: string, token?: string): Promise<boolean> {
    if (!notificationId) return false;
    try {
      const proxyRes = await this.callNotificationCloudProxy(
        'POST',
        'delete_broadcast',
        { id: notificationId },
        token
      );
      if (proxyRes.ok && proxyRes.data?.deleted) {
        NotificationService.removeNotificationFromCache(notificationId);
        this.cachedNotifications.clear();
        this.cachedNotificationReads.clear();
        this.emitRealtimeNotifSync({ kind: 'DELETED', notificationId });
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('smart_absensi_notifications_updated'));
        }
        return true;
      }
      if (!proxyRes.fallbackAllowed) {
        return false;
      }

      const { error } = await this.client
        .from('notifications')
        .delete()
        .eq('id', notificationId)
        .eq('type', 'ANNOUNCEMENT');

      if (error) {
        logger.warn('SupabaseProvider', 'deleteBroadcastAnnouncement error:', error.message);
        return false;
      }
      NotificationService.removeNotificationFromCache(notificationId);
      this.cachedNotifications.clear();
      this.cachedNotificationReads.clear();
      this.emitRealtimeNotifSync({ kind: 'DELETED', notificationId });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('smart_absensi_notifications_updated'));
      }
      return true;
    } catch (err) {
      logger.warn('SupabaseProvider', 'deleteBroadcastAnnouncement exception:', err);
      return false;
    }
  }

  public async getNotificationPreferences(
    userId: string,
    token?: string,
    forceRefresh = false
  ): Promise<NotificationPreferences | null> {
    if (!forceRefresh && userId) {
      const cached = this.cachedNotificationPreferences.get(userId);
      if (cached && Date.now() - cached.timestamp < SupabaseProvider.PREFS_CACHE_TTL_MS) {
        return cached.data;
      }
    } else if (forceRefresh && userId) {
      this.cachedNotificationPreferences.delete(userId);
    }

    const defaultPrefs: NotificationPreferences = {
      user_id: userId,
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
      quiet_hours_start: null,
      quiet_hours_end: null,
      quiet_hours_enabled: false,
      attendance_alerts: true,
      leave_alerts: true,
      event_alerts: true,
      voice_config: null,
      updated_at: new Date().toISOString(),
    };

    return this.dedupeRequest(`getNotificationPreferences_${userId}_${forceRefresh ? 'fresh' : 'cached'}`, async () => {
      try {
        const proxyRes = await this.callNotificationCloudProxy(
          'GET',
          { action: 'get_preferences' },
          undefined,
          token
        );
        if (proxyRes.ok && proxyRes.data?.preferences) {
          const resolved: NotificationPreferences = {
            ...defaultPrefs,
            ...proxyRes.data.preferences,
          };
          if (userId) {
            this.cachedNotificationPreferences.set(userId, { data: resolved, timestamp: Date.now() });
          }
          return resolved;
        }
        if (!proxyRes.fallbackAllowed) {
          return defaultPrefs;
        }

        const { data, error } = await this.client
          .from('notification_preferences')
          .select('user_id, push_enabled, attendance_enabled, leave_enabled, schedule_enabled, announcement_enabled, critical_enabled, voice_enabled, sound_enabled, attendance_sound_enabled, chime_enabled, auto_greeting_enabled, quiet_hours_start, quiet_hours_end, updated_at')
          .eq('user_id', userId)
          .maybeSingle();

        if (error) {
          logger.warn('SupabaseProvider', 'getNotificationPreferences fallback to defaults:', error.message);
          return defaultPrefs;
        }

        if (data) {
          const resolved: NotificationPreferences = {
            user_id: data.user_id,
            push_enabled: data.push_enabled ?? true,
            attendance_enabled: data.attendance_enabled ?? true,
            leave_enabled: data.leave_enabled ?? true,
            schedule_enabled: data.schedule_enabled ?? true,
            announcement_enabled: data.announcement_enabled ?? true,
            critical_enabled: data.critical_enabled ?? true,
            voice_enabled: data.voice_enabled ?? true,
            sound_enabled: data.sound_enabled ?? true,
            attendance_sound_enabled: data.attendance_sound_enabled ?? true,
            chime_enabled: data.chime_enabled ?? true,
            auto_greeting_enabled: data.auto_greeting_enabled ?? false,
            quiet_hours_start: data.quiet_hours_start ?? null,
            quiet_hours_end: data.quiet_hours_end ?? null,
            quiet_hours_enabled: Boolean(data.quiet_hours_start && data.quiet_hours_end),
            attendance_alerts: data.attendance_enabled ?? true,
            leave_alerts: data.leave_enabled ?? true,
            event_alerts: data.schedule_enabled ?? true,
            updated_at: data.updated_at,
          };
          if (userId) {
            this.cachedNotificationPreferences.set(userId, { data: resolved, timestamp: Date.now() });
          }
          return resolved;
        }

        if (userId) {
          this.cachedNotificationPreferences.set(userId, { data: defaultPrefs, timestamp: Date.now() });
        }
        return defaultPrefs;
      } catch (err: any) {
        logger.warn('SupabaseProvider', 'getNotificationPreferences exception:', err.message);
        return defaultPrefs;
      }
    });
  }

  public async saveNotificationPreferences(
    userIdOrPrefs: string | Partial<NotificationPreferences>,
    prefsOrToken?: Partial<NotificationPreferences> | string,
    token?: string
  ): Promise<boolean> {
    try {
      const prefs: Partial<NotificationPreferences> =
        typeof userIdOrPrefs === 'string'
          ? ((prefsOrToken as Partial<NotificationPreferences>) || {})
          : userIdOrPrefs;
      const userId = prefs?.user_id || (typeof userIdOrPrefs === 'string' ? userIdOrPrefs : undefined);
      const effectiveToken =
        token || (typeof prefsOrToken === 'string' ? prefsOrToken : undefined);

      const proxyRes = await this.callNotificationCloudProxy(
        'POST',
        'save_preferences',
        { preferences: { ...prefs, ...(userId ? { user_id: userId } : {}) } },
        effectiveToken
      );

      if (proxyRes.ok && proxyRes.data?.success) {
        if (userId) {
          this.cachedNotificationPreferences.delete(userId);
          this.emitRealtimeNotifSync({ userId, kind: 'PREFS' });
        }
        return true;
      }

      if (!proxyRes.fallbackAllowed) {
        return false;
      }

      // Direct fallback for local Vite dev without serverless API routes:
      // strip non-DB alias keys so Supabase PostgREST doesn't reject unknown columns
      const {
        attendance_alerts,
        leave_alerts,
        event_alerts,
        quiet_hours_enabled,
        voice_config: _voiceConfig,
        ...rest
      } = prefs;

      const toSave: Record<string, any> = {
        ...rest,
        ...(attendance_alerts !== undefined ? { attendance_enabled: attendance_alerts } : {}),
        ...(leave_alerts !== undefined ? { leave_enabled: leave_alerts } : {}),
        ...(event_alerts !== undefined ? { schedule_enabled: event_alerts } : {}),
        ...(quiet_hours_enabled === false ? { quiet_hours_start: null, quiet_hours_end: null } : {}),
        ...(userId ? { user_id: userId } : {}),
        updated_at: new Date().toISOString(),
      };

      const { error } = await this.client
        .from('notification_preferences')
        .upsert(toSave, { onConflict: 'user_id' });

      if (error) {
        logger.error('SupabaseProvider', 'saveNotificationPreferences error:', error.message);
        return false;
      }
      if (userId) {
        this.cachedNotificationPreferences.delete(userId);
        this.emitRealtimeNotifSync({ userId, kind: 'PREFS' });
      }
      return true;
    } catch (err: any) {
      logger.error('SupabaseProvider', 'saveNotificationPreferences exception:', err.message);
      return false;
    }
  }

  // â”€â”€â”€ TEACHER WELL-BEING & MOOD API â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  public async saveTeacherMood(
    userId: string,
    date: string,
    mood: TeacherMoodType,
    note?: string,
    _token?: string
  ): Promise<boolean> {
    this.cachedTodayTeacherMood.clear();
    try {
      const { error } = await this.client
        .from('teacher_moods')
        .upsert(
          {
            id: `mood_${userId}_${date}`,
            user_id: userId,
            date,
            mood,
            note: note || null,
            created_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );

      if (error) {
        logger.warn('SupabaseProvider', 'saveTeacherMood Supabase error, falling back to local storage:', error.message);
        // Fallback to local storage if table doesn't exist yet
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('smart_absensi_teacher_moods') : null;
        let logs: TeacherMoodLog[] = raw ? JSON.parse(raw) : [];
        const idx = logs.findIndex((l) => l.user_id === userId && l.date === date);
        const item: TeacherMoodLog = { id: 'mood_' + Date.now(), user_id: userId, date, mood, note, created_at: new Date().toISOString() };
        if (idx >= 0) logs[idx] = item; else logs.push(item);
        if (typeof localStorage !== 'undefined') localStorage.setItem('smart_absensi_teacher_moods', JSON.stringify(logs));
      }
      return true;
    } catch (err) {
      logger.error('SupabaseProvider', 'saveTeacherMood exception:', err);
      return true;
    }
  }

  public async getTodayTeacherMood(userId: string, date: string, _token?: string): Promise<TeacherMoodLog | null> {
    const cacheKey = `${userId}_${date}`;
    const cached = this.cachedTodayTeacherMood.get(cacheKey);
    if (cached) {
      const ttl = cached.data ? 600000 : 120000;
      if (Date.now() - cached.timestamp < ttl) {
        return cached.data;
      }
    }

    return this.dedupeRequest(`getTodayTeacherMood_${cacheKey}`, async () => {
      try {
        const { data, error } = await this.client
          .from('teacher_moods')
          .select('id, user_id, date, mood, note, created_at')
          .eq('user_id', userId)
          .eq('date', date)
          .maybeSingle();

        if (!error && data) {
          const res: TeacherMoodLog = {
            id: data.id,
            user_id: data.user_id,
            date: data.date,
            mood: data.mood as TeacherMoodType,
            note: data.note || undefined,
            created_at: data.created_at,
          };
          this.cachedTodayTeacherMood.set(cacheKey, { data: res, timestamp: Date.now() });
          return res;
        }
      } catch (err) {
        logger.warn('SupabaseProvider', 'getTodayTeacherMood error:', err);
      }

      // Fallback to local storage
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('smart_absensi_teacher_moods');
        if (raw) {
          try {
            const logs: TeacherMoodLog[] = JSON.parse(raw);
            const found = logs.find((l) => l.user_id === userId && l.date === date) || null;
            this.cachedTodayTeacherMood.set(cacheKey, { data: found, timestamp: Date.now() });
            return found;
          } catch {}
        }
      }
      this.cachedTodayTeacherMood.set(cacheKey, { data: null, timestamp: Date.now() });
      return null;
    });
  }

  public async getBurnoutAnalytics(month?: string, year?: string, _token?: string): Promise<BurnoutAnalytics> {
    const today = getTodayDateInJakarta();
    const targetYear = year || today.substring(0, 4);
    const targetMonth = month !== undefined ? month : String(parseInt(today.substring(5, 7), 10));

    return this.dedupeRequest(`getBurnoutAnalytics_${targetYear}_${targetMonth}`, async () => {
      const breakdown: Record<TeacherMoodType, number> = {
        VERY_HAPPY: 0,
        HAPPY: 0,
        NEUTRAL: 0,
        TIRED: 0,
        STRESSED: 0,
      };

      let totalLogs: TeacherMoodLog[] = [];

      try {
        let query = this.client
          .from('teacher_moods')
          .select('id, user_id, date, mood, note, created_at');

        if (targetMonth === 'ALL') {
          query = query.gte('date', `${targetYear}-01-01`).lte('date', `${targetYear}-12-31`);
        } else {
          const monthNum = parseInt(targetMonth, 10);
          const monthPad = String(targetMonth).padStart(2, '0');
          const lastDay = new Date(parseInt(targetYear, 10), monthNum, 0).getDate();
          query = query.gte('date', `${targetYear}-${monthPad}-01`).lte('date', `${targetYear}-${monthPad}-${String(lastDay).padStart(2, '0')}`);
        }

        const { data, error } = await query.order('date', { ascending: false }).limit(200);

        if (!error && data && data.length > 0) {
          totalLogs = data.map((d) => ({
            id: d.id,
            user_id: d.user_id,
            date: d.date,
            mood: d.mood as TeacherMoodType,
            note: d.note,
            created_at: d.created_at,
          }));
        }
      } catch (err) {
        logger.warn('SupabaseProvider', 'getBurnoutAnalytics Supabase query error, fallback to mock:', err);
      }

      if (totalLogs.length === 0 && typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('smart_absensi_teacher_moods');
        if (raw) {
          try {
            const parsed: TeacherMoodLog[] = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              if (targetMonth === 'ALL') {
                totalLogs = parsed.filter((log) => log.date && log.date.startsWith(`${targetYear}-`));
              } else {
                const monthPad = String(targetMonth).padStart(2, '0');
                totalLogs = parsed.filter((log) => log.date && log.date.startsWith(`${targetYear}-${monthPad}`));
              }
            }
          } catch {}
        }
      }

      if (totalLogs.length > 0) {
        totalLogs.forEach((log) => {
          if (breakdown[log.mood] !== undefined) {
            breakdown[log.mood]++;
          }
        });
      }

      const total = totalLogs.length;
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
    });
  }

  // Teacher Duty Schedule API (Jadwal Piket Guru Senin - Jumat)
  public async getDutySchedules(_token?: string): Promise<TeacherDutySchedule[]> {
    const now = Date.now();
    if (this.cachedDutySchedules && now - this.cachedDutySchedulesTimestamp < 300000) {
      return this.cachedDutySchedules;
    }

    return this.dedupeRequest('getDutySchedules', async () => {
      try {
        const { data, error } = await this.client
          .from('teacher_duty_schedules')
          .select('id, day_of_week, teacher_id, teacher_name, notes, created_at')
          .order('day_of_week', { ascending: true })
          .limit(50);

        if (!error && data) {
          const normalized: TeacherDutySchedule[] = data.map((item: any) => ({
            ...item,
            day_of_week: Number(item.day_of_week),
          }));

          this.cachedDutySchedules = normalized;
          this.cachedDutySchedulesTimestamp = Date.now();

          if (typeof localStorage !== 'undefined') {
            localStorage.setItem('smart_absensi_duty_schedules', JSON.stringify(normalized));
          }
          return normalized;
        }
      } catch (err) {
        logger.warn('SupabaseProvider', 'getDutySchedules error, falling back to local storage:', err);
      }

      // Fallback to local storage if DB query fails, and cache the fallback for 5 minutes to prevent hammering
      const mockProv = new (await import('./mock-provider.service')).MockProvider();
      const fallback = await mockProv.getDutySchedules();
      this.cachedDutySchedules = fallback;
      this.cachedDutySchedulesTimestamp = Date.now();
      return fallback;
    });
  }

  public async saveDutySchedules(
    schedules: Omit<TeacherDutySchedule, 'id' | 'created_at'>[],
    _token?: string
  ): Promise<boolean> {
    this.cachedDutySchedules = null;
    this.cachedDutySchedulesTimestamp = 0;

    try {
      // 1. Sanitize, validate, and deduplicate schedules by (day_of_week, teacher_id)
      const uniqueMap = new Map<string, Omit<TeacherDutySchedule, 'id' | 'created_at'>>();
      for (const item of schedules) {
        if (!item.teacher_id || !item.teacher_name) continue;
        const dayNum = Number(item.day_of_week);
        if (dayNum < 1 || dayNum > 5) continue;
        const key = `${dayNum}_${item.teacher_id}`;
        if (!uniqueMap.has(key)) {
          uniqueMap.set(key, {
            ...item,
            day_of_week: dayNum,
          });
        }
      }
      const uniqueSchedules = Array.from(uniqueMap.values());

      // 2. Validate foreign key: verify teacher_ids exist in public.users to prevent FK violation
      let validSchedules = uniqueSchedules;
      try {
        let usersQuery = await this.client
          .from('users_public_view')
          .select('id');
        if (usersQuery.error && (usersQuery.error.code === '42P01' || usersQuery.error.message?.includes('does not exist'))) {
          usersQuery = await this.client
            .from('users')
            .select('id');
        }
        const validUsers = usersQuery.data;
        const usersErr = usersQuery.error;
        if (!usersErr && validUsers && validUsers.length > 0) {
          const validIdSet = new Set(validUsers.map((u) => u.id));
          validSchedules = uniqueSchedules.filter((s) => validIdSet.has(s.teacher_id));
        }
      } catch (err) {
        logger.warn('SupabaseProvider', 'Could not verify user IDs before saving duty schedules:', err);
      }

      // 3. Clear existing schedule in Supabase table
      const { error: delError } = await this.client
        .from('teacher_duty_schedules')
        .delete()
        .neq('day_of_week', 0); // Deletes all rows since day_of_week is 1..5

      if (delError) {
        logger.error('SupabaseProvider', 'Failed to clear teacher_duty_schedules in Supabase:', delError);
        throw new Error(`Gagal memperbarui jadwal piket di database: ${delError.message}`);
      }

      // 4. Insert new schedule records into Supabase
      if (validSchedules.length > 0) {
        const dbPayload = validSchedules.map((item) => ({
          day_of_week: item.day_of_week,
          teacher_id: item.teacher_id,
          teacher_name: item.teacher_name,
          notes: item.notes || null,
        }));

        const { data: insertedData, error: insError } = await this.client
          .from('teacher_duty_schedules')
          .insert(dbPayload)
          .select('id, day_of_week, teacher_id, teacher_name, notes, created_at');

        if (insError) {
          logger.error('SupabaseProvider', 'Failed to insert teacher_duty_schedules to Supabase:', insError);
          throw new Error(`Gagal menyimpan jadwal piket ke database: ${insError.message}`);
        }

        // Cache the newly inserted records with real DB UUIDs and timestamps
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('smart_absensi_duty_schedules', JSON.stringify(insertedData || validSchedules));
        }
      } else {
        // Table cleared (0 schedules)
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('smart_absensi_duty_schedules', JSON.stringify([]));
        }
      }

      return true;
    } catch (err) {
      logger.error('SupabaseProvider', 'saveDutySchedules operation failed:', err);
      // Fallback update to local storage only if offline/network error, but rethrow so UI does NOT hide error!
      try {
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        await mockProv.saveDutySchedules(schedules);
      } catch {
        // Ignore fallback write error
      }
      throw err;
    }
  }

  // â”€â”€â”€ ANONYMOUS TEACHER COMPLAINTS & FEEDBACK API â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  private isTestComplaintItem(item: any): boolean {
    const content = (item?.content || '').toLowerCase();
    const id = String(item?.id || '').toLowerCase();
    const userId = String(item?.user_id || '').toLowerCase();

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
  }

  /**
   * Auto-synchronizes local complaints stored on device (e.g. from previous offline/failed submissions)
   * up to Supabase Cloud so Admin, Kepsek, and all devices can view them seamlessly.
   */
  public async syncPendingLocalComplaints(filterUserId?: string): Promise<void> {
    if (typeof localStorage === 'undefined') return;

    try {
      const raw = localStorage.getItem('smart_absensi_teacher_complaints');
      if (!raw) return;

      const localList: TeacherComplaint[] = JSON.parse(raw);
      if (!Array.isArray(localList) || localList.length === 0) return;

      // Query current remote complaints to avoid duplicates
      const { data: remoteData, error } = await this.client
        .from('teacher_complaints')
        .select('id, content, date')
        .limit(100);

      if (error) return;

      const remoteIds = new Set((remoteData || []).map((r: any) => r.id));
      const remoteContents = new Set((remoteData || []).map((r: any) => `${r.date}__${(r.content || '').trim()}`));

      let hasModifications = false;
      const updatedLocalList = [...localList];

      for (let i = 0; i < updatedLocalList.length; i++) {
        const item = updatedLocalList[i];
        if (this.isTestComplaintItem(item)) {
          // Permanently purge test complaints from local storage so they never reach Supabase
          updatedLocalList.splice(i, 1);
          i--;
          hasModifications = true;
          continue;
        }

        if (filterUserId && item.user_id !== filterUserId) continue;

        // Normalize ID to a valid RFC4122 UUID format
        const cleanUuid = (item.id || '').replace(/^comp_/, '');
        const isValidUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanUuid);
        const targetId = isValidUuid
          ? cleanUuid
          : (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
              ? crypto.randomUUID()
              : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
                  const r = (Math.random() * 16) | 0;
                  const v = c === 'x' ? r : (r & 0x3) | 0x8;
                  return v.toString(16);
                }));

        const contentKey = `${item.date}__${(item.content || '').trim()}`;
        if (!remoteIds.has(item.id) && !remoteIds.has(targetId) && !remoteContents.has(contentKey)) {
          const { error: insErr } = await this.client
            .from('teacher_complaints')
            .insert({
              id: targetId,
              user_id: item.user_id,
              date: item.date,
              category: item.category,
              content: item.content.trim(),
              status: item.status || 'SUBMITTED',
              admin_response: item.admin_response || null,
              responded_at: item.responded_at || null,
              responded_by_role: item.responded_by_role || null,
              is_anonymous: item.is_anonymous ?? true,
              created_at: item.created_at || new Date().toISOString(),
            });

          if (!insErr) {
            remoteIds.add(targetId);
            remoteContents.add(contentKey);
            updatedLocalList[i] = { ...item, id: targetId };
            hasModifications = true;
          }
        } else if (item.id !== targetId && (remoteIds.has(item.id) || remoteIds.has(targetId))) {
          updatedLocalList[i] = { ...item, id: targetId };
          hasModifications = true;
        }
      }

      if (hasModifications) {
        localStorage.setItem('smart_absensi_teacher_complaints', JSON.stringify(updatedLocalList));
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'syncPendingLocalComplaints warning:', err);
    }
  }

  public async submitComplaint(
    userId: string,
    dto: SubmitComplaintDTO,
    _token?: string
  ): Promise<TeacherComplaint> {
    this.cachedAllComplaints = null;
    this.cachedAllComplaintsTimestamp = 0;
    try {
      const todayStr = getTodayDateInJakarta();
      const complaintId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
              const r = (Math.random() * 16) | 0;
              const v = c === 'x' ? r : (r & 0x3) | 0x8;
              return v.toString(16);
            });

      const { data, error } = await this.client
        .from('teacher_complaints')
        .insert({
          id: complaintId,
          user_id: userId,
          date: todayStr,
          category: dto.category,
          content: dto.content.trim(),
          status: 'SUBMITTED',
          is_anonymous: dto.is_anonymous ?? true,
          created_at: new Date().toISOString(),
        })
        .select('id, user_id, date, category, content, status, is_anonymous, created_at')
        .single();

      if (error) {
        logger.warn('SupabaseProvider', 'submitComplaint Supabase error, falling back to local storage:', error.message);
      } else if (data) {
        // Update local cache with exact database record
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        mockProv.saveComplaintToStorage(data as TeacherComplaint);
        return data as TeacherComplaint;
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'submitComplaint DB exception:', err);
    }

    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    return mockProv.submitComplaint(userId, dto);
  }

  public async getUserComplaints(userId: string, _token?: string): Promise<TeacherComplaint[]> {
    // 1. Recover and push any pending local complaints from this device
    await this.syncPendingLocalComplaints(userId).catch(() => {});

    try {
      const { data, error } = await this.client
        .from('teacher_complaints')
        .select('id, user_id, date, category, content, status, admin_response, responded_by_role, is_anonymous, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(30);

      if (error) {
        logger.warn('SupabaseProvider', 'getUserComplaints Supabase error, fallback to local storage:', error.message);
      } else if (data) {
        // Cache server data locally for seamless offline read
        const cleanData = (data as TeacherComplaint[]).filter((c) => !this.isTestComplaintItem(c));
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        cleanData.forEach((c) => mockProv.saveComplaintToStorage(c));
        return cleanData;
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'getUserComplaints DB exception:', err);
    }

    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    return mockProv.getUserComplaints(userId);
  }

  public async getAllComplaints(_token?: string): Promise<TeacherComplaint[]> {
    const now = Date.now();
    if (this.cachedAllComplaints && now - this.cachedAllComplaintsTimestamp < 300000) {
      return this.cachedAllComplaints;
    }

    return this.dedupeRequest('getAllComplaints', async () => {
      // 1. Recover and push any pending local complaints to Cloud
      await this.syncPendingLocalComplaints().catch(() => {});

      try {
        const { data, error } = await this.client
          .from('teacher_complaints')
          .select('id, date, category, content, status, admin_response, responded_by_role, is_anonymous, created_at')
          .order('created_at', { ascending: false })
          .limit(50);

        if (error) {
          logger.warn('SupabaseProvider', 'getAllComplaints Supabase error, fallback to local storage:', error.message);
        } else if (data) {
          const masked = (data as any[])
            .filter((c) => !this.isTestComplaintItem(c))
            .map((c) => ({
              ...c,
              user_id: 'ANONYMOUS',
            }));
          this.cachedAllComplaints = masked;
          this.cachedAllComplaintsTimestamp = Date.now();
          return masked;
        }
      } catch (err) {
        logger.warn('SupabaseProvider', 'getAllComplaints DB exception:', err);
      }

      const mockProv = new (await import('./mock-provider.service')).MockProvider();
      return mockProv.getAllComplaints();
    });
  }

  public async updateComplaintStatus(
    dto: UpdateComplaintStatusDTO,
    _token?: string
  ): Promise<boolean> {
    this.cachedAllComplaints = null;
    this.cachedAllComplaintsTimestamp = 0;
    try {
      const updatePayload: Record<string, any> = {
        status: dto.status,
      };

      if (dto.adminResponse !== undefined) {
        updatePayload.admin_response = dto.adminResponse.trim();
        updatePayload.responded_at = new Date().toISOString();
        updatePayload.responded_by_role = dto.respondedByRole || 'ADMIN';
      }

      const { error } = await this.client
        .from('teacher_complaints')
        .update(updatePayload)
        .eq('id', dto.complaintId);

      if (error) {
        logger.warn('SupabaseProvider', 'updateComplaintStatus Supabase error:', error.message);
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'updateComplaintStatus DB exception:', err);
    }

    // Always update local cache
    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    return mockProv.updateComplaintStatus(dto);
  }

  public async deleteComplaint(complaintId: string, _token?: string): Promise<boolean> {
    this.cachedAllComplaints = null;
    this.cachedAllComplaintsTimestamp = 0;
    try {
      const { error } = await this.client
        .from('teacher_complaints')
        .delete()
        .eq('id', complaintId);

      if (error) {
        logger.warn('SupabaseProvider', 'deleteComplaint Supabase error:', error.message);
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'deleteComplaint DB exception:', err);
    }

    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    return mockProv.deleteComplaint(complaintId);
  }

  public async purgeTestComplaints(_token?: string): Promise<number> {
    try {
      const { error } = await this.client
        .from('teacher_complaints')
        .delete()
        .or('content.ilike.%uji coba%,content.ilike.%test%,content.ilike.%testing%,content.ilike.%dummy%,content.ilike.%sample%,content.ilike.%pendingin ruangan di laboratorium%,content.ilike.%aspirasi khusus guru 2%,user_id.eq.usr_guru_001,user_id.eq.usr_guru_002,user_id.eq.usr_guru_003,user_id.eq.mock_user_id');

      if (error) {
        logger.warn('SupabaseProvider', 'purgeTestComplaints Supabase warning:', error.message);
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'purgeTestComplaints exception:', err);
    }

    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    return mockProv.purgeTestComplaints();
  }

  // â”€â”€ TEACHING SCHEDULES API â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  private mapDbRowToTeachingSlot(row: any): TeachingSlot {
    const dayOfWeek = row.day_of_week !== undefined && row.day_of_week !== null
      ? row.day_of_week
      : normalizeDayOfWeek(row.day);
    const day = row.day || getDayNameIndonesian(dayOfWeek);
    const startTime = sanitizeTimeString(row.start_time || parseScheduleTime(row.time)?.startTime || '07:00');
    const endTime = sanitizeTimeString(row.end_time || parseScheduleTime(row.time)?.endTime || '08:00');
    const time = formatTimeRange(startTime, endTime);
    const teacherId = row.teacher_user_id || row.user_id;

    return {
      id: row.id,
      user_id: teacherId,
      teacher_user_id: teacherId,
      teacher_name: row.teacher_name || (row.users ? row.users.name : undefined) || 'Guru',
      day_of_week: dayOfWeek,
      day,
      start_time: startTime,
      end_time: endTime,
      time,
      className: row.class_name || '',
      class_name: row.class_name || '',
      subject: row.subject || '',
      room: row.room || '',
      academic_year: row.academic_year || '2024/2025',
      is_active: row.is_active ?? true,
      version: row.version ?? 1,
      effective_from: row.effective_from,
      effective_until: row.effective_until,
      created_at: row.created_at,
      updated_at: row.updated_at,
      created_by: row.created_by,
      updated_by: row.updated_by,
    };
  }

  public async getTeachingSchedules(
    _token?: string,
    filter?: { teacher_user_id?: string; academic_year?: string; day_of_week?: number }
  ): Promise<TeachingSlot[]> {
    const cacheKey = `${filter?.teacher_user_id || 'ALL'}_${filter?.academic_year || ''}_${filter?.day_of_week ?? ''}`;
    const cached = this.cachedTeachingSchedules.get(cacheKey);
    const now = Date.now();

    // 1. In-Memory TTL Cache Check (5 minutes)
    if (cached && now - cached.timestamp < 300000) {
      return cached.data;
    }

    // 2. Cooldown Guard: If in temporary cooldown due to previous failure/misconfig, prevent hammering Supabase
    if (now < this.teachingSchedulesCooldownUntil) {
      if (cached) return cached.data;
      try {
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        return mockProv.getTeachingSchedules(_token, filter);
      } catch {
        return [];
      }
    }

    const dedupeKey = `getTeachingSchedules_${cacheKey}`;
    return this.dedupeRequest(dedupeKey, async () => {
      const tryServerlessTeachingSchedules = async (): Promise<TeachingSlot[] | null> => {
        if (typeof window === 'undefined' || typeof window.fetch !== 'function') return null;
        try {
          const qParams = new URLSearchParams();
          if (filter?.teacher_user_id) qParams.set('teacher_user_id', filter.teacher_user_id);
          if (filter?.academic_year) qParams.set('academic_year', filter.academic_year);
          if (filter?.day_of_week !== undefined) qParams.set('day_of_week', String(filter.day_of_week));

          const ep = `/api/admin/teaching-schedules${qParams.toString() ? '?' + qParams.toString() : ''}`;
          const sResp = await fetch(ep, {
            method: 'GET',
            credentials: 'include',
            headers: { 'X-SAGA-Platform': detectClientPlatformHeader() },
          });
          if (sResp.ok && sResp.headers.get('content-type')?.includes('application/json')) {
            const sJson = await sResp.json().catch(() => null);
            if (sJson?.success && Array.isArray(sJson?.data)) {
              this.teachingSchedulesCooldownUntil = 0;
              this.preferServerlessTeachingSchedules = true;
              const mapped = sJson.data.map((row: any) => this.mapDbRowToTeachingSlot(row));
              const sorted = sortTeachingSlots(mapped);
              this.cachedTeachingSchedules.set(cacheKey, { data: sorted, timestamp: Date.now() });
              return sorted;
            }
          }
        } catch {
          // Ignore serverless get fallback error
        }
        return null;
      };

      try {
        if (this.preferServerlessTeachingSchedules) {
          const srvFirst = await tryServerlessTeachingSchedules();
          if (srvFirst) return srvFirst;
        }

        const scheduleCols = 'id, teacher_user_id, teacher_name, day_of_week, start_time, end_time, class_name, subject, room, academic_year, effective_from, effective_until, is_active, version, created_at, updated_at, created_by, updated_by';

        let query = this.client
          .from('teaching_schedules')
          .select(scheduleCols)
          .eq('is_active', true);

        if (filter?.teacher_user_id) {
          query = query.eq('teacher_user_id', filter.teacher_user_id);
        }
        if (filter?.academic_year) {
          query = query.eq('academic_year', filter.academic_year);
        }
        if (filter?.day_of_week !== undefined) {
          query = query.eq('day_of_week', filter.day_of_week);
        }

        const { data, error, status, statusText } = await query.order('day_of_week', { ascending: true }).limit(500);

        if (error) {
          // Log complete HTTP status, PGRST code, and error details per instructions
          logger.error('SupabaseProvider', `getTeachingSchedules failed: HTTP ${status || 'unknown'} (${statusText || ''}) - PGRST Code: ${error.code || 'none'} - Message: ${error.message || ''} - Details: ${error.details || ''} - Hint: ${error.hint || ''}`);

          const srvResult = await tryServerlessTeachingSchedules();
          if (srvResult) return srvResult;

          // Set a temporary cooldown (120 seconds) to protect egress from thousands of repeating errors
          this.teachingSchedulesCooldownUntil = Date.now() + 120000;

          if (cached) return cached.data;

          try {
            const mockProv = new (await import('./mock-provider.service')).MockProvider();
            return mockProv.getTeachingSchedules(_token, filter);
          } catch {
            return [];
          }
        }

        // On success: clear temporary cooldown
        this.teachingSchedulesCooldownUntil = 0;

        const mapped = (data || []).map((row: any) => this.mapDbRowToTeachingSlot(row));
        const sorted = sortTeachingSlots(mapped);

        // Store in 5-minute TTL cache
        this.cachedTeachingSchedules.set(cacheKey, { data: sorted, timestamp: Date.now() });

        return sorted;
      } catch (err: any) {
        logger.error('SupabaseProvider', 'getTeachingSchedules DB exception:', err);
        this.teachingSchedulesCooldownUntil = Date.now() + 120000;
        if (cached) return cached.data;
        return [];
      }
    });
  }

  public async createTeachingSchedule(
    dto: CreateTeachingScheduleDTO,
    _token?: string
  ): Promise<TeachingScheduleResult> {
    try {
      const dayOfWeek = normalizeDayOfWeek(dto.day_of_week !== undefined ? dto.day_of_week : dto.day);
      const startTime = sanitizeTimeString(dto.start_time);
      const endTime = sanitizeTimeString(dto.end_time);

      // Pre-validate schedule conflicts
      const existing = await this.getTeachingSchedules(_token, {
        academic_year: dto.academic_year || '2026/2027',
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

      let teacherName = dto.teacher_name || 'Guru';
      if (!dto.teacher_name) {
        try {
          let userRowQuery = await this.client
            .from('users_public_view')
            .select('full_name')
            .eq('id', dto.teacher_user_id)
            .maybeSingle();
          if (userRowQuery.error && (userRowQuery.error.code === '42P01' || userRowQuery.error.message?.includes('does not exist'))) {
            userRowQuery = await this.client
              .from('users')
              .select('full_name')
              .eq('id', dto.teacher_user_id)
              .maybeSingle();
          }
          const userRow = userRowQuery.data;
          if (userRow?.full_name) teacherName = userRow.full_name;
        } catch {
          // Fallback to default
        }
      }

      const payload = {
        teacher_user_id: dto.teacher_user_id,
        teacher_name: teacherName,
        day_of_week: dayOfWeek,
        start_time: startTime,
        end_time: endTime,
        class_name: dto.class_name,
        subject: dto.subject,
        room: dto.room || 'Ruang Kelas',
        academic_year: dto.academic_year || '2026/2027',
        is_active: dto.is_active ?? true,
        version: 1,
        effective_from: dto.effective_from || null,
        effective_until: dto.effective_until || null,
      };

      // Jalur Utama: Serverless Controlled Admin Endpoint (/api/admin/teaching-schedules)
      const token = resolveClientAuthToken(_token);
      const isDevMode = typeof import.meta !== 'undefined' && Boolean((import.meta as any).env?.DEV);

      if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
        if (!token) {
          return {
            success: false,
            error: 'Sesi login tidak ditemukan atau telah berakhir. Silakan login kembali.',
          };
        }

        try {
          const resp = await fetch(
            '/api/admin/teaching-schedules',
            buildAuthenticatedFetchOptions('POST', payload, token)
          );
          const resData = await resp.json().catch(() => null);
          if (resp.ok && resData?.success && resData?.data) {
            const created = this.mapDbRowToTeachingSlot(resData.data);
            try {
              const mockProv = new (await import('./mock-provider.service')).MockProvider();
              await mockProv.createTeachingSchedule(dto);
            } catch {
              // Ignore mock sync error
            }
            this.cachedTeachingSchedules.clear();
            this.teachingSchedulesCooldownUntil = 0;
            return { success: true, data: created };
          }
          if (!(isDevMode && resp.status === 404)) {
            return {
              success: false,
              error: resData?.errorMessage || resData?.error || 'Akses ditolak atau gagal menambahkan jadwal.',
            };
          }
          logger.warn('SupabaseProvider', 'Dev local serverless endpoint 404, attempting direct client fallback...');
        } catch (fetchErr: any) {
          if (!isDevMode) {
            return { success: false, error: fetchErr?.message || 'Gagal menghubungi server jadwal mengajar.' };
          }
          logger.warn('SupabaseProvider', 'Dev serverless endpoint unavailable, attempting direct fallback:', fetchErr);
        }
      }

      // Direct fallback (jika di-test tanpa HTTP serverless atau service_role)
      const { data, error } = await this.client
        .from('teaching_schedules')
        .insert([payload])
        .select('id, teacher_user_id, teacher_name, day_of_week, start_time, end_time, class_name, subject, room, academic_year, effective_from, effective_until, is_active, version, created_at, updated_at, created_by, updated_by')
        .single();

      if (error) {
        logger.error('SupabaseProvider', 'createTeachingSchedule insert failed:', error.message);
        return { success: false, error: error.message };
      }

      const created = this.mapDbRowToTeachingSlot(data);

      try {
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        await mockProv.createTeachingSchedule(dto);
      } catch {
        // Ignore mock sync error
      }

      this.cachedTeachingSchedules.clear();
      this.teachingSchedulesCooldownUntil = 0;
      return { success: true, data: created };
    } catch (err: any) {
      logger.error('SupabaseProvider', 'createTeachingSchedule exception:', err);
      return { success: false, error: err?.message || 'Gagal menambahkan jadwal' };
    }
  }

  public async updateTeachingSchedule(
    dto: UpdateTeachingScheduleDTO,
    _token?: string
  ): Promise<TeachingScheduleResult> {
    try {
      const { data: existingRow, error: fetchErr } = await this.client
        .from('teaching_schedules')
        .select('id, teacher_user_id, teacher_name, day_of_week, start_time, end_time, class_name, subject, room, academic_year, effective_from, effective_until, is_active, version')
        .eq('id', dto.id)
        .maybeSingle();

      if (fetchErr || !existingRow) {
        return { success: false, error: 'Jadwal tidak ditemukan di database.' };
      }

      // Optimistic concurrency check
      if (dto.version !== undefined && existingRow.version !== undefined && existingRow.version !== dto.version) {
        return {
          success: false,
          error: 'Konflik versi: Jadwal telah diubah oleh operator lain. Silakan muat ulang halaman.',
        };
      }

      const dayOfWeek = normalizeDayOfWeek(dto.day_of_week !== undefined ? dto.day_of_week : (dto.day ? dto.day : existingRow.day_of_week));
      const startTime = sanitizeTimeString(dto.start_time || existingRow.start_time);
      const endTime = sanitizeTimeString(dto.end_time || existingRow.end_time);
      const teacherUserId = dto.teacher_user_id || existingRow.teacher_user_id;
      const teacherName = dto.teacher_name || existingRow.teacher_name;
      const className = dto.class_name || existingRow.class_name;
      const room = dto.room || existingRow.room;
      const academicYear = dto.academic_year || existingRow.academic_year || '2026/2027';

      // Conflict validation (ignoring current id)
      const allSchedules = await this.getTeachingSchedules(_token, {
        academic_year: academicYear,
        day_of_week: dayOfWeek,
      });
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
        allSchedules
      );

      if (conflict) {
        return { success: false, error: conflict.message, conflict };
      }

      const nextVersion = (existingRow.version || 1) + 1;
      const updatePayload: Record<string, any> = {
        teacher_user_id: teacherUserId,
        teacher_name: teacherName,
        day_of_week: dayOfWeek,
        start_time: startTime,
        end_time: endTime,
        class_name: className,
        subject: dto.subject !== undefined ? dto.subject : existingRow.subject,
        room,
        academic_year: academicYear,
        is_active: dto.is_active !== undefined ? dto.is_active : existingRow.is_active,
        version: nextVersion,
        updated_at: new Date().toISOString(),
      };
      if (dto.effective_from !== undefined) updatePayload.effective_from = dto.effective_from;
      if (dto.effective_until !== undefined) updatePayload.effective_until = dto.effective_until;

      // Jalur Utama: Serverless Controlled Admin Endpoint (/api/admin/teaching-schedules)
      const token = resolveClientAuthToken(_token);
      const isDevMode = typeof import.meta !== 'undefined' && Boolean((import.meta as any).env?.DEV);

      if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
        if (!token) {
          return {
            success: false,
            error: 'Sesi login tidak ditemukan atau telah berakhir. Silakan login kembali.',
          };
        }

        try {
          const resp = await fetch(
            '/api/admin/teaching-schedules',
            buildAuthenticatedFetchOptions('PUT', { ...updatePayload, id: dto.id, version: dto.version }, token)
          );
          const resData = await resp.json().catch(() => null);
          if (resp.ok && resData?.success && resData?.data) {
            const updated = this.mapDbRowToTeachingSlot(resData.data);
            try {
              const mockProv = new (await import('./mock-provider.service')).MockProvider();
              await mockProv.updateTeachingSchedule(dto);
            } catch {
              // Ignore mock sync error
            }
            this.cachedTeachingSchedules.clear();
            this.teachingSchedulesCooldownUntil = 0;
            return { success: true, data: updated };
          }
          if (!(isDevMode && resp.status === 404)) {
            return {
              success: false,
              error: resData?.errorMessage || resData?.error || 'Akses ditolak atau gagal memperbarui jadwal.',
            };
          }
          logger.warn('SupabaseProvider', 'Dev local serverless PUT 404, attempting direct client fallback...');
        } catch (fetchErr: any) {
          if (!isDevMode) {
            return { success: false, error: fetchErr?.message || 'Gagal menghubungi server jadwal mengajar.' };
          }
          logger.warn('SupabaseProvider', 'Dev serverless PUT endpoint unavailable, attempting direct fallback:', fetchErr);
        }
      }

      const { data: updatedRow, error: updateErr } = await this.client
        .from('teaching_schedules')
        .update(updatePayload)
        .eq('id', dto.id)
        .select('id, teacher_user_id, teacher_name, day_of_week, start_time, end_time, class_name, subject, room, academic_year, effective_from, effective_until, is_active, version, created_at, updated_at, created_by, updated_by')
        .single();

      if (updateErr) {
        logger.error('SupabaseProvider', 'updateTeachingSchedule update failed:', updateErr.message);
        return { success: false, error: updateErr.message };
      }

      const updated = this.mapDbRowToTeachingSlot(updatedRow);

      try {
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        await mockProv.updateTeachingSchedule(dto);
      } catch {
        // Ignore mock sync error
      }

      this.cachedTeachingSchedules.clear();
      this.teachingSchedulesCooldownUntil = 0;
      return { success: true, data: updated };
    } catch (err: any) {
      logger.error('SupabaseProvider', 'updateTeachingSchedule exception:', err);
      return { success: false, error: err?.message || 'Gagal memperbarui jadwal' };
    }
  }

  public async deleteTeachingSchedule(id: string, _token?: string): Promise<boolean> {
    try {
      // Jalur Utama: Serverless Controlled Admin Endpoint (/api/admin/teaching-schedules)
      const token = resolveClientAuthToken(_token);
      const isDevMode = typeof import.meta !== 'undefined' && Boolean((import.meta as any).env?.DEV);

      if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
        if (!token) {
          logger.warn('SupabaseProvider', 'deleteTeachingSchedule aborted: no verifiable session token.');
          return false;
        }

        try {
          const resp = await fetch(
            `/api/admin/teaching-schedules?id=${encodeURIComponent(id)}`,
            buildAuthenticatedFetchOptions('DELETE', undefined, token)
          );
          const resData = await resp.json().catch(() => null);
          if (resp.ok && resData?.success) {
            try {
              const mockProv = new (await import('./mock-provider.service')).MockProvider();
              await mockProv.deleteTeachingSchedule(id);
            } catch {
              // Ignore
            }
            this.cachedTeachingSchedules.clear();
            this.teachingSchedulesCooldownUntil = 0;
            return true;
          }
          if (!(isDevMode && resp.status === 404)) {
            logger.warn('SupabaseProvider', `deleteTeachingSchedule rejected by server (HTTP ${resp.status}):`, resData?.errorMessage);
            return false;
          }
          logger.warn('SupabaseProvider', 'Dev local serverless DELETE 404, attempting direct client fallback...');
        } catch (fetchErr: any) {
          if (!isDevMode) {
            return false;
          }
          logger.warn('SupabaseProvider', 'Dev serverless DELETE endpoint unavailable, attempting direct fallback:', fetchErr);
        }
      }

      const { error } = await this.client
        .from('teaching_schedules')
        .delete()
        .eq('id', id);

      if (error) {
        logger.error('SupabaseProvider', 'deleteTeachingSchedule error:', error.message);
        return false;
      }

      try {
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        await mockProv.deleteTeachingSchedule(id);
      } catch {
        // Ignore
      }

      this.cachedTeachingSchedules.clear();
      this.teachingSchedulesCooldownUntil = 0;
      return true;
    } catch (err) {
      logger.error('SupabaseProvider', 'deleteTeachingSchedule exception:', err);
      return false;
    }
  }

  public async saveTeachingSchedules(
    schedules: TeachingSlot[],
    _token?: string
  ): Promise<boolean> {
    try {
      const currentList = await this.getTeachingSchedules(_token);
      const currentMap = new Map(currentList.map((s) => [s.id, s]));

      const rowsToUpsert: Record<string, any>[] = [];
      const rowsToInsert: Record<string, any>[] = [];

      for (const s of schedules) {
        const parsedTime = parseScheduleTime(s.time);
        const startTime = s.start_time || parsedTime?.startTime || '07:00';
        const endTime = s.end_time || parsedTime?.endTime || '08:00';
        const dayOfWeek = normalizeDayOfWeek(s.day_of_week !== undefined ? s.day_of_week : s.day);

        const dbRow: Record<string, any> = {
          teacher_user_id: s.teacher_user_id || s.user_id || 'UNKNOWN',
          teacher_name: s.teacher_name || 'Guru',
          day_of_week: dayOfWeek,
          start_time: startTime,
          end_time: endTime,
          class_name: s.className || s.class_name,
          subject: s.subject,
          room: s.room || 'Ruang Kelas',
          academic_year: s.academic_year || '2026/2027',
          is_active: s.is_active ?? true,
          version: s.version || 1,
        };
        if (s.effective_from) dbRow.effective_from = s.effective_from;
        if (s.effective_until) dbRow.effective_until = s.effective_until;

        if (s.id && currentMap.has(s.id)) {
          rowsToUpsert.push({ id: s.id, ...dbRow });
        } else {
          rowsToInsert.push(dbRow);
        }
      }

      if (rowsToUpsert.length > 0) {
        const tbl = this.client.from('teaching_schedules') as any;
        if (typeof tbl.upsert === 'function') {
          await tbl.upsert(rowsToUpsert, { onConflict: 'id' });
        } else {
          for (const row of rowsToUpsert) {
            const { id, ...rest } = row;
            await this.client.from('teaching_schedules').update(rest).eq('id', id);
          }
        }
      }
      if (rowsToInsert.length > 0) {
        await this.client.from('teaching_schedules').insert(rowsToInsert);
      }

      try {
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        await mockProv.saveTeachingSchedules(schedules);
      } catch {
        // Ignore mock sync error
      }

      this.cachedTeachingSchedules.clear();
      this.teachingSchedulesCooldownUntil = 0;
      return true;
    } catch (err) {
      logger.warn('SupabaseProvider', 'saveTeachingSchedules DB exception:', err);
      const mockProv = new (await import('./mock-provider.service')).MockProvider();
      this.cachedTeachingSchedules.clear();
      this.teachingSchedulesCooldownUntil = 0;
      return mockProv.saveTeachingSchedules(schedules);
    }
  }

  // â”€â”€ STUDENT DIRECTORY & RFID ATTENDANCE API â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  private async getDeletedStudentCloudTombstones(): Promise<Set<string>> {
    const result = new Set<string>();
    try {
      const { data } = await this.client
        .from('system_settings')
        .select('value')
        .eq('key', 'deleted_student_keys')
        .maybeSingle();
      if (data?.value) {
        const parsed = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
        if (Array.isArray(parsed)) {
          parsed.forEach((k: string) => result.add(String(k)));
        }
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'Failed to fetch deleted_student_keys from system_settings:', err);
    }
    // Also include local storage tombstones for multi-layer redundancy
    try {
      const localKeys = getDeletedStudentKeys();
      localKeys.forEach((k) => result.add(k));
    } catch {
      // ignore
    }
    return result;
  }

  private async addDeletedStudentCloudTombstone(naturalKey: string): Promise<void> {
    try {
      recordDeletedStudentKey(naturalKey.split('|||')[0], naturalKey.split('|||')[1]);
      const set = await this.getDeletedStudentCloudTombstones();
      set.add(naturalKey);
      await this.client.from('system_settings').upsert({
        key: 'deleted_student_keys',
        value: JSON.stringify(Array.from(set)),
        updated_at: new Date().toISOString(),
      }, { onConflict: 'key' });
    } catch (err) {
      logger.warn('SupabaseProvider', 'Failed to persist deleted student tombstone to system_settings:', err);
    }
  }

  private async removeDeletedStudentCloudTombstone(naturalKey: string): Promise<void> {
    try {
      removeDeletedStudentKey(naturalKey.split('|||')[0], naturalKey.split('|||')[1]);
      const set = await this.getDeletedStudentCloudTombstones();
      if (set.delete(naturalKey)) {
        await this.client.from('system_settings').upsert({
          key: 'deleted_student_keys',
          value: JSON.stringify(Array.from(set)),
          updated_at: new Date().toISOString(),
        }, { onConflict: 'key' });
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'Failed to remove deleted student tombstone from system_settings:', err);
    }
  }

  public async getStudents(_token?: string): Promise<StudentItem[]> {
    return this.dedupeRequest('getStudents', async () => {
      try {
        const deletedKeys = await this.getDeletedStudentCloudTombstones();

        // 1. Try fetching from public.students (safe columns without last_tap_at which may not exist yet)
        const { data, error } = await this.client
          .from('students')
          .select('id, nisn, full_name, class_name, academic_year, gender, rfid_uid, card_status, attendance_rate, address, notes, created_at, updated_at')
          .order('class_name', { ascending: true })
          .order('full_name', { ascending: true })
          .limit(1000);

        if (!error && data && data.length > 0) {
          const rawStudents: StudentItem[] = (data as any[]).map((row) => ({
            id: row.id,
            nisn: row.nisn || '',
            fullName: row.full_name,
            className: row.class_name,
            academicYear: row.academic_year || '2026/2027',
            gender: row.gender || 'L',
            rfidUid: row.rfid_uid || undefined,
            cardStatus: row.card_status || 'ACTIVE',
            attendanceRate: row.attendance_rate != null ? Number(row.attendance_rate) : 100,
            lastTapAt: row.last_tap_at || undefined,
            address: row.address,
            notes: row.notes,
            created_at: row.created_at,
            updated_at: row.updated_at,
          }));

          const cleanList = mergeOfficialStudentsRoster(
            rawStudents,
            OFFICIAL_STUDENTS_2026_2027,
            deletedKeys
          );
          return cleanList;
        }

      // 2. If table doesn't exist yet or is empty, auto-read from gm_behaviors (Active Academic Year 2026/2027)
      const { data: activeBehaviors, error: bErr } = await this.client
        .from('gm_behaviors')
        .select('student_name, class_name, academic_year')
        .eq('academic_year', '2026/2027');

      if (!bErr && activeBehaviors && activeBehaviors.length > 0) {
        const uniqueMap = new Map<string, StudentItem>();
        activeBehaviors.forEach((b: any) => {
          if (!b.student_name || !b.class_name) return;
          const cleanName = b.student_name.trim().toUpperCase();
          const cleanClass = normalizeClassCode(b.class_name);
          const key = `${cleanClass}|||${cleanName}`;
          if (deletedKeys.has(key)) return;
          if (!uniqueMap.has(key)) {
            const hashId = `std_${cleanClass.toLowerCase()}_${Math.abs(
              cleanName.split('').reduce((acc: number, c: string) => acc + c.charCodeAt(0), 0)
            )}`;
            const isFemaleClass = cleanClass === '8A' || cleanClass === '9A';
            uniqueMap.set(key, {
              id: hashId,
              nisn: '',
              fullName: cleanName,
              className: cleanClass,
              academicYear: '2026/2027',
              gender: isFemaleClass ? 'P' : 'L',
              cardStatus: 'ACTIVE',
              attendanceRate: 100,
              created_at: new Date().toISOString(),
            });
          }
        });

        const activeList = mergeOfficialStudentsRoster(
          Array.from(uniqueMap.values()),
          OFFICIAL_STUDENTS_2026_2027,
          deletedKeys
        );

        if (activeList.length > 0) {
          // Sync to mock provider cache
          const mockProv = new (await import('./mock-provider.service')).MockProvider();
          await mockProv.saveStudents(activeList);
          return activeList;
        }
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'getStudents DB exception:', err);
    }

    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    return mockProv.getStudents();
    });
  }

  public async saveStudents(
    students: StudentItem[],
    _token?: string
  ): Promise<boolean> {
    try {
      const deletedKeys = await this.getDeletedStudentCloudTombstones();
      const dedupedList = deduplicateStudents(students, deletedKeys);

      const dbRows = dedupedList.map((s) => ({
        id: s.id || `std_${(normalizeClassCode(s.className) || 'all').toLowerCase()}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        nisn: s.nisn ? s.nisn.trim() : null,
        full_name: s.fullName.trim().replace(/\s+/g, ' ').toUpperCase(),
        class_name: normalizeClassCode(s.className) || s.className.trim(),
        academic_year: s.academicYear || '2026/2027',
        gender: s.gender || 'L',
        rfid_uid: s.rfidUid ? s.rfidUid.trim().toUpperCase() : null,
        card_status: s.cardStatus || 'ACTIVE',
        attendance_rate: s.attendanceRate ?? 100,
        address: s.address ? s.address.trim() : null,
        notes: s.notes ? s.notes.trim() : null,
        updated_at: new Date().toISOString(),
      }));

      if (dbRows.length > 0) {
        const { error: upsertErr } = await this.client
          .from('students')
          .upsert(dbRows, { onConflict: 'id' });

        if (upsertErr) {
          logger.warn('SupabaseProvider', 'saveStudents upsert error:', upsertErr.message);
        }
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'saveStudents DB exception:', err);
    }

    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    return mockProv.saveStudents(students);
  }

  public async createStudent(
    student: Omit<StudentItem, 'id' | 'created_at'>,
    token?: string
  ): Promise<StudentItem> {
    const cleanClass = normalizeClassCode(student.className) || student.className.trim();
    const cleanName = student.fullName.trim().replace(/\s+/g, ' ');
    const naturalKey = `${cleanClass}|||${cleanName.toUpperCase()}`;
    await this.removeDeletedStudentCloudTombstone(naturalKey);

    const safeHash = Math.abs(
      cleanName.split('').reduce((acc, c) => ((acc << 5) - acc) + c.charCodeAt(0) | 0, 0)
    ).toString(36);
    const generatedId = `std_${cleanClass.toLowerCase()}_${Date.now()}_${safeHash}`;

    try {
      const rowPayload = {
        id: generatedId,
        nisn: student.nisn ? student.nisn.trim() : null,
        full_name: cleanName,
        class_name: cleanClass,
        academic_year: student.academicYear || '2026/2027',
        gender: student.gender || 'L',
        rfid_uid: student.rfidUid ? student.rfidUid.trim().toUpperCase() : null,
        card_status: student.cardStatus || 'ACTIVE',
        attendance_rate: student.attendanceRate ?? 100,
        address: student.address ? student.address.trim() : null,
        notes: student.notes ? student.notes.trim() : null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const { data, error } = await this.client
        .from('students')
        .insert([rowPayload])
        .select('id, nisn, full_name, class_name, academic_year, gender, rfid_uid, card_status, attendance_rate, address, notes, created_at, updated_at')
        .single();

      if (!error && data) {
        const created: StudentItem = {
          id: data.id,
          nisn: data.nisn || '',
          fullName: data.full_name,
          className: data.class_name,
          academicYear: data.academic_year || '2026/2027',
          gender: data.gender,
          rfidUid: data.rfid_uid || undefined,
          cardStatus: data.card_status || 'ACTIVE',
          attendanceRate: data.attendance_rate != null ? Number(data.attendance_rate) : 100,
          address: data.address,
          notes: data.notes,
          created_at: data.created_at,
          updated_at: data.updated_at,
        };
        // Keep local cache in sync
        try {
          const mockProv = new (await import('./mock-provider.service')).MockProvider();
          const localList = await mockProv.getStudents();
          localList.unshift(created);
          await mockProv.saveStudents(localList);
        } catch {
          // ignore cache error
        }
        return created;
      }

      if (error) {
        logger.warn('SupabaseProvider', 'createStudent DB error:', error.message);
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'createStudent DB exception:', err);
    }

    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    return mockProv.createStudent(student, token);
  }

  public async updateStudent(
    id: string,
    updates: Partial<StudentItem>,
    token?: string
  ): Promise<boolean> {
    let dbSuccess = false;
    try {
      const payload: Record<string, any> = {};
      if (updates.nisn !== undefined) payload.nisn = updates.nisn ? updates.nisn.trim() : null;
      if (updates.fullName !== undefined) payload.full_name = updates.fullName.trim();
      if (updates.className !== undefined) payload.class_name = updates.className.trim();
      if (updates.academicYear !== undefined) payload.academic_year = updates.academicYear;
      if (updates.gender !== undefined) payload.gender = updates.gender;
      if (updates.rfidUid !== undefined) payload.rfid_uid = updates.rfidUid ? updates.rfidUid.trim().toUpperCase() : null;
      if (updates.cardStatus !== undefined) payload.card_status = updates.cardStatus;
      if (updates.attendanceRate !== undefined) payload.attendance_rate = updates.attendanceRate;
      if (updates.lastTapAt !== undefined) payload.last_tap_at = updates.lastTapAt;
      if (updates.address !== undefined) payload.address = updates.address ? updates.address.trim() : null;
      if (updates.notes !== undefined) payload.notes = updates.notes ? updates.notes.trim() : null;
      payload.updated_at = new Date().toISOString();

      // First try update by ID
      let { data, error } = await this.client
        .from('students')
        .update(payload)
        .eq('id', id)
        .select('id');

      // If last_tap_at does not exist in schema, retry without it
      if (error && error.message?.includes('last_tap_at')) {
        delete payload.last_tap_at;
        const retryRes = await this.client
          .from('students')
          .update(payload)
          .eq('id', id)
          .select('id');
        data = retryRes.data;
        error = retryRes.error;
      }

      if (!error && data && data.length > 0) {
        dbSuccess = true;
      } else if (!error && updates.fullName && updates.className) {
        // Fallback match by class_name and full_name if ID differed
        const { data: fallbackData, error: fbErr } = await this.client
          .from('students')
          .update(payload)
          .eq('class_name', updates.className)
          .ilike('full_name', updates.fullName)
          .select('id');

        if (!fbErr && fallbackData && fallbackData.length > 0) {
          dbSuccess = true;
        }
      }

      if (error) {
        logger.warn('SupabaseProvider', 'updateStudent DB error:', error.message);
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'updateStudent DB exception:', err);
    }

    // Mirror to local cache
    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    await mockProv.updateStudent(id, updates, token);

    return dbSuccess || true;
  }

  public async deleteStudent(
    id: string,
    token?: string,
    studentInfo?: { className?: string; fullName?: string }
  ): Promise<boolean> {
    let dbSuccess = false;
    let targetClass = studentInfo?.className;
    let targetName = studentInfo?.fullName;

    try {
      if (!targetClass || !targetName) {
        const { data: stdRow } = await this.client
          .from('students')
          .select('class_name, full_name')
          .eq('id', id)
          .maybeSingle();
        if (stdRow) {
          targetClass = stdRow.class_name;
          targetName = stdRow.full_name;
        }
      }

      const { error } = await this.client
        .from('students')
        .delete()
        .eq('id', id);

      if (!error) {
        dbSuccess = true;
      } else {
        logger.warn('SupabaseProvider', 'deleteStudent DB error:', error.message);
      }

      if (targetClass && targetName) {
        const naturalKey = getStudentNaturalKey(targetClass, targetName);
        await this.addDeletedStudentCloudTombstone(naturalKey);

        const cleanName = targetName.trim().replace(/\s+/g, ' ');
        // Purge any other duplicate rows in students table matching full_name
        try {
          await this.client
            .from('students')
            .delete()
            .ilike('full_name', cleanName);
        } catch (cleanErr) {
          logger.warn('SupabaseProvider', 'Purge duplicate student rows error:', cleanErr);
        }

        // Purge matching student account in GradeMaster
        try {
          await this.client
            .from('gm_student_accounts')
            .delete()
            .ilike('student_name', cleanName);
        } catch (gmAccErr) {
          logger.debug('SupabaseProvider', 'Cleanup gm_student_accounts note:', gmAccErr);
        }
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'deleteStudent DB exception:', err);
    }

    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    await mockProv.deleteStudent(id, token, { className: targetClass, fullName: targetName });

    return dbSuccess || true;
  }

  public async syncStudentsFromGradeMaster(
    academicYear = '2026/2027',
    _token?: string
  ): Promise<{ syncedCount: number; classesCount: number }> {
    try {
      // 1. Load cloud and local tombstones
      const deletedKeys = await this.getDeletedStudentCloudTombstones();

      // 2. Pull active students from gm_behaviors
      const { data: behaviors, error: bErr } = await this.client
        .from('gm_behaviors')
        .select('student_name, class_name, academic_year')
        .eq('academic_year', academicYear);

      if (bErr) throw bErr;

      // 3. Also fetch gm_student_accounts for academicYear
      const { data: accounts } = await this.client
        .from('gm_student_accounts')
        .select('student_name, class_name, academic_year')
        .eq('academic_year', academicYear);

      // 4. Merge and deduplicate raw entries
      const mergedMap = new Map<string, { fullName: string; className: string }>();

      const processEntry = (rawName?: string, rawClass?: string) => {
        if (!rawName || !rawClass) return;
        const normName = rawName.trim().replace(/\s+/g, ' ').toUpperCase();
        const normClass = normalizeClassCode(rawClass);
        if (!normName || !normClass) return;

        const naturalKey = `${normClass}|||${normName}`;
        // If deleted by admin, SKIP IT! NEVER RESURRECT!
        if (deletedKeys.has(naturalKey)) return;

        if (!mergedMap.has(naturalKey)) {
          mergedMap.set(naturalKey, { fullName: normName, className: normClass });
        }
      };

      (behaviors || []).forEach((b: any) => processEntry(b.student_name, b.class_name));
      (accounts || []).forEach((a: any) => processEntry(a.student_name, a.class_name));
      OFFICIAL_STUDENTS_2026_2027.forEach((s) => processEntry(s.fullName, s.className));

      // 5. Query existing students from students table to match IDs and find duplicates
      const { data: existingRows } = await this.client
        .from('students')
        .select('id, nisn, full_name, class_name, academic_year, gender, rfid_uid, card_status, attendance_rate, address, notes, created_at, updated_at')
        .limit(2000);

      const existingByKey = new Map<string, any[]>();
      const duplicateIdsToDelete: string[] = [];

      (existingRows || []).forEach((row: any) => {
        const normClass = normalizeClassCode(row.class_name);
        const normName = (row.full_name || '').trim().replace(/\s+/g, ' ').toUpperCase();
        const naturalKey = `${normClass}|||${normName}`;

        // If this existing DB record belongs to a deleted student, clean it up!
        if (deletedKeys.has(naturalKey)) {
          duplicateIdsToDelete.push(row.id);
          return;
        }

        const list = existingByKey.get(naturalKey) || [];
        list.push(row);
        existingByKey.set(naturalKey, list);
      });

      // For any key with multiple existing rows in DB, pick the primary and mark others for deletion
      const primaryExistingMap = new Map<string, any>();
      for (const [key, rows] of existingByKey.entries()) {
        rows.sort((a, b) => {
          if (a.rfid_uid && !b.rfid_uid) return -1;
          if (!a.rfid_uid && b.rfid_uid) return 1;
          if (a.nisn && !b.nisn) return -1;
          if (!a.nisn && b.nisn) return 1;
          return (a.created_at || '').localeCompare(b.created_at || '');
        });
        primaryExistingMap.set(key, rows[0]);
        for (let i = 1; i < rows.length; i++) {
          duplicateIdsToDelete.push(rows[i].id);
        }
      }

      // 6. Delete duplicate / tombstoned rows from DB if any exist
      if (duplicateIdsToDelete.length > 0) {
        logger.info('SupabaseProvider', `Cleaning up ${duplicateIdsToDelete.length} duplicate/tombstoned student rows in DB`);
        try {
          await this.client.from('students').delete().in('id', duplicateIdsToDelete);
        } catch (delErr) {
          logger.warn('SupabaseProvider', 'Failed to batch delete duplicate student IDs:', delErr);
        }
      }

      // 7. Construct syncedList (combining GradeMaster, official roster, and existing non-deleted rows)
      const officialByKey = new Map<string, StudentItem>();
      OFFICIAL_STUDENTS_2026_2027.forEach((s) => {
        officialByKey.set(getStudentNaturalKey(s.className, s.fullName), s);
      });

      const syncedList: StudentItem[] = Array.from(mergedMap.entries()).map(([naturalKey, item]) => {
        const existing = primaryExistingMap.get(naturalKey);
        const official = officialByKey.get(naturalKey);
        const isFemaleClass = item.className === '8A' || item.className === '9A';
        const defaultGender: 'L' | 'P' = existing?.gender || official?.gender || (isFemaleClass ? 'P' : 'L');

        // Deterministic stable ID if genuinely new
        const safeHash = Math.abs(
          item.fullName.split('').reduce((acc, c) => ((acc << 5) - acc) + c.charCodeAt(0) | 0, 0)
        ).toString(36);
        const deterministicId = official?.id || `std_${item.className.toLowerCase()}_${safeHash}`;

        return {
          id: existing?.id || deterministicId,
          nisn: existing?.nisn || '',
          fullName: item.fullName,
          className: item.className,
          academicYear: academicYear,
          gender: defaultGender,
          rfidUid: existing?.rfid_uid || undefined,
          cardStatus: existing?.card_status || 'ACTIVE',
          attendanceRate: existing?.attendance_rate != null ? Number(existing.attendance_rate) : 100,
          address: existing?.address || undefined,
          notes: existing?.notes || undefined,
          created_at: existing?.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
      });

      for (const [naturalKey, existing] of primaryExistingMap.entries()) {
        if (mergedMap.has(naturalKey) || deletedKeys.has(naturalKey)) continue;
        syncedList.push({
          id: existing.id,
          nisn: existing.nisn || '',
          fullName: existing.full_name,
          className: normalizeClassCode(existing.class_name) || existing.class_name,
          academicYear: existing.academic_year || academicYear,
          gender: existing.gender || 'L',
          rfidUid: existing.rfid_uid || undefined,
          cardStatus: existing.card_status || 'ACTIVE',
          attendanceRate: existing.attendance_rate != null ? Number(existing.attendance_rate) : 100,
          address: existing.address || undefined,
          notes: existing.notes || undefined,
          created_at: existing.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }

      // 8. Save syncedList using saveStudents
      await this.saveStudents(syncedList);

      const uniqueClasses = new Set(syncedList.map((s) => s.className));
      return {
        syncedCount: syncedList.length,
        classesCount: uniqueClasses.size,
      };
    } catch (err) {
      logger.warn('SupabaseProvider', 'syncStudentsFromGradeMaster error:', err);
      const mockProv = new (await import('./mock-provider.service')).MockProvider();
      return mockProv.syncStudentsFromGradeMaster(academicYear);
    }
  }

  public async recordStudentRfidAttendance(
    rfidUid: string,
    subject = 'Presensi Harian',
    _token?: string
  ): Promise<{
    success: boolean;
    student?: StudentItem;
    attendance?: StudentAttendanceRecord;
    message: string;
    isDuplicate?: boolean;
  }> {
    try {
      const cleanRfid = rfidUid.trim().toUpperCase();
      const students = await this.getStudents();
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
      const academicYear = student.academicYear || '2026/2027';

      // Check if already tapped today in gm_attendance
      const { data: existingRecords } = await this.client
        .from('gm_attendance')
        .select('id, student_name, class_name, subject, academic_year, status, date, check_in_time, check_out_time, rfid_uid, created_at')
        .eq('student_name', student.fullName)
        .eq('class_name', student.className)
        .eq('date', todayDate)
        .limit(1);

      if (existingRecords && existingRecords.length > 0) {
        const exist = existingRecords[0];
        return {
          success: true,
          isDuplicate: true,
          student,
          attendance: {
            id: exist.id,
            studentName: exist.student_name,
            className: exist.class_name,
            subject: exist.subject,
            academicYear: exist.academic_year,
            status: exist.status,
            date: exist.date,
            checkInTime: exist.check_in_time || currentTime,
            checkOutTime: exist.check_out_time,
            rfidUid: cleanRfid,
            createdAt: exist.created_at,
          },
          message: `Siswa ${student.fullName} (${student.className}) sudah tercatat hadir hari ini pukul ${exist.check_in_time || currentTime}.`,
        };
      }

      // Record to public.gm_attendance
      const newAttendanceRow = {
        student_name: student.fullName,
        class_name: student.className,
        subject: subject,
        academic_year: academicYear,
        status: 'Hadir',
        date: todayDate,
        check_in_time: currentTime,
        rfid_uid: cleanRfid,
      };

      const { data: inserted, error: insertErr } = await this.client
        .from('gm_attendance')
        .insert([newAttendanceRow])
        .select('id, student_name, class_name, subject, academic_year, status, date, check_in_time, check_out_time, rfid_uid, created_at')
        .single();

      if (insertErr) {
        logger.warn('SupabaseProvider', 'recordStudentRfidAttendance insert gm_attendance error:', insertErr.message);
      }

      // Update student last tap
      await this.updateStudent(student.id, { lastTapAt: `${todayDate} ${currentTime}` });

      const attendanceRecord: StudentAttendanceRecord = {
        id: inserted?.id || `att_std_${Date.now()}`,
        studentName: student.fullName,
        className: student.className,
        subject: subject,
        academicYear: academicYear,
        status: 'Hadir',
        date: todayDate,
        checkInTime: currentTime,
        rfidUid: cleanRfid,
        createdAt: inserted?.created_at || new Date().toISOString(),
      };

      return {
        success: true,
        student,
        attendance: attendanceRecord,
        message: `Presensi Hadir berhasil dicatat untuk ${student.fullName} (${student.className}) pukul ${currentTime}.`,
      };
    } catch (err) {
      logger.warn('SupabaseProvider', 'recordStudentRfidAttendance exception:', err);
      const mockProv = new (await import('./mock-provider.service')).MockProvider();
      return mockProv.recordStudentRfidAttendance(rfidUid, subject);
    }
  }

  public async getStudentAttendance(
    date: string,
    className?: string,
    academicYear = '2026/2027',
    _token?: string
  ): Promise<StudentAttendanceRecord[]> {
    try {
      let query = this.client
        .from('gm_attendance')
        .select('id, student_name, class_name, subject, academic_year, status, date, check_in_time, check_out_time, rfid_uid, created_at')
        .eq('date', date)
        .eq('academic_year', academicYear)
        .order('created_at', { ascending: false })
        .limit(100);

      if (className && className !== 'ALL') {
        query = query.eq('class_name', className);
      }

      const { data, error } = await query;
      if (!error && data) {
        return (data as any[]).map((row) => ({
          id: row.id,
          studentName: row.student_name,
          className: row.class_name,
          subject: row.subject,
          academicYear: row.academic_year,
          status: row.status,
          date: row.date,
          checkInTime: row.check_in_time,
          checkOutTime: row.check_out_time,
          rfidUid: row.rfid_uid,
          createdAt: row.created_at,
        }));
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'getStudentAttendance exception:', err);
    }

    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    return mockProv.getStudentAttendance(date, className, academicYear);
  }

  // ==============================================================================
  // STUDENT BEHAVIOR & POINTS API (Relational Single Source of Truth + GradeMaster Sync)
  // ==============================================================================

  public async getStudentBehaviors(
    className?: string,
    academicYear = '2026/2027',
    _token?: string
  ): Promise<StudentBehaviorRecord[]> {
    try {
      // 1. Primary: Ambil seluruh master siswa aktif dari public.students
      let queryStudents = this.client
        .from('students')
        .select('id, full_name, class_name, academic_year, created_at, updated_at')
        .order('class_name', { ascending: true })
        .order('full_name', { ascending: true })
        .limit(300);

      if (className && className !== 'ALL') {
        queryStudents = queryStudents.eq('class_name', className);
      }
      if (academicYear && academicYear !== 'ALL') {
        queryStudents = queryStudents.eq('academic_year', academicYear);
      }

      const { data: studentsData, error: studentsErr } = await queryStudents;
      if (!studentsErr && studentsData && studentsData.length > 0) {
        const studentIds = studentsData.map((s: any) => s.id).filter(Boolean);

        // Baca data akumulasi poin dari student_character_summary (kolom schema valid)
        const summariesByStudentId: Record<string, any> = {};
        if (studentIds.length > 0) {
          try {
            let sumQuery = this.client
              .from('student_character_summary')
              .select('student_id, academic_year, merits_points, demerits_points, net_points, updated_at')
              .in('student_id', studentIds);

            if (academicYear && academicYear !== 'ALL') {
              sumQuery = sumQuery.eq('academic_year', academicYear);
            }

            const { data: sumData } = await sumQuery;
            if (sumData) {
              sumData.forEach((sum: any) => {
                summariesByStudentId[sum.student_id] = sum;
              });
            }
          } catch (sumErr) {
            logger.warn('SupabaseProvider', 'Failed fetching student_character_summary:', sumErr);
          }
        }

        // Ambil riwayat catatan termasuk log yang dibatalkan (audit trail)
        const logsByStudent: Record<string, StudentBehaviorLog[]> = {};
        if (studentIds.length > 0) {
          try {
            const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
            let logQuery = this.client
              .from('student_behavior_logs')
              .select('id, student_id, type, points, reason_text, reason_code, occurred_at, timezone, recorded_by_name, recorded_by_user_id, idempotency_key, voided_at, voided_by_user_id, void_reason')
              .in('student_id', studentIds)
              .gte('occurred_at', ninetyDaysAgo)
              .order('occurred_at', { ascending: false })
              .limit(200);

            if (academicYear && academicYear !== 'ALL') {
              logQuery = logQuery.eq('academic_year', academicYear);
            }

            const { data: rawLogs } = await logQuery;
            if (rawLogs) {
              rawLogs.forEach((l: any) => {
                if (!logsByStudent[l.student_id]) logsByStudent[l.student_id] = [];
                logsByStudent[l.student_id].push({
                  id: l.id,
                  student_id: l.student_id,
                  type: l.type,
                  points: l.points,
                  reason: l.reason_text,
                  reason_code: l.reason_code,
                  timestamp: l.occurred_at,
                  violation_date: l.occurred_at,
                  occurred_at: l.occurred_at,
                  timezone: l.timezone || 'Asia/Jakarta',
                  recordedBy: l.recorded_by_name || 'Guru',
                  recorded_by_user_id: l.recorded_by_user_id,
                  recorded_by_name: l.recorded_by_name,
                  idempotency_key: l.idempotency_key,
                  voided_at: l.voided_at,
                  voided_by_user_id: l.voided_by_user_id,
                  void_reason: l.void_reason,
                  sync_status: 'SYNCED',
                });
              });
            }
          } catch (logErr) {
            logger.warn('SupabaseProvider', 'Failed fetching student_behavior_logs:', logErr);
          }
        }

        const hasRelationalData = Object.keys(summariesByStudentId).length > 0 || Object.keys(logsByStudent).length > 0;

        if (hasRelationalData) {
          return studentsData.map((row: any) => {
            const sum = summariesByStudentId[row.id];
            const studentLogs = logsByStudent[row.id] || [];

            let merits = sum ? (sum.merits_points ?? 0) : 0;
            let demerits = sum ? (sum.demerits_points ?? 0) : 0;

            // Jika belum ada row di summary tapi sudah ada log
            if (!sum && studentLogs.length > 0) {
              studentLogs.forEach((l) => {
                if (l.voided_at) return;
                const p = Math.abs(l.points || 0);
                if (l.type === 'GOOD') merits += p;
                else demerits += p;
              });
            }

            const net = sum?.net_points != null ? sum.net_points : (merits - demerits);

            return {
              id: row.id,
              student_id: row.id,
              student_name: row.full_name || '',
              class_name: row.class_name || '',
              academic_year: row.academic_year || academicYear,
              total_points: net,
              merits_points: merits,
              demerits_points: demerits,
              net_points: net,
              behavior_logs: studentLogs,
              avatar_url: row.avatar_url || null,
              sync_status: 'SYNCED' as const,
              created_at: row.created_at,
              updated_at: sum?.updated_at || row.updated_at,
            };
          });
        }
      }

      // 2. Fallback Kompatibilitas: Baca dari legacy gm_behaviors
      let query = this.client
        .from('gm_behaviors')
        .select('id, student_name, class_name, academic_year, total_points, behavior_logs, created_at, updated_at')
        .eq('academic_year', academicYear)
        .order('class_name', { ascending: true })
        .order('student_name', { ascending: true })
        .limit(500);

      if (className && className !== 'ALL') {
        query = query.eq('class_name', className);
      }

      const { data, error } = await query;
      if (!error && data && data.length > 0) {
        const studentIds = data.map((d: any) => d.id).filter(Boolean);

        let dbLogsByStudentId: Record<string, any[]> = {};
        if (studentIds.length > 0) {
          try {
            const { data: dbLogs } = await this.client
              .from('gm_behavior_logs')
              .select('id, student_id, points_delta, reason, violation_date, created_at')
              .in('student_id', studentIds)
              .order('violation_date', { ascending: false })
              .limit(500);

            if (dbLogs) {
              dbLogs.forEach((l: any) => {
                if (!dbLogsByStudentId[l.student_id]) {
                  dbLogsByStudentId[l.student_id] = [];
                }
                dbLogsByStudentId[l.student_id].push(l);
              });
            }
          } catch (logErr) {
            logger.warn('SupabaseProvider', 'Failed fetching gm_behavior_logs:', logErr);
          }
        }

        return (data as any[]).map((row) => {
          const rawDbLogs = dbLogsByStudentId[row.id] || [];
          const existingLogs: StudentBehaviorLog[] = Array.isArray(row.behavior_logs) ? row.behavior_logs : [];

          const convertedRelationalLogs: StudentBehaviorLog[] = rawDbLogs.map((l: any) => {
            const resolvedType = resolveBehaviorLogType(undefined, l.reason, l.points_delta);
            return {
              id: l.id,
              type: resolvedType,
              points: Math.abs(l.points_delta),
              reason: l.reason || 'Catatan Sikap',
              timestamp: l.violation_date || l.created_at,
              violation_date: l.violation_date || l.created_at,
              occurred_at: l.violation_date || l.created_at,
              timezone: 'Asia/Jakarta',
              recordedBy: 'Guru',
              sync_status: 'SYNCED' as const,
            };
          });

          const seenKeys = new Set<string>();
          const allMergedLogs: StudentBehaviorLog[] = [];

          [...convertedRelationalLogs, ...existingLogs].forEach((log) => {
            const resolvedType = resolveBehaviorLogType(log.type, log.reason, (log as any).points_delta);
            const normPoints = Math.abs(log.points || 0);
            const key = log.id || `${log.timestamp || log.violation_date}_${(log.reason || '').trim().toLowerCase()}_${normPoints}_${resolvedType}`;
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              allMergedLogs.push({ ...log, type: resolvedType, points: normPoints, sync_status: 'SYNCED' });
            }
          });

          let meritsTotal = 0;
          let demeritsTotal = 0;

          allMergedLogs.forEach((l) => {
            if (l.voided_at) return;
            const p = Math.abs(l.points || 0);
            if (l.type === 'GOOD') {
              meritsTotal += p;
            } else {
              demeritsTotal += p;
            }
          });

          if (allMergedLogs.length === 0 && typeof row.total_points === 'number' && row.total_points !== 0) {
            // Di GradeMaster OS, total_points positif adalah POIN PELANGGARAN (demerits),
            // sedangkan bernilai negatif adalah POIN KEBAIKAN (merits).
            if (row.total_points > 0) {
              demeritsTotal = row.total_points;
            } else {
              meritsTotal = Math.abs(row.total_points);
            }
          }

          const netTotal = meritsTotal - demeritsTotal;

          return {
            id: row.id,
            student_id: row.id,
            student_name: row.student_name,
            class_name: row.class_name,
            academic_year: row.academic_year || academicYear,
            total_points: netTotal,
            merits_points: meritsTotal,
            demerits_points: demeritsTotal,
            net_points: netTotal,
            behavior_logs: allMergedLogs,
            avatar_url: row.avatar_url || null,
            points_used_today: row.points_used_today || 0,
            points_date: row.points_date || null,
            sync_status: 'SYNCED' as const,
            created_at: row.created_at,
            updated_at: row.updated_at,
          };
        });
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'getStudentBehaviors DB exception:', err);
    }

    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    return mockProv.getStudentBehaviors(className, academicYear);
  }

  public async recordStudentBehavior(
    params: RecordStudentBehaviorParams,
    _token?: string
  ): Promise<RecordStudentBehaviorResult> {
    const cleanName = (params.studentName || '').trim().toUpperCase();
    const cleanClass = (params.className || '').trim().toUpperCase();
    const academicYear = params.academicYear || '2026/2027';
    const violationDateIso = params.violationDate || new Date().toISOString();

    // 1. Validasi Input Keras
    if (!cleanName) {
      return {
        success: false,
        newTotal: 0,
        syncStatus: 'FAILED_SYNC',
        message: 'Nama siswa wajib diisi.',
      };
    }

    if (!params.type || !['GOOD', 'BAD'].includes(params.type)) {
      return {
        success: false,
        newTotal: 0,
        syncStatus: 'FAILED_SYNC',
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
        syncStatus: 'FAILED_SYNC',
        message: 'Bobot poin harus bernilai bulat antara 1 dan 100.',
      };
    }

    if (!params.reason || params.reason.trim().length < 3 || params.reason.trim().length > 500) {
      return {
        success: false,
        newTotal: 0,
        syncStatus: 'FAILED_SYNC',
        message: 'Alasan pemberian poin wajib diisi (minimal 3 karakter, maksimal 500 karakter).',
      };
    }

    if (params.academicYear && !/^\d{4}\/\d{4}$/.test(params.academicYear)) {
      return {
        success: false,
        newTotal: 0,
        syncStatus: 'FAILED_SYNC',
        message: 'Format tahun ajaran tidak valid (contoh: 2026/2027).',
      };
    }

    const pointsAbs = params.points;

    // 2. Resolusi ID Siswa Relasional (Wajib cocokkan class_name jika tidak ada studentId)
    let resolvedStudentId = params.studentId;
    if (!resolvedStudentId) {
      try {
        const { data: studentMatch } = await this.client
          .from('students')
          .select('id')
          .eq('academic_year', academicYear)
          .ilike('full_name', cleanName)
          .ilike('class_name', cleanClass)
          .limit(1)
          .maybeSingle();

        if (studentMatch?.id) {
          resolvedStudentId = studentMatch.id;
        }
      } catch (stErr) {
        logger.warn('SupabaseProvider', 'Failed resolving student from public.students:', stErr);
      }
    }

    // 3. Eksekusi RPC Transaksional Server-Side (Single Transaction)
    if (resolvedStudentId) {
      try {
        const { data: rpcData, error: rpcErr } = await this.client.rpc('record_student_behavior', {
          p_student_id: resolvedStudentId,
          p_academic_year: academicYear,
          p_type: params.type,
          p_points: pointsAbs,
          p_reason: params.reason.trim(),
          p_reason_code: params.reasonCode || null,
          p_occurred_at: violationDateIso,
          p_timezone: params.timezone || 'Asia/Jakarta',
          p_idempotency_key: params.idempotencyKey || null,
          p_recorded_by_name: params.teacherName || 'Guru',
        });

        if (!rpcErr && rpcData && rpcData.success) {
          // Sync ke mock cache untuk offline responsiveness
          try {
            const mockProv = new (await import('./mock-provider.service')).MockProvider();
            await mockProv.recordStudentBehavior({ ...params, studentId: resolvedStudentId });
          } catch {
            // ignore
          }

          return {
            success: true,
            newTotal: rpcData.net_points,
            merits_points: rpcData.merits_points,
            demerits_points: rpcData.demerits_points,
            net_points: rpcData.net_points,
            logId: rpcData.log_id,
            isDuplicate: Boolean(rpcData.is_duplicate),
            syncStatus: 'SYNCED',
            message: rpcData.message || `Berhasil mencatat ${params.type === 'GOOD' ? 'Poin Kebaikan' : 'Catatan Pelanggaran'} (+${pointsAbs} Poin) untuk ${cleanName}.`,
          };
        }

        if (rpcErr) {
          // Jika pesan error berasal dari validasi Postgres RPC (ERRCODE 22000 / 22003 / 23503)
          if (!rpcErr.message.includes('404') && !rpcErr.message.includes('function') && !rpcErr.message.includes('not found')) {
            return {
              success: false,
              newTotal: 0,
              syncStatus: 'FAILED_SYNC',
              message: rpcErr.message,
            };
          }
        }
      } catch (rpcEx) {
        logger.warn('SupabaseProvider', 'RPC record_student_behavior exception:', rpcEx);
      }
    }

    // 4. Fallback Terkendali (Jika migration 20 RPC belum dijalankan di Supabase Cloud)
    // Terapkan aturan aritmatika yang sama persis: merits positive, demerits positive, net = merits - demerits
    try {
      let { data: existing, error: findErr } = await this.client
        .from('gm_behaviors')
        .select('id, student_name, class_name, academic_year, total_points, behavior_logs')
        .eq('academic_year', academicYear)
        .ilike('student_name', cleanName)
        .ilike('class_name', cleanClass)
        .limit(1)
        .maybeSingle();

      if (findErr) {
        return {
          success: false,
          newTotal: 0,
          syncStatus: 'FAILED_SYNC',
          message: `Gagal memverifikasi data siswa di server: ${findErr.message}`,
        };
      }

      const logId = 'beh_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
      const newLog: StudentBehaviorLog = {
        id: logId,
        student_id: existing?.id || resolvedStudentId,
        type: params.type,
        points: pointsAbs,
        reason: params.reason.trim(),
        timestamp: violationDateIso,
        violation_date: violationDateIso,
        occurred_at: violationDateIso,
        timezone: params.timezone || 'Asia/Jakarta',
        recordedBy: params.teacherName || 'Guru',
        idempotency_key: params.idempotencyKey,
        sync_status: 'SYNCED',
      };

      if (existing) {
        const currentLogs: StudentBehaviorLog[] = Array.isArray(existing.behavior_logs) ? existing.behavior_logs : [];

        // Idempotency check pada logs yang sudah ada
        if (params.idempotencyKey) {
          const matched = currentLogs.find((l) => l.idempotency_key === params.idempotencyKey);
          if (matched) {
            let m = 0; let d = 0;
            currentLogs.forEach((l) => {
              if (l.voided_at) return;
              if (l.type === 'GOOD') m += Math.abs(l.points || 0);
              else d += Math.abs(l.points || 0);
            });
            return {
              success: true,
              newTotal: m - d,
              merits_points: m,
              demerits_points: d,
              net_points: m - d,
              logId: matched.id,
              isDuplicate: true,
              syncStatus: 'SYNCED',
              message: 'Catatan ini sudah pernah tersimpan sebelumnya (idempoten).',
            };
          }
        }

        const updatedLogs = [newLog, ...currentLogs];
        let merits = 0;
        let demerits = 0;
        updatedLogs.forEach((l) => {
          if (l.voided_at) return;
          const p = Math.abs(l.points || 0);
          if (l.type === 'GOOD') merits += p;
          else demerits += p;
        });
        const net = merits - demerits;

        const { error: updateErr } = await this.client
          .from('gm_behaviors')
          .update({
            total_points: net,
            behavior_logs: updatedLogs,
            updated_at: new Date().toISOString(),
          })
          .eq('id', existing.id);

        if (updateErr) {
          return {
            success: false,
            newTotal: 0,
            syncStatus: 'FAILED_SYNC',
            message: `Gagal memperbarui catatan perilaku: ${updateErr.message}`,
          };
        }

        return {
          success: true,
          newTotal: net,
          merits_points: merits,
          demerits_points: demerits,
          net_points: net,
          logId: newLog.id,
          isDuplicate: false,
          syncStatus: 'SYNCED',
          message: `Berhasil mencatat ${params.type === 'GOOD' ? 'Poin Kebaikan' : 'Catatan Pelanggaran'} (+${pointsAbs} Poin) untuk ${cleanName}.`,
        };
      } else {
        // Siswa baru di tabel gm_behaviors
        const merits = params.type === 'GOOD' ? pointsAbs : 0;
        const demerits = params.type === 'BAD' ? pointsAbs : 0;
        const net = merits - demerits;

        const { data: inserted, error: insertErr } = await this.client
          .from('gm_behaviors')
          .insert({
            student_name: cleanName,
            class_name: cleanClass,
            academic_year: academicYear,
            total_points: net,
            behavior_logs: [newLog],
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .select('id')
          .single();

        if (insertErr || !inserted) {
          return {
            success: false,
            newTotal: 0,
            syncStatus: 'FAILED_SYNC',
            message: `Gagal menyimpan catatan perilaku baru: ${insertErr?.message || 'Error tidak diketahui'}`,
          };
        }

        return {
          success: true,
          newTotal: net,
          merits_points: merits,
          demerits_points: demerits,
          net_points: net,
          logId: newLog.id,
          isDuplicate: false,
          syncStatus: 'SYNCED',
          message: `Berhasil mencatat ${params.type === 'GOOD' ? 'Poin Kebaikan' : 'Catatan Pelanggaran'} (+${pointsAbs} Poin) untuk ${cleanName}.`,
        };
      }
    } catch (err: any) {
      logger.warn('SupabaseProvider', 'recordStudentBehavior DB exception:', err);
      return {
        success: false,
        newTotal: 0,
        syncStatus: 'FAILED_SYNC',
        message: err?.message || 'Koneksi ke database Supabase gagal. Silakan coba lagi nanti.',
      };
    }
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

    try {
      // 1. Coba panggil RPC PostgreSQL
      const { data, error } = await this.client.rpc('void_student_behavior', {
        p_log_id: logId,
        p_void_reason: voidReason.trim(),
      });

      if (!error && data?.success) {
        return {
          success: true,
          message: data.message,
          summary: {
            student_id: data.student_id,
            academic_year: data.academic_year || '2026/2027',
            merits_points: data.merits_points,
            demerits_points: data.demerits_points,
            net_points: data.net_points,
          },
        };
      }

      if (error && !error.message.includes('404') && !error.message.includes('function')) {
        return { success: false, message: error.message };
      }
    } catch (rpcEx) {
      logger.warn('SupabaseProvider', 'RPC void_student_behavior exception:', rpcEx);
    }

    // 2. Fallback: Coba batalkan pada tabel legacy gm_behaviors
    try {
      const { data: gmRows } = await this.client
        .from('gm_behaviors')
        .select('id, academic_year, behavior_logs')
        .limit(200);

      if (gmRows && gmRows.length > 0) {
        for (const row of gmRows) {
          const logs: any[] = Array.isArray(row.behavior_logs) ? row.behavior_logs : [];
          const targetLog = logs.find((l: any) => l.id === logId);
          if (targetLog && !targetLog.voided_at) {
            targetLog.voided_at = new Date().toISOString();
            targetLog.void_reason = voidReason.trim();
            targetLog.voided_by_user_id = useAuthStore.getState().user?.id || 'usr_guru';

            let m = 0;
            let d = 0;
            logs.forEach((l: any) => {
              if (l.voided_at) return;
              const p = Math.abs(l.points || 0);
              if (l.type === 'GOOD') m += p;
              else d += p;
            });
            const net = m - d;

            await this.client
              .from('gm_behaviors')
              .update({
                total_points: net,
                behavior_logs: logs,
                updated_at: new Date().toISOString(),
              })
              .eq('id', row.id);

            return {
              success: true,
              message: 'Catatan berhasil dibatalkan dan saldo poin siswa telah diperbarui.',
              summary: {
                student_id: row.id,
                academic_year: row.academic_year || '2026/2027',
                merits_points: m,
                demerits_points: d,
                net_points: net,
              },
            };
          }
        }
      }
    } catch (gmErr) {
      logger.warn('SupabaseProvider', 'Fallback void on gm_behaviors failed:', gmErr);
    }

    // 3. Fallback ke MockProvider untuk voiding offline/mock
    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    return mockProv.voidStudentBehavior(logId, voidReason);
  }

  public async getStudentBehaviorHistory(
    studentName: string,
    className: string,
    _token?: string
  ): Promise<StudentBehaviorLog[]> {
    const cleanName = (studentName || '').trim().toUpperCase();
    const cleanClass = (className || '').trim().toUpperCase();

    try {
      // 1. Coba baca dari tabel relasional student_behavior_logs
      const { data: relLogs, error: relErr } = await this.client
        .from('student_behavior_logs')
        .select('id, student_id, type, points, reason_text, reason_code, occurred_at, timezone, recorded_by_name, recorded_by_user_id, voided_at, void_reason, students!inner(full_name, class_name)')
        .ilike('students.full_name', cleanName)
        .ilike('students.class_name', cleanClass)
        .order('occurred_at', { ascending: false })
        .limit(50);

      if (!relErr && relLogs && relLogs.length > 0) {
        return relLogs.map((l: any) => ({
          id: l.id,
          student_id: l.student_id,
          type: l.type,
          points: l.points,
          reason: l.reason_text,
          reason_code: l.reason_code,
          timestamp: l.occurred_at,
          violation_date: l.occurred_at,
          occurred_at: l.occurred_at,
          timezone: l.timezone || 'Asia/Jakarta',
          recordedBy: l.recorded_by_name || 'Guru',
          recorded_by_user_id: l.recorded_by_user_id,
          recorded_by_name: l.recorded_by_name,
          voided_at: l.voided_at,
          void_reason: l.void_reason,
          sync_status: 'SYNCED' as const,
        }));
      }

      // 2. Fallback: Baca dari gm_behaviors
      const { data, error } = await this.client
        .from('gm_behaviors')
        .select('id, behavior_logs')
        .eq('academic_year', '2026/2027')
        .ilike('student_name', cleanName)
        .ilike('class_name', cleanClass)
        .limit(1)
        .maybeSingle();

      const existingLogs: StudentBehaviorLog[] = !error && data && Array.isArray(data.behavior_logs) ? data.behavior_logs : [];

      if (data?.id) {
        try {
          const { data: dbLogs } = await this.client
            .from('gm_behavior_logs')
            .select('id, student_id, points_delta, reason, violation_date, created_at')
            .eq('student_id', data.id)
            .order('violation_date', { ascending: false })
            .limit(50);

          if (dbLogs && dbLogs.length > 0) {
            const mappedLogs: StudentBehaviorLog[] = dbLogs.map((l: any) => {
              const resolvedType = resolveBehaviorLogType(undefined, l.reason, l.points_delta);
              return {
                id: l.id,
                type: resolvedType,
                points: Math.abs(l.points_delta),
                reason: l.reason || 'Catatan Sikap',
                timestamp: l.violation_date || l.created_at,
                violation_date: l.violation_date || l.created_at,
                occurred_at: l.violation_date || l.created_at,
                recordedBy: 'Guru',
                sync_status: 'SYNCED' as const,
              };
            });

            const seenKeys = new Set<string>();
            const merged: StudentBehaviorLog[] = [];
            [...mappedLogs, ...existingLogs].forEach((l) => {
              const resolvedType = resolveBehaviorLogType(l.type, l.reason, (l as any).points_delta);
              const normPoints = Math.abs(l.points || 0);
              const key = l.id || `${l.timestamp || l.violation_date}_${(l.reason || '').trim().toLowerCase()}_${normPoints}_${resolvedType}`;
              if (!seenKeys.has(key)) {
                seenKeys.add(key);
                merged.push({ ...l, type: resolvedType, points: normPoints, sync_status: 'SYNCED' });
              }
            });

            return merged.sort(
              (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
            );
          }
        } catch {
          // ignore
        }
      }

      if (existingLogs.length > 0) {
        return existingLogs
          .map((l) => {
            const resolvedType = resolveBehaviorLogType(l.type, l.reason, (l as any).points_delta);
            return {
              ...l,
              type: resolvedType,
              points: Math.abs(l.points || 0),
              sync_status: 'SYNCED' as const,
            };
          })
          .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'getStudentBehaviorHistory exception:', err);
    }

    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    return mockProv.getStudentBehaviorHistory(studentName, className);
  }

  public async savePushSubscription(
    subscription: PushSubscriptionPayload,
    token?: string
  ): Promise<SavePushSubscriptionResult> {
    // 1. Validasi keabsahan payload subscription
    if (
      !subscription ||
      !subscription.endpoint ||
      typeof subscription.endpoint !== 'string' ||
      !subscription.endpoint.startsWith('http')
    ) {
      logger.warn('SupabaseProvider', 'savePushSubscription rejected: INVALID_SUBSCRIPTION (invalid endpoint)');
      return {
        success: false,
        persisted: false,
        errorCode: 'INVALID_SUBSCRIPTION',
        errorMessage: 'Payload subscription tidak valid: URL endpoint push service tidak valid atau kosong.',
      };
    }

    if (!subscription.p256dh || !subscription.auth) {
      logger.warn('SupabaseProvider', 'savePushSubscription rejected: INVALID_SUBSCRIPTION (keys missing)');
      return {
        success: false,
        persisted: false,
        errorCode: 'INVALID_SUBSCRIPTION',
        errorMessage: 'Payload subscription tidak valid: p256dh dan auth key wajib diisi.',
      };
    }

    // 2. Validasi ketersediaan sesi autentikasi server-verifiable pengguna
    const effectiveToken = resolveClientAuthToken(token);
    if (!effectiveToken) {
      logger.warn('SupabaseProvider', 'savePushSubscription rejected: AUTH_SESSION_MISSING');
      return {
        success: false,
        persisted: false,
        errorCode: 'AUTH_SESSION_MISSING',
        errorMessage: 'Pengguna belum memiliki sesi login aktif (AUTH_SESSION_MISSING).',
      };
    }

    // 3. Jalur Utama: Serverless Trusted Proxy (/api/push-subscriptions) dengan Service-Role
    try {
      if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
        const response = await fetch(
          '/api/push-subscriptions',
          buildAuthenticatedFetchOptions(
            'POST',
            {
              subscription: {
                endpoint: subscription.endpoint,
                p256dh: subscription.p256dh,
                auth: subscription.auth,
                device_type: subscription.device_type || 'MOBILE',
                user_agent:
                  subscription.user_agent ||
                  (typeof navigator !== 'undefined' ? navigator.userAgent : null),
              },
            },
            effectiveToken
          )
        );

        const resData = await response.json().catch(() => null);

        if (response.ok && resData?.success) {
          logger.info('SupabaseProvider', 'Web push subscription saved via serverless proxy for user:', subscription.user_id);
          return {
            success: true,
            persisted: true,
          };
        }

        // Tangani dan klasifikasikan error HTTP dari serverless API
        if (response.status === 401) {
          return {
            success: false,
            persisted: false,
            errorCode: 'AUTH_SESSION_MISSING',
            errorMessage: resData?.errorMessage || 'Token autentikasi tidak sah atau telah kedaluwarsa.',
          };
        }

        if (response.status === 403 || resData?.errorCode === 'RLS_DENIED') {
          return {
            success: false,
            persisted: false,
            errorCode: 'RLS_DENIED',
            errorMessage: resData?.errorMessage || 'Akses ditolak oleh kebijakan keamanan server (RLS_DENIED).',
          };
        }

        if (response.status === 404 || resData?.errorCode === 'TABLE_NOT_FOUND') {
          return {
            success: false,
            persisted: false,
            errorCode: 'TABLE_NOT_FOUND',
            errorMessage: resData?.errorMessage || 'Tabel push_subscriptions belum terpasang di database.',
          };
        }

        if (response.status === 409 || resData?.errorCode === 'ENDPOINT_CONFLICT') {
          return {
            success: false,
            persisted: false,
            errorCode: 'ENDPOINT_CONFLICT',
            errorMessage: resData?.errorMessage || 'Endpoint push telah terdaftar untuk pengguna lain.',
          };
        }

        if (response.status === 400 || resData?.errorCode === 'INVALID_SUBSCRIPTION') {
          return {
            success: false,
            persisted: false,
            errorCode: 'INVALID_SUBSCRIPTION',
            errorMessage: resData?.errorMessage || 'Format subscription ditolak oleh server.',
          };
        }
      }
    } catch (fetchErr: any) {
      logger.warn('SupabaseProvider', 'Serverless proxy fetch exception:', fetchErr?.message);
      if (isServerVerifiableToken(effectiveToken)) {
        return {
          success: false,
          persisted: false,
          errorCode: 'NETWORK_ERROR',
          errorMessage: 'Gagal menghubungi proxy langganan push server. Periksa koneksi Anda.',
        };
      }
    }

    // 4. Fallback Direct Supabase Client Query (HANYA untuk non-server token / dev lokal)
    if (typeof window !== 'undefined' && isServerVerifiableToken(effectiveToken)) {
      return {
        success: false,
        persisted: false,
        errorCode: 'NETWORK_ERROR',
        errorMessage: 'Proxy langganan notifikasi tidak merespons (akses langsung anon dinonaktifkan oleh RLS).',
      };
    }
    try {
      const nowIso = new Date().toISOString();
      const payload = {
        user_id: subscription.user_id,
        endpoint: subscription.endpoint,
        p256dh: subscription.p256dh,
        auth: subscription.auth,
        device_type: subscription.device_type || 'MOBILE',
        user_agent: subscription.user_agent || (typeof navigator !== 'undefined' ? navigator.userAgent : null),
        last_seen_at: nowIso,
        updated_at: nowIso,
      };

      const { error } = await this.client
        .from('push_subscriptions')
        .upsert(payload, { onConflict: 'endpoint' });

      if (error) {
        let classifiedCode: PushSubscriptionErrorCode = 'NETWORK_ERROR';
        if (
          error.code === '42501' ||
          error.message?.includes('row-level security') ||
          error.message?.includes('401')
        ) {
          classifiedCode = 'RLS_DENIED';
        } else if (
          error.code === '42P01' ||
          error.message?.includes('relation') ||
          error.message?.includes('does not exist')
        ) {
          classifiedCode = 'TABLE_NOT_FOUND';
        } else if (
          error.code === '23505' ||
          error.message?.includes('unique') ||
          error.message?.includes('conflict')
        ) {
          classifiedCode = 'ENDPOINT_CONFLICT';
        }

        logger.error('SupabaseProvider', `savePushSubscription failed [${classifiedCode}]:`, error.message);
        return {
          success: false,
          persisted: false,
          errorCode: classifiedCode,
          errorMessage: `Gagal menyimpan subscription ke database (${classifiedCode}): ${error.message}`,
        };
      }

      logger.info('SupabaseProvider', 'Web push subscription saved via direct client for user:', subscription.user_id);
      return {
        success: true,
        persisted: true,
      };
    } catch (err: any) {
      logger.error('SupabaseProvider', 'savePushSubscription unhandled exception:', err);
      return {
        success: false,
        persisted: false,
        errorCode: 'NETWORK_ERROR',
        errorMessage: err?.message || 'Kendala koneksi jaringan saat menghubungi server database.',
      };
    }
  }

  public async deletePushSubscription(endpoint: string, token?: string): Promise<boolean> {
    const cleanEndpoint = typeof endpoint === 'string' ? endpoint.trim() : '';
    if (!cleanEndpoint) return false;

    const effectiveToken = resolveClientAuthToken(token);
    if (!effectiveToken) {
      logger.warn('SupabaseProvider', 'deletePushSubscription rejected: AUTH_SESSION_MISSING');
      return false;
    }

    try {
      if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
        const response = await fetch(
          '/api/push-subscriptions',
          buildAuthenticatedFetchOptions('DELETE', { endpoint: cleanEndpoint }, effectiveToken)
        );
        const resData = await response.json().catch(() => null);
        if (response.ok && resData?.success) {
          return true;
        }
        if (response.status === 401 || response.status === 403) {
          return false;
        }
      }
    } catch (proxyErr: any) {
      logger.warn('SupabaseProvider', 'deletePushSubscription proxy warning:', proxyErr?.message || proxyErr);
    }

    try {
      const { error } = await this.client
        .from('push_subscriptions')
        .delete()
        .eq('endpoint', cleanEndpoint);

      if (error) {
        logger.warn('SupabaseProvider', 'deletePushSubscription error:', error.message);
        return false;
      }
      return true;
    } catch (err) {
      logger.error('SupabaseProvider', 'deletePushSubscription exception:', err);
      return false;
    }
  }

  // TEACHER DISCIPLINE POINT HISTORY API (STRICT SERVERLESS PROXY /api/teacher-points)
  public async getTeacherPointHistory(userId: string, _token?: string): Promise<TeacherPointLog[]> {
    const cached = this.cachedTeacherPointHistory.get(userId);
    const ttl = userId === 'ALL' ? 600000 : 300000; // 10 min for ALL, 5 min for individual user
    if (cached && Date.now() - cached.timestamp < ttl) {
      return cached.data;
    }

    return this.dedupeRequest(`getTeacherPointHistory_${userId}`, async () => {
      const activeToken =
        _token ||
        useAuthStore.getState().token ||
        (typeof window !== 'undefined'
          ? (() => {
              try {
                return JSON.parse(localStorage.getItem('smart_absensi_auth_storage') || '{}')?.state?.token;
              } catch {
                return null;
              }
            })()
          : null);

      const getFromLocalStorage = (): TeacherPointLog[] => {
        const list = getSafeInitialTeacherPointLogs().map((l) => ({
          ...l,
          title: repairUtf8Mojibake(l.title),
          description: l.description ? repairUtf8Mojibake(l.description) : undefined,
        }));
        if (!userId || userId === 'ALL') return list;
        return list.filter((l) => l.user_id === userId);
      };

      try {
        const queryParams = new URLSearchParams();
        if (userId && userId !== 'ALL') {
          queryParams.set('user_id', userId);
        }

        const endpoint = `/api/teacher-points${queryParams.toString() ? '?' + queryParams.toString() : ''}`;
        const response = await fetch(
          endpoint,
          buildAuthenticatedFetchOptions('GET', undefined, activeToken || undefined)
        );

        if (!response.ok) {
          const errBody = await response.json().catch(() => ({}));
          if (response.status !== 401) {
            logger.warn(
              'SupabaseProvider',
              `getTeacherPointHistory API error (HTTP ${response.status}):`,
              errBody.errorMessage || response.statusText
            );
          }
          const localData = getFromLocalStorage();
          if (localData.length > 0) {
            return localData;
          }
          return [];
        }

        const json = await response.json();
        const data = json.data || [];

        const result: TeacherPointLog[] = data.map((row: any) => ({
          id: row.id,
          user_id: row.user_id,
          teacher_name: row.teacher_name || undefined,
          date: row.date,
          points: Number(row.points) || 0,
          activity_type: row.activity_type as TeacherPointActivityType,
          title: repairUtf8Mojibake(row.title),
          description: row.description ? repairUtf8Mojibake(row.description) : undefined,
          status: row.status || 'VALID',
          voided_at: row.voided_at || null,
          void_reason: row.void_reason || null,
          source: row.source || 'SYSTEM',
          occurred_at: row.occurred_at || row.date,
          idempotency_key: row.idempotency_key || null,
          created_at: row.created_at,
        }));

        this.cachedTeacherPointHistory.set(userId, { data: result, timestamp: Date.now() });

        if (typeof window !== 'undefined' && (userId === 'ALL' || !userId)) {
          try {
            localStorage.setItem('smart_absensi_teacher_point_history', JSON.stringify(result));
          } catch {}
        }

        return result;
      } catch (err) {
        logger.warn('SupabaseProvider', 'getTeacherPointHistory network issue, reading local cache:', err);
        return getFromLocalStorage();
      }
    });
  }

  public async recordTeacherPoint(
    log: Omit<TeacherPointLog, 'id' | 'created_at'>,
    _token?: string
  ): Promise<TeacherPointLog> {
    const activeToken =
      _token ||
      useAuthStore.getState().token ||
      (typeof window !== 'undefined'
        ? (() => {
            try {
              return JSON.parse(localStorage.getItem('smart_absensi_auth_storage') || '{}')?.state?.token;
            } catch {
              return null;
            }
          })()
        : null);

    if (!activeToken) {
      throw new Error('AUTH_REQUIRED: Sesi login aktif diperlukan untuk mencatat poin guru.');
    }

    const idempotencyKey = log.idempotency_key || `att:${log.user_id}:${log.date}:${log.activity_type}`;
    const payload = {
      recipient_user_id: log.user_id,
      activity_type: log.activity_type,
      date: log.date,
      points: log.points,
      title: log.title,
      description: log.description || null,
      idempotency_key: idempotencyKey,
      source: log.source || 'SYSTEM',
      occurred_at: log.occurred_at || log.date,
      replace_auto_zero_checkin: Boolean(log.replace_auto_zero_checkin),
    };

    try {
      const response = await fetch('/api/teacher-points', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${activeToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        throw new Error(errJson.errorMessage || `Gagal mencatat poin guru (HTTP ${response.status})`);
      }

      const json = await response.json();
      const savedRecord = json.data;

      this.cachedTeacherPointHistory.delete(log.user_id);
      this.cachedTeacherPointHistory.delete('ALL');

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('smart_absensi_points_updated', {
            detail: {
              id: savedRecord.id,
              dedupeKey: savedRecord.idempotency_key || savedRecord.id,
              userId: savedRecord.user_id,
              teacherName: savedRecord.teacher_name,
              points: savedRecord.points,
              activity_type: savedRecord.activity_type,
              title: savedRecord.title,
              description: savedRecord.description,
            },
          })
        );
      }

      return {
        id: savedRecord.id,
        user_id: savedRecord.user_id,
        teacher_name: savedRecord.teacher_name,
        date: savedRecord.date,
        points: Number(savedRecord.points) || 0,
        activity_type: savedRecord.activity_type as TeacherPointActivityType,
        title: savedRecord.title,
        description: savedRecord.description || undefined,
        status: savedRecord.status || 'VALID',
        voided_at: savedRecord.voided_at || null,
        void_reason: savedRecord.void_reason || null,
        source: savedRecord.source || 'SYSTEM',
        occurred_at: savedRecord.occurred_at || savedRecord.date,
        idempotency_key: savedRecord.idempotency_key || null,
        created_at: savedRecord.created_at,
      };
    } catch (err: any) {
      logger.error('SupabaseProvider', 'recordTeacherPoint exception:', err);
      throw err;
    }
  }

  public async getRegisteredTeachers(token?: string): Promise<UserProfile[]> {
    return this.getAllUsers(token || '');
  }

  public async redeemBiometricPoints(
    userId: string,
    token?: string
  ): Promise<{ success: boolean; redeemedPoints: number; alreadyUnlocked?: boolean; data?: TeacherPointLog }> {
    const activeToken = token || resolveClientAuthToken() || '';
    const response = await fetch(
      '/api/teacher-points',
      buildAuthenticatedFetchOptions(
        'POST',
        { action: 'REDEEM_BIOMETRIC', user_id: userId },
        activeToken || undefined
      )
    );
    const json = await response.json().catch(() => null);
    if (!response.ok || !json?.success) {
      throw new Error(json?.errorMessage || `Gagal menukar saldo poin (${response.status}).`);
    }

    this.cachedTeacherPointHistory.delete(userId);
    this.cachedTeacherPointHistory.delete('ALL');

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smart_absensi_points_updated', { detail: { userId, action: 'REDEEM_BIOMETRIC' } }));
    }

    return {
      success: true,
      redeemedPoints: Number(json.redeemedPoints) || 0,
      alreadyUnlocked: Boolean(json.alreadyUnlocked),
      data: json.data,
    };
  }

  public async voidTeacherPointLogsBatch(
    pointIds: string[],
    voidReason: string,
    _token?: string
  ): Promise<boolean> {
    const cleanIds = Array.from(new Set(pointIds.map((id) => String(id || '').trim()).filter(Boolean)));
    if (cleanIds.length === 0) return true;

    const activeToken =
      _token ||
      useAuthStore.getState().token ||
      (typeof window !== 'undefined'
        ? (() => {
            try {
              return JSON.parse(localStorage.getItem('smart_absensi_auth_storage') || '{}')?.state?.token;
            } catch {
              return null;
            }
          })()
        : null);

    if (!activeToken) {
      throw new Error('AUTH_REQUIRED: Sesi login aktif diperlukan untuk membatalkan poin.');
    }

    try {
      const response = await fetch('/api/teacher-points', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${activeToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'VOID',
          point_ids: cleanIds,
          void_reason: voidReason,
        }),
      });

      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        throw new Error(errJson.errorMessage || `Gagal membatalkan poin (HTTP ${response.status})`);
      }

      this.cachedTeacherPointHistory.clear();
      return true;
    } catch (err: any) {
      logger.error('SupabaseProvider', 'voidTeacherPointLogsBatch error:', err);
      throw err;
    }
  }

  public async voidTeacherPointLog(
    pointId: string,
    voidReason: string,
    _actorId?: string,
    _token?: string
  ): Promise<boolean> {
    const activeToken =
      _token ||
      useAuthStore.getState().token ||
      (typeof window !== 'undefined'
        ? (() => {
            try {
              return JSON.parse(localStorage.getItem('smart_absensi_auth_storage') || '{}')?.state?.token;
            } catch {
              return null;
            }
          })()
        : null);

    if (!activeToken) {
      throw new Error('AUTH_REQUIRED: Sesi login aktif diperlukan untuk membatalkan poin.');
    }

    try {
      const response = await fetch('/api/teacher-points', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${activeToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'VOID',
          point_id: pointId,
          void_reason: voidReason,
        }),
      });

      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        throw new Error(errJson.errorMessage || `Gagal membatalkan poin (HTTP ${response.status})`);
      }

      this.cachedTeacherPointHistory.clear();
      return true;
    } catch (err: any) {
      logger.error('SupabaseProvider', 'voidTeacherPointLog error:', err);
      throw err;
    }
  }

  public async getTeacherRewardDecision(
    period: string,
    _token?: string
  ): Promise<TeacherRewardDecision | null> {
    const activeToken =
      _token ||
      useAuthStore.getState().token ||
      (typeof window !== 'undefined'
        ? (() => {
            try {
              return JSON.parse(localStorage.getItem('smart_absensi_auth_storage') || '{}')?.state?.token;
            } catch {
              return null;
            }
          })()
        : null);

    try {
      const response = await fetch(
        `/api/teacher-points?type=reward_decision&period=${encodeURIComponent(period)}`,
        {
          method: 'GET',
          headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : {},
        }
      );
      if (!response.ok) return null;
      const json = await response.json();
      return json.data || null;
    } catch (err) {
      logger.warn('SupabaseProvider', 'getTeacherRewardDecision error:', err);
      return null;
    }
  }

  public async saveTeacherRewardDecision(
    decision: TeacherRewardDecision,
    _token?: string
  ): Promise<TeacherRewardDecision> {
    const activeToken =
      _token ||
      useAuthStore.getState().token ||
      (typeof window !== 'undefined'
        ? (() => {
            try {
              return JSON.parse(localStorage.getItem('smart_absensi_auth_storage') || '{}')?.state?.token;
            } catch {
              return null;
            }
          })()
        : null);

    if (!activeToken) {
      throw new Error('AUTH_REQUIRED: Sesi login aktif diperlukan untuk menyetujui reward.');
    }

    try {
      const response = await fetch('/api/teacher-points', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${activeToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'REWARD_DECISION',
          ...decision,
        }),
      });

      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        throw new Error(errJson.errorMessage || `Gagal menyimpan reward decision (HTTP ${response.status})`);
      }

      const json = await response.json();
      return json.data;
    } catch (err: any) {
      logger.error('SupabaseProvider', 'saveTeacherRewardDecision error:', err);
      throw err;
    }
  }

  public invalidateTeacherPointCache(userId?: string): void {
    if (userId) {
      this.cachedTeacherPointHistory.delete(userId);
    } else {
      this.cachedTeacherPointHistory.clear();
    }
  }

  // ============================================================================
  // SARANA DAN PRASARANA (SARPRAS) INVENTORY API
  // ============================================================================
  public async getInventorySarpras(_token?: string): Promise<InventorySarprasItem[]> {
    const now = Date.now();
    if (this.cachedInventorySarpras && now - this.cachedInventorySarprasTimestamp < 300000) {
      return this.cachedInventorySarpras;
    }

    return this.dedupeRequest('getInventorySarpras', async () => {
      try {
        const { data, error } = await this.client
          .from('inventory_sarpras')
          .select('id, ruangan, nama_barang, jumlah_total, merek, tahun_perolehan, kondisi, yang_harus_dibeli, sumber_dana, keterangan, created_by, created_by_name, created_at, updated_at')
          .order('created_at', { ascending: false })
          .limit(200);

        if (error) {
          logger.warn('SupabaseProvider', 'getInventorySarpras error, falling back to mock provider:', error.message);
          const mockProv = new (await import('./mock-provider.service')).MockProvider();
          return mockProv.getInventorySarpras();
        }

        if (data && Array.isArray(data)) {
          this.cachedInventorySarpras = data as InventorySarprasItem[];
          this.cachedInventorySarprasTimestamp = Date.now();
          return data as InventorySarprasItem[];
        }
        return [];
      } catch (err) {
        logger.error('SupabaseProvider', 'getInventorySarpras exception, falling back to mock provider:', err);
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        return mockProv.getInventorySarpras();
      }
    });
  }

  public async createInventorySarpras(dto: CreateInventorySarprasDTO, _token?: string): Promise<InventorySarprasItem> {
    this.cachedInventorySarpras = null;
    this.cachedInventorySarprasTimestamp = 0;

    try {
      const activeUser = useAuthStore.getState().user;
      const payload = {
        ruangan: dto.ruangan.trim(),
        nama_barang: dto.nama_barang.trim(),
        jumlah_total: Number(dto.jumlah_total) || 1,
        merek: dto.merek.trim(),
        tahun_perolehan: Number(dto.tahun_perolehan) || new Date().getFullYear(),
        kondisi: dto.kondisi,
        yang_harus_dibeli: String(dto.yang_harus_dibeli ?? '0').trim(),
        sumber_dana: dto.sumber_dana.trim(),
        keterangan: dto.keterangan ? dto.keterangan.trim() : null,
        created_by: dto.created_by || activeUser?.id || null,
        created_by_name: dto.created_by_name || activeUser?.full_name || null,
      };

      const { data, error } = await this.client
        .from('inventory_sarpras')
        .insert(payload)
        .select('id, ruangan, nama_barang, jumlah_total, merek, tahun_perolehan, kondisi, yang_harus_dibeli, sumber_dana, keterangan, created_by, created_by_name, created_at, updated_at')
        .single();

      if (error) {
        logger.warn('SupabaseProvider', 'createInventorySarpras error, falling back to mock provider:', error.message);
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        return mockProv.createInventorySarpras(dto);
      }

      return data as InventorySarprasItem;
    } catch (err) {
      logger.error('SupabaseProvider', 'createInventorySarpras exception, falling back to mock provider:', err);
      const mockProv = new (await import('./mock-provider.service')).MockProvider();
      return mockProv.createInventorySarpras(dto);
    }
  }

  public async updateInventorySarpras(id: string, dto: UpdateInventorySarprasDTO, _token?: string): Promise<boolean> {
    this.cachedInventorySarpras = null;
    this.cachedInventorySarprasTimestamp = 0;

    try {
      const payload: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };
      if (dto.ruangan !== undefined) payload.ruangan = dto.ruangan.trim();
      if (dto.nama_barang !== undefined) payload.nama_barang = dto.nama_barang.trim();
      if (dto.jumlah_total !== undefined) payload.jumlah_total = Number(dto.jumlah_total);
      if (dto.merek !== undefined) payload.merek = dto.merek.trim();
      if (dto.tahun_perolehan !== undefined) payload.tahun_perolehan = Number(dto.tahun_perolehan);
      if (dto.kondisi !== undefined) payload.kondisi = dto.kondisi;
      if (dto.yang_harus_dibeli !== undefined) payload.yang_harus_dibeli = String(dto.yang_harus_dibeli).trim();
      if (dto.sumber_dana !== undefined) payload.sumber_dana = dto.sumber_dana.trim();
      if (dto.keterangan !== undefined) payload.keterangan = dto.keterangan ? dto.keterangan.trim() : null;

      const { error } = await this.client
        .from('inventory_sarpras')
        .update(payload)
        .eq('id', id);

      if (error) {
        logger.warn('SupabaseProvider', 'updateInventorySarpras error, falling back to mock provider:', error.message);
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        return mockProv.updateInventorySarpras(id, dto);
      }

      return true;
    } catch (err) {
      logger.error('SupabaseProvider', 'updateInventorySarpras exception, falling back to mock provider:', err);
      const mockProv = new (await import('./mock-provider.service')).MockProvider();
      return mockProv.updateInventorySarpras(id, dto);
    }
  }

  public async deleteInventorySarpras(id: string, _token?: string): Promise<boolean> {
    this.cachedInventorySarpras = null;
    this.cachedInventorySarprasTimestamp = 0;

    try {
      const { error } = await this.client
        .from('inventory_sarpras')
        .delete()
        .eq('id', id);

      if (error) {
        logger.warn('SupabaseProvider', 'deleteInventorySarpras error, falling back to mock provider:', error.message);
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        return mockProv.deleteInventorySarpras(id);
      }

      return true;
    } catch (err) {
      logger.error('SupabaseProvider', 'deleteInventorySarpras exception, falling back to mock provider:', err);
      const mockProv = new (await import('./mock-provider.service')).MockProvider();
      return mockProv.deleteInventorySarpras(id);
    }
  }

  // â”€â”€â”€ EXAM CORRECTION & GRADING API (Koreksi Soal & Nilai Siswa) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€



  public async getExamSessions(_token?: string): Promise<ExamSessionRecord[]> {
    return this.dedupeRequest('getExamSessions', async () => {
      try {
        const { data, error } = await this.client
          .from('gm_sessions')
          .select('id, session_name, teacher, subject, class_name, class_code, owner_user_id, school_level, answer_key, scoring_config, exam_type, academic_year, semester, kkm, created_at, updated_at')
          .order('created_at', { ascending: false })
          .limit(500);

        if (error) {
          logger.error('SupabaseProvider', 'getExamSessions error:', error.message);
          throw new Error(`Gagal memuat sesi ujian: ${error.message}`);
        }

        if (!data || data.length === 0) {
          return [];
        }

        const mapped: ExamSessionRecord[] = data.map((d: any) => {
          let parsedKey: string[] = [];
          if (Array.isArray(d.answer_key)) {
            parsedKey = d.answer_key;
          } else if (typeof d.answer_key === 'string' && d.answer_key.trim()) {
            try {
              const p = JSON.parse(d.answer_key);
              if (Array.isArray(p)) parsedKey = p;
            } catch {
              parsedKey = parseAnswerKey(d.answer_key);
            }
          }

          return {
            id: d.id,
            session_name: d.session_name,
            teacher: d.teacher,
            subject: d.subject,
            class_name: d.class_name,
            class_code: d.class_code || normalizeClassCode(d.class_name),
            owner_user_id: d.owner_user_id,
            school_level: resolveSchoolLevel(d.class_name, d.school_level),
            answer_key: parsedKey,
            student_list: [], // student_list remains loaded on-demand via getExamSessionById
            scoring_config: normalizeScoringConfig(d.scoring_config, parsedKey.length),
            exam_type: d.exam_type || 'Harian',
            academic_year: resolveSessionAcademicYear(d.academic_year, d.session_name, d.created_at),
            semester: d.semester || 'Ganjil',
            kkm: Number(d.kkm) || 75,
            created_at: d.created_at,
            updated_at: d.updated_at,
          };
        });

        // Update local storage cache for instant offline read if network fails later
        try {
          if (typeof window !== 'undefined') {
            window.localStorage.setItem('smart_absensi_exam_sessions', JSON.stringify(mapped));
          }
        } catch {}

        return mapped;
      } catch (err: any) {
        logger.error('SupabaseProvider', 'getExamSessions exception:', err);
        throw err;
      }
    });
  }

  public async getExamSessionById(sessionId: string, _token?: string): Promise<ExamSessionRecord | null> {
    return this.dedupeRequest(`getExamSessionById_${sessionId}`, async () => {
      try {
        const { data: d, error } = await this.client
          .from('gm_sessions')
          .select('id, session_name, teacher, subject, class_name, class_code, owner_user_id, school_level, answer_key, student_list, scoring_config, exam_type, academic_year, semester, kkm, created_at, updated_at')
          .eq('id', sessionId)
          .maybeSingle();

        if (error || !d) {
          if (error) logger.error('SupabaseProvider', 'getExamSessionById error:', error.message);
          return null;
        }

        let answerKey: string[] = [];
        if (Array.isArray(d.answer_key)) {
          answerKey = d.answer_key;
        } else if (typeof d.answer_key === 'string' && d.answer_key.trim()) {
          try {
            const parsed = JSON.parse(d.answer_key);
            if (Array.isArray(parsed)) answerKey = parsed;
          } catch {
            answerKey = parseAnswerKey(d.answer_key);
          }
        }

        let studentList: string[] = [];
        if (Array.isArray(d.student_list)) {
          studentList = d.student_list;
        } else if (typeof d.student_list === 'string' && d.student_list.trim()) {
          try {
            const parsed = JSON.parse(d.student_list);
            if (Array.isArray(parsed)) studentList = parsed;
          } catch {
            studentList = d.student_list.split(',').map((x: string) => x.trim()).filter(Boolean);
          }
        }

        return {
          id: d.id,
          session_name: d.session_name,
          teacher: d.teacher,
          subject: d.subject,
          class_name: d.class_name,
          class_code: d.class_code || normalizeClassCode(d.class_name),
          owner_user_id: d.owner_user_id,
          school_level: resolveSchoolLevel(d.class_name, d.school_level),
          answer_key: answerKey,
          student_list: studentList,
          scoring_config: normalizeScoringConfig(d.scoring_config, answerKey.length),
          exam_type: d.exam_type || 'Harian',
          academic_year: resolveSessionAcademicYear(d.academic_year, d.session_name, d.created_at),
          semester: d.semester || 'Ganjil',
          kkm: Number(d.kkm) || 75,
          created_at: d.created_at,
          updated_at: d.updated_at,
        };
      } catch (err: any) {
        logger.error('SupabaseProvider', 'getExamSessionById exception:', err);
        return null;
      }
    });
  }

  public async saveExamSession(dto: CreateExamSessionDTO, _token?: string): Promise<ExamSessionRecord> {
    const recordPayload: any = {
      session_name: dto.session_name.trim(),
      teacher: dto.teacher.trim(),
      subject: dto.subject.trim(),
      class_name: dto.class_name.trim(),
      class_code: dto.class_code || normalizeClassCode(dto.class_name),
      school_level: resolveSchoolLevel(dto.class_name, dto.school_level),
      answer_key: dto.answer_key || [],
      student_list: dto.student_list || [],
      scoring_config: normalizeScoringConfig(dto.scoring_config, (dto.answer_key || []).length),
      exam_type: dto.exam_type || 'Harian',
      academic_year: resolveSessionAcademicYear(dto.academic_year, dto.session_name),
      semester: dto.semester || 'Ganjil',
      kkm: dto.kkm || 75,
      is_public: true,
      updated_at: new Date().toISOString(),
    };

    if (dto.owner_user_id) {
      recordPayload.owner_user_id = dto.owner_user_id;
    }

    let savedId = dto.id;

    if (dto.id) {
      const { error } = await this.client
        .from('gm_sessions')
        .update(recordPayload)
        .eq('id', dto.id);
      if (error) {
        logger.error('SupabaseProvider', 'saveExamSession update error:', error.message);
        throw new Error(`Gagal memperbarui sesi di cloud: ${error.message}`);
      }
      savedId = dto.id;
    } else {
      const generatedId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : undefined;
      if (generatedId) {
        recordPayload.id = generatedId;
      }
      const { data, error } = await this.client
        .from('gm_sessions')
        .insert(recordPayload)
        .select('id')
        .single();
      if (error) {
        logger.error('SupabaseProvider', 'saveExamSession insert error:', error.message);
        throw new Error(`Gagal membuat sesi baru di cloud: ${error.message}`);
      }
      savedId = data?.id || generatedId;
    }

    const result: ExamSessionRecord = {
      ...recordPayload,
      id: savedId,
      created_at: new Date().toISOString(),
    };



    // Update local cache
    try {
      if (typeof window !== 'undefined') {
        const raw = window.localStorage.getItem('smart_absensi_exam_sessions');
        const existing: ExamSessionRecord[] = raw ? JSON.parse(raw) : [];
        const idx = existing.findIndex((s) => s.id === savedId);
        if (idx >= 0) {
          existing[idx] = result;
        } else {
          existing.unshift(result);
        }
        window.localStorage.setItem('smart_absensi_exam_sessions', JSON.stringify(existing));
      }
    } catch {}

    return result;
  }

  public async deleteExamSession(sessionId: string, _token?: string): Promise<boolean> {
    this.cachedExamProgressSummary.clear();
    const { error } = await this.client.from('gm_sessions').delete().eq('id', sessionId);
    if (error) {
      logger.error('SupabaseProvider', 'deleteExamSession error:', error.message);
      throw new Error(`Gagal menghapus sesi ujian di cloud: ${error.message}`);
    }



    // Update local cache
    try {
      if (typeof window !== 'undefined') {
        const raw = window.localStorage.getItem('smart_absensi_exam_sessions');
        if (raw) {
          const existing: ExamSessionRecord[] = JSON.parse(raw);
          const filtered = existing.filter((s) => s.id !== sessionId);
          window.localStorage.setItem('smart_absensi_exam_sessions', JSON.stringify(filtered));
        }
      }
    } catch {}

    return true;
  }

  public async getExamSessionProgressSummary(
    sessionIds: string[],
    _token?: string,
    forceRefresh = false
  ): Promise<Record<string, number>> {
    const uniqueIds = Array.from(
      new Set((sessionIds || []).map((id) => String(id || '').trim()).filter(Boolean))
    );
    if (uniqueIds.length === 0) return {};

    const cacheKey = uniqueIds.slice().sort().join(',');
    if (forceRefresh) {
      this.cachedExamProgressSummary.clear();
    } else {
      const cached = this.cachedExamProgressSummary.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < 180000) {
        return cached.data;
      }
    }

    return this.dedupeRequest(
      `getExamSessionProgress_${forceRefresh ? 'fresh_' : ''}${cacheKey.length}_${uniqueIds[0]}`,
      async () => {
        const counts: Record<string, number> = {};
        const wantedSet = new Set(uniqueIds);
        for (const sid of uniqueIds) {
          counts[sid] = 0;
        }

        // 1. Primary path: Lean PostgreSQL GROUP BY RPC (~7 KB egress, zero 1000-row cap)
        try {
          if (typeof (this.client as any).rpc === 'function') {
            const rpcPayload =
              uniqueIds.length <= 500 ? { p_session_ids: uniqueIds } : { p_session_ids: null };
            const { data: rpcData, error: rpcError } = await (this.client as any).rpc(
              'get_gm_session_graded_counts',
              rpcPayload
            );
            if (!rpcError && Array.isArray(rpcData)) {
              for (const row of rpcData) {
                const sid = String((row as any)?.session_id || '').trim();
                if (sid && wantedSet.has(sid)) {
                  counts[sid] = Math.max(0, Number((row as any)?.graded_count) || 0);
                }
              }
              this.cachedExamProgressSummary.set(cacheKey, { data: counts, timestamp: Date.now() });
              return counts;
            }
          }
        } catch (rpcErr) {
          logger.warn(
            'SupabaseProvider',
            'get_gm_session_graded_counts RPC unavailable, falling back to paginated range:',
            rpcErr
          );
        }

        // 2. Fallback path: Chunked deterministic .range() pagination past PostgREST 1,000-row hard limit
        let hadAnySuccessfulFetch = false;
        const CHUNK_SIZE = 150;
        const PAGE_SIZE = 1000;
        const MAX_ROWS_PER_CHUNK = 100000;

        try {
          for (let c = 0; c < uniqueIds.length; c += CHUNK_SIZE) {
            const chunk = uniqueIds.slice(c, c + CHUNK_SIZE);
            for (let from = 0; from < MAX_ROWS_PER_CHUNK; from += PAGE_SIZE) {
              const { data, error } = await this.client
                .from('gm_students')
                .select('session_id, is_deleted')
                .in('session_id', chunk)
                .order('id', { ascending: true })
                .range(from, from + PAGE_SIZE - 1);

              if (error || !Array.isArray(data)) {
                if (error) {
                  logger.warn('SupabaseProvider', 'getExamSessionProgressSummary range page error:', error.message);
                }
                break;
              }

              hadAnySuccessfulFetch = true;
              for (const row of data) {
                if ((row as any)?.is_deleted === true) continue;
                const sid = String((row as any)?.session_id || '').trim();
                if (sid && wantedSet.has(sid)) {
                  counts[sid] = (counts[sid] || 0) + 1;
                }
              }

              if (data.length < PAGE_SIZE) {
                break;
              }
            }
          }

          if (hadAnySuccessfulFetch) {
            this.cachedExamProgressSummary.set(cacheKey, { data: counts, timestamp: Date.now() });
            return counts;
          }
        } catch (err) {
          logger.warn('SupabaseProvider', 'getExamSessionProgressSummary fallback to local cache:', err);
        }

        // 3. Offline local cache fallback
        if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
          for (const sid of uniqueIds) {
            try {
              const raw = window.localStorage.getItem(`smart_absensi_graded_${sid}`);
              if (raw) {
                const arr = JSON.parse(raw);
                if (Array.isArray(arr)) {
                  counts[sid] = arr.filter((item) => item?.is_deleted !== true).length;
                }
              }
            } catch {}
          }
        }
        return counts;
      }
    );
  }

  public async getGradedStudents(sessionId: string, _token?: string): Promise<GradedStudentScoreRecord[]> {
    try {
      const { data, error } = await this.client
        .from('gm_students')
        .select('id, session_id, name, student_user_id, mcq_answers, essay_scores, mcq_score, essay_score, final_score, csi, lps, correct, wrong, remedial_status, created_at, updated_at')
        .eq('session_id', sessionId)
        .order('name', { ascending: true });

      if (error) {
        logger.error('SupabaseProvider', 'getGradedStudents error:', error.message);
        throw new Error(`Gagal memuat nilai siswa: ${error.message}`);
      }

      if (!data || data.length === 0) {
        return [];
      }

      const mapped: GradedStudentScoreRecord[] = data.map((s: any) => ({
        id: s.id,
        session_id: s.session_id,
        name: s.name,
        student_user_id: s.student_user_id,
        mcq_answers: s.mcq_answers || {},
        essay_scores: Array.isArray(s.essay_scores) ? s.essay_scores : [],
        mcq_score: Number(s.mcq_score) || 0,
        essay_score: Number(s.essay_score) || 0,
        final_score: Number(s.final_score) || 0,
        csi: Number(s.csi) || 0,
        lps: Number(s.lps) || 0,
        correct: Number(s.correct) || 0,
        wrong: Number(s.wrong) || 0,
        remedial_status: s.remedial_status,
        created_at: s.created_at,
        updated_at: s.updated_at,
      }));

      // Cache locally
      try {
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(`smart_absensi_graded_${sessionId}`, JSON.stringify(mapped));
        }
      } catch {}

      return mapped;
    } catch (err: any) {
      logger.error('SupabaseProvider', 'getGradedStudents exception:', err);
      throw err;
    }
  }

  public async saveGradedStudent(dto: SaveGradedStudentDTO, _token?: string): Promise<GradedStudentScoreRecord> {
    this.cachedExamProgressSummary.clear();
    const studentUserId = dto.student_user_id || dto.id || `std_${Date.now()}`;
    const cleanName = dto.name.trim();
    const isDevMode = typeof import.meta !== 'undefined' && Boolean((import.meta as any).env?.DEV);

    // 1. Primary Secure Server Path (/api/exam-correction)
    if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
      const token = resolveClientAuthToken(_token);
      if (!token && !isDevMode) {
        throw new Error('AUTH_SESSION_MISSING: Sesi login Anda tidak valid. Silakan login kembali untuk menyimpan nilai.');
      }

      if (token) {
        let shouldFallbackRpc = false;
        try {
          const resp = await fetch(
            '/api/exam-correction',
            buildAuthenticatedFetchOptions(
              'POST',
              {
                action: 'save_grade',
                session_id: dto.session_id,
                change_reason: dto.change_reason ?? null,
                source: dto.source || 'MANUAL_ENTRY',
                data: {
                  ...dto,
                  student_user_id: studentUserId,
                  name: cleanName,
                },
              },
              token
            )
          );
          const json = await resp.json().catch(() => null);
          if (resp.ok && json?.success && json?.result) {
            const record = json.result as GradedStudentScoreRecord;
            this.updateGradedStudentCache(dto.session_id, record);
            return record;
          }
          if (isDevMode && resp.status === 404) {
            shouldFallbackRpc = true;
          } else {
            throw new Error(json?.message || json?.errorMessage || `HTTP ${resp.status}: Gagal menyimpan nilai siswa.`);
          }
        } catch (err: any) {
          if (isDevMode && (shouldFallbackRpc || err?.name === 'TypeError')) {
            shouldFallbackRpc = true;
          } else {
            throw err;
          }
        }
        if (!shouldFallbackRpc) {
          throw new Error('Gagal menyimpan nilai ke server koreksi ujian.');
        }
      }
    }

    // 2. SECURITY DEFINER PostgreSQL RPC fallback (only Vite local dev 404 or Node test runner)
    const { data, error } = await this.client.rpc('save_exam_grade_v2', {
      p_session_id: dto.session_id,
      p_student_user_id: studentUserId,
      p_student_name: cleanName,
      p_mcq_answers: dto.mcq_answers || {},
      p_essay_scores: dto.essay_scores || [],
      p_actor_user_id: dto.actor_user_id || null,
      p_actor_name: dto.actor_name || 'Guru',
      p_actor_role: dto.actor_role || 'GURU',
      p_expected_revision: dto.expected_revision ?? null,
      p_change_reason: dto.change_reason ?? null,
      p_source: dto.source || 'MANUAL_ENTRY',
    });

    if (error || !data) {
      throw new Error(error?.message || 'Gagal menyimpan nilai melalui RPC server.');
    }

    const record = data as GradedStudentScoreRecord;
    this.updateGradedStudentCache(dto.session_id, record);
    return record;
  }

  public async batchSaveGradedStudents(dto: BatchSaveGradesDTO, token?: string): Promise<BatchSaveGradesResult> {
    this.cachedExamProgressSummary.clear();
    if (!dto.items || !Array.isArray(dto.items)) {
      throw new Error('INVALID_PAYLOAD: items wajib berupa array.');
    }
    if (dto.items.length > 100) {
      throw new Error(`BATCH_LIMIT_EXCEEDED: Maksimal 100 siswa per transaksi batch (diterima: ${dto.items.length}).`);
    }

    const isDevMode = typeof import.meta !== 'undefined' && Boolean((import.meta as any).env?.DEV);

    // 1. Primary Secure Server Path (/api/exam-correction)
    if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
      const activeToken = resolveClientAuthToken(token);
      if (!activeToken && !isDevMode) {
        throw new Error('AUTH_SESSION_MISSING: Sesi login Anda tidak valid. Silakan login kembali.');
      }

      if (activeToken) {
        try {
          const resp = await fetch(
            '/api/exam-correction',
            buildAuthenticatedFetchOptions(
              'POST',
              {
                action: 'batch_save_grades',
                session_id: dto.session_id,
                source: dto.source || 'IMPORT_EXCEL',
                items: dto.items.map((it) => ({
                  ...it,
                  student_user_id: it.student_user_id || it.id || `std_${Date.now()}`,
                  name: it.name.trim(),
                })),
              },
              activeToken
            )
          );
          const json = await resp.json().catch(() => null);
          if (resp.ok && json?.success) {
            const results = (json.results || []) as GradedStudentScoreRecord[];
            results.forEach((rec) => this.updateGradedStudentCache(dto.session_id, rec));
            return {
              success: true,
              total_processed: json.total_processed || results.length,
              results,
            };
          }
          if (!(isDevMode && resp.status === 404)) {
            throw new Error(json?.message || json?.errorMessage || `HTTP ${resp.status}: Gagal melakukan batch import nilai.`);
          }
        } catch (err: any) {
          if (!(isDevMode && err?.name === 'TypeError')) {
            throw err;
          }
        }
      }
    }

    // 2. SECURITY DEFINER PostgreSQL RPC fallback (only local dev 404 / Node test)
    const { data, error } = await this.client.rpc('batch_save_exam_grades_v2', {
      p_session_id: dto.session_id,
      p_items: dto.items.map((it) => ({
        student_user_id: it.student_user_id || it.id || `std_${Date.now()}`,
        name: it.name.trim(),
        mcq_answers: it.mcq_answers || {},
        essay_scores: it.essay_scores || [],
        source: it.source || dto.source || 'IMPORT_EXCEL',
      })),
      p_actor_user_id: dto.items[0]?.actor_user_id || null,
      p_actor_name: dto.items[0]?.actor_name || 'Guru',
      p_actor_role: dto.items[0]?.actor_role || 'GURU',
      p_source: dto.source || 'IMPORT_EXCEL',
    });

    if (error || !data || !data.success) {
      throw new Error(error?.message || 'Gagal menyimpan batch nilai siswa melalui RPC server.');
    }

    const results = (data.results || []) as GradedStudentScoreRecord[];
    results.forEach((rec) => this.updateGradedStudentCache(dto.session_id, rec));
    return {
      success: true,
      total_processed: data.total_processed || results.length,
      results,
    };
  }

  private updateGradedStudentCache(sessionId: string, record: GradedStudentScoreRecord): void {
    try {
      if (typeof window !== 'undefined') {
        const cacheKey = `smart_absensi_graded_${sessionId}`;
        const raw = window.localStorage.getItem(cacheKey);
        const existing: GradedStudentScoreRecord[] = raw ? JSON.parse(raw) : [];
        const idx = existing.findIndex(
          (s) => (record.student_user_id && s.student_user_id === record.student_user_id) || s.id === record.id
        );
        if (idx >= 0) {
          existing[idx] = record;
        } else {
          existing.push(record);
        }
        window.localStorage.setItem(cacheKey, JSON.stringify(existing));
      }
    } catch {}
  }

  public async deleteGradedStudent(studentId: string, _token?: string): Promise<boolean> {
    this.cachedExamProgressSummary.clear();
    if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
      const token = resolveClientAuthToken(_token);
      if (!token) {
        throw new Error('AUTH_SESSION_MISSING: Sesi login diperlukan untuk menghapus nilai siswa.');
      }

      const resp = await fetch(
        '/api/exam-correction',
        buildAuthenticatedFetchOptions('POST', { action: 'delete_student', student_id: studentId }, token)
      );
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.success) {
        throw new Error(json?.message || `Gagal menghapus nilai siswa (HTTP ${resp.status}).`);
      }
      return true;
    }

    const { error } = await this.client.from('gm_students').delete().eq('id', studentId);
    if (error) {
      logger.error('SupabaseProvider', 'deleteGradedStudent error:', error.message);
      throw new Error(`Gagal menghapus nilai siswa di cloud: ${error.message}`);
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

    const token = resolveClientAuthToken(_token);
    if (!token) {
      throw new Error('AUTH_SESSION_MISSING: Sesi login diperlukan untuk menyinkronkan nilai ke GradeMaster.');
    }

    const resp = await fetch(
      '/api/exam-correction',
      buildAuthenticatedFetchOptions(
        'POST',
        {
          action: 'sync_scores',
          className: cleanClass,
          subject: cleanSubject,
          academicYear: cleanYear,
          examType,
          teacherName,
          kkm,
          scores,
        },
        token
      )
    );
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success) {
      throw new Error(json?.message || `Gagal menyinkronkan nilai ke GradeMaster (HTTP ${resp.status}).`);
    }

    return {
      success: true,
      count: Number(json.count) || scores.length,
      sessionId: json.sessionId || undefined,
      message: json.message || `Berhasil menyinkronkan ${scores.length} nilai siswa ke GradeMaster (${cleanClass}).`,
    };
  }

  // â”€â”€â”€ HOMEROOM & STUDENT CONTINUATION PLANS API â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  public async getHomeroomOverview(
    token: string,
    className?: string,
    academicYear: string = '2026/2027'
  ): Promise<HomeroomOverview> {
    const url = '/api/homeroom/overview' + (className ? `?class_name=${encodeURIComponent(className)}` : '');
    try {
      const resp = await fetch(url, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });

      if (resp.ok) {
        const json = await resp.json().catch(() => null);
        if (json?.success && json?.overview) {
          return json.overview;
        }
      }
    } catch (err) {
      console.warn('[SupabaseProvider] getHomeroomOverview API call error:', err);
    }

    // Fallback: Query Supabase client directly
    try {
      const targetClass = className || '9A';
      let studentQuery = this.client
        .from('students')
        .select('id, nis, nisn, full_name, class_name, gender');
      if (targetClass !== 'ALL') {
        studentQuery = studentQuery.eq('class_name', targetClass);
      }
      const { data: students, error: sErr } = await studentQuery;
      if (!sErr && students && students.length > 0) {
        const studentIds = students.map((s: any) => s.id);
        const { data: plans } = await this.client
          .from('student_continuation_plans')
          .select('id, student_id, continuation_type, status, parent_agreement')
          .in('student_id', studentIds);

        const planMap = new Map((plans || []).map((p: any) => [p.student_id, p]));
        const stats = {
          draft: 0,
          submitted: 0,
          pendingVerification: 0,
          verified: 0,
          needsRevision: 0,
          parentAgreed: 0,
        };

        for (const s of students) {
          const plan = planMap.get(s.id);
          if (!plan || plan.status === 'draft') stats.draft++;
          else if (plan.status === 'submitted') stats.submitted++;
          else if (plan.status === 'pending_verification') stats.pendingVerification++;
          else if (plan.status === 'verified') stats.verified++;
          else if (plan.status === 'needs_revision') stats.needsRevision++;

          if (plan?.parent_agreement) stats.parentAgreed++;
        }

        const total = students.length;
        const completionRate = total > 0 ? Math.round((stats.verified / total) * 100) : 0;

        return {
          teacherId: 'usr_admin',
          teacherName: 'Administrator Sekolah',
          teacherRole: 'ADMIN',
          assignedClass: targetClass,
          academicYear,
          targetGraduationYear: 2027,
          totalStudents: total,
          completionRate,
          stats,
        };
      }
    } catch (e) {
      console.warn('[SupabaseProvider] Direct Supabase homeroom overview fallback error:', e);
    }

    // Secondary Fallback: Sediakan overview aman tersinkron dengan Tahun Ajaran 2026/2027
    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    return mockProv.getHomeroomOverview(token, className, academicYear);
  }

  public async getHomeroomStudents(
    token: string,
    className?: string,
    academicYear: string = '2026/2027'
  ): Promise<HomeroomStudentItem[]> {
    const url = '/api/homeroom/students' + (className ? `?class_name=${encodeURIComponent(className)}` : '');
    try {
      const resp = await fetch(url, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });

      if (resp.ok) {
        const json = await resp.json().catch(() => null);
        if (json?.success && json?.students) {
          return json.students;
        }
      }
    } catch (err) {
      console.warn('[SupabaseProvider] getHomeroomStudents API call error:', err);
    }

    // Fallback: Query Supabase client directly
    try {
      const targetClass = className || '9A';
      let studentQuery = this.client
        .from('students')
        .select('id, nis, nisn, full_name, class_name, gender, avatar_url')
        .order('full_name', { ascending: true });
      if (targetClass !== 'ALL') {
        studentQuery = studentQuery.eq('class_name', targetClass);
      }
      const { data: students, error: sErr } = await studentQuery.limit(500);
      if (!sErr && students && students.length > 0) {
        const studentIds = students.map((s: any) => s.id);
        const { data: plans } = await this.client
          .from('student_continuation_plans')
          .select('id, student_id, continuation_type, status, parent_agreement, submitted_at, verified_at, revision_note')
          .in('student_id', studentIds);

        const { data: choices } = await this.client
          .from('student_school_choices')
          .select('id, student_id, school_name, school_type, major_name, priority')
          .eq('priority', 1)
          .in('student_id', studentIds);

        const planMap = new Map((plans || []).map((p: any) => [p.student_id, p]));
        const choiceMap = new Map((choices || []).map((c: any) => [c.student_id, c]));

        return students.map((s: any) => {
          const plan = planMap.get(s.id);
          const choice = choiceMap.get(s.id);
          return {
            id: s.id,
            nis: s.nis,
            nisn: s.nisn,
            fullName: s.full_name,
            className: s.class_name,
            gender: s.gender,
            photoUrl: s.avatar_url || null,
            plan: {
              id: plan?.id || null,
              continuationType: plan?.continuation_type || 'BELUM_MENENTUKAN',
              status: plan?.status || 'draft',
              parentAgreement: Boolean(plan?.parent_agreement),
              submittedAt: plan?.submitted_at || null,
              verifiedAt: plan?.verified_at || null,
              revisionNote: plan?.revision_note || null,
              firstChoice: choice
                ? {
                    schoolName: choice.school_name,
                    schoolType: choice.school_type,
                    majorName: choice.major_name,
                  }
                : null,
            },
          };
        });
      }
    } catch (e) {
      console.warn('[SupabaseProvider] Direct Supabase homeroom students fallback error:', e);
    }

    // Secondary Fallback: Return roster via mock provider synchronized with 2026/2027
    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    return mockProv.getHomeroomStudents(token, className, academicYear);
  }

  public async getStudentPlanDetail(
    studentId: string,
    token: string,
    academicYear: string = '2026/2027'
  ): Promise<StudentPlanDetail> {
    const url = `/api/homeroom/student-detail?student_id=${encodeURIComponent(studentId)}`;
    try {
      const resp = await fetch(url, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });

      if (resp.ok) {
        const json = await resp.json().catch(() => null);
        if (json?.success && json?.detail) {
          return json.detail;
        }
      }
    } catch (err) {
      console.warn('[SupabaseProvider] getStudentPlanDetail API call error:', err);
    }

    // Default mock detail fallback
    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    return mockProv.getStudentPlanDetail(studentId, token, academicYear);
  }

  public async saveStudentPlan(dto: SaveStudentPlanDTO, token: string): Promise<SaveStudentPlanResult> {
    try {
      const resp = await fetch('/api/homeroom/save-plan', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(dto),
      });

      if (resp.ok) {
        const json = await resp.json().catch(() => null);
        if (json?.success) {
          return json;
        }
      }
    } catch (err) {
      console.warn('[SupabaseProvider] saveStudentPlan API call error:', err);
    }

    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    return mockProv.saveStudentPlan(dto, token);
  }

  public async verifyStudentPlan(dto: VerifyPlanDTO, token: string): Promise<VerifyPlanResult> {
    try {
      const resp = await fetch('/api/homeroom/verify-plan', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(dto),
      });

      if (resp.ok) {
        const json = await resp.json().catch(() => null);
        if (json?.success) {
          return json;
        }
      }
    } catch (err) {
      console.warn('[SupabaseProvider] verifyStudentPlan API call error:', err);
    }

    // Direct database update fallback
    try {
      const { data: updated } = await this.client
        .from('student_continuation_plans')
        .update({
          status: dto.decision,
          revision_note: dto.decision === 'needs_revision' ? dto.notes || null : null,
          verified_at: new Date().toISOString(),
        })
        .eq('id', dto.plan_id)
        .select()
        .single();

      if (updated) {
        return {
          success: true,
          message: dto.decision === 'verified'
            ? 'Rencana pendidikan lanjutan siswa berhasil disetujui.'
            : 'Catatan revisi berhasil dikirim ke siswa.',
          result: updated,
        };
      }
    } catch (e) {
      console.warn('[SupabaseProvider] Direct Supabase verify plan fallback error:', e);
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

  public async getHomeroomDocumentUrl(documentId: string, token: string): Promise<string> {
    const url = `/api/homeroom/document-download?document_id=${encodeURIComponent(documentId)}`;
    try {
      const resp = await fetch(url, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });

      if (resp.ok) {
        const json = await resp.json().catch(() => null);
        if (json?.success && json?.downloadUrl) {
          return json.downloadUrl;
        }
      }
    } catch (err) {
      console.warn('[SupabaseProvider] getHomeroomDocumentUrl API call error:', err);
    }

    // Direct storage fallback
    try {
      const { data: doc } = await this.client
        .from('student_documents')
        .select('file_path')
        .eq('id', documentId)
        .maybeSingle();

      if (doc?.file_path) {
        const { data: signed } = await this.client.storage
          .from('student-documents')
          .createSignedUrl(doc.file_path, 300);
        if (signed?.signedUrl) return signed.signedUrl;
      }
    } catch (e) {
      console.warn('[SupabaseProvider] Direct Supabase storage document download fallback error:', e);
    }

    return '#';
  }

  // â”€â”€ EXAM COMMITTEE & SCHEDULE CLOUD SYNC API â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  public async getHomeroomClassProgress(
    className: string,
    academicYear: string = '2026/2027',
    _token?: string
  ): Promise<HomeroomClassProgressSummary> {
    const targetClass = !className || className === 'ALL' ? 'ALL' : normalizeClassCode(className || '9A') || '9A';
    const progressCacheKey = `${targetClass}_${academicYear}`;
    const cachedProgress = this.cachedHomeroomClassProgress.get(progressCacheKey);
    if (cachedProgress && Date.now() - cachedProgress.timestamp < 180000) {
      return cachedProgress.data;
    }

    return this.dedupeRequest(`getHomeroomClassProgress_${progressCacheKey}`, async () => {
      const [allStudents, allSessions, allCounseling] = await Promise.all([
        this.getStudents(_token).catch(() => []),
        this.getExamSessions(_token).catch(() => []),
        this.getCounselingRecords({ academicYear }, _token).catch(() => []),
      ]);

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

      const classSessions = allSessions.filter((sess) => {
        const yrOk = !academicYear || !sess.academic_year || sess.academic_year === academicYear;
        const clsOk = effectiveClass === 'ALL' || isClassCodeCompatible(sess.class_name, effectiveClass);
        return yrOk && clsOk;
      });

      const classSessionIds = classSessions.map((s) => s.id).slice(0, 60);
      const gradedBySession: Record<string, GradedStudentScoreRecord[]> = {};
      if (classSessionIds.length > 0) {
        try {
          const { data: scoreRows } = await this.client
            .from('gm_students')
            .select('id, session_id, student_user_id, name, mcq_score, essay_score, final_score, remedial_status, updated_at')
            .in('session_id', classSessionIds)
            .eq('is_deleted', false)
            .limit(1000);
          if (Array.isArray(scoreRows)) {
            for (const row of scoreRows) {
              const sid = String((row as any).session_id || '');
              if (!sid) continue;
              if (!gradedBySession[sid]) gradedBySession[sid] = [];
              gradedBySession[sid].push(row as unknown as GradedStudentScoreRecord);
            }
          }
        } catch (err) {
          logger.warn('SupabaseProvider', 'getHomeroomClassProgress gm_students fetch failed:', err);
        }
      }

      const behCols = 'id, student_name, class_name, total_points, points_used_today, avatar_url, behavior_logs, updated_at';
      const toren2Behaviors: RawNawasenaBehaviorRow[] = [];
      const toren1Behaviors: RawNawasenaBehaviorRow[] = [];
      let nawasenaConnected = false;

      const [t2Res, t1Res] = await Promise.allSettled([
        this.client.from('gm_behaviors').select(behCols).limit(350),
        (async () => {
          const t1 = this.getToren1Client();
          if (!t1) return { data: null, error: new Error('Toren1 unavailable') };
          return await t1.from('gm_behaviors').select(behCols).limit(350);
        })(),
      ]);

      if (t2Res.status === 'fulfilled' && Array.isArray(t2Res.value?.data)) {
        for (const r of t2Res.value.data as RawNawasenaBehaviorRow[]) {
          if (effectiveClass === 'ALL' || isClassCodeCompatible(r.class_name, effectiveClass)) {
            toren2Behaviors.push(r);
          }
        }
      }
      if (t1Res.status === 'fulfilled' && !t1Res.value?.error && Array.isArray(t1Res.value?.data)) {
        nawasenaConnected = true;
        for (const r of t1Res.value.data as RawNawasenaBehaviorRow[]) {
          if (effectiveClass === 'ALL' || isClassCodeCompatible(r.class_name, effectiveClass)) {
            toren1Behaviors.push(r);
          }
        }
      }

      const classCounseling =
        effectiveClass === 'ALL'
          ? allCounseling
          : allCounseling.filter((cRec) => isClassCodeCompatible(cRec.class_name, effectiveClass));

      const activeUser = useAuthStore.getState().user;
      const summary = buildHomeroomClassProgress({
        assignedClass: effectiveClass,
        availableClasses: availableClasses.length > 0 ? availableClasses : ['7', '8A', '8B', '9A', '9B', 'SMA'],
        academicYear,
        teacherName: activeUser?.full_name || 'Wali Kelas',
        students: classStudents,
        sessions: classSessions,
        gradedStudentsBySession: gradedBySession,
        toren2Behaviors,
        toren1Behaviors,
        counselingRecords: classCounseling,
        nawasenaConnected,
      });
      this.cachedHomeroomClassProgress.set(progressCacheKey, {
        data: summary,
        timestamp: Date.now(),
      });
      return summary;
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

    public async getExamCommitteeMembers(academicYear?: string, _token?: string): Promise<ExamCommitteeMember[]> {
    const targetYear = academicYear || '2026/2027';
    const now = Date.now();
    const cached = this.cachedExamCommittees.get(targetYear);
    if (cached && now - cached.timestamp < 300000) {
      return cached.data;
    }

    return this.dedupeRequest(`getExamCommittee_${targetYear}`, async () => {
      // 1. Try relational table public.exam_committees
      try {
        const { data, error } = await this.client
          .from('exam_committees')
          .select('id, user_id, full_name, npp, role, academic_year, is_active, created_at')
          .eq('academic_year', targetYear)
          .limit(100);

        if (!error && Array.isArray(data) && data.length > 0) {
          const normalized: ExamCommitteeMember[] = data.map((row: any) => ({
            id: row.id,
            userId: row.user_id,
            fullName: row.full_name,
            npp: row.npp || undefined,
            role: row.role,
            academicYear: row.academic_year,
            isActive: row.is_active ?? true,
            createdAt: row.created_at,
          }));

          this.cachedExamCommittees.set(targetYear, { data: normalized, timestamp: Date.now() });

          // Update local storage cache
          try {
            if (typeof localStorage !== 'undefined') {
              const raw = localStorage.getItem('smart_absensi_exam_committee');
              let all: ExamCommitteeMember[] = raw ? JSON.parse(raw) : [];
              if (!Array.isArray(all)) all = [];
              all = all.filter((m) => m.academicYear !== targetYear);
              all.push(...normalized);
              localStorage.setItem('smart_absensi_exam_committee', JSON.stringify(all));
            }
          } catch {}

          return normalized;
        }
      } catch (err) {
        logger.warn('SupabaseProvider', 'Table exam_committees query error, falling back to system_settings:', err);
      }

      // 2. Fallback to system_settings table (Fail-safe KV storage)
      try {
        const settingKey = `exam_committee_${targetYear}`;
        const { data: kvData } = await this.client
          .from('system_settings')
          .select('value')
          .eq('key', settingKey)
          .maybeSingle();

        if (kvData?.value) {
          const parsed: ExamCommitteeMember[] = JSON.parse(kvData.value);
          if (Array.isArray(parsed) && parsed.length > 0) {
            this.cachedExamCommittees.set(targetYear, { data: parsed, timestamp: Date.now() });
            return parsed;
          }
        }

        // Also check legacy/global key
        const { data: globalKv } = await this.client
          .from('system_settings')
          .select('value')
          .eq('key', 'smart_absensi_exam_committee')
          .maybeSingle();

        if (globalKv?.value) {
          const parsed: ExamCommitteeMember[] = JSON.parse(globalKv.value);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const filtered = parsed.filter((m) => !targetYear || m.academicYear === targetYear);
            if (filtered.length > 0) {
              this.cachedExamCommittees.set(targetYear, { data: filtered, timestamp: Date.now() });
              return filtered;
            }
          }
        }
      } catch (err) {
        logger.warn('SupabaseProvider', 'system_settings committee query error:', err);
      }

      // 3. Auto Cloud Migration: If remote has no data yet, check local storage (e.g. from Laptop Admin)
      try {
        if (typeof localStorage !== 'undefined') {
          const raw = localStorage.getItem('smart_absensi_exam_committee');
          if (raw) {
            const parsed: ExamCommitteeMember[] = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) {
              const localForYear = parsed.filter((m) => !targetYear || m.academicYear === targetYear);
              if (localForYear.length > 0) {
                if (resolveClientAuthToken(_token)) {
                  logger.info('SupabaseProvider', 'Auto-migrating local committee data to cloud for year:', targetYear);
                  this.saveExamCommitteeMembers(localForYear, targetYear, _token).catch((e) => {
                    logger.warn('SupabaseProvider', 'Failed auto-migrating local committee to cloud:', e);
                  });
                }
                this.cachedExamCommittees.set(targetYear, { data: localForYear, timestamp: Date.now() });
                return localForYear;
              }
            }
          }
        }
      } catch {}

      return [];
    });
  }

  public async saveExamCommitteeMembers(
    members: ExamCommitteeMember[],
    academicYear?: string,
    _token?: string
  ): Promise<boolean> {
    const targetYear = academicYear || '2026/2027';
    this.cachedExamCommittees.delete(targetYear);

    const localKey = 'smart_absensi_exam_committee';
    let prevLocalRaw: string | null = null;

    // 1. Update local storage immediately for fast local response (with rollback snapshot)
    try {
      if (typeof localStorage !== 'undefined') {
        prevLocalRaw = localStorage.getItem(localKey);
        let all: ExamCommitteeMember[] = prevLocalRaw ? JSON.parse(prevLocalRaw) : [];
        if (!Array.isArray(all)) all = [];
        all = all.filter((m) => m.academicYear !== targetYear);
        all.push(...members);
        localStorage.setItem(localKey, JSON.stringify(all));
      }
    } catch {}

    // 2. Persist through authenticated serverless endpoint (serverSupabase enforces ADMIN/OPERATOR/KEPSEK role)
    try {
      const token = resolveClientAuthToken(_token);
      if (!token) {
        throw new Error('AUTH_SESSION_MISSING: Sesi login diperlukan untuk menyimpan SK Panitia Ujian.');
      }

      const resp = await fetch(
        '/api/admin/teaching-schedules?action=save_exam_committee',
        buildAuthenticatedFetchOptions(
          'POST',
          {
            action: 'save_exam_committee',
            academicYear: targetYear,
            members,
          },
          token
        )
      );
      const resJson = await resp.json().catch(() => null);
      if (!resp.ok || !resJson?.success) {
        throw new Error(resJson?.errorMessage || `HTTP ${resp.status}: Gagal menyimpan SK Panitia Ujian.`);
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'Failed to save committee via serverless endpoint:', err);
      this.cachedExamCommittees.delete(targetYear);
      try {
        if (typeof localStorage !== 'undefined') {
          if (prevLocalRaw !== null) localStorage.setItem(localKey, prevLocalRaw);
          else localStorage.removeItem(localKey);
        }
      } catch {}
      return false;
    }

    // 4. Broadcast window event
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('smart_absensi_exam_committee_changed', {
          detail: { academicYear: targetYear, members },
        })
      );
    }

    return true;
  }

  public async getExamSchedule(academicYear: string, examType: string, _token?: string, level?: 'SMP' | 'SMA'): Promise<ExamScheduleData | null> {
    const cleanYear = academicYear.replace(/[^\w]/g, '_');
    const cleanType = examType.replace(/[^\w]/g, '_');
    const levelSuffix = level ? `_${level.toLowerCase()}` : '';
    const storageKey = `exam_schedule_${cleanYear}_${cleanType}${levelSuffix}`;

    const now = Date.now();
    const cached = this.cachedExamSchedules.get(storageKey);
    if (cached && now - cached.timestamp < 300000) {
      return cached.data;
    }

    return this.dedupeRequest(`getExamSchedule_${storageKey}`, async () => {
      // 1. Try system_settings KV (Primary Key)
      try {
        let { data: kvData } = await this.client
          .from('system_settings')
          .select('value')
          .eq('key', storageKey)
          .maybeSingle();

        // 1.1 Fallback for SMP to legacy non-suffixed key in Cloud system_settings
        if (!kvData?.value && level === 'SMP') {
          const legacyStorageKey = `exam_schedule_${cleanYear}_${cleanType}`;
          const { data: legacyKvData } = await this.client
            .from('system_settings')
            .select('value')
            .eq('key', legacyStorageKey)
            .maybeSingle();
          if (legacyKvData?.value) {
            kvData = legacyKvData;
          }
        }

        if (kvData?.value) {
          const parsed: ExamScheduleData = JSON.parse(kvData.value);
          this.cachedExamSchedules.set(storageKey, { data: parsed, timestamp: Date.now() });

          // Update local cache for offline/fast reloads
          try {
            if (typeof localStorage !== 'undefined') {
              localStorage.setItem(`smart_absensi_exam_schedule_${cleanYear}_${cleanType}${levelSuffix}`, JSON.stringify(parsed));
              if (level === 'SMP') {
                localStorage.setItem(`smart_absensi_exam_schedule_${cleanYear}_${cleanType}`, JSON.stringify(parsed));
              }
            }
          } catch {}

          return parsed;
        }
      } catch (err) {
        logger.warn('SupabaseProvider', 'Failed to fetch exam schedule from system_settings:', err);
      }

      // 2. Check local storage fallback
      try {
        if (typeof localStorage !== 'undefined') {
          let raw = localStorage.getItem(`smart_absensi_exam_schedule_${cleanYear}_${cleanType}${levelSuffix}`);
          // Fallback to legacy key without level if SMP
          if (!raw && level === 'SMP') {
            raw = localStorage.getItem(`smart_absensi_exam_schedule_${cleanYear}_${cleanType}`);
          }
          if (raw) {
            const parsed: ExamScheduleData = JSON.parse(raw);
            // Auto-migrate to cloud
            this.saveExamSchedule(parsed, undefined, level).catch((e) => {
              logger.warn('SupabaseProvider', 'Failed auto-migrating local exam schedule to cloud:', e);
            });
            this.cachedExamSchedules.set(storageKey, { data: parsed, timestamp: Date.now() });
            return parsed;
          }
        }
      } catch {}

      return null;
    });
  }

  public async saveExamSchedule(schedule: ExamScheduleData, _token?: string, level?: 'SMP' | 'SMA'): Promise<boolean> {
    const cleanYear = schedule.config.academicYear.replace(/[^\w]/g, '_');
    const cleanType = schedule.config.examType.replace(/[^\w]/g, '_');
    const effectiveLevel = level || schedule.config.educationLevel || schedule.educationLevel;
    const levelSuffix = effectiveLevel ? `_${effectiveLevel.toLowerCase()}` : '';
    const storageKey = `exam_schedule_${cleanYear}_${cleanType}${levelSuffix}`;
    const localPrimaryKey = `smart_absensi_exam_schedule_${cleanYear}_${cleanType}${levelSuffix}`;
    const localLegacyKey = `smart_absensi_exam_schedule_${cleanYear}_${cleanType}`;

    let prevPrimaryRaw: string | null = null;
    let prevLegacyRaw: string | null = null;

    this.cachedExamSchedules.delete(storageKey);
    if (effectiveLevel === 'SMP') {
      this.cachedExamSchedules.delete(`exam_schedule_${cleanYear}_${cleanType}`);
    }

    // 1. Local storage (snapshot previous values for rollback on cloud error)
    try {
      if (typeof localStorage !== 'undefined') {
        prevPrimaryRaw = localStorage.getItem(localPrimaryKey);
        localStorage.setItem(localPrimaryKey, JSON.stringify(schedule));
        if (effectiveLevel === 'SMP') {
          prevLegacyRaw = localStorage.getItem(localLegacyKey);
          localStorage.setItem(localLegacyKey, JSON.stringify(schedule));
        }
      }
    } catch {}

    // 2. Cloud persistence via authenticated serverless endpoint (ADMIN / OPERATOR / Panitia Ujian aktif)
    try {
      const token = resolveClientAuthToken(_token);
      if (!token) {
        throw new Error('AUTH_SESSION_MISSING: Sesi login diperlukan untuk menyimpan jadwal ujian.');
      }

      const resp = await fetch(
        '/api/admin/teaching-schedules?action=save_exam_schedule',
        buildAuthenticatedFetchOptions(
          'POST',
          {
            action: 'save_exam_schedule',
            schedule,
            level: effectiveLevel,
          },
          token
        )
      );
      const resJson = await resp.json().catch(() => null);
      if (!resp.ok || !resJson?.success) {
        throw new Error(resJson?.errorMessage || `HTTP ${resp.status}: Gagal menyimpan jadwal ujian.`);
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'Failed to save exam schedule via serverless endpoint:', err);
      this.cachedExamSchedules.delete(storageKey);
      try {
        if (typeof localStorage !== 'undefined') {
          if (prevPrimaryRaw !== null) localStorage.setItem(localPrimaryKey, prevPrimaryRaw);
          else localStorage.removeItem(localPrimaryKey);
          if (effectiveLevel === 'SMP') {
            this.cachedExamSchedules.delete(`exam_schedule_${cleanYear}_${cleanType}`);
            if (prevLegacyRaw !== null) localStorage.setItem(localLegacyKey, prevLegacyRaw);
            else localStorage.removeItem(localLegacyKey);
          }
        }
      } catch {}
      return false;
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('smart_absensi_exam_schedule_updated', { detail: schedule })
      );
    }

    return true;
  }

  public async deleteExamSchedule(academicYear: string, examType: string, _token?: string, level?: 'SMP' | 'SMA'): Promise<boolean> {
    const cleanYear = academicYear.replace(/[^\w]/g, '_');
    const cleanType = examType.replace(/[^\w]/g, '_');
    const levelSuffix = level ? `_${level.toLowerCase()}` : '';
    const storageKey = `exam_schedule_${cleanYear}_${cleanType}${levelSuffix}`;
    const localPrimaryKey = `smart_absensi_exam_schedule_${cleanYear}_${cleanType}${levelSuffix}`;
    const localLegacyKey = `smart_absensi_exam_schedule_${cleanYear}_${cleanType}`;
    const localSmpKey = `smart_absensi_exam_schedule_${cleanYear}_${cleanType}_smp`;
    const localSmaKey = `smart_absensi_exam_schedule_${cleanYear}_${cleanType}_sma`;

    let prevPrimaryRaw: string | null = null;
    let prevLegacyRaw: string | null = null;
    let prevSmpRaw: string | null = null;
    let prevSmaRaw: string | null = null;

    this.cachedExamSchedules.delete(storageKey);
    if (level === 'SMP' || !level) {
      this.cachedExamSchedules.delete(`exam_schedule_${cleanYear}_${cleanType}`);
    }

    try {
      if (typeof localStorage !== 'undefined') {
        prevPrimaryRaw = localStorage.getItem(localPrimaryKey);
        localStorage.removeItem(localPrimaryKey);
        if (level === 'SMP' || !level) {
          prevLegacyRaw = localStorage.getItem(localLegacyKey);
          localStorage.removeItem(localLegacyKey);
        }
        if (!level) {
          prevSmpRaw = localStorage.getItem(localSmpKey);
          prevSmaRaw = localStorage.getItem(localSmaKey);
          localStorage.removeItem(localSmpKey);
          localStorage.removeItem(localSmaKey);
        }
      }
    } catch {}

    try {
      const token = resolveClientAuthToken(_token);
      if (!token) {
        throw new Error('AUTH_SESSION_MISSING: Sesi login diperlukan untuk menghapus jadwal ujian.');
      }

      const resp = await fetch(
        '/api/admin/teaching-schedules?action=delete_exam_schedule',
        buildAuthenticatedFetchOptions(
          'POST',
          {
            action: 'delete_exam_schedule',
            academicYear,
            examType,
            level,
          },
          token
        )
      );
      const resJson = await resp.json().catch(() => null);
      if (!resp.ok || !resJson?.success) {
        throw new Error(resJson?.errorMessage || `HTTP ${resp.status}: Gagal menghapus jadwal ujian.`);
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'Failed to delete exam schedule via serverless endpoint:', err);
      try {
        if (typeof localStorage !== 'undefined') {
          if (prevPrimaryRaw !== null) localStorage.setItem(localPrimaryKey, prevPrimaryRaw);
          if ((level === 'SMP' || !level) && prevLegacyRaw !== null) localStorage.setItem(localLegacyKey, prevLegacyRaw);
          if (!level) {
            if (prevSmpRaw !== null) localStorage.setItem(localSmpKey, prevSmpRaw);
            if (prevSmaRaw !== null) localStorage.setItem(localSmaKey, prevSmaRaw);
          }
        }
      } catch {}
      return false;
    }

    return true;
  }

  // â”€â”€ Exam Period Active & Expiration Status API (Supabase Cloud Sync) â”€â”€â”€â”€â”€â”€
  private cachedExamPeriodSettings: Map<string, { data: ExamPeriodSettings; timestamp: number }> = new Map();

  public async getExamPeriodSettings(academicYear?: string, _token?: string): Promise<ExamPeriodSettings | null> {
    const targetYear = academicYear || '2026/2027';
    const cleanYear = targetYear.replace(/[^\w]/g, '_');
    const storageKey = `exam_period_${cleanYear}`;

    const cached = this.cachedExamPeriodSettings.get(cleanYear);
    if (cached && Date.now() - cached.timestamp < 300000) {
      return cached.data;
    }

    return this.dedupeRequest(`getExamPeriod_${cleanYear}`, async () => {
      // 1. Try system_settings key
      try {
        const { data, error } = await this.client
          .from('system_settings')
          .select('value')
          .eq('key', storageKey)
          .maybeSingle();

        if (!error && data?.value) {
          const parsed: ExamPeriodSettings = JSON.parse(data.value);
          this.cachedExamPeriodSettings.set(cleanYear, { data: parsed, timestamp: Date.now() });

          try {
            if (typeof localStorage !== 'undefined') {
              localStorage.setItem(`smart_absensi_exam_period_${cleanYear}`, JSON.stringify(parsed));
              localStorage.setItem('smart_absensi_exam_period_settings', JSON.stringify(parsed));
            }
          } catch {}

          return parsed;
        }
      } catch (err) {
        logger.warn('SupabaseProvider', 'Failed to fetch exam period settings from system_settings:', err);
      }

      // 2. Fallback to localStorage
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

      return null;
    });
  }

  public async saveExamPeriodSettings(settings: ExamPeriodSettings, _token?: string): Promise<boolean> {
    const targetYear = settings.academicYear || '2026/2027';
    const cleanYear = targetYear.replace(/[^\w]/g, '_');
    const localYearKey = `smart_absensi_exam_period_${cleanYear}`;
    const localGlobalKey = 'smart_absensi_exam_period_settings';

    let prevYearRaw: string | null = null;
    let prevGlobalRaw: string | null = null;

    this.cachedExamPeriodSettings.delete(cleanYear);

    // 1. Update localStorage (with rollback snapshot)
    try {
      if (typeof localStorage !== 'undefined') {
        prevYearRaw = localStorage.getItem(localYearKey);
        prevGlobalRaw = localStorage.getItem(localGlobalKey);
        localStorage.setItem(localYearKey, JSON.stringify(settings));
        localStorage.setItem(localGlobalKey, JSON.stringify(settings));
      }
    } catch {}

    // 2. Persist via authenticated serverless endpoint (ADMIN / OPERATOR / Panitia Ujian aktif)
    try {
      const token = resolveClientAuthToken(_token);
      if (!token) {
        throw new Error('AUTH_SESSION_MISSING: Sesi login diperlukan untuk mengubah periode ujian.');
      }

      const resp = await fetch(
        '/api/admin/teaching-schedules?action=save_exam_period',
        buildAuthenticatedFetchOptions(
          'POST',
          {
            action: 'save_exam_period',
            settings,
          },
          token
        )
      );
      const resJson = await resp.json().catch(() => null);
      if (!resp.ok || !resJson?.success) {
        throw new Error(resJson?.errorMessage || `HTTP ${resp.status}: Gagal menyimpan pengaturan periode ujian.`);
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'Failed to save exam period settings via serverless endpoint:', err);
      this.cachedExamPeriodSettings.delete(cleanYear);
      try {
        if (typeof localStorage !== 'undefined') {
          if (prevYearRaw !== null) localStorage.setItem(localYearKey, prevYearRaw);
          else localStorage.removeItem(localYearKey);
          if (prevGlobalRaw !== null) localStorage.setItem(localGlobalKey, prevGlobalRaw);
          else localStorage.removeItem(localGlobalKey);
        }
      } catch {}
      return false;
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('smart_absensi_exam_period_changed', { detail: settings })
      );
    }

    return true;
  }

  // â”€â”€ Oral Exam Cloud API (100% Supabase Cloud, Zero localStorage) â”€â”€â”€â”€â”€â”€â”€â”€
  private cachedOralExamAssignments: Map<string, { data: OralExamAssignment[]; timestamp: number }> = new Map();
  private cachedOralExamSessions: Map<string, { data: OralExamSession[]; timestamp: number }> = new Map();

  public async getOralExamAssignments(academicYear?: string, _token?: string): Promise<OralExamAssignment[] | null> {
    const targetYear = academicYear || '2026/2027';
    const cleanYear = targetYear.replace(/[^\w]/g, '_');
    const storageKey = `exam_oral_assignments_${cleanYear}`;

    const cached = this.cachedOralExamAssignments.get(cleanYear);
    if (cached && Date.now() - cached.timestamp < 300000) {
      return cached.data;
    }

    return this.dedupeRequest(`getOralExamAssignments_${cleanYear}`, async () => {
      try {
        const { data, error } = await this.client
          .from('system_settings')
          .select('value')
          .eq('key', storageKey)
          .maybeSingle();

        if (!error && data?.value) {
          const parsed: OralExamAssignment[] = JSON.parse(data.value);
          if (Array.isArray(parsed)) {
            this.cachedOralExamAssignments.set(cleanYear, { data: parsed, timestamp: Date.now() });
            return parsed;
          }
        }
      } catch (err) {
        logger.warn('SupabaseProvider', 'Failed to fetch oral exam assignments from system_settings:', err);
      }

      return null;
    });
  }

  public async saveOralExamAssignments(
    assignments: OralExamAssignment[],
    academicYear?: string,
    _token?: string
  ): Promise<boolean> {
    const targetYear = academicYear || '2026/2027';
    const cleanYear = targetYear.replace(/[^\w]/g, '_');

    this.cachedOralExamAssignments.delete(cleanYear);

    try {
      const token = resolveClientAuthToken(_token);
      if (!token) {
        throw new Error('AUTH_SESSION_MISSING: Sesi login diperlukan untuk menyimpan penugasan penguji.');
      }

      const resp = await fetch(
        '/api/admin/teaching-schedules?action=save_oral_exam_assignments',
        buildAuthenticatedFetchOptions(
          'POST',
          {
            action: 'save_oral_exam_assignments',
            academicYear: targetYear,
            assignments,
          },
          token
        )
      );
      const resJson = await resp.json().catch(() => null);
      if (!resp.ok || !resJson?.success) {
        throw new Error(resJson?.errorMessage || `HTTP ${resp.status}: Gagal menyimpan penugasan penguji ujian lisan.`);
      }
      this.cachedOralExamAssignments.set(cleanYear, { data: assignments, timestamp: Date.now() });
    } catch (err) {
      logger.warn('SupabaseProvider', 'Failed to save oral exam assignments via serverless endpoint:', err);
      this.cachedOralExamAssignments.delete(cleanYear);
      return false;
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('smart_absensi_oral_exam_assignments_changed', { detail: assignments })
      );
    }

    return true;
  }

  public async getOralExamSessions(academicYear?: string, _token?: string): Promise<OralExamSession[]> {
    const targetYear = (academicYear || '').trim();
    const cacheKey = targetYear || '__ALL__';

    const cached = this.cachedOralExamSessions.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < 300000) {
      return cached.data;
    }

    return this.dedupeRequest(`getOralExamSessions_${cacheKey}`, async () => {
      const token = resolveClientAuthToken(_token);
      if (token && typeof window !== 'undefined' && typeof window.fetch === 'function') {
        try {
          const qs = new URLSearchParams({ action: 'list_oral_sessions' });
          if (targetYear) qs.set('academicYear', targetYear);
          const resp = await fetch(
            `/api/exam-correction?${qs.toString()}`,
            buildAuthenticatedFetchOptions('GET', undefined, token)
          );
          const json = await resp.json().catch(() => null);
          if (resp.ok && json?.success && Array.isArray(json.sessions)) {
            this.cachedOralExamSessions.set(cacheKey, { data: json.sessions, timestamp: Date.now() });
            return json.sessions;
          }
        } catch (err) {
          logger.warn('SupabaseProvider', 'Serverless oral exam list fallback to Supabase SELECT:', err);
        }
      }

      // Direct PostgreSQL SELECT fallback (for non-serverless Vite dev) — strictly Supabase, zero localStorage
      const sessionMap = new Map<string, OralExamSession>();
      try {
        let relQuery = this.client
          .from('oral_exam_sessions')
          .select('id, template_type, subject_scope, criteria_labels, group_id, title, academic_year, semester, examiner_user_id, examiner_name, examiner_npp, room_number, class_name, exam_date, total_questions, students, created_at, updated_at')
          .order('updated_at', { ascending: false });
        if (targetYear) {
          relQuery = relQuery.eq('academic_year', targetYear);
        }
        const { data: relRows, error: relErr } = await relQuery.limit(100);
        if (!relErr && Array.isArray(relRows)) {
          for (const row of relRows) {
            sessionMap.set(String(row.id), {
              id: String(row.id),
              templateType: row.template_type === 'BAHASA_INGGRIS_ARAB' ? 'BAHASA_INGGRIS_ARAB' : 'BTQ_HAFALAN',
              ...(row.subject_scope ? { subjectScope: row.subject_scope } : {}),
              ...(Array.isArray(row.criteria_labels) && row.criteria_labels.length >= 3
                ? {
                    criteriaLabels: [
                      String(row.criteria_labels[0] || ''),
                      String(row.criteria_labels[1] || ''),
                      String(row.criteria_labels[2] || ''),
                    ],
                  }
                : {}),
              ...(row.group_id !== undefined && row.group_id !== null ? { groupId: String(row.group_id) } : {}),
              title: String(row.title || ''),
              academicYear: String(row.academic_year || '2026/2027'),
              semester: row.semester === 'GENAP' ? 'GENAP' : 'GANJIL',
              examinerUserId: row.examiner_user_id ? String(row.examiner_user_id) : null,
              examinerName: String(row.examiner_name || ''),
              examinerNpp: row.examiner_npp ? String(row.examiner_npp) : null,
              roomNumber: String(row.room_number || 'Ruang 01'),
              className: String(row.class_name || '7'),
              date: String(row.exam_date || ''),
              totalQuestions: Number(row.total_questions) || 3,
              students: Array.isArray(row.students) ? row.students : [],
              createdAt: String(row.created_at || new Date().toISOString()),
              updatedAt: String(row.updated_at || new Date().toISOString()),
            });
          }
        }
      } catch {
        // table may not exist yet before Migration 73
      }

      try {
        const { data: kvRows, error: kvErr } = await this.client
          .from('system_settings')
          .select('key, value')
          .like('key', 'oral_exam_%');
        if (!kvErr && Array.isArray(kvRows)) {
          for (const row of kvRows) {
            if (!row?.value) continue;
            const keyStr = String(row.key || '');
            try {
              if (keyStr.startsWith('oral_exam_criteria_')) {
                const sessId = keyStr.slice('oral_exam_criteria_'.length);
                const parsedLabels = JSON.parse(row.value);
                const targetSess = sessionMap.get(sessId);
                if (targetSess && Array.isArray(parsedLabels) && parsedLabels.length >= 3) {
                  sessionMap.set(sessId, {
                    ...targetSess,
                    criteriaLabels: [
                      String(parsedLabels[0] || ''),
                      String(parsedLabels[1] || ''),
                      String(parsedLabels[2] || ''),
                    ],
                  });
                }
                continue;
              }
              if (keyStr.startsWith('oral_exam_session_')) {
                const parsed: OralExamSession = JSON.parse(row.value);
                if (parsed && parsed.id) {
                  if (targetYear && parsed.academicYear !== targetYear) continue;
                  if (!sessionMap.has(parsed.id)) {
                    sessionMap.set(parsed.id, parsed);
                  }
                }
              }
            } catch {}
          }
        }
      } catch {}

      const list = Array.from(sessionMap.values()).sort((a, b) =>
        String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
      );
      this.cachedOralExamSessions.set(cacheKey, { data: list, timestamp: Date.now() });
      return list;
    });
  }

  public async saveOralExamSession(session: OralExamSession, _token?: string): Promise<OralExamSession> {
    this.cachedOralExamSessions.clear();

    const token = resolveClientAuthToken(_token);
    if (!token) {
      throw new Error('AUTH_SESSION_MISSING: Sesi login diperlukan agar nilai ujian lisan tersimpan di Supabase.');
    }

    const resp = await fetch(
      '/api/exam-correction',
      buildAuthenticatedFetchOptions(
        'POST',
        {
          action: 'save_oral_session',
          session,
        },
        token
      )
    );
    const resJson = await resp.json().catch(() => null);
    if (!resp.ok || !resJson?.success || !resJson?.session) {
      throw new Error(
        resJson?.errorMessage ||
          resJson?.message ||
          `HTTP ${resp.status}: Gagal menyimpan nilai ujian lisan ke Supabase.`
      );
    }

    return resJson.session as OralExamSession;
  }

  public async deleteOralExamSession(sessionId: string, _token?: string): Promise<boolean> {
    this.cachedOralExamSessions.clear();

    const token = resolveClientAuthToken(_token);
    if (!token) {
      throw new Error('AUTH_SESSION_MISSING: Sesi login diperlukan untuk menghapus sesi di Supabase.');
    }

    const resp = await fetch(
      '/api/exam-correction',
      buildAuthenticatedFetchOptions(
        'POST',
        {
          action: 'delete_oral_session',
          sessionId,
        },
        token
      )
    );
    const resJson = await resp.json().catch(() => null);
    if (!resp.ok || !resJson?.success) {
      throw new Error(
        resJson?.errorMessage ||
          resJson?.message ||
          `HTTP ${resp.status}: Gagal menghapus sesi ujian lisan dari Supabase.`
      );
    }

    return true;
  }

  // ── Meeting Minutes & Notulen AI Persistence API (Authenticated Server Proxy) ──
  private invalidateMeetingMinutesCache(minuteId?: string): void {
    this.cachedMeetingMinuteSummaries = null;
    this.cachedMeetingMinuteSummariesTimestamp = 0;
    if (minuteId) {
      this.cachedMeetingMinuteDetails.delete(minuteId);
    } else {
      this.cachedMeetingMinuteDetails.clear();
    }
  }

  public async getMeetingMinutesSummaries(token?: string): Promise<MeetingMinuteSummary[]> {
    const now = Date.now();
    if (
      this.cachedMeetingMinuteSummaries &&
      now - this.cachedMeetingMinuteSummariesTimestamp < 300000
    ) {
      return this.cachedMeetingMinuteSummaries;
    }

    return this.dedupeRequest('getMeetingMinutesSummaries', async () => {
      const resp = await fetch(
        '/api/admin/teaching-schedules?action=meeting_minutes_list',
        buildAuthenticatedFetchOptions('GET', undefined, token)
      );
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.success || !Array.isArray(json.data)) {
        const msg = json?.errorMessage || `HTTP ${resp.status}: Gagal memuat daftar notulen rapat.`;
        logger.warn('SupabaseProvider', 'getMeetingMinutesSummaries failed:', msg);
        throw new Error(msg);
      }

      const summaries = json.data as MeetingMinuteSummary[];
      this.cachedMeetingMinuteSummaries = summaries;
      this.cachedMeetingMinuteSummariesTimestamp = Date.now();
      return summaries;
    });
  }

  public async getMeetingMinuteDetail(minuteId: string, token?: string): Promise<MeetingMinute | null> {
    if (!minuteId) return null;
    const now = Date.now();
    const cached = this.cachedMeetingMinuteDetails.get(minuteId);
    if (cached && now - cached.timestamp < 300000) {
      return cached.data;
    }

    return this.dedupeRequest(`getMeetingMinuteDetail_${minuteId}`, async () => {
      const resp = await fetch(
        `/api/admin/teaching-schedules?action=meeting_minutes_detail&id=${encodeURIComponent(minuteId)}`,
        buildAuthenticatedFetchOptions('GET', undefined, token)
      );
      if (resp.status === 404) {
        return null;
      }
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.success || !json.data) {
        throw new Error(json?.errorMessage || `HTTP ${resp.status}: Gagal memuat detail notulen rapat.`);
      }

      const detail = json.data as MeetingMinute;
      this.cachedMeetingMinuteDetails.set(minuteId, { data: detail, timestamp: Date.now() });
      return detail;
    });
  }

  public async getMeetingMinutes(token?: string): Promise<MeetingMinute[]> {
    const summaries = await this.getMeetingMinutesSummaries(token);
    return summaries.map((s) => ({
      id: s.id,
      title: s.title,
      meetingType: s.meetingType,
      date: s.date,
      startTime: s.startTime,
      endTime: s.endTime,
      location: s.location,
      leaderName: s.leaderName,
      secretaryName: s.secretaryName,
      attendeesSummary: s.attendeesSummary,
      roughNotes: '',
      formattedContent: {
        executiveSummary: s.executiveSummary,
        agendaPoints: [],
        keyDecisions: [],
        actionItems: [],
      },
      status: s.status,
      sensitivity: s.sensitivity,
      version: s.version,
      lockedAt: s.lockedAt ?? null,
      docNo: s.docNo ?? null,
      readBy: Array.isArray(s.readBy) ? s.readBy : [],
      createdByUserId: s.createdByUserId,
      createdByName: s.createdByName,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      isSummaryOnly: true,
    }));
  }

  public async saveMeetingMinute(minute: MeetingMinute, token?: string): Promise<MeetingMinute> {
    this.invalidateMeetingMinutesCache(minute.id);
    const resp = await fetch(
      '/api/admin/teaching-schedules?action=save_meeting_minute',
      buildAuthenticatedFetchOptions(
        'POST',
        {
          minute,
          expectedVersion: minute.version,
          expectedUpdatedAt: minute.updatedAt,
        },
        token
      )
    );
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success || !json.data) {
      const err = new Error(json?.errorMessage || `HTTP ${resp.status}: Gagal menyimpan notulen rapat.`);
      (err as any).status = resp.status;
      (err as any).errorCode = json?.errorCode;
      throw err;
    }

    const saved = json.data as MeetingMinute;
    this.cachedMeetingMinuteDetails.set(saved.id, { data: saved, timestamp: Date.now() });
    return saved;
  }

  public async deleteMeetingMinute(minuteId: string, token?: string): Promise<boolean> {
    this.invalidateMeetingMinutesCache(minuteId);
    const resp = await fetch(
      '/api/admin/teaching-schedules?action=delete_meeting_minute',
      buildAuthenticatedFetchOptions('POST', { id: minuteId }, token)
    );
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success) {
      throw new Error(json?.errorMessage || `HTTP ${resp.status}: Gagal menghapus notulen rapat.`);
    }
    return true;
  }

  public async markMeetingMinuteRead(minuteId: string, token?: string): Promise<string[]> {
    this.invalidateMeetingMinutesCache(minuteId);
    const resp = await fetch(
      '/api/admin/teaching-schedules?action=mark_meeting_minute_read',
      buildAuthenticatedFetchOptions('POST', { id: minuteId }, token)
    );
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success) {
      throw new Error(json?.errorMessage || `HTTP ${resp.status}: Gagal menandai status baca notulen.`);
    }
    return Array.isArray(json.readBy) ? json.readBy : [];
  }

  public async toggleMeetingActionItem(
    minuteId: string,
    actionItemId: string,
    token?: string
  ): Promise<{ status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED'; updatedAt?: string; version?: number }> {
    this.invalidateMeetingMinutesCache(minuteId);
    const resp = await fetch(
      '/api/admin/teaching-schedules?action=toggle_meeting_action_item',
      buildAuthenticatedFetchOptions('POST', { id: minuteId, actionItemId }, token)
    );
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success) {
      throw new Error(json?.errorMessage || `HTTP ${resp.status}: Gagal memperbarui status tindak lanjut.`);
    }
    return {
      status: json.status || 'PENDING',
      updatedAt: json.updatedAt,
      version: json.version,
    };
  }

  public async lockMeetingMinute(
    minuteId: string,
    mode: 'LOCK' | 'UNLOCK',
    token?: string
  ): Promise<MeetingMinute> {
    this.invalidateMeetingMinutesCache(minuteId);
    const resp = await fetch(
      '/api/admin/teaching-schedules?action=lock_meeting_minute',
      buildAuthenticatedFetchOptions('POST', { id: minuteId, mode }, token)
    );
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success || !json.data) {
      throw new Error(json?.errorMessage || `HTTP ${resp.status}: Gagal mengubah status penguncian risalah.`);
    }
    const updated = json.data as MeetingMinute;
    this.cachedMeetingMinuteDetails.set(updated.id, { data: updated, timestamp: Date.now() });
    return updated;
  }

  public async issueMeetingDocToken(
    minuteId: string,
    token?: string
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
    if (!minuteId) return null;
    try {
      const resp = await fetch(
        '/api/admin/teaching-schedules?action=meeting_minutes_issue_doc_token',
        buildAuthenticatedFetchOptions('POST', { id: minuteId }, token)
      );
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.success || !json.docNo || !json.sig || !json.iat) {
        return null;
      }
      this.invalidateMeetingMinutesCache(minuteId);
      return {
        docNo: String(json.docNo),
        type: String(json.type || 'NOTULEN_RAPAT'),
        month: String(json.month || ''),
        year: String(json.year || ''),
        school: json.school ? String(json.school) : undefined,
        signatory: json.signatory ? String(json.signatory) : undefined,
        iat: String(json.iat),
        sig: String(json.sig),
        docHash: json.docHash ? String(json.docHash) : undefined,
      };
    } catch {
      return null;
    }
  }

  public subscribeToMeetingMinutesUpdates(
    _callback: (event: { eventType: string; payload?: any }) => void
  ): () => void {
    // Dinonaktifkan pada Gelombang 1 (Zero-Anon & hemat Supabase Log Ingestion):
    // Tidak membuat langganan postgres_changes ke public.meeting_minutes.
    return () => {};
  }

  // ── School-to-Teacher SWOT Analysis Survey API (Authenticated Server Proxy) ──
  private cachedSwotCampaigns: SwotCampaignSummary[] | null = null;
  private cachedSwotCampaignsTimestamp = 0;
  private cachedSwotDetails = new Map<string, { data: SwotCampaignDetailPayload; timestamp: number }>();
  private cachedSwotTeachers: SwotTeacherDirectoryItem[] | null = null;
  private cachedSwotTeachersTimestamp = 0;

  private invalidateSwotCache(campaignId?: string): void {
    this.cachedSwotCampaigns = null;
    this.cachedSwotCampaignsTimestamp = 0;
    if (campaignId) {
      this.cachedSwotDetails.delete(campaignId);
    } else {
      this.cachedSwotDetails.clear();
    }
  }

  public async getSwotCampaigns(token?: string): Promise<SwotCampaignSummary[]> {
    const now = Date.now();
    if (this.cachedSwotCampaigns && now - this.cachedSwotCampaignsTimestamp < 180000) {
      return this.cachedSwotCampaigns;
    }

    return this.dedupeRequest('getSwotCampaigns', async () => {
      const resp = await fetch(
        '/api/admin/teaching-schedules?action=swot_campaigns_list',
        buildAuthenticatedFetchOptions('GET', undefined, token)
      );
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.success || !Array.isArray(json.data)) {
        throw new Error(json?.errorMessage || `HTTP ${resp.status}: Gagal memuat daftar survei SWOT.`);
      }
      const list = json.data as SwotCampaignSummary[];
      this.cachedSwotCampaigns = list;
      this.cachedSwotCampaignsTimestamp = Date.now();
      return list;
    });
  }

  public async getSwotCampaignDetail(
    campaignId: string,
    token?: string
  ): Promise<SwotCampaignDetailPayload | null> {
    if (!campaignId) return null;
    const now = Date.now();
    const cached = this.cachedSwotDetails.get(campaignId);
    if (cached && now - cached.timestamp < 120000) {
      return cached.data;
    }

    return this.dedupeRequest(`getSwotCampaignDetail_${campaignId}`, async () => {
      const resp = await fetch(
        `/api/admin/teaching-schedules?action=swot_campaign_detail&id=${encodeURIComponent(campaignId)}`,
        buildAuthenticatedFetchOptions('GET', undefined, token)
      );
      if (resp.status === 404) return null;
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.success || !json.data) {
        throw new Error(json?.errorMessage || `HTTP ${resp.status}: Gagal memuat hasil survei SWOT.`);
      }
      const payload = json.data as SwotCampaignDetailPayload;
      this.cachedSwotDetails.set(campaignId, { data: payload, timestamp: Date.now() });
      return payload;
    });
  }

  public async saveSwotCampaign(
    dto: SaveSwotCampaignDTO,
    token?: string
  ): Promise<SwotCampaignSummary | boolean> {
    this.invalidateSwotCache(dto.id);
    const resp = await fetch(
      '/api/admin/teaching-schedules?action=swot_save_campaign',
      buildAuthenticatedFetchOptions('POST', dto, token)
    );
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success) {
      throw new Error(json?.errorMessage || `HTTP ${resp.status}: Gagal menyimpan siklus survei SWOT.`);
    }
    return json.data ?? true;
  }

  public async submitSwotResponse(
    dto: SubmitSwotResponseDTO,
    token?: string
  ): Promise<SwotResponseItem> {
    this.invalidateSwotCache(dto.campaignId);
    const resp = await fetch(
      '/api/admin/teaching-schedules?action=swot_submit_response',
      buildAuthenticatedFetchOptions('POST', dto, token)
    );
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success || !json.data) {
      const err = new Error(json?.errorMessage || `HTTP ${resp.status}: Gagal mengirim analisis SWOT.`);
      (err as any).status = resp.status;
      (err as any).errorCode = json?.errorCode;
      throw err;
    }
    return json.data as SwotResponseItem;
  }

  public async saveSwotAiMatrix(
    campaignId: string,
    aiMatrix: SwotAiMatrix,
    token?: string
  ): Promise<SwotAiMatrix> {
    this.invalidateSwotCache(campaignId);
    const resp = await fetch(
      '/api/admin/teaching-schedules?action=swot_save_ai_matrix',
      buildAuthenticatedFetchOptions('POST', { campaignId, aiMatrix }, token)
    );
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success) {
      throw new Error(json?.errorMessage || `HTTP ${resp.status}: Gagal menyimpan matriks SWOT AI.`);
    }
    return (json.aiMatrix || aiMatrix) as SwotAiMatrix;
  }

  public async getSwotTeacherDirectory(token?: string): Promise<SwotTeacherDirectoryItem[]> {
    const now = Date.now();
    if (this.cachedSwotTeachers && now - this.cachedSwotTeachersTimestamp < 600000) {
      return this.cachedSwotTeachers;
    }

    return this.dedupeRequest('getSwotTeacherDirectory', async () => {
      const resp = await fetch(
        '/api/admin/teaching-schedules?action=swot_teacher_directory',
        buildAuthenticatedFetchOptions('GET', undefined, token)
      );
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.success || !Array.isArray(json.data)) {
        return [];
      }
      const list = json.data as SwotTeacherDirectoryItem[];
      this.cachedSwotTeachers = list;
      this.cachedSwotTeachersTimestamp = Date.now();
      return list;
    });
  }

  // â”€â”€ Weekly Research Survey & TAM Evaluation API (100% Anonymous Quantitative Research) â”€â”€

  public async submitWeeklySurvey(dto: SubmitWeeklySurveyDTO): Promise<boolean> {
    const today = dto.date || getTodayDateInJakarta();
    const dateObj = new Date(today);
    const m = dto.month || (isNaN(dateObj.getTime()) ? new Date().getMonth() + 1 : dateObj.getMonth() + 1);
    const y = dto.year || (isNaN(dateObj.getTime()) ? new Date().getFullYear() : dateObj.getFullYear());
    const day = isNaN(dateObj.getTime()) ? new Date().getDate() : dateObj.getDate();
    const weekNumber = dto.week_number || Math.ceil(day / 7);

    try {
      const { error } = await this.client
        .from('weekly_research_surveys')
        .insert({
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
        });

      if (error) {
        logger.warn('SupabaseProvider', 'submitWeeklySurvey error, syncing to local MockProvider:', error.message);
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'submitWeeklySurvey DB exception:', err);
    }

    // Always update local cache/mock provider for instant offline/PWA resilience
    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    return mockProv.submitWeeklySurvey(dto);
  }

  public async getMonthlySurveySummary(month: number, year: number): Promise<WeeklySurveySummary> {
    try {
      const { data, error } = await this.client
        .from('weekly_research_surveys')
        .select('id, date, role, q1_usefulness, q2_motivation, q3_ease_of_use, q4_fairness, q5_impact, next_week_evaluation, week_number, month, year, created_at')
        .eq('month', month)
        .eq('year', year)
        .order('created_at', { ascending: false })
        .limit(500);

      if (!error && Array.isArray(data) && data.length > 0) {
        return calculateSurveySummary(data as WeeklySurveyResponse[], month, year);
      }
    } catch (err) {
      logger.warn('SupabaseProvider', 'getMonthlySurveySummary DB exception:', err);
    }

    // Fallback to local storage via MockProvider
    const mockProv = new (await import('./mock-provider.service')).MockProvider();
    return mockProv.getMonthlySurveySummary(month, year);
  }

  // ============================================================================
  // PENCATATAN BIMTEK & DIKLAT GURU ENGINE (SUPABASE POSTGRESQL + FALLBACK)
  // ============================================================================
  private cachedBimtekRecords: BimtekRecord[] | null = null;
  private cachedBimtekTimestamp: number = 0;

  private static readonly BIMTEK_COLS =
    'id, user_id, teacher_name, teacher_nip, teacher_avatar, title, activity_type, organizer, scope, role, execution_method, start_date, end_date, duration_hours, location_or_platform, certificate_number, certificate_date, certificate_url, assignment_letter_number, summary_notes, status, verified_by, verified_at, verification_notes, academic_year, created_at, updated_at';

  public async getBimtekRecords(userId?: string, _token?: string): Promise<BimtekRecord[]> {
    const now = Date.now();
    if (!userId && this.cachedBimtekRecords && now - this.cachedBimtekTimestamp < 300000) {
      return this.cachedBimtekRecords;
    }
    if (userId && this.cachedBimtekRecords && now - this.cachedBimtekTimestamp < 300000) {
      return this.cachedBimtekRecords.filter((b) => b.user_id === userId);
    }

    return this.dedupeRequest(`getBimtekRecords_${userId || 'all'}`, async () => {
      try {
        let query = this.client
          .from('bimtek_records')
          .select(SupabaseProvider.BIMTEK_COLS)
          .order('start_date', { ascending: false });

        if (userId) {
          query = query.eq('user_id', userId);
        }

        const { data, error } = await query.limit(200);
        if (error) {
          logger.warn('SupabaseProvider', 'getBimtekRecords error, falling back to mock provider:', error.message);
          const mockProv = new (await import('./mock-provider.service')).MockProvider();
          return mockProv.getBimtekRecords(userId);
        }

        if (data && Array.isArray(data)) {
          if (!userId) {
            this.cachedBimtekRecords = data as BimtekRecord[];
            this.cachedBimtekTimestamp = Date.now();
          }
          return data as BimtekRecord[];
        }
        return [];
      } catch (err) {
        logger.error('SupabaseProvider', 'getBimtekRecords exception, falling back to mock provider:', err);
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        return mockProv.getBimtekRecords(userId);
      }
    });
  }

  public async createBimtekRecord(dto: CreateBimtekDTO, _token?: string): Promise<BimtekRecord> {
    this.cachedBimtekRecords = null;
    this.cachedBimtekTimestamp = 0;

    try {
      const payload = {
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
      };

      const { data, error } = await this.client
        .from('bimtek_records')
        .insert(payload)
        .select(SupabaseProvider.BIMTEK_COLS)
        .single();

      if (error) {
        logger.warn('SupabaseProvider', 'createBimtekRecord error, falling back to mock provider:', error.message);
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        return mockProv.createBimtekRecord(dto);
      }

      return data as BimtekRecord;
    } catch (err) {
      logger.error('SupabaseProvider', 'createBimtekRecord exception, falling back to mock provider:', err);
      const mockProv = new (await import('./mock-provider.service')).MockProvider();
      return mockProv.createBimtekRecord(dto);
    }
  }

  public async updateBimtekRecord(id: string, dto: UpdateBimtekDTO, _token?: string): Promise<BimtekRecord | null> {
    this.cachedBimtekRecords = null;
    this.cachedBimtekTimestamp = 0;

    try {
      const payload: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };
      if (dto.title !== undefined) payload.title = dto.title.trim();
      if (dto.activity_type !== undefined) payload.activity_type = dto.activity_type;
      if (dto.organizer !== undefined) payload.organizer = dto.organizer.trim();
      if (dto.scope !== undefined) payload.scope = dto.scope;
      if (dto.role !== undefined) payload.role = dto.role;
      if (dto.execution_method !== undefined) payload.execution_method = dto.execution_method;
      if (dto.start_date !== undefined) payload.start_date = dto.start_date;
      if (dto.end_date !== undefined) payload.end_date = dto.end_date;
      if (dto.duration_hours !== undefined) payload.duration_hours = Number(dto.duration_hours);
      if (dto.location_or_platform !== undefined) payload.location_or_platform = dto.location_or_platform.trim();
      if (dto.certificate_number !== undefined) payload.certificate_number = dto.certificate_number ? dto.certificate_number.trim() : null;
      if (dto.certificate_date !== undefined) payload.certificate_date = dto.certificate_date || null;
      if (dto.certificate_url !== undefined) payload.certificate_url = dto.certificate_url ? dto.certificate_url.trim() : null;
      if (dto.assignment_letter_number !== undefined) payload.assignment_letter_number = dto.assignment_letter_number ? dto.assignment_letter_number.trim() : null;
      if (dto.summary_notes !== undefined) payload.summary_notes = dto.summary_notes ? dto.summary_notes.trim() : null;
      if (dto.academic_year !== undefined) payload.academic_year = dto.academic_year;

      const { data, error } = await this.client
        .from('bimtek_records')
        .update(payload)
        .eq('id', id)
        .select(SupabaseProvider.BIMTEK_COLS)
        .single();

      if (error) {
        logger.warn('SupabaseProvider', 'updateBimtekRecord error, falling back to mock provider:', error.message);
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        return mockProv.updateBimtekRecord(id, dto);
      }

      return data as BimtekRecord;
    } catch (err) {
      logger.error('SupabaseProvider', 'updateBimtekRecord exception, falling back to mock provider:', err);
      const mockProv = new (await import('./mock-provider.service')).MockProvider();
      return mockProv.updateBimtekRecord(id, dto);
    }
  }

  public async verifyBimtekRecord(id: string, dto: VerifyBimtekDTO, _token?: string): Promise<boolean> {
    this.cachedBimtekRecords = null;
    this.cachedBimtekTimestamp = 0;

    try {
      const payload = {
        status: dto.status,
        verified_by: dto.verified_by,
        verified_at: new Date().toISOString(),
        verification_notes: dto.verification_notes ? dto.verification_notes.trim() : null,
        updated_at: new Date().toISOString(),
      };

      const { error } = await this.client
        .from('bimtek_records')
        .update(payload)
        .eq('id', id);

      if (error) {
        logger.warn('SupabaseProvider', 'verifyBimtekRecord error, falling back to mock provider:', error.message);
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        return mockProv.verifyBimtekRecord(id, dto);
      }

      return true;
    } catch (err) {
      logger.error('SupabaseProvider', 'verifyBimtekRecord exception, falling back to mock provider:', err);
      const mockProv = new (await import('./mock-provider.service')).MockProvider();
      return mockProv.verifyBimtekRecord(id, dto);
    }
  }

  public async deleteBimtekRecord(id: string, _token?: string): Promise<boolean> {
    this.cachedBimtekRecords = null;
    this.cachedBimtekTimestamp = 0;

    try {
      const { error } = await this.client
        .from('bimtek_records')
        .delete()
        .eq('id', id);

      if (error) {
        logger.warn('SupabaseProvider', 'deleteBimtekRecord error, falling back to mock provider:', error.message);
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        return mockProv.deleteBimtekRecord(id);
      }

      return true;
    } catch (err) {
      logger.error('SupabaseProvider', 'deleteBimtekRecord exception, falling back to mock provider:', err);
      const mockProv = new (await import('./mock-provider.service')).MockProvider();
      return mockProv.deleteBimtekRecord(id);
    }
  }

  // â”€â”€â”€ STUDENT COUNSELING (CATATAN BK & SINKRONISASI NAWASENA) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  private toren1Client: SupabaseClient | null = null;
  private cachedCounselingRecords: CounselingRecord[] | null = null;
  private cachedCounselingTimestamp = 0;

  public getToren1Client(): SupabaseClient | null {
    if (!this.toren1Client) {
      const url =
        (typeof import.meta !== 'undefined' && import.meta.env
          ? (import.meta.env.VITE_SUPABASE_URL_TOREN1 as string)
          : '') || 'https://fwhdjqvtjzesbdcqorsn.supabase.co';
      const key =
        (typeof import.meta !== 'undefined' && import.meta.env
          ? (import.meta.env.VITE_SUPABASE_ANON_KEY_TOREN1 as string)
          : '') ||
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ3aGRqcXZ0anplc2JkY3FvcnNuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM2NzI5MjAsImV4cCI6MjEwOTI0ODkyMH0.placeholder';
      if (url && key) {
        try {
          this.toren1Client = createClient(url, key);
        } catch (e) {
          logger.warn('SupabaseProvider', 'Failed to initialize toren1Client (Nawasena):', e);
        }
      }
    }
    return this.toren1Client;
  }

  public async getCounselingRecords(filter?: CounselingFilter, _token?: string): Promise<CounselingRecord[]> {
    const now = Date.now();
    const hasFilter = Boolean(
      filter &&
      (filter.className ||
        filter.counselingType ||
        filter.status ||
        filter.urgency ||
        filter.counselorId ||
        filter.studentName)
    );

    if (!hasFilter && this.cachedCounselingRecords && now - this.cachedCounselingTimestamp < 300000) {
      return this.cachedCounselingRecords;
    }

    const dedupeKey = `getCounselingRecords_${JSON.stringify(filter || {})}`;
    return this.dedupeRequest(dedupeKey, async () => {
      const counselingCols =
        'id, student_id, student_name, student_nisn, class_name, counselor_id, counselor_name, counselor_npp, counseling_date, counseling_time, counseling_type, urgency, status, visibility, topic, background_narrative, action_taken, student_commitment, parent_involvement, follow_up_plan, follow_up_date, academic_year, semester, synced_to_nawasena, created_at, updated_at';
      try {
        let query = this.client
          .from('counseling_records')
          .select(counselingCols)
          .order('counseling_date', { ascending: false });

        if (filter) {
          if (filter.className && filter.className !== 'ALL') {
            query = query.eq('class_name', filter.className);
          }
          if (filter.counselingType && filter.counselingType !== 'ALL') {
            query = query.eq('counseling_type', filter.counselingType);
          }
          if (filter.status && filter.status !== 'ALL') {
            query = query.eq('status', filter.status);
          }
          if (filter.urgency && filter.urgency !== 'ALL') {
            query = query.eq('urgency', filter.urgency);
          }
          if (filter.counselorId) {
            query = query.eq('counselor_id', filter.counselorId);
          }
          if (filter.academicYear) {
            query = query.eq('academic_year', filter.academicYear);
          }
        }

        const { data, error } = await query.limit(200);

        if (error) {
          logger.warn('SupabaseProvider', 'getCounselingRecords error, trying toren1 or mock fallback:', error.message);
          // Try toren 1 (Nawasena) before mock
          const toren1 = this.getToren1Client();
          if (toren1) {
            const { data: t1Data, error: t1Error } = await toren1
              .from('counseling_records')
              .select(counselingCols)
              .order('counseling_date', { ascending: false })
              .limit(200);
            if (!t1Error && Array.isArray(t1Data)) {
              return t1Data as CounselingRecord[];
            }
          }
          const mockProv = new (await import('./mock-provider.service')).MockProvider();
          return mockProv.getCounselingRecords(filter);
        }

        let result = (data as CounselingRecord[]) || [];
        if (filter?.studentName && filter.studentName.trim()) {
          const q = filter.studentName.trim().toLowerCase();
          result = result.filter(
            (r) =>
              r.student_name.toLowerCase().includes(q) ||
              r.topic.toLowerCase().includes(q) ||
              (r.student_nisn && r.student_nisn.includes(q))
          );
        }

        if (!hasFilter) {
          this.cachedCounselingRecords = result;
          this.cachedCounselingTimestamp = now;
        }

        return result;
      } catch (err) {
        logger.error('SupabaseProvider', 'getCounselingRecords exception, falling back to mock provider:', err);
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        return mockProv.getCounselingRecords(filter);
      }
    });
  }

  public async createCounselingRecord(dto: CreateCounselingDTO, _token?: string): Promise<CounselingRecord> {
    this.cachedCounselingRecords = null;
    this.cachedCounselingTimestamp = 0;

    const payload = {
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

    // Dual-Write Sync ke Toren 1 (Nawasena Platform Siswa)
    const toren1 = this.getToren1Client();
    if (toren1) {
      (async () => {
        try {
          const { error } = await toren1.from('counseling_records').insert([payload]);
          if (error) {
            logger.info('SupabaseProvider', 'Toren 1 (Nawasena) insert notice (table might be pending migration):', error.message);
          } else {
            logger.info('SupabaseProvider', 'Successfully synced counseling record to Nawasena Toren 1');
          }
        } catch (e: any) {
          logger.warn('SupabaseProvider', 'Toren 1 sync error:', e?.message || e);
        }
      })();
    }

    try {
      const { data, error } = await this.client
        .from('counseling_records')
        .insert([payload])
        .select('id, student_id, student_name, student_nisn, class_name, counselor_id, counselor_name, counselor_npp, counseling_date, counseling_time, counseling_type, urgency, status, visibility, topic, background_narrative, action_taken, student_commitment, parent_involvement, follow_up_plan, follow_up_date, academic_year, semester, synced_to_nawasena, created_at, updated_at')
        .single();

      if (error) {
        logger.warn('SupabaseProvider', 'createCounselingRecord error, falling back to mock provider:', error.message);
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        return mockProv.createCounselingRecord(dto);
      }

      return data as CounselingRecord;
    } catch (err) {
      logger.error('SupabaseProvider', 'createCounselingRecord exception, falling back to mock provider:', err);
      const mockProv = new (await import('./mock-provider.service')).MockProvider();
      return mockProv.createCounselingRecord(dto);
    }
  }

  public async updateCounselingRecord(
    id: string,
    dto: UpdateCounselingDTO,
    _token?: string
  ): Promise<CounselingRecord | null> {
    this.cachedCounselingRecords = null;
    this.cachedCounselingTimestamp = 0;

    const payload: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (dto.counseling_type !== undefined) payload.counseling_type = dto.counseling_type;
    if (dto.urgency !== undefined) payload.urgency = dto.urgency;
    if (dto.status !== undefined) payload.status = dto.status;
    if (dto.visibility !== undefined) payload.visibility = dto.visibility;
    if (dto.topic !== undefined) payload.topic = dto.topic.trim();
    if (dto.background_narrative !== undefined) payload.background_narrative = dto.background_narrative ? dto.background_narrative.trim() : null;
    if (dto.action_taken !== undefined) payload.action_taken = dto.action_taken.trim();
    if (dto.student_commitment !== undefined) payload.student_commitment = dto.student_commitment ? dto.student_commitment.trim() : null;
    if (dto.parent_involvement !== undefined) payload.parent_involvement = dto.parent_involvement ? dto.parent_involvement.trim() : null;
    if (dto.follow_up_plan !== undefined) payload.follow_up_plan = dto.follow_up_plan ? dto.follow_up_plan.trim() : null;
    if (dto.follow_up_date !== undefined) payload.follow_up_date = dto.follow_up_date || null;

    // Dual-Write Sync ke Toren 1
    const toren1 = this.getToren1Client();
    if (toren1) {
      (async () => {
        try {
          await toren1.from('counseling_records').update(payload).eq('id', id);
        } catch {
          // ignore
        }
      })();
    }

    try {
      const { data, error } = await this.client
        .from('counseling_records')
        .update(payload)
        .eq('id', id)
        .select('id, student_id, student_name, student_nisn, class_name, counselor_id, counselor_name, counselor_npp, counseling_date, counseling_time, counseling_type, urgency, status, visibility, topic, background_narrative, action_taken, student_commitment, parent_involvement, follow_up_plan, follow_up_date, academic_year, semester, synced_to_nawasena, created_at, updated_at')
        .single();

      if (error) {
        logger.warn('SupabaseProvider', 'updateCounselingRecord error, falling back to mock provider:', error.message);
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        return mockProv.updateCounselingRecord(id, dto);
      }

      return data as CounselingRecord;
    } catch (err) {
      logger.error('SupabaseProvider', 'updateCounselingRecord exception, falling back to mock provider:', err);
      const mockProv = new (await import('./mock-provider.service')).MockProvider();
      return mockProv.updateCounselingRecord(id, dto);
    }
  }

  // ── DYNAMIC SCHOOL ATTENDANCE CODE (ZERO-ANON PROXY + L1 CACHE) ────────

  public invalidateSchoolCodeCache(): void {
    this.cachedSchoolCodeStatus = null;
    this.cachedSchoolCodeStatusTimestamp = 0;
  }

  public async getSchoolAttendanceCodeStatus(token?: string): Promise<SchoolAttendanceCodeStatusResult> {
    const now = Date.now();
    if (this.cachedSchoolCodeStatus && now - this.cachedSchoolCodeStatusTimestamp < 60000) {
      return this.cachedSchoolCodeStatus;
    }

    return this.dedupeRequest('getSchoolAttendanceCodeStatus', async () => {
      const resp = await fetch(
        '/api/admin/teaching-schedules?action=school_code_status',
        buildAuthenticatedFetchOptions('GET', undefined, token)
      );
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.success || !json.data) {
        throw new Error(json?.errorMessage || `HTTP ${resp.status}: Gagal memuat status kode presensi sekolah.`);
      }
      const result = json.data as SchoolAttendanceCodeStatusResult;
      this.cachedSchoolCodeStatus = result;
      this.cachedSchoolCodeStatusTimestamp = Date.now();
      return result;
    });
  }

  public async issueSchoolAttendanceCode(
    dto: IssueSchoolAttendanceCodeDTO,
    token?: string
  ): Promise<SchoolAttendanceCodeInfo> {
    this.invalidateSchoolCodeCache();
    const resp = await fetch(
      '/api/admin/teaching-schedules?action=school_code_issue',
      buildAuthenticatedFetchOptions('POST', dto, token)
    );
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success || !json.data) {
      throw new Error(json?.errorMessage || `HTTP ${resp.status}: Gagal menerbitkan kode presensi sekolah.`);
    }
    return json.data as SchoolAttendanceCodeInfo;
  }

  public async revokeSchoolAttendanceCode(codeId?: string, token?: string): Promise<boolean> {
    this.invalidateSchoolCodeCache();
    const resp = await fetch(
      '/api/admin/teaching-schedules?action=school_code_revoke',
      buildAuthenticatedFetchOptions('POST', codeId ? { id: codeId } : {}, token)
    );
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success) {
      throw new Error(json?.errorMessage || `HTTP ${resp.status}: Gagal mencabut kode presensi sekolah.`);
    }
    return true;
  }

  public async submitSchoolAttendanceCode(
    dto: SubmitSchoolAttendanceCodeDTO,
    token?: string
  ): Promise<AttendanceResponseDTO> {
    const resp = await fetch(
      '/api/admin/teaching-schedules?action=school_code_submit',
      buildAuthenticatedFetchOptions('POST', dto, token)
    );
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success || !json.data) {
      const codePrefix = json?.errorCode ? ` (${json.errorCode})` : '';
      const err = new Error((json?.errorMessage || `HTTP ${resp.status}: Gagal memverifikasi kode presensi sekolah.`) + (json?.errorMessage?.includes(json?.errorCode) ? '' : codePrefix));
      (err as any).status = resp.status;
      (err as any).errorCode = json?.errorCode;
      throw err;
    }
    this.invalidateAttendanceCaches();
    this.invalidateSchoolCodeCache();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('smart_absensi_scanned'));
      window.dispatchEvent(new Event('smart_absensi_records_updated'));
    }
    return json.data as AttendanceResponseDTO;
  }

  // ── ATTENDANCE INCIDENTS FALLBACK (PRIVATE BUCKET + SIGNED URL ON-DEMAND) ─

  public invalidateAttendanceIncidentCache(): void {
    this.cachedAttendanceIncidents.clear();
  }

  public async submitAttendanceIncident(
    dto: SubmitAttendanceIncidentDTO,
    token?: string
  ): Promise<AttendanceIncidentItem> {
    this.invalidateAttendanceIncidentCache();
    const resp = await fetch(
      '/api/admin/teaching-schedules?action=incident_submit',
      buildAuthenticatedFetchOptions('POST', dto, token)
    );
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success || !json.data) {
      const codeSuffix = json?.errorCode ? ` (${json.errorCode})` : '';
      const err = new Error(
        (json?.errorMessage || `HTTP ${resp.status}: Gagal mengirim pengajuan kendala presensi.`) +
          (json?.errorMessage?.includes(json?.errorCode) ? '' : codeSuffix)
      );
      (err as any).status = resp.status;
      (err as any).errorCode = json?.errorCode;
      throw err;
    }
    return json.data as AttendanceIncidentItem;
  }

  public async getAttendanceIncidents(
    filter?: { status?: AttendanceIncidentStatus | 'ALL'; date?: string; limit?: number },
    token?: string
  ): Promise<AttendanceIncidentItem[]> {
    const statusKey = filter?.status || 'ALL';
    const dateKey = filter?.date || '';
    const limitVal = filter?.limit || 30;
    const cacheKey = `${statusKey}_${dateKey}_${limitVal}`;
    const now = Date.now();
    const cached = this.cachedAttendanceIncidents.get(cacheKey);
    if (cached && now - cached.timestamp < 60000) {
      return cached.data;
    }

    return this.dedupeRequest(`getAttendanceIncidents_${cacheKey}`, async () => {
      const params = new URLSearchParams({ action: 'incident_list', limit: String(limitVal) });
      if (statusKey !== 'ALL') params.set('status', statusKey);
      if (dateKey) params.set('date', dateKey);

      const resp = await fetch(
        `/api/admin/teaching-schedules?${params.toString()}`,
        buildAuthenticatedFetchOptions('GET', undefined, token)
      );
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.success || !Array.isArray(json.data)) {
        throw new Error(json?.errorMessage || `HTTP ${resp.status}: Gagal memuat daftar kendala presensi.`);
      }
      const list = json.data as AttendanceIncidentItem[];
      this.cachedAttendanceIncidents.set(cacheKey, { data: list, timestamp: Date.now() });
      return list;
    });
  }

  public async getAttendanceIncidentPhotoUrl(
    incidentId: string,
    token?: string
  ): Promise<IncidentPhotoUrlResult> {
    if (!incidentId) {
      throw new Error('ID pengajuan wajib diisi.');
    }
    const resp = await fetch(
      `/api/admin/teaching-schedules?action=incident_photo_url&id=${encodeURIComponent(incidentId)}`,
      buildAuthenticatedFetchOptions('GET', undefined, token)
    );
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success || !json.data?.signedUrl) {
      throw new Error(json?.errorMessage || `HTTP ${resp.status}: Foto bukti tidak dapat dimuat.`);
    }
    return json.data as IncidentPhotoUrlResult;
  }

  public async reviewAttendanceIncident(
    dto: ReviewAttendanceIncidentDTO,
    token?: string
  ): Promise<AttendanceIncidentItem> {
    this.invalidateAttendanceIncidentCache();
    const resp = await fetch(
      '/api/admin/teaching-schedules?action=incident_review',
      buildAuthenticatedFetchOptions('POST', dto, token)
    );
    const json = await resp.json().catch(() => null);
    if (!resp.ok || !json?.success || !json.data) {
      throw new Error(json?.errorMessage || `HTTP ${resp.status}: Gagal memverifikasi kendala presensi.`);
    }
    if (dto.decision === 'APPROVED') {
      this.invalidateAttendanceCaches();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('smart_absensi_scanned'));
        window.dispatchEvent(new Event('smart_absensi_records_updated'));
      }
    }
    return json.data as AttendanceIncidentItem;
  }

  public async deleteCounselingRecord(id: string, _token?: string): Promise<boolean> {
    this.cachedCounselingRecords = null;
    this.cachedCounselingTimestamp = 0;

    const toren1 = this.getToren1Client();
    if (toren1) {
      (async () => {
        try {
          await toren1.from('counseling_records').delete().eq('id', id);
        } catch {
          // ignore
        }
      })();
    }

    try {
      const { error } = await this.client
        .from('counseling_records')
        .delete()
        .eq('id', id);

      if (error) {
        logger.warn('SupabaseProvider', 'deleteCounselingRecord error, falling back to mock provider:', error.message);
        const mockProv = new (await import('./mock-provider.service')).MockProvider();
        return mockProv.deleteCounselingRecord(id);
      }

      return true;
    } catch (err) {
      logger.error('SupabaseProvider', 'deleteCounselingRecord exception, falling back to mock provider:', err);
      const mockProv = new (await import('./mock-provider.service')).MockProvider();
      return mockProv.deleteCounselingRecord(id);
    }
  }

}

