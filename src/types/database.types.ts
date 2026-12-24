/**
 * SMART ABSENSI GURU - STRICT DATABASE TYPESHEET
 */

export type RoleCode = 'GURU' | 'KEPSEK' | 'ADMIN' | 'OPERATOR';

export type AttendanceStatus =
  | 'HADIR'
  | 'TERLAMBAT'
  | 'ALFA'
  | 'IZIN'
  | 'SAKIT'
  | 'DINAS_LUAR'
  | 'BELUM_ABSEN';

export type LeaveType = 'SAKIT' | 'IZIN' | 'DINAS_LUAR' | 'CUTI' | 'KOREKSI_ABSEN';

export type ApprovalStatus = 'DRAFT' | 'SUBMITTED' | 'UNDER_REVIEW' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'CLOSED';

export type VerificationMethod = 'QR_GPS' | 'MANUAL_OPERATOR' | 'SYSTEM_AUTO' | 'BIOMETRIC_GPS' | 'SCHOOL_CODE' | 'VERIFIED_FALLBACK';

export type AttendanceSource = 'QR' | 'MANUAL' | 'OFFLINE_SYNC' | 'BIOMETRIC' | 'SYSTEM_AUTO' | 'SCHOOL_CODE' | 'VERIFIED_FALLBACK';

export type SchoolAttendanceSessionType = 'DAILY' | 'MORNING' | 'CHECKOUT';

export interface SchoolAttendanceCodeInfo {
  id: string;
  code?: string;
  session_type: SchoolAttendanceSessionType;
  valid_date: string;
  expires_at: string;
  is_active: boolean;
  created_by_name?: string;
  notes?: string | null;
  created_at?: string;
}

export interface SchoolAttendanceCodeStatusResult {
  hasActiveCode: boolean;
  activeCode: SchoolAttendanceCodeInfo | null;
  serverDateWib: string;
}

export interface IssueSchoolAttendanceCodeDTO {
  session_type?: SchoolAttendanceSessionType;
  duration_minutes?: number;
  notes?: string;
}

export interface SubmitSchoolAttendanceCodeDTO {
  code: string;
  device_uuid: string;
  user_id?: string;
  user_lat?: number;
  user_lng?: number;
  gps_accuracy?: number;
  attempt_action?: 'CHECK_IN' | 'CHECK_OUT';
  timestamp?: string;
}

export type AttendanceIncidentCategory =
  | 'NO_BIOMETRIC_SENSOR'
  | 'CAMERA_QR_ERROR'
  | 'GPS_INDOOR_WEAK'
  | 'NETWORK_ERROR';

export type AttendanceIncidentStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface AttendanceIncidentItem {
  id: string;
  user_id: string;
  user_name: string;
  incident_date: string;
  attempt_action: 'CHECK_IN' | 'CHECK_OUT';
  reason_category: AttendanceIncidentCategory;
  reason_detail: string;
  device_uuid?: string | null;
  has_photo: boolean;
  photo_purged_at?: string | null;
  status: AttendanceIncidentStatus;
  reviewer_id?: string | null;
  reviewer_name?: string | null;
  reviewer_notes?: string | null;
  reviewed_at?: string | null;
  attendance_id?: string | null;
  created_at: string;
}

export interface SubmitAttendanceIncidentDTO {
  attempt_action: 'CHECK_IN' | 'CHECK_OUT';
  reason_category: AttendanceIncidentCategory;
  reason_detail: string;
  device_uuid: string;
  photo_base64?: string;
  photo_mime_type?: 'image/webp' | 'image/jpeg';
  timestamp?: string;
}

export interface ReviewAttendanceIncidentDTO {
  incident_id: string;
  decision: 'APPROVED' | 'REJECTED';
  reviewer_notes?: string;
}

export interface IncidentPhotoUrlResult {
  signedUrl: string;
  expiresInSeconds: number;
}

export type AutoAttendMode = 'CHECK_IN' | 'CHECK_OUT' | 'BOTH';

export type NotificationType = 'IN_APP' | 'WHATSAPP' | 'SYSTEM' | 'INFO' | 'SUCCESS' | 'WARNING' | 'ERROR' | 'ANNOUNCEMENT';

export type AttendanceAction = 'CHECK_IN' | 'CHECK_OUT' | 'ALREADY_COMPLETED';

export type DeviceBindingStatus = 'ACTIVE' | 'UNBOUND' | 'DIFFERENT_DEVICE' | 'NEEDS_ADMIN_RESET' | 'UNAVAILABLE';

export type DeviceConflictType =
  | 'DEVICE_MISMATCH'
  | 'DEVICE_OWNED_BY_OTHER'
  | 'DESKTOP_NOT_ALLOWED'
  | 'DESKTOP_SITE_ON_MOBILE';

export interface BoundDeviceInfo {
  device_name: string | null;
  device_platform: string | null;
  device_os: string | null;
  bound_at: string | null;
  last_used_at: string | null;
  device_uuid_preview?: string | null;
}

