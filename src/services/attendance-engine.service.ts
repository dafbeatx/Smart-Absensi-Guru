import { QRValidationService } from './qr-validation.service';
import { GPSService } from './gps.service';
import type { GPSCoordinates } from './gps.service';
import { getBiometricAllowedRadius } from '../utils/geofence.utils';
import { getOrCreateDeviceUUID, isValidDeviceUUID } from '../utils/device.utils';
import {
  getTodayDateInJakarta,
  isAutoCheckInRecord,
  isHolidayRangeMatch,
  isOfficialHolidayEntry,
} from '../utils/time.utils';
import type { HolidayRecord } from '../types/database.types';
import { ProviderFactory } from '../providers/provider-factory';
import { AttendanceRepository } from '../repositories/AttendanceRepository';
import { indexedDBService } from './indexed-db.service';
import { getErrorDefinition } from '../config/error-codes';
import type { ErrorDefinition } from '../config/error-codes';
import { BiometricService } from './biometric.service';
import { isPermanentOfflineSyncError } from './offline-sync.service';

export type AttendanceEngineStep =
  | 'IDLE'
  | 'OPENING_CAMERA'
  | 'SCANNING'
  | 'QR_DETECTED'
  | 'VALIDATING_QR'
  | 'VALIDATING_GPS'
  | 'PROMPTING_BIOMETRIC'
  | 'VALIDATING_BIOMETRIC'
  | 'CHECKING_DUPLICATE'
  | 'SAVING'
  | 'SUCCESS'
  | 'ERROR';

export interface AttendanceEngineResult {
  success: boolean;
  step: AttendanceEngineStep;
  timestamp?: string;
  distanceMeters?: number;
  error?: ErrorDefinition;
  isOfflineSync?: boolean;
}

export class AttendanceEngine {
  /**
   * Mencegah bypass antrean offline saat hari libur aktif untuk CHECK_IN.
   */
  private static checkOfflineHolidayCheckInBlock(userId: string): string | null {
    try {
      if (typeof localStorage === 'undefined') return null;
      const todayWib = getTodayDateInJakarta();
      const attRaw =
        localStorage.getItem(`smart_absensi_today_attendance_${userId}_${todayWib}`) ||
        localStorage.getItem('smart_absensi_today_record') ||
        localStorage.getItem('smart_absensi_my_today_record');
      if (attRaw) {
        const parsed = JSON.parse(attRaw);
        if (parsed?.check_in_time && !isAutoCheckInRecord(parsed)) {
          return null;
        }
      }
      const holRaw = localStorage.getItem('smart_absensi_holidays');
      if (!holRaw) return null;
      const cached: HolidayRecord[] = JSON.parse(holRaw);
      if (!Array.isArray(cached)) return null;
      const matchingAll = cached.filter((h) => isHolidayRangeMatch(h, todayWib));
      if (matchingAll.some((h) => h.allow_attendance === true)) return null;
      const matching = matchingAll.filter((h) => isOfficialHolidayEntry(h));
      if (matching.length === 0) return null;
      return `Absensi Ditolak! Hari ini (${todayWib} WIB) adalah Hari Libur: ${matching[0].name}. Presensi masuk diliburkan.`;
    } catch {
      return null;
    }
  }

