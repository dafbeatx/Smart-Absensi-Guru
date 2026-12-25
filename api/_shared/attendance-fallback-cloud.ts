// api/_shared/attendance-fallback-cloud.ts
// Shared server proxy for Dynamic School Attendance Codes (SCHOOL_CODE) & Attendance Fallbacks.
// Enforces Zero-Anon RLS (service_role), RBAC (ADMIN/OPERATOR/KEPSEK issue/revoke),
// persistent brute-force rate limit (max 5 failed attempts), Holiday guard,
// Jakarta WIB time windows, and strict 1 Akun = 1 HP device binding.
// Kept inside api/_shared/ so active Vercel serverless functions stay <= 12.

import crypto from 'node:crypto';
import {
  serverSupabase,
  getServerHmacSecret,
  timingSafeSecretEquals,
  type AuthSuccessContext,
} from './session-auth.js';
import {
  evaluateUserDeviceBinding,
  readVerifiedDeviceCookie,
  type DeviceStatusEvaluation,
} from './device-binding.js';

export type SchoolCodeSessionType = 'DAILY' | 'MORNING' | 'CHECKOUT';

export interface SchoolAttendanceCodeResponse {
  id: string;
  code?: string;
  session_type: SchoolCodeSessionType;
  valid_date: string;
  expires_at: string;
  is_active: boolean;
  created_by_name?: string;
  notes?: string | null;
  created_at?: string;
}

export interface AttendanceFallbackTestDeps {
  now?: Date;
  deviceEvaluator?: (params: {
    userId: string;
    userFullName?: string | null;
    deviceUuid: unknown;
    cookieDeviceUuid?: unknown;
    userAgent?: string;
    forAttendance?: boolean;
    autoBind?: boolean;
  }) => Promise<DeviceStatusEvaluation>;
}

const CODE_MANAGER_ROLES = new Set(['ADMIN', 'SUPERADMIN', 'OPERATOR', 'KEPSEK']);
const STAFF_ROLES = new Set(['ADMIN', 'SUPERADMIN', 'OPERATOR', 'KEPSEK', 'GURU']);
const SAFE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_FAILED_CODE_ATTEMPTS = 5;
const RATE_LIMIT_LOCKOUT_MS = 15 * 60 * 1000;

const CODE_SELECT_COLS =
  'id, code_value, code_hash, session_type, valid_date, expires_at, is_active, notes, created_by, created_by_name, revoked_at, created_at';

function normalizeRole(role?: string | null): string {
  return String(role || '').trim().toUpperCase();
}

function isCodeManagerRole(auth: AuthSuccessContext): boolean {
  return CODE_MANAGER_ROLES.has(normalizeRole(auth.user?.role || auth.role));
}

function isStaffRole(auth: AuthSuccessContext): boolean {
  return STAFF_ROLES.has(normalizeRole(auth.user?.role || auth.role));
}

function getJakartaNowParts(referenceDate: Date = new Date()): {
  todayWib: string;
  hhMmSs: string;
  hhMm: string;
  dayOfWeek: number;
  nowMs: number;
  nowIso: string;
} {
  const nowMs = referenceDate.getTime();
  let todayWib = '';
  let hhMmSs = '07:00:00';

  try {
    todayWib = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(referenceDate);

    hhMmSs = referenceDate
      .toLocaleTimeString('en-GB', {
        timeZone: 'Asia/Jakarta',
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
      .slice(0, 8);
  } catch {
    const wib = new Date(nowMs + 7 * 3600 * 1000);
    todayWib = wib.toISOString().slice(0, 10);
    hhMmSs = wib.toISOString().slice(11, 19);
  }

  const [y, m, d] = todayWib.split('-').map(Number);
  const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();

  return {
    todayWib,
    hhMmSs,
    hhMm: hhMmSs.slice(0, 5),
    dayOfWeek,
    nowMs,
    nowIso: referenceDate.toISOString(),
  };
}

function timeToMinutes(hhMm: string): number {
  const [hStr, mStr] = String(hhMm || '00:00').slice(0, 5).split(':');
  const h = parseInt(hStr || '0', 10);
  const m = parseInt(mStr || '0', 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function formatTimeShort(timeStr?: string | null): string {
  if (!timeStr) return '00:00';
  return String(timeStr).trim().slice(0, 5);
}

function isMissingSchemaTableError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('school_attendance_codes') && (msg.includes('does not exist') || msg.includes('schema cache'))
  );
}

function isMissingHolidayRangeColsError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    (msg.includes('end_date') && (msg.includes('schema cache') || msg.includes('column') || msg.includes('does not exist'))) ||
    (msg.includes('allow_attendance') && (msg.includes('schema cache') || msg.includes('column') || msg.includes('does not exist')))
  );
}

function isHolidayEntryOffDay(h: any): boolean {
  if (!h) return false;
  if (h.category_type === 'SCHEDULE' || h.is_holiday === false) return false;
  if (
    h.is_holiday === undefined &&
    ['RAPAT', 'UJIAN', 'UPACARA', 'WORKSHOP', 'OTHER'].includes(String(h.type || '').toUpperCase())
  ) {
    return false;
  }
  return true;
}

function isHolidayRangeMatch(h: any, dateStr: string): boolean {
  if (!h?.date || !dateStr) return false;
  const start = String(h.date).trim().slice(0, 10);
  const rawEnd = h.end_date ? String(h.end_date).trim().slice(0, 10) : '';
  const end = rawEnd && rawEnd >= start ? rawEnd : start;
  return start <= dateStr && dateStr <= end;
}

function isAutoCheckInRecord(rec: any): boolean {
  if (!rec) return false;
  const notes = String(rec.notes || '').toLowerCase();
  const vMethod = String(rec.verification_method || '').toUpperCase();
  const aSource = String(rec.attendance_source || '').toUpperCase();
  return (
    vMethod === 'SYSTEM_AUTO' ||
    aSource === 'SYSTEM_AUTO' ||
    notes.includes('auto absen') ||
    notes.includes('presensi masuk otomatis sistem')
  );
}

function isAutoCheckOutRecord(rec: any): boolean {
  if (!rec || !rec.check_out_time) return false;
  const notes = String(rec.notes || '').toLowerCase();
  return notes.includes('auto pulang') || notes.includes('presensi pulang otomatis sistem');
}

export function generateRandomSchoolCode(length: number = 6): string {
  const cleanLen = Math.max(6, Math.min(8, Math.round(length)));
  let out = '';
  for (let i = 0; i < cleanLen; i++) {
    out += SAFE_CODE_ALPHABET[crypto.randomInt(0, SAFE_CODE_ALPHABET.length)];
  }
  return out;
}

export function normalizeSchoolCodeInput(raw: unknown): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
}

export function hashSchoolCode(normalizedCode: string, validDate: string): string {
  const secret = getServerHmacSecret() || 'saga-dev-school-code-pepper';
  return crypto
    .createHmac('sha256', secret)
    .update(`${validDate}:${normalizedCode}`)
    .digest('hex');
}

function mapCodeResponse(
  row: any,
  includePlainCode: boolean
): SchoolAttendanceCodeResponse {
  return {
    id: String(row.id),
    ...(includePlainCode && row.code_value ? { code: String(row.code_value) } : {}),
    session_type: (row.session_type as SchoolCodeSessionType) || 'DAILY',
    valid_date: String(row.valid_date),
    expires_at: String(row.expires_at),
    is_active: Boolean(row.is_active),
    created_by_name: row.created_by_name ? String(row.created_by_name) : undefined,
    notes: row.notes ?? null,
    created_at: row.created_at ? String(row.created_at) : undefined,
  };
}

async function fetchActiveCodeForDate(todayWib: string, nowIso: string) {
  return await serverSupabase
    .from('school_attendance_codes')
    .select(CODE_SELECT_COLS)
    .eq('valid_date', todayWib)
    .eq('is_active', true)
    .is('revoked_at', null)
    .gt('expires_at', nowIso)
    .order('created_at', { ascending: false })
    .limit(1);
}

async function fetchHolidaysForGuard(todayWib: string): Promise<any[]> {
  const primary = await serverSupabase
    .from('holidays')
    .select('id, date, end_date, name, type, category_type, is_holiday, allow_attendance')
    .lte('date', todayWib);

  if (!primary.error) {
    return Array.isArray(primary.data) ? primary.data : [];
  }

  if (isMissingHolidayRangeColsError(primary.error)) {
    const fallback = await serverSupabase
      .from('holidays')
      .select('id, date, name, type, category_type, is_holiday')
      .eq('date', todayWib);
    return Array.isArray(fallback.data) ? fallback.data : [];
  }

  return [];
}