export interface AdminDeviceOverviewEntry extends BoundDeviceInfo {
  reset_count_30d: number;
}

export interface DeviceBindingCheckResult {
  status: DeviceBindingStatus;
  message: string;
  registered_uuid?: string;
  canonicalDeviceUUID?: string;
  conflict_type?: DeviceConflictType;
  is_desktop_mode?: boolean;
  is_multi_device_exempt?: boolean;
  bound_device?: BoundDeviceInfo | null;
}

export type NotificationSeverity = 'INFO' | 'SUCCESS' | 'WARNING' | 'CRITICAL';
export type NotificationAudience =
  | 'ALL'
  | 'ADMIN'
  | 'KEPSEK'
  | 'GURU'
  | 'GURU_SMP'
  | 'GURU_SMA'
  | 'WALI_KELAS'
  | 'OPERATOR';

export type NotificationItemCategory =
  | 'OPERATIONAL_STATUS'
  | 'ACTIVE_ALERT'
  | 'HISTORICAL_EVENT'
  | 'OPERATIONAL'
  | 'ALERT'
  | 'HISTORICAL'
  | 'MY_STATUS'
  | 'TEACHER_SCAN'
  | 'LEAVE_REQUEST'
  | 'SYSTEM_ALERT';

export interface AppNotification {
  id: string;
  user_id?: string | null;
  recipient_user_id?: string | null;
  audience_role?: NotificationAudience;
  title: string;
  message: string;
  type: NotificationType;
  severity?: NotificationSeverity;
  is_read: boolean;
  read_at?: string | null;
  action_url?: string;
  action_type?: 'CORRECTION' | 'NAVIGATE_TAB' | 'INFO';
  action_date?: string;
  action_target_id?: string;
  payload?: Record<string, any>;
  dedupe_key?: string;
  revision?: number;
  expires_at?: string | null;
  resolved_at?: string | null;
  created_by?: string | null;
  sync_state?: 'SYNCED' | 'LOCAL_DRAFT' | 'FAILED';
  category?: NotificationItemCategory;
  target_user_name?: string | null;
  created_at: string;
}

export interface MarkNotificationDTO {
  userId?: string;
  notificationId?: string;
  user_id?: string;
  notification_id?: string;
  revision?: string | number;
  token?: string;
}

export interface MarkBatchNotificationsDTO {
  userId?: string;
  notificationIds?: string[];
  user_id?: string;
  notification_ids?: string[];
  token?: string;
}

export interface MarkReadResult {
  success: boolean;
  persisted?: boolean;
  synced?: boolean;
  syncState?: 'SYNCED' | 'LOCAL_DRAFT' | 'FAILED';
  failedIds?: string[];
  errorCode?: string;
  error?: string;
}

export interface BroadcastAnnouncementDTO {
  title: string;
  message: string;
  severity?: NotificationSeverity;
  audience_role?: NotificationAudience;
  action_url?: string;
  created_by?: string;
  sender_name?: string;
  recipient_user_id?: string | null;
  target_user_name?: string | null;
  client_request_id?: string;
}

export interface BroadcastResult {
  success: boolean;
  notificationId?: string;
  pushSent?: boolean;
  pushCount?: number;
  error?: string;
}

export interface ActivityNotificationDTO {
  activity_kind: 'CHECK_IN' | 'CHECK_OUT' | 'LEAVE_SUBMITTED' | 'CORRECTION_SUBMITTED';
  time_str?: string;
  status_label?: string;
  leave_type?: string;
  start_date?: string;
  end_date?: string;
  reason?: string;
  duty_teacher_notes?: string;
  verification_method?: string;
  client_request_id?: string;
}

export interface UserProfile {
  id: string;
  nip: string | null;
  npp?: string | null;
  full_name: string;
  phone_number: string;
  role: RoleCode;
  position: string;
  avatar_url: string | null;
  is_active: boolean;
  must_change_pin?: boolean;
  teaching_assignment?: string | string[];
  created_at: string;
}

export interface DeviceBinding {
  id: string;
  user_id: string;
  device_uuid: string;
  device_model: string;
  fingerprint_hash: string;
  registered_at: string;
  last_used_at: string;
}

export interface AttendanceRecord {
  id: string;
  user_id: string;
  date: string; // YYYY-MM-DD
  check_in_time: string | null; // HH:mm
  check_out_time: string | null; // HH:mm
  status: AttendanceStatus;
  check_in_lat: number | null;
  check_in_lng: number | null;
  check_in_distance_meters: number | null;
  verification_method: VerificationMethod;
  attendance_source: AttendanceSource;
  is_offline: boolean;
  notes?: string;
  points_awarded?: number;
  is_auto_attendance?: boolean;
  created_at: string;
}

