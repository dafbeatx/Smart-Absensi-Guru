import React, { useState, useMemo, useCallback } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  Paperclip,
  RefreshCw,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { EmptyState } from '../../../components/ui/EmptyState';
import type { LeaveRequest, UserProfile } from '../../../types/database.types';
import {
  formatLeaveDateRange,
  formatLeaveTypeLabel,
  getLeaveTypeBadgeClass,
  resolveLeaveTeacherDisplay,
} from '../utils/leave-display.utils';
import { LeaveDecisionSheet } from './LeaveDecisionSheet';

export interface PendingApprovalWidgetProps {
  requests?: LeaveRequest[];
  teachers?: UserProfile[];
  onRefresh?: () => void;
}

type TabType = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL';

const isPendingStatus = (status?: string) =>
  status === 'PENDING' || status === 'SUBMITTED' || status === 'UNDER_REVIEW' || !status;
const isApprovedStatus = (status?: string) => status === 'APPROVED';
const isRejectedStatus = (status?: string) => status === 'REJECTED';

export const PendingApprovalWidget: React.FC<PendingApprovalWidgetProps> = ({
  requests = [],
  teachers = [],
  onRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<TabType>('PENDING');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRequest, setSelectedRequest] = useState<LeaveRequest | null>(null);
  const [actionType, setActionType] = useState<'APPROVE' | 'REJECT' | null>(null);
  const [localRequests, setLocalRequests] = useState<LeaveRequest[]>(requests);

  React.useEffect(() => {
    setLocalRequests(requests);
  }, [requests]);

  const getTeacherInfo = useCallback(
    (req: LeaveRequest) => resolveLeaveTeacherDisplay(req, teachers),
    [teachers]
  );

  const pendingCount = localRequests.filter((r) => isPendingStatus(r.approval_status)).length;
  const approvedCount = localRequests.filter((r) => isApprovedStatus(r.approval_status)).length;
  const rejectedCount = localRequests.filter((r) => isRejectedStatus(r.approval_status)).length;
  const totalCount = localRequests.length;

  const filteredRequests = useMemo(() => {
    return localRequests.filter((req) => {
      if (activeTab === 'PENDING' && !isPendingStatus(req.approval_status)) return false;
      if (activeTab === 'APPROVED' && !isApprovedStatus(req.approval_status)) return false;
      if (activeTab === 'REJECTED' && !isRejectedStatus(req.approval_status)) return false;

      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const teacher = getTeacherInfo(req);
        const typeLabel = formatLeaveTypeLabel(req.leave_type).toLowerCase();
        const matchName = teacher.name.toLowerCase().includes(query);
        const matchType =
          req.leave_type.toLowerCase().includes(query) || typeLabel.includes(query);
        const matchReason = req.reason.toLowerCase().includes(query);
        return matchName || matchType || matchReason;
      }
      return true;
    });
  }, [localRequests, activeTab, searchQuery, getTeacherInfo]);

  const handleOpenAction = (req: LeaveRequest, action: 'APPROVE' | 'REJECT') => {
    setSelectedRequest(req);
    setActionType(action);
  };

  const handleDecisionSuccess = (updated: LeaveRequest) => {
    setLocalRequests((prev) =>
      prev.map((r) => (r.id === updated.id ? { ...r, ...updated } : r))
    );
    onRefresh?.();
  };

  return (
    <>
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 space-y-4">
        {/* Filter Tabs — Ramah Jempol & Bahasa Jelas */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-100 p-1 rounded-2xl border border-slate-200/80 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('PENDING')}
            className={`min-h-11 px-2.5 rounded-xl font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === 'PENDING'
                ? 'bg-amber-600 text-white'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>Menunggu</span>
            <span
              className={`px-1.5 py-0.5 text-[11px] rounded-full font-bold tabular-nums ${
                activeTab === 'PENDING' ? 'bg-amber-800 text-white' : 'bg-amber-100 text-amber-900'
              }`}
            >
              {pendingCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('APPROVED')}
            className={`min-h-11 px-2.5 rounded-xl font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === 'APPROVED'
                ? 'bg-[#0D5C46] text-white'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Disetujui</span>
            <span
              className={`px-1.5 py-0.5 text-[11px] rounded-full font-bold tabular-nums ${
                activeTab === 'APPROVED' ? 'bg-[#094736] text-white' : 'bg-emerald-100 text-emerald-900'
              }`}
            >
              {approvedCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('REJECTED')}
            className={`min-h-11 px-2.5 rounded-xl font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === 'REJECTED'
                ? 'bg-rose-600 text-white'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            <XCircle className="w-3.5 h-3.5 shrink-0" />
            <span>Ditolak</span>
            <span
              className={`px-1.5 py-0.5 text-[11px] rounded-full font-bold tabular-nums ${
                activeTab === 'REJECTED' ? 'bg-rose-800 text-white' : 'bg-rose-100 text-rose-900'
              }`}
            >
              {rejectedCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ALL')}
            className={`min-h-11 px-2.5 rounded-xl font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === 'ALL'
                ? 'bg-[#0F172A] text-white'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            <span>Semua</span>
            <span
              className={`px-1.5 py-0.5 text-[11px] rounded-full font-bold tabular-nums ${
                activeTab === 'ALL' ? 'bg-slate-700 text-white' : 'bg-slate-200 text-slate-800'
              }`}
            >
              {totalCount}
            </span>
          </button>
        </div>

        {/* Search Input */}
        {localRequests.length > 0 && (
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama guru atau alasan izin..."
              className="w-full min-h-11 pl-10 pr-10 py-2 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0D5C46]/30 focus:border-[#0D5C46]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus pencarian"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {/* List Pengajuan */}
        {filteredRequests.length === 0 ? (
          <EmptyState
            icon={
              activeTab === 'PENDING' ? (
                <CheckCircle2 className="w-10 h-10 text-[#0D5C46]" />
              ) : (
                <FileText className="w-10 h-10 text-slate-400" />
              )
            }
            title={
              activeTab === 'PENDING'
                ? 'Tidak Ada Izin Menunggu'
                : activeTab === 'APPROVED'
                ? 'Belum Ada Izin Disetujui'
                : activeTab === 'REJECTED'
                ? 'Belum Ada Izin Ditolak'
                : 'Belum Ada Data Pengajuan'
            }
            description={
              activeTab === 'PENDING'
                ? 'Semua pengajuan izin, sakit, dan cuti guru sudah selesai diputuskan.'
                : 'Riwayat keputusan Kepala Sekolah akan tampil otomatis di sini.'
            }
          />
        ) : (
          <div className="space-y-3">
            {filteredRequests.map((req) => {
              const teacher = getTeacherInfo(req);
              const isApproved = isApprovedStatus(req.approval_status);
              const isRejected = isRejectedStatus(req.approval_status);
              const isPending = !isApproved && !isRejected;

              const cardStyle = isApproved
                ? 'bg-emerald-50/40 border-emerald-200'
                : isRejected
                ? 'bg-rose-50/40 border-rose-200'
                : 'bg-amber-50/40 border-amber-200';

              return (
                <div
                  key={req.id}
                  onClick={() => handleOpenAction(req, isPending || isRejected ? 'APPROVE' : 'REJECT')}
                  className={`p-3.5 sm:p-4 rounded-2xl border ${cardStyle} space-y-3 transition-colors cursor-pointer hover:border-[#0D5C46]/50`}
                >
                  <div className="flex items-start justify-between gap-2.5 flex-wrap">
                    <div className="min-w-0">
                      <h4 className="font-bold text-[#0F172A] text-sm sm:text-base leading-snug">
                        {teacher.name}
                      </h4>
                      {teacher.nppLabel && (
                        <p className="text-xs text-slate-500 font-medium tabular-nums">
                          {teacher.nppLabel}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${getLeaveTypeBadgeClass(
                          req.leave_type
                        )}`}
                      >
                        {formatLeaveTypeLabel(req.leave_type)}
                      </span>
                      {isApproved && (
                        <span className="px-2.5 py-1 bg-[#0D5C46] text-white rounded-lg text-xs font-bold inline-flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" />
                          <span>Disetujui</span>
                        </span>
                      )}
                      {isRejected && (
                        <span className="px-2.5 py-1 bg-[#DC2626] text-white rounded-lg text-xs font-bold inline-flex items-center gap-1">
                          <X className="w-3.5 h-3.5" />
                          <span>Ditolak</span>
                        </span>
                      )}
                      {isPending && (
                        <span className="px-2.5 py-1 bg-amber-600 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Menunggu</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-slate-800 bg-white p-3 rounded-xl border border-slate-200/80 leading-relaxed">
                    &ldquo;{req.reason}&rdquo;
                  </p>

                  {req.duty_teacher_notes && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-0.5">
                      <span className="font-bold uppercase tracking-wide text-amber-800 block">
                        Tugas untuk Guru Piket:
                      </span>
                      <p className="font-medium leading-relaxed">{req.duty_teacher_notes}</p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 font-medium">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <strong className="text-[#0F172A]">
                        {formatLeaveDateRange(req.start_date, req.end_date)}
                      </strong>
                    </span>
                    {req.attachment_url && (
                      <a
                        href={req.attachment_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-[#0D5C46] font-bold hover:underline cursor-pointer"
                      >
                        <Paperclip className="w-3.5 h-3.5 shrink-0" />
                        <span>Lihat Surat / Bukti</span>
                      </a>
                    )}
                  </div>

                  {req.approval_notes && (
                    <div
                      className={`p-3 rounded-xl text-xs font-semibold border ${
                        isApproved
                          ? 'bg-emerald-50 text-emerald-950 border-emerald-200'
                          : 'bg-rose-50 text-rose-950 border-rose-200'
                      }`}
                    >
                      <span className="font-bold block text-[11px] uppercase opacity-80">
                        {isApproved ? 'Catatan Kepala Sekolah:' : 'Alasan Penolakan:'}
                      </span>
                      <span>{req.approval_notes}</span>
                    </div>
                  )}

                  {/* Actions Bar — Besar & Ramah Jempol */}
                  <div className="pt-1 flex items-center gap-2.5">
                    {isPending ? (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenAction(req, 'APPROVE');
                          }}
                          className="flex-1 min-h-12 px-4 bg-[#0D5C46] hover:bg-[#094736] text-white rounded-xl text-sm font-bold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                        >
                          <Check className="w-4 h-4 shrink-0" />
                          <span>Setujui</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenAction(req, 'REJECT');
                          }}
                          className="flex-1 min-h-12 px-4 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-xl text-sm font-bold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                        >
                          <X className="w-4 h-4 shrink-0" />
                          <span>Tolak</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenAction(req, isApproved ? 'REJECT' : 'APPROVE');
                        }}
                        className="min-h-11 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                        <span>Ubah Keputusan</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <LeaveDecisionSheet
        request={selectedRequest}
        actionType={actionType}
        teachers={teachers}
        onClose={() => {
          setSelectedRequest(null);
          setActionType(null);
        }}
        onSuccess={handleDecisionSuccess}
      />
    </>
  );
};