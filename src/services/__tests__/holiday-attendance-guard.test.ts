import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { TestResultItem, TestSuiteResult } from '../test-runner.service';
import teachingSchedulesHandler from '../../../api/admin/teaching-schedules';
import {
  hashSessionToken,
  resetServerSupabaseClient,
  setServerSupabaseClient,
} from '../../../api/_shared/session-auth';
import { runAutoCheckout } from '../../../api/_shared/auto-checkout';
import { ProviderFactory } from '../../providers/provider-factory';
import { MockProvider } from '../../providers/mock-provider.service';
import { AttendanceRepository } from '../../repositories/AttendanceRepository';
import { AttendanceEngine } from '../attendance-engine.service';
import { isPermanentOfflineSyncError } from '../offline-sync.service';
import { GPSService } from '../gps.service';
import { QRValidationService } from '../qr-validation.service';
import { indexedDBService } from '../indexed-db.service';
import { useAuthStore } from '../../store/useAuthStore';
import { CONSTANTS } from '../../config/constants';
import {
  doesDateRangeIncludeSaturday,
  doesDateRangeIncludeWeekend,
  formatHolidayDateRange,
  getTodayDateInJakarta,
  getUpcomingSaturdaysWib,
  isDateOffDay,
  isHolidayRangeMatch,
} from '../../utils/time.utils';
import type { HolidayRecord, SystemSettings } from '../../types/database.types';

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

