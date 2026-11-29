import type {
  AttendanceRecord,
  AttendanceStatus,
  LeaveRequest,
  UserProfile,
} from '../types/database.types';
import {
  evaluateAttendanceStatus,
  isAutoAttendanceRecord,
  isDateOffDay,
} from './time.utils';
import {
  isLeaveApprovedStatus,
  isLeavePendingStatus,
  isTeacherLeaveMatch,
  isTeacherRecordMatch,
  normalizeDateToJakarta,
} from '../services/analytics.service';

export type ExecutiveTimeRangeOption = '1_DAY' | '7_DAYS' | '1_MONTH' | '1_YEAR';

export interface ExecutiveDailySummary {
  totalGuruCount: number;
  hadirCount: number;
  terlambatCount: number;
  izinCount: number;
  belumAbsenCount: number;
  totalPresentCount: number;
  completeCheckOutCount: number;
  pendingCheckOutCount: number;
  attendancePercentage: number;
  hadirPercentage: number;
  terlambatPercentage: number;
  izinPercentage: number;
  belumPercentage: number;
}

export interface ExecutiveTrendPoint {
  label: string;
  percentage: number;
  count: number;
  totalGuru: number;
  info: string;
}

export interface RecentScannedTeacherItem {
  teacher: UserProfile;
  record: AttendanceRecord;
  status: AttendanceStatus;
}

/**
 * Computes school-wide daily attendance summary counts and weighted completeness percentages.
 */
