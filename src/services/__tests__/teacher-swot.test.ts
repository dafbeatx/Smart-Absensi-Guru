// src/services/__tests__/teacher-swot.test.ts
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { TestResultItem, TestSuiteResult } from '../test-runner.service';
import teachingSchedulesHandler from '../../../api/admin/teaching-schedules';
import {
  hashSessionToken,
  resetServerSupabaseClient,
  setServerSupabaseClient,
} from '../../../api/_shared/session-auth';
import {
  TeacherSwotAIService,
  buildAggregatedSwotAiPrompt,
  buildDeterministicSwotMatrix,
} from '../teacher-swot-ai.service';
import {
  buildSwotAggregateStats,
  computeSwotFromFactorSeeds,
  computeSwotIfasEfasMetrics,
} from '../../utils/swot-analytics.utils';
import {
  TeacherSwotRepository,
  clearSwotLocalDraft,
  loadSwotLocalDraft,
  saveSwotLocalDraft,
} from '../../repositories/TeacherSwotRepository';
import { buildTeacherSwotPrintHtml } from '../../utils/teacher-swot-print.utils';
import {
  evaluateSwotWizardSubmitGuard,
  SWOT_STEP_TRANSITION_COOLDOWN_MS,
  SWOT_TOTAL_STEPS,
  validateSwotWizardStep2,
} from '../../utils/swot-wizard-guard.utils';
import { ProviderFactory } from '../../providers/provider-factory';
import { MockProvider } from '../../providers/mock-provider.service';
import { useAuthStore } from '../../store/useAuthStore';

function createMockReqRes(options: {
  method: string;
  headers?: Record<string, string>;
  query?: Record<string, string>;
  body?: any;
}) {
  const req = {
    method: options.method,
    headers: options.headers || {},
    query: options.query || {},
    body: options.body || {},
    socket: { remoteAddress: '127.0.0.1' },
  };
  let statusCode = 200;
  let responseData: any = null;
  const headersSet: Record<string, string> = {};

  const res = {
    setHeader: (name: string, value: string) => {
      headersSet[name.toLowerCase()] = value;
      return res;
    },
    getHeader: (name: string) => headersSet[name.toLowerCase()],
    status: (code: number) => {
      statusCode = code;
      return res;
    },
    json: (data: any) => {
      responseData = data;
      return res;
    },
    end: () => res,
    getStatus: () => statusCode,
    getData: () => responseData,
  };

  return { req, res };
}

