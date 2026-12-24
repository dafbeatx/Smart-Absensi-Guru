/**
 * SMART ABSENSI GURU — GELOMBANG 1 SECURITY TEST SUITE (C-01 s.d. C-06)
 * Memverifikasi penguncian secret browser, endpoint siaran push, cron WIB lock,
 * anti-IDOR push subscriptions, serta proxy Telegram/WhatsApp & CORS multi-platform.
 */

import type { TestSuiteResult } from '../test-runner.service';
import { APP_CONFIG } from '../../config/app.config';
import { TelegramService } from '../telegram.service';
import { ProviderFactory } from '../../providers/provider-factory';
import { MockProvider } from '../../providers/mock-provider.service';
import { AnnouncementRepository } from '../../repositories/AnnouncementRepository';
import { buildAuthenticatedFetchOptions } from '../../utils/api-auth.utils';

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
  };

  const resHeaders: Record<string, string> = {};
  let statusCode = 200;
  let jsonBody: any = null;

  const res = {
    setHeader(key: string, value: string) {
      resHeaders[key.toLowerCase()] = value;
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

  return {
    req,
    res,
    getStatus: () => statusCode,
    getJson: () => jsonBody,
    getHeaders: () => resHeaders,
  };
}

export async function runBroadcastWave1SecurityTestSuite(): Promise<TestSuiteResult> {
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

  // 1. C-01: Browser secrets & direct external fallbacks completely eliminated
  const originalTgTokenEnv = process?.env?.VITE_TELEGRAM_BOT_TOKEN;
  if (typeof process !== 'undefined' && process.env) {
    process.env.VITE_TELEGRAM_BOT_TOKEN = '8806033630:TEST_LEAK_GUARD';
  }
  const hasGroqKeyInAppConfig = Object.prototype.hasOwnProperty.call(APP_CONFIG, 'GROQ_API_KEY');
  const tgClientToken = TelegramService.getBotToken();
  const tgClientChatId = TelegramService.getChatId();
  if (typeof process !== 'undefined' && process.env) {
    if (originalTgTokenEnv === undefined) delete process.env.VITE_TELEGRAM_BOT_TOKEN;
    else process.env.VITE_TELEGRAM_BOT_TOKEN = originalTgTokenEnv;
  }

  assert(
    'Wave1 C-01a: Client config/services never expose GROQ_API_KEY, TELEGRAM_BOT_TOKEN, or TELEGRAM_CHAT_ID',
    !hasGroqKeyInAppConfig && tgClientToken === '' && tgClientChatId === '',
    `hasGroqKey=${hasGroqKeyInAppConfig}, tgLen=${tgClientToken.length}`
  );

  // MockProvider compatibility + client auth header builder check
  const prevProvider = ProviderFactory.getProvider();
  const mockProv = new MockProvider();
  ProviderFactory.setProvider(mockProv);
  AnnouncementRepository.clearCooldown();
  AnnouncementRepository.clearHistory();
  try {
    const mockBroadcast = await AnnouncementRepository.publishAnnouncement({
      title: 'Uji Siaran Keamanan Gelombang 1',
      message: 'Simulasi siaran dengan MockProvider setelah pengerasan autentikasi.',
      severity: 'INFO',
      audience_role: 'GURU',
      user: {
        id: 'usr_mock_admin_w1',
        nip: '19800101',
        full_name: 'Admin Mock',
        phone_number: '081234',
        position: 'Admin',
        avatar_url: null,
        role: 'ADMIN',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      token: 'MOCK_TOKEN',
    });
    const fetchOpts = buildAuthenticatedFetchOptions('POST', { ping: true }, 'saga_tok_sample.123');
    const hdrs = fetchOpts.headers as Record<string, string>;
    assert(
      'Wave1 MockProvider & Auth Header: AnnouncementRepository works cleanly and client helper attaches Bearer, X-Session-Token, X-SAGA-Platform, credentials=include',
      Boolean(mockBroadcast.notificationId) &&
        fetchOpts.credentials === 'include' &&
        hdrs['Authorization'] === 'Bearer saga_tok_sample.123' &&
        hdrs['X-Session-Token'] === 'saga_tok_sample.123' &&
        Boolean(hdrs['X-SAGA-Platform']),
      `notifId=${mockBroadcast.notificationId}, platform=${hdrs['X-SAGA-Platform']}`
    );
  } finally {
    AnnouncementRepository.clearCooldown();
    AnnouncementRepository.clearHistory();
    ProviderFactory.setProvider(prevProvider);
  }

  const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
  if (!isNode) {
    return { suiteName: 'Broadcast & Notification Wave 1 Security Suite', passed, failed, results };
  }

  const fs = await import('node:fs');
  const path = await import('node:path');
  const webpush = (await import('web-push')).default;
  const { default: sendPushHandler } = await import('../../../api/send-push');
  const { default: pushSubHandler } = await import('../../../api/push-subscriptions');
  const { default: cronHandler } = await import('../../../api/cron-attendance-alerts');
  const { default: whatsappHandler } = await import('../../../api/whatsapp');
  const { default: telegramHandler } = await import('../../../api/telegram');
  const {
    signHmacSessionToken,
    setServerSupabaseClient,
    resetServerSupabaseClient,
  } = await import('../../../api/_shared/session-auth');

  // Verify source files zero hardcoded secrets / Vite prefixes / direct browser fallbacks
  const viteConfigSrc = fs.readFileSync(path.resolve('vite.config.ts'), 'utf8');
  const cronSrc = fs.readFileSync(path.resolve('api/cron-attendance-alerts.ts'), 'utf8');
  const groqSvcSrc = fs.readFileSync(path.resolve('src/services/groq-ai.service.ts'), 'utf8');
  const tgSvcSrc = fs.readFileSync(path.resolve('src/services/telegram.service.ts'), 'utf8');

  assert(
    'Wave1 C-01b & C-02a: vite.config excludes TELEGRAM_/GROQ_, services remove direct vendor URLs, and cron removes hardcoded VAPID keys',
    !viteConfigSrc.includes('TELEGRAM_') &&
      !viteConfigSrc.includes('GROQ_') &&
      !cronSrc.includes('OBCW3DLo1qUpLq021YMbV0f-m-kwR_W40hzU47MY68E') &&
      !cronSrc.includes('BJxAOVY7XCFiipXVppN_IPu5rWUzXaLzhM33dytmGI6oQ0SES9Qspm3sTPYcz9euG1NhSOSZb8BHLShozXnotnI') &&
      !groqSvcSrc.includes('https://api.groq.com') &&
      !tgSvcSrc.includes('https://api.telegram.org'),
    'Source hygiene verified'
  );

  const prevEnv = {
    AUTH_JWT_SECRET: process.env.AUTH_JWT_SECRET,
    INTERNAL_PUSH_SECRET: process.env.INTERNAL_PUSH_SECRET,
    CRON_SECRET: process.env.CRON_SECRET,
    TELEGRAM_WEBHOOK_SECRET: process.env.TELEGRAM_WEBHOOK_SECRET,
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
    NODE_ENV: process.env.NODE_ENV,
  };

  const ephemeralVapid = webpush.generateVAPIDKeys();
  process.env.AUTH_JWT_SECRET = 'test_wave1_hmac_secret_2026_deterministic_key';
  process.env.INTERNAL_PUSH_SECRET = 'test_wave1_internal_push_secret_999';
  process.env.CRON_SECRET = 'test_wave1_cron_secret_777';
  process.env.TELEGRAM_WEBHOOK_SECRET = 'test_wave1_tg_webhook_secret_555';
  process.env.TELEGRAM_BOT_TOKEN = '';
  process.env.VAPID_PUBLIC_KEY = ephemeralVapid.publicKey;
  process.env.VAPID_PRIVATE_KEY = ephemeralVapid.privateKey;
  process.env.NODE_ENV = 'development'; // Intentionally test non-prod still enforces strict auth

  const todayWib = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const pushSubsStore: Array<{ id: string; user_id: string; endpoint: string; p256dh: string; auth: string }> = [
    {
      id: 'sub_owner_active',
      user_id: 'usr_guru_active',
      endpoint: 'https://fcm.googleapis.com/fcm/send/owner-active-endpoint',
      p256dh: 'p256dh_active',
      auth: 'auth_active',
    },
    {
      id: 'sub_owner_inactive',
      user_id: 'usr_guru_inactive',
      endpoint: 'https://fcm.googleapis.com/fcm/send/owner-inactive-endpoint',
      p256dh: 'p256dh_inactive',
      auth: 'auth_inactive',
    },
  ];
  const systemSettingsMap = new Map<string, string>();
  const fakeUsers: Record<string, any> = {
    usr_admin_1: { id: 'usr_admin_1', nip: '100', full_name: 'Admin', role: 'ADMIN', account_status: 'ACTIVE' },
    usr_guru_active: { id: 'usr_guru_active', nip: '201', full_name: 'Guru A', role: 'GURU', account_status: 'ACTIVE' },
    usr_guru_b: { id: 'usr_guru_b', nip: '202', full_name: 'Guru B', role: 'GURU', account_status: 'ACTIVE' },
    usr_guru_inactive: { id: 'usr_guru_inactive', nip: '203', full_name: 'Guru C', role: 'GURU', account_status: 'INACTIVE' },
  };

  setServerSupabaseClient({
    from: (table: string) => {
      const filters: Record<string, any> = {};
      const inFilters: Record<string, any[]> = {};
      let upsertPayload: any = null;
      let isDelete = false;

      const execList = () => {
        if (table === 'users') {
          let rows = Object.values(fakeUsers);
          if (inFilters.role) rows = rows.filter((u) => inFilters.role.includes(u.role));
          return { data: rows, error: null };
        }
        if (table === 'system_settings') {
          return {
            data: Array.from(systemSettingsMap.entries()).map(([key, value]) => ({ key, value })),
            error: null,
          };
        }
        if (table === 'school_events') {
          return {
            data: [{ id: 'ev_wib_lock', title: 'Rapat Uji Lock WIB', description: 'Anti duplikat', event_date: todayWib }],
            error: null,
          };
        }
        if (table === 'push_subscriptions') {
          if (isDelete && inFilters.endpoint) {
            return { data: [], error: null };
          }
          let rows = [...pushSubsStore];
          if (inFilters.user_id) rows = rows.filter((s) => inFilters.user_id.includes(s.user_id));
          if (table === 'push_subscriptions' && filters.endpoint) {
            rows = rows.filter((s) => s.endpoint === filters.endpoint);
          }
          return { data: rows, error: null };
        }
        return { data: [], error: null };
      };

      const chain: any = {
        select: () => chain,
        upsert: (payload: any) => {
          upsertPayload = payload;
          if (table === 'system_settings' && payload?.key) {
            systemSettingsMap.set(payload.key, payload.value);
          }
          if (table === 'push_subscriptions' && payload?.endpoint) {
            const idx = pushSubsStore.findIndex((s) => s.endpoint === payload.endpoint);
            const savedRow = { id: `sub_${pushSubsStore.length + 1}`, ...payload, updated_at: new Date().toISOString() };
            if (idx >= 0) pushSubsStore[idx] = savedRow;
            else pushSubsStore.push(savedRow);
          }
          return chain;
        },
        delete: () => {
          isDelete = true;
          return chain;
        },
        eq: (col: string, val: any) => {
          filters[col] = val;
          return chain;
        },
        in: (col: string, vals: any[]) => {
          inFilters[col] = vals;
          return chain;
        },
        single: async () => {
          if (table === 'push_subscriptions' && upsertPayload) {
            const saved = pushSubsStore.find((s) => s.endpoint === upsertPayload.endpoint) || upsertPayload;
            return { data: saved, error: null };
          }
          return { data: null, error: null };
        },
        maybeSingle: async () => {
          if (table === 'users' && filters.id) {
            return { data: fakeUsers[filters.id] || null, error: null };
          }
          if (table === 'push_subscriptions' && filters.endpoint) {
            return { data: pushSubsStore.find((s) => s.endpoint === filters.endpoint) || null, error: null };
          }
          return { data: null, error: null };
        },
        then: (resolve: any, reject?: any) => Promise.resolve(execList()).then(resolve, reject),
      };
      return chain;
    },
  });

  try {
    const adminToken = signHmacSessionToken('usr_admin_1', 'ADMIN')!;
    const guruBToken = signHmacSessionToken('usr_guru_b', 'GURU')!;

    // C-02 & C-04 on /api/send-push
    const spUnauth = createMockReqRes({
      method: 'POST',
      headers: { 'x-internal-secret': ephemeralVapid.privateKey }, // Must be REJECTED (no VAPID_PRIVATE_KEY fallback)
      body: { title: 'Test', body: 'Probe', targetRoles: ['GURU'], eventType: 'ANNOUNCEMENT' },
    });
    await sendPushHandler(spUnauth.req, spUnauth.res);

    const spSpoofGuru = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${guruBToken}` },
      body: {
        senderUserId: 'usr_admin_1',
        senderRole: 'ADMIN', // Spoofed body role
        eventType: 'ANNOUNCEMENT',
        targetRoles: ['GURU'],
        title: 'Siaran Palsu',
        body: 'Tidak boleh lolos',
      },
    });
    await sendPushHandler(spSpoofGuru.req, spSpoofGuru.res);

    const spGuruHybridTarget = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${guruBToken}` },
      body: {
        eventType: 'ATTENDANCE',
        targetRoles: ['ADMIN'],
        targetUserId: 'usr_guru_active', // Attempt targeting other teacher while setting ADMIN role
        title: 'Presensi',
        body: 'Celah target ganda',
      },
    });
    await sendPushHandler(spGuruHybridTarget.req, spGuruHybridTarget.res);

    const spInternalOk = createMockReqRes({
      method: 'POST',
      headers: { 'x-internal-secret': process.env.INTERNAL_PUSH_SECRET! },
      body: {
        eventType: 'SYSTEM',
        targetUserId: 'usr_nonexistent_nobody',
        title: 'Internal Ping',
        body: 'Test secret internal valid',
      },
    });
    await sendPushHandler(spInternalOk.req, spInternalOk.res);

    const spGuruPeerSpamBlocked = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${guruBToken}` },
      body: {
        eventType: 'ATTENDANCE',
        targetRoles: ['GURU', 'ADMIN', 'KEPSEK', 'OPERATOR'],
        title: 'Presensi Masuk: Guru B Peer Spam',
        body: 'Tidak boleh push ke sesama GURU.',
        tag: 'att_checkin_usr_guru_b_spam',
      },
    });
    await sendPushHandler(spGuruPeerSpamBlocked.req, spGuruPeerSpamBlocked.res);

    const spGuruBroadcastAttendance = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${guruBToken}` },
      body: {
        eventType: 'ATTENDANCE',
        targetRoles: ['ADMIN', 'KEPSEK', 'OPERATOR'],
        title: 'Presensi Masuk: Guru B',
        body: 'Guru B telah absen masuk pukul 07:01 WIB.',
        tag: 'att_checkin_usr_guru_b_0701',
      },
    });
    await sendPushHandler(spGuruBroadcastAttendance.req, spGuruBroadcastAttendance.res);

    const spSecondTeacherNotDropped = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${adminToken}` },
      body: {
        eventType: 'ATTENDANCE',
        targetRoles: ['ADMIN', 'KEPSEK', 'OPERATOR'],
        title: 'Presensi Masuk: Admin',
        body: 'Admin telah absen masuk pukul 07:02 WIB.',
        tag: 'att_checkin_usr_admin_1_0702',
      },
    });
    await sendPushHandler(spSecondTeacherNotDropped.req, spSecondTeacherNotDropped.res);

    const spGuruBroadcastLeave = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${guruBToken}` },
      body: {
        eventType: 'LEAVE',
        targetRoles: ['ADMIN', 'KEPSEK', 'OPERATOR'],
        title: 'Info Izin Guru: Guru B',
        body: 'Guru B mengajukan SAKIT (2026-12-09).',
        tag: 'leave_bcast_sakit_usr_guru_b_1',
      },
    });
    await sendPushHandler(spGuruBroadcastLeave.req, spGuruBroadcastLeave.res);

    assert(
      'Wave1 C-02 & C-04 + Wave5 CrossPhone Push: /api/send-push rejects VAPID as secret (401), blocks spoof/peer-spam (403), allows supervisor ATTENDANCE/LEAVE alerts without dropping consecutive teachers (200)',
      spUnauth.getStatus() === 401 &&
        spSpoofGuru.getStatus() === 403 &&
        spGuruHybridTarget.getStatus() === 403 &&
        spGuruPeerSpamBlocked.getStatus() === 403 &&
        spInternalOk.getStatus() === 200 &&
        spGuruBroadcastAttendance.getStatus() === 200 &&
        spSecondTeacherNotDropped.getStatus() === 200 &&
        spSecondTeacherNotDropped.getJson()?.skipped !== true &&
        spGuruBroadcastLeave.getStatus() === 200,
      `unauth=${spUnauth.getStatus()}, spoof=${spSpoofGuru.getStatus()}, hybrid=${spGuruHybridTarget.getStatus()}, peerSpam=${spGuruPeerSpamBlocked.getStatus()}, internal=${spInternalOk.getStatus()}, att=${spGuruBroadcastAttendance.getStatus()}, second=${spSecondTeacherNotDropped.getStatus()}(skip=${spSecondTeacherNotDropped.getJson()?.skipped}), leave=${spGuruBroadcastLeave.getStatus()}`
    );

    // C-03 on /api/push-subscriptions
    const psLegacySb = createMockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer SB_JWT_usr_guru_active_99999' },
      body: { endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: 'p', auth: 'a' },
    });
    await pushSubHandler(psLegacySb.req, psLegacySb.res);

    const psLegacyUsr = createMockReqRes({
      method: 'POST',
      headers: { authorization: 'Bearer usr_guru_active' },
      body: { endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: 'p', auth: 'a' },
    });
    await pushSubHandler(psLegacyUsr.req, psLegacyUsr.res);

    const psConflictActive = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${guruBToken}` },
      body: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/owner-active-endpoint',
        p256dh: 'p2',
        auth: 'a2',
      },
    });
    await pushSubHandler(psConflictActive.req, psConflictActive.res);

    const psReclaimInactive = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${guruBToken}` },
      body: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/owner-inactive-endpoint',
        p256dh: 'p3',
        auth: 'a3',
      },
    });
    await pushSubHandler(psReclaimInactive.req, psReclaimInactive.res);

    assert(
      'Wave1 C-03: /api/push-subscriptions drops SB_JWT_/usr_ legacy auth (401), enforces 409 ENDPOINT_CONFLICT for active owner, and permits reclaiming inactive owner endpoint (200)',
      psLegacySb.getStatus() === 401 &&
        psLegacyUsr.getStatus() === 401 &&
        psConflictActive.getStatus() === 409 &&
        psConflictActive.getJson()?.errorCode === 'ENDPOINT_CONFLICT' &&
        psReclaimInactive.getStatus() === 200 &&
        psReclaimInactive.getJson()?.persisted === true,
      `sb=${psLegacySb.getStatus()}, usr=${psLegacyUsr.getStatus()}, conflict=${psConflictActive.getStatus()}, reclaim=${psReclaimInactive.getStatus()}`
    );

    // C-05 on /api/cron-attendance-alerts (forged vercel headers + role check + daily WIB lock)
    const cronForgedHeaders = createMockReqRes({
      method: 'GET',
      query: { type: 'auto' },
      headers: {
        'x-vercel-cron': '1',
        'user-agent': 'vercel-cron/1.0',
      },
    });
    await cronHandler(cronForgedHeaders.req, cronForgedHeaders.res);

    const cronGuruDenied = createMockReqRes({
      method: 'GET',
      query: { type: 'morning' },
      headers: { authorization: `Bearer ${guruBToken}` },
    });
    await cronHandler(cronGuruDenied.req, cronGuruDenied.res);

    // Replace push endpoint with unreachable local socket so webpush rejects quickly without external network
    pushSubsStore.splice(0, pushSubsStore.length, {
      id: 'sub_local_dead',
      user_id: 'usr_guru_active',
      endpoint: 'http://127.0.0.1:1/test-sub',
      p256dh: 'BNcRdreALRF8FsIIX6W3A-test-key',
      auth: 'tBHItDaAhsTBHig',
    });

    const cronFirstRun = createMockReqRes({
      method: 'GET',
      query: { type: 'morning' },
      headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
    await cronHandler(cronFirstRun.req, cronFirstRun.res);

    const cronDuplicateRun = createMockReqRes({
      method: 'GET',
      query: { type: 'morning' },
      headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
    await cronHandler(cronDuplicateRun.req, cronDuplicateRun.res);

    assert(
      'Wave1 C-05: /api/cron-attendance-alerts rejects spoofed x-vercel-cron/User-Agent (401), rejects GURU (403), and enforces WIB daily anti-duplicate lock',
      cronForgedHeaders.getStatus() === 401 &&
        cronGuruDenied.getStatus() === 403 &&
        cronFirstRun.getStatus() === 200 &&
        cronDuplicateRun.getStatus() === 200 &&
        cronDuplicateRun.getJson()?.skippedDuplicateWib === true,
      `forged=${cronForgedHeaders.getStatus()}, guru=${cronGuruDenied.getStatus()}, dup=${cronDuplicateRun.getJson()?.skippedDuplicateWib}`
    );

    // C-06 on /api/telegram & /api/whatsapp
    const tgOutboundUnauth = createMockReqRes({
      method: 'POST',
      body: { action: 'send_message', text: 'halo' },
    });
    await telegramHandler(tgOutboundUnauth.req, tgOutboundUnauth.res);

    const tgWebhookNoSecret = createMockReqRes({
      method: 'POST',
      body: { message: { chat: { id: 123 }, text: '/status' } },
    });
    await telegramHandler(tgWebhookNoSecret.req, tgWebhookNoSecret.res);

    const tgWebhookBadSecret = createMockReqRes({
      method: 'POST',
      headers: { 'x-telegram-bot-api-secret-token': 'wrong_secret' },
      body: { message: { chat: { id: 123 }, text: '/status' } },
    });
    await telegramHandler(tgWebhookBadSecret.req, tgWebhookBadSecret.res);

    const tgWebhookOk = createMockReqRes({
      method: 'POST',
      headers: { 'x-telegram-bot-api-secret-token': process.env.TELEGRAM_WEBHOOK_SECRET! },
      body: { message: { chat: { id: 123 }, text: '/status' } },
    });
    await telegramHandler(tgWebhookOk.req, tgWebhookOk.res);

    const waUnauth = createMockReqRes({
      method: 'POST',
      body: { action: 'send_attendance_notification', teacherName: 'Evil' },
    });
    await whatsappHandler(waUnauth.req, waUnauth.res);

    const waGuruRawForbidden = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${guruBToken}` },
      body: { action: 'test_connection' },
    });
    await whatsappHandler(waGuruRawForbidden.req, waGuruRawForbidden.res);

    const waAdminOk = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${adminToken}` },
      body: { action: 'test_connection' },
    });
    await whatsappHandler(waAdminOk.req, waAdminOk.res);

    assert(
      'Wave1 C-06: /api/telegram locks outbound actions (401) & validates X-Telegram-Bot-Api-Secret-Token (401 vs 200); /api/whatsapp locks unauth (401) & restricts test_connection to staff (403 vs 200)',
      tgOutboundUnauth.getStatus() === 401 &&
        tgWebhookNoSecret.getStatus() === 401 &&
        tgWebhookBadSecret.getStatus() === 401 &&
        tgWebhookOk.getStatus() === 200 &&
        waUnauth.getStatus() === 401 &&
        waGuruRawForbidden.getStatus() === 403 &&
        waAdminOk.getStatus() === 200,
      `tgOut=${tgOutboundUnauth.getStatus()}, tgNoSec=${tgWebhookNoSecret.getStatus()}, tgOk=${tgWebhookOk.getStatus()}, waUn=${waUnauth.getStatus()}, waGuru=${waGuruRawForbidden.getStatus()}, waAdm=${waAdminOk.getStatus()}`
    );

    // Multi-platform CORS allowlist vs evil origin check across all 5 endpoints
    const evilCorsChecks = [];
    const capCorsChecks = [];
    for (const h of [sendPushHandler, pushSubHandler, cronHandler, whatsappHandler, telegramHandler]) {
      const evil = createMockReqRes({
        method: 'OPTIONS',
        headers: { origin: 'https://evil-attacker.example' },
      });
      await h(evil.req, evil.res);
      evilCorsChecks.push(!evil.getHeaders()['access-control-allow-origin']);

      const cap = createMockReqRes({
        method: 'OPTIONS',
        headers: { origin: 'capacitor://localhost', 'x-saga-platform': 'capacitor' },
      });
      await h(cap.req, cap.res);
      capCorsChecks.push(
        cap.getHeaders()['access-control-allow-origin'] === 'capacitor://localhost' &&
          cap.getHeaders()['access-control-allow-credentials'] === 'true'
      );
    }

    const electronCors = createMockReqRes({
      method: 'OPTIONS',
      headers: { origin: 'null', 'x-saga-platform': 'electron' },
    });
    await sendPushHandler(electronCors.req, electronCors.res);

    assert(
      'Wave1 CORS Allowlist: All 5 endpoints reject wildcard * / untrusted origins and support Capacitor Android & Electron',
      evilCorsChecks.every(Boolean) &&
        capCorsChecks.every(Boolean) &&
        electronCors.getHeaders()['access-control-allow-origin'] === 'null' &&
        electronCors.getHeaders()['access-control-allow-credentials'] === 'true',
      `evilBlocked=${evilCorsChecks.every(Boolean)}, capAllowed=${capCorsChecks.every(Boolean)}`
    );
  } finally {
    resetServerSupabaseClient();
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }

  return {
    suiteName: 'Broadcast & Notification Wave 1 Security Suite (C-01..C-06)',
    passed,
    failed,
    results,
  };
}
