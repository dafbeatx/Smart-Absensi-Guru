import type {
  UserProfile,
  AttendanceRecord,
  LeaveRequest,
  SystemSettings,
  HolidayRecord,
  AppNotification,
  MarkNotificationDTO,
  MarkBatchNotificationsDTO,
  MarkReadResult,
  BroadcastAnnouncementDTO,
  ActivityNotificationDTO,
  BroadcastResult,
  DeviceBindingCheckResult,
  AdminDeviceOverviewEntry,
  TeacherMoodType,
  TeacherMoodLog,
  BurnoutAnalytics,
  TeacherDutySchedule,
  TeacherComplaint,
  SubmitComplaintDTO,
  UpdateComplaintStatusDTO,
  TeachingSlot,
  CreateTeachingScheduleDTO,
  UpdateTeachingScheduleDTO,
  TeachingScheduleResult,
  StudentItem,
  StudentAttendanceRecord,
  StudentBehaviorRecord,
  StudentBehaviorLog,
  RecordStudentBehaviorParams,
  RecordStudentBehaviorResult,
  StudentCharacterSummary,
  PushSubscriptionPayload,
  SavePushSubscriptionResult,
  NotificationPreferences,
  TeacherPointLog,
  TeacherRewardDecision,
  InventorySarprasItem,
  CreateInventorySarprasDTO,
  UpdateInventorySarprasDTO,
  ExamSessionRecord,
  CreateExamSessionDTO,
  GradedStudentScoreRecord,
  SaveGradedStudentDTO,
  BatchSaveGradesDTO,
  BatchSaveGradesResult,
  SyncScoresToGradeMasterDTO,
  SyncScoresToGradeMasterResult,
  SyncBehaviorsToGradeMasterDTO,
  SyncBehaviorsToGradeMasterResult,
  SubmitWeeklySurveyDTO,
  WeeklySurveySummary,
  SchoolAttendanceCodeInfo,
  SchoolAttendanceCodeStatusResult,
  IssueSchoolAttendanceCodeDTO,
  SubmitSchoolAttendanceCodeDTO,
  AttendanceIncidentItem,
  AttendanceIncidentStatus,
  SubmitAttendanceIncidentDTO,
  ReviewAttendanceIncidentDTO,
  IncidentPhotoUrlResult,
} from '../types/database.types';
import type { LoginDTO, LoginResponseDTO } from '../repositories/AuthRepository';
import type { ScanAttendanceDTO, AttendanceResponseDTO, CorrectAttendanceDTO } from '../repositories/AttendanceRepository';
import type { SubmitLeaveDTO } from '../repositories/LeaveRepository';
import type {
  HomeroomOverview,
  HomeroomStudentItem,
  StudentPlanDetail,
  VerifyPlanDTO,
  VerifyPlanResult,
  SaveStudentPlanDTO,
  SaveStudentPlanResult,
  HomeroomClassProgressSummary,
  StudentRoomSnapshot,
} from '../types/homeroom.types';
import type {
  ExamCommitteeMember,
  ExamScheduleData,
  ExamPeriodSettings,
} from '../types/exam-schedule.types';
import type { OralExamAssignment, OralExamSession } from '../types/oral-exam.types';
import type { MeetingMinute, MeetingMinuteSummary } from '../types/meeting-minutes.types';
import type {
  SaveSwotCampaignDTO,
  SubmitSwotResponseDTO,
  SwotAiMatrix,
  SwotCampaignDetailPayload,
  SwotCampaignSummary,
  SwotResponseItem,
  SwotTeacherDirectoryItem,
} from '../types/teacher-swot.types';
import type {
  BimtekRecord,
  CreateBimtekDTO,
  UpdateBimtekDTO,
  VerifyBimtekDTO,
} from '../types/bimtek.types';
import type {
  CounselingRecord,
  CreateCounselingDTO,
  UpdateCounselingDTO,
  CounselingFilter,
} from '../types/counseling.types';

export type AutoAttendMode = 'CHECK_IN' | 'CHECK_OUT' | 'BOTH';

export interface AutoAttendTeacherDTO {
  user_id: string;
  date: string;
  teacher_name?: string;
  mode?: AutoAttendMode;
  check_in_time?: string;
  check_out_time?: string;
  notes?: string;
}

