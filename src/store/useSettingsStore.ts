import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SystemSettings } from '../types/database.types';
import { CONSTANTS } from '../config/constants';
import { ProviderFactory } from '../providers/provider-factory';

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  app_name: 'Smart Absensi Guru',
  institution_name: 'SMP Terpadu Al-Ittihadiyah & SMA Terpadu As Salaam',
  work_checkin_start: CONSTANTS.DEFAULTS.WORK_CHECKIN_START,
  work_checkin_end: CONSTANTS.DEFAULTS.WORK_CHECKIN_END,
  work_checkout_start: CONSTANTS.DEFAULTS.WORK_CHECKOUT_START,
  friday_checkout_start: CONSTANTS.DEFAULTS.FRIDAY_CHECKOUT_START,
  saturday_is_holiday: CONSTANTS.DEFAULTS.SATURDAY_IS_HOLIDAY,
  sunday_is_holiday: CONSTANTS.DEFAULTS.SUNDAY_IS_HOLIDAY,
  geofence_lat: CONSTANTS.DEFAULTS.GEOFENCE_LAT,
  geofence_lng: CONSTANTS.DEFAULTS.GEOFENCE_LNG,
  geofence_radius: CONSTANTS.DEFAULTS.GEOFENCE_RADIUS_METERS,
  reminder_checkin_time: CONSTANTS.DEFAULTS.REMINDER_CHECKIN_TIME,
  reminder_checkin_enabled: CONSTANTS.DEFAULTS.REMINDER_CHECKIN_ENABLED,
  reminder_checkout_time: CONSTANTS.DEFAULTS.REMINDER_CHECKOUT_TIME,
  reminder_friday_checkout_time: CONSTANTS.DEFAULTS.REMINDER_FRIDAY_CHECKOUT_TIME,
  reminder_checkout_enabled: CONSTANTS.DEFAULTS.REMINDER_CHECKOUT_ENABLED,
  reminder_early_checkout_enabled: CONSTANTS.DEFAULTS.REMINDER_EARLY_CHECKOUT_ENABLED,
  auto_attendance_enabled: CONSTANTS.DEFAULTS.AUTO_ATTENDANCE_ENABLED,
  auto_checkout_enabled: CONSTANTS.DEFAULTS.AUTO_CHECKOUT_ENABLED,
  auto_checkin_mode: CONSTANTS.DEFAULTS.AUTO_CHECKIN_MODE,
  auto_checkout_time_mode: CONSTANTS.DEFAULTS.AUTO_CHECKOUT_TIME_MODE,
  auto_checkout_custom_time: CONSTANTS.DEFAULTS.AUTO_CHECKOUT_CUSTOM_TIME,
  auto_checkout_custom_friday_time: CONSTANTS.DEFAULTS.AUTO_CHECKOUT_CUSTOM_FRIDAY_TIME,
  auto_checkout_trigger_time: CONSTANTS.DEFAULTS.AUTO_CHECKOUT_TRIGGER_TIME,
  auto_checkin_time_min: CONSTANTS.DEFAULTS.AUTO_CHECKIN_TIME_MIN,
  auto_checkin_time_max: CONSTANTS.DEFAULTS.AUTO_CHECKIN_TIME_MAX,
  auto_checkin_points: CONSTANTS.DEFAULTS.AUTO_CHECKIN_POINTS,
  auto_checkout_points: CONSTANTS.DEFAULTS.AUTO_CHECKOUT_POINTS,
  auto_attendance_skip_holidays: CONSTANTS.DEFAULTS.AUTO_ATTENDANCE_SKIP_HOLIDAYS,
  auto_attendance_skip_leaves: CONSTANTS.DEFAULTS.AUTO_ATTENDANCE_SKIP_LEAVES,
  auto_attendance_allow_override_scan: CONSTANTS.DEFAULTS.AUTO_ATTENDANCE_ALLOW_OVERRIDE_SCAN,
  auto_attendance_allow_override_leave: CONSTANTS.DEFAULTS.AUTO_ATTENDANCE_ALLOW_OVERRIDE_LEAVE,
  auto_checkout_preserve_checkin_source: CONSTANTS.DEFAULTS.AUTO_CHECKOUT_PRESERVE_CHECKIN_SOURCE,
};

