import type { ExamSessionRecord } from '../types/database.types';
import { ALL_EXAM_SUBJECTS, isSameSubject, normalizeSubjectName } from '../config/school-subjects.config';
import { resolveSessionExamType } from './academic-year.utils';
import { normalizeClassCode } from './class.utils';
import { isSessionReadyForGrading } from './scoring.utils';

export type CorrectionProgressStatus = 'DONE' | 'IN_PROGRESS' | 'NOT_STARTED' | 'GRADED_NO_TARGET';

export interface SessionGradingProgress {
  gradedCount: number;
  expectedCount: number;
  percentage: number;
  status: CorrectionProgressStatus;
}

export interface ClassProgressBreakdown {
  className: string;
  gradedCount: number;
  expectedCount: number;
  percentage: number;
  status: CorrectionProgressStatus;
  sessionCount: number;
}

export interface SubjectProgressCardItem {
  subjectKey: string;
  shortCode: string;
  displayName: string;
  category: 'Keagamaan' | 'Umum / Wajib' | 'Muatan Lokal';
  sessionCount: number;
  readyCount: number;
  examTypesLabel: string;
  isTeachingMatch: boolean;
  gradedCount: number;
  expectedCount: number;
  percentage: number;
  completedSessionCount: number;
  inProgressSessionCount: number;
  notStartedSessionCount: number;
  status: CorrectionProgressStatus;
  classBreakdowns: ClassProgressBreakdown[];
  teachers: string[];
}

export interface OverallCorrectionProgressSummary {
  totalSubjects: number;
  doneSubjects: number;
  inProgressSubjects: number;
  notStartedSubjects: number;
  totalSessions: number;
  completedSessions: number;
  totalGraded: number;
  totalExpected: number;
  overallPercentage: number;
}

export function resolveClassExpectedCount(
  className: string,
  studentListLength: number,
  classRosterCountMap: Record<string, number>
): number {
  const rawTrim = String(className || '').trim().toUpperCase();
  const norm = normalizeClassCode(className);
  const rosterCount =
    (norm && classRosterCountMap[norm]) ||
    (rawTrim && classRosterCountMap[rawTrim]) ||
    0;

  if (rosterCount > 0) return rosterCount;
  if (studentListLength > 0) return studentListLength;
  return 0;
}

export function computeSessionGradingProgress(
  session: ExamSessionRecord,
  sessionGradedCountMap: Record<string, number>,
  classRosterCountMap: Record<string, number>
): SessionGradingProgress {
  const gradedCount = Math.max(0, Number(sessionGradedCountMap[session.id] ?? 0));
  const rawExpected = resolveClassExpectedCount(
    session.class_name,
    Array.isArray(session.student_list) ? session.student_list.length : 0,
    classRosterCountMap
  );
  const expectedCount = rawExpected > 0 ? Math.max(rawExpected, gradedCount) : 0;

  if (gradedCount === 0) {
    return {
      gradedCount: 0,
      expectedCount,
      percentage: 0,
      status: 'NOT_STARTED',
    };
  }

  if (expectedCount === 0) {
    return {
      gradedCount,
      expectedCount: 0,
      percentage: 0,
      status: 'GRADED_NO_TARGET',
    };
  }

  const percentage = Math.min(100, Math.round((gradedCount / expectedCount) * 100));
  return {
    gradedCount,
    expectedCount,
    percentage,
    status: gradedCount >= expectedCount ? 'DONE' : 'IN_PROGRESS',
  };
}

