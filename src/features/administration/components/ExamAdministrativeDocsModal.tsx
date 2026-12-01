/**
 * SMART ABSENSI GURU — EXAM ADMINISTRATIVE DOCUMENTS MODAL
 * Interactive modal dialog providing live A4 preview and 1-click export
 * for the 6 official Indonesian school exam documents:
 * 1. Daftar Hadir Pengawas Ujian
 * 2. Daftar Hadir Peserta Ujian (Per Ruang / Semua Ruang)
 * 3. Denah Tempat Duduk Peserta Ujian (Per Ruang / Semua Ruang)
 * 4. Daftar Serah Terima Naskah Soal & LJK (Per Ruang / Semua Ruang)
 * 5. Berita Acara Rekapitulasi Kehadiran Peserta Ujian
 * 6. Daftar Hadir Panitia Ujian
 *
 * Supported Actions:
 * - Review & In-Place Edit Roster Siswa (No. Peserta 13-0820-001, Nama, L/P, Kelas)
 * - Cetak / PDF (A4 via browser native print dialog)
 * - Unduh PDF Resmi (A4 jsPDF Engine)
 * - Unduh Word (.doc A4 Page Setup)
 * - Unduh Excel (.xlsx A4 Page Setup)
 */

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Printer,
  FileText,
  Download,
  Users,
  ClipboardCheck,
  BarChart3,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  DoorOpen,
  Sparkles,
  GraduationCap,
  Edit3,
  Plus,
  Trash2,
  RotateCcw,
  Eye,
  Hash,
  RefreshCw,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Layers,
  ExternalLink,
} from 'lucide-react';
import type {
  ExamScheduleData,
  ExamCommitteeMember,
} from '../../../types/exam-schedule.types';
import type { ExamInvigilationMatrix } from '../../../services/exam-matrix-builder.service';
import {
  ExamAdministrativeDocsService,
  type AdminDocType,
  type AdminDocOptions,
  type AdminDocLevelScope,
} from '../../../services/exam-administrative-docs.service';
import { StudentRepository, STUDENTS_UPDATED_EVENT } from '../../../repositories/StudentRepository';
import { resolveSchoolLevel } from '../../../utils/class.utils';
import { openHtmlBlobPrintWindow } from '../../../utils/html.utils';
import {
  filterAsasRoomStudentsByScope,
  isAsasExamSchedule,
  isAsasSmaStudent,
} from '../../../data/official-asas-exam-data';

interface ExamAdministrativeDocsModalProps {
  isOpen: boolean;
  onClose: () => void;
  matrix: ExamInvigilationMatrix | null;
  scheduleData: ExamScheduleData;
  committeeMembers?: ExamCommitteeMember[];
  initialDocType?: AdminDocType;
  officialSignatoryOptions?: {
    kepsekName?: string;
    committeeHeadName?: string;
  };
}

type ViewMode = 'PREVIEW' | 'EDIT_ROSTER';

