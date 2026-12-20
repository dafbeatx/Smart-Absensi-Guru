import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Bell,
  BellOff,
  Check,
  Settings,
  AlertTriangle,
  Camera,
  Clock,
  FileText,
  Pencil,
  ClipboardList,
  ArrowRight,
  ArrowLeft,
  X,
} from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { ProviderFactory } from '../../providers/provider-factory';
import { SoundService } from '../../services/audio.service';
import { NotificationService } from '../../services/notification-permission.service';
import type { AttendanceRecord, LeaveRequest, UserProfile } from '../../types/database.types';
import { isDateOffDay, getTodayDateInJakarta, getPaydayReminderInfo } from '../../utils/time.utils';
import { sanitizeNotificationActionUrl } from '../../utils/notification-sanitize.utils';

export interface DynamicNotificationItem {
  id: string;
  category: 'MY_STATUS' | 'TEACHER_SCAN' | 'LEAVE_REQUEST' | 'SYSTEM_ALERT';
  title: string;
  message: string;
  time: string;
  badgeType: 'ALERT' | 'SUCCESS' | 'INFO' | 'WARNING';
  isRead: boolean;
  actionType?: 'CORRECTION' | 'NAVIGATE_TAB' | 'INFO';
  actionDate?: string;
  actionTeacherId?: string;
  actionUrl?: string;
}

export interface NotificationBellDropdownProps {
  className?: string;
  onOpenCorrectionModal?: (teacher?: UserProfile, date?: string) => void;
  onNavigateTab?: (tabId: string) => void;
  onOpenPreferences?: () => void;
}

