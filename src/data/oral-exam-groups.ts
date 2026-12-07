import type { UserProfile } from '../types/database.types';
import {
  DEFAULT_BAHASA_CRITERIA,
  DEFAULT_BTQ_CRITERIA,
  getOralExamSessionTrack,
  normalizeBtqScope,
  type OralExamAssignment,
  type OralExamAssignmentStudent,
  type OralExamSession,
  type OralExamStudentRecord,
} from '../types/oral-exam.types';

/**
 * SMART ABSENSI GURU - KELOMPOK PENGUJI & PESERTA UJIAN LISAN RESMI
 * Sumber pembagian resmi sekolah (12 Kelompok Penguji across Ruang 01–05 & Ruang SMA:
 * 121 Peserta SMP Ruang 01–05 + 23 Peserta SMA masing-masing pada Qodiatul Asrof [Bahasa] & Ust. Farhan [BTQ]).
 */

export interface OfficialOralExamGroup {
  id: string;
  examinerName: string;
  roomNumber: string;
  className: string;
  examTracks?: OralExamAssignment['examTracks'];
  bahasaScope?: OralExamAssignment['bahasaScope'];
  btqScope?: OralExamAssignment['btqScope'];
  students: Array<{
    studentId: string;
    studentName: string;
  }>;
}

const buildGroupStudents = (groupId: string, names: readonly string[]) =>
  names.map((fullName, idx) => ({
    studentId: `${groupId}_s${String(idx + 1).padStart(2, '0')}`,
    studentName: fullName,
  }));

export const OFFICIAL_SMA_ORAL_STUDENT_NAMES: readonly string[] = [
  'Arnesta Hadiwinata',
  'Awulia Solihatun Zahwa',
  'Eviana',
  'Fadli Adriansyah',
  'Fahira Mutiara Asyfa',
  'Hayatussifa',
  'Intan Cahyani Putri Azzahra',
  'Kessya Syifaur Rohmah',
  'M. Fazril Faturrahman',
  'M. Rizki Zaelani',
  'M. Sayyid Agil',
  'Muhamad Tahfidz',
  'Mutiara',
  'Nazwatunnisa',
  'Nihawanda Nadzira',
  'Nur Azizah Sobihah',
  'Nyimas Rani Rahmawati',
  'Putri Wieke Deprianti',
  'Quennesa Sabaniah Haryani',
  'Sandra Putri',
  'Silfia Riani',
  'Siti Nurasiah',
  'Winarsih Trinafiska Putri',
  'Zakii Ahmad Alfaridzi',
];

