import { CONSTANTS } from '../config/constants';
import { getErrorDefinition } from '../config/error-codes';
import type { ErrorDefinition } from '../config/error-codes';
import {
  calculateCompensatedDistance,
  calculateDistanceMeters,
  evaluateCoordinateJump,
  evaluatePositionFreshness,
  getBiometricAllowedRadius,
  getEffectiveAllowedRadius,
  sanitizeSchoolCoordinates,
  selectBestGpsSample,
  shouldReplaceWithBetterFix,
} from '../utils/geofence.utils';
import { ProviderFactory } from '../providers/provider-factory';
import { logger } from '../utils/logger.utils';

export type GPSAttendanceMode = 'QR_SCAN' | 'BIOMETRIC' | 'DEFAULT';

export interface GPSCoordinates {
  latitude: number;
  longitude: number;
  accuracy: number;
  distanceMeters: number;
  rawDistanceMeters?: number;
  compensationMeters?: number;
  isMock?: boolean;
  mockReason?: string;
  isSignalOutlier?: boolean;
  isApproximateLocation?: boolean;
  timestamp?: number;
  sampleCount?: number;
  rejectedOutliers?: number;
  staleFiltered?: number;
  speed?: number | null;
  altitude?: number | null;
  heading?: number | null;
}

export interface GPSValidationResult {
  isValid: boolean;
  coords?: GPSCoordinates;
  error?: ErrorDefinition;
}

export interface CachedGPSFix {
  coords: GPSCoordinates;
  timestamp: number;
}

export interface GeolocationLike {
  getCurrentPosition: (
    success: PositionCallback,
    error?: PositionErrorCallback | null,
    options?: PositionOptions
  ) => void;
  watchPosition: (
    success: PositionCallback,
    error?: PositionErrorCallback | null,
    options?: PositionOptions
  ) => number;
  clearWatch: (watchId: number) => void;
}

export interface GetGPSPositionOptions {
  mode?: GPSAttendanceMode;
  maxCompensationMeters?: number;
  maxAgeMs?: number;
  minSamples?: number;
  maxSamples?: number;
  sampleWindowMs?: number;
  sampleIntervalMs?: number;
  hardTimeoutMs?: number;
  forceFresh?: boolean;
  enableIndoorFallback?: boolean;
  geolocationProvider?: GeolocationLike;
  nowFn?: () => number;
}

export interface LivePositionMeta {
  rejectedOutliers: number;
  staleFiltered: number;
  consecutiveCoarseCount: number;
  isApproximateLocation: boolean;
}

export interface LivePositionListenerOptions {
  mode?: GPSAttendanceMode;
  maxCompensationMeters?: number;
  maxAgeMs?: number;
  geolocationProvider?: GeolocationLike;
  onUpdate: (coords: GPSCoordinates, meta: LivePositionMeta) => void;
  onSignalAlert?: (alert: { type: 'COARSE_APPROXIMATE' | 'MOCK_DETECTED'; accuracy: number; error?: ErrorDefinition }) => void;
  onError?: (err: ErrorDefinition | string) => void;
}

interface TimestampSkewTracker {
  clockSkewOffsetMs: number;
  consecutiveStaleHits: number;
  lastStalePosTimestamp: number;
  lastStaleReceivedAt: number;
  lastStaleCoordsKey: string;
}

export class GPSService {
  private static cachedFix: CachedGPSFix | null = null;
  private static watchId: number | null = null;
  private static watchHasError = false;
  private static watchIndoorFallbackMode = false;
  private static lastWatchErrorCode: number | null = null;
  private static backgroundWarmUpActive = false;
  private static pausedByVisibility = false;
  private static visibilityListenerAttached = false;
  private static activeWatchProvider: GeolocationLike | null = null;
  private static liveSubscribers = new Set<LivePositionListenerOptions>();
  private static recentWatchPool: Array<GPSCoordinates & { timestamp: number }> = [];
  private static consecutiveCoarseCount = 0;
  private static totalRejectedOutliers = 0;
  private static totalStaleFiltered = 0;
  private static pendingSingleHighJump: { coords: GPSCoordinates; timestamp: number; baselineCount: number; jumpMeters: number } | null = null;
  private static globalSkewTracker: TimestampSkewTracker = {
    clockSkewOffsetMs: 0,
    consecutiveStaleHits: 0,
    lastStalePosTimestamp: 0,
    lastStaleReceivedAt: 0,
    lastStaleCoordsKey: '',
  };

  /**
   * Resets internal cache and watch tracking state (used in isolated unit tests).
   */
  public static resetStateForTesting(): void {
    this.liveSubscribers.clear();
    this.backgroundWarmUpActive = false;
    this.pausedByVisibility = false;
    if (this.visibilityListenerAttached && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      this.visibilityListenerAttached = false;
    }
    if (this.watchId !== null && this.activeWatchProvider) {
      try {
        this.activeWatchProvider.clearWatch(this.watchId);
      } catch {
        // ignore cleanup errors in test env
      }
    }
    this.watchId = null;
    this.watchHasError = false;
    this.watchIndoorFallbackMode = false;
    this.lastWatchErrorCode = null;
    this.activeWatchProvider = null;
    this.cachedFix = null;
    this.recentWatchPool = [];
    this.consecutiveCoarseCount = 0;
    this.totalRejectedOutliers = 0;
    this.totalStaleFiltered = 0;
    this.pendingSingleHighJump = null;
    this.globalSkewTracker = {
      clockSkewOffsetMs: 0,
      consecutiveStaleHits: 0,
      lastStalePosTimestamp: 0,
      lastStaleReceivedAt: 0,
      lastStaleCoordsKey: '',
    };
  }

  public static resolveCompensationLimit(
    mode: GPSAttendanceMode = 'DEFAULT',
    explicitLimit?: number
  ): number {
    if (typeof explicitLimit === 'number' && Number.isFinite(explicitLimit)) {
      return Math.max(0, Math.round(explicitLimit));
    }
    if (mode === 'QR_SCAN') {
      return CONSTANTS.DEFAULTS.GPS_QR_MAX_COMPENSATION_METERS || 35;
    }
    return CONSTANTS.DEFAULTS.GPS_BIOMETRIC_MAX_COMPENSATION_METERS || 25;
  }

  private static createFreshTracker(): TimestampSkewTracker {
    return {
      clockSkewOffsetMs: 0,
      consecutiveStaleHits: 0,
      lastStalePosTimestamp: 0,
      lastStaleReceivedAt: 0,
      lastStaleCoordsKey: '',
    };
  }