export const ExamAdministrativeDocsModal: React.FC<ExamAdministrativeDocsModalProps> = ({
  isOpen,
  onClose,
  matrix,
  scheduleData,
  committeeMembers,
  initialDocType = 'PROCTOR_ATTENDANCE',
  officialSignatoryOptions,
}) => {
  // Cakupan jenjang default 'ALL' menyatukan SMP & SMA tanpa pemisahan paksa, filter SMP & SMA tetap tersedia
  const [levelScope, setLevelScope] = useState<AdminDocLevelScope>('ALL');

  const scheduleSummary = useMemo(
    () => ExamAdministrativeDocsService.detectScheduleLevelSummary(scheduleData),
    [scheduleData]
  );

  // Semua ruangan (digunakan untuk penyimpanan & sinkronisasi penuh SMP + SMA)
  const allUnifiedRooms = useMemo(
    () => ExamAdministrativeDocsService.extractAvailableRooms(scheduleData, { levelScope: 'ALL' }),
    [scheduleData]
  );

  // Ruangan aktif yang ditampilkan sesuai cakupan jenjang (ALL / SMP / SMA)
  const availableRooms = useMemo(
    () => ExamAdministrativeDocsService.extractAvailableRooms(scheduleData, { levelScope }),
    [scheduleData, levelScope]
  );

  const [viewMode, setViewMode] = useState<ViewMode>('PREVIEW');
  const [activeDocType, setActiveDocType] = useState<AdminDocType>(initialDocType);
  const [selectedRoom, setSelectedRoom] = useState<string>('ALL');
  const [activeEditRoom, setActiveEditRoom] = useState<string>(() => availableRooms[0] || 'Ruang 01');
  const [pageOrientation, setPageOrientation] = useState<'portrait' | 'landscape'>(
    initialDocType === 'STUDENT_ATTENDANCE_ROSTER' || initialDocType === 'SEATING_LAYOUT' ? 'landscape' : 'portrait'
  );
  const [includeNumberPrefix, setIncludeNumberPrefix] = useState<boolean>(true);
  const [fitPreviewToWidth, setFitPreviewToWidth] = useState<boolean>(true);
  const [previewContainerWidth, setPreviewContainerWidth] = useState<number>(1024);
  const [iframeContentHeight, setIframeContentHeight] = useState<number>(1123);
  const [toastState, setToastState] = useState<{ msg: string; type: 'info' | 'error' } | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  const isMountedRef = useRef<boolean>(true);
  const syncSeqRef = useRef<number>(0);
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const previewIframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Reset initialDocType and orientation when modal re-opens with a new initialDocType
  useEffect(() => {
    if (!isOpen) return;
    setActiveDocType(initialDocType);
    setPageOrientation(
      initialDocType === 'STUDENT_ATTENDANCE_ROSTER' || initialDocType === 'SEATING_LAYOUT'
        ? 'landscape'
        : 'portrait'
    );
  }, [isOpen, initialDocType]);

  // Synchronize activeEditRoom & selectedRoom whenever availableRooms updates
  useEffect(() => {
    if (availableRooms.length > 0 && !availableRooms.includes(activeEditRoom)) {
      setActiveEditRoom(availableRooms[0]);
    }
    if (selectedRoom !== 'ALL' && availableRooms.length > 0 && !availableRooms.includes(selectedRoom)) {
      setSelectedRoom('ALL');
    }
  }, [availableRooms, activeEditRoom, selectedRoom]);

  // Track preview viewport width so A4 paper fits cleanly on both HP (720x1640) and wide desktop
  useEffect(() => {
    if (!isOpen || viewMode !== 'PREVIEW') return;
    const node = previewContainerRef.current;
    if (!node) return;

    const measure = () => {
      const w = node.clientWidth;
      if (w > 0) setPreviewContainerWidth(w);
    };
    measure();

    if (typeof ResizeObserver !== 'undefined') {
      const obs = new ResizeObserver(measure);
      obs.observe(node);
      return () => obs.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [isOpen, viewMode]);

  // Unified storage key across SMP & SMA per schedule so edits stay preserved when switching filter
  const storageKey = useMemo(() => {
    const cacheVersion = isAsasExamSchedule(scheduleData) ? 'v5' : 'v4';
    return `smart_absensi_exam_student_roster_${cacheVersion}_ALL_${scheduleData.id || 'default'}`;
  }, [scheduleData]);

  const customEditedKey = `${storageKey}_custom_edited`;
  const prevStorageKeyRef = useRef<string>(storageKey);

  const loadRosterForSchedule = useCallback((targetSchedule: ExamScheduleData, key: string) => {
    const freshFromDir = ExamAdministrativeDocsService.resolveRoomStudents(targetSchedule, {
      includeNumberPrefix: true,
      levelScope: 'ALL',
    });

    try {
      if (typeof localStorage !== 'undefined') {
        const isUserEdited = localStorage.getItem(`${key}_custom_edited`) === '1';
        const saved = localStorage.getItem(key);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
            if (isUserEdited) {
              return parsed;
            }

            const isAsas = isAsasExamSchedule(targetSchedule);

            // Ensure Ruang 03 SMP order & Class 7 Ruang 01 gender ordering (non-ASAS) + full room coverage
            const isStaleSmpOrder = !isAsas && (parsed['Ruang 03'] || parsed['Ruang 3'] || []).some(
              (s: any) => s.className === '8B'
            );
            const r1List = parsed['Ruang 01'] || parsed['Ruang 1'] || [];
            const isStaleClass7Gender = !isAsas && r1List.length > 0 && (
              !r1List.some((s: any) => s.gender === 'L') ||
              r1List[0].gender === 'P'
            );

            let isRosterStale = false;
            for (const roomKey of Object.keys(freshFromDir)) {
              const freshList = freshFromDir[roomKey] || [];
              const savedList = parsed[roomKey] || parsed[`Ruang ${parseInt(roomKey.replace(/\D/g, ''), 10)}`] || [];
              if (freshList.length !== savedList.length) {
                isRosterStale = true;
                break;
              }
              const savedNames = new Set(savedList.map((s: any) => (s.fullName || '').toUpperCase()));
              for (let idx = 0; idx < freshList.length; idx++) {
                const st = freshList[idx];
                if (!savedNames.has((st.fullName || '').toUpperCase())) {
                  isRosterStale = true;
                  break;
                }
                if (isAsas && savedList[idx]?.participantNumber !== st.participantNumber) {
                  isRosterStale = true;
                  break;
                }
              }
              if (isRosterStale) break;
            }

            if (!isStaleSmpOrder && !isStaleClass7Gender && !isRosterStale) {
              return parsed;
            }
          }
        }
      }
    } catch (e) {
      console.warn('Gagal membaca custom roster tersimpan:', e);
    }
    return freshFromDir;
  }, []);

  // Custom Editable Roster state (unified SMP + SMA, persisted to localStorage)
  const [customRosterMap, setCustomRosterMap] = useState<Record<string, Array<{
    urut: number;
    participantNumber: string;
    fullName: string;
    gender: string;
    className: string;
  }>>>(() => loadRosterForSchedule(scheduleData, storageKey));

  // Persist custom roster to localStorage on any modification (skip overwrite on schedule key switch)
  useEffect(() => {
    if (prevStorageKeyRef.current !== storageKey) {
      prevStorageKeyRef.current = storageKey;
      setCustomRosterMap(loadRosterForSchedule(scheduleData, storageKey));
      return;
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(storageKey, JSON.stringify(customRosterMap));
      }
    } catch (e) {
      console.warn('Gagal menyimpan custom roster ke localStorage:', e);
    }
  }, [customRosterMap, storageKey, scheduleData, loadRosterForSchedule]);

  // Zero-Empty-Room Guarantee across all unified rooms (SMP + SMA)
  useEffect(() => {
    const missingRooms = allUnifiedRooms.filter((r) => !customRosterMap[r] || customRosterMap[r].length === 0);
    if (missingRooms.length > 0) {
      const defaultMap = ExamAdministrativeDocsService.resolveRoomStudents(scheduleData, {
        includeNumberPrefix: true,
        levelScope: 'ALL',
      });
      setCustomRosterMap((prev) => {
        const next = { ...prev };
        let changed = false;
        missingRooms.forEach((r) => {
          if (!next[r] || next[r].length === 0) {
            next[r] = defaultMap[r] || [];
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    }
  }, [allUnifiedRooms, scheduleData, customRosterMap]);

  // Sinkronisasi otomatis: ambil data siswa terkini SMP & SMA dari StudentRepository saat dibuka
  const syncWithStudentDirectory = useCallback(async (forceSync = false) => {
    const currentSeq = ++syncSeqRef.current;
    try {
      if (!forceSync && typeof localStorage !== 'undefined' && localStorage.getItem(customEditedKey) === '1') {
        return;
      }

      const freshStudents = await StudentRepository.getStudents();
      if (!isMountedRef.current || currentSeq !== syncSeqRef.current) {
        return;
      }

      if (!forceSync && typeof localStorage !== 'undefined' && localStorage.getItem(customEditedKey) === '1') {
        return;
      }

      const freshMap = ExamAdministrativeDocsService.resolveRoomStudents(
        scheduleData,
        {
          includeNumberPrefix: true,
          levelScope: 'ALL',
          studentsList: freshStudents && freshStudents.length > 0 ? freshStudents : undefined,
        }
      );

      try {
        if (typeof localStorage !== 'undefined') {
          if (forceSync) {
            localStorage.removeItem(customEditedKey);
          }
          localStorage.setItem(storageKey, JSON.stringify(freshMap));
        }
      } catch { /* ignore */ }

      setCustomRosterMap(freshMap);
      if (forceSync) {
        setToastState({ msg: 'Berhasil disinkronkan dengan data terbaru Direktori Siswa (SMP & SMA)!', type: 'info' });
        setTimeout(() => {
          if (isMountedRef.current) setToastState(null);
        }, 3500);
      }
    } catch (err) {
      console.warn('Gagal sinkron data siswa ke dokumen administrasi:', err);
      if (forceSync && isMountedRef.current) {
        setToastState({ msg: 'Gagal menyinkronkan data siswa terbaru.', type: 'error' });
        setTimeout(() => {
          if (isMountedRef.current) setToastState(null);
        }, 3500);
      }
    }
  }, [scheduleData, storageKey, customEditedKey]);

  useEffect(() => {
    if (isOpen) {
      syncWithStudentDirectory(false);
    }

    const handleStudentsUpdated = () => {
      syncWithStudentDirectory(false);
    };

    if (typeof window !== 'undefined') {
      window.addEventListener(STUDENTS_UPDATED_EVENT, handleStudentsUpdated);
      const handleStorage = (e: StorageEvent) => {
        if (e.key === 'smart_absensi_students') {
          handleStudentsUpdated();
        }
      };
      window.addEventListener('storage', handleStorage);
      return () => {
        window.removeEventListener(STUDENTS_UPDATED_EVENT, handleStudentsUpdated);
        window.removeEventListener('storage', handleStorage);
      };
    }
  }, [isOpen, syncWithStudentDirectory]);

  // Options payload for generator and exports
  const docOptions: AdminDocOptions = useMemo(() => {
    const resolvedCommitteeHead =
      officialSignatoryOptions?.committeeHeadName ||
      ExamAdministrativeDocsService.resolveCommitteeHead(
        committeeMembers,
        undefined,
        isAsasExamSchedule(scheduleData) ? 'Septi Nur Aeni, S.E' : undefined
      );
    return {
      committeeHeadName: resolvedCommitteeHead,
      kepsekName: officialSignatoryOptions?.kepsekName,
      roomFilter: selectedRoom,
      levelScope,
      orientation: pageOrientation,
      includeNumberPrefix,
      customRoomStudentsMap: customRosterMap,
    };
  }, [officialSignatoryOptions, committeeMembers, scheduleData, selectedRoom, levelScope, pageOrientation, includeNumberPrefix, customRosterMap]);

  // Generate live HTML string for the current active doc
  const currentHtml = useMemo(() => {
    if (!isOpen) return '';

    switch (activeDocType) {
      case 'PROCTOR_ATTENDANCE':
        return ExamAdministrativeDocsService.generateProctorAttendanceHtml(
          matrix,
          scheduleData,
          docOptions
        );
      case 'STUDENT_ATTENDANCE_ROSTER':
        return ExamAdministrativeDocsService.generateStudentAttendanceRosterHtml(
          scheduleData,
          docOptions
        );
      case 'SEATING_LAYOUT':
        return ExamAdministrativeDocsService.generateSeatingLayoutHtml(
          scheduleData,
          docOptions
        );
      case 'HANDOVER_DOCS':
        return ExamAdministrativeDocsService.generateHandoverDocsHtml(
          scheduleData,
          docOptions
        );
      case 'STUDENT_ATTENDANCE_SUMMARY':
        return ExamAdministrativeDocsService.generateStudentAttendanceSummaryHtml(
          scheduleData,
          docOptions
        );
      case 'COMMITTEE_ATTENDANCE':
        return ExamAdministrativeDocsService.generateCommitteeAttendanceHtml(
          committeeMembers || [],
          scheduleData,
          docOptions
        );
      default:
        return '';
    }
  }, [isOpen, activeDocType, matrix, scheduleData, committeeMembers, docOptions]);

  // Smart room class summary label derived from roster or schedule
  const getRoomClassSummary = useCallback((roomName: string): string => {
    const students = customRosterMap[roomName] || [];
    if (isAsasExamSchedule(scheduleData)) {
      const scopedStudents = filterAsasRoomStudentsByScope(students, levelScope);
      const hasSma = scopedStudents.some(isAsasSmaStudent);
      const hasSmp = scopedStudents.some((s) => !isAsasSmaStudent(s));
      if (hasSma && hasSmp) return 'SMP + SMA';
      if (hasSma || parseInt(roomName.replace(/[^\d]/g, ''), 10) === 7) return 'SMA';
      return 'SMP';
    }
    if (students.length > 0) {
      const classes = Array.from(new Set(students.map((s) => s.className).filter(Boolean)));
      if (classes.length === 1) return `Kelas ${classes[0]}`;
      if (classes.length > 1 && classes.length <= 3) return `Kelas ${classes.join(', ')}`;
      if (classes.length > 3) {
        const hasSma = classes.some((c) => resolveSchoolLevel(c) === 'SMA');
        return hasSma ? `SMA (${classes.slice(0, 3).join(', ')})` : `${classes.length} Rombel`;
      }
    }
    const canon = ExamAdministrativeDocsService.canonicalRoomName(roomName).toLowerCase();
    const slotMatch = (scheduleData.proctorSchedules || []).find(
      (p) => p.roomName && ExamAdministrativeDocsService.canonicalRoomName(p.roomName).toLowerCase() === canon
    );
    if (slotMatch?.className) {
      return /^ruang/i.test(slotMatch.className) ? slotMatch.className : `Kelas ${slotMatch.className}`;
    }
    const roomNum = parseInt(roomName.replace(/[^\d]/g, ''), 10);
    if (roomNum === 6 && !scheduleSummary.isRoom6OccupiedBySmp) return 'SMA (10, 11, 12)';
    if (roomNum === 1) return 'Kelas 7';
    if (roomNum === 2) return 'Kelas 8A';
    if (roomNum === 3) return 'Kelas 9A';
    if (roomNum === 4) return 'Kelas 9B';
    if (roomNum === 5) return 'Kelas 8B';
    return '';
  }, [customRosterMap, levelScope, scheduleData, scheduleSummary.isRoom6OccupiedBySmp]);

  const showToast = (msg: string, type: 'info' | 'error' = 'info') => {
    setToastState({ msg, type });
    setTimeout(() => {
      if (isMountedRef.current) setToastState(null);
    }, 3500);
  };

  const markCustomEdited = () => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(customEditedKey, '1');
      }
    } catch {}
  };

  // Handlers for Review & In-Place Editing
  const handleStudentChange = (
    room: string,
    index: number,
    field: 'participantNumber' | 'fullName' | 'gender' | 'className',
    value: string
  ) => {
    markCustomEdited();
    setCustomRosterMap((prev) => {
      const roomList = prev[room] ? [...prev[room]] : [];
      if (!roomList[index]) return prev;
      const updated = {
        ...roomList[index],
        [field]: field === 'fullName' ? value.toUpperCase() : value,
      };
      roomList[index] = updated;
      return { ...prev, [room]: roomList };
    });
  };

  const handleAddStudent = (room: string) => {
    markCustomEdited();
    setCustomRosterMap((prev) => {
      const roomList = prev[room] ? [...prev[room]] : [];
      let totalBefore = 0;
      for (const r of allUnifiedRooms) {
        if (r === room) break;
        totalBefore += (prev[r] || []).length;
      }
      const newGlobalIdx = totalBefore + roomList.length + 1;
      const roomNum = parseInt(room.replace(/[^\d]/g, ''), 10);
      const roomLevel = ExamAdministrativeDocsService.resolveRoomEducationLevel(room, roomList, scheduleData);
      const defaultClass =
        roomList[0]?.className ||
        (roomLevel === 'SMA'
          ? '10'
          : roomNum === 1
          ? '7'
          : roomNum === 2
          ? '8A'
          : roomNum === 3
          ? '9A'
          : roomNum === 4
          ? '9B'
          : roomNum === 5
          ? '8B'
          : '7');

      const newStudent = {
        urut: roomList.length + 1,
        participantNumber: `13-0820-${String(newGlobalIdx).padStart(3, '0')}`,
        fullName: 'SISWA BARU',
        gender: 'L',
        className: defaultClass,
      };

      return {
        ...prev,
        [room]: [...roomList, newStudent],
      };
    });
    showToast(`1 siswa baru ditambahkan ke ${room}`);
  };

  const handleDeleteStudent = (room: string, index: number) => {
    const currentList = customRosterMap[room] || [];
    if (currentList.length <= 1) {
      showToast(`Peringatan: ${room} harus memiliki minimal 1 siswa agar tidak kosong.`, 'error');
      return;
    }
    markCustomEdited();
    setCustomRosterMap((prev) => {
      const roomList = (prev[room] || []).filter((_, i) => i !== index);
      const reIndexed = roomList.map((s, idx) => ({ ...s, urut: idx + 1 }));
      return {
        ...prev,
        [room]: reIndexed,
      };
    });
    showToast(`Siswa nomor urut ${index + 1} dihapus dari ${room}`);
  };

  const handleRenumberAllSequentially = () => {
    markCustomEdited();
    const isAsas = isAsasExamSchedule(scheduleData);
    setCustomRosterMap((prev) => {
      if (isAsas) {
        let smpIdx = 1;
        let smaIdx = 1;
        const newMap: typeof prev = { ...prev };
        // Assign SMA R7 numbers first (001..020) so R6 SMA students continue sequentially (021..023)
        const r7List = prev['Ruang 07'] ? [...prev['Ruang 07']] : [];
        if (r7List.length > 0) {
          newMap['Ruang 07'] = r7List.map((s, idx) => ({
            ...s,
            urut: idx + 1,
            participantNumber: `13-0820-${String(smaIdx++).padStart(3, '0')}`,
          }));
        }
        allUnifiedRooms.forEach((r) => {
          if (r === 'Ruang 07') return;
          const list = prev[r] ? [...prev[r]] : [];
          newMap[r] = list.map((s, idx) => {
            const isSma = isAsasSmaStudent(s);
            const participantNumber = isSma
              ? `13-0820-${String(smaIdx++).padStart(3, '0')}`
              : `13-0820-${String(smpIdx++).padStart(3, '0')}`;
            return {
              ...s,
              urut: idx + 1,
              participantNumber,
            };
          });
        });
        return newMap;
      }

      let globalIdx = 1;
      const newMap: typeof prev = { ...prev };
      allUnifiedRooms.forEach((r) => {
        let list = prev[r] ? [...prev[r]] : [];
        const roomNum = parseInt(r.replace(/[^\d]/g, ''), 10);
        const roomLevel = ExamAdministrativeDocsService.resolveRoomEducationLevel(r, list, scheduleData);
        // Khusus Kelas 7 (Ruang 1 SMP): Laki-laki terlebih dahulu baru Perempuan
        if (roomNum === 1 && roomLevel === 'SMP') {
          const males = list
            .filter((s) => (s.gender || 'L').toUpperCase() === 'L')
            .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));
          const females = list
            .filter((s) => (s.gender || '').toUpperCase() === 'P')
            .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));
          const others = list
            .filter((s) => (s.gender || '').toUpperCase() !== 'L' && (s.gender || '').toUpperCase() !== 'P')
            .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));
          list = [...males, ...females, ...others];
        }
        newMap[r] = list.map((s, idx) => {
          const participantNumber = `13-0820-${String(globalIdx).padStart(3, '0')}`;
          globalIdx++;
          return {
            ...s,
            urut: idx + 1,
            participantNumber,
          };
        });
      });
      return newMap;
    });
    showToast('Nomor peserta diurutkan berurutan sesuai ruangan SMP & SMA!');
  };

  const handleSortClass7Gender = () => {
    markCustomEdited();
    const room =
      allUnifiedRooms.find(
        (r) =>
          parseInt(r.replace(/[^\d]/g, ''), 10) === 1 &&
          ExamAdministrativeDocsService.resolveRoomEducationLevel(r, customRosterMap[r], scheduleData) === 'SMP'
      ) || 'Ruang 01';
    setCustomRosterMap((prev) => {
      const list = prev[room] ? [...prev[room]] : [];
      const males = list
        .filter((s) => (s.gender || 'L').toUpperCase() === 'L')
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));
      const females = list
        .filter((s) => (s.gender || '').toUpperCase() === 'P')
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));
      const others = list
        .filter((s) => (s.gender || '').toUpperCase() !== 'L' && (s.gender || '').toUpperCase() !== 'P')
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));
      const sorted = [...males, ...females, ...others].map((s, idx) => ({
        ...s,
        urut: idx + 1,
      }));
      return {
        ...prev,
        [room]: sorted,
      };
    });
    showToast('Kelas 7 (Ruang 01) diurutkan: Laki-laki dahulu (A-Z), lalu Perempuan (A-Z)!');
  };

  const handleResetRoom = (room: string) => {
    const defaultMap = ExamAdministrativeDocsService.resolveRoomStudents(scheduleData, {
      includeNumberPrefix: true,
      levelScope: 'ALL',
    });
    setCustomRosterMap((prev) => ({
      ...prev,
      [room]: defaultMap[room] || [],
    }));
    showToast(`Daftar siswa ${room} dikembalikan ke data resmi default.`);
  };

  const handleResetAllRooms = () => {
    if (window.confirm(`Reset seluruh daftar siswa di semua ${allUnifiedRooms.length} ruangan (SMP & SMA) ke data resmi awal? Perubahan kustom Anda akan dihapus.`)) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem(storageKey);
          localStorage.removeItem(customEditedKey);
          localStorage.removeItem(`smart_absensi_exam_student_roster_v4_ALL_${scheduleData.id || 'default'}`);
          localStorage.removeItem(`smart_absensi_exam_student_roster_v4_ALL_${scheduleData.id || 'default'}_custom_edited`);
          localStorage.removeItem(`smart_absensi_exam_student_roster_v3_SMP_${scheduleData.id || 'default'}`);
          localStorage.removeItem(`smart_absensi_exam_student_roster_v3_SMA_${scheduleData.id || 'default'}`);
          localStorage.removeItem(`smart_absensi_exam_student_roster_SMP_${scheduleData.id || 'default'}`);
          localStorage.removeItem(`smart_absensi_exam_student_roster_SMA_${scheduleData.id || 'default'}`);
          localStorage.removeItem('smart_absensi_exam_student_roster_custom');
        }
      } catch {}
      const defaultMap = ExamAdministrativeDocsService.resolveRoomStudents(scheduleData, {
        includeNumberPrefix: true,
        levelScope: 'ALL',
      });
      setCustomRosterMap(defaultMap);
      showToast(`Seluruh daftar siswa ${allUnifiedRooms.length} ruangan berhasil di-reset ke data resmi default.`);
    }
  };

  const handleOpenFullTab = () => {
    if (!currentHtml) return;
    const win = openHtmlBlobPrintWindow(currentHtml, { autoPrint: false });
    if (!win) {
      void handleDownloadA4();
    }
  };

  const handlePreviewIframeLoad = () => {
    try {
      const iframe = previewIframeRef.current;
      const bodyEl = iframe?.contentDocument?.body;
      const docEl = iframe?.contentDocument?.documentElement;
      if (!iframe || !bodyEl) return;
      iframe.style.height = `${minDocHeightPx}px`;
      const measured = Math.max(bodyEl.scrollHeight || 0, docEl?.scrollHeight || 0);
      if (measured > 300) {
        setIframeContentHeight(measured + 24);
      }
    } catch {
      // ignore cross-origin style measurement edge cases
    }
  };

  // Handlers for Export Actions (Strict A4 Size Guarantee across PDF, Word, and Excel)
  const handlePrintA4 = () => {
    if (isExporting) return;
    try {
      const titles: Record<AdminDocType, string> = {
        PROCTOR_ATTENDANCE: 'Daftar Hadir Pengawas',
        STUDENT_ATTENDANCE_ROSTER: 'Daftar Hadir Peserta Ujian',
        SEATING_LAYOUT: 'Denah Tempat Duduk Peserta Ujian',
        HANDOVER_DOCS: 'Daftar Serah Terima Naskah Soal & LJK',
        STUDENT_ATTENDANCE_SUMMARY: 'Rekapitulasi Kehadiran Peserta Ujian',
        COMMITTEE_ATTENDANCE: 'Daftar Hadir Panitia Ujian',
      };
      ExamAdministrativeDocsService.printHtmlDocument(currentHtml, titles[activeDocType], docOptions);
    } catch (err) {
      console.error('Gagal mencetak dokumen A4:', err);
      showToast('Gagal membuka dialog cetak dokumen. Silakan coba lagi.', 'error');
    }
  };

  const scopeFileSlug = levelScope === 'ALL' ? 'SMP_SMA' : levelScope;

  const handleDownloadA4 = async () => {
    if (isExporting) return;
    const filePrefix: Record<AdminDocType, string> = {
      PROCTOR_ATTENDANCE: 'Daftar_Hadir_Pengawas',
      STUDENT_ATTENDANCE_ROSTER: selectedRoom === 'ALL' ? 'Daftar_Hadir_Peserta_Semua_Ruang' : `Daftar_Hadir_Peserta_${selectedRoom.replace(/\s+/g, '_')}`,
      SEATING_LAYOUT: selectedRoom === 'ALL' ? 'Denah_Tempat_Duduk_Semua_Ruang' : `Denah_Tempat_Duduk_${selectedRoom.replace(/\s+/g, '_')}`,
      HANDOVER_DOCS: selectedRoom === 'ALL' ? 'Serah_Terima_Naskah_LJK_Semua_Ruang' : `Serah_Terima_${selectedRoom.replace(/\s+/g, '_')}`,
      STUDENT_ATTENDANCE_SUMMARY: 'Rekapitulasi_Kehadiran_Peserta_Ujian',
      COMMITTEE_ATTENDANCE: 'Daftar_Hadir_Panitia',
    };
    const examType = scheduleData.config.examType || 'ASTS';
    const academicYear = (scheduleData.config.academicYear || '2026/2027').replace('/', '-');
    const fileName = `${filePrefix[activeDocType]}_${scopeFileSlug}_${examType}_${academicYear}_A4.pdf`;

    setIsExporting(true);
    showToast(`Menyiapkan unduhan PDF (${fileName})...`);
    try {
      await ExamAdministrativeDocsService.downloadPdfDocument(currentHtml, fileName, pageOrientation);
      if (isMountedRef.current) {
        showToast(`Dokumen PDF (${fileName}) berhasil diunduh.`);
      }
    } catch (err) {
      console.error('Gagal mengunduh PDF A4:', err);
      if (isMountedRef.current) {
        showToast('Gagal membuat dokumen PDF. Silakan coba kembali.', 'error');
      }
    } finally {
      if (isMountedRef.current) setIsExporting(false);
    }
  };

  const handleExportWord = () => {
    if (isExporting) return;
    const filePrefix: Record<AdminDocType, string> = {
      PROCTOR_ATTENDANCE: 'Daftar_Hadir_Pengawas',
      STUDENT_ATTENDANCE_ROSTER: selectedRoom === 'ALL' ? 'Daftar_Hadir_Peserta_Semua_Ruang' : `Daftar_Hadir_Peserta_${selectedRoom.replace(/\s+/g, '_')}`,
      SEATING_LAYOUT: selectedRoom === 'ALL' ? 'Denah_Tempat_Duduk_Semua_Ruang' : `Denah_Tempat_Duduk_${selectedRoom.replace(/\s+/g, '_')}`,
      HANDOVER_DOCS: selectedRoom === 'ALL' ? 'Serah_Terima_Naskah_LJK_Semua_Ruang' : `Serah_Terima_${selectedRoom.replace(/\s+/g, '_')}`,
      STUDENT_ATTENDANCE_SUMMARY: 'Rekapitulasi_Kehadiran_Peserta_Ujian',
      COMMITTEE_ATTENDANCE: 'Daftar_Hadir_Panitia',
    };
    const examType = scheduleData.config.examType || 'ASTS';
    const academicYear = (scheduleData.config.academicYear || '2026/2027').replace('/', '-');
    const fileName = `${filePrefix[activeDocType]}_${scopeFileSlug}_${examType}_${academicYear}_A4.doc`;

    setIsExporting(true);
    try {
      ExamAdministrativeDocsService.exportToWord(currentHtml, fileName, pageOrientation);
      showToast(`Dokumen Word (${fileName}) berhasil diunduh.`);
    } catch (err) {
      console.error('Gagal mengekspor Word:', err);
      showToast('Gagal mengekspor file Word (.doc). Silakan coba lagi.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportExcel = () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      ExamAdministrativeDocsService.exportToExcel(activeDocType, {
        matrix,
        scheduleData,
        committeeMembers,
        options: docOptions,
      });
      showToast('File Excel (.xlsx A4) berhasil diunduh.');
    } catch (err) {
      console.error('Gagal mengekspor Excel:', err);
      showToast('Gagal mengekspor file Excel (.xlsx). Silakan coba lagi.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const totalVisibleStudents = useMemo(
    () =>
      availableRooms.reduce((sum, r) => {
        const list = customRosterMap[r] || [];
        const visibleList = isAsasExamSchedule(scheduleData)
          ? filterAsasRoomStudentsByScope(list, levelScope)
          : list;
        return sum + visibleList.length;
      }, 0),
    [availableRooms, customRosterMap, levelScope, scheduleData]
  );

  const isActiveEditRoomClass7Smp = useMemo(() => {
    if (isAsasExamSchedule(scheduleData)) return false;
    const roomNum = parseInt(activeEditRoom.replace(/[^\d]/g, ''), 10);
    return (
      roomNum === 1 &&
      ExamAdministrativeDocsService.resolveRoomEducationLevel(
        activeEditRoom,
        customRosterMap[activeEditRoom],
        scheduleData
      ) === 'SMP'
    );
  }, [activeEditRoom, customRosterMap, scheduleData]);

  // A4 dimensions at 96 DPI (Landscape: 1122px, Portrait: 794px)
  const docWidthPx = pageOrientation === 'landscape' ? 1122 : 794;
  const minDocHeightPx = pageOrientation === 'landscape' ? 794 : 1123;
  useEffect(() => {
    setIframeContentHeight(minDocHeightPx);
  }, [activeDocType, levelScope, selectedRoom, minDocHeightPx]);

  const previewHorizontalPad = previewContainerWidth < 640 ? 16 : 48;
  const computedFitScale = useMemo(() => {
    if (!fitPreviewToWidth) return 1;
    const availableW = Math.max(260, previewContainerWidth - previewHorizontalPad);
    return Math.min(1, Math.max(0.28, availableW / docWidthPx));
  }, [fitPreviewToWidth, previewContainerWidth, previewHorizontalPad, docWidthPx]);
  const effectiveDocHeightPx = Math.max(minDocHeightPx, iframeContentHeight);

  if (!isOpen || typeof document === 'undefined') return null;

  const smaShortLabel = isAsasExamSchedule(scheduleData) ? 'SMA Assalam' : 'SMA As Salaam';
  const scopeSummaryLabel =
    levelScope === 'ALL'
      ? `Terpadu SMP & SMA (${availableRooms.length} Ruang • ${totalVisibleStudents} Siswa)`
      : levelScope === 'SMP'
      ? `SMP Al-Ittihadiyah (${availableRooms.length} Ruang • ${totalVisibleStudents} Siswa)`
      : `${smaShortLabel} (${availableRooms.length} Ruang • ${totalVisibleStudents} Siswa)`;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exam-admin-docs-title"
      className="fixed inset-0 z-70 flex flex-col w-full h-dvh bg-[#F8FAFC] text-[#0F172A] overflow-hidden font-sans"
    >
      {/* FULL-SCREEN STICKY HEADER */}
      <header className="px-3 sm:px-6 pt-[max(10px,env(safe-area-inset-top))] pb-2.5 sm:py-3 border-b border-slate-200 bg-white flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Kembali ke Jadwal Ujian"
            className="w-11 h-11 -ml-1 rounded-xl flex items-center justify-center text-slate-700 hover:text-slate-900 hover:bg-slate-100 active:scale-95 transition-all cursor-pointer shrink-0"
            title="Kembali"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="hidden sm:flex w-9 h-9 rounded-xl bg-teal-50 border border-teal-200 items-center justify-center text-teal-700 shrink-0">
            <FileText className="w-5 h-5" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h2
                id="exam-admin-docs-title"
                className="text-sm sm:text-base font-extrabold text-slate-900 leading-tight truncate"
              >
                Dokumen Administrasi Ujian Resmi
              </h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-teal-50 text-teal-800 border border-teal-200 shrink-0">
                {scheduleData.config.examType || 'ASTS'} • A4
              </span>
            </div>
            <p className="text-[11px] text-slate-500 truncate">
              {scopeSummaryLabel}
            </p>
          </div>
        </div>

        {/* DESKTOP PRIMARY EXPORT ACTIONS */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => syncWithStudentDirectory(true)}
            className="min-h-10 sm:min-h-9 inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold transition-colors cursor-pointer"
            title="Sinkronkan daftar siswa SMP & SMA dari Direktori Siswa terbaru"
          >
            <RefreshCw className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span className="hidden sm:inline">Sinkron Siswa</span>
          </button>

          <button
            type="button"
            onClick={handleOpenFullTab}
            disabled={isExporting}
            className="hidden lg:inline-flex min-h-9 items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            title="Buka dokumen penuh di tab browser baru"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Tab Baru</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadA4}
            disabled={isExporting}
            className="hidden md:inline-flex min-h-9 items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            title="Unduh format dokumen resmi PDF (A4)"
          >
            <Download className="w-3.5 h-3.5 text-sky-700" />
            <span>Unduh PDF</span>
          </button>

          <button
            type="button"
            onClick={handleExportWord}
            disabled={isExporting}
            className="hidden md:inline-flex min-h-9 items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            title="Unduh Microsoft Word (.doc) A4"
          >
            <FileText className="w-3.5 h-3.5 text-blue-600" />
            <span>Word</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            disabled={isExporting}
            className="hidden md:inline-flex min-h-9 items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            title="Unduh Microsoft Excel (.xlsx) A4"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            <span>Excel</span>
          </button>

          <button
            type="button"
            onClick={handlePrintA4}
            disabled={isExporting}
            className="hidden md:inline-flex min-h-9 items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0D5C46] hover:bg-[#094736] text-white text-xs font-bold transition-colors shadow-xs cursor-pointer disabled:opacity-50"
            title="Cetak langsung ke kertas A4 atau Simpan sebagai PDF"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak A4</span>
          </button>
        </div>
      </header>

      {/* UNIFIED CONTROLS BAR: VIEW MODE, LEVEL SCOPE (SMP+SMA / SMP / SMA), ORIENTATION & ROOM FILTER */}
      <div className="px-3 sm:px-6 py-2 bg-white border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          {/* VIEW MODE SWITCHER */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode('PREVIEW')}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'PREVIEW'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <Eye className="w-3.5 h-3.5 text-teal-600 shrink-0" />
              <span>Pratinjau</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('EDIT_ROSTER')}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'EDIT_ROSTER'
                  ? 'bg-[#0D5C46] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5 shrink-0" />
              <span>Edit Siswa ({availableRooms.length} Ruang)</span>
            </button>
          </div>

          {/* CAKUPAN JENJANG: SEMUA (SMP & SMA) | SMP | SMA (TANPA PEMISAHAN PAKSA) */}
          <div
            className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200"
            role="group"
            aria-label="Filter Jenjang Dokumen"
          >
            <button
              type="button"
              onClick={() => setLevelScope('ALL')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                levelScope === 'ALL'
                  ? 'bg-[#023246] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
              title="Tampilkan seluruh dokumen SMP & SMA terpadu dalam satu paket"
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>Semua (SMP &amp; SMA)</span>
            </button>
            <button
              type="button"
              onClick={() => setLevelScope('SMP')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                levelScope === 'SMP'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
              title="Filter khusus dokumen SMP Terpadu Al-Ittihadiyah"
            >
              SMP
            </button>
            <button
              type="button"
              onClick={() => setLevelScope('SMA')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                levelScope === 'SMA'
                  ? 'bg-sky-800 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
              title="Filter khusus dokumen SMA Terpadu As Salaam"
            >
              SMA
            </button>
          </div>
        </div>

        {/* RIGHT CONTROLS: ORIENTASI A4, SKALA PRATINJAU & FILTER RUANGAN */}
        <div className="flex items-center flex-wrap gap-2">
          {/* ORIENTASI KERTAS */}
          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200">
            <span className="text-[11px] font-bold text-slate-600">A4:</span>
            <button
              type="button"
              onClick={() => setPageOrientation('portrait')}
              className={`px-2 py-0.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                pageOrientation === 'portrait'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-600 hover:bg-slate-200'
              }`}
            >
              Portrait
            </button>
            <button
              type="button"
              onClick={() => setPageOrientation('landscape')}
              className={`px-2 py-0.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                pageOrientation === 'landscape'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-600 hover:bg-slate-200'
              }`}
            >
              Landscape
            </button>
          </div>

          {viewMode === 'PREVIEW' && (
            <button
              type="button"
              onClick={() => setFitPreviewToWidth((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold transition-colors cursor-pointer"
              title={fitPreviewToWidth ? 'Tampilkan ukuran A4 100% asli' : 'Paskan lebar halaman A4 ke layar'}
            >
              {fitPreviewToWidth ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5 text-teal-700" />
                  <span>Pas Layar ({Math.round(computedFitScale * 100)}%)</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5 text-slate-700" />
                  <span>100% Asli</span>
                </>
              )}
            </button>
          )}

          {/* PREVIEW ROOM SELECTOR */}
          {viewMode === 'PREVIEW' && (activeDocType === 'HANDOVER_DOCS' || activeDocType === 'STUDENT_ATTENDANCE_ROSTER' || activeDocType === 'SEATING_LAYOUT') && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                <DoorOpen className="w-3.5 h-3.5 text-slate-500" />
                <span className="hidden sm:inline">Ruang:</span>
              </span>
              <select
                value={selectedRoom}
                onChange={(e) => setSelectedRoom(e.target.value)}
                className="text-base sm:text-xs font-bold bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 sm:py-1 text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/30 cursor-pointer"
              >
                <option value="ALL">
                  Semua Ruangan ({availableRooms.length} Ruang)
                </option>
                {availableRooms.map((r) => {
                  const classLabel = getRoomClassSummary(r);
                  return (
                    <option key={r} value={r}>
                      {r} {classLabel ? `(${classLabel})` : ''}
                    </option>
                  );
                })}
              </select>

              <button
                type="button"
                onClick={() => {
                  if (selectedRoom !== 'ALL') setActiveEditRoom(selectedRoom);
                  setViewMode('EDIT_ROSTER');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 sm:py-1 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold transition-colors cursor-pointer"
                title="Buka panel edit data siswa untuk ruangan ini"
              >
                <Edit3 className="w-3 h-3 text-teal-700" />
                <span>Edit</span>
              </button>

              {activeDocType === 'HANDOVER_DOCS' && (
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer select-none bg-white px-2.5 py-1 rounded-xl border border-slate-300">
                  <input
                    type="checkbox"
                    checked={includeNumberPrefix}
                    onChange={(e) => setIncludeNumberPrefix(e.target.checked)}
                    className="w-3.5 h-3.5 rounded text-teal-600 focus:ring-teal-500 cursor-pointer"
                  />
                  <span>No. Urut</span>
                </label>
              )}
            </div>
          )}
        </div>
      </div>

      {/* DOCUMENT TYPE TABS (ONLY VISIBLE IN PREVIEW MODE) */}
      {viewMode === 'PREVIEW' && (
        <div className="px-3 sm:px-6 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveDocType('PROCTOR_ATTENDANCE');
              setPageOrientation('portrait');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              activeDocType === 'PROCTOR_ATTENDANCE'
                ? 'bg-white text-teal-800 shadow-xs border border-teal-300'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-teal-600" />
            <span>1. Daftar Hadir Pengawas</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveDocType('STUDENT_ATTENDANCE_ROSTER');
              setPageOrientation('landscape');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              activeDocType === 'STUDENT_ATTENDANCE_ROSTER'
                ? 'bg-white text-teal-800 shadow-xs border border-teal-300'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5 text-teal-600" />
            <span>2. Daftar Hadir Peserta</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveDocType('SEATING_LAYOUT');
              setPageOrientation('landscape');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              activeDocType === 'SEATING_LAYOUT'
                ? 'bg-white text-teal-800 shadow-xs border border-teal-300'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 text-teal-600" />
            <span>3. Denah Tempat Duduk</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveDocType('HANDOVER_DOCS');
              setPageOrientation('portrait');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              activeDocType === 'HANDOVER_DOCS'
                ? 'bg-white text-teal-800 shadow-xs border border-teal-300'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5 text-teal-600" />
            <span>4. Serah Terima Soal &amp; LJK</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveDocType('STUDENT_ATTENDANCE_SUMMARY');
              setPageOrientation('portrait');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              activeDocType === 'STUDENT_ATTENDANCE_SUMMARY'
                ? 'bg-white text-teal-800 shadow-xs border border-teal-300'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 text-teal-600" />
            <span>5. Rekap Kehadiran Siswa</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveDocType('COMMITTEE_ATTENDANCE');
              setPageOrientation('portrait');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
              activeDocType === 'COMMITTEE_ATTENDANCE'
                ? 'bg-white text-teal-800 shadow-xs border border-teal-300'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
            <span>6. Daftar Hadir Panitia</span>
          </button>
        </div>
      )}

      {/* TOAST ALERT NOTIFICATION */}
      {toastState && (
        <div
          className={`fixed top-16 left-1/2 -translate-x-1/2 z-80 px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg flex items-center gap-2 max-w-[calc(100vw-24px)] ${
            toastState.type === 'error'
              ? 'bg-rose-900 text-white border border-rose-500'
              : 'bg-slate-900 text-white'
          }`}
        >
          {toastState.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span className="truncate">{toastState.msg}</span>
        </div>
      )}

      {/* MAIN WORKSPACE: PREVIEW OR REVIEW & EDIT */}
      {viewMode === 'EDIT_ROSTER' ? (
        <div className="flex-1 bg-slate-100 p-3 sm:p-5 overflow-y-auto overscroll-contain flex flex-col">
          {/* ROOM SELECTOR TABS */}
          <div className="bg-white rounded-xl border border-slate-200 p-2.5 shadow-2xs mb-3 flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider mr-1 shrink-0">
                Pilih Ruangan:
              </span>
              {availableRooms.map((r) => {
                const classLabel = getRoomClassSummary(r);
                const count = (customRosterMap[r] || []).length;
                const isActive = activeEditRoom === r;

                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setActiveEditRoom(r)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[#0D5C46] text-white shadow-xs'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200'
                    }`}
                  >
                    <span>{r}</span>
                    {classLabel && (
                      <span className={`text-[11px] font-normal ${isActive ? 'text-emerald-100' : 'text-slate-500'}`}>
                        ({classLabel})
                      </span>
                    )}
                    <span className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold ${isActive ? 'bg-black/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setViewMode('PREVIEW')}
              className="inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition-all shadow-2xs cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Lihat Pratinjau (A4)</span>
            </button>
          </div>

          {/* ACTION TOOLBAR FOR CURRENT ACTIVE ROOM */}
          <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs mb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => handleAddStudent(activeEditRoom)}
                className="min-h-10 sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D5C46] hover:bg-[#094736] text-white text-xs font-bold transition-all cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Siswa</span>
              </button>

              <button
                type="button"
                onClick={handleRenumberAllSequentially}
                className="min-h-10 sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-bold transition-all cursor-pointer"
                title="Urutkan ulang nomor peserta 13-0820-001 dari Ruang 01 sampai ruangan terakhir"
              >
                <Hash className="w-3.5 h-3.5 text-sky-700" />
                <span>Urutkan No. Peserta</span>
              </button>

              {isActiveEditRoomClass7Smp && (
                <button
                  type="button"
                  onClick={handleSortClass7Gender}
                  className="min-h-10 sm:min-h-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold transition-all cursor-pointer"
                  title="Urutkan siswa Kelas 7: Laki-laki terlebih dahulu (A-Z), baru Perempuan (A-Z)"
                >
                  <Users className="w-3.5 h-3.5 text-indigo-700" />
                  <span>Urutkan Laki-laki Dulu</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => syncWithStudentDirectory(true)}
                className="min-h-10 sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold transition-colors cursor-pointer"
                title="Sinkronkan seluruh ruangan SMP & SMA dari Direktori Siswa"
              >
                <RefreshCw className="w-3.5 h-3.5 text-amber-700" />
                <span>Sinkron Direktori</span>
              </button>

              <button
                type="button"
                onClick={() => handleResetRoom(activeEditRoom)}
                className="min-h-10 sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                title={`Kembalikan ${activeEditRoom} ke daftar resmi default`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset {activeEditRoom}</span>
              </button>

              <button
                type="button"
                onClick={handleResetAllRooms}
                className="min-h-10 sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition-colors cursor-pointer"
                title={`Reset seluruh daftar siswa ${allUnifiedRooms.length} ruangan (SMP & SMA) ke data resmi default`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Semua ({allUnifiedRooms.length} Ruang)</span>
              </button>
            </div>
          </div>

          {/* MOBILE CARD EDITOR (INFINIX NOTE 8 FRIENDLY — TEXT >= 16PX, NO HORIZONTAL SQUEEZE) */}
          <div className="md:hidden space-y-2.5 pb-4">
            {(customRosterMap[activeEditRoom] || []).map((student, idx) => (
              <div
                key={idx}
                className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5 shadow-2xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-700">
                    <span className="w-6 h-6 rounded-lg bg-slate-100 flex items-center justify-center font-mono text-slate-800">
                      {student.urut || idx + 1}
                    </span>
                    <span>Peserta #{idx + 1}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteStudent(activeEditRoom, idx)}
                    className="min-w-10 min-h-10 inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    title="Hapus siswa ini"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <input
                  type="text"
                  value={student.fullName}
                  onChange={(e) => handleStudentChange(activeEditRoom, idx, 'fullName', e.target.value)}
                  className="w-full min-h-11 font-bold text-base uppercase bg-slate-50 border border-slate-300 rounded-xl px-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                  placeholder="NAMA LENGKAP SISWA"
                />

                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-6">
                    <input
                      type="text"
                      value={student.participantNumber}
                      onChange={(e) => handleStudentChange(activeEditRoom, idx, 'participantNumber', e.target.value)}
                      className="w-full min-h-11 font-mono text-base font-bold bg-white border border-slate-300 rounded-xl px-2.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                      placeholder="13-0820-001"
                    />
                  </div>
                  <div className="col-span-3">
                    <select
                      value={student.gender}
                      onChange={(e) => handleStudentChange(activeEditRoom, idx, 'gender', e.target.value)}
                      className="w-full min-h-11 font-bold text-base bg-white border border-slate-300 rounded-xl px-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                    >
                      <option value="L">L</option>
                      <option value="P">P</option>
                    </select>
                  </div>
                  <div className="col-span-3">
                    <input
                      type="text"
                      value={student.className}
                      onChange={(e) => handleStudentChange(activeEditRoom, idx, 'className', e.target.value)}
                      className="w-full min-h-11 text-center font-bold text-base bg-white border border-slate-300 rounded-xl px-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                      placeholder="Kelas"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* DESKTOP EDITABLE TABLE CARD */}
          <div className="hidden md:flex bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex-1 flex-col">
            <div className="overflow-x-auto flex-1">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                    <th className="py-2.5 px-3 text-center w-12">No</th>
                    <th className="py-2.5 px-3 text-left w-44">No. Peserta (13-0820-...)</th>
                    <th className="py-2.5 px-3 text-left">Nama Lengkap Siswa</th>
                    <th className="py-2.5 px-3 text-center w-20">L/P</th>
                    <th className="py-2.5 px-3 text-center w-28">Kelas</th>
                    <th className="py-2.5 px-3 text-center w-16">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(customRosterMap[activeEditRoom] || []).map((student, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2 px-3 text-center font-bold text-slate-500">
                        {student.urut || idx + 1}
                      </td>
                      <td className="py-1.5 px-3">
                        <input
                          type="text"
                          value={student.participantNumber}
                          onChange={(e) => handleStudentChange(activeEditRoom, idx, 'participantNumber', e.target.value)}
                          className="w-full font-mono text-xs font-bold bg-white border border-slate-300 rounded px-2 py-1 text-slate-800 focus:outline-none focus:ring-1 focus:ring-teal-500"
                          placeholder="13-0820-001"
                        />
                      </td>
                      <td className="py-1.5 px-3">
                        <input
                          type="text"
                          value={student.fullName}
                          onChange={(e) => handleStudentChange(activeEditRoom, idx, 'fullName', e.target.value)}
                          className="w-full font-bold text-xs uppercase bg-white border border-slate-300 rounded px-2.5 py-1 text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
                          placeholder="NAMA LENGKAP SISWA"
                        />
                      </td>
                      <td className="py-1.5 px-3 text-center">
                        <select
                          value={student.gender}
                          onChange={(e) => handleStudentChange(activeEditRoom, idx, 'gender', e.target.value)}
                          className="font-bold text-xs bg-white border border-slate-300 rounded px-2 py-1 text-slate-800 focus:outline-none focus:ring-1 focus:ring-teal-500 cursor-pointer"
                        >
                          <option value="L">L</option>
                          <option value="P">P</option>
                        </select>
                      </td>
                      <td className="py-1.5 px-3 text-center">
                        <input
                          type="text"
                          value={student.className}
                          onChange={(e) => handleStudentChange(activeEditRoom, idx, 'className', e.target.value)}
                          className="w-full text-center font-bold text-xs bg-white border border-slate-300 rounded px-2 py-1 text-slate-800 focus:outline-none focus:ring-1 focus:ring-teal-500"
                          placeholder="Kelas"
                        />
                      </td>
                      <td className="py-1.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleDeleteStudent(activeEditRoom, idx)}
                          className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Hapus siswa ini"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                <span>
                  Total: <strong>{(customRosterMap[activeEditRoom] || []).length} siswa</strong> di {activeEditRoom}. Perubahan otomatis tersimpan &amp; disinkronkan ke PDF, Word, dan Excel A4.
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleAddStudent(activeEditRoom)}
                className="text-xs font-bold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Siswa Lagi</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* LIVE FULL-VIEWPORT A4 DOCUMENT PREVIEW (RESPONSIVE FIT-TO-WIDTH, ZERO POPUP FRAME) */
        <div
          ref={previewContainerRef}
          className="flex-1 bg-slate-200/75 p-2 sm:p-6 overflow-auto overscroll-contain"
        >
          <div
            className="mx-auto bg-white shadow-lg border border-slate-300 overflow-hidden"
            style={{
              width: `${Math.round(docWidthPx * computedFitScale)}px`,
              height: `${Math.round(effectiveDocHeightPx * computedFitScale)}px`,
            }}
          >
            <iframe
              key={`${activeDocType}-${levelScope}-${selectedRoom}-${pageOrientation}`}
              ref={previewIframeRef}
              onLoad={handlePreviewIframeLoad}
              title="Pratinjau Dokumen Administrasi Ujian"
              srcDoc={currentHtml}
              className="border-none block"
              style={{
                width: `${docWidthPx}px`,
                height: `${effectiveDocHeightPx}px`,
                backgroundColor: '#ffffff',
                transform: computedFitScale < 1 ? `scale(${computedFitScale})` : undefined,
                transformOrigin: 'top left',
              }}
            />
          </div>
        </div>
      )}

      {/* MOBILE STICKY BOTTOM ACTION BAR (THUMB ZONE) */}
      <div className="md:hidden sticky bottom-0 bg-white/95 backdrop-blur-md border-t border-slate-200 px-3 pt-2 pb-[max(12px,env(safe-area-inset-bottom))] shrink-0 z-20 flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleDownloadA4}
          disabled={isExporting}
          className="flex-1 min-h-11 px-3 rounded-xl bg-[#0D5C46] hover:bg-[#094736] text-white text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Unduh PDF</span>
        </button>

        <button
          type="button"
          onClick={handlePrintA4}
          disabled={isExporting}
          className="min-h-11 px-3 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
        >
          <Printer className="w-4 h-4 shrink-0" />
          <span>Cetak</span>
        </button>

        <button
          type="button"
          onClick={handleExportWord}
          disabled={isExporting}
          className="min-h-11 px-3 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold flex items-center justify-center gap-1 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
          title="Unduh Word (.doc)"
        >
          <FileText className="w-4 h-4 shrink-0" />
          <span>Word</span>
        </button>

        <button
          type="button"
          onClick={handleExportExcel}
          disabled={isExporting}
          className="min-h-11 px-3 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold flex items-center justify-center gap-1 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
          title="Unduh Excel (.xlsx)"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>XLS</span>
        </button>
      </div>

      {/* DESKTOP STATUS FOOTER */}
      <footer className="hidden md:flex px-6 py-2 bg-white border-t border-slate-200 items-center justify-between gap-2 text-xs text-slate-500 shrink-0">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-teal-600" />
          <span>
            Format Dinas Resmi • Kertas A4 ({pageOrientation === 'landscape' ? '297×210mm' : '210×297mm'})
          </span>
        </div>
        <div className="font-semibold text-slate-700">
          {scopeSummaryLabel} • Ekspor Penuh (PDF, Word, Excel)
        </div>
      </footer>
    </div>,
    document.body
  );
};