export const ORAL_EXAM_OFFICIAL_GROUPS: OfficialOralExamGroup[] = [
  {
    id: 'oral_grp_01_adi',
    examinerName: 'Adi Prasetyo, S.Pd',
    roomNumber: 'Ruang 01',
    className: '7',
    students: buildGroupStudents('oral_grp_01_adi', [
      'Afhtar Shakil',
      'Akbar Azhi Mughni',
      'Al-Dafi Putra Asyabani',
      'Fatturahman Rangga',
      'Hanifah Al-Qusyari',
      'Ifham Fathar Mubarok',
      'Muhamad Ardhiansyah',
      'Muhamad Ibnu Zikra',
      'Muhamad Milan Azka',
      'Muhamad Ridwan Aulah',
      'Muhammad Hamdan Zulfan',
      'Gibran Syair Ramadhan',
    ]),
  },
  {
    id: 'oral_grp_02_fitri',
    examinerName: 'Fitri Ani Rahayu, S.Mat',
    roomNumber: 'Ruang 01',
    className: '7',
    students: buildGroupStudents('oral_grp_02_fitri', [
      'Adiba Khansa Az-Zahra',
      'Carisa Cania Maryam',
      'Delisa Qeren Surfina',
      'Fitriani Azahra',
      'Hilya Himmatul Aliyah',
      'Keisha Putri Eliana',
      'Kinara Azzahra',
      'Naira Rubbiatul Hikmah',
      'Nazma Maratun Solihah',
      'Muhammad Rian',
    ]),
  },
  {
    id: 'oral_grp_03_nurul',
    examinerName: 'Nurul Farhiyah, S.Pd',
    roomNumber: 'Ruang 01',
    className: '7',
    students: buildGroupStudents('oral_grp_03_nurul', [
      'Muhammad Nabiel Alqarani',
      'Sela Mutia Nur Azimah',
      'Shirin Fatina Jasmin',
      'Siti Nadipatul Mala',
      "Sya'datun Nisa",
      'Tasya Nurasri Setiawan',
      'Viodora Shakila Nur Zafira',
      'Zahrofal Maula',
      'Ratu Siti Maghfiroh',
      'Siti Hana',
    ]),
  },
  {
    id: 'oral_grp_04_widianingsih',
    examinerName: 'Widianingsih, S.Si',
    roomNumber: 'Ruang 02',
    className: '8A',
    students: buildGroupStudents('oral_grp_04_widianingsih', [
      'Amanda Hasna Mirza',
      'Bilqis Ainunnisa',
      'Caskia Aprilian',
      'Kirana Aura Anwarudin',
      'Najwa Nur Fadillah',
      'Natasya Kholifah',
      'Radisti Putri Riyanti',
      'Riska Liana Hakim',
      'Santika',
      'Siti Rukoyah',
      'Suci Rahmawati',
      'Tasyira Afifah',
      'Wanda Indriani',
      'Yola Aulia',
      'Yuna Handayani',
    ]),
  },
  {
    id: 'oral_grp_05_iqbal',
    examinerName: 'Muhamad Iqbal Gustiawan, S.Pd',
    roomNumber: 'Ruang 04',
    className: '8B',
    students: buildGroupStudents('oral_grp_05_iqbal', [
      'Abila Yazid Rizaki',
      'Adrian Putra Nugraha',
      'Afnan Syakir Azzakwan',
      'Fakih Sirojul Mufthi',
      'Fardan Hanif',
      'Fauzi Fadilah',
      'Ferdiansyah',
      'Leonel Putra Pratama',
      'Luthfi Aditia',
      'M. Akbar Nurrizki',
      'M. Firdaus Akbar',
      'M. Gibran Al Habsyi',
      'M. Khoirul Azam',
      'M. Raka Aditia',
      'Marvhel Putra Ihsanul Alim',
    ]),
  },
  {
    id: 'oral_grp_06_dafa',
    examinerName: 'Dafa Maulana, S.Pd',
    roomNumber: 'Ruang 04',
    className: '8B',
    students: buildGroupStudents('oral_grp_06_dafa', [
      'Muhammad Adwa al Fatah',
      'Muhammad Alfajri',
      'Muhammad Galih Hakiki',
      'Muhammad Hafidz Tri H',
      'Muhammad Ilham Azzikra',
      'Muhammad Kahril Zibran',
      'Muhammad Mussyaf Ikramuddin',
      'Muhammad Rizal Pratama',
      'Muhammad Ziban al Abror',
      'Nafil Khairil',
      'Romadhoni',
      'Satria Aqilla Purnama',
      'Syahrul Fauzan',
      'Yusuf Saputra',
      'Muhamad Nazriel Adha',
    ]),
  },
  {
    id: 'oral_grp_07_mira',
    examinerName: 'Mira Nurdianti, S.Pd',
    roomNumber: 'Ruang 03',
    className: '9A',
    students: buildGroupStudents('oral_grp_07_mira', [
      'Adelia Zafirah Bilqiz',
      'Ajeng Alifatul Khoir',
      'Alika Sayla Indriliawan',
      'Amanda Sinta Rahman',
      'Azzahra Ashila Rohmah',
      'Beryl Callysta Al Vina',
      'Fuji Hikmah',
      'Najwa Putri Az Zahwa',
      'Nasywa Auliul Kamilah',
      'Nenden Sekar Arum',
    ]),
  },
  {
    id: 'oral_grp_08_septi',
    examinerName: 'Septi Nur Aeni, S.E',
    roomNumber: 'Ruang 03',
    className: '9A',
    students: buildGroupStudents('oral_grp_08_septi', [
      'Putri Hafsoh Rabani',
      'Rahma Nur Alipah',
      'Refna Napisa',
      'Reni Keyla',
      'Salwa Nailatul Putri',
      'Septi Mujianti',
      'Sifa Nurkhalifah',
      'Siti Najwa Al Zajira',
      'Syarifa Lutfiana',
      'Tiya Apriyani',
    ]),
  },
  {
    id: 'oral_grp_09_ridho',
    examinerName: 'Ridho Maulana Al Farizi',
    roomNumber: 'Ruang 05',
    className: '9B',
    students: buildGroupStudents('oral_grp_09_ridho', [
      'Andika Pratama',
      'Ariiq Safwaan Al Barraq',
      'Azpia Mauludin Ilham',
      'Fairuz Prasetya',
      'Fariz Abqori Maulana',
      'Fitra Ramadhan',
      'M. Azka Pratama',
      'Muhamad Ainul Yaqin',
      'Muhamad Alfin',
      'Muhamad Saepul Amri',
      'Muhamad Sandi Alfatih',
      'Muhammad Akmalludin Maulana',
    ]),
  },
  {
    id: 'oral_grp_10_mawar',
    examinerName: 'Mawar Andinia, S.Pd',
    roomNumber: 'Ruang 05',
    className: '9B',
    students: buildGroupStudents('oral_grp_10_mawar', [
      'Muhammad Aqiel Ardhabilly',
      'Muhamad Nurdin',
      'Muhamad Rafa',
      'Muhammad Raffa Julyana. R',
      'Muhammad Revan Al-Asqolani',
      'Muhammad Syahrul Adi Putra',
      'Nazrul Ilham',
      'Ridho Permana',
      'Sonaji',
      'Syarif Alamsyah',
      'Wildan Khoer Basuki',
      'Yugata Ramadhan',
    ]),
  },
  {
    id: 'oral_grp_11_asrof',
    examinerName: 'Qodiatul Asrof Ramadhoni, S.E',
    roomNumber: 'Ruang SMA',
    className: 'SMA',
    examTracks: ['BAHASA'],
    bahasaScope: 'ENGLISH_ONLY',
    students: buildGroupStudents('oral_grp_11_asrof', OFFICIAL_SMA_ORAL_STUDENT_NAMES),
  },
  {
    id: 'oral_grp_12_farhan',
    examinerName: 'Ust. Farhan Sopian Sahid, S.Pd.I',
    roomNumber: 'Ruang SMA',
    className: 'SMA',
    examTracks: ['BTQ'],
    btqScope: 'BTQ_ONLY',
    students: buildGroupStudents('oral_grp_12_farhan', OFFICIAL_SMA_ORAL_STUDENT_NAMES),
  },
];

