import React, { useState, useEffect, useRef, useId, useCallback } from 'react';
import { Clock, FileText, HelpCircle, Send, X } from 'lucide-react';
import { GroqAIService } from '../../services/groq-ai.service';
import { isFeatureEnabled } from '../../config/feature-flags.config';
import { useAuthStore } from '../../store/useAuthStore';
import { useBackHandler, BACK_PRIORITIES } from '../../hooks/useBackNavigation';

const AI_LAUNCHER_POS_KEY = 'smart_absensi_ai_launcher_pos_v1';
const AI_LAUNCHER_DISMISSED_KEY = 'smart_absensi_ai_launcher_dismissed_session';
const COMPACT_SIZE = 44;
const EXPANDED_SIZE = 64;
const EDGE_MARGIN = 12;
const DRAG_THRESHOLD_PX = 6;

interface LauncherPosition {
  x: number;
  y: number;
}

const getDefaultLauncherPosition = (): LauncherPosition => {
  if (typeof window === 'undefined') {
    return { x: 280, y: 520 };
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const rightGap = vw >= 640 ? 24 : 14;
  const bottomGap = vw >= 640 ? 24 : 96;
  return {
    x: Math.max(EDGE_MARGIN, vw - COMPACT_SIZE - rightGap),
    y: Math.max(EDGE_MARGIN, vh - COMPACT_SIZE - bottomGap),
  };
};

const clampLauncherPosition = (x: number, y: number, size: number): LauncherPosition => {
  if (typeof window === 'undefined') {
    return { x, y };
  }
  const maxX = Math.max(EDGE_MARGIN, window.innerWidth - size - EDGE_MARGIN);
  const maxY = Math.max(EDGE_MARGIN, window.innerHeight - size - EDGE_MARGIN);
  return {
    x: Math.min(Math.max(EDGE_MARGIN, x), maxX),
    y: Math.min(Math.max(EDGE_MARGIN, y), maxY),
  };
};

const loadInitialLauncherPosition = (): LauncherPosition => {
  if (typeof window === 'undefined') {
    return getDefaultLauncherPosition();
  }
  try {
    const raw = localStorage.getItem(AI_LAUNCHER_POS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed.x === 'number' &&
        Number.isFinite(parsed.x) &&
        typeof parsed.y === 'number' &&
        Number.isFinite(parsed.y)
      ) {
        return clampLauncherPosition(parsed.x, parsed.y, COMPACT_SIZE);
      }
    }
  } catch {
    // ignore storage errors
  }
  return getDefaultLauncherPosition();
};

const GeminiSparkleIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => {
  const gradId = useId();
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="52%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#0D9488" />
        </linearGradient>
      </defs>
      <path
        d="M12 2.25C12.78 7.72 16.28 11.22 21.75 12C16.28 12.78 12.78 16.28 12 21.75C11.22 16.28 7.72 12.78 2.25 12C7.72 11.22 11.22 7.72 12 2.25Z"
        fill={`url(#${gradId})`}
      />
    </svg>
  );
};

interface Message {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string;
}

