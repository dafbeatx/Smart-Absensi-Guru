import { CONSTANTS } from '../config/constants';
import type { HolidayRecord, SystemSettings } from '../types/database.types';

/**
 * Helper utility for formatting and sanitizing time values for HTML5 <input type="time">
 * and intelligent attendance status evaluation (HADIR vs TERLAMBAT).
 */

/**
 * Converts any time string ("07:48", "07.48.15", "07:15:00") into total minutes from midnight for bulletproof time comparisons.
 * Examples:
 * - "07:15" -> 435
 * - "07.48.15" -> 468
 */
export function timeToMinutes(timeStr: unknown): number {
  if (!timeStr) return 0;
  const str = String(timeStr).replace(/\./g, ':').trim();
  const parts = str.split(':');
  if (parts.length >= 2) {
    const hours = parseInt(parts[0], 10) || 0;
    const minutes = parseInt(parts[1], 10) || 0;
    return hours * 60 + minutes;
  }
  return 0;
}

/**
 * Intelligently evaluates whether a check-in time is HADIR (On Time) or TERLAMBAT (Late).
 * If check-in time is strictly greater than checkinEnd (default from system settings / 07:30), returns 'TERLAMBAT'.
 */
export function evaluateAttendanceStatus(
  checkInTime: string | null | undefined,
  checkinEnd: string = CONSTANTS.DEFAULTS.WORK_CHECKIN_END,
  currentStatus?: string
): 'HADIR' | 'TERLAMBAT' | 'IZIN' | 'SAKIT' | 'DINAS_LUAR' | 'ALFA' {
  if (currentStatus && currentStatus !== 'HADIR' && currentStatus !== 'TERLAMBAT' && currentStatus !== 'BELUM_ABSEN') {
    return currentStatus as 'IZIN' | 'SAKIT' | 'DINAS_LUAR' | 'ALFA';
  }

  if (!checkInTime) {
    return currentStatus === 'TERLAMBAT' ? 'TERLAMBAT' : (currentStatus as 'HADIR' || 'HADIR');
  }

  const checkInMin = timeToMinutes(checkInTime);
  const cutoffMin = timeToMinutes(checkinEnd);

  if (checkInMin > cutoffMin) {
    return 'TERLAMBAT';
  }

  return 'HADIR';
}

/**
 * Menghasilkan jam presensi masuk terlambat secara acak (random)
 * di atas batas jam 07:30 WIB sampai maksimal 08:00 WIB (rentang 07:31:00 s/d 08:00:00).
 * Menjamin jam presensi masuk tidak serentak/sama antar-guru dan tetap terklasifikasi sebagai 'TERLAMBAT' (0 Poin).
 *
 * @param seed Optional string seed (misal `${userId}_${date}`) untuk konsistensi/idempotency jika dihitung ulang
 * @returns string waktu "HH:mm:ss" di rentang > 07:30:00 dan <= 08:00:00 (contoh: "07:34:18", "07:49:22", "07:58:05")
 */
export function generateRandomLateCheckInTime(
  seed?: string,
  minHhMm: string = '07:31',
  maxHhMm: string = '08:00'
): string {
  let rand = Math.random();
  if (seed) {
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
      hash = (hash << 5) - hash + seed.charCodeAt(i);
      hash |= 0;
    }
    const x = Math.sin(hash) * 10000;
    rand = x - Math.floor(x);
  }

  const parseToSec = (hhmm: string, fallbackSec: number): number => {
    const clean = String(hhmm || '').trim().slice(0, 5);
    const parts = clean.split(':');
    if (parts.length < 2) return fallbackSec;
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    if (isNaN(h) || isNaN(m)) return fallbackSec;
    return Math.max(0, Math.min(23 * 3600 + 59 * 60, h * 3600 + m * 60));
  };

  // Default rentang detik: 07:31:00 (27060s) s/d 08:00:00 (28800s)
  const rawMinSec = parseToSec(minHhMm, 7 * 3600 + 31 * 60);
  const rawMaxSec = parseToSec(maxHhMm, 8 * 3600);
  const minSec = Math.min(rawMinSec, rawMaxSec);
  const maxSec = Math.max(rawMinSec, rawMaxSec);
  const chosenSec = Math.floor(minSec + rand * (maxSec - minSec + 1));
  const clampedSec = Math.min(Math.max(chosenSec, minSec), maxSec);

  const hours = Math.floor(clampedSec / 3600);
  const minutes = Math.floor((clampedSec % 3600) / 60);
  const seconds = clampedSec % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Menentukan jam pulang yang dicatat untuk Auto Absen Pulang berdasarkan hari (Jumat vs Senin-Kamis)
 * dan kebijakan pengaturan admin (FOLLOW_SCHEDULE vs CUSTOM).
 */
export function resolveAutoCheckoutTimeHhMm(
  isFriday: boolean,
  settings?: Partial<SystemSettings> | null
): string {
  if (settings?.auto_checkout_time_mode === 'CUSTOM') {
    const customTarget = isFriday
      ? settings.auto_checkout_custom_friday_time
      : settings.auto_checkout_custom_time;
    const formatted = formatTimeForInput(customTarget, '');
    if (formatted) return formatted;
  }
  const fallback = isFriday ? CONSTANTS.DEFAULTS.FRIDAY_CHECKOUT_START : CONSTANTS.DEFAULTS.WORK_CHECKOUT_START;
  const scheduled = isFriday ? settings?.friday_checkout_start : settings?.work_checkout_start;
  return formatTimeForInput(scheduled, fallback);
}

