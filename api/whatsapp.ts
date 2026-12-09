// Vercel Serverless Function for WhatsApp Group Attendance Notification
// Zero-Trust Outbound Proxy: Protects WA_GATEWAY_URL and WA_GATEWAY_SECRET from browser exposure.
// Privacy Policy: STRICTLY TEXT-ONLY. No hidden camera captures, selfie photos, or media blobs.
import {
  authenticateUser,
  applyAuthCorsHeaders,
} from './_shared/session-auth.js';

export interface WhatsAppAttendancePayload {
  teacherName: string;
  npp?: string;
  role?: string;
  type?: 'CHECK_IN' | 'CHECK_OUT' | string;
  timeStr?: string;
  dateStr?: string;
  method?: string;
  distanceMeters?: number | string;
  status?: string;
  isOffline?: boolean;
}

export interface WhatsAppLeavePayload {
  teacherName: string;
  npp?: string;
  role?: string;
  leaveType?: string;
  startDate?: string;
  endDate?: string;
  reason?: string;
  dutyTeacherNotes?: string;
}

/**
 * Format attendance record into a clean, aesthetic WhatsApp text notification.
 * Note: Never include any photo or image URLs.
 */
export function formatWhatsAppAttendanceMessage(payload: WhatsAppAttendancePayload): string {
  const isMasuk = payload.type === 'CHECK_IN' || String(payload.status).toUpperCase().includes('MASUK');
  const actionTitle = isMasuk ? 'PRESENSI MASUK' : 'PRESENSI PULANG';
  const actionEmoji = isMasuk ? '🟢' : '🔵';

  const dateDisplay = payload.dateStr || new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const timeDisplay = payload.timeStr || new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }) + ' WIB';

  const nppDisplay = payload.npp && payload.npp.trim() !== '' ? payload.npp.trim() : '-';
  const roleDisplay = payload.role === 'ADMIN' ? 'Administrator' : payload.role === 'KEPSEK' ? 'Kepala Sekolah' : 'Guru / Pendidik';

  let distanceDisplay = '-';
  if (payload.distanceMeters !== undefined && payload.distanceMeters !== null) {
    const num = Number(payload.distanceMeters);
    distanceDisplay = !isNaN(num) ? `Radius ~${Math.round(num)} meter` : String(payload.distanceMeters);
  }

  const methodDisplay = payload.method === 'FACE' ? 'Verifikasi Wajah (Biometrik)'
    : payload.method === 'QR_CODE' ? 'Scan Barcode / QR Poster'
    : payload.method === 'GEOFENCE' ? 'Geolokasi Radar GPS'
    : payload.method || 'Presensi Mandiri';

  const modeDisplay = payload.isOffline ? ' (Mode Sinkronisasi Offline)' : '';

  return [
    `🔔 *NOTIFIKASI PRESENSI SEKOLAH*`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `${actionEmoji} *Aktivitas:* ${actionTitle}${modeDisplay}`,
    `👤 *Nama:* ${payload.teacherName || 'Guru'}`,
    `🆔 *NPP:* ${nppDisplay}`,
    `💼 *Jabatan:* ${roleDisplay}`,
    `📅 *Hari/Tgl:* ${dateDisplay}`,
    `⏰ *Pukul:* ${timeDisplay}`,
    `📌 *Status:* ${payload.status || 'HADIR TEPAT WAKTU'}`,
    `📍 *Lokasi:* ${distanceDisplay}`,
    `🔍 *Metode:* ${methodDisplay}`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `_Smart Absensi Guru • Terverifikasi Sistem_`,
  ].join('\n');
}

/**
 * Format leave/absence record and duty teacher tasks into a clean WhatsApp notification.
 * Strictly text-only: never includes document or medical certificate photos.
 */
export function formatWhatsAppLeaveMessage(payload: WhatsAppLeavePayload): string {
  const rawType = String(payload.leaveType || 'IZIN').toUpperCase();
  let badgeTitle = 'PERMOHONAN IZIN';
  let typeEmoji = '📝';
  let typeLabel = 'Izin Resmi / Keperluan Pribadi';

  if (rawType === 'SAKIT') {
    badgeTitle = 'SURAT KETERANGAN SAKIT';
    typeEmoji = '🤒';
    typeLabel = 'Izin Sakit';
  } else if (rawType === 'DINAS_LUAR') {
    badgeTitle = 'PEMBERITAHUAN DINAS LUAR';
    typeEmoji = '💼';
    typeLabel = 'Tugas / Dinas Luar Sekolah';
  } else if (rawType === 'CUTI') {
    badgeTitle = 'PERMOHONAN CUTI RESMI';
    typeEmoji = '🏖️';
    typeLabel = 'Cuti Tahunan / Resmi';
  }

  const nppDisplay = payload.npp && payload.npp.trim() !== '' ? payload.npp.trim() : '-';
  const roleDisplay =
    payload.role === 'ADMIN'
      ? 'Administrator'
      : payload.role === 'KEPSEK'
      ? 'Kepala Sekolah'
      : 'Guru / Tenaga Pendidik';

  const startDate = payload.startDate || new Date().toISOString().substring(0, 10);
  const endDate = payload.endDate || startDate;
  const dateDisplay = startDate === endDate ? startDate : `${startDate} s.d. ${endDate}`;

  const isCuti = rawType === 'CUTI';
  const dutyNotes = (payload.dutyTeacherNotes || '').trim() || 'Siswa belajar mandiri / mengerjakan materi buku paket.';

  const lines = [
    `📢 *${badgeTitle}*`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `${typeEmoji} *Jenis:* ${typeLabel}`,
    `👤 *Nama:* ${payload.teacherName || 'Guru'}`,
    `🆔 *NPP:* ${nppDisplay}`,
    `💼 *Jabatan:* ${roleDisplay}`,
    `📅 *Tanggal:* ${dateDisplay}`,
    `📝 *Keterangan / Alasan:*`,
    `${payload.reason || '-'}`,
    `━━━━━━━━━━━━━━━━━━━━`,
  ];

  if (!isCuti) {
    lines.push(
      `📋 *TUGAS UNTUK GURU PIKET:*`,
      `"${dutyNotes}"`,
      `━━━━━━━━━━━━━━━━━━━━`
    );
  }

  lines.push(`_Smart Absensi Guru • Terverifikasi Otomatis_`);

  return lines.join('\n');
}