export const NotificationBellDropdown: React.FC<NotificationBellDropdownProps> = ({
  className = '',
  onOpenCorrectionModal,
  onNavigateTab,
  onOpenPreferences,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'MY_STATUS' | 'TEACHER_SCAN' | 'ALERTS' | 'HISTORY'>('ALL');
  const [notifications, setNotifications] = useState<DynamicNotificationItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [syncingIds, setSyncingIds] = useState<Set<string>>(new Set());
  const [failedIds, setFailedIds] = useState<Set<string>>(new Set());

  const { user, token } = useAuthStore();
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [logoError, setLogoError] = useState(false);

  // Sync readIds directly from NotificationService as Single Source of Truth
  const [readIds, setReadIds] = useState<Set<string>>(() =>
    NotificationService.getReadNotificationIds(user?.id)
  );

  // Keep track of known unread IDs to prevent repeated audio chimes on polling
  const prevUnreadIdsRef = useRef<Set<string>>(new Set());
  const isInitialMountRef = useRef<boolean>(true);

  // Sync readIds whenever storage / read event fires
  const syncReadIdsFromService = useCallback(() => {
    const freshSet = NotificationService.getReadNotificationIds(user?.id);
    setReadIds(freshSet);
    setNotifications((prev) =>
      prev.map((n) => ({
        ...n,
        isRead: freshSet.has(n.id),
      }))
    );
  }, [user?.id]);

  useEffect(() => {
    syncReadIdsFromService();

    const handleStorageReadSync = (e: StorageEvent) => {
      if (e.key && !e.key.includes('notif')) return;
      syncReadIdsFromService();
    };
    window.addEventListener('smart_absensi_notifications_read_updated', syncReadIdsFromService);
    window.addEventListener('storage', handleStorageReadSync);
    return () => {
      window.removeEventListener('smart_absensi_notifications_read_updated', syncReadIdsFromService);
      window.removeEventListener('storage', handleStorageReadSync);
    };
  }, [syncReadIdsFromService]);

  const loadNotifications = useCallback(async (forceRefresh = false) => {
    if (!user) return;
    setIsLoading(true);

    try {
      const provider = ProviderFactory.getProvider();
      const authToken = token || 'MOCK_TOKEN';
      const items: DynamicNotificationItem[] = [];
      const currentReadSet = NotificationService.getReadNotificationIds(user.id);
      const todayIso = getTodayDateInJakarta();

      // 1. STATUS ABSEN SAYA (OPERATIONAL)
      const myTodayAtt = await provider.getTodayAttendance(user.id, authToken).catch(() => null);

      // Verifikasi apakah guru memiliki izin / cuti / sakit / dinas luar / koreksi hari ini
      const myLeaves: LeaveRequest[] = await provider.getUserLeaves(user.id, authToken).catch(() => []);
      const activeLeaveToday = myLeaves.find((l) => {
        const isApprovedOrPending =
          l.approval_status === 'APPROVED' ||
          l.approval_status === 'PENDING' ||
          (l as any).status === 'APPROVED' ||
          (l as any).status === 'PENDING';
        return isApprovedOrPending && l.start_date <= todayIso && todayIso <= l.end_date;
      });

      // Cek draft koreksi lokal
      let localPendingCorrection: any = null;
      if (typeof localStorage !== 'undefined') {
        try {
          const raw = localStorage.getItem(`smart_absensi_pending_correction_${user.id}_${todayIso}`);
          if (raw) localPendingCorrection = JSON.parse(raw);
        } catch {}
      }

      const sysSettings = useSettingsStore.getState().settings || (await provider.getSettings().catch(() => null));
      const offCheckToday = isDateOffDay(todayIso, sysSettings);
      const myStatusNotifId = `notif_my_status_${user.id}_${todayIso}`;

      if (offCheckToday.isOff) {
        items.push({
          id: myStatusNotifId,
          category: 'MY_STATUS',
          title: '🏖️ Libur Sekolah Hari Ini',
          message: `Hari ini (${offCheckToday.reason || 'Akhir Pekan / Hari Libur'}) tidak ada kewajiban presensi sekolah. Selamat beristirahat!`,
          time: 'Hari ini',
          badgeType: 'INFO',
          isRead: currentReadSet.has(myStatusNotifId),
        });
      } else if (activeLeaveToday || localPendingCorrection) {
        const leave = activeLeaveToday;
        const isCorrection = leave?.leave_type === 'KOREKSI_ABSEN' || Boolean(localPendingCorrection);
        const isPending = !leave || leave.approval_status === 'PENDING' || Boolean(localPendingCorrection);
        const lType = isCorrection
          ? 'Koreksi Absen'
          : leave?.leave_type === 'SAKIT'
          ? 'Sakit'
          : leave?.leave_type === 'CUTI'
          ? 'Cuti'
          : leave?.leave_type === 'DINAS_LUAR'
          ? 'Dinas Luar'
          : 'Izin';

        items.push({
          id: myStatusNotifId,
          category: 'MY_STATUS',
          title: isPending ? `⏳ ${lType} Sedang Diproses` : `✅ Status Kehadiran: ${lType}`,
          message: isPending
            ? `Pengajuan ${lType} Anda untuk hari ini (${todayIso}) telah terkirim dan sedang menunggu verifikasi Admin / Kepala Sekolah.`
            : `Status kehadiran Anda hari ini tercatat sebagai ${lType} resmi (Telah Disetujui).`,
          time: 'Hari ini',
          badgeType: isPending ? 'WARNING' : 'SUCCESS',
          isRead: currentReadSet.has(myStatusNotifId),
          actionType: isPending ? 'NAVIGATE_TAB' : undefined,
          actionDate: todayIso,
        });
      } else if (!myTodayAtt || myTodayAtt.status === 'BELUM_ABSEN' || !myTodayAtt.check_in_time) {
        items.push({
          id: myStatusNotifId,
          category: 'MY_STATUS',
          title: '⚠️ Status Presensi Anda Hari Ini',
          message: `Halo ${user.full_name}, Anda BELUM melakukan presensi masuk hari ini. Batas waktu tepat waktu adalah pukul 07:30 WIB.`,
          time: 'Hari ini',
          badgeType: 'ALERT',
          isRead: currentReadSet.has(myStatusNotifId),
          actionType: 'CORRECTION',
          actionDate: todayIso,
        });
      } else {
        const isLeaveStatus = ['IZIN', 'SAKIT', 'CUTI', 'DINAS_LUAR'].includes(myTodayAtt.status);
        if (isLeaveStatus) {
          items.push({
            id: myStatusNotifId,
            category: 'MY_STATUS',
            title: `✅ Status Kehadiran: ${myTodayAtt.status}`,
            message: `Status kehadiran Anda hari ini tercatat resmi sebagai ${myTodayAtt.status}.`,
            time: 'Hari ini',
            badgeType: 'SUCCESS',
            isRead: currentReadSet.has(myStatusNotifId),
          });
        } else {
          const statusText = myTodayAtt.status === 'TERLAMBAT' ? 'Terlambat' : 'Tepat Waktu';
          const checkInTimeClean = myTodayAtt.check_in_time
            ? myTodayAtt.check_in_time.substring(0, 5) + ' WIB'
            : 'Tercatat';
          items.push({
            id: myStatusNotifId,
            category: 'MY_STATUS',
            title: '✅ Status Presensi Anda Hari Ini',
            message: `Presensi Masuk Anda tercatat pada jam ${checkInTimeClean} (${statusText}).`,
            time: checkInTimeClean,
            badgeType: 'SUCCESS',
            isRead: currentReadSet.has(myStatusNotifId),
          });
        }
      }

      // 2. PRESENSI GURU TERKINI & ACTIVE ALERTS (FOR ADMIN / KEPSEK / OPERATOR)
      if (user.role === 'GURU' || user.role === 'ADMIN' || user.role === 'OPERATOR' || user.role === 'KEPSEK') {
        let allTeachers: UserProfile[] = [];
        try {
          const cached = localStorage.getItem('smart_absensi_teachers');
          if (cached) {
            allTeachers = JSON.parse(cached);
          }
        } catch {
          // ignore cache parse error
        }
        if (!Array.isArray(allTeachers) || allTeachers.length === 0) {
          allTeachers = await provider.getAllUsers(authToken).catch(() => []);
        }

        const todayAttendanceList: AttendanceRecord[] = await provider
          .getDailyAttendance(todayIso, authToken)
          .catch(() => []);

        // Add recent teacher attendance logs
        todayAttendanceList.slice(0, 8).forEach((att) => {
          const teacher = allTeachers.find((t) => t.id === att.user_id);
          const teacherName = teacher?.full_name || 'Guru Sekolah';
          const timeClean = att.check_in_time
            ? att.check_in_time.substring(0, 5) + ' WIB'
            : 'Hari ini';
          const isLate = att.status === 'TERLAMBAT';
          const cleanTimeKey = (att.check_in_time || 'in').replace(/[^0-9]/g, '');
          const attNotifId = `notif_scan_${att.user_id}_${todayIso}_${cleanTimeKey}`;

          items.push({
            id: attNotifId,
            category: 'TEACHER_SCAN',
            title: isLate ? '📷 Presensi Guru (Terlambat)' : '📷 Presensi Guru Masuk',
            message: `${teacherName} telah melakukan absen masuk jam ${timeClean} [${att.status}].`,
            time: timeClean,
            badgeType: isLate ? 'WARNING' : 'INFO',
            isRead: currentReadSet.has(attNotifId),
          });
        });

        // Add active alert if teachers haven't absented yet (Skip on Off-Days / Weekends)
        const sysSettings = useSettingsStore.getState().settings || (await provider.getSettings().catch(() => null));
        const offCheck = isDateOffDay(new Date(), sysSettings);

        const isLeadershipRole =
          user.role === 'ADMIN' || user.role === 'OPERATOR' || user.role === 'KEPSEK';

        if (isLeadershipRole) {
          const todayLeaves: LeaveRequest[] = await provider.getAllLeaves(authToken).catch(() => []);
          const absentedUserIds = new Set(todayAttendanceList.map((a) => a.user_id));
          const excusedUserIds = new Set(
            todayLeaves
              .filter((l) => {
                const isApprovedOrPending =
                  l.approval_status === 'APPROVED' ||
                  l.approval_status === 'PENDING' ||
                  (l as any).status === 'APPROVED' ||
                  (l as any).status === 'PENDING';
                return isApprovedOrPending && l.start_date <= todayIso && todayIso <= l.end_date;
              })
              .map((l) => l.user_id)
          );

          const activeGuruTeachers = allTeachers.filter(
            (t) => t.is_active !== false && (t.role === 'GURU' || !t.role)
          );
          const unabsentedCount = offCheck.isOff
            ? 0
            : activeGuruTeachers.filter((t) => !absentedUserIds.has(t.id) && !excusedUserIds.has(t.id)).length;

          if (!offCheck.isOff && unabsentedCount > 0) {
            const unabsentNotifId = `alert_unabsented_${todayIso}`;

            items.push({
              id: unabsentNotifId,
              category: 'SYSTEM_ALERT',
              title: '🔔 Monitoring Presensi Guru Hari Ini',
              message: `Terdapat ${unabsentedCount} dari ${activeGuruTeachers.length} Guru/Staf yang belum melakukan absensi masuk hari ini.`,
              time: 'Realtime',
              badgeType: 'WARNING',
              isRead: currentReadSet.has(unabsentNotifId),
              actionType: 'NAVIGATE_TAB',
              actionDate: todayIso,
            });
          }

          // 3. LEAVE REQUESTS WAITING APPROVAL (derived from already fetched todayLeaves to avoid redundant DB query)
          const activePendingLeaves = todayLeaves.filter(
            (l) => l.approval_status === 'PENDING' || (l as any).status === 'PENDING'
          );

          if (activePendingLeaves.length > 0) {
            const pendingNotifId = `alert_pending_leaves_${todayIso}`;
            items.push({
              id: pendingNotifId,
              category: 'LEAVE_REQUEST',
              title: '📝 Permohonan Cuti / Izin Menunggu',
              message: `Terdapat ${activePendingLeaves.length} permohonan izin/cuti guru yang memerlukan persetujuan.`,
              time: 'Menunggu Review',
              badgeType: 'WARNING',
              isRead: currentReadSet.has(pendingNotifId),
              actionType: 'NAVIGATE_TAB',
              actionDate: todayIso,
            });
          }
        }
      }

      // Payday Notification (H-2, H-1, dan Hari H Tanggal 10)
      const paydayReminder = getPaydayReminderInfo(new Date(), user?.full_name);
      if (paydayReminder.isReminderActive) {
        const paydayBellId = `notif_payday_bell_${user?.id || 'user'}_${todayIso}_${paydayReminder.status}`;
        items.push({
          id: paydayBellId,
          category: 'SYSTEM_ALERT',
          title: paydayReminder.title,
          message: paydayReminder.message,
          time:
            paydayReminder.status === 'HARI_H'
              ? 'Hari Ini'
              : paydayReminder.status === 'H-1'
              ? 'Besok'
              : paydayReminder.status === 'H-2'
              ? '2 Hari Lagi'
              : '3 Hari Lagi',
          badgeType: paydayReminder.status === 'HARI_H' ? 'SUCCESS' : 'INFO',
          isRead: currentReadSet.has(paydayBellId),
          actionType: 'NAVIGATE_TAB',
          actionDate: todayIso,
        });
      }

      // 4. Real-time Cached Events & System Notifications
      const cachedNotifs = NotificationService.getCachedNotifications(user.id, user.role);
      cachedNotifs.forEach((cn) => {
        const cnId =
          cn.id ||
          `cn_${cn.type}_${cn.userId || cn.teacherName || ''}_${(cn.time || '').replace(/[^0-9]/g, '')}_${todayIso}`;

        items.push({
          id: cnId,
          category:
            cn.type === 'EVENT'
              ? 'SYSTEM_ALERT'
              : cn.type === 'LEAVE_REQUEST'
              ? 'LEAVE_REQUEST'
              : cn.type === 'CHECK_IN' || cn.type === 'CHECK_OUT'
              ? 'TEACHER_SCAN'
              : 'MY_STATUS',
          title: cn.title,
          message: cn.body,
          time: cn.time || 'Realtime',
          badgeType:
            cn.type === 'CHECK_IN' || cn.type === 'CHECK_OUT'
              ? 'SUCCESS'
              : cn.type === 'LEAVE_REQUEST'
              ? 'WARNING'
              : 'INFO',
          isRead: Boolean(cn.isRead) || currentReadSet.has(cnId),
          actionType: cn.actionType,
          actionDate: cn.actionDate,
          actionTeacherId: cn.actionTargetId,
        });
      });

      // 5. DB System Notifications from Provider (uses L1 TTL cache unless realtime push forces refresh)
      const dbNotifs = await provider.getNotifications(user.id, authToken, user.role, forceRefresh).catch(() => []);
      if (Array.isArray(dbNotifs)) {
        dbNotifs.forEach((dbItem) => {
          if (!dbItem || !dbItem.id) return;
          const badgeMap: Record<string, 'ALERT' | 'SUCCESS' | 'INFO' | 'WARNING'> = {
            ALERT: 'ALERT',
            SUCCESS: 'SUCCESS',
            WARNING: 'WARNING',
            INFO: 'INFO',
          };
          items.push({
            id: dbItem.id,
            category: 'SYSTEM_ALERT',
            title: dbItem.title || 'Notifikasi Sistem',
            message: dbItem.message || '',
            time: dbItem.created_at
              ? new Date(dbItem.created_at).toLocaleTimeString('id-ID', {
                  hour: '2-digit',
                  minute: '2-digit',
                }) + ' WIB'
              : 'Sistem',
            badgeType: badgeMap[dbItem.type] || 'INFO',
            isRead: Boolean(dbItem.is_read) || currentReadSet.has(dbItem.id),
            actionType: dbItem.action_type,
            actionDate: dbItem.action_date,
            actionTeacherId: dbItem.action_target_id,
            actionUrl: dbItem.action_url ? sanitizeNotificationActionUrl(dbItem.action_url, '/') : undefined,
          });
        });
      }

      // Deduplicate items by ID and Content Fingerprint (mencegah notifikasi berulang)
      const uniqueItems: DynamicNotificationItem[] = [];
      const seenIds = new Set<string>();
      const seenFingerprints = new Set<string>();

      items.forEach((item) => {
        const fingerprint = `${(item.title || '').trim()}::${(item.message || '').trim()}::${(item.time || '').trim()}`;
        if (!seenIds.has(item.id) && !seenFingerprints.has(fingerprint)) {
          seenIds.add(item.id);
          seenFingerprints.add(fingerprint);
          uniqueItems.push(item);
        }
      });

      // Priority Sort: Unread first, then severity (ALERT > WARNING > LEAVES > INFO > SUCCESS)
      uniqueItems.sort((a, b) => {
        const aUnread = !a.isRead && !currentReadSet.has(a.id) ? 1 : 0;
        const bUnread = !b.isRead && !currentReadSet.has(b.id) ? 1 : 0;
        if (aUnread !== bUnread) return bUnread - aUnread;

        const getScore = (item: DynamicNotificationItem) => {
          if (item.badgeType === 'ALERT') return 50;
          if (item.category === 'LEAVE_REQUEST') return 40;
          if (item.badgeType === 'WARNING') return 30;
          if (item.badgeType === 'INFO') return 20;
          return 10;
        };

        return getScore(b) - getScore(a);
      });

      setNotifications(uniqueItems);

      // Check for truly new unread items to play chime safely (skip on initial mount)
      const currentUnreadIds = new Set(
        uniqueItems.filter((n) => !n.isRead && !currentReadSet.has(n.id)).map((n) => n.id)
      );

      if (!isInitialMountRef.current) {
        let hasNewUnread = false;
        currentUnreadIds.forEach((id) => {
          if (!prevUnreadIdsRef.current.has(id)) {
            hasNewUnread = true;
          }
        });
        if (hasNewUnread && currentUnreadIds.size > 0) {
          SoundService.playNotificationChime();
        }
      } else {
        isInitialMountRef.current = false;
      }

      prevUnreadIdsRef.current = currentUnreadIds;
    } catch (err) {
      console.warn('Failed to load dynamic notification items:', err);
    } finally {
      setIsLoading(false);
    }
  }, [user, token]);

  // Setup relaxed periodic fallback (15 min) & real-time event listeners
  useEffect(() => {
    loadNotifications(false);

    // Relaxed fallback timer every 15 minutes (900,000ms), active only when document is visible
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        loadNotifications(false);
      }
    }, 900000);

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const handleRealtimeUpdate = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        // Respect SupabaseProvider L1 TTL caches: real DB notification/attendance/leave mutations
        // already invalidate the matching cache slice prior to emitting events.
        loadNotifications(false);
      }, 2000);
    };

    let lastVisibilitySync = Date.now();
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        const now = Date.now();
        // Cooldown: at least 10 minutes (600,000ms) between visibility refetches
        if (now - lastVisibilitySync > 600000) {
          lastVisibilitySync = now;
          loadNotifications(false);
        }
      }
    };

    // Supabase Realtime subscription via service
    let unsubRealtime = () => {};
    if (user?.id) {
      unsubRealtime = NotificationService.subscribeRealtime(user.id, (ev) => {
        if (ev?.table === 'notification_reads' || ev?.eventType === 'READ') {
          syncReadIdsFromService();
          return;
        }
        handleRealtimeUpdate();
      });
    }

    window.addEventListener('smart_absensi_scanned', handleRealtimeUpdate);
    window.addEventListener('smart_absensi_records_updated', handleRealtimeUpdate);
    window.addEventListener('smart_absensi_leave_updated', handleRealtimeUpdate);
    window.addEventListener('smart_absensi_notification_pushed', handleRealtimeUpdate);
    window.addEventListener('smart_absensi_notifications_updated', handleRealtimeUpdate);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      clearInterval(interval);
      unsubRealtime();
      window.removeEventListener('smart_absensi_scanned', handleRealtimeUpdate);
      window.removeEventListener('smart_absensi_records_updated', handleRealtimeUpdate);
      window.removeEventListener('smart_absensi_leave_updated', handleRealtimeUpdate);
      window.removeEventListener('smart_absensi_notification_pushed', handleRealtimeUpdate);
      window.removeEventListener('smart_absensi_notifications_updated', handleRealtimeUpdate);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [loadNotifications, syncReadIdsFromService, user?.id]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      const timer = setTimeout(() => {
        document.addEventListener('click', handleClickOutside);
      }, 0);
      return () => {
        clearTimeout(timer);
        document.removeEventListener('click', handleClickOutside);
      };
    }
  }, [isOpen]);

  const unreadCount = notifications.filter((n) => !n.isRead && !readIds.has(n.id)).length;

  const markItemAsRead = useCallback(async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!user) return;

    // 1. Immediately update local state optimistically
    setReadIds((prev) => new Set([...prev, id]));
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );

    // 2. Persist to service & localStorage
    NotificationService.markIdAsRead(user.id, id);

    // 3. Mark syncing state
    setSyncingIds((prev) => new Set([...prev, id]));
    setFailedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });

    try {
      const provider = ProviderFactory.getProvider();
      const authToken = token || 'MOCK_TOKEN';
      const res = await provider.markNotificationAsRead({
        notification_id: id,
        user_id: user.id,
      }, authToken);

      setSyncingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });

      const isSynced = typeof res === 'object' ? res.synced : Boolean(res);
      if (!isSynced) {
        NotificationService.queuePendingRead(user.id, id);
        setFailedIds((prev) => new Set([...prev, id]));
      }
    } catch {
      NotificationService.queuePendingRead(user.id, id);
      setSyncingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      setFailedIds((prev) => new Set([...prev, id]));
    }
  }, [user, token]);

  const handleMarkAllAsRead = useCallback(async () => {
    if (!user) return;
    const allUnreadIds = notifications
      .filter((n) => !n.isRead && !readIds.has(n.id))
      .map((n) => n.id);

    if (allUnreadIds.length === 0) return;

    // 1. Immediately update local state optimistically
    setReadIds((prev) => {
      const updated = new Set(prev);
      allUnreadIds.forEach((id) => updated.add(id));
      return updated;
    });

    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));

    // 2. Persist to service & localStorage
    NotificationService.markAllIdsAsRead(user.id, allUnreadIds);

    allUnreadIds.forEach((id) => {
      setSyncingIds((prev) => new Set([...prev, id]));
    });

    try {
      const provider = ProviderFactory.getProvider();
      const authToken = token || 'MOCK_TOKEN';
      const res = await provider.markNotificationsAsRead({
        notification_ids: allUnreadIds,
        user_id: user.id,
      }, authToken);

      setSyncingIds((prev) => {
        const next = new Set(prev);
        allUnreadIds.forEach((id) => next.delete(id));
        return next;
      });

      const isSynced = typeof res === 'object' ? res.synced : Boolean(res);
      if (!isSynced) {
        allUnreadIds.forEach((id) => NotificationService.queuePendingRead(user.id, id));
        setFailedIds((prev) => {
          const next = new Set(prev);
          allUnreadIds.forEach((id) => next.add(id));
          return next;
        });
      }
    } catch {
      allUnreadIds.forEach((id) => NotificationService.queuePendingRead(user.id, id));
      setSyncingIds((prev) => {
        const next = new Set(prev);
        allUnreadIds.forEach((id) => next.delete(id));
        return next;
      });
      setFailedIds((prev) => {
        const next = new Set(prev);
        allUnreadIds.forEach((id) => next.add(id));
        return next;
      });
    }
  }, [notifications, readIds, user, token]);

  const handleNotificationClick = (item: DynamicNotificationItem) => {
    markItemAsRead(item.id);

    // Direct redirection based on notification payload
    if (item.actionType === 'CORRECTION' && onOpenCorrectionModal) {
      onOpenCorrectionModal(undefined, item.actionDate);
      setIsOpen(false);
    } else if (item.actionUrl && item.actionUrl !== '/' && onNavigateTab) {
      const safeUrl = sanitizeNotificationActionUrl(item.actionUrl, '/');
      try {
        const parsed = new URL(safeUrl, 'https://localhost');
        const tab = parsed.searchParams.get('tab');
        if (tab) {
          onNavigateTab(tab);
          setIsOpen(false);
          return;
        }
      } catch {
        // ignore URL parse error
      }
      setIsOpen(false);
    } else if (item.actionType === 'NAVIGATE_TAB' && onNavigateTab) {
      if (item.category === 'LEAVE_REQUEST') {
        onNavigateTab('LEAVES');
      } else if (
        item.category === 'SYSTEM_ALERT' ||
        item.title.includes('Monitoring') ||
        item.title.includes('Belum Presensi')
      ) {
        onNavigateTab(user?.role === 'KEPSEK' ? 'UNABSENTED' : 'ATTENDANCE_TRACKING');
      }
      setIsOpen(false);
    } else if (
      (item.title.includes('Belum Melakukan') ||
        item.title.includes('Belum Presensi') ||
        item.title.includes('Belum Tercatat') ||
        item.title.includes('Status Presensi Anda')) &&
      onOpenCorrectionModal
    ) {
      onOpenCorrectionModal(undefined, item.actionDate);
      setIsOpen(false);
    }
  };

  const filteredNotifications = notifications.filter((n) => {
    const isRead = n.isRead || readIds.has(n.id);
    if (activeFilter === 'HISTORY') return isRead;
    if (activeFilter === 'MY_STATUS') return n.category === 'MY_STATUS';
    if (activeFilter === 'TEACHER_SCAN') return n.category === 'TEACHER_SCAN';
    if (activeFilter === 'ALERTS') return n.category === 'LEAVE_REQUEST' || n.category === 'SYSTEM_ALERT';
    return true;
  });

  return (
    <div className={`relative ${className}`} ref={dropdownRef}>
      {/* Bell Button with Active Pulsing Badge */}
      <button
        type="button"
        onClick={() => {
          setIsOpen(!isOpen);
          if (!isOpen) loadNotifications();
        }}
        className="relative min-w-11 min-h-11 p-2 text-slate-600 hover:text-[#023246] hover:bg-slate-100 rounded-xl transition-all cursor-pointer active:scale-95 flex items-center justify-center"
        aria-label="Pusat Notifikasi Presensi"
        aria-haspopup="true"
        aria-expanded={isOpen}
        title="Pusat Notifikasi Presensi"
      >
        <Bell
          className={`w-5 h-5 transition-transform ${
            unreadCount > 0 ? 'text-amber-600' : 'text-slate-700'
          }`}
        />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 px-1.5 py-0.2 text-[9px] font-black bg-red-600 text-white rounded-full min-w-4 text-center ring-2 ring-white shadow-xs">
            {unreadCount}
          </span>
        )}
      </button>

      {/* Notification Panel: 100dvh Full-Screen Sheet on Mobile (< md), Anchored Popover on Desktop (md+) */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 h-dvh w-full md:h-auto md:inset-auto md:right-0 md:mt-2 md:w-96 bg-white md:rounded-2xl shadow-2xl border-0 md:border md:border-slate-200 overflow-hidden flex flex-col text-slate-800"
          role="dialog"
          aria-modal="true"
          aria-label="Pusat Notifikasi Presensi"
        >
          {/* 1. Sticky Header */}
          <div className="h-14 sm:h-auto bg-[#023246] text-white px-4 py-3 md:p-4 flex items-center justify-between gap-2 shrink-0 pt-[max(10px,env(safe-area-inset-top))] md:pt-4">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Tutup panel notifikasi"
                className="md:hidden w-10 h-10 rounded-xl flex items-center justify-center text-slate-200 hover:bg-white/10 cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="w-8 h-8 rounded-xl bg-white/10 p-1 flex items-center justify-center shrink-0 border border-white/20 shadow-xs overflow-hidden">
                {!logoError ? (
                  <img
                    src="/school-logo.png"
                    alt="Logo Sekolah"
                    className="w-full h-full object-contain"
                    onError={() => setLogoError(true)}
                  />
                ) : (
                  <Bell className="w-4 h-4 text-emerald-300" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h3 className="font-extrabold text-sm tracking-tight truncate text-white">Notifikasi Presensi</h3>
                  {unreadCount > 0 ? (
                    <span className="px-1.5 py-0.5 bg-red-500 text-white text-[9px] font-black rounded-full">
                      {unreadCount} Baru
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 bg-emerald-500 text-white text-[9px] font-black rounded-full inline-flex items-center gap-0.5">
                      <Check className="w-2.5 h-2.5" />
                      <span>Semua Dibaca</span>
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-slate-300 truncate">Update Aktivitas &amp; Status Presensi Realtime</p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllAsRead}
                  className="min-h-9 text-[10px] bg-white/10 hover:bg-white/20 text-emerald-300 font-extrabold px-2.5 py-1 rounded-lg transition-all cursor-pointer border border-emerald-400/40 active:scale-95 inline-flex items-center gap-1"
                >
                  <Check className="w-3 h-3" />
                  <span>Dibaca</span>
                </button>
              )}
              {onOpenPreferences && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onOpenPreferences();
                  }}
                  className="w-9 h-9 flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
                  title="Pengaturan Notifikasi & Suara"
                  aria-label="Buka Pengaturan Notifikasi & Suara"
                >
                  <Settings className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Tutup dropdown notifikasi"
                className="hidden md:flex w-8 h-8 items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="bg-slate-50 border-b border-slate-200 p-2 flex gap-1.5 overflow-x-auto text-[11px] no-scrollbar shrink-0">
            <button
              type="button"
              onClick={() => setActiveFilter('ALL')}
              className={`min-h-9 px-3 py-1 rounded-full font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeFilter === 'ALL'
                  ? 'bg-[#0D7A5F] text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Semua ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('MY_STATUS')}
              className={`min-h-9 px-3 py-1 rounded-full font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeFilter === 'MY_STATUS'
                  ? 'bg-[#0D7A5F] text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Status Operasional
            </button>
            {(user?.role === 'ADMIN' || user?.role === 'OPERATOR' || user?.role === 'KEPSEK') && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveFilter('TEACHER_SCAN')}
                  className={`min-h-9 px-3 py-1 rounded-full font-bold transition-all cursor-pointer whitespace-nowrap ${
                    activeFilter === 'TEACHER_SCAN'
                      ? 'bg-[#0D7A5F] text-white shadow-xs'
                      : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  Presensi Guru
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFilter('ALERTS')}
                  className={`min-h-9 px-3 py-1 rounded-full font-bold transition-all cursor-pointer whitespace-nowrap ${
                    activeFilter === 'ALERTS'
                      ? 'bg-[#0D7A5F] text-white shadow-xs'
                      : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  Alert Aktif
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setActiveFilter('HISTORY')}
              className={`min-h-9 px-3 py-1 rounded-full font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeFilter === 'HISTORY'
                  ? 'bg-[#0D7A5F] text-white shadow-xs'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Riwayat (Dibaca)
            </button>
          </div>

          {/* 2. Notification List Body */}
          <div className="flex-1 md:max-h-80 overflow-y-auto overscroll-contain divide-y divide-slate-100 p-2 md:p-1.5 bg-slate-50/40 space-y-1.5">
            {isLoading && notifications.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 font-medium animate-pulse">
                Memuat notifikasi realtime...
              </div>
            ) : filteredNotifications.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 space-y-2">
                <BellOff className="w-7 h-7 text-slate-400 mx-auto" />
                <p className="font-bold text-slate-700">Belum Ada Notifikasi</p>
                <p className="text-[11px]">
                  {activeFilter === 'HISTORY'
                    ? 'Belum ada notifikasi yang telah Anda baca.'
                    : 'Seluruh update absensi akan tampil di sini.'}
                </p>
              </div>
            ) : (
              filteredNotifications.map((n) => {
                const isRead = n.isRead || readIds.has(n.id);
                const isSyncing = syncingIds.has(n.id);
                const isFailed = failedIds.has(n.id);

                return (
                  <div
                    key={n.id}
                    onClick={() => handleNotificationClick(n)}
                    className={`p-3 rounded-xl transition-all cursor-pointer flex gap-3 text-xs ${
                      isRead
                        ? 'bg-white opacity-80 hover:opacity-100 border border-slate-200/70'
                        : 'bg-emerald-50/95 hover:bg-emerald-100/70 border-l-4 border-[#0D7A5F] shadow-2xs'
                    }`}
                  >
                    {/* Badge Icon */}
                    <div className="shrink-0 pt-0.5">
                      {n.badgeType === 'ALERT' && (
                        <div className="w-8 h-8 rounded-xl bg-red-100 text-red-600 flex items-center justify-center">
                          <AlertTriangle className="w-4 h-4" />
                        </div>
                      )}
                      {n.badgeType === 'SUCCESS' && (
                        <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                          <Check className="w-4 h-4" />
                        </div>
                      )}
                      {n.badgeType === 'WARNING' && (
                        <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                          {n.category === 'LEAVE_REQUEST' ? (
                            <FileText className="w-4 h-4" />
                          ) : (
                            <Bell className="w-4 h-4" />
                          )}
                        </div>
                      )}
                      {n.badgeType === 'INFO' && (
                        <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
                          {n.category === 'TEACHER_SCAN' ? (
                            <Camera className="w-4 h-4" />
                          ) : (
                            <Bell className="w-4 h-4" />
                          )}
                        </div>
                      )}
                    </div>

                    {/* Content & Action Bar */}
                    <div className="flex-1 space-y-1 min-w-0">
                      <div className="flex justify-between items-start gap-1">
                        <h4 className="font-extrabold text-slate-900 text-xs tracking-tight truncate">
                          {n.title}
                        </h4>
                        <span className="text-[10px] text-slate-400 shrink-0 font-mono">
                          {n.time}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 leading-relaxed font-normal">
                        {n.message}
                      </p>

                      <div className="pt-1 flex items-center justify-between gap-2">
                        {isSyncing ? (
                          <span className="text-[10px] text-blue-600 font-semibold animate-pulse inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>Menyinkronkan...</span>
                          </span>
                        ) : isFailed ? (
                          <button
                            type="button"
                            onClick={(e) => markItemAsRead(n.id, e)}
                            className="min-h-8 text-[10px] font-bold text-amber-800 bg-amber-100 hover:bg-amber-200 px-2.5 py-1 rounded-lg border border-amber-300 transition-all cursor-pointer inline-flex items-center gap-1"
                            title="Gagal sinkron ke cloud. Ketuk untuk mencoba lagi."
                          >
                            <AlertTriangle className="w-3 h-3" />
                            <span>Belum tersinkron (Coba lagi)</span>
                          </button>
                        ) : isRead ? (
                          <span className="text-[10px] text-slate-400 font-bold inline-flex items-center gap-1">
                            <Check className="w-3 h-3" />
                            <span>Sudah Dibaca</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => markItemAsRead(n.id, e)}
                            className="min-h-8 text-[10px] font-black text-emerald-800 bg-emerald-100 hover:bg-emerald-200 px-2.5 py-1 rounded-lg border border-emerald-300 transition-all cursor-pointer active:scale-95 inline-flex items-center gap-1"
                          >
                            <Check className="w-3 h-3" />
                            <span>Tandai Dibaca</span>
                          </button>
                        )}

                        {(n.actionType === 'CORRECTION' ||
                          (n.actionType === 'NAVIGATE_TAB' && n.category === 'SYSTEM_ALERT')) && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#023246] bg-slate-100 px-2 py-0.5 rounded-lg border border-slate-200">
                            {n.actionType === 'CORRECTION' ? (
                              <>
                                <Pencil className="w-3 h-3" />
                                <span>Koreksi</span>
                              </>
                            ) : (
                              <>
                                <ClipboardList className="w-3 h-3" />
                                <span>Tinjau</span>
                              </>
                            )}
                            <ArrowRight className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* 3. Mobile Sticky Footer / Desktop Compact Footer */}
          <div className="sticky bottom-0 md:static bg-white md:bg-slate-100 px-4 py-3 md:p-2.5 pb-[max(12px,env(safe-area-inset-bottom))] md:pb-2.5 border-t border-slate-200 shrink-0">
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="md:hidden w-full h-11 rounded-xl bg-[#023246] text-white text-xs font-extrabold cursor-pointer active:scale-95 transition-all"
            >
              Tutup Notifikasi
            </button>
            <p className="hidden md:block text-center text-[10px] text-slate-500 font-medium">
              Smart Absensi Guru • Realtime Event Monitor
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