export interface ServerAutoCheckoutSummary {
  ok: boolean;
  date: string;
  skippedReason?: string;
  holidayName?: string;
  checkoutTimeApplied?: string;
  processedCount: number;
  skippedNoCheckInCount: number;
  skippedAlreadyCheckedOutCount: number;
  skippedLeaveCount: number;
  updatedUserIds?: string[];
  errorMessage?: string;
}

export interface IDataProvider {
  // Auth API
  login(dto: LoginDTO): Promise<LoginResponseDTO>;
  verifySession(token: string): Promise<UserProfile>;
  resetDevice(userId: string, token: string, reason?: string): Promise<boolean>;
  changePin(userId: string, newPin: string, token: string): Promise<boolean>;
  resetPin(userId: string, newPin: string, token: string): Promise<boolean>;
  resetAllPinsToDefault?(
    token: string,
    options?: { excludeSelf?: boolean }
  ): Promise<{ resetCount: number; message: string }>;
  checkDeviceBinding(userId: string, currentDeviceUUID: string, token: string): Promise<DeviceBindingCheckResult>;
  verifyAttendanceDevice?(
    userId: string,
    currentDeviceUUID: string,
    token: string,
    options?: { isOfflineMode?: boolean }
  ): Promise<DeviceBindingCheckResult>;
  getAdminDeviceOverview?(token: string): Promise<Record<string, AdminDeviceOverviewEntry>>;

  // Attendance API
  scanAttendance(dto: ScanAttendanceDTO): Promise<AttendanceResponseDTO>;
  getTodayAttendance(userId: string, token: string): Promise<AttendanceRecord | null>;
  getMonthlyAttendance(userId: string, month: string, year: string, token: string): Promise<AttendanceRecord[]>;
  correctAttendance(dto: CorrectAttendanceDTO): Promise<boolean>;
  resetAttendance(targetUserId: string, date: string, adminPasswordInput: string, token: string): Promise<boolean>;
  getDailyAttendance(date: string, token: string): Promise<AttendanceRecord[]>;
  updateAttendanceNote(userId: string, date: string, note: string, token: string): Promise<boolean>;
  autoAttendTeacher(dto: AutoAttendTeacherDTO, token?: string): Promise<AttendanceRecord>;
  runServerAutoCheckout?(date?: string, token?: string): Promise<ServerAutoCheckoutSummary>;
  subscribeToAttendanceUpdates?(callback: (event: { table: string; eventType: string }) => void): () => void;

  // Leave & Approval API
  submitLeave(dto: SubmitLeaveDTO): Promise<LeaveRequest>;
  approveLeave(leaveId: string, decision: 'APPROVED' | 'REJECTED', notes: string, token: string): Promise<boolean>;
  getPendingLeaves(token: string): Promise<LeaveRequest[]>;
  getAllLeaves(token: string): Promise<LeaveRequest[]>;
  getUserLeaves(userId: string, token: string): Promise<LeaveRequest[]>;
  getLeaveAttachment?(leaveId: string, token?: string): Promise<string | null>;

  // Notification API
  getNotifications(
    userId: string,
    token: string,
    userRole?: string,
    forceRefresh?: boolean,
    options?: { deltaOnly?: boolean }
  ): Promise<AppNotification[]>;
  getNotificationReads(userId: string, token?: string): Promise<Set<string>>;
  markNotificationAsRead(
    dtoOrId: MarkNotificationDTO | string,
    token?: string
  ): Promise<MarkReadResult | boolean>;
  markNotificationsAsRead(
    dtoOrIds: MarkBatchNotificationsDTO | string[] | string,
    idsOrToken?: string[] | string,
    token?: string
  ): Promise<MarkReadResult | boolean>;
  getNotificationPreferences(userId: string, token?: string, forceRefresh?: boolean): Promise<NotificationPreferences | null>;
  saveNotificationPreferences(
    userIdOrPrefs: string | Partial<NotificationPreferences>,
    prefsOrToken?: Partial<NotificationPreferences> | string,
    token?: string
  ): Promise<any>;
  subscribeToNotificationUpdates?(
    userId: string,
    callback: (event: { table: string; eventType: string; payload?: any }) => void
  ): () => void;
  createBroadcastNotification(
    dto: BroadcastAnnouncementDTO,
    token?: string
  ): Promise<BroadcastResult>;
  createActivityNotification?(
    dto: ActivityNotificationDTO,
    token?: string
  ): Promise<BroadcastResult>;
  getBroadcastAnnouncements(
    token?: string,
    limit?: number
  ): Promise<AppNotification[]>;
  deleteBroadcastAnnouncement?(
    notificationId: string,
    token?: string
  ): Promise<boolean>;

