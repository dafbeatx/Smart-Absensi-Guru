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
export const BIOMETRIC_REDEEM_ACTIVITY_TYPE = 'BIOMETRIC_REDEEM';

export interface MonthlyPointBreakdownItem {
  month: string;
  label: string;
  earnedPoints: number;
  penaltyPoints: number;
  netPoints: number;
  redeemedForMonth: number;
  entryCount: number;
}

export interface BiometricRedemptionRecord {
  id: string;
  date: string;
  monthTarget: string;
  monthLabel: string;
  pointsSpent: number;
  title: string;
  createdAt: string;
}

export interface BiometricPointsGateResult {
  isUnlocked: boolean;
  currentPoints: number;
  requiredPoints: number;
  remainingPoints: number;
  progressPct: number;
  currentMonthWib: string;
  lockReason: string;
  monthlyRedeemedTopup: number;
  effectiveMonthlyPoints: number;
  accumulatedBalance: number;
  totalEarnedAllTime: number;
  totalRedeemedAllTime: number;
  previousAccumulatedAvailable: number;
  shortfallPoints: number;
  canRedeemFromAccumulation: boolean;
  monthlyBreakdown: MonthlyPointBreakdownItem[];
  redemptionHistory: BiometricRedemptionRecord[];
}

const INDONESIAN_MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatIndonesianMonthLabel(yearMonth: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(String(yearMonth || '').trim());
  if (!match) return yearMonth || '-';
  const year = match[1];
  const monthIdx = parseInt(match[2], 10) - 1;
  const monthName = INDONESIAN_MONTH_NAMES[monthIdx] || match[2];
  return `${monthName} ${year}`;
}

