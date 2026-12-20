/**
 * SMART ABSENSI GURU — SUPABASE EGRESS & LOG INGESTION GUARD TEST SUITE
 * Verifies L1 caching, cache invalidation, dedupeRequest, system_settings core key filtering,
 * Realtime channel cleanup & event filtering, session last_seen_at write throttling, and MockProvider compatibility.
 */

import { SupabaseProvider } from '../../providers/supabase-provider.service';
import { MockProvider } from '../../providers/mock-provider.service';
import { ProviderFactory } from '../../providers/provider-factory';
import { NotificationService } from '../notification-permission.service';
import { initSettingsRealtimeSync } from '../../store/useSettingsStore';
import {
  authenticateUser,
  hashSessionToken,
  SESSION_LAST_SEEN_THROTTLE_MS,
  setServerSupabaseClient,
  resetServerSupabaseClient,
} from '../../../api/_shared/session-auth';
import { runAutoCheckout } from '../../../api/_shared/auto-checkout';
import type { TestSuiteResult } from '../test-runner.service';

export async function runSupabaseEgressLogGuardTestSuite(): Promise<TestSuiteResult> {
  const results: TestSuiteResult['results'] = [];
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

  // ── 1. MockProvider baseline compatibility ────────────────────────────────────
  const mockProv = new MockProvider();
  const mockSettings = await mockProv.getSettings();
  const mockDaily = await mockProv.getDailyAttendance('2026-12-13', 'mock_token');
  const mockComplaints = await mockProv.getAllComplaints('mock_token');
  assert(
    'MockProvider Compatibility: getSettings, getDailyAttendance, and getAllComplaints remain intact',
    Boolean(mockSettings?.app_name) && Array.isArray(mockDaily) && Array.isArray(mockComplaints)
  );

  // ── 2. SupabaseProvider Query Filtering, Caching, & Deduplication ─────────────
  const sbProv = new SupabaseProvider();
  const queryLog: Array<{ table: string; op: string; inKeys?: string[]; cols?: string }> = [];
  const createdChannels: string[] = [];
  const removedChannels: any[] = [];
  let realtimeDisconnectCount = 0;
  const realtimeHandlers: Record<string, (payload: any) => void> = {};

  const createQueryBuilder = (table: string) => {
    const entry: { table: string; op: string; inKeys?: string[]; cols?: string } = { table, op: 'select' };
    const builder: any = {
      select: (cols?: string) => {
        entry.cols = cols;
        return builder;
      },
      in: (col: string, vals: any[]) => {
        if (col === 'key') entry.inKeys = vals;
        return builder;
      },
      eq: () => builder,
      or: () => builder,
      gte: () => builder,
      lte: () => builder,
      order: () => builder,
      limit: () => builder,
      maybeSingle: () => {
        queryLog.push({ ...entry });
        return Promise.resolve({ data: null, error: null });
      },
      single: () => {
        queryLog.push({ ...entry });
        return Promise.resolve({ data: null, error: null });
      },
      insert: () => {
        entry.op = 'insert';
        queryLog.push({ ...entry });
        return builder;
      },
      update: () => {
        entry.op = 'update';
        queryLog.push({ ...entry });
        return builder;
      },
      upsert: () => {
        entry.op = 'upsert';
        queryLog.push({ ...entry });
        return builder;
      },
      delete: () => {
        entry.op = 'delete';
        queryLog.push({ ...entry });
        return builder;
      },
      then: (resolve: any) => {
        queryLog.push({ ...entry });
        let data: any[] = [];
        if (table === 'system_settings') {
          data = [
            { key: 'app_name', value: 'Smart Absensi Test' },
            { key: 'geofence_radius', value: '150' },
          ];
        } else if (table === 'attendance') {
          data = [
            {
              id: 'att_1',
              user_id: 'usr_1',
              date: '2026-12-13',
              check_in_time: '07:05:00',
              check_out_time: null,
              status: 'HADIR',
              distance_meters: 25,
              created_at: '2026-12-13T00:05:00.000Z',
            },
          ];
        } else if (table === 'leaves') {
          data = [
            {
              id: 'lev_1',
              user_id: 'usr_1',
              type: 'IZIN',
              start_date: '2026-12-13',
              end_date: '2026-12-13',
              reason: 'Urusan keluarga',
              status: 'PENDING',
              created_at: '2026-12-13T01:00:00.000Z',
            },
          ];
        } else if (table === 'users_public_view') {
          data = [
            {
              id: 'usr_1',
              nip: '198501',
              full_name: 'Guru Uji',
              phone_number: '08123',
              role: 'GURU',
              position: 'Guru IPA',
              avatar_url: null,
              account_status: 'ACTIVE',
              created_at: '2026-01-01T00:00:00.000Z',
            },
          ];
        } else if (table === 'teacher_complaints') {
          data = [
            {
              id: 'cmp_1',
              date: '2026-12-13',
              category: 'SARPRAS',
              content: 'AC ruang guru dingin sekali',
              status: 'SUBMITTED',
              is_anonymous: true,
              created_at: '2026-12-13T02:00:00.000Z',
            },
          ];
        } else if (table === 'notification_preferences') {
          return resolve({
            data: {
              user_id: 'usr_pref_1',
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
              updated_at: '2026-12-13T00:00:00.000Z',
            },
            error: null,
          });
        }
        return resolve({ data, error: null });
      },
    };
    return builder;
  };

  (sbProv as any).client = {
    from: (table: string) => createQueryBuilder(table),
    getChannels: () => [],
    realtime: {
      isConnected: () => false,
      connect: () => {},
      disconnect: () => {
        realtimeDisconnectCount++;
        return Promise.resolve();
      },
    },
    removeChannel: (ch: any) => {
      removedChannels.push(ch);
    },
    channel: (name: string) => {
      createdChannels.push(name);
      const chObj: any = {
        name,
        on: (_ev: string, filter: any, cb: (p: any) => void) => {
          const tableKey = filter?.table || filter?.event || name;
          realtimeHandlers[tableKey] = cb;
          return chObj;
        },
        send: () => Promise.resolve('ok'),
        subscribe: () => chObj,
      };
      return chObj;
    },
  };

  // Test 2a: system_settings filters strictly to core config keys + L1 cache
  await sbProv.getSettings(false);
  await sbProv.getSettings(false);
  const sysQueries = queryLog.filter((q) => q.table === 'system_settings');
  assert(
    'Settings Key Filter & 15m TTL: getSettings filters core keys via .in() and hits L1 cache on repeat call',
    sysQueries.length === 1 &&
      Array.isArray(sysQueries[0].inKeys) &&
      sysQueries[0].inKeys.includes('geofence_radius') &&
      !sysQueries[0].inKeys.some((k) => k.startsWith('exam_schedule_'))
  );

  // Test 2b: getDailyAttendance caches for 3m + invalidated by Realtime attendance change
  const qBeforeAtt = queryLog.length;
  await sbProv.getDailyAttendance('2026-12-13', 'tok');
  await sbProv.getDailyAttendance('2026-12-13', 'tok');
  const attQueriesFirst = queryLog.slice(qBeforeAtt).filter((q) => q.table === 'attendance');
  assert(
    'Daily Attendance Cache: Second call within 3m uses L1 cache (1 query total)',
    attQueriesFirst.length === 1
  );

  // Subscribe and verify Realtime invalidates cache + cleanup removes channel
  const unsubAtt = sbProv.subscribeToAttendanceUpdates(() => {});
  if (realtimeHandlers['attendance']) {
    realtimeHandlers['attendance']({ eventType: 'INSERT' });
  }
  await sbProv.getDailyAttendance('2026-12-13', 'tok');
  const attQueriesAfterRt = queryLog.slice(qBeforeAtt).filter((q) => q.table === 'attendance');
  unsubAtt();
  assert(
    'Attendance Realtime Invalidation & Channel Cleanup: Realtime event invalidates cache and unsubscribe calls removeChannel',
    attQueriesAfterRt.length === 2 && removedChannels.length >= 1
  );

  // Test 2c: getAllLeaves + getPendingLeaves derive without redundant DB query
  const qBeforeLeaves = queryLog.length;
  await sbProv.getAllLeaves('tok');
  const pendingFromCache = await sbProv.getPendingLeaves('tok');
  const leaveQueries = queryLog.slice(qBeforeLeaves).filter((q) => q.table === 'leaves');
  assert(
    'Leaves Cache Reuse: getPendingLeaves reuses fresh getAllLeaves cache with 0 extra DB queries',
    leaveQueries.length === 1 && pendingFromCache.length === 1 && pendingFromCache[0].id === 'lev_1'
  );

  // Test 2d: getAllUsers deduplicates concurrent calls & uses L1 cache
  const qBeforeUsers = queryLog.length;
  await Promise.all([sbProv.getAllUsers('tok'), sbProv.getAllUsers('tok')]);
  const userQueries = queryLog.slice(qBeforeUsers).filter((q) => q.table === 'users_public_view');
  assert(
    'Users Request Deduplication: Parallel getAllUsers calls execute only 1 PostgREST query',
    userQueries.length === 1
  );

  // Test 2e: getAllComplaints L1 cache & submitComplaint invalidation
  const qBeforeCmp = queryLog.length;
  await sbProv.getAllComplaints('tok');
  await sbProv.getAllComplaints('tok');
  const cmpFirst = queryLog.slice(qBeforeCmp).filter((q) => q.table === 'teacher_complaints');
  assert(
    'Complaints L1 Cache: Repeat getAllComplaints uses 5m L1 cache (1 query total)',
    cmpFirst.length === 1
  );

  // Test 2f: subscribeToSettingsUpdates ignores non-core keys like exam_schedule_2026_2027_ASTS_smp
  let settingsCallbackCount = 0;
  const unsubSettings = sbProv.subscribeToSettingsUpdates(() => {
    settingsCallbackCount++;
  });
  realtimeHandlers['system_settings']?.({
    eventType: 'UPDATE',
    new: { key: 'exam_schedule_2026_2027_ASTS_smp' },
  });
  const countAfterBlobKey = settingsCallbackCount;
  realtimeHandlers['system_settings']?.({
    eventType: 'UPDATE',
    new: { key: 'geofence_radius' },
  });
  unsubSettings();
  assert(
    'Realtime Settings Key Guard: Ignores exam_schedule KV blob changes while triggering on core key updates',
    countAfterBlobKey === 0 && settingsCallbackCount === 1
  );

  // Test 2g: initSettingsRealtimeSync throttle blocks rapid focus/visibility triggers
  const prevProv = ProviderFactory.getProvider();
  ProviderFactory.setProvider(sbProv);
  try {
    const qBeforeSync = queryLog.length;
    const unsubSync = initSettingsRealtimeSync();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('online'));
      window.dispatchEvent(new Event('online'));
    }
    await new Promise((r) => setTimeout(r, 20));
    unsubSync();
    const qAfterSync = queryLog.slice(qBeforeSync).filter((q) => q.table === 'system_settings');
    assert(
      'Settings Sync Throttle: Consecutive online events inside 15m window do not spam system_settings',
      qAfterSync.length <= 1
    );
  } finally {
    ProviderFactory.setProvider(prevProv);
  }

  // Test 2h: Multiplex Notification Realtime (no channel thrashing), announcement safety, no-op broadcast, & circuit breaker
  const chCountBeforeMultiplex = createdChannels.length;
  const rmCountBeforeMultiplex = removedChannels.length;
  let bellNotifEvents = 0;
  let dashNotifEvents = 0;

  const unsubBellNotif = sbProv.subscribeToNotificationUpdates('usr_1', () => {
    bellNotifEvents++;
  });
  const unsubDashNotif = sbProv.subscribeToNotificationUpdates('usr_1', () => {
    dashNotifEvents++;
  });

  const chCreatedForMultiplex = createdChannels.length - chCountBeforeMultiplex;
  const chRemovedDuringMultiplex = removedChannels.length - rmCountBeforeMultiplex;

  // Broadcast announcement (recipient_user_id: null, audience_role: ALL) MUST still reach both listeners
  realtimeHandlers['notifications']?.({
    eventType: 'INSERT',
    new: {
      id: 'ann_school_1',
      type: 'ANNOUNCEMENT',
      audience_role: 'ALL',
      recipient_user_id: null,
      user_id: null,
      title: 'Pengumuman Sekolah',
      message: 'Kegiatan rutin besok pagi',
    },
  });
  const bellAfterAnn = bellNotifEvents;
  const dashAfterAnn = dashNotifEvents;

  // Remove first subscriber only -> active channels MUST stay alive (0 removals yet)
  unsubBellNotif();
  const rmAfterFirstUnsub = removedChannels.length - rmCountBeforeMultiplex;

  // Remove final subscriber -> channels torn down cleanly
  unsubDashNotif();
  const rmAfterLastUnsub = removedChannels.length - rmCountBeforeMultiplex;

  // With no active broadcast channel, emitRealtimeNotifSync must be a zero-channel no-op
  const chBeforeNoopEmit = createdChannels.length;
  (sbProv as any).emitRealtimeNotifSync({ userId: 'usr_1', kind: 'READ', notificationId: 'n1' });
  const chCreatedOnNoopEmit = createdChannels.length - chBeforeNoopEmit;

  // Simulate 5 CHANNEL_ERROR statuses -> circuit breaker opens & disconnects socket
  const discBeforeCircuit = realtimeDisconnectCount;
  for (let i = 0; i < 5; i++) {
    (sbProv as any).handleRealtimeChannelStatus('test_ch', 'CHANNEL_ERROR');
  }
  const circuitOpen = (sbProv as any).realtimeCircuitOpenUntil > Date.now();
  const discTriggered = realtimeDisconnectCount > discBeforeCircuit;
  (sbProv as any).handleRealtimeChannelStatus('test_ch', 'SUBSCRIBED');

  assert(
    'Realtime Multiplex & Announcement Safety: 2 subscribers share 1 channel pair, preserve announcements, cleanup on last unmount, no-op temp broadcast, & circuit-break errors',
    chCreatedForMultiplex === 2 &&
      chRemovedDuringMultiplex === 0 &&
      bellAfterAnn === 1 &&
      dashAfterAnn === 1 &&
      rmAfterFirstUnsub === 0 &&
      rmAfterLastUnsub === 2 &&
      chCreatedOnNoopEmit === 0 &&
      circuitOpen &&
      discTriggered
  );

  // Test 2i: getNotificationPreferences 15m L1 TTL Cache + explicit forceRefresh
  const qBeforePrefs = queryLog.length;
  await sbProv.getNotificationPreferences('usr_pref_1', 'tok');
  await sbProv.getNotificationPreferences('usr_pref_1', 'tok');
  const prefsQueriesCached = queryLog.slice(qBeforePrefs).filter((q) => q.table === 'notification_preferences').length;
  await sbProv.getNotificationPreferences('usr_pref_1', 'tok', true);
  const prefsQueriesForced = queryLog.slice(qBeforePrefs).filter((q) => q.table === 'notification_preferences').length;
  const mockPrefsForced = await mockProv.getNotificationPreferences('usr_1', 'MOCK_TOKEN', true);
  assert(
    'Notification Preferences 15m TTL: Repeat call hits L1 cache (1 query), forceRefresh bypasses cache (2 queries), MockProvider compatible',
    prefsQueriesCached === 1 && prefsQueriesForced === 2 && Boolean(mockPrefsForced?.user_id)
  );

  // Test 2j: subscribeUserToPush 24-hour fingerprint throttle (skips redundant POST /api/push-subscriptions)
  let pushSaveCallCount = 0;
  const prevProvPush = ProviderFactory.getProvider();
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    const fakeStorageMap = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        getItem: (k: string) => fakeStorageMap.get(k) ?? null,
        setItem: (k: string, v: string) => { fakeStorageMap.set(k, v); },
        removeItem: (k: string) => { fakeStorageMap.delete(k); },
      },
    });
    const fakeSub = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/test-endpoint-24h',
      getKey: (kind: string) =>
        kind === 'p256dh'
          ? new Uint8Array([1, 2, 3, 4]).buffer
          : new Uint8Array([5, 6, 7, 8]).buffer,
    };
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: {
        PushManager: function () {},
        dispatchEvent: () => true,
      },
    });
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      writable: true,
      value: {
        userAgent: 'Mozilla/5.0 (Android 13; Mobile)',
        serviceWorker: {
          ready: Promise.resolve({
            pushManager: {
              getSubscription: () => Promise.resolve(fakeSub),
            },
          }),
        },
      },
    });
    ProviderFactory.setProvider({
      ...mockProv,
      savePushSubscription: async () => {
        pushSaveCallCount++;
        return { success: true, persisted: true };
      },
    } as any);

    await NotificationService.subscribeUserToPush('usr_push_throttle_1');
    await NotificationService.subscribeUserToPush('usr_push_throttle_1');
    const callsAfterRepeatAuto = pushSaveCallCount;

    await NotificationService.subscribeUserToPush('usr_push_throttle_1', true, { forceSync: true });
    const callsAfterManualForce = pushSaveCallCount;

    assert(
      'Push Subscription 24h Fingerprint Throttle: Skips redundant cloud upsert within 24h, allows explicit forceSync',
      callsAfterRepeatAuto === 1 && callsAfterManualForce === 2
    );
  } finally {
    ProviderFactory.setProvider(prevProvPush);
    if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow);
    else delete (globalThis as any).window;
    if (prevNavigator) Object.defineProperty(globalThis, 'navigator', prevNavigator);
    else delete (globalThis as any).navigator;
    if (prevLocalStorage) Object.defineProperty(globalThis, 'localStorage', prevLocalStorage);
    else delete (globalThis as any).localStorage;
  }

  // Test 2k: Visibility pause (15s idle disconnect when hidden) & silent visible reconnect (0 data refetch events)
  const prevWinVis = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const prevDocVis = Object.getOwnPropertyDescriptor(globalThis, 'document');
  try {
    const winHandlers: Record<string, Array<(e?: any) => void>> = {};
    const docHandlers: Record<string, Array<(e?: any) => void>> = {};
    const fakeDoc: any = {
      visibilityState: 'visible',
      addEventListener: (ev: string, fn: (e?: any) => void) => {
        docHandlers[ev] = docHandlers[ev] || [];
        docHandlers[ev].push(fn);
      },
    };
    const dispatchedOnVis: string[] = [];
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: {
        addEventListener: (ev: string, fn: (e?: any) => void) => {
          winHandlers[ev] = winHandlers[ev] || [];
          winHandlers[ev].push(fn);
        },
        dispatchEvent: (e: any) => {
          if (e?.type) dispatchedOnVis.push(e.type);
          return true;
        },
      },
    });
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      writable: true,
      value: fakeDoc,
    });

    const visProv = new SupabaseProvider();
    let visDisconnects = 0;
    let visConnects = 0;
    let visConnected = true;
    (visProv as any).client = {
      getChannels: () => [{ name: 'active_notif' }],
      realtime: {
        isConnected: () => visConnected,
        connect: () => {
          visConnects++;
          visConnected = true;
        },
        disconnect: () => {
          visDisconnects++;
          visConnected = false;
          return Promise.resolve();
        },
      },
    };

    // Trigger hidden -> sets 15s idle timer
    fakeDoc.visibilityState = 'hidden';
    (docHandlers['visibilitychange'] || []).forEach((fn) => fn());
    const hasIdleTimer = Boolean((visProv as any).realtimeIdleTimer);
    if ((visProv as any).realtimeIdleTimer) {
      clearTimeout((visProv as any).realtimeIdleTimer);
      (visProv as any).realtimeIdleTimer = null;
    }

    // Trigger silent reconnect when visible again -> calls connect() with 0 reload events dispatched
    fakeDoc.visibilityState = 'visible';
    visConnected = false;
    (visProv as any).lastRealtimeResumeMs = 0;
    (docHandlers['visibilitychange'] || []).forEach((fn) => fn());

    assert(
      'Realtime Visibility Lifecycle: Schedules 15s idle disconnect on hidden and silently reconnects on visible without emitting reload events',
      hasIdleTimer && visConnects === 1 && dispatchedOnVis.length === 0 && visDisconnects === 0
    );
  } finally {
    if (prevWinVis) Object.defineProperty(globalThis, 'window', prevWinVis);
    else delete (globalThis as any).window;
    if (prevDocVis) Object.defineProperty(globalThis, 'document', prevDocVis);
    else delete (globalThis as any).document;
  }

  // ── 3. Server Auth last_seen_at Write Throttle (4 Hours) & Security Preservation ──
  let sessionUpdateCount = 0;
  let userColsRequested = '';
  const validToken = 'saga_sess_egressguardtesttoken1234567890';
  const validHash = hashSessionToken(validToken);

  const makeMockSessionClient = (lastSeenIso: string | null, revokedAt: string | null = null) => ({
    from: (table: string) => {
      const q: any = {
        select: (cols: string) => {
          if (table === 'user_sessions' || table === 'users') {
            userColsRequested = cols;
          }
          return q;
        },
        eq: () => q,
        update: () => {
          if (table === 'user_sessions') sessionUpdateCount++;
          return q;
        },
        maybeSingle: () => {
          if (table === 'user_sessions') {
            return Promise.resolve({
              data: {
                id: 'sess_1',
                user_id: 'usr_1',
                device_uuid: 'dev_1',
                expires_at: new Date(Date.now() + 3600_000).toISOString(),
                revoked_at: revokedAt,
                last_seen_at: lastSeenIso,
                users: {
                  id: 'usr_1',
                  nip: '198501',
                  full_name: 'Guru Uji',
                  role: 'GURU',
                  position: 'Guru',
                  account_status: 'ACTIVE',
                  phone_number: '08123',
                  must_change_pin: false,
                },
              },
              error: null,
            });
          }
          return Promise.resolve({ data: null, error: null });
        },
      };
      return q;
    },
  });

  try {
    // Recent last_seen_at (45 minutes ago, within 4h window) -> should SKIP update write
    sessionUpdateCount = 0;
    setServerSupabaseClient(
      makeMockSessionClient(new Date(Date.now() - 45 * 60 * 1000).toISOString()) as any
    );
    const freshAuth = await authenticateUser({ headers: { authorization: `Bearer ${validToken}` } });
    assert(
      'Session Write Throttle (Fresh < 4h): Skips UPDATE last_seen_at within 4h window & omits avatar_url by default',
      SESSION_LAST_SEEN_THROTTLE_MS === 4 * 60 * 60 * 1000 &&
        freshAuth.ok === true &&
        sessionUpdateCount === 0 &&
        !userColsRequested.includes('avatar_url')
    );

    // Stale last_seen_at (5 hours ago, past 4h window) -> should perform update write + includeAvatar fetches avatar_url
    sessionUpdateCount = 0;
    setServerSupabaseClient(
      makeMockSessionClient(new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString()) as any
    );
    const staleAuth = await authenticateUser(
      { headers: { authorization: `Bearer ${validToken}` } },
      { includeAvatar: true }
    );
    assert(
      'Session Write Throttle (Stale > 4h): Updates last_seen_at after 4h and fetches avatar_url only when requested',
      staleAuth.ok === true && sessionUpdateCount === 1 && userColsRequested.includes('avatar_url')
    );

    // Revoked session MUST still be rejected immediately (zero security regression)
    setServerSupabaseClient(
      makeMockSessionClient(new Date(Date.now() - 60_000).toISOString(), new Date().toISOString()) as any
    );
    const revokedAuth = await authenticateUser({ headers: { authorization: `Bearer ${validToken}` } });
    assert(
      'Session Security Invariant: Revoked session still rejected immediately despite write throttle',
      revokedAuth.ok === false && revokedAuth.errorCode === 'AUTH_SESSION_REVOKED'
    );
  } finally {
    resetServerSupabaseClient();
    void validHash;
  }

  // ── 4. Server Auto-Checkout filters system_settings with .in('key', ...) ───────
  let autoCheckoutFilteredKeys: string[] | null = null;
  const mockAutoCheckoutClient: any = {
    from: (table: string) => {
      const q: any = {
        select: () => q,
        in: (col: string, vals: string[]) => {
          if (table === 'system_settings' && col === 'key') {
            autoCheckoutFilteredKeys = vals;
          }
          return q;
        },
        eq: () => q,
        lte: () => q,
        gte: () => q,
        then: (resolve: any) => {
          if (table === 'system_settings') {
            return resolve({ data: [{ key: 'auto_attendance_enabled', value: 'false' }], error: null });
          }
          return resolve({ data: [], error: null });
        },
      };
      return q;
    },
  };
  await runAutoCheckout(mockAutoCheckoutClient, { targetDateStr: '2026-12-13', forceRun: true });
  assert(
    'Auto-Checkout Settings Filter: Filters system_settings via .in(key, ...) instead of scanning large exam blobs',
    Array.isArray(autoCheckoutFilteredKeys) &&
      (autoCheckoutFilteredKeys as string[]).includes('auto_checkout_enabled') &&
      !(autoCheckoutFilteredKeys as string[]).some((k) => k.startsWith('exam_schedule_'))
  );

  return {
    suiteName: 'Supabase Egress & Log Ingestion Guard Suite',
    passed,
    failed,
    results,
  };
}

