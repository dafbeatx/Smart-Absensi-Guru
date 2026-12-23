// api/_shared/teacher-swot-cloud.ts
// Authenticated Server Proxy for School-to-Teacher SWOT Analysis Surveys.
// Enforces Zero-Anon RLS, strict anonymity isolation (unlinkable when is_anonymous=true),
// ADMIN/KEPSEK access isolation for individual responses & AI matrix saves,
// atomic double-submit lock with compensating rollback, WIB expiry & audience checks,
// and deterministic IFAS/EFAS + Cartesian Quadrant analytics.

import { serverSupabase, type AuthSuccessContext } from './session-auth.js';
import { buildSwotAggregateStats } from './swot-analytics-core.js';

const SWOT_ADMIN_ROLES = new Set(['ADMIN', 'SUPERADMIN']);
const SWOT_PRIVILEGED_VIEWER_ROLES = new Set(['ADMIN', 'SUPERADMIN', 'KEPSEK']);
const STAFF_ROLES = new Set(['ADMIN', 'KEPSEK', 'SUPERADMIN', 'GURU', 'OPERATOR']);

const CAMPAIGN_SUMMARY_COLUMNS =
  'id, title, description, academic_year, semester, target_audience, identity_policy, status, start_date, end_date, ai_matrix_updated_at, created_by, created_by_name, created_at, updated_at, deleted_at';

function normalizeRole(role?: string | null): string {
  return String(role || '').trim().toUpperCase();
}

function isSwotAdmin(auth: AuthSuccessContext): boolean {
  return SWOT_ADMIN_ROLES.has(normalizeRole(auth.user?.role || auth.role));
}

function isSwotPrivilegedViewer(auth: AuthSuccessContext): boolean {
  return SWOT_PRIVILEGED_VIEWER_ROLES.has(normalizeRole(auth.user?.role || auth.role));
}

function isStaff(auth: AuthSuccessContext): boolean {
  return STAFF_ROLES.has(normalizeRole(auth.user?.role || auth.role));
}

function getTodayWibDate(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  }
}

function isMissingRelationError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || msg.includes('swot_campaigns');
}

function isMissingCoachingColumnError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return code === '42703' || code === 'PGRST204' || msg.includes('coaching_feedback');
}

function sanitizeScore(val: unknown): number | undefined {
  if (val === null || val === undefined || val === '') return undefined;
  const num = Number(val);
  if (!Number.isFinite(num)) return undefined;
  return Math.max(1, Math.min(5, Math.round(num)));
}

