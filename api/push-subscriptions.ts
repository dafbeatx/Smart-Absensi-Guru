// Vercel Serverless Function: api/push-subscriptions.ts
// Handles secure, server-side Web Push subscription storage using Supabase Service-Role
// Protects against unauthorized endpoint takeovers and client-side RLS 401 violations

import {
  serverSupabase,
  authenticateUser as authenticateSharedSession,
  applyAuthCorsHeaders,
  isAuthorizedInternalPushRequest,
} from './_shared/session-auth.js';
import {
  isNotificationsCloudRequest,
  handleNotificationsCloud,
} from './_shared/notifications-cloud.js';

export const MAX_PUSH_SUBSCRIPTIONS_PER_USER = 3;

interface SubscriptionRequestBody {
  subscription?: {
    endpoint: string;
    p256dh: string;
    auth: string;
    device_type?: 'MOBILE' | 'DESKTOP' | 'TABLET' | 'UNKNOWN';
    user_agent?: string;
  };
  endpoint?: string;
}

/**
 * Validates server-verifiable session token or strict INTERNAL_PUSH_SECRET.
 * Legacy bypass paths (SB_JWT_*, usr_*, mock_*, VAPID_PRIVATE_KEY) are permanently eliminated.
 */
async function authenticateUser(req: any): Promise<{ userId: string; role: string } | null> {
  if (isAuthorizedInternalPushRequest(req)) {
    return { userId: 'SYSTEM_INTERNAL', role: 'ADMIN' };
  }

  try {
    const sessionAuth = await authenticateSharedSession(req);
    if (sessionAuth && sessionAuth.ok) {
      return { userId: sessionAuth.userId, role: sessionAuth.role };
    }
  } catch {
    return null;
  }

  return null;
}