  /**
   * Evaluates timestamp freshness while guarding against Android device clock skew.
   * When multiple live callbacks arrive with consistently advancing `position.timestamp`,
   * auto-calibrates the skew offset instead of locking out teachers whose phone clock differs.
   * Identical frozen `(timestamp, lat, lng)` values remain rejected as stale OS cache.
   */
  private static checkFreshnessWithClockSkew(
    position: GeolocationPosition,
    receivedAtMs: number,
    maxAgeMs: number,
    tracker: TimestampSkewTracker
  ): { isStale: boolean; effectiveTimestamp: number; skewCalibrated: boolean } {
    const posTs = typeof position.timestamp === 'number' ? position.timestamp : undefined;
    const coordsKey = `${position.coords.latitude.toFixed(6)},${position.coords.longitude.toFixed(6)}`;
    const evalResult = evaluatePositionFreshness(posTs, receivedAtMs, maxAgeMs, tracker.clockSkewOffsetMs);

    if (!evalResult.isStale) {
      if (evalResult.anomaly === 'DEVICE_CLOCK_BEHIND' && typeof evalResult.suggestedClockSkewMs === 'number') {
        tracker.clockSkewOffsetMs = evalResult.suggestedClockSkewMs;
      }
      tracker.consecutiveStaleHits = 0;
      return {
        isStale: false,
        effectiveTimestamp: receivedAtMs,
        skewCalibrated: tracker.clockSkewOffsetMs !== 0,
      };
    }

    // Check if phone clock is ahead of GPS satellite time (advancing timestamps across live callbacks)
    if (typeof posTs === 'number' && tracker.lastStalePosTimestamp > 0) {
      const posDelta = posTs - tracker.lastStalePosTimestamp;
      const wallDelta = receivedAtMs - tracker.lastStaleReceivedAt;
      const isFrozenOsCache = posDelta === 0 && coordsKey === tracker.lastStaleCoordsKey;

      if (!isFrozenOsCache && posDelta > 0 && Math.abs(posDelta - wallDelta) <= 5000) {
        tracker.clockSkewOffsetMs = posTs - receivedAtMs;
        tracker.consecutiveStaleHits = 0;
        logger.info('GPSService', 'Calibrated device-vs-satellite clock skew (ms):', tracker.clockSkewOffsetMs);
        return {
          isStale: false,
          effectiveTimestamp: receivedAtMs,
          skewCalibrated: true,
        };
      }
    }

    tracker.consecutiveStaleHits += 1;
    tracker.lastStalePosTimestamp = posTs || 0;
    tracker.lastStaleReceivedAt = receivedAtMs;
    tracker.lastStaleCoordsKey = coordsKey;

    return {
      isStale: true,
      effectiveTimestamp: posTs || receivedAtMs,
      skewCalibrated: false,
    };
  }

  private static updateCachedFixIfBetter(
    candidate: GPSCoordinates,
    maxAgeMs: number,
    nowMs: number
  ): void {
    const currentSnapshot = this.cachedFix
      ? { accuracy: this.cachedFix.coords.accuracy, timestamp: this.cachedFix.timestamp }
      : null;
    if (shouldReplaceWithBetterFix(currentSnapshot, candidate, maxAgeMs, nowMs)) {
      this.cachedFix = { coords: candidate, timestamp: nowMs };
    }
  }

  private static buildCoordsFromPosition(
    position: GeolocationPosition,
    schoolLat: number,
    schoolLng: number,
    maxCompensationMeters: number,
    previousHighAccFix?: CachedGPSFix | null,
    timestampMs: number = Date.now()
  ): GPSCoordinates {
    const mockCheck = GPSService.detectMockLocation(position, previousHighAccFix);
    const lat = position.coords.latitude;
    const lng = position.coords.longitude;
    const accuracy = typeof position.coords.accuracy === 'number' && Number.isFinite(position.coords.accuracy)
      ? position.coords.accuracy
      : 0;

    const rawDistance = calculateDistanceMeters(lat, lng, schoolLat, schoolLng);
    const comp = calculateCompensatedDistance(rawDistance, accuracy, maxCompensationMeters);

    return {
      latitude: lat,
      longitude: lng,
      accuracy,
      distanceMeters: comp.effectiveDistanceMeters,
      rawDistanceMeters: comp.rawDistanceMeters,
      compensationMeters: comp.compensationMeters,
      isMock: mockCheck.isMock,
      mockReason: mockCheck.reason,
      isSignalOutlier: mockCheck.isSignalOutlier,
      timestamp: timestampMs,
      speed: position.coords.speed,
      altitude: position.coords.altitude,
      heading: position.coords.heading,
    };
  }

  /**
   * Evaluates if a given position fix exhibits signs of mock location / spoofing.
   * Separates coarse BTS signal jumps (accuracy > 50m -> signal outlier, not Fake GPS)
   * from high-precision spoofing / native mock flags (GPS_003).
   */
  public static detectMockLocation(
    position: GeolocationPosition,
    previousFix?: CachedGPSFix | null
  ): { isMock: boolean; isSignalOutlier?: boolean; reason?: string } {
    const coords = position.coords;
    const rawPosition = position as unknown as Record<string, unknown>;
    const rawCoords = coords as unknown as Record<string, unknown>;

    // 1. Direct Web Geolocation API Mock Flag (Android Webview / Chrome Mock Providers)
    if (rawPosition.isMock === true || rawCoords.mocked === true || rawCoords.isMock === true) {
      return { isMock: true, reason: 'NATIVE_MOCK_FLAG_DETECTED' };
    }

    // 2. DevTools Geolocation Override & Synthetic Constant Spoofer Check
    if (coords.latitude === 0 && coords.longitude === 0) {
      return { isMock: true, reason: 'NULL_ISLAND_COORDINATES' };
    }

    if (coords.accuracy === 0) {
      return { isMock: true, reason: 'ZERO_ACCURACY_SYNTHETIC_FIX' };
    }

    if (Number.isInteger(coords.latitude) && Number.isInteger(coords.longitude) && coords.latitude !== 0) {
      return { isMock: true, reason: 'EXACT_INTEGER_COORDINATES' };
    }

    // 3. Telemetry Jump Check
    if (previousFix && previousFix.coords) {
      const timeDeltaSec = (Date.now() - previousFix.timestamp) / 1000;
      if (timeDeltaSec > 0.1 && timeDeltaSec < 60) {
        const distanceMoved = calculateDistanceMeters(
          coords.latitude,
          coords.longitude,
          previousFix.coords.latitude,
          previousFix.coords.longitude
        );
        const speedKmh = (distanceMoved / timeDeltaSec) * 3.6;
        const speedMps = distanceMoved / timeDeltaSec;
        const maxSpeedKmh = CONSTANTS.DEFAULTS.GPS_MOCK_SUSPICIOUS_SPEED_KMH || 150;
        const accuracy = typeof coords.accuracy === 'number' ? coords.accuracy : 0;

        if ((speedKmh > maxSpeedKmh || speedMps > CONSTANTS.DEFAULTS.GPS_OUTLIER_SPEED_MPS) && distanceMoved > 80) {
          // Coarse BTS/Cell bounce (> 50m) is discarded as outlier rather than flagged as Fake GPS
          if (accuracy > (CONSTANTS.DEFAULTS.GPS_MAX_ALLOWED_ACCURACY_METERS || 50)) {
            logger.warn('GPSService', `Discarded coarse BTS jump (${Math.round(distanceMoved)}m, accuracy=${accuracy}m)`);
            return { isMock: false, isSignalOutlier: true, reason: 'COARSE_SIGNAL_JUMP' };
          }

          logger.warn('GPSService', `Suspicious speed jump detected: ${speedKmh.toFixed(1)} km/h over ${timeDeltaSec.toFixed(1)}s`);
          return { isMock: true, reason: `IMPOSSIBLE_SPEED_JUMP_${Math.round(speedKmh)}KMH` };
        }
      }
    }

    return { isMock: false };
  }