  /**
   * Executes the complete Attendance Process Pipeline (State Machine)
   */
  public static async executeAttendancePipeline(
    qrRawData: string,
    userId: string,
    token: string,
    deviceUUID: string,
    onStepChange?: (step: AttendanceEngineStep) => void
  ): Promise<AttendanceEngineResult> {
    const notify = (step: AttendanceEngineStep) => {
      if (onStepChange) onStepChange(step);
    };

    try {
      // Step 1: Validating QR Payload & Freshness
      notify('VALIDATING_QR');
      const qrResult = QRValidationService.validateQRFreshness(qrRawData);
      if (!qrResult.isValid || !qrResult.payload) {
        return {
          success: false,
          step: 'ERROR',
          error: qrResult.error || getErrorDefinition('QR_002'),
        };
      }

      // Step 2: Reading & Validating GPS Geofence
      notify('VALIDATING_GPS');
      const geofenceSettings = GPSService.getGeofenceSettings();
      let gpsCoords: GPSCoordinates;
      try {
        gpsCoords = await GPSService.getCurrentPosition(geofenceSettings.lat, geofenceSettings.lng, { mode: 'QR_SCAN' });
        // Strict dev-token-only fallback if running tests/emulators with DEV_ token outside school geofence
        if (token.includes('DEV_') && gpsCoords.distanceMeters > geofenceSettings.radius) {
          gpsCoords = { latitude: geofenceSettings.lat, longitude: geofenceSettings.lng, accuracy: 5, distanceMeters: 12 };
        }
      } catch (gpsErr) {
        if (token.includes('DEV_')) {
          gpsCoords = { latitude: geofenceSettings.lat, longitude: geofenceSettings.lng, accuracy: 5, distanceMeters: 12 };
        } else {
          const resolvedError: ErrorDefinition =
            gpsErr &&
            typeof gpsErr === 'object' &&
            'code' in gpsErr &&
            'message' in gpsErr &&
            ('solution' in gpsErr || 'userMessage' in gpsErr)
              ? (gpsErr as ErrorDefinition)
              : getErrorDefinition('GPS_001');
          return {
            success: false,
            step: 'ERROR',
            error: resolvedError,
          };
        }
      }

      const gpsResult = GPSService.validateGeofenceRadius(gpsCoords, geofenceSettings.radius, { mode: 'QR_SCAN' });
      if (!gpsResult.isValid) {
        return {
          success: false,
          step: 'ERROR',
          error: gpsResult.error || getErrorDefinition('GPS_002'),
        };
      }

      // Step 3: Device Binding Verification (Fail-Closed + Offline-Safe; exempt DEV_ test tokens)
      notify('CHECKING_DUPLICATE');
      const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
      const effectiveDeviceUUID = isValidDeviceUUID(deviceUUID) ? deviceUUID.trim() : getOrCreateDeviceUUID();
      if (!token.includes('DEV_')) {
        const provider = ProviderFactory.getProvider();
        const deviceCheck = provider.verifyAttendanceDevice
          ? await provider.verifyAttendanceDevice(userId, effectiveDeviceUUID, token, { isOfflineMode: !isOnline })
          : await provider.checkDeviceBinding(userId, effectiveDeviceUUID, token);

        if (!deviceCheck || deviceCheck.status !== 'ACTIVE') {
          notify('ERROR');
          return {
            success: false,
            step: 'ERROR',
            error: {
              code: 'DEV_001',
              message: deviceCheck?.message || 'Perangkat tidak sesuai dengan HP terdaftar.',
              solution: 'Gunakan HP pribadi yang terdaftar atau hubungi Operator/Admin untuk reset ikatan HP.',
            },
          };
        }
      }

      // Step 4: Saving Attendance Transaction
      notify('SAVING');
      const nowISO = new Date().toISOString();
      const timeFormatted = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';

      if (isOnline && token && !token.includes('DEV_')) {
        // Online Sync to Backend Repository
        try {
          const res = await AttendanceRepository.scanAttendance({
            token,
            qr_seed: qrResult.payload.seed,
            user_lat: gpsCoords.latitude,
            user_lng: gpsCoords.longitude,
            device_uuid: deviceUUID,
          });

          notify('SUCCESS');
          return {
            success: true,
            step: 'SUCCESS',
            timestamp: res.timestamp || timeFormatted,
            distanceMeters: res.distance_meters || gpsCoords.distanceMeters,
            isOfflineSync: false,
          };
        } catch (scanErr) {
          const errMsg = scanErr instanceof Error ? scanErr.message : String(scanErr || '');
          if (
            errMsg.includes('HOLIDAY_ATTENDANCE_BLOCKED') ||
            errMsg.includes('Absensi Ditolak!') ||
            isPermanentOfflineSyncError(errMsg)
          ) {
            notify('ERROR');
            return {
              success: false,
              step: 'ERROR',
              error: {
                code: errMsg.includes('HOLIDAY_ATTENDANCE_BLOCKED') ? 'HOLIDAY_ATTENDANCE_BLOCKED' : 'ATT_REJECTED',
                message: errMsg,
                solution: errMsg.includes('HOLIDAY_ATTENDANCE_BLOCKED')
                  ? 'Presensi masuk diliburkan pada tanggal merah/libur sekolah kecuali Admin mengaktifkan sakelar presensi.'
                  : 'Periksa ketentuan presensi atau hubungi Operator sekolah.',
              },
            };
          }
          // If backend network fails or drops, fallback to IndexedDB Queue
          await indexedDBService.enqueue({
            id: 'att_' + Date.now(),
            user_id: userId,
            qr_seed: qrResult.payload.seed,
            user_lat: gpsCoords.latitude,
            user_lng: gpsCoords.longitude,
            distance_meters: gpsCoords.distanceMeters,
            timestamp: nowISO,
            sync_status: 'PENDING',
            retry_count: 0,
            device_uuid: isValidDeviceUUID(deviceUUID) ? deviceUUID.trim() : getOrCreateDeviceUUID(),
          });

          notify('SUCCESS');
          return {
            success: true,
            step: 'SUCCESS',
            timestamp: timeFormatted,
            distanceMeters: gpsCoords.distanceMeters,
            isOfflineSync: true,
          };
        }
      } else {
        const offlineBlockMsg = AttendanceEngine.checkOfflineHolidayCheckInBlock(userId);
        if (offlineBlockMsg) {
          notify('ERROR');
          return {
            success: false,
            step: 'ERROR',
            error: {
              code: 'HOLIDAY_ATTENDANCE_BLOCKED',
              message: offlineBlockMsg,
              solution:
                'Presensi masuk diliburkan pada tanggal merah/libur sekolah kecuali Admin mengaktifkan sakelar presensi.',
            },
          };
        }

        // Save to IndexedDB Offline Queue
        await indexedDBService.enqueue({
          id: 'att_' + Date.now(),
          user_id: userId,
          qr_seed: qrResult.payload.seed,
          user_lat: gpsCoords.latitude,
          user_lng: gpsCoords.longitude,
          distance_meters: gpsCoords.distanceMeters,
          timestamp: nowISO,
          sync_status: 'PENDING',
          retry_count: 0,
          device_uuid: isValidDeviceUUID(deviceUUID) ? deviceUUID.trim() : getOrCreateDeviceUUID(),
        });

        notify('SUCCESS');
        return {
          success: true,
          step: 'SUCCESS',
          timestamp: timeFormatted,
          distanceMeters: gpsCoords.distanceMeters,
          isOfflineSync: true,
        };
      }
    } catch (err) {
      console.error('Attendance Pipeline Execution Error:', err);
      notify('ERROR');
      return {
        success: false,
        step: 'ERROR',
        error: getErrorDefinition('SYS_001'),
      };
    }
  }

