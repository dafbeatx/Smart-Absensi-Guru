// api/_shared/weather.ts
// Lightweight server-side Open-Meteo weather fetcher for scheduled attendance alerts.
// Zero API key required, zero DB persistence, zero verbose logging (0 log/egress overhead).

export interface ServerWeatherSummary {
  temperatureC: number;
  weatherCode: number;
  conditionLabel: string;
  commuteRainProb: number;
  currentPrecipMm: number;
  isRainLikely: boolean;
}

const DEFAULT_SCHOOL_LAT = -6.613144;
const DEFAULT_SCHOOL_LNG = 106.684975;

export function normalizeSchoolCoords(rawLat?: unknown, rawLng?: unknown): { lat: number; lng: number } {
  const fix = (val: unknown, isLat: boolean, fallback: number): number => {
    if (val === undefined || val === null || val === '') return fallback;
    let str = String(val).trim().replace(',', '.');
    if (!str.includes('.')) {
      const n = parseFloat(str);
      if (!isNaN(n) && Math.abs(n) > 180) {
        if (isLat && str.startsWith('-')) str = `${str.slice(0, 2)}.${str.slice(2)}`;
        else if (isLat) str = `${str.slice(0, 1)}.${str.slice(1)}`;
        else if (str.length >= 8) str = `${str.slice(0, 3)}.${str.slice(3)}`;
      }
    }
    const parsed = parseFloat(str);
    return !isNaN(parsed) && Math.abs(parsed) <= (isLat ? 90 : 180) ? parsed : fallback;
  };

  let lat = fix(rawLat, true, DEFAULT_SCHOOL_LAT);
  let lng = fix(rawLng, false, DEFAULT_SCHOOL_LNG);
  if (lat === -6.2 || (lat > -6.21 && lat < -6.19 && lng > 106.81 && lng < 106.83)) {
    lat = DEFAULT_SCHOOL_LAT;
    lng = DEFAULT_SCHOOL_LNG;
  }
  return { lat, lng };
}

export function describeWmoWeatherCode(code: number): { label: string; isRainy: boolean } {
  if (code === 0) return { label: 'Cerah', isRainy: false };
  if (code === 1) return { label: 'Cerah Berawan', isRainy: false };
  if (code === 2) return { label: 'Berawan Sebagian', isRainy: false };
  if (code === 3) return { label: 'Mendung', isRainy: false };
  if (code === 45 || code === 48) return { label: 'Berkabut', isRainy: false };
  if (code >= 51 && code <= 57) return { label: 'Gerimis', isRainy: true };
  if (code >= 61 && code <= 67) return { label: code >= 65 ? 'Hujan Lebat' : 'Hujan Ringan', isRainy: true };
  if (code >= 80 && code <= 82) return { label: code === 82 ? 'Hujan Deras' : 'Hujan Lokal', isRainy: true };
  if (code >= 95 && code <= 99) return { label: 'Hujan Petir', isRainy: true };
  return { label: 'Berawan', isRainy: false };
}

export async function fetchServerSchoolWeather(
  rawLat?: unknown,
  rawLng?: unknown,
  slot: 'MORNING' | 'CHECKOUT' = 'MORNING',
  targetCheckoutHour: number = 13,
  timeoutMs: number = 2200
): Promise<ServerWeatherSummary | null> {
  if (typeof fetch !== 'function') return null;
  const { lat, lng } = normalizeSchoolCoords(rawLat, rawLng);
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}` +
    '&current=temperature_2m,weather_code,precipitation&hourly=precipitation_probability,precipitation,weather_code' +
    '&models=best_match&timezone=Asia%2FJakarta&forecast_days=1';

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const resp = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!resp || !resp.ok) return null;
    const json: any = await resp.json().catch(() => null);
    if (!json?.current) return null;

    const currentTemp = Math.round(Number(json.current.temperature_2m ?? 27));
    const currentCode = Number(json.current.weather_code ?? 2);
    const currentPrecip = Number(json.current.precipitation ?? 0);

    const startH = slot === 'MORNING' ? 6 : Math.max(10, Math.min(18, targetCheckoutHour - 1));
    const endH = slot === 'MORNING' ? 8 : Math.min(20, startH + 3);
    const times: string[] = Array.isArray(json.hourly?.time) ? json.hourly.time : [];
    const probs: number[] = Array.isArray(json.hourly?.precipitation_probability)
      ? json.hourly.precipitation_probability
      : [];
    const precips: number[] = Array.isArray(json.hourly?.precipitation)
      ? json.hourly.precipitation
      : [];
    const codes: number[] = Array.isArray(json.hourly?.weather_code)
      ? json.hourly.weather_code
      : [];

    const idxByHour = new Map<number, number>();
    for (let i = 0; i < times.length; i++) {
      const t = String(times[i] || '');
      if (t.length >= 13) {
        const hh = parseInt(t.slice(11, 13), 10);
        if (!isNaN(hh) && !idxByHour.has(hh)) idxByHour.set(hh, i);
      }
    }

    let maxProb = 0;
    let maxWindowPrecip = 0;
    let windowRainy = false;
    for (let h = startH; h <= endH; h++) {
      const idx = idxByHour.has(h) ? (idxByHour.get(h) as number) : h;
      const p = Number(probs[idx] ?? 0);
      if (!isNaN(p) && p > maxProb) maxProb = p;
      const mm = precips[idx] !== undefined ? Number(precips[idx]) : undefined;
      if (mm !== undefined && !isNaN(mm) && mm > maxWindowPrecip) maxWindowPrecip = mm;
      const c = Number(codes[idx] ?? 0);
      const isNoiseDrizzle = mm !== undefined && mm < 0.2 && p < 60 && ((c >= 51 && c <= 57) || c === 61 || c === 80);
      if (!isNoiseDrizzle && describeWmoWeatherCode(c).isRainy) windowRainy = true;
    }

    const isCurrentNoiseDrizzle =
      json.current.precipitation !== undefined &&
      currentPrecip < 0.1 &&
      ((currentCode >= 51 && currentCode <= 57) || currentCode === 61 || currentCode === 80);
    const currentDesc = isCurrentNoiseDrizzle
      ? { label: 'Mendung', isRainy: false }
      : describeWmoWeatherCode(currentCode);
    const isRainLikely =
      currentDesc.isRainy || windowRainy || maxProb >= 60 || maxWindowPrecip >= 0.3 || currentPrecip >= 0.3;

    return {
      temperatureC: currentTemp,
      weatherCode: currentCode,
      conditionLabel: currentDesc.label,
      commuteRainProb: Math.round(maxProb),
      currentPrecipMm: currentPrecip,
      isRainLikely,
    };
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function formatWeatherPushNote(
  summary: ServerWeatherSummary | null,
  slot: 'MORNING' | 'CHECKOUT'
): string {
  if (!summary) return '';
  if (summary.isRainLikely) {
    const rainText =
      summary.commuteRainProb >= 40
        ? `peluang hujan ${summary.commuteRainProb}%`
        : 'berpotensi hujan';
    return slot === 'MORNING'
      ? ` Cuaca sekolah: ${summary.conditionLabel} ${summary.temperatureC}°C (${rainText}). Sedia jas hujan/payung & hati-hati di jalan.`
      : ` Cuaca sekolah: ${summary.conditionLabel} ${summary.temperatureC}°C (${rainText}). Sedia jas hujan/payung saat perjalanan pulang.`;
  }
  return ` Cuaca area sekolah: ${summary.conditionLabel} ${summary.temperatureC}°C.`;
}
