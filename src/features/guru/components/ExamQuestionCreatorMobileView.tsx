import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calculator,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Copy,
  Download,
  Edit3,
  FileText,
  HelpCircle,
  Key,
  Monitor,
  Printer,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  TableProperties,
  X,
} from 'lucide-react';
import type { UserProfile } from '../../../types/database.types';
import { OFFICIAL_SCHOOL_SUBJECTS } from '../../../config/school-subjects.config';
import type { ExamPaperData } from '../../../services/exam-paper-docx.service';
import { KOP_LOGO_BASE64 } from '../../../assets/kop-logo.base64';
import { SagaCreateExamIcon } from '../../../components/ui/SagaServiceIcons';
import {
  MCQ_PRESET_COUNTS,
  countFilledManualMcqKeys,
} from '../../../utils/manual-exam-helper.utils';

export type WizardStep = 'PARAMS' | 'INPUT_CONTENT' | 'PREVIEW_AND_ACTION';
export type PreviewTab = 'PAPER' | 'KEYS' | 'KISI_KISI' | 'LEMBAR_JAWABAN';

export interface ExamQuestionCreatorMobileViewProps {
  onClose: () => void;
  currentUser: UserProfile;
  viewMode: 'DESKTOP' | 'MOBILE';
  setViewMode: (mode: 'DESKTOP' | 'MOBILE') => void;

  // Wizard state
  step: WizardStep;
  setStep: (step: WizardStep) => void;
  previewTab: PreviewTab;
  setPreviewTab: (tab: PreviewTab) => void;

  // Form State
  subject: string;
  setSubject: (s: string) => void;
  customSubject: string;
  setCustomSubject: (s: string) => void;
  examType: 'ASTS' | 'ASAS' | 'ULANGAN_HARIAN';
  setExamType: (t: 'ASTS' | 'ASAS' | 'ULANGAN_HARIAN') => void;
  academicYear: string;
  setAcademicYear: (y: string) => void;
  semester: 'GANJIL' | 'GENAP';
  setSemester: (s: 'GANJIL' | 'GENAP') => void;
  gradeClass: string;
  setGradeClass: (c: string) => void;
  category: 'EKSAK' | 'NON_EKSAK';
  setCategory: (c: 'EKSAK' | 'NON_EKSAK') => void;
  mcqCount: number;
  customMcqInput: string;
  isCustomMcqActive: boolean;
  onSelectMcqPreset: (n: number) => void;
  onCustomMcqInputChange: (val: string) => void;
  onCustomMcqBlur: () => void;
  essayCount: number;
  setEssayCount: (n: number) => void;
  durationMinutes: number;
  setDurationMinutes: (n: number) => void;

  // Input Content State
  inputMode: 'FROM_TOPIC' | 'PARSE_RAW_QUESTIONS';
  setInputMode: (m: 'FROM_TOPIC' | 'PARSE_RAW_QUESTIONS') => void;
  contentPrompt: string;
  setContentPrompt: (p: string) => void;

  // AI & Generation State
  isGenerating: boolean;
  generatedData: ExamPaperData | null;
  effectiveSubject: string;

  // 2 Opsi Kunci & Kisi-Kisi State (AI vs Manual)
  keyAndMatrixMode: 'AI' | 'MANUAL';
  setKeyAndMatrixMode: (m: 'AI' | 'MANUAL') => void;
  manualKeyText: string;
  setManualKeyText: (t: string) => void;
  manualMcqKeys: Record<number, 'A' | 'B' | 'C' | 'D'>;
  onSetManualMcqKey: (num: number, key: 'A' | 'B' | 'C' | 'D') => void;
  onFillQuickMcqPattern: () => void;
  onClearManualMcqKeys: () => void;
  manualEssayText: string;
  setManualEssayText: (t: string) => void;
  onLoadSampleManualEssayRubric: () => void;
  manualKisiKisiText: string;
  setManualKisiKisiText: (t: string) => void;
  onLoadSampleManualKisiKisi: () => void;

  // Actions
  onStartGeneration: () => Promise<void>;
  onCopyPlainTextPaper: () => Promise<void>;
  onCopyMcqExample: () => Promise<void>;
  onCopyEssayExample: () => Promise<void>;
  onCopyExampleTemplate: () => Promise<void>;
  onApplyExampleTemplate: () => void;
  onPrintExamPaper: () => void;
  onDownloadPaperDocx: () => void;
  onDownloadKeyAndKisiKisiDocx: () => void;
  onSaveAndOpenCorrection: () => Promise<void>;
  isSavingToCorrection: boolean;
}

const PREDEFINED_CLASSES = ['7', '8', '9', 'SMA'];

const formatClassDisplay = (val: string) => (val === 'SMA' ? 'SMA' : `Kelas ${val}`);

