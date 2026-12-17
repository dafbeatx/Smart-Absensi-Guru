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
  connectedLabel = 'Tersambung ke nawasena-platform-siswa.vercel.app',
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
        navigator.clipboard.writeText(activeUrl);
      } else {
        const ta = document.createElement('textarea');
        ta.value = activeUrl;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="flex flex-col h-full min-h-112 space-y-3">
      {/* Control Strip */}
      <div className="bg-white rounded-2xl p-3 border border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200/80">
          <button
            type="button"
            onClick={() => {
              setMode('PORTAL');
              setIsLoaded(false);
            }}
            className={`min-h-10 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              mode === 'PORTAL' ? 'bg-[#0D5C46] text-white' : 'text-slate-700 hover:bg-white'
            }`}
          >
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span>Beranda Siswa</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('GAME');
              setIsLoaded(false);
            }}
            className={`min-h-10 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              mode === 'GAME' ? 'bg-[#0D5C46] text-white' : 'text-slate-700 hover:bg-white'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5 shrink-0" />
            <span>Arena Belajar</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-[#0D5C46]">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span>{connectedLabel}</span>
          </span>

          <button
            type="button"
            onClick={() => {
              setIsLoaded(false);
              setReloadTick((v) => v + 1);
            }}
            aria-label="Muat ulang Nawasena"
            className="min-h-10 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Muat Ulang</span>
          </button>

          <button
            type="button"
            onClick={handleCopyUrl}
            className="min-h-10 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#0D5C46]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Tersalin' : 'Salin Link'}</span>
          </button>

          <a
            href={activeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-10 px-3 rounded-xl bg-[#0D5C46] hover:bg-[#094736] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <span>Layar Penuh</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Embedded Live Frame */}
      <div className="relative flex-1 min-h-[60dvh] rounded-2xl overflow-hidden border border-slate-200 bg-white">
        {!isLoaded && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-slate-50 z-10 p-4 text-center">
            <div className="w-7 h-7 border-3 border-[#0D5C46] border-t-transparent rounded-full animate-spin" />
            <p className="text-xs font-semibold text-slate-600">
              Menghubungkan ke Nawasena Platform Siswa...
            </p>
          </div>
        )}
        <iframe
          key={`${activeUrl}-${reloadTick}`}
          src={activeUrl}
          title="Portal Siswa Nawasena"
          onLoad={() => setIsLoaded(true)}
          className="w-full h-full min-h-[60dvh] border-0"
          allow="clipboard-read; clipboard-write; fullscreen"
        />
      </div>
    </div>
  );
};