export interface LeaveRequest {
  id: string;
  user_id: string;
  user_name?: string | null;
  teacher_name?: string | null;
  leave_type: LeaveType;
  start_date: string;
  end_date: string;
  reason: string;
  attachment_url: string | null;
  approval_status: ApprovalStatus;
  status?: string | null;
  approval_deadline: string;
  approved_by?: string | null;
  approval_notes?: string | null;
  duty_teacher_notes?: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  request_id?: string;
  actor_id: string;
  actor_role: RoleCode;
  action_type: string;
  target_entity: string;
  before_value: string | null;
  after_value: string | null;
  change_reason: string | null;
  ip_address: string;
  device: string;
  created_at: string;
}

export type AutoCheckInMode = 'MANUAL_ONLY' | 'DISABLED';
export type AutoCheckoutTimeMode = 'FOLLOW_SCHEDULE' | 'CUSTOM';

export interface SystemSettings {
  app_name: string;
  institution_name: string;
  work_checkin_start: string;
  work_checkin_end: string;
  work_checkout_start: string; // Senin - Kamis (e.g. 15:30)
  friday_checkout_start?: string; // Khusus Jumat (e.g. 11:00)
  saturday_is_holiday?: boolean; // Libur Sabtu (default true)
  sunday_is_holiday?: boolean; // Libur Minggu (default true)
  geofence_lat: number;
  geofence_lng: number;
  geofence_radius: number;
  admin_reset_password?: string; // Password keamanan khusus buatan Admin untuk reset absensi harian
  reminder_checkin_time?: string; // Jam pengingat presensi masuk pagi (default '06:30')
  reminder_checkin_enabled?: boolean; // Status pengingat presensi masuk (default true)
  reminder_checkout_time?: string; // Jam pengingat presensi pulang Senin-Kamis (default '13:00')
  reminder_friday_checkout_time?: string; // Jam pengingat presensi pulang Jumat (default '11:00')
  reminder_checkout_enabled?: boolean; // Status pengingat presensi pulang (default true)
  reminder_early_checkout_enabled?: boolean; // Status pengingat H-1 jam sebelum pulang (default true)
  // ── Pengaturan Lengkap Auto Absen ───────────────────────────────────────
  auto_attendance_enabled?: boolean; // Saklar utama fitur Auto Absen
  auto_checkout_enabled?: boolean; // Auto Pulang otomatis oleh server cron
  auto_checkin_mode?: AutoCheckInMode; // 'MANUAL_ONLY' (Admin saja) | 'DISABLED'
  auto_checkout_time_mode?: AutoCheckoutTimeMode; // 'FOLLOW_SCHEDULE' | 'CUSTOM'
  auto_checkout_custom_time?: string; // Jam pulang auto Senin-Kamis jika CUSTOM
  auto_checkout_custom_friday_time?: string; // Jam pulang auto Jumat jika CUSTOM
  auto_checkout_trigger_time?: string; // Batas jam mulai eksekusi server cron (default '16:30')
  auto_checkin_time_min?: string; // Batas awal rentang acak Auto Masuk Admin (default '07:31')
  auto_checkin_time_max?: string; // Batas akhir rentang acak Auto Masuk Admin (default '08:00')
  auto_checkin_points?: number; // Poin saat Auto Masuk (default 0)
  auto_checkout_points?: number; // Poin saat Auto Pulang (default 10)
  auto_attendance_skip_holidays?: boolean; // Lewati hari libur & akhir pekan (default true)
  auto_attendance_skip_leaves?: boolean; // Lewati guru izin/sakit/cuti/dinas (default true)
  auto_attendance_allow_override_scan?: boolean; // Izinkan scan QR/Sidik Jari menimpa catatan auto (default true)
  auto_attendance_allow_override_leave?: boolean; // Izinkan izin/cuti/koreksi membatalkan catatan auto (default true)
  auto_checkout_preserve_checkin_source?: boolean; // Pertahankan sumber check-in asli saat Auto Pulang (default true)
}

export type CalendarCategoryType = 'HOLIDAY' | 'SCHEDULE';

export type HolidayType =
  | 'NATIONAL_HOLIDAY'
  | 'SCHOOL_HOLIDAY'
  | 'CUTI_BERSAMA'
  | 'RAPAT'
  | 'UJIAN'
  | 'UPACARA'
  | 'WORKSHOP'
  | 'OTHER';

export interface HolidayRecord {
  id: string;
  date: string; // YYYY-MM-DD (Tanggal Mulai)
  end_date?: string | null; // YYYY-MM-DD (Tanggal Selesai opsional untuk rentang libur multi-hari)
  name: string;
  type: HolidayType;
  category_type?: CalendarCategoryType; // 'HOLIDAY' = Libur Resmi | 'SCHEDULE' = Agenda/Acara (Tetap Masuk)
  is_holiday?: boolean; // TRUE: guru libur (presensi mati) | FALSE: pengingat acara (presensi aktif)
  allow_attendance?: boolean; // Sakelar Admin ON/OFF: jika TRUE pada hari libur, presensi dibuka khusus
  description?: string;
  created_at: string;
}