function mapCampaignSummary(
  row: any,
  participantCount: number,
  targetTeacherCount: number,
  hasSubmitted: boolean
) {
  return {
    id: String(row.id),
    title: String(row.title || 'Survei Analisis SWOT Sekolah'),
    description: String(row.description || ''),
    academicYear: String(row.academic_year || '2026/2027'),
    semester: String(row.semester || 'Ganjil'),
    targetAudience: row.target_audience || 'ALL',
    identityPolicy: row.identity_policy || 'CHOICE',
    status: row.status || 'ACTIVE',
    startDate: String(row.start_date || ''),
    endDate: row.end_date ? String(row.end_date) : null,
    participantCount,
    targetTeacherCount,
    hasSubmitted,
    hasAiMatrix: Boolean(row.ai_matrix_updated_at || (row.ai_matrix && typeof row.ai_matrix === 'object')),
    createdBy: String(row.created_by || ''),
    createdByName: String(row.created_by_name || 'Manajemen Sekolah'),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

function sanitizeCoachingFeedbackRow(raw: unknown) {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const targetTeacherId = String(obj.targetTeacherId || obj.target_teacher_id || '').trim();
  const targetTeacherName = String(obj.targetTeacherName || obj.target_teacher_name || '').trim();
  const strengthsToKeep = String(obj.strengthsToKeep || obj.strengths_to_keep || '').trim();
  const constructiveSuggestion = String(
    obj.constructiveSuggestion || obj.constructive_suggestion || ''
  ).trim();
  if (!targetTeacherId || !strengthsToKeep || !constructiveSuggestion) return null;
  return {
    targetTeacherId,
    targetTeacherName: targetTeacherName || 'Guru',
    strengthsToKeep,
    constructiveSuggestion,
  };
}

function mapResponseRow(row: any, includeCoaching = false) {
  const isAnon = Boolean(row.is_anonymous);
  const respondentUnit: 'SMP' | 'SMA' | 'UMUM' =
    row.respondent_unit === 'SMP' || row.respondent_unit === 'SMA' ? row.respondent_unit : 'UMUM';
  const mapped: any = {
    id: String(row.id),
    campaignId: String(row.campaign_id),
    isAnonymous: isAnon,
    // Strictly scrub identity on anonymous responses so caller never learns author
    respondentName: isAnon ? 'Guru (Anonim)' : String(row.respondent_name || 'Guru'),
    respondentUnit,
    topicTags: Array.isArray(row.topic_tags) ? row.topic_tags.map(String) : [],
    ratings: row.ratings && typeof row.ratings === 'object' ? row.ratings : {},
    strengths: String(row.strengths || ''),
    weaknesses: String(row.weaknesses || ''),
    opportunities: String(row.opportunities || ''),
    threats: String(row.threats || ''),
    suggestion: row.suggestion ? String(row.suggestion) : '',
    createdAt: String(row.created_at || ''),
  };
  if (includeCoaching) {
    const cleanCoaching = sanitizeCoachingFeedbackRow(row.coaching_feedback);
    if (cleanCoaching) {
      mapped.coachingFeedback = cleanCoaching;
    }
  }
  return mapped;
}

const RESPONSE_BASE_COLUMNS =
  'id, campaign_id, is_anonymous, respondent_name, respondent_unit, topic_tags, ratings, strengths, weaknesses, opportunities, threats, suggestion, created_at';

const RESPONSE_WITH_COACHING_COLUMNS = `${RESPONSE_BASE_COLUMNS}, coaching_feedback`;

const ELIGIBLE_FACULTY_ROLES = new Set([
  'GURU',
  'KEPSEK',
  'OPERATOR',
  'ADMIN',
  'SUPERADMIN',
  'WALI_KELAS',
  '',
]);

const DISABLED_ACCOUNT_STATUSES = new Set([
  'INACTIVE',
  'SUSPENDED',
  'LOCKED',
  'DELETED',
  'ARCHIVED',
]);

function isEligibleFacultyUserRow(row: any): boolean {
  if (!row || !row.id) return false;
  const rawStatus = String(row.account_status || '').trim().toUpperCase();
  if (rawStatus && DISABLED_ACCOUNT_STATUSES.has(rawStatus)) {
    return false;
  }
  if (rawStatus && rawStatus !== 'ACTIVE') {
    return false;
  }
  const role = String(row.role || 'GURU').trim().toUpperCase();
  return ELIGIBLE_FACULTY_ROLES.has(role);
}

function isMissingTeachingAssignmentColError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    msg.includes('teaching_assignment')
  );
}

async function fetchEligibleSwotFacultyRows(includeAssignment = false): Promise<any[]> {
  try {
    const cols = includeAssignment
      ? 'id, full_name, role, position, account_status, teaching_assignment'
      : 'id, full_name, role, position, account_status';

    let res: any = await serverSupabase
      .from('users')
      .select(cols)
      .order('full_name', { ascending: true })
      .limit(500);

    if (res?.error && includeAssignment && isMissingTeachingAssignmentColError(res.error)) {
      res = await serverSupabase
        .from('users')
        .select('id, full_name, role, position, account_status')
        .order('full_name', { ascending: true })
        .limit(500);
    }

    if (res?.error || !Array.isArray(res?.data)) {
      return [];
    }
    return res.data.filter(isEligibleFacultyUserRow);
  } catch {
    return [];
  }
}

async function getActiveTeacherCount(
  targetAudience = 'ALL',
  cachedFacultyRows?: any[]
): Promise<number> {
  try {
    if (targetAudience === 'WALI_KELAS') {
      const { count, error } = await serverSupabase
        .from('homeroom_assignments')
        .select('id', { count: 'exact', head: true })
        .eq('is_active', true);
      if (!error && typeof count === 'number' && count > 0) {
        return count;
      }
    }

    const facultyRows =
      cachedFacultyRows ??
      (await fetchEligibleSwotFacultyRows(
        targetAudience === 'GURU_SMP' || targetAudience === 'GURU_SMA'
      ));

    if (targetAudience === 'GURU_SMP') {
      return facultyRows.filter((u) => {
        const assign = Array.isArray(u.teaching_assignment)
          ? u.teaching_assignment.join(' ')
          : String(u.teaching_assignment || '');
        const txt = `${u.position || ''} ${assign}`.toUpperCase();
        return /\bSMP\b|ITTIHADIYAH|\bMTS\b/i.test(txt);
      }).length;
    }

    if (targetAudience === 'GURU_SMA') {
      return facultyRows.filter((u) => {
        const assign = Array.isArray(u.teaching_assignment)
          ? u.teaching_assignment.join(' ')
          : String(u.teaching_assignment || '');
        const txt = `${u.position || ''} ${assign}`.toUpperCase();
        return /\bSMA\b|SALAAM|ASSALAAM|\bMA\b/i.test(txt);
      }).length;
    }

    if (targetAudience === 'WALI_KELAS') {
      return facultyRows.filter((u) =>
        /WALI\s*KELAS/i.test(String(u.position || '').toUpperCase())
      ).length;
    }

    return facultyRows.length;
  } catch {
    // ignore fallback
  }
  return 0;
}

