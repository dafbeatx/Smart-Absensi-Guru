/**
 * SMART ABSENSI GURU — DEVICE BINDING, SESSION REVOCATION, DESKTOP/MOBILE & OFFLINE SECURITY TEST SUITE
 *
 * Tests:
 * 1. Bidirectional enforcement (1 Akun = 1 HP AND 1 HP = 1 Akun)
 * 2. Re-enforcement during QR, Biometric, AttendanceEngine, and Offline-Safe gate
 * 3. Permanent rejection anti-infinite-retry classification
 * 4. Desktop/Laptop non-binding dashboard policy vs strict attendance rejection + "Desktop site" spoofing hint
 * 5. Dual storage persistence recovery (localStorage <-> IndexedDB)
 * 6. Serverless ?action=reset-device RBAC, mandatory reason, user_sessions revocation, audit log & 30d count
 */

import type { TestSuiteResult } from '../test-runner.service';
import { MockProvider } from '../../providers/mock-provider.service';
import { ProviderFactory } from '../../providers/provider-factory';
import { AttendanceEngine } from '../attendance-engine.service';
import { GPSService } from '../gps.service';
import { CONSTANTS } from '../../config/constants';
import {
  classifyClientDevice,
  clearVerifiedDeviceCache,
  getInAppBrowserNotice,
  isInAppBrowser,
  isPermanentDeviceRejectionError,
  reconcilePersistentDeviceUUID,
  saveVerifiedDeviceCache,
  syncCanonicalDeviceUUID,
} from '../../utils/device.utils';
import loginHandler from '../../../api/auth/login';
import {
  hashSessionToken,
  resetServerSupabaseClient,
  setServerSupabaseClient,
} from '../../../api/_shared/session-auth';
import {
  DEVICE_COOKIE_NAME,
  resetDeviceBindingSchemaCacheForTesting,
  signDeviceBindingCookieValue,
  verifyDeviceBindingCookieValue,
} from '../../../api/_shared/device-binding';

function createMockReqRes(options: {
  method: string;
  headers?: Record<string, string>;
  query?: Record<string, string>;
  body?: any;
}) {
  const req = {
    method: options.method,
    headers: options.headers || {},
    query: options.query || {},
    body: options.body || {},
    socket: { remoteAddress: '127.0.0.1' },
  };
  const resHeaders: Record<string, string> = {};
  let statusCode = 200;
  let jsonBody: any = null;
      const res = {
    setHeader(key: string, value: string | string[]) {
      resHeaders[key.toLowerCase()] = value as any;
      return this;
    },
    getHeader(key: string) {
      return resHeaders[key.toLowerCase()];
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: any) {
      jsonBody = payload;
      return this;
    },
    end() {
      return this;
    },
  };
  return { req, res, getStatus: () => statusCode, getJson: () => jsonBody };
}

