import { ProviderFactory } from '../providers/provider-factory';
import type {
  AttendanceRecord,
  AttendanceAction,
  VerificationMethod,
  AttendanceSource,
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
import { useAuthStore } from '../store/useAuthStore';
import { logger } from '../utils/logger.utils';
import { indexedDBService } from '../services/indexed-db.service';
import { useSyncQueueStore } from '../store/useSyncQueueStore';
import { CONSTANTS } from '../config/constants';
import { TelegramService } from '../services/telegram.service';
import { WhatsAppNotificationService } from '../services/whatsapp-notification.service';
import {
  getTodayDateInJakarta,
  isAutoCheckInRecord,
  isHolidayRangeMatch,
  isOfficialHolidayEntry,
} from '../utils/time.utils';
import { getOrCreateDeviceUUID, isValidDeviceUUID } from '../utils/device.utils';

export interface ScanAttendanceDTO {
  token: string;
  qr_seed: string;
  user_lat: number;
  user_lng: number;
  device_uuid: string;
  user_id?: string;
  timestamp?: string;
  /** Distance in meters from school geofence center */
  distance_meters?: number;
  /** GPS accuracy in meters at time of scan – used for audit logging */
  gps_accuracy?: number;
  verification_method?: VerificationMethod;
  attendance_source?: AttendanceSource;
  /** Optional silent auto-capture front camera photo for Telegram audit */
  photoBlob?: Blob | null;
  /** Optional silent photo promise that resolves asynchronously in the background */
  photoPromise?: Promise<Blob | null>;
  /** Optional intended attendance action to assist logging in case of failure */
  attempt_action?: 'CHECK_IN' | 'CHECK_OUT';
  /** Optional bypass flag for automated test suites or admin override */
  bypass_time_window?: boolean;
}

export interface AttendanceResponseDTO {
  attendance_id: string;
  status: string;
  timestamp: string;
  distance_meters: number;
  geofence_verified: boolean;
  attendance_action?: AttendanceAction;
  is_offline?: boolean;
}

export interface CorrectAttendanceDTO {
  token: string;
  target_user_id: string;
  date: string;
  status: string;
  check_in_time: string;
  check_out_time?: string;
  reason: string;
  notes?: string;
}

export interface ResetAttendanceDTO {
  token: string;
  target_user_id: string;
  date: string;
  admin_password?: string;
  reason: string;
}

export function isNetworkOrTimeoutError(err: unknown): boolean {
  if (!err) return false;
  const msg = typeof err === 'object' && err !== null && 'message' in err
    ? String((err as { message: string }).message)
    : String(err);

  const lower = msg.toLowerCase();
  const isExplicitNetworkMessage =
    msg.includes('Failed to fetch') ||
    msg.includes('NetworkError') ||
    msg.includes('TypeError: Failed to fetch') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('koneksi internet') ||
    lower.includes('sinyal lemah') ||
    lower.includes('timeout') ||
    (lower.includes('network') && !lower.includes('social network'));

  if (isExplicitNetworkMessage) return true;

  if (typeof window !== 'undefined' && typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }

  return false;
}

export const MAX_TRANSIENT_SCAN_RETRIES = 2;

export function isPermanentAttendanceRejection(err: unknown): boolean {
  const errMsg =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message: string }).message)
      : String(err || '');
  return (
    errMsg.includes('Absensi Ditolak!') ||
    errMsg.includes('HOLIDAY_ATTENDANCE_BLOCKED') ||
    errMsg.includes('Akun guru tidak ditemukan') ||
    errMsg.includes('Sesi pengguna tidak valid') ||
    errMsg.includes('INVALID_SCHOOL_CODE') ||
    errMsg.includes('RATE_LIMITED') ||
    errMsg.includes('DEVICE_BINDING_ERROR')
  );
}

/**
 * Bounded idempotent retry helper for transient network/cold-start hiccups.
 * Never retries permanent business/holiday/RBAC rejections, and caps at max 2 retries
 * to avoid flooding Supabase Log Ingestion.
 */
