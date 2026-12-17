import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  Eye,
  Globe,
  GraduationCap,
  HeartHandshake,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type {
  HomeroomClassProgressSummary,
  HomeroomOverview,
  HomeroomStudentDevelopmentItem,
  HomeroomStudentItem,
  PlanStatus,
  StudentDevelopmentStatus,
} from '../../../types/homeroom.types';
import type { UserProfile } from '../../../types/database.types';
import { HomeroomRepository } from '../../../repositories/HomeroomRepository';
import { useAuthStore } from '../../../store/useAuthStore';
import { useBackHandler, BACK_PRIORITIES } from '../../../hooks/useBackNavigation';
import { extractHomeroomClassFromPosition } from '../../../utils/homeroom-progress.utils';
import { StudentPlanDetailDrawer } from './StudentPlanDetailDrawer';
import { EditStudentPlanModal } from './EditStudentPlanModal';
import { StudentDevelopmentDetailView } from './StudentDevelopmentDetailView';
import { NawasenaEmbedFrame } from './NawasenaEmbedFrame';

interface HomeroomModalProps {
  isOpen: boolean;
  onClose: () => void;
  user?: UserProfile | null;
  defaultClassName?: string;
  token?: string;
  onOpenStudentRoom?: () => void;
}

type HomeroomSectionTab = 'PROGRESS' | 'NAWASENA' | 'LEGACY_PLAN';
type ExamFilter = 'ALL' | 'ASAS' | 'ASTS';
type ProgressStatusFilter = 'ALL' | StudentDevelopmentStatus;
type PlanFilterStatus = 'all' | 'draft' | 'pending' | 'verified' | 'needs_revision' | 'unfilled';

const DEFAULT_CLASSES = ['7', '8A', '8B', '9A', '9B', 'SMA'];

