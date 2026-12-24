import React from 'react';
import { ArrowRight, FileWarning, KeyRound, Lock } from 'lucide-react';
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
  biometricGate?: BiometricPointsGateResult;
}

export const AttendanceMethodChoiceModal: React.FC<AttendanceMethodChoiceModalProps> = ({
  isOpen,
  onClose,
  onSelectBiometric,
  onSelectQrScan,
  onSelectSchoolCode,
  onSelectReportIncident,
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
          <p className="text-sm text-slate-600 font-medium leading-relaxed">
            Silakan pilih cara verifikasi kehadiran Anda hari ini. Seluruh metode terlindungi oleh validasi radius GPS sekolah:
          </p>

          <div className="space-y-3">
            {/* Opsi 1: Sidik Jari HP (Biometrik) */}
            <button
              type="button"
              onClick={() => {
                onClose();
                onSelectBiometric();
              }}
              className={`w-full text-left p-4 rounded-2xl border shadow-2xs transition-colors active:scale-[0.99] cursor-pointer group flex items-start gap-3.5 focus:outline-none focus:ring-2 focus:ring-[#0D5C46] ${
                isBioLocked
                  ? 'border-slate-200 bg-slate-50/90 hover:border-amber-300'
                  : 'border-slate-200 hover:border-[#0D5C46] bg-white hover:bg-slate-50'
              }`}
            >
              <div className="relative w-12 h-12 rounded-2xl bg-[#F8FAFC] border border-slate-200 flex items-center justify-center shrink-0">
                <SagaFingerprintIcon className={`w-8 h-8 ${isBioLocked ? 'opacity-60' : ''}`} />
                {isBioLocked && (
                  <span className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-amber-100 border border-amber-300 text-amber-800 flex items-center justify-center">
                    <Lock className="w-3.5 h-3.5" />
                  </span>
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-base font-bold text-slate-900 tracking-tight group-hover:text-[#0D5C46] transition-colors">
                    Absen Sidik Jari HP
                  </h4>
                  {isBioLocked && biometricGate ? (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-200 shrink-0 inline-flex items-center gap-1 tabular-nums">
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>Terkunci • {biometricGate.currentPoints}/{biometricGate.requiredPoints} Poin</span>
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-[#0D5C46] border border-emerald-200 shrink-0">
                      Cepat &amp; Instan
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-600 font-normal leading-snug">
                  {isBioLocked && biometricGate
                    ? `Kumpulkan minimal ${biometricGate.requiredPoints} poin bulan ini (${biometricGate.currentMonthWib} WIB) via Scan QR sekolah untuk membuka fitur ini.`
                    : 'Verifikasi instan dengan menempelkan jari pada sensor sidik jari smartphone Anda dalam radius geofence sekolah.'}
                </p>
                <div className={`pt-1 flex items-center gap-1.5 text-sm font-bold ${isBioLocked ? 'text-amber-800' : 'text-[#0D5C46]'}`}>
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

            {/* Opsi 2: Scan Barcode / QR Code Sekolah */}
            <button
              type="button"
              onClick={() => {
                onClose();
                onSelectQrScan();
              }}
              className="w-full text-left p-4 rounded-2xl border border-slate-200 hover:border-[#0D5C46] bg-white hover:bg-slate-50 shadow-2xs transition-colors active:scale-[0.99] cursor-pointer group flex items-start gap-3.5 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
            >
              <div className="w-12 h-12 rounded-2xl bg-[#F8FAFC] border border-slate-200 flex items-center justify-center shrink-0">
                <SagaScanQrIcon className="w-8 h-8" />
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-base font-bold text-slate-900 tracking-tight group-hover:text-[#0D5C46] transition-colors">
                    Scan Barcode / QR Code
                  </h4>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                    Kamera HP
                  </span>
                </div>
                <p className="text-sm text-slate-600 font-normal leading-snug">
                  Pindai poster Barcode / QR Code resmi yang terpasang di gerbang masuk atau papan informasi absensi sekolah.
                </p>
                <div className="pt-1 flex items-center gap-1.5 text-sm font-bold text-[#0D5C46]">
                  <span>Buka Kamera Scanner</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </div>
            </button>

            {/* Opsi 3: Kode Presensi Sekolah (Universal Fallback Tanpa Kamera/Sidik Jari) */}
            <button
              type="button"
              onClick={handleSelectSchoolCode}
              className="w-full min-h-11 text-left p-4 rounded-2xl border border-slate-200 hover:border-[#0D5C46] bg-white hover:bg-slate-50 shadow-2xs transition-colors active:scale-[0.99] cursor-pointer group flex items-start gap-3.5 focus:outline-none focus:ring-2 focus:ring-[#0D5C46]"
            >
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-[#0D5C46] flex items-center justify-center shrink-0">
                <KeyRound className="w-6 h-6" />
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-base font-bold text-slate-900 tracking-tight group-hover:text-[#0D5C46] transition-colors">
                    Kode Presensi Sekolah
                  </h4>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-[#0D5C46] border border-emerald-200 shrink-0">
                    Tanpa Kamera
                  </span>
                </div>
                <p className="text-sm text-slate-600 font-normal leading-snug">
                  Masukkan kode dinamis harian dari Admin/Operator apabila kamera, sidik jari, atau GPS di dalam ruang terkendala.
                </p>
              <div className="pt-1 flex items-center gap-1.5 text-sm font-bold text-[#0D5C46]">
                  <span>Masukkan Kode Sekolah</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </div>
            </button>

            {/* Opsi Cadangan Tenang: Ajukan Kendala Presensi */}
            <button
              type="button"
              onClick={handleSelectReportIncident}
              className="w-full min-h-11 px-4 py-3 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left transition-colors cursor-pointer flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                  <FileWarning className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900">Ajukan Kendala Presensi</p>
                  <p className="text-xs text-slate-600 leading-snug">
                    Kirim laporan kendala + bukti foto terkompresi jika semua cara di atas gagal.
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>
          </div>

          {/* Security / Geofence Info Footer */}
          <div className="p-3.5 bg-[#F8FAFC] rounded-xl border border-slate-200 flex items-start gap-2.5 text-xs text-slate-600 font-medium leading-relaxed">
            <SagaDeviceShieldIcon className="w-5 h-5 shrink-0 mt-0.5" />
            <span>
              Seluruh metode presensi terikat pada perangkat HP pribadi Anda yang terdaftar dan aturan hari kerja sekolah.
            </span>
          </div>
        </div>

        <div className="sticky bottom-0 bg-white pt-3 pb-[max(4px,env(safe-area-inset-bottom))] border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-5 py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold rounded-xl transition-colors cursor-pointer min-h-12"
          >
            Tutup
          </button>
        </div>
      </div>
    </Modal>
  );
};
