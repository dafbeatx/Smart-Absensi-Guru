import type { UserProfile } from '../types/database.types';

export const EWS_THRESHOLDS = {
  COACHING_LATE_COUNT: 8, // >= 8x terlambat -> Perlu Pembinaan
  HIGH_RISK_LATE_COUNT: 16, // >= 16x terlambat -> Risiko Tinggi
  COACHING_UNEXCUSED_COUNT: 2, // >= 2x tanpa keterangan -> Perlu Pembinaan
  HIGH_RISK_UNEXCUSED_COUNT: 4, // >= 4x tanpa keterangan -> Risiko Tinggi
};

export function evaluateEwsTeacherRisk(
  lateCount: number,
  unexcusedCount: number
): 'HIGH' | 'MEDIUM' | null {
  if (
    lateCount >= EWS_THRESHOLDS.HIGH_RISK_LATE_COUNT ||
    unexcusedCount >= EWS_THRESHOLDS.HIGH_RISK_UNEXCUSED_COUNT
  ) {
    return 'HIGH';
  }
  if (
    lateCount >= EWS_THRESHOLDS.COACHING_LATE_COUNT ||
    unexcusedCount >= EWS_THRESHOLDS.COACHING_UNEXCUSED_COUNT
  ) {
    return 'MEDIUM';
  }
  return null;
}

export interface EwsAlertTeacher {
  teacher: UserProfile;
  lateCount: number;
  unexcusedCount: number;
  totalAbsences: number;
  riskLevel: 'HIGH' | 'MEDIUM';
  lastLateDate?: string;
}
