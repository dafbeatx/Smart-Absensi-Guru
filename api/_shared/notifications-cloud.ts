// api/_shared/notifications-cloud.ts
// Authenticated Server-Side Proxy for Notifications, Read States, Broadcasts, and Preferences
// Protects tables locked down by strict Supabase RLS (Wave 2 / sql/80) without consuming an extra Vercel endpoint.

import crypto from 'node:crypto';
import { serverSupabase, authenticateUser } from './session-auth.js';
import {
  sanitizeServerText,
  sanitizeServerActionUrl,
  isDangerousServerUrl,
  matchesServerNotificationAudience,
  type ServerAudienceContext,
} from './notification-targeting.js';

const PREFS_BASE_COLUMNS =
  'user_id, push_enabled, attendance_enabled, leave_enabled, schedule_enabled, announcement_enabled, critical_enabled, voice_enabled, sound_enabled, attendance_sound_enabled, chime_enabled, auto_greeting_enabled, quiet_hours_start, quiet_hours_end, updated_at';
const PREFS_EXTENDED_COLUMNS = `${PREFS_BASE_COLUMNS}, voice_config`;

const ALLOWED_AUDIENCES = new Set([
  'ALL',
  'ADMIN',
  'KEPSEK',
  'GURU',
  'GURU_SMP',
  'GURU_SMA',
  'WALI_KELAS',
  'OPERATOR',
]);

const ALLOWED_SEVERITIES = new Set(['INFO', 'SUCCESS', 'WARNING', 'CRITICAL']);

function buildDefaultPreferences(userId: string) {
  return {
    user_id: userId,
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
    quiet_hours_start: null as string | null,
    quiet_hours_end: null as string | null,
    quiet_hours_enabled: false,
    attendance_alerts: true,
    leave_alerts: true,
    event_alerts: true,
    voice_config: null as Record<string, any> | null,
    updated_at: new Date().toISOString(),
  };
}

function formatNormalizedPreferences(userId: string, data: any) {
  const start = data?.quiet_hours_start ?? null;
  const end = data?.quiet_hours_end ?? null;
  return {
    user_id: data?.user_id || userId,
    push_enabled: data?.push_enabled ?? true,
    attendance_enabled: data?.attendance_enabled ?? true,
    leave_enabled: data?.leave_enabled ?? true,
    schedule_enabled: data?.schedule_enabled ?? true,
    announcement_enabled: data?.announcement_enabled ?? true,
    critical_enabled: data?.critical_enabled ?? true,
    voice_enabled: data?.voice_enabled ?? true,
    sound_enabled: data?.sound_enabled ?? true,
    attendance_sound_enabled: data?.attendance_sound_enabled ?? true,
    chime_enabled: data?.chime_enabled ?? true,
    auto_greeting_enabled: data?.auto_greeting_enabled ?? false,
    quiet_hours_start: start,
    quiet_hours_end: end,
    quiet_hours_enabled: Boolean(start && end),
    attendance_alerts: data?.attendance_enabled ?? true,
    leave_alerts: data?.leave_enabled ?? true,
    event_alerts: data?.schedule_enabled ?? true,
    voice_config: data?.voice_config ?? null,
    updated_at: data?.updated_at || new Date().toISOString(),
  };
}

const NOTIF_SELECT_COLS =
  'id, user_id, recipient_user_id, audience_role, title, message, type, severity, action_url, action_type, action_date, action_target_id, payload, dedupe_key, revision, is_read, expires_at, resolved_at, created_by, created_at';

const AUDIENCE_CACHE_TTL_MS = 5 * 60 * 1000;
const audienceCacheByClient = new WeakMap<
  object,
  Map<string, { data: ServerAudienceContext; expiresAt: number }>
>();
const missingHomeroomTableByClient = new WeakMap<object, boolean>();
const missingVoiceConfigColByClient = new WeakMap<object, boolean>();