  // Settings API
  getSettings(forceRefresh?: boolean): Promise<SystemSettings>;
  updateSettings(settings: SystemSettings, token: string): Promise<boolean>;
  subscribeToSettingsUpdates?(callback: (event: { key?: string; eventType: string }) => void): () => void;

  // User Management API (Admin)
  getAllUsers(token: string): Promise<UserProfile[]>;
  createUser(user: Partial<UserProfile>, token: string): Promise<UserProfile>;
  updateUser(userId: string, updates: Partial<UserProfile>, token: string): Promise<boolean>;
  deleteUser(userId: string, token: string): Promise<boolean>;
  toggleUserStatus(userId: string, token: string): Promise<boolean>;

  // Academic Calendar & Holidays API
  getHolidays(token?: string, forceRefresh?: boolean): Promise<HolidayRecord[]>;
  createHoliday(holiday: Omit<HolidayRecord, 'id' | 'created_at'>, token?: string): Promise<HolidayRecord>;
  updateHoliday(id: string, holiday: Partial<HolidayRecord>, token?: string): Promise<HolidayRecord>;
  toggleHolidayAttendance?(id: string, allowAttendance: boolean, token?: string): Promise<HolidayRecord>;
  deleteHoliday(id: string, token?: string): Promise<boolean>;

  // Teacher Well-being & Mood API
  saveTeacherMood(userId: string, date: string, mood: TeacherMoodType, note?: string, token?: string): Promise<boolean>;
  getTodayTeacherMood(userId: string, date: string, token?: string): Promise<TeacherMoodLog | null>;
  getBurnoutAnalytics(month?: string, year?: string, token?: string): Promise<BurnoutAnalytics>;

  // Teacher Duty Schedule API (Jadwal Piket Guru Senin - Jumat)
  getDutySchedules(token?: string): Promise<TeacherDutySchedule[]>;
  saveDutySchedules(schedules: Omit<TeacherDutySchedule, 'id' | 'created_at'>[], token?: string): Promise<boolean>;

  // Anonymous Teacher Complaints & Aspirations API (Kotak Suara / Keluhan Guru Anonim)
  submitComplaint(userId: string, dto: SubmitComplaintDTO, token?: string): Promise<TeacherComplaint>;
  getUserComplaints(userId: string, token?: string): Promise<TeacherComplaint[]>;
  getAllComplaints(token?: string): Promise<TeacherComplaint[]>;
  updateComplaintStatus(dto: UpdateComplaintStatusDTO, token?: string): Promise<boolean>;
  deleteComplaint(complaintId: string, token?: string): Promise<boolean>;
  purgeTestComplaints(token?: string): Promise<number>;

  // Teaching Schedules API (Jadwal Mengajar Guru)
  getTeachingSchedules(
    token?: string,
    filter?: { teacher_user_id?: string; academic_year?: string; day_of_week?: number }
  ): Promise<TeachingSlot[]>;
  saveTeachingSchedules(schedules: TeachingSlot[], token?: string): Promise<boolean>;
  createTeachingSchedule(dto: CreateTeachingScheduleDTO, token?: string): Promise<TeachingScheduleResult>;
  updateTeachingSchedule(dto: UpdateTeachingScheduleDTO, token?: string): Promise<TeachingScheduleResult>;
  deleteTeachingSchedule(id: string, token?: string): Promise<boolean>;

