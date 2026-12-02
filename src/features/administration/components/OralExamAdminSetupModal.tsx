/**
 * SMART ABSENSI GURU - PENGATURAN PENGUJI & PENEMPATAN UJIAN LISAN (KHUSUS ADMIN)
 * Memungkinkan Admin/Operator/Panitia menetapkan siapa yang menjadi penguji,
 * ruangan, kelas, mata uji (Bahasa / BTQ), dan daftar siswa per kelompok penguji.
 * Disinkronkan ke Cloud Supabase agar Guru tinggal siap pakai di HP masing-masing.
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Check,
  ClipboardList,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  SagaBookMaterialIcon,
  SagaCalendarAgendaIcon,
  SagaOralExamIcon,
  SagaPrinterIcon,
} from '../../../components/ui/SagaServiceIcons';
import { useAuthStore } from '../../../store/useAuthStore';
import { useToastStore } from '../../../store/useToastStore';
import { AdministrationRepository } from '../../../repositories/AdministrationRepository';
import { OralExamAssignmentRepository } from '../../../repositories/OralExamAssignmentRepository';
import { StudentRepository } from '../../../repositories/StudentRepository';
import { AuditLogger } from '../../../services/audit-logger.service';
import {
  getDefaultOralExamAssignments,
  hydrateOralExamAssignmentsWithTeachers,
} from '../../../data/oral-exam-groups';
import { areClassCodesEqual, normalizeClassCode } from '../../../utils/class.utils';
import type { StudentItem, UserProfile } from '../../../types/database.types';
import {
  DEFAULT_BAHASA_CRITERIA,
  DEFAULT_BTQ_CRITERIA,
  getEffectiveStudentBtqScope,
  ORAL_EXAM_SCHEDULE_LABEL,
  resolveCriteriaLabels,
  type OralExamAssignment,
  type OralExamBahasaScope,
  type OralExamBtqScope,
  type OralExamCriteriaLabels,
  type OralExamTrack,
} from '../../../types/oral-exam.types';
import { summarizeStudentBtqScopes } from '../../../utils/oral-exam-scoring.utils';
import { WebSelect, type WebSelectOption } from '../../../components/ui/WebSelect';

export interface OralExamAdminSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  academicYear?: string;
  displayMode?: 'page' | 'modal';
}

const AVAILABLE_CLASSES = ['7', '8A', '8B', '9A', '9B', 'SMA', '10', '11', '12'];

export const OralExamAdminSetupModal: React.FC<OralExamAdminSetupModalProps> = ({
  isOpen,
  onClose,
  academicYear: propAcademicYear,
  displayMode = 'page',
}) => {
  const { user, token } = useAuthStore();
  const { showToast } = useToastStore();

  const activeAcademicYear = useMemo(
    () => propAcademicYear || AdministrationRepository.getActiveAcademicYear(),
    [propAcademicYear]
  );

  const [assignments, setAssignments] = useState<OralExamAssignment[]>([]);
  const [teachers, setTeachers] = useState<UserProfile[]>([]);
  const [masterStudents, setMasterStudents] = useState<StudentItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isExportingDocs, setIsExportingDocs] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [syncedWithStaffCount, setSyncedWithStaffCount] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');

  // Focused edit state
  const [editingGroup, setEditingGroup] = useState<OralExamAssignment | null>(null);
  const [useManualExaminerInput, setUseManualExaminerInput] = useState(false);
  const [manualStudentDraft, setManualStudentDraft] = useState('');
  const [showMasterPicker, setShowMasterPicker] = useState(false);
  const [selectedMasterIds, setSelectedMasterIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (displayMode !== 'modal' || !isOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, displayMode]);

  const loadAllData = useCallback(async (preserveEditing = false) => {
    if (!preserveEditing) setIsLoading(true);
    try {
      const [loadedAssignments, loadedStaff, loadedStudents] = await Promise.all([
        OralExamAssignmentRepository.getAssignments(activeAcademicYear, token || undefined),
        OralExamAssignmentRepository.getStaffDirectory(token || ''),
        StudentRepository.getStudents(token || '').catch(() => []),
      ]);
      const hydrated = hydrateOralExamAssignmentsWithTeachers(loadedAssignments, loadedStaff);
      const changedCount = hydrated.reduce((acc, item, idx) => {
        const orig = loadedAssignments[idx];
        if (
          !orig ||
          orig.examinerUserId !== item.examinerUserId ||
          orig.examinerName !== item.examinerName ||
          (orig.examinerNpp || null) !== (item.examinerNpp || null)
        ) {
          return acc + 1;
        }
        return acc;
      }, 0);

      setTeachers(loadedStaff);
      setMasterStudents(loadedStudents || []);
      if (!preserveEditing) {
        setAssignments(hydrated);
        setSyncedWithStaffCount(changedCount);
        setHasUnsavedChanges(changedCount > 0);
        setEditingGroup(null);
      } else {
        setAssignments((prev) => hydrateOralExamAssignmentsWithTeachers(prev, loadedStaff));
      }
    } finally {
      if (!preserveEditing) setIsLoading(false);
    }
  }, [activeAcademicYear, token]);

  useEffect(() => {
    if (!isOpen) return;
    loadAllData(false);
    const handleTeachersUpdated = () => {
      loadAllData(true);
    };
    window.addEventListener('smart_absensi_teachers_updated', handleTeachersUpdated);
    return () => {
      window.removeEventListener('smart_absensi_teachers_updated', handleTeachersUpdated);
    };
  }, [isOpen, loadAllData]);

  const teacherSelectOptions = useMemo<WebSelectOption[]>(
    () => [
      {
        value: '',
        label: teachers.length > 0 ? 'Pilih Guru / Staf Penguji' : 'Data Manajemen Guru belum dimuat',
      },
      ...teachers.map((t) => {
        const subj = Array.isArray(t.teaching_assignment)
          ? t.teaching_assignment.join(', ')
          : t.teaching_assignment;
        const detail = subj || t.position || t.role;
        return {
          value: t.id,
          label: t.full_name,
          subtitle: detail ? `${detail}${t.nip ? ` • NPP ${t.nip}` : ''}` : undefined,
        };
      }),
    ],
    [teachers]
  );

  const classSelectOptions = useMemo<WebSelectOption[]>(
    () =>
      AVAILABLE_CLASSES.map((c) => ({
        value: c,
        label: c === 'SMA' ? 'SMA (Gabungan)' : `Kelas ${c}`,
      })),
    []
  );

  const bahasaScopeOptions = useMemo<WebSelectOption[]>(
    () => [
      { value: 'ENGLISH_ONLY', label: 'Bahasa Inggris Saja' },
      { value: 'ARABIC_ONLY', label: 'Bahasa Arab Saja' },
      { value: 'BOTH', label: 'Bahasa Inggris & Bahasa Arab' },
    ],
    []
  );

  const btqScopeOptions = useMemo<WebSelectOption[]>(
    () => [
      { value: 'BTQ_ONLY', label: 'BTQ Saja' },
      { value: 'HAFALAN_ONLY', label: 'Hafalan Saja' },
      { value: 'BOTH', label: 'BTQ & Hafalan (Keduanya)' },
    ],
    []
  );

  const selectedEditingTeacher = useMemo(
    () => (editingGroup?.examinerUserId ? teachers.find((t) => t.id === editingGroup.examinerUserId) || null : null),
    [teachers, editingGroup?.examinerUserId]
  );

  const filteredAssignments = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return assignments;
    return assignments.filter(
      (a) =>
        a.examinerName.toLowerCase().includes(q) ||
        a.roomNumber.toLowerCase().includes(q) ||
        a.className.toLowerCase().includes(q) ||
        a.students.some((s) => s.studentName.toLowerCase().includes(q))
    );
  }, [assignments, searchTerm]);

  const masterStudentsForEditingClass = useMemo(() => {
    if (!editingGroup) return [];
    const target = editingGroup.className;
    const normTarget = normalizeClassCode(target);
    return masterStudents.filter((st) => {
      if (areClassCodesEqual(st.className, target)) return true;
      const normSt = normalizeClassCode(st.className);
      if (normTarget === '7' && (normSt === '7' || normSt === '7A' || normSt === '7B')) return true;
      return false;
    });
  }, [editingGroup, masterStudents]);

  const handleSaveToCloud = async () => {
    setIsSaving(true);
    try {
      const ok = await OralExamAssignmentRepository.saveAssignments(
        assignments,
        activeAcademicYear,
        token || undefined
      );
      if (!ok) {
        showToast(
          'error',
          'Gagal Menyimpan ke Server',
          'Pastikan Anda masuk sebagai Admin/Operator yang aktif lalu coba kembali.'
        );
        return;
      }
      setHasUnsavedChanges(false);
      setSyncedWithStaffCount(0);
      await AuditLogger.log({
        actorId: user?.id || 'admin',
        actorRole: user?.role || 'ADMIN',
        actionType: 'UPDATE_SETTINGS',
        targetEntity: 'Oral_Exam_Assignments',
        newValue: JSON.stringify({ count: assignments.length, academicYear: activeAcademicYear }),
        reason: 'Pengaturan penguji dan penempatan siswa ujian lisan',
      }).catch(() => {});
      showToast(
        'success',
        'Penempatan Penguji Tersimpan!',
        'Guru penguji sekarang dapat langsung membuka menu Ujian Lisan dan siap menilai di HP.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const resolveCurrentSemester = (): 'GANJIL' | 'GENAP' => {
    const m = new Date().getMonth() + 1;
    return m >= 7 ? 'GANJIL' : 'GENAP';
  };

  const handleExportSingleAssignment = async (
    grp: OralExamAssignment,
    format: 'DOCX' | 'PDF'
  ) => {
    try {
      setIsExportingDocs(true);
      const { buildSessionsFromAssignments, OralExamDocxService } = await import('../../../lib/oral-exam-docx.lib');
      const sheets = buildSessionsFromAssignments([grp], {
        academicYear: activeAcademicYear,
        semester: resolveCurrentSemester(),
      });
      if (sheets.length === 0) {
        showToast('info', 'Belum Ada Mata Uji', 'Aktifkan minimal 1 jalur ujian (Bahasa atau BTQ) pada penguji ini.');
        return;
      }

      if (format === 'DOCX') {
        OralExamDocxService.exportBatchToDocx(sheets, {
          mode: 'BLANK',
          filename: `Format_Penilaian_${grp.roomNumber || grp.className}_${grp.examinerName || 'Penguji'}`,
        });
        showToast('success', 'Format Word (.docx) Diunduh', `${grp.examinerName || grp.roomNumber} siap diisi/dicetak.`);
      } else {
        const { OralExamExportService } = await import('../../../lib/oral-exam-export.lib');
        await OralExamExportService.exportBatchToPdf(sheets, {
          mode: 'BLANK',
          filename: `Format_Penilaian_${grp.roomNumber || grp.className}_${grp.examinerName || 'Penguji'}`,
        });
        showToast('success', 'Format PDF Resmi Diunduh', `${grp.examinerName || grp.roomNumber} siap dicetak A4.`);
      }
    } catch (err) {
      console.error('Failed to export oral exam assignment format:', err);
      showToast('error', 'Gagal Mengunduh Format', 'Terjadi kesalahan saat menyiapkan file penilaian.');
    } finally {
      setIsExportingDocs(false);
    }
  };

  const handleExportAllAssignments = async (format: 'DOCX' | 'PDF') => {
    try {
      setIsExportingDocs(true);
      const { buildSessionsFromAssignments, OralExamDocxService } = await import('../../../lib/oral-exam-docx.lib');
      const sheets = buildSessionsFromAssignments(assignments, {
        academicYear: activeAcademicYear,
        semester: resolveCurrentSemester(),
      });
      if (sheets.length === 0) {
        showToast('info', 'Belum Ada Penguji Aktif', 'Aktifkan minimal 1 kelompok penguji sebelum mengunduh bundel.');
        return;
      }

      if (format === 'DOCX') {
        OralExamDocxService.exportBatchToDocx(sheets, {
          mode: 'BLANK',
          label: 'Lengkap_Semua_Penguji',
        });
        showToast('success', 'Bundel .docx Semua Penguji Diunduh', `${sheets.length} lembar format penilaian siap dicetak.`);
      } else {
        const { OralExamExportService } = await import('../../../lib/oral-exam-export.lib');
        await OralExamExportService.exportBatchToPdf(sheets, {
          mode: 'BLANK',
          label: 'Lengkap_Semua_Penguji',
        });
        showToast('success', 'Bundel .pdf Semua Penguji Diunduh', `${sheets.length} lembar format penilaian A4 siap cetak.`);
      }
    } catch (err) {
      console.error('Failed to export all oral exam formats:', err);
      showToast('error', 'Gagal Mengunduh Bundel', 'Terjadi kesalahan saat memproses file.');
    } finally {
      setIsExportingDocs(false);
    }
  };

  const handleExportAttendance = async (
    targetAssignments: OralExamAssignment[],
    format: 'DOCX' | 'PDF',
    singleLabel?: string
  ) => {
    if (targetAssignments.length === 0) {
      showToast('info', 'Belum Ada Kelompok Penguji', 'Tambahkan atau aktifkan kelompok penguji terlebih dahulu.');
      return;
    }
    try {
      setIsExportingDocs(true);
      const safeTarget = targetAssignments.map((grp) => ({
        ...grp,
        academicYear: grp.academicYear || activeAcademicYear,
      }));
      if (format === 'DOCX') {
        const { OralExamDocxService } = await import('../../../lib/oral-exam-docx.lib');
        OralExamDocxService.exportAttendanceBatchToDocx(safeTarget, {
          label: 'Lengkap_Semua_Penguji',
        });
        showToast(
          'success',
          'Daftar Hadir Word (.docx) Diunduh',
          singleLabel
            ? `${singleLabel} siap dicetak.`
            : `${safeTarget.length} lembar daftar hadir penguji siap dicetak.`
        );
      } else {
        const { OralExamExportService } = await import('../../../lib/oral-exam-export.lib');
        await OralExamExportService.exportAttendanceBatchToPdf(safeTarget, {
          label: 'Lengkap_Semua_Penguji',
        });
        showToast(
          'success',
          'Daftar Hadir PDF Resmi Diunduh',
          singleLabel
            ? `${singleLabel} siap dicetak A4.`
            : `${safeTarget.length} lembar daftar hadir A4 siap dicetak.`
        );
      }
    } catch (err) {
      console.error('Failed to export oral exam attendance sheet:', err);
      showToast('error', 'Gagal Mengunduh Daftar Hadir', 'Terjadi kesalahan saat menyiapkan Daftar Hadir Ujian Lisan.');
    } finally {
      setIsExportingDocs(false);
    }
  };

  const handleResetDefaults = () => {
    const defaults = getDefaultOralExamAssignments(activeAcademicYear, teachers);
    setAssignments(defaults);
    const linked = defaults.filter((d) => Boolean(d.examinerUserId)).length;
    setSyncedWithStaffCount(linked);
    setHasUnsavedChanges(true);
    showToast(
      'info',
      'Dimuat ke 12 Kelompok Resmi',
      linked > 0
        ? `${linked} nama penguji otomatis disinkronkan dari Manajemen Guru & Staf. Tekan Simpan untuk menerapkan.`
        : 'Tekan "Simpan Penempatan ke Server" untuk menerapkan pengaturan resmi ke semua perangkat guru.'
    );
  };

  const handleAddNewGroup = () => {
    const newGrp: OralExamAssignment = {
      id: `oral_grp_custom_${Date.now()}`,
      examinerUserId: null,
      examinerName: '',
      examinerNpp: null,
      roomNumber: 'Ruang 01',
      className: '7',
      examTracks: ['BAHASA', 'BTQ'],
      bahasaScope: 'ENGLISH_ONLY',
      btqScope: 'BOTH',
      bahasaCriteria: [...DEFAULT_BAHASA_CRITERIA],
      btqCriteria: [...DEFAULT_BTQ_CRITERIA],
      students: [],
      academicYear: activeAcademicYear,
      isActive: true,
      updatedAt: new Date().toISOString(),
    };
    setEditingGroup(newGrp);
    setUseManualExaminerInput(false);
    setManualStudentDraft('');
    setShowMasterPicker(false);
  };

  const handleSelectTeacherForGroup = (teacherId: string) => {
    if (!editingGroup) return;
    if (!teacherId) {
      setEditingGroup({ ...editingGroup, examinerUserId: null, examinerNpp: null });
      return;
    }
    const found = teachers.find((t) => t.id === teacherId);
    if (found) {
      setEditingGroup({
        ...editingGroup,
        examinerUserId: found.id,
        examinerName: found.full_name,
        examinerNpp: found.nip || null,
      });
      setUseManualExaminerInput(false);
    }
  };

  const handleToggleTrack = (track: OralExamTrack) => {
    if (!editingGroup) return;
    const exists = editingGroup.examTracks.includes(track);
    const nextTracks = exists
      ? editingGroup.examTracks.filter((t) => t !== track)
      : [...editingGroup.examTracks, track];
    if (nextTracks.length === 0) {
      showToast('warning', 'Minimal 1 Jenis Ujian', 'Pilih minimal Ujian Bahasa atau Ujian BTQ.');
      return;
    }
    setEditingGroup({ ...editingGroup, examTracks: nextTracks });
  };

  const handleAddManualStudentToGroup = () => {
    if (!editingGroup) return;
    const clean = manualStudentDraft.trim();
    if (!clean) return;
    const nextStudents = [
      ...editingGroup.students,
      {
        studentId: `oral_std_${Date.now()}_${editingGroup.students.length + 1}`,
        studentName: clean,
        className: editingGroup.className,
      },
    ];
    setEditingGroup({ ...editingGroup, students: nextStudents });
    setManualStudentDraft('');
  };

  const handleApplyMasterStudents = () => {
    if (!editingGroup) return;
    const existingNames = new Set(editingGroup.students.map((s) => s.studentName.trim().toLowerCase()));
    const toAdd = masterStudentsForEditingClass
      .filter((st) => selectedMasterIds.has(st.id) && !existingNames.has(st.fullName.trim().toLowerCase()))
      .map((st) => ({
        studentId: st.id,
        studentName: st.fullName,
        nisn: st.nisn || undefined,
        className: st.className || editingGroup.className,
      }));
    setEditingGroup({
      ...editingGroup,
      students: [...editingGroup.students, ...toAdd],
    });
    setShowMasterPicker(false);
    setSelectedMasterIds(new Set());
  };

  const handleApplyGroupEdits = () => {
    if (!editingGroup) return;
    if (!editingGroup.examinerName.trim()) {
      showToast('error', 'Nama Penguji Wajib Diisi', 'Pilih akun guru atau ketik nama penguji.');
      return;
    }
    const cleanGroup: OralExamAssignment = {
      ...editingGroup,
      examinerName: editingGroup.examinerName.trim(),
      roomNumber: editingGroup.roomNumber.trim() || 'Ruang 01',
      bahasaCriteria: resolveCriteriaLabels(editingGroup.bahasaCriteria, 'BAHASA'),
      btqCriteria: resolveCriteriaLabels(editingGroup.btqCriteria, 'BTQ'),
      updatedAt: new Date().toISOString(),
    };
    setAssignments((prev) => {
      const idx = prev.findIndex((a) => a.id === cleanGroup.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = cleanGroup;
        return next;
      }
      return [cleanGroup, ...prev];
    });
    setHasUnsavedChanges(true);
    setEditingGroup(null);
  };

  const handleDeleteGroup = (groupId: string) => {
    setAssignments((prev) => prev.filter((a) => a.id !== groupId));
    setHasUnsavedChanges(true);
  };

  if (!isOpen) return null;

  const isPageMode = displayMode === 'page';

  const setupContent = (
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
            onClick={() => (editingGroup ? setEditingGroup(null) : onClose())}
            aria-label={editingGroup ? 'Kembali ke daftar kelompok' : 'Kembali'}
            className="w-11 h-11 -ml-1.5 rounded-xl flex items-center justify-center text-slate-700 hover:bg-slate-100 active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 id="oral-admin-setup-title" className="text-sm sm:text-base font-bold text-[#0F172A] truncate">
              {editingGroup ? 'Atur Penguji & Peserta' : 'Pengaturan Penguji Ujian Lisan'}
            </h2>
            <p className="text-[11px] text-slate-600 truncate">
              {editingGroup
                ? `${editingGroup.roomNumber} • Kelas ${editingGroup.className}`
                : `TA ${activeAcademicYear} • Guru siap pakai sesuai penempatan ini`}
            </p>
          </div>
        </div>

        {!isPageMode && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Pengaturan Penguji"
            className="w-11 h-11 rounded-xl hidden md:flex items-center justify-center text-slate-500 hover:text-[#0F172A] hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </header>

      {/* 2. SCROLLABLE CONTENT */}
      <div className={isPageMode ? '' : 'flex-1 overflow-y-auto overscroll-contain px-4 py-4'}>
        <div className={isPageMode ? 'w-full max-w-3xl mx-auto space-y-4' : 'w-full max-w-2xl mx-auto space-y-4'}>
            {isLoading ? (
              <div className="p-8 rounded-2xl bg-white border border-slate-200 text-center space-y-2">
                <Loader2 className="w-6 h-6 animate-spin text-[#0D5C46] mx-auto" />
                <p className="text-xs font-semibold text-slate-600">
                  Memuat daftar penguji &amp; data siswa...
                </p>
              </div>
            ) : editingGroup ? (
              /* ==================== SUB-VIEW: EDIT GROUP ==================== */
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      1. Pilih Penguji (Dari Manajemen Guru &amp; Staf)
                    </h3>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                      {teachers.length} Guru &amp; Staf Terdaftar
                    </span>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Nama Guru / Staf Penguji
                    </label>
                    <WebSelect
                      ariaLabel="Pilih Guru atau Staf Penguji"
                      searchable
                      searchPlaceholder="Ketik nama guru, NPP, atau mapel..."
                      emptyText="Guru atau staf tidak ditemukan."
                      value={editingGroup.examinerUserId || ''}
                      onChange={handleSelectTeacherForGroup}
                      options={teacherSelectOptions}
                    />
                  </div>

                  {selectedEditingTeacher && (
                    <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-extrabold text-emerald-950 truncate">
                          {selectedEditingTeacher.full_name}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-bold inline-flex items-center gap-1">
                          <UserCheck className="w-3 h-3" /> Tersinkron Manajemen Guru &amp; Staf
                        </span>
                      </div>
                      <p className="text-[11px] text-emerald-900/80">
                        NPP: <strong>{selectedEditingTeacher.nip || 'Belum diisi'}</strong> • Peran:{' '}
                        <strong>{selectedEditingTeacher.role}</strong>
                        {selectedEditingTeacher.position ? ` (${selectedEditingTeacher.position})` : ''}
                      </p>
                    </div>
                  )}

                  {!useManualExaminerInput ? (
                    <button
                      type="button"
                      onClick={() => setUseManualExaminerInput(true)}
                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 underline cursor-pointer"
                    >
                      Atau ketik nama manual (jika penguji tamu belum punya akun)
                    </button>
                  ) : (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold text-slate-700">
                          Nama Penguji Manual / Khusus
                        </label>
                        {selectedEditingTeacher && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingGroup({
                                ...editingGroup,
                                examinerName: selectedEditingTeacher.full_name,
                                examinerNpp: selectedEditingTeacher.nip || null,
                              });
                              setUseManualExaminerInput(false);
                            }}
                            className="text-[11px] font-bold text-[#0D5C46] hover:underline cursor-pointer"
                          >
                            Gunakan Nama Manajemen Guru
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={editingGroup.examinerName}
                        onChange={(e) => setEditingGroup({ ...editingGroup, examinerName: e.target.value })}
                        placeholder="Ketik nama penguji..."
                        className="w-full h-11 px-3.5 bg-white border border-slate-300 rounded-xl text-base sm:text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">Ruangan</label>
                      <input
                        type="text"
                        value={editingGroup.roomNumber}
                        onChange={(e) => setEditingGroup({ ...editingGroup, roomNumber: e.target.value })}
                        placeholder="Ruang 01"
                        className="w-full min-w-0 h-11 px-3.5 bg-white border border-slate-300 rounded-xl text-base sm:text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">Kelas</label>
                      <WebSelect
                        ariaLabel="Pilih Kelas"
                        value={editingGroup.className}
                        onChange={(val) => setEditingGroup({ ...editingGroup, className: val })}
                        options={classSelectOptions}
                      />
                    </div>
                  </div>
                </div>

                {/* Section 2: Exam Types */}
                <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    2. Mata Uji yang Ditugaskan
                  </h3>

                  <div className="p-3 rounded-xl border border-slate-200 space-y-2.5">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-xs sm:text-sm font-bold text-[#0F172A] flex items-center gap-2">
                        <SagaOralExamIcon className="w-5 h-5 shrink-0" />
                        <span>Ujian Lisan Bahasa (3 Kriteria • 0–100)</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={editingGroup.examTracks.includes('BAHASA')}
                        onChange={() => handleToggleTrack('BAHASA')}
                        className="w-5 h-5 accent-[#0D5C46] cursor-pointer"
                      />
                    </label>
                    {editingGroup.examTracks.includes('BAHASA') && (
                      <div className="space-y-2.5">
                        <WebSelect
                          ariaLabel="Cakupan Mata Pelajaran Bahasa"
                          value={editingGroup.bahasaScope}
                          onChange={(val) =>
                            setEditingGroup({
                              ...editingGroup,
                              bahasaScope: val as OralExamBahasaScope,
                            })
                          }
                          options={bahasaScopeOptions}
                        />

                        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-slate-700">
                              3 Kriteria Penilaian Bahasa (Skala 0–100)
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setEditingGroup({
                                  ...editingGroup,
                                  bahasaCriteria: [...DEFAULT_BAHASA_CRITERIA],
                                })
                              }
                              className="text-[11px] font-bold text-[#0D5C46] hover:underline cursor-pointer"
                            >
                              Reset Default
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {[0, 1, 2].map((idx) => {
                              const currentLabels = editingGroup.bahasaCriteria || DEFAULT_BAHASA_CRITERIA;
                              return (
                                <input
                                  key={`bahasa_crit_${idx}`}
                                  type="text"
                                  value={currentLabels[idx] ?? ''}
                                  onChange={(e) => {
                                    const next: OralExamCriteriaLabels = [
                                      currentLabels[0] ?? DEFAULT_BAHASA_CRITERIA[0],
                                      currentLabels[1] ?? DEFAULT_BAHASA_CRITERIA[1],
                                      currentLabels[2] ?? DEFAULT_BAHASA_CRITERIA[2],
                                    ];
                                    next[idx] = e.target.value;
                                    setEditingGroup({ ...editingGroup, bahasaCriteria: next });
                                  }}
                                  placeholder={`Kriteria ${idx + 1}`}
                                  className="w-full h-10 px-2.5 bg-white border border-slate-300 rounded-lg text-base sm:text-xs font-semibold text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                                />
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="p-3 rounded-xl border border-slate-200 space-y-2.5">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-xs sm:text-sm font-bold text-[#0F172A] flex items-center gap-2">
                        <SagaBookMaterialIcon className="w-5 h-5 shrink-0" />
                        <span>Ujian Mengaji BTQ &amp; Hafalan (3 Kriteria • 0–100)</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={editingGroup.examTracks.includes('BTQ')}
                        onChange={() => handleToggleTrack('BTQ')}
                        className="w-5 h-5 accent-[#0D5C46] cursor-pointer"
                      />
                    </label>
                    {editingGroup.examTracks.includes('BTQ') && (
                      <div className="space-y-2.5">
                        <WebSelect
                          ariaLabel="Cakupan Ujian BTQ atau Hafalan"
                          value={editingGroup.btqScope}
                          onChange={(val) =>
                            setEditingGroup({
                              ...editingGroup,
                              btqScope: val as OralExamBtqScope,
                            })
                          }
                          options={btqScopeOptions}
                        />

                        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-slate-700">
                              3 Kriteria Penilaian BTQ / Hafalan (Skala 0–100)
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setEditingGroup({
                                  ...editingGroup,
                                  btqCriteria: [...DEFAULT_BTQ_CRITERIA],
                                })
                              }
                              className="text-[11px] font-bold text-[#0D5C46] hover:underline cursor-pointer"
                            >
                              Reset Default
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {[0, 1, 2].map((idx) => {
                              const currentLabels = editingGroup.btqCriteria || DEFAULT_BTQ_CRITERIA;
                              return (
                                <input
                                  key={`btq_crit_${idx}`}
                                  type="text"
                                  value={currentLabels[idx] ?? ''}
                                  onChange={(e) => {
                                    const next: OralExamCriteriaLabels = [
                                      currentLabels[0] ?? DEFAULT_BTQ_CRITERIA[0],
                                      currentLabels[1] ?? DEFAULT_BTQ_CRITERIA[1],
                                      currentLabels[2] ?? DEFAULT_BTQ_CRITERIA[2],
                                    ];
                                    next[idx] = e.target.value;
                                    setEditingGroup({ ...editingGroup, btqCriteria: next });
                                  }}
                                  placeholder={`Kriteria ${idx + 1}`}
                                  className="w-full h-10 px-2.5 bg-white border border-slate-300 rounded-lg text-base sm:text-xs font-semibold text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                                />
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                    <span className="text-xs font-bold text-slate-800">Aktifkan Penugasan Penguji Ini</span>
                    <input
                      type="checkbox"
                      checked={editingGroup.isActive}
                      onChange={(e) => setEditingGroup({ ...editingGroup, isActive: e.target.checked })}
                      className="w-5 h-5 accent-emerald-600 cursor-pointer"
                    />
                  </label>
                </div>

                {/* Section 3: Student Placement */}
                <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      3. Siswa Ditempatkan ({editingGroup.students.length} Siswa)
                    </h3>
                    {masterStudentsForEditingClass.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMasterIds(new Set());
                          setShowMasterPicker((prev) => !prev);
                        }}
                        className="h-9 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>{showMasterPicker ? 'Tutup Pilih Master' : 'Ambil dari Master Siswa'}</span>
                      </button>
                    )}
                  </div>

                  {showMasterPicker && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-700">
                          Master Kelas {editingGroup.className} ({masterStudentsForEditingClass.length})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedMasterIds(new Set(masterStudentsForEditingClass.map((s) => s.id)))
                          }
                          className="text-xs font-bold text-[#0D5C46] hover:underline cursor-pointer"
                        >
                          Pilih Semua
                        </button>
                      </div>
                      <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                        {masterStudentsForEditingClass.map((st) => {
                          const checked = selectedMasterIds.has(st.id);
                          return (
                            <label
                              key={st.id}
                              className="flex items-center gap-2 p-2 rounded-lg bg-white border border-slate-200 text-xs font-semibold cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  setSelectedMasterIds((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(st.id)) next.delete(st.id);
                                    else next.add(st.id);
                                    return next;
                                  });
                                }}
                                className="w-4 h-4 accent-[#0D5C46]"
                              />
                              <span className="truncate">{st.fullName}</span>
                            </label>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={handleApplyMasterStudents}
                        disabled={selectedMasterIds.size === 0}
                        className="w-full h-11 rounded-xl saga-btn-primary disabled:opacity-40 text-xs font-bold cursor-pointer"
                      >
                        Tambahkan {selectedMasterIds.size} Siswa Terpilih
                      </button>
                    </div>
                  )}

                  {/* Add Manual Student Row */}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={manualStudentDraft}
                      onChange={(e) => setManualStudentDraft(e.target.value)}
                      placeholder="Ketik nama siswa tambahan..."
                      className="flex-1 h-11 px-3.5 bg-white border border-slate-300 rounded-xl text-base sm:text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                    />
                    <button
                      type="button"
                      onClick={handleAddManualStudentToGroup}
                      className="h-11 px-4 rounded-xl saga-btn-primary text-xs font-bold cursor-pointer shrink-0"
                    >
                      Tambah
                    </button>
                  </div>

                  {editingGroup.examTracks.includes('BTQ') && editingGroup.students.length > 0 && (() => {
                    const btqSummary = summarizeStudentBtqScopes(editingGroup.students, editingGroup.btqScope);
                    const applyAllStudentBtqScope = (scopeValue: OralExamBtqScope) => {
                      setEditingGroup({
                        ...editingGroup,
                        btqScope: scopeValue,
                        students: editingGroup.students.map((st) => ({
                          ...st,
                          btqScope: scopeValue,
                        })),
                      });
                    };
                    return (
                      <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-[11px] font-extrabold text-emerald-950">
                            Jalur Mengaji per Siswa ({btqSummary.summaryLabel})
                          </span>
                          <div className="flex items-center gap-1 flex-wrap">
                            {(
                              [
                                { value: 'BTQ_ONLY' as const, label: 'Semua BTQ' },
                                { value: 'HAFALAN_ONLY' as const, label: 'Semua Hafalan' },
                                { value: 'BOTH' as const, label: 'Semua Keduanya' },
                              ]
                            ).map((preset) => (
                              <button
                                key={preset.value}
                                type="button"
                                onClick={() => applyAllStudentBtqScope(preset.value)}
                                className="h-7 px-2 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-300 text-[10px] font-bold text-emerald-900 cursor-pointer"
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <p className="text-[11px] text-emerald-900/80 leading-snug">
                          Atur per nama siswa jika dalam 1 penguji ada siswa yang hanya ikut <strong>BTQ</strong> atau hanya <strong>Hafalan</strong>. Guru penguji akan langsung melihat form sesuai jalur anak tersebut.
                        </p>
                      </div>
                    );
                  })()}

                  {/* Assigned students list */}
                  <div className="border border-slate-200 rounded-xl max-h-80 overflow-y-auto">
                    {editingGroup.students.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500 text-center">
                        Belum ada siswa di kelompok ini.
                      </p>
                    ) : (
                      editingGroup.students.map((st, idx) => {
                        const studentBtqScope = getEffectiveStudentBtqScope(st, editingGroup.btqScope);
                        const hasBtqTrack = editingGroup.examTracks.includes('BTQ');
                        return (
                          <div
                            key={`${st.studentId}_${idx}`}
                            className={`px-3 py-2.5 space-y-2 bg-white ${
                              idx < editingGroup.students.length - 1 ? 'border-b border-slate-100' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-xs min-w-0">
                              <span className="font-semibold text-slate-800 truncate min-w-0 flex-1">
                                {idx + 1}. {st.studentName}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingGroup({
                                    ...editingGroup,
                                    students: editingGroup.students.filter((_, i) => i !== idx),
                                  })
                                }
                                aria-label={`Hapus ${st.studentName}`}
                                className="w-8 h-8 rounded-lg text-rose-500 hover:bg-rose-50 flex items-center justify-center cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {hasBtqTrack && (
                              <div className="grid grid-cols-3 gap-1.5">
                                {(
                                  [
                                    { value: 'BTQ_ONLY' as const, label: 'BTQ Saja', activeClass: 'bg-[#0D5C46] border-[#0D5C46] text-white' },
                                    { value: 'HAFALAN_ONLY' as const, label: 'Hafalan Saja', activeClass: 'bg-[#0F172A] border-[#0F172A] text-white' },
                                    { value: 'BOTH' as const, label: 'Keduanya', activeClass: 'bg-slate-800 border-slate-800 text-white' },
                                  ]
                                ).map((opt) => {
                                  const isSelected = studentBtqScope === opt.value;
                                  return (
                                    <button
                                      key={opt.value}
                                      type="button"
                                      onClick={() => {
                                        const nextStudents = editingGroup.students.map((item, sIdx) =>
                                          sIdx === idx ? { ...item, btqScope: opt.value } : item
                                        );
                                        setEditingGroup({ ...editingGroup, students: nextStudents });
                                      }}
                                      className={`min-h-8 px-2 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                                        isSelected
                                          ? opt.activeClass
                                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            ) : (
              /* ==================== OVERVIEW: ALL GROUPS ==================== */
              <>
                <div className="bg-[#0D5C46] text-white rounded-2xl p-4 sm:p-5 border border-[#094736] shadow-xs space-y-3.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#094736] border border-white/15 text-[11px] font-semibold text-emerald-100">
                      Penempatan Penguji
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/15 text-[11px] font-bold text-white tabular-nums">
                      TA {activeAcademicYear}
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-white flex items-center justify-center shrink-0">
                      <SagaOralExamIcon className="w-7 h-7" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-lg sm:text-xl font-bold text-white leading-tight tabular-nums">
                        {assignments.filter((a) => a.isActive).length} Penguji Aktif •{' '}
                        {assignments.reduce((sum, a) => sum + (a.isActive ? a.students.length : 0), 0)} Siswa
                      </h3>
                      <p className="text-xs text-emerald-100 mt-0.5">
                        Guru yang ditugaskan langsung melihat ruangan &amp; daftar siswanya.
                      </p>
                    </div>
                  </div>

                  <div className="bg-[#094736] rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs text-emerald-50 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <SagaCalendarAgendaIcon tone="dark" className="w-4 h-4 shrink-0" />
                      <span>Pelaksanaan: {ORAL_EXAM_SCHEDULE_LABEL}</span>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleAddNewGroup}
                      className="min-h-11 px-3.5 rounded-xl saga-btn-hero-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Tambah Penguji</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => loadAllData(true)}
                      title="Muat ulang nama guru dari Manajemen Guru & Staf"
                      className="min-h-11 px-3 rounded-xl border border-white/15 saga-btn-hero-action text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-emerald-200" />
                      <span>Muat Ulang Guru</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetDefaults}
                      className="min-h-11 px-3 rounded-xl border border-white/15 saga-btn-hero-action text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-emerald-200" />
                      <span>12 Kelompok Resmi</span>
                    </button>
                    <button
                      type="button"
                      disabled={isExportingDocs || assignments.length === 0}
                      onClick={() => void handleExportAllAssignments('DOCX')}
                      title="Unduh format penilaian Word (.docx) kosong siap cetak untuk semua penguji"
                      className="min-h-11 px-3 rounded-xl border border-white/15 saga-btn-hero-action text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <FileText className="w-3.5 h-3.5 text-emerald-200" />
                      <span>Blangko .docx</span>
                    </button>
                    <button
                      type="button"
                      disabled={isExportingDocs || assignments.length === 0}
                      onClick={() => void handleExportAllAssignments('PDF')}
                      title="Unduh format penilaian PDF siap cetak untuk semua penguji"
                      className="min-h-11 px-3 rounded-xl border border-white/15 saga-btn-hero-action text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <SagaPrinterIcon tone="dark" className="w-3.5 h-3.5" />
                      <span>Blangko .pdf</span>
                    </button>
                    <button
                      type="button"
                      disabled={isExportingDocs || assignments.length === 0}
                      onClick={() => void handleExportAttendance(assignments, 'DOCX')}
                      title="Unduh Daftar Hadir Peserta Ujian Lisan Word (.docx) semua penguji"
                      className="min-h-11 px-3 rounded-xl border border-white/15 saga-btn-hero-action text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <ClipboardList className="w-3.5 h-3.5 text-emerald-200" />
                      <span>Daftar Hadir .docx</span>
                    </button>
                    <button
                      type="button"
                      disabled={isExportingDocs || assignments.length === 0}
                      onClick={() => void handleExportAttendance(assignments, 'PDF')}
                      title="Unduh Daftar Hadir Peserta Ujian Lisan PDF A4 siap cetak untuk semua penguji"
                      className="min-h-11 px-3 rounded-xl border border-white/15 saga-btn-hero-action text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <ClipboardList className="w-3.5 h-3.5 text-emerald-200" />
                      <span>Daftar Hadir .pdf</span>
                    </button>
                  </div>
                </div>

                {syncedWithStaffCount > 0 && (
                  <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-[#0F172A] font-medium">
                    <strong>{syncedWithStaffCount} nama penguji</strong> otomatis diselaraskan dari{' '}
                    <strong>Data Manajemen Guru &amp; Staf</strong> ({teachers.length} akun aktif). Tekan tombol{' '}
                    <strong>Simpan Penempatan ke Server</strong> di bawah agar tersinkron ke seluruh perangkat.
                  </div>
                )}

                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Cari nama penguji, ruang, atau nama siswa..."
                    className="w-full h-11 pl-9 pr-3.5 bg-white border border-slate-200 rounded-xl text-base sm:text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                  />
                </div>

                <div className="space-y-2.5">
                  {filteredAssignments.map((grp) => (
                    <div
                      key={grp.id}
                      className={`p-3.5 rounded-xl border space-y-2.5 ${
                        grp.isActive ? 'bg-white border-slate-200' : 'bg-slate-100 border-slate-200 opacity-75'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 w-full min-w-0">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 text-[10px] font-bold">
                              {grp.roomNumber} • {grp.className === 'SMA' ? 'SMA' : `Kelas ${grp.className}`}
                            </span>
                            {grp.examinerUserId && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold inline-flex items-center gap-1">
                                <UserCheck className="w-3 h-3" /> Tertaut
                              </span>
                            )}
                            {!grp.isActive && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold">
                                Nonaktif
                              </span>
                            )}
                          </div>
                          <h4 className="text-sm font-extrabold text-slate-900 truncate">
                            {grp.examinerName || 'Belum diisi'}
                          </h4>
                          <p className="text-[11px] text-slate-500">
                            {grp.students.length} siswa •{' '}
                            {grp.examTracks.map((t) => (t === 'BAHASA' ? 'Bahasa' : 'BTQ')).join(' + ')}
                            {grp.examTracks.includes('BTQ') && (() => {
                              const summary = summarizeStudentBtqScopes(grp.students, grp.btqScope);
                              return summary.isMixed ? ` (${summary.summaryLabel})` : '';
                            })()}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={isExportingDocs || grp.examTracks.length === 0}
                            onClick={() => void handleExportSingleAssignment(grp, 'DOCX')}
                            aria-label={`Unduh Format Word .docx ${grp.examinerName}`}
                            title="Unduh Format Penilaian .docx"
                            className="w-10 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0D5C46] flex items-center justify-center cursor-pointer disabled:opacity-40"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isExportingDocs || grp.examTracks.length === 0}
                            onClick={() => void handleExportSingleAssignment(grp, 'PDF')}
                            aria-label={`Unduh Format PDF ${grp.examinerName}`}
                            title="Unduh Format Penilaian .pdf"
                            className="w-10 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0D5C46] flex items-center justify-center cursor-pointer disabled:opacity-40"
                          >
                            <SagaPrinterIcon className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isExportingDocs || grp.students.length === 0}
                            onClick={() =>
                              void handleExportAttendance(
                                [grp],
                                'PDF',
                                `Daftar Hadir ${grp.examinerName || grp.roomNumber}`
                              )
                            }
                            aria-label={`Unduh Daftar Hadir PDF ${grp.examinerName}`}
                            title="Unduh Daftar Hadir Peserta Ujian Lisan (.pdf)"
                            className="h-10 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0D5C46] text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
                          >
                            <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                            <span>Hadir</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingGroup(JSON.parse(JSON.stringify(grp)));
                              setUseManualExaminerInput(!grp.examinerUserId && Boolean(grp.examinerName));
                              setManualStudentDraft('');
                              setShowMasterPicker(false);
                            }}
                            className="flex-1 sm:flex-initial h-10 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteGroup(grp.id)}
                            aria-label={`Hapus ${grp.examinerName}`}
                            className="w-10 h-10 rounded-xl border border-slate-200 hover:bg-rose-50 text-rose-600 flex items-center justify-center cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        {/* 3. STICKY FOOTER */}
        <footer
          className={
            isPageMode
              ? 'sticky bottom-3 z-20 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-2xl p-3 shadow-lg max-w-3xl mx-auto w-full'
              : 'sticky bottom-0 z-20 bg-white border-t border-slate-200 p-3 pb-[max(12px,env(safe-area-inset-bottom))] shrink-0'
          }
        >
          <div className={isPageMode ? 'w-full flex items-center gap-2.5' : 'w-full max-w-2xl mx-auto flex items-center gap-2.5'}>
            {editingGroup ? (
              <>
                <button
                  type="button"
                  onClick={() => setEditingGroup(null)}
                  className="h-12 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleApplyGroupEdits}
                  className="flex-1 h-12 px-4 rounded-xl saga-btn-primary text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Terapkan Perubahan Kelompok</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="h-12 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-bold cursor-pointer"
                >
                  {isPageMode ? 'Kembali' : 'Tutup'}
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleSaveToCloud}
                  className="flex-1 h-12 px-4 rounded-xl saga-btn-primary disabled:opacity-50 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {isSaving
                      ? 'Menyimpan ke Server...'
                      : hasUnsavedChanges
                        ? 'Simpan Penempatan ke Server*'
                        : 'Simpan Penempatan ke Server'}
                  </span>
                </button>
              </>
            )}
          </div>
        </footer>
    </div>
  );

  if (isPageMode || typeof document === 'undefined') {
    return setupContent;
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="oral-admin-setup-title"
      className="fixed inset-0 z-110 flex items-center justify-center bg-black/60 md:p-4 md:backdrop-blur-xs"
    >
      {setupContent}
    </div>,
    document.body
  );
};
