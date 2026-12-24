import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  DoorOpen,
  Fingerprint,
  Flame,
  Lock,
  Megaphone,
  QrCode,
  Scale,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Target,
  Timer,
  Wifi,
} from 'lucide-react';
import { Button } from '../../../components/ui/Button';

export interface TeacherEducationViewProps {
  onBack?: () => void;
  backLabel?: string;
  defaultTab?: 'QR' | 'BIOMETRIC' | 'POINTS' | 'SECURITY';
  onOpenBiometricEnroll?: () => void;
  isBioEnrolled?: boolean;
  className?: string;
}

type TabType = 'QR' | 'BIOMETRIC' | 'POINTS' | 'SECURITY';

export const TeacherEducationView: React.FC<TeacherEducationViewProps> = ({
  onBack,
  backLabel = 'Kembali ke Profil',
  defaultTab = 'QR',
  onOpenBiometricEnroll,
  isBioEnrolled = false,
  className = '',
}) => {
  const [activeTab, setActiveTab] = useState<TabType>(defaultTab);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (defaultTab) {
      setActiveTab(defaultTab);
    }
  }, [defaultTab]);

  const WA_EDUCATION_TEXT = `*INFORMASI RESMI & EDUKASI KEAMANAN APLIKASI SMART ABSENSI GURU*
━━━━━━━━━━━━━━━━━━━━━━━━━
Yth. Bapak/Ibu Dewan Guru & Tenaga Kependidikan,

Sehubungan dengan penerapan sistem presensi digital sekolah, kami ingin menyampaikan bahwa aplikasi *Smart Absensi Guru* dirancang dengan standar privasi dan perlindungan data tingkat tinggi:

*1. Mengapa Aplikasi Meminta Izin Lokasi (GPS)?*
• GPS *HANYA aktif selama 2–3 detik saat Bapak/Ibu menekan tombol absen* untuk memastikan posisi berada di lingkungan sekolah.
• Sistem *TIDAK PERNAH melacak perjalanan, rumah, atau aktivitas di luar sekolah*. Begitu selesai absen, pelacakan GPS otomatis mati seketika.

*2. Mengapa Aplikasi Meminta Izin Kamera?*
• Kamera *HANYA digunakan sebagai pemindai kode QR* (seperti kasir memindai barcode belanjaan) dan langsung otomatis tertutup setelah kode terbaca.

*3. Apakah Sidik Jari (Fingerprint) Aman?*
• *100% Sangat Aman.* Sistem menggunakan teknologi enkripsi standar perbankan (WebAuthn).
• Sidik jari *TIDAK PERNAH dikirim ke internet atau server sekolah*, melainkan hanya diverifikasi di dalam chip keamanan HP masing-masing.

*4. Kenapa Memakai Web/PWA (Bukan Download di Play Store)?*
• Berbasis PWA resmi sekolah agar *sangat ringan (hanya beberapa MB), hemat memori HP, bebas iklan, dan bebas virus/malware*.

*Catatan:* *Bapak/Ibu juga dapat membaca panduan lengkapnya langsung di aplikasi pada menu Akun > Pusat Edukasi & Panduan Presensi.*

Terima kasih atas kerja sama dan dedikasi Bapak/Ibu dalam memajukan digitalisasi sekolah kita.`;

  const handleCopyText = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(WA_EDUCATION_TEXT);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = WA_EDUCATION_TEXT;
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setCopied(false);
    }
  };

  const handleShareWhatsApp = () => {
    const encoded = encodeURIComponent(WA_EDUCATION_TEXT);
    window.open(`https://api.whatsapp.com/send?text=${encoded}`, '_blank');
  };

  return (
    <section className={`space-y-3.5 pb-12 animate-fadeIn max-w-120 sm:max-w-xl md:max-w-2xl mx-auto ${className}`}>
      {/* ── TOP BAR NAVIGATION ───────────────────────────────────────────── */}
      <div className="bg-white rounded-xl sm:rounded-2xl p-3 sm:p-3.5 border border-[#D1E7DD] shadow-2xs flex items-center justify-between gap-2.5">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg sm:rounded-xl bg-[#F4FBF7] hover:bg-[#EEF9F4] active:scale-95 border border-[#D1E7DD] text-xs font-bold text-[#0B291F] transition-all cursor-pointer min-h-11"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#0D5C46]" />
            <span>{backLabel}</span>
          </button>
        ) : (
          <div />
        )}
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#EEF9F4] border border-[#D1E7DD] text-[#0D5C46] text-[10px] sm:text-[11px] font-extrabold">
          <ShieldCheck className="w-3 h-3 text-[#0D5C46]" />
          <span>Panduan Resmi Guru</span>
        </div>
      </div>

      {/* ── HERO BANNER ─────────────────────────────────────────────────── */}
      <div className="bg-[#0D5C46] text-white p-4 sm:p-5 rounded-xl sm:rounded-2xl shadow-sm relative overflow-hidden">
        <div className="absolute right-0 bottom-0 translate-x-2 translate-y-2 opacity-10 pointer-events-none select-none">
          <span className="text-6xl sm:text-7xl font-black">EDUKASI</span>
        </div>

        <div className="relative z-10 space-y-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#0A4333] border border-[#DEF022]/30 text-[10px] sm:text-[11px] font-semibold text-[#DEF022]">
            <Sparkles className="w-3 h-3 text-[#DEF022]" />
            <span>Pusat Edukasi &amp; Privasi Presensi</span>
          </div>

          <h2 className="text-sm sm:text-base font-black text-white tracking-tight leading-tight">
            Panduan Presensi &amp; Solusi Kendala Guru
          </h2>

          <p className="text-[11.5px] sm:text-xs text-[#EAF89B] font-normal leading-relaxed max-w-md text-left">
            Solusi praktis mengatasi GPS loncat, cara presensi instan dengan sidik jari HP, transparansi keamanan data, serta cara meraih poin apresiasi kedisiplinan.
          </p>
        </div>
      </div>

      {/* ── TAB SELECTOR ─────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 bg-[#F4FBF7] p-1 rounded-xl border border-[#D1E7DD] gap-1 shadow-2xs">
        <button
          type="button"
          onClick={() => setActiveTab('QR')}
          className={`py-2 px-1.5 text-center text-[11px] sm:text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1 min-h-11 ${
            activeTab === 'QR'
              ? 'bg-[#EBF9C5] text-[#0B291F] shadow-xs font-extrabold border border-[#DEF022]'
              : 'text-[#4A7364] hover:text-[#0B291F]'
          }`}
        >
          <QrCode className="w-3.5 h-3.5 text-[#0D5C46]" />
          <span>Scan &amp; GPS</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('BIOMETRIC')}
          className={`py-2 px-1.5 text-center text-[11px] sm:text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1 min-h-11 ${
            activeTab === 'BIOMETRIC'
              ? 'bg-[#EBF9C5] text-[#0B291F] shadow-xs font-extrabold border border-[#DEF022]'
              : 'text-[#4A7364] hover:text-[#0B291F]'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5 text-[#0D5C46]" />
          <span>Sidik Jari HP</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('POINTS')}
          className={`py-2 px-1.5 text-center text-[11px] sm:text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1 min-h-11 ${
            activeTab === 'POINTS'
              ? 'bg-[#EBF9C5] text-[#0B291F] shadow-xs font-extrabold border border-[#DEF022]'
              : 'text-[#4A7364] hover:text-[#0B291F]'
          }`}
        >
          <Award className="w-3.5 h-3.5 text-[#0D5C46]" />
          <span>Poin Disiplin</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('SECURITY')}
          className={`py-2 px-1.5 text-center text-[11px] sm:text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1 min-h-11 ${
            activeTab === 'SECURITY'
              ? 'bg-[#0D5C46] text-white shadow-xs font-extrabold'
              : 'text-[#0D5C46] bg-[#EEF9F4] hover:bg-[#EBF9C5]'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Privasi &amp; Aman</span>
        </button>
      </div>

      {/* ── TAB 1: SCAN QR & TIPS GPS ──────────────────────────────────────── */}
      {activeTab === 'QR' && (
        <div className="space-y-3">
          {/* Card: Cara Kerja */}
          <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs transition-all flex flex-col justify-between">
            <div>
              <div className="flex items-start gap-2.5 mb-2">
                <span className="w-7 h-7 rounded-lg bg-[#EEF9F4] text-[#0D5C46] border border-[#D1E7DD] flex items-center justify-center shrink-0">
                  <Camera className="w-4 h-4" />
                </span>
                <h3 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug pt-0.5">
                  Bagaimana Cara Kerja Presensi QR?
                </h3>
              </div>
              <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left">
                Bapak/Ibu Guru cukup membuka kamera pemindai di aplikasi, lalu mengarahkan ke <span className="font-semibold text-[#0B291F]">QR Code resmi</span> yang ditampilkan di layar monitor sekolah atau poster QR di pintu gerbang.
              </p>
            </div>
          </div>

          {/* Card: Mengapa Sering Ditolak / Maps Loncat */}
          <div className="bg-[#F2FBC2] rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#DEF022] shadow-2xs space-y-2.5">
            <div className="flex items-start gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-white text-[#0D5C46] border border-[#D1E7DD] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </span>
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug">
                  Mengapa Kadang Ditolak atau Maps Terlihat Loncat-loncat?
                </h3>
                <p className="text-[10.5px] sm:text-[11px] text-[#4A7364] font-medium pt-0.5">
                  Sistem memeriksa jarak fisik dan akurasi GPS sebelum menyetujui absensi.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
              <div className="bg-white rounded-lg p-2.5 border border-[#D1E7DD] shadow-2xs">
                <h4 className="text-[11px] sm:text-xs font-bold text-[#0B291F] mb-0.5 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
                  <span>Di Bawah Kanopi / Gedung</span>
                </h4>
                <p className="text-[11px] sm:text-[11.5px] text-[#4A7364] leading-relaxed text-left">
                  HP sering beralih membaca sinyal BTS seluler yang letaknya <span className="font-semibold text-[#0B291F]">1–3 km</span> dari sekolah saat satelit terhalang.
                </p>
              </div>
              <div className="bg-white rounded-lg p-2.5 border border-[#D1E7DD] shadow-2xs">
                <h4 className="text-[11px] sm:text-xs font-bold text-[#0B291F] mb-0.5 flex items-center gap-1.5">
                  <Target className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
                  <span>Akurasi Masih Buram</span>
                </h4>
                <p className="text-[11px] sm:text-[11.5px] text-[#4A7364] leading-relaxed text-left">
                  Bila perkiraan radius HP masih <span className="font-semibold text-[#0B291F]">&gt; 50 meter</span>, sistem menolak sementara demi keamanan lokasi.
                </p>
              </div>
            </div>
          </div>

          {/* Grid 4 Langkah Ampuh */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#0D5C46]" />
                <span>4 Langkah Ampuh Agar Presensi Selalu Diterima</span>
              </h3>
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#DEF022] text-[#0B291F] shrink-0">
                Terbukti Efektif
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              {/* Card Item 1 */}
              <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs transition-all flex flex-col justify-between">
                <div>
                  <div className="flex items-start gap-2.5 mb-2">
                    <span className="w-7 h-7 rounded-lg bg-[#EEF9F4] text-[#0D5C46] border border-[#D1E7DD] flex items-center justify-center shrink-0">
                      <Wifi className="w-4 h-4" />
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug pt-0.5">
                      1. Nyalakan Wi-Fi di HP <span className="text-[10px] sm:text-xs text-[#0D5C46] font-normal block sm:inline">(Trik Paling Ampuh)</span>
                    </h4>
                  </div>
                  <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left">
                    Cukup aktifkan tombol Wi-Fi di HP. Anda <span className="font-semibold text-[#0B291F]">tidak harus tersambung</span> ke internet sekolah. HP akan mendeteksi sinyal router di sekitar sehingga GPS langsung terkunci presisi <span className="font-semibold text-[#0D5C46]">&lt; 15 meter</span> dalam 2 detik.
                  </p>
                </div>
              </div>

              {/* Card Item 2 */}
              <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs transition-all flex flex-col justify-between">
                <div>
                  <div className="flex items-start gap-2.5 mb-2">
                    <span className="w-7 h-7 rounded-lg bg-[#EEF9F4] text-[#0D5C46] border border-[#D1E7DD] flex items-center justify-center shrink-0">
                      <Target className="w-4 h-4" />
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug pt-0.5">
                      2. Aktifkan &quot;Lokasi Tepat&quot; <span className="text-[10px] sm:text-xs text-[#0D5C46] font-normal block sm:inline">(Precise Location)</span>
                    </h4>
                  </div>
                  <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left">
                    • <strong className="text-[#0B291F]">iPhone (Safari):</strong> Pengaturan &gt; Privasi &amp; Keamanan &gt; Layanan Lokasi &gt; Situs Safari &gt; aktifkan <span className="font-semibold text-[#0B291F]">Lokasi Tepat</span>.<br />
                    • <strong className="text-[#0B291F]">Android (Chrome):</strong> Pengaturan &gt; Lokasi &gt; aktifkan <span className="font-semibold text-[#0B291F]">Akurasi Lokasi Google</span>.
                  </p>
                </div>
              </div>

              {/* Card Item 3 */}
              <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs transition-all flex flex-col justify-between">
                <div>
                  <div className="flex items-start gap-2.5 mb-2">
                    <span className="w-7 h-7 rounded-lg bg-[#EBF9C5] text-[#0D5C46] border border-[#DEF022] flex items-center justify-center shrink-0">
                      <Timer className="w-4 h-4" />
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug pt-0.5">
                      3. Buka Aplikasi 5 Detik Sebelum Scan <span className="text-[10px] sm:text-xs text-[#0D5C46] font-normal block sm:inline">(Kunci Satelit)</span>
                    </h4>
                  </div>
                  <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left">
                    Beri waktu sejenak bagi HP untuk mengunci sinyal GPS. Saat indikator di sudut layar berubah <span className="font-semibold text-[#0D5C46]">GPS Siap</span>, pemindaian QR dijamin langsung sukses.
                  </p>
                </div>
              </div>

              {/* Card Item 4 */}
              <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs transition-all flex flex-col justify-between">
                <div>
                  <div className="flex items-start gap-2.5 mb-2">
                    <span className="w-7 h-7 rounded-lg bg-[#EEF9F4] text-[#0D5C46] border border-[#D1E7DD] flex items-center justify-center shrink-0">
                      <DoorOpen className="w-4 h-4" />
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug pt-0.5">
                      4. Gunakan Poster QR Gerbang <span className="text-[10px] sm:text-xs text-[#0D5C46] font-normal block sm:inline">(Solusi Cadangan)</span>
                    </h4>
                  </div>
                  <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left">
                    Jika sedang buru-buru atau sinyal di dalam ruangan lemah, pindai <span className="font-semibold text-[#0B291F]">Poster QR Pintu Gerbang</span> sekolah yang memiliki toleransi radius lebih luas (<span className="font-semibold text-[#0D5C46]">500 meter</span>).
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 2: SIDIK JARI HP (BIOMETRIK) ────────────────────────────────── */}
      {activeTab === 'BIOMETRIC' && (
        <div className="space-y-3">
          {/* Card: Apa itu Presensi Sidik Jari */}
          <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs transition-all flex flex-col justify-between">
            <div>
              <div className="flex items-start gap-2.5 mb-2">
                <span className="w-7 h-7 rounded-lg bg-[#EEF9F4] text-[#0D5C46] border border-[#D1E7DD] flex items-center justify-center shrink-0">
                  <Fingerprint className="w-4 h-4" />
                </span>
                <h3 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug pt-0.5">
                  Apa itu Presensi Sidik Jari HP?
                </h3>
              </div>
              <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left">
                Fitur canggih yang memungkinkan Bapak/Ibu melakukan absensi masuk atau pulang <span className="font-semibold text-[#0B291F]">hanya dengan menyentuh sensor sidik jari atau Face ID di HP masing-masing</span>. Anda tidak perlu antre di monitor atau membuka kamera sama sekali.
              </p>
            </div>
          </div>

          {/* Card: Jaminan Keamanan */}
          <div className="bg-[#EEF9F4] rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs flex flex-col justify-between">
            <div>
              <div className="flex items-start gap-2.5 mb-2">
                <span className="w-7 h-7 rounded-lg bg-white text-[#0D5C46] border border-[#D1E7DD] flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug">
                    Apakah Data Sidik Jari Saya Aman dari Kebocoran?
                  </h3>
                  <p className="text-[10px] sm:text-[11px] text-[#0D5C46] font-semibold pt-0.5">
                    100% Sangat Aman &amp; Terlindungi Enkripsi Perbankan
                  </p>
                </div>
              </div>
              <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left">
                Data sidik jari Anda <span className="font-semibold text-[#0B291F]">TIDAK PERNAH dikirim ke internet, server sekolah, maupun database manapun</span>. Sistem menggunakan protokol keamanan perbankan (<em>WebAuthn Passkey</em>). Sensor HP Anda hanya memberikan konfirmasi digital <em>&quot;Ya, ini pemilik HP yang sah&quot;</em> tanpa membagikan bentuk fisik sidik jari ke aplikasi.
              </p>
            </div>
          </div>

          {/* Card: 3 Langkah Praktis */}
          <div className="space-y-2.5">
            <h3 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug px-1">
              3 Langkah Praktis Menggunakannya:
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
              <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs transition-all flex flex-col justify-between">
                <div>
                  <div className="flex items-start gap-2 mb-1.5">
                    <span className="text-[10px] font-black px-2 py-0.5 bg-[#EBF9C5] text-[#0B291F] border border-[#DEF022] rounded-md">1</span>
                    <h4 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug">
                      Daftarkan Sekali di HP
                    </h4>
                  </div>
                  <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left">
                    Buka menu <span className="font-semibold text-[#0B291F]">Akun</span> di HP ini, lalu sentuh sensor fingerprint untuk pendaftaran awal.
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs transition-all flex flex-col justify-between">
                <div>
                  <div className="flex items-start gap-2 mb-1.5">
                    <span className="text-[10px] font-black px-2 py-0.5 bg-[#EBF9C5] text-[#0B291F] border border-[#DEF022] rounded-md">2</span>
                    <h4 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug">
                      Tiba di Area Sekolah
                    </h4>
                  </div>
                  <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left">
                    Saat tiba di lingkungan sekolah, buka aplikasi Smart Absensi Guru di HP Anda.
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs transition-all flex flex-col justify-between">
                <div>
                  <div className="flex items-start gap-2 mb-1.5">
                    <span className="text-[10px] font-black px-2 py-0.5 bg-[#DEF022] text-[#0B291F] rounded-md">3</span>
                    <h4 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug">
                      Sentuh Sensor HP
                    </h4>
                  </div>
                  <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left">
                    Cukup tempelkan jari pada sensor HP Anda, presensi langsung <span className="font-semibold text-[#0D5C46]">sukses tercatat seketika</span>.
                  </p>
                </div>
              </div>
            </div>

            {/* Quick Action Button for Biometric */}
            {onOpenBiometricEnroll && (
              <div className="pt-1.5 flex justify-center">
                <Button
                  onClick={onOpenBiometricEnroll}
                  variant="primary"
                  className="w-full sm:w-auto px-5 py-2.5 font-bold text-xs min-h-11 rounded-xl shadow-xs bg-[#0D5C46] hover:bg-[#0A4333]"
                >
                  <Smartphone className="w-4 h-4 mr-1.5" />
                  {isBioEnrolled ? 'Uji Coba Sidik Jari Sekarang' : 'Daftarkan Sidik Jari di HP Ini Sekarang'}
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── TAB 3: CARA PENGUMPULAN POIN & LENCANA ────────────────────────── */}
      {activeTab === 'POINTS' && (
        <div className="space-y-3">
          {/* Card: Pengenalan Poin */}
          <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs transition-all flex flex-col justify-between">
            <div>
              <div className="flex items-start gap-2.5 mb-2">
                <span className="w-7 h-7 rounded-lg bg-[#EBF9C5] text-[#0D5C46] border border-[#DEF022] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </span>
                <h3 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug pt-0.5">
                  Apa itu Poin Disiplin Guru?
                </h3>
              </div>
              <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left">
                Poin Disiplin adalah sistem <span className="font-semibold text-[#0B291F]">penghargaan dan apresiasi otomatis</span> atas kedisiplinan dan dedikasi Bapak/Ibu Guru. Setiap aktivitas presensi yang tepat waktu dan tertib akan dihitung menjadi poin performa guru.
              </p>
            </div>
          </div>

          {/* Grid 4 Sumber Poin */}
          <div className="space-y-2.5">
            <h3 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug px-1 flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-[#0D5C46]" />
              <span>Dari Mana Saja Poin Dikumpulkan?</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs transition-all flex flex-col justify-between">
                <div>
                  <div className="flex items-start gap-2.5 mb-2">
                    <span className="w-7 h-7 rounded-lg bg-[#EEF9F4] text-[#0D5C46] border border-[#D1E7DD] flex items-center justify-center shrink-0">
                      <Clock className="w-4 h-4" />
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug pt-0.5">
                      Presensi Masuk Tepat Waktu <span className="text-[10px] sm:text-xs text-[#0D5C46] font-normal block sm:inline">(+Poin Harian)</span>
                    </h4>
                  </div>
                  <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left">
                    Melakukan absensi masuk sebelum batas toleransi jam kerja memberikan <span className="font-semibold text-[#0B291F]">poin penuh</span> setiap hari kerja.
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs transition-all flex flex-col justify-between">
                <div>
                  <div className="flex items-start gap-2.5 mb-2">
                    <span className="w-7 h-7 rounded-lg bg-[#EEF9F4] text-[#0D5C46] border border-[#D1E7DD] flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug pt-0.5">
                      Presensi Pulang Tertib <span className="text-[10px] sm:text-xs text-[#0D5C46] font-normal block sm:inline">(+Poin Kehadiran)</span>
                    </h4>
                  </div>
                  <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left">
                    Melengkapi absensi pulang saat jam kerja berakhir memastikan status hadir penuh dan rekam jejak tertib.
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs transition-all flex flex-col justify-between">
                <div>
                  <div className="flex items-start gap-2.5 mb-2">
                    <span className="w-7 h-7 rounded-lg bg-[#EBF9C5] text-[#0D5C46] border border-[#DEF022] flex items-center justify-center shrink-0">
                      <Flame className="w-4 h-4" />
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug pt-0.5">
                      Tantangan Konsistensi <span className="text-[10px] sm:text-xs text-[#0D5C46] font-normal block sm:inline">(Streak Presensi)</span>
                    </h4>
                  </div>
                  <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left">
                    Hadir tepat waktu berturut-turut membuka <span className="font-semibold text-[#0B291F]">Lencana Disiplin</span> (Perunggu, Perak, Emas, hingga Teladan Utama) dengan bonus poin spesial.
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs transition-all flex flex-col justify-between">
                <div>
                  <div className="flex items-start gap-2.5 mb-2">
                    <span className="w-7 h-7 rounded-lg bg-[#EEF9F4] text-[#0D5C46] border border-[#D1E7DD] flex items-center justify-center shrink-0">
                      <BookOpen className="w-4 h-4" />
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug pt-0.5">
                      Ketuntasan Jurnal <span className="text-[10px] sm:text-xs text-[#0D5C46] font-normal block sm:inline">(Administrasi Mengajar)</span>
                    </h4>
                  </div>
                  <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left">
                    Mengisi jurnal kelas harian dan kelengkapan administrasi mengajar memperkaya rekam jejak profesional guru.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Card: Manfaat Poin */}
          <div className="bg-[#EEF9F4] rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs flex flex-col justify-between">
            <div>
              <div className="flex items-start gap-2.5 mb-2">
                <span className="w-7 h-7 rounded-lg bg-[#EBF9C5] text-[#0D5C46] border border-[#DEF022] flex items-center justify-center shrink-0">
                  <Scale className="w-4 h-4" />
                </span>
                <h3 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug pt-0.5">
                  Untuk Apa Poin Tersebut?
                </h3>
              </div>
              <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left">
                Poin dan lencana ini dipantau langsung oleh <span className="font-semibold text-[#0B291F]">Kepala Sekolah</span> pada <em>Dashboard Apresiasi Guru</em> sebagai dasar pertimbangan resmi penerbitan <span className="font-semibold text-[#0B291F]">Piagam Penghargaan Guru Teladan</span> dan apresiasi berkala dari sekolah.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 4: KEAMANAN & PRIVASI GURU (CARA 1 RESMI) ──────────────────── */}
      {activeTab === 'SECURITY' && (
        <div className="space-y-3">
          {/* Banner Jaminan Privasi */}
          <div className="bg-[#EEF9F4] rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs space-y-1.5">
            <div className="flex items-start gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-white text-[#0D5C46] border border-[#D1E7DD] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </span>
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug">
                  Jaminan Privasi &amp; Keamanan Data Guru
                </h3>
                <p className="text-[10px] sm:text-[11px] text-[#0D5C46] font-semibold pt-0.5">
                  100% Aman, Bebas Sadap, &amp; Tidak Melacak Aktivitas Pribadi
                </p>
              </div>
            </div>
            <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left">
              Aplikasi <span className="font-semibold text-[#0B291F]">Smart Absensi Guru</span> dirancang dengan memprioritaskan rasa aman, kenyamanan, dan perlindungan privasi seluruh Dewan Guru dan Tenaga Kependidikan.
            </p>
          </div>

          {/* Grid 4 Pilar Keamanan */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
            {/* Pilar 1: GPS */}
            <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs transition-all flex flex-col justify-between">
              <div>
                <div className="flex items-start gap-2.5 mb-2">
                  <span className="w-7 h-7 rounded-lg bg-[#EEF9F4] text-[#0D5C46] border border-[#D1E7DD] flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4" />
                  </span>
                  <h4 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug pt-0.5">
                    1. Mengapa Izin Lokasi (GPS)?
                  </h4>
                </div>
                <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left space-y-1">
                  • GPS <span className="font-semibold text-[#0B291F]">hanya aktif 2–3 detik saat menekan tombol absen</span> untuk memastikan Anda berada di sekolah.<br />
                  • Sistem <span className="font-semibold text-[#0B291F]">tidak pernah melacak perjalanan, rumah, atau aktivitas di luar sekolah</span>. Begitu selesai, GPS otomatis mati seketika.
                </p>
              </div>
            </div>

            {/* Pilar 2: Kamera */}
            <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs transition-all flex flex-col justify-between">
              <div>
                <div className="flex items-start gap-2.5 mb-2">
                  <span className="w-7 h-7 rounded-lg bg-[#EEF9F4] text-[#0D5C46] border border-[#D1E7DD] flex items-center justify-center shrink-0">
                    <Camera className="w-4 h-4" />
                  </span>
                  <h4 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug pt-0.5">
                    2. Mengapa Izin Kamera?
                  </h4>
                </div>
                <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left space-y-1">
                  • Kamera <span className="font-semibold text-[#0B291F]">hanya digunakan sebagai pemindai kode QR</span> (sama seperti kasir memindai barcode belanjaan).<br />
                  • Kamera <span className="font-semibold text-[#0B291F]">otomatis tertutup seketika</span> setelah kode QR berhasil dibaca.
                </p>
              </div>
            </div>

            {/* Pilar 3: Sidik Jari */}
            <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs transition-all flex flex-col justify-between">
              <div>
                <div className="flex items-start gap-2.5 mb-2">
                  <span className="w-7 h-7 rounded-lg bg-[#EEF9F4] text-[#0D5C46] border border-[#D1E7DD] flex items-center justify-center shrink-0">
                    <Fingerprint className="w-4 h-4" />
                  </span>
                  <h4 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug pt-0.5">
                    3. Apakah Sidik Jari Aman?
                  </h4>
                </div>
                <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left space-y-1">
                  • <span className="font-semibold text-[#0D5C46]">100% Sangat Aman.</span> Menggunakan standar keamanan perbankan (<em>WebAuthn Passkey</em>).<br />
                  • Sidik jari <span className="font-semibold text-[#0B291F]">tidak pernah dikirim ke server maupun database</span>. Sensor HP hanya memberi sinyal validasi.
                </p>
              </div>
            </div>

            {/* Pilar 4: Web PWA */}
            <div className="bg-white rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs transition-all flex flex-col justify-between">
              <div>
                <div className="flex items-start gap-2.5 mb-2">
                  <span className="w-7 h-7 rounded-lg bg-[#EEF9F4] text-[#0D5C46] border border-[#D1E7DD] flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4" />
                  </span>
                  <h4 className="text-xs sm:text-sm font-bold text-[#0B291F] leading-snug pt-0.5">
                    4. Kenapa Memakai Web/PWA?
                  </h4>
                </div>
                <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left space-y-1">
                  • Berbasis PWA resmi agar <span className="font-semibold text-[#0B291F]">sangat ringan (beberapa MB), hemat memori HP, dan hemat kuota</span>.<br />
                  • Dijamin <span className="font-semibold text-[#0B291F]">100% bebas dari iklan komersial, malware, atau virus</span>.
                </p>
              </div>
            </div>
          </div>

          {/* Bagian Salin Pesan untuk Grup WA Guru */}
          <div className="bg-[#F4FBF7] rounded-xl sm:rounded-2xl p-3.5 sm:p-4 border border-[#D1E7DD] shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#0D5C46]" />
                <h4 className="font-bold text-[#0B291F] text-xs sm:text-sm leading-snug">
                  Pesan Resmi untuk Grup WhatsApp Guru
                </h4>
              </div>
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#EBF9C5] text-[#0B291F] border border-[#DEF022] shrink-0">
                Siap Dibagikan
              </span>
            </div>

            <p className="text-[11.5px] sm:text-xs text-[#4A7364] leading-relaxed text-left">
              Anda dapat menyalin atau langsung membagikan teks pengumuman resmi ini ke grup WhatsApp Dewan Guru agar seluruh guru paham dan merasa tenang:
            </p>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopyText}
                className={`flex-1 py-2.5 px-3 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer min-h-11 ${
                  copied
                    ? 'bg-[#0D5C46] text-[#DEF022]'
                    : 'bg-[#0D5C46] hover:bg-[#0A4333] text-white active:scale-98'
                }`}
              >
                {copied ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Teks Berhasil Disalin!' : 'Salin Teks untuk Grup WhatsApp'}</span>
              </button>

              <button
                type="button"
                onClick={handleShareWhatsApp}
                className="py-2.5 px-4 bg-[#EBF9C5] hover:bg-[#DEF022] text-[#0B291F] border border-[#DEF022] font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-1.5 shadow-2xs active:scale-98 cursor-pointer min-h-11 shrink-0"
              >
                <Share2 className="w-3.5 h-3.5 text-[#0D5C46]" />
                <span>Bagikan ke WhatsApp</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── BOTTOM RETURN BUTTON (Mobile Friendly Thumb Reach) ──────────── */}
      {onBack && (
        <div className="pt-2 flex justify-center">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F4FBF7] hover:bg-[#EEF9F4] active:scale-95 text-xs font-bold text-[#0B291F] transition-all cursor-pointer min-h-11 border border-[#D1E7DD] shadow-2xs"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#0D5C46]" />
            <span>{backLabel}</span>
          </button>
        </div>
      )}
    </section>
  );
};
