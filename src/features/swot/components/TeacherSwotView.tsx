import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  BarChart3,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { UserProfile } from '../../../types/database.types';
import type {
  SaveSwotCampaignDTO,
  SubmitSwotResponseDTO,
  SwotCampaignDetailPayload,
  SwotCampaignSummary,
} from '../../../types/teacher-swot.types';
import {
  isSwotCampaignManagerRole,
  isSwotPrivilegedViewerRole,
} from '../../../types/teacher-swot.types';
import {
  SWOT_UPDATED_EVENT,
  TeacherSwotRepository,
} from '../../../repositories/TeacherSwotRepository';
import { TeacherSwotAIService } from '../../../services/teacher-swot-ai.service';
import { ProviderFactory } from '../../../providers/provider-factory';
import { useAuthStore } from '../../../store/useAuthStore';
import { useToastStore } from '../../../store/useToastStore';
import { BACK_PRIORITIES, useBackHandler } from '../../../hooks/useBackNavigation';
import { formatMeetingDateWib } from '../../../utils/meeting-minutes-draft.utils';
import { openTeacherSwotPrintWindow } from '../../../utils/teacher-swot-print.utils';
import { TeacherSwotFormModal } from './TeacherSwotFormModal';
import { TeacherSwotResultsView } from './TeacherSwotResultsView';
import { TeacherSwotCampaignFormModal } from './TeacherSwotCampaignFormModal';

export interface TeacherSwotViewProps {
  currentUser?: UserProfile | null;
  onBack: () => void;
}

