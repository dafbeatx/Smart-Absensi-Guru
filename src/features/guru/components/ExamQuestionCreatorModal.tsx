import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Sparkles,
  FileText,
  Key,
  ClipboardList,
  Download,
  ArrowRight,
  ArrowLeft,
  Check,
  CheckCircle2,
  CheckCheck,
  RotateCcw,
  Copy,
  Printer,
  TableProperties,
  Calculator,
  BookOpen,
  Smartphone,
  Monitor,
  Edit3,
  SlidersHorizontal,
} from 'lucide-react';
import { SagaCreateExamIcon } from '../../../components/ui/SagaServiceIcons';
import { DEFAULT_ESSAY_COUNT, type UserProfile, type ExamSessionRecord } from '../../../types/database.types';
import { OFFICIAL_SCHOOL_SUBJECTS } from '../../../config/school-subjects.config';
import { AdministrationRepository } from '../../../repositories/AdministrationRepository';
import { ExamCorrectionRepository } from '../../../repositories/ExamCorrectionRepository';
import { StudentRepository } from '../../../repositories/StudentRepository';
import { useToastStore } from '../../../store/useToastStore';
import {
  ExamAiCreatorService,
  type ExamGenerationParams,
} from '../../../services/exam-ai-creator.service';
import {
  ExamPaperDocxService,
  type ExamPaperData,
} from '../../../services/exam-paper-docx.service';
import { KOP_LOGO_BASE64 } from '../../../assets/kop-logo.base64';

import {
  ExamQuestionCreatorMobileView,
  type WizardStep,
  type PreviewTab,
} from './ExamQuestionCreatorMobileView';
import {
  parseManualKeysToMap,
  formatManualKeysMapToString,
  generateQuickPatternKeys,
  parseManualKisiKisiText,
  parseManualEssayRubrics,
  applyManualKeysAndKisiKisi,
  SAMPLE_MANUAL_KISIKISI_TEMPLATE,
  SAMPLE_MANUAL_ESSAY_RUBRIC_TEMPLATE,
  MCQ_PRESET_COUNTS,
  DEFAULT_MCQ_COUNT,
  parseCustomMcqCountInput,
  normalizeCustomMcqCountOnBlur,
  countFilledManualMcqKeys,
} from '../../../utils/manual-exam-helper.utils';

interface ExamQuestionCreatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserProfile;
  onOpenCorrectionWithSession?: (session: ExamSessionRecord) => void;
  defaultViewMode?: 'DESKTOP' | 'MOBILE';
}

export const EXAMPLE_MCQ_TEMPLATE = `A. SOAL PILIHAN GANDA
1. Hasil dari operasi hitung 24 + 16 × 2 adalah...
A. 80
B. 56
C. 48
D. 40

2. Suatu zat memiliki massa jenis 2,5 g/cm³ dan volume 40 cm³. Berapakah massa total zat tersebut?
A. 100 gram
B. 80 gram
C. 60 gram
D. 50 gram

3. Salah satu ciri makhluk hidup adalah peka terhadap rangsang yang disebut dengan istilah...
A. Iritabilitas
B. Adaptasi
C. Respirasi
D. Ekskresi

4. Perhatikan pernyataan berikut: "Mempertahankan integritas dan kejujuran dalam menuntut ilmu." Contoh penerapan nilai tersebut di sekolah adalah...
A. Mencontek saat ujian berlangsung
B. Mengakui kesalahan dan mengerjakan tugas secara mandiri
C. Datang terlambat setiap hari
D. Tidak mematuhi tata tertib kelas

5. Organ pernapasan manusia yang berfungsi sebagai tempat pertukaran oksigen dan karbondioksida adalah...
A. Trakea
B. Bronkus
C. Alveolus
D. Laring`;

export const EXAMPLE_ESSAY_TEMPLATE = `B. SOAL URAIAN (ESSAY)
1. Jelaskan perbedaan mendasar antara perubahan fisika dan perubahan kimia, serta sebutkan masing-masing 2 contoh peristiwanya dalam kehidupan sehari-hari!
2. Hitunglah luas permukaan sebuah tabung yang memiliki jari-jari alas 7 cm dan tinggi 20 cm! (Gunakan π = 22/7)`;

export const EXAMPLE_RAW_QUESTIONS_TEMPLATE = `${EXAMPLE_MCQ_TEMPLATE}\n\n${EXAMPLE_ESSAY_TEMPLATE}`;

const PREDEFINED_CLASSES = ['7', '8', '9', 'SMA'];

