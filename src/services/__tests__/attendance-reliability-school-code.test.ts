import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { TestResultItem, TestSuiteResult } from '../test-runner.service';
import teachingSchedulesHandler from '../../../api/admin/teaching-schedules';
import {
  handleGetSchoolCodeStatus,
  handleIssueSchoolCode,
  handleRevokeSchoolCode,
  handleSubmitSchoolCode,
} from '../../../api/_shared/attendance-fallback-cloud';
import {
  hashSessionToken,
  resetServerSupabaseClient,
  setServerSupabaseClient,
  type AuthSuccessContext,
} from '../../../api/_shared/session-auth';
import { GPSService, type GeolocationLike } from '../gps.service';
import { executeBoundedAttendanceRequest } from '../../repositories/AttendanceRepository';
import { MockProvider } from '../../providers/mock-provider.service';
import { ProviderFactory } from '../../providers/provider-factory';
import { useAuthStore } from '../../store/useAuthStore';
import { CONSTANTS } from '../../config/constants';
import { getTodayDateInJakarta } from '../../utils/time.utils';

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
  let statusCode = 200;
  let responseData: any = null;
  const headersSet: Record<string, string> = {};

  const res = {
    setHeader: (name: string, value: string) => {
      headersSet[name.toLowerCase()] = value;
      return res;
    },
    getHeader: (name: string) => headersSet[name.toLowerCase()],
    status: (code: number) => {
      statusCode = code;
      return res;
    },
    json: (data: any) => {
      responseData = data;
      return res;
    },
    end: () => res,
    getStatus: () => statusCode,
    getBody: () => responseData,
  };
  return { req, res };
}

function makeAuthCtx(userId: string, role: string, fullName: string): AuthSuccessContext {
  return {
    ok: true,
    userId,
    role,
    sessionId: `sess_${userId}`,
    user: {
      id: userId,
      full_name: fullName,
      role,
      nip: null,
      position: 'Pendidik',
      avatar_url: null,
      phone_number: '081200000000',
    },
  };
}

