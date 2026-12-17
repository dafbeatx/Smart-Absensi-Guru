// src/types/homeroom.types.ts
// Domain Types for Ruang Wali Kelas (Homeroom) & Student Continuation Plans

export type ContinuationType =
  | 'SMA_NEGERI'
  | 'SMA_SWASTA'
  | 'SMK_NEGERI'
  | 'SMK_SWASTA'
  | 'MA_NEGERI'
  | 'MA_SWASTA'
  | 'PONDOK_PESANTREN'
  | 'LUAR_DAERAH'
  | 'BELUM_MENENTUKAN';

export type PlanStatus =
  | 'draft'
  | 'submitted'
  | 'pending_verification'
  | 'needs_revision'
  | 'verified';

export interface HomeroomStats {
  draft: number;
  submitted: number;
  pendingVerification: number;
  verified: number;
  needsRevision: number;
  parentAgreed: number;
}

export interface HomeroomOverview {
  teacherId: string;
  teacherName: string;
  teacherRole: string;
  assignedClass: string;
  academicYear: string;
  targetGraduationYear: number;
  totalStudents: number;
  completionRate: number;
  stats: HomeroomStats;
}

export interface StudentPlanSummary {
  id: string | null;
  continuationType: ContinuationType;
  status: PlanStatus;
  parentAgreement: boolean;
  submittedAt: string | null;
  verifiedAt: string | null;
  revisionNote: string | null;
  firstChoice: {
    schoolName: string;
    schoolType?: string;
    majorName?: string | null;
  } | null;
}

export interface HomeroomStudentItem {
  id: string;
  nis: string | null;
  nisn: string | null;
  fullName: string;
  className: string;
  gender: 'L' | 'P' | string | null;
  photoUrl: string | null;
  plan: StudentPlanSummary;
}

export interface StudentSchoolChoiceItem {
  id: string;
  priority: number;
  schoolName: string;
  schoolType: string;
  majorName: string | null;
  registrationTrack: string | null;
  notes: string | null;
}

export interface StudentInterestItem {
  id: string;
  interestField: string;
  reason: string | null;
  careerGoal: string | null;
}

export interface StudentAchievementItem {
  id: string;
  achievementTitle: string;
  achievementType: string;
  level: string | null;
  year: number | null;
  organizer: string | null;
}

export interface StudentDocumentItem {
  id: string;
  studentId: string;
  documentType: string;
  versionNumber: number;
  isActive: boolean;
  originalFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  status: string;
  verificationNotes: string | null;
  createdAt: string;
}

export interface StudentVerificationLogItem {
  id: string;
  action: string;
  performedByType: string;
  performedByUserId: string;
  actorName: string;
  note: string | null;
  createdAt: string;
}

export interface StudentPlanDetail {
  student: {
    id: string;
    nis: string | null;
    nisn: string | null;
    fullName: string;
    className: string;
    gender: string | null;
    photoUrl: string | null;
  };
  plan: {
    id: string;
    academicYear: string;
    graduationYear: number;
    continuationType: ContinuationType;
    status: PlanStatus;
    submittedAt: string | null;
    verifiedAt: string | null;
    verifiedByName: string | null;
    revisionNote: string | null;
    parentAgreement: boolean;
  } | null;
  choices: StudentSchoolChoiceItem[];
  interests: StudentInterestItem[];
  achievements: StudentAchievementItem[];
  documents: StudentDocumentItem[];
  verificationLogs: StudentVerificationLogItem[];
}

export interface VerifyPlanDTO {
  plan_id: string;
  decision: 'verified' | 'needs_revision';
  notes?: string;
}

export interface VerifyPlanResult {
  success: boolean;
  message: string;
  result?: any;
}

export interface SaveStudentPlanDTO {
  studentId: string;
  academicYear?: string;
  graduationYear?: number;
  continuationType: ContinuationType;
  status?: PlanStatus;
  parentAgreement?: boolean;
  notes?: string;
  choices: Array<{
    priority: number;
    schoolName: string;
    schoolType?: string;
    majorName?: string | null;
    registrationTrack?: string | null;
    notes?: string | null;
  }>;
  interests?: Array<{
    interestField: string;
    careerGoal?: string | null;
    reason?: string | null;
  }>;
}

export interface SaveStudentPlanResult {
  success: boolean;
  message: string;
  planId?: string;
}

export interface MasterSchool {
  id: string;
  npsn: string | null;
  name: string;
  type: string;
  status: 'NEGERI' | 'SWASTA';
  city: string;
}

export interface MasterSmkMajor {
  id: string;
  code: string;
  name: string;
  field: string;
}
export type StudentDevelopmentStatus = 'BERPRESTASI' | 'BAIK' | 'PERLU_PENDAMPINGAN';

export interface HomeroomStudentSubjectScore {
  sessionId: string;
  sessionName: string;
  subject: string;
  examType: string;
  academicYear: string;
  kkm: number;
  finalScore: number;
  mcqScore: number;
  essayScore: number;
  remedialStatus: string;
  updatedAt?: string;
}

export interface HomeroomBehaviorLogSummary {
  date?: string;
  label: string;
  points: number;
  source: 'NAWASENA' | 'ABSENSI';
}

export interface HomeroomStudentDevelopmentItem {
  studentId: string;
  nis?: string | null;
  nisn?: string | null;
  fullName: string;
  className: string;
  gender: 'L' | 'P' | string | null;
  avatarUrl: string | null;
  averageScore: number | null;
  gradedSubjectsCount: number;
  passedSubjectsCount: number;
  remedialSubjectsCount: number;
  subjectScores: HomeroomStudentSubjectScore[];
  nawasenaPoints: number;
  pointsUsedToday: number;
  syncedWithNawasena: boolean;
  recentBehaviorLogs: HomeroomBehaviorLogSummary[];
  counselingCount: number;
  publicToNawasenaCount: number;
  latestCounselingTopic?: string;
  latestCounselingDate?: string;
  developmentStatus: StudentDevelopmentStatus;
  attentionReasons: string[];
}

export interface HomeroomClassProgressSummary {
  assignedClass: string;
  availableClasses: string[];
  academicYear: string;
  teacherName: string;
  nawasenaConnected: boolean;
  nawasenaUrl: string;
  totalStudents: number;
  studentsWithGrades: number;
  averageClassScore: number | null;
  studentsNeedingSupportCount: number;
  highAchieversCount: number;
  nawasenaSyncedCount: number;
  totalSubjectsCount: number;
  students: HomeroomStudentDevelopmentItem[];
}

export interface StudentRoomLeaderboardItem {
  studentId: string;
  fullName: string;
  className: string;
  avatarUrl: string | null;
  nawasenaPoints: number;
  averageScore: number | null;
  syncedWithNawasena: boolean;
}

export interface StudentRoomSnapshot {
  academicYear: string;
  availableClasses: string[];
  selectedClass: string;
  nawasenaUrl: string;
  nawasenaConnected: boolean;
  totalStudents: number;
  nawasenaSyncedCount: number;
  publicCounselingCount: number;
  topStudents: StudentRoomLeaderboardItem[];
  students: HomeroomStudentDevelopmentItem[];
}