const normalizeExaminerPersonName = (name: string): string =>
  name
    .toLowerCase()
    .replace(/^(ust\.?|ustadz\.?|ibu|bapak|pak|bu|dr\.?|drs\.?|h\.?|hj\.?)\s+/i, '')
    .split(',')[0]
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(muhammad|muhamad|mohammad|mohamad|mochamad)\b/g, 'muhamad')
    .replace(/\s+/g, ' ')
    .trim();

const levenshteinDistance = (a: string, b: string): number => {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
};

const isSimilarNameToken = (ta: string, tb: string): boolean => {
  if (ta === tb) return true;
  if (ta.length >= 5 && tb.length >= 5 && ta.slice(0, 5) === tb.slice(0, 5)) return true;
  if (ta.length >= 5 && tb.length >= 5 && ta.slice(0, 2) === tb.slice(0, 2)) {
    return levenshteinDistance(ta, tb) <= 2;
  }
  return false;
};

export const isPersonNameMatch = (nameA: string, nameB: string): boolean => {
  const normA = normalizeExaminerPersonName(nameA);
  const normB = normalizeExaminerPersonName(nameB);
  if (!normA || !normB) return false;
  const compactA = normA.replace(/\s+/g, '');
  const compactB = normB.replace(/\s+/g, '');
  if (
    normA === normB ||
    normA.includes(normB) ||
    normB.includes(normA) ||
    compactA === compactB
  ) {
    return true;
  }
  const tokensA = normA.split(' ').filter((t) => t.length >= 3);
  const tokensB = normB.split(' ').filter((t) => t.length >= 3);
  const matched = tokensA.filter((ta) => tokensB.some((tb) => isSimilarNameToken(ta, tb)));
  return matched.length >= 2;
};

/**
 * Mencocokkan nama guru yang sedang login dengan salah satu dari 12 kelompok penguji resmi.
 */
export function findMatchingOfficialOralGroup(
  userName?: string | null
): OfficialOralExamGroup | null {
  if (!userName || !userName.trim()) return null;
  for (const grp of ORAL_EXAM_OFFICIAL_GROUPS) {
    if (isPersonNameMatch(grp.examinerName, userName)) {
      return grp;
    }
  }
  return null;
}

/**
 * Mencari akun Guru / Staf aktif pada data Manajemen Guru & Staf yang cocok dengan nama penguji.
 */
export function findMatchingStaffForExaminer(
  examinerName?: string | null,
  staffList: UserProfile[] = []
): UserProfile | null {
  const cleanTarget = (examinerName || '').trim();
  if (!cleanTarget || !Array.isArray(staffList) || staffList.length === 0) return null;

  const activeStaff = staffList.filter((u) => u && u.is_active !== false && Boolean(u.full_name?.trim()));
  const normTarget = normalizeExaminerPersonName(cleanTarget);
  if (!normTarget) return null;

  // Prioritas 1: Persis sama setelah normalisasi gelar
  const exactMatch = activeStaff.find(
    (u) => normalizeExaminerPersonName(u.full_name) === normTarget
  );
  if (exactMatch) return exactMatch;

  // Prioritas 2: Kecocokan parsial / 2 token nama utama
  return activeStaff.find((u) => isPersonNameMatch(cleanTarget, u.full_name)) || null;
}

