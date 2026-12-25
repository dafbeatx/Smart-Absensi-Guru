// api/_shared/auto-checkout.ts
// Shared server-side Auto Check-Out helper (ONLY checks out teachers who already checked in).
// Respects dynamic Admin settings stored in system_settings.
// Kept inside api/_shared/ so it counts 0 toward Vercel's 12 serverless function limit.

import crypto from 'node:crypto';

export interface AutoCheckoutResult {
  ok: boolean;
  date: string;
  skippedReason?: 'WEEKEND' | 'HOLIDAY' | 'DISABLED_BY_SETTINGS' | 'AUTO_CHECKOUT_DISABLED' | 'BEFORE_TRIGGER_TIME';
  holidayName?: string;
  checkoutTimeApplied?: string;
  pointsAwardedPerTeacher?: number;
  processedCount: number;
  skippedNoCheckInCount: number;
  skippedAlreadyCheckedOutCount: number;
  skippedLeaveCount: number;
  updatedUserIds: string[];
  errors: string[];
}

function parseHhMmToMinutes(timeStr: string | null | undefined, fallbackMin: number): number {
  if (!timeStr) return fallbackMin;
  const clean = String(timeStr).trim().slice(0, 5);
  const parts = clean.split(':');
  if (parts.length < 2) return fallbackMin;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m)) return fallbackMin;
  return h * 60 + m;
}

function minutesToHhMmSs(totalMin: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMin));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
}

function getJakartaDateTimeInfo(targetDateStr?: string): { dateStr: string; dayOfWeek: number; currentHhMm: string; todayStr: string } {
  const now = new Date();
  const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(now);
  const currentHhMm = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta', hour12: false, hour: '2-digit', minute: '2-digit' }).slice(0, 5);

  if (targetDateStr && /^\d{4}-\d{2}-\d{2}$/.test(targetDateStr)) {
    const [y, m, d] = targetDateStr.split('-').map(Number);
    return {
      dateStr: targetDateStr,
      dayOfWeek: new Date(Date.UTC(y, m - 1, d)).getUTCDay(),
      currentHhMm,
      todayStr,
    };
  }

  const [y, m, d] = todayStr.split('-').map(Number);
  return {
    dateStr: todayStr,
    dayOfWeek: new Date(Date.UTC(y, m - 1, d)).getUTCDay(),
    currentHhMm,
    todayStr,
  };
}

function isHolidayRowOffDay(h: any): boolean {
  if (!h) return false;
  if (h.category_type === 'SCHEDULE' || h.is_holiday === false) return false;
  if (
    h.is_holiday === undefined &&
    ['RAPAT', 'UJIAN', 'UPACARA', 'WORKSHOP', 'OTHER'].includes(String(h.type || '').toUpperCase())
  ) {
    return false;
  }
  return true;
}

function isHolidayRowMatchingDate(h: any, dateStr: string): boolean {
  if (!h?.date || !dateStr) return false;
  const start = String(h.date).trim().slice(0, 10);
  const rawEnd = h.end_date ? String(h.end_date).trim().slice(0, 10) : '';
  const end = rawEnd && rawEnd >= start ? rawEnd : start;
  return start <= dateStr && dateStr <= end;
}

function isMissingHolidayRangeColError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    msg.includes('end_date') ||
    msg.includes('allow_attendance')
  );
}

function isBlockingLeaveRow(leave: any): boolean {
  if (!leave) return false;
  const status = String(leave.status || leave.approval_status || 'PENDING').toUpperCase().trim();
  const activeStatuses = ['APPROVED', 'APPROVED_BY_KEPSEK', 'PENDING', 'SUBMITTED', 'UNDER_REVIEW'];
  if (!activeStatuses.includes(status)) return false;

  const lType = String(leave.type || leave.leave_type || 'IZIN').toUpperCase().trim();
  if (lType !== 'KOREKSI_ABSEN') {
    return true; // SAKIT, IZIN, CUTI, DINAS_LUAR
  }

  const reason = String(leave.reason || '').toUpperCase();
  return (
    reason.includes('MENJADI SAKIT') ||
    reason.includes('MENJADI IZIN') ||
    reason.includes('MENJADI CUTI') ||
    reason.includes('MENJADI DINAS_LUAR') ||
    reason.includes('MENJADI ALFA')
  );
}

