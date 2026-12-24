import React from 'react';
import { QrCode } from 'lucide-react';
import {
  SagaNavAccountIcon,
  SagaNavAdminIcon,
  SagaNavHistoryIcon,
  SagaNavHomeIcon,
} from '../../../components/ui/SagaServiceIcons';
import { useThemeStore } from '../../../store/useThemeStore';

export type GuruMainTab = 'BERANDA' | 'RIWAYAT' | 'ADMIN' | 'NOTIFIKASI' | 'AKUN';

export interface GuruNavLabels {
  secondTab?: string;
  secondDesktopTab?: string;
  thirdTab?: string;
  thirdDesktopTab?: string;
}

export interface GuruBottomNavBarProps {
  activeTab: GuruMainTab;
  onSelectTab: (tab: Exclude<GuruMainTab, 'NOTIFIKASI'>) => void;
  onPressAbsen: () => void;
  labels?: GuruNavLabels;
  hideThirdTab?: boolean;
  isAttendanceBlockedHoliday?: boolean;
  holidayBlockReason?: string;
}

export const GuruDesktopNavBar: React.FC<GuruBottomNavBarProps> = ({
  activeTab,
  onSelectTab,
  onPressAbsen,
  labels,
  hideThirdTab = false,
  isAttendanceBlockedHoliday = false,
  holidayBlockReason,
}) => {
  const isDark = useThemeStore((s) => s.theme === 'dark');
  const iconTone = isDark ? 'dark' : 'light';
  const navItems: Array<{
    id: Exclude<GuruMainTab, 'NOTIFIKASI'>;
    label: string;
    renderIcon: (active: boolean) => React.ReactNode;
  }> = [
    {
      id: 'BERANDA',
      label: 'Beranda',
      renderIcon: (active) => <SagaNavHomeIcon active={active} tone={iconTone} className="w-5 h-5" />,
    },
    {
      id: 'RIWAYAT',
      label: labels?.secondDesktopTab || 'Riwayat',
      renderIcon: (active) => <SagaNavHistoryIcon active={active} tone={iconTone} className="w-5 h-5" />,
    },
    ...(hideThirdTab
      ? []
      : [
          {
            id: 'ADMIN' as const,
            label: labels?.thirdDesktopTab || 'Administrasi Guru',
            renderIcon: (active: boolean) => <SagaNavAdminIcon active={active} tone={iconTone} className="w-5 h-5" />,
          },
        ]),
    {
      id: 'AKUN',
      label: 'Akun',
      renderIcon: (active) => <SagaNavAccountIcon active={active} tone={iconTone} className="w-5 h-5" />,
    },
  ];

  return (
    <nav
      aria-label="Navigasi Utama Desktop"
      className="hidden md:block bg-white border-b border-[#D1E7DD] sticky top-17.25 z-20"
    >
      <div className="max-w-3xl mx-auto px-6 h-13 flex items-center justify-between gap-4">
        <div className="flex items-center gap-1.5">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`min-h-10 px-3.5 rounded-full text-sm flex items-center gap-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#EBF9C5] text-[#0D5C46] font-bold'
                    : 'text-[#4A7364] hover:bg-[#F4FBF7] hover:text-[#0D5C46] font-medium'
                }`}
              >
                {item.renderIcon(isActive)}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onPressAbsen}
          disabled={isAttendanceBlockedHoliday}
          title={
            isAttendanceBlockedHoliday
              ? holidayBlockReason || 'Presensi diliburkan'
              : 'Absen Sekarang'
          }
          className={`h-10 px-4 rounded-xl bg-[#0D5C46] hover:bg-[#0A4333] text-white text-sm font-bold flex items-center gap-2 transition-colors shrink-0 ${
            isAttendanceBlockedHoliday
              ? 'opacity-45 cursor-not-allowed'
              : 'cursor-pointer'
          }`}
        >
          <QrCode className="w-4.5 h-4.5 text-[#DEF022]" />
          <span>{isAttendanceBlockedHoliday ? 'Libur' : 'Absen Sekarang'}</span>
        </button>
      </div>
    </nav>
  );
};