  private static recomputeCoordsForTarget(
    coords: GPSCoordinates,
    schoolLat: number,
    schoolLng: number,
    bMax: number
  ): GPSCoordinates {
    const rawDistanceMeters = calculateDistanceMeters(coords.latitude, coords.longitude, schoolLat, schoolLng);
    const comp = calculateCompensatedDistance(rawDistanceMeters, coords.accuracy, bMax);
    return {
      ...coords,
      rawDistanceMeters: comp.rawDistanceMeters,
      compensationMeters: comp.compensationMeters,
      distanceMeters: comp.effectiveDistanceMeters,
    };
  }

  private static handleVisibilityChange = (): void => {
    if (typeof document === 'undefined') return;
    if (document.visibilityState === 'hidden') {
      if (this.backgroundWarmUpActive && this.liveSubscribers.size === 0 && this.watchId !== null) {
        this.pausedByVisibility = true;
        this.stopSharedWatcher();
      }
      return;
    }
    if (document.visibilityState === 'visible' && this.backgroundWarmUpActive && this.pausedByVisibility) {
      this.pausedByVisibility = false;
      this.ensureSharedWatcherRunning();
    }
  };

  private static ensureSharedWatcherRunning(geoProvider?: GeolocationLike): void {
    const geo = geoProvider ?? (typeof navigator !== 'undefined' ? navigator.geolocation : undefined);
    if (!geo) return;
    if (this.watchId !== null) {
      if (!this.watchHasError) return;
      this.stopSharedWatcher();
    }

    this.activeWatchProvider = geo;
    this.watchHasError = false;
    this.lastWatchErrorCode = null;

    try {
      this.watchId = geo.watchPosition(
        (position) => {
          const nowMs = Date.now();
          const maxAge = CONSTANTS.DEFAULTS.GPS_SAMPLE_MAX_AGE_MS || 10000;
          const freshCheck = this.checkFreshnessWithClockSkew(position, nowMs, maxAge, this.globalSkewTracker);
          if (freshCheck.isStale) {
            this.totalStaleFiltered += 1;
            logger.info('GPSService', 'Skipped stale watchPosition sample (OS cache)');
            return;
          }

          this.recentWatchPool = this.recentWatchPool.filter((item) => nowMs - item.timestamp <= maxAge);
          const settings = this.getGeofenceSettings();

          const baselineForJump =
            this.recentWatchPool.length > 0
              ? {
                  coords: this.recentWatchPool[this.recentWatchPool.length - 1],
                  timestamp: this.recentWatchPool[this.recentWatchPool.length - 1].timestamp,
                }
              : this.cachedFix;

          const newCoords = this.buildCoordsFromPosition(
            position,
            settings.lat,
            settings.lng,
            this.resolveCompensationLimit('DEFAULT'),
            baselineForJump && (baselineForJump.coords.accuracy ?? 999) <= 35 ? baselineForJump : null,
            nowMs
          );

          // 1. Native/synthetic mock check -> notify subscribers immediately
          if (newCoords.isMock && newCoords.mockReason && !newCoords.mockReason.startsWith('IMPOSSIBLE_SPEED_JUMP')) {
            this.notifyLiveWatchSubscribers(newCoords, { type: 'MOCK_DETECTED', accuracy: newCoords.accuracy, error: getErrorDefinition('GPS_003') });
            return;
          }

          // 2. Physical speed jump check (> 50 m/s in < 2s)
          if (baselineForJump && baselineForJump.coords) {
            const jumpEval = evaluateCoordinateJump(
              {
                latitude: newCoords.latitude,
                longitude: newCoords.longitude,
                accuracy: newCoords.accuracy,
                timestamp: nowMs,
              },
              {
                latitude: baselineForJump.coords.latitude,
                longitude: baselineForJump.coords.longitude,
                accuracy: baselineForJump.coords.accuracy,
                timestamp: baselineForJump.timestamp,
              },
              {
                maxOutlierSpeedMps: CONSTANTS.DEFAULTS.GPS_OUTLIER_SPEED_MPS || 50,
                windowMs: CONSTANTS.DEFAULTS.GPS_OUTLIER_WINDOW_MS || 2000,
                coarseAccuracyThreshold: CONSTANTS.DEFAULTS.GPS_MAX_ALLOWED_ACCURACY_METERS || 50,
              }
            );

            if (jumpEval.isJump || newCoords.isSignalOutlier) {
              const highAccSpoofLimit = CONSTANTS.DEFAULTS.GPS_HIGH_ACCURACY_SPOOF_THRESHOLD_METERS || 35;
              const isHighAccPair = newCoords.accuracy <= highAccSpoofLimit && baselineForJump.coords.accuracy <= highAccSpoofLimit;

              if (jumpEval.isCoarseJump || newCoords.isSignalOutlier || !isHighAccPair) {
                this.totalRejectedOutliers += 1;
                logger.warn('GPSService', 'Rejected noisy BTS jump from watcher pool:', {
                  jumpMeters: jumpEval.jumpMeters,
                  accuracy: newCoords.accuracy,
                });
                return;
              }

              // First high-accuracy spike -> hold transiently instead of immediate GPS_003
              const baselineCount = this.recentWatchPool.length > 0 ? this.recentWatchPool.length : this.cachedFix ? 1 : 0;
              if (!this.pendingSingleHighJump) {
                this.pendingSingleHighJump = {
                  coords: newCoords,
                  timestamp: nowMs,
                  baselineCount,
                  jumpMeters: jumpEval.jumpMeters,
                };
                this.totalRejectedOutliers += 1;
                return;
              }

              // Cold-start transition guard: if baseline only had 1 initial reading and a modest (<2km) jump
              // settles consistently (<=40m) on the next GNSS tick, treat step 1 as pre-lock offset rather than spoof.
              const distToPending = calculateDistanceMeters(
                newCoords.latitude,
                newCoords.longitude,
                this.pendingSingleHighJump.coords.latitude,
                this.pendingSingleHighJump.coords.longitude
              );
              if (
                this.pendingSingleHighJump.baselineCount <= 1 &&
                this.pendingSingleHighJump.jumpMeters <= 2000 &&
                distToPending <= 40
              ) {
                this.recentWatchPool = [
                  { ...this.pendingSingleHighJump.coords, timestamp: this.pendingSingleHighJump.timestamp },
                  { ...newCoords, timestamp: nowMs },
                ];
                this.cachedFix = { coords: newCoords, timestamp: nowMs };
                this.pendingSingleHighJump = null;
                this.notifyLiveWatchSubscribers(newCoords);
                return;
              }

              // Second consistent high-accuracy jump -> confirm Fake GPS GPS_003
              const confirmedMock: GPSCoordinates = {
                ...newCoords,
                isMock: true,
                mockReason: 'SUSTAINED_HIGH_ACCURACY_JUMP',
              };
              this.pendingSingleHighJump = null;
              this.notifyLiveWatchSubscribers(confirmedMock, {
                type: 'MOCK_DETECTED',
                accuracy: newCoords.accuracy,
                error: getErrorDefinition('GPS_003'),
              });
              return;
            }
          }

          this.pendingSingleHighJump = null;

          // 3. Track consecutive Android "Lokasi Perkiraan" (> approxThreshold)
          // Never raise COARSE_APPROXIMATE on a single cold initial Wi-Fi/cell ping while GNSS locks.
          const approxThreshold = CONSTANTS.DEFAULTS.GPS_APPROXIMATE_ACCURACY_THRESHOLD_METERS || 250;
          if (newCoords.accuracy > approxThreshold) {
            this.consecutiveCoarseCount += 1;
          } else {
            this.consecutiveCoarseCount = 0;
          }

          const isDramaticallyCoarse = newCoords.accuracy >= 800;
          const isApprox =
            newCoords.accuracy > approxThreshold &&
            (this.consecutiveCoarseCount >= 2 || isDramaticallyCoarse);
          const enriched: GPSCoordinates = {
            ...newCoords,
            isApproximateLocation: isApprox,
            rejectedOutliers: this.totalRejectedOutliers,
            staleFiltered: this.totalStaleFiltered,
          };

          // Maintain rolling fresh watch pool (up to 6 entries within maxAgeMs)
          this.recentWatchPool = [
            ...this.recentWatchPool.filter((item) => nowMs - item.timestamp <= maxAge),
            { ...enriched, timestamp: nowMs },
          ].slice(-6);

          // If a crisp accurate GNSS fix arrives while cachedFix held a coarse reading, replace cleanly
          if (
            this.cachedFix &&
            (this.cachedFix.coords.isApproximateLocation || this.cachedFix.coords.accuracy > approxThreshold) &&
            enriched.accuracy <= approxThreshold
          ) {
            this.cachedFix = { coords: enriched, timestamp: nowMs };
          } else {
            // Update cachedFix ONLY if it improves accuracy or previous fix expired (Safeguard #3)
            this.updateCachedFixIfBetter(enriched, maxAge, nowMs);
          }

          this.notifyLiveWatchSubscribers(
            enriched,
            isApprox
              ? { type: 'COARSE_APPROXIMATE', accuracy: enriched.accuracy, error: getErrorDefinition('GPS_005') }
              : undefined
          );
        },
        (err) => {
          const code = typeof err?.code === 'number' ? err.code : null;
          logger.warn('GPSService', 'GPS watchPosition error:', { message: err.message, code, fallback: this.watchIndoorFallbackMode });
          if ((code === 2 || code === 3) && !this.watchIndoorFallbackMode) {
            // Indoor GNSS stalled/timed out: fall back automatically to network/AGPS watch
            this.watchIndoorFallbackMode = true;
            this.watchHasError = true;
            this.ensureSharedWatcherRunning(geo);
            return;
          }
          this.watchHasError = true;
          this.lastWatchErrorCode = code;
          this.liveSubscribers.forEach((sub) =>
            sub.onError?.(code === 1 ? getErrorDefinition('GPS_001') : err.message)
          );
        },
        {
          enableHighAccuracy: !this.watchIndoorFallbackMode,
          maximumAge: this.watchIndoorFallbackMode ? 20000 : 15000,
          timeout: CONSTANTS.DEFAULTS.GPS_HARD_TIMEOUT_MS || 10000,
        }
      );
    } catch (e) {
      logger.warn('GPSService', 'Failed to start watchPosition:', e);
    }
  }

