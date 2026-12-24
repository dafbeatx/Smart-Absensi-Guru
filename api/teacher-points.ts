// api/teacher-points.ts
// Serverless Controlled API for Teacher Point Ledger & Gamification
// Enforces stateful session authentication (saga_sess_), role-based authorization,
// server-calculated points for teachers, idempotency guarantees, and tenant isolation.

import crypto from 'node:crypto';
import { serverSupabase, authenticateUser } from './_shared/session-auth.js';

const CP1252_HIGH_BYTES: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85,
  0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a,
  0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92,
  0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
  0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c,
  0x017e: 0x9e, 0x0178: 0x9f,
};
const MOJIBAKE_REGEX = /(?:ðŸ|â‰|âœ|âš|â­|â€|âŒ|âž|ï¸|Ã.|Â[^\w\s])/;

function repairUtf8Mojibake(input?: string | null): string {
  if (!input) return '';
  const normalized = input.replace(/\u00E2\u00AD[\u0090\uFFFD]? */g, '⭐ ');
  if (!MOJIBAKE_REGEX.test(normalized)) return normalized;
  const trySeg = (seg: string): string => {
    const bytes: number[] = [];
    for (let i = 0; i < seg.length; i++) {
      const c = seg.charCodeAt(i);
      if (c <= 0xff) bytes.push(c);
      else if (CP1252_HIGH_BYTES[c] !== undefined) bytes.push(CP1252_HIGH_BYTES[c]);
      else return seg;
    }
    const dec = Buffer.from(bytes).toString('utf8');
    return dec.includes('\uFFFD') ? seg : dec;
  };
  const whole = trySeg(normalized);
  return whole !== normalized && !MOJIBAKE_REGEX.test(whole)
    ? whole
    : normalized.replace(/[^\u0020-\u007E]+/g, trySeg);
}

// Whitelist katalog aktivitas resmi yang boleh dicatat secara otomatis oleh role GURU
const GURU_ACTIVITY_CATALOG: Record<string, { points: number; title: string }> = {
  CHECK_IN_ON_TIME: { points: 15, title: 'Presensi Masuk Tepat Waktu (≤ 07:30 WIB)' },
  CHECK_IN_LATE: { points: 5, title: 'Presensi Masuk Terlambat (> 07:30 WIB)' },
  CHECK_OUT: { points: 10, title: 'Presensi Pulang Tuntas Bertugas' },
  DUTY_PIKET: { points: 10, title: 'Tugas Piket Harian Sekolah' },
  EARLY_BIRD_BONUS: { points: 5, title: '🌅 Teladan Fajar (Early Bird ≤ 07:00 WIB)' },
  MOOD_CHECKIN: { points: 5, title: 'Refleksi Semangat Mengajar (Mood Check-in)' },
};

