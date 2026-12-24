import React, { useEffect, useState } from 'react';
import { Bell, Moon, RefreshCw, Sun } from 'lucide-react';
import { SagaRoleSwitchIcon } from '../../../components/ui/SagaServiceIcons';
import { VerifiedBadge } from '../../../components/ui/VerifiedBadge';
import { useThemeStore } from '../../../store/useThemeStore';
import type { RoleCode } from '../../../types/database.types';

export interface GuruDashboardHeaderProps {
  greeting: string;
  userName: string;
  avatarUrl?: string | null;
  role?: RoleCode;
  institutionName: string;
  dateLabel?: string;
  unreadCount: number;
  isDualRoleUser?: boolean;
  roleModeLabel?: string;
  isRefreshing?: boolean;
  onRefresh?: () => void;
  onSwitchRoleMode?: () => void;
  onOpenNotifications: () => void;
}

export const GuruDashboardHeader: React.FC<GuruDashboardHeaderProps> = ({
  greeting,
  userName,
  avatarUrl,
  role,
  institutionName,
  unreadCount,
  isDualRoleUser = false,
  roleModeLabel = 'Mode Guru',
  isRefreshing = false,
  onRefresh,
  onSwitchRoleMode,
  onOpenNotifications,
}) => {
  const [imgError, setImgError] = useState(false);
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);
  const isDark = theme === 'dark';

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const initial = userName ? userName.trim().charAt(0).toUpperCase() : 'G';

  return (
    <header className="bg-white border-b border-[#D1E7DD] sticky top-0 z-30 pt-[env(safe-area-inset-top)]">
      <div className="w-full max-w-120 md:max-w-3xl mx-auto px-3.5 sm:px-4 md:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2">
        {/* Kiri: Avatar Berbingkai Lemon + Sapaan, Nama, Instansi */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full overflow-hidden shrink-0 ring-2 ring-[#DEF022] ring-offset-1 ring-offset-white bg-[#0D5C46] text-white flex items-center justify-center font-bold text-sm">
            {avatarUrl && !imgError ? (
              <img
                src={avatarUrl}
                alt={userName}
                width={44}
                height={44}
                fetchPriority="high"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span>{initial}</span>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-xs text-[#4A7364] font-medium leading-tight">
              {greeting}
            </p>
            <h1 className="text-base font-bold text-[#0D5C46] tracking-tight leading-tight flex items-center gap-1 min-w-0">
              <span className="truncate">{userName}</span>
              {role && <VerifiedBadge role={role} size="sm" className="shrink-0" />}
            </h1>
            <p className="text-xs text-[#4A7364] truncate max-w-[200px] sm:max-w-[280px] leading-tight">
              {institutionName}
            </p>
          </div>
        </div>

        {/* Kanan: 3 Tombol Ikon Melingkar Putih Bersih (+ Switch Role jika dual-role) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {isDualRoleUser && onSwitchRoleMode && (
            <button
              type="button"
              onClick={onSwitchRoleMode}
              className="h-9 px-2.5 rounded-full border border-[#D1E7DD] bg-[#F4FBF7] hover:bg-[#EEF9F4] active:scale-[0.97] text-[#0D5C46] text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer shrink-0"
              aria-label="Beralih mode tampilan akun"
              title="Beralih Peran (Mode Guru / Admin)"
            >
              <SagaRoleSwitchIcon tone={isDark ? 'dark' : 'light'} className="w-3.5 h-3.5 text-[#0D5C46] shrink-0" />
              <span className="hidden min-[420px]:inline">{roleModeLabel}</span>
            </button>
          )}

          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label="Segarkan data beranda"
              title="Segarkan Data"
              className="h-9 w-9 bg-white hover:bg-[#F4FBF7] border border-[#D1E7DD] flex items-center justify-center rounded-full text-[#0D5C46] active:scale-95 transition-all cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#0D5C46] disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} strokeWidth={2.2} />
            </button>
          )}

          {/* Toggle Mode Gelap (Bulan Sabit) & Mode Terang (Matahari) */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              isDark ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap (Black Dark)'
            }
            title={isDark ? 'Ganti ke Light Mode' : 'Ganti ke Black Dark Mode'}
            className="h-9 w-9 bg-white hover:bg-[#F4FBF7] border border-[#D1E7DD] flex items-center justify-center rounded-full text-[#0D5C46] active:scale-95 transition-all cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#0D5C46]"
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-[#DEF022]" strokeWidth={2.2} />
            ) : (
              <Moon className="w-4 h-4 text-[#0D5C46]" strokeWidth={2.2} />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label={
              unreadCount > 0
                ? `Notifikasi, ${unreadCount} belum dibaca`
                : 'Buka notifikasi dan pengumuman'
            }
            className="relative h-9 w-9 bg-white hover:bg-[#F4FBF7] border border-[#D1E7DD] flex items-center justify-center rounded-full text-[#0D5C46] active:scale-95 transition-all cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#0D5C46]"
          >
            <Bell className="w-4 h-4" strokeWidth={2.2} />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-4.5 h-4.5 px-1 rounded-full bg-[#DEF022] text-[#0B291F] text-[10px] font-bold leading-none flex items-center justify-center ring-2 ring-white tabular-nums">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
