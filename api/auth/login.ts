// api/auth/login.ts
// Serverless Auth Engine for Smart Absensi Guru (SAGA)
// Handles:
// - POST /api/auth/login (State-machine login + IP Rate Limiter + Account Lockout + CSPRNG Session + HttpOnly Cookie)
// - GET/POST /api/auth/session (rewritten via vercel.json -> ?action=session)
// - POST /api/auth/change-pin (rewritten via vercel.json -> ?action=change-pin)

import crypto from 'node:crypto';
import {
  serverSupabase,
  hashSessionToken,
  authenticateUser,
  applyAuthCorsHeaders,
  buildSessionCookie,
  buildClearSessionCookie,
  appendSetCookieHeader,
  signHmacSessionToken,
  invalidateSessionAuthCache,
  SESSION_MAX_AGE_SECONDS,
} from '../_shared/session-auth.js';
import {
  attachDeviceBindingCookieIfEligible,
  evaluateUserDeviceBinding,
  handleAdminDeviceOverviewAction,
  handleBindDeviceAction,
  handleDeviceStatusAction,
  handleResetDeviceAction,
  handleVerifyAttendanceDeviceAction,
  readVerifiedDeviceCookie,
  type DeviceStatusEvaluation,
} from '../_shared/device-binding.js';

const DEFAULT_PIN_HASH = '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92'; // SHA-256('123456')
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_TOTAL_ATTEMPTS_PER_IP = 150;
const MAX_FAILED_ATTEMPTS_PER_IP = 40;
const MAX_NATIVE_FAILED_ATTEMPTS_PER_IP = 30;
const MAX_FAILED_ATTEMPTS_PER_IP_IDENTITY = 10;

interface IpRateEntry {
  totalCount: number;
  failedCount: number;
  windowStart: number;
}

interface IpIdentityRateEntry {
  failedCount: number;
  windowStart: number;
}

const ipRateLimitMap = new Map<string, IpRateEntry>();
const ipIdentityRateMap = new Map<string, IpIdentityRateEntry>();

function checkIpRateLimit(
  ip: string,
  identityKey: string,
  isNativeBypass: boolean
): { allowed: boolean; retryAfterSec: number; scope: 'IP' | 'IDENTITY' } {
  if (!ip) return { allowed: true, retryAfterSec: 0, scope: 'IP' };
  const now = Date.now();

  // Periodic cleanup to prevent unbounded memory growth
  if (ipRateLimitMap.size > 500) {
    for (const [k, entry] of ipRateLimitMap.entries()) {
      if (now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
        ipRateLimitMap.delete(k);
      }
    }
  }
  if (ipIdentityRateMap.size > 1000) {
    for (const [k, entry] of ipIdentityRateMap.entries()) {
      if (now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
        ipIdentityRateMap.delete(k);
      }
    }
  }

  let entry = ipRateLimitMap.get(ip);
  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    entry = { totalCount: 0, failedCount: 0, windowStart: now };
    ipRateLimitMap.set(ip, entry);
  }

  entry.totalCount += 1;
  const maxFailures = isNativeBypass ? MAX_NATIVE_FAILED_ATTEMPTS_PER_IP : MAX_FAILED_ATTEMPTS_PER_IP;

  if (entry.totalCount > MAX_TOTAL_ATTEMPTS_PER_IP || entry.failedCount >= maxFailures) {
    const retryAfterSec = Math.max(1, Math.ceil((entry.windowStart + RATE_LIMIT_WINDOW_MS - now) / 1000));
    return { allowed: false, retryAfterSec, scope: 'IP' };
  }

  if (identityKey) {
    const pairKey = `${ip}|${identityKey}`;
    const idEntry = ipIdentityRateMap.get(pairKey);
    if (idEntry && now - idEntry.windowStart <= RATE_LIMIT_WINDOW_MS && idEntry.failedCount >= MAX_FAILED_ATTEMPTS_PER_IP_IDENTITY) {
      const retryAfterSec = Math.max(1, Math.ceil((idEntry.windowStart + RATE_LIMIT_WINDOW_MS - now) / 1000));
      return { allowed: false, retryAfterSec, scope: 'IDENTITY' };
    }
  }

  return { allowed: true, retryAfterSec: 0, scope: 'IP' };
}