export const ExamQuestionCreatorModal: React.FC<ExamQuestionCreatorModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onOpenCorrectionWithSession,
  defaultViewMode,
}) => {
  const { showToast } = useToastStore();

  const [step, setStep] = useState<WizardStep>('PARAMS');
  const [previewTab, setPreviewTab] = useState<PreviewTab>('PAPER');

  // Form State: Ditanyakan sebelum dibuat sesuai instruksi
  const [subject, setSubject] = useState<string>('Matematika');
  const [customSubject, setCustomSubject] = useState<string>('');
  const [examType, setExamType] = useState<'ASTS' | 'ASAS' | 'ULANGAN_HARIAN'>('ASTS');
  const [academicYear, setAcademicYear] = useState<string>(() =>
    AdministrationRepository.getActiveAcademicYear() || '2026/2027'
  );
  const [semester, setSemester] = useState<'GANJIL' | 'GENAP'>('GANJIL');
  const [gradeClass, setGradeClass] = useState<string>('8');
  const [category, setCategory] = useState<'EKSAK' | 'NON_EKSAK'>('EKSAK');
  const [mcqCount, setMcqCount] = useState<number>(DEFAULT_MCQ_COUNT);
  const [customMcqInput, setCustomMcqInput] = useState<string>('');
  const [essayCount, setEssayCount] = useState<number>(DEFAULT_ESSAY_COUNT);
  const [durationMinutes, setDurationMinutes] = useState<number>(90);

  // Content Input State
  const [inputMode, setInputMode] = useState<'FROM_TOPIC' | 'PARSE_RAW_QUESTIONS'>('FROM_TOPIC');
  const [contentPrompt, setContentPrompt] = useState<string>('');

  // 2 Opsi Kunci & Kisi-Kisi State (AI vs Manual)
  const [keyAndMatrixMode, setKeyAndMatrixMode] = useState<'AI' | 'MANUAL'>('AI');
  const [manualKeyText, setManualKeyText] = useState<string>('');
  const [manualMcqKeys, setManualMcqKeys] = useState<Record<number, 'A' | 'B' | 'C' | 'D'>>({});
  const [manualEssayText, setManualEssayText] = useState<string>('');
  const [manualKisiKisiText, setManualKisiKisiText] = useState<string>('');
  const [desktopManualTab, setDesktopManualTab] = useState<'MCQ' | 'ESSAY' | 'MATRIX'>('MCQ');

  // Result State
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generatedData, setGeneratedData] = useState<ExamPaperData | null>(null);
  const [isSavingToCorrection, setIsSavingToCorrection] = useState<boolean>(false);

  // Deteksi peran Guru: Sesuai mandat, ketika Guru mengklik pembuatan soal langsung ditampilkan mode MOBILE
  const isGuru =
    currentUser?.role === 'GURU' ||
    currentUser?.role !== 'ADMIN' ||
    Boolean(((currentUser as any)?.position || '').toLowerCase().includes('guru'));

  // View mode state: Default langsung mode MOBILE untuk Guru
  const [viewMode, setViewMode] = useState<'DESKTOP' | 'MOBILE'>(() => {
    if (defaultViewMode) return defaultViewMode;
    if (isGuru) return 'MOBILE';
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('smart_absensi_ai_creator_view_mode');
      if (saved === 'DESKTOP' || saved === 'MOBILE') return saved;
      return window.innerWidth < 1024 ? 'MOBILE' : 'DESKTOP';
    }
    return 'MOBILE';
  });

  const handleSetViewMode = (mode: 'DESKTOP' | 'MOBILE') => {
    setViewMode(mode);
    if (typeof window !== 'undefined') {
      localStorage.setItem('smart_absensi_ai_creator_view_mode', mode);
    }
  };

  // Pastikan ketika modal dibuka oleh Guru, langsung aktifkan mode MOBILE
  React.useEffect(() => {
    if (isOpen) {
      if (defaultViewMode) {
        setViewMode(defaultViewMode);
      } else if (isGuru) {
        setViewMode('MOBILE');
      }
    }
  }, [isOpen, isGuru, defaultViewMode]);

  // Lock body scroll & handle Escape key cleanly when modal is open
  React.useEffect(() => {
    if (!isOpen) {
      document.body.style.overflow = '';
      return;
    }
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const effectiveSubject = subject === 'LAINNYA' ? (customSubject.trim() || 'Mata Pelajaran') : subject;
  const isCustomMcqActive =
    customMcqInput.trim().length > 0 ||
    !(MCQ_PRESET_COUNTS as readonly number[]).includes(mcqCount);
  const filledManualMcqCount = countFilledManualMcqKeys(manualMcqKeys, mcqCount);

  const handleSelectMcqPreset = (num: number) => {
    setMcqCount(num);
    setCustomMcqInput('');
  };

  const handleCustomMcqInputChange = (rawValue: string) => {
    const { displayText, validCount } = parseCustomMcqCountInput(rawValue);
    setCustomMcqInput(displayText);
    if (validCount !== null) {
      setMcqCount(validCount);
    }
  };

  const handleCustomMcqBlur = () => {
    const normalized = normalizeCustomMcqCountOnBlur(customMcqInput, mcqCount);
    setCustomMcqInput(normalized.displayText);
    setMcqCount(normalized.count);
  };

  // Handler auto-detect eksak vs non-eksak berdasarkan mapel
  const handleSubjectChange = (val: string) => {
    setSubject(val);
    const low = val.toLowerCase();
    if (low.includes('matematika') || low.includes('ipa') || low.includes('fisika') || low.includes('kimia') || low.includes('biologi')) {
      setCategory('EKSAK');
    } else {
      setCategory('NON_EKSAK');
    }
  };

  // Handler Manual MCQ Key set from interactive buttons
  const handleSetManualMcqKey = (num: number, key: 'A' | 'B' | 'C' | 'D') => {
    setManualMcqKeys((prev) => {
      const next = { ...prev, [num]: key };
      const str = formatManualKeysMapToString(next, mcqCount);
      setManualKeyText(str);
      return next;
    });
  };

  // Handler update manualKeyText from raw text input
  const handleManualKeyTextChange = (text: string) => {
    setManualKeyText(text);
    const parsed = parseManualKeysToMap(text, mcqCount);
    setManualMcqKeys(parsed);
  };

  // Fill quick pattern ABCD
  const handleFillQuickMcqPattern = () => {
    const pattern = generateQuickPatternKeys(mcqCount);
    setManualMcqKeys(pattern);
    setManualKeyText(formatManualKeysMapToString(pattern, mcqCount));
    showToast('info', 'Pola Kunci Diisi!', `Pola kunci selang-seling A-B-C-D untuk ${mcqCount} butir berhasil dibuat.`);
  };

  // Clear manual keys
  const handleClearManualMcqKeys = () => {
    setManualMcqKeys({});
    setManualKeyText('');
    showToast('info', 'Kunci Dikosongkan', 'Kunci manual telah dibersihkan.');
  };

  // Load sample manual kisi-kisi
  const handleLoadSampleManualKisiKisi = () => {
    setManualKisiKisiText(SAMPLE_MANUAL_KISIKISI_TEMPLATE);
    showToast('info', 'Format Contoh Kisi-Kisi Dimuat', 'Format kolom materi, indikator, dan level telah dimuat.');
  };

  // Load sample manual essay rubric
  const handleLoadSampleManualEssayRubric = () => {
    setManualEssayText(SAMPLE_MANUAL_ESSAY_RUBRIC_TEMPLATE);
    showToast('info', 'Format Contoh Rubrik Essay Dimuat', 'Format kriteria penilaian dan skor telah dimuat.');
  };

  // Generate Action
  const handleStartGeneration = async () => {
    const normalizedMcq = normalizeCustomMcqCountOnBlur(customMcqInput, mcqCount);
    const effectiveMcqCount = normalizedMcq.count;
    if (normalizedMcq.displayText !== customMcqInput) {
      setCustomMcqInput(normalizedMcq.displayText);
    }
    if (effectiveMcqCount !== mcqCount) {
      setMcqCount(effectiveMcqCount);
    }

    setIsGenerating(true);
    try {
      const params: ExamGenerationParams = {
        subject: effectiveSubject,
        examType,
        academicYear,
        semester,
        gradeClass,
        category,
        mcqCount: effectiveMcqCount,
        essayCount,
        durationMinutes,
        inputMode,
        contentPrompt: contentPrompt.trim(),
        teacherName: currentUser.full_name,
      };

      let result = await ExamAiCreatorService.generateExamPaper(params);

      // Jika guru memilih opsi MANUAL, terapkan kunci jawaban, rubrik essay, dan matriks kisi-kisi manual
      if (keyAndMatrixMode === 'MANUAL') {
        const rawParsedKeys =
          Object.keys(manualMcqKeys).length > 0
            ? manualMcqKeys
            : parseManualKeysToMap(manualKeyText, effectiveMcqCount);
        const parsedKeys: Record<number, 'A' | 'B' | 'C' | 'D'> = {};
        for (let i = 1; i <= effectiveMcqCount; i++) {
          if (rawParsedKeys[i]) {
            parsedKeys[i] = rawParsedKeys[i];
          }
        }
        const parsedKisiKisi = parseManualKisiKisiText(manualKisiKisiText, effectiveSubject, effectiveMcqCount);
        const parsedRubrics = parseManualEssayRubrics(manualEssayText, essayCount);

        result = applyManualKeysAndKisiKisi(result, {
          keysMap: parsedKeys,
          indicators: parsedKisiKisi,
          rubrics: parsedRubrics,
        });
      }

      setGeneratedData(result);
      setStep('PREVIEW_AND_ACTION');
      setPreviewTab('PAPER');
      showToast(
        'success',
        'Naskah Soal Berhasil Dibuat!',
        keyAndMatrixMode === 'MANUAL'
          ? `${result.mcqQuestions.length} Soal PG & ${result.essayQuestions.length} Soal Essay dengan kunci & kisi-kisi manual siap ditinjau.`
          : `${result.mcqQuestions.length} Soal PG & ${result.essayQuestions.length} Soal Essay siap ditinjau.`
      );
    } catch (err: any) {
      showToast('error', 'Gagal Membuat Soal', err?.message || 'Terjadi kesalahan saat memproses AI.');
    } finally {
      setIsGenerating(false);
    }
  };

  // Download Word Naskah Soal
  const handleDownloadPaperDocx = () => {
    if (!generatedData) return;
    const filename = `NASKAH_SOAL_${generatedData.examType}_${generatedData.subject}_KELAS_${generatedData.gradeClass}_${generatedData.academicYear.replace('/', '-')}`;
    const html = ExamPaperDocxService.generateExamPaperWordHtml(generatedData);
    ExamPaperDocxService.downloadAsWordFile(filename, html);
    showToast('success', 'File Word Terunduh', 'Naskah soal resmi format .doc berhasil disimpan.');
  };

  // Download Word Kunci & Kisi-Kisi
  const handleDownloadKeyAndKisiKisiDocx = () => {
    if (!generatedData) return;
    const filename = `KUNCI_DAN_KISIKISI_${generatedData.examType}_${generatedData.subject}_KELAS_${generatedData.gradeClass}_${generatedData.academicYear.replace('/', '-')}`;
    const html = ExamPaperDocxService.generateAnswerKeyAndKisiKisiWordHtml(generatedData);
    ExamPaperDocxService.downloadAsWordFile(filename, html);
    showToast('success', 'Kunci & Kisi-Kisi Terunduh', 'File kunci jawaban & kisi-kisi format .doc berhasil disimpan.');
  };

  // Salin Naskah Teks Lengkap ke Clipboard
  const handleCopyPlainTextPaper = async () => {
    if (!generatedData) return;
    try {
      const text = ExamPaperDocxService.generatePlainTextExamPaper(generatedData);
      await navigator.clipboard.writeText(text);
      showToast('success', 'Naskah Soal Berhasil Disalin!', 'Format tersusun rapi dengan penomoran otomatis siap ditempel ke Microsoft Word atau Google Docs.');
    } catch {
      showToast('error', 'Gagal Menyalin', 'Tidak dapat menyalin naskah soal ke clipboard.');
    }
  };

  // Salin Contoh Format Soal Pilihan Ganda (PG)
  const handleCopyMcqExample = async () => {
    try {
      await navigator.clipboard.writeText(EXAMPLE_MCQ_TEMPLATE);
      showToast('success', 'Format Soal PG Disalin!', 'Contoh format soal pilihan ganda (PG) berhasil disalin ke clipboard.');
    } catch {
      showToast('error', 'Gagal Menyalin', 'Tidak dapat menyalin format contoh PG ke clipboard.');
    }
  };

  // Salin Contoh Format Soal Uraian (Essay)
  const handleCopyEssayExample = async () => {
    try {
      await navigator.clipboard.writeText(EXAMPLE_ESSAY_TEMPLATE);
      showToast('success', 'Format Soal Essay Disalin!', 'Contoh format soal uraian (essay) berhasil disalin ke clipboard.');
    } catch {
      showToast('error', 'Gagal Menyalin', 'Tidak dapat menyalin format contoh Essay ke clipboard.');
    }
  };

  // Salin Contoh Format Soal Mentah Lengkap (PG + Essay)
  const handleCopyExampleTemplate = async () => {
    try {
      await navigator.clipboard.writeText(EXAMPLE_RAW_QUESTIONS_TEMPLATE);
      showToast('success', 'Format Lengkap Disalin!', 'Contoh format soal PG dan Essay berhasil disalin ke clipboard.');
    } catch {
      showToast('error', 'Gagal Menyalin', 'Tidak dapat menyalin format contoh ke clipboard.');
    }
  };

  // Terapkan Contoh Format Soal Mentah ke Textarea
  const handleApplyExampleTemplate = () => {
    setContentPrompt(EXAMPLE_RAW_QUESTIONS_TEMPLATE);
    showToast('success', 'Format Contoh Diterapkan!', 'Format acuan soal PG dan Essay telah dimuat ke kotak isian.');
  };

  // Cetak Naskah Soal Langsung
  const handlePrintExamPaper = () => {
    if (!generatedData) return;
    ExamPaperDocxService.printExamPaper(generatedData);
    showToast('info', 'Membuka Jendela Cetak', 'Format 2 kolom Times New Roman siap dicetak.');
  };

  // Simpan ke Koreksi Soal
  const handleSaveAndOpenCorrection = async () => {
    if (!generatedData) return;
    setIsSavingToCorrection(true);
    try {
      // Ambil daftar siswa kelas terkait
      let studentList: string[] = [];
      try {
        const students = await StudentRepository.getStudentsByClass(gradeClass);
        if (Array.isArray(students) && students.length > 0) {
          studentList = students.map((s) => s.fullName);
        }
      } catch {
        studentList = [];
      }

      // Kunci jawaban PG otomatis dari naskah
      const answerKey = generatedData.mcqQuestions.map((q) => q.correctAnswer);

      const sessionName = `${generatedData.examType} ${generatedData.subject} Kelas ${generatedData.gradeClass} (${generatedData.academicYear})`;

      const newSession = await ExamCorrectionRepository.saveSession({
        session_name: sessionName,
        teacher: currentUser.full_name,
        subject: generatedData.subject,
        class_name: generatedData.gradeClass,
        school_level: 'SMP',
        answer_key: answerKey,
        student_list: studentList,
        scoring_config: {
          format: 'PG_AND_ESSAY',
          pgWeight: generatedData.category === 'EKSAK' ? 0.6 : 0.7,
          essayWeight: generatedData.category === 'EKSAK' ? 0.4 : 0.3,
          essayMaxScore: Math.round(100 / Math.max(1, generatedData.essayQuestions.length || DEFAULT_ESSAY_COUNT)),
          essayCount: generatedData.essayQuestions.length || DEFAULT_ESSAY_COUNT,
        },
        exam_type: generatedData.examType,
        academic_year: generatedData.academicYear,
        semester: generatedData.semester,
        kkm: 75,
      });

      showToast(
        'success',
        'Tersimpan di Koreksi Soal!',
        `Sesi "${sessionName}" berhasil dibuat dengan ${answerKey.length} kunci jawaban otomatis.`
      );

      onClose();

      if (typeof onOpenCorrectionWithSession === 'function') {
        onOpenCorrectionWithSession(newSession);
      }
    } catch (err: any) {
      showToast('error', 'Gagal Menyimpan Sesi', err?.message || 'Tidak dapat menyimpan sesi ke koreksi soal.');
    } finally {
      setIsSavingToCorrection(false);
    }
  };

  // Render Mobile View dedicated for Infinix Note 8 & Smartphones
  if (viewMode === 'MOBILE') {
    return createPortal(
      <ExamQuestionCreatorMobileView
        onClose={onClose}
        currentUser={currentUser}
        viewMode={viewMode}
        setViewMode={handleSetViewMode}
        step={step}
        setStep={setStep}
        previewTab={previewTab}
        setPreviewTab={setPreviewTab}
        subject={subject}
        setSubject={setSubject}
        customSubject={customSubject}
        setCustomSubject={setCustomSubject}
        examType={examType}
        setExamType={setExamType}
        academicYear={academicYear}
        setAcademicYear={setAcademicYear}
        semester={semester}
        setSemester={setSemester}
        gradeClass={gradeClass}
        setGradeClass={setGradeClass}
        category={category}
        setCategory={setCategory}
        mcqCount={mcqCount}
        customMcqInput={customMcqInput}
        isCustomMcqActive={isCustomMcqActive}
        onSelectMcqPreset={handleSelectMcqPreset}
        onCustomMcqInputChange={handleCustomMcqInputChange}
        onCustomMcqBlur={handleCustomMcqBlur}
        essayCount={essayCount}
        setEssayCount={setEssayCount}
        durationMinutes={durationMinutes}
        setDurationMinutes={setDurationMinutes}
        inputMode={inputMode}
        setInputMode={setInputMode}
        contentPrompt={contentPrompt}
        setContentPrompt={setContentPrompt}
        isGenerating={isGenerating}
        generatedData={generatedData}
        effectiveSubject={effectiveSubject}
        keyAndMatrixMode={keyAndMatrixMode}
        setKeyAndMatrixMode={setKeyAndMatrixMode}
        manualKeyText={manualKeyText}
        setManualKeyText={handleManualKeyTextChange}
        manualMcqKeys={manualMcqKeys}
        onSetManualMcqKey={handleSetManualMcqKey}
        onFillQuickMcqPattern={handleFillQuickMcqPattern}
        onClearManualMcqKeys={handleClearManualMcqKeys}
        manualEssayText={manualEssayText}
        setManualEssayText={setManualEssayText}
        onLoadSampleManualEssayRubric={handleLoadSampleManualEssayRubric}
        manualKisiKisiText={manualKisiKisiText}
        setManualKisiKisiText={setManualKisiKisiText}
        onLoadSampleManualKisiKisi={handleLoadSampleManualKisiKisi}
        onStartGeneration={handleStartGeneration}
        onCopyPlainTextPaper={handleCopyPlainTextPaper}
        onCopyMcqExample={handleCopyMcqExample}
        onCopyEssayExample={handleCopyEssayExample}
        onCopyExampleTemplate={handleCopyExampleTemplate}
        onApplyExampleTemplate={handleApplyExampleTemplate}
        onPrintExamPaper={handlePrintExamPaper}
        onDownloadPaperDocx={handleDownloadPaperDocx}
        onDownloadKeyAndKisiKisiDocx={handleDownloadKeyAndKisiKisiDocx}
        onSaveAndOpenCorrection={handleSaveAndOpenCorrection}
        isSavingToCorrection={isSavingToCorrection}
      />,
      document.body
    );
  }

  const formatClassDisplay = (val: string) => (val === 'SMA' ? 'SMA' : `Kelas ${val}`);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exam-creator-title"
      className="fixed inset-0 z-100 w-screen h-dvh bg-[#F8FAFC] flex flex-col overflow-hidden text-[#0F172A] font-sans"
    >
      {/* Top Navigation Header — aligned with Halaman Beranda */}
      <header className="min-h-14 sm:min-h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3 shrink-0 pt-[max(10px,env(safe-area-inset-top))] z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Kembali ke Dashboard"
            title="Kembali"
            className="w-11 h-11 -ml-1.5 rounded-xl flex items-center justify-center text-slate-700 hover:bg-slate-100 active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <SagaCreateExamIcon className="w-7 h-7 shrink-0" />
          <div className="min-w-0">
            <h1 id="exam-creator-title" className="text-sm sm:text-base font-bold text-[#0F172A] truncate leading-tight">
              Pembuat Soal &amp; Kisi-Kisi AI
            </h1>
            <p className="text-[11px] text-slate-600 truncate tabular-nums">
              {effectiveSubject} • {formatClassDisplay(gradeClass)} • TA {academicYear}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 gap-0.5">
            <button
              type="button"
              onClick={() => handleSetViewMode('MOBILE')}
              className="min-h-8 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer text-slate-600 hover:text-[#0F172A]"
              title="Tampilan HP"
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" />
              <span>HP</span>
            </button>
            <button
              type="button"
              onClick={() => handleSetViewMode('DESKTOP')}
              className="min-h-8 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer bg-white text-[#0D5C46]"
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
            title="Tutup"
            className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-500 hover:text-[#0F172A] hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Step Progress Bar */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-2.5 shrink-0">
        <div className="max-w-4xl mx-auto w-full grid grid-cols-3 gap-3 text-xs">
          <button
            type="button"
            onClick={() => setStep('PARAMS')}
            className="flex items-center gap-2 text-left cursor-pointer group"
          >
            <span className="w-6 h-6 rounded-full bg-[#0D5C46] text-white flex items-center justify-center text-[11px] font-bold shrink-0">
              {step === 'PARAMS' ? '1' : <Check className="w-3.5 h-3.5" />}
            </span>
            <span className={`truncate ${step === 'PARAMS' ? 'font-bold text-[#0D5C46]' : 'font-semibold text-slate-700'}`}>
              1. Parameter Ujian
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (step === 'PREVIEW_AND_ACTION' || step === 'INPUT_CONTENT') setStep('INPUT_CONTENT');
            }}
            className={`flex items-center gap-2 text-left ${
              step === 'INPUT_CONTENT' || step === 'PREVIEW_AND_ACTION' ? 'cursor-pointer' : 'cursor-default'
            }`}
          >
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                step === 'INPUT_CONTENT' || step === 'PREVIEW_AND_ACTION'
                  ? 'bg-[#0D5C46] text-white'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {step === 'PREVIEW_AND_ACTION' ? <Check className="w-3.5 h-3.5" /> : '2'}
            </span>
            <span
              className={`truncate ${
                step === 'INPUT_CONTENT'
                  ? 'font-bold text-[#0D5C46]'
                  : step === 'PREVIEW_AND_ACTION'
                    ? 'font-semibold text-slate-700'
                    : 'font-medium text-slate-500'
              }`}
            >
              2. Materi &amp; Kunci
            </span>
          </button>

          <div className="flex items-center gap-2">
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                step === 'PREVIEW_AND_ACTION' ? 'bg-[#0D5C46] text-white' : 'bg-slate-200 text-slate-600'
              }`}
            >
              3
            </span>
            <span
              className={`truncate ${
                step === 'PREVIEW_AND_ACTION' ? 'font-bold text-[#0D5C46]' : 'font-medium text-slate-500'
              }`}
            >
              3. Pratinjau &amp; Simpan
            </span>
          </div>
        </div>
      </div>

      {/* Main Scroll Canvas */}
      <main className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 lg:p-8 bg-[#F8FAFC]">
        <div className="max-w-4xl mx-auto w-full space-y-5 pb-6">
          {/* STEP 1: PARAMETER UJIAN */}
          {step === 'PARAMS' && (
            <div className="space-y-4 max-w-2xl mx-auto">
              {/* Halaman Beranda #0D5C46 Hero Summary Card */}
              <section className="bg-[#0D5C46] text-white rounded-2xl p-4 sm:p-5 border border-[#094736] space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shrink-0">
                      <SagaCreateExamIcon className="w-6.5 h-6.5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base sm:text-lg font-bold text-white leading-snug truncate">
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

                <div className="bg-[#094736] rounded-xl px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-emerald-50 tabular-nums">
                  <span className="font-medium">
                    Komposisi: <strong className="text-white">{mcqCount} PG + {essayCount} Uraian</strong> • {durationMinutes} Menit
                  </span>
                  <span className="font-bold text-white shrink-0">
                    Bobot {category === 'EKSAK' ? '60:40' : '70:30'}
                  </span>
                </div>
              </section>

              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      1. Identitas Naskah &amp; Mata Pelajaran
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Format resmi KOP 2 kolom Times New Roman.
                    </p>
                  </div>
                  <SlidersHorizontal className="w-4 h-4 text-[#0D5C46] shrink-0" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                      Mata Pelajaran
                    </label>
                    <select
                      value={subject}
                      onChange={(e) => handleSubjectChange(e.target.value)}
                      className="w-full h-11 px-3 saga-input-light border border-slate-300 rounded-xl text-base sm:text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                    >
                      {OFFICIAL_SCHOOL_SUBJECTS.map((s) => (
                        <option key={s.code} value={s.label}>
                          {s.label}
                        </option>
                      ))}
                      <option value="LAINNYA">+ Mata Pelajaran Lainnya...</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                      Kategori Bidang Studi
                    </label>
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
                        <span>Eksak (60:40)</span>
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
                        <span>Non-Eksak (70:30)</span>
                      </button>
                    </div>
                  </div>

                  {subject === 'LAINNYA' && (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                        Nama Mata Pelajaran Khusus
                      </label>
                      <input
                        type="text"
                        value={customSubject}
                        onChange={(e) => setCustomSubject(e.target.value)}
                        placeholder="Contoh: Tahfidz Al-Qur'an, Bahasa Sunda, Prakarya..."
                        className="w-full h-11 px-3 saga-input-light border border-slate-300 rounded-xl text-base sm:text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                      />
                    </div>
                  )}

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
                        ASTS (Tengah Sem.)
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
                        ASAS (Akhir Sem.)
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-[#0F172A]">
                        Tingkat &amp; Kelas
                      </label>
                      <span className="text-[11px] font-medium text-slate-600">
                        Satu Angkatan
                      </span>
                    </div>
                    <select
                      value={gradeClass}
                      onChange={(e) => setGradeClass(e.target.value)}
                      className="w-full h-11 px-3 saga-input-light border border-slate-300 rounded-xl text-base sm:text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                    >
                      {PREDEFINED_CLASSES.map((c) => (
                        <option key={c} value={c}>
                          {formatClassDisplay(c)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                      Tahun Ajaran
                    </label>
                    <select
                      value={academicYear}
                      onChange={(e) => setAcademicYear(e.target.value)}
                      className="w-full h-11 px-3 saga-input-light border border-slate-300 rounded-xl text-base sm:text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                    >
                      <option value="2026/2027">2026/2027 (Tahun Aktif)</option>
                      <option value="2025/2026">2025/2026 (Arsip)</option>
                      <option value="2027/2028">2027/2028</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                      Semester
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setSemester('GANJIL')}
                        className={`h-11 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          semester === 'GANJIL'
                            ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        Semester Ganjil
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
                        Semester Genap
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-4">
                <div className="border-b border-slate-100 pb-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    2. Komposisi Butir Soal &amp; Alokasi Waktu
                  </h3>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5 gap-2">
                    <label
                      htmlFor="desktop-custom-mcq-count"
                      className="text-xs font-bold text-[#0F172A]"
                    >
                      Pilihan Ganda (PG)
                    </label>
                    <span className="text-[11px] font-bold text-[#0D5C46] bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 tabular-nums">
                      {mcqCount} Butir
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_220px] gap-2.5 items-center">
                    <div className="grid grid-cols-4 gap-1.5">
                      {MCQ_PRESET_COUNTS.map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => handleSelectMcqPreset(num)}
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

                    <div className="relative">
                      <Edit3 className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="desktop-custom-mcq-count"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={customMcqInput}
                        onChange={(e) => handleCustomMcqInputChange(e.target.value)}
                        onBlur={handleCustomMcqBlur}
                        placeholder="Ketik jumlah (1–100)..."
                        className={`w-full h-11 pl-8 pr-12 saga-input-light rounded-xl text-base sm:text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#0D5C46] tabular-nums ${
                          isCustomMcqActive
                            ? 'border-2 border-[#0D5C46]'
                            : 'border border-slate-300'
                        }`}
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-500">
                        Butir
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                      Soal Uraian (Essay)
                    </label>
                    <div className="flex items-center gap-1.5">
                      {[3, 5, 10].map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => setEssayCount(num)}
                          className={`flex-1 h-11 rounded-xl text-xs font-bold border transition-colors cursor-pointer tabular-nums ${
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
                    <select
                      value={durationMinutes}
                      onChange={(e) => setDurationMinutes(Number(e.target.value))}
                      className="w-full h-11 px-3 saga-input-light border border-slate-300 rounded-xl text-base sm:text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                    >
                      <option value={60}>60 Menit</option>
                      <option value={90}>90 Menit (Standar)</option>
                      <option value={120}>120 Menit</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: INPUT KONTEN MATERI / DRAFT SOAL */}
          {step === 'INPUT_CONTENT' && (
            <div className="space-y-4 max-w-2xl mx-auto">
              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-4">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Metode Pembuatan Soal
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Ketik materi pokok CP atau tempelkan draft soal mentah Anda.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setInputMode('FROM_TOPIC')}
                    className={`p-3.5 rounded-2xl border text-left transition-colors cursor-pointer flex items-start gap-3 ${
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
                        Generate dari Materi KBM
                      </strong>
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                        Ketik topik atau bab CP. AI menyusun PG, uraian, kunci, dan kisi-kisi.
                      </p>
                    </div>
                    {inputMode === 'FROM_TOPIC' && (
                      <Check className="w-4 h-4 text-[#0D5C46] shrink-0 mt-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setInputMode('PARSE_RAW_QUESTIONS')}
                    className={`p-3.5 rounded-2xl border text-left transition-colors cursor-pointer flex items-start gap-3 ${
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
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                        Tempel soal mentah dari Word/catatan untuk ditata ke KOP resmi 2 kolom.
                      </p>
                    </div>
                    {inputMode === 'PARSE_RAW_QUESTIONS' && (
                      <Check className="w-4 h-4 text-[#0D5C46] shrink-0 mt-0.5" />
                    )}
                  </button>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
                    <label className="block text-xs font-bold text-[#0F172A]">
                      {inputMode === 'FROM_TOPIC'
                        ? 'Materi Pokok / Capaian Pembelajaran (CP)'
                        : 'Teks Draft Soal (Pilihan Ganda & Uraian)'}
                    </label>

                    {inputMode === 'PARSE_RAW_QUESTIONS' && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={handleCopyExampleTemplate}
                          className="min-h-8 px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 text-[#0F172A] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer border border-slate-200"
                          title="Salin contoh lengkap soal PG & Essay"
                        >
                          <Copy className="w-3 h-3 text-[#0D5C46]" />
                          <span>Salin Contoh</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCopyMcqExample}
                          className="min-h-8 px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 text-[#0F172A] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer border border-slate-200"
                          title="Salin contoh Pilihan Ganda"
                        >
                          <span>Salin PG</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCopyEssayExample}
                          className="min-h-8 px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 text-[#0F172A] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer border border-slate-200"
                          title="Salin contoh Uraian / Essay"
                        >
                          <span>Salin Essay</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleApplyExampleTemplate}
                          className="min-h-8 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[#0D5C46] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer border border-emerald-200"
                          title="Muat contoh ke kotak isian"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Gunakan Contoh</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <textarea
                    rows={8}
                    value={contentPrompt}
                    onChange={(e) => setContentPrompt(e.target.value)}
                    placeholder={
                      inputMode === 'FROM_TOPIC'
                        ? `Contoh materi ${effectiveSubject} ${formatClassDisplay(gradeClass)}:\n1. Bab 1: Konsep dasar...\n2. Bab 2: Penerapan & soal latihan...`
                        : `1. Pertanyaan nomor satu...\nA. Pilihan satu\nB. Pilihan dua\nC. Pilihan tiga\nD. Pilihan empat\n\nB. SOAL URAIAN (ESSAY)\n1. Jelaskan secara lengkap...`
                    }
                    className="w-full p-3.5 saga-input-light border border-slate-300 rounded-2xl text-base sm:text-xs font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                  />

                  {inputMode === 'PARSE_RAW_QUESTIONS' && (
                    <div className="mt-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-2">
                      <div className="flex items-center justify-between flex-wrap gap-1.5">
                        <span className="font-bold text-[#0F172A] text-xs">
                          Acuan Format Standar Soal Mentah
                        </span>
                        <span className="text-[11px] text-[#0D5C46] font-bold bg-white px-2.5 py-0.5 rounded-md border border-emerald-200">
                          Times New Roman • 2 Kolom
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-700 leading-relaxed font-mono bg-white p-3 rounded-lg border border-slate-200 space-y-1">
                        <div className="text-[#0D5C46] font-sans font-bold mb-1">
                          Pilihan Ganda (Nomor 1, 2, 3... Opsi A–D):
                        </div>
                        <p>1. Pertanyaan soal nomor satu...</p>
                        <p className="pl-3">A. Pilihan jawaban A</p>
                        <p className="pl-3">B. Pilihan jawaban B</p>
                        <p className="pl-3">C. Pilihan jawaban C</p>
                        <p className="pl-3">D. Pilihan jawaban D</p>
                        <div className="text-[#0D5C46] font-sans font-bold mt-2 pt-2 border-t border-slate-100">
                          Uraian / Essay:
                        </div>
                        <p>B. SOAL URAIAN (ESSAY)</p>
                        <p>1. Pertanyaan uraian nomor satu...</p>
                      </div>
                    </div>
                  )}

                  {inputMode === 'FROM_TOPIC' && (
                    <p className="text-[11px] text-slate-600 mt-1.5">
                      Semakin jelas rincian bab/CP yang ditulis, semakin presisi soal dan kisi-kisi yang dihasilkan.
                    </p>
                  )}
                </div>
              </div>

              {/* Card 2: Kunci Jawaban & Matriks Kisi-Kisi */}
              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Key className="w-4 h-4 text-[#0D5C46] shrink-0" />
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Kunci Jawaban &amp; Matriks Kisi-Kisi
                      </h3>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      Susun otomatis dengan AI atau atur sendiri secara manual.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setKeyAndMatrixMode('AI')}
                    className={`p-3.5 rounded-2xl border text-left transition-colors cursor-pointer flex items-start gap-3 ${
                      keyAndMatrixMode === 'AI'
                        ? 'border-2 border-[#0D5C46] bg-emerald-50/50'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        keyAndMatrixMode === 'AI'
                          ? 'bg-[#0D5C46] text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <strong className="text-xs font-bold text-[#0F172A] block">
                        Otomatis oleh AI
                      </strong>
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                        Menentukan kunci valid, rubrik essay, dan indikator kisi-kisi otomatis.
                      </p>
                    </div>
                    {keyAndMatrixMode === 'AI' && (
                      <Check className="w-4 h-4 text-[#0D5C46] shrink-0 mt-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setKeyAndMatrixMode('MANUAL')}
                    className={`p-3.5 rounded-2xl border text-left transition-colors cursor-pointer flex items-start gap-3 ${
                      keyAndMatrixMode === 'MANUAL'
                        ? 'border-2 border-[#0D5C46] bg-emerald-50/50'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        keyAndMatrixMode === 'MANUAL'
                          ? 'bg-[#0D5C46] text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Edit3 className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <strong className="text-xs font-bold text-[#0F172A] block">
                        Ditentukan Manual Guru
                      </strong>
                      <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                        Atur sendiri kunci PG (A–D), rubrik uraian, dan indikator kisi-kisi.
                      </p>
                    </div>
                    {keyAndMatrixMode === 'MANUAL' && (
                      <Check className="w-4 h-4 text-[#0D5C46] shrink-0 mt-0.5" />
                    )}
                  </button>
                </div>

                {keyAndMatrixMode === 'MANUAL' && (
                  <div className="pt-3 border-t border-slate-200 space-y-3">
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setDesktopManualTab('MCQ')}
                        className={`flex-1 min-h-9 px-2.5 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                          desktopManualTab === 'MCQ'
                            ? 'bg-white text-[#0D5C46]'
                            : 'text-slate-600 hover:text-[#0F172A]'
                        }`}
                      >
                        <Key className="w-3.5 h-3.5 shrink-0" />
                        <span>Kunci PG ({filledManualMcqCount}/{mcqCount})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDesktopManualTab('ESSAY')}
                        className={`flex-1 min-h-9 px-2.5 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                          desktopManualTab === 'ESSAY'
                            ? 'bg-white text-[#0D5C46]'
                            : 'text-slate-600 hover:text-[#0F172A]'
                        }`}
                      >
                        <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                        <span>Rubrik Essay ({essayCount})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDesktopManualTab('MATRIX')}
                        className={`flex-1 min-h-9 px-2.5 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                          desktopManualTab === 'MATRIX'
                            ? 'bg-white text-[#0D5C46]'
                            : 'text-slate-600 hover:text-[#0F172A]'
                        }`}
                      >
                        <TableProperties className="w-3.5 h-3.5 shrink-0" />
                        <span>Kisi-Kisi</span>
                      </button>
                    </div>

                    {desktopManualTab === 'MCQ' && (
                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div>
                            <span className="text-xs font-bold text-[#0F172A] block">
                              Input Kunci Jawaban PG
                            </span>
                            <span className="text-[11px] text-slate-600">
                              Ketuk opsi per nomor atau ketik cepat (misal: 1.A 2.B 3.C).
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={handleFillQuickMcqPattern}
                              className="min-h-8 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[#0D5C46] text-[11px] font-bold border border-emerald-200 cursor-pointer"
                            >
                              Pola A-B-C-D
                            </button>
                            <button
                              type="button"
                              onClick={handleClearManualMcqKeys}
                              className="min-h-8 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-rose-700 text-[11px] font-bold border border-slate-200 cursor-pointer"
                            >
                              Reset
                            </button>
                          </div>
                        </div>

                        <input
                          type="text"
                          value={manualKeyText}
                          onChange={(e) => handleManualKeyTextChange(e.target.value)}
                          placeholder="Contoh: 1.A 2.B 3.C 4.D ..."
                          className="w-full h-11 px-3 saga-input-light border border-slate-300 rounded-xl text-base sm:text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                        />

                        <div className="max-h-60 overflow-y-auto pr-1">
                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                            {Array.from({ length: mcqCount }, (_, i) => i + 1).map((num) => {
                              const currentVal = manualMcqKeys[num];
                              return (
                                <div
                                  key={num}
                                  className="flex items-center justify-between p-2 bg-white rounded-xl border border-slate-200"
                                >
                                  <span className="text-xs font-bold text-[#0F172A] tabular-nums w-7">
                                    {num}.
                                  </span>
                                  <div className="flex items-center gap-1">
                                    {(['A', 'B', 'C', 'D'] as const).map((opt) => (
                                      <button
                                        key={opt}
                                        type="button"
                                        onClick={() => handleSetManualMcqKey(num, opt)}
                                        className={`w-7 h-7 rounded-lg text-[11px] font-bold flex items-center justify-center transition-colors cursor-pointer ${
                                          currentVal === opt
                                            ? 'bg-[#0D5C46] text-white'
                                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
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
                    )}

                    {desktopManualTab === 'ESSAY' && (
                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div>
                            <span className="text-xs font-bold text-[#0F172A] block">
                              Rubrik Kriteria &amp; Skor Essay
                            </span>
                            <span className="text-[11px] text-slate-600">
                              Format: Nomor. Kriteria Diharapkan (Skor: Poin)
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={handleLoadSampleManualEssayRubric}
                            className="min-h-8 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[#0D5C46] text-[11px] font-bold border border-emerald-200 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>Muat Contoh</span>
                          </button>
                        </div>
                        <textarea
                          rows={6}
                          value={manualEssayText}
                          onChange={(e) => setManualEssayText(e.target.value)}
                          placeholder={`1. Menjelaskan perbedaan lengkap fisika & kimia beserta contoh (Skor: 20)\n2. Menghitung luas permukaan tabung dengan rumus runtut (Skor: 20)`}
                          className="w-full p-3 saga-input-light border border-slate-300 rounded-xl text-base sm:text-xs font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                        />
                      </div>
                    )}

                    {desktopManualTab === 'MATRIX' && (
                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div>
                            <span className="text-xs font-bold text-[#0F172A] block">
                              Matriks Kisi-Kisi &amp; Indikator Soal
                            </span>
                            <span className="text-[11px] text-slate-600">
                              Format: Nomor. Materi Pokok | Indikator | Level Kognitif
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={handleLoadSampleManualKisiKisi}
                            className="min-h-8 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[#0D5C46] text-[11px] font-bold border border-emerald-200 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>Muat Contoh</span>
                          </button>
                        </div>
                        <textarea
                          rows={6}
                          value={manualKisiKisiText}
                          onChange={(e) => setManualKisiKisiText(e.target.value)}
                          placeholder={`1. Operasi Bilangan | Menghitung penjumlahan & perkalian | L1 (C2)\n2. Massa Jenis Zat | Menentukan besaran massa dan volume | L2 (C3)`}
                          className="w-full p-3 saga-input-light border border-slate-300 rounded-xl text-base sm:text-xs font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 3: PREVIEW HASIL GENERATE & DOWNLOAD / KOREKSI */}
          {step === 'PREVIEW_AND_ACTION' && generatedData && (
            <div className="space-y-4">
              {/* Halaman Beranda #0D5C46 Hero Status Card */}
              <section className="bg-[#0D5C46] text-white rounded-2xl p-4 sm:p-5 border border-[#094736] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shrink-0">
                    <SagaCreateExamIcon className="w-6.5 h-6.5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-bold text-white leading-snug">
                      Naskah Soal Siap Digunakan
                    </h2>
                    <p className="text-xs text-emerald-100 mt-0.5 truncate tabular-nums">
                      {generatedData.subject} • {formatClassDisplay(generatedData.gradeClass)} ({generatedData.mcqQuestions.length} PG + {generatedData.essayQuestions.length} Uraian)
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={handleCopyPlainTextPaper}
                    className="min-h-10 px-3.5 rounded-xl saga-btn-hero-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    title="Salin seluruh naskah soal ke clipboard"
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    <span>Salin Naskah</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintExamPaper}
                    className="min-h-10 px-3.5 rounded-xl border border-white/15 saga-btn-hero-action text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    title="Cetak Naskah Soal (Format 2 Kolom Times New Roman)"
                  >
                    <Printer className="w-3.5 h-3.5 text-emerald-200 shrink-0" />
                    <span>Cetak Soal</span>
                  </button>
                </div>
              </section>

              {/* Tab Selector */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 gap-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setPreviewTab('PAPER')}
                    className={`min-h-9 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      previewTab === 'PAPER'
                        ? 'bg-white text-[#0D5C46]'
                        : 'text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>1. Naskah (KOP)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('KEYS')}
                    className={`min-h-9 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      previewTab === 'KEYS'
                        ? 'bg-white text-[#0D5C46]'
                        : 'text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    <Key className="w-3.5 h-3.5 shrink-0" />
                    <span>2. Kunci &amp; Rubrik</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('KISI_KISI')}
                    className={`min-h-9 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      previewTab === 'KISI_KISI'
                        ? 'bg-white text-[#0D5C46]'
                        : 'text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                    <span>3. Kisi-Kisi</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('LEMBAR_JAWABAN')}
                    className={`min-h-9 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      previewTab === 'LEMBAR_JAWABAN'
                        ? 'bg-white text-[#0D5C46]'
                        : 'text-slate-600 hover:text-[#0F172A]'
                    }`}
                  >
                    <TableProperties className="w-3.5 h-3.5 shrink-0" />
                    <span>4. Lembar Jawaban</span>
                  </button>
                </div>

                <span className="text-xs font-bold text-[#0D5C46] bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200 inline-flex items-center gap-1.5 tabular-nums">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{generatedData.mcqQuestions.length} PG + {generatedData.essayQuestions.length} Essay</span>
                </span>
              </div>

              {/* Preview Content Area */}
              <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200">
                {/* 1. PREVIEW NASKAH SOAL */}
                {previewTab === 'PAPER' && (
                  <div
                    style={{ fontFamily: '"Times New Roman", Times, serif' }}
                    className="exam-paper-times-new-roman space-y-4 text-black leading-normal"
                  >
                    {/* Header KOP Resmi */}
                    <div className="flex items-center justify-between pb-2 border-b-2 border-black">
                      <div className="shrink-0 w-16 sm:w-20">
                        <img
                          src="/kop-soal-logo.jpeg"
                          alt="Logo Al-Ittihadiyah"
                          className="w-14 h-14 sm:w-16 sm:h-16 object-contain"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = KOP_LOGO_BASE64;
                          }}
                        />
                      </div>
                      <div className="flex-1 text-center px-2">
                        <h3 className="text-xs sm:text-sm md:text-base font-bold tracking-normal uppercase text-black leading-tight">
                          {generatedData.examType === 'ASTS'
                            ? `ASESMEN SUMATIF TENGAH SEMESTER (ASTS) ${generatedData.semester === 'GANJIL' ? 'GANJIL' : 'GENAP'}`
                            : `ASESMEN SUMATIF AKHIR SEMESTER (ASAS) ${generatedData.semester === 'GANJIL' ? 'GANJIL' : 'GENAP'}`}
                        </h3>
                        <h2 className="text-sm sm:text-base md:text-lg font-bold tracking-normal uppercase text-black mt-0.5 leading-tight">
                          {generatedData.institutionName}
                        </h2>
                        <h4 className="text-xs sm:text-sm md:text-base font-bold uppercase text-black mt-0.5 leading-tight">
                          TAHUN {generatedData.academicYear}
                        </h4>
                      </div>
                      <div className="shrink-0 w-16 sm:w-20 hidden sm:block"></div>
                    </div>

                    {/* Metadata */}
                    <table className="w-full text-xs font-serif text-black border-collapse my-2">
                      <tbody>
                        <tr>
                          <td className="w-[18%] font-bold py-1">Mata Pelajaran</td>
                          <td className="w-[32%] font-bold py-1">: {generatedData.subject}</td>
                          <td className="w-[18%] font-bold py-1">Nama Siswa</td>
                          <td className="w-[32%] py-1">: ........................................</td>
                        </tr>
                        <tr>
                          <td className="font-bold py-1">Kelas/ Semester</td>
                          <td className="font-bold py-1">: {formatClassDisplay(generatedData.gradeClass)}/{generatedData.semester === 'GANJIL' ? 'Semester I' : 'Semester II'}</td>
                          <td className="font-bold py-1">Hari/ Tanggal</td>
                          <td className="py-1">: ........................................</td>
                        </tr>
                      </tbody>
                    </table>

                    {/* Petunjuk Umum */}
                    <div className="border border-black p-2 text-[11px] leading-relaxed bg-slate-50/40">
                      <strong>PETUNJUK UMUM:</strong>
                      <ol className="list-decimal pl-4 mt-0.5 space-y-0.5">
                        <li>Berdoalah sebelum mengerjakan soal!</li>
                        <li>Tuliskan nama lengkap dan kelas pada lembar jawaban yang tersedia!</li>
                        <li>Dahulukan menjawab soal-soal yang Anda anggap lebih mudah!</li>
                        <li>Periksalah kembali seluruh pekerjaan Anda sebelum diserahkan kepada pengawas ujian!</li>
                      </ol>
                    </div>

                    {/* Bagian A: Pilihan Ganda */}
                    <div className="pt-2">
                      <div className="flex items-center justify-between border-b border-black pb-1 mb-3">
                        <h4 className="text-xs sm:text-sm font-bold uppercase text-black">
                          Pilihan Ganda ({generatedData.mcqQuestions.length} Butir Soal)
                        </h4>
                        <span className="text-[10px] text-[#0D5C46] bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-sans">
                          Format 2 Kolom Times New Roman
                        </span>
                      </div>
                      <p className="text-[10.5px] italic text-slate-700 mb-3">
                        Pilihlah salah satu jawaban yang paling tepat dengan memberi tanda silang (X) pada huruf A, B, C, atau D pada lembar jawaban!
                      </p>

                      <div className="columns-1 md:columns-2 gap-6 [column-rule:1px_solid_#cbd5e1] text-justify">
                        {generatedData.mcqQuestions.map((q) => (
                          <div
                            key={q.number}
                            className="break-inside-avoid mb-4 text-xs leading-relaxed"
                          >
                            <p className="font-bold text-black">
                              {q.number}. {q.question}
                            </p>
                            <div className="mt-1 pl-4 space-y-0.5 text-black">
                              <div><span className="font-bold">A.</span> {q.options.A}</div>
                              <div><span className="font-bold">B.</span> {q.options.B}</div>
                              <div><span className="font-bold">C.</span> {q.options.C}</div>
                              <div><span className="font-bold">D.</span> {q.options.D}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Bagian B: Essay */}
                    <div className="pt-4 border-t-2 border-black">
                      <h4 className="text-xs sm:text-sm font-bold uppercase text-black border-b border-black pb-1 mb-2">
                        Essay ({generatedData.essayQuestions.length} Butir Soal)
                      </h4>
                      <p className="text-[10.5px] italic text-slate-700 mb-3">
                        Jawablah pertanyaan-pertanyaan berikut dengan jelas, lengkap, runtut, dan benar!
                      </p>
                      <div className="space-y-3">
                        {generatedData.essayQuestions.map((eq) => (
                          <div
                            key={eq.number}
                            className="text-xs leading-relaxed"
                          >
                            <p className="font-bold text-black">
                              {eq.number}. {eq.question}
                              <span className="text-[10.5px] text-slate-600 ml-1 italic font-normal">
                                (Skor Maks: {eq.maxScore})
                              </span>
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-dashed border-slate-400 text-center text-[10px] italic text-slate-600">
                      *** Selamat Mengerjakan &amp; Semoga Sukses — Kejujuran Adalah Kunci Keberkahan ***
                    </div>
                  </div>
                )}

                {/* 2. PREVIEW KUNCI JAWABAN & RUBRIK */}
                {previewTab === 'KEYS' && (
                  <div className="space-y-4">
                    <div>
                      <h5 className="text-xs font-bold text-[#0F172A] uppercase mb-2">
                        Kunci Jawaban Pilihan Ganda ({generatedData.mcqQuestions.length} Soal)
                      </h5>
                      <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
                        {generatedData.mcqQuestions.map((q) => (
                          <div
                            key={q.number}
                            className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-center"
                          >
                            <span className="text-[10px] text-slate-500 font-bold block tabular-nums">{q.number}</span>
                            <span className="text-sm font-bold text-[#0D5C46]">{q.correctAnswer}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {generatedData.essayQuestions.length > 0 && (
                      <div className="pt-3 border-t border-slate-200">
                        <h5 className="text-xs font-bold text-[#0F172A] uppercase mb-2">
                          Rubrik Penskoran Soal Uraian / Essay
                        </h5>
                        <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
                          {generatedData.essayQuestions.map((eq) => (
                            <div key={eq.number} className="p-3.5 text-xs space-y-1.5">
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-[#0F172A]">Nomor {eq.number}</span>
                                <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-[#0D5C46] border border-emerald-200 font-bold text-[10px] tabular-nums">
                                  Maks {eq.maxScore} Poin
                                </span>
                              </div>
                              <p className="text-slate-700">{eq.question}</p>
                              <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                                <span className="text-[10px] font-bold text-slate-500 uppercase block">
                                  Kriteria Jawaban Diharapkan:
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

                {/* 3. PREVIEW KISI-KISI ASESMEN */}
                {previewTab === 'KISI_KISI' && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-100 text-[#0F172A] font-bold border-b border-slate-300">
                          <th className="p-2.5 text-center w-10">No</th>
                          <th className="p-2.5">Materi Pokok</th>
                          <th className="p-2.5">Indikator Pencapaian Kompetensi</th>
                          <th className="p-2.5 text-center">Bentuk</th>
                          <th className="p-2.5 text-center">Level</th>
                          <th className="p-2.5 text-center">Kunci</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-[11px]">
                        {generatedData.mcqQuestions.map((q) => (
                          <tr key={`kisi-mcq-${q.number}`} className="hover:bg-slate-50">
                            <td className="p-2.5 text-center font-bold tabular-nums">{q.number}</td>
                            <td className="p-2.5 font-medium text-[#0F172A]">{q.topic || generatedData.subject}</td>
                            <td className="p-2.5 text-slate-600">{q.indicator}</td>
                            <td className="p-2.5 text-center font-bold text-[#0D5C46]">PG</td>
                            <td className="p-2.5 text-center text-slate-600">{q.cognitiveLevel || 'L2 (C3)'}</td>
                            <td className="p-2.5 text-center font-bold text-[#0F172A]">{q.correctAnswer}</td>
                          </tr>
                        ))}
                        {generatedData.essayQuestions.map((eq) => (
                          <tr key={`kisi-essay-${eq.number}`} className="bg-emerald-50/30 hover:bg-emerald-50/50">
                            <td className="p-2.5 text-center font-bold tabular-nums">U-{eq.number}</td>
                            <td className="p-2.5 font-medium text-[#0F172A]">{eq.topic || generatedData.subject}</td>
                            <td className="p-2.5 text-slate-600">{eq.indicator}</td>
                            <td className="p-2.5 text-center font-bold text-[#0D5C46]">Essay</td>
                            <td className="p-2.5 text-center text-slate-600">{eq.cognitiveLevel || 'L3 (C4)'}</td>
                            <td className="p-2.5 text-center font-bold text-slate-700 tabular-nums">{eq.maxScore} pts</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* 4. PREVIEW LEMBAR JAWABAN SISWA */}
                {previewTab === 'LEMBAR_JAWABAN' && (
                  <div
                    style={{ fontFamily: '"Times New Roman", Times, serif' }}
                    className="exam-paper-times-new-roman space-y-4 text-black leading-normal"
                  >
                    <div className="flex items-center justify-between pb-2 border-b-2 border-black">
                      <div className="shrink-0 w-14 sm:w-16">
                        <img
                          src="/kop-soal-logo.jpeg"
                          alt="Logo Al-Ittihadiyah"
                          className="w-12 h-12 sm:w-14 sm:h-14 object-contain"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = KOP_LOGO_BASE64;
                          }}
                        />
                      </div>
                      <div className="flex-1 text-center px-2">
                        <h3 className="text-xs sm:text-sm md:text-base font-bold tracking-normal uppercase text-black leading-tight">
                          {generatedData.examType === 'ASTS'
                            ? `ASESMEN SUMATIF TENGAH SEMESTER (ASTS) ${generatedData.semester === 'GANJIL' ? 'GANJIL' : 'GENAP'}`
                            : `ASESMEN SUMATIF AKHIR SEMESTER (ASAS) ${generatedData.semester === 'GANJIL' ? 'GANJIL' : 'GENAP'}`} — LEMBAR JAWABAN
                        </h3>
                        <h2 className="text-sm sm:text-base md:text-lg font-bold tracking-normal uppercase text-black mt-0.5 leading-tight">
                          {generatedData.institutionName} • TAHUN {generatedData.academicYear}
                        </h2>
                      </div>
                      <div className="shrink-0 w-14 sm:w-16 hidden sm:block"></div>
                    </div>

                    <table className="w-full text-xs font-serif text-black border-collapse my-2">
                      <tbody>
                        <tr>
                          <td className="w-[18%] font-bold py-1">Mata Pelajaran</td>
                          <td className="w-[32%] py-1">: {generatedData.subject}</td>
                          <td className="w-[18%] font-bold py-1">Nama Siswa</td>
                          <td className="w-[32%] py-1">: ........................................</td>
                        </tr>
                        <tr>
                          <td className="font-bold py-1">Kelas/ Semester</td>
                          <td className="py-1">: {formatClassDisplay(generatedData.gradeClass)}/{generatedData.semester === 'GANJIL' ? 'Semester I' : 'Semester II'}</td>
                          <td className="font-bold py-1">Hari/ Tanggal</td>
                          <td className="py-1">: ........................................</td>
                        </tr>
                      </tbody>
                    </table>

                    <div className="pt-2">
                      <h4 className="text-xs sm:text-sm font-bold text-black mb-2">
                        Pilihan Ganda
                      </h4>

                      <div className="border border-black overflow-x-auto">
                        <div className="p-1.5 bg-slate-100 border-b border-black text-xs font-bold">
                          Nama : ............................................................................
                        </div>
                        <table className="w-full text-xs border-collapse">
                          <tbody className="divide-y divide-black">
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((r) => {
                              const cols = [r, r + 10, r + 20, r + 30];
                              return (
                                <tr key={`lj-row-${r}`}>
                                  {cols.map((num, colIdx) => (
                                    <React.Fragment key={`lj-col-${num}`}>
                                      <td className="w-[4%] text-center font-bold bg-slate-50 border-r border-black p-1">
                                        {num}
                                      </td>
                                      <td className="w-[5.25%] text-center border-r border-black p-1">A</td>
                                      <td className="w-[5.25%] text-center border-r border-black p-1">B</td>
                                      <td className="w-[5.25%] text-center border-r border-black p-1">C</td>
                                      <td
                                        className={`w-[5.25%] text-center border-black p-1 ${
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

                    <div className="pt-3">
                      <h4 className="text-xs sm:text-sm font-bold text-black mb-2">
                        Essay
                      </h4>
                      <div className="space-y-2">
                        {Array.from({ length: Math.max(5, generatedData.essayQuestions.length) }).map((_, idx) => (
                          <div key={`essay-box-${idx + 1}`} className="border border-black flex">
                            <div className="w-8 shrink-0 bg-slate-100 border-r border-black text-xs font-bold flex items-center justify-center p-2">
                              {idx + 1}
                            </div>
                            <div className="flex-1 h-14 p-2 text-[11px] text-slate-500 italic">
                              Tempat menulis jawaban uraian nomor {idx + 1}...
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Sticky Bottom Action Bar */}
      <footer className="sticky bottom-0 w-full shrink-0 bg-white/95 backdrop-blur-xs border-t border-slate-200 px-4 sm:px-6 lg:px-8 py-3 pb-[max(12px,env(safe-area-inset-bottom))] z-30">
        <div className="max-w-4xl mx-auto w-full flex items-center justify-between gap-3 flex-wrap">
          {step === 'PARAMS' && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="h-11 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => setStep('INPUT_CONTENT')}
                className="h-11 px-5 rounded-xl saga-btn-primary text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <span>Lanjut ke Materi &amp; Kunci</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </>
          )}

          {step === 'INPUT_CONTENT' && (
            <>
              <button
                type="button"
                onClick={() => setStep('PARAMS')}
                className="h-11 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span>Ubah Parameter</span>
              </button>
              <button
                type="button"
                disabled={isGenerating}
                onClick={handleStartGeneration}
                className="h-11 px-5 rounded-xl saga-btn-primary disabled:opacity-50 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Menyusun Soal &amp; Kisi-Kisi...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>
                      {keyAndMatrixMode === 'MANUAL'
                        ? 'Buat Soal (Kunci & Kisi Manual)'
                        : 'Buat Soal & Kunci AI'}
                    </span>
                  </>
                )}
              </button>
            </>
          )}

          {step === 'PREVIEW_AND_ACTION' && (
            <>
              <button
                type="button"
                onClick={() => setStep('INPUT_CONTENT')}
                className="h-11 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Buat Ulang</span>
              </button>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleDownloadPaperDocx}
                  className="h-11 px-3.5 rounded-xl bg-white hover:bg-slate-50 text-[#0F172A] border border-slate-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  title="Download File Word (.doc) Naskah Soal 2 Kolom"
                >
                  <Download className="w-3.5 h-3.5 text-[#0D5C46]" />
                  <span>Word Soal (2 Kolom)</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadKeyAndKisiKisiDocx}
                  className="h-11 px-3.5 rounded-xl bg-white hover:bg-slate-50 text-[#0F172A] border border-slate-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  title="Download File Word (.doc) Kunci & Kisi-Kisi"
                >
                  <Download className="w-3.5 h-3.5 text-[#0D5C46]" />
                  <span>Word Kunci &amp; Kisi-Kisi</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveAndOpenCorrection}
                  disabled={isSavingToCorrection}
                  className="h-11 px-5 rounded-xl saga-btn-primary disabled:opacity-50 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  {isSavingToCorrection ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Menyimpan ke Koreksi...</span>
                    </>
                  ) : (
                    <>
                      <CheckCheck className="w-4 h-4 text-emerald-200 shrink-0" />
                      <span>Simpan &amp; Buka di Koreksi Soal</span>
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </footer>
    </div>,
    document.body
  );
};
