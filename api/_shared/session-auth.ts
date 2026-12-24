// api/_shared/session-auth.ts
// Shared Serverless Session Authentication Middleware for Smart Absensi Guru (SAGA)
// Implements server-verifiable, stateful session security with SHA-256 token hashing

import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';

const safeEnv: Record<string, string | undefined> =
  typeof process !== 'undefined' && process?.env
    ? process.env
    : (typeof window !== 'undefined' && (window as any)?.__ENV) || {};

const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZucHBmbWpzYnF4YnRpb3lwbmFwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkzNzcyNDksImV4cCI6MjEwNDk1MzI0OX0.ewXX-KW3SMEF-KtOZ5P1MY5IpZSJQImDt5g9maTOWfE';

const SUPABASE_SERVICE_ROLE_KEY =
  safeEnv.SUPABASE_SERVICE_ROLE_KEY_TOREN2 ||
  safeEnv.SUPABASE_SERVICE_ROLE_KEY ||
  safeEnv.VITE_SUPABASE_ANON_KEY_TOREN2 ||
  safeEnv.VITE_SUPABASE_ANON_KEY ||
  DEFAULT_SUPABASE_ANON_KEY;

const SUPABASE_URL =
  safeEnv.VITE_SUPABASE_URL_TOREN2 ||
  safeEnv.VITE_SUPABASE_URL ||
  'https://fnppfmjsbqxbtioypnap.supabase.co';

export const SESSION_COOKIE_NAME = 'saga_session';
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days

/**
 * Returns a strict server-only HMAC signing key (never falls back to public ANON key).
 */
export function getServerHmacSecret(): string | null {
  const secret =
    safeEnv.AUTH_JWT_SECRET ||
    safeEnv.SUPABASE_SERVICE_ROLE_KEY_TOREN2 ||
    safeEnv.SUPABASE_SERVICE_ROLE_KEY ||
    '';
  return secret.trim().length > 0 ? secret.trim() : null;
}

/**
 * Returns dedicated secret for cryptographic document QR signing/verification.
 */
export function getDocVerificationSecret(): string | null {
  const docSecret = safeEnv.DOC_VERIFICATION_SECRET || '';
  if (docSecret.trim().length > 0) return docSecret.trim();
  return getServerHmacSecret();
}

/**
 * Compares two secrets in constant time using SHA-256 digests to avoid length leaks.
 */
