import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  ArrowLeft,
  Calendar,
  UserCheck,
  Clock,
  Sparkles,
  Download,
  Printer,
  ShieldAlert,
  Crown,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Trash2,
  Users,
  Check,
  Sliders,
  FileText,
  ListFilter,
  DoorOpen,
  LayoutGrid,
  BookOpen,
  Info,
  Zap,
  Copy,
  Smartphone,
  ClipboardCheck,
  ArrowLeftRight,
  ArrowRight,
  Edit3,
  ChevronDown,
  GraduationCap,
  SlidersHorizontal,
  Upload,
  FileSpreadsheet,
} from 'lucide-react';
import {
  SagaCalendarAgendaIcon,
  SagaEmptyListIllustration,
  SagaEmptyScheduleIllustration,
  SagaPrinterIcon,
} from '../../../components/ui/SagaServiceIcons';
import * as XLSX from 'xlsx';
import { formatTimeForInput, getTodayDateInJakarta } from '../../../utils/time.utils';
import { useAuthStore } from '../../../store/useAuthStore';
import { useSettingsStore } from '../../../store/useSettingsStore';
import type { UserProfile } from '../../../types/database.types';
import type {
  ExamType,
  CommitteeRole,
  ExamCommitteeMember,
  ExamScheduleData,
  ExamScheduleFormConfig,
  SessionTimeSlot,
  DaySessionOverride,
  EducationLevel,
  ExamProctorItem,
} from '../../../types/exam-schedule.types';
import { ExamCommitteeRepository } from '../../../repositories/ExamCommitteeRepository';
import { ExamScheduleRepository } from '../../../repositories/ExamScheduleRepository';
import { ExamSchedulerService } from '../../../services/exam-scheduler.service';
import { ExamMatrixBuilderService } from '../../../services/exam-matrix-builder.service';
import { ExamWordExporterService } from '../../../services/exam-word-exporter.service';
import { ExamAdministrativeDocsModal } from './ExamAdministrativeDocsModal';
import { ExamProctorSwapModal } from './ExamProctorSwapModal';
import { ExamSubjectSwapModal } from './ExamSubjectSwapModal';
import { ExamPeriodSettingsModal } from './ExamPeriodSettingsModal';
import { ExamPeriodRepository, EXAM_PERIOD_CHANGED_EVENT } from '../../../repositories/ExamPeriodRepository';
import type { AdminDocType } from '../../../services/exam-administrative-docs.service';
import type { ExamPeriodStatus } from '../../../types/exam-schedule.types';
import {
  ExamScheduleAIGeneratorService,
  getExamAIPromptPresets,
} from '../../../services/exam-ai-generator.service';
import { AdministrationRepository, ADMIN_YEAR_CHANGED_EVENT, AVAILABLE_ACADEMIC_YEARS } from '../../../repositories/AdministrationRepository';
import { StudentRepository } from '../../../repositories/StudentRepository';
import { ProviderFactory } from '../../../providers/provider-factory';
import { normalizeClassCode, resolveSchoolLevel } from '../../../utils/class.utils';
import { logger } from '../../../utils/logger.utils';
import { NotificationService } from '../../../services/notification-permission.service';

const formatIndonesianDateLabel = (dateStr: string) => {
  try {
    const [y, m, d] = dateStr.split('-');
    if (y && m && d) {
      const months = [
        '', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
        'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
      ];
      const mIdx = parseInt(m, 10);
      return `${parseInt(d, 10)} ${months[mIdx] || m} ${y}`;
    }
  } catch {}
  return dateStr;
};

const getSessionDurationText = (start?: string, end?: string) => {
  if (!start || !end) return '';
  try {
    const [h1, m1] = start.split(':').map(Number);
    const [h2, m2] = end.split(':').map(Number);
    if (!isNaN(h1) && !isNaN(m1) && !isNaN(h2) && !isNaN(m2)) {
      const diff = (h2 * 60 + m2) - (h1 * 60 + m1);
      if (diff > 0) return `${diff} mnt`;
    }
  } catch {}
  return '';
};

interface ExamScheduleAndProctorModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserProfile;
  initialTab?: 'ai_prompt' | 'form' | 'subjects' | 'proctors' | 'my_schedule' | 'committee';
  initialLevel?: EducationLevel;
  readOnly?: boolean;
}

export type ProctorViewMode = 'CARDS' | 'MATRIX' | 'TABLE';

const CANONICAL_SCHOOL_SUBJECTS = [
  'PAI',
  'Pendidikan Pancasila',
  'B. Indonesia',
  'B. Inggris',
  'Matematika',
  'IPA',
  'IPS',
  'Informatika',
  'Biologi',
  'Ekonomi',
  'Akuntansi',
  'B. Arab',
  'Hadits',
  'BTQ',
  'PJOK',
  'Seni Budaya',
];

function normalizeSubjectToCanonical(name: string): string {
  const clean = (name || '').trim();
  const lower = clean.toLowerCase();
  if (lower === 'mtk' || lower === 'matematika' || lower === 'math') return 'Matematika';
  if (lower === 'pp' || lower === 'pkn' || lower === 'ppkn' || lower === 'pendidikan pancasila' || lower.includes('pancasila')) return 'Pendidikan Pancasila';
  if (lower === 'b. indonesia' || lower === 'bahasa indonesia' || lower === 'bind' || lower === 'b. indo' || lower === 'b indo') return 'B. Indonesia';
  if (lower === 'b. inggris' || lower === 'bahasa inggris' || lower === 'bing' || lower === 'b. ing' || lower === 'b ing') return 'B. Inggris';
  if (lower === 'b. arab' || lower === 'bahasa arab' || lower === 'barab') return 'B. Arab';
  if (lower === 'pai' || lower.includes('agama islam')) return 'PAI';
  if (lower === 'ipa' || lower === 'sains') return 'IPA';
  if (lower === 'ips' || lower === 'sosial') return 'IPS';
  if (lower === 'sbpk' || lower === 'seni budaya') return 'Seni Budaya';
  if (lower === 'tik' || lower === 'informatika') return 'Informatika';
  if (lower === 'btq' || lower.includes('baca tulis quran')) return 'BTQ';
  if (lower === 'hadits' || lower === 'hadis') return 'Hadits';
  if (lower === 'biologi') return 'Biologi';
  if (lower === 'ekonomi') return 'Ekonomi';
  if (lower === 'akuntansi' || lower === 'akutansi') return 'Akuntansi';
  if (lower === 'pjok' || lower.includes('olahraga')) return 'PJOK';
  if (lower === 'fisika') return 'Fisika';
  if (lower === 'kimia') return 'Kimia';
  return clean;
}

const DEFAULT_SUBJECTS = CANONICAL_SCHOOL_SUBJECTS;

const DEFAULT_CLASSES = ['7A', '7B', '8A', '8B', '9A', '9B', 'Ruang 7'];

export const ExamScheduleAndProctorModal: React.FC<ExamScheduleAndProctorModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  initialTab,
  initialLevel,
  readOnly = false,
}) => {
  // Active filter state
  const [activeAcademicYear, setActiveAcademicYear] = useState<string>(() =>
    AdministrationRepository.getActiveAcademicYear()
  );
  const [activeSemester, setActiveSemester] = useState<string>(() =>
    AdministrationRepository.getActiveSemester() === 'GENAP' ? 'Genap' : 'Ganjil'
  );
  const [selectedExamType, setSelectedExamType] = useState<ExamType>('ASTS');
  const [selectedLevel, setSelectedLevel] = useState<EducationLevel>(() => initialLevel || 'SMP');

  useEffect(() => {
    const syncGlobalAcademicContext = () => {
      setActiveAcademicYear(AdministrationRepository.getActiveAcademicYear());
      setActiveSemester(AdministrationRepository.getActiveSemester() === 'GENAP' ? 'Genap' : 'Ganjil');
    };
    window.addEventListener(ADMIN_YEAR_CHANGED_EVENT, syncGlobalAcademicContext);
    return () => {
      window.removeEventListener(ADMIN_YEAR_CHANGED_EVENT, syncGlobalAcademicContext);
    };
  }, []);

  // Navigation active tab
  const [activeTab, setActiveTab] = useState<'ai_prompt' | 'form' | 'subjects' | 'proctors' | 'my_schedule' | 'committee'>(
    () => initialTab || (readOnly ? 'proctors' : 'ai_prompt')
  );
  const [proctorViewMode, setProctorViewMode] = useState<ProctorViewMode>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return 'CARDS';
    }
    return 'MATRIX';
  });
  const institutionName = useSettingsStore((s) => s.settings.institution_name) || 'SMP Terpadu Al-Ittihadiyah';

  // Sync initialLevel and initialTab when modal opens
  useEffect(() => {
    if (isOpen) {
      const latestYear = AdministrationRepository.getActiveAcademicYear();
      const latestSemester = AdministrationRepository.getActiveSemester() === 'GENAP' ? 'Genap' : 'Ganjil';
      setActiveAcademicYear(latestYear);
      setActiveSemester(latestSemester);
      setFormAcademicYear(latestYear);
      if (initialLevel) {
        setSelectedLevel(initialLevel);
      }
      if (initialTab) {
        setActiveTab(initialTab);
      } else if (readOnly) {
        setActiveTab('proctors');
      }
    }
  }, [isOpen, initialLevel, initialTab, readOnly]);

  // Authorization state
  const [accessInfo, setAccessInfo] = useState<{
    canManage: boolean;
    isCommittee: boolean;
    isAdmin: boolean;
    roleLabel: string;
  }>({
    canManage: false,
    isCommittee: false,
    isAdmin: false,
    roleLabel: 'Memuat...',
  });

  // Teachers & Directory data
  const [teachers, setTeachers] = useState<UserProfile[]>([]);
  const [committeeMembers, setCommitteeMembers] = useState<ExamCommitteeMember[]>([]);
  const [allYearClasses, setAllYearClasses] = useState<string[]>(DEFAULT_CLASSES);
  const [availableClasses, setAvailableClasses] = useState<string[]>(() =>
    DEFAULT_CLASSES.filter((c) => resolveSchoolLevel(c) === 'SMP')
  );

  // Saved schedule data
  const [scheduleData, setScheduleData] = useState<ExamScheduleData | null>(null);
  const [otherScheduleData, setOtherScheduleData] = useState<ExamScheduleData | null>(null);
  const [smpScheduleData, setSmpScheduleData] = useState<ExamScheduleData | null>(null);
  const [smaScheduleData, setSmaScheduleData] = useState<ExamScheduleData | null>(null);
  const smpScheduleRef = useRef<ExamScheduleData | null>(null);
  const smaScheduleRef = useRef<ExamScheduleData | null>(null);
  const loadSeqRef = useRef<number>(0);

  const updateScheduleRefs = useCallback((smp: ExamScheduleData | null, sma: ExamScheduleData | null) => {
    smpScheduleRef.current = smp;
    smaScheduleRef.current = sma;
    setSmpScheduleData(smp);
    setSmaScheduleData(sma);
  }, []);
  const [myScheduleLevelFilter, setMyScheduleLevelFilter] = useState<'ALL' | 'SMP' | 'SMA'>('ALL');
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [toast, setToast] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [showAdministrativeDocsModal, setShowAdministrativeDocsModal] = useState<boolean>(false);
  const [adminDocInitialTab, setAdminDocInitialTab] = useState<AdminDocType>('PROCTOR_ATTENDANCE');
  const [isSwapModalOpen, setIsSwapModalOpen] = useState<boolean>(false);
  const [swapInitialSlotId, setSwapInitialSlotId] = useState<string | undefined>(undefined);
  const [isSubjectSwapModalOpen, setIsSubjectSwapModalOpen] = useState<boolean>(false);
  const [subjectSwapInitialSlot, setSubjectSwapInitialSlot] = useState<{ date: string; sessionNumber: number } | undefined>(undefined);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState<boolean>(false);
  const exportDropdownRef = useRef<HTMLDivElement>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);

  // ── EXAM PERIOD ACTIVE / AUTO-EXPIRE STATE ──
  const [periodStatus, setPeriodStatus] = useState<ExamPeriodStatus | null>(null);
  const [isPeriodModalOpen, setIsPeriodModalOpen] = useState<boolean>(false);

  useEffect(() => {
    let isMounted = true;
    const loadPeriod = async () => {
      try {
        const status = await ExamPeriodRepository.getPeriodStatus(activeAcademicYear);
        if (isMounted) setPeriodStatus(status);
      } catch (err) {
        logger.warn('ExamScheduleAndProctorModal', 'Failed to load exam period status:', err);
      }
    };

    if (isOpen) {
      loadPeriod();
    }

    const handlePeriodChanged = () => {
      loadPeriod();
    };

    window.addEventListener(EXAM_PERIOD_CHANGED_EVENT, handlePeriodChanged);
    return () => {
      isMounted = false;
      window.removeEventListener(EXAM_PERIOD_CHANGED_EVENT, handlePeriodChanged);
    };
  }, [isOpen, activeAcademicYear]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (exportDropdownRef.current && !exportDropdownRef.current.contains(e.target as Node)) {
        setIsExportMenuOpen(false);
      }
    };
    if (isExportMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isExportMenuOpen]);

  // ── FORM QUESTIONNAIRE STATE (Parameters filled by Committee) ──────────────
  const [formAcademicYear, setFormAcademicYear] = useState<string>(() => AdministrationRepository.getActiveAcademicYear());
  const [formExamType, setFormExamType] = useState<ExamType>('ASTS');

