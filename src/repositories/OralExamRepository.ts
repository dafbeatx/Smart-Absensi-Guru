/**
 * SMART ABSENSI GURU - ORAL EXAM (UJIAN LISAN) REPOSITORY
 * Menyimpan dan mengelola seluruh data sesi & nilai penilaian ujian lisan
 * langsung di Supabase Cloud melalui ProviderFactory (zero localStorage agar tidak pernah hilang).
 */

import {
  getOralExamSessionTrack,
  normalizeBtqScope,
  resolveCriteriaLabels,
  type OralExamAssignment,
  type OralExamBtqScope,
  type OralExamCriteriaLabels,
  type OralExamSession,
  type OralExamTemplateType,
  type OralExamStudentRecord,
  type OralExamSubjectScope,
  type OralExamTrack,
} from '../types/oral-exam.types';
import { resolveDefaultOralExamDate } from '../utils/oral-exam-scoring.utils';
import { recoverBtqFromOrphanedHafalanStudent } from '../data/oral-exam-groups';
import { ProviderFactory } from '../providers/provider-factory';

export const ORAL_EXAM_CHANGED_EVENT = 'smart_absensi_oral_exam_changed';

export class OralExamRepository {
  /**
   * Mengambil semua sesi ujian lisan dari Supabase Cloud (atau MockProvider saat testing),
   * dengan opsi filter tahun ajaran.
   */
  public static async getAllSessions(academicYear?: string, token?: string): Promise<OralExamSession[]> {
    const provider = ProviderFactory.getProvider();
    if (provider.getOralExamSessions) {
      const sessions = await provider.getOralExamSessions(academicYear, token);
      return Array.isArray(sessions) ? sessions : [];
    }
    return [];
  }

  /**
   * Mengambil satu sesi berdasarkan ID secara akurat dari database cloud.
   */
  public static async getSessionById(
    id: string,
    academicYear?: string,
    token?: string
  ): Promise<OralExamSession | null> {
    const all = await this.getAllSessions(academicYear, token);
    return all.find((s) => s.id === id) || null;
  }