function recordIpAuthFailure(ip: string, identityKey = ''): void {
  if (!ip) return;
  const now = Date.now();
  const entry = ipRateLimitMap.get(ip);
  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    ipRateLimitMap.set(ip, { totalCount: 1, failedCount: 1, windowStart: now });
  } else {
    entry.failedCount += 1;
  }

  if (identityKey) {
    const pairKey = `${ip}|${identityKey}`;
    const idEntry = ipIdentityRateMap.get(pairKey);
    if (!idEntry || now - idEntry.windowStart > RATE_LIMIT_WINDOW_MS) {
      ipIdentityRateMap.set(pairKey, { failedCount: 1, windowStart: now });
    } else {
      idEntry.failedCount += 1;
    }
  }
}

function clearIpIdentityFailure(ip: string, identityKey: string): void {
  if (!ip || !identityKey) return;
  ipIdentityRateMap.delete(`${ip}|${identityKey}`);
}

function timingSafeMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function isSafePostgrestIdentity(value: string): boolean {
  if (!value || value.length > 64) return false;
  // Disallow PostgREST filter operators/delimiters (, ( ) " ' \ ; * % < > newline)
  return /^[a-zA-Z0-9_@+\-\s.]+$/.test(value);
}

/**
 * Menormalkan variasi penulisan Nomor WhatsApp (08..., +628..., 628..., 8..., spasi/strip)
 * agar guru non-teknis tidak gagal login hanya karena format nomor berbeda dengan database.
 */
function buildIdentityLookupInfo(cleanIdentity: string): {
  phoneCandidates: string[];
  idCandidates: string[];
  canonicalKey: string;
} {
  const compact = cleanIdentity.replace(/[\s-]+/g, '');
  const phoneSet = new Set<string>([cleanIdentity]);
  const idSet = new Set<string>([cleanIdentity]);
  if (compact && isSafePostgrestIdentity(compact)) {
    phoneSet.add(compact);
    idSet.add(compact);
  }

  let canonicalKey = (compact || cleanIdentity).toLowerCase();

  if (/^\+?\d{8,16}$/.test(compact)) {
    const digits = compact.startsWith('+') ? compact.slice(1) : compact;
    if (digits.startsWith('0') && digits.length >= 9) {
      const core = digits.slice(1);
      phoneSet.add(digits);
      phoneSet.add(`62${core}`);
      phoneSet.add(`+62${core}`);
      canonicalKey = digits;
    } else if (digits.startsWith('62') && digits.length >= 10) {
      const core = digits.slice(2);
      phoneSet.add(digits);
      phoneSet.add(`+62${core}`);
      phoneSet.add(`0${core}`);
      canonicalKey = `0${core}`;
    } else if (digits.startsWith('8') && digits.length >= 8) {
      phoneSet.add(`0${digits}`);
      phoneSet.add(`62${digits}`);
      phoneSet.add(`+62${digits}`);
      canonicalKey = `0${digits}`;
    }
  }

  return {
    phoneCandidates: Array.from(phoneSet).filter(isSafePostgrestIdentity),
    idCandidates: Array.from(idSet).filter(isSafePostgrestIdentity),
    canonicalKey,
  };
}

function resolveAction(req: any): string {
  if (req?.query?.action) return String(req.query.action).trim();
  if (typeof req?.url === 'string' && req.url.includes('action=')) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      return String(parsed.searchParams.get('action') || '').trim();
    } catch {
      return '';
    }
  }
  return '';
}

