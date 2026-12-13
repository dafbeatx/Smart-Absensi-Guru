/**
 * SMART ABSENSI GURU — ZERO-EGRESS SCHOOL WEATHER SERVICE
 * Uses Open-Meteo public forecast API keyed strictly to sanitized school coordinates.
 * - 100% Free, Zero API Keys, Zero Supabase Egress, Zero DB Writes, Zero Log Bloat.
 * - Strict 20-minute localStorage cache + precipitation noise guard + time-indexed lookup.
 */

import { sanitizeSchoolCoordinates } from '../utils/geofence.utils';
import { getTodayDateInJakarta, getCurrentTimeInJakarta } from '../utils/time.utils';

export type WeatherCategory =
  | 'SUNNY'
  | 'PARTLY_CLOUDY'
  | 'CLOUDY'
  | 'FOG'
  | 'DRIZZLE'
  | 'RAIN'
  | 'STORM';

export interface HourlyWeatherPoint {
  hour: number;
  timeLabel: string;
  temperatureC: number;
  rainProbability: number;
  precipitationMm?: number;
  weatherCode: number;
  conditionLabel: string;
  category: WeatherCategory;
  isCurrentHour: boolean;
  isArrivalWindow: boolean;
  isCheckoutWindow: boolean;
}

export interface CommuteWeatherWindow {
  label: string;
  windowLabel: string;
  maxRainProbability: number;
  avgTemperatureC: number;
  dominantLabel: string;
  dominantCategory: WeatherCategory;
  isRainExpected: boolean;
}

export interface SchoolWeatherData {
  lat: number;
  lng: number;
  fetchedAt: string;
  dateWib: string;
  current: {
    temperatureC: number;
    feelsLikeC: number;
    humidityPct: number;
    windKmh: number;
    precipitationMm: number;
    weatherCode: number;
    conditionLabel: string;
    category: WeatherCategory;
    isDay: boolean;
  };
  minTempC: number;
  maxTempC: number;
  hourlyToday: HourlyWeatherPoint[];
  arrivalWindow: CommuteWeatherWindow;
  checkoutWindow: CommuteWeatherWindow;
  advisoryHeadline: string;
  advisoryDetail: string;
  isStale?: boolean;
}

const CACHE_TTL_MS = 20 * 60 * 1000; // 20 minutes browser cache (0 Supabase egress)
const REQUEST_TIMEOUT_MS = 4500;
const inFlightRequests = new Map<string, Promise<SchoolWeatherData | null>>();
const memoryWeatherCache = new Map<string, SchoolWeatherData>();

export function mapWmoCodeToWeather(
  code: number,
  isDay: boolean = true
): { label: string; category: WeatherCategory; isRainy: boolean } {
  if (code === 0) return { label: isDay ? 'Cerah' : 'Cerah Malam', category: 'SUNNY', isRainy: false };
  if (code === 1) return { label: 'Cerah Berawan', category: 'PARTLY_CLOUDY', isRainy: false };
  if (code === 2) return { label: 'Berawan Sebagian', category: 'PARTLY_CLOUDY', isRainy: false };
  if (code === 3) return { label: 'Mendung', category: 'CLOUDY', isRainy: false };
  if (code === 45 || code === 48) return { label: 'Berkabut', category: 'FOG', isRainy: false };
  if (code >= 51 && code <= 57) return { label: 'Gerimis', category: 'DRIZZLE', isRainy: true };
  if (code >= 61 && code <= 67) {
    return {
      label: code >= 65 ? 'Hujan Lebat' : 'Hujan Ringan',
      category: 'RAIN',
      isRainy: true,
    };
  }
  if (code >= 80 && code <= 82) {
    return {
      label: code === 82 ? 'Hujan Deras' : 'Hujan Lokal',
      category: 'RAIN',
      isRainy: true,
    };
  }
  if (code >= 95 && code <= 99) {
    return { label: 'Hujan Petir', category: 'STORM', isRainy: true };
  }
  return { label: 'Berawan', category: 'CLOUDY', isRainy: false };
}

function getCacheKey(lat: number, lng: number): string {
  return `smart_absensi_weather_cache_v1_${lat.toFixed(4)}_${lng.toFixed(4)}`;
}

function withFreshCurrentHour(data: SchoolWeatherData): SchoolWeatherData {
  const nowHourWib = parseInt(getCurrentTimeInJakarta().slice(0, 2), 10);
  if (isNaN(nowHourWib) || !Array.isArray(data.hourlyToday)) return data;
  return {
    ...data,
    hourlyToday: data.hourlyToday.map((pt) => ({
      ...pt,
      isCurrentHour: pt.hour === nowHourWib,
    })),
  };
}

