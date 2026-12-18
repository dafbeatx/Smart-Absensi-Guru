import React, { useState, useRef } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { LeaveValidationService } from '../../../services/leave-validation.service';
import { LeaveRepository } from '../../../repositories/LeaveRepository';
import { useAuthStore } from '../../../store/useAuthStore';
import { useToastStore } from '../../../store/useToastStore';
import { getTodayDateInJakarta } from '../../../services/analytics.service';
import type { LeaveType } from '../../../types/database.types';
import { convertToWebP, isImageFile, formatFileSize } from '../../../utils/image.utils';
import { formatTimeForInput } from '../../../utils/time.utils';
import { NotificationService } from '../../../services/notification-permission.service';
import {
  WhatsAppNotificationService,
  type WhatsAppLeaveParams,
} from '../../../services/whatsapp-notification.service';

export interface LeaveApplicationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const IZIN_PURPOSE_TEMPLATES: Array<{ label: string; template: string }> = [
  {
    label: 'Mengantar Keluarga',
    template: 'Mengantar keluarga [sebutkan siapa] ke [nama tempat/RS] karena [alasan]',
  },
  {
    label: 'Urusan Berkas / Bank',
    template: 'Mengurus dokumen [KTP/KK/Bank/BPJS] di [nama kantor/lokasi]',
  },
  {
    label: 'Acara Keluarga / Takziah',
    template: 'Menghadiri acara [takziah/pernikahan/keluarga] di [nama daerah/lokasi]',
  },
  {
    label: 'Keperluan Rumah Mendesak',
    template: 'Menangani keperluan mendesak di rumah yaitu [jelaskan singkat]',
  },
];

const DINAS_PURPOSE_TEMPLATES: Array<{ label: string; template: string }> = [
  {
    label: 'Rapat Dinas / KKG',
    template: 'Menghadiri rapat dinas / KKG mata pelajaran di [nama sekolah/tempat]',
  },
  {
    label: 'Pelatihan / Bimtek',
    template: 'Mengikuti pelatihan / bimtek [nama kegiatan] dari [penyelenggara]',
  },
  {
    label: 'Pendampingan Lomba',
    template: 'Mendampingi siswa mengikuti lomba [nama lomba] di [lokasi]',
  },
];

