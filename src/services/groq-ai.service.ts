import { APP_CONFIG } from '../config/app.config';
import { isFeatureEnabled } from '../config/feature-flags.config';
import { logger } from '../utils/logger.utils';
import { buildAuthenticatedFetchOptions } from '../utils/api-auth.utils';
import type { HomeroomStudentDevelopmentItem } from '../types/homeroom.types';
import {
  generateAutomaticEraporNote,
  type EraporNoteTone,
  type EraporSemester,
} from '../utils/homeroom-erapor-notes.utils';

export interface LeaveAnalysisResult {
  polishedReason: string;
  recommendation: 'RECOMMENDED_APPROVE' | 'NEEDS_CLARIFICATION' | 'STANDARD_REVIEW';
  confidence: number;
  summary: string;
}

export interface AttendanceMetricsPayload {
  totalTeachers: number;
  presentCount: number;
  lateCount: number;
  leaveCount: number;
  absentCount: number;
  dateStr?: string;
}

export interface ScanRejectionDiagnosisParams {
  rawQrData?: string;
  distanceMeters?: number;
  allowedRadius?: number;
  gpsAccuracy?: number;
  userRole?: string;
  errorType: 'INVALID_QR' | 'OUT_OF_GEOFENCE' | 'MISSING_GPS' | 'CAMERA_ERROR' | 'UNKNOWN';
}

export interface ScanRejectionDiagnosisResult {
  diagnosisTitle: string;
  diagnosisDetail: string;
  actionSuggestion: string;
  suggestedFixMethod: 'MANUAL_CODE' | 'GPS_BYPASS' | 'RETRY' | 'AUTO_CORRECTION';
  prefilledCorrectionReason: string;
}