export function timingSafeSecretEquals(provided: unknown, expected: unknown): boolean {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false;
  const trimmedA = provided.trim();
  const trimmedB = expected.trim();
  if (!trimmedA || !trimmedB) return false;
  const bufA = crypto.createHash('sha256').update(trimmedA, 'utf8').digest();
  const bufB = crypto.createHash('sha256').update(trimmedB, 'utf8').digest();
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Resolves the dedicated internal server-to-server push secret.
 * Never falls back to VAPID_PRIVATE_KEY.
 */
export function getInternalPushSecret(): string {
  return (safeEnv.INTERNAL_PUSH_SECRET || '').trim();
}

/**
 * Verifies internal server-to-server requests using INTERNAL_PUSH_SECRET in constant time.
 */
export function isAuthorizedInternalPushRequest(req: any): boolean {
  const expectedSecret = getInternalPushSecret();
  if (!expectedSecret) return false;

  const internalHeader = typeof req?.headers?.['x-internal-secret'] === 'string'
    ? req.headers['x-internal-secret']
    : '';
  if (internalHeader && timingSafeSecretEquals(internalHeader, expectedSecret)) {
    return true;
  }

  const authHeader = typeof req?.headers?.authorization === 'string'
    ? req.headers.authorization
    : '';
  if (/^Bearer\s+/i.test(authHeader)) {
    const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (bearerToken && timingSafeSecretEquals(bearerToken, expectedSecret)) {
      return true;
    }
  }

  return false;
}

/**
 * Signs a server-verifiable HMAC-SHA256 transition session token (saga_tok_<payload>.<sig>)
 * Used ONLY if public.user_sessions has not been created on Toren 2 yet (PGRST205 / 42P01).
 */
export function signHmacSessionToken(userId: string, role: string, ttlSeconds = SESSION_MAX_AGE_SECONDS): string | null {
  const secret = getServerHmacSecret();
  if (!secret) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    typ: 'saga_hmac_v1',
    sub: userId,
    role,
    iat: nowSec,
    exp: nowSec + ttlSeconds,
    jti: crypto.randomBytes(16).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  return `saga_tok_${payloadB64}.${sig}`;
}

/**
 * Verifies an HMAC-SHA256 signed transition session token using constant-time comparison.
 */
function verifyHmacSessionToken(rawToken: string): { valid: true; sub: string; exp: number; jti: string } | { valid: false; expired?: boolean } {
  const secret = getServerHmacSecret();
  if (!secret || !rawToken.startsWith('saga_tok_')) return { valid: false };

  const body = rawToken.slice('saga_tok_'.length);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0 || dotIdx === body.length - 1) return { valid: false };

  const payloadB64 = body.slice(0, dotIdx);
  const providedSig = body.slice(dotIdx + 1);
  const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');

  const bufA = crypto.createHash('sha256').update(providedSig, 'utf8').digest();
  const bufB = crypto.createHash('sha256').update(expectedSig, 'utf8').digest();
  if (!crypto.timingSafeEqual(bufA, bufB)) return { valid: false };

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || parsed.typ !== 'saga_hmac_v1' || typeof parsed.sub !== 'string' || typeof parsed.exp !== 'number') {
      return { valid: false };
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.exp <= nowSec) {
      return { valid: false, expired: true };
    }
    return { valid: true, sub: parsed.sub, exp: parsed.exp, jti: String(parsed.jti || 'hmac') };
  } catch {
    return { valid: false };
  }
}

let activeClient: any = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

export const serverSupabase: any = new Proxy({} as any, {
  get(_target, prop) {
    return activeClient[prop];
  },
});

export function setServerSupabaseClient(client: any) {
  activeClient = client;
  clearSessionAuthCache();
}

export function resetServerSupabaseClient() {
  activeClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  clearSessionAuthCache();
}

export interface AuthenticatedUser {
  id: string;
  nip: string | null;
  full_name: string;
  role: string;
  position: string | null;
  avatar_url: string | null;
  phone_number: string | null;
  must_change_pin?: boolean;
}

export interface AuthSuccessContext {
  ok: true;
  userId: string;
  user: AuthenticatedUser;
  role: string;
  sessionId: string;
}

export interface AuthErrorContext {
  ok: false;
  status: number;
  errorCode: 'AUTH_SESSION_MISSING' | 'AUTH_SESSION_INVALID' | 'AUTH_SESSION_REVOKED' | 'AUTH_SESSION_EXPIRED' | 'AUTH_USER_INACTIVE';
  errorMessage: string;
}

export type AuthContext = AuthSuccessContext | AuthErrorContext;

export function isAuthFailure(auth: AuthContext): auth is AuthErrorContext {
  return !auth.ok;
}

/**
 * Checks whether an HTTP request origin is authorized for credentialed CORS
 * across Web PWA (Vercel prod/preview), local dev, Capacitor Android, and Electron containers.
 */
export function isAllowedAuthOrigin(origin: string | undefined, req?: any): boolean {
  if (!origin) return false;
  const trimmed = origin.trim();
  const exactAllowed = new Set([
    'https://smart-absensi-guru-eight.vercel.app',
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
    'ionic://localhost',
    'file://',
  ]);
  if (exactAllowed.has(trimmed)) return true;
  if (/^https:\/\/smart-absensi-guru[a-z0-9-]*\.vercel\.app$/i.test(trimmed)) return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/i.test(trimmed)) return true;
  if (/^file:\/\//i.test(trimmed)) return true;

  // Electron desktop apps loading local bundles sometimes send Origin: null
  if (trimmed === 'null') {
    const platformHeader = String(req?.headers?.['x-saga-platform'] || '').trim().toLowerCase();
    const userAgent = String(req?.headers?.['user-agent'] || '').toLowerCase();
    return platformHeader === 'electron' || userAgent.includes('electron');
  }

  return false;
}

