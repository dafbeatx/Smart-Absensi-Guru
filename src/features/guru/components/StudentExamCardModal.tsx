/**
 * SMART ABSENSI GURU - STUDENT EXAM CARD & BARCODE MODAL
 * Standard KTP Size (85.6mm x 54mm) • ISO/IEC 7810 ID-1 Standard
 * Segregated SMP Terpadu Al-Ittihadiyah (with Official Green Logo) vs SMA Terpadu As Salaam
 * Anti AI-Slop UI: Clean typography, live card preview, filter by rombel, and 8-Card A4 Print
 */

import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useBackHandler, BACK_PRIORITIES } from '../../../hooks/useBackNavigation';
import { StudentRepository } from '../../../repositories/StudentRepository';
import {
  BarcodeExamCardService,
  detectEducationLevel,
  filterStudentsByLevel,
  getDefaultAsasSchedule,
  type ExamCardRenderOptions,
  type ExamCardLevelScope,
  type ExamCardLayoutMode,
  type ExamScheduleDayItem,
  type EducationLevel,
} from '../../../lib/barcode-exam-card.lib';
import { SIGNATORY_OFFICIALS } from '../../../lib/excel-generator.lib';
import { useAuthStore } from '../../../store/useAuthStore';
import { useToastStore } from '../../../store/useToastStore';
import { SMP_AL_ITTIHADIYAH_LOGO_BASE64 } from '../../../assets/logo-smp-terpadu';
import { SMA_AS_SALAAM_LOGO_BASE64 } from '../../../assets/logo-sma-terpadu';
import type { StudentItem } from '../../../types/database.types';
import {
  Printer,
  Download,
  Search,
  Filter,
  Calendar,
  Building,
  RefreshCw,
  QrCode,
  Tag,
  CreditCard,
  Layers,
  GraduationCap,
  ArrowLeft,
  X,
} from 'lucide-react';

export interface StudentExamCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultClassName?: string;
}

