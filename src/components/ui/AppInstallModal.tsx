import React, { useState, useEffect } from 'react';
import { Modal } from './Modal';
import { Button } from './Button';
import {
  Download,
  Smartphone,
  ShieldCheck,
  Volume2,
  Globe,
  CheckCircle2,
  ExternalLink,
  Monitor,
  Zap,
  Lightbulb,
  Laptop,
  Share,
  X,
} from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface AppInstallModalProps {
  isOpen?: boolean;
  onClose?: () => void;
}

const INSTALL_PROMPT_DISMISSED_KEY = 'smart_absensi_install_prompt_seen';

export const AppInstallModal: React.FC<AppInstallModalProps> = ({
  isOpen: propsIsOpen,
  onClose: propsOnClose,
}) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(false);
  const [internalIsOpen, setInternalIsOpen] = useState<boolean>(false);
  const [isIos, setIsIos] = useState<boolean>(false);
  const [activeDownloadTab, setActiveDownloadTab] = useState<'APK' | 'WINDOWS' | 'PWA'>('APK');

  const APK_DOWNLOAD_URL =
    'https://github.com/dafbeatx/Smart-Absensi-Guru/releases/download/v1.0-apk/Smart-Absensi-Guru-v1.0-release.apk';
  const WIN_SETUP_DOWNLOAD_URL =
    'https://github.com/dafbeatx/Smart-Absensi-Guru/releases/download/v1.0-exe/Smart-Absensi-Guru-Setup-1.0.0.exe';
  const WIN_PORTABLE_DOWNLOAD_URL =
    'https://github.com/dafbeatx/Smart-Absensi-Guru/releases/download/v1.0-exe/Smart-Absensi-Guru-Portable-1.0.0.exe';
  const GITHUB_RELEASES_URL =
    'https://github.com/dafbeatx/Smart-Absensi-Guru/releases';

  useEffect(() => {
    // 1. Detect if app is already running as installed PWA or Native standalone
    const isStandaloneMode =
      window.matchMedia('(display-mode: standalone)').matches ||
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (navigator as any).standalone === true ||
      window.location.protocol === 'capacitor:' ||
      window.location.protocol === 'file:';
    setIsStandalone(Boolean(isStandaloneMode));

    // 2. Detect platform to open appropriate default tab
    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIosDevice = /iphone|ipad|ipod/.test(userAgent);
    const isWindowsDevice = /windows|win32|win64/.test(userAgent);

    setIsIos(isIosDevice);
    if (isWindowsDevice) {
      setActiveDownloadTab('WINDOWS');
    } else if (isIosDevice) {
      setActiveDownloadTab('PWA');
    }

    // 3. Listen for native PWA install prompt on Android/Chrome/Edge
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    // 4. Global event: only open when user explicitly triggers download from menu/banner
    const handleOpenModal = () => {
      setInternalIsOpen(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('smart_absensi_open_app_install', handleOpenModal);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('smart_absensi_open_app_install', handleOpenModal);
    };
  }, []);

  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);

  const isOpen = propsIsOpen !== undefined ? propsIsOpen : internalIsOpen;

  const handleClose = () => {
    try {
      localStorage.setItem(INSTALL_PROMPT_DISMISSED_KEY, 'true');
    } catch {
      // Ignore storage access errors in restricted webviews
    }
    setInternalIsOpen(false);
    setDownloadNotice(null);
    if (propsOnClose) propsOnClose();
  };

  const handleDownloadFile = (url: string, label: string) => {
    setDownloadNotice(`Sedang membuka tautan unduhan ${label}. Periksa panel unduhan peramban Anda.`);
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePwaInstallClick = async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        await deferredPrompt.userChoice;
        setDeferredPrompt(null);
      } catch (err) {
        console.warn('Install prompt error:', err);
      }
    }
    handleClose();
  };

  if (isStandalone) {
    return null;
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Unduh Aplikasi Smart Absensi Guru"
      mobileFullscreen
    >
      <div className="space-y-4 py-1 text-[#0B291F]">
        {/* Header Banner */}
        <div className="flex items-center gap-3 p-3.5 bg-[#0D5C46] rounded-2xl text-white shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-white p-1.5 shrink-0 shadow-xs border border-[#DEF022] flex items-center justify-center">
            <img
              src="/school-logo.png"
              alt="Logo Sekolah"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-bold text-sm text-white">Smart Absensi Guru</span>
              <span className="px-2 py-0.5 bg-[#DEF022] text-[#0B291F] text-[10px] font-bold rounded-md">
                OFFICIAL v1.0
              </span>
            </div>
            <p className="text-xs text-[#EAF89B] font-normal">
              Tersedia untuk Akun Guru, Admin &amp; Kepala Sekolah
            </p>
          </div>
        </div>

        {/* Download Status Notification */}
        {downloadNotice && (
          <div className="p-3 bg-[#EEF9F4] border border-[#D1E7DD] rounded-xl text-[#0B291F] text-xs font-semibold flex items-center justify-between gap-2 animate-fade-in">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-[#0D5C46] shrink-0" />
              <span>{downloadNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setDownloadNotice(null)}
              aria-label="Tutup pemberitahuan unduhan"
              className="min-h-8 min-w-8 flex items-center justify-center text-[#0D5C46] hover:text-[#0B291F] rounded-lg cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

          {/* Platform Tab Switcher: 3 Platforms */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#F4FBF7] rounded-xl border border-[#D1E7DD] text-xs font-bold">
            <button
              type="button"
              onClick={() => setActiveDownloadTab('APK')}
              className={`min-h-11 py-2 px-1.5 rounded-lg flex items-center justify-center gap-1 transition-all cursor-pointer text-center ${
                activeDownloadTab === 'APK'
                  ? 'bg-[#EBF9C5] text-[#0B291F] shadow-xs border border-[#DEF022]'
                  : 'text-[#4A7364] hover:text-[#0B291F]'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
              <span className="truncate">Android APK</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveDownloadTab('WINDOWS')}
              className={`min-h-11 py-2 px-1.5 rounded-lg flex items-center justify-center gap-1 transition-all cursor-pointer text-center ${
                activeDownloadTab === 'WINDOWS'
                  ? 'bg-[#EBF9C5] text-[#0B291F] shadow-xs border border-[#DEF022]'
                  : 'text-[#4A7364] hover:text-[#0B291F]'
              }`}
            >
              <Monitor className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
              <span className="truncate">Windows PC</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveDownloadTab('PWA')}
              className={`min-h-11 py-2 px-1.5 rounded-lg flex items-center justify-center gap-1 transition-all cursor-pointer text-center ${
                activeDownloadTab === 'PWA'
                  ? 'bg-[#EBF9C5] text-[#0B291F] shadow-xs border border-[#DEF022]'
                  : 'text-[#4A7364] hover:text-[#0B291F]'
              }`}
            >
              <Globe className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
              <span className="truncate">PWA / Web</span>
            </button>
          </div>

          {/* TAB 1: ANDROID APK DOWNLOAD (RECOMMENDED FOR PHONES) */}
          {activeDownloadTab === 'APK' && (
            <div className="space-y-3 animate-fade-in">
              <div className="p-3.5 bg-[#EEF9F4] border border-[#D1E7DD] rounded-2xl space-y-2 text-left">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-xs text-[#0B291F] flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-[#0D5C46] shrink-0" />
                    <span>Format File APK Asli (Android)</span>
                  </span>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 bg-[#DEF022] text-[#0B291F] rounded-full shrink-0">
                    Disarankan di HP
                  </span>
                </div>
                <p className="text-xs text-[#4A7364] leading-relaxed">
                  Pasang langsung di HP Android Anda untuk pengalaman presensi tercepat dan terintegrasi penuh.
                </p>

                {/* Badges / Keunggulan */}
                <div className="grid grid-cols-1 gap-1.5 pt-1 text-xs text-[#0B291F]">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#0D5C46] shrink-0" />
                    <span><b>Signed Release Certificate:</b> 100% Bebas peringatan virus &amp; Play Protect</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Volume2 className="w-4 h-4 text-[#0D5C46] shrink-0" />
                    <span><b>Suara Notifikasi Custom:</b> Bunyi alarm presensi khas langsung di HP</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#0D5C46] shrink-0" />
                    <span><b>Geofencing &amp; Kamera Cepat:</b> Pindai QR poster sekolah tanpa jeda</span>
                  </div>
                </div>
              </div>

              {/* Direct Download Button */}
              <button
                type="button"
                onClick={() => handleDownloadFile(APK_DOWNLOAD_URL, 'APK Android (v1.0-release.apk)')}
                className="w-full min-h-12 py-3 px-4 bg-[#0D5C46] hover:bg-[#0A4333] text-white font-bold text-xs rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Unduh File APK Android (v1.0-release.apk)</span>
              </button>

              {/* PWA Fast Install Button (Instant Home Screen Shortcut) */}
              {deferredPrompt && (
                <button
                  type="button"
                  onClick={handlePwaInstallClick}
                  className="w-full min-h-11 py-2.5 px-3 bg-[#EBF9C5] hover:bg-[#F2FBC2] border border-[#DEF022] text-[#0B291F] font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Zap className="w-4 h-4 text-[#0D5C46] shrink-0" />
                  <span>Pasang Cepat Tanpa Unduh (Layar Utama HP)</span>
                </button>
              )}

              {/* Step by step install note */}
              <div className="p-3 bg-[#F4FBF7] border border-[#D1E7DD] rounded-xl text-xs text-[#4A7364] space-y-1 text-left">
                <p className="font-bold text-[#0B291F] flex items-center gap-1.5">
                  <Lightbulb className="w-4 h-4 text-[#0D5C46] shrink-0" />
                  <span>Cara Pasang di HP:</span>
                </p>
                <ol className="list-decimal list-inside space-y-0.5 text-xs">
                  <li>Klik tombol unduh di atas untuk mendownload file APK.</li>
                  <li>Buka file <code className="bg-[#EEF9F4] px-1 rounded text-[#0B291F] border border-[#D1E7DD]">.apk</code> yang selesai diunduh.</li>
                  <li>Pilih <b>&ldquo;Install / Pasang&rdquo;</b> saat diminta oleh sistem Android.</li>
                  <li>Buka aplikasi lalu login dengan No HP / NPP dan PIN Anda.</li>
                </ol>
              </div>

              <div className="text-center">
                <a
                  href={GITHUB_RELEASES_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-[#4A7364] hover:text-[#0D5C46] font-medium inline-flex items-center gap-1"
                >
                  <span>Lihat Riwayat Rilis di GitHub</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          )}

          {/* TAB 2: WINDOWS PC & LAPTOP DESKTOP APP */}
          {activeDownloadTab === 'WINDOWS' && (
            <div className="space-y-3 animate-fade-in text-left">
              <div className="p-3.5 bg-[#EEF9F4] border border-[#D1E7DD] rounded-2xl space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-xs text-[#0B291F] flex items-center gap-1.5">
                    <Laptop className="w-4 h-4 text-[#0D5C46] shrink-0" />
                    <span>Aplikasi Desktop Windows (Laptop &amp; PC)</span>
                  </span>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 bg-[#DEF022] text-[#0B291F] rounded-full shrink-0">
                    v1.0 Native
                  </span>
                </div>
                <p className="text-xs text-[#4A7364] leading-relaxed">
                  Pilihan utama untuk Admin, Kepala Sekolah, dan Guru saat input jadwal, cetak kartu &amp; laporan, serta presensi via Laptop/PC.
                </p>

                {/* Badges / Keunggulan */}
                <div className="grid grid-cols-1 gap-1.5 pt-1 text-xs text-[#0B291F]">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#0D5C46] shrink-0" />
                    <span><b>Aman &amp; Bersih:</b> Tanpa virus/adware, konfigurasi hak akses aman <code>asInvoker</code></span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#0D5C46] shrink-0" />
                    <span><b>Kamera Webcam &amp; Lokasi:</b> Mendukung pemindaian QR absensi dan barcode kartu</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Volume2 className="w-4 h-4 text-[#0D5C46] shrink-0" />
                    <span><b>Notifikasi Desktop Windows:</b> Peringatan jadwal &amp; status absensi langsung di layar</span>
                  </div>
                </div>
              </div>

              {/* Dua Pilihan Download: Installer & Portable */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadFile(WIN_SETUP_DOWNLOAD_URL, 'Installer Windows Setup (.exe)')}
                  className="min-h-12 p-3 bg-[#0D5C46] hover:bg-[#0A4333] text-white font-bold text-xs rounded-xl shadow-sm transition-colors flex flex-col items-center justify-center gap-1 text-center cursor-pointer"
                >
                  <div className="flex items-center gap-1.5">
                    <Download className="w-4 h-4 text-[#DEF022]" />
                    <span>Installer Setup (.exe)</span>
                  </div>
                  <span className="text-[11px] font-normal text-[#EAF89B]">Pasang di Desktop &amp; Start Menu</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDownloadFile(WIN_PORTABLE_DOWNLOAD_URL, 'Windows Portable (.exe)')}
                  className="min-h-12 p-3 bg-[#F4FBF7] hover:bg-[#EEF9F4] text-[#0B291F] border border-[#D1E7DD] font-bold text-xs rounded-xl shadow-sm transition-colors flex flex-col items-center justify-center gap-1 text-center cursor-pointer"
                >
                  <div className="flex items-center gap-1.5">
                    <Download className="w-4 h-4 text-[#0D5C46]" />
                    <span>Versi Portable (.exe)</span>
                  </div>
                  <span className="text-[11px] font-normal text-[#4A7364]">Langsung klik tanpa install</span>
                </button>
              </div>

              {/* Panduan SmartScreen */}
              <div className="p-3 bg-[#F2FBC2] border border-[#DEF022] rounded-xl text-xs text-[#0B291F] space-y-1">
                <p className="font-bold text-[#0B291F] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#0D5C46] shrink-0" />
                  <span>Tips Jika Muncul Peringatan Windows SmartScreen:</span>
                </p>
                <p className="text-xs leading-relaxed text-[#4A7364]">
                  Karena aplikasi baru diterbitkan, jika Windows menampilkan <i>&ldquo;Windows protected your PC&rdquo;</i>, cukup klik <b>&ldquo;More info&rdquo; (Informasi selengkapnya)</b> lalu klik tombol <b>&ldquo;Run anyway&rdquo; (Tetap jalankan)</b>.
                </p>
              </div>

              <div className="text-center">
                <a
                  href={GITHUB_RELEASES_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-[#4A7364] hover:text-[#0D5C46] font-medium inline-flex items-center gap-1"
                >
                  <span>Lihat Rilis Windows di GitHub</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          )}

          {/* TAB 3: PWA WEB INSTALLATION (iOS & CHROME) */}
          {activeDownloadTab === 'PWA' && (
            <div className="space-y-3 animate-fade-in text-left">
              {deferredPrompt ? (
                <div className="space-y-2">
                  <div className="p-3 bg-[#EEF9F4] border border-[#D1E7DD] rounded-2xl text-xs text-[#0B291F]">
                    <p className="font-bold flex items-center gap-1.5">
                      <Zap className="w-4 h-4 text-[#0D5C46] shrink-0" />
                      <span>Pemasangan Instan Web PWA Didukung</span>
                    </p>
                    <p className="text-xs mt-1 text-[#4A7364]">
                      Browser Anda mendukung instalasi langsung tanpa unduh file besar.
                    </p>
                  </div>
                  <Button
                    variant="primary"
                    className="w-full min-h-12 py-3 text-xs font-bold flex items-center justify-center gap-2 shadow-sm cursor-pointer bg-[#0D5C46] hover:bg-[#0A4333]"
                    onClick={handlePwaInstallClick}
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>Tambahkan ke Layar Utama Sekarang</span>
                  </Button>
                </div>
              ) : isIos ? (
                <div className="bg-[#F4FBF7] border border-[#D1E7DD] p-3.5 rounded-2xl text-xs space-y-2 text-[#0B291F]">
                  <p className="font-bold text-[#0B291F] flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-[#0D5C46] shrink-0" />
                    <span>Cara Pasang di iPhone / iPad (Safari):</span>
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5 text-xs leading-relaxed text-[#4A7364]">
                    <li className="inline-flex items-center gap-1 flex-wrap">
                      <span>Tekan tombol <b className="text-[#0B291F]">Bagikan (Share)</b></span>
                      <Share className="w-3.5 h-3.5 inline text-[#0D5C46]" />
                      <span>di bilah bawah Safari.</span>
                    </li>
                    <li>
                      Gulir ke bawah dan ketuk <b className="text-[#0B291F]">&ldquo;Tambah ke Layar Utama&rdquo;</b> (<i>Add to Home Screen</i>).
                    </li>
                    <li>
                      Ketuk <b className="text-[#0B291F]">&ldquo;Tambah&rdquo;</b> di pojok kanan atas. Ikon aplikasi akan langsung terpasang di HP Anda.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="bg-[#F4FBF7] border border-[#D1E7DD] p-3.5 rounded-2xl text-xs space-y-2 text-[#0B291F]">
                  <p className="font-bold text-[#0B291F] flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-[#0D5C46] shrink-0" />
                    <span>Cara Tambahkan ke Layar Utama (Chrome):</span>
                  </p>
                  <ol className="list-decimal list-inside space-y-1 text-xs leading-relaxed text-[#4A7364]">
                    <li>Ketuk ikon <b className="text-[#0B291F]">Tiga Titik</b> di sudut kanan atas Chrome.</li>
                    <li>Pilih menu <b className="text-[#0B291F]">&ldquo;Install Aplikasi&rdquo;</b> atau <b className="text-[#0B291F]">&ldquo;Tambahkan ke Layar Utama&rdquo;</b>.</li>
                    <li>Konfirmasi pemasangan untuk menambahkan shortcut di layar HP Anda.</li>
                  </ol>
                </div>
              )}
            </div>
          )}

          {/* Footer Dismiss Button */}
          <div className="pt-2 sticky bottom-0 bg-white pb-1">
            <Button
              variant="secondary"
              size="sm"
              className="w-full min-h-11 text-xs cursor-pointer py-2.5 border-[#D1E7DD] text-[#0B291F]"
              onClick={handleClose}
            >
              Tutup
            </Button>
          </div>
      </div>
    </Modal>
  );
};
