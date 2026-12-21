import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Edit3,
  Eye,
  FileText,
  Globe,
  HeartHandshake,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import type { UserProfile } from '../../../types/database.types';
import type {
  HomeroomClassProgressSummary,
  HomeroomOverview,
  HomeroomStudentDevelopmentItem,
  HomeroomStudentItem,
  PlanStatus,
  StudentDevelopmentStatus,
} from '../../../types/homeroom.types';
import { HomeroomRepository } from '../../../repositories/HomeroomRepository';
import { useAuthStore } from '../../../store/useAuthStore';
import { useBackHandler, BACK_PRIORITIES } from '../../../hooks/useBackNavigation';
import { extractHomeroomClassFromPosition } from '../../../utils/homeroom-progress.utils';
import {
  buildEraporStorageKey,
  clearAllEraporNoteOverrides,
  loadCopiedEraporStudentIds,
  loadSavedEraporNoteOverrides,
  removeEraporNoteOverride,
  saveCopiedEraporStudentIds,
  saveEraporNoteOverride,
  scopeStudentScoresByExam,
  type EraporNoteTone,
  type EraporSemester,
} from '../../../utils/homeroom-erapor-notes.utils';
import { StudentPlanDetailDrawer } from './StudentPlanDetailDrawer';
import { EditStudentPlanModal } from './EditStudentPlanModal';
import { StudentDevelopmentDetailView } from './StudentDevelopmentDetailView';
import { NawasenaEmbedFrame } from './NawasenaEmbedFrame';
import { HomeroomEraporNotesTab } from './HomeroomEraporNotesTab';

interface HomeroomModalProps {
  isOpen: boolean;
  onClose: () => void;
  user?: UserProfile | null;
  defaultClassName?: string;
  token?: string;
  onOpenStudentRoom?: () => void;
}

type HomeroomSectionTab = 'PROGRESS' | 'ERAPOR' | 'NAWASENA' | 'LEGACY_PLAN';
type ExamFilter = 'ALL' | 'ASAS' | 'ASTS';
type ProgressStatusFilter = 'ALL' | StudentDevelopmentStatus;
type PlanFilterStatus = 'all' | 'draft' | 'pending' | 'verified' | 'needs_revision' | 'unfilled';

const DEFAULT_CLASSES = ['7', '8A', '8B', '9A', '9B', 'SMA'];

const PLAN_STATUS_LABELS: Record<PlanStatus, { label: string; className: string }> = {
  draft: { label: 'Belum Dikirim', className: 'bg-slate-100 text-slate-700 border-slate-200' },
  submitted: { label: 'Sudah Dikirim', className: 'bg-sky-50 text-sky-900 border-sky-200' },
  pending_verification: { label: 'Menunggu Dicek', className: 'bg-amber-50 text-amber-900 border-amber-200' },
  verified: { label: 'Sudah Disetujui', className: 'bg-emerald-50 text-[#0D5C46] border-emerald-200' },
  needs_revision: { label: 'Perlu Diubah', className: 'bg-rose-50 text-rose-800 border-rose-200' },
};

const DEV_STATUS_BADGE: Record<StudentDevelopmentStatus, { label: string; className: string }> = {
  BERPRESTASI: { label: 'Berprestasi', className: 'bg-emerald-50 text-[#0D5C46] border-emerald-200' },
  BAIK: { label: 'Perkembangan Baik', className: 'bg-sky-50 text-sky-900 border-sky-200' },
  PERLU_PENDAMPINGAN: { label: 'Perlu Dibantu', className: 'bg-amber-50 text-amber-900 border-amber-300' },
};

const getInitials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'M';