/**
 * Normalizes any time or date-time value (ISO string, HH:mm:ss, HH:mm)
 * into standard 24-hour "HH:mm" format required by HTML5 <input type="time">.
 */
export function formatTimeForInput(value: unknown, defaultValue: string = ''): string {
  if (value === null || value === undefined) return defaultValue;

  const str = String(value).trim();
  if (!str) return defaultValue;

  if (str.includes('T')) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      const totalSeconds = d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
      const roundedMinutes = Math.round(totalSeconds / 60);
      const hours = String(Math.floor(roundedMinutes / 60) % 24).padStart(2, '0');
      const minutes = String(roundedMinutes % 60).padStart(2, '0');
      return `${hours}:${minutes}`;
    }
  }

  const normalizedStr = str.replace(/\./g, ':');
  const timeMatch = normalizedStr.match(/(\d{1,2}):(\d{2})/);
  if (timeMatch) {
    const hours = String(timeMatch[1]).padStart(2, '0');
    const minutes = String(timeMatch[2]).padStart(2, '0');
    return `${hours}:${minutes}`;
  }

  return defaultValue;
}

export function toJakartaIsoString(dateOrStr?: string | Date): string {
  if (!dateOrStr) {
    const now = new Date();
    const jakartaDate = getTodayDateInJakarta(now);
    const jakartaTime = getCurrentTimeInJakarta('Asia/Jakarta');
    return `${jakartaDate}T${jakartaTime}+07:00`;
  }

  if (typeof dateOrStr === 'string') {
    const clean = dateOrStr.trim();
    if (clean.includes('+') || clean.endsWith('Z')) {
      return clean;
    }
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(clean)) {
      return `${clean}:00+07:00`;
    }
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(clean)) {
      return `${clean}+07:00`;
    }
    const d = new Date(clean);
    if (!isNaN(d.getTime())) {
      const jakartaDate = getTodayDateInJakarta(d);
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(d);
      return `${jakartaDate}T${parts}+07:00`;
    }
    return clean;
  }

  if (dateOrStr instanceof Date) {
    const jakartaDate = getTodayDateInJakarta(dateOrStr);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(dateOrStr);
    return `${jakartaDate}T${parts}+07:00`;
  }

  return new Date().toISOString();
}

/**
 * Formats any ISO/Date into a clean Indonesian date-time string strictly in Asia/Jakarta (WIB).
 * e.g. "11 Sep 2026, 00:30 WIB"
 */
export function formatJakartaDateTime(dateOrStr?: string | Date | null): string {
  if (!dateOrStr) return '-';
  try {
    const d = typeof dateOrStr === 'string' ? new Date(dateOrStr) : dateOrStr;
    if (isNaN(d.getTime())) return String(dateOrStr);
    return (
      new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(d) + ' WIB'
    );
  } catch {
    return String(dateOrStr);
  }
}

/**
 * Returns today's date string formatted as "YYYY-MM-DD" strictly in Asia/Jakarta timezone (WIB/GMT+7).
 * Avoids the bug where Date.prototype.toISOString().split('T')[0] yields yesterday's date between 00:00 - 06:59 WIB.
 */
export function getTodayDateInJakarta(dateOrTimeZone?: Date | string, timeZone: string = 'Asia/Jakarta'): string {
  try {
    let d = new Date();
    let tz = timeZone;

    if (dateOrTimeZone instanceof Date) {
      d = dateOrTimeZone;
    } else if (typeof dateOrTimeZone === 'string') {
      if (dateOrTimeZone.includes('/')) {
        tz = dateOrTimeZone;
      } else {
        const parsed = new Date(dateOrTimeZone);
        if (!isNaN(parsed.getTime())) {
          d = parsed;
        }
      }
    }

    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(d);
  } catch {
    const d = dateOrTimeZone instanceof Date ? dateOrTimeZone : new Date();
    return d.toISOString().substring(0, 10);
  }
}

/**
 * Returns current time string formatted as "HH:mm:ss" strictly in Asia/Jakarta timezone (WIB/GMT+7).
 */
export function getCurrentTimeInJakarta(timeZone: string = 'Asia/Jakarta'): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    return formatter.format(new Date());
  } catch {
    const d = new Date();
    return [d.getHours(), d.getMinutes(), d.getSeconds()]
      .map((n) => String(n).padStart(2, '0'))
      .join(':');
  }
}

/**
 * Returns time string formatted as "HH:mm:ss" strictly in Asia/Jakarta timezone (WIB/GMT+7)
 * for a specific Date, ISO string, or current time if omitted.
 */
export function getTimeInJakarta(dateOrStr?: Date | string, timeZone: string = 'Asia/Jakarta'): string {
  try {
    let d = new Date();
    if (dateOrStr instanceof Date) {
      d = dateOrStr;
    } else if (typeof dateOrStr === 'string' && dateOrStr.trim()) {
      const clean = dateOrStr.trim();
      if (/^\d{1,2}[:.]\d{2}([:.]\d{2})?$/.test(clean)) {
        const parts = clean.replace(/\./g, ':').split(':');
        const h = parts[0].padStart(2, '0');
        const m = parts[1].padStart(2, '0');
        const s = (parts[2] || '00').padStart(2, '0');
        return `${h}:${m}:${s}`;
      }
      const parsed = new Date(clean);
      if (!isNaN(parsed.getTime())) {
        d = parsed;
      }
    }

    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    return formatter.format(d);
  } catch {
    const d = dateOrStr instanceof Date ? dateOrStr : new Date();
    return [d.getHours(), d.getMinutes(), d.getSeconds()]
      .map((n) => String(n).padStart(2, '0'))
      .join(':');
  }
}

