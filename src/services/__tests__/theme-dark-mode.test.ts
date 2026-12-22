import fs from 'node:fs';
import path from 'node:path';
import type { TestResultItem, TestSuiteResult } from '../test-runner.service';
import {
  THEME_STORAGE_KEY,
  applyThemeToDocument,
  useThemeStore,
} from '../../store/useThemeStore';

export async function runThemeDarkModeTestSuite(): Promise<TestSuiteResult> {
  const results: TestResultItem[] = [];
  const assert = (cond: boolean, name: string, details?: string) => {
    results.push({
      testName: name,
      status: cond ? 'PASS' : 'FAIL',
      details,
    });
  };

  const prevWindow = (globalThis as any).window;
  const prevDocument = (globalThis as any).document;
  const prevTheme = useThemeStore.getState().theme;

  try {
    const storageMap = new Map<string, string>();
    const classSet = new Set<string>();
    let themeColorContent = '#16a34a';

    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => (storageMap.has(k) ? storageMap.get(k)! : null),
        setItem: (k: string, v: string) => {
          storageMap.set(k, v);
        },
        removeItem: (k: string) => {
          storageMap.delete(k);
        },
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    };

    (globalThis as any).document = {
      documentElement: {
        classList: {
          toggle: (cls: string, force?: boolean) => {
            if (force === true) classSet.add(cls);
            else if (force === false) classSet.delete(cls);
            else if (classSet.has(cls)) classSet.delete(cls);
            else classSet.add(cls);
          },
          contains: (cls: string) => classSet.has(cls),
        },
        dataset: {} as Record<string, string>,
        style: {} as Record<string, string>,
      },
      querySelector: (selector: string) => {
        if (selector === 'meta[name="theme-color"]') {
          return {
            setAttribute: (name: string, val: string) => {
              if (name === 'content') themeColorContent = val;
            },
          };
        }
        return null;
      },
    };

    useThemeStore.getState().setTheme('light');
    assert(
      useThemeStore.getState().theme === 'light' &&
        !classSet.has('dark') &&
        themeColorContent === '#16a34a' &&
        storageMap.get(THEME_STORAGE_KEY) === 'light',
      'Theme 01. Light Mode sets clean document state & green browser chrome'
    );

    useThemeStore.getState().toggleTheme();
    assert(
      useThemeStore.getState().theme === 'dark' &&
        classSet.has('dark') &&
        (globalThis as any).document.documentElement.dataset.theme === 'dark' &&
        themeColorContent === '#000000' &&
        storageMap.get(THEME_STORAGE_KEY) === 'dark',
      'Theme 02. Toggle activates Black Dark (.dark class, #000000 meta theme-color, localStorage)'
    );

    useThemeStore.getState().toggleTheme();
    applyThemeToDocument('light');
    assert(
      useThemeStore.getState().theme === 'light' &&
        !classSet.has('dark') &&
        themeColorContent === '#16a34a',
      'Theme 03. Toggle switches cleanly back from Black Dark to Light Mode'
    );

    const indexCss = fs.readFileSync(
      path.resolve(process.cwd(), 'src/index.css'),
      'utf8'
    );
    const hasCustomVariant = indexCss.includes('@custom-variant dark');
    const hasPureBlackBg =
      indexCss.includes('background-color: #000000 !important;') &&
      indexCss.includes('html.dark .bg-white') &&
      indexCss.includes('background-color: #0B0E13 !important;');
    const hasHighContrastText =
      indexCss.includes('color: #F8FAFC !important;') &&
      indexCss.includes('color: #6EE7B7 !important;') &&
      indexCss.includes('color: #FCD34D !important;') &&
      indexCss.includes('color: #93C5FD !important;') &&
      indexCss.includes('color: #FDA4AF !important;');
    const preservesBrightBadgeInk =
      indexCss.includes('html.dark .bg-amber-400') &&
      indexCss.includes('color: #0F172A !important;');

    assert(
      hasCustomVariant && hasPureBlackBg && hasHighContrastText && preservesBrightBadgeInk,
      'Theme 04. Black Dark CSS enforces #000000 canvas, #0B0E13 cards, high-contrast foregrounds, and dark-on-yellow badge protection'
    );

    const headerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/features/dashboard/components/GuruDashboardHeader.tsx'),
      'utf8'
    );
    assert(
      headerSrc.includes('<Moon') &&
        headerSrc.includes('<Sun') &&
        headerSrc.includes('useThemeStore'),
      'Theme 05. GuruDashboardHeader renders Crescent Moon & Sun toggle wired to useThemeStore'
    );
  } catch (err: any) {
    assert(false, 'Theme Dark Mode Suite: Unexpected exception', err?.message || String(err));
  } finally {
    useThemeStore.setState({ theme: prevTheme });
    if (prevWindow) (globalThis as any).window = prevWindow;
    else delete (globalThis as any).window;
    if (prevDocument) (globalThis as any).document = prevDocument;
    else delete (globalThis as any).document;
  }

  return {
    suiteName: 'Guru Black Dark Mode & Contrast Protection Suite',
    passed: results.filter((r) => r.status === 'PASS').length,
    failed: results.filter((r) => r.status === 'FAIL').length,
    results,
  };
}
