// Vercel Serverless Function: api/send-push.ts
// Handles sending encrypted Web Push notifications to teachers, admin, and kepsek via Google FCM / Apple APNs

import webpush from 'web-push';
import {
  serverSupabase,
  authenticateUser,
  applyAuthCorsHeaders,
  isAuthorizedInternalPushRequest,
} from './_shared/session-auth.js';
import {
  sanitizeServerText,
  sanitizeServerActionUrl,
  isDangerousServerUrl,
  resolveTargetUserIdsByScopes,
} from './_shared/notification-targeting.js';

const safeEnv: Record<string, string | undefined> =
  typeof process !== 'undefined' && process?.env
    ? process.env
    : ((typeof import.meta !== 'undefined' && (import.meta as any)?.env) || {});

let isVapidConfigured = false;
function ensureVapidConfigured(): boolean {
  if (isVapidConfigured) return true;
  const publicKey = (safeEnv.VAPID_PUBLIC_KEY || safeEnv.VITE_VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (safeEnv.VAPID_PRIVATE_KEY || '').trim();
  const subject = (safeEnv.VAPID_SUBJECT || 'mailto:admin@sekolah.sch.id').trim();

  if (!publicKey || !privateKey) {
    return false;
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    isVapidConfigured = true;
    return true;
  } catch (err) {
    console.error('VAPID setup error:', err);
    return false;
  }
}

interface PushRequestBody {
  targetRoles?: (
    | 'ALL'
    | 'ADMIN'
    | 'KEPSEK'
    | 'GURU'
    | 'GURU_SMP'
    | 'GURU_SMA'
    | 'WALI_KELAS'
    | 'OPERATOR'
  )[];
  targetUserId?: string;
  eventType?: 'ATTENDANCE' | 'LEAVE' | 'SCHEDULE' | 'ANNOUNCEMENT' | 'CRITICAL' | 'SYSTEM';
  severity?: 'INFO' | 'SUCCESS' | 'WARNING' | 'CRITICAL';
  title: string;
  body: string;
  url?: string;
  action_url?: string;
  tag?: string;
  idempotencyKey?: string;
  icon?: string;
  badge?: string;
  actions?: Array<{ action: string; title: string }>;
}

/**
 * Helper: Cek apakah waktu saat ini berada di dalam jendela Quiet Hours (HH:mm)
 */
function isInQuietHours(startTimeStr?: string | null, endTimeStr?: string | null): boolean {
  if (!startTimeStr || !endTimeStr) return false;
  try {
    const now = new Date();
    // Jakarta time (UTC+7); normalize ICU "24:xx" midnight formatting to "00:xx"
    const jakartaTimeStr = now.toLocaleTimeString('en-US', { timeZone: 'Asia/Jakarta', hour12: false });
    const [rawH, curM] = jakartaTimeStr.split(':').map((n) => parseInt(n, 10));
    const curH = rawH === 24 ? 0 : rawH;
    const currentMin = curH * 60 + curM;

    const [sH, sM] = startTimeStr.split(':').map((n) => parseInt(n, 10));
    const startMin = sH * 60 + sM;

    const [eH, eM] = endTimeStr.split(':').map((n) => parseInt(n, 10));
    const endMin = eH * 60 + eM;

    if (startMin <= endMin) {
      return currentMin >= startMin && currentMin < endMin;
    } else {
      // Overnight (misal 21:00 sampai 05:00)
      return currentMin >= startMin || currentMin < endMin;
    }
  } catch {
    return false;
  }
}

export default async function handler(req: any, res: any) {
  applyAuthCorsHeaders(req, res, 'POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed. Gunakan POST.' });
  }

  // Verifikasi Autentikasi Pengirim (INTERNAL_PUSH_SECRET atau Session Terverifikasi di SEMUA environment)
  const isInternalServerCall = isAuthorizedInternalPushRequest(req);
  let verifiedSenderUserId = 'SYSTEM_INTERNAL';
  let verifiedSenderRole = 'ADMIN';

  if (!isInternalServerCall) {
    const auth = await authenticateUser(req);
    if (!auth.ok) {
      return res.status(auth.status).json({
        ok: false,
        errorCode: auth.errorCode,
        error: auth.errorMessage,
      });
    }
    verifiedSenderUserId = auth.userId;
    verifiedSenderRole = String(auth.role || auth.user?.role || '').toUpperCase().trim();
  }

  const {
    targetRoles,
    targetUserId,
    eventType = 'SYSTEM',
    severity = 'INFO',
    title,
    body,
    url = '/',
    action_url,
    tag = `push_${Date.now()}`,
    idempotencyKey,
    icon = '/school-logo.png',
    badge = '/favicon.png',
    actions = [
      { action: 'open_app', title: 'Buka Aplikasi' },
      { action: 'close', title: 'Tutup' },
    ],
  }: PushRequestBody = req.body || {};

  const sanitizedTitle = sanitizeServerText(title, 120);
  const sanitizedBody = sanitizeServerText(body, 500);

  if (!sanitizedTitle || !sanitizedBody) {
    return res.status(400).json({ error: 'Field "title" dan "body" wajib diisi.' });
  }

  // Otorisasi Role Pengirim (murni dari sesi server terverifikasi, BUKAN req.body)
  const allowedSenderRoles = new Set(['ADMIN', 'OPERATOR', 'KEPSEK', 'GURU']);
  if (!allowedSenderRoles.has(verifiedSenderRole)) {
    return res.status(403).json({
      ok: false,
      error: 'Forbidden: Peran akun Anda tidak diizinkan mengirim siaran push.',
    });
  }

  if (verifiedSenderRole === 'GURU') {
    const cleanTargetUserId = typeof targetUserId === 'string' ? targetUserId.trim() : '';
    const hasTargetRoles = Array.isArray(targetRoles) && targetRoles.length > 0;
    const isTargetSelfOnly =
      Boolean(cleanTargetUserId) &&
      cleanTargetUserId === verifiedSenderUserId &&
      !hasTargetRoles;
    const allowedActivityRoles = new Set(['ADMIN', 'KEPSEK', 'OPERATOR']);
    const isLegitActivityAlert =
      !cleanTargetUserId &&
      hasTargetRoles &&
      targetRoles.every((r) => allowedActivityRoles.has(String(r || '').toUpperCase().trim())) &&
      (eventType === 'ATTENDANCE' || eventType === 'LEAVE');

    if (!isTargetSelfOnly && !isLegitActivityAlert) {
      return res.status(403).json({
        ok: false,
        error: 'Forbidden: Guru hanya diizinkan memicu notifikasi pribadi atau siaran pengawas (Admin/Kepsek/Operator).',
      });
    }
  }

  if (!ensureVapidConfigured()) {
    return res.status(500).json({
      error: 'VAPID belum dikonfigurasi. Pastikan VAPID_PRIVATE_KEY dan VAPID_PUBLIC_KEY tersedia di server environment.',
    });
  }

  const proto = (req.headers['x-forwarded-proto'] as string) || 'https';
  const host = (req.headers['x-forwarded-host'] as string) || (req.headers.host as string) || '';
  const siteOrigin = host ? `${proto}://${host}` : '';

  const resolveAssetUrl = (path?: string, fallback = '/school-logo.png') => {
    const p = path || fallback;
    if (p.startsWith('http://') || p.startsWith('https://')) return p;
    return siteOrigin ? `${siteOrigin}${p.startsWith('/') ? '' : '/'}${p}` : p;
  };

  const resolvedIcon = resolveAssetUrl(icon, '/school-logo.png');
  const resolvedBadge = resolveAssetUrl(badge, '/favicon.png');

  // Server-Side Deduplication & Anti-Spam Rate Limiter (10 menit TTL)
  // Sertakan identitas pengirim/body agar aktivitas guru berbeda dalam 10 menit tidak saling menggugurkan.
  const dedupeKey = idempotencyKey
    ? `idemp_${verifiedSenderUserId || 'sys'}_${idempotencyKey}`
    : `${verifiedSenderUserId || 'sys'}_${tag || sanitizedTitle}_${sanitizedBody.slice(0, 64)}_${targetUserId || (targetRoles || []).join(',')}`;
  const nowMs = Date.now();
  const PUSH_DEDUPE_WINDOW_MS = 10 * 60 * 1000;
  const lastSent = (global as any).__recentPushCache?.get(dedupeKey);
  if (lastSent && nowMs - lastSent < PUSH_DEDUPE_WINDOW_MS) {
    return res.status(200).json({
      ok: true,
      sent: 0,
      skipped: true,
      message: 'Push notification disaring oleh rate-limiter server (duplikat dalam 10 menit).',
    });
  }
  if (!(global as any).__recentPushCache) {
    (global as any).__recentPushCache = new Map<string, number>();
  }
  (global as any).__recentPushCache.set(dedupeKey, nowMs);

  // Sanitasi URL tujuan internal agar aman dari XSS (javascript:/data:) dan open-redirect
  const effectiveUrl = action_url || url;
  if (isDangerousServerUrl(effectiveUrl)) {
    return res.status(400).json({
      ok: false,
      error: 'URL tujuan notifikasi mengandung skema berbahaya.',
    });
  }
  const sanitizedUrl = sanitizeServerActionUrl(effectiveUrl, '/', siteOrigin);

  try {
    let candidateUserIds: string[] = [];

    if (targetUserId) {
      candidateUserIds = [String(targetUserId).trim()];
    } else if (targetRoles && targetRoles.length > 0) {
      candidateUserIds = await resolveTargetUserIdsByScopes(targetRoles as string[]);
    }

    if (candidateUserIds.length === 0) {
      return res.status(200).json({
        ok: true,
        sent: 0,
        message: 'Tidak ada target user yang sesuai kriteria.',
      });
    }

    // Filter preferensi notifikasi & Quiet Hours target user
    let eligibleUserIds = candidateUserIds;
    try {
      const { data: prefsList } = await serverSupabase
        .from('notification_preferences')
        .select('user_id, push_enabled, attendance_enabled, leave_enabled, schedule_enabled, announcement_enabled, quiet_hours_start, quiet_hours_end')
        .in('user_id', candidateUserIds);

      if (prefsList && prefsList.length > 0) {
        const prefMap = new Map(prefsList.map((p: any) => [p.user_id, p]));
        eligibleUserIds = candidateUserIds.filter((uid) => {
          const pref: any = prefMap.get(uid);
          if (!pref) return true; // Default allow

          if (pref.push_enabled === false) return false;

          // Event type filtering
          if (eventType === 'ATTENDANCE' && pref.attendance_enabled === false) return false;
          if (eventType === 'LEAVE' && pref.leave_enabled === false) return false;
          if (eventType === 'SCHEDULE' && pref.schedule_enabled === false) return false;
          if (eventType === 'ANNOUNCEMENT' && pref.announcement_enabled === false) return false;

          // Quiet hours filtering (kecuali severity CRITICAL)
          if (severity !== 'CRITICAL' && isInQuietHours(pref.quiet_hours_start, pref.quiet_hours_end)) {
            return false;
          }

          return true;
        });
      }
    } catch (prefErr) {
      console.warn('Preferences check warning (table might be initializing):', prefErr);
    }

    if (eligibleUserIds.length === 0) {
      return res.status(200).json({
        ok: true,
        sent: 0,
        message: 'Semua target pengguna menonaktifkan notifikasi atau sedang dalam jam tenang (quiet hours).',
      });
    }

    // Ambil daftar Push Subscriptions dari tabel push_subscriptions
    const { data: rawSubscriptions, error: subErr } = await serverSupabase
      .from('push_subscriptions')
      .select('user_id, endpoint, p256dh, auth')
      .in('user_id', eligibleUserIds);

    // Deduplikasi endpoint agar perangkat sama tidak menerima ping ganda
    const seenEndpoints = new Set<string>();
    const subscriptions = (rawSubscriptions || []).filter((sub: any) => {
      const ep = String(sub?.endpoint || '').trim();
      if (!ep || seenEndpoints.has(ep)) return false;
      seenEndpoints.add(ep);
      return true;
    });

    if (subErr) {
      console.warn('Error fetching push subscriptions:', subErr.message);
      return res.status(200).json({
        ok: false,
        message: 'Tabel push_subscriptions belum dibuat atau gagal diakses.',
        error: subErr.message,
      });
    }

    if (!subscriptions || subscriptions.length === 0) {
      return res.status(200).json({
        ok: true,
        sent: 0,
        message: 'Tidak ada perangkat terdaftar untuk target pengguna yang eligible.',
      });
    }

    const payload = JSON.stringify({
      title: sanitizedTitle,
      body: sanitizedBody,
      url: sanitizedUrl,
      action_url: sanitizedUrl,
      tag,
      severity,
      eventType,
      icon: resolvedIcon,
      badge: resolvedBadge,
      actions,
    });

    let successCount = 0;
    let failCount = 0;
    const staleEndpoints: string[] = [];

    // Chunked concurrency (max 25 simultaneous FCM/APNs requests per wave) to prevent timeout & socket spikes
    const CHUNK_SIZE = 25;
    const pushOptions = {
      TTL: 86400,
      urgency: severity === 'CRITICAL' ? ('high' as const) : ('normal' as const),
    };

    for (let i = 0; i < subscriptions.length; i += CHUNK_SIZE) {
      const chunk = subscriptions.slice(i, i + CHUNK_SIZE);
      await Promise.allSettled(
        chunk.map(async (sub: any) => {
          const pushSubscription = {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          };

          try {
            await webpush.sendNotification(pushSubscription, payload, pushOptions);
            successCount++;
          } catch (err: any) {
            failCount++;
            // Jika endpoint sudah tidak valid (404 atau 410 Gone), tandai untuk dihapus
            if (err.statusCode === 404 || err.statusCode === 410) {
              staleEndpoints.push(sub.endpoint);
            }
          }
        })
      );
    }

    // Hapus endpoint kedaluwarsa secara otomatis
    if (staleEndpoints.length > 0) {
      await serverSupabase.from('push_subscriptions').delete().in('endpoint', staleEndpoints);
    }

    return res.status(200).json({
      ok: true,
      sent: successCount,
      failed: failCount,
      cleanedStale: staleEndpoints.length,
    });
  } catch (error: any) {
    console.error('send-push handler exception:', error);
    return res.status(500).json({
      error: 'Internal Server Error',
      details: error.message,
    });
  }
}