/**
 * GET ?action=school_code_status
 * Returns active code status. Plain code string is STRICTLY omitted for GURU role.
 */
export async function handleGetSchoolCodeStatus(
  _req: any,
  auth: AuthSuccessContext,
  deps?: AttendanceFallbackTestDeps
) {
  if (!isStaffRole(auth)) {
    return {
      status: 403,
      body: { success: false, errorCode: 'AUTH_FORBIDDEN', errorMessage: 'Akses ditolak.' },
    };
  }

  const { todayWib, nowIso } = getJakartaNowParts(deps?.now);
  const { data, error } = await fetchActiveCodeForDate(todayWib, nowIso);

  if (error) {
    if (isMissingSchemaTableError(error)) {
      return {
        status: 200,
        body: {
          success: true,
          data: {
            hasActiveCode: false,
            activeCode: null,
            serverDateWib: todayWib,
          },
        },
      };
    }
    return {
      status: 500,
      body: {
        success: false,
        errorCode: 'INTERNAL_SERVER_ERROR',
        errorMessage: 'Gagal memeriksa status kode presensi sekolah.',
      },
    };
  }

  const activeRow = Array.isArray(data) && data.length > 0 ? data[0] : null;
  const includePlainCode = isCodeManagerRole(auth);

  return {
    status: 200,
    body: {
      success: true,
      data: {
        hasActiveCode: Boolean(activeRow),
        activeCode: activeRow ? mapCodeResponse(activeRow, includePlainCode) : null,
        serverDateWib: todayWib,
      },
    },
  };
}

/**
 * POST ?action=school_code_issue
 * RBAC: ADMIN / SUPERADMIN / OPERATOR / KEPSEK only.
 * Revokes prior active codes for today and issues a fresh 6-char code.
 */
export async function handleIssueSchoolCode(
  req: any,
  auth: AuthSuccessContext,
  deps?: AttendanceFallbackTestDeps
) {
  if (!isCodeManagerRole(auth)) {
    return {
      status: 403,
      body: {
        success: false,
        errorCode: 'AUTH_FORBIDDEN',
        errorMessage: 'Hanya Admin, Operator, atau Kepala Sekolah yang berwenang menerbitkan Kode Presensi Sekolah.',
      },
    };
  }

  const body = req.body || {};
  const rawSession = String(body.session_type || 'DAILY').trim().toUpperCase();
  const sessionType: SchoolCodeSessionType =
    rawSession === 'MORNING' || rawSession === 'CHECKOUT' ? rawSession : 'DAILY';
  const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 160) : null;

  const { todayWib, hhMm, nowMs, nowIso } = getJakartaNowParts(deps?.now);
  let expiresAtIso = `${todayWib}T23:59:59+07:00`;

  const durationMinutes =
    typeof body.duration_minutes === 'number' && Number.isFinite(body.duration_minutes)
      ? Math.max(15, Math.min(720, Math.round(body.duration_minutes)))
      : null;

  if (durationMinutes !== null) {
    expiresAtIso = new Date(nowMs + durationMinutes * 60_000).toISOString();
  } else if (sessionType === 'MORNING') {
    if (timeToMinutes(hhMm) < 12 * 60) {
      expiresAtIso = `${todayWib}T11:59:59+07:00`;
    } else {
      expiresAtIso = new Date(nowMs + 120 * 60_000).toISOString();
    }
  }

  // Revoke any existing active codes for today before inserting the rotated one
  const revokeRes = await serverSupabase
    .from('school_attendance_codes')
    .update({
      is_active: false,
      revoked_at: nowIso,
      revoked_by: auth.userId,
    })
    .eq('valid_date', todayWib)
    .eq('is_active', true);

  if (revokeRes.error && isMissingSchemaTableError(revokeRes.error)) {
    return {
      status: 503,
      body: {
        success: false,
        errorCode: 'SCHEMA_MIGRATION_REQUIRED',
        errorMessage: 'Tabel Kode Presensi Sekolah belum dibuat di database. Jalankan migrasi sql/88A di Supabase terlebih dahulu.',
      },
    };
  }

  const plainCode = generateRandomSchoolCode(6);
  const codeHash = hashSchoolCode(plainCode, todayWib);
  const newId =
    typeof crypto.randomUUID === 'function'
      ? `scd_${crypto.randomUUID()}`
      : `scd_${Date.now()}_${crypto.randomInt(1000, 9999)}`;

  const insertPayload = {
    id: newId,
    code_value: plainCode,
    code_hash: codeHash,
    session_type: sessionType,
    valid_date: todayWib,
    expires_at: expiresAtIso,
    is_active: true,
    notes,
    created_by: auth.userId,
    created_by_name: auth.user?.full_name || 'Pimpinan / Operator',
    created_at: nowIso,
  };

  const { data, error } = await serverSupabase
    .from('school_attendance_codes')
    .insert([insertPayload])
    .select(CODE_SELECT_COLS)
    .single();

  if (error) {
    if (isMissingSchemaTableError(error)) {
      return {
        status: 503,
        body: {
          success: false,
          errorCode: 'SCHEMA_MIGRATION_REQUIRED',
          errorMessage: 'Tabel Kode Presensi Sekolah belum dibuat di database. Jalankan migrasi sql/88A di Supabase terlebih dahulu.',
        },
      };
    }
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: error.message || 'Gagal menerbitkan Kode Presensi Sekolah.',
      },
    };
  }

  return {
    status: 201,
    body: {
      success: true,
      data: mapCodeResponse(data || insertPayload, true),
    },
  };
}

/**
 * POST ?action=school_code_revoke
 * RBAC: ADMIN / SUPERADMIN / OPERATOR / KEPSEK only.
 */
export async function handleRevokeSchoolCode(
  req: any,
  auth: AuthSuccessContext,
  deps?: AttendanceFallbackTestDeps
) {
  if (!isCodeManagerRole(auth)) {
    return {
      status: 403,
      body: {
        success: false,
        errorCode: 'AUTH_FORBIDDEN',
        errorMessage: 'Hanya Admin, Operator, atau Kepala Sekolah yang berwenang mencabut Kode Presensi Sekolah.',
      },
    };
  }

  const body = req.body || {};
  const targetId = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : null;
  const { todayWib, nowIso } = getJakartaNowParts(deps?.now);

  let query = serverSupabase
    .from('school_attendance_codes')
    .update({
      is_active: false,
      revoked_at: nowIso,
      revoked_by: auth.userId,
    })
    .eq('is_active', true);

  query = targetId ? query.eq('id', targetId) : query.eq('valid_date', todayWib);
  const { error } = await query;

  if (error) {
    if (isMissingSchemaTableError(error)) {
      return {
        status: 503,
        body: {
          success: false,
          errorCode: 'SCHEMA_MIGRATION_REQUIRED',
          errorMessage: 'Tabel Kode Presensi Sekolah belum dibuat di database.',
        },
      };
    }
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: error.message || 'Gagal mencabut kode presensi.',
      },
    };
  }

  return {
    status: 200,
    body: { success: true, message: 'Kode presensi sekolah berhasil dicabut.' },
  };
}

async function recordFailedCodeAttempt(
  userId: string,
  attemptDate: string,
  previousAttempts: number,
  nowMs: number
): Promise<{ failedAttempts: number; lockedUntil: string | null }> {
  const nextAttempts = previousAttempts + 1;
  const lockedUntil =
    nextAttempts >= MAX_FAILED_CODE_ATTEMPTS
      ? new Date(nowMs + RATE_LIMIT_LOCKOUT_MS).toISOString()
      : null;

  try {
    await serverSupabase.from('school_attendance_code_attempts').upsert(
      {
        user_id: userId,
        attempt_date: attemptDate,
        failed_attempts: nextAttempts,
        locked_until: lockedUntil,
        last_attempt_at: new Date(nowMs).toISOString(),
      },
      { onConflict: 'user_id,attempt_date' }
    );
  } catch {
    // Non-fatal if attempts tracking fails on local stub
  }

  return { failedAttempts: nextAttempts, lockedUntil };
}

/**
 * POST ?action=school_code_submit
 * Authenticated teacher submits dynamic School Code.
 * Enforces: rate-limit (max 5 failed attempts), 1 Akun = 1 HP device binding,
 * holiday lock (blocks CHECK_IN on holiday unless allow_attendance=true, allows CHECK_OUT if already checked in),
 * Jakarta WIB work time windows, and transparent audit trail verification_method='SCHOOL_CODE'.
 */