  // Student Directory & RFID Attendance API (Direktori Siswa & Absensi RFID)
  getStudents(token?: string): Promise<StudentItem[]>;
  saveStudents(students: StudentItem[], token?: string): Promise<boolean>;
  createStudent(student: Omit<StudentItem, 'id' | 'created_at'>, token?: string): Promise<StudentItem>;
  updateStudent(id: string, updates: Partial<StudentItem>, token?: string): Promise<boolean>;
  deleteStudent(id: string, token?: string, studentInfo?: { className?: string; fullName?: string }): Promise<boolean>;
  syncStudentsFromGradeMaster(academicYear?: string, token?: string): Promise<{ syncedCount: number; classesCount: number }>;
  recordStudentRfidAttendance(rfidUid: string, subject?: string, token?: string): Promise<{
    success: boolean;
    student?: StudentItem;
    attendance?: StudentAttendanceRecord;
    message: string;
    isDuplicate?: boolean;
  }>;
  getStudentAttendance(date: string, className?: string, academicYear?: string, token?: string): Promise<StudentAttendanceRecord[]>;

  // Student Behavior & Disciplinary / Kindness Points API (Poin Siswa - Sinkron gm_behaviors)
  getStudentBehaviors(className?: string, academicYear?: string, token?: string): Promise<StudentBehaviorRecord[]>;
  recordStudentBehavior(params: RecordStudentBehaviorParams, token?: string): Promise<RecordStudentBehaviorResult>;
  voidStudentBehavior(logId: string, voidReason: string, token?: string): Promise<{
    success: boolean;
    message: string;
    summary?: StudentCharacterSummary;
  }>;
  getStudentBehaviorHistory(studentName: string, className: string, token?: string): Promise<StudentBehaviorLog[]>;

  // Web Push Subscriptions API (VAPID)
  savePushSubscription(subscription: PushSubscriptionPayload, token?: string): Promise<SavePushSubscriptionResult>;
  deletePushSubscription(endpoint: string, token?: string): Promise<boolean>;

  // Teacher Discipline Point History API
  getTeacherPointHistory(userId: string, token?: string): Promise<TeacherPointLog[]>;
  recordTeacherPoint(
    log: Omit<TeacherPointLog, 'id' | 'created_at'>,
    token?: string
  ): Promise<TeacherPointLog>;
  invalidateTeacherPointCache?(userId?: string): void;

  // Sarana dan Prasarana (Sarpras) Inventory API
  getInventorySarpras(token?: string): Promise<InventorySarprasItem[]>;
  createInventorySarpras(dto: CreateInventorySarprasDTO, token?: string): Promise<InventorySarprasItem>;
  updateInventorySarpras(id: string, dto: UpdateInventorySarprasDTO, token?: string): Promise<boolean>;
  deleteInventorySarpras(id: string, token?: string): Promise<boolean>;

  // Exam Correction & Student Scores API (Koreksi Soal & Nilai Siswa)
  getExamSessions(token?: string): Promise<ExamSessionRecord[]>;
  getExamSessionById?(sessionId: string, token?: string): Promise<ExamSessionRecord | null>;
  saveExamSession(session: CreateExamSessionDTO, token?: string): Promise<ExamSessionRecord>;
  deleteExamSession(sessionId: string, token?: string): Promise<boolean>;
  getGradedStudents(sessionId: string, token?: string): Promise<GradedStudentScoreRecord[]>;
  getExamSessionProgressSummary?(sessionIds: string[], token?: string, forceRefresh?: boolean): Promise<Record<string, number>>;
  saveGradedStudent(data: SaveGradedStudentDTO, token?: string): Promise<GradedStudentScoreRecord>;
  batchSaveGradedStudents?(data: BatchSaveGradesDTO, token?: string): Promise<BatchSaveGradesResult>;
  deleteGradedStudent(studentId: string, token?: string): Promise<boolean>;
  syncScoresToGradeMaster(data: SyncScoresToGradeMasterDTO, token?: string): Promise<SyncScoresToGradeMasterResult>;
  syncBehaviorsToGradeMaster?(data: SyncBehaviorsToGradeMasterDTO, token?: string): Promise<SyncBehaviorsToGradeMasterResult>;

