// Vercel Serverless Function: api/cron-attendance-alerts.ts
// Handles scheduled background push notifications & server-side Auto Check-Out Only
// Runs automatically via Vercel Cron even when phone/browser is closed

import webpush from 'web-push';
import {
  serverSupabase,
  authenticateUser,
  applyAuthCorsHeaders,
  timingSafeSecretEquals,
} from './_shared/session-auth.js';
import { runAutoCheckout } from './_shared/auto-checkout.js';
import { purgeExpiredIncidentPhotos } from './_shared/attendance-fallback-cloud.js';
import { fetchServerSchoolWeather, formatWeatherPushNote } from './_shared/weather.js';

const safeEnv: Record<string, string | undefined> =
  typeof process !== 'undefined' && process?.env
    ? process.env
    : ((typeof import.meta !== 'undefined' && (import.meta as any)?.env) || {});

let isVapidReady = false;
function ensureVapidReady(): boolean {
  if (isVapidReady) return true;
  const publicKey = (safeEnv.VAPID_PUBLIC_KEY || safeEnv.VITE_VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (safeEnv.VAPID_PRIVATE_KEY || '').trim();
  const subject = (safeEnv.VAPID_SUBJECT || 'mailto:admin@sekolah.sch.id').trim();

  if (!publicKey || !privateKey) {
    return false;
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    isVapidReady = true;
    return true;
  } catch (err) {
    console.error('[CronPush] VAPID configuration error:', err);
    return false;
  }
}

async function authorizeCronOrAdminRequest(
  req: any
): Promise<{ ok: true; via: string } | { ok: false; status: number; message: string }> {
  const authHeader = typeof req?.headers?.authorization === 'string' ? req.headers.authorization : '';
  const cronSecret = (safeEnv.CRON_SECRET || '').trim();

  // 1. Authorized Vercel Cron strictly via CRON_SECRET (constant-time)
  if (cronSecret && /^Bearer\s+/i.test(authHeader)) {
    const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (timingSafeSecretEquals(bearerToken, cronSecret)) {
      return { ok: true, via: 'cron_secret' };
    }
  }

  // 2. Authorized ADMIN / OPERATOR stateful session
  const auth = await authenticateUser(req);
  if (auth.ok) {
    const role = String(auth.role || auth.user?.role || '').toUpperCase().trim();
    if (role === 'ADMIN' || role === 'OPERATOR') {
      return { ok: true, via: `admin_session:${auth.userId}` };
    }
    return {
      ok: false,
      status: 403,
      message: 'Akses ditolak: hanya Admin/Operator atau Cron Server yang diizinkan.',
    };
  }

  return { ok: false, status: 401, message: 'Unauthorized cron or auto-checkout request.' };
}

export default async function handler(req: any, res: any) {
  applyAuthCorsHeaders(req, res, 'GET, POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const gate = await authorizeCronOrAdminRequest(req);
  if (!gate.ok) {
    return res.status(gate.status).json({ ok: false, errorMessage: gate.message });
  }

  const reqType = (req.query && req.query.type) || (req.body && req.body.type) || 'auto';

  // Dedicated route: Server-Side Auto Check-Out Only (Hanya Pulang)
  if (reqType === 'auto-checkout') {

    try {
      const isAdminTriggered = gate.via.startsWith('admin_session:');
      const targetDateParam = isAdminTriggered
        ? (req.query?.date || req.body?.date || undefined)
        : undefined;
      const result = await runAutoCheckout(serverSupabase, {
        targetDateStr: typeof targetDateParam === 'string' ? targetDateParam : undefined,
        forceRun: isAdminTriggered,
      });
      // Auto-purge verified/rejected attendance incident photos older than 14 days (keeps text history intact)
      const purgeResult = await purgeExpiredIncidentPhotos(serverSupabase).catch(() => ({
        purgedCount: 0,
        errors: [],
      }));

      // Auto-purge stale attendance activity notifications older than 14 days (preserves ANNOUNCEMENT)
      let attendanceNotifsPurged = 0;
      try {
        const fourteenDaysAgoIso = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
        const { data: purgedRows } = await serverSupabase
          .from('notifications')
          .delete()
          .in('type', ['SUCCESS', 'INFO'])
          .like('title', 'Presensi %')
          .lt('created_at', fourteenDaysAgoIso)
          .select('id');
        attendanceNotifsPurged = Array.isArray(purgedRows) ? purgedRows.length : 0;
      } catch {
        // non-blocking notification retention cleanup
      }

      return res.status(200).json({
        ...result,
        incidentPhotosPurged: purgeResult.purgedCount,
        attendanceNotifsPurged,
        type: 'auto-checkout',
        triggeredBy: gate.via,
      });
    } catch (err: any) {
      console.error('[CronAutoCheckout] Error:', err);
      return res.status(500).json({
        ok: false,
        type: 'auto-checkout',
        errorMessage: err?.message || 'Gagal menjalankan auto check-out server.',
      });
    }
  }

  if (!ensureVapidReady()) {
    return res.status(500).json({ ok: false, errorMessage: 'VAPID keys not configured.' });
  }

  // Calculate Jakarta Time (WIB, UTC+7)
  const now = new Date();
  const jakartaTimeStr = now.toLocaleTimeString('en-US', { timeZone: 'Asia/Jakarta', hour12: false });
  const [curH] = jakartaTimeStr.split(':').map((n) => parseInt(n, 10));
  
  // Format Date in Jakarta
  const jakartaDateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' });
  const todayDateStr = jakartaDateFormatter.format(now); // YYYY-MM-DD
  const dayOfMonth = parseInt(todayDateStr.split('-')[2], 10);
  
  // Day of week: 0=Sun, 1=Mon, ..., 5=Fri, 6=Sat
  const jakartaDayFormatter = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jakarta', weekday: 'short' });
  const dayName = jakartaDayFormatter.format(now);
  const isWeekend = dayName === 'Sat' || dayName === 'Sun';

  // Fetch today's holidays/agendas once (supports end_date ranges & allow_attendance override)
  let todayHolidayBlocked = false;
  let todayHolidayAllowOverride = false;
  const todayAgendas: Array<{ id: string; title: string; description?: string }> = [];
  try {
    let holQuery: any = serverSupabase
      .from('holidays')
      .select('id, date, end_date, name, type, category_type, is_holiday, allow_attendance, description');
    let holRes = typeof holQuery.lte === 'function' ? await holQuery.lte('date', todayDateStr) : await holQuery;

    if (holRes?.error && (String(holRes.error.code) === 'PGRST204' || String(holRes.error.code) === '42703' || String(holRes.error.message || '').toLowerCase().includes('end_date') || String(holRes.error.message || '').toLowerCase().includes('allow_attendance'))) {
      holQuery = serverSupabase
        .from('holidays')
        .select('id, date, name, type, category_type, is_holiday, description');
      holRes = typeof holQuery.eq === 'function' ? await holQuery.eq('date', todayDateStr) : await holQuery;
    }

    const rows = Array.isArray(holRes?.data) ? holRes.data : [];
    const matchingRows = rows.filter((h: any) => {
      if (!h?.date) return false;
      const start = String(h.date).trim().slice(0, 10);
      const rawEnd = h.end_date ? String(h.end_date).trim().slice(0, 10) : '';
      const end = rawEnd && rawEnd >= start ? rawEnd : start;
      return start <= todayDateStr && todayDateStr <= end;
    });

    const holidayEntries = matchingRows.filter((h: any) => {
      if (h.is_holiday === false || h.category_type === 'SCHEDULE') return false;
      if (
        h.is_holiday === undefined &&
        ['RAPAT', 'UJIAN', 'UPACARA', 'WORKSHOP', 'OTHER'].includes(String(h.type || '').toUpperCase())
      ) {
        return false;
      }
      return true;
    });

    todayHolidayAllowOverride = holidayEntries.some((h: any) => h.allow_attendance === true);
    todayHolidayBlocked = !todayHolidayAllowOverride && holidayEntries.length > 0;

    for (const row of matchingRows) {
      const isSchedule =
        row.category_type === 'SCHEDULE' ||
        row.is_holiday === false ||
        ['RAPAT', 'UJIAN', 'UPACARA', 'WORKSHOP', 'OTHER'].includes(String(row.type || '').toUpperCase());
      if (isSchedule && row.name) {
        todayAgendas.push({ id: String(row.id || ''), title: String(row.name), description: row.description || undefined });
      }
    }
  } catch (holErr: any) {
    console.warn('[CronPush] Warning checking holidays table:', holErr?.message || String(holErr));
  }

  const isOffDayForAlerts = todayHolidayBlocked || (isWeekend && !todayHolidayAllowOverride);

  // Dynamic system settings from Supabase
  let reminderCheckinTime = '06:30';
  let reminderCheckoutTime = '13:00';
  let reminderFridayCheckoutTime = '11:00';
  let reminderCheckinEnabled = true;
  let reminderCheckoutEnabled = true;
  let schoolLatRaw: unknown;
  let schoolLngRaw: unknown;
  const dailyLockKey = `cron_push_dispatch_lock_wib_${todayDateStr}`;
  const alreadySentTags = new Set<string>();

  const cronSettingKeys = [
    'geofence_lat',
    'geofence_lng',
    'reminder_checkin_time',
    'reminder_checkin_enabled',
    'reminder_checkout_time',
    'work_checkout_start',
    'reminder_friday_checkout_time',
    'friday_checkout_start',
    'reminder_checkout_enabled',
    dailyLockKey,
  ];

  try {
    const settingsQuery: any = serverSupabase.from('system_settings').select('key, value');
    const { data: dbSettings } =
      typeof settingsQuery.in === 'function'
        ? await settingsQuery.in('key', cronSettingKeys)
        : await settingsQuery;
    if (dbSettings && Array.isArray(dbSettings)) {
      const map: Record<string, string> = {};
      dbSettings.forEach((item) => {
        if (item.key && item.value) map[item.key] = item.value;
      });
      if (map.geofence_lat) schoolLatRaw = map.geofence_lat;
      if (map.geofence_lng) schoolLngRaw = map.geofence_lng;
      if (map.reminder_checkin_time) reminderCheckinTime = map.reminder_checkin_time;
      if (map.reminder_checkin_enabled !== undefined) reminderCheckinEnabled = map.reminder_checkin_enabled !== 'false';
      if (map.reminder_checkout_time) reminderCheckoutTime = map.reminder_checkout_time;
      else if (map.work_checkout_start) reminderCheckoutTime = map.work_checkout_start;
      if (map.reminder_friday_checkout_time) reminderFridayCheckoutTime = map.reminder_friday_checkout_time;
      else if (map.friday_checkout_start) reminderFridayCheckoutTime = map.friday_checkout_start;
      if (map.reminder_checkout_enabled !== undefined) reminderCheckoutEnabled = map.reminder_checkout_enabled !== 'false';

      if (map[dailyLockKey]) {
        try {
          const parsedLock = JSON.parse(map[dailyLockKey]);
          if (parsedLock && parsedLock.date === todayDateStr && Array.isArray(parsedLock.sentTags)) {
            for (const t of parsedLock.sentTags) {
              if (typeof t === 'string' && t) alreadySentTags.add(t);
            }
          }
        } catch {
          // Ignore corrupted lock value cleanly
        }
      }
    }
  } catch (err: any) {
    console.warn('[CronPush] Warning fetching system_settings:', err.message);
  }

  const alertsToSend: Array<{
    title: string;
    body: string;
    tag: string;
    url: string;
    targetRoles?: string[];
  }> = [];

  const isFriday = dayName === 'Fri';
  const [checkinH] = reminderCheckinTime.split(':').map((n) => parseInt(n, 10));
  const morningSlotHour = isNaN(checkinH) ? 6 : checkinH;
  const targetCheckoutTimeStr = isFriday ? reminderFridayCheckoutTime : reminderCheckoutTime;
  const [checkoutTargetH] = targetCheckoutTimeStr.split(':').map((n) => parseInt(n, 10));
  const targetHour = isNaN(checkoutTargetH) ? (isFriday ? 11 : 13) : checkoutTargetH;

  const isMorningSlot = reqType === 'morning' || curH === morningSlotHour;
  const isCheckoutSlot = reqType === 'checkout' || curH === targetHour;
  const needsMorningWeather = !isOffDayForAlerts && isMorningSlot && reqType !== 'checkout' && reminderCheckinEnabled;
  const needsCheckoutWeather = !isOffDayForAlerts && isCheckoutSlot && reqType !== 'morning' && reminderCheckoutEnabled;

  const schoolWeather =
    needsMorningWeather || needsCheckoutWeather
      ? await fetchServerSchoolWeather(
          schoolLatRaw,
          schoolLngRaw,
          needsCheckoutWeather && !needsMorningWeather ? 'CHECKOUT' : 'MORNING',
          targetHour
        ).catch(() => null)
      : null;

  // 1. 💰 PENGINGAT HARI GAJIAN BULANAN (H-3, H-2, H-1, HARI H TANGGAL 10)
  // Hanya dikirimkan 1x per hari pada slot pagi (bukan slot checkout kepulangan siang)
  if (isMorningSlot && reqType !== 'checkout') {
    if (dayOfMonth === 7) {
      alertsToSend.push({
        title: '💰 Pengingat: 3 Hari Lagi Hari Gajian! (Tanggal 10)',
        body: 'Halo Bapak/Ibu Guru & Staf! 3 hari lagi (tanggal 10) adalah Hari Gajian bulanan. Tetap semangat mengajar dan selalu lakukan presensi.',
        tag: `payday_h3_${todayDateStr}`,
        url: '/?tab=BERANDA',
      });
    } else if (dayOfMonth === 8) {
      alertsToSend.push({
        title: '💰 Pengingat: 2 Hari Lagi Hari Gajian! (Tanggal 10)',
        body: 'Halo Bapak/Ibu Guru & Staf! 2 hari lagi (tanggal 10) adalah Hari Gajian bulanan. Tetap semangat mengajar dan selalu lakukan presensi.',
        tag: `payday_h2_${todayDateStr}`,
        url: '/?tab=BERANDA',
      });
    } else if (dayOfMonth === 9) {
      alertsToSend.push({
        title: '💰 Pengingat: Besok Hari Gajian! (Tanggal 10)',
        body: 'Halo Bapak/Ibu Guru & Staf! Besok (tanggal 10) adalah jadwal penggajian bulanan. Tetap semangat mengajar dan jangan lupa presensi.',
        tag: `payday_h1_${todayDateStr}`,
        url: '/?tab=BERANDA',
      });
    } else if (dayOfMonth === 10) {
      alertsToSend.push({
        title: '💰 Hari Gajian Telah Tiba! (Tanggal 10)',
        body: 'Selamat Bapak/Ibu Guru & Staf! Hari ini tanggal 10 adalah Hari Gajian Guru & Staf. Tetap semangat mengajar dan jangan lupa presensi masuk & pulang.',
        tag: `payday_h0_${todayDateStr}`,
        url: '/?tab=BERANDA',
      });
    }
  }

  // 2. PENGINGAT PRESENSI MASUK PAGI (Hari Kerja Aktif atau Libur dengan Sakelar Presensi ON)
  if (!isOffDayForAlerts && isMorningSlot && reqType !== 'checkout' && reminderCheckinEnabled) {
    const morningWeatherNote = formatWeatherPushNote(schoolWeather, 'MORNING');
    alertsToSend.push({
      title: schoolWeather?.isRainLikely
        ? '⏰ Pengingat Masuk Pagi • Sedia Payung'
        : '⏰ Pengingat Presensi Masuk Pagi',
      body: `Selamat pagi Bapak/Ibu Guru! Pengingat presensi masuk (${reminderCheckinTime} WIB). Jangan lupa melakukan presensi masuk sebelum jam pembelajaran dimulai.${morningWeatherNote}`,
      tag: `checkin_morning_${todayDateStr}`,
      url: '/?tab=BERANDA',
    });
  }

  // 3. PENGINGAT PRESENSI PULANG (Hari Kerja Aktif atau Libur dengan Sakelar Presensi ON)
  if (!isOffDayForAlerts && isCheckoutSlot && reqType !== 'morning' && reminderCheckoutEnabled) {
    const departureTime = `${targetCheckoutTimeStr.replace(':', '.')} WIB`;
    const checkoutWeatherNote = formatWeatherPushNote(schoolWeather, 'CHECKOUT');
    alertsToSend.push({
      title: schoolWeather?.isRainLikely
        ? '🔔 Waktunya Pulang • Waspada Hujan'
        : '🔔 Waktu Pulang Sekolah Tiba!',
      body: `Bapak/Ibu Guru, jam kepulangan resmi (${departureTime}) telah tiba. Jangan lupa scan QR / Absen Pulang sebelum meninggalkan area sekolah.${checkoutWeatherNote}`,
      tag: `checkout_afternoon_${todayDateStr}`,
      url: '/?tab=BERANDA',
    });
  }

  // 4. AGENDA SEKOLAH HARI INI (Dari tabel holidays kategori SCHEDULE)
  for (const ev of todayAgendas) {
    alertsToSend.push({
      title: `Agenda Hari Ini: ${ev.title}`,
      body: `${ev.title}${ev.description ? ' - ' + ev.description : ''}. Tetap masuk & presensi.`,
      tag: `agenda_${todayDateStr}_${ev.id || 'ev'}`,
      url: '/?tab=BERANDA',
    });
  }

  if (alertsToSend.length === 0) {
    return res.status(200).json({
      ok: true,
      message: 'Tidak ada jadwal notifikasi yang perlu dikirimkan saat ini.',
      time: jakartaTimeStr,
      date: todayDateStr,
    });
  }

  // Filter anti-kirim ganda per hari WIB (Asia/Jakarta)
  const pendingAlerts = alertsToSend.filter((a) => !alreadySentTags.has(a.tag));
  if (pendingAlerts.length === 0) {
    return res.status(200).json({
      ok: true,
      skippedDuplicateWib: true,
      message: 'Seluruh notifikasi jadwal hari ini (WIB) sudah dikirim sebelumnya.',
      alertsDispatched: [],
      alreadySentTags: Array.from(alreadySentTags),
      time: jakartaTimeStr,
      date: todayDateStr,
    });
  }

  // Fetch all active push subscriptions
  const { data: subscriptions, error: subErr } = await serverSupabase
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth');

  if (subErr || !subscriptions || subscriptions.length === 0) {
    return res.status(200).json({
      ok: true,
      message: 'Tidak ada perangkat terdaftar di push_subscriptions.',
      alertsCount: pendingAlerts.length,
      date: todayDateStr,
    });
  }

  // Kunci slot WIB hari ini di system_settings sebelum pengiriman paralel
  const updatedSentTags = Array.from(
    new Set([...alreadySentTags, ...pendingAlerts.map((a) => a.tag)])
  );
  try {
    await serverSupabase.from('system_settings').upsert(
      {
        key: dailyLockKey,
        value: JSON.stringify({
          date: todayDateStr,
          sentTags: updatedSentTags,
          updatedAt: new Date().toISOString(),
        }),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' }
    );
  } catch (lockErr: any) {
    console.warn('[CronPush] Warning saving daily WIB dispatch lock:', lockErr?.message);
  }

  let totalSent = 0;
  let totalFailed = 0;
  const staleEndpoints: string[] = [];

  for (const alert of pendingAlerts) {
    const payload = JSON.stringify({
      title: alert.title,
      body: alert.body,
      url: alert.url,
      action_url: alert.url,
      tag: alert.tag,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
    });

    await Promise.allSettled(
      subscriptions.map(async (sub: any) => {
        const pushSubscription = {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        };

        try {
          await webpush.sendNotification(pushSubscription, payload);
          totalSent++;
        } catch (err: any) {
          totalFailed++;
          if (err.statusCode === 404 || err.statusCode === 410) {
            staleEndpoints.push(sub.endpoint);
          }
        }
      })
    );
  }

  // Clean stale endpoints
  if (staleEndpoints.length > 0) {
    await serverSupabase.from('push_subscriptions').delete().in('endpoint', staleEndpoints);
  }

  return res.status(200).json({
    ok: true,
    alertsDispatched: pendingAlerts.map((a) => a.title),
    totalSent,
    totalFailed,
    cleanedStale: staleEndpoints.length,
    time: jakartaTimeStr,
    date: todayDateStr,
  });
}