export async function handleSubmitSchoolCode(
  req: any,
  auth: AuthSuccessContext,
  deps?: AttendanceFallbackTestDeps
) {
  if (!isStaffRole(auth)) {
    return {
      status: 403,
      body: { success: false, errorCode: 'AUTH_FORBIDDEN', errorMessage: 'Akses ditolak.' },
    };
  }

  const body = req.body || {};
  const normalizedCode = normalizeSchoolCodeInput(body.code);
  if (normalizedCode.length < 4 || normalizedCode.length > 12) {
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'INVALID_SCHOOL_CODE',
        errorMessage: 'Masukkan Kode Presensi Sekolah yang valid (minimal 4 karakter).',
      },
    };
  }

  const { todayWib, hhMmSs, hhMm, dayOfWeek, nowMs, nowIso } = getJakartaNowParts(deps?.now);
  const currentMin = timeToMinutes(hhMm);

  // 1. Check persistent brute-force rate limit first
  let priorFailedAttempts = 0;
  try {
    const attemptRes = await serverSupabase
      .from('school_attendance_code_attempts')
      .select('user_id, attempt_date, failed_attempts, locked_until')
      .eq('user_id', auth.userId)
      .eq('attempt_date', todayWib)
      .maybeSingle();

    const attemptRow: any = attemptRes?.data || null;
    if (attemptRow) {
      priorFailedAttempts = Number(attemptRow.failed_attempts || 0);
      if (attemptRow.locked_until) {
        const lockedMs = new Date(attemptRow.locked_until).getTime();
        if (Number.isFinite(lockedMs) && lockedMs > nowMs) {
          const remainMin = Math.max(1, Math.ceil((lockedMs - nowMs) / 60_000));
          return {
            status: 429,
            body: {
              success: false,
              errorCode: 'RATE_LIMITED',
              errorMessage: `Absensi Ditolak! Terlalu banyak percobaan kode salah (maksimal ${MAX_FAILED_CODE_ATTEMPTS} kali). Silakan tunggu ${remainMin} menit atau hubungi Operator sekolah.`,
            },
          };
        }
        // Lock window expired; reset baseline for fresh attempts
        priorFailedAttempts = 0;
      }
    }
  } catch {
    // Graceful continue if rate-limit table query skipped in local mock
  }

  // 2. Enforce 1 Akun = 1 HP device binding
  const evaluateDevice = deps?.deviceEvaluator || evaluateUserDeviceBinding;
  const deviceCheck = await evaluateDevice({
    userId: auth.userId,
    userFullName: auth.user?.full_name,
    deviceUuid: body.device_uuid,
    cookieDeviceUuid: readVerifiedDeviceCookie(req),
    userAgent: typeof req?.headers?.['user-agent'] === 'string' ? req.headers['user-agent'] : '',
    forAttendance: true,
    autoBind: false,
  });

  if (deviceCheck.status !== 'ACTIVE') {
    return {
      status: 403,
      body: {
        success: false,
        errorCode: 'DEVICE_BINDING_ERROR',
        errorMessage: `Absensi Ditolak! ${deviceCheck.message}`,
      },
    };
  }

  // 3. Look up active unexpired code for today WIB
  const codeQuery = await fetchActiveCodeForDate(todayWib, nowIso);
  if (codeQuery.error) {
    if (isMissingSchemaTableError(codeQuery.error)) {
      return {
        status: 503,
        body: {
          success: false,
          errorCode: 'SCHEMA_MIGRATION_REQUIRED',
          errorMessage: 'Tabel Kode Presensi Sekolah belum siap di database. Hubungi Admin untuk menjalankan migrasi SQL 88A.',
        },
      };
    }
    return {
      status: 500,
      body: {
        success: false,
        errorCode: 'INTERNAL_SERVER_ERROR',
        errorMessage: 'Gagal memvalidasi kode presensi di server.',
      },
    };
  }

  const activeCodeRow: any = Array.isArray(codeQuery.data) && codeQuery.data.length > 0 ? codeQuery.data[0] : null;
  if (!activeCodeRow) {
    const attemptUpdate = await recordFailedCodeAttempt(auth.userId, todayWib, priorFailedAttempts, nowMs);
    if (attemptUpdate.lockedUntil) {
      return {
        status: 429,
        body: {
          success: false,
          errorCode: 'RATE_LIMITED',
          errorMessage: 'Terlalu banyak percobaan kode tidak valid. Akun dikunci sementara 15 menit untuk input kode.',
        },
      };
    }
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'INVALID_SCHOOL_CODE',
        errorMessage: 'Kode Presensi Sekolah belum diterbitkan atau sudah kedaluwarsa. Minta kode terbaru kepada Admin/Operator.',
      },
    };
  }

  const submittedHash = hashSchoolCode(normalizedCode, String(activeCodeRow.valid_date));
  const storedHash = String(activeCodeRow.code_hash || '');
  const storedPlain = normalizeSchoolCodeInput(activeCodeRow.code_value);
  const hashMatches =
    storedHash.length === submittedHash.length
      ? timingSafeSecretEquals(submittedHash, storedHash)
      : false;
  const isCodeValid = hashMatches && timingSafeSecretEquals(normalizedCode, storedPlain);

  if (!isCodeValid) {
    const attemptUpdate = await recordFailedCodeAttempt(auth.userId, todayWib, priorFailedAttempts, nowMs);
    const remaining = Math.max(0, MAX_FAILED_CODE_ATTEMPTS - attemptUpdate.failedAttempts);
    if (attemptUpdate.lockedUntil || remaining === 0) {
      return {
        status: 429,
        body: {
          success: false,
          errorCode: 'RATE_LIMITED',
          errorMessage: 'Kode salah 5 kali berturut-turut. Input kode dikunci selama 15 menit demi keamanan.',
        },
      };
    }
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'INVALID_SCHOOL_CODE',
        errorMessage: `Kode Presensi Sekolah tidak cocok. Sisa percobaan hari ini: ${remaining} kali.`,
      },
    };
  }

  // 4. Load attendance settings & existing attendance record for today
  const settingsMap: Record<string, string> = {};
  try {
    const settingsRes = await serverSupabase
      .from('system_settings')
      .select('key, value')
      .in('key', [
        'work_checkin_start',
        'work_checkin_end',
        'work_checkout_start',
        'friday_checkout_start',
        'auto_attendance_allow_override_scan',
      ]);
    for (const row of settingsRes.data || []) {
      if (row?.key) settingsMap[String(row.key)] = String(row.value ?? '');
    }
  } catch {
    // defaults apply
  }

  const checkinStart = (settingsMap.work_checkin_start || '06:00').slice(0, 5);
  const checkinEnd = (settingsMap.work_checkin_end || '07:30').slice(0, 5);
  const workCheckoutStart = (settingsMap.work_checkout_start || '12:00').slice(0, 5);
  const fridayCheckoutStart = (settingsMap.friday_checkout_start || '10:00').slice(0, 5);
  const allowOverrideScan = settingsMap.auto_attendance_allow_override_scan !== 'false';
  const isFriday = dayOfWeek === 5;
  const targetCheckoutStart = isFriday ? fridayCheckoutStart : workCheckoutStart;
  const cinStartMin = timeToMinutes(checkinStart);
  const coutStartMin = timeToMinutes(targetCheckoutStart);
  const cinEndMin = timeToMinutes(checkinEnd);

  const existingRes = await serverSupabase
    .from('attendance')
    .select('id, user_id, date, status, check_in_time, check_out_time, verification_method, attendance_source, notes, created_at')
    .eq('date', todayWib)
    .eq('user_id', auth.userId)
    .order('created_at', { ascending: false })
    .limit(1);

  const existing: any = Array.isArray(existingRes.data) ? existingRes.data[0] || null : null;
  const existingIsAutoCheckIn = isAutoCheckInRecord(existing);
  const existingIsAutoCheckOut = isAutoCheckOutRecord(existing);
  const hasExistingGenuineCheckIn = Boolean(existing?.check_in_time && !existingIsAutoCheckIn);

  // 5. Enforce Holiday Guard for new CHECK_IN (allows CHECK_OUT if already genuinely checked in)
  if (!hasExistingGenuineCheckIn) {
    const holidays = await fetchHolidaysForGuard(todayWib);
    const matchingAll = holidays.filter((h) => isHolidayRangeMatch(h, todayWib));
    const hasOpenOverride = matchingAll.some((h) => h.allow_attendance === true);
    const matchingHolidays = matchingAll.filter((h) => isHolidayEntryOffDay(h));
    if (!hasOpenOverride && matchingHolidays.length > 0) {
      return {
        status: 403,
        body: {
          success: false,
          errorCode: 'HOLIDAY_ATTENDANCE_BLOCKED',
          errorMessage: `Absensi Ditolak! Hari ini adalah Hari Libur: ${matchingHolidays[0].name}. Presensi diliburkan. (Kode: HOLIDAY_ATTENDANCE_BLOCKED)`,
        },
      };
    }
  }

  // 6. Enforce Jakarta WIB Attendance Time Window
  const canOverrideAutoIn = Boolean(existingIsAutoCheckIn && allowOverrideScan && currentMin < coutStartMin);
  let targetAction: 'CHECK_IN' | 'CHECK_OUT' = 'CHECK_IN';

  if (!existing?.check_in_time || canOverrideAutoIn) {
    if (currentMin < cinStartMin) {
      return {
        status: 400,
        body: {
          success: false,
          errorCode: 'BEFORE_CHECKIN_START',
          errorMessage: `Absensi Ditolak! Presensi masuk baru dibuka mulai pukul ${checkinStart} WIB.`,
        },
      };
    }
    targetAction = 'CHECK_IN';
  } else if (existing.check_out_time && !(existingIsAutoCheckOut && allowOverrideScan)) {
    return {
      status: 200,
      body: {
        success: true,
        data: {
          attendance_id: String(existing.id),
          status: String(existing.status || 'HADIR'),
          timestamp: `${formatTimeShort(existing.check_out_time)} WIB (Sudah Lengkap)`,
          distance_meters: 0,
          geofence_verified: true,
          attendance_action: 'ALREADY_COMPLETED',
        },
      },
    };
  } else {
    if (currentMin < coutStartMin) {
      const formattedIn = formatTimeShort(existing.check_in_time);
      const dayLabel = isFriday ? "hari Jum'at" : 'hari ini';
      return {
        status: 400,
        body: {
          success: false,
          errorCode: 'CHECKOUT_TOO_EARLY',
          errorMessage: `Absensi Ditolak! Anda sudah absen masuk pada pukul ${formattedIn} WIB. Presensi pulang ${dayLabel} dibuka mulai pukul ${targetCheckoutStart} WIB.`,
        },
      };
    }
    targetAction = 'CHECK_OUT';
  }

  // 7. Enforce session_type restriction (MORNING vs CHECKOUT vs DAILY)
  const codeSessionType = String(activeCodeRow.session_type || 'DAILY').toUpperCase();
  if (codeSessionType === 'MORNING' && targetAction === 'CHECK_OUT') {
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'INVALID_SCHOOL_CODE',
        errorMessage: 'Kode presensi sesi pagi hanya berlaku untuk presensi masuk. Minta Kode Sesi Pulang atau Harian dari Operator.',
      },
    };
  }
  if (codeSessionType === 'CHECKOUT' && targetAction === 'CHECK_IN') {
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'INVALID_SCHOOL_CODE',
        errorMessage: 'Kode presensi sesi pulang hanya berlaku untuk presensi pulang.',
      },
    };
  }

  // Optional GPS coordinates (recorded cleanly if provided, not blocking when indoor GPS fails)
  const optLat =
    typeof body.user_lat === 'number' && Number.isFinite(body.user_lat) && Math.abs(body.user_lat) <= 90 && body.user_lat !== 0
      ? body.user_lat
      : null;
  const optLng =
    typeof body.user_lng === 'number' && Number.isFinite(body.user_lng) && Math.abs(body.user_lng) <= 180 && body.user_lng !== 0
      ? body.user_lng
      : null;

  const auditTag = `Kode Presensi Sekolah (${String(activeCodeRow.id).slice(-6)}) pada ${hhMm} WIB`;
  const attId = existing?.id ? String(existing.id) : `att_${auth.userId}_${todayWib}`;

  let finalStatus = 'HADIR';
  let displayTimestamp = `${hhMm} WIB (Kode Sekolah)`;

  if (targetAction === 'CHECK_OUT' && existing) {
    finalStatus = String(existing.status || 'HADIR');
    displayTimestamp = `${hhMm} WIB (Absen Pulang • Kode Sekolah)`;

    const resolvedVMethod = existingIsAutoCheckIn
      ? 'SCHOOL_CODE'
      : String(existing.verification_method || 'SCHOOL_CODE');
    const resolvedASource = existingIsAutoCheckIn
      ? 'SCHOOL_CODE'
      : String(existing.attendance_source || 'SCHOOL_CODE');

    const prevNotes = String(existing.notes || '')
      .replace(/\s*•?\s*Auto Pulang \([^)]*\)/gi, '')
      .trim();

    const updatePayload: Record<string, unknown> = {
      check_out_time: hhMmSs,
      verification_method: resolvedVMethod,
      attendance_source: resolvedASource,
      notes: prevNotes ? `${prevNotes} • Pulang via ${auditTag}` : `Pulang via ${auditTag}`,
    };

    const { error: updErr } = await serverSupabase
      .from('attendance')
      .update(updatePayload)
      .eq('id', attId);

    if (updErr) {
      return {
        status: 500,
        body: {
          success: false,
          errorCode: 'INTERNAL_SERVER_ERROR',
          errorMessage: 'Gagal mencatat presensi pulang via kode sekolah: ' + updErr.message,
        },
      };
    }
  } else {
    finalStatus = currentMin > cinEndMin ? 'TERLAMBAT' : 'HADIR';
    displayTimestamp = `${hhMm} WIB (Masuk • Kode Sekolah)`;

    const insertPayload: Record<string, unknown> = {
      id: attId,
      user_id: auth.userId,
      date: todayWib,
      check_in_time: hhMmSs,
      check_out_time: canOverrideAutoIn ? null : existing?.check_out_time || null,
      status: finalStatus,
      distance_meters: 0,
      device_uuid: typeof body.device_uuid === 'string' && body.device_uuid.trim() ? body.device_uuid.trim() : null,
      check_in_lat: optLat,
      check_in_lng: optLng,
      verification_method: 'SCHOOL_CODE',
      attendance_source: 'SCHOOL_CODE',
      notes: canOverrideAutoIn
        ? `Presensi mandiri via ${auditTag} (menggantikan auto absen)`
        : `Presensi terverifikasi via ${auditTag}`,
    };

    const { error: insErr } = await serverSupabase
      .from('attendance')
      .upsert(insertPayload, { onConflict: 'id' });

    if (insErr) {
      return {
        status: 500,
        body: {
          success: false,
          errorCode: 'INTERNAL_SERVER_ERROR',
          errorMessage: 'Gagal menyimpan presensi via kode sekolah: ' + insErr.message,
        },
      };
    }
  }

  // 8. Reset failed attempts on valid verification
  try {
    await serverSupabase.from('school_attendance_code_attempts').upsert(
      {
        user_id: auth.userId,
        attempt_date: todayWib,
        failed_attempts: 0,
        locked_until: null,
        last_attempt_at: nowIso,
      },
      { onConflict: 'user_id,attempt_date' }
    );
  } catch {
    // non-fatal
  }

  // 9. Award teacher points cleanly (non-blocking, matches standard point tier)
  try {
    let pts = 10;
    let ptTitle = 'Presensi Pulang Tuntas Bertugas (Kode Sekolah)';
    let ptDesc = `Tercatat menyelesaikan dinas sekolah pada pukul ${hhMm} WIB via Kode Presensi Sekolah.`;

    if (targetAction === 'CHECK_IN') {
      if (finalStatus === 'TERLAMBAT') {
        pts = hhMm <= '07:45' ? 7 : 3;
        ptTitle = hhMm <= '07:45' ? 'Presensi Masuk Toleransi (Kode Sekolah)' : 'Presensi Masuk Terlambat (Kode Sekolah)';
      } else {
        pts = hhMm <= '06:45' ? 20 : 15;
        ptTitle = 'Presensi Masuk Tepat Waktu (Kode Sekolah)';
      }
      ptDesc = `Tercatat hadir pada pukul ${hhMm} WIB via Kode Presensi Sekolah.`;
    }

    await serverSupabase.from('teacher_point_history').upsert(
      {
        id: `pt_sc_${auth.userId}_${todayWib}_${targetAction}`,
        user_id: auth.userId,
        teacher_name: auth.user?.full_name || 'Guru',
        date: todayWib,
        points: pts,
        activity_type: targetAction,
        title: ptTitle,
        description: ptDesc,
        idempotency_key: `att:${auth.userId}:${todayWib}:${targetAction}`,
        status: 'VALID',
        source: 'SCHOOL_CODE',
        occurred_at: todayWib,
        created_at: nowIso,
      },
      { onConflict: 'idempotency_key', ignoreDuplicates: true }
    );
  } catch {
    // Non-fatal if teacher_point_history schema or constraint differs
  }

  return {
    status: 200,
    body: {
      success: true,
      data: {
        attendance_id: attId,
        status: finalStatus,
        timestamp: displayTimestamp,
        distance_meters: 0,
        geofence_verified: true,
        attendance_action: targetAction,
      },
    },
  };
}