/**
 * Returns day of week (0=Sunday, 1=Monday, ..., 5=Friday, 6=Saturday) strictly in Asia/Jakarta timezone (WIB).
 */
export function getJakartaDayOfWeek(dateOrStr?: Date | string): number {
  try {
    const dateStr = getTodayDateInJakarta(dateOrStr);
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const d = parseInt(parts[2], 10);
      return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    }
    const d = dateOrStr instanceof Date ? dateOrStr : new Date();
    return d.getDay();
  } catch {
    return new Date().getDay();
  }
}

export interface AutoAttendanceFlagsInput {
  attendance_source?: string | null;
  verification_method?: string | null;
  is_auto_attendance?: boolean | null;
  notes?: string | null;
  check_in_time?: string | null;
  check_out_time?: string | null;
}

/**
 * Mengembalikan true bila record absensi berasal dari penandaan otomatis sistem (SYSTEM_AUTO),
 * sehingga masih boleh digantikan oleh absen fisik mandiri guru atau pengajuan izin resmi.
 */
export function isAutoAttendanceRecord(record?: AutoAttendanceFlagsInput | null): boolean {
  if (!record) return false;
  return (
    record.attendance_source === 'SYSTEM_AUTO' ||
    record.verification_method === 'SYSTEM_AUTO' ||
    Boolean(record.is_auto_attendance) ||
    Boolean(record.notes && record.notes.includes('0 Poin'))
  );
}

/**
 * Mengembalikan true bila bagian check-in (masuk) masih berstatus otomatis sistem (belum scan fisik).
 */
export function isAutoCheckInRecord(record?: AutoAttendanceFlagsInput | null): boolean {
  if (!record || !record.check_in_time) return false;
  return isAutoAttendanceRecord(record);
}

/**
 * Mengembalikan true bila bagian check-out (pulang) diisi otomatis oleh sistem/Auto Pulang.
 */
export function isAutoCheckOutRecord(record?: AutoAttendanceFlagsInput | null): boolean {
  if (!record || !record.check_out_time) return false;
  return (
    isAutoAttendanceRecord(record) ||
    Boolean(record.notes && (record.notes.includes('Auto Pulang') || record.notes.includes('Pulang Tuntas')))
  );
}

export interface ValidateAttendanceTimeWindowParams {
  checkInTime?: string | null;
  checkOutTime?: string | null;
  timestamp?: string | Date;
  checkInStart?: string;
  workCheckoutStart?: string;
  fridayCheckoutStart?: string;
  isFriday?: boolean;
  bypassTimeWindow?: boolean;
  isAutoCheckIn?: boolean;
  isAutoCheckOut?: boolean;
}

export interface AttendanceTimeWindowValidationResult {
  isValid: boolean;
  action: 'CHECK_IN' | 'CHECK_OUT';
  rejectionCode?: 'BEFORE_CHECKIN_START' | 'CHECKOUT_TOO_EARLY' | 'ALREADY_COMPLETED';
  errorMessage?: string;
  currentJakartaTime: string;
  targetCheckoutStart: string;
  isFriday: boolean;
  isOverrideAutoCheckIn?: boolean;
  isOverrideAutoCheckOut?: boolean;
}

/**
 * Validates attendance scan time window against Jakarta time rules:
 * 1. Check-In is ONLY permitted starting from 06:00 WIB onwards.
 * 2. Check-Out window:
 *    - Friday: >= 10:00 WIB onwards
 *    - Other days: >= 12:00 WIB onwards
 * 3. Double-attendance protection:
 *    - If already physically checked in and attempts scan before checkout window -> REJECT ("harus nanti absensi pulang")
 *    - If check-in is only SYSTEM_AUTO (no physical scan yet) -> ALLOW override to genuine CHECK_IN
 *    - If both physical check-in and check-out are already completed -> REJECT (presensi lengkap, tidak bisa absen 2x)
 *    - If check-out was Auto Pulang -> ALLOW override with genuine physical CHECK_OUT scan in checkout window
 */