async function verifyTargetAudienceEligibility(
  auth: AuthSuccessContext,
  targetAudience: string
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!targetAudience || targetAudience === 'ALL' || isSwotAdmin(auth)) {
    return { ok: true };
  }

  let positionText = String(auth.user?.position || '');
  let teachingAssignmentText = '';

  try {
    const { data: userExtra, error } = await serverSupabase
      .from('users')
      .select('position, teaching_assignment')
      .eq('id', auth.userId)
      .maybeSingle();
    if (!error && userExtra) {
      if (userExtra.position) positionText = String(userExtra.position);
      if (Array.isArray(userExtra.teaching_assignment)) {
        teachingAssignmentText = userExtra.teaching_assignment.join(' ');
      } else if (userExtra.teaching_assignment) {
        teachingAssignmentText = String(userExtra.teaching_assignment);
      }
    }
  } catch {
    // schema-resilient fallback to auth.user.position
  }

  const combinedUpper = `${positionText} ${teachingAssignmentText}`.toUpperCase();

  if (targetAudience === 'GURU_SMP') {
    const isSmp = /\bSMP\b|ITTIHADIYAH|\bMTS\b/i.test(combinedUpper);
    if (!isSmp) {
      return {
        ok: false,
        message: 'Survei SWOT ini ditujukan khusus untuk Guru unit SMP.',
      };
    }
    return { ok: true };
  }

  if (targetAudience === 'GURU_SMA') {
    const isSma = /\bSMA\b|SALAAM|ASSALAAM|\bMA\b/i.test(combinedUpper);
    if (!isSma) {
      return {
        ok: false,
        message: 'Survei SWOT ini ditujukan khusus untuk Guru unit SMA.',
      };
    }
    return { ok: true };
  }

  if (targetAudience === 'WALI_KELAS') {
    if (/WALI\s*KELAS/i.test(combinedUpper)) {
      return { ok: true };
    }
    try {
      const { data: homeroom } = await serverSupabase
        .from('homeroom_assignments')
        .select('id')
        .eq('teacher_id', auth.userId)
        .eq('is_active', true)
        .maybeSingle();
      if (homeroom) {
        return { ok: true };
      }
    } catch {
      // ignore if table absent in minimal test stubs
    }
    return {
      ok: false,
      message: 'Survei SWOT ini ditujukan khusus untuk Wali Kelas aktif.',
    };
  }

  return { ok: true };
}

export async function handleListSwotCampaigns(_req: any, auth: AuthSuccessContext) {
  if (!isStaff(auth)) {
    return {
      status: 403,
      body: { success: false, errorCode: 'AUTH_FORBIDDEN', errorMessage: 'Akses ditolak.' },
    };
  }

  const canManageSwot = isSwotAdmin(auth);
  try {
    let query = serverSupabase
      .from('swot_campaigns')
      .select(CAMPAIGN_SUMMARY_COLUMNS)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(50);

    if (!canManageSwot) {
      query = query.in('status', ['ACTIVE', 'CLOSED']);
    }

    const { data: campaigns, error } = await query;
    if (error) {
      if (isMissingRelationError(error)) {
        return { status: 200, body: { success: true, data: [], schemaPending: true } };
      }
      return {
        status: 500,
        body: { success: false, errorCode: 'DB_ERROR', errorMessage: error.message },
      };
    }

    const rows = Array.isArray(campaigns) ? campaigns : [];
    const campaignIds = rows.map((r) => r.id).filter(Boolean);
    const countMap = new Map<string, number>();
    const submittedSet = new Set<string>();

    if (campaignIds.length > 0) {
      const { data: parts } = await serverSupabase
        .from('swot_participations')
        .select('campaign_id, user_id')
        .in('campaign_id', campaignIds);

      if (Array.isArray(parts)) {
        for (const p of parts) {
          countMap.set(p.campaign_id, (countMap.get(p.campaign_id) || 0) + 1);
          if (p.user_id === auth.userId) {
            submittedSet.add(p.campaign_id);
          }
        }
      }
    }

    const needsUnitInfo = rows.some((r) => {
      const a = String(r.target_audience || 'ALL');
      return a === 'GURU_SMP' || a === 'GURU_SMA';
    });
    const sharedFacultyRows = await fetchEligibleSwotFacultyRows(needsUnitInfo);
    const defaultTeacherCount = await getActiveTeacherCount('ALL', sharedFacultyRows);
    const audienceCountCache = new Map<string, number>([['ALL', defaultTeacherCount]]);

    const mapped = await Promise.all(
      rows.map(async (row) => {
        const aud = String(row.target_audience || 'ALL');
        let targetCount = audienceCountCache.get(aud);
        if (targetCount === undefined) {
          targetCount = await getActiveTeacherCount(aud, sharedFacultyRows);
          audienceCountCache.set(aud, targetCount);
        }
        return mapCampaignSummary(
          row,
          countMap.get(row.id) || 0,
          targetCount,
          submittedSet.has(row.id)
        );
      })
    );

    return { status: 200, body: { success: true, data: mapped } };
  } catch (err: any) {
    return {
      status: 500,
      body: { success: false, errorCode: 'DB_ERROR', errorMessage: err?.message || 'Gagal memuat survei SWOT.' },
    };
  }
}