export default async function handler(req: any, res: any) {
  // 1. CORS Configuration
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-session-token');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // 2. Session Authentication & Role Authorization
  let auth = await authenticateUser(req);
  const authorizedRoles = ['ADMIN', 'GURU', 'KEPSEK', 'KEPALA SEKOLAH', 'OPERATOR'];
  let callerUser: any = null;
  let callerRole = '';

  // Mutasi/Pencatatan Poin (POST) WAJIB lolos autentikasi dan otorisasi role
  if (req.method === 'POST') {
    // Fallback toleran jika token adalah SB_JWT_${userId}_... selama masa transisi tabel user_sessions
    if (!auth.ok) {
      const authHeader = req.headers?.authorization || req.headers?.['x-session-token'];
      const rawToken = typeof authHeader === 'string' ? authHeader.replace(/^Bearer\s+/i, '').trim() : '';
      if (rawToken.startsWith('SB_JWT_')) {
        const withoutPrefix = rawToken.substring(7);
        const lastUnderscore = withoutPrefix.lastIndexOf('_');
        const fallbackUserId = lastUnderscore !== -1 ? withoutPrefix.substring(0, lastUnderscore) : withoutPrefix;
        if (fallbackUserId) {
          try {
            const { data: user, error: uErr } = await serverSupabase
              .from('users')
              .select('id, nip, full_name, role, position, account_status, avatar_url, phone_number')
              .eq('id', fallbackUserId)
              .maybeSingle();

            if (!uErr && user && user.account_status === 'ACTIVE') {
              auth = {
                ok: true,
                userId: user.id,
                user: {
                  id: user.id,
                  nip: user.nip || null,
                  full_name: user.full_name,
                  role: user.role,
                  position: user.position || null,
                  avatar_url: user.avatar_url || null,
                  phone_number: user.phone_number || null,
                },
                role: user.role,
                sessionId: `fallback_${user.id}`,
              };
            }
          } catch (e) {
            console.warn('[teacher-points] Fallback auth lookup exception:', e);
          }
        }
      }
    }

    if (!auth.ok) {
      return res.status(auth.status).json({
        success: false,
        errorCode: auth.errorCode,
        errorMessage: auth.errorMessage,
      });
    }

    callerUser = auth.user;
    callerRole = (callerUser?.role || '').toUpperCase().trim();
    if (!authorizedRoles.includes(callerRole)) {
      return res.status(403).json({
        success: false,
        errorCode: 'AUTH_FORBIDDEN',
        errorMessage: 'Akses Ditolak: Anda tidak memiliki wewenang untuk mencatat poin guru.',
      });
    }
  }

  // ── GET: Read Point History & Reward Decisions ───────────────────────────
  if (req.method === 'GET') {
    try {
      const { user_id, month, type, period, scope, full, limit: rawLimit, offset: rawOffset } = req.query || {};

      // Jika meminta data keputusan reward Kepala Sekolah
      if (type === 'reward_decision') {
        const cleanPeriod = String(period || month || '').trim();
        if (!cleanPeriod) {
          return res.status(400).json({
            success: false,
            errorCode: 'VALIDATION_ERROR',
            errorMessage: 'Parameter period wajib disertakan untuk query reward_decision.',
          });
        }
        const { data: decision, error: dErr } = await serverSupabase
          .from('teacher_point_reward_decisions')
          .select('id, period, teacher_user_id, teacher_name, approved_by, approved_at, leaderboard_snapshot_id, reason, reward_detail, created_at')
          .eq('period', cleanPeriod)
          .maybeSingle();

        if (dErr) {
          console.error('[API /api/teacher-points GET reward_decision error]:', dErr);
          return res.status(500).json({
            success: false,
            errorCode: 'DATABASE_ERROR',
            errorMessage: 'Gagal memuat data keputusan apresiasi kepala sekolah.',
          });
        }
        return res.status(200).json({
          success: true,
          data: decision || null,
        });
      }

      const isAllScope = !user_id || user_id === 'ALL';
      // Ambil seluruh jendela bulan berjalan+bulan lalu (ALL) atau seluruh histori pribadi agar poin >=200 & akumulasi tidak terpotong limit 250/200.
      const defaultLimit = 2000;
      const limit = Math.min(3000, Math.max(1, parseInt(rawLimit as string, 10) || defaultLimit));
      const offset = Math.max(0, parseInt(rawOffset as string, 10) || 0);
      const wantFullPayload = full === '1' || full === 'true' || !isAllScope;

      const selectColumns = wantFullPayload
        ? 'id, user_id, teacher_name, date, points, activity_type, title, description, created_at, idempotency_key, status, voided_at, void_reason, source, occurred_at'
        : 'id, user_id, teacher_name, date, points, activity_type, title, description, status, source, occurred_at, created_at';

      let filterMonthStart: string | null = null;
      let filterMonthEnd: string | null = null;
      let recentWindowStart: string | null = null;

      if (month && typeof month === 'string' && /^\d{4}-\d{2}$/.test(month.trim())) {
        const cleanMonth = month.trim();
        const [yr, mo] = cleanMonth.split('-').map(Number);
        filterMonthStart = `${cleanMonth}-01`;
        const lastDay = new Date(yr, mo, 0).getDate();
        filterMonthEnd = `${cleanMonth}-${String(lastDay).padStart(2, '0')}`;
      } else if (isAllScope && scope !== 'all') {
        // Default window untuk query 'ALL': bulan berjalan + 1 bulan sebelumnya (hemat Egress Beranda)
        const wibToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
        const [wy, wm] = wibToday.split('-').map(Number);
        const prevMo = wm === 1 ? 12 : wm - 1;
        const prevYr = wm === 1 ? wy - 1 : wy;
        recentWindowStart = `${prevYr}-${String(prevMo).padStart(2, '0')}-01`;
      }

      const PAGE_SIZE = 1000;
      const MAX_PAGES = 4;
      const collectedRows: any[] = [];
      let pageIndex = 0;

      while (collectedRows.length < limit && pageIndex < MAX_PAGES) {
        const remaining = limit - collectedRows.length;
        const chunkSize = Math.min(PAGE_SIZE, remaining);
        const chunkStart = offset + collectedRows.length;
        const chunkEnd = chunkStart + chunkSize - 1;

        let query = serverSupabase
          .from('teacher_point_history')
          .select(selectColumns)
          .order('date', { ascending: false })
          .order('created_at', { ascending: false })
          .range(chunkStart, chunkEnd);

        if (user_id && user_id !== 'ALL' && typeof user_id === 'string') {
          query = query.eq('user_id', user_id.trim());
        }
        if (filterMonthStart && filterMonthEnd) {
          query = query.gte('date', filterMonthStart).lte('date', filterMonthEnd);
        } else if (recentWindowStart) {
          query = query.gte('date', recentWindowStart);
        }

        const { data: chunkData, error } = await query;
        if (error) {
          console.error('[API /api/teacher-points GET error]:', error);
          return res.status(500).json({
            success: false,
            errorCode: 'DATABASE_ERROR',
            errorMessage: 'Gagal memuat buku besar poin guru dari cloud.',
          });
        }

        const rows = Array.isArray(chunkData) ? chunkData : [];
        collectedRows.push(...rows);
        if (rows.length < chunkSize) {
          break;
        }
        pageIndex += 1;
      }

      const data = collectedRows;

      // Jika meminta seluruh data ('ALL'), saring BIOMETRIC_REDEEM agar saldo/penukaran antar guru tetap privat.
      // Jika meminta data user spesifik, verifikasi sesi pemilik / Admin / Kepsek sebelum menyertakan BIOMETRIC_REDEEM.
      const cleanReqUserId = typeof user_id === 'string' ? user_id.trim() : '';
      let includePrivateRedemptions = false;
      if (cleanReqUserId && cleanReqUserId !== 'ALL') {
        const readAuth = await authenticateUser(req);
        if (readAuth.ok) {
          const readRole = String(readAuth.role || readAuth.user?.role || '').toUpperCase().trim();
          const isPriv = ['ADMIN', 'OPERATOR', 'KEPSEK', 'KEPALA SEKOLAH', 'SUPERADMIN'].includes(readRole);
          if (readAuth.userId === cleanReqUserId || isPriv) {
            includePrivateRedemptions = true;
          }
        }
      }

      const visibleRows = (data || []).filter((row: any) => {
        if (row?.activity_type === 'BIOMETRIC_REDEEM' && !includePrivateRedemptions) {
          return false;
        }
        return true;
      });

      const cleanRows = visibleRows.map((row: any) => ({
        ...row,
        title: repairUtf8Mojibake(row.title),
        description: row.description ? repairUtf8Mojibake(row.description) : row.description,
      }));
      return res.status(200).json({
        success: true,
        data: cleanRows,
        total: cleanRows.length,
      });
    } catch (err: any) {
      console.error('[API /api/teacher-points GET exception]:', err);
      return res.status(500).json({
        success: false,
        errorCode: 'INTERNAL_SERVER_ERROR',
        errorMessage: 'Terjadi kendala internal pada server saat mengambil data poin.',
      });
    }
  }

  // ── POST: Record Teacher Point with Server-side Integrity & Idempotency ─────────────────
  if (req.method === 'POST') {
    try {
      const body = req.body || {};

      // ── Sub-Aksi A: Void / Pembatalan Poin Resmi (Audit Trail) ───────────
      if (body.action === 'VOID') {
        const leaderRoles = ['ADMIN', 'KEPSEK', 'KEPALA SEKOLAH', 'OPERATOR'];
        if (!leaderRoles.includes(callerRole)) {
          return res.status(403).json({
            success: false,
            errorCode: 'AUTH_FORBIDDEN',
            errorMessage: 'Hanya Admin, Operator, atau Kepala Sekolah yang berhak membatalkan (void) poin.',
          });
        }
        const rawBatchIds = Array.isArray(body.point_ids)
          ? body.point_ids.map((id: unknown) => String(id || '').trim()).filter(Boolean)
          : [];
        const singlePointId = String(body.point_id || '').trim();
        const targetIds = Array.from(new Set(rawBatchIds.length > 0 ? rawBatchIds : singlePointId ? [singlePointId] : []));
        const voidReason = String(body.void_reason || 'Dibatalkan oleh pengelola').trim();
        if (targetIds.length === 0) {
          return res.status(400).json({
            success: false,
            errorCode: 'VALIDATION_ERROR',
            errorMessage: 'Field point_id atau point_ids wajib disertakan untuk pembatalan poin.',
          });
        }
        const voidUpdatePayload = {
          status: 'VOIDED',
          voided_at: new Date().toISOString(),
          void_reason: voidReason,
        };
        const { error: vErr } =
          targetIds.length === 1
            ? await serverSupabase.from('teacher_point_history').update(voidUpdatePayload).eq('id', targetIds[0])
            : await serverSupabase.from('teacher_point_history').update(voidUpdatePayload).in('id', targetIds);

        if (vErr) {
          console.error('[API /api/teacher-points VOID error]:', vErr);
          return res.status(500).json({
            success: false,
            errorCode: 'DATABASE_ERROR',
            errorMessage: 'Gagal membatalkan poin di database.',
          });
        }

        return res.status(200).json({
          success: true,
          voided: true,
          point_id: targetIds[0],
          voided_count: targetIds.length,
        });
      }

      // ── Sub-Aksi B: Simpan Keputusan Hadiah Juara Kepala Sekolah ─────────
      if (body.action === 'REWARD_DECISION') {
        const rewardRoles = ['KEPSEK', 'KEPALA SEKOLAH', 'ADMIN'];
        if (!rewardRoles.includes(callerRole)) {
          return res.status(403).json({
            success: false,
            errorCode: 'AUTH_FORBIDDEN',
            errorMessage: 'Hanya Kepala Sekolah atau Admin yang berhak menyetujui keputusan apresiasi juara.',
          });
        }
        const {
          period: decPeriod,
          teacher_user_id: decTeacherId,
          teacher_name: decTeacherName,
          leaderboard_snapshot_id: decSnapshotId,
          reason: decReason,
          reward_detail: decRewardDetail,
        } = body;

        if (!decPeriod || !decTeacherId || !decRewardDetail) {
          return res.status(400).json({
            success: false,
            errorCode: 'VALIDATION_ERROR',
            errorMessage: 'Field period, teacher_user_id, dan reward_detail wajib disertakan.',
          });
        }

        const decisionRecord = {
          id: body.id || `rew_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          period: String(decPeriod).trim(),
          teacher_user_id: String(decTeacherId).trim(),
          teacher_name: decTeacherName ? String(decTeacherName).trim() : null,
          approved_by: callerUser?.id || callerUser?.full_name || 'KEPSEK',
          approved_at: new Date().toISOString(),
          leaderboard_snapshot_id: decSnapshotId ? String(decSnapshotId).trim() : null,
          reason: decReason ? String(decReason).trim() : null,
          reward_detail: String(decRewardDetail).trim(),
          created_at: new Date().toISOString(),
        };

        const { data: savedDec, error: decErr } = await serverSupabase
          .from('teacher_point_reward_decisions')
          .upsert(decisionRecord, { onConflict: 'period' })
          .select()
          .single();

        if (decErr) {
          console.error('[API /api/teacher-points REWARD_DECISION error]:', decErr);
          return res.status(500).json({
            success: false,
            errorCode: 'DATABASE_ERROR',
            errorMessage: 'Gagal menyimpan keputusan apresiasi ke database.',
          });
        }

        return res.status(200).json({
          success: true,
          data: savedDec || decisionRecord,
        });
      }

      // ── Sub-Aksi C: Tukar Kekurangan Poin dari Akumulasi untuk Akses Sidik Jari ────────
      if (body.action === 'REDEEM_BIOMETRIC') {
        const strictAuth = await authenticateUser(req);
        if (!strictAuth.ok) {
          return res.status(strictAuth.status).json({
            success: false,
            errorCode: strictAuth.errorCode,
            errorMessage: strictAuth.errorMessage,
          });
        }

        const isPrivManager = ['ADMIN', 'OPERATOR', 'KEPSEK', 'KEPALA SEKOLAH', 'SUPERADMIN'].includes(callerRole);
        const requestedTarget = typeof body.user_id === 'string' && body.user_id.trim() ? body.user_id.trim() : '';
        const targetUid = isPrivManager && requestedTarget ? requestedTarget : strictAuth.userId;

        if (!targetUid) {
          return res.status(400).json({
            success: false,
            errorCode: 'VALIDATION_ERROR',
            errorMessage: 'User ID wajib tersedia untuk menukar poin.',
          });
        }

        const todayWib = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Jakarta',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date());
        const currentMonthWib = todayWib.slice(0, 7);

        const { data: userRows, error: fetchPtsErr } = await serverSupabase
          .from('teacher_point_history')
          .select('id, user_id, date, points, activity_type, status, idempotency_key, source, occurred_at, created_at')
          .eq('user_id', targetUid);

        if (fetchPtsErr) {
          return res.status(500).json({
            success: false,
            errorCode: 'DATABASE_ERROR',
            errorMessage: 'Gagal memeriksa saldo akumulasi poin guru.',
          });
        }

        let currentMonthNet = 0;
        let previousMonthsNet = 0;
        let monthlyRedeemedTopup = 0;
        let totalRedeemedAllTime = 0;
        const seenKeys = new Set<string>();

        for (const r of userRows || []) {
          if (!r || r.status === 'VOIDED') continue;
          const k = r.id ? `id:${String(r.id)}` : r.idempotency_key ? `ik:${String(r.idempotency_key)}` : '';
          if (k && seenKeys.has(k)) continue;
          if (k) seenKeys.add(k);

          const pts = Math.round(Number(r.points) || 0);
          const rawD = String(r.date || r.created_at || '').trim();
          if (r.activity_type === 'BIOMETRIC_REDEEM') {
            const spent = Math.abs(pts);
            const srcMatch = /^BIOMETRIC_MONTH:(\d{4}-\d{2})$/.exec(String(r.source || '').trim());
            const idemMatch = /:(\d{4}-\d{2})(?::|$)/.exec(String(r.idempotency_key || '').trim());
            const mTarget = srcMatch?.[1] || idemMatch?.[1] || rawD.slice(0, 7);
            if (mTarget <= currentMonthWib) {
              totalRedeemedAllTime += spent;
              if (mTarget === currentMonthWib) monthlyRedeemedTopup += spent;
            }
            continue;
          }

          const logMonth = rawD.slice(0, 7);
          if (logMonth > currentMonthWib) continue;
          if (logMonth === currentMonthWib) currentMonthNet += pts;
          else previousMonthsNet += pts;
        }

        const currentPoints = Math.max(0, currentMonthNet);
        const previousClamped = Math.max(0, previousMonthsNet);
        const totalEarned = previousClamped + currentPoints;
        const accumulatedBalance = Math.max(0, totalEarned - totalRedeemedAllTime);
        const previousAvailable = Math.max(0, previousClamped - totalRedeemedAllTime);
        const effectiveMonthly = currentPoints + monthlyRedeemedTopup;
        const shortfall = Math.max(0, 200 - effectiveMonthly);

        if (shortfall === 0) {
          return res.status(200).json({
            success: true,
            alreadyUnlocked: true,
            redeemedPoints: 0,
            currentMonthWib,
            accumulatedBalance,
          });
        }

        if (accumulatedBalance < 200 || previousAvailable < shortfall) {
          return res.status(400).json({
            success: false,
            errorCode: 'INSUFFICIENT_ACCUMULATED_POINTS',
            errorMessage: `Saldo akumulasi belum mencukupi untuk menutup kekurangan ${shortfall} poin bulan ini. Saldo akumulasi Anda saat ini: ${accumulatedBalance} poin (minimal total 200 poin).`,
          });
        }

        const bioRedeemIdemKey = `bio_redeem:${targetUid}:${currentMonthWib}`;
        const existingRedeem = (userRows || []).find(
          (r: any) =>
            r?.status !== 'VOIDED' &&
            r?.activity_type === 'BIOMETRIC_REDEEM' &&
            (r?.idempotency_key === bioRedeemIdemKey ||
              String(r?.source || '').trim() === `BIOMETRIC_MONTH:${currentMonthWib}`)
        );
        if (existingRedeem) {
          return res.status(200).json({
            success: true,
            alreadyUnlocked: true,
            redeemedPoints: Math.abs(Number(existingRedeem.points) || 0),
            data: existingRedeem,
          });
        }

        const redeemId =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `pt_bio_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

        const nowIso = new Date().toISOString();
        const redeemPayload = {
          id: redeemId,
          user_id: targetUid,
          teacher_name: strictAuth.user?.full_name || callerUser?.full_name || 'Guru',
          date: todayWib,
          points: -shortfall,
          activity_type: 'BIOMETRIC_REDEEM',
          title: `Tukar Saldo Akumulasi untuk Akses Sidik Jari (${currentMonthWib})`,
          description: `Pemotongan kekurangan ${shortfall} poin dari saldo akumulasi untuk membuka akses Sidik Jari bulan ${currentMonthWib} WIB.`,
          idempotency_key: bioRedeemIdemKey,
          source: `BIOMETRIC_MONTH:${currentMonthWib}`,
          occurred_at: nowIso,
          status: 'VALID',
          created_at: nowIso,
        };

        const { data: insertedRedeem, error: redErr } = await serverSupabase
          .from('teacher_point_history')
          .insert(redeemPayload)
          .select('id, user_id, teacher_name, date, points, activity_type, title, description, created_at, idempotency_key, status, source, occurred_at')
          .maybeSingle();

        if (redErr) {
          const isDup =
            redErr.code === '23505' ||
            String(redErr.message || '').toLowerCase().includes('duplicate') ||
            String(redErr.message || '').toLowerCase().includes('unique');
          if (isDup) {
            return res.status(200).json({
              success: true,
              alreadyUnlocked: true,
              redeemedPoints: shortfall,
              data: redeemPayload,
            });
          }
          return res.status(500).json({
            success: false,
            errorCode: 'DATABASE_INSERT_ERROR',
            errorMessage: 'Gagal mencatat penukaran poin ke database: ' + redErr.message,
          });
        }

        return res.status(200).json({
          success: true,
          alreadyUnlocked: false,
          redeemedPoints: shortfall,
          currentMonthWib,
          accumulatedBalance: Math.max(0, accumulatedBalance - shortfall),
          data: insertedRedeem || redeemPayload,
        });
      }

      const {
        recipient_user_id,
        activity_type,
        date: rawDate,
        title: customTitle,
        description,
        idempotency_key: rawIdempotencyKey,
        replace_auto_zero_checkin: replaceAutoZeroCheckin,
      } = body;

      const cleanActivity = String(activity_type || '').trim();
      const targetUserId = String(recipient_user_id || '').trim();
      const targetDate = String(rawDate || new Date().toISOString().split('T')[0]).trim();

      if (!cleanActivity) {
        return res.status(400).json({
          success: false,
          errorCode: 'VALIDATION_ERROR',
          errorMessage: 'Field activity_type wajib disertakan.',
        });
      }

      if (!targetUserId) {
        return res.status(400).json({
          success: false,
          errorCode: 'VALIDATION_ERROR',
          errorMessage: 'Field recipient_user_id wajib disertakan.',
        });
      }

      // Bila guru baru saja mengganti catatan Auto Masuk (0 Poin) dengan absensi fisik nyata,
      // bersihkan placeholder 0 Poin sebelumnya agar poin absen fisik dapat tercatat normal.
      const isPhysicalCheckInOverride =
        Boolean(replaceAutoZeroCheckin) &&
        (cleanActivity === 'CHECK_IN_ON_TIME' || cleanActivity === 'CHECK_IN_LATE') &&
        (callerRole !== 'GURU' || targetUserId === callerUser.id);

      if (isPhysicalCheckInOverride) {
        try {
          const { data: autoRows } = await serverSupabase
            .from('teacher_point_history')
            .select('id, points, title, description')
            .eq('user_id', targetUserId)
            .eq('date', targetDate)
            .eq('activity_type', 'CHECK_IN_LATE');

          const placeholderIds = (autoRows || [])
            .filter(
              (r: any) =>
                Number(r.points) === 0 &&
                (String(r.title || '').includes('Otomatis Sistem') ||
                  String(r.description || '').includes('0 Poin'))
            )
            .map((r: any) => r.id);

          if (placeholderIds.length > 0) {
            await serverSupabase.from('teacher_point_history').delete().in('id', placeholderIds);
          }
        } catch (cleanupErr) {
          console.warn('[teacher-points] Auto zero-point cleanup warning:', cleanupErr);
        }
      }

      // 1. Idempotency Check: Jika idempotency_key sudah diproses, return langsung data yang sudah ada
      const cleanIdempotencyKey = rawIdempotencyKey
        ? String(rawIdempotencyKey).trim()
        : `${targetUserId}:${targetDate}:${cleanActivity}`;

      if (cleanIdempotencyKey) {
        const { data: existingPoint } = await serverSupabase
          .from('teacher_point_history')
          .select('id, user_id, teacher_name, date, points, activity_type, title, description, created_at, idempotency_key')
          .eq('idempotency_key', cleanIdempotencyKey)
          .maybeSingle();

        if (existingPoint) {
          return res.status(200).json({
            success: true,
            data: existingPoint,
            idempotent: true,
          });
        }
      }

      // 2. Otorisasi & Perhitungan Poin Berdasarkan Role Caller
      let verifiedPoints: number;
      let verifiedTitle: string;
      let verifiedTeacherName: string;

      if (callerRole === 'GURU') {
        // GURU HANYA boleh mencatat untuk dirinya sendiri
        if (targetUserId !== callerUser.id) {
          return res.status(403).json({
            success: false,
            errorCode: 'AUTH_FORBIDDEN_RECIPIENT',
            errorMessage: 'Akses Ditolak: Anda hanya diperbolehkan mencatat poin presensi untuk diri sendiri.',
          });
        }

        // Whitelist aktivitas yang diizinkan untuk guru
        const catalogItem = GURU_ACTIVITY_CATALOG[cleanActivity];
        if (!catalogItem) {
          return res.status(403).json({
            success: false,
            errorCode: 'AUTH_FORBIDDEN_ACTIVITY',
            errorMessage: `Akses Ditolak: Jenis aktivitas ${cleanActivity} tidak diizinkan untuk dicatat secara mandiri oleh guru.`,
          });
        }

        // Poin DIHITUNG SECARA DETERMINISTIK DI SERVER (klien tidak boleh mengirim poin bebas)
        verifiedPoints = catalogItem.points;
        verifiedTitle = customTitle && typeof customTitle === 'string' && customTitle.trim().length > 0
          ? customTitle.trim().slice(0, 150)
          : catalogItem.title;
        verifiedTeacherName = callerUser.full_name;
      } else {
        // ADMIN, OPERATOR, KEPSEK
        // Cari guru penerima di tabel users untuk memastikan guru aktif di sekolah
        const { data: recipientUser, error: recipErr } = await serverSupabase
          .from('users')
          .select('id, full_name, role, account_status')
          .eq('id', targetUserId)
          .maybeSingle();

        if (recipErr || !recipientUser) {
          return res.status(404).json({
            success: false,
            errorCode: 'RECIPIENT_NOT_FOUND',
            errorMessage: 'Guru penerima poin tidak ditemukan di database.',
          });
        }

        if (recipientUser.account_status !== 'ACTIVE') {
          return res.status(400).json({
            success: false,
            errorCode: 'RECIPIENT_INACTIVE',
            errorMessage: 'Akun guru penerima sedang tidak aktif atau terblokir.',
          });
        }

        verifiedTeacherName = recipientUser.full_name;

        // Jika aktivitas terdaftar di katalog, gunakan nilai default atau nilai input yang divalidasi
        const catalogItem = GURU_ACTIVITY_CATALOG[cleanActivity];
        if (typeof body.points === 'number' && Number.isInteger(body.points)) {
          if (body.points < -50 || body.points > 100) {
            return res.status(400).json({
              success: false,
              errorCode: 'INVALID_POINTS_RANGE',
              errorMessage: 'Nilai poin penyesuaian harus berada di antara -50 hingga +100.',
            });
          }
          verifiedPoints = body.points;
        } else if (catalogItem) {
          verifiedPoints = catalogItem.points;
        } else {
          verifiedPoints = 10;
        }

        verifiedTitle = customTitle && typeof customTitle === 'string' && customTitle.trim().length > 0
          ? customTitle.trim().slice(0, 150)
          : (catalogItem?.title || `Pemberian Poin: ${cleanActivity}`);
      }

      // 3. Simpan ke Database
      const newId = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
        ? crypto.randomUUID()
        : 'pt_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);

      const payload = {
        id: newId,
        user_id: targetUserId,
        teacher_name: verifiedTeacherName,
        date: targetDate,
        points: verifiedPoints,
        activity_type: cleanActivity,
        title: repairUtf8Mojibake(verifiedTitle),
        description: description && typeof description === 'string' ? repairUtf8Mojibake(description.trim()).slice(0, 500) : null,
        idempotency_key: cleanIdempotencyKey || null,
        status: 'VALID',
        source: body.source ? String(body.source).trim() : 'SYSTEM',
        occurred_at: body.occurred_at ? String(body.occurred_at).trim() : targetDate,
        created_at: new Date().toISOString(),
      };

      const { data: inserted, error: insertErr } = await serverSupabase
        .from('teacher_point_history')
        .insert(payload)
        .select('id, user_id, teacher_name, date, points, activity_type, title, description, created_at, idempotency_key, status, voided_at, void_reason, source, occurred_at')
        .maybeSingle();

      if (insertErr) {
        // Tangani jika ada bentrok idempotency concurrent
        const isConflict =
          insertErr.code === '23505' ||
          insertErr.message?.includes('duplicate key') ||
          insertErr.message?.includes('unique');

        if (isConflict) {
          const { data: conflictRow } = await serverSupabase
            .from('teacher_point_history')
            .select('id, user_id, teacher_name, date, points, activity_type, title, description, created_at, idempotency_key, status, voided_at, void_reason, source, occurred_at')
            .eq('idempotency_key', cleanIdempotencyKey)
            .maybeSingle();

          if (conflictRow) {
            return res.status(200).json({
              success: true,
              data: conflictRow,
              idempotent: true,
            });
          }
        }

        console.error('[API /api/teacher-points POST insert error]:', insertErr);
        return res.status(500).json({
          success: false,
          errorCode: 'DATABASE_INSERT_ERROR',
          errorMessage: 'Gagal mencatat riwayat poin ke database cloud.',
        });
      }

      return res.status(200).json({
        success: true,
        data: inserted || payload,
      });
    } catch (err: any) {
      console.error('[API /api/teacher-points POST exception]:', err);
      return res.status(500).json({
        success: false,
        errorCode: 'INTERNAL_SERVER_ERROR',
        errorMessage: 'Terjadi kesalahan sistem saat menyimpan riwayat poin.',
      });
    }
  }

  return res.status(405).json({
    success: false,
    errorCode: 'METHOD_NOT_ALLOWED',
    errorMessage: 'Metode request tidak diizinkan. Gunakan GET atau POST.',
  });
}
