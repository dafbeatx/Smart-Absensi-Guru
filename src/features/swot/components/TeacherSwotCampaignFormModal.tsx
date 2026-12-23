import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { BACK_PRIORITIES, useBackHandler } from '../../../hooks/useBackNavigation';
import type {
  SaveSwotCampaignDTO,
  SwotCampaignStatus,
  SwotCampaignSummary,
  SwotIdentityPolicy,
  SwotTargetAudience,
} from '../../../types/teacher-swot.types';
import {
  SWOT_AUDIENCE_LABELS,
  SWOT_IDENTITY_POLICY_LABELS,
} from '../../../types/teacher-swot.types';
import { getTodayDateInJakarta } from '../../../utils/time.utils';

export interface TeacherSwotCampaignFormModalProps {
  initialCampaign?: SwotCampaignSummary | null;
  onSave: (dto: SaveSwotCampaignDTO) => Promise<void>;
  onClose: () => void;
}

export const TeacherSwotCampaignFormModal: React.FC<TeacherSwotCampaignFormModalProps> = ({
  initialCampaign,
  onSave,
  onClose,
}) => {
  const [title, setTitle] = useState(
    initialCampaign?.title || 'Evaluasi Analisis SWOT Sekolah & Mutu KBM'
  );
  const [description, setDescription] = useState(
    initialCampaign?.description ||
      'Mohon partisipasi Bapak/Ibu guru untuk menyampaikan kekuatan, kendala, peluang, serta tantangan sekolah secara objektif.'
  );
  const [academicYear, setAcademicYear] = useState(initialCampaign?.academicYear || '2026/2027');
  const [semester, setSemester] = useState(initialCampaign?.semester || 'Ganjil');
  const [targetAudience, setTargetAudience] = useState<SwotTargetAudience>(
    initialCampaign?.targetAudience || 'ALL'
  );
  const [identityPolicy, setIdentityPolicy] = useState<SwotIdentityPolicy>(
    initialCampaign?.identityPolicy || 'CHOICE'
  );
  const [status, setStatus] = useState<SwotCampaignStatus>(initialCampaign?.status || 'ACTIVE');
  const [startDate, setStartDate] = useState(
    initialCampaign?.startDate || getTodayDateInJakarta()
  );
  const [endDate, setEndDate] = useState(initialCampaign?.endDate || '');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Judul siklus survei SWOT wajib diisi.');
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      await onSave({
        id: initialCampaign?.id,
        title: title.trim(),
        description: description.trim(),
        academicYear: academicYear.trim(),
        semester,
        targetAudience,
        identityPolicy,
        status,
        startDate,
        endDate: endDate || null,
      });
    } catch (err: any) {
      setError(err?.message || 'Gagal menyimpan siklus survei SWOT.');
    } finally {
      setIsSaving(false);
    }
  };

  useBackHandler({
    id: 'teacher-swot-campaign-form-back',
    isOpen: true,
    priority: BACK_PRIORITIES.MODAL + 10,
    title: initialCampaign ? 'Sunting Survei SWOT' : 'Buat Survei SWOT',
    onBack: () => {
      onClose();
      return true;
    },
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const formContent = (
    <form
      onSubmit={handleSubmit}
      className="fixed inset-0 z-80 w-full h-dvh bg-[#F4F6F8] flex flex-col overflow-hidden"
    >
      <header className="min-h-13 px-3 sm:px-5 py-2 border-b border-slate-200 flex items-center gap-2.5 shrink-0 sticky top-0 bg-white z-20 pt-[max(8px,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Kembali ke Daftar Survei"
          className="min-h-10 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 inline-flex items-center gap-1.5 text-sm font-semibold cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali</span>
        </button>
        <h1 className="text-base sm:text-lg font-semibold text-slate-900 leading-snug">
          {initialCampaign ? 'Sunting Survei SWOT' : 'Buat Survei SWOT'}
        </h1>
      </header>

      <main className="flex-1 overflow-y-auto px-3 sm:px-5 py-3.5 sm:py-5">
        <div className="w-full max-w-xl mx-auto bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200 space-y-3.5">
          {error && (
            <p className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium leading-relaxed">
              {error}
            </p>
          )}

          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-slate-800 block">
              Judul atau Tema Survei <span className="text-rose-600">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full min-h-11 px-3 rounded-xl bg-white border border-slate-300 text-base sm:text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-slate-800 block">
              Penjelasan Singkat ke Guru
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full p-3 rounded-xl bg-white border border-slate-300 text-base sm:text-sm text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-slate-800 block">Tahun Ajaran</label>
              <input
                type="text"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl bg-white border border-slate-300 text-base sm:text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-slate-800 block">Semester</label>
              <select
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl bg-white border border-slate-300 text-base sm:text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-slate-800 block">Target Responden</label>
              <select
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value as SwotTargetAudience)}
                className="w-full min-h-11 px-3 rounded-xl bg-white border border-slate-300 text-base sm:text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
              >
                {(Object.keys(SWOT_AUDIENCE_LABELS) as SwotTargetAudience[]).map((k) => (
                  <option key={k} value={k}>
                    {SWOT_AUDIENCE_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-slate-800 block">Pilihan Identitas</label>
              <select
                value={identityPolicy}
                onChange={(e) => setIdentityPolicy(e.target.value as SwotIdentityPolicy)}
                className="w-full min-h-11 px-3 rounded-xl bg-white border border-slate-300 text-base sm:text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
              >
                {(Object.keys(SWOT_IDENTITY_POLICY_LABELS) as SwotIdentityPolicy[]).map((k) => (
                  <option key={k} value={k}>
                    {SWOT_IDENTITY_POLICY_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-slate-800 block">Tanggal Mulai</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-h-11 px-3 rounded-xl bg-white border border-slate-300 text-base sm:text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-slate-800 block">Status Siklus</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as SwotCampaignStatus)}
                className="w-full min-h-11 px-3 rounded-xl bg-white border border-slate-300 text-base sm:text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
              >
                <option value="ACTIVE">Aktif (Terbuka Diisi Guru)</option>
                <option value="DRAFT">Draf (Belum Dibuka)</option>
                <option value="CLOSED">Ditutup (Hanya Baca Hasil)</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-semibold text-slate-800 block">
              Batas Akhir Pengisian (Opsional)
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full min-h-11 px-3 rounded-xl bg-white border border-slate-300 text-base sm:text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
            />
          </div>
        </div>
      </main>

      <footer className="sticky bottom-0 z-20 shrink-0 bg-white border-t border-slate-200 px-3 sm:px-5 py-2.5 pb-[max(10px,env(safe-area-inset-bottom))]">
        <div className="w-full max-w-xl mx-auto">
          <button
            type="submit"
            disabled={isSaving}
            className="w-full min-h-11 px-4 rounded-xl bg-[#0D5C46] hover:bg-[#094333] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{isSaving ? 'Menyimpan...' : 'Simpan Survei SWOT Guru'}</span>
          </button>
        </div>
      </footer>
    </form>
  );

  if (typeof document !== 'undefined') {
    return createPortal(formContent, document.body);
  }

  return formContent;
};