export function validateAttendanceTimeWindow(
  params: ValidateAttendanceTimeWindowParams
): AttendanceTimeWindowValidationResult {
  const currentJakartaTime = getTimeInJakarta(params.timestamp);
  const currentMin = timeToMinutes(currentJakartaTime);
  const isFri = typeof params.isFriday === 'boolean'
    ? params.isFriday
    : (getJakartaDayOfWeek(params.timestamp) === 5);

  const cinStart = (params.checkInStart || CONSTANTS.DEFAULTS.WORK_CHECKIN_START).slice(0, 5);
  const coutStart = (isFri
    ? (params.fridayCheckoutStart || CONSTANTS.DEFAULTS.FRIDAY_CHECKOUT_START)
    : (params.workCheckoutStart || CONSTANTS.DEFAULTS.WORK_CHECKOUT_START)).slice(0, 5);

  const cinStartMin = timeToMinutes(cinStart);
  const coutStartMin = timeToMinutes(coutStart);

  if (params.bypassTimeWindow) {
    if (params.isAutoCheckIn && (!params.checkOutTime || params.isAutoCheckOut)) {
      return {
        isValid: true,
        action: 'CHECK_IN',
        currentJakartaTime,
        targetCheckoutStart: coutStart,
        isFriday: isFri,
        isOverrideAutoCheckIn: true,
      };
    }
    return {
      isValid: true,
      action: params.checkInTime ? 'CHECK_OUT' : 'CHECK_IN',
      currentJakartaTime,
      targetCheckoutStart: coutStart,
      isFriday: isFri,
    };
  }

  // 1. Belum pernah check-in hari ini, ATAU check-in masih berupa catatan auto sistem (sebelum jam pulang)
  const canOverrideAutoAsCheckIn = Boolean(params.isAutoCheckIn && currentMin < coutStartMin);
  if (!params.checkInTime || canOverrideAutoAsCheckIn) {
    if (currentMin < cinStartMin) {
      return {
        isValid: false,
        action: 'CHECK_IN',
        rejectionCode: 'BEFORE_CHECKIN_START',
        errorMessage: `Absensi Ditolak! Presensi masuk belum dibuka. Presensi masuk sekolah hanya dapat dilakukan mulai pukul ${cinStart} WIB ke atas (Waktu Jakarta).`,
        currentJakartaTime,
        targetCheckoutStart: coutStart,
        isFriday: isFri,
      };
    }
    return {
      isValid: true,
      action: 'CHECK_IN',
      currentJakartaTime,
      targetCheckoutStart: coutStart,
      isFriday: isFri,
      isOverrideAutoCheckIn: canOverrideAutoAsCheckIn,
    };
  }

  // 2. Sudah pernah check-in hari ini
  // A. Cek apakah check-out juga sudah lengkap hari ini (kecuali Auto Pulang yang boleh diperbarui scan nyata)
  if (params.checkOutTime && !params.isAutoCheckOut) {
    const formattedIn = formatTimeForInput(params.checkInTime);
    const formattedOut = formatTimeForInput(params.checkOutTime);
    return {
      isValid: false,
      action: 'CHECK_OUT',
      rejectionCode: 'ALREADY_COMPLETED',
      errorMessage: `Absensi Ditolak! Anda sudah menyelesaikan presensi masuk (${formattedIn} WIB) dan presensi pulang (${formattedOut} WIB) hari ini. Presensi harian Anda telah lengkap dan tidak dapat melakukan absensi ganda.`,
      currentJakartaTime,
      targetCheckoutStart: coutStart,
      isFriday: isFri,
    };
  }

  // B. Cek apakah jam saat ini sudah mencapai jam kepulangan resmi (Jumat >= 10:00, Hari Lain >= 12:00)
  if (currentMin < coutStartMin) {
    const formattedIn = formatTimeForInput(params.checkInTime);
    const dayLabel = isFri ? "hari Jum'at" : "hari ini";
    return {
      isValid: false,
      action: 'CHECK_OUT',
      rejectionCode: 'CHECKOUT_TOO_EARLY',
      errorMessage: `Absensi Ditolak! Anda sudah melakukan absensi masuk pada pukul ${formattedIn} WIB. Jadwal absensi pulang ${dayLabel} baru dibuka mulai pukul ${coutStart} WIB ke atas (Waktu Jakarta). Anda harus melakukan absensi pulang nanti saat jam kepulangan telah tiba.`,
      currentJakartaTime,
      targetCheckoutStart: coutStart,
      isFriday: isFri,
    };
  }

  // C. Waktu kepulangan sudah tiba dan belum check-out (atau mengganti Auto Pulang) -> Valid Absen Pulang
  return {
    isValid: true,
    action: 'CHECK_OUT',
    currentJakartaTime,
    targetCheckoutStart: coutStart,
    isFriday: isFri,
    isOverrideAutoCheckOut: Boolean(params.checkOutTime && params.isAutoCheckOut),
  };
}

/**
 * Returns tomorrow's date string formatted as "YYYY-MM-DD" strictly in Asia/Jakarta timezone (WIB/GMT+7).
 */
