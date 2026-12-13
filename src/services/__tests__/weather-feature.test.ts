/**
 * SMART ABSENSI GURU — SCHOOL WEATHER INTELLIGENCE TEST SUITE
 * Validates:
 * 1. Coordinate sanitization & bounds resolution without extra DB calls
 * 2. WMO weather code Indonesian localization & rain detection
 * 3. Commute window advisory for morning arrival & afternoon/Friday checkout
 * 4. 45-minute localStorage cache TTL preventing repeated network fetches (zero egress/traffic waste)
 * 5. Graceful offline/error fallback without throwing or blocking attendance UI
 */

import type { TestSuiteResult } from '../test-runner.service';
import {
  WeatherService,
  buildSchoolWeatherFromOpenMeteoPayload,
  mapWmoCodeToWeather,
} from '../weather.service';

export async function runWeatherFeatureTestSuite(): Promise<TestSuiteResult> {
  const results: TestSuiteResult['results'] = [];
  let passed = 0;
  let failed = 0;

  const assert = (testName: string, condition: boolean, details?: string) => {
    if (condition) {
      passed++;
      results.push({ testName, status: 'PASS', details });
    } else {
      failed++;
      results.push({ testName, status: 'FAIL', details });
    }
  };

  // 1. WMO weather code mapping
  const clear = mapWmoCodeToWeather(0, true);
  const rain = mapWmoCodeToWeather(63, true);
  const storm = mapWmoCodeToWeather(95, true);
  assert(
    'Weather-01: WMO codes map accurately to Indonesian labels and rain flags',
    clear.label === 'Cerah' &&
      !clear.isRainy &&
      rain.label === 'Hujan Ringan' &&
      rain.isRainy &&
      storm.label === 'Hujan Petir' &&
      storm.isRainy,
    `clear=${clear.label}, rain=${rain.label}, storm=${storm.label}`
  );

  // 2. Open-Meteo payload parsing & afternoon checkout rain advisory
  const hourlyTemps = Array.from({ length: 24 }, (_, h) => (h >= 11 && h <= 15 ? 31 : 25));
  const hourlyProbs = Array.from({ length: 24 }, (_, h) => (h >= 13 && h <= 15 ? 78 : 15));
  const hourlyCodes = Array.from({ length: 24 }, (_, h) => (h >= 13 && h <= 15 ? 63 : 1));

  const parsed = buildSchoolWeatherFromOpenMeteoPayload(
    {
      current: {
        temperature_2m: 28.4,
        apparent_temperature: 30.2,
        relative_humidity_2m: 74,
        weather_code: 2,
        wind_speed_10m: 8.6,
        precipitation: 0,
        is_day: 1,
      },
      hourly: {
        temperature_2m: hourlyTemps,
        precipitation_probability: hourlyProbs,
        weather_code: hourlyCodes,
      },
    },
    -6.613144,
    106.684975,
    { checkoutHour: 13, currentHourWib: 9, todayWib: '2026-12-09' }
  );

  assert(
    'Weather-02: Parses temperature range, commute rain advisory for checkout window, and hourly timeline',
    Boolean(parsed) &&
      parsed!.current.temperatureC === 28 &&
      parsed!.current.conditionLabel === 'Berawan Sebagian' &&
      parsed!.checkoutWindow.isRainExpected === true &&
      parsed!.checkoutWindow.maxRainProbability === 78 &&
      parsed!.advisoryHeadline.includes('78%') &&
      parsed!.hourlyToday.length === 17,
    `temp=${parsed?.current.temperatureC}, prob=${parsed?.checkoutWindow.maxRainProbability}, hours=${parsed?.hourlyToday.length}`
  );

  // 3. 45-min Cache Deduplication + Zero Repeated Fetches + Offline Resilience
  const hadFetch = typeof globalThis.fetch === 'function';
  const origFetch = globalThis.fetch;
  const origStorage = typeof localStorage !== 'undefined' ? localStorage : undefined;
  const memMap = new Map<string, string>();
  const mockLocalStorage = {
    get length() {
      return memMap.size;
    },
    key: (idx: number) => Array.from(memMap.keys())[idx] ?? null,
    getItem: (k: string) => memMap.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memMap.set(k, v);
    },
    removeItem: (k: string) => {
      memMap.delete(k);
    },
  };

  let fetchCallCount = 0;
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      value: mockLocalStorage,
      configurable: true,
      writable: true,
    });
  } catch {
    // ignore if readonly
  }

  try {
    WeatherService.clearCache();
    (globalThis as any).fetch = async (url: unknown, init?: any) => {
      if (String(url).includes('api.open-meteo.com')) {
        fetchCallCount++;
      } else if (hadFetch) {
        return origFetch(url as any, init);
      }
      return {
        ok: true,
        json: async () => ({
          current: {
            temperature_2m: 29,
            apparent_temperature: 31,
            relative_humidity_2m: 70,
            weather_code: 1,
            wind_speed_10m: 7,
            precipitation: 0,
            is_day: 1,
          },
          hourly: {
            temperature_2m: hourlyTemps,
            precipitation_probability: hourlyProbs,
            weather_code: hourlyCodes,
          },
        }),
      };
    };

    const first = await WeatherService.getSchoolWeather({
      rawLat: '-6613144',
      rawLng: '106684975',
      checkoutHour: 13,
    });
    const secondCached = await WeatherService.getSchoolWeather({
      rawLat: -6.613144,
      rawLng: 106.684975,
      checkoutHour: 13,
    });

    // Simulate network failure -> must gracefully return cached value without throwing
    (globalThis as any).fetch = async (url: unknown, init?: any) => {
      if (String(url).includes('api.open-meteo.com')) {
        throw new Error('Network unreachable');
      }
      return hadFetch ? origFetch(url as any, init) : Promise.reject(new Error('Offline'));
    };
    const fallbackOnError = await WeatherService.getSchoolWeather({
      rawLat: -6.613144,
      rawLng: 106.684975,
      checkoutHour: 13,
      forceRefresh: true,
    });

    assert(
      'Weather-03: Sanitizes non-decimal coords, caches 45m (single fetch across repeats), and survives network failures cleanly',
      Boolean(first) &&
        first!.lat === -6.613144 &&
        first!.lng === 106.684975 &&
        Boolean(secondCached) &&
        fetchCallCount === 1 &&
        Boolean(fallbackOnError),
      `fetchCalls=${fetchCallCount}, lat=${first?.lat}, fallbackOk=${Boolean(fallbackOnError)}`
    );
  } finally {
    WeatherService.clearCache();
    if (hadFetch) globalThis.fetch = origFetch;
    if (origStorage !== undefined) {
      try {
        Object.defineProperty(globalThis, 'localStorage', {
          value: origStorage,
          configurable: true,
          writable: true,
        });
      } catch {
        // ignore
      }
    }
  }

  // 4. Tropical Drizzle Noise Guard & Time-Indexed Hourly Lookup
  const shiftedTimes = Array.from({ length: 17 }, (_, i) => `2026-12-13T${String(i + 5).padStart(2, '0')}:00`);
  const shiftedTemps = Array.from({ length: 17 }, () => 28);
  const noisyProbs = Array.from({ length: 17 }, () => 48); // < 60%
  const dryPrecip = Array.from({ length: 17 }, () => 0); // 0.0 mm
  const noisyCodes = Array.from({ length: 17 }, () => 51); // WMO 51 numerical drizzle noise

  const suppressedNoise = buildSchoolWeatherFromOpenMeteoPayload(
    {
      current: {
        temperature_2m: 28,
        weather_code: 51,
        precipitation: 0,
        is_day: 1,
      },
      hourly: {
        time: shiftedTimes,
        temperature_2m: shiftedTemps,
        precipitation_probability: noisyProbs,
        precipitation: dryPrecip,
        weather_code: noisyCodes,
      },
    },
    -6.613144,
    106.684975,
    { checkoutHour: 13, currentHourWib: 10, todayWib: '2026-12-13' }
  );

  assert(
    'Weather-04: Suppresses false drizzle alarm (0.0mm & prob < 60%) and aligns shifted hourly.time accurately',
    Boolean(suppressedNoise) &&
      suppressedNoise!.current.conditionLabel === 'Mendung' &&
      suppressedNoise!.checkoutWindow.isRainExpected === false &&
      suppressedNoise!.hourlyToday.some((pt) => pt.hour === 13 && pt.temperatureC === 28),
    `cond=${suppressedNoise?.current.conditionLabel}, rainExpected=${suppressedNoise?.checkoutWindow.isRainExpected}`
  );

  return {
    suiteName: 'School Weather Service & Zero-Egress Cache Suite',
    passed,
    failed,
    results,
  };
}
