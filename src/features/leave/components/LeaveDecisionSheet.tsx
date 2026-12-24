import React, { useEffect, useState } from 'react';
import { AlertCircle, Calendar, Check, FileText, Paperclip, X } from 'lucide-react';
import { useBackHandler, BACK_PRIORITIES } from '../../../hooks/useBackNavigation';
import { ApprovalEngine } from '../../../services/approval-engine.service';
import { LeaveRepository } from '../../../repositories/LeaveRepository';
import { useAuthStore } from '../../../store/useAuthStore';
import { useToastStore } from '../../../store/useToastStore';
import type { LeaveRequest, UserProfile } from '../../../types/database.types';
import {
  QUICK_APPROVE_NOTES,
  QUICK_REJECT_REASONS,
  formatLeaveDateRange,
  formatLeaveTypeLabel,
  getLeaveTypeBadgeClass,
  resolveLeaveTeacherDisplay,
} from '../utils/leave-display.utils';

export interface LeaveDecisionSheetProps {
  request: LeaveRequest | null;
  actionType: 'APPROVE' | 'REJECT' | null;
  teachers?: UserProfile[];
  onClose: () => void;
  onSuccess?: (updatedRequest: LeaveRequest) => void;
}

export const LeaveDecisionSheet: React.FC<LeaveDecisionSheetProps> = ({
  request,
  actionType,
  teachers = [],
  onClose,
  onSuccess,
}) => {
  const { user, token } = useAuthStore();
  const { showToast } = useToastStore();

  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lazyAttachmentUrl, setLazyAttachmentUrl] = useState<string | null>(null);

  const isOpen = Boolean(request && actionType);

  useEffect(() => {
    let active = true;
    if (isOpen) {
      setNotes('');
      setErrorMessage(null);
      setIsSubmitting(false);
      setLazyAttachmentUrl(request?.attachment_url || null);
      if (request?.id && !request.attachment_url) {
        import('../../../providers/provider-factory')
          .then(({ ProviderFactory }) => ProviderFactory.getProvider().getLeaveAttachment?.(request.id, token || undefined))
          .then((resolved) => {
            if (active && resolved) setLazyAttachmentUrl(resolved);
          })
          .catch(() => {});
      }
    } else {
      setLazyAttachmentUrl(null);
    }
    return () => {
      active = false;
    };
  }, [isOpen, request?.id, request?.attachment_url, actionType, token]);

  useBackHandler({
    id: 'leave_decision_sheet',
    isOpen,
    priority: BACK_PRIORITIES.MODAL,
    title: actionType === 'APPROVE' ? 'Konfirmasi Setujui Izin' : 'Konfirmasi Tolak Izin',
    onBack: () => {
      if (!isSubmitting) onClose();
    },
  });

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen || !request || !actionType) return null;

  const teacherInfo = resolveLeaveTeacherDisplay(request, teachers);
  const isApprove = actionType === 'APPROVE';
  const quickPresets = isApprove ? QUICK_APPROVE_NOTES : QUICK_REJECT_REASONS;

  const handleConfirm = async () => {
    setErrorMessage(null);
    const actorRole = user?.role || 'KEPSEK';
    const transitionResult = ApprovalEngine.executeStateTransition(
      request,
      actionType,
      actorRole,
      notes
    );

    if (!transitionResult.success && transitionResult.error) {
      setErrorMessage(
        isApprove
          ? transitionResult.error.message
          : 'Pilih salah satu alasan penolakan di atas atau ketik minimal 5 huruf.'
      );
      return;
    }

    setIsSubmitting(true);
    const newStatus = isApprove ? 'APPROVED' : 'REJECTED';

    try {
      await LeaveRepository.approveLeave(
        request.id,
        newStatus,
        notes.trim(),
        token || 'MOCK_TOKEN'
      );

      const updated: LeaveRequest = {
        ...request,
        approval_status: newStatus,
        status: newStatus,
        approval_notes: notes.trim() || request.approval_notes,
        approved_by: user?.full_name || 'Kepala Sekolah',
      };

      showToast(
        'success',
        isApprove ? 'Izin Guru Disetujui' : 'Izin Guru Ditolak',
        `Keputusan untuk ${teacherInfo.name} sudah tersimpan.`
      );

      setIsSubmitting(false);
      onClose();
      onSuccess?.(updated);
    } catch (err: unknown) {
      setIsSubmitting(false);
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan keputusan. Silakan coba lagi.';
      setErrorMessage(msg);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 md:p-4 md:backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leave-decision-title"
    >
      <div
        className="w-full h-dvh md:h-auto md:max-h-[90dvh] md:max-w-lg bg-white md:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="h-14 sm:h-16 px-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 pt-[env(safe-area-inset-top)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                isApprove ? 'bg-[#0D5C46]' : 'bg-[#DC2626]'
              }`}
              aria-hidden="true"
            />
            <h3 id="leave-decision-title" className="text-base font-bold text-[#0F172A] truncate">
              {isApprove ? 'Setujui Izin Guru' : 'Tolak Pengajuan Izin'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Tutup"
            className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm font-semibold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500">Nama Guru</p>
                <p className="text-base font-bold text-[#0F172A] leading-snug">
                  {teacherInfo.name}
                </p>
                {teacherInfo.nppLabel && (
                  <p className="text-xs text-slate-500 font-medium tabular-nums">
                    {teacherInfo.nppLabel}
                  </p>
                )}
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg border text-xs font-bold shrink-0 ${getLeaveTypeBadgeClass(
                  request.leave_type
                )}`}
              >
                {formatLeaveTypeLabel(request.leave_type)}
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-700">
              <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="tabular-nums">
                Tanggal: {formatLeaveDateRange(request.start_date, request.end_date)}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-white border border-slate-200/80 text-sm text-slate-800 leading-relaxed">
              &ldquo;{request.reason}&rdquo;
            </div>

            {request.duty_teacher_notes && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-950 space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wide text-amber-800 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span>Titipan Tugas Kelas (Guru Piket)</span>
                </p>
                <p className="font-medium leading-relaxed">{request.duty_teacher_notes}</p>
              </div>
            )}

            {(request.attachment_url || lazyAttachmentUrl) && (
              <a
                href={request.attachment_url || lazyAttachmentUrl || '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#0D5C46] hover:bg-emerald-50 transition-colors min-h-11"
              >
                <Paperclip className="w-4 h-4 shrink-0" />
                <span>Lihat Surat / Foto Bukti</span>
              </a>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-700">
              {isApprove
                ? 'Pilih Catatan Cepat (Opsional — cukup sentuh salah satu):'
                : 'Pilih Alasan Penolakan Cepat (Cukup sentuh salah satu):'}
            </p>
            <div className="flex flex-wrap gap-2">
              {quickPresets.map((preset) => {
                const isSelected = notes.trim() === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setNotes(preset);
                      setErrorMessage(null);
                    }}
                    className={`text-left px-3 py-2 rounded-xl border text-xs font-semibold min-h-11 transition-colors cursor-pointer ${
                      isSelected
                        ? isApprove
                          ? 'bg-emerald-50 border-[#0D5C46] text-[#0D5C46]'
                          : 'bg-rose-50 border-rose-500 text-rose-800'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="leave-decision-notes" className="block text-xs font-bold text-slate-700">
              {isApprove
                ? 'Pesan Tambahan untuk Guru (Boleh dikosongkan)'
                : 'Alasan Penolakan (Wajib dipilih di atas atau ditulis singkat)'}
            </label>
            <textarea
              id="leave-decision-notes"
              rows={3}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder={
                isApprove
                  ? 'Contoh: Hati-hati di jalan / semoga lekas sembuh...'
                  : 'Sentuh salah satu alasan cepat di atas atau tulis alasan di sini...'
              }
              className="w-full bg-white border border-slate-300 rounded-xl p-3 text-base sm:text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]/30 focus:border-[#0D5C46]"
            />
          </div>
        </div>

        <footer className="px-4 py-3 bg-white border-t border-slate-200 flex items-center gap-2.5 shrink-0 pb-[max(12px,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="flex-1 min-h-12 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isSubmitting}
            className={`flex-1 min-h-12 px-4 rounded-xl text-white text-sm font-bold transition-colors cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-60 ${
              isApprove
                ? 'bg-[#0D5C46] hover:bg-[#094736]'
                : 'bg-[#DC2626] hover:bg-rose-700'
            }`}
          >
            {isSubmitting ? (
              <span>Menyimpan...</span>
            ) : isApprove ? (
              <>
                <Check className="w-4 h-4 shrink-0" />
                <span>Ya, Setujui</span>
              </>
            ) : (
              <>
                <X className="w-4 h-4 shrink-0" />
                <span>Ya, Tolak</span>
              </>
            )}
          </button>
        </footer>
      </div>
    </div>
  );
};