const PLAN_STATUS_LABELS: Record<PlanStatus, { label: string; className: string }> = {
  draft: { label: 'Draft', className: 'bg-slate-100 text-slate-700 border-slate-200' },
  submitted: { label: 'Diajukan', className: 'bg-sky-50 text-sky-800 border-sky-200' },
  pending_verification: { label: 'Menunggu Verifikasi', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  verified: { label: 'Terverifikasi', className: 'bg-emerald-50 text-[#0D5C46] border-emerald-200' },
  needs_revision: { label: 'Perlu Revisi', className: 'bg-rose-50 text-rose-800 border-rose-200' },
};

const DEV_STATUS_BADGE: Record<StudentDevelopmentStatus, { label: string; className: string }> = {
  BERPRESTASI: { label: 'Berprestasi', className: 'bg-emerald-50 text-[#0D5C46] border-emerald-200' },
  BAIK: { label: 'Perkembangan Baik', className: 'bg-slate-100 text-slate-700 border-slate-200' },
  PERLU_PENDAMPINGAN: { label: 'Perlu Pendampingan', className: 'bg-amber-50 text-amber-900 border-amber-300' },
};

const formatDateShort = (raw?: string): string => {
  if (!raw) return '-';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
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
        err instanceof Error ? err.message : 'Gagal memuat perkembangan murid kelas binaan.',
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
      setPlanError(err instanceof Error ? err.message : 'Gagal memuat data rencana studi kelas.');
    } finally {
      setPlanLoading(false);
    }
  }, [isOpen, selectedClass, effectiveToken]);

  useEffect(() => {
    if (isOpen && activeTab === 'PROGRESS') {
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
    return list.map((student) => {
      if (examFilter === 'ALL') return student;
      const scopedScores = student.subjectScores.filter(
        (sc) => sc.examType.toUpperCase() === examFilter,
      );
      if (scopedScores.length === 0) {
        return {
          ...student,
          subjectScores: [],
          averageScore: null,
          gradedSubjectsCount: 0,
          passedSubjectsCount: 0,
          remedialSubjectsCount: 0,
        };
      }
      const total = scopedScores.reduce((acc, sc) => acc + sc.finalScore, 0);
      const passed = scopedScores.filter((sc) => sc.finalScore >= sc.kkm).length;
      return {
        ...student,
        subjectScores: scopedScores,
        averageScore: Number((total / scopedScores.length).toFixed(1)),
        gradedSubjectsCount: scopedScores.length,
        passedSubjectsCount: passed,
        remedialSubjectsCount: scopedScores.length - passed,
      };
    });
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
      className="fixed inset-0 z-50 flex items-stretch md:items-center justify-center bg-slate-900/55 p-0 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="homeroom-modal-title"
    >
      <div className="bg-[#F8FAFC] w-full h-dvh md:h-[90dvh] md:max-w-5xl rounded-none md:rounded-2xl shadow-2xl flex flex-col overflow-hidden border-0 md:border md:border-slate-200">
        <header className="bg-white border-b border-slate-200 px-4 py-3 shrink-0 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0D5C46] text-white flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="homeroom-modal-title"
                  className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight truncate"
                >
                  Ruang Wali Kelas {selectedClass}
                </h2>
                {hasExplicitHomeroomPosition && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-[#0D5C46] border border-emerald-200">
                    {user?.position}
                  </span>
                )}
                {progressSummary?.nawasenaConnected && (
                  <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                    <Sparkles className="w-3 h-3" /> Sinkron Nawasena
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                Pantau nilai ujian, poin karakter Nawasena, catatan BK &amp; rencana studi T.A. 2026/2027
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenStudentRoom && (
              <button
                type="button"
                onClick={onOpenStudentRoom}
                className="hidden sm:inline-flex items-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-bold transition-colors"
              >
                <Globe className="w-3.5 h-3.5 text-[#0D5C46]" />
                Ruang Murid
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Ruang Wali Kelas"
              className="w-11 h-11 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 flex items-center justify-center transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </header>

        <div className="bg-white border-b border-slate-200 px-4 py-2.5 shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveTab('PROGRESS')}
              className={`inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                activeTab === 'PROGRESS'
                  ? 'bg-[#0D5C46] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Perkembangan Murid
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('NAWASENA')}
              className={`inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                activeTab === 'NAWASENA'
                  ? 'bg-[#0D5C46] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              Portal Nawasena
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('LEGACY_PLAN')}
              className={`inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                activeTab === 'LEGACY_PLAN'
                  ? 'bg-[#0D5C46] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Rencana Studi (Kls 9)
            </button>
          </div>

          {canSwitchClass && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider shrink-0 mr-1">
                Kelas:
              </span>
              {classOptions.map((cls) => (
                <button
                  key={cls}
                  type="button"
                  onClick={() => setSelectedClass(cls)}
                  className={`min-h-9 px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums whitespace-nowrap border transition-colors ${
                    selectedClass === cls
                      ? 'bg-emerald-50 text-[#0D5C46] border-[#0D5C46]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {cls}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {activeTab === 'PROGRESS' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>Total Murid Kelas {selectedClass}</span>
                    <Users className="w-4 h-4 text-slate-400" />
                  </div>
                  <p className="mt-1.5 text-2xl font-extrabold text-slate-900 tabular-nums">
                    {progressLoading ? '...' : progressSummary?.totalStudents ?? 0}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    {progressSummary?.studentsWithGrades ?? 0} siswa sudah punya nilai
                  </p>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>Rata-rata Nilai Kelas</span>
                    <BookOpen className="w-4 h-4 text-[#0D5C46]" />
                  </div>
                  <p className="mt-1.5 text-2xl font-extrabold text-[#0D5C46] tabular-nums">
                    {progressLoading
                      ? '...'
                      : progressSummary?.averageClassScore !== null &&
                        progressSummary?.averageClassScore !== undefined
                      ? progressSummary.averageClassScore.toFixed(1)
                      : '-'}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    Dari {progressSummary?.totalSubjectsCount ?? 0} mapel ujian terekam
                  </p>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>Perlu Pendampingan</span>
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                  </div>
                  <p className="mt-1.5 text-2xl font-extrabold text-amber-700 tabular-nums">
                    {progressLoading ? '...' : progressSummary?.studentsNeedingSupportCount ?? 0}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Ada mapel di bawah KKM / catatan BK
                  </p>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>Tersinkron Nawasena</span>
                    <Award className="w-4 h-4 text-sky-700" />
                  </div>
                  <p className="mt-1.5 text-2xl font-extrabold text-slate-900 tabular-nums">
                    {progressLoading ? '...' : progressSummary?.nawasenaSyncedCount ?? 0}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    {progressSummary?.highAchieversCount ?? 0} murid berprestasi
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-3">
                <div className="flex flex-col md:flex-row md:items-center gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={`Cari nama atau NISN siswa kelas ${selectedClass}...`}
                      className="w-full min-h-11 pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0D5C46] focus:outline-none text-base sm:text-sm text-slate-900"
                    />
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {(['ALL', 'ASAS', 'ASTS'] as ExamFilter[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setExamFilter(mode)}
                        className={`min-h-10 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border transition-colors ${
                          examFilter === mode
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {mode === 'ALL' ? 'Semua Ujian' : mode}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 border-t border-slate-100">
                  {(
                    [
                      { id: 'ALL', label: 'Semua Status' },
                      { id: 'PERLU_PENDAMPINGAN', label: 'Perlu Pendampingan' },
                      { id: 'BERPRESTASI', label: 'Berprestasi' },
                      { id: 'BAIK', label: 'Perkembangan Baik' },
                    ] as { id: ProgressStatusFilter; label: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setStatusFilter(item.id)}
                      className={`min-h-9 px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors ${
                        statusFilter === item.id
                          ? 'bg-emerald-50 text-[#0D5C46] border-[#0D5C46]'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
              {progressLoading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {[1, 2, 3, 4].map((idx) => (
                    <div
                      key={idx}
                      className="bg-white rounded-xl border border-slate-200 p-4 animate-pulse space-y-3"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-full bg-slate-200" />
                        <div className="flex-1 space-y-2">
                          <div className="h-4 w-2/3 bg-slate-200 rounded" />
                          <div className="h-3 w-1/3 bg-slate-100 rounded" />
                        </div>
                      </div>
                      <div className="h-12 bg-slate-100 rounded-lg" />
                    </div>
                  ))}
                </div>
              ) : progressError ? (
                <div className="bg-white rounded-xl border border-rose-200 p-6 text-center space-y-3">
                  <AlertTriangle className="w-8 h-8 text-rose-600 mx-auto" />
                  <p className="text-sm font-semibold text-rose-800">{progressError}</p>
                  <button
                    type="button"
                    onClick={() => void loadProgress()}
                    className="inline-flex items-center gap-2 min-h-11 px-4 py-2 rounded-xl bg-[#0D5C46] text-white text-sm font-bold"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Coba Muat Ulang
                  </button>
                </div>
              ) : filteredProgressStudents.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-2">
                  <Users className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-bold text-slate-700">
                    Tidak ada data murid yang cocok di Kelas {selectedClass}
                  </p>
                  <p className="text-xs text-slate-500">
                    Ubah kata kunci pencarian, jenis ujian, atau filter status perkembangan.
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
                        className="text-left bg-white rounded-xl border border-slate-200 hover:border-[#0D5C46] p-4 transition-colors flex flex-col justify-between gap-3 group"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            {student.avatarUrl ? (
                              <img
                                src={student.avatarUrl}
                                alt={student.fullName}
                                className="w-11 h-11 rounded-full object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-full bg-emerald-50 border border-emerald-200 text-[#0D5C46] font-extrabold text-sm flex items-center justify-center shrink-0">
                                {getInitials(student.fullName)}
                              </div>
                            )}
                            <div className="min-w-0">
                              <h3 className="text-sm font-extrabold text-slate-900 truncate group-hover:text-[#0D5C46]">
                                {student.fullName}
                              </h3>
                              <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                                {student.nisn ? `NISN ${student.nisn}` : `NIS ${student.nis || '-'}`} •{' '}
                                Kelas {student.className}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold border shrink-0 ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-slate-100">
                          <div className="bg-slate-50 rounded-lg px-2.5 py-2">
                            <p className="text-[10px] font-semibold text-slate-500">Rata-rata</p>
                            <p className="text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
                              {student.averageScore !== null ? student.averageScore.toFixed(1) : '-'}
                            </p>
                            <p className="text-[10px] text-slate-500 tabular-nums">
                              {student.gradedSubjectsCount} mapel
                            </p>
                          </div>

                          <div className="bg-slate-50 rounded-lg px-2.5 py-2">
                            <p className="text-[10px] font-semibold text-slate-500">Poin Nawasena</p>
                            <p
                              className={`text-sm font-extrabold tabular-nums mt-0.5 ${
                                student.nawasenaPoints >= 0 ? 'text-[#0D5C46]' : 'text-rose-700'
                              }`}
                            >
                              {student.nawasenaPoints > 0 ? `+${student.nawasenaPoints}` : student.nawasenaPoints}
                            </p>
                            <p className="text-[10px] text-slate-500 truncate">
                              {student.syncedWithNawasena ? 'Aktif di portal' : 'Belum sync'}
                            </p>
                          </div>

                          <div className="bg-slate-50 rounded-lg px-2.5 py-2">
                            <p className="text-[10px] font-semibold text-slate-500">Remedial &amp; BK</p>
                            <p
                              className={`text-sm font-extrabold tabular-nums mt-0.5 ${
                                student.remedialSubjectsCount > 0 ? 'text-amber-700' : 'text-slate-900'
                              }`}
                            >
                              {student.remedialSubjectsCount} / {student.counselingCount} BK
                            </p>
                            <p className="text-[10px] text-slate-500 truncate">
                              {student.latestCounselingDate
                                ? formatDateShort(student.latestCounselingDate)
                                : 'Aman'}
                            </p>
                          </div>
                        </div>

                        {student.attentionReasons.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                            <HeartHandshake className="w-3.5 h-3.5 shrink-0 text-amber-700" />
                            <span className="truncate">{student.attentionReasons[0]}</span>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {activeTab === 'NAWASENA' && (
            <div className="space-y-3">
              <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Portal Siswa Nawasena Terintegrasi
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pantau langsung tampilan aplikasi siswa &amp; Arena Belajar Nawasena untuk Kelas{' '}
                    {selectedClass}.
                  </p>
                </div>
                {onOpenStudentRoom && (
                  <button
                    type="button"
                    onClick={onOpenStudentRoom}
                    className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl bg-[#0D5C46] text-white text-xs font-bold shrink-0"
                  >
                    <Globe className="w-4 h-4" />
                    Buka Ruang Murid Lengkap
                  </button>
                )}
              </div>

              <NawasenaEmbedFrame
                baseUrl={progressSummary?.nawasenaUrl}
                connectedLabel={
                  progressSummary?.nawasenaConnected
                    ? `Tersambung • ${progressSummary.nawasenaSyncedCount} murid kelas ${selectedClass} terhubung ke Nawasena`
                    : 'Tersambung ke nawasena-platform-siswa.vercel.app'
                }
              />
            </div>
          )}

          {activeTab === 'LEGACY_PLAN' && (
            <div className="space-y-4">
              {selectedClass !== '9A' && selectedClass !== '9B' && !selectedClass.includes('9') && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
                  <span>
                    Rencana studi kelulusan difokuskan untuk jenjang Kelas 9 (saat ini melihat Kelas{' '}
                    <strong>{selectedClass}</strong>). Data tetap tersimpan jika siswa sudah mengisi.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <p className="text-xs font-semibold text-slate-500">Total Siswa</p>
                  <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
                    {overview ? overview.totalStudents : '-'}
                  </p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <p className="text-xs font-semibold text-slate-500">Sudah Mengisi</p>
                  <p className="mt-1 text-2xl font-extrabold text-sky-700 tabular-nums">
                    {overview ? Math.max(0, overview.totalStudents - overview.stats.draft) : '-'}
                  </p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <p className="text-xs font-semibold text-slate-500">Menunggu Verifikasi</p>
                  <p className="mt-1 text-2xl font-extrabold text-amber-700 tabular-nums">
                    {overview ? overview.stats.pendingVerification + overview.stats.submitted : '-'}
                  </p>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-3.5">
                  <p className="text-xs font-semibold text-slate-500">Terverifikasi</p>
                  <p className="mt-1 text-2xl font-extrabold text-[#0D5C46] tabular-nums">
                    {overview ? overview.stats.verified : '-'}
                  </p>
                </div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-col sm:flex-row gap-3 justify-between">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { key: 'all', label: 'Semua' },
                      { key: 'pending', label: 'Menunggu' },
                      { key: 'verified', label: 'Terverifikasi' },
                      { key: 'needs_revision', label: 'Revisi' },
                      { key: 'unfilled', label: 'Belum Isi' },
                    ] as { key: PlanFilterStatus; label: string }[]
                  ).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setPlanFilter(f.key)}
                      className={`min-h-10 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                        planFilter === f.key
                          ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <div className="relative sm:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={planSearch}
                    onChange={(e) => setPlanSearch(e.target.value)}
                    placeholder="Cari nama / NISN siswa..."
                    className="w-full min-h-10 pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-base sm:text-sm focus:bg-white focus:border-[#0D5C46] focus:outline-none"
                  />
                </div>
              </div>

              {planLoading ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                  Memuat data rencana studi Kelas {selectedClass}...
                </div>
              ) : planError ? (
                <div className="bg-white rounded-xl border border-rose-200 p-6 text-center space-y-3">
                  <p className="text-sm font-semibold text-rose-700">{planError}</p>
                  <button
                    type="button"
                    onClick={() => void loadLegacyPlans()}
                    className="min-h-11 px-4 py-2 rounded-xl bg-[#0D5C46] text-white text-xs font-bold"
                  >
                    Coba Lagi
                  </button>
                </div>
              ) : filteredPlanStudents.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                  Tidak ada siswa dengan filter rencana studi yang dipilih.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredPlanStudents.map((s) => {
                    const stBadge = s.plan?.status ? PLAN_STATUS_LABELS[s.plan.status] : null;
                    return (
                      <div
                        key={s.id}
                        className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-extrabold text-slate-900">{s.fullName}</p>
                            {stBadge ? (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${stBadge.className}`}
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                {stBadge.label}
                              </span>
                            ) : (
                              <span className="inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                                Belum Mengisi
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-1 tabular-nums">
                            NISN: {s.nisn || '-'} • Sekolah Tujuan:{' '}
                            <strong className="text-slate-700">
                              {s.plan?.firstChoice?.schoolName || 'Belum diisi'}
                            </strong>
                            {s.plan?.firstChoice?.majorName ? ` (${s.plan.firstChoice.majorName})` : ''}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setEditingPlanStudent(s)}
                            className="inline-flex items-center justify-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Isi / Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDetailStudentId(s.id)}
                            className="inline-flex items-center justify-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl bg-[#0D5C46] text-white text-xs font-bold"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Detail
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

        <footer className="bg-white border-t border-slate-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shrink-0 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (activeTab === 'PROGRESS') void loadProgress();
              else if (activeTab === 'LEGACY_PLAN') void loadLegacyPlans();
            }}
            disabled={progressLoading || planLoading || activeTab === 'NAWASENA'}
            className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-bold text-slate-700"
          >
            <RefreshCw
              className={`w-4 h-4 ${(progressLoading || planLoading) ? 'animate-spin' : ''}`}
            />
            Perbarui Data
          </button>

          <div className="flex items-center gap-2">
            {onOpenStudentRoom && (
              <button
                type="button"
                onClick={onOpenStudentRoom}
                className="sm:hidden inline-flex items-center justify-center gap-1.5 min-h-11 px-3.5 py-2 rounded-xl border border-[#0D5C46] text-[#0D5C46] bg-emerald-50 text-xs font-bold"
              >
                <Globe className="w-4 h-4" />
                Ruang Murid
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center min-h-11 px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
            >
              Tutup
            </button>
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