function isStrictNativeAppRequest(req: any, deviceUuid: unknown): boolean {
  const origin = typeof req?.headers?.origin === 'string' ? req.headers.origin.trim().toLowerCase() : '';
  const platformHeader = typeof req?.headers?.['x-saga-platform'] === 'string'
    ? req.headers['x-saga-platform'].trim().toLowerCase()
    : '';

  // Browser web origins (https://*.vercel.app, etc.) can NEVER forge their Origin header in browser JS
  const isNativeContainerOrigin =
    !origin ||
    origin === 'null' ||
    origin === 'file://' ||
    origin === 'capacitor://localhost' ||
    origin === 'ionic://localhost' ||
    origin === 'https://localhost' ||
    origin === 'http://localhost';

  if (!isNativeContainerOrigin) return false;
  if (typeof deviceUuid !== 'string' || deviceUuid.trim().length < 10) return false;

  return platformHeader === 'android-capacitor' || platformHeader === 'electron-desktop';
}

async function handleSessionAction(req: any, res: any) {
  applyAuthCorsHeaders(req, res, 'GET, POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({
      success: false,
      errorCode: 'METHOD_NOT_ALLOWED',
      errorMessage: 'Metode request tidak diizinkan.',
    });
  }

  const auth = await authenticateUser(req, { includeAvatar: true, checkDefaultPin: true });
  if (!auth.ok) {
    if (
      auth.errorCode === 'AUTH_SESSION_REVOKED' ||
      auth.errorCode === 'AUTH_SESSION_EXPIRED' ||
      auth.errorCode === 'AUTH_SESSION_INVALID' ||
      auth.errorCode === 'AUTH_USER_INACTIVE'
    ) {
      res.setHeader('Set-Cookie', buildClearSessionCookie(req));
    }
    return res.status(auth.status).json({
      success: false,
      errorCode: auth.errorCode,
      errorMessage: auth.errorMessage,
    });
  }

  return res.status(200).json({
    success: true,
    user: {
      ...auth.user,
      is_active: true,
      must_change_pin: Boolean(auth.user.must_change_pin),
    },
  });
}