export function buildSubjectProgressCards(
  sessions: ExamSessionRecord[],
  sessionGradedCountMap: Record<string, number>,
  classRosterCountMap: Record<string, number>,
  userTeachingSubject: string
): SubjectProgressCardItem[] {
  const grouped = new Map<
    string,
    {
      subjectKey: string;
      shortCode: string;
      displayName: string;
      category: 'Keagamaan' | 'Umum / Wajib' | 'Muatan Lokal';
      orderIndex: number;
      count: number;
      readyCount: number;
      examTypes: Set<string>;
      teachers: Set<string>;
      gradedCount: number;
      expectedCount: number;
      completedSessionCount: number;
      inProgressSessionCount: number;
      notStartedSessionCount: number;
      byClass: Map<
        string,
        {
          className: string;
          gradedCount: number;
          expectedCount: number;
          sessionCount: number;
        }
      >;
    }
  >();

  sessions.forEach((sess) => {
    const raw = (sess.subject || '').trim();
    if (!raw) return;

    const officialIdx = ALL_EXAM_SUBJECTS.findIndex(
      (s) => isSameSubject(s.name, raw) || isSameSubject(s.label, raw)
    );
    const official = officialIdx >= 0 ? ALL_EXAM_SUBJECTS[officialIdx] : null;
    const canonicalKey = official ? official.label : normalizeSubjectName(raw) || raw;
    const shortCode = official ? official.code : raw;
    const displayName = official ? official.name : raw;
    const category = official ? official.category : 'Umum / Wajib';

    let entry = grouped.get(canonicalKey.toLowerCase());
    if (!entry) {
      entry = {
        subjectKey: canonicalKey,
        shortCode,
        displayName,
        category,
        orderIndex: officialIdx >= 0 ? officialIdx : 999,
        count: 0,
        readyCount: 0,
        examTypes: new Set<string>(),
        teachers: new Set<string>(),
        gradedCount: 0,
        expectedCount: 0,
        completedSessionCount: 0,
        inProgressSessionCount: 0,
        notStartedSessionCount: 0,
        byClass: new Map(),
      };
      grouped.set(canonicalKey.toLowerCase(), entry);
    }

    const prog = computeSessionGradingProgress(sess, sessionGradedCountMap, classRosterCountMap);

    entry.count += 1;
    if (isSessionReadyForGrading(sess)) entry.readyCount += 1;
    entry.examTypes.add(resolveSessionExamType(sess.exam_type, sess.session_name));
    if (sess.teacher && sess.teacher.trim()) entry.teachers.add(sess.teacher.trim());

    entry.gradedCount += prog.gradedCount;
    entry.expectedCount += prog.expectedCount;

    if (prog.status === 'DONE') {
      entry.completedSessionCount += 1;
    } else if (prog.status === 'IN_PROGRESS' || prog.status === 'GRADED_NO_TARGET') {
      entry.inProgressSessionCount += 1;
    } else {
      entry.notStartedSessionCount += 1;
    }

    const classLabel = normalizeClassCode(sess.class_name) || String(sess.class_name || '-').trim();
    const prevCls = entry.byClass.get(classLabel) || {
      className: classLabel,
      gradedCount: 0,
      expectedCount: 0,
      sessionCount: 0,
    };
    prevCls.gradedCount += prog.gradedCount;
    prevCls.expectedCount += prog.expectedCount;
    prevCls.sessionCount += 1;
    entry.byClass.set(classLabel, prevCls);
  });

  const cards = Array.from(grouped.values()).map((entry) => {
    const typesArr = Array.from(entry.examTypes).slice(0, 2);
    const isTeachingMatch = Boolean(
      userTeachingSubject &&
        (isSameSubject(userTeachingSubject, entry.subjectKey) ||
          isSameSubject(userTeachingSubject, entry.displayName))
    );

    const hasExpected = entry.expectedCount > 0;
    const percentage = hasExpected
      ? Math.min(100, Math.round((entry.gradedCount / entry.expectedCount) * 100))
      : entry.completedSessionCount > 0
      ? Math.round((entry.completedSessionCount / Math.max(1, entry.count)) * 100)
      : 0;

    let status: CorrectionProgressStatus = 'NOT_STARTED';
    if (entry.gradedCount === 0) {
      status = 'NOT_STARTED';
    } else if (!hasExpected) {
      status = 'GRADED_NO_TARGET';
    } else if (entry.notStartedSessionCount === 0 && entry.inProgressSessionCount === 0 && entry.completedSessionCount === entry.count) {
      status = 'DONE';
    } else {
      status = 'IN_PROGRESS';
    }

    const classBreakdowns: ClassProgressBreakdown[] = Array.from(entry.byClass.values())
      .map((cb) => {
        const clsPct =
          cb.expectedCount > 0 ? Math.min(100, Math.round((cb.gradedCount / cb.expectedCount) * 100)) : 0;
        let clsStatus: CorrectionProgressStatus = 'NOT_STARTED';
        if (cb.gradedCount === 0) clsStatus = 'NOT_STARTED';
        else if (cb.expectedCount === 0) clsStatus = 'GRADED_NO_TARGET';
        else clsStatus = cb.gradedCount >= cb.expectedCount ? 'DONE' : 'IN_PROGRESS';

        return {
          className: cb.className,
          gradedCount: cb.gradedCount,
          expectedCount: cb.expectedCount,
          percentage: clsPct,
          status: clsStatus,
          sessionCount: cb.sessionCount,
        };
      })
      .sort((a, b) => a.className.localeCompare(b.className));

    return {
      subjectKey: entry.subjectKey,
      shortCode: entry.shortCode,
      displayName: entry.displayName,
      category: entry.category,
      sessionCount: entry.count,
      readyCount: entry.readyCount,
      examTypesLabel: typesArr.join(' • '),
      isTeachingMatch,
      gradedCount: entry.gradedCount,
      expectedCount: entry.expectedCount,
      percentage,
      completedSessionCount: entry.completedSessionCount,
      inProgressSessionCount: entry.inProgressSessionCount,
      notStartedSessionCount: entry.notStartedSessionCount,
      status,
      classBreakdowns,
      teachers: Array.from(entry.teachers),
      orderIndex: entry.orderIndex,
    };
  });

  cards.sort((a, b) => {
    if (a.isTeachingMatch && !b.isTeachingMatch) return -1;
    if (!a.isTeachingMatch && b.isTeachingMatch) return 1;
    if (a.orderIndex !== b.orderIndex) return a.orderIndex - b.orderIndex;
    return a.shortCode.localeCompare(b.shortCode);
  });

  return cards.map(({ orderIndex: _orderIndex, ...rest }) => rest);
}

export function computeOverallCorrectionSummary(
  subjectCards: SubjectProgressCardItem[]
): OverallCorrectionProgressSummary {
  let doneSubjects = 0;
  let inProgressSubjects = 0;
  let notStartedSubjects = 0;
  let totalSessions = 0;
  let completedSessions = 0;
  let totalGraded = 0;
  let totalExpected = 0;

  for (const card of subjectCards) {
    if (card.status === 'DONE') doneSubjects += 1;
    else if (card.status === 'IN_PROGRESS' || card.status === 'GRADED_NO_TARGET') inProgressSubjects += 1;
    else notStartedSubjects += 1;

    totalSessions += card.sessionCount;
    completedSessions += card.completedSessionCount;
    totalGraded += card.gradedCount;
    totalExpected += card.expectedCount;
  }

  const overallPercentage =
    totalExpected > 0
      ? Math.min(100, Math.round((totalGraded / totalExpected) * 100))
      : totalSessions > 0
      ? Math.round((completedSessions / totalSessions) * 100)
      : 0;

  return {
    totalSubjects: subjectCards.length,
    doneSubjects,
    inProgressSubjects,
    notStartedSubjects,
    totalSessions,
    completedSessions,
    totalGraded,
    totalExpected,
    overallPercentage,
  };
}
