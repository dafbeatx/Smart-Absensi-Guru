import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Gamepad2, Globe, RefreshCw } from 'lucide-react';
import { DEFAULT_GAME_PID_URL } from '../../../config/game-pid.config';

export interface NawasenaEmbedFrameProps {
  baseUrl?: string;
  initialMode?: 'PORTAL' | 'GAME';
  connectedLabel?: string;
}

export const NawasenaEmbedFrame: React.FC<NawasenaEmbedFrameProps> = ({
  baseUrl = DEFAULT_GAME_PID_URL,
  initialMode = 'PORTAL',
  connectedLabel = 'Terhubung ke Portal Siswa Nawasena',
}) => {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const [mode, setMode] = useState<'PORTAL' | 'GAME'>(initialMode);
  const [reloadTick, setReloadTick] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);
  const [copied, setCopied] = useState(false);

  const activeUrl = mode === 'GAME' ? `${cleanBase}/game` : `${cleanBase}/`;

  const handleCopyUrl = () => {
    try {
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(activeUrl);
      } else {
        const ta = document.createElement('textarea');
        ta.value = activeUrl;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Abaikan jika browser memblokir clipboard
    }
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 space-y-2.5">
      {/* Panel Kendali Mobile-First */}
      <div className="bg-white rounded-2xl p-3 border border-slate-200 space-y-2.5 shrink-0">
        {/* Pilihan Utama 2 Sisi */}
        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setMode('PORTAL');
              setIsLoaded(false);
            }}
            className={`min-h-11 px-3 rounded-lg text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              mode === 'PORTAL' ? 'bg-[#0D5C46] text-white' : 'text-slate-700 hover:bg-white'
            }`}
          >
            <Globe className="w-4 h-4 shrink-0" />
            <span>Beranda Siswa</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('GAME');
              setIsLoaded(false);
            }}
            className={`min-h-11 px-3 rounded-lg text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              mode === 'GAME' ? 'bg-[#0D5C46] text-white' : 'text-slate-700 hover:bg-white'
            }`}
          >
            <Gamepad2 className="w-4 h-4 shrink-0" />
            <span>Arena Belajar</span>
          </button>
        </div>

        {/* Status Singkat + 3 Tombol Aksi */}
        <div className="flex items-center justify-between gap-2 text-xs text-slate-600 px-0.5">
          <span className="inline-flex items-center gap-1.5 font-medium truncate">
            <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
            <span className="truncate">{connectedLabel}</span>
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => {
              setIsLoaded(false);
              setReloadTick((v) => v + 1);
            }}
            className="min-h-11 px-1.5 sm:px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Muat Ulang</span>
          </button>

          <button
            type="button"
            onClick={handleCopyUrl}
            className="min-h-11 px-1.5 sm:px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer transition-colors"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
            ) : (
              <Copy className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">{copied ? 'Tersalin' : 'Salin Link'}</span>
          </button>

          <a
            href={activeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-11 px-1.5 sm:px-2.5 rounded-xl bg-[#0D5C46] hover:bg-[#094736] text-white text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-colors"
          >
            <span className="truncate">Buka Penuh</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </a>
        </div>
      </div>

      {/* Layar Portal Siswa */}
      <div className="relative flex-1 min-h-0 rounded-2xl overflow-hidden border border-slate-200 bg-white">
        {!isLoaded && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-50 z-10 p-5 text-center">
            <div className="w-8 h-8 border-3 border-[#0D5C46] border-t-transparent rounded-full animate-spin" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-800">Membuka Portal Siswa</p>
              <p className="text-xs text-slate-600">
                Mohon tunggu sebentar, halaman sedang dimuat...
              </p>
            </div>
          </div>
        )}
        <iframe
          key={`${activeUrl}-${reloadTick}`}
          src={activeUrl}
          title="Portal Siswa Nawasena"
          onLoad={() => setIsLoaded(true)}
          className="w-full h-full border-0"
          allow="clipboard-read; clipboard-write; fullscreen"
        />
      </div>
    </div>
  );
};