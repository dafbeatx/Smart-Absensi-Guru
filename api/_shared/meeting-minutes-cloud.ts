// api/_shared/meeting-minutes-cloud.ts
// Authenticated Serverless Proxy for Meeting Minutes & Notulen Rapat
// Enforces RBAC (LEADERSHIP_ONLY, DRAFT vs FINAL), soft-delete, optimistic concurrency (409),
// slim summary listing (egress protection), atomic mark_read & toggle_action_item, and schema resilience.

import type { AuthSuccessContext } from './session-auth.js';
import { serverSupabase } from './session-auth.js';
import { issueOfficialDocumentToken } from './doc-verification.js';

const LEADERSHIP_ROLES = new Set(['ADMIN', 'KEPSEK', 'SUPERADMIN']);
const DRAFT_CREATOR_ROLES = new Set(['ADMIN', 'KEPSEK', 'SUPERADMIN', 'GURU']);

const CORE_COLS =
  'id, title, meeting_type, date, start_time, end_time, location, leader_name, secretary_name, attendees_summary, rough_notes, formatted_content, status, read_by, created_by_user_id, created_by_name, created_at, updated_at';

const EXTENDED_COLS = `${CORE_COLS}, version, sensitivity, locked_at, attendees_list, deleted_at, doc_no, doc_verify_sig, doc_verify_iat`;

const SUMMARY_CORE_COLS =
  'id, title, meeting_type, date, start_time, end_time, location, leader_name, secretary_name, attendees_summary, formatted_content, status, read_by, created_by_user_id, created_by_name, created_at, updated_at';

const SUMMARY_EXTENDED_COLS = `${SUMMARY_CORE_COLS}, version, sensitivity, locked_at, deleted_at, doc_no`;

function isMissingColumnError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    msg.includes('column') ||
    msg.includes('schema cache')
  );
}

function isLeadership(auth: AuthSuccessContext): boolean {
  const role = String(auth.user?.role || auth.role || '').trim().toUpperCase();
  return LEADERSHIP_ROLES.has(role);
}

function isDraftCreatorRole(auth: AuthSuccessContext): boolean {
  const role = String(auth.user?.role || auth.role || '').trim().toUpperCase();
  return DRAFT_CREATOR_ROLES.has(role);
}

function isFinalStatus(status: unknown): boolean {
  const s = String(status || '').trim().toUpperCase();
  return s === 'FINAL' || s === 'PUBLISHED';
}

