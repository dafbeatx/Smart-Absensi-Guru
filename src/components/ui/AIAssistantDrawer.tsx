import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Clock,
  FileText,
  HelpCircle,
  Mic,
  MicOff,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { GroqAIService } from '../../services/groq-ai.service';
import { isFeatureEnabled } from '../../config/feature-flags.config';
import { useAuthStore } from '../../store/useAuthStore';
import { useBackHandler, BACK_PRIORITIES } from '../../hooks/useBackNavigation';

const AI_LAUNCHER_POS_KEY = 'smart_absensi_ai_launcher_pos_v3';
const AI_LAUNCHER_DISMISSED_KEY = 'smart_absensi_ai_launcher_dismissed_session';
const SAGA_VOICE_PREFS_KEY = 'smart_absensi_saga_voice_prefs_v1';
const COMPACT_SIZE = 40;
const EXPANDED_SIZE = 54;
const EDGE_MARGIN = 12;
const DRAG_THRESHOLD_PX = 6;

interface LauncherPosition {
  x: number;
  y: number;
}

interface SagaVoicePrefs {
  ttsEnabled: boolean;
  twoWayConvo: boolean;
  voiceURI: string;
  rate: number;
  pitch: number;
  preset: 'ramah' | 'wibawa' | 'ceria' | 'pelan' | 'custom';
}

const VOICE_PRESETS: Record<'ramah' | 'wibawa' | 'ceria' | 'pelan', { label: string; rate: number; pitch: number }> = {
  ramah: { label: 'Ramah', rate: 1.0, pitch: 1.0 },
  wibawa: { label: 'Wibawa', rate: 0.92, pitch: 0.8 },
  ceria: { label: 'Ceria', rate: 1.12, pitch: 1.18 },
  pelan: { label: 'Pelan', rate: 0.86, pitch: 0.95 },
};

const DEFAULT_VOICE_PREFS: SagaVoicePrefs = {
  ttsEnabled: true,
  twoWayConvo: true,
  voiceURI: '',
  rate: 1.0,
  pitch: 1.0,
  preset: 'ramah',
};

interface SpeechRecognitionAlternativeLike {
  transcript?: string;
  confidence?: number;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

const getSpeechRecognitionCtor = (): SpeechRecognitionCtor | null => {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
};

const getDefaultLauncherPosition = (): LauncherPosition => {
  if (typeof window === 'undefined') return { x: 280, y: 520 };
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const rightGap = vw >= 640 ? 24 : 12;
  const bottomGap = vw >= 640 ? 24 : 80;
  return {
    x: Math.max(EDGE_MARGIN, vw - COMPACT_SIZE - rightGap),
    y: Math.max(EDGE_MARGIN, vh - COMPACT_SIZE - bottomGap),
  };
};

const clampLauncherPosition = (x: number, y: number, size: number): LauncherPosition => {
  if (typeof window === 'undefined') return { x, y };
  const maxX = Math.max(EDGE_MARGIN, window.innerWidth - size - EDGE_MARGIN);
  const maxY = Math.max(EDGE_MARGIN, window.innerHeight - size - EDGE_MARGIN);
  return {
    x: Math.min(Math.max(EDGE_MARGIN, x), maxX),
    y: Math.min(Math.max(EDGE_MARGIN, y), maxY),
  };
};

const loadInitialLauncherPosition = (): LauncherPosition => {
  if (typeof window === 'undefined') return getDefaultLauncherPosition();
  try {
    const raw = localStorage.getItem(AI_LAUNCHER_POS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p.x === 'number' && Number.isFinite(p.x) && typeof p.y === 'number' && Number.isFinite(p.y)) {
        return clampLauncherPosition(p.x, p.y, COMPACT_SIZE);
      }
    }
  } catch { /* ignore */ }
  return getDefaultLauncherPosition();
};

const loadVoicePrefs = (): SagaVoicePrefs => {
  if (typeof window === 'undefined') return DEFAULT_VOICE_PREFS;
  try {
    const raw = localStorage.getItem(SAGA_VOICE_PREFS_KEY);
    if (!raw) return DEFAULT_VOICE_PREFS;
    const p = JSON.parse(raw);
    if (p && typeof p === 'object') {
      return {
        ttsEnabled: typeof p.ttsEnabled === 'boolean' ? p.ttsEnabled : true,
        twoWayConvo: typeof p.twoWayConvo === 'boolean' ? p.twoWayConvo : true,
        voiceURI: typeof p.voiceURI === 'string' ? p.voiceURI : '',
        rate: Math.min(1.4, Math.max(0.7, Number(p.rate) || 1.0)),
        pitch: Math.min(1.5, Math.max(0.6, Number(p.pitch) || 1.0)),
        preset: p.preset === 'ramah' || p.preset === 'wibawa' || p.preset === 'ceria' || p.preset === 'pelan' ? p.preset : 'ramah',
      };
    }
  } catch { /* ignore */ }
  return DEFAULT_VOICE_PREFS;
};

const SagaEmblemIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="10" fill="#0D5C46" />
    <circle cx="12" cy="12" r="7.5" stroke="#DEF022" strokeWidth="1.25" strokeDasharray="3 2" />
    <path d="M12 6.5C12.55 9.65 14.35 11.45 17.5 12C14.35 12.55 12.55 14.35 12 17.5C11.45 14.35 9.65 12.55 6.5 12C9.65 11.45 11.45 9.65 12 6.5Z" fill="#DEF022" />
  </svg>
);

interface Message {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string;
}

interface SuggestedPromptItem {
  label: string;
  prompt: string;
  category: string;
  icon: 'qr' | 'clock' | 'file' | 'shield' | 'offline';
}

const getSuggestedPrompts = (role?: string): SuggestedPromptItem[] => {
  if (!role) {
    return [
      { label: 'Cara Login & PIN Default', prompt: 'Bagaimana cara login menggunakan NPP dan apa PIN default akun baru?', category: 'Panduan Awal', icon: 'shield' },
      { label: 'Scan QR Poster (500m)', prompt: 'Apa kelebihan Scan QR Poster pintu sekolah dengan toleransi radius 500 meter?', category: 'Metode Presensi', icon: 'qr' },
      { label: 'Absen Saat Sinyal Mati', prompt: 'Apakah guru tetap bisa absen jika WiFi atau internet sekolah sedang putus?', category: 'Mode Offline', icon: 'offline' },
      { label: 'Izin GPS & Notifikasi', prompt: 'Mengapa sistem mewajibkan izin lokasi GPS, kamera, dan notifikasi?', category: 'Keamanan', icon: 'clock' },
    ];
  }
  if (role === 'ADMIN' || role === 'OPERATOR' || role === 'KEPSEK') {
    return [
      { label: 'Cegah Fake GPS & Duplikasi', prompt: 'Bagaimana sistem mencegah Fake GPS dan sanitasi koordinat tidak valid?', category: 'Keamanan', icon: 'shield' },
      { label: 'Scan Poster 500m vs Biometrik', prompt: 'Apa perbedaan buffer 500m pada QR Poster pintu dengan Sidik Jari HP WebAuthn?', category: 'Kebijakan', icon: 'qr' },
      { label: 'Koreksi Soal & Ekspor PDF', prompt: 'Bagaimana alur koreksi soal ujian PG/Esai dan ekspor laporan resmi PDF/Excel?', category: 'Akademik & Laporan', icon: 'file' },
      { label: 'Jam Kerja & Aturan Pulang', prompt: 'Berapa batas jam masuk tepat waktu dan jam pulang Senin sampai Jumat?', category: 'Jadwal', icon: 'clock' },
    ];
  }
  return [
    { label: 'Kenapa Barcode Direject?', prompt: 'Bagaimana cara absen jika barcode direject atau GPS terbaca di luar radius?', category: 'Solusi Cepat', icon: 'qr' },
    { label: 'Syarat 200 Poin Sidik Jari', prompt: 'Bagaimana cara membuka fitur Sidik Jari HP WebAuthn minimal 200 poin per bulan?', category: 'Gamifikasi', icon: 'shield' },
    { label: 'Absen Offline Tanpa WiFi', prompt: 'Bagaimana cara kerja antrean offline IndexedDB saat sinyal sekolah melemah?', category: 'Mode Offline', icon: 'offline' },
    { label: 'Alur Izin, Cuti & Koreksi', prompt: 'Bagaimana prosedur pengajuan izin, cuti, atau koreksi absen harian?', category: 'Administrasi', icon: 'file' },
  ];
};

