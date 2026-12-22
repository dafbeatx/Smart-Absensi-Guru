import type {
  MeetingMinute,
  MeetingMinuteSummary,
  CreateMeetingMinuteDTO,
} from '../types/meeting-minutes.types';
import { ProviderFactory } from '../providers/provider-factory';
import { isLeadershipRole, isMinuteFinalStatus } from '../utils/meeting-minutes-rbac.utils';
import { formatMeetingDateWib, summarizeMeetingAttendees } from '../utils/meeting-minutes-draft.utils';

export const MEETING_MINUTES_STORAGE_KEY = 'smart_absensi_meeting_minutes';
export const MEETING_MINUTES_UPDATED_EVENT = 'smart_absensi_meeting_minutes_updated';

const SEED_MINUTES: MeetingMinute[] = [
  {
    id: 'min_seed_001',
    title: 'Rapat Pleno Persiapan Asesmen Tengah Semester (ASTS) & Ketertiban KBM',
    meetingType: 'KURIKULUM',
    date: '2026-09-24',
    startTime: '13:00',
    endTime: '15:15',
    location: 'Ruang Rapat Utama Lt. 2',
    leaderName: 'Dr. H. Mulyadi, M.Pd (Kepala Sekolah)',
    secretaryName: 'Siti Rahmawati, S.Pd',
    attendeesSummary: 'Seluruh Dewan Guru & Staf Tata Usaha (28 Orang Hadir)',
    roughNotes: `- Rapat dibuka kepsek jam 1 siang
- Bahas ASTS ganjil target mulai 5 oktober
- Kisi-kisi soal dikumpul maks tgl 29 sept pic bu dewi
- Ruang ujian pake 6 rombel smp dan 4 rombel sma
- Pengawas wajib hadir 15 menit sblm sesi 1 (07.45)
- Kartu peserta ujian cetak A4 barcode nisn pic pak rahmat tgl 1 okt
- Siswa yg nunggak spp diarahkan konseling dlu ke ruang bk bkn dilarang ujian
- Disiplin absen guru ditingkatkan, tdk boleh nitip presensi`,
    formattedContent: {
      executiveSummary:
        'Rapat pleno dewan guru mengesahkan persiapan teknis Asesmen Tengah Semester (ASTS) Tahun Ajaran 2026/2027. Seluruh pendidik menyepakati penguatan integritas pelaksanaan ujian, pengumpulan naskah soal tepat waktu, serta pemenuhan hak belajar seluruh peserta didik.',
      agendaPoints: [
        'Finalisasi kalender pelaksanaan Asesmen Tengah Semester (ASTS) Ganjil',
        'Distribusi beban tugas pengawas ruang ujian SMP dan SMA',
        'Penetapan batas akhir pengumpulan naskah dan kisi-kisi soal evaluasi',
        'Mekanisme pencetakan kartu peserta ujian berbarcode NISN',
        'Kebijakan afirmasi bimbingan konseling bagi siswa dengan kendala administrasi',
      ],
      keyDecisions: [
        'Pelaksanaan ASTS Ganjil resmi dimulai serentak pada tanggal 5 Oktober 2026.',
        'Seluruh pengawas ujian wajib hadir di ruang piket 15 menit sebelum sesi dimulai (pukul 07.45 WIB).',
        'Peserta didik yang memiliki kendala administrasi SPP tetap berhak mengikuti ujian melalui pendampingan khusus Guru BK.',
        'Pemberlakuan toleransi keterlambatan kehadiran guru diperketat sesuai sistem Smart Absensi.',
      ],
      actionItems: [
        {
          id: 'act_seed_1',
          task: 'Pengumpulan master naskah soal & kisi-kisi ASTS ke panitia',
          pic: 'Dewi Sartika, M.Pd & Seluruh Guru Mapel',
          deadline: '29 September 2026',
          status: 'PENDING',
        },
        {
          id: 'act_seed_2',
          task: 'Pencetakan dan laminasi Kartu Peserta Ujian format A4 barcode NISN',
          pic: 'Rahmat Hidayat, S.Kom (Sekretariat)',
          deadline: '1 Oktober 2026',
          status: 'IN_PROGRESS',
        },
        {
          id: 'act_seed_3',
          task: 'Penataan denah meja dan penempelan nomor peserta pada 10 ruang ujian',
          pic: 'Tim Sarpras & Guru Piket',
          deadline: '3 Oktober 2026',
          status: 'PENDING',
        },
      ],
      additionalNotes:
        'Seluruh bapak/ibu guru dimohon mencermati jadwal mengawas masing-masing pada fitur Jadwal Mengawas di aplikasi.',
    },
    status: 'PUBLISHED',
    sensitivity: 'PUBLIC_STAFF',
    version: 1,
    readBy: ['usr_guru_sample'],
    createdByUserId: 'usr_admin_master',
    createdByName: 'Administrator Sekolah',
    createdAt: '2026-09-24T15:30:00.000Z',
    updatedAt: '2026-09-24T15:30:00.000Z',
  },
  {
    id: 'min_seed_002',
    title: 'Rapat Koordinasi Pembinaan Karakter, Poin Disiplin Siswa & Ekstrakurikuler',
    meetingType: 'KESISWAAN',
    date: '2026-09-18',
    startTime: '10:00',
    endTime: '11:45',
    location: 'Ruang Guru Terpadu',
    leaderName: 'Ahmad Fauzi, S.Pd (Wakasek Kesiswaan)',
    secretaryName: 'Nurul Hidayati, S.Pd',
    attendeesSummary: 'Wakasek Kesiswaan, Pembina OSIS, dan Seluruh Wali Kelas 7-12',
    roughNotes: `- Poin kebaikan dan kedisiplinan siswa hrs rutin diisi lewat menu baru
- Wali kelas wajib followup siswa yg punya poin pelanggaran > 30
- Ekstrakurikuler wajib pramuka hari jumat sore jam 14.30
- Lomba FLS2N dan O2SN tingkat rayon seleksi minggu depan pic pak hendra
- Sosialisasi tata tertib seragam sekolah sepatu hitam polos`,
    formattedContent: {
      executiveSummary:
        'Koordinasi kesiswaan menekankan sinkronisasi pencatatan poin kebaikan dan kedisiplinan siswa secara harian di aplikasi oleh seluruh wali kelas dan guru pengajar, guna mewujudkan iklim sekolah yang aman, santun, dan berprestasi.',
      agendaPoints: [
        'Optimalisasi fitur input Poin Kebaikan & Kedisiplinan Siswa di Smart Absensi',
        'Standar Operasional Penanganan Siswa dengan akumulasi pelanggaran tata tertib',
        'Jadwal pembinaan ekstrakurikuler wajib Gerakan Pramuka',
        'Persiapan seleksi kontingen sekolah pada ajang FLS2N dan O2SN tingkat Rayon',
      ],
      keyDecisions: [
        'Wali kelas diwajibkan melakukan pemanggilan orang tua apabila siswa mencapai akumulasi poin minus di atas 30.',
        'Guru mata pelajaran berhak memberikan +5 poin apresiasi kebaikan bagi siswa yang menunjukkan integritas dan keteladanan di kelas.',
        'Kegiatan Pramuka wajib dilaksanakan setiap hari Jumat pukul 14.30 - 16.30 WIB.',
      ],
      actionItems: [
        {
          id: 'act_seed_4',
          task: 'Rekapitulasi berkas rekam disiplin siswa bermasalah untuk konseling khusus',
          pic: 'Guru BK & Seluruh Wali Kelas',
          deadline: '22 September 2026',
          status: 'COMPLETED',
        },
        {
          id: 'act_seed_5',
          task: 'Pendaftaran delegasi siswa untuk seleksi FLS2N & O2SN',
          pic: 'Hendra Setiawan, S.Pd (Pembina OSIS)',
          deadline: '25 September 2026',
          status: 'COMPLETED',
        },
      ],
      additionalNotes:
        'Sinergi komunikasi dengan wali murid diharapkan mengutamakan pendekatan persuasif dan edukatif.',
    },
    status: 'PUBLISHED',
    sensitivity: 'PUBLIC_STAFF',
    version: 1,
    readBy: ['usr_guru_sample'],
    createdByUserId: 'usr_admin_master',
    createdByName: 'Wakasek Kesiswaan',
    createdAt: '2026-09-18T12:00:00.000Z',
    updatedAt: '2026-09-18T12:00:00.000Z',
  },
];

