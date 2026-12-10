/**
 * SMART ABSENSI GURU — BIOMETRIC 200-POINT UNLOCK GATE (JAKARTA CALENDAR MONTH WIB)
 * Enforces uniform merit-based unlock across ALL roles (ADMIN, OPERATOR, KEPSEK, GURU):
 * - Biometric Fingerprint stays locked (with Lock UI) while current Jakarta calendar month points < 200.
 * - Unlocks immediately once active month points reach >= 200 (resetting cleanly every 1st of month WIB).
 * - Immune to history month-picker filters by locking strictly to Asia/Jakarta YYYY-MM.
 */

import type { TeacherPointLog } from '../types/database.types';
import { getTodayDateInJakarta } from './time.utils';

export const BIOMETRIC_UNLOCK_MIN_POINTS = 200;

export interface BiometricPointsGateResult {
  isUnlocked: boolean;
  currentPoints: number;
  requiredPoints: number;
  remainingPoints: number;
  progressPct: number;
  currentMonthWib: string;
  lockReason: string;
}

/**
 * Registers canonical deduplication identifiers for a point log and returns false if already seen.
 */
function registerUniquePointLog(
  log: TeacherPointLog,
  seenKeys: Set<string>,
  rawDateOverride?: string
): boolean {
  const itemId = log.id ? `id:${String(log.id).trim()}` : '';
  const idemKey = log.idempotency_key ? `idem:${String(log.idempotency_key).trim()}` : '';
  const rawDate = rawDateOverride ?? String(log.date || log.created_at || '').trim();
  const fallbackKey =
    !itemId && !idemKey
      ? `fb:${log.user_id || ''}_${rawDate}_${log.activity_type || ''}_${log.points}`
      : '';

  if (
    (itemId && seenKeys.has(itemId)) ||
    (idemKey && seenKeys.has(idemKey)) ||
    (fallbackKey && seenKeys.has(fallbackKey))
  ) {
    return false;
  }

  if (itemId) seenKeys.add(itemId);
  if (idemKey) seenKeys.add(idemKey);
  if (fallbackKey) seenKeys.add(fallbackKey);
  return true;
}

/**
 * Merges optional personal + global point log arrays without double-counting identical log IDs or idempotency keys.
 */
export function mergeUniquePointLogs(
  primaryLogs?: TeacherPointLog[] | null,
  secondaryLogs?: TeacherPointLog[] | null
): TeacherPointLog[] {
  const seenKeys = new Set<string>();
  const combined: TeacherPointLog[] = [];

  const pushUnique = (list?: TeacherPointLog[] | null) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (!item || !registerUniquePointLog(item, seenKeys)) continue;
      combined.push(item);
    }
  };

  pushUnique(primaryLogs);
  pushUnique(secondaryLogs);
  return combined;
}

/**
 * Computes active user's verified net points strictly for the active Jakarta calendar month (YYYY-MM).
 */
export function calculateCurrentJakartaMonthPoints(
  userId?: string | null,
  pointLogs?: TeacherPointLog[] | null,
  referenceDate?: Date | string
): { currentMonthWib: string; currentPoints: number } {
  const currentMonthWib = getTodayDateInJakarta(referenceDate).substring(0, 7);
  if (!userId || !Array.isArray(pointLogs) || pointLogs.length === 0) {
    return { currentMonthWib, currentPoints: 0 };
  }

  let netPoints = 0;
  const seenLogKeys = new Set<string>();

  for (const log of pointLogs) {
    if (!log || log.user_id !== userId) continue;
    if (log.status === 'VOIDED') continue;
    const rawDate = String(log.date || log.created_at || '').trim();
    if (!rawDate.startsWith(currentMonthWib)) continue;
    if (!registerUniquePointLog(log, seenLogKeys, rawDate)) continue;

    const pts = Number(log.points);
    if (!isNaN(pts) && isFinite(pts)) {
      netPoints += pts;
    }
  }

  return {
    currentMonthWib,
    currentPoints: Math.max(0, Math.round(netPoints)),
  };
}

/**
 * Evaluates whether Biometric Fingerprint Attendance is unlocked for any user (GURU, ADMIN, KEPSEK, OPERATOR).
 */
export function evaluateBiometricPointsGate(params: {
  userId?: string | null;
  pointLogs?: TeacherPointLog[] | null;
  secondaryPointLogs?: TeacherPointLog[] | null;
  referenceDate?: Date | string;
  requiredPoints?: number;
}): BiometricPointsGateResult {
  const required =
    typeof params.requiredPoints === 'number' && params.requiredPoints > 0
      ? Math.round(params.requiredPoints)
      : BIOMETRIC_UNLOCK_MIN_POINTS;

  const mergedLogs = params.secondaryPointLogs
    ? mergeUniquePointLogs(params.pointLogs, params.secondaryPointLogs)
    : params.pointLogs;

  const { currentMonthWib, currentPoints } = calculateCurrentJakartaMonthPoints(
    params.userId,
    mergedLogs,
    params.referenceDate
  );

  const isUnlocked = currentPoints >= required;
  const remainingPoints = Math.max(0, required - currentPoints);
  const progressPct = Math.min(100, Math.round((currentPoints / required) * 100));

  const lockReason = isUnlocked
    ? `Fitur Sidik Jari terbuka (${currentPoints}/${required} Poin bulan ${currentMonthWib} WIB).`
    : `Fitur Sidik Jari terkunci. Kumpulkan minimal ${required} poin bulan ini (${currentMonthWib} WIB) via Scan QR sekolah. Poin Anda saat ini: ${currentPoints}/${required} Poin (kurang ${remainingPoints} poin).`;

  return {
    isUnlocked,
    currentPoints,
    requiredPoints: required,
    remainingPoints,
    progressPct,
    currentMonthWib,
    lockReason,
  };
}
