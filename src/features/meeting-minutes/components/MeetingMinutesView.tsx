import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import type { UserProfile } from '../../../types/database.types';
import type {
  MeetingAttendeeEntry,
  MeetingFormattedContent,
  MeetingMinute,
  MeetingMinuteStatus,
  MeetingSensitivity,
  MeetingType,
} from '../../../types/meeting-minutes.types';
import {
  MEETING_MINUTES_UPDATED_EVENT,
  MeetingMinutesRepository,
} from '../../../repositories/MeetingMinutesRepository';
import { MeetingMinutesAIService } from '../../../services/meeting-minutes-ai.service';
import { ProviderFactory } from '../../../providers/provider-factory';
import { useAuthStore } from '../../../store/useAuthStore';
import { useToastStore } from '../../../store/useToastStore';
import { BACK_PRIORITIES, useBackHandler } from '../../../hooks/useBackNavigation';
import { isLeadershipRole } from '../../../utils/meeting-minutes-rbac.utils';
import { formatTimeForInput } from '../../../utils/time.utils';
import {
  clearMeetingMinuteDraft,
  formatMeetingDateTimeWib,
  getDefaultMeetingDateWib,
  loadMeetingMinuteDraft,
  saveMeetingMinuteDraft,
  summarizeMeetingAttendees,
} from '../../../utils/meeting-minutes-draft.utils';
import { exportMeetingMinuteToPrintWindow } from '../../../utils/meeting-minutes-print.utils';
import { MeetingMinutesArchive } from './MeetingMinutesArchive';
import { MeetingMinutesDetail } from './MeetingMinutesDetail';
import { MeetingMinutesForm } from './MeetingMinutesForm';

export interface MeetingMinutesViewProps {
  currentUser?: UserProfile | null;
  onBack: () => void;
  initialMinuteId?: string;
}