function readCachedWeather(cacheKey: string, todayWib: string, allowStale: boolean): SchoolWeatherData | null {
  const mem = memoryWeatherCache.get(cacheKey);
  if (mem && mem.dateWib === todayWib && mem.current) {
    const ageMs = Date.now() - new Date(mem.fetchedAt).getTime();
    if (allowStale || (!isNaN(ageMs) && ageMs <= CACHE_TTL_MS)) {
      const updated = withFreshCurrentHour(mem);
      return ageMs > CACHE_TTL_MS ? { ...updated, isStale: true } : updated;
    }
  }
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') return null;
    const raw = localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SchoolWeatherData;
    if (!parsed || parsed.dateWib !== todayWib || !parsed.current) return null;
    const ageMs = Date.now() - new Date(parsed.fetchedAt).getTime();
    if (!allowStale && (isNaN(ageMs) || ageMs > CACHE_TTL_MS)) {
      return null;
    }
    memoryWeatherCache.set(cacheKey, parsed);
    const updated = withFreshCurrentHour(parsed);
    return ageMs > CACHE_TTL_MS ? { ...updated, isStale: true } : updated;
  } catch {
    return null;
  }
}

function writeCachedWeather(cacheKey: string, data: SchoolWeatherData): void {
  memoryWeatherCache.set(cacheKey, data);
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.setItem !== 'function') return;
    localStorage.setItem(cacheKey, JSON.stringify(data));
  } catch {
    // ignore quota errors safely
  }
}

function summarizeWindow(
  points: HourlyWeatherPoint[],
  label: string,
  windowLabel: string
): CommuteWeatherWindow {
  if (points.length === 0) {
    return {
      label,
      windowLabel,
      maxRainProbability: 0,
      avgTemperatureC: 27,
      dominantLabel: 'Berawan',
      dominantCategory: 'PARTLY_CLOUDY',
      isRainExpected: false,
    };
  }

  let maxProb = 0;
  let tempSum = 0;
  let worstPoint = points[0];
  const severityScore: Record<WeatherCategory, number> = {
    SUNNY: 0,
    PARTLY_CLOUDY: 1,
    CLOUDY: 2,
    FOG: 2,
    DRIZZLE: 3,
    RAIN: 4,
    STORM: 5,
  };

  for (const p of points) {
    if (p.rainProbability > maxProb) maxProb = p.rainProbability;
    tempSum += p.temperatureC;
    if (severityScore[p.category] >= severityScore[worstPoint.category]) {
      worstPoint = p;
    }
  }

  const maxPrecipMm = points.reduce((acc, p) => Math.max(acc, p.precipitationMm ?? 0), 0);
  const hasGenuineRainCode =
    worstPoint.category === 'RAIN' ||
    worstPoint.category === 'STORM' ||
    (worstPoint.category === 'DRIZZLE' && (worstPoint.precipitationMm === undefined || maxPrecipMm >= 0.2));

  const isRainExpected = maxProb >= 60 || maxPrecipMm >= 0.2 || hasGenuineRainCode;

  return {
    label,
    windowLabel,
    maxRainProbability: Math.round(maxProb),
    avgTemperatureC: Math.round(tempSum / points.length),
    dominantLabel: worstPoint.conditionLabel,
    dominantCategory: worstPoint.category,
    isRainExpected,
  };
}