export function extractBiometricRedeemMonthTarget(log: TeacherPointLog): string {
  const srcMatch = /^BIOMETRIC_MONTH:(\d{4}-\d{2})$/.exec(String(log.source || '').trim());
  if (srcMatch) return srcMatch[1];

  const idemMatch = /:(\d{4}-\d{2})(?::|$)/.exec(String(log.idempotency_key || '').trim());
  if (idemMatch) return idemMatch[1];

  const rawDate = String(log.date || log.created_at || '').trim();
  return rawDate.length >= 7 ? rawDate.slice(0, 7) : '';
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
    if (log.activity_type === BIOMETRIC_REDEEM_ACTIVITY_TYPE) continue;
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
 * Evaluates whether Biometric Fingerprint Attendance is unlocked for any user (GURU, ADMIN, KEPSEK, OPERATOR),
 * along with private cross-month point accumulation breakdown and shortfall redemption eligibility.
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

  const currentMonthWib = getTodayDateInJakarta(params.referenceDate).substring(0, 7);
  const mergedLogs = params.secondaryPointLogs
    ? mergeUniquePointLogs(params.pointLogs, params.secondaryPointLogs)
    : params.pointLogs || [];

  const seenLogKeys = new Set<string>();
  const monthBuckets = new Map<
    string,
    { earnedPoints: number; penaltyPoints: number; netPoints: number; redeemedForMonth: number; entryCount: number }
  >();
  const redemptionHistory: BiometricRedemptionRecord[] = [];

  let currentMonthNet = 0;
  let previousMonthsNet = 0;
  let monthlyRedeemedTopup = 0;
  let totalRedeemedAllTime = 0;

  const ensureBucket = (ym: string) => {
    let b = monthBuckets.get(ym);
    if (!b) {
      b = { earnedPoints: 0, penaltyPoints: 0, netPoints: 0, redeemedForMonth: 0, entryCount: 0 };
      monthBuckets.set(ym, b);
    }
    return b;
  };

  for (const log of mergedLogs) {
    if (!log || !params.userId || log.user_id !== params.userId) continue;
    if (log.status === 'VOIDED') continue;
    const rawDate = String(log.date || log.created_at || '').trim();
    if (!registerUniquePointLog(log, seenLogKeys, rawDate)) continue;

    const pts = Number(log.points);
    if (isNaN(pts) || !isFinite(pts)) continue;
    const roundedPts = Math.round(pts);

    if (log.activity_type === BIOMETRIC_REDEEM_ACTIVITY_TYPE) {
      const spent = Math.abs(roundedPts);
      const monthTarget = extractBiometricRedeemMonthTarget(log) || currentMonthWib;
      if (monthTarget > currentMonthWib) continue;

      totalRedeemedAllTime += spent;
      if (monthTarget === currentMonthWib) {
        monthlyRedeemedTopup += spent;
      }
      ensureBucket(monthTarget).redeemedForMonth += spent;

      redemptionHistory.push({
        id: String(log.id || `${rawDate}_${spent}`),
        date: rawDate.slice(0, 10),
        monthTarget,
        monthLabel: formatIndonesianMonthLabel(monthTarget),
        pointsSpent: spent,
        title: log.title || `Tukar Poin Akses Sidik Jari (${formatIndonesianMonthLabel(monthTarget)})`,
        createdAt: String(log.created_at || rawDate),
      });
      continue;
    }

    const logMonth = rawDate.length >= 7 ? rawDate.slice(0, 7) : currentMonthWib;
    // Exclude future months relative to referenceDate (e.g. WIB month boundary tests)
    if (logMonth > currentMonthWib) continue;

    const bucket = ensureBucket(logMonth);
    bucket.entryCount += 1;
    bucket.netPoints += roundedPts;
    if (roundedPts >= 0) bucket.earnedPoints += roundedPts;
    else bucket.penaltyPoints += roundedPts;

    if (logMonth === currentMonthWib) {
      currentMonthNet += roundedPts;
    } else {
      previousMonthsNet += roundedPts;
    }
  }

  const currentPoints = Math.max(0, currentMonthNet);
  const previousNetClamped = Math.max(0, previousMonthsNet);
  const totalEarnedAllTime = Math.max(0, previousNetClamped + currentPoints);
  const accumulatedBalance = Math.max(0, totalEarnedAllTime - totalRedeemedAllTime);
  const previousAccumulatedAvailable = Math.max(0, previousNetClamped - totalRedeemedAllTime);

  const effectiveMonthlyPoints = currentPoints + monthlyRedeemedTopup;
  const isUnlocked = effectiveMonthlyPoints >= required;
  const remainingPoints = Math.max(0, required - effectiveMonthlyPoints);
  const shortfallPoints = remainingPoints;
  const progressPct = Math.min(100, Math.round((effectiveMonthlyPoints / required) * 100));

  const canRedeemFromAccumulation =
    !isUnlocked &&
    shortfallPoints > 0 &&
    accumulatedBalance >= required &&
    previousAccumulatedAvailable >= shortfallPoints;

  const monthlyBreakdown: MonthlyPointBreakdownItem[] = Array.from(monthBuckets.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([month, data]) => ({
      month,
      label: formatIndonesianMonthLabel(month),
      earnedPoints: data.earnedPoints,
      penaltyPoints: data.penaltyPoints,
      netPoints: Math.max(0, data.netPoints),
      redeemedForMonth: data.redeemedForMonth,
      entryCount: data.entryCount,
    }));

  redemptionHistory.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  let lockReason: string;
  if (isUnlocked && monthlyRedeemedTopup > 0) {
    lockReason = `Akses Sidik Jari aktif (${currentPoints} poin bulan ${currentMonthWib} + ${monthlyRedeemedTopup} poin ditukar dari saldo akumulasi).`;
  } else if (isUnlocked) {
    lockReason = `Akses Sidik Jari aktif (${currentPoints}/${required} Poin bulan ${currentMonthWib} WIB).`;
  } else if (canRedeemFromAccumulation) {
    lockReason = `Poin bulan ${currentMonthWib} baru ${effectiveMonthlyPoints}/${required} Poin. Anda memiliki saldo akumulasi ${accumulatedBalance} poin — tukar kekurangan ${shortfallPoints} poin dari saldo akumulasi untuk membuka Sidik Jari bulan ini.`;
  } else {
    lockReason = `Akses Sidik Jari terkunci. Kumpulkan minimal ${required} poin bulan ini (${currentMonthWib} WIB) atau saldo akumulasi minimal ${required} poin melalui Scan QR sekolah. Poin bulan ini: ${currentPoints}/${required} Poin (Saldo akumulasi: ${accumulatedBalance} poin).`;
  }

  return {
    isUnlocked,
    currentPoints,
    requiredPoints: required,
    remainingPoints,
    progressPct,
    currentMonthWib,
    lockReason,
    monthlyRedeemedTopup,
    effectiveMonthlyPoints,
    accumulatedBalance,
    totalEarnedAllTime,
    totalRedeemedAllTime,
    previousAccumulatedAvailable,
    shortfallPoints,
    canRedeemFromAccumulation,
    monthlyBreakdown,
    redemptionHistory,
  };
}