  private static notifyLiveWatchSubscribers(
    coords: GPSCoordinates,
    alert?: { type: 'COARSE_APPROXIMATE' | 'MOCK_DETECTED'; accuracy: number; error?: ErrorDefinition }
  ): void {
    const approxThreshold = CONSTANTS.DEFAULTS.GPS_APPROXIMATE_ACCURACY_THRESHOLD_METERS || 250;
    const isCurrentCoarseOnly =
      this.consecutiveCoarseCount >= 2 && coords.accuracy > approxThreshold;
    const meta: LivePositionMeta = {
      rejectedOutliers: this.totalRejectedOutliers,
      staleFiltered: this.totalStaleFiltered,
      consecutiveCoarseCount: this.consecutiveCoarseCount,
      isApproximateLocation: Boolean(coords.isApproximateLocation) || isCurrentCoarseOnly,
    };

    const settings = this.getGeofenceSettings();
    this.liveSubscribers.forEach((sub) => {
      const bMax = this.resolveCompensationLimit(sub.mode, sub.maxCompensationMeters);
      const rawDist = calculateDistanceMeters(coords.latitude, coords.longitude, settings.lat, settings.lng);
      const comp = calculateCompensatedDistance(rawDist, coords.accuracy, bMax);
      sub.onUpdate(
        {
          ...coords,
          rawDistanceMeters: comp.rawDistanceMeters,
          compensationMeters: comp.compensationMeters,
          distanceMeters: comp.effectiveDistanceMeters,
        },
        meta
      );
      if (alert) {
        sub.onSignalAlert?.(alert);
      }
    });
  }

  /**
   * Pre-warms GPS watcher while a scan or biometric modal is open.
   * Always returns a cleanup function that stops watching when no consumers remain.
   */
  public static subscribeLivePosition(options: LivePositionListenerOptions): () => void {
    this.liveSubscribers.add(options);
    // Restart watcher if recovering from an error or lingering coarse streak (e.g. after toggling Precise ON)
    if (!options.geolocationProvider && (this.watchHasError || this.consecutiveCoarseCount > 0)) {
      this.consecutiveCoarseCount = 0;
      this.stopSharedWatcher();
    }
    this.ensureSharedWatcherRunning(options.geolocationProvider);

    return () => {
      this.liveSubscribers.delete(options);
      if (this.liveSubscribers.size === 0 && !this.backgroundWarmUpActive) {
        this.stopSharedWatcher();
      }
    };
  }

  private static stopSharedWatcher(): void {
    const geo =
      this.activeWatchProvider ??
      (typeof navigator !== 'undefined' && navigator.geolocation ? navigator.geolocation : null);
    if (geo && this.watchId !== null) {
      try {
        geo.clearWatch(this.watchId);
      } catch {
        // ignore
      }
    }
    this.watchId = null;
    this.watchHasError = false;
    this.watchIndoorFallbackMode = false;
    this.lastWatchErrorCode = null;
    this.activeWatchProvider = null;
  }

  /**
   * Starts background GPS position warming up via watchPosition.
   * Called when App/Dashboard is opened to pre-heat coordinates in background.
   */
  public static startBackgroundWarmUp(): void {
    this.backgroundWarmUpActive = true;
    this.pausedByVisibility = false;
    if (typeof document !== 'undefined' && !this.visibilityListenerAttached) {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
      this.visibilityListenerAttached = true;
    }
    this.ensureSharedWatcherRunning();
  }

  /**
   * Stops background GPS warm-up watcher when no modal subscribers are active.
   */
  public static stopBackgroundWarmUp(): void {
    this.backgroundWarmUpActive = false;
    this.pausedByVisibility = false;
    if (this.liveSubscribers.size === 0) {
      this.stopSharedWatcher();
    }
  }