export const AIAssistantDrawer: React.FC = () => {
  const user = useAuthStore((state) => state.user);
  const [isOpen, setIsOpen] = useState(false);
  const [isLauncherExpanded, setIsLauncherExpanded] = useState(false);
  const [isDismissed, setIsDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try { return sessionStorage.getItem(AI_LAUNCHER_DISMISSED_KEY) === '1'; } catch { return false; }
  });
  const [launcherPos, setLauncherPos] = useState<LauncherPosition>(() => loadInitialLauncherPosition());
  const [isDragging, setIsDragging] = useState(false);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [voicePrefs, setVoicePrefs] = useState<SagaVoicePrefs>(() => loadVoicePrefs());
  const [showVoiceSettings, setShowVoiceSettings] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceErrorMsg, setVoiceErrorMsg] = useState('');
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);

  const starterSuggestions = useMemo(() => getSuggestedPrompts(user?.role), [user?.role]);

  const [messages, setMessages] = useState<Message[]>(() => [
    {
      id: '1',
      sender: 'ai',
      text: 'Halo! Saya SAGA (Smart Absensi Guru Assistant). Agar tidak ketinggalan pertanyaan, silakan pilih pertanyaan saran di bawah, ketik langsung, atau ketuk Mikrofon untuk saling bercakap dengan suara.',
      timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const inputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const launcherWrapperRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speakingUntilRef = useRef<number>(0);
  const resumeListenTimerRef = useRef<number | null>(null);
  const isOpenRef = useRef<boolean>(isOpen);
  const voicePrefsRef = useRef<SagaVoicePrefs>(voicePrefs);
  const handleSendRef = useRef<(customPrompt?: string, fromVoice?: boolean) => Promise<void>>(async () => {});
  const dragSessionRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number; hasMoved: boolean } | null>(null);
  const suppressNextClickRef = useRef(false);

  isOpenRef.current = isOpen;
  voicePrefsRef.current = voicePrefs;

  useEffect(() => {
    try { localStorage.setItem(SAGA_VOICE_PREFS_KEY, JSON.stringify(voicePrefs)); } catch { /* ignore */ }
  }, [voicePrefs]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    const syncVoices = () => {
      const list = window.speechSynthesis.getVoices?.() || [];
      const sorted = [...list].sort((a, b) => {
        const aId = /id[-_]?id|indonesian/i.test(`${a.lang} ${a.name}`) ? 0 : 1;
        const bId = /id[-_]?id|indonesian/i.test(`${b.lang} ${b.name}`) ? 0 : 1;
        return aId !== bId ? aId - bId : a.name.localeCompare(b.name);
      });
      setAvailableVoices(sorted);
    };
    syncVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', syncVoices);
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', syncVoices);
  }, []);

  const stopVoiceCapture = useCallback(() => {
    if (resumeListenTimerRef.current !== null) {
      window.clearTimeout(resumeListenTimerRef.current);
      resumeListenTimerRef.current = null;
    }
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try { if (rec.abort) { rec.abort(); } else { rec.stop(); } } catch { /* ignore */ }
    }
    setIsListening(false);
    setInterimTranscript('');
  }, []);

  const stopSpeechOutput = useCallback(() => {
    speakingUntilRef.current = 0;
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    }
    setIsSpeaking(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopVoiceCapture();
      stopSpeechOutput();
      setVoiceErrorMsg('');
    }
  }, [isOpen, stopVoiceCapture, stopSpeechOutput]);

  useEffect(() => () => { stopVoiceCapture(); stopSpeechOutput(); }, [stopVoiceCapture, stopSpeechOutput]);

  useBackHandler({
    id: 'ai_assistant_drawer',
    isOpen: isOpen || isLauncherExpanded,
    priority: BACK_PRIORITIES.DRAWER,
    title: 'Tanya SAGA',
    onBack: () => { if (isOpen) setIsOpen(false); else setIsLauncherExpanded(false); },
  });

  const scrollToBottom = () => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); };

  useEffect(() => {
    const handleResize = () => setLauncherPos((prev) => clampLauncherPosition(prev.x, prev.y, COMPACT_SIZE));
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const handleExternalOpen = () => {
      setIsDismissed(false);
      setIsLauncherExpanded(false);
      setIsOpen(true);
      try { sessionStorage.removeItem(AI_LAUNCHER_DISMISSED_KEY); } catch { /* ignore */ }
    };
    window.addEventListener('smart_absensi_open_ai_assistant', handleExternalOpen);
    return () => window.removeEventListener('smart_absensi_open_ai_assistant', handleExternalOpen);
  }, []);

  useEffect(() => {
    if (!isLauncherExpanded || isOpen) return;
    const handleOutsidePointerDown = (e: PointerEvent) => {
      if (launcherWrapperRef.current && !launcherWrapperRef.current.contains(e.target as Node)) setIsLauncherExpanded(false);
    };
    const handleEscape = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsLauncherExpanded(false); };
    document.addEventListener('pointerdown', handleOutsidePointerDown);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isLauncherExpanded, isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsOpen(false); };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      const timer = setTimeout(() => inputRef.current?.focus(), 100);
      return () => { window.removeEventListener('keydown', handleKeyDown); clearTimeout(timer); };
    }
  }, [isOpen]);

  useEffect(() => { if (isOpen) scrollToBottom(); }, [messages, isLoading, isOpen]);

  const startVoiceCapture = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceErrorMsg('Browser ini belum mendukung mikrofon bicara (gunakan Chrome / Edge). Anda tetap bisa mendengarkan audio jawaban SAGA.');
      return;
    }
    stopSpeechOutput();
    stopVoiceCapture();
    setVoiceErrorMsg('');
    try {
      const rec = new Ctor();
      rec.lang = 'id-ID';
      rec.continuous = false;
      rec.interimResults = true;
      let handledFinal = false;
      rec.onresult = (event) => {
        if (performance.now() < speakingUntilRef.current) return;
        const idx = event.results.length - 1;
        const last = idx >= 0 ? event.results[idx] : undefined;
        const transcript = String(last?.[0]?.transcript || '').trim();
        if (!transcript) return;
        setInterimTranscript(transcript);
        if (last?.isFinal && !handledFinal) {
          handledFinal = true;
          stopVoiceCapture();
          void handleSendRef.current(transcript, true);
        }
      };
      rec.onerror = (ev) => {
        const err = ev?.error || '';
        if (err === 'not-allowed' || err === 'service-not-allowed') setVoiceErrorMsg('Izin mikrofon ditolak browser.');
        else if (err === 'no-speech') setVoiceErrorMsg('Suara belum terdengar jelas. Ketuk mikrofon lalu bicara langsung.');
        else if (err === 'network') setVoiceErrorMsg('Pengenalan suara membutuhkan koneksi internet stabil.');
        stopVoiceCapture();
      };
      rec.onend = () => { recognitionRef.current = null; setIsListening(false); setInterimTranscript(''); };
      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setVoiceErrorMsg('Mikrofon tidak dapat diaktifkan pada perangkat ini.');
      stopVoiceCapture();
    }
  }, [stopSpeechOutput, stopVoiceCapture]);

  const speakText = useCallback((text: string, autoContinueMic: boolean = false) => {
    if (typeof window === 'undefined' || !window.speechSynthesis || !text.trim()) return;
    try {
      stopVoiceCapture();
      window.speechSynthesis.cancel();
      const clean = text.replace(/[*_#`]/g, '').replace(/\s+/g, ' ').trim();
      if (!clean) return;
      const utt = new SpeechSynthesisUtterance(clean);
      const prefs = voicePrefsRef.current;
      const voices = window.speechSynthesis.getVoices?.() || [];
      let picked = prefs.voiceURI ? voices.find((v) => v.voiceURI === prefs.voiceURI || v.name === prefs.voiceURI) || null : null;
      if (!picked) picked = voices.find((v) => /id[-_]?id|indonesian/i.test(`${v.lang} ${v.name}`)) || null;
      if (picked) { utt.voice = picked; utt.lang = picked.lang || 'id-ID'; } else { utt.lang = 'id-ID'; }
      utt.rate = Math.min(1.4, Math.max(0.7, prefs.rate));
      utt.pitch = Math.min(1.5, Math.max(0.6, prefs.pitch));
      speakingUntilRef.current = performance.now() + Math.min(15000, Math.max(2500, (clean.length * 75) / utt.rate));
      setIsSpeaking(true);
      const finishAudio = () => {
        speakingUntilRef.current = performance.now() + 900;
        setIsSpeaking(false);
        if (autoContinueMic && isOpenRef.current && voicePrefsRef.current.twoWayConvo && getSpeechRecognitionCtor()) {
          resumeListenTimerRef.current = window.setTimeout(() => {
            if (isOpenRef.current && voicePrefsRef.current.twoWayConvo) startVoiceCapture();
          }, 450);
        }
      };
      utt.onend = finishAudio;
      utt.onerror = () => { speakingUntilRef.current = 0; setIsSpeaking(false); };
      window.speechSynthesis.speak(utt);
    } catch { setIsSpeaking(false); }
  }, [startVoiceCapture, stopVoiceCapture]);

  const handleSendMessage = async (customPrompt?: string, fromVoice: boolean = false) => {
    const textToSend = (customPrompt ?? inputText).trim();
    if (!textToSend || isLoading) return;
    const timeStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const userMsg: Message = { id: 'msg_' + Date.now(), sender: 'user', text: textToSend, timestamp: timeStr };
    const historyPayload = messages.filter((m) => m.id !== '1').slice(-6).map((m) => ({
      role: (m.sender === 'user' ? 'user' : 'assistant') as 'user' | 'assistant',
      content: m.text,
    }));
    setMessages((prev) => [...prev, userMsg]);
    if (!customPrompt) setInputText('');
    setIsLoading(true);
    try {
      const response = await GroqAIService.askSmartAssistant(textToSend, user?.role || 'TAMU', historyPayload);
      const aiMsg: Message = {
        id: 'ai_' + Date.now(),
        sender: 'ai',
        text: response,
        timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, aiMsg]);
      if (voicePrefsRef.current.ttsEnabled) speakText(response, fromVoice && voicePrefsRef.current.twoWayConvo);
    } catch {
      const errText = 'Mohon maaf, terjadi kendala saat terhubung ke SAGA Engine. Silakan coba lagi.';
      setMessages((prev) => [...prev, { id: 'err_' + Date.now(), sender: 'ai', text: errText, timestamp: timeStr }]);
    } finally {
      setIsLoading(false);
    }
  };

  handleSendRef.current = handleSendMessage;

  const persistLauncherPosition = useCallback((pos: LauncherPosition) => {
    try { localStorage.setItem(AI_LAUNCHER_POS_KEY, JSON.stringify(pos)); } catch { /* ignore */ }
  }, []);

  const handleLauncherPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-ai-dismiss="true"]')) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragSessionRef.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, originX: launcherPos.x, originY: launcherPos.y, hasMoved: false };
  };

  const handleLauncherPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragSessionRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.hasMoved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) { drag.hasMoved = true; setIsDragging(true); }
    if (drag.hasMoved) setLauncherPos(clampLauncherPosition(drag.originX + dx, drag.originY + dy, COMPACT_SIZE));
  };

  const finishLauncherDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragSessionRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (drag.hasMoved) {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      const finalPos = clampLauncherPosition(drag.originX + dx, drag.originY + dy, COMPACT_SIZE);
      setLauncherPos(finalPos);
      persistLauncherPosition(finalPos);
      suppressNextClickRef.current = true;
      setTimeout(() => { suppressNextClickRef.current = false; }, 100);
    }
    dragSessionRef.current = null;
    setIsDragging(false);
  };

  const handleLauncherTap = () => {
    if (suppressNextClickRef.current) return;
    if (!isLauncherExpanded) setIsLauncherExpanded(true);
    else { setIsLauncherExpanded(false); setIsOpen(true); }
  };

  const handleDismissLauncher = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setIsLauncherExpanded(false);
    setIsDismissed(true);
    try { sessionStorage.setItem(AI_LAUNCHER_DISMISSED_KEY, '1'); } catch { /* ignore */ }
  };

  if (!isFeatureEnabled('ENABLE_AI_ASSISTANT')) return null;

  const currentSize = isLauncherExpanded ? EXPANDED_SIZE : COMPACT_SIZE;
  const renderedPos = isLauncherExpanded
    ? clampLauncherPosition(launcherPos.x - (EXPANDED_SIZE - COMPACT_SIZE) / 2, launcherPos.y - (EXPANDED_SIZE - COMPACT_SIZE) / 2, EXPANDED_SIZE)
    : launcherPos;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const dismissPosClass = [
    renderedPos.y < 36 || renderedPos.y + EXPANDED_SIZE / 2 < vh * 0.14 ? '-bottom-2' : '-top-2',
    renderedPos.x + EXPANDED_SIZE / 2 > vw * 0.72 ? '-left-2' : '-right-2',
  ].join(' ');

  const renderSuggestionIcon = (icon: SuggestedPromptItem['icon']) => {
    switch (icon) {
      case 'qr': return <HelpCircle className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />;
      case 'clock': return <Clock className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />;
      case 'shield': return <ShieldCheck className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />;
      case 'offline': return <WifiOff className="w-3.5 h-3.5 text-[#4A7364] shrink-0" />;
      default: return <FileText className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />;
    }
  };

  const applyPreset = (presetKey: 'ramah' | 'wibawa' | 'ceria' | 'pelan') => {
    const p = VOICE_PRESETS[presetKey];
    setVoicePrefs((prev) => ({ ...prev, preset: presetKey, rate: p.rate, pitch: p.pitch }));
  };

  return (
    <>
      {!isOpen && !isDismissed && (
        <div
          ref={launcherWrapperRef}
          onPointerDown={handleLauncherPointerDown}
          onPointerMove={handleLauncherPointerMove}
          onPointerUp={finishLauncherDrag}
          onPointerCancel={finishLauncherDrag}
          style={{ left: `${renderedPos.x}px`, top: `${renderedPos.y}px`, width: `${currentSize}px`, height: `${currentSize}px`, touchAction: 'none' }}
          className={`fixed z-40 select-none ${isDragging ? 'cursor-grabbing' : 'transition-[left,top,width,height] duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)]'}`}
        >
          <button
            type="button"
            onClick={handleLauncherTap}
            aria-expanded={isLauncherExpanded}
            aria-label={isLauncherExpanded ? 'Buka Tanya SAGA' : 'Perbesar ikon Tanya SAGA'}
            title={isLauncherExpanded ? 'Ketuk lagi untuk buka Tanya SAGA' : 'Tanya SAGA (geser untuk pindah posisi)'}
            className={`w-full h-full rounded-full bg-[#0D5C46] hover:bg-[#0A4333] border flex items-center justify-center cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-[#DEF022] transition-all duration-200 ${isLauncherExpanded ? 'border-[#DEF022] shadow-lg ring-4 ring-[#DEF022]/25' : 'border-[#DEF022]/60 shadow-md active:scale-95'}`}
          >
            <Sparkles className={`text-[#DEF022] transition-all duration-200 ${isLauncherExpanded ? 'w-6 h-6' : 'w-5 h-5'}`} strokeWidth={2.2} />
          </button>
          {!isLauncherExpanded && (
            <span className="pointer-events-none absolute -top-1.5 -right-1.5 px-1.5 py-0.5 rounded-full bg-[#DEF022] text-[#0B291F] text-[9px] font-extrabold tracking-tight shadow-xs border border-[#0D5C46]">
              SAGA
            </span>
          )}
          {isLauncherExpanded && (
            <button
              type="button"
              data-ai-dismiss="true"
              onClick={handleDismissLauncher}
              aria-label="Hilangkan ikon Tanya SAGA"
              title="Hilangkan ikon"
              className={`absolute ${dismissPosClass} w-7 h-7 rounded-full bg-[#0B291F] hover:bg-[#0D5C46] active:scale-90 text-white border-2 border-white shadow-md flex items-center justify-center cursor-pointer transition-colors`}
            >
              <X className="w-3.5 h-3.5" strokeWidth={2.5} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {isOpen && (
        <div onClick={() => setIsOpen(false)} className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 md:backdrop-blur-xs">
          <div onClick={(e) => e.stopPropagation()} className="bg-white w-full md:max-w-md h-dvh rounded-none md:rounded-l-2xl shadow-2xl flex flex-col justify-between md:border-l border-slate-200 overflow-hidden">
            <div className="bg-[#0D5C46] text-white px-4 py-3 pt-[max(12px,env(safe-area-inset-top))] flex items-center justify-between gap-2 shadow-sm shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-full bg-white flex items-center justify-center shadow-xs shrink-0">
                  <SagaEmblemIcon className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-sm tracking-tight flex items-center gap-1.5 flex-wrap">
                    <span>Tanya SAGA</span>
                    <span className="px-1.5 py-0.5 bg-white/15 text-emerald-50 text-[10px] font-semibold rounded-full border border-white/25">Suara &amp; Teks</span>
                  </h3>
                  <p className="text-[11px] text-emerald-100 font-normal truncate">
                    {isListening ? 'Mendengarkan suara Anda...' : isSpeaking ? 'SAGA sedang berbicara...' : 'Asisten Suara & Pertanyaan Saran'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setVoicePrefs((prev) => ({ ...prev, ttsEnabled: !prev.ttsEnabled }))}
                  aria-label={voicePrefs.ttsEnabled ? 'Bisukan suara SAGA' : 'Aktifkan suara SAGA'}
                  className={`min-h-11 w-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer border border-white/20 ${voicePrefs.ttsEnabled ? 'bg-white/20 text-white' : 'bg-white/5 text-white/70'}`}
                >
                  {voicePrefs.ttsEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setShowVoiceSettings((v) => !v)}
                  aria-expanded={showVoiceSettings}
                  aria-label="Pengaturan suara dan percakapan SAGA"
                  className={`min-h-11 w-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer border border-white/20 ${showVoiceSettings ? 'bg-[#B86B11] text-white' : 'bg-white/15 hover:bg-white/25 text-white'}`}
                >
                  <Settings2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="min-h-11 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 active:scale-95 text-white flex items-center gap-1 text-xs font-bold transition-all cursor-pointer border border-white/20 shrink-0"
                  aria-label="Tutup Tanya SAGA"
                >
                  <X className="w-4 h-4" />
                  <span>Tutup</span>
                </button>
              </div>
            </div>

            {showVoiceSettings && (
              <div className="px-4 py-3 bg-[#F6F5F0] border-b border-[#DCDAD0] space-y-2.5 text-xs shrink-0">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#0F2530] uppercase tracking-wider text-[11px]">Pengaturan Suara SAGA</span>
                  <button type="button" onClick={() => speakText('Halo Bapak dan Ibu guru, saya Asisten SAGA siap bercakap dengan Anda.', false)} className="px-2.5 py-1 rounded-lg bg-[#0E5A42] text-white text-[11px] font-bold cursor-pointer hover:bg-[#0B4734]">
                    Tes Suara
                  </button>
                </div>
                <div>
                  <label htmlFor="saga-voice-select" className="block text-[11px] font-semibold text-[#4A606B] mb-1">Pilih Suara Perangkat</label>
                  <select id="saga-voice-select" value={voicePrefs.voiceURI} onChange={(e) => setVoicePrefs((prev) => ({ ...prev, voiceURI: e.target.value }))} className="w-full min-h-10 px-2.5 rounded-xl bg-white border border-[#DCDAD0] text-xs font-semibold text-[#0F2530]">
                    <option value="">Otomatis (Indonesia Terbaik)</option>
                    {availableVoices.map((v) => (
                      <option key={v.voiceURI || v.name} value={v.voiceURI || v.name}>{v.name} {v.lang ? `(${v.lang})` : ''}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(Object.keys(VOICE_PRESETS) as Array<'ramah' | 'wibawa' | 'ceria' | 'pelan'>).map((key) => (
                    <button key={key} type="button" onClick={() => applyPreset(key)} className={`min-h-9 rounded-lg font-bold text-[11px] cursor-pointer border transition-colors ${voicePrefs.preset === key ? 'bg-[#0E5A42] text-white border-[#0E5A42]' : 'bg-white text-[#0F2530] border-[#DCDAD0]'}`}>
                      {VOICE_PRESETS[key].label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3 text-[11px]">
                  <div>
                    <div className="flex justify-between font-semibold text-[#4A606B]"><span>Kecepatan</span><span className="tabular-nums text-[#0F2530] font-bold">{voicePrefs.rate.toFixed(2).replace(/\.00$/, '.0')}x</span></div>
                    <input type="range" min="0.75" max="1.35" step="0.05" value={voicePrefs.rate} onChange={(e) => setVoicePrefs((prev) => ({ ...prev, rate: Number(e.target.value) || 1.0, preset: 'custom' }))} className="w-full mt-1 accent-[#0E5A42]" />
                  </div>
                  <div>
                    <div className="flex justify-between font-semibold text-[#4A606B]"><span>Nada (Pitch)</span><span className="tabular-nums text-[#0F2530] font-bold">{voicePrefs.pitch.toFixed(2).replace(/\.00$/, '.0')}</span></div>
                    <input type="range" min="0.65" max="1.45" step="0.05" value={voicePrefs.pitch} onChange={(e) => setVoicePrefs((prev) => ({ ...prev, pitch: Number(e.target.value) || 1.0, preset: 'custom' }))} className="w-full mt-1 accent-[#0E5A42]" />
                  </div>
                </div>
                <label className="flex items-center justify-between gap-2 pt-1 border-t border-[#DCDAD0] cursor-pointer">
                  <span className="text-[11px] font-semibold text-[#0F2530]">Percakapan Suara Berlanjut (Auto-dengar setelah SAGA menjawab)</span>
                  <input type="checkbox" checked={voicePrefs.twoWayConvo} onChange={(e) => setVoicePrefs((prev) => ({ ...prev, twoWayConvo: e.target.checked }))} className="w-4 h-4 accent-[#0E5A42]" />
                </label>
              </div>
            )}

            <div className="px-3 py-2.5 bg-[#FAF9F5] border-b border-slate-200 flex gap-2 overflow-x-auto text-xs shrink-0">
              {starterSuggestions.map((item) => (
                <button key={item.label} type="button" onClick={() => void handleSendMessage(item.prompt, false)} className="min-h-9 px-3 py-1.5 bg-white hover:bg-[#E8F3EE] text-[#0F2530] hover:text-[#0E5A42] border border-[#DCDAD0] rounded-full shrink-0 font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5">
                  {renderSuggestionIcon(item.icon)}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>

            <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-[#F6F5F0]/60 min-h-0">
              {messages.map((msg) => (
                <div key={msg.id} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-xs ${msg.sender === 'user' ? 'bg-[#0E5A42] text-white font-medium rounded-br-none' : 'bg-white text-[#0F2530] border border-[#DCDAD0] rounded-bl-none'}`}>
                    <p className="whitespace-pre-wrap">{msg.text}</p>
                    <div className="flex items-center justify-between gap-3 mt-1.5">
                      {msg.sender === 'ai' ? (
                        <button type="button" onClick={() => (isSpeaking ? stopSpeechOutput() : speakText(msg.text, false))} className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0E5A42] hover:underline cursor-pointer">
                          {isSpeaking ? (<><Square className="w-3 h-3 fill-current" /><span>Hentikan Suara</span></>) : (<><Volume2 className="w-3.5 h-3.5" /><span>Dengarkan</span></>)}
                        </button>
                      ) : <span />}
                      <span className={`text-[10px] tabular-nums ${msg.sender === 'user' ? 'text-emerald-100' : 'text-slate-400'}`}>{msg.timestamp}</span>
                    </div>
                  </div>
                </div>
              ))}

              {messages.length === 1 && (
                <div className="bg-white border border-[#DCDAD0] rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#0E5A42] uppercase tracking-wider">
                    <Sparkles className="w-3.5 h-3.5 text-[#B86B11]" />
                    <span>Pertanyaan Saran untuk Anda</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {starterSuggestions.map((item) => (
                      <button key={item.prompt} type="button" onClick={() => void handleSendMessage(item.prompt, false)} className="w-full text-left p-2.5 rounded-xl bg-[#FAF9F5] hover:bg-[#E8F3EE] border border-[#DCDAD0] hover:border-[#0E5A42]/40 transition-colors cursor-pointer flex items-start gap-2.5">
                        <div className="mt-0.5">{renderSuggestionIcon(item.icon)}</div>
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[#B86B11]">{item.category}</div>
                          <div className="text-xs font-semibold text-[#0F2530] leading-snug">{item.prompt}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {isListening && (
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-none px-4 py-2.5 bg-[#E8F3EE] border border-[#0E5A42]/40 text-xs text-[#0E5A42] font-semibold flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse shrink-0" />
                    <span>{interimTranscript || 'Silakan berbicara, SAGA mendengarkan...'}</span>
                  </div>
                </div>
              )}

              {isLoading && (
                <div className="flex justify-start" aria-live="polite" aria-busy="true">
                  <div className="bg-white text-slate-600 border border-[#DCDAD0] rounded-2xl rounded-bl-none px-4 py-2.5 text-xs flex items-center gap-2">
                    <span className="w-2 h-2 bg-[#0E5A42] rounded-full animate-pulse" aria-hidden="true" />
                    <span>SAGA sedang menyiapkan jawaban...</span>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            <div className="p-3 pb-[max(12px,env(safe-area-inset-bottom))] bg-white border-t border-slate-200 space-y-2 shrink-0">
              {voiceErrorMsg && (
                <div className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-semibold text-[#92400E] flex items-center justify-between gap-2">
                  <span>{voiceErrorMsg}</span>
                  <button type="button" onClick={() => setVoiceErrorMsg('')} className="text-xs font-bold underline shrink-0 cursor-pointer">Tutup</button>
                </div>
              )}
              <div className="flex gap-2 items-center">
                <button
                  type="button"
                  onClick={() => (isListening ? stopVoiceCapture() : startVoiceCapture())}
                  aria-label={isListening ? 'Hentikan mikrofon' : 'Bicara ke SAGA'}
                  className={`min-h-11 w-11 rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 border ${isListening ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-600 animate-pulse' : 'bg-[#FAF9F5] hover:bg-[#E8F3EE] text-[#0E5A42] border-[#DCDAD0]'}`}
                >
                  {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
                <label htmlFor="ai-assistant-input-field" className="sr-only">Tulis pertanyaan atau pesan untuk Tanya SAGA</label>
                <input
                  id="ai-assistant-input-field"
                  ref={inputRef}
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void handleSendMessage()}
                  placeholder="Tulis pertanyaan atau tekan Mic untuk suara..."
                  aria-label="Tulis pertanyaan atau pesan untuk Tanya SAGA"
                  className="flex-1 min-w-0 min-h-11 bg-[#F6F5F0] text-[#0F2530] text-base sm:text-sm px-3.5 py-2.5 rounded-xl border border-[#DCDAD0] focus:outline-none focus:ring-2 focus:ring-[#0E5A42] font-medium"
                />
                <button
                  type="button"
                  onClick={() => void handleSendMessage()}
                  disabled={isLoading || !inputText.trim()}
                  aria-label="Kirim Pesan ke Tanya SAGA"
                  aria-busy={isLoading ? true : undefined}
                  aria-live={isLoading ? 'polite' : undefined}
                  className="min-h-11 bg-[#0E5A42] hover:bg-[#0B4734] disabled:opacity-50 text-white font-bold px-4 py-2.5 rounded-xl text-xs transition-colors cursor-pointer flex items-center gap-1.5 shrink-0"
                >
                  {isLoading ? (<><span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" aria-hidden="true" /><span className="sr-only">Sedang mengirim...</span><span>Kirim</span></>) : (<><Send className="w-3.5 h-3.5" /><span>Kirim</span></>)}
                </button>
              </div>
              <div className="flex justify-between items-center text-[11px] text-[#4A606B] px-1 pt-0.5">
                <span>{isSpeaking ? 'SAGA sedang berbicara · Ketuk Stop Audio untuk jeda' : 'Ketuk Mic untuk saling percakapan suara dua arah'}</span>
                {isSpeaking ? (
                  <button type="button" onClick={stopSpeechOutput} className="text-rose-700 hover:text-rose-900 font-bold underline cursor-pointer">Stop Audio</button>
                ) : (
                  <button type="button" onClick={() => setIsOpen(false)} className="text-[#0F2530] hover:underline font-bold cursor-pointer">Tutup</button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