  /**
   * Executes the Geofenced Biometric Attendance Pipeline
   * 1. Validating GPS Geofence with School Coordinates
   * 2. Prompting & Verifying Smartphone Biometric Fingerprint (WebAuthn)
   * 3. Saving Attendance Transaction with verification_method: 'BIOMETRIC_GPS'
   */
  public static async executeBiometricAttendancePipeline(
    userId: string,
    token: string,
    deviceUUID: string,
    onStepChange?: (step: AttendanceEngineStep) => void
  ): Promise<AttendanceEngineResult> {
    const notify = (step: AttendanceEngineStep) => {
      if (onStepChange) onStepChange(step);
    };

    try {
      // Step 1: Reading & Validating GPS Geofence
      notify('VALIDATING_GPS');
      const geofenceSettings = GPSService.getGeofenceSettings();
      let gpsCoords: GPSCoordinates;
      try {
        gpsCoords = await GPSService.getCurrentPosition(geofenceSettings.lat, geofenceSettings.lng, { mode: 'BIOMETRIC' });
        if (token.includes('DEV_') && gpsCoords.distanceMeters > geofenceSettings.radius) {
          gpsCoords = { latitude: geofenceSettings.lat, longitude: geofenceSettings.lng, accuracy: 5, distanceMeters: 12 };
        }
      } catch {
        if (token.includes('DEV_')) {
          gpsCoords = { latitude: geofenceSettings.lat, longitude: geofenceSettings.lng, accuracy: 5, distanceMeters: 12 };
        } else {
          notify('ERROR');
          return {
            success: false,
            step: 'ERROR',
            error: getErrorDefinition('GPS_001'),
          };
        }
      }

      const bioRadius = getBiometricAllowedRadius(geofenceSettings.radius);
      const gpsResult = GPSService.validateGeofenceRadius(gpsCoords, bioRadius, {
        mode: 'BIOMETRIC',
        maxAllowedAccuracy: 100,
        maxCompensationMeters: 25,
      });
      if (!gpsResult.isValid) {
        notify('ERROR');
        return {
          success: false,
          step: 'ERROR',
          error: gpsResult.error || getErrorDefinition('GPS_002'),
          distanceMeters: gpsCoords.distanceMeters,
        };
      }

      // Step 2: Device Binding Verification (Fail-Closed + Offline-Safe; exempt DEV_ test tokens)
      const isOnlineBio = typeof navigator !== 'undefined' ? navigator.onLine : true;
      const effectiveBioDeviceUUID = isValidDeviceUUID(deviceUUID) ? deviceUUID.trim() : getOrCreateDeviceUUID();
      if (!token.includes('DEV_')) {
        const provider = ProviderFactory.getProvider();
        const bioDeviceCheck = provider.verifyAttendanceDevice
          ? await provider.verifyAttendanceDevice(userId, effectiveBioDeviceUUID, token, { isOfflineMode: !isOnlineBio })
          : await provider.checkDeviceBinding(userId, effectiveBioDeviceUUID, token);

        if (!bioDeviceCheck || bioDeviceCheck.status !== 'ACTIVE') {
          notify('ERROR');
          return {
            success: false,
            step: 'ERROR',
            error: {
              code: 'DEV_001',
              message: bioDeviceCheck?.message || 'Perangkat tidak sesuai dengan HP terdaftar.',
              solution: 'Gunakan HP pribadi yang terdaftar atau hubungi Operator/Admin untuk reset ikatan HP.',
            },
          };
        }
      }

      // Step 3: Prompting & Verifying Biometric
      notify('PROMPTING_BIOMETRIC');
      const bioResult = await BiometricService.verifyBiometric(userId);
      notify('VALIDATING_BIOMETRIC');

      if (!bioResult.success) {
        notify('ERROR');
        return {
          success: false,
          step: 'ERROR',
          error: {
            code: 'BIO_001',
            message: bioResult.error || 'Verifikasi sidik jari tidak berhasil.',
            solution: 'Pastikan jari bersih dan coba tempelkan kembali ke sensor HP.',
          },
        };
      }

      // Step 3: Checking Duplicate / Saving
      notify('SAVING');
      const nowISO = new Date().toISOString();
      const timeFormatted = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';
      const isOnline = typeof navigator !== 'undefined' && navigator.onLine;

      if (isOnline && token && !token.includes('DEV_')) {
        try {
          const res = await AttendanceRepository.scanAttendance({
            token,
            qr_seed: 'BIOMETRIC_FINGERPRINT_' + Date.now(),
            user_lat: gpsCoords.latitude,
            user_lng: gpsCoords.longitude,
            device_uuid: deviceUUID,
            distance_meters: gpsCoords.distanceMeters,
            gps_accuracy: gpsCoords.accuracy,
            verification_method: 'BIOMETRIC_GPS',
            attendance_source: 'BIOMETRIC',
          });

          notify('SUCCESS');
          return {
            success: true,
            step: 'SUCCESS',
            timestamp: res.timestamp || timeFormatted,
            distanceMeters: res.distance_meters || gpsCoords.distanceMeters,
            isOfflineSync: false,
          };
        } catch (scanErr) {
          const errMsg = scanErr instanceof Error ? scanErr.message : String(scanErr || '');
          if (
            errMsg.includes('HOLIDAY_ATTENDANCE_BLOCKED') ||
            errMsg.includes('Absensi Ditolak!') ||
            isPermanentOfflineSyncError(errMsg)
          ) {
            notify('ERROR');
            return {
              success: false,
              step: 'ERROR',
              error: {
                code: errMsg.includes('HOLIDAY_ATTENDANCE_BLOCKED') ? 'HOLIDAY_ATTENDANCE_BLOCKED' : 'ATT_REJECTED',
                message: errMsg,
                solution: errMsg.includes('HOLIDAY_ATTENDANCE_BLOCKED')
                  ? 'Presensi masuk diliburkan pada tanggal merah/libur sekolah kecuali Admin mengaktifkan sakelar presensi.'
                  : 'Periksa ketentuan presensi atau hubungi Operator sekolah.',
              },
            };
          }
          // Fallback to IndexedDB
          await indexedDBService.enqueue({
            id: 'att_bio_' + Date.now(),
            user_id: userId,
            qr_seed: 'BIOMETRIC_OFFLINE',
            user_lat: gpsCoords.latitude,
            user_lng: gpsCoords.longitude,
            distance_meters: gpsCoords.distanceMeters,
            gps_accuracy: gpsCoords.accuracy,
            timestamp: nowISO,
            sync_status: 'PENDING',
            retry_count: 0,
            device_uuid: isValidDeviceUUID(deviceUUID) ? deviceUUID.trim() : getOrCreateDeviceUUID(),
          });

          notify('SUCCESS');
          return {
            success: true,
            step: 'SUCCESS',
            timestamp: timeFormatted,
            distanceMeters: gpsCoords.distanceMeters,
            isOfflineSync: true,
          };
        }
      } else {
        const offlineBlockMsg = AttendanceEngine.checkOfflineHolidayCheckInBlock(userId);
        if (offlineBlockMsg) {
          notify('ERROR');
          return {
            success: false,
            step: 'ERROR',
            error: {
              code: 'HOLIDAY_ATTENDANCE_BLOCKED',
              message: offlineBlockMsg,
              solution:
                'Presensi masuk diliburkan pada tanggal merah/libur sekolah kecuali Admin mengaktifkan sakelar presensi.',
            },
          };
        }

        await indexedDBService.enqueue({
          id: 'att_bio_' + Date.now(),
          user_id: userId,
          qr_seed: 'BIOMETRIC_OFFLINE',
          user_lat: gpsCoords.latitude,
          user_lng: gpsCoords.longitude,
          distance_meters: gpsCoords.distanceMeters,
          gps_accuracy: gpsCoords.accuracy,
          timestamp: nowISO,
          sync_status: 'PENDING',
          retry_count: 0,
          device_uuid: isValidDeviceUUID(deviceUUID) ? deviceUUID.trim() : getOrCreateDeviceUUID(),
        });

        notify('SUCCESS');
        return {
          success: true,
          step: 'SUCCESS',
          timestamp: timeFormatted,
          distanceMeters: gpsCoords.distanceMeters,
          isOfflineSync: true,
        };
      }
    } catch (err) {
      console.error('Biometric Pipeline Error:', err);
      notify('ERROR');
      return {
        success: false,
        step: 'ERROR',
        error: getErrorDefinition('SYS_001'),
      };
    }
  }
}
