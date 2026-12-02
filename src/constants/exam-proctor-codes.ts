/**
 * CANONICAL PROCTOR CODES — KODE PENGAWAS RESMI
 *
 * Daftar kode pengawas permanen berdasarkan urutan resmi sekolah (01 s.d. 13).
 * Selalu gunakan lookup ini sebelum fallback ke kode sekuensial dinamis.
 *
 * Catatan Khusus:
 * - Kode 01 (usfar) -> Farhan Sopian Sahid, S.Pd.I (Kepala Sekolah)
 * - Kode 05 (windi) -> Windiani, S.E., G.r (Bu Windi / Bendahara Sekolah)
 * Keduanya tetap dimunculkan pada daftar kode pengawas meskipun tidak terjawal menjaga ruang,
 * sehingga penomoran (1..13) dan kode pengawas (01..13) selalu tampil utuh dan berurutan.
 */

export interface CanonicalProctorEntry {
  /** Kode pengawas resmi (1–13) */
  code: number;
  /** Kode pengawas 2 digit ("01"–"13") */
  codeStr: string;
  /** Pola regex untuk mencocokkan nama lengkap / panggilan guru (case-insensitive) */
  pattern: RegExp;
  /** Nama kunci pendek untuk referensi */
  nameKey: string;
  /** User ID resmi di database / SEED_USERS */
  defaultUserId: string;
  /** Nama lengkap resmi beserta gelar */
  defaultFullName: string;
  /** Mata pelajaran / jabatan fallback bila profil belum mengisi teaching_assignment */
  defaultSubject: string;
}

/**
 * Daftar kode pengawas kanonik — JANGAN diubah tanpa keputusan resmi.
 * Urutan dan kode ini ditetapkan permanen oleh administrasi sekolah.
 */
export const CANONICAL_PROCTOR_CODES: CanonicalProctorEntry[] = [
  {
    code: 1,
    codeStr: '01',
    nameKey: 'usfar',
    pattern: /usfar|farhan(\s+sopian)?/i,
    defaultUserId: 'usr_kepsek_002',
    defaultFullName: 'Farhan Sopian Sahid, S.Pd.I',
    defaultSubject: 'Kepala Sekolah',
  },
  {
    code: 2,
    codeStr: '02',
    nameKey: 'qodi',
    pattern: /qod[io]|qodiatul/i,
    defaultUserId: 'usr_op_002',
    defaultFullName: 'Qodiatul Asrof Ramadhoni, S.E., G.r',
    defaultSubject: 'IPS – Ilmu Pengetahuan Sosial',
  },
  {
    code: 3,
    codeStr: '03',
    nameKey: 'nurul',
    pattern: /nurul\s*fa[rh]+iy|^nurul$/i,
    defaultUserId: 'usr_guru_006',
    defaultFullName: 'Nurul Farhiya, S.Pd., G.r',
    defaultSubject: 'PP – Pendidikan Pancasila',
  },
  {
    code: 4,
    codeStr: '04',
    nameKey: 'fitri',
    pattern: /\bfitri\s*(?:ani\s*)?rahayu\b|\bfitriani\s+rahayu\b|^fitri$/i,
    defaultUserId: 'usr_guru_005',
    defaultFullName: 'Fitri Ani Rahayu, S.Mat',
    defaultSubject: 'MTK – Matematika',
  },
  {
    code: 5,
    codeStr: '05',
    nameKey: 'windi',
    pattern: /windian|\bwindi\b/i,
    defaultUserId: 'usr_guru_008',
    defaultFullName: 'Windiani, S.E., G.r',
    defaultSubject: 'Bendahara Sekolah',
  },
  {
    code: 6,
    codeStr: '06',
    nameKey: 'mira',
    pattern: /mira\s*nurdi|^mira$/i,
    defaultUserId: 'usr_guru_004',
    defaultFullName: 'Mira Nurdianti, S.Pd',
    defaultSubject: 'B. Arab – Bahasa Arab, PAI – Pendidikan Agama Islam',
  },
  {
    code: 7,
    codeStr: '07',
    nameKey: 'iqbal',
    pattern: /iqbal/i,
    defaultUserId: 'usr_guru_002',
    defaultFullName: 'Muhammad Iqbal Gustiawan, S.Pd., G.r',
    defaultSubject: 'Hadits',
  },
  {
    code: 8,
    codeStr: '08',
    nameKey: 'adi',
    pattern: /\badi\s*prase?t[iy]?o\b|^adi$/i,
    defaultUserId: 'usr_guru_003',
    defaultFullName: 'Adi Prasetyo, S.Pd., G.r',
    defaultSubject: 'B. Inggris – Bahasa Inggris',
  },
  {
    code: 9,
    codeStr: '09',
    nameKey: 'septi',
    pattern: /septi/i,
    defaultUserId: 'usr_guru_007',
    defaultFullName: 'Septi Nur Aeni, S.E',
    defaultSubject: 'B. Indonesia – Bahasa Indonesia',
  },
  {
    code: 10,
    codeStr: '10',
    nameKey: 'widianingsih',
    pattern: /widianingsih/i,
    defaultUserId: 'usr_guru_009',
    defaultFullName: 'Widianingsih, S.Si., G.r',
    defaultSubject: 'IPA – Ilmu Pengetahuan Alam',
  },
  {
    code: 11,
    codeStr: '11',
    nameKey: 'dafa',
    pattern: /dafa/i,
    defaultUserId: 'usr_admin_001',
    defaultFullName: 'Dafa Maulana, S.Pd',
    defaultSubject: 'Informatika',
  },
  {
    code: 12,
    codeStr: '12',
    nameKey: 'mawar',
    pattern: /mawar/i,
    defaultUserId: 'usr_guru_010',
    defaultFullName: 'Mawar Andinia, S.Pd., G.r',
    defaultSubject: "BTQ – Baca Tulis Al-Qur'an",
  },
  {
    code: 13,
    codeStr: '13',
    nameKey: 'ridho',
    pattern: /ridho/i,
    defaultUserId: 'usr_1786512137742',
    defaultFullName: 'Ridho Maulana Al Farizi',
    defaultSubject: 'Akhlak lil Banin',
  },
];

