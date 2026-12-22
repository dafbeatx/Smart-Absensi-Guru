import { create } from 'zustand';

export type AppThemeMode = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'smart_absensi_theme_mode';

function readStoredThemeMode(): AppThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return raw === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function applyThemeToDocument(mode: AppThemeMode): void {
  if (typeof document === 'undefined') return;
  const isDark = mode === 'dark';
  const root = document.documentElement;
  root.classList.toggle('dark', isDark);
  root.dataset.theme = mode;
  root.style.colorScheme = isDark ? 'dark' : 'light';

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', isDark ? '#000000' : '#16a34a');
  }
}

export interface ThemeStoreState {
  theme: AppThemeMode;
  setTheme: (mode: AppThemeMode) => void;
  toggleTheme: () => void;
}

export const useThemeStore = create<ThemeStoreState>((set, get) => ({
  theme: readStoredThemeMode(),
  setTheme: (mode: AppThemeMode) => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(THEME_STORAGE_KEY, mode);
      }
    } catch {
      // ignore storage errors
    }
    applyThemeToDocument(mode);
    set({ theme: mode });
  },
  toggleTheme: () => {
    const next: AppThemeMode = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },
}));

export function initThemeSync(): () => void {
  const current = readStoredThemeMode();
  applyThemeToDocument(current);

  if (typeof window === 'undefined') return () => {};

  const handleStorage = (e: StorageEvent) => {
    if (e.key !== THEME_STORAGE_KEY) return;
    const synced: AppThemeMode = e.newValue === 'dark' ? 'dark' : 'light';
    applyThemeToDocument(synced);
    useThemeStore.setState({ theme: synced });
  };

  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener('storage', handleStorage);
  };
}
