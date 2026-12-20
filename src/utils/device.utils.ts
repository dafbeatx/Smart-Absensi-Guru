/**
 * SMART ABSENSI GURU - DEVICE FINGERPRINT & CLASSIFICATION UTILITIES
 *
 * Manages resilient device identity (localStorage <-> IndexedDB mirror),
 * CSPRNG UUID generation, and Mobile Attendance vs Desktop Workstation detection
 * including Chrome "Desktop site" spoofing heuristics on smartphones.
 */

export type DeviceAttendanceCategory = 'MOBILE_ATTENDANCE' | 'DESKTOP_WORKSTATION';
export type ClientDevicePlatform =
  | 'ANDROID_APK'
  | 'ANDROID_PWA'
  | 'IOS_PWA'
  | 'MOBILE_WEB'
  | 'DESKTOP_WEB'
  | 'ELECTRON'
  | 'NODE_TEST';

export interface NativeContainerInfo {
  isNative: boolean;
  type: 'android' | 'windows' | 'none';
  platformHeader: 'android-capacitor' | 'electron-desktop' | '';
  label: string;
}

export interface ClientDeviceClassification {
  category: DeviceAttendanceCategory;
  platform: ClientDevicePlatform;
  osLabel: string;
  modelLabel: string;
  isDesktopSiteOnMobile: boolean;
  desktopSiteWarning?: string;
}

export interface ClientDeviceMetadata extends ClientDeviceClassification {
  deviceUUID: string;
  deviceModel: string;
}

const STORAGE_KEY = 'smart_absensi_device_uuid';
const IDB_NAME = 'smart_absensi_device_identity_db';
const IDB_STORE = 'kv';
const IDB_KEY = 'device_uuid';

const INVALID_UUID_PLACEHOLDERS = new Set([
  'DEV_UUID',
  'web_mobile_device',
  'offline_pwa_sync',
  'undefined',
  'null',
]);

let idbSyncStarted = false;

export function isValidDeviceUUID(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length < 10 || trimmed.length > 128) return false;
  return !INVALID_UUID_PLACEHOLDERS.has(trimmed);
}

/**
 * Generates a cryptographically strong UUID v4 using Web Crypto API when available.
 */
