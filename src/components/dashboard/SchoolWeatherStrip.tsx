import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Droplets,
  Navigation,
  RefreshCw,
  Umbrella,
  Wind,
  X,
} from 'lucide-react';
import {
  WeatherService,
  type SchoolWeatherData,
  type WeatherCategory,
} from '../../services/weather.service';
import { useSettingsStore } from '../../store/useSettingsStore';
import { getJakartaDayOfWeek } from '../../utils/time.utils';
import { CONSTANTS } from '../../config/constants';

export interface SchoolWeatherStripProps {
  geofenceLat?: number | null;
  geofenceLng?: number | null;
  checkoutTimeStr?: string | null;
  institutionName?: string;
}

const WeatherVectorIcon: React.FC<{
  category: WeatherCategory;
  isDay?: boolean;
  className?: string;
}> = ({ category, isDay = true, className = 'w-7 h-7' }) => {
  if (category === 'SUNNY') {
    return (
      <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
        {isDay ? (
          <>
            <circle cx="16" cy="16" r="6.5" fill="#F59E0B" />
            <g stroke="#D97706" strokeWidth="2" strokeLinecap="round">
              <line x1="16" y1="3.5" x2="16" y2="6.2" />
              <line x1="16" y1="25.8" x2="16" y2="28.5" />
              <line x1="3.5" y1="16" x2="6.2" y2="16" />
              <line x1="25.8" y1="16" x2="28.5" y2="16" />
              <line x1="7.2" y1="7.2" x2="9.1" y2="9.1" />
              <line x1="22.9" y1="22.9" x2="24.8" y2="24.8" />
              <line x1="24.8" y1="7.2" x2="22.9" y2="9.1" />
              <line x1="9.1" y1="22.9" x2="7.2" y2="24.8" />
            </g>
          </>
        ) : (
          <path
            d="M21.5 20.5A8 8 0 0 1 11.5 10.5a8.5 8.5 0 1 0 10 10Z"
            fill="#64748B"
            stroke="#475569"
            strokeWidth="1.5"
          />
        )}
      </svg>
    );
  }

  if (category === 'PARTLY_CLOUDY') {
    return (
      <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
        <circle cx="11.5" cy="12" r="5" fill="#F59E0B" />
        <path
          d="M10.5 24.5h12.2a4.3 4.3 0 0 0 .4-8.6 6 6 0 0 0-11.5-1.5A4.8 4.8 0 0 0 10.5 24.5Z"
          fill="#E2E8F0"
          stroke="#64748B"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (category === 'DRIZZLE' || category === 'RAIN') {
    return (
      <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
        <path
          d="M8.8 20.5h14.4a4.5 4.5 0 0 0 .5-9A6.4 6.4 0 0 0 11.3 9.8a5 5 0 0 0-2.5 10.7Z"
          fill="#CBD5E1"
          stroke="#475569"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <g stroke="#0284C7" strokeWidth="2" strokeLinecap="round">
          <line x1="11" y1="23.5" x2="9.5" y2="27" />
          <line x1="16.5" y1="23.5" x2="15" y2="27" />
          {category === 'RAIN' && <line x1="22" y1="23.5" x2="20.5" y2="27" />}
        </g>
      </svg>
    );
  }

  if (category === 'STORM') {
    return (
      <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
        <path
          d="M8.8 19.5h14.4a4.5 4.5 0 0 0 .5-9A6.4 6.4 0 0 0 11.3 8.8a5 5 0 0 0-2.5 10.7Z"
          fill="#94A3B8"
          stroke="#334155"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path d="M16.8 20.5 13.5 25h3.2l-1 4 4.3-5.2h-3.1l1-3.3Z" fill="#D97706" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <path
        d="M8.8 23h14.4a4.5 4.5 0 0 0 .5-9A6.4 6.4 0 0 0 11.3 12.3 5 5 0 0 0 8.8 23Z"
        fill="#E2E8F0"
        stroke="#64748B"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      {category === 'FOG' && (
        <g stroke="#94A3B8" strokeWidth="1.7" strokeLinecap="round">
          <line x1="7" y1="26" x2="25" y2="26" />
        </g>
      )}
    </svg>
  );
};

export const SchoolWeatherStrip: React.FC<SchoolWeatherStripProps> = ({
  geofenceLat,
  geofenceLng,
  checkoutTimeStr,
  institutionName,
}) => {
  const storeSettings = useSettingsStore((s) => s.settings);
  const resolvedLat = geofenceLat ?? storeSettings.geofence_lat;
  const resolvedLng = geofenceLng ?? storeSettings.geofence_lng;
  const resolvedInstitution = institutionName || storeSettings.institution_name || 'Area Sekolah';

  const isFriday = getJakartaDayOfWeek() === 5;
  const fallbackCheckoutStr = isFriday
    ? storeSettings.friday_checkout_start || CONSTANTS.DEFAULTS.FRIDAY_CHECKOUT_START
    : storeSettings.work_checkout_start || CONSTANTS.DEFAULTS.WORK_CHECKOUT_START;
  const effectiveCheckoutStr = checkoutTimeStr || fallbackCheckoutStr;
  const checkoutHour = parseInt(String(effectiveCheckoutStr).slice(0, 2), 10) || (isFriday ? 11 : 13);

  const [weather, setWeather] = useState<SchoolWeatherData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isDetailOpen, setIsDetailOpen] = useState<boolean>(false);

  const loadWeather = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) setIsRefreshing(true);
      try {
        const res = await WeatherService.getSchoolWeather({
          rawLat: resolvedLat,
          rawLng: resolvedLng,
          checkoutHour,
          forceRefresh,
        });
        if (res) setWeather(res);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [resolvedLat, resolvedLng, checkoutHour]
  );

  useEffect(() => {
    loadWeather(false);
    if (typeof document === 'undefined') return;
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadWeather(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [loadWeather]);

  useEffect(() => {
    if (!isDetailOpen) return;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsDetailOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [isDetailOpen]);

  // 1. Loading Skeleton (identical vertical rhythm so zero CLS layout jump)
  if (isLoading && !weather) {
    return (
      <div
        aria-busy="true"
        aria-label="Memuat prakiraan cuaca sekolah"
        className="w-full bg-white border border-slate-200 rounded-2xl px-3.5 py-2.5 sm:px-4 flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-slate-100 animate-pulse shrink-0" />
          <div className="space-y-1.5">
            <div className="w-32 h-3.5 rounded bg-slate-100 animate-pulse" />
            <div className="w-24 h-2.5 rounded bg-slate-100 animate-pulse" />
          </div>
        </div>
        <div className="w-24 h-7 rounded-lg bg-slate-100 animate-pulse shrink-0" />
      </div>
    );
  }

  // 2. Offline / Unavailable Graceful State (zero red error alarms, tap to retry)
  if (!weather) {
    return (
      <button
        type="button"
        onClick={() => loadWeather(true)}
        disabled={isRefreshing}
        className="w-full min-h-11 bg-white hover:bg-slate-50 border border-slate-200 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
            <WeatherVectorIcon category="PARTLY_CLOUDY" className="w-5 h-5" />
          </div>
          <span className="text-xs font-medium text-slate-600 truncate">
            Prakiraan cuaca area sekolah sedang offline
          </span>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0D5C46] shrink-0">
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>Muat</span>
        </span>
      </button>
    );
  }

  const isRainAlert =
    weather.checkoutWindow.isRainExpected ||
    weather.current.category === 'RAIN' ||
    weather.current.category === 'STORM' ||
    weather.current.category === 'DRIZZLE';

  const statusPillText =
    weather.current.category === 'RAIN' || weather.current.category === 'STORM'
      ? `Hujan • ${weather.current.humidityPct}%`
      : weather.checkoutWindow.isRainExpected
      ? `Pulang Hujan ${weather.checkoutWindow.maxRainProbability}%`
      : `Min ${weather.minTempC}° / ${weather.maxTempC}°`;

  const updatedWibLabel = (() => {
    try {
      return (
        new Date(weather.fetchedAt)
          .toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Jakarta',
          })
          .replace(':', '.') + ' WIB'
      );
    } catch {
      return 'Hari ini';
    }
  })();

  return (
    <>
      {/* ── COMPACT INLINE WEATHER STRIP ───────────────────────────────────────── */}
      <button
        type="button"
        onClick={() => setIsDetailOpen(true)}
        aria-label={`Cuaca area sekolah ${weather.current.conditionLabel} ${weather.current.temperatureC} derajat Celsius. Ketuk untuk detail prakiraan per jam.`}
        className="w-full bg-white hover:bg-slate-50/70 border border-slate-200 hover:border-slate-300 rounded-2xl px-3.5 py-3 sm:px-4 space-y-2 text-left transition-colors active:scale-[0.995] cursor-pointer"
      >
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-center shrink-0">
              <WeatherVectorIcon
                category={weather.current.category}
                isDay={weather.current.isDay}
                className="w-6.5 h-6.5"
              />
            </div>

            <div className="min-w-0 flex items-baseline gap-2 flex-wrap">
              <span className="text-base sm:text-lg font-bold text-[#0F172A] tabular-nums leading-none shrink-0">
                {weather.current.temperatureC}&deg;C
              </span>
              <span className="text-sm font-bold text-[#0F172A] leading-snug">
                {weather.current.conditionLabel}
              </span>
            </div>
          </div>

          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <p className="text-xs text-slate-600 font-medium leading-snug min-w-0">
            {isRainAlert
              ? weather.advisoryHeadline
              : `Terasa ${weather.current.feelsLikeC}° • Kelembapan ${weather.current.humidityPct}%`}
          </p>

          <span
            className={`px-2 py-0.5 rounded-lg text-xs font-semibold tabular-nums border inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
              isRainAlert
                ? 'bg-sky-50 text-sky-900 border-sky-200'
                : 'bg-slate-50 text-slate-700 border-slate-200'
            }`}
          >
            {isRainAlert && <Umbrella className="w-3 h-3 text-sky-700 shrink-0" />}
            <span>{statusPillText}</span>
          </span>
        </div>
      </button>

      {/* ── FULL-SCREEN MOBILE (100dvh) / DESKTOP WEATHER DETAIL SHEET ────────── */}
      {isDetailOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 md:p-4 md:backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="school-weather-sheet-title"
        >
          <div
            className="fixed inset-0 hidden md:block"
            onClick={() => setIsDetailOpen(false)}
            aria-hidden="true"
          />

          <div className="relative w-full h-dvh md:h-auto md:max-h-[90dvh] md:max-w-lg bg-[#F8FAFC] rounded-none md:rounded-2xl border-0 md:border md:border-slate-200 shadow-2xl flex flex-col overflow-hidden z-10">
            {/* 1. STICKY HEADER */}
            <header className="h-14 sm:h-16 px-4 bg-white border-b border-slate-200 flex items-center justify-between shrink-0 sticky top-0 z-20 pt-[env(safe-area-inset-top)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setIsDetailOpen(false)}
                  aria-label="Kembali ke dashboard"
                  className="w-11 h-11 -ml-1.5 rounded-xl flex items-center justify-center text-slate-700 hover:bg-slate-100 active:scale-95 transition-all cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-5 h-5 md:hidden" />
                  <X className="w-5 h-5 hidden md:block" />
                </button>
                <div className="min-w-0">
                  <h3
                    id="school-weather-sheet-title"
                    className="text-sm sm:text-base font-bold text-[#0F172A] truncate leading-tight"
                  >
                    Prakiraan Cuaca Sekolah
                  </h3>
                  <p className="text-[11px] text-slate-500 font-medium truncate">
                    {resolvedInstitution} &bull; Update {updatedWibLabel}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => loadWeather(true)}
                disabled={isRefreshing}
                aria-label="Perbarui data cuaca"
                className="w-11 h-11 rounded-xl flex items-center justify-center text-[#0D5C46] hover:bg-emerald-50 active:scale-95 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              >
                <RefreshCw className={`w-4.5 h-4.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              </button>
            </header>

            {/* 2. SCROLLABLE WORKSPACE */}
            <main className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-4">
              <div className="w-full max-w-lg mx-auto space-y-4">
                {/* Current Hero Card */}
                <section className="bg-[#0D5C46] text-white rounded-2xl p-4 sm:p-5 border border-[#094736] space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-100">
                        <Navigation className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Koordinat Sekolah ({weather.lat.toFixed(3)}, {weather.lng.toFixed(3)})</span>
                      </span>
                      <div className="flex items-baseline gap-2.5">
                        <span className="text-4xl font-bold tracking-tight tabular-nums leading-none">
                          {weather.current.temperatureC}&deg;C
                        </span>
                        <span className="text-sm font-semibold text-emerald-100">
                          {weather.minTempC}&deg; / {weather.maxTempC}&deg;
                        </span>
                      </div>
                      <p className="text-sm font-bold text-white">{weather.current.conditionLabel}</p>
                    </div>

                    <div className="w-16 h-16 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                      <WeatherVectorIcon
                        category={weather.current.category}
                        isDay={weather.current.isDay}
                        className="w-11 h-11"
                      />
                    </div>
                  </div>

                  {/* 3 Clean Metrics Grid */}
                  <div className="grid grid-cols-3 divide-x divide-white/15 bg-[#094736] rounded-xl py-2.5 px-2 text-center">
                    <div>
                      <p className="text-[10px] font-medium text-emerald-100 flex items-center justify-center gap-1">
                        <Droplets className="w-3 h-3" />
                        <span>Lembap</span>
                      </p>
                      <p className="text-xs sm:text-sm font-bold text-white tabular-nums mt-0.5">
                        {weather.current.humidityPct}%
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-medium text-emerald-100 flex items-center justify-center gap-1">
                        <Wind className="w-3 h-3" />
                        <span>Angin</span>
                      </p>
                      <p className="text-xs sm:text-sm font-bold text-white tabular-nums mt-0.5">
                        {weather.current.windKmh} km/j
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-medium text-emerald-100 flex items-center justify-center gap-1">
                        <Umbrella className="w-3 h-3" />
                        <span>Curah Hujan</span>
                      </p>
                      <p className="text-xs sm:text-sm font-bold text-white tabular-nums mt-0.5">
                        {weather.current.precipitationMm.toFixed(1)} mm
                      </p>
                    </div>
                  </div>
                </section>

                {/* Commute Split: Jam Masuk vs Jam Pulang */}
                <section className="grid grid-cols-2 gap-3">
                  {[weather.arrivalWindow, weather.checkoutWindow].map((win) => (
                    <div
                      key={win.label}
                      className={`p-3.5 rounded-2xl border space-y-1.5 ${
                        win.isRainExpected
                          ? 'bg-sky-50/70 border-sky-200'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#0F172A]">{win.label}</span>
                        <WeatherVectorIcon category={win.dominantCategory} className="w-5 h-5 shrink-0" />
                      </div>
                      <p className="text-[11px] font-medium text-slate-500 tabular-nums">
                        {win.windowLabel}
                      </p>
                      <p className="text-xs font-bold text-[#0F172A] pt-0.5">
                        {win.dominantLabel} &bull; {win.avgTemperatureC}&deg;
                      </p>
                      <p
                        className={`text-[11px] font-semibold tabular-nums ${
                          win.isRainExpected ? 'text-sky-800' : 'text-slate-600'
                        }`}
                      >
                        Peluang hujan {win.maxRainProbability}%
                      </p>
                    </div>
                  ))}
                </section>

                {/* Practical Advisory Strip */}
                <section
                  className={`p-3.5 rounded-2xl border space-y-1 ${
                    isRainAlert
                      ? 'bg-amber-50 border-amber-200 text-amber-950'
                      : 'bg-white border-slate-200 text-[#0F172A]'
                  }`}
                >
                  <h4 className="text-xs font-bold">{weather.advisoryHeadline}</h4>
                  <p className="text-xs text-slate-600 leading-relaxed font-normal">
                    {weather.advisoryDetail}
                  </p>
                </section>

                {/* Hourly Forecast Strip */}
                <section className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-[#0F172A]">
                      Prakiraan Per Jam Hari Ini
                    </h4>
                    <span className="text-[11px] text-slate-500 font-medium">Geser &rarr;</span>
                  </div>

                  <div className="flex gap-2 overflow-x-auto pb-1 snap-x">
                    {weather.hourlyToday.map((pt) => (
                      <div
                        key={pt.hour}
                        className={`snap-start shrink-0 w-16 rounded-xl p-2 border flex flex-col items-center gap-1.5 text-center ${
                          pt.isCurrentHour
                            ? 'bg-emerald-50 border-[#0D5C46]'
                            : pt.isCheckoutWindow || pt.isArrivalWindow
                            ? 'bg-slate-50 border-slate-200'
                            : 'bg-white border-slate-200/80'
                        }`}
                      >
                        <span
                          className={`text-[11px] tabular-nums font-bold ${
                            pt.isCurrentHour ? 'text-[#0D5C46]' : 'text-slate-600'
                          }`}
                        >
                          {pt.isCurrentHour ? 'Kini' : pt.timeLabel}
                        </span>
                        <WeatherVectorIcon
                          category={pt.category}
                          isDay={pt.hour >= 6 && pt.hour < 18}
                          className="w-6 h-6"
                        />
                        <span className="text-xs font-bold text-[#0F172A] tabular-nums">
                          {pt.temperatureC}&deg;
                        </span>
                        <span
                          className={`text-[10px] font-semibold tabular-nums ${
                            pt.rainProbability >= 60 ? 'text-sky-700' : 'text-slate-400'
                          }`}
                        >
                          {pt.rainProbability}%
                        </span>
                      </div>
                    ))}
                  </div>
                </section>

                <p className="text-[11px] text-slate-500 text-center leading-relaxed px-2">
                  Sumber Open-Meteo (gratis &amp; diperbarui otomatis tiap 20 menit di perangkat tanpa membebani kuota database).
                </p>
              </div>
            </main>

            {/* 3. STICKY BOTTOM ACTION BAR (THUMB ZONE) */}
            <footer className="bg-white border-t border-slate-200 px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))] shrink-0">
              <div className="w-full max-w-lg mx-auto grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => loadWeather(true)}
                  disabled={isRefreshing}
                  className="min-h-11 px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#0F172A] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                  <span>{isRefreshing ? 'Memuat...' : 'Segarkan'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsDetailOpen(false)}
                  className="min-h-11 px-4 rounded-xl bg-[#0D5C46] hover:bg-[#094736] text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </footer>
          </div>
        </div>
      )}
    </>
  );
};