// ==============================================================================
// ATTENDANCE INCIDENTS ("AJUKAN KENDALA PRESENSI") & 14-DAY AUTO-PURGE
// ==============================================================================

export const INCIDENT_BUCKET_NAME = 'attendance-incidents';
export const INCIDENT_MAX_PHOTO_BYTES = 65 * 1024; // 65 KB server hard cap
export const INCIDENT_PHOTO_RETENTION_DAYS = 14;

const INCIDENT_SUMMARY_COLS =
  'id, user_id, user_name, incident_date, attempt_action, reason_category, reason_detail, device_uuid, photo_bucket, photo_path, photo_purged_at, status, reviewer_id, reviewer_name, reviewer_notes, reviewed_at, attendance_id, created_at';

const ALLOWED_INCIDENT_CATEGORIES = new Set([
  'NO_BIOMETRIC_SENSOR',
  'CAMERA_QR_ERROR',
  'GPS_INDOOR_WEAK',
  'NETWORK_ERROR',
]);

const INCIDENT_CATEGORY_LABELS: Record<string, string> = {
  NO_BIOMETRIC_SENSOR: 'HP Tanpa Sensor Sidik Jari',
  CAMERA_QR_ERROR: 'Kamera / QR Bermasalah',
  GPS_INDOOR_WEAK: 'Sinyal GPS Gedung Lemah',
  NETWORK_ERROR: 'Kendala Jaringan Seluler',
};

