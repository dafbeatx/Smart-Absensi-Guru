import fs from 'node:fs';
import path from 'node:path';
import type { TestResultItem, TestSuiteResult } from '../test-runner.service';
import teachingSchedulesHandler from '../../../api/admin/teaching-schedules';
import {
  handleGetIncidentPhotoUrl,
  handleListAttendanceIncidents,
  handleReviewAttendanceIncident,
  handleSubmitAttendanceIncident,
  purgeExpiredIncidentPhotos,
  selectExpiredIncidentPhotosForPurge,
} from '../../../api/_shared/attendance-fallback-cloud';
import {
  hashSessionToken,
  resetServerSupabaseClient,
  setServerSupabaseClient,
  type AuthSuccessContext,
} from '../../../api/_shared/session-auth';
import {
  computeScaledDimensions,
  formatIncidentWatermarkText,
} from '../../utils/incident-photo.utils';
import { MockProvider } from '../../providers/mock-provider.service';
import { ProviderFactory } from '../../providers/provider-factory';
import { useAuthStore } from '../../store/useAuthStore';
import { getTodayDateInJakarta } from '../../utils/time.utils';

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

function createInMemorySupabaseForIncidents(options?: {
  holidays?: any[];
  failNextIncidentInsert?: boolean;
}) {
  const incidentsTable: any[] = [];
  const attendanceTable: any[] = [];
  const holidaysTable: any[] = [...(options?.holidays || [])];
  const pointHistoryTable: any[] = [];
  const storedObjects = new Map<string, { contentType: string; size: number }>();
  const removedPaths: string[] = [];
  let failInsertOnce = Boolean(options?.failNextIncidentInsert);

  const settingsRows = [
    { key: 'work_checkin_start', value: '06:00' },
    { key: 'work_checkin_end', value: '07:30' },
    { key: 'work_checkout_start', value: '12:00' },
    { key: 'friday_checkout_start', value: '10:00' },
  ];

  const getRows = (table: string): any[] => {
    if (table === 'attendance_incidents') return incidentsTable;
    if (table === 'attendance') return attendanceTable;
    if (table === 'holidays') return holidaysTable;
    if (table === 'system_settings') return settingsRows;
    if (table === 'teacher_point_history') return pointHistoryTable;
    return [];
  };

  const client: any = {
    storage: {
      from: (bucket: string) => ({
        upload: async (storagePath: string, buf: Buffer, opts?: { contentType?: string }) => {
          storedObjects.set(`${bucket}/${storagePath}`, {
            contentType: opts?.contentType || 'image/webp',
            size: buf.length,
          });
          return { data: { path: storagePath }, error: null };
        },
        remove: async (paths: string[]) => {
          for (const p of paths) {
            removedPaths.push(`${bucket}/${p}`);
            storedObjects.delete(`${bucket}/${p}`);
          }
          return { data: paths, error: null };
        },
        createSignedUrl: async (storagePath: string, expiresIn: number) => ({
          data: {
            signedUrl: `https://signed.example.local/${bucket}/${storagePath}?exp=${expiresIn}`,
          },
          error: null,
        }),
      }),
    },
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
          if (table === 'attendance_incidents' && failInsertOnce) {
            failInsertOnce = false;
            return { data: null, error: { message: 'Simulated DB insert failure' } };
          }
          const items = Array.isArray(payload) ? payload : [payload];
          for (const item of items) target.push({ ...item });
          return { data: items.length === 1 ? items[0] : items, error: null };
        }
        if (op === 'upsert') {
          const items = Array.isArray(payload) ? payload : [payload];
          for (const item of items) {
            const idx = item.id ? target.findIndex((r) => r.id === item.id) : -1;
            if (idx >= 0) target[idx] = { ...target[idx], ...item };
            else target.push({ ...item });
          }
          return { data: items, error: null };
        }
        if (op === 'update') {
          const matched = applyFilters(target);
          for (const row of matched) Object.assign(row, payload);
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
        if (limitNum !== null) res = res.slice(0, limitNum);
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
        not: (col: string, opName: string, val: any) => {
          if (opName === 'is' && val === null) {
            filters.push((r) => r[col] !== null && r[col] !== undefined);
          }
          return builder;
        },
        lt: (col: string, val: any) => {
          filters.push((r) => Boolean(r[col]) && String(r[col]) < String(val));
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

  return { client, incidentsTable, attendanceTable, holidaysTable, storedObjects, removedPaths };
}

export async function runAttendanceIncidentsWave2TestSuite(): Promise<TestSuiteResult> {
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
    // ── 1. Photo Utils & Server Size/MIME Validation ────────────────────────────
    const scaledLandscape = computeScaledDimensions(1600, 1200, 520);
    const scaledSmall = computeScaledDimensions(320, 240, 520);
    const watermark = formatIncidentWatermarkText('Bu Siti Aminah', new Date('2026-12-24T07:15:00+07:00'));

    assert(
      'Incident Photo Utils 01: Scaled dimensions stay <= 520px without upscaling & watermark shows WIB time',
      scaledLandscape.width === 520 &&
        scaledLandscape.height === 390 &&
        scaledSmall.width === 320 &&
        scaledSmall.height === 240 &&
        watermark.includes('Bu Siti Aminah') &&
        watermark.includes('WIB'),
      `landscape=${JSON.stringify(scaledLandscape)}, watermark=${watermark}`
    );

    const todayWib = getTodayDateInJakarta();
    const morningNow = new Date(`${todayWib}T07:12:00+07:00`);
    const depsOk = {
      now: morningNow,
      deviceEvaluator: async (p: any) => ({
        status: p.deviceUuid === 'DEV_OK_1' ? ('ACTIVE' as const) : ('DIFFERENT_DEVICE' as const),
        message: p.deviceUuid === 'DEV_OK_1' ? 'OK' : 'Perangkat tidak terdaftar.',
      }),
    };

    const guru1 = makeAuthCtx('usr_guru_inc_1', 'GURU', 'Bu Siti');
    const guru2 = makeAuthCtx('usr_guru_inc_2', 'GURU', 'Pak Budi');
    const operator1 = makeAuthCtx('usr_op_inc_1', 'OPERATOR', 'Operator Sekolah');
    const admin1 = makeAuthCtx('usr_admin_inc_1', 'ADMIN', 'Admin Sekolah');

    const dbState = createInMemorySupabaseForIncidents();
    setServerSupabaseClient(dbState.client);

    const smallWebpB64 = Buffer.alloc(18 * 1024, 65).toString('base64');
    const oversizedB64 = Buffer.alloc(72 * 1024, 66).toString('base64');

    const badMimeRes = await handleSubmitAttendanceIncident(
      {
        body: {
          attempt_action: 'CHECK_IN',
          reason_category: 'CAMERA_QR_ERROR',
          reason_detail: 'Kamera gagal terbuka saat berada di kantor guru.',
          device_uuid: 'DEV_OK_1',
          photo_base64: smallWebpB64,
          photo_mime_type: 'image/png',
        },
      },
      guru1,
      depsOk
    );

    const overLimitRes = await handleSubmitAttendanceIncident(
      {
        body: {
          attempt_action: 'CHECK_IN',
          reason_category: 'CAMERA_QR_ERROR',
          reason_detail: 'Kamera gagal terbuka saat berada di kantor guru.',
          device_uuid: 'DEV_OK_1',
          photo_base64: oversizedB64,
          photo_mime_type: 'image/webp',
        },
      },
      guru1,
      depsOk
    );

    assert(
      'Incident Photo Server Guard 02: Rejects non-WebP/JPEG MIME & photos > 65 KB before touching Storage/DB',
      badMimeRes.status === 400 &&
        overLimitRes.status === 400 &&
        dbState.storedObjects.size === 0 &&
        dbState.incidentsTable.length === 0,
      `badMime=${badMimeRes.status}, oversized=${overLimitRes.status}`
    );

    // ── 2. Holiday Guard & Device Binding on Incident Submit ────────────────────
    dbState.holidaysTable.push({
      id: 'hol_inc_1',
      date: todayWib,
      end_date: todayWib,
      name: 'Cuti Bersama Uji',
      type: 'NATIONAL_HOLIDAY',
      category_type: 'HOLIDAY',
      is_holiday: true,
      allow_attendance: false,
    });

    const holidayBlockedInc = await handleSubmitAttendanceIncident(
      {
        body: {
          attempt_action: 'CHECK_IN',
          reason_category: 'GPS_INDOOR_WEAK',
          reason_detail: 'Sinyal GPS gedung sangat lemah hari ini.',
          device_uuid: 'DEV_OK_1',
        },
      },
      guru1,
      depsOk
    );

    const wrongDeviceInc = await handleSubmitAttendanceIncident(
      {
        body: {
          attempt_action: 'CHECK_IN',
          reason_category: 'GPS_INDOOR_WEAK',
          reason_detail: 'Sinyal GPS gedung sangat lemah hari ini.',
          device_uuid: 'DEV_OTHER_99',
        },
      },
      guru1,
      depsOk
    );

    assert(
      'Incident Guards 03: Enforces HOLIDAY_ATTENDANCE_BLOCKED (403) & 1 Akun = 1 HP device binding',
      holidayBlockedInc.status === 403 &&
        holidayBlockedInc.body?.errorCode === 'HOLIDAY_ATTENDANCE_BLOCKED' &&
        wrongDeviceInc.status === 403 &&
        wrongDeviceInc.body?.errorCode === 'DEVICE_BINDING_ERROR'
    );

    dbState.holidaysTable[0].allow_attendance = true;

    // Orphan storage cleanup check if DB insert fails
    const failDbState = createInMemorySupabaseForIncidents({ failNextIncidentInsert: true });
    setServerSupabaseClient(failDbState.client);
    const insertFailRes = await handleSubmitAttendanceIncident(
      {
        body: {
          attempt_action: 'CHECK_IN',
          reason_category: 'CAMERA_QR_ERROR',
          reason_detail: 'Kamera gagal diakses saat di sekolah.',
          device_uuid: 'DEV_OK_1',
          photo_base64: smallWebpB64,
          photo_mime_type: 'image/webp',
        },
      },
      guru1,
      depsOk
    );
    assert(
      'Incident Storage Hygiene 04: Cleans up orphan Storage photo if DB insert fails',
      insertFailRes.status === 500 &&
        failDbState.storedObjects.size === 0 &&
        failDbState.removedPaths.length === 1,
      `removed=${failDbState.removedPaths.length}`
    );

    // Restore clean dbState for full submit + limit + review lifecycle
    setServerSupabaseClient(dbState.client);

    const subInRes = await handleSubmitAttendanceIncident(
      {
        body: {
          attempt_action: 'CHECK_IN',
          reason_category: 'NO_BIOMETRIC_SENSOR',
          reason_detail: 'HP tidak memiliki sensor sidik jari dan kamera gagal membuka.',
          device_uuid: 'DEV_OK_1',
          photo_base64: smallWebpB64,
          photo_mime_type: 'image/webp',
        },
      },
      guru1,
      depsOk
    );

    const dupInRes = await handleSubmitAttendanceIncident(
      {
        body: {
          attempt_action: 'CHECK_IN',
          reason_category: 'CAMERA_QR_ERROR',
          reason_detail: 'Mencoba mengirim duplikat kendala masuk hari yang sama.',
          device_uuid: 'DEV_OK_1',
        },
      },
      guru1,
      depsOk
    );

    const subOutRes = await handleSubmitAttendanceIncident(
      {
        body: {
          attempt_action: 'CHECK_OUT',
          reason_category: 'NETWORK_ERROR',
          reason_detail: 'Sinyal seluler putus saat jam pulang sekolah berlangsung.',
          device_uuid: 'DEV_OK_1',
        },
      },
      guru1,
      depsOk
    );

    // Guru 2 submits one to verify list isolation
    const subGuru2 = await handleSubmitAttendanceIncident(
      {
        body: {
          attempt_action: 'CHECK_IN',
          reason_category: 'GPS_INDOOR_WEAK',
          reason_detail: 'GPS gedung lantai 2 sulit terkunci.',
          device_uuid: 'DEV_OK_1',
        },
      },
      guru2,
      depsOk
    );

    assert(
      'Incident Daily Limit 05: Allows 1 CHECK_IN + 1 CHECK_OUT per day WIB and blocks duplicate same-action (409)',
      subInRes.status === 201 &&
        dupInRes.status === 409 &&
        subOutRes.status === 201 &&
        subGuru2.status === 201 &&
        dbState.storedObjects.size === 1,
      `in=${subInRes.status}, dup=${dupInRes.status}, out=${subOutRes.status}`
    );

    // ── 3. Lazy-Load Photo Isolation & RBAC List/Signed URL ─────────────────────
    const guruListRes = await handleListAttendanceIncidents({ query: {} }, guru1);
    const adminListRes = await handleListAttendanceIncidents({ query: { status: 'PENDING' } }, admin1);
    const listSerialized = JSON.stringify(adminListRes.body?.data || []);

    const forbiddenPhotoRes = await handleGetIncidentPhotoUrl(
      { query: { id: subInRes.body?.data?.id } },
      guru2
    );
    const allowedPhotoRes = await handleGetIncidentPhotoUrl(
      { query: { id: subInRes.body?.data?.id } },
      operator1
    );

    assert(
      'Incident Lazy-Load & Privacy 06: GURU only sees own items, list contains ZERO signedUrl/photo_path/Base64, and Signed URL issues on-demand',
      guruListRes.status === 200 &&
        Boolean(guruListRes.body?.data?.every((x: any) => x.user_id === guru1.userId)) &&
        guruListRes.body?.data?.length === 2 &&
        adminListRes.body?.data?.length === 3 &&
        !listSerialized.includes('signedUrl') &&
        !listSerialized.includes('photo_path') &&
        !listSerialized.includes(smallWebpB64) &&
        forbiddenPhotoRes.status === 403 &&
        allowedPhotoRes.status === 200 &&
        String(allowedPhotoRes.body?.data?.signedUrl || '').includes('exp=300'),
      `guruCount=${guruListRes.body?.data?.length}, adminCount=${adminListRes.body?.data?.length}, photoStatus=${allowedPhotoRes.status}`
    );

    // ── 4. RBAC Review -> VERIFIED_FALLBACK Attendance & Idempotency ─────────────
    const guruReviewDenied = await handleReviewAttendanceIncident(
      { body: { incident_id: subInRes.body?.data?.id, decision: 'APPROVED' } },
      guru1,
      depsOk
    );

    const approveRes = await handleReviewAttendanceIncident(
      {
        body: {
          incident_id: subInRes.body?.data?.id,
          decision: 'APPROVED',
          reviewer_notes: 'Tervalidasi berada di ruang piket.',
        },
      },
      operator1,
      depsOk
    );

    const repeatApproveRes = await handleReviewAttendanceIncident(
      {
        body: {
          incident_id: subInRes.body?.data?.id,
          decision: 'APPROVED',
        },
      },
      admin1,
      depsOk
    );

    const createdAtt = dbState.attendanceTable.find((a) => a.user_id === guru1.userId);
    const shortRejectRes = await handleReviewAttendanceIncident(
      { body: { incident_id: subGuru2.body?.data?.id, decision: 'REJECTED', reviewer_notes: 'ok' } },
      admin1,
      depsOk
    );
    const validRejectRes = await handleReviewAttendanceIncident(
      {
        body: {
          incident_id: subGuru2.body?.data?.id,
          decision: 'REJECTED',
          reviewer_notes: 'Tidak tampak berada di area gerbang atau ruang guru.',
        },
      },
      admin1,
      depsOk
    );

    assert(
      'Incident Review RBAC 07: GURU blocked (403); APPROVED records VERIFIED_FALLBACK attendance idempotently; REJECTED requires notes',
      guruReviewDenied.status === 403 &&
        approveRes.status === 200 &&
        repeatApproveRes.status === 409 &&
        createdAtt?.verification_method === 'VERIFIED_FALLBACK' &&
        createdAtt?.attendance_source === 'VERIFIED_FALLBACK' &&
        shortRejectRes.status === 400 &&
        validRejectRes.status === 200 &&
        validRejectRes.body?.data?.status === 'REJECTED',
      `vMethod=${createdAtt?.verification_method}, repeat=${repeatApproveRes.status}`
    );

    // ── 5. 14-Day Auto-Purge Logic & Cron Integration ───────────────────────────
    const purgeNow = new Date('2026-12-24T10:00:00Z');
    const cutoffIso = new Date(purgeNow.getTime() - 14 * 24 * 60 * 60 * 1000).toISOString();

    const sampleRows = [
      {
        id: 'inc_old_app',
        photo_bucket: 'attendance-incidents',
        photo_path: '2026-12/old_app.webp',
        status: 'APPROVED',
        reviewed_at: '2026-12-01T08:00:00Z',
      },
      {
        id: 'inc_old_pend',
        photo_bucket: 'attendance-incidents',
        photo_path: '2026-12/old_pend.webp',
        status: 'PENDING',
        reviewed_at: null,
      },
      {
        id: 'inc_recent_app',
        photo_bucket: 'attendance-incidents',
        photo_path: '2026-12/recent_app.webp',
        status: 'APPROVED',
        reviewed_at: '2026-12-20T08:00:00Z',
      },
    ];
    const selectedPurge = selectExpiredIncidentPhotosForPurge(sampleRows, cutoffIso, 50);

    // Push old approved row into in-memory dbState & upload its fake object so purgeExpiredIncidentPhotos executes end-to-end
    const oldIncidentPath = '2026-11/usr_old_inc_purge.webp';
    await dbState.client.storage.from('attendance-incidents').upload(oldIncidentPath, Buffer.from('abc'), { contentType: 'image/webp' });
    dbState.incidentsTable.push({
      id: 'inc_purge_target',
      user_id: 'usr_old',
      user_name: 'Guru Lama',
      incident_date: '2026-11-25',
      attempt_action: 'CHECK_IN',
      reason_category: 'NETWORK_ERROR',
      reason_detail: 'Arsip lebih dari 14 hari.',
      photo_bucket: 'attendance-incidents',
      photo_path: oldIncidentPath,
      photo_purged_at: null,
      status: 'APPROVED',
      reviewed_at: '2026-11-26T08:00:00Z',
      created_at: '2026-11-25T07:00:00Z',
    });

    const purgeRun = await purgeExpiredIncidentPhotos(dbState.client, { now: purgeNow, retentionDays: 14 });
    const purgedDbRow = dbState.incidentsTable.find((r) => r.id === 'inc_purge_target');

    assert(
      'Incident 14-Day Auto-Purge 08: Removes expired photo object (>14d) while preserving permanent text audit row',
      selectedPurge.ids.length === 1 &&
        selectedPurge.ids[0] === 'inc_old_app' &&
        purgeRun.purgedCount === 1 &&
        purgedDbRow?.photo_path === null &&
        Boolean(purgedDbRow?.photo_purged_at) &&
        purgedDbRow?.reason_detail === 'Arsip lebih dari 14 hari.' &&
        !dbState.storedObjects.has(`attendance-incidents/${oldIncidentPath}`),
      `purgedCount=${purgeRun.purgedCount}, path=${String(purgedDbRow?.photo_path)}`
    );

    // ── 6. MockProvider End-to-End Compatibility ─────────────────────────────────
    const mockProv = new MockProvider();
    ProviderFactory.setProvider(mockProv);
    useAuthStore.setState({
      user: {
        id: 'usr_mock_g1',
        full_name: 'Guru Mock',
        nip: '123',
        role: 'GURU',
        position: 'Guru',
        phone_number: '08111',
        account_status: 'ACTIVE',
        pin_hash: hashSessionToken('123456'),
      } as any,
      token: 'MOCK_GURU_TOKEN',
    });

    const mockInc = await mockProv.submitAttendanceIncident(
      {
        attempt_action: 'CHECK_IN',
        reason_category: 'GPS_INDOOR_WEAK',
        reason_detail: 'Pengujian submit kendala via MockProvider.',
        device_uuid: 'DEV_MOCK_1',
        photo_base64: smallWebpB64,
        photo_mime_type: 'image/webp',
      },
      'MOCK_GURU_TOKEN'
    );
    const mockPhoto = await mockProv.getAttendanceIncidentPhotoUrl(mockInc.id, 'MOCK_GURU_TOKEN');
    useAuthStore.setState({
      user: {
        id: 'usr_mock_admin1',
        full_name: 'Admin Mock',
        nip: '999',
        role: 'ADMIN',
        position: 'Admin',
        phone_number: '08222',
        account_status: 'ACTIVE',
        pin_hash: hashSessionToken('123456'),
      } as any,
      token: 'MOCK_ADMIN_TOKEN',
    });
    const mockApproved = await mockProv.reviewAttendanceIncident(
      { incident_id: mockInc.id, decision: 'APPROVED', reviewer_notes: 'Sah.' },
      'MOCK_ADMIN_TOKEN'
    );
    assert(
      'MockProvider Wave 2 09: submit, lazy photo URL, and VERIFIED_FALLBACK review work cleanly',
      mockInc.status === 'PENDING' &&
        mockPhoto.signedUrl.startsWith('data:image/webp') &&
        mockApproved.status === 'APPROVED' &&
        Boolean(mockApproved.attendance_id)
    );

    // ── 7. Static Free-Tier, Storage, Emoji, & Serverless Function Count Guard ──
    const rootDir = process.cwd();
    const apiFiles = fs
      .readdirSync(path.join(rootDir, 'api'), { recursive: true })
      .filter((f) => {
        const str = String(f).replace(/\\/g, '/');
        return str.endsWith('.ts') && !str.startsWith('_shared/');
      });
    const fallbackCloudSrc = fs.readFileSync(path.join(rootDir, 'api/_shared/attendance-fallback-cloud.ts'), 'utf8');
    const sql88C = fs.readFileSync(path.join(rootDir, 'sql/88C_attendance_incidents_storage.sql'), 'utf8');
    const uiFiles = [
      'src/features/attendance/components/AttendanceIncidentModal.tsx',
      'src/features/admin/components/AttendanceIncidentReviewCard.tsx',
      'src/features/guru/components/AttendanceMethodChoiceModal.tsx',
    ];
    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u;
    const hasUiEmoji = uiFiles.some((f) => emojiRegex.test(fs.readFileSync(path.join(rootDir, f), 'utf8')));

    // Also touch handler ref to ensure consolidated route type stays live
    void teachingSchedulesHandler;

    assert(
      `Static Wave 2 Guard 10: root api/ <= 12 (actual=${apiFiles.length}), zero .select('*'), 0 UI emoji, and SQL 88C private bucket configured`,
      apiFiles.length <= 12 &&
        !fallbackCloudSrc.includes(".select('*')") &&
        !hasUiEmoji &&
        sql88C.includes("'attendance-incidents'") &&
        sql88C.includes('false') &&
        sql88C.includes('TO service_role'),
      `apiCount=${apiFiles.length}, emoji=${hasUiEmoji}`
    );
  } finally {
    resetServerSupabaseClient();
    ProviderFactory.setProvider(origProvider);
    useAuthStore.setState(origAuthState);
  }

  return {
    suiteName: 'Attendance Incidents Fallback & Private Storage Guard (Wave 2)',
    passed,
    failed,
    results,
  };
}