export class GroqAIService {
  /**
   * Diagnoses barcode/QR code scan rejection and generates AI solution & auto-correction draft
   */
  public static async diagnoseScanRejection(
    params: ScanRejectionDiagnosisParams
  ): Promise<ScanRejectionDiagnosisResult> {
    const role = params.userRole || 'GURU';

    const prompt = `Anda adalah "AI Barcode Diagnostic Engine" untuk aplikasi Smart Absensi Guru.
Pengguna (${role}) mengalami penolakan (REJECTED) saat mencoba scan barcode/QR presensi.

Data Diagnosa:
- Tipe Failure: ${params.errorType}
- Scanned Text: "${params.rawQrData || 'N/A'}"
- Jarak terdeteksi: ${params.distanceMeters ?? 'N/A'} meter (Radius Maksimum: ${params.allowedRadius ?? 100} meter)
- Akurasi GPS HP: ±${params.gpsAccuracy ?? 'N/A'} meter

Berikan analisis diagnosa mendalam dan berikan HANYA format JSON berikut (tanpa markdown codeblock):
{
  "diagnosisTitle": "judul singkat diagnosa AI",
  "diagnosisDetail": "penjelasan detail 1-2 kalimat mengapa scan direject",
  "actionSuggestion": "langkah praktis perbaikan untuk user",
  "suggestedFixMethod": "MANUAL_CODE",
  "prefilledCorrectionReason": "kalimat alasan koreksi otomatis yang siap dikirim"
}
*Note for suggestedFixMethod: pilihlah salah satu dari ["MANUAL_CODE", "GPS_BYPASS", "RETRY", "AUTO_CORRECTION"]*`;

    const apiOutput = await this.callGroqAPI([
      { role: 'system', content: 'Anda adalah AI Barcode Diagnostic Engine yang membalas HANYA dalam JSON valid.' },
      { role: 'user', content: prompt },
    ]);

    if (apiOutput) {
      try {
        const cleaned = apiOutput.replace(/```json/g, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(cleaned);
        return {
          diagnosisTitle: parsed.diagnosisTitle || 'Analisis Diagnosa AI',
          diagnosisDetail: parsed.diagnosisDetail || 'Terjadi kendala verifikasi barcode/lokasi presensi.',
          actionSuggestion: parsed.actionSuggestion || 'Gunakan metode input kode manual atau koordinat GPS.',
          suggestedFixMethod: parsed.suggestedFixMethod || (params.errorType === 'INVALID_QR' ? 'MANUAL_CODE' : 'GPS_BYPASS'),
          prefilledCorrectionReason: parsed.prefilledCorrectionReason || `Pengajuan koreksi presensi ${role} karena kendala pemindaian barcode (${params.errorType}).`,
        };
      } catch (err) {
        logger.warn('GroqAIService', 'Failed to parse Groq AI diagnosis JSON, using smart fallback', err);
      }
    }

    // Smart Local Fallback Diagnosis Engine (if offline or API key missing)
    if (params.errorType === 'OUT_OF_GEOFENCE') {
      const dist = params.distanceMeters || 120;
      const radius = params.allowedRadius || 100;
      return {
        diagnosisTitle: '📍 Lokasi Terdeteksi Di Luar Radius Sekolah',
        diagnosisDetail: `HP Anda terdeteksi berada ${dist} meter dari pusat sekolah (batas maksimum ${radius}m). Hal ini biasanya terjadi karena pembacaan GPS meleset di dalam ruangan.`,
        actionSuggestion: 'Dekati area terbuka/pintu kantor atau gunakan tombol "Absen via GPS Sekolah".',
        suggestedFixMethod: 'GPS_BYPASS',
        prefilledCorrectionReason: `Pengajuan koreksi presensi ${role} akibat GPS meleset (${dist}m di luar radius ${radius}m saat di sekolah).`,
      };
    }

    if (params.errorType === 'INVALID_QR') {
      return {
        diagnosisTitle: '📷 Format Barcode / QR Tidak Dikenali',
        diagnosisDetail: `String barcode "${params.rawQrData || 'N/A'}" tidak sesuai dengan seed resmi sekolah. Kemungkinan poster terkena pantulan cahaya, buram, atau menggunakan format fisik lama.`,
        actionSuggestion: 'Gunakan tombol "Input Kode Barcode Manual" untuk mengetik kode poster langsung.',
        suggestedFixMethod: 'MANUAL_CODE',
        prefilledCorrectionReason: `Pengajuan koreksi presensi ${role} dikarenakan fisik barcode/QR poster di sekolah tidak terbaca sempurna.`,
      };
    }

    return {
      diagnosisTitle: '⚠️ Verifikasi Presensi Belum Berhasil',
      diagnosisDetail: 'Terjadi kendala sinyal atau pemindaian kamera saat memproses data presensi Anda.',
      actionSuggestion: 'Coba pindai ulang atau ajukan koreksi presensi otomatis ke Admin/Kepsek.',
      suggestedFixMethod: 'AUTO_CORRECTION',
      prefilledCorrectionReason: `Pengajuan koreksi presensi ${role} dikarenakan kendala sistem pemindaian barcode.`,
    };
  }

  /**
   * Helper method to call Groq API directly with fallback handling
   */
  private static async callGroqAPI(messages: Array<{ role: string; content: string }>): Promise<string | null> {
    if (!isFeatureEnabled('ENABLE_AI_ASSISTANT')) {
      logger.warn('GroqAIService', 'AI Assistant feature flag is disabled');
      return null;
    }

    const configuredModel = APP_CONFIG.GROQ_MODEL || 'qwen/qwen3.8-27b';

    // Zero-Trust Secure Path: Route strictly through Serverless AI Proxy (/api/ai)
    // The browser client never holds GROQ_API_KEY and never calls api.groq.com directly.
    if (typeof window !== 'undefined') {
      try {
        const proxyRes = await fetch(
          '/api/ai',
          buildAuthenticatedFetchOptions('POST', {
            messages,
            model: configuredModel,
          })
        );

        if (proxyRes.ok) {
          const proxyData = await proxyRes.json().catch(() => ({}));
          if (proxyData.success && proxyData.content) {
            return String(proxyData.content).trim();
          }
        }
      } catch {
        // Fallback to deterministic heuristic response below if proxy is unreachable
      }
    }

    return null;
  }

  /**
   * Refines raw teacher leave / correction reason into formal Indonesian text & gives approval recommendation
   */
  public static async analyzeLeaveReason(
    rawReason: string,
    leaveType: string = 'IZIN'
  ): Promise<LeaveAnalysisResult> {
    if (!rawReason || !rawReason.trim()) {
      return {
        polishedReason: 'Mohon maaf, alasan pengajuan belum diisi.',
        recommendation: 'NEEDS_CLARIFICATION',
        confidence: 0,
        summary: 'Alasan tidak diisi.',
      };
    }

    const prompt = `Anda adalah Asisten Administrasi Sekolah di SMP Terpadu Al-Ittihadiyah & SMA Terpadu As Salaam.
Tugas Anda: Rapikan alasan permohonan ${leaveType} dari seorang guru agar menggunakan bahasa Indonesia yang formal, santun, dan jelas.

Alasan Mentah Guru: "${rawReason}"

Berikan respon HANYA dalam format JSON persis seperti berikut (tanpa markdown backtick):
{
  "polishedReason": "alasan formal yang disempurnakan",
  "recommendation": "RECOMMENDED_APPROVE",
  "confidence": 0.95,
  "summary": "ringkasan 1 kalimat"
}`;

    const apiOutput = await this.callGroqAPI([
      { role: 'system', content: 'Anda adalah asisten AI sekolah yang merespon dalam format JSON valid.' },
      { role: 'user', content: prompt },
    ]);

    if (apiOutput) {
      try {
        const cleaned = apiOutput.replace(/```json/g, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(cleaned);
        return {
          polishedReason: parsed.polishedReason || rawReason,
          recommendation: parsed.recommendation || 'RECOMMENDED_APPROVE',
          confidence: parsed.confidence || 0.9,
          summary: parsed.summary || 'Pengajuan diproses secara otomatis oleh AI.',
        };
      } catch (err) {
        logger.warn('GroqAIService', 'Failed to parse Groq JSON response, using text fallback', err);
      }
    }

    // Smart Local Fallback Response (if offline / missing API key)
    const trimmed = rawReason.trim();
    const formalPrefix = leaveType === 'CUTI' ? 'Mengajukan permohonan cuti resmi dikarenakan ' : 'Mengajukan permohonan izin tidak masuk dikarenakan ';
    const polished = trimmed.length < 15 ? `${formalPrefix}${trimmed.toLowerCase()}. Keterangan lebih lanjut telah dikonfirmasi ke pihak sekolah.` : trimmed;

    return {
      polishedReason: polished,
      recommendation: trimmed.length > 10 ? 'RECOMMENDED_APPROVE' : 'NEEDS_CLARIFICATION',
      confidence: 0.85,
      summary: 'Teks disempurnakan dengan Smart Local AI Engine.',
    };
  }

  /**
   * Generates a narrative executive summary of daily attendance metrics for Kepsek
   */
  public static async generateExecutiveSummary(metrics: AttendanceMetricsPayload): Promise<string> {
    const prompt = `Anda adalah Asisten Eksekutif Kepala Sekolah.
Buatkan 1 paragraf ringkasan eksekutif yang profesional dan singkat mengenai kehadiran guru hari ini berdasarkan data berikut:
- Total Guru: ${metrics.totalTeachers}
- Hadir Tepat Waktu: ${metrics.presentCount}
- Terlambat: ${metrics.lateCount}
- Izin / Cuti: ${metrics.leaveCount}
- Alpa / Belum Absen: ${metrics.absentCount}

Berikan respon dalam bahasa Indonesia yang ringkas, menyemangati, dan menyoroti persentase kehadiran.`;

    const apiOutput = await this.callGroqAPI([
      { role: 'system', content: 'Anda adalah Asisten Eksekutif Kepala Sekolah yang profesional.' },
      { role: 'user', content: prompt },
    ]);

    if (apiOutput) return apiOutput;

    // Smart Local Fallback Summary
    const pct = metrics.totalTeachers > 0 ? Math.round(((metrics.presentCount + metrics.lateCount) / metrics.totalTeachers) * 100) : 0;
    return `Laporan Kehadiran Guru: Sebanyak ${metrics.presentCount} dari ${metrics.totalTeachers} guru hadir tepat waktu (Tingkat kehadiran: ${pct}%). Terdapat ${metrics.lateCount} guru terlambat dan ${metrics.leaveCount} guru mengajukan izin/cuti.`;
  }

  /**
   * Refines raw reward description input by Kepala Sekolah for Juara 1 teacher.
   * Fixes typos, grammar, and formats into professional executive Indonesian appreciation text.
   */
  public static async refinePrincipalRewardProposal(params: {
    rawRewardText: string;
    teacherName: string;
    totalPoints: number;
    monthName?: string;
  }): Promise<{ polishedText: string; summary: string }> {
    const raw = params.rawRewardText.trim();
    if (!raw) {
      return {
        polishedText: '',
        summary: 'Teks hadiah belum diisi.',
      };
    }

    const prompt = `Anda adalah "AI Editor Eksekutif Kepala Sekolah" di SMP Terpadu Al-Ittihadiyah & SMA Terpadu As Salaam.
Kepala Sekolah (Farhan Sopian Sahid, S.Pd.I) sedang menentukan hadiah khusus untuk guru yang meraih JUARA 1 DISIPLIN BULANAN (Poin Terbanyak: ${params.totalPoints} PTS):
Nama Guru Juara 1: ${params.teacherName}
Catatan Hadiah Mentah dari Kepala Sekolah (mungkin ada salah ketik/typo, bahasa santai, atau singkatan):
"${raw}"

Tugas Anda:
1. Koreksi seluruh salah ketik (typo), singkatan, dan ejaan.
2. Sempurnakan susunan kalimat menjadi bahasa apresiasi resmi kepala sekolah yang elegan, berwibawa, penuh penghargaan, namun tetap mempertahankan hadiah riil apa yang dimaksud (jangan ubah jenis hadiahnya).
3. Berikan respon HANYA dalam format JSON berikut (tanpa markdown backtick):
{
  "polishedText": "kalimat apresiasi hadiah yang disempurnakan",
  "summary": "ringkasan jenis hadiah (1 baris)"
}`;

    const apiOutput = await this.callGroqAPI([
      { role: 'system', content: 'Anda adalah AI Editor Eksekutif Kepala Sekolah yang membalas HANYA dalam format JSON valid.' },
      { role: 'user', content: prompt },
    ]);

    if (apiOutput) {
      try {
        const cleaned = apiOutput.replace(/```json/g, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(cleaned);
        return {
          polishedText: parsed.polishedText || raw,
          summary: parsed.summary || 'Hadiah Juara 1 Disiplin',
        };
      } catch (err) {
        logger.warn('GroqAIService', 'Failed to parse Groq AI reward JSON, fallback to smart heuristic', err);
      }
    }

    // Smart Local Heuristic Fallback (typo correction + official phrasing)
    let cleanedText = raw
      .replace(/\bblanja\b/gi, 'belanja')
      .replace(/\bkluarga\b/gi, 'keluarga')
      .replace(/\bbngkisan\b/gi, 'bingkisan')
      .replace(/\brp\s*([0-9.]+)/gi, 'Rp $1,-')
      .replace(/\byg\b/gi, 'yang')
      .replace(/\bdg\b/gi, 'dengan')
      .replace(/\bdan\b/gi, 'serta');

    cleanedText = cleanedText.charAt(0).toUpperCase() + cleanedText.slice(1);
    const polished = `Sebagai wujud apresiasi istimewa atas kedisiplinan tertinggi, Kepala Sekolah menganugerahkan ${cleanedText} kepada ${params.teacherName} atas keteladanan paripurna bulan ini.`;

    return {
      polishedText: polished,
      summary: `Apresiasi Kehormatan Juara 1: ${cleanedText}`,
    };
  }

  /**
   * Smart Assistant Chatbot Endpoint (Tanya SAGA) for interactive Q&A & two-way voice chat
   */
  public static async askSmartAssistant(
    question: string,
    userRole: string = 'GURU',
    history: Array<{ role: 'user' | 'assistant'; content: string }> = []
  ): Promise<string> {
    if (!question || !question.trim()) {
      return 'Halo! Saya SAGA. Silakan sampaikan pertanyaan Anda seputar presensi, izin, atau fitur aplikasi.';
    }

    const systemPrompt = `Anda adalah "SAGA" (Smart Absensi Guru Assistant) untuk aplikasi Smart Absensi Guru (SMP Terpadu Al-Ittihadiyah).
Pengguna saat ini berperan sebagai: ${userRole}.
Jawab dengan Bahasa Indonesia yang hangat, jelas, sopan, dan ringkas (maksimal 3 kalimat padat tanpa tanda markdown bintang atau pagar agar nyaman dibaca maupun dibacakan lewat audio suara).

Pengetahuan resmi sistem SAGA:
- Login menggunakan Nomor Pokok Pegawai (NPP) atau nomor HP terdaftar; PIN bawaan akun baru adalah 123456 dan wajib diganti pada login pertama.
- Scan QR Poster Pintu Sekolah memiliki toleransi radius 500 meter saat sinyal GPS di dalam gedung melemah, sambil tetap mencatat koordinat GPS fisik asli guru.
- Sidik Jari HP (WebAuthn Biometrik) memakai radius ketat 50-100 meter dan terbuka otomatis bagi guru dengan minimal 200 poin disiplin per bulan (+10 poin per presensi tepat waktu).
- Permission Guard mewajibkan izin Notifikasi, Lokasi GPS, dan Kamera aktif sebelum absen. Fake GPS otomatis ditolak, dan koordinat tanpa desimal (seperti -6613144) disanitasi otomatis menjadi -6.613144.
- Jam masuk tepat waktu sebelum 07:00 WIB; jam pulang Senin-Kamis 13:00 WIB dan Jumat 11:00 WIB.
- Mode Offline IndexedDB menyimpan absen di HP saat WiFi/sinyal putus dan otomatis menyinkronkan ke cloud saat terhubung kembali.
- Fitur lain: Pengajuan Izin/Cuti & Koreksi Absen, Jadwal Mengajar, Koreksi Soal Ujian (PG A-D & Esai 1-4 dengan draf otomatis), Notifikasi sinkron lintas perangkat, serta ekspor Rekap PDF/Excel resmi.`;

    const recentHistory = Array.isArray(history)
      ? history.slice(-6).filter((h) => h && typeof h.content === 'string' && h.content.trim() !== '')
      : [];

    const apiOutput = await this.callGroqAPI([
      { role: 'system', content: systemPrompt },
      ...recentHistory,
      { role: 'user', content: question },
    ]);

    if (apiOutput) {
      return apiOutput.replace(/[*_#`]/g, '').trim();
    }

    // Smart Local Fallback Q&A
    const q = question.toLowerCase();
    if (/\b(halo|hai|selamat pagi|selamat siang|selamat sore|assalamualaikum)\b/.test(q)) {
      return 'Halo! Saya SAGA, asisten suara Smart Absensi Guru. Ada kendala presensi, jadwal, izin, atau koreksi soal yang ingin Anda tanyakan hari ini?';
    }
    if (q.includes('login') || q.includes('pin') || q.includes('npp') || q.includes('sandi')) {
      return 'Silakan login memakai nomor HP atau NPP terdaftar dengan PIN bawaan 123456 untuk akun baru, lalu segera buat PIN pribadi 6 angka agar akun aman.';
    }
    if (q.includes('poin') || q.includes('sidik jari') || q.includes('biometrik') || q.includes('webauthn')) {
      return 'Setiap presensi tepat waktu menambah 10 poin disiplin. Setelah mencapai minimal 200 poin per bulan, fitur Sidik Jari HP (WebAuthn) pada radius 50 sampai 100 meter akan terbuka otomatis.';
    }
    if (q.includes('poster') || q.includes('500') || q.includes('radius') || q.includes('gps') || q.includes('fake')) {
      return 'Scan QR Poster di pintu sekolah memakai toleransi radius 500 meter sambil tetap mencatat GPS fisik asli guru, sedangkan koordinat manipulatif atau Fake GPS akan langsung ditolak oleh sistem keamanan.';
    }
    if (q.includes('offline') || q.includes('sinyal') || q.includes('wifi') || q.includes('internet')) {
      return 'Saat WiFi atau sinyal seluler melemah, aplikasi menyimpan data presensi ke antrean offline IndexedDB di HP Anda dan otomatis menyinkronkannya ke server begitu koneksi kembali.';
    }
    if (q.includes('absen') || q.includes('scan') || q.includes('qr') || q.includes('barcode')) {
      return 'Untuk presensi, pastikan izin GPS, Notifikasi, dan Kamera aktif lalu ketuk Pindai QR Code dan arahkan ke QR Poster pintu kantor sekolah. Jika kamera terkendala, gunakan tombol Input Kode Manual atau Absen via GPS.';
    }
    if (q.includes('cuti') || q.includes('izin') || q.includes('sakit') || q.includes('koreksi')) {
      return 'Permohonan izin, sakit, cuti, atau koreksi absen dapat diajukan melalui menu Pengajuan Izin atau Koreksi Absen dengan menyertakan alasan yang jelas untuk persetujuan Kepala Sekolah atau Admin.';
    }
    if (q.includes('jam') || q.includes('jadwal') || q.includes('terlambat') || q.includes('pulang')) {
      return 'Batas jam masuk tepat waktu adalah pukul 07:00 WIB, sedangkan jam pulang standar Senin hingga Kamis pukul 13:00 WIB dan hari Jumat pukul 11:00 WIB.';
    }
    if (q.includes('soal') || q.includes('nilai') || q.includes('esai') || q.includes('pg') || q.includes('pdf') || q.includes('excel')) {
      return 'Menu Koreksi Soal mendukung papan cepat PG A-D dan Esai 1-4 dengan penyimpanan draf otomatis anti-hilang, sedangkan rekap kehadiran resmi dapat diekspor ke PDF dan Excel oleh Admin atau Kepala Sekolah.';
    }
    if (/terima kasih|makasih|oke|sip|mantap/.test(q)) {
      return 'Sama-sama! Jangan ragu panggil atau ketik pertanyaan ke SAGA kapan saja bila perlu bantuan.';
    }

    return `Terima kasih atas pertanyaan Anda mengenai "${question}". Anda dapat menanyakan seputar QR Poster 500m, syarat 200 poin Sidik Jari, mode offline, pengajuan izin, maupun koreksi ujian.`;
  }

  /**
   * Telegram Admin AI Technical Assistant
   * Understands all bugs, errors, geofencing, QR codes, biometric, RFID, schedules, and Supabase architecture.
   */
  public static async answerTelegramAdminQuery(query: string, senderName?: string): Promise<string> {
    if (!query || !query.trim()) {
      return 'Halo! Silakan ketik pertanyaan atau kendala teknis/error yang ingin Anda tanyakan.';
    }

    const systemPrompt = `Kamu adalah asisten teknis resmi Smart Absensi Guru (SMP Terpadu Al-Ittihadiyah & SMA Terpadu As Salaam).
Lawan bicaramu adalah Admin / Pengelola sekolah${senderName ? ` bernama ${senderName}` : ''}.

GAYA BICARA & KEPRIBADIAN (WAJIB DIPATUHI):
- Jawablah seperti MANUSIA ASLI yang ramah, hangat, santai tapi profesional, seperti rekan IT sekolah yang pintar, sigap, dan sangat menguasai seluk-beluk logika sistem Smart Absensi Guru.
- JANGAN seperti robot kaku. HINDARI pembuka formal yang kaku seperti "Berdasarkan arsitektur sistem...".
- LANGSUNG ke inti jawaban secara padat, ringkas, dan jelas (cukup 2-3 paragraf pendek atau poin-poin praktis). Sangat nyaman dibaca di layar HP.
- Gunakan bahasa Indonesia natural sehari-hari yang sopan dan hangat (pakai emoji secukupnya agar bersahabat 😊).
- Pastikan jawaban selalu TUNTAS dan selesai sampai akhir kalimat.

KNOWLEDGE BASE LENGKAP SMART ABSENSI GURU (HARUS TEPAT & AKURAT):

1. ATURAN IZIN PERANGKAT & PERMISSION GUARD (SANGAT KETAT):
   - Sistem memiliki fitur "Permission Guard" (AttendancePermissionBlockedModal).
   - Sebelum guru bisa scan QR atau absen biometrik, sistem WAJIB memeriksa 3 izin perangkat:
     a. Izin Notifikasi Web & Mobile (Wajib!)
     b. Izin Lokasi GPS & Geofence (Wajib!)
     c. Izin Kamera Scanner (Wajib jika scan QR!)
   - JIKA ADA IZIN YANG TIDAK DIBERIKAN / DITOLAK (termasuk izin Notifikasi):
     ABSENSI AKAN DITOLAK / DIBLOKIR TOTAL oleh sistem!
     Layar HP guru langsung memunculkan pop-up modal "Izin Perangkat Diperlukan Sebelum Presensi" dan tombol absen tidak bisa diproses sampai menekan tombol "Izinkan" di perizinan browser.
   - Mengapa notifikasi diwajibkan? Karena sistem memerlukan push notification untuk tanda terima konfirmasi presensi masuk/pulang sukses, alarm pengingat jam pulang (13:00 / 11:00), dan pengumuman resmi sekolah.

2. METODE PRESENSI:
   - Scan QR Code Dinamis (refresh berkala di layar monitor admin).
   - Biometrik Sidik Jari (WebAuthn Platform Sensor di HP/laptop guru, tetap divalidasi dengan GPS fisik asli). Jika belum terdaftar, ada auto prompt modal pendaftaran sidik jari.
   - Tap Kartu RFID (untuk siswa & guru piket di alat pembaca fisik, tersimpan di gm_attendance).
   - Koreksi Manual oleh Admin jika ada kendala darurat.

3. SAFETY ENGINE & GEOFENCING (GPS):
   - 5-Step Deterministic State Machine: CHECKING_COOLDOWN -> VALIDATING_GPS -> CHECKING_PHOTO -> SUBMITTING -> RECORDED.
   - Radius Geofence Standar: 100 meter dari sekolah.
   - Mode Door Poster QR: Khusus poster QR di pintu gerbang sekolah, sistem memberi toleransi buffer 500 meter agar guru tidak gagal absen, dengan tetap mencatat titik koordinat GPS asli guru.
   - Fake GPS / Mock Location otomatis ditolak (Error GPS_003).
   - Auto Coordinate Sanitization: Koordinat integer (misal -6613144) otomatis disanitasi jadi -6.613144.

4. JAM KERJA & JAM PULANG:
   - Jam Masuk Standar: Sebelum pukul 07:00 WIB (lewat dari itu tercatat terlambat).
   - Jam Pulang Senin s.d. Kamis: 13:00 WIB.
   - Jam Pulang Jumat: 11:00 WIB.
   - Hari Piket: SENIN s.d. JUMAT (jadwal tersimpan di tabel gm_schedule Supabase).

5. DATABASE & SINKRONISASI:
   - Backend: Supabase PostgreSQL Cloud dengan Row Level Security (RLS).
   - NPP (Nomor Pokok Pegawai): Standar resmi penamaan ID guru/pegawai.
   - Sinkronisasi Real-time: Status notifikasi dibaca/belum dan foto profil 100% tersinkron lintas perangkat (Desktop & HP).
   - Mode Offline (IndexedDB): Jika internet sekolah mati, absen tetap tersimpan di HP dan otomatis sinkron saat online.`;

    const apiOutput = await this.callGroqAPI([
      { role: 'system', content: systemPrompt },
      { role: 'user', content: query },
    ]);

    if (apiOutput) return apiOutput;

    return this.getLocalTelegramFallbackAnswer(query);
  }

  /**
   * Smart local fallback answers for common queries if Groq API is offline
   */
  private static getLocalTelegramFallbackAnswer(query: string): string {
    const q = query.toLowerCase();

    if (q.includes('notifikasi') || q.includes('izin notifikasi') || q.includes('perizinan')) {
      return (
        '🔔 *Izin Notifikasi Wajib Diizinkan:*\n\n' +
        'Jika izin notifikasi tidak diizinkan atau dimatikan, sistem **Permission Guard** akan langsung memblokir proses presensi. Layar HP guru akan menampilkan pop-up *"Izin Perangkat Diperlukan Sebelum Presensi"* dan tombol scan QR/biometrik tidak bisa diproses.\n\n' +
        '💡 *Solusi:*\n' +
        'Buka ikon gembok 🔒 di address bar browser HP ➡️ Menu Izin ➡️ Pilih **Izinkan Notifikasi**. Notifikasi ini wajib untuk tanda terima presensi, alarm jam pulang (13:00 / 11:00), dan pengumuman sekolah. 😊'
      );
    }

    if (q.includes('gps_002') || q.includes('luar radius') || q.includes('geofence')) {
      return (
        '📍 *Kendala Lokasi GPS di Luar Radius:*\n\n' +
        'Biasanya ini terjadi karena guru berdiri agak jauh dari titik tengah sekolah. Solusinya gampang:\n\n' +
        '1. Pastikan izin lokasi/GPS di HP aktif dalam mode akurasi tinggi.\n' +
        '2. Minta guru scan di **poster QR pintu gerbang sekolah**, karena ada toleransi buffer sampai **500 meter** sehingga pasti diterima.\n' +
        '3. Coba refresh monitor admin dan minta guru scan ulang ya! 😊'
      );
    }

    if (q.includes('gps_001') || q.includes('izin lokasi') || q.includes('permission')) {
      return (
        '📍 *Izin Lokasi GPS Belum Aktif:*\n\n' +
        'Browser di HP guru memblokir akses lokasi. Tinggal buka:\n' +
        'Pengaturan Chrome di HP ➡️ Pengaturan Situs ➡️ Lokasi ➡️ Pilih **Izinkan** untuk web absensi, lalu muat ulang halaman. 😊'
      );
    }

    if (q.includes('gps_003') || q.includes('fake gps') || q.includes('mock')) {
      return (
        '🛡️ *Terdeteksi Fake GPS:*\n\n' +
        'Sistem mendeteksi aplikasi lokasi palsu aktif di HP guru. Mohon matikan aplikasi Fake GPS atau nonaktifkan *mock location* di pengaturan HP agar bisa absen normal.'
      );
    }

    if (q.includes('qr') || q.includes('scan') || q.includes('barcode')) {
      return (
        '📷 *Kendala Scan QR Code:*\n\n' +
        'Biasanya karena QR code di monitor sudah berganti atau kedaluwarsa. Solusinya:\n' +
        '1. Refresh tampilan QR code di monitor admin.\n' +
        '2. Kalau masih sulit dibaca kamera, guru bisa langsung ketik **kode manual** yang ada di bawah barcode.\n' +
        '3. Pastikan izin kamera browser di HP guru sudah aktif. 👍'
      );
    }

    if (q.includes('sidik jari') || q.includes('biometrik') || q.includes('fingerprint')) {
      return (
        '👆 *Presensi & Pendaftaran Biometrik Sidik Jari:*\n\n' +
        'Guru dapat mendaftarkan sidik jari langsung di HP atau laptop yang memiliki sensor biometrik (WebAuthn). Jika belum terdaftar, sistem akan otomatis menampilkan pop-up pendaftaran saat login. Saat absen biometrik, titik GPS asli guru tetap divalidasi oleh sistem. 😊'
      );
    }

    if (q.includes('piket') || q.includes('jadwal piket')) {
      return (
        '📅 *Jadwal Piket Guru:*\n\n' +
        'Jadwal piket berlaku untuk hari **Senin sampai Jumat**.\n' +
        'Kalau ada perubahan jadwal yang tidak tersimpan setelah refresh, mohon cek pengaturan RLS (Row Level Security) tabel `gm_schedule` di Supabase untuk memastikan izin simpan sudah terbuka. 😊'
      );
    }

    if (q.includes('jam pulang') || q.includes('jadwal') || q.includes('waktu')) {
      return (
        '⏰ *Jadwal Jam Pulang Sekolah:*\n\n' +
        '• **Senin s.d. Kamis:** Pulang pukul **13:00 WIB**\n' +
        '• **Jumat:** Pulang lebih awal pukul **11:00 WIB**\n' +
        '• Jam masuk standar sebelum pukul 07:00 WIB. Semangat bertugas! ✨'
      );
    }

    return (
      `Halo! Pesan Anda: "${query}" sudah kami terima.\n\n` +
      'Sistem absensi berjalan normal. Jika ada kendala spesifik seperti scan QR, sinyal GPS, jam kerja, atau jadwal piket, silakan tanyakan langsung di sini ya! 😊'
    );
  }

  /**
   * Generates AI cloud health diagnostics and recommendations for Supabase & Vercel
   */
  public static async diagnoseCloudHealth(summary: {
    egressUsedMb: number;
    egressLimitMb: number;
    egressPercent: number;
    supabaseLatencyMs: number;
    vercelLatencyMs: number;
    unoptimizedImagesCount: number;
    pendingOfflineRecords: number;
  }): Promise<{ headline?: string; aiAnalysis?: string; aiTips?: string[] } | null> {
    const prompt = `Anda adalah "AI Cloud Infrastructure Health Inspector" untuk aplikasi Smart Absensi Guru.
Berikut data kesehatan infrastruktur web saat ini:
- Supabase PostgREST Egress: ${summary.egressUsedMb} MB dari batas ${summary.egressLimitMb} MB (${summary.egressPercent}%).
- Latensi Database Supabase: ${summary.supabaseLatencyMs} ms.
- Latensi Edge Vercel: ${summary.vercelLatencyMs} ms.
- File Non-WebP di Storage: ${summary.unoptimizedImagesCount}.
- Antrean Offline IndexedDB: ${summary.pendingOfflineRecords} data tertunda.

Berikan analisis kesehatan dan rekomendasi pencegahan pembengkakan kuota dalam format JSON valid (tanpa markdown):
{
  "headline": "headline 1 kalimat tegas dan informatif tentang kesehatan website",
  "aiAnalysis": "analisis 2-3 kalimat mengenai kondisi Supabase dan Vercel",
  "aiTips": ["tips rekomendasi 1", "tips rekomendasi 2", "tips rekomendasi 3"]
}`;

    const apiOutput = await this.callGroqAPI([
      { role: 'system', content: 'Anda adalah AI Cloud Infrastructure Health Inspector yang membalas HANYA format JSON valid tanpa markdown code block.' },
      { role: 'user', content: prompt },
    ]);

    if (apiOutput) {
      try {
        const cleaned = apiOutput.replace(/```json/g, '').replace(/```/g, '').trim();
        return JSON.parse(cleaned);
      } catch (err) {
        logger.warn('GroqAIService', 'Failed to parse AI Cloud Health JSON', err);
      }
    }
    return null;
  }

  /**
   * Generates a polished Indonesian e-Rapor homeroom teacher note via /api/ai proxy,
   * with automatic deterministic fallback when offline or API key is unavailable.
   */
  public static async generateHomeroomEraporNote(params: {
    student: HomeroomStudentDevelopmentItem;
    semester: EraporSemester;
    tone: EraporNoteTone;
    className?: string;
    academicYear?: string;
    currentDraft?: string;
  }): Promise<{ note: string; source: 'AI' | 'AUTO' }> {
    const { student, semester, tone, className, academicYear, currentDraft } = params;
    const fallbackNote = generateAutomaticEraporNote(student, {
      semester,
      tone,
      className,
      academicYear,
    });

    const topSubjects = [...student.subjectScores]
      .filter((s) => s.finalScore >= s.kkm)
      .sort((a, b) => b.finalScore - a.finalScore)
      .slice(0, 2)
      .map((s) => `${s.subject} (${s.finalScore})`)
      .join(', ');

    const remedialSubjects = [...student.subjectScores]
      .filter((s) => s.finalScore < s.kkm)
      .sort((a, b) => a.finalScore - b.finalScore)
      .slice(0, 3)
      .map((s) => `${s.subject} (${s.finalScore}/KKM ${s.kkm})`)
      .join(', ');

    const toneInstruction =
      tone === 'RINGKAS'
        ? '1-2 kalimat sangat padat dan ringkas (maksimal 220 karakter).'
        : tone === 'MOTIVASI'
        ? '2-3 kalimat hangat, apresiatif, dan memotivasi (maksimal 340 karakter).'
        : '2-3 kalimat bahasa Indonesia baku, santun, dan standar e-Rapor Kemendikbud (maksimal 340 karakter).';

    const prompt = `Anda adalah Wali Kelas di SMP Terpadu Al-Ittihadiyah / SMA Terpadu As Salaam.
Tuliskan Catatan Wali Kelas untuk kolom e-Rapor resmi.

Data Siswa (Ringkasan Akademik & Sikap):
- Nama: ${student.fullName}
- Kelas: ${className || student.className}
- Semester: ${semester === 'GENAP' ? 'Genap' : 'Ganjil'} (${academicYear || '2026/2027'})
- Rata-rata nilai: ${student.averageScore !== null ? student.averageScore : 'Belum tersedia'}
- Mapel tuntas: ${student.passedSubjectsCount} dari ${student.gradedSubjectsCount} mapel
- Mapel unggul: ${topSubjects || '-'}
- Mapel perlu pendampingan: ${remedialSubjects || 'Tidak ada'}
- Poin perilaku positif/sikap: ${student.nawasenaPoints} poin
- Indikator pembinaan BK: ${student.counselingCount > 0 ? 'Perlu sinergi komunikasi dengan orang tua' : 'Aman'}
${currentDraft ? `- Draf saat ini (perhalus agar bervariasi): "${currentDraft.slice(0, 400)}"` : ''}

Aturan WAJIB:
1. Gaya tulisan: ${toneInstruction}
2. Sebut siswa dengan sapaan "Ananda ...".
3. Bersifat mendidik, objektif, dan tidak menyalahkan atau membocorkan masalah pribadi.
4. Balas HANYA teks catatan siap tempel ke e-Rapor tanpa tanda kutip, tanpa judul, dan tanpa markdown.`;

    const apiOutput = await this.callGroqAPI([
      {
        role: 'system',
        content:
          'Anda adalah Wali Kelas profesional yang menulis catatan e-Rapor resmi dalam Bahasa Indonesia yang santun, ringkas, dan siap tempel.',
      },
      { role: 'user', content: prompt },
    ]);

    if (apiOutput) {
      const cleaned = apiOutput
        .replace(/^["'`]+|["'`]+$/g, '')
        .replace(/[*_#`]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleaned.length >= 30) {
        return { note: cleaned, source: 'AI' };
      }
    }

    return { note: fallbackNote, source: 'AUTO' };
  }
}