function makeFakeSwotSupabase() {
  const tokenAdmin = 'saga_sess_swot_admin_001';
  const tokenKepsek = 'saga_sess_swot_kepsek_001';
  const tokenGuru1 = 'saga_sess_swot_guru_001';
  const tokenGuru2 = 'saga_sess_swot_guru_002';

  const users = new Map<string, any>([
    [
      'usr_swot_admin',
      {
        id: 'usr_swot_admin',
        nip: '198001',
        full_name: 'Administrator SWOT',
        role: 'ADMIN',
        position: 'Administrator',
        account_status: 'ACTIVE',
        phone_number: '081234',
        must_change_pin: false,
      },
    ],
    [
      'usr_swot_kepsek',
      {
        id: 'usr_swot_kepsek',
        nip: '197901',
        full_name: 'Kepala Sekolah SWOT',
        role: 'KEPSEK',
        position: 'Kepala Sekolah',
        account_status: 'ACTIVE',
        phone_number: '081239',
        must_change_pin: false,
      },
    ],
    [
      'usr_swot_guru_1',
      {
        id: 'usr_swot_guru_1',
        nip: '198901',
        full_name: 'Budi Guru SMP',
        role: 'GURU',
        position: 'Guru Matematika SMP',
        account_status: 'ACTIVE',
        phone_number: '081235',
        must_change_pin: false,
      },
    ],
    [
      'usr_swot_guru_2',
      {
        id: 'usr_swot_guru_2',
        nip: '199102',
        full_name: 'Siti Guru SMA',
        role: 'GURU',
        position: 'Guru Biologi SMA',
        account_status: 'ACTIVE',
        phone_number: '081236',
        must_change_pin: false,
      },
    ],
  ]);

  const nowIso = new Date().toISOString();
  const expIso = new Date(Date.now() + 86400000).toISOString();
  const sessions = new Map<string, any>([
    [
      hashSessionToken(tokenAdmin),
      {
        id: 'sess_swot_admin',
        user_id: 'usr_swot_admin',
        device_uuid: 'dev_swot_admin',
        revoked_at: null,
        last_seen_at: nowIso,
        expires_at: expIso,
      },
    ],
    [
      hashSessionToken(tokenKepsek),
      {
        id: 'sess_swot_kepsek',
        user_id: 'usr_swot_kepsek',
        device_uuid: 'dev_swot_kepsek',
        revoked_at: null,
        last_seen_at: nowIso,
        expires_at: expIso,
      },
    ],
    [
      hashSessionToken(tokenGuru1),
      {
        id: 'sess_swot_guru1',
        user_id: 'usr_swot_guru_1',
        device_uuid: 'dev_swot_g1',
        revoked_at: null,
        last_seen_at: nowIso,
        expires_at: expIso,
      },
    ],
    [
      hashSessionToken(tokenGuru2),
      {
        id: 'sess_swot_guru2',
        user_id: 'usr_swot_guru_2',
        device_uuid: 'dev_swot_g2',
        revoked_at: null,
        last_seen_at: nowIso,
        expires_at: expIso,
      },
    ],
  ]);

  const campaigns = new Map<string, any>();
  const participations: any[] = [];
  const responses: any[] = [];
  const selectLogs: Array<{ table: string; cols: string }> = [];
  let forceNextResponseInsertError = false;
  let simulateMissingCoachingColumn = false;

  const applyFilters = (rows: any[], filters: Array<{ op: string; col: string; val: any }>) =>
    rows.filter((r) =>
      filters.every((f) => {
        if (f.op === 'eq') return r[f.col] === f.val;
        if (f.op === 'is') return f.val === null ? (r[f.col] ?? null) === null : r[f.col] === f.val;
        if (f.op === 'in') return Array.isArray(f.val) && f.val.includes(r[f.col]);
        if (f.op === 'ilike') {
          const pattern = String(f.val || '').replace(/%/g, '').toLowerCase();
          return String(r[f.col] || '').toLowerCase().includes(pattern);
        }
        return true;
      })
    );

  const client = {
    from: (table: string) => {
      const filters: Array<{ op: string; col: string; val: any }> = [];
      let pendingInsert: any[] | null = null;
      let pendingUpdate: Record<string, any> | null = null;
      let pendingDelete = false;
      let selectedCols = '*';

      const missingCoachingErr = () => ({
        code: 'PGRST204',
        message: "Could not find the 'coaching_feedback' column of 'swot_responses' in the schema cache",
      });

      const hasMissingCoachingSelectError = () =>
        simulateMissingCoachingColumn &&
        table === 'swot_responses' &&
        selectedCols.includes('coaching_feedback');

      const execSelect = () => {
        if (table === 'user_sessions') {
          const hashFilter = filters.find((f) => f.op === 'eq' && f.col === 'token_hash')?.val;
          if (hashFilter) {
            const sess = sessions.get(hashFilter);
            if (!sess) return [];
            return [{ ...sess, users: users.get(sess.user_id) || null }];
          }
          return [];
        }
        if (table === 'users') {
          return applyFilters(Array.from(users.values()), filters);
        }
        if (table === 'swot_campaigns') {
          return applyFilters(Array.from(campaigns.values()), filters);
        }
        if (table === 'swot_participations') {
          return applyFilters(participations, filters);
        }
        if (table === 'swot_responses') {
          return applyFilters(responses, filters);
        }
        return [];
      };

      const execMutationIfPending = (): { data: any; error: any } | null => {
        if (pendingInsert) {
          if (table === 'swot_participations') {
            for (const row of pendingInsert) {
              const dup = participations.some(
                (p) => p.campaign_id === row.campaign_id && p.user_id === row.user_id
              );
              if (dup) {
                return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } };
              }
              participations.push({ ...row });
            }
            return { data: pendingInsert, error: null };
          }
          if (table === 'swot_responses' && forceNextResponseInsertError) {
            forceNextResponseInsertError = false;
            return { data: null, error: { code: '23502', message: 'Simulated response insert failure' } };
          }
          if (
            table === 'swot_responses' &&
            simulateMissingCoachingColumn &&
            (pendingInsert.some((row) => Object.prototype.hasOwnProperty.call(row, 'coaching_feedback')) ||
              selectedCols.includes('coaching_feedback'))
          ) {
            return { data: null, error: missingCoachingErr() };
          }
          const first = { ...pendingInsert[0] };
          if (table === 'swot_campaigns') {
            campaigns.set(first.id, first);
          } else if (table === 'swot_responses') {
            responses.push(first);
          }
          return { data: first, error: null };
        }
        if (pendingUpdate && table === 'swot_campaigns') {
          const rows = execSelect();
          if (!rows[0]) return { data: null, error: null };
          const updated = { ...rows[0], ...pendingUpdate };
          campaigns.set(updated.id, updated);
          return { data: updated, error: null };
        }
        if (pendingDelete && table === 'swot_participations') {
          for (let i = participations.length - 1; i >= 0; i -= 1) {
            if (applyFilters([participations[i]], filters).length > 0) {
              participations.splice(i, 1);
            }
          }
          return { data: [], error: null };
        }
        return null;
      };

      const builder: any = {
        select: (cols = '*') => {
          selectedCols = String(cols);
          selectLogs.push({ table, cols: selectedCols });
          return builder;
        },
        eq: (col: string, val: any) => {
          filters.push({ op: 'eq', col, val });
          return builder;
        },
        is: (col: string, val: any) => {
          filters.push({ op: 'is', col, val });
          return builder;
        },
        in: (col: string, val: any) => {
          filters.push({ op: 'in', col, val });
          return builder;
        },
        ilike: (col: string, val: any) => {
          filters.push({ op: 'ilike', col, val });
          return builder;
        },
        order: () => builder,
        limit: () => builder,
        insert: (rows: any[]) => {
          pendingInsert = rows;
          return builder;
        },
        update: (patch: Record<string, any>) => {
          pendingUpdate = patch;
          return builder;
        },
        delete: () => {
          pendingDelete = true;
          return builder;
        },
        upsert: async (rows: any[]) => {
          if (table === 'swot_participations') {
            for (const row of rows) {
              const exists = participations.some(
                (p) => p.campaign_id === row.campaign_id && p.user_id === row.user_id
              );
              if (!exists) participations.push(row);
            }
          }
          return { data: rows, error: null };
        },
        maybeSingle: async () => {
          const mut = execMutationIfPending();
          if (mut) {
            return { data: Array.isArray(mut.data) ? mut.data[0] || null : mut.data, error: mut.error };
          }
          if (hasMissingCoachingSelectError()) {
            return { data: null, error: missingCoachingErr() };
          }
          const rows = execSelect();
          return { data: rows[0] || null, error: null };
        },
        single: async () => {
          const mut = execMutationIfPending();
          if (mut) {
            if (!mut.data && !mut.error) return { data: null, error: { message: 'Not found' } };
            return { data: Array.isArray(mut.data) ? mut.data[0] || null : mut.data, error: mut.error };
          }
          if (hasMissingCoachingSelectError()) {
            return { data: null, error: missingCoachingErr() };
          }
          const rows = execSelect();
          return { data: rows[0] || null, error: null };
        },
        then: (resolve: any) => {
          const mut = execMutationIfPending();
          if (mut) {
            return Promise.resolve(mut).then(resolve);
          }
          if (hasMissingCoachingSelectError()) {
            return Promise.resolve({ data: null, error: missingCoachingErr() }).then(resolve);
          }
          const rows = execSelect();
          if (table === 'users' || table === 'homeroom_assignments') {
            return Promise.resolve({ data: rows, count: rows.length, error: null }).then(resolve);
          }
          return Promise.resolve({ data: rows, error: null }).then(resolve);
        },
      };

      return builder;
    },
  };

  return {
    client,
    tokenAdmin,
    tokenKepsek,
    tokenGuru1,
    tokenGuru2,
    addUser: (u: any) => {
      users.set(u.id, u);
    },
    getRawResponses: () => responses,
    getRawParticipations: () => participations,
    getSelectLogs: () => selectLogs,
    setForceNextResponseInsertError: (flag: boolean) => {
      forceNextResponseInsertError = flag;
    },
    setSimulateMissingCoachingColumn: (flag: boolean) => {
      simulateMissingCoachingColumn = flag;
    },
  };
}

