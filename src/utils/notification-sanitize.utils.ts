/**
 * SMART ABSENSI GURU — NOTIFICATION SANITIZATION & TARGETING UTILITIES
 * Centralizes XSS/dangerous URL scheme blocking, safe internal route validation,
 * and SMP/SMA jenjang & Wali Kelas audience targeting.
 */

export type NotificationTeachingLevel = 'SMP' | 'SMA';

export interface NotificationAudienceContext {
  userId: string;
  userRole?: string | null;
  teachingAssignment?: string | string[] | null;
  position?: string | null;
  isHomeroomTeacher?: boolean | null;
  homeroomClass?: string | null;
  scheduleClassNames?: string[] | null;
}

export interface NotificationTargetCandidate {
  user_id?: string | null;
  recipient_user_id?: string | null;
  audience_role?: string | null;
  type?: string | null;
  payload?: Record<string, any> | null;
}

const DANGEROUS_SCHEME_REGEX = /^(javascript|data|vbscript|file|blob):/i;

function stripControlChars(input: string, preserveNewlines: boolean, stripWhitespace: boolean): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code === 127) continue;
    if (code < 32) {
      if (preserveNewlines && !stripWhitespace && (code === 10 || code === 13 || code === 9)) {
        out += input[i];
      }
      continue;
    }
    if (stripWhitespace && code === 32) continue;
    out += input[i];
  }
  return out;
}

/**
 * Strips null bytes and unsafe ASCII control characters from plain-text notification fields
 * while preserving line breaks (`\n`) and standard printable Unicode text.
 */
export function sanitizeNotificationText(value: unknown, maxLength?: number): string {
  if (value === null || value === undefined) return '';
  const cleaned = stripControlChars(String(value), true, false)
    .replace(/\r\n/g, '\n')
    .trim();

  if (typeof maxLength === 'number' && maxLength > 0 && cleaned.length > maxLength) {
    return cleaned.slice(0, maxLength).trim();
  }
  return cleaned;
}

/**
 * Decodes lightweight obfuscated schemes such as HTML numeric entities or whitespace/tab splitting
 * before checking for dangerous executable URL schemes.
 */
function normalizeUrlForSchemeCheck(rawUrl: string): string {
  const withoutControls = stripControlChars(rawUrl, false, true);
  const decodedBasic = withoutControls
    .replace(/&#x([0-9a-f]+);?/gi, (_m, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 31 && code < 127 ? String.fromCharCode(code) : '';
    })
    .replace(/&#(\d+);?/g, (_m, dec: string) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 31 && code < 127 ? String.fromCharCode(code) : '';
    });
  return stripControlChars(decodedBasic, false, true);
}

/**
 * Returns true if the URL attempts to invoke javascript:, data:, vbscript:, file:, or blob: schemes.
 */
export function isDangerousUrlScheme(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const compact = normalizeUrlForSchemeCheck(rawUrl);
  if (!compact) return false;
  if (DANGEROUS_SCHEME_REGEX.test(compact)) return true;
  try {
    const decodedUri = stripControlChars(decodeURIComponent(compact), false, true);
    if (DANGEROUS_SCHEME_REGEX.test(decodedUri)) return true;
  } catch {
    // Ignore malformed URI encoding and continue strict validation
  }
  return false;
}

/**
 * Sanitizes action links to safe in-app relative routes (`/path?...`).
 * Rejects dangerous schemes (`javascript:`, `data:`, `vbscript:`), protocol-relative (`//`),
 * and external origins to eliminate both XSS and open-redirect vectors.
 */
export function sanitizeNotificationActionUrl(rawUrl?: string | null, fallback = '/'): string {
  const safeFallback =
    typeof fallback === 'string' && fallback.startsWith('/') && !fallback.startsWith('//') ? fallback : '/';

  if (!rawUrl || typeof rawUrl !== 'string') return safeFallback;

  const trimmed = stripControlChars(rawUrl, false, false).trim();
  if (!trimmed) return safeFallback;

  if (isDangerousUrlScheme(trimmed)) {
    return safeFallback;
  }

  // Strip current origin if caller pasted full same-origin URL in browser
  let candidate = trimmed;
  if (typeof window !== 'undefined' && window.location?.origin && candidate.startsWith(window.location.origin)) {
    candidate = candidate.slice(window.location.origin.length) || '/';
  }

  // Only permit internal single-slash paths (never //evil.com or external https://evil.com)
  if (!candidate.startsWith('/') || candidate.startsWith('//') || candidate.startsWith('/\\')) {
    return safeFallback;
  }

  // Re-verify pathname/query doesn't sneak control characters or scheme prefixes
  if (isDangerousUrlScheme(candidate.slice(1))) {
    return safeFallback;
  }

  return candidate;
}

/**
 * Validates user-entered custom action URLs in the broadcast composer form.
 */
export function validateCustomActionUrlInput(rawUrl?: string | null): {
  valid: boolean;
  sanitized: string;
  error?: string;
} {
  if (!rawUrl || !rawUrl.trim()) {
    return { valid: true, sanitized: '/' };
  }

  const trimmed = stripControlChars(rawUrl, false, false).trim();
  if (isDangerousUrlScheme(trimmed)) {
    return {
      valid: false,
      sanitized: '/',
      error: 'Skema tautan berbahaya (javascript/data/vbscript) tidak diizinkan.',
    };
  }

  let candidate = trimmed;
  if (typeof window !== 'undefined' && window.location?.origin && candidate.startsWith(window.location.origin)) {
    candidate = candidate.slice(window.location.origin.length) || '/';
  }

  if (!candidate.startsWith('/') || candidate.startsWith('//') || candidate.startsWith('/\\')) {
    return {
      valid: false,
      sanitized: '/',
      error: 'Gunakan tautan rute internal aplikasi yang diawali "/", misalnya /?tab=JADWAL.',
    };
  }

  return { valid: true, sanitized: candidate };
}

