import React from 'react';
import { ArrowRight, CalendarPlus, FileWarning, KeyRound, Lock } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import type { BiometricPointsGateResult } from '../../../utils/biometric-gate.utils';
import {
  SagaDeviceShieldIcon,
  SagaFingerprintIcon,
  SagaScanQrIcon,
} from '../../../components/ui/SagaServiceIcons';

export interface AttendanceMethodChoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectBiometric: () => void;
  onSelectQrScan: () => void;
  onSelectSchoolCode?: () => void;
  onSelectReportIncident?: () => void;
  onSelectLeave?: () => void;
  biometricGate?: BiometricPointsGateResult;
}

export const AttendanceMethodChoiceModal: React.FC<AttendanceMethodChoiceModalProps> = ({
  isOpen,
  onClose,
  onSelectBiometric,
  onSelectQrScan,
  onSelectSchoolCode,
  onSelectReportIncident,
  onSelectLeave,
  biometricGate,
}) => {
  const handleSelectSchoolCode = () => {
    onClose();
    if (onSelectSchoolCode) {
      onSelectSchoolCode();
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('smart_absensi_open_school_code'));
    }
  };
  const handleSelectReportIncident = () => {
    onClose();
    if (onSelectReportIncident) {
      onSelectReportIncident();
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('smart_absensi_open_incident'));
    }
  };
  const isBioLocked = Boolean(biometricGate && !biometricGate.isUnlocked);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Pilih Metode Presensi"
      maxWidth="md"
      mobileFullscreen
    >
      <div className="flex flex-col justify-between min-h-full gap-4 py-1">
        <div className="space-y-4">
          <p className="text-sm text-[#4A7364] font-medium leading-relaxed">
            Silakan pilih metode verifikasi kehadiran atau jalur alternatif resmi hari ini:
          </p>

          <div className="space-y-3">
            {/* Metode Utama (Tombol Aksen Bright Lemon): Scan Barcode / QR Code Sekolah */}
            <button
              type="button"
              onClick={() => {
                onClose();
                onSelectQrScan();
              }}
              className="w-full text-left p-4 rounded-2xl border border-[#A3D9C3] bg-[#EEF9F4] hover:border-[#0D5C46] transition-colors active:scale-[0.99] cursor-pointer group flex items-start gap-3.5 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
            >
              <div className="w-12 h-12 rounded-2xl bg-[#0D5C46] text-[#DEF022] flex items-center justify-center shrink-0">
                <SagaScanQrIcon tone="dark" className="w-7 h-7" />
              </div>
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-base font-bold text-[#0D5C46] tracking-tight">
                    Scan Barcode / QR Code
                  </h4>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#0D5C46] text-white shrink-0">
                    Metode Utama
                  </span>
                </div>
                <p className="text-sm text-[#2D4F42] font-normal leading-snug">
                  Pindai poster QR resmi yang terpasang di gerbang masuk atau papan informasi presensi sekolah.
                </p>
                <div className="pt-0.5">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#DEF022] group-hover:bg-[#EBF53B] text-[#0B291F] text-xs font-bold">
                    <span>Buka Kamera Scanner</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </div>
              </div>
            </button>

            {/* Metode Pendukung 1: Absen Sidik Jari HP */}
            <button
              type="button"
              onClick={() => {
                onClose();
                onSelectBiometric();
              }}
              className="w-full text-left p-4 rounded-2xl border border-[#D1E7DD] bg-white hover:border-[#0D5C46] hover:bg-[#F4FBF7] transition-colors active:scale-[0.99] cursor-pointer group flex items-start gap-3.5 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
            >
              <div className="relative w-12 h-12 rounded-2xl bg-[#EEF9F4] border border-[#D1E7DD] flex items-center justify-center shrink-0">
                <SagaFingerprintIcon className={`w-7 h-7 ${isBioLocked ? 'opacity-60' : ''}`} />
                {isBioLocked && (
                  <span className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-[#EBF9C5] border border-[#A3D9C3] text-[#0B291F] flex items-center justify-center">
                    <Lock className="w-3.5 h-3.5" />
                  </span>
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-base font-bold text-[#0B291F] tracking-tight group-hover:text-[#0D5C46] transition-colors">
                    Absen Sidik Jari HP
                  </h4>
                  {isBioLocked && biometricGate ? (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#F2FBC2] text-[#0B291F] border border-[#A3D9C3] shrink-0 inline-flex items-center gap-1 tabular-nums">
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>Terkunci • {biometricGate.currentPoints}/{biometricGate.requiredPoints} Poin</span>
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#EEF9F4] text-[#0D5C46] border border-[#A3D9C3] shrink-0">
                      Cepat &amp; Instan
                    </span>
                  )}
                </div>
                <p className="text-sm text-[#4A7364] font-normal leading-snug">
                  {isBioLocked && biometricGate
                    ? `Kumpulkan minimal ${biometricGate.requiredPoints} poin bulan ini (${biometricGate.currentMonthWib} WIB) atau tukar saldo akumulasi.`
                    : 'Verifikasi instan menggunakan sensor sidik jari smartphone dalam radius area sekolah.'}
                </p>
                <div className="pt-1 flex items-center gap-1.5 text-sm font-bold text-[#0D5C46]">
                  {isBioLocked ? (
                    <>
                      <Lock className="w-4 h-4 shrink-0" />
                      <span>Lihat Syarat Pembukaan ({biometricGate?.remainingPoints} poin lagi)</span>
                    </>
                  ) : (
                    <>
                      <span>Pilih Sidik Jari</span>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                    </>
                  )}
                </div>
              </div>
            </button>

            {/* Metode Pendukung 2: Kode Presensi Sekolah */}
            <button
              type="button"
              onClick={handleSelectSchoolCode}
              className="w-full min-h-11 text-left p-4 rounded-2xl border border-[#D1E7DD] bg-white hover:border-[#0D5C46] hover:bg-[#F4FBF7] transition-colors active:scale-[0.99] cursor-pointer group flex items-start gap-3.5 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
            >
              <div className="w-12 h-12 rounded-2xl bg-[#EEF9F4] border border-[#D1E7DD] text-[#0D5C46] flex items-center justify-center shrink-0">
                <KeyRound className="w-6 h-6" />
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-base font-bold text-[#0B291F] tracking-tight group-hover:text-[#0D5C46] transition-colors">
                    Kode Presensi Sekolah
                  </h4>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#EEF9F4] text-[#0D5C46] border border-[#A3D9C3] shrink-0">
                    Tanpa Kamera
                  </span>
                </div>
                <p className="text-sm text-[#4A7364] font-normal leading-snug">
                  Masukkan kode dinamis harian dari Admin/Operator apabila kamera, sidik jari, atau GPS di dalam ruang terkendala.
                </p>
                <div className="pt-1 flex items-center gap-1.5 text-sm font-bold text-[#0D5C46]">
                  <span>Masukkan Kode Sekolah</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </div>
            </button>

            {/* Jalur Cadangan: Ajukan Kendala Presensi */}
            <button
              type="button"
              onClick={handleSelectReportIncident}
              className="w-full min-h-11 px-4 py-3 rounded-2xl border border-[#D1E7DD] bg-[#F4FBF7] hover:bg-[#EEF9F4] text-left transition-colors cursor-pointer flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white border border-[#D1E7DD] text-[#0D5C46] flex items-center justify-center shrink-0">
                  <FileWarning className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#0B291F]">Ajukan Kendala Presensi</p>
                  <p className="text-xs text-[#4A7364] leading-snug">
                    Kirim laporan kendala + bukti foto terkompresi jika metode di atas belum berhasil.
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#0D5C46] shrink-0" />
            </button>

            {onSelectLeave && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSelectLeave();
                }}
                className="w-full min-h-11 px-4 py-3 rounded-2xl border border-[#D1E7DD] bg-white hover:bg-[#F4FBF7] text-left transition-colors cursor-pointer flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#EEF9F4] border border-[#D1E7DD] text-[#0D5C46] flex items-center justify-center shrink-0">
                    <CalendarPlus className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#0B291F]">Ajukan Izin / Sakit / Cuti</p>
                    <p className="text-xs text-[#4A7364] leading-snug">
                      Kirim permohonan resmi ketidakhadiran atau tugas dinas luar.
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#0D5C46] shrink-0" />
              </button>
            )}
          </div>

          <div className="p-3.5 bg-[#F4FBF7] rounded-xl border border-[#D1E7DD] flex items-start gap-2.5 text-xs text-[#4A7364] font-medium leading-relaxed">
            <SagaDeviceShieldIcon className="w-5 h-5 shrink-0 mt-0.5" />
            <span>
              Seluruh metode presensi terikat pada perangkat HP pribadi Anda yang terdaftar dan aturan hari kerja sekolah.
            </span>
          </div>
        </div>

        <div className="sticky bottom-0 bg-white pt-3 pb-[max(4px,env(safe-area-inset-bottom))] border-t border-[#D1E7DD] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-5 py-3 bg-[#F4FBF7] hover:bg-[#EEF9F4] border border-[#D1E7DD] text-[#0D5C46] text-sm font-bold rounded-xl transition-colors cursor-pointer min-h-12"
          >
            Tutup
          </button>
        </div>
      </div>
    </Modal>
  );
};