export const ExamQuestionCreatorMobileView: React.FC<ExamQuestionCreatorMobileViewProps> = ({
  onClose,
  viewMode,
  setViewMode,
  step,
  setStep,
  previewTab,
  setPreviewTab,
  subject,
  setSubject,
  customSubject,
  setCustomSubject,
  examType,
  setExamType,
  academicYear,
  setAcademicYear,
  semester,
  setSemester,
  gradeClass,
  setGradeClass,
  category,
  setCategory,
  mcqCount,
  customMcqInput,
  isCustomMcqActive,
  onSelectMcqPreset,
  onCustomMcqInputChange,
  onCustomMcqBlur,
  essayCount,
  setEssayCount,
  durationMinutes,
  setDurationMinutes,
  inputMode,
  setInputMode,
  contentPrompt,
  setContentPrompt,
  isGenerating,
  generatedData,
  effectiveSubject,
  keyAndMatrixMode,
  setKeyAndMatrixMode,
  manualKeyText,
  setManualKeyText,
  manualMcqKeys,
  onSetManualMcqKey,
  onFillQuickMcqPattern,
  onClearManualMcqKeys,
  manualEssayText,
  setManualEssayText,
  onLoadSampleManualEssayRubric,
  manualKisiKisiText,
  setManualKisiKisiText,
  onLoadSampleManualKisiKisi,
  onStartGeneration,
  onCopyPlainTextPaper,
  onCopyMcqExample,
  onCopyEssayExample,
  onCopyExampleTemplate,
  onApplyExampleTemplate,
  onPrintExamPaper,
  onDownloadPaperDocx,
  onDownloadKeyAndKisiKisiDocx,
  onSaveAndOpenCorrection,
  isSavingToCorrection,
}) => {
  const [isFormatGuideOpen, setIsFormatGuideOpen] = useState(false);
  const [kisiKisiViewMode, setKisiKisiViewMode] = useState<'CARD' | 'TABLE'>('CARD');
  const [manualTab, setManualTab] = useState<'KEYS' | 'ESSAY' | 'KISI_KISI'>('KEYS');

  const handleSubjectChange = (val: string) => {
    setSubject(val);
    const low = val.toLowerCase();
    if (
      low.includes('matematika') ||
      low.includes('ipa') ||
      low.includes('fisika') ||
      low.includes('kimia') ||
      low.includes('biologi')
    ) {
      setCategory('EKSAK');
    } else {
      setCategory('NON_EKSAK');
    }
  };

  const handleHeaderBack = () => {
    if (step === 'PREVIEW_AND_ACTION') {
      setStep('INPUT_CONTENT');
    } else if (step === 'INPUT_CONTENT') {
      setStep('PARAMS');
    } else {
      onClose();
    }
  };

  const stepSubtitle =
    step === 'PARAMS'
      ? 'Langkah 1/3 • Parameter Ujian'
      : step === 'INPUT_CONTENT'
        ? 'Langkah 2/3 • Materi & Kunci'
        : 'Langkah 3/3 • Pratinjau & Simpan';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pembuat Soal dan Kisi-Kisi AI"
      className="fixed inset-0 z-100 w-full h-dvh bg-[#F8FAFC] flex flex-col overflow-hidden text-[#0F172A] font-sans"
    >
      {/* ZONE 1: STICKY NAVIGATION HEADER */}
      <header className="min-h-14 px-3.5 pt-[env(safe-area-inset-top)] py-2 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0 sticky top-0 z-30">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={handleHeaderBack}
            aria-label={step === 'PARAMS' ? 'Kembali ke Beranda' : 'Kembali ke langkah sebelumnya'}
            title={step === 'PARAMS' ? 'Kembali' : 'Langkah Sebelumnya'}
            className="w-11 h-11 -ml-1.5 rounded-xl flex items-center justify-center text-slate-700 hover:bg-slate-100 active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <SagaCreateExamIcon className="w-7 h-7 hidden sm:block shrink-0" />

          <div className="min-w-0">
            <h1 className="text-sm font-bold text-[#0F172A] truncate leading-tight">
              Pembuat Soal &amp; Kisi-Kisi AI
            </h1>
            <p className="text-[11px] text-slate-600 truncate mt-0.5 tabular-nums">
              {stepSubtitle}
            </p>
          </div>
        </div>

        {/* Mode Switcher HP / PC + Close */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 gap-0.5">
            <button
              type="button"
              onClick={() => setViewMode('MOBILE')}
              className={`min-h-8 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                viewMode === 'MOBILE'
                  ? 'bg-white text-[#0D5C46]'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
              title="Tampilan HP"
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" />
              <span>HP</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('DESKTOP')}
              className={`min-h-8 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                viewMode === 'DESKTOP'
                  ? 'bg-white text-[#0D5C46]'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
              title="Tampilan Desktop"
            >
              <Monitor className="w-3.5 h-3.5 shrink-0" />
              <span>PC</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Pembuat Soal"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:text-[#0F172A] hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* STEP PROGRESS BAR */}
      <div className="bg-white border-b border-slate-200 px-4 py-2.5 shrink-0">
        <div className="w-full max-w-lg mx-auto grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setStep('PARAMS')}
            className="text-left flex flex-col gap-1 cursor-pointer"
          >
            <span className="w-full h-1.5 rounded-full bg-[#0D5C46]" />
            <span
              className={`text-[11px] truncate ${
                step === 'PARAMS' ? 'font-bold text-[#0D5C46]' : 'font-semibold text-slate-600'
              }`}
            >
              1. Parameter
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (step === 'PREVIEW_AND_ACTION' || step === 'INPUT_CONTENT') setStep('INPUT_CONTENT');
            }}
            className={`text-left flex flex-col gap-1 ${
              step === 'INPUT_CONTENT' || step === 'PREVIEW_AND_ACTION' ? 'cursor-pointer' : 'cursor-default'
            }`}
          >
            <span
              className={`w-full h-1.5 rounded-full transition-colors ${
                step === 'INPUT_CONTENT' || step === 'PREVIEW_AND_ACTION' ? 'bg-[#0D5C46]' : 'bg-slate-200'
              }`}
            />
            <span
              className={`text-[11px] truncate ${
                step === 'INPUT_CONTENT'
                  ? 'font-bold text-[#0D5C46]'
                  : step === 'PREVIEW_AND_ACTION'
                    ? 'font-semibold text-slate-600'
                    : 'font-medium text-slate-500'
              }`}
            >
              2. Materi &amp; Kunci
            </span>
          </button>

          <div className="flex flex-col gap-1">
            <span
              className={`w-full h-1.5 rounded-full transition-colors ${
                step === 'PREVIEW_AND_ACTION' ? 'bg-[#0D5C46]' : 'bg-slate-200'
              }`}
            />
            <span
              className={`text-[11px] truncate ${
                step === 'PREVIEW_AND_ACTION' ? 'font-bold text-[#0D5C46]' : 'font-medium text-slate-500'
              }`}
            >
              3. Pratinjau
            </span>
          </div>
        </div>
      </div>

      {/* ZONE 2: SCROLLABLE WORKSPACE */}
      <main className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 pb-8">
        <div className="w-full max-w-lg mx-auto space-y-4">
          {/* STEP 1: PARAMETER UJIAN */}
          {step === 'PARAMS' && (
            <div className="space-y-4">
              {/* Halaman Beranda Hero Summary Card */}
              <section className="bg-[#0D5C46] text-white rounded-2xl p-4 border border-[#094736] space-y-3">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shrink-0">
                      <SagaCreateExamIcon className="w-6.5 h-6.5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base font-bold text-white leading-snug truncate">
                        {effectiveSubject}
                      </h2>
                      <p className="text-xs text-emerald-100 mt-0.5 truncate">
                        {examType} • {formatClassDisplay(gradeClass)} • Semester {semester === 'GANJIL' ? 'Ganjil' : 'Genap'}
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/15 text-[11px] font-bold text-white tabular-nums shrink-0">
                    TA {academicYear}
                  </span>
                </div>

                <div className="bg-[#094736] rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs text-emerald-50 tabular-nums">
                  <span className="font-medium truncate">
                    {mcqCount} PG + {essayCount} Uraian • {durationMinutes} Menit
                  </span>
                  <span className="font-bold text-white shrink-0">
                    Bobot {category === 'EKSAK' ? '60:40' : '70:30'}
                  </span>
                </div>
              </section>

              {/* Card 1: Identitas Naskah */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3.5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Identitas Naskah Soal
                  </h3>
                  <SlidersHorizontal className="w-4 h-4 text-[#0D5C46]" />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    Mata Pelajaran
                  </label>
                  <select
                    value={subject}
                    onChange={(e) => handleSubjectChange(e.target.value)}
                    className="w-full h-12 px-3.5 saga-input-light border border-slate-300 rounded-xl text-base sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                  >
                    {OFFICIAL_SCHOOL_SUBJECTS.map((s) => (
                      <option key={s.code} value={s.label}>
                        {s.label}
                      </option>
                    ))}
                    <option value="LAINNYA">+ Mata Pelajaran Lainnya...</option>
                  </select>
                </div>

                {subject === 'LAINNYA' && (
                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                      Nama Mata Pelajaran Khusus
                    </label>
                    <input
                      type="text"
                      value={customSubject}
                      onChange={(e) => setCustomSubject(e.target.value)}
                      placeholder="Misal: Bahasa Sunda, Tahfidz, Prakarya..."
                      className="w-full h-12 px-3.5 saga-input-light border border-slate-300 rounded-xl text-base sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                    />
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1.5 gap-2">
                    <label className="text-xs font-bold text-[#0F172A]">
                      Kategori Bidang Studi
                    </label>
                    <span className="text-[11px] text-slate-600 font-medium tabular-nums">
                      {category === 'EKSAK' ? 'PG 60% • Essay 40%' : 'PG 70% • Essay 30%'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCategory('EKSAK')}
                      className={`h-11 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                        category === 'EKSAK'
                          ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <Calculator className="w-3.5 h-3.5 shrink-0" />
                      <span>Eksak (IPA/MTK)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCategory('NON_EKSAK')}
                      className={`h-11 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                        category === 'NON_EKSAK'
                          ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                      <span>Non-Eksak</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    Jenis Asesmen Ujian
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setExamType('ASTS')}
                      className={`h-11 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        examType === 'ASTS'
                          ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      ASTS (Tengah)
                    </button>
                    <button
                      type="button"
                      onClick={() => setExamType('ASAS')}
                      className={`h-11 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        examType === 'ASAS'
                          ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      ASAS (Akhir)
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5 gap-2">
                    <label className="text-xs font-bold text-[#0F172A]">
                      Tingkat &amp; Kelas
                    </label>
                    <span className="text-[11px] font-medium text-slate-600">
                      Satu Angkatan
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {PREDEFINED_CLASSES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setGradeClass(c)}
                        className={`h-11 rounded-xl text-xs font-bold border transition-colors cursor-pointer flex items-center justify-center ${
                          gradeClass === c
                            ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {formatClassDisplay(c)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                      Tahun Ajaran
                    </label>
                    <select
                      value={academicYear}
                      onChange={(e) => setAcademicYear(e.target.value)}
                      className="w-full h-11 px-3 saga-input-light border border-slate-300 rounded-xl text-base sm:text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                    >
                      <option value="2026/2027">2026/2027 (Aktif)</option>
                      <option value="2025/2026">2025/2026 (Arsip)</option>
                      <option value="2027/2028">2027/2028</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                      Semester
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSemester('GANJIL')}
                        className={`h-11 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          semester === 'GANJIL'
                            ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        Ganjil
                      </button>
                      <button
                        type="button"
                        onClick={() => setSemester('GENAP')}
                        className={`h-11 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          semester === 'GENAP'
                            ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        Genap
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Card 2: Komposisi Butir & Durasi */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-2.5">
                  Komposisi Butir Soal &amp; Waktu
                </h3>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="mobile-custom-mcq-count"
                      className="text-xs font-bold text-[#0F172A]"
                    >
                      Pilihan Ganda (PG)
                    </label>
                    <span className="text-[11px] font-bold text-[#0D5C46] bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 tabular-nums">
                      {mcqCount} Butir
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {MCQ_PRESET_COUNTS.map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => onSelectMcqPreset(num)}
                        className={`h-11 rounded-xl text-xs font-bold border transition-colors cursor-pointer tabular-nums ${
                          !isCustomMcqActive && mcqCount === num
                            ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 relative">
                    <Edit3 className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="mobile-custom-mcq-count"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={customMcqInput}
                      onChange={(e) => onCustomMcqInputChange(e.target.value)}
                      onBlur={onCustomMcqBlur}
                      placeholder="Ketik jumlah PG sendiri (misal: 10, 35, 40)..."
                      className={`w-full h-11 pl-9 pr-14 saga-input-light rounded-xl text-base sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#0D5C46] tabular-nums ${
                        isCustomMcqActive
                          ? 'border-2 border-[#0D5C46]'
                          : 'border border-slate-300'
                      }`}
                    />
                    <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                      Butir
                    </span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-[#0F172A]">
                      Soal Uraian (Essay)
                    </label>
                    <span className="text-[11px] font-bold text-[#0D5C46] bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 tabular-nums">
                      {essayCount} Butir
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[3, 5, 10].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setEssayCount(num)}
                        className={`h-11 rounded-xl text-xs font-bold border transition-colors cursor-pointer tabular-nums ${
                          essayCount === num
                            ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {num} Soal
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    Alokasi Waktu
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[60, 90, 120].map((min) => (
                      <button
                        key={min}
                        type="button"
                        onClick={() => setDurationMinutes(min)}
                        className={`h-11 rounded-xl text-xs font-bold border transition-colors cursor-pointer tabular-nums ${
                          durationMinutes === min
                            ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {min} Menit
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: INPUT MATERI / DRAFT SOAL */}
          {step === 'INPUT_CONTENT' && (
            <div className="space-y-4">
              <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3.5">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Metode Pembuatan Soal
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Ketik materi pokok CP atau tempel draft soal mentah Anda.
                  </p>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setInputMode('FROM_TOPIC')}
                    className={`w-full p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex items-start gap-3 ${
                      inputMode === 'FROM_TOPIC'
                        ? 'border-2 border-[#0D5C46] bg-emerald-50/50'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        inputMode === 'FROM_TOPIC'
                          ? 'bg-[#0D5C46] text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Sparkles className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <strong className="text-xs font-bold text-[#0F172A] block">
                        Buat dari Materi / Bab KBM
                      </strong>
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                        AI menyusun butir soal PG, uraian, kunci jawaban, dan kisi-kisi otomatis.
                      </p>
                    </div>
                    {inputMode === 'FROM_TOPIC' && (
                      <Check className="w-4 h-4 text-[#0D5C46] shrink-0 mt-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setInputMode('PARSE_RAW_QUESTIONS')}
                    className={`w-full p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex items-start gap-3 ${
                      inputMode === 'PARSE_RAW_QUESTIONS'
                        ? 'border-2 border-[#0D5C46] bg-emerald-50/50'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        inputMode === 'PARSE_RAW_QUESTIONS'
                          ? 'bg-[#0D5C46] text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <ClipboardList className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <strong className="text-xs font-bold text-[#0F172A] block">
                        Rapikan Draft Soal Mentah
                      </strong>
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                        Tempel naskah soal mentah untuk ditata ke KOP resmi, kunci, dan kisi-kisi.
                      </p>
                    </div>
                    {inputMode === 'PARSE_RAW_QUESTIONS' && (
                      <Check className="w-4 h-4 text-[#0D5C46] shrink-0 mt-0.5" />
                    )}
                  </button>
                </div>

                {inputMode === 'PARSE_RAW_QUESTIONS' && (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <span className="text-[11px] font-bold text-slate-600 block">
                      Contoh Format:
                    </span>
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                      <button
                        type="button"
                        onClick={onApplyExampleTemplate}
                        className="min-h-10 px-3 rounded-xl saga-btn-primary text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>Pakai Contoh</span>
                      </button>
                      <button
                        type="button"
                        onClick={onCopyExampleTemplate}
                        className="min-h-10 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 text-[#0F172A] text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0 border border-slate-200 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5 text-[#0D5C46]" />
                        <span>Salin Semua</span>
                      </button>
                      <button
                        type="button"
                        onClick={onCopyMcqExample}
                        className="min-h-10 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 text-[#0F172A] text-[11px] font-bold inline-flex items-center shrink-0 border border-slate-200 cursor-pointer"
                      >
                        Salin PG
                      </button>
                      <button
                        type="button"
                        onClick={onCopyEssayExample}
                        className="min-h-10 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 text-[#0F172A] text-[11px] font-bold inline-flex items-center shrink-0 border border-slate-200 cursor-pointer"
                      >
                        Salin Essay
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    {inputMode === 'FROM_TOPIC'
                      ? 'Materi Pokok / Capaian Pembelajaran'
                      : 'Teks Draft Soal (PG & Uraian)'}
                  </label>
                  <textarea
                    rows={7}
                    value={contentPrompt}
                    onChange={(e) => setContentPrompt(e.target.value)}
                    placeholder={
                      inputMode === 'FROM_TOPIC'
                        ? `Contoh materi ${effectiveSubject} ${formatClassDisplay(gradeClass)}:\n1. Bab 1: Konsep dasar...\n2. Bab 2: Penerapan & latihan...`
                        : `1. Pertanyaan nomor satu...\nA. Opsi A\nB. Opsi B\nC. Opsi C\nD. Opsi D\n\nB. SOAL URAIAN\n1. Jelaskan secara singkat...`
                    }
                    className="w-full p-3.5 saga-input-light border border-slate-300 rounded-xl text-base sm:text-sm font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                  />
                  <div className="flex items-center justify-between text-[11px] text-slate-600 mt-1.5 tabular-nums">
                    <span>
                      {contentPrompt.length > 0
                        ? `${contentPrompt.length} karakter • ${contentPrompt.split('\n').length} baris`
                        : 'Kosong (opsional bila generate otomatis)'}
                    </span>
                    {contentPrompt.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setContentPrompt('')}
                        className="text-rose-700 font-bold hover:underline cursor-pointer"
                      >
                        Bersihkan
                      </button>
                    )}
                  </div>
                </div>

                {inputMode === 'PARSE_RAW_QUESTIONS' && (
                  <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/70">
                    <button
                      type="button"
                      onClick={() => setIsFormatGuideOpen(!isFormatGuideOpen)}
                      className="w-full min-h-11 px-3.5 py-2 flex items-center justify-between text-left text-xs font-bold text-[#0F172A] cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <HelpCircle className="w-4 h-4 text-[#0D5C46] shrink-0" />
                        <span>Panduan Penulisan Soal Mentah</span>
                      </span>
                      {isFormatGuideOpen ? (
                        <ChevronUp className="w-4 h-4 text-slate-600 shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-600 shrink-0" />
                      )}
                    </button>

                    {isFormatGuideOpen && (
                      <div className="p-3 border-t border-slate-200 bg-white text-[11px] text-slate-700 space-y-2">
                        <div className="font-mono bg-slate-50 p-2.5 rounded-lg border border-slate-200 space-y-0.5 text-[11px]">
                          <p className="text-[#0D5C46] font-sans font-bold">Pilihan Ganda:</p>
                          <p>1. Soal nomor satu...</p>
                          <p className="pl-3">A. Opsi A</p>
                          <p className="pl-3">B. Opsi B</p>
                          <p className="pl-3">C. Opsi C</p>
                          <p className="pl-3">D. Opsi D</p>
                          <p className="text-[#0D5C46] font-sans font-bold pt-1.5">Uraian:</p>
                          <p>B. SOAL URAIAN (ESSAY)</p>
                          <p>1. Pertanyaan uraian pertama...</p>
                        </div>
                        <p className="text-[11px] text-slate-600">
                          Otomatis ditata ke format 2 kolom Times New Roman beserta kunci dan kisi-kisi.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Card 2: Kunci Jawaban & Matriks Kisi-Kisi */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3.5">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Kunci Jawaban &amp; Kisi-Kisi
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Susun otomatis dengan AI atau isi kunci secara manual.
                  </p>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setKeyAndMatrixMode('AI')}
                    className={`w-full p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex items-start gap-3 ${
                      keyAndMatrixMode === 'AI'
                        ? 'border-2 border-[#0D5C46] bg-emerald-50/50'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        keyAndMatrixMode === 'AI'
                          ? 'bg-[#0D5C46] text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Sparkles className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <strong className="text-xs font-bold text-[#0F172A] block">
                        Otomatis oleh AI
                      </strong>
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                        Menentukan kunci PG, rubrik uraian, materi, dan indikator soal otomatis.
                      </p>
                    </div>
                    {keyAndMatrixMode === 'AI' && (
                      <Check className="w-4 h-4 text-[#0D5C46] shrink-0 mt-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setKeyAndMatrixMode('MANUAL')}
                    className={`w-full p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex items-start gap-3 ${
                      keyAndMatrixMode === 'MANUAL'
                        ? 'border-2 border-[#0D5C46] bg-emerald-50/50'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        keyAndMatrixMode === 'MANUAL'
                          ? 'bg-[#0D5C46] text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Edit3 className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <strong className="text-xs font-bold text-[#0F172A] block">
                        Atur Manual oleh Guru
                      </strong>
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                        Tentukan sendiri kunci PG (A–D), rubrik uraian, dan indikator kisi-kisi.
                      </p>
                    </div>
                    {keyAndMatrixMode === 'MANUAL' && (
                      <Check className="w-4 h-4 text-[#0D5C46] shrink-0 mt-0.5" />
                    )}
                  </button>
                </div>

                {keyAndMatrixMode === 'MANUAL' && (
                  <div className="pt-3 border-t border-slate-100 space-y-3">
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setManualTab('KEYS')}
                        className={`min-h-9 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer truncate ${
                          manualTab === 'KEYS'
                            ? 'bg-white text-[#0D5C46]'
                            : 'text-slate-600 hover:text-[#0F172A]'
                        }`}
                      >
                        Kunci PG ({countFilledManualMcqKeys(manualMcqKeys, mcqCount)}/{mcqCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setManualTab('ESSAY')}
                        className={`min-h-9 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer truncate ${
                          manualTab === 'ESSAY'
                            ? 'bg-white text-[#0D5C46]'
                            : 'text-slate-600 hover:text-[#0F172A]'
                        }`}
                      >
                        Rubrik ({essayCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setManualTab('KISI_KISI')}
                        className={`min-h-9 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer truncate ${
                          manualTab === 'KISI_KISI'
                            ? 'bg-white text-[#0D5C46]'
                            : 'text-slate-600 hover:text-[#0F172A]'
                        }`}
                      >
                        Kisi-Kisi
                      </button>
                    </div>

                    {manualTab === 'KEYS' && (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <label className="text-xs font-bold text-[#0F172A]">
                            Ketik Kunci Cepat
                          </label>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={onFillQuickMcqPattern}
                              className="min-h-8 px-2.5 py-1 rounded-lg bg-emerald-50 text-[#0D5C46] border border-emerald-200 text-[11px] font-bold cursor-pointer"
                            >
                              Pola A-B-C-D
                            </button>
                            <button
                              type="button"
                              onClick={onClearManualMcqKeys}
                              className="min-h-8 px-2.5 py-1 rounded-lg bg-slate-100 text-rose-700 border border-slate-200 text-[11px] font-bold cursor-pointer"
                            >
                              Reset
                            </button>
                          </div>
                        </div>

                        <input
                          type="text"
                          value={manualKeyText}
                          onChange={(e) => setManualKeyText(e.target.value)}
                          placeholder={`Contoh: 1.A 2.B 3.C ... (sampai ${mcqCount})`}
                          className="w-full h-11 px-3 saga-input-light border border-slate-300 rounded-xl text-base sm:text-sm font-mono font-bold focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                        />

                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-xs font-bold text-[#0F172A]">
                              Pilih per Nomor
                            </span>
                            <span className="text-[11px] text-[#0D5C46] font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 tabular-nums">
                              {countFilledManualMcqKeys(manualMcqKeys, mcqCount)}/{mcqCount} Terisi
                            </span>
                          </div>
                          <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-xl px-3 bg-slate-50">
                            <div className="divide-y divide-slate-200">
                              {Array.from({ length: mcqCount }, (_, i) => i + 1).map((num) => {
                                const activeOpt = manualMcqKeys[num];
                                return (
                                  <div
                                    key={`manual-key-row-${num}`}
                                    className="py-2 flex items-center justify-between gap-2"
                                  >
                                    <span className="text-xs font-bold text-[#0F172A] tabular-nums w-12">
                                      No. {num}
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                                        <button
                                          key={`btn-key-${num}-${opt}`}
                                          type="button"
                                          onClick={() => onSetManualMcqKey(num, opt)}
                                          className={`w-10 h-9 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                                            activeOpt === opt
                                              ? 'bg-[#0D5C46] text-white'
                                              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                                          }`}
                                        >
                                          {opt}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {manualTab === 'ESSAY' && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <label className="text-xs font-bold text-[#0F172A]">
                            Kriteria &amp; Skor Maksimal Uraian
                          </label>
                          <button
                            type="button"
                            onClick={onLoadSampleManualEssayRubric}
                            className="min-h-8 px-2.5 py-1 rounded-lg bg-emerald-50 text-[#0D5C46] border border-emerald-200 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>Muat Contoh</span>
                          </button>
                        </div>
                        <textarea
                          rows={6}
                          value={manualEssayText}
                          onChange={(e) => setManualEssayText(e.target.value)}
                          placeholder={`1. Kriteria jawaban nomor 1 (Skor: 20)\n2. Kriteria jawaban nomor 2 (Skor: 20)`}
                          className="w-full p-3 saga-input-light border border-slate-300 rounded-xl text-base sm:text-sm font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                        />
                        <p className="text-[11px] text-slate-600">
                          Jika kosong, AI menyusun rubrik penskoran standar otomatis.
                        </p>
                      </div>
                    )}

                    {manualTab === 'KISI_KISI' && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <label className="text-xs font-bold text-[#0F172A]">
                            Materi Pokok &amp; Indikator
                          </label>
                          <button
                            type="button"
                            onClick={onLoadSampleManualKisiKisi}
                            className="min-h-8 px-2.5 py-1 rounded-lg bg-emerald-50 text-[#0D5C46] border border-emerald-200 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>Muat Contoh</span>
                          </button>
                        </div>
                        <textarea
                          rows={6}
                          value={manualKisiKisiText}
                          onChange={(e) => setManualKisiKisiText(e.target.value)}
                          placeholder={`1. Aljabar | Menghitung persamaan linier | L2\n2. Geometri | Menghitung luas permukaan | L2`}
                          className="w-full p-3 saga-input-light border border-slate-300 rounded-xl text-base sm:text-sm font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                        />
                        <p className="text-[11px] text-slate-600">
                          Gunakan tanda garis (|) per baris atau teks bebas per nomor soal.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 3: PREVIEW & TINDAKAN */}
          {step === 'PREVIEW_AND_ACTION' && generatedData && (
            <div className="space-y-4">
              {/* Halaman Beranda #0D5C46 Hero Status Card */}
              <section className="bg-[#0D5C46] text-white rounded-2xl p-4 border border-[#094736] space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shrink-0">
                    <SagaCreateExamIcon className="w-6.5 h-6.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-base font-bold text-white leading-snug">
                      Naskah Soal Siap
                    </h2>
                    <p className="text-xs text-emerald-100 mt-0.5 truncate tabular-nums">
                      {generatedData.subject} • {formatClassDisplay(generatedData.gradeClass)} ({generatedData.mcqQuestions.length} PG + {generatedData.essayQuestions.length} Uraian)
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={onCopyPlainTextPaper}
                    className="min-h-10 px-3.5 rounded-xl saga-btn-hero-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    <span>Salin Naskah</span>
                  </button>
                  <button
                    type="button"
                    onClick={onPrintExamPaper}
                    className="min-h-10 px-3.5 rounded-xl border border-white/15 saga-btn-hero-action text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-emerald-200 shrink-0" />
                    <span>Cetak Soal</span>
                  </button>
                </div>
              </section>

              {/* Tab Switcher */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                <button
                  type="button"
                  onClick={() => setPreviewTab('PAPER')}
                  className={`min-h-10 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                    previewTab === 'PAPER'
                      ? 'bg-[#0D5C46] text-white'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span>Naskah</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPreviewTab('KEYS')}
                  className={`min-h-10 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                    previewTab === 'KEYS'
                      ? 'bg-[#0D5C46] text-white'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Key className="w-3.5 h-3.5 shrink-0" />
                  <span>Kunci &amp; Rubrik</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPreviewTab('KISI_KISI')}
                  className={`min-h-10 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                    previewTab === 'KISI_KISI'
                      ? 'bg-[#0D5C46] text-white'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                  <span>Kisi-Kisi</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPreviewTab('LEMBAR_JAWABAN')}
                  className={`min-h-10 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                    previewTab === 'LEMBAR_JAWABAN'
                      ? 'bg-[#0D5C46] text-white'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <TableProperties className="w-3.5 h-3.5 shrink-0" />
                  <span>Lembar Jawaban</span>
                </button>
              </div>

              {/* Preview Card (Natural flow without double scroll trap) */}
              <div className="bg-white rounded-2xl p-4 border border-slate-200">
                {previewTab === 'PAPER' && (
                  <div
                    style={{ fontFamily: '"Times New Roman", Times, serif' }}
                    className="exam-paper-times-new-roman space-y-3.5 text-black leading-normal"
                  >
                    <div className="flex items-center gap-2.5 pb-2.5 border-b-2 border-black">
                      <img
                        src="/kop-soal-logo.jpeg"
                        alt="Logo Al-Ittihadiyah"
                        className="w-12 h-12 object-contain shrink-0"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = KOP_LOGO_BASE64;
                        }}
                      />
                      <div className="text-center flex-1 min-w-0">
                        <h3 className="text-[11px] font-bold uppercase leading-tight text-black">
                          {generatedData.examType === 'ASTS'
                            ? `ASESMEN SUMATIF TENGAH SEMESTER (${generatedData.semester})`
                            : `ASESMEN SUMATIF AKHIR SEMESTER (${generatedData.semester})`}
                        </h3>
                        <h2 className="text-xs font-bold uppercase leading-tight text-black mt-0.5">
                          {generatedData.institutionName}
                        </h2>
                        <h4 className="text-[10px] font-bold uppercase text-black mt-0.5">
                          TAHUN {generatedData.academicYear}
                        </h4>
                      </div>
                    </div>

                    <div className="border border-black p-2 text-[11px] bg-slate-50/40 space-y-0.5">
                      <div className="flex justify-between gap-2">
                        <span><strong>Mapel:</strong> {generatedData.subject}</span>
                        <span><strong>{formatClassDisplay(generatedData.gradeClass)}</strong> ({generatedData.semester})</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span><strong>Waktu:</strong> {generatedData.durationMinutes} Menit</span>
                        <span><strong>Nama:</strong> ..........................</span>
                      </div>
                    </div>

                    <div className="pt-2">
                      <div className="border-b border-black pb-1 mb-2">
                        <h4 className="text-xs font-bold uppercase text-black">
                          A. Pilihan Ganda ({generatedData.mcqQuestions.length} Butir Soal)
                        </h4>
                      </div>
                      <p className="text-[10.5px] italic text-slate-700 mb-2.5">
                        Pilihlah salah satu jawaban yang paling tepat (A, B, C, atau D)!
                      </p>

                      <div className="space-y-3">
                        {generatedData.mcqQuestions.map((q) => (
                          <div key={q.number} className="text-xs leading-relaxed">
                            <p className="font-bold text-black">
                              {q.number}. {q.question}
                            </p>
                            <div className="mt-1 pl-3 space-y-0.5 text-black">
                              <div><span className="font-bold">A.</span> {q.options.A}</div>
                              <div><span className="font-bold">B.</span> {q.options.B}</div>
                              <div><span className="font-bold">C.</span> {q.options.C}</div>
                              <div><span className="font-bold">D.</span> {q.options.D}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="pt-3 border-t-2 border-black">
                      <h4 className="text-xs font-bold uppercase text-black border-b border-black pb-1 mb-2">
                        B. Soal Uraian ({generatedData.essayQuestions.length} Butir Soal)
                      </h4>
                      <div className="space-y-2.5">
                        {generatedData.essayQuestions.map((eq) => (
                          <div key={eq.number} className="text-xs leading-relaxed">
                            <p className="font-bold text-black">
                              {eq.number}. {eq.question}
                              <span className="text-[10.5px] text-slate-600 ml-1 italic font-normal">
                                (Skor: {eq.maxScore})
                              </span>
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {previewTab === 'KEYS' && (
                  <div className="space-y-4">
                    <div>
                      <h3 className="text-xs font-bold text-[#0F172A] uppercase mb-2">
                        Kunci Jawaban PG ({generatedData.mcqQuestions.length} Soal)
                      </h3>
                      <div className="grid grid-cols-5 gap-1.5">
                        {generatedData.mcqQuestions.map((q) => (
                          <div
                            key={q.number}
                            className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-center"
                          >
                            <span className="text-[10px] text-slate-500 font-bold block tabular-nums">{q.number}</span>
                            <span className="text-xs font-bold text-[#0D5C46]">{q.correctAnswer}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {generatedData.essayQuestions.length > 0 && (
                      <div className="pt-3 border-t border-slate-200">
                        <h3 className="text-xs font-bold text-[#0F172A] uppercase mb-2">
                          Rubrik Penskoran Essay
                        </h3>
                        <div className="space-y-2">
                          {generatedData.essayQuestions.map((eq) => (
                            <div
                              key={eq.number}
                              className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-[#0F172A]">Nomor {eq.number}</span>
                                <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-[#0D5C46] border border-emerald-200 font-bold text-[10px] tabular-nums">
                                  Maks {eq.maxScore} Poin
                                </span>
                              </div>
                              <p className="text-slate-700">{eq.question}</p>
                              <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                                  Kriteria Jawaban:
                                </span>
                                <p className="text-[11px] text-[#0F172A] mt-0.5 leading-relaxed">
                                  {eq.expectedAnswer}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {previewTab === 'KISI_KISI' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                      <span className="text-xs font-bold text-[#0F172A] uppercase">
                        Matriks Kisi-Kisi Ujian
                      </span>
                      <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() => setKisiKisiViewMode('CARD')}
                          className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                            kisiKisiViewMode === 'CARD'
                              ? 'bg-white text-[#0D5C46]'
                              : 'text-slate-600'
                          }`}
                        >
                          Kartu
                        </button>
                        <button
                          type="button"
                          onClick={() => setKisiKisiViewMode('TABLE')}
                          className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                            kisiKisiViewMode === 'TABLE'
                              ? 'bg-white text-[#0D5C46]'
                              : 'text-slate-600'
                          }`}
                        >
                          Tabel
                        </button>
                      </div>
                    </div>

                    {kisiKisiViewMode === 'CARD' ? (
                      <div className="space-y-2">
                        {generatedData.mcqQuestions.map((q) => (
                          <div
                            key={`kisi-card-mcq-${q.number}`}
                            className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[#0F172A] tabular-nums">
                                Soal No. {q.number}
                              </span>
                              <div className="flex items-center gap-1">
                                <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#0D5C46] border border-emerald-200 font-bold text-[10px]">
                                  PG • {q.cognitiveLevel || 'L2 (C3)'}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-[#0D5C46] text-white font-bold text-[10px]">
                                  {q.correctAnswer}
                                </span>
                              </div>
                            </div>
                            <p className="text-[11px] font-semibold text-[#0F172A]">
                              {q.topic || generatedData.subject}
                            </p>
                            <p className="text-[11px] text-slate-600 leading-snug">
                              {q.indicator}
                            </p>
                          </div>
                        ))}

                        {generatedData.essayQuestions.map((eq) => (
                          <div
                            key={`kisi-card-essay-${eq.number}`}
                            className="p-3 rounded-xl bg-emerald-50/40 border border-emerald-200 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[#0F172A] tabular-nums">
                                Uraian No. {eq.number}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-white text-[#0D5C46] border border-emerald-200 font-bold text-[10px] tabular-nums">
                                Essay • {eq.cognitiveLevel || 'L3 (C4)'} • {eq.maxScore} Poin
                              </span>
                            </div>
                            <p className="text-[11px] font-semibold text-[#0F172A]">
                              {eq.topic || generatedData.subject}
                            </p>
                            <p className="text-[11px] text-slate-600 leading-snug">
                              {eq.indicator}
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-xl">
                        <table className="w-full text-left text-[11px] border-collapse min-w-125">
                          <thead>
                            <tr className="bg-slate-100 text-[#0F172A] font-bold border-b border-slate-200">
                              <th className="p-2 text-center w-8">No</th>
                              <th className="p-2">Materi</th>
                              <th className="p-2">Indikator</th>
                              <th className="p-2 text-center">Bentuk</th>
                              <th className="p-2 text-center">Kunci</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {generatedData.mcqQuestions.map((q) => (
                              <tr key={`kisi-table-mcq-${q.number}`}>
                                <td className="p-2 text-center font-bold tabular-nums">{q.number}</td>
                                <td className="p-2 font-medium text-[#0F172A]">{q.topic || generatedData.subject}</td>
                                <td className="p-2 text-slate-600">{q.indicator}</td>
                                <td className="p-2 text-center font-bold text-[#0D5C46]">PG</td>
                                <td className="p-2 text-center font-bold text-[#0F172A]">{q.correctAnswer}</td>
                              </tr>
                            ))}
                            {generatedData.essayQuestions.map((eq) => (
                              <tr key={`kisi-table-essay-${eq.number}`} className="bg-emerald-50/30">
                                <td className="p-2 text-center font-bold tabular-nums">U-{eq.number}</td>
                                <td className="p-2 font-medium text-[#0F172A]">{eq.topic || generatedData.subject}</td>
                                <td className="p-2 text-slate-600">{eq.indicator}</td>
                                <td className="p-2 text-center font-bold text-[#0D5C46]">Essay</td>
                                <td className="p-2 text-center font-bold text-slate-700 tabular-nums">
                                  {eq.maxScore} pts
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {previewTab === 'LEMBAR_JAWABAN' && (
                  <div
                    style={{ fontFamily: '"Times New Roman", Times, serif' }}
                    className="exam-paper-times-new-roman space-y-3 text-black leading-normal"
                  >
                    <div className="text-center border-b border-black pb-1.5">
                      <h4 className="text-xs font-bold uppercase text-black">
                        Lembar Jawaban Siswa — {generatedData.subject}
                      </h4>
                      <p className="text-[10px] text-slate-600">
                        {formatClassDisplay(generatedData.gradeClass)} • {generatedData.academicYear}
                      </p>
                    </div>

                    <div className="border border-black p-1.5 text-[10.5px]">
                      Nama: ............................................................................
                    </div>

                    <div className="border border-black overflow-x-auto">
                      <table className="w-full text-[10.5px] border-collapse">
                        <tbody className="divide-y divide-black">
                          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((r) => {
                            const cols = [r, r + 10, r + 20];
                            return (
                              <tr key={`lj-row-${r}`}>
                                {cols.map((num, colIdx) => (
                                  <React.Fragment key={`lj-col-${num}`}>
                                    <td className="w-[8%] text-center font-bold bg-slate-100 border-r border-black p-0.5">
                                      {num}
                                    </td>
                                    <td className="w-[8%] text-center border-r border-black p-0.5">A</td>
                                    <td className="w-[8%] text-center border-r border-black p-0.5">B</td>
                                    <td className="w-[8%] text-center border-r border-black p-0.5">C</td>
                                    <td
                                      className={`w-[8%] text-center border-black p-0.5 ${
                                        colIdx === cols.length - 1 ? '' : 'border-r'
                                      }`}
                                    >
                                      D
                                    </td>
                                  </React.Fragment>
                                ))}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* ZONE 3: STICKY MOBILE ACTION FOOTER */}
      <footer className="sticky bottom-0 w-full shrink-0 bg-white/95 backdrop-blur-xs border-t border-slate-200 px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))] z-30">
        <div className="w-full max-w-lg mx-auto">
          {step === 'PARAMS' && (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="h-12 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => setStep('INPUT_CONTENT')}
                className="flex-1 h-12 px-4 rounded-xl saga-btn-primary text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Lanjut ke Materi &amp; Kunci</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>
          )}

          {step === 'INPUT_CONTENT' && (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setStep('PARAMS')}
                className="h-12 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer inline-flex items-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span>Parameter</span>
              </button>
              <button
                type="button"
                disabled={isGenerating}
                onClick={onStartGeneration}
                className="flex-1 h-12 px-4 rounded-xl saga-btn-primary disabled:opacity-50 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>
                      {keyAndMatrixMode === 'MANUAL'
                        ? 'Menyusun Naskah & Kunci...'
                        : 'AI Menyusun Soal...'}
                    </span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>
                      {keyAndMatrixMode === 'MANUAL'
                        ? 'Buat Soal (Manual)'
                        : 'Buat Soal & Kunci AI'}
                    </span>
                  </>
                )}
              </button>
            </div>
          )}

          {step === 'PREVIEW_AND_ACTION' && (
            <div className="space-y-2">
              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={onDownloadPaperDocx}
                  className="min-h-11 px-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-[#0F172A] border border-slate-200 text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer"
                  title="Unduh Word Naskah Soal"
                >
                  <Download className="w-3.5 h-3.5 text-[#0D5C46]" />
                  <span className="truncate">Word Soal</span>
                </button>

                <button
                  type="button"
                  onClick={onDownloadKeyAndKisiKisiDocx}
                  className="min-h-11 px-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-[#0F172A] border border-slate-200 text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer"
                  title="Unduh Word Kunci & Kisi-Kisi"
                >
                  <Download className="w-3.5 h-3.5 text-[#0D5C46]" />
                  <span className="truncate">Word Kunci</span>
                </button>

                <button
                  type="button"
                  onClick={onPrintExamPaper}
                  className="min-h-11 px-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-[#0F172A] border border-slate-200 text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer"
                  title="Cetak Naskah Soal"
                >
                  <Printer className="w-3.5 h-3.5 text-slate-700" />
                  <span className="truncate">Cetak</span>
                </button>

                <button
                  type="button"
                  onClick={() => setStep('INPUT_CONTENT')}
                  className="min-h-11 px-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-[#0F172A] border border-slate-200 text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer"
                  title="Buat Ulang Soal"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-700" />
                  <span className="truncate">Ulang</span>
                </button>
              </div>

              <button
                type="button"
                disabled={isSavingToCorrection}
                onClick={onSaveAndOpenCorrection}
                className="w-full h-12 px-4 rounded-xl saga-btn-primary disabled:opacity-50 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {isSavingToCorrection ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Menyimpan ke Koreksi Soal...</span>
                  </>
                ) : (
                  <>
                    <CheckCheck className="w-4 h-4 text-emerald-200 shrink-0" />
                    <span>Simpan &amp; Buka di Koreksi Soal</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </footer>
    </div>
  );
};
