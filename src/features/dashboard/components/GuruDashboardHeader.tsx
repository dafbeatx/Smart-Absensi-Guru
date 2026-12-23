import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { SagaBellIcon, SagaRoleSwitchIcon } from '../../../components/ui/SagaServiceIcons';
import { VerifiedBadge } from '../../../components/ui/VerifiedBadge';
import { useThemeStore } from '../../../store/useThemeStore';
import type { RoleCode } from '../../../types/database.types';

export interface GuruDashboardHeaderProps {
  greeting: string;
  userName: string;
  avatarUrl?: string | null;
  role?: RoleCode;
  institutionName: string;
  dateLabel: string;
  unreadCount: number;
  isDualRoleUser?: boolean;
  roleModeLabel?: string;
  onSwitchRoleMode?: () => void;
  onOpenNotifications: () => void;
}

export const GuruDashboardHeader: React.FC<GuruDashboardHeaderProps> = ({
  greeting,
  userName,
  avatarUrl,
  role,
  institutionName,
  dateLabel,
  unreadCount,
  isDualRoleUser = false,
  roleModeLabel = 'Mode Guru',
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
    <header className="bg-white border-b border-slate-200 sticky top-0 z-30 pt-[env(safe-area-inset-top)]">
      <div className="w-full max-w-120 md:max-w-3xl mx-auto px-3.5 sm:px-4 md:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full overflow-hidden shrink-0 border border-slate-200 bg-[#0D5C46] text-white flex items-center justify-center font-bold text-sm">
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
            <p className="text-xs font-medium text-slate-500 leading-tight truncate">
              {greeting} &bull; {dateLabel}
            </p>
            <h1 className="text-sm sm:text-base font-bold text-[#0F172A] leading-snug flex items-center gap-1 min-w-0">
              <span className="line-clamp-1 break-words">{userName}</span>
              {role && <VerifiedBadge role={role} size="sm" className="shrink-0" />}
            </h1>
            <p className="text-xs text-slate-600 leading-snug line-clamp-2">
              {institutionName}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isDualRoleUser && onSwitchRoleMode && (
            <button
              type="button"
              onClick={onSwitchRoleMode}
              className="h-9 sm:h-10 px-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 active:scale-[0.97] text-[#0F172A] text-xs font-semibold flex items-center gap-1 transition-all cursor-pointer shrink-0"
              aria-label="Beralih mode tampilan akun"
              title="Beralih Peran (Mode Guru / Admin)"
            >
              <SagaRoleSwitchIcon tone={isDark ? 'dark' : 'light'} className="w-4 h-4 text-[#0D5C46] shrink-0" />
              <span className="hidden min-[400px]:inline">{roleModeLabel}</span>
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
            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#0D5C46] ${
              isDark
                ? 'bg-[#161B22] hover:bg-[#1F2733] border border-[#2A3342] text-amber-400'
                : 'bg-slate-100 hover:bg-slate-200 text-[#0F172A]'
            }`}
          >
            {isDark ? (
              <Sun className="w-4.5 h-4.5 text-amber-400" strokeWidth={2.2} />
            ) : (
              <Moon className="w-4.5 h-4.5 text-slate-800" strokeWidth={2.2} />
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
            className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-slate-100 hover:bg-slate-200 active:scale-95 text-[#0F172A] flex items-center justify-center transition-all cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#0D5C46]"
          >
            <SagaBellIcon tone={isDark ? 'dark' : 'light'} className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-4.5 h-4.5 px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold leading-none flex items-center justify-center ring-2 ring-white">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