/**
 * Menghidrasi nama, user ID, dan NPP penguji dari data resmi Manajemen Guru & Staf.
 * Memastikan setiap penguji memakai nama resmi terbaru yang tercatat di Manajemen Guru & Staf.
 */
export function hydrateOralExamAssignmentsWithTeachers(
  assignments: OralExamAssignment[],
  staffList: UserProfile[]
): OralExamAssignment[] {
  if (!Array.isArray(assignments) || !Array.isArray(staffList) || staffList.length === 0) {
    return assignments;
  }

  const activeById = new Map<string, UserProfile>();
  staffList.forEach((u) => {
    if (u && u.id && u.is_active !== false) {
      activeById.set(u.id, u);
    }
  });

  return assignments.map((assignment) => {
    if (assignment.examinerUserId && activeById.has(assignment.examinerUserId)) {
      const matched = activeById.get(assignment.examinerUserId)!;
      const nextName = matched.full_name?.trim() || assignment.examinerName;
      const nextNpp = matched.nip ?? assignment.examinerNpp ?? null;
      if (nextName === assignment.examinerName && nextNpp === (assignment.examinerNpp ?? null)) {
        return assignment;
      }
      return {
        ...assignment,
        examinerName: nextName,
        examinerNpp: nextNpp,
      };
    }

    if (!assignment.examinerUserId) {
      const matched = findMatchingStaffForExaminer(assignment.examinerName, staffList);
      if (matched) {
        return {
          ...assignment,
          examinerUserId: matched.id,
          examinerName: matched.full_name?.trim() || assignment.examinerName,
          examinerNpp: matched.nip ?? assignment.examinerNpp ?? null,
        };
      }
    }

    return assignment;
  });
}

/**
 * Menyelaraskan nama & NPP penguji di Mode Guru dengan profil akun Manajemen Guru & Staf yang sedang login.
 */
export function resolveAssignmentDisplayForUser(
  assignment: OralExamAssignment,
  user?: Pick<UserProfile, 'id' | 'full_name' | 'nip'> | null
): OralExamAssignment {
  if (!user) return assignment;
  const isSameId = Boolean(assignment.examinerUserId && user.id && assignment.examinerUserId === user.id);
  const isNameMatch = Boolean(
    !assignment.examinerUserId && user.full_name && isPersonNameMatch(assignment.examinerName, user.full_name)
  );
  if (!isSameId && !isNameMatch) return assignment;

  return {
    ...assignment,
    examinerUserId: user.id || assignment.examinerUserId,
    examinerName: user.full_name?.trim() || assignment.examinerName,
    examinerNpp: user.nip ?? assignment.examinerNpp ?? null,
  };
}

/**
 * Menghasilkan daftar penugasan penguji bawaan dari 12 kelompok resmi sekolah.
 * Bila `staffList` (Manajemen Guru & Staf) diberikan, otomatis menautkan nama resmi, ID, dan NPP-nya.
 */
export function getDefaultOralExamAssignments(
  academicYear: string = '2026/2027',
  staffList?: UserProfile[]
): OralExamAssignment[] {
  const nowIso = new Date().toISOString();
  const base: OralExamAssignment[] = ORAL_EXAM_OFFICIAL_GROUPS.map((grp) => ({
    id: grp.id,
    examinerUserId: null,
    examinerName: grp.examinerName,
    examinerNpp: null,
    roomNumber: grp.roomNumber,
    className: grp.className,
    examTracks: grp.examTracks ? [...grp.examTracks] : ['BAHASA', 'BTQ'],
    bahasaScope: grp.bahasaScope ?? 'ENGLISH_ONLY',
    btqScope: grp.btqScope ?? 'BOTH',
    bahasaCriteria: [...DEFAULT_BAHASA_CRITERIA],
    btqCriteria: [...DEFAULT_BTQ_CRITERIA],
    students: grp.students.map((st) => ({
      studentId: st.studentId,
      studentName: st.studentName,
      className: grp.className,
    })),
    academicYear,
    isActive: true,
    updatedAt: nowIso,
  }));

  if (staffList && staffList.length > 0) {
    return hydrateOralExamAssignmentsWithTeachers(base, staffList);
  }
  return base;
}