export const StudentExamCardModal: React.FC<StudentExamCardModalProps> = ({
  isOpen,
  onClose,
  defaultClassName,
}) => {
  const { token } = useAuthStore();
  const { showToast } = useToastStore();

  const [students, setStudents] = useState<StudentItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Cakupan Jenjang: 'ALL' (Semua SMP & SMA Terpadu sebagai default), serta filter 'SMP' & 'SMA'
  const [selectedLevel, setSelectedLevel] = useState<ExamCardLevelScope>(() => {
    if (defaultClassName) return detectEducationLevel(defaultClassName);
    return 'ALL';
  });

  const [selectedClass, setSelectedClass] = useState<string>(defaultClassName || 'ALL');

  // Layout & Exam Configuration State
  const [layoutMode, setLayoutMode] = useState<ExamCardLayoutMode>('4_PER_A4_ASAS');
  const [examTitle, setExamTitle] = useState('ASESMEN SUMATIF AKHIR SEMESTER');
  const [academicYear, setAcademicYear] = useState('2026/2027');
  const [semester, setSemester] = useState<'Ganjil' | 'Genap'>('Ganjil');
  const [roomName, setRoomName] = useState('01');
  const [kotaTanggal, setKotaTanggal] = useState('Bogor, Desember 2026');
  const [showScheduleEditor, setShowScheduleEditor] = useState(false);
  const [scheduleSmp, setScheduleSmp] = useState<ExamScheduleDayItem[]>(() => getDefaultAsasSchedule('SMP'));
  const [scheduleSma, setScheduleSma] = useState<ExamScheduleDayItem[]>(() => getDefaultAsasSchedule('SMA'));
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

  // Load students on modal open
  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    const loadStudents = async () => {
      setIsLoading(true);
      try {
        const data = await StudentRepository.getStudents(token || undefined);
        if (isMounted) {
          setStudents(data);
          if (data.length > 0) {
            setSelectedStudentId((prev) => prev || data[0].id);
          }
        }
      } catch (err) {
        console.warn('Failed to load students for exam card:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    loadStudents();
    return () => {
      isMounted = false;
    };
  }, [isOpen, token]);

  // Hitung jumlah siswa per jenjang
  const smpStudentsCount = useMemo(() => filterStudentsByLevel(students, 'SMP').length, [students]);
  const smaStudentsCount = useMemo(() => filterStudentsByLevel(students, 'SMA').length, [students]);

  // Daftar siswa yang sudah difilter murni per jenjang
  const levelStudents = useMemo(() => {
    return filterStudentsByLevel(students, selectedLevel);
  }, [students, selectedLevel]);

  // Unique Classes list per jenjang (tidak bercampur antara SMP dan SMA)
  const availableClasses = useMemo(() => {
    const set = new Set<string>();
    levelStudents.forEach((s) => {
      if (s.className) set.add(s.className);
    });
    return Array.from(set).sort();
  }, [levelStudents]);

  // Filtered students by class and search
  const filteredStudents = useMemo(() => {
    return levelStudents.filter((s) => {
      const matchClass = selectedClass === 'ALL' || s.className === selectedClass;
      const q = searchQuery.toLowerCase();
      const matchSearch =
        !q ||
        s.fullName.toLowerCase().includes(q) ||
        (s.nisn && s.nisn.toLowerCase().includes(q));
      return matchClass && matchSearch;
    });
  }, [levelStudents, selectedClass, searchQuery]);

  // Selected student for live preview
  const activeStudent = useMemo(() => {
    if (!filteredStudents.length) return null;
    return filteredStudents.find((s) => s.id === selectedStudentId) || filteredStudents[0];
  }, [filteredStudents, selectedStudentId]);

  // Live barcode SVG for the previewed student
  const previewBarcodeSvg = useMemo(() => {
    if (!activeStudent) return '';
    return BarcodeExamCardService.generateBarcodeSVG(activeStudent.nisn || activeStudent.id, {
      width: 0.95,
      height: 20,
      displayValue: true,
    });
  }, [activeStudent]);

  // Konfigurasi kop pratinjau & banner aktif sesuai cakupan ('ALL' | 'SMP' | 'SMA')
  const activePreviewLevel: EducationLevel =
    selectedLevel === 'ALL'
      ? activeStudent
        ? detectEducationLevel(activeStudent.className)
        : 'SMP'
      : selectedLevel;
  const isUnifiedLevel = selectedLevel === 'ALL';
  const isPreviewSMP = activePreviewLevel === 'SMP';
  const previewSchoolName = isPreviewSMP ? 'SMP TERPADU AL-ITTIHADIYAH' : 'SMA TERPADU AS SALAAM';
  const bannerSchoolName = isUnifiedLevel
    ? 'SMP TERPADU AL-ITTIHADIYAH & SMA TERPADU AS SALAAM'
    : previewSchoolName;
  const previewSchoolColor = isPreviewSMP ? '#047857' : '#065f46';
  const bannerBgClass = isUnifiedLevel
    ? 'bg-[#023246]'
    : selectedLevel === 'SMP'
    ? 'bg-[#047857]'
    : 'bg-[#023246]';
  const previewLogoSrc = isPreviewSMP ? SMP_AL_ITTIHADIYAH_LOGO_BASE64 : SMA_AS_SALAAM_LOGO_BASE64;
  const logoSrc = selectedLevel === 'SMA' ? SMA_AS_SALAAM_LOGO_BASE64 : SMP_AL_ITTIHADIYAH_LOGO_BASE64;
  const levelDisplayLabel = isUnifiedLevel ? 'SMP & SMA' : selectedLevel;
  const levelFileSlug = isUnifiedLevel ? 'SMP_SMA' : selectedLevel;

  const examOptions: ExamCardRenderOptions = useMemo(() => {
    return {
      level: selectedLevel,
      layoutMode,
      examTitle,
      academicYear,
      semester,
      roomName,
      kotaTanggal,
      scheduleSmp,
      scheduleSma,
      institutionName: bannerSchoolName,
      institutionAddress:
        selectedLevel === 'SMA' ? 'Bogor - Jawa Barat' : 'Ciampea - Bogor',
      principalName: SIGNATORY_OFFICIALS.KEPSEK_NAME,
    };
  }, [selectedLevel, layoutMode, examTitle, academicYear, semester, roomName, kotaTanggal, scheduleSmp, scheduleSma, bannerSchoolName]);

  const buildSingleStudentOptions = (student: StudentItem): ExamCardRenderOptions => {
    const stLevel = detectEducationLevel(student.className);
    return {
      ...examOptions,
      level: stLevel,
      institutionName: stLevel === 'SMP' ? 'SMP TERPADU AL-ITTIHADIYAH' : 'SMA TERPADU AS SALAAM',
      institutionAddress: stLevel === 'SMP' ? 'Ciampea - Bogor' : 'Bogor - Jawa Barat',
    };
  };

  const handlePrintAllFiltered = () => {
    if (filteredStudents.length === 0) {
      showToast('error', 'Tidak Ada Siswa', `Tidak ada data siswa (${levelDisplayLabel}) yang terpilih untuk dicetak.`);
      return;
    }

    const opened = BarcodeExamCardService.printExamCards(filteredStudents, examOptions);
    if (opened) {
      showToast(
        'success',
        'Jendela Cetak Dibuka',
        `Menyiapkan ${filteredStudents.length} kartu ujian ${levelDisplayLabel} (${layoutMode === '4_PER_A4_ASAS' ? 'Format ASAS • 4 kartu/lembar A4' : 'Ukuran KTP • 8 kartu/lembar A4'}).`
      );
    } else {
      showToast(
        'info',
        'Dialihkan ke Unduhan PDF',
        `Pop-up cetak diblokir — mengunduh PDF ${filteredStudents.length} kartu ujian ${levelDisplayLabel}.`
      );
    }
  };

  const handlePrintSingle = (student: StudentItem) => {
    const stOptions = buildSingleStudentOptions(student);
    const opened = BarcodeExamCardService.printExamCards([student], stOptions);
    if (opened) {
      showToast('success', 'Mencetak Kartu', `Kartu ujian KTP untuk ${student.fullName} (${stOptions.level}) siap dicetak.`);
    }
  };

  const handleDownloadAllFiltered = async () => {
    if (filteredStudents.length === 0) {
      showToast('error', 'Tidak Ada Siswa', `Tidak ada data siswa (${levelDisplayLabel}) yang terpilih untuk diunduh.`);
      return;
    }
    const cleanYear = academicYear.replace(/\//g, '-');
    showToast('info', 'Menyiapkan PDF', `Sedang menyusun file PDF untuk ${filteredStudents.length} kartu siswa...`);
    await BarcodeExamCardService.downloadExamCardsA4(
      filteredStudents,
      examOptions,
      `${layoutMode === '4_PER_A4_ASAS' ? 'Kartu_Peserta_4perA4' : 'Kartu_Peserta'}_${levelFileSlug}_${cleanYear}.pdf`
    );
    showToast(
      'success',
      'Kartu Ujian Diunduh',
      `File PDF ${filteredStudents.length} kartu ujian ${levelDisplayLabel} berhasil diunduh.`
    );
  };

  const handleDownloadSingle = async (student: StudentItem) => {
    const cleanName = student.fullName.replace(/[^\w]/g, '_');
    const stOptions = buildSingleStudentOptions(student);
    showToast('info', 'Menyiapkan PDF', `Sedang menyusun file PDF kartu ${student.fullName}...`);
    await BarcodeExamCardService.downloadExamCardsA4(
      [student],
      stOptions,
      `Kartu_Peserta_${cleanName}_${stOptions.level}.pdf`
    );
    showToast('success', 'Kartu Diunduh', `File PDF kartu ujian untuk ${student.fullName} berhasil diunduh.`);
  };

  useBackHandler({
    id: 'modal_generator_kartu_peserta_ujian_barcode_siswa',
    isOpen,
    priority: BACK_PRIORITIES.MODAL,
    title: 'Generator Kartu Peserta Ujian & Barcode Siswa',
    onBack: onClose,
  });

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 h-dvh w-full bg-[#F8FAFC] flex flex-col overflow-hidden animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exam-card-generator-title"
    >
      {/* 1. STICKY HEADER PENUH */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200 pt-[env(safe-area-inset-top)] shrink-0">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Kembali"
              className="w-11 h-11 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 active:scale-95 flex items-center justify-center shrink-0 cursor-pointer transition-all"
            >
              <ArrowLeft className="w-5 h-5 md:hidden" />
              <X className="w-5 h-5 hidden md:block" />
            </button>
            <div className="min-w-0">
              <h2
                id="exam-card-generator-title"
                className="text-sm sm:text-lg font-extrabold text-slate-900 tracking-tight truncate"
              >
                Generator Kartu Peserta Ujian &amp; Barcode Siswa
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {filteredStudents.length} Siswa ({levelDisplayLabel}) • {layoutMode === '4_PER_A4_ASAS' ? '4 Kartu / Lembar A4 (ASAS)' : '8 Kartu / Lembar A4 (KTP)'}
              </p>
            </div>
          </div>

          <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-[#0D5C46] border border-emerald-200 text-xs font-bold shrink-0">
            <QrCode className="w-3.5 h-3.5" />
            Standar Cetak A4
          </span>
        </div>
      </header>

      {/* 2. SCROLLABLE FULL-SCREEN WORKSPACE */}
      <main className="flex-1 overflow-y-auto overscroll-contain">
        <div className="max-w-7xl mx-auto w-full px-3.5 sm:px-6 py-4 space-y-4 text-slate-800">
        {/* ── 1. TAB PEMILIH CAKUPAN JENJANG (TERPADU + FILTER SMP/SMA) ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-2 bg-slate-100 rounded-2xl border border-slate-200">
          <div className="flex items-center gap-1.5 p-1 bg-white rounded-xl shadow-2xs border border-slate-200/80 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => {
                setSelectedLevel('ALL');
                setSelectedClass('ALL');
              }}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg font-bold text-xs transition-all cursor-pointer whitespace-nowrap ${
                selectedLevel === 'ALL'
                  ? 'bg-[#0D5C46] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>Semua (SMP &amp; SMA)</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                selectedLevel === 'ALL' ? 'bg-emerald-900 text-emerald-100' : 'bg-slate-200 text-slate-700'
              }`}>
                {students.length} Siswa
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedLevel('SMP');
                setSelectedClass('ALL');
              }}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg font-bold text-xs transition-all cursor-pointer whitespace-nowrap ${
                selectedLevel === 'SMP'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <img
                src={SMP_AL_ITTIHADIYAH_LOGO_BASE64}
                alt="Logo SMP"
                className="w-4 h-4 object-contain rounded-full bg-white p-0.2 shrink-0"
              />
              <span>SMP Al-Ittihadiyah</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                selectedLevel === 'SMP' ? 'bg-emerald-800 text-emerald-100' : 'bg-slate-200 text-slate-700'
              }`}>
                {smpStudentsCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedLevel('SMA');
                setSelectedClass('ALL');
              }}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg font-bold text-xs transition-all cursor-pointer whitespace-nowrap ${
                selectedLevel === 'SMA'
                  ? 'bg-[#023246] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5 shrink-0" />
              <span>SMA As Salaam</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                selectedLevel === 'SMA' ? 'bg-[#18536B] text-cyan-100' : 'bg-slate-200 text-slate-700'
              }`}>
                {smaStudentsCount}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 bg-white rounded-xl border border-slate-200 shrink-0">
            <button
              type="button"
              onClick={() => setLayoutMode('4_PER_A4_ASAS')}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                layoutMode === '4_PER_A4_ASAS'
                  ? 'bg-[#0D5C46] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>4 Kartu / A4 (ASAS)</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('8_PER_A4_KTP')}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                layoutMode === '8_PER_A4_KTP'
                  ? 'bg-[#023246] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>8 Kartu / A4 (KTP)</span>
            </button>
          </div>
        </div>

        {/* ── 2. BANNER INFO KOP DAN TOMBOL CETAK UTAMA ───────────────────── */}
        <div
          className={`p-3 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md text-white transition-colors ${bannerBgClass}`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 shadow-xs">
              <img src={logoSrc} alt="Logo" className="w-full h-full object-contain" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="bg-amber-400 text-slate-950 text-[9.5px] font-black px-2 py-0.2 rounded-full uppercase tracking-tight">
                  {layoutMode === '4_PER_A4_ASAS'
                    ? 'Format ASAS Sinkron • 4 Kartu / Lembar A4'
                    : 'Standar KTP • 8 Kartu / Lembar A4'}
                </span>
              </div>
              <h4 className="font-black text-xs sm:text-sm text-white tracking-tight truncate">
                {bannerSchoolName}
              </h4>
              <p className="text-[10px] text-emerald-100/90 truncate">
                {isUnifiedLevel
                  ? 'Mode Terpadu SMP & SMA • Kop, logo, dan pengesahan tiap kartu otomatis mengikuti jenjang siswa'
                  : selectedLevel === 'SMP'
                  ? 'Kop dilengkapi Logo Resmi Hijau Al-Ittihadiyah & Ciampea Bogor'
                  : 'Kop Surat Resmi SMA Terpadu As Salaam'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 border border-white/25 text-xs font-bold text-white tabular-nums">
              <QrCode className="w-3.5 h-3.5" />
              <span>{filteredStudents.length} Kartu Siap Cetak ({levelDisplayLabel})</span>
            </span>
          </div>
        </div>

        {/* ── 3. KONTROL PENGATURAN UJIAN & FILTER SISWA ─────────────────── */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 bg-slate-50 p-3 rounded-2xl border border-slate-200">
          <div>
            <label className="flex items-center gap-1 text-[11px] font-bold text-slate-700 mb-1">
              <Tag className="w-3.5 h-3.5 text-[#287094]" />
              Jenis Asesmen
            </label>
            <select
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              className="w-full min-h-11 sm:min-h-0 bg-white border border-slate-300 rounded-xl px-2.5 py-2 sm:p-1.5 text-base sm:text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#287094]"
            >
              <option value="ASESMEN SUMATIF AKHIR SEMESTER">Asesmen Sumatif Akhir Semester (ASAS)</option>
              <option value="ASESMEN SUMATIF TENGAH SEMESTER">Asesmen Sumatif Tengah Semester (ASTS)</option>
              <option value="Penilaian Akhir Semester (PAS) Ganjil">Penilaian Akhir Semester (PAS)</option>
              <option value="Penilaian Tengah Semester (PTS) Ganjil">Penilaian Tengah Semester (PTS)</option>
              <option value="Penilaian Akhir Tahun (PAT) Genap">Penilaian Akhir Tahun (PAT / UKK)</option>
              <option value="Asesmen Sumatif Akhir Jenjang (ASAJ)">Asesmen Sumatif Akhir Jenjang (ASAJ)</option>
              <option value="Ujian Sekolah Berbasis Komputer (USBK)">Ujian Sekolah Komputer (USBK)</option>
            </select>
          </div>

          <div>
            <label className="flex items-center gap-1 text-[11px] font-bold text-slate-700 mb-1">
              <Calendar className="w-3.5 h-3.5 text-[#287094]" />
              Tahun Ajaran & Semester
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                placeholder="2026/2027"
                className="w-2/3 min-h-11 sm:min-h-0 bg-white border border-slate-300 rounded-xl px-2.5 py-2 sm:p-1.5 text-base sm:text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#287094]"
              />
              <select
                value={semester}
                onChange={(e) => setSemester(e.target.value as 'Ganjil' | 'Genap')}
                className="w-1/3 min-h-11 sm:min-h-0 bg-white border border-slate-300 rounded-xl px-2 py-2 sm:p-1.5 text-base sm:text-xs font-bold text-slate-800 focus:outline-none"
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            </div>
          </div>

          <div>
            <label className="flex items-center gap-1 text-[11px] font-bold text-slate-700 mb-1">
              <Building className="w-3.5 h-3.5 text-[#287094]" />
              Ruangan Ujian
            </label>
            <input
              type="text"
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              placeholder="Ruang 01"
              className="w-full min-h-11 sm:min-h-0 bg-white border border-slate-300 rounded-xl px-2.5 py-2 sm:p-1.5 text-base sm:text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#287094]"
            />
          </div>

          <div>
            <label className="flex items-center gap-1 text-[11px] font-bold text-slate-700 mb-1">
              <Filter className="w-3.5 h-3.5 text-[#287094]" />
              Rombel / Kelas ({levelDisplayLabel})
            </label>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="w-full min-h-11 sm:min-h-0 bg-white border border-slate-300 rounded-xl px-2.5 py-2 sm:p-1.5 text-base sm:text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#287094]"
            >
              <option value="ALL">Semua Kelas {levelDisplayLabel} ({levelStudents.length} Siswa)</option>
              {availableClasses.map((cls) => (
                <option key={cls} value={cls}>
                  {cls} ({levelStudents.filter((s) => s.className === cls).length} Siswa)
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
            <div className="flex items-center gap-2 flex-1">
              <label className="text-[11px] font-bold text-slate-700 shrink-0">Tanggal TTD:</label>
              <input
                type="text"
                value={kotaTanggal}
                onChange={(e) => setKotaTanggal(e.target.value)}
                placeholder="Bogor, Desember 2026"
                className="flex-1 max-w-xs min-h-10 sm:min-h-0 bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-base sm:text-xs font-semibold text-slate-800"
              />
            </div>
            {layoutMode === '4_PER_A4_ASAS' && (
              <button
                type="button"
                onClick={() => setShowScheduleEditor((v) => !v)}
                className="min-h-10 sm:min-h-8 px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
              >
                {showScheduleEditor ? 'Tutup Edit Jadwal Ujian' : 'Atur Jadwal Ujian pada Kartu'}
              </button>
            )}
          </div>

          {layoutMode === '4_PER_A4_ASAS' && showScheduleEditor && (
            <div className="md:col-span-4 bg-white rounded-xl border border-slate-200 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-slate-800">
                  Jadwal Ujian pada Kartu ({isPreviewSMP ? 'SMP Terpadu Al-Ittihadiyah' : 'SMA Terpadu As Salaam'})
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setScheduleSmp(getDefaultAsasSchedule('SMP'));
                    setScheduleSma(getDefaultAsasSchedule('SMA'));
                  }}
                  className="text-[11px] font-bold text-[#0D5C46] hover:underline cursor-pointer"
                >
                  Reset ke Bawaan ASAS
                </button>
              </div>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {(isPreviewSMP ? scheduleSmp : scheduleSma).map((day, dIdx) => (
                  <div key={day.no} className="p-2 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                    <input
                      type="text"
                      value={day.hariTanggal}
                      onChange={(e) => {
                        const setter = isPreviewSMP ? setScheduleSmp : setScheduleSma;
                        setter((prev) => prev.map((d, i) => (i === dIdx ? { ...d, hariTanggal: e.target.value } : d)));
                      }}
                      className="w-full min-h-10 sm:min-h-8 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-base sm:text-xs font-bold text-slate-900"
                    />
                    <div className="space-y-1.5">
                      {day.slots.map((sl, sIdx) => (
                        <div key={sIdx} className="grid grid-cols-5 gap-1.5">
                          <input
                            type="text"
                            value={sl.waktu}
                            onChange={(e) => {
                              const setter = isPreviewSMP ? setScheduleSmp : setScheduleSma;
                              setter((prev) =>
                                prev.map((d, i) =>
                                  i === dIdx
                                    ? { ...d, slots: d.slots.map((x, xi) => (xi === sIdx ? { ...x, waktu: e.target.value } : x)) }
                                    : d
                                )
                              );
                            }}
                            className="col-span-2 min-h-10 sm:min-h-8 bg-white border border-slate-200 rounded-lg px-2 py-1 text-base sm:text-xs font-mono text-slate-800"
                          />
                          <input
                            type="text"
                            value={sl.mapel}
                            onChange={(e) => {
                              const setter = isPreviewSMP ? setScheduleSmp : setScheduleSma;
                              setter((prev) =>
                                prev.map((d, i) =>
                                  i === dIdx
                                    ? { ...d, slots: d.slots.map((x, xi) => (xi === sIdx ? { ...x, mapel: e.target.value } : x)) }
                                    : d
                                )
                              );
                            }}
                            className="col-span-3 min-h-10 sm:min-h-8 bg-white border border-slate-200 rounded-lg px-2 py-1 text-base sm:text-xs font-semibold text-slate-800"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ── 4. DUA KOLOM PENUH: DAFTAR SISWA (KIRI) & PRATINJAU KARTU (KANAN) ── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* KOLOM KIRI: DAFTAR SISWA */}
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs flex flex-col h-96 lg:h-128">
            <div className="p-2 border-b border-slate-100 bg-slate-50/70">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-3.5 sm:top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder={`Cari nama/NISN siswa ${levelDisplayLabel}...`}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full min-h-11 sm:min-h-0 pl-8 pr-3 py-2 sm:py-1.5 bg-white border border-slate-200 rounded-xl text-base sm:text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#287094]"
                />
              </div>
              <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500 px-1">
                <span>
                  Menampilkan <strong>{filteredStudents.length}</strong> siswa ({levelDisplayLabel})
                </span>
                <span className="font-semibold text-emerald-800">
                  {selectedClass === 'ALL' ? `Semua Rombel ${levelDisplayLabel}` : selectedClass}
                </span>
              </div>
            </div>

            {/* List Siswa */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {isLoading ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  <RefreshCw className="w-5 h-5 mx-auto mb-2 animate-spin text-[#287094]" />
                  Memuat data siswa {levelDisplayLabel}...
                </div>
              ) : filteredStudents.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  Tidak ada data siswa {levelDisplayLabel} yang cocok dengan filter.
                </div>
              ) : (
                filteredStudents.map((s, idx) => {
                  const isSelected = activeStudent?.id === s.id;
                  return (
                    <div
                      key={s.id}
                      onClick={() => setSelectedStudentId(s.id)}
                      className={`p-2 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        isSelected ? 'bg-emerald-50/80 border-l-4 border-emerald-600' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-base">{s.gender === 'P' ? '👩‍🎓' : '🧑‍🎓'}</span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {idx + 1}. {s.fullName}
                          </p>
                          <p className="text-[10px] text-slate-500 font-mono">
                            NISN: {s.nisn || '-'} • {s.className}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownloadSingle(s);
                          }}
                          className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 flex items-center justify-center text-slate-500 hover:text-sky-700 hover:bg-sky-50 rounded-lg transition-colors cursor-pointer"
                          title="Unduh kartu siswa ini saja"
                          aria-label={`Unduh kartu ${s.fullName}`}
                        >
                          <Download className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePrintSingle(s);
                          }}
                          className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 flex items-center justify-center text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                          title="Cetak kartu siswa ini saja"
                          aria-label={`Cetak kartu ${s.fullName}`}
                        >
                          <Printer className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* KOLOM KANAN: LIVE CARD PREVIEW PENUH */}
          <div className="lg:col-span-8 bg-slate-100 p-3 sm:p-5 rounded-2xl border border-slate-200 flex flex-col items-center justify-center lg:min-h-128">
            <div className="w-full flex items-center justify-between mb-2 px-1">
              <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                <QrCode className="w-3.5 h-3.5 text-emerald-700" />
                {layoutMode === '4_PER_A4_ASAS'
                  ? 'Pratinjau Kartu Ujian Format ASAS (4 Kartu / A4)'
                  : 'Pratinjau Fisik Kartu Ujian (Ukuran KTP)'}
              </span>
              <span className="text-[10px] bg-slate-200 text-slate-700 px-2 py-0.5 rounded-md font-mono font-bold">
                {layoutMode === '4_PER_A4_ASAS' ? '198 mm x 67.5 mm (4/A4)' : '85.6 mm x 54.0 mm'}
              </span>
            </div>

            {activeStudent ? (layoutMode === '4_PER_A4_ASAS' ? (
              <div className="w-full bg-white rounded-lg border-2 border-slate-900 shadow-md overflow-hidden grid grid-cols-1 md:grid-cols-12 text-slate-900">
                {/* Panel Kiri: KARTU PESERTA */}
                <div className="md:col-span-5 md:border-r-2 border-b-2 md:border-b-0 border-slate-900 p-2.5 flex flex-col justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 border-b-2 border-double border-slate-900 pb-1.5">
                      <img src={previewLogoSrc} alt="Logo" className="w-7 h-7 object-contain shrink-0" />
                      <div className="flex-1 text-center leading-tight min-w-0">
                        <p className="text-[8.5px] font-black">KARTU PESERTA</p>
                        <p className="text-[7.5px] font-extrabold truncate">{examTitle.toUpperCase()}</p>
                        <p className="text-[7.5px] font-black truncate">{previewSchoolName}</p>
                        <p className="text-[6.5px] font-bold text-slate-600">TAHUN PELAJARAN {academicYear}</p>
                      </div>
                    </div>
                    <table className="w-full text-[8px] mt-1.5 leading-snug">
                      <tbody>
                        <tr>
                          <td className="w-16 font-semibold text-slate-600 py-0.5">No. Peserta</td>
                          <td className="w-2 font-bold">:</td>
                          <td className="font-mono font-black">
                            {BarcodeExamCardService.formatAsasParticipantNumber(
                              activeStudent,
                              Math.max(0, filteredStudents.findIndex((x) => x.id === activeStudent.id))
                            )}
                          </td>
                        </tr>
                        <tr>
                          <td className="font-semibold text-slate-600 py-0.5">Nama</td>
                          <td className="font-bold">:</td>
                          <td className="font-extrabold uppercase truncate max-w-36">{activeStudent.fullName}</td>
                        </tr>
                        <tr>
                          <td className="font-semibold text-slate-600 py-0.5">Ruang / Kls</td>
                          <td className="font-bold">:</td>
                          <td className="font-bold">{roomName.replace(/^Ruang\s+/i, '') || '01'} • {activeStudent.className}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="flex items-end justify-between gap-2 pt-1">
                    <div className="flex items-end gap-1.5 min-w-0">
                      <div className="w-9 h-12 border border-slate-500 bg-slate-50 flex items-center justify-center text-[6px] font-bold text-slate-500 text-center shrink-0">
                        FOTO<br />3x4
                      </div>
                      <div className="max-w-24 overflow-hidden" dangerouslySetInnerHTML={{ __html: previewBarcodeSvg }} />
                    </div>
                    <div className="text-[7px] leading-tight text-left w-28 shrink-0 relative">
                      <p>{kotaTanggal}</p>
                      <p className="font-bold mb-3">Kepala Sekolah,</p>
                      <p className="font-extrabold underline truncate">{SIGNATORY_OFFICIALS.KEPSEK_NAME}</p>
                    </div>
                  </div>
                </div>

                {/* Panel Kanan: JADWAL PELAJARAN & PARAF PENGAWAS */}
                <div className="md:col-span-7 p-2 flex flex-col justify-between gap-1.5 overflow-x-auto">
                  <div className="flex items-stretch justify-between gap-1.5">
                    <div className="flex-1 text-center leading-tight min-w-0">
                      <p className="text-[8.5px] font-black">JADWAL PELAJARAN</p>
                      <p className="text-[7px] font-extrabold truncate">{examTitle.toUpperCase()}</p>
                      <p className="text-[7.5px] font-black truncate">{previewSchoolName}</p>
                      <p className="text-[6.5px] font-bold text-slate-600">TAHUN PELAJARAN {academicYear}</p>
                    </div>
                    <div className="w-11 border border-slate-900 flex flex-col text-center shrink-0">
                      <span className="text-[6px] font-bold bg-slate-100 border-b border-slate-900 py-0.5">No.Urut</span>
                      <span className="text-xs font-black flex-1 flex items-center justify-center tabular-nums">
                        {Math.max(1, filteredStudents.findIndex((x) => x.id === activeStudent.id) + 1)}
                      </span>
                    </div>
                  </div>

                  <table className="w-full border-collapse text-[6.5px] leading-tight">
                    <thead>
                      <tr className="bg-slate-100 font-black text-center">
                        <th className="border border-slate-900 px-1 py-0.5 w-4">No</th>
                        <th className="border border-slate-900 px-1 py-0.5">Hari/Tanggal</th>
                        <th className="border border-slate-900 px-1 py-0.5">Waktu</th>
                        <th className="border border-slate-900 px-1 py-0.5">Mata Pelajaran</th>
                        <th className="border border-slate-900 px-1 py-0.5 w-14">Paraf Pengawas</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(isPreviewSMP ? scheduleSmp : scheduleSma).map((day) =>
                        day.slots.map((slot, sIdx) => (
                          <tr key={`${day.no}-${sIdx}`}>
                            {sIdx === 0 && (
                              <>
                                <td className="border border-slate-900 px-1 py-0.5 text-center font-bold" rowSpan={day.slots.length}>
                                  {day.no}
                                </td>
                                <td className="border border-slate-900 px-1 py-0.5 font-semibold" rowSpan={day.slots.length}>
                                  {day.hariTanggal}
                                </td>
                              </>
                            )}
                            <td className="border border-slate-900 px-1 py-0.5 text-center tabular-nums whitespace-nowrap">{slot.waktu}</td>
                            <td className="border border-slate-900 px-1 py-0.5 font-semibold">{slot.mapel}</td>
                            <td className="border border-slate-900 px-1 py-0.5" />
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div
                className="w-full max-w-sm bg-white rounded-xl p-3 shadow-md space-y-1.5 relative overflow-hidden font-sans border-2"
                style={{ borderColor: previewSchoolColor }}
              >
                {/* Kop Kartu dengan Logo */}
                <div
                  className="flex items-center gap-2 pb-1.5 border-b-2"
                  style={{ borderColor: previewSchoolColor }}
                >
                  <div className="w-8 h-8 flex items-center justify-center shrink-0">
                    <img src={previewLogoSrc} alt="Logo" className="w-full h-full object-contain" />
                  </div>
                  <div className="text-center flex-1 min-w-0">
                    <p
                      className="text-[9.5px] font-black uppercase tracking-tight truncate leading-tight"
                      style={{ color: previewSchoolColor }}
                    >
                      {previewSchoolName}
                    </p>
                    <p className="text-[9px] font-black text-slate-900 uppercase truncate leading-tight">
                      {examTitle}
                    </p>
                    <p className="text-[7px] font-semibold text-slate-500 truncate leading-tight">
                      TA {academicYear} • SEMESTER {semester.toUpperCase()} • {isPreviewSMP ? 'CIAMPEA BOGOR' : 'BOGOR JAWA BARAT'}
                    </p>
                  </div>
                </div>

                {/* Badan Kartu */}
                <div className="flex gap-2.5 items-center py-0.5">
                  {/* Foto Siswa */}
                  <div className="w-12 h-16 bg-slate-100 border border-slate-300 rounded-md flex flex-col items-center justify-center text-center p-0.5 shrink-0">
                    <span className="text-xl">{activeStudent.gender === 'P' ? '👩‍🎓' : '🧑‍🎓'}</span>
                    <span className="text-[6.5px] text-slate-400 font-bold mt-0.5">3x4</span>
                  </div>

                  {/* Biodata Siswa */}
                  <table className="flex-1 text-[8.5px] border-collapse leading-tight">
                    <tbody>
                      <tr>
                        <td className="w-16 text-slate-500 font-semibold py-0.2">No. Peserta</td>
                        <td className="w-2 font-bold">:</td>
                        <td className="font-mono font-black py-0.2" style={{ color: previewSchoolColor }}>
                          {BarcodeExamCardService.formatExamParticipantNumber(activeStudent, 0)}
                        </td>
                      </tr>
                      <tr>
                        <td className="text-slate-500 font-semibold py-0.2">Nama Siswa</td>
                        <td className="font-bold">:</td>
                        <td className="font-black text-slate-900 py-0.2 text-[9px] truncate max-w-36">
                          {activeStudent.fullName}
                        </td>
                      </tr>
                      <tr>
                        <td className="text-slate-500 font-semibold py-0.2">NISN</td>
                        <td className="font-bold">:</td>
                        <td className="font-mono font-bold text-slate-800 py-0.2">
                          {activeStudent.nisn || '-'}
                        </td>
                      </tr>
                      <tr>
                        <td className="text-slate-500 font-semibold py-0.2">Kelas / Rombel</td>
                        <td className="font-bold">:</td>
                        <td className="font-bold text-slate-800 py-0.2">{activeStudent.className}</td>
                      </tr>
                      <tr>
                        <td className="text-slate-500 font-semibold py-0.2">Ruang Ujian</td>
                        <td className="font-bold">:</td>
                        <td className="font-bold text-emerald-800 py-0.2">{roomName}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Footer Kartu: Barcode & Tanda Tangan */}
                <div className="border-t border-dashed border-slate-300 pt-1.5 flex items-end justify-between gap-1">
                  <div className="max-w-32 overflow-hidden">
                    <div
                      dangerouslySetInnerHTML={{ __html: previewBarcodeSvg }}
                      className="scale-85 origin-left"
                    />
                  </div>

                  <div className="text-center text-[7px] relative w-24 leading-tight shrink-0">
                    <p className="text-slate-600">Mengetahui,</p>
                    <p className="font-bold text-slate-900">Kepala Sekolah</p>
                    <div className="h-6 relative">
                      {!isPreviewSMP && (
                        <img
                          src="/stempel-ttd-kepsek-as-salaam.png"
                          alt="Tanda Tangan & Stempel Kepala Sekolah"
                          className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-16 h-12 object-contain pointer-events-none opacity-95 z-10"
                        />
                      )}
                    </div>
                    <p className="font-black text-slate-900 underline truncate relative z-20">
                      {SIGNATORY_OFFICIALS.KEPSEK_NAME}
                    </p>
                  </div>
                </div>
              </div>
            )) : (
              <div className="p-8 text-center text-xs text-slate-400">
                Pilih salah satu siswa di daftar sebelah kiri untuk melihat kartu.
              </div>
            )}
          </div>
        </div>
        </div>
      </main>

      {/* 3. STICKY ACTION BAR (THUMB ZONE MOBILE & DESKTOP TOOLBAR) */}
      <footer className="sticky bottom-0 z-20 bg-white/95 backdrop-blur-md border-t border-slate-200 shrink-0 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-600">
            <span className="font-bold text-slate-900 tabular-nums">{filteredStudents.length} Siswa</span>
            <span>({levelDisplayLabel})</span>
            <span>•</span>
            <span className="font-semibold text-[#0D5C46]">
              {layoutMode === '4_PER_A4_ASAS' ? 'Format ASAS Sinkron (4 Kartu / A4)' : 'Standar KTP (8 Kartu / A4)'}
            </span>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleDownloadAllFiltered}
              disabled={isLoading || filteredStudents.length === 0}
              className="flex-1 sm:flex-initial h-11 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-bold shadow-2xs disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
              title="Unduh semua kartu peserta ujian dalam format PDF resmi"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span className="truncate">Unduh PDF ({filteredStudents.length})</span>
            </button>
            <button
              type="button"
              onClick={handlePrintAllFiltered}
              disabled={isLoading || filteredStudents.length === 0}
              className="flex-1 sm:flex-initial h-11 px-5 rounded-xl bg-[#0D5C46] hover:bg-[#094736] text-white text-xs sm:text-sm font-extrabold shadow-md shadow-[#0D5C46]/20 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span className="truncate">Cetak {filteredStudents.length} Kartu</span>
            </button>
          </div>
        </div>
      </footer>
    </div>,
    document.body
  );
};
