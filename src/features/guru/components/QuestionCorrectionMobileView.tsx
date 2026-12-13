import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  ArrowLeft,
  X,
  Layers,
  ClipboardList,
  TrendingUp,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  Clock,
  FileSpreadsheet,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Save,
  RotateCcw,
  RefreshCw,
  Edit3,
  User,
  Trash2,
  Upload,
  Calculator,
  FlaskConical,
  Globe,
  Languages,
  Cpu,
  Palette,
  BookOpen,
  BookText,
  BookMarked,
  Scale,
  ScrollText,
  HeartHandshake,
  Dna,
  Activity,
  Receipt,
  Moon,
  RotateCcw as ResetIcon,
  Calendar,
  Key,
} from 'lucide-react';
import type {
  ExamSessionRecord,
  GradedStudentScoreRecord,
  StudentItem,
} from '../../../types/database.types';
import {
  getScoreLabel,
  isAnswerKeyMatch,
  resolveSessionExamFormat,
  resolveEffectiveEssayCount,
} from '../../../utils/scoring.utils';
import { CorrectionKeyboardPad } from './CorrectionKeyboardPad';
import type { KeyboardPadMode } from '../../../utils/exam-keyboard.utils';
import {
  ALL_EXAM_SUBJECTS,
  isSameSubject,
} from '../../../config/school-subjects.config';
import { resolveSessionAcademicYear, resolveSessionExamType } from '../../../utils/academic-year.utils';
import {
  buildSubjectProgressCards,
  computeOverallCorrectionSummary,
  computeSessionGradingProgress,
  type CorrectionProgressStatus,
  type SubjectProgressCardItem,
} from '../../../utils/exam-progress.utils';

export interface QuestionCorrectionMobileViewProps {
  activeTab: 'sessions' | 'grading' | 'recap' | 'grademaster_web';
  setActiveTab: (tab: 'sessions' | 'grading' | 'recap' | 'grademaster_web') => void;
  sessions: ExamSessionRecord[];
  activeSession: ExamSessionRecord | null;
  onSelectSession: (session: ExamSessionRecord) => void;
  onClose: () => void;
  viewMode: 'DESKTOP' | 'MOBILE';
  setViewMode: (mode: 'DESKTOP' | 'MOBILE') => void;

  // Search & Filters
  sessionSearchQuery: string;
  setSessionSearchQuery: (q: string) => void;
  sessionClassFilter: string;
  setSessionClassFilter: (cls: string) => void;
  availableClasses: string[];
  sessionsForSubjectGrid?: ExamSessionRecord[];
  allSessionsCount?: number;
  sessionYearFilter?: string;
  setSessionYearFilter?: (yr: string) => void;
  availableAcademicYears?: string[];
  sessionSemesterFilter?: 'ALL' | 'Ganjil' | 'Genap';
  setSessionSemesterFilter?: (sem: 'ALL' | 'Ganjil' | 'Genap') => void;
  sessionExamTypeFilter?: string;
  setSessionExamTypeFilter?: (et: string) => void;
  availableExamTypes?: string[];
  sessionSubjectFilter?: string;
  setSessionSubjectFilter?: (sub: string) => void;
  onResetAllFilters?: () => void;
  userTeachingSubject?: string;

  // Grading Data
  classStudents: StudentItem[];
  allClassStudents: { id: string; name: string }[];
  gradedStudents: GradedStudentScoreRecord[];
  selectedStudentName: string;
  selectedStudentUserId: string;
  onSelectStudent: (name: string, studentUserId?: string) => void;
  userAnswers: Record<number, string>;
  onAnswerSelect: (questionNum: number, opt: string) => void;
  activeQuestionNum?: number;
  onSetActiveQuestionNum?: (qNum: number) => void;
  onKeypadSelect?: (opt: string) => void;
  onKeypadBackspace?: () => void;
  keypadMode?: KeyboardPadMode;
  onSetKeypadMode?: (mode: KeyboardPadMode) => void;
  activeEssayNum?: number;
  onSetActiveEssayNum?: (num: number) => void;
  onSelectEssayScore?: (score: number) => void;
  onEssayBackspace?: () => void;
  isKeyboardPadOpen?: boolean;
  onToggleKeyboardPad?: () => void;
  flashPressedKey?: string | null;
  essayScores: number[];
  setEssayScores: React.Dispatch<React.SetStateAction<number[]>>;
  manualScore: number | null;
  onManualScoreChange: (val: string) => void;
  onCancelManualScore: () => void;
  calculation: {
    score: number;
    essayScore: number;
    finalScore: number;
    correct: number;
    wrong: number;
    unanswered: number;
    csi: number;
    lps: number;
  } | null;
  effectiveFinalScore: number;
  availableOptions: string[];

  // Actions
  onSaveStudent: () => Promise<void>;
  onDeleteGradedStudent?: (studentId: string) => void;
  onEditStudentScoreFromRecap: (student: GradedStudentScoreRecord) => void;
  onSyncToGradeMaster: () => Promise<void>;
  isSyncingGradeMaster: boolean;
  onOpenCreateSession: () => void;
  onOpenEditSessionModal: (session: ExamSessionRecord) => void;
  onOpenKeyEditorModal: (session: ExamSessionRecord) => void;
  onOpenAiCreator: () => void;
  onOpenUniversalExcel?: () => void;
  onOpenDownloadFormat: () => void;
  onOpenBulkSync?: () => void;

  // Quick grading helpers
  onAutoPg100?: () => void;
  onResetGrading: () => void;

  sessionGradedCountMap?: Record<string, number>;
  classRosterCountMap?: Record<string, number>;
  isLoadingProgress?: boolean;
  onRefreshSessions?: () => void;

  isReadOnly?: boolean;
  toastMessage?: { text: string; type: 'success' | 'error' } | null;
}

function getProgressStatusMeta(status: CorrectionProgressStatus) {
  if (status === 'DONE') {
    return {
      label: 'Selesai',
      pillClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      barClass: 'bg-[#0D5C46]',
      strokeColor: '#0D5C46',
    };
  }
  if (status === 'IN_PROGRESS' || status === 'GRADED_NO_TARGET') {
    return {
      label: status === 'GRADED_NO_TARGET' ? 'Ada Nilai' : 'Berjalan',
      pillClass: 'bg-amber-50 text-amber-800 border-amber-200',
      barClass: 'bg-amber-500',
      strokeColor: '#D97706',
    };
  }
  return {
    label: 'Belum Dinilai',
    pillClass: 'bg-slate-100 text-slate-600 border-slate-200',
    barClass: 'bg-slate-300',
    strokeColor: '#94A3B8',
  };
}

const ProgressDonutRing: React.FC<{
  percentage: number;
  size?: number;
  strokeWidth?: number;
  strokeColor?: string;
  trackColor?: string;
  labelClassName?: string;
}> = ({
  percentage,
  size = 44,
  strokeWidth = 4.5,
  strokeColor = '#0D5C46',
  trackColor = '#E2E8F0',
  labelClassName = 'text-[10px] font-black text-slate-800',
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      aria-label={`Progres ${clamped} persen`}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-all duration-300"
        />
      </svg>
      <span className={`absolute tabular-nums leading-none ${labelClassName}`}>{clamped}%</span>
    </div>
  );
};

function renderMobileSubjectIcon(shortCode: string, subjectName: string) {
  const key = `${shortCode} ${subjectName}`.toLowerCase();
  if (key.includes('pai') || key.includes('agama islam')) return <Moon className="w-5 h-5" />;
  if (key.includes('hadits') || key.includes('hadist')) return <ScrollText className="w-5 h-5" />;
  if (key.includes('btq') || key.includes("qur'an") || key.includes('quran')) return <BookMarked className="w-5 h-5" />;
  if (key.includes('arab') || key.includes('inggris')) return <Languages className="w-5 h-5" />;
  if (key.includes('indonesia')) return <BookText className="w-5 h-5" />;
  if (key.includes('mtk') || key.includes('matematika')) return <Calculator className="w-5 h-5" />;
  if (key.includes('ipa') || key.includes('pengetahuan alam')) return <FlaskConical className="w-5 h-5" />;
  if (key.includes('biologi')) return <Dna className="w-5 h-5" />;
  if (key.includes('ips') || key.includes('sosial')) return <Globe className="w-5 h-5" />;
  if (key.includes('pancasila') || key.includes('ppkn') || shortCode.toLowerCase() === 'pp') return <Scale className="w-5 h-5" />;
  if (key.includes('informatika') || key.includes('tik')) return <Cpu className="w-5 h-5" />;
  if (key.includes('sbpk') || key.includes('seni')) return <Palette className="w-5 h-5" />;
  if (key.includes('bk') || key.includes('konseling')) return <HeartHandshake className="w-5 h-5" />;
  if (key.includes('akuntansi')) return <Receipt className="w-5 h-5" />;
  if (key.includes('ekonomi')) return <TrendingUp className="w-5 h-5" />;
  if (key.includes('pjok') || key.includes('penjas')) return <Activity className="w-5 h-5" />;
  return <BookOpen className="w-5 h-5" />;
}

function getSubjectIconColors(category: string): string {
  if (category === 'Keagamaan') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (category === 'Muatan Lokal') return 'bg-sky-50 text-sky-700 border-sky-200';
  return 'bg-teal-50 text-teal-700 border-teal-200';
}

