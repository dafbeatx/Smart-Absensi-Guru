/**
 * CANONICAL PROCTOR CODES — KODE PENGAWAS RESMI
 *
 * Daftar kode pengawas permanen berdasarkan urutan resmi sekolah.
 * Selalu gunakan lookup ini sebelum fallback ke kode sekuensial AI.
 *
 * Sumber: Daftar resmi yang ditetapkan oleh administrasi sekolah.
 */

export interface CanonicalProctorEntry {
  /** Kode pengawas resmi (1–13) */
  code: number;
  /** Pola regex untuk mencocokkan nama lengkap guru (case-insensitive) */
  pattern: RegExp;
  /** Nama kunci pendek untuk referensi */
  nameKey: string;
}

/**
 * Daftar kode pengawas kanonik — JANGAN diubah tanpa keputusan resmi.
 * Urutan dan kode ini ditetapkan permanen oleh administrasi sekolah.
 */
export const CANONICAL_PROCTOR_CODES: CanonicalProctorEntry[] = [
  { code: 1,  nameKey: 'usfar',         pattern: /usfar/i },
  { code: 2,  nameKey: 'qodi',          pattern: /qod[io]/i },
  { code: 3,  nameKey: 'nurul',         pattern: /nurul\s*farhiy/i },
  { code: 4,  nameKey: 'fitri',         pattern: /fitri\s*ani/i },
  { code: 5,  nameKey: 'windi',         pattern: /\bwindi\b/i },
  { code: 6,  nameKey: 'mira',          pattern: /mira\s*nurdi/i },
  { code: 7,  nameKey: 'iqbal',         pattern: /iqbal/i },
  { code: 8,  nameKey: 'adi',           pattern: /\badi\s*prasetyo/i },
  { code: 9,  nameKey: 'septi',         pattern: /septi/i },
  { code: 10, nameKey: 'widianingsih',  pattern: /widianingsih/i },
  { code: 11, nameKey: 'dafa',          pattern: /dafa/i },
  { code: 12, nameKey: 'mawar',         pattern: /mawar/i },
  { code: 13, nameKey: 'ridho',         pattern: /ridho/i },
];

/**
 * Mencari kode pengawas kanonik berdasarkan nama lengkap guru.
 *
 * @param fullName - Nama lengkap guru (dari database / AI output)
 * @returns Kode numerik (1–13) jika ditemukan, atau `null` jika tidak ada di daftar.
 *
 * @example
 * resolveCanonicalProctorCode('Muhammad Iqbal Gustiawan, S.Pd') // → 7
 * resolveCanonicalProctorCode('Widianingsih, S.I., G.r')        // → 10
 * resolveCanonicalProctorCode('Guru Tidak Dikenal')             // → null
 */
export function resolveCanonicalProctorCode(fullName: string): number | null {
  if (!fullName) return null;
  const name = fullName.trim();
  const entry = CANONICAL_PROCTOR_CODES.find(e => e.pattern.test(name));
  return entry ? entry.code : null;
}

/**
 * Versi string dengan zero-padding dua digit: "01", "07", "13".
 * Cocok untuk tampilan di matriks dan legenda.
 */
export function resolveCanonicalProctorCodeStr(fullName: string): string | null {
  const code = resolveCanonicalProctorCode(fullName);
  return code !== null ? String(code).padStart(2, '0') : null;
}