/**
 * Applies multi-platform CORS (Web PWA, Capacitor Android, Electron) and strict anti-cache headers.
 * Never falls back to Access-Control-Allow-Origin: * on authenticated/API endpoints.
 */
export function applyAuthCorsHeaders(req: any, res: any, allowedMethods = 'POST, OPTIONS') {
  const origin = typeof req?.headers?.origin === 'string' ? req.headers.origin.trim() : '';

  if (origin && isAllowedAuthOrigin(origin, req)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  } else {
    // Non-CORS native requests without Origin, or untrusted cross-origin callers
    res.setHeader('Vary', 'Origin');
  }

  res.setHeader('Access-Control-Allow-Methods', allowedMethods);
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Session-Token, X-SAGA-Platform'
  );
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

/**
 * Parses Cookie header string into key-value pairs safely
 */
export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const rawVal = pair.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

function resolveCookieAttributes(req: any): { isHttps: boolean; sameSite: 'None' | 'Lax' } {
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase();
  const origin = String(req?.headers?.origin || '').toLowerCase();
  const host = String(req?.headers?.host || '').toLowerCase();

  const isHttps =
    proto.includes('https') ||
    origin.startsWith('https://') ||
    process.env.VERCEL === '1' ||
    process.env.NODE_ENV === 'production';

  // Cross-site requests (e.g. Capacitor https://localhost -> Vercel API, Electron file:// -> Vercel API)
  // require SameSite=None; Secure to allow cookie storage inside WebView/Chromium.
  const isCrossOrigin =
    Boolean(origin) &&
    (origin.startsWith('capacitor://') ||
      origin.startsWith('ionic://') ||
      origin === 'null' ||
      (Boolean(host) && !origin.endsWith(`://${host}`)));

  const sameSite: 'None' | 'Lax' = isCrossOrigin && isHttps ? 'None' : 'Lax';
  return { isHttps, sameSite };
}

/**
 * Formats an HttpOnly Set-Cookie header compatible with Web PWA, Capacitor Android, and Electron
 */