export function generateSecureDeviceUUID(): string {
  if (typeof crypto !== 'undefined') {
    if (typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    if (typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
  }
  const timeHex = Date.now().toString(16).padStart(12, '0').slice(-12);
  return `00000000-0000-4000-8000-${timeHex}`;
}

function safeReadLocalDeviceUUID(): string | null {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
      return null;
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    return isValidDeviceUUID(raw) ? raw.trim() : null;
  } catch {
    return null;
  }
}

function safeWriteLocalDeviceUUID(uuid: string): void {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(STORAGE_KEY, uuid);
    }
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

function openIdentityDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readMirrorUUIDFromIdb(): Promise<string | null> {
  const db = await openIdentityDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => {
        const val = req.result;
        db.close();
        resolve(isValidDeviceUUID(val) ? val.trim() : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function writeMirrorUUIDToIdb(uuid: string): Promise<void> {
  const db = await openIdentityDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(uuid, IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

/**
 * Reconciles device_uuid across localStorage and IndexedDB mirror.
 * If localStorage was cleared while IndexedDB still holds the original UUID,
 * the original UUID is restored automatically into localStorage and passed to onRecovered.
 */
export async function reconcilePersistentDeviceUUID(onRecovered?: (uuid: string) => void): Promise<string> {
  if (typeof localStorage === 'undefined') {
    return 'node_dev_uuid_1001';
  }

  const localUuid = safeReadLocalDeviceUUID();
  const idbUuid = await readMirrorUUIDFromIdb();

  if (idbUuid && (!localUuid || localUuid !== idbUuid)) {
    // Prefer existing IndexedDB mirror if localStorage was wiped and recreated in same startup tick
    if (!localUuid) {
      safeWriteLocalDeviceUUID(idbUuid);
      onRecovered?.(idbUuid);
      return idbUuid;
    }
  }

  if (localUuid) {
    if (idbUuid !== localUuid) {
      await writeMirrorUUIDToIdb(localUuid);
    }
    return localUuid;
  }

  const fresh = generateSecureDeviceUUID();
  safeWriteLocalDeviceUUID(fresh);
  await writeMirrorUUIDToIdb(fresh);
  return fresh;
}

export const getOrCreateDeviceUUID = (): string => {
  if (typeof localStorage === 'undefined') {
    return 'node_dev_uuid_1001';
  }
  const existing = safeReadLocalDeviceUUID();
  if (existing) {
    if (!idbSyncStarted && typeof indexedDB !== 'undefined') {
      idbSyncStarted = true;
      void writeMirrorUUIDToIdb(existing);
    }
    return existing;
  }

  const fresh = generateSecureDeviceUUID();
  safeWriteLocalDeviceUUID(fresh);
  if (typeof indexedDB !== 'undefined') {
    void writeMirrorUUIDToIdb(fresh);
  }
  return fresh;
};

/**
 * Detects whether the app is running inside Capacitor Android APK or Electron Desktop EXE.
 */
export const detectNativeContainer = (): NativeContainerInfo => {
  if (typeof window === 'undefined') {
    return { isNative: false, type: 'none', platformHeader: '', label: '' };
  }

  const isFile = window.location.protocol === 'file:';
  const isCapacitorScheme = window.location.protocol === 'capacitor:' || window.location.protocol === 'ionic:';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const isCapacitorNative = Boolean((window as any).Capacitor?.isNativePlatform?.());
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const isElectron = isFile || /electron/i.test(navigator.userAgent) || Boolean((window as any).electronAPI?.isDesktop);
  const isAndroidContainer =
    isCapacitorScheme ||
    isCapacitorNative ||
    (window.location.hostname === 'localhost' && /android/i.test(navigator.userAgent));

  if (isElectron) {
    return {
      isNative: true,
      type: 'windows',
      platformHeader: 'electron-desktop',
      label: 'Aplikasi Desktop SAGA',
    };
  }
  if (isAndroidContainer) {
    return {
      isNative: true,
      type: 'android',
      platformHeader: 'android-capacitor',
      label: 'HP Android (APK SAGA)',
    };
  }

  return { isNative: false, type: 'none', platformHeader: '', label: '' };
};

function extractAndroidDeviceHint(ua: string): string | null {
  const match = ua.match(/Android\s+[\d.]+;\s*([^;)]+)/i);
  if (!match || !match[1]) return null;
  const candidate = match[1].replace(/\s+Build\/.*$/i, '').trim();
  if (!candidate || candidate.toUpperCase() === 'K' || candidate.length < 3) {
    return null;
  }
  return candidate.slice(0, 40);
}

/**
 * Classifies the client device accurately into Mobile Attendance vs Desktop Workstation,
 * including detecting Chrome on Android when "Desktop site" mode is accidentally enabled.
 */
export const classifyClientDevice = (): ClientDeviceClassification => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      category: 'MOBILE_ATTENDANCE',
      platform: 'NODE_TEST',
      osLabel: 'Node.js Test',
      modelLabel: 'Perangkat Web Test',
      isDesktopSiteOnMobile: false,
    };
  }

  const ua = navigator.userAgent || '';
  const nativeInfo = detectNativeContainer();

  if (nativeInfo.type === 'windows') {
    return {
      category: 'DESKTOP_WORKSTATION',
      platform: 'ELECTRON',
      osLabel: 'Windows / Electron',
      modelLabel: 'Laptop / PC Desktop (Aplikasi SAGA)',
      isDesktopSiteOnMobile: false,
    };
  }

  if (nativeInfo.type === 'android') {
    const modelHint = extractAndroidDeviceHint(ua);
    return {
      category: 'MOBILE_ATTENDANCE',
      platform: 'ANDROID_APK',
      osLabel: 'Android',
      modelLabel: modelHint ? `${modelHint} (APK SAGA)` : 'HP Android (APK SAGA)',
      isDesktopSiteOnMobile: false,
    };
  }

  // User-Agent Client Hints check
  const uaDataMobile = Boolean(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (navigator as any).userAgentData?.mobile
  );

  if (/android/i.test(ua)) {
    const modelHint = extractAndroidDeviceHint(ua);
    return {
      category: 'MOBILE_ATTENDANCE',
      platform: 'ANDROID_PWA',
      osLabel: 'Android',
      modelLabel: modelHint ? `${modelHint} (Chrome/PWA)` : 'HP Android (Browser/PWA)',
      isDesktopSiteOnMobile: false,
    };
  }

  if (/iPhone|iPad|iPod/i.test(ua)) {
    const isIpad = /iPad/i.test(ua);
    return {
      category: 'MOBILE_ATTENDANCE',
      platform: 'IOS_PWA',
      osLabel: 'iOS',
      modelLabel: isIpad ? 'iPad (Safari/PWA)' : 'iPhone (Safari/PWA)',
      isDesktopSiteOnMobile: false,
    };
  }

  if (uaDataMobile || /Mobile|HarmonyOS/i.test(ua)) {
    return {
      category: 'MOBILE_ATTENDANCE',
      platform: 'MOBILE_WEB',
      osLabel: 'Mobile OS',
      modelLabel: 'HP / Perangkat Seluler (Browser)',
      isDesktopSiteOnMobile: false,
    };
  }

  // Detect Chrome Android "Situs desktop" / Desktop site spoofing:
  // UA says Linux x86_64 or Windows/Mac, yet pointer is strictly coarse touch (no fine mouse) on compact physical screen.
  const hasCoarsePointer = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
  const hasFinePointer = Boolean(window.matchMedia?.('(any-pointer: fine)').matches);
  const touchPoints = typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0;
  const minScreenPx =
    typeof window.screen !== 'undefined'
      ? Math.min(window.screen.width || 9999, window.screen.height || 9999)
      : 9999;

  const isDesktopSiteOnMobile =
    hasCoarsePointer && !hasFinePointer && touchPoints > 1 && minScreenPx <= 600;

  let osLabel = 'Desktop OS';
  if (/Windows/i.test(ua)) osLabel = 'Windows';
  else if (/Macintosh|Mac OS/i.test(ua)) osLabel = 'macOS';
  else if (/CrOS/i.test(ua)) osLabel = 'ChromeOS';
  else if (/Linux/i.test(ua)) osLabel = 'Linux';

  if (isDesktopSiteOnMobile) {
    return {
      category: 'DESKTOP_WORKSTATION',
      platform: 'DESKTOP_WEB',
      osLabel: `${osLabel} (Mode Situs Desktop di HP)`,
      modelLabel: 'Browser HP (Mode Situs Desktop Aktif)',
      isDesktopSiteOnMobile: true,
      desktopSiteWarning:
        'Browser HP Anda terlihat mengaktifkan mode "Situs desktop". Matikan centang "Situs desktop" pada menu titik tiga browser agar presensi QR & Sidik Jari berjalan normal.',
    };
  }

  return {
    category: 'DESKTOP_WORKSTATION',
    platform: 'DESKTOP_WEB',
    osLabel,
    modelLabel: `Laptop / PC (${osLabel})`,
    isDesktopSiteOnMobile: false,
  };
};

export const getDeviceModelString = (): string => {
  return classifyClientDevice().modelLabel;
};

export const getClientDeviceMetadata = (explicitUuid?: string | null): ClientDeviceMetadata => {
  const classification = classifyClientDevice();
  const deviceUUID = isValidDeviceUUID(explicitUuid) ? explicitUuid.trim() : getOrCreateDeviceUUID();
  return {
    ...classification,
    deviceUUID,
    deviceModel: classification.modelLabel,
  };
};
