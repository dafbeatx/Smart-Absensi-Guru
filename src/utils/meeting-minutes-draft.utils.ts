import type {
  MeetingAttendeeEntry,
  MeetingFormattedContent,
  MeetingSensitivity,
  MeetingType,
} from '../types/meeting-minutes.types';
import { formatTimeForInput, getTodayDateInJakarta } from './time.utils';

const DRAFT_STORAGE_PREFIX = 'smart_absensi_meeting_minute_draft:';
const INDONESIAN_MONTHS = [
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
const INDONESIAN_DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export interface MeetingMinuteLocalDraft {
  minuteId: string | null;
  title: string;
  meetingType: MeetingType;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  leaderName: string;
  secretaryName: string;
  attendeesSummary: string;
  attendeesList: MeetingAttendeeEntry[];
  roughNotes: string;
  sensitivity: MeetingSensitivity;
  previewFormatted: MeetingFormattedContent | null;
  aiSource: string | null;
  fallbackReason: string | null;
  baseVersion?: number;
  baseUpdatedAt?: string;
  updatedAtIso: string;
}

/**
 * Builds deterministic storage key per user and minute ID (or 'new' for new minute).
 */
export function buildMeetingMinuteDraftKey(userId?: string | null, minuteId?: string | null): string {
  const safeUser = String(userId || 'anon').trim() || 'anon';
  const safeTarget = String(minuteId || 'new').trim() || 'new';
  return `${DRAFT_STORAGE_PREFIX}${safeUser}:${safeTarget}`;
}

/**
 * Persists a local meeting minute form draft in localStorage safely.
 */
export function saveMeetingMinuteDraft(
  userId: string | null | undefined,
  draft: MeetingMinuteLocalDraft
): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    const key = buildMeetingMinuteDraftKey(userId, draft.minuteId);
    window.localStorage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

/**
 * Loads a previously autosaved meeting minute draft for the current user & target.
 */
export function loadMeetingMinuteDraft(
  userId: string | null | undefined,
  minuteId?: string | null
): MeetingMinuteLocalDraft | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const key = buildMeetingMinuteDraftKey(userId, minuteId);
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MeetingMinuteLocalDraft;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      ...parsed,
      attendeesList: Array.isArray(parsed.attendeesList) ? parsed.attendeesList : [],
    };
  } catch {
    return null;
  }
}

/**
 * Clears autosaved local draft (called ONLY after confirmed server save or explicit discard).
 */
export function clearMeetingMinuteDraft(
  userId: string | null | undefined,
  minuteId?: string | null
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(buildMeetingMinuteDraftKey(userId, minuteId));
  } catch {
    // ignore storage errors
  }
}

/**
 * Formats a YYYY-MM-DD meeting date into Indonesian WIB day & date ("Kamis, 24 September 2026")
 * without UTC toISOString day-shift bugs.
 */
export function formatMeetingDateWib(dateStr?: string | null): string {
  const clean = String(dateStr || '').trim();
  if (!clean) return '-';

  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      // Noon in Jakarta (+07:00) ensures exact calendar day calculation across all runtimes
      const jakartaNoon = new Date(`${match[1]}-${match[2]}-${match[3]}T12:00:00+07:00`);
      if (!isNaN(jakartaNoon.getTime())) {
        const wibWeekdayIdx = new Intl.DateTimeFormat('en-US', {
          timeZone: 'Asia/Jakarta',
          weekday: 'short',
        }).format(jakartaNoon);
        const weekdayMap: Record<string, number> = {
          Sun: 0,
          Mon: 1,
          Tue: 2,
          Wed: 3,
          Thu: 4,
          Fri: 5,
          Sat: 6,
        };
        const dayName = INDONESIAN_DAYS[weekdayMap[wibWeekdayIdx] ?? jakartaNoon.getUTCDay()];
        return `${dayName}, ${day} ${INDONESIAN_MONTHS[month - 1]} ${year}`;
      }
    }
  }

  return clean;
}

/**
 * Formats an ISO timestamp strictly in Asia/Jakarta (WIB) e.g. "24 Sep 2026, 15.30 WIB".
 */
export function formatMeetingDateTimeWib(isoOrDate?: string | Date | null): string {
  if (!isoOrDate) return '-';
  try {
    const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
    if (isNaN(d.getTime())) return String(isoOrDate);
    return `${new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d)} WIB`;
  } catch {
    return String(isoOrDate);
  }
}

/**
 * Formats start and end meeting time inputs cleanly via shared formatTimeForInput.
 */
export function normalizeMeetingTime(value: unknown, fallback = '08:00'): string {
  return formatTimeForInput(value, fallback);
}

/**
 * Adds or updates a structured meeting attendee without creating duplicate userId entries.
 */
export function upsertMeetingAttendee(
  list: MeetingAttendeeEntry[],
  entry: MeetingAttendeeEntry
): MeetingAttendeeEntry[] {
  const safeId = String(entry.userId || '').trim();
  if (!safeId) return list;

  const normalizedEntry: MeetingAttendeeEntry = {
    userId: safeId,
    fullNameSnapshot: String(entry.fullNameSnapshot || 'Peserta Rapat').trim(),
    roleSnapshot: entry.roleSnapshot ? String(entry.roleSnapshot).trim() : undefined,
    status: entry.status || 'HADIR',
  };

  const existingIdx = list.findIndex((item) => item.userId === safeId);
  if (existingIdx >= 0) {
    const next = [...list];
    next[existingIdx] = normalizedEntry;
    return next;
  }
  return [...list, normalizedEntry];
}

/**
 * Removes an attendee entry by userId.
 */
export function removeMeetingAttendee(
  list: MeetingAttendeeEntry[],
  userId: string
): MeetingAttendeeEntry[] {
  return list.filter((item) => item.userId !== userId);
}

/**
 * Builds a clean summary string from structured attendees while remaining backward compatible.
 */
export function summarizeMeetingAttendees(
  list: MeetingAttendeeEntry[] | undefined,
  fallbackSummary?: string
): string {
  if (!list || list.length === 0) {
    return String(fallbackSummary || '').trim() || 'Dewan Guru & Staf Sekolah';
  }
  const hadirCount = list.filter((a) => a.status === 'HADIR').length;
  const izinCount = list.filter((a) => a.status === 'IZIN').length;
  const absenCount = list.filter((a) => a.status === 'TIDAK_HADIR').length;

  const details: string[] = [];
  if (izinCount > 0) details.push(`${izinCount} Izin`);
  if (absenCount > 0) details.push(`${absenCount} Tidak Hadir`);

  if (details.length > 0) {
    return `${hadirCount} Hadir (${details.join(', ')}) dari ${list.length} Peserta Terdaftar`;
  }
  return `${hadirCount} Peserta Hadir`;
}

/**
 * Default form date in Asia/Jakarta timezone.
 */
export function getDefaultMeetingDateWib(): string {
  return getTodayDateInJakarta();
}