export const MeetingMinutesView: React.FC<MeetingMinutesViewProps> = ({
  currentUser,
  onBack,
  initialMinuteId,
}) => {
  const { showToast } = useToastStore();
  const authToken = useAuthStore((s) => s.token);
  const currentUserId = currentUser?.id || 'anon';
  const defaultSecretaryName = currentUser?.full_name || 'Guru Notulis';

  const [activeTab, setActiveTab] = useState<'ARCHIVE' | 'RECORD'>('ARCHIVE');
  const [minutes, setMinutes] = useState<MeetingMinute[]>(() =>
    MeetingMinutesRepository.getAllMinutes()
  );
  const [selectedMinuteId, setSelectedMinuteId] = useState<string | null>(
    initialMinuteId || null
  );
  const [teachers, setTeachers] = useState<UserProfile[]>([]);

  // Archive filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<'ALL' | MeetingType>('ALL');

  // Form / Edit state
  const [editingMinuteId, setEditingMinuteId] = useState<string | null>(null);
  const [editingBaseMinute, setEditingBaseMinute] = useState<MeetingMinute | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formMeetingType, setFormMeetingType] = useState<MeetingType>('DEWAN_GURU');
  const [formDate, setFormDate] = useState(() => getDefaultMeetingDateWib());
  const [formStartTime, setFormStartTime] = useState('13:00');
  const [formEndTime, setFormEndTime] = useState('15:00');
  const [formLocation, setFormLocation] = useState('Ruang Rapat Utama');
  const [formLeaderName, setFormLeaderName] = useState('Kepala Sekolah');
  const [formSecretaryName, setFormSecretaryName] = useState(defaultSecretaryName);
  const [formAttendeesSummary, setFormAttendeesSummary] = useState('');
  const [formAttendeesList, setFormAttendeesList] = useState<MeetingAttendeeEntry[]>([]);
  const [formRoughNotes, setFormRoughNotes] = useState('');
  const [formSensitivity, setFormSensitivity] = useState<MeetingSensitivity>('PUBLIC_STAFF');
  const [formSaveStatus, setFormSaveStatus] = useState<MeetingMinuteStatus>(() =>
    isLeadershipRole(currentUser?.role) ? 'FINAL' : 'DRAFT'
  );

  // AI & Draft status
  const [isProcessingAI, setIsProcessingAI] = useState(false);
  const [previewFormatted, setPreviewFormatted] = useState<MeetingFormattedContent | null>(null);
  const [aiSource, setAiSource] = useState<string | null>(null);
  const [aiFallbackReason, setAiFallbackReason] = useState<string | null>(null);
  const [autosavedAtLabel, setAutosavedAtLabel] = useState<string | null>(null);
  const [hasLocalDraft, setHasLocalDraft] = useState(false);
  const [conflictError, setConflictError] = useState<string | null>(null);

  // Action states
  const [isSaving, setIsSaving] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [isLockUpdating, setIsLockUpdating] = useState(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);

  // Inline confirmation sheet states (Capacitor/WebView safe, 0 window.confirm)
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<MeetingMinute | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const refreshMinutes = useCallback(() => {
    setMinutes(MeetingMinutesRepository.getAllMinutes());
  }, []);

  // Load archive summaries & staff directory cleanly on mount
  useEffect(() => {
    let isMounted = true;
    const syncData = async (silent = true) => {
      if (!silent) setIsSyncingCloud(true);
      try {
        const synced = await MeetingMinutesRepository.fetchAndSyncMinutes();
        if (isMounted) setMinutes(synced);
      } catch {
        // Keep cached minutes on transient network error
      } finally {
        if (isMounted && !silent) setIsSyncingCloud(false);
      }
    };

    void syncData(false);

    if (authToken) {
      void ProviderFactory.getProvider()
        .getAllUsers(authToken)
        .then((users) => {
          if (isMounted && Array.isArray(users)) {
            setTeachers(users.filter((u) => u.is_active !== false));
          }
        })
        .catch(() => {});
    }

    const unsubRealtime = MeetingMinutesRepository.initRealtimeSubscription();
    let lastFocusSyncMs = Date.now();
    const handleUpdate = () => refreshMinutes();
    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key.includes('meeting_minutes')) {
        handleUpdate();
      }
    };
    const handleFocus = () => {
      const now = Date.now();
      if (now - lastFocusSyncMs >= 300000) {
        lastFocusSyncMs = now;
        void syncData(true);
      }
    };

    window.addEventListener(MEETING_MINUTES_UPDATED_EVENT, handleUpdate);
    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', handleFocus);

    return () => {
      isMounted = false;
      unsubRealtime();
      window.removeEventListener(MEETING_MINUTES_UPDATED_EVENT, handleUpdate);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', handleFocus);
    };
  }, [refreshMinutes, authToken]);

  // Load full detail & mark as read on select
  useEffect(() => {
    if (!selectedMinuteId) return;
    let active = true;
    void MeetingMinutesRepository.fetchMinuteDetail(selectedMinuteId)
      .then((detail) => {
        if (active && detail && currentUser?.id) {
          void MeetingMinutesRepository.markAsRead(selectedMinuteId, currentUser.id).catch(
            () => {}
          );
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedMinuteId, currentUser?.id]);

  // Android / browser hardware back handler
  useBackHandler({
    id: 'meeting-minutes-workspace-back',
    isOpen: Boolean(
      confirmDeleteTarget || confirmDiscardOpen || activeTab === 'RECORD' || selectedMinuteId
    ),
    priority: BACK_PRIORITIES.MODAL,
    title: 'Notulen & Risalah Rapat',
    onBack: () => {
      if (confirmDeleteTarget) {
        setConfirmDeleteTarget(null);
        return true;
      }
      if (confirmDiscardOpen) {
        setConfirmDiscardOpen(false);
        return true;
      }
      if (activeTab === 'RECORD') {
        setActiveTab('ARCHIVE');
        return true;
      }
      if (selectedMinuteId) {
        setSelectedMinuteId(null);
        return true;
      }
      return false;
    },
  });

  const activeMinute = useMemo(() => {
    if (!selectedMinuteId) return null;
    return minutes.find((m) => m.id === selectedMinuteId) || null;
  }, [minutes, selectedMinuteId]);

  const applyDraftToForm = useCallback(
    (
      targetId: string | null,
      fallbackMinute: MeetingMinute | null,
      preferDraft: boolean
    ) => {
      const savedDraft = preferDraft ? loadMeetingMinuteDraft(currentUserId, targetId) : null;
      const shouldUseDraft =
        Boolean(savedDraft) &&
        (!fallbackMinute ||
          !fallbackMinute.updatedAt ||
          savedDraft!.updatedAtIso >= fallbackMinute.updatedAt);

      if (shouldUseDraft && savedDraft) {
        setEditingMinuteId(targetId);
        setEditingBaseMinute(fallbackMinute);
        setFormTitle(savedDraft.title);
        setFormMeetingType(savedDraft.meetingType);
        setFormDate(savedDraft.date || getDefaultMeetingDateWib());
        setFormStartTime(formatTimeForInput(savedDraft.startTime, '13:00'));
        setFormEndTime(formatTimeForInput(savedDraft.endTime, '15:00'));
        setFormLocation(savedDraft.location || 'Ruang Rapat Utama');
        setFormLeaderName(savedDraft.leaderName || 'Kepala Sekolah');
        setFormSecretaryName(savedDraft.secretaryName || defaultSecretaryName);
        setFormAttendeesSummary(savedDraft.attendeesSummary || '');
        setFormAttendeesList(savedDraft.attendeesList || []);
        setFormRoughNotes(savedDraft.roughNotes || '');
        setFormSensitivity(savedDraft.sensitivity || 'PUBLIC_STAFF');
        setPreviewFormatted(savedDraft.previewFormatted || null);
        setAiSource(savedDraft.aiSource || null);
        setAiFallbackReason(savedDraft.fallbackReason || null);
        setHasLocalDraft(true);
        setAutosavedAtLabel(formatMeetingDateTimeWib(savedDraft.updatedAtIso));
        setFormSaveStatus(isLeadershipRole(currentUser?.role) ? 'FINAL' : 'DRAFT');
        return;
      }

      if (fallbackMinute) {
        setEditingMinuteId(fallbackMinute.id);
        setEditingBaseMinute(fallbackMinute);
        setFormTitle(fallbackMinute.title);
        setFormMeetingType(fallbackMinute.meetingType);
        setFormDate(fallbackMinute.date || getDefaultMeetingDateWib());
        setFormStartTime(formatTimeForInput(fallbackMinute.startTime, '13:00'));
        setFormEndTime(formatTimeForInput(fallbackMinute.endTime, '15:00'));
        setFormLocation(fallbackMinute.location || 'Ruang Rapat Utama');
        setFormLeaderName(fallbackMinute.leaderName || 'Kepala Sekolah');
        setFormSecretaryName(fallbackMinute.secretaryName || defaultSecretaryName);
        setFormAttendeesList(fallbackMinute.attendeesList || []);
        setFormAttendeesSummary(fallbackMinute.attendeesSummary || '');
        setFormRoughNotes(fallbackMinute.roughNotes || '');
        setFormSensitivity(fallbackMinute.sensitivity || 'PUBLIC_STAFF');
        setFormSaveStatus(isLeadershipRole(currentUser?.role) ? fallbackMinute.status : 'DRAFT');
        setPreviewFormatted(fallbackMinute.formattedContent || null);
        setAiSource(null);
        setAiFallbackReason(null);
        setHasLocalDraft(false);
        setAutosavedAtLabel(null);
        return;
      }

      setEditingMinuteId(null);
      setEditingBaseMinute(null);
      setFormTitle('');
      setFormMeetingType('DEWAN_GURU');
      setFormDate(getDefaultMeetingDateWib());
      setFormStartTime('13:00');
      setFormEndTime('15:00');
      setFormLocation('Ruang Rapat Utama');
      setFormLeaderName('Kepala Sekolah');
      setFormSecretaryName(defaultSecretaryName);
      setFormAttendeesList([]);
      setFormAttendeesSummary('');
      setFormRoughNotes('');
      setFormSensitivity('PUBLIC_STAFF');
      setFormSaveStatus(isLeadershipRole(currentUser?.role) ? 'FINAL' : 'DRAFT');
      setPreviewFormatted(null);
      setAiSource(null);
      setAiFallbackReason(null);
      setHasLocalDraft(false);
      setAutosavedAtLabel(null);
    },
    [currentUserId, defaultSecretaryName, currentUser?.role]
  );

  // Local draft autosave while editing/recording
  useEffect(() => {
    if (activeTab !== 'RECORD') return;
    const hasMeaningfulContent =
      Boolean(formTitle.trim()) ||
      Boolean(formRoughNotes.trim()) ||
      formAttendeesList.length > 0 ||
      Boolean(previewFormatted);
    if (!hasMeaningfulContent) return;

    const timer = setTimeout(() => {
      const nowIso = new Date().toISOString();
      const saved = saveMeetingMinuteDraft(currentUserId, {
        minuteId: editingMinuteId,
        title: formTitle,
        meetingType: formMeetingType,
        date: formDate,
        startTime: formatTimeForInput(formStartTime, '13:00'),
        endTime: formatTimeForInput(formEndTime, '15:00'),
        location: formLocation,
        leaderName: formLeaderName,
        secretaryName: formSecretaryName,
        attendeesSummary: formAttendeesSummary,
        attendeesList: formAttendeesList,
        roughNotes: formRoughNotes,
        sensitivity: formSensitivity,
        previewFormatted,
        aiSource,
        fallbackReason: aiFallbackReason,
        baseVersion: editingBaseMinute?.version,
        baseUpdatedAt: editingBaseMinute?.updatedAt,
        updatedAtIso: nowIso,
      });
      if (saved) {
        setHasLocalDraft(true);
        setAutosavedAtLabel(formatMeetingDateTimeWib(nowIso));
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [
    activeTab,
    currentUserId,
    editingMinuteId,
    editingBaseMinute?.version,
    editingBaseMinute?.updatedAt,
    formTitle,
    formMeetingType,
    formDate,
    formStartTime,
    formEndTime,
    formLocation,
    formLeaderName,
    formSecretaryName,
    formAttendeesSummary,
    formAttendeesList,
    formRoughNotes,
    formSensitivity,
    previewFormatted,
    aiSource,
    aiFallbackReason,
  ]);

  const handleOpenCreateNew = () => {
    setConflictError(null);
    setSelectedMinuteId(null);
    applyDraftToForm(null, null, true);
    setActiveTab('RECORD');
  };

  const handleOpenEditDraft = async (minute: MeetingMinute) => {
    setConflictError(null);
    const freshDetail =
      (await MeetingMinutesRepository.fetchMinuteDetail(minute.id).catch(() => null)) || minute;
    setSelectedMinuteId(null);
    applyDraftToForm(freshDetail.id, freshDetail, true);
    setActiveTab('RECORD');
  };

  const handleManualSync = async () => {
    setIsSyncingCloud(true);
    try {
      const synced = await MeetingMinutesRepository.fetchAndSyncMinutes();
      setMinutes(synced);
      showToast(
        'success',
        'Sinkronisasi Berhasil',
        'Daftar risalah rapat telah diperbarui dari server.'
      );
    } catch {
      showToast('error', 'Gagal Sinkron', 'Tidak dapat menghubungi server cloud saat ini.');
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleInsertTemplate = () => {
    setFormTitle('Rapat Pleno Koordinasi Persiapan Evaluasi & Ketertiban Sekolah');
    setFormMeetingType('KURIKULUM');
    setFormRoughNotes(`- Rapat pleno dibuka pimpinan jam 13.00 WIB di ruang rapat
- Bahas persiapan evaluasi tengah semester mulai tanggal 5 Oktober
- Kisi-kisi soal dikumpulkan maksimal 29 September PIC Ibu Dewi Sartika
- Ruang ujian disiapkan 6 rombel SMP dan 4 rombel SMA
- Pengawas wajib hadir 15 menit sebelum sesi 1 (07.45 WIB)
- Cetak kartu peserta ujian format barcode NISN PIC Bapak Rahmat tanggal 1 Oktober
- Siswa dengan kendala administrasi tetap difasilitasi melalui konseling BK`);
    showToast('info', 'Contoh Catatan Dimuat', 'Silakan sesuaikan isi catatan atau klik Rapikan AI.');
  };

  const handleDiscardDraftConfirmed = () => {
    clearMeetingMinuteDraft(currentUserId, editingMinuteId);
    applyDraftToForm(editingMinuteId, editingBaseMinute, false);
    setConfirmDiscardOpen(false);
    showToast('info', 'Draf Dibuang', 'Draf lokal pada formulir ini telah dibersihkan.');
  };

  const handleTriggerAI = async () => {
    if (!formRoughNotes.trim()) {
      showToast(
        'error',
        'Catatan Masih Kosong',
        'Ketikkan beberapa poin jalannya rapat terlebih dahulu.'
      );
      return;
    }

    setIsProcessingAI(true);
    try {
      const result = await MeetingMinutesAIService.restructureNotes({
        title: formTitle.trim() || 'Rapat Koordinasi Sekolah',
        meetingType: formMeetingType,
        date: formDate,
        roughNotes: formRoughNotes,
        leaderName: formLeaderName,
        secretaryName: formSecretaryName,
        attendeesSummary: summarizeMeetingAttendees(formAttendeesList, formAttendeesSummary),
      });

      setPreviewFormatted(result.formattedContent);
      setAiSource(result.source);
      setAiFallbackReason(result.fallbackReason || null);

      if (result.fallbackReason) {
        showToast(
          'info',
          'Dirapikan Secara Lokal',
          'Peladen AI sedang sibuk atau luring, draf dirapikan otomatis secara lokal dan catatan asli Anda tetap aman.'
        );
      } else {
        showToast(
          'success',
          'Risalah Berhasil Dirapikan',
          'AI telah menyusun ringkasan eksekutif, agenda, keputusan, dan PIC tindak lanjut.'
        );
      }
    } catch {
      showToast('error', 'Gagal Memproses AI', 'Terjadi kendala saat merapikan risalah.');
    } finally {
      setIsProcessingAI(false);
    }
  };

  const handleSaveMinute = async () => {
    if (!formTitle.trim()) {
      showToast('error', 'Judul Wajib Diisi', 'Mohon isi judul atau topik rapat.');
      return;
    }
    if (!formRoughNotes.trim()) {
      showToast('error', 'Catatan Masih Kosong', 'Ketikkan catatan jalannya rapat.');
      return;
    }

    setIsSaving(true);
    setConflictError(null);
    try {
      let finalContent = previewFormatted;
      let usedFallbackReason: string | null = aiFallbackReason;
      if (!finalContent) {
        const res = await MeetingMinutesAIService.restructureNotes({
          title: formTitle,
          meetingType: formMeetingType,
          date: formDate,
          roughNotes: formRoughNotes,
          leaderName: formLeaderName,
          secretaryName: formSecretaryName,
          attendeesSummary: summarizeMeetingAttendees(formAttendeesList, formAttendeesSummary),
        });
        finalContent = res.formattedContent;
        usedFallbackReason = res.fallbackReason || null;
      }

      const normalizedStart = formatTimeForInput(formStartTime, '13:00');
      const normalizedEnd = formatTimeForInput(formEndTime, '15:00');
      const resolvedAttendeesSummary = summarizeMeetingAttendees(
        formAttendeesList,
        formAttendeesSummary
      );
      const canFinalize = isLeadershipRole(currentUser?.role);
      const resolvedSensitivity: MeetingSensitivity = canFinalize
        ? formSensitivity
        : 'PUBLIC_STAFF';
      const resolvedStatus: MeetingMinuteStatus = canFinalize ? formSaveStatus : 'DRAFT';

      let saved: MeetingMinute;
      if (editingMinuteId && editingBaseMinute) {
        saved = await MeetingMinutesRepository.saveMinute({
          ...editingBaseMinute,
          title: formTitle.trim(),
          meetingType: formMeetingType,
          date: formDate,
          startTime: normalizedStart,
          endTime: normalizedEnd,
          location: formLocation.trim() || 'Ruang Pertemuan Sekolah',
          leaderName: formLeaderName.trim() || 'Pimpinan Rapat',
          secretaryName: formSecretaryName.trim() || defaultSecretaryName,
          attendeesSummary: resolvedAttendeesSummary,
          attendeesList: formAttendeesList,
          roughNotes: formRoughNotes.trim(),
          formattedContent: finalContent,
          sensitivity: resolvedSensitivity,
          status: resolvedStatus,
          version: editingBaseMinute.version,
          updatedAt: editingBaseMinute.updatedAt,
        });
      } else {
        saved = await MeetingMinutesRepository.createMinute(
          {
            title: formTitle,
            meetingType: formMeetingType,
            date: formDate,
            startTime: normalizedStart,
            endTime: normalizedEnd,
            location: formLocation,
            leaderName: formLeaderName,
            secretaryName: formSecretaryName,
            attendeesSummary: resolvedAttendeesSummary,
            attendeesList: formAttendeesList,
            roughNotes: formRoughNotes,
            formattedContent: finalContent,
            status: resolvedStatus,
            sensitivity: resolvedSensitivity,
          },
          {
            id: currentUser?.id || 'usr_guru_sample',
            full_name: currentUser?.full_name || 'Guru Notulis',
            role: currentUser?.role,
          }
        );
      }

      // Clear local draft strictly AFTER confirmed server persistence
      clearMeetingMinuteDraft(currentUserId, editingMinuteId);
      setHasLocalDraft(false);
      setAutosavedAtLabel(null);
      setEditingMinuteId(null);
      setEditingBaseMinute(null);

      showToast(
        'success',
        resolvedStatus === 'FINAL' || resolvedStatus === 'PUBLISHED'
          ? 'Risalah Resmi Disahkan'
          : 'Draf Notulen Disimpan',
        usedFallbackReason
          ? 'Notulen tersimpan dengan penyusun lokal karena peladen AI sedang sibuk/luring.'
          : 'Risalah rapat berhasil disimpan dan disinkronkan ke server.'
      );

      setMinutes(MeetingMinutesRepository.getAllMinutes());
      setActiveTab('ARCHIVE');
      setSelectedMinuteId(saved.id);
    } catch (err: any) {
      const isConflict =
        err?.status === 409 ||
        err?.errorCode === 'CONCURRENCY_CONFLICT' ||
        String(err?.message || '').includes('CONCURRENCY_CONFLICT') ||
        String(err?.message || '').toLowerCase().includes('konflik');

      if (isConflict) {
        setConflictError(
          err?.message ||
            'Risalah ini baru saja diperbarui oleh pengguna lain. Catatan Anda tetap dipertahankan agar tidak hilang.'
        );
        showToast(
          'error',
          'Konflik Versi Dokumen',
          'Terdapat pembaruan lebih baru di server. Muat ulang atau tinjau sebelum menyimpan.'
        );
      } else {
        showToast(
          'error',
          'Gagal Menyimpan Notulen',
          err?.message || 'Terjadi kesalahan saat menyimpan notulen rapat.'
        );
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleReloadLatestOnConflict = async () => {
    if (!editingMinuteId) return;
    try {
      const latest = await MeetingMinutesRepository.fetchMinuteDetail(editingMinuteId);
      if (latest) {
        applyDraftToForm(latest.id, latest, false);
        setConflictError(null);
        showToast(
          'info',
          'Versi Terbaru Dimuat',
          'Formulir telah diperbarui sesuai revisi terakhir dari server.'
        );
      }
    } catch {
      showToast('error', 'Gagal Memuat Ulang', 'Tidak dapat mengambil revisi terbaru saat ini.');
    }
  };

  const handleLockOrUnlock = async (minute: MeetingMinute, mode: 'LOCK' | 'UNLOCK') => {
    setIsLockUpdating(true);
    try {
      const updated = await MeetingMinutesRepository.lockMinute(minute.id, mode);
      setMinutes(MeetingMinutesRepository.getAllMinutes());
      showToast(
        'success',
        mode === 'LOCK' ? 'Risalah Disahkan & Dikunci' : 'Kunci Revisi Dibuka',
        mode === 'LOCK'
          ? `Dokumen "${updated.title}" berstatus Final dan terlindungi dari suntingan.`
          : `Dokumen "${updated.title}" kembali berstatus Draf untuk direvisi.`
      );
    } catch (err: any) {
      showToast(
        'error',
        'Gagal Mengubah Status',
        err?.message || 'Tidak dapat mengubah status penguncian risalah.'
      );
    } finally {
      setIsLockUpdating(false);
    }
  };

  const handleCopyText = (minute: MeetingMinute) => {
    const text = MeetingMinutesRepository.exportAsText(minute);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard
        .writeText(text)
        .then(() => {
          setIsCopied(true);
          showToast(
            'success',
            'Risalah Disalin',
            'Format notulen dinas siap ditempelkan ke WhatsApp atau pengumuman.'
          );
          setTimeout(() => setIsCopied(false), 2500);
        })
        .catch(() => {
          showToast('info', 'Salin Manual', text.slice(0, 140));
        });
    }
  };

  const handlePrintA4 = async (minute: MeetingMinute) => {
    setIsPrinting(true);
    try {
      const { opened } = await exportMeetingMinuteToPrintWindow(minute, (id) =>
        MeetingMinutesRepository.issueDocToken(id)
      );
      if (!opened) {
        showToast(
          'info',
          'Jendela Cetak Diblokir',
          'Izinkan pop-up pada peramban agar pratinjau PDF A4 dapat terbuka.'
        );
      }
    } catch {
      showToast('error', 'Gagal Menyiapkan PDF', 'Terjadi kendala saat membuat dokumen cetak A4.');
    } finally {
      setIsPrinting(false);
    }
  };

  const handleToggleActionItem = async (minuteId: string, actionItemId: string) => {
    try {
      await MeetingMinutesRepository.toggleActionItem(minuteId, actionItemId);
      refreshMinutes();
      showToast('info', 'Status Tugas Diperbarui', 'Status tindak lanjut telah disimpan.');
    } catch (err: any) {
      showToast(
        'error',
        'Akses Ditolak',
        err?.message || 'Anda tidak berwenang mengubah status tugas tindak lanjut ini.'
      );
    }
  };

  const handleConfirmDeleteMinute = async () => {
    if (!confirmDeleteTarget) return;
    const target = confirmDeleteTarget;
    setConfirmDeleteTarget(null);
    try {
      await MeetingMinutesRepository.deleteMinute(target.id);
      clearMeetingMinuteDraft(currentUserId, target.id);
      if (selectedMinuteId === target.id) {
        setSelectedMinuteId(null);
      }
      setMinutes(MeetingMinutesRepository.getAllMinutes());
      showToast('info', 'Notulen Dihapus', `Risalah "${target.title}" telah dihapus dari arsip.`);
    } catch (err: any) {
      showToast(
        'error',
        'Gagal Menghapus',
        err?.message || 'Anda tidak berwenang menghapus notulen rapat ini.'
      );
    }
  };

  return (
    <>
      {activeTab === 'RECORD' ? (
        <MeetingMinutesForm
          currentUser={currentUser}
          editingMinuteId={editingMinuteId}
          teachers={teachers}
          title={formTitle}
          onTitleChange={setFormTitle}
          meetingType={formMeetingType}
          onMeetingTypeChange={setFormMeetingType}
          date={formDate}
          onDateChange={setFormDate}
          startTime={formStartTime}
          onStartTimeChange={setFormStartTime}
          endTime={formEndTime}
          onEndTimeChange={setFormEndTime}
          location={formLocation}
          onLocationChange={setFormLocation}
          leaderName={formLeaderName}
          onLeaderNameChange={setFormLeaderName}
          secretaryName={formSecretaryName}
          onSecretaryNameChange={setFormSecretaryName}
          attendeesSummary={formAttendeesSummary}
          onAttendeesSummaryChange={setFormAttendeesSummary}
          attendeesList={formAttendeesList}
          onAttendeesListChange={setFormAttendeesList}
          roughNotes={formRoughNotes}
          onRoughNotesChange={setFormRoughNotes}
          sensitivity={formSensitivity}
          onSensitivityChange={setFormSensitivity}
          saveStatusChoice={formSaveStatus}
          onSaveStatusChoiceChange={setFormSaveStatus}
          previewFormatted={previewFormatted}
          onClearPreview={() => {
            setPreviewFormatted(null);
            setAiSource(null);
            setAiFallbackReason(null);
          }}
          aiSource={aiSource}
          aiFallbackReason={aiFallbackReason}
          hasLocalDraft={hasLocalDraft}
          autosavedAtLabel={autosavedAtLabel}
          conflictError={conflictError}
          onReloadLatestOnConflict={handleReloadLatestOnConflict}
          onDismissConflict={() => setConflictError(null)}
          isProcessingAI={isProcessingAI}
          isSaving={isSaving}
          onInsertTemplate={handleInsertTemplate}
          onDiscardDraft={() => setConfirmDiscardOpen(true)}
          onTriggerAI={handleTriggerAI}
          onSave={handleSaveMinute}
          onBack={() => setActiveTab('ARCHIVE')}
        />
      ) : selectedMinuteId && activeMinute ? (
        <MeetingMinutesDetail
          minute={activeMinute}
          currentUser={currentUser}
          isCopied={isCopied}
          isPrinting={isPrinting}
          isLockUpdating={isLockUpdating}
          onBack={() => setSelectedMinuteId(null)}
          onCopyText={handleCopyText}
          onPrintA4={handlePrintA4}
          onEditDraft={handleOpenEditDraft}
          onLockOrUnlock={handleLockOrUnlock}
          onRequestDelete={(m) => setConfirmDeleteTarget(m)}
          onToggleActionItem={handleToggleActionItem}
        />
      ) : (
        <MeetingMinutesArchive
          currentUser={currentUser}
          minutes={minutes}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          selectedTypeFilter={selectedTypeFilter}
          onTypeFilterChange={setSelectedTypeFilter}
          isSyncingCloud={isSyncingCloud}
          onManualSync={handleManualSync}
          onSelectMinute={(id) => setSelectedMinuteId(id)}
          onCreateNew={handleOpenCreateNew}
          onRequestDelete={(m) => setConfirmDeleteTarget(m)}
          onBack={onBack}
        />
      )}

      {/* INLINE CONFIRMATION SHEET: HAPUS NOTULEN (Pengganti window.confirm) */}
      {confirmDeleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end md:items-center justify-center p-0 md:p-4"
        >
          <div className="w-full md:max-w-md bg-white rounded-t-3xl md:rounded-2xl p-5 sm:p-6 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-rose-800">
                <div className="w-10 h-10 rounded-xl bg-rose-100 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5 text-rose-700" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">Hapus Notulen Rapat?</h3>
                  <p className="text-xs text-slate-500">Arsip yang dihapus tidak dapat dipulihkan.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteTarget(null)}
                aria-label="Tutup Konfirmasi"
                className="min-h-11 min-w-11 rounded-xl bg-slate-100 text-slate-600 inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200 font-semibold">
              {confirmDeleteTarget.title}
            </p>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteTarget(null)}
                className="min-h-12 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs sm:text-sm font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteMinute}
                className="min-h-12 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-black cursor-pointer"
              >
                Ya, Hapus Notulen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INLINE CONFIRMATION SHEET: BUANG DRAF LOKAL */}
      {confirmDiscardOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end md:items-center justify-center p-0 md:p-4"
        >
          <div className="w-full md:max-w-md bg-white rounded-t-3xl md:rounded-2xl p-5 sm:p-6 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-amber-900">
                <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-amber-700" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">Buang Draf Otomatis?</h3>
                  <p className="text-xs text-slate-500">
                    Catatan yang belum disimpan ke server akan dihapus dari perangkat ini.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDiscardOpen(false)}
                aria-label="Tutup Konfirmasi"
                className="min-h-11 min-w-11 rounded-xl bg-slate-100 text-slate-600 inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setConfirmDiscardOpen(false)}
                className="min-h-12 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs sm:text-sm font-bold cursor-pointer"
              >
                Lanjutkan Menulis
              </button>
              <button
                type="button"
                onClick={handleDiscardDraftConfirmed}
                className="min-h-12 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-black cursor-pointer"
              >
                Ya, Buang Draf
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
