// api/_shared/notification-targeting.ts
// Self-contained server-side sanitization & audience targeting helper (SMP/SMA/Wali Kelas)
// Kept inside api/_shared/ so serverless bundles do not depend on client src/ modules.

import { serverSupabase } from './session-auth.js';

export type ServerNotificationTeachingLevel = 'SMP' | 'SMA';

export interface ServerAudienceContext {
  userId: string;
  userRole?: string | null;
  teachingAssignment?: string | string[] | null;
  position?: string | null;
  isHomeroomTeacher?: boolean;
  homeroomClass?: string | null;
  scheduleClassNames?: string[];
}

const DANGEROUS_SCHEME_REGEX = /^(javascript|data|vbscript|file|blob):/i;

function stripServerControlChars(input: string, preserveNewlines: boolean, stripWhitespace: boolean): string {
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

export function sanitizeServerText(value: unknown, maxLength?: number): string {
  if (value === null || value === undefined) return '';
  const cleaned = stripServerControlChars(String(value), true, false)
    .replace(/\r\n/g, '\n')
    .trim();

  if (typeof maxLength === 'number' && maxLength > 0 && cleaned.length > maxLength) {
    return cleaned.slice(0, maxLength).trim();
  }
  return cleaned;
}

function normalizeUrlSchemeCheck(rawUrl: string): string {
  const withoutControls = stripServerControlChars(rawUrl, false, true);
  const decoded = withoutControls
    .replace(/&#x([0-9a-f]+);?/gi, (_m, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 31 && code < 127 ? String.fromCharCode(code) : '';
    })
    .replace(/&#(\d+);?/g, (_m, dec: string) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 31 && code < 127 ? String.fromCharCode(code) : '';
    });
  return stripServerControlChars(decoded, false, true);
}

export function isDangerousServerUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const compact = normalizeUrlSchemeCheck(rawUrl);
  if (!compact) return false;
  if (DANGEROUS_SCHEME_REGEX.test(compact)) return true;
  try {
    const decoded = stripServerControlChars(decodeURIComponent(compact), false, true);
    if (DANGEROUS_SCHEME_REGEX.test(decoded)) return true;
  } catch {
    // Ignore invalid percent-encoding
  }
  return false;
}

export function sanitizeServerActionUrl(rawUrl?: string | null, fallback = '/', siteOrigin?: string): string {
  const safeFallback =
    typeof fallback === 'string' && fallback.startsWith('/') && !fallback.startsWith('//') ? fallback : '/';
  if (!rawUrl || typeof rawUrl !== 'string') return safeFallback;

  const trimmed = stripServerControlChars(rawUrl, false, false).trim();
  if (!trimmed || isDangerousServerUrl(trimmed)) {
    return safeFallback;
  }

  let candidate = trimmed;
  if (siteOrigin && candidate.startsWith(siteOrigin)) {
    candidate = candidate.slice(siteOrigin.length) || '/';
  }

  if (!candidate.startsWith('/') || candidate.startsWith('//') || candidate.startsWith('/\\')) {
    return safeFallback;
  }

  if (isDangerousServerUrl(candidate.slice(1))) {
    return safeFallback;
  }

  return candidate;
}

export function inferLevelsFromText(text?: string | null): Set<ServerNotificationTeachingLevel> {
  const levels = new Set<ServerNotificationTeachingLevel>();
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

export function extractServerTeachingLevels(
  teachingAssignment?: string | string[] | null,
  position?: string | null,
  extraClasses?: Array<string | null | undefined>
): Set<ServerNotificationTeachingLevel> {
  const levels = new Set<ServerNotificationTeachingLevel>();
  const addSet = (s: Set<ServerNotificationTeachingLevel>) => s.forEach((lvl) => levels.add(lvl));

  if (Array.isArray(teachingAssignment)) {
    teachingAssignment.forEach((entry) => addSet(inferLevelsFromText(entry)));
  } else if (typeof teachingAssignment === 'string' && teachingAssignment.trim()) {
    const raw = teachingAssignment.trim();
    if (raw.startsWith('[') && raw.endsWith(']')) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((entry) => addSet(inferLevelsFromText(String(entry))));
        } else {
          addSet(inferLevelsFromText(raw));
        }
      } catch {
        addSet(inferLevelsFromText(raw));
      }
    } else {
      addSet(inferLevelsFromText(raw));
    }
  }

  if (position) {
    addSet(inferLevelsFromText(position));
  }

  if (Array.isArray(extraClasses)) {
    extraClasses.forEach((c) => {
      if (c) addSet(inferLevelsFromText(c));
    });
  }

  return levels;
}