function createHolidayCloudMockSupabase(options?: { simulateMissingRangeColsOnFirstWrite?: boolean }) {
  const nowIso = new Date().toISOString();
  const expIso = new Date(Date.now() + 86_400_000).toISOString();

  const tokenAdmin = 'saga_sess_hol_admin_secret';
  const tokenKepsek = 'saga_sess_hol_kepsek_secret';
  const tokenGuru = 'saga_sess_hol_guru_secret';

  const users: any[] = [
    {
      id: 'usr_hol_admin',
      nip: '198001012010011001',
      full_name: 'Admin Sekolah',
      role: 'ADMIN',
      position: 'Administrator',
      account_status: 'ACTIVE',
      is_active: true,
    },
    {
      id: 'usr_hol_kepsek',
      nip: '197501012005011002',
      full_name: 'Kepala Sekolah',
      role: 'KEPSEK',
      position: 'Kepala Sekolah',
      account_status: 'ACTIVE',
      is_active: true,
    },
    {
      id: 'usr_hol_guru',
      nip: '199201012020011003',
      full_name: 'Guru Mapel',
      role: 'GURU',
      position: 'Guru Matematika',
      account_status: 'ACTIVE',
      is_active: true,
    },
  ];

  const sessions = new Map<string, any>([
    [
      hashSessionToken(tokenAdmin),
      { id: 'sess_ha', user_id: 'usr_hol_admin', device_uuid: 'dev_ha', revoked_at: null, last_seen_at: nowIso, expires_at: expIso },
    ],
    [
      hashSessionToken(tokenKepsek),
      { id: 'sess_hk', user_id: 'usr_hol_kepsek', device_uuid: 'dev_hk', revoked_at: null, last_seen_at: nowIso, expires_at: expIso },
    ],
    [
      hashSessionToken(tokenGuru),
      { id: 'sess_hg', user_id: 'usr_hol_guru', device_uuid: 'dev_hg', revoked_at: null, last_seen_at: nowIso, expires_at: expIso },
    ],
  ]);

  const holidays: any[] = [];
  const attendance: any[] = [];
  const settings: any[] = [
    { key: 'auto_attendance_enabled', value: 'true' },
    { key: 'auto_checkout_enabled', value: 'true' },
    { key: 'auto_attendance_skip_holidays', value: 'true' },
    { key: 'saturday_is_holiday', value: 'true' },
    { key: 'sunday_is_holiday', value: 'true' },
    { key: 'work_checkout_start', value: '14:30' },
    { key: 'friday_checkout_start', value: '11:30' },
    { key: 'auto_checkout_points', value: '2' },
  ];
  let simulatedMissingCols = Boolean(options?.simulateMissingRangeColsOnFirstWrite);

  const client: any = {
    __holidays: holidays,
    __attendance: attendance,
    from: (table: string) => {
      const state: {
        mode: 'select' | 'insert' | 'update' | 'delete';
        cols?: string;
        payload?: any;
        filters: Array<{ op: string; col: string; val: any }>;
        limitVal?: number;
      } = { mode: 'select', filters: [] };

      const applyFilters = (rows: any[]) =>
        rows.filter((r) =>
          state.filters.every((f) => {
            if (f.op === 'eq') return r[f.col] === f.val;
            if (f.op === 'lte') return String(r[f.col] ?? '') <= String(f.val ?? '');
            if (f.op === 'gte') return String(r[f.col] ?? '') >= String(f.val ?? '');
            if (f.op === 'in') return Array.isArray(f.val) && f.val.includes(r[f.col]);
            if (f.op === 'is') return f.val === null ? (r[f.col] ?? null) === null : r[f.col] === f.val;
            return true;
          })
        );

      const execute = async () => {
        if (table === 'user_sessions') {
          if (state.mode === 'select') {
            const hashFilter = state.filters.find((f) => f.col === 'token_hash')?.val;
            const row = hashFilter ? sessions.get(hashFilter) || null : null;
            const enriched = row ? { ...row, users: users.find((u) => u.id === row.user_id) || null } : null;
            return { data: enriched ? [enriched] : [], error: null };
          }
          return { data: null, error: null };
        }
        if (table === 'users') {
          const rows = applyFilters(users);
          return { data: rows, error: null };
        }
        if (table === 'system_settings') {
          return { data: [...settings], error: null };
        }
        if (table === 'leaves') {
          return { data: [], error: null };
        }
        if (table === 'teacher_point_logs') {
          return { data: [], error: null };
        }
        if (table === 'attendance') {
          if (state.mode === 'select') {
            return { data: applyFilters(attendance), error: null };
          }
          if (state.mode === 'update') {
            const matches = applyFilters(attendance);
            for (const row of matches) Object.assign(row, state.payload);
            return { data: matches, error: null };
          }
        }
        if (table === 'holidays') {
          if (simulatedMissingCols && state.cols && (state.cols.includes('end_date') || state.cols.includes('allow_attendance'))) {
            return {
              data: null,
              error: {
                code: 'PGRST204',
                message: "Could not find the 'end_date' column of 'holidays' in the schema cache",
              },
            };
          }
          if (simulatedMissingCols && state.payload && ('end_date' in state.payload || 'allow_attendance' in state.payload)) {
            return {
              data: null,
              error: {
                code: 'PGRST204',
                message: "Could not find the 'allow_attendance' column of 'holidays' in the schema cache",
              },
            };
          }

          if (state.mode === 'select') {
            const rows = applyFilters(holidays);
            return { data: rows, error: null };
          }
          if (state.mode === 'insert') {
            const row = {
              id: state.payload.id || `hol_${crypto.randomUUID().slice(0, 8)}`,
              created_at: nowIso,
              ...state.payload,
            };
            holidays.push(row);
            return { data: [row], error: null };
          }
          if (state.mode === 'update') {
            const matches = applyFilters(holidays);
            if (matches.length === 0) return { data: [], error: null };
            Object.assign(matches[0], state.payload);
            return { data: [matches[0]], error: null };
          }
          if (state.mode === 'delete') {
            const matches = applyFilters(holidays);
            for (const m of matches) {
              const idx = holidays.findIndex((h) => h.id === m.id);
              if (idx >= 0) holidays.splice(idx, 1);
            }
            return { data: matches, error: null };
          }
        }
        return { data: [], error: null };
      };

      const builder: any = {
        select: (cols?: string) => {
          if (state.mode === 'select') state.cols = cols;
          else state.cols = cols;
          return builder;
        },
        insert: (payload: any) => {
          state.mode = 'insert';
          state.payload = Array.isArray(payload) ? payload[0] : payload;
          return builder;
        },
        update: (payload: any) => {
          state.mode = 'update';
          state.payload = payload;
          return builder;
        },
        delete: () => {
          state.mode = 'delete';
          return builder;
        },
        eq: (col: string, val: any) => {
          state.filters.push({ op: 'eq', col, val });
          return builder;
        },
        lte: (col: string, val: any) => {
          state.filters.push({ op: 'lte', col, val });
          return builder;
        },
        gte: (col: string, val: any) => {
          state.filters.push({ op: 'gte', col, val });
          return builder;
        },
        in: (col: string, val: any) => {
          state.filters.push({ op: 'in', col, val });
          return builder;
        },
        is: (col: string, val: any) => {
          state.filters.push({ op: 'is', col, val });
          return builder;
        },
        order: () => builder,
        limit: (n: number) => {
          state.limitVal = n;
          return builder;
        },
        maybeSingle: async () => {
          const res = await execute();
          if (res.error) return { data: null, error: res.error };
          return { data: Array.isArray(res.data) ? res.data[0] || null : res.data, error: null };
        },
        single: async () => {
          const res = await execute();
          if (res.error) return { data: null, error: res.error };
          const row = Array.isArray(res.data) ? res.data[0] || null : res.data;
          if (!row) return { data: null, error: { code: 'PGRST116', message: 'No rows' } };
          return { data: row, error: null };
        },
        then: (resolve: any, reject: any) => execute().then(resolve, reject),
      };
      return builder;
    },
  };

  return {
    client,
    tokens: { admin: tokenAdmin, kepsek: tokenKepsek, guru: tokenGuru },
  };
}

