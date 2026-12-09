import { logger } from '../utils/logger.utils';
import { getCurrentTimeInJakarta, getTodayDateInJakarta } from '../utils/time.utils';
import { GroqAIService } from './groq-ai.service';
import { APP_CONFIG } from '../config/app.config';
import { buildAuthenticatedFetchOptions } from '../utils/api-auth.utils';

export interface TelegramAttendancePayload {
  teacherName: string;
  nip?: string;
  role?: string;
  type: 'CHECK_IN' | 'CHECK_OUT' | string;
  timeStr?: string;
  dateStr?: string;
  method?: string;
  distanceMeters?: number;
  status?: string;
  isOffline?: boolean;
  photoBlob?: Blob | null;
  photoPromise?: Promise<Blob | null>;
}

export interface TelegramAttendanceFailurePayload {
  teacherName: string;
  nip?: string;
  role?: string;
  attemptType?: 'CHECK_IN' | 'CHECK_OUT' | string;
  type?: 'CHECK_IN' | 'CHECK_OUT' | string;
  timeStr?: string;
  dateStr?: string;
  method?: string;
  distanceMeters?: number;
  errorMessage?: string;
  reason?: string;
  errorCode?: string;
}

export interface TelegramWebLoginPayload {
  teacherName: string;
  nip?: string;
  role?: string;
  device?: string;
  timeStr?: string;
  dateStr?: string;
}

export interface TelegramAuditPayload {
  actorId: string;
  actorRole: string;
  actionType: string;
  targetEntity: string;
  reason?: string;
  details?: string;
}