  /**
   * Menyimpan atau memperbarui sesi & seluruh nilai ujian lisan ke Supabase Cloud.
   */
  public static async saveSession(session: OralExamSession, token?: string): Promise<OralExamSession> {
    const now = new Date().toISOString();
    const sessionToSave: OralExamSession = {
      ...session,
      updatedAt: now,
      createdAt: session.createdAt || now,
    };

    const provider = ProviderFactory.getProvider();
    if (!provider.saveOralExamSession) {
      throw new Error('Penyedia penyimpanan Supabase Ujian Lisan belum tersedia.');
    }

    const saved = await provider.saveOralExamSession(sessionToSave, token);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(ORAL_EXAM_CHANGED_EVENT, { detail: { sessionId: saved.id } })
      );
    }

    return saved;
  }

  /**
   * Menghapus sesi ujian lisan dari Supabase Cloud.
   */
  public static async deleteSession(id: string, token?: string): Promise<boolean> {
    const provider = ProviderFactory.getProvider();
    if (!provider.deleteOralExamSession) {
      return false;
    }

    const ok = await provider.deleteOralExamSession(id, token);
    if (ok && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(ORAL_EXAM_CHANGED_EVENT, { detail: { sessionId: id } })
      );
    }
    return ok;
  }

  /**
   * Helper pembuat sesi baru beserta peserta terdaftar lalu menyimpannya ke Supabase Cloud.
   */
  public static async createNewSession(
    params: {
      templateType: OralExamTemplateType;
      subjectScope?: OralExamSubjectScope;
      criteriaLabels?: OralExamCriteriaLabels;
      groupId?: string | null;
      title: string;
      academicYear: string;
      semester: 'GANJIL' | 'GENAP';
      examinerUserId?: string | null;
      examinerName: string;
      examinerNpp?: string | null;
      roomNumber?: string;
      className: string;
      date: string;
      students: Array<{
        studentId: string;
        studentName: string;
        nisn?: string;
        className?: string;
        btqScope?: OralExamBtqScope;
      }>;
    },
    token?: string
  ): Promise<OralExamSession> {
    const now = new Date().toISOString();
    const id = `oral_session_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const resolvedCriteria = resolveCriteriaLabels(params.criteriaLabels, params.templateType);

    const initialStudents: OralExamStudentRecord[] = params.students.map((st) => {
      if (params.templateType === 'BAHASA_INGGRIS_ARAB') {
        return {
          studentId: st.studentId,
          studentName: st.studentName,
          nisn: st.nisn,
          className: st.className || params.className,
          englishCriteria: [null, null, null],
          englishScore: null,
          englishPredicate: null,
          englishAssessed: false,
          arabicCriteria: [null, null, null],
          arabicScore: null,
          arabicPredicate: null,
          arabicAssessed: false,
        };
      }

      const studentBtqScope = normalizeBtqScope(st.btqScope);
      return {
        studentId: st.studentId,
        studentName: st.studentName,
        nisn: st.nisn,
        className: st.className || params.className,
        ...(studentBtqScope ? { btqScope: studentBtqScope } : {}),
        btqCriteria: [null, null, null],
        btqScore: null,
        btqPredicate: null,
        hafalanCriteria: [null, null, null],
        hafalanScore: null,
        hafalanPredicate: null,
      };
    });

    const newSession: OralExamSession = {
      id,
      templateType: params.templateType,
      ...(params.subjectScope ? { subjectScope: params.subjectScope } : {}),
      criteriaLabels: resolvedCriteria,
      ...(params.groupId !== undefined ? { groupId: params.groupId } : {}),
      title: params.title,
      academicYear: params.academicYear,
      semester: params.semester,
      ...(params.examinerUserId !== undefined ? { examinerUserId: params.examinerUserId } : {}),
      examinerName: params.examinerName,
      examinerNpp: params.examinerNpp ?? null,
      roomNumber: params.roomNumber || 'Ruang 01',
      className: params.className,
      date: params.date,
      totalQuestions: 3,
      students: initialStudents,
      createdAt: now,
      updatedAt: now,
    };

    return this.saveSession(newSession, token);
  }

  /**
   * Mencari sesi ujian lisan yang sesuai penugasan Admin di Supabase untuk penguji & track (BAHASA / BTQ),
   * atau langsung membuatnya secara otomatis tanpa langkah manual dari guru.
   * Jika Admin memperbarui penugasan siswa/ruang/scope/kriteria, nilai siswa yang sudah tersimpan di cloud tetap dipertahankan.
   */
  public static async openOrSyncAssignedSession(
    params: {
      assignment: OralExamAssignment;
      track: OralExamTrack;
      academicYear: string;
      semester: 'GANJIL' | 'GENAP';
      examinerNpp?: string | null;
      date?: string;
      subjectScopeOverride?: OralExamSubjectScope;
      criteriaLabelsOverride?: OralExamCriteriaLabels;
      existingSessionsCache?: OralExamSession[];
    },
    token?: string
  ): Promise<OralExamSession> {
    const {
      assignment,
      track,
      academicYear,
      semester,
      examinerNpp,
      date = resolveDefaultOralExamDate(),
      subjectScopeOverride,
      criteriaLabelsOverride,
      existingSessionsCache,
    } = params;
    const templateType: OralExamTemplateType =
      track === 'BAHASA' ? 'BAHASA_INGGRIS_ARAB' : 'BTQ_HAFALAN';
    const subjectScope: OralExamSubjectScope =
      subjectScopeOverride ?? (track === 'BAHASA' ? assignment.bahasaScope : assignment.btqScope);
    const assignedCriteria = resolveCriteriaLabels(
      criteriaLabelsOverride ?? (track === 'BAHASA' ? assignment.bahasaCriteria : assignment.btqCriteria),
      track
    );

    const allSessions = existingSessionsCache ?? (await this.getAllSessions(academicYear, token));
    const sameTrackSessions = allSessions.filter((s) => getOralExamSessionTrack(s) === track);
    const existing =
      sameTrackSessions.find((s) => s.groupId === assignment.id) ||
      sameTrackSessions.find(
        (s) =>
          !s.groupId &&
          Boolean(assignment.examinerUserId) &&
          s.examinerUserId === assignment.examinerUserId &&
          (!s.roomNumber || !assignment.roomNumber || s.roomNumber === assignment.roomNumber)
      );

    const scopeLabel =
      track === 'BAHASA'
        ? (subjectScope === 'ENGLISH_ONLY'
            ? 'Bahasa Inggris'
            : subjectScope === 'ARABIC_ONLY'
              ? 'Bahasa Arab'
              : 'Bahasa Inggris & Arab')
        : (subjectScope === 'BTQ_ONLY'
            ? 'BTQ'
            : subjectScope === 'HAFALAN_ONLY'
              ? 'Hafalan'
              : 'BTQ & Hafalan');
    const classLabel = assignment.className === 'SMA' ? 'SMA' : `Kelas ${assignment.className}`;
    const defaultTitle = `Ujian Lisan ${scopeLabel} - ${classLabel}`;

    if (!existing) {
      return this.createNewSession(
        {
          templateType,
          subjectScope,
          criteriaLabels: assignedCriteria,
          groupId: assignment.id,
          title: defaultTitle,
          academicYear,
          semester,
          examinerUserId: assignment.examinerUserId ?? null,
          examinerName: assignment.examinerName,
          examinerNpp: examinerNpp ?? assignment.examinerNpp ?? null,
          roomNumber: assignment.roomNumber,
          className: assignment.className,
          date,
          students: assignment.students,
        },
        token
      );
    }

    const existingById = new Map(existing.students.map((st) => [st.studentId, st]));
    const existingByName = new Map(
      existing.students.map((st) => [st.studentName.trim().toLowerCase(), st])
    );

    let btqRecoveryChanged = false;
    const syncedStudents: OralExamStudentRecord[] = assignment.students.map((as) => {
      const matched =
        existingById.get(as.studentId) ||
        existingByName.get(as.studentName.trim().toLowerCase());

      if (matched) {
        const assignedStudentBtqScope = normalizeBtqScope(as.btqScope);
        const syncedBtqScope =
          templateType === 'BTQ_HAFALAN'
            ? (assignedStudentBtqScope ??
              (subjectScope === 'BOTH' ? normalizeBtqScope(matched.btqScope) : undefined))
            : undefined;
        let nextMatched: OralExamStudentRecord = { ...matched };
        if (templateType !== 'BTQ_HAFALAN' || !syncedBtqScope) {
          delete nextMatched.btqScope;
        }
        if (templateType === 'BTQ_HAFALAN' && subjectScope === 'BTQ_ONLY') {
          const recovered = recoverBtqFromOrphanedHafalanStudent(nextMatched);
          nextMatched = recovered.student;
          if (recovered.changed) btqRecoveryChanged = true;
        }
        return {
          ...nextMatched,
          studentId: as.studentId,
          studentName: as.studentName,
          nisn: as.nisn ?? matched.nisn,
          className: as.className || assignment.className,
          ...(syncedBtqScope ? { btqScope: syncedBtqScope } : {}),
        };
      }

      if (templateType === 'BAHASA_INGGRIS_ARAB') {
        return {
          studentId: as.studentId,
          studentName: as.studentName,
          nisn: as.nisn,
          className: as.className || assignment.className,
          englishCriteria: [null, null, null],
          englishScore: null,
          englishPredicate: null,
          englishAssessed: false,
          arabicCriteria: [null, null, null],
          arabicScore: null,
          arabicPredicate: null,
          arabicAssessed: false,
        };
      }

      const assignedBtqScope = normalizeBtqScope(as.btqScope);
      return {
        studentId: as.studentId,
        studentName: as.studentName,
        nisn: as.nisn,
        className: as.className || assignment.className,
        ...(assignedBtqScope ? { btqScope: assignedBtqScope } : {}),
        btqCriteria: [null, null, null],
        btqScore: null,
        btqPredicate: null,
        hafalanCriteria: [null, null, null],
        hafalanScore: null,
        hafalanPredicate: null,
      };
    });

    const nextExaminerUserId = assignment.examinerUserId ?? existing.examinerUserId ?? null;
    const nextExaminerNpp = examinerNpp ?? assignment.examinerNpp ?? existing.examinerNpp ?? null;

    const sameCriteria =
      Array.isArray(existing.criteriaLabels) &&
      existing.criteriaLabels.length === 3 &&
      existing.criteriaLabels[0] === assignedCriteria[0] &&
      existing.criteriaLabels[1] === assignedCriteria[1] &&
      existing.criteriaLabels[2] === assignedCriteria[2];

    const sameStudentsRoster =
      !btqRecoveryChanged &&
      existing.students.length === syncedStudents.length &&
      existing.students.every((st, idx) => {
        const nextSt = syncedStudents[idx];
        return (
          st.studentId === nextSt.studentId &&
          st.studentName === nextSt.studentName &&
          (st.btqScope || undefined) === (nextSt.btqScope || undefined)
        );
      });

    const isUnchanged =
      existing.groupId === assignment.id &&
      existing.subjectScope === subjectScope &&
      sameCriteria &&
      (existing.examinerUserId ?? null) === nextExaminerUserId &&
      existing.examinerName === assignment.examinerName &&
      (existing.examinerNpp ?? null) === nextExaminerNpp &&
      existing.roomNumber === assignment.roomNumber &&
      existing.className === assignment.className &&
      sameStudentsRoster;

    if (isUnchanged) {
      return existing;
    }

    const syncedSession: OralExamSession = {
      ...existing,
      groupId: assignment.id,
      subjectScope,
      criteriaLabels: assignedCriteria,
      examinerUserId: nextExaminerUserId,
      examinerName: assignment.examinerName,
      examinerNpp: nextExaminerNpp,
      roomNumber: assignment.roomNumber,
      className: assignment.className,
      totalQuestions: 3,
      students: syncedStudents,
    };

    return this.saveSession(syncedSession, token);
  }

  /**
   * Menyiapkan atau menyinkronkan sesi untuk banyak kelompok penguji sekaligus (ceklis massal Admin),
   * mencegah duplikasi sesi jika penguji sudah memiliki sesi pada kategori/track tersebut.
   */
  public static async openOrSyncBatchSessions(
    params: {
      assignments: OralExamAssignment[];
      track: OralExamTrack;
      academicYear: string;
      semester: 'GANJIL' | 'GENAP';
      date?: string;
      subjectScopeOverride?: OralExamSubjectScope;
      criteriaLabelsOverride?: OralExamCriteriaLabels;
    },
    token?: string
  ): Promise<{
    sessions: OralExamSession[];
    createdCount: number;
    syncedCount: number;
  }> {
    const eligibleAssignments = params.assignments.filter(
      (a) =>
        !Array.isArray(a.examTracks) ||
        a.examTracks.length === 0 ||
        a.examTracks.includes(params.track)
    );

    const existingSessionsCache = await this.getAllSessions(params.academicYear, token);
    const existingKeys = new Set(
      existingSessionsCache
        .filter((s) => s.groupId && getOralExamSessionTrack(s) === params.track)
        .map((s) => String(s.groupId))
    );

    const sessions: OralExamSession[] = [];
    let createdCount = 0;
    let syncedCount = 0;

    for (const assignment of eligibleAssignments) {
      const hadExisting = existingKeys.has(assignment.id);
      const saved = await this.openOrSyncAssignedSession(
        {
          assignment,
          track: params.track,
          academicYear: params.academicYear,
          semester: params.semester,
          examinerNpp: assignment.examinerNpp ?? null,
          date: params.date,
          subjectScopeOverride: params.subjectScopeOverride,
          criteriaLabelsOverride: params.criteriaLabelsOverride,
          existingSessionsCache,
        },
        token
      );
      sessions.push(saved);
      if (hadExisting) syncedCount++;
      else createdCount++;
    }

    return { sessions, createdCount, syncedCount };
  }
}