export interface TeachingSlot {
  id: string;
  user_id?: string;
  teacher_user_id?: string;
  teacher_name?: string;
  day_of_week?: number; // 1 = Senin, 2 = Selasa, 3 = Rabu, 4 = Kamis, 5 = Jumat, 6 = Sabtu
  day: string;
  start_time?: string; // HH:mm
  end_time?: string;   // HH:mm
  time: string;
  className: string;
  class_name?: string;
  subject: string;
  room: string;
  academic_year?: string;
  is_active?: boolean;
  version?: number;
  effective_from?: string;
  effective_until?: string;
  created_at?: string;
  updated_at?: string;
  created_by?: string;
  updated_by?: string;
}

export interface CreateTeachingScheduleDTO {
  teacher_user_id: string;
  teacher_name?: string;
  day_of_week: number;
  day?: string;
  start_time: string;
  end_time: string;
  class_name: string;
  subject: string;
  room: string;
  academic_year?: string;
  is_active?: boolean;
  effective_from?: string;
  effective_until?: string;
}

export interface UpdateTeachingScheduleDTO {
  id: string;
  teacher_user_id?: string;
  teacher_name?: string;
  day_of_week?: number;
  day?: string;
  start_time?: string;
  end_time?: string;
  class_name?: string;
  subject?: string;
  room?: string;
  academic_year?: string;
  is_active?: boolean;
  version: number;
  effective_from?: string;
  effective_until?: string;
}

export interface TeachingScheduleConflictError {
  conflict_type: 'TEACHER' | 'CLASS' | 'ROOM' | 'BREAK_TIME';
  conflicting_schedule: TeachingSlot;
  message: string;
}

export interface TeachingScheduleResult<T = TeachingSlot> {
  success: boolean;
  data?: T;
  error?: string;
  conflict?: TeachingScheduleConflictError;
}

export type TeacherMoodType = 'VERY_HAPPY' | 'HAPPY' | 'NEUTRAL' | 'TIRED' | 'STRESSED';

export interface TeacherMoodLog {
  id: string;
  user_id: string;
  date: string; // YYYY-MM-DD
  mood: TeacherMoodType;
  note?: string;
  created_at: string;
}

export interface BurnoutAnalytics {
  total_responses: number;
  burnout_risk_level: 'LOW' | 'MEDIUM' | 'HIGH';
  burnout_score: number; // 0 - 100
  mood_breakdown: Record<TeacherMoodType, number>;
  recommendation: string;
}

export interface TeacherDutySchedule {
  id: string;
  day_of_week: number; // 1 = Senin, 2 = Selasa, 3 = Rabu, 4 = Kamis, 5 = Jumat
  teacher_id: string;
  teacher_name: string;
  notes?: string;
  created_at: string;
}

export interface TeacherBadge {
  id: string;
  title: string;
  category: 'DISCIPLINE' | 'DUTY' | 'RESILIENCE' | 'PERFECT_MONTH';
  icon: string;
  description: string;
  isUnlocked: boolean;
  progressPercent: number;
  unlockedAt?: string;
}

export type TeacherPointActivityType =
  | 'CHECK_IN_ON_TIME'
  | 'CHECK_IN_LATE'
  | 'CHECK_OUT'
  | 'DUTY_PIKET'
  | 'EARLY_BIRD_BONUS'
  | 'STREAK_MILESTONE'
  | 'BONUS_DISCIPLINE'
  | 'PENALTY_ALFA'
  | 'MANUAL_ADJUSTMENT'
  | 'MOOD_CHECKIN'
  | 'COMPLAINT_SUBMIT'
  | 'STUDENT_MERIT'
  | 'STUDENT_DEMERIT'
  | 'SURVEY_PARTICIPATION'
  | 'BIOMETRIC_REDEEM';

export type TeacherPointStatus = 'VALID' | 'VOIDED';

export interface TeacherPointLog {
  id: string;
  user_id: string;
  teacher_name?: string;
  date: string; // YYYY-MM-DD
  points: number; // Signed integer (e.g. +15, +5, +10, -10)
  activity_type: TeacherPointActivityType;
  title?: string;
  description?: string;
  created_at: string;
  status?: TeacherPointStatus;
  voided_at?: string | null;
  void_reason?: string | null;
  idempotency_key?: string | null;
  source?: string;
  occurred_at?: string;
  replace_auto_zero_checkin?: boolean;
}

export type TeacherLeaderboardDataStatus =
  | 'LOADING'
  | 'SYNCED'
  | 'EMPTY'
  | 'PARTIAL'
  | 'OFFLINE_CACHE'
  | 'ERROR';

export type TeacherDisciplineStatus =
  | 'ACTIVE'
  | 'NO_ACTIVITY'
  | 'ON_LEAVE'
  | 'INACTIVE'
  | 'DATA_PENDING'
  | 'DATA_ERROR';

