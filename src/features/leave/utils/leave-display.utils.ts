import type { AppNotification, LeaveRequest, UserProfile } from '../../../types/database.types';

export interface LeaveTeacherInfo {
  name: string;
  nppLabel: string;
  position: string;
  avatarUrl?: string;
}

export const QUICK_APPROVE_NOTES: readonly string[] = [
  'Disetujui, semoga lekas sembuh.',
  'Disetujui sesuai keperluan.',
  'Disetujui, tugas kelas harap dikoordinasikan.',
];

export const QUICK_REJECT_REASONS: readonly string[] = [
  'Mohon jelaskan keperluan izin secara rinci (keperluan apa & lokasi/waktunya), lalu ajukan ulang.',
  'Mohon lampirkan surat dokter atau foto bukti.',
  'Jadwal mengajar kelas perlu diatur terlebih dahulu.',
  'Mohon konfirmasi langsung kepada Kepala Sekolah.',
  'Pengajuan di tanggal tersebut melebihi batas izin.',
];

const LEAVE_TYPE_LABELS: Record<string, string> = {
  SAKIT: 'Sakit',
  IZIN: 'Izin Keperluan',
  CUTI: 'Cuti',
  DINAS_LUAR: 'Dinas Luar',
  KOREKSI_ABSEN: 'Perbaikan Jam Absen',
};

const LEAVE_TYPE_BADGE_CLASSES: Record<string, string> = {
  SAKIT: 'bg-rose-50 text-rose-800 border-rose-200',
  IZIN: 'bg-sky-50 text-sky-800 border-sky-200',
  CUTI: 'bg-amber-50 text-amber-800 border-amber-200',
  DINAS_LUAR: 'bg-teal-50 text-teal-800 border-teal-200',
  KOREKSI_ABSEN: 'bg-slate-100 text-slate-800 border-slate-300',
};

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];

const MOCK_TEACHER_DICTIONARY: Record<string, { name: string; position: string }> = {
  usr_guru_010: { name: 'Mawar Andinia, S.Pd., G.r', position: 'Guru Pengajar' },
  usr_guru_001: { name: 'Mawar Andinia, S.Pd., G.r', position: 'Guru Bahasa Indonesia' },
  usr_1001: { name: 'Ahmad Hidayat, S.Pd.', position: 'Guru Matematika' },
  usr_1002: { name: 'Budi Santoso, M.Pd.', position: 'Guru Fisika' },
  usr_1003: { name: 'Siti Rahma, S.Pd.', position: 'Guru Biologi' },
  usr_guru_1001: { name: 'Ahmad Hidayat, S.Pd.', position: 'Guru Matematika' },
};

export function formatLeaveTypeLabel(leaveType?: string): string {
  const key = String(leaveType || '').trim().toUpperCase();
  if (!key) return 'Izin';
  return LEAVE_TYPE_LABELS[key] || key.replace(/_/g, ' ');
}

export function getLeaveTypeBadgeClass(leaveType?: string): string {
  const key = String(leaveType || '').trim().toUpperCase();
  return LEAVE_TYPE_BADGE_CLASSES[key] || 'bg-slate-100 text-slate-800 border-slate-200';
}

export function formatShortIndonesianDate(rawDate?: string): string {
  if (!rawDate) return '-';
  const clean = String(rawDate).slice(0, 10);
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    const dt = new Date(rawDate);
    if (Number.isNaN(dt.getTime())) return String(rawDate);
    return `${dt.getDate()} ${MONTHS_ID[dt.getMonth()]} ${dt.getFullYear()}`;
  }
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  return `${day} ${MONTHS_ID[monthIdx] || match[2]} ${year}`;
}

export function formatLeaveDateRange(startDate?: string, endDate?: string): string {
  if (!startDate) return '-';
  const startClean = String(startDate).slice(0, 10);
  const endClean = String(endDate || startDate).slice(0, 10);
  if (!endDate || startClean === endClean) {
    return formatShortIndonesianDate(startClean);
  }
  return `${formatShortIndonesianDate(startClean)} – ${formatShortIndonesianDate(endClean)}`;
}

export function resolveLeaveTeacherDisplay(
  req: LeaveRequest,
  teachers: UserProfile[] = []
): LeaveTeacherInfo {
  const findTeacherInList = (list: UserProfile[]): UserProfile | undefined =>
    list.find(
      (t) =>
        t.id === req.user_id ||
        t.nip === req.user_id ||
        t.npp === req.user_id ||
        t.full_name === req.user_id ||
        (req.user_name && t.full_name === req.user_name)
    );

  const matched = findTeacherInList(teachers);
  if (matched) {
    const rawNpp = matched.npp || matched.nip || '';
    const nppLabel = rawNpp && !rawNpp.startsWith('NIP_') ? `NPP: ${rawNpp}` : '';
    return {
      name: matched.full_name,
      nppLabel,
      position: matched.position || 'Guru / Staf',
      avatarUrl: matched.avatar_url || undefined,
    };
  }

  if (req.user_name) return { name: req.user_name, nppLabel: '', position: 'Guru / Staf' };
  if (req.teacher_name) return { name: req.teacher_name, nppLabel: '', position: 'Guru / Staf' };

  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem('smart_absensi_teachers');
      if (saved) {
        const list = JSON.parse(saved) as UserProfile[];
        if (Array.isArray(list)) {
          const cachedHit = findTeacherInList(list);
          if (cachedHit) {
            const rawNpp = cachedHit.npp || cachedHit.nip || '';
            return {
              name: cachedHit.full_name,
              nppLabel: rawNpp && !rawNpp.startsWith('NIP_') ? `NPP: ${rawNpp}` : '',
              position: cachedHit.position || 'Guru / Staf',
              avatarUrl: cachedHit.avatar_url || undefined,
            };
          }
        }
      }
    } catch {
      // Ignore storage read failure
    }
  }

  if (MOCK_TEACHER_DICTIONARY[req.user_id]) {
    return {
      name: MOCK_TEACHER_DICTIONARY[req.user_id].name,
      nppLabel: '',
      position: MOCK_TEACHER_DICTIONARY[req.user_id].position,
    };
  }

  if (req.user_id.startsWith('usr_') || req.user_id.includes('_')) {
    const formatted = req.user_id
      .replace(/^usr_(guru_|admin_|kepsek_)?/, '')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (l) => l.toUpperCase());
    if (/^\d+$/.test(formatted) || formatted.length <= 4) {
      return { name: 'Guru Sekolah', nppLabel: '', position: 'Guru / Staf' };
    }
    return { name: formatted, nppLabel: '', position: 'Guru / Staf' };
  }

  return { name: req.user_id, nppLabel: '', position: 'Guru / Staf' };
}

export function isLeaveRelatedNotification(
  notif: Pick<AppNotification, 'title' | 'message' | 'type' | 'action_type'>
): boolean {
  const actionType = String(notif.action_type || '').toUpperCase();
  if (actionType.includes('LEAVE') || actionType.includes('IZIN')) return true;
  const combined = `${notif.title || ''} ${notif.message || ''}`.toLowerCase();
  return /pengajuan izin|mengajukan (sakit|izin|cuti|dinas|koreksi)|perlu persetujuan kepala sekolah/.test(
    combined
  );
}