  // Homeroom & Student Continuation Plans API (Ruang Wali Kelas 9)
  getHomeroomOverview(token: string, className?: string, academicYear?: string): Promise<HomeroomOverview>;
  getHomeroomStudents(token: string, className?: string, academicYear?: string): Promise<HomeroomStudentItem[]>;
  getStudentPlanDetail(studentId: string, token: string, academicYear?: string): Promise<StudentPlanDetail>;
  verifyStudentPlan(dto: VerifyPlanDTO, token: string): Promise<VerifyPlanResult>;
  saveStudentPlan?(dto: SaveStudentPlanDTO, token: string): Promise<SaveStudentPlanResult>;
  getHomeroomDocumentUrl(documentId: string, token: string): Promise<string>;
  getHomeroomClassProgress?(className: string, academicYear?: string, token?: string): Promise<HomeroomClassProgressSummary>;
  getStudentRoomSnapshot?(className?: string, academicYear?: string, token?: string): Promise<StudentRoomSnapshot>;

  // Exam Committee & Cross-Device Synchronization API (SK Panitia Ujian)
  getExamCommitteeMembers(academicYear?: string, token?: string): Promise<ExamCommitteeMember[]>;
  saveExamCommitteeMembers(members: ExamCommitteeMember[], academicYear?: string, token?: string): Promise<boolean>;

  // Exam Schedule Persistence API
  getExamSchedule(academicYear: string, examType: string, token?: string, level?: 'SMP' | 'SMA'): Promise<ExamScheduleData | null>;
  saveExamSchedule(schedule: ExamScheduleData, token?: string, level?: 'SMP' | 'SMA'): Promise<boolean>;
  deleteExamSchedule(academicYear: string, examType: string, token?: string, level?: 'SMP' | 'SMA'): Promise<boolean>;

  // Exam Period Active & Auto-Expiration Status API (Toggle On-Off & Waktu Usai)
  getExamPeriodSettings(academicYear?: string, token?: string): Promise<ExamPeriodSettings | null>;
  saveExamPeriodSettings(settings: ExamPeriodSettings, token?: string): Promise<boolean>;