export async function runTeacherSwotTestSuite(): Promise<TestSuiteResult> {
  const results: TestResultItem[] = [];
  const assert = (cond: boolean, name: string, details?: string) => {
    results.push({
      testName: name,
      status: cond ? 'PASS' : 'FAIL',
      details,
    });
  };

  const originalFetch = globalThis.fetch;
  const prevProvider = ProviderFactory.getProvider();
  const prevUser = useAuthStore.getState().user;
  const prevToken = useAuthStore.getState().token;
  const prevIsAuth = useAuthStore.getState().isAuthenticated;

  try {
    // ── 1. Server Proxy Zero-Anon, RBAC, Anonymity Separation, Anti-Spoofing, & Anti-Double-Submit ──
    const fakeDb = makeFakeSwotSupabase();
    setServerSupabaseClient(fakeDb.client);

    const unauthList = createMockReqRes({
      method: 'GET',
      query: { action: 'swot_campaigns_list' },
    });
    await teachingSchedulesHandler(unauthList.req, unauthList.res);
    assert(
      unauthList.res.getStatus() === 401,
      'SWOT 01. Zero-Anon Security: Unauthenticated GET swot_campaigns_list rejected with 401'
    );

    const guruCreateCamp = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru1}` },
      query: { action: 'swot_save_campaign' },
      body: { title: 'Survei Ilegal Guru', startDate: '2026-12-23' },
    });
    await teachingSchedulesHandler(guruCreateCamp.req, guruCreateCamp.res);
    const kepsekCreateCamp = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenKepsek}` },
      query: { action: 'swot_save_campaign' },
      body: { title: 'Survei Kepsek', startDate: '2026-12-23' },
    });
    await teachingSchedulesHandler(kepsekCreateCamp.req, kepsekCreateCamp.res);
    assert(
      guruCreateCamp.res.getStatus() === 403 && kepsekCreateCamp.res.getStatus() === 403,
      'SWOT 02. RBAC Campaign: Only ADMIN allowed; GURU and KEPSEK blocked from creating SWOT cycle (403)'
    );

    const adminCreateCamp = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenAdmin}` },
      query: { action: 'swot_save_campaign' },
      body: {
        title: 'Evaluasi SWOT Semester Ganjil 2026/2027',
        description: 'Pemetaan sekolah oleh seluruh guru',
        identityPolicy: 'CHOICE',
        status: 'ACTIVE',
        startDate: '2026-12-23',
      },
    });
    await teachingSchedulesHandler(adminCreateCamp.req, adminCreateCamp.res);
    const createdCampaignId = adminCreateCamp.res.getData()?.data?.id;
    assert(
      adminCreateCamp.res.getStatus() === 201 && Boolean(createdCampaignId),
      'SWOT 03. ADMIN creates ACTIVE SWOT survey cycle with CHOICE identity policy'
    );

    // Guru 1 submits ANONYMOUS response
    const guru1AnonSubmit = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru1}` },
      query: { action: 'swot_submit_response' },
      body: {
        campaignId: createdCampaignId,
        identityChoice: 'ANONYMOUS',
        respondentUnit: 'SMP',
        topicTags: ['Sarpras & Ruang Kelas'],
        ratings: { curriculum: 4, facilities: 3, management: 4, workClimate: 5 },
        strengths: 'Guru sangat kompak dalam pembelajaran pagi.',
        weaknesses: 'Proyektor lantai 2 perlu servis rutin.',
        opportunities: 'Pelatihan AI pembelajaran untuk guru.',
        threats: 'Gangguan gawai siswa di rumah.',
      },
    });
    await teachingSchedulesHandler(guru1AnonSubmit.req, guru1AnonSubmit.res);
    const rawAnon = fakeDb.getRawResponses()[0];

    // Guru 1 tries submitting a second time -> 409 ALREADY_SUBMITTED
    const guru1Duplicate = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru1}` },
      query: { action: 'swot_submit_response' },
      body: {
        campaignId: createdCampaignId,
        identityChoice: 'ANONYMOUS',
        respondentUnit: 'SMP',
        strengths: 'Kirim ulang kedua kali',
      },
    });
    await teachingSchedulesHandler(guru1Duplicate.req, guru1Duplicate.res);

    assert(
      guru1AnonSubmit.res.getStatus() === 201 &&
        rawAnon?.respondent_user_id === null &&
        rawAnon?.respondent_name === 'Guru (Anonim)' &&
        guru1Duplicate.res.getStatus() === 409 &&
        guru1Duplicate.res.getData()?.errorCode === 'ALREADY_SUBMITTED',
      'SWOT 04. Unlinkable Anonymity & Single-Submission: Anonim scrubs user_id=null & blocks duplicate with 409'
    );

    // Guru 2 tries spoofing Guru 1 userId in NAMED dropdown mode -> 403 AUTH_FORBIDDEN
    const guru2SpoofSubmit = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru2}` },
      query: { action: 'swot_submit_response' },
      body: {
        campaignId: createdCampaignId,
        identityChoice: 'NAMED',
        selectedUserId: 'usr_swot_guru_1',
        respondentUnit: 'SMA',
        strengths: 'Test spoof identitas rekan',
      },
    });
    await teachingSchedulesHandler(guru2SpoofSubmit.req, guru2SpoofSubmit.res);

    // Guru 2 submits valid NAMED response under own account
    const guru2NamedSubmit = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru2}` },
      query: { action: 'swot_submit_response' },
      body: {
        campaignId: createdCampaignId,
        identityChoice: 'NAMED',
        selectedUserId: 'usr_swot_guru_2',
        respondentUnit: 'SMA',
        topicTags: ['KBM & Kurikulum'],
        ratings: { curriculum: 5, facilities: 4, management: 4, workClimate: 5 },
        strengths: 'Koordinasi rumpun mapel berjalan tertib.',
        weaknesses: 'Beban administrasi akhir semester cukup padat.',
        opportunities: 'Kolaborasi wali kelas & orang tua lewat aplikasi.',
        threats: 'Hujan lebat mengganggu kedatangan pagi siswa.',
      },
    });
    await teachingSchedulesHandler(guru2NamedSubmit.req, guru2NamedSubmit.res);

    assert(
      guru2SpoofSubmit.res.getStatus() === 403 &&
        guru2NamedSubmit.res.getStatus() === 201 &&
        guru2NamedSubmit.res.getData()?.data?.respondentName === 'Siti Guru SMA',
      'SWOT 05. Named Dropdown Anti-Spoof: Blocks cross-user spoof (403) and saves verified dropdown name'
    );

    // GURU reads aggregated stats + IFAS/EFAS cleanly with individual responses withheld;
    // KEPSEK receives full individual responses + stats.
    const guru1ReadDetail = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru1}` },
      query: { action: 'swot_campaign_detail', id: createdCampaignId },
    });
    await teachingSchedulesHandler(guru1ReadDetail.req, guru1ReadDetail.res);
    const guruDetailData = guru1ReadDetail.res.getData()?.data;

    const kepsekReadDetail = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${fakeDb.tokenKepsek}` },
      query: { action: 'swot_campaign_detail', id: createdCampaignId },
    });
    await teachingSchedulesHandler(kepsekReadDetail.req, kepsekReadDetail.res);
    const detailData = kepsekReadDetail.res.getData()?.data;

    assert(
      guru1ReadDetail.res.getStatus() === 200 &&
        guruDetailData?.stats?.totalResponses === 2 &&
        guruDetailData?.stats?.ifasEfas?.internalWeightTotal === 1 &&
        guruDetailData?.responsesRestricted === true &&
        Array.isArray(guruDetailData?.responses) &&
        guruDetailData.responses.length === 0 &&
        guruDetailData?.campaign?.hasSubmitted === true &&
        kepsekReadDetail.res.getStatus() === 200 &&
        detailData?.responsesRestricted === false &&
        detailData?.responses?.length === 2,
      'SWOT 06. Role Privacy Separation: GURU reads aggregated stats/IFAS-EFAS only (responses=[]), KEPSEK reads full individual inputs'
    );

    // ── 2. AI SWOT Synthesis (/api/ai messages contract, auth header, aggregated prompt, & fallback) ──
    const prevWindow = (globalThis as any).window;
    const memStorage = new Map<string, string>();
    if (typeof (globalThis as any).window === 'undefined' || !(globalThis as any).window.localStorage) {
      (globalThis as any).window = {
        localStorage: {
          getItem: (k: string) => (memStorage.has(k) ? memStorage.get(k)! : null),
          setItem: (k: string, v: string) => {
            memStorage.set(k, v);
          },
          removeItem: (k: string) => {
            memStorage.delete(k);
          },
        },
      };
    }

    let capturedAiRequestBody: any = null;
    let capturedAuthHeader: string | null = null;
    (globalThis as any).fetch = async (_url: string, init: RequestInit) => {
      capturedAiRequestBody = JSON.parse(String(init?.body || '{}'));
      const hdrs = (init?.headers || {}) as Record<string, string>;
      capturedAuthHeader = hdrs['Authorization'] || hdrs['authorization'] || null;
      return new Response(
        JSON.stringify({
          text: `<think>Analisis 2 masukan guru</think>\n\`\`\`json\n${JSON.stringify({
            executiveInsight: 'Kekompakan guru kuat, perlu perbaikan Wi-Fi/proyektor lantai 2.',
            topThemes: ['Sarpras & Ruang Kelas', 'KBM & Kurikulum'],
            strengths: ['Kekompakan guru dan koordinasi mapel tertib'],
            weaknesses: ['Proyektor lantai 2 dan administrasi akhir semester'],
            opportunities: ['Pelatihan AI ajar dan kolaborasi orang tua'],
            threats: ['Gangguan gawai dan cuaca pagi'],
            strategies: {
              so: ['Gunakan kekompakan guru untuk pelatihan AI ajar bersama'],
              wo: ['Jadwalkan servis proyektor dan sederhanakan template laporan'],
              st: ['Sinergikan wali kelas mengedukasi orang tua terkait gawai'],
              wt: ['Siapkan cadangan media luring saat proyektor atau cuaca terkendala'],
            },
          })}\n\`\`\``,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const aiRes = await TeacherSwotAIService.synthesizeCampaign({
      campaignTitle: 'Evaluasi SWOT',
      responses: detailData.responses,
      stats: detailData.stats,
      token: fakeDb.tokenKepsek,
    });

    (globalThis as any).fetch = async () =>
      new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    const aiFailRes = await TeacherSwotAIService.synthesizeCampaign({
      campaignTitle: 'Evaluasi SWOT',
      responses: detailData.responses,
      stats: detailData.stats,
      token: fakeDb.tokenKepsek,
    });
    const localMatrix = buildDeterministicSwotMatrix(
      'Evaluasi SWOT',
      detailData.responses,
      detailData.stats
    );

    const promptText = String(capturedAiRequestBody?.messages?.[1]?.content || '');
    assert(
      Array.isArray(capturedAiRequestBody?.messages) &&
        capturedAiRequestBody.messages.length === 2 &&
        capturedAuthHeader === `Bearer ${fakeDb.tokenKepsek}` &&
        promptText.includes('ifasEfas') &&
        promptText.length < 6000 &&
        aiRes.source === 'AI_GROQ' &&
        aiRes.matrix.strategies.so.length > 0 &&
        aiFailRes.source === 'LOCAL_DETERMINISTIC' &&
        aiFailRes.fallbackReason === 'UNAUTHENTICATED' &&
        localMatrix.strategies.wt.length > 0,
      'SWOT 07. AI /api/ai Contract & Honest Fallback: Sends {messages}, Bearer token, aggregated IFAS/EFAS prompt (<6k), & handles 401 fallback'
    );

    // Local draft autosave & MockProvider flow + A4 XSS Print check
    saveSwotLocalDraft('usr_swot_guru_1', {
      campaignId: createdCampaignId,
      identityChoice: 'ANONYMOUS',
      selectedUserId: 'usr_swot_guru_1',
      respondentUnit: 'SMP',
      topicTags: ['KBM & Kurikulum'],
      ratings: { curriculum: 5 },
      strengths: 'Draf kekuatan tersimpan',
      weaknesses: '',
      opportunities: '',
      threats: '',
      suggestion: '',
      updatedAtIso: new Date().toISOString(),
    });
    const loadedDraft = loadSwotLocalDraft('usr_swot_guru_1', createdCampaignId);
    clearSwotLocalDraft('usr_swot_guru_1', createdCampaignId);
    const clearedDraft = loadSwotLocalDraft('usr_swot_guru_1', createdCampaignId);

    const mockProv = new MockProvider();
    ProviderFactory.setProvider(mockProv);
    useAuthStore.setState({
      user: {
        id: `usr_swot_mock_${crypto.randomBytes(2).toString('hex')}`,
        nip: '199001',
        full_name: 'Guru Uji SWOT',
        role: 'GURU',
        position: 'Guru IPA SMP',
        phone_number: '0812345',
        avatar_url: null,
        is_active: true,
        created_at: new Date().toISOString(),
      },
      token: 'mock_token',
      isAuthenticated: true,
    });

    const mockList = await TeacherSwotRepository.getCampaigns();
    const submittedMock = await TeacherSwotRepository.submitResponse({
      campaignId: mockList[0].id,
      identityChoice: 'ANONYMOUS',
      respondentUnit: 'SMP',
      topicTags: ['KBM & Kurikulum'],
      ratings: { curriculum: 5, facilities: 4 },
      strengths: 'Kekuatan uji <script>alert("xss")</script>',
      weaknesses: 'Kelemahan uji',
      opportunities: 'Peluang uji',
      threats: 'Ancaman uji',
      suggestion: 'Saran uji <script>alert("saran-xss")</script>',
    });
    const mockDetail = await TeacherSwotRepository.getCampaignDetail(mockList[0].id);

    useAuthStore.setState({
      user: {
        id: 'usr_swot_mock_kepsek',
        nip: '197901',
        full_name: 'Kepala Sekolah Mock',
        role: 'KEPSEK',
        position: 'Kepala Sekolah',
        phone_number: '081239',
        avatar_url: null,
        is_active: true,
        created_at: new Date().toISOString(),
      },
      token: 'mock_token',
      isAuthenticated: true,
    });
    const kepsekMockDetail = await TeacherSwotRepository.getCampaignDetail(mockList[0].id);
    const printHtml = kepsekMockDetail ? buildTeacherSwotPrintHtml(kepsekMockDetail) : '';

    if (!prevWindow) {
      delete (globalThis as any).window;
    }

    assert(
      loadedDraft?.strengths === 'Draf kekuatan tersimpan' &&
        clearedDraft === null &&
        mockList.length >= 1 &&
        submittedMock.respondentName === 'Guru (Anonim)' &&
        mockDetail?.responsesRestricted === true &&
        Array.isArray(mockDetail?.responses) &&
        mockDetail.responses.length === 0 &&
        kepsekMockDetail?.responsesRestricted === false &&
        printHtml.includes('SMP TERPADU AL-ITTIHADIYAH') &&
        printHtml.includes('break-inside: avoid') &&
        !printHtml.includes('<script>alert') &&
        printHtml.includes('&lt;script&gt;alert'),
      'SWOT 08. Draft Autosave, MockProvider & A4 Print: Local draft roundtrip, repository CRUD, and XSS-safe Kop Surat PDF HTML'
    );

    // ── 3. IFAS/EFAS Normalization (1.00), Cartesian Quadrants I-IV & NaN Guard ──
    const emptyCalc = computeSwotIfasEfasMetrics([]);
    const q1 = computeSwotFromFactorSeeds({
      ifasSeeds: [
        { id: 's1', group: 'STRENGTH', label: 'S1', rawWeight: 3, rating: 4.5, mentionCount: 3 },
        { id: 'w1', group: 'WEAKNESS', label: 'W1', rawWeight: 1, rating: 2.0, mentionCount: 1 },
      ],
      efasSeeds: [
        { id: 'o1', group: 'OPPORTUNITY', label: 'O1', rawWeight: 2, rating: 4.5, mentionCount: 2 },
        { id: 't1', group: 'THREAT', label: 'T1', rawWeight: 1, rating: 2.0, mentionCount: 1 },
      ],
    });
    const q2 = computeSwotFromFactorSeeds({
      ifasSeeds: [
        { id: 's1', group: 'STRENGTH', label: 'S1', rawWeight: 1, rating: 2.0, mentionCount: 1 },
        { id: 'w1', group: 'WEAKNESS', label: 'W1', rawWeight: 3, rating: 4.5, mentionCount: 3 },
      ],
      efasSeeds: [
        { id: 'o1', group: 'OPPORTUNITY', label: 'O1', rawWeight: 3, rating: 4.5, mentionCount: 3 },
        { id: 't1', group: 'THREAT', label: 'T1', rawWeight: 1, rating: 2.0, mentionCount: 1 },
      ],
    });
    const q3 = computeSwotFromFactorSeeds({
      ifasSeeds: [
        { id: 'w1', group: 'WEAKNESS', label: 'W1', rawWeight: 1, rating: 4.5, mentionCount: 2 },
      ],
      efasSeeds: [
        { id: 't1', group: 'THREAT', label: 'T1', rawWeight: 1, rating: 4.5, mentionCount: 2 },
      ],
    });
    const q4 = computeSwotFromFactorSeeds({
      ifasSeeds: [
        { id: 's1', group: 'STRENGTH', label: 'S1', rawWeight: 1, rating: 4.5, mentionCount: 2 },
      ],
      efasSeeds: [
        { id: 't1', group: 'THREAT', label: 'T1', rawWeight: 1, rating: 4.5, mentionCount: 2 },
      ],
    });
    assert(
      emptyCalc.quadrant === 'NEUTRAL' &&
        !Number.isNaN(emptyCalc.xAxis) &&
        !Number.isNaN(emptyCalc.yAxis) &&
        Math.abs(q1.internalWeightTotal - 1) < 1e-6 &&
        Math.abs(q1.externalWeightTotal - 1) < 1e-6 &&
        q1.quadrant === 'I' &&
        q2.quadrant === 'II' &&
        q3.quadrant === 'III' &&
        q4.quadrant === 'IV',
      'SWOT 09. IFAS/EFAS & Cartesian Quadrants: Weights normalize to 1.00, X=S-W / Y=O-T map Quadrants I-IV, zero NaN on empty/partial sets'
    );

    // ── 4. Server Hardening: AI Matrix RBAC (403 GURU / 200 KEPSEK / 404), Rollback, WIB EndDate, TargetAudience & Egress ──
    const guruSaveAi = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru1}` },
      query: { action: 'swot_save_ai_matrix' },
      body: { campaignId: createdCampaignId, aiMatrix: aiRes.matrix },
    });
    await teachingSchedulesHandler(guruSaveAi.req, guruSaveAi.res);

    const kepsekSaveAi = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenKepsek}` },
      query: { action: 'swot_save_ai_matrix' },
      body: { campaignId: createdCampaignId, aiMatrix: aiRes.matrix },
    });
    await teachingSchedulesHandler(kepsekSaveAi.req, kepsekSaveAi.res);

    const missingSaveAi = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenAdmin}` },
      query: { action: 'swot_save_ai_matrix' },
      body: { campaignId: 'cmp_does_not_exist', aiMatrix: aiRes.matrix },
    });
    await teachingSchedulesHandler(missingSaveAi.req, missingSaveAi.res);

    // Expired campaign endDate in WIB rejected 403 CAMPAIGN_EXPIRED
    const expiredCampaignCreate = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenAdmin}` },
      query: { action: 'swot_save_campaign' },
      body: {
        title: 'Survei Kedaluwarsa',
        status: 'ACTIVE',
        startDate: '2020-01-01',
        endDate: '2020-01-10',
      },
    });
    await teachingSchedulesHandler(expiredCampaignCreate.req, expiredCampaignCreate.res);
    const expiredCmpId = expiredCampaignCreate.res.getData()?.data?.id;
    const submitExpired = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru1}` },
      query: { action: 'swot_submit_response' },
      body: { campaignId: expiredCmpId, identityChoice: 'ANONYMOUS', strengths: 'Uji kadaluarsa' },
    });
    await teachingSchedulesHandler(submitExpired.req, submitExpired.res);

    // Target audience GURU_SMP blocks GURU_SMA, allows GURU_SMP; rollback restores participation when insert fails
    const smpCampaignCreate = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenAdmin}` },
      query: { action: 'swot_save_campaign' },
      body: {
        title: 'Survei Khusus SMP',
        targetAudience: 'GURU_SMP',
        status: 'ACTIVE',
        startDate: '2026-12-23',
      },
    });
    await teachingSchedulesHandler(smpCampaignCreate.req, smpCampaignCreate.res);
    const smpCmpId = smpCampaignCreate.res.getData()?.data?.id;

    const smaBlockedOnSmp = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru2}` },
      query: { action: 'swot_submit_response' },
      body: { campaignId: smpCmpId, identityChoice: 'ANONYMOUS', strengths: 'Guru SMA mencoba isi SMP' },
    });
    await teachingSchedulesHandler(smaBlockedOnSmp.req, smaBlockedOnSmp.res);

    // Trigger simulated failure on swot_responses insert -> participation lock rolls back -> second submit succeeds!
    fakeDb.setForceNextResponseInsertError(true);
    const rollbackFailAttempt = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru1}` },
      query: { action: 'swot_submit_response' },
      body: { campaignId: smpCmpId, identityChoice: 'ANONYMOUS', strengths: 'Percobaan gagal pertama' },
    });
    await teachingSchedulesHandler(rollbackFailAttempt.req, rollbackFailAttempt.res);

    const retryAfterRollback = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru1}` },
      query: { action: 'swot_submit_response' },
      body: { campaignId: smpCmpId, identityChoice: 'ANONYMOUS', strengths: 'Berhasil setelah rollback' },
    });
    await teachingSchedulesHandler(retryAfterRollback.req, retryAfterRollback.res);

    // Check list projection avoids fetching full ai_matrix JSONB column
    const beforeListLogsCount = fakeDb.getSelectLogs().length;
    const listCheck = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru1}` },
      query: { action: 'swot_campaigns_list' },
    });
    await teachingSchedulesHandler(listCheck.req, listCheck.res);
    const campaignSelectLog = fakeDb
      .getSelectLogs()
      .slice(beforeListLogsCount)
      .find((l) => l.table === 'swot_campaigns');

    assert(
      guruSaveAi.res.getStatus() === 403 &&
        kepsekSaveAi.res.getStatus() === 200 &&
        missingSaveAi.res.getStatus() === 404 &&
        submitExpired.res.getStatus() === 403 &&
        submitExpired.res.getData()?.errorCode === 'CAMPAIGN_EXPIRED' &&
        smaBlockedOnSmp.res.getStatus() === 403 &&
        smaBlockedOnSmp.res.getData()?.errorCode === 'TARGET_AUDIENCE_MISMATCH' &&
        rollbackFailAttempt.res.getStatus() === 400 &&
        retryAfterRollback.res.getStatus() === 201 &&
        Boolean(campaignSelectLog) &&
        !campaignSelectLog!.cols.split(',').map((s) => s.trim()).includes('ai_matrix'),
      'SWOT 10. Server Hardening & Egress: AI Matrix RBAC (403/200/404), WIB expiry, target_audience, atomic rollback & lean list query'
    );

    // ── 5. Gelombang 2: Official A4 Print (IFAS/EFAS, Cartesian X/Y, Principal NPP, QR, XSS Suggestion) & 0 Unicode Emoji ──
    const richPrintHtml = kepsekMockDetail
      ? buildTeacherSwotPrintHtml(kepsekMockDetail, {
          teachers: [
            {
              id: 'usr_kepsek_real',
              nip: '197504122005011002',
              full_name: 'H. Ahmad Kepala Sekolah, M.Pd.',
              role: 'KEPSEK',
              position: 'Kepala Sekolah',
              phone_number: '08123',
              avatar_url: null,
              is_active: true,
              created_at: new Date().toISOString(),
            },
          ],
          printDate: '2026-12-23',
          qrPayload: {
            docNo: 'SWOT-202612-UJI001',
            verifyUrl: 'https://smart-absensi-guru-eight.vercel.app/verify-document?no=SWOT-202612-UJI001',
            qrDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
          },
        })
      : '';

    assert(
      richPrintHtml.includes('Perhitungan IFAS, EFAS') &&
        richPrintHtml.includes('Posisi Kuadran Kartesius') &&
        richPrintHtml.includes('H. Ahmad Kepala Sekolah, M.Pd.') &&
        richPrintHtml.includes('NPP. 197504122005011002') &&
        richPrintHtml.includes('23 Desember 2026') &&
        richPrintHtml.includes('SWOT-202612-UJI001') &&
        richPrintHtml.includes('display: table-header-group') &&
        !richPrintHtml.includes('<script>alert("saran-xss")') &&
        richPrintHtml.includes('&lt;script&gt;alert(&quot;saran-xss&quot;)'),
      'SWOT 11. Official A4 Print HTML: Renders IFAS/EFAS, Cartesian X/Y, Principal NPP, WIB print date, QR block & XSS-escaped suggestions'
    );

    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    const swotUiFiles = [
      'src/features/swot/components/TeacherSwotView.tsx',
      'src/features/swot/components/TeacherSwotFormModal.tsx',
      'src/features/swot/components/TeacherSwotResultsView.tsx',
      'src/features/swot/components/TeacherSwotCampaignFormModal.tsx',
      'src/utils/teacher-swot-print.utils.ts',
    ];
    let emojiViolations = 0;
    for (const relPath of swotUiFiles) {
      const content = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
      if (emojiRegex.test(content)) emojiViolations += 1;
    }
    const adminPageContent = fs.readFileSync(
      path.resolve(process.cwd(), 'src/features/admin/pages/AdminDashboardPage.tsx'),
      'utf8'
    );
    const adminSwotLine =
      adminPageContent.split(/\r?\n/).find((l) => l.includes("id: 'SWOT_SURVEY'")) || '';
    const adminSwotHasEmoji = emojiRegex.test(adminSwotLine);

    assert(
      emojiViolations === 0 && !adminSwotHasEmoji && adminSwotLine.includes('SagaSwotQuadrantIcon'),
      'SWOT 12. Visual Compliance: Zero Unicode emojis across SWOT UI components & Admin SWOT menu uses SagaSwotQuadrantIcon'
    );

    // ── 6. Step-by-Step Wizard & Leadership-Only Coaching Feedback (Validation, Isolation & Schema Resilience) ──
    const unauthDir = createMockReqRes({
      method: 'GET',
      query: { action: 'swot_teacher_directory' },
    });
    await teachingSchedulesHandler(unauthDir.req, unauthDir.res);

    const guruDir = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru1}` },
      query: { action: 'swot_teacher_directory' },
    });
    await teachingSchedulesHandler(guruDir.req, guruDir.res);
    const dirList: Array<{ id: string; fullName: string }> = guruDir.res.getData()?.data || [];

    // Create dedicated coaching-test campaign
    const coachCampReq = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenAdmin}` },
      query: { action: 'swot_save_campaign' },
      body: {
        title: 'Survei SWOT Uji Catatan Pembinaan',
        academicYear: '2026/2027',
        semester: 'Ganjil',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        status: 'ACTIVE',
      },
    });
    await teachingSchedulesHandler(coachCampReq.req, coachCampReq.res);
    const coachCampId = coachCampReq.res.getData()?.data?.id || '';

    // Unbalanced coaching feedback (missing constructiveSuggestion) must be rejected with 400
    const badCoachingSubmit = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru1}` },
      query: { action: 'swot_submit_response' },
      body: {
        campaignId: coachCampId,
        isAnonymous: true,
        respondentUnit: 'SMP',
        strengths: 'Koordinasi MGMP berjalan teratur dan saling membantu.',
        coachingFeedback: {
          targetTeacherId: 'usr_swot_guru_2',
          strengthsToKeep: 'Sangat telaten mendampingi siswa saat praktikum.',
          constructiveSuggestion: '',
        },
      },
    });
    await teachingSchedulesHandler(badCoachingSubmit.req, badCoachingSubmit.res);

    const COACHING_SECRET_KEEP = 'RAHASIA_PEMBINAAN_HAL_BAIK_9912';
    const COACHING_SECRET_SUGGEST = 'RAHASIA_PEMBINAAN_SARAN_8831';

    const validCoachingSubmit = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru1}` },
      query: { action: 'swot_submit_response' },
      body: {
        campaignId: coachCampId,
        isAnonymous: true,
        respondentUnit: 'SMP',
        ratings: { management: 4, facilities: 4, curriculum: 5, workClimate: 4 },
        strengths: 'Budaya kolaborasi guru berjalan sangat kondusif.',
        weaknesses: 'Jadwal ruang laboratorium masih sering bentrok.',
        opportunities: 'Potensi pelatihan literasi digital gratis dari dinas.',
        threats: 'Perubahan format asesmen daerah berlangsung cepat.',
        coachingFeedback: {
          targetTeacherId: 'usr_swot_guru_2',
          strengthsToKeep: `${COACHING_SECRET_KEEP} - Sangat disiplin mengajar tepat waktu.`,
          constructiveSuggestion: `${COACHING_SECRET_SUGGEST} - Mohon koordinasi jadwal lab H-1.`,
        },
      },
    });
    await teachingSchedulesHandler(validCoachingSubmit.req, validCoachingSubmit.res);

    // GURU detail view MUST NOT receive coachingFeedback or responses
    const guruCoachDetail = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru1}` },
      query: { action: 'swot_campaign_detail', campaignId: coachCampId },
    });
    await teachingSchedulesHandler(guruCoachDetail.req, guruCoachDetail.res);
    const guruCoachRawJson = JSON.stringify(guruCoachDetail.res.getData() || {});

    // KEPSEK detail view receives coachingFeedback with resolved teacher name
    const kepsekCoachDetail = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${fakeDb.tokenKepsek}` },
      query: { action: 'swot_campaign_detail', campaignId: coachCampId },
    });
    await teachingSchedulesHandler(kepsekCoachDetail.req, kepsekCoachDetail.res);
    const kepsekCoachDetailData = kepsekCoachDetail.res.getData()?.data;
    const savedCoachNote = kepsekCoachDetailData?.responses?.[0]?.coachingFeedback;

    // Verify strict isolation: IFAS/EFAS unchanged, /api/ai prompt excludes coaching, A4 print HTML excludes coaching
    const responsesWithCoaching = kepsekCoachDetailData?.responses || [];
    const responsesWithoutCoaching = responsesWithCoaching.map((r: any) => ({
      ...r,
      coachingFeedback: undefined,
    }));
    const statsWithCoaching = buildSwotAggregateStats(responsesWithCoaching);
    const statsWithoutCoaching = buildSwotAggregateStats(responsesWithoutCoaching);
    const aiPromptWithCoaching = buildAggregatedSwotAiPrompt({
      campaignTitle: kepsekCoachDetailData?.campaign?.title || 'Uji SWOT',
      responses: responsesWithCoaching,
      stats: statsWithCoaching,
    });
    const printHtmlWithCoaching = kepsekCoachDetailData
      ? buildTeacherSwotPrintHtml(kepsekCoachDetailData, { printDate: '2026-12-23' })
      : '';

    assert(
      unauthDir.res.getStatus() === 401 &&
        guruDir.res.getStatus() === 200 &&
        dirList.some((u) => u.id === 'usr_swot_guru_2' && u.fullName === 'Siti Guru SMA') &&
        badCoachingSubmit.res.getStatus() === 400 &&
        validCoachingSubmit.res.getStatus() === 201 &&
        !validCoachingSubmit.res.getData()?.data?.coachingFeedback &&
        !guruCoachRawJson.includes(COACHING_SECRET_KEEP) &&
        !guruCoachRawJson.includes(COACHING_SECRET_SUGGEST) &&
        savedCoachNote?.targetTeacherName === 'Siti Guru SMA' &&
        savedCoachNote?.strengthsToKeep?.includes(COACHING_SECRET_KEEP) &&
        savedCoachNote?.constructiveSuggestion?.includes(COACHING_SECRET_SUGGEST) &&
        statsWithCoaching.ifasEfas.xAxis === statsWithoutCoaching.ifasEfas.xAxis &&
        statsWithCoaching.ifasEfas.yAxis === statsWithoutCoaching.ifasEfas.yAxis &&
        !aiPromptWithCoaching.includes(COACHING_SECRET_KEEP) &&
        !aiPromptWithCoaching.includes(COACHING_SECRET_SUGGEST) &&
        !printHtmlWithCoaching.includes(COACHING_SECRET_KEEP) &&
        !printHtmlWithCoaching.includes(COACHING_SECRET_SUGGEST),
      'SWOT 13. Leadership-Only Coaching Feedback: Directory auth, balanced validation, GURU strip, and strict isolation from IFAS/EFAS, /api/ai & PDF print'
    );

    // Schema resilience when sql/86C has NOT been executed yet (PGRST204 on coaching_feedback)
    fakeDb.setSimulateMissingCoachingColumn(true);
    const schemaResilientSubmit = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru2}` },
      query: { action: 'swot_submit_response' },
      body: {
        campaignId: coachCampId,
        isAnonymous: false,
        respondentUnit: 'SMA',
        ratings: { management: 5, facilities: 4, curriculum: 4, workClimate: 5 },
        strengths: 'Lingkungan belajar siswa SMA tertib dan aktif.',
        coachingFeedback: {
          targetTeacherId: 'usr_swot_guru_1',
          strengthsToKeep: 'Komunikasi sangat ramah kepada wali murid.',
          constructiveSuggestion: 'Mohon catatan kehadiran dibagikan lebih awal.',
        },
      },
    });
    await teachingSchedulesHandler(schemaResilientSubmit.req, schemaResilientSubmit.res);

    const schemaResilientDetail = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${fakeDb.tokenKepsek}` },
      query: { action: 'swot_campaign_detail', campaignId: coachCampId },
    });
    await teachingSchedulesHandler(schemaResilientDetail.req, schemaResilientDetail.res);
    fakeDb.setSimulateMissingCoachingColumn(false);

    // Wizard 4-step autosave draft roundtrip including currentStep & coaching fields + MockProvider coaching isolation
    const wizardDraftKey = { userId: 'usr_wizard_1', campaignId: 'cmp_wizard_1' };
    saveSwotLocalDraft(wizardDraftKey.userId, {
      campaignId: wizardDraftKey.campaignId,
      currentStep: 4,
      identityChoice: 'ANONYMOUS',
      selectedUserId: '',
      respondentUnit: 'SMA',
      topicTags: ['Kurikulum & Pembelajaran'],
      ratings: { management: 4, curriculum: 5 },
      strengths: 'Pembelajaran berbasis proyek berjalan baik.',
      weaknesses: '',
      opportunities: '',
      threats: '',
      suggestion: '',
      coachingEnabled: true,
      coachingTargetTeacherId: 'usr_swot_guru_2',
      coachingStrengthsToKeep: 'Konsisten memberikan umpan balik cepat.',
      coachingConstructiveSuggestion: 'Perlu berbagi modul ajar di grup MGMP.',
      updatedAtIso: new Date().toISOString(),
    });
    const loadedWizardDraft = loadSwotLocalDraft(wizardDraftKey.userId, wizardDraftKey.campaignId);
    clearSwotLocalDraft(wizardDraftKey.userId, wizardDraftKey.campaignId);

    const mockProvider2 = new MockProvider();
    const mockUsers = await mockProvider2.getAllUsers('mock_tok_admin');
    const mockAdminUser = mockUsers.find((u) => u.role === 'ADMIN') || mockUsers[0];
    const mockKepsekUser = mockUsers.find((u) => u.role === 'KEPSEK') || mockAdminUser;
    const mockGuruUsers = mockUsers.filter((u) => u.role === 'GURU');
    const mockGuruA = mockGuruUsers[0] || mockUsers[0];
    const mockGuruB = mockGuruUsers[1] || mockGuruA;

    useAuthStore.setState({ user: mockAdminUser, token: 'mock_tok_admin', isAuthenticated: true });
    const mockCoachCampResult = await mockProvider2.saveSwotCampaign({
      title: 'Mock SWOT Uji Pembinaan',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      startDate: '2026-12-01',
      status: 'ACTIVE',
    });
    const mockCoachCampId =
      mockCoachCampResult && typeof mockCoachCampResult === 'object' ? mockCoachCampResult.id : '';

    useAuthStore.setState({ user: mockGuruA, token: 'mock_tok_guru', isAuthenticated: true });
    const mockDir = await mockProvider2.getSwotTeacherDirectory();
    let mockRejectedUnbalanced = false;
    try {
      await mockProvider2.submitSwotResponse({
        campaignId: mockCoachCampId,
        identityChoice: 'ANONYMOUS',
        respondentUnit: 'SMP',
        topicTags: ['Kurikulum & Pembelajaran'],
        strengths: 'Tim kurikulum solid.',
        weaknesses: '',
        opportunities: '',
        threats: '',
        coachingFeedback: {
          targetTeacherId: mockGuruB.id,
          strengthsToKeep: 'Bagus.',
          constructiveSuggestion: '',
        },
      });
    } catch {
      mockRejectedUnbalanced = true;
    }

    const mockSubmitted = await mockProvider2.submitSwotResponse({
      campaignId: mockCoachCampId,
      identityChoice: 'ANONYMOUS',
      respondentUnit: 'SMP',
      topicTags: ['Kurikulum & Pembelajaran'],
      strengths: 'Tim kurikulum solid.',
      weaknesses: '',
      opportunities: '',
      threats: '',
      coachingFeedback: {
        targetTeacherId: mockGuruB.id,
        strengthsToKeep: 'Selalu mendampingi siswa remedial dengan sabar.',
        constructiveSuggestion: 'Mohon arsip soal diunggah tepat waktu.',
      },
    });
    const mockGuruDetail = await mockProvider2.getSwotCampaignDetail(mockCoachCampId);
    useAuthStore.setState({ user: mockKepsekUser, token: 'mock_tok_kepsek', isAuthenticated: true });
    const mockKepsekDetail = await mockProvider2.getSwotCampaignDetail(mockCoachCampId);

    assert(
      schemaResilientSubmit.res.getStatus() === 201 &&
        schemaResilientSubmit.res.getData()?.coachingSchemaPending === true &&
        schemaResilientDetail.res.getStatus() === 200 &&
        loadedWizardDraft?.currentStep === 4 &&
        loadedWizardDraft?.coachingEnabled === true &&
        loadedWizardDraft?.coachingTargetTeacherId === 'usr_swot_guru_2' &&
        Boolean(mockCoachCampId) &&
        mockDir.length > 0 &&
        mockRejectedUnbalanced &&
        !mockSubmitted.coachingFeedback &&
        Boolean(mockGuruDetail) &&
        mockGuruDetail!.responses.length === 0 &&
        mockKepsekDetail?.responses[0]?.coachingFeedback?.targetTeacherId === mockGuruB.id,
      'SWOT 14. Schema Resilience, Wizard Draft & MockProvider: Handles missing coaching_feedback (PGRST204), preserves 4-step draft & enforces MockProvider isolation'
    );

    // 15. Wizard Anti-Auto-Submit Step Guard & Zero-Emoji Verification
    const baseTime = 1_798_000_000_000;
    const step3AutoBlock = evaluateSwotWizardSubmitGuard({
      currentStep: 3,
      totalSteps: SWOT_TOTAL_STEPS,
      explicitSubmitIntent: true,
      enteredFinalStepAtMs: baseTime,
      nowMs: baseTime + 1000,
    });
    const implicitStep4Block = evaluateSwotWizardSubmitGuard({
      currentStep: 4,
      totalSteps: SWOT_TOTAL_STEPS,
      explicitSubmitIntent: false,
      enteredFinalStepAtMs: baseTime,
      nowMs: baseTime + 1000,
    });
    const fastDoubleTapBlock = evaluateSwotWizardSubmitGuard({
      currentStep: 4,
      totalSteps: SWOT_TOTAL_STEPS,
      explicitSubmitIntent: true,
      enteredFinalStepAtMs: baseTime,
      nowMs: baseTime + 120,
      cooldownMs: SWOT_STEP_TRANSITION_COOLDOWN_MS,
    });
    const validFinalSubmit = evaluateSwotWizardSubmitGuard({
      currentStep: 4,
      totalSteps: SWOT_TOTAL_STEPS,
      explicitSubmitIntent: true,
      enteredFinalStepAtMs: baseTime,
      nowMs: baseTime + SWOT_STEP_TRANSITION_COOLDOWN_MS + 50,
      cooldownMs: SWOT_STEP_TRANSITION_COOLDOWN_MS,
    });

    const swotFormSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/features/swot/components/TeacherSwotFormModal.tsx'),
      'utf8'
    );
    const hasDistinctButtonKeys =
      swotFormSrc.includes('key="btn-next-step"') &&
      swotFormSrc.includes('key="btn-submit-swot"') &&
      swotFormSrc.includes('key="footer-step-final"') &&
      swotFormSrc.includes('e.preventDefault();') &&
      swotFormSrc.includes('e.stopPropagation();');

    const checkedUiFiles = [
      'src/features/swot/components/TeacherSwotFormModal.tsx',
      'src/features/dashboard/components/GuruDashboardHeader.tsx',
      'src/features/dashboard/components/GuruSurveyNotesTicker.tsx',
      'src/components/dashboard/SchoolWeatherStrip.tsx',
      'src/components/ui/AIAssistantDrawer.tsx',
      'src/features/dashboard/components/GuruAttendanceHeroCard.tsx',
    ];
    const hasAnyEmojiInTouchedUi = checkedUiFiles.some((rel) =>
      emojiRegex.test(fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8'))
    );

    // Directory & Active Count completeness: includes NULL/lowercase account_status, ADMIN, WALI_KELAS, and unit teachers
    fakeDb.addUser({
      id: 'usr_swot_null_status',
      nip: '199303',
      full_name: 'Rina Guru Lama',
      role: 'guru',
      position: 'Guru IPA',
      account_status: null,
      phone_number: '081237',
    });
    fakeDb.addUser({
      id: 'usr_swot_inactive',
      nip: '199404',
      full_name: 'Nonaktif Guru',
      role: 'GURU',
      position: 'Guru SMP',
      account_status: 'INACTIVE',
      phone_number: '081238',
    });
    const fullDirReq = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru1}` },
      query: { action: 'swot_teacher_directory' },
    });
    await teachingSchedulesHandler(fullDirReq.req, fullDirReq.res);
    const fullDirData: Array<{ id: string; fullName: string }> = fullDirReq.res.getData()?.data || [];
    const listAfterUserAdd = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${fakeDb.tokenAdmin}` },
      query: { action: 'swot_campaigns_list' },
    });
    await teachingSchedulesHandler(listAfterUserAdd.req, listAfterUserAdd.res);
    const campListAfter = listAfterUserAdd.res.getData()?.data || [];
    const targetCountAfter = campListAfter[0]?.targetTeacherCount ?? 0;

    const emptyStep2Check = validateSwotWizardStep2([]);
    const validStep2Check = validateSwotWizardStep2(['KBM & Kurikulum']);

    assert(
      !step3AutoBlock.allowed &&
        step3AutoBlock.action === 'ADVANCE_STEP' &&
        !implicitStep4Block.allowed &&
        implicitStep4Block.action === 'IMPLICIT_BLOCK' &&
        !fastDoubleTapBlock.allowed &&
        fastDoubleTapBlock.action === 'COOLDOWN_BLOCK' &&
        validFinalSubmit.allowed &&
        validFinalSubmit.action === 'SUBMIT' &&
        !emptyStep2Check.ok &&
        validStep2Check.ok &&
        hasDistinctButtonKeys &&
        !hasAnyEmojiInTouchedUi &&
        fullDirData.some((d) => d.id === 'usr_swot_null_status') &&
        fullDirData.some((d) => d.id === 'usr_swot_admin') &&
        !fullDirData.some((d) => d.id === 'usr_swot_inactive') &&
        targetCountAfter >= 5,
      'SWOT 15. Wizard Anti-Auto-Submit Guard, Complete Directory & Clean UI: Blocks premature submit, includes NULL/ADMIN faculty (excludes INACTIVE), & keeps 0 emojis'
    );
  } catch (err: any) {
    assert(false, 'Teacher SWOT Test Suite: Unexpected exception', err?.message || String(err));
  } finally {
    globalThis.fetch = originalFetch;
    resetServerSupabaseClient();
    ProviderFactory.setProvider(prevProvider);
    useAuthStore.setState({
      user: prevUser,
      token: prevToken,
      isAuthenticated: prevIsAuth,
    });
  }

  return {
    suiteName: 'School-to-Teacher SWOT Survey & AI Matrix Suite',
    passed: results.filter((r) => r.status === 'PASS').length,
    failed: results.filter((r) => r.status === 'FAIL').length,
    results,
  };
}
