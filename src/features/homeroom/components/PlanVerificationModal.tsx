import React, { useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import type { HomeroomStudentItem, VerifyPlanDTO } from '../../../types/homeroom.types';
import { Button } from '../../../components/ui/Button';

interface PlanVerificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: HomeroomStudentItem | null;
  mode: 'verified' | 'needs_revision';
  onConfirm: (dto: VerifyPlanDTO) => Promise<void>;
}

export const PlanVerificationModal: React.FC<PlanVerificationModalProps> = ({
  isOpen,
  onClose,
  student,
  mode,
  onConfirm,
}) => {
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen || !student || !student.plan?.id) return null;

  const isApproveMode = mode === 'verified';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!isApproveMode && (!notes || !notes.trim())) {
      setErrorMessage('Catatan perbaikan wajib diisi agar siswa dan orang tua memahami revisi yang diminta.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onConfirm({
        plan_id: student.plan.id!,
        decision: mode,
        notes: notes.trim() || undefined,
      });
      setNotes('');
      onClose();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Gagal menyimpan keputusan verifikasi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-80 flex flex-col md:items-center md:justify-center md:p-4 bg-slate-900/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby="verify-modal-title"
    >
      <div className="bg-white w-full h-dvh md:h-auto md:max-h-[90dvh] md:max-w-lg rounded-none md:rounded-2xl shadow-2xl overflow-hidden border-0 md:border md:border-slate-200 flex flex-col">
        {/* Sticky Header */}
        <header className={`px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] border-b shrink-0 flex items-center justify-between gap-2.5 ${isApproveMode ? 'bg-emerald-50/70 border-emerald-100' : 'bg-amber-50/70 border-amber-100'}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="w-11 h-11 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5 md:hidden" />
              <X className="w-5 h-5 hidden md:block" />
            </button>
            <div className="min-w-0">
              <h3 id="verify-modal-title" className="text-sm sm:text-base font-bold text-slate-900 tracking-tight truncate">
                {isApproveMode ? 'Verifikasi & Setujui Rencana' : 'Minta Perbaikan / Revisi'}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5 truncate">
                {student.fullName} ({student.className})
              </p>
            </div>
          </div>
        </header>

        {/* Scrollable Content & Form */}
        <form id="verify-plan-form" onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 leading-relaxed">
              ⚠️ {errorMessage}
            </div>
          )}

          {isApproveMode ? (
            <div className="text-sm text-slate-700 space-y-2 leading-relaxed bg-slate-50 p-4 rounded-xl border border-slate-200">
              <p className="font-bold text-slate-900">
                Pilihan Sekolah: {student.plan.firstChoice?.schoolName || '-'} ({student.plan.continuationType})
              </p>
              <p>
                Dengan menyetujui, Anda menyatakan bahwa rencana pendidikan lanjutan siswa telah sesuai dengan kriteria dan telah mendapatkan restu orang tua.
              </p>
            </div>
          ) : (
            <div>
              <label htmlFor="revision-notes" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Catatan Revisi untuk Siswa / Orang Tua <span className="text-rose-500">*</span>
              </label>
              <textarea
                id="revision-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contoh: Lampirkan Surat Pernyataan Orang Tua terbaru atau lengkapi pilihan sekolah cadangan."
                rows={4}
                className="w-full text-base sm:text-sm p-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all placeholder:text-slate-400"
                required
              />
              <p className="text-xs text-slate-600 mt-1.5">
                Catatan ini akan tersimpan di riwayat audit dan tampil pada notifikasi siswa.
              </p>
            </div>
          )}
        </form>

        {/* Sticky Action Bar */}
        <footer className="px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))] bg-white border-t border-slate-200 flex gap-2.5 shrink-0">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={isSubmitting}
            className="flex-1 text-xs sm:text-sm min-h-12 rounded-xl"
          >
            Batal
          </Button>
          <Button
            type="submit"
            form="verify-plan-form"
            disabled={isSubmitting}
            className={`flex-1 text-xs sm:text-sm min-h-12 rounded-xl text-white font-bold transition-all ${
              isApproveMode
                ? 'bg-[#0D5C46] hover:bg-[#094736]'
                : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            {isSubmitting
              ? 'Menyimpan...'
              : isApproveMode
              ? 'Ya, Setujui Rencana'
              : 'Kirim Catatan Revisi'}
          </Button>
        </footer>
      </div>
    </div>
  );
};