export function matchesServerNotificationAudience(
  ctx: ServerAudienceContext,
  notif: {
    user_id?: string | null;
    recipient_user_id?: string | null;
    audience_role?: string | null;
    type?: string | null;
    payload?: Record<string, any> | null;
  }
): boolean {
  const userId = (ctx.userId || '').trim();
  const currentRole = (ctx.userRole || '').toUpperCase().trim();

  if (notif.recipient_user_id) {
    return notif.recipient_user_id === userId;
  }
  if (notif.user_id && notif.type === 'ANNOUNCEMENT') {
    return notif.user_id === userId;
  }
  if (notif.user_id && notif.user_id !== userId) {
    return false;
  }

  const rawScope =
    notif.audience_role ||
    (notif.payload && typeof notif.payload === 'object' ? notif.payload.target_scope : null) ||
    'ALL';
  const targetRole = String(rawScope).toUpperCase().trim();

  if (!targetRole || targetRole === 'ALL') return true;

  if (targetRole === 'WALI_KELAS') {
    return Boolean(ctx.isHomeroomTeacher || ctx.homeroomClass);
  }

  if (targetRole === 'GURU_SMP' || targetRole === 'GURU_SMA') {
    if (currentRole && currentRole !== 'GURU') return false;
    const desired: ServerNotificationTeachingLevel = targetRole === 'GURU_SMP' ? 'SMP' : 'SMA';
    const levels = extractServerTeachingLevels(ctx.teachingAssignment, ctx.position, [
      ctx.homeroomClass,
      ...(ctx.scheduleClassNames || []),
    ]);
    return levels.has(desired);
  }

  if (!currentRole) return true;
  if (targetRole === currentRole) return true;
  if (currentRole === 'OPERATOR' && targetRole === 'ADMIN') return true;
  return false;
}

/**
 * Resolves eligible user IDs for Web Push delivery from standard roles as well as
 * sub-targets (`GURU_SMP`, `GURU_SMA`, `WALI_KELAS`) using `users`, `homeroom_assignments`,
 * and `teaching_schedules`.
 */
export async function resolveTargetUserIdsByScopes(rawTargets: string[]): Promise<string[]> {
  const normalizedTargets = rawTargets.map((r) => String(r).toUpperCase().trim()).filter(Boolean);
  if (normalizedTargets.length === 0) return [];

  if (normalizedTargets.includes('ALL')) {
    const { data: allActiveUsers } = await serverSupabase
      .from('users')
      .select('id, account_status');
    return (allActiveUsers || [])
      .filter((u: any) => !u.account_status || u.account_status === 'ACTIVE')
      .map((u: any) => u.id);
  }

  const needsSmp = normalizedTargets.includes('GURU_SMP');
  const needsSma = normalizedTargets.includes('GURU_SMA');
  const needsWali = normalizedTargets.includes('WALI_KELAS');
  const directRoles = normalizedTargets.filter(
    (r) => r !== 'GURU_SMP' && r !== 'GURU_SMA' && r !== 'WALI_KELAS'
  );

  const selectedIds = new Set<string>();

  if (directRoles.length > 0) {
    const queryRoles = new Set<string>(directRoles);
    if (queryRoles.has('ADMIN')) queryRoles.add('OPERATOR');
    const { data: roleUsers } = await serverSupabase
      .from('users')
      .select('id, role, account_status')
      .in('role', Array.from(queryRoles));

    (roleUsers || [])
      .filter((u: any) => !u.account_status || u.account_status === 'ACTIVE')
      .forEach((u: any) => selectedIds.add(u.id));
  }

  if (needsWali || needsSmp || needsSma) {
    const [homeroomRes, guruRes, schedRes] = await Promise.all([
      serverSupabase
        .from('homeroom_assignments')
        .select('teacher_id, class_name, is_active')
        .eq('is_active', true),
      needsSmp || needsSma
        ? serverSupabase
            .from('users')
            .select('id, role, position, teaching_assignment, account_status')
            .eq('role', 'GURU')
        : Promise.resolve({ data: [] as any[], error: null }),
      needsSmp || needsSma
        ? serverSupabase.from('teaching_schedules').select('teacher_user_id, class_name')
        : Promise.resolve({ data: [] as any[], error: null }),
    ]);

    const homeroomByUser = new Map<string, string[]>();
    (homeroomRes.data || []).forEach((row: any) => {
      if (!row?.teacher_id) return;
      const list = homeroomByUser.get(row.teacher_id) || [];
      if (row.class_name) list.push(String(row.class_name));
      homeroomByUser.set(row.teacher_id, list);
    });

    if (needsWali) {
      homeroomByUser.forEach((_classes, teacherId) => {
        selectedIds.add(teacherId);
      });
    }

    if (needsSmp || needsSma) {
      const schedulesByUser = new Map<string, string[]>();
      (schedRes.data || []).forEach((row: any) => {
        if (!row?.teacher_user_id || !row?.class_name) return;
        const list = schedulesByUser.get(row.teacher_user_id) || [];
        list.push(String(row.class_name));
        schedulesByUser.set(row.teacher_user_id, list);
      });

      (guruRes.data || [])
        .filter((teacher: any) => !teacher.account_status || teacher.account_status === 'ACTIVE')
        .forEach((teacher: any) => {
        const extraClasses = [
          ...(homeroomByUser.get(teacher.id) || []),
          ...(schedulesByUser.get(teacher.id) || []),
        ];
        const levels = extractServerTeachingLevels(
          teacher.teaching_assignment,
          teacher.position,
          extraClasses
        );
        if ((needsSmp && levels.has('SMP')) || (needsSma && levels.has('SMA'))) {
          selectedIds.add(teacher.id);
        }
      });
    }
  }

  return Array.from(selectedIds);
}