export const GuruBottomNavBar: React.FC<GuruBottomNavBarProps> = ({
  activeTab,
  onSelectTab,
  onPressAbsen,
  labels,
  hideThirdTab = false,
  isAttendanceBlockedHoliday = false,
  holidayBlockReason,
}) => {
  const isDark = useThemeStore((s) => s.theme === 'dark');
  const iconTone = isDark ? 'dark' : 'light';
  const secondLabel = labels?.secondTab || 'Riwayat';
  const thirdLabel = labels?.thirdTab || 'Admin';

  return (
    <nav
      id="app-bottom-nav"
      aria-label="Bilah Navigasi Bawah"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#D1E7DD] px-1.5 py-2 pb-[max(8px,env(safe-area-inset-bottom))]"
    >
      <div
        className={`w-full max-w-120 mx-auto grid items-end ${
          hideThirdTab ? 'grid-cols-4' : 'grid-cols-5'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectTab('BERANDA')}
          aria-current={activeTab === 'BERANDA' ? 'page' : undefined}
          className="min-w-0 py-0.5 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer"
        >
          <span
            className={`px-3 py-1 rounded-full transition-colors ${
              activeTab === 'BERANDA' ? 'bg-[#EBF9C5] text-[#0D5C46]' : 'text-[#4A7364]'
            }`}
          >
            <SagaNavHomeIcon active={activeTab === 'BERANDA'} tone={iconTone} className="w-4.5 h-4.5 shrink-0" />
          </span>
          <span
            className={`text-[10px] leading-none whitespace-nowrap ${
              activeTab === 'BERANDA'
                ? 'font-semibold text-[#0D5C46]'
                : 'font-medium text-[#4A7364]'
            }`}
          >
            Beranda
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('RIWAYAT')}
          aria-current={activeTab === 'RIWAYAT' ? 'page' : undefined}
          className="min-w-0 py-0.5 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer"
        >
          <span
            className={`px-3 py-1 rounded-full transition-colors ${
              activeTab === 'RIWAYAT' ? 'bg-[#EBF9C5] text-[#0D5C46]' : 'text-[#4A7364]'
            }`}
          >
            <SagaNavHistoryIcon active={activeTab === 'RIWAYAT'} tone={iconTone} className="w-4.5 h-4.5 shrink-0" />
          </span>
          <span
            className={`text-[10px] leading-none whitespace-nowrap ${
              activeTab === 'RIWAYAT'
                ? 'font-semibold text-[#0D5C46]'
                : 'font-medium text-[#4A7364]'
            }`}
          >
            {secondLabel}
          </span>
        </button>

        <div
          className={`min-w-0 py-0.5 flex flex-col items-center justify-end ${
            hideThirdTab ? '' : 'col-start-3'
          }`}
        >
          <button
            type="button"
            onClick={onPressAbsen}
            disabled={isAttendanceBlockedHoliday}
            title={
              isAttendanceBlockedHoliday
                ? holidayBlockReason || 'Presensi diliburkan'
                : 'Absen Sekarang (Pindai QR atau Sidik Jari)'
            }
            aria-label={
              isAttendanceBlockedHoliday
                ? `Presensi ditutup (${holidayBlockReason || 'Hari libur'})`
                : 'Absen Sekarang (Pindai QR atau Sidik Jari)'
            }
            className={`h-12 w-12 -mt-4 rounded-full bg-[#0D5C46] hover:bg-[#0A4333] text-white flex items-center justify-center ring-4 ring-white shadow-md transition-colors ${
              isAttendanceBlockedHoliday
                ? 'opacity-45 cursor-not-allowed'
                : 'cursor-pointer'
            }`}
          >
            <QrCode className="w-5.5 h-5.5 text-[#DEF022]" strokeWidth={2.2} />
          </button>
          <span
            className={`text-[10px] font-semibold mt-1 leading-none whitespace-nowrap ${
              isAttendanceBlockedHoliday ? 'text-[#4A7364]' : 'text-[#0D5C46]'
            }`}
          >
            {isAttendanceBlockedHoliday ? 'Libur' : 'Absen'}
          </span>
        </div>

        {!hideThirdTab && (
          <button
            type="button"
            onClick={() => onSelectTab('ADMIN')}
            aria-current={activeTab === 'ADMIN' ? 'page' : undefined}
            className="min-w-0 py-0.5 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer"
          >
            <span
              className={`px-3 py-1 rounded-full transition-colors ${
                activeTab === 'ADMIN' ? 'bg-[#EBF9C5] text-[#0D5C46]' : 'text-[#4A7364]'
              }`}
            >
              <SagaNavAdminIcon active={activeTab === 'ADMIN'} tone={iconTone} className="w-4.5 h-4.5 shrink-0" />
            </span>
            <span
              className={`text-[10px] leading-none whitespace-nowrap ${
                activeTab === 'ADMIN'
                  ? 'font-semibold text-[#0D5C46]'
                  : 'font-medium text-[#4A7364]'
              }`}
            >
              {thirdLabel}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onSelectTab('AKUN')}
          aria-current={activeTab === 'AKUN' ? 'page' : undefined}
          className="min-w-0 py-0.5 flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer"
        >
          <span
            className={`px-3 py-1 rounded-full transition-colors ${
              activeTab === 'AKUN' ? 'bg-[#EBF9C5] text-[#0D5C46]' : 'text-[#4A7364]'
            }`}
          >
            <SagaNavAccountIcon active={activeTab === 'AKUN'} tone={iconTone} className="w-4.5 h-4.5 shrink-0" />
          </span>
          <span
            className={`text-[10px] leading-none whitespace-nowrap ${
              activeTab === 'AKUN'
                ? 'font-semibold text-[#0D5C46]'
                : 'font-medium text-[#4A7364]'
            }`}
          >
            Akun
          </span>
        </button>
      </div>
    </nav>
  );
};
