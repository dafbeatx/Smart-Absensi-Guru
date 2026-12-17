import React, { useState } from 'react';
import { Calendar, Check, ChevronRight, FileText, Paperclip, X } from 'lucide-react';
import type { LeaveRequest, UserProfile } from '../../../types/database.types';
import {
  formatLeaveDateRange,
  formatLeaveTypeLabel,
  getLeaveTypeBadgeClass,
  resolveLeaveTeacherDisplay,
} from '../../leave/utils/leave-display.utils';
import { LeaveDecisionSheet } from '../../leave/components/LeaveDecisionSheet';

export interface KepsekPendingLeaveSpotlightProps {
  pendingRequests: LeaveRequest[];
  teachers: UserProfile[];
  onRefreshLeaves: () => void;
  onOpenAllApprovals: () => void;
}

export const KepsekPendingLeaveSpotlight: React.FC<KepsekPendingLeaveSpotlightProps> = ({
  pendingRequests,
  teachers,
  onRefreshLeaves,
  onOpenAllApprovals,
}) => {
  const [selectedRequest, setSelectedRequest] = useState<LeaveRequest | null>(null);
  const [actionType, setActionType] = useState<'APPROVE' | 'REJECT' | null>(null);

  if (!pendingRequests || pendingRequests.length === 0) {
    return null;
  }

  const visibleRequests = pendingRequests.slice(0, 2);
  const remainingCount = Math.max(0, pendingRequests.length - visibleRequests.length);

  return (
    <>
      <section
        aria-label="Pengajuan Izin Guru Menunggu Keputusan"
        className="bg-amber-50/80 border border-amber-300 rounded-2xl p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-[#0F172A]">
              Izin Guru Masuk ({pendingRequests.length})
            </h3>
            <p className="text-xs text-amber-900 font-medium mt-0.5">
              Sentuh tombol hijau untuk menyetujui atau merah untuk menolak.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAllApprovals}
            className="min-h-11 px-3 rounded-xl bg-white border border-amber-300 text-xs font-bold text-amber-950 hover:bg-amber-100/70 inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
          >
            <span>Semua</span>
            <ChevronRight className="w-4 h-4 shrink-0" />
          </button>
        </div>

        <div className="space-y-3">
          {visibleRequests.map((req) => {
            const teacher = resolveLeaveTeacherDisplay(req, teachers);
            const initial = (teacher.name || 'G').trim().charAt(0).toUpperCase();

            return (
              <div
                key={req.id}
                className="bg-white rounded-xl p-3.5 border border-amber-200/90 space-y-3"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {teacher.avatarUrl ? (
                      <img
                        src={teacher.avatarUrl}
                        alt={teacher.name}
                        className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-[#0D5C46]/10 text-[#0D5C46] font-bold text-sm flex items-center justify-center shrink-0">
                        {initial}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0F172A] truncate">{teacher.name}</p>
                      <div className="flex items-center gap-1.5 text-xs text-slate-600 mt-0.5 flex-wrap">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="tabular-nums font-medium">
                          {formatLeaveDateRange(req.start_date, req.end_date)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <span
                    className={`px-2.5 py-1 rounded-lg border text-xs font-bold shrink-0 ${getLeaveTypeBadgeClass(
                      req.leave_type
                    )}`}
                  >
                    {formatLeaveTypeLabel(req.leave_type)}
                  </span>
                </div>

                <p className="text-sm text-slate-800 bg-slate-50 border border-slate-200/80 rounded-xl p-3 leading-relaxed">
                  &ldquo;{req.reason}&rdquo;
                </p>

                {req.duty_teacher_notes && (
                  <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2">
                    <FileText className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">Tugas Guru Piket: </span>
                      <span>{req.duty_teacher_notes}</span>
                    </div>
                  </div>
                )}

                {req.attachment_url && (
                  <a
                    href={req.attachment_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0D5C46] hover:underline py-1"
                  >
                    <Paperclip className="w-3.5 h-3.5 shrink-0" />
                    <span>Lihat Surat / Foto Bukti</span>
                  </a>
                )}

                <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRequest(req);
                      setActionType('APPROVE');
                    }}
                    className="min-h-12 px-3 rounded-xl bg-[#0D5C46] hover:bg-[#094736] text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Check className="w-4 h-4 shrink-0" />
                    <span>Setujui</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRequest(req);
                      setActionType('REJECT');
                    }}
                    className="min-h-12 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <X className="w-4 h-4 shrink-0" />
                    <span>Tolak</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {remainingCount > 0 && (
          <button
            type="button"
            onClick={onOpenAllApprovals}
            className="w-full min-h-11 px-3 rounded-xl bg-white border border-amber-300 text-xs sm:text-sm font-bold text-amber-950 hover:bg-amber-100/60 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <span>Lihat {remainingCount} Pengajuan Izin Lainnya</span>
            <ChevronRight className="w-4 h-4 shrink-0" />
          </button>
        )}
      </section>

      <LeaveDecisionSheet
        request={selectedRequest}
        actionType={actionType}
        teachers={teachers}
        onClose={() => {
          setSelectedRequest(null);
          setActionType(null);
        }}
        onSuccess={() => {
          onRefreshLeaves();
        }}
      />
    </>
  );
};