export const LeaveApplicationModal: React.FC<LeaveApplicationModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { token, user } = useAuthStore();
  const { showToast } = useToastStore();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [leaveType, setLeaveType] = useState<LeaveType>('SAKIT');
  const [startDate, setStartDate] = useState(() => getTodayDateInJakarta());
  const [endDate, setEndDate] = useState(() => getTodayDateInJakarta());
  const [izinDurationMode, setIzinDurationMode] = useState<'FULL_DAY' | 'PARTIAL_HOURS'>('FULL_DAY');
  const [izinTimeStart, setIzinTimeStart] = useState('08:00');
  const [izinTimeEnd, setIzinTimeEnd] = useState('11:00');
  const [reason, setReason] = useState('');
  const [dutyTeacherNotes, setDutyTeacherNotes] = useState('');
  const [attachmentBase64, setAttachmentBase64] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [isProcessingFile, setIsProcessingFile] = useState(false);
  const [compressedSizeInfo, setCompressedSizeInfo] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedLeave, setSubmittedLeave] = useState<WhatsAppLeaveParams | null>(null);
  const [isCopied, setIsCopied] = useState(false);

  // Auto-reset form dates to today in Jakarta time when modal opens
  React.useEffect(() => {
    if (isOpen) {
      const todayStr = getTodayDateInJakarta();
      setStartDate(todayStr);
      setEndDate(todayStr);
      setLeaveType('SAKIT');
      setIzinDurationMode('FULL_DAY');
      setIzinTimeStart('08:00');
      setIzinTimeEnd('11:00');
      setReason('');
      setDutyTeacherNotes('');
      setAttachmentBase64('');
      setFileName('');
      setIsProcessingFile(false);
      setCompressedSizeInfo(null);
      setErrorMsg(null);
      setSubmittedLeave(null);
      setIsCopied(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }, [isOpen]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'application/pdf'];
      const maxSize = 10 * 1024 * 1024; // 10MB input limit since we compress to <100KB

      if (!allowedTypes.includes(file.type)) {
        showToast('error', 'Format File Tidak Didukung', 'Gunakan format PNG, JPG, JPEG, WEBP, atau PDF.');
        handleRemoveFile();
        return;
      }

      if (file.size > maxSize) {
        showToast('error', 'Ukuran File Melebihi Batas', 'Ukuran file lampiran maksimal adalah 10 MB.');
        handleRemoveFile();
        return;
      }

      setIsProcessingFile(true);
      setCompressedSizeInfo(null);

      try {
        if (isImageFile(file)) {
          // Auto convert to WebP (max 800x800, 70% quality) to reduce size to ~20-50KB
          const webpFile = await convertToWebP(file, 800, 800, 0.7);
          const originalKb = formatFileSize(file.size);
          const compressedKb = formatFileSize(webpFile.size);
          setCompressedSizeInfo(`Dikompresi: ${originalKb} → ${compressedKb} (WebP)`);

          const baseName = file.name.substring(0, file.name.lastIndexOf('.')) || 'lampiran';
          setFileName(`${baseName.replace(/[^a-zA-Z0-9_-]/g, '_')}.webp`);

          const reader = new FileReader();
          reader.onloadend = () => {
            setAttachmentBase64(reader.result as string);
            setIsProcessingFile(false);
          };
          reader.onerror = () => {
            setIsProcessingFile(false);
            showToast('error', 'Gagal Membaca File', 'Terjadi kesalahan saat memproses berkas WebP.');
          };
          reader.readAsDataURL(webpFile);
        } else {
          // PDF document
          setFileName(file.name);
          setCompressedSizeInfo(`PDF Dokumen (${formatFileSize(file.size)})`);
          const reader = new FileReader();
          reader.onloadend = () => {
            setAttachmentBase64(reader.result as string);
            setIsProcessingFile(false);
          };
          reader.onerror = () => {
            setIsProcessingFile(false);
            showToast('error', 'Gagal Membaca File', 'Terjadi kesalahan saat membaca dokumen PDF.');
          };
          reader.readAsDataURL(file);
        }
      } catch (err) {
        setIsProcessingFile(false);
        console.warn('Failed to compress leave attachment:', err);
        showToast('error', 'Gagal Mengompresi Gambar', 'Format gambar tidak dapat dikompresi ke WebP.');
        handleRemoveFile();
      }
    } else {
      handleRemoveFile();
    }
  };

  const handleRemoveFile = () => {
    setAttachmentBase64('');
    setFileName('');
    setCompressedSizeInfo(null);
    setIsProcessingFile(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedReason = reason.trim();
    const formattedReason =
      leaveType === 'IZIN' && izinDurationMode === 'PARTIAL_HOURS'
        ? `[Izin Pukul ${formatTimeForInput(izinTimeStart)}–${formatTimeForInput(izinTimeEnd)} WIB] ${trimmedReason}`
        : trimmedReason;

    // Business rule validation
    const valResult = LeaveValidationService.validateLeaveRequest(
      startDate,
      endDate,
      formattedReason,
      [],
      leaveType
    );
    if (!valResult.isValid && valResult.error) {
      setErrorMsg(`${valResult.error.message} ${valResult.error.solution}`);
      return;
    }

    if (leaveType !== 'CUTI') {
      if (!dutyTeacherNotes || dutyTeacherNotes.trim().length < 5) {
        setErrorMsg('Wajib memberikan instruksi / tugas kelas untuk Guru Piket (minimal 5 karakter).');
        return;
      }
    }

    setIsLoading(true);

    try {
      await LeaveRepository.submitLeave({
        token: token || 'MOCK_TOKEN',
        leave_type: leaveType,
        start_date: startDate,
        end_date: endDate,
        reason: formattedReason,
        attachment_url: attachmentBase64 || undefined,
        attachment_base64: attachmentBase64,
        duty_teacher_notes: leaveType === 'CUTI' ? undefined : dutyTeacherNotes.trim(),
      });

      // Bersihkan notifikasi peringatan belum absen untuk tanggal izin ini
      if (user?.id) {
        try {
          const curr = new Date(`${startDate}T12:00:00Z`);
          const end = new Date(`${endDate}T12:00:00Z`);
          while (curr <= end) {
            const dStr = curr.toISOString().substring(0, 10);
            NotificationService.dismissMissingAttendanceNotification(user.id, dStr);
            curr.setDate(curr.getDate() + 1);
          }
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('smart_absensi_notifications_updated'));
            window.dispatchEvent(new Event('smart_absensi_leaves_updated'));
            window.dispatchEvent(new Event('smart_absensi_records_updated'));
          }
        } catch {}
      }

      showToast(
        'success',
        'Pengajuan Berhasil!',
        leaveType === 'CUTI'
          ? 'Pengajuan cuti resmi telah dicatat di sistem.'
          : 'Pengajuan izin & tugas piket telah dicatat di sistem.'
      );

      const leaveParams: WhatsAppLeaveParams = {
        teacherName: user?.full_name || 'Guru',
        npp: user?.npp || user?.nip || undefined,
        role: user?.role || 'GURU',
        leaveType,
        startDate,
        endDate,
        reason: formattedReason,
        dutyTeacherNotes: leaveType === 'CUTI' ? undefined : dutyTeacherNotes.trim(),
      };

      setSubmittedLeave(leaveParams);
      setIsLoading(false);
      if (onSuccess) onSuccess();
    } catch (err: unknown) {
      setIsLoading(false);
      const msg = err instanceof Error ? err.message : 'Gagal mengirim pengajuan izin';
      setErrorMsg(msg);
    }
  };

  const handleCopyLeaveText = () => {
    if (!submittedLeave) return;
    const text = WhatsAppNotificationService.generateWhatsAppLeaveShareText(submittedLeave);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard
        .writeText(text)
        .then(() => {
          setIsCopied(true);
          showToast('success', 'Teks Disalin!', 'Laporan izin & tugas piket disalin ke clipboard.');
          setTimeout(() => setIsCopied(false), 2500);
        })
        .catch(() => {
          showToast('info', 'Format Pesan', text);
        });
    } else {
      showToast('info', 'Format Pesan', text);
    }
  };

  const handleFinishAndClose = () => {
    setSubmittedLeave(null);
    onClose();
  };

  const modalTitle = submittedLeave
    ? 'Pengajuan Izin & Tugas Tercatat'
    : 'Form Pengajuan Izin / Sakit';

  const showVagueIzinHint =
    leaveType === 'IZIN' &&
    reason.trim().length >= 4 &&
    LeaveValidationService.isVagueLeaveReason(reason);

  return (
    <Modal isOpen={isOpen} onClose={handleFinishAndClose} title={modalTitle} mobileFullscreen={true}>
      {submittedLeave ? (
        <div className="space-y-4 animate-fadeIn">
          {/* Status Header Notification */}
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200/90 text-center space-y-1.5 shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-linear-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center text-xl mx-auto shadow-sm ring-2 ring-emerald-100">
              ✓
            </div>
            <h3 className="text-sm font-black text-emerald-950">
              {submittedLeave.leaveType === 'CUTI' ? 'Pengajuan Cuti Berhasil Dicatat!' : 'Pengajuan Izin Berhasil Dicatat!'}
            </h3>
            <p className="text-xs text-emerald-800 leading-relaxed max-w-sm mx-auto">
              {submittedLeave.leaveType === 'CUTI'
                ? 'Data cuti resmi telah tersimpan dan notifikasi siaran dikirim otomatis ke seluruh Guru, Admin, dan Kepala Sekolah.'
                : 'Data izin & pesan tugas untuk Guru Piket telah tersimpan dan disiarkan otomatis ke seluruh HP Guru, Admin, dan Kepala Sekolah.'}
            </p>
          </div>

          {/* Structured Message Preview */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs text-slate-800">
            <div className="flex items-center justify-between pb-1.5 border-b border-slate-200">
              <span className="font-extrabold text-slate-500 uppercase tracking-wider text-[10px]">
                Ringkasan Laporan Izin
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[9.5px] font-black border ${
                  submittedLeave.leaveType === 'SAKIT'
                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                    : submittedLeave.leaveType === 'DINAS_LUAR'
                    ? 'bg-blue-50 text-blue-800 border-blue-200'
                    : 'bg-amber-50 text-amber-900 border-amber-200'
                }`}
              >
                {submittedLeave.leaveType === 'SAKIT'
                  ? '🤒 Sakit'
                  : submittedLeave.leaveType === 'DINAS_LUAR'
                  ? '💼 Dinas Luar'
                  : submittedLeave.leaveType === 'CUTI'
                  ? '🏖️ Cuti'
                  : '📝 Izin'}
              </span>
            </div>

            <div className="space-y-1.5 text-slate-700 leading-relaxed text-[11.5px]">
              <div className="flex justify-between">
                <span className="text-slate-500 font-bold">Nama Guru:</span>
                <span className="font-extrabold text-slate-900">{submittedLeave.teacherName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-bold">NPP:</span>
                <span className="font-mono font-semibold text-slate-800">{submittedLeave.npp || '-'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-bold">Tanggal Izin:</span>
                <span className="font-bold text-slate-800">
                  {submittedLeave.startDate === submittedLeave.endDate
                    ? submittedLeave.startDate
                    : `${submittedLeave.startDate} s.d. ${submittedLeave.endDate}`}
                </span>
              </div>
              <div>
                <span className="text-slate-500 font-bold block mb-0.5">Alasan / Keterangan:</span>
                <p className="bg-white p-2 rounded-xl border border-slate-200 italic text-slate-800 text-[11px]">
                  "{submittedLeave.reason}"
                </p>
              </div>
            </div>

            {/* Prominent Duty Teacher Tasks Box (Hanya jika BUKAN cuti) */}
            {submittedLeave.leaveType !== 'CUTI' && (
              <div className="p-3 rounded-xl bg-amber-50/90 border border-amber-300 space-y-1 shadow-3xs">
                <div className="flex items-center gap-1.5 text-amber-950 font-black text-[10.5px] uppercase tracking-wider">
                  <span>📋</span>
                  <span>Tugas untuk Guru Piket / Pengganti:</span>
                </div>
                <p className="text-xs font-bold text-amber-900 leading-relaxed italic">
                  "{submittedLeave.dutyTeacherNotes || 'Siswa belajar mandiri / tugas buku paket.'}"
                </p>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={handleCopyLeaveText}
                className="w-full text-xs font-bold min-h-11 border-slate-200 hover:bg-slate-100"
              >
                {isCopied ? '✓ Teks Disalin' : '📋 Salin Teks Pesan'}
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={handleFinishAndClose}
                className="w-full text-xs font-black min-h-11 bg-[#023246] hover:bg-[#0D7A5F]"
              >
                Selesai &amp; Tutup
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold space-y-1">
              <div className="flex items-center gap-1.5 font-bold">
                <span>⚠️</span> Kendala Pengajuan
              </div>
              <p>{errorMsg}</p>
            </div>
          )}

          {/* Jenis Pengajuan Radio Selector */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">Jenis Ketidakhadiran / Cuti</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['SAKIT', 'IZIN', 'DINAS_LUAR', 'CUTI'] as LeaveType[]).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setLeaveType(type)}
                  className={`py-2.5 px-2.5 rounded-2xl text-xs font-bold border transition-all ${
                    leaveType === type
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-md shadow-emerald-600/20'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {type === 'SAKIT'
                    ? '🤒 Sakit'
                    : type === 'IZIN'
                    ? '📝 Izin'
                    : type === 'DINAS_LUAR'
                    ? '💼 Dinas'
                    : '🏖️ Cuti'}
                </button>
              ))}
            </div>
          </div>

          {/* Date Range Selection Grid */}
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Tanggal Mulai"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <Input
              label="Tanggal Selesai"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>

          {/* Pengaturan Durasi & Panduan Keperluan Khusus Izin */}
          {leaveType === 'IZIN' && (
            <div className="space-y-2.5 p-3 rounded-2xl bg-sky-50/70 border border-sky-200">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">Lama Izin</span>
                <span className="text-[11px] font-semibold text-sky-900">Untuk info Kepala Sekolah</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIzinDurationMode('FULL_DAY')}
                  className={`min-h-11 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    izinDurationMode === 'FULL_DAY'
                      ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Seharian Penuh
                </button>
                <button
                  type="button"
                  onClick={() => setIzinDurationMode('PARTIAL_HOURS')}
                  className={`min-h-11 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    izinDurationMode === 'PARTIAL_HOURS'
                      ? 'bg-[#0D5C46] text-white border-[#0D5C46]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Hanya Jam Tertentu
                </button>
              </div>
              {izinDurationMode === 'PARTIAL_HOURS' && (
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Dari Pukul</label>
                    <input
                      type="time"
                      value={formatTimeForInput(izinTimeStart)}
                      onChange={(e) => setIzinTimeStart(formatTimeForInput(e.target.value))}
                      className="w-full min-h-11 px-3 py-2 rounded-xl border border-slate-200 bg-white text-base sm:text-sm text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Sampai Pukul</label>
                    <input
                      type="time"
                      value={formatTimeForInput(izinTimeEnd)}
                      onChange={(e) => setIzinTimeEnd(formatTimeForInput(e.target.value))}
                      className="w-full min-h-11 px-3 py-2 rounded-xl border border-slate-200 bg-white text-base sm:text-sm text-slate-900"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Reason Input */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-slate-800">
                {leaveType === 'IZIN'
                  ? 'Jelaskan Keperluan Izin Secara Rinci'
                  : leaveType === 'DINAS_LUAR'
                  ? 'Nama Kegiatan & Lokasi Dinas Luar'
                  : 'Keterangan / Alasan (Min. 10 Karakter)'}
              </label>
              {leaveType === 'IZIN' && (
                <span className="text-[11px] font-bold text-sky-900 bg-sky-50 px-2 py-0.5 rounded-md border border-sky-200">
                  Dibaca Kepsek
                </span>
              )}
            </div>

            {(leaveType === 'IZIN' || leaveType === 'DINAS_LUAR') && (
              <div className="space-y-1.5">
                <p className="text-xs text-slate-600">
                  Ketuk contoh di bawah lalu lengkapi bagian bertanda <code className="font-bold text-slate-800">[...]</code>:
                </p>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(leaveType === 'IZIN' ? IZIN_PURPOSE_TEMPLATES : DINAS_PURPOSE_TEMPLATES).map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        setReason(item.template);
                        setErrorMsg(null);
                      }}
                      className="min-h-9 text-xs font-semibold px-2.5 py-1 rounded-xl bg-white border border-slate-200 text-slate-800 hover:border-[#0D5C46] hover:text-[#0D5C46] transition-colors cursor-pointer"
                    >
                      + {item.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                leaveType === 'IZIN'
                  ? 'Contoh: Mengantar ibu kontrol berobat ke RSUD Leuwiliang pukul 08.00–11.00 WIB'
                  : leaveType === 'DINAS_LUAR'
                  ? 'Contoh: Menghadiri rapat MKKS Kabupaten di SMPN 1 Ciampea sesuai surat tugas'
                  : leaveType === 'SAKIT'
                  ? 'Contoh: Demam dan flu sejak semalam, sedang istirahat / berobat ke klinik'
                  : 'Tuliskan keterangan cuti dengan jelas...'
              }
              className="w-full bg-white border border-slate-200 rounded-2xl p-3 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0D5C46] transition-all"
            />

            {showVagueIzinHint ? (
              <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                Keterangan masih terlalu umum atau masih ada tanda [isi ...]. Sebutkan keperluannya apa serta lokasi/tujuannya agar Kepala Sekolah dapat menyetujui.
              </p>
            ) : leaveType === 'IZIN' ? (
              <p className="text-xs text-slate-600">
                Pastikan mencantumkan: <strong>(1) Keperluan apa</strong>, <strong>(2) Lokasi/tujuan</strong>, dan <strong>(3) Perkiraan waktu</strong>.
              </p>
            ) : null}
          </div>

          {/* Tugas / Pesan Titipan untuk Guru Piket (Hanya untuk Sakit / Izin / Dinas Luar, Bukan Cuti) */}
          {leaveType === 'CUTI' ? (
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-slate-700 text-xs flex items-center gap-2.5 shadow-2xs">
              <span className="text-base">🏖️</span>
              <p className="text-[11.5px] text-slate-600 leading-relaxed font-medium">
                <strong>Pengajuan Cuti Resmi:</strong> Tidak memerlukan pengisian tugas titipan untuk Guru Piket.
              </p>
            </div>
          ) : (
            <div className="space-y-2 p-3 rounded-2xl bg-amber-50/60 border border-amber-200/90 shadow-2xs">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
                  <span>📋</span>
                  <span>Tugas / Pesan untuk Guru Piket</span>
                </label>
                <span className="text-[10px] font-black text-amber-800 bg-amber-100 px-2 py-0.5 rounded-md border border-amber-300">
                  Wajib Diisi
                </span>
              </div>
              <textarea
                rows={2}
                value={dutyTeacherNotes}
                onChange={(e) => setDutyTeacherNotes(e.target.value)}
                placeholder="Tuliskan materi/tugas kelas atau instruksi untuk guru piket/pengganti..."
                className="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 transition-all"
              />
              {/* Quick Preset Chips */}
              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                <span className="text-[10px] font-bold text-slate-500">Pilihan Cepat:</span>
                {[
                  'Tugas Mandiri Kelas / LKS',
                  'Materi di Google Classroom',
                  'Mohon Awasi Ketertiban Kelas',
                  'Kuis / Latihan Harian',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      setDutyTeacherNotes((prev) =>
                        prev.trim() ? `${prev.trim()} • ${preset}` : preset
                      )
                    }
                    className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-white border border-amber-200 text-amber-900 hover:bg-amber-100 active:scale-95 transition-all cursor-pointer shadow-3xs"
                  >
                    + {preset}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-amber-800 leading-tight">
                *Pesan ini akan otomatis dimunculkan pada <strong>Beranda Guru Piket</strong> yang bertugas pada hari izin Anda.
              </p>
            </div>
          )}

          {/* Custom File Upload (hidden native input + styled UI) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-700">
                Unggah Bukti (Dokumen / Surat Dokter)
              </label>
              <span className="text-[10px] font-extrabold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                Opsional
              </span>
            </div>
            {/* Hidden native file input */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf"
              onChange={handleFileChange}
              className="hidden"
              disabled={isProcessingFile || isLoading}
            />
            {isProcessingFile ? (
              <div className="flex items-center justify-center gap-2.5 p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-semibold animate-pulse">
                <div className="w-4 h-4 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin shrink-0" />
                <span>Mengompresi gambar ke .webp hemat kuota...</span>
              </div>
            ) : fileName ? (
              <div className="flex flex-col gap-1 p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl">
                <div className="flex items-center gap-2">
                  <span className="text-emerald-600 text-sm">📎</span>
                  <span className="text-xs font-semibold text-emerald-800 truncate flex-1">{fileName}</span>
                  <span className="text-[9px] font-extrabold text-emerald-700 bg-emerald-200/60 px-1.5 py-0.5 rounded uppercase">
                    {fileName.endsWith('.pdf') ? 'PDF' : 'WebP'}
                  </span>
                  <button
                    type="button"
                    onClick={handleRemoveFile}
                    className="text-red-500 hover:text-red-700 text-xs font-bold px-1.5 py-0.5 rounded hover:bg-red-50 transition-all cursor-pointer"
                    title="Hapus berkas"
                  >
                    ✕
                  </button>
                </div>
                {compressedSizeInfo && (
                  <p className="text-[10px] text-emerald-700 font-medium pl-6">
                    ✨ {compressedSizeInfo}
                  </p>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isProcessingFile || isLoading}
                className="w-full flex items-center justify-center gap-2 p-3 border-2 border-dashed border-slate-300 rounded-xl text-xs text-slate-500 font-semibold hover:border-emerald-400 hover:text-emerald-600 hover:bg-emerald-50/50 transition-all cursor-pointer disabled:opacity-50"
              >
                <span>📄</span> Pilih Berkas (Foto Kamera / Galeri / PDF)
              </button>
            )}
            <p className="text-[10px] text-slate-500 italic">
              *Foto otomatis dikompresi ke format <strong>.webp</strong> agar hemat kuota dan upload instan di sinyal lemah.
            </p>
          </div>

          <div className="pt-2 flex items-center gap-2">
            <Button type="button" variant="secondary" className="w-1/2" onClick={onClose} disabled={isLoading || isProcessingFile}>
              Batal
            </Button>
            <Button type="submit" variant="primary" className="w-1/2" isLoading={isLoading} disabled={isLoading || isProcessingFile}>
              Kirim Pengajuan
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};