  /**
   * Returns warm cached GPS fix if age <= maxAgeMs and accuracy <= maxAccuracyMeters.
   */
  public static getWarmCachedFix(
    maxAgeMs = CONSTANTS.DEFAULTS.GPS_CACHE_MAX_AGE_MS,
    maxAccuracyMeters = CONSTANTS.DEFAULTS.GPS_CACHE_MIN_ACCURACY_METERS,
    mode: GPSAttendanceMode = 'DEFAULT'
  ): GPSCoordinates | null {
    if (!this.cachedFix) return null;
    const age = Date.now() - this.cachedFix.timestamp;
    if (age <= maxAgeMs && this.cachedFix.coords.accuracy <= maxAccuracyMeters && !this.cachedFix.coords.isMock) {
      const settings = this.getGeofenceSettings();
      const recomputed = this.recomputeCoordsForTarget(
        this.cachedFix.coords,
        settings.lat,
        settings.lng,
        this.resolveCompensationLimit(mode)
      );
      logger.info(
        'GPSService',
        `Using warm cached GPS fix (age: ${age}ms <= ${maxAgeMs}ms, accuracy: ${this.cachedFix.coords.accuracy}m <= ${maxAccuracyMeters}m):`,
        recomputed
      );
      return recomputed;
    }
    return null;
  }

  /**
   * Returns latest cached GPS coordinates regardless of age
   */
  public static getLatestCoords(): GPSCoordinates | null {
    return this.cachedFix ? this.cachedFix.coords : null;
  }

  /**
   * Helper method to report current GPS Health Status for Dashboard pre-scan UI indicator (0 emoji)
   */
  public static getGPSHealthStatus(): { status: 'READY' | 'REFINING' | 'OFF' | 'INVALID'; text: string; accuracy?: number } {
    if (this.watchHasError && (!this.cachedFix || Date.now() - this.cachedFix.timestamp > 30000)) {
      return {
        status: 'OFF',
        text: this.lastWatchErrorCode === 1 ? 'Izin Lokasi Ditolak' : 'Sinyal GPS Mati / Terblokir',
      };
    }
    if (!this.cachedFix) {
      return { status: 'REFINING', text: 'Mengukur lokasi GPS...' };
    }
    if (this.cachedFix.coords.isMock) {
      return { status: 'INVALID', text: 'Fake GPS Terdeteksi!' };
    }
    const age = Date.now() - this.cachedFix.timestamp;
    if (age <= 30000) {
      const acc = Math.round(this.cachedFix.coords.accuracy);
      const maxAcc = CONSTANTS.DEFAULTS.GPS_MAX_ALLOWED_ACCURACY_METERS || 50;
      const approxThreshold = CONSTANTS.DEFAULTS.GPS_APPROXIMATE_ACCURACY_THRESHOLD_METERS || 250;
      if (acc <= CONSTANTS.DEFAULTS.GPS_CACHE_MIN_ACCURACY_METERS) {
        return { status: 'READY', text: `GPS Siap (${acc}m)`, accuracy: acc };
      } else if (acc <= maxAcc) {
        return { status: 'READY', text: `Sinyal Cukup (${acc}m)`, accuracy: acc };
      } else if (acc > approxThreshold) {
        return { status: 'REFINING', text: `Lokasi Perkiraan (${acc}m) - Aktifkan Lokasi Akurat`, accuracy: acc };
      }
      return { status: 'REFINING', text: `Akurasi Lemah (${acc}m > ${maxAcc}m)...`, accuracy: acc };
    }
    return { status: 'REFINING', text: 'Memperbarui GPS...' };
  }