async function handleChangePinAction(req: any, res: any) {
  applyAuthCorsHeaders(req, res, 'POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({
      success: false,
      errorCode: 'METHOD_NOT_ALLOWED',
      errorMessage: 'Metode request tidak diizinkan. Gunakan POST.',
    });
  }

  const auth = await authenticateUser(req);
  if (!auth.ok) {
    return res.status(auth.status).json({
      success: false,
      errorCode: auth.errorCode,
      errorMessage: auth.errorMessage,
    });
  }

  const { new_pin, current_pin, target_user_id } = req.body || {};
  const cleanNewPin = typeof new_pin === 'string' ? new_pin.trim() : '';

  if (!/^\d{6}$/.test(cleanNewPin)) {
    return res.status(400).json({
      success: false,
      errorCode: 'VALIDATION_ERROR',
      errorMessage: 'PIN baru wajib terdiri dari tepat 6 digit angka.',
    });
  }

  const requestedTargetId =
    typeof target_user_id === 'string' && target_user_id.trim().length > 0
      ? target_user_id.trim()
      : auth.userId;

  const isAdminReset = requestedTargetId !== auth.userId;

  if (isAdminReset) {
    const normalizedRole = String(auth.role || '').toUpperCase();
    if (normalizedRole !== 'ADMIN' && normalizedRole !== 'OPERATOR') {
      return res.status(403).json({
        success: false,
        errorCode: 'AUTH_FORBIDDEN',
        errorMessage: 'Anda tidak memiliki wewenang mereset PIN pengguna lain.',
      });
    }
  } else {
    if (cleanNewPin === '123456') {
      return res.status(400).json({
        success: false,
        errorCode: 'WEAK_PIN_REJECTED',
        errorMessage: 'PIN baru tidak boleh menggunakan PIN bawaan (123456).',
      });
    }

    if (current_pin !== undefined && current_pin !== null) {
      const cleanCurrentPin = String(current_pin).trim();
      const { data: curUser } = await serverSupabase
        .from('users')
        .select('pin_hash')
        .eq('id', auth.userId)
        .maybeSingle();

      const hashedCurrent = crypto.createHash('sha256').update(cleanCurrentPin).digest('hex');
      const curMatch =
        timingSafeMatch(curUser?.pin_hash, hashedCurrent) || timingSafeMatch(curUser?.pin_hash, cleanCurrentPin);
      if (!curUser?.pin_hash || !curMatch) {
        return res.status(401).json({
          success: false,
          errorCode: 'AUTH_INVALID_CREDENTIALS',
          errorMessage: 'PIN saat ini yang Anda masukkan tidak sesuai.',
        });
      }
    }
  }

  const newPinHash = crypto.createHash('sha256').update(cleanNewPin).digest('hex');
  const targetId = requestedTargetId;
  const nextMustChangePin = isAdminReset;

  const updatePayload: Record<string, unknown> = {
    pin_hash: newPinHash,
    must_change_pin: nextMustChangePin,
    updated_at: new Date().toISOString(),
  };

  if (isAdminReset) {
    updatePayload.failed_login_count = 0;
    updatePayload.locked_until = null;
  }

  let updateRes = await serverSupabase.from('users').update(updatePayload).eq('id', targetId);

  // Schema resilience: retry without must_change_pin / updated_at if DB migration 70 hasn't executed yet
  if (updateRes.error && String(updateRes.error.message || '').includes('must_change_pin')) {
    delete updatePayload.must_change_pin;
    updateRes = await serverSupabase.from('users').update(updatePayload).eq('id', targetId);
  }

  if (updateRes.error) {
    return res.status(500).json({
      success: false,
      errorCode: 'PIN_UPDATE_FAILED',
      errorMessage: 'Gagal memperbarui PIN di database.',
    });
  }

  // Revoke compromised/old sessions:
  // - Admin reset: revoke ALL active sessions of target user
  // - Self change: revoke all OTHER sessions of this user
  try {
    const revokeQuery = serverSupabase
      .from('user_sessions')
      .update({
        revoked_at: new Date().toISOString(),
        revocation_reason: isAdminReset ? 'ADMIN_PIN_RESET' : 'PIN_CHANGED',
      })
      .eq('user_id', targetId)
      .is('revoked_at', null);

    if (isAdminReset) {
      await revokeQuery;
    } else if (typeof revokeQuery.neq === 'function') {
      await revokeQuery.neq('id', auth.sessionId);
    }
    invalidateSessionAuthCache({ userId: targetId });
  } catch {
    // ignore background revocation errors
  }

  return res.status(200).json({
    success: true,
    must_change_pin: nextMustChangePin,
    message: isAdminReset ? 'PIN pengguna berhasil direset.' : 'PIN baru berhasil disimpan.',
  });
}