export interface TeacherRewardDecision {
  id?: string;
  period: string; // YYYY-MM or 'September 2026'
  teacher_user_id: string;
  teacher_name?: string;
  approved_by: string;
  approved_by_name?: string;
  approved_at?: string;
  leaderboard_snapshot_id: string;
  reason?: string;
  reward_detail: string;
  created_at?: string;
  updated_at?: string;
}

export interface TeacherPointAuditReport {
  period: string;
  scannedLogsCount: number;
  duplicateLogsCount: number;
  unrecognizedUserIdsCount: number;
  inactiveUsersWithLogsCount: number;
  wrongMonthLogsCount: number;
  negativeTotalUsersCount: number;
  mismatchedScoreUsersCount: number;
  ambiguousIdentitiesCount: number;
  details: {
    duplicates: string[];
    unrecognizedUsers: string[];
    inactiveUsers: string[];
    wrongMonthLogs: string[];
    negativeTotals: { userId: string; netPoints: number }[];
    ambiguousIdentities: string[];
  };
  generatedAt: string;
}

export interface TeacherAppreciationScore {
  totalPoints: number;
  level: string; // e.g. "Pendidik Teladan Platinum", "Pendidik Disiplin Emas"
  nextLevelPoints: number;
  levelProgressPercent: number;
  hadirTepatWaktuCount: number;
  terlambatCount: number;
  piketCount: number;
  earlyBirdCount?: number;
  streakCount?: number;
  moodCheckinCount: number;
  badges: TeacherBadge[];
  pointHistory?: TeacherPointLog[];
}

export type ComplaintCategory =
  | 'SARANA_PRASARANA' // Fasilitas, AC, Proyektor, Kebersihan, Internet
  | 'SISTEM_APLIKASI' // Kendala Absensi, GPS, Barcode, Error
  | 'KEBIJAKAN_MANAJEMEN' // Jadwal Mengajar, Beban Kerja, Koordinasi
  | 'KESEJAHTERAAN' // Kenyamanan Kerja, Lingkungan Sekolah
  | 'LAINNYA'; // Aspirasi & Saran Umum

export type ComplaintStatus =
  | 'SUBMITTED' // Terkirim (Menunggu Tinjauan)
  | 'IN_REVIEW' // Sedang Ditinjau Admin / Kepsek
  | 'RESOLVED' // Selesai / Ditindaklanjuti
  | 'ARCHIVED'; // Diarsipkan

export interface TeacherComplaint {
  id: string;
  user_id: string; // ID Pengirim (Hanya dapat diakses oleh guru pengirim, disamarkan menjadi 'ANONYMOUS' untuk admin/kepsek)
  date: string; // YYYY-MM-DD
  category: ComplaintCategory;
  content: string; // Isi keluhan / catatan
  status: ComplaintStatus;
  admin_response?: string | null; // Tanggapan / Solusi resmi dari Kepsek atau Admin
  responded_at?: string | null;
  responded_by_role?: 'ADMIN' | 'KEPSEK' | null;
  is_anonymous: boolean;
  created_at: string;
}

export interface SubmitComplaintDTO {
  category: ComplaintCategory;
  content: string;
  is_anonymous?: boolean;
}

export interface UpdateComplaintStatusDTO {
  complaintId: string;
  status: ComplaintStatus;
  adminResponse?: string;
  respondedByRole?: 'ADMIN' | 'KEPSEK';
}

