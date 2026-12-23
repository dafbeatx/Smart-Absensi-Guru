/**
 * SMART ABSENSI GURU - OFFLINE SYNC SERVICE (DEXIE.JS)
 * Automates Background Sync, Cache Management, and Network State Tracking for PWA
 */

import { dexieDB, type CachedTeacher, type CachedSchedule, type CachedStudent } from '../lib/dexie-db.lib';
import { indexedDBService } from './indexed-db.service';
import { ProviderFactory } from '../providers/provider-factory';
import { useAuthStore } from '../store/useAuthStore';
import { NotificationService } from './notification-permission.service';
import { getOrCreateDeviceUUID, isPermanentDeviceRejectionError, isValidDeviceUUID } from '../utils/device.utils';
import type { UserProfile, TeachingSlot, StudentItem } from '../types/database.types';

export interface OfflineSyncStats {
  isOnline: boolean;
  pendingCount: number;
  syncingCount: number;
  failedCount: number;
  totalCachedTeachers: number;
  totalCachedStudents: number;
  lastSyncAt: string | null;
}

type SyncStateListener = (stats: OfflineSyncStats) => void;

const MAX_TRANSIENT_RETRIES = 3;

export function isPermanentOfflineSyncError(errMsg: string): boolean {
  if (!errMsg) return false;
  if (isPermanentDeviceRejectionError(errMsg)) return true;
  const normalized = errMsg.toLowerCase();
  return (
    /\bhttp\s*4\d{2}\b/.test(normalized) ||
    normalized.includes('auth_') ||
    normalized.includes('unauthorized') ||
    normalized.includes('forbidden') ||
    normalized.includes('ditolak') ||
    normalized.includes('tidak diizinkan') ||
    normalized.includes('tidak valid') ||
    normalized.includes('invalid') ||
    normalized.includes('di luar jam') ||
    normalized.includes('hari libur') ||
    normalized.includes('holiday_attendance_blocked') ||
    normalized.includes('radius') ||
    normalized.includes('geofence')
  );
}

export function computeOfflineBackoffMs(retryCount: number): number {
  const step = Math.max(1, retryCount);
  return Math.min(300000, 30000 * Math.pow(2, step - 1));
}

export class OfflineSyncService {
  private static listeners: Set<SyncStateListener> = new Set();
  private static isSyncingInProgress = false;
  private static lastSyncAt: string | null = null;
  private static initialized = false;

  /**
   * Initialize network event listeners for automated background sync
   */
  public static init(): void {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    window.addEventListener('online', () => {
      this.notifyListeners();
      this.syncPendingAttendanceQueue();
    });

    window.addEventListener('offline', () => {
      this.notifyListeners();
    });

    // Initial check and auto-sync if already online
    const isCurrentlyOnline = typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : true;
    if (isCurrentlyOnline) {
      setTimeout(() => this.syncPendingAttendanceQueue(), 2000);
    }
  }