/**
 * Mencari seluruh penugasan penguji ujian lisan milik guru yang sedang login.
 * Memprioritaskan kecocokan ID user (jika Admin menautkan akun), lalu kecocokan nama penguji.
 */
export function findAssignmentsForTeacher(
  assignments: OralExamAssignment[],
  user?: Pick<UserProfile, 'id' | 'full_name'> | null
): OralExamAssignment[] {
  if (!user) return [];
  const active = assignments.filter((a) => a && a.isActive !== false);
  return active.filter((a) => {
    if (a.examinerUserId && user.id && a.examinerUserId === user.id) {
      return true;
    }
    if (!a.examinerUserId && user.full_name) {
      return isPersonNameMatch(a.examinerName, user.full_name);
    }
    // Jika examinerUserId ditautkan ke akun lain yang berbeda ID, pastikan tidak bocor;
    // namun bila nama persis sama & id belum diisi, tetap cocokkan
    if (a.examinerUserId && user.id && a.examinerUserId !== user.id) {
      return false;
    }
    return false;
  });
}

const OFFICIAL_ROSTER_BACKFILLS: ReadonlyArray<{
  groupId: string;
  studentId: string;
  studentName: string;
  className: string;
  addedAtIso: string;
}> = [
  {
    groupId: 'oral_grp_01_adi',
    studentId: 'oral_grp_01_adi_s12',
    studentName: 'Gibran Syair Ramadhan',
    className: '7',
    addedAtIso: '2026-11-30T03:45:00.000Z',
  },
];

const LEGACY_EXAMINER_SPELLING_MAP: Record<string, string> = {
  'adi prastyo, s.pd': 'Adi Prasetyo, S.Pd',
  'muhamad iqbal gutiawan, s.pd': 'Muhamad Iqbal Gustiawan, S.Pd',
  'ridho maulana alfarizi': 'Ridho Maulana Al Farizi',
  'qodiatul asrof ramadoni, s.e': 'Qodiatul Asrof Ramadhoni, S.E',
};

const normalizeLegacyExaminerSpelling = (name?: string | null): string | undefined => {
  const trimmed = (name || '').trim();
  if (!trimmed) return undefined;
  return LEGACY_EXAMINER_SPELLING_MAP[trimmed.toLowerCase()];
};

const OFFICIAL_GROUP_SYNC_RULES: ReadonlyArray<{
  groupId: string;
  examinerName: string;
  examTracks: OralExamAssignment['examTracks'];
  bahasaScope?: OralExamAssignment['bahasaScope'];
  btqScope?: OralExamAssignment['btqScope'];
  studentNames: readonly string[];
  className: string;
  updatedCutoffIso: string;
}> = [
  {
    groupId: 'oral_grp_11_asrof',
    examinerName: 'Qodiatul Asrof Ramadhoni, S.E',
    examTracks: ['BAHASA'],
    bahasaScope: 'ENGLISH_ONLY',
    studentNames: OFFICIAL_SMA_ORAL_STUDENT_NAMES,
    className: 'SMA',
    updatedCutoffIso: '2026-12-02T01:40:00.000Z',
  },
  {
    groupId: 'oral_grp_12_farhan',
    examinerName: 'Ust. Farhan Sopian Sahid, S.Pd.I',
    examTracks: ['BTQ'],
    btqScope: 'BTQ_ONLY',
    studentNames: OFFICIAL_SMA_ORAL_STUDENT_NAMES,
    className: 'SMA',
    updatedCutoffIso: '2026-12-02T01:40:00.000Z',
  },
];

const matchesOfficialGroupRule = (
  target: { id?: string | null; groupId?: string | null; className?: string; examinerName?: string },
  rule: (typeof OFFICIAL_GROUP_SYNC_RULES)[number]
): boolean => {
  if (target.groupId && target.groupId === rule.groupId) return true;
  if (target.id && target.id === rule.groupId) return true;
  const isSmaGroup = (target.className || '').trim().toUpperCase() === 'SMA';
  return isSmaGroup && isPersonNameMatch(target.examinerName || '', rule.examinerName);
};