function createInMemorySupabaseForSchoolCode(options?: {
  holidays?: any[];
  existingAttendance?: any[];
}) {
  const codesTable: any[] = [];
  const attemptsTable: any[] = [];
  const attendanceTable: any[] = [...(options?.existingAttendance || [])];
  const holidaysTable: any[] = [...(options?.holidays || [])];
  const pointHistoryTable: any[] = [];
  const settingsRows = [
    { key: 'work_checkin_start', value: '06:00' },
    { key: 'work_checkin_end', value: '07:30' },
    { key: 'work_checkout_start', value: '12:00' },
    { key: 'friday_checkout_start', value: '10:00' },
    { key: 'auto_attendance_allow_override_scan', value: 'true' },
  ];

  const getRows = (table: string): any[] => {
    if (table === 'school_attendance_codes') return codesTable;
    if (table === 'school_attendance_code_attempts') return attemptsTable;
    if (table === 'attendance') return attendanceTable;
    if (table === 'holidays') return holidaysTable;
    if (table === 'system_settings') return settingsRows;
    if (table === 'teacher_point_history') return pointHistoryTable;
    return [];
  };

  const client: any = {
    from: (table: string) => {
      const filters: Array<(r: any) => boolean> = [];
      let op: 'select' | 'insert' | 'update' | 'upsert' = 'select';
      let payload: any = null;
      let orderCol: string | null = null;
      let orderAsc = true;
      let limitNum: number | null = null;

      const applyFilters = (rows: any[]) => rows.filter((r) => filters.every((fn) => fn(r)));

      const execute = (): { data: any; error: any } => {
        const target = getRows(table);
        if (op === 'insert') {
          const items = Array.isArray(payload) ? payload : [payload];
          for (const item of items) {
            target.push({ ...item });
          }
          return { data: items.length === 1 ? items[0] : items, error: null };
        }
        if (op === 'upsert') {
          const items = Array.isArray(payload) ? payload : [payload];
          for (const item of items) {
            let idx = -1;
            if (table === 'school_attendance_code_attempts') {
              idx = target.findIndex(
                (r) => r.user_id === item.user_id && r.attempt_date === item.attempt_date
              );
            } else if (item.id) {
              idx = target.findIndex((r) => r.id === item.id);
            }
            if (idx >= 0) {
              target[idx] = { ...target[idx], ...item };
            } else {
              target.push({ ...item });
            }
          }
          return { data: items, error: null };
        }
        if (op === 'update') {
          const matched = applyFilters(target);
          for (const row of matched) {
            Object.assign(row, payload);
          }
          return { data: matched, error: null };
        }

        let res = applyFilters([...target]);
        if (orderCol) {
          res.sort((a, b) => {
            const va = String(a[orderCol!] || '');
            const vb = String(b[orderCol!] || '');
            return orderAsc ? va.localeCompare(vb) : vb.localeCompare(va);
          });
        }
        if (limitNum !== null) {
          res = res.slice(0, limitNum);
        }
        return { data: res, error: null };
      };

      const builder: any = {
        select: () => builder,
        insert: (data: any) => {
          op = 'insert';
          payload = data;
          return builder;
        },
        update: (data: any) => {
          op = 'update';
          payload = data;
          return builder;
        },
        upsert: (data: any) => {
          op = 'upsert';
          payload = data;
          return builder;
        },
        eq: (col: string, val: any) => {
          filters.push((r) => r[col] === val);
          return builder;
        },
        in: (col: string, vals: any[]) => {
          filters.push((r) => vals.includes(r[col]));
          return builder;
        },
        is: (col: string, val: any) => {
          filters.push((r) => (r[col] ?? null) === val);
          return builder;
        },
        gt: (col: string, val: any) => {
          filters.push((r) => String(r[col] || '') > String(val));
          return builder;
        },
        lte: (col: string, val: any) => {
          filters.push((r) => String(r[col] || '') <= String(val));
          return builder;
        },
        order: (col: string, opts?: { ascending?: boolean }) => {
          orderCol = col;
          orderAsc = opts?.ascending !== false;
          return builder;
        },
        limit: (n: number) => {
          limitNum = n;
          return builder;
        },
        single: async () => {
          const out = execute();
          const row = Array.isArray(out.data) ? out.data[0] || null : out.data;
          return { data: row, error: out.error };
        },
        maybeSingle: async () => {
          const out = execute();
          const row = Array.isArray(out.data) ? out.data[0] || null : out.data;
          return { data: row, error: out.error };
        },
        then: (resolve: any, reject?: any) => Promise.resolve(execute()).then(resolve, reject),
      };

      return builder;
    },
  };

  return { client, codesTable, attemptsTable, attendanceTable, holidaysTable };
}