export function getTomorrowDateInJakarta(timeZone: string = 'Asia/Jakarta'): string {
  try {
    const todayStr = getTodayDateInJakarta(undefined, timeZone);
    const parts = todayStr.split('-');
    if (parts.length === 3) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const d = parseInt(parts[2], 10);
      const tomorrow = new Date(y, m - 1, d + 1);
      return `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    }
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().substring(0, 10);
  } catch {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().substring(0, 10);
  }
}

export interface HolidayEvaluationEntry {
  id?: string;
  date: string;
  end_date?: string | null;
  name: string;
  is_holiday?: boolean;
  category_type?: string;
  type?: string;
  allow_attendance?: boolean | null;
}

export interface DateOffDayResult {
  isOff: boolean;
  reason: string;
  isHolidayAttendanceOpen?: boolean;
  holidayName?: string;
  matchedHoliday?: HolidayEvaluationEntry | null;
}

/**
 * Mengembalikan true apabila entri kalender adalah Hari Libur resmi (bukan Jadwal Agenda sekolah).
 */
export function isOfficialHolidayEntry(h?: HolidayEvaluationEntry | null): boolean {
  if (!h) return false;
  if (h.is_holiday === false) return false;
  if (h.category_type === 'SCHEDULE') return false;
  if (
    h.is_holiday === undefined &&
    (h.type === 'RAPAT' ||
      h.type === 'UJIAN' ||
      h.type === 'UPACARA' ||
      h.type === 'WORKSHOP' ||
      h.type === 'OTHER')
  ) {
    return false;
  }
  return true;
}

/**
 * Mengevaluasi apakah targetDateIso (YYYY-MM-DD WIB) masuk ke dalam rentang
 * `date <= targetDateIso <= COALESCE(end_date, date)`.
 */
export function isHolidayRangeMatch(
  holiday: Pick<HolidayEvaluationEntry, 'date' | 'end_date'> | null | undefined,
  targetDateIso: string
): boolean {
  if (!holiday || !holiday.date || !targetDateIso) return false;
  const startDate = String(holiday.date).trim().slice(0, 10);
  const rawEnd = holiday.end_date ? String(holiday.end_date).trim().slice(0, 10) : '';
  const effectiveEnd = rawEnd && rawEnd >= startDate ? rawEnd : startDate;
  return startDate <= targetDateIso && targetDateIso <= effectiveEnd;
}

/**
 * Memformat rentang tanggal libur/agenda Indonesia singkat (mis. "23 Des 2026" atau "23 Des 2026 – 2 Jan 2027").
 */
export function formatHolidayDateRange(startDate: string, endDate?: string | null): string {
  const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const fmtOne = (iso: string): string => {
    const clean = String(iso || '').trim().slice(0, 10);
    const parts = clean.split('-');
    if (parts.length !== 3) return clean;
    const y = parts[0];
    const m = parseInt(parts[1], 10);
    const d = parseInt(parts[2], 10);
    if (Number.isNaN(m) || Number.isNaN(d) || m < 1 || m > 12) return clean;
    return `${d} ${shortMonths[m - 1]} ${y}`;
  };
  const cleanStart = String(startDate || '').trim().slice(0, 10);
  const cleanEnd = endDate ? String(endDate).trim().slice(0, 10) : '';
  if (!cleanEnd || cleanEnd <= cleanStart) {
    return fmtOne(cleanStart);
  }
  return `${fmtOne(cleanStart)} – ${fmtOne(cleanEnd)}`;
}

/**
 * Mengembalikan true jika rentang tanggal (YYYY-MM-DD WIB) mencakup hari tertentu (0=Minggu .. 6=Sabtu) atau akhir pekan.
 */
function parseIsoDateUtc(iso: string): Date | null {
  const clean = String(iso || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(dt.getTime()) || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return dt;
}

export function getIsoDateDayOfWeek(dateIso: string): number | null {
  const dt = parseIsoDateUtc(dateIso);
  return dt ? dt.getUTCDay() : null;
}

export function doesDateRangeIncludeSaturday(startDate: string, endDate?: string | null): boolean {
  const startDt = parseIsoDateUtc(startDate);
  if (!startDt) return false;
  const cleanEnd = endDate ? String(endDate).trim().slice(0, 10) : '';
  const endDt = cleanEnd && cleanEnd >= String(startDate).trim().slice(0, 10) ? parseIsoDateUtc(cleanEnd) : startDt;
  if (!endDt) return startDt.getUTCDay() === 6;

  const totalDays = Math.min(370, Math.floor((endDt.getTime() - startDt.getTime()) / 86_400_000));
  for (let offset = 0; offset <= totalDays; offset += 1) {
    const check = new Date(startDt.getTime() + offset * 86_400_000);
    if (check.getUTCDay() === 6) return true;
  }
  return false;
}

export function doesDateRangeIncludeWeekend(startDate: string, endDate?: string | null): boolean {
  const startDt = parseIsoDateUtc(startDate);
  if (!startDt) return false;
  const cleanEnd = endDate ? String(endDate).trim().slice(0, 10) : '';
  const endDt = cleanEnd && cleanEnd >= String(startDate).trim().slice(0, 10) ? parseIsoDateUtc(cleanEnd) : startDt;
  if (!endDt) {
    const dow = startDt.getUTCDay();
    return dow === 0 || dow === 6;
  }

  const totalDays = Math.min(370, Math.floor((endDt.getTime() - startDt.getTime()) / 86_400_000));
  for (let offset = 0; offset <= totalDays; offset += 1) {
    const check = new Date(startDt.getTime() + offset * 86_400_000);
    const dow = check.getUTCDay();
    if (dow === 0 || dow === 6) return true;
  }
  return false;
}

export interface UpcomingSaturdayOption {
  dateIso: string;
  label: string;
  isToday: boolean;
  isTomorrow: boolean;
}

export function getUpcomingSaturdaysWib(count = 4, referenceDate?: string): UpcomingSaturdayOption[] {
  const baseIso = referenceDate && /^\d{4}-\d{2}-\d{2}$/.test(referenceDate)
    ? referenceDate
    : getTodayDateInJakarta();
  const baseDt = parseIsoDateUtc(baseIso);
  if (!baseDt) return [];

  const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const dow = baseDt.getUTCDay();
  const daysUntilSat = (6 - dow + 7) % 7;
  const safeCount = Math.max(1, Math.min(12, count));
  const options: UpcomingSaturdayOption[] = [];

  for (let i = 0; i < safeCount; i += 1) {
    const offset = daysUntilSat + i * 7;
    const satDt = new Date(baseDt.getTime() + offset * 86_400_000);
    const y = satDt.getUTCFullYear();
    const m = satDt.getUTCMonth() + 1;
    const d = satDt.getUTCDate();
    const dateIso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const isToday = offset === 0;
    const isTomorrow = offset === 1;
    const prefix = isToday ? 'Hari Ini · ' : isTomorrow ? 'Besok · ' : '';
    options.push({
      dateIso,
      label: `${prefix}Sabtu, ${d} ${shortMonths[m - 1]} ${y}`,
      isToday,
      isTomorrow,
    });
  }
  return options;
}

/**
 * Checks if a given date (or date string YYYY-MM-DD / Date object) is a non-working day (Weekend or Holiday)
 * strictly in Asia/Jakarta timezone (WIB), supporting multi-day `end_date` ranges and Admin's
 * `allow_attendance` override toggle (ON takes top priority even over overlapping holidays or weekends).
 */
export function isDateOffDay(
  targetDate: string | Date = new Date(),
  settings?: { saturday_is_holiday?: boolean; sunday_is_holiday?: boolean } | null,
  holidays?: HolidayEvaluationEntry[] | null
): DateOffDayResult {
  let dateIso = '';
  let dayOfWeek = 0;

  if (typeof targetDate === 'string') {
    const cleanStr = targetDate.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(cleanStr)) {
      const parts = cleanStr.split('-');
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const d = parseInt(parts[2], 10);
      const utcCheck = new Date(Date.UTC(y, m - 1, d));
      if (isNaN(utcCheck.getTime())) return { isOff: false, reason: '' };
      dateIso = cleanStr;
      dayOfWeek = utcCheck.getUTCDay();
    } else {
      const parsed = new Date(cleanStr);
      if (isNaN(parsed.getTime())) return { isOff: false, reason: '' };
      dateIso = getTodayDateInJakarta(parsed);
      dayOfWeek = getJakartaDayOfWeek(parsed);
    }
  } else if (targetDate instanceof Date) {
    if (isNaN(targetDate.getTime())) return { isOff: false, reason: '' };
    dateIso = getTodayDateInJakarta(targetDate);
    dayOfWeek = getJakartaDayOfWeek(targetDate);
  }

  // Auto-resolve global holidays from LocalStorage if not explicitly passed
  let effectiveHolidays = holidays;
  if (!effectiveHolidays && typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('smart_absensi_holidays');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          effectiveHolidays = parsed;
        }
      }
    } catch {}
  }

  // 1. Evaluasi seluruh entri kalender (baik Hari Libur maupun Jadwal Agenda / Pengecualian Sabtu)
  // yang mencakup dateIso (date <= dateIso <= COALESCE(end_date, date)).
  // Prioritas utama: apabila ada entri aktif dengan allow_attendance === true (ON),
  // presensi tetap DIBUKA KHUSUS dan mengalahkan entri libur OFF lain maupun kunci akhir pekan bawaan.
  if (effectiveHolidays && effectiveHolidays.length > 0 && dateIso) {
    const matchingAll = effectiveHolidays.filter((h) => isHolidayRangeMatch(h, dateIso));

    const openOverride = matchingAll.find((h) => h.allow_attendance === true);
    if (openOverride) {
      const reason = isOfficialHolidayEntry(openOverride)
        ? `Presensi dibuka khusus pada Hari Libur: ${openOverride.name}`
        : `Presensi dibuka khusus (Pengecualian Libur): ${openOverride.name}`;
      return {
        isOff: false,
        reason,
        isHolidayAttendanceOpen: true,
        holidayName: openOverride.name,
        matchedHoliday: openOverride,
      };
    }

    const matchingHolidays = matchingAll.filter((h) => isOfficialHolidayEntry(h));
    const blockingHoliday = matchingHolidays[0];
    if (blockingHoliday) {
      return {
        isOff: true,
        reason: `Hari Libur: ${blockingHoliday.name}`,
        isHolidayAttendanceOpen: false,
        holidayName: blockingHoliday.name,
        matchedHoliday: blockingHoliday,
      };
    }
  }

  // Auto-resolve weekend settings from LocalStorage if not explicitly passed
  let saturdayLibur = true;
  let sundayLibur = true;

  if (settings) {
    saturdayLibur = settings.saturday_is_holiday ?? true;
    sundayLibur = settings.sunday_is_holiday ?? true;
  } else if (typeof window !== 'undefined') {
    try {
      const savedSettings = localStorage.getItem('smart_absensi_system_settings');
      if (savedSettings) {
        const parsed = JSON.parse(savedSettings);
        if (parsed.saturday_is_holiday !== undefined) saturdayLibur = parsed.saturday_is_holiday;
        if (parsed.sunday_is_holiday !== undefined) sundayLibur = parsed.sunday_is_holiday;
      }
    } catch {}
  }

  if (dayOfWeek === 6 && saturdayLibur) {
    return { isOff: true, reason: 'Libur Akhir Pekan (Sabtu)' };
  }
  if (dayOfWeek === 0 && sundayLibur) {
    return { isOff: true, reason: 'Libur Akhir Pekan (Minggu)' };
  }

  return { isOff: false, reason: '' };
}

export const INDONESIAN_MONTHS = [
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

export interface MonthWorkingDaysInfo {
  monthName: string;
  monthNumber: number; // 1 - 12
  year: number;
  totalDaysInMonth: number;
  totalMonthWorkingDays: number;
  elapsedWorkingDays: number;
  effectiveWorkingDays: number;
  isCurrentMonth: boolean;
  isPastMonth: boolean;
  isFutureMonth: boolean;
  workingDates: string[];
}

export function parseIndonesianMonth(monthInput: string | number): number {
  if (typeof monthInput === 'number') {
    return Math.min(12, Math.max(1, Math.floor(monthInput)));
  }
  const str = String(monthInput).trim().toLowerCase();
  const foundIdx = INDONESIAN_MONTHS.findIndex((m) => m.toLowerCase() === str);
  if (foundIdx !== -1) {
    return foundIdx + 1;
  }
  const parsedNum = parseInt(str, 10);
  if (!isNaN(parsedNum) && parsedNum >= 1 && parsedNum <= 12) {
    return parsedNum;
  }
  return new Date().getMonth() + 1;
}

/**
 * Calculates accurate working days in a specific month & year.
 * Distinguishes between completed months and ongoing/current months (up to today),
 * properly excluding weekend holidays and custom school holidays.
 */
export function getMonthWorkingDays(
  monthInput: string | number,
  yearInput: string | number,
  upToTodayIfCurrentMonth: boolean = true,
  settings?: { saturday_is_holiday?: boolean; sunday_is_holiday?: boolean } | null,
  holidays?: Array<{ date: string; name: string }> | null
): MonthWorkingDaysInfo {
  const monthNumber = parseIndonesianMonth(monthInput);
  const year = typeof yearInput === 'number' ? yearInput : parseInt(String(yearInput), 10) || new Date().getFullYear();
  const monthName = INDONESIAN_MONTHS[monthNumber - 1] || 'Januari';

  const todayStr = getTodayDateInJakarta();
  const todayDate = new Date(todayStr);
  const currentYear = todayDate.getFullYear();
  const currentMonthNumber = todayDate.getMonth() + 1;
  const currentDay = todayDate.getDate();

  const isCurrentMonth = year === currentYear && monthNumber === currentMonthNumber;
  const isPastMonth = year < currentYear || (year === currentYear && monthNumber < currentMonthNumber);
  const isFutureMonth = year > currentYear || (year === currentYear && monthNumber > currentMonthNumber);

  const totalDaysInMonth = new Date(year, monthNumber, 0).getDate();
  let totalMonthWorkingDays = 0;
  let elapsedWorkingDays = 0;
  const workingDates: string[] = [];

  for (let day = 1; day <= totalDaysInMonth; day++) {
    const dayStr = `${year}-${String(monthNumber).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const offCheck = isDateOffDay(dayStr, settings, holidays);

    if (!offCheck.isOff) {
      totalMonthWorkingDays++;
      workingDates.push(dayStr);

      if (isCurrentMonth) {
        if (day <= currentDay) {
          elapsedWorkingDays++;
        }
      } else if (isPastMonth) {
        elapsedWorkingDays++;
      }
    }
  }

  let effectiveWorkingDays = totalMonthWorkingDays;
  if (isCurrentMonth && upToTodayIfCurrentMonth) {
    effectiveWorkingDays = elapsedWorkingDays;
  } else if (isFutureMonth) {
    effectiveWorkingDays = totalMonthWorkingDays;
  }

  return {
    monthName,
    monthNumber,
    year,
    totalDaysInMonth,
    totalMonthWorkingDays,
    elapsedWorkingDays,
    effectiveWorkingDays,
    isCurrentMonth,
    isPastMonth,
    isFutureMonth,
    workingDates,
  };
}

/**
 * Memeriksa apakah suatu tanggal merupakan Hari Gajian (setiap tanggal 10).
 */
export function isPaydayDate(targetDate: string | Date = new Date()): boolean {
  if (!targetDate) return false;
  if (typeof targetDate === 'string') {
    const parts = targetDate.split('-');
    if (parts.length >= 3) {
      return parseInt(parts[2], 10) === 10;
    }
  }
  const d = targetDate instanceof Date ? targetDate : new Date(targetDate);
  return !isNaN(d.getTime()) && d.getDate() === 10;
}

export interface PaydayReminderInfo {
  isReminderActive: boolean;
  status: 'H-3' | 'H-2' | 'H-1' | 'HARI_H' | null;
  daysRemaining: number;
  badgeLabel: string;
  title: string;
  message: string;
  targetPaydayDate: string;
}

/**
 * Mendapatkan status pengingat Hari Gajian (H-3, H-2, H-1, dan Hari H tanggal 10).
 */
export function getPaydayReminderInfo(
  targetDate: string | Date = new Date(),
  teacherName?: string
): PaydayReminderInfo {
  let d: Date;
  if (typeof targetDate === 'string') {
    const parts = targetDate.split('-');
    if (parts.length >= 3) {
      d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    } else {
      d = new Date(targetDate);
    }
  } else {
    d = targetDate;
  }

  if (!d || isNaN(d.getTime())) {
    return {
      isReminderActive: false,
      status: null,
      daysRemaining: 0,
      badgeLabel: '',
      title: '',
      message: '',
      targetPaydayDate: '',
    };
  }

  const dayNumber = d.getDate();
  const year = d.getFullYear();
  const monthPad = String(d.getMonth() + 1).padStart(2, '0');
  const targetPaydayDate = `${year}-${monthPad}-10`;
  const greeting = teacherName ? `Bapak/Ibu ${teacherName}` : 'Bapak/Ibu Guru & Staf';

  // H-3 Pengingat: Tanggal 7
  if (dayNumber === 7) {
    return {
      isReminderActive: true,
      status: 'H-3',
      daysRemaining: 3,
      badgeLabel: 'PENGINGAT H-3 HARI GAJIAN',
      title: '💰 Pengingat: 3 Hari Lagi Hari Gajian (Tanggal 10)',
      message: `Halo ${greeting}! 3 hari lagi (tanggal 10) adalah Hari Gajian bulanan. Tetap semangat mengajar dan selalu lakukan presensi masuk & pulang.`,
      targetPaydayDate,
    };
  }

  // H-2 Pengingat: Tanggal 8
  if (dayNumber === 8) {
    return {
      isReminderActive: true,
      status: 'H-2',
      daysRemaining: 2,
      badgeLabel: 'PENGINGAT H-2 HARI GAJIAN',
      title: '💰 Pengingat: 2 Hari Lagi Hari Gajian (Tanggal 10)',
      message: `Halo ${greeting}! 2 hari lagi (tanggal 10) adalah Hari Gajian bulanan. Tetap semangat mengajar dan selalu lakukan presensi masuk & pulang.`,
      targetPaydayDate,
    };
  }

  // H-1 Pengingat: Tanggal 9
  if (dayNumber === 9) {
    return {
      isReminderActive: true,
      status: 'H-1',
      daysRemaining: 1,
      badgeLabel: 'PENGINGAT H-1 HARI GAJIAN (BESOK)',
      title: '💰 Pengingat: Besok Hari Gajian! (Tanggal 10)',
      message: `Halo ${greeting}! Besok (tanggal 10) adalah jadwal penggajian bulanan. Tetap semangat mengajar dan jangan lupa presensi masuk & pulang.`,
      targetPaydayDate,
    };
  }

  // Hari H: Tanggal 10
  if (dayNumber === 10) {
    return {
      isReminderActive: true,
      status: 'HARI_H',
      daysRemaining: 0,
      badgeLabel: 'HARI GAJIAN TELAH TIBA',
      title: '💰 Hari Gajian Telah Tiba! (Tanggal 10)',
      message: `Selamat ${greeting}! Hari ini tanggal 10 adalah Hari Gajian Guru & Staf. Tetap semangat mengajar dan jangan lupa presensi masuk & pulang.`,
      targetPaydayDate,
    };
  }

  return {
    isReminderActive: false,
    status: null,
    daysRemaining: 0,
    badgeLabel: '',
    title: '',
    message: '',
    targetPaydayDate,
  };
}

/**
 * Menghasilkan entri kalender Hari Gajian Guru & Staf (SCHEDULE, is_holiday: false)
 * untuk setiap bulan tanggal 10 pada tahun yang ditentukan.
 */
export function generatePaydayEventsForYear(year: number = 2026): HolidayRecord[] {
  const events: HolidayRecord[] = [];
  for (let m = 1; m <= 12; m++) {
    const monthPad = String(m).padStart(2, '0');
    events.push({
      id: `hol_payday_${year}_${monthPad}`,
      date: `${year}-${monthPad}-10`,
      name: 'Hari Gajian Guru & Staf',
      type: 'OTHER' as const,
      category_type: 'SCHEDULE' as const,
      is_holiday: false,
      description: 'Penggajian bulanan dewan guru dan karyawan sekolah. Tetap masuk & presensi.',
      created_at: new Date().toISOString(),
    });
  }
  return events;
}

export interface DisciplinePeriodTiming {
  isEndOfMonth: boolean;
  isNaturalEndOfMonth: boolean;
  currentDay: number;
  totalDaysInMonth: number;
  daysRemainingInMonth: number;
  periodLabel: string;
  monthName: string;
  year: number;
  isPastMonth: boolean;
}

/**
 * Mengevaluasi apakah siklus disiplin bulanan telah mencapai akhir bulan
 * (piagam & penetapan juara resmi baru diterbitkan pada akhir bulan).
 */
export function evaluateDisciplinePeriodTiming(
  referenceDate: Date = new Date(),
  targetYear: number = 2026,
  targetMonth: number = 9
): DisciplinePeriodTiming {
  const currentYear = referenceDate.getFullYear();
  const currentMonth = referenceDate.getMonth() + 1;
  const currentDay = referenceDate.getDate();

  const totalDaysInMonth = new Date(targetYear, targetMonth, 0).getDate();
  const isPastMonth =
    targetYear < currentYear || (targetYear === currentYear && targetMonth < currentMonth);

  // Jika melihat bulan lampau yang sudah selesai, otomatis akhir bulan
  // Jika bulan berjalan, akhir bulan adalah 3 hari terakhir (misal tgl 28 s/d 30/31)
  const isNaturalEndOfMonth = isPastMonth || currentDay >= totalDaysInMonth - 2;

  // Support parameter simulasi URL ?endOfMonth=true atau localStorage
  let isSimulated = false;
  if (typeof window !== 'undefined') {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('endOfMonth') === 'true') isSimulated = true;
      if (localStorage.getItem('smart_absensi_simulate_end_of_month') === 'true') isSimulated = true;
    } catch {
      // Ignored
    }
  }

  const isEndOfMonth = isNaturalEndOfMonth || isSimulated;
  const daysRemainingInMonth = Math.max(0, totalDaysInMonth - currentDay);

  const monthNames = [
    '', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];

  return {
    isEndOfMonth,
    isNaturalEndOfMonth,
    currentDay,
    totalDaysInMonth,
    daysRemainingInMonth,
    periodLabel: `${monthNames[targetMonth] || 'September'} ${targetYear}`,
    monthName: monthNames[targetMonth] || 'September',
    year: targetYear,
    isPastMonth,
  };
}



