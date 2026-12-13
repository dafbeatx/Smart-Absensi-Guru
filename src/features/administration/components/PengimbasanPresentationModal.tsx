import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';

export interface PengimbasanPresentationModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const PRESENTATION_EMBEDDED_URL = './presentasi-pengimbasan/index.html?embedded=1';

export const PengimbasanPresentationModal: React.FC<PengimbasanPresentationModalProps> = ({
  isOpen,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    const onMessage = (e: MessageEvent) => {
      if (e.data && typeof e.data === 'object' && e.data.type === 'SAGA_CLOSE_PRESENTATION') {
        onClose();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('message', onMessage);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('message', onMessage);
    };
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] w-screen h-dvh bg-[#F6F5F0] overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Bahan Presentasi 3D Pengimbasan Smart Absensi Guru"
    >
      <iframe
        src={PRESENTATION_EMBEDDED_URL}
        title="Presentasi 3D Interaktif Smart Absensi Guru"
        className="w-full h-full border-0 block bg-[#F6F5F0]"
        allow="camera; geolocation; fullscreen"
      />
    </div>,
    document.body
  );
};
