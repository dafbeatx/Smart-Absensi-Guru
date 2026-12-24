import { BimtekManagementView } from '../../bimtek/components/BimtekManagementView';
import { CounselingManagementView } from '../../counseling/components/CounselingManagementView';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Fingerprint, Lock } from 'lucide-react';
import {
  usePageModalBackStack,
  useTabBackNavigation,
  BACK_PRIORITIES,
} from '../../../hooks/useBackNavigation';
import { useAuthStore } from '../../../store/useAuthStore';
import { useSettingsStore } from '../../../store/useSettingsStore';
import { Button } from '../../../components/ui/Button';
import { Sidebar } from '../../../components/ui/Sidebar';
import type { SidebarItem } from '../../../components/ui/Sidebar';
import { QrCodeScanIcon } from '../../../components/ui/QrCodeScanIcon';
import { SagaSwotQuadrantIcon } from '../../../components/ui/SagaServiceIcons';
import { AcademicCalendarManagement } from '../components/AcademicCalendarManagement';
import { TeacherManagementTable } from '../components/TeacherManagementTable';
import { TeachingScheduleManagement } from '../components/TeachingScheduleManagement';
import { DutyScheduleManagement } from '../components/DutyScheduleManagement';
import { StudentManagement } from '../components/StudentManagement';
import { AttendanceCorrectionModal } from '../components/AttendanceCorrectionModal';
import { SystemSettingsForm } from '../components/SystemSettingsForm';
import { QRCodeGeneratorModal } from '../components/QRCodeGeneratorModal';
import { TeacherWebTrafficView } from '../components/TeacherWebTrafficView';
import { AttendanceReportView } from '../components/AttendanceReportView';
import { ExportReportModal } from '../../../components/dashboard/ExportReportModal';
import { DailyAttendanceTracker } from '../components/DailyAttendanceTracker';
import { PendingApprovalWidget } from '../../leave/components/PendingApprovalWidget';
import { LeaveApplicationModal } from '../../leave/components/LeaveApplicationModal';
import { LeaveRepository } from '../../../repositories/LeaveRepository';
import { ProviderFactory } from '../../../providers/provider-factory';
import { TestRunnerModal } from '../../../components/dev/TestRunnerModal';
import { TopDashboardNavbar } from '../../../components/dashboard/TopDashboardNavbar';
import { ExecutiveDashboardOverview } from '../../../components/dashboard/ExecutiveDashboardOverview';
import { AdminCommandPaletteModal } from '../../../components/dashboard/AdminCommandPaletteModal';
import { AnonymousComplaintManagement } from '../components/AnonymousComplaintManagement';
import { ComplaintRepository } from '../../../repositories/ComplaintRepository';
import { AnalyticsService } from '../../../services/analytics.service';
import { DevTestPage } from './DevTestPage';
import { SarprasExecutiveView } from '../../sarpras/components/SarprasExecutiveView';
import { SystemHealthDashboardView } from '../components/SystemHealthDashboardView';
import { isDevTestModeEnabled } from '../../../utils/dev-test.utils';
import { isDateOffDay, getTodayDateInJakarta, isAutoCheckInRecord } from '../../../utils/time.utils';
import { getSafeInitialTeacherPointLogs, readCachedPersonalPointLogs } from '../../../utils/teacher-point-seed.utils';
import { evaluateBiometricPointsGate } from '../../../utils/biometric-gate.utils';
import type { UserProfile, LeaveRequest, AttendanceRecord, SystemSettings, TeacherPointLog, HolidayRecord } from '../../../types/database.types';
import { useCrossDeviceSync } from '../../../hooks/useCrossDeviceSync';
import { useLiveAttendanceSync } from '../../../hooks/useLiveAttendanceSync';
import { CONSTANTS } from '../../../config/constants';
import { useToastStore } from '../../../store/useToastStore';
import { BiometricAttendanceModal } from '../../guru/components/BiometricAttendanceModal';
import { AccountPointAccumulationCard } from '../../guru/components/AccountPointAccumulationCard';
import { NotificationPermissionBanner } from '../../../components/dashboard/NotificationPermissionBanner';
import { NotificationService } from '../../../services/notification-permission.service';
import { PWAInstallPrompt } from '../../../components/ui/PWAInstallPrompt';
import { NotificationPreferencesModal } from '../../../components/dashboard/NotificationPreferencesModal';
import { OfflineSyncIndicator } from '../../../components/ui/OfflineSyncIndicator';
import { OfflineSyncService } from '../../../services/offline-sync.service';
import { QuestionCorrectionModal } from '../../guru/components/QuestionCorrectionModal';
import { hasRecoverableCorrectionDraft } from '../../../utils/correction-draft.utils';
import { TeacherDisciplineBadgeModal } from '../../guru/components/TeacherDisciplineBadgeModal';
import { AboutAppView } from '../../guru/components/AboutAppView';
import { GamePidView } from '../../guru/components/GamePidView';
import { WebTrafficService } from '../../../services/web-traffic.service';
import { AdministrationHubView } from '../../administration/components/AdministrationHubView';
import { SurveyAnalyticsView } from '../../survey/components/SurveyAnalyticsView';
import { StudentExamCardModal } from '../../guru/components/StudentExamCardModal';
import { ExamScheduleAndProctorModal } from '../../administration/components/ExamScheduleAndProctorModal';
import { HomeroomModal } from '../../homeroom/components/HomeroomModal';
import { StudentRoomModal } from '../../student-room/components/StudentRoomModal';
import { TeachingMaterialsModal } from '../../guru/components/TeachingMaterialsModal';
import { MeetingMinutesView } from '../../meeting-minutes/components/MeetingMinutesView';
import { TeacherSwotView } from '../../swot/components/TeacherSwotView';
import { BroadcastAnnouncementView } from '../components/BroadcastAnnouncementView';
import { PengimbasanPresentationModal } from '../../administration/components/PengimbasanPresentationModal';

const OralExamAssessmentModal = React.lazy(() =>
  import('../../administration/components/OralExamAssessmentModal').then((m) => ({
    default: m.OralExamAssessmentModal,
  }))
);

const ExamQuestionCreatorModal = React.lazy(() =>
  import('../../guru/components/ExamQuestionCreatorModal').then((m) => ({
    default: m.ExamQuestionCreatorModal,
  }))
);

