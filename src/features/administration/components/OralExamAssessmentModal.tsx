/**
 * SMART ABSENSI GURU - MODAL PENILAIAN UJIAN LISAN (MOBILE-FIRST & RAMAH GURU)
 * Memisahkan secara tegas 2 jalur penilaian berbasis 3 kriteria langsung (Skala 0-100 & Otomatis Predikat A-D):
 * 1. Ujian Bahasa (Bahasa Inggris / Bahasa Arab - 3 Kriteria)
 * 2. Ujian BTQ & Hafalan (BTQ / Tahfidz - 3 Kriteria)
 *
 * Pemisahan Wewenang:
 * - Mode ADMIN (`roleMode === 'ADMIN'`): Mengatur siapa penguji, ruang, mata uji, 3 kriteria, dan daftar siswa via OralExamAdminSetupModal + monitoring sesi.
 * - Mode GURU (`roleMode === 'GURU'`): Tinggal siap pakai langsung menilai siswa pada 3 kriteria sesuai penempatan Admin.
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Eye,
  FileSpreadsheet,
  FileText,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  SagaBookMaterialIcon,
  SagaCalendarAgendaIcon,
  SagaEmptyListIllustration,
  SagaOralExamIcon,
  SagaPrinterIcon,
} from '../../../components/ui/SagaServiceIcons';
import { useToastStore } from '../../../store/useToastStore';
import { useAuthStore } from '../../../store/useAuthStore';
import { AdministrationRepository } from '../../../repositories/AdministrationRepository';
import { StudentRepository } from '../../../repositories/StudentRepository';
import {
  OralExamRepository,
  ORAL_EXAM_CHANGED_EVENT,
} from '../../../repositories/OralExamRepository';
import {
  OralExamAssignmentRepository,
  ORAL_EXAM_ASSIGNMENTS_CHANGED_EVENT,
} from '../../../repositories/OralExamAssignmentRepository';
import {
  findAssignmentsForTeacher,
  findMatchingOfficialOralGroup,
  hydrateOralExamAssignmentsWithTeachers,
  isPersonNameMatch,
  reconcileOfficialOralExamSessions,
  resolveAssignmentDisplayForUser,
} from '../../../data/oral-exam-groups';
import {
  getBtqScopeShortLabel,
  getDefaultCriteriaHelpers,
  getDefaultCriteriaLabels,
  getEffectiveStudentBtqScope,
  getEffectiveSubjectScope,
  getOralExamSessionTrack,
  ORAL_EXAM_SCHEDULE_DAYS,
  ORAL_EXAM_SCHEDULE_LABEL,
  resolveCriteriaLabels,
  type OralExamAssignment,
  type OralExamBtqScope,
  type OralExamCriteriaLabels,
  type OralExamSession,
  type OralExamStudentRecord,
  type OralExamSubjectScoreKey,
  type OralExamSubjectScope,
  type OralExamTemplateType,
  type OralExamTrack,
} from '../../../types/oral-exam.types';
import {
  calculateCriteriaAverageAndPredicate,
  calculateDirectScorePredicate,
  getOralExamPeriodStatus,
  getOralExamPredicateBadgeStyle,
  calculateOralExamSummaryStats,
  isOralSubjectAssessed,
  isStudentOralExamCompleted,
  normalizeCriteriaScores,
  resolveDefaultOralExamDate,
  summarizeStudentBtqScopes,
} from '../../../utils/oral-exam-scoring.utils';
import { areClassCodesEqual, normalizeClassCode } from '../../../utils/class.utils';
import type { StudentItem, UserProfile } from '../../../types/database.types';
import { WebSelect, type WebSelectOption } from '../../../components/ui/WebSelect';
import { AutoUpdateService } from '../../../services/auto-update.service';
import { OralExamAdminSetupModal } from './OralExamAdminSetupModal';

export interface OralExamAssessmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  academicYear?: string;
  roleMode?: 'GURU' | 'ADMIN' | 'KEPSEK';
  displayMode?: 'page' | 'modal';
}

type ModalScreen = 'LIST' | 'CREATE' | 'ASSESS' | 'ALL_RECAP';
type AssessViewMode = 'FOCUS' | 'ALL';
type RecapDisplayMode = 'BY_SESSION' | 'BY_STUDENT';
type RosterSourceMode = 'OFFICIAL_GROUP' | 'CLASS_FULL';

const AVAILABLE_CLASSES = ['7', '8A', '8B', '9A', '9B', 'SMA', '10', '11', '12'];
const QUICK_CRITERIA_SCORES = [60, 70, 75, 80, 85, 90, 95, 100];

const getScopeLabel = (templateType: OralExamTemplateType, scope: OralExamSubjectScope): string => {
  if (templateType === 'BAHASA_INGGRIS_ARAB') {
    if (scope === 'ENGLISH_ONLY') return 'Bahasa Inggris (3 Kriteria)';
    if (scope === 'ARABIC_ONLY') return 'Bahasa Arab (3 Kriteria)';
    return 'Bahasa Inggris & Arab';
  }
  if (scope === 'BTQ_ONLY') return 'BTQ Saja (3 Kriteria)';
  if (scope === 'HAFALAN_ONLY') return 'Hafalan Saja (3 Kriteria)';
  return 'BTQ & Hafalan';
};

const getBtqScopePillClass = (btqScope: OralExamBtqScope): string => {
  if (btqScope === 'BTQ_ONLY') return 'bg-emerald-50 text-[#0D5C46] border-emerald-200';
  if (btqScope === 'HAFALAN_ONLY') return 'bg-slate-100 text-[#0F172A] border-slate-300';
  return 'bg-slate-100 text-slate-700 border-slate-200';
};

const ORAL_EXAM_DRAFT_PREFIX = 'smart_absensi_oral_draft_';

interface OralExamLocalDraft {
  sessionId: string;
  savedAtMs: number;
  students: OralExamStudentRecord[];
}

const getOralDraftKey = (sessionId: string): string => `${ORAL_EXAM_DRAFT_PREFIX}${sessionId}`;

const writeOralExamLocalDraft = (session: OralExamSession): void => {
  if (typeof window === 'undefined' || !session?.id) return;
  try {
    const payload: OralExamLocalDraft = {
      sessionId: session.id,
      savedAtMs: Date.now(),
      students: session.students,
    };
    window.localStorage.setItem(getOralDraftKey(session.id), JSON.stringify(payload));
  } catch {
    // Abaikan jika penyimpanan browser penuh atau dibatasi mode privat
  }
};

const readOralExamLocalDraft = (sessionId: string): OralExamLocalDraft | null => {
  if (typeof window === 'undefined' || !sessionId) return null;
  try {
    const raw = window.localStorage.getItem(getOralDraftKey(sessionId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OralExamLocalDraft>;
    if (!parsed || parsed.sessionId !== sessionId || !Array.isArray(parsed.students)) {
      return null;
    }
    return {
      sessionId,
      savedAtMs: typeof parsed.savedAtMs === 'number' ? parsed.savedAtMs : 0,
      students: parsed.students,
    };
  } catch {
    return null;
  }
};

const clearOralExamLocalDraft = (sessionId: string): void => {
  if (typeof window === 'undefined' || !sessionId) return;
  try {
    window.localStorage.removeItem(getOralDraftKey(sessionId));
  } catch {
    // Abaikan kegagalan pembersihan localStorage
  }
};

export const OralExamAssessmentModal: React.FC<OralExamAssessmentModalProps> = ({
  isOpen,
  onClose,
  academicYear: propAcademicYear,
  roleMode = 'GURU',
  displayMode = 'page',
}) => {
  const { user, token } = useAuthStore();
  const { showToast } = useToastStore();

  const isAdminControl = roleMode === 'ADMIN';
  const isKepsekControl = roleMode === 'KEPSEK';
  const activeAcademicYear = useMemo(
    () => propAcademicYear || AdministrationRepository.getActiveAcademicYear(),
    [propAcademicYear]
  );
  const activeSemester = useMemo(() => AdministrationRepository.getActiveSemester(), []);

  // Navigation & track separation
  const [activeTrack, setActiveTrack] = useState<OralExamTrack>('BAHASA');
  const [screen, setScreen] = useState<ModalScreen>('LIST');
  const [returnScreenAfterAssess, setReturnScreenAfterAssess] = useState<'LIST' | 'ALL_RECAP'>('LIST');
  const [assessViewMode, setAssessViewMode] = useState<AssessViewMode>('FOCUS');
  const [recapDisplayMode, setRecapDisplayMode] = useState<RecapDisplayMode>('BY_SESSION');
  const [recapSearchQuery, setRecapSearchQuery] = useState<string>('');
  const [recapClassFilter, setRecapClassFilter] = useState<string>('ALL');
  const [recapStatusFilter, setRecapStatusFilter] = useState<'ALL' | 'ASSESSED' | 'UNASSESSED'>('ALL');

  // Admin-configured Examiner Assignments (Cloud Synced)
  const [allAssignments, setAllAssignments] = useState<OralExamAssignment[]>([]);
  const [staffDirectory, setStaffDirectory] = useState<UserProfile[]>([]);
  const [isLoadingAssignments, setIsLoadingAssignments] = useState<boolean>(false);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>('');
  const [isAdminSetupOpen, setIsAdminSetupOpen] = useState<boolean>(false);

  // Sessions & editing state
  const [sessions, setSessions] = useState<OralExamSession[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSavingSession, setIsSavingSession] = useState<boolean>(false);
  const [isOpeningSession, setIsOpeningSession] = useState<boolean>(false);
  const [currentSession, setCurrentSession] = useState<OralExamSession | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [unsavedStudentIds, setUnsavedStudentIds] = useState<string[]>([]);
  const [lastAutoSaveError, setLastAutoSaveError] = useState<string | null>(null);
  const editVersionRef = useRef<number>(0);
  const isSavingSessionRef = useRef<boolean>(false);
  const currentSessionRef = useRef<OralExamSession | null>(null);
  const isDirtyRef = useRef<boolean>(false);
  currentSessionRef.current = currentSession;
  isDirtyRef.current = isDirty;

  // Create session wizard state (Admin Only)
  const [subjectScopeDraft, setSubjectScopeDraft] = useState<OralExamSubjectScope>('ENGLISH_ONLY');
  const [criteriaLabelsDraft, setCriteriaLabelsDraft] = useState<OralExamCriteriaLabels>(() =>
    getDefaultCriteriaLabels('BAHASA')
  );
  const [rosterSourceMode, setRosterSourceMode] = useState<RosterSourceMode>('OFFICIAL_GROUP');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [groupChecklistSearch, setGroupChecklistSearch] = useState<string>('');
  const hasSeededGroupChecklistRef = useRef<boolean>(false);
  const lastSyncedTrackAssignmentKeyRef = useRef<string>('');
  const [selectedClass, setSelectedClass] = useState<string>('7');
  const [selectedExaminerUserId, setSelectedExaminerUserId] = useState<string>('');
  const [examinerName, setExaminerName] = useState<string>('');
  const [examinerNppDraft, setExaminerNppDraft] = useState<string | null>(null);
  const [useManualExaminerInput, setUseManualExaminerInput] = useState<boolean>(false);
  const [roomNumber, setRoomNumber] = useState<string>('Ruang 01');
  const [sessionTitle, setSessionTitle] = useState<string>('');
  const [sessionDate, setSessionDate] = useState<string>(() => resolveDefaultOralExamDate());
  const oralPeriodStatus = getOralExamPeriodStatus();
  const [isCreatingLoading, setIsCreatingLoading] = useState<boolean>(false);

  // Assess screen controls
  const [activeStudentIndex, setActiveStudentIndex] = useState<number>(0);
  const [activeLanguageTab, setActiveLanguageTab] = useState<'english' | 'arabic'>('english');
  const [showRubricGuide, setShowRubricGuide] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNASSESSED' | 'ASSESSED'>('ALL');
  const [scoreDrafts, setScoreDrafts] = useState<Record<string, string>>({});
  const [isExporting, setIsExporting] = useState<boolean>(false);

  // Mobile bottom-sheet dialogs
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    tone?: 'danger' | 'primary';
    onConfirm: () => void;
    secondaryLabel?: string;
    onSecondary?: () => void;
  } | null>(null);
  const [addStudentDialogOpen, setAddStudentDialogOpen] = useState<boolean>(false);
  const [newStudentNameDraft, setNewStudentNameDraft] = useState<string>('');

  // Lock background scroll only when rendered as popup modal
  useEffect(() => {
    if (displayMode !== 'modal' || !isOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, displayMode]);

  // Smoothly scroll inline confirm/add form into view when using non-popup page mode
  useEffect(() => {
    if (displayMode === 'page' && (confirmDialog || addStudentDialogOpen) && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [displayMode, confirmDialog, addStudentDialogOpen]);

  const loadSessions = useCallback(async () => {
    setIsLoadingSessions(true);
    setLoadError(null);
    try {
      const list = await OralExamRepository.getAllSessions(activeAcademicYear, token || undefined);
      setSessions(list);
      return list;
    } catch (err) {
      console.warn('Gagal memuat sesi ujian lisan dari Supabase:', err);
      setLoadError('Data ujian lisan belum dapat dimuat dari server. Periksa koneksi internet lalu coba lagi.');
      return [];
    } finally {
      setIsLoadingSessions(false);
    }
  }, [activeAcademicYear, token]);

  const loadAssignments = useCallback(async () => {
    setIsLoadingAssignments(true);
    try {
      const [list, loadedStaff] = await Promise.all([
        OralExamAssignmentRepository.getAssignments(activeAcademicYear, token || undefined),
        isAdminControl
          ? OralExamAssignmentRepository.getStaffDirectory(token || '')
          : Promise.resolve<UserProfile[]>([]),
      ]);
      if (isAdminControl) {
        setStaffDirectory(loadedStaff);
        setAllAssignments(hydrateOralExamAssignmentsWithTeachers(list, loadedStaff));
      } else {
        setAllAssignments(list);
      }
      return list;
    } finally {
      setIsLoadingAssignments(false);
    }
  }, [activeAcademicYear, isAdminControl, token]);

  // Reset modal entry state cleanly when opened + listen for cloud assignment & session updates
  useEffect(() => {
    if (!isOpen) return;
    loadSessions();
    loadAssignments();
    setScreen('LIST');
    setReturnScreenAfterAssess('LIST');
    isDirtyRef.current = false;
    setIsDirty(false);
    setUnsavedStudentIds([]);
    setLastAutoSaveError(null);
    setScoreDrafts({});
    setIsAdminSetupOpen(false);

    const handleAssignmentsChanged = () => {
      loadAssignments();
    };
    const handleSessionsChanged = () => {
      loadSessions();
    };
    let lastOralVisibilitySyncMs = Date.now();
    const handleVisibilityOrOnline = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastOralVisibilitySyncMs < 300000) return;
      lastOralVisibilitySyncMs = now;
      loadSessions();
      loadAssignments();
    };

    window.addEventListener(ORAL_EXAM_ASSIGNMENTS_CHANGED_EVENT, handleAssignmentsChanged);
    window.addEventListener(ORAL_EXAM_CHANGED_EVENT, handleSessionsChanged);
    window.addEventListener('smart_absensi_teachers_updated', handleAssignmentsChanged);
    window.addEventListener('online', handleVisibilityOrOnline);
    document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    return () => {
      window.removeEventListener(ORAL_EXAM_ASSIGNMENTS_CHANGED_EVENT, handleAssignmentsChanged);
      window.removeEventListener(ORAL_EXAM_CHANGED_EVENT, handleSessionsChanged);
      window.removeEventListener('smart_absensi_teachers_updated', handleAssignmentsChanged);
      window.removeEventListener('online', handleVisibilityOrOnline);
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
    };
  }, [isOpen, loadSessions, loadAssignments]);

  const guruAssignments = useMemo(
    () =>
      findAssignmentsForTeacher(allAssignments, user).map((assignment) =>
        resolveAssignmentDisplayForUser(assignment, user)
      ),
    [allAssignments, user]
  );

  const canEditSession = useCallback(
    (session: OralExamSession | null): boolean => {
      if (!session) return false;
      if (isAdminControl) return true;
      const sessionTrack = getOralExamSessionTrack(session);
      const matchingAssignment = session.groupId
        ? guruAssignments.find((a) => a.id === session.groupId)
        : guruAssignments.find(
            (a) =>
              (a.examinerUserId &&
                session.examinerUserId &&
                a.examinerUserId === session.examinerUserId) ||
              isPersonNameMatch(a.examinerName, session.examinerName)
          );
      if (
        matchingAssignment &&
        Array.isArray(matchingAssignment.examTracks) &&
        matchingAssignment.examTracks.length > 0 &&
        !matchingAssignment.examTracks.includes(sessionTrack)
      ) {
        return false;
      }
      const ownedGroupIds = new Set(guruAssignments.map((a) => a.id));
      if (session.groupId && ownedGroupIds.has(session.groupId)) return true;
      if (session.examinerUserId && user?.id && session.examinerUserId === user.id) return true;
      if (user?.full_name && isPersonNameMatch(session.examinerName, user.full_name)) {
        return true;
      }
      return false;
    },
    [isAdminControl, guruAssignments, user?.id, user?.full_name]
  );

  // Determine active teacher assignment in GURU mode
  useEffect(() => {
    if (!isOpen) {
      lastSyncedTrackAssignmentKeyRef.current = '';
      return;
    }
    if (!isAdminControl && guruAssignments.length > 0) {
      const stillValid = guruAssignments.some((a) => a.id === selectedAssignmentId);
      const chosen = stillValid
        ? guruAssignments.find((a) => a.id === selectedAssignmentId)!
        : guruAssignments[0];
      if (chosen.id !== selectedAssignmentId) {
        setSelectedAssignmentId(chosen.id);
      }
      const tracks = Array.isArray(chosen.examTracks) ? chosen.examTracks : [];
      const syncKey = `${chosen.id}:${tracks.join(',')}`;
      if (lastSyncedTrackAssignmentKeyRef.current !== syncKey) {
        lastSyncedTrackAssignmentKeyRef.current = syncKey;
        if (tracks.length > 0) {
          setActiveTrack((prev) => (tracks.includes(prev) ? prev : tracks[0]));
        }
      }
    }
  }, [isOpen, isAdminControl, guruAssignments, selectedAssignmentId]);

  const activeGuruAssignment = useMemo(
    () => guruAssignments.find((a) => a.id === selectedAssignmentId) || guruAssignments[0] || null,
    [guruAssignments, selectedAssignmentId]
  );

  // Sync admin create wizard defaults when assignments finish loading
  const activeSelectableAssignments = useMemo(() => {
    const actives = allAssignments.filter((a) => a.isActive !== false);
    return actives.length > 0 ? actives : allAssignments;
  }, [allAssignments]);

  const trackSelectableAssignments = useMemo(
    () =>
      activeSelectableAssignments.filter(
        (a) =>
          !Array.isArray(a.examTracks) ||
          a.examTracks.length === 0 ||
          a.examTracks.includes(activeTrack)
      ),
    [activeSelectableAssignments, activeTrack]
  );

  useEffect(() => {
    if (activeSelectableAssignments.length === 0) return;
    if (!selectedGroupId || !activeSelectableAssignments.some((a) => a.id === selectedGroupId)) {
      const matchedGroup = findMatchingOfficialOralGroup(user?.full_name);
      const firstId = matchedGroup?.id && activeSelectableAssignments.some((a) => a.id === matchedGroup.id)
        ? matchedGroup.id
        : activeSelectableAssignments[0].id;
      setSelectedGroupId(firstId);
    }
    if (!hasSeededGroupChecklistRef.current) {
      hasSeededGroupChecklistRef.current = true;
      setSelectedGroupIds(trackSelectableAssignments.map((a) => a.id));
    }
  }, [activeSelectableAssignments, trackSelectableAssignments, selectedGroupId, user?.full_name]);

  // Reconcile any pre-update SMA sessions in memory against full SMA assignments
  const syncedSessions = useMemo(
    () => reconcileOfficialOralExamSessions(sessions, allAssignments),
    [sessions, allAssignments]
  );

  // Sessions filtered STRICTLY by active track (Bahasa vs BTQ separated)
  const trackSessions = useMemo(
    () => syncedSessions.filter((s) => getOralExamSessionTrack(s) === activeTrack),
    [syncedSessions, activeTrack]
  );

  const existingTrackGroupIds = useMemo(
    () => new Set(trackSessions.map((s) => s.groupId).filter(Boolean) as string[]),
    [trackSessions]
  );

  const selectedAssignments = useMemo(
    () => trackSelectableAssignments.filter((a) => selectedGroupIds.includes(a.id)),
    [trackSelectableAssignments, selectedGroupIds]
  );

  const filteredChecklistAssignments = useMemo(() => {
    const q = groupChecklistSearch.trim().toLowerCase();
    if (!q) return trackSelectableAssignments;
    return trackSelectableAssignments.filter(
      (g) =>
        g.examinerName.toLowerCase().includes(q) ||
        g.roomNumber.toLowerCase().includes(q) ||
        g.className.toLowerCase().includes(q)
    );
  }, [trackSelectableAssignments, groupChecklistSearch]);

  const totalSelectedStudentCount = useMemo(
    () => selectedAssignments.reduce((acc, grp) => acc + grp.students.length, 0),
    [selectedAssignments]
  );

  const bahasaCount = useMemo(
    () => syncedSessions.filter((s) => getOralExamSessionTrack(s) === 'BAHASA').length,
    [syncedSessions]
  );
  const btqCount = useMemo(
    () => syncedSessions.filter((s) => getOralExamSessionTrack(s) === 'BTQ').length,
    [syncedSessions]
  );
  const personalBahasaCount = useMemo(
    () => syncedSessions.filter((s) => getOralExamSessionTrack(s) === 'BAHASA' && canEditSession(s)).length,
    [syncedSessions, canEditSession]
  );
  const personalBtqCount = useMemo(
    () => syncedSessions.filter((s) => getOralExamSessionTrack(s) === 'BTQ' && canEditSession(s)).length,
    [syncedSessions, canEditSession]
  );

  const selectedAdminAssignment = useMemo(
    () =>
      selectedAssignments[0] ||
      allAssignments.find((g) => g.id === selectedGroupId) ||
      activeSelectableAssignments[0] ||
      null,
    [selectedAssignments, allAssignments, selectedGroupId, activeSelectableAssignments]
  );

  const existingSessionForActiveGuruTrack = useMemo(() => {
    if (!activeGuruAssignment) return null;
    const sameTrack = syncedSessions.filter((s) => getOralExamSessionTrack(s) === activeTrack);
    return (
      sameTrack.find((s) => s.groupId && s.groupId === activeGuruAssignment.id) ||
      sameTrack.find(
        (s) =>
          s.examinerUserId &&
          activeGuruAssignment.examinerUserId &&
          s.examinerUserId === activeGuruAssignment.examinerUserId &&
          (!s.roomNumber || !activeGuruAssignment.roomNumber || s.roomNumber === activeGuruAssignment.roomNumber)
      ) ||
      sameTrack.find(
        (s) =>
          isPersonNameMatch(s.examinerName, activeGuruAssignment.examinerName) &&
          (!s.roomNumber || !activeGuruAssignment.roomNumber || s.roomNumber === activeGuruAssignment.roomNumber)
      ) ||
      null
    );
  }, [syncedSessions, activeGuruAssignment, activeTrack]);

  const applySingleGroupDraft = (grp: OralExamAssignment, track: OralExamTrack = activeTrack) => {
    setSelectedGroupId(grp.id);
    setSelectedExaminerUserId(grp.examinerUserId || '');
    setExaminerName(grp.examinerName);
    setExaminerNppDraft(grp.examinerNpp || null);
    setUseManualExaminerInput(!grp.examinerUserId && Boolean(grp.examinerName));
    setRoomNumber(grp.roomNumber);
    setSelectedClass(grp.className);
    setCriteriaLabelsDraft(
      resolveCriteriaLabels(track === 'BAHASA' ? grp.bahasaCriteria : grp.btqCriteria, track)
    );
  };

  const openCreateScreen = (track: OralExamTrack = activeTrack) => {
    if (!isAdminControl) return;
    setActiveTrack(track);
    setSubjectScopeDraft(track === 'BAHASA' ? 'ENGLISH_ONLY' : 'BOTH');
    setSessionTitle('');
    setSessionDate(resolveDefaultOralExamDate());
    setGroupChecklistSearch('');
    const eligibleForTrack = activeSelectableAssignments.filter(
      (g) => !Array.isArray(g.examTracks) || g.examTracks.length === 0 || g.examTracks.includes(track)
    );
    const allIds = eligibleForTrack.map((g) => g.id);
    setSelectedGroupIds(allIds);
    const targetGrp =
      (selectedAdminAssignment && eligibleForTrack.some((g) => g.id === selectedAdminAssignment.id)
        ? selectedAdminAssignment
        : null) ||
      eligibleForTrack[0] ||
      null;
    const grpCriteria = targetGrp
      ? resolveCriteriaLabels(track === 'BAHASA' ? targetGrp.bahasaCriteria : targetGrp.btqCriteria, track)
      : getDefaultCriteriaLabels(track);
    setCriteriaLabelsDraft(grpCriteria);
    if (targetGrp) {
      setRosterSourceMode('OFFICIAL_GROUP');
      applySingleGroupDraft(targetGrp, track);
    } else {
      const firstStaff = staffDirectory[0];
      setSelectedExaminerUserId(firstStaff?.id || user?.id || '');
      setExaminerName(firstStaff?.full_name || user?.full_name || 'Guru Penguji');
      setExaminerNppDraft(firstStaff?.nip ?? user?.nip ?? null);
      setUseManualExaminerInput(false);
    }
    setScreen('CREATE');
  };

  const handleToggleGroupChecklist = (groupId: string) => {
    setSelectedGroupIds((prev) => {
      const exists = prev.includes(groupId);
      const next = exists ? prev.filter((id) => id !== groupId) : [...prev, groupId];
      if (next.length === 1) {
        const loneGrp = trackSelectableAssignments.find((g) => g.id === next[0]);
        if (loneGrp) applySingleGroupDraft(loneGrp);
      }
      return next;
    });
  };

  const handleSelectAllGroupChecklists = () => {
    setSelectedGroupIds(trackSelectableAssignments.map((g) => g.id));
  };

  const handleClearAllGroupChecklists = () => {
    setSelectedGroupIds([]);
  };

  const handleSelectExaminerStaff = (staffId: string) => {
    setSelectedExaminerUserId(staffId);
    if (!staffId) {
      setExaminerNppDraft(null);
      return;
    }
    const found = staffDirectory.find((t) => t.id === staffId);
    if (found) {
      setExaminerName(found.full_name);
      setExaminerNppDraft(found.nip || null);
      setUseManualExaminerInput(false);
    }
  };

  const handleOpenSession = (
    session: OralExamSession,
    initialStudentIndex?: number,
    preferredViewMode?: AssessViewMode
  ) => {
    let cloned: OralExamSession = JSON.parse(JSON.stringify(session));
    const scope = getEffectiveSubjectScope(cloned);
    const editable = canEditSession(cloned);

    let restoredUnsavedIds: string[] = [];
    const localDraft = editable ? readOralExamLocalDraft(cloned.id) : null;
    if (localDraft && localDraft.students.length > 0) {
      const cloudUpdatedMs = cloned.updatedAt ? Date.parse(cloned.updatedAt) : 0;
      const draftIsNewer = Number.isNaN(cloudUpdatedMs) || localDraft.savedAtMs > cloudUpdatedMs;
      if (draftIsNewer) {
        const cloudById = new Map(cloned.students.map((st) => [st.studentId, st]));
        const changedIds = localDraft.students
          .filter((draftSt) => {
            const cloudSt = cloudById.get(draftSt.studentId);
            return !cloudSt || JSON.stringify(cloudSt) !== JSON.stringify(draftSt);
          })
          .map((st) => st.studentId);
        if (changedIds.length > 0 || localDraft.students.length !== cloned.students.length) {
          cloned = { ...cloned, students: localDraft.students };
          restoredUnsavedIds = changedIds;
          showToast(
            'info',
            'Draf Nilai Lokal Dipulihkan',
            'Perubahan nilai yang belum sempat tersinkron ke cloud berhasil dipulihkan.'
          );
        } else {
          clearOralExamLocalDraft(cloned.id);
        }
      } else {
        clearOralExamLocalDraft(cloned.id);
      }
    }

    let resolvedIndex = 0;
    if (typeof initialStudentIndex === 'number') {
      resolvedIndex = Math.max(0, Math.min(initialStudentIndex, Math.max(0, cloned.students.length - 1)));
    } else if (editable && cloned.students.length > 0) {
      const nextUnassessedIdx = cloned.students.findIndex(
        (st) => !isStudentOralExamCompleted(st, cloned.templateType, scope)
      );
      resolvedIndex = nextUnassessedIdx >= 0 ? nextUnassessedIdx : 0;
    }
    editVersionRef.current += 1;
    currentSessionRef.current = cloned;
    const hasRestoredChanges = restoredUnsavedIds.length > 0;
    isDirtyRef.current = hasRestoredChanges;
    setReturnScreenAfterAssess(screen === 'ALL_RECAP' ? 'ALL_RECAP' : 'LIST');
    setActiveTrack(getOralExamSessionTrack(cloned));
    setCurrentSession(cloned);
    setActiveLanguageTab(scope === 'ARABIC_ONLY' ? 'arabic' : 'english');
    setActiveStudentIndex(resolvedIndex);
    setAssessViewMode(preferredViewMode || (editable ? 'FOCUS' : 'ALL'));
    setSearchQuery('');
    setStatusFilter('ALL');
    setScoreDrafts({});
    setUnsavedStudentIds(restoredUnsavedIds);
    setLastAutoSaveError(null);
    setIsDirty(hasRestoredChanges);
    setScreen('ASSESS');
  };

  const handleLaunchReadyAssignmentSession = async (
    assignment: OralExamAssignment,
    track: OralExamTrack = activeTrack
  ) => {
    if (isOpeningSession) return;
    setIsOpeningSession(true);
    try {
      const session = await OralExamRepository.openOrSyncAssignedSession(
        {
          assignment,
          track,
          academicYear: activeAcademicYear,
          semester: activeSemester,
          examinerNpp: user?.nip ?? assignment.examinerNpp ?? null,
          date: resolveDefaultOralExamDate(),
        },
        token || undefined
      );
      await loadSessions();
      handleOpenSession(session);
    } catch (err: any) {
      showToast(
        'error',
        'Gagal Memuat Sesi dari Supabase',
        err?.message || 'Periksa koneksi internet Anda lalu coba kembali.'
      );
    } finally {
      setIsOpeningSession(false);
    }
  };

  const handleCreateSessionSubmit = async () => {
    if (rosterSourceMode === 'OFFICIAL_GROUP' && selectedAssignments.length === 0) {
      showToast(
        'error',
        'Pilih Minimal 1 Penguji',
        'Centang minimal satu kelompok penguji pada Langkah 2 terlebih dahulu.'
      );
      return;
    }

    setIsCreatingLoading(true);
    try {
      const resolvedCriteria = resolveCriteriaLabels(criteriaLabelsDraft, activeTrack);

      // Batch creation when > 1 examiners are checked
      if (rosterSourceMode === 'OFFICIAL_GROUP' && selectedAssignments.length > 1) {
        const batchResult = await OralExamRepository.openOrSyncBatchSessions(
          {
            assignments: selectedAssignments,
            track: activeTrack,
            academicYear: activeAcademicYear,
            semester: activeSemester,
            date: sessionDate,
            subjectScopeOverride: subjectScopeDraft,
            criteriaLabelsOverride: resolvedCriteria,
          },
          token || undefined
        );

        await loadSessions();
        setScreen('LIST');
        showToast(
          'success',
          'Semua Penguji Terpilih Tersimpan di Supabase',
          `${batchResult.createdCount} sesi baru dibuat & ${batchResult.syncedCount} sesi disinkronkan (${totalSelectedStudentCount} siswa).`
        );
        return;
      }

      const templateType: OralExamTemplateType =
        activeTrack === 'BAHASA' ? 'BAHASA_INGGRIS_ARAB' : 'BTQ_HAFALAN';

      let targetClassName = selectedClass;
      let targetRoomNumber = roomNumber.trim() || 'Ruang 01';
      let targetExaminerName = examinerName.trim() || user?.full_name || 'Guru Penguji';
      let targetExaminerNpp: string | null = examinerNppDraft ?? user?.nip ?? null;
      let groupId: string | null = null;
      let classStudents: Array<{
        studentId: string;
        studentName: string;
        nisn?: string;
        className?: string;
        btqScope?: OralExamBtqScope;
      }> = [];

      const singleSelectedGrp = selectedAssignments[0] || selectedAdminAssignment;
      if (rosterSourceMode === 'OFFICIAL_GROUP' && singleSelectedGrp) {
        targetClassName = singleSelectedGrp.className;
        targetRoomNumber = roomNumber.trim() || singleSelectedGrp.roomNumber;
        targetExaminerName = examinerName.trim() || singleSelectedGrp.examinerName;
        targetExaminerNpp = examinerNppDraft ?? singleSelectedGrp.examinerNpp ?? null;
        groupId = singleSelectedGrp.id;
        classStudents = singleSelectedGrp.students.map((s) => ({
          studentId: s.studentId,
          studentName: s.studentName,
          nisn: s.nisn,
          className: s.className || singleSelectedGrp.className,
          ...(s.btqScope ? { btqScope: s.btqScope } : {}),
        }));
      } else {
        try {
          const allStudents = await StudentRepository.getStudents();
          const normTarget = normalizeClassCode(selectedClass);
          classStudents = allStudents
            .filter((st: StudentItem) => {
              const rawCls = st.className || '';
              if (areClassCodesEqual(rawCls, selectedClass)) return true;
              const normCls = normalizeClassCode(rawCls);
              if (normTarget === '7' && (normCls === '7' || normCls === '7A' || normCls === '7B')) {
                return true;
              }
              return false;
            })
            .map((st: StudentItem) => ({
              studentId: st.id,
              studentName: st.fullName || 'Siswa',
              nisn: st.nisn || undefined,
              className: st.className || selectedClass,
            }));
        } catch (err) {
          console.warn('Gagal memuat siswa dari master:', err);
        }

        if (classStudents.length === 0) {
          classStudents = [
            { studentId: `manual_${Date.now()}_1`, studentName: 'Siswa Contoh 1', className: selectedClass },
            { studentId: `manual_${Date.now()}_2`, studentName: 'Siswa Contoh 2', className: selectedClass },
          ];
          showToast(
            'info',
            'Data Kelas Belum Tersedia di Master',
            'Sesi dibuat dengan baris contoh. Anda dapat menambah nama siswa dengan tombol "+ Siswa".'
          );
        }
      }

      const defaultTitle =
        templateType === 'BAHASA_INGGRIS_ARAB'
          ? `Ujian Lisan ${getScopeLabel(templateType, subjectScopeDraft)} - ${targetClassName === 'SMA' ? 'SMA' : `Kelas ${targetClassName}`}`
          : `Penilaian ${getScopeLabel(templateType, subjectScopeDraft)} - ${targetClassName === 'SMA' ? 'SMA' : `Kelas ${targetClassName}`}`;

      const created = await OralExamRepository.createNewSession(
        {
          templateType,
          subjectScope: subjectScopeDraft,
          criteriaLabels: resolveCriteriaLabels(criteriaLabelsDraft, activeTrack),
          groupId,
          title: sessionTitle.trim() || defaultTitle,
          academicYear: activeAcademicYear,
          semester: activeSemester,
          examinerUserId:
            selectedExaminerUserId ||
            (rosterSourceMode === 'OFFICIAL_GROUP' ? selectedAdminAssignment?.examinerUserId : null) ||
            null,
          examinerName: targetExaminerName,
          examinerNpp: targetExaminerNpp,
          roomNumber: targetRoomNumber,
          className: targetClassName,
          date: sessionDate,
          students: classStudents,
        },
        token || undefined
      );

      await loadSessions();
      handleOpenSession(created);
      showToast(
        'success',
        'Sesi Tersimpan di Supabase',
        `${created.students.length} peserta (${targetRoomNumber}) siap dinilai.`
      );
    } catch (err: any) {
      showToast(
        'error',
        'Gagal Membuat Sesi di Supabase',
        err?.message || 'Pastikan Anda masih login dan koneksi internet aktif.'
      );
    } finally {
      setIsCreatingLoading(false);
    }
  };

  // --- Unified 3-Criteria Direct Scoring Handlers ---
  const markSessionDirty = useCallback((nextSession: OralExamSession, modifiedStudentId?: string) => {
    editVersionRef.current += 1;
    currentSessionRef.current = nextSession;
    isDirtyRef.current = true;
    setCurrentSession(nextSession);
    setIsDirty(true);
    setLastAutoSaveError(null);
    writeOralExamLocalDraft(nextSession);
    if (modifiedStudentId) {
      setUnsavedStudentIds((prev) =>
        prev.includes(modifiedStudentId) ? prev : [...prev, modifiedStudentId]
      );
    }
  }, []);

  const applySubjectCriteriaTuple = (
    studentIndex: number,
    subjectKey: OralExamSubjectScoreKey,
    nextScoresInput: ReadonlyArray<number | null>
  ) => {
    if (!currentSession || studentIndex < 0 || studentIndex >= currentSession.students.length) return;
    const updatedStudents = [...currentSession.students];
    const target = { ...updatedStudents[studentIndex] };
    const calc = calculateCriteriaAverageAndPredicate(nextScoresInput);

    if (subjectKey === 'english') {
      target.englishCriteria = calc.scores;
      target.englishScore = calc.averageScore;
      target.englishPredicate = calc.predicate;
      target.englishAssessed = calc.isComplete;
    } else if (subjectKey === 'arabic') {
      target.arabicCriteria = calc.scores;
      target.arabicScore = calc.averageScore;
      target.arabicPredicate = calc.predicate;
      target.arabicAssessed = calc.isComplete;
    } else if (subjectKey === 'btq') {
      target.btqCriteria = calc.scores;
      target.btqScore = calc.averageScore;
      target.btqPredicate = calc.predicate;
    } else {
      target.hafalanCriteria = calc.scores;
      target.hafalanScore = calc.averageScore;
      target.hafalanPredicate = calc.predicate;
    }

    updatedStudents[studentIndex] = target;
    markSessionDirty({ ...currentSession, students: updatedStudents }, target.studentId);
  };

  const clearStudentSubjectDrafts = (studentId: string, subjectKey: OralExamSubjectScoreKey) => {
    setScoreDrafts((prev) => {
      const next = { ...prev };
      for (const idx of [0, 1, 2] as const) {
        delete next[`${studentId}:${subjectKey}:${idx}`];
      }
      return next;
    });
  };

  const applySubjectCriteriaValue = (
    studentIndex: number,
    subjectKey: OralExamSubjectScoreKey,
    criterionIndex: 0 | 1 | 2,
    scoreValue: number | null
  ) => {
    if (!currentSession || studentIndex < 0 || studentIndex >= currentSession.students.length) return;
    const target = currentSession.students[studentIndex];
    const existingCriteria =
      subjectKey === 'english'
        ? target.englishCriteria
        : subjectKey === 'arabic'
          ? target.arabicCriteria
          : subjectKey === 'btq'
            ? target.btqCriteria
            : target.hafalanCriteria;

    const nextScores = normalizeCriteriaScores(existingCriteria);
    nextScores[criterionIndex] = scoreValue;
    applySubjectCriteriaTuple(studentIndex, subjectKey, nextScores);
  };

  const handleCriterionScoreChange = (
    studentIndex: number,
    subjectKey: OralExamSubjectScoreKey,
    criterionIndex: 0 | 1 | 2,
    valStr: string
  ) => {
    if (!currentSession || studentIndex < 0 || studentIndex >= currentSession.students.length) return;
    const student = currentSession.students[studentIndex];
    const draftKey = `${student.studentId}:${subjectKey}:${criterionIndex}`;
    const trimmed = valStr.trim();

    if (trimmed === '') {
      setScoreDrafts((prev) => {
        const next = { ...prev };
        delete next[draftKey];
        return next;
      });
      applySubjectCriteriaValue(studentIndex, subjectKey, criterionIndex, null);
      return;
    }

    const normalizedStr = trimmed.replace(/,/g, '.');
    if (!/^\d*(?:\.\d*)?$/.test(normalizedStr)) {
      return;
    }

    setScoreDrafts((prev) => ({ ...prev, [draftKey]: valStr }));
    if (normalizedStr === '.' || normalizedStr.endsWith('.')) {
      return;
    }

    const numeric = Number(normalizedStr);
    if (Number.isNaN(numeric) || !Number.isFinite(numeric)) {
      return;
    }

    const clamped = Math.round(Math.max(0, Math.min(100, numeric)) * 100) / 100;
    applySubjectCriteriaValue(studentIndex, subjectKey, criterionIndex, clamped);
  };

  const handleCriterionScoreBlur = (
    studentId: string,
    subjectKey: OralExamSubjectScoreKey,
    criterionIndex: 0 | 1 | 2
  ) => {
    const draftKey = `${studentId}:${subjectKey}:${criterionIndex}`;
    setScoreDrafts((prev) => {
      if (!(draftKey in prev)) return prev;
      const next = { ...prev };
      delete next[draftKey];
      return next;
    });
  };

  const handleApplyCriterionQuickScore = (
    studentIndex: number,
    subjectKey: OralExamSubjectScoreKey,
    criterionIndex: 0 | 1 | 2,
    scoreValue: number
  ) => {
    if (!currentSession || studentIndex < 0 || studentIndex >= currentSession.students.length) return;
    const student = currentSession.students[studentIndex];
    const draftKey = `${student.studentId}:${subjectKey}:${criterionIndex}`;
    setScoreDrafts((prev) => {
      if (!(draftKey in prev)) return prev;
      const next = { ...prev };
      delete next[draftKey];
      return next;
    });
    applySubjectCriteriaValue(studentIndex, subjectKey, criterionIndex, scoreValue);
  };

  const handleClearSubjectCriteria = (
    studentIndex: number,
    subjectKey: OralExamSubjectScoreKey
  ) => {
    if (!currentSession || studentIndex < 0 || studentIndex >= currentSession.students.length) return;
    clearStudentSubjectDrafts(currentSession.students[studentIndex].studentId, subjectKey);
    applySubjectCriteriaTuple(studentIndex, subjectKey, [null, null, null]);
  };

  const handleApplyUniformScoreToCriteria = (
    studentIndex: number,
    subjectKey: OralExamSubjectScoreKey,
    scoreValue: number
  ) => {
    if (!currentSession || studentIndex < 0 || studentIndex >= currentSession.students.length) return;
    clearStudentSubjectDrafts(currentSession.students[studentIndex].studentId, subjectKey);
    const clamped = Math.round(Math.max(0, Math.min(100, scoreValue)) * 100) / 100;
    applySubjectCriteriaTuple(studentIndex, subjectKey, [clamped, clamped, clamped]);
  };

  const handleNotesChange = (studentIndex: number, notes: string) => {
    if (!currentSession || studentIndex < 0 || studentIndex >= currentSession.students.length) return;
    const updatedStudents = [...currentSession.students];
    updatedStudents[studentIndex] = { ...updatedStudents[studentIndex], notes };
    markSessionDirty(
      { ...currentSession, students: updatedStudents },
      updatedStudents[studentIndex].studentId
    );
  };

  const handleStudentBtqScopeChange = (studentIndex: number, nextScope: OralExamBtqScope) => {
    if (!currentSession || studentIndex < 0 || studentIndex >= currentSession.students.length) return;
    const updatedStudents = [...currentSession.students];
    updatedStudents[studentIndex] = {
      ...updatedStudents[studentIndex],
      btqScope: nextScope,
    };
    markSessionDirty(
      { ...currentSession, students: updatedStudents },
      updatedStudents[studentIndex].studentId
    );
  };

  const handleConfirmAddStudent = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!currentSession) return;
    const trimmed = newStudentNameDraft.trim();
    if (!trimmed) {
      showToast('error', 'Nama Siswa Wajib Diisi', 'Masukkan nama lengkap siswa sebelum menambahkan.');
      return;
    }

    const isBahasa = currentSession.templateType === 'BAHASA_INGGRIS_ARAB';
    const newRecord: OralExamStudentRecord = {
      studentId: `manual_${Date.now()}`,
      studentName: trimmed,
      className: currentSession.className,
      ...(isBahasa
        ? {
            englishCriteria: [null, null, null],
            englishScore: null,
            englishPredicate: null,
            englishAssessed: false,
            arabicCriteria: [null, null, null],
            arabicScore: null,
            arabicPredicate: null,
            arabicAssessed: false,
          }
        : {
            btqCriteria: [null, null, null],
            btqScore: null,
            btqPredicate: null,
            hafalanCriteria: [null, null, null],
            hafalanScore: null,
            hafalanPredicate: null,
          }),
    };

    const updated = [...currentSession.students, newRecord];
    markSessionDirty({ ...currentSession, students: updated }, newRecord.studentId);
    setActiveStudentIndex(updated.length - 1);
    setAddStudentDialogOpen(false);
    setNewStudentNameDraft('');
    showToast('success', 'Siswa Ditambahkan', `${trimmed} berhasil ditambahkan ke daftar ujian.`);
  };

  const handleRemoveStudent = (idx: number) => {
    if (!currentSession || idx < 0 || idx >= currentSession.students.length) return;
    const target = currentSession.students[idx];
    setConfirmDialog({
      title: 'Hapus Peserta Ujian?',
      message: `Hapus ${target.studentName} dari sesi penilaian ini?`,
      confirmLabel: 'Ya, Hapus',
      tone: 'danger',
      onConfirm: () => {
        setConfirmDialog(null);
        setCurrentSession((prev) => {
          if (!prev) return prev;
          const updated = prev.students.filter((st, i) => !(st.studentId === target.studentId && i === idx));
          const nextSess = { ...prev, students: updated };
          editVersionRef.current += 1;
          currentSessionRef.current = nextSess;
          isDirtyRef.current = true;
          writeOralExamLocalDraft(nextSess);
          setActiveStudentIndex((currIdx) => Math.max(0, Math.min(currIdx, updated.length - 1)));
          return nextSess;
        });
        setIsDirty(true);
      },
    });
  };

  const handleSaveSession = useCallback(async (silentToast = false): Promise<boolean> => {
    const sessionSnapshot = currentSessionRef.current;
    if (!sessionSnapshot || isSavingSessionRef.current) return false;
    const versionAtStart = editVersionRef.current;
    isSavingSessionRef.current = true;
    setIsSavingSession(true);
    try {
      const saved = await OralExamRepository.saveSession(sessionSnapshot, token || undefined);
      setLastAutoSaveError(null);
      if (editVersionRef.current === versionAtStart) {
        clearOralExamLocalDraft(saved.id);
        currentSessionRef.current = saved;
        isDirtyRef.current = false;
        setCurrentSession(saved);
        setIsDirty(false);
        setUnsavedStudentIds([]);
        setScoreDrafts({});
        await loadSessions();
        AutoUpdateService.applyPendingUpdateIfClean();
      } else {
        // Pengguna terus menginput nilai saat request berlangsung; pertahankan edit terbaru
        const liveStudents = currentSessionRef.current?.students || [];
        const savedById = new Map(saved.students.map((st) => [st.studentId, st]));
        const remainingUnsaved = liveStudents
          .filter((st) => {
            const savedSt = savedById.get(st.studentId);
            return !savedSt || JSON.stringify(savedSt) !== JSON.stringify(st);
          })
          .map((st) => st.studentId);
        setUnsavedStudentIds(remainingUnsaved);
        await loadSessions();
      }
      if (!silentToast) {
        showToast(
          'success',
          'Tersimpan di Supabase Cloud',
          'Seluruh nilai ujian lisan tersimpan permanen ke server Supabase.'
        );
      }
      return true;
    } catch (err: any) {
      const errMsg = err?.message || 'Periksa koneksi internet Anda lalu tekan Simpan Nilai lagi.';
      setLastAutoSaveError(errMsg);
      if (!silentToast) {
        showToast(
          'error',
          'Gagal Menyimpan ke Supabase',
          errMsg
        );
      }
      return false;
    } finally {
      isSavingSessionRef.current = false;
      setIsSavingSession(false);
    }
  }, [loadSessions, showToast, token]);

  // Auto-save debounced ke Supabase setiap 1,2 detik saat ada perubahan nilai aktif
  useEffect(() => {
    if (!isOpen || screen !== 'ASSESS' || !isDirty || isSavingSession || !currentSession) return;
    if (!canEditSession(currentSession)) return;
    const timer = window.setTimeout(() => {
      void handleSaveSession(true);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [canEditSession, currentSession, handleSaveSession, isDirty, isOpen, isSavingSession, screen]);

  // Penjaga reload aplikasi (AutoUpdateService), penutupan tab, & flush saat tab/HP berpindah aplikasi
  useEffect(() => {
    if (!isOpen) return;
    const unregisterAutoUpdateGuard = AutoUpdateService.registerUnsavedGuard(
      'oral-exam-assessment',
      () => isDirtyRef.current
    );

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirtyRef.current) {
        if (currentSessionRef.current) {
          writeOralExamLocalDraft(currentSessionRef.current);
        }
        e.preventDefault();
        e.returnValue = '';
      }
    };

    const handleVisibilityOrPageHide = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        if (isDirtyRef.current && currentSessionRef.current) {
          writeOralExamLocalDraft(currentSessionRef.current);
          if (!isSavingSessionRef.current) {
            void handleSaveSession(true);
          }
        }
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleVisibilityOrPageHide);
    document.addEventListener('visibilitychange', handleVisibilityOrPageHide);
    return () => {
      unregisterAutoUpdateGuard();
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleVisibilityOrPageHide);
      document.removeEventListener('visibilitychange', handleVisibilityOrPageHide);
      AutoUpdateService.applyPendingUpdateIfClean();
    };
  }, [handleSaveSession, isOpen]);

  const handleDeleteSessionById = (sessionToDelete: OralExamSession) => {
    setConfirmDialog({
      title: 'Hapus Sesi Ujian Lisan?',
      message: `Hapus sesi "${sessionToDelete.title}" beserta seluruh nilai siswanya dari Supabase?`,
      confirmLabel: 'Ya, Hapus Sesi',
      tone: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        try {
          await OralExamRepository.deleteSession(sessionToDelete.id, token || undefined);
          if (currentSession?.id === sessionToDelete.id) {
            setCurrentSession(null);
            setScreen('LIST');
          }
          setIsDirty(false);
          setScoreDrafts({});
          await loadSessions();
          showToast('info', 'Sesi Dihapus', 'Sesi penilaian lisan telah dihapus dari Supabase.');
        } catch (err: any) {
          showToast(
            'error',
            'Gagal Menghapus Sesi',
            err?.message || 'Hanya Admin/Operator aktif yang dapat menghapus sesi di server.'
          );
        }
      },
    });
  };

  const handleExportPdf = async () => {
    if (!currentSession) return;
    if (isDirty) {
      const ok = await handleSaveSession(true);
      if (!ok) return;
    }
    try {
      setIsExporting(true);
      const { OralExamExportService } = await import('../../../lib/oral-exam-export.lib');
      await OralExamExportService.exportToPdf(currentSession);
      showToast('success', 'PDF Berhasil Diunduh!', 'Dokumen lembar penilaian resmi siap dicetak.');
    } catch (err) {
      console.error('Failed to export PDF:', err);
      showToast('error', 'Gagal Cetak PDF', 'Terjadi kesalahan saat memproses dokumen PDF.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportDocx = async () => {
    if (!currentSession) return;
    if (isDirty) {
      const ok = await handleSaveSession(true);
      if (!ok) return;
    }
    try {
      setIsExporting(true);
      const { OralExamDocxService } = await import('../../../lib/oral-exam-docx.lib');
      OralExamDocxService.exportToDocx(currentSession);
      showToast('success', 'Word (.docx) Berhasil Diunduh!', 'Format penilaian resmi siap dibuka di Word / WPS.');
    } catch (err) {
      console.error('Failed to export DOCX:', err);
      showToast('error', 'Gagal Ekspor Word', 'Terjadi kesalahan saat membuat dokumen .docx.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportAssignmentBlank = async (
    assignment: OralExamAssignment,
    track: OralExamTrack,
    format: 'DOCX' | 'PDF',
    existingSession?: OralExamSession | null
  ) => {
    try {
      setIsExporting(true);
      const {
        buildOralExamSessionFromAssignment,
        buildSessionsFromAssignments,
        OralExamDocxService,
      } = await import('../../../lib/oral-exam-docx.lib');
      const targetSession =
        (existingSession
          ? buildSessionsFromAssignments([assignment], {
              track,
              academicYear: activeAcademicYear,
              semester: activeSemester,
              existingSessions: [existingSession],
              preferExistingScores: true,
            })[0]
          : null) ||
        buildOralExamSessionFromAssignment(assignment, track, {
          academicYear: activeAcademicYear,
          semester: activeSemester,
        });
      const mode = existingSession ? 'AUTO' : 'BLANK';

      if (format === 'DOCX') {
        OralExamDocxService.exportToDocx(targetSession, { mode });
        showToast(
          'success',
          'Format Word (.docx) Diunduh',
          `${targetSession.roomNumber || targetSession.className} siap dicetak atau diisi manual di Word.`
        );
      } else {
        const { OralExamExportService } = await import('../../../lib/oral-exam-export.lib');
        await OralExamExportService.exportToPdf(targetSession, { mode });
        showToast(
          'success',
          'Format PDF Resmi Diunduh',
          `${targetSession.roomNumber || targetSession.className} siap dicetak untuk penilaian manual.`
        );
      }
    } catch (err) {
      console.error('Failed to export assignment blank:', err);
      showToast('error', 'Gagal Mengunduh Format', 'Terjadi kesalahan saat menyiapkan file penilaian.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportAllTrackBlanks = async (format: 'DOCX' | 'PDF') => {
    try {
      setIsExporting(true);
      const { buildSessionsFromAssignments, OralExamDocxService } = await import('../../../lib/oral-exam-docx.lib');
      const packetSessions = buildSessionsFromAssignments(allAssignments, {
        track: activeTrack,
        academicYear: activeAcademicYear,
        semester: activeSemester,
        existingSessions: trackSessions,
        preferExistingScores: true,
      });
      const fallbackSessions = packetSessions.length > 0 ? packetSessions : trackSessions;
      if (fallbackSessions.length === 0) {
        showToast('info', 'Belum Ada Data Penguji', 'Belum ada daftar penguji aktif untuk jalur ini.');
        return;
      }

      if (format === 'DOCX') {
        OralExamDocxService.exportBatchToDocx(fallbackSessions, {
          label: activeTrack,
        });
        showToast(
          'success',
          'Bundel Format .docx Diunduh',
          `${fallbackSessions.length} lembar penilaian penguji terpisah rapi per halaman.`
        );
      } else {
        const { OralExamExportService } = await import('../../../lib/oral-exam-export.lib');
        await OralExamExportService.exportBatchToPdf(fallbackSessions, {
          label: activeTrack,
        });
        showToast(
          'success',
          'Bundel Format .pdf Diunduh',
          `${fallbackSessions.length} lembar penilaian penguji siap cetak A4.`
        );
      }
    } catch (err) {
      console.error('Failed to export batch blank sheets:', err);
      showToast('error', 'Gagal Mengunduh Bundel', 'Terjadi kesalahan saat memproses bundel format penilaian.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportExcel = async () => {
    if (!currentSession) return;
    if (isDirty) {
      const ok = await handleSaveSession(true);
      if (!ok) return;
    }
    try {
      const { OralExamExportService } = await import('../../../lib/oral-exam-export.lib');
      OralExamExportService.exportToExcel(currentSession);
      showToast('success', 'Excel Berhasil Diunduh!', 'File rekap penilaian .xlsx telah disimpan.');
    } catch (err) {
      console.error('Failed to export Excel:', err);
      showToast('error', 'Gagal Ekspor Excel', 'Terjadi kesalahan saat membuat file Excel.');
    }
  };

  const handleExportAttendanceSheet = async () => {
    if (!currentSession) return;
    try {
      setIsExporting(true);
      const sessTrack = getOralExamSessionTrack(currentSession);
      const sessScope = getEffectiveSubjectScope(currentSession);
      const linked = allAssignments.find((a) => a.id === currentSession.groupId);
      const snapshot: OralExamAssignment = {
        id: linked?.id || currentSession.groupId || currentSession.id,
        examinerUserId: currentSession.examinerUserId ?? linked?.examinerUserId ?? null,
        examinerName: currentSession.examinerName || linked?.examinerName || 'Guru Penguji',
        examinerNpp: currentSession.examinerNpp ?? linked?.examinerNpp ?? null,
        roomNumber: currentSession.roomNumber || linked?.roomNumber || '',
        className: currentSession.className || linked?.className || '',
        examTracks: linked?.examTracks?.length ? linked.examTracks : [sessTrack],
        bahasaScope:
          sessTrack === 'BAHASA' && (sessScope === 'ENGLISH_ONLY' || sessScope === 'ARABIC_ONLY' || sessScope === 'BOTH')
            ? sessScope
            : (linked?.bahasaScope ?? 'ENGLISH_ONLY'),
        btqScope:
          sessTrack === 'BTQ' && (sessScope === 'BTQ_ONLY' || sessScope === 'HAFALAN_ONLY' || sessScope === 'BOTH')
            ? sessScope
            : (linked?.btqScope ?? 'BOTH'),
        students: currentSession.students.map((st) => ({
          studentId: st.studentId,
          studentName: st.studentName,
          nisn: st.nisn,
          className: st.className,
          btqScope: st.btqScope,
        })),
        academicYear: currentSession.academicYear,
        isActive: true,
        updatedAt: currentSession.updatedAt,
      };
      const { OralExamExportService } = await import('../../../lib/oral-exam-export.lib');
      await OralExamExportService.exportAttendanceBatchToPdf([snapshot]);
      showToast('success', 'Daftar Hadir PDF Diunduh!', 'Lembar Daftar Hadir Peserta Ujian Lisan siap dicetak A4.');
    } catch (err) {
      console.error('Failed to export oral exam attendance PDF:', err);
      showToast('error', 'Gagal Cetak Daftar Hadir', 'Terjadi kesalahan saat memproses Daftar Hadir.');
    } finally {
      setIsExporting(false);
    }
  };

  const renderSessionExportActions = () => (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <button
        type="button"
        onClick={handleExportDocx}
        disabled={isExporting}
        className="h-11 px-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#0F172A] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
      >
        <FileText className="w-4 h-4 text-[#0D5C46] shrink-0" />
        <span>Word</span>
      </button>
      <button
        type="button"
        onClick={handleExportPdf}
        disabled={isExporting}
        className="h-11 px-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#0F172A] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
      >
        <SagaPrinterIcon className="w-4 h-4 shrink-0" />
        <span>{isExporting ? 'Proses...' : 'PDF'}</span>
      </button>
      <button
        type="button"
        onClick={handleExportExcel}
        className="h-11 px-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#0F172A] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
      >
        <FileSpreadsheet className="w-4 h-4 text-[#0D5C46] shrink-0" />
        <span>Excel</span>
      </button>
      <button
        type="button"
        onClick={handleExportAttendanceSheet}
        disabled={isExporting}
        className="h-11 px-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#0F172A] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
      >
        <ClipboardList className="w-4 h-4 text-[#0D5C46] shrink-0" />
        <span>Daftar Hadir</span>
      </button>
    </div>
  );

  const navigateWithDirtyGuard = useCallback((action: () => void) => {
    if (isDirty && screen === 'ASSESS' && canEditSession(currentSession)) {
      setConfirmDialog({
        title: 'Simpan Nilai ke Supabase?',
        message: 'Ada nilai ujian yang belum disimpan ke cloud. Pilih "Simpan & Keluar" agar data aman, atau "Buang Perubahan".',
        confirmLabel: 'Simpan & Keluar',
        tone: 'primary',
        onConfirm: async () => {
          const ok = await handleSaveSession(false);
          if (!ok) return;
          setConfirmDialog(null);
          action();
        },
        secondaryLabel: 'Buang Perubahan',
        onSecondary: () => {
          if (currentSession?.id) {
            clearOralExamLocalDraft(currentSession.id);
          }
          setConfirmDialog(null);
          isDirtyRef.current = false;
          setIsDirty(false);
          setUnsavedStudentIds([]);
          setLastAutoSaveError(null);
          setScoreDrafts({});
          action();
        },
      });
      return;
    }
    action();
  }, [canEditSession, currentSession, handleSaveSession, isDirty, screen]);

  const handleBackNavigation = useCallback(() => {
    if (screen === 'LIST') {
      onClose();
      return;
    }
    if (screen === 'ALL_RECAP') {
      setScreen('LIST');
      return;
    }
    navigateWithDirtyGuard(() => {
      const targetScreen = screen === 'ASSESS' ? returnScreenAfterAssess : 'LIST';
      setCurrentSession(null);
      setScreen(targetScreen);
    });
  }, [navigateWithDirtyGuard, onClose, returnScreenAfterAssess, screen]);

  const handleRequestCloseModal = useCallback(() => {
    navigateWithDirtyGuard(() => {
      onClose();
    });
  }, [navigateWithDirtyGuard, onClose]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen && !isAdminSetupOpen) {
        if (confirmDialog) {
          setConfirmDialog(null);
        } else if (addStudentDialogOpen) {
          setAddStudentDialogOpen(false);
        } else {
          handleRequestCloseModal();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isAdminSetupOpen, confirmDialog, addStudentDialogOpen, handleRequestCloseModal]);

  const effectiveScope = useMemo(
    () => (currentSession ? getEffectiveSubjectScope(currentSession) : 'BOTH'),
    [currentSession]
  );

  const isBahasaSession = currentSession?.templateType === 'BAHASA_INGGRIS_ARAB';
  const isCurrentSessionReadOnly = screen === 'ASSESS' && !canEditSession(currentSession);

  const filteredRecapSessions = useMemo(() => {
    const q = recapSearchQuery.trim().toLowerCase();
    return trackSessions.filter((sess) => {
      if (recapClassFilter !== 'ALL' && sess.className !== recapClassFilter) {
        return false;
      }
      if (!q) return true;
      return (
        sess.examinerName.toLowerCase().includes(q) ||
        (sess.roomNumber || '').toLowerCase().includes(q) ||
        sess.className.toLowerCase().includes(q) ||
        sess.title.toLowerCase().includes(q) ||
        sess.students.some((s) => s.studentName.toLowerCase().includes(q))
      );
    });
  }, [trackSessions, recapSearchQuery, recapClassFilter]);

  const recapAvailableClasses = useMemo(() => {
    const clsSet = new Set<string>();
    trackSessions.forEach((sess) => {
      if (sess.className) clsSet.add(sess.className);
    });
    return Array.from(clsSet);
  }, [trackSessions]);

  const flattenedRecapStudents = useMemo(() => {
    const q = recapSearchQuery.trim().toLowerCase();
    const list: Array<{
      session: OralExamSession;
      student: OralExamStudentRecord;
      originalIndex: number;
      scope: OralExamSubjectScope;
      isDone: boolean;
    }> = [];

    trackSessions.forEach((sess) => {
      const scope = getEffectiveSubjectScope(sess);
      sess.students.forEach((st, idx) => {
        const studentClass = st.className || sess.className;
        if (
          recapClassFilter !== 'ALL' &&
          sess.className !== recapClassFilter &&
          studentClass !== recapClassFilter
        ) {
          return;
        }
        if (q) {
          const hit =
            st.studentName.toLowerCase().includes(q) ||
            sess.examinerName.toLowerCase().includes(q) ||
            (sess.roomNumber || '').toLowerCase().includes(q) ||
            studentClass.toLowerCase().includes(q);
          if (!hit) return;
        }
        const isDone = isStudentOralExamCompleted(st, sess.templateType, scope);
        if (recapStatusFilter === 'ASSESSED' && !isDone) return;
        if (recapStatusFilter === 'UNASSESSED' && isDone) return;

        list.push({
          session: sess,
          student: st,
          originalIndex: idx,
          scope,
          isDone,
        });
      });
    });

    return list;
  }, [trackSessions, recapSearchQuery, recapClassFilter, recapStatusFilter]);

  const activeSessionCriteriaLabels = useMemo(
    () =>
      currentSession
        ? resolveCriteriaLabels(currentSession.criteriaLabels, getOralExamSessionTrack(currentSession))
        : getDefaultCriteriaLabels(activeTrack),
    [currentSession, activeTrack]
  );

  const activeSessionCriteriaHelpers = useMemo(
    () =>
      getDefaultCriteriaHelpers(
        currentSession ? getOralExamSessionTrack(currentSession) : activeTrack
      ),
    [currentSession, activeTrack]
  );

  const summaryStats = useMemo(() => {
    if (!currentSession) return null;
    return calculateOralExamSummaryStats(
      currentSession.students,
      currentSession.templateType === 'BAHASA_INGGRIS_ARAB',
      getEffectiveSubjectScope(currentSession)
    );
  }, [currentSession]);

  const filteredStudentsWithIndex = useMemo(() => {
    if (!currentSession) return [];
    const q = searchQuery.trim().toLowerCase();
    return currentSession.students
      .map((student, originalIndex) => ({ student, originalIndex }))
      .filter(({ student }) => {
        if (q && !student.studentName.toLowerCase().includes(q) && !(student.nisn || '').includes(q)) {
          return false;
        }
        if (statusFilter === 'ALL') return true;
        const done = isStudentOralExamCompleted(student, currentSession.templateType, effectiveScope);
        return statusFilter === 'ASSESSED' ? done : !done;
      });
  }, [currentSession, searchQuery, statusFilter, effectiveScope]);

  const recapClassFilterOptions = useMemo<WebSelectOption[]>(
    () => [
      { value: 'ALL', label: 'Semua Kelas' },
      ...recapAvailableClasses.map((cls) => ({
        value: cls,
        label: cls === 'SMA' ? 'SMA' : `Kelas ${cls}`,
      })),
    ],
    [recapAvailableClasses]
  );

  const createClassOptions = useMemo<WebSelectOption[]>(
    () =>
      AVAILABLE_CLASSES.map((cls) => ({
        value: cls,
        label: cls === 'SMA' ? 'Jenjang SMA (Gabungan)' : `Kelas ${cls}`,
      })),
    []
  );

  const createExaminerOptions = useMemo<WebSelectOption[]>(
    () => [
      {
        value: '',
        label: examinerName ? `Saat ini: ${examinerName}` : 'Pilih Guru / Staf',
      },
      ...staffDirectory.map((t) => ({
        value: t.id,
        label: t.full_name,
        subtitle: t.role,
      })),
    ],
    [staffDirectory, examinerName]
  );

  const studentSelectOptions = useMemo<WebSelectOption[]>(() => {
    if (!currentSession) return [];
    const isBahasa = currentSession.templateType === 'BAHASA_INGGRIS_ARAB';
    return currentSession.students.map((st, idx) => {
      const done = isStudentOralExamCompleted(st, currentSession.templateType, effectiveScope);
      let scoreText: string | undefined;
      let predicateText: string | undefined;

      if (isBahasa) {
        const useArabic =
          effectiveScope === 'ARABIC_ONLY' || (effectiveScope === 'BOTH' && activeLanguageTab === 'arabic');
        const criteriaCalc = calculateCriteriaAverageAndPredicate(
          useArabic ? st.arabicCriteria : st.englishCriteria
        );
        const rawScore = useArabic ? st.arabicScore : st.englishScore;
        const rawPred = useArabic ? st.arabicPredicate : st.englishPredicate;
        const effectiveScore = criteriaCalc.filledCount > 0 ? criteriaCalc.averageScore : rawScore ?? null;
        const effectivePred = criteriaCalc.filledCount > 0 ? criteriaCalc.predicate : rawPred ?? null;
        if (effectiveScore !== null && effectiveScore !== undefined && (done || criteriaCalc.filledCount > 0)) {
          scoreText = String(effectiveScore);
          predicateText = effectivePred || calculateDirectScorePredicate(effectiveScore) || undefined;
        }
      } else {
        const studentBtq = getEffectiveStudentBtqScope(st, effectiveScope);
        const useHafalan = studentBtq === 'HAFALAN_ONLY';
        const criteriaCalc = calculateCriteriaAverageAndPredicate(
          useHafalan ? st.hafalanCriteria : st.btqCriteria
        );
        const rawScore = useHafalan ? st.hafalanScore : st.btqScore;
        const rawPred = useHafalan ? st.hafalanPredicate : st.btqPredicate;
        const effectiveScore = criteriaCalc.filledCount > 0 ? criteriaCalc.averageScore : rawScore ?? null;
        const effectivePred = criteriaCalc.filledCount > 0 ? criteriaCalc.predicate : rawPred ?? null;
        if (effectiveScore !== null && effectiveScore !== undefined && (done || criteriaCalc.filledCount > 0)) {
          scoreText = String(effectiveScore);
          predicateText = effectivePred || calculateDirectScorePredicate(effectiveScore) || undefined;
        }
      }

      const btqSub = !isBahasa
        ? getBtqScopeShortLabel(getEffectiveStudentBtqScope(st, effectiveScope))
        : undefined;

      const badge = done
        ? scoreText
          ? `${scoreText}${predicateText ? ` (${predicateText})` : ''}`
          : 'Selesai'
        : scoreText
          ? `Sebagian (${scoreText})`
          : 'Belum';

      const badgeClass = done
        ? 'bg-emerald-50 text-[#0D5C46] border border-emerald-200'
        : scoreText
          ? 'bg-amber-50 text-amber-800 border border-amber-200'
          : 'bg-slate-100 text-slate-600';

      return {
        value: String(idx),
        label: `${idx + 1}. ${st.studentName}`,
        subtitle: btqSub,
        badge,
        badgeClass,
      };
    });
  }, [currentSession, effectiveScope, activeLanguageTab]);

  const activeFocusStudent =
    currentSession && currentSession.students[activeStudentIndex]
      ? currentSession.students[activeStudentIndex]
      : null;

  if (!isOpen || typeof document === 'undefined') return null;

  const getSubjectCriteriaSnapshot = (
    student: OralExamStudentRecord,
    subjectKey: OralExamSubjectScoreKey
  ) => {
    const rawCriteria =
      subjectKey === 'english'
        ? student.englishCriteria
        : subjectKey === 'arabic'
          ? student.arabicCriteria
          : subjectKey === 'btq'
            ? student.btqCriteria
            : student.hafalanCriteria;
    const storedScore =
      subjectKey === 'english'
        ? student.englishScore
        : subjectKey === 'arabic'
          ? student.arabicScore
          : subjectKey === 'btq'
            ? student.btqScore
            : student.hafalanScore;
    const storedPred =
      subjectKey === 'english'
        ? student.englishPredicate
        : subjectKey === 'arabic'
          ? student.arabicPredicate
          : subjectKey === 'btq'
            ? student.btqPredicate
            : student.hafalanPredicate;
    const calc = calculateCriteriaAverageAndPredicate(rawCriteria);
    const hasLegacyOnly =
      calc.filledCount === 0 &&
      typeof storedScore === 'number' &&
      !Number.isNaN(storedScore) &&
      (subjectKey === 'english'
        ? student.englishAssessed !== false
        : subjectKey === 'arabic'
          ? student.arabicAssessed !== false
          : true);
    const effectiveScore = calc.filledCount > 0 ? calc.averageScore : hasLegacyOnly ? storedScore : null;
    const effectivePredicate =
      calc.filledCount > 0
        ? calc.predicate
        : hasLegacyOnly
          ? storedPred || calculateDirectScorePredicate(storedScore)
          : null;

    return {
      scores: calc.scores,
      filledCount: calc.filledCount,
      isComplete: calc.isComplete || hasLegacyOnly,
      hasLegacyOnly,
      effectiveScore,
      effectivePredicate,
    };
  };

  const renderCriteriaSubjectCard = (
    student: OralExamStudentRecord,
    studentIdx: number,
    subjectKey: OralExamSubjectScoreKey,
    subjectTitle: string
  ) => {
    const snapshot = getSubjectCriteriaSnapshot(student, subjectKey);
    const badge = getOralExamPredicateBadgeStyle(snapshot.effectivePredicate);
    const accentBg = 'bg-[#0D5C46]';
    const focusRing = 'focus:ring-[#0D5C46]';

    return (
      <div className="space-y-3 w-full min-w-0">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs sm:text-sm font-bold text-[#0F172A] truncate">{subjectTitle}</h4>
          {!isCurrentSessionReadOnly && snapshot.filledCount > 0 && (
            <button
              type="button"
              onClick={() => handleClearSubjectCriteria(studentIdx, subjectKey)}
              className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-600 inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>

        {snapshot.hasLegacyOnly && snapshot.effectiveScore !== null && (
          <div className="p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200 flex items-center justify-between gap-2 flex-wrap text-xs text-[#0F172A]">
            <span>
              Nilai tersimpan: <strong>{snapshot.effectiveScore}</strong> ({snapshot.effectivePredicate || '-'})
            </span>
            {!isCurrentSessionReadOnly && (
              <button
                type="button"
                onClick={() =>
                  handleApplyUniformScoreToCriteria(studentIdx, subjectKey, snapshot.effectiveScore!)
                }
                className="h-9 px-2.5 rounded-lg bg-white border border-emerald-300 hover:bg-emerald-100 text-xs font-bold text-[#0D5C46] cursor-pointer shrink-0"
              >
                Salin ke 3 Kriteria
              </button>
            )}
          </div>
        )}

        <div className="space-y-2.5 w-full min-w-0">
          {([0, 1, 2] as const).map((criterionIdx) => {
            const draftKey = `${student.studentId}:${subjectKey}:${criterionIdx}`;
            const currentVal = snapshot.scores[criterionIdx];
            const displayValue =
              draftKey in scoreDrafts
                ? scoreDrafts[draftKey]
                : currentVal !== null && currentVal !== undefined
                  ? String(currentVal)
                  : '';
            const criterionLabel = activeSessionCriteriaLabels[criterionIdx];

            return (
              <div
                key={`${subjectKey}_crit_${criterionIdx}`}
                className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 w-full min-w-0 overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className={`w-5 h-5 rounded-md ${accentBg} text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0`}
                    >
                      {criterionIdx + 1}
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-[#0F172A] truncate">
                      {criterionLabel}
                    </span>
                  </div>
                  {currentVal !== null && currentVal !== undefined && (
                    <span className="text-xs font-bold text-[#0D5C46] tabular-nums shrink-0">
                      {currentVal}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 w-full min-w-0">
                  <input
                    type="text"
                    size={4}
                    inputMode="decimal"
                    readOnly={isCurrentSessionReadOnly}
                    disabled={isCurrentSessionReadOnly}
                    aria-label={`${subjectTitle} - Kriteria ${criterionIdx + 1} ${criterionLabel}`}
                    value={displayValue}
                    onChange={(e) =>
                      handleCriterionScoreChange(studentIdx, subjectKey, criterionIdx, e.target.value)
                    }
                    onBlur={() => handleCriterionScoreBlur(student.studentId, subjectKey, criterionIdx)}
                    placeholder={isCurrentSessionReadOnly ? '-' : 'Isi 0–100'}
                    className={`min-w-0 flex-1 w-full h-11 px-3 rounded-xl text-center text-base font-bold focus:outline-none ${
                      isCurrentSessionReadOnly
                        ? 'bg-slate-100 border border-slate-200 text-slate-700 cursor-default'
                        : `bg-white border border-slate-300 text-[#0F172A] focus:ring-2 ${focusRing}`
                    }`}
                  />
                  {!isCurrentSessionReadOnly && displayValue !== '' && (
                    <button
                      type="button"
                      onClick={() =>
                        handleCriterionScoreChange(studentIdx, subjectKey, criterionIdx, '')
                      }
                      aria-label={`Hapus nilai ${criterionLabel}`}
                      className="h-11 px-3 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-xs font-semibold text-slate-600 cursor-pointer shrink-0 transition-colors"
                    >
                      Hapus
                    </button>
                  )}
                </div>

                {!isCurrentSessionReadOnly && (
                  <div className="grid grid-cols-4 gap-1.5 w-full">
                    {QUICK_CRITERIA_SCORES.map((val) => {
                      const isSelected = currentVal === val;
                      return (
                        <button
                          key={`${subjectKey}_${criterionIdx}_${val}`}
                          type="button"
                          onClick={() =>
                            handleApplyCriterionQuickScore(studentIdx, subjectKey, criterionIdx, val)
                          }
                          className={`min-h-11 rounded-lg border text-xs sm:text-sm font-bold tabular-nums transition-colors cursor-pointer active:scale-95 ${
                            isSelected
                              ? `${accentBg} border-transparent text-white`
                              : 'bg-white border-slate-200 text-[#0F172A] hover:bg-slate-100'
                          }`}
                        >
                          {val}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Ringkasan Rata-rata 3 Kriteria */}
        <div className="p-3 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[11px] font-medium text-slate-500 block">Nilai Akhir</span>
            <p className="text-sm font-bold text-[#0F172A] tabular-nums">
              {snapshot.effectiveScore !== null
                ? snapshot.isComplete
                  ? `${snapshot.effectiveScore}`
                  : `${snapshot.effectiveScore} (${snapshot.filledCount}/3)`
                : 'Belum diisi'}
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-lg text-xs font-bold border shrink-0 ${badge.bgClass} ${badge.textClass} ${badge.borderClass}`}
          >
            {snapshot.effectivePredicate
              ? snapshot.isComplete
                ? badge.badgeLabel
                : `Sementara ${snapshot.effectivePredicate}`
              : 'Belum Dinilai'}
          </span>
        </div>
      </div>
    );
  };

  const renderExaminerNotesField = (
    student: OralExamStudentRecord,
    studentIdx: number,
    focusRingClass: string,
    editablePlaceholder: string
  ) => (
    <div className="space-y-1">
      <label className="text-xs font-semibold text-slate-700 block">
        Catatan (Opsional)
      </label>
      <input
        type="text"
        readOnly={isCurrentSessionReadOnly}
        disabled={isCurrentSessionReadOnly}
        value={student.notes || ''}
        onChange={(e) => handleNotesChange(studentIdx, e.target.value)}
        placeholder={isCurrentSessionReadOnly ? 'Tidak ada catatan' : editablePlaceholder}
        className={`w-full min-w-0 h-11 px-3.5 border border-slate-200 rounded-xl text-base sm:text-sm focus:outline-none ${
          isCurrentSessionReadOnly
            ? 'bg-slate-100 text-slate-600 cursor-default'
            : `bg-white text-[#0F172A] focus:ring-2 ${focusRingClass}`
        }`}
      />
    </div>
  );

  const renderBahasaAssessmentBody = (student: OralExamStudentRecord, studentIdx: number) => {
    const showEnglishTab = effectiveScope !== 'ARABIC_ONLY';
    const showArabicTab = effectiveScope !== 'ENGLISH_ONLY';
    const currentLang: 'english' | 'arabic' =
      showEnglishTab && showArabicTab ? activeLanguageTab : showEnglishTab ? 'english' : 'arabic';

    const engDone = isOralSubjectAssessed(
      student.englishScore,
      student.englishCriteria,
      student.englishChecklist,
      student.englishAssessed,
      false
    );
    const araDone = isOralSubjectAssessed(
      student.arabicScore,
      student.arabicCriteria,
      student.arabicChecklist,
      student.arabicAssessed,
      false
    );

    return (
      <div className="space-y-3.5">
        {showEnglishTab && showArabicTab && (
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => setActiveLanguageTab('english')}
              className={`min-h-11 px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                currentLang === 'english'
                  ? 'bg-[#0D5C46] text-white'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              <span>B. Inggris</span>
              {engDone && (
                <span className="px-1.5 py-0.5 rounded bg-black/15 text-[10px] tabular-nums">
                  {student.englishScore}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveLanguageTab('arabic')}
              className={`min-h-11 px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                currentLang === 'arabic'
                  ? 'bg-[#0D5C46] text-white'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              <span>B. Arab</span>
              {araDone && (
                <span className="px-1.5 py-0.5 rounded bg-black/15 text-[10px] tabular-nums">
                  {student.arabicScore}
                </span>
              )}
            </button>
          </div>
        )}

        {renderCriteriaSubjectCard(
          student,
          studentIdx,
          currentLang,
          currentLang === 'english' ? 'Bahasa Inggris' : 'Bahasa Arab'
        )}

        {renderExaminerNotesField(
          student,
          studentIdx,
          'focus:ring-[#0D5C46]',
          'Catatan penguji (opsional)...'
        )}
      </div>
    );
  };

  const renderBtqAssessmentBody = (student: OralExamStudentRecord, studentIdx: number) => {
    const studentBtqScope = getEffectiveStudentBtqScope(student, effectiveScope);
    const showBtq = studentBtqScope !== 'HAFALAN_ONLY';
    const showHafalan = studentBtqScope !== 'BTQ_ONLY';

    return (
      <div className="space-y-3.5">
        {/* Pengatur Jalur Siswa */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">Jalur Siswa</span>
            {isCurrentSessionReadOnly && (
              <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700">
                {getBtqScopeShortLabel(studentBtqScope)}
              </span>
            )}
          </div>

          {!isCurrentSessionReadOnly && (
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { value: 'BTQ_ONLY' as const, label: 'BTQ Saja' },
                  { value: 'HAFALAN_ONLY' as const, label: 'Hafalan' },
                  { value: 'BOTH' as const, label: 'Keduanya' },
                ]
              ).map((opt) => {
                const isSelected = studentBtqScope === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleStudentBtqScopeChange(studentIdx, opt.value)}
                    className={`min-h-11 px-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#0D5C46] border-[#0D5C46] text-white'
                        : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {showBtq && renderCriteriaSubjectCard(student, studentIdx, 'btq', 'BTQ (Baca Tulis Qur\'an)')}
        {showHafalan && renderCriteriaSubjectCard(student, studentIdx, 'hafalan', 'Hafalan (Tahfidz)')}
        {renderExaminerNotesField(
          student,
          studentIdx,
          'focus:ring-[#0D5C46]',
          'Catatan bacaan / makhraj...'
        )}
      </div>
    );
  };

  const renderTrackSwitcher = (
    allowedTracks?: OralExamTrack[],
    options?: { usePersonalCounts?: boolean }
  ) => {
    const canBahasa = !allowedTracks || allowedTracks.includes('BAHASA');
    const canBtq = !allowedTracks || allowedTracks.includes('BTQ');
    const displayBahasaCount = options?.usePersonalCounts ? personalBahasaCount : bahasaCount;
    const displayBtqCount = options?.usePersonalCounts ? personalBtqCount : btqCount;

    return (
      <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-xl gap-1 border border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTrack('BAHASA')}
          className={`min-h-12 px-3 py-2 rounded-lg text-left transition-all cursor-pointer flex items-center justify-between gap-2 border ${
            activeTrack === 'BAHASA'
              ? 'bg-white text-[#0F172A] border-slate-200 shadow-2xs'
              : 'text-slate-600 hover:text-[#0F172A] border-transparent'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <SagaOralExamIcon className="w-5 h-5 shrink-0" />
            <span className="min-w-0">
              <span className="block text-xs sm:text-sm font-bold leading-tight truncate">
                Ujian Bahasa
              </span>
              <span className="block text-[10.5px] font-medium text-slate-500 truncate">
                {allowedTracks && !canBahasa ? 'Lihat Semua Nilai' : 'Inggris & Arab'}
              </span>
            </span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums shrink-0 ${
              activeTrack === 'BAHASA'
                ? 'bg-emerald-100 text-[#0D5C46]'
                : 'bg-slate-200/80 text-slate-600'
            }`}
          >
            {displayBahasaCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTrack('BTQ')}
          className={`min-h-12 px-3 py-2 rounded-lg text-left transition-all cursor-pointer flex items-center justify-between gap-2 border ${
            activeTrack === 'BTQ'
              ? 'bg-white text-[#0F172A] border-slate-200 shadow-2xs'
              : 'text-slate-600 hover:text-[#0F172A] border-transparent'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <SagaBookMaterialIcon className="w-5 h-5 shrink-0" />
            <span className="min-w-0">
              <span className="block text-xs sm:text-sm font-bold leading-tight truncate">
                Ujian BTQ
              </span>
              <span className="block text-[10.5px] font-medium text-slate-500 truncate">
                {allowedTracks && !canBtq ? 'Lihat Semua Nilai' : 'BTQ & Hafalan'}
              </span>
            </span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums shrink-0 ${
              activeTrack === 'BTQ'
                ? 'bg-emerald-100 text-[#0D5C46]'
                : 'bg-slate-200/80 text-slate-600'
            }`}
          >
            {displayBtqCount}
          </span>
        </button>
      </div>
    );
  };

  const renderExecutionDateField = (labelText: string) => (
    <div className="space-y-2">
      <label className="text-xs font-bold text-[#0F172A] block">{labelText}</label>
      <div className="flex flex-wrap gap-1.5">
        {ORAL_EXAM_SCHEDULE_DAYS.map((day) => {
          const isSelected = sessionDate === day.date;
          return (
            <button
              key={day.date}
              type="button"
              onClick={() => setSessionDate(day.date)}
              className={`min-h-10 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer tabular-nums ${
                isSelected
                  ? 'bg-[#0D5C46] border-[#0D5C46] text-white'
                  : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              {day.shortLabel}
            </button>
          );
        })}
      </div>
      <input
        type="date"
        value={sessionDate}
        onChange={(e) => setSessionDate(e.target.value)}
        className="w-full h-11 px-3 bg-white border border-slate-300 rounded-xl text-base sm:text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
      />
      <p className="text-[11px] text-slate-600">
        Jadwal pelaksanaan: <strong className="text-[#0F172A]">{ORAL_EXAM_SCHEDULE_LABEL}</strong>.
      </p>
    </div>
  );

  const renderAllResultsSection = () => {
    const formatCompactSubjectResult = (
      label: string,
      criteria: OralExamStudentRecord['englishCriteria'],
      score: number | null | undefined,
      predicate: OralExamStudentRecord['englishPredicate'],
      assessedFlag: boolean | undefined,
      allowZeroLegacy: boolean
    ) => {
      const calc = calculateCriteriaAverageAndPredicate(criteria);
      if (calc.filledCount > 0) {
        const detail = `${calc.scores[0] ?? '-'} • ${calc.scores[1] ?? '-'} • ${calc.scores[2] ?? '-'}`;
        if (calc.isComplete) {
          return {
            text: `${label}: ${calc.averageScore} (${calc.predicate || '-'})`,
            detail,
            done: true,
          };
        }
        return {
          text: `${label}: ${calc.filledCount}/3 kriteria (${calc.averageScore ?? '-'})`,
          detail,
          done: false,
        };
      }
      const hasLegacy =
        assessedFlag !== false &&
        typeof score === 'number' &&
        !Number.isNaN(score) &&
        (allowZeroLegacy || assessedFlag === true || score > 0);
      if (hasLegacy) {
        return {
          text: `${label}: ${score} (${predicate || calculateDirectScorePredicate(score) || '-'})`,
          detail: null,
          done: true,
        };
      }
      return { text: `${label}: Belum dinilai`, detail: null, done: false };
    };

    return (
      <div className="space-y-3 pt-1">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#0F172A]">
                {activeTrack === 'BAHASA' ? 'Hasil Ujian Bahasa' : 'Hasil Ujian BTQ'}
              </h3>
              <p className="text-xs text-slate-500 tabular-nums">
                {trackSessions.length} sesi • TA {activeAcademicYear}
              </p>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {allAssignments.some((a) => a.isActive && a.examTracks.includes(activeTrack)) && (
                <>
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => void handleExportAllTrackBlanks('DOCX')}
                    className="min-h-10 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0D5C46] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors disabled:opacity-50"
                    title="Unduh format Word (.docx) semua penguji"
                  >
                    <FileText className="w-4 h-4 shrink-0" />
                    <span>Word</span>
                  </button>
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => void handleExportAllTrackBlanks('PDF')}
                    className="min-h-10 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0D5C46] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors disabled:opacity-50"
                    title="Unduh format PDF semua penguji"
                  >
                    <SagaPrinterIcon className="w-4 h-4 shrink-0" />
                    <span>PDF</span>
                  </button>
                </>
              )}
              {trackSessions.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const { OralExamExportService } = await import('../../../lib/oral-exam-export.lib');
                      OralExamExportService.exportAllTrackSessionsToExcel(
                        syncedSessions,
                        activeTrack,
                        activeAcademicYear
                      );
                      showToast(
                        'success',
                        'Rekap Excel Diunduh',
                        'File Excel gabungan seluruh penguji berhasil disimpan.'
                      );
                    } catch {
                      showToast('error', 'Gagal Ekspor Excel', 'Terjadi kesalahan saat membuat rekap Excel.');
                    }
                  }}
                  className="min-h-10 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0D5C46] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  <span>Excel</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Switcher: Per Penguji vs Rekap Siswa */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
          <button
            type="button"
            onClick={() => setRecapDisplayMode('BY_SESSION')}
            className={`min-h-11 px-3 rounded-lg text-xs font-bold cursor-pointer transition-all border ${
              recapDisplayMode === 'BY_SESSION'
                ? 'bg-white text-[#0F172A] border-slate-200 shadow-2xs'
                : 'text-slate-600 hover:text-[#0F172A] border-transparent'
            }`}
          >
            Per Penguji ({trackSessions.length})
          </button>
          <button
            type="button"
            onClick={() => setRecapDisplayMode('BY_STUDENT')}
            className={`min-h-11 px-3 rounded-lg text-xs font-bold cursor-pointer transition-all border ${
              recapDisplayMode === 'BY_STUDENT'
                ? 'bg-white text-[#0F172A] border-slate-200 shadow-2xs'
                : 'text-slate-600 hover:text-[#0F172A] border-transparent'
            }`}
          >
            Semua Siswa
          </button>
        </div>

        {trackSessions.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={recapSearchQuery}
                  onChange={(e) => setRecapSearchQuery(e.target.value)}
                  placeholder="Ketik nama siswa, penguji, atau ruang..."
                  className="w-full min-w-0 h-11 pl-9 pr-8 bg-white border border-slate-200 rounded-xl text-base sm:text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                />
                {recapSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setRecapSearchQuery('')}
                    aria-label="Hapus pencarian"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              {recapAvailableClasses.length > 1 && (
                <div className="sm:w-44 shrink-0">
                  <WebSelect
                    ariaLabel="Filter kelas"
                    value={recapClassFilter}
                    onChange={setRecapClassFilter}
                    options={recapClassFilterOptions}
                  />
                </div>
              )}
            </div>

            {recapDisplayMode === 'BY_STUDENT' && (
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { key: 'ALL' as const, label: 'Semua' },
                  { key: 'ASSESSED' as const, label: 'Sudah Dinilai' },
                  { key: 'UNASSESSED' as const, label: 'Belum' },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setRecapStatusFilter(opt.key)}
                    className={`min-h-11 px-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      recapStatusFilter === opt.key
                        ? 'bg-[#0D5C46] border-[#0D5C46] text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {loadError ? (
          <div className="p-6 rounded-2xl bg-white border border-rose-200 text-center space-y-3">
            <p className="text-sm font-bold text-[#0F172A]">Gagal Memuat Data Ujian Lisan</p>
            <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadSessions()}
              className="min-h-11 px-5 rounded-xl saga-btn-primary text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        ) : isLoadingSessions ? (
          <div className="p-6 rounded-2xl bg-white border border-slate-200 text-center space-y-2">
            <Loader2 className="w-6 h-6 animate-spin text-[#0D5C46] mx-auto" />
            <p className="text-xs font-semibold text-slate-600">
              Memuat hasil penilaian ujian lisan...
            </p>
          </div>
        ) : trackSessions.length === 0 ? (
          <div className="p-6 rounded-2xl bg-white border border-dashed border-slate-300 text-center space-y-2.5">
            <SagaEmptyListIllustration className="w-14 h-14 mx-auto" />
            <h3 className="text-sm font-bold text-[#0F172A]">
              {activeTrack === 'BAHASA'
                ? 'Belum Ada Nilai Ujian Bahasa'
                : 'Belum Ada Nilai Ujian BTQ'}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed max-w-sm mx-auto">
              {isAdminControl
                ? 'Tekan "Buat Sesi Baru" untuk menyiapkan ruang ujian, atau tunggu penguji mulai menilai.'
                : 'Nilai akan tampil di sini otomatis setelah penguji mulai menginput penilaian.'}
            </p>
          </div>
        ) : recapDisplayMode === 'BY_SESSION' ? (
          filteredRecapSessions.length === 0 ? (
            <div className="p-5 rounded-xl bg-white border border-slate-200 text-center text-xs text-slate-500">
              Tidak ada sesi penguji yang cocok dengan filter.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredRecapSessions.map((sess) => {
                const scope = getEffectiveSubjectScope(sess);
                const stats = calculateOralExamSummaryStats(
                  sess.students,
                  sess.templateType === 'BAHASA_INGGRIS_ARAB',
                  scope
                );
                const pct =
                  stats.totalStudents > 0
                    ? Math.round((stats.completedStudents / stats.totalStudents) * 100)
                    : 0;
                const editable = canEditSession(sess);

                return (
                  <div
                    key={sess.id}
                    className="p-4 rounded-xl bg-white border border-slate-200 space-y-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700">
                          {getScopeLabel(sess.templateType, scope)}
                        </span>
                        {sess.templateType !== 'BAHASA_INGGRIS_ARAB' && (() => {
                          const btqSum = summarizeStudentBtqScopes(sess.students, scope);
                          return btqSum.isMixed ? (
                            <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                              Campuran: {btqSum.summaryLabel}
                            </span>
                          ) : null;
                        })()}
                        {editable && !isAdminControl && (
                          <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Sesi Anda
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-extrabold text-slate-900 leading-snug">
                        {sess.title}
                      </h4>
                      <p className="text-xs text-slate-500">
                        Penguji: <strong className="text-slate-700">{sess.examinerName}</strong>
                      </p>
                      <p className="text-xs text-slate-500">
                        {sess.className === 'SMA' ? 'SMA' : `Kelas ${sess.className}`} • {sess.roomNumber || 'Ruang 01'} • {sess.date}
                      </p>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                        <span>Progress Penilaian</span>
                        <span className="text-slate-900 font-bold">
                          {stats.completedStudents}/{stats.totalStudents} siswa ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-[#0D5C46] transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-0.5 w-full min-w-0">
                      <button
                        type="button"
                        onClick={() => handleOpenSession(sess)}
                        className={`w-full sm:flex-1 h-11 px-3.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          editable
                            ? 'saga-btn-primary'
                            : 'bg-[#0F172A] hover:bg-slate-800 text-white'
                        }`}
                      >
                        {!editable && <Eye className="w-4 h-4 shrink-0" />}
                        <span>
                          {editable
                            ? stats.completedStudents > 0
                              ? 'Buka & Edit Nilai'
                              : 'Buka & Nilai'
                            : 'Lihat Nilai'}
                        </span>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isExporting}
                          onClick={async () => {
                            try {
                              setIsExporting(true);
                              const { OralExamDocxService } = await import('../../../lib/oral-exam-docx.lib');
                              OralExamDocxService.exportToDocx(sess);
                              showToast('success', 'Word (.docx) Diunduh', `${sess.examinerName} siap dibuka di Word / WPS.`);
                            } catch {
                              showToast('error', 'Gagal Ekspor Word', 'Terjadi kesalahan saat membuat dokumen .docx.');
                            } finally {
                              setIsExporting(false);
                            }
                          }}
                          aria-label={`Unduh Word .docx ${sess.examinerName}`}
                          title="Unduh Word (.docx)"
                          className="flex-1 sm:flex-initial sm:w-11 h-11 px-2.5 sm:px-0 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0D5C46] flex items-center justify-center gap-1 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50"
                        >
                          <FileText className="w-4 h-4 shrink-0" />
                          <span className="sm:hidden">Word</span>
                        </button>

                        <button
                          type="button"
                          disabled={isExporting}
                          onClick={async () => {
                            const { OralExamExportService } = await import('../../../lib/oral-exam-export.lib');
                            await OralExamExportService.exportToPdf(sess);
                          }}
                          aria-label={`Unduh PDF ${sess.examinerName}`}
                          title="Unduh PDF"
                          className="flex-1 sm:flex-initial sm:w-11 h-11 px-2.5 sm:px-0 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0D5C46] flex items-center justify-center gap-1 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50"
                        >
                          <SagaPrinterIcon className="w-4 h-4 shrink-0" />
                          <span className="sm:hidden">PDF</span>
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            const { OralExamExportService } = await import('../../../lib/oral-exam-export.lib');
                            OralExamExportService.exportToExcel(sess);
                          }}
                          aria-label={`Unduh Excel ${sess.examinerName}`}
                          title="Unduh Excel"
                          className="flex-1 sm:flex-initial sm:w-11 h-11 px-2.5 sm:px-0 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0D5C46] flex items-center justify-center gap-1 text-xs font-semibold cursor-pointer transition-colors"
                        >
                          <FileSpreadsheet className="w-4 h-4 shrink-0" />
                          <span className="sm:hidden">Excel</span>
                        </button>

                        {isAdminControl && (
                          <button
                            type="button"
                            onClick={() => handleDeleteSessionById(sess)}
                            aria-label={`Hapus sesi ${sess.title}`}
                            className="w-11 h-11 rounded-xl border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-rose-600 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : flattenedRecapStudents.length === 0 ? (
          <div className="p-5 rounded-xl bg-white border border-slate-200 text-center text-xs text-slate-500">
            Tidak ada siswa yang sesuai dengan filter pencarian.
          </div>
        ) : (
          <div className="space-y-2">
            {flattenedRecapStudents.map(({ session: sess, student, originalIndex, scope, isDone }) => {
              const isBahasa = sess.templateType === 'BAHASA_INGGRIS_ARAB';
              const studentBtqScope = !isBahasa ? getEffectiveStudentBtqScope(student, scope) : 'BOTH';
              const items: Array<{ text: string; detail: string | null; done: boolean; skipped?: boolean }> = isBahasa
                ? [
                    scope !== 'ARABIC_ONLY'
                      ? formatCompactSubjectResult(
                          'B. Inggris',
                          student.englishCriteria,
                          student.englishScore,
                          student.englishPredicate,
                          student.englishAssessed,
                          false
                        )
                      : null,
                    scope !== 'ENGLISH_ONLY'
                      ? formatCompactSubjectResult(
                          'B. Arab',
                          student.arabicCriteria,
                          student.arabicScore,
                          student.arabicPredicate,
                          student.arabicAssessed,
                          false
                        )
                      : null,
                  ].filter((x): x is NonNullable<typeof x> => x !== null)
                : [
                    studentBtqScope === 'HAFALAN_ONLY'
                      ? { text: 'BTQ: Tidak Ikut', detail: null, done: false, skipped: true }
                      : formatCompactSubjectResult(
                          'BTQ',
                          student.btqCriteria,
                          student.btqScore,
                          student.btqPredicate,
                          undefined,
                          true
                        ),
                    studentBtqScope === 'BTQ_ONLY'
                      ? { text: 'Hafalan: Tidak Ikut', detail: null, done: false, skipped: true }
                      : formatCompactSubjectResult(
                          'Hafalan',
                          student.hafalanCriteria,
                          student.hafalanScore,
                          student.hafalanPredicate,
                          undefined,
                          true
                        ),
                  ];

              return (
                <div
                  key={`${sess.id}_${student.studentId}_${originalIndex}`}
                  className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-start justify-between gap-2.5 w-full min-w-0"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs sm:text-sm font-extrabold text-slate-900">
                        {student.studentName}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                        {student.className || sess.className} • {sess.roomNumber || 'Ruang 01'}
                      </span>
                      {!isBahasa && (
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${getBtqScopePillClass(studentBtqScope)}`}
                        >
                          {getBtqScopeShortLabel(studentBtqScope)}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">
                      Penguji: {sess.examinerName}
                    </p>
                    <div className="space-y-0.5 pt-0.5">
                      {items.map((it) => (
                        <p
                          key={it.text}
                          className={`text-[11px] ${
                            it.skipped
                              ? 'text-slate-400 italic font-medium'
                              : it.done
                                ? 'text-emerald-700 font-semibold'
                                : 'text-slate-500 font-semibold'
                          }`}
                        >
                          {it.text}
                          {it.detail ? <span className="text-slate-500 font-normal"> ({it.detail})</span> : null}
                        </p>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenSession(sess, originalIndex, 'FOCUS')}
                    className={`min-h-11 px-3.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer transition-colors ${
                      isDone
                        ? 'bg-slate-100 hover:bg-slate-200 text-[#0F172A]'
                        : 'saga-btn-primary'
                    }`}
                  >
                    {canEditSession(sess) ? (isDone ? 'Ubah' : 'Nilai') : 'Detail'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  if (!isOpen) return null;

  const isPageMode = displayMode === 'page';

  // In page mode, render Admin setup inline without any floating popup overlay
  if (isPageMode && isAdminControl && isAdminSetupOpen) {
    return (
      <OralExamAdminSetupModal
        isOpen={true}
        displayMode="page"
        onClose={() => {
          setIsAdminSetupOpen(false);
          loadAssignments();
        }}
        academicYear={activeAcademicYear}
      />
    );
  }

  const inlineAddStudentCard = isAdminControl && addStudentDialogOpen && isPageMode && (
    <form
      onSubmit={handleConfirmAddStudent}
      className="bg-white rounded-2xl w-full p-4 border border-emerald-200 shadow-xs space-y-3"
    >
      <div className="space-y-0.5">
        <h3 className="text-sm font-bold text-[#0F172A]">Tambah Siswa ke Sesi Ujian</h3>
        <p className="text-xs text-slate-600">
          Ketik nama lengkap siswa untuk dimasukkan ke daftar ujian ini.
        </p>
      </div>
      <input
        type="text"
        autoFocus
        value={newStudentNameDraft}
        onChange={(e) => setNewStudentNameDraft(e.target.value)}
        placeholder="Contoh: Ahmad Fauzan"
        className="w-full h-11 bg-white border border-slate-300 rounded-xl px-3.5 text-base sm:text-sm font-medium text-[#0F172A] focus:ring-2 focus:ring-[#0D5C46] focus:outline-none"
      />
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setAddStudentDialogOpen(false)}
          className="h-11 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
        >
          Batal
        </button>
        <button
          type="submit"
          className="flex-1 h-11 px-4 rounded-xl saga-btn-primary text-xs font-bold cursor-pointer"
        >
          Tambahkan Siswa
        </button>
      </div>
    </form>
  );

  const inlineConfirmCard = confirmDialog && isPageMode && (
    <div
      role="alert"
      className="bg-amber-50 rounded-2xl w-full p-4 border border-amber-300 space-y-3"
    >
      <div className="space-y-1">
        <h3 className="text-sm font-bold text-[#0F172A]">{confirmDialog.title}</h3>
        <p className="text-xs text-slate-700 leading-relaxed">{confirmDialog.message}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setConfirmDialog(null)}
          className="h-11 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
        >
          Batal
        </button>
        {confirmDialog.secondaryLabel && confirmDialog.onSecondary && (
          <button
            type="button"
            onClick={confirmDialog.onSecondary}
            className="h-11 px-4 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
          >
            {confirmDialog.secondaryLabel}
          </button>
        )}
        <button
          type="button"
          onClick={confirmDialog.onConfirm}
          className={`flex-1 h-11 px-4 rounded-xl text-xs font-bold cursor-pointer ${
            confirmDialog.tone === 'danger'
              ? 'bg-rose-600 hover:bg-rose-700 text-white'
              : 'saga-btn-primary'
          }`}
        >
          {confirmDialog.confirmLabel}
        </button>
      </div>
    </div>
  );

  const hasFooterContent =
    (screen === 'LIST' && isAdminControl) ||
    (screen === 'CREATE' && isAdminControl) ||
    (screen === 'ASSESS' && Boolean(currentSession));

  const viewBody = (
    <div
      className={
        isPageMode
          ? 'w-full space-y-4 text-[#0F172A] font-sans pb-6'
          : 'w-full h-dvh md:h-auto md:max-h-[92dvh] md:max-w-3xl bg-[#F8FAFC] md:rounded-2xl shadow-2xl flex flex-col overflow-hidden text-[#0F172A] font-sans'
      }
    >
      {/* 1. NAVIGATION HEADER */}
      <header
        className={
          isPageMode
            ? 'px-3.5 py-2.5 sm:px-4 sm:py-3 bg-white border border-slate-200 rounded-2xl flex items-center justify-between gap-2'
            : 'h-14 sm:h-16 px-4 pt-[env(safe-area-inset-top)] bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0 sticky top-0 z-20'
        }
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={handleBackNavigation}
            aria-label="Kembali"
            className="w-11 h-11 -ml-1.5 rounded-xl flex items-center justify-center text-slate-700 hover:bg-slate-100 active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 id="oral-exam-title" className="text-sm sm:text-base font-bold text-[#0F172A] truncate">
              {screen === 'LIST' && (isKepsekControl ? 'Ujian Lisan' : 'Penilaian Ujian Lisan')}
              {screen === 'ALL_RECAP' && 'Semua Nilai Ujian Lisan'}
              {screen === 'CREATE' && (activeTrack === 'BAHASA' ? 'Buat Sesi Bahasa' : 'Buat Sesi BTQ')}
              {screen === 'ASSESS' && (currentSession?.title || 'Penilaian Ujian Lisan')}
            </h2>
            <p className="text-[11px] text-slate-500 truncate">
              {screen === 'LIST' &&
                (isAdminControl
                  ? 'Kelola penguji & pantau nilai'
                  : activeGuruAssignment
                    ? `${activeGuruAssignment.examinerName} • ${activeGuruAssignment.roomNumber}`
                    : 'Rekap nilai ujian lisan')}
              {screen === 'ALL_RECAP' && `TA ${activeAcademicYear}`}
              {screen === 'CREATE' && 'Mode Admin'}
              {screen === 'ASSESS' && currentSession && (
                `${currentSession.className === 'SMA' ? 'SMA' : `Kls ${currentSession.className}`} • ${currentSession.roomNumber || 'Ruang 01'}`
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isAdminControl && screen === 'LIST' && (
            <button
              type="button"
              onClick={() => setIsAdminSetupOpen(true)}
              className="min-h-10 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0D5C46] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Atur Penguji</span>
            </button>
          )}
          {!isPageMode && (
            <button
              type="button"
              onClick={handleRequestCloseModal}
              aria-label="Tutup Penilaian Ujian Lisan"
              className="w-11 h-11 rounded-xl hidden md:flex items-center justify-center text-slate-500 hover:text-[#0F172A] hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </header>

      {/* 2. SCROLLABLE WORKSPACE */}
      <div className={isPageMode ? '' : 'flex-1 overflow-y-auto overscroll-contain px-4 py-4'}>
        <div className={isPageMode ? (isAdminControl || isKepsekControl ? 'w-full max-w-3xl mx-auto space-y-4' : 'w-full space-y-4') : 'w-full max-w-lg mx-auto space-y-4'}>
          {inlineConfirmCard}
          {inlineAddStudentCard}
            {/* ==================== SCREEN 1: GURU & KEPSEK EXAMINER + ALL-EXAMINER MONITORING ==================== */}
            {screen === 'LIST' && !isAdminControl && (
              <>
                {isLoadingAssignments ? (
                  <div className="p-6 rounded-2xl bg-white border border-slate-200 text-center space-y-2">
                    <Loader2 className="w-6 h-6 animate-spin text-[#0D5C46] mx-auto" />
                    <p className="text-xs font-semibold text-slate-600">
                      Memuat penugasan penguji dari Admin...
                    </p>
                  </div>
                ) : !activeGuruAssignment ? (
                  <div className="bg-[#0D5C46] text-white rounded-2xl p-4 sm:p-5 border border-[#094736] shadow-xs space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#094736] border border-white/15 text-[11px] font-semibold text-emerald-100">
                        {isKepsekControl ? 'Monitoring Kepala Sekolah' : 'Mode Pantau Ujian Lisan'}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/15 text-[11px] font-bold text-white">
                        {oralPeriodStatus.badgeText}
                      </span>
                    </div>

                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-xl bg-white flex items-center justify-center shrink-0">
                        <SagaOralExamIcon className="w-7 h-7" />
                      </div>
                      <div className="space-y-1 min-w-0">
                        <h3 className="text-base sm:text-lg font-bold text-white leading-snug">
                          {isKepsekControl
                            ? 'Monitoring Kepala Sekolah: Semua Penguji'
                            : 'Pantau Hasil Penilaian Semua Penguji'}
                        </h3>
                        <p className="text-xs text-emerald-100 leading-relaxed">
                          {isKepsekControl ? (
                            <>
                              Pantau seluruh nilai ujian lisan &amp; unduh PDF/Excel di bawah. Bila ikut menguji, minta Admin menautkan akun <strong className="text-white">{user?.full_name}</strong> di menu Kelola Penguji.
                            </>
                          ) : (
                            <>
                              Akun <strong className="text-white">{user?.full_name}</strong> belum ditugaskan menguji ruang tertentu. Anda tetap dapat memantau rekap nilai semua ruang di bawah ini.
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="bg-[#094736] rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs text-emerald-50 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <SagaCalendarAgendaIcon tone="dark" className="w-4 h-4 shrink-0" />
                        <span>Jadwal: {ORAL_EXAM_SCHEDULE_LABEL}</span>
                      </span>
                      <span className="text-emerald-200 font-semibold tabular-nums">
                        TA {activeAcademicYear}
                      </span>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Halaman Awal Hero Card for Examiner */}
                    <div className="bg-[#0D5C46] text-white rounded-2xl p-4 sm:p-5 border border-[#094736] shadow-xs space-y-3.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="px-2.5 py-0.5 rounded-full bg-[#094736] border border-white/15 text-[11px] font-semibold text-emerald-100">
                          {isKepsekControl
                            ? 'Penguji & Monitoring Kepala Sekolah'
                            : 'Tugas Menguji Anda'}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/15 text-[11px] font-bold text-white">
                          {oralPeriodStatus.badgeText}
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-xl bg-white flex items-center justify-center shrink-0">
                          <SagaOralExamIcon className="w-7 h-7" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="text-lg sm:text-xl font-bold text-white leading-tight truncate">
                            {activeGuruAssignment.roomNumber} •{' '}
                            {activeGuruAssignment.className === 'SMA'
                              ? 'Jenjang SMA'
                              : `Kelas ${activeGuruAssignment.className}`}
                          </h3>
                          <p className="text-xs text-emerald-100 mt-0.5 tabular-nums truncate">
                            Penguji: <strong className="text-white">{activeGuruAssignment.examinerName}</strong> •{' '}
                            <strong className="text-white">{activeGuruAssignment.students.length} Siswa</strong> • TA {activeAcademicYear}
                          </p>
                        </div>
                      </div>

                      {guruAssignments.length > 1 && (
                        <div className="space-y-1.5 pt-0.5">
                          <span className="text-[11px] font-semibold text-emerald-100 block">
                            Kelompok Penugasan Anda ({guruAssignments.length})
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {guruAssignments.map((grp) => (
                              <button
                                key={grp.id}
                                type="button"
                                onClick={() => setSelectedAssignmentId(grp.id)}
                                className={`min-h-10 px-3 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                                  grp.id === activeGuruAssignment.id
                                    ? 'bg-white text-[#0D5C46]'
                                    : 'bg-[#094736] hover:bg-[#07382B] text-emerald-100 border border-white/15'
                                }`}
                              >
                                {grp.roomNumber} • {grp.className === 'SMA' ? 'SMA' : `Kls ${grp.className}`} ({grp.students.length})
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="bg-[#094736] rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs text-emerald-50 flex-wrap">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <SagaCalendarAgendaIcon tone="dark" className="w-4 h-4 shrink-0" />
                          <span>{ORAL_EXAM_SCHEDULE_LABEL}</span>
                        </span>
                      </div>

                      {/* Ready-to-Start Action Panel inside Hero for Selected Track if Assigned */}
                      {activeGuruAssignment.examTracks.includes(activeTrack) && (() => {
                        const scope =
                          activeTrack === 'BAHASA'
                            ? activeGuruAssignment.bahasaScope
                            : activeGuruAssignment.btqScope;
                        const template: OralExamTemplateType =
                          activeTrack === 'BAHASA' ? 'BAHASA_INGGRIS_ARAB' : 'BTQ_HAFALAN';
                        const stats = existingSessionForActiveGuruTrack
                          ? calculateOralExamSummaryStats(
                              existingSessionForActiveGuruTrack.students,
                              activeTrack === 'BAHASA',
                              scope
                            )
                          : null;
                        const totalCount = activeGuruAssignment.students.length;
                        const doneCount = stats?.completedStudents ?? 0;
                        const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
                        const btqMixSummary =
                          activeTrack === 'BTQ'
                            ? summarizeStudentBtqScopes(
                                existingSessionForActiveGuruTrack?.students || activeGuruAssignment.students,
                                scope
                              )
                            : null;

                        return (
                          <div className="space-y-2.5 pt-1 border-t border-white/15">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-emerald-50 truncate">
                                {btqMixSummary?.isMixed
                                  ? `Campuran: ${btqMixSummary.summaryLabel}`
                                  : getScopeLabel(template, scope)}
                              </span>
                              <span className="font-bold text-white tabular-nums shrink-0">
                                {doneCount}/{totalCount} ({pct}%)
                              </span>
                            </div>

                            <div className="w-full h-2 rounded-full bg-[#094736] overflow-hidden">
                              <div
                                className="h-full bg-white transition-all rounded-full"
                                style={{ width: `${pct}%` }}
                              />
                            </div>

                            <button
                              type="button"
                              disabled={isOpeningSession || isLoadingSessions}
                              onClick={() => handleLaunchReadyAssignmentSession(activeGuruAssignment, activeTrack)}
                              className="w-full min-h-12 px-4 rounded-xl saga-btn-hero-white disabled:opacity-60 text-sm font-bold cursor-pointer transition-colors"
                            >
                              {isOpeningSession
                                ? 'Menyiapkan Data...'
                                : isLoadingSessions
                                  ? 'Memuat Nilai...'
                                  : doneCount >= totalCount && totalCount > 0
                                    ? `Lihat & Edit Nilai (${doneCount}/${totalCount})`
                                    : doneCount > 0
                                      ? `Lanjutkan & Edit Nilai (${doneCount}/${totalCount})`
                                      : `Mulai Menilai (${totalCount} Siswa)`}
                            </button>

                            <div className="space-y-1.5 pt-0.5">
                              <span className="text-[11px] font-medium text-emerald-100/90 block">
                                Format Cetak / Offline:
                              </span>
                              <div className={`grid gap-2 ${existingSessionForActiveGuruTrack ? 'grid-cols-3' : 'grid-cols-2'}`}>
                                <button
                                  type="button"
                                  disabled={isExporting}
                                  onClick={() =>
                                    void handleExportAssignmentBlank(
                                      activeGuruAssignment,
                                      activeTrack,
                                      'DOCX',
                                      existingSessionForActiveGuruTrack
                                    )
                                  }
                                  className="min-h-11 px-2 rounded-xl border border-white/15 saga-btn-hero-action text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  <FileText className="w-4 h-4 text-emerald-200 shrink-0" />
                                  <span>Word</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isExporting}
                                  onClick={() =>
                                    void handleExportAssignmentBlank(
                                      activeGuruAssignment,
                                      activeTrack,
                                      'PDF',
                                      existingSessionForActiveGuruTrack
                                    )
                                  }
                                  className="min-h-11 px-2 rounded-xl border border-white/15 saga-btn-hero-action text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                                >
                                  <SagaPrinterIcon tone="dark" className="w-4 h-4 shrink-0" />
                                  <span>PDF</span>
                                </button>
                                {existingSessionForActiveGuruTrack && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const { OralExamExportService } = await import('../../../lib/oral-exam-export.lib');
                                      OralExamExportService.exportToExcel(existingSessionForActiveGuruTrack);
                                    }}
                                    className="min-h-11 px-2 rounded-xl border border-white/15 saga-btn-hero-action text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                  >
                                    <FileSpreadsheet className="w-4 h-4 text-emerald-200 shrink-0" />
                                    <span>Excel</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Separated Bahasa vs BTQ Tabs (khusus milik penguji aktif) */}
                    {renderTrackSwitcher(activeGuruAssignment.examTracks, { usePersonalCounts: true })}

                    {!activeGuruAssignment.examTracks.includes(activeTrack) && (
                      <div className="p-4 rounded-2xl bg-white border border-slate-200 text-center space-y-2">
                        <p className="text-xs font-bold text-[#0F172A]">
                          Anda tidak ditugaskan menguji jalur {activeTrack === 'BAHASA' ? 'Bahasa' : 'BTQ & Hafalan'}.
                        </p>
                        <p className="text-[11px] text-slate-600">
                          Klik <strong>Lihat Semua Nilai</strong> di bawah jika ingin melihat hasil penguji lain pada jalur ini.
                        </p>
                      </div>
                    )}

                    {/* Sesi tambahan milik penguji yang sama (jika ada >1 sesi tersimpan di jalur ini) */}
                    {activeGuruAssignment.examTracks.includes(activeTrack) &&
                      trackSessions
                        .filter(
                          (s) =>
                            canEditSession(s) &&
                            s.id !== existingSessionForActiveGuruTrack?.id
                        )
                        .map((ownSess) => {
                        const ownScope = getEffectiveSubjectScope(ownSess);
                        const ownStats = calculateOralExamSummaryStats(
                          ownSess.students,
                          ownSess.templateType === 'BAHASA_INGGRIS_ARAB',
                          ownScope
                        );
                        return (
                          <div
                            key={`own_extra_${ownSess.id}`}
                            className="p-3.5 rounded-2xl bg-white border border-slate-200 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <span className="text-xs font-bold text-[#0F172A] block truncate">
                                {ownSess.title}
                              </span>
                              <span className="text-[11px] text-slate-600 block tabular-nums">
                                {ownSess.roomNumber || 'Ruang'} • {ownStats.completedStudents}/{ownStats.totalStudents} siswa
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleOpenSession(ownSess)}
                              className="h-10 px-3.5 rounded-xl saga-btn-primary text-xs font-bold shrink-0 cursor-pointer"
                            >
                              Buka
                            </button>
                          </div>
                        );
                      })}

                    {/* Entry Point Terpisah untuk Melihat Nilai Penguji Lainnya */}
                    <button
                      type="button"
                      onClick={() => {
                        setRecapSearchQuery('');
                        setRecapClassFilter('ALL');
                        setScreen('ALL_RECAP');
                      }}
                      className="w-full p-3.5 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 text-[#0D5C46] flex items-center justify-center shrink-0">
                          <Eye className="w-4.5 h-4.5" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-xs sm:text-sm font-bold text-[#0F172A] block">
                            Lihat Semua Nilai
                          </span>
                          <span className="text-[11px] text-slate-600 block truncate">
                            Pantau hasil penguji &amp; ruang lainnya ({syncedSessions.length} sesi tersimpan)
                          </span>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  </>
                )}

                {!activeGuruAssignment && (
                  <>
                    {renderTrackSwitcher()}
                    {renderAllResultsSection()}
                  </>
                )}
              </>
            )}

            {/* ==================== SCREEN 1B: LIHAT SEMUA NILAI PENGUJI (TERPISAH) ==================== */}
            {screen === 'ALL_RECAP' && !isAdminControl && (
              <div className="space-y-4">
                <div className="p-3 rounded-2xl bg-white border border-slate-200 flex items-center justify-between gap-2 flex-wrap">
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-[#0F172A] block">
                      Semua Nilai Penguji &amp; Rekap Ruangan
                    </span>
                    <span className="text-[11px] text-slate-600 block">
                      Menampilkan hasil seluruh ruang ujian lisan sekolah.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setScreen('LIST')}
                    className="min-h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#0F172A] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Kembali ke Tugas Anda</span>
                  </button>
                </div>

                {renderTrackSwitcher()}
                {renderAllResultsSection()}
              </div>
            )}

            {/* ==================== SCREEN 1: ADMIN OVERVIEW ==================== */}
            {screen === 'LIST' && isAdminControl && (
              <>
                <div className="bg-[#0D5C46] text-white rounded-2xl p-4 sm:p-5 border border-[#094736] shadow-xs space-y-3.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#094736] border border-white/15 text-[11px] font-semibold text-emerald-100">
                      Manajemen Ujian Lisan
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/15 text-[11px] font-bold text-white">
                      {oralPeriodStatus.badgeText}
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-white flex items-center justify-center shrink-0">
                      <SagaOralExamIcon className="w-7 h-7" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-lg sm:text-xl font-bold text-white leading-tight">
                        {allAssignments.filter((a) => a.isActive).length} Penguji Aktif
                      </h3>
                      <p className="text-xs text-emerald-100 mt-0.5 tabular-nums">
                        {syncedSessions.length} sesi penilaian tersimpan • TA {activeAcademicYear}
                      </p>
                    </div>
                  </div>

                  <div className="bg-[#094736] rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs text-emerald-50 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <SagaCalendarAgendaIcon tone="dark" className="w-4 h-4 shrink-0" />
                      <span>Jadwal: {ORAL_EXAM_SCHEDULE_LABEL}</span>
                    </span>
                    <span className="text-emerald-200">{oralPeriodStatus.detailText}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => openCreateScreen(activeTrack)}
                      className="min-h-11 px-3.5 rounded-xl saga-btn-hero-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Plus className="w-4 h-4 shrink-0" />
                      <span>Buat Sesi Baru</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsAdminSetupOpen(true)}
                      className="min-h-11 px-3.5 rounded-xl border border-white/15 saga-btn-hero-action text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <SlidersHorizontal className="w-4 h-4 text-emerald-200 shrink-0" />
                      <span>Kelola Penguji</span>
                    </button>
                  </div>
                </div>

                {/* Tab Pemisah Ujian Bahasa vs BTQ */}
                {renderTrackSwitcher()}

                {/* Seluruh Hasil Penilaian Penguji & Rekap Semua Siswa */}
                {renderAllResultsSection()}
              </>
            )}

            {/* ==================== SCREEN 2: CREATE (ADMIN ONLY) ==================== */}
            {screen === 'CREATE' && isAdminControl && (
              <div className="space-y-4">
                {/* Langkah 1: Pilih Mata Uji */}
                <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-3">
                  <div className="space-y-0.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#0D5C46]">
                      Langkah 1 dari 3
                    </span>
                    <h3 className="text-sm font-bold text-[#0F172A]">
                      {activeTrack === 'BAHASA' ? 'Pilih Mata Pelajaran Bahasa' : 'Pilih Aspek Mengaji (BTQ / Hafalan)'}
                    </h3>
                  </div>

                  {activeTrack === 'BAHASA' ? (
                    <div className="space-y-3">
                      <div className="space-y-2">
                        {[
                          { scope: 'ENGLISH_ONLY' as const, title: 'Bahasa Inggris Saja (3 Kriteria • 0–100)', desc: 'Penguji langsung menilai 3 kriteria Bahasa Inggris skala 0–100.' },
                          { scope: 'ARABIC_ONLY' as const, title: 'Bahasa Arab Saja (3 Kriteria • 0–100)', desc: 'Penguji langsung menilai 3 kriteria Bahasa Arab skala 0–100.' },
                          { scope: 'BOTH' as const, title: 'Bahasa Inggris & Bahasa Arab', desc: 'Menguji keduanya dalam 1 sesi penilaian (masing-masing 3 kriteria).' },
                        ].map((opt) => (
                          <label
                            key={opt.scope}
                            className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                              subjectScopeDraft === opt.scope
                                ? 'border-[#0D5C46] bg-emerald-50/70'
                                : 'border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="radio"
                              name="subjectScope"
                              checked={subjectScopeDraft === opt.scope}
                              onChange={() => setSubjectScopeDraft(opt.scope)}
                              className="mt-1 accent-[#0D5C46] w-4 h-4 shrink-0"
                            />
                            <div>
                              <span className="text-xs sm:text-sm font-bold text-[#0F172A] block">{opt.title}</span>
                              <span className="text-[11px] text-slate-600 block">{opt.desc}</span>
                            </div>
                          </label>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {[
                        { scope: 'BTQ_ONLY' as const, title: 'BTQ Saja (3 Kriteria • 0–100)', desc: "Lebih ringkas bila hanya menguji Baca Tulis Qur'an." },
                        { scope: 'BOTH' as const, title: 'BTQ & Hafalan (Keduanya)', desc: 'Menguji nilai BTQ sekaligus nilai Hafalan / Tahfidz (3 kriteria).' },
                        { scope: 'HAFALAN_ONLY' as const, title: 'Hafalan Saja (3 Kriteria • 0–100)', desc: 'Khusus menilai setoran hafalan / tahfidz siswa.' },
                      ].map((opt) => (
                        <label
                          key={opt.scope}
                          className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                            subjectScopeDraft === opt.scope
                              ? 'border-[#0D5C46] bg-emerald-50/70'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="radio"
                            name="subjectScope"
                            checked={subjectScopeDraft === opt.scope}
                            onChange={() => setSubjectScopeDraft(opt.scope)}
                            className="mt-1 accent-[#0D5C46] w-4 h-4 shrink-0"
                          />
                          <div>
                            <span className="text-xs sm:text-sm font-bold text-[#0F172A] block">{opt.title}</span>
                            <span className="text-[11px] text-slate-600 block">{opt.desc}</span>
                          </div>
                        </label>
                      ))}
                    </div>
                  )}

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-700">
                        3 Kriteria Penilaian (Skala 0–100 per Kriteria)
                      </span>
                      <button
                        type="button"
                        onClick={() => setCriteriaLabelsDraft(getDefaultCriteriaLabels(activeTrack))}
                        className="text-[11px] font-bold text-[#0D5C46] hover:underline cursor-pointer"
                      >
                        Reset Default
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {[0, 1, 2].map((idx) => (
                        <input
                          key={`create_crit_${idx}`}
                          type="text"
                          value={criteriaLabelsDraft[idx] ?? ''}
                          onChange={(e) => {
                            const next: OralExamCriteriaLabels = [
                              criteriaLabelsDraft[0],
                              criteriaLabelsDraft[1],
                              criteriaLabelsDraft[2],
                            ];
                            next[idx] = e.target.value;
                            setCriteriaLabelsDraft(next);
                          }}
                          placeholder={`Kriteria ${idx + 1}`}
                          className="w-full h-10 px-2.5 bg-white border border-slate-300 rounded-lg text-base sm:text-xs font-semibold text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Langkah 2: Pilih Daftar Siswa / Penguji */}
                <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-3">
                  <div className="space-y-0.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#0D5C46]">
                      Langkah 2 dari 3
                    </span>
                    <h3 className="text-sm font-bold text-[#0F172A]">
                      Pilih Daftar Peserta Ujian
                    </h3>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRosterSourceMode('OFFICIAL_GROUP');
                        if (selectedGroupIds.length === 0 && trackSelectableAssignments.length > 0) {
                          setSelectedGroupIds(trackSelectableAssignments.map((g) => g.id));
                        }
                      }}
                      className={`min-h-11 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 transition-colors ${
                        rosterSourceMode === 'OFFICIAL_GROUP'
                          ? 'bg-[#0D5C46] border-[#0D5C46] text-white'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                      }`}
                    >
                      <UserCheck className="w-4 h-4 shrink-0" />
                      <span>Kelompok Penguji</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRosterSourceMode('CLASS_FULL')}
                      className={`min-h-11 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 transition-colors ${
                        rosterSourceMode === 'CLASS_FULL'
                          ? 'bg-[#0D5C46] border-[#0D5C46] text-white'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                      }`}
                    >
                      <Users className="w-4 h-4 shrink-0" />
                      <span>Satu Kelas Penuh</span>
                    </button>
                  </div>

                  {rosterSourceMode === 'OFFICIAL_GROUP' ? (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <label className="text-xs font-bold text-slate-700">
                          Ceklis Penguji &amp; Penempatan ({selectedAssignments.length}/{trackSelectableAssignments.length})
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleSelectAllGroupChecklists}
                            className="min-h-9 px-3 rounded-lg saga-btn-primary text-[11px] font-bold cursor-pointer"
                          >
                            Pilih Semua ({trackSelectableAssignments.length})
                          </button>
                          <button
                            type="button"
                            onClick={handleClearAllGroupChecklists}
                            className="min-h-9 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-bold cursor-pointer"
                          >
                            Kosongkan
                          </button>
                        </div>
                      </div>

                      {trackSelectableAssignments.length > 5 && (
                        <div className="relative">
                          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            value={groupChecklistSearch}
                            onChange={(e) => setGroupChecklistSearch(e.target.value)}
                            placeholder="Cari nama penguji, ruang, atau kelas..."
                            className="w-full h-11 pl-9 pr-3 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-xs text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                          />
                        </div>
                      )}

                      <div className="border border-slate-200 rounded-xl max-h-72 overflow-y-auto bg-white">
                        {filteredChecklistAssignments.length === 0 ? (
                          <p className="p-4 text-xs text-slate-500 text-center">
                            Tidak ada penguji yang cocok dengan pencarian.
                          </p>
                        ) : (
                          filteredChecklistAssignments.map((grp, idx) => {
                            const checked = selectedGroupIds.includes(grp.id);
                            const alreadyExists = existingTrackGroupIds.has(grp.id);
                            const rowBorder =
                              idx < filteredChecklistAssignments.length - 1
                                ? 'border-b border-slate-100'
                                : '';
                            return (
                              <label
                                key={grp.id}
                                className={`flex items-center gap-3 px-3 py-2.5 min-h-12 cursor-pointer transition-colors ${rowBorder} ${
                                  checked ? 'bg-emerald-50/70' : 'bg-white hover:bg-slate-50'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => handleToggleGroupChecklist(grp.id)}
                                  className="w-5 h-5 accent-[#0D5C46] rounded cursor-pointer shrink-0"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-xs sm:text-sm font-bold text-[#0F172A] truncate">
                                      {grp.examinerName}
                                    </span>
                                    {alreadyExists && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-[#0D5C46] border border-emerald-200 text-[10px] font-bold shrink-0">
                                        Sudah Ada Sesi
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[11px] text-slate-500 block">
                                    {grp.roomNumber} • {grp.className === 'SMA' ? 'SMA' : `Kelas ${grp.className}`} •{' '}
                                    {grp.students.length} siswa
                                  </span>
                                </div>
                              </label>
                            );
                          })
                        )}
                      </div>

                      {selectedAssignments.length > 0 ? (
                        <p className="text-[11px] text-[#0D5C46] font-semibold">
                          Terpilih {selectedAssignments.length} penguji (total {totalSelectedStudentCount} siswa).
                        </p>
                      ) : (
                        <p className="text-[11px] text-rose-600 font-semibold">
                          Centang minimal 1 penguji untuk membuat atau menyiapkan sesi ujian.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-slate-700 block">
                        Pilih Kelas:
                      </label>
                      <WebSelect
                        ariaLabel="Pilih Kelas"
                        value={selectedClass}
                        onChange={setSelectedClass}
                        options={createClassOptions}
                      />
                    </div>
                  )}
                </div>

                {/* Langkah 3: Identitas Penguji, Ruang, Tanggal */}
                <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-3">
                  <div className="space-y-0.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#0D5C46]">
                      Langkah 3 dari 3
                    </span>
                    <h3 className="text-sm font-bold text-[#0F172A]">
                      {rosterSourceMode === 'OFFICIAL_GROUP' && selectedAssignments.length > 1
                        ? `Tanggal & Ringkasan (${selectedAssignments.length} Penguji)`
                        : 'Cek Nama Penguji & Ruang'}
                    </h3>
                  </div>

                  {rosterSourceMode === 'OFFICIAL_GROUP' && selectedAssignments.length > 1 ? (
                    <div className="space-y-3">
                      <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-[#0F172A] leading-relaxed">
                        <strong>{selectedAssignments.length} penguji</strong> ({totalSelectedStudentCount} siswa) siap dibuat sesuai penempatan. Nilai yang sudah ada tetap aman.
                      </div>
                      {renderExecutionDateField('Tanggal Ujian')}
                    </div>
                  ) : (
                  <div className="space-y-2.5">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="text-xs font-bold text-slate-700">
                          Nama Penguji (Manajemen Guru &amp; Staf)
                        </label>
                        {staffDirectory.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setUseManualExaminerInput((prev) => !prev)}
                            className="text-[11px] font-bold text-[#0D5C46] hover:underline cursor-pointer"
                          >
                            {useManualExaminerInput ? 'Pilih dari Daftar Guru' : 'Ketik Manual'}
                          </button>
                        )}
                      </div>

                      {!useManualExaminerInput && staffDirectory.length > 0 ? (
                        <WebSelect
                          ariaLabel="Pilih Nama Penguji"
                          searchable
                          searchPlaceholder="Ketik nama penguji..."
                          value={selectedExaminerUserId}
                          onChange={handleSelectExaminerStaff}
                          options={createExaminerOptions}
                        />
                      ) : (
                        <input
                          type="text"
                          value={examinerName}
                          onChange={(e) => {
                            setExaminerName(e.target.value);
                            setSelectedExaminerUserId('');
                            setExaminerNppDraft(null);
                          }}
                          placeholder="Nama lengkap penguji"
                          className="w-full h-11 px-3.5 bg-white border border-slate-300 rounded-xl text-base sm:text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                        />
                      )}
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">Ruangan</label>
                      <input
                        type="text"
                        value={roomNumber}
                        onChange={(e) => setRoomNumber(e.target.value)}
                        placeholder="Ruang 01"
                        className="w-full h-11 px-3.5 bg-white border border-slate-300 rounded-xl text-base sm:text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                      />
                    </div>

                    {renderExecutionDateField('Tanggal')}

                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">
                        Judul Lembar Ujian (Opsional)
                      </label>
                      <input
                        type="text"
                        value={sessionTitle}
                        onChange={(e) => setSessionTitle(e.target.value)}
                        placeholder="Otomatis terisi bila dikosongkan"
                        className="w-full h-11 px-3.5 bg-white border border-slate-300 rounded-xl text-base sm:text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                      />
                    </div>
                  </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== SCREEN 3: ASSESS ==================== */}
            {screen === 'ASSESS' && currentSession && (
              <div className="space-y-3">
                {isCurrentSessionReadOnly && (
                  <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-[#0F172A] flex items-center gap-2 font-medium">
                    <Eye className="w-4 h-4 text-[#0D5C46] shrink-0" />
                    <span className="truncate">
                      Lihat saja • Penguji: <strong>{currentSession.examinerName}</strong>
                    </span>
                  </div>
                )}

                {/* Compact Progress & Panduan Bar */}
                <div className="p-3 rounded-2xl bg-white border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#0D5C46] text-white truncate">
                        {getScopeLabel(currentSession.templateType, effectiveScope)}
                      </span>
                      <span className="text-xs font-bold text-[#0F172A] tabular-nums shrink-0">
                        {summaryStats?.completedStudents ?? 0}/{summaryStats?.totalStudents ?? 0}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowRubricGuide((prev) => !prev)}
                      className="h-9 px-2.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <span>Panduan</span>
                      {showRubricGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  {showRubricGuide && (
                    <div className="space-y-2 pt-1.5 border-t border-slate-100">
                      <div className="space-y-1 text-xs text-slate-700">
                        {[0, 1, 2].map((idx) => (
                          <p key={`guide_${idx}`} className="leading-snug">
                            <strong className="text-[#0F172A]">
                              {idx + 1}. {activeSessionCriteriaLabels[idx]}:
                            </strong>{' '}
                            {activeSessionCriteriaHelpers[idx]}
                          </p>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold">
                          A (91–100) Sangat Baik
                        </div>
                        <div className="p-2 rounded-lg bg-blue-50 border border-blue-200 text-blue-900 font-bold">
                          B (81–90) Baik
                        </div>
                        <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-bold">
                          C (61–80) Cukup
                        </div>
                        <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 font-bold">
                          D (0–60) Bimbingan
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* View Switcher */}
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setAssessViewMode('FOCUS')}
                    className={`min-h-11 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                      assessViewMode === 'FOCUS'
                        ? 'bg-white text-[#0F172A] border-slate-200 shadow-2xs'
                        : 'text-slate-600 hover:text-[#0F172A] border-transparent'
                    }`}
                  >
                    Satu per Satu
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssessViewMode('ALL')}
                    className={`min-h-11 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                      assessViewMode === 'ALL'
                        ? 'bg-white text-[#0F172A] border-slate-200 shadow-2xs'
                        : 'text-slate-600 hover:text-[#0F172A] border-transparent'
                    }`}
                  >
                    Daftar ({currentSession.students.length})
                  </button>
                </div>

                {/* Mode 1: Nilai Satu per Satu */}
                {assessViewMode === 'FOCUS' && (
                  <>
                    {currentSession.students.length === 0 ? (
                      <div className="p-6 rounded-2xl bg-white border border-slate-200 text-center space-y-3">
                        <SagaEmptyListIllustration className="w-14 h-14 mx-auto" />
                        <p className="text-sm font-bold text-[#0F172A]">Daftar siswa kosong</p>
                        {isAdminControl && (
                          <button
                            type="button"
                            onClick={() => {
                              setNewStudentNameDraft('');
                              setAddStudentDialogOpen(true);
                            }}
                            className="h-11 px-4 rounded-xl saga-btn-primary text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                            <span>Tambah Siswa Pertama</span>
                          </button>
                        )}
                      </div>
                    ) : activeFocusStudent ? (
                      <div className="space-y-3">
                        {/* Searchable Web Student Dropdown */}
                        <div className="flex items-center gap-2 w-full min-w-0">
                          <div className="flex-1 min-w-0">
                            <WebSelect
                              ariaLabel="Cari dan pilih siswa"
                              searchable
                              searchPlaceholder="Ketik nama siswa..."
                              emptyText="Nama siswa tidak ditemukan."
                              value={String(activeStudentIndex)}
                              onChange={(val) => setActiveStudentIndex(Number(val))}
                              options={studentSelectOptions}
                            />
                          </div>
                          {isAdminControl && (
                            <button
                              type="button"
                              onClick={() => {
                                setNewStudentNameDraft('');
                                setAddStudentDialogOpen(true);
                              }}
                              aria-label="Tambah Siswa Baru"
                              title="Tambah Siswa Baru"
                              className="w-11 h-11 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer shrink-0"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        {/* Active Student Assessment Card */}
                        <div className="p-3.5 sm:p-4 rounded-2xl bg-white border border-slate-200 space-y-3.5 w-full min-w-0 overflow-hidden">
                          <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3 min-w-0">
                            <div className="min-w-0 flex-1">
                              <span className="text-[11px] font-semibold text-slate-500 block">
                                Siswa {activeStudentIndex + 1} dari {currentSession.students.length}
                              </span>
                              <h3 className="text-base font-bold text-[#0F172A] wrap-break-word">
                                {activeFocusStudent.studentName}
                              </h3>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {(() => {
                                const isCompleted = isStudentOralExamCompleted(
                                  activeFocusStudent,
                                  currentSession.templateType,
                                  effectiveScope
                                );
                                const isPendingCloudSync = unsavedStudentIds.includes(
                                  activeFocusStudent.studentId
                                );
                                if (isCompleted && !isPendingCloudSync) {
                                  return (
                                    <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                      Tersimpan
                                    </span>
                                  );
                                }
                                if (isPendingCloudSync) {
                                  return (
                                    <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                      {isSavingSession ? 'Menyimpan...' : 'Belum Disimpan'}
                                    </span>
                                  );
                                }
                                return (
                                  <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-600">
                                    Belum Dinilai
                                  </span>
                                );
                              })()}
                              {isAdminControl && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveStudent(activeStudentIndex)}
                                  aria-label="Hapus siswa ini"
                                  className="w-10 h-10 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>

                          {isBahasaSession
                            ? renderBahasaAssessmentBody(activeFocusStudent, activeStudentIndex)
                            : renderBtqAssessmentBody(activeFocusStudent, activeStudentIndex)}
                        </div>

                        {/* Export Row */}
                        {renderSessionExportActions()}
                      </div>
                    ) : null}
                  </>
                )}

                {/* Mode 2: Daftar Semua Siswa */}
                {assessViewMode === 'ALL' && (
                  <div className="space-y-3">
                    {renderSessionExportActions()}
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="relative flex-1 min-w-0">
                        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Ketik nama siswa..."
                          className="w-full min-w-0 h-11 pl-9 pr-9 bg-white border border-slate-300 rounded-xl text-base sm:text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                        />
                        {searchQuery && (
                          <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            aria-label="Hapus pencarian"
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                      {isAdminControl && (
                        <button
                          type="button"
                          onClick={() => {
                            setNewStudentNameDraft('');
                            setAddStudentDialogOpen(true);
                          }}
                          className="h-11 px-3 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-[#0F172A] text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Siswa</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { key: 'ALL' as const, label: `Semua (${currentSession.students.length})` },
                        {
                          key: 'UNASSESSED' as const,
                          label: `Belum (${currentSession.students.length - (summaryStats?.completedStudents ?? 0)})`,
                        },
                        { key: 'ASSESSED' as const, label: `Sudah (${summaryStats?.completedStudents ?? 0})` },
                      ].map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setStatusFilter(tab.key)}
                          className={`min-h-11 px-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                            statusFilter === tab.key
                              ? 'bg-[#0D5C46] border-[#0D5C46] text-white'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {filteredStudentsWithIndex.length === 0 ? (
                      <div className="p-6 rounded-xl bg-white border border-slate-200 text-center space-y-2">
                        <p className="text-xs font-bold text-slate-700">Tidak ada siswa yang sesuai filter.</p>
                        {(searchQuery || statusFilter !== 'ALL') && (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery('');
                              setStatusFilter('ALL');
                            }}
                            className="h-10 px-3 rounded-xl bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Tampilkan Semua</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {filteredStudentsWithIndex.map(({ student, originalIndex }) => {
                          const done = isStudentOralExamCompleted(student, currentSession.templateType, effectiveScope);
                          const studentBtqScope = !isBahasaSession
                            ? getEffectiveStudentBtqScope(student, effectiveScope)
                            : 'BOTH';
                          const engSnap = getSubjectCriteriaSnapshot(student, 'english');
                          const araSnap = getSubjectCriteriaSnapshot(student, 'arabic');
                          const btqSnap = getSubjectCriteriaSnapshot(student, 'btq');
                          const hafSnap = getSubjectCriteriaSnapshot(student, 'hafalan');
                          const formatSnapLabel = (label: string, snap: ReturnType<typeof getSubjectCriteriaSnapshot>) => {
                            if (snap.isComplete && snap.effectiveScore !== null) {
                              return `${label}: ${snap.effectiveScore} (${snap.effectivePredicate || '-'})`;
                            }
                            if (snap.filledCount > 0) {
                              return `${label}: ${snap.filledCount}/3 kriteria`;
                            }
                            return `${label}: Belum`;
                          };
                          const summaryText = isBahasaSession
                            ? [
                                effectiveScope !== 'ARABIC_ONLY' ? formatSnapLabel('Inggris', engSnap) : '',
                                effectiveScope !== 'ENGLISH_ONLY' ? formatSnapLabel('Arab', araSnap) : '',
                              ]
                                .filter(Boolean)
                                .join(' • ')
                            : [
                                studentBtqScope === 'HAFALAN_ONLY'
                                  ? 'BTQ: Tidak Ikut'
                                  : formatSnapLabel('BTQ', btqSnap),
                                studentBtqScope === 'BTQ_ONLY'
                                  ? 'Hafalan: Tidak Ikut'
                                  : formatSnapLabel('Hafalan', hafSnap),
                              ].join(' • ');

                          const hasPartialProgress = isBahasaSession
                            ? (effectiveScope !== 'ARABIC_ONLY' && engSnap.filledCount > 0) ||
                              (effectiveScope !== 'ENGLISH_ONLY' && araSnap.filledCount > 0)
                            : (studentBtqScope !== 'HAFALAN_ONLY' && btqSnap.filledCount > 0) ||
                              (studentBtqScope !== 'BTQ_ONLY' && hafSnap.filledCount > 0);

                          return (
                            <div
                              key={`${student.studentId}_${originalIndex}`}
                              className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2.5 w-full min-w-0"
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                                    {originalIndex + 1}. {student.studentName}
                                  </p>
                                  {!isBahasaSession && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${getBtqScopePillClass(studentBtqScope)}`}
                                    >
                                      {getBtqScopeShortLabel(studentBtqScope)}
                                    </span>
                                  )}
                                  {unsavedStudentIds.includes(student.studentId) && (
                                    <span className="px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 bg-amber-50 text-amber-800 border-amber-200">
                                      {isSavingSession ? 'Menyimpan...' : 'Belum Disimpan'}
                                    </span>
                                  )}
                                </div>
                                <p className={`text-[11px] ${
                                  done
                                    ? 'text-emerald-700 font-semibold'
                                    : hasPartialProgress
                                      ? 'text-amber-700 font-semibold'
                                      : 'text-slate-500'
                                }`}>
                                  {done || hasPartialProgress || !isBahasaSession ? summaryText : 'Belum dinilai'}
                                </p>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  setActiveStudentIndex(originalIndex);
                                  setAssessViewMode('FOCUS');
                                }}
                                className={`h-11 px-3.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer transition-colors ${
                                  done
                                    ? 'bg-slate-100 hover:bg-slate-200 text-[#0F172A]'
                                    : 'saga-btn-primary'
                                }`}
                              >
                                {isCurrentSessionReadOnly ? 'Lihat' : done ? 'Ubah' : 'Nilai'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 3. STICKY BOTTOM ACTION BAR (THUMB ZONE) */}
        {(!isPageMode || hasFooterContent) && (
          <footer
            className={
              isPageMode
                ? `${
                    isAdminControl
                      ? 'sticky bottom-3 max-w-3xl mx-auto'
                      : isKepsekControl
                        ? 'sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-3 max-w-3xl mx-auto'
                        : 'sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-3'
                  } z-20 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-2xl p-3 shadow-lg w-full`
                : 'sticky bottom-0 z-20 bg-white border-t border-slate-200 p-3 pb-[max(12px,env(safe-area-inset-bottom))] shrink-0'
            }
          >
            <div className={isPageMode ? 'w-full' : 'w-full max-w-lg mx-auto'}>
              {screen === 'LIST' && isAdminControl && (
                <button
                  type="button"
                  onClick={() => openCreateScreen(activeTrack)}
                  className="w-full h-12 px-4 rounded-xl saga-btn-primary text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    {activeTrack === 'BAHASA' ? 'Buat Sesi Ujian Bahasa' : 'Buat Sesi Ujian BTQ'}
                  </span>
                </button>
              )}

              {!isPageMode && screen === 'LIST' && !isAdminControl && (
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full h-12 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-bold cursor-pointer"
                >
                  Tutup
                </button>
              )}

              {screen === 'CREATE' && isAdminControl && (
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setScreen('LIST')}
                    className="h-12 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-bold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={
                      isCreatingLoading ||
                      (rosterSourceMode === 'OFFICIAL_GROUP' && selectedAssignments.length === 0)
                    }
                    onClick={handleCreateSessionSubmit}
                    className="flex-1 h-12 px-4 rounded-xl saga-btn-primary disabled:opacity-50 text-xs sm:text-sm font-bold cursor-pointer transition-colors"
                  >
                    {isCreatingLoading
                      ? 'Menyiapkan...'
                      : rosterSourceMode === 'OFFICIAL_GROUP' && selectedAssignments.length > 1
                        ? `Buat Sesi (${selectedAssignments.length} Penguji)`
                        : 'Mulai Menilai Sekarang'}
                  </button>
                </div>
              )}

              {screen === 'ASSESS' && currentSession && assessViewMode === 'FOCUS' && (
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    disabled={activeStudentIndex <= 0}
                    onClick={() => setActiveStudentIndex((idx) => Math.max(0, idx - 1))}
                    aria-label="Siswa sebelumnya"
                    className={`h-12 ${isCurrentSessionReadOnly ? 'w-11 px-0' : 'px-3'} rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer shrink-0`}
                  >
                    <ChevronLeft className="w-4 h-4" />
                    {!isCurrentSessionReadOnly && <span>Sblm</span>}
                  </button>

                  {isCurrentSessionReadOnly ? (
                    <>
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={handleExportDocx}
                        aria-label="Unduh Word .docx"
                        className="flex-1 h-12 px-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0D5C46] text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <FileText className="w-4 h-4 shrink-0" />
                        <span>Word</span>
                      </button>
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={handleExportPdf}
                        className="flex-1 h-12 px-2 rounded-xl saga-btn-primary text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <SagaPrinterIcon tone="dark" className="w-4 h-4 shrink-0" />
                        <span>PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportExcel}
                        className="flex-1 h-12 px-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0F172A] text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <FileSpreadsheet className="w-4 h-4 text-[#0D5C46] shrink-0" />
                        <span>Excel</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={!isDirty || isSavingSession}
                      onClick={() => handleSaveSession(false)}
                      className={`flex-1 h-12 px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        isDirty
                          ? 'saga-btn-primary'
                          : 'bg-slate-100 text-slate-500 border border-slate-200'
                      }`}
                    >
                      <Save className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {isSavingSession
                          ? 'Menyimpan...'
                          : isDirty
                            ? lastAutoSaveError
                              ? 'Simpan Ulang'
                              : (summaryStats?.completedStudents ?? 0) > 0
                                ? 'Simpan Perubahan'
                                : 'Simpan Nilai'
                            : 'Tersimpan'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (activeStudentIndex < currentSession.students.length - 1) {
                        setActiveStudentIndex((idx) => idx + 1);
                      } else {
                        setAssessViewMode('ALL');
                      }
                    }}
                    aria-label={activeStudentIndex < currentSession.students.length - 1 ? 'Siswa selanjutnya' : 'Daftar siswa'}
                    className={`h-12 ${isCurrentSessionReadOnly ? 'w-11 px-0' : 'px-3'} rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer shrink-0 transition-colors`}
                  >
                    {!isCurrentSessionReadOnly && (
                      <span>
                        {activeStudentIndex < currentSession.students.length - 1 ? 'Lanjut' : 'Daftar'}
                      </span>
                    )}
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {screen === 'ASSESS' && currentSession && assessViewMode === 'ALL' && (
                <div className="flex items-center gap-2">
                  {!isCurrentSessionReadOnly && (
                    <button
                      type="button"
                      disabled={!isDirty || isSavingSession}
                      onClick={() => handleSaveSession(false)}
                      className={`flex-1 h-12 px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        isDirty
                          ? 'saga-btn-primary'
                          : 'bg-slate-100 text-slate-500 border border-slate-200'
                      }`}
                    >
                      <Save className="w-4 h-4 shrink-0" />
                      <span>
                        {isSavingSession
                          ? 'Menyimpan...'
                          : isDirty
                            ? 'Simpan Perubahan'
                            : 'Tersimpan'}
                      </span>
                    </button>
                  )}
                  {isCurrentSessionReadOnly && (
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={handleExportDocx}
                      className="flex-1 h-12 px-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0D5C46] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      <FileText className="w-4 h-4 shrink-0" />
                      <span>Word</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={handleExportPdf}
                    className={`${isCurrentSessionReadOnly ? 'flex-1 saga-btn-primary' : 'border border-slate-300 bg-white hover:bg-slate-50 text-[#0F172A]'} h-12 px-3.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors disabled:opacity-50`}
                  >
                    <SagaPrinterIcon tone={isCurrentSessionReadOnly ? 'dark' : 'light'} className="w-4 h-4 shrink-0" />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    className={`${isCurrentSessionReadOnly ? 'flex-1' : ''} h-12 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0F172A] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0`}
                  >
                    <FileSpreadsheet className="w-4 h-4 text-[#0D5C46]" />
                    <span>Excel</span>
                  </button>
                </div>
              )}
            </div>
          </footer>
        )}
    </div>
  );

  if (isPageMode || typeof document === 'undefined') {
    return viewBody;
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="oral-exam-title"
      className="fixed inset-0 z-100 flex items-center justify-center bg-black/60 md:p-4 md:backdrop-blur-xs"
    >
      {viewBody}

      {/* Modal Pengaturan Penguji Admin (hanya saat modal mode) */}
      {isAdminControl && isAdminSetupOpen && (
        <OralExamAdminSetupModal
          isOpen={isAdminSetupOpen}
          displayMode="modal"
          onClose={() => {
            setIsAdminSetupOpen(false);
            loadAssignments();
          }}
          academicYear={activeAcademicYear}
        />
      )}

      {/* Bottom-sheet Mobile / Clean Modal Desktop: Tambah Siswa Baru (Admin Only, modal mode) */}
      {isAdminControl && addStudentDialogOpen && (
        <div className="fixed inset-0 z-120 flex items-end md:items-center justify-center p-0 md:p-4 bg-slate-900/60 backdrop-blur-xs">
          <form
            onSubmit={handleConfirmAddStudent}
            className="bg-white rounded-t-2xl md:rounded-2xl md:max-w-md w-full p-5 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl border border-slate-200 space-y-4"
          >
            <div className="space-y-1">
              <h3 className="text-base font-bold text-[#0F172A]">Tambah Siswa ke Sesi Ujian</h3>
              <p className="text-xs text-slate-600">
                Ketik nama lengkap siswa untuk dimasukkan ke daftar ujian ini.
              </p>
            </div>
            <input
              type="text"
              autoFocus
              value={newStudentNameDraft}
              onChange={(e) => setNewStudentNameDraft(e.target.value)}
              placeholder="Contoh: Ahmad Fauzan"
              className="w-full h-12 bg-white border border-slate-300 rounded-xl px-3.5 text-base font-medium text-[#0F172A] focus:ring-2 focus:ring-[#0D5C46] focus:outline-none"
            />
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setAddStudentDialogOpen(false)}
                className="flex-1 h-12 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex-1 h-12 rounded-xl saga-btn-primary text-xs sm:text-sm font-bold cursor-pointer"
              >
                Tambah Siswa
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bottom-sheet Mobile / Clean Modal Desktop: Konfirmasi Aksi (modal mode) */}
      {confirmDialog && (
        <div className="fixed inset-0 z-120 flex items-end md:items-center justify-center p-0 md:p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-t-2xl md:rounded-2xl md:max-w-md w-full p-5 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl border border-slate-200 space-y-4">
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-[#0F172A]">{confirmDialog.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{confirmDialog.message}</p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="sm:flex-1 h-12 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-bold cursor-pointer"
              >
                Batal
              </button>
              {confirmDialog.secondaryLabel && confirmDialog.onSecondary && (
                <button
                  type="button"
                  onClick={confirmDialog.onSecondary}
                  className="sm:flex-1 h-12 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs sm:text-sm font-bold cursor-pointer"
                >
                  {confirmDialog.secondaryLabel}
                </button>
              )}
              <button
                type="button"
                onClick={confirmDialog.onConfirm}
                className={`sm:flex-1 h-12 rounded-xl text-xs sm:text-sm font-bold cursor-pointer ${
                  confirmDialog.tone === 'danger'
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : 'saga-btn-primary'
                }`}
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
};
