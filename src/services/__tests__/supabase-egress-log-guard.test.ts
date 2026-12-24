/**
 * SMART ABSENSI GURU — SUPABASE EGRESS & LOG INGESTION GUARD TEST SUITE
 * Verifies L1 caching, cache invalidation, dedupeRequest, system_settings core key filtering,
 * Realtime channel cleanup & event filtering, session last_seen_at write throttling, and MockProvider compatibility.
 */

import { SupabaseProvider } from '../../providers/supabase-provider.service';
import { MockProvider } from '../../providers/mock-provider.service';
import { ProviderFactory } from '../../providers/provider-factory';
import { NotificationService } from '../notification-permission.service';
import {
  OfflineSyncService,
  isPermanentOfflineSyncError,
  computeOfflineBackoffMs,
} from '../offline-sync.service';
import { SystemHealthService } from '../system-health.service';
import { indexedDBService } from '../indexed-db.service';
import { dexieDB } from '../../lib/dexie-db.lib';
import { initSettingsRealtimeSync, useSettingsStore } from '../../store/useSettingsStore';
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

  // Test 2a: system_settings filters strictly to core config keys + L1 & localStorage 30m TTL cache
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem('smart_absensi_core_settings_cache_v1');
    } catch {}
  }
  await sbProv.getSettings(false);
  await sbProv.getSettings(false);
  const sysQueries = queryLog.filter((q) => q.table === 'system_settings');
  assert(
    'Settings Key Filter & 30m TTL: getSettings filters core keys via .in() and hits L1/localStorage cache on repeat call',
    sysQueries.length === 1 &&
      Array.isArray(sysQueries[0].inKeys) &&
      sysQueries[0].inKeys.includes('geofence_radius') &&
      !sysQueries[0].inKeys.some((k) => k.startsWith('exam_schedule_'))
  );

  // Test 2b: getDailyAttendance caches for 3m + zero postgres_changes Realtime channels
  const qBeforeAtt = queryLog.length;
  await sbProv.getDailyAttendance('2026-12-13', 'tok');
  await sbProv.getDailyAttendance('2026-12-13', 'tok');
  const attQueriesFirst = queryLog.slice(qBeforeAtt).filter((q) => q.table === 'attendance');
  assert(
    'Daily Attendance Cache: Second call within 3m uses L1 cache (1 query total)',
    attQueriesFirst.length === 1
  );

  // Subscribe and verify 0 Supabase Realtime channels created + window event invalidates cache
  const channelsBeforeAttSub = createdChannels.length;
  const unsubAtt = sbProv.subscribeToAttendanceUpdates(() => {});
  const channelsAfterAttSub = createdChannels.length - channelsBeforeAttSub;
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new Event('smart_absensi_records_updated'));
  } else {
    sbProv.invalidateCacheSlice(['attendance']);
  }
  await sbProv.getDailyAttendance('2026-12-13', 'tok');
  const attQueriesAfterEvt = queryLog.slice(qBeforeAtt).filter((q) => q.table === 'attendance');
  unsubAtt();
  assert(
    'Attendance Sync & Zero Realtime Channels: 0 postgres_changes channels created and local invalidation refreshes cleanly',
    channelsAfterAttSub === 0 && attQueriesAfterEvt.length === 2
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

  // Test 2f: subscribeToSettingsUpdates uses zero Supabase Realtime channels (BroadcastChannel/window local only)
  const channelsBeforeSettings = createdChannels.length;
  const unsubSettings = sbProv.subscribeToSettingsUpdates(() => {});
  const channelsCreatedForSettings = createdChannels.length - channelsBeforeSettings;
  unsubSettings();
  assert(
    'Settings Sync Guard: subscribeToSettingsUpdates opens 0 Supabase Realtime channels',
    channelsCreatedForSettings === 0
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

  // Test 2h: Notification Sync opens 0 Supabase Realtime channels / WebSockets and safely multiplexes local listeners
  const chCountBeforeMultiplex = createdChannels.length;
  const unsubBellNotif = sbProv.subscribeToNotificationUpdates('usr_1', () => {});
  const unsubDashNotif = sbProv.subscribeToNotificationUpdates('usr_1', () => {});
  const chCreatedForMultiplex = createdChannels.length - chCountBeforeMultiplex;
  (sbProv as any).emitRealtimeNotifSync({ userId: 'usr_1', kind: 'READ', notificationId: 'n1' });
  const chCreatedOnEmit = createdChannels.length - chCountBeforeMultiplex;
  unsubBellNotif();
  unsubDashNotif();

  assert(
    'Notification Sync Channel Guard: Multiplexes subscribers cleanly with 0 Supabase Realtime WebSocket channels',
    chCreatedForMultiplex === 0 && chCreatedOnEmit === 0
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

  // Test 2k: Visibility transitions open/reconnect 0 Supabase Realtime sockets and emit 0 reload events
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
    (visProv as any).client = {
      getChannels: () => [],
      realtime: {
        isConnected: () => false,
        connect: () => {
          visConnects++;
        },
        disconnect: () => {
          visDisconnects++;
          return Promise.resolve();
        },
      },
    };

    fakeDoc.visibilityState = 'hidden';
    (docHandlers['visibilitychange'] || []).forEach((fn) => fn());
    fakeDoc.visibilityState = 'visible';
    (docHandlers['visibilitychange'] || []).forEach((fn) => fn());

    assert(
      'Realtime Visibility Lifecycle: Zero Supabase WebSocket connects/disconnects or reload events on hidden/visible transitions',
      visConnects === 0 && visDisconnects === 0 && dispatchedOnVis.length === 0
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

    // checkDefaultPin evaluates must_change_pin in the same query without exposing pin_hash
    const defaultPinSha = '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92';
    let sessionSelectCount = 0;
    setServerSupabaseClient({
      from: (table: string) => {
        const q: any = {
          select: () => {
            sessionSelectCount++;
            return q;
          },
          eq: () => q,
          update: () => q,
          maybeSingle: () =>
            Promise.resolve({
              data:
                table === 'user_sessions'
                  ? {
                      id: 'sess_pin',
                      user_id: 'usr_pin',
                      device_uuid: 'dev_1',
                      expires_at: new Date(Date.now() + 3600_000).toISOString(),
                      revoked_at: null,
                      last_seen_at: new Date().toISOString(),
                      users: {
                        id: 'usr_pin',
                        nip: null,
                        full_name: 'Guru PIN Default',
                        role: 'GURU',
                        position: 'Guru',
                        account_status: 'ACTIVE',
                        avatar_url: null,
                        phone_number: '08123',
                        must_change_pin: false,
                        pin_hash: defaultPinSha,
                      },
                    }
                  : null,
              error: null,
            }),
        };
        return q;
      },
    } as any);
    const pinAuth = await authenticateUser(
      { headers: { authorization: `Bearer ${validToken}` } },
      { includeAvatar: true, checkDefaultPin: true }
    );
    assert(
      'Session Single-Query Default PIN Check: Detects default pin_hash inside authenticateUser in 1 select without leaking pin_hash',
      pinAuth.ok === true &&
        sessionSelectCount === 1 &&
        pinAuth.user.must_change_pin === true &&
        !('pin_hash' in pinAuth.user)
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

  // ── 5. Gelombang 2: Batch Auto-Checkout & Idempotency (No N+1 Loop) ───────────
  const batchUsers = Array.from({ length: 15 }, (_, idx) => ({
    id: `u_batch_${idx + 1}`,
    full_name: `Guru Batch ${idx + 1}`,
    role: 'GURU',
    account_status: 'ACTIVE',
  }));
  const batchAttRows = batchUsers.map((u, idx) => ({
    id: `att_${u.id}_2026-12-14`,
    user_id: u.id,
    date: '2026-12-14',
    status: 'HADIR',
    check_in_time: '07:05:00',
    check_out_time: null as string | null,
    verification_method: 'QR_GPS',
    attendance_source: 'QR',
    notes: idx === 0 ? 'Scan Pintu Gerbang' : null,
  }));
  const batchPointRows: any[] = [];
  let attUpsertCallCount = 0;
  let ptUpsertCallCount = 0;
  let ptSelectCallCount = 0;

  const batchCronClient: any = {
    from: (table: string) => {
      const filters: Record<string, any> = {};
      let inVals: any[] | null = null;
      const execSelect = () => {
        if (table === 'system_settings') {
          return {
            data: [
              { key: 'auto_attendance_enabled', value: 'true' },
              { key: 'auto_checkout_enabled', value: 'true' },
              { key: 'work_checkout_start', value: '12:00' },
              { key: 'auto_checkout_points', value: '15' },
            ],
            error: null,
          };
        }
        if (table === 'users') return { data: batchUsers, error: null };
        if (table === 'holidays' || table === 'leaves') return { data: [], error: null };
        if (table === 'attendance') {
          return { data: batchAttRows.filter((a) => !filters.date || a.date === filters.date), error: null };
        }
        if (table === 'teacher_point_history') {
          return {
            data: batchPointRows.filter(
              (p) =>
                (!filters.date || p.date === filters.date) &&
                (!filters.activity_type || p.activity_type === filters.activity_type) &&
                (!inVals || inVals.includes(p.user_id))
            ),
            error: null,
          };
        }
        return { data: [], error: null };
      };
      const q: any = {
        select: () => {
          if (table === 'teacher_point_history') ptSelectCallCount++;
          return q;
        },
        eq: (c: string, v: any) => {
          filters[c] = v;
          return q;
        },
        in: (_c: string, vals: any[]) => {
          inVals = vals;
          return q;
        },
        lte: () => q,
        gte: () => q,
        upsert: async (rows: any[], opts?: any) => {
          const arr = Array.isArray(rows) ? rows : [rows];
          if (table === 'attendance') {
            attUpsertCallCount++;
            for (const row of arr) {
              const idx = batchAttRows.findIndex((a) => a.id === row.id);
              if (idx >= 0) batchAttRows[idx] = { ...batchAttRows[idx], ...row };
            }
          } else if (table === 'teacher_point_history') {
            ptUpsertCallCount++;
            for (const row of arr) {
              const dup = batchPointRows.some((p) => p.idempotency_key === row.idempotency_key);
              if (!dup || !opts?.ignoreDuplicates) {
                if (!dup) batchPointRows.push(row);
              }
            }
          }
          return { data: arr, error: null };
        },
        then: (resolve: any) => resolve(execSelect()),
      };
      return q;
    },
  };

  const batchRun1 = await runAutoCheckout(batchCronClient, { targetDateStr: '2026-12-14', forceRun: true });
  const attUpsertsFirst = attUpsertCallCount;
  const ptUpsertsFirst = ptUpsertCallCount;
  const ptSelectsFirst = ptSelectCallCount;
  const pointsAfterFirstRun = batchPointRows.length;

  // Run a second time -> strictly idempotent (0 extra upserts & 15 points stay 15)
  const batchRun2 = await runAutoCheckout(batchCronClient, { targetDateStr: '2026-12-14', forceRun: true });
  assert(
    'Gelombang 2 Auto-Checkout Batch & Idempotency: 15 teachers checked out in 1 attendance upsert + 1 point select + 1 point upsert, and re-run is idempotent',
    batchRun1.processedCount === 15 &&
      attUpsertsFirst === 1 &&
      ptSelectsFirst === 1 &&
      ptUpsertsFirst === 1 &&
      pointsAfterFirstRun === 15 &&
      batchRun2.processedCount === 0 &&
      batchPointRows.length === 15 &&
      attUpsertCallCount === 1
  );

  // ── 6. Gelombang 2: Zero Anon PostgREST Fallback on sql/80 Locked Tables ────
  const rlsLockedTables = new Set([
    'notification_reads',
    'push_subscriptions',
    'notification_preferences',
    'notifications',
  ]);
  let anonRlsTableHits = 0;
  const prevWinRls = Object.getOwnPropertyDescriptor(globalThis, 'window');
  try {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: {
        location: { origin: 'https://smart-absensi-guru-eight.vercel.app', protocol: 'https:' },
        dispatchEvent: () => true,
        fetch: async () => ({
          ok: false,
          status: 503,
          json: async () => ({ errorMessage: 'Service temporarily unavailable' }),
        }),
      },
    });
    const rlsProv = new SupabaseProvider();
    (rlsProv as any).client = {
      from: (table: string) => {
        if (rlsLockedTables.has(table)) {
          anonRlsTableHits++;
        }
        return createQueryBuilder(table);
      },
      getChannels: () => [],
      realtime: { isConnected: () => false, connect: () => {}, disconnect: () => Promise.resolve() },
    };

    const serverTok = 'saga_sess_testrlsblock1234567890';
    await rlsProv.getNotifications('usr_rls_1', serverTok, 'GURU', true);
    await rlsProv.getNotificationReads('usr_rls_1', serverTok);
    await rlsProv.getNotificationPreferences('usr_rls_1', serverTok, true);
    await rlsProv.markNotificationAsRead({ notification_id: 'n_1', user_id: 'usr_rls_1' }, serverTok);
    await rlsProv.savePushSubscription(
      {
        user_id: 'usr_rls_1',
        endpoint: 'https://fcm.googleapis.com/fcm/send/rls-check',
        p256dh: 'p256dh_key',
        auth: 'auth_key',
      },
      serverTok
    );
    assert(
      'Gelombang 2 RLS Error-Storm Guard: Proxy 503/network failure never falls back to anon PostgREST on sql/80 locked tables',
      anonRlsTableHits === 0
    );
  } finally {
    if (prevWinRls) Object.defineProperty(globalThis, 'window', prevWinRls);
    else delete (globalThis as any).window;
  }

  // ── 7. Gelombang 2: OfflineSyncService Error Classification & Capped Retries ─
  const perm403 = isPermanentOfflineSyncError('Absensi ditolak: HTTP 403 AUTH_FORBIDDEN');
  const permGeo = isPermanentOfflineSyncError('Di luar radius geofence sekolah (320m)');
  const transientNet = isPermanentOfflineSyncError('Failed to fetch / HTTP 503 Service Unavailable');
  const backoff1 = computeOfflineBackoffMs(1);
  const backoff2 = computeOfflineBackoffMs(2);

  // Simulate Dexie queue loop on permanent 403 rejection vs transient failure
  const prevProvSync = ProviderFactory.getProvider();
  const prevWinSync = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const prevNavSync = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevIdbSync = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  const origGetPending = indexedDBService.getPendingQueue;
  const origUpdateStatus = indexedDBService.updateStatus;
  const origRemove = indexedDBService.remove;
  const origDexieUpdate = dexieDB.offline_attendance_queue.update;
  const memQueue: any[] = [
    {
      id: 'off_perm_403',
      user_id: 'usr_off_1',
      qr_seed: 'QR_DOOR_1',
      user_lat: -6.613144,
      user_lng: 106.798,
      distance_meters: 15,
      timestamp: new Date().toISOString(),
      sync_status: 'PENDING',
      retry_count: 0,
      device_uuid: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
    },
    {
      id: 'off_trans_net',
      user_id: 'usr_off_2',
      qr_seed: 'QR_DOOR_1',
      user_lat: -6.613144,
      user_lng: 106.798,
      distance_meters: 15,
      timestamp: new Date().toISOString(),
      sync_status: 'PENDING',
      retry_count: 0,
      device_uuid: '8a1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6e',
    },
  ];
  let scanAttemptsPerm = 0;
  let scanAttemptsTrans = 0;

  try {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: { dispatchEvent: () => true },
    });
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      writable: true,
      value: { onLine: true },
    });
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      writable: true,
      value: {},
    });
    indexedDBService.getPendingQueue = async () =>
      memQueue.filter((item) => item.sync_status === 'PENDING');
    indexedDBService.updateStatus = async (id, status, failureReason) => {
      const target = memQueue.find((m) => m.id === id);
      if (target) {
        target.sync_status = status;
        if (failureReason !== undefined) target.failure_reason = failureReason;
      }
    };
    indexedDBService.remove = async (id) => {
      const idx = memQueue.findIndex((m) => m.id === id);
      if (idx >= 0) memQueue.splice(idx, 1);
    };
    (dexieDB.offline_attendance_queue as any).update = async (id: string, changes: Record<string, any>) => {
      const target = memQueue.find((m) => m.id === id);
      if (target) Object.assign(target, changes);
      return 1;
    };
    ProviderFactory.setProvider({
      ...mockProv,
      scanAttendance: async (dto: any) => {
        if (dto.user_id === 'usr_off_1') {
          scanAttemptsPerm++;
          throw new Error('HTTP 403 AUTH_FORBIDDEN: Sesi dicabut');
        }
        scanAttemptsTrans++;
        throw new Error('Network error: Failed to fetch');
      },
    } as any);

    await OfflineSyncService.syncPendingAttendanceQueue();
    const permItemAfterRun1 = memQueue.find((m) => m.id === 'off_perm_403');
    const transItemAfterRun1 = memQueue.find((m) => m.id === 'off_trans_net');

    // Second immediate run -> perm is FAILED (0 calls), trans is skipped by next_retry_at backoff!
    await OfflineSyncService.syncPendingAttendanceQueue();

    // Fast-forward transient retry past 2 more failures -> reaches MAX_TRANSIENT_RETRIES (3) -> FAILED
    if (transItemAfterRun1) transItemAfterRun1.next_retry_at = new Date(Date.now() - 1000).toISOString();
    await OfflineSyncService.syncPendingAttendanceQueue();
    if (transItemAfterRun1) transItemAfterRun1.next_retry_at = new Date(Date.now() - 1000).toISOString();
    await OfflineSyncService.syncPendingAttendanceQueue();

    assert(
      'Gelombang 2 OfflineSync Retry Guard: Permanent 4xx fails immediately without retry; transient network backs off & stops at 3 attempts',
      perm403 &&
        permGeo &&
        !transientNet &&
        backoff1 === 30000 &&
        backoff2 === 60000 &&
        permItemAfterRun1?.sync_status === 'FAILED' &&
        scanAttemptsPerm === 1 &&
        transItemAfterRun1?.sync_status === 'FAILED' &&
        transItemAfterRun1?.retry_count === 3 &&
        scanAttemptsTrans === 3
    );
  } finally {
    ProviderFactory.setProvider(prevProvSync);
    indexedDBService.getPendingQueue = origGetPending;
    indexedDBService.updateStatus = origUpdateStatus;
    indexedDBService.remove = origRemove;
    (dexieDB.offline_attendance_queue as any).update = origDexieUpdate;
    if (prevWinSync) Object.defineProperty(globalThis, 'window', prevWinSync);
    else delete (globalThis as any).window;
    if (prevNavSync) Object.defineProperty(globalThis, 'navigator', prevNavSync);
    else delete (globalThis as any).navigator;
    if (prevIdbSync) Object.defineProperty(globalThis, 'indexedDB', prevIdbSync);
    else delete (globalThis as any).indexedDB;
  }

  // ── 8. Gelombang 2: Passive Sidebar Boot Health Check (0 Supabase DB/Storage Queries) ─
  const prevProvHealth = ProviderFactory.getProvider();
  const prevCachedReport = (SystemHealthService as any).cachedReport;
  let passiveHealthDbCalls = 0;
  let passiveHealthStorageCalls = 0;
  try {
    (SystemHealthService as any).cachedReport = null;
    const healthProbeProv = new SupabaseProvider();
    (healthProbeProv as any).client = {
      from: () => {
        passiveHealthDbCalls++;
        return createQueryBuilder('users_public_view');
      },
      storage: {
        from: () => {
          passiveHealthStorageCalls++;
          return { list: async () => ({ data: [], error: null }) };
        },
      },
      realtime: { isConnected: () => false },
    };
    ProviderFactory.setProvider(healthProbeProv);
    const passiveRep = await SystemHealthService.getReport({ passiveOnly: true });
    assert(
      'Gelombang 2 Passive Boot Health Check: Sidebar passiveOnly report executes 0 Supabase DB/Storage queries',
      passiveHealthDbCalls === 0 &&
        passiveHealthStorageCalls === 0 &&
        typeof passiveRep.overallScore === 'number' &&
        Boolean(passiveRep.overallStatus)
    );
  } finally {
    (SystemHealthService as any).cachedReport = prevCachedReport;
    ProviderFactory.setProvider(prevProvHealth);
  }

  // ── 9. Gelombang 3: Auto-Checkout 42P10 Fallback Resilience ─────────────────
  const fallbackUsers = [
    { id: 'u_42p10_1', full_name: 'Guru Fallback 1', role: 'GURU', account_status: 'ACTIVE' },
    { id: 'u_42p10_2', full_name: 'Guru Fallback 2', role: 'GURU', account_status: 'ACTIVE' },
  ];
  const fallbackAttRows = fallbackUsers.map((u) => ({
    id: `att_${u.id}_2026-12-15`,
    user_id: u.id,
    date: '2026-12-15',
    status: 'HADIR',
    check_in_time: '07:05:00',
    check_out_time: null as string | null,
    verification_method: 'QR_GPS',
    attendance_source: 'QR',
    notes: null,
  }));
  const fallbackPointRows: any[] = [];
  const seenOnConflicts: string[] = [];

  const client42P10: any = {
    from: (table: string) => {
      const filters: Record<string, any> = {};
      const execSelect = () => {
        if (table === 'system_settings') {
          return {
            data: [
              { key: 'auto_attendance_enabled', value: 'true' },
              { key: 'auto_checkout_enabled', value: 'true' },
              { key: 'work_checkout_start', value: '12:00' },
              { key: 'auto_checkout_points', value: '15' },
            ],
            error: null,
          };
        }
        if (table === 'users') return { data: fallbackUsers, error: null };
        if (table === 'holidays' || table === 'leaves') return { data: [], error: null };
        if (table === 'attendance') {
          return { data: fallbackAttRows.filter((a) => !filters.date || a.date === filters.date), error: null };
        }
        if (table === 'teacher_point_history') return { data: [], error: null };
        return { data: [], error: null };
      };
      const q: any = {
        select: () => q,
        eq: (c: string, v: any) => {
          filters[c] = v;
          return q;
        },
        in: () => q,
        lte: () => q,
        gte: () => q,
        upsert: async (rows: any[], opts?: any) => {
          const arr = Array.isArray(rows) ? rows : [rows];
          if (table === 'attendance') {
            for (const row of arr) {
              const idx = fallbackAttRows.findIndex((a) => a.id === row.id);
              if (idx >= 0) fallbackAttRows[idx] = { ...fallbackAttRows[idx], ...row };
            }
            return { data: arr, error: null };
          }
          if (table === 'teacher_point_history') {
            const onConflict = String(opts?.onConflict || '');
            seenOnConflicts.push(onConflict);
            if (onConflict === 'idempotency_key') {
              return {
                data: null,
                error: {
                  code: '42P10',
                  message: 'there is no unique or exclusion constraint matching the ON CONFLICT specification',
                },
              };
            }
            fallbackPointRows.push(...arr);
            return { data: arr, error: null };
          }
          return { data: arr, error: null };
        },
        then: (resolve: any) => resolve(execSelect()),
      };
      return q;
    },
  };

  const res42P10 = await runAutoCheckout(client42P10, { targetDateStr: '2026-12-15', forceRun: true });
  assert(
    'Gelombang 3 Auto-Checkout 42P10 Fallback: Automatically recovers from 42P10 using user_id,date,activity_type with 0 errors',
    res42P10.processedCount === 2 &&
      res42P10.errors.length === 0 &&
      fallbackPointRows.length === 2 &&
      seenOnConflicts[0] === 'idempotency_key' &&
      seenOnConflicts[1] === 'user_id,date,activity_type'
  );

  // ── 10. Gelombang 3: Zero Direct Anon Device Table Queries + SQL 83A/83B Checks ─
  let anonDeviceTableHits = 0;
  const devGuardProv = new SupabaseProvider();
  (devGuardProv as any).client = {
    from: (table: string) => {
      if (table === 'device_bindings' || table === 'device_reset_audit_logs') {
        anonDeviceTableHits++;
      }
      return createQueryBuilder(table);
    },
    getChannels: () => [],
    realtime: { isConnected: () => false, connect: () => {}, disconnect: () => Promise.resolve() },
  };
  const prevWinDev = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let resetThrewAuthOnly = false;
  try {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: {
        location: { origin: 'https://smart-absensi-guru-eight.vercel.app', protocol: 'https:' },
        dispatchEvent: () => true,
        fetch: async () => ({
          ok: false,
          status: 503,
          json: async () => ({ errorMessage: 'Server unavailable' }),
        }),
      },
    });
    await devGuardProv.checkDeviceBinding('usr_dev_guard_1', 'uuid_dev_guard_12345', '');
    try {
      await devGuardProv.resetDevice('usr_dev_guard_1', 'tok_invalid', 'Testing server-only reset');
    } catch {
      resetThrewAuthOnly = true;
    }
  } finally {
    if (prevWinDev) Object.defineProperty(globalThis, 'window', prevWinDev);
    else delete (globalThis as any).window;
  }

  let sql83ChecksOk = false;
  if (typeof process !== 'undefined' && process.versions?.node) {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const sql83a = fs.readFileSync(
      path.resolve(process.cwd(), 'sql/83A_device_binding_metadata_audit_and_diagnostics.sql'),
      'utf8'
    );
    const sql83b = fs.readFileSync(
      path.resolve(process.cwd(), 'sql/83B_device_binding_unique_and_rls_hardening.sql'),
      'utf8'
    );
    sql83ChecksOk =
      sql83a.includes('is_multi_device_exempt') &&
      sql83a.includes('device_platform') &&
      sql83a.includes('device_os') &&
      sql83a.includes('last_reset_at') &&
      sql83a.includes('device_reset_audit_logs') &&
      sql83a.includes('idx_teacher_point_history_idempotency_key_unique') &&
      sql83a.includes('DROP INDEX IF EXISTS public.idx_teacher_point_history_idempotency') &&
      sql83b.includes('idx_device_bindings_device_uuid_unique') &&
      !sql83b.includes('idx_device_bindings_device_uuid_unique\n  ON public.device_bindings (device_uuid)\n  WHERE') &&
      sql83b.includes('REVOKE ALL ON public.device_bindings FROM anon, authenticated') &&
      sql83b.includes('REVOKE ALL ON public.device_reset_audit_logs FROM anon, authenticated');
  }

  assert(
    'Gelombang 3 RLS & SQL 83A/83B Integrity: 0 anon queries to device tables and SQL 83A/83B non-partial indexes verified',
    anonDeviceTableHits === 0 && resetThrewAuthOnly && sql83ChecksOk
  );

  // ── 12. Anti-Infinite-Loop Guard for system_settings (127k/day Log Ingestion Fix) ──
  let settingsEventCount = 0;
  const prevWinSettings = Object.getOwnPropertyDescriptor(globalThis, 'window');
  try {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: {
        dispatchEvent: (ev: Event) => {
          if (ev?.type === 'smart_absensi_settings_updated') settingsEventCount += 1;
          return true;
        },
      },
    });
    const currentSettingsSnap = useSettingsStore.getState().settings;
    // Identical settings MUST NOT re-emit smart_absensi_settings_updated
    useSettingsStore.getState().setSettingsLocally({ ...currentSettingsSnap });
    useSettingsStore.getState().setSettingsLocally({ ...currentSettingsSnap });
    // Silent update with changed value MUST NOT emit smart_absensi_settings_updated
    useSettingsStore.getState().setSettingsLocally(
      { geofence_radius: (currentSettingsSnap.geofence_radius || 150) + 1 },
      { silent: true }
    );
    // Restore original radius silently
    useSettingsStore.getState().setSettingsLocally(
      { geofence_radius: currentSettingsSnap.geofence_radius },
      { silent: true }
    );
  } finally {
    if (prevWinSettings) Object.defineProperty(globalThis, 'window', prevWinSettings);
    else delete (globalThis as any).window;
  }

  let dashboardSettingsLoopFree = false;
  if (typeof process !== 'undefined' && process.versions?.node) {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const guruSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/features/dashboard/pages/GuruDashboardPage.tsx'),
      'utf8'
    );
    const adminSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/features/admin/pages/AdminDashboardPage.tsx'),
      'utf8'
    );
    const kepsekSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/features/kepsek/pages/KepsekDashboardPage.tsx'),
      'utf8'
    );
    dashboardSettingsLoopFree =
      !guruSrc.includes("addEventListener('smart_absensi_settings_updated', refreshSettingsSlice)") &&
      !guruSrc.includes("addEventListener('smart_absensi_settings_updated', refreshSettingsOnPolicyUpdate)") &&
      !adminSrc.includes('const handleExplicitSettingsUpdate = () => {\n      void loadSettings(true);') &&
      !kepsekSrc.includes('const handleSettingsUpdated = () => {\n      void loadSettings(true);');
  }

  assert(
    'Anti-Infinite-Loop Guard: setSettingsLocally skips identical/silent dispatches & dashboards do not loop getSettings(true)',
    settingsEventCount === 0 && dashboardSettingsLoopFree,
    `events=${settingsEventCount}, loopFree=${dashboardSettingsLoopFree}`
  );

  // ── 13. FinOps Fase 2 Regression Guards (SW 30s Bug, Push Cap 3, Session Cache, Leaves Base64, 0 400/404/Realtime) ──
  let finOpsSourceGuardsOk = false;
  let finOpsSourceDetail = '';
  if (typeof process !== 'undefined' && process.versions?.node) {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const swSrc = fs.readFileSync(path.resolve(process.cwd(), 'public/sw-push-handler.js'), 'utf8');
    const notifServiceSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/notification-permission.service.ts'),
      'utf8'
    );
    const notifCloudSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'api/_shared/notifications-cloud.ts'),
      'utf8'
    );
    const notifTargetSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'api/_shared/notification-targeting.ts'),
      'utf8'
    );
    const sbProvSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/providers/supabase-provider.service.ts'),
      'utf8'
    );

    const noSw30sClamp =
      !swSrc.includes('Math.min(rawDelay, 30000)') && swSrc.includes('rawDelay > 60000');
    const noGuruBroadcastPush =
      !notifServiceSrc.includes("targetRoles: ['GURU', 'ADMIN', 'KEPSEK', 'OPERATOR']") &&
      notifServiceSrc.includes("targetRoles: ['ADMIN', 'KEPSEK', 'OPERATOR']");
    const no400or404Probes =
      !notifCloudSrc.includes('PREFS_EXTENDED_COLUMNS') &&
      !notifCloudSrc.includes('voice_config,') &&
      !notifCloudSrc.includes(".from('homeroom_assignments')") &&
      !notifTargetSrc.includes(".from('homeroom_assignments')");
    const noDeadPostgresChanges =
      !/\.on\(\s*['"]postgres_changes['"]/.test(sbProvSrc) &&
      !sbProvSrc.includes(".channel('saga_notif_sync_bus')") &&
      !/\.channel\(/.test(sbProvSrc);
    const usersLoginUsesMaybeSingle = !/\.or\(fallbackOr\)\s*\.single\(\)/.test(sbProvSrc);

    finOpsSourceGuardsOk =
      noSw30sClamp &&
      noGuruBroadcastPush &&
      no400or404Probes &&
      noDeadPostgresChanges &&
      usersLoginUsesMaybeSingle;
    finOpsSourceDetail = `sw=${noSw30sClamp}, push=${noGuruBroadcastPush}, probes=${no400or404Probes}, rt=${noDeadPostgresChanges}, maybe=${usersLoginUsesMaybeSingle}`;
  }
  assert(
    'FinOps Fase 2 Source Guards: 0 SW 30s timer clamp, 0 GURU attendance push broadcast, 0 voice_config/homeroom_assignments probes, 0 dead postgres_changes, 0 users.single()',
    finOpsSourceGuardsOk,
    finOpsSourceDetail
  );

  // 13b. Leaves list queries never pull Base64 attachment_url (on-demand via getLeaveAttachment only)
  const qBeforeLeavesSec = queryLog.length;
  sbProv.invalidateCacheSlice(['leaves']);
  await sbProv.getAllLeaves('tok');
  await sbProv.getUserLeaves('usr_1', 'tok');
  const leaveListQueries = queryLog.slice(qBeforeLeavesSec).filter((q) => q.table === 'leaves' && q.op === 'select');
  const listsExcludeAttachment =
    leaveListQueries.length >= 2 &&
    leaveListQueries.every((q) => typeof q.cols === 'string' && !q.cols.includes('attachment_url'));
  await sbProv.getLeaveAttachment('lev_1', 'tok');
  const leaveAttachQuery = queryLog.slice(qBeforeLeavesSec).find((q) => q.cols === 'attachment_url');
  assert(
    'Leaves Egress Guard: List queries exclude attachment_url and getLeaveAttachment loads lazily on demand',
    listsExcludeAttachment && Boolean(leaveAttachQuery)
  );

  // 13c. Session Auth Warm-Instance L1 Cache (hit skips DB query, logout invalidates cache)
  let sessionSelectCount = 0;
  const mockAuthSecretPrev = process.env.AUTH_JWT_SECRET;
  const { invalidateSessionAuthCache, clearSessionAuthCache } = await import(
    '../../../api/_shared/session-auth'
  );
  const rawTestSessToken = 'saga_sess_finops_cache_test_001';
  const hashedTestSess = hashSessionToken(rawTestSessToken);
  try {
    setServerSupabaseClient({
      from: (table: string) => {
        const b: any = {
          select: () => b,
          eq: () => b,
          maybeSingle: async () => {
            if (table === 'user_sessions') {
              sessionSelectCount++;
              return {
                data: {
                  id: 'sess_cache_1',
                  user_id: 'usr_cache_1',
                  device_uuid: 'dev_1',
                  expires_at: new Date(Date.now() + 3600000).toISOString(),
                  revoked_at: null,
                  last_seen_at: new Date().toISOString(),
                  users: {
                    id: 'usr_cache_1',
                    nip: '9001',
                    full_name: 'Guru Cache Uji',
                    role: 'GURU',
                    position: 'Guru Mapel',
                    account_status: 'ACTIVE',
                    phone_number: '0811111',
                    must_change_pin: false,
                  },
                },
                error: null,
              };
            }
            return { data: null, error: null };
          },
        };
        return b;
      },
    });
    clearSessionAuthCache();
    const firstAuth = await authenticateUser({ headers: { authorization: `Bearer ${rawTestSessToken}` } });
    const secondAuth = await authenticateUser({ headers: { authorization: `Bearer ${rawTestSessToken}` } });
    const dbHitsBeforeLogout = sessionSelectCount;
    invalidateSessionAuthCache({ tokenHash: hashedTestSess });
    const thirdAuth = await authenticateUser({ headers: { authorization: `Bearer ${rawTestSessToken}` } });
    assert(
      'Session Auth L1 Cache: Consecutive requests reuse 75s warm cache (1 DB query) & logout invalidation forces re-check',
      firstAuth.ok && secondAuth.ok && thirdAuth.ok && dbHitsBeforeLogout === 1 && sessionSelectCount === 2,
      `hitsBeforeLogout=${dbHitsBeforeLogout}, totalHits=${sessionSelectCount}`
    );
  } finally {
    clearSessionAuthCache();
    resetServerSupabaseClient();
    if (mockAuthSecretPrev !== undefined) process.env.AUTH_JWT_SECRET = mockAuthSecretPrev;
  }

  // 13d. Push Subscriptions max 3 tokens per user_id enforcement
  const pushHandlerMod = await import('../../../api/push-subscriptions');
  const { signHmacSessionToken } = await import('../../../api/_shared/session-auth');
  const prevSecretPushTest = process.env.AUTH_JWT_SECRET;
  process.env.AUTH_JWT_SECRET = 'finops_push_cap_secret_2026_test_key';
  const storedPushRows: any[] = [
    { id: 'ps_1', user_id: 'usr_push_cap_1', endpoint: 'https://fcm.example/1', p256dh: 'k1', auth: 'a1', updated_at: '2026-12-24T01:00:00Z', last_seen_at: '2026-12-24T01:00:00Z' },
    { id: 'ps_2', user_id: 'usr_push_cap_1', endpoint: 'https://fcm.example/2', p256dh: 'k2', auth: 'a2', updated_at: '2026-12-24T02:00:00Z', last_seen_at: '2026-12-24T02:00:00Z' },
    { id: 'ps_3', user_id: 'usr_push_cap_1', endpoint: 'https://fcm.example/3', p256dh: 'k3', auth: 'a3', updated_at: '2026-12-24T03:00:00Z', last_seen_at: '2026-12-24T03:00:00Z' },
  ];
  try {
    setServerSupabaseClient({
      from: (table: string) => {
        const filters: Array<(r: any) => boolean> = [];
        let op: 'select' | 'upsert' | 'delete' = 'select';
        let upsertRow: any = null;
        const b: any = {
          select: () => b,
          eq: (col: string, val: any) => {
            filters.push((r) => r?.[col] === val);
            return b;
          },
          in: (col: string, vals: any[]) => {
            filters.push((r) => vals.includes(r?.[col]));
            return b;
          },
          order: () => b,
          limit: () => b,
          upsert: (payload: any) => {
            op = 'upsert';
            upsertRow = {
              id: 'ps_4',
              ...payload,
            };
            if (table === 'push_subscriptions') {
              storedPushRows.unshift(upsertRow);
            }
            return b;
          },
          delete: () => {
            op = 'delete';
            return b;
          },
          maybeSingle: async () => {
            if (table === 'users') {
              return { data: { id: 'usr_push_cap_1', role: 'GURU', account_status: 'ACTIVE', full_name: 'Guru Cap' }, error: null };
            }
            const m = (table === 'push_subscriptions' ? storedPushRows : []).find((r) => filters.every((f) => f(r)));
            return { data: m || null, error: null };
          },
          single: async () => ({ data: upsertRow, error: null }),
          then: (resolve: any) => {
            if (op === 'delete' && table === 'push_subscriptions') {
              for (let i = storedPushRows.length - 1; i >= 0; i--) {
                if (filters.every((f) => f(storedPushRows[i]))) {
                  storedPushRows.splice(i, 1);
                }
              }
              return resolve({ data: [], error: null });
            }
            const rows = (table === 'push_subscriptions' ? storedPushRows : []).filter((r) => filters.every((f) => f(r)));
            return resolve({ data: rows, error: null });
          },
        };
        return b;
      },
    });
    const pushToken = signHmacSessionToken('usr_push_cap_1', 'GURU')!;
    let pushCapStatus = 0;
    const mockReq: any = {
      method: 'POST',
      headers: { authorization: `Bearer ${pushToken}` },
      body: { endpoint: 'https://fcm.example/4', p256dh: 'k4', auth: 'a4' },
    };
    const mockRes: any = {
      setHeader: () => {},
      status: (s: number) => {
        pushCapStatus = s;
        return mockRes;
      },
      json: () => mockRes,
      end: () => mockRes,
    };
    await pushHandlerMod.default(mockReq, mockRes);
    assert(
      'Push Subscription Cap: Server limits stored tokens to MAX 3 per user_id',
      pushHandlerMod.MAX_PUSH_SUBSCRIPTIONS_PER_USER === 3 &&
        pushCapStatus === 200 &&
        storedPushRows.length <= 3,
      `cap=${pushHandlerMod.MAX_PUSH_SUBSCRIPTIONS_PER_USER}, status=${pushCapStatus}, remaining=${storedPushRows.length}`
    );
  } finally {
    resetServerSupabaseClient();
    if (prevSecretPushTest !== undefined) process.env.AUTH_JWT_SECRET = prevSecretPushTest;
    else delete process.env.AUTH_JWT_SECRET;
  }

  return {
    suiteName: 'Supabase Egress & Log Ingestion Guard Suite',
    passed,
    failed,
    results,
  };
}

