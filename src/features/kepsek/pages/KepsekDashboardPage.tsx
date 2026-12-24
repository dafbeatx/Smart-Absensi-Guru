import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { ArrowLeft, AlertTriangle, Lock, RefreshCw } from 'lucide-react';
import {
  usePageModalBackStack,
  useTabBackNavigation,
} from '../../../hooks/useBackNavigation';
import { useAuthStore } from '../../../store/useAuthStore';
import { useSettingsStore } from '../../../store/useSettingsStore';
import { getOrCreateDeviceUUID, resolveDeviceBindingDisplay } from '../../../utils/device.utils';
import { hasRecoverableCorrectionDraft } from '../../../utils/correction-draft.utils';
import { useToastStore } from '../../../store/useToastStore';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { EmptyState } from '../../../components/ui/EmptyState';
import { VerifiedBadge } from '../../../components/ui/VerifiedBadge';
import { ProviderFactory } from '../../../providers/provider-factory';
import { LeaveRepository } from '../../../repositories/LeaveRepository';
import { ComplaintRepository } from '../../../repositories/ComplaintRepository';
import { TeacherPointRepository } from '../../../repositories/TeacherPointRepository';
import { AdministrationRepository } from '../../../repositories/AdministrationRepository';
import {
  OralExamAssignmentRepository,
  ORAL_EXAM_ASSIGNMENTS_CHANGED_EVENT,
} from '../../../repositories/OralExamAssignmentRepository';
import { findAssignmentsForTeacher } from '../../../data/oral-exam-groups';
import { ORAL_EXAM_SCHEDULE_LABEL, type OralExamAssignment } from '../../../types/oral-exam.types';
import { getOralExamPeriodStatus } from '../../../utils/oral-exam-scoring.utils';
import { AnalyticsService, type HistoricalUnabsentedRecord } from '../../../services/analytics.service';
import { GPSService } from '../../../services/gps.service';
import { BiometricService } from '../../../services/biometric.service';
import { PermissionGuardService } from '../../../services/permission-guard.service';
import { NotificationService } from '../../../services/notification-permission.service';
import { pwaService } from '../../../services/pwa.service';
import { shouldShowDailySurveyBanner } from '../../../services/research-survey.service';
import { CONSTANTS } from '../../../config/constants';
import { handleAppError } from '../../../utils/error.utils';
import { isDevTestModeEnabled } from '../../../utils/dev-test.utils';
import {
  formatTimeForInput,
  getCurrentTimeInJakarta,
  getJakartaDayOfWeek,
  getTodayDateInJakarta,
  isAutoCheckInRecord,
  isAutoCheckOutRecord,
  isDateOffDay,
} from '../../../utils/time.utils';
import {
  getTeacherDisciplineLeaderboard,
  type TeacherLeaderboardItem,
} from '../../../utils/teacher-appreciation.utils';
import { getSafeInitialTeacherPointLogs, readCachedPersonalPointLogs } from '../../../utils/teacher-point-seed.utils';
import { evaluateBiometricPointsGate, mergeUniquePointLogs } from '../../../utils/biometric-gate.utils';
import { computeExecutiveDailySummary } from '../../../utils/executive-analytics.utils';
import { useCrossDeviceSync } from '../../../hooks/useCrossDeviceSync';
import { useLiveAttendanceSync } from '../../../hooks/useLiveAttendanceSync';
import type {
  AppNotification,
  AttendanceRecord,
  DeviceBindingCheckResult,
  HolidayRecord,
  LeaveRequest,
  SystemSettings,
  TeacherPointLog,
  UserProfile,
} from '../../../types/database.types';
import {
  SagaAppDownloadIcon,
  SagaAspirationIcon,
  SagaBellIcon,
  SagaBimtekIcon,
  SagaClockStatusIcon,
  SagaCounselingIcon,
  SagaDeviceShieldIcon,
  SagaEmptyListIllustration,
  SagaFingerprintIcon,
  SagaGamePidIcon,
  SagaGradingIcon,
  SagaHistoryIcon,
  SagaHomeroomIcon,
  SagaInfoCircleIcon,
  SagaKeyPinIcon,
  SagaLeavePermitIcon,
  SagaLogoutDoorIcon,
  SagaMedalRankIcon,
  SagaMoreAppsIcon,
  SagaNotulenIcon,
  SagaOralExamIcon,
  SagaPrinterIcon,
  SagaRoleSwitchIcon,
  SagaSarprasIcon,
  SagaScanQrIcon,
  SagaStudentsIcon,
  type SagaAttendanceStatusVariant,
} from '../../../components/ui/SagaServiceIcons';
import { GuruDashboardHeader } from '../../dashboard/components/GuruDashboardHeader';
import { GuruAttendanceHeroCard } from '../../dashboard/components/GuruAttendanceHeroCard';
import { GuruQuickMenuGrid } from '../../dashboard/components/GuruQuickMenuGrid';
import { GuruTopRankWidget } from '../../dashboard/components/GuruTopRankWidget';
import {
  GuruBottomNavBar,
  GuruDesktopNavBar,
  type GuruMainTab,
} from '../../dashboard/components/GuruBottomNavBar';
import { KepsekSchoolSummaryCard } from '../components/KepsekSchoolSummaryCard';
import { KepsekPendingLeaveSpotlight } from '../components/KepsekPendingLeaveSpotlight';
import { isLeaveRelatedNotification } from '../../leave/utils/leave-display.utils';
import {
  KepsekMonitoringView,
  type KepsekMonitoringSubTab,
  type UnabsentedFilterScope,
} from '../components/KepsekMonitoringView';
import { KepsekAdminHubTabView } from '../components/KepsekAdminHubTabView';
import { KepsekRewardSuggestionModal } from '../components/KepsekRewardSuggestionModal';
import { TeacherManagementTable } from '../../admin/components/TeacherManagementTable';
import { QRCodeGeneratorModal } from '../../admin/components/QRCodeGeneratorModal';
import { AnonymousComplaintManagement } from '../../admin/components/AnonymousComplaintManagement';
import { BroadcastAnnouncementView } from '../../admin/components/BroadcastAnnouncementView';
import { PengimbasanPresentationModal } from '../../administration/components/PengimbasanPresentationModal';
import { HomeroomModal } from '../../homeroom/components/HomeroomModal';
import { StudentRoomModal } from '../../student-room/components/StudentRoomModal';
import { DevTestPage } from '../../admin/pages/DevTestPage';
import { SarprasExecutiveView } from '../../sarpras/components/SarprasExecutiveView';
import { BimtekManagementView } from '../../bimtek/components/BimtekManagementView';
import { CounselingManagementView } from '../../counseling/components/CounselingManagementView';
import { MeetingMinutesView } from '../../meeting-minutes/components/MeetingMinutesView';
import { SurveyAnalyticsView } from '../../survey/components/SurveyAnalyticsView';
import { GamePidView } from '../../guru/components/GamePidView';
import { AboutAppView } from '../../guru/components/AboutAppView';
import { BiometricAttendanceModal } from '../../guru/components/BiometricAttendanceModal';
import { AccountPointAccumulationCard } from '../../guru/components/AccountPointAccumulationCard';
import { AttendanceMethodChoiceModal } from '../../guru/components/AttendanceMethodChoiceModal';
import { AttendancePermissionBlockedModal } from '../../guru/components/AttendancePermissionBlockedModal';
import { TeacherLocationModal } from '../../guru/components/TeacherLocationModal';
import { TeacherExcellenceCertificateModal } from '../../guru/components/TeacherExcellenceCertificateModal';
import { TeacherDisciplineBadgeModal } from '../../guru/components/TeacherDisciplineBadgeModal';
import { NotificationPermissionBanner } from '../../../components/dashboard/NotificationPermissionBanner';
import { SchoolWeatherStrip } from '../../../components/dashboard/SchoolWeatherStrip';
import { NotificationPreferencesModal } from '../../../components/dashboard/NotificationPreferencesModal';
import { VoiceSettingsCard } from '../../../components/dashboard/VoiceSettingsCard';
import { DailySurveyReminderBanner } from '../../../components/survey/DailySurveyReminderBanner';
import { TeacherSwotView } from '../../swot/components/TeacherSwotView';
import { PWAInstallPrompt } from '../../../components/ui/PWAInstallPrompt';

const OralExamAssessmentModal = React.lazy(() =>
  import('../../administration/components/OralExamAssessmentModal').then((m) => ({
    default: m.OralExamAssessmentModal,
  }))
);

const TeacherDailyBoardModal = React.lazy(() =>
  import('../../guru/components/TeacherDailyBoardModal').then((m) => ({
    default: m.TeacherDailyBoardModal,
  }))
);

const QuestionCorrectionModal = React.lazy(() =>
  import('../../guru/components/QuestionCorrectionModal').then((m) => ({
    default: m.QuestionCorrectionModal,
  }))
);

type KepsekBerandaLayer =
  | 'HOME'
  | 'ALL_FEATURES'
  | 'ORAL_EXAM'
  | 'TEACHERS'
  | 'COMPLAINTS'
  | 'ANNOUNCEMENT'
  | 'SARPRAS'
  | 'NOTULEN'
  | 'SURVEY_RESEARCH'
  | 'SWOT_SURVEY'
  | 'BIMTEK'
  | 'COUNSELING_BK'
  | 'GAME_PID'
  | 'ABOUT'
  | 'DEV_TEST';

const KEPSEK_NAV_LABELS = {
  secondTab: 'Pantau',
  secondDesktopTab: 'Monitoring',
  thirdTab: 'Kelola',
  thirdDesktopTab: 'Manajemen Kepsek',
};

const KEPSEK_QUICK_MENU_IDS = [
  'approvals',
  'unabsented',
  'oral_exam',
  'complaints',
  'broadcast',
  'monitoring',
  'notulen',
  'lainnya',
];

function getTimeBasedGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 11) return 'Selamat Pagi';
  if (hour < 15) return 'Selamat Siang';
  if (hour < 18) return 'Selamat Sore';
  return 'Selamat Malam';
}

export interface KepsekDashboardPageProps {
  onOpenScanner?: () => void;
  onSwitchToGuruView?: () => void;
}