export interface SettingsState {
  settings: SystemSettings;
  isLoading: boolean;
  isLoaded: boolean;
  loadSettings: (force?: boolean) => Promise<SystemSettings>;
  updateSettings: (newSettings: SystemSettings, token?: string) => Promise<boolean>;
  setSettingsLocally: (settings: Partial<SystemSettings>, options?: { silent?: boolean }) => void;
}

const safeLocalStorage = {
  getItem: (key: string): string | null => {
    try {
      if (typeof window !== 'undefined' && typeof localStorage !== 'undefined' && localStorage?.getItem) {
        return localStorage.getItem(key);
      }
    } catch {
      // ignore
    }
    return null;
  },
  setItem: (key: string, value: string): void => {
    try {
      if (typeof window !== 'undefined' && typeof localStorage !== 'undefined' && localStorage?.setItem) {
        localStorage.setItem(key, value);
      }
    } catch {
      // ignore
    }
  },
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      settings: DEFAULT_SYSTEM_SETTINGS,
      isLoading: false,
      isLoaded: false,

      loadSettings: async (force = false): Promise<SystemSettings> => {
        // Return existing loaded settings if not forced
        if (get().isLoaded && !force) {
          return get().settings;
        }

        set({ isLoading: true });

        // 1. Try local cache only on initial cold boot (avoid flashing stale data during forced remote refresh)
        if (!force || !get().isLoaded) {
          const cached = safeLocalStorage.getItem('smart_absensi_system_settings');
          if (cached) {
            try {
              const parsed = JSON.parse(cached);
              set((state) => ({
                settings: { ...state.settings, ...parsed },
                isLoaded: true,
              }));
              if (parsed.app_name && typeof document !== 'undefined') {
                document.title = parsed.app_name;
              }
            } catch (e) {
              console.warn('Failed to parse cached system settings:', e);
            }
          }
        }

        // 2. Fetch authoritative settings from backend/database (forceRefresh bypasses provider cache)
        try {
          const provider = ProviderFactory.getProvider();
          const remote = await provider.getSettings(force);
          if (remote) {
            const prevSerialized = JSON.stringify(get().settings);
            const merged: SystemSettings = {
              ...get().settings,
              ...remote,
              app_name: remote.app_name || get().settings.app_name,
              institution_name: remote.institution_name || get().settings.institution_name,
            };

            set({
              settings: merged,
              isLoaded: true,
              isLoading: false,
            });

            safeLocalStorage.setItem('smart_absensi_system_settings', JSON.stringify(merged));
            if (merged.app_name && typeof document !== 'undefined') {
              document.title = merged.app_name;
            }

            if (typeof window !== 'undefined' && JSON.stringify(merged) !== prevSerialized) {
              try {
                window.dispatchEvent(
                  new CustomEvent('smart_absensi_settings_updated', {
                    detail: { ...merged, _source: 'remote_sync' },
                  })
                );
              } catch {
                window.dispatchEvent(new Event('smart_absensi_settings_updated'));
              }
            }

            return merged;
          }
        } catch (err) {
          console.warn('Failed to fetch remote system settings, using cache:', err);
        }

        set({ isLoading: false, isLoaded: true });
        return get().settings;
      },

      updateSettings: async (newSettings: SystemSettings, token = ''): Promise<boolean> => {
        set({ isLoading: true });

        const merged: SystemSettings = {
          ...get().settings,
          ...newSettings,
        };

        // 1. Update in-memory and local storage immediately
        set({ settings: merged, isLoading: false, isLoaded: true });

        safeLocalStorage.setItem('smart_absensi_system_settings', JSON.stringify(merged));
        if (merged.app_name && typeof document !== 'undefined') {
          document.title = merged.app_name;
        }

        if (typeof window !== 'undefined') {
          // Broadcast to other components and tabs
          try {
            window.dispatchEvent(
              new CustomEvent('smart_absensi_settings_updated', {
                detail: merged,
              })
            );
          } catch {
            window.dispatchEvent(new Event('smart_absensi_settings_updated'));
          }
        }

        // 2. Persist to backend provider
        try {
          const provider = ProviderFactory.getProvider();
          await provider.updateSettings(merged, token);
          return true;
        } catch (err) {
          console.error('Failed to persist settings to backend provider:', err);
          throw err;
        }
      },

      setSettingsLocally: (partial: Partial<SystemSettings>, options?: { silent?: boolean }) => {
        const current = get().settings;
        const merged = { ...current, ...partial };
        const prevSerialized = JSON.stringify(current);
        const nextSerialized = JSON.stringify(merged);
        if (prevSerialized === nextSerialized) {
          return;
        }
        set({ settings: merged });
        safeLocalStorage.setItem('smart_absensi_system_settings', nextSerialized);
        if (merged.app_name && typeof document !== 'undefined') {
          document.title = merged.app_name;
        }
        if (!options?.silent && typeof window !== 'undefined') {
          try {
            window.dispatchEvent(
              new CustomEvent('smart_absensi_settings_updated', {
                detail: { ...merged, _source: 'local_sync' },
              })
            );
          } catch {
            window.dispatchEvent(new Event('smart_absensi_settings_updated'));
          }
        }
      },
    }),
    {
      name: 'smart_absensi_system_settings_store',
      partialize: (state) => ({ settings: state.settings }),
    }
  )
);