function isMissingRelationErr(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

function isMissingVoiceConfigErr(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    (msg.includes('voice_config') && (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

async function loadServerAudienceContext(userId: string, role: string): Promise<ServerAudienceContext> {
  const cacheKey = `${userId}::${role}`;
  const clientObj = serverSupabase as unknown as object;
  let clientCache = audienceCacheByClient.get(clientObj);
  if (clientCache) {
    const cached = clientCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
  }

  const skipHomeroomTable = missingHomeroomTableByClient.get(clientObj) === true;

  const [userRes, homeroomRes, schedRes] = await Promise.all([
    serverSupabase
      .from('users')
      .select('id, role, position, teaching_assignment')
      .eq('id', userId)
      .maybeSingle(),
    skipHomeroomTable
      ? Promise.resolve({ data: [], error: null })
      : serverSupabase
          .from('homeroom_assignments')
          .select('class_name, is_active')
          .eq('teacher_id', userId)
          .eq('is_active', true),
    serverSupabase
      .from('teaching_schedules')
      .select('class_name')
      .eq('teacher_user_id', userId),
  ]);

  if (!skipHomeroomTable && isMissingRelationErr(homeroomRes?.error)) {
    missingHomeroomTableByClient.set(clientObj, true);
  }

  const homerooms = (homeroomRes.data || []).map((h: any) => h.class_name).filter(Boolean);
  const schedClasses = (schedRes.data || []).map((s: any) => s.class_name).filter(Boolean);

  const ctx: ServerAudienceContext = {
    userId,
    userRole: role || userRes.data?.role,
    teachingAssignment: userRes.data?.teaching_assignment ?? null,
    position: userRes.data?.position ?? null,
    isHomeroomTeacher: (homeroomRes.data || []).length > 0,
    homeroomClass: homerooms[0] || null,
    scheduleClassNames: [...homerooms, ...schedClasses],
  };

  if (!clientCache) {
    clientCache = new Map();
    audienceCacheByClient.set(clientObj, clientCache);
  }
  clientCache.set(cacheKey, { data: ctx, expiresAt: Date.now() + AUDIENCE_CACHE_TTL_MS });
  return ctx;
}

export function isNotificationsCloudRequest(req: any): boolean {
  const queryRes = typeof req?.query?.resource === 'string' ? req.query.resource.toLowerCase() : '';
  const bodyRes = typeof req?.body?.resource === 'string' ? req.body.resource.toLowerCase() : '';
  return queryRes === 'notifications' || bodyRes === 'notifications';
}

export async function handleNotificationsCloud(req: any, res: any) {
  const auth = await authenticateUser(req);
  if (!auth.ok) {
    return res.status(auth.status).json({
      success: false,
      errorCode: auth.errorCode,
      errorMessage: auth.errorMessage,
    });
  }

  const userId = auth.userId;
  const userRole = String(auth.role || auth.user?.role || '').toUpperCase().trim();
  const isPrivilegedSender = userRole === 'ADMIN' || userRole === 'OPERATOR' || userRole === 'KEPSEK';

  const action = String(
    req.query?.action ||
      req.body?.action ||
      (req.method === 'DELETE' ? 'delete_broadcast' : 'list')
  )
    .toLowerCase()
    .trim();

  try {
    // ── 1. LIST NOTIFICATIONS FOR AUTHENTICATED USER ────────────────────────────────
    if (req.method === 'GET' && action === 'list') {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const [audCtx, readsRes, notifRes] = await Promise.all([
        loadServerAudienceContext(userId, userRole),
        serverSupabase
          .from('notification_reads')
          .select('notification_id')
          .eq('user_id', userId)
          .limit(200),
        serverSupabase
          .from('notifications')
          .select(NOTIF_SELECT_COLS)
          .gte('created_at', thirtyDaysAgo)
          .order('created_at', { ascending: false })
          .limit(60),
      ]);

      if (notifRes.error) {
        return res.status(500).json({
          success: false,
          errorMessage: notifRes.error.message,
        });
      }

      const dbReadIds = new Set<string>(
        (readsRes.data || []).map((r: any) => r.notification_id).filter(Boolean)
      );
      const nowMs = Date.now();
      const filtered: any[] = [];

      for (const n of notifRes.data || []) {
        if (n.expires_at && new Date(n.expires_at).getTime() < nowMs) {
          continue;
        }
        if (!matchesServerNotificationAudience(audCtx, n)) {
          continue;
        }
        const isPersonal = Boolean(
          (n.recipient_user_id && n.recipient_user_id === userId) ||
            (n.user_id && n.user_id === userId)
        );
        filtered.push({
          ...n,
          title: sanitizeServerText(n.title),
          message: sanitizeServerText(n.message),
          action_url: sanitizeServerActionUrl(n.action_url, '/'),
          is_read: dbReadIds.has(n.id) || (isPersonal && Boolean(n.is_read)),
          sync_state: 'SYNCED',
        });
      }

      return res.status(200).json({
        success: true,
        notifications: filtered,
        readIds: Array.from(dbReadIds),
      });
    }

    // ── 2. GET READ IDS ──────────────────────────────────────────────────────────────
    if (req.method === 'GET' && action === 'reads') {
      const { data, error } = await serverSupabase
        .from('notification_reads')
        .select('notification_id')
        .eq('user_id', userId)
        .limit(250);

      if (error) {
        return res.status(500).json({ success: false, errorMessage: error.message });
      }
      return res.status(200).json({
        success: true,
        readIds: (data || []).map((r: any) => r.notification_id).filter(Boolean),
      });
    }

    // ── 3. MARK SINGLE OR BATCH NOTIFICATIONS READ ───────────────────────────────────
    if (req.method === 'POST' && (action === 'mark_read' || action === 'mark_batch_read')) {
      const rawIds: string[] =
        action === 'mark_read'
          ? [String(req.body?.notificationId || req.body?.notification_id || '').trim()]
          : Array.isArray(req.body?.notificationIds || req.body?.notification_ids)
          ? (req.body.notificationIds || req.body.notification_ids).map((v: any) => String(v || '').trim())
          : [];

      const uniqueIds = Array.from(new Set(rawIds.filter((id) => id.length > 0 && id.length <= 160))).slice(0, 200);
      if (uniqueIds.length === 0) {
        return res.status(400).json({
          success: false,
          synced: false,
          errorMessage: 'ID notifikasi wajib diisi.',
        });
      }

      const nowIso = new Date().toISOString();
      const rows = uniqueIds.map((notification_id) => ({
        notification_id,
        user_id: userId,
        read_at: nowIso,
      }));

      const { error } = await serverSupabase
        .from('notification_reads')
        .upsert(rows, { onConflict: 'notification_id,user_id' });

      if (error) {
        return res.status(500).json({
          success: false,
          synced: false,
          errorMessage: error.message,
        });
      }

      return res.status(200).json({
        success: true,
        synced: true,
        persisted: true,
        count: uniqueIds.length,
      });
    }

    // ── 4. LIST BROADCAST HISTORY (ADMIN/OPERATOR/KEPSEK ONLY) ──────────────────────
    if (req.method === 'GET' && action === 'list_broadcasts') {
      if (!isPrivilegedSender) {
        return res.status(403).json({
          success: false,
          errorCode: 'AUTH_FORBIDDEN',
          errorMessage: 'Hanya Admin, Operator, dan Kepala Sekolah yang dapat melihat riwayat siaran.',
        });
      }

      const rawLimit = Number(req.query?.limit || 20);
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 50) : 20;

      const { data, error } = await serverSupabase
        .from('notifications')
        .select(NOTIF_SELECT_COLS)
        .eq('type', 'ANNOUNCEMENT')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) {
        return res.status(500).json({ success: false, errorMessage: error.message });
      }

      const sanitized = (data || []).map((item: any) => ({
        ...item,
        title: sanitizeServerText(item.title),
        message: sanitizeServerText(item.message),
        action_url: sanitizeServerActionUrl(item.action_url, '/'),
      }));

      return res.status(200).json({ success: true, broadcasts: sanitized });
    }

    // ── 5. CREATE BROADCAST ANNOUNCEMENT (ADMIN/OPERATOR/KEPSEK + IDEMPOTENCY) ──────
    if (req.method === 'POST' && action === 'create_broadcast') {
      if (!isPrivilegedSender) {
        return res.status(403).json({
          success: false,
          errorCode: 'AUTH_FORBIDDEN',
          errorMessage: 'Akses ditolak: Hanya Admin, Operator, dan Kepala Sekolah yang berhak mengirim siaran.',
        });
      }

      const title = sanitizeServerText(req.body?.title, 80);
      const message = sanitizeServerText(req.body?.message, 350);
      if (title.length < 3 || title.length > 80) {
        return res.status(400).json({
          success: false,
          errorMessage: 'Judul pengumuman harus antara 3 hingga 80 karakter.',
        });
      }
      if (message.length < 5 || message.length > 350) {
        return res.status(400).json({
          success: false,
          errorMessage: 'Isi pesan pengumuman harus antara 5 hingga 350 karakter.',
        });
      }

      const rawActionUrl = typeof req.body?.action_url === 'string' ? req.body.action_url : '/';
      if (isDangerousServerUrl(rawActionUrl)) {
        return res.status(400).json({
          success: false,
          errorMessage: 'Tautan aksi mengandung skema URL berbahaya dan ditolak oleh server.',
        });
      }
      const actionUrl = sanitizeServerActionUrl(rawActionUrl, '/');

      const rawRecipientUserId =
        typeof req.body?.recipient_user_id === 'string' && req.body.recipient_user_id.trim()
          ? req.body.recipient_user_id.trim()
          : null;

      let audienceRole: string | null = null;
      if (!rawRecipientUserId) {
        const candidateAudience = String(req.body?.audience_role || 'GURU').toUpperCase().trim();
        audienceRole = ALLOWED_AUDIENCES.has(candidateAudience) ? candidateAudience : 'GURU';
      }

      const rawSeverity = String(req.body?.severity || 'INFO').toUpperCase().trim();
      const severity = ALLOWED_SEVERITIES.has(rawSeverity) ? rawSeverity : 'INFO';

      const clientReqId = sanitizeServerText(req.body?.client_request_id || req.body?.idempotency_key, 120);
      const fiveMinAgoIso = new Date(Date.now() - 5 * 60 * 1000).toISOString();

      // Server-side idempotency guard against accidental double-click / double submission
      if (clientReqId) {
        const { data: existingDup } = await serverSupabase
          .from('notifications')
          .select('id')
          .eq('dedupe_key', `bcast_${userId}_${clientReqId}`)
          .gte('created_at', fiveMinAgoIso)
          .maybeSingle();

        if (existingDup?.id) {
          return res.status(200).json({
            success: true,
            notificationId: existingDup.id,
            deduplicated: true,
          });
        }
      }

      let targetUserName: string | null = sanitizeServerText(req.body?.target_user_name, 120) || null;
      if (rawRecipientUserId) {
        const { data: targetUser } = await serverSupabase
          .from('users')
          .select('id, full_name, account_status')
          .eq('id', rawRecipientUserId)
          .maybeSingle();

        if (!targetUser) {
          return res.status(404).json({
            success: false,
            errorMessage: 'Penerima target tidak ditemukan di database.',
          });
        }
        targetUserName = targetUser.full_name || targetUserName;
      }

      const newId = crypto.randomUUID();
      const nowIso = new Date().toISOString();
      const insertPayload: Record<string, any> = {
        id: newId,
        user_id: rawRecipientUserId,
        recipient_user_id: rawRecipientUserId,
        audience_role: rawRecipientUserId ? null : audienceRole,
        type: 'ANNOUNCEMENT',
        severity,
        title,
        message,
        action_url: actionUrl,
        dedupe_key: clientReqId ? `bcast_${userId}_${clientReqId}` : null,
        created_by: userId, // Enforced from verified session
        created_at: nowIso,
        payload: {
          ...(targetUserName ? { target_user_name: targetUserName } : {}),
          ...(audienceRole ? { target_scope: audienceRole } : {}),
          sender_name: auth.user?.full_name || sanitizeServerText(req.body?.sender_name, 100),
          ...(clientReqId ? { idempotency_key: clientReqId } : {}),
        },
      };

      const { data: inserted, error: insertError } = await serverSupabase
        .from('notifications')
        .insert([insertPayload])
        .select('id')
        .single();

      if (insertError) {
        return res.status(500).json({
          success: false,
          errorMessage: insertError.message,
        });
      }

      return res.status(200).json({
        success: true,
        notificationId: inserted?.id || newId,
      });
    }

    // ── 6. DELETE BROADCAST ANNOUNCEMENT (ADMIN/OPERATOR/KEPSEK ONLY) ──────────────
    if (
      (req.method === 'DELETE' && action === 'delete_broadcast') ||
      (req.method === 'POST' && action === 'delete_broadcast')
    ) {
      if (!isPrivilegedSender) {
        return res.status(403).json({
          success: false,
          errorCode: 'AUTH_FORBIDDEN',
          errorMessage: 'Akses ditolak: Hanya Admin, Operator, dan Kepala Sekolah yang dapat menghapus pengumuman.',
        });
      }

      const targetId = String(req.query?.id || req.body?.id || '').trim();
      if (!targetId) {
        return res.status(400).json({
          success: false,
          errorMessage: 'ID pengumuman wajib diisi.',
        });
      }

      const { error: deleteErr } = await serverSupabase
        .from('notifications')
        .delete()
        .eq('id', targetId)
        .eq('type', 'ANNOUNCEMENT');

      if (deleteErr) {
        return res.status(500).json({
          success: false,
          errorMessage: deleteErr.message,
        });
      }

      await serverSupabase.from('notification_reads').delete().eq('notification_id', targetId);

      return res.status(200).json({
        success: true,
        deleted: true,
        id: targetId,
      });
    }

    // ── 7. GET NOTIFICATION & VOICE PREFERENCES ──────────────────────────────────────
    if (req.method === 'GET' && action === 'get_preferences') {
      const clientObj = serverSupabase as unknown as object;
      const skipVoiceConfig = missingVoiceConfigColByClient.get(clientObj) === true;

      let queryRes = await serverSupabase
        .from('notification_preferences')
        .select(skipVoiceConfig ? PREFS_BASE_COLUMNS : PREFS_EXTENDED_COLUMNS)
        .eq('user_id', userId)
        .maybeSingle();

      if (!skipVoiceConfig && isMissingVoiceConfigErr(queryRes.error)) {
        // Remember missing voice_config column per instance to prevent repeated HTTP 400 log spam
        missingVoiceConfigColByClient.set(clientObj, true);
        queryRes = await serverSupabase
          .from('notification_preferences')
          .select(PREFS_BASE_COLUMNS)
          .eq('user_id', userId)
          .maybeSingle();
      }

      if (queryRes.error) {
        return res.status(500).json({
          success: false,
          errorMessage: queryRes.error.message,
        });
      }

      if (!queryRes.data) {
        return res.status(200).json({
          success: true,
          preferences: buildDefaultPreferences(userId),
        });
      }

      return res.status(200).json({
        success: true,
        preferences: formatNormalizedPreferences(userId, queryRes.data),
      });
    }

    // ── 8. SAVE NOTIFICATION & VOICE PREFERENCES ─────────────────────────────────────
    if (req.method === 'POST' && action === 'save_preferences') {
      const rawPrefs = req.body?.preferences || req.body || {};
      const quietEnabled =
        typeof rawPrefs.quiet_hours_enabled === 'boolean'
          ? rawPrefs.quiet_hours_enabled
          : Boolean(rawPrefs.quiet_hours_start && rawPrefs.quiet_hours_end);

      const safeTimePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
      const qStart =
        quietEnabled && typeof rawPrefs.quiet_hours_start === 'string' && safeTimePattern.test(rawPrefs.quiet_hours_start)
          ? rawPrefs.quiet_hours_start
          : null;
      const qEnd =
        quietEnabled && typeof rawPrefs.quiet_hours_end === 'string' && safeTimePattern.test(rawPrefs.quiet_hours_end)
          ? rawPrefs.quiet_hours_end
          : null;

      const basePayload: Record<string, any> = {
        user_id: userId, // Locked strictly to verified session user
        push_enabled: typeof rawPrefs.push_enabled === 'boolean' ? rawPrefs.push_enabled : undefined,
        attendance_enabled:
          typeof rawPrefs.attendance_enabled === 'boolean'
            ? rawPrefs.attendance_enabled
            : typeof rawPrefs.attendance_alerts === 'boolean'
            ? rawPrefs.attendance_alerts
            : undefined,
        leave_enabled:
          typeof rawPrefs.leave_enabled === 'boolean'
            ? rawPrefs.leave_enabled
            : typeof rawPrefs.leave_alerts === 'boolean'
            ? rawPrefs.leave_alerts
            : undefined,
        schedule_enabled:
          typeof rawPrefs.schedule_enabled === 'boolean'
            ? rawPrefs.schedule_enabled
            : typeof rawPrefs.event_alerts === 'boolean'
            ? rawPrefs.event_alerts
            : undefined,
        announcement_enabled:
          typeof rawPrefs.announcement_enabled === 'boolean' ? rawPrefs.announcement_enabled : undefined,
        critical_enabled:
          typeof rawPrefs.critical_enabled === 'boolean' ? rawPrefs.critical_enabled : undefined,
        voice_enabled: typeof rawPrefs.voice_enabled === 'boolean' ? rawPrefs.voice_enabled : undefined,
        sound_enabled: typeof rawPrefs.sound_enabled === 'boolean' ? rawPrefs.sound_enabled : undefined,
        attendance_sound_enabled:
          typeof rawPrefs.attendance_sound_enabled === 'boolean' ? rawPrefs.attendance_sound_enabled : undefined,
        chime_enabled: typeof rawPrefs.chime_enabled === 'boolean' ? rawPrefs.chime_enabled : undefined,
        auto_greeting_enabled:
          typeof rawPrefs.auto_greeting_enabled === 'boolean' ? rawPrefs.auto_greeting_enabled : undefined,
        quiet_hours_start:
          'quiet_hours_start' in rawPrefs || 'quiet_hours_enabled' in rawPrefs ? qStart : undefined,
        quiet_hours_end:
          'quiet_hours_end' in rawPrefs || 'quiet_hours_enabled' in rawPrefs ? qEnd : undefined,
        updated_at: new Date().toISOString(),
      };

      // Clean undefined keys while merging over existing row
      const { data: existingRow } = await serverSupabase
        .from('notification_preferences')
        .select(PREFS_BASE_COLUMNS)
        .eq('user_id', userId)
        .maybeSingle();

      const mergedRow: Record<string, any> = {
        user_id: userId,
        push_enabled: existingRow?.push_enabled ?? true,
        attendance_enabled: existingRow?.attendance_enabled ?? true,
        leave_enabled: existingRow?.leave_enabled ?? true,
        schedule_enabled: existingRow?.schedule_enabled ?? true,
        announcement_enabled: existingRow?.announcement_enabled ?? true,
        critical_enabled: existingRow?.critical_enabled ?? true,
        voice_enabled: existingRow?.voice_enabled ?? true,
        sound_enabled: existingRow?.sound_enabled ?? true,
        attendance_sound_enabled: existingRow?.attendance_sound_enabled ?? true,
        chime_enabled: existingRow?.chime_enabled ?? true,
        auto_greeting_enabled: existingRow?.auto_greeting_enabled ?? false,
        quiet_hours_start: existingRow?.quiet_hours_start ?? null,
        quiet_hours_end: existingRow?.quiet_hours_end ?? null,
      };

      Object.entries(basePayload).forEach(([k, v]) => {
        if (v !== undefined) {
          mergedRow[k] = v;
        }
      });

      if (rawPrefs.voice_config && typeof rawPrefs.voice_config === 'object') {
        mergedRow.voice_config = rawPrefs.voice_config;
      }

      let upsertRes = await serverSupabase
        .from('notification_preferences')
        .upsert(mergedRow, { onConflict: 'user_id' })
        .select(PREFS_EXTENDED_COLUMNS)
        .single();

      if (upsertRes.error && upsertRes.error.code === '42703') {
        delete mergedRow.voice_config;
        upsertRes = await serverSupabase
          .from('notification_preferences')
          .upsert(mergedRow, { onConflict: 'user_id' })
          .select(PREFS_BASE_COLUMNS)
          .single();
      }

      if (upsertRes.error) {
        return res.status(500).json({
          success: false,
          errorMessage: upsertRes.error.message,
        });
      }

      return res.status(200).json({
        success: true,
        preferences: formatNormalizedPreferences(userId, upsertRes.data),
      });
    }

    if (action === 'publish_activity') {
      if (req.method !== 'POST') {
        return res.status(405).json({ success: false, errorMessage: 'Method Not Allowed' });
      }

      const rawBody = req.body && typeof req.body === 'object' ? req.body : {};
      const activityKind = String(rawBody.activity_kind || '').trim().toUpperCase();
      const allowedKinds = ['CHECK_IN', 'CHECK_OUT', 'LEAVE_SUBMITTED', 'CORRECTION_SUBMITTED'];
      if (!allowedKinds.includes(activityKind)) {
        return res.status(400).json({
          success: false,
          errorMessage: 'Jenis aktivitas notifikasi tidak valid.',
        });
      }

      const { data: actorUser } = await serverSupabase
        .from('users')
        .select('id, full_name, role, account_status')
        .eq('id', userId)
        .maybeSingle();

      if (!actorUser || (actorUser.account_status && actorUser.account_status !== 'ACTIVE')) {
        return res.status(403).json({
          success: false,
          errorMessage: 'Akun tidak aktif untuk menyiarkan aktivitas.',
        });
      }

      const sanitizePlainText = (val: unknown, maxLen: number): string =>
        typeof val === 'string'
          ? val
              .split('')
              .map((ch) => {
                const code = ch.charCodeAt(0);
                return code <= 31 || code === 127 || ch === '<' || ch === '>' ? ' ' : ch;
              })
              .join('')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, maxLen)
          : '';

      const actorName = sanitizePlainText(actorUser.full_name || 'Guru', 60) || 'Guru';
      const actorRole = String(actorUser.role || 'GURU').toUpperCase();
      const roleLabel =
        actorRole === 'KEPSEK'
          ? 'Kepala Sekolah'
          : actorRole === 'ADMIN'
          ? 'Administrator'
          : actorRole === 'OPERATOR'
          ? 'Operator Sekolah'
          : 'Guru';

      const cleanTime = sanitizePlainText(rawBody.time_str, 30);
      const cleanStatus = sanitizePlainText(rawBody.status_label, 40);
      const cleanLeaveType = sanitizePlainText(rawBody.leave_type, 30).toUpperCase();
      const cleanStartDate = sanitizePlainText(rawBody.start_date, 20);
      const cleanEndDate = sanitizePlainText(rawBody.end_date, 20);
      const cleanReason = sanitizePlainText(rawBody.reason, 200);
      const cleanDutyNotes = sanitizePlainText(rawBody.duty_teacher_notes, 180);
      const cleanReqId = sanitizePlainText(rawBody.client_request_id, 90);

      let title = '';
      let message = '';
      let notifType: 'SUCCESS' | 'INFO' | 'WARNING' = 'INFO';
      let severity: 'INFO' | 'SUCCESS' | 'WARNING' = 'INFO';
      let audienceRole: 'ALL' | 'ADMIN' = 'ALL';

      if (activityKind === 'CHECK_IN') {
        title = sanitizePlainText(`Presensi Masuk: ${actorName}`, 80);
        message = sanitizePlainText(
          `${actorName} (${roleLabel}) telah absen masuk${cleanTime ? ` pukul ${cleanTime}` : ''}${cleanStatus ? ` • Status: ${cleanStatus}` : ''}.`,
          350
        );
        notifType = 'SUCCESS';
        severity = 'SUCCESS';
        audienceRole = 'ALL';
      } else if (activityKind === 'CHECK_OUT') {
        title = sanitizePlainText(`Presensi Pulang: ${actorName}`, 80);
        message = sanitizePlainText(
          `${actorName} (${roleLabel}) telah absen pulang${cleanTime ? ` pukul ${cleanTime}` : ''}.`,
          350
        );
        notifType = 'INFO';
        severity = 'INFO';
        audienceRole = 'ALL';
      } else if (activityKind === 'CORRECTION_SUBMITTED') {
        title = sanitizePlainText(`Koreksi Presensi: ${actorName}`, 80);
        message = sanitizePlainText(
          `${actorName} mengajukan koreksi presensi${cleanStartDate ? ` tanggal ${cleanStartDate}` : ''}${cleanReason ? `: ${cleanReason}` : '.'}`,
          350
        );
        notifType = 'WARNING';
        severity = 'WARNING';
        audienceRole = 'ALL';
      } else {
        const leaveLabel =
          cleanLeaveType === 'SAKIT'
            ? 'Sakit'
            : cleanLeaveType === 'DINAS_LUAR'
            ? 'Dinas Luar'
            : cleanLeaveType === 'CUTI'
            ? 'Cuti'
            : 'Izin';
        const dateRange =
          cleanStartDate && cleanEndDate && cleanStartDate !== cleanEndDate
            ? `${cleanStartDate} s.d. ${cleanEndDate}`
            : cleanStartDate || 'Hari ini';
        title = sanitizePlainText(`${leaveLabel} Guru: ${actorName}`, 80);
        const baseMsg = `${actorName} (${roleLabel}) mengajukan ${leaveLabel} (${dateRange})${cleanReason ? ` — "${cleanReason}"` : '.'}`;
        const fullMsg =
          cleanLeaveType !== 'CUTI' && cleanDutyNotes
            ? `${baseMsg} Tugas piket: "${cleanDutyNotes}".`
            : baseMsg;
        message = sanitizePlainText(fullMsg, 350);
        notifType = 'WARNING';
        severity = 'WARNING';
        audienceRole = 'ALL';
      }

      if (cleanReqId) {
        const { data: existingDup } = await serverSupabase
          .from('notifications')
          .select('id')
          .eq('dedupe_key', cleanReqId)
          .maybeSingle();

        if (existingDup?.id) {
          return res.status(200).json({
            success: true,
            notificationId: existingDup.id,
            deduplicated: true,
          });
        }
      }

      const newId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      const rowPayload: Record<string, any> = {
        id: newId,
        user_id: null,
        recipient_user_id: null,
        audience_role: audienceRole,
        type: notifType,
        severity,
        title,
        message,
        action_url: '/?tab=NOTIFIKASI',
        dedupe_key: cleanReqId || null,
        created_by: userId,
        created_at: new Date().toISOString(),
        payload: {
          activity_kind: activityKind,
          actor_user_id: userId,
          actor_name: actorName,
          actor_role: actorRole,
          sender_name: actorName,
          target_scope: audienceRole,
          time_str: cleanTime || null,
          leave_type: cleanLeaveType || null,
          start_date: cleanStartDate || null,
          end_date: cleanEndDate || null,
        },
      };

      const { data: insertedRow, error: insError } = await serverSupabase
        .from('notifications')
        .insert([rowPayload])
        .select('id')
        .single();

      if (insError) {
        return res.status(500).json({
          success: false,
          errorMessage: insError.message,
        });
      }

      return res.status(200).json({
        success: true,
        notificationId: insertedRow?.id || newId,
      });
    }

    return res.status(400).json({
      success: false,
      errorMessage: `Aksi notifications "${action}" tidak dikenali.`,
    });
  } catch (err: any) {
    console.error('[notifications-cloud] Handler error:', err);
    return res.status(500).json({
      success: false,
      errorMessage: err?.message || 'Terjadi kesalahan server pada layanan notifikasi.',
    });
  }
}