export async function executeBoundedAttendanceRequest<T>(
  operation: () => Promise<T>,
  options?: {
    maxRetries?: number;
    retryDelaysMs?: number[];
    timeoutMs?: number;
  }
): Promise<T> {
  const maxRetries = Math.min(MAX_TRANSIENT_SCAN_RETRIES, Math.max(0, options?.maxRetries ?? MAX_TRANSIENT_SCAN_RETRIES));
  const retryDelaysMs = options?.retryDelaysMs ?? [450, 900];
  const timeoutMs = options?.timeoutMs ?? 8000;

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(
          () => reject(new Error('Koneksi internet lambat / sinyal lemah (Timeout 8s).')),
          timeoutMs
        );
      });
      const result = await Promise.race([operation(), timeoutPromise]);
      if (timeoutHandle) clearTimeout(timeoutHandle);
      return result;
    } catch (err) {
      if (timeoutHandle) clearTimeout(timeoutHandle);
      lastError = err;

      if (isPermanentAttendanceRejection(err) || !isNetworkOrTimeoutError(err) || attempt >= maxRetries) {
        throw err;
      }

      const delay = retryDelaysMs[attempt] ?? 450;
      if (delay > 0) {
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }

  throw lastError;
}

export class AttendanceRepository {
  public static async scanAttendance(dto: ScanAttendanceDTO): Promise<AttendanceResponseDTO> {
    logger.info('AttendanceRepository', 'Executing scanAttendance via active provider', {
      lat: dto.user_lat,
      lng: dto.user_lng,
      qr_seed: dto.qr_seed,
    });

    const resolveIsCheckoutAttempt = (): boolean => {
      if (dto.attempt_action === 'CHECK_OUT' || dto.verification_method?.includes('PULANG') || dto.qr_seed?.includes('CHECK_OUT')) {
        return true;
      }
      try {
        const raw = localStorage.getItem('smart_absensi_today_record') || localStorage.getItem('smart_absensi_my_today_record');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.check_in_time && !parsed?.check_out_time) return true;
        }
      } catch {
        // ignore storage errors
      }
      return false;
    };

    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
    const effectiveDistance = dto.distance_meters !== undefined ? dto.distance_meters : 10;

    if (isOffline) {
      logger.info('AttendanceRepository', 'Device is offline. Enqueuing attendance to IndexedDB...');
      const userId = useAuthStore.getState().user?.id || 'usr_offline';
      const todayWibStr = getTodayDateInJakarta(dto.timestamp);
      const isCheckoutOffline = resolveIsCheckoutAttempt();

      // Offline Holiday Guard on CHECK_IN (allows CHECK_OUT if genuine check-in already cached locally)
      if (!isCheckoutOffline) {
        let hasCachedGenuineCheckIn = false;
        try {
          const rawToday =
            localStorage.getItem(`smart_absensi_today_attendance_${userId}_${todayWibStr}`) ||
            localStorage.getItem('smart_absensi_today_record') ||
            localStorage.getItem('smart_absensi_my_today_record');
          if (rawToday) {
            const parsedToday = JSON.parse(rawToday);
            hasCachedGenuineCheckIn = Boolean(parsedToday?.check_in_time && !isAutoCheckInRecord(parsedToday));
          }
        } catch {}

        if (!hasCachedGenuineCheckIn) {
          try {
            const cachedHolidaysRaw = localStorage.getItem('smart_absensi_holidays');
            const cachedHolidays = cachedHolidaysRaw ? JSON.parse(cachedHolidaysRaw) : [];
            if (Array.isArray(cachedHolidays)) {
              const matching = cachedHolidays.filter(
                (h) => isOfficialHolidayEntry(h) && isHolidayRangeMatch(h, todayWibStr)
              );
              const hasOpenOverride = matching.some((h) => h.allow_attendance === true);
              if (!hasOpenOverride && matching.length > 0) {
                throw new Error(
                  `Absensi Ditolak! Hari ini adalah Hari Libur: ${matching[0].name}. Presensi diliburkan. (Kode: HOLIDAY_ATTENDANCE_BLOCKED)`
                );
              }
            }
          } catch (holErr: any) {
            if (holErr?.message?.includes('HOLIDAY_ATTENDANCE_BLOCKED')) {
              throw holErr;
            }
          }
        }
      }

      const recordId = 'att_offline_' + Date.now();
      const effAction: AttendanceAction = isCheckoutOffline ? 'CHECK_OUT' : 'CHECK_IN';
      const effStatus = isCheckoutOffline ? 'PULANG (MODE OFFLINE)' : 'HADIR (MODE OFFLINE)';
      
      await indexedDBService.enqueue({
        id: recordId,
        user_id: userId,
        qr_seed: dto.qr_seed,
        user_lat: dto.user_lat,
        user_lng: dto.user_lng,
        distance_meters: effectiveDistance,
        gps_accuracy: dto.gps_accuracy,
        timestamp: new Date().toISOString(),
        sync_status: 'PENDING',
        retry_count: 0,
        device_uuid: isValidDeviceUUID(dto.device_uuid) ? dto.device_uuid.trim() : getOrCreateDeviceUUID(),
        attempt_action: effAction,
        verification_method: dto.verification_method,
        attendance_source: dto.attendance_source,
      });

      // Refresh queue count in Zustand store
      const pendingItems = await indexedDBService.getPendingQueue();
      useSyncQueueStore.getState().setPendingItems(pendingItems);

      const currentUser = useAuthStore.getState().user;
      const offlineTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';

      TelegramService.sendAttendanceNotification({
        teacherName: currentUser?.full_name || dto.user_id || 'Guru',
        nip: currentUser?.nip || undefined,
        role: currentUser?.role || 'GURU',
        type: effAction,
        timeStr: offlineTime,
        dateStr: getTodayDateInJakarta(),
        method: dto.verification_method || 'QR_CODE',
        distanceMeters: effectiveDistance,
        status: effStatus,
        isOffline: true,
      }).catch((e) => console.warn('Telegram offline attendance log error:', e));

      // WhatsApp Group Notification: Strictly text-only per user privacy policy
      WhatsAppNotificationService.sendAttendanceNotification({
        teacherName: currentUser?.full_name || dto.user_id || 'Guru',
        nip: currentUser?.nip || undefined,
        role: currentUser?.role || 'GURU',
        type: effAction,
        timeStr: offlineTime,
        dateStr: getTodayDateInJakarta(),
        method: dto.verification_method || 'QR_CODE',
        distanceMeters: effectiveDistance,
        status: effStatus,
        isOffline: true,
      }).catch((e) => console.warn('WhatsApp offline attendance notification error:', e));

      return {
        attendance_id: recordId,
        status: effStatus,
        timestamp: offlineTime,
        distance_meters: effectiveDistance,
        geofence_verified: true,
        attendance_action: effAction,
        is_offline: true,
      };
    }

    try {
      // Bounded idempotent online retry (max 2 retries) for cellular cold-starts/DNS blips;
      // permanent business/holiday errors are rethrown immediately without retry.
      const result = await executeBoundedAttendanceRequest(
        () => ProviderFactory.getProvider().scanAttendance(dto)
      );

      logger.info('AttendanceRepository', 'scanAttendance success:', result);

      const attendanceAction = result.attendance_action || 'CHECK_IN';
      if (typeof window !== 'undefined' && attendanceAction === 'CHECK_IN') {
        window.dispatchEvent(
          new CustomEvent('smart_absensi_checkin_completed', {
            detail: {
              userId: dto.user_id,
              action: attendanceAction,
            },
          })
        );
      }

      // Dispatch Telegram attendance notification
      const currentUser = useAuthStore.getState().user;
      TelegramService.sendAttendanceNotification({
        teacherName: currentUser?.full_name || dto.user_id || 'Guru',
        nip: currentUser?.nip || undefined,
        role: currentUser?.role || 'GURU',
        type: result.attendance_action || 'CHECK_IN',
        timeStr: result.timestamp,
        dateStr: getTodayDateInJakarta(),
        method: dto.verification_method || 'QR_CODE',
        distanceMeters: result.distance_meters,
        status: result.status,
        isOffline: result.is_offline,
      }).catch((e) => console.warn('Telegram attendance log error:', e));

      // Dispatch WhatsApp Group notification: Strictly text-only per user privacy policy
      WhatsAppNotificationService.sendAttendanceNotification({
        teacherName: currentUser?.full_name || dto.user_id || 'Guru',
        nip: currentUser?.nip || undefined,
        role: currentUser?.role || 'GURU',
        type: result.attendance_action || 'CHECK_IN',
        timeStr: result.timestamp,
        dateStr: getTodayDateInJakarta(),
        method: dto.verification_method || 'QR_CODE',
        distanceMeters: result.distance_meters,
        status: result.status,
        isOffline: result.is_offline,
      }).catch((e) => console.warn('WhatsApp attendance notification error:', e));

      return result;
    } catch (err: unknown) {
      const isCheckoutAttempt = resolveIsCheckoutAttempt();

      const errMsg = err && typeof err === 'object' && 'message' in err
        ? String((err as { message: string }).message)
        : String(err);

      const isBusinessValidationError = isPermanentAttendanceRejection(err);

      const isDatabaseStorageFailure =
        errMsg.includes('Gagal menyimpan data absensi') ||
        errMsg.includes('Gagal mencatat absensi') ||
        errMsg.includes('ON CONFLICT') ||
        errMsg.includes('constraint') ||
        errMsg.includes('42P10') ||
        errMsg.includes('Internal Server Error') ||
        errMsg.includes('500') ||
        errMsg.includes('502') ||
        errMsg.includes('503') ||
        errMsg.includes('504');

      const shouldFallbackOffline = isNetworkOrTimeoutError(err) || (!isBusinessValidationError && isDatabaseStorageFailure);

      if (!shouldFallbackOffline) {
        logger.warn('AttendanceRepository', 'scanAttendance rejected by backend/validation, rethrowing error to UI:', err);
        
        // Dispatch failure alert to Telegram so issues are immediately logged and monitored
        const currentUser = useAuthStore.getState().user;

        TelegramService.sendAttendanceFailureNotification({
          teacherName: currentUser?.full_name || dto.user_id || 'Guru',
          nip: currentUser?.nip || undefined,
          role: currentUser?.role || 'GURU',
          attemptType: isCheckoutAttempt ? 'CHECK_OUT' : 'CHECK_IN',
          method: dto.verification_method || 'QR_CODE',
          distanceMeters: effectiveDistance,
          errorMessage: errMsg,
        }).catch((teleErr) => console.warn('Failed to send telegram failure alert:', teleErr));

        throw err;
      }

      logger.warn('AttendanceRepository', 'scanAttendance encountered network/database storage error, switching to offline IndexedDB fallback:', err);
      
      // If network fetch fails or times out, fallback to IndexedDB Queue
      const userId = useAuthStore.getState().user?.id || 'usr_offline';
      const recordId = 'att_offline_' + Date.now();
      const currentUser = useAuthStore.getState().user;
      const offlineTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';
      const effAction = isCheckoutAttempt ? 'CHECK_OUT' : 'CHECK_IN';
      const effStatus = isCheckoutAttempt ? 'PULANG (MODE OFFLINE)' : 'HADIR (MODE OFFLINE)';

      try {
        await indexedDBService.enqueue({
          id: recordId,
          user_id: userId,
          qr_seed: dto.qr_seed,
          user_lat: dto.user_lat,
          user_lng: dto.user_lng,
          distance_meters: effectiveDistance,
          gps_accuracy: dto.gps_accuracy,
          timestamp: new Date().toISOString(),
          sync_status: 'PENDING',
          retry_count: 0,
          device_uuid: isValidDeviceUUID(dto.device_uuid) ? dto.device_uuid.trim() : getOrCreateDeviceUUID(),
          attempt_action: effAction,
          verification_method: dto.verification_method,
          attendance_source: dto.attendance_source,
        });

        const pendingItems = await indexedDBService.getPendingQueue();
        useSyncQueueStore.getState().setPendingItems(pendingItems);

        // Always log offline attendance to Telegram so admin/kepsek are aware
        TelegramService.sendAttendanceNotification({
          teacherName: currentUser?.full_name || dto.user_id || 'Guru',
          nip: currentUser?.nip || undefined,
          role: currentUser?.role || 'GURU',
          type: effAction,
          timeStr: offlineTime,
          dateStr: getTodayDateInJakarta(),
          method: dto.verification_method || 'QR_CODE',
          distanceMeters: effectiveDistance,
          status: effStatus,
          isOffline: true,
        }).catch((e) => console.warn('Telegram offline attendance log error:', e));

        // WhatsApp Group Notification: Strictly text-only per user privacy policy
        WhatsAppNotificationService.sendAttendanceNotification({
          teacherName: currentUser?.full_name || dto.user_id || 'Guru',
          nip: currentUser?.nip || undefined,
          role: currentUser?.role || 'GURU',
          type: effAction,
          timeStr: offlineTime,
          dateStr: getTodayDateInJakarta(),
          method: dto.verification_method || 'QR_CODE',
          distanceMeters: effectiveDistance,
          status: effStatus,
          isOffline: true,
        }).catch((e) => console.warn('WhatsApp offline attendance notification error:', e));

        return {
          attendance_id: recordId,
          status: effStatus,
          timestamp: offlineTime,
          distance_meters: effectiveDistance,
          geofence_verified: true,
          attendance_action: effAction,
          is_offline: true,
        };
      } catch {
        throw err;
      }
    }
  }

  public static async getSchoolAttendanceCodeStatus(token?: string): Promise<SchoolAttendanceCodeStatusResult> {
    const provider = ProviderFactory.getProvider();
    if (provider.getSchoolAttendanceCodeStatus) {
      return provider.getSchoolAttendanceCodeStatus(token);
    }
    return {
      hasActiveCode: false,
      activeCode: null,
      serverDateWib: getTodayDateInJakarta(),
    };
  }

  public static async issueSchoolAttendanceCode(
    dto: IssueSchoolAttendanceCodeDTO,
    token?: string
  ): Promise<SchoolAttendanceCodeInfo> {
    const provider = ProviderFactory.getProvider();
    if (!provider.issueSchoolAttendanceCode) {
      throw new Error('Provider aktif belum mendukung penerbitan kode presensi sekolah.');
    }
    return provider.issueSchoolAttendanceCode(dto, token);
  }

  public static async revokeSchoolAttendanceCode(codeId?: string, token?: string): Promise<boolean> {
    const provider = ProviderFactory.getProvider();
    if (!provider.revokeSchoolAttendanceCode) {
      throw new Error('Provider aktif belum mendukung pencabutan kode presensi sekolah.');
    }
    return provider.revokeSchoolAttendanceCode(codeId, token);
  }

  public static async submitSchoolAttendanceCode(
    dto: SubmitSchoolAttendanceCodeDTO,
    token?: string
  ): Promise<AttendanceResponseDTO> {
    const provider = ProviderFactory.getProvider();
    if (!provider.submitSchoolAttendanceCode) {
      throw new Error('Provider aktif belum mendukung verifikasi kode presensi sekolah.');
    }
    const res = await executeBoundedAttendanceRequest(
      () => provider.submitSchoolAttendanceCode!(dto, token),
      { maxRetries: 1, retryDelaysMs: [400], timeoutMs: 10000 }
    );
    const currentUser = useAuthStore.getState().user;
    if (res && res.attendance_action !== 'ALREADY_COMPLETED') {
      TelegramService.sendAttendanceNotification({
        teacherName: currentUser?.full_name || dto.user_id || 'Guru',
        nip: currentUser?.nip || undefined,
        role: currentUser?.role || 'GURU',
        type: res.attendance_action || 'CHECK_IN',
        timeStr: res.timestamp,
        dateStr: getTodayDateInJakarta(),
        method: 'SCHOOL_CODE',
        distanceMeters: res.distance_meters ?? 0,
        status: res.status,
      }).catch(() => {});
    }
    return res;
  }

  public static async submitAttendanceIncident(
    dto: SubmitAttendanceIncidentDTO,
    token?: string
  ): Promise<AttendanceIncidentItem> {
    const provider = ProviderFactory.getProvider();
    if (!provider.submitAttendanceIncident) {
      throw new Error('Provider aktif belum mendukung pengajuan kendala presensi.');
    }
    const result = await provider.submitAttendanceIncident(dto, token);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('smart_absensi_incidents_updated'));
    }
    return result;
  }

  public static async getAttendanceIncidents(
    filter?: { status?: AttendanceIncidentStatus | 'ALL'; date?: string; limit?: number },
    token?: string
  ): Promise<AttendanceIncidentItem[]> {
    const provider = ProviderFactory.getProvider();
    if (!provider.getAttendanceIncidents) {
      return [];
    }
    return provider.getAttendanceIncidents(filter, token);
  }

  public static async getAttendanceIncidentPhotoUrl(
    incidentId: string,
    token?: string
  ): Promise<IncidentPhotoUrlResult> {
    const provider = ProviderFactory.getProvider();
    if (!provider.getAttendanceIncidentPhotoUrl) {
      throw new Error('Provider aktif belum mendukung pembacaan foto kendala presensi.');
    }
    return provider.getAttendanceIncidentPhotoUrl(incidentId, token);
  }

  public static async reviewAttendanceIncident(
    dto: ReviewAttendanceIncidentDTO,
    token?: string
  ): Promise<AttendanceIncidentItem> {
    const provider = ProviderFactory.getProvider();
    if (!provider.reviewAttendanceIncident) {
      throw new Error('Provider aktif belum mendukung verifikasi kendala presensi.');
    }
    const updated = await provider.reviewAttendanceIncident(dto, token);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('smart_absensi_incidents_updated'));
    }
    return updated;
  }

  public static async getTodayAttendance(userId: string, token: string): Promise<AttendanceRecord | null> {
    return ProviderFactory.getProvider().getTodayAttendance(userId, token);
  }

  public static async getMonthlyHistory(userId: string, month: number | string, year: number | string, token: string): Promise<AttendanceRecord[]> {
    return ProviderFactory.getProvider().getMonthlyAttendance(userId, String(month), String(year), token);
  }

  public static async correctAttendance(dto: CorrectAttendanceDTO): Promise<boolean> {
    const currentUser = useAuthStore.getState().user;
    if (!currentUser || (currentUser.role !== 'ADMIN' && currentUser.role !== 'OPERATOR')) {
      logger.warn('AttendanceRepository', 'Unauthorized correctAttendance attempt by role:', currentUser?.role);
      throw new Error('Akses Ditolak! Role GURU tidak diizinkan mengubah absensi secara langsung. Silakan gunakan menu Ajukan Koreksi Absen.');
    }

    // Auto-evaluate HADIR vs TERLAMBAT cutoff based on settings.work_checkin_end
    let finalStatus = dto.status;
    if (dto.status === 'HADIR' && dto.check_in_time) {
      let checkinEnd: string = CONSTANTS.DEFAULTS.WORK_CHECKIN_END;
      try {
        const sysSettings = await ProviderFactory.getProvider().getSettings();
        if (sysSettings?.work_checkin_end) {
          checkinEnd = sysSettings.work_checkin_end.slice(0, 5);
        }
      } catch (e) {
        logger.warn('AttendanceRepository', 'Failed to fetch settings for checkin cutoff:', e);
      }

      const cleanTime = dto.check_in_time.slice(0, 5);
      if (cleanTime > checkinEnd) {
        finalStatus = 'TERLAMBAT';
      }
    }

    const payload = {
      ...dto,
      status: finalStatus,
    };

    logger.info('AttendanceRepository', 'Executing correctAttendance via active provider', {
      target_user_id: payload.target_user_id,
      date: payload.date,
      status: payload.status,
    });
    try {
      const result = await ProviderFactory.getProvider().correctAttendance(payload);
      logger.info('AttendanceRepository', 'correctAttendance success');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('smart_absensi_scanned'));
        window.dispatchEvent(new Event('smart_absensi_records_updated'));
      }
      return result;
    } catch (err) {
      logger.error('AttendanceRepository', 'correctAttendance failed:', err);
      throw err;
    }
  }

  public static async resetAttendance(dto: ResetAttendanceDTO): Promise<boolean> {
    const currentUser = useAuthStore.getState().user;
    if (!currentUser || (currentUser.role !== 'ADMIN' && currentUser.role !== 'OPERATOR')) {
      logger.warn('AttendanceRepository', 'Unauthorized resetAttendance attempt by role:', currentUser?.role);
      throw new Error('Akses Ditolak! Hanya Administrator/Operator yang diizinkan melakukan reset absensi.');
    }

    if (!dto.admin_password || dto.admin_password.trim() === '') {
      throw new Error('Password Reset Admin wajib diisi untuk verifikasi keamanan!');
    }

    if (!dto.reason || dto.reason.trim().length < 5) {
      throw new Error('Alasan reset presensi wajib diisi minimal 5 karakter.');
    }

    logger.info('AttendanceRepository', 'Executing resetAttendance via active provider', {
      target_user_id: dto.target_user_id,
      date: dto.date,
    });

    try {
      const result = await ProviderFactory.getProvider().resetAttendance(
        dto.target_user_id,
        dto.date,
        dto.admin_password,
        dto.token
      );
      logger.info('AttendanceRepository', 'resetAttendance success');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('smart_absensi_scanned'));
        window.dispatchEvent(new Event('smart_absensi_records_updated'));
      }
      return result;
    } catch (err) {
      logger.error('AttendanceRepository', 'resetAttendance failed:', err);
      throw err;
    }
  }
}