export function computeExecutiveDailySummary(params: {
  teachers: UserProfile[];
  attendanceRecords: AttendanceRecord[];
  allLeaves: LeaveRequest[];
  pendingRequests: LeaveRequest[];
  todayStr: string;
  checkinEnd: string;
}): ExecutiveDailySummary {
  const {
    teachers,
    attendanceRecords,
    allLeaves,
    pendingRequests,
    todayStr,
    checkinEnd,
  } = params;

  const activeEligible = (teachers || []).filter((t) => t.is_active !== false);
  const totalGuruCount = activeEligible.length;

  let hadir = 0;
  let terlambat = 0;
  let izin = 0;
  let completeCheckOut = 0;
  let pendingCheckOut = 0;

  const todayUserMap = new Map<string, AttendanceRecord>();
  for (const rec of attendanceRecords) {
    if (rec.date === todayStr) {
      todayUserMap.set(rec.user_id, rec);
    }
  }

  const leavesMap = new Map<string, LeaveRequest>();
  for (const l of [...allLeaves, ...pendingRequests]) {
    if (l && l.id) leavesMap.set(l.id, l);
  }
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('smart_absensi_leaves');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (item && item.id) {
              const existing = leavesMap.get(item.id);
              if (
                !existing ||
                isLeaveApprovedStatus(item) ||
                (!isLeaveApprovedStatus(existing) && isLeavePendingStatus(item))
              ) {
                leavesMap.set(item.id, item);
              }
            }
          }
        }
      }
    } catch {
      // ignore invalid storage cache
    }
  }

  const leavesToEvaluate = Array.from(leavesMap.values());

  for (const teacher of activeEligible) {
    const existingRec = attendanceRecords.find(
      (r) => r.date === todayStr && isTeacherRecordMatch(teacher, r)
    );

    const approvedLeave = leavesToEvaluate.find((leave) => {
      if (!isLeaveApprovedStatus(leave)) return false;
      if (!isTeacherLeaveMatch(teacher, leave)) return false;
      const startStr = normalizeDateToJakarta(leave.start_date);
      const endStr = normalizeDateToJakarta(leave.end_date);
      return startStr <= todayStr && todayStr <= endStr;
    });

    const canOverrideRecord =
      !existingRec ||
      isAutoAttendanceRecord(existingRec) ||
      (approvedLeave && approvedLeave.leave_type !== 'KOREKSI_ABSEN');

    if (approvedLeave && canOverrideRecord) {
      if (existingRec && existingRec.user_id !== teacher.id) {
        todayUserMap.delete(existingRec.user_id);
      }
      let leaveStatus: AttendanceStatus = 'IZIN';
      if (approvedLeave.leave_type === 'SAKIT') {
        leaveStatus = 'SAKIT';
      } else if (approvedLeave.leave_type === 'DINAS_LUAR') {
        leaveStatus = 'DINAS_LUAR';
      } else if (approvedLeave.leave_type === 'KOREKSI_ABSEN') {
        const reasonText = approvedLeave.reason || '';
        if (
          reasonText.includes('menjadi HADIR') ||
          reasonText.includes('Target Koreksi') ||
          !reasonText.includes('menjadi ')
        ) {
          leaveStatus = 'HADIR';
        } else if (reasonText.includes('menjadi SAKIT')) {
          leaveStatus = 'SAKIT';
        } else if (reasonText.includes('menjadi DINAS_LUAR')) {
          leaveStatus = 'DINAS_LUAR';
        } else if (reasonText.includes('menjadi ALFA')) {
          leaveStatus = 'ALFA';
        }
      }

      todayUserMap.set(teacher.id, {
        id: 'rec_leave_' + approvedLeave.id,
        user_id: teacher.id,
        date: todayStr,
        check_in_time: null,
        check_out_time: null,
        status: leaveStatus,
        check_in_lat: null,
        check_in_lng: null,
        check_in_distance_meters: null,
        verification_method: 'MANUAL_OPERATOR',
        attendance_source: 'MANUAL',
        is_offline: false,
        notes: approvedLeave.reason,
        created_at: approvedLeave.created_at,
      });
    }
  }

  todayUserMap.forEach((rec) => {
    const effectiveStatus = evaluateAttendanceStatus(rec.check_in_time, checkinEnd, rec.status);
    if (effectiveStatus === 'HADIR') hadir++;
    else if (effectiveStatus === 'TERLAMBAT') terlambat++;
    else if (
      effectiveStatus === 'IZIN' ||
      effectiveStatus === 'SAKIT' ||
      effectiveStatus === 'DINAS_LUAR'
    ) {
      izin++;
    }

    if (rec.check_in_time && rec.check_out_time) {
      completeCheckOut++;
    } else if (rec.check_in_time && !rec.check_out_time) {
      pendingCheckOut++;
    }
  });

  const totalPresentCount = hadir + terlambat;
  const offCheck = isDateOffDay(todayStr);
  const belumAbsenCount = offCheck.isOff
    ? 0
    : Math.max(0, totalGuruCount - (hadir + terlambat + izin));

  const weightedScore = completeCheckOut + izin + pendingCheckOut * 0.5;
  const rawPercentage = totalGuruCount > 0 ? Math.round((weightedScore / totalGuruCount) * 100) : 0;

  return {
    totalGuruCount,
    hadirCount: hadir,
    terlambatCount: terlambat,
    izinCount: izin,
    belumAbsenCount,
    totalPresentCount,
    completeCheckOutCount: completeCheckOut,
    pendingCheckOutCount: pendingCheckOut,
    attendancePercentage: Math.min(100, Math.max(0, rawPercentage)),
    hadirPercentage: totalGuruCount > 0 ? Math.min(100, Math.round((hadir / totalGuruCount) * 100)) : 0,
    terlambatPercentage:
      totalGuruCount > 0 ? Math.min(100, Math.round((terlambat / totalGuruCount) * 100)) : 0,
    izinPercentage: totalGuruCount > 0 ? Math.min(100, Math.round((izin / totalGuruCount) * 100)) : 0,
    belumPercentage:
      totalGuruCount > 0 ? Math.min(100, Math.round((belumAbsenCount / totalGuruCount) * 100)) : 0,
  };
}

/**
 * Computes bar chart points across 1-day, 7-day, 1-month, or 1-year intervals.
 */