/**
 * Infers SMP / SMA education levels from freeform assignment text or class names.
 */
export function inferLevelsFromClassOrText(text?: string | null): Set<NotificationTeachingLevel> {
  const levels = new Set<NotificationTeachingLevel>();
  if (!text) return levels;

  const upper = String(text).toUpperCase().trim();
  if (!upper) return levels;

  if (/\bSMP[T]?\b/i.test(upper) || /\bMT[S]\b/i.test(upper)) {
    levels.add('SMP');
  }
  if (/\bSMA[T]?\b/i.test(upper) || /\bSMK\b/i.test(upper) || /\bMA\b/i.test(upper)) {
    levels.add('SMA');
  }

  if (upper === 'BOTH' || upper === 'KEDUANYA' || upper === 'SEMUA_JENJANG') {
    levels.add('SMP');
    levels.add('SMA');
  }

  const cleaned = upper.replace(/^(KELAS|KLS|ROMBEL)\s+/i, '').trim();
  if (/\b(VII|VIII|IX)\b/.test(upper) || /(?:^|[\s,/-])(7|8|9)(?:[A-Z0-9-]*)(?=$|[\s,/])/i.test(cleaned)) {
    levels.add('SMP');
  }
  if (/\b(X|XI|XII)\b/.test(upper) || /(?:^|[\s,/-])(10|11|12)(?:[A-Z0-9-]*)(?=$|[\s,/])/i.test(cleaned)) {
    levels.add('SMA');
  }

  return levels;
}

/**
 * Extracts normalized teaching levels (`SMP`, `SMA`) from profile `teaching_assignment`,
 * `position`, `homeroomClass`, and `scheduleClassNames`.
 */
export function extractUserTeachingLevels(
  teachingAssignment?: string | string[] | null,
  position?: string | null,
  extraClassNames?: Array<string | null | undefined>
): Set<NotificationTeachingLevel> {
  const combined = new Set<NotificationTeachingLevel>();

  const addAll = (items: Set<NotificationTeachingLevel>) => {
    items.forEach((lvl) => combined.add(lvl));
  };

  if (Array.isArray(teachingAssignment)) {
    teachingAssignment.forEach((entry) => addAll(inferLevelsFromClassOrText(entry)));
  } else if (typeof teachingAssignment === 'string' && teachingAssignment.trim()) {
    const raw = teachingAssignment.trim();
    if (raw.startsWith('[') && raw.endsWith(']')) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((entry) => addAll(inferLevelsFromClassOrText(String(entry))));
        } else {
          addAll(inferLevelsFromClassOrText(raw));
        }
      } catch {
        addAll(inferLevelsFromClassOrText(raw));
      }
    } else {
      addAll(inferLevelsFromClassOrText(raw));
    }
  }

  if (position) {
    addAll(inferLevelsFromClassOrText(position));
  }

  if (Array.isArray(extraClassNames)) {
    extraClassNames.forEach((cls) => {
      if (cls) addAll(inferLevelsFromClassOrText(cls));
    });
  }

  return combined;
}

/**
 * Evaluates whether a notification should be delivered/visible to the given user context.
 * Enforces direct recipient isolation, role isolation, SMP/SMA sub-targeting, and Wali Kelas targeting.
 */
export function matchesNotificationAudience(
  ctx: NotificationAudienceContext,
  notif: NotificationTargetCandidate
): boolean {
  const userId = (ctx.userId || '').trim();
  const currentRole = (ctx.userRole || '').toUpperCase().trim();

  // 1. Direct recipient notifications must strictly belong to this user
  if (notif.recipient_user_id) {
    return notif.recipient_user_id === userId;
  }
  if (notif.user_id && notif.type === 'ANNOUNCEMENT') {
    return notif.user_id === userId;
  }
  if (notif.user_id && notif.user_id !== userId) {
    return false;
  }

  // 2. Determine effective audience target
  const rawScope =
    notif.audience_role ||
    (notif.payload && typeof notif.payload === 'object' ? notif.payload.target_scope : null) ||
    'ALL';
  const targetRole = String(rawScope).toUpperCase().trim();

  if (!targetRole || targetRole === 'ALL') {
    return true;
  }

  if (targetRole === 'WALI_KELAS') {
    return Boolean(ctx.isHomeroomTeacher || (ctx.homeroomClass && String(ctx.homeroomClass).trim().length > 0));
  }

  if (targetRole === 'GURU_SMP' || targetRole === 'GURU_SMA') {
    if (currentRole && currentRole !== 'GURU') {
      return false;
    }
    const desiredLevel: NotificationTeachingLevel = targetRole === 'GURU_SMP' ? 'SMP' : 'SMA';
    const levels = extractUserTeachingLevels(ctx.teachingAssignment, ctx.position, [
      ctx.homeroomClass,
      ...(ctx.scheduleClassNames || []),
    ]);
    return levels.has(desiredLevel);
  }

  if (!currentRole) {
    return true;
  }

  if (targetRole === currentRole) {
    return true;
  }

  if (currentRole === 'OPERATOR' && targetRole === 'ADMIN') {
    return true;
  }

  return false;
}