  // Meeting Minutes & Notulen AI Persistence API (Authenticated Server Proxy)
  getMeetingMinutes(token?: string): Promise<MeetingMinute[]>;
  getMeetingMinutesSummaries?(token?: string): Promise<MeetingMinuteSummary[]>;
  getMeetingMinuteDetail?(minuteId: string, token?: string): Promise<MeetingMinute | null>;
  saveMeetingMinute(minute: MeetingMinute, token?: string): Promise<MeetingMinute>;
  deleteMeetingMinute(minuteId: string, token?: string): Promise<boolean>;
  markMeetingMinuteRead?(minuteId: string, token?: string): Promise<string[]>;
  toggleMeetingActionItem?(
    minuteId: string,
    actionItemId: string,
    token?: string
  ): Promise<{ status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED'; updatedAt?: string; version?: number }>;
  lockMeetingMinute?(minuteId: string, mode: 'LOCK' | 'UNLOCK', token?: string): Promise<MeetingMinute>;
  issueMeetingDocToken?(
    minuteId: string,
    token?: string
  ): Promise<{
    docNo: string;
    type: string;
    month: string;
    year: string;
    school?: string;
    signatory?: string;
    iat: string;
    sig: string;
    docHash?: string;
  } | null>;
  subscribeToMeetingMinutesUpdates?(callback: (event: { eventType: string; payload?: any }) => void): () => void;

  // Weekly Research Survey & TAM Evaluation API (100% Anonymous Quantitative Research)
  submitWeeklySurvey(dto: SubmitWeeklySurveyDTO): Promise<boolean>;
  getMonthlySurveySummary(month: number, year: number): Promise<WeeklySurveySummary>;

  // School-to-Teacher SWOT Analysis Survey API (Authenticated Server Proxy)
  getSwotCampaigns?(token?: string): Promise<SwotCampaignSummary[]>;
  getSwotCampaignDetail?(campaignId: string, token?: string): Promise<SwotCampaignDetailPayload | null>;
  saveSwotCampaign?(dto: SaveSwotCampaignDTO, token?: string): Promise<SwotCampaignSummary | boolean>;
  submitSwotResponse?(dto: SubmitSwotResponseDTO, token?: string): Promise<SwotResponseItem>;
  saveSwotAiMatrix?(campaignId: string, aiMatrix: SwotAiMatrix, token?: string): Promise<SwotAiMatrix>;
  getSwotTeacherDirectory?(token?: string): Promise<SwotTeacherDirectoryItem[]>;

  // Dynamic School Attendance Code API (Universal Fallback via Service-Role Server Proxy)
  getSchoolAttendanceCodeStatus?(token?: string): Promise<SchoolAttendanceCodeStatusResult>;
  issueSchoolAttendanceCode?(dto: IssueSchoolAttendanceCodeDTO, token?: string): Promise<SchoolAttendanceCodeInfo>;
  revokeSchoolAttendanceCode?(codeId?: string, token?: string): Promise<boolean>;
  submitSchoolAttendanceCode?(dto: SubmitSchoolAttendanceCodeDTO, token?: string): Promise<AttendanceResponseDTO>;
  invalidateSchoolCodeCache?(): void;

  // Attendance Incidents Fallback & Review API (Private Bucket + Signed URL On-Demand)
  submitAttendanceIncident?(dto: SubmitAttendanceIncidentDTO, token?: string): Promise<AttendanceIncidentItem>;
  getAttendanceIncidents?(
    filter?: { status?: AttendanceIncidentStatus | 'ALL'; date?: string; limit?: number },
    token?: string
  ): Promise<AttendanceIncidentItem[]>;
  getAttendanceIncidentPhotoUrl?(incidentId: string, token?: string): Promise<IncidentPhotoUrlResult>;
  reviewAttendanceIncident?(dto: ReviewAttendanceIncidentDTO, token?: string): Promise<AttendanceIncidentItem>;
  invalidateAttendanceIncidentCache?(): void;

  // Teacher Discipline Point History & Recognition API (Single Official Ledger)
  getTeacherPointHistory(userId: string, token?: string): Promise<TeacherPointLog[]>;
  getRegisteredTeachers?(token?: string): Promise<UserProfile[]>;
  recordTeacherPoint(
    log: Omit<TeacherPointLog, 'id' | 'created_at'>,
    token?: string
  ): Promise<TeacherPointLog>;
  voidTeacherPointLog?(pointId: string, voidReason: string, actorId?: string, token?: string): Promise<boolean>;
  redeemBiometricPoints?(
    userId: string,
    token?: string
  ): Promise<{ success: boolean; redeemedPoints: number; alreadyUnlocked?: boolean; data?: TeacherPointLog }>;
  getTeacherRewardDecision?(period: string, token?: string): Promise<TeacherRewardDecision | null>;
  saveTeacherRewardDecision?(decision: TeacherRewardDecision, token?: string): Promise<TeacherRewardDecision>;
  invalidateTeacherPointCache?(userId?: string): void;

  // Teacher Bimtek & Diklat (Bimbingan Teknis & Pelatihan Guru) API
  getBimtekRecords(userId?: string, token?: string): Promise<BimtekRecord[]>;
  createBimtekRecord(dto: CreateBimtekDTO, token?: string): Promise<BimtekRecord>;
  updateBimtekRecord(id: string, dto: UpdateBimtekDTO, token?: string): Promise<BimtekRecord | null>;
  verifyBimtekRecord(id: string, dto: VerifyBimtekDTO, token?: string): Promise<boolean>;
  deleteBimtekRecord(id: string, token?: string): Promise<boolean>;

  // Oral Exam Examiner Placements & Cloud Sessions (100% Cloud Supabase, Zero localStorage)
  getOralExamAssignments?(academicYear?: string, token?: string): Promise<OralExamAssignment[] | null>;
  saveOralExamAssignments?(assignments: OralExamAssignment[], academicYear?: string, token?: string): Promise<boolean>;
  getOralExamSessions?(academicYear?: string, token?: string): Promise<OralExamSession[]>;
  saveOralExamSession?(session: OralExamSession, token?: string): Promise<OralExamSession>;
  deleteOralExamSession?(sessionId: string, token?: string): Promise<boolean>;

  // Student Counseling & Guidance (Catatan Bimbingan Konseling - BK) API
  // Terkoneksi ke Nawasena Platform Siswa (https://nawasena-platform-siswa.vercel.app)
  getCounselingRecords(filter?: CounselingFilter, token?: string): Promise<CounselingRecord[]>;
  createCounselingRecord(dto: CreateCounselingDTO, token?: string): Promise<CounselingRecord>;
  updateCounselingRecord(id: string, dto: UpdateCounselingDTO, token?: string): Promise<CounselingRecord | null>;
  deleteCounselingRecord(id: string, token?: string): Promise<boolean>;
}