// Global Cross-Tab & Event Listener Setup
if (typeof window !== 'undefined') {
  const syncHandler = () => {
    const raw = safeLocalStorage.getItem('smart_absensi_system_settings');
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        useSettingsStore.setState((prev) => ({
          settings: { ...prev.settings, ...parsed },
          isLoaded: true,
        }));
        if (parsed.app_name && typeof document !== 'undefined') {
          document.title = parsed.app_name;
        }
      } catch {
        // ignore
      }
    }
  };

  window.addEventListener('smart_absensi_settings_updated', syncHandler);
  window.addEventListener('storage', (e) => {
    if (e.key === 'smart_absensi_system_settings') {
      syncHandler();
    }
  });
}

let realtimeSyncCleanup: (() => void) | null = null;
let lastCrossDeviceSyncMs = 0;

/**
 * Mengaktifkan sinkronisasi pengaturan global lintas tab (BroadcastChannel / storage / focus)
 * dengan cooldown 30 menit agar hemat Supabase system_settings egress & Log Ingestion.
 */
export function initSettingsRealtimeSync(): () => void {
  if (typeof window === 'undefined') return () => {};
  if (realtimeSyncCleanup) return realtimeSyncCleanup;

  const SETTINGS_VISIBILITY_THROTTLE_MS = 1800000; // 30 minutes cooldown to protect system_settings egress
  const triggerRemoteRefresh = (bypassThrottle = false) => {
    const now = Date.now();
    if (!bypassThrottle && now - lastCrossDeviceSyncMs < SETTINGS_VISIBILITY_THROTTLE_MS) return;
    lastCrossDeviceSyncMs = now;
    void useSettingsStore.getState().loadSettings(bypassThrottle);
  };

  let unsubscribeProvider: (() => void) | undefined;
  try {
    const provider = ProviderFactory.getProvider();
    if (typeof provider.subscribeToSettingsUpdates === 'function') {
      unsubscribeProvider = provider.subscribeToSettingsUpdates(() => {
        triggerRemoteRefresh(false);
      });
    }
  } catch (err) {
    console.warn('Failed initializing settings sync subscription:', err);
  }

  const handleVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      triggerRemoteRefresh(false);
    }
  };
  const handleOnline = () => {
    triggerRemoteRefresh(false);
  };

  window.addEventListener('online', handleOnline);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility);
  }

  const cleanup = () => {
    if (unsubscribeProvider) unsubscribeProvider();
    window.removeEventListener('online', handleOnline);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibility);
    }
    if (realtimeSyncCleanup === cleanup) {
      realtimeSyncCleanup = null;
    }
  };

  realtimeSyncCleanup = cleanup;
  return cleanup;
}
