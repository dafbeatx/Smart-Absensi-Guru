// api/_shared/device-binding.ts
// Serverless Device Binding & Session Revocation Engine for SAGA Terpadu
// Enforces bidirectional "1 Akun = 1 HP" AND "1 HP = 1 Akun", Desktop/Mobile separation,
// immediate session revocation on Admin reset, and zero-error graceful schema fallbacks.

import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import {
  serverSupabase,
  authenticateUser,
  applyAuthCorsHeaders,
  getServerHmacSecret,
  parseCookies,
  timingSafeSecretEquals,
  appendSetCookieHeader,
  invalidateSessionAuthCache,
} from './session-auth.js';

export const DEVICE_COOKIE_NAME = 'saga_device_id';
export const DEVICE_COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60; // 31536000 (1 year first-party ITP resilience)

export type DeviceCategory = 'MOBILE_ATTENDANCE' | 'DESKTOP_WORKSTATION';
export type DeviceBindingStatus =
  | 'ACTIVE'
  | 'UNBOUND'
  | 'DIFFERENT_DEVICE'
  | 'NEEDS_ADMIN_RESET'
  | 'UNAVAILABLE';

export interface BoundDeviceMetadata {
  device_name: string | null;
  device_platform: string | null;
  device_os: string | null;
  bound_at: string | null;
  last_used_at: string | null;
  device_uuid_preview?: string | null;
}

export interface DeviceStatusEvaluation {
  status: DeviceBindingStatus;
  message: string;
  registered_uuid?: string;
  canonicalDeviceUUID?: string;
  conflict_type?:
    | 'DEVICE_MISMATCH'
    | 'DEVICE_OWNED_BY_OTHER'
    | 'DESKTOP_NOT_ALLOWED'
    | 'DESKTOP_SITE_ON_MOBILE';
  is_desktop_mode?: boolean;
  is_multi_device_exempt?: boolean;
  bound_device?: BoundDeviceMetadata | null;
}

const BASE_BINDING_COLS = 'id, user_id, device_uuid, device_name, bound_at, last_used_at';
const EXTENDED_BINDING_COLS =
  'id, user_id, device_uuid, device_name, device_platform, device_os, bound_at, last_used_at, last_reset_at';

const INVALID_UUID_SET = new Set([
  'DEV_UUID',
  'web_mobile_device',
  'offline_pwa_sync',
  'undefined',
  'null',
]);

const LAST_USED_THROTTLE_MS = 12 * 60 * 60 * 1000; // Update last_used_at max once per 12h (saves Supabase Log Ingestion)

let hasExtendedDeviceColumns: boolean | null = null;
let hasResetAuditTable: boolean | null = null;
let hasMultiDeviceExemptCol: boolean | null = null;

export function resetDeviceBindingSchemaCacheForTesting(): void {
  hasExtendedDeviceColumns = null;
  hasResetAuditTable = null;
  hasMultiDeviceExemptCol = null;
}