  /**
   * Subscribe to offline sync state updates
   */
  public static subscribe(listener: SyncStateListener): () => void {
    this.listeners.add(listener);
    this.getStats().then(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private static async notifyListeners(): Promise<void> {
    const stats = await this.getStats();
    for (const listener of this.listeners) {
      try {
        listener(stats);
      } catch (e) {
        console.warn('Error in sync listener:', e);
      }
    }
  }

  /**
   * Get current offline queue & cache statistics
   */
  public static async getStats(): Promise<OfflineSyncStats> {
    const isOnline = typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : true;
    let pendingCount = 0;
    let syncingCount = 0;
    let failedCount = 0;
    let totalCachedTeachers = 0;
    let totalCachedStudents = 0;

    try {
      if (typeof indexedDB !== 'undefined') {
        pendingCount = await dexieDB.offline_attendance_queue.where('sync_status').equals('PENDING').count();
        syncingCount = await dexieDB.offline_attendance_queue.where('sync_status').equals('SYNCING').count();
        failedCount = await dexieDB.offline_attendance_queue.where('sync_status').equals('FAILED').count();
        totalCachedTeachers = await dexieDB.cached_teachers.count();
        totalCachedStudents = await dexieDB.cached_students.count();
      }
    } catch {
      // Ignored in non-browser env
    }

    return {
      isOnline,
      pendingCount,
      syncingCount,
      failedCount,
      totalCachedTeachers,
      totalCachedStudents,
      lastSyncAt: this.lastSyncAt,
    };
  }

  // ── MASTER DATA CACHING (DEXIE) ──────────────────────────────────────────

  /**
   * Cache teachers data into Dexie for instant offline boot
   */
  public static async cacheTeachers(teachers: UserProfile[]): Promise<void> {
    try {
      if (typeof indexedDB === 'undefined' || !Array.isArray(teachers) || teachers.length === 0) return;
      const now = new Date().toISOString();
      const records: CachedTeacher[] = teachers.map((t) => ({
        id: t.id,
        nip: t.nip || null,
        full_name: t.full_name,
        phone_number: t.phone_number || '',
        role: t.role,
        position: t.position || 'Guru',
        avatar_url: t.avatar_url || null,
        is_active: t.is_active !== false,
        updated_at: now,
      }));
      await dexieDB.cached_teachers.bulkPut(records);
      this.notifyListeners();
    } catch (e) {
      console.warn('Gagal menyimpan cache guru ke Dexie:', e);
    }
  }

  /**
   * Get cached teachers from Dexie
   */
  public static async getCachedTeachers(): Promise<CachedTeacher[]> {
    try {
      if (typeof indexedDB === 'undefined') return [];
      return await dexieDB.cached_teachers.toArray();
    } catch {
      return [];
    }
  }

  /**
   * Cache teaching schedules into Dexie
   */
  public static async cacheSchedules(schedules: TeachingSlot[]): Promise<void> {
    try {
      if (typeof indexedDB === 'undefined' || !Array.isArray(schedules) || schedules.length === 0) return;
      const now = new Date().toISOString();
      const records: CachedSchedule[] = schedules.map((s) => ({
        id: s.id,
        teacher_user_id: s.teacher_user_id || s.user_id || '',
        day_of_week: typeof s.day_of_week === 'number' ? s.day_of_week : 1,
        day: s.day || '',
        start_time: s.start_time || '',
        end_time: s.end_time || '',
        time: s.time || `${s.start_time || ''} - ${s.end_time || ''}`,
        subject: s.subject || '',
        class_name: s.class_name || s.className || '',
        room: s.room || '',
        updated_at: now,
      }));
      await dexieDB.cached_schedules.bulkPut(records);
    } catch (e) {
      console.warn('Gagal menyimpan cache jadwal ke Dexie:', e);
    }
  }

  /**
   * Get cached schedules by teacher
   */
  public static async getCachedSchedules(teacherId?: string): Promise<CachedSchedule[]> {
    try {
      if (typeof indexedDB === 'undefined') return [];
      if (teacherId) {
        return await dexieDB.cached_schedules.where('teacher_user_id').equals(teacherId).toArray();
      }
      return await dexieDB.cached_schedules.toArray();
    } catch {
      return [];
    }
  }

  /**
   * Cache students directory into Dexie
   */
  public static async cacheStudents(students: StudentItem[]): Promise<void> {
    try {
      if (typeof indexedDB === 'undefined' || !Array.isArray(students) || students.length === 0) return;
      const now = new Date().toISOString();
      const records: CachedStudent[] = students.map((s) => ({
        id: s.id,
        nisn: s.nisn,
        rfid_uid: s.rfidUid || null,
        full_name: s.fullName || '',
        class_name: s.className || '',
        gender: s.gender || 'L',
        points: 100,
        updated_at: now,
      }));
      await dexieDB.cached_students.bulkPut(records);
      this.notifyListeners();
    } catch (e) {
      console.warn('Gagal menyimpan cache siswa ke Dexie:', e);
    }
  }

  /**
   * Get cached students from Dexie
   */
  public static async getCachedStudents(): Promise<CachedStudent[]> {
    try {
      if (typeof indexedDB === 'undefined') return [];
      return await dexieDB.cached_students.toArray();
    } catch {
      return [];
    }
  }

  // ── BACKGROUND SYNC ENGINE ───────────────────────────────────────────────

  /**
   * Execute background synchronization of all pending offline attendance records
   */
  public static async syncPendingAttendanceQueue(): Promise<{
    synced: number;
    failed: number;
  }> {
    if (this.isSyncingInProgress) {
      return { synced: 0, failed: 0 };
    }

    if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' && !navigator.onLine) {
      return { synced: 0, failed: 0 };
    }

    this.isSyncingInProgress = true;
    let syncedCount = 0;
    let failedCount = 0;

    try {
      const pendingQueue = await indexedDBService.getPendingQueue();
      if (pendingQueue.length === 0) {
        return { synced: 0, failed: 0 };
      }

      const provider = ProviderFactory.getProvider();
      const token = useAuthStore.getState().token || '';

      const nowMs = Date.now();
      for (const record of pendingQueue) {
        if (record.next_retry_at) {
          const nextAtMs = Date.parse(record.next_retry_at);
          if (!Number.isNaN(nextAtMs) && nextAtMs > nowMs) {
            continue;
          }
        }
        try {
          await indexedDBService.updateStatus(record.id, 'SYNCING');

          const res = await provider.scanAttendance({
            token,
            user_id: record.user_id,
            qr_seed: record.qr_seed,
            user_lat: record.user_lat,
            user_lng: record.user_lng,
            device_uuid: isValidDeviceUUID(record.device_uuid) ? record.device_uuid.trim() : getOrCreateDeviceUUID(),
            distance_meters: record.distance_meters,
            gps_accuracy: record.gps_accuracy,
            verification_method: record.verification_method || 'QR_GPS',
            attendance_source: 'OFFLINE_SYNC',
            attempt_action: record.attempt_action || 'CHECK_IN',
          });

          if (res && res.attendance_id) {
            await indexedDBService.remove(record.id);
            syncedCount++;
            if (res.attendance_action !== 'ALREADY_COMPLETED') {
              const activeUser = useAuthStore.getState().user;
              const isCheckout = res.attendance_action === 'CHECK_OUT' || record.attempt_action === 'CHECK_OUT';
              NotificationService.broadcastAttendanceActivity({
                action: isCheckout ? 'CHECK_OUT' : 'CHECK_IN',
                actorUserId: record.user_id,
                actorName: activeUser?.full_name || 'Guru',
                actorRole: activeUser?.role || 'GURU',
                timeStr: res.timestamp,
                statusLabel: res.status,
                verificationMethod: 'OFFLINE_SYNC',
                token: token || undefined,
              }).catch(() => {});
            }
          } else {
            const nextRetryCount = (record.retry_count || 0) + 1;
            const exhaustPermanent = nextRetryCount >= MAX_TRANSIENT_RETRIES;
            await dexieDB.offline_attendance_queue.update(record.id, {
              sync_status: exhaustPermanent ? 'FAILED' : 'PENDING',
              retry_count: nextRetryCount,
              next_retry_at: exhaustPermanent
                ? undefined
                : new Date(Date.now() + computeOfflineBackoffMs(nextRetryCount)).toISOString(),
              ...(exhaustPermanent
                ? { failure_reason: 'Respons server presensi tidak lengkap setelah 3 kali percobaan.' }
                : {}),
            });
            failedCount++;
          }
        } catch (itemError) {
          const errMsg = itemError instanceof Error ? itemError.message : String(itemError || '');
          const normalized = errMsg.toLowerCase();

          if (
            normalized.includes('already') ||
            normalized.includes('sudah tercatat') ||
            normalized.includes('sudah lengkap') ||
            normalized.includes('duplicate')
          ) {
            await indexedDBService.remove(record.id);
            syncedCount++;
            continue;
          }

          const isPermanentReject = isPermanentOfflineSyncError(errMsg);
          const nextRetryCount = (record.retry_count || 0) + 1;
          const shouldMarkFailed = isPermanentReject || nextRetryCount >= MAX_TRANSIENT_RETRIES;

          console.warn('Sync failed for item:', record.id, itemError);
          await dexieDB.offline_attendance_queue.update(record.id, {
            sync_status: shouldMarkFailed ? 'FAILED' : 'PENDING',
            retry_count: nextRetryCount,
            next_retry_at: shouldMarkFailed
              ? undefined
              : new Date(Date.now() + computeOfflineBackoffMs(nextRetryCount)).toISOString(),
            ...(shouldMarkFailed ? { failure_reason: errMsg || 'Batas percobaan sinkronisasi tercapai (3x).' } : {}),
          });
          failedCount++;
        }
      }

      if (syncedCount > 0) {
        this.lastSyncAt = new Date().toISOString();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('smart_absensi_records_updated'));
          window.dispatchEvent(new CustomEvent('smart_absensi_scanned'));
        }
      }
    } catch (err) {
      console.warn('Background sync error:', err);
    } finally {
      this.isSyncingInProgress = false;
      this.notifyListeners();
    }

    return { synced: syncedCount, failed: failedCount };
  }
}