export const TeacherSwotView: React.FC<TeacherSwotViewProps> = ({
  currentUser,
  onBack,
}) => {
  const { showToast } = useToastStore();
  const authToken = useAuthStore((s) => s.token) || undefined;
  const canManageCampaigns = isSwotCampaignManagerRole(currentUser?.role);
  const canGenerateAi = isSwotPrivilegedViewerRole(currentUser?.role);

  const [campaigns, setCampaigns] = useState<SwotCampaignSummary[]>([]);
  const [teachers, setTeachers] = useState<UserProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeFormCampaign, setActiveFormCampaign] = useState<SwotCampaignSummary | null>(null);
  const [activeResults, setActiveResults] = useState<SwotCampaignDetailPayload | null>(null);
  const [loadingResultsCampaign, setLoadingResultsCampaign] =
    useState<SwotCampaignSummary | null>(null);
  const resultsReqSeqRef = useRef(0);
  const [campaignFormOpen, setCampaignFormOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<SwotCampaignSummary | null>(null);
  const [confirmDeleteCampaign, setConfirmDeleteCampaign] =
    useState<SwotCampaignSummary | null>(null);
  const [isSynthesizingAi, setIsSynthesizingAi] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : true
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    mq.addListener(sync);
    return () => mq.removeListener(sync);
  }, []);

  useEffect(() => {
    if (!isMobileViewport || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isMobileViewport]);

  const loadCampaigns = useCallback(
    async (silent = false) => {
      if (!silent) setIsLoading(true);
      try {
        const list = await TeacherSwotRepository.getCampaigns(authToken);
        setCampaigns(list);
      } catch (err: any) {
        if (!silent) {
          showToast(
            'error',
            'Gagal Memuat SWOT',
            err?.message || 'Tidak dapat memuat daftar survei SWOT saat ini.'
          );
        }
      } finally {
        if (!silent) setIsLoading(false);
      }
    },
    [authToken, showToast]
  );

  useEffect(() => {
    void loadCampaigns(false);

    if (authToken && canManageCampaigns) {
      void ProviderFactory.getProvider()
        .getAllUsers(authToken)
        .then((users) => {
          if (Array.isArray(users)) {
            setTeachers(users.filter((u) => u.is_active !== false));
          }
        })
        .catch(() => {});
    }

    const onUpdated = () => {
      void loadCampaigns(true);
    };
    window.addEventListener(SWOT_UPDATED_EVENT, onUpdated);
    return () => {
      window.removeEventListener(SWOT_UPDATED_EVENT, onUpdated);
    };
  }, [loadCampaigns, authToken, canManageCampaigns]);

  useBackHandler({
    id: 'teacher-swot-confirm-delete-back',
    isOpen: Boolean(confirmDeleteCampaign),
    priority: BACK_PRIORITIES.MODAL + 20,
    title: 'Konfirmasi Hapus Siklus SWOT',
    onBack: () => {
      setConfirmDeleteCampaign(null);
      return true;
    },
  });

  useBackHandler({
    id: 'teacher-swot-workspace-back',
    isOpen: Boolean(
      activeFormCampaign ||
        campaignFormOpen ||
        activeResults ||
        loadingResultsCampaign
    ),
    priority: BACK_PRIORITIES.MODAL,
    title: 'Analisis SWOT Guru',
    onBack: () => {
      if (activeFormCampaign) {
        setActiveFormCampaign(null);
        return true;
      }
      if (campaignFormOpen) {
        setCampaignFormOpen(false);
        return true;
      }
      if (activeResults || loadingResultsCampaign) {
        resultsReqSeqRef.current += 1;
        setActiveResults(null);
        setLoadingResultsCampaign(null);
        return true;
      }
      return false;
    },
  });

  const handleOpenResults = async (campaignOrId: SwotCampaignSummary | string) => {
    const campaignId = typeof campaignOrId === 'string' ? campaignOrId : campaignOrId.id;
    const summaryObj =
      typeof campaignOrId === 'string'
        ? campaigns.find((c) => c.id === campaignId) || null
        : campaignOrId;

    const reqId = ++resultsReqSeqRef.current;
    setActiveResults(null);
    setLoadingResultsCampaign(
      summaryObj || {
        id: campaignId,
        title: 'Hasil Evaluasi SWOT',
        description: '',
        academicYear: '2026/2027',
        semester: 'Ganjil',
        targetAudience: 'ALL',
        identityPolicy: 'CHOICE',
        status: 'ACTIVE',
        startDate: '',
        participantCount: 0,
        targetTeacherCount: 0,
        hasSubmitted: false,
        hasAiMatrix: false,
        createdBy: '',
        createdByName: '',
        createdAt: '',
        updatedAt: '',
      }
    );

    try {
      const detail = await TeacherSwotRepository.getCampaignDetail(campaignId, authToken);
      if (reqId !== resultsReqSeqRef.current) return;
      if (detail) {
        setActiveResults(detail);
        setLoadingResultsCampaign(null);
      } else {
        setLoadingResultsCampaign(null);
        showToast('info', 'Data Tidak Ditemukan', 'Siklus survei SWOT tersebut tidak ditemukan.');
      }
    } catch (err: any) {
      if (reqId !== resultsReqSeqRef.current) return;
      setLoadingResultsCampaign(null);
      showToast(
        'error',
        'Gagal Memuat Hasil',
        err?.message || 'Tidak dapat membuka hasil analisis SWOT.'
      );
    }
  };

  const handleSubmitSwot = async (dto: SubmitSwotResponseDTO) => {
    await TeacherSwotRepository.submitResponse(dto, authToken);
    setActiveFormCampaign(null);
    await loadCampaigns(true);
    showToast(
      'success',
      'Analisis SWOT Terkirim',
      'Terima kasih. Masukan Anda telah tersimpan dan ikut membentuk strategi sekolah.'
    );
    await handleOpenResults(dto.campaignId);
  };

  const handleSaveCampaign = async (dto: SaveSwotCampaignDTO) => {
    await TeacherSwotRepository.saveCampaign(dto, authToken);
    setCampaignFormOpen(false);
    setEditingCampaign(null);
    await loadCampaigns(true);
    showToast(
      'success',
      'Siklus SWOT Disimpan',
      'Pengaturan survei Analisis SWOT guru berhasil diperbarui.'
    );
  };

  const handleConfirmDeleteCampaign = async () => {
    if (!confirmDeleteCampaign) return;
    const target = confirmDeleteCampaign;
    setConfirmDeleteCampaign(null);
    try {
      await TeacherSwotRepository.saveCampaign(
        {
          id: target.id,
          title: target.title,
          startDate: target.startDate,
          delete: true,
        },
        authToken
      );
      await loadCampaigns(true);
      showToast('info', 'Survei Dihapus', `Siklus "${target.title}" telah dihapus.`);
    } catch (err: any) {
      showToast('error', 'Gagal Menghapus', err?.message || 'Tidak dapat menghapus survei SWOT.');
    }
  };

  const handleSynthesizeAi = async () => {
    if (!activeResults) return;
    setIsSynthesizingAi(true);
    try {
      const result = await TeacherSwotAIService.synthesizeCampaign({
        campaignTitle: activeResults.campaign.title,
        responses: activeResults.responses,
        stats: activeResults.stats,
        token: authToken,
      });
      const savedMatrix = await TeacherSwotRepository.saveAiMatrix(
        activeResults.campaign.id,
        result.matrix,
        authToken
      );
      setActiveResults({
        ...activeResults,
        aiMatrix: savedMatrix,
      });
      if (result.fallbackReason) {
        showToast(
          'info',
          'Matriks Lokal Dibuat',
          'Peladen AI sedang sibuk atau luring; matriks SWOT disusun otomatis dari data lokal.'
        );
      } else {
        showToast(
          'success',
          'Matriks Strategi SWOT Selesai',
          'AI berhasil merangkum seluruh masukan guru menjadi strategi SO, WO, ST, dan WT.'
        );
      }
    } catch (err: any) {
      showToast('error', 'Gagal Menyusun Matriks', err?.message || 'Terjadi kendala saat analisis.');
    } finally {
      setIsSynthesizingAi(false);
    }
  };

  const handlePrintA4 = async () => {
    if (!activeResults) return;
    const teacherPool =
      teachers.length > 0 ? teachers : currentUser ? [currentUser] : undefined;
    const opened = await openTeacherSwotPrintWindow(activeResults, {
      teachers: teacherPool,
      principalName:
        currentUser?.role === 'KEPSEK' ? currentUser.full_name : undefined,
      principalNpp: currentUser?.role === 'KEPSEK' ? currentUser.nip : undefined,
    });
    if (!opened) {
      showToast(
        'info',
        'Jendela Cetak Diblokir',
        'Izinkan pop-up peramban agar pratinjau dokumen PDF A4 dapat dibuka.'
      );
    }
  };

  const listViewContent = (
    <div
      className={
        isMobileViewport
          ? 'fixed inset-0 z-60 w-full h-dvh bg-[#F4FBF7] flex flex-col overflow-hidden text-[#0B291F]'
          : 'w-full flex flex-col bg-transparent text-[#0B291F]'
      }
    >
      {/* Header 1 Baris Rapi & Seimbang */}
      <header className="bg-white border-b border-[#D1E7DD] shrink-0 pt-[env(safe-area-inset-top)] sm:rounded-2xl sm:border sm:max-w-5xl sm:w-full sm:mx-auto sm:mt-5">
        <div className="h-14 px-3.5 sm:px-5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Kembali"
              className="h-10 w-10 rounded-xl bg-[#F4FBF7] hover:bg-[#EEF9F4] border border-[#D1E7DD] text-[#0D5C46] inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <h1 className="text-base sm:text-lg font-semibold text-[#0D5C46] whitespace-nowrap leading-snug">
              Analisis SWOT
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadCampaigns(false)}
              disabled={isLoading}
              aria-label="Segarkan Daftar Survei SWOT"
              className="h-10 w-10 rounded-xl border border-[#D1E7DD] bg-white hover:bg-[#F4FBF7] text-[#0D5C46] inline-flex items-center justify-center cursor-pointer disabled:opacity-60 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 text-[#0D5C46] ${isLoading ? 'animate-spin' : ''}`} />
            </button>

            {canManageCampaigns && (
              <button
                type="button"
                onClick={() => {
                  setEditingCampaign(null);
                  setCampaignFormOpen(true);
                }}
                className="h-10 px-3 sm:px-3.5 rounded-xl bg-[#0D5C46] hover:bg-[#0A4333] text-white text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4 text-[#DEF022] shrink-0" />
                <span className="sm:hidden">Buat</span>
                <span className="hidden sm:inline">Buat Survei</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto px-3.5 sm:px-5 py-4 sm:py-5 sm:overflow-visible">
        <div className="w-full max-w-5xl mx-auto space-y-3.5 pb-12 sm:pb-10">
              {isLoading ? (
                <div className="p-6 text-center bg-white rounded-2xl border border-[#D1E7DD] text-sm text-[#4A7364] font-medium">
                  Memuat daftar survei SWOT...
                </div>
              ) : campaigns.length === 0 ? (
                <div className="p-7 sm:p-10 text-center bg-white rounded-2xl border border-[#D1E7DD] space-y-2.5">
                  <ClipboardCheck className="w-9 h-9 text-[#0D5C46] mx-auto" />
                  <h2 className="text-sm font-semibold text-[#0B291F]">
                    Belum Ada Siklus Survei SWOT
                  </h2>
                  <p className="text-sm text-[#4A7364] max-w-md mx-auto leading-relaxed">
                    {canManageCampaigns
                      ? 'Pemetaan kekuatan, kendala, peluang, dan tantangan sekolah bersama dewan guru. Tekan tombol Buat di kanan atas untuk memulai siklus pertama.'
                      : 'Admin belum membuka siklus survei Analisis SWOT sekolah untuk periode ini.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {campaigns.map((cmp) => {
                    const isClosed = cmp.status === 'CLOSED';
                    const isDraft = cmp.status === 'DRAFT';
                    const statusLabel = isClosed ? 'Selesai' : isDraft ? 'Draf' : 'Aktif';
                    const pct =
                      cmp.targetTeacherCount > 0
                        ? Math.min(
                            100,
                            Math.round((cmp.participantCount / cmp.targetTeacherCount) * 100)
                          )
                        : 0;

                    return (
                      <article
                        key={cmp.id}
                        className="rounded-2xl bg-white border border-[#D1E7DD] p-4 flex flex-col justify-between gap-3.5"
                      >
                        <div className="space-y-3">
                          {/* ZONA 1: BARIS META ATAS + IKON KELOLA HALUS */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold shrink-0 ${
                                  isClosed
                                    ? 'bg-[#F4FBF7] border border-[#D1E7DD] text-[#4A7364]'
                                    : isDraft
                                      ? 'bg-[#F2FBC2] text-[#0B291F]'
                                      : 'bg-[#DEF022] text-[#0B291F]'
                                }`}
                              >
                                {statusLabel}
                              </span>
                              <span className="text-xs text-[#4A7364] font-medium whitespace-nowrap">
                                TA {cmp.academicYear} · {cmp.semester}
                              </span>
                            </div>

                            {canManageCampaigns && (
                              <div className="flex items-center gap-1 shrink-0 -mr-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCampaign(cmp);
                                    setCampaignFormOpen(true);
                                  }}
                                  aria-label={`Sunting ${cmp.title}`}
                                  className="h-9 w-9 rounded-lg text-[#4A7364] hover:text-[#0D5C46] hover:bg-[#F4FBF7] inline-flex items-center justify-center cursor-pointer transition-colors"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCampaign(cmp)}
                                  aria-label={`Hapus ${cmp.title}`}
                                  className="h-9 w-9 rounded-lg text-[#4A7364] hover:text-[#0B291F] hover:bg-[#F2FBC2] inline-flex items-center justify-center cursor-pointer transition-colors"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </div>

                          {/* ZONA 2: JUDUL & PROGRES PARTISIPASI */}
                          <div className="space-y-2.5">
                            <h2 className="text-[15px] sm:text-base font-semibold text-[#0B291F] leading-snug">
                              {cmp.title}
                            </h2>

                            <div className="flex items-center gap-1.5 text-xs text-[#4A7364]">
                              <Calendar className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
                              <span>
                                {formatMeetingDateWib(cmp.startDate)}
                                {cmp.endDate ? ` — ${formatMeetingDateWib(cmp.endDate)}` : ''}
                              </span>
                            </div>

                            <div className="space-y-1.5 pt-0.5">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-medium text-[#4A7364] tabular-nums">
                                  {cmp.participantCount}
                                  {cmp.targetTeacherCount > 0 ? ` / ${cmp.targetTeacherCount}` : ''}{' '}
                                  guru mengisi
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-[#EBF9C5] text-[#0B291F] font-bold tabular-nums">
                                  {pct}%
                                </span>
                              </div>
                              <div className="h-2 w-full rounded-full bg-[#EEF9F4] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[#0D5C46] transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* ZONA 3: BARIS AKSI UTAMA 50:50 LURUS 1 BARIS */}
                        <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-[#D1E7DD]/60">
                          {cmp.hasSubmitted ? (
                            <span className="min-h-11 px-3 rounded-xl bg-[#EEF9F4] border border-[#A3D9C3] text-[#0D5C46] text-sm font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              <span>Sudah Mengisi</span>
                            </span>
                          ) : cmp.status === 'ACTIVE' ? (
                            <button
                              type="button"
                              onClick={() => setActiveFormCampaign(cmp)}
                              className="min-h-11 px-3 rounded-xl bg-[#0D5C46] hover:bg-[#0A4333] text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                            >
                              <ClipboardCheck className="w-4 h-4 text-[#DEF022] shrink-0" />
                              <span>Isi Survei</span>
                            </button>
                          ) : (
                            <span className="min-h-11 px-3 rounded-xl bg-[#F4FBF7] border border-[#D1E7DD] text-[#4A7364] text-sm font-medium inline-flex items-center justify-center whitespace-nowrap">
                              {isDraft ? 'Belum Dibuka' : 'Survei Selesai'}
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => void handleOpenResults(cmp)}
                            className="min-h-11 px-3 rounded-xl bg-[#F4FBF7] hover:bg-[#EEF9F4] border border-[#D1E7DD] text-[#0D5C46] text-sm font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                          >
                            <BarChart3 className="w-4 h-4 shrink-0 text-[#0D5C46]" />
                            <span>Lihat Hasil</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </main>
        </div>
  );

  const confirmDeleteDialog = confirmDeleteCampaign ? (
    <div
      role="dialog"
      aria-modal="true"
      onClick={() => setConfirmDeleteCampaign(null)}
      className="fixed inset-0 z-95 bg-[#0B291F]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-white border border-[#D1E7DD] rounded-t-3xl sm:rounded-2xl p-4 sm:p-5 pb-[max(18px,env(safe-area-inset-bottom))] shadow-2xl space-y-3.5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#F2FBC2] border border-[#A3D9C3] flex items-center justify-center shrink-0">
              <Trash2 className="w-4 h-4 text-[#0B291F]" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#0B291F]">Hapus Siklus SWOT?</h3>
              <p className="text-xs text-[#4A7364]">Data survei akan diarsipkan secara aman.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setConfirmDeleteCampaign(null)}
            aria-label="Tutup Konfirmasi"
            className="min-h-10 min-w-10 rounded-xl bg-[#F4FBF7] border border-[#D1E7DD] text-[#0D5C46] inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-sm text-[#0B291F] bg-[#F4FBF7] border border-[#D1E7DD] px-3.5 py-2.5 rounded-xl font-medium leading-relaxed">
          {confirmDeleteCampaign.title}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setConfirmDeleteCampaign(null)}
            className="min-h-11 w-full rounded-xl bg-[#F4FBF7] border border-[#D1E7DD] hover:bg-[#EEF9F4] text-[#0D5C46] text-sm font-semibold cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleConfirmDeleteCampaign}
            className="min-h-11 w-full rounded-xl bg-[#0D5C46] hover:bg-[#0A4333] text-white text-sm font-semibold cursor-pointer"
          >
            Ya, Hapus Siklus
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <>
      {activeFormCampaign ? (
        <TeacherSwotFormModal
          campaign={activeFormCampaign}
          currentUser={currentUser}
          teachers={teachers}
          authToken={authToken}
          onSubmit={handleSubmitSwot}
          onClose={(hadSavedDraft) => {
            setActiveFormCampaign(null);
            if (hadSavedDraft) {
              showToast(
                'info',
                'Draf Tersimpan Otomatis',
                'Draf tersimpan otomatis di perangkat ini dan dapat dilanjutkan kapan saja.'
              );
            }
          }}
        />
      ) : campaignFormOpen ? (
        <TeacherSwotCampaignFormModal
          initialCampaign={editingCampaign}
          onSave={handleSaveCampaign}
          onClose={() => {
            setCampaignFormOpen(false);
            setEditingCampaign(null);
          }}
        />
      ) : activeResults || loadingResultsCampaign ? (
        <TeacherSwotResultsView
          detail={activeResults}
          loadingCampaign={loadingResultsCampaign}
          isLoading={Boolean(loadingResultsCampaign && !activeResults)}
          canGenerateAi={canGenerateAi}
          isSynthesizingAi={isSynthesizingAi}
          onSynthesizeAi={handleSynthesizeAi}
          onPrintA4={() => void handlePrintA4()}
          onBack={() => {
            resultsReqSeqRef.current += 1;
            setActiveResults(null);
            setLoadingResultsCampaign(null);
          }}
        />
      ) : isMobileViewport && typeof document !== 'undefined' ? (
        createPortal(listViewContent, document.body)
      ) : (
        listViewContent
      )}

      {confirmDeleteDialog &&
        (typeof document !== 'undefined'
          ? createPortal(confirmDeleteDialog, document.body)
          : confirmDeleteDialog)}
    </>
  );
};
