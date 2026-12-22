// src/services/__tests__/teacher-swot.test.ts
import crypto from 'node:crypto';
import type { TestResultItem, TestSuiteResult } from '../test-runner.service';
import teachingSchedulesHandler from '../../../api/admin/teaching-schedules';
import {
  hashSessionToken,
  resetServerSupabaseClient,
  setServerSupabaseClient,
} from '../../../api/_shared/session-auth';
import {
  TeacherSwotAIService,
  buildDeterministicSwotMatrix,
} from '../teacher-swot-ai.service';
import {
  TeacherSwotRepository,
  clearSwotLocalDraft,
  loadSwotLocalDraft,
  saveSwotLocalDraft,
} from '../../repositories/TeacherSwotRepository';
import { buildTeacherSwotPrintHtml } from '../../utils/teacher-swot-print.utils';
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

  const applyFilters = (rows: any[], filters: Array<{ op: string; col: string; val: any }>) =>
    rows.filter((r) =>
      filters.every((f) => {
        if (f.op === 'eq') return r[f.col] === f.val;
        if (f.op === 'is') return f.val === null ? (r[f.col] ?? null) === null : r[f.col] === f.val;
        if (f.op === 'in') return Array.isArray(f.val) && f.val.includes(r[f.col]);
        return true;
      })
    );

  const client = {
    from: (table: string) => {
      const filters: Array<{ op: string; col: string; val: any }> = [];
      let pendingInsert: any[] | null = null;
      let pendingUpdate: Record<string, any> | null = null;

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

      const builder: any = {
        select: () => builder,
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
          const rows = execSelect();
          return { data: rows[0] || null, error: null };
        },
        single: async () => {
          if (pendingInsert) {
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
            if (!rows[0]) return { data: null, error: { message: 'Not found' } };
            const updated = { ...rows[0], ...pendingUpdate };
            campaigns.set(updated.id, updated);
            return { data: updated, error: null };
          }
          const rows = execSelect();
          return { data: rows[0] || null, error: null };
        },
        then: (resolve: any) => {
          if (pendingUpdate && table === 'swot_campaigns') {
            const rows = execSelect();
            rows.forEach((row) => campaigns.set(row.id, { ...row, ...pendingUpdate }));
            return Promise.resolve({ data: rows, error: null }).then(resolve);
          }
          const rows = execSelect();
          if (table === 'users') {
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
    getRawResponses: () => responses,
    getRawParticipations: () => participations,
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

    // All teachers ("Semua guru") can read aggregated SWOT results cleanly
    const guru1ReadDetail = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${fakeDb.tokenGuru1}` },
      query: { action: 'swot_campaign_detail', id: createdCampaignId },
    });
    await teachingSchedulesHandler(guru1ReadDetail.req, guru1ReadDetail.res);
    const detailData = guru1ReadDetail.res.getData()?.data;
    assert(
      guru1ReadDetail.res.getStatus() === 200 &&
        detailData?.stats?.totalResponses === 2 &&
        detailData?.stats?.anonymousCount === 1 &&
        detailData?.stats?.namedCount === 1 &&
        detailData?.campaign?.hasSubmitted === true,
      'SWOT 06. Transparency (Semua Guru): Regular teacher reads aggregated stats & hasSubmitted cleanly'
    );

    // ── 2. AI SWOT Synthesis + Deterministic Fallback + A4 Print XSS Guard ──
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

    (globalThis as any).fetch = async () => {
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
    });
    const localMatrix = buildDeterministicSwotMatrix('Evaluasi SWOT', detailData.responses);

    assert(
      aiRes.source === 'AI_GROQ' &&
        aiRes.matrix.strategies.so.length > 0 &&
        localMatrix.strategies.wt.length > 0,
      'SWOT 07. AI Synthesis & Fallback: Parses <think>/fence JSON into SO/WO/ST/WT and provides deterministic fallback'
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
    });
    const mockDetail = await TeacherSwotRepository.getCampaignDetail(mockList[0].id);
    const printHtml = mockDetail ? buildTeacherSwotPrintHtml(mockDetail) : '';

    if (!prevWindow) {
      delete (globalThis as any).window;
    }

    assert(
      loadedDraft?.strengths === 'Draf kekuatan tersimpan' &&
        clearedDraft === null &&
        mockList.length >= 1 &&
        submittedMock.respondentName === 'Guru (Anonim)' &&
        printHtml.includes('SMP TERPADU AL-ITTIHADIYAH') &&
        printHtml.includes('break-inside: avoid') &&
        !printHtml.includes('<script>alert') &&
        printHtml.includes('&lt;script&gt;alert'),
      'SWOT 08. Draft Autosave, MockProvider & A4 Print: Local draft roundtrip, repository CRUD, and XSS-safe Kop Surat PDF HTML'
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