// Handle uploading and parsing JADWAL NGAWAS ASAS.xlsx
  const handleImportExcel = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data, { type: 'array' });
      const parsedSchedule = ExamScheduleRepository.parseAsasExcelWorkbook(workbook, formAcademicYear);
      const savedOk = await ExamScheduleRepository.saveSchedule(parsedSchedule, selectedLevel);
      if (!savedOk) {
        setToast({
          text: 'Gagal menyimpan jadwal hasil impor ke server. Periksa koneksi Anda lalu coba lagi.',
          type: 'error',
        });
        return;
      }
      setScheduleData(parsedSchedule);
      if (selectedLevel === 'SMA') {
        smaScheduleRef.current = parsedSchedule;
        setSmaScheduleData(parsedSchedule);
      } else {
        smpScheduleRef.current = parsedSchedule;
        setSmpScheduleData(parsedSchedule);
      }
      setSelectedExamType('ASAS');
      setFormExamType('ASAS');
      setActiveTab('proctors');
      setToast({
        text: `✨ Berhasil mengimpor ${parsedSchedule.proctorSchedules.length} slot jadwal mengawas ASAS dari "${file.name}"!`,
        type: 'success',
      });
    } catch (err: any) {
      logger.error('ExamScheduleAndProctorModal', 'Gagal memproses file Excel jadwal:', err);
      setToast({
        text: `Gagal membaca file Excel: ${err?.message || 'Format tidak valid'}`,
        type: 'error',
      });
    } finally {
      if (e.target) e.target.value = '';
    }
  }, [formAcademicYear, selectedLevel]);

  // Helper to compute smart default exam dates in WIB Asia/Jakarta (Standard 5-day school week: Senin s/d Jumat)
  const addDaysToIsoDate = (isoDate: string, deltaDays: number): string => {
    const parts = (isoDate || getTodayDateInJakarta()).split('-').map(Number);
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays, 12, 0, 0));
    return getTodayDateInJakarta(dt);
  };

  const getWeekdayUtcFromIso = (isoDate: string): number => {
    const parts = (isoDate || getTodayDateInJakarta()).split('-').map(Number);
    return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0)).getUTCDay();
  };

  const getSmartDefaultExamStartDate = (): string => {
    const todayWib = getTodayDateInJakarta();
    const day = getWeekdayUtcFromIso(todayWib); // 0 = Minggu, 1 = Senin, ..., 6 = Sabtu
    const diff = day === 1 ? 0 : (8 - day) % 7;
    return addDaysToIsoDate(todayWib, diff);
  };

  const getSmartDefaultExamEndDate = (startDateStr: string): string => {
    return addDaysToIsoDate(startDateStr, 4); // Senin + 4 hari = Jumat
  };

  const [includeSaturday, setIncludeSaturday] = useState<boolean>(false);
  const [formStartDate, setFormStartDate] = useState<string>(() => getSmartDefaultExamStartDate());
  const [formEndDate, setFormEndDate] = useState<string>(() => getSmartDefaultExamEndDate(getSmartDefaultExamStartDate()));
  const [sessionsPerDay, setSessionsPerDay] = useState<number>(3);
  const [sessionSlots, setSessionSlots] = useState<SessionTimeSlot[]>([
    { sessionNumber: 1, sessionName: 'Sesi 1 (Pagi)', startTime: '08:00', endTime: '09:30' },
    { sessionNumber: 2, sessionName: 'Sesi 2 (Menjelang Siang)', startTime: '10:00', endTime: '11:00' },
    { sessionNumber: 3, sessionName: 'Sesi 3 (Siang)', startTime: '11:00', endTime: '12:00' },
    { sessionNumber: 4, sessionName: 'Sesi 4 (Tambahan)', startTime: '13:00', endTime: '14:30' },
  ]);
  const [sessionMode, setSessionMode] = useState<'UNIFORM' | 'PER_DAY'>('PER_DAY');
  const [dayOverrides, setDayOverrides] = useState<DaySessionOverride[]>([]);
  const [subjectViewMode, setSubjectViewMode] = useState<'DAILY' | 'TABLE'>('DAILY');

  // Valid exam dates (excluding Sundays, and excluding Saturdays unless includeSaturday is true)
  const validExamDates = useMemo(
    () => ExamSchedulerService.getValidExamDates(formStartDate, formEndDate, includeSaturday),
    [formStartDate, formEndDate, includeSaturday]
  );

  // Initialize day overrides whenever validExamDates change
  useEffect(() => {
    setDayOverrides((prev) => {
      return validExamDates.map((d) => {
        const existing = prev.find((p) => p.date === d.date);
        if (existing) return existing;
        const isFriday = d.dayName.toLowerCase() === 'jumat';
        const count = isFriday ? 2 : 3;
        return {
          date: d.date,
          dayName: d.dayName,
          sessionsCount: count,
        };
      });
    });
  }, [validExamDates]);

  // Calculate total slot capacity across days
  const totalSlotsCapacity = useMemo(() => {
    if (sessionMode === 'UNIFORM') {
      return validExamDates.length * sessionsPerDay;
    }
    return dayOverrides.reduce((sum, d) => sum + (d.sessionsCount || sessionsPerDay), 0);
  }, [sessionMode, validExamDates, sessionsPerDay, dayOverrides]);

  // Cumulative slot offsets for labeling subjects (e.g. Mapel #1, #2, #3...)
  const slotOffsets = useMemo(() => {
    let cumulative = 0;
    const map = new Map<string, number>();
    validExamDates.forEach((d) => {
      map.set(d.date, cumulative);
      const override = dayOverrides.find((o) => o.date === d.date);
      const count = override?.sessionsCount ?? (d.dayName.toLowerCase() === 'jumat' ? 2 : sessionsPerDay);
      cumulative += count;
    });
    return map;
  }, [validExamDates, dayOverrides, sessionsPerDay]);

  // Group subject schedules by day and session for clear multi-subject daily display
  const dailyGroupedSchedules = useMemo(() => {
    if (!scheduleData?.subjectSchedules) return [];
    const dayMap = new Map<
      string,
      {
        date: string;
        dayName: string;
        sessions: Array<{
          sessionNumber: number;
          startTime: string;
          endTime: string;
          subject: string;
          classes: string[];
          isLabRequired?: boolean;
          scheduleItemIds: string[];
        }>;
      }
    >();

    scheduleData.subjectSchedules.forEach((item) => {
      let dayEntry = dayMap.get(item.date);
      if (!dayEntry) {
        dayEntry = { date: item.date, dayName: item.dayName, sessions: [] };
        dayMap.set(item.date, dayEntry);
      }

      let sessEntry = dayEntry.sessions.find(
        (s) => s.sessionNumber === item.sessionNumber && s.subject === item.subject
      );
      if (!sessEntry) {
        sessEntry = {
          sessionNumber: item.sessionNumber,
          startTime: item.startTime,
          endTime: item.endTime,
          subject: item.subject,
          classes: [item.className],
          isLabRequired: item.isLabRequired,
          scheduleItemIds: [item.id],
        };
        dayEntry.sessions.push(sessEntry);
      } else {
        if (!sessEntry.classes.includes(item.className)) {
          sessEntry.classes.push(item.className);
        }
        sessEntry.scheduleItemIds.push(item.id);
      }
    });

    const result = Array.from(dayMap.values());
    result.sort((a, b) => a.date.localeCompare(b.date));
    result.forEach((d) => {
      d.sessions.sort((a, b) => a.sessionNumber - b.sessionNumber);
    });
    return result;
  }, [scheduleData]);

  // Handlers for day overrides
  const handleDaySessionChange = (date: string, count: number) => {
    setDayOverrides((prev) => {
      const idx = prev.findIndex((d) => d.date === date);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], sessionsCount: count };
        return next;
      }
      const dateInfo = validExamDates.find((d) => d.date === date);
      return [
        ...prev,
        {
          date,
          dayName: dateInfo?.dayName || 'Ujian',
          sessionsCount: count,
        },
      ];
    });
  };

  const applyPresetFriday1 = () => {
    setDayOverrides(
      validExamDates.map((d) => {
        const isFriday = d.dayName.toLowerCase() === 'jumat';
        return {
          date: d.date,
          dayName: d.dayName,
          sessionsCount: isFriday ? 1 : 2,
        };
      })
    );
    setToast({ text: 'Preset diterapkan: Hari biasa 2 sesi, Jumat 1 sesi.', type: 'success' });
  };

  const applyPresetFriday2 = () => {
    setDayOverrides(
      validExamDates.map((d) => {
        const isFriday = d.dayName.toLowerCase() === 'jumat';
        return {
          date: d.date,
          dayName: d.dayName,
          sessionsCount: isFriday ? 2 : 3,
        };
      })
    );
    setToast({ text: 'Preset diterapkan: Hari biasa 3 sesi, Jumat 2 sesi.', type: 'success' });
  };

  const applyPresetAll = (count: number) => {
    setDayOverrides(
      validExamDates.map((d) => ({
        date: d.date,
        dayName: d.dayName,
        sessionsCount: count,
      }))
    );
    setSessionsPerDay(count);
    handleSessionsPerDayChange(count);
    setToast({ text: `Semua hari disetel ${count} sesi.`, type: 'success' });
  };
  const [selectedClasses, setSelectedClasses] = useState<string[]>(DEFAULT_CLASSES);
  const [totalRooms, setTotalRooms] = useState<number>(() => DEFAULT_CLASSES.length);
  const [roomFormat, setRoomFormat] = useState<'NUMERIC' | 'DOUBLE_DIGIT'>('NUMERIC');
  const [classRoomMapping, setClassRoomMapping] = useState<Record<string, string>>({});
  const [classDataSource, setClassDataSource] = useState<'LOCAL_CACHE' | 'TEACHING_SCHEDULE' | 'CLOUD' | 'FALLBACK'>('LOCAL_CACHE');
  const [classStudentCounts, setClassStudentCounts] = useState<Record<string, number>>({});
  const [totalStudentsInYear, setTotalStudentsInYear] = useState<number>(0);
  const [isSyncingClasses, setIsSyncingClasses] = useState(false);
  const [customClassInput, setCustomClassInput] = useState('');
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>(DEFAULT_SUBJECTS);
  const [availableSubjects, setAvailableSubjects] = useState<string[]>(DEFAULT_SUBJECTS);
  const [customSubjectInput, setCustomSubjectInput] = useState('');
  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false);
  const [selectedTeacherIds, setSelectedTeacherIds] = useState<string[]>([]);
  const [proctorsPerRoom, setProctorsPerRoom] = useState<1 | 2>(1);
  const [excludeOwnSubject, setExcludeOwnSubject] = useState(true);
  const [excludeCommitteeProctor, setExcludeCommitteeProctor] = useState(true);
  const [assignBackupProctor, setAssignBackupProctor] = useState(true);
  const [aiCustomPrompt, setAiCustomPrompt] = useState('');
  const [aiPromptInput, setAiPromptInput] = useState<string>(() => getExamAIPromptPresets('SMP')[0].prompt);
  const [isGeneratingAI, setIsGeneratingAI] = useState<boolean>(false);
  const [aiGenerationMessage, setAiGenerationMessage] = useState<string>('');
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(() => getExamAIPromptPresets('SMP')[0].id);
  const [isCopiedSample, setIsCopiedSample] = useState(false);

  // Committee Admin Management State
  const [committeeEditingList, setCommitteeEditingList] = useState<Array<{
    userId: string;
    fullName: string;
    npp?: string;
    role: CommitteeRole;
  }>>([]);

  // Auto-hide toast
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  // Support Escape key cleanly (dropdown first, then modal when no sub-modal is open)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isExportMenuOpen) {
        setIsExportMenuOpen(false);
        return;
      }
      if (
        !isConfirmDeleteOpen &&
        !showAdministrativeDocsModal &&
        !isSwapModalOpen &&
        !isSubjectSwapModalOpen &&
        !isPeriodModalOpen
      ) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isOpen,
    isExportMenuOpen,
    isConfirmDeleteOpen,
    showAdministrativeDocsModal,
    isSwapModalOpen,
    isSubjectSwapModalOpen,
    isPeriodModalOpen,
    onClose,
  ]);

  // Load subjects from cache & official school subjects (Zero Egress, Clean Canonical Normalization)
  const loadSubjectsForYear = useCallback((year: string) => {
    try {
      const subjectsSet = new Set<string>(CANONICAL_SCHOOL_SUBJECTS);

      if (typeof window !== 'undefined' && window.localStorage) {
        // 1. Read admin curriculum subjects (smart_absensi_subjects)
        const curriculumRaw = localStorage.getItem('smart_absensi_subjects');
        if (curriculumRaw) {
          try {
            const parsedCurriculum = JSON.parse(curriculumRaw);
            if (Array.isArray(parsedCurriculum)) {
              parsedCurriculum.forEach((sub: any) => {
                const name = (sub.name || '').trim();
                if (name && name.length > 1) {
                  subjectsSet.add(normalizeSubjectToCanonical(name));
                }
              });
            }
          } catch {}
        }

        // 2. Read teaching schedules (smart_absensi_teaching_schedules)
        const cached = localStorage.getItem('smart_absensi_teaching_schedules');
        if (cached) {
          try {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed)) {
              parsed.forEach((slot: any) => {
                if (!slot.academic_year || slot.academic_year === year) {
                  const s = (slot.subject || slot.subject_name || '').trim();
                  if (s && s.length > 1) {
                    subjectsSet.add(normalizeSubjectToCanonical(s));
                  }
                }
              });
            }
          } catch {}
        }
      }

      const combined = Array.from(subjectsSet);
      setAvailableSubjects(combined);
      setSelectedSubjects((prev) => {
        const base = prev.length > 0
          ? prev
          : (selectedLevel === 'SMA'
              ? ['PAI', 'Biologi', 'Matematika', 'Pendidikan Pancasila', 'B. Indonesia', 'Akuntansi', 'B. Arab', 'B. Inggris', 'Ekonomi', 'Informatika', 'Hadits', 'BTQ']
              : CANONICAL_SCHOOL_SUBJECTS.slice(0, 12));
        const normalized = base.map(normalizeSubjectToCanonical);
        return Array.from(new Set(normalized)).filter((s) => combined.includes(s));
      });
    } catch (err) {
      logger.warn('ExamScheduleAndProctorModal', 'Failed to extract subjects from cache:', err);
    }
  }, [selectedLevel]);

  const loadSubjectsRef = useRef(loadSubjectsForYear);
  loadSubjectsRef.current = loadSubjectsForYear;

  // Load distinct classes strictly filtered by Academic Year and Education Level (Zero Unnecessary Egress)
  const loadClassesForYear = useCallback(async (year: string, forceRefresh: boolean = false, levelToUse?: EducationLevel) => {
    if (forceRefresh) setIsSyncingClasses(true);
    try {
      const activeLevel = levelToUse || selectedLevel;
      const res = await StudentRepository.getDistinctClassesByAcademicYear(year, forceRefresh);
      setAllYearClasses(res.classes);
      setClassStudentCounts(res.classStudentCounts);
      setClassDataSource(res.source);
      setTotalStudentsInYear(res.totalStudents);

      const filtered = res.classes.filter((c) => resolveSchoolLevel(c) === activeLevel);
      const initialClasses = filtered.length > 0
        ? filtered
        : (activeLevel === 'SMA' ? ['10', '11', '12'] : ['7A', '7B', '8A', '8B', '9A', '9B']);
      setAvailableClasses(initialClasses);
      setSelectedClasses(initialClasses);
      setTotalRooms(initialClasses.length);

      if (forceRefresh) {
        setToast({
          text: `Data rombel ${activeLevel} TA ${year} berhasil disinkronkan (${initialClasses.length} rombel, ${res.totalStudents} siswa).`,
          type: 'success',
        });
      }
    } catch (err) {
      logger.error('ExamScheduleAndProctorModal', 'Failed to load distinct classes:', err);
    } finally {
      if (forceRefresh) setIsSyncingClasses(false);
    }
  }, [selectedLevel]);

  const loadClassesRef = useRef(loadClassesForYear);
  loadClassesRef.current = loadClassesForYear;

  // Handle switching education level (SMP vs SMA) without silent canonical auto-overwrite
  const handleLevelChange = useCallback(async (newLevel: EducationLevel) => {
    const targetType = formExamType || selectedExamType;
    if (newLevel === 'SMA' && targetType === 'ASAS') {
      setToast({
        text: 'Jadwal pengawas ASAS terpusat di jenjang SMP (Ruang 1 s.d. 7). Jadwal mengawas di SMA ditiadakan.',
        type: 'success',
      });
      setSelectedLevel('SMP');
      return;
    }
    setSelectedLevel(newLevel);
    const reqSeq = ++loadSeqRef.current;

    const targetYear = formAcademicYear || activeAcademicYear;
    const siblingLevel: EducationLevel = newLevel === 'SMA' ? 'SMP' : 'SMA';
    const [saved, siblingSaved] = await Promise.all([
      ExamScheduleRepository.getSchedule(targetYear, targetType, newLevel),
      targetType === 'ASAS'
        ? Promise.resolve(null)
        : ExamScheduleRepository.getSchedule(targetYear, targetType, siblingLevel),
    ]);
    if (reqSeq !== loadSeqRef.current) return;

    setScheduleData(saved);
    if (newLevel === 'SMA') {
      updateScheduleRefs(siblingSaved, saved);
      setOtherScheduleData(siblingSaved);
    } else {
      updateScheduleRefs(saved, siblingSaved);
      setOtherScheduleData(siblingSaved);
    }

    if (saved?.config?.selectedSubjects && saved.config.selectedSubjects.length > 0) {
      setSelectedSubjects(saved.config.selectedSubjects);
    }

    // Filter available classes for this level
    const levelFiltered = allYearClasses.filter((c) => resolveSchoolLevel(c) === newLevel);
    const classesToSet = levelFiltered.length > 0
      ? levelFiltered
      : (newLevel === 'SMA' ? ['10', '11', '12'] : ['7A', '7B', '8A', '8B', '9A', '9B', 'Ruang 7']);
    setAvailableClasses(classesToSet);
    setSelectedClasses(classesToSet);
    setTotalRooms(classesToSet.length);

    // Update AI presets and default input
    const presets = getExamAIPromptPresets(newLevel);
    if (presets.length > 0) {
      setSelectedPresetId(presets[0].id);
      setAiPromptInput(presets[0].prompt);
    }
  }, [formAcademicYear, activeAcademicYear, formExamType, selectedExamType, allYearClasses, updateScheduleRefs]);

  // Handle academic year change in exam questionnaire
  const handleAcademicYearChange = useCallback(async (newYear: string) => {
    setFormAcademicYear(newYear);
    const reqSeq = ++loadSeqRef.current;
    await loadClassesForYear(newYear, false, selectedLevel);
    loadSubjectsForYear(newYear);
    const siblingLevel: EducationLevel = selectedLevel === 'SMA' ? 'SMP' : 'SMA';
    const [saved, siblingSaved] = await Promise.all([
      ExamScheduleRepository.getSchedule(newYear, formExamType, selectedLevel),
      formExamType === 'ASAS'
        ? Promise.resolve(null)
        : ExamScheduleRepository.getSchedule(newYear, formExamType, siblingLevel),
    ]);
    if (reqSeq !== loadSeqRef.current) return;

    setScheduleData(saved);
    setOtherScheduleData(siblingSaved);
    if (selectedLevel === 'SMA') {
      updateScheduleRefs(siblingSaved, saved);
    } else {
      updateScheduleRefs(saved, siblingSaved);
    }
  }, [loadClassesForYear, loadSubjectsForYear, formExamType, selectedLevel, updateScheduleRefs]);

  // Handle exam type change without silently overwriting deleted canonical schedules
  const handleExamTypeChange = useCallback(async (newType: ExamType) => {
    setFormExamType(newType);
    setSelectedExamType(newType);
    const effectiveLevel: EducationLevel = newType === 'ASAS' ? 'SMP' : selectedLevel;
    if (newType === 'ASAS' && selectedLevel === 'SMA') {
      setSelectedLevel('SMP');
    }

    const reqSeq = ++loadSeqRef.current;
    const siblingLevel: EducationLevel = effectiveLevel === 'SMA' ? 'SMP' : 'SMA';
    const [saved, siblingSaved] = await Promise.all([
      ExamScheduleRepository.getSchedule(formAcademicYear, newType, effectiveLevel),
      newType === 'ASAS'
        ? Promise.resolve(null)
        : ExamScheduleRepository.getSchedule(formAcademicYear, newType, siblingLevel),
    ]);
    if (reqSeq !== loadSeqRef.current) return;

    setScheduleData(saved);
    setOtherScheduleData(siblingSaved);
    if (effectiveLevel === 'SMA') {
      updateScheduleRefs(siblingSaved, saved);
    } else {
      updateScheduleRefs(saved, siblingSaved);
    }
  }, [formAcademicYear, selectedLevel, updateScheduleRefs]);

  // Explicit admin action to load official canonical schedule template into storage
  const handleLoadCanonicalTemplate = useCallback(async () => {
    if (!accessInfo.canManage) return;
    if (selectedExamType === 'ASAS' && selectedLevel === 'SMA') {
      setToast({
        text: 'Template ASAS hanya tersedia untuk jenjang SMP (Ruang 1 s.d. 7).',
        type: 'error',
      });
      return;
    }

    const targetYear = formAcademicYear || activeAcademicYear;
    const canonical =
      selectedExamType === 'ASAS'
        ? ExamScheduleRepository.createCanonicalAsasSchedule(targetYear)
        : selectedLevel === 'SMA'
        ? ExamScheduleRepository.createCanonicalSmaSchedule(targetYear, selectedExamType)
        : ExamScheduleRepository.createCanonicalSmpSchedule(targetYear, selectedExamType);

    try {
      const savedOk = await ExamScheduleRepository.saveSchedule(canonical, selectedLevel);
      if (!savedOk) {
        setToast({
          text: 'Gagal menyimpan template jadwal resmi ke server. Silakan coba lagi.',
          type: 'error',
        });
        return;
      }

      setScheduleData(canonical);
      if (selectedLevel === 'SMA') {
        smaScheduleRef.current = canonical;
        setSmaScheduleData(canonical);
        setOtherScheduleData(smpScheduleRef.current);
      } else {
        smpScheduleRef.current = canonical;
        setSmpScheduleData(canonical);
        setOtherScheduleData(smaScheduleRef.current);
      }
      setToast({
        text: `Template resmi ${selectedExamType} (${selectedLevel}) berhasil dimuat dan disimpan!`,
        type: 'success',
      });
    } catch (err) {
      logger.error('ExamScheduleAndProctorModal', 'Failed to load canonical template:', err);
      setToast({
        text: 'Terjadi kesalahan saat memuat template resmi.',
        type: 'error',
      });
    }
  }, [accessInfo.canManage, selectedExamType, selectedLevel, formAcademicYear, activeAcademicYear]);

  // Handle adding custom subject to exam
  const handleAddCustomSubject = useCallback(() => {
    const clean = customSubjectInput.trim();
    if (!clean) return;
    if (!availableSubjects.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setAvailableSubjects((prev) => [...prev, clean]);
    }
    if (!selectedSubjects.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setSelectedSubjects((prev) => [...prev, clean]);
    }
    setCustomSubjectInput('');
    setToast({ text: `Mata pelajaran "${clean}" berhasil ditambahkan ke daftar ujian!`, type: 'success' });
  }, [customSubjectInput, availableSubjects, selectedSubjects]);

  // Handle removing custom subject from list
  const handleRemoveCustomSubject = useCallback((subjToRemove: string) => {
    setAvailableSubjects((prev) => prev.filter((s) => s !== subjToRemove));
    setSelectedSubjects((prev) => prev.filter((s) => s !== subjToRemove));
    setToast({ text: `Mata pelajaran "${subjToRemove}" dihapus dari daftar pilihan.`, type: 'success' });
  }, []);

  // Handle adding custom class / room
  const handleAddCustomClass = useCallback(() => {
    const clean = customClassInput.trim().toUpperCase();
    if (!clean) return;
    const norm = normalizeClassCode(clean) || clean;
    if (!availableClasses.includes(norm)) {
      setAvailableClasses((prev) => [...prev, norm]);
    }
    if (!selectedClasses.includes(norm)) {
      setSelectedClasses((prev) => [...prev, norm]);
    }
    setCustomClassInput('');
    setToast({ text: `Rombel ${norm} berhasil ditambahkan ke daftar!`, type: 'success' });
  }, [customClassInput, availableClasses, selectedClasses]);

  // ── QUICK PRESETS & SMART SUGGESTIONS (SARAN SATSET) ───────────────────────
  // 1. Standar Sekolah 5 Hari (ASTS / ASAS: 11 Mapel, 3 Sesi biasa, 2 Sesi Jumat)
  const applySatsetStandardSchool = useCallback(() => {
    const monday = getSmartDefaultExamStartDate();
    const friday = getSmartDefaultExamEndDate(monday);
    setFormStartDate(monday);
    setFormEndDate(friday);
    setIncludeSaturday(false);
    setSessionMode('PER_DAY');

    setSessionSlots([
      { sessionNumber: 1, sessionName: 'Sesi 1 (Pagi)', startTime: '08:00', endTime: '09:30' },
      { sessionNumber: 2, sessionName: 'Sesi 2 (Menjelang Siang)', startTime: '10:00', endTime: '11:00' },
      { sessionNumber: 3, sessionName: 'Sesi 3 (Siang)', startTime: '11:00', endTime: '12:00' },
      { sessionNumber: 4, sessionName: 'Sesi 4 (Tambahan)', startTime: '13:00', endTime: '14:30' },
    ]);

    const examDays = ExamSchedulerService.getValidExamDates(monday, friday, false);
    setDayOverrides(
      examDays.map((d) => ({
        date: d.date,
        dayName: d.dayName,
        sessionsCount: d.dayName.toLowerCase() === 'jumat' ? 2 : 3,
      }))
    );

    const targetClasses = availableClasses.length > 0
      ? availableClasses
      : (selectedLevel === 'SMA' ? ['10', '11', '12'] : DEFAULT_CLASSES);
    setSelectedClasses(targetClasses);
    setTotalRooms(targetClasses.length);
    const newMapping: Record<string, string> = {};
    targetClasses.forEach((cls, idx) => {
      newMapping[cls] = roomFormat === 'DOUBLE_DIGIT'
        ? `Ruang ${String(idx + 1).padStart(2, '0')}`
        : `Ruang ${idx + 1}`;
    });
    setClassRoomMapping(newMapping);

    const standardSubs = selectedLevel === 'SMA'
      ? ['PAI', 'Biologi', 'Matematika', 'Pendidikan Pancasila', 'B. Indonesia', 'Akuntansi', 'B. Arab', 'B. Inggris', 'Ekonomi', 'Informatika', 'Hadits', 'BTQ']
      : CANONICAL_SCHOOL_SUBJECTS.slice(0, 11);
    const validSubs = standardSubs.filter((s) => availableSubjects.includes(s));
    setSelectedSubjects(validSubs.length > 0 ? validSubs : availableSubjects.slice(0, 11));

    setExcludeOwnSubject(true);
    setExcludeCommitteeProctor(true);
    setAssignBackupProctor(true);
    setProctorsPerRoom(1);

    setToast({
      text: '✨ Template Standar Sekolah (5 Hari, 11 Mapel, 1 Kelas = 1 Ruangan) berhasil diterapkan!',
      type: 'success',
    });
  }, [availableClasses, availableSubjects, roomFormat, selectedLevel]);

  // 2. Ujian Ringkas (2 Sesi per Hari, Jumat 1 Sesi)
  const applySatsetCompactExam = useCallback(() => {
    const monday = getSmartDefaultExamStartDate();
    const friday = getSmartDefaultExamEndDate(monday);
    setFormStartDate(monday);
    setFormEndDate(friday);
    setIncludeSaturday(false);
    setSessionMode('PER_DAY');

    const examDays = ExamSchedulerService.getValidExamDates(monday, friday, false);
    setDayOverrides(
      examDays.map((d) => ({
        date: d.date,
        dayName: d.dayName,
        sessionsCount: d.dayName.toLowerCase() === 'jumat' ? 1 : 2,
      }))
    );

    const targetClasses = availableClasses.length > 0 ? availableClasses : DEFAULT_CLASSES;
    setSelectedClasses(targetClasses);
    setTotalRooms(targetClasses.length);
    setSelectedSubjects(availableSubjects.slice(0, 9));

    setExcludeOwnSubject(true);
    setExcludeCommitteeProctor(true);
    setAssignBackupProctor(true);
    setProctorsPerRoom(1);

    setToast({
      text: '⚡ Template Ujian Ringkas (2 Sesi/Hari, 9 Mapel) berhasil diterapkan!',
      type: 'success',
    });
  }, [availableClasses, availableSubjects]);

  // 3. Asesmen Akhir Jenjang (ASAJ / Khusus Kelas Akhir)
  const applySatsetFinalGradeExam = useCallback(() => {
    setFormExamType('ASAJ');
    const monday = getSmartDefaultExamStartDate();
    const friday = getSmartDefaultExamEndDate(monday);
    setFormStartDate(monday);
    setFormEndDate(friday);
    setIncludeSaturday(false);
    setSessionMode('PER_DAY');

    const examDays = ExamSchedulerService.getValidExamDates(monday, friday, false);
    setDayOverrides(
      examDays.map((d) => ({
        date: d.date,
        dayName: d.dayName,
        sessionsCount: 2,
      }))
    );

    const finalGradeFilter = selectedLevel === 'SMP' ? '9' : '12';
    const finalClasses = availableClasses.filter((c) => c.includes(finalGradeFilter));
    const targetClasses = finalClasses.length > 0 ? finalClasses : availableClasses;
    setSelectedClasses(targetClasses);
    setTotalRooms(targetClasses.length);
    setSelectedSubjects(availableSubjects.slice(0, 10));

    setExcludeOwnSubject(true);
    setExcludeCommitteeProctor(true);
    setAssignBackupProctor(true);
    setProctorsPerRoom(1);

    setToast({
      text: `Template ASAJ Tingkat Akhir (Kelas ${finalGradeFilter}) berhasil diterapkan.`,
      type: 'success',
    });
  }, [availableClasses, availableSubjects, selectedLevel]);

  // 4. Pulihkan dari Jadwal Terakhir (jika scheduleData ada)
  const applyRestoreFromCurrentSchedule = useCallback(() => {
    if (!scheduleData) {
      setToast({ text: 'Tidak ada data jadwal tersimpan untuk dipulihkan.', type: 'error' });
      return;
    }
    const cfg = scheduleData.config;
    setFormExamType(cfg.examType);
    setFormStartDate(cfg.startDate);
    setFormEndDate(cfg.endDate);
    setIncludeSaturday(cfg.includeSaturday || false);
    if (cfg.sessionsPerDay) setSessionsPerDay(cfg.sessionsPerDay);
    if (cfg.sessionSlots) setSessionSlots(cfg.sessionSlots);
    if (cfg.dayOverrides && cfg.dayOverrides.length > 0) {
      setSessionMode('PER_DAY');
      setDayOverrides(cfg.dayOverrides);
    }
    if (cfg.selectedClasses) setSelectedClasses(cfg.selectedClasses);
    if (cfg.totalRooms) setTotalRooms(cfg.totalRooms);
    if (cfg.roomFormat) setRoomFormat(cfg.roomFormat);
    if (cfg.classRoomMapping) setClassRoomMapping(cfg.classRoomMapping);
    if (cfg.selectedSubjects) setSelectedSubjects(cfg.selectedSubjects);
    if (cfg.proctorsPerRoom) setProctorsPerRoom(cfg.proctorsPerRoom);
    if (cfg.excludeOwnSubject !== undefined) setExcludeOwnSubject(cfg.excludeOwnSubject);
    if (cfg.excludeCommitteeProctor !== undefined) setExcludeCommitteeProctor(cfg.excludeCommitteeProctor);
    if (cfg.assignBackupProctor !== undefined) setAssignBackupProctor(cfg.assignBackupProctor);
    if (cfg.aiCustomPrompt) setAiCustomPrompt(cfg.aiCustomPrompt);

    setToast({
      text: 'Parameter berhasil disinkronkan dengan jadwal tersimpan saat ini.',
      type: 'success',
    });
  }, [scheduleData]);

  // Helper 1-Klik: 1 Kelas = 1 Ruang
  const handleAutoAssignOneClassOneRoom = useCallback(() => {
    const targetClasses = selectedClasses.length > 0 ? selectedClasses : availableClasses;
    if (targetClasses.length === 0) {
      setToast({ text: 'Pilih rombel terlebih dahulu.', type: 'error' });
      return;
    }
    setTotalRooms(targetClasses.length);
    const newMapping: Record<string, string> = {};
    targetClasses.forEach((cls, idx) => {
      newMapping[cls] = roomFormat === 'DOUBLE_DIGIT'
        ? `Ruang ${String(idx + 1).padStart(2, '0')}`
        : `Ruang ${idx + 1}`;
    });
    setClassRoomMapping(newMapping);
    setToast({ text: `${targetClasses.length} kelas dialokasikan masing-masing 1 ruangan.`, type: 'success' });
  }, [selectedClasses, availableClasses, roomFormat]);

  // Helper 1-Klik: Pilih Mapel Sesuai Kapasitas Slot
  const handleAutoSelectSubjectsByCapacity = useCallback(() => {
    if (totalSlotsCapacity <= 0) return;
    const targetCount = Math.min(totalSlotsCapacity, availableSubjects.length);
    setSelectedSubjects(availableSubjects.slice(0, targetCount));
    setToast({ text: `${targetCount} mapel terpilih sesuai kapasitas (${totalSlotsCapacity} sesi).`, type: 'success' });
  }, [totalSlotsCapacity, availableSubjects]);

  // Helper 1-Klik: Terapkan Aturan Standar Anti-Bentrok
  const handleApplyDefaultProctorRules = useCallback(() => {
    setExcludeOwnSubject(true);
    setExcludeCommitteeProctor(true);
    setAssignBackupProctor(true);
    setProctorsPerRoom(1);
    setToast({ text: 'Aturan standar anti-bentrok berhasil diterapkan.', type: 'success' });
  }, []);

  // Load initial data
  const loadInitialData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      // 1. Check committee access
      const access = await ExamCommitteeRepository.checkCommitteeAccess(currentUser, activeAcademicYear);
      const effectiveAccess = readOnly
        ? {
            ...access,
            canManage: false,
            isAdmin: false,
            isCommittee: false,
            roleLabel: 'Pendidik / Pengawas (Mode Pratinjau)',
          }
        : access;
      setAccessInfo(effectiveAccess);

      // 2. Load teachers
      const provider = ProviderFactory.getProvider();
      const token = useAuthStore.getState().token || '';
      const allUsers = await provider.getAllUsers(token).catch(() => []);
      const activeTeachers = allUsers.filter((u) => {
        const r = (u.role || 'GURU').toUpperCase();
        return ['GURU', 'ADMIN', 'OPERATOR', 'WALIKELAS', 'KEPSEK'].includes(r);
      });
      setTeachers(activeTeachers);

      // Default all active teachers selected for proctor pool
      setSelectedTeacherIds(activeTeachers.map((t) => t.id));

      // 3. Load committee members
      const committee = await ExamCommitteeRepository.getCommitteeMembers(activeAcademicYear);
      setCommitteeMembers(committee);

      // Pre-fill committee editing list
      setCommitteeEditingList(
        committee.map((m) => ({
          userId: m.userId,
          fullName: m.fullName,
          npp: m.npp,
          role: m.role,
        }))
      );

      // 4. Load dynamic classes strictly filtered by active academic year & level (Zero Egress Priority)
      const seq = ++loadSeqRef.current;
      const targetYear = AdministrationRepository.getActiveAcademicYear();
      const initLevel: EducationLevel = initialLevel || 'SMP';
      const initType: ExamType = 'ASTS';
      setSelectedExamType(initType);
      setFormExamType(initType);
      setSelectedLevel(initLevel);

      await loadClassesRef.current(targetYear, false, initLevel);
      if (seq !== loadSeqRef.current) return;

      // 5. Load subjects for academic year (Zero Egress Priority)
      loadSubjectsRef.current(targetYear);

      // 6. Load existing schedule for BOTH SMP and SMA (without overwriting deleted/empty schedules)
      const [smpSaved, smaSaved] = await Promise.all([
        ExamScheduleRepository.getSchedule(targetYear, initType, 'SMP'),
        ExamScheduleRepository.getSchedule(targetYear, initType, 'SMA'),
      ]);
      if (seq !== loadSeqRef.current) return;

      updateScheduleRefs(smpSaved, smaSaved);

      const activeSaved = initLevel === 'SMA' ? smaSaved : smpSaved;
      const otherSaved = initLevel === 'SMA' ? smpSaved : smaSaved;
      setScheduleData(activeSaved);
      setOtherScheduleData(otherSaved);
      const saved = activeSaved;
      if (saved?.config) {
        if (saved.config.totalRooms) setTotalRooms(saved.config.totalRooms);
        if (saved.config.roomFormat) setRoomFormat(saved.config.roomFormat);
        if (saved.config.classRoomMapping) setClassRoomMapping(saved.config.classRoomMapping);
        if (saved.config.selectedSubjects && saved.config.selectedSubjects.length > 0) {
          setSelectedSubjects(saved.config.selectedSubjects);
        }
      }

      // If user is in readOnly mode or regular teacher, default tab to "proctors" or "subjects"
      if (readOnly || !effectiveAccess.canManage) {
        setActiveTab(initialTab || (saved ? 'proctors' : 'subjects'));
      } else {
        setActiveTab(initialTab || (saved ? 'subjects' : 'form'));
      }
    } catch (err) {
      logger.error('ExamScheduleAndProctorModal', 'Error loading initial data:', err);
      setLoadError('Gagal memuat data jadwal ujian dan pengawas. Periksa koneksi lalu coba lagi.');
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, activeAcademicYear, readOnly, initialLevel, initialTab, updateScheduleRefs]);

  useEffect(() => {
    if (isOpen) {
      loadInitialData();
    } else {
      loadSeqRef.current += 1;
    }
  }, [isOpen, loadInitialData]);

  // Adjust session slots when sessionsPerDay changes
  const handleSessionsPerDayChange = (num: number) => {
    setSessionsPerDay(num);
    const slots: SessionTimeSlot[] = [];
    for (let i = 1; i <= num; i++) {
      if (i === 1) {
        slots.push({ sessionNumber: 1, sessionName: 'Sesi 1 (Pagi)', startTime: '08:00', endTime: '09:30' });
      } else if (i === 2) {
        slots.push({ sessionNumber: 2, sessionName: 'Sesi 2 (Menjelang Siang)', startTime: '10:00', endTime: '11:00' });
      } else if (i === 3) {
        slots.push({ sessionNumber: 3, sessionName: 'Sesi 3 (Siang)', startTime: '11:00', endTime: '12:00' });
      } else {
        slots.push({ sessionNumber: i, sessionName: `Sesi ${i}`, startTime: '13:00', endTime: '14:30' });
      }
    }
    setSessionSlots(slots);
  };

  // Trigger AI Generator
  const handleGenerateSchedule = async () => {
    if (selectedClasses.length === 0) {
      setToast({ text: 'Pilih minimal satu kelas / rombel peserta ujian!', type: 'error' });
      return;
    }
    if (selectedSubjects.length === 0) {
      setToast({ text: 'Pilih minimal satu mata pelajaran ujian!', type: 'error' });
      return;
    }
    if (selectedTeacherIds.length === 0) {
      setToast({ text: 'Pilih minimal satu guru pengawas!', type: 'error' });
      return;
    }

    setIsGenerating(true);
    try {
      const config: ExamScheduleFormConfig = {
        examType: formExamType,
        examTitle: `${formExamType === 'ASTS' ? 'Asesmen Sumatif Tengah Semester (ASTS)' : formExamType === 'ASAS' ? 'Asesmen Sumatif Akhir Semester (ASAS)' : `Ujian ${formExamType}`} ${selectedLevel}`,
        educationLevel: selectedLevel,
        academicYear: formAcademicYear,
        semester: activeSemester,
        startDate: formStartDate,
        endDate: formEndDate,
        includeSaturday,
        sessionsPerDay,
        sessionSlots,
        dayOverrides: sessionMode === 'PER_DAY' ? dayOverrides : undefined,
        selectedClasses,
        totalRooms,
        roomFormat,
        classRoomMapping: Object.keys(classRoomMapping).length > 0 ? classRoomMapping : undefined,
        selectedSubjects,
        selectedTeacherIds,
        proctorsPerRoom,
        excludeOwnSubject,
        excludeCommitteeProctor,
        assignBackupProctor,
        aiCustomPrompt: aiCustomPrompt.trim() || undefined,
      };

      // Pre-load complementary level proctors to guarantee zero clash between SMP and SMA
      const complementaryLevel = selectedLevel === 'SMP' ? 'SMA' : 'SMP';
      try {
        const otherSched = await ExamScheduleRepository.getSchedule(formAcademicYear, formExamType, complementaryLevel);
        if (otherSched && otherSched.proctorSchedules?.length > 0) {
          config.existingCrossLevelProctors = otherSched.proctorSchedules;
        }
      } catch {}

      // Generate via ExamSchedulerService
      const generated = ExamSchedulerService.generateSchedule(config, teachers, committeeMembers);

      // Save to repository with level
      const savedOk = await ExamScheduleRepository.saveSchedule(generated, selectedLevel);
      if (!savedOk) {
        setToast({ text: 'Gagal menyimpan jadwal ke server. Periksa koneksi Anda lalu coba lagi.', type: 'error' });
        return;
      }
      setScheduleData(generated);
      if (selectedLevel === 'SMA') {
        smaScheduleRef.current = generated;
        setSmaScheduleData(generated);
      } else {
        smpScheduleRef.current = generated;
        setSmpScheduleData(generated);
      }
      setSelectedExamType(formExamType);
      setActiveTab('subjects');
      setToast({ text: `Jadwal Ujian & Pengawas ${selectedLevel} berhasil disusun.`, type: 'success' });
    } catch (err: any) {
      logger.error('ExamScheduleAndProctorModal', 'Failed to generate schedule:', err);
      setToast({ text: `Gagal menyusun jadwal: ${err?.message || 'Periksa kendala input'}`, type: 'error' });
    } finally {
      setIsGenerating(false);
    }
  };

  // Trigger AI Prompt Generator (Fast 1-Click NLP Mode)
  const handleGenerateWithAIPrompt = async (promptToUse?: string) => {
    const prompt = (promptToUse || aiPromptInput).trim();
    if (!prompt) {
      setToast({ text: 'Mohon masukkan instruksi jadwal ujian terlebih dahulu.', type: 'error' });
      return;
    }

    setIsGeneratingAI(true);
    setAiGenerationMessage(`AI sedang menyusun jadwal ujian ${selectedLevel}...`);

    try {
      const result = await ExamScheduleAIGeneratorService.generateFromPrompt({
        prompt,
        academicYear: formAcademicYear || activeAcademicYear,
        semester: activeSemester,
        educationLevel: selectedLevel,
        teachers,
        committeeMembers,
        availableClasses,
        availableSubjects,
      });

      setScheduleData(result.schedule);
      if (selectedLevel === 'SMA') {
        smaScheduleRef.current = result.schedule;
        setSmaScheduleData(result.schedule);
      } else {
        smpScheduleRef.current = result.schedule;
        setSmpScheduleData(result.schedule);
      }
      setSelectedExamType(result.config.examType);
      setFormExamType(result.config.examType);
      setFormStartDate(result.config.startDate);
      setFormEndDate(result.config.endDate);
      setSessionsPerDay(result.config.sessionsPerDay);
      if (result.config.dayOverrides) {
        setDayOverrides(result.config.dayOverrides);
      }
      setSelectedClasses(result.config.selectedClasses);
      setSelectedSubjects(result.config.selectedSubjects);
      if (result.config.selectedTeacherIds) {
        setSelectedTeacherIds(result.config.selectedTeacherIds);
      }
      if (result.config.totalRooms) {
        setTotalRooms(result.config.totalRooms);
      }

      const toastMessage = result.schedule.summary.totalProctorsAssigned === 0
        ? `Jadwal ${result.config.examType} (${selectedLevel}) berhasil disusun tanpa roster pengawas.`
        : `Jadwal ${result.config.examType} (${selectedLevel}) berhasil disusun (${result.schedule.summary.totalDays} hari, ${result.schedule.summary.totalClasses} rombel).`;

      setToast({
        text: toastMessage,
        type: 'success',
      });
      setActiveTab('subjects');
    } catch (err: any) {
      logger.error('ExamScheduleAndProctorModal', 'AI generation failed:', err);
      setToast({ text: `Gagal menyusun jadwal: ${err?.message || 'Kendala parsing prompt'}`, type: 'error' });
    } finally {
      setIsGeneratingAI(false);
      setAiGenerationMessage('');
    }
  };

  // Get canonical 100% verified sample prompt for current education level
  const getSamplePromptText = useCallback((): string => {
    if (selectedLevel === 'SMA') {
      return `Tolong buatkan jadwal pengawasan ujian ASTS SMA Terpadu As Salaam tanggal 28 September sampai 2 Oktober 2026 untuk kelas 10, 11, 12 (Ruang 06 / R 06).

Waktu sesi:
- Senin s.d. Kamis:
  • Sesi 1: 07.30 - 09.00
  • Sesi 2: 09.30 - 11.00
  • Sesi 3: 11.15 - 12.45
- Khusus Jum'at:
  • Sesi 1: 07.15 - 08.45
  • Sesi 2: 09.00 - 10.30

Pembagian sesi per hari:
- Senin, 28 September 2026: 2 sesi (1. PAI, 2. Biologi)
- Selasa, 29 September 2026: 2 sesi (1. Matematika, 2. Pendidikan Pancasila)
- Rabu, 30 September 2026: 3 sesi (1. B. Indonesia, 2. Akuntansi, 3. B. Arab)
- Kamis, 1 Oktober 2026: 3 sesi (1. B. Inggris, 2. Ekonomi, 3. Informatika)
- Jum'at, 2 Oktober 2026: 2 sesi (1. Hadits, 2. BTQ)

Alokasi guru pengawas per mata pelajaran P6 (Ruang 06):
PAI: P6 = Nurul Farhiya, S.Pd., G.r (Kode 04)
Biologi: P6 = Qodiatul Asrof Ramadhoni, S.E., G.r (Kode 05)
Matematika: P6 = Qodiatul Asrof Ramadhoni, S.E., G.r (Kode 05)
Pendidikan Pancasila: P6 = Dafa Maulana, S.Pd (Kode 01)
B. Indonesia: P6 = Qodiatul Asrof Ramadhoni, S.E., G.r (Kode 05)
Akuntansi: P6 = Mawar Andinia, S.Pd., G.r (Kode 02)
B. Arab: P6 = Ridho Maulana Al Farizi (Kode 06)
B. Inggris: P6 = Ridho Maulana Al Farizi (Kode 06)
Ekonomi: P6 = Muhammad Iqbal Gustiawan, S.Pd., G.r (Kode 03)
Informatika: P6 = Nurul Farhiya, S.Pd., G.r (Kode 04)
Hadits: P6 = Muhammad Iqbal Gustiawan, S.Pd., G.r (Kode 03)
BTQ: P6 = Ridho Maulana Al Farizi (Kode 06)

Mohon terapkan penugasan pengawas di atas secara tepat tanpa mengubah urutan guru pengawas untuk masing-masing mata pelajaran.`;
    }

    return `Buatkan jadwal pengawasan ujian ASTS SMP Terpadu Al-Ittihadiyah tanggal 28 September sampai 2 Oktober 2026 untuk kelas 7A, 7B, 8A, 8B, 9A, 9B (Ruang 1 sampai Ruang 5).

Waktu sesi:
- Sesi 1: 08.00 - 09.30
- Sesi 2: 10.00 - 11.00
- Sesi 3: 11.00 - 12.00

Pembagian sesi per hari:
- Senin, 28 September 2026: 2 sesi (1. PAI, 2. IPA)
- Selasa, 29 September 2026: 2 sesi (1. MTK, 2. PP)
- Rabu, 30 September 2026: 3 sesi (1. B. Indonesia, 2. IPS, 3. B. Arab)
- Kamis, 1 Oktober 2026: 3 sesi (1. B. Inggris, 2. SBPK, 3. Informatika)
- Jum'at, 2 Oktober 2026: 2 sesi (1. Hadits, 2. BTQ)

Alokasi pengawas per mapel (P1 s/d P5 untuk Ruang 1 s/d Ruang 5):
PAI: P1 = Dafa Maulana, S.Pd, P2 = Qodiatul Asrof Ramadhoni, S.E., G.r, P3 = Widianingsih, S.I., G.r, P4 = Adi Prasetyo, S.Pd., G.r, P5 = M. Iqbal Gustiawan, S.Pd., G.r.
IPA: P1 = Widianingsih, S.I., G.r, P2 = Nurul Farhiya, S.Pd., G.r, P3 = Ridho Maulana Al Farizi, P4 = Qodiatul Asrof Ramadhoni, S.E., G.r, P5 = Adi Prasetyo, S.Pd., G.r.
MTK: P1 = Nurul Farhiya, S.Pd., G.r, P2 = Fitri Ani Rahayu, S.Mat, P3 = M. Iqbal Gustiawan, S.Pd., G.r, P4 = Mira Nurdianti, S.Pd, P5 = Adi Prasetyo, S.Pd., G.r.
PP: P1 = Widianingsih, S.I., G.r, P2 = Ridho Maulana Al Farizi, P3 = Septi Nur Aeni, S.E, P4 = Fitri Ani Rahayu, S.Mat, P5 = Nurul Farhiya, S.Pd., G.r.
B. Indonesia: P1 = M. Iqbal Gustiawan, S.Pd., G.r., P2 = Dafa Maulana, S.Pd, P3 = Fitri Ani Rahayu, S.Mat, P4 = Mawar Andinia, S.Pd., G.r, P5 = Adi Prasetyo, S.Pd., G.r.
IPS: P1 = Ridho Maulana Al Farizi, P2 = Septi Nur Aeni, S.E, P3 = Widianingsih, S.I., G.r, P4 = Adi Prasetyo, S.Pd., G.r, P5 = Fitri Ani Rahayu, S.Mat.
B. Arab: P1 = Qodiatul Asrof Ramadhoni, S.E., G.r, P2 = Widianingsih, S.I., G.r, P3 = Septi Nur Aeni, S.E, P4 = M. Iqbal Gustiawan, S.Pd., G.r., P5 = Adi Prasetyo, S.Pd., G.r.
B. Inggris: P1 = Nurul Farhiya, S.Pd., G.r, P2 = Widianingsih, S.I., G.r, P3 = Fitri Ani Rahayu, S.Mat, P4 = Mira Nurdianti, S.Pd, P5 = Adi Prasetyo, S.Pd., G.r.
SBPK: P1 = Fitri Ani Rahayu, S.Mat, P2 = Mawar Andinia, S.Pd., G.r, P3 = Qodiatul Asrof Ramadhoni, S.E., G.r, P4 = Adi Prasetyo, S.Pd., G.r, P5 = Widianingsih, S.I., G.r.
Informatika: P1 = Qodiatul Asrof Ramadhoni, S.E., G.r, P2 = Septi Nur Aeni, S.E, P3 = Dafa Maulana, S.Pd, P4 = Fitri Ani Rahayu, S.Mat, P5 = M. Iqbal Gustiawan, S.Pd., G.r.
Hadits: P1 = Widianingsih, S.I., G.r, P2 = Mawar Andinia, S.Pd., G.r, P3 = Ridho Maulana Al Farizi, P4 = Nurul Farhiya, S.Pd., G.r, P5 = Mira Nurdianti, S.Pd.
BTQ: P1 = Nurul Farhiya, S.Pd., G.r, P2 = Mira Nurdianti, S.Pd, P3 = Qodiatul Asrof Ramadhoni, S.E., G.r, P4 = Fitri Ani Rahayu, S.Mat, P5 = Mawar Andinia, S.Pd., G.r.

Mohon pertahankan nama lengkap beserta gelar, urutan P1 sampai P5, dan alokasi pengawas setiap mata pelajaran persis seperti data di atas.`;
  }, [selectedLevel]);

  const handleCopySamplePrompt = async () => {
    const sample = getSamplePromptText();
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(sample);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = sample;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setIsCopiedSample(true);
      setTimeout(() => setIsCopiedSample(false), 2500);
      setToast({
        text: `Contoh prompt ${selectedLevel} berhasil disalin ke clipboard.`,
        type: 'success',
      });
    } catch {
      setToast({ text: 'Gagal menyalin contoh prompt ke clipboard.', type: 'error' });
    }
  };

  const handleApplySamplePrompt = () => {
    const sample = getSamplePromptText();
    setAiPromptInput(sample);
    setSelectedPresetId(null);
    setToast({
      text: `Contoh prompt ${selectedLevel} berhasil diterapkan ke kolom input.`,
      type: 'success',
    });
  };

  // Save Committee Members (Admin Only)
  const handleSaveCommittee = async () => {
    if (!accessInfo.isAdmin) {
      setToast({ text: 'Hanya Admin/Operator yang dapat mengubah susunan panitia!', type: 'error' });
      return;
    }

    try {
      const newMembers: ExamCommitteeMember[] = committeeEditingList.map((item, idx) => ({
        id: `comm_${item.userId}_${Date.now()}_${idx}`,
        userId: item.userId,
        fullName: item.fullName,
        npp: item.npp,
        role: item.role,
        academicYear: activeAcademicYear,
        isActive: true,
        createdAt: new Date().toISOString(),
      }));

      await ExamCommitteeRepository.saveCommitteeMembers(newMembers, activeAcademicYear);
      setCommitteeMembers(newMembers);

      // Refresh current user access
      const access = await ExamCommitteeRepository.checkCommitteeAccess(currentUser, activeAcademicYear);
      setAccessInfo(access);

      setToast({ text: 'Susunan Panitia Ujian berhasil disimpan!', type: 'success' });
    } catch {
      setToast({ text: 'Gagal menyimpan data panitia ujian.', type: 'error' });
    }
  };

  // Delete Schedule (Full)
  const handleDeleteSchedule = async () => {
    const targetYear = scheduleData?.config.academicYear || formAcademicYear || activeAcademicYear;
    const targetType = scheduleData?.config.examType || formExamType || selectedExamType;
    const targetLevel = scheduleData?.config.educationLevel || scheduleData?.educationLevel || selectedLevel;
    try {
      const deletedOk = await ExamScheduleRepository.deleteSchedule(targetYear, targetType, targetLevel);
      if (!deletedOk) {
        setToast({ text: 'Gagal menghapus jadwal ujian di server. Silakan coba lagi.', type: 'error' });
        return;
      }
      setScheduleData(null);
      if (targetLevel === 'SMA') {
        smaScheduleRef.current = null;
        setSmaScheduleData(null);
      } else {
        smpScheduleRef.current = null;
        setSmpScheduleData(null);
      }
      setIsConfirmDeleteOpen(false);
      setActiveTab('form');
      setToast({
        text: `Jadwal ujian ${targetType} (${targetLevel} - TA ${targetYear}) berhasil dihapus.`,
        type: 'success',
      });
    } catch (err) {
      logger.error('ExamScheduleAndProctorModal', 'Failed to delete schedule:', err);
      setToast({ text: 'Gagal menghapus jadwal ujian.', type: 'error' });
    }
  };

  // Delete Single Subject Slot from active schedule
  const handleDeleteSingleSubject = async (scheduleItemId: string, subjectName: string, className: string) => {
    if (!scheduleData) return;
    const confirmed = window.confirm(`Hapus jadwal ujian ${subjectName} untuk kelas ${className}?`);
    if (!confirmed) return;

    try {
      const updatedSubjectSchedules = scheduleData.subjectSchedules.filter((s) => s.id !== scheduleItemId);
      const effectiveLevel = scheduleData.config.educationLevel || scheduleData.educationLevel || selectedLevel;
      const updatedSchedule: ExamScheduleData = {
        ...scheduleData,
        educationLevel: effectiveLevel,
        subjectSchedules: updatedSubjectSchedules,
        summary: {
          ...scheduleData.summary,
          totalSubjects: new Set(updatedSubjectSchedules.map((s) => s.subject)).size,
        },
        updatedAt: new Date().toISOString(),
      };

      const savedOk = await ExamScheduleRepository.saveSchedule(updatedSchedule, effectiveLevel);
      if (!savedOk) {
        setToast({ text: 'Gagal menyimpan penghapusan slot ujian ke server. Silakan coba lagi.', type: 'error' });
        return;
      }
      setScheduleData(updatedSchedule);
      if (effectiveLevel === 'SMA') {
        smaScheduleRef.current = updatedSchedule;
        setSmaScheduleData(updatedSchedule);
      } else {
        smpScheduleRef.current = updatedSchedule;
        setSmpScheduleData(updatedSchedule);
      }
      setToast({
        text: `Jadwal ${subjectName} (${className}) berhasil dihapus dari jadwal aktif.`,
        type: 'success',
      });
    } catch (err) {
      logger.error('ExamScheduleAndProctorModal', 'Failed to delete single subject slot:', err);
      setToast({ text: 'Gagal menghapus slot ujian mata pelajaran.', type: 'error' });
    }
  };

  // State & Handler for Publishing Schedule to Teachers
  const [isPublishing, setIsPublishing] = useState(false);

  const handlePublishSchedule = async () => {
    if (!scheduleData) return;
    setIsPublishing(true);
    try {
      const updatedSchedule: ExamScheduleData = {
        ...scheduleData,
        isPublished: true,
        publishedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const success = await ExamScheduleRepository.publishSchedule(updatedSchedule, selectedLevel);
      if (success) {
        setScheduleData(updatedSchedule);

        // Kirim notifikasi sistem ke seluruh pendidik
        try {
          NotificationService.sendNativeNotification({
            title: `Jadwal Pengawas ${updatedSchedule.config.examType} (${selectedLevel}) Diterbitkan`,
            body: `Jadwal ujian dan alokasi ruang pengawas untuk ${selectedLevel} telah resmi diterbitkan oleh Admin/Panitia. Silakan periksa ruangan Anda di Beranda Guru.`,
            type: 'EVENT',
            roleTarget: 'ALL',
          });
        } catch (notifErr) {
          logger.warn('ExamScheduleAndProctorModal', 'Failed to push publication notification:', notifErr);
        }

        setToast({
          text: `Jadwal ${updatedSchedule.config.examType} (${selectedLevel}) berhasil disimpan & dipublikasikan ke seluruh guru.`,
          type: 'success',
        });
      } else {
        setToast({ text: 'Gagal menyimpan dan mempublikasikan jadwal.', type: 'error' });
      }
    } catch (err: any) {
      logger.error('ExamScheduleAndProctorModal', 'Failed to publish schedule:', err);
      setToast({ text: `Gagal mempublikasikan jadwal: ${err?.message || 'Terjadi kesalahan sistem'}`, type: 'error' });
    } finally {
      setIsPublishing(false);
    }
  };

  // Extract user duties for a given schedule and level
  const extractUserDuties = useCallback(
    (sched: ExamScheduleData | null, level: EducationLevel): ExamProctorItem[] => {
      if (!sched || !currentUser) return [];
      const targetId = (currentUser.id || '').toLowerCase().trim();
      const targetName = (currentUser.full_name || '').toLowerCase().trim();
      const cleanTarget = ExamSchedulerService.normalizeTeacherName(currentUser.full_name || '');

      return (sched.proctorSchedules || [])
        .filter((p) => {
          const matchMainId = Boolean(targetId && p.mainProctorId?.toLowerCase().trim() === targetId);
          const matchSecId = Boolean(targetId && p.secondaryProctorId?.toLowerCase().trim() === targetId);
          const matchBackupId = Boolean(targetId && p.backupProctorId?.toLowerCase().trim() === targetId);

          const mainTrim = (p.mainProctorName || '').toLowerCase().trim();
          const secTrim = (p.secondaryProctorName || '').toLowerCase().trim();
          const pMainClean = ExamSchedulerService.normalizeTeacherName(p.mainProctorName || '');
          const pSecClean = ExamSchedulerService.normalizeTeacherName(p.secondaryProctorName || '');

          const matchMainName = Boolean(
            mainTrim &&
              (mainTrim === targetName ||
                (cleanTarget && pMainClean && (pMainClean.includes(cleanTarget) || cleanTarget.includes(pMainClean))))
          );

          const matchSecName = Boolean(
            secTrim &&
              (secTrim === targetName ||
                (cleanTarget && pSecClean && (pSecClean.includes(cleanTarget) || cleanTarget.includes(pSecClean))))
          );

          return matchMainId || matchSecId || matchBackupId || matchMainName || matchSecName;
        })
        .map((p) => ({
          ...p,
          educationLevel: level,
        }));
    },
    [currentUser]
  );

  const mySmpDuties = useMemo(() => {
    return extractUserDuties(smpScheduleData, 'SMP');
  }, [smpScheduleData, extractUserDuties]);

  const mySmaDuties = useMemo(() => {
    return extractUserDuties(smaScheduleData, 'SMA');
  }, [smaScheduleData, extractUserDuties]);

  // Combined duties from both SMP and SMA, sorted chronologically
  const myCombinedDuties = useMemo(() => {
    const combined = [...mySmpDuties, ...mySmaDuties];
    return combined.sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return a.sessionNumber - b.sessionNumber;
    });
  }, [mySmpDuties, mySmaDuties]);

  // Filtered duties currently displayed in "Jadwal Saya" tab
  const displayedMyDuties = useMemo(() => {
    if (myScheduleLevelFilter === 'SMP') return mySmpDuties;
    if (myScheduleLevelFilter === 'SMA') return mySmaDuties;
    return myCombinedDuties;
  }, [myScheduleLevelFilter, mySmpDuties, mySmaDuties, myCombinedDuties]);

  // Build Official Invigilation Matrix (Official School Layout)
  const effectiveInstitutionName = useMemo(() => {
    const level = scheduleData?.config.educationLevel || scheduleData?.educationLevel || selectedLevel;
    if (level === 'SMP') return 'SMP Terpadu Al-Ittihadiyah';
    if (level === 'SMA') return 'SMA Terpadu As Salaam';
    return institutionName;
  }, [scheduleData, selectedLevel, institutionName]);

  const invigilationMatrix = useMemo(() => {
    if (!scheduleData) return null;
    return ExamMatrixBuilderService.buildMatrix(scheduleData, teachers, effectiveInstitutionName);
  }, [scheduleData, teachers, effectiveInstitutionName]);

  const smpMatrix = useMemo(() => {
    if (!smpScheduleData) return null;
    return ExamMatrixBuilderService.buildMatrix(smpScheduleData, teachers, 'SMP Terpadu Al-Ittihadiyah');
  }, [smpScheduleData, teachers]);

  const smaMatrix = useMemo(() => {
    if (!smaScheduleData) return null;
    return ExamMatrixBuilderService.buildMatrix(smaScheduleData, teachers, 'SMA Terpadu As Salaam');
  }, [smaScheduleData, teachers]);

  const crossLevelConflicts = useMemo(() => {
    return ExamScheduleRepository.detectCrossLevelProctorConflicts(smpScheduleData, smaScheduleData);
  }, [smpScheduleData, smaScheduleData]);

  const resolveTeacherCodeForDuty = useCallback(
    (duty: ExamProctorItem) => {
      const matrix = duty.educationLevel === 'SMA' ? smaMatrix : smpMatrix;
      const cleanTarget = ExamSchedulerService.normalizeTeacherName(currentUser?.full_name || '');
      const entry = matrix?.teacherLegend?.find((l) => {
        if (currentUser?.id && l.userId === currentUser.id) return true;
        const cleanL = ExamSchedulerService.normalizeTeacherName(l.fullName || '');
        return (
          l.fullName === currentUser?.full_name ||
          (cleanTarget && cleanL && (cleanTarget.includes(cleanL) || cleanL.includes(cleanTarget)))
        );
      });
      return entry?.code || '-';
    },
    [smaMatrix, smpMatrix, currentUser]
  );

  // Resolves official school signatories (Kepala Sekolah & Ketua Panitia) dynamically
  const officialSignatoryOptions = useMemo(() => {
    const kepsekTeacher = teachers.find(
      (t) => t.role === 'KEPSEK' || t.position?.toLowerCase().includes('kepala sekolah')
    );
    const penanggungJawabComm = committeeMembers.find(
      (c) => c.role === 'PENANGGUNG_JAWAB' && c.isActive
    );
    const penanggungJawabTeacher = penanggungJawabComm
      ? teachers.find((t) => t.id === penanggungJawabComm.userId)
      : undefined;

    const kepsekName =
      penanggungJawabComm?.fullName ||
      kepsekTeacher?.full_name ||
      'Farhan Sopian Sahid, S.Pd.I';
    const kepsekNpp =
      penanggungJawabComm?.npp ||
      penanggungJawabTeacher?.nip ||
      penanggungJawabTeacher?.npp ||
      kepsekTeacher?.nip ||
      kepsekTeacher?.npp ||
      undefined;

    const ketuaComm = committeeMembers.find((c) => c.role === 'KETUA' && c.isActive);
    const ketuaTeacher = ketuaComm ? teachers.find((t) => t.id === ketuaComm.userId) : undefined;
    const committeeHeadName = ketuaComm?.fullName || 'Septi Nur Aeni, S.E';
    const committeeHeadNpp = ketuaComm?.npp || ketuaTeacher?.nip || ketuaTeacher?.npp || undefined;

    return {
      kepsekName,
      kepsekNip: kepsekNpp,
      kepsekNpp,
      committeeHeadName,
      committeeHeadNip: committeeHeadNpp,
      committeeHeadNpp,
    };
  }, [teachers, committeeMembers]);

  // Proctor Code Mapping for Mobile Cards & Matrix
  const teacherCodeMap = useMemo(() => {
    const map = new Map<string, string>();
    if (invigilationMatrix?.teacherLegend) {
      invigilationMatrix.teacherLegend.forEach((t) => {
        if (t.userId) map.set(t.userId, t.code);
        if (t.fullName) {
          map.set(t.fullName.toLowerCase().trim(), t.code);
          map.set(ExamSchedulerService.normalizeTeacherName(t.fullName), t.code);
        }
      });
    }
    return map;
  }, [invigilationMatrix]);

  // Grouped Proctor Schedules for Mobile Roster Card View
  const groupedProctorCards = useMemo(() => {
    if (!scheduleData?.proctorSchedules || scheduleData.proctorSchedules.length === 0) return [];

    const dateMap = new Map<
      string,
      {
        date: string;
        dayName: string;
        dayFormatted: string;
        sessions: Map<
          number,
          {
            sessionNumber: number;
            sessionTime: string;
            subject: string;
            rooms: typeof scheduleData.proctorSchedules;
          }
        >;
      }
    >();

    scheduleData.proctorSchedules.forEach((p) => {
      let day = dateMap.get(p.date);
      if (!day) {
        day = {
          date: p.date,
          dayName: p.dayName,
          dayFormatted: ExamMatrixBuilderService.formatIndonesianDate(p.date),
          sessions: new Map(),
        };
        dateMap.set(p.date, day);
      }
      let sess = day.sessions.get(p.sessionNumber);
      if (!sess) {
        sess = {
          sessionNumber: p.sessionNumber,
          sessionTime: p.startTime && p.endTime ? `${p.startTime} - ${p.endTime}` : '',
          subject: p.subject || '-',
          rooms: [],
        };
        day.sessions.set(p.sessionNumber, sess);
      }
      sess.rooms.push(p);
    });

    const sortedDates = Array.from(dateMap.values()).sort((a, b) => a.date.localeCompare(b.date));
    return sortedDates.map((d) => ({
      ...d,
      sessions: Array.from(d.sessions.values()).sort((a, b) => a.sessionNumber - b.sessionNumber),
    }));
  }, [scheduleData]);

  if (!isOpen) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exam-schedule-title"
      className="fixed inset-0 z-50 flex flex-col bg-[#F8FAFC] text-[#0F172A] overflow-hidden font-sans"
    >
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-100 px-4 py-2.5 rounded-xl shadow-lg text-xs sm:text-sm font-semibold flex items-center gap-2 border ${
            toast.type === 'success'
              ? 'bg-emerald-50 text-[#0D5C46] border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#0D5C46] shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Minimalist Fullscreen Header */}
      <header className="min-h-14 sm:min-h-16 px-4 pt-[max(10px,env(safe-area-inset-top))] pb-2.5 sm:px-6 sm:py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Kembali ke Dashboard"
            className="w-11 h-11 -ml-1.5 rounded-xl flex items-center justify-center text-slate-700 hover:bg-slate-100 active:scale-95 transition-all cursor-pointer shrink-0"
            title="Kembali"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <SagaCalendarAgendaIcon className="w-7 h-7 hidden sm:block shrink-0" />
          <div className="min-w-0">
            <h2 id="exam-schedule-title" className="text-sm sm:text-base font-bold text-[#0F172A] truncate">
              Jadwal Ujian &amp; Pengawas
            </h2>
            <p className="text-[11px] text-slate-600 truncate tabular-nums">
              {scheduleData
                ? `${scheduleData.config.examType} ${selectedLevel} • TA ${activeAcademicYear} (${activeSemester})`
                : `${selectedExamType} ${selectedLevel} • TA ${activeAcademicYear} (${activeSemester})`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <input
            type="file"
            ref={excelInputRef}
            onChange={handleImportExcel}
            accept=".xlsx,.xls"
            className="hidden"
          />

          {/* Compact Primary Publish CTA */}
          {scheduleData && accessInfo.canManage && (
            <button
              type="button"
              onClick={handlePublishSchedule}
              disabled={isPublishing}
              className={`min-h-10 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                scheduleData.isPublished
                  ? 'bg-emerald-50 hover:bg-emerald-100 text-[#0D5C46] border border-emerald-200'
                  : 'saga-btn-primary'
              }`}
              title="Simpan & publikasikan jadwal ke seluruh guru"
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xs:inline">
                {isPublishing ? 'Menyimpan...' : scheduleData.isPublished ? 'Terbit' : 'Terbitkan'}
              </span>
            </button>
          )}

          {/* Unified Export & Actions Dropdown */}
          {(scheduleData || accessInfo.canManage) && (
            <div className="relative" ref={exportDropdownRef}>
              <button
                type="button"
                onClick={() => setIsExportMenuOpen((prev) => !prev)}
                className="min-h-10 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0F172A] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Ekspor, dokumen administrasi, impor Excel, dan opsi jadwal"
              >
                <Download className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
                <span>{scheduleData ? 'Ekspor & Opsi' : 'Opsi'}</span>
                <ChevronDown className={`w-3.5 h-3.5 text-slate-500 transition-transform ${isExportMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {isExportMenuOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-xl border border-slate-200 py-1.5 z-50">
                  {scheduleData && (
                    <>
                      <div className="px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100">
                        Dokumen &amp; Cetak
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setIsExportMenuOpen(false);
                          if (invigilationMatrix) {
                            ExamWordExporterService.downloadOfficialA4Html(invigilationMatrix);
                            setToast({ text: 'Dokumen PDF berhasil diunduh.', type: 'success' });
                          } else {
                            setToast({ text: 'Belum ada jadwal untuk diunduh.', type: 'error' });
                          }
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center gap-3 cursor-pointer"
                      >
                        <SagaPrinterIcon className="w-5 h-5 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#0F172A]">Unduh PDF Resmi (A4)</div>
                          <div className="text-[10px] text-slate-500">Matriks pengawas siap cetak</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsExportMenuOpen(false);
                          if (invigilationMatrix) {
                            ExamWordExporterService.exportToWord(invigilationMatrix);
                            setToast({ text: 'Dokumen Word (.doc) berhasil diunduh.', type: 'success' });
                          } else {
                            setToast({ text: 'Belum ada jadwal pengawas untuk diekspor.', type: 'error' });
                          }
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center gap-3 cursor-pointer"
                      >
                        <FileText className="w-4 h-4 text-[#0D5C46] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#0F172A]">Unduh Word (.doc)</div>
                          <div className="text-[10px] text-slate-500">Format resmi Microsoft Word</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsExportMenuOpen(false);
                          ExamScheduleRepository.exportToExcel(scheduleData);
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center gap-3 cursor-pointer"
                      >
                        <FileSpreadsheet className="w-4 h-4 text-[#0D5C46] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#0F172A]">Unduh Excel (.xlsx)</div>
                          <div className="text-[10px] text-slate-500">Rekap sesi dan jadwal</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsExportMenuOpen(false);
                          if (invigilationMatrix) {
                            ExamWordExporterService.printOfficialMatrix(invigilationMatrix, officialSignatoryOptions);
                          } else {
                            const originalTitle = document.title;
                            document.title = `${scheduleData?.config.examTitle || 'Jadwal Ujian'} - ${effectiveInstitutionName}`;
                            window.print();
                            setTimeout(() => { document.title = originalTitle; }, 1000);
                          }
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center gap-3 cursor-pointer"
                      >
                        <Printer className="w-4 h-4 text-slate-600 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#0F172A]">Cetak Langsung (A4)</div>
                          <div className="text-[10px] text-slate-500">Dialog cetak browser</div>
                        </div>
                      </button>

                      <div className="h-px bg-slate-100 my-1" />

                      <button
                        type="button"
                        onClick={() => {
                          setIsExportMenuOpen(false);
                          setAdminDocInitialTab('STUDENT_ATTENDANCE_ROSTER');
                          setShowAdministrativeDocsModal(true);
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center gap-3 cursor-pointer"
                      >
                        <GraduationCap className="w-4 h-4 text-[#0D5C46] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#0F172A]">Daftar Hadir Peserta</div>
                          <div className="text-[10px] text-slate-500">Presensi siswa per ruangan</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsExportMenuOpen(false);
                          setAdminDocInitialTab('PROCTOR_ATTENDANCE');
                          setShowAdministrativeDocsModal(true);
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center gap-3 cursor-pointer"
                      >
                        <ClipboardCheck className="w-4 h-4 text-[#0D5C46] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#0F172A]">Dokumen Administrasi</div>
                          <div className="text-[10px] text-slate-500">Daftar hadir pengawas &amp; berita acara</div>
                        </div>
                      </button>
                    </>
                  )}

                  {scheduleData && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setIsExportMenuOpen(false);
                          excelInputRef.current?.click();
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center gap-3 cursor-pointer border-t border-slate-100"
                      >
                        <Upload className="w-4 h-4 text-[#0D5C46] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#0F172A]">Impor Excel Jadwal Ngawas</div>
                          <div className="text-[10px] text-slate-500">Unggah JADWAL NGAWAS ASAS.xlsx</div>
                        </div>
                      </button>

                      <a
                        href="/templates/JADWAL_NGAWAS_ASAS.xlsx"
                        download="JADWAL_NGAWAS_ASAS.xlsx"
                        onClick={() => setIsExportMenuOpen(false)}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center gap-3 cursor-pointer"
                      >
                        <FileSpreadsheet className="w-4 h-4 text-slate-600 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#0F172A]">Unduh Template Excel</div>
                          <div className="text-[10px] text-slate-500">Format resmi JADWAL NGAWAS</div>
                        </div>
                      </a>
                    </>
                  )}

                  {accessInfo.canManage && (accessInfo.isAdmin || accessInfo.isCommittee) && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsExportMenuOpen(false);
                        setIsPeriodModalOpen(true);
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center gap-3 cursor-pointer border-t border-slate-100"
                    >
                      <SlidersHorizontal className="w-4 h-4 text-[#0D5C46] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#0F172A]">
                          Periode Ujian ({periodStatus?.isActive ? 'Aktif' : 'Nonaktif'})
                        </div>
                        <div className="text-[10px] text-slate-500">Atur tampil/sembunyi di beranda guru</div>
                      </div>
                    </button>
                  )}

                  {scheduleData && accessInfo.canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsExportMenuOpen(false);
                        setIsConfirmDeleteOpen(true);
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-rose-50 flex items-center gap-3 cursor-pointer border-t border-slate-100 text-rose-700"
                    >
                      <Trash2 className="w-4 h-4 text-rose-600 shrink-0" />
                      <span className="text-xs font-bold">Hapus Jadwal Ini</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="hidden sm:flex w-10 h-10 rounded-xl items-center justify-center text-slate-500 hover:text-[#0F172A] hover:bg-slate-100 cursor-pointer shrink-0"
            title="Tutup (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Banner Periode Nonaktif (Compact) */}
      {periodStatus && !periodStatus.isActive && (
        <div className="px-4 sm:px-6 py-2 bg-amber-50 border-b border-amber-200 text-amber-900 text-xs font-medium flex items-center justify-between gap-2 shrink-0">
          <span className="truncate">
            <strong>Masa ujian nonaktif:</strong> Kartu tugas ujian disembunyikan dari beranda guru.
          </span>
          {accessInfo.canManage && (accessInfo.isAdmin || accessInfo.isCommittee) && (
            <button
              type="button"
              onClick={() => setIsPeriodModalOpen(true)}
              className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 font-bold text-[11px] shrink-0 cursor-pointer"
            >
              Atur Periode
            </button>
          )}
        </div>
      )}

      {/* Minimalist Navigation Sub-Bar */}
      <div className="px-4 sm:px-6 py-2 bg-white border-b border-slate-200 flex items-center gap-2 overflow-x-auto shrink-0">
        {selectedExamType === 'ASAS' ? (
          <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[#0D5C46] text-xs font-bold shrink-0">
            SMP (R.1-7)
          </span>
        ) : (
          <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 gap-1 shrink-0">
            <button
              type="button"
              onClick={() => handleLevelChange('SMP')}
              className={`min-h-8 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                selectedLevel === 'SMP'
                  ? 'bg-white text-[#0F172A] shadow-2xs'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              SMP
            </button>
            <button
              type="button"
              onClick={() => handleLevelChange('SMA')}
              className={`min-h-8 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                selectedLevel === 'SMA'
                  ? 'bg-white text-[#0F172A] shadow-2xs'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              SMA
            </button>
          </div>
        )}

        <div className="h-5 w-px bg-slate-200 shrink-0" />

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('subjects')}
            className={`min-h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
              activeTab === 'subjects'
                ? 'bg-[#0D5C46] text-white'
                : 'text-slate-600 hover:text-[#0F172A] hover:bg-slate-100'
            }`}
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>Jadwal Siswa</span>
            {scheduleData && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none ${
                  activeTab === 'subjects' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {scheduleData.subjectSchedules.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('proctors')}
            className={`min-h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
              activeTab === 'proctors'
                ? 'bg-[#0D5C46] text-white'
                : 'text-slate-600 hover:text-[#0F172A] hover:bg-slate-100'
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span>Roster Pengawas</span>
            {scheduleData && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none ${
                  activeTab === 'proctors' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {scheduleData.proctorSchedules.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('my_schedule')}
            className={`min-h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
              activeTab === 'my_schedule'
                ? 'bg-[#0D5C46] text-white'
                : 'text-slate-600 hover:text-[#0F172A] hover:bg-slate-100'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Jadwal Saya</span>
            {myCombinedDuties.length > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none ${
                  activeTab === 'my_schedule'
                    ? 'bg-white text-[#0D5C46]'
                    : 'bg-emerald-100 text-[#0D5C46]'
                }`}
              >
                {myCombinedDuties.length}
              </span>
            )}
          </button>

          {accessInfo.isAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('committee')}
              className={`min-h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                activeTab === 'committee'
                  ? 'bg-[#0D5C46] text-white'
                  : 'text-slate-600 hover:text-[#0F172A] hover:bg-slate-100'
              }`}
            >
              <Crown className="w-3.5 h-3.5 shrink-0" />
              <span>Panitia ({committeeMembers.length})</span>
            </button>
          )}

          {accessInfo.canManage && (
            <>
              <div className="h-5 w-px bg-slate-200 shrink-0 mx-0.5" />

              <button
                type="button"
                onClick={() => setActiveTab('ai_prompt')}
                className={`min-h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                  activeTab === 'ai_prompt'
                    ? 'bg-[#0D5C46] text-white'
                    : 'text-slate-600 hover:text-[#0F172A] hover:bg-slate-100'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Asisten AI</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('form')}
                className={`min-h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                  activeTab === 'form'
                    ? 'bg-[#0D5C46] text-white'
                    : 'text-slate-600 hover:text-[#0F172A] hover:bg-slate-100'
                }`}
              >
                <Sliders className="w-3.5 h-3.5 shrink-0" />
                <span>Parameter</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Layer Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#F8FAFC]">
        {loadError && !isLoading && (
          <div className="max-w-3xl mx-auto mb-4 p-5 rounded-2xl bg-white border border-rose-200 text-center space-y-3">
            <p className="text-sm font-bold text-[#0F172A]">Gagal Memuat Jadwal Ujian</p>
            <p className="text-xs text-slate-600 max-w-md mx-auto">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadInitialData()}
              className="min-h-11 px-5 rounded-xl saga-btn-primary text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Coba Lagi</span>
            </button>
          </div>
        )}
        {isLoading && (
          <div className="flex items-center justify-center py-8 gap-2 text-xs font-bold text-slate-600">
            <RefreshCw className="w-4 h-4 text-[#0D5C46] animate-spin" />
            <span>Memuat jadwal ujian &amp; pengawas...</span>
          </div>
        )}
        {/* ========================================================================= */}
        {/* TAB 0: ASISTEN AI JADWAL UJIAN (PROMPT CEPAT & OTOMATIS) */}
        {/* ========================================================================= */}
        {activeTab === 'ai_prompt' && accessInfo.canManage && (
          <div className="w-full max-w-5xl mx-auto space-y-4 pb-12">
            {/* Halaman Awal #0D5C46 Hero Banner */}
            <div className="bg-[#0D5C46] text-white rounded-2xl p-4 sm:p-5 border border-[#094736] shadow-xs space-y-3">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-white leading-snug">
                    Asisten AI Jadwal Ujian
                  </h3>
                  <p className="text-xs text-emerald-100 mt-0.5">
                    Ketik instruksi jadwal dalam bahasa sehari-hari untuk menyusun mapel &amp; pembagian pengawas otomatis.
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/15 text-[11px] font-bold text-white shrink-0">
                  {selectedLevel}
                </span>
              </div>

              <div className="bg-[#094736] rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs text-emerald-50 flex-wrap tabular-nums">
                <span>
                  TA {formAcademicYear || activeAcademicYear} ({activeSemester}) • {availableClasses.length} Rombel • {teachers.length} Guru
                </span>
                {scheduleData && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('subjects')}
                    className="font-bold text-white hover:underline cursor-pointer"
                  >
                    Lihat Jadwal Aktif ({scheduleData.summary.totalDays} Hari)
                  </button>
                )}
              </div>
            </div>

            {/* Prompt Presets (1-Click Fill) */}
            <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0F172A]">
                  Template Prompt Cepat ({selectedLevel})
                </span>
                <span className="text-[11px] text-slate-500">Pilih untuk mengisi otomatis</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {getExamAIPromptPresets(selectedLevel).map((preset) => {
                  const isSelected = selectedPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setSelectedPresetId(preset.id);
                        setAiPromptInput(preset.prompt);
                      }}
                      className={`text-left p-3 rounded-xl border transition-colors flex flex-col justify-between gap-1.5 min-h-18 cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-50/70 border-[#0D5C46]'
                          : 'bg-slate-50 hover:bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-bold text-[#0F172A] truncate">{preset.title}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase shrink-0 ${
                            isSelected
                              ? 'bg-[#0D5C46] text-white'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {preset.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 line-clamp-2 leading-snug">
                        {preset.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Prompt Input Box */}
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 space-y-3">
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                  <label className="text-xs font-bold text-[#0F172A]">
                    Instruksi Jadwal Ujian ({selectedLevel})
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopySamplePrompt}
                      className="min-h-9 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-[#0F172A] transition-colors cursor-pointer"
                    >
                      {isCopiedSample ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#0D5C46]" />
                          <span className="text-[#0D5C46]">Tersalin</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-slate-600" />
                          <span>Salin Contoh</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleApplySamplePrompt}
                      className="min-h-9 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-[#0D5C46] border border-emerald-200 transition-colors cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>Pakai Contoh</span>
                    </button>
                  </div>
                </div>
                <textarea
                  rows={6}
                  value={aiPromptInput}
                  onChange={(e) => {
                    setAiPromptInput(e.target.value);
                    setSelectedPresetId(null);
                  }}
                  placeholder="Contoh: Buatkan jadwal ASTS ganjil 28 September - 2 Oktober 2026, 2 sesi/hari (07:30-09:00, 09:30-11:00)..."
                  className="w-full bg-white border border-slate-300 rounded-xl p-3.5 text-base sm:text-sm text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D5C46] leading-relaxed resize-y min-h-28"
                />
                <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                  {aiPromptInput.length} karakter
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setAiPromptInput('');
                      setSelectedPresetId(null);
                    }}
                    disabled={!aiPromptInput || isGeneratingAI}
                    className="min-h-10 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    Bersihkan
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const presets = getExamAIPromptPresets(selectedLevel);
                      if (presets.length > 0) {
                        setSelectedPresetId(presets[0].id);
                        setAiPromptInput(presets[0].prompt);
                      }
                    }}
                    disabled={isGeneratingAI}
                    className="min-h-10 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#0D5C46] disabled:opacity-40 cursor-pointer"
                  >
                    Reset Standar
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleGenerateWithAIPrompt()}
                  disabled={isGeneratingAI || !aiPromptInput.trim()}
                  className="w-full sm:w-auto min-h-11 px-5 rounded-xl saga-btn-primary disabled:opacity-50 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  {isGeneratingAI ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Menyusun Jadwal...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>{scheduleData ? 'Perbarui Jadwal dengan AI' : 'Susun Jadwal dengan AI'}</span>
                    </>
                  )}
                </button>
              </div>

              {isGeneratingAI && (
                <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-xl text-xs text-[#0F172A] flex items-center gap-2.5 font-medium">
                  <RefreshCw className="w-4 h-4 text-[#0D5C46] animate-spin shrink-0" />
                  <span>{aiGenerationMessage || 'Sedang menyusun jadwal mapel dan pembagian pengawas...'}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 1: FORM PARAMETER & AI GENERATOR (PANITIA ONLY) */}
        {activeTab === 'form' && accessInfo.canManage && (
          <div className="w-full max-w-6xl mx-auto space-y-5 pb-12">
            {/* Halaman Awal #0D5C46 Quick Setup Hero */}
            <div className="bg-[#0D5C46] text-white rounded-2xl p-4 sm:p-5 border border-[#094736] shadow-xs space-y-3.5">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-white leading-snug">
                    Parameter Jadwal Manual ({selectedLevel})
                  </h3>
                  <p className="text-xs text-emerald-100 mt-0.5">
                    Pilih setup cepat 1-klik atau atur tanggal, sesi, ruangan, mapel, dan pengawas di bawah.
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/15 text-[11px] font-bold text-white shrink-0 tabular-nums">
                  TA {formAcademicYear || activeAcademicYear}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <div className="bg-[#094736] border border-white/15 rounded-xl p-3 flex flex-col justify-between gap-2.5">
                  <div>
                    <span className="text-xs font-bold text-white block">Standar ASTS / ASAS</span>
                    <p className="text-[11px] text-emerald-100 mt-0.5 leading-snug">
                      5 Hari • 11 Mapel • 3 Sesi (Jumat 2 Sesi)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={applySatsetStandardSchool}
                    className="w-full min-h-10 px-3 rounded-lg saga-btn-hero-white font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Terapkan Standar</span>
                  </button>
                </div>

                <div className="bg-[#094736] border border-white/15 rounded-xl p-3 flex flex-col justify-between gap-2.5">
                  <div>
                    <span className="text-xs font-bold text-white block">Ujian Ringkas (2 Sesi)</span>
                    <p className="text-[11px] text-emerald-100 mt-0.5 leading-snug">
                      5 Hari • 9 Mapel • Selesai 11.30 WIB
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={applySatsetCompactExam}
                    className="w-full min-h-10 px-3 rounded-lg border border-white/15 saga-btn-hero-action font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5 text-emerald-200" />
                    <span>Terapkan Ringkas</span>
                  </button>
                </div>

                <div className="bg-[#094736] border border-white/15 rounded-xl p-3 flex flex-col justify-between gap-2.5">
                  <div>
                    <span className="text-xs font-bold text-white block">Ujian Akhir (ASAJ)</span>
                    <p className="text-[11px] text-emerald-100 mt-0.5 leading-snug">
                      Kelas {selectedLevel === 'SMP' ? '9' : '12'} • 2 Sesi/hari • Cadangan aktif
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={applySatsetFinalGradeExam}
                    className="w-full min-h-10 px-3 rounded-lg border border-white/15 saga-btn-hero-action font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <GraduationCap className="w-3.5 h-3.5 text-emerald-200" />
                    <span>Terapkan ASAJ</span>
                  </button>
                </div>
              </div>

              {scheduleData && (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/15 text-xs flex-wrap">
                  <span className="text-emerald-100">
                    Jadwal aktif tersedia ({scheduleData.config.examType} • TA {scheduleData.config.academicYear}).
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={applyRestoreFromCurrentSchedule}
                      className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Salin Jadwal Aktif</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('subjects')}
                      className="px-2.5 py-1 rounded-lg bg-white text-[#0D5C46] text-[11px] font-bold cursor-pointer"
                    >
                      Lihat Jadwal
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Main 2-Column Responsive Layout for Desktop / Laptop / Tablet */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* LEFT COLUMN: Waktu, Periode & Pengaturan Sesi Harian (lg:col-span-7) */}
              <div className="lg:col-span-7 space-y-6">
                {/* 1. Identitas Asesmen & Rentang Waktu */}
                <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-4">
                  <div className="pb-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-teal-600" />
                      1. Periode & Identitas Asesmen
                    </span>
                    <span className="text-[11px] text-teal-700 font-bold bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">
                      Langkah 1
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">Tahun Ajaran Pelaksanaan</label>
                      <select
                        value={formAcademicYear}
                        onChange={(e) => handleAcademicYearChange(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-bold focus:outline-none focus:ring-2 focus:ring-teal-500/30 transition-all cursor-pointer"
                      >
                        {AVAILABLE_ACADEMIC_YEARS.map((y) => (
                          <option key={y.year} value={y.year}>
                            TA {y.year} {y.isActive ? '(Tahun Aktif)' : '(Arsip)'}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">Jenis Asesmen / Ujian</label>
                      <select
                        value={formExamType}
                        onChange={(e) => handleExamTypeChange(e.target.value as ExamType)}
                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-bold focus:outline-none focus:ring-2 focus:ring-teal-500/30 transition-all cursor-pointer"
                      >
                        <option value="ASTS">ASTS (Asesmen Tengah Semester)</option>
                        <option value="ASAS">ASAS (Asesmen Akhir Semester)</option>
                        <option value="ASAJ">ASAJ (Asesmen Akhir Jenjang / US)</option>
                        <option value="HARIAN">Penilaian Harian Bersama / Kuis</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">Tanggal Mulai Ujian</label>
                      <input
                        type="date"
                        value={formStartDate}
                        onChange={(e) => setFormStartDate(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30 font-mono font-medium transition-all"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">Tanggal Selesai Ujian</label>
                      <input
                        type="date"
                        value={formEndDate}
                        onChange={(e) => setFormEndDate(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30 font-mono font-medium transition-all"
                        required
                      />
                    </div>
                  </div>

                  {/* Quick Range Selector & Saturday Toggle */}
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-200/80 rounded-xl text-xs text-slate-700">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold text-slate-500">Rentang Cepat:</span>
                      <button
                        type="button"
                        onClick={() => {
                          const mon = getSmartDefaultExamStartDate();
                          setFormStartDate(mon);
                          setFormEndDate(getSmartDefaultExamEndDate(mon));
                        }}
                        className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-white border border-emerald-200 text-[#0D5C46] hover:bg-emerald-50 transition-colors cursor-pointer"
                      >
                        Senin - Jumat Pekan Ini
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const todayWib = getTodayDateInJakarta();
                          const day = getWeekdayUtcFromIso(todayWib);
                          const daysToNextNextMon = day === 1 ? 7 : ((8 - day) % 7) + 7;
                          const monStr = addDaysToIsoDate(todayWib, daysToNextNextMon);
                          setFormStartDate(monStr);
                          setFormEndDate(getSmartDefaultExamEndDate(monStr));
                        }}
                        className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        Senin - Jumat Pekan Depan
                      </button>
                    </div>

                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includeSaturday}
                        onChange={(e) => setIncludeSaturday(e.target.checked)}
                        className="w-4 h-4 rounded text-teal-600 focus:ring-teal-500 border-slate-300 cursor-pointer"
                      />
                      <span className="text-[11px] font-bold text-slate-700">
                        Sertakan Hari Sabtu {includeSaturday ? '(Aktif)' : '(Libur Pekan)'}
                      </span>
                    </label>
                  </div>
                </div>

                {/* 2. Pengaturan Sesi Jam per Hari */}
                <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                    <div>
                      <span className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                        <Clock className="w-4 h-4 text-teal-600" />
                        2. Pengaturan Sesi Harian & Waktu
                      </span>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Tentukan jumlah sesi pelaksanaan ujian secara fleksibel (bisa berbeda per hari, mis. Jumat 1-2 sesi, hari biasa 3 sesi).
                      </p>
                    </div>

                    {/* Mode Selector Toggle */}
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs self-start sm:self-auto shadow-2xs">
                      <button
                        type="button"
                        onClick={() => setSessionMode('PER_DAY')}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                          sessionMode === 'PER_DAY'
                            ? 'bg-[#0D5C46] text-white'
                            : 'text-slate-600 hover:text-[#0F172A]'
                        }`}
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>Kustom Per Hari</span>
                        <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold ${
                          sessionMode === 'PER_DAY' ? 'bg-white/20 text-white' : 'bg-emerald-50 text-[#0D5C46]'
                        }`}>
                          Rekomendasi
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSessionMode('UNIFORM')}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                          sessionMode === 'UNIFORM'
                            ? 'bg-[#0D5C46] text-white'
                            : 'text-slate-600 hover:text-[#0F172A]'
                        }`}
                      >
                        <Sliders className="w-3.5 h-3.5" />
                        <span>Seragam Semua Hari</span>
                      </button>
                    </div>
                  </div>

                  {sessionMode === 'PER_DAY' ? (
                    <div className="space-y-4">
                      {/* Quick Preset Buttons */}
                      <div className="flex items-center gap-2 flex-wrap p-2.5 bg-slate-50 border border-slate-200/80 rounded-xl">
                        <span className="text-[11px] font-bold text-slate-500 mr-1 flex items-center gap-1.5">
                          <Zap className="w-3.5 h-3.5 text-amber-500" />
                          <span>Preset Cepat:</span>
                        </span>
                        <button
                          type="button"
                          onClick={applyPresetFriday2}
                          className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700 transition-colors shadow-2xs cursor-pointer"
                        >
                          Hari Biasa 3 Sesi, Jumat 2 Sesi
                        </button>
                        <button
                          type="button"
                          onClick={applyPresetFriday1}
                          className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700 transition-colors shadow-2xs cursor-pointer"
                        >
                          Hari Biasa 2 Sesi, Jumat 1 Sesi
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPresetAll(3)}
                          className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700 transition-colors shadow-2xs cursor-pointer"
                        >
                          Semua 3 Sesi
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPresetAll(2)}
                          className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700 transition-colors shadow-2xs cursor-pointer"
                        >
                          Semua 2 Sesi
                        </button>
                      </div>

                      {/* Master Session Time Slots */}
                      <div className="p-3.5 sm:p-4 bg-slate-50/70 border border-slate-200/90 rounded-2xl space-y-3.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1 border-b border-slate-200/60">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-md bg-teal-50 text-teal-700 border border-teal-200/80 flex items-center justify-center shrink-0">
                              <Clock className="w-3.5 h-3.5" />
                            </div>
                            <div>
                              <span className="text-xs font-bold text-slate-800 block">
                                Jam Pelaksanaan Tiap Sesi (Senin - Kamis & Sabtu)
                              </span>
                              <span className="text-[10px] text-slate-500">
                                Jam operasional standar tiap sesi ujian
                              </span>
                            </div>
                          </div>
                          <span className="text-[10px] text-teal-700 bg-teal-50 px-2 py-0.5 rounded-md font-bold border border-teal-200 self-start sm:self-auto shadow-2xs">
                            1 sesi = 1 mapel
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {sessionSlots.map((slot, idx) => (
                            <div key={slot.sessionNumber} className="bg-white p-3 rounded-xl border border-slate-200/90 space-y-2.5 shadow-2xs hover:border-slate-300 transition-colors">
                              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                                <div className="flex items-center gap-2">
                                  <span className="w-5 h-5 rounded-md bg-teal-50 text-teal-800 font-bold text-xs flex items-center justify-center border border-teal-200/80 shrink-0">
                                    {slot.sessionNumber}
                                  </span>
                                  <span className="text-xs font-bold text-slate-800">
                                    {slot.sessionNumber === 1
                                      ? 'Sesi 1 (Pagi)'
                                      : slot.sessionNumber === 2
                                      ? 'Sesi 2 (Siang)'
                                      : slot.sessionNumber === 3
                                      ? 'Sesi 3 (Siang II)'
                                      : 'Sesi 4 (Tambahan)'}
                                  </span>
                                </div>
                                <span className="text-[10px] font-mono font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200/60">
                                  {getSessionDurationText(slot.startTime, slot.endTime)}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 pt-0.5">
                                <div className="flex-1 min-w-0">
                                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                                    Mulai
                                  </span>
                                  <input
                                    type="time"
                                    value={formatTimeForInput(slot.startTime, '08:00')}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setSessionSlots((prev) => {
                                        const next = [...prev];
                                        next[idx].startTime = val;
                                        return next;
                                      });
                                    }}
                                    className="w-full bg-white border border-slate-300 rounded-lg py-1.5 px-2 text-xs text-center font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30 transition-all shadow-2xs"
                                  />
                                </div>
                                <div className="pt-4 text-slate-400 shrink-0">
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                                    Selesai
                                  </span>
                                  <input
                                    type="time"
                                    value={formatTimeForInput(slot.endTime, '09:30')}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setSessionSlots((prev) => {
                                        const next = [...prev];
                                        next[idx].endTime = val;
                                        return next;
                                      });
                                    }}
                                    className="w-full bg-white border border-slate-300 rounded-lg py-1.5 px-2 text-xs text-center font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30 transition-all shadow-2xs"
                                  />
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="p-3 bg-amber-50/70 border border-amber-200/80 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between text-xs text-amber-950 gap-2">
                          <div className="flex items-center gap-2">
                            <div className="w-5 h-5 rounded-md bg-amber-100/90 flex items-center justify-center text-amber-800 shrink-0">
                              <Info className="w-3.5 h-3.5" />
                            </div>
                            <span className="font-bold text-[11px] text-amber-900">
                              Khusus Hari Jumat (Maks. 2 Sesi Sebelum Sholat Jumat):
                            </span>
                          </div>
                          <span className="font-mono text-[11px] font-bold bg-white/90 text-amber-900 px-2.5 py-1 rounded-lg border border-amber-200/80 self-start sm:self-auto shadow-2xs">
                            Sesi 1: 08:00 – 09:30 &bull; Sesi 2: 10:00 – 11:00 WIB
                          </span>
                        </div>
                      </div>

                      {/* Per-Day Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                        {validExamDates.map((dateInfo) => {
                          const override = dayOverrides.find((d) => d.date === dateInfo.date);
                          const currentCount = override?.sessionsCount ?? (dateInfo.dayName.toLowerCase() === 'jumat' ? 2 : sessionsPerDay);
                          const isFriday = dateInfo.dayName.toLowerCase() === 'jumat';
                          const dayOffset = slotOffsets.get(dateInfo.date) || 0;

                          return (
                            <div
                              key={dateInfo.date}
                              className={`p-3.5 rounded-xl border transition-all shadow-2xs space-y-2.5 ${
                                isFriday
                                  ? 'bg-amber-50/50 border-amber-200'
                                  : 'bg-slate-50/70 border-slate-200'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <div>
                                  <span className="text-xs font-black text-slate-900 block">
                                    {dateInfo.dayName}
                                    {isFriday && (
                                      <span className="ml-1.5 px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-200 text-amber-900">
                                        Jumat
                                      </span>
                                    )}
                                  </span>
                                  <span className="text-[10px] text-slate-500 font-mono">
                                    {dateInfo.date}
                                  </span>
                                </div>
                                <span className="text-xs font-black text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-lg">
                                  {currentCount} Sesi / Mapel
                                </span>
                              </div>

                              {/* Session count selector pills */}
                              <div className="grid grid-cols-4 gap-1">
                                {[1, 2, 3, 4].map((cnt) => (
                                  <button
                                    key={cnt}
                                    type="button"
                                    onClick={() => handleDaySessionChange(dateInfo.date, cnt)}
                                    className={`py-1.5 rounded-lg text-[11px] font-bold text-center transition-all cursor-pointer ${
                                      currentCount === cnt
                                        ? 'bg-[#0D5C46] text-white'
                                        : 'bg-white hover:bg-slate-200 text-slate-600 border border-slate-200/80'
                                    }`}
                                  >
                                    {cnt} Sesi
                                  </button>
                                ))}
                              </div>

                              {/* Session Breakdown List */}
                              <div className="space-y-1 bg-white p-2 rounded-lg border border-slate-200/70">
                                {Array.from({ length: currentCount }, (_, i) => i + 1).map((sNum) => {
                                  let sStart = '08:00';
                                  let sEnd = '09:30';
                                  if (isFriday) {
                                    if (sNum === 1) { sStart = '08:00'; sEnd = '09:30'; }
                                    else if (sNum === 2) { sStart = '10:00'; sEnd = '11:00'; }
                                    else if (sNum === 3) { sStart = '11:00'; sEnd = '12:00'; }
                                    else { sStart = '13:00'; sEnd = '14:30'; }
                                  } else {
                                    const slot = sessionSlots.find((s) => s.sessionNumber === sNum);
                                    if (slot) { sStart = slot.startTime; sEnd = slot.endTime; }
                                    else if (sNum === 1) { sStart = '08:00'; sEnd = '09:30'; }
                                    else if (sNum === 2) { sStart = '10:00'; sEnd = '11:00'; }
                                    else if (sNum === 3) { sStart = '11:00'; sEnd = '12:00'; }
                                    else { sStart = '13:00'; sEnd = '14:30'; }
                                  }

                                  return (
                                    <div key={sNum} className="flex items-center justify-between text-[11px] bg-slate-50 px-2 py-1 rounded-md border border-slate-200/60 shadow-2xs">
                                      <span className="font-bold text-teal-900">
                                        Sesi {sNum}: <span className="font-mono text-slate-700 font-semibold">{sStart} - {sEnd}</span>
                                      </span>
                                      <span className="text-[10px] text-slate-500 font-medium">
                                        Mapel #{dayOffset + sNum}
                                      </span>
                                    </div>
                                  );
                                })}
                                {isFriday && (
                                  <p className="text-[10px] text-amber-800 font-bold flex items-center gap-1.5 pt-0.5">
                                    <Info className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                                    <span>Selesai maks. 11:00 (Sebelum Sholat Jumat)</span>
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Summary bar */}
                      <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center justify-between text-xs text-[#0F172A] flex-wrap gap-2">
                        <span className="font-bold">
                          Kapasitas Slot: <span className="text-[#0D5C46] tabular-nums">{totalSlotsCapacity} Sesi</span> ({validExamDates.length} hari)
                        </span>
                        <span className="text-[11px] text-[#0D5C46] font-semibold">
                          {totalSlotsCapacity >= selectedSubjects.length
                            ? `Cukup untuk ${selectedSubjects.length} mapel`
                            : `Kurang ${selectedSubjects.length - totalSlotsCapacity} slot mapel`}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-xs font-bold text-slate-700">Jumlah Sesi per Hari (Sama untuk semua hari):</span>
                        <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-200 text-xs">
                          {[1, 2, 3, 4].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => handleSessionsPerDayChange(n)}
                              className={`px-3 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                                sessionsPerDay === n ? 'bg-[#0D5C46] text-white' : 'text-slate-600 hover:text-[#0F172A]'
                              }`}
                            >
                              {n} Sesi/Hari
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {sessionSlots.map((slot, idx) => (
                          <div key={slot.sessionNumber} className="bg-white p-3 rounded-xl border border-slate-200/90 space-y-2.5 shadow-2xs hover:border-slate-300 transition-colors">
                            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                              <div className="flex items-center gap-2">
                                <span className="w-5 h-5 rounded-md bg-teal-50 text-teal-800 font-bold text-xs flex items-center justify-center border border-teal-200/80 shrink-0">
                                  {slot.sessionNumber}
                                </span>
                                <span className="text-xs font-bold text-slate-800">
                                  {slot.sessionName}
                                </span>
                              </div>
                              <span className="text-[10px] font-mono font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200/60">
                                {getSessionDurationText(slot.startTime, slot.endTime)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 pt-0.5">
                              <div className="flex-1 min-w-0">
                                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                                  Mulai
                                </span>
                                <input
                                  type="time"
                                  value={formatTimeForInput(slot.startTime, '08:00')}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setSessionSlots((prev) => {
                                      const next = [...prev];
                                      next[idx].startTime = val;
                                      return next;
                                    });
                                  }}
                                  className="w-full bg-white border border-slate-300 rounded-lg py-1.5 px-2 text-xs text-center font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30 transition-all shadow-2xs"
                                />
                              </div>
                              <div className="pt-4 text-slate-400 shrink-0">
                                <ArrowRight className="w-3.5 h-3.5" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                                  Selesai
                                </span>
                                <input
                                  type="time"
                                  value={formatTimeForInput(slot.endTime, '09:30')}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setSessionSlots((prev) => {
                                      const next = [...prev];
                                      next[idx].endTime = val;
                                      return next;
                                    });
                                  }}
                                  className="w-full bg-white border border-slate-300 rounded-lg py-1.5 px-2 text-xs text-center font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30 transition-all shadow-2xs"
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* RIGHT COLUMN: Rombel, Ruangan, Mapel & Aturan Pengawas (lg:col-span-5) */}
              <div className="lg:col-span-5 space-y-6">
                {/* 3. Pilihan Kelas & Ruangan Ujian */}
                <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-4">
                  <div className="pb-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                      <DoorOpen className="w-4 h-4 text-teal-600" />
                      3. Rombel & Ruangan Ujian
                    </span>
                    <span className="text-[11px] text-teal-700 font-bold bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">
                      Langkah 2
                    </span>
                  </div>

                  {/* Rombel Section */}
                  <div className="space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1 border-b border-slate-100">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <label className="text-xs font-bold text-slate-800">Rombel Peserta Ujian:</label>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                            {selectedClasses.length} Terpilih
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                          <span>
                            {classDataSource === 'LOCAL_CACHE'
                              ? `${availableClasses.length} rombel (${totalStudentsInYear} siswa di TA ${formAcademicYear}) • 0 B Egress`
                              : classDataSource === 'TEACHING_SCHEDULE'
                              ? `${availableClasses.length} rombel dari Jadwal KBM TA ${formAcademicYear} • 0 B Egress`
                              : classDataSource === 'CLOUD'
                              ? `Tersinkron Cloud TA ${formAcademicYear} (${totalStudentsInYear} siswa)`
                              : `Standar rombel TA ${formAcademicYear}`}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 self-start sm:self-auto">
                        <button
                          type="button"
                          onClick={() => loadClassesForYear(formAcademicYear, true)}
                          disabled={isSyncingClasses}
                          title="Sinkronkan rombel terbaru dari server"
                          className="text-[10px] font-bold text-slate-600 hover:text-teal-700 flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          <RefreshCw className={`w-3 h-3 ${isSyncingClasses ? 'animate-spin text-teal-600' : ''}`} />
                          <span>{isSyncingClasses ? 'Sinkron...' : 'Sinkron Server'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedClasses.length === availableClasses.length) {
                              setSelectedClasses([]);
                            } else {
                              setSelectedClasses([...availableClasses]);
                            }
                          }}
                          className="text-[11px] font-bold text-teal-700 hover:text-teal-800 px-2 py-1 cursor-pointer"
                        >
                          {selectedClasses.length === availableClasses.length ? 'Batal' : 'Pilih Semua'}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {availableClasses.map((cls) => {
                        const isChecked = selectedClasses.includes(cls);
                        const count = classStudentCounts[cls];
                        return (
                          <button
                            key={cls}
                            type="button"
                            onClick={() => {
                              setSelectedClasses((prev) =>
                                isChecked ? prev.filter((c) => c !== cls) : [...prev, cls]
                              );
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                              isChecked
                                ? 'bg-[#0D5C46] text-white'
                                : 'bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {isChecked && <Check className="w-3 h-3" />}
                            <span>Kelas {cls}</span>
                            {count !== undefined && count > 0 && (
                              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-medium ${
                                isChecked ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600'
                              }`}>
                                {count}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Input Tambah Rombel Kustom */}
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={customClassInput}
                        onChange={(e) => setCustomClassInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddCustomClass();
                          }
                        }}
                        placeholder="Tambah rombel kustom (mis. 9C, Lab)..."
                        className="bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/30 flex-1 font-sans"
                      />
                      <button
                        type="button"
                        onClick={handleAddCustomClass}
                        className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors shrink-0 cursor-pointer"
                      >
                        + Tambah
                      </button>
                    </div>
                  </div>

                  {/* Ruangan Ujian Settings */}
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3 pt-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">Jumlah & Format Ruangan Ujian</span>
                      <span className="text-xs font-black text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-lg">
                        {roomFormat === 'DOUBLE_DIGIT'
                          ? `Ruang 01 s/d Ruang ${String(totalRooms).padStart(2, '0')}`
                          : `Ruang 1 s/d Ruang ${totalRooms}`}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* Stepper Jumlah Ruangan */}
                      <div className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-1.5 shadow-2xs">
                        <label className="text-[11px] font-bold text-slate-700 block">Jumlah Ruangan</label>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setTotalRooms((prev) => Math.max(1, prev - 1))}
                            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold text-slate-700 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                          >
                            -
                          </button>
                          <div className="flex-1 text-center font-mono font-bold text-sm text-slate-900 bg-slate-50 py-1 rounded-lg border border-slate-200">
                            {totalRooms} Ruang
                          </div>
                          <button
                            type="button"
                            onClick={() => setTotalRooms((prev) => Math.min(50, prev + 1))}
                            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold text-slate-700 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                        <div className="flex items-center justify-between text-[10px] pt-0.5">
                          <button
                            type="button"
                            onClick={() => setTotalRooms(Math.max(1, selectedClasses.length))}
                            className="text-[#0D5C46] font-bold hover:underline cursor-pointer"
                          >
                            Samakan Rombel ({selectedClasses.length})
                          </button>
                        </div>
                      </div>

                      {/* Format Penomoran */}
                      <div className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-1.5 shadow-2xs">
                        <label className="text-[11px] font-bold text-slate-700 block">Format Nomor</label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setRoomFormat('NUMERIC')}
                            className={`py-1.5 px-2 rounded-lg text-xs font-bold text-center transition-all cursor-pointer ${
                              roomFormat === 'NUMERIC'
                                ? 'bg-[#0D5C46] text-white'
                                : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200'
                            }`}
                          >
                            Ruang 1, 2...
                          </button>
                          <button
                            type="button"
                            onClick={() => setRoomFormat('DOUBLE_DIGIT')}
                            className={`py-1.5 px-2 rounded-lg text-xs font-bold text-center transition-all cursor-pointer ${
                              roomFormat === 'DOUBLE_DIGIT'
                                ? 'bg-[#0D5C46] text-white'
                                : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200'
                            }`}
                          >
                            Ruang 01, 02...
                          </button>
                        </div>
                        <p className="text-[10px] text-slate-500">
                          {totalRooms * proctorsPerRoom} Pengawas per Sesi
                        </p>
                      </div>
                    </div>

                    {/* Pemetaan Rombel ke Ruang Ujian */}
                    {selectedClasses.length > 0 && (
                      <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2 shadow-2xs">
                        <div className="flex items-center justify-between flex-wrap gap-1">
                          <span className="text-[11px] font-bold text-slate-700">
                            Alokasi Ruangan per Kelas:
                          </span>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={handleAutoAssignOneClassOneRoom}
                              className="text-[10px] text-teal-700 hover:text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 px-2 py-0.5 rounded-md font-bold transition-colors flex items-center gap-1 cursor-pointer"
                            >
                              <Zap className="w-3 h-3 text-teal-600" />
                              <span>Satset: 1 Kelas = 1 Ruang</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setClassRoomMapping({})}
                              className="text-[10px] text-slate-500 hover:text-slate-700 font-bold px-1.5 py-0.5 cursor-pointer"
                            >
                              Reset Alokasi
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                          {selectedClasses.map((cls, idx) => {
                            const defaultRoomName = roomFormat === 'DOUBLE_DIGIT'
                              ? `Ruang ${String((idx % totalRooms) + 1).padStart(2, '0')}`
                              : `Ruang ${(idx % totalRooms) + 1}`;
                            const currentAssigned = classRoomMapping[cls] || defaultRoomName;

                            return (
                              <div key={cls} className="bg-slate-50 p-2 rounded-lg border border-slate-200 text-center space-y-1">
                                <span className="text-[11px] font-bold text-slate-700 block truncate">
                                  Kelas {cls}
                                </span>
                                <select
                                  value={currentAssigned}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setClassRoomMapping((prev) => ({
                                      ...prev,
                                      [cls]: val,
                                    }));
                                  }}
                                  className="w-full bg-white border border-teal-300 rounded-md py-1 px-1 text-[11px] font-bold text-teal-800 text-center focus:outline-none focus:ring-1 focus:ring-teal-500 shadow-2xs cursor-pointer"
                                >
                                  {Array.from({ length: totalRooms }, (_, rIdx) => {
                                    const rName = roomFormat === 'DOUBLE_DIGIT'
                                      ? `Ruang ${String(rIdx + 1).padStart(2, '0')}`
                                      : `Ruang ${rIdx + 1}`;
                                    return (
                                      <option key={rName} value={rName}>
                                        {rName}
                                      </option>
                                    );
                                  })}
                                </select>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* 4. Mata Pelajaran yang Diujikan */}
                <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-4">
                  <div className="pb-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-teal-600" />
                      4. Mata Pelajaran yang Diujikan
                    </span>
                    <span className="text-[11px] text-teal-700 font-bold bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">
                      {selectedSubjects.length} dari {availableSubjects.length} Mapel
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-500">
                      Pilih mapel kurikulum atau tambahkan mapel kustom:
                    </p>
                    <div className="flex items-center gap-1.5 flex-wrap self-start sm:self-auto">
                      {totalSlotsCapacity > 0 && totalSlotsCapacity < availableSubjects.length && (
                        <button
                          type="button"
                          onClick={handleAutoSelectSubjectsByCapacity}
                          className="text-[10px] text-teal-700 hover:text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 px-2 py-0.5 rounded-md font-bold transition-colors flex items-center gap-1 cursor-pointer"
                        >
                          <Zap className="w-3 h-3 text-teal-600" />
                          <span>Pas Kapasitas ({totalSlotsCapacity} Mapel)</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedSubjects.length === availableSubjects.length) {
                            setSelectedSubjects([]);
                          } else {
                            setSelectedSubjects([...availableSubjects]);
                          }
                        }}
                        className="text-[11px] font-bold text-teal-700 hover:text-teal-800 cursor-pointer"
                      >
                        {selectedSubjects.length === availableSubjects.length ? 'Batal Semua' : 'Pilih Semua'}
                      </button>
                    </div>
                  </div>

                  {/* List of subject cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-56 overflow-y-auto p-2 bg-slate-50/70 rounded-xl border border-slate-200/80">
                    {availableSubjects.map((sub) => {
                      const isChecked = selectedSubjects.includes(sub);
                      const isCustom = !DEFAULT_SUBJECTS.includes(sub);
                      return (
                        <div
                          key={sub}
                          onClick={() => {
                            setSelectedSubjects((prev) =>
                              isChecked ? prev.filter((s) => s !== sub) : [...prev, sub]
                            );
                          }}
                          className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-all cursor-pointer select-none border ${
                            isChecked
                              ? 'bg-slate-900 text-white border-slate-900 shadow-2xs font-semibold'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate">
                            <div className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                              isChecked ? 'bg-emerald-500 text-white' : 'border border-slate-300 bg-white'
                            }`}>
                              {isChecked && <Check className="w-3 h-3 stroke-3" />}
                            </div>
                            <span className="truncate">{sub}</span>
                          </div>
                          {isCustom && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveCustomSubject(sub);
                              }}
                              title={`Hapus ${sub} dari daftar`}
                              className="p-1 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Input Tambah Mapel Kustom */}
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={customSubjectInput}
                      onChange={(e) => setCustomSubjectInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomSubject();
                        }
                      }}
                      placeholder="Tambah mapel kustom (mis. Bahasa Sunda, Fiqih)..."
                      className="bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/30 flex-1 font-sans"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomSubject}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors shrink-0 cursor-pointer"
                    >
                      + Tambah
                    </button>
                  </div>
                </div>

                {/* 5. Aturan Cerdas Pengawas & Instruksi AI */}
                <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/90 shadow-xs space-y-4">
                  <div className="pb-3 border-b border-slate-100 flex items-center justify-between flex-wrap gap-2">
                    <span className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-amber-600" />
                      5. Aturan Pengawas & Otomasi AI
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleApplyDefaultProctorRules}
                        className="text-[10px] text-teal-700 hover:text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 px-2 py-0.5 rounded-md font-bold transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3 h-3 text-teal-600" />
                        <span>Rekomendasi Standar</span>
                      </button>
                      <span className="text-[11px] text-teal-700 font-bold bg-teal-50 px-2 py-0.5 rounded-md border border-teal-200">
                        Langkah 3
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2.5 text-xs">
                    <label className="flex items-start gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-100/70 transition-colors">
                      <input
                        type="checkbox"
                        checked={excludeOwnSubject}
                        onChange={(e) => setExcludeOwnSubject(e.target.checked)}
                        className="mt-0.5 rounded text-teal-600 focus:ring-teal-500 cursor-pointer"
                      />
                      <div>
                        <span className="font-bold text-slate-900 block">Anti-Mapel Sendiri (Objektivitas)</span>
                        <span className="text-[11px] text-slate-500 block">Guru dilarang mengawas kelas yang sedang mengujikan mata pelajarannya sendiri.</span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-100/70 transition-colors">
                      <input
                        type="checkbox"
                        checked={excludeCommitteeProctor}
                        onChange={(e) => setExcludeCommitteeProctor(e.target.checked)}
                        className="mt-0.5 rounded text-teal-600 focus:ring-teal-500 cursor-pointer"
                      />
                      <div>
                        <span className="font-bold text-slate-900 block">Bebaskan Panitia Ujian</span>
                        <span className="text-[11px] text-slate-500 block">Panitia difokuskan di posko dan dibebaskan dari mengawas ruang.</span>
                      </div>
                    </label>

                    <label className="flex items-start gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-100/70 transition-colors">
                      <input
                        type="checkbox"
                        checked={assignBackupProctor}
                        onChange={(e) => setAssignBackupProctor(e.target.checked)}
                        className="mt-0.5 rounded text-teal-600 focus:ring-teal-500 cursor-pointer"
                      />
                      <div>
                        <span className="font-bold text-slate-900 block">Sertakan Pengawas Cadangan / Piket</span>
                        <span className="text-[11px] text-slate-500 block">Menunjuk 1 guru cadangan per sesi untuk bersiaga di ruang panitia.</span>
                      </div>
                    </label>

                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center justify-between">
                      <div>
                        <span className="font-bold text-slate-900 block">Jumlah Pengawas / Ruang</span>
                        <span className="text-[11px] text-slate-500 block">Kebutuhan guru per ruangan</span>
                      </div>
                      <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-200">
                        <button
                          type="button"
                          onClick={() => setProctorsPerRoom(1)}
                          className={`px-3 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                            proctorsPerRoom === 1 ? 'bg-[#0D5C46] text-white' : 'text-slate-600 hover:text-[#0F172A]'
                          }`}
                        >
                          1 Guru
                        </button>
                        <button
                          type="button"
                          onClick={() => setProctorsPerRoom(2)}
                          className={`px-3 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                            proctorsPerRoom === 2 ? 'bg-[#0D5C46] text-white' : 'text-slate-600 hover:text-[#0F172A]'
                          }`}
                        >
                          2 Guru
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Instruksi Tambahan untuk AI */}
                  <div className="pt-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Instruksi Khusus untuk AI (Opsional)
                    </label>
                    <textarea
                      rows={2}
                      value={aiCustomPrompt}
                      onChange={(e) => setAiCustomPrompt(e.target.value)}
                      placeholder="Contoh: Hari Jumat hanya 1 sesi sampai jam 10.30 WIB..."
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30 transition-all font-sans"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Docked Action Footer */}
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4 mt-6">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  Ringkasan Setup:
                </span>
                <div className="flex items-center gap-1.5 flex-wrap text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-semibold text-slate-700 border border-slate-200">
                    {validExamDates.length} Hari Ujian
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-semibold text-slate-700 border border-slate-200">
                    {totalRooms} Ruangan
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-semibold text-slate-700 border border-slate-200">
                    {selectedClasses.length} Rombel
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-semibold text-slate-700 border border-slate-200">
                    {selectedSubjects.length} Mapel
                  </span>
                  <span className={`px-2.5 py-1 rounded-lg font-bold border ${
                    totalSlotsCapacity >= selectedSubjects.length
                      ? 'bg-teal-50 text-teal-800 border-teal-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}>
                    Kapasitas {totalSlotsCapacity} Sesi ({totalSlotsCapacity >= selectedSubjects.length ? 'Cukup' : 'Kurang'})
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3 w-full md:w-auto shrink-0 justify-end">
                <button
                  type="button"
                  onClick={handleGenerateSchedule}
                  disabled={isGenerating}
                  className="w-full md:w-auto min-h-11 px-6 rounded-xl saga-btn-primary disabled:opacity-50 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {isGenerating ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Menyusun Jadwal...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Buat Jadwal Ujian &amp; Pengawas</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: JADWAL UJIAN SISWA (MATA PELAJARAN) */}
        {/* ========================================================================= */}
        {activeTab === 'subjects' && (
          <div className="max-w-5xl mx-auto space-y-4">
            {!scheduleData ? (
              <div className="bg-white rounded-2xl p-8 sm:p-10 text-center border border-slate-200 space-y-3">
                <SagaEmptyScheduleIllustration className="w-16 h-16 mx-auto" />
                <h4 className="text-base font-bold text-[#0F172A]">Belum Ada Jadwal Ujian</h4>
                <p className="text-xs text-slate-600 max-w-md mx-auto">
                  {accessInfo.canManage
                    ? 'Susun jadwal via Asisten AI, atur Parameter Manual, atau muat template resmi sekolah.'
                    : 'Jadwal akan tampil di sini setelah Panitia Ujian mengesahkannya.'}
                </p>
                {accessInfo.canManage && (
                  <div className="pt-1 flex items-center justify-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setActiveTab('ai_prompt')}
                      className="min-h-11 px-4 rounded-xl saga-btn-primary text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Susun via Asisten AI</span>
                    </button>
                    {!(selectedExamType === 'ASAS' && selectedLevel === 'SMA') && (
                      <button
                        type="button"
                        onClick={handleLoadCanonicalTemplate}
                        className="min-h-11 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0F172A] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-4 h-4 text-[#0D5C46]" />
                        <span>Muat Template Resmi ({selectedLevel})</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {/* Halaman Awal #0D5C46 Hero Summary Card */}
                <div className="bg-[#0D5C46] text-white rounded-2xl p-4 sm:p-5 border border-[#094736] shadow-xs space-y-3">
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="min-w-0">
                      <h3 className="text-base sm:text-lg font-bold text-white leading-snug">
                        {scheduleData.config.examTitle || `${scheduleData.config.examType} ${selectedLevel}`}
                      </h3>
                      <p className="text-xs text-emerald-100 mt-0.5 tabular-nums">
                        {scheduleData.summary.totalDays} Hari • {scheduleData.summary.totalClasses} Rombel • {scheduleData.summary.totalSubjects} Mapel
                      </p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/15 text-[11px] font-bold text-white shrink-0">
                      {scheduleData.isPublished ? 'Sudah Terbit' : 'Draf Jadwal'}
                    </span>
                  </div>

                  <div className="bg-[#094736] rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs text-emerald-50 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
                      <Calendar className="w-3.5 h-3.5 text-emerald-200 shrink-0" />
                      <span>
                        {formatIndonesianDateLabel(scheduleData.config.startDate)} - {formatIndonesianDateLabel(scheduleData.config.endDate)}
                      </span>
                    </span>
                    {myCombinedDuties.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('my_schedule')}
                        className="text-xs font-bold text-white hover:underline cursor-pointer"
                      >
                        Tugas Anda: {myCombinedDuties.length} Sesi
                      </button>
                    )}
                  </div>

                  {accessInfo.canManage && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSubjectSwapInitialSlot(undefined);
                          setIsSubjectSwapModalOpen(true);
                        }}
                        className="min-h-10 px-3.5 rounded-xl saga-btn-hero-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                        <span>Tukar / Ganti Mapel</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('form')}
                        className="min-h-10 px-3.5 rounded-xl border border-white/15 saga-btn-hero-action text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Sliders className="w-3.5 h-3.5 text-emerald-200" />
                        <span>Ubah Parameter</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Minimalist Segmented Switcher */}
                <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200 gap-1">
                  <button
                    type="button"
                    onClick={() => setSubjectViewMode('DAILY')}
                    className={`min-h-10 px-3.5 rounded-lg text-xs font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                      subjectViewMode === 'DAILY'
                        ? 'bg-white text-[#0F172A] shadow-2xs'
                        : 'text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5 text-[#0D5C46]" />
                    <span>Per Hari</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubjectViewMode('TABLE')}
                    className={`min-h-10 px-3.5 rounded-lg text-xs font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                      subjectViewMode === 'TABLE'
                        ? 'bg-white text-[#0F172A] shadow-2xs'
                        : 'text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    <ListFilter className="w-3.5 h-3.5 text-[#0D5C46]" />
                    <span>Tabel Lengkap</span>
                  </button>
                </div>

                {subjectViewMode === 'DAILY' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {dailyGroupedSchedules.map((day) => {
                      const isFriday = day.dayName.toLowerCase() === 'jumat';
                      return (
                        <div
                          key={day.date}
                          className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col"
                        >
                          {/* Clean Day Header */}
                          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <h4 className="text-sm sm:text-base font-bold text-[#0F172A]">
                                  {day.dayName}
                                </h4>
                                {isFriday && (
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-900">
                                    Jumat
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-600 tabular-nums">
                                {formatIndonesianDateLabel(day.date)}
                              </p>
                            </div>
                            <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-white text-[#0D5C46] border border-slate-200 tabular-nums shrink-0">
                              {day.sessions.length} Sesi
                            </span>
                          </div>

                          {/* Minimalist Sessions List */}
                          <div className="divide-y divide-slate-100 flex-1">
                            {day.sessions.map((sess) => {
                              const durationText = getSessionDurationText(sess.startTime, sess.endTime);
                              return (
                                <div key={`${sess.sessionNumber}_${sess.subject}`} className="p-4 space-y-2.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="shrink-0 px-2 py-0.5 rounded-md bg-[#0D5C46] text-white font-bold text-[10px] uppercase">
                                        Sesi {sess.sessionNumber}
                                      </span>
                                      <h5 className="text-sm font-bold text-[#0F172A] truncate">
                                        {sess.subject}
                                      </h5>
                                      {accessInfo.canManage && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSubjectSwapInitialSlot({ date: day.date, sessionNumber: sess.sessionNumber });
                                            setIsSubjectSwapModalOpen(true);
                                          }}
                                          className="p-1 rounded-md hover:bg-slate-100 text-slate-400 hover:text-[#0D5C46] transition-colors shrink-0 cursor-pointer"
                                          title={`Tukar atau ganti mata pelajaran ${sess.subject}`}
                                        >
                                          <ArrowLeftRight className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                    <span className="text-xs font-mono font-semibold text-slate-600 shrink-0 tabular-nums">
                                      {sess.startTime}-{sess.endTime}{durationText ? ` (${durationText})` : ''}
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap gap-1.5">
                                    {sess.classes.map((cls) => {
                                      const matchingItem = scheduleData.subjectSchedules.find(
                                        (s) => s.date === day.date && s.sessionNumber === sess.sessionNumber && s.className === cls
                                      );
                                      const roomLabel = matchingItem?.roomName || `Ruang ${cls}`;
                                      return (
                                        <span
                                          key={cls}
                                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs text-[#0F172A]"
                                        >
                                          <span className="font-semibold">{cls}</span>
                                          <span className="text-slate-400">•</span>
                                          <span className="font-bold text-[#0D5C46]">{roomLabel}</span>
                                        </span>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {isFriday && (
                            <div className="px-4 py-2.5 bg-amber-50/70 border-t border-amber-200/80 text-[11px] font-medium text-amber-900">
                              Jadwal Jumat selesai maksimal 10:30 WIB untuk persiapan Sholat Jumat.
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* Subject Schedule Table */
                  <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-600 uppercase tracking-wider font-bold border-b border-slate-200">
                          <tr>
                            <th className="py-3 px-3.5 text-center w-12">No</th>
                            <th className="py-3 px-3.5">Hari &amp; Tanggal</th>
                            <th className="py-3 px-3 text-center">Sesi</th>
                            <th className="py-3 px-3 text-center">Waktu</th>
                            <th className="py-3 px-3.5">Kelas</th>
                            <th className="py-3 px-3.5 font-bold text-[#0F172A]">Mata Pelajaran</th>
                            <th className="py-3 px-3.5 text-center">Ruang</th>
                            {accessInfo.canManage && (
                              <th className="py-3 px-3 text-center w-20">Aksi</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-medium">
                          {scheduleData.subjectSchedules.map((item, idx) => (
                            <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                              <td className="py-2.5 px-3.5 text-center text-slate-500 font-mono tabular-nums">{idx + 1}</td>
                              <td className="py-2.5 px-3.5">
                                <span className="font-bold text-[#0F172A]">{item.dayName}</span>,{' '}
                                <span className="text-slate-600">{item.date}</span>
                              </td>
                              <td className="py-2.5 px-3 text-center font-bold text-[#0D5C46]">Sesi {item.sessionNumber}</td>
                              <td className="py-2.5 px-3 text-center font-mono text-slate-600 tabular-nums">{item.startTime} - {item.endTime}</td>
                              <td className="py-2.5 px-3.5">
                                <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-[#0F172A]">
                                  {item.className}
                                </span>
                              </td>
                              <td className="py-2.5 px-3.5 font-bold text-[#0F172A]">{item.subject}</td>
                              <td className="py-2.5 px-3.5 text-center">
                                <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-[#0D5C46] border border-emerald-200 inline-block">
                                  {item.roomName || `Ruang ${item.className}`}
                                </span>
                              </td>
                              {accessInfo.canManage && (
                                <td className="py-2.5 px-3 text-center">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSubjectSwapInitialSlot({ date: item.date, sessionNumber: item.sessionNumber });
                                        setIsSubjectSwapModalOpen(true);
                                      }}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-[#0D5C46] hover:bg-emerald-50 transition-colors cursor-pointer"
                                      title={`Ganti atau tukar mata pelajaran ${item.subject} (${item.className})`}
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteSingleSubject(item.id, item.subject, item.className)}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                      title={`Hapus ujian ${item.subject} (${item.className})`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ===============        {/* ========================================================================= */}
        {activeTab === 'proctors' && (
          <div className="max-w-5xl mx-auto space-y-4">
            {!scheduleData ? (
              <div className="bg-white rounded-2xl p-8 sm:p-10 text-center border border-slate-200 space-y-3">
                <SagaEmptyListIllustration className="w-16 h-16 mx-auto" />
                <h4 className="text-base font-bold text-[#0F172A]">Belum Ada Roster Pengawas</h4>
                <p className="text-xs text-slate-600 max-w-md mx-auto">
                  {accessInfo.canManage
                    ? 'Susun jadwal via Asisten AI, Parameter Manual, atau muat template resmi sekolah.'
                    : 'Roster pengawas akan tampil di sini setelah Panitia Ujian mengesahkan jadwal.'}
                </p>
                {accessInfo.canManage && (
                  <div className="pt-1 flex items-center justify-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setActiveTab('ai_prompt')}
                      className="min-h-11 px-4 rounded-xl saga-btn-primary text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Susun via Asisten AI</span>
                    </button>
                    {!(selectedExamType === 'ASAS' && selectedLevel === 'SMA') && (
                      <button
                        type="button"
                        onClick={handleLoadCanonicalTemplate}
                        className="min-h-11 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0F172A] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-4 h-4 text-[#0D5C46]" />
                        <span>Muat Template Resmi ({selectedLevel})</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {/* Halaman Awal #0D5C46 Hero Summary Card */}
                <div className="bg-[#0D5C46] text-white rounded-2xl p-4 sm:p-5 border border-[#094736] shadow-xs space-y-3">
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="min-w-0">
                      <h3 className="text-base sm:text-lg font-bold text-white leading-snug">
                        {scheduleData.config.examTitle || `${scheduleData.config.examType} ${selectedLevel}`}
                      </h3>
                      <p className="text-xs text-emerald-100 mt-0.5 tabular-nums">
                        {scheduleData.summary.totalDays} Hari • {scheduleData.summary.totalProctorsAssigned} Sesi Mengawas • TA {scheduleData.config.academicYear || activeAcademicYear}
                      </p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/15 text-[11px] font-bold text-white shrink-0">
                      {selectedLevel}
                    </span>
                  </div>

                  {myCombinedDuties.length > 0 && (
                    <div className="bg-[#094736] rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs text-emerald-50 flex-wrap">
                      <span className="font-medium">
                        Tugas Mengawas Anda: <strong className="text-white tabular-nums">{myCombinedDuties.length} Sesi</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('my_schedule')}
                        className="px-2.5 py-1 rounded-lg bg-white text-[#0D5C46] text-[11px] font-bold cursor-pointer hover:bg-emerald-50 transition-colors shrink-0"
                      >
                        Lihat Jadwal Saya
                      </button>
                    </div>
                  )}

                  {accessInfo.canManage && (
                    <div className="flex items-center gap-2 flex-wrap">
                      {scheduleData.proctorSchedules.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSwapInitialSlotId(undefined);
                            setIsSwapModalOpen(true);
                          }}
                          className="min-h-10 px-3.5 rounded-xl saga-btn-hero-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" />
                          <span>Tukar Pengawas</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setAdminDocInitialTab('PROCTOR_ATTENDANCE');
                          setShowAdministrativeDocsModal(true);
                        }}
                        className="min-h-10 px-3.5 rounded-xl border border-white/15 saga-btn-hero-action text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5 text-emerald-200" />
                        <span>Dokumen Administrasi</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Minimalist View Switcher Row */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200 gap-1">
                    <button
                      type="button"
                      onClick={() => setProctorViewMode('CARDS')}
                      className={`min-h-10 px-3 rounded-lg text-xs font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                        proctorViewMode === 'CARDS'
                          ? 'bg-white text-[#0F172A] shadow-2xs'
                          : 'text-slate-600 hover:text-[#0F172A]'
                      }`}
                    >
                      <Smartphone className="w-3.5 h-3.5 text-[#0D5C46]" />
                      <span>Kartu</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setProctorViewMode('MATRIX')}
                      className={`min-h-10 px-3 rounded-lg text-xs font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                        proctorViewMode === 'MATRIX'
                          ? 'bg-white text-[#0F172A] shadow-2xs'
                          : 'text-slate-600 hover:text-[#0F172A]'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5 text-[#0D5C46]" />
                      <span>Matriks A4</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setProctorViewMode('TABLE')}
                      className={`min-h-10 px-3 rounded-lg text-xs font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                        proctorViewMode === 'TABLE'
                          ? 'bg-white text-[#0F172A] shadow-2xs'
                          : 'text-slate-600 hover:text-[#0F172A]'
                      }`}
                    >
                      <ListFilter className="w-3.5 h-3.5 text-[#0D5C46]" />
                      <span>Tabel</span>
                    </button>
                  </div>

                  {!accessInfo.canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        setAdminDocInitialTab('PROCTOR_ATTENDANCE');
                        setShowAdministrativeDocsModal(true);
                      }}
                      className="min-h-10 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0F172A] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5 text-[#0D5C46]" />
                      <span>Dokumen</span>
                    </button>
                  )}
                </div>

                {/* MODE 1: KARTU ROSTER PENGAWAS (MINIMALIST & RINGKAS) */}
                {proctorViewMode === 'CARDS' && (
                  <div className="space-y-4">
                    {groupedProctorCards.length === 0 ? (
                      <div className="bg-white rounded-2xl p-8 text-center border border-slate-200 space-y-2.5">
                        <SagaEmptyListIllustration className="w-14 h-14 mx-auto" />
                        <h5 className="text-sm font-bold text-[#0F172A]">Belum Ada Pembagian Pengawas</h5>
                        <p className="text-xs text-slate-600 max-w-sm mx-auto">
                          Jadwal ini belum memiliki pembagian ruang pengawas.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {groupedProctorCards.map((day, dayIdx) => (
                          <div key={day.date} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                            {/* Day Header Banner */}
                            <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <span className="w-7 h-7 rounded-lg bg-[#0D5C46] text-white text-xs font-bold flex items-center justify-center tabular-nums shrink-0">
                                  {dayIdx + 1}
                                </span>
                                <h5 className="text-sm font-bold text-[#0F172A]">
                                  {day.dayFormatted}
                                </h5>
                              </div>
                              <span className="text-xs font-bold px-2.5 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-600 tabular-nums shrink-0">
                                {day.sessions.length} Sesi
                              </span>
                            </div>

                            {/* Sessions in Day */}
                            <div className="p-3.5 sm:p-4 space-y-4">
                              {day.sessions.map((sess) => (
                                <div key={sess.sessionNumber} className="space-y-2.5">
                                  {/* Session Header Pill */}
                                  <div className="flex items-center justify-between gap-2 bg-emerald-50/70 px-3 py-2 rounded-xl border border-emerald-200 text-xs">
                                    <div className="flex items-center gap-1.5 font-bold text-[#0F172A]">
                                      <Clock className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
                                      <span>Sesi {sess.sessionNumber}</span>
                                      {sess.sessionTime && (
                                        <span className="font-medium text-slate-600 tabular-nums">
                                          ({sess.sessionTime.replace(':', '.').replace('-', '–')})
                                        </span>
                                      )}
                                    </div>
                                    <span className="font-bold text-[#0D5C46] bg-white px-2.5 py-0.5 rounded-md border border-emerald-200 text-[11px]">
                                      {sess.subject}
                                    </span>
                                  </div>

                                  {/* Compact Minimalist Rooms Grid */}
                                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                    {sess.rooms.map((p) => {
                                      const isMe =
                                        currentUser &&
                                        (p.mainProctorId === currentUser.id ||
                                          p.secondaryProctorId === currentUser.id ||
                                          p.backupProctorId === currentUser.id ||
                                          p.mainProctorName?.toLowerCase().trim() === currentUser.full_name?.toLowerCase().trim());

                                      const proctorCode =
                                        teacherCodeMap.get(p.mainProctorId) ||
                                        teacherCodeMap.get(p.mainProctorName?.toLowerCase().trim() || '') ||
                                        teacherCodeMap.get(ExamSchedulerService.normalizeTeacherName(p.mainProctorName || '')) ||
                                        '-';

                                      return (
                                        <div
                                          key={p.id}
                                          className={`p-3 rounded-xl border transition-colors text-xs space-y-1.5 ${
                                            isMe
                                              ? 'bg-emerald-50/60 border-[#0D5C46]'
                                              : 'bg-white border-slate-200'
                                          }`}
                                        >
                                          <div className="flex items-center justify-between gap-1.5">
                                            <div className="flex items-center gap-1.5 min-w-0">
                                              <span className="font-bold text-[#0F172A] truncate">{p.roomName}</span>
                                              {p.className && (
                                                <span className="text-[11px] font-medium text-slate-500">
                                                  • {p.className}
                                                </span>
                                              )}
                                            </div>
                                            <div className="flex items-center gap-1 shrink-0">
                                              {isMe && (
                                                <span className="px-2 py-0.5 rounded-md bg-[#0D5C46] text-white text-[10px] font-bold">
                                                  Anda
                                                </span>
                                              )}
                                              <span className="px-2 py-0.5 rounded-md font-mono font-bold text-[11px] bg-slate-100 text-[#0D5C46] border border-slate-200">
                                                {proctorCode}
                                              </span>
                                            </div>
                                          </div>

                                          <div className="flex items-center justify-between gap-2">
                                            <div className="min-w-0 flex items-center gap-1.5">
                                              <span className="font-semibold text-[#0F172A] truncate">
                                                {p.mainProctorName || 'Belum Ditentukan'}
                                              </span>
                                              {p.isSwapped && (
                                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold shrink-0">
                                                  Ditukar
                                                </span>
                                              )}
                                            </div>
                                            {accessInfo.canManage && (
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setSwapInitialSlotId(p.id);
                                                  setIsSwapModalOpen(true);
                                                }}
                                                className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                                                title="Tukar pengawas"
                                              >
                                                <ArrowLeftRight className="w-2.5 h-2.5" />
                                                <span>Ganti</span>
                                              </button>
                                            )}
                                          </div>

                                          {(p.secondaryProctorName || p.backupProctorName) && (
                                            <p className="text-[11px] text-slate-500 truncate pt-1 border-t border-slate-100">
                                              {p.secondaryProctorName ? `P.2: ${p.secondaryProctorName}` : ''}
                                              {p.secondaryProctorName && p.backupProctorName ? ' • ' : ''}
                                              {p.backupProctorName ? `Cad: ${p.backupProctorName}` : ''}
                                            </p>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}

                        {/* Teacher Legend Card for Mobile */}
                        {invigilationMatrix && invigilationMatrix.teacherLegend.length > 0 && (
                          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
                            <div className="flex items-center justify-between">
                              <h5 className="text-xs font-bold text-[#0F172A] uppercase tracking-wide">
                                Daftar Kode Pengawas
                              </h5>
                              <span className="text-[11px] text-slate-600 font-medium tabular-nums">
                                {invigilationMatrix.teacherLegend.length} Guru
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                              {invigilationMatrix.teacherLegend.map((t) => {
                                const isMe = currentUser && (t.userId === currentUser.id || t.fullName.toLowerCase().trim() === currentUser.full_name?.toLowerCase().trim());
                                return (
                                  <div
                                    key={t.code}
                                    className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                                      isMe ? 'bg-emerald-50/70 border-[#0D5C46] font-bold' : 'bg-slate-50 border-slate-200'
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <span className="font-bold text-[#0F172A] truncate block">{t.fullName}</span>
                                      <span className="text-[11px] text-slate-500 block truncate">{t.subject}</span>
                                    </div>
                                    <span className="px-2 py-0.5 rounded font-mono font-bold text-xs bg-white text-[#0D5C46] border border-slate-200 shrink-0">
                                      {t.code}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* MODE 2: FORMAT MATRIKS RESMI SEKOLAH (IDENTIK DENGAN FOTO FISIK) */}
                {proctorViewMode === 'MATRIX' && invigilationMatrix && (
                  <div className="space-y-4">
                    {/* Mobile swipe hint banner */}
                    <div className="flex sm:hidden items-center gap-2 p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl text-[11px] font-medium text-[#0F172A]">
                      <ArrowLeftRight className="w-4 h-4 text-[#0D5C46] shrink-0" />
                      <span>Geser tabel ke samping untuk melihat seluruh ruang ({invigilationMatrix.rooms[0]?.label || 'R 01'} - {invigilationMatrix.rooms[invigilationMatrix.rooms.length - 1]?.label || 'R 10'}).</span>
                    </div>

                    {/* Cross-Level Conflict Alert Banner */}
                    {crossLevelConflicts.length > 0 && (
                      <div className="p-4 bg-amber-50 border border-amber-300 rounded-2xl text-xs space-y-2.5">
                        <div className="flex items-center gap-2 text-amber-950 font-bold text-sm">
                          <AlertCircle className="w-5 h-5 text-amber-700 shrink-0" />
                          <span>Terdeteksi {crossLevelConflicts.length} Jadwal Bentrok Lintas Jenjang (SMP &amp; SMA)</span>
                        </div>
                        {crossLevelConflicts.map((c, idx) => (
                          <div key={idx} className="bg-white p-3.5 rounded-xl border border-amber-200 text-[#0F172A] space-y-2">
                            <p className="font-bold text-xs">
                              {c.teacherName}: {c.dayName}, {c.date} (Sesi {c.sessionNumber} • {c.timeRange})
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg space-y-0.5">
                                <div className="font-bold text-[#0D5C46] flex items-center justify-between">
                                  <span>SMP Al-Ittihadiyah</span>
                                  <span>Kode {c.smpDuty.proctorCode}</span>
                                </div>
                                <div className="text-slate-700">
                                  {c.smpDuty.roomName} ({c.smpDuty.className}) • {c.smpDuty.subject}
                                </div>
                              </div>
                              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-0.5">
                                <div className="font-bold text-[#0F172A] flex items-center justify-between">
                                  <span>SMA As Salaam</span>
                                  <span>Kode {c.smaDuty.proctorCode}</span>
                                </div>
                                <div className="text-slate-700">
                                  {c.smaDuty.roomName} ({c.smaDuty.className}) • {c.smaDuty.subject}
                                </div>
                              </div>
                            </div>
                            {c.availableReplacementTeachers.length > 0 && (
                              <div className="text-[11px] text-[#0D5C46] pt-1 border-t border-slate-100">
                                <strong>Pengganti tersedia:</strong>{' '}
                                {c.availableReplacementTeachers.map((t) => `${t.fullName} (Kode ${t.smpCode || '-'})`).join(', ')}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Paper Container Preview */}
                    <div
                      className="bg-white rounded-2xl border border-slate-300 shadow-sm p-3 sm:p-7 space-y-4 sm:space-y-6 text-slate-800"
                      style={{ fontFamily: '"Times New Roman", Times, Georgia, serif' }}
                    >
                      {/* Paper Official Header */}
                      <div className="text-center space-y-1 pb-4 border-b border-slate-300">
                        <h2 className="text-base sm:text-lg font-black tracking-wide text-slate-900 uppercase">
                          {invigilationMatrix.title}
                        </h2>
                        <h3 className="text-xs sm:text-sm font-bold text-slate-800 uppercase">
                          {invigilationMatrix.subTitle}
                        </h3>
                        <h4 className="text-sm sm:text-base font-extrabold text-teal-900 uppercase tracking-wide">
                          {invigilationMatrix.institutionName}
                        </h4>
                        <p className="text-[11px] sm:text-xs font-semibold text-slate-600">
                          Tahun Pelajaran {scheduleData.config.academicYear || activeAcademicYear}
                        </p>
                      </div>

                      {/* Table 1: Matrix Jadwal Pengawas (Atas) */}
                      <div className="space-y-2">
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-170 text-xs border-collapse border border-slate-400">
                            <thead>
                              <tr className="bg-slate-100 text-slate-800 font-bold text-center">
                                <th rowSpan={2} className="border border-slate-400 py-2.5 px-2 w-10 text-center font-black whitespace-nowrap">
                                  No
                                </th>
                                <th rowSpan={2} className="border border-slate-400 py-2.5 px-3 min-w-32.5 text-center font-black whitespace-nowrap">
                                  Hari / Tanggal
                                </th>
                                <th rowSpan={2} className="border border-slate-400 py-2.5 px-2 min-w-25 text-center font-black whitespace-nowrap">
                                  Waktu
                                </th>
                                <th rowSpan={2} className="border border-slate-400 py-2.5 px-3 min-w-35 text-left font-black">
                                  Mata Pelajaran
                                </th>
                                <th
                                  colSpan={invigilationMatrix.rooms.length}
                                  className="border border-slate-400 py-2 px-2 text-center font-black bg-slate-200/90 text-slate-900 whitespace-nowrap"
                                >
                                  Kode Pengawas
                                </th>
                              </tr>
                              <tr className="bg-slate-100 text-slate-800 font-bold text-center">
                                {invigilationMatrix.rooms.map((col) => (
                                  <th
                                    key={col.key}
                                    className="border border-slate-400 py-1.5 px-2 text-center text-[11px] font-black min-w-12 w-12 text-teal-950 whitespace-nowrap"
                                  >
                                    {col.label}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {invigilationMatrix.days.map((day) =>
                                day.sessions.map((slot, idxSlot) => (
                                  <tr key={`${day.date}-${slot.sessionNumber}`} className="hover:bg-slate-50/90 transition-colors">
                                    {idxSlot === 0 && (
                                      <>
                                        <td
                                          rowSpan={day.sessions.length}
                                          className="border border-slate-400 py-2 px-2 text-center font-bold align-middle bg-white text-slate-700 whitespace-nowrap"
                                        >
                                          {day.dayNumber}
                                        </td>
                                        <td
                                          rowSpan={day.sessions.length}
                                          className="border border-slate-400 py-2 px-3 align-middle bg-white"
                                        >
                                          <div className="font-extrabold text-slate-900 text-xs whitespace-nowrap">{day.dayFormatted}</div>
                                        </td>
                                      </>
                                    )}
                                    <td className="border border-slate-400 py-2 px-2 text-center text-[11px] font-bold text-slate-800 whitespace-nowrap">
                                      {slot.timeRange}
                                    </td>
                                    <td className="border border-slate-400 py-2 px-3 font-semibold text-slate-800">
                                      <span className="text-slate-400 font-bold mr-1">{slot.subjectNumber}.</span>
                                      <span>{slot.subjectTitle}</span>
                                    </td>
                                    {invigilationMatrix.rooms.map((col) => {
                                      const code = slot.roomCodes[col.key];
                                      return (
                                        <td
                                          key={col.key}
                                          className="border border-slate-400 py-1.5 px-1.5 text-center align-middle whitespace-nowrap font-bold"
                                        >
                                          {code && code !== '-' ? (
                                            <span className="inline-block px-1.5 py-0.5 rounded font-black text-xs bg-teal-50 text-teal-900 border border-teal-200">
                                              {code}
                                            </span>
                                          ) : (
                                            <span className="text-slate-400">-</span>
                                          )}
                                        </td>
                                      );
                                    })}
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Table 2: Daftar Kode Pengawas Ruang (Bawah) */}
                      <div className="pt-2 space-y-2.5">
                        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                          <h4 className="text-xs sm:text-sm font-black text-slate-900 tracking-wide uppercase">
                            Daftar Kode Pengawas Ruang
                          </h4>
                          <span className="text-[11px] text-slate-500 font-semibold">
                            Total {invigilationMatrix.teacherLegend.length} Guru Pengawas
                          </span>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full min-w-120 text-xs border-collapse border border-slate-400">
                            <thead>
                              <tr className="bg-slate-100 text-slate-800 font-bold">
                                <th className="border border-slate-400 py-2 px-2.5 w-12 text-center font-black whitespace-nowrap">No</th>
                                <th className="border border-slate-400 py-2 px-3 text-left font-black">Nama Guru</th>
                                <th className="border border-slate-400 py-2 px-3 text-left font-black">Mata Pelajaran</th>
                                <th className="border border-slate-400 py-2 px-3 w-28 text-center font-black whitespace-nowrap">Kode Pengawas</th>
                              </tr>
                            </thead>
                            <tbody>
                              {invigilationMatrix.teacherLegend.length === 0 ? (
                                <tr>
                                  <td colSpan={4} className="border border-slate-400 py-6 px-4 text-center text-slate-500 italic bg-slate-50/50">
                                    Tidak ada guru pengawas yang ditugaskan (roster pengawas kosong atau tidak ditentukan dalam prompt).
                                  </td>
                                </tr>
                              ) : (
                                invigilationMatrix.teacherLegend.map((item, idx) => (
                                  <tr key={item.userId || idx} className="hover:bg-slate-50/90 transition-colors">
                                    <td className="border border-slate-400 py-1.5 px-2.5 text-center text-slate-700 font-bold">
                                      {item.no || idx + 1}
                                    </td>
                                    <td className="border border-slate-400 py-1.5 px-3 font-bold text-slate-900">
                                      {item.fullName}
                                    </td>
                                    <td className="border border-slate-400 py-1.5 px-3 text-slate-700">
                                      {item.subject}
                                    </td>
                                    <td className="border border-slate-400 py-1.5 px-3 text-center">
                                      <span className="inline-block px-2.5 py-0.5 rounded font-black text-xs bg-slate-100 text-teal-900 border border-slate-300">
                                        {item.code}
                                      </span>
                                    </td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Official Footer Note */}
                      <div className="pt-3 border-t border-slate-200 text-[11px] text-slate-500 space-y-1">
                        <p className="font-bold text-slate-700">Catatan Pengawas:</p>
                        <ol className="list-decimal list-inside space-y-0.5 pl-1">
                          <li>Pengawas hadir di ruang sekretariat panitia ujian 15 menit sebelum asesmen dimulai.</li>
                          <li>Mengambil naskah asesmen, lembar jawaban, dan menandatangani berita acara pelaksanaan.</li>
                          <li>Memastikan seluruh peserta ujian mematuhi tata tertib asesmen di ruang masing-masing.</li>
                        </ol>
                      </div>
                    </div>
                  </div>
                )}

                {/* MODE 2: ROSTER PENGAWAS DETAIL (VIEW LAMA) */}
                {proctorViewMode === 'TABLE' && (
                  <div className="space-y-4">
                    {/* Stats Row */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="p-3.5 bg-white rounded-2xl border border-slate-200">
                        <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Total Tugas</span>
                        <span className="text-xl font-bold text-[#0D5C46] mt-1 block tabular-nums">{scheduleData.summary.totalProctorsAssigned} Sesi</span>
                      </div>
                      <div className="p-3.5 bg-white rounded-2xl border border-slate-200">
                        <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Rata-rata / Guru</span>
                        <span className="text-xl font-bold text-[#0F172A] mt-1 block tabular-nums">{scheduleData.summary.averageSessionsPerTeacher} Sesi</span>
                      </div>
                      <div className="p-3.5 bg-white rounded-2xl border border-slate-200">
                        <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Integritas</span>
                        <span className="text-xs font-bold text-[#0D5C46] mt-2 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Bebas Mapel Sendiri</span>
                        </span>
                      </div>
                      <div className="p-3.5 bg-white rounded-2xl border border-slate-200">
                        <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Konflik</span>
                        <span className="text-xs font-bold text-[#0D5C46] mt-2 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>0 Konflik Jadwal</span>
                        </span>
                      </div>
                    </div>

                    {/* Proctor Table */}
                    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-slate-600 uppercase tracking-wider font-bold border-b border-slate-200">
                            <tr>
                              <th className="py-3 px-3.5 text-center w-12">No</th>
                              <th className="py-3 px-3.5">Hari &amp; Sesi</th>
                              <th className="py-3 px-3.5">Ruang / Kelas</th>
                              <th className="py-3 px-3.5">Mata Pelajaran</th>
                              <th className="py-3 px-3.5 font-bold text-[#0F172A]">Pengawas Utama</th>
                              <th className="py-3 px-3.5 text-slate-600">Cadangan</th>
                              <th className="py-3 px-3.5 text-center">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-medium">
                            {scheduleData.proctorSchedules.length === 0 ? (
                              <tr>
                                <td colSpan={7} className="py-10 px-4 text-center">
                                  <div className="max-w-sm mx-auto space-y-2">
                                    <SagaEmptyListIllustration className="w-14 h-14 mx-auto" />
                                    <p className="font-bold text-[#0F172A] text-sm">Roster Pengawas Kosong</p>
                                    <p className="text-xs text-slate-600">
                                      Belum ada alokasi guru pengawas pada jadwal ini.
                                    </p>
                                  </div>
                                </td>
                              </tr>
                            ) : (
                              scheduleData.proctorSchedules.map((item, idx) => (
                                <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                                  <td className="py-2.5 px-3.5 text-center text-slate-500 font-mono tabular-nums">{idx + 1}</td>
                                  <td className="py-2.5 px-3.5">
                                    <span className="font-bold text-[#0F172A]">{item.dayName}</span>, {item.date} •{' '}
                                    <span className="font-bold text-[#0D5C46]">Sesi {item.sessionNumber}</span> ({item.startTime}-{item.endTime})
                                  </td>
                                  <td className="py-2.5 px-3.5">
                                    <span className="font-bold text-[#0D5C46] text-xs block">{item.roomName}</span>
                                    <span className="text-[10px] text-slate-500">Kelas {item.className}</span>
                                  </td>
                                  <td className="py-2.5 px-3.5 font-semibold text-[#0F172A]">{item.subject}</td>
                                  <td className="py-2.5 px-3.5 font-bold text-[#0F172A]">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span>{item.mainProctorName}</span>
                                      {item.isSwapped && (
                                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                                          Ditukar
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3.5 text-slate-600 text-[11px]">
                                    {item.backupProctorName || '-'}
                                  </td>
                                  <td className="py-2.5 px-3.5 text-center">
                                    {accessInfo.canManage ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSwapInitialSlotId(item.id);
                                          setIsSwapModalOpen(true);
                                        }}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-[11px] font-bold transition-colors cursor-pointer"
                                        title="Tukar atau ganti pengawas untuk sesi ini"
                                      >
                                        <ArrowLeftRight className="w-3 h-3 text-[#0D5C46]" />
                                        <span>Ganti</span>
                                      </button>
                                    ) : (
                                      <span className="text-slate-400 font-mono text-[10px]">-</span>
                                    )}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 4: JADWAL MENGAWAS SAYA (MINIMALIST ALIRAN HALAMAN AWAL) */}
        {/* ========================================================================= */}
        {activeTab === 'my_schedule' && (
          <div className="max-w-4xl mx-auto space-y-4">
            {/* Halaman Awal #0D5C46 Hero Summary Card */}
            <div className="bg-[#0D5C46] text-white rounded-2xl p-4 sm:p-5 border border-[#094736] shadow-xs space-y-3">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-white leading-snug">
                    {currentUser?.full_name || 'Bapak/Ibu Guru'}
                  </h3>
                  <p className="text-xs text-emerald-100 mt-0.5 tabular-nums">
                    NPP: {currentUser?.nip || currentUser?.npp || '-'} • Total Tugas:{' '}
                    <strong className="text-white">{myCombinedDuties.length} Sesi</strong>
                    {mySmpDuties.length > 0 && mySmaDuties.length > 0 && (
                      <span> ({mySmpDuties.length} SMP • {mySmaDuties.length} SMA)</span>
                    )}
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/15 text-[11px] font-bold text-white shrink-0">
                  Jadwal Saya
                </span>
              </div>

              {displayedMyDuties.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      const institutionForDoc =
                        myScheduleLevelFilter === 'SMP'
                          ? 'SMP Terpadu Al-Ittihadiyah'
                          : myScheduleLevelFilter === 'SMA'
                          ? 'SMA Terpadu As Salaam'
                          : 'SMP & SMA Terpadu As Salaam';
                      const titleForDoc =
                        myScheduleLevelFilter === 'SMP'
                          ? (smpScheduleData?.config.examTitle || 'Jadwal Tugas Mengawas Ujian SMP')
                          : myScheduleLevelFilter === 'SMA'
                          ? (smaScheduleData?.config.examTitle || 'Jadwal Tugas Mengawas Ujian SMA')
                          : 'Jadwal Tugas Mengawas Ujian (SMP & SMA)';
                      const dutiesWithCodes = displayedMyDuties.map((d) => ({
                        ...d,
                        teacherCode: resolveTeacherCodeForDuty(d),
                      }));
                      ExamWordExporterService.downloadTeacherDutySlip(
                        currentUser?.full_name || 'Bapak/Ibu Guru',
                        resolveTeacherCodeForDuty(displayedMyDuties[0]),
                        dutiesWithCodes,
                        institutionForDoc,
                        titleForDoc,
                        officialSignatoryOptions.kepsekName,
                        officialSignatoryOptions.kepsekNpp
                      );
                      setToast({ text: 'Surat Tugas Mengawas (PDF) berhasil diunduh.', type: 'success' });
                    }}
                    className="min-h-10 px-3.5 rounded-xl saga-btn-hero-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Surat Tugas (PDF)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const institutionForDoc =
                        myScheduleLevelFilter === 'SMP'
                          ? 'SMP Terpadu Al-Ittihadiyah'
                          : myScheduleLevelFilter === 'SMA'
                          ? 'SMA Terpadu As Salaam'
                          : 'SMP & SMA Terpadu As Salaam';
                      const titleForDoc =
                        myScheduleLevelFilter === 'SMP'
                          ? (smpScheduleData?.config.examTitle || 'Jadwal Tugas Mengawas Ujian SMP')
                          : myScheduleLevelFilter === 'SMA'
                          ? (smaScheduleData?.config.examTitle || 'Jadwal Tugas Mengawas Ujian SMA')
                          : 'Jadwal Tugas Mengawas Ujian (SMP & SMA)';
                      const dutiesWithCodes = displayedMyDuties.map((d) => ({
                        ...d,
                        teacherCode: resolveTeacherCodeForDuty(d),
                      }));
                      ExamWordExporterService.printTeacherDutySlip(
                        currentUser?.full_name || 'Bapak/Ibu Guru',
                        resolveTeacherCodeForDuty(displayedMyDuties[0]),
                        dutiesWithCodes,
                        institutionForDoc,
                        titleForDoc,
                        officialSignatoryOptions.kepsekName,
                        officialSignatoryOptions.kepsekNpp
                      );
                    }}
                    className="min-h-10 px-3.5 rounded-xl border border-white/15 saga-btn-hero-action text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <SagaPrinterIcon tone="dark" className="w-3.5 h-3.5" />
                    <span>Cetak A4</span>
                  </button>
                </div>
              )}
            </div>

            {/* Clean Segmented Level Filter */}
            {mySmaDuties.length > 0 && (
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setMyScheduleLevelFilter('ALL')}
                  className={`flex-1 sm:flex-initial min-h-9 px-3 rounded-lg text-xs font-bold transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    myScheduleLevelFilter === 'ALL'
                      ? 'bg-white text-[#0F172A] shadow-2xs'
                      : 'text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  <span>Semua</span>
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-200/80 text-slate-700 tabular-nums leading-none">
                    {myCombinedDuties.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setMyScheduleLevelFilter('SMP')}
                  className={`flex-1 sm:flex-initial min-h-9 px-3 rounded-lg text-xs font-bold transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    myScheduleLevelFilter === 'SMP'
                      ? 'bg-white text-[#0F172A] shadow-2xs'
                      : 'text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  <span>SMP</span>
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-[#0D5C46] tabular-nums leading-none">
                    {mySmpDuties.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setMyScheduleLevelFilter('SMA')}
                  className={`flex-1 sm:flex-initial min-h-9 px-3 rounded-lg text-xs font-bold transition-all inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                    myScheduleLevelFilter === 'SMA'
                      ? 'bg-white text-[#0F172A] shadow-2xs'
                      : 'text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  <span>SMA</span>
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-200/80 text-slate-700 tabular-nums leading-none">
                    {mySmaDuties.length}
                  </span>
                </button>
              </div>
            )}

            {displayedMyDuties.length === 0 ? (
              <div className="bg-white rounded-2xl p-8 sm:p-10 text-center border border-slate-200 space-y-2.5">
                <SagaEmptyScheduleIllustration className="w-14 h-14 mx-auto" />
                <h4 className="text-sm font-bold text-[#0F172A]">
                  {myScheduleLevelFilter === 'ALL'
                    ? 'Belum Ada Tugas Mengawas'
                    : `Belum Ada Tugas Mengawas ${myScheduleLevelFilter}`}
                </h4>
                <p className="text-xs text-slate-600 max-w-sm mx-auto">
                  {myScheduleLevelFilter === 'ALL'
                    ? 'Akun Anda tidak dijadwalkan mengawas pada periode asesmen ini.'
                    : `Tidak ada jadwal mengawas di jenjang ${myScheduleLevelFilter}.`}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {displayedMyDuties.map((duty, idx) => {
                  const isSma = duty.educationLevel === 'SMA';
                  const code = resolveTeacherCodeForDuty(duty);

                  return (
                    <div
                      key={duty.id || `${duty.educationLevel}_${duty.date}_${duty.sessionNumber}_${idx}`}
                      className="bg-white rounded-2xl p-4 border border-slate-200 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-[#0F172A]">
                            Tugas #{idx + 1}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              isSma
                                ? 'bg-slate-200 text-[#0F172A]'
                                : 'bg-emerald-100 text-[#0D5C46]'
                            }`}
                          >
                            {isSma ? 'SMA' : 'SMP'}
                          </span>
                          {code && code !== '-' && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-slate-100 text-[#0D5C46]">
                              Kode {code}
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-mono font-semibold text-slate-600 tabular-nums shrink-0">
                          {duty.startTime} - {duty.endTime}
                        </span>
                      </div>

                      <div>
                        <h5 className="text-sm font-bold text-[#0F172A]">
                          {duty.dayName}, {duty.date}
                        </h5>
                        <p className="text-xs text-slate-600 mt-0.5">
                          <strong className="text-[#0D5C46]">Sesi {duty.sessionNumber}</strong> • {duty.subject}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs gap-2">
                        <span className="text-slate-500 truncate">
                          {isSma ? 'SMA As Salaam' : 'SMP Al-Ittihadiyah'}
                        </span>
                        <span className="font-bold px-2.5 py-0.5 rounded-lg bg-emerald-50 text-[#0D5C46] border border-emerald-200 shrink-0">
                          {duty.roomName} ({duty.className})
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 5: PENGATURAN PANITIA UJIAN (KHUSUS ADMIN) */}
        {/* ========================================================================= */}
        {activeTab === 'committee' && accessInfo.isAdmin && (
          <div className="max-w-4xl mx-auto space-y-4">
            <div className="bg-[#0D5C46] text-white rounded-2xl p-4 sm:p-5 border border-[#094736] shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-white leading-snug">
                  Penetapan Panitia Ujian
                </h3>
                <p className="text-xs text-emerald-100 mt-0.5">
                  Tahun Ajaran {activeAcademicYear} • {committeeMembers.length} anggota terdaftar
                </p>
              </div>
              <button
                type="button"
                onClick={handleSaveCommittee}
                className="min-h-11 px-4 rounded-xl saga-btn-hero-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <Check className="w-4 h-4" />
                <span>Simpan Susunan Panitia</span>
              </button>
            </div>

            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 space-y-2 max-h-[62vh] overflow-y-auto">
              {teachers.map((t) => {
                const existing = committeeEditingList.find((c) => c.userId === t.id);
                const isChecked = !!existing;

                return (
                  <div
                    key={t.id}
                    className={`flex items-center justify-between gap-2 p-3 rounded-xl border transition-colors ${
                      isChecked ? 'bg-emerald-50/70 border-[#0D5C46]' : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <label className="flex items-center gap-3 cursor-pointer select-none min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setCommitteeEditingList((prev) => [
                              ...prev,
                              {
                                userId: t.id,
                                fullName: t.full_name || 'Guru',
                                npp: t.nip || t.npp || undefined,
                                role: 'ANGGOTA',
                              },
                            ]);
                          } else {
                            setCommitteeEditingList((prev) => prev.filter((c) => c.userId !== t.id));
                          }
                        }}
                        className="accent-[#0D5C46] w-4 h-4 shrink-0 cursor-pointer"
                      />
                      <div className="min-w-0">
                        <span className="text-xs sm:text-sm font-bold text-[#0F172A] block truncate">{t.full_name}</span>
                        <span className="text-[11px] text-slate-600 block truncate">
                          NPP: {t.nip || t.npp || '-'} • Mapel: {Array.isArray(t.teaching_assignment) ? t.teaching_assignment.join(', ') : (t.teaching_assignment || '-')}
                        </span>
                      </div>
                    </label>

                    {isChecked && (
                      <select
                        aria-label={`Jabatan panitia ${t.full_name}`}
                        value={existing.role}
                        onChange={(e) => {
                          const newRole = e.target.value as CommitteeRole;
                          setCommitteeEditingList((prev) =>
                            prev.map((c) => (c.userId === t.id ? { ...c, role: newRole } : c))
                          );
                        }}
                        className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0D5C46] shrink-0"
                      >
                        <option value="PENANGGUNG_JAWAB">Penanggung Jawab</option>
                        <option value="KETUA">Ketua Panitia</option>
                        <option value="SEKRETARIS">Sekretaris</option>
                        <option value="BENDAHARA">Bendahara</option>
                        <option value="ANGGOTA">Anggota Panitia</option>
                      </select>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Modal Konfirmasi Hapus Jadwal */}
      {isConfirmDeleteOpen && (
        <div className="fixed inset-0 z-110 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div className="text-center space-y-1.5">
              <h3 className="text-base font-bold text-slate-900">
                Hapus Seluruh Jadwal Ujian?
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Apakah Anda yakin ingin menghapus seluruh jadwal ujian mata pelajaran dan pembagian tugas pengawas untuk{' '}
                <span className="font-bold text-slate-800">
                  {scheduleData?.config.examTitle || scheduleData?.config.examType || formExamType} (TA {scheduleData?.config.academicYear || formAcademicYear})
                </span>?
                Tindakan ini akan mengosongkan data jadwal dari penyimpanan dan mengembalikan status ke formulir awal.
              </p>
            </div>
            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setIsConfirmDeleteOpen(false)}
                className="flex-1 min-h-11 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleDeleteSchedule}
                className="flex-1 min-h-11 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors shadow-md flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Ya, Hapus Jadwal</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DOKUMEN ADMINISTRASI UJIAN (CETAK A4 / WORD / EXCEL) */}
      {showAdministrativeDocsModal && scheduleData && (
        <ExamAdministrativeDocsModal
          isOpen={showAdministrativeDocsModal}
          onClose={() => setShowAdministrativeDocsModal(false)}
          matrix={invigilationMatrix}
          scheduleData={scheduleData}
          committeeMembers={committeeMembers}
          initialDocType={adminDocInitialTab}
          officialSignatoryOptions={officialSignatoryOptions}
        />
      )}

      {/* MODAL PERGANTIAN & TUKAR JADWAL PENGAWAS (ADMIN) */}
      {isSwapModalOpen && scheduleData && (
        <ExamProctorSwapModal
          isOpen={isSwapModalOpen}
          onClose={() => {
            setIsSwapModalOpen(false);
            setSwapInitialSlotId(undefined);
          }}
          scheduleData={scheduleData}
          otherScheduleData={otherScheduleData}
          allTeachers={teachers}
          currentAdminName={currentUser?.full_name || 'Admin Kurikulum'}
          initialSelectedSlotId={swapInitialSlotId}
          onSwapSuccess={(updatedPrimary, updatedOther) => {
            setScheduleData(updatedPrimary);
            const primaryLvl = updatedPrimary.educationLevel || updatedPrimary.config?.educationLevel || selectedLevel;
            if (primaryLvl === 'SMA') {
              smaScheduleRef.current = updatedPrimary;
              setSmaScheduleData(updatedPrimary);
            } else {
              smpScheduleRef.current = updatedPrimary;
              setSmpScheduleData(updatedPrimary);
            }
            if (updatedOther) {
              setOtherScheduleData(updatedOther);
              const otherLvl = updatedOther.educationLevel || updatedOther.config?.educationLevel || (primaryLvl === 'SMA' ? 'SMP' : 'SMA');
              if (otherLvl === 'SMA') {
                smaScheduleRef.current = updatedOther;
                setSmaScheduleData(updatedOther);
              } else {
                smpScheduleRef.current = updatedOther;
                setSmpScheduleData(updatedOther);
              }
            }
            setToast({
              type: 'success',
              text: 'Pergantian jadwal pengawas berhasil disimpan dan disinkronkan.',
            });
          }}
        />
      )}

      {/* MODAL PERGANTIAN & TUKAR MAPEL UJIAN (ADMIN) */}
      {isSubjectSwapModalOpen && scheduleData && (
        <ExamSubjectSwapModal
          isOpen={isSubjectSwapModalOpen}
          onClose={() => {
            setIsSubjectSwapModalOpen(false);
            setSubjectSwapInitialSlot(undefined);
          }}
          scheduleData={scheduleData}
          currentAdminName={currentUser?.full_name || 'Admin Kurikulum'}
          initialSelectedSlot={subjectSwapInitialSlot}
          onSuccess={(updated) => {
            setScheduleData(updated);
            const updatedLvl = updated.educationLevel || updated.config?.educationLevel || selectedLevel;
            if (updatedLvl === 'SMA') {
              smaScheduleRef.current = updated;
              setSmaScheduleData(updated);
            } else {
              smpScheduleRef.current = updated;
              setSmpScheduleData(updated);
            }
            setToast({
              type: 'success',
              text: 'Perubahan mata pelajaran ujian berhasil diperbarui dan disinkronkan ke seluruh jadwal & pengawas.',
            });
          }}
        />
      )}

      {/* MODAL PENGATURAN PERIODE UJIAN & KEPANITIAAN (TOGGLE & AUTO EXPIRE) */}
      {accessInfo.canManage && (accessInfo.isAdmin || accessInfo.isCommittee) && (
        <ExamPeriodSettingsModal
          isOpen={isPeriodModalOpen}
          onClose={() => setIsPeriodModalOpen(false)}
          academicYear={activeAcademicYear}
          userRole={currentUser?.role}
          isAuthorized={accessInfo.canManage && (accessInfo.isAdmin || accessInfo.isCommittee)}
          onSettingsSaved={(_newSettings, newStatus) => {
            setPeriodStatus(newStatus);
            setToast({
              type: 'success',
              text: `Status masa ujian berhasil diperbarui: ${newStatus.isActive ? 'Aktif' : 'Usai / Nonaktif'}`,
            });
          }}
        />
      )}
    </div>,
    document.body
  );
};