function createInMemoryServerSupabase() {
  const tables: Record<string, Array<Record<string, any>>> = {
    users: [
      {
        id: 'usr_admin_sec',
        nip: '199001012020011001',
        full_name: 'Admin Sekolah',
        role: 'ADMIN',
        position: 'Operator',
        account_status: 'ACTIVE',
        avatar_url: null,
        phone_number: '081111111111',
        must_change_pin: false,
        is_multi_device_exempt: false,
        pin_hash: hashSessionToken('qwerty'),
        failed_login_count: 0,
        locked_until: null,
      },
      {
        id: 'usr_guru_sec_a',
        nip: '199201012022011002',
        full_name: 'Guru A',
        role: 'GURU',
        position: 'Guru Mapel',
        account_status: 'ACTIVE',
        avatar_url: null,
        phone_number: '082222222222',
        must_change_pin: false,
        is_multi_device_exempt: false,
        pin_hash: hashSessionToken('654321'),
        failed_login_count: 0,
        locked_until: null,
      },
      {
        id: 'usr_guru_sec_b',
        nip: '199301012023011003',
        full_name: 'Guru B',
        role: 'GURU',
        position: 'Guru Mapel',
        account_status: 'ACTIVE',
        avatar_url: null,
        phone_number: '083333333333',
        must_change_pin: false,
        is_multi_device_exempt: false,
      },
    ],
    user_sessions: [
      {
        id: 'sess_admin_1',
        user_id: 'usr_admin_sec',
        token_hash: hashSessionToken('saga_sess_admin_valid'),
        device_uuid: 'uuid_admin_laptop',
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        revoked_at: null,
        last_seen_at: new Date().toISOString(),
      },
      {
        id: 'sess_guru_a_1',
        user_id: 'usr_guru_sec_a',
        token_hash: hashSessionToken('saga_sess_guru_a_valid'),
        device_uuid: 'uuid_hp_a_00001',
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        revoked_at: null,
        last_seen_at: new Date().toISOString(),
      },
      {
        id: 'sess_guru_b_1',
        user_id: 'usr_guru_sec_b',
        token_hash: hashSessionToken('saga_sess_guru_b_valid'),
        device_uuid: 'uuid_hp_b_00002',
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        revoked_at: null,
        last_seen_at: new Date().toISOString(),
      },
    ],
    device_bindings: [],
    device_reset_audit_logs: [],
  };

  const matchRow = (row: Record<string, any>, filters: Array<{ op: string; col: string; val: any }>) =>
    filters.every((f) => {
      if (f.op === 'eq') return row[f.col] === f.val;
      if (f.op === 'neq') return row[f.col] !== f.val;
      if (f.op === 'in') return Array.isArray(f.val) && f.val.includes(row[f.col]);
      if (f.op === 'is') return row[f.col] === f.val;
      if (f.op === 'gte') return String(row[f.col] || '') >= String(f.val || '');
      if (f.op === 'or') {
        const clauses = String(f.val || '').split(',').map((s) => s.trim()).filter(Boolean);
        return clauses.some((clause) => {
          const m = clause.match(/^([^.]+)\.eq\.(.+)$/);
          return m ? String(row[m[1]] || '') === m[2] : false;
        });
      }
      return true;
    });

  return {
    tables,
    from(tableName: string) {
      const filters: Array<{ op: string; col: string; val: any }> = [];
      let mode: 'select' | 'insert' | 'update' | 'delete' = 'select';
      let insertRows: any[] = [];
      let updatePatch: Record<string, any> | null = null;
      let countMode: 'exact' | null = null;
      let headOnly = false;
      let limitVal: number | null = null;

      const exec = (): any => {
        const rows = tables[tableName] || (tables[tableName] = []);
        if (mode === 'insert') {
          const inserted = insertRows.map((r, i) => ({ id: r.id || `${tableName}_${rows.length + i + 1}`, ...r }));
          rows.push(...inserted);
          return { data: limitVal === 1 ? inserted[0] : inserted, error: null };
        }
        const matched = rows.filter((r) => matchRow(r, filters));
        if (mode === 'update' && updatePatch) {
          for (const m of matched) Object.assign(m, updatePatch);
          return { data: matched, error: null };
        }
        if (mode === 'delete') {
          tables[tableName] = rows.filter((r) => !matchRow(r, filters));
          return { data: matched, error: null };
        }
        if (countMode === 'exact' && headOnly) {
          return { data: null, count: matched.length, error: null };
        }
        const sliced = limitVal !== null ? matched.slice(0, limitVal) : matched;
        const enriched =
          tableName === 'user_sessions'
            ? sliced.map((s) => ({
                ...s,
                users: tables.users.find((u) => u.id === s.user_id) || null,
              }))
            : sliced;
        return { data: enriched, error: null };
      };

      const builder: any = {
        select(_cols: string, opts?: { count?: 'exact'; head?: boolean }) {
          if (opts?.count) countMode = opts.count;
          if (opts?.head) headOnly = opts.head;
          return builder;
        },
        insert(payload: any) {
          mode = 'insert';
          insertRows = Array.isArray(payload) ? payload : [payload];
          return builder;
        },
        update(patch: Record<string, any>) {
          mode = 'update';
          updatePatch = patch;
          return builder;
        },
        delete() {
          mode = 'delete';
          return builder;
        },
        eq(col: string, val: any) {
          filters.push({ op: 'eq', col, val });
          return builder;
        },
        neq(col: string, val: any) {
          filters.push({ op: 'neq', col, val });
          return builder;
        },
        in(col: string, val: any[]) {
          filters.push({ op: 'in', col, val });
          return builder;
        },
        is(col: string, val: any) {
          filters.push({ op: 'is', col, val });
          return builder;
        },
        gte(col: string, val: any) {
          filters.push({ op: 'gte', col, val });
          return builder;
        },
        or(expr: string) {
          filters.push({ op: 'or', col: '_or', val: expr });
          return builder;
        },
        limit(n: number) {
          limitVal = n;
          return builder;
        },
        maybeSingle() {
          if (mode === 'insert') {
            const res = exec();
            return Promise.resolve({
              data: Array.isArray(res.data) ? res.data[0] || null : res.data,
              error: res.error,
            });
          }
          limitVal = 1;
          const res = exec();
          return Promise.resolve({
            data: Array.isArray(res.data) ? res.data[0] || null : res.data,
            error: res.error,
          });
        },
        then(onFulfilled: (v: any) => any, onRejected?: (e: any) => any) {
          return Promise.resolve(exec()).then(onFulfilled, onRejected);
        },
      };
      return builder;
    },
  };
}