function summaryToMinuteStub(summary: MeetingMinuteSummary, existingLocal?: MeetingMinute): MeetingMinute {
  const sameRevision =
    existingLocal &&
    !existingLocal.isSummaryOnly &&
    (existingLocal.version || 1) === (summary.version || 1) &&
    existingLocal.updatedAt === summary.updatedAt;

  if (sameRevision && existingLocal) {
    return {
      ...existingLocal,
      readBy: Array.isArray(summary.readBy) ? summary.readBy : existingLocal.readBy,
      status: summary.status,
      sensitivity: summary.sensitivity,
      lockedAt: summary.lockedAt ?? null,
      docNo: summary.docNo ?? null,
      isSummaryOnly: false,
    };
  }

  return {
    id: summary.id,
    title: summary.title,
    meetingType: summary.meetingType,
    date: summary.date,
    startTime: summary.startTime,
    endTime: summary.endTime,
    location: summary.location,
    leaderName: summary.leaderName,
    secretaryName: summary.secretaryName,
    attendeesSummary: summary.attendeesSummary,
    roughNotes: '',
    formattedContent: {
      executiveSummary: summary.executiveSummary,
      agendaPoints: [],
      keyDecisions: [],
      actionItems: [],
    },
    status: summary.status,
    sensitivity: summary.sensitivity,
    version: summary.version,
    lockedAt: summary.lockedAt ?? null,
    docNo: summary.docNo ?? null,
    readBy: Array.isArray(summary.readBy) ? summary.readBy : [],
    createdByUserId: summary.createdByUserId,
    createdByName: summary.createdByName,
    createdAt: summary.createdAt,
    updatedAt: summary.updatedAt,
    isSummaryOnly: true,
  };
}