/**
 * Kode kanonik yang selalu wajib tampil di legenda daftar kode pengawas meskipun tidak terjadwal di ruang:
 * - 01: Farhan Sopian Sahid, S.Pd.I
 * - 05: Windiani, S.E., G.r (Bu Windi)
 */
export const MANDATORY_LEGEND_PROCTOR_CODES: readonly number[] = [1, 5];

/**
 * Mengembalikan entri kanonik yang wajib tampil pada daftar legenda kode pengawas.
 */
export function getMandatoryLegendProctors(): CanonicalProctorEntry[] {
  return CANONICAL_PROCTOR_CODES.filter((e) =>
    MANDATORY_LEGEND_PROCTOR_CODES.includes(e.code)
  );
}

/**
 * Mencari entri kode pengawas kanonik berdasarkan nama guru dan/atau userId.
 */
export function findCanonicalProctorEntry(
  fullName?: string | null,
  userId?: string | null
): CanonicalProctorEntry | null {
  const cleanId = (userId || '').trim();
  const cleanName = (fullName || '').trim();

  if (cleanName) {
    const byName = CANONICAL_PROCTOR_CODES.find((e) => e.pattern.test(cleanName));
    if (byName) return byName;
  }

  if (cleanId) {
    const byId = CANONICAL_PROCTOR_CODES.find((e) => e.defaultUserId === cleanId);
    if (byId) return byId;
  }

  return null;
}

/**
 * Mencari kode pengawas kanonik berdasarkan nama lengkap guru (dan opsional userId).
 *
 * @param fullName - Nama lengkap guru (dari database / AI output)
 * @param userId - Opsional userId sebagai fallback pencocokan
 * @returns Kode numerik (1–13) jika ditemukan, atau `null` jika tidak ada di daftar.
 */
export function resolveCanonicalProctorCode(
  fullName?: string | null,
  userId?: string | null
): number | null {
  const entry = findCanonicalProctorEntry(fullName, userId);
  return entry ? entry.code : null;
}

/**
 * Versi string dengan zero-padding dua digit: "01", "07", "13".
 * Cocok untuk tampilan di matriks dan legenda.
 */
export function resolveCanonicalProctorCodeStr(
  fullName?: string | null,
  userId?: string | null
): string | null {
  const code = resolveCanonicalProctorCode(fullName, userId);
  return code !== null ? String(code).padStart(2, '0') : null;
}

/**
 * Daftar kanonik Jadwal Ngawas di Kantor resmi untuk ASAS Ganjil 2026/2027.
 */
export const CANONICAL_ASAS_OFFICE_SUPERVISORS_FALLBACK: ReadonlyArray<{
  dayName: string;
  date: string;
  supervisorName: string;
}> = [
  { dayName: 'Senin', date: '2026-12-07', supervisorName: 'Bu Mira' },
  { dayName: 'Selasa', date: '2026-12-08', supervisorName: 'Bu Dini' },
  { dayName: 'Rabu', date: '2026-12-09', supervisorName: 'Bu Septi' },
  { dayName: 'Kamis', date: '2026-12-10', supervisorName: 'Pa Dafa' },
  { dayName: 'Jumat', date: '2026-12-11', supervisorName: 'Bu Mira dan Bu Septi' },
];