export async function runHolidayAttendanceGuardTestSuite(): Promise<TestSuiteResult> {
  const results: TestResultItem[] = [];
  const assert = (name: string, cond: boolean, details?: string) => {
    results.push({ testName: name, status: cond ? 'PASS' : 'FAIL', details });
  };

  const hadLocalStorage = typeof (globalThis as any).localStorage !== 'undefined';
  const memStore = new Map<string, string>();
  if (!hadLocalStorage) {
    (globalThis as any).localStorage = {
      getItem: (k: string) => memStore.get(k) ?? null,
      setItem: (k: string, v: string) => {
        memStore.set(k, String(v));
      },
      removeItem: (k: string) => {
        memStore.delete(k);
      },
      clear: () => {
        memStore.clear();
      },
    };
  }

  const origGetCurrentPosition = GPSService.getCurrentPosition;
  const origValidateQR = QRValidationService.validateQRFreshness;
  const origEnqueue = indexedDBService.enqueue.bind(indexedDBService);
  const prevProvider = ProviderFactory.getProvider();

  try {
    const mockProvider = new MockProvider();
    ProviderFactory.setProvider(mockProvider);
    localStorage.clear();

    const baseSettings: SystemSettings = {
      app_name: 'Smart Absensi Guru',
      institution_name: 'SMATAS',
      work_checkin_start: '05:30',
      work_checkin_end: '07:30',
      work_checkout_start: '14:30',
      friday_checkout_start: '11:30',
      saturday_is_holiday: true,
      sunday_is_holiday: true,
      geofence_lat: CONSTANTS.DEFAULTS.GEOFENCE_LAT,
      geofence_lng: CONSTANTS.DEFAULTS.GEOFENCE_LNG,
      geofence_radius: CONSTANTS.DEFAULTS.GEOFENCE_RADIUS_METERS,
    };

    // 1. Multi-day range block (first, middle, last day) + outside range
    const rangeHoliday = await mockProvider.createHoliday({
      date: '2026-12-21',
      end_date: '2026-12-23',
      name: 'Libur Semester Akhir Tahun',
      type: 'SCHOOL_HOLIDAY',
      category_type: 'HOLIDAY',
      is_holiday: true,
      allow_attendance: false,
    });

    const scanAt = async (userId: string, isoTimestamp: string, attemptAction?: 'CHECK_IN' | 'CHECK_OUT') => {
      return mockProvider.scanAttendance({
        token: 'DEV_HOL_TEST',
        qr_seed: CONSTANTS.DEFAULTS.OFFICIAL_ATTENDANCE_QR_SEED,
        user_lat: CONSTANTS.DEFAULTS.GEOFENCE_LAT,
        user_lng: CONSTANTS.DEFAULTS.GEOFENCE_LNG,
        device_uuid: 'DEV_TEST_UUID',
        user_id: userId,
        timestamp: isoTimestamp,
        attempt_action: attemptAction,
        bypass_time_window: true,
      });
    };

    const expectBlocked = async (label: string, fn: () => Promise<any>) => {
      let rejectedMsg = '';
      try {
        await fn();
      } catch (err: any) {
        rejectedMsg = String(err?.message || err);
      }
      assert(
        label,
        rejectedMsg.includes('HOLIDAY_ATTENDANCE_BLOCKED'),
        rejectedMsg || 'Expected HOLIDAY_ATTENDANCE_BLOCKED rejection'
      );
    };

    await expectBlocked('Holiday range blocks CHECK_IN on first day (2026-12-21)', () =>
      scanAt('usr_guard_1', '2026-12-21T07:05:00+07:00')
    );
    await expectBlocked('Holiday range blocks CHECK_IN on middle day (2026-12-22)', () =>
      scanAt('usr_guard_1', '2026-12-22T07:10:00+07:00')
    );
    await expectBlocked('Holiday range blocks CHECK_IN on last day (2026-12-23)', () =>
      scanAt('usr_guard_1', '2026-12-23T07:15:00+07:00')
    );

    // 2. WIB boundary test (00:00 - 06:59 WIB vs UTC yesterday)
    // 2026-12-20T18:00:00.000Z === 2026-12-21T01:00:00+07:00 (WIB!)
    const wibFromUtc = getTodayDateInJakarta('2026-12-20T18:00:00.000Z');
    assert('UTC 18:00Z decodes to next calendar day in WIB (01:00 WIB)', wibFromUtc === '2026-12-21', wibFromUtc);
    const wibEndBoundary = getTodayDateInJakarta('2026-12-23T17:00:00.000Z'); // 2026-12-24 00:00 WIB
    assert('UTC 17:00Z decodes to 2026-12-24 in WIB (post-range)', wibEndBoundary === '2026-12-24', wibEndBoundary);

    await expectBlocked('CHECK_IN at 2026-12-20T18:00:00Z (01:00 WIB on 2026-12-21) is blocked', () =>
      scanAt('usr_guard_wib', '2026-12-20T18:00:00.000Z')
    );

    const wibAfterRange = isDateOffDay('2026-12-23T17:00:00.000Z', baseSettings, [rangeHoliday]);
    assert(
      'isDateOffDay for 2026-12-24 00:00 WIB (Thursday after range) is working day',
      wibAfterRange.isOff === false,
      JSON.stringify(wibAfterRange)
    );

    // 3. Toggle allow_attendance = true (overrides OFF holiday & weekend)
    await mockProvider.toggleHolidayAttendance(rangeHoliday.id, true);
    const openedRes = await scanAt('usr_guard_2', '2026-12-22T07:08:00+07:00');
    assert(
      'allow_attendance = true allows CHECK_IN inside holiday range',
      openedRes.attendance_action === 'CHECK_IN',
      JSON.stringify(openedRes)
    );

    // Overlap & weekend priority check for allow_attendance = true
    const weekendOpenHoliday: HolidayRecord = {
      id: 'hol_wknd_open',
      date: '2026-12-26', // Saturday
      end_date: '2026-12-27', // Sunday
      name: 'Rapat Kerja & Piket Akhir Pekan',
      type: 'SCHOOL_HOLIDAY',
      category_type: 'HOLIDAY',
      is_holiday: true,
      allow_attendance: true,
      created_at: new Date().toISOString(),
    };
    const overlappingOffHoliday: HolidayRecord = {
      id: 'hol_overlap_off',
      date: '2026-12-22',
      end_date: '2026-12-22',
      name: 'Cuti Tumpang Tindih',
      type: 'CUTI_BERSAMA',
      category_type: 'HOLIDAY',
      is_holiday: true,
      allow_attendance: false,
      created_at: new Date().toISOString(),
    };
    const weekendOpenEval = isDateOffDay('2026-12-26', baseSettings, [weekendOpenHoliday]);
    assert(
      'allow_attendance = true overrides Saturday/Sunday weekend lock',
      weekendOpenEval.isOff === false && weekendOpenEval.isHolidayAttendanceOpen === true,
      JSON.stringify(weekendOpenEval)
    );
    const overlapEval = isDateOffDay(
      '2026-12-22',
      baseSettings,
      [overlappingOffHoliday, { ...rangeHoliday, allow_attendance: true }]
    );
    assert(
      'allow_attendance = true takes priority over overlapping OFF holiday',
      overlapEval.isOff === false && overlapEval.isHolidayAttendanceOpen === true,
      JSON.stringify(overlapEval)
    );

    // 4. Mid-day toggle OFF + Pengaman Operasional #1: CHECK_OUT remains allowed for teacher who already checked in
    await mockProvider.toggleHolidayAttendance(rangeHoliday.id, false);
    const checkoutAfterCloseRes = await scanAt('usr_guard_2', '2026-12-22T15:00:00+07:00', 'CHECK_OUT');
    assert(
      'CHECK_OUT remains allowed on blocked holiday if teacher already has genuine CHECK_IN today',
      checkoutAfterCloseRes.attendance_action === 'CHECK_OUT',
      JSON.stringify(checkoutAfterCloseRes)
    );
    await expectBlocked(
      'Teacher without CHECK_IN is still blocked after holiday toggle reverts to OFF',
      () => scanAt('usr_guard_3', '2026-12-22T10:00:00+07:00', 'CHECK_IN')
    );

    // 5. Offline queue bypass prevention (AttendanceRepository + AttendanceEngine + isPermanentOfflineSyncError)
    assert(
      'isPermanentOfflineSyncError marks HOLIDAY_ATTENDANCE_BLOCKED as permanent failure',
      isPermanentOfflineSyncError('Absensi Ditolak! (Kode: HOLIDAY_ATTENDANCE_BLOCKED)') === true
    );

    let queueCalled = 0;
    indexedDBService.enqueue = (async () => {
      queueCalled += 1;
    }) as any;

    const todayWib = getTodayDateInJakarta();
    const todayHoliday = await mockProvider.createHoliday({
      date: todayWib,
      end_date: todayWib,
      name: 'Libur Hari Ini Uji Anti-Queue',
      type: 'NATIONAL_HOLIDAY',
      category_type: 'HOLIDAY',
      is_holiday: true,
      allow_attendance: false,
    });

    let repoErr = '';
    try {
      await AttendanceRepository.scanAttendance({
        token: 'DEV_OFFLINE_BYPASS_CHECK',
        qr_seed: CONSTANTS.DEFAULTS.OFFICIAL_ATTENDANCE_QR_SEED,
        user_lat: CONSTANTS.DEFAULTS.GEOFENCE_LAT,
        user_lng: CONSTANTS.DEFAULTS.GEOFENCE_LNG,
        device_uuid: 'DEV_TEST_UUID',
        user_id: 'usr_guard_no_queue',
        bypass_time_window: true,
      });
    } catch (err: any) {
      repoErr = String(err?.message || err);
    }
    assert(
      'AttendanceRepository rejects holiday CHECK_IN without enqueuing offline record',
      repoErr.includes('HOLIDAY_ATTENDANCE_BLOCKED') && queueCalled === 0,
      `err="${repoErr}", queueCalled=${queueCalled}`
    );

    // Offline network-error fallback path must ALSO reject when cached holiday covers today
    localStorage.setItem('smart_absensi_holidays', JSON.stringify([todayHoliday]));
    const origMockScan = mockProvider.scanAttendance.bind(mockProvider);
    mockProvider.scanAttendance = (async () => {
      throw new TypeError('Failed to fetch');
    }) as any;
    let offlineBypassErr = '';
    try {
      await AttendanceRepository.scanAttendance({
        token: 'DEV_OFFLINE_NETWORK_DOWN',
        qr_seed: CONSTANTS.DEFAULTS.OFFICIAL_ATTENDANCE_QR_SEED,
        user_lat: CONSTANTS.DEFAULTS.GEOFENCE_LAT,
        user_lng: CONSTANTS.DEFAULTS.GEOFENCE_LNG,
        device_uuid: 'DEV_TEST_UUID',
        user_id: 'usr_guard_offline_net',
        bypass_time_window: true,
      });
    } catch (err: any) {
      offlineBypassErr = String(err?.message || err);
    } finally {
      mockProvider.scanAttendance = origMockScan;
    }
    assert(
      'AttendanceRepository offline fallback blocks holiday CHECK_IN when network fails',
      offlineBypassErr.includes('HOLIDAY_ATTENDANCE_BLOCKED') && queueCalled === 0,
      `err="${offlineBypassErr}", queueCalled=${queueCalled}`
    );

    // Test AttendanceEngine pipeline does not queue offline when holiday blocks CHECK_IN
    GPSService.getCurrentPosition = (async () => ({
      latitude: CONSTANTS.DEFAULTS.GEOFENCE_LAT,
      longitude: CONSTANTS.DEFAULTS.GEOFENCE_LNG,
      accuracy: 10,
      distanceMeters: 15,
    })) as any;
    QRValidationService.validateQRFreshness = (() => ({
      isValid: true,
      payload: { type: 'SCHOOL_ATTENDANCE', version: 1 },
    })) as any;
    useAuthStore.setState({ user: { id: 'usr_guard_engine', role: 'GURU', full_name: 'Guru Engine' } as any });

    const engineOfflineRes = await AttendanceEngine.executeAttendancePipeline(
      CONSTANTS.DEFAULTS.OFFICIAL_ATTENDANCE_QR_SEED,
      'usr_guard_engine',
      'DEV_ENGINE_TEST',
      'DEV_TEST_UUID'
    );
    assert(
      'AttendanceEngine offline path blocks holiday CHECK_IN without enqueuing IndexedDB',
      engineOfflineRes.success === false && queueCalled === 0,
      `success=${engineOfflineRes.success}, queueCalled=${queueCalled}, msg=${engineOfflineRes.error?.message}`
    );

    await mockProvider.deleteHoliday(todayHoliday.id);

    // 6. Server Proxy RBAC, end_date >= date validation, & schema resilience (PGRST204)
    const { client: cloudMock, tokens } = createHolidayCloudMockSupabase();
    setServerSupabaseClient(cloudMock);

    // 6a. GURU & KEPSEK must receive 403
    const guruSave = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${tokens.guru}` },
      body: { action: 'holidays_save', date: '2026-12-21', end_date: '2026-12-23', name: 'Coba Guru' },
    });
    await teachingSchedulesHandler(guruSave.req, guruSave.res);
    assert('Server proxy blocks GURU from saving holiday (403)', guruSave.res.getStatus() === 403);

    const kepsekSave = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${tokens.kepsek}` },
      body: { action: 'holidays_save', date: '2026-12-21', end_date: '2026-12-23', name: 'Coba Kepsek' },
    });
    await teachingSchedulesHandler(kepsekSave.req, kepsekSave.res);
    assert('Server proxy blocks KEPSEK from saving holiday (403)', kepsekSave.res.getStatus() === 403);

    // 6b. ADMIN invalid range end_date < date -> 400
    const badRange = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${tokens.admin}` },
      body: {
        action: 'holidays_save',
        date: '2026-12-25',
        end_date: '2026-12-22',
        name: 'Rentang Terbalik',
        category_type: 'HOLIDAY',
        is_holiday: true,
      },
    });
    await teachingSchedulesHandler(badRange.req, badRange.res);
    assert('Server proxy rejects end_date < date with 400', badRange.res.getStatus() === 400);

    // 6c. ADMIN creates multi-day holiday range + toggle ON/OFF
    const validSave = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${tokens.admin}` },
      body: {
        action: 'holidays_save',
        date: '2026-12-21',
        end_date: '2026-12-24',
        name: 'Libur Semester Resmi',
        type: 'SCHOOL_HOLIDAY',
        category_type: 'HOLIDAY',
        is_holiday: true,
        allow_attendance: false,
      },
    });
    await teachingSchedulesHandler(validSave.req, validSave.res);
    const createdCloudHoliday = validSave.res.getBody()?.data;
    assert(
      'Server proxy creates 1-row multi-day holiday with allow_attendance = false',
      validSave.res.getStatus() === 201 &&
        createdCloudHoliday?.date === '2026-12-21' &&
        createdCloudHoliday?.end_date === '2026-12-24' &&
        createdCloudHoliday?.allow_attendance === false,
      JSON.stringify(validSave.res.getBody())
    );

    // 7. Auto-checkout sync with holiday range & allow_attendance override
    cloudMock.__attendance.push({
      id: 'att_usr_hol_guru_2026-12-22',
      user_id: 'usr_hol_guru',
      date: '2026-12-22',
      status: 'HADIR',
      check_in_time: '07:05:00',
      check_out_time: null,
      notes: '',
    });

    const autoCheckoutBlocked = await runAutoCheckout(cloudMock, {
      targetDateStr: '2026-12-22',
      forceRun: true,
    });
    assert(
      'runAutoCheckout skips mid-range holiday when allow_attendance = false',
      autoCheckoutBlocked.skippedReason === 'HOLIDAY' && autoCheckoutBlocked.processedCount === 0,
      JSON.stringify(autoCheckoutBlocked)
    );

    // Admin toggles allow_attendance = true
    const toggleOnReq = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${tokens.admin}` },
      body: {
        action: 'holidays_toggle_attendance',
        id: createdCloudHoliday?.id || 'missing_id',
        allow_attendance: true,
      },
    });
    await teachingSchedulesHandler(toggleOnReq.req, toggleOnReq.res);
    assert(
      'Server proxy toggles allow_attendance to true (200)',
      toggleOnReq.res.getStatus() === 200 && toggleOnReq.res.getBody()?.data?.allow_attendance === true
    );

    const autoCheckoutOpened = await runAutoCheckout(cloudMock, {
      targetDateStr: '2026-12-22',
      forceRun: true,
    });
    assert(
      'runAutoCheckout processes attendance on holiday when allow_attendance = true',
      !autoCheckoutOpened.skippedReason && autoCheckoutOpened.processedCount === 1,
      JSON.stringify(autoCheckoutOpened)
    );

    // 7b. Saturday SCHEDULE exclusion (allow_attendance = true) via server proxy & auto-checkout
    const saveSatSchedReq = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${tokens.admin}` },
      body: {
        action: 'holidays_save',
        date: '2026-12-26',
        end_date: '2026-12-26',
        name: 'Pembagian Rapor Semester 1',
        type: 'OTHER',
        category_type: 'SCHEDULE',
        is_holiday: false,
        allow_attendance: true,
      },
    });
    await teachingSchedulesHandler(saveSatSchedReq.req, saveSatSchedReq.res);
    const savedSatSched = saveSatSchedReq.res.getBody()?.data;
    assert(
      'Server proxy holidays_save preserves allow_attendance = true for SCHEDULE entries',
      saveSatSchedReq.res.getStatus() === 201 && savedSatSched?.allow_attendance === true,
      JSON.stringify(saveSatSchedReq.res.getBody())
    );

    cloudMock.__attendance.push({
      id: 'att_usr_hol_guru_2026-12-26',
      user_id: 'usr_hol_guru',
      date: '2026-12-26',
      status: 'HADIR',
      check_in_time: '07:10:00',
      check_out_time: null,
      notes: '',
    });
    const autoCheckoutSaturdayOpen = await runAutoCheckout(cloudMock, {
      targetDateStr: '2026-12-26',
      forceRun: true,
    });
    assert(
      'runAutoCheckout processes Saturday when SCHEDULE allow_attendance = true',
      !autoCheckoutSaturdayOpen.skippedReason && autoCheckoutSaturdayOpen.processedCount === 1,
      JSON.stringify(autoCheckoutSaturdayOpen)
    );

    // 6d. Schema resilience (PGRST204 before sql/87A runs)
    const { client: legacyMock, tokens: legacyTokens } = createHolidayCloudMockSupabase({
      simulateMissingRangeColsOnFirstWrite: true,
    });
    setServerSupabaseClient(legacyMock);
    const legacySave = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${legacyTokens.admin}` },
      body: {
        action: 'holidays_save',
        date: '2026-12-29',
        end_date: '2026-12-30',
        name: 'Libur Sebelum Migrasi 87A',
        type: 'SCHOOL_HOLIDAY',
        category_type: 'HOLIDAY',
        is_holiday: true,
        allow_attendance: false,
      },
    });
    await teachingSchedulesHandler(legacySave.req, legacySave.res);
    assert(
      'Server proxy falls back gracefully on PGRST204 missing end_date/allow_attendance columns',
      legacySave.res.getStatus() === 201 && legacySave.res.getBody()?.schemaPending === true,
      JSON.stringify(legacySave.res.getBody())
    );

    // 8. Pure helpers, Saturday SCHEDULE exclusion & 0 Unicode emoji verification
    assert(
      'formatHolidayDateRange renders single & multi-day ranges cleanly',
      formatHolidayDateRange('2026-12-23', '2026-12-23') === '23 Des 2026' &&
        formatHolidayDateRange('2026-12-23', '2027-01-02') === '23 Des 2026 – 2 Jan 2027'
    );
    assert(
      'isHolidayRangeMatch matches range inclusively',
      isHolidayRangeMatch({ date: '2026-12-21', end_date: '2026-12-23' }, '2026-12-22') === true &&
        isHolidayRangeMatch({ date: '2026-12-21', end_date: '2026-12-23' }, '2026-12-24') === false
    );
    assert(
      'doesDateRangeIncludeSaturday & Weekend detect Saturday ranges accurately',
      doesDateRangeIncludeSaturday('2026-12-26', '2026-12-26') === true &&
        doesDateRangeIncludeSaturday('2026-12-24', '2026-12-25') === false &&
        doesDateRangeIncludeWeekend('2026-12-27', '2026-12-27') === true &&
        doesDateRangeIncludeWeekend('2026-12-21', '2026-12-25') === false
    );
    const satOptions = getUpcomingSaturdaysWib(2, '2026-12-25');
    assert(
      'getUpcomingSaturdaysWib returns tomorrow (2026-12-26) first when reference is Friday',
      satOptions.length === 2 &&
        satOptions[0].dateIso === '2026-12-26' &&
        satOptions[0].isTomorrow === true &&
        satOptions[1].dateIso === '2027-01-02',
      JSON.stringify(satOptions)
    );

    const saturdayScheduleOff: HolidayRecord = {
      id: 'hol_sat_sched_off',
      date: '2026-12-26',
      end_date: '2026-12-26',
      name: 'Pembagian Rapor',
      type: 'OTHER',
      category_type: 'SCHEDULE',
      is_holiday: false,
      allow_attendance: false,
      created_at: new Date().toISOString(),
    };
    const satOffEval = isDateOffDay('2026-12-26', baseSettings, [saturdayScheduleOff]);
    assert(
      'Saturday SCHEDULE with allow_attendance = false stays blocked by saturday_is_holiday',
      satOffEval.isOff === true,
      JSON.stringify(satOffEval)
    );
    const saturdayScheduleOpen: HolidayRecord = { ...saturdayScheduleOff, allow_attendance: true };
    const satOpenEval = isDateOffDay('2026-12-26', baseSettings, [saturdayScheduleOpen]);
    assert(
      'Saturday SCHEDULE with allow_attendance = true excludes Saturday from weekend lock',
      satOpenEval.isOff === false && satOpenEval.isHolidayAttendanceOpen === true,
      JSON.stringify(satOpenEval)
    );
    const satOverlapEval = isDateOffDay('2026-12-26', baseSettings, [
      { ...overlappingOffHoliday, date: '2026-12-26', end_date: '2026-12-26' },
      saturdayScheduleOpen,
    ]);
    assert(
      'Saturday SCHEDULE allow_attendance = true also overrides overlapping OFF holiday',
      satOverlapEval.isOff === false && satOverlapEval.isHolidayAttendanceOpen === true,
      JSON.stringify(satOverlapEval)
    );

    const emojiFiles = [
      'src/features/admin/components/AcademicCalendarManagement.tsx',
      'src/features/guru/components/SchoolEventsCalendarModal.tsx',
      'src/features/dashboard/components/GuruAttendanceHeroCard.tsx',
      'src/features/dashboard/components/GuruBottomNavBar.tsx',
    ];
    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    const foundEmojiFiles = emojiFiles.filter((relPath) => {
      const content = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
      return emojiRegex.test(content);
    });
    assert(
      'Zero Unicode emojis across calendar & attendance hero/nav components',
      foundEmojiFiles.length === 0,
      foundEmojiFiles.join(', ')
    );

    const apiDir = path.resolve(process.cwd(), 'api');
    const activeApiFunctions = fs
      .readdirSync(apiDir, { recursive: true, withFileTypes: true })
      .filter((entry) => {
        if (!entry.isFile() || !entry.name.endsWith('.ts')) return false;
        const fullPath = path.join(entry.parentPath || (entry as any).path || '', entry.name);
        return !fullPath.includes(`${path.sep}_shared${path.sep}`);
      });
    assert(
      `Root api/ active serverless function count <= 12 (actual: ${activeApiFunctions.length})`,
      activeApiFunctions.length <= 12
    );
  } finally {
    resetServerSupabaseClient();
    ProviderFactory.setProvider(prevProvider);
    GPSService.getCurrentPosition = origGetCurrentPosition;
    QRValidationService.validateQRFreshness = origValidateQR;
    indexedDBService.enqueue = origEnqueue;
  }

  return {
    suiteName: 'Holiday Attendance Guard, Multi-Day Range & Toggle Suite',
    passed: results.filter((r) => r.status === 'PASS').length,
    failed: results.filter((r) => r.status === 'FAIL').length,
    results,
  };
}
