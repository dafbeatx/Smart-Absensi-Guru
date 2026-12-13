import { APP_VERSION_CONFIG } from '../config/version.config';
import { useToastStore } from '../store/useToastStore';

export class AutoUpdateService {
  private static isChecking = false;
  private static updateTriggered = false;
  private static pendingUpdateAvailable = false;
  private static checkIntervalTimer: ReturnType<typeof setInterval> | null = null;
  private static unsavedGuards = new Map<string, () => boolean>();
  private static beforeReloadFlushers = new Map<string, () => void>();

  /**
   * Mendaftarkan penjaga perubahan belum tersimpan agar auto-reload tidak menimpa form aktif.
   */
  /**
   * Mendaftarkan callback sinkron untuk menyimpan draf lokal sebelum reload paksa (mis. chunk error).
   */
  public static registerBeforeReloadFlush(id: string, flushFn: () => void): () => void {
    this.beforeReloadFlushers.set(id, flushFn);
    return () => {
      this.beforeReloadFlushers.delete(id);
    };
  }

  /**
   * Menjalankan seluruh callback penyimpanan draf lokal sebelum browser dimuat ulang.
   */
  public static flushBeforeReload(): void {
    for (const flushFn of this.beforeReloadFlushers.values()) {
      try {
        flushFn();
      } catch {
        // Ignore flusher errors during emergency reload
      }
    }
  }

  public static registerUnsavedGuard(id: string, hasUnsavedFn: () => boolean): () => void {
    this.unsavedGuards.set(id, hasUnsavedFn);
    return () => {
      this.unsavedGuards.delete(id);
    };
  }

  /**
   * Mengecek apakah ada formulir/modal yang masih memiliki perubahan belum tersimpan.
   */
  public static hasUnsavedWork(): boolean {
    for (const guard of this.unsavedGuards.values()) {
      try {
        if (guard()) return true;
      } catch {
        // Ignore predicate errors from unmounting components
      }
    }
    return false;
  }

  /**
   * Menandakan apakah terdapat pembaruan versi yang menunggu untuk diterapkan.
   */
  public static hasPendingUpdate(): boolean {
    return this.pendingUpdateAvailable;
  }

  /**
   * Menjalankan reload yang tertunda segera setelah seluruh pekerjaan sudah tersimpan.
   */
  public static applyPendingUpdateIfClean(): void {
    if (this.pendingUpdateAvailable && !this.hasUnsavedWork()) {
      this.triggerAutoReload();
    }
  }

  /**
   * Initializes background version polling & visibilitychange listeners.
   */
  public static initAutoUpdateEngine(): void {
    if (typeof window === 'undefined') return;

    // 1. Initial check after 1 second on app launch
    setTimeout(() => {
      this.checkForUpdates();
    }, 1000);

    // 2. Periodic background polling every 15 seconds (only when visible & online to avoid offline noise)
    if (!this.checkIntervalTimer) {
      this.checkIntervalTimer = setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
        this.checkForUpdates();
      }, 15000);
    }

    // 3. Waking up screen / switching tabs on HP Mobile
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.checkForUpdates();
      }
    });

    // 4. Online reconnection event
    window.addEventListener('online', () => {
      this.checkForUpdates();
    });

    // 5. Global chunk / module import error recovery
    window.addEventListener('unhandledrejection', (event) => {
      const reasonStr = String(event.reason || '');
      if (
        reasonStr.includes('Failed to fetch dynamically imported module') ||
        reasonStr.includes('Importing a module script failed') ||
        reasonStr.includes('error loading dynamically imported module')
      ) {
        console.warn('[AutoUpdate] Stale JS chunk error detected. Force reloading application...');
        this.forceReloadWithCacheClear();
      }
    });
  }

  /**
   * Checks `/version.json` endpoint for a newer build_timestamp or build_id.
   */
  public static async checkForUpdates(): Promise<boolean> {
    if (this.isChecking || this.updateTriggered || typeof window === 'undefined') {
      return false;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return false;
    }

    this.isChecking = true;
    try {
      // Prevent browser cache when fetching version manifest
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });

      if (!res.ok) {
        this.isChecking = false;
        return false;
      }

      const remoteData = (await res.json()) as { version?: string; build_timestamp?: number };

      const hasNewVersion =
        (remoteData.build_timestamp && remoteData.build_timestamp > APP_VERSION_CONFIG.BUILD_TIMESTAMP) ||
        (remoteData.version && remoteData.version !== APP_VERSION_CONFIG.BUILD_ID);

      if (hasNewVersion) {
        this.triggerAutoReload();
        this.isChecking = false;
        return true;
      }
    } catch (err) {
      // Network offline or error ignored silently during background poll
      console.debug('[AutoUpdate] Version check fetch error:', err);
    } finally {
      this.isChecking = false;
    }

    return false;
  }

  /**
   * Displays notification and reloads the application with Service Worker cache purge.
   */
  public static triggerAutoReload(): void {
    if (this.updateTriggered) return;

    if (this.hasUnsavedWork()) {
      const alreadyDeferred = this.pendingUpdateAvailable;
      this.pendingUpdateAvailable = true;
      if (!alreadyDeferred) {
        try {
          useToastStore.getState().showToast(
            'info',
            'Pembaruan Sistem Menunggu',
            'Versi terbaru tersedia. Muat ulang otomatis ditunda sampai nilai Anda tersimpan.'
          );
        } catch (e) {
          console.warn('Toast display failed on deferred update trigger:', e);
        }
      }
      return;
    }

    this.pendingUpdateAvailable = false;
    this.updateTriggered = true;

    try {
      useToastStore.getState().showToast(
        'info',
        'Pembaruan Sistem Otomatis',
        'Versi terbaru aplikasi dari developer telah tersedia. Memperbarui otomatis...'
      );
    } catch (e) {
      console.warn('Toast display failed on update trigger:', e);
    }

    setTimeout(() => {
      this.forceReloadWithCacheClear();
    }, 1500);
  }

  /**
   * Purges Service Worker cache & reloads the window.
   */
  public static async forceReloadWithCacheClear(): Promise<void> {
    this.flushBeforeReload();
    try {
      if (typeof window !== 'undefined' && 'caches' in window) {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map((name) => caches.delete(name)));
      }
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const reg of registrations) {
          await reg.unregister();
        }
      }
    } catch (e) {
      console.warn('Failed clearing caches during force reload:', e);
    } finally {
      if (typeof window !== 'undefined') {
        window.location.reload();
      }
    }
  }
}