export default async function handler(req: any, res: any) {
  applyAuthCorsHeaders(req, res, 'GET, POST, PUT, PATCH, DELETE, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Delegate notifications, read-state, broadcasts, and preferences proxy actions cleanly
  // while keeping Vercel Hobby <= 12 function limit.
  if (isNotificationsCloudRequest(req)) {
    return handleNotificationsCloud(req, res);
  }

  // 1. Verifikasi Autentikasi Pengguna
  const authenticated = await authenticateUser(req);

  if (!authenticated) {
    return res.status(401).json({
      success: false,
      persisted: false,
      errorCode: 'AUTH_SESSION_MISSING',
      errorMessage: 'Sesi login tidak valid, kedaluwarsa, atau pengguna belum terotentikasi.',
    });
  }

  const currentUserId = authenticated.userId;

  // 2. Handler POST: Simpan / Perbarui Push Subscription
  if (req.method === 'POST') {
    const body: SubscriptionRequestBody = req.body || {};
    const sub = body.subscription || (body as any);

    if (!sub || !sub.endpoint || typeof sub.endpoint !== 'string' || !sub.endpoint.startsWith('http')) {
      return res.status(400).json({
        success: false,
        persisted: false,
        errorCode: 'INVALID_SUBSCRIPTION',
        errorMessage: 'Payload subscription tidak valid: endpoint wajib berupa URL push service yang valid.',
      });
    }

    if (!sub.p256dh || !sub.auth) {
      return res.status(400).json({
        success: false,
        persisted: false,
        errorCode: 'INVALID_SUBSCRIPTION',
        errorMessage: 'Payload subscription tidak valid: p256dh dan auth key wajib diisi.',
      });
    }

    try {
      // 2A. Verifikasi Kepemilikan Endpoint
      const { data: existingSub, error: checkError } = await serverSupabase
        .from('push_subscriptions')
        .select('id, user_id')
        .eq('endpoint', sub.endpoint.trim())
        .maybeSingle();

      if (checkError && checkError.code === '42P01') {
        return res.status(404).json({
          success: false,
          persisted: false,
          errorCode: 'TABLE_NOT_FOUND',
          errorMessage: 'Tabel push_subscriptions belum terpasang di database Supabase.',
        });
      }

      // Cegah endpoint hijacking: blokir (409 ENDPOINT_CONFLICT) bila dimiliki akun aktif lain
      if (existingSub && existingSub.user_id !== currentUserId && currentUserId !== 'SYSTEM_INTERNAL') {
        const { data: existingOwner } = await serverSupabase
          .from('users')
          .select('id, account_status')
          .eq('id', existingSub.user_id)
          .maybeSingle();

        const ownerExplicitlyInactive = Boolean(
          existingOwner && existingOwner.account_status && existingOwner.account_status !== 'ACTIVE'
        );

        if (!ownerExplicitlyInactive) {
          return res.status(409).json({
            success: false,
            persisted: false,
            errorCode: 'ENDPOINT_CONFLICT',
            errorMessage: 'Endpoint notifikasi perangkat ini sudah terdaftar pada akun pengguna aktif lain.',
          });
        }
      }

      // 2B. Simpan dengan Service-Role Key (Bypass RLS anonim secara aman dari server)
      const userAgent = sub.user_agent || req.headers['user-agent'] || null;
      const deviceType = sub.device_type || (/mobile|android|iphone|ipad/i.test(userAgent || '') ? 'MOBILE' : 'DESKTOP');
      const nowIso = new Date().toISOString();

      const payload = {
        user_id: currentUserId, // Diambil dari sesi yang divalidasi, BUKAN dari payload client
        endpoint: sub.endpoint.trim(),
        p256dh: sub.p256dh.trim(),
        auth: sub.auth.trim(),
        device_type: deviceType,
        user_agent: userAgent,
        last_seen_at: nowIso,
        updated_at: nowIso,
      };

      const { data, error: upsertError } = await serverSupabase
        .from('push_subscriptions')
        .upsert(payload, { onConflict: 'endpoint' })
        .select('id, user_id, endpoint, updated_at')
        .single();

      if (upsertError) {
        console.error('[API push-subscriptions] Upsert error:', upsertError.message);
        return res.status(500).json({
          success: false,
          persisted: false,
          errorCode: 'RLS_DENIED',
          errorMessage: `Gagal menyimpan subscription ke cloud: ${upsertError.message}`,
        });
      }

      // Batasi maksimal 3 token push terbaru per user_id untuk mencegah penumpukan endpoint duplikat
      if (currentUserId !== 'SYSTEM_INTERNAL') {
        try {
          const { data: userSubs } = await serverSupabase
            .from('push_subscriptions')
            .select('id, updated_at, last_seen_at')
            .eq('user_id', currentUserId)
            .order('updated_at', { ascending: false })
            .order('last_seen_at', { ascending: false })
            .limit(50);

          if (Array.isArray(userSubs) && userSubs.length > MAX_PUSH_SUBSCRIPTIONS_PER_USER) {
            const keptId = data?.id;
            const otherIds = userSubs
              .filter((row: any) => row?.id && row.id !== keptId)
              .map((row: any) => row.id);
            const maxOthers = keptId
              ? MAX_PUSH_SUBSCRIPTIONS_PER_USER - 1
              : MAX_PUSH_SUBSCRIPTIONS_PER_USER;
            const staleIds = otherIds.slice(Math.max(0, maxOthers));
            if (staleIds.length > 0) {
              await serverSupabase.from('push_subscriptions').delete().in('id', staleIds);
            }
          }
        } catch {
          // non-blocking subscription cap cleanup
        }
      }

      return res.status(200).json({
        success: true,
        persisted: true,
        data: {
          id: data.id,
          user_id: data.user_id,
          updated_at: data.updated_at,
        },
      });
    } catch (err: any) {
      console.error('[API push-subscriptions] Exception:', err);
      return res.status(500).json({
        success: false,
        persisted: false,
        errorCode: 'NETWORK_ERROR',
        errorMessage: err?.message || 'Terjadi kesalahan jaringan saat menyimpan subscription.',
      });
    }
  }

  // 3. Handler DELETE: Hapus Push Subscription Milik Pengguna
  if (req.method === 'DELETE') {
    const endpointToDelete = req.query.endpoint || req.body?.endpoint;

    if (!endpointToDelete || typeof endpointToDelete !== 'string') {
      return res.status(400).json({
        success: false,
        errorCode: 'INVALID_SUBSCRIPTION',
        errorMessage: 'Parameter "endpoint" wajib disertakan untuk penghapusan.',
      });
    }

    try {
      // User hanya dapat menghapus subscription miliknya sendiri
      let deleteQuery = serverSupabase
        .from('push_subscriptions')
        .delete()
        .eq('endpoint', endpointToDelete.trim());

      if (currentUserId !== 'SYSTEM_INTERNAL') {
        deleteQuery = deleteQuery.eq('user_id', currentUserId);
      }

      const { error: deleteError } = await deleteQuery;

      if (deleteError) {
        return res.status(500).json({
          success: false,
          errorMessage: deleteError.message,
        });
      }

      return res.status(200).json({
        success: true,
        deleted: true,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        errorMessage: err?.message || 'Gagal menghapus subscription.',
      });
    }
  }

  return res.status(405).json({
    success: false,
    errorMessage: 'Method Not Allowed. Gunakan POST atau DELETE.',
  });
}