export async function handleGetSwotCampaignDetail(req: any, auth: AuthSuccessContext) {
  if (!isStaff(auth)) {
    return {
      status: 403,
      body: { success: false, errorCode: 'AUTH_FORBIDDEN', errorMessage: 'Akses ditolak.' },
    };
  }

  const campaignId = String(req.query?.id || req.query?.campaignId || '').trim();
  if (!campaignId) {
    return {
      status: 400,
      body: { success: false, errorCode: 'VALIDATION_ERROR', errorMessage: 'ID survei SWOT wajib diisi.' },
    };
  }

  const canReadFull = isSwotPrivilegedViewer(auth);
  const responseSelectCols = canReadFull ? RESPONSE_WITH_COACHING_COLUMNS : RESPONSE_BASE_COLUMNS;

  const [campaignRes, partsRes, initialResponsesRes, defaultTeacherCount] = await Promise.all([
    serverSupabase
      .from('swot_campaigns')
      .select(`${CAMPAIGN_SUMMARY_COLUMNS}, ai_matrix`)
      .eq('id', campaignId)
      .maybeSingle(),
    serverSupabase
      .from('swot_participations')
      .select('user_id')
      .eq('campaign_id', campaignId),
    serverSupabase
      .from('swot_responses')
      .select(responseSelectCols)
      .eq('campaign_id', campaignId)
      .order('created_at', { ascending: false })
      .limit(300),
    getActiveTeacherCount('ALL'),
  ]);

  const { data: campaign, error } = campaignRes;
  if (error) {
    return { status: 500, body: { success: false, errorCode: 'DB_ERROR', errorMessage: error.message } };
  }
  if (!campaign || campaign.deleted_at) {
    return { status: 404, body: { success: false, errorCode: 'NOT_FOUND', errorMessage: 'Survei SWOT tidak ditemukan.' } };
  }
  if (campaign.status === 'DRAFT' && !isSwotAdmin(auth)) {
    return { status: 403, body: { success: false, errorCode: 'AUTH_FORBIDDEN', errorMessage: 'Survei berstatus draf hanya dapat diakses oleh Admin.' } };
  }

  let rawResponses = initialResponsesRes?.data;
  let respErr = initialResponsesRes?.error;
  if (respErr && canReadFull && isMissingCoachingColumnError(respErr)) {
    // Schema-resilient fallback when sql/86C has not been executed yet
    const fallbackRes = await serverSupabase
      .from('swot_responses')
      .select(RESPONSE_BASE_COLUMNS)
      .eq('campaign_id', campaignId)
      .order('created_at', { ascending: false })
      .limit(300);
    rawResponses = fallbackRes?.data;
    respErr = fallbackRes?.error;
  }

  if (respErr) {
    return { status: 500, body: { success: false, errorCode: 'DB_ERROR', errorMessage: respErr.message } };
  }

  const partList = Array.isArray(partsRes?.data) ? partsRes.data : [];
  const hasSubmitted = partList.some((p: any) => p.user_id === auth.userId);
  const audience = String(campaign.target_audience || 'ALL');
  const teacherCount =
    audience === 'ALL' ? defaultTeacherCount : await getActiveTeacherCount(audience);

  const fullResponses = (Array.isArray(rawResponses) ? rawResponses : []).map((row: any) =>
    mapResponseRow(row, canReadFull)
  );
  const stats = buildSwotAggregateStats(fullResponses);

  return {
    status: 200,
    body: {
      success: true,
      data: {
        campaign: mapCampaignSummary(campaign, partList.length, teacherCount, hasSubmitted),
        stats,
        responses: canReadFull ? fullResponses : [],
        responsesRestricted: !canReadFull,
        aiMatrix: campaign.ai_matrix || null,
      },
    },
  };
}

