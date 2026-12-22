// src/services/__tests__/meeting-minutes.test.ts
import crypto from 'node:crypto';
import type { TestSuiteResult, TestResultItem } from '../test-runner.service';
import {
  MeetingMinutesAIService,
  extractJsonObjectFromAIResponse,
} from '../meeting-minutes-ai.service';
import { MeetingMinutesRepository } from '../../repositories/MeetingMinutesRepository';
import type { CreateMeetingMinuteDTO, MeetingMinute } from '../../types/meeting-minutes.types';
import {
  clearMeetingMinuteDraft,
  formatMeetingDateWib,
  loadMeetingMinuteDraft,
  removeMeetingAttendee,
  saveMeetingMinuteDraft,
  summarizeMeetingAttendees,
  upsertMeetingAttendee,
} from '../../utils/meeting-minutes-draft.utils';
import { buildMeetingMinutePrintHtml } from '../../utils/meeting-minutes-print.utils';
import { formatTimeForInput } from '../../utils/time.utils';
import { ProviderFactory } from '../../providers/provider-factory';
import { MockProvider } from '../../providers/mock-provider.service';
import { SupabaseProvider } from '../../providers/supabase-provider.service';
import { useAuthStore } from '../../store/useAuthStore';
import aiHandler from '../../../api/ai';
import teachingSchedulesHandler from '../../../api/admin/teaching-schedules';
import {
  hashSessionToken,
  resetServerSupabaseClient,
  setServerSupabaseClient,
} from '../../../api/_shared/session-auth';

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
    getStatusCode: () => statusCode,
    getData: () => responseData,
    getHeaders: () => headersSet,
  };

  return { req, res };
}

class MockMeetingMinutesServerDb {
  public users = new Map<string, any>();
  public sessions = new Map<string, any>();
  public rows = new Map<string, any>();
  public simulateMissing85AColumns = false;

  public addUser(user: { id: string; full_name: string; role: string }) {
    this.users.set(user.id, {
      ...user,
      nip: '198001',
      position: user.role,
      account_status: 'ACTIVE',
      phone_number: '0812345',
      must_change_pin: false,
    });
    const rawToken = `saga_sess_${crypto.randomBytes(12).toString('hex')}`;
    this.sessions.set(hashSessionToken(rawToken), {
      id: `sess_${user.id}`,
      user_id: user.id,
      device_uuid: 'dev_test',
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      revoked_at: null,
      last_seen_at: new Date().toISOString(),
    });
    return rawToken;
  }

  public createClient() {
    return {
      from: (table: string) => {
        const state: any = {
          table,
          op: 'select',
          cols: '',
          filters: {} as Record<string, any>,
          isNullFilters: [] as string[],
          payload: null,
        };

        const execute = async (): Promise<{ data: any; error: any }> => {
          if (table === 'user_sessions') {
            const hash = state.filters.token_hash;
            const sess = this.sessions.get(hash) || null;
            if (!sess) return { data: null, error: null };
            const u = this.users.get(sess.user_id) || null;
            return { data: { ...sess, users: u }, error: null };
          }
          if (table === 'users') {
            const u = this.users.get(state.filters.id) || null;
            return { data: u, error: null };
          }
          if (table === 'meeting_minutes') {
            if (
              this.simulateMissing85AColumns &&
              (state.cols.includes('version') ||
                state.cols.includes('deleted_at') ||
                (state.payload && ('version' in state.payload || 'sensitivity' in state.payload)))
            ) {
              return {
                data: null,
                error: { code: '42703', message: 'column meeting_minutes.version does not exist' },
              };
            }

            if (state.op === 'insert') {
              const items = Array.isArray(state.payload) ? state.payload : [state.payload];
              const inserted = { ...items[0] };
              this.rows.set(inserted.id, inserted);
              return { data: inserted, error: null };
            }

            if (state.op === 'update') {
              const id = state.filters.id;
              const existing = this.rows.get(id);
              if (!existing) return { data: null, error: { code: 'PGRST116', message: 'Not found' } };
              const updated = { ...existing, ...state.payload };
              this.rows.set(id, updated);
              return { data: updated, error: null };
            }

            if (state.op === 'delete') {
              const id = state.filters.id;
              this.rows.delete(id);
              return { data: null, error: null };
            }

            // select
            if (state.filters.id) {
              const found = this.rows.get(state.filters.id) || null;
              return { data: found, error: null };
            }
            let list = Array.from(this.rows.values());
            if (state.isNullFilters.includes('deleted_at')) {
              list = list.filter((r) => !r.deleted_at);
            }
            list.sort((a, b) => String(b.date).localeCompare(String(a.date)));
            return { data: list, error: null };
          }
          return { data: [], error: null };
        };

        const builder: any = {
          select: (cols: string) => {
            state.cols = cols || '';
            return builder;
          },
          eq: (col: string, val: any) => {
            state.filters[col] = val;
            return builder;
          },
          is: (col: string, val: any) => {
            if (val === null) state.isNullFilters.push(col);
            return builder;
          },
          order: () => builder,
          limit: () => builder,
          insert: (payload: any) => {
            state.op = 'insert';
            state.payload = payload;
            return builder;
          },
          update: (payload: any) => {
            state.op = 'update';
            state.payload = payload;
            return builder;
          },
          delete: () => {
            state.op = 'delete';
            return builder;
          },
          maybeSingle: () => execute(),
          single: () => execute(),
          then: (resolve: any) => execute().then(resolve),
        };
        return builder;
      },
    };
  }
}