function normalizePersonBaseName(raw: unknown): string {
  return String(raw || '')
    .toLowerCase()
    .split(',')[0]
    .replace(/\b(ust\.?|ustadz\.?|ustadzah\.?|bapak|ibu|pak|bu|dr\.?|drs\.?|h\.?|hj\.?)\b/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isMatchingPic(picText: unknown, actorName: unknown, actorUserId: string, picUserId?: unknown): boolean {
  if (typeof picUserId === 'string' && picUserId.trim() === actorUserId) return true;
  const rawPic = String(picText || '').trim();
  if (!rawPic) return false;
  if (rawPic.includes(actorUserId)) return true;

  const normUser = normalizePersonBaseName(actorName);
  const normPic = normalizePersonBaseName(rawPic);
  if (!normUser || !normPic) return false;
  if (normPic === normUser) return true;
  if (normUser.length >= 5 && normPic.includes(normUser)) return true;

  const userTokens = normUser.split(' ').filter((t) => t.length >= 4);
  const picTokens = normPic.split(' ').filter((t) => t.length >= 4);
  const overlap = userTokens.filter((t) => picTokens.includes(t));
  if (overlap.length >= 2) return true;
  if (overlap.length === 1 && picTokens.length <= 2 && overlap[0] === userTokens[0]) return true;
  return false;
}

function mapRowToSummary(row: any) {
  const fc = row.formatted_content && typeof row.formatted_content === 'object' ? row.formatted_content : {};
  const actionItems = Array.isArray(fc.actionItems) ? fc.actionItems : [];
  const pendingActionItemsCount = actionItems.filter(
    (a: any) => String(a?.status || 'PENDING').toUpperCase() === 'PENDING'
  ).length;

  return {
    id: String(row.id),
    title: String(row.title || ''),
    meetingType: row.meeting_type || 'DEWAN_GURU',
    date: typeof row.date === 'string' ? row.date.slice(0, 10) : String(row.date || ''),
    startTime: String(row.start_time || '00:00'),
    endTime: String(row.end_time || '00:00'),
    location: String(row.location || ''),
    leaderName: String(row.leader_name || ''),
    secretaryName: String(row.secretary_name || ''),
    attendeesSummary: row.attendees_summary || undefined,
    executiveSummary: String(fc.executiveSummary || ''),
    actionItemsCount: actionItems.length,
    pendingActionItemsCount,
    status: row.status || 'PUBLISHED',
    sensitivity: row.sensitivity === 'LEADERSHIP_ONLY' ? 'LEADERSHIP_ONLY' : 'PUBLIC_STAFF',
    version: Number(row.version) || 1,
    lockedAt: row.locked_at || null,
    readBy: Array.isArray(row.read_by) ? row.read_by : [],
    createdByUserId: String(row.created_by_user_id || ''),
    createdByName: String(row.created_by_name || ''),
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
    docNo: row.doc_no || null,
  };
}

function mapRowToDetail(row: any) {
  return {
    id: String(row.id),
    title: String(row.title || ''),
    meetingType: row.meeting_type || 'DEWAN_GURU',
    date: typeof row.date === 'string' ? row.date.slice(0, 10) : String(row.date || ''),
    startTime: String(row.start_time || '00:00'),
    endTime: String(row.end_time || '00:00'),
    location: String(row.location || ''),
    leaderName: String(row.leader_name || ''),
    secretaryName: String(row.secretary_name || ''),
    attendeesSummary: row.attendees_summary || undefined,
    attendeesList: Array.isArray(row.attendees_list) ? row.attendees_list : undefined,
    roughNotes: String(row.rough_notes || ''),
    formattedContent: row.formatted_content || {
      executiveSummary: '',
      agendaPoints: [],
      keyDecisions: [],
      actionItems: [],
    },
    status: row.status || 'PUBLISHED',
    sensitivity: row.sensitivity === 'LEADERSHIP_ONLY' ? 'LEADERSHIP_ONLY' : 'PUBLIC_STAFF',
    version: Number(row.version) || 1,
    lockedAt: row.locked_at || null,
    deletedAt: row.deleted_at || null,
    docNo: row.doc_no || null,
    docVerifySig: row.doc_verify_sig || null,
    docVerifyIat: row.doc_verify_iat || null,
    readBy: Array.isArray(row.read_by) ? row.read_by : [],
    createdByUserId: String(row.created_by_user_id || ''),
    createdByName: String(row.created_by_name || ''),
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

async function fetchMinuteRowById(id: string): Promise<{ row: any | null; hasExtendedSchema: boolean; error?: any }> {
  const extRes = await serverSupabase
    .from('meeting_minutes')
    .select(EXTENDED_COLS)
    .eq('id', id)
    .maybeSingle();

  if (!extRes.error) {
    return { row: extRes.data || null, hasExtendedSchema: true };
  }

  if (isMissingColumnError(extRes.error)) {
    const coreRes = await serverSupabase
      .from('meeting_minutes')
      .select(CORE_COLS)
      .eq('id', id)
      .maybeSingle();

    if (coreRes.error) {
      return { row: null, hasExtendedSchema: false, error: coreRes.error };
    }
    return { row: coreRes.data || null, hasExtendedSchema: false };
  }

  return { row: null, hasExtendedSchema: true, error: extRes.error };
}

function stripExtendedColumns(payload: Record<string, any>): Record<string, any> {
  const copy = { ...payload };
  delete copy.version;
  delete copy.sensitivity;
  delete copy.locked_at;
  delete copy.attendees_list;
  delete copy.deleted_at;
  delete copy.doc_no;
  delete copy.doc_verify_sig;
  delete copy.doc_verify_iat;
  return copy;
}

export async function handleListMeetingMinuteSummaries(_req: any, auth: AuthSuccessContext) {
  try {
    let rows: any[] = [];
    const extRes = await serverSupabase
      .from('meeting_minutes')
      .select(SUMMARY_EXTENDED_COLS)
      .is('deleted_at', null)
      .order('date', { ascending: false })
      .order('start_time', { ascending: false })
      .limit(100);

    if (!extRes.error) {
      rows = Array.isArray(extRes.data) ? extRes.data : [];
    } else if (isMissingColumnError(extRes.error)) {
      const coreRes = await serverSupabase
        .from('meeting_minutes')
        .select(SUMMARY_CORE_COLS)
        .order('date', { ascending: false })
        .order('start_time', { ascending: false })
        .limit(100);
      if (coreRes.error) {
        return {
          status: 500,
          body: { success: false, errorCode: 'DB_ERROR', errorMessage: coreRes.error.message },
        };
      }
      rows = Array.isArray(coreRes.data) ? coreRes.data : [];
    } else {
      return {
        status: 500,
        body: { success: false, errorCode: 'DB_ERROR', errorMessage: extRes.error.message },
      };
    }

    const canSeeLeadership = isLeadership(auth);
    const filtered = rows
      .filter((r) => !r.deleted_at)
      .filter((r) => canSeeLeadership || r.sensitivity !== 'LEADERSHIP_ONLY')
      .map(mapRowToSummary);

    return {
      status: 200,
      body: { success: true, data: filtered },
    };
  } catch (err: any) {
    return {
      status: 500,
      body: { success: false, errorCode: 'INTERNAL_ERROR', errorMessage: err?.message || 'Gagal memuat daftar notulen.' },
    };
  }
}

export async function handleGetMeetingMinuteDetail(req: any, auth: AuthSuccessContext) {
  const id = String(req.query?.id || req.body?.id || '').trim();
  if (!id) {
    return {
      status: 400,
      body: { success: false, errorCode: 'VALIDATION_ERROR', errorMessage: 'ID notulen wajib diisi.' },
    };
  }

  const fetched = await fetchMinuteRowById(id);
  if (fetched.error) {
    return {
      status: 500,
      body: { success: false, errorCode: 'DB_ERROR', errorMessage: fetched.error.message },
    };
  }
  if (!fetched.row || fetched.row.deleted_at) {
    return {
      status: 404,
      body: { success: false, errorCode: 'NOT_FOUND', errorMessage: 'Notulen rapat tidak ditemukan.' },
    };
  }

  if (fetched.row.sensitivity === 'LEADERSHIP_ONLY' && !isLeadership(auth)) {
    return {
      status: 403,
      body: {
        success: false,
        errorCode: 'AUTH_FORBIDDEN',
        errorMessage: 'Risalah rapat khusus pimpinan hanya dapat diakses oleh Admin dan Kepala Sekolah.',
      },
    };
  }

  return {
    status: 200,
    body: { success: true, data: mapRowToDetail(fetched.row) },
  };
}

export async function handleSaveMeetingMinute(req: any, auth: AuthSuccessContext) {
  const body = req.body || {};
  const minute = body.minute && typeof body.minute === 'object' ? body.minute : body;
  const id = String(minute?.id || '').trim();
  const title = String(minute?.title || '').trim();
  const date = String(minute?.date || '').trim().slice(0, 10);
  const roughNotes = String(minute?.roughNotes ?? minute?.rough_notes ?? '').trim();

  if (!id || !title || !date || !roughNotes) {
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'ID, judul, tanggal, dan catatan rapat wajib diisi.',
      },
    };
  }

  const requestedSensitivity =
    minute?.sensitivity === 'LEADERSHIP_ONLY' ? 'LEADERSHIP_ONLY' : 'PUBLIC_STAFF';
  const requestedStatusRaw = String(minute?.status || 'DRAFT').trim().toUpperCase();
  const requestedStatus =
    requestedStatusRaw === 'FINAL' || requestedStatusRaw === 'PUBLISHED' ? requestedStatusRaw : 'DRAFT';

  const leadership = isLeadership(auth);
  const fetched = await fetchMinuteRowById(id);
  if (fetched.error) {
    return {
      status: 500,
      body: { success: false, errorCode: 'DB_ERROR', errorMessage: fetched.error.message },
    };
  }

  const existing = fetched.row;
  const nowIso = new Date().toISOString();

  if (existing) {
    if (existing.deleted_at) {
      return {
        status: 404,
        body: { success: false, errorCode: 'NOT_FOUND', errorMessage: 'Notulen telah dihapus dan tidak dapat disunting.' },
      };
    }

    if (existing.sensitivity === 'LEADERSHIP_ONLY' && !leadership) {
      return {
        status: 403,
        body: { success: false, errorCode: 'AUTH_FORBIDDEN', errorMessage: 'Akses ditolak untuk risalah khusus pimpinan.' },
      };
    }

    if (isFinalStatus(existing.status)) {
      return {
        status: 403,
        body: {
          success: false,
          errorCode: 'MINUTE_LOCKED',
          errorMessage: 'Risalah berstatus FINAL terkunci. Buka kunci revisi terlebih dahulu oleh Admin atau Kepala Sekolah.',
        },
      };
    }

    if (!leadership && existing.created_by_user_id !== auth.userId) {
      return {
        status: 403,
        body: {
          success: false,
          errorCode: 'AUTH_FORBIDDEN',
          errorMessage: 'Anda hanya dapat menyunting draf notulen yang Anda buat sendiri.',
        },
      };
    }

    if (!leadership && (requestedSensitivity === 'LEADERSHIP_ONLY' || isFinalStatus(requestedStatus))) {
      return {
        status: 403,
        body: {
          success: false,
          errorCode: 'AUTH_FORBIDDEN',
          errorMessage: 'Hanya Admin atau Kepala Sekolah yang dapat menetapkan kategori pimpinan atau mengesahkan status FINAL.',
        },
      };
    }

    // Optimistic concurrency check
    const expectedVersion =
      body.expectedVersion !== undefined ? Number(body.expectedVersion) : undefined;
    const expectedUpdatedAt =
      typeof body.expectedUpdatedAt === 'string' && body.expectedUpdatedAt.trim()
        ? body.expectedUpdatedAt.trim()
        : undefined;

    if (
      fetched.hasExtendedSchema &&
      expectedVersion !== undefined &&
      !Number.isNaN(expectedVersion) &&
      Number(existing.version || 1) !== expectedVersion
    ) {
      return {
        status: 409,
        body: {
          success: false,
          errorCode: 'CONCURRENCY_CONFLICT',
          errorMessage: 'Notulen telah diperbarui oleh pengguna lain. Muat ulang data terbaru sebelum menyimpan.',
        },
      };
    }

    if (
      expectedUpdatedAt &&
      existing.updated_at &&
      new Date(existing.updated_at).getTime() !== new Date(expectedUpdatedAt).getTime()
    ) {
      return {
        status: 409,
        body: {
          success: false,
          errorCode: 'CONCURRENCY_CONFLICT',
          errorMessage: 'Konflik sunting terdeteksi: terdapat perubahan yang lebih baru di server.',
        },
      };
    }

    const nextVersion = (Number(existing.version) || 1) + 1;
    const updatePayload: Record<string, any> = {
      title,
      meeting_type: minute.meetingType || existing.meeting_type || 'DEWAN_GURU',
      date,
      start_time: String(minute.startTime || existing.start_time || '08:00'),
      end_time: String(minute.endTime || existing.end_time || '10:00'),
      location: String(minute.location || existing.location || 'Ruang Rapat'),
      leader_name: String(minute.leaderName || existing.leader_name || 'Pimpinan Rapat'),
      secretary_name: String(minute.secretaryName || existing.secretary_name || auth.user.full_name),
      attendees_summary: minute.attendeesSummary ?? existing.attendees_summary ?? null,
      attendees_list: Array.isArray(minute.attendeesList) ? minute.attendeesList : existing.attendees_list || [],
      rough_notes: roughNotes,
      formatted_content: minute.formattedContent || existing.formatted_content || {},
      status: leadership ? requestedStatus : 'DRAFT',
      sensitivity: leadership ? requestedSensitivity : existing.sensitivity || 'PUBLIC_STAFF',
      locked_at: leadership && isFinalStatus(requestedStatus) ? existing.locked_at || nowIso : null,
      version: nextVersion,
      updated_at: nowIso,
    };

    const res = fetched.hasExtendedSchema
      ? await serverSupabase.from('meeting_minutes').update(updatePayload).eq('id', id).select(EXTENDED_COLS).single()
      : await serverSupabase
          .from('meeting_minutes')
          .update(stripExtendedColumns(updatePayload))
          .eq('id', id)
          .select(CORE_COLS)
          .single();

    if (res.error) {
      return { status: 400, body: { success: false, errorCode: 'DB_ERROR', errorMessage: res.error.message } };
    }
    return { status: 200, body: { success: true, data: mapRowToDetail(res.data) } };
  }

  // Create new minute
  if (!isDraftCreatorRole(auth)) {
    return {
      status: 403,
      body: { success: false, errorCode: 'AUTH_FORBIDDEN', errorMessage: 'Peran Anda tidak diizinkan membuat notulen.' },
    };
  }
  if (!leadership && (requestedSensitivity === 'LEADERSHIP_ONLY' || isFinalStatus(requestedStatus))) {
    return {
      status: 403,
      body: {
        success: false,
        errorCode: 'AUTH_FORBIDDEN',
        errorMessage: 'Guru dapat membuat draf notulen umum; pengesahan FINAL dan rapat pimpinan memerlukan Admin/Kepala Sekolah.',
      },
    };
  }

  const insertPayload: Record<string, any> = {
    id,
    title,
    meeting_type: minute.meetingType || 'DEWAN_GURU',
    date,
    start_time: String(minute.startTime || '08:00'),
    end_time: String(minute.endTime || '10:00'),
    location: String(minute.location || 'Ruang Pertemuan Sekolah'),
    leader_name: String(minute.leaderName || 'Pimpinan Rapat'),
    secretary_name: String(minute.secretaryName || auth.user.full_name || 'Notulis'),
    attendees_summary: minute.attendeesSummary || null,
    attendees_list: Array.isArray(minute.attendeesList) ? minute.attendeesList : [],
    rough_notes: roughNotes,
    formatted_content: minute.formattedContent || {},
    status: leadership ? requestedStatus : 'DRAFT',
    sensitivity: leadership ? requestedSensitivity : 'PUBLIC_STAFF',
    locked_at: leadership && isFinalStatus(requestedStatus) ? nowIso : null,
    version: 1,
    read_by: [auth.userId],
    created_by_user_id: auth.userId,
    created_by_name: auth.user.full_name || 'Notulis',
    created_at: minute.createdAt || nowIso,
    updated_at: nowIso,
  };

  let res = await serverSupabase.from('meeting_minutes').insert([insertPayload]).select(EXTENDED_COLS).single();
  if (res.error && isMissingColumnError(res.error)) {
    res = await serverSupabase
      .from('meeting_minutes')
      .insert([stripExtendedColumns(insertPayload)])
      .select(CORE_COLS)
      .single();
  }

  if (res.error) {
    return { status: 400, body: { success: false, errorCode: 'DB_ERROR', errorMessage: res.error.message } };
  }
  return { status: 201, body: { success: true, data: mapRowToDetail(res.data) } };
}

export async function handleDeleteMeetingMinute(req: any, auth: AuthSuccessContext) {
  const id = String(req.query?.id || req.body?.id || '').trim();
  if (!id) {
    return {
      status: 400,
      body: { success: false, errorCode: 'VALIDATION_ERROR', errorMessage: 'ID notulen wajib diisi.' },
    };
  }

  const fetched = await fetchMinuteRowById(id);
  if (fetched.error) {
    return { status: 500, body: { success: false, errorCode: 'DB_ERROR', errorMessage: fetched.error.message } };
  }
  const existing = fetched.row;
  if (!existing || existing.deleted_at) {
    return { status: 404, body: { success: false, errorCode: 'NOT_FOUND', errorMessage: 'Notulen tidak ditemukan.' } };
  }

  const leadership = isLeadership(auth);
  if (existing.sensitivity === 'LEADERSHIP_ONLY' && !leadership) {
    return { status: 403, body: { success: false, errorCode: 'AUTH_FORBIDDEN', errorMessage: 'Akses ditolak.' } };
  }
  if (!leadership && (isFinalStatus(existing.status) || existing.created_by_user_id !== auth.userId)) {
    return {
      status: 403,
      body: {
        success: false,
        errorCode: 'AUTH_FORBIDDEN',
        errorMessage: 'Hanya Admin atau Kepala Sekolah yang dapat menghapus notulen final atau milik pengguna lain.',
      },
    };
  }

  const nowIso = new Date().toISOString();
  if (fetched.hasExtendedSchema) {
    const { error } = await serverSupabase
      .from('meeting_minutes')
      .update({ deleted_at: nowIso, updated_at: nowIso, version: (Number(existing.version) || 1) + 1 })
      .eq('id', id);
    if (error) {
      return { status: 400, body: { success: false, errorCode: 'DB_ERROR', errorMessage: error.message } };
    }
  } else {
    const { error } = await serverSupabase.from('meeting_minutes').delete().eq('id', id);
    if (error) {
      return { status: 400, body: { success: false, errorCode: 'DB_ERROR', errorMessage: error.message } };
    }
  }

  return { status: 200, body: { success: true, id } };
}

export async function handleMarkMeetingMinuteRead(req: any, auth: AuthSuccessContext) {
  const id = String(req.body?.id || req.body?.minuteId || '').trim();
  if (!id) {
    return { status: 400, body: { success: false, errorCode: 'VALIDATION_ERROR', errorMessage: 'ID notulen wajib diisi.' } };
  }

  const fetched = await fetchMinuteRowById(id);
  if (fetched.error) {
    return { status: 500, body: { success: false, errorCode: 'DB_ERROR', errorMessage: fetched.error.message } };
  }
  const existing = fetched.row;
  if (!existing || existing.deleted_at) {
    return { status: 404, body: { success: false, errorCode: 'NOT_FOUND', errorMessage: 'Notulen tidak ditemukan.' } };
  }

  if (existing.sensitivity === 'LEADERSHIP_ONLY' && !isLeadership(auth)) {
    return { status: 403, body: { success: false, errorCode: 'AUTH_FORBIDDEN', errorMessage: 'Akses ditolak.' } };
  }

  const currentReads: string[] = Array.isArray(existing.read_by) ? existing.read_by : [];
  if (currentReads.includes(auth.userId)) {
    return { status: 200, body: { success: true, readBy: currentReads } };
  }

  const nextReads = [...currentReads, auth.userId];
  const { error } = await serverSupabase
    .from('meeting_minutes')
    .update({ read_by: nextReads })
    .eq('id', id);

  if (error) {
    return { status: 400, body: { success: false, errorCode: 'DB_ERROR', errorMessage: error.message } };
  }
  return { status: 200, body: { success: true, readBy: nextReads } };
}

export async function handleToggleMeetingActionItem(req: any, auth: AuthSuccessContext) {
  const id = String(req.body?.id || req.body?.minuteId || '').trim();
  const actionItemId = String(req.body?.actionItemId || '').trim();
  if (!id || !actionItemId) {
    return {
      status: 400,
      body: { success: false, errorCode: 'VALIDATION_ERROR', errorMessage: 'ID notulen dan ID tindak lanjut wajib diisi.' },
    };
  }

  const fetched = await fetchMinuteRowById(id);
  if (fetched.error) {
    return { status: 500, body: { success: false, errorCode: 'DB_ERROR', errorMessage: fetched.error.message } };
  }
  const existing = fetched.row;
  if (!existing || existing.deleted_at) {
    return { status: 404, body: { success: false, errorCode: 'NOT_FOUND', errorMessage: 'Notulen tidak ditemukan.' } };
  }

  const leadership = isLeadership(auth);
  if (existing.sensitivity === 'LEADERSHIP_ONLY' && !leadership) {
    return { status: 403, body: { success: false, errorCode: 'AUTH_FORBIDDEN', errorMessage: 'Akses ditolak.' } };
  }

  const fc = existing.formatted_content && typeof existing.formatted_content === 'object' ? { ...existing.formatted_content } : {};
  const actionItems = Array.isArray(fc.actionItems) ? [...fc.actionItems] : [];
  const targetIdx = actionItems.findIndex((item: any) => String(item?.id) === actionItemId);
  if (targetIdx < 0) {
    return { status: 404, body: { success: false, errorCode: 'NOT_FOUND', errorMessage: 'Item tindak lanjut tidak ditemukan.' } };
  }

  const targetItem = actionItems[targetIdx];
  const isCreator = existing.created_by_user_id === auth.userId;
  const isPic = isMatchingPic(targetItem?.pic, auth.user.full_name, auth.userId, targetItem?.picUserId);
  if (!leadership && !isCreator && !isPic) {
    return {
      status: 403,
      body: {
        success: false,
        errorCode: 'AUTH_FORBIDDEN',
        errorMessage: 'Hanya Admin, Kepala Sekolah, pembuat notulen, atau PIC terkait yang dapat memperbarui status tugas ini.',
      },
    };
  }

  const nextStatus = targetItem.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
  actionItems[targetIdx] = { ...targetItem, status: nextStatus };
  fc.actionItems = actionItems;

  const nowIso = new Date().toISOString();
  const updatePayload: Record<string, any> = {
    formatted_content: fc,
    updated_at: nowIso,
    ...(fetched.hasExtendedSchema ? { version: (Number(existing.version) || 1) + 1 } : {}),
  };

  const { error } = await serverSupabase
    .from('meeting_minutes')
    .update(updatePayload)
    .eq('id', id);

  if (error) {
    return { status: 400, body: { success: false, errorCode: 'DB_ERROR', errorMessage: error.message } };
  }

  return {
    status: 200,
    body: {
      success: true,
      actionItemId,
      status: nextStatus,
      updatedAt: nowIso,
      version: fetched.hasExtendedSchema ? (Number(existing.version) || 1) + 1 : 1,
    },
  };
}

export async function handleLockMeetingMinute(req: any, auth: AuthSuccessContext) {
  if (!isLeadership(auth)) {
    return {
      status: 403,
      body: {
        success: false,
        errorCode: 'AUTH_FORBIDDEN',
        errorMessage: 'Hanya Admin atau Kepala Sekolah yang dapat mengunci atau membuka revisi risalah final.',
      },
    };
  }

  const id = String(req.body?.id || req.body?.minuteId || '').trim();
  const mode = String(req.body?.mode || 'LOCK').trim().toUpperCase() === 'UNLOCK' ? 'UNLOCK' : 'LOCK';
  if (!id) {
    return { status: 400, body: { success: false, errorCode: 'VALIDATION_ERROR', errorMessage: 'ID notulen wajib diisi.' } };
  }

  const fetched = await fetchMinuteRowById(id);
  if (fetched.error) {
    return { status: 500, body: { success: false, errorCode: 'DB_ERROR', errorMessage: fetched.error.message } };
  }
  const existing = fetched.row;
  if (!existing || existing.deleted_at) {
    return { status: 404, body: { success: false, errorCode: 'NOT_FOUND', errorMessage: 'Notulen tidak ditemukan.' } };
  }

  const nowIso = new Date().toISOString();
  const updatePayload: Record<string, any> = {
    status: mode === 'LOCK' ? 'FINAL' : 'DRAFT',
    updated_at: nowIso,
    ...(fetched.hasExtendedSchema
      ? {
          locked_at: mode === 'LOCK' ? nowIso : null,
          version: (Number(existing.version) || 1) + 1,
        }
      : {}),
  };

  const res = fetched.hasExtendedSchema
    ? await serverSupabase.from('meeting_minutes').update(updatePayload).eq('id', id).select(EXTENDED_COLS).single()
    : await serverSupabase.from('meeting_minutes').update(updatePayload).eq('id', id).select(CORE_COLS).single();

  if (res.error) {
    return { status: 400, body: { success: false, errorCode: 'DB_ERROR', errorMessage: res.error.message } };
  }
  return { status: 200, body: { success: true, data: mapRowToDetail(res.data) } };
}

export async function handleIssueMeetingDocToken(req: any, auth: AuthSuccessContext) {
  const id = String(req.body?.id || req.body?.minuteId || '').trim();
  if (!id) {
    return { status: 400, body: { success: false, errorCode: 'VALIDATION_ERROR', errorMessage: 'ID notulen wajib diisi.' } };
  }

  const fetched = await fetchMinuteRowById(id);
  if (fetched.error) {
    return { status: 500, body: { success: false, errorCode: 'DB_ERROR', errorMessage: fetched.error.message } };
  }
  const existing = fetched.row;
  if (!existing || existing.deleted_at) {
    return { status: 404, body: { success: false, errorCode: 'NOT_FOUND', errorMessage: 'Notulen tidak ditemukan.' } };
  }

  const leadership = isLeadership(auth);
  if (existing.sensitivity === 'LEADERSHIP_ONLY' && !leadership) {
    return { status: 403, body: { success: false, errorCode: 'AUTH_FORBIDDEN', errorMessage: 'Akses ditolak.' } };
  }
  if (!leadership && existing.created_by_user_id !== auth.userId) {
    return { status: 403, body: { success: false, errorCode: 'AUTH_FORBIDDEN', errorMessage: 'Tidak berwenang menerbitkan QR verifikasi notulen ini.' } };
  }

  const dateStr = String(existing.date || new Date().toISOString().slice(0, 10));
  const [yearPart, monthPart] = dateStr.split('-');
  const docNo = String(req.body?.docNo || existing.doc_no || `421.3/NOTULEN-${id.slice(-6).toUpperCase()}/${yearPart || '2026'}`);

  const tokenResult = await issueOfficialDocumentToken(
    {
      docNo,
      docId: id,
      type: 'NOTULEN_RAPAT',
      month: monthPart || '01',
      year: yearPart || '2026',
      school: String(req.body?.school || 'SMP Terpadu Al-Ittihadiyah & SMA Terpadu As Salaam'),
      signatory: String(existing.leader_name || 'Kepala Sekolah'),
    },
    auth
  );

  if (tokenResult.status === 200 && tokenResult.body?.success && fetched.hasExtendedSchema) {
    await serverSupabase
      .from('meeting_minutes')
      .update({
        doc_no: tokenResult.body.docNo,
        doc_verify_sig: tokenResult.body.sig,
        doc_verify_iat: tokenResult.body.iat,
      })
      .eq('id', id);
  }

  return tokenResult;
}