const syncGroupAssignmentWithOfficialRule = (
  grp: OralExamAssignment,
  rule: (typeof OFFICIAL_GROUP_SYNC_RULES)[number]
): { updated: OralExamAssignment; changed: boolean } => {
  if (grp.isActive === false) return { updated: grp, changed: false };
  const updatedMs = grp.updatedAt ? Date.parse(grp.updatedAt) : NaN;
  const cutoffMs = Date.parse(rule.updatedCutoffIso);
  if (!Number.isNaN(updatedMs) && updatedMs >= cutoffMs) {
    return { updated: grp, changed: false };
  }

  const clearPerStudentBtqOverrides = rule.btqScope === 'BTQ_ONLY';
  const studentIdPrefix = grp.id || rule.groupId;
  const existingByName = new Map(
    (grp.students || []).map((st) => [st.studentName.trim().toLowerCase(), st])
  );
  const nextStudents = buildGroupStudents(studentIdPrefix, rule.studentNames).map((baseSt) => {
    const prev = existingByName.get(baseSt.studentName.trim().toLowerCase());
    return {
      studentId: baseSt.studentId,
      studentName: baseSt.studentName,
      className: prev?.className || rule.className,
      ...(prev?.nisn ? { nisn: prev.nisn } : {}),
      ...(!clearPerStudentBtqOverrides && prev?.btqScope ? { btqScope: prev.btqScope } : {}),
    };
  });

  const currentTracks = Array.isArray(grp.examTracks) ? grp.examTracks : [];
  const tracksUnchanged =
    currentTracks.length === rule.examTracks.length &&
    currentTracks.every((t, idx) => t === rule.examTracks[idx]);
  const bahasaScopeUnchanged = !rule.bahasaScope || grp.bahasaScope === rule.bahasaScope;
  const btqScopeUnchanged = !rule.btqScope || grp.btqScope === rule.btqScope;
  const studentsUnchanged =
    (grp.students || []).length === nextStudents.length &&
    (grp.students || []).every((st, idx) => {
      const target = nextStudents[idx];
      return (
        st.studentId === target.studentId &&
        st.studentName.trim().toLowerCase() === target.studentName.trim().toLowerCase() &&
        (!clearPerStudentBtqOverrides || !st.btqScope)
      );
    });

  if (tracksUnchanged && bahasaScopeUnchanged && btqScopeUnchanged && studentsUnchanged) {
    return { updated: grp, changed: false };
  }

  return {
    updated: {
      ...grp,
      examTracks: [...rule.examTracks],
      ...(rule.bahasaScope ? { bahasaScope: rule.bahasaScope } : {}),
      ...(rule.btqScope ? { btqScope: rule.btqScope } : {}),
      students: nextStudents,
    },
    changed: true,
  };
};

/**
 * Menyisipkan siswa resmi baru dan menyelaraskan pembaruan jalur/daftar peserta kelompok resmi
 * apabila data penugasan cloud tersimpan sebelum pembaruan daftar resmi (tanpa menimpa edit Admin terbaru).
 */
export function reconcileMissingOfficialOralExamStudents(
  assignments: OralExamAssignment[]
): OralExamAssignment[] {
  if (!Array.isArray(assignments) || assignments.length === 0) return assignments;

  const existingNamesAcrossGroups = new Set<string>();
  const existingIdsAcrossGroups = new Set<string>();
  for (const grp of assignments) {
    for (const st of grp?.students || []) {
      if (st?.studentName) existingNamesAcrossGroups.add(st.studentName.trim().toLowerCase());
      if (st?.studentId) existingIdsAcrossGroups.add(st.studentId);
    }
  }

  let didChange = false;
  const next = assignments.map((grp) => {
    let workingGrp = grp;

    const fixedSpelling = normalizeLegacyExaminerSpelling(workingGrp.examinerName);
    if (fixedSpelling && fixedSpelling !== workingGrp.examinerName) {
      didChange = true;
      workingGrp = {
        ...workingGrp,
        examinerName: fixedSpelling,
      };
    }

    const matchingRule = OFFICIAL_GROUP_SYNC_RULES.find((r) => matchesOfficialGroupRule(workingGrp, r));
    if (matchingRule) {
      const synced = syncGroupAssignmentWithOfficialRule(workingGrp, matchingRule);
      if (synced.changed) {
        didChange = true;
        workingGrp = synced.updated;
      }
    }

    const matchingBackfills = OFFICIAL_ROSTER_BACKFILLS.filter((entry) => {
      if (workingGrp.id !== entry.groupId || workingGrp.isActive === false) return false;
      const normName = entry.studentName.trim().toLowerCase();
      if (existingNamesAcrossGroups.has(normName) || existingIdsAcrossGroups.has(entry.studentId)) {
        return false;
      }
      const updatedMs = workingGrp.updatedAt ? Date.parse(workingGrp.updatedAt) : NaN;
      const addedMs = Date.parse(entry.addedAtIso);
      return Number.isNaN(updatedMs) || updatedMs < addedMs;
    });

    if (matchingBackfills.length === 0) return workingGrp;
    didChange = true;
    matchingBackfills.forEach((b) => {
      existingNamesAcrossGroups.add(b.studentName.trim().toLowerCase());
      existingIdsAcrossGroups.add(b.studentId);
    });

    return {
      ...workingGrp,
      students: [
        ...(workingGrp.students || []),
        ...matchingBackfills.map((b) => ({
          studentId: b.studentId,
          studentName: b.studentName,
          className: b.className,
        })),
      ],
    };
  });

  return didChange ? next : assignments;
}