function isMissingIncidentsSchemaError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    (msg.includes('attendance_incidents') && (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

function mapIncidentSummaryResponse(row: any) {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    user_name: String(row.user_name || 'Guru'),
    incident_date: String(row.incident_date),
    attempt_action: (String(row.attempt_action || 'CHECK_IN') === 'CHECK_OUT' ? 'CHECK_OUT' : 'CHECK_IN') as
      | 'CHECK_IN'
      | 'CHECK_OUT',
    reason_category: String(row.reason_category || 'NETWORK_ERROR'),
    reason_detail: String(row.reason_detail || ''),
    device_uuid: row.device_uuid ? String(row.device_uuid) : null,
    // Never emit signed URL, storage_path, or Base64 in list/summary payloads
    has_photo: Boolean(row.photo_path),
    photo_purged_at: row.photo_purged_at ? String(row.photo_purged_at) : null,
    status: String(row.status || 'PENDING') as 'PENDING' | 'APPROVED' | 'REJECTED',
    reviewer_id: row.reviewer_id ? String(row.reviewer_id) : null,
    reviewer_name: row.reviewer_name ? String(row.reviewer_name) : null,
    reviewer_notes: row.reviewer_notes ? String(row.reviewer_notes) : null,
    reviewed_at: row.reviewed_at ? String(row.reviewed_at) : null,
    attendance_id: row.attendance_id ? String(row.attendance_id) : null,
    created_at: String(row.created_at || new Date().toISOString()),
  };
}

/**
 * Pure filter selecting expired incident photo records eligible for 14-day auto-purge.
 */
export function selectExpiredIncidentPhotosForPurge(
  rows: Array<{
    id?: string;
    photo_bucket?: string | null;
    photo_path?: string | null;
    status?: string | null;
    reviewed_at?: string | null;
  }>,
  cutoffIso: string,
  batchSize: number = 50
): {
  ids: string[];
  pathsByBucket: Record<string, string[]>;
} {
  const ids: string[] = [];
  const pathsByBucket: Record<string, string[]> = {};
  const maxItems = Math.max(1, Math.min(200, batchSize));

  for (const row of rows) {
    if (ids.length >= maxItems) break;
    const status = String(row?.status || '').toUpperCase();
    const pathStr = row?.photo_path ? String(row.photo_path).trim() : '';
    const reviewedAt = row?.reviewed_at ? String(row.reviewed_at) : '';
    if (!row?.id || !pathStr || !reviewedAt) continue;
    if (status !== 'APPROVED' && status !== 'REJECTED') continue;
    if (reviewedAt >= cutoffIso) continue;

    const bucket = row.photo_bucket ? String(row.photo_bucket).trim() : INCIDENT_BUCKET_NAME;
    ids.push(String(row.id));
    if (!pathsByBucket[bucket]) pathsByBucket[bucket] = [];
    pathsByBucket[bucket].push(pathStr);
  }

  return { ids, pathsByBucket };
}

/**
 * Auto-purge verified/rejected incident photos older than 14 days from Supabase Storage,
 * while retaining the permanent text audit row in attendance_incidents.
 */
export async function purgeExpiredIncidentPhotos(
  supabaseClient: any = serverSupabase,
  options?: { now?: Date; retentionDays?: number; batchSize?: number }
): Promise<{ purgedCount: number; errors: string[] }> {
  const nowDate = options?.now ?? new Date();
  const retentionDays = Math.max(1, options?.retentionDays ?? INCIDENT_PHOTO_RETENTION_DAYS);
  const batchSize = Math.max(1, Math.min(200, options?.batchSize ?? 50));
  const cutoffIso = new Date(nowDate.getTime() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
  const nowIso = nowDate.toISOString();
  const errors: string[] = [];

  try {
    let query: any = supabaseClient
      .from('attendance_incidents')
      .select('id, photo_bucket, photo_path, status, reviewed_at')
      .in('status', ['APPROVED', 'REJECTED'])
      .lt('reviewed_at', cutoffIso)
      .limit(batchSize);

    if (typeof query.not === 'function') {
      query = query.not('photo_path', 'is', null);
    }

    const { data, error } = await query;
    if (error) {
      if (isMissingIncidentsSchemaError(error)) {
        return { purgedCount: 0, errors: [] };
      }
      return { purgedCount: 0, errors: [String(error.message || 'Gagal query auto-purge foto kendala')] };
    }

    const selection = selectExpiredIncidentPhotosForPurge(Array.isArray(data) ? data : [], cutoffIso, batchSize);
    if (selection.ids.length === 0) {
      return { purgedCount: 0, errors: [] };
    }

    for (const [bucket, paths] of Object.entries(selection.pathsByBucket)) {
      if (paths.length === 0) continue;
      try {
        const storageBucket = supabaseClient.storage?.from?.(bucket);
        if (storageBucket && typeof storageBucket.remove === 'function') {
          const { error: rmErr } = await storageBucket.remove(paths);
          if (rmErr) {
            errors.push(`Storage remove (${bucket}): ${rmErr.message || 'error'}`);
          }
        }
      } catch (storageErr: any) {
        errors.push(`Storage remove (${bucket}): ${storageErr?.message || 'error'}`);
      }
    }

    const { error: updErr } = await supabaseClient
      .from('attendance_incidents')
      .update({
        photo_path: null,
        photo_purged_at: nowIso,
        updated_at: nowIso,
      })
      .in('id', selection.ids);

    if (updErr) {
      errors.push(`DB purge metadata update: ${updErr.message || 'error'}`);
      return { purgedCount: 0, errors };
    }

    return { purgedCount: selection.ids.length, errors };
  } catch (err: any) {
    return { purgedCount: 0, errors: [err?.message || 'Unexpected error during incident photo purge'] };
  }
}

async function sendOptionalTelegramIncidentAlertText(params: {
  teacherName: string;
  actionLabel: string;
  categoryLabel: string;
  dateStr: string;
  timeStr: string;
  hasPhoto: boolean;
}) {
  try {
    const env = typeof process !== 'undefined' && process?.env ? process.env : {};
    const botToken = String(env.TELEGRAM_BOT_TOKEN || '').trim();
    const chatId = String(env.TELEGRAM_CHAT_ID || '').trim();
    if (!botToken || !chatId) return;

    const text =
      `<b>[KENDALA PRESENSI BARU]</b>\n` +
      `Nama: <b>${params.teacherName}</b>\n` +
      `Jenis: ${params.actionLabel}\n` +
      `Kendala: ${params.categoryLabel}\n` +
      `Waktu: ${params.dateStr} ${params.timeStr} WIB\n` +
      `Bukti Foto: ${params.hasPhoto ? 'Terlampir (cek di Panel Verifikasi Web)' : 'Tidak ada'}\n` +
      `Mohon verifikasi di Dashboard Admin/Operator.`;

    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
      }),
    }).catch(() => {});
  } catch {
    // Non-blocking alert only
  }
}

