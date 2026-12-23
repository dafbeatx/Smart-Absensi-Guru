// api/_shared/holidays-cloud.ts
// Shared server proxy helpers for Academic Calendar & Holidays (Admin/Operator RBAC).
// Kept inside api/_shared/ so active Vercel serverless function count stays <= 12.

import { serverSupabase, type AuthSuccessContext } from './session-auth.js';

const HOLIDAY_EXTENDED_COLS =
  'id, date, end_date, name, type, category_type, is_holiday, allow_attendance, description, created_at';
const HOLIDAY_BASE_COLS =
  'id, date, name, type, category_type, is_holiday, description, created_at';

const missingRangeToggleColsByClient = new WeakMap<object, boolean>();

function isHolidayManagerRole(auth: AuthSuccessContext): boolean {
  const role = String(auth.user?.role || auth.role || '')
    .toUpperCase()
    .trim();
  return role === 'ADMIN' || role === 'SUPERADMIN' || role === 'OPERATOR';
}

function isMissingHolidayExtendedColError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    (msg.includes('end_date') && (msg.includes('schema cache') || msg.includes('column') || msg.includes('does not exist'))) ||
    (msg.includes('allow_attendance') && (msg.includes('schema cache') || msg.includes('column') || msg.includes('does not exist')))
  );
}

function isMissingLegacyHolidayColError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    msg.includes("could not find the 'category_type'") ||
    msg.includes("could not find the 'is_holiday'") ||
    msg.includes("could not find the 'type'")
  );
}

function mapHolidayRow(row: any, fallbackEndDate?: string | null, fallbackAllow?: boolean) {
  const isSchedule =
    row?.category_type === 'SCHEDULE' ||
    row?.is_holiday === false ||
    (row?.is_holiday === undefined &&
      ['RAPAT', 'UJIAN', 'UPACARA', 'WORKSHOP', 'OTHER'].includes(String(row?.type || '').toUpperCase()));

  const dateStr = String(row?.date || '').trim().slice(0, 10);
  const rawEnd = row?.end_date ? String(row.end_date).trim().slice(0, 10) : fallbackEndDate ? String(fallbackEndDate).trim().slice(0, 10) : '';

  return {
    id: String(row?.id || ''),
    date: dateStr,
    end_date: rawEnd && rawEnd >= dateStr ? rawEnd : dateStr,
    name: String(row?.name || ''),
    type: String(row?.type || 'SCHOOL_HOLIDAY'),
    category_type: row?.category_type || (isSchedule ? 'SCHEDULE' : 'HOLIDAY'),
    is_holiday: row?.is_holiday !== undefined ? Boolean(row.is_holiday) : !isSchedule,
    allow_attendance:
      row?.allow_attendance !== undefined ? Boolean(row.allow_attendance) : Boolean(fallbackAllow),
    description: row?.description || undefined,
    created_at: row?.created_at || new Date().toISOString(),
  };
}

function isIsoDateString(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val);
}