export const AIAssistantDrawer: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [isLauncherExpanded, setIsLauncherExpanded] = useState(false);
  const [isDismissed, setIsDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return sessionStorage.getItem(AI_LAUNCHER_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [launcherPos, setLauncherPos] = useState<LauncherPosition>(() => loadInitialLauncherPosition());
  const [isDragging, setIsDragging] = useState(false);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      sender: 'ai',
      text: 'Halo! Saya Smart AI Assistant (Groq Engine). Ada yang bisa saya bantu seputar absensi, izin, atau jadwal sekolah hari ini?',
      timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const user = useAuthStore((state) => state.user);
  const inputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const launcherWrapperRef = useRef<HTMLDivElement>(null);
  const dragSessionRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    hasMoved: boolean;
  } | null>(null);
  const suppressNextClickRef = useRef(false);

  // 🛡️ Mobile Hardware & Gesture Back Button Handler
  useBackHandler({
    id: 'ai_assistant_drawer',
    isOpen: isOpen || isLauncherExpanded,
    priority: BACK_PRIORITIES.DRAWER,
    title: 'AI Assistant Drawer',
    onBack: () => {
      if (isOpen) {
        setIsOpen(false);
      } else {
        setIsLauncherExpanded(false);
      }
    },
  });

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  // Clamp launcher inside viewport on window resize / orientation change
  useEffect(() => {
    const handleResize = () => {
      setLauncherPos((prev) => clampLauncherPosition(prev.x, prev.y, COMPACT_SIZE));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Allow external trigger to open AI Assistant even if floating icon was hidden
  useEffect(() => {
    const handleExternalOpen = () => {
      setIsDismissed(false);
      setIsLauncherExpanded(false);
      setIsOpen(true);
      try {
        sessionStorage.removeItem(AI_LAUNCHER_DISMISSED_KEY);
      } catch {
        // ignore
      }
    };
    window.addEventListener('smart_absensi_open_ai_assistant', handleExternalOpen);
    return () => window.removeEventListener('smart_absensi_open_ai_assistant', handleExternalOpen);
  }, []);

  // Collapse expanded Gemini button when tapping outside or pressing Escape
  useEffect(() => {
    if (!isLauncherExpanded || isOpen) return;

    const handleOutsidePointerDown = (e: PointerEvent) => {
      if (launcherWrapperRef.current && !launcherWrapperRef.current.contains(e.target as Node)) {
        setIsLauncherExpanded(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsLauncherExpanded(false);
      }
    };

    document.addEventListener('pointerdown', handleOutsidePointerDown);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isLauncherExpanded, isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      // Auto-focus input when AI drawer opens
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 100);
      return () => {
        window.removeEventListener('keydown', handleKeyDown);
        clearTimeout(timer);
      };
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isLoading, isOpen]);

  const persistLauncherPosition = useCallback((pos: LauncherPosition) => {
    try {
      localStorage.setItem(AI_LAUNCHER_POS_KEY, JSON.stringify(pos));
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleLauncherPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-ai-dismiss="true"]')) {
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    e.currentTarget.setPointerCapture(e.pointerId);
    dragSessionRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: launcherPos.x,
      originY: launcherPos.y,
      hasMoved: false,
    };
  };

  const handleLauncherPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragSessionRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.hasMoved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
      drag.hasMoved = true;
      setIsDragging(true);
    }

    if (drag.hasMoved) {
      const next = clampLauncherPosition(drag.originX + dx, drag.originY + dy, COMPACT_SIZE);
      setLauncherPos(next);
    }
  };

  const finishLauncherDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragSessionRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (drag.hasMoved) {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      const finalPos = clampLauncherPosition(drag.originX + dx, drag.originY + dy, COMPACT_SIZE);
      setLauncherPos(finalPos);
      persistLauncherPosition(finalPos);
      suppressNextClickRef.current = true;
      setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 100);
    }

    dragSessionRef.current = null;
    setIsDragging(false);
  };

  const handleLauncherTap = () => {
    if (suppressNextClickRef.current) return;
    if (!isLauncherExpanded) {
      setIsLauncherExpanded(true);
    } else {
      setIsLauncherExpanded(false);
      setIsOpen(true);
    }
  };

  const handleDismissLauncher = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setIsLauncherExpanded(false);
    setIsDismissed(true);
    try {
      sessionStorage.setItem(AI_LAUNCHER_DISMISSED_KEY, '1');
    } catch {
      // ignore
    }
  };

  if (!isFeatureEnabled('ENABLE_AI_ASSISTANT')) {
    return null;
  }

  const handleSendMessage = async (customPrompt?: string) => {
    const textToSend = customPrompt || inputText;
    if (!textToSend.trim() || isLoading) return;

    const timeStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const userMsg: Message = {
      id: 'msg_' + Date.now(),
      sender: 'user',
      text: textToSend,
      timestamp: timeStr,
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!customPrompt) setInputText('');
    setIsLoading(true);

    try {
      const response = await GroqAIService.askSmartAssistant(textToSend, user?.role || 'GURU');
      const aiMsg: Message = {
        id: 'ai_' + Date.now(),
        sender: 'ai',
        text: response,
        timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch {
      const errorMsg: Message = {
        id: 'err_' + Date.now(),
        sender: 'ai',
        text: 'Mohon maaf, terjadi kendala saat terhubung ke AI Engine. Silakan coba lagi.',
        timestamp: timeStr,
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const currentSize = isLauncherExpanded ? EXPANDED_SIZE : COMPACT_SIZE;
  const renderedPos = isLauncherExpanded
    ? clampLauncherPosition(
        launcherPos.x - (EXPANDED_SIZE - COMPACT_SIZE) / 2,
        launcherPos.y - (EXPANDED_SIZE - COMPACT_SIZE) / 2,
        EXPANDED_SIZE
      )
    : launcherPos;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const placeDismissLeft = renderedPos.x + EXPANDED_SIZE / 2 > vw * 0.72;
  const placeDismissBottom = renderedPos.y < 36 || renderedPos.y + EXPANDED_SIZE / 2 < vh * 0.14;

  const dismissPosClass = [
    placeDismissBottom ? '-bottom-2' : '-top-2',
    placeDismissLeft ? '-left-2' : '-right-2',
  ].join(' ');

  return (
    <>
      {/* Draggable Floating Gemini AI Launcher (Compact -> Expand + Dismiss X on Tap) */}
      {!isOpen && !isDismissed && (
        <div
          ref={launcherWrapperRef}
          onPointerDown={handleLauncherPointerDown}
          onPointerMove={handleLauncherPointerMove}
          onPointerUp={finishLauncherDrag}
          onPointerCancel={finishLauncherDrag}
          style={{
            left: `${renderedPos.x}px`,
            top: `${renderedPos.y}px`,
            width: `${currentSize}px`,
            height: `${currentSize}px`,
            touchAction: 'none',
          }}
          className={`fixed z-40 select-none ${
            isDragging
              ? 'cursor-grabbing'
              : 'transition-[left,top,width,height] duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)]'
          }`}
        >
          <button
            type="button"
            onClick={handleLauncherTap}
            aria-expanded={isLauncherExpanded}
            aria-label={isLauncherExpanded ? 'Buka Tanya AI' : 'Perbesar ikon Tanya AI'}
            title={
              isLauncherExpanded
                ? 'Ketuk lagi untuk buka chat AI'
                : 'Tanya AI (geser untuk pindah posisi)'
            }
            className={`w-full h-full rounded-full bg-white hover:bg-slate-50 border flex items-center justify-center cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-[#0D5C46] transition-all duration-200 ${
              isLauncherExpanded
                ? 'border-[#0D5C46]/40 shadow-[0_10px_28px_rgba(15,23,42,0.22)] ring-4 ring-[#0D5C46]/10'
                : 'border-slate-200 shadow-lg active:scale-95'
            }`}
          >
            <GeminiSparkleIcon
              className={`transition-all duration-200 ${
                isLauncherExpanded ? 'w-9 h-9' : 'w-6 h-6'
              }`}
            />
          </button>

          {isLauncherExpanded && (
            <button
              type="button"
              data-ai-dismiss="true"
              onClick={handleDismissLauncher}
              aria-label="Hilangkan ikon Gemini AI"
              title="Hilangkan ikon"
              className={`absolute ${dismissPosClass} w-7 h-7 rounded-full bg-[#0F172A] hover:bg-rose-600 active:scale-90 text-white border-2 border-white shadow-md flex items-center justify-center cursor-pointer transition-colors`}
            >
              <X className="w-3.5 h-3.5" strokeWidth={2.5} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Drawer Overlay with Backdrop Click to Exit */}
      {isOpen && (
        <div
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md h-dvh shadow-2xl flex flex-col justify-between border-l border-slate-200"
          >
            {/* Header */}
            <div className="bg-[#0D5C46] text-white p-4 pt-[max(16px,env(safe-area-inset-top))] flex items-center justify-between shadow-sm shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-white flex items-center justify-center shadow-xs shrink-0">
                  <GeminiSparkleIcon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-sm tracking-tight flex items-center gap-1.5 flex-wrap">
                    <span>Tanya AI</span>
                    <span className="px-1.5 py-0.5 bg-white/15 text-emerald-50 text-[10px] font-semibold rounded-full border border-white/25">
                      Smart Assistant
                    </span>
                  </h3>
                  <p className="text-xs text-emerald-100 font-normal truncate">Asisten Pintar Presensi Sekolah</p>
                </div>
              </div>

              {/* Prominent Easy Close Button for Smartphones */}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="min-h-11 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 active:scale-95 text-white flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer border border-white/20 shrink-0"
                aria-label="Tutup Chat AI"
              >
                <X className="w-4 h-4" />
                <span>Tutup</span>
              </button>
            </div>

            {/* Quick Suggestion Chips */}
            <div className="p-3 bg-slate-50 border-b border-slate-200 flex gap-2 overflow-x-auto text-xs shrink-0">
              <button
                type="button"
                onClick={() => handleSendMessage('Bagaimana cara absen jika barcode direject?')}
                className="min-h-9 px-3 py-1.5 bg-white hover:bg-emerald-50 text-slate-700 hover:text-[#0D5C46] border border-slate-200 rounded-full shrink-0 font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <HelpCircle className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
                <span>Barcode Direject?</span>
              </button>
              <button
                type="button"
                onClick={() => handleSendMessage('Berapa jam batas masuk terhitung tepat waktu?')}
                className="min-h-9 px-3 py-1.5 bg-white hover:bg-emerald-50 text-slate-700 hover:text-[#0D5C46] border border-slate-200 rounded-full shrink-0 font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <Clock className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
                <span>Batas Jam Absen</span>
              </button>
              <button
                type="button"
                onClick={() => handleSendMessage('Bagaimana prosedur permohonan izin cuti?')}
                className="min-h-9 px-3 py-1.5 bg-white hover:bg-emerald-50 text-slate-700 hover:text-[#0D5C46] border border-slate-200 rounded-full shrink-0 font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
                <span>Alur Cuti</span>
              </button>
            </div>

            {/* Messages Body */}
            <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-slate-50/50 min-h-0">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm leading-relaxed shadow-xs ${
                      msg.sender === 'user'
                        ? 'bg-[#0D5C46] text-white font-medium rounded-br-none'
                        : 'bg-white text-slate-800 border border-slate-200 rounded-bl-none'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.text}</p>
                    <span
                      className={`text-[10px] block text-right mt-1 ${
                        msg.sender === 'user' ? 'text-emerald-100' : 'text-slate-400'
                      }`}
                    >
                      {msg.timestamp}
                    </span>
                  </div>
                </div>
              ))}
              {isLoading && (
                <div className="flex justify-start" aria-live="polite" aria-busy="true">
                  <div className="bg-white text-slate-600 border border-slate-200 rounded-2xl rounded-bl-none px-4 py-2.5 text-xs flex items-center gap-2">
                    <span className="w-2 h-2 bg-[#0D5C46] rounded-full animate-pulse" aria-hidden="true" />
                    <span>AI sedang berpikir...</span>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Footer Input Box & Mobile Exit Button */}
            <div className="p-3 pb-[max(12px,env(safe-area-inset-bottom))] bg-white border-t border-slate-200 space-y-2 shrink-0">
              <div className="flex gap-2 items-center">
                <label htmlFor="ai-assistant-input-field" className="sr-only">
                  Tulis pertanyaan atau pesan untuk Smart AI Assistant
                </label>
                <input
                  id="ai-assistant-input-field"
                  ref={inputRef}
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                  placeholder="Tulis pertanyaan seputar absensi..."
                  aria-label="Tulis pertanyaan atau pesan untuk Smart AI Assistant"
                  className="flex-1 min-h-11 bg-slate-100 text-slate-800 text-base sm:text-sm px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0D5C46] font-medium"
                />
                <button
                  type="button"
                  onClick={() => handleSendMessage()}
                  disabled={isLoading || !inputText.trim()}
                  aria-label="Kirim Pesan ke Smart AI Assistant"
                  aria-busy={isLoading ? true : undefined}
                  aria-live={isLoading ? 'polite' : undefined}
                  className="min-h-11 bg-[#0D5C46] hover:bg-[#094736] disabled:opacity-50 text-white font-bold px-4 py-2.5 rounded-xl text-xs transition-colors cursor-pointer flex items-center gap-1.5 shrink-0"
                >
                  {isLoading ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" aria-hidden="true" />
                      <span className="sr-only">Sedang mengirim...</span>
                      <span>Kirim</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Kirim</span>
                    </>
                  )}
                </button>
              </div>
              <div className="flex justify-between items-center text-[11px] text-slate-500 px-1 pt-0.5">
                <span>Tekan Esc atau ketuk luar untuk keluar</span>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="text-slate-600 hover:text-slate-900 font-bold underline cursor-pointer"
                >
                  Tutup Chat AI
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