/**
 * POST ?action=incident_submit
 * Single consolidated POST: validates photo size/MIME, device binding, Holiday guard,
 * max 2 submissions/day WIB (1 CHECK_IN + 1 CHECK_OUT), uploads to Private Bucket
 * 'attendance-incidents' via service_role, and inserts audit row with orphan rollback.
 */
export async function handleSubmitAttendanceIncident(
  req: any,
  auth: AuthSuccessContext,
  deps?: AttendanceFallbackTestDeps
) {
  if (!isStaffRole(auth)) {
    return {
      status: 403,
      body: { success: false, errorCode: 'AUTH_FORBIDDEN', errorMessage: 'Akses ditolak.' },
    };
  }

  const body = req.body || {};
  const attemptAction = String(body.attempt_action || '').trim().toUpperCase() === 'CHECK_OUT' ? 'CHECK_OUT' : 'CHECK_IN';
  const reasonCategory = String(body.reason_category || '').trim().toUpperCase();
  const reasonDetail = String(body.reason_detail || '').replace(/\s+/g, ' ').trim();

  if (!ALLOWED_INCIDENT_CATEGORIES.has(reasonCategory)) {
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Kategori kendala presensi tidak valid.',
      },
    };
  }

  if (reasonDetail.length < 8 || reasonDetail.length > 400) {
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Tuliskan keterangan kendala minimal 8 karakter (maksimal 400 karakter).',
      },
    };
  }

  // Validate optional photo proof before touching DB or Storage
  let photoBuffer: Buffer | null = null;
  let photoMimeType: 'image/webp' | 'image/jpeg' = 'image/webp';
  const rawPhoto = typeof body.photo_base64 === 'string' ? body.photo_base64.trim() : '';

  if (rawPhoto.length > 0) {
    const requestedMime = String(body.photo_mime_type || 'image/webp').toLowerCase().trim();
    if (requestedMime !== 'image/webp' && requestedMime !== 'image/jpeg') {
      return {
        status: 400,
        body: {
          success: false,
          errorCode: 'VALIDATION_ERROR',
          errorMessage: 'Format foto bukti hanya boleh WebP atau JPEG terkompresi.',
        },
      };
    }
    photoMimeType = requestedMime;

    const cleanB64 = rawPhoto.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
    if (!/^[A-Za-z0-9+/=]+$/.test(cleanB64)) {
      return {
        status: 400,
        body: {
          success: false,
          errorCode: 'VALIDATION_ERROR',
          errorMessage: 'Data foto bukti tidak valid.',
        },
      };
    }
    photoBuffer = Buffer.from(cleanB64, 'base64');
    if (photoBuffer.length === 0 || photoBuffer.length > INCIDENT_MAX_PHOTO_BYTES) {
      return {
        status: 400,
        body: {
          success: false,
          errorCode: 'VALIDATION_ERROR',
          errorMessage: 'Ukuran foto bukti melebihi batas maksimal 65 KB. Ambil ulang atau kompresi foto terlebih dahulu.',
        },
      };
    }
  }

  const { todayWib, hhMm, nowIso } = getJakartaNowParts(deps?.now);

  // Enforce 1 Akun = 1 HP device binding
  const evaluateDevice = deps?.deviceEvaluator || evaluateUserDeviceBinding;
  const deviceCheck = await evaluateDevice({
    userId: auth.userId,
    userFullName: auth.user?.full_name,
    deviceUuid: body.device_uuid,
    cookieDeviceUuid: readVerifiedDeviceCookie(req),
    userAgent: typeof req?.headers?.['user-agent'] === 'string' ? req.headers['user-agent'] : '',
    forAttendance: true,
    autoBind: false,
  });

  if (deviceCheck.status !== 'ACTIVE') {
    return {
      status: 403,
      body: {
        success: false,
        errorCode: 'DEVICE_BINDING_ERROR',
        errorMessage: `Pengajuan Ditolak! ${deviceCheck.message}`,
      },
    };
  }

  // Check existing today attendance & enforce Holiday Guard
  const existingAttRes = await serverSupabase
    .from('attendance')
    .select('id, check_in_time, check_out_time, verification_method, attendance_source, notes')
    .eq('date', todayWib)
    .eq('user_id', auth.userId)
    .limit(1);

  const existingAtt: any = Array.isArray(existingAttRes.data) ? existingAttRes.data[0] || null : null;
  const hasGenuineCheckIn = Boolean(existingAtt?.check_in_time && !isAutoCheckInRecord(existingAtt));
  const hasGenuineCheckOut = Boolean(existingAtt?.check_out_time && !isAutoCheckOutRecord(existingAtt));

  if (attemptAction === 'CHECK_IN' && hasGenuineCheckIn) {
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'ATT_ALREADY_CHECKED_IN',
        errorMessage: 'Anda sudah tercatat presensi masuk hari ini. Pilih jenis Pulang jika mengalami kendala saat pulang.',
      },
    };
  }

  if (attemptAction === 'CHECK_OUT' && hasGenuineCheckOut) {
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'ALREADY_COMPLETED',
        errorMessage: 'Presensi masuk dan pulang Anda hari ini sudah lengkap.',
      },
    };
  }

  if (!hasGenuineCheckIn) {
    const holidays = await fetchHolidaysForGuard(todayWib);
    const matchingAll = holidays.filter((h) => isHolidayRangeMatch(h, todayWib));
    const hasOpenOverride = matchingAll.some((h) => h.allow_attendance === true);
    const matchingHolidays = matchingAll.filter((h) => isHolidayEntryOffDay(h));
    if (!hasOpenOverride && matchingHolidays.length > 0) {
      return {
        status: 403,
        body: {
          success: false,
          errorCode: 'HOLIDAY_ATTENDANCE_BLOCKED',
          errorMessage: `Pengajuan Ditolak! Hari ini adalah Hari Libur: ${matchingHolidays[0].name}. Presensi diliburkan. (Kode: HOLIDAY_ATTENDANCE_BLOCKED)`,
        },
      };
    }
  }

  // Enforce max 2 submissions/day WIB (max 1 active/approved per CHECK_IN / CHECK_OUT)
  const dailyListRes = await serverSupabase
    .from('attendance_incidents')
    .select('id, attempt_action, status')
    .eq('user_id', auth.userId)
    .eq('incident_date', todayWib);

  if (dailyListRes.error && isMissingIncidentsSchemaError(dailyListRes.error)) {
    return {
      status: 503,
      body: {
        success: false,
        errorCode: 'SCHEMA_MIGRATION_REQUIRED',
        errorMessage: 'Tabel attendance_incidents belum dibuat di database. Jalankan migrasi SQL 88A & 88C terlebih dahulu.',
      },
    };
  }

  const todayRows = Array.isArray(dailyListRes.data) ? dailyListRes.data : [];
  const activeOrApprovedForAction = todayRows.find(
    (r: any) =>
      String(r.attempt_action) === attemptAction &&
      (String(r.status) === 'PENDING' || String(r.status) === 'APPROVED')
  );
  if (activeOrApprovedForAction) {
    const actionTxt = attemptAction === 'CHECK_OUT' ? 'Pulang' : 'Masuk';
    return {
      status: 409,
      body: {
        success: false,
        errorCode: 'INCIDENT_DUPLICATE_LIMIT',
        errorMessage: `Anda sudah memiliki pengajuan kendala presensi ${actionTxt} hari ini (${activeOrApprovedForAction.status === 'APPROVED' ? 'Sudah Disetujui' : 'Menunggu Verifikasi'}).`,
      },
    };
  }

  if (todayRows.length >= 2) {
    return {
      status: 429,
      body: {
        success: false,
        errorCode: 'INCIDENT_DAILY_LIMIT',
        errorMessage: 'Batas maksimal pengajuan kendala presensi adalah 2 kali per hari WIB (1 Masuk dan 1 Pulang).',
      },
    };
  }

  const incidentId =
    typeof crypto.randomUUID === 'function'
      ? `inc_${crypto.randomUUID()}`
      : `inc_${Date.now()}_${crypto.randomInt(1000, 9999)}`;

  let uploadedStoragePath: string | null = null;
  if (photoBuffer) {
    const ext = photoMimeType === 'image/jpeg' ? 'jpg' : 'webp';
    const candidatePath = `${todayWib.slice(0, 7)}/${auth.userId}_${incidentId}.${ext}`;
    const bucketClient = serverSupabase.storage?.from?.(INCIDENT_BUCKET_NAME);

    if (!bucketClient || typeof bucketClient.upload !== 'function') {
      return {
        status: 500,
        body: {
          success: false,
          errorCode: 'STORAGE_UNAVAILABLE',
          errorMessage: 'Layanan penyimpanan bukti foto privat belum siap.',
        },
      };
    }

    const { error: uploadErr } = await bucketClient.upload(candidatePath, photoBuffer, {
      contentType: photoMimeType,
      upsert: false,
    });

    if (uploadErr) {
      return {
        status: 500,
        body: {
          success: false,
          errorCode: 'STORAGE_UPLOAD_FAILED',
          errorMessage: 'Gagal mengunggah bukti foto ke penyimpanan privat: ' + (uploadErr.message || 'error'),
        },
      };
    }
    uploadedStoragePath = candidatePath;
  }

  const insertPayload = {
    id: incidentId,
    user_id: auth.userId,
    user_name: auth.user?.full_name || 'Guru',
    incident_date: todayWib,
    attempt_action: attemptAction,
    reason_category: reasonCategory,
    reason_detail: reasonDetail,
    device_uuid: typeof body.device_uuid === 'string' && body.device_uuid.trim() ? body.device_uuid.trim() : null,
    photo_bucket: uploadedStoragePath ? INCIDENT_BUCKET_NAME : null,
    photo_path: uploadedStoragePath,
    status: 'PENDING',
    created_at: nowIso,
    updated_at: nowIso,
  };

  const { data: insertedRow, error: insErr } = await serverSupabase
    .from('attendance_incidents')
    .insert([insertPayload])
    .select(INCIDENT_SUMMARY_COLS)
    .single();

  if (insErr) {
    // Compensating rollback: remove uploaded file so no orphan object stays in Storage
    if (uploadedStoragePath) {
      try {
        await serverSupabase.storage?.from?.(INCIDENT_BUCKET_NAME)?.remove?.([uploadedStoragePath]);
      } catch {
        // best effort cleanup
      }
    }
    return {
      status: 500,
      body: {
        success: false,
        errorCode: 'INTERNAL_SERVER_ERROR',
        errorMessage: 'Gagal menyimpan pengajuan kendala presensi: ' + insErr.message,
      },
    };
  }

  void sendOptionalTelegramIncidentAlertText({
    teacherName: auth.user?.full_name || 'Guru',
    actionLabel: attemptAction === 'CHECK_OUT' ? 'Presensi Pulang' : 'Presensi Masuk',
    categoryLabel: INCIDENT_CATEGORY_LABELS[reasonCategory] || reasonCategory,
    dateStr: todayWib,
    timeStr: hhMm,
    hasPhoto: Boolean(uploadedStoragePath),
  });

  return {
    status: 201,
    body: {
      success: true,
      data: mapIncidentSummaryResponse(insertedRow || insertPayload),
    },
  };
}