export const HomeroomModal: React.FC<HomeroomModalProps> = ({
  isOpen,
  onClose,
  user: propUser,
  defaultClassName,
  token,
  onOpenStudentRoom,
}) => {
  const { user: storeUser, token: storeToken } = useAuthStore();
  const user = propUser ?? storeUser;
  const effectiveToken =
    token ||
    storeToken ||
    (typeof window !== 'undefined' ? localStorage.getItem('smart_absensi_token') : null) ||
    'mock_token';

  const detectedAssignedClass = useMemo(
    () => extractHomeroomClassFromPosition(user?.position) || defaultClassName || '9A',
    [user?.position, defaultClassName],
  );

  const isPrivileged =
    user?.role === 'ADMIN' || user?.role === 'OPERATOR' || user?.role === 'KEPSEK';
  const hasExplicitHomeroomPosition = Boolean(extractHomeroomClassFromPosition(user?.position));
  const canSwitchClass = isPrivileged || !hasExplicitHomeroomPosition;

  const [selectedClass, setSelectedClass] = useState<string>(detectedAssignedClass);
  const [activeTab, setActiveTab] = useState<HomeroomSectionTab>('PROGRESS');

  const [progressLoading, setProgressLoading] = useState(false);
  const [progressError, setProgressError] = useState<string | null>(null);
  const [progressSummary, setProgressSummary] = useState<HomeroomClassProgressSummary | null>(null);
  const [examFilter, setExamFilter] = useState<ExamFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<ProgressStatusFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDevStudent, setSelectedDevStudent] = useState<HomeroomStudentDevelopmentItem | null>(null);

  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [overview, setOverview] = useState<HomeroomOverview | null>(null);
  const [planStudents, setPlanStudents] = useState<HomeroomStudentItem[]>([]);
  const [planFilter, setPlanFilter] = useState<PlanFilterStatus>('all');
  const [planSearch, setPlanSearch] = useState('');
  const [detailStudentId, setDetailStudentId] = useState<string | null>(null);
  const [editingPlanStudent, setEditingPlanStudent] = useState<HomeroomStudentItem | null>(null);

  const [eraporSemester, setEraporSemester] = useState<EraporSemester>('GANJIL');
  const [eraporTone, setEraporTone] = useState<EraporNoteTone>('FORMAL');
  const eraporScopeKey = useMemo(
    () => buildEraporStorageKey(progressSummary?.academicYear || '2026/2027', eraporSemester, selectedClass),
    [progressSummary?.academicYear, eraporSemester, selectedClass],
  );
  const [eraporOverrides, setEraporOverrides] = useState<Record<string, string>>(() =>
    loadSavedEraporNoteOverrides(eraporScopeKey),
  );
  const [eraporCopiedIds, setEraporCopiedIds] = useState<string[]>(() =>
    loadCopiedEraporStudentIds(eraporScopeKey),
  );

  useEffect(() => {
    setEraporOverrides(loadSavedEraporNoteOverrides(eraporScopeKey));
    setEraporCopiedIds(loadCopiedEraporStudentIds(eraporScopeKey));
  }, [eraporScopeKey]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useBackHandler({
    id: 'homeroom-modal-root',
    isOpen,
    priority: BACK_PRIORITIES.MODAL,
    onBack: () => {
      if (selectedDevStudent) {
        setSelectedDevStudent(null);
        return true;
      }
      if (detailStudentId) {
        setDetailStudentId(null);
        return true;
      }
      if (editingPlanStudent) {
        setEditingPlanStudent(null);
        return true;
      }
      onClose();
      return true;
    },
  });

  useEffect(() => {
    if (!isOpen) return;
    setSelectedClass(detectedAssignedClass);
    setSelectedDevStudent(null);
    setExamFilter('ALL');
    setStatusFilter('ALL');
    setSearchQuery('');
  }, [isOpen, detectedAssignedClass]);

  const loadProgress = useCallback(async () => {
    if (!isOpen) return;
    setProgressLoading(true);
    setProgressError(null);
    try {
      const data = await HomeroomRepository.getClassProgress(
        selectedClass,
        '2026/2027',
        effectiveToken,
      );
      setProgressSummary(data);
    } catch (err) {
      setProgressError(
        err instanceof Error ? err.message : 'Gagal memuat perkembangan anak di kelas ini.',
      );
    } finally {
      setProgressLoading(false);
    }
  }, [isOpen, selectedClass, effectiveToken]);

  const loadLegacyPlans = useCallback(async () => {
    if (!isOpen) return;
    setPlanLoading(true);
    setPlanError(null);
    try {
      const [ov, list] = await Promise.all([
        HomeroomRepository.getOverview(effectiveToken, selectedClass, '2026/2027'),
        HomeroomRepository.getStudents(effectiveToken, selectedClass, '2026/2027'),
      ]);
      setOverview(ov);
      setPlanStudents(list);
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Gagal memuat data kelulusan kelas.');
    } finally {
      setPlanLoading(false);
    }
  }, [isOpen, selectedClass, effectiveToken]);

  useEffect(() => {
    if (isOpen && (activeTab === 'PROGRESS' || activeTab === 'ERAPOR')) {
      void loadProgress();
    }
  }, [isOpen, activeTab, loadProgress]);

  useEffect(() => {
    if (isOpen && activeTab === 'LEGACY_PLAN') {
      void loadLegacyPlans();
    }
  }, [isOpen, activeTab, loadLegacyPlans]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !selectedDevStudent && !detailStudentId && !editingPlanStudent) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, selectedDevStudent, detailStudentId, editingPlanStudent, onClose]);

  const classOptions = useMemo(() => {
    const base = progressSummary?.availableClasses?.length
      ? progressSummary.availableClasses
      : DEFAULT_CLASSES;
    return base.includes(selectedClass) ? base : [selectedClass, ...base];
  }, [progressSummary?.availableClasses, selectedClass]);

  const computedStudents = useMemo(() => {
    const list = progressSummary?.students || [];
    return list.map((student) => scopeStudentScoresByExam(student, examFilter));
  }, [progressSummary?.students, examFilter]);

  const filteredProgressStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return computedStudents.filter((s) => {
      if (statusFilter !== 'ALL' && s.developmentStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        (s.nisn || '').toLowerCase().includes(q) ||
        (s.nis || '').toLowerCase().includes(q)
      );
    });
  }, [computedStudents, statusFilter, searchQuery]);

  const filteredPlanStudents = useMemo(() => {
    const q = planSearch.trim().toLowerCase();
    return planStudents.filter((s) => {
      if (q) {
        const match =
          s.fullName.toLowerCase().includes(q) || (s.nisn || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      if (planFilter === 'all') return true;
      if (planFilter === 'unfilled') return !s.plan || s.plan.status === 'draft';
      if (planFilter === 'pending') {
        return s.plan?.status === 'pending_verification' || s.plan?.status === 'submitted';
      }
      return s.plan?.status === planFilter;
    });
  }, [planStudents, planFilter, planSearch]);

  if (!isOpen) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#F8FAFC] w-full h-dvh overflow-hidden overflow-x-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="homeroom-modal-title"
    >
      <div className="bg-[#F8FAFC] w-full h-full flex flex-col overflow-hidden">
        {/* Sticky Header Mobile & Desktop Full */}
        <header className="bg-white border-b border-slate-200 px-3.5 sm:px-6 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] shrink-0">
          <div className="w-full max-w-5xl mx-auto flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onClose}
                aria-label="Kembali"
                className="w-11 h-11 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-5 h-5 md:hidden" />
                <X className="w-5 h-5 hidden md:block" />
              </button>
              <div className="min-w-0">
                <h2
                  id="homeroom-modal-title"
                  className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight truncate"
                >
                  Ruang Wali Kelas {selectedClass}
                </h2>
                <p className="text-xs text-slate-600 truncate">
                  Perkembangan nilai, sikap, e-rapor, dan rencana anak
                </p>
              </div>
            </div>

            {hasExplicitHomeroomPosition && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-50 text-[#0D5C46] border border-emerald-200 shrink-0">
                Kelas {selectedClass}
              </span>
            )}
          </div>
        </header>

        {/* Tabs + Pilihan Kelas */}
        <div className="bg-white border-b border-slate-200 px-3.5 sm:px-6 py-2.5 shrink-0">
          <div className="w-full max-w-5xl mx-auto space-y-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setActiveTab('PROGRESS')}
                className={`min-h-11 px-2.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  activeTab === 'PROGRESS'
                    ? 'bg-[#0D5C46] text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <Users className="w-4 h-4 shrink-0" />
                <span>Anak Didik</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ERAPOR')}
                className={`min-h-11 px-2.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  activeTab === 'ERAPOR'
                    ? 'bg-[#0D5C46] text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <FileText className="w-4 h-4 shrink-0" />
                <span>Catatan E-Rapor</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('NAWASENA')}
                className={`min-h-11 px-2.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  activeTab === 'NAWASENA'
                    ? 'bg-[#0D5C46] text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <Globe className="w-4 h-4 shrink-0" />
                <span>Portal Siswa</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('LEGACY_PLAN')}
                className={`min-h-11 px-2.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  activeTab === 'LEGACY_PLAN'
                    ? 'bg-[#0D5C46] text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <ClipboardCheck className="w-4 h-4 shrink-0" />
                <span>Kelulusan</span>
              </button>
            </div>

            {canSwitchClass && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {classOptions.map((cls) => (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => setSelectedClass(cls)}
                    className={`min-h-10 px-3 py-1 rounded-xl text-xs font-bold tabular-nums whitespace-nowrap border cursor-pointer transition-colors shrink-0 ${
                      selectedClass === cls
                        ? 'bg-emerald-50 text-[#0D5C46] border-[#0D5C46]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {cls === 'SMA' ? 'SMA' : `Kelas ${cls}`}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Workspace Gulir Vertikal */}
        <div
          className={`flex-1 min-h-0 px-3.5 sm:px-6 py-4 ${
            activeTab === 'NAWASENA'
              ? 'flex flex-col overflow-hidden'
              : 'overflow-y-auto overscroll-contain space-y-4'
          }`}
        >
          <div
            className={`w-full max-w-5xl mx-auto ${
              activeTab === 'NAWASENA' ? 'flex-1 min-h-0 flex flex-col' : 'space-y-4'
            }`}
          >
          {activeTab === 'PROGRESS' && (
            <>
              {/* Ringkasan Angka Sederhana */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3">
                <div className="bg-white rounded-2xl border border-slate-200 p-3.5 min-w-0">
                  <div className="flex items-center justify-between gap-1 text-xs font-semibold text-slate-600">
                    <span className="truncate">Jumlah Murid</span>
                    <Users className="w-4 h-4 text-slate-400 shrink-0" />
                  </div>
                  <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
                    {progressLoading ? '...' : progressSummary?.totalStudents ?? 0}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 tabular-nums truncate">
                    {progressSummary?.studentsWithGrades ?? 0} sudah ada nilai
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-3.5 min-w-0">
                  <div className="flex items-center justify-between gap-1 text-xs font-semibold text-slate-600">
                    <span className="truncate">Rata-rata Nilai</span>
                    <BookOpen className="w-4 h-4 text-[#0D5C46] shrink-0" />
                  </div>
                  <p className="mt-1 text-2xl font-extrabold text-[#0D5C46] tabular-nums">
                    {progressLoading
                      ? '...'
                      : progressSummary?.averageClassScore !== null &&
                        progressSummary?.averageClassScore !== undefined
                      ? progressSummary.averageClassScore.toFixed(1)
                      : '-'}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 tabular-nums truncate">
                    {progressSummary?.totalSubjectsCount ?? 0} mapel dinilai
                  </p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-3.5 min-w-0">
                  <div className="flex items-center justify-between gap-1 text-xs font-semibold text-slate-600">
                    <span className="truncate">Perlu Dibantu</span>
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  </div>
                  <p className="mt-1 text-2xl font-extrabold text-amber-700 tabular-nums">
                    {progressLoading ? '...' : progressSummary?.studentsNeedingSupportCount ?? 0}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 truncate">Nilai di bawah batas</p>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-3.5 min-w-0">
                  <div className="flex items-center justify-between gap-1 text-xs font-semibold text-slate-600">
                    <span className="truncate">Terhubung Portal</span>
                    <CheckCircle2 className="w-4 h-4 text-[#0D5C46] shrink-0" />
                  </div>
                  <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
                    {progressLoading ? '...' : progressSummary?.nawasenaSyncedCount ?? 0}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 truncate">Aktif di Portal Siswa</p>
                </div>
              </div>

              {/* Cari & Saring Mudah */}
              <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Ketik nama murid kelas ${selectedClass}...`}
                    className="w-full min-h-12 pl-10 pr-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]/30 text-base text-slate-900"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'ALL', label: 'Semua Ujian' },
                        { id: 'ASAS', label: 'Ujian Akhir' },
                        { id: 'ASTS', label: 'Ujian Tengah' },
                      ] as { id: ExamFilter; label: string }[]
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setExamFilter(mode.id)}
                        className={`min-h-11 px-1.5 rounded-xl text-[11px] sm:text-xs font-bold leading-tight text-center border cursor-pointer transition-colors ${
                          examFilter === mode.id
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100">
                    {(
                      [
                        { id: 'ALL', label: 'Semua Anak' },
                        { id: 'PERLU_PENDAMPINGAN', label: 'Perlu Dibantu' },
                        { id: 'BERPRESTASI', label: 'Berprestasi' },
                      ] as { id: ProgressStatusFilter; label: string }[]
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setStatusFilter(item.id)}
                        className={`min-h-11 px-1.5 rounded-xl text-[11px] sm:text-xs font-bold leading-tight text-center border cursor-pointer transition-colors ${
                          statusFilter === item.id
                            ? 'bg-emerald-50 text-[#0D5C46] border-[#0D5C46]'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              {/* Daftar Murid Responsif (1 Kolom Mobile, 2 Kolom Desktop) */}
              {progressLoading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {[1, 2, 3, 4].map((idx) => (
                    <div
                      key={idx}
                      className="bg-white rounded-2xl border border-slate-200 p-4 animate-pulse space-y-3"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-full bg-slate-200" />
                        <div className="flex-1 space-y-2">
                          <div className="h-4 w-2/3 bg-slate-200 rounded" />
                          <div className="h-3 w-1/3 bg-slate-100 rounded" />
                        </div>
                      </div>
                      <div className="h-14 bg-slate-100 rounded-xl" />
                    </div>
                  ))}
                </div>
              ) : progressError ? (
                <div className="bg-white rounded-2xl border border-rose-200 p-6 text-center space-y-3">
                  <AlertTriangle className="w-8 h-8 text-rose-600 mx-auto" />
                  <p className="text-sm font-semibold text-rose-800">{progressError}</p>
                  <button
                    type="button"
                    onClick={() => void loadProgress()}
                    className="inline-flex items-center gap-2 min-h-12 px-5 py-2.5 rounded-xl bg-[#0D5C46] text-white text-sm font-bold cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Coba Muat Ulang</span>
                  </button>
                </div>
              ) : filteredProgressStudents.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
                  <Users className="w-9 h-9 text-slate-300 mx-auto" />
                  <p className="text-base font-bold text-slate-800">
                    Nama murid tidak ditemukan
                  </p>
                  <p className="text-sm text-slate-600">
                    Periksa kembali nama yang diketik atau ubah pilihan saringan di atas.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredProgressStudents.map((student) => {
                    const badge = DEV_STATUS_BADGE[student.developmentStatus];
                    return (
                      <button
                        key={student.studentId}
                        type="button"
                        onClick={() => setSelectedDevStudent(student)}
                        className="w-full text-left bg-white rounded-2xl border border-slate-200 hover:border-[#0D5C46] p-4 transition-colors space-y-3 cursor-pointer flex flex-col justify-between min-w-0"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-center gap-3 min-w-0">
                              {student.avatarUrl ? (
                                <img
                                  src={student.avatarUrl}
                                  alt={student.fullName}
                                  className="w-12 h-12 rounded-full object-cover border border-slate-200 shrink-0"
                                />
                              ) : (
                                <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-[#0D5C46] font-extrabold text-sm flex items-center justify-center shrink-0">
                                  {getInitials(student.fullName)}
                                </div>
                              )}
                              <div className="min-w-0">
                                <h3 className="text-base font-extrabold text-slate-900 leading-snug wrap-break-word">
                                  {student.fullName}
                                </h3>
                                <p className="text-xs text-slate-600 mt-0.5 tabular-nums truncate">
                                  Kelas {student.className}
                                  {student.nisn ? ` • NISN ${student.nisn}` : ''}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`inline-flex items-center px-2 py-1 rounded-lg text-[11px] font-bold border shrink-0 whitespace-nowrap ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5">
                            <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2.5 min-w-0">
                              <p className="text-xs font-semibold text-slate-600 truncate">Rata-rata Nilai</p>
                              <p className="text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                                {student.averageScore !== null ? student.averageScore.toFixed(1) : '-'}
                              </p>
                              <p className="text-xs text-slate-600 tabular-nums mt-0.5 truncate">
                                {student.passedSubjectsCount}/{student.gradedSubjectsCount} mapel tuntas
                              </p>
                            </div>

                            <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2.5 min-w-0">
                              <p className="text-xs font-semibold text-slate-600 truncate">Poin Sikap Baik</p>
                              <p
                                className={`text-xl font-extrabold tabular-nums mt-0.5 ${
                                  student.nawasenaPoints >= 0 ? 'text-[#0D5C46]' : 'text-rose-700'
                                }`}
                              >
                                {student.nawasenaPoints > 0
                                  ? `+${student.nawasenaPoints}`
                                  : student.nawasenaPoints}
                              </p>
                              <p className="text-xs text-slate-600 truncate mt-0.5">
                                {student.counselingCount > 0
                                  ? `${student.counselingCount} catatan guru`
                                  : 'Sikap terpantau aman'}
                              </p>
                            </div>
                          </div>

                          {student.attentionReasons.length > 0 && (
                            <div className="flex items-start gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 font-medium">
                              <HeartHandshake className="w-4 h-4 shrink-0 text-amber-700 mt-0.5" />
                              <span className="min-w-0 wrap-break-word">{student.attentionReasons[0]}</span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between text-xs font-bold text-[#0D5C46] pt-2 border-t border-slate-100">
                          <span className="truncate">Lihat rincian nilai &amp; laporan orang tua</span>
                          <ChevronRight className="w-4 h-4 shrink-0" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {activeTab === 'ERAPOR' && (
            <HomeroomEraporNotesTab
              className={selectedClass}
              academicYear={progressSummary?.academicYear || '2026/2027'}
              teacherName={progressSummary?.teacherName || user?.full_name || 'Wali Kelas'}
              students={computedStudents}
              loading={progressLoading}
              error={progressError}
              onRetry={() => void loadProgress()}
              examScope={examFilter}
              onExamScopeChange={setExamFilter}
              semester={eraporSemester}
              onSemesterChange={setEraporSemester}
              tone={eraporTone}
              onToneChange={setEraporTone}
              noteOverrides={eraporOverrides}
              onUpdateOverride={(studentId, note) => {
                setEraporOverrides(saveEraporNoteOverride(eraporScopeKey, studentId, note));
              }}
              onResetOverride={(studentId) => {
                setEraporOverrides(removeEraporNoteOverride(eraporScopeKey, studentId));
              }}
              onResetAllOverrides={() => {
                setEraporOverrides(clearAllEraporNoteOverrides(eraporScopeKey));
              }}
              copiedIds={eraporCopiedIds}
              onMarkCopied={(studentId) => {
                setEraporCopiedIds((prev) => {
                  if (prev.includes(studentId)) return prev;
                  const next = [...prev, studentId];
                  saveCopiedEraporStudentIds(eraporScopeKey, next);
                  return next;
                });
              }}
              onToggleCopied={(studentId) => {
                setEraporCopiedIds((prev) => {
                  const next = prev.includes(studentId)
                    ? prev.filter((id) => id !== studentId)
                    : [...prev, studentId];
                  saveCopiedEraporStudentIds(eraporScopeKey, next);
                  return next;
                });
              }}
            />
          )}

          {activeTab === 'NAWASENA' && (
            <div className="flex flex-col flex-1 min-h-0 space-y-3">
              <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shrink-0">
                <p className="text-sm font-bold text-slate-900">Portal Siswa &amp; Orang Tua</p>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  Pantau tampilan Portal Siswa Nawasena yang diakses oleh anak dan orang tua Kelas{' '}
                  {selectedClass}.
                </p>
              </div>

              <NawasenaEmbedFrame
                baseUrl={progressSummary?.nawasenaUrl}
                connectedLabel={
                  progressSummary?.nawasenaConnected
                    ? `Terhubung • ${progressSummary.nawasenaSyncedCount} murid Kelas ${selectedClass} aktif`
                    : 'Portal Siswa Nawasena siap digunakan'
                }
              />
            </div>
          )}

          {activeTab === 'LEGACY_PLAN' && (
            <div className="space-y-4">
              {selectedClass !== '9A' && selectedClass !== '9B' && !selectedClass.includes('9') && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5 leading-relaxed">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700 mt-0.5" />
                  <span>
                    Pendataan pilihan sekolah lanjutan khusus untuk murid Kelas 9 (saat ini Anda
                    membuka Kelas <strong>{selectedClass}</strong>).
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3">
                <div className="bg-white rounded-2xl border border-slate-200 p-3.5 min-w-0">
                  <p className="text-xs font-semibold text-slate-600 truncate">Total Murid</p>
                  <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
                    {overview ? overview.totalStudents : '-'}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-slate-200 p-3.5 min-w-0">
                  <p className="text-xs font-semibold text-slate-600 truncate">Sudah Mengisi</p>
                  <p className="mt-1 text-2xl font-extrabold text-sky-700 tabular-nums">
                    {overview ? Math.max(0, overview.totalStudents - overview.stats.draft) : '-'}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-slate-200 p-3.5 min-w-0">
                  <p className="text-xs font-semibold text-slate-600 truncate">Menunggu Dicek</p>
                  <p className="mt-1 text-2xl font-extrabold text-amber-700 tabular-nums">
                    {overview ? overview.stats.pendingVerification + overview.stats.submitted : '-'}
                  </p>
                </div>
                <div className="bg-white rounded-2xl border border-slate-200 p-3.5 min-w-0">
                  <p className="text-xs font-semibold text-slate-600 truncate">Sudah Disetujui</p>
                  <p className="mt-1 text-2xl font-extrabold text-[#0D5C46] tabular-nums">
                    {overview ? overview.stats.verified : '-'}
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={planSearch}
                    onChange={(e) => setPlanSearch(e.target.value)}
                    placeholder="Ketik nama atau NISN anak..."
                    className="w-full min-h-12 pl-10 pr-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-base focus:outline-none focus:ring-2 focus:ring-[#0D5C46]/30"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { key: 'all', label: 'Semua' },
                      { key: 'pending', label: 'Menunggu' },
                      { key: 'verified', label: 'Disetujui' },
                      { key: 'needs_revision', label: 'Perlu Ubah' },
                      { key: 'unfilled', label: 'Belum Isi' },
                    ] as { key: PlanFilterStatus; label: string }[]
                  ).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setPlanFilter(f.key)}
                      className={`min-h-10 px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                        planFilter === f.key
                          ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {planLoading ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-600">
                  Memuat data rencana kelulusan Kelas {selectedClass}...
                </div>
              ) : planError ? (
                <div className="bg-white rounded-2xl border border-rose-200 p-6 text-center space-y-3">
                  <p className="text-sm font-semibold text-rose-700">{planError}</p>
                  <button
                    type="button"
                    onClick={() => void loadLegacyPlans()}
                    className="min-h-12 px-5 py-2.5 rounded-xl bg-[#0D5C46] text-white text-sm font-bold cursor-pointer"
                  >
                    Coba Lagi
                  </button>
                </div>
              ) : filteredPlanStudents.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-600">
                  Belum ada data siswa yang sesuai pilihan di atas.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredPlanStudents.map((s) => {
                    const stBadge = s.plan?.status ? PLAN_STATUS_LABELS[s.plan.status] : null;
                    return (
                      <div
                        key={s.id}
                        className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 min-w-0 flex flex-col justify-between"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-base font-extrabold text-slate-900 wrap-break-word">{s.fullName}</p>
                              <p className="text-xs text-slate-600 mt-0.5 tabular-nums truncate">
                                NISN: {s.nisn || '-'}
                              </p>
                            </div>
                            {stBadge ? (
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border shrink-0 whitespace-nowrap ${stBadge.className}`}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {stBadge.label}
                              </span>
                            ) : (
                              <span className="inline-flex px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200 shrink-0 whitespace-nowrap">
                                Belum Mengisi
                              </span>
                            )}
                          </div>

                          <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2.5 text-xs text-slate-700 wrap-break-word">
                            Sekolah Tujuan:{' '}
                            <strong className="text-slate-900">
                              {s.plan?.firstChoice?.schoolName || 'Belum diisi'}
                            </strong>
                            {s.plan?.firstChoice?.majorName ? ` (${s.plan.firstChoice.majorName})` : ''}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingPlanStudent(s)}
                            className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4 shrink-0" />
                            <span>Isi / Ubah</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDetailStudentId(s.id)}
                            className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3 py-2 rounded-xl bg-[#0D5C46] text-white text-xs font-bold cursor-pointer"
                          >
                            <Eye className="w-4 h-4 shrink-0" />
                            <span>Lihat Detail</span>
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
        </div>

        {/* Sticky Bottom Action Bar Ramah Jempol */}
        <footer className="bg-white border-t border-slate-200 px-3.5 sm:px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shrink-0">
          <div className="w-full max-w-5xl mx-auto flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (activeTab === 'PROGRESS' || activeTab === 'ERAPOR') void loadProgress();
                else if (activeTab === 'LEGACY_PLAN') void loadLegacyPlans();
              }}
              disabled={progressLoading || planLoading || activeTab === 'NAWASENA'}
              className="flex-1 inline-flex items-center justify-center gap-2 min-h-12 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-50 text-sm font-bold text-slate-800 cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${progressLoading || planLoading ? 'animate-spin' : ''}`}
              />
              <span>Perbarui</span>
            </button>

            {onOpenStudentRoom ? (
              <button
                type="button"
                onClick={onOpenStudentRoom}
                className="flex-1 inline-flex items-center justify-center gap-2 min-h-12 px-4 py-2 rounded-xl bg-[#0D5C46] hover:bg-[#094736] text-white text-sm font-bold cursor-pointer"
              >
                <Globe className="w-4 h-4" />
                <span>Ruang Murid</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="flex-1 inline-flex items-center justify-center min-h-12 px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-bold cursor-pointer"
              >
                Tutup
              </button>
            )}
          </div>
        </footer>
      </div>

      <StudentDevelopmentDetailView
        student={selectedDevStudent}
        nawasenaUrl={progressSummary?.nawasenaUrl}
        onClose={() => setSelectedDevStudent(null)}
        onOpenNawasenaPortal={() => {
          setSelectedDevStudent(null);
          setActiveTab('NAWASENA');
        }}
        eraporNoteOverride={
          selectedDevStudent ? eraporOverrides[selectedDevStudent.studentId] : undefined
        }
        eraporSemester={eraporSemester}
        eraporTone={eraporTone}
        onCopyEraporNote={(studentId) => {
          setEraporCopiedIds((prev) => {
            if (prev.includes(studentId)) return prev;
            const next = [...prev, studentId];
            saveCopiedEraporStudentIds(eraporScopeKey, next);
            return next;
          });
        }}
        onOpenEraporTab={() => {
          setSelectedDevStudent(null);
          setActiveTab('ERAPOR');
        }}
      />

      <StudentPlanDetailDrawer
        isOpen={Boolean(detailStudentId)}
        onClose={() => setDetailStudentId(null)}
        studentId={detailStudentId}
        token={effectiveToken}
        onPlanUpdated={() => {
          void loadLegacyPlans();
        }}
      />

      <EditStudentPlanModal
        isOpen={Boolean(editingPlanStudent)}
        onClose={() => setEditingPlanStudent(null)}
        student={
          editingPlanStudent
            ? {
                id: editingPlanStudent.id,
                fullName: editingPlanStudent.fullName,
                nisn: editingPlanStudent.nisn,
                className: editingPlanStudent.className,
              }
            : null
        }
        token={effectiveToken}
        onPlanSaved={() => {
          void loadLegacyPlans();
        }}
      />
    </div>
  );
};
