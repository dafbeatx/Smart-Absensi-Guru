import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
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
  const [campaignFormOpen, setCampaignFormOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<SwotCampaignSummary | null>(null);
  const [confirmDeleteCampaign, setConfirmDeleteCampaign] =
    useState<SwotCampaignSummary | null>(null);
  const [isSynthesizingAi, setIsSynthesizingAi] = useState(false);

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
    id: 'teacher-swot-workspace-back',
    isOpen: Boolean(
      confirmDeleteCampaign || activeFormCampaign || campaignFormOpen || activeResults
    ),
    priority: BACK_PRIORITIES.MODAL,
    title: 'Analisis SWOT Guru',
    onBack: () => {
      if (confirmDeleteCampaign) {
        setConfirmDeleteCampaign(null);
        return true;
      }
      if (activeFormCampaign) {
        setActiveFormCampaign(null);
        return true;
      }
      if (campaignFormOpen) {
        setCampaignFormOpen(false);
        return true;
      }
      if (activeResults) {
        setActiveResults(null);
        return true;
      }
      return false;
    },
  });

  const handleOpenResults = async (campaignId: string) => {
    try {
      const detail = await TeacherSwotRepository.getCampaignDetail(campaignId, authToken);
      if (detail) {
        setActiveResults(detail);
      }
    } catch (err: any) {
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

  return (
    <>
      {activeFormCampaign ? (
        <TeacherSwotFormModal
          campaign={activeFormCampaign}
          currentUser={currentUser}
          teachers={teachers}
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
      ) : activeResults ? (
        <TeacherSwotResultsView
          detail={activeResults}
          canGenerateAi={canGenerateAi}
          isSynthesizingAi={isSynthesizingAi}
          onSynthesizeAi={handleSynthesizeAi}
          onPrintA4={() => void handlePrintA4()}
          onBack={() => setActiveResults(null)}
        />
      ) : (
        <div className="fixed inset-0 z-[60] w-full h-dvh bg-[#F4F6F8] flex flex-col overflow-hidden md:static md:inset-auto md:z-auto md:h-auto md:bg-transparent text-[#023246]">
          {/* Header Ramping & Jelas */}
          <header className="min-h-13 px-3 sm:px-5 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0 md:rounded-2xl md:border md:max-w-5xl md:w-full md:mx-auto md:mt-5 pt-[max(8px,env(safe-area-inset-top))]">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onBack}
                className="min-h-10 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Kembali</span>
              </button>
              <h1 className="text-base sm:text-lg font-semibold text-slate-900 leading-snug">
                Analisis SWOT Guru
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadCampaigns(false)}
                disabled={isLoading}
                aria-label="Muat Ulang Daftar SWOT"
                className="min-h-10 min-w-10 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 text-[#0D5C46] ${isLoading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Muat Ulang</span>
              </button>

              {canManageCampaigns && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCampaign(null);
                    setCampaignFormOpen(true);
                  }}
                  className="min-h-10 px-3.5 rounded-xl bg-[#0D5C46] hover:bg-[#094333] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Buat Survei</span>
                </button>
              )}
            </div>
          </header>

          <main className="flex-1 overflow-y-auto px-3 sm:px-5 py-3.5 sm:py-5 md:overflow-visible">
            <div className="w-full max-w-5xl mx-auto space-y-3 pb-8">
              <p className="text-sm text-slate-600 leading-relaxed px-1">
                Pemetaan kondisi sekolah bersama seluruh guru dengan pilihan anonim atau nama,
                disertai ringkasan kuadran dan rekomendasi strategi.
              </p>

              {/* Daftar Siklus Survei */}
              {isLoading ? (
                <div className="p-6 text-center bg-white rounded-2xl border border-slate-200 text-sm text-slate-600 font-medium">
                  Memuat daftar survei SWOT...
                </div>
              ) : campaigns.length === 0 ? (
                <div className="p-6 sm:p-10 text-center bg-white rounded-2xl border border-slate-200 space-y-2.5">
                  <ClipboardCheck className="w-9 h-9 text-slate-400 mx-auto" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Belum Ada Siklus Survei SWOT
                  </h2>
                  <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                    {canManageCampaigns
                      ? 'Tekan tombol Buat Survei untuk membuka pengisian bagi seluruh guru.'
                      : 'Admin belum membuka siklus survei Analisis SWOT untuk periode ini.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {campaigns.map((cmp) => {
                    const isClosed = cmp.status === 'CLOSED';
                    const isDraft = cmp.status === 'DRAFT';
                    const statusLabel = isClosed ? 'Ditutup' : isDraft ? 'Draf' : 'Aktif';
                    return (
                      <article
                        key={cmp.id}
                        className="bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-1.5">
                          {/* 1. Judul + Status Ringkas */}
                          <div className="flex items-start justify-between gap-2">
                            <h2 className="text-sm font-semibold text-slate-900 leading-snug line-clamp-2">
                              {cmp.title}
                            </h2>
                            {cmp.hasSubmitted ? (
                              <span className="px-2.5 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-teal-900 text-xs font-semibold inline-flex items-center gap-1 shrink-0">
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#0D5C46]" />
                                <span>Sudah Isi</span>
                              </span>
                            ) : (
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold shrink-0 ${
                                  isClosed
                                    ? 'bg-slate-100 text-slate-600'
                                    : isDraft
                                      ? 'bg-amber-50 text-amber-800'
                                      : 'bg-emerald-50 text-[#0D5C46]'
                                }`}
                              >
                                {statusLabel}
                              </span>
                            )}
                          </div>

                          {/* 2. Satu Baris Meta Ringkas */}
                          <p className="text-xs text-slate-600 leading-relaxed">
                            {statusLabel} · {formatMeetingDateWib(cmp.startDate)} ·{' '}
                            {cmp.participantCount} guru · TA {cmp.academicYear} ({cmp.semester})
                          </p>
                        </div>

                        {/* 3. Satu Baris Tombol Aksi */}
                        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2">
                          {cmp.status === 'ACTIVE' && !cmp.hasSubmitted && (
                            <button
                              type="button"
                              onClick={() => setActiveFormCampaign(cmp)}
                              className="flex-1 min-h-10 px-3.5 rounded-xl bg-[#0D5C46] hover:bg-[#094333] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <ClipboardCheck className="w-4 h-4" />
                              <span>Isi Survei</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => void handleOpenResults(cmp.id)}
                            className="flex-1 min-h-10 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <BarChart3 className="w-4 h-4 text-[#023246]" />
                            <span>Lihat Hasil</span>
                          </button>

                          {canManageCampaigns && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCampaign(cmp);
                                  setCampaignFormOpen(true);
                                }}
                                aria-label={`Sunting ${cmp.title}`}
                                className="min-h-10 min-w-10 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center justify-center cursor-pointer"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCampaign(cmp)}
                                aria-label={`Hapus ${cmp.title}`}
                                className="min-h-10 min-w-10 px-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 inline-flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </main>
        </div>
      )}

      {confirmDeleteCampaign && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-end md:items-center justify-center p-0 md:p-4"
        >
          <div className="w-full md:max-w-md bg-white rounded-t-3xl md:rounded-2xl p-4 sm:p-5 pb-[max(18px,env(safe-area-inset-bottom))] shadow-2xl space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-rose-50 flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4 text-rose-700" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900">Hapus Siklus SWOT?</h3>
                  <p className="text-xs text-slate-600">Data survei akan diarsipkan secara aman.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteCampaign(null)}
                aria-label="Tutup Konfirmasi"
                className="min-h-10 min-w-10 rounded-xl bg-slate-100 text-slate-700 inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-slate-800 bg-slate-50 px-3.5 py-2.5 rounded-xl font-medium leading-relaxed">
              {confirmDeleteCampaign.title}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteCampaign(null)}
                className="min-h-11 w-full rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-sm font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteCampaign}
                className="min-h-11 w-full rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer"
              >
                Ya, Hapus Siklus
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