/**
 * GET ?action=incident_list
 * RBAC: GURU sees ONLY their own records; ADMIN/OPERATOR/KEPSEK can view all filtered by status/date.
 * Strictly omits signed URLs and Base64 blobs.
 */
export async function handleListAttendanceIncidents(
  req: any,
  auth: AuthSuccessContext
) {
  if (!isStaffRole(auth)) {
    return {
      status: 403,
      body: { success: false, errorCode: 'AUTH_FORBIDDEN', errorMessage: 'Akses ditolak.' },
    };
  }

  const isManager = isCodeManagerRole(auth);
  const statusFilter = String(req.query?.status || '').trim().toUpperCase();
  const dateFilter = typeof req.query?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date.trim())
    ? req.query.date.trim()
    : '';
  const limitRaw = Number(req.query?.limit || 30);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(50, Math.round(limitRaw))) : 30;

  let query = serverSupabase
    .from('attendance_incidents')
    .select(INCIDENT_SUMMARY_COLS);

  if (!isManager) {
    query = query.eq('user_id', auth.userId);
  }
  if (statusFilter === 'PENDING' || statusFilter === 'APPROVED' || statusFilter === 'REJECTED') {
    query = query.eq('status', statusFilter);
  }
  if (dateFilter) {
    query = query.eq('incident_date', dateFilter);
  }

  const { data, error } = await query
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    if (isMissingIncidentsSchemaError(error)) {
      return { status: 200, body: { success: true, data: [] } };
    }
    return {
      status: 500,
      body: {
        success: false,
        errorCode: 'INTERNAL_SERVER_ERROR',
        errorMessage: 'Gagal memuat daftar kendala presensi.',
      },
    };
  }

  return {
    status: 200,
    body: {
      success: true,
      data: (Array.isArray(data) ? data : []).map(mapIncidentSummaryResponse),
    },
  };
}

/**
 * GET ?action=incident_photo_url&id=...
 * On-demand 300s Signed URL generator for Private Bucket 'attendance-incidents'.
 */
export async function handleGetIncidentPhotoUrl(
  req: any,
  auth: AuthSuccessContext
) {
  if (!isStaffRole(auth)) {
    return {
      status: 403,
      body: { success: false, errorCode: 'AUTH_FORBIDDEN', errorMessage: 'Akses ditolak.' },
    };
  }

  const incidentId = String(req.query?.id || req.body?.id || '').trim();
  if (!incidentId) {
    return {
      status: 400,
      body: { success: false, errorCode: 'VALIDATION_ERROR', errorMessage: 'ID pengajuan wajib diisi.' },
    };
  }

  const { data: row, error } = await serverSupabase
    .from('attendance_incidents')
    .select('id, user_id, photo_bucket, photo_path, photo_purged_at')
    .eq('id', incidentId)
    .maybeSingle();

  if (error || !row) {
    return {
      status: 404,
      body: { success: false, errorCode: 'NOT_FOUND', errorMessage: 'Pengajuan kendala tidak ditemukan.' },
    };
  }

  const isManager = isCodeManagerRole(auth);
  if (!isManager && String(row.user_id) !== auth.userId) {
    return {
      status: 403,
      body: {
        success: false,
        errorCode: 'AUTH_FORBIDDEN',
        errorMessage: 'Anda tidak berwenang mengakses foto bukti pengajuan milik pengguna lain.',
      },
    };
  }

  if (!row.photo_path) {
    return {
      status: 404,
      body: {
        success: false,
        errorCode: 'PHOTO_UNAVAILABLE',
        errorMessage: row.photo_purged_at
          ? 'Foto bukti telah dibersihkan otomatis setelah melewati retensi 14 hari.'
          : 'Pengajuan ini tidak memiliki lampiran foto bukti.',
      },
    };
  }

  const bucket = String(row.photo_bucket || INCIDENT_BUCKET_NAME);
  const bucketClient = serverSupabase.storage?.from?.(bucket);
  if (!bucketClient || typeof bucketClient.createSignedUrl !== 'function') {
    return {
      status: 500,
      body: { success: false, errorCode: 'STORAGE_UNAVAILABLE', errorMessage: 'Signed URL storage tidak tersedia.' },
    };
  }

  const { data: signedData, error: signedErr } = await bucketClient.createSignedUrl(String(row.photo_path), 300);
  if (signedErr || !signedData?.signedUrl) {
    return {
      status: 500,
      body: {
        success: false,
        errorCode: 'SIGNED_URL_FAILED',
        errorMessage: 'Gagal membuat tautan foto sementara: ' + (signedErr?.message || 'error'),
      },
    };
  }

  return {
    status: 200,
    body: {
      success: true,
      data: {
        signedUrl: signedData.signedUrl,
        expiresInSeconds: 300,
      },
    },
  };
}

/**
 * POST ?action=incident_review
 * RBAC: Strictly ADMIN / SUPERADMIN / OPERATOR / KEPSEK.
 * Approving records genuine attendance with verification_method='VERIFIED_FALLBACK' idempotently.
 */
