/**
 * Smart Absensi Guru - Browser Web Notification Permission & Push Service
 * Mengelola izin notifikasi browser & pengiriman notifikasi OS desktop/mobile real-time
 */

import { SoundService } from './audio.service';
import { SpeechService } from './speech.service';
import { pwaService } from './pwa.service';
import { ProviderFactory } from '../providers/provider-factory';
import { useAuthStore } from '../store/useAuthStore';
import { getTodayDateInJakarta } from '../utils/time.utils';
import { useSettingsStore } from '../store/useSettingsStore';
import { CONSTANTS } from '../config/constants';
import type { NotificationPreferences, SavePushSubscriptionResult } from '../types/database.types';
import { buildAuthenticatedFetchOptions } from '../utils/api-auth.utils';
import {
  sanitizeNotificationActionUrl,
  sanitizeNotificationText,
  matchesNotificationAudience,
} from '../utils/notification-sanitize.utils';

/**
 * Helper: Konversi URL-safe base64 string ke Uint8Array untuk VAPID applicationServerKey
 */
export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData =
    typeof window !== 'undefined'
      ? window.atob(base64)
      : Buffer.from(base64, 'base64').toString('binary');
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Helper: Konversi ArrayBuffer ke Base64URL string
 */
function arrayBufferToBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return '';
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  if (typeof window !== 'undefined' && typeof window.btoa === 'function') {
    return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  return Buffer.from(binary, 'binary').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export interface AttendanceNotificationPayload {
  id?: string;
  title: string;
  body: string;
  type: 'CHECK_IN' | 'CHECK_OUT' | 'LEAVE_REQUEST' | 'EVENT' | 'SYSTEM' | 'INFO' | 'PENGUMUMAN';
  teacherName?: string;
  time?: string;
  userId?: string;
  roleTarget?: 'ALL' | 'ADMIN' | 'GURU' | 'GURU_SMP' | 'GURU_SMA' | 'WALI_KELAS' | 'KEPSEK' | 'OPERATOR';
  actionType?: 'CORRECTION' | 'NAVIGATE_TAB' | 'INFO';
  actionDate?: string;
  actionTargetId?: string;
  actionUrl?: string;
  severity?: 'CRITICAL' | 'WARNING' | 'INFO';
  createdAt?: string;
  isRead?: boolean;
}

export type DetailedPermissionStatus =
  | 'unsupported'
  | 'default'
  | 'granted'
  | 'denied'
  | 'subscribed'
  | 'subscription_failed';

const memoryNotificationList: AttendanceNotificationPayload[] = [];
const memoryReadStore: Map<string, Set<string>> = new Map();
const memoryPendingReads: Map<string, string[]> = new Map();
const memoryRecentNativeAlerts: Map<string, number> = new Map();

export class NotificationPermissionService {
  private activeCheckoutTimer: ReturnType<typeof setTimeout> | null = null;
  private activeEarlyCheckoutTimer: ReturnType<typeof setTimeout> | null = null;
  private activeCheckinTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSwPushSyncedAt = 0;
  private lastPushSaveResult: SavePushSubscriptionResult | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        const userId = useAuthStore.getState().user?.id;
        if (userId) {
          this.syncPendingReads(userId).catch(() => {});
        }
      });
      window.addEventListener('smart_absensi_logout', (ev: Event) => {
        const detail = (ev as CustomEvent<{ token?: string; userId?: string }>)?.detail;
        this.clearMemoryCache();
        if (detail?.token || detail?.userId) {
          this.unregisterCurrentDevicePush(detail.token, detail.userId).catch(() => {});
        }
      });
      window.addEventListener('smart_absensi_prefs_updated', () => {
        const authState = useAuthStore.getState();
        if (authState.user?.id) {
          this.syncPreferencesFromCloud(authState.user.id, authState.token || undefined).catch(() => {});
        }
      });

      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
          const data = event?.data;
          if (!data || typeof data !== 'object') return;
          if (data.type === 'SAGA_PUSH_RECEIVED') {
            window.dispatchEvent(new CustomEvent('smart_absensi_notification_pushed', { detail: data.payload }));
            const nowMs = Date.now();
            if (nowMs - this.lastSwPushSyncedAt >= 15000) {
              this.lastSwPushSyncedAt = nowMs;
              window.dispatchEvent(
                new CustomEvent('smart_absensi_notifications_updated', {
                  detail: { ...(data.payload && typeof data.payload === 'object' ? data.payload : {}), deltaOnly: true },
                })
              );
            }
          } else if (data.type === 'SAGA_NOTIFICATION_CLICK') {
            const safeUrl = sanitizeNotificationActionUrl(data.url, '/?tab=BERANDA');
            window.dispatchEvent(
              new CustomEvent('smart_absensi_navigate_from_notification', {
                detail: {
                  url: safeUrl,
                  actionType: data.actionType || null,
                  actionDate: data.actionDate || null,
                  actionTargetId: data.actionTargetId || null,
                },
              })
            );
          }
        });
      }
    }
  }

  public async syncPreferencesFromCloud(userId?: string, token?: string): Promise<NotificationPreferences | null> {
    const authState = useAuthStore.getState();
    const effectiveUserId = userId || authState.user?.id;
    if (!effectiveUserId) return null;

    try {
      const provider = ProviderFactory.getProvider();
      const prefs = await provider.getNotificationPreferences(effectiveUserId, token || authState.token || undefined);
      if (prefs) {
        SoundService.syncFromPreferences(prefs);
        SpeechService.setUser(effectiveUserId);
        SpeechService.applyRemotePreferences(prefs);
      }
      return prefs;
    } catch {
      return null;
    }
  }

  /**
   * Bersihkan in-memory notification cache saat pengguna logout / pergantian profil
   */
  public clearMemoryCache(): void {
    memoryNotificationList.length = 0;
  }

  /**
   * Mengembalikan hasil penyimpanan push subscription terakhir
   */
  public getLastPushSaveResult(): SavePushSubscriptionResult | null {
    return this.lastPushSaveResult;
  }

  /**
   * Menetapkan hasil penyimpanan push subscription terakhir
   */
  public setLastPushSaveResult(result: SavePushSubscriptionResult | null): void {
    this.lastPushSaveResult = result;
  }

  /**
   * Cek apakah pendaftaran Web Push ke server sempat gagal untuk user ini
   */
  public hasPushCloudSyncIssue(userId?: string): boolean {
    if (typeof window === 'undefined') return false;
    const effectiveUserId = userId || useAuthStore.getState().user?.id || 'guest';
    try {
      return localStorage.getItem(`smart_absensi_push_cloud_sync_failed_${effectiveUserId}`) === 'true';
    } catch {
      return false;
    }
  }

  /**
   * Cek apakah notifikasi didukung dan telah diizinkan oleh browser
   */
  public isPermissionGranted(): boolean {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    return Notification.permission === 'granted';
  }

  /**
   * Dapatkan status izin notifikasi saat ini ('default' | 'granted' | 'denied')
   */
  public getPermissionStatus(): NotificationPermission {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'denied';
    return Notification.permission;
  }

  /**
   * Dapatkan status mendalam (unsupported, default, granted, denied, subscribed, subscription_failed)
   */
  public async getDetailedStatus(userId?: string): Promise<DetailedPermissionStatus> {
    if (
      typeof window === 'undefined' ||
      !('Notification' in window) ||
      !('serviceWorker' in navigator)
    ) {
      return 'unsupported';
    }

    const permission = Notification.permission;
    if (permission === 'denied') return 'denied';
    if (permission === 'default') return 'default';

    // permission is 'granted', check push subscription
    try {
      if (!('PushManager' in window)) {
        return 'granted';
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        return 'granted';
      }

      // Verifikasi status penyimpanan ke cloud database
      const effectiveUserId = userId || useAuthStore.getState().user?.id || 'guest';
      let syncFailed = false;
      try {
        if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
          syncFailed = localStorage.getItem(`smart_absensi_push_cloud_sync_failed_${effectiveUserId}`) === 'true';
        } else if (typeof window !== 'undefined' && (window as any).localStorage && typeof (window as any).localStorage.getItem === 'function') {
          syncFailed = (window as any).localStorage.getItem(`smart_absensi_push_cloud_sync_failed_${effectiveUserId}`) === 'true';
        }
      } catch {
        syncFailed = false;
      }

      if (syncFailed) {
        return 'subscription_failed';
      }

      if (this.lastPushSaveResult && (!this.lastPushSaveResult.persisted || !this.lastPushSaveResult.success)) {
        return 'subscription_failed';
      }

      return 'subscribed';
    } catch {
      return 'subscription_failed';
    }
  }

  /**
   * Helper penentuan jam hening (quiet hours)
   * Mengembalikan true jika waktu saat ini berada di antara start (default 21:00) dan end (default 05:00)
   */
  public isWithinQuietHours(start = '21:00', end = '05:00', date: Date = new Date()): boolean {
    try {
      const [startHour, startMin] = start.split(':').map(Number);
      const [endHour, endMin] = end.split(':').map(Number);

      const currentMinutes = date.getHours() * 60 + date.getMinutes();
      const startMinutes = startHour * 60 + startMin;
      const endMinutes = endHour * 60 + endMin;

      if (startMinutes <= endMinutes) {
        // Rentang waktu dalam 1 hari (misal 13:00 s.d 15:00)
        return currentMinutes >= startMinutes && currentMinutes < endMinutes;
      } else {
        // Rentang waktu melewati tengah malam (misal 21:00 s.d 05:00)
        return currentMinutes >= startMinutes || currentMinutes < endMinutes;
      }
    } catch {
      return false;
    }
  }

  private getReadKey(userId?: string): string {
    return userId ? `smart_absensi_reads_${userId}` : 'smart_absensi_reads_guest';
  }

  /**
   * Minta Perizinan Notifikasi Browser ke Pengguna (Admin / Kepsek / Guru)
   * dan otomatis mendaftarkan Web Push Subscription ke Supabase
   */
  public async requestPermission(userId?: string): Promise<boolean> {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      console.warn('Browser ini tidak mendukung Web Notification API.');
      return false;
    }

    try {
      const permission = await Notification.requestPermission();

      if (permission === 'granted') {
        // Otomatis daftarkan Web Push Subscription ke Google FCM / Supabase di background (hormat cooldown 24 jam)
        const effectiveUserId = userId || useAuthStore.getState().user?.id;
        await this.subscribeUserToPush(effectiveUserId, true, { forceSync: false }).catch((err) =>
          console.warn('Silent failure subscribing user to push:', err)
        );

        // Kirim konfirmasi notifikasi selamat datang
        this.sendNativeNotification({
          title: '🔔 Notifikasi Real-time Aktif!',
          body: 'Anda akan menerima pemberitahuan langsung saat guru absen masuk, keluar, atau pengumuman agenda sekolah.',
          type: 'SYSTEM',
          userId: effectiveUserId,
          roleTarget: 'ALL',
        });
        return true;
      }
      return false;
    } catch (e) {
      console.error('Error requesting notification permission:', e);
      return false;
    }
  }

  private getCacheKey(userId?: string, userRole?: string): string {
    if (userId && userRole) {
      return `smart_absensi_notifications_cache:${userId}:${userRole}:v2`;
    }
    return 'smart_absensi_notifications_cache';
  }

  /**
   * Simpan notifikasi ke local storage cache yang terisolasi per user
   */
  private saveToCache(payload: AttendanceNotificationPayload) {
    const newNotif: AttendanceNotificationPayload = {
      id: payload.id || `notif_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      title: payload.title,
      body: payload.body,
      type: payload.type,
      teacherName: payload.teacherName,
      time: payload.time || new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      userId: payload.userId,
      roleTarget: payload.roleTarget || 'ALL',
      actionType: payload.actionType,
      actionDate: payload.actionDate,
      actionTargetId: payload.actionTargetId,
      actionUrl: payload.actionUrl,
      severity: payload.severity || 'INFO',
      createdAt: payload.createdAt || new Date().toISOString(),
      isRead: false,
    };

    // Helper fungsi pencocokan konten identik (mencegah duplikasi notifikasi)
    const isDuplicate = (item: AttendanceNotificationPayload) =>
      item.id === newNotif.id ||
      (item.title === newNotif.title &&
        item.body === newNotif.body &&
        item.time === newNotif.time &&
        (item.userId || '') === (newNotif.userId || ''));

    // Bersihkan duplikat di memory cache
    const memFiltered = memoryNotificationList.filter((item) => !isDuplicate(item));
    memoryNotificationList.length = 0;
    memoryNotificationList.push(newNotif, ...memFiltered.slice(0, 49));

    if (typeof localStorage !== 'undefined') {
      try {
        const saved = localStorage.getItem('smart_absensi_notifications_cache');
        const existing: AttendanceNotificationPayload[] = saved ? JSON.parse(saved) : [];
        const updated = [newNotif, ...existing.filter((item) => !isDuplicate(item))].slice(0, 50);
        localStorage.setItem('smart_absensi_notifications_cache', JSON.stringify(updated));

        // Also save to namespaced cache if user / role available
        const sessionUser = useAuthStore.getState().user;
        const uId = payload.userId || sessionUser?.id;
        const uRole = sessionUser?.role;
        if (uId && uRole) {
          const namespacedKey = this.getCacheKey(uId, uRole);
          const nsSaved = localStorage.getItem(namespacedKey);
          const nsExisting: AttendanceNotificationPayload[] = nsSaved ? JSON.parse(nsSaved) : [];
          const nsUpdated = [newNotif, ...nsExisting.filter((item) => !isDuplicate(item))].slice(0, 50);
          localStorage.setItem(namespacedKey, JSON.stringify(nsUpdated));
        }
      } catch (e) {
        console.warn('Failed to save notification to cache:', e);
      }
    }
  }

  /**
   * Ambil daftar notifikasi tersimpan dari local cache terisolasi per user
   * dan disaring berdasarkan target peran pengguna (Role Target Filtering)
   */
  public getCachedNotifications(userId?: string, userRole?: string): AttendanceNotificationPayload[] {
    let list: AttendanceNotificationPayload[] = [...memoryNotificationList];

    if (typeof localStorage !== 'undefined') {
      try {
        let saved: string | null = null;
        if (userId && userRole) {
          saved = localStorage.getItem(this.getCacheKey(userId, userRole));
        }
        if (!saved) {
          saved = localStorage.getItem('smart_absensi_notifications_cache');
        }
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            const seen = new Set(list.map((x) => x.id));
            for (const item of parsed) {
              if (!seen.has(item.id)) {
                list.push(item);
                seen.add(item.id);
              }
            }
          }
        }
      } catch {
        // fallback to memory list
      }
    }

    const readIds = this.getReadNotificationIds(userId);
    const activeUser = useAuthStore.getState().user;

    // Role & Level Audience Isolation Filter:
    return list
      .filter((n) => {
        if (!n || typeof n !== 'object') return false;
        const effectiveRole = userRole || (userId && activeUser?.id === userId ? activeUser.role : undefined);
        return matchesNotificationAudience(
          {
            userId: userId || '',
            userRole: effectiveRole,
            teachingAssignment: userId && activeUser?.id === userId ? activeUser.teaching_assignment : null,
            position: userId && activeUser?.id === userId ? activeUser.position : null,
          },
          {
            user_id: n.userId || null,
            recipient_user_id: n.userId || null,
            audience_role: n.roleTarget || 'ALL',
            type: n.type || null,
          }
        );
      })
      .map((n) => ({
        ...n,
        title: sanitizeNotificationText(n.title),
        body: sanitizeNotificationText(n.body),
        actionUrl: n.actionUrl ? sanitizeNotificationActionUrl(n.actionUrl, '/?tab=BERANDA') : n.actionUrl,
        isRead: Boolean(n.isRead) || (n.id ? readIds.has(n.id) : false),
      }));
  }

  /**
   * Tandai semua notifikasi di cache sebagai sudah dibaca untuk user tertentu
   */
  public markAllAsRead(userId?: string, userRole?: string) {
    memoryNotificationList.forEach((n) => {
      n.isRead = true;
    });

    if (typeof localStorage !== 'undefined') {
      try {
        const saved = localStorage.getItem('smart_absensi_notifications_cache');
        if (saved) {
          const parsed: AttendanceNotificationPayload[] = JSON.parse(saved);
          const updated = parsed.map((n) => ({ ...n, isRead: true }));
          localStorage.setItem('smart_absensi_notifications_cache', JSON.stringify(updated));
        }

        if (userId && userRole) {
          const nsKey = this.getCacheKey(userId, userRole);
          const nsSaved = localStorage.getItem(nsKey);
          if (nsSaved) {
            const parsed: AttendanceNotificationPayload[] = JSON.parse(nsSaved);
            const updated = parsed.map((n) => ({ ...n, isRead: true }));
            localStorage.setItem(nsKey, JSON.stringify(updated));
          }
        }
      } catch (e) {
        console.warn('Failed to mark notifications read:', e);
      }
    }
  }

  /**
   * Hapus item notifikasi tertentu dari cache memori dan semua key localStorage saat dihapus Admin/Kepsek
   */
  public removeNotificationFromCache(notificationId: string): void {
    if (!notificationId) return;

    const keptMem = memoryNotificationList.filter((item) => item.id !== notificationId);
    memoryNotificationList.length = 0;
    memoryNotificationList.push(...keptMem);

    if (typeof localStorage !== 'undefined') {
      try {
        const keysToClean: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('smart_absensi_notifications_cache')) {
            keysToClean.push(key);
          }
        }
        keysToClean.forEach((key) => {
          try {
            const raw = localStorage.getItem(key);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              localStorage.setItem(
                key,
                JSON.stringify(parsed.filter((item: any) => item?.id !== notificationId))
              );
            }
          } catch {
            // ignore corrupted key
          }
        });
      } catch {
        // ignore storage access errors
      }
    }
  }

  /**
   * Hapus notifikasi "Presensi Belum Tercatat" atau "Status Presensi Anda Hari Ini"
   * untuk tanggal tertentu (misalnya setelah mengajukan koreksi, izin/sakit/cuti, atau presensi dikonfirmasi)
   */
  public dismissMissingAttendanceNotification(userId: string, dateStr?: string): void {
    if (!userId) return;

    const filterFn = (item: AttendanceNotificationPayload) => {
      // Hapus notifikasi koreksi/missing untuk tanggal yang cocok
      if (dateStr) {
        if (item.actionType === 'CORRECTION' && item.actionDate === dateStr) return false;
        if (item.id && item.id.includes('missing_att_') && item.id.includes(dateStr)) return false;
        if (item.id && item.id.includes('my_status_pending_') && item.id.includes(dateStr)) return false;
        if (item.title && item.title.includes('Presensi Belum Tercatat') && item.title.includes(dateStr)) return false;
      } else {
        // Jika dateStr tidak diberikan, hapus semua missing att user tersebut
        if (item.actionType === 'CORRECTION' && item.userId === userId) return false;
        if (item.id && item.id.includes(`missing_att_${userId}`)) return false;
      }
      return true;
    };

    // Bersihkan di memory
    const filteredMem = memoryNotificationList.filter(filterFn);
    memoryNotificationList.length = 0;
    memoryNotificationList.push(...filteredMem);

    // Bersihkan di localStorage
    if (typeof localStorage !== 'undefined') {
      try {
        const saved = localStorage.getItem('smart_absensi_notifications_cache');
        if (saved) {
          const list: AttendanceNotificationPayload[] = JSON.parse(saved);
          if (Array.isArray(list)) {
            localStorage.setItem('smart_absensi_notifications_cache', JSON.stringify(list.filter(filterFn)));
          }
        }

        const sessionUser = useAuthStore.getState().user;
        const uRole = sessionUser?.role;
        if (uRole) {
          const nsKey = this.getCacheKey(userId, uRole);
          const nsSaved = localStorage.getItem(nsKey);
          if (nsSaved) {
            const nsList: AttendanceNotificationPayload[] = JSON.parse(nsSaved);
            if (Array.isArray(nsList)) {
              localStorage.setItem(nsKey, JSON.stringify(nsList.filter(filterFn)));
            }
          }
        }
      } catch (e) {
        console.warn('Failed to clean missing attendance notification cache:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('smart_absensi_notifications_read_updated'));
      window.dispatchEvent(new Event('smart_absensi_notifications_updated'));
    }
  }

  /**
   * Ambil Set ID notifikasi yang sudah dibaca oleh user tertentu dari LocalStorage yang terisolasi
   */
  public getReadNotificationIds(userId?: string): Set<string> {
    const effectiveUserId = userId || useAuthStore.getState().user?.id || 'guest';
    const memSet = memoryReadStore.get(effectiveUserId) || new Set<string>();
    const readSet = new Set<string>(memSet);

    if (typeof localStorage !== 'undefined') {
      try {
        const readKey = this.getReadKey(effectiveUserId);
        const saved = localStorage.getItem(readKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            parsed.forEach((id) => readSet.add(id));
          }
        }
      } catch (e) {
        console.warn('Failed to parse read notification IDs:', e);
      }
    }

    return readSet;
  }

  /**
   * Tandai ID notifikasi tertentu sebagai sudah dibaca untuk user tertentu (namespaced)
   */
  public markIdAsRead(userId: string | undefined, notificationId: string) {
    const effectiveUserId = userId || useAuthStore.getState().user?.id || 'guest';
    const readSet = this.getReadNotificationIds(effectiveUserId);
    readSet.add(notificationId);

    memoryReadStore.set(effectiveUserId, readSet);

    if (typeof localStorage !== 'undefined') {
      try {
        const readKey = this.getReadKey(effectiveUserId);
        localStorage.setItem(readKey, JSON.stringify(Array.from(readSet)));
      } catch (e) {
        console.warn('Failed to mark notification ID read:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('smart_absensi_notifications_read_updated', {
          detail: { notificationId, userId: effectiveUserId },
        })
      );
    }
  }

  /**
   * Tandai seluruh daftar ID notifikasi sebagai sudah dibaca untuk user tertentu (namespaced)
   */
  public markAllIdsAsRead(userId: string | undefined, notificationIds: string[]) {
    const effectiveUserId = userId || useAuthStore.getState().user?.id || 'guest';
    const readSet = this.getReadNotificationIds(effectiveUserId);
    notificationIds.forEach((id) => readSet.add(id));

    memoryReadStore.set(effectiveUserId, readSet);

    if (typeof localStorage !== 'undefined') {
      try {
        const readKey = this.getReadKey(effectiveUserId);
        localStorage.setItem(readKey, JSON.stringify(Array.from(readSet)));
      } catch (e) {
        console.warn('Failed to mark all notification IDs read:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('smart_absensi_notifications_read_updated', {
          detail: { notificationIds, userId: effectiveUserId },
        })
      );
    }
  }

  /**
   * Cek apakah notifikasi ID tertentu sudah dibaca
   */
  public isNotificationRead(userId: string | undefined, notificationId: string): boolean {
    const readSet = this.getReadNotificationIds(userId);
    return readSet.has(notificationId);
  }

  /**
   * Antrekan pending read untuk offline sync
   */
  public queuePendingRead(userId: string, notificationId: string) {
    if (!userId || !notificationId) return;
    const memList = memoryPendingReads.get(userId) || [];
    if (!memList.includes(notificationId)) {
      memList.push(notificationId);
      memoryPendingReads.set(userId, memList);
    }
    if (typeof localStorage !== 'undefined') {
      try {
        const key = `smart_absensi_pending_reads_${userId}`;
        const saved = localStorage.getItem(key);
        const list: string[] = saved ? JSON.parse(saved) : [];
        if (!list.includes(notificationId)) {
          list.push(notificationId);
          localStorage.setItem(key, JSON.stringify(list));
        }
      } catch (e) {
        console.warn('Failed to queue pending read:', e);
      }
    }
  }

  /**
   * Ambil daftar pending read yang belum tersinkron
   */
  public getPendingReads(userId: string): string[] {
    const mem = memoryPendingReads.get(userId) || [];
    if (typeof localStorage !== 'undefined') {
      try {
        const saved = localStorage.getItem(`smart_absensi_pending_reads_${userId}`);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {}
    }
    return mem;
  }

  /**
   * Sinkronisasikan antrean pending read ke server
   */
  public async syncPendingReads(userId: string): Promise<void> {
    if (!userId) return;
    let list: string[] = [...(memoryPendingReads.get(userId) || [])];
    if (typeof localStorage !== 'undefined') {
      try {
        const key = `smart_absensi_pending_reads_${userId}`;
        const saved = localStorage.getItem(key);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) list = parsed;
        }
      } catch (e) {
        console.warn('Failed to parse pending reads:', e);
      }
    }
    if (!list || list.length === 0) return;

    const provider = ProviderFactory.getProvider();
    const res = await provider.markNotificationsAsRead(list, userId);
    const isSuccess = typeof res === 'object' ? res.synced || res.success : Boolean(res);
    if (isSuccess) {
      memoryPendingReads.delete(userId);
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(`smart_absensi_pending_reads_${userId}`);
      }
    }
  }

  /**
   * Berlangganan event Realtime notifications dan notification_reads
   */
  public subscribeRealtime(userId: string, callback: (event?: any) => void): () => void {
    const provider = ProviderFactory.getProvider();
    if (typeof provider.subscribeToNotificationUpdates === 'function') {
      return provider.subscribeToNotificationUpdates(userId, (event) => {
        callback(event);
      });
    }
    return () => {};
  }

  /**
   * Kirim Notifikasi Native Browser (OS Desktop / HP) + Suara Chime + Cache
   */
  public sendNativeNotification(payload: AttendanceNotificationPayload) {
    // 1. Save to local namespaced cache feed
    this.saveToCache(payload);

    // Anti-Spam: Cek apakah notifikasi yang sama baru saja ditembakkan dalam kurun waktu 5 menit
    const notifDedupeKey = payload.id || `${payload.title}_${payload.actionDate || ''}`;
    const now = Date.now();
    const lastFired = memoryRecentNativeAlerts.get(notifDedupeKey);
    if (lastFired && now - lastFired < 5 * 60 * 1000) {
      return;
    }
    memoryRecentNativeAlerts.set(notifDedupeKey, now);

    // 2. Play Audio Sound Effect (respecting quiet hours unless critical)
    const inQuietHours = this.isWithinQuietHours();
    if (!inQuietHours || payload.severity === 'CRITICAL') {
      if (payload.type === 'LEAVE_REQUEST') {
        SoundService.play('WARNING');
      } else {
        SoundService.playNotificationChime();
      }
    }

    // 3. Kirim Native OS Browser Notification via Service Worker (Android & PWA Safe) dengan Fallback
    const safeActionUrl = sanitizeNotificationActionUrl(payload.actionUrl, '/?tab=BERANDA');
    const safeTitle = sanitizeNotificationText(payload.title, 120);
    const safeBody = sanitizeNotificationText(payload.body, 500);

    if (this.isPermissionGranted() && typeof window !== 'undefined') {
      const origin = window.location.origin || '';
      const iconPath = origin ? `${origin}/school-logo.png` : '/school-logo.png';
      const badgePath = origin ? `${origin}/favicon.png` : '/favicon.png';
      const notificationOptions: NotificationOptions & { renotify?: boolean } = {
        body: safeBody,
        icon: iconPath,
        badge: badgePath,
        tag: payload.id || `sag_notif_${payload.type || 'general'}`,
        renotify: payload.severity === 'CRITICAL',
        requireInteraction: payload.severity === 'CRITICAL',
        data: {
          url: safeActionUrl,
          action_url: safeActionUrl,
          actionUrl: safeActionUrl,
          actionType: payload.actionType,
          actionDate: payload.actionDate,
          actionTargetId: payload.actionTargetId,
        },
      };

      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.ready
          .then((registration) => {
            return registration.showNotification(safeTitle, notificationOptions);
          })
          .catch(() => {
            try {
              const notification = new Notification(safeTitle, notificationOptions);
              notification.onclick = () => {
                window.focus();
                if (safeActionUrl) {
                  window.location.href = safeActionUrl;
                }
                notification.close();
              };
            } catch (e) {
              console.warn('Fallback window notification error:', e);
            }
          });
      } else {
        try {
          const notification = new Notification(safeTitle, notificationOptions);
          notification.onclick = () => {
            window.focus();
            if (safeActionUrl) {
              window.location.href = safeActionUrl;
            }
            notification.close();
          };
        } catch (e) {
          console.warn('Error displaying native notification:', e);
        }
      }
    }

    // 4. Dispatch internal custom event for instant UI bell & feed update
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('smart_absensi_notification_pushed', { detail: payload }));
    }
  }

  /**
   * Daftarkan PushSubscription ke Google FCM / Apple APNs via ServiceWorker PushManager
   * dan simpan endpoint ke Supabase Database dengan user_id yang tepat
   */
  private static readonly PUSH_FINGERPRINT_TTL_MS = 24 * 60 * 60 * 1000;
  private static memoryPushFingerprints = new Map<string, { fingerprint: string; syncedAt: number }>();

  private buildPushFingerprint(userId: string, endpoint: string, p256dh: string): string {
    return `${userId}::${endpoint.trim()}::${p256dh.trim()}`;
  }

  private getStoredPushFingerprint(userId: string): { fingerprint: string; syncedAt: number } | null {
    const mem = NotificationPermissionService.memoryPushFingerprints.get(userId);
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(`smart_absensi_push_fingerprint_v1_${userId}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed.fingerprint === 'string' && typeof parsed.syncedAt === 'number') {
            return parsed;
          }
        }
      } catch {
        // ignore storage parse failure
      }
    }
    return mem || null;
  }

  private saveStoredPushFingerprint(userId: string, fingerprint: string): void {
    const entry = { fingerprint, syncedAt: Date.now() };
    NotificationPermissionService.memoryPushFingerprints.set(userId, entry);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(`smart_absensi_push_fingerprint_v1_${userId}`, JSON.stringify(entry));
      } catch {
        // ignore quota errors
      }
    }
  }

  private clearStoredPushFingerprint(userId: string): void {
    NotificationPermissionService.memoryPushFingerprints.delete(userId);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(`smart_absensi_push_fingerprint_v1_${userId}`);
      } catch {
        // ignore
      }
    }
  }

  public async subscribeUserToPush(
    userId?: string,
    allowConflictRotation = true,
    options?: { forceSync?: boolean }
  ): Promise<boolean> {
    if (
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      console.warn('[PushManager] Web Push API tidak didukung pada browser ini.');
      return false;
    }

    try {
      const vapidPublicKey =
        (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_VAPID_PUBLIC_KEY) ||
        'BJxAOVY7XCFiipXVppN_IPu5rWUzXaLzhM33dytmGI6oQ0SES9Qspm3sTPYcz9euG1NhSOSZb8BHLShozXnotnI';

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();

      if (!subscription) {
        const convertedVapidKey = urlBase64ToUint8Array(vapidPublicKey);
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: convertedVapidKey as unknown as BufferSource,
        });
      }

      if (!subscription) {
        console.warn('[PushManager] Gagal memperoleh PushSubscription dari browser.');
        return false;
      }

      let p256dh = arrayBufferToBase64Url(subscription.getKey('p256dh'));
      const auth = arrayBufferToBase64Url(subscription.getKey('auth'));
      const isMobile = /mobile|android|iphone|ipad/i.test(navigator.userAgent);

      const effectiveUserId = userId || useAuthStore.getState().user?.id;
      if (!effectiveUserId || effectiveUserId === 'unknown_user') {
        return false;
      }
      const currentFingerprint = this.buildPushFingerprint(effectiveUserId, subscription.endpoint, p256dh);

      // 24-hour fingerprint throttle: avoid redundant POST /api/push-subscriptions on every dashboard mount
      if (!options?.forceSync && !this.hasPushCloudSyncIssue(effectiveUserId)) {
        const storedFp = this.getStoredPushFingerprint(effectiveUserId);
        if (
          storedFp &&
          storedFp.fingerprint === currentFingerprint &&
          Date.now() - storedFp.syncedAt < NotificationPermissionService.PUSH_FINGERPRINT_TTL_MS
        ) {
          this.lastPushSaveResult = { success: true, persisted: true };
          return true;
        }
      }

      const provider = ProviderFactory.getProvider();

      let saveResult = await provider.savePushSubscription({
        user_id: effectiveUserId,
        endpoint: subscription.endpoint,
        p256dh,
        auth,
        device_type: isMobile ? 'MOBILE' : 'DESKTOP',
        user_agent: navigator.userAgent,
      });

      // Jika endpoint sebelumnya terdaftar untuk akun lain yang pernah login di perangkat ini (409),
      // cabut langganan Chrome lama lalu minta endpoint FCM baru secara aman.
      if (
        allowConflictRotation &&
        (!saveResult.success || !saveResult.persisted) &&
        saveResult.errorCode === 'ENDPOINT_CONFLICT'
      ) {
        try {
          await subscription.unsubscribe();
          const freshKey = urlBase64ToUint8Array(vapidPublicKey);
          const freshSub = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: freshKey as unknown as BufferSource,
          });
          if (freshSub) {
            subscription = freshSub;
            p256dh = arrayBufferToBase64Url(freshSub.getKey('p256dh'));
            saveResult = await provider.savePushSubscription({
              user_id: effectiveUserId,
              endpoint: freshSub.endpoint,
              p256dh,
              auth: arrayBufferToBase64Url(freshSub.getKey('auth')),
              device_type: isMobile ? 'MOBILE' : 'DESKTOP',
              user_agent: navigator.userAgent,
            });
          }
        } catch (rotErr) {
          console.warn('[PushManager] Gagal merotasi endpoint push konflik:', rotErr);
        }
      }

      this.lastPushSaveResult = saveResult;

      if (!saveResult.success || !saveResult.persisted) {
        this.clearStoredPushFingerprint(effectiveUserId);
        console.warn(
          '[PushManager] Web Push Subscription gagal disimpan ke database:',
          saveResult.errorCode,
          saveResult.errorMessage
        );
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(`smart_absensi_push_cloud_sync_failed_${effectiveUserId}`, 'true');
          localStorage.removeItem(`smart_absensi_push_cloud_synced_${effectiveUserId}`);
        }
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('smart_absensi_push_status_updated', {
              detail: { status: 'subscription_failed', result: saveResult },
            })
          );
        }
        return false;
      }

      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(`smart_absensi_push_cloud_sync_failed_${effectiveUserId}`);
        localStorage.setItem(`smart_absensi_push_cloud_synced_${effectiveUserId}`, 'true');
      }
      this.saveStoredPushFingerprint(
        effectiveUserId,
        this.buildPushFingerprint(effectiveUserId, subscription.endpoint, p256dh)
      );

      console.info('[PushManager] Web Push Subscription berhasil tersimpan ke database untuk user:', effectiveUserId);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('smart_absensi_push_status_updated', {
            detail: { status: 'subscribed', result: saveResult },
          })
        );
      }
      return true;
    } catch (error) {
      console.warn('[PushManager] Error mendaftarkan push subscription:', error);
      const errResult: SavePushSubscriptionResult = {
        success: false,
        persisted: false,
        errorCode: 'NETWORK_ERROR',
        errorMessage: (error as any)?.message || 'Terjadi kesalahan saat mendaftarkan push subscription.',
      };
      this.lastPushSaveResult = errResult;
      const effectiveUserId = userId || useAuthStore.getState().user?.id || 'unknown_user';
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(`smart_absensi_push_cloud_sync_failed_${effectiveUserId}`, 'true');
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('smart_absensi_push_status_updated', {
            detail: { status: 'subscription_failed', result: errResult },
          })
        );
      }
      return false;
    }
  }

  /**
   * Lepaskan endpoint push perangkat ini dari server saat logout agar aman dipakai bergantian
   */
  public async unregisterCurrentDevicePush(explicitToken?: string, explicitUserId?: string): Promise<void> {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      return;
    }
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription?.endpoint) {
        if (
          explicitToken &&
          !explicitToken.startsWith('MOCK') &&
          !explicitToken.startsWith('mock_') &&
          !explicitToken.startsWith('DEV_')
        ) {
          await fetch(
            '/api/push-subscriptions',
            buildAuthenticatedFetchOptions(
              'DELETE',
              { endpoint: subscription.endpoint },
              explicitToken
            )
          ).catch(() => {});
        }
        await subscription.unsubscribe().catch(() => {});
      }
      if (explicitUserId) {
        this.clearStoredPushFingerprint(explicitUserId);
      }
      if (explicitUserId && typeof localStorage !== 'undefined') {
        localStorage.removeItem(`smart_absensi_push_cloud_sync_failed_${explicitUserId}`);
        localStorage.removeItem(`smart_absensi_push_cloud_synced_${explicitUserId}`);
      }
    } catch {
      // ignore cleanup failures during logout
    }
  }

  /**
   * Reset paksa langganan push Chrome/FCM dan daftarkan ulang untuk akun aktif saat ini
   */
  public async resetAndResubscribePush(userId?: string): Promise<boolean> {
    const effectiveUserId = userId || useAuthStore.getState().user?.id;
    if (effectiveUserId && typeof localStorage !== 'undefined') {
      localStorage.removeItem(`smart_absensi_push_cloud_sync_failed_${effectiveUserId}`);
    }
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window) {
      try {
        const reg = await navigator.serviceWorker.ready;
        const existingSub = await reg.pushManager.getSubscription();
        if (existingSub) {
          await existingSub.unsubscribe().catch(() => {});
        }
      } catch {
        // ignore
      }
    }
    return this.subscribeUserToPush(effectiveUserId, false, { forceSync: true });
  }

  private static recentPushTags = new Map<string, number>();

  /**
   * Helper: Kirim Web Push Notification melalui Vercel Serverless Function (/api/send-push)
   * Mengirimkan notifikasi ke perangkat guru / admin / kepsek yang sedang offline/tertutup
   */
  public async triggerServerWebPush(params: {
    targetRoles?: ('ADMIN' | 'KEPSEK' | 'GURU' | 'GURU_SMP' | 'GURU_SMA' | 'WALI_KELAS' | 'OPERATOR' | 'ALL')[];
    targetUserId?: string;
    eventType?: 'ATTENDANCE' | 'LEAVE' | 'ANNOUNCEMENT' | 'SCHEDULE' | 'SYSTEM';
    title: string;
    body: string;
    url?: string;
    actionUrl?: string;
    tag?: string;
    idempotencyKey?: string;
    severity?: 'CRITICAL' | 'WARNING' | 'INFO';
    dedupeKey?: string;
  }): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    const dedupeKey =
      params.idempotencyKey ||
      params.dedupeKey ||
      params.tag ||
      `${params.title}_${params.targetUserId || (params.targetRoles || []).join(',')}`;
    const now = Date.now();
    const lastTriggered = NotificationPermissionService.recentPushTags.get(dedupeKey);
    if (lastTriggered && now - lastTriggered < 5 * 60 * 1000) {
      return true; // Cooldown 5 menit untuk tag/tujuan yang sama
    }
    NotificationPermissionService.recentPushTags.set(dedupeKey, now);

    const sanitizedUrl = sanitizeNotificationActionUrl(params.actionUrl || params.url, '/');
    try {
      const res = await fetch(
        '/api/send-push',
        buildAuthenticatedFetchOptions('POST', {
          ...params,
          title: sanitizeNotificationText(params.title, 120),
          body: sanitizeNotificationText(params.body, 500),
          url: sanitizedUrl,
          action_url: sanitizedUrl,
        })
      );
      return res.ok;
    } catch {
      return false;
    }
  }

  /**
   * Siarkan aktivitas presensi (masuk/pulang) ke database bersama & seluruh HP guru, admin, serta kepsek.
   */
  public async broadcastAttendanceActivity(params: {
    action: 'CHECK_IN' | 'CHECK_OUT';
    actorUserId: string;
    actorName: string;
    actorRole?: string;
    timeStr?: string;
    statusLabel?: string;
    verificationMethod?: string;
    token?: string;
  }): Promise<void> {
    const cleanName = sanitizeNotificationText(params.actorName || 'Guru', 60) || 'Guru';
    const actorRole = String(params.actorRole || 'GURU').toUpperCase();
    const roleLabel =
      actorRole === 'KEPSEK'
        ? 'Kepala Sekolah'
        : actorRole === 'ADMIN'
        ? 'Administrator'
        : actorRole === 'OPERATOR'
        ? 'Operator'
        : 'Guru';
    const todayStr = getTodayDateInJakarta();
    const cleanTime = sanitizeNotificationText(params.timeStr || '', 30);
    const cleanStatus = sanitizeNotificationText(params.statusLabel || '', 40);
    const hhmm = (cleanTime.match(/([0-2]\d:[0-5]\d)/)?.[1] || String(Date.now())).replace(':', '');
    const uniqueKey = `att_${params.action.toLowerCase()}_${params.actorUserId}_${todayStr}_${hhmm}`;
    const isCheckIn = params.action === 'CHECK_IN';

    const title = isCheckIn ? `Presensi Masuk: ${cleanName}` : `Presensi Pulang: ${cleanName}`;
    const body = isCheckIn
      ? `${cleanName} (${roleLabel}) telah absen masuk${cleanTime ? ` pukul ${cleanTime}` : ''}${cleanStatus ? ` • Status: ${cleanStatus}` : ''}.`
      : `${cleanName} (${roleLabel}) telah absen pulang${cleanTime ? ` pukul ${cleanTime}` : ''}.`;

    const storeToken = useAuthStore.getState().token || '';
    const effectiveToken =
      params.token && !params.token.startsWith('MOCK') && !params.token.startsWith('mock_')
        ? params.token
        : storeToken;

    try {
      const provider = ProviderFactory.getProvider();
      if (typeof provider.createActivityNotification === 'function') {
        await provider
          .createActivityNotification(
            {
              activity_kind: params.action,
              time_str: cleanTime,
              status_label: cleanStatus,
              verification_method: params.verificationMethod,
              client_request_id: uniqueKey,
            },
            effectiveToken || undefined
          )
          .catch(() => {});
      }
    } catch {
      // non-blocking
    }

    const isMockOrTestToken =
      effectiveToken.startsWith('MOCK') ||
      effectiveToken.startsWith('mock_') ||
      effectiveToken.startsWith('DEV_');
    if (isMockOrTestToken) {
      return;
    }

    await this.triggerServerWebPush({
      targetRoles: ['ADMIN', 'KEPSEK', 'OPERATOR'],
      eventType: 'ATTENDANCE',
      title,
      body,
      url: '/?tab=NOTIFIKASI',
      tag: uniqueKey,
      idempotencyKey: uniqueKey,
    }).catch(() => {});
  }

  /**
   * Helper: Trigger Notifikasi Guru Absen Masuk (Check-In)
   */
  public notifyTeacherCheckIn(teacherName: string, time: string, userId?: string) {
    const todayStr = getTodayDateInJakarta();
    const cleanHhMm = (time.match(/([0-2]\d:[0-5]\d)/)?.[1] || String(Date.now())).replace(':', '');
    this.sendNativeNotification({
      id: `att_in_${userId || 'usr'}_${todayStr}_${cleanHhMm}`,
      title: `Presensi Masuk: ${teacherName}`,
      body: `Bapak/Ibu ${teacherName} telah absen masuk pukul ${time}.`,
      type: 'CHECK_IN',
      teacherName,
      time,
      userId,
      roleTarget: 'ALL',
      actionUrl: '/?tab=NOTIFIKASI',
    });
  }

  /**
   * Helper: Trigger Notifikasi Guru Absen Pulang (Check-Out)
   */
  public notifyTeacherCheckOut(teacherName: string, time: string, userId?: string) {
    this.cancelScheduledCheckoutReminder();
    const todayStr = getTodayDateInJakarta();
    const cleanHhMm = (time.match(/([0-2]\d:[0-5]\d)/)?.[1] || String(Date.now())).replace(':', '');
    this.sendNativeNotification({
      id: `att_out_${userId || 'usr'}_${todayStr}_${cleanHhMm}`,
      title: `Presensi Pulang: ${teacherName}`,
      body: `Bapak/Ibu ${teacherName} telah menyelesaikan presensi pulang pukul ${time}.`,
      type: 'CHECK_OUT',
      teacherName,
      time,
      userId,
      roleTarget: 'ALL',
      actionUrl: '/?tab=NOTIFIKASI',
    });
  }

  /**
   * Helper: Trigger Notifikasi Pengumuman / Agenda Sekolah
   */
  public notifySchoolEvent(eventTitle: string, eventDate: string, description?: string) {
    const todayIso = new Date().toISOString().substring(0, 10);
    this.sendNativeNotification({
      id: `notif_event_${eventDate}_${todayIso}`,
      title: `📢 Agenda Sekolah: ${eventTitle}`,
      body: `${eventTitle} dijadwalkan pada ${eventDate}${description ? ' - ' + description : ''}.`,
      type: 'EVENT',
      roleTarget: 'ALL',
      actionDate: eventDate,
      actionUrl: '/?tab=BERANDA',
    });

    this.triggerServerWebPush({
      targetRoles: ['GURU', 'ADMIN', 'KEPSEK'],
      title: `📢 Agenda Sekolah: ${eventTitle}`,
      body: `${eventTitle} (${eventDate})${description ? ' - ' + description : ''}.`,
      tag: `event_${eventDate}_${todayIso}`,
      url: '/?tab=BERANDA',
    }).catch(() => {});
  }

  /**
   * Helper: Trigger Notifikasi Hari Gajian Bulanan untuk Guru & Staf (H-3, H-2, H-1, Hari H Tanggal 10)
   * Anti-Spam Protocol: Dibatasi 1x per hari pada browser ini, tanpa broadcast server Web Push massal dari client.
   */
  public notifyPayday(
    teacherName?: string,
    dateStr?: string,
    userId?: string,
    customTitle?: string,
    customBody?: string,
    reminderStatus?: string
  ) {
    const targetDate = dateStr || new Date().toISOString().substring(0, 10);
    const greeting = teacherName ? `Bapak/Ibu ${teacherName}` : 'Bapak/Ibu Guru & Staf';
    const notifId = reminderStatus
      ? `notif_payday_${userId || 'all'}_${targetDate}_${reminderStatus}`
      : `notif_payday_${userId || 'all'}_${targetDate}`;

    // Anti-Spam: Cek apakah hari ini notifikasi gajian sudah pernah ditembakkan di browser ini
    const nativeKey = `smart_absensi_payday_native_fired_${targetDate}`;
    if (typeof localStorage !== 'undefined' && localStorage.getItem(nativeKey) === '1') {
      return;
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(nativeKey, '1');
    }

    this.sendNativeNotification({
      id: notifId,
      title: customTitle || `💰 Hari Gajian Telah Tiba! (${targetDate})`,
      body: customBody || `Selamat ${greeting}! Hari ini tanggal 10 adalah Hari Gajian. Tetap semangat mengajar dan jangan lupa presensi masuk & pulang!`,
      type: 'EVENT',
      teacherName,
      userId,
      roleTarget: 'ALL',
      actionDate: targetDate,
      actionUrl: '/?tab=BERANDA',
    });
  }

  /**
   * Helper: Trigger Notifikasi Pengajuan Izin Baru untuk Admin / Kepsek
   */
  public notifyTeacherLeaveRequest(teacherName: string, leaveType: string, reason: string) {
    const todayIso = new Date().toISOString().substring(0, 10);
    const leaveIdTag = `leave_req_${teacherName.replace(/\s+/g, '_')}_${todayIso}_${leaveType}`;
    this.sendNativeNotification({
      id: `notif_${leaveIdTag}`,
      title: `📝 Pengajuan Izin Baru: ${teacherName}`,
      body: `${teacherName} mengajukan ${leaveType} (${reason}). Perlu persetujuan Kepala Sekolah/Admin.`,
      type: 'LEAVE_REQUEST',
      teacherName,
      roleTarget: 'ADMIN',
      actionUrl: '/?tab=LEAVES',
    });

    // Otomatis kirimkan Web Push ke HP Admin & Kepsek di latar belakang
    this.triggerServerWebPush({
      targetRoles: ['ADMIN', 'KEPSEK', 'OPERATOR'],
      eventType: 'LEAVE',
      title: `📝 Pengajuan Izin Baru: ${teacherName}`,
      body: `${teacherName} mengajukan ${leaveType} (${reason}). Perlu persetujuan Kepala Sekolah/Admin.`,
      tag: `${leaveIdTag}_${Date.now()}`,
      url: '/?tab=LEAVES',
    }).catch(() => {});
  }

  /**
   * Helper: Siarkan Pengumuman Izin Guru ke Seluruh Guru, Admin, & Kepala Sekolah
   * Disertai pemberitahuan khusus kepada Guru Piket untuk memeriksa tugas kelas di Beranda.
   */
  public broadcastTeacherLeaveAnnouncement(
    teacherName: string,
    leaveType: string,
    startDate: string,
    endDate: string,
    reason: string,
    dutyNotes?: string,
    actorUserId?: string,
    _actorRole?: string,
    token?: string
  ): AttendanceNotificationPayload {
    const dateRangeStr = startDate === endDate ? startDate : `${startDate} s.d. ${endDate}`;
    const isCuti = String(leaveType).toUpperCase() === 'CUTI';
    const dutyPreview = isCuti
      ? ''
      : dutyNotes && dutyNotes.trim().length > 0
      ? ` Tugas untuk guru piket: "${dutyNotes.trim().slice(0, 80)}${dutyNotes.trim().length > 80 ? '...' : ''}"`
      : ' Guru piket dimohon memantau instruksi kelas di Beranda.';

    const uniqueKey = `leave_bcast_${String(leaveType).toLowerCase()}_${actorUserId || teacherName.replace(/\s+/g, '_')}_${startDate}_${Date.now()}`;
    const payload: AttendanceNotificationPayload = {
      id: `notif_${uniqueKey}`,
      title: isCuti ? `🏖️ Info Cuti Guru: ${teacherName}` : `📢 Info Izin Guru: ${teacherName}`,
      body: isCuti
        ? `Bapak/Ibu ${teacherName} mengambil cuti (${dateRangeStr}) - ${reason}.`
        : `Bapak/Ibu ${teacherName} mengajukan ${leaveType} (${dateRangeStr}) - ${reason}.${dutyPreview}`,
      type: 'PENGUMUMAN',
      teacherName,
      roleTarget: 'ALL',
      actionUrl: '/?tab=NOTIFIKASI',
    };

    this.sendNativeNotification(payload);

    // Simpan ke DB bersama & kirimkan Web Push ke seluruh guru, admin, dan kepsek
    const storeToken = useAuthStore.getState().token || '';
    const effectiveToken =
      token && !token.startsWith('MOCK') && !token.startsWith('mock_')
        ? token
        : storeToken;
    const isMockOrTestToken =
      effectiveToken.startsWith('MOCK') ||
      effectiveToken.startsWith('mock_') ||
      effectiveToken.startsWith('DEV_');

    (async () => {
      try {
        const provider = ProviderFactory.getProvider();
        if (typeof provider.createActivityNotification === 'function') {
          await provider
            .createActivityNotification(
              {
                activity_kind:
                  String(leaveType).toUpperCase() === 'KOREKSI_ABSEN'
                    ? 'CORRECTION_SUBMITTED'
                    : 'LEAVE_SUBMITTED',
                leave_type: leaveType,
                start_date: startDate,
                end_date: endDate,
                reason,
                duty_teacher_notes: isCuti ? undefined : dutyNotes,
                client_request_id: uniqueKey,
              },
              effectiveToken || undefined
            )
            .catch(() => {});
        }
      } catch {
        // non-blocking
      }

      if (!isMockOrTestToken) {
        await this.triggerServerWebPush({
          targetRoles: ['ADMIN', 'KEPSEK', 'OPERATOR'],
          eventType: 'LEAVE',
          title: isCuti ? `🏖️ Info Cuti Guru: ${teacherName}` : `📢 Info Izin Guru: ${teacherName}`,
          body: isCuti
            ? `Bapak/Ibu ${teacherName} mengambil cuti (${dateRangeStr}) - ${reason}.`
            : `Bapak/Ibu ${teacherName} mengajukan ${leaveType} (${dateRangeStr}) - ${reason}.${dutyPreview}`,
          tag: uniqueKey,
          idempotencyKey: uniqueKey,
          url: '/?tab=NOTIFIKASI',
        }).catch(() => {});
      }
    })().catch(() => {});

    return payload;
  }

  /**
   * Helper: Trigger Notifikasi Harian Pengingat Survey Evaluasi (+10 Poin)
   * Mengirim notifikasi native (Windows, macOS, Android, Apple iOS PWA) dan in-app bell
   */
  public notifyPendingSurveyReminder(userId: string, userName: string, role: string = 'GURU') {
    const todayStr = getTodayDateInJakarta();
    const payload: AttendanceNotificationPayload = {
      id: `notif_survey_reminder_${userId}_${todayStr}`,
      title: '📋 Survey Evaluasi Belum Diisi (+10 Poin)',
      body: `Bapak/Ibu ${userName}, partisipasi Anda sangat penting untuk evaluasi sistem sekolah. Luangkan 1 menit untuk mengisi kuesioner anonim & dapatkan +10 Poin!`,
      type: 'EVENT',
      userId,
      roleTarget: (role.toUpperCase() as any) || 'ALL',
      actionType: 'NAVIGATE_TAB',
      actionDate: todayStr,
      actionTargetId: userId,
      actionUrl: '/?openSurvey=true',
      severity: 'INFO',
    };

    this.sendNativeNotification(payload);

    if (userId) {
      this.triggerServerWebPush({
        targetUserId: userId,
        title: '📋 Survey Evaluasi Belum Diisi (+10 Poin)',
        body: `Bapak/Ibu ${userName}, isi kuesioner evaluasi anonim 1 menit & dapatkan +10 Poin!`,
        tag: `survey_reminder_${userId}_${todayStr}`,
        url: '/?openSurvey=true',
      }).catch(() => {});
    }

    return payload;
  }

  /**
   * Helper: Trigger Notifikasi Hari Belum Absen untuk Guru
   */
  public notifyTeacherMissingAttendance(teacherName: string, dateStr: string, userId?: string) {
    this.sendNativeNotification({
      id: `notif_missing_att_${userId || 'guru'}_${dateStr}`,
      title: `⚠️ Presensi Belum Tercatat: ${dateStr}`,
      body: `Bapak/Ibu ${teacherName}, Anda belum tercatat presensi pada tanggal ${dateStr}. Ketuk untuk langsung mengajukan Koreksi Absen.`,
      type: 'SYSTEM',
      teacherName,
      userId,
      roleTarget: 'GURU',
      actionType: 'CORRECTION',
      actionDate: dateStr,
      actionTargetId: userId,
      actionUrl: '/?tab=BERANDA&openCorrection=true',
    });

    if (userId) {
      this.triggerServerWebPush({
        targetUserId: userId,
        title: `⚠️ Presensi Belum Tercatat: ${dateStr}`,
        body: `Bapak/Ibu ${teacherName}, Anda belum tercatat presensi pada tanggal ${dateStr}. Segera ajukan Koreksi Absen.`,
        tag: `missing_att_${userId}_${dateStr}`,
        url: '/?tab=BERANDA&openCorrection=true',
      }).catch(() => {});
    }
  }

  /**
   * Helper: Trigger Notifikasi Ringkasan Guru Belum Absen untuk Admin / Kepsek
   */
  public notifyAdminMissingAttendanceSummary(unabsentedCount: number, dateStr: string) {
    this.sendNativeNotification({
      id: `notif_unabsented_summary_${dateStr}`,
      title: `⚠️ ${unabsentedCount} Guru Belum Presensi: ${dateStr}`,
      body: `Terdapat ${unabsentedCount} guru yang belum tercatat presensi pada ${dateStr}. Ketuk untuk memeriksa dan melakukan koreksi manual.`,
      type: 'SYSTEM',
      roleTarget: 'ADMIN',
      actionType: 'NAVIGATE_TAB',
      actionDate: dateStr,
      actionUrl: '/?tab=ATTENDANCE_TRACKING',
    });

    this.triggerServerWebPush({
      targetRoles: ['ADMIN', 'KEPSEK'],
      title: `⚠️ ${unabsentedCount} Guru Belum Presensi: ${dateStr}`,
      body: `Terdapat ${unabsentedCount} guru yang belum tercatat presensi pada ${dateStr}.`,
      tag: `unabsented_summary_${dateStr}`,
      url: '/?tab=ATTENDANCE_TRACKING',
    }).catch(() => {});
  }

  /**
   * Dapatkan Jam Target Pulang berdasarkan hari (Senin-Kamis 13.00, Jumat 11.00)
   */
  public getCheckoutTargetTimeForDate(date: Date = new Date()): { hours: number; minutes: number; label: string } {
    const dayOfWeek = date.getDay(); // 0 = Sun, 1 = Mon, ..., 5 = Fri, 6 = Sat
    let settings = null;
    try {
      settings = useSettingsStore.getState().settings;
    } catch {
      // ignore
    }

    if (dayOfWeek === 5) {
      const timeStr = settings?.reminder_friday_checkout_time || settings?.friday_checkout_start || CONSTANTS.DEFAULTS.REMINDER_FRIDAY_CHECKOUT_TIME || '11:00';
      const [h, m] = timeStr.split(':').map((n) => parseInt(n, 10));
      const hours = isNaN(h) ? 11 : h;
      const minutes = isNaN(m) ? 0 : m;
      return {
        hours,
        minutes,
        label: `${String(hours).padStart(2, '0')}.${String(minutes).padStart(2, '0')} WIB (Jumat)`,
      };
    }

    const timeStr = settings?.reminder_checkout_time || settings?.work_checkout_start || CONSTANTS.DEFAULTS.REMINDER_CHECKOUT_TIME || '13:00';
    const [h, m] = timeStr.split(':').map((n) => parseInt(n, 10));
    const hours = isNaN(h) ? 13 : h;
    const minutes = isNaN(m) ? 0 : m;
    return {
      hours,
      minutes,
      label: `${String(hours).padStart(2, '0')}.${String(minutes).padStart(2, '0')} WIB (Senin - Kamis)`,
    };
  }

  /**
   * Dapatkan Jam Target Masuk Pagi dari Pengaturan Sistem (default 06.30 WIB)
   */
  public getCheckinTargetTimeForDate(_date: Date = new Date()): { hours: number; minutes: number; label: string } {
    let settings = null;
    try {
      settings = useSettingsStore.getState().settings;
    } catch {
      // ignore
    }
    const timeStr = settings?.reminder_checkin_time || CONSTANTS.DEFAULTS.REMINDER_CHECKIN_TIME || '06:30';
    const [h, m] = timeStr.split(':').map((n) => parseInt(n, 10));
    const hours = isNaN(h) ? 6 : h;
    const minutes = isNaN(m) ? 30 : m;
    return {
      hours,
      minutes,
      label: `${String(hours).padStart(2, '0')}.${String(minutes).padStart(2, '0')} WIB`,
    };
  }

  /**
   * Dapatkan Waktu Peringatan 1 Jam Sebelum Pulang (Dihitung 1 jam sebelum jam kepulangan resmi)
   */
  public getEarlyCheckoutTargetTimeForDate(date: Date = new Date()): {
    hours: number;
    minutes: number;
    departureLabel: string;
    label: string;
  } {
    const target = this.getCheckoutTargetTimeForDate(date);
    const earlyHours = (target.hours - 1 + 24) % 24;
    const earlyMinutes = target.minutes;
    const earlyTimeStr = `${String(earlyHours).padStart(2, '0')}.${String(earlyMinutes).padStart(2, '0')} WIB`;
    const departureStr = `${String(target.hours).padStart(2, '0')}.${String(target.minutes).padStart(2, '0')} WIB`;

    return {
      hours: earlyHours,
      minutes: earlyMinutes,
      departureLabel: departureStr,
      label: `${earlyTimeStr} (1 Jam Menuju Kepulangan ${departureStr})`,
    };
  }

  public isEarlyCheckoutReminderFiredToday(userId?: string): boolean {
    if (typeof window === 'undefined') return false;
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    const key = `smart_absensi_early_checkout_fired_${userId || 'guest'}_${todayStr}`;
    return localStorage.getItem(key) === '1';
  }

  /**
   * Menjadwalkan Automatic Local Push Notification & PWA Alarm Presensi Pulang
   * Termasuk:
   * 1. Pengingat H-1 Jam (12.00 WIB Sen-Kam / 10.00 WIB Jum) - Peringatan 1x
   * 2. Pengingat Tepat Jam Pulang (13.00 WIB Sen-Kam / 11.00 WIB Jum)
   */
  public scheduleCheckoutReminder(teacherName: string, userId?: string) {
    let settings = null;
    try {
      settings = useSettingsStore.getState().settings;
    } catch {
      // ignore
    }
    if (settings?.reminder_checkout_enabled === false) {
      return;
    }

    const now = new Date();
    const dayOfWeek = now.getDay();
    if (dayOfWeek === 0 || dayOfWeek === 6) return; // Akhir pekan libur

    const todayStr = getTodayDateInJakarta(now);

    // ──────── 1. PENGINGAT 1 JAM SEBELUM JAM PULANG (PERINGATAN 1X) ────────
    const earlyInfo = this.getEarlyCheckoutTargetTimeForDate(now);
    const earlyTargetTime = new Date();
    earlyTargetTime.setHours(earlyInfo.hours, earlyInfo.minutes, 0, 0);

    const earlyDelayMs = earlyTargetTime.getTime() - now.getTime();
    const earlyStorageKey = `smart_absensi_early_checkout_fired_${userId || 'guest'}_${todayStr}`;
    const alreadyFiredEarly = typeof window !== 'undefined' && localStorage.getItem(earlyStorageKey) === '1';

    if (this.activeEarlyCheckoutTimer) {
      clearTimeout(this.activeEarlyCheckoutTimer);
      this.activeEarlyCheckoutTimer = null;
    }

    const isEarlyEnabled = settings?.reminder_early_checkout_enabled !== false;
    if (!alreadyFiredEarly && isEarlyEnabled) {
      const fireEarlyReminder = () => {
        if (typeof window !== 'undefined' && localStorage.getItem(earlyStorageKey) === '1') {
          return;
        }
        if (typeof window !== 'undefined') {
          localStorage.setItem(earlyStorageKey, '1');
        }
        const notifTitle = '⏰ Pengingat 1 Jam Menuju Waktu Pulang!';
        const notifBody = `Bapak/Ibu ${teacherName}, 1 jam lagi jam kepulangan resmi (${earlyInfo.departureLabel}) tiba. Pastikan Anda tidak lupa melakukan presensi pulang sebelum meninggalkan sekolah.`;

        this.sendNativeNotification({
          title: notifTitle,
          body: notifBody,
          type: 'CHECK_OUT',
          teacherName,
          userId,
          roleTarget: 'GURU',
          actionUrl: '/?tab=BERANDA',
        });
      };

      if (earlyDelayMs <= 0) {
        // Jika check-in dilakukan saat sudah memasuki window H-1 jam (misal jam 12:15 WIB), kirim peringatan 1x
        const departureInfo = this.getCheckoutTargetTimeForDate(now);
        const departureTime = new Date();
        departureTime.setHours(departureInfo.hours, departureInfo.minutes, 0, 0);
        if (now.getTime() < departureTime.getTime()) {
          fireEarlyReminder();
        }
      } else {
        this.activeEarlyCheckoutTimer = setTimeout(fireEarlyReminder, earlyDelayMs);
      }
    }

    // ──────── 2. PENGINGAT TEPAT WAKTU PULANG (13.00 / 11.00 WIB) ────────
    const checkoutStorageKey = `smart_absensi_checkout_fired_${userId || 'guest'}_${todayStr}`;
    const alreadyFiredCheckout = typeof window !== 'undefined' && localStorage.getItem(checkoutStorageKey) === '1';
    if (alreadyFiredCheckout) {
      return;
    }

    const targetInfo = this.getCheckoutTargetTimeForDate(now);
    const targetTime = new Date();
    targetTime.setHours(targetInfo.hours, targetInfo.minutes, 0, 0);

    const delayMs = targetTime.getTime() - now.getTime();
    // Jika waktu kepulangan hari ini sudah lewat saat presensi masuk, jangan tembakkan alarm
    if (delayMs <= 0) {
      return;
    }

    const notifTitle = '🔔 Waktu Pulang Sekolah Tiba!';
    const notifBody = `Waktu Pulang Sekolah Tiba! Bapak/Ibu ${teacherName}, jangan lupa scan QR / Absen Pulang sebelum meninggalkan area sekolah.`;

    // 1. Send schedule message to PWA Service Worker
    pwaService.scheduleAttendanceReminder(notifTitle, notifBody, delayMs, 'checkout-reminder');

    // 2. Clear previous active window timer & setup new one
    if (this.activeCheckoutTimer) {
      clearTimeout(this.activeCheckoutTimer);
      this.activeCheckoutTimer = null;
    }

    const fireReminder = () => {
      this.activeCheckoutTimer = null;
      if (typeof window !== 'undefined' && localStorage.getItem(checkoutStorageKey) === '1') {
        return;
      }
      if (typeof window !== 'undefined') {
        localStorage.setItem(checkoutStorageKey, '1');
      }
      this.sendNativeNotification({
        title: notifTitle,
        body: notifBody,
        type: 'CHECK_OUT',
        teacherName,
        userId,
        roleTarget: 'GURU',
        actionUrl: '/?tab=BERANDA',
      });
      this.saveCheckoutReminderState({ teacherName, userId, dateStr: todayStr, isFired: true });
    };

    this.activeCheckoutTimer = setTimeout(fireReminder, delayMs);
    this.saveCheckoutReminderState({
      teacherName,
      userId,
      dateStr: todayStr,
      isFired: false,
      targetTimeIso: targetTime.toISOString(),
    });
  }

  /**
   * Membatalkan Alarm / Pengingat Pulang setelah Guru berhasil melakukan Absen Pulang
   */

  /**
   * Menjadwalkan Pengingat Presensi Masuk Pagi (default 06:30 WIB)
   */
  public scheduleCheckinReminder(teacherName: string, userId?: string) {
    const now = new Date();
    const dayOfWeek = now.getDay();
    if (dayOfWeek === 0 || dayOfWeek === 6) return; // Akhir pekan libur

    let settings = null;
    try {
      settings = useSettingsStore.getState().settings;
    } catch {
      // ignore
    }
    if (settings?.reminder_checkin_enabled === false) return;

    const todayStr = getTodayDateInJakarta(now);
    const storageKey = `smart_absensi_checkin_reminder_fired_${userId || 'guest'}_${todayStr}`;
    if (typeof window !== 'undefined' && localStorage.getItem(storageKey) === '1') return;

    const checkinInfo = this.getCheckinTargetTimeForDate(now);
    const targetTime = new Date();
    targetTime.setHours(checkinInfo.hours, checkinInfo.minutes, 0, 0);

    const delayMs = targetTime.getTime() - now.getTime();
    if (delayMs <= 0) return;

    if (this.activeCheckinTimer) {
      clearTimeout(this.activeCheckinTimer);
      this.activeCheckinTimer = null;
    }

    const notifTitle = '⏰ Pengingat Presensi Masuk Pagi';
    const notifBody = `Selamat pagi Bapak/Ibu ${teacherName}! Pengingat presensi masuk pagi (${checkinInfo.label}). Jangan lupa scan QR masuk sebelum batas toleransi.`;

    pwaService.scheduleAttendanceReminder(notifTitle, notifBody, delayMs, 'checkin-reminder');
    this.activeCheckinTimer = setTimeout(() => {
      this.activeCheckinTimer = null;
      if (typeof window !== 'undefined' && localStorage.getItem(storageKey) === '1') return;
      if (typeof window !== 'undefined') {
        localStorage.setItem(storageKey, '1');
      }
      this.sendNativeNotification({
        title: notifTitle,
        body: notifBody,
        type: 'CHECK_IN',
        teacherName,
        userId,
        roleTarget: 'GURU',
        actionUrl: '/?tab=BERANDA',
      });
    }, delayMs);
  }

  public cancelScheduledCheckoutReminder() {
    if (this.activeCheckinTimer) {
      clearTimeout(this.activeCheckinTimer);
      this.activeCheckinTimer = null;
    }
    if (this.activeEarlyCheckoutTimer) {
      clearTimeout(this.activeEarlyCheckoutTimer);
      this.activeEarlyCheckoutTimer = null;
    }
    if (this.activeCheckoutTimer) {
      clearTimeout(this.activeCheckoutTimer);
      this.activeCheckoutTimer = null;
    }
    if (typeof window !== 'undefined') {
      localStorage.removeItem('smart_absensi_scheduled_checkout_reminder');
    }
  }

  /**
   * Helper internal menyimpan state reminder ke localStorage
   */
  private saveCheckoutReminderState(data: { teacherName: string; userId?: string; dateStr: string; isFired: boolean; targetTimeIso?: string }) {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem('smart_absensi_scheduled_checkout_reminder', JSON.stringify(data));
    } catch (e) {
      console.warn('Failed to save checkout reminder state:', e);
    }
  }

  /**
   * Helper: Trigger Notifikasi Keputusan Izin untuk Guru
   */
  public notifyLeaveDecision(teacherName: string, decision: 'APPROVED' | 'REJECTED', leaveType: string, userId?: string) {
    const isApproved = decision === 'APPROVED';
    this.sendNativeNotification({
      title: isApproved ? `✅ Pengajuan ${leaveType} Disetujui` : `❌ Pengajuan ${leaveType} Ditolak`,
      body: `Permohonan ${leaveType} Anda telah ${isApproved ? 'disetujui' : 'ditolak'} oleh Kepsek/Admin.`,
      type: 'LEAVE_REQUEST',
      teacherName,
      userId,
      roleTarget: 'GURU',
      actionUrl: '/?tab=LEAVES',
    });

    if (userId) {
      this.triggerServerWebPush({
        targetUserId: userId,
        title: isApproved ? `✅ Pengajuan ${leaveType} Disetujui` : `❌ Pengajuan ${leaveType} Ditolak`,
        body: `Permohonan ${leaveType} Anda telah ${isApproved ? 'disetujui' : 'ditolak'} oleh Kepsek/Admin.`,
        tag: `leave_decision_${userId}_${Date.now()}`,
        url: '/?tab=LEAVES',
      }).catch(() => {});
    }
  }
}

export const NotificationService = new NotificationPermissionService();