export function computeAttendanceTrendData(params: {
  attendanceRecords: AttendanceRecord[];
  totalGuruCount: number;
  timeRange: ExecutiveTimeRangeOption;
  todayStr: string;
}): ExecutiveTrendPoint[] {
  const { attendanceRecords, totalGuruCount, timeRange, todayStr } = params;
  const totalGuru = totalGuruCount || 12;
  const now = new Date();

  if (timeRange === '1_DAY') {
    const todayRecs = attendanceRecords.filter((r) => r.date === todayStr);
    const slots = [
      { label: '< 07:00', min: 0, max: 7 * 60 },
      { label: '07:00-07:15', min: 7 * 60, max: 7 * 60 + 15 },
      { label: '07:15-07:30', min: 7 * 60 + 15, max: 7 * 60 + 30 },
      { label: '> 07:30', min: 7 * 60 + 30, max: 24 * 60 },
    ];

    return slots.map((slot) => {
      let count = 0;
      todayRecs.forEach((r) => {
        if (r.check_in_time) {
          const [h, m] = r.check_in_time.split(':').map(Number);
          const mins = (h || 0) * 60 + (m || 0);
          if (mins >= slot.min && mins < slot.max) count++;
        }
      });
      const pct =
        totalGuru > 0 && todayRecs.length > 0
          ? Math.min(100, Math.round((count / totalGuru) * 100))
          : 0;
      return {
        label: slot.label,
        percentage: pct,
        count,
        totalGuru,
        info: `${count} Guru (${pct}%)`,
      };
    });
  }

  if (timeRange === '7_DAYS') {
    const result: ExecutiveTrendPoint[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const dateLabel = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;

      const dayRecs = attendanceRecords.filter((r) => r.date === dateStr);
      const userMap = new Map<string, AttendanceRecord>();
      dayRecs.forEach((r) => userMap.set(r.user_id, r));

      let dayScore = 0;
      let presentCount = 0;
      userMap.forEach((r) => {
        if (r.status === 'HADIR' || r.status === 'TERLAMBAT' || r.check_in_time) {
          presentCount++;
          if (r.check_out_time || r.status === 'IZIN' || r.status === 'SAKIT' || r.status === 'DINAS_LUAR') {
            dayScore += 1.0;
          } else {
            dayScore += 0.5;
          }
        }
      });

      const pct =
        totalGuru > 0 && userMap.size > 0
          ? Math.min(100, Math.round((dayScore / totalGuru) * 100))
          : 0;

      result.push({
        label: dateLabel,
        percentage: pct,
        count: presentCount,
        totalGuru,
        info:
          userMap.size > 0
            ? `${presentCount}/${totalGuru} Guru (Nilai Presensi: ${pct}%)`
            : 'Belum Ada Data Presensi (0%)',
      });
    }
    return result;
  }

  if (timeRange === '1_MONTH') {
    const result: ExecutiveTrendPoint[] = [];
    for (let i = 5; i >= 0; i--) {
      const dStart = new Date(now);
      dStart.setDate(now.getDate() - (i * 5 + 4));
      const dEnd = new Date(now);
      dEnd.setDate(now.getDate() - i * 5);

      const label = `${dStart.getDate()}/${dStart.getMonth() + 1}-${dEnd.getDate()}/${dEnd.getMonth() + 1}`;
      let totalScore = 0;
      let totalPresent = 0;
      let dayCount = 0;
      let hasData = false;

      for (let dayOffset = 0; dayOffset < 5; dayOffset++) {
        const curD = new Date(dStart);
        curD.setDate(dStart.getDate() + dayOffset);
        const curISO = curD.toISOString().split('T')[0];

        const dayRecs = attendanceRecords.filter((r) => r.date === curISO);
        if (dayRecs.length > 0) hasData = true;
        const userMap = new Map<string, AttendanceRecord>();
        dayRecs.forEach((r) => userMap.set(r.user_id, r));

        let dayPresent = 0;
        let dayScore = 0;
        userMap.forEach((r) => {
          if (r.status === 'HADIR' || r.status === 'TERLAMBAT' || r.check_in_time) {
            dayPresent++;
            if (r.check_out_time || r.status === 'IZIN' || r.status === 'SAKIT' || r.status === 'DINAS_LUAR') {
              dayScore += 1.0;
            } else {
              dayScore += 0.5;
            }
          }
        });

        totalPresent += dayPresent;
        totalScore += dayScore;
        dayCount++;
      }

      const avgScore = dayCount > 0 ? totalScore / dayCount : 0;
      const avgPresent = dayCount > 0 ? Math.round(totalPresent / dayCount) : 0;
      const pct =
        hasData && totalGuru > 0 ? Math.min(100, Math.round((avgScore / totalGuru) * 100)) : 0;

      result.push({
        label,
        percentage: pct,
        count: avgPresent,
        totalGuru,
        info: hasData ? `Rata-rata Presensi Lengkap: ${pct}%` : 'Belum Ada Data Presensi (0%)',
      });
    }
    return result;
  }

  const result: ExecutiveTrendPoint[] = [];
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const mIdx = d.getMonth();
    const yStr = String(d.getFullYear()).slice(-2);
    const label = `${monthNames[mIdx]} '${yStr}`;

    const monthStr = String(mIdx + 1).padStart(2, '0');
    const yearStr = String(d.getFullYear());
    const monthRecs = attendanceRecords.filter((r) => {
      const parts = r.date.split('-');
      return parts[0] === yearStr && parts[1] === monthStr;
    });

    let avgPct = 0;
    let estimatedGuru = 0;
    let hasData = false;

    if (monthRecs.length > 0) {
      hasData = true;
      const userMap = new Map<string, { totalDays: number; completeDays: number }>();
      monthRecs.forEach((r) => {
        if (r.status === 'HADIR' || r.status === 'TERLAMBAT' || r.check_in_time) {
          const cur = userMap.get(r.user_id) || { totalDays: 0, completeDays: 0 };
          cur.totalDays += 1;
          if (r.check_out_time || r.status === 'IZIN' || r.status === 'SAKIT' || r.status === 'DINAS_LUAR') {
            cur.completeDays += 1;
          } else {
            cur.completeDays += 0.5;
          }
          userMap.set(r.user_id, cur);
        }
      });
      const totalWeightedDays = Array.from(userMap.values()).reduce((a, b) => a + b.completeDays, 0);
      const avgDays = totalWeightedDays / (userMap.size || 1);
      avgPct = Math.min(100, Math.round((avgDays / 22) * 100));
      estimatedGuru = Math.round((avgPct / 100) * totalGuru);
    }

    result.push({
      label,
      percentage: avgPct,
      count: estimatedGuru,
      totalGuru,
      info: hasData ? `Rata-rata Presensi Lengkap: ${avgPct}%` : 'Belum Ada Data Presensi (0%)',
    });
  }
  return result;
}