export const KepsekDashboardPage: React.FC<KepsekDashboardPageProps> = ({
  onOpenScanner,
  onSwitchToGuruView,
}) => {
  const { user, token, logout, deviceUUID } = useAuthStore();
  const { showToast } = useToastStore();

  // Navigasi Identik dengan GuruDashboardPage (Super-App Architecture)
  const initialWantsLeaves =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('tab')?.toUpperCase() === 'LEAVES';
  const [activeTab, setActiveTab] = useState<GuruMainTab>(initialWantsLeaves ? 'RIWAYAT' : 'BERANDA');
  const [notifReturnTab, setNotifReturnTab] = useState<Exclude<GuruMainTab, 'NOTIFIKASI'>>('BERANDA');
  const [monitoringSubTab, setMonitoringSubTab] = useState<KepsekMonitoringSubTab>(
    initialWantsLeaves ? 'APPROVALS' : 'ANALYTICS'
  );
  const [berandaLayer, setBerandaLayer] = useState<KepsekBerandaLayer>('HOME');
  const [layerReturnTarget, setLayerReturnTarget] = useState<'HOME' | 'ALL_FEATURES' | 'ADMIN' | 'AKUN' | 'RIWAYAT'>('HOME');
  const berandaLayerRef = useRef(berandaLayer);
  berandaLayerRef.current = berandaLayer;

  // Modal states
  const [isQrGeneratorOpen, setIsQrGeneratorOpen] = useState(false);
  const [isBiometricModalOpen, setIsBiometricModalOpen] = useState(false);
  const [isAttendanceChoiceModalOpen, setIsAttendanceChoiceModalOpen] = useState(false);
  const [isPermissionBlockedModalOpen, setIsPermissionBlockedModalOpen] = useState(false);
  const [permissionBlockedRequiresCamera, setPermissionBlockedRequiresCamera] = useState(false);
  const pendingAttendanceActionRef = useRef<(() => void) | null>(null);
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);
  const [isTeacherBoardOpen, setIsTeacherBoardOpen] = useState(false);
  const [isPreferencesModalOpen, setIsPreferencesModalOpen] = useState(false);
  const [isLeaderboardModalOpen, setIsLeaderboardModalOpen] = useState(false);
  const [isRewardModalOpen, setIsRewardModalOpen] = useState(false);
  const [isCertificateModalOpen, setIsCertificateModalOpen] = useState(false);
  const [isChangePinOpen, setIsChangePinOpen] = useState(false);
  const [isQuestionCorrectionOpen, setIsQuestionCorrectionOpen] = useState(false);
  const hasCheckedQcRecoveryRef = useRef(false);
  useEffect(() => {
    if (!hasCheckedQcRecoveryRef.current && user?.id) {
      hasCheckedQcRecoveryRef.current = true;
      if (hasRecoverableCorrectionDraft(user.id)) {
        setIsQuestionCorrectionOpen(true);
      }
    }
  }, [user?.id]);
  const [isPresentationModalOpen, setIsPresentationModalOpen] = useState(false);
  const [isHomeroomModalOpen, setIsHomeroomModalOpen] = useState(false);
  const [isStudentRoomModalOpen, setIsStudentRoomModalOpen] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [isChangingPin, setIsChangingPin] = useState(false);

  // Executive data states
  const [pendingRequests, setPendingRequests] = useState<LeaveRequest[]>([]);
  const [allLeaves, setAllLeaves] = useState<LeaveRequest[]>([]);
  const [pendingComplaintsCount, setPendingComplaintsCount] = useState<number>(0);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [todayAttendance, setTodayAttendance] = useState<AttendanceRecord | null>(null);
  const [myAttendanceHistory, setMyAttendanceHistory] = useState<AttendanceRecord[]>([]);
  const [isLoadingMyAttendance, setIsLoadingMyAttendance] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  // Clock, online, GPS, device binding, bio
  const [currentTime, setCurrentTime] = useState<Date>(new Date());
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [gpsHealth, setGpsHealth] = useState<{
    status: 'READY' | 'REFINING' | 'OFF' | 'INVALID';
    text: string;
  }>({ status: 'REFINING', text: 'Mengukur lokasi GPS...' });
  const [deviceBindingStatus, setDeviceBindingStatus] = useState<DeviceBindingCheckResult>({
    status: 'UNAVAILABLE',
    message: 'Memeriksa perangkat...',
  });
  const [isBioEnrolled, setIsBioEnrolled] = useState<boolean>(() =>
    user?.id ? BiometricService.isEnrolled(user.id) : false
  );
  const [kepsekImgError, setKepsekImgError] = useState(false);

  useEffect(() => {
    setKepsekImgError(false);
    setIsBioEnrolled(user?.id ? BiometricService.isEnrolled(user.id) : false);
  }, [user?.avatar_url, user?.id]);

  // Leaderboard Poin & Juara 1 Apresiasi
  const [myPointLogs, setMyPointLogs] = useState<TeacherPointLog[]>(() =>
    readCachedPersonalPointLogs(user?.id)
  );
  const [allTeacherPointLogs, setAllTeacherPointLogs] = useState<TeacherPointLog[]>(() =>
    getSafeInitialTeacherPointLogs()
  );

  // Syarat keamanan & keadilan Sidik Jari: minimal 200 poin pada bulan berjalan (WIB) untuk semua role
  const kepsekBiometricGate = useMemo(
    () =>
      evaluateBiometricPointsGate({
        userId: user?.id,
        pointLogs: myPointLogs,
        secondaryPointLogs: allTeacherPointLogs,
      }),
    [user?.id, myPointLogs, allTeacherPointLogs]
  );
  const [championTeacher, setChampionTeacher] = useState<TeacherLeaderboardItem | null>(null);
  const [savedChampionReward, setSavedChampionReward] = useState<string | null>(null);
  const [kepsekOralAssignments, setKepsekOralAssignments] = useState<OralExamAssignment[]>([]);

  // Sync status
  const [dataSyncStatus, setDataSyncStatus] = useState<'LIVE' | 'OFFLINE_CACHED' | 'ERROR_FALLBACK'>(
    () => (localStorage.getItem('smart_absensi_teachers') ? 'OFFLINE_CACHED' : 'ERROR_FALLBACK')
  );
  const [lastSyncedTime, setLastSyncedTime] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [attendanceSyncStatus, setAttendanceSyncStatus] = useState<'SYNCED' | 'ERROR' | 'SYNCING'>('SYNCED');
  const [attendanceErrorMsg, setAttendanceErrorMsg] = useState<string | null>(null);
  const [attendanceLastSynced, setAttendanceLastSynced] = useState<string | null>(null);

  const [settings, setSettings] = useState<SystemSettings>({
    app_name: 'Smart Absensi Guru',
    institution_name: 'SMK Smart Absensi',
    work_checkin_start: CONSTANTS.DEFAULTS.WORK_CHECKIN_START,
    work_checkin_end: CONSTANTS.DEFAULTS.WORK_CHECKIN_END,
    work_checkout_start: CONSTANTS.DEFAULTS.WORK_CHECKOUT_START,
    friday_checkout_start: CONSTANTS.DEFAULTS.FRIDAY_CHECKOUT_START,
    saturday_is_holiday: CONSTANTS.DEFAULTS.SATURDAY_IS_HOLIDAY,
    sunday_is_holiday: CONSTANTS.DEFAULTS.SUNDAY_IS_HOLIDAY,
    geofence_lat: CONSTANTS.DEFAULTS.GEOFENCE_LAT,
    geofence_lng: CONSTANTS.DEFAULTS.GEOFENCE_LNG,
    geofence_radius: CONSTANTS.DEFAULTS.GEOFENCE_RADIUS_METERS,
  });

  const [teachers, setTeachers] = useState<UserProfile[]>(() => {
    const saved = localStorage.getItem('smart_absensi_teachers');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // ignore parse error
      }
    }
    return [
      {
        id: 'usr_1001',
        nip: null,
        full_name: 'Ahmad Hidayat, S.Pd.',
        phone_number: '081234567890',
        role: 'GURU',
        position: 'Guru Matematika Utama',
        avatar_url: null,
        is_active: true,
        created_at: new Date().toISOString(),
      },
      {
        id: 'usr_1002',
        nip: null,
        full_name: 'Budi Santoso, M.Pd.',
        phone_number: '081398765432',
        role: 'GURU',
        position: 'Guru Fisika',
        avatar_url: null,
        is_active: true,
        created_at: new Date().toISOString(),
      },
    ];
  });

  const [holidays, setHolidays] = useState<HolidayRecord[]>(() => {
    try {
      const saved = localStorage.getItem('smart_absensi_holidays');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [unabsentedFilterScope, setUnabsentedFilterScope] =
    useState<UnabsentedFilterScope>('TODAY');

  // Helper buka sub-layer dengan back stack yang rapi
  const openBerandaLayer = useCallback(
    (
      layer: KepsekBerandaLayer,
      returnTo: 'HOME' | 'ALL_FEATURES' | 'ADMIN' | 'AKUN' | 'RIWAYAT' = 'HOME'
    ) => {
      setLayerReturnTarget(returnTo);
      setActiveTab('BERANDA');
      setBerandaLayer(layer);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const handleCloseSubLayer = useCallback(() => {
    if (layerReturnTarget === 'ADMIN' || layerReturnTarget === 'AKUN' || layerReturnTarget === 'RIWAYAT') {
      setActiveTab(layerReturnTarget);
      setBerandaLayer('HOME');
    } else if (layerReturnTarget === 'ALL_FEATURES') {
      setActiveTab('BERANDA');
      setBerandaLayer('ALL_FEATURES');
    } else {
      setActiveTab('BERANDA');
      setBerandaLayer('HOME');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [layerReturnTarget]);

  // 🛡️ Hardware & Gesture Back Navigation Stack
  usePageModalBackStack([
    { id: 'kepsek_qr_generator', isOpen: isQrGeneratorOpen, onClose: () => setIsQrGeneratorOpen(false), title: 'Generator QR Poster' },
    { id: 'kepsek_attendance_choice', isOpen: isAttendanceChoiceModalOpen, onClose: () => setIsAttendanceChoiceModalOpen(false), title: 'Pilih Metode Presensi' },
    { id: 'kepsek_permission_blocked', isOpen: isPermissionBlockedModalOpen, onClose: () => setIsPermissionBlockedModalOpen(false), title: 'Izin Perangkat' },
    { id: 'kepsek_biometric', isOpen: isBiometricModalOpen, onClose: () => setIsBiometricModalOpen(false), title: 'Biometrik Sidik Jari' },
    { id: 'kepsek_location', isOpen: isLocationModalOpen, onClose: () => setIsLocationModalOpen(false), title: 'Peta Lokasi GPS' },
    { id: 'kepsek_teacher_board', isOpen: isTeacherBoardOpen, onClose: () => setIsTeacherBoardOpen(false), title: 'Papan Presensi Guru' },
    { id: 'kepsek_preferences', isOpen: isPreferencesModalOpen, onClose: () => setIsPreferencesModalOpen(false), title: 'Preferensi Notifikasi' },
    { id: 'kepsek_leaderboard', isOpen: isLeaderboardModalOpen, onClose: () => setIsLeaderboardModalOpen(false), title: 'Papan Peringkat Kedisiplinan' },
    { id: 'kepsek_reward', isOpen: isRewardModalOpen, onClose: () => setIsRewardModalOpen(false), title: 'Apresiasi Reward Guru' },
    { id: 'kepsek_certificate', isOpen: isCertificateModalOpen, onClose: () => setIsCertificateModalOpen(false), title: 'Sertifikat Penghargaan' },
    { id: 'kepsek_change_pin', isOpen: isChangePinOpen, onClose: () => setIsChangePinOpen(false), title: 'Ubah PIN' },
    { id: 'kepsek_question_correction', isOpen: isQuestionCorrectionOpen, onClose: () => setIsQuestionCorrectionOpen(false), title: 'Koreksi Soal & Input Nilai' },
    { id: 'kepsek_presentation_3d', isOpen: isPresentationModalOpen, onClose: () => setIsPresentationModalOpen(false), title: 'Bahan Presentasi 3D' },
    { id: 'kepsek_homeroom', isOpen: isHomeroomModalOpen, onClose: () => setIsHomeroomModalOpen(false), title: 'Ruang Wali Kelas' },
    { id: 'kepsek_student_room', isOpen: isStudentRoomModalOpen, onClose: () => setIsStudentRoomModalOpen(false), title: 'Ruang Murid Nawasena' },
    { id: 'kepsek_sub_layer', isOpen: activeTab === 'BERANDA' && berandaLayer !== 'HOME', onClose: handleCloseSubLayer, title: 'Sub Halaman Kepsek' },
  ]);

  useTabBackNavigation({
    id: 'kepsek_active_tab',
    activeTab,
    defaultTab: 'BERANDA',
    onBackToDefault: () => {
      if (activeTab === 'NOTIFIKASI') {
        setActiveTab(notifReturnTab);
      } else {
        setActiveTab('BERANDA');
        setBerandaLayer('HOME');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
  });

  // Live clock & connectivity listeners
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Load settings
  useEffect(() => {
    const loadSettings = async (force = false) => {
      try {
        const st = await ProviderFactory.getProvider().getSettings(force);
        if (st) setSettings(st);
      } catch (err) {
        console.warn('Gagal memuat pengaturan kepsek:', err);
      }
    };
    void loadSettings(false);
    const handleSettingsUpdated = (e: Event) => {
      const detail = (e as CustomEvent<Partial<SystemSettings>>)?.detail;
      if (detail && typeof detail === 'object' && ('work_checkin_start' in detail || 'geofence_radius' in detail)) {
        setSettings((prev) => ({ ...prev, ...detail }));
        return;
      }
      const storeSettings = useSettingsStore.getState().settings;
      if (storeSettings && storeSettings.work_checkin_start) {
        setSettings(storeSettings);
        return;
      }
      void loadSettings(false);
    };
    window.addEventListener('smart_absensi_settings_updated', handleSettingsUpdated);
    return () => window.removeEventListener('smart_absensi_settings_updated', handleSettingsUpdated);
  }, []);

  // Live GPS health check (Matching Guru Hero Card)
  useEffect(() => {
    GPSService.startBackgroundWarmUp();
    setGpsHealth(GPSService.getGPSHealthStatus());

    const interval = setInterval(() => {
      setGpsHealth(GPSService.getGPSHealthStatus());
    }, 2000);

    return () => clearInterval(interval);
  }, []);

  // Sync oral exam assignments
  useEffect(() => {
    const syncOralAssignments = async () => {
      try {
        const list = await OralExamAssignmentRepository.getAssignments(
          AdministrationRepository.getActiveAcademicYear(),
          token || undefined
        );
        setKepsekOralAssignments(findAssignmentsForTeacher(list, user));
      } catch {
        setKepsekOralAssignments([]);
      }
    };
    syncOralAssignments();
    window.addEventListener(ORAL_EXAM_ASSIGNMENTS_CHANGED_EVENT, syncOralAssignments);
    window.addEventListener('smart_absensi_teachers_updated', syncOralAssignments);
    return () => {
      window.removeEventListener(ORAL_EXAM_ASSIGNMENTS_CHANGED_EVENT, syncOralAssignments);
      window.removeEventListener('smart_absensi_teachers_updated', syncOralAssignments);
    };
  }, [user, token]);

  // Point ledger
  useEffect(() => {
    const fetchPointLogs = async () => {
      try {
        const authTkn = useAuthStore.getState().token || undefined;
        const currentUserId = useAuthStore.getState().user?.id;
        const [logs, ownLogs] = await Promise.all([
          ProviderFactory.getProvider().getTeacherPointHistory('ALL', authTkn),
          currentUserId
            ? ProviderFactory.getProvider().getTeacherPointHistory(currentUserId, authTkn)
            : Promise.resolve([]),
        ]);
        if (logs && logs.length > 0) {
          setAllTeacherPointLogs(logs);
          try {
            localStorage.setItem('smart_absensi_teacher_point_history', JSON.stringify(logs));
          } catch {}
        }
        if (ownLogs && ownLogs.length > 0) {
          setMyPointLogs(ownLogs);
        }
      } catch (err) {
        console.warn('Gagal memuat buku besar poin guru:', err);
      }
    };
    fetchPointLogs();
    window.addEventListener('smart_absensi_points_updated', fetchPointLogs);
    return () => window.removeEventListener('smart_absensi_points_updated', fetchPointLogs);
  }, [user?.id]);

  // Deep-link event listener for Survey Analytics
  useEffect(() => {
    const handleOpenSurvey = () => {
      const returnTarget = berandaLayerRef.current === 'ALL_FEATURES' ? 'ALL_FEATURES' : 'HOME';
      openBerandaLayer('SURVEY_RESEARCH', returnTarget);
    };
    window.addEventListener('smart_absensi_open_survey_analytics', handleOpenSurvey);
    return () => window.removeEventListener('smart_absensi_open_survey_analytics', handleOpenSurvey);
  }, [openBerandaLayer]);

  const fetchMyAttendance = useCallback(async () => {
    if (!user) return;
    setIsLoadingMyAttendance(true);
    try {
      const provider = ProviderFactory.getProvider();
      const tkn = useAuthStore.getState().token || '';
      const todayDate = getTodayDateInJakarta();
      const currentMonth = parseInt(todayDate.slice(5, 7), 10) || new Date().getMonth() + 1;
      const currentYear = parseInt(todayDate.slice(0, 4), 10) || new Date().getFullYear();

      const [record, history, bindingRes] = await Promise.all([
        provider.getTodayAttendance(user.id, tkn),
        provider
          .getMonthlyAttendance(user.id, String(currentMonth), String(currentYear), tkn)
          .catch(() => []),
        provider.checkDeviceBinding(user.id, deviceUUID || getOrCreateDeviceUUID(), tkn).catch(() => null),
      ]);
      setTodayAttendance(record);
      setMyAttendanceHistory(Array.isArray(history) ? history : []);
      if (bindingRes) setDeviceBindingStatus(bindingRes);
    } catch (err) {
      console.warn('Gagal memuat absensi pribadi kepsek:', err);
    } finally {
      setIsLoadingMyAttendance(false);
    }
  }, [user, deviceUUID]);

  const fetchNotificationsForKepsek = useCallback(async (forceRefresh = false) => {
    if (!user?.id) return;
    try {
      const provider = ProviderFactory.getProvider();
      const authToken = useAuthStore.getState().token || '';
      NotificationService.syncPreferencesFromCloud(user.id, authToken).catch(() => {});
      NotificationService.syncPendingReads(user.id).catch(() => {});
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        NotificationService.subscribeUserToPush(user.id).catch(() => {});
      }

      const notifs = await provider.getNotifications(user.id, authToken, user.role, forceRefresh).catch(() => []);
      const readIds = NotificationService.getReadNotificationIds(user.id);
      let allItems: AppNotification[] = (notifs || []).map((n) => ({
        ...n,
        is_read: Boolean(n.is_read) || readIds.has(n.id),
      }));

      if (allItems.length === 0) {
        allItems = [
          {
            id: `kepsek_info_monitor_${user.id}`,
            user_id: user.id,
            title: 'Monitoring Kedisiplinan & Persetujuan Izin',
            message:
              'Gunakan tab Pantau untuk meninjau persetujuan izin/cuti, daftar guru belum absen, serta grafik kehadiran harian sekolah.',
            type: 'INFO',
            is_read: readIds.has(`kepsek_info_monitor_${user.id}`),
            created_at: new Date().toISOString(),
          },
          {
            id: `kepsek_info_reward_${user.id}`,
            user_id: user.id,
            title: 'Penetapan Apresiasi Juara 1 Bulanan',
            message:
              'Kepala Sekolah dapat menetapkan hadiah apresiasi AI dan mencetak piagam penghargaan resmi bagi guru terbaik setiap bulan.',
            type: 'SUCCESS',
            is_read: readIds.has(`kepsek_info_reward_${user.id}`),
            created_at: new Date().toISOString(),
          },
        ];
      }

      const cachedNotifs = NotificationService.getCachedNotifications(user.id, user.role);
      if (Array.isArray(cachedNotifs) && cachedNotifs.length > 0) {
        cachedNotifs.forEach((cn) => {
          const cnId = cn.id || `cn_${cn.title}_${cn.time}`;
          if (!allItems.some((item) => item.id === cnId)) {
            allItems.push({
              id: cnId,
              user_id: user.id,
              title: cn.title,
              message: cn.body,
              type: cn.type === 'LEAVE_REQUEST' ? 'WARNING' : cn.type === 'EVENT' ? 'INFO' : 'SUCCESS',
              is_read: Boolean(cn.isRead) || readIds.has(cnId),
              action_type: cn.actionType,
              action_date: cn.actionDate,
              action_target_id: cn.actionTargetId,
              created_at: cn.createdAt || new Date().toISOString(),
            });
          }
        });
      }
      allItems.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
      setNotifications(allItems);
    } catch (err) {
      console.warn('Gagal memuat notifikasi kepsek:', err);
    }
  }, [user?.id, user?.role]);

  useEffect(() => {
    fetchMyAttendance();
    fetchNotificationsForKepsek();
  }, [fetchMyAttendance, fetchNotificationsForKepsek]);

  const fetchComplaintsCount = useCallback(async () => {
    try {
      const tkn = useAuthStore.getState().token;
      const list = await ComplaintRepository.getAllComplaints(tkn || undefined);
      const unhandled = list.filter((c) => c.status === 'SUBMITTED' || c.status === 'IN_REVIEW');
      setPendingComplaintsCount(unhandled.length);
    } catch (err) {
      console.warn('Gagal memuat count keluhan kepsek:', err);
    }
  }, []);

  const fetchPendingRequests = useCallback(async () => {
    try {
      const tkn = useAuthStore.getState().token || '';
      if (tkn) {
        const fetched = await LeaveRepository.getAllLeaves(tkn);
        setAllLeaves(fetched || []);
        setPendingRequests(
          (fetched || []).filter(
            (r) =>
              r.approval_status === 'PENDING' ||
              r.approval_status === 'SUBMITTED' ||
              r.approval_status === 'UNDER_REVIEW' ||
              !r.approval_status
          )
        );
      }
    } catch (err) {
      console.warn('Gagal memuat pengajuan izin:', err);
    }
  }, []);

  const fetchAttendanceRecords = useCallback(async () => {
    setAttendanceSyncStatus('SYNCING');
    try {
      const provider = ProviderFactory.getProvider();
      const tkn = useAuthStore.getState().token || '';
      if (tkn) {
        const todayStr = getTodayDateInJakarta();
        const records = await provider.getDailyAttendance(todayStr, tkn);
        setAttendanceRecords(records || []);
        setAttendanceSyncStatus('SYNCED');
        setAttendanceErrorMsg(null);
        setAttendanceLastSynced(
          new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
        );
      }
    } catch (err: unknown) {
      console.warn('Kepsek fetch attendance records error:', err);
      setAttendanceSyncStatus('ERROR');
      const friendlyMsg =
        err instanceof Error ? err.message : 'Koneksi database presensi terganggu.';
      setAttendanceErrorMsg(friendlyMsg);
      showToast(
        'error',
        'Gagal Memuat Presensi Hari Ini',
        'Data presensi harian gagal diperbarui dari server database.'
      );
    }
  }, [showToast]);

  const fetchUsersFromBackend = useCallback(async () => {
    setIsSyncing(true);
    try {
      const provider = ProviderFactory.getProvider();
      const tkn = useAuthStore.getState().token || '';
      const fetched = await provider.getAllUsers(tkn);
      if (fetched && fetched.length > 0) {
        setTeachers(fetched);
        localStorage.setItem('smart_absensi_teachers', JSON.stringify(fetched));
        setDataSyncStatus('LIVE');
        setLastSyncedTime(
          new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
        );
      } else {
        const saved = localStorage.getItem('smart_absensi_teachers');
        setDataSyncStatus(saved ? 'OFFLINE_CACHED' : 'ERROR_FALLBACK');
      }
    } catch (err) {
      console.warn('Backend fetch users fallback:', err);
      const saved = localStorage.getItem('smart_absensi_teachers');
      setDataSyncStatus(saved ? 'OFFLINE_CACHED' : 'ERROR_FALLBACK');
    } finally {
      setIsSyncing(false);
    }
  }, []);

  const handleManualRefresh = useCallback(() => {
    const provider = ProviderFactory.getProvider() as { invalidateCacheSlice?: (s: string[]) => void };
    provider.invalidateCacheSlice?.(['attendance', 'leaves', 'notifications', 'users']);
    fetchUsersFromBackend();
    fetchPendingRequests();
    fetchAttendanceRecords();
    fetchComplaintsCount();
    fetchMyAttendance();
    fetchNotificationsForKepsek(true);
  }, [
    fetchUsersFromBackend,
    fetchPendingRequests,
    fetchAttendanceRecords,
    fetchComplaintsCount,
    fetchMyAttendance,
    fetchNotificationsForKepsek,
  ]);

  const handlePassiveSync = useCallback(() => {
    fetchPendingRequests();
    fetchAttendanceRecords();
    fetchMyAttendance();
    fetchNotificationsForKepsek(false);
  }, [
    fetchPendingRequests,
    fetchAttendanceRecords,
    fetchMyAttendance,
    fetchNotificationsForKepsek,
  ]);

  useEffect(() => {
    const handleSyncTeachers = () => {
      const saved = localStorage.getItem('smart_absensi_teachers');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) setTeachers(parsed);
        } catch {
          // ignore
        }
      } else {
        fetchUsersFromBackend();
      }
    };

    let leaveDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    const handleLeaveUpdated = () => {
      if (leaveDebounceTimer) clearTimeout(leaveDebounceTimer);
      leaveDebounceTimer = setTimeout(() => {
        fetchPendingRequests();
        fetchAttendanceRecords();
      }, 500);
    };

    const handleComplaintsUpdated = () => {
      fetchComplaintsCount();
    };

    fetchUsersFromBackend();
    fetchPendingRequests();
    fetchAttendanceRecords();
    fetchComplaintsCount();

    let scanDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    const handleScannedEvent = () => {
      if (scanDebounceTimer) clearTimeout(scanDebounceTimer);
      scanDebounceTimer = setTimeout(() => {
        fetchAttendanceRecords();
        fetchComplaintsCount();
        fetchMyAttendance();
      }, 500);
    };

    let notifDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    const debouncedFetchNotifs = () => {
      if (notifDebounceTimer) clearTimeout(notifDebounceTimer);
      notifDebounceTimer = setTimeout(() => {
        fetchNotificationsForKepsek(false);
      }, 600);
    };

    const syncLocalReadState = () => {
      if (!user?.id) return;
      const readSet = NotificationService.getReadNotificationIds(user.id);
      setNotifications((prev) =>
        prev.map((n) => ({ ...n, is_read: Boolean(n.is_read) || readSet.has(n.id) }))
      );
    };

    const unsubNotifRealtime = user?.id
      ? NotificationService.subscribeRealtime(user.id, (ev) => {
          if (ev?.table === 'notification_reads' || ev?.eventType === 'READ') {
            syncLocalReadState();
            return;
          }
          debouncedFetchNotifs();
        })
      : () => {};

    const handleNotifEvent = () => {
      debouncedFetchNotifs();
    };

    const handleNotifReadEvent = (e: Event) => {
      syncLocalReadState();
      if ((e as CustomEvent<any>)?.detail?.fromRemote === true) {
        debouncedFetchNotifs();
      }
    };

    window.addEventListener('smart_absensi_scanned', handleScannedEvent);
    window.addEventListener('smart_absensi_records_updated', handleScannedEvent);
    window.addEventListener('smart_absensi_leave_updated', handleLeaveUpdated);
    window.addEventListener('smart_absensi_leaves_updated', handleLeaveUpdated);
    window.addEventListener('smart_absensi_teachers_updated', handleSyncTeachers);
    window.addEventListener('smart_absensi_complaints_updated', handleComplaintsUpdated);
    window.addEventListener('smart_absensi_notifications_updated', handleNotifEvent);
    window.addEventListener('smart_absensi_notifications_read_updated', handleNotifReadEvent);
    window.addEventListener('smart_absensi_notification_pushed', handleNotifEvent);
    const handleStorageKeyFiltered = (e: StorageEvent) => {
      if (!e.key) {
        handleSyncTeachers();
        handleLeaveUpdated();
        handleComplaintsUpdated();
        return;
      }
      if (e.key.includes('teachers')) handleSyncTeachers();
      if (e.key.includes('leave')) handleLeaveUpdated();
      if (e.key.includes('complaint')) handleComplaintsUpdated();
    };
    window.addEventListener('storage', handleStorageKeyFiltered);

    return () => {
      if (scanDebounceTimer) clearTimeout(scanDebounceTimer);
      if (leaveDebounceTimer) clearTimeout(leaveDebounceTimer);
      if (notifDebounceTimer) clearTimeout(notifDebounceTimer);
      unsubNotifRealtime();
      window.removeEventListener('smart_absensi_scanned', handleScannedEvent);
      window.removeEventListener('smart_absensi_records_updated', handleScannedEvent);
      window.removeEventListener('smart_absensi_leave_updated', handleLeaveUpdated);
      window.removeEventListener('smart_absensi_leaves_updated', handleLeaveUpdated);
      window.removeEventListener('smart_absensi_teachers_updated', handleSyncTeachers);
      window.removeEventListener('smart_absensi_complaints_updated', handleComplaintsUpdated);
      window.removeEventListener('smart_absensi_notifications_updated', handleNotifEvent);
      window.removeEventListener('smart_absensi_notifications_read_updated', handleNotifReadEvent);
      window.removeEventListener('smart_absensi_notification_pushed', handleNotifEvent);
      window.removeEventListener('storage', handleStorageKeyFiltered);
    };
  }, [
    user?.id,
    fetchUsersFromBackend,
    fetchPendingRequests,
    fetchAttendanceRecords,
    fetchComplaintsCount,
    fetchMyAttendance,
    fetchNotificationsForKepsek,
  ]);

  useCrossDeviceSync({
    onSync: handlePassiveSync,
    cooldownMs: 600000,
    enabled: !!user?.id,
  });

  useLiveAttendanceSync({
    onSync: handlePassiveSync,
    heartbeatIntervalMs: 900000,
    enabled: !!user?.id,
  });

  useEffect(() => {
    const fetchHolidays = async (forceRefresh = false) => {
      try {
        const fetched = await ProviderFactory.getProvider().getHolidays(undefined, forceRefresh);
        if (fetched) {
          setHolidays(fetched);
          localStorage.setItem('smart_absensi_holidays', JSON.stringify(fetched));
        }
      } catch (err) {
        console.warn('Kepsek fetch holidays error:', err);
      }
    };
    void fetchHolidays(false);
    const handleHolidaysUpdated = () => {
      void fetchHolidays(true);
    };
    window.addEventListener('smart_absensi_holidays_updated', handleHolidaysUpdated);
    return () => window.removeEventListener('smart_absensi_holidays_updated', handleHolidaysUpdated);
  }, []);

  const handleTeachersChange = (updated: UserProfile[]) => {
    setTeachers(updated);
    localStorage.setItem('smart_absensi_teachers', JSON.stringify(updated));
    window.dispatchEvent(new Event('smart_absensi_teachers_updated'));
  };

  // Evaluasi Juara 1 & Rekomendasi Hadiah AI
  const mergedAllPointLogs = useMemo(
    () => mergeUniquePointLogs(allTeacherPointLogs, myPointLogs),
    [allTeacherPointLogs, myPointLogs]
  );

  const disciplineLeaderboard = useMemo(
    () =>
      getTeacherDisciplineLeaderboard(
        null,
        null,
        'CURRENT_MONTH',
        mergedAllPointLogs,
        teachers
      ),
    [mergedAllPointLogs, teachers]
  );

  const activePeriodMonthYear = `${disciplineLeaderboard.monthName} ${disciplineLeaderboard.year}`;

  useEffect(() => {
    if (disciplineLeaderboard.dataStatus !== 'SYNCED' || !disciplineLeaderboard.isChampionEligible) {
      setChampionTeacher(null);
      return;
    }

    const top1 = disciplineLeaderboard.topTeacher;
    setChampionTeacher(top1);

    const periodKey = activePeriodMonthYear;
    const legacyKey = `${disciplineLeaderboard.monthName}_${disciplineLeaderboard.year}`;

    TeacherPointRepository.getRewardDecision(periodKey)
      .then((decision) => {
        if (decision?.reward_detail) {
          setSavedChampionReward(decision.reward_detail);
        } else {
          try {
            const stored = localStorage.getItem(`smart_absensi_kepsek_reward_champion_${legacyKey}`);
            if (stored) {
              const parsed = JSON.parse(stored);
              if (parsed?.rewardText) {
                setSavedChampionReward(parsed.rewardText);
                return;
              }
            }
          } catch {}

          if (top1) {
            const popupSessionKey = `smart_absensi_kepsek_popup_shown_${legacyKey}`;
            const hasShown = sessionStorage.getItem(popupSessionKey);
            if (!hasShown) {
              setIsRewardModalOpen(true);
              sessionStorage.setItem(popupSessionKey, 'true');
            }
          }
        }
      })
      .catch((e) => {
        console.warn('TeacherPointRepository.getRewardDecision error:', e);
      });
  }, [disciplineLeaderboard, activePeriodMonthYear]);

  // Analytics & Unabsented Computations
  const todayStr = getTodayDateInJakarta();
  const checkinEnd = (settings.work_checkin_end || CONSTANTS.DEFAULTS.WORK_CHECKIN_END).slice(0, 5);

  const schoolSummary = useMemo(
    () =>
      computeExecutiveDailySummary({
        teachers,
        attendanceRecords,
        allLeaves,
        pendingRequests,
        todayStr,
        checkinEnd,
      }),
    [teachers, attendanceRecords, allLeaves, pendingRequests, todayStr, checkinEnd]
  );

  const unabsentedTeachers = useMemo(
    () =>
      AnalyticsService.getUnabsentedTeachers(
        todayStr,
        teachers,
        attendanceRecords,
        allLeaves,
        null,
        holidays
      ),
    [todayStr, teachers, attendanceRecords, allLeaves, holidays]
  );

  const historicalUnabsented: HistoricalUnabsentedRecord[] = useMemo(
    () =>
      AnalyticsService.getHistoricalUnabsentedTeachers(
        teachers,
        attendanceRecords,
        allLeaves,
        null,
        holidays,
        'FULL_MONTH',
        todayStr
      ),
    [teachers, attendanceRecords, allLeaves, holidays, todayStr]
  );

  const historicalPastOnly = useMemo(
    () => historicalUnabsented.filter((h) => h.date !== todayStr),
    [historicalUnabsented, todayStr]
  );

  const historicalAlfaOnly = useMemo(
    () => historicalUnabsented.filter((h) => h.status === 'ALFA'),
    [historicalUnabsented]
  );

  const displayedUnabsentedList: HistoricalUnabsentedRecord[] = useMemo(() => {
    if (unabsentedFilterScope === 'TODAY') {
      return unabsentedTeachers.map((t) => ({
        date: todayStr,
        dayName: 'Hari Ini',
        dateFormatted: `Hari Ini (${todayStr})`,
        teacher: t,
        status: 'BELUM_ABSEN' as const,
      }));
    }
    if (unabsentedFilterScope === 'PAST_DAYS') return historicalPastOnly;
    if (unabsentedFilterScope === 'ALFA') return historicalAlfaOnly;
    return historicalUnabsented;
  }, [
    unabsentedFilterScope,
    unabsentedTeachers,
    todayStr,
    historicalPastOnly,
    historicalAlfaOnly,
    historicalUnabsented,
  ]);

  // Guarded Attendance Trigger Handlers (Identical to Guru)
  const executeWithPermissionGuard = async (action: () => void, requiresCamera = false) => {
    try {
      const report = await PermissionGuardService.evaluatePermissions(requiresCamera);
      if (!report.isReadyForAttendance) {
        pendingAttendanceActionRef.current = action;
        setPermissionBlockedRequiresCamera(requiresCamera);
        setIsPermissionBlockedModalOpen(true);
        return;
      }
      action();
    } catch {
      action();
    }
  };

  const handleOpenScannerClick = () => {
    if (isAttendanceBlockedHoliday) {
      showToast(
        'warning',
        'Presensi Diliburkan',
        isTodayOff.reason || 'Hari ini tercatat sebagai hari libur sekolah. Presensi masuk ditutup.'
      );
      return;
    }
    executeWithPermissionGuard(() => {
      onOpenScanner?.();
    }, true);
  };

  const handleOpenAttendanceChoice = () => {
    if (isAttendanceBlockedHoliday) {
      showToast(
        'warning',
        'Presensi Diliburkan',
        isTodayOff.reason || 'Hari ini tercatat sebagai hari libur sekolah. Presensi masuk ditutup.'
      );
      return;
    }
    executeWithPermissionGuard(() => {
      setIsAttendanceChoiceModalOpen(true);
    }, false);
  };

  const handleOpenBiometricModal = () => {
    if (isAttendanceBlockedHoliday) {
      showToast(
        'warning',
        'Presensi Diliburkan',
        isTodayOff.reason || 'Hari ini tercatat sebagai hari libur sekolah. Presensi masuk ditutup.'
      );
      return;
    }
    executeWithPermissionGuard(() => {
      setIsBiometricModalOpen(true);
    }, false);
  };

  const handleMarkAllNotificationsRead = async () => {
    try {
      const unreadIds = notifications.filter((n) => !n.is_read).map((n) => n.id);
      if (unreadIds.length === 0) return;

      if (user?.id) {
        NotificationService.markAllIdsAsRead(user.id, unreadIds);
      }
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));

      const provider = ProviderFactory.getProvider();
      const authToken = token || '';
      const res = await provider
        .markNotificationsAsRead({ user_id: user?.id, notification_ids: unreadIds }, authToken)
        .catch(() => false);

      const isSynced = typeof res === 'object' ? Boolean(res?.synced) : Boolean(res);
      if (!isSynced && user?.id) {
        unreadIds.forEach((id) => NotificationService.queuePendingRead(user.id, id));
      }

      showToast('info', 'Notifikasi Diperbarui', 'Semua notifikasi telah ditandai dibaca.');
    } catch (err) {
      handleAppError(err, 'KepsekDashboard.markRead', 'Gagal memperbarui notifikasi');
    }
  };

  const handleMarkSingleNotificationRead = (notifItem: AppNotification) => {
    if (user?.id) {
      NotificationService.markIdAsRead(user.id, notifItem.id);
    }
    setNotifications((prev) =>
      prev.map((n) => (n.id === notifItem.id ? { ...n, is_read: true } : n))
    );
    ProviderFactory.getProvider()
      .markNotificationAsRead({ notification_id: notifItem.id, user_id: user?.id }, token || '')
      .then((res) => {
        const isSynced = typeof res === 'object' ? Boolean(res?.synced) : Boolean(res);
        if (!isSynced && user?.id) {
          NotificationService.queuePendingRead(user.id, notifItem.id);
        }
      })
      .catch(() => {
        if (user?.id) {
          NotificationService.queuePendingRead(user.id, notifItem.id);
        }
      });
  };

  const handleChangePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;
    if (newPin.length !== 6 || confirmPin.length !== 6) {
      showToast('error', 'PIN Harus 6 Angka', 'Masukkan 6 digit angka untuk PIN baru.');
      return;
    }
    if (newPin === '123456') {
      showToast('error', 'PIN Tidak Diizinkan', 'PIN baru tidak boleh menggunakan PIN bawaan (123456).');
      return;
    }
    if (newPin !== confirmPin) {
      showToast('error', 'Konfirmasi PIN Tidak Cocok', 'PIN baru dan konfirmasi PIN harus sama.');
      return;
    }

    setIsChangingPin(true);
    try {
      await ProviderFactory.getProvider().changePin(user.id, newPin, token || '');
      showToast('success', 'PIN Diperbarui', 'PIN akun Anda berhasil diubah.');
      setIsChangePinOpen(false);
      setNewPin('');
      setConfirmPin('');
    } catch (err) {
      handleAppError(err, 'KepsekDashboard.changePin', 'Gagal memperbarui PIN');
    } finally {
      setIsChangingPin(false);
    }
  };

  // Menu Action Router (Dipakai 4x2 Quick Grid dan All Features)
  const handleQuickMenuSelect = (menuId: string) => {
    const returnTarget = berandaLayer === 'ALL_FEATURES' ? 'ALL_FEATURES' : 'HOME';
    switch (menuId) {
      case 'approvals':
        setMonitoringSubTab('APPROVALS');
        setActiveTab('RIWAYAT');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'unabsented':
        setMonitoringSubTab('UNABSENTED');
        setActiveTab('RIWAYAT');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'monitoring':
        setMonitoringSubTab('ANALYTICS');
        setActiveTab('RIWAYAT');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'oral_exam':
        openBerandaLayer('ORAL_EXAM', returnTarget);
        break;
      case 'question_correction':
      case 'koreksi_soal':
        setIsQuestionCorrectionOpen(true);
        break;
      case 'complaints':
        openBerandaLayer('COMPLAINTS', returnTarget);
        break;
      case 'broadcast':
        openBerandaLayer('ANNOUNCEMENT', returnTarget);
        break;
      case 'notulen':
        openBerandaLayer('NOTULEN', returnTarget);
        break;
      case 'teachers':
        openBerandaLayer('TEACHERS', returnTarget);
        break;
      case 'sarpras':
      case 'sarpras_inventory':
        openBerandaLayer('SARPRAS', returnTarget);
        break;
      case 'bimtek':
        openBerandaLayer('BIMTEK', returnTarget);
        break;
      case 'homeroom_plan':
        setIsHomeroomModalOpen(true);
        break;
      case 'student_room':
        setIsStudentRoomModalOpen(true);
        break;
      case 'counseling_bk':
        openBerandaLayer('COUNSELING_BK', returnTarget);
        break;
      case 'game_pid':
        openBerandaLayer('GAME_PID', returnTarget);
        break;
      case 'survey_hasil':
        openBerandaLayer('SURVEY_RESEARCH', returnTarget);
        break;
      case 'poster_qr':
        setIsQrGeneratorOpen(true);
        break;
      case 'kepsek_reward':
        if (championTeacher) {
          setIsRewardModalOpen(true);
        } else {
          setIsLeaderboardModalOpen(true);
        }
        break;
      case 'dev_test':
        openBerandaLayer('DEV_TEST', returnTarget);
        break;
      case 'lainnya':
      default:
        openBerandaLayer('ALL_FEATURES', 'HOME');
        break;
    }
  };

  const unreadNotificationsCount = notifications.filter((n) => !n.is_read).length;
  const isTodayOff = useMemo(() => isDateOffDay(getTodayDateInJakarta(), settings, holidays), [settings, holidays]);
  const hasGenuineCheckInToday = Boolean(
    todayAttendance?.check_in_time && !isAutoCheckInRecord(todayAttendance)
  );
  const isAttendanceBlockedHoliday = Boolean(isTodayOff.isOff && !hasGenuineCheckInToday);

  // Hero Card State Computation (Identik dengan GuruDashboardPage)
  const heroCardProps = useMemo(() => {
    const isFriday = getJakartaDayOfWeek() === 5;
    const checkoutStart = (isFriday
      ? settings.friday_checkout_start || CONSTANTS.DEFAULTS.FRIDAY_CHECKOUT_START
      : settings.work_checkout_start || CONSTANTS.DEFAULTS.WORK_CHECKOUT_START
    ).slice(0, 5);
    const checkinStart = (settings.work_checkin_start || CONSTANTS.DEFAULTS.WORK_CHECKIN_START).slice(0, 5);
    const nowTimeJakarta = getCurrentTimeInJakarta().slice(0, 5);
    const allowOverrideScan = settings.auto_attendance_allow_override_scan !== false;
    const isAutoIn = allowOverrideScan && isAutoCheckInRecord(todayAttendance);
    const isAutoOut = isAutoCheckOutRecord(todayAttendance);

    let statusVariant: SagaAttendanceStatusVariant = 'WAITING';
    let statusHeadline = 'Belum Absen Masuk';
    let scheduleHint = `Sekolah hadir ${schoolSummary.attendancePercentage}% (${schoolSummary.totalPresentCount}/${schoolSummary.totalGuruCount} guru)`;

    if (isTodayOff.isOff && !hasGenuineCheckInToday) {
      statusVariant = 'HOLIDAY';
      statusHeadline = 'Hari Libur Sekolah';
      scheduleHint =
        isTodayOff.holidayName ||
        (isTodayOff.reason || '').replace(/^Hari Libur:\s*/i, '') ||
        'Tidak ada kewajiban presensi hari ini';
    } else if (isAutoIn) {
      const readyOut = nowTimeJakarta >= checkoutStart;
      statusVariant = readyOut ? 'READY_OUT' : 'WAITING';
      statusHeadline = readyOut
        ? isAutoOut
          ? 'Presensi Sistem • Ganti Mandiri'
          : 'Waktunya Absen Pulang'
        : 'Presensi Sistem Aktif';
      scheduleHint = 'Ketuk Scan QR atau Sidik Jari untuk presensi mandiri';
    } else if (todayAttendance?.check_out_time) {
      statusVariant = 'DONE';
      statusHeadline = `Presensi Selesai • ${formatTimeForInput(todayAttendance.check_out_time).replace(':', '.')} WIB`;
      scheduleHint = `Masuk ${
        todayAttendance.check_in_time
          ? `${formatTimeForInput(todayAttendance.check_in_time).replace(':', '.')} WIB`
          : '-'
      } • Sekolah ${schoolSummary.attendancePercentage}%`;
    } else if (todayAttendance?.check_in_time) {
      const readyOut = nowTimeJakarta >= checkoutStart;
      if (readyOut) {
        statusVariant = 'READY_OUT';
        statusHeadline = 'Waktunya Absen Pulang';
        scheduleHint = `Masuk ${formatTimeForInput(todayAttendance.check_in_time).replace(':', '.')} WIB • Siap absen pulang`;
      } else {
        statusVariant = 'CHECKED_IN';
        statusHeadline = `Sudah Absen • ${formatTimeForInput(todayAttendance.check_in_time).replace(':', '.')} WIB`;
        scheduleHint = `Sekolah ${schoolSummary.attendancePercentage}% hadir • Pulang ${checkoutStart.replace(':', '.')} WIB`;
      }
    } else if (nowTimeJakarta < checkinStart) {
      statusVariant = 'BEFORE_OPEN';
      statusHeadline = `Presensi Dibuka ${checkinStart.replace(':', '.')} WIB`;
      scheduleHint = `Batas masuk ${checkinEnd.replace(':', '.')} WIB`;
    }

    const currentTimeLabel = `${currentTime
      .toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        timeZone: 'Asia/Jakarta',
      })
      .replace(/:/g, '.')} WIB`;

    return {
      statusVariant,
      statusHeadline,
      scheduleHint,
      currentTimeLabel,
    };
  }, [
    settings,
    todayAttendance,
    isTodayOff,
    hasGenuineCheckInToday,
    schoolSummary.attendancePercentage,
    schoolSummary.totalPresentCount,
    schoolSummary.totalGuruCount,
    checkinEnd,
    currentTime,
  ]);

  const hasCheckedInToday = Boolean(
    todayAttendance &&
      (todayAttendance.check_in_time ||
        todayAttendance.status === 'HADIR' ||
        todayAttendance.status === 'TERLAMBAT')
  );

  // Koordinator Prioritas 1-Banner (Mencegah tumpukan banner di mobile)
  const activePriorityBannerNode = useMemo(() => {
    if (attendanceSyncStatus === 'ERROR') {
      return (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-2xl text-red-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-red-950 truncate">Gagal Memuat Presensi Server</p>
              <p className="text-[11px] text-red-700 truncate">
                {attendanceErrorMsg || 'Koneksi database terganggu.'}
                {attendanceLastSynced ? ` (${attendanceLastSynced} WIB)` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={isSyncing}
            className="min-h-10 px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>Ulangi</span>
          </button>
        </div>
      );
    }

    if (hasCheckedInToday && !isTodayOff.isOff) {
      if (
        user?.id &&
        shouldShowDailySurveyBanner(user.id) &&
        sessionStorage.getItem(`smart_absensi_survey_banner_dismissed_${user.id}`) !== '1'
      ) {
        return <DailySurveyReminderBanner />;
      }
    }

    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      ((!NotificationService.isPermissionGranted() &&
        localStorage.getItem(`smart_absensi_notif_banner_dismissed_${user?.id || 'guest'}`) !== 'true') ||
        NotificationService.hasPushCloudSyncIssue(user?.id))
    ) {
      return (
        <NotificationPermissionBanner
          user={user || undefined}
          onOpenPreferences={() => setIsPreferencesModalOpen(true)}
        />
      );
    }

    if (hasCheckedInToday && !isTodayOff.isOff) {
      if (
        typeof window !== 'undefined' &&
        !pwaService.isStandalone() &&
        localStorage.getItem('smart_absensi_pwa_dismissed') !== 'true'
      ) {
        return <PWAInstallPrompt />;
      }
    }

    return null;
  }, [
    attendanceSyncStatus,
    attendanceErrorMsg,
    attendanceLastSynced,
    isSyncing,
    handleManualRefresh,
    hasCheckedInToday,
    isTodayOff.isOff,
    user,
  ]);

  const oralPeriodBadge = getOralExamPeriodStatus().badgeText;
  const oralSubtitle =
    kepsekOralAssignments.length > 0
      ? `${kepsekOralAssignments[0].roomNumber} (${
          kepsekOralAssignments[0].className === 'SMA'
            ? 'SMA'
            : `Kls ${kepsekOralAssignments[0].className}`
        }) • ${ORAL_EXAM_SCHEDULE_LABEL}`
      : `Pantau semua penguji • ${ORAL_EXAM_SCHEDULE_LABEL}`;

  const renderBackTopBar = (sectionLabel: string, backLabel: string) => (
    <div className="bg-white rounded-2xl p-3.5 border border-slate-200 flex items-center justify-between gap-3">
      <button
        type="button"
        onClick={handleCloseSubLayer}
        className="min-h-11 inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-bold text-[#0F172A] transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4 shrink-0" />
        <span>{backLabel}</span>
      </button>
      <span className="text-xs font-bold text-slate-500 uppercase tracking-wider truncate">
        {sectionLabel}
      </span>
    </div>
  );

  const subLayerBackText =
    layerReturnTarget === 'ADMIN'
      ? 'Kembali ke Manajemen'
      : layerReturnTarget === 'ALL_FEATURES'
      ? 'Kembali ke Semua Fitur'
      : layerReturnTarget === 'AKUN'
      ? 'Kembali ke Akun'
      : layerReturnTarget === 'RIWAYAT'
      ? 'Kembali ke Pantau'
      : 'Kembali ke Beranda';

  const quickMenuBadges: Record<string, number> = {
    approvals: pendingRequests.length,
    unabsented: unabsentedTeachers.length,
    complaints: pendingComplaintsCount,
  };

  const kepsekName = user?.full_name || 'Kepala Sekolah';

  return (
    <div className="min-h-dvh bg-[#F8FAFC] text-[#0F172A] pb-28 md:pb-12">
      {/* ── TOP HEADER IDENTIK GURU ─────────────────────────────────────── */}
      <GuruDashboardHeader
        greeting={getTimeBasedGreeting()}
        userName={kepsekName}
        avatarUrl={user?.avatar_url}
        role={user?.role || 'KEPSEK'}
        institutionName={settings.institution_name || 'Portal Smart Absensi Guru'}
        dateLabel={new Date().toLocaleDateString('id-ID', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })}
        unreadCount={unreadNotificationsCount}
        isDualRoleUser={Boolean(onSwitchToGuruView)}
        roleModeLabel="Mode Kepsek"
        onSwitchRoleMode={onSwitchToGuruView}
        onOpenNotifications={() => {
          if (activeTab !== 'NOTIFIKASI') {
            setNotifReturnTab(activeTab);
          }
          setActiveTab('NOTIFIKASI');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* ── NAVIGASI DESKTOP / TABLET (MD+) ─────────────────────────────── */}
      <GuruDesktopNavBar
        activeTab={activeTab}
        labels={KEPSEK_NAV_LABELS}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'BERANDA') setBerandaLayer('HOME');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onPressAbsen={handleOpenAttendanceChoice}
        isAttendanceBlockedHoliday={isAttendanceBlockedHoliday}
        holidayBlockReason={isTodayOff.reason}
      />

      {/* ── MAIN VIEWPORT CONTAINER (IDENTIK GURU) ───────────────────────── */}
      <main className="w-full max-w-120 md:max-w-3xl mx-auto px-4 md:px-6 pt-4 space-y-5">
        {/* ── TAB 1: BERANDA UTAMA KEPSEK ───────────────────────────────── */}
        {activeTab === 'BERANDA' && berandaLayer === 'HOME' && (
          <>
            {/* 1. Hero Card Solid #0D5C46 */}
            <GuruAttendanceHeroCard
              statusVariant={heroCardProps.statusVariant}
              statusHeadline={heroCardProps.statusHeadline}
              scheduleHint={heroCardProps.scheduleHint}
              currentTimeLabel={heroCardProps.currentTimeLabel}
              isOnline={isOnline}
              gpsStatus={gpsHealth.status}
              gpsText={gpsHealth.text}
              monthlyPoints={kepsekBiometricGate.effectiveMonthlyPoints}
              thirdActionLabel="Izin Guru"
              thirdActionBadge={pendingRequests.length}
              onScanQr={handleOpenScannerClick}
              onBiometric={handleOpenBiometricModal}
              isBiometricLocked={!kepsekBiometricGate.isUnlocked}
              biometricCurrentPoints={kepsekBiometricGate.effectiveMonthlyPoints}
              biometricRequiredPoints={kepsekBiometricGate.requiredPoints}
              isAttendanceBlockedHoliday={isAttendanceBlockedHoliday}
              holidayBlockReason={isTodayOff.reason}
              isHolidayAttendanceOpen={isTodayOff.isHolidayAttendanceOpen}
              holidayOpenName={isTodayOff.holidayName}
              onLeave={() => {
                setMonitoringSubTab('APPROVALS');
                setActiveTab('RIWAYAT');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenLocation={() => setIsLocationModalOpen(true)}
              onOpenTeacherBoard={() => setIsTeacherBoardOpen(true)}
            />

            {/* 1.5 Kotak Perhatian Langsung Izin Guru (tampil otomatis bila ada yang menunggu keputusan) */}
            <KepsekPendingLeaveSpotlight
              pendingRequests={pendingRequests}
              teachers={teachers}
              onRefreshLeaves={fetchPendingRequests}
              onOpenAllApprovals={() => {
                setMonitoringSubTab('APPROVALS');
                setActiveTab('RIWAYAT');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />

            {/* 1.6 Strip Prakiraan Cuaca Area Sekolah */}
            <SchoolWeatherStrip />

            {/* 2. Kisi 8 Layanan Utama Kepsek (4x2 Gaya Gojek Identik Guru) */}
            <GuruQuickMenuGrid
              menuIds={KEPSEK_QUICK_MENU_IDS}
              title="Layanan Utama"
              rightActionLabel="Semua Fitur"
              oralAssignmentsCount={kepsekOralAssignments.length}
              badgeCounts={quickMenuBadges}
              labelOverrides={{ approvals: 'Izin Guru', broadcast: 'Pengumuman' }}
              onSelectMenu={handleQuickMenuSelect}
              onOpenCustomize={() => openBerandaLayer('ALL_FEATURES', 'HOME')}
            />

            {/* 3. Ringkasan Kehadiran Sekolah + Apresiasi Juara 1 */}
            <KepsekSchoolSummaryCard
              summary={schoolSummary}
              pendingApprovalCount={pendingRequests.length}
              dataSyncStatus={dataSyncStatus}
              lastSyncedTime={lastSyncedTime}
              isSyncing={isSyncing}
              onRefreshSync={handleManualRefresh}
              onOpenAnalytics={() => {
                setMonitoringSubTab('ANALYTICS');
                setActiveTab('RIWAYAT');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenUnabsented={() => {
                setMonitoringSubTab('UNABSENTED');
                setActiveTab('RIWAYAT');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenApprovals={() => {
                setMonitoringSubTab('APPROVALS');
                setActiveTab('RIWAYAT');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              championTeacher={championTeacher}
              activePeriodMonthYear={activePeriodMonthYear}
              savedChampionReward={savedChampionReward}
              onOpenRewardModal={() => setIsRewardModalOpen(true)}
              onOpenCertificateModal={() => setIsCertificateModalOpen(true)}
            />

            {/* 4. Peringkat Poin Kedisiplinan Top 3 */}
            <GuruTopRankWidget
              leaderboardResult={disciplineLeaderboard}
              registeredTeachers={teachers}
              onOpenLeaderboard={() => setIsLeaderboardModalOpen(true)}
            />

            {/* 5. Koordinator Prioritas 1-Banner */}
            {activePriorityBannerNode}
          </>
        )}

        {/* ── SUB-LAYER: SEMUA FITUR KEPALA SEKOLAH ─────────────────────── */}
        {activeTab === 'BERANDA' && berandaLayer === 'ALL_FEATURES' && (
          <section className="space-y-4">
            {renderBackTopBar('Semua Layanan', 'Kembali ke Beranda')}

            <div className="bg-[#0D5C46] rounded-2xl p-4 sm:p-5 text-white flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">Semua Menu Kepala Sekolah</h2>
                <p className="text-xs text-emerald-100 mt-0.5 font-medium">
                  Kendali monitoring, persetujuan izin, akademik, dan evaluasi sekolah
                </p>
              </div>
              <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <SagaMoreAppsIcon tone="dark" className="w-6 h-6" />
              </div>
            </div>

            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 space-y-6">
              {/* Kategori 1: Monitoring & Pimpinan */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider px-0.5">
                  Monitoring &amp; Keputusan
                </h3>
                <div className="grid grid-cols-4 gap-y-4 gap-x-2">
                  {[
                    { id: 'approvals', label: 'Izin Guru', icon: <SagaLeavePermitIcon className="w-8 h-8" />, badge: pendingRequests.length },
                    { id: 'unabsented', label: 'Belum Absen', icon: <SagaClockStatusIcon className="w-8 h-8" />, badge: unabsentedTeachers.length },
                    { id: 'monitoring', label: 'Statistik', icon: <SagaHistoryIcon className="w-8 h-8" /> },
                    { id: 'complaints', label: 'Aspirasi', icon: <SagaAspirationIcon className="w-8 h-8" />, badge: pendingComplaintsCount },
                    { id: 'broadcast', label: 'Broadcast', icon: <SagaBellIcon className="w-8 h-8" /> },
                    { id: 'survey_hasil', label: 'Suara Guru', icon: <SagaAspirationIcon className="w-8 h-8" /> },
                    { id: 'kepsek_reward', label: 'Juara 1 AI', icon: <SagaMedalRankIcon rank={1} className="w-8 h-8" /> },
                    { id: 'teachers', label: 'Data Guru', icon: <SagaStudentsIcon className="w-8 h-8" /> },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleQuickMenuSelect(item.id)}
                      className="group flex flex-col items-center justify-start text-center cursor-pointer p-1 min-w-0"
                    >
                      <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-white border border-slate-200 shadow-2xs flex items-center justify-center group-active:scale-95 transition-transform shrink-0 relative">
                        {item.icon}
                        {item.badge !== undefined && item.badge > 0 && (
                          <span className="absolute -top-1 -right-1 min-w-4.5 h-4.5 px-1 text-[9px] font-bold bg-[#DC2626] text-white rounded-full ring-2 ring-white flex items-center justify-center">
                            {item.badge > 99 ? '99+' : item.badge}
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-semibold text-[#0F172A] mt-1.5 leading-tight text-center line-clamp-2 w-full">
                        {item.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Kategori 2: Akademik, Sarpras & Inovasi */}
              <div className="space-y-3 pt-4 border-t border-slate-100">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider px-0.5">
                  Akademik &amp; Sekolah
                </h3>
                <div className="grid grid-cols-4 gap-y-4 gap-x-2">
                  {[
                    { id: 'oral_exam', label: 'Ujian Lisan', icon: <SagaOralExamIcon className="w-8 h-8" /> },
                    { id: 'question_correction', label: 'Koreksi Nilai', icon: <SagaGradingIcon className="w-8 h-8" /> },
                    { id: 'sarpras', label: 'Sarpras', icon: <SagaSarprasIcon className="w-8 h-8" /> },
                    { id: 'bimtek', label: 'Bimtek', icon: <SagaBimtekIcon className="w-8 h-8" /> },
                    { id: 'homeroom_plan', label: 'Wali Kelas', icon: <SagaHomeroomIcon className="w-8 h-8" /> },
                    { id: 'student_room', label: 'Ruang Murid', icon: <SagaGamePidIcon className="w-8 h-8" /> },
                    { id: 'counseling_bk', label: 'Catatan BK', icon: <SagaCounselingIcon className="w-8 h-8" /> },
                    { id: 'notulen', label: 'Notulen', icon: <SagaNotulenIcon className="w-8 h-8" /> },
                    { id: 'game_pid', label: 'Game PID', icon: <SagaGamePidIcon className="w-8 h-8" /> },
                    { id: 'poster_qr', label: 'Poster QR', icon: <SagaPrinterIcon className="w-8 h-8" /> },
                    ...(isDevTestModeEnabled()
                      ? [{ id: 'dev_test', label: 'Mode Tes', icon: <SagaDeviceShieldIcon className="w-8 h-8" /> }]
                      : []),
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleQuickMenuSelect(item.id)}
                      className="group flex flex-col items-center justify-start text-center cursor-pointer p-1 min-w-0"
                    >
                      <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-white border border-slate-200 shadow-2xs flex items-center justify-center group-active:scale-95 transition-transform shrink-0">
                        {item.icon}
                      </div>
                      <span className="text-xs font-semibold text-[#0F172A] mt-1.5 leading-tight text-center line-clamp-2 w-full">
                        {item.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Kategori 3: Presensi & Pengaturan Pribadi */}
              <div className="space-y-3 pt-4 border-t border-slate-100">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider px-0.5">
                  Presensi &amp; Akun Saya
                </h3>
                <div className="grid grid-cols-4 gap-y-4 gap-x-2">
                  <button
                    type="button"
                    onClick={handleOpenScannerClick}
                    className="group flex flex-col items-center justify-start text-center cursor-pointer p-1 min-w-0"
                  >
                    <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-white border border-slate-200 shadow-2xs flex items-center justify-center group-active:scale-95 transition-transform shrink-0">
                      <SagaScanQrIcon className="w-8 h-8" />
                    </div>
                    <span className="text-xs font-semibold text-[#0F172A] mt-1.5 leading-tight text-center line-clamp-2 w-full">
                      Scan QR
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenBiometricModal}
                    className="group flex flex-col items-center justify-start text-center cursor-pointer p-1 min-w-0"
                    title={
                      kepsekBiometricGate.isUnlocked
                        ? 'Presensi Cepat Sidik Jari HP'
                        : `Sidik Jari terkunci (${kepsekBiometricGate.currentPoints}/${kepsekBiometricGate.requiredPoints} poin bulan ini)`
                    }
                  >
                    <div
                      className={`relative w-13 h-13 sm:w-14 sm:h-14 rounded-2xl border shadow-2xs flex items-center justify-center group-active:scale-95 transition-transform shrink-0 ${
                        kepsekBiometricGate.isUnlocked
                          ? 'bg-white border-slate-200'
                          : 'bg-slate-100 border-amber-200'
                      }`}
                    >
                      <SagaFingerprintIcon
                        className={`w-8 h-8 ${kepsekBiometricGate.isUnlocked ? '' : 'opacity-45 grayscale'}`}
                      />
                      {!kepsekBiometricGate.isUnlocked && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-amber-500 text-white flex items-center justify-center shadow-xs border-2 border-white"
                        >
                          <Lock className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-semibold text-[#0F172A] mt-1.5 leading-tight text-center line-clamp-2 w-full">
                      {kepsekBiometricGate.isUnlocked
                        ? 'Sidik Jari'
                        : `Terkunci (${kepsekBiometricGate.currentPoints}/${kepsekBiometricGate.requiredPoints})`}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsTeacherBoardOpen(true)}
                    className="group flex flex-col items-center justify-start text-center cursor-pointer p-1 min-w-0"
                  >
                    <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-white border border-slate-200 shadow-2xs flex items-center justify-center group-active:scale-95 transition-transform shrink-0">
                      <SagaHistoryIcon className="w-8 h-8" />
                    </div>
                    <span className="text-xs font-semibold text-[#0F172A] mt-1.5 leading-tight text-center line-clamp-2 w-full">
                      Papan Guru
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openBerandaLayer('ABOUT', 'ALL_FEATURES')}
                    className="group flex flex-col items-center justify-start text-center cursor-pointer p-1 min-w-0"
                  >
                    <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-white border border-slate-200 shadow-2xs flex items-center justify-center group-active:scale-95 transition-transform shrink-0">
                      <SagaInfoCircleIcon className="w-8 h-8" />
                    </div>
                    <span className="text-xs font-semibold text-[#0F172A] mt-1.5 leading-tight text-center line-clamp-2 w-full">
                      Tentang
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ── SUB-LAYERS: DEDICATED FULL VIEWS (NON-POPUP) ──────────────── */}
        {activeTab === 'BERANDA' && berandaLayer === 'ORAL_EXAM' && (
          <React.Suspense
            fallback={
              <div className="p-6 bg-white rounded-2xl border border-slate-200 text-center text-xs font-semibold text-slate-500">
                Memuat Penilaian &amp; Rekap Ujian Lisan...
              </div>
            }
          >
            <OralExamAssessmentModal
              isOpen={true}
              displayMode="page"
              onClose={handleCloseSubLayer}
              roleMode="KEPSEK"
            />
          </React.Suspense>
        )}

        {activeTab === 'BERANDA' && berandaLayer === 'TEACHERS' && (
          <section className="space-y-4">
            {renderBackTopBar('Direktori Guru & Staf', subLayerBackText)}
            <TeacherManagementTable
              teachers={teachers}
              onTeachersChange={handleTeachersChange}
              isReadOnly={true}
              syncStatus={
                dataSyncStatus === 'LIVE'
                  ? 'LIVE_SERVER'
                  : dataSyncStatus === 'OFFLINE_CACHED'
                  ? 'OFFLINE_CACHE'
                  : 'ERROR_FALLBACK'
              }
            />
          </section>
        )}

        {activeTab === 'BERANDA' && berandaLayer === 'COMPLAINTS' && (
          <section className="space-y-4">
            {renderBackTopBar('Kotak Aspirasi Guru', subLayerBackText)}
            <AnonymousComplaintManagement role="KEPSEK" />
          </section>
        )}

        {activeTab === 'BERANDA' && berandaLayer === 'ANNOUNCEMENT' && (
          <section className="space-y-4">
            {renderBackTopBar('Broadcast Pengumuman', subLayerBackText)}
            <BroadcastAnnouncementView
              user={user}
              token={token}
              role="KEPSEK"
              onBackToDashboard={handleCloseSubLayer}
            />
          </section>
        )}

        {activeTab === 'BERANDA' && berandaLayer === 'SARPRAS' && (
          <section className="space-y-4">
            {renderBackTopBar('Inventaris Sarpras', subLayerBackText)}
            <SarprasExecutiveView
              currentUser={user}
              onBackToDashboard={handleCloseSubLayer}
            />
          </section>
        )}

        {activeTab === 'BERANDA' && berandaLayer === 'NOTULEN' && (
          <MeetingMinutesView
            currentUser={user}
            onBack={handleCloseSubLayer}
          />
        )}

        {activeTab === 'BERANDA' && berandaLayer === 'SURVEY_RESEARCH' && (
          <div className="fixed inset-0 z-50 bg-[#F4F6F8] overflow-y-auto">
            <SurveyAnalyticsView
              onBack={handleCloseSubLayer}
              backLabel={subLayerBackText}
              layoutMode="mobile"
            />
          </div>
        )}

        {activeTab === 'BERANDA' && berandaLayer === 'SWOT_SURVEY' && (
          <TeacherSwotView
            currentUser={user}
            onBack={handleCloseSubLayer}
          />
        )}

        {activeTab === 'BERANDA' && berandaLayer === 'BIMTEK' && (
          <BimtekManagementView
            currentUser={user}
            onBack={handleCloseSubLayer}
            initialTab="ALL_TEACHERS"
          />
        )}

        {activeTab === 'BERANDA' && berandaLayer === 'COUNSELING_BK' && (
          <CounselingManagementView
            currentUser={user || { id: 'kepsek', full_name: 'Kepala Sekolah', role: 'KEPSEK' }}
            onBack={handleCloseSubLayer}
          />
        )}

        {activeTab === 'BERANDA' && berandaLayer === 'GAME_PID' && (
          <GamePidView
            onBack={handleCloseSubLayer}
            backLabel={subLayerBackText}
            user={user}
          />
        )}

        {activeTab === 'BERANDA' && berandaLayer === 'ABOUT' && (
          <AboutAppView
            onBack={handleCloseSubLayer}
            backLabel={subLayerBackText}
            role="KEPSEK"
          />
        )}

        {activeTab === 'BERANDA' && berandaLayer === 'DEV_TEST' && (
          <DevTestPage onBackToDashboard={handleCloseSubLayer} />
        )}

        {/* ── TAB 2: PANTAU / MONITORING (IDENTIK POLA RIWAYAT GURU) ──────── */}
        {activeTab === 'RIWAYAT' && (
          <KepsekMonitoringView
            subTab={monitoringSubTab}
            onChangeSubTab={setMonitoringSubTab}
            teachers={teachers}
            attendanceRecords={attendanceRecords}
            pendingRequests={pendingRequests}
            allLeaves={allLeaves}
            holidays={holidays}
            settings={settings}
            todayAttendance={todayAttendance}
            myAttendanceHistory={myAttendanceHistory}
            isLoadingMyAttendance={isLoadingMyAttendance}
            dataSyncStatus={dataSyncStatus}
            lastSyncedTime={lastSyncedTime}
            isSyncing={isSyncing}
            attendanceSyncStatus={attendanceSyncStatus}
            unabsentedCount={unabsentedTeachers.length}
            unabsentedFilterScope={unabsentedFilterScope}
            onChangeUnabsentedFilter={setUnabsentedFilterScope}
            displayedUnabsentedList={displayedUnabsentedList}
            historicalUnabsentedCount={historicalUnabsented.length}
            historicalPastCount={historicalPastOnly.length}
            historicalAlfaCount={historicalAlfaOnly.length}
            onManualRefresh={handleManualRefresh}
            onRefreshLeaves={fetchPendingRequests}
            onOpenScanner={handleOpenScannerClick}
            onOpenBiometric={handleOpenBiometricModal}
            biometricGate={kepsekBiometricGate}
            onOpenLocation={() => setIsLocationModalOpen(true)}
            onOpenTeachers={() => openBerandaLayer('TEACHERS', 'RIWAYAT')}
            onOpenSurveyAnalytics={() => openBerandaLayer('SURVEY_RESEARCH', 'RIWAYAT')}
          />
        )}

        {/* ── TAB 3: KELOLA / MANAJEMEN KEPSEK (IDENTIK POLA ADMIN HUB GURU) */}
        {activeTab === 'ADMIN' && (
          <KepsekAdminHubTabView
            pendingApprovalsCount={pendingRequests.length}
            unabsentedCount={unabsentedTeachers.length}
            pendingComplaintsCount={pendingComplaintsCount}
            oralExamBadgeText={oralPeriodBadge}
            oralExamSubtitle={oralSubtitle}
            totalTeachersCount={teachers.length}
            championTeacherName={championTeacher?.name}
            championPoints={championTeacher?.totalPoints}
            showDevTest={isDevTestModeEnabled()}
            onOpenApprovals={() => {
              setMonitoringSubTab('APPROVALS');
              setActiveTab('RIWAYAT');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenUnabsented={() => {
              setMonitoringSubTab('UNABSENTED');
              setActiveTab('RIWAYAT');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenAnalytics={() => {
              setMonitoringSubTab('ANALYTICS');
              setActiveTab('RIWAYAT');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenComplaints={() => openBerandaLayer('COMPLAINTS', 'ADMIN')}
            onOpenBroadcast={() => openBerandaLayer('ANNOUNCEMENT', 'ADMIN')}
            onOpenSurveyAnalytics={() => openBerandaLayer('SURVEY_RESEARCH', 'ADMIN')}
            onOpenSwotSurvey={() => openBerandaLayer('SWOT_SURVEY', 'ADMIN')}
            onOpenOralExam={() => openBerandaLayer('ORAL_EXAM', 'ADMIN')}
            onOpenQuestionCorrection={() => setIsQuestionCorrectionOpen(true)}
            onOpenTeachers={() => openBerandaLayer('TEACHERS', 'ADMIN')}
            onOpenSarpras={() => openBerandaLayer('SARPRAS', 'ADMIN')}
            onOpenBimtek={() => openBerandaLayer('BIMTEK', 'ADMIN')}
            onOpenHomeroom={() => setIsHomeroomModalOpen(true)}
            onOpenStudentRoom={() => setIsStudentRoomModalOpen(true)}
            onOpenCounseling={() => openBerandaLayer('COUNSELING_BK', 'ADMIN')}
            onOpenNotulen={() => openBerandaLayer('NOTULEN', 'ADMIN')}
            onOpenGamePid={() => openBerandaLayer('GAME_PID', 'ADMIN')}
            onOpenQrGenerator={() => setIsQrGeneratorOpen(true)}
            onOpenPresentation3D={() => setIsPresentationModalOpen(true)}
            onOpenTeacherBoard={() => setIsTeacherBoardOpen(true)}
            onOpenLocation={() => setIsLocationModalOpen(true)}
            onOpenMyAttendance={() => {
              setMonitoringSubTab('MY_ATTENDANCE');
              setActiveTab('RIWAYAT');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenLeaderboard={() => setIsLeaderboardModalOpen(true)}
            onOpenRewardModal={() => setIsRewardModalOpen(true)}
            onOpenDevTest={() => openBerandaLayer('DEV_TEST', 'ADMIN')}
          />
        )}

        {/* ── TAB 4: NOTIFIKASI (IDENTIK DENGAN GURU) ────────────────────── */}
        {activeTab === 'NOTIFIKASI' && (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2 bg-white p-3.5 rounded-2xl border border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setActiveTab(notifReturnTab);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="min-h-11 inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-bold text-[#0F172A] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Kembali</span>
              </button>
              <span className="text-xs font-semibold text-slate-500">
                {unreadNotificationsCount > 0
                  ? `${unreadNotificationsCount} belum dibaca`
                  : 'Semua terbaca'}
              </span>
            </div>

            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                    <SagaBellIcon className="w-5 h-5 text-[#0D5C46]" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-bold text-[#0F172A] text-base">Notifikasi &amp; Pengumuman</h2>
                    <p className="text-xs text-slate-500 font-medium">
                      {unreadNotificationsCount} belum dibaca
                    </p>
                  </div>
                </div>
                {unreadNotificationsCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllNotificationsRead}
                    className="min-h-11 px-3 rounded-xl text-xs font-bold text-[#0D5C46] hover:bg-emerald-50 cursor-pointer shrink-0"
                  >
                    Tandai Dibaca
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                {notifications.length === 0 ? (
                  <EmptyState
                    icon={<SagaEmptyListIllustration className="w-12 h-12" />}
                    title="Tidak Ada Notifikasi"
                    description="Semua pengumuman resmi dan pemberitahuan pimpinan tampil di sini."
                  />
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      onClick={() => {
                        handleMarkSingleNotificationRead(n);
                        if (isLeaveRelatedNotification(n)) {
                          setMonitoringSubTab('APPROVALS');
                          setActiveTab('RIWAYAT');
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }
                      }}
                      className={`p-3.5 sm:p-4 rounded-xl border text-xs space-y-1.5 transition-colors cursor-pointer ${
                        !n.is_read
                          ? 'bg-emerald-50 border-emerald-300 hover:border-[#0D5C46]'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-bold text-[#0F172A] text-xs sm:text-sm truncate">
                          {n.title}
                        </h3>
                        {!n.is_read && (
                          <span className="w-2.5 h-2.5 rounded-full shrink-0 bg-[#0D5C46]" />
                        )}
                      </div>
                      <p className="text-xs text-slate-600 font-medium leading-relaxed">
                        {n.message}
                      </p>
                      <span className="text-[11px] text-slate-500 font-mono block pt-0.5">
                        {n.created_at ? new Date(n.created_at).toLocaleDateString('id-ID') : 'Hari ini'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        )}

        {/* ── TAB 5: AKUN (IDENTIK GURU) ────────────────────────────────── */}
        {activeTab === 'AKUN' && (
          <section className="space-y-4">
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-4">
              {/* Avatar + Nama + Verified Badge */}
              <div className="text-center space-y-2 pb-4 border-b border-slate-100">
                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-emerald-50 text-[#0D5C46] font-bold text-3xl flex items-center justify-center mx-auto border-2 border-emerald-200 overflow-hidden shrink-0">
                  {user?.avatar_url && !kepsekImgError ? (
                    <img
                      src={user.avatar_url}
                      alt={kepsekName}
                      onError={() => setKepsekImgError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>{kepsekName.charAt(0).toUpperCase()}</span>
                  )}
                </div>

                <div>
                  <h2 className="font-bold text-[#0F172A] text-base sm:text-lg inline-flex items-center gap-1.5 justify-center">
                    <span>{kepsekName}</span>
                    <VerifiedBadge role={user?.role || 'KEPSEK'} size="sm" />
                  </h2>
                  <p className="text-xs text-slate-600 font-medium">
                    {user?.position || 'Kepala Sekolah'}
                  </p>
                  <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 font-bold text-xs">
                    <SagaMedalRankIcon rank={1} className="w-4 h-4 shrink-0" />
                    <span>Akses Pimpinan Sekolah</span>
                  </div>
                </div>
              </div>

              {/* Dual-Role Switcher Card */}
              {onSwitchToGuruView && (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0">
                        <SagaRoleSwitchIcon className="w-5 h-5 text-[#0D5C46]" />
                      </div>
                      <div>
                        <h3 className="font-bold text-xs sm:text-sm text-[#0F172A]">Akses Peran Ganda</h3>
                        <p className="text-xs text-slate-600">
                          Sedang aktif: <strong className="text-[#0D5C46]">Mode Kepala Sekolah</strong>
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#0D5C46] border border-emerald-200 shrink-0">
                      Dual-Role
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Anda dapat beralih kapan saja antara tampilan Monitoring Kepala Sekolah dan Mode Guru Pendidik.
                  </p>
                  <button
                    type="button"
                    onClick={onSwitchToGuruView}
                    className="w-full min-h-12 py-2.5 px-4 bg-[#0D5C46] hover:bg-[#094736] text-white font-bold rounded-xl text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <SagaRoleSwitchIcon tone="dark" className="w-4 h-4 shrink-0" />
                    <span>Beralih ke Mode Guru Pendidik</span>
                  </button>
                </div>
              )}

              {/* Device Binding Status */}
              {(() => {
                const display = resolveDeviceBindingDisplay(deviceBindingStatus, deviceUUID);
                return (
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between text-xs gap-2">
                      <span className="font-bold text-[#0F172A] text-xs sm:text-sm flex items-center gap-2">
                        <SagaDeviceShieldIcon className="w-5 h-5 shrink-0" />
                        <span>Keamanan Perangkat (1 Akun = 1 HP)</span>
                      </span>
                      <span className={`px-2.5 py-0.5 text-[11px] font-bold rounded-full border shrink-0 ${display.badgeClassName}`}>
                        {display.badgeText}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 font-medium leading-relaxed bg-white p-3 rounded-xl border border-slate-200">
                      {deviceBindingStatus.message}
                    </p>
                    {display.desktopSiteWarning && (
                      <p className="text-xs text-amber-900 font-semibold leading-relaxed bg-amber-50 p-3 rounded-xl border border-amber-200">
                        {display.desktopSiteWarning}
                      </p>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-600 bg-white/70 p-2.5 rounded-xl border border-slate-200/80">
                      <div className="truncate">
                        Perangkat Saat Ini: <strong className="text-slate-900">{display.currentDeviceLabel}</strong>
                      </div>
                      <div className="truncate sm:text-right">
                        HP Terdaftar: <strong className="text-slate-900">{display.registeredDeviceLabel}</strong>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Akumulasi Poin Bulanan & Penukaran Sidik Jari */}
              {user?.id && (
                <AccountPointAccumulationCard
                  userId={user.id}
                  token={token || undefined}
                  gate={kepsekBiometricGate}
                  onOpenBiometric={handleOpenBiometricModal}
                />
              )}

              {/* Biometric Fingerprint HP */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between text-xs gap-2">
                  <span className="font-bold text-[#0F172A] text-xs sm:text-sm flex items-center gap-2">
                    <SagaFingerprintIcon className="w-5 h-5 text-[#0D5C46] shrink-0" />
                    <span>Sidik Jari HP (Biometrik)</span>
                  </span>
                  <span
                    className={`px-2.5 py-0.5 text-[11px] font-bold rounded-full border shrink-0 inline-flex items-center gap-1 ${
                      !kepsekBiometricGate.isUnlocked
                        ? 'bg-amber-50 text-amber-900 border-amber-300'
                        : isBioEnrolled
                          ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                          : 'bg-slate-200 text-slate-700 border-slate-300'
                    }`}
                  >
                    {!kepsekBiometricGate.isUnlocked && <Lock className="w-3.5 h-3.5 shrink-0" />}
                    <span>
                      {!kepsekBiometricGate.isUnlocked
                        ? `TERKUNCI (${kepsekBiometricGate.currentPoints}/${kepsekBiometricGate.requiredPoints} POIN)`
                        : isBioEnrolled
                          ? 'TERDAFTAR'
                          : 'BELUM TERDAFTAR'}
                    </span>
                  </span>
                </div>
                {!kepsekBiometricGate.isUnlocked && (
                  <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-2.5 font-medium leading-relaxed">
                    {kepsekBiometricGate.lockReason}
                  </p>
                )}
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleOpenBiometricModal}
                    className={`min-h-11 px-3.5 font-bold text-xs rounded-xl transition-colors cursor-pointer flex items-center gap-1.5 ${
                      kepsekBiometricGate.isUnlocked
                        ? 'bg-[#0D5C46] hover:bg-[#094736] text-white'
                        : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300'
                    }`}
                  >
                    {kepsekBiometricGate.isUnlocked ? (
                      <SagaFingerprintIcon tone="dark" className="w-4 h-4 shrink-0" />
                    ) : (
                      <Lock className="w-4 h-4 shrink-0 text-amber-700" />
                    )}
                    <span>
                      {!kepsekBiometricGate.isUnlocked
                        ? `Terkunci (${kepsekBiometricGate.currentPoints}/${kepsekBiometricGate.requiredPoints} Poin)`
                        : isBioEnrolled
                          ? 'Uji Coba Sidik Jari'
                          : 'Daftarkan Sidik Jari'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Preferensi Notifikasi & Suara */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <SagaBellIcon className="w-5 h-5 shrink-0 text-[#0D5C46]" />
                    <div>
                      <h3 className="font-bold text-xs sm:text-sm text-[#0F172A]">Notifikasi &amp; Alarm Presensi</h3>
                      <p className="text-xs text-slate-600">Atur pengingat suara dan notifikasi perangkat</p>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPreferencesModalOpen(true)}
                  className="w-full min-h-11 py-2.5 px-4 bg-white hover:bg-slate-100 text-[#0F172A] border border-slate-300 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <SagaBellIcon className="w-4 h-4 shrink-0" />
                  <span>Buka Preferensi Notifikasi</span>
                </button>
              </div>

              {/* Voice Announcement Customization */}
              <VoiceSettingsCard
                teacherName={kepsekName}
                institutionName={settings.institution_name}
              />

              {/* Unduh Aplikasi */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <SagaAppDownloadIcon className="w-5 h-5 shrink-0" />
                  <div>
                    <h3 className="font-bold text-xs sm:text-sm text-[#0F172A]">Unduh Aplikasi SAGA</h3>
                    <p className="text-xs text-slate-600">Versi Android APK &amp; Windows PC (.exe)</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('smart_absensi_open_app_install'))}
                  className="w-full min-h-11 py-2.5 px-4 bg-white hover:bg-slate-100 text-[#0F172A] border border-slate-300 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <SagaAppDownloadIcon className="w-4 h-4 shrink-0" />
                  <span>Pasang atau Unduh Aplikasi</span>
                </button>
              </div>

              {/* Suara Guru & Solusi Sekolah */}
              <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <SagaAspirationIcon className="w-5 h-5 shrink-0" />
                    <span className="font-bold text-xs sm:text-sm text-[#0F172A]">Suara Guru &amp; Solusi Sekolah</span>
                  </div>
                  <span className="text-[11px] font-bold text-[#0D5C46] bg-emerald-100 px-2.5 py-0.5 rounded-full shrink-0">
                    100% Anonim
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => openBerandaLayer('SURVEY_RESEARCH', 'AKUN')}
                  className="w-full min-h-11 py-2.5 px-4 bg-[#0D5C46] hover:bg-[#094736] text-white text-xs sm:text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <SagaAspirationIcon tone="dark" className="w-4 h-4 shrink-0" />
                  <span>Buka Suara Guru &amp; Solusi Sekolah</span>
                </button>
              </div>

              {/* Tentang Aplikasi */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <SagaInfoCircleIcon className="w-5 h-5 shrink-0" />
                    <span className="font-bold text-xs sm:text-sm text-[#0F172A]">Tentang Aplikasi &amp; Pengembang</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openBerandaLayer('ABOUT', 'AKUN')}
                  className="w-full min-h-11 py-2.5 px-4 bg-white hover:bg-slate-100 text-[#0F172A] border border-slate-300 text-xs sm:text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <SagaInfoCircleIcon className="w-4 h-4 shrink-0" />
                  <span>Lihat Informasi Pengembang</span>
                </button>
              </div>

              {/* Ubah PIN & Logout */}
              <div className="space-y-2.5 pt-1">
                <Button
                  variant="secondary"
                  onClick={() => setIsChangePinOpen(true)}
                  leftIcon={<SagaKeyPinIcon className="w-4 h-4 text-[#0F172A]" />}
                  className="w-full text-xs sm:text-sm font-bold py-3 flex items-center justify-center gap-2 cursor-pointer rounded-xl min-h-12"
                >
                  Ubah PIN Keamanan 6-Digit
                </Button>

                <Button
                  variant="danger"
                  onClick={logout}
                  leftIcon={<SagaLogoutDoorIcon tone="dark" className="w-4 h-4" />}
                  className="w-full text-xs sm:text-sm font-bold py-3 flex items-center justify-center gap-2 cursor-pointer rounded-xl min-h-12"
                >
                  Keluar dari Akun
                </Button>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* ── MOBILE BOTTOM NAVIGATION DOCK (5-SLOT SUPER-APP IDENTIK GURU) ── */}
      <GuruBottomNavBar
        activeTab={activeTab}
        labels={KEPSEK_NAV_LABELS}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'BERANDA') setBerandaLayer('HOME');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onPressAbsen={handleOpenAttendanceChoice}
        isAttendanceBlockedHoliday={isAttendanceBlockedHoliday}
        holidayBlockReason={isTodayOff.reason}
      />

      {/* ── MODALS ──────────────────────────────────────────────────────── */}
      <Modal
        isOpen={isChangePinOpen}
        onClose={() => setIsChangePinOpen(false)}
        title="Ubah PIN Keamanan 6-Digit"
      >
        <form onSubmit={handleChangePinSubmit} className="space-y-4 py-1">
          <Input
            label="PIN Baru (6 Angka)"
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={newPin}
            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
            placeholder="Masukkan 6 digit angka"
            required
          />
          <Input
            label="Konfirmasi PIN Baru"
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={confirmPin}
            onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
            placeholder="Ulangi 6 digit angka"
            required
          />
          <div className="flex gap-2.5 pt-2">
            <Button
              variant="secondary"
              type="button"
              onClick={() => setIsChangePinOpen(false)}
              disabled={isChangingPin}
              className="flex-1 min-h-11"
            >
              Batal
            </Button>
            <Button
              variant="primary"
              type="submit"
              isLoading={isChangingPin}
              className="flex-1 min-h-11"
            >
              Simpan PIN
            </Button>
          </div>
        </form>
      </Modal>

      <AttendanceMethodChoiceModal
        isOpen={isAttendanceChoiceModalOpen}
        onClose={() => setIsAttendanceChoiceModalOpen(false)}
        onSelectBiometric={handleOpenBiometricModal}
        onSelectQrScan={handleOpenScannerClick}
        biometricGate={kepsekBiometricGate}
      />

      <AttendancePermissionBlockedModal
        isOpen={isPermissionBlockedModalOpen}
        onClose={() => setIsPermissionBlockedModalOpen(false)}
        requiresCamera={permissionBlockedRequiresCamera}
        onPermissionsSatisfied={() => {
          const action = pendingAttendanceActionRef.current;
          pendingAttendanceActionRef.current = null;
          action?.();
        }}
      />

      {user && (
        <BiometricAttendanceModal
          isOpen={isBiometricModalOpen}
          onClose={() => setIsBiometricModalOpen(false)}
          settings={settings}
          user={user}
          biometricGate={kepsekBiometricGate}
          onSwitchToQR={() => {
            setIsBiometricModalOpen(false);
            handleOpenScannerClick();
          }}
          onSuccess={() => {
            setIsBioEnrolled(true);
            fetchMyAttendance();
            handleManualRefresh();
            showToast(
              'success',
              'Presensi Berhasil',
              'Absensi Sidik Jari Kepala Sekolah berhasil dicatat.'
            );
          }}
        />
      )}

      <TeacherLocationModal
        isOpen={isLocationModalOpen}
        onClose={() => setIsLocationModalOpen(false)}
        onOpenScanner={() => {
          setIsLocationModalOpen(false);
          handleOpenScannerClick();
        }}
        settings={settings}
      />

      {isTeacherBoardOpen && (
        <React.Suspense fallback={null}>
          <TeacherDailyBoardModal
            isOpen={isTeacherBoardOpen}
            onClose={() => setIsTeacherBoardOpen(false)}
          />
        </React.Suspense>
      )}

      <QRCodeGeneratorModal
        isOpen={isQrGeneratorOpen}
        onClose={() => setIsQrGeneratorOpen(false)}
      />

      <NotificationPreferencesModal
        isOpen={isPreferencesModalOpen}
        onClose={() => setIsPreferencesModalOpen(false)}
      />

      <KepsekRewardSuggestionModal
        isOpen={isRewardModalOpen}
        onClose={() => setIsRewardModalOpen(false)}
        championTeacher={championTeacher}
        periodMonthYear={activePeriodMonthYear}
        snapshotId={disciplineLeaderboard.snapshotId}
        onRewardSaved={(rewardText) => setSavedChampionReward(rewardText)}
      />

      {championTeacher && (
        <TeacherExcellenceCertificateModal
          isOpen={isCertificateModalOpen}
          onClose={() => setIsCertificateModalOpen(false)}
          user={{
            id: championTeacher.id,
            full_name: championTeacher.name,
            nip: championTeacher.nip || null,
            position: championTeacher.position || 'Pendidik Profesional',
            role: 'GURU',
            phone_number: '',
            avatar_url: championTeacher.avatar_url || null,
            is_active: true,
            created_at: '',
          }}
          periodMonthYear={activePeriodMonthYear}
          totalPoints={championTeacher.totalPoints}
          rank={1}
        />
      )}

      <TeacherDisciplineBadgeModal
        isOpen={isLeaderboardModalOpen}
        onClose={() => setIsLeaderboardModalOpen(false)}
        currentUser={user}
        isFullscreen={true}
        allRegisteredTeachers={teachers}
        allPointLogs={allTeacherPointLogs}
      />

      <PengimbasanPresentationModal
        isOpen={isPresentationModalOpen}
        onClose={() => setIsPresentationModalOpen(false)}
      />

      {user && (
        <HomeroomModal
          isOpen={isHomeroomModalOpen}
          onClose={() => setIsHomeroomModalOpen(false)}
          user={user}
          token={token || ''}
          onOpenStudentRoom={() => {
            setIsHomeroomModalOpen(false);
            setIsStudentRoomModalOpen(true);
          }}
        />
      )}

      {user && (
        <StudentRoomModal
          isOpen={isStudentRoomModalOpen}
          onClose={() => setIsStudentRoomModalOpen(false)}
          token={token || ''}
        />
      )}

      {isQuestionCorrectionOpen && user && (
        <React.Suspense fallback={null}>
          <QuestionCorrectionModal
            isOpen={isQuestionCorrectionOpen}
            onClose={() => setIsQuestionCorrectionOpen(false)}
            currentUser={user}
          />
        </React.Suspense>
      )}
    </div>
  );
};
