import React, { useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { BiometricService } from '../../../services/biometric.service';
import { SoundService } from '../../../services/audio.service';
import { useToastStore } from '../../../store/useToastStore';
import { Fingerprint, Zap, ShieldCheck, CheckCircle2, AlertCircle, AlertTriangle, RefreshCw, Sparkles } from 'lucide-react';
import type { UserProfile } from '../../../types/database.types';

export interface BiometricEnrollmentPromptModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  user: UserProfile;
}

export const BiometricEnrollmentPromptModal: React.FC<BiometricEnrollmentPromptModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  user,
}) => {
  const { showToast } = useToastStore();
  const [isRegistering, setIsRegistering] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const isWebView = BiometricService.isWebViewOrInAppBrowser();

  const handleRegisterBiometric = async () => {
    if (!user?.id) return;
    setIsRegistering(true);
    setErrorMsg(null);

    try {
      // Bersihkan credential lama jika ada agar registrasi bersih
      BiometricService.resetBiometricEnrollment(user.id);

      const res = await BiometricService.registerBiometric(user.id, user.full_name);
      if (res.success) {
        setIsSuccess(true);
        SoundService.play('SUCCESS');
        showToast(
          'success',
          'Sidik Jari Berhasil Didaftarkan!',
          'Mulai sekarang Anda dapat melakukan presensi instan hanya dengan 1 sentuhan jari.'
        );
        onSuccess();
        setTimeout(() => {
          onClose();
        }, 1500);
      } else {
        setErrorMsg(res.error || 'Pendaftaran sidik jari belum berhasil. Pastikan sensor sidik jari HP Anda aktif.');
        SoundService.play('ERROR');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(`Gagal mendaftarkan sidik jari: ${msg}`);
      SoundService.play('ERROR');
    } finally {
      setIsRegistering(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Daftarkan Sidik Jari HP"
      maxWidth="md"
    >
      <div className="space-y-4 py-1">
        {/* Banner WebView jika terdeteksi */}
        {isWebView && (
          <div className="p-3 rounded-2xl bg-[#F2FBC2] border border-[#DEF022] text-[#0B291F] text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-[#0D5C46] mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold text-[#0B291F]">Perhatian: Browser Internal WhatsApp</p>
              <p className="text-[11px] text-[#4A7364] leading-relaxed">
                Anda membuka aplikasi melalui WhatsApp. Jika sensor sidik jari tidak merespons,
                silakan buka tautan di aplikasi <strong>Google Chrome</strong>.
              </p>
            </div>
          </div>
        )}

        {/* Banner Ilustrasi Sensor Sidik Jari */}
        <div className="text-center space-y-2.5 p-4 rounded-3xl bg-[#EEF9F4] border border-[#D1E7DD]">
          <div className="relative w-16 h-16 mx-auto rounded-3xl bg-[#0D5C46] text-white flex items-center justify-center shadow-md ring-4 ring-[#EBF9C5]">
            <Fingerprint className="w-9 h-9 stroke-[1.8] text-[#DEF022]" />
            <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[#DEF022] text-[#0B291F] flex items-center justify-center text-[10px] ring-2 ring-white font-black">
              <Sparkles className="w-3 h-3" />
            </span>
          </div>

          <div>
            <h3 className="text-base font-black text-[#0B291F] tracking-tight">
              HP Anda Mendukung Sidik Jari!
            </h3>
            <p className="text-xs text-[#4A7364] font-medium mt-0.5">
              Halo Bapak/Ibu <b>{user.full_name}</b>, aktifkan verifikasi biometrik untuk pengalaman presensi sekolah yang lebih cepat dan nyaman.
            </p>
          </div>
        </div>

        {/* Keunggulan Fitur Sidik Jari */}
        <div className="space-y-2.5">
          <div className="p-3 rounded-2xl bg-white border border-[#D1E7DD] shadow-2xs flex items-start gap-3">
            <div className="w-8 h-8 rounded-xl bg-[#EBF9C5] text-[#0B291F] flex items-center justify-center shrink-0 border border-[#DEF022] mt-0.5">
              <Zap className="w-4 h-4 text-[#0D5C46]" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-[#0B291F]">Absensi Instan 1 Sentuhan</h4>
              <p className="text-[11px] text-[#4A7364] font-medium leading-relaxed">
                Tidak perlu antre atau membuka kamera untuk scan poster QR code. Cukup tempelkan jari pada sensor HP Anda di sekolah.
              </p>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-white border border-[#D1E7DD] shadow-2xs flex items-start gap-3">
            <div className="w-8 h-8 rounded-xl bg-[#EEF9F4] text-[#0D5C46] flex items-center justify-center shrink-0 border border-[#D1E7DD] mt-0.5">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-[#0B291F]">Privasi Terjaga di Hardware HP (FIDO2)</h4>
              <p className="text-[11px] text-[#4A7364] font-medium leading-relaxed">
                Data fisik sidik jari Anda disimpan secara terenkripsi di Secure Enclave HP Anda dan <b>tidak pernah dikirim ke server</b>.
              </p>
            </div>
          </div>
        </div>

        {/* Pesan Kesalahan Jika Terjadi Kendala */}
        {errorMsg && (
          <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200/80 text-rose-800 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <span className="font-bold block">Pendaftaran Belum Selesai:</span>
              <p className="text-[11px] font-mono leading-relaxed">{errorMsg}</p>
            </div>
          </div>
        )}

        {/* Status Berhasil */}
        {isSuccess && (
          <div className="p-3.5 rounded-2xl bg-[#EEF9F4] border border-[#D1E7DD] text-[#0B291F] text-xs flex items-center gap-2.5 font-bold animate-fadeIn">
            <CheckCircle2 className="w-5 h-5 text-[#0D5C46] shrink-0" />
            <span>Pendaftaran Berhasil! Menutup jendela...</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <button
            type="button"
            disabled={isRegistering}
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#F4FBF7] hover:bg-[#EEF9F4] active:scale-95 text-[#0B291F] text-xs font-bold transition-all cursor-pointer min-h-11 border border-[#D1E7DD]"
          >
            Nanti Saja
          </button>

          <button
            type="button"
            disabled={isRegistering || isSuccess}
            onClick={handleRegisterBiometric}
            className={`w-full sm:flex-1 py-2.5 px-4 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-2 min-h-11 shadow-xs ${
              isRegistering || isSuccess
                ? 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed'
                : 'bg-[#0D5C46] hover:bg-[#0A4333] text-white active:scale-98 cursor-pointer'
            }`}
          >
            {isRegistering ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin text-[#DEF022]" />
                <span>Menghubungkan ke Sensor HP...</span>
              </>
            ) : isSuccess ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-[#DEF022]" />
                <span>Terdaftar!</span>
              </>
            ) : (
              <>
                <Fingerprint className="w-4 h-4 text-[#DEF022]" />
                <span>Daftarkan Sidik Jari Sekarang</span>
              </>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
};