/**
 * Menjalankan Auto Absen Pulang (CHECK_OUT saja) pada hari kerja aktif sesuai Pengaturan Sistem Admin.
 * - Guru yang SUDAH absen masuk (HADIR / TERLAMBAT) dan belum pulang akan diisi check_out_time.
 * - Guru yang BELUM absen masuk TIDAK di-auto check-in (tetap mengikuti jalur manual Admin / absen mandiri).
 * - Menghormati toggle auto_attendance_enabled, auto_checkout_enabled, custom time, poin, libur, & izin.
 */
export async function runAutoCheckout(
  supabaseClient: any,
  options?: { targetDateStr?: string; forceRun?: boolean }
): Promise<AutoCheckoutResult> {
  const { dateStr, dayOfWeek, currentHhMm, todayStr } = getJakartaDateTimeInfo(options?.targetDateStr);
  const errors: string[] = [];

  // 1. Load system_settings including complete Auto Absen configuration
  let saturdayIsHoliday = true;
  let sundayIsHoliday = true;
  let workCheckoutStart = '12:00';
  let fridayCheckoutStart = '10:00';

  let autoAttendanceEnabled = true;
  let autoCheckoutEnabled = true;
  let autoCheckoutTimeMode: 'FOLLOW_SCHEDULE' | 'CUSTOM' = 'FOLLOW_SCHEDULE';
  let autoCheckoutCustomTime = '13:00';
  let autoCheckoutCustomFridayTime = '11:00';
  let autoCheckoutTriggerTime = '16:30';
  let autoCheckoutPoints = 10;
  let autoSkipHolidays = true;
  let autoSkipLeaves = true;
  let preserveCheckInSource = true;

  const AUTO_CHECKOUT_SETTING_KEYS = [
    'saturday_is_holiday',
    'sunday_is_holiday',
    'work_checkout_start',
    'friday_checkout_start',
    'auto_attendance_enabled',
    'auto_checkout_enabled',
    'auto_checkout_time_mode',
    'auto_checkout_custom_time',
    'auto_checkout_custom_friday_time',
    'auto_checkout_trigger_time',
    'auto_checkout_points',
    'auto_attendance_skip_holidays',
    'auto_attendance_skip_leaves',
    'auto_checkout_preserve_checkin_source',
  ];

  try {
    const settingsQuery: any = supabaseClient.from('system_settings').select('key, value');
    const { data: settingsRows } =
      typeof settingsQuery.in === 'function'
        ? await settingsQuery.in('key', AUTO_CHECKOUT_SETTING_KEYS)
        : await settingsQuery;
    if (Array.isArray(settingsRows)) {
      const map: Record<string, string> = {};
      for (const row of settingsRows) {
        if (row?.key && row?.value !== undefined) {
          map[row.key] = String(row.value);
        }
      }
      if (map.saturday_is_holiday !== undefined) saturdayIsHoliday = map.saturday_is_holiday !== 'false';
      if (map.sunday_is_holiday !== undefined) sundayIsHoliday = map.sunday_is_holiday !== 'false';
      if (map.work_checkout_start) workCheckoutStart = map.work_checkout_start.slice(0, 5);
      if (map.friday_checkout_start) fridayCheckoutStart = map.friday_checkout_start.slice(0, 5);

      if (map.auto_attendance_enabled !== undefined) autoAttendanceEnabled = map.auto_attendance_enabled !== 'false';
      if (map.auto_checkout_enabled !== undefined) autoCheckoutEnabled = map.auto_checkout_enabled !== 'false';
      if (map.auto_checkout_time_mode === 'CUSTOM') autoCheckoutTimeMode = 'CUSTOM';
      if (map.auto_checkout_custom_time) autoCheckoutCustomTime = map.auto_checkout_custom_time.slice(0, 5);
      if (map.auto_checkout_custom_friday_time) autoCheckoutCustomFridayTime = map.auto_checkout_custom_friday_time.slice(0, 5);
      if (map.auto_checkout_trigger_time) autoCheckoutTriggerTime = map.auto_checkout_trigger_time.slice(0, 5);
      if (map.auto_checkout_points !== undefined) {
        const parsedPts = parseInt(map.auto_checkout_points, 10);
        if (!isNaN(parsedPts)) autoCheckoutPoints = Math.max(0, Math.min(20, parsedPts));
      }
      if (map.auto_attendance_skip_holidays !== undefined) autoSkipHolidays = map.auto_attendance_skip_holidays !== 'false';
      if (map.auto_attendance_skip_leaves !== undefined) autoSkipLeaves = map.auto_attendance_skip_leaves !== 'false';
      if (map.auto_checkout_preserve_checkin_source !== undefined) preserveCheckInSource = map.auto_checkout_preserve_checkin_source !== 'false';
    }
  } catch (err: any) {
    errors.push(`Warning loading system_settings: ${err?.message || String(err)}`);
  }

  // 1b. Respect master switches from Pengaturan
  if (!autoAttendanceEnabled) {
    return {
      ok: true,
      date: dateStr,
      skippedReason: 'DISABLED_BY_SETTINGS',
      processedCount: 0,
      skippedNoCheckInCount: 0,
      skippedAlreadyCheckedOutCount: 0,
      skippedLeaveCount: 0,
      updatedUserIds: [],
      errors,
    };
  }

  if (!autoCheckoutEnabled && !options?.forceRun) {
    return {
      ok: true,
      date: dateStr,
      skippedReason: 'AUTO_CHECKOUT_DISABLED',
      processedCount: 0,
      skippedNoCheckInCount: 0,
      skippedAlreadyCheckedOutCount: 0,
      skippedLeaveCount: 0,
      updatedUserIds: [],
      errors,
    };
  }

  // Respect trigger time only when executing live for TODAY via cron (skip when testing specific targetDateStr or forceRun)
  if (!options?.forceRun && !options?.targetDateStr && dateStr === todayStr) {
    if (parseHhMmToMinutes(currentHhMm, 0) < parseHhMmToMinutes(autoCheckoutTriggerTime, 16 * 60 + 30)) {
      return {
        ok: true,
        date: dateStr,
        skippedReason: 'BEFORE_TRIGGER_TIME',
        processedCount: 0,
        skippedNoCheckInCount: 0,
        skippedAlreadyCheckedOutCount: 0,
        skippedLeaveCount: 0,
        updatedUserIds: [],
        errors,
      };
    }
  }

  // 2 & 3. Holiday & Weekend Guard (supports end_date ranges & allow_attendance=true override priority)
  let holidayRowsForDate: any[] = [];
  let hasHolidayOverrideOpen = false;
  if (autoSkipHolidays) {
    try {
      let holidayQuery: any = supabaseClient
        .from('holidays')
        .select('id, date, end_date, name, type, category_type, is_holiday, allow_attendance');
      let holidayRes =
        typeof holidayQuery.lte === 'function'
          ? await holidayQuery.lte('date', dateStr)
          : await holidayQuery.eq('date', dateStr);

      if (holidayRes?.error && isMissingHolidayRangeColError(holidayRes.error)) {
        holidayQuery = supabaseClient
          .from('holidays')
          .select('id, date, name, type, category_type, is_holiday');
        holidayRes =
          typeof holidayQuery.eq === 'function'
            ? await holidayQuery.eq('date', dateStr)
            : await holidayQuery;
      }

      const rawRows = Array.isArray(holidayRes?.data) ? holidayRes.data : [];
      const matchingAllRows = rawRows.filter((h: any) => isHolidayRowMatchingDate(h, dateStr));
      holidayRowsForDate = matchingAllRows.filter((h: any) => isHolidayRowOffDay(h));
      hasHolidayOverrideOpen = matchingAllRows.some((h: any) => h?.allow_attendance === true);
    } catch (err: any) {
      errors.push(`Warning checking holidays: ${err?.message || String(err)}`);
    }

    if (!hasHolidayOverrideOpen) {
      const activeHoliday = holidayRowsForDate[0] || null;
      if (activeHoliday) {
        return {
          ok: true,
          date: dateStr,
          skippedReason: 'HOLIDAY',
          holidayName: activeHoliday.name || 'Hari Libur',
          processedCount: 0,
          skippedNoCheckInCount: 0,
          skippedAlreadyCheckedOutCount: 0,
          skippedLeaveCount: 0,
          updatedUserIds: [],
          errors,
        };
      }

      if ((dayOfWeek === 6 && saturdayIsHoliday) || (dayOfWeek === 0 && sundayIsHoliday)) {
        return {
          ok: true,
          date: dateStr,
          skippedReason: 'WEEKEND',
          processedCount: 0,
          skippedNoCheckInCount: 0,
          skippedAlreadyCheckedOutCount: 0,
          skippedLeaveCount: 0,
          updatedUserIds: [],
          errors,
        };
      }
    }
  }

  // 4. Load active users, leaves, and today's attendance
  const { data: usersRows, error: usersErr } = await supabaseClient
    .from('users')
    .select('id, full_name, role, account_status');

  if (usersErr) {
    throw new Error(`Gagal membaca daftar user aktif: ${usersErr.message}`);
  }

  const activeUserById = new Map<string, { id: string; full_name: string }>();
  for (const u of usersRows || []) {
    if (!u?.id) continue;
    if (u.account_status && u.account_status !== 'ACTIVE') continue;
    const role = String(u.role || 'GURU').toUpperCase();
    if (role === 'GURU' || role === 'KEPSEK' || role === 'ADMIN' || role === 'OPERATOR' || role === '') {
      activeUserById.set(u.id, { id: u.id, full_name: u.full_name || 'Guru' });
    }
  }

  const leaveExcludedUserIds = new Set<string>();
  if (autoSkipLeaves) {
    try {
      const { data: leavesRows } = await supabaseClient
        .from('leaves')
        .select('id, user_id, type, status, start_date, end_date, reason')
        .lte('start_date', dateStr)
        .gte('end_date', dateStr);

      for (const l of leavesRows || []) {
        if (l?.user_id && isBlockingLeaveRow(l)) {
          leaveExcludedUserIds.add(l.user_id);
        }
      }
    } catch (err: any) {
      errors.push(`Warning checking leaves: ${err?.message || String(err)}`);
    }
  }

  const { data: attendanceRows, error: attErr } = await supabaseClient
    .from('attendance')
    .select('id, user_id, date, status, check_in_time, check_out_time, verification_method, attendance_source, notes')
    .eq('date', dateStr);

  if (attErr) {
    throw new Error(`Gagal membaca data presensi ${dateStr}: ${attErr.message}`);
  }

  const isFriday = dayOfWeek === 5;
  const officialCheckoutHhMm =
    autoCheckoutTimeMode === 'CUSTOM'
      ? (isFriday ? autoCheckoutCustomFridayTime : autoCheckoutCustomTime)
      : (isFriday ? fridayCheckoutStart : workCheckoutStart);
  const officialCheckoutMin = parseHhMmToMinutes(officialCheckoutHhMm, isFriday ? 10 * 60 : 12 * 60);

  const attendanceByUserId = new Map<string, any>();
  for (const row of attendanceRows || []) {
    if (row?.user_id) {
      attendanceByUserId.set(row.user_id, row);
    }
  }

  const updatedUserIds: string[] = [];
  let skippedNoCheckInCount = 0;
  let skippedAlreadyCheckedOutCount = 0;
  let skippedLeaveCount = 0;

  interface PendingCheckoutTarget {
    userId: string;
    userName: string;
    attId: string;
    finalCheckOutTime: string;
    displayCheckout: string;
    upsertPayload: Record<string, unknown>;
    minimalPayload: Record<string, unknown>;
  }

  const pendingTargets: PendingCheckoutTarget[] = [];

  for (const [userId, user] of activeUserById.entries()) {
    if (autoSkipLeaves && leaveExcludedUserIds.has(userId)) {
      skippedLeaveCount++;
      continue;
    }

    const att = attendanceByUserId.get(userId);
    if (!att || !att.check_in_time) {
      skippedNoCheckInCount++;
      continue;
    }

    if (att.check_out_time) {
      skippedAlreadyCheckedOutCount++;
      continue;
    }

    const st = String(att.status || '').toUpperCase();
    if (st !== 'HADIR' && st !== 'TERLAMBAT') {
      skippedLeaveCount++;
      continue;
    }

    const checkInMin = parseHhMmToMinutes(att.check_in_time, 7 * 60);
    let targetCheckoutMin = officialCheckoutMin;
    if (checkInMin >= officialCheckoutMin) {
      targetCheckoutMin = Math.max(16 * 60 + 30, Math.min(23 * 60 + 55, checkInMin + 5));
    }

    const finalCheckOutTime = minutesToHhMmSs(targetCheckoutMin);
    const displayCheckout = finalCheckOutTime.slice(0, 5);
    const autoNoteTag = `Auto Pulang (${displayCheckout} WIB)`;
    const nextNotes = att.notes ? `${att.notes} • ${autoNoteTag}` : `Presensi pulang otomatis sistem (${autoNoteTag})`;

    const upsertPayload: Record<string, unknown> = {
      id: att.id,
      user_id: att.user_id || userId,
      date: att.date || dateStr,
      status: att.status,
      check_in_time: att.check_in_time,
      check_out_time: finalCheckOutTime,
      notes: nextNotes,
    };

    if (!preserveCheckInSource) {
      upsertPayload.verification_method = 'SYSTEM_AUTO';
      upsertPayload.attendance_source = 'SYSTEM_AUTO';
    }

    pendingTargets.push({
      userId,
      userName: user.full_name,
      attId: att.id,
      finalCheckOutTime,
      displayCheckout,
      upsertPayload,
      minimalPayload: {
        id: att.id,
        user_id: att.user_id || userId,
        date: att.date || dateStr,
        status: att.status,
        check_in_time: att.check_in_time,
        check_out_time: finalCheckOutTime,
      },
    });
  }

  // Batch 1: Update attendance check-out times cleanly (1 DB round-trip for N teachers)
  if (pendingTargets.length > 0) {
    const attTable = supabaseClient.from('attendance') as any;
    if (typeof attTable.upsert === 'function') {
      let { error: batchErr } = await attTable.upsert(
        pendingTargets.map((t) => t.upsertPayload),
        { onConflict: 'id' }
      );

      if (
        batchErr &&
        (String(batchErr.message || '').includes('notes') || String(batchErr.message || '').includes('column'))
      ) {
        const retry = await attTable.upsert(
          pendingTargets.map((t) => t.minimalPayload),
          { onConflict: 'id' }
        );
        batchErr = retry.error;
      }

      if (batchErr) {
        errors.push(`Gagal batch update auto checkout: ${batchErr.message}`);
      } else {
        for (const t of pendingTargets) {
          updatedUserIds.push(t.userId);
        }
      }
    } else {
      // Fallback for legacy test stubs lacking .upsert()
      for (const t of pendingTargets) {
        const { check_out_time, notes, verification_method, attendance_source } = t.upsertPayload;
        const singleUpdate: Record<string, unknown> = {
          check_out_time,
          ...(notes !== undefined ? { notes } : {}),
          ...(verification_method !== undefined ? { verification_method } : {}),
          ...(attendance_source !== undefined ? { attendance_source } : {}),
        };
        let { error: updErr } = await supabaseClient
          .from('attendance')
          .update(singleUpdate)
          .eq('id', t.attId);
        if (updErr && (String(updErr.message || '').includes('notes') || String(updErr.message || '').includes('column'))) {
          const retry = await supabaseClient
            .from('attendance')
            .update({ check_out_time: t.finalCheckOutTime })
            .eq('id', t.attId);
          updErr = retry.error;
        }
        if (updErr) {
          errors.push(`Gagal update auto checkout ${t.userId}: ${updErr.message}`);
        } else {
          updatedUserIds.push(t.userId);
        }
      }
    }
  }

  // Batch 2 & 3: Idempotent CHECK_OUT point ledger (1 batch SELECT + 1 batch INSERT/UPSERT)
  const succeededTargetSet = new Set(updatedUserIds);
  const succeededTargets = pendingTargets.filter((t) => succeededTargetSet.has(t.userId));
  if (succeededTargets.length > 0) {
    try {
      const existingPointUserIds = new Set<string>();
      const ptQuery: any = supabaseClient
        .from('teacher_point_history')
        .select('user_id')
        .eq('date', dateStr)
        .eq('activity_type', 'CHECK_OUT');

      const ptLookupRes =
        typeof ptQuery.in === 'function'
          ? await ptQuery.in('user_id', updatedUserIds)
          : await ptQuery;

      if (Array.isArray(ptLookupRes?.data)) {
        for (const row of ptLookupRes.data) {
          if (row?.user_id) existingPointUserIds.add(String(row.user_id));
        }
      }

      const nowIso = new Date().toISOString();
      const pointRowsToInsert = succeededTargets
        .filter((t) => !existingPointUserIds.has(t.userId))
        .map((t) => ({
          id:
            typeof crypto.randomUUID === 'function'
              ? crypto.randomUUID()
              : `pt_co_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          user_id: t.userId,
          teacher_name: t.userName,
          date: dateStr,
          points: autoCheckoutPoints,
          activity_type: 'CHECK_OUT',
          title: autoCheckoutPoints > 0 ? 'Presensi Pulang Tuntas Bertugas' : 'Presensi Pulang Otomatis (0 Poin)',
          description: `Tercatat presensi pulang otomatis sistem pada pukul ${t.displayCheckout} WIB`,
          idempotency_key: `att:${t.userId}:${dateStr}:CHECK_OUT`,
          status: 'VALID',
          source: 'SYSTEM',
          occurred_at: dateStr,
          created_at: nowIso,
        }));

      if (pointRowsToInsert.length > 0) {
        const ptTable = supabaseClient.from('teacher_point_history') as any;
        const isMissingOnConflictConstraintError = (err: any): boolean => {
          const code = String(err?.code || '');
          const msg = String(err?.message || '').toLowerCase();
          return code === '42P10' || msg.includes('no unique or exclusion constraint matching');
        };
        if (typeof ptTable.upsert === 'function') {
          let { error: ptBatchErr } = await ptTable.upsert(pointRowsToInsert, {
            onConflict: 'idempotency_key',
            ignoreDuplicates: true,
          });
          // Fallback if production DB still uses partial unique index on idempotency_key (42P10)
          if (ptBatchErr && isMissingOnConflictConstraintError(ptBatchErr)) {
            const fallbackUpsert = await ptTable.upsert(pointRowsToInsert, {
              onConflict: 'user_id,date,activity_type',
              ignoreDuplicates: true,
            });
            ptBatchErr = fallbackUpsert?.error ?? null;
          }
          if (ptBatchErr && isMissingOnConflictConstraintError(ptBatchErr)) {
            ptBatchErr = null;
            for (const row of pointRowsToInsert) {
              const { error: rowInsErr } = await ptTable.insert(row);
              if (rowInsErr) {
                const rowMsg = String(rowInsErr?.message || '');
                const rowCode = String(rowInsErr?.code || '');
                if (rowCode !== '23505' && !rowMsg.includes('duplicate')) {
                  errors.push(`Warning batch recording checkout points: ${rowMsg}`);
                }
              }
            }
          }
          if (ptBatchErr) {
            const msg = String(ptBatchErr?.message || '');
            const code = String(ptBatchErr?.code || '');
            if (code !== '23505' && !msg.includes('duplicate')) {
              errors.push(`Warning batch recording checkout points: ${msg}`);
            }
          }
        } else {
          for (const row of pointRowsToInsert) {
            await ptTable.insert(row);
          }
        }
      }
    } catch (ptErr: any) {
      const msg = String(ptErr?.message || '');
      if (!msg.includes('duplicate') && !msg.includes('23505')) {
        errors.push(`Warning batch recording checkout points: ${msg}`);
      }
    }
  }

  return {
    ok: true,
    date: dateStr,
    checkoutTimeApplied: `${officialCheckoutHhMm}:00`,
    pointsAwardedPerTeacher: autoCheckoutPoints,
    processedCount: updatedUserIds.length,
    skippedNoCheckInCount,
    skippedAlreadyCheckedOutCount,
    skippedLeaveCount,
    updatedUserIds,
    errors,
  };
}