export async function runDeviceBindingSecurityTestSuite(): Promise<TestSuiteResult> {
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

  const mockProvider = new MockProvider();
  mockProvider.clearDeviceBindingsForTesting();

  // ── 1. Bidirectional Enforcement (1 Akun = 1 HP & 1 HP = 1 Akun) ──
  const hp1 = 'uuid_hp_1_alpha_secure';
  const hp2 = 'uuid_hp_2_beta_secure';

  const bindA = await mockProvider.checkDeviceBinding('usr_a', hp1, 'tok_a');
  const mismatchA = await mockProvider.checkDeviceBinding('usr_a', hp2, 'tok_a');
  const hijackB = await mockProvider.checkDeviceBinding('usr_b', hp1, 'tok_b');
  assert(
    'Device Security 01: Bidirectional check binds Account A->HP1, rejects Account A on HP2, and rejects Account B on HP1',
    bindA.status === 'ACTIVE' &&
      mismatchA.status === 'DIFFERENT_DEVICE' &&
      mismatchA.conflict_type === 'DEVICE_MISMATCH' &&
      hijackB.status === 'DIFFERENT_DEVICE' &&
      hijackB.conflict_type === 'DEVICE_OWNED_BY_OTHER',
    `bindA=${bindA.status}, mismatchA=${mismatchA.conflict_type}, hijackB=${hijackB.conflict_type}`
  );

  // ── 2. Re-enforcement during QR & Biometric scanAttendance + Permanent Reject Classification ──
  let bioHijackRejected = false;
  let bioRejectMsg = '';
  try {
    await mockProvider.scanAttendance({
      token: 'saga_sess_prod_b',
      user_id: 'usr_b',
      qr_seed: 'BIOMETRIC_FINGERPRINT_OK',
      user_lat: CONSTANTS.DEFAULTS.GEOFENCE_LAT,
      user_lng: CONSTANTS.DEFAULTS.GEOFENCE_LNG,
      device_uuid: hp1,
      verification_method: 'BIOMETRIC_GPS',
      attendance_source: 'BIOMETRIC',
    });
  } catch (err: unknown) {
    bioHijackRejected = true;
    bioRejectMsg = err instanceof Error ? err.message : String(err);
  }
  assert(
    'Device Security 02: Biometric scanAttendance rejects shared HP1 with permanent error',
    bioHijackRejected && isPermanentDeviceRejectionError(bioRejectMsg),
    `rejected=${bioHijackRejected}, msg=${bioRejectMsg.slice(0, 80)}`
  );

  // AttendanceEngine QR gate check with real (non-DEV_) token
  const origGetProvider = ProviderFactory.getProvider;
  const origGetCurrentPosition = GPSService.getCurrentPosition;
  ProviderFactory.getProvider = () => mockProvider;
  GPSService.getCurrentPosition = async () => ({
    latitude: CONSTANTS.DEFAULTS.GEOFENCE_LAT,
    longitude: CONSTANTS.DEFAULTS.GEOFENCE_LNG,
    accuracy: 8,
    distanceMeters: 10,
  });
  try {
    const engineMismatch = await AttendanceEngine.executeAttendancePipeline(
      'SAG_TEST_SEED_2026',
      'usr_a',
      'saga_sess_real_a',
      hp2
    );
    assert(
      'Device Security 03: AttendanceEngine fails closed (DEV_001) when Account A scans with HP2',
      engineMismatch.success === false && engineMismatch.error?.code === 'DEV_001',
      `code=${engineMismatch.error?.code}`
    );
  } finally {
    ProviderFactory.getProvider = origGetProvider;
    GPSService.getCurrentPosition = origGetCurrentPosition;
  }

  // ── 3. Offline-Safe Fail-Closed Gate ──
  const origStorageDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const tempMem = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => tempMem.get(k) ?? null,
      setItem: (k: string, v: string) => tempMem.set(k, v),
      removeItem: (k: string) => tempMem.delete(k),
    },
  });

  try {
    clearVerifiedDeviceCache();
    saveVerifiedDeviceCache({ userId: 'usr_a', deviceUUID: hp1, status: 'ACTIVE' });
    const offlineActive = await mockProvider.verifyAttendanceDevice('usr_a', hp1, 'tok_a', { isOfflineMode: true });
    const offlineMismatch = await mockProvider.verifyAttendanceDevice('usr_a', hp2, 'tok_a', { isOfflineMode: true });
    const offlineUnbound = await mockProvider.verifyAttendanceDevice('usr_unbound_c', 'uuid_hp_3_gamma_secure', 'tok_c', {
      isOfflineMode: true,
    });
    assert(
      'Device Security 04: Offline-safe allows cached ACTIVE mobile HP1 and rejects HP2 / unbound C',
      offlineActive.status === 'ACTIVE' &&
        offlineMismatch.status === 'DIFFERENT_DEVICE' &&
        offlineUnbound.status !== 'ACTIVE',
      `active=${offlineActive.status}, mismatch=${offlineMismatch.status}, unbound=${offlineUnbound.status}`
    );
  } finally {
    if (origStorageDesc) {
      Object.defineProperty(globalThis, 'localStorage', origStorageDesc);
    } else {
      delete (globalThis as any).localStorage;
    }
  }

  // ── 4. Desktop/Laptop Policy & Chrome Android "Desktop site" Detection ──
  const origWindowDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    // 4a. Normal Windows Laptop
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0', maxTouchPoints: 0, onLine: true },
    });
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: { protocol: 'https:', hostname: 'smart-absensi-guru.vercel.app' },
        screen: { width: 1366, height: 768 },
        matchMedia: (q: string) => ({ matches: q.includes('any-pointer: fine') }),
      },
    });

    const laptopCheckExisting = await mockProvider.checkDeviceBinding('usr_a', 'uuid_laptop_win_01', 'tok_a');
    const laptopCheckUnbound = await mockProvider.checkDeviceBinding('usr_new_laptop', 'uuid_laptop_win_01', 'tok_n');
    const laptopAttendance = await mockProvider.verifyAttendanceDevice('usr_a', 'uuid_laptop_win_01', 'tok_a');
    assert(
      'Device Security 05: Laptop opens dashboard safely without auto-bind and is blocked from attendance',
      laptopCheckExisting.status === 'ACTIVE' &&
        laptopCheckExisting.is_desktop_mode === true &&
        laptopCheckUnbound.status === 'UNBOUND' &&
        laptopAttendance.status === 'DIFFERENT_DEVICE' &&
        laptopAttendance.conflict_type === 'DESKTOP_NOT_ALLOWED',
      `existing=${laptopCheckExisting.status}, unbound=${laptopCheckUnbound.status}, att=${laptopAttendance.conflict_type}`
    );

    // 4b. Chrome Android with "Desktop site" enabled
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0', maxTouchPoints: 5, onLine: true },
    });
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        location: { protocol: 'https:', hostname: 'smart-absensi-guru.vercel.app' },
        screen: { width: 390, height: 844 },
        matchMedia: (q: string) => ({ matches: q.includes('pointer: coarse') }),
      },
    });
    const desktopSiteClass = classifyClientDevice();
    assert(
      'Device Security 06: Detects Chrome HP "Desktop site" mode via coarse pointer + compact screen',
      desktopSiteClass.isDesktopSiteOnMobile === true &&
        Boolean(desktopSiteClass.desktopSiteWarning?.includes('Situs desktop')),
      `detected=${desktopSiteClass.isDesktopSiteOnMobile}`
    );
  } finally {
    if (origWindowDesc) Object.defineProperty(globalThis, 'window', origWindowDesc);
    else delete (globalThis as any).window;
    if (origNavDesc) Object.defineProperty(globalThis, 'navigator', origNavDesc);
    else delete (globalThis as any).navigator;
  }

  // ── 5. Dual Storage Recovery (localStorage <-> IndexedDB mirror) ──
  const origStorageDesc2 = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const origIdbDesc = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  try {
    const recoveredStorage = new Map<string, string>();
    const idbData = new Map<string, string>([['device_uuid', '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d']]);
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => recoveredStorage.get(k) ?? null,
        setItem: (k: string, v: string) => recoveredStorage.set(k, v),
        removeItem: (k: string) => recoveredStorage.delete(k),
      },
    });
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {
        open: () => {
          const req: any = {
            result: {
              objectStoreNames: { contains: () => true },
              transaction: () => ({
                objectStore: () => ({
                  get: (k: string) => {
                    const getReq: any = { result: idbData.get(k) };
                    setTimeout(() => getReq.onsuccess?.(), 0);
                    return getReq;
                  },
                  put: (v: string, k: string) => idbData.set(k, v),
                }),
                set oncomplete(fn: () => void) {
                  setTimeout(fn, 0);
                },
              }),
              close: () => {},
            },
          };
          setTimeout(() => req.onsuccess?.(), 0);
          return req;
        },
      },
    });

    let callbackUuid = '';
    const finalUuid = await reconcilePersistentDeviceUUID((u) => {
      callbackUuid = u;
    });
    assert(
      'Device Security 07: Recovers wiped localStorage UUID cleanly from IndexedDB mirror',
      finalUuid === '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d' &&
        callbackUuid === '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d' &&
        recoveredStorage.get('smart_absensi_device_uuid') === '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
      `final=${finalUuid}`
    );
  } finally {
    if (origStorageDesc2) Object.defineProperty(globalThis, 'localStorage', origStorageDesc2);
    else delete (globalThis as any).localStorage;
    if (origIdbDesc) Object.defineProperty(globalThis, 'indexedDB', origIdbDesc);
    else delete (globalThis as any).indexedDB;
  }

  // ── 6. Serverless API Enforcement (?action=device-status, ?action=reset-device, revoke user_sessions) ──
  const db = createInMemoryServerSupabase();
  setServerSupabaseClient(db);
  resetDeviceBindingSchemaCacheForTesting();

  try {
    // 6a. Bind Guru A -> HP A and reject Guru B -> HP A on server
    const bindReqA = createMockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer saga_sess_guru_a_valid' },
      query: { action: 'verify-attendance-device' },
      body: {
        device_uuid: 'uuid_hp_a_00001',
        device_category: 'MOBILE_ATTENDANCE',
        device_name: 'Infinix Note 8',
        device_platform: 'ANDROID_APK',
      },
    });
    await loginHandler(bindReqA.req, bindReqA.res);

    const hijackReqB = createMockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer saga_sess_guru_b_valid' },
      query: { action: 'verify-attendance-device' },
      body: {
        device_uuid: 'uuid_hp_a_00001',
        device_category: 'MOBILE_ATTENDANCE',
        device_name: 'Infinix Note 8',
      },
    });
    await loginHandler(hijackReqB.req, hijackReqB.res);
    assert(
      'Device Security 08: Server rejects Guru B using HP owned by Guru A (HTTP 403 DEVICE_OWNED_BY_OTHER)',
      bindReqA.getStatus() === 200 &&
        hijackReqB.getStatus() === 403 &&
        hijackReqB.getJson()?.conflict_type === 'DEVICE_OWNED_BY_OTHER',
      `statusA=${bindReqA.getStatus()}, statusB=${hijackReqB.getStatus()}, conflict=${hijackReqB.getJson()?.conflict_type}`
    );

    // 6b. Non-admin reset blocked (403) & empty reason blocked (400)
    const guruResetTry = createMockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer saga_sess_guru_b_valid' },
      query: { action: 'reset-device' },
      body: { target_user_id: 'usr_guru_sec_a', reason: 'Mau titip absen' },
    });
    await loginHandler(guruResetTry.req, guruResetTry.res);

    const adminNoReason = createMockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer saga_sess_admin_valid' },
      query: { action: 'reset-device' },
      body: { target_user_id: 'usr_guru_sec_a', reason: 'hp' },
    });
    await loginHandler(adminNoReason.req, adminNoReason.res);
    assert(
      'Device Security 09: ?action=reset-device rejects non-admin (403) and short/empty reason (400)',
      guruResetTry.getStatus() === 403 && adminNoReason.getStatus() === 400,
      `guru=${guruResetTry.getStatus()}, noReason=${adminNoReason.getStatus()}`
    );

    // 6c. Admin valid reset clears binding, revokes old user_sessions, logs audit & 30d count
    const adminResetOk = createMockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer saga_sess_admin_valid' },
      query: { action: 'reset-device' },
      body: { target_user_id: 'usr_guru_sec_a', reason: 'Ganti HP baru setelah lapor Tata Usaha' },
    });
    await loginHandler(adminResetOk.req, adminResetOk.res);

    // Old Guru A session token must now fail with 401 AUTH_SESSION_REVOKED
    const oldSessionCheck = createMockReqRes({
      method: 'GET',
      headers: { authorization: 'Bearer saga_sess_guru_a_valid' },
      query: { action: 'session' },
    });
    await loginHandler(oldSessionCheck.req, oldSessionCheck.res);

    const overviewRes = createMockReqRes({
      method: 'GET',
      headers: { authorization: 'Bearer saga_sess_admin_valid' },
      query: { action: 'admin-device-overview' },
    });
    await loginHandler(overviewRes.req, overviewRes.res);

    assert(
      'Device Security 10: Admin reset revokes old sessions (401 REVOKED), writes audit log, and increments 30d counter',
      adminResetOk.getStatus() === 200 &&
        adminResetOk.getJson()?.revokedSessionsCount === 1 &&
        db.tables.device_bindings.length === 0 &&
        db.tables.device_reset_audit_logs.length === 1 &&
        oldSessionCheck.getStatus() === 401 &&
        oldSessionCheck.getJson()?.errorCode === 'AUTH_SESSION_REVOKED' &&
        overviewRes.getJson()?.devicesByUserId?.usr_guru_sec_a?.reset_count_30d === 1,
      `revoked=${adminResetOk.getJson()?.revokedSessionsCount}, sessStatus=${oldSessionCheck.getStatus()}:${oldSessionCheck.getJson()?.errorCode}, count30d=${overviewRes.getJson()?.devicesByUserId?.usr_guru_sec_a?.reset_count_30d}`
    );

    // ── 7. iPadOS 13+, In-App Browser Detection, & Safari ITP First-Party Cookie Resilience ─
    const origWinIpad = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const origNavIpad = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    try {
      // 7a. iPadOS 13+ sends Macintosh UA with maxTouchPoints > 1
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: {
          userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
          platform: 'MacIntel',
          maxTouchPoints: 5,
          onLine: true,
        },
      });
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: {
          location: { protocol: 'https:', hostname: 'smart-absensi-guru-eight.vercel.app' },
          screen: { width: 820, height: 1180 },
          matchMedia: (q: string) => ({ matches: q.includes('pointer: coarse') }),
        },
      });
      const ipadClass = classifyClientDevice();
      assert(
        'Device Security 11: iPadOS 13+ (Macintosh + maxTouchPoints > 1) classified as MOBILE_ATTENDANCE IOS_PWA without Desktop false lock',
        ipadClass.category === 'MOBILE_ATTENDANCE' &&
          ipadClass.platform === 'IOS_PWA' &&
          ipadClass.modelLabel === 'iPad (iPadOS)' &&
          ipadClass.isDesktopSiteOnMobile === false,
        `cat=${ipadClass.category}, plat=${ipadClass.platform}, model=${ipadClass.modelLabel}`
      );

      // 7b. In-App Browser detection (WhatsApp, Instagram, Telegram) vs clean Safari
      assert(
        'Device Security 12: Detects WhatsApp, Instagram, and Telegram in-app browsers while ignoring clean Safari',
        isInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 WhatsApp/2.24') &&
          isInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Instagram 320.0') &&
          isInAppBrowser('Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 Telegram/10.0') &&
          !isInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1') &&
          Boolean(getInAppBrowserNotice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) WhatsApp/2.24')?.includes('Tambah ke Layar Utama'))
      );
    } finally {
      if (origWinIpad) Object.defineProperty(globalThis, 'window', origWinIpad);
      else delete (globalThis as any).window;
      if (origNavIpad) Object.defineProperty(globalThis, 'navigator', origNavIpad);
      else delete (globalThis as any).navigator;
    }

    // 7c. Safari ITP Cookie Signing, Tamper Rejection, Recovery, Anti-Titip-Absen, & Dual Set-Cookie
    const prevAuthSecret = process.env.AUTH_JWT_SECRET;
    process.env.AUTH_JWT_SECRET = 'test_itp_cookie_hmac_secret_2026_key';
    const origStorageItp = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    try {
      const ipadCanonicalUuid = 'a1b2c3d4-e5f6-47a8-9b0c-112233445566';
      const ipadPostItpRandomUuid = 'ffeeddcc-bbaa-4988-8776-554433221100';

      // Initial login for Guru A on iPad -> issues BOTH saga_session and saga_device_id in Set-Cookie array
      const loginIpadReq = createMockReqRes({
        method: 'POST',
        headers: {
          origin: 'https://smart-absensi-guru-eight.vercel.app',
          'x-forwarded-proto': 'https',
        },
        body: {
          identity: '082222222222',
          pin: '654321',
          device_uuid: ipadCanonicalUuid,
          device_model: 'iPad (iPadOS)',
          device_category: 'MOBILE_ATTENDANCE',
          device_platform: 'IOS_PWA',
          device_os: 'iPadOS',
        },
      });
      await loginHandler(loginIpadReq.req, loginIpadReq.res);
      const setCookieHeader = loginIpadReq.res.getHeader('Set-Cookie');
      const cookieArray = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
      const hasSessionCookie = cookieArray.some((c: string) => typeof c === 'string' && c.startsWith('saga_session='));
      const deviceCookieEntry = cookieArray.find((c: string) => typeof c === 'string' && c.startsWith(`${DEVICE_COOKIE_NAME}=`));
      const guruAFreshToken = loginIpadReq.getJson()?.token;

      assert(
        'Device Security 16: Login Set-Cookie preserves both saga_session and HttpOnly HMAC saga_device_id without overwriting',
        loginIpadReq.getStatus() === 200 &&
          hasSessionCookie &&
          Boolean(deviceCookieEntry) &&
          deviceCookieEntry.includes('HttpOnly') &&
          deviceCookieEntry.includes('Secure') &&
          deviceCookieEntry.includes('SameSite=Lax') &&
          deviceCookieEntry.includes('Path=/') &&
          deviceCookieEntry.includes('Max-Age=31536000'),
        `status=${loginIpadReq.getStatus()}, cookies=${cookieArray.length}`
      );

      // Extract raw signed cookie value and verify tamper rejection
      const signedVal = signDeviceBindingCookieValue(ipadCanonicalUuid)!;
      const verifiedValid = verifyDeviceBindingCookieValue(signedVal);
      const verifiedTampered = verifyDeviceBindingCookieValue(`${signedVal.slice(0, -4)}zzzz`);
      assert(
        'Device Security 14: HMAC saga_device_id verifies intact cookie and rejects tampered signature',
        verifiedValid === ipadCanonicalUuid && verifiedTampered === null
      );

      // Safari ITP 7-day wipe: Guru A opens site with brand-new UUID, but first-party saga_device_id cookie survives
      const itpRecoveryRes = createMockReqRes({
        method: 'POST',
        headers: {
          authorization: `Bearer ${guruAFreshToken}`,
          cookie: `${DEVICE_COOKIE_NAME}=${encodeURIComponent(signedVal)}`,
        },
        query: { action: 'verify-attendance-device' },
        body: {
          device_uuid: ipadPostItpRandomUuid,
          device_category: 'MOBILE_ATTENDANCE',
          device_name: 'iPad (iPadOS)',
          device_platform: 'IOS_PWA',
        },
      });
      await loginHandler(itpRecoveryRes.req, itpRecoveryRes.res);

      const itpMem = new Map<string, string>();
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
          getItem: (k: string) => itpMem.get(k) ?? null,
          setItem: (k: string, v: string) => itpMem.set(k, v),
          removeItem: (k: string) => itpMem.delete(k),
        },
      });
      const syncedClientUuid = await syncCanonicalDeviceUUID(itpRecoveryRes.getJson()?.canonicalDeviceUUID);

      assert(
        'Device Security 13: Safari ITP recovery accepts Guru A via valid HMAC cookie, returns canonicalDeviceUUID, & syncs client storage',
        itpRecoveryRes.getStatus() === 200 &&
          itpRecoveryRes.getJson()?.status === 'ACTIVE' &&
          itpRecoveryRes.getJson()?.canonicalDeviceUUID === ipadCanonicalUuid &&
          syncedClientUuid === ipadCanonicalUuid &&
          itpMem.get('smart_absensi_device_uuid') === ipadCanonicalUuid,
        `status=${itpRecoveryRes.getStatus()}, canonical=${itpRecoveryRes.getJson()?.canonicalDeviceUUID}`
      );

      // Anti-Titip Absen post-cache-wipe: Guru B logs in on Guru A's wiped iPad with fresh UUID + surviving saga_device_id cookie
      const titipAbsenRes = createMockReqRes({
        method: 'POST',
        headers: {
          authorization: 'Bearer saga_sess_guru_b_valid',
          cookie: `${DEVICE_COOKIE_NAME}=${encodeURIComponent(signedVal)}`,
        },
        query: { action: 'verify-attendance-device' },
        body: {
          device_uuid: ipadPostItpRandomUuid,
          device_category: 'MOBILE_ATTENDANCE',
          device_name: 'iPad (iPadOS)',
          device_platform: 'IOS_PWA',
        },
      });
      await loginHandler(titipAbsenRes.req, titipAbsenRes.res);
      assert(
        'Device Security 15: Guru B wiping storage on Guru A iPad is still blocked (DEVICE_OWNED_BY_OTHER) via saga_device_id cookie',
        titipAbsenRes.getStatus() === 403 &&
          titipAbsenRes.getJson()?.conflict_type === 'DEVICE_OWNED_BY_OTHER',
        `status=${titipAbsenRes.getStatus()}, conflict=${titipAbsenRes.getJson()?.conflict_type}`
      );

      // Desktop workstation must NEVER receive saga_device_id cookie or honor cookie recovery
      const deskCheck = createMockReqRes({
        method: 'POST',
        headers: {
          authorization: `Bearer ${guruAFreshToken}`,
          cookie: `${DEVICE_COOKIE_NAME}=${encodeURIComponent(signedVal)}`,
          'x-forwarded-proto': 'https',
        },
        query: { action: 'device-status' },
        body: {
          device_uuid: 'uuid_desktop_macbook_999',
          device_category: 'DESKTOP_WORKSTATION',
          device_platform: 'DESKTOP_WEB',
          device_name: 'Laptop / PC (macOS)',
        },
      });
      await loginHandler(deskCheck.req, deskCheck.res);
      const deskCookie = deskCheck.res.getHeader('Set-Cookie');
      assert(
        'Device Security 17: Desktop workstation never receives or honors saga_device_id cookie',
        deskCheck.getStatus() === 200 &&
          deskCheck.getJson()?.is_desktop_mode === true &&
          !deskCookie
      );
    } finally {
      if (origStorageItp) Object.defineProperty(globalThis, 'localStorage', origStorageItp);
      else delete (globalThis as any).localStorage;
      if (prevAuthSecret === undefined) delete process.env.AUTH_JWT_SECRET;
      else process.env.AUTH_JWT_SECRET = prevAuthSecret;
    }
  } finally {
    resetServerSupabaseClient();
    resetDeviceBindingSchemaCacheForTesting();
    mockProvider.clearDeviceBindingsForTesting();
  }

  return {
    suiteName: 'Device Binding Security, Offline-Safe, & Session Revocation Suite',
    passed,
    failed,
    results,
  };
}