export interface StudentItem {
  id: string;
  nisn: string;
  fullName: string;
  className: string;
  gender: 'L' | 'P';
  rfidUid?: string;
  cardStatus?: 'ACTIVE' | 'INACTIVE' | 'LOST';
  academicYear?: string;
  attendanceRate?: number;
  lastTapAt?: string;
  address?: string;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

export interface StudentAttendanceRecord {
  id: string;
  studentName: string;
  className: string;
  subject?: string;
  academicYear?: string;
  status: 'Hadir' | 'Izin' | 'Sakit' | 'Alpa';
  date: string;
  checkInTime?: string;
  checkOutTime?: string;
  rfidUid?: string;
  createdAt?: string;
}

export interface StudentBehaviorLog {
  id?: string;
  student_id?: string;
  type: 'GOOD' | 'BAD';
  points: number;
  reason: string;
  reason_code?: string;
  timestamp: string;
  violation_date?: string;
  occurred_at?: string;
  timezone?: string;
  recordedBy?: string;
  recorded_by_user_id?: string;
  recorded_by_name?: string;
  idempotency_key?: string;
  voided_at?: string | null;
  voided_by_user_id?: string | null;
  void_reason?: string | null;
  sync_status?: 'SYNCED' | 'PENDING_SYNC' | 'FAILED_SYNC' | 'LOCAL_DRAFT';
}

export interface StudentBehaviorRecord {
  id: string;
  student_id?: string;
  student_name: string;
  class_name: string;
  academic_year: string;
  total_points: number;
  merits_points?: number; // Akumulasi Poin Kebaikan Siswa (GOOD >= 0)
  demerits_points?: number; // Akumulasi Poin Pelanggaran / Kedisiplinan Siswa (BAD >= 0)
  net_points?: number; // merits_points - demerits_points
  behavior_logs: StudentBehaviorLog[];
  sync_status?: 'SYNCED' | 'PENDING_SYNC' | 'FAILED_SYNC' | 'LOCAL_DRAFT';
  avatar_url?: string | null;
  points_used_today?: number;
  points_date?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface RecordStudentBehaviorParams {
  studentId?: string; // ID relasional dari public.students
  studentName: string;
  className: string;
  type: 'GOOD' | 'BAD';
  points: number;
  reason: string;
  reasonCode?: string;
  teacherName?: string;
  recordedByUserId?: string;
  academicYear?: string;
  violationDate?: string; // Tanggal & waktu kejadian (ISO string dengan timezone offset)
  occurredAt?: string;
  timezone?: string;
  idempotencyKey?: string;
}

export interface StudentCharacterSummary {
  student_id: string;
  academic_year: string;
  merits_points: number;
  demerits_points: number;
  net_points: number;
  last_activity_at?: string;
  updated_at?: string;
}

export interface RecordStudentBehaviorResult {
  success: boolean;
  newTotal: number;
  merits_points?: number;
  demerits_points?: number;
  net_points?: number;
  record?: StudentBehaviorRecord;
  logId?: string;
  isDuplicate?: boolean;
  syncStatus?: 'SYNCED' | 'PENDING_SYNC' | 'FAILED_SYNC' | 'LOCAL_DRAFT';
  message: string;
}

export interface GradeMasterBehaviorCategory {
  text: string;
  weight: number;
  isGood: boolean;
  icon?: string;
}

// Classroom Emergency (SOS UKS & Guru Piket)
export type EmergencyCategory = 'MEDIS_UKS' | 'DISIPLIN_PERKELAHIAN' | 'LAB_K3' | 'LAINNYA';
export type EmergencyStatus = 'ACTIVE' | 'RESPONDED' | 'RESOLVED' | 'CANCELLED';

export interface ClassroomEmergencyAlert {
  id: string;
  teacher_id: string;
  teacher_name: string;
  room_name: string;
  class_name?: string;
  category: EmergencyCategory;
  notes?: string;
  status: EmergencyStatus;
  responded_by?: string;
  responded_at?: string;
  resolved_at?: string;
  resolution_notes?: string;
  created_at: string;
}

export interface CreateEmergencyAlertDTO {
  room_name: string;
  class_name?: string;
  category: EmergencyCategory;
  notes?: string;
}

// Web Push Notifications Subscription
export type PushSubscriptionErrorCode =
  | 'TABLE_NOT_FOUND'
  | 'RLS_DENIED'
  | 'AUTH_SESSION_MISSING'
  | 'INVALID_SUBSCRIPTION'
  | 'ENDPOINT_CONFLICT'
  | 'NETWORK_ERROR';

export interface SavePushSubscriptionResult {
  success: boolean;
  persisted: boolean;
  errorCode?: PushSubscriptionErrorCode;
  errorMessage?: string;
}

export interface PushSubscriptionPayload {
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  device_type?: 'MOBILE' | 'DESKTOP' | 'TABLET' | 'UNKNOWN';
  user_agent?: string;
  last_seen_at?: string;
}

export interface PushSubscriptionRecord extends PushSubscriptionPayload {
  id: string;
  created_at: string;
  updated_at: string;
}

// Notification & Audio Preferences per User
export interface NotificationPreferences {
  user_id: string;
  push_enabled?: boolean;
  attendance_enabled?: boolean;
  leave_enabled?: boolean;
  schedule_enabled?: boolean;
  announcement_enabled?: boolean;
  critical_enabled?: boolean;
  voice_enabled?: boolean;
  sound_enabled?: boolean;
  attendance_sound_enabled?: boolean;
  chime_enabled?: boolean;
  auto_greeting_enabled?: boolean;
  quiet_hours_start?: string | null; // e.g. '21:00'
  quiet_hours_end?: string | null;   // e.g. '05:00'
  quiet_hours_enabled?: boolean;
  // Aliases for test & legacy compatibility
  attendance_alerts?: boolean;
  leave_alerts?: boolean;
  event_alerts?: boolean;
  attendance_policy_agreed?: boolean;
  attendance_policy_agreed_at?: string;
  reminder_checkin_time?: string;
  reminder_checkout_time?: string;
  voice_config?: Record<string, any> | null;
  updated_at?: string;
}

// Sarana dan Prasarana (Sarpras) Inventory
export type SarprasCondition = 'LAYAK' | 'RUSAK';

export interface InventorySarprasItem {
  id: string;
  ruangan: string;
  nama_barang: string;
  jumlah_total: number;
  merek: string;
  tahun_perolehan: number;
  kondisi: SarprasCondition;
  yang_harus_dibeli: string;
  sumber_dana: string;
  keterangan?: string;
  created_by?: string;
  created_by_name?: string;
  created_at: string;
  updated_at: string;
}

export interface CreateInventorySarprasDTO {
  ruangan: string;
  nama_barang: string;
  jumlah_total: number;
  merek: string;
  tahun_perolehan: number;
  kondisi: SarprasCondition;
  yang_harus_dibeli: string;
  sumber_dana: string;
  keterangan?: string;
  created_by?: string;
  created_by_name?: string;
}

export interface UpdateInventorySarprasDTO {
  ruangan?: string;
  nama_barang?: string;
  jumlah_total?: number;
  merek?: string;
  tahun_perolehan?: number;
  kondisi?: SarprasCondition;
  yang_harus_dibeli?: string;
  sumber_dana?: string;
  keterangan?: string;
}

// ==============================================================================
// EXAM CORRECTION & GRADING ENGINE (Koreksi Soal & Nilai Siswa - Web-Input-Nilai)
// ==============================================================================

export type ExamSessionFormat = 'PG_ONLY' | 'PG_AND_ESSAY' | 'ESSAY_ONLY';

export interface EssayRubricItem {
  number: number;
  question?: string;
  expectedAnswer?: string;
  maxScore?: number;
}

export interface ScoringConfig {
  pgWeight: number;
  essayWeight: number;
  essayMaxScore: number;
  essayCount: number;
  format?: ExamSessionFormat;
  essayRubrics?: EssayRubricItem[];
  sourceFileName?: string;
  keyWarnings?: string[];
}

export const DEFAULT_ESSAY_COUNT = 5;

export const DEFAULT_SCORING_CONFIG: ScoringConfig = {
  pgWeight: 0.7,
  essayWeight: 0.3,
  essayMaxScore: 20,
  essayCount: DEFAULT_ESSAY_COUNT,
};

export interface ExamSessionRecord {
  id: string;
  session_name: string;
  teacher: string;
  subject: string;
  class_name: string;
  class_code?: string;
  owner_user_id?: string;
  school_level: 'SMP' | 'SMA';
  answer_key: string[];
  student_list: string[];
  scoring_config?: ScoringConfig;
  exam_type?: string;
  academic_year?: string;
  semester?: string;
  kkm: number;
  remedial_essay_count?: number;
  remedial_timer?: number;
  is_public?: boolean;
  is_demo?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface CreateExamSessionDTO {
  id?: string;
  session_name: string;
  teacher: string;
  subject: string;
  class_name: string;
  class_code?: string;
  owner_user_id?: string;
  school_level: 'SMP' | 'SMA';
  answer_key: string[];
  student_list: string[];
  scoring_config?: ScoringConfig;
  exam_type?: string;
  academic_year?: string;
  semester?: string;
  kkm: number;
}

export interface GradedStudentScoreRecord {
  id: string;
  session_id: string;
  name: string;
  student_user_id?: string;
  mcq_answers: Record<number, string>;
  essay_scores: number[];
  mcq_score: number;
  essay_score: number;
  final_score: number;
  original_score?: number;
  is_deleted?: boolean;
  csi: number;
  lps: number;
  correct: number;
  wrong: number;
  remedial_status?: string;
  source?: string;
  revision?: number;
  created_at?: string;
  updated_at?: string;
}

export interface SaveGradedStudentDTO {
  id?: string;
  session_id: string;
  name: string;
  student_user_id?: string;
  mcq_answers?: Record<string | number, string>;
  essay_scores?: number[];
  mcq_score?: number;
  essay_score?: number;
  final_score: number;
  original_score?: number;
  is_deleted?: boolean;
  csi?: number;
  lps?: number;
  correct?: number;
  wrong?: number;
  answer_key?: string[];
  expected_revision?: number;
  change_reason?: string;
  source?: string;
  actor_user_id?: string;
  actor_name?: string;
  actor_role?: string;
}

export interface GradeAuditLog {
  id: string;
  session_id: string;
  student_user_id: string;
  student_name: string;
  actor_user_id?: string | null;
  actor_name: string;
  actor_role: string;
  revision: number;
  old_values?: Record<string, unknown> | null;
  new_values: Record<string, unknown>;
  change_reason?: string | null;
  source: string;
  created_at: string;
}

export interface BatchSaveGradesDTO {
  session_id: string;
  items: Array<SaveGradedStudentDTO>;
  source?: string;
}

export interface BatchSaveGradesResult {
  success: boolean;
  total_processed: number;
  results: GradedStudentScoreRecord[];
}

export interface GradeMasterScoreItem {
  studentName: string;
  score: number;
  originalScore?: number;
}

export interface SyncScoresToGradeMasterDTO {
  className: string;
  subject: string;
  academicYear?: string;
  semester?: string;
  examType?: string;
  teacherName?: string;
  kkm?: number;
  scores: GradeMasterScoreItem[];
}

export interface SyncScoresToGradeMasterResult {
  success: boolean;
  count?: number;
  sessionId?: string;
  message?: string;
}

export interface BulkSyncSessionsOptions {
  academicYear?: string;
  semester?: string;
  className?: string;
  teacherName?: string;
  onProgress?: (info: {
    current: number;
    total: number;
    currentSubject: string;
    currentClass: string;
    status: 'IN_PROGRESS' | 'DONE';
  }) => void;
}

export interface BulkSyncSessionDetail {
  sessionId: string;
  sessionName: string;
  subject: string;
  className: string;
  academicYear: string;
  semester: string;
  studentCount: number;
  status: 'SUCCESS' | 'SKIPPED' | 'FAILED';
  message?: string;
}

export interface BulkSyncSessionsResult {
  success: boolean;
  totalFound: number;
  totalProcessed: number;
  totalSkipped: number;
  totalScoresSynced: number;
  academicYear: string;
  semester: string;
  details: BulkSyncSessionDetail[];
  message: string;
}

export interface GradeMasterBehaviorItem {
  studentName: string;
  type: 'GOOD' | 'BAD';
  pointsDelta: number;
  reason: string;
  date: string;
}

export interface SyncBehaviorsToGradeMasterDTO {
  className: string;
  academicYear?: string;
  teacherName?: string;
  behaviors: GradeMasterBehaviorItem[];
}

export interface SyncBehaviorsToGradeMasterResult {
  success: boolean;
  count?: number;
  message?: string;
}

export interface StudentCalculationResult {
  correct: number;
  wrong: number;
  unanswered: number;
  score: number;
  essayScore: number;
  finalScore: number;
  percentage: number;
  csi: number;
  lps: number;
}

// ── Weekly Quantitative Research & TAM Survey Types ──

export interface WeeklySurveyResponse {
  id: string;
  date: string; // YYYY-MM-DD
  role: RoleCode;
  q1_usefulness: number; // 1-5
  q2_motivation: number; // 1-5
  q3_ease_of_use: number; // 1-5
  q4_fairness: number; // 1-5
  q5_impact: number; // 1-5
  next_week_evaluation: string;
  week_number: number;
  month: number;
  year: number;
  created_at: string;
}

export interface SubmitWeeklySurveyDTO {
  role: RoleCode;
  q1_usefulness: number;
  q2_motivation: number;
  q3_ease_of_use: number;
  q4_fairness: number;
  q5_impact: number;
  next_week_evaluation: string;
  date?: string;
  week_number?: number;
  month?: number;
  year?: number;
}

export interface SurveyHypothesisResult {
  code: 'H1' | 'H2' | 'H3';
  title: string;
  description: string;
  targetMetric: string;
  meanScore: number;
  threshold: number;
  isConfirmed: boolean;
  statusText: string;
}

export interface SurveyIndicatorSummary {
  mean: number;
  positivePercentage: number;
  title: string;
}

export interface SurveyAnonymousEvaluation {
  id: string;
  role: RoleCode;
  date: string;
  evaluationText: string;
  createdAt: string;
}

export interface SurveyScoreDistribution {
  star5: number;
  star4: number;
  star3: number;
  star2: number;
  star1: number;
  percentages: {
    star5: number;
    star4: number;
    star3: number;
    star2: number;
    star1: number;
  };
}

export interface SurveyWeeklyTrend {
  weekNumber: number;
  label: string;
  respondentCount: number;
  meanScore: number;
}

export interface SurveyActionSolution {
  id: string;
  category: 'TEKNIS' | 'MANAJEMEN' | 'BUDAYA' | 'KEBIJAKAN';
  targetDimension: string;
  priority: 'TINGGI' | 'SEDANG' | 'STANDAR';
  issueDiagnosed: string;
  solutionTitle: string;
  concreteSteps: string[];
  forRole: 'SEMUA' | 'KEPSEK' | 'ADMIN' | 'GURU';
  status: 'DIREKOMENDASIKAN' | 'SEDANG_BERJALAN' | 'TERCAPAI';
  pic: string;
}

export interface WeeklySurveySummary {
  month: number;
  year: number;
  totalRespondents: number;
  roleBreakdown: {
    guru: number;
    admin: number;
    kepsek: number;
  };
  indicators: {
    q1_usefulness: SurveyIndicatorSummary;
    q2_motivation: SurveyIndicatorSummary;
    q3_ease_of_use: SurveyIndicatorSummary;
    q4_fairness: SurveyIndicatorSummary;
    q5_impact: SurveyIndicatorSummary;
  };
  overallMean: number;
  hypotheses: SurveyHypothesisResult[];
  evaluations: SurveyAnonymousEvaluation[];
  distribution?: {
    q1_usefulness: SurveyScoreDistribution;
    q2_motivation: SurveyScoreDistribution;
    q3_ease_of_use: SurveyScoreDistribution;
    q4_fairness: SurveyScoreDistribution;
    q5_impact: SurveyScoreDistribution;
    overall: SurveyScoreDistribution;
  };
  weeklyTrends?: SurveyWeeklyTrend[];
  solutions?: SurveyActionSolution[];
}