async function handleResetGlobalPinAction(req: any, res: any) {
  applyAuthCorsHeaders(req, res, 'POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({
      success: false,
      errorCode: 'METHOD_NOT_ALLOWED',
      errorMessage: 'Metode request tidak diizinkan. Gunakan POST.',
    });
  }

  const auth = await authenticateUser(req);
  if (!auth.ok) {
    return res.status(auth.status).json({
      success: false,
      errorCode: auth.errorCode,
      errorMessage: auth.errorMessage,
    });
  }

  const normalizedRole = String(auth.role || '').toUpperCase();
  if (normalizedRole !== 'ADMIN' && normalizedRole !== 'OPERATOR' && normalizedRole !== 'SUPERADMIN') {
    return res.status(403).json({
      success: false,
      errorCode: 'AUTH_FORBIDDEN',
      errorMessage: 'Hanya Admin / Operator yang berwenang melakukan reset global PIN ke default 123456.',
    });
  }

  const excludeSelf = Boolean(req.body?.exclude_self);
  const nowIso = new Date().toISOString();

  const applyGlobalUpdate = async (withMustChangePin: boolean) => {
    const updatePayload: Record<string, unknown> = {
      pin_hash: DEFAULT_PIN_HASH,
      failed_login_count: 0,
      locked_until: null,
      updated_at: nowIso,
      ...(withMustChangePin ? { must_change_pin: true } : {}),
    };

    let query = serverSupabase
      .from('users')
      .update(updatePayload)
      .eq('account_status', 'ACTIVE');

    if (excludeSelf && typeof query.neq === 'function') {
      query = query.neq('id', auth.userId);
    }

    return typeof query.select === 'function' ? query.select('id') : query;
  };

  let updateRes = await applyGlobalUpdate(true);
  if (updateRes?.error && String(updateRes.error.message || '').includes('must_change_pin')) {
    updateRes = await applyGlobalUpdate(false);
  }

  if (updateRes?.error) {
    return res.status(500).json({
      success: false,
      errorCode: 'GLOBAL_PIN_RESET_FAILED',
      errorMessage: 'Gagal mereset PIN global di database.',
    });
  }

  // Revoke other active sessions so users log back in with 123456 and get directed to ForceChangePinModal
  try {
    const revokeQuery = serverSupabase
      .from('user_sessions')
      .update({
        revoked_at: nowIso,
        revocation_reason: 'GLOBAL_DEFAULT_PIN_RESET',
      })
      .is('revoked_at', null);

    if (auth.sessionId && typeof revokeQuery.neq === 'function') {
      await revokeQuery.neq('id', auth.sessionId);
    } else {
      await revokeQuery;
    }
    invalidateSessionAuthCache();
  } catch {
    // ignore background revocation errors
  }

  // Clear in-memory rate limits so everyone can immediately log in with 123456
  ipRateLimitMap.clear();
  ipIdentityRateMap.clear();

  const updatedRows = Array.isArray(updateRes?.data) ? updateRes.data : [];
  const resetCount = updatedRows.length;

  return res.status(200).json({
    success: true,
    resetCount,
    message: `PIN ${resetCount > 0 ? `${resetCount} pengguna` : 'seluruh pengguna aktif'} berhasil direset secara global ke default 123456. Saat login, mereka akan otomatis diarahkan membuat PIN baru.`,
  });
}