export function buildSchoolWeatherFromOpenMeteoPayload(
  payload: any,
  lat: number,
  lng: number,
  options?: { checkoutHour?: number; currentHourWib?: number; todayWib?: string }
): SchoolWeatherData | null {
  if (!payload || typeof payload !== 'object' || !payload.current) return null;

  const todayWib = options?.todayWib || getTodayDateInJakarta();
  const currentHourWib =
    typeof options?.currentHourWib === 'number'
      ? options.currentHourWib
      : parseInt(getCurrentTimeInJakarta().slice(0, 2), 10) || 7;
  const checkoutStartHour =
    typeof options?.checkoutHour === 'number' && !isNaN(options.checkoutHour)
      ? options.checkoutHour
      : 13;

  const isDay = payload.current.is_day !== 0;
  const currentCode = Number(payload.current.weather_code ?? 2);
  const hasExplicitCurrentPrecip = payload.current.precipitation !== undefined && payload.current.precipitation !== null;
  const currentPrecipVal = Number(payload.current.precipitation ?? 0);
  const isLightNumericalDrizzle =
    hasExplicitCurrentPrecip &&
    currentPrecipVal < 0.1 &&
    ((currentCode >= 51 && currentCode <= 57) || currentCode === 61 || currentCode === 80);
  const currentMapped = isLightNumericalDrizzle
    ? { label: 'Mendung', category: 'CLOUDY' as WeatherCategory, isRainy: false }
    : mapWmoCodeToWeather(currentCode, isDay);

  const hourlyTimes: string[] = Array.isArray(payload.hourly?.time) ? payload.hourly.time : [];
  const hourlyTemps: number[] = Array.isArray(payload.hourly?.temperature_2m)
    ? payload.hourly.temperature_2m
    : [];
  const hourlyProbs: number[] = Array.isArray(payload.hourly?.precipitation_probability)
    ? payload.hourly.precipitation_probability
    : [];
  const hourlyPrecips: number[] = Array.isArray(payload.hourly?.precipitation)
    ? payload.hourly.precipitation
    : [];
  const hourlyCodes: number[] = Array.isArray(payload.hourly?.weather_code)
    ? payload.hourly.weather_code
    : [];

  const timeIndexByHour = new Map<number, number>();
  for (let idx = 0; idx < hourlyTimes.length; idx++) {
    const tStr = String(hourlyTimes[idx] || '');
    if (tStr.startsWith(todayWib) && tStr.length >= 13) {
      const parsedH = parseInt(tStr.slice(11, 13), 10);
      if (!isNaN(parsedH) && !timeIndexByHour.has(parsedH)) {
        timeIndexByHour.set(parsedH, idx);
      }
    }
  }

  const hourlyToday: HourlyWeatherPoint[] = [];
  let minTempC = Infinity;
  let maxTempC = -Infinity;

  for (let h = 5; h <= 21; h++) {
    const idx = timeIndexByHour.has(h) ? (timeIndexByHour.get(h) as number) : h;
    const temp = Math.round(Number(hourlyTemps[idx] ?? payload.current.temperature_2m ?? 27));
    const prob = Math.max(0, Math.min(100, Math.round(Number(hourlyProbs[idx] ?? 0))));
    const precipMm = hourlyPrecips[idx] !== undefined ? Number(hourlyPrecips[idx]) : undefined;
    const code = Number(hourlyCodes[idx] ?? currentCode);
    const isDryDrizzleNoise =
      precipMm !== undefined &&
      !isNaN(precipMm) &&
      precipMm < 0.2 &&
      prob < 60 &&
      ((code >= 51 && code <= 57) || code === 61 || code === 80);
    const mapped = isDryDrizzleNoise
      ? { label: 'Mendung', category: 'CLOUDY' as WeatherCategory, isRainy: false }
      : mapWmoCodeToWeather(code, h >= 6 && h < 18);

    if (temp < minTempC) minTempC = temp;
    if (temp > maxTempC) maxTempC = temp;

    hourlyToday.push({
      hour: h,
      timeLabel: `${String(h).padStart(2, '0')}.00`,
      temperatureC: temp,
      rainProbability: prob,
      ...(precipMm !== undefined && !isNaN(precipMm) ? { precipitationMm: precipMm } : {}),
      weatherCode: code,
      conditionLabel: mapped.label,
      category: mapped.category,
      isCurrentHour: h === currentHourWib,
      isArrivalWindow: h >= 6 && h <= 8,
      isCheckoutWindow: h >= checkoutStartHour && h <= Math.min(20, checkoutStartHour + 2),
    });
  }

  const currentTemp = Math.round(Number(payload.current.temperature_2m ?? 27));
  if (!isFinite(minTempC)) minTempC = currentTemp;
  if (!isFinite(maxTempC)) maxTempC = currentTemp;

  const arrivalWindow = summarizeWindow(
    hourlyToday.filter((p) => p.isArrivalWindow),
    'Jam Masuk',
    '06.00 – 08.00 WIB'
  );
  const checkoutEndLabel = `${String(Math.min(20, checkoutStartHour + 2)).padStart(2, '0')}.00`;
  const checkoutWindow = summarizeWindow(
    hourlyToday.filter((p) => p.isCheckoutWindow),
    'Jam Pulang',
    `${String(checkoutStartHour).padStart(2, '0')}.00 – ${checkoutEndLabel} WIB`
  );

  let advisoryHeadline = 'Cuaca mendukung aktivitas KBM & perjalanan.';
  let advisoryDetail = 'Kondisi langit area sekolah terpantau kondusif hingga jadwal kepulangan.';

  const hasCurrentRain = currentMapped.isRainy;
  const isBeforeCheckout = currentHourWib < checkoutStartHour + 1;

  if (hasCurrentRain) {
    advisoryHeadline = `${currentMapped.label} di sekitar area sekolah.`;
    advisoryDetail =
      'Harap berhati-hati di jalan dan beri jeda beberapa detik di area terbuka saat mengunci sinyal GPS.';
  } else if (isBeforeCheckout && checkoutWindow.isRainExpected) {
    advisoryHeadline = `Berpotensi hujan pada jam pulang (${checkoutWindow.maxRainProbability}%).`;
    advisoryDetail = `Prakiraan ${checkoutWindow.dominantLabel.toLowerCase()} sekitar pukul ${String(checkoutStartHour).padStart(2, '0')}.00 WIB — siapkan payung atau jas hujan.`;
  } else if (currentHourWib < 9 && arrivalWindow.isRainExpected) {
    advisoryHeadline = `Peluang hujan pagi (${arrivalWindow.maxRainProbability}%) menjelang masuk.`;
    advisoryDetail = 'Disarankan berangkat lebih awal untuk menghindari keterlambatan akibat hujan.';
  } else if (currentMapped.category === 'CLOUDY') {
    advisoryHeadline = 'Langit mendung di sekitar sekolah.';
    advisoryDetail = 'Jika akurasi GPS terasa lambat saat mendung, tunggu 3–5 detik sebelum memindai QR.';
  } else if (currentTemp >= 32) {
    advisoryHeadline = `Cuaca terik (${currentTemp}°C) di area sekolah.`;
    advisoryDetail = 'Pastikan menjaga hidrasi selama aktivitas belajar mengajar maupun piket lapangan.';
  }

  return {
    lat,
    lng,
    fetchedAt: new Date().toISOString(),
    dateWib: todayWib,
    current: {
      temperatureC: currentTemp,
      feelsLikeC: Math.round(Number(payload.current.apparent_temperature ?? currentTemp)),
      humidityPct: Math.round(Number(payload.current.relative_humidity_2m ?? 75)),
      windKmh: Math.round(Number(payload.current.wind_speed_10m ?? 6)),
      precipitationMm: Number(payload.current.precipitation ?? 0),
      weatherCode: currentCode,
      conditionLabel: currentMapped.label,
      category: currentMapped.category,
      isDay,
    },
    minTempC,
    maxTempC,
    hourlyToday,
    arrivalWindow,
    checkoutWindow,
    advisoryHeadline,
    advisoryDetail,
    isStale: false,
  };
}