/**
 * Returns the latest teachers who checked in on `todayStr` sorted descending by check-in time.
 */
export function computeRecentScannedTeachers(params: {
  teachers: UserProfile[];
  attendanceRecords: AttendanceRecord[];
  todayStr: string;
  checkinEnd: string;
  limit?: number;
}): RecentScannedTeacherItem[] {
  const { teachers, attendanceRecords, todayStr, checkinEnd, limit = 5 } = params;
  const todayRecs = attendanceRecords.filter(
    (r) => r.date === todayStr && (r.check_in_time || r.status)
  );
  const sorted = [...todayRecs].sort((a, b) => {
    const timeA = a.check_in_time || '00:00';
    const timeB = b.check_in_time || '00:00';
    return timeB.localeCompare(timeA);
  });

  const teacherMap = new Map<string, UserProfile>();
  teachers.forEach((t) => teacherMap.set(t.id, t));

  const scanned: RecentScannedTeacherItem[] = [];
  for (const rec of sorted) {
    const teacherObj: UserProfile = teacherMap.get(rec.user_id) || {
      id: rec.user_id,
      full_name: 'Guru Pengajar',
      position: 'Tenaga Pendidik',
      role: 'GURU',
      phone_number: '',
      nip: null,
      avatar_url: null,
      is_active: true,
      created_at: new Date().toISOString(),
    };

    const effectiveStatus = evaluateAttendanceStatus(rec.check_in_time, checkinEnd, rec.status);
    scanned.push({
      teacher: teacherObj,
      record: rec,
      status: effectiveStatus,
    });

    if (scanned.length >= limit) break;
  }
  return scanned;
}