export async function handleSaveSwotCampaign(req: any, auth: AuthSuccessContext) {
  if (!isSwotAdmin(auth)) {
    return {
      status: 403,
      body: {
        success: false,
        errorCode: 'AUTH_FORBIDDEN',
        errorMessage: 'Hanya Admin yang berwenang membuat, mengubah, atau menghapus siklus survei SWOT.',
      },
    };
  }

  const body = req.body || {};
  const id = String(body.id || '').trim() || `swot_cmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const nowIso = new Date().toISOString();

  if (body.delete === true && body.id) {
    const { error: delErr } = await serverSupabase
      .from('swot_campaigns')
      .update({ deleted_at: nowIso, updated_at: nowIso })
      .eq('id', String(body.id));
    if (delErr) {
      return { status: 400, body: { success: false, errorCode: 'DB_ERROR', errorMessage: delErr.message } };
    }
    return { status: 200, body: { success: true, id: String(body.id) } };
  }

  const title = String(body.title || '').trim();
  if (!title) {
    return {
      status: 400,
      body: { success: false, errorCode: 'VALIDATION_ERROR', errorMessage: 'Judul survei SWOT wajib diisi.' },
    };
  }

  const identityPolicy = ['CHOICE', 'ANONYMOUS_ONLY', 'NAMED_ONLY'].includes(String(body.identityPolicy))
    ? String(body.identityPolicy)
    : 'CHOICE';
  const status = ['DRAFT', 'ACTIVE', 'CLOSED'].includes(String(body.status))
    ? String(body.status)
    : 'ACTIVE';
  const targetAudience = ['ALL', 'GURU_SMP', 'GURU_SMA', 'WALI_KELAS'].includes(String(body.targetAudience))
    ? String(body.targetAudience)
    : 'ALL';

  const existingCheck = body.id
    ? await serverSupabase.from('swot_campaigns').select('id, created_by, created_by_name, created_at').eq('id', id).maybeSingle()
    : { data: null };

  if (existingCheck.data) {
    const { data: updated, error } = await serverSupabase
      .from('swot_campaigns')
      .update({
        title,
        description: String(body.description || '').trim(),
        academic_year: String(body.academicYear || '2026/2027').trim(),
        semester: String(body.semester || 'Ganjil').trim(),
        target_audience: targetAudience,
        identity_policy: identityPolicy,
        status,
        start_date: String(body.startDate || nowIso.slice(0, 10)),
        end_date: body.endDate ? String(body.endDate) : null,
        updated_at: nowIso,
      })
      .eq('id', id)
      .select(CAMPAIGN_SUMMARY_COLUMNS)
      .single();

    if (error) {
      return { status: 400, body: { success: false, errorCode: 'DB_ERROR', errorMessage: error.message } };
    }

    const { data: parts } = await serverSupabase
      .from('swot_participations')
      .select('user_id')
      .eq('campaign_id', id);
    const partList = Array.isArray(parts) ? parts : [];
    const hasSubmitted = partList.some((p) => p.user_id === auth.userId);
    const teacherCount = await getActiveTeacherCount(targetAudience);

    return {
      status: 200,
      body: { success: true, data: mapCampaignSummary(updated, partList.length, teacherCount, hasSubmitted) },
    };
  }

  const { data: inserted, error } = await serverSupabase
    .from('swot_campaigns')
    .insert([
      {
        id,
        title,
        description: String(body.description || '').trim(),
        academic_year: String(body.academicYear || '2026/2027').trim(),
        semester: String(body.semester || 'Ganjil').trim(),
        target_audience: targetAudience,
        identity_policy: identityPolicy,
        status,
        start_date: String(body.startDate || nowIso.slice(0, 10)),
        end_date: body.endDate ? String(body.endDate) : null,
        created_by: auth.userId,
        created_by_name: auth.user?.full_name || 'Kepala Sekolah',
        created_at: nowIso,
        updated_at: nowIso,
      },
    ])
    .select(CAMPAIGN_SUMMARY_COLUMNS)
    .single();

  if (error) {
    return { status: 400, body: { success: false, errorCode: 'DB_ERROR', errorMessage: error.message } };
  }

  const teacherCount = await getActiveTeacherCount(targetAudience);
  return {
    status: 201,
    body: { success: true, data: mapCampaignSummary(inserted, 0, teacherCount, false) },
  };
}

export async function handleSubmitSwotResponse(req: any, auth: AuthSuccessContext) {
  if (!isStaff(auth)) {
    return {
      status: 403,
      body: { success: false, errorCode: 'AUTH_FORBIDDEN', errorMessage: 'Hanya guru atau staf aktif yang dapat mengisi survei SWOT.' },
    };
  }

  const body = req.body || {};
  const campaignId = String(body.campaignId || '').trim();
  if (!campaignId) {
    return {
      status: 400,
      body: { success: false, errorCode: 'VALIDATION_ERROR', errorMessage: 'ID kampanye survei SWOT wajib diisi.' },
    };
  }

  const { data: campaign, error: cmpErr } = await serverSupabase
    .from('swot_campaigns')
    .select('id, status, identity_policy, target_audience, start_date, end_date, deleted_at')
    .eq('id', campaignId)
    .maybeSingle();

  if (cmpErr) {
    return { status: 500, body: { success: false, errorCode: 'DB_ERROR', errorMessage: cmpErr.message } };
  }
  if (!campaign || campaign.deleted_at) {
    return { status: 404, body: { success: false, errorCode: 'NOT_FOUND', errorMessage: 'Survei SWOT tidak ditemukan.' } };
  }
  if (campaign.status !== 'ACTIVE') {
    return {
      status: 403,
      body: { success: false, errorCode: 'CAMPAIGN_CLOSED', errorMessage: 'Periode pengisian survei SWOT ini sudah ditutup.' },
    };
  }

  const endDateStr = campaign.end_date ? String(campaign.end_date).trim() : '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(endDateStr)) {
    const todayWib = getTodayWibDate();
    if (todayWib > endDateStr) {
      return {
        status: 403,
        body: {
          success: false,
          errorCode: 'CAMPAIGN_EXPIRED',
          errorMessage: `Batas akhir pengisian survei SWOT telah berakhir pada ${endDateStr}.`,
        },
      };
    }
  }

  const audienceCheck = await verifyTargetAudienceEligibility(
    auth,
    String(campaign.target_audience || 'ALL')
  );
  if (!audienceCheck.ok) {
    return {
      status: 403,
      body: {
        success: false,
        errorCode: 'TARGET_AUDIENCE_MISMATCH',
        errorMessage: audienceCheck.message,
      },
    };
  }

  const strengths = String(body.strengths || '').trim();
  const weaknesses = String(body.weaknesses || '').trim();
  const opportunities = String(body.opportunities || '').trim();
  const threats = String(body.threats || '').trim();
  const suggestion = String(body.suggestion || '').trim();

  if ([strengths, weaknesses, opportunities, threats].every((t) => t.length < 3)) {
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'VALIDATION_ERROR',
        errorMessage: 'Isi minimal satu kuadran analisis SWOT (Kekuatan, Kelemahan, Peluang, atau Ancaman).',
      },
    };
  }

  const requestedChoice = String(body.identityChoice || 'ANONYMOUS').toUpperCase();
  const policy = String(campaign.identity_policy || 'CHOICE');
  if (policy === 'ANONYMOUS_ONLY' && requestedChoice !== 'ANONYMOUS') {
    return {
      status: 400,
      body: { success: false, errorCode: 'VALIDATION_ERROR', errorMessage: 'Survei ini bersifat wajib anonim.' },
    };
  }
  if (policy === 'NAMED_ONLY' && requestedChoice !== 'NAMED') {
    return {
      status: 400,
      body: { success: false, errorCode: 'VALIDATION_ERROR', errorMessage: 'Survei ini mewajibkan pemilihan nama guru.' },
    };
  }

  const isAnonymous = requestedChoice !== 'NAMED';
  let resolvedUserId: string | null = null;
  let resolvedName = 'Guru (Anonim)';

  if (!isAnonymous) {
    const selectedUserId = String(body.selectedUserId || auth.userId).trim();
    if (!isSwotAdmin(auth) && selectedUserId !== auth.userId) {
      return {
        status: 403,
        body: {
          success: false,
          errorCode: 'AUTH_FORBIDDEN',
          errorMessage: 'Guru tidak diperbolehkan mengirim survei atas nama guru lain.',
        },
      };
    }

    if (selectedUserId === auth.userId) {
      resolvedUserId = auth.userId;
      resolvedName = auth.user?.full_name || 'Guru';
    } else {
      const { data: targetUser } = await serverSupabase
        .from('users')
        .select('id, full_name')
        .eq('id', selectedUserId)
        .maybeSingle();
      resolvedUserId = targetUser?.id || auth.userId;
      resolvedName = targetUser?.full_name || auth.user?.full_name || 'Guru';
    }
  }

  const unit = body.respondentUnit === 'SMP' || body.respondentUnit === 'SMA' ? body.respondentUnit : 'UMUM';
  const topicTags = Array.isArray(body.topicTags)
    ? body.topicTags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 10)
    : [];
  const rawRatings = body.ratings && typeof body.ratings === 'object' ? body.ratings : {};
  const ratings = {
    ...(sanitizeScore(rawRatings.management) ? { management: sanitizeScore(rawRatings.management) } : {}),
    ...(sanitizeScore(rawRatings.facilities) ? { facilities: sanitizeScore(rawRatings.facilities) } : {}),
    ...(sanitizeScore(rawRatings.curriculum) ? { curriculum: sanitizeScore(rawRatings.curriculum) } : {}),
    ...(sanitizeScore(rawRatings.workClimate) ? { workClimate: sanitizeScore(rawRatings.workClimate) } : {}),
  };

  // Validate optional balanced peer coaching feedback (strictly confidential for Leadership only)
  let sanitizedCoaching: {
    targetTeacherId: string;
    targetTeacherName: string;
    strengthsToKeep: string;
    constructiveSuggestion: string;
  } | null = null;

  if (body.coachingFeedback && typeof body.coachingFeedback === 'object') {
    const cf = body.coachingFeedback as Record<string, unknown>;
    const targetTeacherId = String(cf.targetTeacherId || '').trim();
    const strengthsToKeep = String(cf.strengthsToKeep || '').trim().slice(0, 1000);
    const constructiveSuggestion = String(cf.constructiveSuggestion || '').trim().slice(0, 1000);

    if (!targetTeacherId || strengthsToKeep.length < 3 || constructiveSuggestion.length < 3) {
      return {
        status: 400,
        body: {
          success: false,
          errorCode: 'VALIDATION_ERROR',
          errorMessage:
            'Catatan pembinaan wajib mencantumkan nama guru yang dituju, hal baik yang patut dipertahankan, dan saran perbaikan yang membangun.',
        },
      };
    }

    const { data: targetTeacher } = await serverSupabase
      .from('users')
      .select('id, full_name')
      .eq('id', targetTeacherId)
      .maybeSingle();

    if (!targetTeacher?.id) {
      return {
        status: 400,
        body: {
          success: false,
          errorCode: 'VALIDATION_ERROR',
          errorMessage: 'Guru tujuan catatan pembinaan tidak ditemukan pada direktori aktif.',
        },
      };
    }

    sanitizedCoaching = {
      targetTeacherId: String(targetTeacher.id),
      targetTeacherName: String(targetTeacher.full_name || 'Guru'),
      strengthsToKeep,
      constructiveSuggestion,
    };
  }

  const nowIso = new Date().toISOString();

  // Atomic participation lock BEFORE inserting response prevents concurrent double submission (race condition)
  const { error: partInsertErr } = await serverSupabase
    .from('swot_participations')
    .insert([
      {
        campaign_id: campaignId,
        user_id: auth.userId,
        submitted_at: nowIso,
      },
    ]);

  if (partInsertErr) {
    const errCode = String(partInsertErr.code || '');
    const errMsg = String(partInsertErr.message || '').toLowerCase();
    if (errCode === '23505' || errMsg.includes('duplicate') || errMsg.includes('already') || errMsg.includes('unique')) {
      return {
        status: 409,
        body: {
          success: false,
          errorCode: 'ALREADY_SUBMITTED',
          errorMessage: 'Anda sudah mengirimkan jawaban analisis SWOT untuk periode ini.',
        },
      };
    }
    return {
      status: 500,
      body: { success: false, errorCode: 'DB_ERROR', errorMessage: partInsertErr.message || 'Gagal mencatat partisipasi survei.' },
    };
  }

  const responseId = `swot_res_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const baseInsertRow: Record<string, any> = {
    id: responseId,
    campaign_id: campaignId,
    is_anonymous: isAnonymous,
    respondent_user_id: resolvedUserId,
    respondent_name: resolvedName,
    respondent_unit: unit,
    topic_tags: topicTags,
    ratings,
    strengths,
    weaknesses,
    opportunities,
    threats,
    suggestion,
    created_at: nowIso,
    updated_at: nowIso,
  };

  let coachingSchemaPending = false;
  let insertedResp: any = null;
  let insErr: any = null;

  if (sanitizedCoaching) {
    const withCoachingRes = await serverSupabase
      .from('swot_responses')
      .insert([{ ...baseInsertRow, coaching_feedback: sanitizedCoaching }])
      .select(RESPONSE_WITH_COACHING_COLUMNS)
      .single();
    insertedResp = withCoachingRes?.data;
    insErr = withCoachingRes?.error;

    if (insErr && isMissingCoachingColumnError(insErr)) {
      // Schema-resilient fallback so submission succeeds even before sql/86C is applied
      coachingSchemaPending = true;
      const fallbackInsert = await serverSupabase
        .from('swot_responses')
        .insert([baseInsertRow])
        .select(RESPONSE_BASE_COLUMNS)
        .single();
      insertedResp = fallbackInsert?.data;
      insErr = fallbackInsert?.error;
    }
  } else {
    const baseRes = await serverSupabase
      .from('swot_responses')
      .insert([baseInsertRow])
      .select(RESPONSE_BASE_COLUMNS)
      .single();
    insertedResp = baseRes?.data;
    insErr = baseRes?.error;
  }

  if (insErr) {
    // Compensating rollback so failed response insert never permanently locks the teacher out
    try {
      await serverSupabase
        .from('swot_participations')
        .delete()
        .eq('campaign_id', campaignId)
        .eq('user_id', auth.userId);
    } catch {
      // ignore rollback failure
    }
    return { status: 400, body: { success: false, errorCode: 'DB_ERROR', errorMessage: insErr.message } };
  }

  return {
    status: 201,
    body: {
      success: true,
      ...(coachingSchemaPending ? { coachingSchemaPending: true } : {}),
      data: mapResponseRow(insertedResp, isSwotPrivilegedViewer(auth)),
    },
  };
}