export default async function handler(req: any, res: any) {
  const action = resolveAction(req);
  if (action === 'session') {
    return handleSessionAction(req, res);
  }
  if (action === 'change-pin') {
    return handleChangePinAction(req, res);
  }
  if (action === 'reset-global-pin') {
    return handleResetGlobalPinAction(req, res);
  }
  if (action === 'device-status') {
    return handleDeviceStatusAction(req, res);
  }
  if (action === 'bind-device') {
    return handleBindDeviceAction(req, res);
  }
  if (action === 'reset-device') {
    return handleResetDeviceAction(req, res);
  }
  if (action === 'admin-device-overview') {
    return handleAdminDeviceOverviewAction(req, res);
  }
  if (action === 'verify-attendance-device') {
    return handleVerifyAttendanceDeviceAction(req, res);
  }

  applyAuthCorsHeaders(req, res, 'POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({
      success: false,
      errorCode: 'METHOD_NOT_ALLOWED',
      errorMessage: 'Metode request tidak diizinkan. Gunakan POST.',
    });
  }

  const { identity, pin, device_uuid, device_model, device_category, device_platform, device_os } = req.body || {};

  // 1. Validasi Kelengkapan & Format Input
  if (!identity || typeof identity !== 'string' || !pin || typeof pin !== 'string') {
    return res.status(400).json({
      success: false,
      errorCode: 'VALIDATION_ERROR',
      errorMessage: 'Identitas (No HP / NPP) dan PIN 6-digit wajib diisi.',
    });
  }

  const cleanIdentity = identity.trim();
  const cleanPin = pin.trim();

  if (!isSafePostgrestIdentity(cleanIdentity)) {
    return res.status(400).json({
      success: false,
      errorCode: 'VALIDATION_ERROR',
      errorMessage: 'Format No HP / NPP tidak valid.',
    });
  }

  if (!/^\d{6}$/.test(cleanPin)) {
    return res.status(400).json({
      success: false,
      errorCode: 'VALIDATION_ERROR',
      errorMessage: 'PIN 6-digit yang Anda masukkan harus berupa 6 angka.',
    });
  }

  const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket?.remoteAddress || '';
  const isNativeExempt = isStrictNativeAppRequest(req, device_uuid);
  const identityInfo = buildIdentityLookupInfo(cleanIdentity);

  // 1a. Proteksi Brute-Force & Password-Spraying yang Adil untuk Wi-Fi Sekolah
  const rateCheck = checkIpRateLimit(clientIp, identityInfo.canonicalKey, isNativeExempt);
  if (!rateCheck.allowed) {
    const waitMinutes = Math.ceil(rateCheck.retryAfterSec / 60);
    res.setHeader('Retry-After', String(rateCheck.retryAfterSec));
    return res.status(429).json({
      success: false,
      errorCode: 'RATE_LIMIT_EXCEEDED',
      errorMessage:
        rateCheck.scope === 'IP'
          ? `Terlalu banyak percobaan login di Wi-Fi ini. Silakan tunggu ${waitMinutes} menit, atau matikan Wi-Fi sebentar dan pakai data seluler HP.`
          : `Terlalu banyak percobaan gagal untuk akun ini. Silakan tunggu ${waitMinutes} menit, atau hubungi Admin jika lupa PIN.`,
    });
  }

  try {
    // 2. Cari Pengguna di public.users (mendukung variasi format 08 / +628 / 628 / spasi / strip)
    const orParts = [
      ...identityInfo.phoneCandidates.map((p) => `phone_number.eq.${p}`),
      ...identityInfo.idCandidates.flatMap((idCand) => [`nip.eq.${idCand}`, `id.eq.${idCand}`]),
    ];
    const orFilter = orParts.join(',');
    let userLookup = await serverSupabase
      .from('users')
      .select('id, nip, full_name, phone_number, role, position, avatar_url, account_status, created_at, pin_hash, failed_login_count, locked_until, must_change_pin')
      .or(orFilter)
      .maybeSingle();

    if (userLookup.error && String(userLookup.error.message || '').includes('must_change_pin')) {
      userLookup = await serverSupabase
        .from('users')
        .select('id, nip, full_name, phone_number, role, position, avatar_url, account_status, created_at, pin_hash, failed_login_count, locked_until')
        .or(orFilter)
        .maybeSingle();
    }

    const { data: user, error: userErr } = userLookup;

    if (userErr || !user) {
      // Equalize timing and prevent account enumeration with same error response as wrong PIN
      const dummyHash = crypto.createHash('sha256').update(cleanPin).digest('hex');
      timingSafeMatch(dummyHash, DEFAULT_PIN_HASH);
      recordIpAuthFailure(clientIp, identityInfo.canonicalKey);
      return res.status(401).json({
        success: false,
        errorCode: 'AUTH_INVALID_CREDENTIALS',
        errorMessage: 'No HP / NPP atau PIN 6-digit salah. Periksa angka Anda atau hubungi Admin bila lupa PIN.',
      });
    }

    // 3. Verifikasi Status Akun & Lockout
    if (user.account_status === 'LOCKED' || user.account_status === 'INACTIVE') {
      recordIpAuthFailure(clientIp, identityInfo.canonicalKey);
      return res.status(401).json({
        success: false,
        errorCode: 'AUTH_USER_INACTIVE',
        errorMessage: 'Akun Anda belum aktif atau sedang diblokir. Hubungi Admin Sekolah.',
      });
    }

    const now = new Date();
    if (user.locked_until && new Date(user.locked_until) > now) {
      const remainingMinutes = Math.ceil((new Date(user.locked_until).getTime() - now.getTime()) / 60000);
      return res.status(429).json({
        success: false,
        errorCode: 'AUTH_ACCOUNT_LOCKED',
        errorMessage: `Akun terkunci sementara ${remainingMinutes} menit karena salah PIN 5 kali. Jika lupa PIN, minta Admin mereset PIN Anda.`,
      });
    }

    // 4. Verifikasi PIN (Constant-Time Digest Comparison; PIN kosong fallback ke default 123456)
    const hashedInputPin = crypto.createHash('sha256').update(cleanPin).digest('hex');
    const hasEmptyStoredPin = !user.pin_hash || String(user.pin_hash).trim().length === 0;
    const isEmptyPinDefaultLogin = hasEmptyStoredPin && timingSafeMatch(hashedInputPin, DEFAULT_PIN_HASH);
    const matchedHash = timingSafeMatch(user.pin_hash, hashedInputPin);
    const matchedPlainLegacy = !matchedHash && timingSafeMatch(user.pin_hash, cleanPin);
    const isPinValid = matchedHash || matchedPlainLegacy || isEmptyPinDefaultLogin;

    if (!isPinValid) {
      recordIpAuthFailure(clientIp, identityInfo.canonicalKey);
      const nextFailedCount = (user.failed_login_count || 0) + 1;
      const updates: Record<string, any> = { failed_login_count: nextFailedCount };

      let lockoutMsg = 'No HP / NPP atau PIN 6-digit salah. Periksa angka Anda atau hubungi Admin bila lupa PIN.';
      if (nextFailedCount >= 5) {
        updates.locked_until = new Date(Date.now() + 15 * 60 * 1000).toISOString();
        lockoutMsg = 'Salah PIN 5 kali. Akun dikunci 15 menit demi keamanan — hubungi Admin jika lupa PIN.';
      }

      await serverSupabase.from('users').update(updates).eq('id', user.id);

      return res.status(401).json({
        success: false,
        errorCode: 'AUTH_INVALID_CREDENTIALS',
        errorMessage: lockoutMsg,
      });
    }

    clearIpIdentityFailure(clientIp, identityInfo.canonicalKey);

    // 5. Reset Counter Gagal & Auto-Upgrade Legacy Plaintext / Null PIN Hash jika PIN Benar
    const successUpdates: Record<string, unknown> = {};
    if (user.failed_login_count > 0 || user.locked_until) {
      successUpdates.failed_login_count = 0;
      successUpdates.locked_until = null;
    }
    if (matchedPlainLegacy || isEmptyPinDefaultLogin) {
      successUpdates.pin_hash = hashedInputPin;
    }
    if (isEmptyPinDefaultLogin) {
      successUpdates.must_change_pin = true;
    }
    if (Object.keys(successUpdates).length > 0) {
      await serverSupabase.from('users').update(successUpdates).eq('id', user.id);
    }

    // 6. Penerbitan Session Token CSPRNG (32 Bytes / 64 Hex Characters)
    const rawToken = 'saga_sess_' + crypto.randomBytes(32).toString('hex');
    const tokenHash = hashSessionToken(rawToken);

    // Kebijakan Kedaluwarsa Sesi: 30 Hari
    const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000).toISOString();
    const cleanDeviceUuid = typeof device_uuid === 'string' ? device_uuid.trim().slice(0, 128) : null;
    const cleanDeviceModel = typeof device_model === 'string' ? device_model.trim().slice(0, 128) : null;
    const userAgent = (req.headers['user-agent'] as string)?.slice(0, 256) || null;
    const cookieDeviceUuid = readVerifiedDeviceCookie(req);

    const resolveAndAttachLoginDeviceBinding = async (): Promise<DeviceStatusEvaluation | undefined> => {
      if (!cleanDeviceUuid && !cookieDeviceUuid) return undefined;
      try {
        const evaluated = await evaluateUserDeviceBinding({
          userId: user.id,
          userFullName: user.full_name,
          deviceUuid: cleanDeviceUuid,
          cookieDeviceUuid,
          deviceCategory: device_category,
          deviceName: cleanDeviceModel,
          devicePlatform: device_platform,
          deviceOs: device_os,
          userAgent: userAgent || '',
          autoBind: true,
          forAttendance: false,
        });
        attachDeviceBindingCookieIfEligible(req, res, evaluated);
        return evaluated;
      } catch {
        return undefined;
      }
    };

    // 7. Evaluasi Kewajiban Ganti PIN Sisi Server (Default PIN 123456 atau flag reset admin)
    const mustChangePin =
      Boolean(user.must_change_pin) ||
      isEmptyPinDefaultLogin ||
      timingSafeMatch(user.pin_hash, DEFAULT_PIN_HASH) ||
      timingSafeMatch(hashedInputPin, DEFAULT_PIN_HASH);

    // Bentuk User Profile Publik (PIN Hash Dibuang / Sanitasi)
    const userProfile = {
      id: user.id,
      nip: user.nip || null,
      full_name: user.full_name,
      phone_number: user.phone_number,
      role: user.role,
      position: user.position || null,
      avatar_url: user.avatar_url || null,
      is_active: user.account_status === 'ACTIVE',
      must_change_pin: mustChangePin,
      created_at: user.created_at,
    };

    // 8. Simpan HANYA token_hash ke Database
    const { error: sessionErr } = await serverSupabase.from('user_sessions').insert({
      user_id: user.id,
      token_hash: tokenHash,
      device_uuid: cleanDeviceUuid || null,
      device_model: cleanDeviceModel || null,
      ip_address: clientIp || null,
      user_agent: userAgent,
      expires_at: expiresAt,
    });

    if (sessionErr) {
      const errMsg = String(sessionErr.message || '');
      const errCode = String(sessionErr.code || '');
      const isMissingSessionsTable =
        errCode === 'PGRST205' ||
        errCode === '42P01' ||
        errMsg.includes('user_sessions') && (errMsg.includes('schema cache') || errMsg.includes('does not exist'));

      // Jika tabel user_sessions belum dibuat pada DB Toren 2 (PGRST205 / 42P01),
      // terbitkan token HMAC-SHA256 bertanda tangan kriptografis server (BUKAN SB_JWT_ unsigned).
      if (isMissingSessionsTable) {
        const signedToken = signHmacSessionToken(user.id, user.role, SESSION_MAX_AGE_SECONDS);
        if (signedToken) {
          console.warn('[api/auth/login] public.user_sessions belum ditemukan di schema cache; menerbitkan token HMAC-SHA256 terverifikasi server. Jalankan sql/71_ensure_user_sessions_toren2.sql di Supabase.');
          appendSetCookieHeader(res, buildSessionCookie(req, signedToken, SESSION_MAX_AGE_SECONDS));
          const fallbackBinding = await resolveAndAttachLoginDeviceBinding();
          return res.status(200).json({
            success: true,
            token: signedToken,
            user: userProfile,
            ...(fallbackBinding ? { device_binding: fallbackBinding } : {}),
            ...(fallbackBinding?.canonicalDeviceUUID ? { canonicalDeviceUUID: fallbackBinding.canonicalDeviceUUID } : {}),
          });
        }
      }

      console.error('[api/auth/login] Failed to persist user session:', errCode, errMsg);
      return res.status(500).json({
        success: false,
        errorCode: 'SESSION_PERSISTENCE_FAILED',
        errorMessage: 'Gagal menerbitkan sesi keamanan di server. Silakan coba lagi.',
      });
    }

    // 9. Terbitkan HttpOnly Session Cookie yang kompatibel dengan PWA, Capacitor Android, dan Electron
    appendSetCookieHeader(res, buildSessionCookie(req, rawToken, SESSION_MAX_AGE_SECONDS));

    // 10. Non-blocking Device Binding evaluation (auto-binds clean Mobile HP cleanly, never binds Laptop/Desktop)
    //     dan menanam first-party HMAC HttpOnly cookie saga_device_id untuk pemulihan Safari ITP.
    const deviceBinding = await resolveAndAttachLoginDeviceBinding();

    return res.status(200).json({
      success: true,
      token: rawToken,
      user: userProfile,
      ...(deviceBinding ? { device_binding: deviceBinding } : {}),
      ...(deviceBinding?.canonicalDeviceUUID ? { canonicalDeviceUUID: deviceBinding.canonicalDeviceUUID } : {}),
    });
  } catch {
    return res.status(500).json({
      success: false,
      errorCode: 'INTERNAL_SERVER_ERROR',
      errorMessage: 'Terjadi kesalahan sistem saat memproses login.',
    });
  }
}
