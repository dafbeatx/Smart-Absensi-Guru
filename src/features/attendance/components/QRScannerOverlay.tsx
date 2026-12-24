import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { Html5Qrcode } from 'html5-qrcode';
import { X } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { Badge } from '../../../components/ui/Badge';
import {
  SagaCheckBadgeIcon,
  SagaClockStatusIcon,
  SagaDeviceShieldIcon,
  SagaEditPencilIcon,
  SagaEmergencySosIcon,
  SagaInfoCircleIcon,
  SagaKeyboardIcon,
  SagaMapPinIcon,
  SagaMoodFaceIcon,
  SagaOfflineBoltIcon,
  SagaRefreshSyncIcon,
  SagaSparkAiIcon,
} from '../../../components/ui/SagaServiceIcons';
import { SoundService } from '../../../services/audio.service';
import { SpeechService } from '../../../services/speech.service';
import { NotificationService } from '../../../services/notification-permission.service';
import { GPSService } from '../../../services/gps.service';
import type { GPSCoordinates } from '../../../services/gps.service';
import { AttendanceRepository } from '../../../repositories/AttendanceRepository';
import { DutyScheduleRepository } from '../../../repositories/DutyScheduleRepository';
import { QRValidationService } from '../../../services/qr-validation.service';
import { GroqAIService } from '../../../services/groq-ai.service';
import type { ScanRejectionDiagnosisResult } from '../../../services/groq-ai.service';
import { ManualQRCodeModal } from './ManualQRCodeModal';
import { GuruCorrectionRequestModal } from '../../guru/components/GuruCorrectionRequestModal';
import { MoodCheckinModal } from '../../guru/components/MoodCheckinModal';
import { AnonymousComplaintModal } from '../../guru/components/AnonymousComplaintModal';
import { getEffectiveAllowedRadius, shouldReplaceWithBetterFix } from '../../../utils/geofence.utils';
import { getOrCreateDeviceUUID } from '../../../utils/device.utils';
import { CONSTANTS } from '../../../config/constants';
import { useAuthStore } from '../../../store/useAuthStore';
import { useSettingsStore } from '../../../store/useSettingsStore';
import { ProviderFactory } from '../../../providers/provider-factory';
import {
  getTodayDateInJakarta,
  isAutoCheckInRecord,
  isDateOffDay,
} from '../../../utils/time.utils';
import type { HolidayRecord } from '../../../types/database.types';
import { logger } from '../../../utils/logger.utils';
import { LiveLocationMap } from '../../../components/ui/LiveLocationMap';
import { useReverseGeocode } from '../../../services/reverse-geocoding.service';
import { RadarLocationVerificationModal } from './RadarLocationVerificationModal';

export interface QRScannerOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (data: { timestamp: string; distance: number; status: string }) => void;
  onSwitchToSchoolCode?: () => void;
  onSwitchToIncident?: () => void;
}