  /**
   * Reads configured geofence settings from localStorage or fallback defaults
   */
  public static getGeofenceSettings(): { lat: number; lng: number; radius: number } {
    try {
      if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
        const saved = localStorage.getItem('smart_absensi_system_settings');
        if (saved) {
          const parsed = JSON.parse(saved);
          const sanitized = sanitizeSchoolCoordinates(parsed.geofence_lat, parsed.geofence_lng);
          const rawRadius = parseInt(parsed.geofence_radius, 10);
          const radius =
            !isNaN(rawRadius) && rawRadius > 0
              ? Math.max(10, Math.min(2000, rawRadius))
              : CONSTANTS.DEFAULTS.GEOFENCE_RADIUS_METERS;

          return {
            lat: sanitized.lat,
            lng: sanitized.lng,
            radius,
          };
        }
      }
    } catch {
      // Ignore non-browser or storage parse errors
    }
    return {
      lat: CONSTANTS.DEFAULTS.GEOFENCE_LAT,
      lng: CONSTANTS.DEFAULTS.GEOFENCE_LNG,
      radius: CONSTANTS.DEFAULTS.GEOFENCE_RADIUS_METERS,
    };
  }

  /**
   * Syncs geofence settings from provider L1 cache (15m TTL by default to protect Supabase egress)
   * and caches to localStorage. Pass forceRefresh=true only for explicit admin save/manual refresh.
   */
  public static async syncGeofenceSettings(forceRefresh = false): Promise<{ lat: number; lng: number; radius: number }> {
    try {
      const provider = ProviderFactory.getProvider();
      const settings = await provider.getSettings(forceRefresh);
      if (settings && typeof localStorage !== 'undefined' && localStorage && typeof localStorage.setItem === 'function') {
        const existing = localStorage.getItem('smart_absensi_system_settings');
        const parsed = existing ? JSON.parse(existing) : {};
        const sanitized = sanitizeSchoolCoordinates(settings.geofence_lat, settings.geofence_lng);
        const boundedRadius =
          typeof settings.geofence_radius === 'number' && !isNaN(settings.geofence_radius) && settings.geofence_radius > 0
            ? Math.max(10, Math.min(2000, Math.round(settings.geofence_radius)))
            : CONSTANTS.DEFAULTS.GEOFENCE_RADIUS_METERS;
        const updated = {
          ...parsed,
          ...settings,
          geofence_lat: sanitized.lat,
          geofence_lng: sanitized.lng,
          geofence_radius: boundedRadius,
        };
        localStorage.setItem('smart_absensi_system_settings', JSON.stringify(updated));

        if (this.cachedFix) {
          this.cachedFix.coords = this.recomputeCoordsForTarget(
            this.cachedFix.coords,
            sanitized.lat,
            sanitized.lng,
            this.resolveCompensationLimit('DEFAULT')
          );
        }
      }
    } catch (e) {
      logger.warn('GPSService', 'Failed to sync geofence settings from provider:', e);
    }
    return this.getGeofenceSettings();
  }

  private static resolveGeoErrorCode(err: unknown): number | null {
    if (!err || typeof err !== 'object') return null;
    if ('code' in err && typeof (err as { code?: unknown }).code === 'number') {
      return (err as { code: number }).code;
    }
    if (err instanceof Error && err.message.toLowerCase().includes('timeout')) {
      return 3;
    }
    return null;
  }

  /**
   * Captures a single position sample bounded by a hard timeout.
   * Allows a short warm cache (15s primary / 20s indoor fallback) so locked OS fixes return fast.
   */
  private static takeSingleRawPosition(
    geo: GeolocationLike,
    timeoutMs: number,
    options?: { enableHighAccuracy?: boolean; maximumAgeMs?: number }
  ): Promise<GeolocationPosition> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          const timeoutErr = new Error('GPS single sample timeout') as Error & { code?: number };
          timeoutErr.code = 3;
          reject(timeoutErr);
        }
      }, timeoutMs);

      geo.getCurrentPosition(
        (pos) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve(pos);
          }
        },
        (err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            reject(err);
          }
        },
        {
          enableHighAccuracy: options?.enableHighAccuracy ?? true,
          timeout: timeoutMs,
          maximumAge: options?.maximumAgeMs ?? 15000,
        }
      );
    });
  }

  /**
   * Collects multi-sampled GPS fixes (3-5 samples) within a bounded window & hard timeout:
   * - Discards stale OS/BTS cache (> 10s, with clock-skew auto-calibration)
   * - Discards impossible BTS jumps (> 50 m/s in < 2s)
   * - Selects cluster median or best accuracy sample (never blind first fix)
   * - Supports injectable timing/geolocationProvider for fast deterministic tests
   */
  public static async getCurrentPosition(
    targetLat?: number,
    targetLng?: number,
    options?: GetGPSPositionOptions
  ): Promise<GPSCoordinates> {
    const mode = options?.mode ?? 'DEFAULT';
    const bMax = this.resolveCompensationLimit(mode, options?.maxCompensationMeters);
    const maxAgeMs = options?.maxAgeMs ?? (CONSTANTS.DEFAULTS.GPS_SAMPLE_MAX_AGE_MS || 10000);
    const minSamples = options?.minSamples ?? (CONSTANTS.DEFAULTS.GPS_MULTISAMPLE_MIN_COUNT || 3);
    const maxSamples = Math.max(minSamples, options?.maxSamples ?? (CONSTANTS.DEFAULTS.GPS_MULTISAMPLE_MAX_COUNT || 5));
    const sampleWindowMs = options?.sampleWindowMs ?? (CONSTANTS.DEFAULTS.GPS_MULTISAMPLE_WINDOW_MS || 4500);
    const sampleIntervalMs = options?.sampleIntervalMs ?? 550;
    const hardTimeoutMs = options?.hardTimeoutMs ?? (CONSTANTS.DEFAULTS.GPS_HARD_TIMEOUT_MS || 10000);
    const nowFn = options?.nowFn ?? (() => Date.now());
    const useGlobalWatchPool = !options?.geolocationProvider;
    const forceFresh = Boolean(options?.forceFresh);
    const approxThreshold = CONSTANTS.DEFAULTS.GPS_APPROXIMATE_ACCURACY_THRESHOLD_METERS || 250;
    const modeMaxAccuracy =
      mode === 'QR_SCAN'
        ? CONSTANTS.DEFAULTS.GPS_QR_MAX_ALLOWED_ACCURACY_METERS || 90
        : mode === 'BIOMETRIC'
        ? CONSTANTS.DEFAULTS.GPS_BIOMETRIC_MAX_ALLOWED_ACCURACY_METERS || 100
        : CONSTANTS.DEFAULTS.GPS_CACHE_MIN_ACCURACY_METERS;

    const settings = this.getGeofenceSettings();
    const schoolLat = targetLat !== undefined ? targetLat : settings.lat;
    const schoolLng = targetLng !== undefined ? targetLng : settings.lng;

    // 0. If caller explicitly requested a fresh GPS measurement (e.g., "Cek Ulang GPS" after enabling Precise),
    // clear stale coarse state and restart shared watchPosition so Android re-queries ACCESS_FINE_LOCATION.
    if (useGlobalWatchPool && forceFresh) {
      this.consecutiveCoarseCount = 0;
      this.recentWatchPool = this.recentWatchPool.filter((s) => s.accuracy <= modeMaxAccuracy && !s.isMock);
      if (this.cachedFix && (this.cachedFix.coords.isApproximateLocation || this.cachedFix.coords.accuracy > modeMaxAccuracy)) {
        this.cachedFix = null;
      }
      this.stopSharedWatcher();
      this.ensureSharedWatcherRunning();
    }

    // 1. Check warm multi-sample watch pool if already converged with >= 2 fresh consistent valid samples
    if (useGlobalWatchPool && !forceFresh) {
      const now = nowFn();
      const freshPool = this.recentWatchPool.filter((s) => now - s.timestamp <= maxAgeMs && !s.isMock);
      if (freshPool.length >= 2) {
        const bestFromPool = selectBestGpsSample(freshPool);
        if (bestFromPool && bestFromPool.accuracy <= modeMaxAccuracy) {
          const rawDist = calculateDistanceMeters(bestFromPool.latitude, bestFromPool.longitude, schoolLat, schoolLng);
          const comp = calculateCompensatedDistance(rawDist, bestFromPool.accuracy, bMax);
          return {
            ...bestFromPool,
            rawDistanceMeters: comp.rawDistanceMeters,
            compensationMeters: comp.compensationMeters,
            distanceMeters: comp.effectiveDistanceMeters,
            sampleCount: freshPool.length,
            rejectedOutliers: this.totalRejectedOutliers,
            staleFiltered: this.totalStaleFiltered,
            isApproximateLocation: bestFromPool.accuracy > approxThreshold,
          };
        }
      }
    }

    const geo: GeolocationLike | undefined =
      options?.geolocationProvider ?? (typeof navigator !== 'undefined' ? navigator.geolocation : undefined);

    if (!geo) {
      logger.error('GPSService', 'Geolocation API is not supported by browser');
      throw getErrorDefinition('GPS_001');
    }

    logger.info('GPSService', `Starting multi-sample GPS acquisition (min=${minSamples}, max=${maxSamples}, mode=${mode})...`);

    const tracker = useGlobalWatchPool ? this.globalSkewTracker : this.createFreshTracker();
    const validSamples: Array<GPSCoordinates & { timestamp: number }> = [];
    let rejectedOutliers = 0;
    let staleFiltered = 0;
    let confirmedMockCoords: GPSCoordinates | null = null;
    let pendingHighJump: { coords: GPSCoordinates; timestamp: number; baselineCount: number; jumpMeters: number } | null = null;
    let lastError: unknown = null;
    let lastErrorCode: number | null = null;
    let consecutiveStage1Failures = 0;

    if (useGlobalWatchPool) {
      // Ensure live watchPosition runs alongside one-shot sampling so GNSS hardware locks cleanly indoors
      this.ensureSharedWatcherRunning(geo);
    }

    const startTime = nowFn();
    const perSampleTimeoutMs = Math.max(50, Math.min(4500, Math.floor(hardTimeoutMs / 2)));

    // Helper for processing one raw position sample cleanly across Stage 1 & Stage 2
    const processRawSample = async (rawPos: GeolocationPosition, isLastAttempt: boolean): Promise<'ACCEPTED' | 'STALE' | 'OUTLIER' | 'MOCK'> => {
      const receivedAt = nowFn();
      const freshness = this.checkFreshnessWithClockSkew(rawPos, receivedAt, maxAgeMs, tracker);
      const baseline = validSamples.length > 0 ? validSamples[validSamples.length - 1] : null;
      const candidate = this.buildCoordsFromPosition(
        rawPos,
        schoolLat,
        schoolLng,
        bMax,
        baseline && baseline.accuracy <= 35 ? { coords: baseline, timestamp: baseline.timestamp } : null,
        receivedAt
      );

      if (candidate.isMock && candidate.mockReason && !candidate.mockReason.startsWith('IMPOSSIBLE_SPEED_JUMP')) {
        confirmedMockCoords = candidate;
        return 'MOCK';
      }

      if (freshness.isStale) {
        staleFiltered += 1;
        if (!isLastAttempt && sampleIntervalMs > 0) {
          await new Promise((r) => setTimeout(r, Math.min(sampleIntervalMs, Math.max(0, hardTimeoutMs - (nowFn() - startTime)))));
        }
        return 'STALE';
      }

      // Physical speed jump / BTS outlier check
      if (baseline) {
        const jump = evaluateCoordinateJump(
          { latitude: candidate.latitude, longitude: candidate.longitude, accuracy: candidate.accuracy, timestamp: receivedAt },
          { latitude: baseline.latitude, longitude: baseline.longitude, accuracy: baseline.accuracy, timestamp: baseline.timestamp },
          {
            maxOutlierSpeedMps: CONSTANTS.DEFAULTS.GPS_OUTLIER_SPEED_MPS || 50,
            windowMs: CONSTANTS.DEFAULTS.GPS_OUTLIER_WINDOW_MS || 2000,
            coarseAccuracyThreshold: CONSTANTS.DEFAULTS.GPS_MAX_ALLOWED_ACCURACY_METERS || 50,
          }
        );

        if (jump.isJump || candidate.isSignalOutlier) {
          const spoofThreshold = CONSTANTS.DEFAULTS.GPS_HIGH_ACCURACY_SPOOF_THRESHOLD_METERS || 35;
          const highAccPair = candidate.accuracy <= spoofThreshold && baseline.accuracy <= spoofThreshold;

          if (jump.isCoarseJump || candidate.isSignalOutlier || !highAccPair) {
            rejectedOutliers += 1;
            if (!isLastAttempt && sampleIntervalMs > 0) {
              await new Promise((r) => setTimeout(r, Math.min(sampleIntervalMs, Math.max(0, hardTimeoutMs - (nowFn() - startTime)))));
            }
            return 'OUTLIER';
          }

          if (!pendingHighJump) {
            pendingHighJump = {
              coords: candidate,
              timestamp: receivedAt,
              baselineCount: validSamples.length,
              jumpMeters: jump.jumpMeters,
            };
            rejectedOutliers += 1;
            if (!isLastAttempt && sampleIntervalMs > 0) {
              await new Promise((r) => setTimeout(r, Math.min(sampleIntervalMs, Math.max(0, hardTimeoutMs - (nowFn() - startTime)))));
            }
            return 'OUTLIER';
          }

          const distToPending = calculateDistanceMeters(
            candidate.latitude,
            candidate.longitude,
            pendingHighJump.coords.latitude,
            pendingHighJump.coords.longitude
          );
          if (
            pendingHighJump.baselineCount <= 1 &&
            pendingHighJump.jumpMeters <= 2000 &&
            distToPending <= 40
          ) {
            validSamples.splice(
              0,
              validSamples.length,
              { ...pendingHighJump.coords, timestamp: pendingHighJump.timestamp },
              { ...candidate, timestamp: receivedAt }
            );
            pendingHighJump = null;
            return 'ACCEPTED';
          }

          confirmedMockCoords = {
            ...candidate,
            isMock: true,
            mockReason: 'SUSTAINED_HIGH_ACCURACY_JUMP',
          };
          return 'MOCK';
        }
      }

      pendingHighJump = null;
      validSamples.push({ ...candidate, timestamp: receivedAt });
      return 'ACCEPTED';
    };

    // Stage 1: Primary High-Accuracy Acquisition (enableHighAccuracy: true, maximumAge: 15s)
    for (let i = 0; i < maxSamples; i++) {
      const elapsed = nowFn() - startTime;
      if (elapsed >= hardTimeoutMs) break;
      if (i >= minSamples && elapsed >= sampleWindowMs && validSamples.length > 0) break;

      try {
        const remainingBudget = Math.max(50, hardTimeoutMs - elapsed);
        const rawPos = await this.takeSingleRawPosition(geo, Math.min(perSampleTimeoutMs, remainingBudget), {
          enableHighAccuracy: true,
          maximumAgeMs: 15000,
        });
        consecutiveStage1Failures = 0;

        const outcome = await processRawSample(rawPos, i >= maxSamples - 1);
        if (outcome === 'MOCK' || confirmedMockCoords) break;
        if (outcome !== 'ACCEPTED') continue;

        const preciseCount = validSamples.filter((s) => s.accuracy <= 25).length;
        if (preciseCount >= 2 && validSamples.length >= Math.min(minSamples, 3)) {
          break;
        }

        if (useGlobalWatchPool) {
          const freshLiveAccurate = this.recentWatchPool.filter(
            (s) => s.timestamp >= startTime && !s.isMock && s.accuracy <= modeMaxAccuracy
          );
          if (freshLiveAccurate.length >= 2) {
            break;
          }
        }

        if (i < maxSamples - 1 && sampleIntervalMs > 0) {
          const remainingForWait = hardTimeoutMs - (nowFn() - startTime);
          if (remainingForWait > 0) {
            await new Promise((r) => setTimeout(r, Math.min(sampleIntervalMs, remainingForWait)));
          }
        }
      } catch (err) {
        lastError = err;
        const code = this.resolveGeoErrorCode(err);
        if (code !== null) lastErrorCode = code;
        logger.warn('GPSService', `GPS Stage-1 sample ${i + 1} failed:`, err);

        // Permission explicitly denied by user/OS: fail fast, do not retry or fall back
        if (code === 1) {
          break;
        }

        consecutiveStage1Failures += 1;
        // If Stage-1 indoor GNSS unavailable/timed out repeatedly with 0 fixes, switch promptly to Stage-2
        if (
          validSamples.length === 0 &&
          (code === 2 || code === 3) &&
          consecutiveStage1Failures >= 2 &&
          options?.enableIndoorFallback !== false
        ) {
          break;
        }
      }
    }

    // Stage 2: Automatic Indoor Network/AGPS Fallback (enableHighAccuracy: false, maximumAge: 20s)
    // Triggered ONLY when Stage 1 gathered 0 fixes due to indoor unavailability/timeout (code 2/3), NEVER on code 1 (permission denied).
    if (
      validSamples.length === 0 &&
      !confirmedMockCoords &&
      lastErrorCode !== 1 &&
      (lastErrorCode === 2 || lastErrorCode === 3) &&
      options?.enableIndoorFallback !== false
    ) {
      logger.info('GPSService', 'Stage-1 indoor GNSS unavailable/timeout; activating Stage-2 network/AGPS fallback...');
      for (let j = 0; j < 2; j++) {
        const elapsed = nowFn() - startTime;
        const remaining = hardTimeoutMs - elapsed;
        if (remaining <= 40) break;
        try {
          const rawPos = await this.takeSingleRawPosition(geo, Math.min(3500, remaining), {
            enableHighAccuracy: false,
            maximumAgeMs: 20000,
          });
          const outcome = await processRawSample(rawPos, j >= 1);
          if (outcome === 'MOCK' || confirmedMockCoords) break;
          if (outcome === 'ACCEPTED' && validSamples.length >= 1) {
            if (j >= 1 || validSamples[0].accuracy <= modeMaxAccuracy) break;
          }
        } catch (stage2Err) {
          lastError = stage2Err;
          const code2 = this.resolveGeoErrorCode(stage2Err);
          if (code2 !== null) lastErrorCode = code2;
          logger.warn('GPSService', `GPS Stage-2 indoor fallback attempt ${j + 1} failed:`, stage2Err);
          if (code2 === 1) break;
        }
      }
    }

    if (confirmedMockCoords) {
      return confirmedMockCoords;
    }

    // Merge fresh live watchPosition updates captured during this acquisition window (helps Android GNSS cold locks)
    const watchWindowSamples = useGlobalWatchPool
      ? this.recentWatchPool.filter((s) => s.timestamp >= startTime && !s.isMock)
      : [];

    // If Android's quick one-shot getCurrentPosition returned coarse network fixes rapidly while watchPosition
    // is still locking GNSS satellites, wait briefly within sampleWindowMs for watchPosition convergence.
    if (
      useGlobalWatchPool &&
      validSamples.every((s) => s.accuracy > modeMaxAccuracy) &&
      watchWindowSamples.every((s) => s.accuracy > modeMaxAccuracy)
    ) {
      const waitDeadline = Math.min(startTime + sampleWindowMs, startTime + hardTimeoutMs - 250);
      while (nowFn() < waitDeadline) {
        const convergedWatch = this.recentWatchPool.find(
          (s) => s.timestamp >= startTime && !s.isMock && s.accuracy <= modeMaxAccuracy
        );
        if (convergedWatch) {
          watchWindowSamples.push(convergedWatch);
          break;
        }
        await new Promise((r) => setTimeout(r, 300));
      }
    }

    const finalPool = [...validSamples, ...watchWindowSamples];

    if (finalPool.length === 0) {
      if (useGlobalWatchPool && this.cachedFix) {
        const cachedAge = nowFn() - this.cachedFix.timestamp;
        if (cachedAge <= maxAgeMs * 2 && !this.cachedFix.coords.isMock) {
          const recomputed = this.recomputeCoordsForTarget(this.cachedFix.coords, schoolLat, schoolLng, bMax);
          logger.info('GPSService', 'Falling back to recent cached fix:', recomputed);
          return recomputed;
        }
      }
      logger.error('GPSService', 'All GPS samples failed, last error:', lastError);
      if (lastErrorCode === 2 || lastErrorCode === 3) {
        throw getErrorDefinition('GPS_006');
      }
      throw getErrorDefinition('GPS_001');
    }

    const bestCluster = selectBestGpsSample(finalPool);
    if (!bestCluster) {
      throw getErrorDefinition('GPS_001');
    }

    const rawDist = calculateDistanceMeters(bestCluster.latitude, bestCluster.longitude, schoolLat, schoolLng);
    const comp = calculateCompensatedDistance(rawDist, bestCluster.accuracy, bMax);
    // Classify approximate ONLY when the actual resolved bestCluster remains coarse (> approxThreshold),
    // never letting transient warm-up pings poison an accurate locked sample.
    const isApproximate = bestCluster.accuracy > approxThreshold;

    const finalCoords: GPSCoordinates = {
      ...bestCluster,
      rawDistanceMeters: comp.rawDistanceMeters,
      compensationMeters: comp.compensationMeters,
      distanceMeters: comp.effectiveDistanceMeters,
      sampleCount: finalPool.length,
      rejectedOutliers,
      staleFiltered,
      isApproximateLocation: isApproximate,
    };

    if (useGlobalWatchPool) {
      this.updateCachedFixIfBetter(finalCoords, maxAgeMs, nowFn());
    }

    return finalCoords;
  }

  /**
   * Validates coordinates against allowed school geofence radius, GPS accuracy limit,
   * Android coarse/approximate location threshold, and Fake GPS detection.
   */
  public static validateGeofenceRadius(
    coords: GPSCoordinates,
    allowedRadiusMeters?: number,
    options?: {
      maxAllowedAccuracy?: number;
      maxCompensationMeters?: number;
      mode?: GPSAttendanceMode;
    }
  ): GPSValidationResult {
    // 1. Fake GPS / Mock Location Check (NEVER bypassed)
    if (coords.isMock) {
      logger.warn('GPSService', 'Geofence validation failed: Mock location detected', coords.mockReason);
      return {
        isValid: false,
        coords,
        error: getErrorDefinition('GPS_003'),
      };
    }

    // 2. Coarse / Android Approximate Location Check (> approxThreshold, e.g. > 250m)
    // Ensure a sample with reliable fine accuracy (<= approxLimit) is never blocked by a stale isApproximateLocation flag
    const approxLimit = CONSTANTS.DEFAULTS.GPS_APPROXIMATE_ACCURACY_THRESHOLD_METERS || 250;
    const hasReliableFineAccuracy =
      typeof coords.accuracy === 'number' &&
      Number.isFinite(coords.accuracy) &&
      coords.accuracy > 0 &&
      coords.accuracy <= approxLimit;
    if (coords.accuracy > approxLimit || (coords.isApproximateLocation && !hasReliableFineAccuracy)) {
      logger.warn('GPSService', `Geofence validation failed: Approximate/coarse GPS signal (${coords.accuracy}m > ${approxLimit}m)`);
      return {
        isValid: false,
        coords: { ...coords, isApproximateLocation: true },
        error: getErrorDefinition('GPS_005'),
      };
    }

    // 3. Signal Accuracy Limit Check (> 50m strict default, or mode-specific e.g. 90m/100m)
    const maxAllowedAccuracy =
      options?.maxAllowedAccuracy ??
      (options?.mode === 'QR_SCAN'
        ? CONSTANTS.DEFAULTS.GPS_QR_MAX_ALLOWED_ACCURACY_METERS
        : options?.mode === 'BIOMETRIC'
        ? CONSTANTS.DEFAULTS.GPS_BIOMETRIC_MAX_ALLOWED_ACCURACY_METERS
        : CONSTANTS.DEFAULTS.GPS_MAX_ALLOWED_ACCURACY_METERS || 50);

    if (coords.accuracy > maxAllowedAccuracy) {
      logger.warn('GPSService', `Geofence validation failed: GPS accuracy too low (${coords.accuracy}m > ${maxAllowedAccuracy}m)`);
      return {
        isValid: false,
        coords,
        error: getErrorDefinition('GPS_004'),
      };
    }

    // 4. Allowed Geofence Distance Radius Check (with bounded B_max when rawDistanceMeters is present)
    const configuredRadius = allowedRadiusMeters ?? this.getGeofenceSettings().radius;
    const radius =
      options?.mode === 'BIOMETRIC'
        ? getBiometricAllowedRadius(configuredRadius)
        : getEffectiveAllowedRadius(configuredRadius);

    let effectiveDistanceToCheck = coords.distanceMeters;
    if (
      typeof coords.rawDistanceMeters === 'number' &&
      Number.isFinite(coords.rawDistanceMeters) &&
      (options?.maxCompensationMeters !== undefined || options?.mode !== undefined)
    ) {
      const bMax = this.resolveCompensationLimit(options.mode ?? 'DEFAULT', options.maxCompensationMeters);
      effectiveDistanceToCheck = calculateCompensatedDistance(
        coords.rawDistanceMeters,
        coords.accuracy,
        bMax
      ).effectiveDistanceMeters;
    }

    if (effectiveDistanceToCheck > radius) {
      return {
        isValid: false,
        coords,
        error: getErrorDefinition('GPS_002'),
      };
    }

    return {
      isValid: true,
      coords,
    };
  }
}
