import { getErrorDefinition } from '../config/error-codes';
import type { ErrorDefinition } from '../config/error-codes';
import type { LeaveRequest, LeaveType } from '../types/database.types';

export interface LeaveValidationResult {
  isValid: boolean;
  error?: ErrorDefinition;
}

const VAGUE_FILLER_WORDS = new Set([
  'izin',
  'ijin',
  'tidak',
  'tak',
  'bisa',
  'dapat',
  'masuk',
  'hadir',
  'kerja',
  'mengajar',
  'hari',
  'ini',
  'besok',
  'karena',
  'sebab',
  'dikarenakan',
  'ada',
  'lagi',
  'sedang',
  'keperluan',
  'kepentingan',
  'urusan',
  'agenda',
  'acara',
  'kegiatan',
  'hal',
  'pribadi',
  'keluarga',
  'rumah',
  'penting',
  'mendadak',
  'mendesak',
  'darurat',
  'halangan',
  'alasan',
  'sesuatu',
  'tertentu',
  'mohon',
  'minta',
  'maaf',
  'pak',
  'bu',
  'bapak',
  'ibu',
  'kepsek',
  'kepala',
  'sekolah',
  'saya',
  'kami',
  'yang',
  'dan',
  'atau',
  'di',
  'ke',
  'dari',
  'untuk',
  'buat',
  'ya',
]);

export class LeaveValidationService {
  /**
   * Detects unfilled template placeholders or generic vague phrases that lack concrete details.
   */
  public static isVagueLeaveReason(reason: string): boolean {
    if (!reason || !reason.trim()) return true;

    // Strip optional system-generated jam-izin prefix before checking meaningful words
    const withoutTimePrefix = reason.replace(/^\[Izin\s+Pukul[^\]]+\]\s*/i, '').trim();
    if (!withoutTimePrefix) return true;

    // Reject if user left template brackets or ellipsis placeholders unedited
    if (/\[[^\]]+\]|\.\.\./.test(withoutTimePrefix)) {
      return true;
    }

    const words = withoutTimePrefix
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean);

    const concreteWords = words.filter((word) => !VAGUE_FILLER_WORDS.has(word));
    const concreteLength = concreteWords.join(' ').length;

    return concreteWords.length === 0 || concreteLength < 6;
  }

  /**
   * Validates leave request date range, overlaps, reason length, and clarity rules
   */
  public static validateLeaveRequest(
    startDateStr: string,
    endDateStr: string,
    reason: string,
    existingActiveLeaves: LeaveRequest[] = [],
    leaveType?: LeaveType
  ): LeaveValidationResult {
    const start = new Date(startDateStr);
    const end = new Date(endDateStr);

    // Rule 1: End date cannot be before start date (LEV_001)
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) {
      return {
        isValid: false,
        error: getErrorDefinition('LEV_001'),
      };
    }

    // Rule 2: Minimum reason length 10 characters (LEV_004)
    if (!reason || reason.trim().length < 10) {
      return {
        isValid: false,
        error: getErrorDefinition('LEV_004'),
      };
    }

    // Rule 3: Check overlap with active leaves (LEV_003)
    for (const leave of existingActiveLeaves) {
      if (leave.approval_status !== 'REJECTED') {
        const leaveStart = new Date(leave.start_date);
        const leaveEnd = new Date(leave.end_date);

        const isOverlapping =
          (start >= leaveStart && start <= leaveEnd) ||
          (end >= leaveStart && end <= leaveEnd) ||
          (start <= leaveStart && end >= leaveEnd);

        if (isOverlapping) {
          return {
            isValid: false,
            error: getErrorDefinition('LEV_003'),
          };
        }
      }
    }

    // Rule 4: For IZIN requests, reject overly vague/generic reasons so Kepsek knows the real purpose
    if (leaveType === 'IZIN' && LeaveValidationService.isVagueLeaveReason(reason)) {
      return {
        isValid: false,
        error: getErrorDefinition('LEV_005'),
      };
    }

    return { isValid: true };
  }
}