function hasAnyOralCriterionScore(criteria?: Array<number | null>): boolean {
  return Array.isArray(criteria) && criteria.some((v) => typeof v === 'number' && !Number.isNaN(v));
}

/**
 * Memulihkan nilai BTQ siswa yang sempat tersimpan pada kolom Hafalan saat sesi bertipe BOTH
 * lalu dikunci ke mode BTQ_ONLY, tanpa pernah menimpa nilai BTQ yang sudah terisi.
 */
export function recoverBtqFromOrphanedHafalanStudent(
  student: OralExamStudentRecord
): { student: OralExamStudentRecord; changed: boolean } {
  const btqIsEmpty =
    (student.btqScore === null || student.btqScore === undefined) &&
    !hasAnyOralCriterionScore(student.btqCriteria);
  const hafalanIsPopulated =
    (typeof student.hafalanScore === 'number' && !Number.isNaN(student.hafalanScore)) ||
    hasAnyOralCriterionScore(student.hafalanCriteria);

  let nextStudent = student;
  let changed = false;

  if (btqIsEmpty && hafalanIsPopulated) {
    const recoveredCriteria: [number | null, number | null, number | null] = Array.isArray(
      student.hafalanCriteria
    )
      ? [
          student.hafalanCriteria[0] ?? null,
          student.hafalanCriteria[1] ?? null,
          student.hafalanCriteria[2] ?? null,
        ]
      : [null, null, null];

    nextStudent = {
      ...student,
      btqCriteria: recoveredCriteria,
      btqScore: student.hafalanScore ?? null,
      btqPredicate: student.hafalanPredicate ?? null,
    };
    changed = true;
  }

  if (nextStudent.btqScope !== undefined) {
    if (nextStudent === student) {
      nextStudent = { ...student };
    }
    delete nextStudent.btqScope;
    changed = true;
  }

  return { student: nextStudent, changed };
}

/**
 * Menyelaraskan sesi cloud lama (yang sempat tersimpan sebelum pembaruan daftar SMA penuh
 * atau penguncian BTQ_ONLY/ENGLISH_ONLY) agar UI, cetak, dan penilaian selalu memuat daftar utuh
 * sambil tetap mempertahankan seluruh nilai yang sudah diinput.
 */