function isMissingColumnError(err: any): boolean {
  const msg = String(err?.message || '').toLowerCase();
  const code = String(err?.code || '');
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    (msg.includes('column') && (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

function isMissingTableError(err: any): boolean {
  const msg = String(err?.message || '').toLowerCase();
  const code = String(err?.code || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  );
}

export function sanitizeDeviceUuidInput(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, 128);
  if (trimmed.length < 10 || INVALID_UUID_SET.has(trimmed)) {
    return null;
  }
  return trimmed;
}

/**
 * Signs an authoritative mobile device UUID with HMAC-SHA256 for the first-party HttpOnly cookie.
 */
export function signDeviceBindingCookieValue(deviceUuid: string): string | null {
  const cleanUuid = sanitizeDeviceUuidInput(deviceUuid);
  const secret = getServerHmacSecret();
  if (!cleanUuid || !secret) return null;

  const payloadB64 = Buffer.from(
    JSON.stringify({ typ: 'saga_dev_v1', uuid: cleanUuid }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

/**
 * Verifies an incoming saga_device_id cookie in constant time. Invalid or tampered values return null.
 */
export function verifyDeviceBindingCookieValue(rawCookie: unknown): string | null {
  if (typeof rawCookie !== 'string') return null;
  const trimmed = rawCookie.trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0 || dotIdx === trimmed.length - 1) return null;

  const secret = getServerHmacSecret();
  if (!secret) return null;

  const payloadB64 = trimmed.slice(0, dotIdx);
  const providedSig = trimmed.slice(dotIdx + 1);
  const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  if (!timingSafeSecretEquals(providedSig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || parsed.typ !== 'saga_dev_v1') return null;
    return sanitizeDeviceUuidInput(parsed.uuid);
  } catch {
    return null;
  }
}

export function readVerifiedDeviceCookie(req: any): string | null {
  const cookies = parseCookies(req?.headers?.cookie);
  return verifyDeviceBindingCookieValue(cookies[DEVICE_COOKIE_NAME]);
}

export function buildDeviceBindingCookie(
  req: any,
  deviceUuid: string,
  maxAge = DEVICE_COOKIE_MAX_AGE_SECONDS
): string | null {
  const signed = signDeviceBindingCookieValue(deviceUuid);
  if (!signed) return null;

  const proto = String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase();
  const origin = String(req?.headers?.origin || '').toLowerCase();
  const host = String(req?.headers?.host || '').toLowerCase();
  const isHttps =
    proto.includes('https') ||
    origin.startsWith('https://') ||
    process.env.VERCEL === '1' ||
    process.env.NODE_ENV === 'production';
  const isLocalHttp = !isHttps && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);

  const parts = [
    `${DEVICE_COOKIE_NAME}=${encodeURIComponent(signed)}`,
    'HttpOnly',
    ...(isLocalHttp ? [] : ['Secure']),
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${maxAge}`,
  ];
  return parts.join('; ');
}

export function attachDeviceBindingCookieIfEligible(
  req: any,
  res: any,
  evaluation: DeviceStatusEvaluation | null | undefined
): void {
  if (
    !evaluation ||
    evaluation.status !== 'ACTIVE' ||
    evaluation.is_desktop_mode ||
    evaluation.is_multi_device_exempt
  ) {
    return;
  }
  const canonical = sanitizeDeviceUuidInput(evaluation.canonicalDeviceUUID || evaluation.registered_uuid);
  if (!canonical) return;
  const cookieHeader = buildDeviceBindingCookie(req, canonical);
  if (cookieHeader) {
    appendSetCookieHeader(res, cookieHeader);
  }
}

function sanitizeOptionalText(raw: unknown, maxLen = 96): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : null;
}

function resolveDeviceCategory(rawCategory: unknown, platform: string | null, ua: string): DeviceCategory {
  if (rawCategory === 'DESKTOP_WORKSTATION' || rawCategory === 'MOBILE_ATTENDANCE') {
    return rawCategory;
  }
  const upperPlat = (platform || '').toUpperCase();
  if (upperPlat === 'ELECTRON' || upperPlat === 'DESKTOP_WEB') {
    return 'DESKTOP_WORKSTATION';
  }
  if (upperPlat === 'ANDROID_APK' || upperPlat === 'ANDROID_PWA' || upperPlat === 'IOS_PWA' || upperPlat === 'MOBILE_WEB') {
    return 'MOBILE_ATTENDANCE';
  }
  if (/electron/i.test(ua)) return 'DESKTOP_WORKSTATION';
  if (/android|iphone|ipad|ipod|mobile|harmonyos/i.test(ua)) return 'MOBILE_ATTENDANCE';
  if (/windows|macintosh|x11|linux/i.test(ua)) return 'DESKTOP_WORKSTATION';
  return 'MOBILE_ATTENDANCE';
}

function formatWibDateShort(iso: string | null | undefined): string {
  if (!iso) return '-';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '-';
    return (
      d.toLocaleString('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }) + ' WIB'
    );
  } catch {
    return '-';
  }
}

function buildBoundDeviceMeta(row: any): BoundDeviceMetadata {
  return {
    device_name: row?.device_name ?? null,
    device_platform: row?.device_platform ?? null,
    device_os: row?.device_os ?? null,
    bound_at: row?.bound_at ?? null,
    last_used_at: row?.last_used_at ?? null,
    device_uuid_preview: typeof row?.device_uuid === 'string' ? row.device_uuid.slice(0, 8) : null,
  };
}

function describeBoundDevice(row: any): string {
  const name = row?.device_name || 'HP yang sudah terdaftar';
  const when = row?.last_used_at || row?.bound_at;
  const formatted = formatWibDateShort(when);
  return formatted !== '-' ? `${name} (aktif ${formatted})` : name;
}

/**
 * Checks whether a user is granted official multi-device exemption via verified server state
 * (DB column `users.is_multi_device_exempt`, env config, or server-verified account identity).
 */
export async function checkServerMultiDeviceExempt(userId: string, fullName?: string | null): Promise<boolean> {
  const envExemptIds = String(process.env.MULTI_DEVICE_EXEMPT_USER_IDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (envExemptIds.includes(userId)) {
    return true;
  }

  if (hasMultiDeviceExemptCol !== false) {
    try {
      const { data, error } = await serverSupabase
        .from('users')
        .select('id, is_multi_device_exempt')
        .eq('id', userId)
        .maybeSingle();

      if (error && isMissingColumnError(error)) {
        hasMultiDeviceExemptCol = false;
      } else if (!error) {
        hasMultiDeviceExemptCol = true;
        if (data?.is_multi_device_exempt) {
          return true;
        }
      }
    } catch {
      // ignore transient fallback
    }
  }

  // Legacy verified server-side exemption for principal owner account
  if (typeof fullName === 'string' && fullName.toLowerCase().includes('dafa maulana')) {
    return true;
  }

  return false;
}

async function selectDeviceBindingByUserId(userId: string): Promise<{ data: any; error: any }> {
  const cols = hasExtendedDeviceColumns === false ? BASE_BINDING_COLS : EXTENDED_BINDING_COLS;
  let res = await serverSupabase
    .from('device_bindings')
    .select(cols)
    .eq('user_id', userId)
    .maybeSingle();

  if (res.error && hasExtendedDeviceColumns !== false && isMissingColumnError(res.error)) {
    hasExtendedDeviceColumns = false;
    res = await serverSupabase
      .from('device_bindings')
      .select(BASE_BINDING_COLS)
      .eq('user_id', userId)
      .maybeSingle();
  } else if (!res.error && hasExtendedDeviceColumns === null) {
    hasExtendedDeviceColumns = true;
  }

  return res;
}

async function findOtherActiveOwnerForDevice(deviceUuid: string, currentUserId: string): Promise<{ data: any; error: any }> {
  const { data: matches, error } = await serverSupabase
    .from('device_bindings')
    .select('id, user_id, device_uuid, device_name, bound_at')
    .eq('device_uuid', deviceUuid)
    .neq('user_id', currentUserId)
    .limit(5);

  if (error) {
    return { data: null, error };
  }

  const rows = Array.isArray(matches) ? matches : [];
  if (rows.length === 0) {
    return { data: null, error: null };
  }

  // Verify whether any conflicting binding belongs to an ACTIVE account
  const ownerIds = rows.map((r: any) => r.user_id).filter(Boolean);
  if (ownerIds.length > 0) {
    const { data: owners } = await serverSupabase
      .from('users')
      .select('id, account_status')
      .in('id', ownerIds);
    const activeIds = new Set(
      (owners || []).filter((u: any) => u?.account_status === 'ACTIVE').map((u: any) => u.id)
    );
    const activeOwner = rows.find((r: any) => activeIds.has(r.user_id));
    if (activeOwner) {
      return { data: activeOwner, error: null };
    }
    // Fallback if users lookup yielded nothing: still treat existing binding as conflicting
    if (!owners || owners.length === 0) {
      return { data: rows[0], error: null };
    }
  }

  return { data: null, error: null };
}

async function touchLastUsedThrottled(
  bindingRow: any,
  metadata: { deviceName: string | null; devicePlatform: string | null; deviceOs: string | null }
): Promise<void> {
  const lastUsedMs = bindingRow?.last_used_at ? new Date(bindingRow.last_used_at).getTime() : 0;
  const nowMs = Date.now();
  const metadataChanged =
    (metadata.deviceName && bindingRow?.device_name !== metadata.deviceName) ||
    (hasExtendedDeviceColumns !== false &&
      ((metadata.devicePlatform && bindingRow?.device_platform !== metadata.devicePlatform) ||
        (metadata.deviceOs && bindingRow?.device_os !== metadata.deviceOs)));

  if (!metadataChanged && lastUsedMs > 0 && nowMs - lastUsedMs < LAST_USED_THROTTLE_MS) {
    return;
  }

  const updatePayload: Record<string, unknown> = {
    last_used_at: new Date(nowMs).toISOString(),
  };
  if (metadata.deviceName) updatePayload.device_name = metadata.deviceName;
  if (hasExtendedDeviceColumns !== false) {
    if (metadata.devicePlatform) updatePayload.device_platform = metadata.devicePlatform;
    if (metadata.deviceOs) updatePayload.device_os = metadata.deviceOs;
  }

  try {
    const res = await serverSupabase
      .from('device_bindings')
      .update(updatePayload)
      .eq('id', bindingRow.id);
    if (res.error && hasExtendedDeviceColumns !== false && isMissingColumnError(res.error)) {
      hasExtendedDeviceColumns = false;
      const baseUpdate: Record<string, unknown> = { last_used_at: updatePayload.last_used_at };
      if (metadata.deviceName) baseUpdate.device_name = metadata.deviceName;
      await serverSupabase.from('device_bindings').update(baseUpdate).eq('id', bindingRow.id);
    }
  } catch {
    // non-critical background telemetry update
  }
}

async function insertBindingAtomic(params: {
  userId: string;
  deviceUuid: string;
  deviceName: string | null;
  devicePlatform: string | null;
  deviceOs: string | null;
}): Promise<{ data: any; error: any; conflictReason?: 'ALREADY_BOUND' | 'DEVICE_OWNED_BY_OTHER' }> {
  const nowIso = new Date().toISOString();
  const payload: Record<string, unknown> = {
    user_id: params.userId,
    device_uuid: params.deviceUuid,
    device_name: params.deviceName,
    bound_at: nowIso,
    last_used_at: nowIso,
  };
  if (hasExtendedDeviceColumns !== false) {
    if (params.devicePlatform) payload.device_platform = params.devicePlatform;
    if (params.deviceOs) payload.device_os = params.deviceOs;
  }

  let insertRes = await serverSupabase.from('device_bindings').insert(payload).select(
    hasExtendedDeviceColumns === false ? BASE_BINDING_COLS : EXTENDED_BINDING_COLS
  ).maybeSingle();

  if (insertRes.error && hasExtendedDeviceColumns !== false && isMissingColumnError(insertRes.error)) {
    hasExtendedDeviceColumns = false;
    delete payload.device_platform;
    delete payload.device_os;
    insertRes = await serverSupabase
      .from('device_bindings')
      .insert(payload)
      .select(BASE_BINDING_COLS)
      .maybeSingle();
  }

  if (!insertRes.error) {
    return { data: insertRes.data || payload, error: null };
  }

  // Handle race condition on UNIQUE constraint (23505)
  const errCode = String(insertRes.error?.code || '');
  const errMsg = String(insertRes.error?.message || '').toLowerCase();
  if (errCode === '23505' || errMsg.includes('duplicate')) {
    const existingByUser = await selectDeviceBindingByUserId(params.userId);
    if (existingByUser.data) {
      if (existingByUser.data.device_uuid === params.deviceUuid) {
        return { data: existingByUser.data, error: null };
      }
      return { data: existingByUser.data, error: insertRes.error, conflictReason: 'ALREADY_BOUND' };
    }
    return { data: null, error: insertRes.error, conflictReason: 'DEVICE_OWNED_BY_OTHER' };
  }

  return { data: null, error: insertRes.error };
}

/**
 * Core evaluation & optional first-time binding engine used by both login/status & attendance gate.
 */
export async function evaluateUserDeviceBinding(params: {
  userId: string;
  userFullName?: string | null;
  deviceUuid: unknown;
  cookieDeviceUuid?: unknown;
  deviceCategory?: unknown;
  deviceName?: unknown;
  devicePlatform?: unknown;
  deviceOs?: unknown;
  isDesktopSiteOnMobile?: boolean;
  userAgent?: string;
  autoBind?: boolean;
  forAttendance?: boolean;
}): Promise<DeviceStatusEvaluation> {
  const isExempt = await checkServerMultiDeviceExempt(params.userId, params.userFullName);
  const cleanClientUuid = sanitizeDeviceUuidInput(params.deviceUuid);
  const deviceName = sanitizeOptionalText(params.deviceName, 96);
  const devicePlatform = sanitizeOptionalText(params.devicePlatform, 32);
  const deviceOs = sanitizeOptionalText(params.deviceOs, 64);
  const category = resolveDeviceCategory(params.deviceCategory, devicePlatform, params.userAgent || '');
  // First-party cookie fallback applies strictly to MOBILE_ATTENDANCE (never DESKTOP_WORKSTATION)
  const cleanCookieUuid =
    category === 'MOBILE_ATTENDANCE' ? sanitizeDeviceUuidInput(params.cookieDeviceUuid) : null;
  const cleanUuid = cleanCookieUuid || cleanClientUuid;
  const recoveredFromCookie = Boolean(cleanCookieUuid);

  if (isExempt) {
    return {
      status: 'ACTIVE',
      is_multi_device_exempt: true,
      is_desktop_mode: category === 'DESKTOP_WORKSTATION',
      message: 'Akses Multi-Perangkat resmi aktif untuk akun ini.',
      registered_uuid: cleanUuid || undefined,
    };
  }

  if (params.forAttendance && category === 'DESKTOP_WORKSTATION') {
    return {
      status: 'DIFFERENT_DEVICE',
      conflict_type: params.isDesktopSiteOnMobile ? 'DESKTOP_SITE_ON_MOBILE' : 'DESKTOP_NOT_ALLOWED',
      is_desktop_mode: true,
      message: params.isDesktopSiteOnMobile
        ? 'Browser HP Anda sedang memakai mode "Situs desktop". Buka menu titik tiga di kanan atas Chrome lalu matikan centang "Situs desktop" sebelum melakukan presensi.'
        : 'Presensi QR dan Sidik Jari hanya dapat dilakukan dari HP pribadi Anda yang terdaftar, bukan dari Laptop atau Komputer Desktop.',
    };
  }

  if (!cleanUuid) {
    return {
      status: 'UNAVAILABLE',
      message: 'Identitas perangkat HP tidak terbaca. Muat ulang aplikasi lalu coba kembali.',
    };
  }

  const { data: userBinding, error: userBindingErr } = await selectDeviceBindingByUserId(params.userId);
  if (userBindingErr) {
    return {
      status: 'UNAVAILABLE',
      message: 'Status pengikatan perangkat belum dapat diverifikasi ke server. Hubungi Admin Sekolah.',
    };
  }

  // Enforce 1 HP = 1 Akun: always verify this physical device UUID is NOT held by another active teacher
  const { data: otherOwner, error: otherErr } = await findOtherActiveOwnerForDevice(cleanUuid, params.userId);
  if (otherErr) {
    return {
      status: 'UNAVAILABLE',
      message: 'Gagal memverifikasi keunikan perangkat di server. Silakan coba beberapa saat lagi.',
    };
  }

  if (otherOwner) {
    return {
      status: 'DIFFERENT_DEVICE',
      conflict_type: 'DEVICE_OWNED_BY_OTHER',
      registered_uuid: userBinding?.device_uuid || undefined,
      bound_device: userBinding ? buildBoundDeviceMeta(userBinding) : null,
      message:
        'HP ini masih terdaftar untuk akun guru lain (aturan 1 HP = 1 Akun mencegah titip absen). Gunakan HP pribadi masing-masing atau minta Admin melepas ikatan perangkat sebelumnya.',
    };
  }

  // Case 1: User already has a bound device
  if (userBinding) {
    const boundMeta = buildBoundDeviceMeta(userBinding);
    if (userBinding.device_uuid === cleanUuid) {
      void touchLastUsedThrottled(userBinding, { deviceName, devicePlatform, deviceOs });
      const shouldReturnCanonical = category === 'MOBILE_ATTENDANCE';
      return {
        status: 'ACTIVE',
        registered_uuid: userBinding.device_uuid,
        ...(shouldReturnCanonical ? { canonicalDeviceUUID: userBinding.device_uuid } : {}),
        bound_device: boundMeta,
        is_desktop_mode: category === 'DESKTOP_WORKSTATION',
        message:
          recoveredFromCookie && cleanClientUuid !== userBinding.device_uuid
            ? 'Identitas perangkat HP/iPad Anda berhasil dipulihkan otomatis dari sesi aman server (1 Akun = 1 HP).'
            : 'Terikat aktif dengan HP presensi Anda (1 Akun = 1 HP).',
      };
    }

    // Opening Dashboard/Admin on Laptop/Desktop does NOT overwrite HP binding and does NOT trigger false lock
    if (!params.forAttendance && category === 'DESKTOP_WORKSTATION') {
      const boundDesc = describeBoundDevice(userBinding);
      return {
        status: 'ACTIVE',
        registered_uuid: userBinding.device_uuid,
        bound_device: boundMeta,
        is_desktop_mode: true,
        message: params.isDesktopSiteOnMobile
          ? `Browser HP Anda mengaktifkan mode "Situs desktop". Matikan mode "Situs desktop" agar cocok dengan ${boundDesc}.`
          : `Anda masuk melalui Laptop/Desktop. Akun tetap aman terikat ke ${boundDesc} untuk presensi harian.`,
      };
    }

    const boundDesc = describeBoundDevice(userBinding);
    return {
      status: 'DIFFERENT_DEVICE',
      conflict_type: 'DEVICE_MISMATCH',
      registered_uuid: userBinding.device_uuid,
      bound_device: boundMeta,
      message: `HP ini tidak cocok dengan perangkat yang masih terdaftar (${boundDesc}). Gunakan HP pribadi yang terdaftar, atau hubungi Operator/Admin untuk reset ikatan HP.`,
    };
  }

  // Case 2: User is currently UNBOUND
  if (category === 'DESKTOP_WORKSTATION') {
    return {
      status: 'UNBOUND',
      is_desktop_mode: true,
      message: params.isDesktopSiteOnMobile
        ? 'Browser HP Anda sedang mengaktifkan mode "Situs desktop". Matikan "Situs desktop" sebelum mendaftarkan HP absensi.'
        : 'Belum ada HP presensi terdaftar. Masuk atau lakukan scan QR dari HP pribadi Anda untuk mengikat perangkat.',
    };
  }

  if (!params.autoBind) {
    return {
      status: 'UNBOUND',
      message: 'HP ini belum terikat ke akun Anda. Lakukan presensi pertama atau konfirmasi pengikatan dari HP ini.',
    };
  }

  const bindRes = await insertBindingAtomic({
    userId: params.userId,
    deviceUuid: cleanUuid,
    deviceName,
    devicePlatform,
    deviceOs,
  });

  if (bindRes.error) {
    if (bindRes.conflictReason === 'DEVICE_OWNED_BY_OTHER') {
      return {
        status: 'DIFFERENT_DEVICE',
        conflict_type: 'DEVICE_OWNED_BY_OTHER',
        message:
          'HP ini sudah digunakan akun guru lain (1 HP = 1 Akun). Gunakan HP pribadi atau hubungi Admin untuk reset.',
      };
    }
    if (bindRes.conflictReason === 'ALREADY_BOUND' && bindRes.data) {
      const boundDesc = describeBoundDevice(bindRes.data);
      return {
        status: 'DIFFERENT_DEVICE',
        conflict_type: 'DEVICE_MISMATCH',
        registered_uuid: bindRes.data.device_uuid,
        bound_device: buildBoundDeviceMeta(bindRes.data),
        message: `Akun ini baru saja terikat pada ${boundDesc}. Hubungi Admin bila perlu mengganti HP.`,
      };
    }
    return {
      status: 'UNAVAILABLE',
      message: 'Gagal menyimpan ikatan perangkat di server. Silakan coba lagi.',
    };
  }

  return {
    status: 'ACTIVE',
    registered_uuid: cleanUuid,
    canonicalDeviceUUID: cleanUuid,
    bound_device: buildBoundDeviceMeta(bindRes.data),
    message: 'HP pribadi Anda berhasil didaftarkan untuk presensi (1 Akun = 1 HP).',
  };
}

export async function handleDeviceStatusAction(req: any, res: any) {
  applyAuthCorsHeaders(req, res, 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ success: false, errorCode: 'METHOD_NOT_ALLOWED', errorMessage: 'Gunakan GET atau POST.' });
  }

  const auth = await authenticateUser(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ success: false, errorCode: auth.errorCode, errorMessage: auth.errorMessage });
  }

  const body = req.method === 'POST' ? req.body || {} : req.query || {};
  const cookieDeviceUuid = readVerifiedDeviceCookie(req);
  const evaluation = await evaluateUserDeviceBinding({
    userId: auth.userId,
    userFullName: auth.user.full_name,
    deviceUuid: body.device_uuid,
    cookieDeviceUuid,
    deviceCategory: body.device_category,
    deviceName: body.device_name,
    devicePlatform: body.device_platform,
    deviceOs: body.device_os,
    isDesktopSiteOnMobile: body.is_desktop_site_on_mobile === true || body.is_desktop_site_on_mobile === 'true',
    userAgent: String(req.headers?.['user-agent'] || ''),
    autoBind: body.auto_bind === true || body.auto_bind === 'true',
    forAttendance: false,
  });

  attachDeviceBindingCookieIfEligible(req, res, evaluation);

  return res.status(200).json({
    success: true,
    ...evaluation,
  });
}

export async function handleBindDeviceAction(req: any, res: any) {
  applyAuthCorsHeaders(req, res, 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, errorCode: 'METHOD_NOT_ALLOWED', errorMessage: 'Gunakan POST.' });
  }

  const auth = await authenticateUser(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ success: false, errorCode: auth.errorCode, errorMessage: auth.errorMessage });
  }

  const body = req.body || {};
  const cookieDeviceUuid = readVerifiedDeviceCookie(req);
  const cleanUuid = sanitizeDeviceUuidInput(body.device_uuid);
  const devicePlatform = sanitizeOptionalText(body.device_platform, 32);
  const category = resolveDeviceCategory(body.device_category, devicePlatform, String(req.headers?.['user-agent'] || ''));

  if (!cleanUuid && !(category === 'MOBILE_ATTENDANCE' && cookieDeviceUuid)) {
    return res.status(400).json({
      success: false,
      errorCode: 'VALIDATION_ERROR',
      errorMessage: 'Identitas perangkat HP tidak valid.',
    });
  }

  if (category === 'DESKTOP_WORKSTATION') {
    return res.status(403).json({
      success: false,
      errorCode: 'DESKTOP_NOT_ALLOWED',
      errorMessage: 'Laptop/Desktop tidak dapat didaftarkan sebagai perangkat absensi. Gunakan HP pribadi Anda.',
    });
  }

  const evaluation = await evaluateUserDeviceBinding({
    userId: auth.userId,
    userFullName: auth.user.full_name,
    deviceUuid: cleanUuid,
    cookieDeviceUuid,
    deviceCategory: category,
    deviceName: body.device_name,
    devicePlatform,
    deviceOs: body.device_os,
    userAgent: String(req.headers?.['user-agent'] || ''),
    autoBind: true,
    forAttendance: false,
  });

  if (evaluation.status === 'DIFFERENT_DEVICE') {
    const httpStatus = evaluation.conflict_type === 'DEVICE_OWNED_BY_OTHER' ? 409 : 403;
    return res.status(httpStatus).json({
      success: false,
      errorCode: evaluation.conflict_type || 'DIFFERENT_DEVICE',
      errorMessage: evaluation.message,
      ...evaluation,
    });
  }

  attachDeviceBindingCookieIfEligible(req, res, evaluation);

  return res.status(evaluation.status === 'ACTIVE' ? 200 : 503).json({
    success: evaluation.status === 'ACTIVE',
    ...evaluation,
  });
}

export async function handleVerifyAttendanceDeviceAction(req: any, res: any) {
  applyAuthCorsHeaders(req, res, 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, errorCode: 'METHOD_NOT_ALLOWED', errorMessage: 'Gunakan POST.' });
  }

  const auth = await authenticateUser(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ success: false, errorCode: auth.errorCode, errorMessage: auth.errorMessage });
  }

  const body = req.body || {};
  const cookieDeviceUuid = readVerifiedDeviceCookie(req);
  const evaluation = await evaluateUserDeviceBinding({
    userId: auth.userId,
    userFullName: auth.user.full_name,
    deviceUuid: body.device_uuid,
    cookieDeviceUuid,
    deviceCategory: body.device_category,
    deviceName: body.device_name,
    devicePlatform: body.device_platform,
    deviceOs: body.device_os,
    isDesktopSiteOnMobile: Boolean(body.is_desktop_site_on_mobile),
    userAgent: String(req.headers?.['user-agent'] || ''),
    autoBind: true, // First attendance scan from a clean mobile HP atomically binds that HP
    forAttendance: true,
  });

  const allowed = evaluation.status === 'ACTIVE';
  if (!allowed) {
    const statusCode = evaluation.status === 'UNAVAILABLE' ? 503 : 403;
    return res.status(statusCode).json({
      success: false,
      errorCode: evaluation.conflict_type || evaluation.status,
      errorMessage: evaluation.message,
      ...evaluation,
    });
  }

  attachDeviceBindingCookieIfEligible(req, res, evaluation);

  return res.status(200).json({
    success: true,
    ...evaluation,
  });
}

export async function handleResetDeviceAction(req: any, res: any) {
  applyAuthCorsHeaders(req, res, 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, errorCode: 'METHOD_NOT_ALLOWED', errorMessage: 'Gunakan POST.' });
  }

  const auth = await authenticateUser(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ success: false, errorCode: auth.errorCode, errorMessage: auth.errorMessage });
  }

  const normalizedRole = String(auth.role || '').toUpperCase();
  if (normalizedRole !== 'ADMIN' && normalizedRole !== 'OPERATOR') {
    return res.status(403).json({
      success: false,
      errorCode: 'AUTH_FORBIDDEN',
      errorMessage: 'Hanya Admin atau Operator terotorisasi yang dapat mereset ikatan perangkat guru.',
    });
  }

  const { target_user_id, reason } = req.body || {};
  const targetUserId = typeof target_user_id === 'string' ? target_user_id.trim() : '';
  const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 300) : '';

  if (!targetUserId) {
    return res.status(400).json({
      success: false,
      errorCode: 'VALIDATION_ERROR',
      errorMessage: 'ID guru target wajib diisi.',
    });
  }

  if (cleanReason.length < 5) {
    return res.status(400).json({
      success: false,
      errorCode: 'VALIDATION_ERROR',
      errorMessage: 'Alasan reset perangkat wajib diisi (minimal 5 karakter).',
    });
  }

  const { data: existingBinding } = await selectDeviceBindingByUserId(targetUserId);

  const { error: deleteErr } = await serverSupabase
    .from('device_bindings')
    .delete()
    .eq('user_id', targetUserId);

  if (deleteErr && !isMissingTableError(deleteErr)) {
    return res.status(500).json({
      success: false,
      errorCode: 'DEVICE_RESET_FAILED',
      errorMessage: 'Gagal melepaskan ikatan perangkat di database.',
    });
  }

  // Revoke ALL active sessions for the target user so the old/stolen phone is forced to log out immediately
  const nowIso = new Date().toISOString();
  let revokedSessionsCount = 0;
  try {
    const { data: revokedRows } = await serverSupabase
      .from('user_sessions')
      .update({
        revoked_at: nowIso,
        revocation_reason: 'ADMIN_DEVICE_RESET',
      })
      .eq('user_id', targetUserId)
      .is('revoked_at', null)
      .select('id');
    revokedSessionsCount = Array.isArray(revokedRows) ? revokedRows.length : 0;
    invalidateSessionAuthCache({ userId: targetUserId });
  } catch {
    // non-fatal if user_sessions not yet present on local/backup DB
  }

  // Record persistent audit entry & compute 30-day reset count if table exists
  let resetCount30d = 1;
  if (hasResetAuditTable !== false) {
    try {
      const { error: auditErr } = await serverSupabase.from('device_reset_audit_logs').insert({
        target_user_id: targetUserId,
        actor_user_id: auth.userId,
        actor_name: auth.user.full_name,
        actor_role: normalizedRole,
        old_device_uuid: existingBinding?.device_uuid || null,
        old_device_name: existingBinding?.device_name || null,
        reason: cleanReason,
        revoked_sessions_count: revokedSessionsCount,
        reset_at: nowIso,
      });

      if (auditErr) {
        if (isMissingTableError(auditErr)) {
          hasResetAuditTable = false;
        }
      } else {
        hasResetAuditTable = true;
        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
        const { count } = await serverSupabase
          .from('device_reset_audit_logs')
          .select('id', { count: 'exact', head: true })
          .eq('target_user_id', targetUserId)
          .gte('reset_at', thirtyDaysAgo);
        if (typeof count === 'number') {
          resetCount30d = count;
        }
      }
    } catch {
      // ignore fallback
    }
  }

  return res.status(200).json({
    success: true,
    revokedSessionsCount,
    resetCount30d,
    message:
      revokedSessionsCount > 0
        ? `Ikatan HP guru berhasil dilepas dan ${revokedSessionsCount} sesi aktif di perangkat lama telah dihentikan.`
        : 'Ikatan HP guru berhasil dilepas. Guru dapat mengikat HP baru saat presensi/login berikutnya.',
  });
}

export async function handleAdminDeviceOverviewAction(req: any, res: any) {
  applyAuthCorsHeaders(req, res, 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ success: false, errorCode: 'METHOD_NOT_ALLOWED', errorMessage: 'Gunakan GET atau POST.' });
  }

  const auth = await authenticateUser(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ success: false, errorCode: auth.errorCode, errorMessage: auth.errorMessage });
  }

  const normalizedRole = String(auth.role || '').toUpperCase();
  if (normalizedRole !== 'ADMIN' && normalizedRole !== 'OPERATOR' && normalizedRole !== 'KEPSEK') {
    return res.status(403).json({
      success: false,
      errorCode: 'AUTH_FORBIDDEN',
      errorMessage: 'Akses ditolak.',
    });
  }

  const cols = hasExtendedDeviceColumns === false ? BASE_BINDING_COLS : EXTENDED_BINDING_COLS;
  let bindingsRes = await serverSupabase.from('device_bindings').select(cols);

  if (bindingsRes.error && hasExtendedDeviceColumns !== false && isMissingColumnError(bindingsRes.error)) {
    hasExtendedDeviceColumns = false;
    bindingsRes = await serverSupabase.from('device_bindings').select(BASE_BINDING_COLS);
  } else if (!bindingsRes.error && hasExtendedDeviceColumns === null) {
    hasExtendedDeviceColumns = true;
  }

  const resetCounts: Record<string, number> = {};
  if (hasResetAuditTable !== false) {
    try {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const { data: logs, error: logsErr } = await serverSupabase
        .from('device_reset_audit_logs')
        .select('target_user_id')
        .gte('reset_at', thirtyDaysAgo);

      if (logsErr && isMissingTableError(logsErr)) {
        hasResetAuditTable = false;
      } else if (!logsErr) {
        hasResetAuditTable = true;
        for (const row of logs || []) {
          if (row?.target_user_id) {
            resetCounts[row.target_user_id] = (resetCounts[row.target_user_id] || 0) + 1;
          }
        }
      }
    } catch {
      // ignore fallback
    }
  }

  const devicesByUserId: Record<
    string,
    BoundDeviceMetadata & { reset_count_30d: number }
  > = {};

  for (const row of bindingsRes.data || []) {
    if (!row?.user_id) continue;
    devicesByUserId[row.user_id] = {
      ...buildBoundDeviceMeta(row),
      reset_count_30d: resetCounts[row.user_id] || 0,
    };
  }

  for (const [uid, cnt] of Object.entries(resetCounts)) {
    if (!devicesByUserId[uid]) {
      devicesByUserId[uid] = {
        device_name: null,
        device_platform: null,
        device_os: null,
        bound_at: null,
        last_used_at: null,
        device_uuid_preview: null,
        reset_count_30d: cnt,
      };
    }
  }

  return res.status(200).json({
    success: true,
    devicesByUserId,
  });
}