export default async function handler(req: any, res: any) {
  applyAuthCorsHeaders(req, res, 'GET, POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'GET') {
    return res.status(200).json({
      status: 'ok',
      service: 'Smart Absensi Guru - WhatsApp Notification Proxy',
      privacyPolicy: 'STRICTLY_TEXT_ONLY_NO_PHOTOS',
      timestamp: new Date().toISOString(),
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Enforce authenticated session before forwarding to WhatsApp gateway
  const auth = await authenticateUser(req);
  if (!auth.ok) {
    return res.status(auth.status).json({
      success: false,
      errorCode: auth.errorCode,
      errorMessage: auth.errorMessage,
    });
  }

  const safeEnv: Record<string, string | undefined> =
    typeof process !== 'undefined' && process?.env
      ? process.env
      : ((typeof import.meta !== 'undefined' && (import.meta as any)?.env) || {});

  const gatewayUrl = (safeEnv.WA_GATEWAY_URL || '').replace(/\/+$/, '').trim();
  const gatewaySecret = (safeEnv.WA_GATEWAY_SECRET || '').trim();
  const targetGroupJid = (safeEnv.WA_GROUP_JID || '').trim();

  let body: any = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  body = body && typeof body === 'object' ? body : {};

  // 1. Strict Privacy Guard: Strip any photo/image fields immediately
  if (body.photo || body.photoBlob || body.photoPromise || body.photoBase64 || body.image) {
    delete body.photo;
    delete body.photoBlob;
    delete body.photoPromise;
    delete body.photoBase64;
    delete body.image;
  }

  const action = body.action || 'send_attendance_notification';
  const senderRole = String(auth.role || auth.user?.role || '').toUpperCase().trim();
  if (
    (action === 'send_raw_message' || action === 'test_connection') &&
    senderRole !== 'ADMIN' &&
    senderRole !== 'OPERATOR' &&
    senderRole !== 'KEPSEK'
  ) {
    return res.status(403).json({
      success: false,
      errorCode: 'FORBIDDEN_ACTION',
      errorMessage: 'Hanya Admin/Operator/Kepsek yang diizinkan menjalankan aksi ini.',
    });
  }

  const groupId = (body.groupId || targetGroupJid).trim();

  // If gateway is not configured, reply with ignored gracefully (fail-safe for local dev/testing)
  if (!gatewayUrl || !groupId) {
    return res.status(200).json({
      success: true,
      status: 'ignored',
      reason: 'WA_GATEWAY_URL or WA_GROUP_JID not configured in environment',
      privacyCompliant: true,
    });
  }

  // Format message text
  let messageText = '';
  if (action === 'send_attendance_notification') {
    messageText = formatWhatsAppAttendanceMessage(body.attendance || body);
  } else if (action === 'send_leave_notification') {
    messageText = formatWhatsAppLeaveMessage(body.leave || body);
  } else if (action === 'send_raw_message' || action === 'test_connection') {
    messageText = body.text || '🔔 *Tes Koneksi WhatsApp Gateway Smart-Absensi-Guru* (Berhasil Terhubung)';
  } else {
    messageText = body.message || body.text || '';
  }

  if (!messageText.trim()) {
    return res.status(400).json({ error: 'Message text cannot be empty' });
  }

  // Forward to Baileys Gateway via HTTP POST
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (gatewaySecret) {
      headers['X-Gateway-Secret'] = gatewaySecret;
    }

    const response = await fetch(`${gatewayUrl}/send-group-message`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        groupId,
        message: messageText,
        // Privacy mandate: No photo or image field sent
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      return res.status(response.status).json({
        success: false,
        error: data.error || 'Gateway returned an error',
      });
    }

    return res.status(200).json({
      success: true,
      mode: 'group_message_sent',
      messageId: data.messageId || null,
    });
  } catch (err: any) {
    // Fail-safe: Return 200 with error logged so caller is never blocked
    return res.status(200).json({
      success: false,
      status: 'gateway_unreachable',
      error: err?.message || 'Failed to reach WhatsApp Gateway',
    });
  }
}