export const QRScannerOverlay: React.FC<QRScannerOverlayProps> = ({
  isOpen,
  onClose,
  onSuccess,
  onSwitchToSchoolCode,
  onSwitchToIncident,
}) => {
  const triggerSchoolCodeFallback = () => {
    onClose();
    if (onSwitchToSchoolCode) {
      onSwitchToSchoolCode();
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('smart_absensi_open_school_code'));
    }
  };
  const triggerIncidentFallback = () => {
    onClose();
    if (onSwitchToIncident) {
      onSwitchToIncident();
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('smart_absensi_open_incident'));
    }
  };
  const currentUser = useAuthStore((state) => state.user);
  const [gpsCoords, setGpsCoords] = useState<GPSCoordinates | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [isCheckingGPS, setIsCheckingGPS] = useState(false);
  const [isRefiningGPS, setIsRefiningGPS] = useState(false);
  const [gpsSignalNotice, setGpsSignalNotice] = useState<'COARSE_APPROXIMATE' | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  type ScanViewMode = 'GOJEK_SPLIT' | 'CAMERA_ONLY' | 'MAP_ONLY';
  const [viewMode, setViewMode] = useState<ScanViewMode>('GOJEK_SPLIT');
  const [showLiveMap, setShowLiveMap] = useState(false);
  const gpsCoordsRef = useRef<GPSCoordinates | null>(null);

  const { address: physicalAddress, shortAddress: shortPhysicalAddress } = useReverseGeocode(
    gpsCoords?.latitude,
    gpsCoords?.longitude
  );
  
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState(false);
  const [isRadarModalOpen, setIsRadarModalOpen] = useState(false);
  const pendingSuccessDataRef = useRef<{
    result: {
      timestamp: string;
      distance: number;
      status: string;
      rawStatus?: string;
      action?: 'CHECK_IN' | 'CHECK_OUT' | 'ALREADY_COMPLETED';
      isOffline?: boolean;
      isPiketGuru?: boolean;
    };
    teacherName: string;
    userId: string;
    isPiketGuruToday: boolean;
    returnedAction?: string;
    timestampStr: string;
    isLate: boolean;
  } | null>(null);
  const [isRejectionModalOpen, setIsRejectionModalOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState<string | null>(null);
  const [aiDiagnosis, setAiDiagnosis] = useState<ScanRejectionDiagnosisResult | null>(null);
  const [latenessReason, setLatenessReason] = useState('');

  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [isCorrectionModalOpen, setIsCorrectionModalOpen] = useState(false);
  const [isMoodModalOpen, setIsMoodModalOpen] = useState(false);
  const [isComplaintModalOpen, setIsComplaintModalOpen] = useState(false);
  const autoCloseTimerRef = useRef<NodeJS.Timeout | null>(null);

  const [scanResult, setScanResult] = useState<{
    timestamp: string;
    distance: number;
    status: string;
    rawStatus?: string;
    action?: 'CHECK_IN' | 'CHECK_OUT' | 'ALREADY_COMPLETED';
    isOffline?: boolean;
    isPiketGuru?: boolean;
  } | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const isMountedRef = useRef(false);
  const isProcessingRef = useRef(false);
  const handleScanSuccessRef = useRef<(_qrData: string) => void>(() => {});

  const startCameraScanner = useCallback(() => {
    if (!isOpen || !isMountedRef.current) return;
    if (scannerRef.current?.isScanning) return;

    const config = { fps: 10, qrbox: { width: 250, height: 250 } };
    const formatCameraFailureMessage = (err: unknown): string => {
      const raw = err instanceof Error ? err.message : String(err || '');
      const lower = raw.toLowerCase();
      if (lower.includes('notallowed') || lower.includes('permission') || lower.includes('denied')) {
        return 'Izin kamera ditolak oleh browser HP Anda. Aktifkan izin kamera pada pengaturan browser atau gunakan Kode Presensi Sekolah.';
      }
      if (lower.includes('notfound') || lower.includes('no camera') || lower.includes('device not found')) {
        return 'Kamera belakang tidak ditemukan pada perangkat ini. Silakan gunakan Kode Presensi Sekolah.';
      }
      if (lower.includes('notreadable') || lower.includes('in use') || lower.includes('constraint') || lower.includes('overconstrained')) {
        return 'Kamera HP sedang dipakai aplikasi lain atau tidak kompatibel dengan pemindai web. Gunakan Kode Presensi Sekolah agar tetap bisa absen.';
      }
      return 'Kamera tidak dapat diakses. Pastikan izin kamera aktif atau gunakan Kode Presensi Sekolah.';
    };

    const startWithInstance = (instance: Html5Qrcode, getCamerasFn?: () => Promise<Array<{ id: string; label?: string }>>) => {
      if (!isMountedRef.current || instance.isScanning) return;
      setCameraError(null);
      instance
        .start(
          { facingMode: { ideal: 'environment' } },
          config,
          (decodedText) => {
            handleScanSuccessRef.current(decodedText);
          },
          () => {}
        )
        .catch(async (primaryErr) => {
          logger.warn('QRScannerOverlay', 'Ideal rear camera constraint failed, attempting camera enumeration fallback:', primaryErr);
          if (!isMountedRef.current) return;
          try {
            const listCameras = getCamerasFn || (await import('html5-qrcode')).Html5Qrcode.getCameras;
            const cameras = await listCameras();
            if (Array.isArray(cameras) && cameras.length > 0 && isMountedRef.current && !instance.isScanning) {
              const backCam =
                cameras.find((cam) => /back|rear|belakang|environment/i.test(cam.label || '')) ||
                cameras[0];
              await instance.start(
                backCam.id,
                config,
                (decodedText) => {
                  handleScanSuccessRef.current(decodedText);
                },
                () => {}
              );
              return;
            }
          } catch (fallbackErr) {
            logger.error('QRScannerOverlay', 'Camera fallback enumeration also failed:', fallbackErr);
          }

          if (isMountedRef.current) {
            setCameraError(formatCameraFailureMessage(primaryErr));
          }
        });
    };

    if (scannerRef.current) {
      startWithInstance(scannerRef.current);
      return;
    }

    import('html5-qrcode')
      .then(({ Html5Qrcode }) => {
        if (!isMountedRef.current) return;
        logger.info('QRScannerOverlay', 'Starting camera scanner engine...');
        const html5QrCode = new Html5Qrcode('reader');
        scannerRef.current = html5QrCode;
        startWithInstance(html5QrCode, () => Html5Qrcode.getCameras());
      })
      .catch((err) => {
        logger.error('QRScannerOverlay', 'Failed to load QR engine chunk:', err);
        if (isMountedRef.current) {
          setCameraError('Gagal memuat engine QR scanner. Periksa koneksi internet Anda.');
        }
      });
  }, [isOpen]);

  const applyBestGPSFix = (candidate: GPSCoordinates): GPSCoordinates => {
    const approxThreshold = CONSTANTS.DEFAULTS.GPS_APPROXIMATE_ACCURACY_THRESHOLD_METERS || 250;
    let nextActive: GPSCoordinates;

    if (candidate.isMock) {
      gpsCoordsRef.current = candidate;
      setGpsCoords(candidate);
      nextActive = candidate;
    } else {
      const current = gpsCoordsRef.current;
      if (
        !current ||
        current.isMock ||
        shouldReplaceWithBetterFix(current, candidate, CONSTANTS.DEFAULTS.GPS_SAMPLE_MAX_AGE_MS || 10000)
      ) {
        gpsCoordsRef.current = candidate;
        setGpsCoords(candidate);
        nextActive = candidate;
      } else {
        nextActive = current;
      }
    }

    if (nextActive.isApproximateLocation || nextActive.accuracy > approxThreshold) {
      setGpsSignalNotice('COARSE_APPROXIMATE');
    } else {
      setGpsSignalNotice(null);
    }

    return nextActive;
  };

  const fetchGPSLocation = async (forceFresh = false) => {
    setIsCheckingGPS(true);
    setGpsError(null);
    if (forceFresh) {
      setGpsSignalNotice(null);
    }
    logger.info('QRScannerOverlay', 'Fetching GPS location...', { forceFresh });
    try {
      await GPSService.syncGeofenceSettings(false);
      const coords = await GPSService.getCurrentPosition(undefined, undefined, {
        mode: 'QR_SCAN',
        forceFresh,
      });
      const best = applyBestGPSFix(coords);
      setIsCheckingGPS(false);
      logger.info('QRScannerOverlay', 'GPS location obtained:', best);
      return best;
    } catch (err: unknown) {
      setIsCheckingGPS(false);
      if (!gpsCoordsRef.current) {
        setGpsCoords(null);
      }
      const errCode = err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
      const msg = err && typeof err === 'object' && 'message' in err
        ? String((err as { message: string }).message)
        : 'Perizinan lokasi GPS belum diberikan. Harap aktifkan izin lokasi di browser HP Anda.';
      const sol = err && typeof err === 'object' && 'solution' in err
        ? String((err as { solution?: unknown }).solution || '')
        : '';
      logger.error('QRScannerOverlay', 'GPS location error:', { errCode, msg });
      setGpsError(sol && errCode === 'GPS_006' ? `${msg} ${sol}` : msg);
      return gpsCoordsRef.current;
    }
  };

  useEffect(() => {
    isMountedRef.current = true;

    if (isOpen) {
      logger.info('QRScannerOverlay', 'QR Scanner Overlay opened');
      isProcessingRef.current = false;
      gpsCoordsRef.current = null;
      setGpsCoords(null);
      setGpsSignalNotice(null);
      setIsRefiningGPS(false);
      setCameraError(null);

      // Pre-warming GPS watcher sejak modal QR dibuka + pembersihan otomatis saat ditutup
      const stopLiveWatch = GPSService.subscribeLivePosition({
        mode: 'QR_SCAN',
        maxCompensationMeters: CONSTANTS.DEFAULTS.GPS_QR_MAX_COMPENSATION_METERS,
        onUpdate: (coords) => {
          if (!isMountedRef.current) return;
          const activeCoords = applyBestGPSFix(coords);
          const approxThreshold = CONSTANTS.DEFAULTS.GPS_APPROXIMATE_ACCURACY_THRESHOLD_METERS || 250;
          if (activeCoords.isApproximateLocation || activeCoords.accuracy > approxThreshold) {
            setGpsSignalNotice('COARSE_APPROXIMATE');
          } else {
            setGpsSignalNotice(null);
          }
          setIsCheckingGPS(false);
        },
        onSignalAlert: (alert) => {
          if (!isMountedRef.current) return;
          const approxThreshold = CONSTANTS.DEFAULTS.GPS_APPROXIMATE_ACCURACY_THRESHOLD_METERS || 250;
          const current = gpsCoordsRef.current;
          const hasValidAccurateCurrent =
            current && !current.isMock && !current.isApproximateLocation && current.accuracy <= approxThreshold;
          if (alert.type === 'COARSE_APPROXIMATE' && !hasValidAccurateCurrent) {
            setGpsSignalNotice('COARSE_APPROXIMATE');
          }
        },
      });

      fetchGPSLocation(false);
      startCameraScanner();

      return () => {
        isMountedRef.current = false;
        stopLiveWatch();
        if (scannerRef.current && scannerRef.current.isScanning) {
          scannerRef.current.stop().catch((err) => logger.warn('QRScannerOverlay', 'Scanner stop error:', err));
        }
      };
    }

    return () => {
      isMountedRef.current = false;
    };
  }, [isOpen, startCameraScanner]);

  const geofenceSettings = GPSService.getGeofenceSettings();
  const isOfflineMode = typeof navigator !== 'undefined' && !navigator.onLine;
  const rawAllowed = getEffectiveAllowedRadius(geofenceSettings.radius, 500);
  // Ensure allowedRadius is at least 500m per geofence protocol to prevent false rejections
  const allowedRadius = Math.max(rawAllowed, 500);

  const handleScanSuccess = async (_qrData: string) => {
    if (isProcessingRef.current) return;
    isProcessingRef.current = true;

    logger.info('QRScannerOverlay', 'QR Code detected by camera', { rawData: _qrData });

    if (scannerRef.current && scannerRef.current.isScanning) {
      await scannerRef.current.stop().catch((err) => logger.warn('QRScannerOverlay', 'Scanner stop error:', err));
    }

    // 1. Validate QR Code payload freshness and official poster seed
    const qrValidation = QRValidationService.validateQRFreshness(_qrData);
    logger.info('QRScannerOverlay', 'QR Validation result:', qrValidation);

    if (!qrValidation.isValid) {
      logger.warn('QRScannerOverlay', 'QR Code validation failed / invalid payload');
      SoundService.playError();
      const userRole = useAuthStore.getState().user?.role || 'GURU';
      GroqAIService.diagnoseScanRejection({
        rawQrData: _qrData,
        userRole,
        errorType: 'INVALID_QR',
      }).then(setAiDiagnosis).catch(console.warn);

      setRejectionReason('Absensi Ditolak! QR Code tidak valid / bukan QR resmi absensi.');
      setIsRejectionModalOpen(true);
      isProcessingRef.current = false;
      return;
    }

    // 1.5 Fail-Closed + Offline-Safe Strict Device Binding Check (1 Akun = 1 HP & 1 HP = 1 Akun)
    const scanUser = useAuthStore.getState().user;
    if (scanUser) {
      try {
        const provider = ProviderFactory.getProvider();
        const activeDeviceUUID = useAuthStore.getState().deviceUUID || getOrCreateDeviceUUID();
        const authToken = useAuthStore.getState().token || '';
        const bindingCheck = provider.verifyAttendanceDevice
          ? await provider.verifyAttendanceDevice(scanUser.id, activeDeviceUUID, authToken, { isOfflineMode })
          : await provider.checkDeviceBinding(scanUser.id, activeDeviceUUID, authToken);

        if (!bindingCheck || bindingCheck.status !== 'ACTIVE') {
          logger.warn('QRScannerOverlay', 'Attendance rejected due to strict device binding gate:', bindingCheck);
          SoundService.playError();
          setRejectionReason(
            bindingCheck?.message
              ? `Absensi Ditolak!\n\n${bindingCheck.message}`
              : 'Absensi Ditolak! HP ini belum terdaftar atau tidak cocok dengan perangkat resmi akun Anda. Hubungi Admin/Operator bila Anda mengganti HP.'
          );
          setIsRejectionModalOpen(true);
          isProcessingRef.current = false;
          return;
        }
      } catch (e) {
        logger.warn('QRScannerOverlay', 'Device binding check error during scan:', e);
        SoundService.playError();
        setRejectionReason(
          'Absensi Ditolak! Status keamanan perangkat HP belum dapat diverifikasi saat ini. Pastikan koneksi internet aktif lalu pindai ulang.'
        );
        setIsRejectionModalOpen(true);
        isProcessingRef.current = false;
        return;
      }
    }

    // Door Poster QR Mode: Sesuai protokol .agents/AGENTS.md, gunakan buffer radius 500m
    // saat memindai QR Poster resmi pintu gerbang/sekolah agar absensi langsung diterima
    const isDoorPosterQR = _qrData.trim() === CONSTANTS.DEFAULTS.OFFICIAL_ATTENDANCE_QR_SEED ||
      _qrData.includes('SMART_ABSENSI_OFFICIAL_QR') ||
      _qrData.includes('POSTER') ||
      _qrData.startsWith('SAG_SEED_VALID') ||
      _qrData.startsWith('SAG_TEST_SEED');

    const effectiveAllowedRadius = (isDoorPosterQR || isOfflineMode)
      ? Math.max(rawAllowed, 500)
      : allowedRadius;

    // 2. Fetch & Validate Geofence Radius GPS Location with Signal Quality Auto-Retry
    const qrValidateOptions = {
      mode: 'QR_SCAN' as const,
      maxAllowedAccuracy: CONSTANTS.DEFAULTS.GPS_QR_MAX_ALLOWED_ACCURACY_METERS || 90,
      maxCompensationMeters: CONSTANTS.DEFAULTS.GPS_QR_MAX_COMPENSATION_METERS || 35,
    };
    let currentCoords = gpsCoordsRef.current || gpsCoords;
    if (!currentCoords) {
      currentCoords = await fetchGPSLocation();
    }

    let validation = currentCoords
      ? GPSService.validateGeofenceRadius(currentCoords, effectiveAllowedRadius, qrValidateOptions)
      : { isValid: false };

    const retryAccuracyLimit = CONSTANTS.DEFAULTS.GPS_SIGNAL_RETRY_THRESHOLD_METERS || 80;
    const needsRefinement =
      !currentCoords ||
      (!validation.isValid && validation.error?.code !== 'GPS_003') ||
      currentCoords.accuracy > retryAccuracyLimit;

    if (needsRefinement) {
      logger.info('QRScannerOverlay', 'GPS fix requires refinement, starting calm auto-retry pipeline...');
      setIsRefiningGPS(true);
      for (let retry = 0; retry < 2; retry++) {
        try {
          const freshCoords = await GPSService.getCurrentPosition(undefined, undefined, {
            mode: 'QR_SCAN',
            minSamples: 2,
            maxSamples: 3,
            sampleWindowMs: 2500,
            forceFresh: retry === 0,
          });
          currentCoords = applyBestGPSFix(freshCoords);
          if (
            gpsCoordsRef.current &&
            shouldReplaceWithBetterFix(
              currentCoords,
              gpsCoordsRef.current,
              CONSTANTS.DEFAULTS.GPS_SAMPLE_MAX_AGE_MS || 10000
            )
          ) {
            currentCoords = gpsCoordsRef.current;
          }
          validation = GPSService.validateGeofenceRadius(currentCoords, effectiveAllowedRadius, qrValidateOptions);
          if (validation.isValid && currentCoords.accuracy <= retryAccuracyLimit) {
            logger.info('QRScannerOverlay', `Refined GPS fix achieved on retry ${retry + 1}:`, currentCoords);
            break;
          }
        } catch {
          // retain previous valid fix if available
        }
        await new Promise((r) => setTimeout(r, 400));
      }
      setIsRefiningGPS(false);
    }

    if (!currentCoords) {
      logger.warn('QRScannerOverlay', 'Attendance rejected due to missing GPS coords');
      SoundService.playError();
      const userRole = useAuthStore.getState().user?.role || 'GURU';
      GroqAIService.diagnoseScanRejection({
        userRole,
        errorType: 'MISSING_GPS',
      }).then(setAiDiagnosis).catch(console.warn);

      setRejectionReason('Absensi Ditolak! Perizinan lokasi GPS tidak diizinkan atau lokasi HP Anda tidak dapat terdeteksi. Silakan aktifkan izin lokasi di HP Anda.');
      setIsRejectionModalOpen(true);
      isProcessingRef.current = false;
      return;
    }

    if (!validation.isValid) {
      const errorCode = validation.error?.code;
      logger.warn('QRScannerOverlay', 'Attendance rejected on GPS gate', {
        errorCode,
        distance: currentCoords.distanceMeters,
        rawDistance: currentCoords.rawDistanceMeters,
        accuracy: currentCoords.accuracy,
        allowedRadius: effectiveAllowedRadius,
      });
      SoundService.playError();

      if (errorCode === 'GPS_003') {
        setRejectionReason(
          'Absensi Ditolak! Terdeteksi penggunaan lokasi tiruan (Fake GPS). Harap matikan aplikasi pengubah lokasi terlebih dahulu lalu pindai ulang.'
        );
      } else if (
        errorCode === 'GPS_005' ||
        currentCoords.isApproximateLocation ||
        currentCoords.accuracy > (CONSTANTS.DEFAULTS.GPS_APPROXIMATE_ACCURACY_THRESHOLD_METERS || 250)
      ) {
        setRejectionReason(
          `Sinyal GPS HP Anda masih memakai Lokasi Perkiraan (akurasi sekitar ${Math.round(currentCoords.accuracy)} meter).\n\nSilakan aktifkan opsi Lokasi Akurat (Precise) pada izin lokasi HP, matikan mode Hemat Daya, dan bergeser sebentar ke dekat jendela atau teras sekolah.`
        );
      } else if (errorCode === 'GPS_004') {
        setRejectionReason(
          `Sinyal GPS belum cukup akurat (sekitar ${Math.round(currentCoords.accuracy)} meter). Aktifkan Wi-Fi serta Lokasi Akurat di HP Anda, atau bergeser sebentar ke area yang lebih terbuka lalu pindai ulang.`
        );
      } else {
        const userRole = useAuthStore.getState().user?.role || 'GURU';
        GroqAIService.diagnoseScanRejection({
          rawQrData: _qrData,
          distanceMeters: currentCoords.distanceMeters,
          allowedRadius: effectiveAllowedRadius,
          gpsAccuracy: currentCoords.accuracy,
          userRole,
          errorType: 'OUT_OF_GEOFENCE',
        }).then(setAiDiagnosis).catch(console.warn);

        let hint = '';
        if (currentCoords.distanceMeters > 1000) {
          hint = '\n\nCatatan: Jarak terdeteksi di atas 1 KM dari sekolah. Pastikan koordinat lokasi sekolah di Pengaturan sudah benar.';
        }
        setRejectionReason(`Absensi Ditolak! Anda terdeteksi berada ${currentCoords.distanceMeters} meter dari lokasi sekolah. Batas maksimum radius yang diizinkan adalah ${effectiveAllowedRadius} meter.${hint}`);
      }

      setIsRejectionModalOpen(true);
      isProcessingRef.current = false;
      return;
    }

    // 3. SAVE ATTENDANCE RECORD (Must succeed BEFORE showing success UI)
    const token = useAuthStore.getState().token || 'MOCK_TOKEN';
    const deviceUUID = useAuthStore.getState().deviceUUID || getOrCreateDeviceUUID();
    let returnedStatus = 'HADIR';
    let returnedAction: 'CHECK_IN' | 'CHECK_OUT' | 'ALREADY_COMPLETED' = 'CHECK_IN';
    let isOfflineRecord = false;

    const scanSeed = _qrData || CONSTANTS.DEFAULTS.OFFICIAL_ATTENDANCE_QR_SEED;
    const todayStr = getTodayDateInJakarta();
    const isAlreadyCheckedIn = (() => {
      try {
        if (typeof window === 'undefined') return false;
        const cacheKey = scanUser?.id ? `smart_absensi_today_attendance_${scanUser.id}_${todayStr}` : '';
        const raw = (cacheKey && localStorage.getItem(cacheKey)) ||
          localStorage.getItem('smart_absensi_today_record') ||
          localStorage.getItem('smart_absensi_my_today_record');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.check_in_time && !parsed?.check_out_time && !isAutoCheckInRecord(parsed)) {
            return true;
          }
        }
        // SDC-AIR: Check if there is an active morning correction for today
        if (scanUser?.id) {
          const corrKey = `smart_absensi_pending_correction_${scanUser.id}_${todayStr}`;
          const corrRaw = localStorage.getItem(corrKey);
          if (corrRaw) {
            const corrParsed = JSON.parse(corrRaw);
            if (corrParsed?.checkInTime) return true;
          }
        }
      } catch {}
      return false;
    })();

    // Guard hari libur sisi klien sebelum memanggil peladen/antrean offline (kecuali CHECK_OUT setelah masuk)
    if (!isAlreadyCheckedIn) {
      try {
        const cachedRaw = typeof window !== 'undefined' ? localStorage.getItem('smart_absensi_holidays') : null;
        const cachedHolidays: HolidayRecord[] = cachedRaw ? JSON.parse(cachedRaw) : [];
        const activeSettings = useSettingsStore.getState().settings;
        const offCheck = isDateOffDay(todayStr, activeSettings, Array.isArray(cachedHolidays) ? cachedHolidays : []);
        if (offCheck.isOff) {
          logger.warn('QRScannerOverlay', 'QR attendance blocked on holiday/off day:', offCheck);
          SoundService.playError();
          setRejectionReason(
            `Absensi Ditolak! Hari ini (${todayStr} WIB) adalah ${offCheck.reason || 'Hari Libur Sekolah'}. Presensi masuk ditutup sementara.`
          );
          setIsRejectionModalOpen(true);
          isProcessingRef.current = false;
          return;
        }
      } catch {}
    }

    try {
      logger.info('QRScannerOverlay', 'Sending scanAttendance payload to repository...', { isAlreadyCheckedIn });

      const syncedDeviceUUID = useAuthStore.getState().deviceUUID || getOrCreateDeviceUUID() || deviceUUID;
      const res = await AttendanceRepository.scanAttendance({
        token: token,
        qr_seed: scanSeed,
        user_lat: currentCoords.latitude,
        user_lng: currentCoords.longitude,
        device_uuid: syncedDeviceUUID,
        user_id: scanUser?.id || undefined,
        distance_meters: currentCoords.rawDistanceMeters ?? currentCoords.distanceMeters,
        gps_accuracy: currentCoords.accuracy,
        attempt_action: isAlreadyCheckedIn ? 'CHECK_OUT' : 'CHECK_IN',
      });

      logger.info('QRScannerOverlay', 'Attendance saved successfully:', res);

      if (res) {
        if (res.status) returnedStatus = res.status;
        if (res.attendance_action) returnedAction = res.attendance_action;
        if (res.is_offline) isOfflineRecord = true;
      }

      window.dispatchEvent(new Event('smart_absensi_scanned'));
    } catch (err: unknown) {
      logger.error('QRScannerOverlay', 'Failed to save attendance record:', err);
      SoundService.playError();
      const errMsg = err && typeof err === 'object' && 'message' in err
        ? String((err as { message: string }).message)
        : 'Gagal menyimpan data absensi ke server. Silakan coba beberapa saat lagi.';
      const cleanReason = errMsg.startsWith('Absensi Ditolak!')
        ? errMsg
        : `Gagal Menyimpan Absensi!\n\n${errMsg}`;
      setRejectionReason(cleanReason);
      setIsRejectionModalOpen(true);
      isProcessingRef.current = false;
      return;
    }

    // 3. APPROVE: Data kehadiran sudah berhasil dicatat di cloud/database di awal
    // Tampilkan animasi Radar Pengecekan Lokasi terlebih dahulu (fake loading visual UX)
    const currentUser = useAuthStore.getState().user;
    const teacherName = currentUser?.full_name || 'Guru';
    const userId = currentUser?.id || '';

    let isPiketGuruToday = false;
    try {
      const token = useAuthStore.getState().token || '';
      const dutySchedules = await DutyScheduleRepository.getDutySchedules(token);
      isPiketGuruToday = DutyScheduleRepository.isTeacherDutyToday(userId || teacherName, dutySchedules);
    } catch (e) {
      console.warn('Failed to check piket guru duty:', e);
    }

    const timestampStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';
    const isLate = returnedStatus === 'TERLAMBAT';
    const statusText = isLate
      ? 'Terlambat'
      : isOfflineRecord
      ? 'Hadir (Mode Offline)'
      : 'Hadir Tepat Waktu';

    const result = {
      timestamp: timestampStr,
      distance: currentCoords.distanceMeters,
      status: statusText,
      rawStatus: returnedStatus,
      action: returnedAction,
      isOffline: isOfflineRecord,
      isPiketGuru: isPiketGuruToday,
    };

    // Simpan payload untuk transisi setelah radar status HIJAU
    pendingSuccessDataRef.current = {
      result,
      teacherName,
      userId,
      isPiketGuruToday,
      returnedAction,
      timestampStr,
      isLate,
    };

    if (!isOfflineRecord && returnedAction !== 'ALREADY_COMPLETED') {
      NotificationService.broadcastAttendanceActivity({
        action: returnedAction === 'CHECK_OUT' ? 'CHECK_OUT' : 'CHECK_IN',
        actorUserId: userId,
        actorName: teacherName,
        actorRole: currentUser?.role || 'GURU',
        timeStr: timestampStr,
        statusLabel: result.status,
        verificationMethod: 'QR_GPS',
        token: useAuthStore.getState().token || undefined,
      }).catch(() => {});
    }

    // Buka Radar Pengecekan Lokasi Modern
    setIsRadarModalOpen(true);
  };

  useEffect(() => {
    handleScanSuccessRef.current = handleScanSuccess;
  });

  const handleRadarLockGreen = () => {
    // Saat status radar berubah ke HIJAU: picu efek audio suara sukses & notifikasi
    const data = pendingSuccessDataRef.current;
    if (!data) return;

    if (data.isPiketGuruToday) {
      SoundService.playPiketGuruSuccess();
      SpeechService.speakDutyTeacherSuccess(data.teacherName);
    } else {
      SoundService.playAttendanceSuccess();
      SpeechService.speakAttendanceSuccess(
        data.teacherName,
        data.returnedAction === 'CHECK_OUT' ? 'CHECK_OUT' : 'CHECK_IN'
      );
    }

    if (data.returnedAction === 'CHECK_OUT') {
      NotificationService.notifyTeacherCheckOut(data.teacherName, data.timestampStr, data.userId);
      NotificationService.cancelScheduledCheckoutReminder();
    } else {
      NotificationService.notifyTeacherCheckIn(data.teacherName, data.timestampStr, data.userId);
      NotificationService.scheduleCheckoutReminder(data.teacherName, data.userId);
    }
  };

  const handleRadarComplete = () => {
    // Saat radar selesai (~2.3s): langsung buka popup hasil & status presensi beres
    setIsRadarModalOpen(false);
    const data = pendingSuccessDataRef.current;
    if (!data) return;

    setScanResult(data.result);
    setLatenessReason('');
    setIsSuccessModalOpen(true);

    // Auto-Close 10s Timer HANYA untuk Hadir Tepat Waktu / Pulang
    if (!data.isLate) {
      if (autoCloseTimerRef.current) clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = setTimeout(() => {
        handleSaveReasonAndClose('NONE');
      }, 10000);
    }
  };

  const handleSaveReasonAndClose = async (openTarget: 'NONE' | 'MOOD' | 'COMPLAINT' = 'NONE') => {
    // Clear auto-close timer if user interacted
    if (autoCloseTimerRef.current) {
      clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }

    const currentUser = useAuthStore.getState().user;
    if (latenessReason.trim() && currentUser) {
      try {
        const provider = ProviderFactory.getProvider();
        const todayStr = getTodayDateInJakarta();
        const token = useAuthStore.getState().token || '';
        const noteText = latenessReason.trim().startsWith('[Alasan Terlambat]')
          ? latenessReason.trim()
          : `[Alasan Terlambat]: ${latenessReason.trim()}`;

        if ('updateAttendanceNote' in provider && typeof (provider as any).updateAttendanceNote === 'function') {
          await (provider as any).updateAttendanceNote(currentUser.id, todayStr, noteText, token);
        } else {
          await provider.updateUser(currentUser.id, {}, token);
        }
      } catch (e) {
        console.warn('Error saving lateness reason note:', e);
      }
    }
    setIsSuccessModalOpen(false);

    if (openTarget === 'MOOD') {
      setIsMoodModalOpen(true);
    } else if (openTarget === 'COMPLAINT') {
      setIsComplaintModalOpen(true);
    } else {
      if (scanResult) onSuccess(scanResult);
      onClose();
    }
  };

  if (!isOpen) return null;

  const isWithinRadius = gpsCoords ? gpsCoords.distanceMeters <= allowedRadius : false;

  return (
    <>
      <div
        className="fixed inset-0 bg-[#080E18] z-50 flex flex-col overflow-hidden"
        style={{ paddingTop: 'max(0px, env(safe-area-inset-top))' }}
        role="dialog"
        aria-modal="true"
        aria-label="QR Code Scanner Overlay"
      >
        {/* ── Top Bar ─────────────────────────────────────────────── */}
        <header className="h-14 flex items-center justify-between px-4 shrink-0 border-b border-white/8">
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 rounded-xl bg-white/8 flex items-center justify-center hover:bg-white/15 active:scale-95 transition-all cursor-pointer shrink-0"
            aria-label="Tutup Pemindai"
          >
            <X className="w-5 h-5 text-white" />
          </button>

          <div className="flex flex-col items-center">
            <span className="text-sm font-bold text-white leading-tight">Scan Absensi</span>
            <span className="text-[11px] text-slate-400 leading-none">Arahkan ke QR Pintu Kantor</span>
          </div>

          {/* Toggle peta / manual input */}
          <button
            type="button"
            onClick={() => setViewMode(v => v === 'GOJEK_SPLIT' ? 'CAMERA_ONLY' : 'GOJEK_SPLIT')}
            className="w-11 h-11 rounded-xl bg-white/8 hover:bg-white/15 text-white flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer shrink-0 active:scale-95"
            title={viewMode === 'GOJEK_SPLIT' ? 'Sembunyikan peta' : 'Tampilkan peta'}
          >
            <SagaMapPinIcon tone="dark" className="w-4 h-4 shrink-0" />
            <span className="text-[9px] font-semibold text-slate-300 leading-none">
              {viewMode === 'GOJEK_SPLIT' ? 'Sembunyikan' : 'Peta'}
            </span>
          </button>
        </header>

        {/* ── Main Content ─────────────────────────────────────────── */}
        <div className="flex-1 flex flex-col min-h-0 w-full">

          {/* 1. Live Map strip — hidden when CAMERA_ONLY */}
          <div
            className={`w-full shrink-0 transition-all duration-300 overflow-hidden ${
              viewMode === 'CAMERA_ONLY' ? 'h-0 opacity-0 pointer-events-none' : 'h-44 sm:h-52'
            }`}
          >
            <LiveLocationMap
              userLat={gpsCoords?.latitude}
              userLng={gpsCoords?.longitude}
              schoolLat={geofenceSettings.lat}
              schoolLng={geofenceSettings.lng}
              allowedRadius={allowedRadius}
              effectiveDistanceMeters={gpsCoords?.distanceMeters}
              accuracy={gpsCoords?.accuracy}
              userName={currentUser?.full_name}
              userAvatar={currentUser?.avatar_url}
              showRouteLine={true}
              gojekAnimation={true}
              height="100%"
              className="w-full h-full"
            />
          </div>

          {/* thin separator between map and camera */}
          {viewMode !== 'CAMERA_ONLY' && (
            <div className="h-px w-full bg-white/8 shrink-0" />
          )}

          {/* 2. QR Camera Viewfinder — fills remaining space */}
          <div className="flex-1 relative flex items-center justify-center min-h-0 p-3">
            {/* actual camera feed — full available space */}
            <div className="relative w-full h-full max-w-sm rounded-2xl overflow-hidden bg-black">
              <div id="reader" className="w-full h-full" />

              {/* corner marks — simple, no glow */}
              <div className="absolute top-3 left-3 w-6 h-6 border-t-2 border-l-2 border-emerald-400/70 rounded-tl-lg pointer-events-none" />
              <div className="absolute top-3 right-3 w-6 h-6 border-t-2 border-r-2 border-emerald-400/70 rounded-tr-lg pointer-events-none" />
              <div className="absolute bottom-3 left-3 w-6 h-6 border-b-2 border-l-2 border-emerald-400/70 rounded-bl-lg pointer-events-none" />
              <div className="absolute bottom-3 right-3 w-6 h-6 border-b-2 border-r-2 border-emerald-400/70 rounded-br-lg pointer-events-none" />

              {/* scan line — slim, no glow */}
              <div className="absolute left-6 right-6 h-px bg-emerald-400/50 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* GPS error */}
          {gpsError && (() => {
            const isIndoorWeakSignal =
              gpsError.toLowerCase().includes('dalam gedung') ||
              gpsError.toLowerCase().includes('lemah');
            return (
              <div className="mx-4 mb-2 bg-rose-950/90 border border-rose-500/35 text-rose-100 text-xs p-3 rounded-xl text-center space-y-2">
                <p className="font-bold text-rose-200 flex items-center justify-center gap-1.5">
                  <SagaMapPinIcon tone="dark" className="w-4 h-4 shrink-0" />
                  <span>{isIndoorWeakSignal ? 'Sinyal GPS Lemah di Dalam Gedung' : 'Perizinan Lokasi Diperlukan'}</span>
                </p>
                <p className="leading-relaxed">{gpsError}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => fetchGPSLocation(true)}
                    className="w-full min-h-11 px-4 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold rounded-xl text-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <SagaMapPinIcon className="w-4 h-4 shrink-0" />
                    <span>{isIndoorWeakSignal ? 'Coba Ukur GPS Lagi' : 'Aktifkan & Izinkan Lokasi GPS'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={triggerSchoolCodeFallback}
                    className="w-full min-h-11 px-4 bg-[#0D5C46] hover:bg-[#094736] text-white font-bold rounded-xl text-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <SagaKeyboardIcon tone="dark" className="w-4 h-4 shrink-0" />
                    <span>Gunakan Kode Presensi Sekolah</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={triggerIncidentFallback}
                  className="w-full min-h-11 px-4 bg-white/10 hover:bg-white/20 text-white font-semibold rounded-xl text-xs transition-colors cursor-pointer"
                >
                  Ajukan Kendala Presensi (dengan Bukti Foto)
                </button>
              </div>
            );
          })()}

          {/* Camera error */}
          {cameraError && (
            <div className="mx-4 mb-2 bg-rose-950/90 border border-rose-500/35 text-rose-100 text-xs p-3 rounded-xl text-center space-y-2">
              <p className="font-bold flex items-center justify-center gap-1.5">
                <SagaEmergencySosIcon tone="dark" className="w-4 h-4 shrink-0" />
                <span>Kendala Akses Kamera</span>
              </p>
              <p className="leading-relaxed">{cameraError}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => startCameraScanner()}
                  className="w-full min-h-11 px-4 bg-white/15 hover:bg-white/25 text-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  Coba Buka Kamera Lagi
                </button>
                <button
                  type="button"
                  onClick={triggerSchoolCodeFallback}
                  className="w-full min-h-11 px-4 bg-[#0D5C46] hover:bg-[#094736] text-white rounded-xl text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <SagaKeyboardIcon tone="dark" className="w-4 h-4 shrink-0" />
                  <span>Gunakan Kode Presensi Sekolah</span>
                </button>
              </div>
              <button
                type="button"
                onClick={triggerIncidentFallback}
                className="w-full min-h-11 px-4 bg-white/10 hover:bg-white/20 text-white font-semibold rounded-xl text-xs cursor-pointer"
              >
                Ajukan Kendala Presensi (dengan Bukti Foto)
              </button>
              {import.meta.env.DEV && (
                <button
                  type="button"
                  onClick={() => handleScanSuccess('MOCK_QR')}
                  className="h-10 px-4 bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  Simulasi Absen (Dev Mode)
                </button>
              )}
            </div>
          )}
        </div>

        {/* ── Sticky Bottom Status Bar ────────────────────────────── */}
        <div
          className="shrink-0 border-t border-white/8 px-4 pt-2.5 w-full"
          style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}
        >
          {/* GPS loading */}
          {(isRefiningGPS || isCheckingGPS) && (
            <div className="flex items-center justify-center gap-2 py-1">
              <SagaMapPinIcon tone="dark" className="w-3.5 h-3.5 shrink-0 animate-spin text-amber-400" />
              <span className="text-xs font-semibold text-amber-300 truncate">
                {isRefiningGPS
                  ? 'Mencari sinyal GPS yang lebih akurat…'
                  : 'Memverifikasi lokasi sekolah…'}
              </span>
            </div>
          )}

          {/* GPS accuracy warning */}
          {!isRefiningGPS &&
            !isCheckingGPS &&
            (gpsSignalNotice === 'COARSE_APPROXIMATE' ||
              (gpsCoords &&
                (gpsCoords.isApproximateLocation ||
                  gpsCoords.accuracy > (CONSTANTS.DEFAULTS.GPS_APPROXIMATE_ACCURACY_THRESHOLD_METERS || 250)))) && (
            <div className="bg-amber-950/70 border border-amber-500/30 text-amber-100 text-[11px] px-3 py-2 rounded-xl text-left flex items-start gap-2 mb-2">
              <SagaDeviceShieldIcon tone="dark" className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                <strong className="text-amber-200">Lokasi perkiraan.</strong>{' '}
                Aktifkan Lokasi Akurat di pengaturan HP.
              </span>
            </div>
          )}

          {/* GPS status badge + action row */}
          {!isRefiningGPS && !isCheckingGPS && gpsCoords && (() => {
            const liveAccuracyLow = gpsCoords.accuracy > (CONSTANTS.DEFAULTS.GPS_QR_MAX_ALLOWED_ACCURACY_METERS || 90);
            const badgeStyle = gpsCoords.isMock
              ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
              : liveAccuracyLow
              ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
              : isWithinRadius
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/15 border-rose-500/30 text-rose-300';
            const dotStyle = gpsCoords.isMock
              ? 'bg-rose-400'
              : liveAccuracyLow
              ? 'bg-amber-400'
              : isWithinRadius
              ? 'bg-emerald-400'
              : 'bg-rose-400';

            return (
              <div className="space-y-2">
                <div className={`w-full border text-xs px-3 py-2 rounded-xl flex items-center gap-2 font-semibold ${badgeStyle}`}>
                  <span className={`w-2 h-2 rounded-full shrink-0 ${dotStyle} ${isWithinRadius && !gpsCoords.isMock && !liveAccuracyLow ? 'animate-pulse' : ''}`} />
                  <span className="truncate">
                    {gpsCoords.isMock
                      ? 'Lokasi Tiruan Terdeteksi'
                      : liveAccuracyLow
                      ? `GPS belum akurat (±${Math.round(gpsCoords.accuracy)}m)`
                      : isWithinRadius
                      ? `Area aman — ${gpsCoords.distanceMeters}m dari Pintu Kantor`
                      : `Di luar radius: ${gpsCoords.distanceMeters}m (maks. ${allowedRadius}m)`}
                  </span>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => fetchGPSLocation(true)}
                    className="flex-1 h-11 bg-white/6 hover:bg-white/10 border border-white/12 text-slate-300 text-xs font-bold rounded-xl transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <SagaRefreshSyncIcon tone="dark" className="w-4 h-4 shrink-0" />
                    Ukur Ulang GPS
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsManualModalOpen(true)}
                    className="flex-1 h-11 bg-white/6 hover:bg-white/10 border border-white/12 text-slate-300 text-xs font-bold rounded-xl transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <SagaKeyboardIcon tone="dark" className="w-4 h-4 shrink-0" />
                    Input Manual
                  </button>
                </div>
              </div>
            );
          })()}
        </div>

      </div>

      {/* Live Location OpenStreetMap Modal */}
      <Modal
        isOpen={showLiveMap}
        onClose={() => setShowLiveMap(false)}
        title="Peta Geofence Presensi Real-Time"
        mobileFullscreen
      >
        <div className="space-y-3">
          {isOfflineMode && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold flex items-center justify-center gap-1.5">
              <SagaOfflineBoltIcon className="w-4 h-4 shrink-0" />
              <span>Mode Offline: Radius toleransi sementara {allowedRadius}m</span>
            </div>
          )}

          <div className="flex items-center justify-between text-xs font-semibold text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div className="flex items-center gap-1.5">
              <span>Status: </span>
              <span
                className={`w-2 h-2 rounded-full inline-block ${
                  isWithinRadius ? 'bg-[#0D5C46]' : 'bg-rose-600'
                }`}
              />
              <strong className={isWithinRadius ? 'text-[#0D5C46]' : 'text-rose-700'}>
                {isWithinRadius ? 'Dalam Radius Safe-Zone' : 'Di Luar Radius Sekolah'}
              </strong>
            </div>
            <span className="font-mono text-xs text-slate-500">
              Akurasi: ±{gpsCoords?.accuracy ? Math.round(gpsCoords.accuracy) : 0}m
            </span>
          </div>

          <LiveLocationMap
            userLat={gpsCoords?.latitude}
            userLng={gpsCoords?.longitude}
            schoolLat={geofenceSettings.lat}
            schoolLng={geofenceSettings.lng}
            allowedRadius={allowedRadius}
            effectiveDistanceMeters={gpsCoords?.distanceMeters}
            accuracy={gpsCoords?.accuracy}
            height="320px"
          />

          <p className="text-xs text-slate-500 text-center font-medium">
            Peta presensi berbasis OpenStreetMap &amp; Leaflet (Bebas kuota API). Pin hijau menandakan posisi fisik HP Anda.
          </p>
        </div>
      </Modal>

      {/* Auto-Submit Success Modal Overlay */}
      <Modal isOpen={isSuccessModalOpen} onClose={() => {}} mobileFullscreen>
        <div className="text-center space-y-3.5 py-2">
          
          {/* Hero Icon */}
          <div className="relative inline-flex items-center justify-center">
            <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mx-auto shadow-sm ${
              scanResult?.action === 'CHECK_OUT'
                ? 'bg-[#0D5C46] text-white'
                : scanResult?.rawStatus === 'TERLAMBAT'
                ? 'bg-amber-600 text-white'
                : scanResult?.action === 'ALREADY_COMPLETED'
                ? 'bg-amber-600 text-white'
                : 'bg-[#0D5C46] text-white'
            }`}>
              {scanResult?.action === 'CHECK_OUT' ? (
                <SagaClockStatusIcon tone="dark" className="w-9 h-9" />
              ) : scanResult?.rawStatus === 'TERLAMBAT' ? (
                <SagaEmergencySosIcon tone="dark" className="w-9 h-9" />
              ) : scanResult?.action === 'ALREADY_COMPLETED' ? (
                <SagaInfoCircleIcon tone="dark" className="w-9 h-9" />
              ) : (
                <SagaCheckBadgeIcon tone="dark" className="w-9 h-9" />
              )}
            </div>
          </div>

          {/* Title & Subtitle */}
          <div className="space-y-1">
            <h3 className="font-bold text-slate-900 text-lg sm:text-xl tracking-tight">
              {scanResult?.action === 'CHECK_OUT'
                ? 'Absen Pulang Berhasil!'
                : scanResult?.rawStatus === 'TERLAMBAT'
                ? 'Absen Masuk (Terlambat)'
                : scanResult?.action === 'ALREADY_COMPLETED'
                ? 'Presensi Hari Ini Lengkap!'
                : 'Absen Masuk Berhasil!'}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 font-medium max-w-xs mx-auto">
              {scanResult?.action === 'CHECK_OUT'
                ? 'Terima kasih atas pengabdian Anda hari ini.'
                : scanResult?.rawStatus === 'TERLAMBAT'
                ? 'Tercatat melewati batas jam masuk sekolah (07:30 WIB).'
                : scanResult?.action === 'ALREADY_COMPLETED'
                ? 'Anda sudah melakukan presensi masuk & pulang hari ini.'
                : 'Selamat bertugas! Data presensi otomatis tersimpan.'}
            </p>
          </div>

          {/* Compact Guru Piket Badge */}
          {scanResult?.isPiketGuru && (
            <div className="bg-amber-50 text-amber-950 p-3 rounded-2xl text-left border border-amber-300 flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-600 flex items-center justify-center shrink-0">
                <SagaDeviceShieldIcon tone="dark" className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="font-bold text-amber-950 text-xs block truncate">Guru Piket Hari Ini</span>
                <p className="text-xs text-amber-800 font-medium truncate">Selamat bertugas menjaga ketertiban sekolah.</p>
              </div>
            </div>
          )}

          {/* Unified Compact Info Card */}
          <div className="bg-[#F8FAFC] border border-slate-200 rounded-2xl p-3.5 space-y-2.5 text-xs text-slate-700 text-left">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Status Presensi</span>
              <Badge status={scanResult?.rawStatus === 'TERLAMBAT' ? 'TERLAMBAT' : 'HADIR'}>
                {scanResult?.status || (scanResult?.rawStatus === 'TERLAMBAT' ? 'Terlambat' : 'Hadir Tepat Waktu')}
              </Badge>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600 font-medium">Waktu Presensi:</span>
              <span className="font-bold text-slate-900 bg-white px-2.5 py-0.5 rounded-lg border border-slate-200 font-mono text-xs">
                {scanResult?.timestamp}
              </span>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600 font-medium">Verifikasi GPS:</span>
              <span className="font-semibold text-[#0D5C46] inline-flex items-center gap-1.5 text-xs">
                <span className="w-2 h-2 rounded-full bg-[#0D5C46]" />
                <span>Safe-Zone</span>
                <span className="text-slate-500">({scanResult?.distance}m)</span>
              </span>
            </div>

            {physicalAddress && (
              <div className="flex items-start justify-between gap-2 text-xs pt-0.5">
                <span className="text-slate-600 font-medium shrink-0">Alamat GPS:</span>
                <span className="font-semibold text-slate-800 text-xs text-right truncate max-w-52 inline-flex items-center gap-1" title={physicalAddress}>
                  <SagaMapPinIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{shortPhysicalAddress || physicalAddress}</span>
                </span>
              </div>
            )}

            <div className="flex items-center justify-between text-xs pt-0.5">
              <span className="text-slate-600 font-medium">Status Koneksi:</span>
              <span className={`font-semibold text-xs inline-flex items-center gap-1 ${
                scanResult?.isOffline ? 'text-amber-700' : 'text-[#0D5C46]'
              }`}>
                {scanResult?.isOffline ? (
                  <>
                    <SagaOfflineBoltIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>Sync Offline (Tersimpan di HP)</span>
                  </>
                ) : (
                  <>
                    <SagaDeviceShieldIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>Realtime Server</span>
                  </>
                )}
              </span>
            </div>
          </div>

          {/* Lateness Note Input (Only if TERLAMBAT) */}
          {scanResult?.rawStatus === 'TERLAMBAT' && (
            <div className="space-y-1.5 text-left bg-amber-50 p-3.5 rounded-2xl border border-amber-200">
              <label className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                <SagaEditPencilIcon className="w-4 h-4 shrink-0" />
                <span>Catatan Alasan Terlambat:</span>
              </label>
              <input
                type="text"
                value={latenessReason}
                onChange={(e) => setLatenessReason(e.target.value)}
                placeholder="Contoh: Hujan deras / Macet di jalan utama"
                className="w-full px-3 py-2.5 bg-white border border-amber-300 rounded-xl text-base sm:text-xs text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-[#0D5C46] min-h-11"
              />
            </div>
          )}

          {/* Action Buttons */}
          <div className="pt-1 space-y-2.5">
            <button
              type="button"
              onClick={() => handleSaveReasonAndClose('MOOD')}
              className="w-full min-h-12 py-3 bg-[#0D5C46] hover:bg-[#094736] text-white font-bold text-xs tracking-wide rounded-xl transition-colors cursor-pointer active:scale-[0.99] flex items-center justify-center gap-2"
            >
              <SagaMoodFaceIcon mood="VERY_HAPPY" tone="dark" className="w-5 h-5 shrink-0" />
              <span>
                {scanResult?.rawStatus === 'TERLAMBAT'
                  ? 'Simpan Alasan & Isi Mood Harian'
                  : 'Isi Mood Harian (Check-in)'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSaveReasonAndClose('COMPLAINT')}
              className="w-full min-h-11 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300 font-bold text-xs rounded-xl transition-colors cursor-pointer active:scale-[0.99] flex items-center justify-center gap-1.5"
            >
              <SagaDeviceShieldIcon className="w-4 h-4 shrink-0" />
              <span>Tulis Catatan / Keluhan Anonim</span>
            </button>

            <button
              type="button"
              onClick={() => handleSaveReasonAndClose('NONE')}
              className="w-full min-h-11 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-xl transition-colors cursor-pointer border border-slate-200 active:scale-[0.99]"
            >
              {scanResult?.rawStatus === 'TERLAMBAT'
                ? 'Simpan Alasan & Masuk Dashboard'
                : 'Masuk Dashboard'}
            </button>
          </div>

          {scanResult?.rawStatus !== 'TERLAMBAT' && (
            <p className="text-xs text-slate-500 font-medium">
              Mengalihkan ke Dashboard secara otomatis...
            </p>
          )}
        </div>
      </Modal>

      {/* Rejection Modal Overlay with AI Diagnostic Engine & Timing Policy Guidance */}
      <Modal
        isOpen={isRejectionModalOpen}
        onClose={() => {
          setIsRejectionModalOpen(false);
          startCameraScanner();
        }}
        maxWidth="lg"
        mobileFullscreen
      >
        {(() => {
          const reasonText = rejectionReason || '';
          const isTimingRejection = reasonText.includes('absensi pulang') ||
            reasonText.includes('06.00') ||
            reasonText.includes('absensi ganda') ||
            reasonText.includes('harus nanti') ||
            reasonText.includes('belum dibuka');

          return (
            <div className="space-y-4 py-1">
              {/* Header */}
              <div className="flex items-center gap-3 pb-2.5 border-b border-slate-100">
                <div className={`w-11 h-11 ${isTimingRejection ? 'bg-amber-100' : 'bg-rose-100'} rounded-2xl flex shrink-0 items-center justify-center`}>
                  {isTimingRejection ? (
                    <SagaClockStatusIcon className="w-6 h-6" />
                  ) : (
                    <SagaEmergencySosIcon className="w-6 h-6" />
                  )}
                </div>
                <div className="flex-1 min-w-0 text-left">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className={`font-bold ${isTimingRejection ? 'text-amber-900' : 'text-rose-700'} text-base tracking-tight`}>
                      {isTimingRejection ? 'Jadwal Presensi Belum Sesuai' : 'Absensi Ditolak'}
                    </h3>
                    <span className={`px-2.5 py-0.5 ${isTimingRejection ? 'bg-amber-600' : 'bg-rose-600'} text-white font-bold text-[10px] rounded-full shrink-0`}>
                      {isTimingRejection ? 'WAKTU BELUM TIBA' : 'DITOLAK'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-medium truncate">
                    {isTimingRejection
                      ? 'Ketentuan waktu presensi masuk & pulang resmi (GMT+7 Jakarta / WIB)'
                      : 'Kendala verifikasi lokasi GPS atau pembacaan barcode fisik'}
                  </p>
                </div>
              </div>

              {/* Unified AI & System Diagnostic Card */}
              <div className="bg-[#F8FAFC] rounded-2xl border border-slate-200 p-3.5 space-y-2.5 text-xs">
                <div className="space-y-1">
                  <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block">Keterangan Sistem:</span>
                  <p className="font-medium text-slate-800 bg-white p-3 rounded-xl border border-slate-200 text-xs leading-relaxed whitespace-pre-line">
                    {rejectionReason}
                  </p>
                </div>

                {/* Info Card Waktu Resmi Presensi Sekolah */}
                {isTimingRejection && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1.5 text-slate-700">
                    <span className="text-[11px] font-bold text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
                      <SagaClockStatusIcon className="w-4 h-4 shrink-0" />
                      <span>Ketentuan Jam Presensi Sekolah (GMT+7 Jakarta)</span>
                    </span>
                    <div className="grid grid-cols-2 gap-2 pt-0.5 text-xs">
                      <div className="bg-white p-2 rounded-lg border border-amber-200">
                        <span className="text-slate-500 block font-medium">Presensi Masuk:</span>
                        <strong className="text-[#0D5C46] font-bold">Mulai 06.00 WIB</strong>
                      </div>
                      <div className="bg-white p-2 rounded-lg border border-amber-200">
                        <span className="text-slate-500 block font-medium">Presensi Pulang:</span>
                        <strong className="text-slate-900 font-bold">Mulai 12.00 WIB</strong>
                        <span className="text-[11px] text-amber-800 block">(Jum'at: 10.00 WIB)</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Groq AI Smart Diagnosis & Action Suggestion */}
                {!isTimingRejection && aiDiagnosis && (
                  <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-200 space-y-2 mt-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#0D5C46] text-xs flex items-center gap-1.5">
                        <SagaSparkAiIcon className="w-4 h-4 shrink-0" />
                        <span>{aiDiagnosis.diagnosisTitle}</span>
                      </span>
                      <span className="px-2 py-0.5 bg-[#0D5C46] text-white text-[10px] font-bold rounded-full shrink-0">
                        Groq AI
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 font-medium bg-white p-2.5 rounded-lg border border-emerald-200 leading-relaxed">
                      <strong>Saran AI:</strong> {aiDiagnosis.actionSuggestion}
                    </p>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              {isTimingRejection ? (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIsRejectionModalOpen(false);
                      onClose();
                    }}
                    className="w-full min-h-12 py-3 bg-[#0D5C46] hover:bg-[#094736] active:scale-[0.98] text-white font-bold text-xs rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2"
                  >
                    <SagaCheckBadgeIcon tone="dark" className="w-4 h-4 shrink-0" />
                    <span>Mengerti, Saya Akan Absen Pulang Nanti</span>
                  </button>
                </div>
              ) : (
                <div className="pt-1">
                  <span className="text-xs font-bold text-slate-600 block mb-2 text-left">Pilihan Pemulihan Instan:</span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsRejectionModalOpen(false);
                        fetchGPSLocation(true);
                        startCameraScanner();
                      }}
                      className="min-h-11 py-2.5 px-2 bg-slate-100 hover:bg-slate-200 text-slate-900 font-bold text-xs rounded-xl border border-slate-300 transition-colors cursor-pointer flex items-center justify-center gap-1.5 active:scale-95"
                    >
                      <SagaRefreshSyncIcon className="w-4 h-4 shrink-0" />
                      <span>Pindai Ulang</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsRejectionModalOpen(false);
                        setIsManualModalOpen(true);
                      }}
                      className="min-h-11 py-2.5 px-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5 active:scale-95"
                    >
                      <SagaKeyboardIcon className="w-4 h-4 shrink-0" />
                      <span>Kode Manual</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsRejectionModalOpen(false);
                        fetchGPSLocation(true);
                        startCameraScanner();
                      }}
                      className="min-h-11 py-2.5 px-2 bg-[#0D5C46] hover:bg-[#094736] text-white font-bold text-xs rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5 active:scale-95"
                    >
                      <SagaMapPinIcon tone="dark" className="w-4 h-4 shrink-0" />
                      <span>Ukur Ulang GPS</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsRejectionModalOpen(false);
                        triggerSchoolCodeFallback();
                      }}
                      className="min-h-11 py-2.5 px-2 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5 active:scale-95"
                    >
                      <SagaKeyboardIcon tone="dark" className="w-4 h-4 shrink-0" />
                      <span>Kode Sekolah</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsRejectionModalOpen(false);
                        triggerIncidentFallback();
                      }}
                      className="w-full min-h-11 py-2.5 px-3 bg-emerald-50 hover:bg-emerald-100 text-[#0D5C46] font-bold text-xs rounded-xl border border-emerald-200 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <span>Ajukan Kendala Presensi</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsRejectionModalOpen(false);
                        setIsCorrectionModalOpen(true);
                      }}
                      className="w-full min-h-11 py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-xl border border-slate-200 transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <SagaSparkAiIcon className="w-4 h-4 shrink-0" />
                      <span>Ajukan Koreksi Absen Manual</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* Manual QR Code Input Modal */}
      <ManualQRCodeModal
        isOpen={isManualModalOpen}
        onClose={() => {
          setIsManualModalOpen(false);
          startCameraScanner();
        }}
        onSubmitCode={(code) => {
          handleScanSuccess(code);
        }}
      />

      {/* Guru Correction Request Modal for AI Auto-Correction */}
      <GuruCorrectionRequestModal
        isOpen={isCorrectionModalOpen}
        onClose={() => setIsCorrectionModalOpen(false)}
        onSuccess={() => {
          onClose();
        }}
      />

      {/* Guru Daily Mood Check-in Modal */}
      <MoodCheckinModal
        isOpen={isMoodModalOpen}
        onClose={() => {
          setIsMoodModalOpen(false);
          if (scanResult) onSuccess(scanResult);
          onClose();
        }}
        onSaved={() => {
          setIsMoodModalOpen(false);
          if (scanResult) onSuccess(scanResult);
          onClose();
        }}
      />

      {/* Anonymous Teacher Complaint & Feedback Modal */}
      <AnonymousComplaintModal
        isOpen={isComplaintModalOpen}
        onClose={() => {
          setIsComplaintModalOpen(false);
          if (scanResult) onSuccess(scanResult);
          onClose();
        }}
        onSuccess={() => {
          setIsComplaintModalOpen(false);
          if (scanResult) onSuccess(scanResult);
          onClose();
        }}
      />

      {/* Modern High-Tech Radar Location Verification Modal */}
      <RadarLocationVerificationModal
        isOpen={isRadarModalOpen}
        onLockGreen={handleRadarLockGreen}
        onComplete={handleRadarComplete}
        latitude={gpsCoords?.latitude}
        longitude={gpsCoords?.longitude}
        accuracy={gpsCoords?.accuracy}
        distanceMeters={gpsCoords?.distanceMeters}
        allowedRadiusMeters={allowedRadius}
        teacherName={pendingSuccessDataRef.current?.teacherName}
        action={pendingSuccessDataRef.current?.returnedAction === 'CHECK_OUT' ? 'CHECK_OUT' : 'CHECK_IN'}
      />
    </>
  );
};