export async function handleReviewAttendanceIncident(
  req: any,
  auth: AuthSuccessContext,
  deps?: AttendanceFallbackTestDeps
) {
  if (!isCodeManagerRole(auth)) {
    return {
      status: 403,
      body: {
        success: false,
        errorCode: 'AUTH_FORBIDDEN',
        errorMessage: 'Hanya Admin, Operator, atau Kepala Sekolah yang berwenang memverifikasi kendala presensi.',
      },
    };
  }

  const body = req.body || {};
  const incidentId = String(body.incident_id || '').trim();
  const decision = String(body.decision || '').trim().toUpperCase();
  const reviewerNotes = typeof body.reviewer_notes === 'string' ? body.reviewer_notes.trim().slice(0, 300) : '';

  if (!incidentId || (decision !== 'APPROVED' && decision !== 'REJECTED')) {
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Parameter incident_id dan decision (APPROVED/REJECTED) wajib valid.',
      },
    };
  }

  if (decision === 'REJECTED' && reviewerNotes.length < 4) {
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Tuliskan alasan penolakan minimal 4 karakter agar guru mendapat kejelasan.',
      },
    };
  }

  const { data: row, error: fetchErr } = await serverSupabase
    .from('attendance_incidents')
    .select(INCIDENT_SUMMARY_COLS)
    .eq('id', incidentId)
    .maybeSingle();

  if (fetchErr || !row) {
    return {
      status: 404,
      body: { success: false, errorCode: 'NOT_FOUND', errorMessage: 'Pengajuan kendala presensi tidak ditemukan.' },
    };
  }

  if (String(row.status) !== 'PENDING') {
    return {
      status: 409,
      body: {
        success: false,
        errorCode: 'INCIDENT_ALREADY_REVIEWED',
        errorMessage: `Pengajuan ini sudah diverifikasi sebelumnya (${row.status}).`,
      },
    };
  }

  const { nowIso } = getJakartaNowParts(deps?.now);
  const reviewerName = auth.user?.full_name || 'Operator / Pimpinan';

  if (decision === 'REJECTED') {
    const { data: updRejected, error: rejErr } = await serverSupabase
      .from('attendance_incidents')
      .update({
        status: 'REJECTED',
        reviewer_id: auth.userId,
        reviewer_name: reviewerName,
        reviewer_notes: reviewerNotes,
        reviewed_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', incidentId)
      .eq('status', 'PENDING')
      .select(INCIDENT_SUMMARY_COLS)
      .single();

    if (rejErr) {
      return {
        status: 500,
        body: { success: false, errorCode: 'INTERNAL_SERVER_ERROR', errorMessage: rejErr.message },
      };
    }

    return {
      status: 200,
      body: { success: true, data: mapIncidentSummaryResponse(updRejected) },
    };
  }

  // APPROVED: Record verified fallback attendance idempotently
  const createdDate = row.created_at ? new Date(row.created_at) : (deps?.now ?? new Date());
  const eventParts = getJakartaNowParts(Number.isNaN(createdDate.getTime()) ? (deps?.now ?? new Date()) : createdDate);
  const incidentDate = String(row.incident_date || eventParts.todayWib);
  const eventHhMmSs = eventParts.hhMmSs;
  const eventHhMm = eventParts.hhMm;
  const eventMin = timeToMinutes(eventHhMm);

  let checkinEnd = '07:30';
  try {
    const setRes = await serverSupabase
      .from('system_settings')
      .select('key, value')
      .in('key', ['work_checkin_end']);
    const cutoffRow = (setRes.data || []).find((s: any) => s.key === 'work_checkin_end');
    if (cutoffRow?.value) checkinEnd = String(cutoffRow.value).slice(0, 5);
  } catch {}
  const cinEndMin = timeToMinutes(checkinEnd);

  const existingAttRes = await serverSupabase
    .from('attendance')
    .select('id, user_id, date, status, check_in_time, check_out_time, verification_method, attendance_source, notes')
    .eq('date', incidentDate)
    .eq('user_id', String(row.user_id))
    .limit(1);

  const existingAtt: any = Array.isArray(existingAttRes.data) ? existingAttRes.data[0] || null : null;
  const attId = existingAtt?.id ? String(existingAtt.id) : `att_${row.user_id}_${incidentDate}`;
  const categoryLabel = INCIDENT_CATEGORY_LABELS[String(row.reason_category)] || String(row.reason_category);
  const auditNote = `[KENDALA TERVERIFIKASI] ${categoryLabel} • Disetujui ${reviewerName}`;

  if (String(row.attempt_action) === 'CHECK_OUT') {
    const existingIsAutoOut = isAutoCheckOutRecord(existingAtt);
    if (!existingAtt) {
      const { error: insErr } = await serverSupabase.from('attendance').upsert(
        {
          id: attId,
          user_id: String(row.user_id),
          date: incidentDate,
          check_in_time: '07:00:00',
          check_out_time: eventHhMmSs,
          status: 'HADIR',
          distance_meters: 0,
          device_uuid: row.device_uuid || null,
          verification_method: 'VERIFIED_FALLBACK',
          attendance_source: 'VERIFIED_FALLBACK',
          notes: auditNote,
        },
        { onConflict: 'id' }
      );
      if (insErr) {
        return { status: 500, body: { success: false, errorCode: 'INTERNAL_SERVER_ERROR', errorMessage: insErr.message } };
      }
    } else if (!existingAtt.check_out_time || existingIsAutoOut) {
      const prevNotes = String(existingAtt.notes || '')
        .replace(/\s*•?\s*Auto Pulang \([^)]*\)/gi, '')
        .trim();
      const { error: updErr } = await serverSupabase
        .from('attendance')
        .update({
          check_out_time: eventHhMmSs,
          verification_method: isAutoCheckInRecord(existingAtt)
            ? 'VERIFIED_FALLBACK'
            : String(existingAtt.verification_method || 'VERIFIED_FALLBACK'),
          attendance_source: isAutoCheckInRecord(existingAtt)
            ? 'VERIFIED_FALLBACK'
            : String(existingAtt.attendance_source || 'VERIFIED_FALLBACK'),
          notes: prevNotes ? `${prevNotes} • ${auditNote}` : auditNote,
        })
        .eq('id', attId);
      if (updErr) {
        return { status: 500, body: { success: false, errorCode: 'INTERNAL_SERVER_ERROR', errorMessage: updErr.message } };
      }
    }
  } else {
    const isAutoIn = isAutoCheckInRecord(existingAtt);
    if (!existingAtt || isAutoIn) {
      const computedStatus = eventMin > cinEndMin ? 'TERLAMBAT' : 'HADIR';
      const { error: insErr } = await serverSupabase.from('attendance').upsert(
        {
          id: attId,
          user_id: String(row.user_id),
          date: incidentDate,
          check_in_time: eventHhMmSs,
          check_out_time: isAutoIn ? null : existingAtt?.check_out_time || null,
          status: computedStatus,
          distance_meters: 0,
          device_uuid: row.device_uuid || null,
          verification_method: 'VERIFIED_FALLBACK',
          attendance_source: 'VERIFIED_FALLBACK',
          notes: auditNote,
        },
        { onConflict: 'id' }
      );
      if (insErr) {
        return { status: 500, body: { success: false, errorCode: 'INTERNAL_SERVER_ERROR', errorMessage: insErr.message } };
      }
    }
  }

  // Record verified points idempotently
  try {
    const isCheckout = String(row.attempt_action) === 'CHECK_OUT';
    const pts = isCheckout ? 10 : eventMin > cinEndMin ? (eventHhMm <= '07:45' ? 7 : 3) : 15;
    await serverSupabase.from('teacher_point_history').upsert(
      {
        id: `pt_vf_${row.user_id}_${incidentDate}_${row.attempt_action}`,
        user_id: String(row.user_id),
        teacher_name: String(row.user_name || 'Guru'),
        date: incidentDate,
        points: pts,
        activity_type: String(row.attempt_action),
        title: isCheckout
          ? 'Presensi Pulang Terverifikasi Kendala'
          : 'Presensi Masuk Terverifikasi Kendala',
        description: `${auditNote} (${eventHhMm} WIB)`,
        idempotency_key: `att:${row.user_id}:${incidentDate}:${row.attempt_action}`,
        status: 'VALID',
        source: 'VERIFIED_FALLBACK',
        occurred_at: incidentDate,
        created_at: nowIso,
      },
      { onConflict: 'idempotency_key', ignoreDuplicates: true }
    );
  } catch {
    // Non-fatal if teacher_point_history differs
  }

  const { data: updApproved, error: appErr } = await serverSupabase
    .from('attendance_incidents')
    .update({
      status: 'APPROVED',
      reviewer_id: auth.userId,
      reviewer_name: reviewerName,
      reviewer_notes: reviewerNotes || 'Kendala presensi diverifikasi sah.',
      reviewed_at: nowIso,
      attendance_id: attId,
      updated_at: nowIso,
    })
    .eq('id', incidentId)
    .eq('status', 'PENDING')
    .select(INCIDENT_SUMMARY_COLS)
    .single();

  if (appErr) {
    return {
      status: 500,
      body: { success: false, errorCode: 'INTERNAL_SERVER_ERROR', errorMessage: appErr.message },
    };
  }

  return {
    status: 200,
    body: {
      success: true,
      data: mapIncidentSummaryResponse(updApproved),
    },
  };
}