export async function runAttendanceReliabilitySchoolCodeTestSuite(): Promise<TestSuiteResult> {
  const results: TestResultItem[] = [];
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

  const origAuthState = useAuthStore.getState();
  const origProvider = ProviderFactory.getProvider();

  try {
    // ── 1. GPS 2-Stage Indoor Fallback & Error Separation ───────────────────────
    GPSService.resetStateForTesting();
    const schoolLat = CONSTANTS.DEFAULTS.GEOFENCE_LAT;
    const schoolLng = CONSTANTS.DEFAULTS.GEOFENCE_LNG;
    const stageFlagsSeen: boolean[] = [];

    const indoorFallbackGeo: GeolocationLike = {
      getCurrentPosition: (success, error, opts) => {
        const highAcc = Boolean(opts?.enableHighAccuracy);
        stageFlagsSeen.push(highAcc);
        if (highAcc) {
          error?.({ code: 3, message: 'Timeout' } as GeolocationPositionError);
          return;
        }
        success({
          coords: {
            latitude: schoolLat,
            longitude: schoolLng,
            accuracy: 42,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
            speed: null,
          },
          timestamp: Date.now(),
        } as GeolocationPosition);
      },
      watchPosition: () => 1,
      clearWatch: () => {},
    };

    let indoorResolvedOk = false;
    try {
      const coords = await GPSService.getCurrentPosition(schoolLat, schoolLng, {
        geolocationProvider: indoorFallbackGeo,
        minSamples: 1,
        maxSamples: 2,
        sampleIntervalMs: 0,
        hardTimeoutMs: 2500,
      });
      indoorResolvedOk =
        coords.accuracy === 42 &&
        stageFlagsSeen.includes(true) &&
        stageFlagsSeen.includes(false);
    } catch {
      indoorResolvedOk = false;
    }
    assert(
      'GPS Indoor Fallback 01: Timeout stage-1 (highAccuracy=true) falls back cleanly to stage-2 (highAccuracy=false)',
      indoorResolvedOk,
      `stages=${JSON.stringify(stageFlagsSeen)}`
    );

    // Code 2/3 total failure throws GPS_006 (not GPS_001)
    const weakIndoorGeo: GeolocationLike = {
      getCurrentPosition: (_s, error) => {
        error?.({ code: 2, message: 'Position unavailable' } as GeolocationPositionError);
      },
      watchPosition: () => 1,
      clearWatch: () => {},
    };
    let weakCode = '';
    try {
      await GPSService.getCurrentPosition(schoolLat, schoolLng, {
        geolocationProvider: weakIndoorGeo,
        minSamples: 1,
        maxSamples: 2,
        sampleIntervalMs: 0,
        hardTimeoutMs: 1500,
      });
    } catch (err: any) {
      weakCode = String(err?.code || '');
    }
    assert(
      'GPS Error Separation 02: Weak indoor unavailability (code 2) throws GPS_006 distinctly from permission denied',
      weakCode === 'GPS_006',
      `code=${weakCode}`
    );

    // Code 1 permission denied throws GPS_001 immediately without Stage 2 fallback
    const deniedStages: boolean[] = [];
    const deniedGeo: GeolocationLike = {
      getCurrentPosition: (_s, error, opts) => {
        deniedStages.push(Boolean(opts?.enableHighAccuracy));
        error?.({ code: 1, message: 'Permission denied' } as GeolocationPositionError);
      },
      watchPosition: () => 1,
      clearWatch: () => {},
    };
    let deniedCode = '';
    try {
      await GPSService.getCurrentPosition(schoolLat, schoolLng, {
        geolocationProvider: deniedGeo,
        minSamples: 1,
        maxSamples: 3,
        sampleIntervalMs: 0,
        hardTimeoutMs: 1500,
      });
    } catch (err: any) {
      deniedCode = String(err?.code || '');
    }
    assert(
      'GPS Error Separation 03: Permission denied (code 1) fails fast with GPS_001 and skips Stage 2 fallback',
      deniedCode === 'GPS_001' && deniedStages.length === 1 && deniedStages[0] === true,
      `code=${deniedCode}, attempts=${deniedStages.length}`
    );

    // ── 2. Server Proxy RBAC, Issue/Rotate/Revoke, Rate Limit, Holiday & Device Guard ──
    const todayWib = getTodayDateInJakarta();
    const fixedMorningNow = new Date(`${todayWib}T07:10:00+07:00`);
    const fixedCheckoutNow = new Date(`${todayWib}T13:15:00+07:00`);
    const dbState = createInMemorySupabaseForSchoolCode();
    setServerSupabaseClient(dbState.client);

    const adminAuth = makeAuthCtx('usr_admin_1', 'ADMIN', 'Admin Sekolah');
    const operatorAuth = makeAuthCtx('usr_op_1', 'OPERATOR', 'Operator Sekolah');
    const guruAuth = makeAuthCtx('usr_guru_1', 'GURU', 'Bu Siti');
    const depsOk = {
      now: fixedMorningNow,
      deviceEvaluator: async (p: any) => ({
        status: p.deviceUuid === 'DEV_BOUND_1' ? ('ACTIVE' as const) : ('DIFFERENT_DEVICE' as const),
        message: p.deviceUuid === 'DEV_BOUND_1' ? 'OK' : 'Perangkat tidak sesuai dengan HP terdaftar.',
      }),
    };

    const guruIssueDenied = await handleIssueSchoolCode({ body: {} }, guruAuth, depsOk);
    const guruRevokeDenied = await handleRevokeSchoolCode({ body: {} }, guruAuth, depsOk);
    assert(
      'School Code RBAC 04: GURU cannot issue or revoke dynamic School Attendance Code',
      guruIssueDenied.status === 403 && guruRevokeDenied.status === 403,
      `issue=${guruIssueDenied.status}, revoke=${guruRevokeDenied.status}`
    );

    const issuedRes1 = await handleIssueSchoolCode({ body: { session_type: 'DAILY' } }, operatorAuth, depsOk);
    const code1 = issuedRes1.body?.data?.code || '';
    const issuedRes2 = await handleIssueSchoolCode({ body: { session_type: 'DAILY' } }, adminAuth, depsOk);
    const code2 = issuedRes2.body?.data?.code || '';

    const guruStatusRes = await handleGetSchoolCodeStatus({}, guruAuth, depsOk);
    const adminStatusRes = await handleGetSchoolCodeStatus({}, adminAuth, depsOk);
    const revokedOldCount = dbState.codesTable.filter((c) => c.code_value === code1 && !c.is_active).length;

    assert(
      'School Code Issue & Rotation 05: Rotation invalidates old code and GURU status hides plain code',
      issuedRes1.status === 201 &&
        issuedRes2.status === 201 &&
        code1.length === 6 &&
        code2.length === 6 &&
        code1 !== code2 &&
        revokedOldCount === 1 &&
        guruStatusRes.body?.data?.hasActiveCode === true &&
        guruStatusRes.body?.data?.activeCode?.code === undefined &&
        adminStatusRes.body?.data?.activeCode?.code === code2,
      `code1=${code1}, code2=${code2}`
    );

    // Device binding enforcement
    const deviceRejectRes = await handleSubmitSchoolCode(
      { body: { code: code2, device_uuid: 'OTHER_PHONE' } },
      guruAuth,
      depsOk
    );
    assert(
      'School Code Security 06: Different device UUID is blocked with 403 DEVICE_BINDING_ERROR',
      deviceRejectRes.status === 403 && deviceRejectRes.body?.errorCode === 'DEVICE_BINDING_ERROR',
      `status=${deviceRejectRes.status}, code=${deviceRejectRes.body?.errorCode}`
    );

    // Rate limit enforcement after 5 wrong code submissions
    let lockedRes: any = null;
    for (let i = 0; i < 5; i++) {
      lockedRes = await handleSubmitSchoolCode(
        { body: { code: 'ZZZZZZ', device_uuid: 'DEV_BOUND_1' } },
        guruAuth,
        depsOk
      );
    }
    const afterLockRes = await handleSubmitSchoolCode(
      { body: { code: code2, device_uuid: 'DEV_BOUND_1' } },
      guruAuth,
      depsOk
    );
    assert(
      'School Code Rate Limit 07: 5 failed code attempts trigger 429 lockout even for subsequent valid code',
      lockedRes?.status === 429 && afterLockRes.status === 429,
      `5th=${lockedRes?.status}, postLock=${afterLockRes.status}`
    );

    // Clear lock for holiday & valid attendance tests
    dbState.attemptsTable.length = 0;

    // Holiday Guard: locked holiday blocks CHECK_IN
    dbState.holidaysTable.push({
      id: 'hol_lock_test',
      date: todayWib,
      end_date: todayWib,
      name: 'Hari Raya Test',
      type: 'NATIONAL_HOLIDAY',
      category_type: 'HOLIDAY',
      is_holiday: true,
      allow_attendance: false,
    });
    const holidayBlockedRes = await handleSubmitSchoolCode(
      { body: { code: code2, device_uuid: 'DEV_BOUND_1' } },
      guruAuth,
      depsOk
    );
    assert(
      'School Code Holiday Guard 08: Blocks CHECK_IN when Holiday is locked (HOLIDAY_ATTENDANCE_BLOCKED)',
      holidayBlockedRes.status === 403 &&
        holidayBlockedRes.body?.errorCode === 'HOLIDAY_ATTENDANCE_BLOCKED',
      `status=${holidayBlockedRes.status}, code=${holidayBlockedRes.body?.errorCode}`
    );

    // Toggle holiday allow_attendance=true allows valid CHECK_IN, then revoke blocks submission
    dbState.holidaysTable[0].allow_attendance = true;
    const validCheckInRes = await handleSubmitSchoolCode(
      { body: { code: code2, device_uuid: 'DEV_BOUND_1' } },
      guruAuth,
      depsOk
    );
    const savedRow = dbState.attendanceTable.find((a) => a.user_id === 'usr_guru_1');

    // Lock holiday again in afternoon -> CHECK_OUT MUST still succeed since guru already checked in
    dbState.holidaysTable[0].allow_attendance = false;
    const checkoutDeps = { ...depsOk, now: fixedCheckoutNow };
    const validCheckOutRes = await handleSubmitSchoolCode(
      { body: { code: code2, device_uuid: 'DEV_BOUND_1' } },
      guruAuth,
      checkoutDeps
    );

    assert(
      'School Code Attendance Flow 09: Records CHECK_IN (verification_method=SCHOOL_CODE) & permits CHECK_OUT even if holiday toggles later',
      validCheckInRes.status === 200 &&
        validCheckInRes.body?.data?.attendance_action === 'CHECK_IN' &&
        savedRow?.verification_method === 'SCHOOL_CODE' &&
        validCheckOutRes.status === 200 &&
        validCheckOutRes.body?.data?.attendance_action === 'CHECK_OUT',
      `in=${validCheckInRes.status}, out=${validCheckOutRes.status}, method=${savedRow?.verification_method}`
    );

    // Revoke blocks usage immediately
    await handleRevokeSchoolCode({ body: {} }, adminAuth, depsOk);
    const afterRevokeRes = await handleSubmitSchoolCode(
      { body: { code: code2, device_uuid: 'DEV_BOUND_1' } },
      makeAuthCtx('usr_guru_2', 'GURU', 'Pak Ahmad'),
      depsOk
    );
    assert(
      'School Code Revoke 10: Revoked code cannot be used (400 INVALID_SCHOOL_CODE)',
      afterRevokeRes.status === 400 && afterRevokeRes.body?.errorCode === 'INVALID_SCHOOL_CODE',
      `status=${afterRevokeRes.status}`
    );

    // Unauthenticated API gate via teachingSchedulesHandler
    const { req: unauthReq, res: unauthRes } = createMockReqRes({
      method: 'GET',
      query: { action: 'school_code_status' },
    });
    await teachingSchedulesHandler(unauthReq, unauthRes);
    assert(
      'Server Route Auth 11: Unauthenticated school_code_status request fails closed (401)',
      unauthRes.getStatus() === 401,
      `status=${unauthRes.getStatus()}`
    );

    // Also test MockProvider compatibility
    const mockProvider = new MockProvider();
    ProviderFactory.setProvider(mockProvider);
    useAuthStore.setState({
      user: {
        id: 'usr_mock_admin',
        full_name: 'Admin Mock',
        nip: '001',
        role: 'ADMIN',
        position: 'Admin',
        phone_number: '08111',
        account_status: 'ACTIVE',
        pin_hash: hashSessionToken('123456'),
      } as any,
      token: 'MOCK_ADMIN_TOKEN',
    });
    const mockIssued = await mockProvider.issueSchoolAttendanceCode({ session_type: 'DAILY' }, 'MOCK_ADMIN_TOKEN');
    const mockStatus = await mockProvider.getSchoolAttendanceCodeStatus('MOCK_ADMIN_TOKEN');
    assert(
      'MockProvider Compatibility 12: issueSchoolAttendanceCode & getSchoolAttendanceCodeStatus work cleanly',
      Boolean(mockIssued.code && mockIssued.code.length === 6) &&
        mockStatus.hasActiveCode === true &&
        mockStatus.activeCode?.code === mockIssued.code
    );

    // ── 3. Bounded Network Retry Guard ──────────────────────────────────────────
    let transientCalls = 0;
    const retrySuccess = await executeBoundedAttendanceRequest(
      async () => {
        transientCalls++;
        if (transientCalls < 3) {
          throw new Error('Failed to fetch');
        }
        return 'OK_AFTER_RETRY';
      },
      { maxRetries: 2, retryDelaysMs: [0, 0], timeoutMs: 2000 }
    );

    let permanentCalls = 0;
    let permanentRejected = false;
    try {
      await executeBoundedAttendanceRequest(
        async () => {
          permanentCalls++;
          throw new Error('Absensi Ditolak! (Kode: HOLIDAY_ATTENDANCE_BLOCKED)');
        },
        { maxRetries: 2, retryDelaysMs: [0, 0], timeoutMs: 2000 }
      );
    } catch {
      permanentRejected = true;
    }

    assert(
      'Bounded Network Retry 13: Retries transient failures up to max 2x and never retries HOLIDAY_ATTENDANCE_BLOCKED',
      retrySuccess === 'OK_AFTER_RETRY' &&
        transientCalls === 3 &&
        permanentRejected &&
        permanentCalls === 1,
      `transientCalls=${transientCalls}, permanentCalls=${permanentCalls}`
    );

    // ── 4. Static Architectural, Free Tier & Anti-Emoji Compliance ───────────────
    const rootDir = process.cwd();
    const apiFiles = fs
      .readdirSync(path.join(rootDir, 'api'), { recursive: true })
      .filter((f) => {
        const str = String(f).replace(/\\/g, '/');
        return str.endsWith('.ts') && !str.startsWith('_shared/');
      });

    const fallbackCloudSrc = fs.readFileSync(
      path.join(rootDir, 'api/_shared/attendance-fallback-cloud.ts'),
      'utf8'
    );
    const hasSelectStar = fallbackCloudSrc.includes(".select('*')");

    const uiFilesToCheck = [
      'src/features/attendance/components/SchoolCodeAttendanceModal.tsx',
      'src/features/admin/components/SchoolCodeManagerCard.tsx',
      'src/features/guru/components/AttendanceMethodChoiceModal.tsx',
    ];
    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u;
    const anyUiEmoji = uiFilesToCheck.some((rel) =>
      emojiRegex.test(fs.readFileSync(path.join(rootDir, rel), 'utf8'))
    );

    const sql88A = fs.readFileSync(
      path.join(rootDir, 'sql/88A_attendance_fallback_schema.sql'),
      'utf8'
    );
    const sql88B = fs.readFileSync(
      path.join(rootDir, 'sql/88B_attendance_fallback_rls.sql'),
      'utf8'
    );
    const sqlHardened =
      sql88A.includes('ENABLE ROW LEVEL SECURITY') &&
      sql88B.includes('REVOKE ALL') &&
      sql88B.includes('TO service_role');

    assert(
      `Static Guard 14: Vercel api/ count <= 12 (actual=${apiFiles.length}), zero .select('*'), 0 UI emoji, and SQL 88A/88B hardened`,
      apiFiles.length <= 12 && !hasSelectStar && !anyUiEmoji && sqlHardened,
      `apiCount=${apiFiles.length}, selectStar=${hasSelectStar}, emoji=${anyUiEmoji}, sql=${sqlHardened}`
    );

    // Ensure unused crypto import doesn't warn (touch hash reference cleanly)
    void crypto;
  } finally {
    resetServerSupabaseClient();
    GPSService.resetStateForTesting();
    ProviderFactory.setProvider(origProvider);
    useAuthStore.setState(origAuthState);
  }

  return {
    suiteName: 'Attendance Reliability & Dynamic School Code Guard (Wave 1)',
    passed,
    failed,
    results,
  };
}