function escapeHtml(text: unknown): string {
  if (text === null || text === undefined) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export class TelegramService {
  /**
   * Bot Token never exists on the client bundle (strict Zero-Trust proxy only).
   */
  public static getBotToken(): string {
    return '';
  }

  /**
   * Target Chat ID is resolved strictly on the server proxy.
   */
  public static getChatId(): string {
    return '';
  }

  /**
   * Serverless proxy /api/telegram handles Telegram credentials securely on the backend.
   */
  public static isConfigured(): boolean {
    return typeof window !== 'undefined';
  }

  /**
   * Sends message strictly via authenticated Serverless Webhook Proxy (/api/telegram).
   */
  public static async sendMessage(
    text: string,
    parseMode: 'HTML' | 'Markdown' = 'HTML',
    targetChatId?: string | number
  ): Promise<{ success: boolean; error?: string }> {
    if (typeof window === 'undefined') {
      return { success: false, error: 'SERVER_PROXY_ONLY' };
    }

    const chatId = targetChatId ? String(targetChatId).trim() : '';

    try {
      const proxyRes = await fetch(
        '/api/telegram',
        buildAuthenticatedFetchOptions('POST', {
          action: 'send_message',
          text,
          chatId: chatId || undefined,
          parseMode,
        })
      );
      const json = await proxyRes.json().catch(() => ({}));
      if (proxyRes.ok && json.success) {
        return { success: true };
      }
      return {
        success: false,
        error: json.errorMessage || json.error || json.reason || `HTTP ${proxyRes.status}`,
      };
    } catch (err: any) {
      logger.warn('TelegramService', 'Kendala koneksi proxy /api/telegram:', err?.message || err);
      return { success: false, error: err?.message || 'NETWORK_ERROR' };
    }
  }

  /**
   * Sends photo strictly via authenticated Serverless Proxy (/api/telegram).
   */
  public static async sendPhoto(
    photoBlob: Blob,
    caption: string,
    parseMode: 'HTML' | 'Markdown' = 'HTML',
    targetChatId?: string | number
  ): Promise<{ success: boolean; error?: string }> {
    const chatId = targetChatId ? String(targetChatId).trim() : '';

    if (!photoBlob || photoBlob.size < 500) {
      logger.warn('TelegramService', 'Invalid or empty photoBlob provided to sendPhoto, fallback to text');
      return this.sendMessage(caption, parseMode, chatId || undefined);
    }

    if (typeof window === 'undefined') {
      return { success: false, error: 'SERVER_PROXY_ONLY' };
    }

    // Telegram Bot API caption hard limit is 1024 characters
    const safeCaption = caption.length > 1020 ? caption.slice(0, 1017) + '...' : caption;

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(photoBlob);
      });

      const proxyRes = await fetch(
        '/api/telegram',
        buildAuthenticatedFetchOptions('POST', {
          action: 'send_photo',
          photoBase64: base64,
          caption: safeCaption,
          chatId: chatId || undefined,
          parseMode,
        })
      );

      const json = await proxyRes.json().catch(() => ({}));
      if (proxyRes.ok && json.success) {
        logger.info('TelegramService', 'Auto-capture photo presensi terkirim via serverless proxy');
        return { success: true };
      }
      logger.warn('TelegramService', 'Gagal mengirim photo via proxy /api/telegram, fallback ke pesan teks...');
      return this.sendMessage(safeCaption, parseMode, chatId || undefined);
    } catch (err: any) {
      logger.warn('TelegramService', 'Error sending photo via /api/telegram, fallback text:', err?.message || err);
      return this.sendMessage(safeCaption, parseMode, chatId || undefined);
    }
  }

  /**
   * Sends a structured Attendance notification (Presensi Guru Masuk/Pulang)
   */
  public static async sendAttendanceNotification(payload: TelegramAttendancePayload): Promise<boolean> {
    const timeStr = payload.timeStr || getCurrentTimeInJakarta();
    const dateStr = payload.dateStr || getTodayDateInJakarta();
    const isCheckIn = payload.type === 'CHECK_IN';
    const typeLabel = isCheckIn ? '🟢 MASUK (Check-In)' : '🔴 PULANG (Check-Out)';

    let methodLabel = '📷 Scan QR Code';
    if (payload.method === 'BIOMETRIC_GPS' || payload.method === 'BIOMETRIC') {
      methodLabel = '👆 Biometrik Sidik Jari (GPS)';
    } else if (payload.method === 'RFID') {
      methodLabel = '💳 Kartu RFID';
    } else if (payload.method === 'MANUAL_CORRECTION') {
      methodLabel = '📝 Koreksi Manual Admin';
    }

    let locationLabel = '📍 Lokasi Terverifikasi';
    if (payload.distanceMeters !== undefined && payload.distanceMeters !== null) {
      locationLabel = `📍 Radius ${Math.round(payload.distanceMeters)}m dari sekolah`;
    }

    const statusBadge = payload.status === 'TERLAMBAT'
      ? '⚠️ TERLAMBAT'
      : (payload.status || '✅ TEPAT WAKTU');

    const offlineBadge = payload.isOffline ? ' [MODE OFFLINE]' : '';
    const headerTitle = 'PRESENSI GURU TERCATAT';

    const message = [
      `📋 <b>${headerTitle}${offlineBadge}</b>`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `👤 <b>Nama:</b> ${escapeHtml(payload.teacherName)}`,
      `🆔 <b>NPP/NIP:</b> ${escapeHtml(payload.nip || '-')}`,
      `🏷️ <b>Role:</b> ${escapeHtml(payload.role || 'GURU')}`,
      `📌 <b>Tipe:</b> ${typeLabel}`,
      `⏰ <b>Waktu:</b> ${escapeHtml(timeStr)} WIB (${escapeHtml(dateStr)})`,
      `📱 <b>Metode:</b> ${escapeHtml(methodLabel)}`,
      `🧭 <b>Posisi:</b> ${escapeHtml(locationLabel)}`,
      `📊 <b>Status:</b> ${escapeHtml(statusBadge)}`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `🤖 <i>Smart Absensi Guru</i>`,
    ].join('\n');

    const res = await this.sendMessage(message, 'HTML');
    return res.success;
  }

  /**
   * Sends an alert notification to Telegram when an attendance attempt fails / is rejected
   */
  public static async sendAttendanceFailureNotification(payload: TelegramAttendanceFailurePayload): Promise<boolean> {
    const timeStr = payload.timeStr || getCurrentTimeInJakarta();
    const dateStr = payload.dateStr || getTodayDateInJakarta();
    const effAttempt = payload.attemptType || payload.type || 'CHECK_IN';
    const isCheckIn = effAttempt === 'CHECK_IN';
    const typeLabel = isCheckIn ? '🟡 MASUK (Check-In Gagal)' : '🔴 PULANG (Check-Out Gagal)';

    let methodLabel = '📷 Scan QR Code';
    if (payload.method === 'BIOMETRIC_GPS' || payload.method === 'BIOMETRIC') {
      methodLabel = '👆 Biometrik Sidik Jari';
    } else if (payload.method === 'RFID') {
      methodLabel = '💳 Kartu RFID';
    }

    let locationLabel = '📍 Lokasi Tidak Terdeteksi';
    if (payload.distanceMeters !== undefined && payload.distanceMeters !== null) {
      locationLabel = `📍 Radius ${Math.round(payload.distanceMeters)}m dari gerbang`;
    }

    const failureReason = payload.errorMessage || payload.reason || 'Kendala koneksi atau validasi sistem';

    const message = [
      `⚠️ <b>PERINGATAN KENDALA PRESENSI GURU</b>`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `👤 <b>Nama:</b> ${escapeHtml(payload.teacherName)}`,
      `🆔 <b>NPP/NIP:</b> ${escapeHtml(payload.nip || '-')}`,
      `🏷️ <b>Role:</b> ${escapeHtml(payload.role || 'GURU')}`,
      `📌 <b>Percobaan:</b> ${typeLabel}`,
      `⏰ <b>Waktu:</b> ${escapeHtml(timeStr)} WIB (${escapeHtml(dateStr)})`,
      `📱 <b>Metode:</b> ${escapeHtml(methodLabel)}`,
      `🧭 <b>Posisi:</b> ${escapeHtml(locationLabel)}`,
      `❌ <b>Keterangan Masalah:</b>`,
      `<code>${escapeHtml(failureReason)}</code>`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `<i>Sistem mencatat laporan kendala ini secara otomatis untuk investigasi admin.</i>`,
    ].join('\n');

    try {
      const res = await this.sendMessage(message, 'HTML');
      return res.success;
    } catch (err) {
      logger.warn('TelegramService', 'Failed sending attendance failure notification:', err);
      return false;
    }
  }

  /**
   * Sends a notification when a teacher enters or logs into the web application
   */
  public static async sendWebLoginNotification(payload: TelegramWebLoginPayload): Promise<boolean> {
    const timeStr = payload.timeStr || getCurrentTimeInJakarta();
    const dateStr = payload.dateStr || getTodayDateInJakarta();

    const message = [
      `🌐 <b>GURU MASUK KE WEB (LOGIN)</b>`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `👤 <b>Nama:</b> ${escapeHtml(payload.teacherName)}`,
      `🆔 <b>NPP/NIP:</b> ${escapeHtml(payload.nip || '-')}`,
      `🏷️ <b>Role:</b> ${escapeHtml(payload.role || 'GURU')}`,
      `⏰ <b>Waktu Akses:</b> ${escapeHtml(timeStr)} WIB (${escapeHtml(dateStr)})`,
      `📱 <b>Perangkat:</b> ${escapeHtml(payload.device || 'Web Browser')}`,
      `ℹ️ <b>Aktivitas:</b> Membuka Dashboard Web Presensi`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `🤖 <i>Smart Absensi Guru System</i>`,
    ].join('\n');

    const res = await this.sendMessage(message, 'HTML');
    return res.success;
  }

  /**
   * Sends an Audit Log entry directly to Telegram
   */
  public static async sendAuditLog(payload: TelegramAuditPayload): Promise<boolean> {
    const timeStr = getCurrentTimeInJakarta();
    const dateStr = getTodayDateInJakarta();

    const message = [
      `🛡️ <b>AUDIT LOG SISTEM</b>`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `⚡ <b>Aksi:</b> <code>${escapeHtml(payload.actionType)}</code>`,
      `👤 <b>Aktor:</b> ${escapeHtml(payload.actorId)} (${escapeHtml(payload.actorRole)})`,
      `🎯 <b>Target:</b> ${escapeHtml(payload.targetEntity)}`,
      `📝 <b>Keterangan:</b> ${escapeHtml(payload.reason || '-')}`,
      ...(payload.details ? [`📄 <b>Detail:</b> <pre>${escapeHtml(payload.details)}</pre>`] : []),
      `⏰ <b>Waktu:</b> ${escapeHtml(timeStr)} WIB (${escapeHtml(dateStr)})`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `🤖 <i>Smart Absensi Guru System</i>`,
    ].join('\n');

    const res = await this.sendMessage(message, 'HTML');
    return res.success;
  }

  /**
   * Sends a test ping to verify Telegram Bot configuration
   */
  public static async sendTestMessage(): Promise<{ success: boolean; error?: string }> {
    const timeStr = getCurrentTimeInJakarta();
    const dateStr = getTodayDateInJakarta();

    const testMessage = [
      `🤖 <b>UJI COBA KONEKSI TELEGRAM BOT</b>`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `✅ Bot Token & Chat ID terhubung dengan sukses!`,
      `⏰ <b>Waktu:</b> ${escapeHtml(timeStr)} WIB (${escapeHtml(dateStr)})`,
      `🏫 <b>Instansi:</b> SMP Terpadu Al-Ittihadiyah & SMA Terpadu As Salaam`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `<i>Sistem Smart Absensi Guru siap mengirimkan log presensi dan audit ke saluran ini.</i>`,
    ].join('\n');

    return this.sendMessage(testMessage, 'HTML');
  }

  // =========================================================================
  // BACKGROUND POLLING & GROQ AI INTERACTIVE ENGINE
  // =========================================================================

  /**
   * Initializes background service.
   * Incoming messages and commands (/start, Groq AI) are handled by the Vercel Webhook (api/telegram.ts).
   * Client-side polling is permanently disabled to protect the bot token and prevent 409 Conflict.
   */
  public static init(): void {
    // Webhook on cloud backend handles incoming bot messages securely
  }

  /**
   * Browser long-polling is disabled for security and webhook coexistence
   */
  public static startPolling(): void {
    // Disabled in client browser
  }

  /**
   * Stops background polling cleanly
   */
  public static stopPolling(): void {
    // No-op
  }

  /**
   * Handles incoming update from Telegram (/start, questions, error queries)
   */
  public static async handleIncomingUpdate(update: any): Promise<void> {
    const message = update?.message;
    if (!message || !message.text) return;

    const chatId = message.chat?.id;
    const text = message.text.trim();
    const senderName = message.from?.first_name || 'Admin';

    if (!chatId) return;

    // Command: /start
    if (text === '/start' || text.startsWith('/start ')) {
      const welcomeMsg = [
        `🤖 <b>Smart Absensi AI Assistant</b>`,
        `<i>SMP Terpadu Al-Ittihadiyah & SMA Terpadu As Salaam</i>`,
        `━━━━━━━━━━━━━━━━━━━━`,
        `Halo <b>${escapeHtml(senderName)}</b>! 👋`,
        `Saya siap membantu menjawab pertanyaan teknis, info jadwal jam pulang/masuk, solusi gagal scan QR, maupun kendala absensi lainnya.`,
        ``,
        `📌 <b>Info Koneksi:</b>`,
        `• <b>Chat ID:</b> <code>${chatId}</code>`,
        `• <b>Status:</b> 🟢 Online & Siap Melayani`,
        ``,
        `💡 <b>Contoh yang Bisa Ditanyakan:</b>`,
        `• <i>"Kapan jam pulang hari ini?"</i>`,
        `• <i>"Kenapa guru gagal scan QR?"</i>`,
        `• <i>"Ada guru di luar radius GPS, solusinya bagaimana?"</i>`,
        `• <i>"Jadwal piket guru tidak tersimpan, apa yang harus dicek?"</i>`,
        ``,
        `Silakan ketik pertanyaan atau kendala Anda di sini! 👇`,
      ].join('\n');

      await this.sendMessage(welcomeMsg, 'HTML', chatId);
      return;
    }

    // Command: /status or /info
    if (text === '/status' || text === '/info') {
      const statusMsg = [
        `📊 <b>STATUS SISTEM SMART ABSENSI GURU</b>`,
        `━━━━━━━━━━━━━━━━━━━━`,
        `• <b>Backend:</b> Supabase PostgreSQL Cloud`,
        `• <b>AI Diagnostic:</b> Groq Engine (${APP_CONFIG.GROQ_MODEL || 'qwen/qwen3.8-27b'})`,
        `• <b>Door Poster QR:</b> Buffer 500 meter`,
        `• <b>Metode Presensi:</b> QR Code, Biometrik, RFID`,
        `• <b>Jam Pulang:</b> 13:00 (Senin-Kamis), 11:00 (Jumat)`,
        `━━━━━━━━━━━━━━━━━━━━`,
        `✅ Sistem siap memantau presensi dan melayani konsultasi teknis.`,
      ].join('\n');

      await this.sendMessage(statusMsg, 'HTML', chatId);
      return;
    }

    // Interactive Technical Query via Groq AI Engine
    try {
      const aiReply = await GroqAIService.answerTelegramAdminQuery(text, senderName);
      await this.sendMessage(aiReply, 'Markdown', chatId);
    } catch (err) {
      logger.error('TelegramService', 'Gagal memproses AI query Telegram:', err);
      await this.sendMessage(
        'Maaf, terjadi kendala saat memproses jawaban AI. Silakan coba kembali sesaat lagi.',
        'Markdown',
        chatId
      );
    }
  }
}