export async function handleSaveHoliday(req: any, auth: AuthSuccessContext) {
  if (!isHolidayManagerRole(auth)) {
    return {
      status: 403,
      body: {
        success: false,
        errorCode: 'AUTH_FORBIDDEN',
        errorMessage: 'Hanya Admin atau Operator yang berwenang mengatur kalender hari libur.',
      },
    };
  }

  const body = req.body || {};
  const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : '';
  const name = String(body.name || '').trim();
  const date = String(body.date || '').trim().slice(0, 10);
  const rawEndDate = body.end_date ? String(body.end_date).trim().slice(0, 10) : '';
  const endDate = rawEndDate || date;

  if (!name) {
    return {
      status: 400,
      body: { success: false, errorCode: 'VALIDATION_ERROR', errorMessage: 'Nama hari libur atau agenda wajib diisi.' },
    };
  }
  if (!isIsoDateString(date)) {
    return {
      status: 400,
      body: { success: false, errorCode: 'VALIDATION_ERROR', errorMessage: 'Format tanggal mulai tidak valid (harus YYYY-MM-DD).' },
    };
  }
  if (!isIsoDateString(endDate) || endDate < date) {
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.',
      },
    };
  }

  const holidayType = String(body.type || 'SCHOOL_HOLIDAY').trim() || 'SCHOOL_HOLIDAY';
  const isSchedule =
    body.category_type === 'SCHEDULE' ||
    body.is_holiday === false ||
    (body.is_holiday === undefined && ['RAPAT', 'UJIAN', 'UPACARA', 'WORKSHOP'].includes(holidayType));

  const categoryType = body.category_type === 'SCHEDULE' || isSchedule ? 'SCHEDULE' : 'HOLIDAY';
  const isHolidayFlag = categoryType === 'HOLIDAY';
  const allowAttendance = categoryType === 'HOLIDAY' ? Boolean(body.allow_attendance) : false;
  const description = typeof body.description === 'string' && body.description.trim() ? body.description.trim() : null;

  const clientObj = serverSupabase as unknown as object;
  const skipExtendedCols = missingRangeToggleColsByClient.get(clientObj) === true;

  const targetId = id || `hol_${Date.now()}`;
  const extendedPayload: Record<string, any> = {
    ...(id ? {} : { id: targetId }),
    date,
    end_date: endDate,
    name,
    type: holidayType,
    category_type: categoryType,
    is_holiday: isHolidayFlag,
    allow_attendance: allowAttendance,
    description,
  };

  const basePayload: Record<string, any> = {
    ...(id ? {} : { id: targetId }),
    date,
    name,
    type: holidayType,
    category_type: categoryType,
    is_holiday: isHolidayFlag,
    description,
  };

  const execWrite = async (payload: Record<string, any>, selectCols: string) => {
    if (id) {
      return serverSupabase.from('holidays').update(payload).eq('id', id).select(selectCols).maybeSingle();
    }
    return serverSupabase.from('holidays').insert([payload]).select(selectCols).single();
  };

  let res = await execWrite(
    skipExtendedCols ? basePayload : extendedPayload,
    skipExtendedCols ? HOLIDAY_BASE_COLS : HOLIDAY_EXTENDED_COLS
  );

  let schemaPending = skipExtendedCols;
  if (!skipExtendedCols && res.error && isMissingHolidayExtendedColError(res.error)) {
    missingRangeToggleColsByClient.set(clientObj, true);
    schemaPending = true;
    res = await execWrite(basePayload, HOLIDAY_BASE_COLS);
  }

  if (res.error && isMissingLegacyHolidayColError(res.error)) {
    const minimalPayload: Record<string, any> = {
      ...(id ? {} : { id: targetId }),
      date,
      name,
      description,
    };
    res = await execWrite(minimalPayload, 'id, date, name, description, created_at');
  }

  if (res.error) {
    return {
      status: 400,
      body: { success: false, errorCode: 'DB_ERROR', errorMessage: res.error.message },
    };
  }

  if (!res.data) {
    return {
      status: 404,
      body: { success: false, errorCode: 'NOT_FOUND', errorMessage: 'Data kalender tidak ditemukan.' },
    };
  }

  return {
    status: id ? 200 : 201,
    body: {
      success: true,
      ...(schemaPending ? { schemaPending: true } : {}),
      data: mapHolidayRow(res.data, endDate, allowAttendance),
    },
  };
}

export async function handleToggleHolidayAttendance(req: any, auth: AuthSuccessContext) {
  if (!isHolidayManagerRole(auth)) {
    return {
      status: 403,
      body: {
        success: false,
        errorCode: 'AUTH_FORBIDDEN',
        errorMessage: 'Hanya Admin atau Operator yang berwenang mengubah sakelar presensi hari libur.',
      },
    };
  }

  const body = req.body || {};
  const id = String(body.id || '').trim();
  if (!id || typeof body.allow_attendance !== 'boolean') {
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'ID hari libur dan status sakelar presensi wajib diisi.',
      },
    };
  }

  const clientObj = serverSupabase as unknown as object;
  if (missingRangeToggleColsByClient.get(clientObj) === true) {
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'MIGRATION_REQUIRED',
        errorMessage: 'Kolom allow_attendance belum tersedia di database. Jalankan migrasi SQL 87A terlebih dahulu.',
      },
    };
  }

  const { data, error } = await serverSupabase
    .from('holidays')
    .update({ allow_attendance: body.allow_attendance })
    .eq('id', id)
    .select(HOLIDAY_EXTENDED_COLS)
    .maybeSingle();

  if (error) {
    if (isMissingHolidayExtendedColError(error)) {
      missingRangeToggleColsByClient.set(clientObj, true);
      return {
        status: 400,
        body: {
          success: false,
          errorCode: 'MIGRATION_REQUIRED',
          errorMessage: 'Kolom allow_attendance belum tersedia di database. Jalankan migrasi SQL 87A terlebih dahulu.',
        },
      };
    }
    return {
      status: 400,
      body: { success: false, errorCode: 'DB_ERROR', errorMessage: error.message },
    };
  }

  if (!data) {
    return {
      status: 404,
      body: { success: false, errorCode: 'NOT_FOUND', errorMessage: 'Data hari libur tidak ditemukan.' },
    };
  }

  return {
    status: 200,
    body: {
      success: true,
      data: mapHolidayRow(data),
    },
  };
}

export async function handleDeleteHoliday(req: any, auth: AuthSuccessContext) {
  if (!isHolidayManagerRole(auth)) {
    return {
      status: 403,
      body: {
        success: false,
        errorCode: 'AUTH_FORBIDDEN',
        errorMessage: 'Hanya Admin atau Operator yang berwenang menghapus entri kalender.',
      },
    };
  }

  const id = String(req.body?.id || req.query?.id || '').trim();
  if (!id) {
    return {
      status: 400,
      body: { success: false, errorCode: 'VALIDATION_ERROR', errorMessage: 'ID entri kalender wajib diisi.' },
    };
  }

  const { error } = await serverSupabase.from('holidays').delete().eq('id', id);
  if (error) {
    return {
      status: 400,
      body: { success: false, errorCode: 'DB_ERROR', errorMessage: error.message },
    };
  }

  return { status: 200, body: { success: true, deleted: true, id } };
}