export class MeetingMinutesRepository {
  private static isSyncing = false;

  private static sortMinutes(list: MeetingMinute[]): MeetingMinute[] {
    return [...list].sort((a, b) => {
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateCmp !== 0) return dateCmp;
      return String(b.startTime || '').localeCompare(String(a.startTime || ''));
    });
  }

  /**
   * Retrieves cached meeting minutes from localStorage (seed demo only if completely uninitialized).
   */
  public static getAllMinutes(): MeetingMinute[] {
    if (typeof window === 'undefined') return SEED_MINUTES.filter((m) => !m.deletedAt);

    try {
      const stored = localStorage.getItem(MEETING_MINUTES_STORAGE_KEY);
      if (stored !== null) {
        const parsed: MeetingMinute[] = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return this.sortMinutes(parsed.filter((m) => !m.deletedAt));
        }
      }
    } catch (err) {
      console.warn('Failed to parse meeting minutes from storage:', err);
    }

    this.saveToStorage(SEED_MINUTES);
    return SEED_MINUTES;
  }

  /**
   * Fetches slim meeting minute summaries from authenticated server proxy/provider.
   * Does NOT blindly re-upload local deleted records (prevents zombie resurrection).
   */
  public static async fetchAndSyncMinutes(): Promise<MeetingMinute[]> {
    if (this.isSyncing) return this.getAllMinutes();
    this.isSyncing = true;

    try {
      const provider = ProviderFactory.getProvider();
      const localMap = new Map(this.getAllMinutes().map((m) => [m.id, m]));

      let reconciled: MeetingMinute[] = [];
      if (typeof provider.getMeetingMinutesSummaries === 'function') {
        const summaries = await provider.getMeetingMinutesSummaries();
        reconciled = summaries.map((s) => summaryToMinuteStub(s, localMap.get(s.id)));
      } else {
        const cloudMinutes = await provider.getMeetingMinutes();
        reconciled = cloudMinutes.filter((m) => !m.deletedAt);
      }

      const sorted = this.sortMinutes(reconciled);
      this.saveToStorage(sorted);
      this.dispatchUpdateEvent();
      return sorted;
    } catch (err) {
      console.warn('Error during fetchAndSyncMinutes:', err);
      return this.getAllMinutes();
    } finally {
      this.isSyncing = false;
    }
  }

  /**
   * Fetches full detail of a single meeting minute (with L1 cache & dedupe on provider).
   */
  public static async fetchMinuteDetail(minuteId: string): Promise<MeetingMinute | null> {
    if (!minuteId) return null;
    const provider = ProviderFactory.getProvider();

    let detail: MeetingMinute | null = null;
    if (typeof provider.getMeetingMinuteDetail === 'function') {
      detail = await provider.getMeetingMinuteDetail(minuteId);
    } else {
      const all = await provider.getMeetingMinutes();
      detail = all.find((m) => m.id === minuteId && !m.deletedAt) || null;
    }

    if (!detail) {
      // Remove stale deleted record from local storage if it was deleted remotely
      const current = this.getAllMinutes();
      const filtered = current.filter((m) => m.id !== minuteId);
      if (filtered.length !== current.length) {
        this.saveToStorage(filtered);
        this.dispatchUpdateEvent();
      }
      return null;
    }

    const hydrated: MeetingMinute = { ...detail, isSummaryOnly: false };
    const current = this.getAllMinutes();
    const idx = current.findIndex((m) => m.id === hydrated.id);
    if (idx >= 0) {
      current[idx] = hydrated;
    } else {
      current.unshift(hydrated);
    }
    this.saveToStorage(this.sortMinutes(current));
    this.dispatchUpdateEvent();
    return hydrated;
  }

  /**
   * Realtime postgres_changes subscription is disabled in Wave 1 (Zero-Anon & Log Ingestion protection).
   */
  public static initRealtimeSubscription(): () => void {
    return () => {};
  }

  /**
   * Get single meeting minute by ID from local cache.
   */
  public static getMinuteById(id: string): MeetingMinute | null {
    const all = this.getAllMinutes();
    return all.find((m) => m.id === id && !m.deletedAt) || null;
  }

  /**
   * Save (create or update) a meeting minute by awaiting authoritative server/provider persistence.
   */
  public static async saveMinute(minute: MeetingMinute): Promise<MeetingMinute> {
    const provider = ProviderFactory.getProvider();
    const saved = await provider.saveMeetingMinute(minute);

    const normalized: MeetingMinute = { ...saved, isSummaryOnly: false };
    const all = this.getAllMinutes();
    const existingIndex = all.findIndex((m) => m.id === normalized.id);

    if (existingIndex >= 0) {
      all[existingIndex] = normalized;
    } else {
      all.unshift(normalized);
    }

    this.saveToStorage(this.sortMinutes(all));
    this.dispatchUpdateEvent();
    return normalized;
  }

  /**
   * Create a new minute from DTO enforcing default DRAFT status for non-leadership creators.
   */
  public static async createMinute(
    dto: CreateMeetingMinuteDTO,
    authorUser: { id: string; full_name?: string; role?: string }
  ): Promise<MeetingMinute> {
    const nowIso = new Date().toISOString();
    const canFinalize = isLeadershipRole(authorUser.role);
    const resolvedStatus = canFinalize ? dto.status || 'FINAL' : 'DRAFT';
    const resolvedSensitivity = canFinalize
      ? dto.sensitivity || 'PUBLIC_STAFF'
      : 'PUBLIC_STAFF';

    const newMinute: MeetingMinute = {
      id: `min_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      title: dto.title.trim(),
      meetingType: dto.meetingType,
      date: dto.date,
      startTime: dto.startTime,
      endTime: dto.endTime,
      location: dto.location.trim() || 'Ruang Pertemuan Sekolah',
      leaderName: dto.leaderName.trim() || 'Pimpinan Rapat',
      secretaryName: dto.secretaryName.trim() || authorUser.full_name || 'Notulis',
      attendeesSummary: dto.attendeesSummary?.trim(),
      attendeesList: dto.attendeesList,
      roughNotes: dto.roughNotes.trim(),
      formattedContent: {
        executiveSummary: dto.formattedContent?.executiveSummary || '',
        agendaPoints: dto.formattedContent?.agendaPoints || [],
        keyDecisions: dto.formattedContent?.keyDecisions || [],
        actionItems: dto.formattedContent?.actionItems || [],
        additionalNotes: dto.formattedContent?.additionalNotes || '',
      },
      status: resolvedStatus,
      sensitivity: resolvedSensitivity,
      version: 1,
      lockedAt: resolvedStatus === 'FINAL' || resolvedStatus === 'PUBLISHED' ? nowIso : null,
      readBy: [authorUser.id],
      createdByUserId: authorUser.id,
      createdByName: authorUser.full_name || 'Pencatat',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    return this.saveMinute(newMinute);
  }

  /**
   * Mark a minute as read by a teacher/user via dedicated atomic endpoint.
   */
  public static async markAsRead(minuteId: string, userId: string): Promise<void> {
    if (!userId || !minuteId) return;
    const provider = ProviderFactory.getProvider();

    let nextReadBy: string[] | null = null;
    if (typeof provider.markMeetingMinuteRead === 'function') {
      nextReadBy = await provider.markMeetingMinuteRead(minuteId);
    }

    const all = this.getAllMinutes();
    const idx = all.findIndex((m) => m.id === minuteId);
    if (idx < 0) return;

    const current = all[idx];
    const resolvedReads = nextReadBy ?? Array.from(new Set([...(current.readBy || []), userId]));
    all[idx] = { ...current, readBy: resolvedReads };
    this.saveToStorage(all);
    this.dispatchUpdateEvent();
  }

  /**
   * Toggle action item status via dedicated atomic endpoint.
   */
  public static async toggleActionItem(minuteId: string, actionItemId: string): Promise<void> {
    const provider = ProviderFactory.getProvider();
    let result: { status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED'; updatedAt?: string; version?: number } | null = null;

    if (typeof provider.toggleMeetingActionItem === 'function') {
      result = await provider.toggleMeetingActionItem(minuteId, actionItemId);
    }

    const all = this.getAllMinutes();
    const idx = all.findIndex((m) => m.id === minuteId);
    if (idx < 0) return;

    const minute = all[idx];
    const actionItems = [...(minute.formattedContent?.actionItems || [])];
    const itemIdx = actionItems.findIndex((a) => a.id === actionItemId);
    if (itemIdx >= 0) {
      const nextStatus =
        result?.status ?? (actionItems[itemIdx].status === 'COMPLETED' ? 'PENDING' : 'COMPLETED');
      actionItems[itemIdx] = { ...actionItems[itemIdx], status: nextStatus };
      all[idx] = {
        ...minute,
        formattedContent: { ...minute.formattedContent, actionItems },
        updatedAt: result?.updatedAt || minute.updatedAt,
        version: result?.version ?? minute.version,
      };
      this.saveToStorage(all);
      this.dispatchUpdateEvent();
    }
  }

  /**
   * Lock or unlock a meeting minute (ADMIN / KEPSEK only).
   */
  public static async lockMinute(minuteId: string, mode: 'LOCK' | 'UNLOCK'): Promise<MeetingMinute> {
    const provider = ProviderFactory.getProvider();
    if (typeof provider.lockMeetingMinute !== 'function') {
      throw new Error('Provider tidak mendukung penguncian risalah.');
    }
    const updated = await provider.lockMeetingMinute(minuteId, mode);
    const hydrated: MeetingMinute = { ...updated, isSummaryOnly: false };
    const all = this.getAllMinutes();
    const idx = all.findIndex((m) => m.id === hydrated.id);
    if (idx >= 0) {
      all[idx] = hydrated;
    } else {
      all.unshift(hydrated);
    }
    this.saveToStorage(this.sortMinutes(all));
    this.dispatchUpdateEvent();
    return hydrated;
  }

  /**
   * Delete a meeting minute by ID (awaits authoritative server/provider confirmation).
   */
  public static async deleteMinute(minuteId: string): Promise<boolean> {
    const provider = ProviderFactory.getProvider();
    const deleted = await provider.deleteMeetingMinute(minuteId);
    if (!deleted) return false;

    const all = this.getAllMinutes();
    const filtered = all.filter((m) => m.id !== minuteId);
    this.saveToStorage(filtered);
    this.dispatchUpdateEvent();
    return true;
  }

  /**
   * Issues an official document QR signature token for finalized minutes.
   */
  public static async issueDocToken(minuteId: string) {
    const provider = ProviderFactory.getProvider();
    if (typeof provider.issueMeetingDocToken !== 'function') {
      return null;
    }
    return provider.issueMeetingDocToken(minuteId);
  }

  /**
   * Export formatted meeting minute as clean official text for sharing (WhatsApp / Print), strictly without emojis.
   */
  public static exportAsText(minute: MeetingMinute): string {
    const f = minute.formattedContent;
    const agendaLines = (f.agendaPoints || []).map((p, i) => `${i + 1}. ${p}`).join('\n');
    const decisionLines = (f.keyDecisions || []).map((k, i) => `${i + 1}. ${k}`).join('\n');
    const actionLines = (f.actionItems || [])
      .map(
        (a) =>
          `[${a.status === 'COMPLETED' ? 'SELESAI' : 'TUGAS'}] ${a.task}\n   * PIC: ${a.pic}${
            a.deadline ? ` | Target: ${a.deadline}` : ''
          }`
      )
      .join('\n\n');

    const statusBadge = isMinuteFinalStatus(minute.status) ? 'DISAHKAN (FINAL)' : 'DRAF SEMENTARA';
    const attendanceText = summarizeMeetingAttendees(minute.attendeesList, minute.attendeesSummary);

    return `*RISALAH RESMI RAPAT SEKOLAH*
*${minute.title.toUpperCase()}*
Status Dokumen: ${statusBadge}

*Hari / Tanggal:* ${formatMeetingDateWib(minute.date)}
*Waktu:* ${minute.startTime} - ${minute.endTime} WIB
*Tempat:* ${minute.location}
*Pimpinan Rapat:* ${minute.leaderName}
*Notulis:* ${minute.secretaryName}
*Kehadiran:* ${attendanceText}
--------------------
*RINGKASAN EKSEKUTIF*
${f.executiveSummary}

*POIN PEMBAHASAN*
${agendaLines || '-'}

*KEPUTUSAN RESMI RAPAT*
${decisionLines || '-'}

*TINDAK LANJUT & PENANGGUNG JAWAB (PIC)*
${actionLines || '- Tidak ada tindak lanjut khusus -'}

${f.additionalNotes ? `*CATATAN TAMBAHAN*\n${f.additionalNotes}\n` : ''}--------------------
_Dicatat resmi melalui Smart Absensi Notulen AI_`;
  }

  private static saveToStorage(data: MeetingMinute[]): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(MEETING_MINUTES_STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      console.warn('Failed to save meeting minutes to localStorage:', e);
    }
  }

  private static dispatchUpdateEvent(): void {
    if (typeof window === 'undefined') return;
    try {
      window.dispatchEvent(new CustomEvent(MEETING_MINUTES_UPDATED_EVENT));
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: MEETING_MINUTES_STORAGE_KEY,
        })
      );
    } catch {
      // ignore
    }
  }
}
