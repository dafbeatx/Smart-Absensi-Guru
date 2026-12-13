/**
 * SMART ABSENSI GURU — SUPABASE EGRESS & LOG INGESTION GUARD TEST SUITE
 * Verifies L1 caching, cache invalidation, dedupeRequest, system_settings core key filtering,
 * Realtime channel cleanup & event filtering, session last_seen_at write throttling, and MockProvider compatibility.
 */

import { SupabaseProvider } from '../../providers/supabase-provider.service';
import { MockProvider } from '../../providers/mock-provider.service';
import { ProviderFactory } from '../../providers/provider-factory';
import { initSettingsRealtimeSync } from '../../store/useSettingsStore';
import {
  authenticateUser,
  hashSessionToken,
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
        }
        return resolve({ data, error: null });
      },
    };
    return builder;
  };

  (sbProv as any).client = {
    from: (table: string) => createQueryBuilder(table),
    getChannels: () => [],
    realtime: { isConnected: () => false, connect: () => {}, disconnect: () => Promise.resolve() },
    removeChannel: (ch: any) => {
      removedChannels.push(ch);
    },
    channel: (name: string) => {
      const chObj: any = {
        name,
        on: (_ev: string, filter: any, cb: (p: any) => void) => {
          const tableKey = filter?.table || filter?.event || name;
          realtimeHandlers[tableKey] = cb;
          return chObj;
        },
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

  // ── 3. Server Auth last_seen_at Write Throttle & Security Preservation ──────────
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
    // Recent last_seen_at (2 minutes ago) -> should SKIP update write
    sessionUpdateCount = 0;
    setServerSupabaseClient(
      makeMockSessionClient(new Date(Date.now() - 2 * 60 * 1000).toISOString()) as any
    );
    const freshAuth = await authenticateUser({ headers: { authorization: `Bearer ${validToken}` } });
    assert(
      'Session Write Throttle (Fresh): Skips UPDATE last_seen_at within 30m window & omits avatar_url by default',
      freshAuth.ok === true && sessionUpdateCount === 0 && !userColsRequested.includes('avatar_url')
    );

    // Stale last_seen_at (45 minutes ago) -> should perform update write + includeAvatar fetches avatar_url
    sessionUpdateCount = 0;
    setServerSupabaseClient(
      makeMockSessionClient(new Date(Date.now() - 45 * 60 * 1000).toISOString()) as any
    );
    const staleAuth = await authenticateUser(
      { headers: { authorization: `Bearer ${validToken}` } },
      { includeAvatar: true }
    );
    assert(
      'Session Write Throttle (Stale): Updates last_seen_at after 30m and fetches avatar_url only when requested',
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

