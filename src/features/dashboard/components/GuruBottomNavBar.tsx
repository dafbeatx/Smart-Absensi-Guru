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
  isAttendanceBlockedHoliday?: boolean;
  holidayBlockReason?: string;
}

export const GuruDesktopNavBar: React.FC<GuruBottomNavBarProps> = ({
  activeTab,
  onSelectTab,
  onPressAbsen,
  labels,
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
    {
      id: 'ADMIN',
      label: labels?.thirdDesktopTab || 'Administrasi Guru',
      renderIcon: (active) => <SagaNavAdminIcon active={active} tone={iconTone} className="w-5 h-5" />,
    },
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
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#D1E7DD] px-3 py-2 pb-[max(8px,env(safe-area-inset-bottom))]"
    >
      <div className="w-full max-w-120 mx-auto flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={() => onSelectTab('BERANDA')}
          aria-current={activeTab === 'BERANDA' ? 'page' : undefined}
          className={`min-h-10 flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            activeTab === 'BERANDA'
              ? 'bg-[#EBF9C5] text-[#0D5C46] px-3 py-1.5 rounded-full text-xs font-bold'
              : 'text-[#4A7364] px-2 py-1.5 rounded-full text-xs font-medium'
          }`}
        >
          <SagaNavHomeIcon active={activeTab === 'BERANDA'} tone={iconTone} className="w-4.5 h-4.5 shrink-0" />
          <span className="whitespace-nowrap">Beranda</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('RIWAYAT')}
          aria-current={activeTab === 'RIWAYAT' ? 'page' : undefined}
          className={`min-h-10 flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            activeTab === 'RIWAYAT'
              ? 'bg-[#EBF9C5] text-[#0D5C46] px-3 py-1.5 rounded-full text-xs font-bold'
              : 'text-[#4A7364] px-2 py-1.5 rounded-full text-xs font-medium'
          }`}
        >
          <SagaNavHistoryIcon active={activeTab === 'RIWAYAT'} tone={iconTone} className="w-4.5 h-4.5 shrink-0" />
          <span className="whitespace-nowrap">{secondLabel}</span>
        </button>

        <div className="flex flex-col items-center justify-center shrink-0">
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
            className={`w-12 h-12 -mt-4 rounded-full bg-[#0D5C46] hover:bg-[#0A4333] text-white flex items-center justify-center ring-4 ring-white shadow-md transition-colors ${
              isAttendanceBlockedHoliday
                ? 'opacity-45 cursor-not-allowed'
                : 'cursor-pointer'
            }`}
          >
            <QrCode className="w-5.5 h-5.5 text-[#DEF022]" strokeWidth={2.2} />
          </button>
          <span
            className={`text-[10px] font-bold mt-0.5 leading-none whitespace-nowrap ${
              isAttendanceBlockedHoliday ? 'text-[#4A7364]' : 'text-[#0D5C46]'
            }`}
          >
            {isAttendanceBlockedHoliday ? 'Libur' : 'Absen'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onSelectTab('ADMIN')}
          aria-current={activeTab === 'ADMIN' ? 'page' : undefined}
          className={`min-h-10 flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            activeTab === 'ADMIN'
              ? 'bg-[#EBF9C5] text-[#0D5C46] px-3 py-1.5 rounded-full text-xs font-bold'
              : 'text-[#4A7364] px-2 py-1.5 rounded-full text-xs font-medium'
          }`}
        >
          <SagaNavAdminIcon active={activeTab === 'ADMIN'} tone={iconTone} className="w-4.5 h-4.5 shrink-0" />
          <span className="whitespace-nowrap">{thirdLabel}</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('AKUN')}
          aria-current={activeTab === 'AKUN' ? 'page' : undefined}
          className={`min-h-10 flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
            activeTab === 'AKUN'
              ? 'bg-[#EBF9C5] text-[#0D5C46] px-3 py-1.5 rounded-full text-xs font-bold'
              : 'text-[#4A7364] px-2 py-1.5 rounded-full text-xs font-medium'
          }`}
        >
          <SagaNavAccountIcon active={activeTab === 'AKUN'} tone={iconTone} className="w-4.5 h-4.5 shrink-0" />
          <span className="whitespace-nowrap">Akun</span>
        </button>
      </div>
    </nav>
  );
};
