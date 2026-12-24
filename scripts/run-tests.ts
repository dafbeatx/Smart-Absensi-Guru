/**
 * SMART ABSENSI GURU — CLI TEST RUNNER SCRIPT
 * Run via: npm test / npx tsx scripts/run-tests.ts
 */

import { MasterTestRunner } from '../src/services/test-runner.service';
import { runBroadcastWave1SecurityTestSuite } from '../src/services/__tests__/broadcast-wave1-security.test';
import { runBroadcastWavesServerSecurityTestSuite } from '../src/services/__tests__/broadcast-waves-server-security.test';
import { runCorrectionUpdateGuardTestSuite } from '../src/services/__tests__/correction-update-guard.test';
import { runDeviceBindingSecurityTestSuite } from '../src/services/__tests__/device-binding-security.test';
import { runTeacherSwotTestSuite } from '../src/services/__tests__/teacher-swot.test';
import { runThemeDarkModeTestSuite } from '../src/services/__tests__/theme-dark-mode.test';
import { runHolidayAttendanceGuardTestSuite } from '../src/services/__tests__/holiday-attendance-guard.test';
import { runAttendanceReliabilitySchoolCodeTestSuite } from '../src/services/__tests__/attendance-reliability-school-code.test';
import { runAttendanceIncidentsWave2TestSuite } from '../src/services/__tests__/attendance-incidents-wave2.test';

async function main() {
  console.log('\n============================================================');
  console.log('🧪 SMART ABSENSI GURU — EXECUTING MASTER TEST SUITE');
  console.log('============================================================\n');

  const summary = await MasterTestRunner.runAll();
  const wave1Suite = await runBroadcastWave1SecurityTestSuite();
  summary.suites.push({
    suiteName: wave1Suite.suiteName,
    passed: wave1Suite.passed,
    failed: wave1Suite.failed,
    results: wave1Suite.results,
  });
  summary.totalPassed += wave1Suite.passed;
  summary.totalFailed += wave1Suite.failed;
  summary.totalSuites += 1;

  const waves2To4ServerSuite = await runBroadcastWavesServerSecurityTestSuite();
  summary.suites.push({
    suiteName: waves2To4ServerSuite.suiteName,
    passed: waves2To4ServerSuite.passed,
    failed: waves2To4ServerSuite.failed,
    results: waves2To4ServerSuite.results,
  });
  summary.totalPassed += waves2To4ServerSuite.passed;
  summary.totalFailed += waves2To4ServerSuite.failed;
  summary.totalSuites += 1;

  const qcGuardSuite = await runCorrectionUpdateGuardTestSuite();
  summary.suites.push({
    suiteName: qcGuardSuite.suiteName,
    passed: qcGuardSuite.passed,
    failed: qcGuardSuite.failed,
    results: qcGuardSuite.results,
  });
  summary.totalPassed += qcGuardSuite.passed;
  summary.totalFailed += qcGuardSuite.failed;
  summary.totalSuites += 1;

  const deviceBindingSuite = await runDeviceBindingSecurityTestSuite();
  summary.suites.push({
    suiteName: deviceBindingSuite.suiteName,
    passed: deviceBindingSuite.passed,
    failed: deviceBindingSuite.failed,
    results: deviceBindingSuite.results,
  });
  summary.totalPassed += deviceBindingSuite.passed;
  summary.totalFailed += deviceBindingSuite.failed;
  summary.totalSuites += 1;

  const teacherSwotSuite = await runTeacherSwotTestSuite();
  summary.suites.push({
    suiteName: teacherSwotSuite.suiteName,
    passed: teacherSwotSuite.passed,
    failed: teacherSwotSuite.failed,
    results: teacherSwotSuite.results,
  });
  summary.totalPassed += teacherSwotSuite.passed;
  summary.totalFailed += teacherSwotSuite.failed;
  summary.totalSuites += 1;

  const themeDarkModeSuite = await runThemeDarkModeTestSuite();
  summary.suites.push({
    suiteName: themeDarkModeSuite.suiteName,
    passed: themeDarkModeSuite.passed,
    failed: themeDarkModeSuite.failed,
    results: themeDarkModeSuite.results,
  });
  summary.totalPassed += themeDarkModeSuite.passed;
  summary.totalFailed += themeDarkModeSuite.failed;
  summary.totalSuites += 1;

  const holidayGuardSuite = await runHolidayAttendanceGuardTestSuite();
  summary.suites.push({
    suiteName: holidayGuardSuite.suiteName,
    passed: holidayGuardSuite.passed,
    failed: holidayGuardSuite.failed,
    results: holidayGuardSuite.results,
  });
  summary.totalPassed += holidayGuardSuite.passed;
  summary.totalFailed += holidayGuardSuite.failed;
  summary.totalSuites += 1;

  const schoolCodeSuite = await runAttendanceReliabilitySchoolCodeTestSuite();
  summary.suites.push({
    suiteName: schoolCodeSuite.suiteName,
    passed: schoolCodeSuite.passed,
    failed: schoolCodeSuite.failed,
    results: schoolCodeSuite.results,
  });
  summary.totalPassed += schoolCodeSuite.passed;
  summary.totalFailed += schoolCodeSuite.failed;
  summary.totalSuites += 1;

  const incidentsWave2Suite = await runAttendanceIncidentsWave2TestSuite();
  summary.suites.push({
    suiteName: incidentsWave2Suite.suiteName,
    passed: incidentsWave2Suite.passed,
    failed: incidentsWave2Suite.failed,
    results: incidentsWave2Suite.results,
  });
  summary.totalPassed += incidentsWave2Suite.passed;
  summary.totalFailed += incidentsWave2Suite.failed;
  summary.totalSuites += 1;

  summary.suites.forEach((suite, idx) => {
    console.log(`📦 [Suite ${idx + 1}/${summary.totalSuites}] ${suite.suiteName}`);
    console.log(`   Passed: ${suite.passed} | Failed: ${suite.failed}`);
    suite.results.forEach((res) => {
      const icon = res.status === 'PASS' ? '✅' : '❌';
      console.log(`   ${icon} ${res.testName}${res.details ? ` (${res.details})` : ''}`);
    });
    console.log('');
  });

  console.log('============================================================');
  console.log(`📊 SUMMARY: ${summary.totalPassed} Passed, ${summary.totalFailed} Failed (${summary.durationMs} ms)`);
  console.log('============================================================\n');

  if (summary.totalFailed > 0) {
    console.log('❌ FAILED TESTS SUMMARY:');
    summary.suites.forEach((suite) => {
      suite.results
        .filter((r) => r.status === 'FAIL')
        .forEach((r) => {
          console.log(`- [${suite.suiteName}] ${r.testName}: ${r.details || 'Assertion failed'}`);
        });
    });
    console.log('');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('💥 Test execution error:', err);
  process.exit(1);
});
