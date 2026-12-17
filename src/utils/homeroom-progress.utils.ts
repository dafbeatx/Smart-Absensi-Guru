import { DEFAULT_GAME_PID_URL } from '../config/game-pid.config';
import { normalizeClassCode } from './class.utils';
import type { CounselingRecord } from '../types/counseling.types';
import type {
  ExamSessionRecord,
  GradedStudentScoreRecord,
  StudentItem,
} from '../types/database.types';
import type {
  HomeroomBehaviorLogSummary,
  HomeroomClassProgressSummary,
  HomeroomStudentDevelopmentItem,
  HomeroomStudentSubjectScore,
  StudentDevelopmentStatus,
} from '../types/homeroom.types';

export interface RawNawasenaBehaviorRow {
  id?: string;
  student_name?: string | null;
  class_name?: string | null;
  academic_year?: string | null;
  total_points?: number | null;
  points_used_today?: number | null;
  avatar_url?: string | null;
  behavior_logs?: Array<{
    date?: string;
    created_at?: string;
    reason?: string;
    category?: string;
    type?: string;
    points?: number;
    delta?: number;
  }> | null;
  updated_at?: string | null;
  _source?: 'NAWASENA' | 'ABSENSI';
}

export function normalizeStudentNameKey(rawName?: string | null): string {
  return String(rawName || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function isMatchingStudentIdentity(
  candidateName?: string | null,
  candidateUserId?: string | null,
  student?: { id?: string; fullName?: string | null }
): boolean {
  if (!student) return false;
  if (candidateUserId && student.id && candidateUserId === student.id) return true;
  const normCand = normalizeStudentNameKey(candidateName);
  const normStu = normalizeStudentNameKey(student.fullName);
  if (!normCand || !normStu) return false;
  if (normCand === normStu) return true;

  // Tolerate minor single-letter spelling differences (e.g., CARISA/CALISA, AMRI/AMRIL, AFTHAR/AFHTAR)
  if (Math.abs(normCand.length - normStu.length) <= 2 && Math.min(normCand.length, normStu.length) >= 8) {
    let diffs = 0;
    const minLen = Math.min(normCand.length, normStu.length);
    for (let i = 0; i < minLen; i++) {
      if (normCand[i] !== normStu[i]) diffs++;
      if (diffs > 2) break;
    }
    if (diffs <= 2 && Math.abs(normCand.length - normStu.length) <= 1) {
      return true;
    }
  }
  return false;
}

export function extractHomeroomClassFromPosition(position?: string | null): string | null {
  const raw = String(position || '').trim();
  if (!raw) return null;
  if (!/(wali\s*kelas|walas|homeroom)/i.test(raw)) return null;

  const upper = raw.toUpperCase();
  if (/\bSMA\b|\bX\b|\bXI\b|\bXII\b|\b10\b|\b11\b|\b12\b/.test(upper)) {
    return 'SMA';
  }
  const match = upper.match(/(?:WALI\s*KELAS|WALAS|HOMEROOM)\s*(?:KELAS\s*)?([789]\s*[AB]?|VII\s*[AB]?|VIII\s*[AB]?|IX\s*[AB]?)/i);
  if (match && match[1]) {
    const cleaned = normalizeClassCode(match[1].replace(/\s+/g, ''));
    if (cleaned === '7A' || cleaned === '7B') return '7';
    return cleaned;
  }
  return null;
}

export function isClassCodeCompatible(a?: string | null, b?: string | null): boolean {
  const na = normalizeClassCode(String(a || ''));
  const nb = normalizeClassCode(String(b || ''));
  if (!na || !nb) return false;
  if (na === nb) return true;
  if ((na === '7' && (nb === '7A' || nb === '7B')) || (nb === '7' && (na === '7A' || na === '7B'))) {
    return true;
  }
  return false;
}

export function mergeBehaviorRows(
  toren2Rows: RawNawasenaBehaviorRow[] = [],
  toren1Rows: RawNawasenaBehaviorRow[] = []
): Map<string, { points: number; pointsUsedToday: number; avatarUrl: string | null; syncedWithNawasena: boolean; logs: HomeroomBehaviorLogSummary[] }> {
  const result = new Map<
    string,
    {
      points: number;
      pointsUsedToday: number;
      avatarUrl: string | null;
      syncedWithNawasena: boolean;
      logs: HomeroomBehaviorLogSummary[];
    }
  >();

  const applyRow = (row: RawNawasenaBehaviorRow, isNawasenaToren1: boolean) => {
    const key = normalizeStudentNameKey(row.student_name);
    if (!key) return;
    const prev = result.get(key);
    const pts = Number(row.total_points) || 0;
    const used = Number(row.points_used_today) || 0;
    const logs: HomeroomBehaviorLogSummary[] = Array.isArray(row.behavior_logs)
      ? row.behavior_logs
          .slice(-6)
          .reverse()
          .map((l) => ({
            date: l.date || l.created_at,
            label: l.reason || l.category || l.type || 'Catatan Karakter',
            points: Number(l.points ?? l.delta ?? 0) || 0,
            source: isNawasenaToren1 ? 'NAWASENA' : 'ABSENSI',
          }))
      : [];

    if (!prev) {
      result.set(key, {
        points: pts,
        pointsUsedToday: used,
        avatarUrl: row.avatar_url || null,
        syncedWithNawasena: isNawasenaToren1,
        logs,
      });
      return;
    }

    // Prefer Nawasena (Toren 1) live total if non-zero or newer, otherwise keep highest signal
    result.set(key, {
      points: isNawasenaToren1 ? pts : prev.syncedWithNawasena ? prev.points : Math.max(prev.points, pts),
      pointsUsedToday: Math.max(prev.pointsUsedToday, used),
      avatarUrl: row.avatar_url || prev.avatarUrl,
      syncedWithNawasena: prev.syncedWithNawasena || isNawasenaToren1,
      logs: logs.length > 0 ? logs : prev.logs,
    });
  };

  for (const r of toren2Rows) applyRow(r, false);
  for (const r of toren1Rows) applyRow(r, true);

  return result;
}

export function classifyStudentDevelopment(params: {
  averageScore: number | null;
  remedialSubjectsCount: number;
  nawasenaPoints: number;
  counselingCount: number;
}): { status: StudentDevelopmentStatus; reasons: string[] } {
  const reasons: string[] = [];

  if (params.remedialSubjectsCount > 0) {
    reasons.push(`${params.remedialSubjectsCount} mapel di bawah KKM`);
  }
  if (params.averageScore !== null && params.averageScore < 75) {
    reasons.push(`Rata-rata nilai ${params.averageScore}`);
  }
  if (params.nawasenaPoints < 0) {
    reasons.push(`Poin perilaku ${params.nawasenaPoints}`);
  }
  if (params.counselingCount > 0) {
    reasons.push(`${params.counselingCount} catatan konseling BK`);
  }

  if (
    params.remedialSubjectsCount > 0 ||
    (params.averageScore !== null && params.averageScore < 75) ||
    params.nawasenaPoints < 0
  ) {
    return { status: 'PERLU_PENDAMPINGAN', reasons };
  }

  if (
    (params.averageScore !== null && params.averageScore >= 85 && params.nawasenaPoints >= 0) ||
    params.nawasenaPoints >= 30
  ) {
    return {
      status: 'BERPRESTASI',
      reasons: reasons.length > 0 ? reasons : ['Capaian nilai & karakter unggul'],
    };
  }

  return {
    status: 'BAIK',
    reasons: reasons.length > 0 ? reasons : ['Perkembangan stabil sesuai target'],
  };
}

export function buildHomeroomClassProgress(params: {
  assignedClass: string;
  availableClasses: string[];
  academicYear: string;
  teacherName: string;
  students: StudentItem[];
  sessions: ExamSessionRecord[];
  gradedStudentsBySession: Record<string, GradedStudentScoreRecord[]>;
  toren2Behaviors: RawNawasenaBehaviorRow[];
  toren1Behaviors: RawNawasenaBehaviorRow[];
  counselingRecords: CounselingRecord[];
  nawasenaConnected: boolean;
}): HomeroomClassProgressSummary {
  const {
    assignedClass,
    availableClasses,
    academicYear,
    teacherName,
    students,
    sessions,
    gradedStudentsBySession,
    toren2Behaviors,
    toren1Behaviors,
    counselingRecords,
    nawasenaConnected,
  } = params;

  const mergedBehaviors = mergeBehaviorRows(toren2Behaviors, toren1Behaviors);

  const devItems: HomeroomStudentDevelopmentItem[] = students.map((stu) => {
    const subjectScores: HomeroomStudentSubjectScore[] = [];

    for (const sess of sessions) {
      const records = gradedStudentsBySession[sess.id] || [];
      const hit = records.find((r) =>
        isMatchingStudentIdentity(r.name, r.student_user_id, {
          id: stu.id,
          fullName: stu.fullName,
        })
      );
      if (hit && Number(hit.final_score) > 0) {
        const kkm = Number(sess.kkm) || 75;
        subjectScores.push({
          sessionId: sess.id,
          sessionName: sess.session_name,
          subject: sess.subject,
          examType: sess.exam_type || 'ASAS',
          academicYear: sess.academic_year || academicYear,
          kkm,
          finalScore: Math.round(Number(hit.final_score)),
          mcqScore: Math.round(Number(hit.mcq_score) || 0),
          essayScore: Math.round(Number(hit.essay_score) || 0),
          remedialStatus: hit.remedial_status || (Number(hit.final_score) >= kkm ? 'PASSED' : 'NONE'),
          updatedAt: hit.updated_at,
        });
      }
    }

    subjectScores.sort((a, b) => b.finalScore - a.finalScore);

    const gradedSubjectsCount = subjectScores.length;
    const averageScore =
      gradedSubjectsCount > 0
        ? Math.round(
            subjectScores.reduce((acc, s) => acc + s.finalScore, 0) / gradedSubjectsCount
          )
        : null;
    const passedSubjectsCount = subjectScores.filter((s) => s.finalScore >= s.kkm).length;
    const remedialSubjectsCount = subjectScores.filter((s) => s.finalScore < s.kkm).length;

    const behaviorHit = mergedBehaviors.get(normalizeStudentNameKey(stu.fullName));
    const nawasenaPoints = behaviorHit?.points ?? 0;
    const pointsUsedToday = behaviorHit?.pointsUsedToday ?? 0;
    const syncedWithNawasena = Boolean(behaviorHit?.syncedWithNawasena);

    const stuCounseling = counselingRecords.filter((c) =>
      isMatchingStudentIdentity(c.student_name, c.student_id, {
        id: stu.id,
        fullName: stu.fullName,
      })
    );
    const publicToNawasenaCount = stuCounseling.filter(
      (c) => c.visibility === 'PUBLIC_STUDENT' || c.synced_to_nawasena
    ).length;

    const devClass = classifyStudentDevelopment({
      averageScore,
      remedialSubjectsCount,
      nawasenaPoints,
      counselingCount: stuCounseling.length,
    });

    const extra = stu as StudentItem & { nis?: string | null; avatarUrl?: string | null; photoUrl?: string | null };
    return {
      studentId: stu.id,
      nis: extra.nis ?? stu.nisn ?? null,
      nisn: stu.nisn,
      fullName: stu.fullName,
      className: stu.className,
      gender: stu.gender,
      avatarUrl: extra.avatarUrl || extra.photoUrl || behaviorHit?.avatarUrl || null,
      averageScore,
      gradedSubjectsCount,
      passedSubjectsCount,
      remedialSubjectsCount,
      subjectScores,
      nawasenaPoints,
      pointsUsedToday,
      syncedWithNawasena,
      recentBehaviorLogs: behaviorHit?.logs || [],
      counselingCount: stuCounseling.length,
      publicToNawasenaCount,
      latestCounselingTopic: stuCounseling[0]?.topic,
      latestCounselingDate: stuCounseling[0]?.counseling_date,
      developmentStatus: devClass.status,
      attentionReasons: devClass.reasons,
    };
  });

  const withGrades = devItems.filter((d) => d.averageScore !== null);
  const averageClassScore =
    withGrades.length > 0
      ? Math.round(withGrades.reduce((sum, d) => sum + (d.averageScore || 0), 0) / withGrades.length)
      : null;

  return {
    assignedClass,
    availableClasses,
    academicYear,
    teacherName,
    nawasenaConnected,
    nawasenaUrl: DEFAULT_GAME_PID_URL,
    totalStudents: devItems.length,
    studentsWithGrades: withGrades.length,
    averageClassScore,
    studentsNeedingSupportCount: devItems.filter((d) => d.developmentStatus === 'PERLU_PENDAMPINGAN').length,
    highAchieversCount: devItems.filter((d) => d.developmentStatus === 'BERPRESTASI').length,
    nawasenaSyncedCount: devItems.filter((d) => d.syncedWithNawasena).length,
    totalSubjectsCount: sessions.length,
    students: devItems,
  };
}