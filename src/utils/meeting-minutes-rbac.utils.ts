import type {
  MeetingActionItem,
  MeetingMinute,
  MeetingMinuteStatus,
  MeetingMinuteSummary,
  MeetingSensitivity,
} from '../types/meeting-minutes.types';

export interface MeetingMinuteActor {
  id?: string | null;
  role?: string | null;
  full_name?: string | null;
}

const LEADERSHIP_ROLES = new Set(['ADMIN', 'KEPSEK', 'SUPERADMIN']);
const DRAFT_CREATOR_ROLES = new Set(['ADMIN', 'KEPSEK', 'SUPERADMIN', 'GURU']);

export function normalizeMeetingRole(role?: string | null): string {
  return String(role || '').trim().toUpperCase();
}

export function isLeadershipRole(role?: string | null): boolean {
  return LEADERSHIP_ROLES.has(normalizeMeetingRole(role));
}

export function isMinuteFinalStatus(status?: MeetingMinuteStatus | string | null): boolean {
  const s = String(status || '').trim().toUpperCase();
  return s === 'FINAL' || s === 'PUBLISHED';
}

export function canCreateMeetingMinute(
  actor?: MeetingMinuteActor | null,
  sensitivity: MeetingSensitivity = 'PUBLIC_STAFF',
  requestedStatus: MeetingMinuteStatus = 'DRAFT'
): boolean {
  const role = normalizeMeetingRole(actor?.role);
  if (!role || !DRAFT_CREATOR_ROLES.has(role)) return false;
  if (sensitivity === 'LEADERSHIP_ONLY' && !isLeadershipRole(role)) return false;
  if (isMinuteFinalStatus(requestedStatus) && !isLeadershipRole(role)) return false;
  return true;
}

export function canReadMeetingMinute(
  minute: Pick<MeetingMinute | MeetingMinuteSummary, 'sensitivity'>,
  actor?: MeetingMinuteActor | null
): boolean {
  if ((minute.sensitivity || 'PUBLIC_STAFF') === 'LEADERSHIP_ONLY') {
    return isLeadershipRole(actor?.role);
  }
  return Boolean(normalizeMeetingRole(actor?.role));
}

export function canEditMeetingMinuteContent(
  minute: Pick<MeetingMinute | MeetingMinuteSummary, 'status' | 'sensitivity' | 'createdByUserId'>,
  actor?: MeetingMinuteActor | null
): boolean {
  const role = normalizeMeetingRole(actor?.role);
  if (!role) return false;
  if ((minute.sensitivity || 'PUBLIC_STAFF') === 'LEADERSHIP_ONLY' && !isLeadershipRole(role)) {
    return false;
  }
  // Status FINAL / PUBLISHED terkunci (read-only) untuk penyuntingan konten
  if (isMinuteFinalStatus(minute.status)) {
    return false;
  }
  if (isLeadershipRole(role)) return true;
  return Boolean(actor?.id && minute.createdByUserId === actor.id);
}

export function canDeleteMeetingMinute(
  minute: Pick<MeetingMinute | MeetingMinuteSummary, 'status' | 'sensitivity' | 'createdByUserId'>,
  actor?: MeetingMinuteActor | null
): boolean {
  const role = normalizeMeetingRole(actor?.role);
  if (!role) return false;
  if ((minute.sensitivity || 'PUBLIC_STAFF') === 'LEADERSHIP_ONLY') {
    return isLeadershipRole(role);
  }
  if (isLeadershipRole(role)) return true;
  // Non-pimpinan hanya boleh menghapus DRAFT miliknya sendiri
  if (isMinuteFinalStatus(minute.status)) return false;
  return Boolean(actor?.id && minute.createdByUserId === actor.id);
}

export function canLockOrUnlockMeetingMinute(actor?: MeetingMinuteActor | null): boolean {
  return isLeadershipRole(actor?.role);
}

function normalizePersonBaseName(raw?: string | null): string {
  return String(raw || '')
    .toLowerCase()
    .split(',')[0]
    .replace(/\b(ust\.?|ustadz\.?|ustadzah\.?|bapak|ibu|pak|bu|dr\.?|drs\.?|h\.?|hj\.?)\b/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isMatchingActionItemPic(
  picText?: string | null,
  actorName?: string | null,
  actorUserId?: string | null,
  picUserId?: string | null
): boolean {
  if (picUserId && actorUserId && picUserId === actorUserId) return true;
  const rawPic = String(picText || '').trim();
  if (!rawPic || !actorName) return false;

  if (actorUserId && rawPic.includes(actorUserId)) return true;

  const normUser = normalizePersonBaseName(actorName);
  const normPic = normalizePersonBaseName(rawPic);
  if (!normUser || !normPic) return false;

  if (normPic === normUser) return true;
  if (normUser.length >= 5 && normPic.includes(normUser)) return true;

  const userTokens = normUser.split(' ').filter((t) => t.length >= 4);
  const picTokens = normPic.split(' ').filter((t) => t.length >= 4);
  if (userTokens.length === 0 || picTokens.length === 0) return false;

  // Match if at least two tokens overlap, or if PIC specifies a single distinctive name token (>=4 chars) matching user's first/given name
  const overlap = userTokens.filter((t) => picTokens.includes(t));
  if (overlap.length >= 2) return true;
  if (overlap.length === 1 && picTokens.length <= 2 && overlap[0] === userTokens[0]) {
    return true;
  }

  return false;
}

export function canToggleMeetingActionItem(
  minute: Pick<MeetingMinute, 'sensitivity' | 'createdByUserId'>,
  actionItem: Pick<MeetingActionItem, 'pic' | 'picUserId'>,
  actor?: MeetingMinuteActor | null
): boolean {
  const role = normalizeMeetingRole(actor?.role);
  if (!role) return false;
  if ((minute.sensitivity || 'PUBLIC_STAFF') === 'LEADERSHIP_ONLY') {
    return isLeadershipRole(role);
  }
  if (isLeadershipRole(role)) return true;
  if (actor?.id && minute.createdByUserId === actor.id) return true;
  return isMatchingActionItemPic(actionItem.pic, actor?.full_name, actor?.id, actionItem.picUserId);
}