export interface AdminDashboardPageProps {
  onOpenScanner?: () => void;
  onSwitchToGuruView?: () => void;
}

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({ onOpenScanner, onSwitchToGuruView }) => {
  const { user, token, logout } = useAuthStore();
  const { showToast } = useToastStore();

  const [activeTab, setActiveTab] = useState<string>('DASHBOARD');
  const [isCorrectionModalOpen, setIsCorrectionModalOpen] = useState(false);
  const [isQuestionCorrectionModalOpen, setIsQuestionCorrectionModalOpen] = useState(false);
  const hasCheckedQcRecoveryRef = useRef(false);
  useEffect(() => {
    if (!hasCheckedQcRecoveryRef.current && user?.id) {
      hasCheckedQcRecoveryRef.current = true;
      if (hasRecoverableCorrectionDraft(user.id)) {
        setIsQuestionCorrectionModalOpen(true);
      }
    }
  }, [user?.id]);
  const [isExamCreatorModalOpen, setIsExamCreatorModalOpen] = useState(false);
  const [isExamCardModalOpen, setIsExamCardModalOpen] = useState(false);
  const [isExamScheduleModalOpen, setIsExamScheduleModalOpen] = useState(false);
  const [isHomeroomModalOpen, setIsHomeroomModalOpen] = useState(false);
  const [isStudentRoomModalOpen, setIsStudentRoomModalOpen] = useState(false);
  const [isTeachingMaterialsModalOpen, setIsTeachingMaterialsModalOpen] = useState(false);
  const [isPresentationModalOpen, setIsPresentationModalOpen] = useState(false);
  const [isLeaderboardModalOpen, setIsLeaderboardModalOpen] = useState(false);
  const [selectedCorrectionTeacher, setSelectedCorrectionTeacher] = useState<UserProfile | undefined>(undefined);
  const [selectedCorrectionDate, setSelectedCorrectionDate] = useState<string | undefined>(undefined);
  const [isQrGeneratorOpen, setIsQrGeneratorOpen] = useState(false);
  const [isTestRunnerOpen, setIsTestRunnerOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isBiometricModalOpen, setIsBiometricModalOpen] = useState(false);
  const [isPreferencesModalOpen, setIsPreferencesModalOpen] = useState(false);

  // Buku besar poin seluruh guru tersinkronisasi
  const [myPointLogs, setMyPointLogs] = useState<TeacherPointLog[]>(() =>
    readCachedPersonalPointLogs(user?.id)
  );
  const [allTeacherPointLogs, setAllTeacherPointLogs] = useState<TeacherPointLog[]>(() => {
    return getSafeInitialTeacherPointLogs();
  });

  // Syarat keamanan & keadilan Sidik Jari: minimal 200 poin pada bulan berjalan (WIB) untuk semua role
  const adminBiometricGate = useMemo(
    () =>
      evaluateBiometricPointsGate({
        userId: user?.id,
        pointLogs: myPointLogs,
        secondaryPointLogs: allTeacherPointLogs,
      }),
    [user?.id, myPointLogs, allTeacherPointLogs]
  );

  const handleCloseQuestionCorrectionModal = useCallback(() => {
    setIsQuestionCorrectionModalOpen(false);
  }, []);

  // Settings for Geofence & Work Hours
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

  useEffect(() => {
    const loadSettings = async (forceRefresh = false) => {
      try {
        const st = await ProviderFactory.getProvider().getSettings(forceRefresh);
        if (st) setSettings(st);
      } catch (err) {
        console.warn('Gagal memuat pengaturan:', err);
      }
    };
    const handleExplicitSettingsUpdate = (e: Event) => {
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
    void loadSettings(false);
    window.addEventListener('smart_absensi_settings_updated', handleExplicitSettingsUpdate);
    return () => window.removeEventListener('smart_absensi_settings_updated', handleExplicitSettingsUpdate);
  }, []);

  const [holidays, setHolidays] = useState<HolidayRecord[]>(() => {
    try {
      const cached = localStorage.getItem('smart_absensi_holidays');
      const parsed = cached ? JSON.parse(cached) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const loadHolidays = async (forceRefresh = false) => {
      try {
        const fetched = await ProviderFactory.getProvider().getHolidays(undefined, forceRefresh);
        if (Array.isArray(fetched)) {
          setHolidays(fetched);
        }
      } catch (err) {
        console.warn('Admin gagal memuat kalender hari libur:', err);
      }
    };
    void loadHolidays(false);
    const onHolidayUpdate = () => {
      void loadHolidays(true);
    };
    window.addEventListener('smart_absensi_holidays_updated', onHolidayUpdate);
    return () => window.removeEventListener('smart_absensi_holidays_updated', onHolidayUpdate);
  }, []);

  // Status absensi pribadi Admin hari ini (real data from DB)
  const [todayAttendance, setTodayAttendance] = useState<AttendanceRecord | null>(null);
  const [isLoadingMyAttendance, setIsLoadingMyAttendance] = useState(false);

  const [pendingRequests, setPendingRequests] = useState<LeaveRequest[]>([]);
  const [allLeaves, setAllLeaves] = useState<LeaveRequest[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [pendingComplaintsCount, setPendingComplaintsCount] = useState<number>(0);

  const fetchComplaintsCount = async () => {
    try {
      const tkn = useAuthStore.getState().token;
      const list = await ComplaintRepository.getAllComplaints(tkn || undefined);
      const unhandled = list.filter((c) => c.status === 'SUBMITTED' || c.status === 'IN_REVIEW');
      setPendingComplaintsCount(unhandled.length);
    } catch (err) {
      console.warn('Gagal memuat count keluhan:', err);
    }
  };

  const [teachers, setTeachers] = useState<UserProfile[]>(() => {
    const saved = localStorage.getItem('smart_absensi_teachers');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {
        console.error('Failed to parse saved teachers:', e);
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
      {
        id: 'usr_1003',
        nip: null,
        full_name: 'Drs. H. M. Yusuf, M.Pd.',
        phone_number: '081298765432',
        role: 'KEPSEK',
        position: 'Kepala Sekolah Utama',
        avatar_url: null,
        is_active: true,
        created_at: new Date().toISOString(),
      },
    ];
  });

  const teachersRef = useRef<UserProfile[]>(teachers);
  useEffect(() => {
    teachersRef.current = teachers;
  }, [teachers]);

  const [teachersSyncStatus, setTeachersSyncStatus] = useState<'LIVE_SERVER' | 'OFFLINE_CACHE' | 'ERROR_FALLBACK'>(() => {
    const saved = localStorage.getItem('smart_absensi_teachers');
    return saved ? 'OFFLINE_CACHE' : 'ERROR_FALLBACK';
  });

  const handleTeachersChange = (updated: UserProfile[]) => {
    setTeachers(updated);
    localStorage.setItem('smart_absensi_teachers', JSON.stringify(updated));
    window.dispatchEvent(new Event('smart_absensi_teachers_updated'));
    fetchAttendanceRecords(updated);
  };

  const fetchPendingRequests = async () => {
    try {
      const token = useAuthStore.getState().token || '';
      if (token) {
        const fetched = await LeaveRepository.getAllLeaves(token);
        setAllLeaves(fetched || []);
        setPendingRequests(
          (fetched || []).filter(
            (r) => r.approval_status === 'PENDING' || r.approval_status === 'SUBMITTED' || r.approval_status === 'UNDER_REVIEW' || !r.approval_status
          )
        );
      }
    } catch (err) {
      console.warn('Gagal memuat pengajuan izin:', err);
    }
  };

  const fetchAttendanceRecords = async (_targetTeachers?: UserProfile[]) => {
    try {
      const provider = ProviderFactory.getProvider();
      const token = useAuthStore.getState().token || '';
      const yearStr = new Date().getFullYear().toString();
      const monthStr = String(new Date().getMonth() + 1).padStart(2, '0');

      // Single query for ALL users instead of N+1 loop per teacher
      const allRecs = await provider.getMonthlyAttendance('ALL', monthStr, yearStr, token);
      setAttendanceRecords(allRecs);
    } catch (err) {
      console.warn('Gagal memuat rekap absensi bulanan:', err);
    }
  };

  // Fetch admin's own today attendance from DB
  const fetchMyAttendance = useCallback(async () => {
    if (!user) return;
    setIsLoadingMyAttendance(true);
    try {
      const provider = ProviderFactory.getProvider();
      const token = useAuthStore.getState().token || '';
      const record = await provider.getTodayAttendance(user.id, token);
      setTodayAttendance(record);
    } catch (err) {
      console.warn('Gagal memuat absensi pribadi admin:', err);
    } finally {
      setIsLoadingMyAttendance(false);
    }
  }, [user]);

  // Ref to hold the latest backend sync function for cross-device sync hook
  const syncBackendRef = useRef<(() => void) | null>(null);

  // Listener untuk membuka layer Suara Pendidik saat diakses via widget/deep-link
  useEffect(() => {
    const handleOpenSurvey = () => {
      setActiveTab('SURVEY_RESEARCH');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener('smart_absensi_open_survey_analytics', handleOpenSurvey);
    return () => {
      window.removeEventListener('smart_absensi_open_survey_analytics', handleOpenSurvey);
    };
  }, []);

  useEffect(() => {
    // 1. Instantly populate from local storage cache for instant UI rendering
    let activeTeachersCache = teachersRef.current;
    const cachedTeachers = localStorage.getItem('smart_absensi_teachers');
    if (cachedTeachers) {
      try {
        const parsed = JSON.parse(cachedTeachers);
        if (Array.isArray(parsed) && parsed.length > 0) {
          activeTeachersCache = parsed;
          setTeachers(parsed);
        }
      } catch (e) {
        console.warn('Failed to parse cached teachers:', e);
      }
    }

    // 2. Sequentially sync from backend with controlled delays to prevent GAS request queueing
    const syncBackendDataSequentially = async () => {
      try {
        const provider = ProviderFactory.getProvider();
        const token = useAuthStore.getState().token || '';
        if (!token) return;

        let currentUsersList = activeTeachersCache;

        // Step 1: Sync Users List
        try {
          const fetched = await provider.getAllUsers(token);
          if (fetched && fetched.length > 0) {
            currentUsersList = fetched;
            setTeachers(fetched);
            localStorage.setItem('smart_absensi_teachers', JSON.stringify(fetched));
            OfflineSyncService.cacheTeachers(fetched);
            setTeachersSyncStatus('LIVE_SERVER');
          } else {
            const hasCache = !!localStorage.getItem('smart_absensi_teachers');
            setTeachersSyncStatus(hasCache ? 'OFFLINE_CACHE' : 'ERROR_FALLBACK');
          }
        } catch (err) {
          console.warn('Backend fetch users fallback:', err);
          const hasCache = !!localStorage.getItem('smart_absensi_teachers');
          setTeachersSyncStatus(hasCache ? 'OFFLINE_CACHE' : 'ERROR_FALLBACK');
        }

        await new Promise((r) => setTimeout(r, 300));

        // Step 2: Sync Pending Leave Requests
        await fetchPendingRequests();

        await new Promise((r) => setTimeout(r, 300));

        // Step 3: Sync Daily Attendance Records with FRESH currentUsersList
        await fetchAttendanceRecords(currentUsersList);

        await new Promise((r) => setTimeout(r, 300));

        // Step 4: Sync Admin's Own Today Attendance
        await fetchMyAttendance();

        // Step 5: Sync Anonymous Complaints
        await fetchComplaintsCount();

        // Step 6: Sync All Teacher Points History & Ledger + Cloud Notification Preferences + Web Push Subscription
        if (user?.id) {
          NotificationService.syncPreferencesFromCloud(user.id, token).catch(() => {});
          NotificationService.syncPendingReads(user.id).catch(() => {});
          if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
            NotificationService.subscribeUserToPush(user.id).catch(() => {});
          }
        }
        try {
          const ptLogs = await provider.getTeacherPointHistory('ALL', token);
          if (ptLogs && ptLogs.length > 0) {
            setAllTeacherPointLogs(ptLogs);
            try {
              localStorage.setItem('smart_absensi_teacher_point_history', JSON.stringify(ptLogs));
            } catch {}
          }
          const ownLogs = user?.id
            ? await provider.getTeacherPointHistory(user.id, token)
            : [];
          if (ownLogs && ownLogs.length > 0) {
            setMyPointLogs(ownLogs);
          }
        } catch (err) {
          console.warn('Failed to sync teacher points history in admin:', err);
        }
      } catch (err) {
        console.warn('Backend sync sequence error:', err);
      }
    };

    syncBackendDataSequentially();
    syncBackendRef.current = syncBackendDataSequentially;

    let scanDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    const handleScannedEvent = () => {
      if (scanDebounceTimer) clearTimeout(scanDebounceTimer);
      scanDebounceTimer = setTimeout(() => {
        fetchAttendanceRecords();
        fetchPendingRequests();
        fetchMyAttendance();
        fetchComplaintsCount();
      }, 500);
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

    const handleTeachersUpdatedEvent = () => {
      const saved = localStorage.getItem('smart_absensi_teachers');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            fetchAttendanceRecords(parsed);
          }
        } catch (e) {
          console.warn('Failed to parse updated teachers cache:', e);
        }
      }
    };

    const handlePointsUpdated = async () => {
      try {
        const token = useAuthStore.getState().token || '';
        const currentUserId = useAuthStore.getState().user?.id;
        const ptLogs = await ProviderFactory.getProvider().getTeacherPointHistory('ALL', token);
        if (ptLogs && ptLogs.length > 0) {
          setAllTeacherPointLogs(ptLogs);
          try {
            localStorage.setItem('smart_absensi_teacher_point_history', JSON.stringify(ptLogs));
          } catch {}
        }
        const ownLogs = currentUserId
          ? await ProviderFactory.getProvider().getTeacherPointHistory(currentUserId, token)
          : [];
        if (ownLogs && ownLogs.length > 0) {
          setMyPointLogs(ownLogs);
        }
      } catch (err) {
        console.warn('Failed to refresh point history in admin:', err);
      }
    };

    const handleStorageKeyFiltered = (e: StorageEvent) => {
      if (!e.key) {
        handleComplaintsUpdated();
        handleLeaveUpdated();
        return;
      }
      if (e.key.includes('complaint')) handleComplaintsUpdated();
      if (e.key.includes('leave')) handleLeaveUpdated();
      if (e.key.includes('point_history')) void handlePointsUpdated();
    };

    window.addEventListener('smart_absensi_scanned', handleScannedEvent);
    window.addEventListener('smart_absensi_records_updated', handleScannedEvent);
    window.addEventListener('smart_absensi_leave_updated', handleLeaveUpdated);
    window.addEventListener('smart_absensi_leaves_updated', handleLeaveUpdated);
    window.addEventListener('smart_absensi_teachers_updated', handleTeachersUpdatedEvent);
    window.addEventListener('smart_absensi_complaints_updated', handleComplaintsUpdated);
    window.addEventListener('smart_absensi_points_updated', handlePointsUpdated);
    window.addEventListener('storage', handleStorageKeyFiltered);

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);

    return () => {
      if (scanDebounceTimer) clearTimeout(scanDebounceTimer);
      if (leaveDebounceTimer) clearTimeout(leaveDebounceTimer);
      window.removeEventListener('smart_absensi_scanned', handleScannedEvent);
      window.removeEventListener('smart_absensi_records_updated', handleScannedEvent);
      window.removeEventListener('smart_absensi_leave_updated', handleLeaveUpdated);
      window.removeEventListener('smart_absensi_leaves_updated', handleLeaveUpdated);
      window.removeEventListener('smart_absensi_teachers_updated', handleTeachersUpdatedEvent);
      window.removeEventListener('smart_absensi_complaints_updated', handleComplaintsUpdated);
      window.removeEventListener('smart_absensi_points_updated', handlePointsUpdated);
      window.removeEventListener('storage', handleStorageKeyFiltered);
      window.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, [user?.id, fetchMyAttendance]);

  // Cross-device sync: auto-refresh data when Admin returns to the app
  const handleCrossDeviceSync = useCallback(() => {
    if (syncBackendRef.current) {
      syncBackendRef.current();
    }
  }, []);

  useCrossDeviceSync({
    onSync: handleCrossDeviceSync,
    cooldownMs: 600000,
    enabled: !!user?.id,
  });

  // Real-time Supabase channel & heartbeat live tracking sync (no redundant complaints query per attendance tick)
  const handleLiveAttendanceSync = useCallback(() => {
    fetchAttendanceRecords();
    fetchPendingRequests();
  }, []);

  useLiveAttendanceSync({
    onSync: handleLiveAttendanceSync,
    heartbeatIntervalMs: 900000,
    enabled: !!user?.id,
  });

  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  // 🛡️ Mobile Hardware & Gesture Back Navigation Stack (Admin Dashboard)
  usePageModalBackStack([
    { id: 'admin_correction', isOpen: isCorrectionModalOpen, onClose: () => setIsCorrectionModalOpen(false), title: 'Koreksi Kehadiran Guru' },
    { id: 'admin_question_correction', isOpen: isQuestionCorrectionModalOpen, onClose: () => setIsQuestionCorrectionModalOpen(false), title: 'Koreksi Soal Ujian' },
    { id: 'admin_exam_creator', isOpen: isExamCreatorModalOpen, onClose: () => setIsExamCreatorModalOpen(false), title: 'Pembuat Soal Ujian' },
    { id: 'admin_exam_card', isOpen: isExamCardModalOpen, onClose: () => setIsExamCardModalOpen(false), title: 'Kartu Asesmen Ujian' },
    { id: 'admin_exam_schedule', isOpen: isExamScheduleModalOpen, onClose: () => setIsExamScheduleModalOpen(false), title: 'Jadwal & Pengawas Ujian' },
    { id: 'admin_homeroom', isOpen: isHomeroomModalOpen, onClose: () => setIsHomeroomModalOpen(false), title: 'Ruang Wali Kelas' },
    { id: 'admin_student_room', isOpen: isStudentRoomModalOpen, onClose: () => setIsStudentRoomModalOpen(false), title: 'Ruang Murid Nawasena' },
    { id: 'admin_teaching_materials', isOpen: isTeachingMaterialsModalOpen, onClose: () => setIsTeachingMaterialsModalOpen(false), title: 'Bahan Ajar' },
    { id: 'admin_presentation_3d', isOpen: isPresentationModalOpen, onClose: () => setIsPresentationModalOpen(false), title: 'Bahan Presentasi 3D' },
    { id: 'admin_leaderboard', isOpen: isLeaderboardModalOpen, onClose: () => setIsLeaderboardModalOpen(false), title: 'Papan Peringkat Kedisiplinan' },
    { id: 'admin_qr_generator', isOpen: isQrGeneratorOpen, onClose: () => setIsQrGeneratorOpen(false), title: 'Generator QR Poster' },
    { id: 'admin_test_runner', isOpen: isTestRunnerOpen, onClose: () => setIsTestRunnerOpen(false), title: 'Unit Test Runner' },
    { id: 'admin_sidebar', isOpen: isSidebarOpen, onClose: () => setIsSidebarOpen(false), priority: BACK_PRIORITIES.DRAWER, title: 'Menu Sidebar' },
    { id: 'admin_leave', isOpen: isLeaveModalOpen, onClose: () => setIsLeaveModalOpen(false), title: 'Pengajuan Cuti' },
    { id: 'admin_command_palette', isOpen: isCommandPaletteOpen, onClose: () => setIsCommandPaletteOpen(false), title: 'Command Palette' },
    { id: 'admin_biometric', isOpen: isBiometricModalOpen, onClose: () => setIsBiometricModalOpen(false), title: 'Biometrik Sidik Jari' },
    { id: 'admin_preferences', isOpen: isPreferencesModalOpen, onClose: () => setIsPreferencesModalOpen(false), title: 'Preferensi Notifikasi' },
    { id: 'admin_export', isOpen: isExportModalOpen, onClose: () => setIsExportModalOpen(false), title: 'Export Rekap Kehadiran' },
  ]);

  // 🛡️ Tab Navigation Back Handler (Admin Sub-Tab -> DASHBOARD)
  useTabBackNavigation({
    id: 'admin_active_tab',
    activeTab,
    defaultTab: 'DASHBOARD',
    onBackToDefault: () => {
      setActiveTab('DASHBOARD');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
  });

  const todayStr = getTodayDateInJakarta();
  const adminOffCheck = useMemo(() => isDateOffDay(todayStr, settings, holidays), [todayStr, settings, holidays]);
  const isOffDay = adminOffCheck.isOff;

  // 1. Unabsented teachers count today
  const unabsentedCount = useMemo(() => {
    return AnalyticsService.getUnabsentedTeachers(
      todayStr,
      teachers,
      attendanceRecords,
      allLeaves
    ).length;
  }, [todayStr, teachers, attendanceRecords, allLeaves]);

  // 2. Admin's own attendance check today
  const hasAdminCheckedIn = useMemo(() => {
    return attendanceRecords.some(
      (r) =>
        (r.user_id === user?.id || (user?.nip && r.user_id === user.nip) || r.user_id === user?.full_name) &&
        r.date === todayStr &&
        r.check_in_time
    );
  }, [attendanceRecords, user, todayStr]);

  const sidebarItems: SidebarItem[] = [
    {
      id: 'DASHBOARD',
      label: 'Dashboard',
      icon: '🏠',
    },
    {
      id: 'ATTENDANCE_TRACKING',
      label: 'Live Tracking',
      icon: '👁️',
      badge: unabsentedCount > 0 ? unabsentedCount : undefined,
      badgeVariant: 'RED',
    },
    {
      id: 'ANNOUNCEMENT',
      label: 'Pengumuman Notifikasi',
      icon: '📢',
    },
    {
      id: 'ADMINISTRATION',
      label: 'Administrasi',
      icon: '📁',
    },
    {
      id: 'NOTULEN',
      label: 'Notulen Rapat AI',
      icon: '📝',
    },
    {
      id: 'TRAFFIC',
      label: 'Trafik Fitur Guru',
      icon: '📊',
    },
    {
      id: 'TEACHERS',
      label: 'Manajemen Guru & Staf',
      icon: '👥',
    },
    {
      id: 'STUDENTS',
      label: 'Direktori Siswa & RFID',
      icon: '🎓',
    },
    {
      id: 'QUESTION_CORRECTION',
      label: 'Koreksi Soal & Nilai',
      icon: '📋',
    },
    {
      id: 'ORAL_EXAM',
      label: 'Penilaian Ujian Lisan',
      icon: '🗣️',
    },
    {
      id: 'LEADERBOARD',
      label: 'Peringkat Poin Terbanyak',
      icon: '🏆',
    },
    {
      id: 'COMPLAINTS',
      label: 'Kotak Aspirasi Guru',
      icon: '💬',
      badge: pendingComplaintsCount > 0 ? pendingComplaintsCount : undefined,
      badgeVariant: 'RED',
    },
    {
      id: 'SCHEDULE',
      label: 'Jadwal Mengajar',
      icon: '🗓️',
    },
    {
      id: 'DUTY_SCHEDULE',
      label: 'Jadwal Piket Guru',
      icon: '🛡️',
    },
    { id: 'CALENDAR', label: 'Kalender', icon: '📅' },
    {
      id: 'MY_ATTENDANCE',
      label: 'Absensi Saya',
      icon: '📷',
      badge: !hasAdminCheckedIn && !isOffDay ? 1 : undefined,
      badgeVariant: 'RED',
    },
    { id: 'APPLY_LEAVE', label: 'Pengajuan Izin / Cuti', icon: '📄' },
    {
      id: 'APPROVAL',
      label: 'Approval Cuti Guru',
      icon: '📝',
      badge: pendingRequests.length > 0 ? pendingRequests.length : undefined,
      badgeVariant: 'RED',
      hasDropdown: true,
    },
    { id: 'CORRECTION', label: 'Koreksi Manual', icon: '✏️' },
    { id: 'EXPORT', label: 'Laporan', icon: '📊', hasDropdown: true },
    { id: 'SETTINGS', label: 'Pengaturan', icon: '⚙️', hasDropdown: true },
    { id: 'SARPRAS', label: 'Inventaris Sarpras', icon: '📦' },
    { id: 'SURVEY_RESEARCH', label: 'Hasil Survey & Solusi Guru', icon: '📊' },
    { id: 'SWOT_SURVEY', label: 'Analisis SWOT Guru', icon: <SagaSwotQuadrantIcon className="w-4 h-4" tone="dark" /> },
    { id: 'QR_POSTER', label: 'Poster QR', icon: '🖨️' },
    { id: 'SYSTEM_HEALTH', label: 'Kesehatan Cloud & AI', icon: '🩺' },
    { id: 'ABOUT', label: 'Tentang Aplikasi', icon: 'ℹ️' },
    { id: 'COUNSELING_BK', label: 'Catatan BK Siswa', icon: '💚' },
    { id: 'BIMTEK', label: 'Pencatatan Bimtek Guru', icon: '🎖️' },
    { id: 'GAME_PID', label: 'Game PID (Staging)', icon: '🎮' },
    { id: 'TESTS', label: 'Tests / Diagnostik', icon: '🧪' },
    ...(isDevTestModeEnabled() ? [{ id: 'DEV_TEST', label: 'Mode Tes Developer', icon: '🧪' }] : []),
  ];

  const handleSelectSidebarTab = (id: string) => {
    if (id === 'COUNSELING_BK') {
      setActiveTab('COUNSELING_BK');
      return;
    }
    if (id === 'BIMTEK') {
      setActiveTab('BIMTEK');
      return;
    }
    if (id === 'GAME_PID') {
      setActiveTab('GAME_PID');
      return;
    }
    if (id === 'SURVEY_RESEARCH') {
      setActiveTab('SURVEY_RESEARCH');
      return;
    }
    if (id === 'SWOT_SURVEY') {
      setActiveTab('SWOT_SURVEY');
      return;
    }
    if (id === 'APPLY_LEAVE') {
      setIsLeaveModalOpen(true);
      return;
    }
    if (id === 'CORRECTION') {
      setIsCorrectionModalOpen(true);
      return;
    }
    if (id === 'QUESTION_CORRECTION') {
      if (user) {
        WebTrafficService.recordFeatureVisit({
          user_id: user.id,
          user_name: user.full_name,
          user_npp: user.nip,
          user_role: user.role,
          feature_id: 'koreksi_soal',
        });
      }
      setIsQuestionCorrectionModalOpen(true);
      return;
    }
    if (id === 'LEADERBOARD') {
      setIsLeaderboardModalOpen(true);
      return;
    }
    if (id === 'QR_POSTER') {
      setIsQrGeneratorOpen(true);
      return;
    }
    if (id === 'TESTS') {
      setIsTestRunnerOpen(true);
      return;
    }
    setActiveTab(id);
  };

  return (
    <div className="min-h-screen bg-[#F6F6F6] text-[#023246] flex flex-col lg:flex-row dashboard-density-scaled overflow-x-hidden">
      {/* ── LEFT SIDEBAR PANEL (DESKTOP & MOBILE) ────────────────────────── */}
      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        title={user?.full_name || 'Admin Website'}
        roleBadge="🛠️ Website Admin Access"
        roleColor="bg-[#287094]/30 text-[#F6F6F6] border-[#287094]"
        items={sidebarItems}
        activeTab={activeTab}
        onSelectTab={handleSelectSidebarTab}
        onSwitchToGuruView={onSwitchToGuruView}
        onOpenScanner={onOpenScanner}
        onLogout={logout}
        isDesktopFixed={true}
      />

      {/* ── RIGHT MAIN CONTAINER ────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0 lg:ml-60">
        {/* Top Header Navbar */}
        <TopDashboardNavbar
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          onOpenQrGenerator={() => setIsQrGeneratorOpen(true)}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onOpenCorrectionModal={(teacher, date) => {
            if (teacher) setSelectedCorrectionTeacher(teacher);
            if (date) setSelectedCorrectionDate(date);
            setIsCorrectionModalOpen(true);
          }}
          onNavigateTab={(tab) => setActiveTab(tab as any)}
          onOpenPreferences={() => setIsPreferencesModalOpen(true)}
          onLogout={logout}
          onSwitchToGuruView={onSwitchToGuruView}
        />

        {/* Main Content Viewport */}
        <main className="flex-1 p-3.5 sm:p-6 pb-6 sm:pb-8 max-w-7xl w-full mx-auto space-y-4 sm:space-y-6">
          <NotificationPermissionBanner
            user={user || undefined}
            onOpenPreferences={() => setIsPreferencesModalOpen(true)}
          />
          <PWAInstallPrompt />

          {/* TAB 1: EXECUTIVE DASHBOARD OVERVIEW (DEFAULT) */}
          {activeTab === 'DASHBOARD' && (
            <ExecutiveDashboardOverview
              roleTitle="Admin Website"
              teachers={teachers}
              pendingRequests={pendingRequests}
              allLeaves={allLeaves}
              attendanceRecords={attendanceRecords}
              onOpenScanner={onOpenScanner}
              onOpenBiometric={() => setIsBiometricModalOpen(true)}
        biometricGate={adminBiometricGate}
              onSwitchToGuruView={onSwitchToGuruView}
              onOpenQrGenerator={() => setIsQrGeneratorOpen(true)}
              onOpenCorrectionModal={() => setIsCorrectionModalOpen(true)}
              onOpenTestRunner={() => setIsTestRunnerOpen(true)}
              onNavigateTab={(tab: string) => setActiveTab(tab)}
            />
          )}

          {/* TAB 2: LIVE ATTENDANCE TRACKING */}
          {activeTab === 'ATTENDANCE_TRACKING' && (
            <div className="space-y-6">
              <DailyAttendanceTracker
                teachers={teachers}
                attendanceRecords={attendanceRecords}
                leaveRequests={allLeaves.length > 0 ? allLeaves : pendingRequests}
                onOpenCorrectionModal={(teacher, date) => {
                  setSelectedCorrectionTeacher(teacher);
                  setSelectedCorrectionDate(date);
                  setIsCorrectionModalOpen(true);
                }}
                onRefreshAttendance={async () => {
                  const provider = ProviderFactory.getProvider() as { invalidateCacheSlice?: (s: string[]) => void };
                  provider.invalidateCacheSlice?.(['attendance', 'leaves']);
                  await fetchAttendanceRecords();
                  await fetchPendingRequests();
                }}
              />
              <div className="bg-white p-6 rounded-3xl border border-[#D4D4CE]/40 shadow-card space-y-3">
                <h3 className="font-extrabold text-[#023246] text-sm flex items-center gap-2">
                  <span>📝 Persetujuan Pengajuan Izin / Sakit Guru</span>
                </h3>
                <PendingApprovalWidget requests={allLeaves.length > 0 ? allLeaves : pendingRequests} teachers={teachers} onRefresh={fetchPendingRequests} />
              </div>
            </div>
          )}

          {/* TAB: PENGUMUMAN NOTIFIKASI GURU (BROADCAST ANTI-SPAM) */}
          {activeTab === 'ANNOUNCEMENT' && (
            <BroadcastAnnouncementView
              user={user}
              token={token}
              role="ADMIN"
              onBackToDashboard={() => setActiveTab('DASHBOARD')}
            />
          )}

          {/* TAB: PUSAT ADMINISTRASI & UJIAN */}
          {activeTab === 'ADMINISTRATION' && (
            <AdministrationHubView
              userId={user?.id || 'admin_user'}
              userRole={user?.role || 'ADMIN'}
              userName={user?.full_name || 'Administrator'}
              onOpenModule={(actionId) => {
                if (actionId === 'buat_soal_ai') {
                  if (user) {
                    WebTrafficService.recordFeatureVisit({
                      user_id: user.id,
                      user_name: user.full_name,
                      user_npp: user.nip,
                      user_role: user.role,
                      feature_id: 'buat_soal_ai',
                    });
                  }
                  setIsExamCreatorModalOpen(true);
                } else if (actionId === 'koreksi_soal') {
                  if (user) {
                    WebTrafficService.recordFeatureVisit({
                      user_id: user.id,
                      user_name: user.full_name,
                      user_npp: user.nip,
                      user_role: user.role,
                      feature_id: 'koreksi_soal',
                    });
                  }
                  setIsQuestionCorrectionModalOpen(true);
                } else if (actionId === 'exam_card') {
                  setIsExamCardModalOpen(true);
                } else if (actionId === 'jadwal') {
                  setActiveTab('SCHEDULE');
                } else if (actionId === 'classroom' || actionId === 'direktori_siswa') {
                  setActiveTab('STUDENTS');
                } else if (actionId === 'exam_schedule') {
                  setIsExamScheduleModalOpen(true);
                } else if (actionId === 'kalender') {
                  setActiveTab('CALENDAR');
                } else if (actionId === 'rekap') {
                  setActiveTab('ATTENDANCE_TRACKING');
                } else if (actionId === 'homeroom_plan') {
                  if (user) {
                    WebTrafficService.recordFeatureVisit({
                      user_id: user.id,
                      user_name: user.full_name,
                      user_npp: user.nip,
                      user_role: user.role,
                      feature_id: 'homeroom_plan',
                    });
                  }
                  setIsHomeroomModalOpen(true);
                } else if (actionId === 'student_room') {
                  if (user) {
                    WebTrafficService.recordFeatureVisit({
                      user_id: user.id,
                      user_name: user.full_name,
                      user_npp: user.nip,
                      user_role: user.role,
                      feature_id: 'student_room',
                    });
                  }
                  setIsStudentRoomModalOpen(true);
                } else if (actionId === 'materials') {
                  setIsTeachingMaterialsModalOpen(true);
                } else if (actionId === 'bahan_presentasi') {
                  setIsPresentationModalOpen(true);
                } else if (actionId === 'oral_exam') {
                  setActiveTab('ORAL_EXAM');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              onBackToDashboard={() => setActiveTab('DASHBOARD')}
            />
          )}

          {/* TAB: PENILAIAN UJIAN LISAN (DEDICATED FULL VIEW - NON-POPUP) */}
          {activeTab === 'ORAL_EXAM' && (
            <React.Suspense
              fallback={
                <div className="p-8 rounded-2xl bg-white border border-slate-200 text-center text-xs font-semibold text-slate-500">
                  Memuat Penilaian Ujian Lisan...
                </div>
              }
            >
              <OralExamAssessmentModal
                isOpen={true}
                displayMode="page"
                onClose={() => {
                  setActiveTab('ADMINISTRATION');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                roleMode="ADMIN"
              />
            </React.Suspense>
          )}

          {/* TAB: NOTULEN RAPAT AI */}
          {activeTab === 'NOTULEN' && (
            <MeetingMinutesView
              currentUser={user}
              onBack={() => setActiveTab('DASHBOARD')}
            />
          )}

          {/* TAB: TRAFIK & MONITORING WEB GURU */}
          {activeTab === 'TRAFFIC' && (
            <TeacherWebTrafficView
              teachers={teachers}
              onBackToDashboard={() => setActiveTab('DASHBOARD')}
            />
          )}

          {/* TAB 3: ACCOUNT APPLICATIONS / TEACHERS */}
          {(activeTab === 'TEACHERS' || activeTab === 'ACCOUNT_APPLICATIONS') && (
            <TeacherManagementTable teachers={teachers} onTeachersChange={handleTeachersChange} syncStatus={teachersSyncStatus} />
          )}

          {/* TAB: STUDENT DIRECTORY & GUARDIAN CONTACTS */}
          {activeTab === 'STUDENTS' && <StudentManagement />}

          {/* TAB 4: ACADEMIC CALENDAR */}
          {activeTab === 'CALENDAR' && <AcademicCalendarManagement />}

          {/* TAB: TEACHING SCHEDULE MANAGEMENT */}
          {activeTab === 'SCHEDULE' && <TeachingScheduleManagement teachers={teachers} />}

          {/* TAB: DUTY SCHEDULE MANAGEMENT (Jadwal Piket Guru) */}
          {activeTab === 'DUTY_SCHEDULE' && <DutyScheduleManagement />}

          {/* TAB 5: ABSENSI PRIBADI SAYA */}
          {activeTab === 'MY_ATTENDANCE' && (
            <div className="bg-white p-6 rounded-3xl border border-[#D4D4CE]/40 shadow-card space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div className="space-y-1">
                  <span className="px-2.5 py-0.5 bg-[#287094]/10 text-[#287094] font-bold text-[11px] rounded-full border border-[#287094]/30">
                    Kartu Absensi Pribadi Admin & Staf
                  </span>
                  <h3 className="font-extrabold text-[#023246] text-lg">Absensi Harian Saya</h3>
                  <p className="text-xs text-slate-500">
                    Sebagai Admin Website, Anda tetap tercatat dalam daftar kehadiran harian sekolah.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(() => {
                    const hasAdminGenuineCheckIn = Boolean(
                      todayAttendance?.check_in_time && !isAutoCheckInRecord(todayAttendance)
                    );
                    const isAdminBlockedHoliday = Boolean(adminOffCheck.isOff && !hasAdminGenuineCheckIn);
                    return (
                      <>
                        <button
                          type="button"
                          disabled={isAdminBlockedHoliday}
                          onClick={() => setIsBiometricModalOpen(true)}
                          className={`min-h-11 px-4 py-2 text-xs sm:text-sm font-bold rounded-xl shadow-md transition-all flex items-center gap-2 active:scale-95 ${
                            isAdminBlockedHoliday
                              ? 'bg-slate-200 text-slate-500 cursor-not-allowed shadow-none'
                              : adminBiometricGate.isUnlocked
                                ? 'bg-[#023246] hover:bg-[#0D7A5F] text-white cursor-pointer'
                                : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 shadow-xs cursor-pointer'
                          }`}
                          title={
                            isAdminBlockedHoliday
                              ? adminOffCheck.reason || 'Presensi masuk ditutup pada hari libur'
                              : adminBiometricGate.isUnlocked
                                ? 'Presensi Cepat Sidik Jari HP'
                                : `Sidik Jari terkunci (${adminBiometricGate.currentPoints}/${adminBiometricGate.requiredPoints} poin bulan ini)`
                          }
                        >
                          {adminBiometricGate.isUnlocked ? (
                            <Fingerprint className="w-4 h-4 shrink-0" />
                          ) : (
                            <Lock className="w-4 h-4 shrink-0 text-amber-700" />
                          )}
                          <span>
                            {isAdminBlockedHoliday
                              ? 'Presensi Diliburkan'
                              : adminBiometricGate.isUnlocked
                                ? 'Absen Sidik Jari HP'
                                : `Sidik Jari Terkunci (${adminBiometricGate.currentPoints}/${adminBiometricGate.requiredPoints})`}
                          </span>
                        </button>
                        {onOpenScanner && (
                          <Button
                            variant="outline"
                            disabled={isAdminBlockedHoliday}
                            onClick={onOpenScanner}
                            className="min-h-11 flex items-center gap-2"
                          >
                            <QrCodeScanIcon className="w-4 h-4 text-[#023246]" />
                            <span>Scan QR Code</span>
                          </Button>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>

              {adminOffCheck.isHolidayAttendanceOpen && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900 font-medium">
                  Presensi dibuka khusus oleh sekolah pada masa libur
                  {adminOffCheck.holidayName ? ` (${adminOffCheck.holidayName})` : ''}.
                </div>
              )}

              {adminOffCheck.isOff && !(todayAttendance?.check_in_time && !isAutoCheckInRecord(todayAttendance)) && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 font-medium">
                  Presensi masuk ditutup sementara: {adminOffCheck.reason || 'Hari Libur Sekolah'}.
                </div>
              )}

              {isLoadingMyAttendance ? (
                <div className="flex items-center justify-center py-8">
                  <div className="w-8 h-8 border-4 border-[#287094] border-t-transparent rounded-full animate-spin" />
                </div>
              ) : (
                <>
                  {/* Status Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                      <p className="text-xs font-semibold text-slate-500">Status Kehadiran Hari Ini</p>
                      <p className="font-black text-[#023246] text-base">
                        {todayAttendance
                          ? todayAttendance.status === 'HADIR'
                            ? 'HADIR'
                            : todayAttendance.status === 'TERLAMBAT'
                              ? 'TERLAMBAT'
                              : todayAttendance.status
                          : adminOffCheck.isOff
                            ? 'LIBUR SEKOLAH'
                            : 'BELUM ABSEN'}
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                      <p className="text-xs font-semibold text-slate-500">Jam Absen Masuk</p>
                      <p className="font-mono font-bold text-slate-800 text-base">
                        {todayAttendance?.check_in_time
                          ? `${todayAttendance.check_in_time} WIB`
                          : '-- : -- WIB'}
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                      <p className="text-xs font-semibold text-slate-500">Jam Absen Pulang</p>
                      <p className="font-mono font-bold text-slate-800 text-base">
                        {todayAttendance?.check_out_time
                          ? `${todayAttendance.check_out_time} WIB`
                          : '-- : -- WIB'}
                      </p>
                    </div>
                  </div>

                  {/* Extra info: distance & verification */}
                  {todayAttendance && (
                    <div className="flex flex-wrap gap-3 pt-2">
                      {todayAttendance.check_in_distance_meters != null && (
                        <span className="px-3 py-1 bg-emerald-50 text-emerald-700 text-[11px] font-bold rounded-full border border-emerald-200">
                          Jarak: {todayAttendance.check_in_distance_meters.toFixed(0)}m dari sekolah
                        </span>
                      )}
                      <span className="px-3 py-1 bg-blue-50 text-blue-700 text-[11px] font-bold rounded-full border border-blue-200">
                        Verifikasi: {todayAttendance.verification_method === 'BIOMETRIC_GPS' ? 'Sidik Jari + GPS' : todayAttendance.verification_method === 'QR_GPS' ? 'QR + GPS' : todayAttendance.verification_method}
                      </span>
                    </div>
                  )}

                  {user?.id && (
                    <AccountPointAccumulationCard
                      userId={user.id}
                      token={token || undefined}
                      gate={adminBiometricGate}
                      onOpenBiometric={() => setIsBiometricModalOpen(true)}
                    />
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 6: APPROVAL */}
          {(activeTab === 'APPROVAL' || activeTab === 'APPROVALS') && (
            <div className="bg-white p-6 rounded-3xl border border-[#D4D4CE]/40 shadow-card space-y-4">
              <h3 className="font-extrabold text-[#023246] text-base">📝 Approval Pengajuan Izin / Sakit</h3>
              <PendingApprovalWidget requests={allLeaves.length > 0 ? allLeaves : pendingRequests} teachers={teachers} onRefresh={fetchPendingRequests} />
            </div>
          )}

          {/* TAB: COMPLAINTS (KOTAK ASPIRASI GURU ANONIM) */}
          {activeTab === 'COMPLAINTS' && <AnonymousComplaintManagement role="ADMIN" />}

          {/* TAB 7: SETTINGS */}
          {activeTab === 'SETTINGS' && <SystemSettingsForm />}

          {/* TAB 8: LAPORAN / EXPORT */}
          {activeTab === 'EXPORT' && (
            <AttendanceReportView
              teachers={teachers}
              attendanceRecords={attendanceRecords}
              leaveRequests={allLeaves.length > 0 ? allLeaves : pendingRequests}
              auditLogs={[]}
              onBackToDashboard={() => setActiveTab('DASHBOARD')}
              onRefresh={() => {
                const provider = ProviderFactory.getProvider() as { invalidateCacheSlice?: (s: string[]) => void };
                provider.invalidateCacheSlice?.(['attendance', 'leaves']);
                fetchAttendanceRecords();
                fetchPendingRequests();
              }}
            />
          )}

          {/* TAB: INVENTARIS SARANA DAN PRASARANA (SARPRAS) */}
          {activeTab === 'SARPRAS' && (
            <SarprasExecutiveView
              currentUser={user}
              onBackToDashboard={() => setActiveTab('DASHBOARD')}
            />
          )}

          {/* TAB: KESEHATAN CLOUD SUPABASE, VERCEL & AI */}
          {activeTab === 'SYSTEM_HEALTH' && (
            <SystemHealthDashboardView onBackToDashboard={() => setActiveTab('DASHBOARD')} />
          )}

          {/* TAB: DEVELOPER TEST MODE */}
          {activeTab === 'DEV_TEST' && <DevTestPage onBackToDashboard={() => setActiveTab('DASHBOARD')} />}

          {/* TAB: TENTANG APLIKASI & PENGEMBANG (LAYER, BUKAN CARD POPUP) */}
          {activeTab === 'ABOUT' && (
            <AboutAppView
              onBack={() => setActiveTab('DASHBOARD')}
              backLabel="Kembali ke Dashboard Utama"
              role="ADMIN"
              className="max-w-4xl mx-auto"
            />
          )}

          {/* TAB: SUARA PENDIDIK & HASIL SURVEI (LAYER RESMI) */}
          {activeTab === 'SURVEY_RESEARCH' && (
            <SurveyAnalyticsView
              onBack={() => setActiveTab('DASHBOARD')}
              backLabel="Kembali ke Dashboard Utama"
              layoutMode="desktop"
            />
          )}

          {/* TAB: ANALISIS SWOT SEKOLAH KE GURU */}
          {activeTab === 'SWOT_SURVEY' && (
            <TeacherSwotView
              currentUser={user}
              onBack={() => setActiveTab('DASHBOARD')}
            />
          )}

          {/* TAB: PENCATATAN & REKAP BIMTEK GURU */}
          {activeTab === 'BIMTEK' && (
            <div className="max-w-5xl mx-auto">
              <BimtekManagementView
                currentUser={user}
                onBack={() => setActiveTab('DASHBOARD')}
                initialTab="ALL_TEACHERS"
              />
            </div>
          )}

          {/* TAB: CATATAN BIMBINGAN KONSELING (BK) & NAWASENA SYNC */}
          {activeTab === 'COUNSELING_BK' && (
            <div className="max-w-5xl mx-auto">
              <CounselingManagementView
                currentUser={user || { id: 'admin', full_name: 'Administrator', role: 'ADMIN' }}
                onBack={() => setActiveTab('DASHBOARD')}
              />
            </div>
          )}

          {/* TAB: WADAH PLATFORM GAME PID (LAYER RESMI NON-POPUP) */}
          {activeTab === 'GAME_PID' && (
            <div className="max-w-4xl mx-auto">
              <GamePidView
                onBack={() => setActiveTab('DASHBOARD')}
                backLabel="Kembali ke Dashboard Utama"
                user={user}
              />
            </div>
          )}
        </main>
      </div>

      {/* Manual Attendance Correction Modal */}
      <AttendanceCorrectionModal
        isOpen={isCorrectionModalOpen}
        onClose={() => {
          setIsCorrectionModalOpen(false);
          setSelectedCorrectionTeacher(undefined);
          setSelectedCorrectionDate(undefined);
        }}
        teachers={teachers}
        selectedTeacherId={selectedCorrectionTeacher?.id}
        selectedDate={selectedCorrectionDate}
        onSuccess={() => fetchAttendanceRecords()}
      />

      {/* Official QR Code Poster Generator Modal */}
      <QRCodeGeneratorModal
        isOpen={isQrGeneratorOpen}
        onClose={() => setIsQrGeneratorOpen(false)}
      />

      {/* Export Report Selector Modal (Master & Individual Teacher) */}
      <ExportReportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        teachers={teachers}
        attendanceRecords={attendanceRecords}
        leaveRequests={allLeaves.length > 0 ? allLeaves : pendingRequests}
      />

      {/* Dev Suite Unit Test Runner Modal */}
      <TestRunnerModal
        isOpen={isTestRunnerOpen}
        onClose={() => setIsTestRunnerOpen(false)}
      />

      {/* Admin / Staff Leave Application Modal */}
      <LeaveApplicationModal
        isOpen={isLeaveModalOpen}
        onClose={() => setIsLeaveModalOpen(false)}
        onSuccess={() => {
          fetchPendingRequests();
        }}
      />

      {/* ── COMMAND PALETTE (CTRL + K) SEARCH & NAV MODAL ── */}
      <AdminCommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        teachers={teachers}
        onSelectTab={handleSelectSidebarTab}
        onOpenQrGenerator={() => setIsQrGeneratorOpen(true)}
        onOpenCorrectionModal={(teacher, date) => {
          setSelectedCorrectionTeacher(teacher);
          setSelectedCorrectionDate(date);
          setIsCorrectionModalOpen(true);
        }}
        onOpenTestRunner={() => setIsTestRunnerOpen(true)}
        onSwitchToGuruView={onSwitchToGuruView}
      />

      {/* Modal Presensi Sidik Jari HP Terintegrasi GPS Geofence */}
      {user && (
        <BiometricAttendanceModal
          isOpen={isBiometricModalOpen}
          onClose={() => setIsBiometricModalOpen(false)}
          settings={settings}
          user={user}
          biometricGate={adminBiometricGate}
          onSwitchToQR={() => {
            setIsBiometricModalOpen(false);
            onOpenScanner?.();
          }}
          onSuccess={() => {
            fetchMyAttendance();
            fetchAttendanceRecords(teachers);
            showToast('success', 'Presensi Berhasil', 'Absensi Sidik Jari Admin berhasil dicatat.');
          }}
        />
      )}

      {/* Modal Pengaturan Notifikasi & Suara Mobile-first */}
      <NotificationPreferencesModal
        isOpen={isPreferencesModalOpen}
        onClose={() => setIsPreferencesModalOpen(false)}
      />

      {/* Layer Koreksi Soal & Input Nilai (GradeMaster In-App) */}
      {user && (
        <QuestionCorrectionModal
          isOpen={isQuestionCorrectionModalOpen}
          onClose={handleCloseQuestionCorrectionModal}
          currentUser={user}
        />
      )}

      {/* Modal Cetak Kartu Peserta Ujian & Barcode Siswa (A4) */}
      <StudentExamCardModal
        isOpen={isExamCardModalOpen}
        onClose={() => setIsExamCardModalOpen(false)}
      />

      {/* Modal Layer Jadwal Ujian & Roster Pengawas Guru AI (Hak Panitia & Admin) */}
      {user && (
        <ExamScheduleAndProctorModal
          isOpen={isExamScheduleModalOpen}
          onClose={() => setIsExamScheduleModalOpen(false)}
          currentUser={user}
        />
      )}

      {/* Modal Peringkat Poin Terbanyak Guru (Fullscreen Workspace) */}
      <TeacherDisciplineBadgeModal
        isOpen={isLeaderboardModalOpen}
        onClose={() => setIsLeaderboardModalOpen(false)}
        currentUser={user}
        isFullscreen={true}
        allRegisteredTeachers={teachers}
        allPointLogs={allTeacherPointLogs}
      />

      {/* Modal Ruang Wali Kelas: Rencana Lanjutan Studi Siswa Kelas 9 */}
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

      {/* Modal Modul & Bahan Ajar KBM */}
      {user && (
        <TeachingMaterialsModal
          isOpen={isTeachingMaterialsModalOpen}
          onClose={() => setIsTeachingMaterialsModalOpen(false)}
          user={user}
        />
      )}

      {/* ✨ Modal Pembuat Soal Otomatis AI, Kunci Jawaban & Kisi-Kisi (KOP SMPT Al-Ittihadiyah) */}
      {isExamCreatorModalOpen && user && (
        <React.Suspense fallback={null}>
          <ExamQuestionCreatorModal
            isOpen={isExamCreatorModalOpen}
            onClose={() => setIsExamCreatorModalOpen(false)}
            currentUser={user}
            onOpenCorrectionWithSession={(_session) => {
              setIsExamCreatorModalOpen(false);
              setIsQuestionCorrectionModalOpen(true);
            }}
          />
        </React.Suspense>
      )}


      {/* Modal Bahan Presentasi 3D Interaktif (Pengimbasan Smart Absensi) */}
      <PengimbasanPresentationModal
        isOpen={isPresentationModalOpen}
        onClose={() => setIsPresentationModalOpen(false)}
      />

      {/* Indikator Status Koneksi & Antrean Sinkronisasi Dexie.js */}
      <OfflineSyncIndicator />
    </div>
  );
};