export const QuestionCorrectionMobileView: React.FC<QuestionCorrectionMobileViewProps> = ({
  activeTab,
  setActiveTab,
  sessions,
  activeSession,
  onSelectSession,
  onClose,
  viewMode,
  setViewMode,
  sessionSearchQuery,
  setSessionSearchQuery,
  sessionClassFilter,
  setSessionClassFilter,
  availableClasses,
  sessionsForSubjectGrid,
  allSessionsCount,
  sessionYearFilter = 'ALL',
  setSessionYearFilter,
  availableAcademicYears = ['2026/2027', '2025/2026'],
  sessionSemesterFilter = 'ALL',
  setSessionSemesterFilter,
  sessionExamTypeFilter = 'ALL',
  setSessionExamTypeFilter,
  availableExamTypes = ['ASAS', 'ASTS', 'ASAJ', 'PTS / UTS', 'PAS / UAS', 'Harian', 'Simulasi'],
  sessionSubjectFilter = 'ALL',
  setSessionSubjectFilter,
  onResetAllFilters,
  userTeachingSubject = '',
  allClassStudents,
  gradedStudents,
  selectedStudentName,
  selectedStudentUserId,
  onSelectStudent,
  userAnswers,
  onAnswerSelect,
  activeQuestionNum = 1,
  onSetActiveQuestionNum,
  onKeypadSelect,
  onKeypadBackspace,
  keypadMode = 'PG',
  onSetKeypadMode,
  activeEssayNum = 1,
  onSetActiveEssayNum,
  onSelectEssayScore,
  onEssayBackspace,
  isKeyboardPadOpen = true,
  onToggleKeyboardPad,
  flashPressedKey = null,
  essayScores,
  setEssayScores,
  manualScore,
  onManualScoreChange,
  onCancelManualScore,
  calculation,
  effectiveFinalScore,
  availableOptions,
  onSaveStudent,
  onDeleteGradedStudent,
  onEditStudentScoreFromRecap,
  onSyncToGradeMaster,
  isSyncingGradeMaster,
  onOpenCreateSession,
  onOpenEditSessionModal,
  onOpenKeyEditorModal,
  onOpenAiCreator,
  onOpenUniversalExcel,
  onOpenDownloadFormat,
  onOpenBulkSync,
  onAutoPg100,
  onResetGrading,
  sessionGradedCountMap = {},
  classRosterCountMap = {},
  isLoadingProgress = false,
  onRefreshSessions,
  isReadOnly = false,
  toastMessage,
}) => {
  // Mobile Student Picker Bottom Sheet Modal State
  const [isStudentPickerOpen, setIsStudentPickerOpen] = useState(false);
  const [studentPickerSearch, setStudentPickerSearch] = useState('');
  const [recapSearch, setRecapSearch] = useState('');
  const [recapFilter, setRecapFilter] = useState<'ALL' | 'PASSED' | 'REMEDIAL'>('ALL');
  const [subjectProgressFilter, setSubjectProgressFilter] = useState<'ALL' | 'PENDING' | 'DONE'>('ALL');
  const [isSaving, setIsSaving] = useState(false);
  const [isManualOverrideOpen, setIsManualOverrideOpen] = useState(false);
  const [showAllSessionsList, setShowAllSessionsList] = useState(false);
  const [localKeyboardOpen, setLocalKeyboardOpen] = useState(true);
  const questionRowRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const essayRowRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const effectiveKeyboardOpen = onToggleKeyboardPad ? isKeyboardPadOpen : localKeyboardOpen;
  const handleTogglePad = () => {
    if (onToggleKeyboardPad) onToggleKeyboardPad();
    else setLocalKeyboardOpen((prev) => !prev);
  };

  useEffect(() => {
    if (activeTab !== 'grading' || !activeSession || keypadMode !== 'PG') return;
    const row = questionRowRefs.current.get(activeQuestionNum);
    if (row) {
      row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeTab, activeSession, keypadMode, activeQuestionNum]);

  useEffect(() => {
    if (activeTab !== 'grading' || !activeSession || keypadMode !== 'ESSAY') return;
    const essayRow = essayRowRefs.current.get(activeEssayNum);
    if (essayRow) {
      essayRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeTab, activeSession, keypadMode, activeEssayNum]);

  // Subject progress cards built from sessions matching active filters + real graded counts
  const subjectGridSource = sessionsForSubjectGrid ?? sessions;
  const mobileSubjectCards = useMemo<SubjectProgressCardItem[]>(
    () =>
      buildSubjectProgressCards(
        subjectGridSource,
        sessionGradedCountMap,
        classRosterCountMap,
        userTeachingSubject
      ),
    [subjectGridSource, sessionGradedCountMap, classRosterCountMap, userTeachingSubject]
  );

  const overallProgress = useMemo(
    () => computeOverallCorrectionSummary(mobileSubjectCards),
    [mobileSubjectCards]
  );

  const filteredSubjectCards = useMemo(() => {
    if (subjectProgressFilter === 'DONE') {
      return mobileSubjectCards.filter((c) => c.status === 'DONE');
    }
    if (subjectProgressFilter === 'PENDING') {
      return mobileSubjectCards.filter((c) => c.status !== 'DONE');
    }
    return mobileSubjectCards;
  }, [mobileSubjectCards, subjectProgressFilter]);

  const hasActiveCriteriaFilter =
    sessionClassFilter !== 'ALL' ||
    sessionYearFilter !== 'ALL' ||
    sessionSemesterFilter !== 'ALL' ||
    sessionExamTypeFilter !== 'ALL' ||
    Boolean(sessionSearchQuery.trim());

  const isSubjectSelected = sessionSubjectFilter !== 'ALL';
  const showSessionListView = isSubjectSelected || showAllSessionsList || Boolean(sessionSearchQuery.trim());
  const selectedSubjectMeta = useMemo(() => {
    if (!isSubjectSelected) return null;
    const found = ALL_EXAM_SUBJECTS.find(
      (s) => isSameSubject(s.name, sessionSubjectFilter) || isSameSubject(s.label, sessionSubjectFilter)
    );
    return {
      shortCode: found ? found.code : sessionSubjectFilter,
      displayName: found ? found.name : sessionSubjectFilter,
      category: found ? found.category : 'Umum / Wajib',
    };
  }, [isSubjectSelected, sessionSubjectFilter]);

  // Student navigator helpers
  const currentStudentIndex = useMemo(() => {
    if (!selectedStudentName) return -1;
    return allClassStudents.findIndex(
      (s) =>
        (selectedStudentUserId && s.id === selectedStudentUserId) ||
        s.name.toLowerCase().trim() === selectedStudentName.toLowerCase().trim()
    );
  }, [allClassStudents, selectedStudentName, selectedStudentUserId]);

  const hasPrevStudent = currentStudentIndex > 0;
  const hasNextStudent = currentStudentIndex >= 0 && currentStudentIndex < allClassStudents.length - 1;

  const handlePrevStudent = () => {
    if (hasPrevStudent) {
      const prev = allClassStudents[currentStudentIndex - 1];
      onSelectStudent(prev.name, prev.id);
    }
  };

  const handleNextStudent = () => {
    if (hasNextStudent) {
      const next = allClassStudents[currentStudentIndex + 1];
      onSelectStudent(next.name, next.id);
    }
  };

  // Check if current selected student is already graded
  const currentGradedRecord = useMemo(() => {
    if (!selectedStudentName) return null;
    return (
      gradedStudents.find(
        (g) =>
          (selectedStudentUserId && (g.student_user_id === selectedStudentUserId || g.id === selectedStudentUserId)) ||
          g.name.toLowerCase().trim() === selectedStudentName.toLowerCase().trim()
      ) || null
    );
  }, [gradedStudents, selectedStudentName, selectedStudentUserId]);

  // Filtered students for picker
  const filteredPickerStudents = useMemo(() => {
    if (!studentPickerSearch.trim()) return allClassStudents;
    const low = studentPickerSearch.toLowerCase().trim();
    return allClassStudents.filter((s) => s.name.toLowerCase().includes(low));
  }, [allClassStudents, studentPickerSearch]);

  // Filtered recap list
  const filteredRecapStudents = useMemo(() => {
    return gradedStudents.filter((st) => {
      const matchSearch =
        !recapSearch.trim() || st.name.toLowerCase().includes(recapSearch.toLowerCase().trim());
      const kkm = activeSession?.kkm || 75;
      const isPassed = Number(st.final_score) >= kkm;
      if (recapFilter === 'PASSED') return matchSearch && isPassed;
      if (recapFilter === 'REMEDIAL') return matchSearch && !isPassed;
      return matchSearch;
    });
  }, [gradedStudents, recapSearch, recapFilter, activeSession?.kkm]);

  // Recap statistics
  const recapStats = useMemo(() => {
    if (gradedStudents.length === 0) {
      return { avg: 0, highest: 0, lowest: 0, passedCount: 0, remedialCount: 0 };
    }
    const scores = gradedStudents.map((s) => Number(s.final_score) || 0);
    const sum = scores.reduce((a, b) => a + b, 0);
    const avg = Math.round((sum / scores.length) * 10) / 10;
    const highest = Math.max(...scores);
    const lowest = Math.min(...scores);
    const kkm = activeSession?.kkm || 75;
    const passedCount = scores.filter((s) => s >= kkm).length;
    const remedialCount = scores.length - passedCount;
    return { avg, highest, lowest, passedCount, remedialCount };
  }, [gradedStudents, activeSession?.kkm]);

  // Handle Save with loading
  const handleSaveWrapper = async () => {
    setIsSaving(true);
    try {
      await onSaveStudent();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-100 w-full h-dvh bg-[#F8FAFC] flex flex-col overflow-hidden font-sans select-none sm:select-auto">
      {/* ── TOAST NOTIFICATION ────────────────────────────────────────── */}
      {toastMessage && (
        <div
          className={`fixed top-4 left-4 right-4 z-110 px-4 py-2.5 rounded-2xl shadow-xl text-xs font-bold flex items-center gap-2 border animate-bounce ${
            toastMessage.type === 'success'
              ? 'bg-emerald-500 text-white border-emerald-400'
              : 'bg-rose-500 text-white border-rose-400'
          }`}
        >
          {toastMessage.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-white" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-white" />
          )}
          <span className="truncate">{toastMessage.text}</span>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* ZONE 1: STICKY MOBILE HEADER (h-14 / 56px)                          */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <header className="h-14 bg-[#023246] text-white px-3 flex items-center justify-between shrink-0 shadow-md border-b border-teal-900/40 z-30 pt-[env(safe-area-inset-top)]">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 text-white flex items-center justify-center transition-all cursor-pointer border border-white/10 shrink-0"
            title="Kembali ke Dashboard"
            aria-label="Kembali"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="min-w-0">
            <h1 className="font-extrabold text-xs sm:text-sm tracking-tight truncate leading-tight flex items-center gap-1.5">
              <span>Koreksi &amp; Nilai</span>
              <span className="px-1.5 py-0.2 rounded-full bg-teal-400/20 text-teal-200 text-[9px] font-black uppercase">
                HP
              </span>
            </h1>
            <p className="text-[10px] text-cyan-100/75 truncate mt-0.5">
              {activeSession
                ? `${activeSession.subject} • Kelas ${activeSession.class_name}`
                : 'Pilih Sesi Ujian'}
            </p>
          </div>
        </div>

        {/* View Mode Switcher [ 💻 Desktop ] [ 📱 Mobile ] & Close */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center bg-white/10 p-0.5 rounded-xl border border-white/15">
            <button
              type="button"
              onClick={() => setViewMode('MOBILE')}
              className={`px-2 py-1 rounded-lg text-[10px] font-black flex items-center gap-1 transition-all cursor-pointer ${
                viewMode === 'MOBILE'
                  ? 'bg-teal-400 text-slate-950 shadow-xs'
                  : 'text-white/70 hover:text-white'
              }`}
              title="Mode Mobile (Layar Sentuh HP & Infinix Note 8)"
            >
              <span>📱 HP</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('DESKTOP')}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-black flex items-center gap-1 transition-all cursor-pointer ${
                viewMode === 'DESKTOP'
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-white/70 hover:text-white'
              }`}
              title="Mode Desktop (Layar Lebar & Tabel Lengkap)"
            >
              <span>💻 PC</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-xl text-white/80 active:bg-white/15 flex items-center justify-center transition-all cursor-pointer shrink-0"
            title="Tutup"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* ZONE 2: SCROLLABLE WORKSPACE (flex-1)                              */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <main className="flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4 bg-[#F1F5F9] custom-scrollbar space-y-3.5 pb-20">
        {/* ── TAB 1: SESSIONS LIST (MOBILE) ─────────────────────────────── */}
        {activeTab === 'sessions' && (
          <div className="space-y-3.5 max-w-lg mx-auto w-full">
            {/* Quick Actions Header */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenCreateSession}
                className="flex-1 h-11 px-3.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition-all active:scale-98"
              >
                <Plus className="w-4 h-4" />
                <span>Buat Sesi Ujian</span>
              </button>
              <button
                type="button"
                onClick={onOpenAiCreator}
                className="h-11 px-3.5 rounded-xl bg-linear-to-r from-[#023246] to-[#18536B] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                title="Pembuat Soal &amp; Kisi-Kisi AI"
              >
                <Sparkles className="w-4 h-4 text-teal-300" />
                <span className="hidden xs:inline">Buat Soal</span> AI
              </button>
              {typeof onOpenUniversalExcel === 'function' && (
                <button
                  type="button"
                  onClick={onOpenUniversalExcel}
                  className="h-11 px-3 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center gap-1 shadow-2xs cursor-pointer"
                  title="Import Nilai dari Berkas Excel"
                >
                  <Upload className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="hidden xs:inline">Excel</span>
                </button>
              )}
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={sessionSearchQuery}
                onChange={(e) => setSessionSearchQuery(e.target.value)}
                placeholder="Cari mapel, kelas, atau nama ujian..."
                className="w-full h-11 bg-white border border-slate-200 rounded-xl pl-10 pr-9 text-base sm:text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              {sessionSearchQuery && (
                <button
                  type="button"
                  onClick={() => setSessionSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center text-xs font-bold"
                  aria-label="Hapus pencarian"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Mobile Filter Controls: Jenis Ujian (ASTS/ASAS) + Kelas + Tahun Ajaran + Semester */}
            <div className="bg-white border border-slate-200 rounded-2xl p-3 space-y-2.5 shadow-2xs">
              {/* Baris 1: Quick Filter Jenis Ujian (ASAS, ASTS, PTS, PAS, Harian) */}
              {typeof setSessionExamTypeFilter === 'function' && (
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1.5">
                    Jenis Ujian
                  </span>
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    <button
                      type="button"
                      onClick={() => setSessionExamTypeFilter('ALL')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 min-h-9 transition-all cursor-pointer ${
                        sessionExamTypeFilter === 'ALL'
                          ? 'bg-[#023246] text-white shadow-2xs'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      Semua
                    </button>
                    {availableExamTypes.map((et) => (
                      <button
                        key={et}
                        type="button"
                        onClick={() => setSessionExamTypeFilter(sessionExamTypeFilter === et ? 'ALL' : et)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 min-h-9 transition-all cursor-pointer ${
                          sessionExamTypeFilter === et
                            ? 'bg-teal-600 text-white shadow-2xs'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {et}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Baris 2: Filter Kelas, Tahun Ajaran, Semester */}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                    Kelas
                  </label>
                  <select
                    value={sessionClassFilter}
                    onChange={(e) => setSessionClassFilter(e.target.value)}
                    aria-label="Filter Kelas"
                    className="w-full h-11 bg-slate-50 border border-slate-200 rounded-xl px-2 text-sm sm:text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    <option value="ALL">Semua</option>
                    {availableClasses.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls === 'SMA' ? 'SMA' : `Kls ${cls}`}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                    Tahun
                  </label>
                  <select
                    value={sessionYearFilter}
                    onChange={(e) => setSessionYearFilter?.(e.target.value)}
                    aria-label="Filter Tahun Ajaran"
                    className="w-full h-11 bg-slate-50 border border-slate-200 rounded-xl px-2 text-sm sm:text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    <option value="ALL">Semua TA</option>
                    {availableAcademicYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                    Semester
                  </label>
                  <select
                    value={sessionSemesterFilter}
                    onChange={(e) => setSessionSemesterFilter?.(e.target.value as 'ALL' | 'Ganjil' | 'Genap')}
                    aria-label="Filter Semester"
                    className="w-full h-11 bg-slate-50 border border-slate-200 rounded-xl px-2 text-sm sm:text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    <option value="ALL">Semua</option>
                    <option value="Ganjil">Ganjil</option>
                    <option value="Genap">Genap</option>
                  </select>
                </div>
              </div>

              {/* Active Filters Strip */}
              {(hasActiveCriteriaFilter || isSubjectSelected) && (
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                  <span className="text-[11px] font-semibold text-teal-800 truncate">
                    {isSubjectSelected
                      ? `${sessions.length} sesi cocok filter`
                      : `${mobileSubjectCards.length} mapel (${subjectGridSource.length} sesi)`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAllSessionsList(false);
                      if (onResetAllFilters) {
                        onResetAllFilters();
                      } else {
                        setSessionClassFilter('ALL');
                        setSessionSearchQuery('');
                        setSessionYearFilter?.('ALL');
                        setSessionSemesterFilter?.('ALL');
                        setSessionExamTypeFilter?.('ALL');
                        setSessionSubjectFilter?.('ALL');
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1 shrink-0"
                  >
                    <ResetIcon className="w-3 h-3" />
                    <span>Reset Filter</span>
                  </button>
                </div>
              )}
            </div>

            {/* Cloud Bulk Sync Banner (if provided) */}
            {typeof onOpenBulkSync === 'function' && (
              <div className="p-3 bg-teal-50 border border-teal-200 rounded-2xl flex items-center justify-between gap-2 shadow-2xs">
                <div className="flex items-center gap-2 min-w-0">
                  <RefreshCw className="w-4 h-4 text-teal-700 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-teal-900 truncate">Sinkronisasi Cloud Massal</p>
                    <p className="text-[10px] text-teal-700 truncate">Kirim seluruh nilai ke GradeMaster OS</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenBulkSync}
                  className="px-3 py-1.5 rounded-xl bg-teal-700 text-white text-[11px] font-black shrink-0 cursor-pointer shadow-xs active:scale-95"
                >
                  Sinkron Semua
                </button>
              </div>
            )}

            {/* ── LANDING: PROGRES KOREKSI PER MAPEL (VISUAL + STATUS PER KELAS) ── */}
            {!showSessionListView ? (
              <div className="space-y-3">
                {/* 1. Overall Progress Overview Strip (SVG Donut + Segmented Bar) */}
                {mobileSubjectCards.length > 0 && (
                  <section
                    aria-label="Ringkasan progres koreksi mapel"
                    className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <ProgressDonutRing
                          percentage={overallProgress.overallPercentage}
                          size={52}
                          strokeWidth={5}
                          strokeColor={overallProgress.overallPercentage >= 100 ? '#0D5C46' : '#023246'}
                          labelClassName="text-xs font-black text-[#023246]"
                        />
                        <div className="min-w-0">
                          <h2 className="text-sm font-black text-slate-900 leading-tight truncate">
                            Progres Penilaian Mapel
                          </h2>
                          <p className="text-[11px] font-medium text-slate-600 mt-0.5 tabular-nums">
                            {overallProgress.totalExpected > 0
                              ? `${overallProgress.totalGraded} / ${overallProgress.totalExpected} siswa dinilai`
                              : `${overallProgress.totalGraded} siswa sudah dinilai`}
                            {' • '}
                            {overallProgress.completedSessions}/{overallProgress.totalSessions} sesi tuntas
                          </p>
                        </div>
                      </div>

                      {typeof onRefreshSessions === 'function' && (
                        <button
                          type="button"
                          onClick={onRefreshSessions}
                          disabled={isLoadingProgress}
                          aria-label="Muat ulang progres koreksi"
                          className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100 active:scale-95 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className={`w-4 h-4 ${isLoadingProgress ? 'animate-spin' : ''}`} />
                        </button>
                      )}
                    </div>

                    {overallProgress.totalSubjects > 0 && (
                      <div className="space-y-1.5">
                        <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden flex">
                          {overallProgress.doneSubjects > 0 && (
                            <div
                              style={{
                                width: `${(overallProgress.doneSubjects / overallProgress.totalSubjects) * 100}%`,
                              }}
                              className="h-full bg-[#0D5C46] transition-all duration-300"
                            />
                          )}
                          {overallProgress.inProgressSubjects > 0 && (
                            <div
                              style={{
                                width: `${(overallProgress.inProgressSubjects / overallProgress.totalSubjects) * 100}%`,
                              }}
                              className="h-full bg-amber-500 transition-all duration-300"
                            />
                          )}
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 tabular-nums">
                          <span className="inline-flex items-center gap-1 text-emerald-800">
                            <span className="w-2 h-2 rounded-full bg-[#0D5C46]" aria-hidden="true" />
                            Selesai: {overallProgress.doneSubjects}
                          </span>
                          <span className="inline-flex items-center gap-1 text-amber-800">
                            <span className="w-2 h-2 rounded-full bg-amber-500" aria-hidden="true" />
                            Berjalan: {overallProgress.inProgressSubjects}
                          </span>
                          <span className="inline-flex items-center gap-1 text-slate-600">
                            <span className="w-2 h-2 rounded-full bg-slate-300" aria-hidden="true" />
                            Belum: {overallProgress.notStartedSubjects}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-100">
                      {(
                        [
                          { key: 'ALL', label: `Semua (${mobileSubjectCards.length})` },
                          {
                            key: 'PENDING',
                            label: `Belum (${overallProgress.inProgressSubjects + overallProgress.notStartedSubjects})`,
                          },
                          { key: 'DONE', label: `Selesai (${overallProgress.doneSubjects})` },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setSubjectProgressFilter(tab.key)}
                          className={`min-h-9 px-2 rounded-xl text-[11px] font-bold transition-colors cursor-pointer truncate ${
                            subjectProgressFilter === tab.key
                              ? 'bg-[#023246] text-white'
                              : 'bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {mobileSubjectCards.length === 0 ? (
                  <div className="p-7 bg-white rounded-2xl border border-slate-200 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                      <BookOpen className="w-6 h-6" />
                    </div>
                    <h3 className="text-sm font-black text-slate-800">
                      {(allSessionsCount ?? 0) === 0
                        ? 'Belum Ada Sesi Ujian'
                        : 'Tidak Ada Mapel Sesuai Filter'}
                    </h3>
                    <p className="text-xs text-slate-500 max-w-xs mx-auto">
                      {(allSessionsCount ?? 0) === 0
                        ? 'Buat sesi ujian pertama Anda atau unggah file soal untuk mulai mengoreksi.'
                        : 'Coba ubah atau reset filter Jenis Ujian, Kelas, Tahun Ajaran, atau Semester.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {hasActiveCriteriaFilter && (
                        <button
                          type="button"
                          onClick={() => onResetAllFilters?.()}
                          className="h-11 px-4 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <ResetIcon className="w-3.5 h-3.5" />
                          <span>Reset Filter</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onOpenCreateSession}
                        className="h-11 px-4 rounded-xl bg-[#0D5C46] text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Buat Sesi Ujian</span>
                      </button>
                    </div>
                  </div>
                ) : filteredSubjectCards.length === 0 ? (
                  <div className="p-6 bg-white rounded-2xl border border-slate-200 text-center space-y-2.5">
                    <p className="text-xs font-bold text-slate-700">
                      {subjectProgressFilter === 'DONE'
                        ? 'Belum ada mapel yang tuntas dinilai 100%.'
                        : 'Semua mapel pada filter ini sudah selesai dinilai!'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setSubjectProgressFilter('ALL')}
                      className="h-10 px-4 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold cursor-pointer"
                    >
                      Lihat Semua Mapel
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="space-y-2.5">
                      {filteredSubjectCards.map((card) => {
                        const statusMeta = getProgressStatusMeta(card.status);
                        return (
                          <button
                            key={card.subjectKey}
                            type="button"
                            onClick={() => {
                              if (typeof setSessionSubjectFilter === 'function') {
                                setSessionSubjectFilter(card.subjectKey);
                              } else {
                                setShowAllSessionsList(true);
                              }
                            }}
                            className={`w-full bg-white rounded-2xl p-3.5 border text-left transition-colors active:scale-[0.995] space-y-2.5 cursor-pointer ${
                              card.isTeachingMatch
                                ? 'border-[#0D5C46] ring-1 ring-[#0D5C46]/20'
                                : 'border-slate-200 hover:border-teal-400'
                            }`}
                          >
                            {/* Row 1: Subject Identity + Status + Circular Progress Ring */}
                            <div className="flex items-center justify-between gap-2.5">
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <div
                                  className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${getSubjectIconColors(
                                    card.category
                                  )}`}
                                >
                                  {renderMobileSubjectIcon(card.shortCode, card.displayName)}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="text-sm font-black text-slate-900 truncate">
                                      {card.shortCode}
                                    </span>
                                    {card.isTeachingMatch && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[9px] font-black text-[#0D5C46] shrink-0">
                                        Mapel Anda
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] font-medium text-slate-600 truncate">
                                    {card.displayName} • {card.examTypesLabel || card.category}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold flex items-center gap-1 ${statusMeta.pillClass}`}
                                >
                                  {card.status === 'DONE' ? (
                                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  ) : card.status === 'IN_PROGRESS' || card.status === 'GRADED_NO_TARGET' ? (
                                    <Clock className="w-3 h-3 shrink-0" />
                                  ) : null}
                                  <span>{statusMeta.label}</span>
                                </span>

                                <ProgressDonutRing
                                  percentage={card.percentage}
                                  size={36}
                                  strokeWidth={3.5}
                                  strokeColor={statusMeta.strokeColor}
                                  labelClassName="text-[9px] font-black text-slate-800"
                                />
                              </div>
                            </div>

                            {/* Row 2: Visual Progress Bar + Student & Class Totals */}
                            <div className="space-y-1">
                              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  style={{ width: `${Math.max(card.gradedCount > 0 ? 4 : 0, card.percentage)}%` }}
                                  className={`h-full rounded-full transition-all duration-300 ${statusMeta.barClass}`}
                                />
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 font-medium tabular-nums">
                                <span className="truncate">
                                  {card.expectedCount > 0
                                    ? `${card.gradedCount} dari ${card.expectedCount} siswa dinilai`
                                    : card.gradedCount > 0
                                    ? `${card.gradedCount} siswa sudah dinilai`
                                    : `0 siswa dinilai (${card.sessionCount} kelas)`}
                                </span>
                                <span className="text-slate-700 font-bold shrink-0">
                                  {card.completedSessionCount}/{card.sessionCount} Kelas ✓
                                </span>
                              </div>
                            </div>

                            {/* Row 3: Per-Class Completion Matrix Pills */}
                            {card.classBreakdowns.length > 0 && (
                              <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-100">
                                {card.classBreakdowns.map((cls) => (
                                  <span
                                    key={cls.className}
                                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border tabular-nums inline-flex items-center gap-1 ${
                                      cls.status === 'DONE'
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                        : cls.status === 'IN_PROGRESS' || cls.status === 'GRADED_NO_TARGET'
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-slate-50 text-slate-500 border-slate-200'
                                    }`}
                                  >
                                    <span>Kls {cls.className}:</span>
                                    <span>
                                      {cls.status === 'DONE'
                                        ? `✓ ${cls.gradedCount}`
                                        : cls.expectedCount > 0
                                        ? `${cls.gradedCount}/${cls.expectedCount}`
                                        : cls.gradedCount > 0
                                        ? `${cls.gradedCount} nilai`
                                        : 'Belum'}
                                    </span>
                                  </span>
                                ))}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {subjectGridSource.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowAllSessionsList(true)}
                        className="w-full h-11 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:text-teal-700 hover:border-teal-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5 text-slate-500" />
                        <span>Tampilkan Semua Sesi Langsung ({subjectGridSource.length})</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            ) : (
              /* ── LEVEL 2: DAFTAR SESI KOREKSI SETELAH KLIK MAPEL / PENCARIAN ── */
              <div className="space-y-3">
                {/* Back to Subject Grid Header */}
                <div className="bg-white border border-teal-200 rounded-2xl p-3 flex items-center justify-between gap-2 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAllSessionsList(false);
                      setSessionSubjectFilter?.('ALL');
                    }}
                    className="h-10 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-95"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Pilih Mapel</span>
                  </button>

                  <div className="flex items-center gap-2 min-w-0 justify-end">
                    {selectedSubjectMeta && (
                      <div
                        className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${getSubjectIconColors(
                          selectedSubjectMeta.category
                        )}`}
                      >
                        {renderMobileSubjectIcon(
                          selectedSubjectMeta.shortCode,
                          selectedSubjectMeta.displayName
                        )}
                      </div>
                    )}
                    <div className="min-w-0 text-right">
                      <p className="text-xs font-black text-slate-900 truncate">
                        {selectedSubjectMeta ? selectedSubjectMeta.shortCode : 'Semua Sesi'}
                      </p>
                      <p className="text-[10px] font-semibold text-teal-700 truncate">
                        {sessions.length} Sesi Ditemukan
                      </p>
                    </div>
                  </div>
                </div>

                {sessions.length === 0 ? (
                  <div className="p-7 bg-white rounded-2xl border border-slate-200 text-center space-y-3 shadow-2xs">
                    <ClipboardList className="w-8 h-8 text-slate-400 mx-auto" />
                    <h3 className="text-sm font-black text-slate-800">
                      Tidak Ada Sesi Sesuai Filter
                    </h3>
                    <p className="text-xs text-slate-500 max-w-xs mx-auto">
                      Belum ada sesi pada kombinasi mapel &amp; filter yang dipilih.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowAllSessionsList(false);
                          setSessionSubjectFilter?.('ALL');
                        }}
                        className="h-10 px-4 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Kembali ke Mapel</span>
                      </button>
                      <button
                        type="button"
                        onClick={onOpenCreateSession}
                        className="h-10 px-4 rounded-xl bg-teal-600 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Buat Sesi Ujian</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {sessions.map((sess) => {
                      const isSelected = activeSession?.id === sess.id;
                      const keyCount = Array.isArray(sess.answer_key) ? sess.answer_key.length : 0;
                      const essayCount = resolveEffectiveEssayCount(sess.scoring_config, keyCount);
                      const sessFormat = resolveSessionExamFormat(sess.scoring_config, keyCount);
                      const resolvedYear = resolveSessionAcademicYear(
                        sess.academic_year,
                        sess.session_name,
                        sess.created_at
                      );
                      const resolvedType = resolveSessionExamType(sess.exam_type, sess.session_name);
                      const sessProgress = computeSessionGradingProgress(
                        sess,
                        sessionGradedCountMap,
                        classRosterCountMap
                      );
                      const sessStatusMeta = getProgressStatusMeta(sessProgress.status);

                      return (
                        <div
                          key={sess.id}
                          className={`bg-white rounded-2xl p-4 border transition-all shadow-2xs space-y-3 ${
                            isSelected ? 'border-[#0D5C46] ring-2 ring-[#0D5C46]/20' : 'border-slate-200'
                          }`}
                        >
                          {/* Top Badges & Grading Status */}
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-2 py-0.5 rounded-lg bg-teal-50 text-teal-800 border border-teal-200 text-[10px] font-black uppercase">
                                {sess.subject}
                              </span>
                              <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-800 border border-slate-200 text-[10px] font-black">
                                Kelas {sess.class_name}
                              </span>
                              <span className="px-2 py-0.5 rounded-lg bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-bold">
                                {resolvedType}
                              </span>
                            </div>

                            <span
                              className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 ${sessStatusMeta.pillClass}`}
                            >
                              {sessProgress.status === 'DONE' ? (
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                              ) : sessProgress.status === 'IN_PROGRESS' || sessProgress.status === 'GRADED_NO_TARGET' ? (
                                <Clock className="w-3 h-3 shrink-0" />
                              ) : null}
                              <span>{sessStatusMeta.label}</span>
                            </span>
                          </div>

                          {/* Title & Info */}
                          <div>
                            <h4 className="text-sm font-black text-slate-900 leading-snug">
                              {sess.session_name}
                            </h4>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 mt-1">
                              <span>
                                {sessFormat === 'ESSAY_ONLY' ? (
                                  <strong className="text-sky-800">100% Essay ({essayCount} Butir)</strong>
                                ) : (
                                  <>
                                    <strong className="text-slate-800">{keyCount} PG</strong>
                                    {sessFormat === 'PG_AND_ESSAY' ? ` + ${essayCount} Essay` : ' (PG Saja)'}
                                  </>
                                )}
                              </span>
                              <span aria-hidden="true">•</span>
                              <span>KKM {sess.kkm || 75}</span>
                              <span aria-hidden="true">•</span>
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-slate-400" />
                                {resolvedYear} ({sess.semester || 'Ganjil'})
                              </span>
                            </div>
                            <p className="text-[11px] font-semibold text-slate-700 mt-1 flex items-center gap-1.5">
                              <User className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="truncate">Guru: {sess.teacher || 'Belum ditentukan'}</span>
                            </p>
                          </div>

                          {/* Real Student Grading Progress Bar */}
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                              <span className="font-semibold text-slate-700">
                                {sessProgress.expectedCount > 0
                                  ? `${sessProgress.gradedCount} / ${sessProgress.expectedCount} siswa dinilai`
                                  : `${sessProgress.gradedCount} siswa sudah dinilai`}
                              </span>
                              <span className="font-black text-slate-900">
                                {sessProgress.expectedCount > 0
                                  ? `${sessProgress.percentage}%`
                                  : sessProgress.gradedCount > 0
                                  ? 'Tercatat'
                                  : '0%'}
                              </span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                style={{
                                  width: `${
                                    sessProgress.expectedCount > 0
                                      ? Math.max(sessProgress.gradedCount > 0 ? 4 : 0, sessProgress.percentage)
                                      : sessProgress.gradedCount > 0
                                      ? 100
                                      : 0
                                  }%`,
                                }}
                                className={`h-full rounded-full transition-all duration-300 ${sessStatusMeta.barClass}`}
                              />
                            </div>
                          </div>

                          {/* Card Action Buttons */}
                          <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100">
                            <button
                              type="button"
                              onClick={() => {
                                onSelectSession(sess);
                                setActiveTab('grading');
                              }}
                              className="h-11 rounded-xl bg-[#0D5C46] hover:bg-[#094333] active:scale-[0.98] text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition-all"
                            >
                              <ClipboardList className="w-3.5 h-3.5" />
                              <span>Koreksi Siswa</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                onSelectSession(sess);
                                setActiveTab('recap');
                              }}
                              className="h-11 rounded-xl bg-[#023246] hover:bg-[#034560] active:scale-[0.98] text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition-all"
                            >
                              <TrendingUp className="w-3.5 h-3.5" />
                              <span>Rekap Nilai</span>
                            </button>
                          </div>

                          {/* Quick Edit Footer */}
                          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                            <button
                              type="button"
                              onClick={() => onOpenKeyEditorModal(sess)}
                              className="text-teal-700 hover:underline font-bold flex items-center gap-1 min-h-9 cursor-pointer"
                            >
                              <Key className="w-3 h-3" />
                              <span>
                                {sessFormat === 'ESSAY_ONLY'
                                  ? 'Mode Essay (0 PG)'
                                  : `Kunci Jawaban (${keyCount})`}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenEditSessionModal(sess)}
                              className="text-slate-600 hover:text-slate-900 font-semibold min-h-9 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Konfigurasi</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── TAB 2: LEMBAR KOREKSI SISWA (MOBILE) ───────────────────────── */}
        {activeTab === 'grading' && activeSession && (
          <div className="space-y-3.5 max-w-lg mx-auto w-full">
            {/* Student Navigator Card */}
            <div className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider">
                  Siswa Aktif ({allClassStudents.length > 0 ? `${currentStudentIndex + 1} dari ${allClassStudents.length}` : '0'})
                </span>
                {currentGradedRecord ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-black inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                    <span>Sudah Dinilai: {currentGradedRecord.final_score}</span>
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold inline-flex items-center gap-1">
                    <Clock className="w-3 h-3 text-amber-600" />
                    <span>Belum Dinilai</span>
                  </span>
                )}
              </div>

              {/* Prev / Current Student Name / Next */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!hasPrevStudent}
                  onClick={handlePrevStudent}
                  className="w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center text-slate-700 shrink-0 cursor-pointer transition-all"
                  title="Siswa Sebelumnya"
                  aria-label="Siswa Sebelumnya"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => setIsStudentPickerOpen(true)}
                  className="flex-1 min-h-11 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-teal-500 text-left cursor-pointer flex items-center justify-between gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-black text-slate-900 truncate">
                      {selectedStudentName || 'Pilih Nama Siswa...'}
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">
                      Kelas {activeSession.class_name} • Ketuk untuk ganti
                    </p>
                  </div>
                  <User className="w-4 h-4 text-slate-400 shrink-0" />
                </button>

                <button
                  type="button"
                  disabled={!hasNextStudent}
                  onClick={handleNextStudent}
                  className="w-11 h-11 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center text-slate-700 shrink-0 cursor-pointer transition-all"
                  title="Siswa Berikutnya"
                  aria-label="Siswa Berikutnya"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>

              {/* Mini Class Completion Bar */}
              {allClassStudents.length > 0 && (() => {
                const classPct = Math.min(
                  100,
                  Math.round((gradedStudents.length / Math.max(1, allClassStudents.length)) * 100)
                );
                return (
                  <div className="pt-2 border-t border-slate-100 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-semibold text-slate-600 tabular-nums">
                      <span>Progres Penilaian Kelas {activeSession.class_name}</span>
                      <span className="font-black text-slate-800">
                        {gradedStudents.length}/{allClassStudents.length} Siswa ({classPct}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        style={{ width: `${Math.max(gradedStudents.length > 0 ? 3 : 0, classPct)}%` }}
                        className="h-full rounded-full bg-[#0D5C46] transition-all duration-300"
                      />
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Live Score Preview Card */}
            <div className="bg-[#023246] text-white p-4 rounded-2xl border border-[#034560] shadow-xs space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-teal-200 font-bold uppercase tracking-wider block">
                    Total Nilai Siswa
                  </span>
                  <div className="flex items-baseline gap-2 mt-0.5 tabular-nums">
                    <span className="text-3xl font-black tracking-tight">{effectiveFinalScore}</span>
                    <span className="text-xs text-slate-300 font-semibold">/ 100</span>
                    <span
                      className={`ml-1.5 px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                        effectiveFinalScore >= (activeSession.kkm || 75)
                          ? 'bg-emerald-400 text-slate-950'
                          : 'bg-rose-400 text-slate-950'
                      }`}
                    >
                      {effectiveFinalScore >= (activeSession.kkm || 75) ? 'TUNTAS' : 'REMEDIAL'}
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-[10px] text-teal-200 font-bold uppercase block">Predikat</span>
                  <span className="text-xl font-black text-amber-300 mt-0.5 block">
                    {getScoreLabel(effectiveFinalScore)}
                  </span>
                </div>
              </div>

              {/* Breakdown PG & Essay */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/15 text-xs text-slate-100 font-medium tabular-nums">
                <div className="p-2 rounded-xl bg-white/10">
                  <span className="text-[10px] text-teal-200 block">Pilihan Ganda</span>
                  <strong>{Math.round(calculation?.score || 0)}</strong>{' '}
                  <span className="text-[10px] text-slate-200">
                    ({calculation?.correct || 0}B / {calculation?.wrong || 0}S)
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-white/10">
                  <span className="text-[10px] text-teal-200 block">Uraian / Essay</span>
                  <strong>{Math.round(calculation?.essayScore || 0)}</strong> Poin
                </div>
              </div>
            </div>

            {/* Quick Fill & Manual Score Toolbar */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
              {typeof onAutoPg100 === 'function' && (
                <button
                  type="button"
                  onClick={onAutoPg100}
                  className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1 shrink-0 active:scale-95 transition-all shadow-2xs"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>Auto PG Benar</span>
                </button>
              )}
              <button
                type="button"
                onClick={onResetGrading}
                className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1 shrink-0 active:scale-95 transition-all shadow-2xs"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
                <span>Reset Jawaban</span>
              </button>
              <button
                type="button"
                onClick={() => setIsManualOverrideOpen(!isManualOverrideOpen)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 shrink-0 active:scale-95 transition-all border ${
                  manualScore !== null
                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                    : 'bg-white border-slate-200 text-slate-700'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5 text-teal-600" />
                <span>Override Manual {manualScore !== null ? `(${manualScore})` : ''}</span>
              </button>
            </div>

            {/* Manual Score Override Box (if expanded) */}
            {isManualOverrideOpen && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-amber-950">
                  <span>Input Skor Akhir Langsung (0 - 100):</span>
                  {manualScore !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        onCancelManualScore();
                        setIsManualOverrideOpen(false);
                      }}
                      className="text-[10px] text-rose-600 font-bold hover:underline"
                    >
                      Batal Override
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={manualScore !== null ? manualScore : ''}
                    onChange={(e) => onManualScoreChange(e.target.value)}
                    placeholder="Contoh: 85"
                    className="flex-1 h-11 px-3 bg-white border border-amber-300 rounded-xl text-base sm:text-sm font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <div className="flex items-center gap-1">
                    {[75, 80, 85, 90, 100].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => onManualScoreChange(String(num))}
                        className="px-2 py-1 bg-white border border-amber-200 rounded-lg text-[10px] font-bold text-amber-900"
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Pilihan Ganda (PG) Questions Touch Grid (disembunyikan pada sesi Khusus Essay) */}
            {resolveSessionExamFormat(activeSession.scoring_config, activeSession.answer_key.length) === 'ESSAY_ONLY' ? (
              <div className="bg-teal-50 border border-teal-200 rounded-2xl p-4 space-y-1.5">
                <p className="text-xs font-bold text-teal-950">
                  Sesi Khusus Essay (0 Soal PG • Bobot 100% Essay)
                </p>
                <p className="text-[11px] text-teal-800 leading-relaxed">
                  Penilaian essay menggunakan poin per butir / rubrik di bawah ini (skala total {activeSession.scoring_config?.essayMaxScore || 100} poin dikonversi ke 0–100).
                </p>
              </div>
            ) : (
            <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                  <ClipboardList className="w-4 h-4 text-teal-600" />
                  <span>Lembar Jawaban PG ({activeSession.answer_key.length} Soal)</span>
                </h3>
                <span className="text-[11px] text-slate-600 font-semibold tabular-nums">
                  {Object.keys(userAnswers).length} / {activeSession.answer_key.length} Terisi
                </span>
              </div>

              {/* Interactive PG OMR Question Map (Tap nomor untuk lompat cepat) */}
              {activeSession.answer_key.length > 0 && (
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-slate-600">
                    <span>Peta Butir Soal (Ketuk untuk lompat)</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-xs bg-emerald-600 inline-block" /> Benar
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-xs bg-rose-600 inline-block" /> Salah
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-xs bg-slate-300 inline-block" /> Kosong
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeSession.answer_key.map((keyOpt, idx) => {
                      const qNum = idx + 1;
                      const selectedOpt = userAnswers[qNum];
                      const isAnswered = Boolean(selectedOpt);
                      const isBonus = keyOpt.trim() === '*';
                      const isCorrect = isBonus || isAnswerKeyMatch(selectedOpt, keyOpt);
                      return (
                        <button
                          key={qNum}
                          type="button"
                          onClick={() => {
                            onSetActiveQuestionNum?.(qNum);
                            questionRowRefs.current.get(qNum)?.scrollIntoView({
                              behavior: 'smooth',
                              block: 'center',
                            });
                          }}
                          aria-label={`Lompat ke soal nomor ${qNum}`}
                          className={`w-7 h-7 rounded-lg text-[10px] font-black border tabular-nums flex items-center justify-center cursor-pointer active:scale-90 transition-all ${
                            activeQuestionNum === qNum ? 'ring-2 ring-teal-600 ring-offset-1 scale-105 ' : ''
                          }${
                            isBonus
                              ? 'bg-emerald-600 text-white border-emerald-700'
                              : !isAnswered
                              ? 'bg-white text-slate-600 border-slate-300 hover:border-teal-500'
                              : isCorrect
                              ? 'bg-emerald-600 text-white border-emerald-700'
                              : 'bg-rose-600 text-white border-rose-700'
                          }`}
                        >
                          {qNum}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Questions List */}
              <div className="space-y-2.5">
                {activeSession.answer_key.map((keyOpt, idx) => {
                  const qNum = idx + 1;
                  const selectedOpt = userAnswers[qNum];
                  const isAnswered = Boolean(selectedOpt);
                  const isBonus = keyOpt.trim() === '*';
                  const isCorrect = isBonus || isAnswerKeyMatch(selectedOpt, keyOpt);

                  return (
                    <div
                      key={qNum}
                      ref={(el) => {
                        if (el) {
                          questionRowRefs.current.set(qNum, el);
                        } else {
                          questionRowRefs.current.delete(qNum);
                        }
                      }}
                      onClick={() => {
                        onSetKeypadMode?.('PG');
                        onSetActiveQuestionNum?.(qNum);
                      }}
                      className={`p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 cursor-pointer ${
                        activeQuestionNum === qNum ? 'ring-2 ring-teal-500 border-teal-500 ' : ''
                      }${
                        isBonus
                          ? 'bg-emerald-50/70 border-emerald-200'
                          : !isAnswered
                          ? 'bg-slate-50/60 border-slate-200'
                          : isCorrect
                          ? 'bg-emerald-50/60 border-emerald-200'
                          : 'bg-rose-50/60 border-rose-200'
                      }`}
                    >
                      {/* Question Number & Status */}
                      <div className="flex items-center gap-2 min-w-16">
                        <span
                          className={`w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center shrink-0 tabular-nums ${
                            activeQuestionNum === qNum
                              ? 'bg-[#023246] text-white'
                              : 'bg-slate-200 text-slate-800'
                          }`}
                        >
                          {qNum}
                        </span>
                        <span className="text-[10px] font-bold text-slate-500">
                          Kunci: <strong className="text-slate-900">{isBonus ? 'Bonus' : keyOpt}</strong>
                        </span>
                      </div>

                      {/* Touch Options (A, B, C, D) */}
                      <div className="flex items-center gap-1.5">
                        {availableOptions.map((opt) => {
                          const isOptionSelected = selectedOpt === opt;
                          const isKeyMatch = isAnswerKeyMatch(opt, keyOpt);

                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onAnswerSelect(qNum, opt);
                              }}
                              className={`w-10 h-10 rounded-xl text-xs font-black flex items-center justify-center transition-all cursor-pointer border active:scale-90 ${
                                isOptionSelected
                                  ? isKeyMatch
                                    ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                                    : 'bg-rose-600 text-white border-rose-700 shadow-xs'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            )}

            {/* Essay Scoring (if enabled) */}
            {(() => {
              const effectiveEssayCount = resolveEffectiveEssayCount(
                activeSession.scoring_config,
                activeSession.answer_key.length
              );
              if (effectiveEssayCount <= 0) return null;
              return (
                <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                      <span>Nilai Soal Uraian / Essay ({effectiveEssayCount} Butir)</span>
                    </h3>
                    <span className="text-[11px] text-slate-500 font-semibold">
                      Maks {activeSession.scoring_config?.essayMaxScore || 20} Poin
                    </span>
                  </div>

                  <div className="space-y-3">
                    {Array.from({ length: effectiveEssayCount }).map((_, idx) => {
                      const currentVal = essayScores[idx] || 0;
                      const maxScorePerItem = Math.max(
                        1,
                        Math.round(
                          (activeSession.scoring_config?.essayMaxScore || 20) / effectiveEssayCount
                        )
                      );
                      const rubricHint = activeSession.scoring_config?.essayRubrics?.find(
                        (r) => r.number === idx + 1
                      );
                      const presetPoints = Array.from(
                        new Set([
                          0,
                          Math.round(maxScorePerItem * 0.25),
                          Math.round(maxScorePerItem * 0.5),
                          Math.round(maxScorePerItem * 0.75),
                          maxScorePerItem,
                        ])
                      );

                      const isFocusedEssay = keypadMode === 'ESSAY' && activeEssayNum === idx + 1;
                      return (
                        <div
                          key={idx}
                          ref={(el) => {
                            if (el) essayRowRefs.current.set(idx + 1, el);
                            else essayRowRefs.current.delete(idx + 1);
                          }}
                          onClick={() => {
                            onSetKeypadMode?.('ESSAY');
                            onSetActiveEssayNum?.(idx + 1);
                          }}
                          className={`p-3 rounded-xl border space-y-2 transition-all cursor-pointer ${
                            isFocusedEssay
                              ? 'bg-teal-50/70 border-teal-500 ring-2 ring-teal-500/70 shadow-xs'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className={`font-bold ${isFocusedEssay ? 'text-teal-900' : 'text-slate-800'}`}>
                              Soal Essay {idx + 1}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={0}
                                max={maxScorePerItem}
                                value={currentVal === 0 ? '' : currentVal}
                                placeholder="0"
                                onFocus={(e) => e.target.select()}
                                onChange={(e) => {
                                  const val = e.target.value === '' ? 0 : Math.max(0, Math.min(maxScorePerItem, Number(e.target.value) || 0));
                                  const updated = [...essayScores];
                                  updated[idx] = val;
                                  setEssayScores(updated);
                                }}
                                className="w-16 h-10 text-center rounded-lg border border-slate-300 bg-white text-base sm:text-xs font-bold text-teal-800"
                              />
                              <span className="text-[11px] font-semibold text-slate-500">
                                / {maxScorePerItem}
                              </span>
                            </div>
                          </div>

                          {rubricHint && (rubricHint.question || rubricHint.expectedAnswer) && (
                            <p className="text-[11px] text-slate-600 bg-white/80 rounded-lg px-2.5 py-1.5 border border-slate-200/80 line-clamp-2">
                              {rubricHint.expectedAnswer || rubricHint.question}
                            </p>
                          )}

                          {/* Quick score pills (deduplicated) */}
                          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                            {presetPoints.map((pt) => (
                              <button
                                key={pt}
                                type="button"
                                onClick={() => {
                                  const updated = [...essayScores];
                                  updated[idx] = pt;
                                  setEssayScores(updated);
                                }}
                                className={`flex-1 h-9 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                                  currentVal === pt
                                    ? 'bg-teal-700 text-white border-teal-800 shadow-2xs'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {pt}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* ── TAB 3: REKAP NILAI SISWA (MOBILE) ──────────────────────────── */}
        {activeTab === 'recap' && activeSession && (
          <div className="space-y-3.5 max-w-lg mx-auto w-full">
            {/* Summary Statistics Card */}
            <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-teal-600" />
                  <span>Statistik Nilai Kelas {activeSession.class_name}</span>
                </h3>
                <span className="text-xs font-bold text-slate-500">
                  {gradedStudents.length} Siswa Dinilai
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2 text-center tabular-nums">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] text-slate-500 block font-semibold">Rata-Rata</span>
                  <span className="text-sm font-black text-slate-900">{recapStats.avg}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="text-[10px] text-emerald-700 block font-semibold">Tertinggi</span>
                  <span className="text-sm font-black text-emerald-800">{recapStats.highest}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                  <span className="text-[10px] text-amber-700 block font-semibold">Terendah</span>
                  <span className="text-sm font-black text-amber-800">{recapStats.lowest}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200">
                  <span className="text-[10px] text-teal-700 block font-semibold">Tuntas</span>
                  <span className="text-sm font-black text-teal-800">
                    {recapStats.passedCount}/{gradedStudents.length}
                  </span>
                </div>
              </div>

              {/* Ketuntasan vs Remedial Visual Distribution Bar */}
              {gradedStudents.length > 0 && (() => {
                const total = gradedStudents.length;
                const passed = recapStats.passedCount;
                const remedial = Math.max(0, total - passed);
                const passPct = Math.round((passed / total) * 100);
                const remedialPct = 100 - passPct;
                return (
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-bold tabular-nums">
                      <span className="text-emerald-800">
                        Tuntas {passed} siswa ({passPct}%)
                      </span>
                      <span className="text-slate-500 text-[10px]">
                        KKM {activeSession.kkm || 75}
                      </span>
                      <span className="text-rose-700">
                        Remedial {remedial} siswa
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden flex">
                      {passPct > 0 && (
                        <div
                          style={{ width: `${passPct}%` }}
                          className="h-full bg-[#0D5C46] transition-all duration-300"
                        />
                      )}
                      {remedialPct > 0 && (
                        <div
                          style={{ width: `${remedialPct}%` }}
                          className="h-full bg-rose-500 transition-all duration-300"
                        />
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Action Buttons: Export & Sync */}
              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onOpenDownloadFormat}
                  className="h-10 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 border border-slate-200 cursor-pointer transition-all"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Unduh Excel</span>
                </button>

                <button
                  type="button"
                  disabled={isSyncingGradeMaster}
                  onClick={onSyncToGradeMaster}
                  className="h-10 rounded-xl bg-teal-600 hover:bg-teal-700 active:scale-98 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50 transition-all"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isSyncingGradeMaster ? 'animate-spin' : ''}`}
                  />
                  <span>Sinkron Cloud</span>
                </button>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={recapSearch}
                  onChange={(e) => setRecapSearch(e.target.value)}
                  placeholder="Cari siswa dalam rekap..."
                  className="w-full h-11 bg-white border border-slate-200 rounded-xl pl-10 pr-3 text-base sm:text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="flex items-center gap-1.5">
                {(['ALL', 'PASSED', 'REMEDIAL'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setRecapFilter(f)}
                    className={`flex-1 h-9 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      recapFilter === f
                        ? 'bg-[#023246] text-white border-[#023246]'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    {f === 'ALL' ? 'Semua' : f === 'PASSED' ? 'Tuntas' : 'Remedial'}
                  </button>
                ))}
              </div>
            </div>

            {/* Student Cards List */}
            {filteredRecapStudents.length === 0 ? (
              <div className="p-6 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
                Tidak ada data nilai siswa yang sesuai.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredRecapStudents.map((st, idx) => {
                  const score = Number(st.final_score) || 0;
                  const isPassed = score >= (activeSession.kkm || 75);

                  return (
                    <div
                      key={st.id}
                      className="bg-white rounded-2xl p-2.5 border border-slate-200 shadow-2xs hover:border-teal-500 transition-all flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => onEditStudentScoreFromRecap(st)}
                        className="flex items-center justify-between gap-3 min-w-0 flex-1 p-1 rounded-xl text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 text-xs font-black flex items-center justify-center shrink-0 tabular-nums">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <h4 className="text-xs font-bold text-slate-900 truncate">{st.name}</h4>
                            <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                              PG: {st.mcq_score} • Essay: {st.essay_score || 0} • {st.correct} Benar
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0 tabular-nums">
                          <span className="text-base font-black text-slate-900 block leading-tight">
                            {score}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase inline-block mt-0.5 ${
                              isPassed
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                          >
                            {isPassed ? 'TUNTAS' : 'REMEDI'}
                          </span>
                        </div>
                      </button>

                      {!isReadOnly && typeof onDeleteGradedStudent === 'function' && (
                        <button
                          type="button"
                          onClick={() => onDeleteGradedStudent(st.id)}
                          className="w-11 h-11 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center shrink-0 cursor-pointer"
                          title="Hapus Nilai Siswa"
                          aria-label={`Hapus Nilai ${st.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* ZONE 3: STICKY BOTTOM ACTION BAR (Thumb Zone)                       */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <footer className="bg-white border-t border-slate-200 shrink-0 shadow-lg z-30 pb-[env(safe-area-inset-bottom)]">
        {/* Thumb-Ergonomic Docked Papan Keyboard (PG A-D & Essay 1-4) */}
        {activeTab === 'grading' &&
          activeSession &&
          !isStudentPickerOpen &&
          !isReadOnly && (() => {
            const fmt = resolveSessionExamFormat(
              activeSession.scoring_config,
              activeSession.answer_key.length
            );
            const effEssayCount = resolveEffectiveEssayCount(
              activeSession.scoring_config,
              activeSession.answer_key.length
            );
            const hasEssayCfg =
              effEssayCount > 0 && (activeSession.scoring_config?.essayMaxScore ?? 0) > 0;
            const hasPgCfg = fmt !== 'ESSAY_ONLY' && activeSession.answer_key.length > 0;
            if (!hasPgCfg && !hasEssayCfg) return null;

            const maxPerEssay = Math.max(
              1,
              Math.round(
                (activeSession.scoring_config?.essayMaxScore || 20) / Math.max(1, effEssayCount)
              )
            );
            const totalEssayRaw = essayScores.reduce((acc, v) => acc + (Number(v) || 0), 0);
            const rubricObj = activeSession.scoring_config?.essayRubrics?.find(
              (r) => r.number === activeEssayNum
            );

            return (
              <CorrectionKeyboardPad
                variant="mobile"
                padMode={keypadMode}
                onSwitchMode={onSetKeypadMode}
                hasPg={hasPgCfg}
                hasEssay={hasEssayCfg}
                questionNumber={Math.min(Math.max(1, activeSession.answer_key.length), Math.max(1, activeQuestionNum))}
                totalQuestions={activeSession.answer_key.length}
                filledPgCount={Object.keys(userAnswers).length}
                currentAnswer={userAnswers[Math.min(Math.max(1, activeSession.answer_key.length), Math.max(1, activeQuestionNum))]}
                correctKey={
                  activeSession.answer_key[
                    Math.min(Math.max(1, activeSession.answer_key.length), Math.max(1, activeQuestionNum)) - 1
                  ] || ''
                }
                availableOptions={availableOptions}
                onSelectOption={(opt) => {
                  if (onKeypadSelect) onKeypadSelect(opt);
                  else onAnswerSelect(activeQuestionNum, opt);
                }}
                onBackspace={() => {
                  if (onKeypadBackspace) onKeypadBackspace();
                }}
                onPrev={() =>
                  onSetActiveQuestionNum?.(Math.max(1, activeQuestionNum - 1))
                }
                onNext={() =>
                  onSetActiveQuestionNum?.(
                    Math.min(activeSession.answer_key.length, activeQuestionNum + 1)
                  )
                }
                essayNumber={activeEssayNum}
                essayCount={effEssayCount}
                currentEssayScore={Number(essayScores[activeEssayNum - 1] || 0)}
                maxEssayPerItem={maxPerEssay}
                totalEssayRaw={totalEssayRaw}
                maxEssayTotal={activeSession.scoring_config?.essayMaxScore || 20}
                essayRubricHint={rubricObj?.expectedAnswer || rubricObj?.question || ''}
                onSelectEssayScore={onSelectEssayScore}
                onEssayBackspace={onEssayBackspace}
                onEssayPrev={() => onSetActiveEssayNum?.(Math.max(1, activeEssayNum - 1))}
                onEssayNext={() =>
                  onSetActiveEssayNum?.(Math.min(Math.max(1, effEssayCount), activeEssayNum + 1))
                }
                isExpanded={effectiveKeyboardOpen}
                onToggleExpanded={handleTogglePad}
                flashKey={flashPressedKey}
              />
            );
          })()}

        {/* Save button when in grading tab */}
        {activeTab === 'grading' && activeSession && (
          <div className="p-3 border-b border-slate-100 bg-white">
            <button
              type="button"
              disabled={isSaving || !selectedStudentName.trim()}
              onClick={handleSaveWrapper}
              className="w-full h-12 rounded-xl bg-[#0D5C46] hover:bg-[#094333] active:scale-[0.98] text-white text-xs font-black flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50 transition-all"
            >
              {isSaving ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                  <span>Menyimpan Nilai...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>
                    Simpan Nilai &amp; Lanjut Siswa Berikutnya
                  </span>
                  <ChevronRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        )}

        {/* 3-Tab Thumb Navigation Bar */}
        <div className="h-14 grid grid-cols-3 divide-x divide-slate-100">
          <button
            type="button"
            onClick={() => setActiveTab('sessions')}
            className={`flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
              activeTab === 'sessions' ? 'text-teal-700 bg-teal-50/50' : 'text-slate-500'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span className="text-[10px] font-bold">Daftar Sesi</span>
          </button>

          <button
            type="button"
            disabled={!activeSession}
            onClick={() => setActiveTab('grading')}
            className={`flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-40 ${
              activeTab === 'grading' ? 'text-teal-700 bg-teal-50/50' : 'text-slate-500'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span className="text-[10px] font-bold">
              Koreksi {selectedStudentName ? `(${selectedStudentName.split(' ')[0]})` : ''}
            </span>
          </button>

          <button
            type="button"
            disabled={!activeSession}
            onClick={() => setActiveTab('recap')}
            className={`flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-40 ${
              activeTab === 'recap' ? 'text-teal-700 bg-teal-50/50' : 'text-slate-500'
            }`}
          >
            <TrendingUp className="w-4 h-4" />
            <span className="text-[10px] font-bold">
              Rekap ({gradedStudents.length})
            </span>
          </button>
        </div>
      </footer>

      {/* ── STUDENT PICKER BOTTOM SHEET MODAL (MOBILE) ─────────────────── */}
      {isStudentPickerOpen && (
        <div className="fixed inset-0 z-110 flex flex-col justify-end bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div
            className="fixed inset-0"
            onClick={() => setIsStudentPickerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative bg-white rounded-t-3xl shadow-2xl p-4 max-h-[80dvh] flex flex-col space-y-3 z-10 animate-in slide-in-from-bottom duration-200">
            {/* Handle Bar */}
            <div className="w-12 h-1.5 bg-slate-200 rounded-full mx-auto" />

            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  Pilih Siswa Kelas {activeSession?.class_name}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {gradedStudents.length} / {allClassStudents.length} Siswa Sudah Dinilai
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsStudentPickerOpen(false)}
                aria-label="Tutup daftar siswa"
                className="w-11 h-11 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={studentPickerSearch}
                onChange={(e) => setStudentPickerSearch(e.target.value)}
                placeholder="Ketik nama siswa..."
                className="w-full h-11 bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-3 text-base sm:text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            {/* List */}
            <div className="overflow-y-auto flex-1 max-h-80 divide-y divide-slate-100 custom-scrollbar">
              {filteredPickerStudents.map((st) => {
                const isGraded = gradedStudents.some(
                  (g) =>
                    (st.id && (g.student_user_id === st.id || g.id === st.id)) ||
                    g.name.toLowerCase().trim() === st.name.toLowerCase().trim()
                );
                const isSelected =
                  selectedStudentName.toLowerCase().trim() === st.name.toLowerCase().trim();

                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      onSelectStudent(st.name, st.id);
                      setIsStudentPickerOpen(false);
                    }}
                    className={`w-full p-3 text-left flex items-center justify-between gap-2 transition-colors ${
                      isSelected ? 'bg-teal-50 text-teal-900 font-bold' : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <span className="text-xs font-semibold truncate">{st.name}</span>
                    {isGraded ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[9px] font-black shrink-0">
                        ✓ Dinilai
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400 shrink-0 font-medium">Belum</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