export function reconcileOfficialOralExamSessions(
  sessions: OralExamSession[],
  assignments: OralExamAssignment[] = []
): OralExamSession[] {
  if (!Array.isArray(sessions) || sessions.length === 0) return sessions;

  let didChange = false;
  const next = sessions.map((sess) => {
    let workingSess = sess;
    const fixedSessSpelling = normalizeLegacyExaminerSpelling(workingSess.examinerName);
    if (fixedSessSpelling && fixedSessSpelling !== workingSess.examinerName) {
      didChange = true;
      workingSess = {
        ...workingSess,
        examinerName: fixedSessSpelling,
      };
    }

    const sessTrack = getOralExamSessionTrack(workingSess);
    const matchingRule = OFFICIAL_GROUP_SYNC_RULES.find(
      (r) =>
        matchesOfficialGroupRule(
          {
            groupId: workingSess.groupId,
            className: workingSess.className,
            examinerName: workingSess.examinerName,
          },
          r
        ) && r.examTracks.includes(sessTrack)
    );
    if (!matchingRule) return workingSess;

    const matchedAssignment = assignments.find((a) => matchesOfficialGroupRule(a, matchingRule));
    const targetScope =
      sessTrack === 'BTQ'
        ? (matchedAssignment?.btqScope ?? matchingRule.btqScope ?? workingSess.subjectScope)
        : (matchedAssignment?.bahasaScope ??
          matchingRule.bahasaScope ??
          workingSess.subjectScope);
    const clearStudentBtqOverrides = sessTrack === 'BTQ' && targetScope === 'BTQ_ONLY';

    const updatedMs = workingSess.updatedAt ? Date.parse(workingSess.updatedAt) : NaN;
    const cutoffMs = Date.parse(matchingRule.updatedCutoffIso);
    if (!Number.isNaN(updatedMs) && updatedMs >= cutoffMs) {
      // Pulihkan nilai BTQ yang tertinggal di kolom Hafalan meski sesi sudah melewati cutoff waktu
      if (clearStudentBtqOverrides && workingSess.subjectScope === 'BTQ_ONLY') {
        let postCutoffRecovered = false;
        const recoveredStudents = (workingSess.students || []).map((st) => {
          const recovered = recoverBtqFromOrphanedHafalanStudent(st);
          if (recovered.changed) postCutoffRecovered = true;
          return recovered.student;
        });
        if (postCutoffRecovered) {
          didChange = true;
          return {
            ...workingSess,
            students: recoveredStudents,
          };
        }
      }
      return workingSess;
    }

    const targetRoster: OralExamAssignmentStudent[] =
      matchedAssignment && matchedAssignment.students.length > 0
        ? matchedAssignment.students
        : buildGroupStudents(
            workingSess.groupId || matchingRule.groupId,
            matchingRule.studentNames
          ).map((st) => ({
            studentId: st.studentId,
            studentName: st.studentName,
            className: matchingRule.className,
          }));

    const existingById = new Map((workingSess.students || []).map((st) => [st.studentId, st]));
    const existingByName = new Map(
      (workingSess.students || []).map((st) => [st.studentName.trim().toLowerCase(), st])
    );
    const targetNamesSet = new Set(
      targetRoster.map((as) => as.studentName.trim().toLowerCase()).filter(Boolean)
    );

    let recoveryChanged = false;
    const syncedStudents: OralExamStudentRecord[] = targetRoster.map((as) => {
      const prevByName = existingByName.get(as.studentName.trim().toLowerCase());
      const prevById = existingById.get(as.studentId);
      // Utamakan pencocokan nama agar perubahan urutan abjad tidak memindah/menduplikasi nilai antar siswa
      const prev =
        prevByName ||
        (prevById && !targetNamesSet.has(prevById.studentName.trim().toLowerCase())
          ? prevById
          : undefined);
      if (prev) {
        const nextStudent: OralExamStudentRecord = {
          ...prev,
          studentId: as.studentId,
          studentName: as.studentName,
          nisn: as.nisn ?? prev.nisn,
          className: as.className || workingSess.className || matchingRule.className,
        };
        if (clearStudentBtqOverrides) {
          const recovered = recoverBtqFromOrphanedHafalanStudent(nextStudent);
          if (recovered.changed) recoveryChanged = true;
          return recovered.student;
        } else {
          const normalized = normalizeBtqScope(as.btqScope) ?? normalizeBtqScope(prev.btqScope);
          if (normalized) nextStudent.btqScope = normalized;
        }
        return nextStudent;
      }

      if (workingSess.templateType === 'BAHASA_INGGRIS_ARAB') {
        return {
          studentId: as.studentId,
          studentName: as.studentName,
          nisn: as.nisn,
          className: as.className || workingSess.className || matchingRule.className,
          englishCriteria: [null, null, null],
          englishScore: null,
          englishPredicate: null,
          englishAssessed: false,
          arabicCriteria: [null, null, null],
          arabicScore: null,
          arabicPredicate: null,
          arabicAssessed: false,
        };
      }

      const assignedScope = clearStudentBtqOverrides ? undefined : normalizeBtqScope(as.btqScope);
      return {
        studentId: as.studentId,
        studentName: as.studentName,
        nisn: as.nisn,
        className: as.className || workingSess.className || matchingRule.className,
        ...(assignedScope ? { btqScope: assignedScope } : {}),
        btqCriteria: [null, null, null],
        btqScore: null,
        btqPredicate: null,
        hafalanCriteria: [null, null, null],
        hafalanScore: null,
        hafalanPredicate: null,
      };
    });

    const scopeUnchanged = !targetScope || workingSess.subjectScope === targetScope;
    const studentsUnchanged =
      (workingSess.students || []).length === syncedStudents.length &&
      (workingSess.students || []).every((st, idx) => {
        const target = syncedStudents[idx];
        return (
          st.studentId === target.studentId &&
          st.studentName.trim().toLowerCase() === target.studentName.trim().toLowerCase() &&
          (st.btqScope || undefined) === (target.btqScope || undefined)
        );
      });

    if (scopeUnchanged && studentsUnchanged && !recoveryChanged) {
      return workingSess;
    }

    didChange = true;
    return {
      ...workingSess,
      groupId: workingSess.groupId || matchedAssignment?.id || matchingRule.groupId,
      ...(targetScope ? { subjectScope: targetScope } : {}),
      students: syncedStudents,
    };
  });

  return didChange ? next : sessions;
}
