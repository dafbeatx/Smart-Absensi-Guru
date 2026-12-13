import React, { useEffect } from 'react';
import { ArrowLeft, ExternalLink, Download, MonitorPlay } from 'lucide-react';

export interface PengimbasanPresentationModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const PRESENTATION_PATH = './presentasi-pengimbasan/index.html';

export const PengimbasanPresentationModal: React.FC<PengimbasanPresentationModalProps> = ({
  isOpen,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-120 bg-[#F6F5F0] flex flex-col h-dvh w-full overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Bahan Presentasi 3D Pengimbasan Smart Absensi Guru"
    >
      {/* Sticky Top Control Header */}
      <header className="shrink-0 bg-white border-b border-slate-200 px-3 sm:px-5 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Kembali ke Pusat Administrasi"
            className="min-h-11 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Kembali</span>
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <MonitorPlay className="w-4 h-4 text-[#0E5A42] shrink-0" />
              <h2 className="text-xs sm:text-sm font-extrabold text-[#0F2530] truncate">
                Bahan Presentasi 3D (Pengimbasan Smart Absensi)
              </h2>
            </div>
            <p className="text-[11px] text-slate-500 truncate hidden sm:block">
              SMP Terpadu Al-Ittihadiyah · Pemateri: Dafa Maulana, S.Pd · Senin, 14 Desember 2026
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <a
            href={PRESENTATION_PATH}
            download="Presentasi_3D_Pengimbasan_Smart_Absensi.html"
            className="min-h-11 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Download className="w-4 h-4 text-[#0E5A42]" />
            <span className="hidden md:inline">Unduh HTML</span>
          </a>

          <button
            type="button"
            onClick={() => window.open(PRESENTATION_PATH, '_blank', 'noopener,noreferrer')}
            className="min-h-11 px-3.5 rounded-xl bg-[#0E5A42] hover:bg-[#0B4734] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Buka Tab Proyektor</span>
          </button>
        </div>
      </header>

      {/* Embedded Full-Viewport Interactive 3D Presentation */}
      <main className="flex-1 w-full min-h-0 relative bg-[#F6F5F0]">
        <iframe
          src={PRESENTATION_PATH}
          title="Presentasi 3D Interaktif Smart Absensi Guru"
          className="w-full h-full border-0 block bg-[#F6F5F0]"
          allow="geolocation; fullscreen"
        />
      </main>
    </div>
  );
};