export function buildSessionCookie(req: any, rawToken: string, maxAge = SESSION_MAX_AGE_SECONDS): string {
  const { isHttps, sameSite } = resolveCookieAttributes(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    `Max-Age=${maxAge}`,
    'HttpOnly',
    `SameSite=${sameSite}`,
  ];
  if (isHttps) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

/**
 * Appends a Set-Cookie header cleanly as an array so setting multiple cookies
 * (e.g. saga_session + saga_device_id) in one response never overwrites earlier cookies.
 */
export function appendSetCookieHeader(res: any, cookieValue: string): void {
  if (!res || typeof res.setHeader !== 'function' || !cookieValue) return;
  const cookieName = cookieValue.split('=')[0];
  const existing = typeof res.getHeader === 'function' ? res.getHeader('Set-Cookie') : undefined;
  if (Array.isArray(existing)) {
    const filtered = existing.filter((entry) => typeof entry === 'string' && !entry.startsWith(`${cookieName}=`));
    res.setHeader('Set-Cookie', [...filtered, cookieValue]);
    return;
  }
  if (typeof existing === 'string' && existing.length > 0) {
    if (existing.startsWith(`${cookieName}=`)) {
      res.setHeader('Set-Cookie', cookieValue);
    } else {
      res.setHeader('Set-Cookie', [existing, cookieValue]);
    }
    return;
  }
  res.setHeader('Set-Cookie', cookieValue);
}

/**
 * Formats an expiring Set-Cookie header to clear the session cookie immediately upon logout
 */
export function buildClearSessionCookie(req: any): string {
  const { isHttps, sameSite } = resolveCookieAttributes(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'HttpOnly',
    `SameSite=${sameSite}`,
  ];
  if (isHttps) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

/**
 * Extracts raw session token from Authorization header, X-Session-Token, or HttpOnly cookie
 */
export function extractSessionToken(req: any): string | null {
  const authHeader = req?.headers?.authorization || req?.headers?.['x-session-token'];
  if (authHeader && typeof authHeader === 'string') {
    const cleaned = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (cleaned) return cleaned;
  }

  const cookies = parseCookies(req?.headers?.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken && typeof cookieToken === 'string' && cookieToken.trim().length > 0) {
    return cookieToken.trim();
  }

  return null;
}

/**
 * Computes SHA-256 hex string for a given token
 */
export function hashSessionToken(rawToken: string): string {
  if (typeof crypto !== 'undefined' && crypto && typeof (crypto as any).createHash === 'function') {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }
  return 'token_' + rawToken;
}

/**
 * Extracts and verifies the stateful session token from request headers or cookies
 */
export interface AuthenticateUserOptions {
  /** Only fetch avatar_url when caller returns full user profile (e.g. /api/auth/login?action=session) */
  includeAvatar?: boolean;
  /** Evaluate default PIN status internally on server without returning pin_hash */
  checkDefaultPin?: boolean;
}

const DEFAULT_PIN_SHA256 = '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92'; // SHA-256('123456')

function isServerDefaultPinHash(pinHash?: string | null): boolean {
  if (!pinHash || typeof pinHash !== 'string') return false;
  const trimmed = pinHash.trim();
  if (!trimmed) return false;
  return timingSafeSecretEquals(trimmed, DEFAULT_PIN_SHA256) || timingSafeSecretEquals(trimmed, '123456');
}

export const SESSION_LAST_SEEN_THROTTLE_MS = 4 * 60 * 60 * 1000; // Update last_seen_at max once per 4h to save Log Ingestion
export const SESSION_AUTH_L1_TTL_MS = 75 * 1000; // 75s warm-instance L1 cache (reduces user_sessions REST hits)
export const SESSION_AUTH_L1_MAX_ENTRIES = 200;

interface CachedSessionAuthEntry {
  auth: Extract<AuthContext, { ok: true }>;
  tokenHash: string;
  userId: string;
  sessionExpiresAtMs: number;
  cacheExpiresAtMs: number;
}

const sessionAuthL1Cache = new Map<string, CachedSessionAuthEntry>();

export function clearSessionAuthCache(): void {
  sessionAuthL1Cache.clear();
}

export function invalidateSessionAuthCache(filter?: { tokenHash?: string; userId?: string }): void {
  if (!filter || (!filter.tokenHash && !filter.userId)) {
    sessionAuthL1Cache.clear();
    return;
  }
  for (const [key, entry] of sessionAuthL1Cache.entries()) {
    if (
      (filter.tokenHash && entry.tokenHash === filter.tokenHash) ||
      (filter.userId && entry.userId === filter.userId)
    ) {
      sessionAuthL1Cache.delete(key);
    }
  }
}

export function getSessionAuthCacheSize(): number {
  return sessionAuthL1Cache.size;
}

export async function authenticateUser(req: any, options?: AuthenticateUserOptions): Promise<AuthContext> {
  const includeAvatar = options?.includeAvatar === true;
  const checkDefaultPin = options?.checkDefaultPin === true;
  const pinCol = checkDefaultPin ? ', pin_hash' : '';
  const userSelectWithPin =
    (includeAvatar
      ? 'id, nip, full_name, role, position, account_status, avatar_url, phone_number, must_change_pin'
      : 'id, nip, full_name, role, position, account_status, phone_number, must_change_pin') + pinCol;
  const userSelectBase =
    (includeAvatar
      ? 'id, nip, full_name, role, position, account_status, avatar_url, phone_number'
      : 'id, nip, full_name, role, position, account_status, phone_number') + pinCol;
  const rawToken = extractSessionToken(req);
  if (!rawToken) {
    return {
      ok: false,
      status: 401,
      errorCode: 'AUTH_SESSION_MISSING',
      errorMessage: 'Sesi login tidak ditemukan. Harap sertakan Authorization Bearer token.',
    };
  }

  // Dukung token stateful DB (saga_sess_) dan token transisi terverifikasi HMAC server (saga_tok_)
  if (!rawToken.startsWith('saga_sess_') && !rawToken.startsWith('saga_tok_')) {
    return {
      ok: false,
      status: 401,
      errorCode: 'AUTH_SESSION_INVALID',
      errorMessage: 'Format token tidak valid atau bukan sesi server-verifiable.',
    };
  }

  if (rawToken.startsWith('saga_tok_')) {
    const hmacRes = verifyHmacSessionToken(rawToken);
    if (!hmacRes.valid) {
      return {
        ok: false,
        status: 401,
        errorCode: hmacRes.expired ? 'AUTH_SESSION_EXPIRED' : 'AUTH_SESSION_INVALID',
        errorMessage: hmacRes.expired
          ? 'Masa berlaku sesi telah habis. Silakan login kembali.'
          : 'Token sesi HMAC tidak valid atau telah dimanipulasi.',
      };
    }

    try {
      let userQuery = await serverSupabase
        .from('users')
        .select(userSelectWithPin)
        .eq('id', hmacRes.sub)
        .maybeSingle();

      if (userQuery.error && String(userQuery.error.message || '').includes('must_change_pin')) {
        userQuery = await serverSupabase
          .from('users')
          .select(userSelectBase)
          .eq('id', hmacRes.sub)
          .maybeSingle();
      }

      const user = userQuery.data;
      if (!user || user.account_status !== 'ACTIVE') {
        return {
          ok: false,
          status: 401,
          errorCode: 'AUTH_USER_INACTIVE',
          errorMessage: 'Akun Anda sedang terblokir atau tidak aktif. Hubungi Admin Sekolah.',
        };
      }

      return {
        ok: true,
        userId: user.id,
        user: {
          id: user.id,
          nip: user.nip ?? null,
          full_name: user.full_name,
          role: user.role,
          position: user.position ?? null,
          avatar_url: user.avatar_url ?? null,
          phone_number: user.phone_number ?? null,
          must_change_pin:
            Boolean(user.must_change_pin) || (checkDefaultPin && isServerDefaultPinHash((user as any).pin_hash)),
        },
        role: user.role,
        sessionId: `hmac_${hmacRes.jti}`,
      };
    } catch {
      return {
        ok: false,
        status: 500,
        errorCode: 'AUTH_SESSION_INVALID',
        errorMessage: 'Terjadi kendala saat memvalidasi sesi pengguna.',
      };
    }
  }

  const tokenHash = hashSessionToken(rawToken);
  const cacheKey = `${tokenHash}::${includeAvatar ? '1' : '0'}::${checkDefaultPin ? '1' : '0'}`;
  const nowCheckMs = Date.now();
  const cachedAuth = sessionAuthL1Cache.get(cacheKey);
  if (cachedAuth) {
    if (nowCheckMs < cachedAuth.cacheExpiresAtMs && nowCheckMs < cachedAuth.sessionExpiresAtMs) {
      // Refresh LRU position
      sessionAuthL1Cache.delete(cacheKey);
      sessionAuthL1Cache.set(cacheKey, cachedAuth);
      return cachedAuth.auth;
    }
    sessionAuthL1Cache.delete(cacheKey);
  }

  try {
    let { data: session, error } = await serverSupabase
      .from('user_sessions')
      .select(`id, user_id, device_uuid, expires_at, revoked_at, last_seen_at, users:user_id(${userSelectWithPin})`)
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (error || !session) {
      const { data: directSess } = await serverSupabase
        .from('user_sessions')
        .select('id, user_id, device_uuid, expires_at, revoked_at, last_seen_at')
        .eq('token_hash', tokenHash)
        .maybeSingle();
      if (directSess) {
        session = directSess;
      }
    }

    if (!session) {
      return {
        ok: false,
        status: 401,
        errorCode: 'AUTH_SESSION_INVALID',
        errorMessage: 'Sesi tidak sah atau tidak ditemukan di database.',
      };
    }

    if (session.revoked_at) {
      return {
        ok: false,
        status: 401,
        errorCode: 'AUTH_SESSION_REVOKED',
        errorMessage: 'Sesi telah diakhiri (logout) dan tidak dapat digunakan kembali.',
      };
    }

    const now = new Date();
    if (new Date(session.expires_at) <= now) {
      return {
        ok: false,
        status: 401,
        errorCode: 'AUTH_SESSION_EXPIRED',
        errorMessage: 'Masa berlaku sesi telah habis. Silakan login kembali.',
      };
    }

    let user = Array.isArray(session.users) ? session.users[0] : session.users;
    if (!user && session.user_id) {
      let userQuery = await serverSupabase
        .from('users')
        .select(userSelectWithPin)
        .eq('id', session.user_id)
        .maybeSingle();

      // Schema resilience if must_change_pin column not yet migrated
      if (userQuery.error && String(userQuery.error.message || '').includes('must_change_pin')) {
        userQuery = await serverSupabase
          .from('users')
          .select(userSelectBase)
          .eq('id', session.user_id)
          .maybeSingle();
      }
      if (userQuery.data) {
        user = userQuery.data;
      }
    }

    if (!user) {
      return {
        ok: false,
        status: 401,
        errorCode: 'AUTH_USER_INACTIVE',
        errorMessage: 'Data pengguna terkait sesi ini tidak ditemukan.',
      };
    }

    if (user.account_status !== 'ACTIVE') {
      return {
        ok: false,
        status: 401,
        errorCode: 'AUTH_USER_INACTIVE',
        errorMessage: 'Akun Anda sedang terblokir atau tidak aktif. Hubungi Admin Sekolah.',
      };
    }

    // Perbarui last_seen_at maksimal sekali per 30 menit (hemat Supabase Log Ingestion & write IOPS)
    const lastSeenMs = session.last_seen_at ? new Date(session.last_seen_at).getTime() : 0;
    const shouldTouchLastSeen =
      !lastSeenMs || Number.isNaN(lastSeenMs) || now.getTime() - lastSeenMs >= SESSION_LAST_SEEN_THROTTLE_MS;
    if (shouldTouchLastSeen) {
      try {
        Promise.resolve(
          serverSupabase
            .from('user_sessions')
            .update({ last_seen_at: now.toISOString() })
            .eq('id', session.id)
        ).catch(() => {});
      } catch {
        // ignore background update error
      }
    }

    const resolvedAuth: Extract<AuthContext, { ok: true }> = {
      ok: true,
      userId: user.id,
      user: {
        id: user.id,
        nip: user.nip ?? null,
        full_name: user.full_name,
        role: user.role,
        position: user.position ?? null,
        avatar_url: user.avatar_url ?? null,
        phone_number: user.phone_number ?? null,
        must_change_pin:
          Boolean(user.must_change_pin) || (checkDefaultPin && isServerDefaultPinHash((user as any).pin_hash)),
      },
      role: user.role,
      sessionId: session.id,
    };

    const sessionExpMs = new Date(session.expires_at).getTime();
    if (Number.isFinite(sessionExpMs) && sessionExpMs > now.getTime()) {
      if (sessionAuthL1Cache.size >= SESSION_AUTH_L1_MAX_ENTRIES) {
        const oldestKey = sessionAuthL1Cache.keys().next().value;
        if (oldestKey) sessionAuthL1Cache.delete(oldestKey);
      }
      sessionAuthL1Cache.set(cacheKey, {
        auth: resolvedAuth,
        tokenHash,
        userId: user.id,
        sessionExpiresAtMs: sessionExpMs,
        cacheExpiresAtMs: Math.min(sessionExpMs, now.getTime() + SESSION_AUTH_L1_TTL_MS),
      });
    }

    return resolvedAuth;
  } catch {
    return {
      ok: false,
      status: 500,
      errorCode: 'AUTH_SESSION_INVALID',
      errorMessage: 'Terjadi kendala saat memvalidasi sesi pengguna.',
    };
  }
}