export class WeatherService {
  public static async getSchoolWeather(options?: {
    rawLat?: unknown;
    rawLng?: unknown;
    checkoutHour?: number;
    forceRefresh?: boolean;
  }): Promise<SchoolWeatherData | null> {
    const { lat, lng } = sanitizeSchoolCoordinates(options?.rawLat, options?.rawLng);
    const cacheKey = getCacheKey(lat, lng);
    const todayWib = getTodayDateInJakarta();

    if (!options?.forceRefresh) {
      const freshCache = readCachedWeather(cacheKey, todayWib, false);
      if (freshCache) return freshCache;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return readCachedWeather(cacheKey, todayWib, true);
    }

    if (typeof fetch !== 'function') {
      return readCachedWeather(cacheKey, todayWib, true);
    }

    const flightKey = `${cacheKey}_${options?.checkoutHour ?? 13}`;
    const existingFlight = inFlightRequests.get(flightKey);
    if (existingFlight) return existingFlight;

    const promise = (async (): Promise<SchoolWeatherData | null> => {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;
      try {
        const endpoint =
          `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
          '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,precipitation,cloud_cover,is_day' +
          '&hourly=temperature_2m,precipitation_probability,precipitation,weather_code' +
          '&models=best_match&timezone=Asia%2FJakarta&forecast_days=1';

        const resp = await fetch(endpoint, controller ? { signal: controller.signal } : undefined);
        if (!resp.ok) {
          return readCachedWeather(cacheKey, todayWib, true);
        }
        const json = await resp.json().catch(() => null);
        const parsed = buildSchoolWeatherFromOpenMeteoPayload(json, lat, lng, {
          checkoutHour: options?.checkoutHour,
          todayWib,
        });
        if (!parsed) {
          return readCachedWeather(cacheKey, todayWib, true);
        }
        writeCachedWeather(cacheKey, parsed);
        return parsed;
      } catch {
        return readCachedWeather(cacheKey, todayWib, true);
      } finally {
        if (timer) clearTimeout(timer);
        inFlightRequests.delete(flightKey);
      }
    })();

    inFlightRequests.set(flightKey, promise);
    return promise;
  }

  public static clearCache(): void {
    inFlightRequests.clear();
    memoryWeatherCache.clear();
    try {
      if (typeof localStorage === 'undefined') return;
      const keysToDelete: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('smart_absensi_weather_cache_v1_')) {
          keysToDelete.push(k);
        }
      }
      keysToDelete.forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore
    }
  }
}