export async function runMeetingMinutesTestSuite(): Promise<TestSuiteResult> {
  const results: TestResultItem[] = [];
  const assert = (condition: boolean, testName: string, details?: string) => {
    results.push({
      testName,
      status: condition ? 'PASS' : 'FAIL',
      details: condition ? undefined : details,
    });
  };

  const prevUser = useAuthStore.getState().user;
  const prevToken = useAuthStore.getState().token;
  const prevIsAuth = useAuthStore.getState().isAuthenticated;
  const prevProvider = ProviderFactory.getProvider();
  const originalFetch = globalThis.fetch;

  try {
    // ── 1. Deterministic Parser ────────────────────────────────────────────────
    const roughNotes = `- rapat dibuka pkl 09.00 oleh kepsek
- bahas persiapan kbm semester ganjil
- tugas: kumpul silabus pic Bu Siti deadline tgl 30 sept
- tugas: cetak kartu ujian pic Pak Budi
- putusan: guru piket hadir 06.45
- hasil sepakat siswa telat 3x dibina wali kelas`;

    const parsed = MeetingMinutesAIService.parseRoughNotesDeterministic({
      title: 'Rapat Persiapan KBM',
      roughNotes,
      leaderName: 'Dr. Mulyadi',
    });

    assert(
      parsed.executiveSummary.includes('Rapat koordinasi') &&
        parsed.agendaPoints.length >= 1 &&
        parsed.keyDecisions.length >= 2 &&
        parsed.actionItems.length === 2,
      '1. AI Deterministic Parser: Extracts summary, agenda, decisions & PIC action items',
      `decisions=${parsed.keyDecisions.length}, actions=${parsed.actionItems.length}`
    );

    // ── 2. AI JSON Extraction (<think>, markdown fence, prose wrapper) ─────────
    const noisyOutput = `<think>Menyusun risalah rapat resmi...</think>
Berikut hasil risalah:
\`\`\`json
{
  "executiveSummary": "Rapat menetapkan jadwal asesmen semester.",
  "agendaPoints": ["Jadwal ASTS", "Pengawas Ruang"],
  "keyDecisions": ["Ujian dimulai 5 Oktober 2026"],
  "actionItems": [{"task": "Cetak kartu", "pic": "Pak Rahmat", "deadline": "1 Okt"}]
}
\`\`\`
Semoga membantu.`;
    const extracted = extractJsonObjectFromAIResponse(noisyOutput);
    assert(
      Boolean(
        extracted &&
          extracted.executiveSummary === 'Rapat menetapkan jadwal asesmen semester.' &&
          Array.isArray(extracted.actionItems) &&
          extracted.actionItems.length === 1
      ),
      '2. AI JSON Extractor: Strips <think>, markdown fence, and outer prose cleanly'
    );

    // ── 3. Authenticated /api/ai Caller Headers + Timeout + Fallback Safety ─────
    let capturedAuthHeader = '';
    let capturedCredentials = '';
    let capturedPrompt = '';

    useAuthStore.setState({
      user: {
        id: 'usr_notulis_1',
        nip: '198901',
        full_name: 'Siti Rahmawati',
        role: 'GURU',
        position: 'Guru Matematika',
        phone_number: '081234',
        avatar_url: null,
        is_active: true,
        created_at: new Date().toISOString(),
      },
      token: 'saga_tok_test_client_session.sig',
      isAuthenticated: true,
    });

    globalThis.fetch = (async (_url: any, init: any) => {
      capturedAuthHeader = init?.headers?.Authorization || init?.headers?.authorization || '';
      capturedCredentials = init?.credentials || '';
      capturedPrompt = String(init?.body || '');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          content: JSON.stringify({
            executiveSummary: 'Ringkasan AI terautentikasi sukses.',
            agendaPoints: ['Agenda 1'],
            keyDecisions: ['Keputusan 1'],
            actionItems: [],
          }),
        }),
      } as any;
    }) as any;

    const aiOk = await MeetingMinutesAIService.restructureNotes({
      title: 'Rapat Kurikulum',
      date: '2026-10-02',
      roughNotes: '- bahas kurikulum 2026',
    });
    assert(
      aiOk.source === 'AI_GROQ' &&
        capturedAuthHeader === 'Bearer saga_tok_test_client_session.sig' &&
        capturedCredentials === 'include' &&
        capturedPrompt.includes('2026-10-02'),
      '3. MeetingMinutesAIService: Sends session token, credentials: include & meeting date to /api/ai',
      `auth=${capturedAuthHeader}, cred=${capturedCredentials}, src=${aiOk.source}`
    );

    // Timeout / AbortError fallback preserves original rough notes & returns TIMEOUT reason
    globalThis.fetch = (async () => {
      const abortErr = new Error('The operation was aborted');
      (abortErr as any).name = 'AbortError';
      throw abortErr;
    }) as any;

    const originalRaw = '- tugas: verifikasi soal pic Bu Dewi';
    const aiTimeoutRes = await MeetingMinutesAIService.restructureNotes({
      title: 'Rapat Timeout Test',
      roughNotes: originalRaw,
    });
    assert(
      aiTimeoutRes.source === 'LOCAL_RULE_PARSER' &&
        aiTimeoutRes.fallbackReason === 'TIMEOUT' &&
        aiTimeoutRes.formattedContent.actionItems.length === 1,
      '4. MeetingMinutesAIService: Handles timeout AbortError with fallbackReason=TIMEOUT without losing notes'
    );

    // ── 4. Server /api/ai Auth Enforcement (401 without session, zero wildcard *) ─
    const { req: aiNoAuthReq, res: aiNoAuthRes } = createMockReqRes({
      method: 'POST',
      headers: { origin: 'https://smart-absensi-guru-eight.vercel.app' },
      body: { messages: [{ role: 'user', content: 'test' }] },
    });
    await aiHandler(aiNoAuthReq, aiNoAuthRes);
    assert(
      aiNoAuthRes.getStatusCode() === 401 &&
        aiNoAuthRes.getHeaders()['access-control-allow-origin'] !== '*',
      '5. Server api/ai.ts: Rejects unauthenticated POST with 401 and forbids wildcard CORS (*)',
      `status=${aiNoAuthRes.getStatusCode()}, cors=${aiNoAuthRes.getHeaders()['access-control-allow-origin']}`
    );

    // ── 5. Server Proxy RBAC, Soft-Delete, 409 Conflict & 85A Schema Resilience ─
    const serverDb = new MockMeetingMinutesServerDb();
    const adminToken = serverDb.addUser({ id: 'usr_admin_1', full_name: 'Admin Sekolah', role: 'ADMIN' });
    const kepsekToken = serverDb.addUser({ id: 'usr_kepsek_1', full_name: 'Dr. Mulyadi', role: 'KEPSEK' });
    const guruAToken = serverDb.addUser({ id: 'usr_guru_a', full_name: 'Dewi Sartika, M.Pd', role: 'GURU' });
    const guruBToken = serverDb.addUser({ id: 'usr_guru_b', full_name: 'Budi Santoso, S.Pd', role: 'GURU' });
    setServerSupabaseClient(serverDb.createClient());

    // 5a. Unauthenticated list rejected 401
    const unauthList = createMockReqRes({
      method: 'GET',
      query: { action: 'meeting_minutes_list' },
    });
    await teachingSchedulesHandler(unauthList.req, unauthList.res);
    assert(
      unauthList.res.getStatusCode() === 401,
      '6. Server Proxy Zero-Anon: Unauthenticated GET meeting_minutes_list rejected with 401'
    );

    // 5b. Admin creates LEADERSHIP_ONLY + FINAL minute
    const createLeaderRes = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${adminToken}` },
      query: { action: 'save_meeting_minute' },
      body: {
        minute: {
          id: 'min_lead_1',
          title: 'Rapat Evaluasi Pimpinan Internal',
          meetingType: 'EVALUASI',
          date: '2026-10-10',
          startTime: '09:00',
          endTime: '10:30',
          location: 'Ruang Kepsek',
          leaderName: 'Dr. Mulyadi',
          secretaryName: 'Admin Sekolah',
          roughNotes: '- rahasia pimpinan\n- evaluasi internal',
          formattedContent: {
            executiveSummary: 'Evaluasi pimpinan internal.',
            agendaPoints: ['Evaluasi'],
            keyDecisions: ['Keputusan internal'],
            actionItems: [],
          },
          sensitivity: 'LEADERSHIP_ONLY',
          status: 'FINAL',
        },
      },
    });
    await teachingSchedulesHandler(createLeaderRes.req, createLeaderRes.res);
    assert(
      createLeaderRes.res.getStatusCode() === 201 &&
        createLeaderRes.res.getData()?.data?.sensitivity === 'LEADERSHIP_ONLY',
      '7. Server Proxy RBAC: ADMIN can create LEADERSHIP_ONLY FINAL minute'
    );

    // 5c. GURU cannot see LEADERSHIP_ONLY in list and gets 403 on detail
    const guruList = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${guruAToken}` },
      query: { action: 'meeting_minutes_list' },
    });
    await teachingSchedulesHandler(guruList.req, guruList.res);
    const guruDetailLeader = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${guruAToken}` },
      query: { action: 'meeting_minutes_detail', id: 'min_lead_1' },
    });
    await teachingSchedulesHandler(guruDetailLeader.req, guruDetailLeader.res);
    assert(
      guruList.res.getStatusCode() === 200 &&
        Array.isArray(guruList.res.getData()?.data) &&
        !guruList.res.getData().data.some((m: any) => m.id === 'min_lead_1') &&
        guruDetailLeader.res.getStatusCode() === 403,
      '8. Server Proxy RBAC: LEADERSHIP_ONLY hidden from GURU list and 403 on detail'
    );

    // 5d. GURU creates PUBLIC_STAFF DRAFT, cannot create FINAL
    const guruTryFinal = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${guruAToken}` },
      query: { action: 'save_meeting_minute' },
      body: {
        minute: {
          id: 'min_guru_final_deny',
          title: 'Rapat Guru',
          date: '2026-10-11',
          roughNotes: '- bahas kbm',
          status: 'FINAL',
        },
      },
    });
    await teachingSchedulesHandler(guruTryFinal.req, guruTryFinal.res);

    const guruCreateDraft = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${guruAToken}` },
      query: { action: 'save_meeting_minute' },
      body: {
        minute: {
          id: 'min_guru_draft_1',
          title: 'Rapat KBM Matematika',
          meetingType: 'KURIKULUM',
          date: '2026-10-11',
          startTime: '13:00',
          endTime: '14:00',
          location: 'Ruang Guru',
          leaderName: 'Dewi Sartika, M.Pd',
          secretaryName: 'Dewi Sartika, M.Pd',
          roughNotes: '- bahas modul ajar\n- pic: Budi Santoso siapkan soal',
          formattedContent: {
            executiveSummary: 'Pembahasan modul ajar.',
            agendaPoints: ['Modul ajar'],
            keyDecisions: ['Gunakan format baru'],
            actionItems: [
              { id: 'act_pic_1', task: 'Siapkan soal', pic: 'Budi Santoso, S.Pd', status: 'PENDING' },
            ],
          },
          status: 'DRAFT',
        },
      },
    });
    await teachingSchedulesHandler(guruCreateDraft.req, guruCreateDraft.res);
    assert(
      guruTryFinal.res.getStatusCode() === 403 &&
        guruCreateDraft.res.getStatusCode() === 201 &&
        guruCreateDraft.res.getData()?.data?.status === 'DRAFT',
      '9. Server Proxy RBAC: GURU blocked from finalizing (403) and allowed to create DRAFT'
    );

    // 5e. Other GURU B cannot edit or delete GURU A's DRAFT, but CAN toggle own PIC action item
    const guruBEditDeny = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${guruBToken}` },
      query: { action: 'save_meeting_minute' },
      body: {
        minute: {
          id: 'min_guru_draft_1',
          title: 'Diubah Pihak Lain',
          date: '2026-10-11',
          roughNotes: '- ubah',
          status: 'DRAFT',
        },
      },
    });
    await teachingSchedulesHandler(guruBEditDeny.req, guruBEditDeny.res);

    const guruBTogglePic = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${guruBToken}` },
      query: { action: 'toggle_meeting_action_item' },
      body: { id: 'min_guru_draft_1', actionItemId: 'act_pic_1' },
    });
    await teachingSchedulesHandler(guruBTogglePic.req, guruBTogglePic.res);
    assert(
      guruBEditDeny.res.getStatusCode() === 403 &&
        guruBTogglePic.res.getStatusCode() === 200 &&
        guruBTogglePic.res.getData()?.status === 'COMPLETED',
      '10. Server Proxy RBAC: GURU B blocked from editing GURU A draft (403) yet allowed to toggle PIC task'
    );

    // 5f. Optimistic Concurrency 409 CONFLICT on stale version
    const staleUpdate = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${guruAToken}` },
      query: { action: 'save_meeting_minute' },
      body: {
        expectedVersion: 1, // current version is 2 after toggleActionItem
        minute: {
          id: 'min_guru_draft_1',
          title: 'Rapat KBM Matematika Rev',
          date: '2026-10-11',
          roughNotes: '- revisi',
          status: 'DRAFT',
        },
      },
    });
    await teachingSchedulesHandler(staleUpdate.req, staleUpdate.res);
    assert(
      staleUpdate.res.getStatusCode() === 409 &&
        staleUpdate.res.getData()?.errorCode === 'CONCURRENCY_CONFLICT',
      '11. Optimistic Concurrency: Stale expectedVersion returns 409 CONCURRENCY_CONFLICT'
    );

    // 5g. KEPSEK locks minute -> FINAL -> GURU A cannot edit locked FINAL -> KEPSEK soft-deletes
    const kepsekLock = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${kepsekToken}` },
      query: { action: 'lock_meeting_minute' },
      body: { id: 'min_guru_draft_1', mode: 'LOCK' },
    });
    await teachingSchedulesHandler(kepsekLock.req, kepsekLock.res);

    const editLocked = createMockReqRes({
      method: 'POST',
      headers: { authorization: `Bearer ${guruAToken}` },
      query: { action: 'save_meeting_minute' },
      body: {
        minute: {
          id: 'min_guru_draft_1',
          title: 'Edit Setelah Final',
          date: '2026-10-11',
          roughNotes: '- edit ilegal',
          status: 'DRAFT',
        },
      },
    });
    await teachingSchedulesHandler(editLocked.req, editLocked.res);
    assert(
      kepsekLock.res.getStatusCode() === 200 &&
        kepsekLock.res.getData()?.data?.status === 'FINAL' &&
        editLocked.res.getStatusCode() === 403 &&
        editLocked.res.getData()?.errorCode === 'MINUTE_LOCKED',
      '12. Final Lock Integrity: Locked FINAL minute rejects content edits with 403 MINUTE_LOCKED'
    );

    // 5h. Schema resilience when 85A columns are not yet migrated
    serverDb.simulateMissing85AColumns = true;
    const legacyList = createMockReqRes({
      method: 'GET',
      headers: { authorization: `Bearer ${adminToken}` },
      query: { action: 'meeting_minutes_list' },
    });
    await teachingSchedulesHandler(legacyList.req, legacyList.res);
    assert(
      legacyList.res.getStatusCode() === 200 &&
        Array.isArray(legacyList.res.getData()?.data) &&
        !('roughNotes' in legacyList.res.getData().data[0]),
      '13. Schema Resilience & Slim Summary: Falls back cleanly without 85A and omits roughNotes in list'
    );
    serverDb.simulateMissing85AColumns = false;

    // ── 6. SupabaseProvider Proxy + Zero Realtime + Slim Summaries ────────────
    const sbProv = new SupabaseProvider();
    let fromCalled = false;
    (sbProv as any).client = {
      from: () => {
        fromCalled = true;
        throw new Error('Direct .from() is forbidden!');
      },
      channel: () => {
        throw new Error('Realtime channel is forbidden!');
      },
    };

    globalThis.fetch = (async (url: any) => {
      const u = String(url);
      if (u.includes('action=meeting_minutes_list')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: [
              {
                id: 'min_proxy_1',
                title: 'Rapat Slim Summary',
                meetingType: 'DEWAN_GURU',
                date: '2026-10-12',
                startTime: '08:00',
                endTime: '09:00',
                location: 'Aula',
                leaderName: 'Kepsek',
                secretaryName: 'Notulis',
                executiveSummary: 'Ringkasan saja',
                actionItemsCount: 1,
                pendingActionItemsCount: 1,
                status: 'FINAL',
                sensitivity: 'PUBLIC_STAFF',
                version: 1,
                readBy: [],
                createdByUserId: 'usr_admin_1',
                createdByName: 'Admin',
                createdAt: '2026-10-12T01:00:00.000Z',
                updatedAt: '2026-10-12T01:00:00.000Z',
              },
            ],
          }),
        } as any;
      }
      if (u.includes('action=meeting_minutes_detail')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              id: 'min_proxy_1',
              title: 'Rapat Slim Summary',
              meetingType: 'DEWAN_GURU',
              date: '2026-10-12',
              startTime: '08:00',
              endTime: '09:00',
              location: 'Aula',
              leaderName: 'Kepsek',
              secretaryName: 'Notulis',
              roughNotes: '- catatan lengkap',
              formattedContent: {
                executiveSummary: 'Ringkasan saja',
                agendaPoints: ['Poin A'],
                keyDecisions: ['Putusan A'],
                actionItems: [],
              },
              status: 'FINAL',
              sensitivity: 'PUBLIC_STAFF',
              version: 1,
              readBy: [],
              createdByUserId: 'usr_admin_1',
              createdByName: 'Admin',
              createdAt: '2026-10-12T01:00:00.000Z',
              updatedAt: '2026-10-12T01:00:00.000Z',
            },
          }),
        } as any;
      }
      return { ok: false, status: 404, json: async () => ({}) } as any;
    }) as any;

    const summaries = await sbProv.getMeetingMinutesSummaries();
    const detail = await sbProv.getMeetingMinuteDetail('min_proxy_1');
    const unsubRealtime = sbProv.subscribeToMeetingMinutesUpdates(() => {});
    unsubRealtime();
    assert(
      !fromCalled &&
        summaries.length === 1 &&
        !('roughNotes' in summaries[0]) &&
        detail?.roughNotes === '- catatan lengkap',
      '14. SupabaseProvider: Uses authenticated proxy (0 direct .from, 0 Realtime channel) with slim list vs full detail'
    );

    // ── 7. Repository & Anti-Zombie Resurrection with MockProvider ────────────
    const mockProv = new MockProvider();
    ProviderFactory.setProvider(mockProv);
    useAuthStore.setState({
      user: {
        id: 'usr_author_test_1',
        nip: '198801',
        full_name: 'Guru Penguji',
        role: 'GURU',
        position: 'Guru IPA',
        phone_number: '08111',
        avatar_url: null,
        is_active: true,
        created_at: new Date().toISOString(),
      },
      token: 'mock_token',
      isAuthenticated: true,
    });

    const dto: CreateMeetingMinuteDTO = {
      title: 'Rapat Khusus Pembinaan Karakter & Kedisiplinan Siswa',
      meetingType: 'KEDISIPLINAN',
      date: '2026-09-28',
      startTime: '10:00',
      endTime: '11:30',
      location: 'Ruang Guru SMP',
      leaderName: 'Ahmad Fauzi, S.Pd',
      secretaryName: 'Nurul Hidayati, S.Pd',
      attendeesSummary: 'Seluruh Wali Kelas 7-9',
      roughNotes:
        '- evaluasi poin pelanggaran siswa\n- pic: bu dewi tindak lanjut konseling\n- putusan: panggil orang tua siswa yg poin > 30',
    };

    const created: MeetingMinute = await MeetingMinutesRepository.createMinute(dto, {
      id: 'usr_author_test_1',
      full_name: 'Guru Penguji',
      role: 'GURU',
    });

    await MeetingMinutesRepository.markAsRead(created.id, 'usr_author_test_1');
    const actId = created.formattedContent.actionItems[0]?.id;
    if (actId) {
      await MeetingMinutesRepository.toggleActionItem(created.id, actId);
    }

    const exportText = MeetingMinutesRepository.exportAsText(created);
    assert(
      created.status === 'DRAFT' &&
        exportText.includes('RISALAH RESMI RAPAT SEKOLAH') &&
        exportText.includes(created.title.toUpperCase()),
      '15. MeetingMinutesRepository: GURU creates DRAFT safely & exports clean formatted text'
    );

    // Simulate deleted remotely in MockProvider while still present in local cache -> fetchAndSyncMinutes must NOT resurrect it!
    await mockProv.deleteMeetingMinute(created.id);
    const syncedAfterRemoteDelete = await MeetingMinutesRepository.fetchAndSyncMinutes();
    assert(
      !syncedAfterRemoteDelete.some((m) => m.id === created.id),
      '16. Anti-Zombie Resurrection: fetchAndSyncMinutes removes deleted item instead of re-uploading it'
    );

    // ── 8. Gelombang 2: Local Draft Autosave, Structured Attendees, WIB, A4 XSS/QR Print, Zero-Emoji WA ──
    const prevWindow = (globalThis as any).window;
    const memStorage = new Map<string, string>();
    const ensureWindowStorage = () => {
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
    };
    ensureWindowStorage();

    saveMeetingMinuteDraft('usr_author_test_1', {
      minuteId: null,
      title: 'Draf Rapat Terhenti Sinyal',
      meetingType: 'DEWAN_GURU',
      date: '2026-09-24',
      startTime: '13:00',
      endTime: '15:00',
      location: 'Ruang Rapat',
      leaderName: 'Kepala Sekolah',
      secretaryName: 'Guru Penguji',
      attendeesSummary: '1 Peserta Hadir',
      attendeesList: [
        { userId: 'u_1', fullNameSnapshot: 'Ahmad', roleSnapshot: 'Guru', status: 'HADIR' },
      ],
      roughNotes: '- poin penting yang belum sempat disinkronkan',
      sensitivity: 'PUBLIC_STAFF',
      previewFormatted: null,
      aiSource: null,
      fallbackReason: null,
      updatedAtIso: new Date().toISOString(),
    });
    const restoredDraft = loadMeetingMinuteDraft('usr_author_test_1', null);
    const otherUserDraft = loadMeetingMinuteDraft('usr_other_99', null);
    clearMeetingMinuteDraft('usr_author_test_1', null);
    const clearedDraft = loadMeetingMinuteDraft('usr_author_test_1', null);

    if (!prevWindow) {
      delete (globalThis as any).window;
    }

    assert(
      restoredDraft?.title === 'Draf Rapat Terhenti Sinyal' &&
        otherUserDraft === null &&
        clearedDraft === null,
      '17. Autosave Draf Lokal: Simpan, isolasi per userId+minuteId, pulihkan, dan hapus setelah simpan'
    );

    let attList = upsertMeetingAttendee([], {
      userId: 'usr_1',
      fullNameSnapshot: 'Budi Santoso, S.Pd',
      roleSnapshot: 'Guru Matematika',
      status: 'HADIR',
    });
    attList = upsertMeetingAttendee(attList, {
      userId: 'usr_1',
      fullNameSnapshot: 'Budi Santoso, S.Pd',
      roleSnapshot: 'Guru Matematika',
      status: 'IZIN',
    });
    attList = upsertMeetingAttendee(attList, {
      userId: 'usr_2',
      fullNameSnapshot: 'Siti Aminah, S.Pd',
      roleSnapshot: 'Wali Kelas',
      status: 'HADIR',
    });
    const summaryAtt = summarizeMeetingAttendees(attList);
    const reducedAtt = removeMeetingAttendee(attList, 'usr_1');
    const formattedWib = formatMeetingDateWib('2026-09-24');
    const formattedTime = formatTimeForInput('13.45.00');

    assert(
      attList.length === 2 &&
        attList[0].status === 'IZIN' &&
        reducedAtt.length === 1 &&
        summaryAtt.includes('1 Hadir (1 Izin)') &&
        formattedWib === 'Kamis, 24 September 2026' &&
        formattedTime === '13:45',
      '18. Peserta Terstruktur Anti-Duplikat & Format WIB: Dedupe by userId, tanggal WIB akurat, dan jam HH:mm'
    );

    const xssMinute: MeetingMinute = {
      ...created,
      id: 'min_print_xss_1',
      title: 'Rapat Evaluasi <script>alert("xss")</script>',
      status: 'FINAL',
      attendeesList: attList,
      formattedContent: {
        executiveSummary: 'Ringkasan <img src=x onerror=alert(1)> aman.',
        agendaPoints: ['Agenda <b>satu</b>'],
        keyDecisions: ['Keputusan resmi <script>evil()</script>'],
        actionItems: [
          {
            id: 'a1',
            task: 'Tindak lanjut <script>hack()</script>',
            pic: 'Admin',
            status: 'COMPLETED',
          },
        ],
      },
    };
    const printHtml = buildMeetingMinutePrintHtml(xssMinute, {
      verifyUrl: 'https://smart-absensi-guru-eight.vercel.app/verify-document?no=421.3/TEST',
      qrDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      docNo: '421.3/NOTULEN-TEST/2026',
      docHash: 'SHA256-TEST1234',
    });

    assert(
      printHtml.includes('SMP TERPADU AL-ITTIHADIYAH') &&
        printHtml.includes('break-inside: avoid') &&
        printHtml.includes('VERIFIKASI DIGITAL') &&
        !printHtml.includes('<script>alert') &&
        !printHtml.includes('<img src=x') &&
        printHtml.includes('&lt;script&gt;alert'),
      '19. Cetak PDF A4 Resmi: Kop Surat, break-inside: avoid, blok QR verifikasi, dan escapeHtml bebas XSS'
    );

    const createdFinal = await MeetingMinutesRepository.createMinute(
      { ...dto, status: 'DRAFT' },
      { id: 'usr_author_test_1', full_name: 'Guru Penguji', role: 'GURU' }
    );
    const issuedDoc = await MeetingMinutesRepository.issueDocToken(createdFinal.id);
    const cleanTextWa = MeetingMinutesRepository.exportAsText(createdFinal);
    const hasEmoji = /\p{Extended_Pictographic}/u.test(cleanTextWa);

    assert(
      !hasEmoji &&
        cleanTextWa.includes('Senin, 28 September 2026') &&
        Boolean(issuedDoc?.docNo) &&
        Boolean(issuedDoc?.sig),
      '20. Export WA & QR Token: Format teks 0 emoji Unicode dengan tanggal WIB dan MockProvider issueDocToken'
    );
  } catch (err: any) {
    assert(false, 'MeetingMinutes Wave 1 Suite: Unexpected exception', err?.message || String(err));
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

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;

  return {
    suiteName: 'Meeting Minutes & Notulen AI Test Suite (Waves 1 & 2 Hardened)',
    passed,
    failed,
    results,
  };
}