/**
 * Lightweight active teacher & staff name directory (id + fullName only) for optional Step 4 coaching target picker.
 */
export async function handleListSwotTeacherDirectory(_req: any, auth: AuthSuccessContext) {
  if (!isStaff(auth)) {
    return {
      status: 403,
      body: { success: false, errorCode: 'AUTH_FORBIDDEN', errorMessage: 'Akses ditolak.' },
    };
  }

  try {
    const eligibleRows = await fetchEligibleSwotFacultyRows(false);

    const list = eligibleRows
      .map((row: any) => ({
        id: String(row.id || ''),
        fullName: String(row.full_name || '').trim(),
      }))
      .filter((item: { id: string; fullName: string }) => item.id && item.fullName)
      .sort((a: { fullName: string }, b: { fullName: string }) =>
        a.fullName.localeCompare(b.fullName, 'id')
      );

    return { status: 200, body: { success: true, data: list } };
  } catch (err: any) {
    return {
      status: 500,
      body: {
        success: false,
        errorCode: 'DB_ERROR',
        errorMessage: err?.message || 'Gagal memuat daftar nama guru.',
      },
    };
  }
}

export async function handleSaveSwotAiMatrix(req: any, auth: AuthSuccessContext) {
  if (!isSwotPrivilegedViewer(auth)) {
    return {
      status: 403,
      body: {
        success: false,
        errorCode: 'AUTH_FORBIDDEN',
        errorMessage: 'Hanya Admin atau Kepala Sekolah yang berwenang menyusun dan menyimpan matriks SWOT resmi.',
      },
    };
  }

  const body = req.body || {};
  const campaignId = String(body.campaignId || '').trim();
  const aiMatrix = body.aiMatrix;
  if (!campaignId || !aiMatrix || typeof aiMatrix !== 'object') {
    return {
      status: 400,
      body: { success: false, errorCode: 'VALIDATION_ERROR', errorMessage: 'Data matriks SWOT wajib diisi.' },
    };
  }

  const nowIso = new Date().toISOString();
  const { data: updated, error } = await serverSupabase
    .from('swot_campaigns')
    .update({
      ai_matrix: aiMatrix,
      ai_matrix_updated_at: nowIso,
      updated_at: nowIso,
    })
    .eq('id', campaignId)
    .is('deleted_at', null)
    .select('id')
    .maybeSingle();

  if (error) {
    return { status: 400, body: { success: false, errorCode: 'DB_ERROR', errorMessage: error.message } };
  }
  if (!updated) {
    return { status: 404, body: { success: false, errorCode: 'NOT_FOUND', errorMessage: 'Siklus survei SWOT tidak ditemukan.' } };
  }

  return { status: 200, body: { success: true, campaignId, aiMatrix } };
}
