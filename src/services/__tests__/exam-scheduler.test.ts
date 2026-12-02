import * as XLSX from 'xlsx';
import * as fs from 'fs';
import * as path from 'path';
/**
 * SMART ABSENSI GURU - EXAM SCHEDULER & COMMITTEE AI TEST SUITE
 * Suite 37: Tests for ASTS/ASAS scheduling engine, proctor load balancing, anti-own-subject rule, and committee access control.
 */

import { ExamSchedulerService } from '../exam-scheduler.service';
import { ExamMatrixBuilderService } from '../exam-matrix-builder.service';
import { ExamWordExporterService } from '../exam-word-exporter.service';
import { ExamCommitteeRepository } from '../../repositories/ExamCommitteeRepository';
import { ExamScheduleRepository } from '../../repositories/ExamScheduleRepository';
import { StudentRepository } from '../../repositories/StudentRepository';
import type {
  ExamScheduleFormConfig,
  ExamCommitteeMember,
  ExamScheduleData,
  ExamProctorItem,
} from '../../types/exam-schedule.types';
import type { UserProfile, StudentItem } from '../../types/database.types';

export const runExamSchedulerTestSuite = async (): Promise<{
  passed: number;
  failed: number;
  results: Array<{ testName: string; status: 'PASS' | 'FAIL'; details?: string }>;
}> => {
  const results: Array<{ testName: string; status: 'PASS' | 'FAIL'; details?: string }> = [];
  let passed = 0;
  let failed = 0;

  const assert = (testName: string, condition: boolean, details?: string) => {
    if (condition) {
      passed++;
      results.push({ testName, status: 'PASS', details });
    } else {
      failed++;
      results.push({ testName, status: 'FAIL', details: details || 'Assertion failed' });
    }
  };

  const testAcademicYear = '2026/2027';

  // Sample teachers
  const sampleTeachers: UserProfile[] = [
    {
      id: 'teacher_1',
      full_name: 'Ahmad Dahlan, S.Pd',
      nip: 'NPP001',
      role: 'GURU',
      teaching_assignment: 'Matematika',
    } as unknown as UserProfile,
    {
      id: 'teacher_2',
      full_name: 'Siti Aminah, M.Pd',
      nip: 'NPP002',
      role: 'GURU',
      teaching_assignment: 'Bahasa Indonesia',
    } as unknown as UserProfile,
    {
      id: 'teacher_3',
      full_name: 'Budi Santoso, S.Kom',
      nip: 'NPP003',
      role: 'GURU',
      teaching_assignment: 'Informatika',
    } as unknown as UserProfile,
    {
      id: 'teacher_4',
      full_name: 'Dewi Lestari, S.Si',
      nip: 'NPP004',
      role: 'GURU',
      teaching_assignment: 'IPA',
    } as unknown as UserProfile,
    {
      id: 'teacher_5',
      full_name: 'Hasan Basri, S.Ag',
      nip: 'NPP005',
      role: 'GURU',
      teaching_assignment: 'PAI',
    } as unknown as UserProfile,
  ];

  // ---------------------------------------------------------------------------
  // TEST 1: Valid Exam Dates Generation (Sunday Exclusion)
  // ---------------------------------------------------------------------------
  try {
    // Range with a weekend (e.g. 2026-10-02 [Jumat] to 2026-10-06 [Selasa], Saturday is 2026-10-03, Sunday is 2026-10-04)
    const defaultDates = ExamSchedulerService.getValidExamDates('2026-10-02', '2026-10-06');
    const hasSunday = defaultDates.some((d) => d.dayName.toLowerCase() === 'minggu');
    const hasSaturdayDefault = defaultDates.some((d) => d.dayName.toLowerCase() === 'sabtu');

    const withSaturdayDates = ExamSchedulerService.getValidExamDates('2026-10-02', '2026-10-06', true);
    const hasSaturdayWhenEnabled = withSaturdayDates.some((d) => d.dayName.toLowerCase() === 'sabtu');

    assert(
      'Exam Scheduler 01: Generates valid exam dates, skips weekends by default, and includes Saturday when requested',
      defaultDates.length === 3 &&
      !hasSunday &&
      !hasSaturdayDefault &&
      hasSaturdayWhenEnabled &&
      withSaturdayDates.length === 4,
      `Default days: ${defaultDates.map((d) => d.dayName).join(', ')} | With Saturday: ${withSaturdayDates.map((d) => d.dayName).join(', ')}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 01: Error generating valid exam dates', false, err?.message);
  }

  // ---------------------------------------------------------------------------
  // TEST 2: AI Subject Scheduling & Class Allocation
  // ---------------------------------------------------------------------------
  const config: ExamScheduleFormConfig = {
    academicYear: testAcademicYear,
    semester: 'Ganjil',
    examType: 'ASTS',
    examTitle: 'ASTS Ganjil 2026/2027',
    startDate: '2026-10-05', // Senin
    endDate: '2026-10-08',   // Kamis (4 hari)
    sessionsPerDay: 2,
    sessionSlots: [
      { sessionNumber: 1, sessionName: 'Sesi 1', startTime: '07:30', endTime: '09:30' },
      { sessionNumber: 2, sessionName: 'Sesi 2', startTime: '10:00', endTime: '12:00' },
    ],
    selectedClasses: ['7A', '7B'],
    selectedSubjects: ['Matematika', 'Bahasa Indonesia', 'Informatika', 'IPA'],
    selectedTeacherIds: sampleTeachers.map((t) => t.id),
    proctorsPerRoom: 1,
    excludeOwnSubject: true,
    excludeCommitteeProctor: true,
    assignBackupProctor: true,
  };

  try {
    const schedule = ExamSchedulerService.generateSchedule(config, sampleTeachers, []);

    assert(
      'Exam Scheduler 02: Generates subject schedules for all selected classes and subjects',
      schedule.subjectSchedules.length === config.selectedClasses.length * config.selectedSubjects.length,
      `Expected ${config.selectedClasses.length * config.selectedSubjects.length}, got ${schedule.subjectSchedules.length}`
    );

    const infoItem = schedule.subjectSchedules.find((s) => s.subject === 'Informatika');
    assert(
      'Exam Scheduler 03: All subjects including Informatika execute in standard numbered exam rooms without lab constraint',
      infoItem !== undefined && infoItem?.roomName?.startsWith('Ruang') === true,
      `Room was ${infoItem?.roomName}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 02-03: Error generating subject schedule', false, err?.message);
  }

  // ---------------------------------------------------------------------------
  // TEST 4: Anti-Own-Subject Guard (Guru dilarang mengawas mapel sendiri)
  // ---------------------------------------------------------------------------
  try {
    const schedule = ExamSchedulerService.generateSchedule(config, sampleTeachers, []);
    let ownSubjectViolations = 0;

    schedule.proctorSchedules.forEach((p) => {
      const teacher = sampleTeachers.find((t) => t.id === p.mainProctorId);
      if (teacher && teacher.teaching_assignment === p.subject) {
        ownSubjectViolations++;
      }
    });

    assert(
      'Exam Scheduler 04: Anti-Own-Subject Guard ensures teachers never proctor their own subjects',
      ownSubjectViolations === 0,
      `Violations found: ${ownSubjectViolations}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 04: Error testing anti-own-subject guard', false, err?.message);
  }

  // ---------------------------------------------------------------------------
  // TEST 5: Anti Double-Booking Guard (Tidak ada guru mengawas 2 ruang di jam sama)
  // ---------------------------------------------------------------------------
  try {
    const schedule = ExamSchedulerService.generateSchedule(config, sampleTeachers, []);
    const slotTeacherMap = new Map<string, Set<string>>();
    let doubleBookings = 0;

    schedule.proctorSchedules.forEach((p) => {
      const key = `${p.date}_Sesi${p.sessionNumber}`;
      if (!slotTeacherMap.has(key)) {
        slotTeacherMap.set(key, new Set());
      }
      const assigned = slotTeacherMap.get(key)!;
      if (assigned.has(p.mainProctorId)) {
        doubleBookings++;
      } else {
        assigned.add(p.mainProctorId);
      }
    });

    assert(
      'Exam Scheduler 05: Anti Double-Booking Guard ensures no teacher is in 2 rooms simultaneously',
      doubleBookings === 0,
      `Double bookings detected: ${doubleBookings}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 05: Error testing double-booking guard', false, err?.message);
  }

  // ---------------------------------------------------------------------------
  // TEST 6: Committee Access Control & Admin Privilege
  // ---------------------------------------------------------------------------
  try {
    const adminUser = { id: 'admin_1', role: 'ADMIN', full_name: 'Kepala Sekolah' } as unknown as UserProfile;
    const committeeUser = { id: 'teacher_1', role: 'GURU', full_name: 'Ahmad Dahlan' } as unknown as UserProfile;
    const regularTeacher = { id: 'teacher_99', role: 'GURU', full_name: 'Guru Biasa' } as unknown as UserProfile;

    // Save committee with Ahmad Dahlan as Ketua
    const committee: ExamCommitteeMember[] = [
      {
        id: 'comm_1',
        academicYear: testAcademicYear,
        userId: 'teacher_1',
        fullName: 'Ahmad Dahlan, S.Pd',
        role: 'KETUA',
        isActive: true,
      },
    ];
    await ExamCommitteeRepository.saveCommitteeMembers(committee, testAcademicYear);

    const adminAccess = await ExamCommitteeRepository.checkCommitteeAccess(adminUser, testAcademicYear);
    const committeeAccess = await ExamCommitteeRepository.checkCommitteeAccess(committeeUser, testAcademicYear);
    const regularAccess = await ExamCommitteeRepository.checkCommitteeAccess(regularTeacher, testAcademicYear);

    assert(
      'Exam Scheduler 06: Admin has full canManage rights by default',
      adminAccess.isAdmin && adminAccess.canManage,
      `Admin canManage: ${adminAccess.canManage}`
    );

    assert(
      'Exam Scheduler 07: Committee member has canManage rights and correct role label',
      committeeAccess.isCommittee && committeeAccess.canManage && committeeAccess.roleLabel.includes('Ketua'),
      `RoleLabel: ${committeeAccess.roleLabel}`
    );

    assert(
      'Exam Scheduler 08: Regular teacher is restricted to view-only mode (canManage: false)',
      !regularAccess.canManage && !regularAccess.isCommittee,
      `Regular canManage: ${regularAccess.canManage}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 06-08: Error testing committee access control', false, err?.message);
  }

  // ---------------------------------------------------------------------------
  // TEST 9: Schedule Persistence & Deletion
  // ---------------------------------------------------------------------------
  try {
    const generated = ExamSchedulerService.generateSchedule(config, sampleTeachers, []);
    await ExamScheduleRepository.saveSchedule(generated);

    const loaded = await ExamScheduleRepository.getSchedule(testAcademicYear, 'ASTS');
    assert(
      'Exam Scheduler 09: Successfully persists and retrieves exam schedule data',
      loaded !== null && loaded.config.examType === 'ASTS' && loaded.subjectSchedules.length > 0,
      `Loaded subjects: ${loaded?.subjectSchedules.length || 0}`
    );

    await ExamScheduleRepository.deleteSchedule(testAcademicYear, 'ASTS');
    const afterDelete = await ExamScheduleRepository.getSchedule(testAcademicYear, 'ASTS');
    assert(
      'Exam Scheduler 10: Successfully deletes exam schedule data',
      afterDelete === null,
      `After delete was: ${afterDelete}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 09-10: Error testing schedule persistence', false, err?.message);
  }

  // ---------------------------------------------------------------------------
  // TEST 11: Academic Year Aware Class Extraction with Zero Unnecessary Egress
  // ---------------------------------------------------------------------------
  try {
    const mockStudents: StudentItem[] = [
      { id: 'std_1', nisn: '001', fullName: 'Siswa 1', className: '7A', gender: 'L', academicYear: '2026/2027' },
      { id: 'std_2', nisn: '002', fullName: 'Siswa 2', className: '7A', gender: 'P', academicYear: '2026/2027' },
      { id: 'std_3', nisn: '003', fullName: 'Siswa 3', className: '8B', gender: 'L', academicYear: '2026/2027' },
      { id: 'std_4', nisn: '004', fullName: 'Siswa 4', className: '9A', gender: 'P', academicYear: '2025/2026' }, // Older year
    ];

    await StudentRepository.saveStudents(mockStudents);

    const currentYearResult = await StudentRepository.getDistinctClassesByAcademicYear('2026/2027', false);
    assert(
      'Exam Scheduler 11: Extracts distinct classes strictly for 2026/2027 using Local Cache (0 B Egress)',
      currentYearResult.source === 'LOCAL_CACHE' &&
      currentYearResult.classes.includes('7A') &&
      currentYearResult.classes.includes('8B') &&
      !currentYearResult.classes.includes('9A') &&
      currentYearResult.classStudentCounts['7A'] === 2,
      `Classes: ${currentYearResult.classes.join(', ')}, Source: ${currentYearResult.source}`
    );

    const oldYearResult = await StudentRepository.getDistinctClassesByAcademicYear('2025/2026', false);
    assert(
      'Exam Scheduler 12: Extracts distinct classes strictly for 2025/2026 without data leakage from other years',
      oldYearResult.source === 'LOCAL_CACHE' &&
      oldYearResult.classes.includes('9A') &&
      !oldYearResult.classes.includes('7A') &&
      oldYearResult.totalStudents === 1,
      `Classes: ${oldYearResult.classes.join(', ')}, Total: ${oldYearResult.totalStudents}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 11-12: Error testing academic year class extraction', false, err?.message);
  }

  // ---------------------------------------------------------------------------
  // TEST 13: Custom Subjects Inclusion in AI Exam Scheduler
  // ---------------------------------------------------------------------------
  try {
    const customConfig: ExamScheduleFormConfig = {
      ...config,
      selectedSubjects: ['Matematika', 'Bahasa Sunda', 'BTQ', 'Fiqih'],
      selectedClasses: ['7A', '8A'],
    };

    const customGenerated = ExamSchedulerService.generateSchedule(customConfig, sampleTeachers, []);
    const scheduledSubjects = new Set(customGenerated.subjectSchedules.map((s) => s.subject));

    assert(
      'Exam Scheduler 13: Successfully generates exam schedule with custom added subjects (Bahasa Sunda, BTQ, Fiqih)',
      scheduledSubjects.has('Bahasa Sunda') &&
      scheduledSubjects.has('BTQ') &&
      scheduledSubjects.has('Fiqih') &&
      customGenerated.summary.totalSubjects === 4,
      `Subjects: ${Array.from(scheduledSubjects).join(', ')}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 13: Error testing custom subjects scheduling', false, err?.message);
  }

  // ---------------------------------------------------------------------------
  // TEST 14: Granular Single Subject Exam Slot Deletion & Persistence
  // ---------------------------------------------------------------------------
  try {
    const baseSchedule = ExamSchedulerService.generateSchedule(config, sampleTeachers, []);
    await ExamScheduleRepository.saveSchedule(baseSchedule);

    const initialCount = baseSchedule.subjectSchedules.length;
    const itemToDelete = baseSchedule.subjectSchedules[0];

    const updatedList = baseSchedule.subjectSchedules.filter((s) => s.id !== itemToDelete.id);
    const updatedSchedule = {
      ...baseSchedule,
      subjectSchedules: updatedList,
      summary: {
        ...baseSchedule.summary,
        totalSubjects: new Set(updatedList.map((s) => s.subject)).size,
      },
      updatedAt: new Date().toISOString(),
    };

    await ExamScheduleRepository.saveSchedule(updatedSchedule);
    const reloaded = await ExamScheduleRepository.getSchedule(config.academicYear, config.examType);

    assert(
      'Exam Scheduler 14: Successfully removes a single subject slot and persists the updated schedule',
      reloaded !== null &&
      reloaded.subjectSchedules.length === initialCount - 1 &&
      !reloaded.subjectSchedules.some((s) => s.id === itemToDelete.id),
      `Initial: ${initialCount}, After deletion: ${reloaded?.subjectSchedules.length}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 14: Error testing granular single subject slot deletion', false, err?.message);
  }

  // ---------------------------------------------------------------------------
  // TEST 15: Per-Day Dynamic Sessions Count (e.g. Jumat 1 Sesi, Sabtu 3 Sesi)
  // ---------------------------------------------------------------------------
  try {
    const dynamicConfig: ExamScheduleFormConfig = {
      ...config,
      startDate: '2026-10-02', // Jumat
      endDate: '2026-10-03',   // Sabtu
      includeSaturday: true,
      sessionsPerDay: 2,
      selectedClasses: ['7A'],
      selectedSubjects: ['Mapel 1', 'Mapel 2', 'Mapel 3', 'Mapel 4'],
      dayOverrides: [
        { date: '2026-10-02', dayName: 'Jumat', sessionsCount: 1 },
        { date: '2026-10-03', dayName: 'Sabtu', sessionsCount: 3 },
      ],
    };

    const dynamicSchedule = ExamSchedulerService.generateSchedule(dynamicConfig, sampleTeachers, []);
    const jumatSlots = dynamicSchedule.subjectSchedules.filter((s) => s.date === '2026-10-02');
    const sabtuSlots = dynamicSchedule.subjectSchedules.filter((s) => s.date === '2026-10-03');

    assert(
      'Exam Scheduler 15: Successfully supports variable session counts per day (Jumat 1 sesi, Sabtu 3 sesi)',
      jumatSlots.length === 1 &&
      sabtuSlots.length === 3 &&
      jumatSlots[0].endTime === '08:45' &&
      dynamicSchedule.summary.totalSessions === 4,
      `Jumat slots: ${jumatSlots.length} (End: ${jumatSlots[0]?.endTime}), Sabtu slots: ${sabtuSlots.length}, Total sessions: ${dynamicSchedule.summary.totalSessions}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 15: Error testing per-day dynamic sessions count', false, err?.message);
  }

  // ---------------------------------------------------------------------------
  // TEST 16: Multi-Subject Daily Distribution & Chronological Session Ordering
  // ---------------------------------------------------------------------------
  try {
    const multiSubjectConfig: ExamScheduleFormConfig = {
      ...config,
      startDate: '2026-10-05', // Senin
      endDate: '2026-10-05',   // Senin (1 hari pelaksanaan)
      sessionsPerDay: 3,
      selectedClasses: ['7A', '7B'],
      selectedSubjects: ['PAI', 'Matematika', 'Bahasa Arab'],
      dayOverrides: [
        { date: '2026-10-05', dayName: 'Senin', sessionsCount: 3 },
      ],
    };

    const multiSched = ExamSchedulerService.generateSchedule(multiSubjectConfig, sampleTeachers, []);
    const senin7ASlots = multiSched.subjectSchedules.filter((s) => s.className === '7A');

    const sesi1 = senin7ASlots.find((s) => s.sessionNumber === 1);
    const sesi2 = senin7ASlots.find((s) => s.sessionNumber === 2);
    const sesi3 = senin7ASlots.find((s) => s.sessionNumber === 3);

    const isDistinctSubjects =
      sesi1?.subject === 'PAI' &&
      sesi2?.subject === 'Matematika' &&
      sesi3?.subject === 'Bahasa Arab';

    const isDistinctTimes =
      sesi1?.startTime !== sesi2?.startTime &&
      sesi2?.startTime !== sesi3?.startTime;

    assert(
      'Exam Scheduler 16: Multi-subject daily distribution allocates distinct subjects per session on the same day',
      senin7ASlots.length === 3 && isDistinctSubjects && isDistinctTimes,
      `Sesi 1: ${sesi1?.subject} (${sesi1?.startTime}-${sesi1?.endTime}), Sesi 2: ${sesi2?.subject} (${sesi2?.startTime}-${sesi2?.endTime}), Sesi 3: ${sesi3?.subject} (${sesi3?.startTime}-${sesi3?.endTime})`
    );
  } catch (err: any) {
    assert('Exam Scheduler 16: Error testing multi-subject daily distribution', false, err?.message);
  }

  // ---------------------------------------------------------------------------
  // TEST 17: Admin-Configured Numbered Exam Rooms (Ruang 1 s/d Ruang X)
  // ---------------------------------------------------------------------------
  try {
    const roomConfig: ExamScheduleFormConfig = {
      ...config,
      startDate: '2026-10-05',
      endDate: '2026-10-05',
      sessionsPerDay: 1,
      selectedClasses: ['7A', '7B', '8A'],
      totalRooms: 3,
      roomFormat: 'NUMERIC',
      selectedSubjects: ['Matematika'],
    };

    const sched = ExamSchedulerService.generateSchedule(roomConfig, sampleTeachers, []);

    // Check subjects room names
    const subj7A = sched.subjectSchedules.find((s) => s.className === '7A');
    const subj7B = sched.subjectSchedules.find((s) => s.className === '7B');
    const subj8A = sched.subjectSchedules.find((s) => s.className === '8A');

    // Check proctors room names
    const proc7A = sched.proctorSchedules.find((p) => p.className === '7A');
    const proc7B = sched.proctorSchedules.find((p) => p.className === '7B');
    const proc8A = sched.proctorSchedules.find((p) => p.className === '8A');

    // Also test DOUBLE_DIGIT format
    const doubleDigitConfig: ExamScheduleFormConfig = {
      ...roomConfig,
      roomFormat: 'DOUBLE_DIGIT',
    };
    const doubleSched = ExamSchedulerService.generateSchedule(doubleDigitConfig, sampleTeachers, []);
    const dSubj7A = doubleSched.subjectSchedules.find((s) => s.className === '7A');

    // Also test custom mapping
    const customMappingConfig: ExamScheduleFormConfig = {
      ...roomConfig,
      classRoomMapping: { '7A': 'Ruang 5', '7B': 'Ruang 6' },
    };
    const customSched = ExamSchedulerService.generateSchedule(customMappingConfig, sampleTeachers, []);
    const cSubj7A = customSched.subjectSchedules.find((s) => s.className === '7A');
    const cSubj7B = customSched.subjectSchedules.find((s) => s.className === '7B');

    const isNumericValid =
      subj7A?.roomName === 'Ruang 1' &&
      subj7B?.roomName === 'Ruang 2' &&
      subj8A?.roomName === 'Ruang 3' &&
      proc7A?.roomName === 'Ruang 1' &&
      proc7B?.roomName === 'Ruang 2' &&
      proc8A?.roomName === 'Ruang 3';

    const isDoubleDigitValid = dSubj7A?.roomName === 'Ruang 01';
    const isCustomMappingValid = cSubj7A?.roomName === 'Ruang 5' && cSubj7B?.roomName === 'Ruang 6';

    assert(
      'Exam Scheduler 17: Admin-configured exam rooms assigns Ruang 1 - X, supports double-digit formatting, and custom class mapping',
      isNumericValid && isDoubleDigitValid && isCustomMappingValid,
      `Numeric: ${subj7A?.roomName}, ${subj7B?.roomName}, ${subj8A?.roomName} | DoubleDigit: ${dSubj7A?.roomName} | Custom: ${cSubj7A?.roomName}, ${cSubj7B?.roomName}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 17: Error testing admin-configured numbered exam rooms', false, err?.message);
  }

  // ---------------------------------------------------------------------------
  // TEST 18: Dynamic Committee Assignment, Role Retrieval & Position Fallback
  // ---------------------------------------------------------------------------
  try {
    const teacherUser = {
      id: 'teacher_assigned_comm',
      full_name: 'Drs. Supriyanto, M.Pd',
      nip: 'NPP888',
      role: 'GURU',
      position: 'Guru Fisika',
    } as unknown as UserProfile;

    // Initially not in committee
    const initialRole = await ExamCommitteeRepository.getTeacherCommitteeRole(teacherUser, testAcademicYear);

    // Assign as SEKRETARIS
    await ExamCommitteeRepository.setTeacherCommitteeRole(teacherUser, 'SEKRETARIS', testAcademicYear);
    const assignedRole = await ExamCommitteeRepository.getTeacherCommitteeRole(teacherUser, testAcademicYear);

    // Assign as KETUA
    await ExamCommitteeRepository.setTeacherCommitteeRole(teacherUser, 'KETUA', testAcademicYear);
    const updatedRole = await ExamCommitteeRepository.getTeacherCommitteeRole(teacherUser, testAcademicYear);

    // Assign as PENANGGUNG_JAWAB
    await ExamCommitteeRepository.setTeacherCommitteeRole(teacherUser, 'PENANGGUNG_JAWAB', testAcademicYear);
    const pjRole = await ExamCommitteeRepository.getTeacherCommitteeRole(teacherUser, testAcademicYear);

    // Position-based fallback test (without repository entry)
    const positionOnlyUser = {
      id: 'teacher_pos_comm',
      full_name: 'Hj. Fatimah, S.Pd',
      nip: 'NPP999',
      role: 'GURU',
      position: 'Guru Bahasa Inggris / Bendahara Panitia Ujian',
    } as unknown as UserProfile;
    const posRole = await ExamCommitteeRepository.getTeacherCommitteeRole(positionOnlyUser, testAcademicYear);

    // Position-based Penanggung Jawab fallback test
    const pjPosUser = {
      id: 'teacher_pos_pj',
      full_name: 'Drs. H. Mulyadi, M.Pd',
      nip: 'NPP001',
      role: 'KEPSEK',
      position: 'Kepala Sekolah / Penanggung Jawab Panitia Ujian',
    } as unknown as UserProfile;
    const pjPosRole = await ExamCommitteeRepository.getTeacherCommitteeRole(pjPosUser, testAcademicYear);

    // Unassign (NONE)
    await ExamCommitteeRepository.setTeacherCommitteeRole(teacherUser, 'NONE', testAcademicYear);
    const unassignedRole = await ExamCommitteeRepository.getTeacherCommitteeRole(teacherUser, testAcademicYear);

    const isTest18Valid =
      initialRole === null &&
      assignedRole?.isCommittee === true &&
      assignedRole?.role === 'SEKRETARIS' &&
      assignedRole?.roleLabel === 'Sekretaris Panitia Ujian' &&
      updatedRole?.role === 'KETUA' &&
      updatedRole?.roleLabel === 'Ketua Panitia Ujian' &&
      pjRole?.role === 'PENANGGUNG_JAWAB' &&
      pjRole?.roleLabel === 'Penanggung Jawab Panitia Ujian' &&
      posRole?.isCommittee === true &&
      posRole?.role === 'BENDAHARA' &&
      posRole?.roleLabel === 'Bendahara Panitia Ujian' &&
      pjPosRole?.isCommittee === true &&
      pjPosRole?.role === 'PENANGGUNG_JAWAB' &&
      pjPosRole?.roleLabel === 'Penanggung Jawab Panitia Ujian' &&
      unassignedRole === null;

    assert(
      'Exam Scheduler 18: Dynamic committee assignment, role retrieval, and position fallback work seamlessly',
      isTest18Valid,
      `Assigned: ${assignedRole?.roleLabel}, Updated: ${updatedRole?.roleLabel}, PJ: ${pjRole?.roleLabel}, Pos: ${posRole?.roleLabel}, PosPJ: ${pjPosRole?.roleLabel}, Unassigned: ${unassignedRole === null}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 18: Error testing dynamic committee assignment', false, err?.message);
  }

  // ---------------------------------------------------------------------------
  // TEST 19: Custom Subject Proctors Allocation & Name Normalization
  // ---------------------------------------------------------------------------
  try {
    const customConfig: ExamScheduleFormConfig = {
      ...config,
      totalRooms: 5,
      selectedSubjects: ['PAI', 'IPA'],
      customSubjectProctors: {
        PAI: ['Fitri Ani Rahayu', 'Qodiatul Asrof Ramadhoni', 'Widianingsih', 'Adi Prasetyo', 'M. Iqbal Gustiawan'],
        IPA: ['Widianingsih', 'Nurul Farhiya', 'Ridho Maulana Al Farizi', 'Fitri Ani Rahayu', 'Adi Prasetyo'],
      },
    };

    const sched = ExamSchedulerService.generateSchedule(customConfig, sampleTeachers, []);
    const paiProctors = sched.proctorSchedules.filter((p) => p.subject === 'PAI');
    const paiR1 = paiProctors.find((p) => p.roomName === 'Ruang 1');
    const paiR2 = paiProctors.find((p) => p.roomName === 'Ruang 2');
    const paiR3 = paiProctors.find((p) => p.roomName === 'Ruang 3');
    const paiR4 = paiProctors.find((p) => p.roomName === 'Ruang 4');
    const paiR5 = paiProctors.find((p) => p.roomName === 'Ruang 5');

    const isMatch =
      Boolean(paiR1?.mainProctorName.includes('Fitri Ani Rahayu')) &&
      Boolean(paiR2?.mainProctorName.includes('Qodiatul Asrof Ramadhoni')) &&
      Boolean(paiR3?.mainProctorName.includes('Widianingsih')) &&
      Boolean(paiR4?.mainProctorName.includes('Adi Prasetyo')) &&
      Boolean(paiR5?.mainProctorName.includes('M. Iqbal Gustiawan'));

    assert(
      'Exam Scheduler 19: Custom subject proctors accurately allocated to Ruang 1-5 with name normalization',
      Boolean(isMatch && paiProctors.length === 5),
      `PAI proctors count: ${paiProctors.length}, R1: ${paiR1?.mainProctorName}, R2: ${paiR2?.mainProctorName}, R3: ${paiR3?.mainProctorName}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 19: Error testing custom subject proctors', false, err?.message);
  }

  // Test 20: Admin Proctor Swap between 2 slots (e.g. Senin vs Selasa)
  try {
    const baseConfig: ExamScheduleFormConfig = {
      examType: 'ASTS',
      examTitle: 'ASTS Ganjil',
      academicYear: testAcademicYear,
      semester: '1',
      startDate: '2026-09-28', // Senin
      endDate: '2026-09-29',   // Selasa
      sessionsPerDay: 1,
      sessionSlots: [{ sessionNumber: 1, sessionName: 'Sesi 1', startTime: '07:30', endTime: '09:30' }],
      selectedClasses: ['7A', '7B'],
      selectedSubjects: ['Matematika', 'Bahasa Indonesia'],
      selectedTeacherIds: sampleTeachers.map((t) => t.id),
      proctorsPerRoom: 1,
      excludeOwnSubject: false,
      excludeCommitteeProctor: false,
      assignBackupProctor: false,
    };

    const initialSched = ExamSchedulerService.generateSchedule(baseConfig, sampleTeachers, []);
    const slotA = initialSched.proctorSchedules[0];
    const slotB = initialSched.proctorSchedules[1];

    const prevAProctor = slotA.mainProctorName;
    const prevBProctor = slotB.mainProctorName;

    const swapResult = ExamSchedulerService.swapProctorsBetweenSlots(
      initialSched,
      slotA.id,
      slotB.id,
      'Admin Ujian',
      'Pak A bertukar dengan Bu B'
    );

    const updatedSlotA = swapResult.updatedSchedule?.proctorSchedules.find((p) => p.id === slotA.id);
    const updatedSlotB = swapResult.updatedSchedule?.proctorSchedules.find((p) => p.id === slotB.id);
    const historyItem = swapResult.updatedSchedule?.swapHistory?.[0];

    const isSwappedAccurately =
      Boolean(swapResult.success) &&
      updatedSlotA?.mainProctorName === prevBProctor &&
      updatedSlotB?.mainProctorName === prevAProctor &&
      updatedSlotA?.isSwapped === true &&
      updatedSlotB?.isSwapped === true &&
      historyItem?.type === 'SWAP_SLOTS';

    assert(
      'Exam Scheduler 20: Admin Proctor Swap between 2 slots accurately exchanges proctors and logs history',
      Boolean(isSwappedAccurately),
      `Swap success: ${swapResult.success}, New Slot A Proctor: ${updatedSlotA?.mainProctorName} (Expected ${prevBProctor}), History: ${historyItem?.reason}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 20: Error testing proctor swap', false, err?.message);
  }

  // Test 21: Conflict prevention when proctor already scheduled at that session
  try {
    const configWith2Rooms: ExamScheduleFormConfig = {
      examType: 'ASTS',
      examTitle: 'ASTS Ganjil',
      academicYear: testAcademicYear,
      semester: '1',
      startDate: '2026-09-28', // Senin
      endDate: '2026-09-28',   // Senin saja
      sessionsPerDay: 1,
      sessionSlots: [{ sessionNumber: 1, sessionName: 'Sesi 1', startTime: '07:30', endTime: '09:30' }],
      selectedClasses: ['7A', '7B'],
      totalRooms: 2,
      selectedSubjects: ['Matematika'],
      selectedTeacherIds: [sampleTeachers[0].id, sampleTeachers[1].id],
      proctorsPerRoom: 1,
      excludeOwnSubject: false,
      excludeCommitteeProctor: false,
      assignBackupProctor: false,
    };

    const twoRoomSched = ExamSchedulerService.generateSchedule(configWith2Rooms, sampleTeachers, []);
    const r1Slot = twoRoomSched.proctorSchedules.find((p) => p.roomName.includes('1'));

    // Try to reassign Room 1 to sampleTeacher[1] who is ALREADY proctoring Room 2 in the exact same date & session
    const conflictResult = ExamSchedulerService.reassignSingleProctor(
      twoRoomSched,
      r1Slot?.id || '',
      { userId: sampleTeachers[1].id, fullName: sampleTeachers[1].full_name || '' },
      'Admin Ujian'
    );

    assert(
      'Exam Scheduler 21: Proctor assignment prevents double-booking conflict at identical date & session',
      conflictResult.success === false && Boolean(conflictResult.error?.includes('Konflik')),
      `Expected conflict error, got: ${conflictResult.error}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 21: Error testing conflict prevention', false, err?.message);
  }

  // Test 22: Admin Single Proctor Reassignment with relaxed own-subject rule
  try {
    const singleConfig: ExamScheduleFormConfig = {
      examType: 'ASTS',
      examTitle: 'ASTS Ganjil',
      academicYear: testAcademicYear,
      semester: '1',
      startDate: '2026-09-28',
      endDate: '2026-09-28',
      sessionsPerDay: 1,
      sessionSlots: [{ sessionNumber: 1, sessionName: 'Sesi 1', startTime: '07:30', endTime: '09:30' }],
      selectedClasses: ['7A'],
      selectedSubjects: ['Matematika'],
      selectedTeacherIds: [sampleTeachers[1].id], // Starts with teacher 2 (Bahasa Indonesia)
      proctorsPerRoom: 1,
      excludeOwnSubject: false,
      excludeCommitteeProctor: false,
      assignBackupProctor: false,
    };

    const sched = ExamSchedulerService.generateSchedule(singleConfig, sampleTeachers, []);
    const targetSlot = sched.proctorSchedules[0];

    // Reassign to teacher 1 (Ahmad Dahlan, Matematika) - teaching subject is Matematika, should succeed because quota is limited
    const reassignResult = ExamSchedulerService.reassignSingleProctor(
      sched,
      targetSlot.id,
      { userId: sampleTeachers[0].id, fullName: sampleTeachers[0].full_name || '' },
      'Admin Ujian',
      'Pelimpahan tugas darurat'
    );

    const reloadedSlot = reassignResult.updatedSchedule?.proctorSchedules.find((p) => p.id === targetSlot.id);
    const history = reassignResult.updatedSchedule?.swapHistory?.[0];

    assert(
      'Exam Scheduler 22: Admin reassigns single proctor and permits proctoring own subject when teacher quota is limited',
      Boolean(reassignResult.success) &&
        reloadedSlot?.mainProctorName === sampleTeachers[0].full_name &&
        reloadedSlot?.isSwapped === true &&
        history?.type === 'REASSIGN',
      `Reassigned name: ${reloadedSlot?.mainProctorName}, IsSwapped: ${reloadedSlot?.isSwapped}, History: ${history?.reason}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 22: Error testing single proctor reassign', false, err?.message);
  }

  // ---------------------------------------------------------------------------
  // TEST 23: Smart Recommendation Engine for Mutual Proctor Swap
  // ---------------------------------------------------------------------------
  try {
    const multiDayConfig: ExamScheduleFormConfig = {
      examType: 'ASTS',
      examTitle: 'ASTS Ganjil Multi-Day',
      academicYear: testAcademicYear,
      semester: '1',
      startDate: '2026-09-28', // Senin
      endDate: '2026-09-29',   // Selasa
      sessionsPerDay: 2,
      sessionSlots: [
        { sessionNumber: 1, sessionName: 'Sesi 1', startTime: '07:30', endTime: '09:30' },
        { sessionNumber: 2, sessionName: 'Sesi 2', startTime: '10:00', endTime: '12:00' },
      ],
      selectedClasses: ['7A', '7B'],
      selectedSubjects: ['Matematika', 'Bahasa Indonesia', 'Informatika', 'IPA'],
      selectedTeacherIds: [
        sampleTeachers[0].id, // Ahmad Dahlan (Matematika)
        sampleTeachers[1].id, // Siti Aminah (Bahasa Indonesia)
        sampleTeachers[2].id, // Budi Santoso (Informatika)
        sampleTeachers[3].id, // Dewi Lestari (IPA)
      ],
      proctorsPerRoom: 1,
      excludeOwnSubject: false,
      excludeCommitteeProctor: false,
      assignBackupProctor: false,
    };

    const sched = ExamSchedulerService.generateSchedule(multiDayConfig, sampleTeachers, []);
    const slotA = sched.proctorSchedules[0];

    // 1. Get all smart swap candidates (unfiltered)
    const allCandidates = ExamSchedulerService.getSmartSwapCandidates(sched, slotA.id, undefined, sampleTeachers);

    // Verify all returned candidates are marked zero conflict
    const allZeroConflict = allCandidates.length > 0 && allCandidates.every((c) => c.isZeroConflict);

    // Verify none of the candidates have the same slot or the same proctor
    const noSelfSwap = allCandidates.every(
      (c) => c.slot.id !== slotA.id && c.slot.mainProctorId !== slotA.mainProctorId
    );

    // 2. Filter candidates specifically for 'Selasa'
    const selasaCandidates = ExamSchedulerService.getSmartSwapCandidates(sched, slotA.id, 'Selasa', sampleTeachers);
    const allAreSelasa = selasaCandidates.length > 0 && selasaCandidates.every((c) => c.targetDayName.toLowerCase() === 'selasa');

    // 3. Verify match scores are sorted descending
    let isSorted = true;
    for (let i = 0; i < allCandidates.length - 1; i++) {
      if (allCandidates[i].matchScore < allCandidates[i + 1].matchScore) {
        isSorted = false;
        break;
      }
    }

    assert(
      'Exam Scheduler 23: Smart Recommendation Engine generates 100% clash-free swap candidates with day filtering and score ranking',
      allCandidates.length > 0 &&
        allZeroConflict &&
        noSelfSwap &&
        selasaCandidates.length > 0 &&
        allAreSelasa &&
        isSorted,
      `All Candidates: ${allCandidates.length}, Selasa Candidates: ${selasaCandidates.length}, All Zero Conflict: ${allZeroConflict}, Sorted: ${isSorted}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 23: Error testing smart swap recommendation engine', false, err?.message);
  }

  // ---------------------------------------------------------------------------
  // TEST 24: Smart Recommendation Engine for Single Proctor Reassignment
  // ---------------------------------------------------------------------------
  try {
    const reassignConfig: ExamScheduleFormConfig = {
      examType: 'ASTS',
      examTitle: 'ASTS Reassign Test',
      academicYear: testAcademicYear,
      semester: '1',
      startDate: '2026-09-28',
      endDate: '2026-09-28',
      sessionsPerDay: 1,
      sessionSlots: [{ sessionNumber: 1, sessionName: 'Sesi 1', startTime: '07:30', endTime: '09:30' }],
      selectedClasses: ['7A'],
      selectedSubjects: ['Matematika'],
      selectedTeacherIds: [sampleTeachers[0].id], // Ahmad Dahlan assigned
      proctorsPerRoom: 1,
      excludeOwnSubject: false,
      excludeCommitteeProctor: false,
      assignBackupProctor: false,
    };

    const sched = ExamSchedulerService.generateSchedule(reassignConfig, sampleTeachers, []);
    const targetSlot = sched.proctorSchedules[0];

    // Get smart reassign candidates from all sample teachers
    const candidates = ExamSchedulerService.getSmartReassignCandidates(sched, targetSlot.id, sampleTeachers);

    // Target proctor (Ahmad Dahlan) should not be in candidate list
    const containsSelf = candidates.some((c) => c.teacherId === targetSlot.mainProctorId);

    // All other 4 teachers (Siti, Budi, Dewi, Hasan) should be available (isAvailable = true)
    const availableCount = candidates.filter((c) => c.isAvailable).length;

    // Available candidates should have duty count 0 and be ranked first
    const firstCandidate = candidates[0];

    assert(
      'Exam Scheduler 24: Smart Reassign Recommendation Engine ranks available teachers with lowest duty count and excludes current proctor',
      !containsSelf &&
        candidates.length === sampleTeachers.length - 1 &&
        availableCount === sampleTeachers.length - 1 &&
        firstCandidate.isAvailable === true &&
        firstCandidate.currentDutyCount === 0,
      `Total candidates: ${candidates.length}, Contains Self: ${containsSelf}, First candidate: ${firstCandidate?.teacherName} (Duties: ${firstCandidate?.currentDutyCount})`
    );
  } catch (err: any) {
    assert('Exam Scheduler 24: Error testing smart reassign recommendation engine', false, err?.message);
  }

  // ---------------------------------------------------------------------------
  // TEST 25: Cross-Level Scheduling Anti-Clash (SMP & SMA Ruang 6)
  // ---------------------------------------------------------------------------
  try {
    // 1. Simulate existing SMA schedule in Ruang 6 with Ahmad Dahlan on 2026-09-28 Sesi 1
    const smaSlot: ExamProctorItem = {
      id: 'proc_SMA_Ruang6_2026-09-28_s1',
      date: '2026-09-28',
      dayName: 'Senin',
      sessionNumber: 1,
      startTime: '07:30',
      endTime: '09:00',
      roomName: 'Ruang 6',
      className: '10, 11, 12',
      subject: 'Fisika SMA',
      mainProctorId: sampleTeachers[0].id, // Ahmad Dahlan
      mainProctorName: sampleTeachers[0].full_name,
      educationLevel: 'SMA',
    };

    // 2. Generate SMP schedule on identical date & session, passing SMA Ruang 6 in existingCrossLevelProctors
    const smpConfig: ExamScheduleFormConfig = {
      examType: 'ASTS',
      examTitle: 'ASTS SMP Anti-Clash Test',
      educationLevel: 'SMP',
      academicYear: testAcademicYear,
      semester: '1',
      startDate: '2026-09-28',
      endDate: '2026-09-28',
      sessionsPerDay: 1,
      sessionSlots: [{ sessionNumber: 1, sessionName: 'Sesi 1', startTime: '07:30', endTime: '09:00' }],
      selectedClasses: ['7A', '7B'],
      selectedSubjects: ['PAI'],
      totalRooms: 2,
      selectedTeacherIds: sampleTeachers.map((t) => t.id),
      proctorsPerRoom: 1,
      excludeOwnSubject: false,
      excludeCommitteeProctor: false,
      assignBackupProctor: false,
      existingCrossLevelProctors: [smaSlot],
    };

    const smpSched = ExamSchedulerService.generateSchedule(smpConfig, sampleTeachers, []);
    const proctorsInSlot1 = smpSched.proctorSchedules.filter(
      (p) => p.date === '2026-09-28' && p.sessionNumber === 1
    );

    // Ahmad Dahlan MUST NOT be assigned in SMP slot 1 because he is already in SMA Ruang 6
    const ahmadInSmp = proctorsInSlot1.some(
      (p) => p.mainProctorId === sampleTeachers[0].id || p.mainProctorName === sampleTeachers[0].full_name
    );

    assert(
      'Exam Scheduler 25: Cross-level anti-clash prevents proctors assigned in SMA Ruang 6 from being double-booked in SMP',
      !ahmadInSmp && proctorsInSlot1.length === 2,
      `Ahmad Dahlan double-booked in SMP: ${ahmadInSmp}, Assigned in SMP R1 & R2: ${proctorsInSlot1.map((p) => p.mainProctorName).join(', ')}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 25: Error testing cross-level anti-clash', false, err?.message);
  }

  // ---------------------------------------------------------------------------
  // TEST 26: Cross-Level Proctor Swap (SMP Ruang 1 & SMA Ruang 6)
  // ---------------------------------------------------------------------------
  try {
    const smpSchedule: ExamScheduleData = {
      id: 'sched_smp_swap_test',
      educationLevel: 'SMP',
      config: {
        examType: 'ASTS',
        examTitle: 'ASTS SMP',
        academicYear: testAcademicYear,
        semester: '1',
        startDate: '2026-09-28',
        endDate: '2026-09-29',
        sessionsPerDay: 1,
        sessionSlots: [{ sessionNumber: 1, sessionName: 'Sesi 1', startTime: '07:30', endTime: '09:00' }],
        selectedClasses: ['7A'],
        selectedSubjects: ['PAI'],
        selectedTeacherIds: [sampleTeachers[1].id],
        proctorsPerRoom: 1,
        excludeOwnSubject: false,
        excludeCommitteeProctor: false,
        assignBackupProctor: false,
      },
      subjectSchedules: [],
      proctorSchedules: [
        {
          id: 'proc_smp_slot_senin',
          date: '2026-09-28',
          dayName: 'Senin',
          sessionNumber: 1,
          startTime: '07:30',
          endTime: '09:00',
          roomName: 'Ruang 1',
          className: '7A',
          subject: 'PAI SMP',
          mainProctorId: sampleTeachers[1].id, // Siti Aminah
          mainProctorName: sampleTeachers[1].full_name,
          educationLevel: 'SMP',
        },
      ],
      summary: { totalDays: 1, totalSessions: 1, totalClasses: 1, totalSubjects: 1, totalProctorsAssigned: 1, averageSessionsPerTeacher: 1 },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const smaSchedule: ExamScheduleData = {
      id: 'sched_sma_swap_test',
      educationLevel: 'SMA',
      config: {
        examType: 'ASTS',
        examTitle: 'ASTS SMA',
        academicYear: testAcademicYear,
        semester: '1',
        startDate: '2026-09-29',
        endDate: '2026-09-29',
        sessionsPerDay: 1,
        sessionSlots: [{ sessionNumber: 1, sessionName: 'Sesi 1', startTime: '07:30', endTime: '09:00' }],
        selectedClasses: ['10, 11, 12'],
        selectedSubjects: ['Fisika SMA'],
        selectedTeacherIds: [sampleTeachers[0].id],
        proctorsPerRoom: 1,
        excludeOwnSubject: false,
        excludeCommitteeProctor: false,
        assignBackupProctor: false,
      },
      subjectSchedules: [],
      proctorSchedules: [
        {
          id: 'proc_sma_slot_selasa_r6',
          date: '2026-09-29',
          dayName: 'Selasa',
          sessionNumber: 1,
          startTime: '07:30',
          endTime: '09:00',
          roomName: 'Ruang 6',
          className: '10, 11, 12',
          subject: 'Fisika SMA',
          mainProctorId: sampleTeachers[0].id, // Ahmad Dahlan
          mainProctorName: sampleTeachers[0].full_name,
          educationLevel: 'SMA',
        },
      ],
      summary: { totalDays: 1, totalSessions: 1, totalClasses: 1, totalSubjects: 1, totalProctorsAssigned: 1, averageSessionsPerTeacher: 1 },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Swap Siti Aminah (SMP Ruang 1 Senin) with Ahmad Dahlan (SMA Ruang 6 Selasa)
    const swapRes = ExamSchedulerService.swapProctorsCrossLevel(
      smpSchedule,
      smaSchedule,
      'proc_smp_slot_senin',
      'proc_sma_slot_selasa_r6',
      'Admin Kurikulum',
      'Tukar jadwal lintas jenjang SMP-SMA'
    );

    const smpSlotAfter = swapRes.updatedScheduleA?.proctorSchedules.find((p) => p.id === 'proc_smp_slot_senin');
    const smaSlotAfter = swapRes.updatedScheduleB?.proctorSchedules.find((p) => p.id === 'proc_sma_slot_selasa_r6');

    assert(
      'Exam Scheduler 26: Cross-level proctor swap between SMP Ruang 1 and SMA Ruang 6 exchanges proctors and logs audit in both schedules',
      swapRes.success === true &&
        smpSlotAfter?.mainProctorId === sampleTeachers[0].id && // Now Ahmad Dahlan in SMP Ruang 1
        smaSlotAfter?.mainProctorId === sampleTeachers[1].id && // Now Siti Aminah in SMA Ruang 6
        swapRes.updatedScheduleA?.swapHistory?.length === 1 &&
        swapRes.updatedScheduleB?.swapHistory?.length === 1,
      `Success: ${swapRes.success}, SMP Proctor: ${smpSlotAfter?.mainProctorName}, SMA Proctor: ${smaSlotAfter?.mainProctorName}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 26: Error testing cross-level proctor swap', false, err?.message);
  }

  // ---------------------------------------------------------------------------
  // TEST 27: Smart Recommendation Engine Suggests Ruang 6 (SMA) as Swap Candidate
  // ---------------------------------------------------------------------------
  try {
    const smpSched: ExamScheduleData = {
      id: 'sched_smp_rec',
      educationLevel: 'SMP',
      config: {
        examType: 'ASTS',
        examTitle: 'ASTS SMP',
        academicYear: testAcademicYear,
        semester: '1',
        startDate: '2026-09-28',
        endDate: '2026-09-28',
        sessionsPerDay: 1,
        sessionSlots: [{ sessionNumber: 1, sessionName: 'Sesi 1', startTime: '07:30', endTime: '09:00' }],
        selectedClasses: ['7A'],
        selectedSubjects: ['Matematika'],
        selectedTeacherIds: [sampleTeachers[0].id],
        proctorsPerRoom: 1,
        excludeOwnSubject: false,
        excludeCommitteeProctor: false,
        assignBackupProctor: false,
      },
      subjectSchedules: [],
      proctorSchedules: [
        {
          id: 'proc_smp_senin_slot1',
          date: '2026-09-28',
          dayName: 'Senin',
          sessionNumber: 1,
          startTime: '07:30',
          endTime: '09:00',
          roomName: 'Ruang 1',
          className: '7A',
          subject: 'Matematika',
          mainProctorId: sampleTeachers[0].id, // Ahmad Dahlan
          mainProctorName: sampleTeachers[0].full_name,
          educationLevel: 'SMP',
        },
      ],
      summary: { totalDays: 1, totalSessions: 1, totalClasses: 1, totalSubjects: 1, totalProctorsAssigned: 1, averageSessionsPerTeacher: 1 },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const smaRuang6Slot: ExamProctorItem = {
      id: 'proc_sma_selasa_ruang6',
      date: '2026-09-29',
      dayName: 'Selasa',
      sessionNumber: 1,
      startTime: '07:30',
      endTime: '09:00',
      roomName: 'Ruang 6',
      className: '10, 11, 12',
      subject: 'Biologi SMA',
      mainProctorId: sampleTeachers[2].id, // Budi Santoso
      mainProctorName: sampleTeachers[2].full_name,
      educationLevel: 'SMA',
    };

    // Candidate search for Ahmad Dahlan in SMP, passing SMA Ruang 6 in additionalProctors
    const candidates = ExamSchedulerService.getSmartSwapCandidates(
      smpSched,
      'proc_smp_senin_slot1',
      'ALL',
      sampleTeachers,
      [smaRuang6Slot]
    );

    const hasRuang6Sma = candidates.some(
      (c) => c.slot.id === 'proc_sma_selasa_ruang6' && c.slot.roomName === 'Ruang 6' && c.isZeroConflict
    );

    assert(
      'Exam Scheduler 27: Smart Recommendation Engine successfully presents Ruang 6 (SMA) as a 100% clash-free swap candidate for SMP',
      hasRuang6Sma && candidates.length > 0,
      `Ruang 6 SMA Suggested: ${hasRuang6Sma}, Total Candidates: ${candidates.length}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 27: Error testing smart recommendations with Ruang 6 SMA', false, err?.message);
  }

  // Test 28: In-place Exam Subject Swap between two sessions without re-prompting AI
  try {
    const swapSubjectConfig: ExamScheduleFormConfig = {
      examType: 'ASTS',
      examTitle: 'ASTS Ganjil',
      academicYear: testAcademicYear,
      semester: '1',
      startDate: '2026-09-28',
      endDate: '2026-09-29',
      sessionsPerDay: 1,
      sessionSlots: [{ sessionNumber: 1, sessionName: 'Sesi 1', startTime: '07:30', endTime: '09:30' }],
      selectedClasses: ['7A', '8A'],
      selectedSubjects: ['Matematika', 'Bahasa Indonesia'],
      selectedTeacherIds: sampleTeachers.map((t) => t.id),
      proctorsPerRoom: 1,
      excludeOwnSubject: false,
      excludeCommitteeProctor: false,
      assignBackupProctor: false,
    };

    const initialSchedule = ExamSchedulerService.generateSchedule(swapSubjectConfig, sampleTeachers, []);

    // Slot A: 2026-09-28 Sesi 1 (Matematika)
    // Slot B: 2026-09-29 Sesi 1 (Bahasa Indonesia)
    const swapResult = ExamSchedulerService.swapSubjectsBetweenSessions(
      initialSchedule,
      { date: '2026-09-28', sessionNumber: 1 },
      { date: '2026-09-29', sessionNumber: 1 },
      'Admin Kurikulum'
    );

    const updated = swapResult.updatedSchedule;
    const subjsDay1 = updated?.subjectSchedules.filter((s) => s.date === '2026-09-28').map((s) => s.subject);
    const subjsDay2 = updated?.subjectSchedules.filter((s) => s.date === '2026-09-29').map((s) => s.subject);
    const proctorsDay1 = updated?.proctorSchedules.filter((p) => p.date === '2026-09-28').map((p) => p.subject);
    const proctorsDay2 = updated?.proctorSchedules.filter((p) => p.date === '2026-09-29').map((p) => p.subject);

    const isDay1Swapped = subjsDay1?.every((s) => s === 'Bahasa Indonesia') && proctorsDay1?.every((s) => s === 'Bahasa Indonesia');
    const isDay2Swapped = subjsDay2?.every((s) => s === 'Matematika') && proctorsDay2?.every((s) => s === 'Matematika');
    const hasHistory = updated?.swapHistory?.some((h) => h.type === 'SWAP_SUBJECTS');

    assert(
      'Exam Scheduler 28: swapSubjectsBetweenSessions swaps subjects across all classes and syncs proctor schedules with audit history',
      Boolean(swapResult.success && isDay1Swapped && isDay2Swapped && hasHistory),
      `Success: ${swapResult.success}, Day 1 subjs: ${subjsDay1?.join(',')}, Day 2 subjs: ${subjsDay2?.join(',')}, HasHistory: ${hasHistory}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 28: Error testing subject swap between sessions', false, err?.message);
  }

  // Test 29: In-place Single Session Subject Replacement
  try {
    const replaceConfig: ExamScheduleFormConfig = {
      examType: 'ASTS',
      examTitle: 'ASTS Ganjil',
      academicYear: testAcademicYear,
      semester: '1',
      startDate: '2026-09-28',
      endDate: '2026-09-28',
      sessionsPerDay: 1,
      sessionSlots: [{ sessionNumber: 1, sessionName: 'Sesi 1', startTime: '07:30', endTime: '09:30' }],
      selectedClasses: ['7A'],
      selectedSubjects: ['Matematika'],
      selectedTeacherIds: sampleTeachers.map((t) => t.id),
      proctorsPerRoom: 1,
      excludeOwnSubject: false,
      excludeCommitteeProctor: false,
      assignBackupProctor: false,
    };

    const initialSchedule = ExamSchedulerService.generateSchedule(replaceConfig, sampleTeachers, []);

    const replaceResult = ExamSchedulerService.replaceSubjectInSession(
      initialSchedule,
      { date: '2026-09-28', sessionNumber: 1 },
      'Informatika Terapan',
      undefined,
      'Admin Kurikulum'
    );

    const updated = replaceResult.updatedSchedule;
    const newSubject = updated?.subjectSchedules[0]?.subject;
    const newProctorSubject = updated?.proctorSchedules[0]?.subject;
    const hasHistory = updated?.swapHistory?.some((h) => h.type === 'REPLACE_SUBJECT');

    assert(
      'Exam Scheduler 29: replaceSubjectInSession updates subject in session, syncs proctor schedule and records audit trail',
      Boolean(replaceResult.success && newSubject === 'Informatika Terapan' && newProctorSubject === 'Informatika Terapan' && hasHistory),
      `Success: ${replaceResult.success}, Subject: ${newSubject}, ProctorSubject: ${newProctorSubject}, HasHistory: ${hasHistory}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 29: Error testing replaceSubjectInSession', false, err?.message);
  }

  // Test 30: Cross-layer Synchronization for SMA Schedule (Senin-Jumat 12 Subjects)
  try {
    const canonical = ExamScheduleRepository.createCanonicalSmaSchedule(testAcademicYear, 'ASTS');
    await ExamScheduleRepository.saveSchedule(canonical, 'SMA');
    const smaSchedule = await ExamScheduleRepository.getSchedule(testAcademicYear, 'ASTS', 'SMA');

    const seninSubjs = smaSchedule?.subjectSchedules
      .filter((s) => s.dayName.toLowerCase() === 'senin')
      .map((s) => s.subject);
    const selasaSubjs = smaSchedule?.subjectSchedules
      .filter((s) => s.dayName.toLowerCase() === 'selasa')
      .map((s) => s.subject);
    const rabuSubjs = smaSchedule?.subjectSchedules
      .filter((s) => s.dayName.toLowerCase() === 'rabu')
      .map((s) => s.subject);
    const kamisSubjs = smaSchedule?.subjectSchedules
      .filter((s) => s.dayName.toLowerCase() === 'kamis')
      .map((s) => s.subject);
    const jumatSubjs = smaSchedule?.subjectSchedules
      .filter((s) => s.dayName.toLowerCase() === 'jumat')
      .map((s) => s.subject);

    const proctorSeninS1 = smaSchedule?.proctorSchedules.find((p) => p.dayName.toLowerCase() === 'senin' && p.sessionNumber === 1);
    const proctorSeninS2 = smaSchedule?.proctorSchedules.find((p) => p.dayName.toLowerCase() === 'senin' && p.sessionNumber === 2);
    const proctorRabuS2 = smaSchedule?.proctorSchedules.find((p) => p.dayName.toLowerCase() === 'rabu' && p.sessionNumber === 2);

    const isSeninValid = Boolean(seninSubjs?.includes('PAI') && seninSubjs?.includes('Biologi'));
    const isSelasaValid = Boolean(selasaSubjs?.includes('Matematika') && selasaSubjs?.includes('Pendidikan Pancasila'));
    const isRabuValid = Boolean(rabuSubjs?.includes('B. Indonesia') && rabuSubjs?.includes('Akuntansi') && rabuSubjs?.includes('B. Arab'));
    const isKamisValid = Boolean(kamisSubjs?.includes('B. Inggris') && kamisSubjs?.includes('Ekonomi') && kamisSubjs?.includes('Informatika'));
    const isJumatValid = Boolean(jumatSubjs?.includes('Hadits') && jumatSubjs?.includes('BTQ'));

    const isProctorSynced =
      proctorSeninS1?.subject === 'PAI' &&
      proctorSeninS2?.subject === 'Biologi' &&
      proctorRabuS2?.subject === 'Akuntansi';

    assert(
      'Exam Scheduler 30: SMA schedule is 100% synchronized across subjects, proctor roster, and days (Senin: PAI, Biologi | Selasa: Matematika, PP | Rabu: B.Indo, Akuntansi, B.Arab | Kamis: B.Ing, Ekonomi, Info | Jumat: Hadits, BTQ)',
      Boolean(
        smaSchedule &&
        isSeninValid &&
        isSelasaValid &&
        isRabuValid &&
        isKamisValid &&
        isJumatValid &&
        isProctorSynced &&
        smaSchedule.summary.totalSubjects === 12
      ),
      `Senin: ${seninSubjs?.slice(0, 2).join(',')}, Selasa: ${selasaSubjs?.slice(0, 2).join(',')}, Rabu: ${rabuSubjs?.slice(0, 3).join(',')}, Kamis: ${kamisSubjs?.slice(0, 3).join(',')}, Jumat: ${jumatSubjs?.slice(0, 2).join(',')}, ProctorSynced: ${isProctorSynced}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 30: Error verifying SMA synchronized schedule', false, err?.message);
  }

  // Test 31: Cross-layer Synchronization for SMP Schedule (Senin-Jumat 12 Subjects & 5 Rooms)
  try {
    const canonicalSmp = ExamScheduleRepository.createCanonicalSmpSchedule(testAcademicYear, 'ASTS');
    await ExamScheduleRepository.saveSchedule(canonicalSmp, 'SMP');
    const smpSchedule = await ExamScheduleRepository.getSchedule(testAcademicYear, 'ASTS', 'SMP');

    const proctorsSeninS1 = smpSchedule?.proctorSchedules.filter((p) => p.dayName.toLowerCase() === 'senin' && p.sessionNumber === 1);
    const r1 = proctorsSeninS1?.find((p) => p.roomName === 'Ruang 1');
    const r2 = proctorsSeninS1?.find((p) => p.roomName === 'Ruang 2');
    const r3 = proctorsSeninS1?.find((p) => p.roomName === 'Ruang 3');
    const r4 = proctorsSeninS1?.find((p) => p.roomName === 'Ruang 4');
    const r5 = proctorsSeninS1?.find((p) => p.roomName === 'Ruang 5');

    const isSeninS1Valid = Boolean(
      r1?.mainProctorName.includes('Dafa Maulana') &&
      r2?.mainProctorName.includes('Qodiatul Asrof') &&
      r3?.mainProctorName.includes('Widianingsih') &&
      r4?.mainProctorName.includes('Adi Prasetyo') &&
      r5?.mainProctorName.includes('Iqbal')
    );

    const proctorsJumatS2 = smpSchedule?.proctorSchedules.filter((p) => p.dayName.toLowerCase() === 'jumat' && p.sessionNumber === 2);
    const jR1 = proctorsJumatS2?.find((p) => p.roomName === 'Ruang 1');
    const jR2 = proctorsJumatS2?.find((p) => p.roomName === 'Ruang 2');
    const jR3 = proctorsJumatS2?.find((p) => p.roomName === 'Ruang 3');
    const jR4 = proctorsJumatS2?.find((p) => p.roomName === 'Ruang 4');
    const jR5 = proctorsJumatS2?.find((p) => p.roomName === 'Ruang 5');

    const isJumatS2Valid = Boolean(
      jR1?.mainProctorName.includes('Nurul Farhiya') &&
      jR2?.mainProctorName.includes('Mira Nurdianti') &&
      jR3?.mainProctorName.includes('Qodiatul Asrof') &&
      jR4?.mainProctorName.includes('Fitri Ani') &&
      jR5?.mainProctorName.includes('Mawar Andinia')
    );

    assert(
      'Exam Scheduler 31: SMP schedule is 100% synchronized with official photo across 5 rooms (Ruang 1-5) and 12 subjects',
      Boolean(
        smpSchedule &&
        smpSchedule.proctorSchedules.length === 60 &&
        smpSchedule.config.totalRooms === 5 &&
        isSeninS1Valid &&
        isJumatS2Valid
      ),
      `Proctor count: ${smpSchedule?.proctorSchedules.length}, TotalRooms: ${smpSchedule?.config.totalRooms}, SeninS1Valid: ${isSeninS1Valid}, JumatS2Valid: ${isJumatS2Valid}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 31: Error verifying SMP synchronized schedule', false, err?.message);
  }

  // Test 32: Verified Session Hours (SMP & SMA official timetable matching physical photo)
  try {
    const smpSchedule = await ExamScheduleRepository.getSchedule(testAcademicYear, 'ASTS', 'SMP');
    const smaSchedule = await ExamScheduleRepository.getSchedule(testAcademicYear, 'ASTS', 'SMA');

    const verifySmpSessions = (sched: ExamScheduleData | null) => {
      if (!sched) return false;
      const s1 = sched.proctorSchedules.filter((p) => p.sessionNumber === 1);
      const s2 = sched.proctorSchedules.filter((p) => p.sessionNumber === 2);
      const s3 = sched.proctorSchedules.filter((p) => p.sessionNumber === 3);

      const s1Valid = s1.every((p) => p.startTime === '08:00' && p.endTime === '09:30');
      const s2Valid = s2.every((p) => p.startTime === '10:00' && p.endTime === '11:00');
      const s3Valid = s3.every((p) => p.startTime === '11:00' && p.endTime === '12:00');

      return s1Valid && s2Valid && s3Valid;
    };

    const verifySmaSessions = (sched: ExamScheduleData | null) => {
      if (!sched) return false;
      const jumatS1 = sched.proctorSchedules.find((p) => p.dayName.toLowerCase() === 'jumat' && p.sessionNumber === 1);
      const jumatS2 = sched.proctorSchedules.find((p) => p.dayName.toLowerCase() === 'jumat' && p.sessionNumber === 2);
      const seninS1 = sched.proctorSchedules.find((p) => p.dayName.toLowerCase() === 'senin' && p.sessionNumber === 1);
      const seninS2 = sched.proctorSchedules.find((p) => p.dayName.toLowerCase() === 'senin' && p.sessionNumber === 2);
      const rabuS3 = sched.proctorSchedules.find((p) => p.dayName.toLowerCase() === 'rabu' && p.sessionNumber === 3);

      const jumatValid = jumatS1?.startTime === '07:15' && jumatS1?.endTime === '08:45' &&
                         jumatS2?.startTime === '09:00' && jumatS2?.endTime === '10:30';
      const weekdayValid = seninS1?.startTime === '07:30' && seninS1?.endTime === '09:00' &&
                           seninS2?.startTime === '09:30' && seninS2?.endTime === '11:00' &&
                           rabuS3?.startTime === '11:15' && rabuS3?.endTime === '12:45';

      return Boolean(jumatValid && weekdayValid);
    };

    const smpTimesOk = verifySmpSessions(smpSchedule);
    const smaTimesOk = verifySmaSessions(smaSchedule);

    assert(
      'Exam Scheduler 32: SMA strictly adheres to exact session hours from official photo (07:30-09:00, 09:30-11:00, 11:15-12:45, Jumat 07:15-08:45, 09:00-10:30)',
      smpTimesOk && smaTimesOk,
      `smpTimesOk: ${smpTimesOk}, smaTimesOk: ${smaTimesOk}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 32: Error verifying session hours', false, err?.message);
  }

  // Test 33: Cross-Level Proctor Conflict Diagnosis (SMP vs SMA)
  try {
    const smpSchedule = await ExamScheduleRepository.getSchedule(testAcademicYear, 'ASTS', 'SMP');
    const smaSchedule = await ExamScheduleRepository.getSchedule(testAcademicYear, 'ASTS', 'SMA');

    const conflicts = ExamScheduleRepository.detectCrossLevelProctorConflicts(smpSchedule, smaSchedule);

    const hasExactSingleConflict = conflicts.length === 1;
    const firstConflict = conflicts[0];
    const isQodiatulMondayS2 = Boolean(
      firstConflict &&
      firstConflict.dayName === 'Senin' &&
      firstConflict.sessionNumber === 2 &&
      firstConflict.teacherName.includes('Qodiatul Asrof') &&
      firstConflict.smpDuty.roomName === 'Ruang 4' &&
      firstConflict.smaDuty.roomName === 'Ruang 06' &&
      firstConflict.availableReplacementTeachers.length >= 5
    );

    assert(
      'Exam Scheduler 33: Accurately diagnoses exactly 1 cross-level proctor collision on physical paper (Qodiatul Asrof Ramadhoni on Senin Sesi 2: SMP Ruang 4 vs SMA Ruang 06)',
      hasExactSingleConflict && isQodiatulMondayS2,
      `Found ${conflicts.length} conflicts. First: ${firstConflict?.teacherName} on ${firstConflict?.dayName} S${firstConflict?.sessionNumber}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 33: Error diagnosing cross-level proctor conflicts', false, err?.message);
  }

  // Test 34: Canonical ASAS Schedule Integrity (Ruang 1 s.d. 7, 12 Sesi, 84 Proctor Slots, Zero Conflicts)
  try {
    const canonicalAsas = ExamScheduleRepository.createCanonicalAsasSchedule(testAcademicYear);
    await ExamScheduleRepository.saveSchedule(canonicalAsas, 'SMP');
    const asasSchedule = await ExamScheduleRepository.getSchedule(testAcademicYear, 'ASAS', 'SMP');

    const totalSlots = asasSchedule?.proctorSchedules.length || 0;
    const totalRooms = asasSchedule?.config.totalRooms || 0;

    // Check specific proctor allocations from JADWAL NGAWAS ASAS.xlsx
    // Senin S1: R1=Ridho (13), R2=Iqbal (7), R3=Fitri (4), R4=Widianingsih (10), R5=Septi (9), R6=Nurul (3), R7=Qodi (2)
    const seninS1 = asasSchedule?.proctorSchedules.filter((p) => p.date === '2026-12-07' && p.sessionNumber === 1);
    const seninS2 = asasSchedule?.proctorSchedules.filter((p) => p.date === '2026-12-07' && p.sessionNumber === 2);
    const r1Senin = seninS1?.find((p) => p.roomName === 'Ruang 1');
    const r7Senin = seninS1?.find((p) => p.roomName === 'Ruang 7');

    const isSeninS1Exact = Boolean(
      r1Senin?.mainProctorName.includes('Ridho') &&
      r7Senin?.mainProctorName.includes('Qodiatul Asrof') &&
      seninS1?.every((p) => p.subject === 'PAI & BP' && p.startTime === '08:00' && p.endTime === '09:30')
    );
    // Senin S2 R3=Septi (9); Jumat S2: R1=Widianingsih (10), R6=Windiani (5), R7=Fitri (4)
    const r3SeninS2 = seninS2?.find((p) => p.roomName === 'Ruang 3');
    const isSeninS2Exact = Boolean(
      seninS2?.length === 7 &&
      r3SeninS2?.mainProctorName.includes('Septi') &&
      seninS2.every((p) => p.subject === 'IPA' && p.startTime === '10:00' && p.endTime === '11:30') &&
      (asasSchedule?.subjectSchedules || [])
        .filter((s) => s.date === '2026-12-07' && s.sessionNumber === 2)
        .every((s) => s.subject === 'IPA' && s.startTime === '10:00' && s.endTime === '11:30')
    );

    const expectedAsasSubjects = [
      'PAI & BP',
      'IPA',
      'Matematika',
      'Pendidikan Pancasila',
      'Bahasa Arab',
      'Bahasa Indonesia',
      'Akuntansi',
      'Ekonomi',
      'Bahasa Inggris',
      'Informatika',
      'Hadits',
      'BK',
    ];
    const actualSelectedSubjects = asasSchedule?.config.selectedSubjects || [];
    const hasAll12AsasSubjects =
      actualSelectedSubjects.length === expectedAsasSubjects.length &&
      expectedAsasSubjects.every((subj) => actualSelectedSubjects.includes(subj));

    // Jumat S2: R1=Widianingsih (10), R6=Windiani (5), R7=Fitri (4)
    const jumatS2 = asasSchedule?.proctorSchedules.filter((p) => p.date === '2026-12-11' && p.sessionNumber === 2);
    const r1Jumat = jumatS2?.find((p) => p.roomName === 'Ruang 1');
    const r6Jumat = jumatS2?.find((p) => p.roomName === 'Ruang 6');
    const r7Jumat = jumatS2?.find((p) => p.roomName === 'Ruang 7');

    const isJumatS2Exact = Boolean(
      r1Jumat?.mainProctorName.includes('Widianingsih') &&
      r6Jumat?.mainProctorName.includes('Windiani') &&
      r7Jumat?.mainProctorName.includes('Fitri') &&
      jumatS2?.every((p) => p.subject === 'BK' && p.startTime === '10:00' && p.endTime === '11:00')
    );

    const officeList = asasSchedule?.officeSupervisors || [];
    const hasOfficeSupervisors =
      officeList.length === 5 &&
      officeList[0]?.dayName === 'Senin' &&
      officeList[0]?.supervisorName === 'Bu Mira' &&
      officeList[1]?.dayName === 'Selasa' &&
      officeList[1]?.supervisorName === 'Bu Dini' &&
      officeList[2]?.dayName === 'Rabu' &&
      officeList[2]?.supervisorName === 'Bu Septi' &&
      officeList[3]?.dayName === 'Kamis' &&
      officeList[3]?.supervisorName === 'Pa Dafa' &&
      officeList[4]?.dayName === 'Jumat' &&
      officeList[4]?.supervisorName === 'Bu Mira dan Bu Septi';

    // Verify zero conflict across all 84 slots (no teacher in two rooms at the same session)
    let conflictFound = false;
    const sessionSlotsMap: Record<string, Set<string>> = {};
    const allSlotsSmp = (asasSchedule?.proctorSchedules || []).every((p) => p.educationLevel === 'SMP');
    const r7HasRuang7Class = r7Senin?.className === 'Ruang 7';
    (asasSchedule?.proctorSchedules || []).forEach((p) => {
      const slotKey = `${p.date}_s${p.sessionNumber}`;
      if (!sessionSlotsMap[slotKey]) sessionSlotsMap[slotKey] = new Set();
      if (sessionSlotsMap[slotKey].has(p.mainProctorId)) {
        conflictFound = true;
      }
      sessionSlotsMap[slotKey].add(p.mainProctorId);
    });

    assert(
      'Exam Scheduler 34: Canonical ASAS schedule has 84 proctor slots across 7 rooms (Ruang 1-7), 12 official subjects, Senin Sesi 2 10:00-11:30, office standby schedule, zero collisions, and 100% SMP',
      Boolean(
        asasSchedule &&
        totalSlots === 84 &&
        totalRooms === 7 &&
        !conflictFound &&
        isSeninS1Exact &&
        isSeninS2Exact &&
        hasAll12AsasSubjects &&
        isJumatS2Exact &&
        hasOfficeSupervisors &&
        allSlotsSmp &&
        r7HasRuang7Class
      ),
      `Total slots: ${totalSlots}/84, Total rooms: ${totalRooms}/7, SeninS2(11:30): ${isSeninS2Exact}, 12Subjects: ${hasAll12AsasSubjects}, Office: ${hasOfficeSupervisors}, Zero conflict: ${!conflictFound}, All SMP: ${allSlotsSmp}, R7 class: ${r7Senin?.className}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 34: Error verifying canonical ASAS schedule', false, err?.message);
  }

  // Test 35: Dynamic Excel ASAS Workbook Parser (parseAsasExcelWorkbook) + Matrix/Export Office Duty Sync
  try {
    const templatePath = path.resolve('public/templates/JADWAL_NGAWAS_ASAS.xlsx');
    const exists = fs.existsSync(templatePath);
    let parseOk = false;
    let parsedCount = 0;
    let parsedAllSmp = false;
    let parsedR7ClassOk = false;
    let matchesCanonicalExactly = false;
    let matrixAndExportOk = false;

    if (exists) {
      const fileBuffer = fs.readFileSync(templatePath);
      const wb = XLSX.read(fileBuffer, { type: 'buffer' });
      const parsedData = ExamScheduleRepository.parseAsasExcelWorkbook(wb, testAcademicYear);
      const canonicalCheck = ExamScheduleRepository.createCanonicalAsasSchedule(testAcademicYear);
      parsedCount = parsedData.proctorSchedules.length;
      parsedAllSmp = parsedData.proctorSchedules.every((p) => p.educationLevel === 'SMP');
      const r7Sample = parsedData.proctorSchedules.find((p) => p.roomName === 'Ruang 7');
      const mondayS2Parsed = parsedData.proctorSchedules.filter((p) => p.date === '2026-12-07' && p.sessionNumber === 2);
      const rabuS2Parsed = parsedData.proctorSchedules.find((p) => p.date === '2026-12-09' && p.sessionNumber === 2);
      const jumatS2Parsed = parsedData.proctorSchedules.find((p) => p.date === '2026-12-11' && p.sessionNumber === 2);
      parsedR7ClassOk = r7Sample?.className === 'Ruang 7';
      matchesCanonicalExactly =
        parsedCount === canonicalCheck.proctorSchedules.length &&
        parsedData.proctorSchedules.every((p, idx) => {
          const canon = canonicalCheck.proctorSchedules[idx];
          return (
            Boolean(canon) &&
            p.date === canon.date &&
            p.sessionNumber === canon.sessionNumber &&
            p.roomName === canon.roomName &&
            p.mainProctorId === canon.mainProctorId
          );
        });

      const parsedOfficeOk =
        (parsedData.officeSupervisors?.length || 0) === 5 &&
        parsedData.officeSupervisors?.[1]?.supervisorName === 'Bu Dini' &&
        parsedData.officeSupervisors?.[4]?.supervisorName === 'Bu Mira dan Bu Septi';

      const builtMatrix = ExamMatrixBuilderService.buildMatrix(parsedData, []);
      const a4Html = ExamWordExporterService.generateOfficialA4PrintHtml(builtMatrix);
      const wordHtml = ExamWordExporterService.generateWordHtml(builtMatrix);
      matrixAndExportOk =
        (builtMatrix.officeSupervisors?.length || 0) === 5 &&
        a4Html.includes('JADWAL NGAWAS DI KANTOR') &&
        a4Html.includes('Bu Mira dan Bu Septi') &&
        a4Html.includes('Bu Dini') &&
        wordHtml.includes('JADWAL NGAWAS DI KANTOR') &&
        wordHtml.includes('Pa Dafa');

      parseOk =
        parsedCount === 84 &&
        parsedData.config.totalRooms === 7 &&
        parsedAllSmp &&
        parsedR7ClassOk &&
        matchesCanonicalExactly &&
        parsedOfficeOk &&
        matrixAndExportOk &&
        mondayS2Parsed.every((p) => p.subject === 'IPA' && p.endTime === '11:30') &&
        rabuS2Parsed?.subject === 'Akuntansi' &&
        jumatS2Parsed?.subject === 'BK';
    }

    assert(
      'Exam Scheduler 35: parseAsasExcelWorkbook parses updated JADWAL_NGAWAS_ASAS.xlsx 1:1 with canonical slots and exports office standby schedule',
      exists && parseOk,
      `Template exists: ${exists}, Parsed count: ${parsedCount}/84, Canonical1to1: ${matchesCanonicalExactly}, ExportOffice: ${matrixAndExportOk}, All SMP: ${parsedAllSmp}, R7 class: ${parsedR7ClassOk}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 35: Error parsing ASAS Excel file', false, err?.message);
  }

  // Test 36: Teacher Personal Duties Retrieval for ASAS (getTeacherExamDuties)
  try {
    const [dafaResult, windianiResult] = await Promise.all([
      ExamScheduleRepository.getTeacherExamDuties(
        'usr_admin_001',
        testAcademicYear,
        'SMP',
        'Dafa Maulana, S.Pd'
      ),
      ExamScheduleRepository.getTeacherExamDuties(
        'usr_guru_008',
        testAcademicYear,
        'SMP',
        'Windiani, S.E., G.r'
      ),
    ]);

    const dafaDutyCount = dafaResult?.duties.length || 0;
    const windianiDutyCount = windianiResult?.duties.length || 0;
    const isAsas = dafaResult?.schedule.config.examType === 'ASAS';
    const allDafaDutiesSmp = (dafaResult?.duties || []).every((d) => d.educationLevel === 'SMP');
    const hasDafaOfficeSchedule = Boolean(
      dafaResult?.schedule.officeSupervisors?.some(
        (o) => o.dayName === 'Kamis' && o.supervisorName === 'Pa Dafa'
      )
    );

    assert(
      'Exam Scheduler 36: getTeacherExamDuties retrieves updated ASAS duties (6 room sessions + Kamis office duty for Dafa Maulana, 7 room sessions for Windiani)',
      Boolean(
        dafaResult &&
        isAsas &&
        dafaDutyCount === 6 &&
        windianiDutyCount === 7 &&
        allDafaDutiesSmp &&
        hasDafaOfficeSchedule
      ),
      `ExamType: ${dafaResult?.schedule.config.examType}, Dafa: ${dafaDutyCount}/6, Windiani: ${windianiDutyCount}/7, OfficeKamis: ${hasDafaOfficeSchedule}, All SMP: ${allDafaDutiesSmp}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 36: Error verifying teacher ASAS duties', false, err?.message);
  }

  // Test 37: ASAS Proctor Schedule is Exclusively SMP (Zero SMA Schedule)
  try {
    const smaAsas = await ExamScheduleRepository.getSchedule(testAcademicYear, 'ASAS', 'SMA');
    assert(
      'Exam Scheduler 37: ASAS proctor schedule is exclusively SMP (Ruang 1 s.d. 7) and returns null for SMA level',
      smaAsas === null,
      `SMA ASAS result: ${smaAsas === null ? 'null (correct)' : 'not null'}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 37: Error verifying absence of SMA ASAS schedule', false, err?.message);
  }

  // Test 38: syncAsasSchedule & normalizeScheduleSessionTimes upgrade legacy ASAS subjects and preserve Senin S2 10:00-11:30
  try {
    const baseCanonical = ExamScheduleRepository.createCanonicalAsasSchedule(testAcademicYear);
    const staleAsas = {
      ...baseCanonical,
      config: {
        ...baseCanonical.config,
        selectedSubjects: ['PAI', 'IPA', 'PJOK / Prakarya', 'IPS', 'Seni Budaya', 'BTQ / Informatika'],
        dayOverrides: [
          { date: '2026-12-07', dayName: 'Senin', sessionsCount: 2 },
          { date: '2026-12-08', dayName: 'Selasa', sessionsCount: 3 },
          { date: '2026-12-09', dayName: 'Rabu', sessionsCount: 3 },
          { date: '2026-12-10', dayName: 'Kamis', sessionsCount: 2 },
          { date: '2026-12-11', dayName: 'Jumat', sessionsCount: 2 },
        ],
      },
      subjectSchedules: baseCanonical.subjectSchedules.map((s) => {
        if (s.date === '2026-12-07' && s.sessionNumber === 2) return { ...s, endTime: '11:00' };
        if (s.date === '2026-12-08' && s.sessionNumber === 3) return { ...s, subject: 'PJOK / Prakarya' };
        if (s.date === '2026-12-09' && s.sessionNumber === 2) return { ...s, subject: 'IPS' };
        if (s.date === '2026-12-10' && s.sessionNumber === 2) return { ...s, subject: 'Seni Budaya' };
        if (s.date === '2026-12-11' && s.sessionNumber === 2) return { ...s, subject: 'BTQ / Informatika' };
        return s;
      }),
      proctorSchedules: baseCanonical.proctorSchedules.map((p) => {
        if (p.date === '2026-12-07' && p.sessionNumber === 2) return { ...p, endTime: '11:00' };
        return p;
      }),
    };

    const synced = ExamScheduleRepository.normalizeScheduleSessionTimes(
      ExamScheduleRepository.syncAsasSchedule(staleAsas)
    );

    const mondayS2SubjOk = synced.subjectSchedules
      .filter((s) => s.date === '2026-12-07' && s.sessionNumber === 2)
      .every((s) => s.subject === 'IPA' && s.startTime === '10:00' && s.endTime === '11:30');
    const selasaS3SubjOk = synced.subjectSchedules
      .filter((s) => s.date === '2026-12-08' && s.sessionNumber === 3)
      .every((s) => s.subject === 'Bahasa Arab');
    const rabuS2SubjOk = synced.subjectSchedules
      .filter((s) => s.date === '2026-12-09' && s.sessionNumber === 2)
      .every((s) => s.subject === 'Akuntansi');
    const rabuS3SubjOk = synced.subjectSchedules
      .filter((s) => s.date === '2026-12-09' && s.sessionNumber === 3)
      .every((s) => s.subject === 'Ekonomi');
    const kamisS2SubjOk = synced.subjectSchedules
      .filter((s) => s.date === '2026-12-10' && s.sessionNumber === 2)
      .every((s) => s.subject === 'Informatika');
    const jumatS2SubjOk = synced.subjectSchedules
      .filter((s) => s.date === '2026-12-11' && s.sessionNumber === 2)
      .every((s) => s.subject === 'BK');
    const mondayOverrideS2 = synced.config.dayOverrides
      ?.find((d) => d.date === '2026-12-07')
      ?.sessionSlots?.find((s) => s.sessionNumber === 2);

    assert(
      'Exam Scheduler 38: syncAsasSchedule + normalizeScheduleSessionTimes upgrade legacy ASAS subjects and preserve Senin S2 10:00-11:30',
      Boolean(
        mondayS2SubjOk &&
        selasaS3SubjOk &&
        rabuS2SubjOk &&
        rabuS3SubjOk &&
        kamisS2SubjOk &&
        jumatS2SubjOk &&
        mondayOverrideS2?.endTime === '11:30' &&
        synced.summary.totalSubjects === 12
      ),
      `MonS2: ${mondayS2SubjOk}, TueS3: ${selasaS3SubjOk}, WedS2: ${rabuS2SubjOk}, WedS3: ${rabuS3SubjOk}, ThuS2: ${kamisS2SubjOk}, FriS2: ${jumatS2SubjOk}, Override: ${mondayOverrideS2?.endTime}`
    );
  } catch (err: any) {
    assert('Exam Scheduler 38: Error testing ASAS sync and time normalization', false, err?.message);
  }

  return { passed, failed, results };
};

