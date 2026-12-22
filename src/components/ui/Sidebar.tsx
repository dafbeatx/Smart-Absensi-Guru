import React, { useEffect, useState } from 'react';
import { useAuthStore } from '../../store/useAuthStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { SystemHealthService } from '../../services/system-health.service';
import type { SystemHealthReport } from '../../services/system-health.service';

export interface SidebarItem {
  id: string;
  label: string;
  icon: string | React.ReactNode;
  badge?: number | string;
  badgeVariant?: 'RED' | 'AMBER' | 'EMERALD' | 'BLUE' | 'NEUTRAL';
  color?: string;
  hasDropdown?: boolean;
}

export interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  roleBadge: string;
  roleColor?: string;
  items: SidebarItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  onSwitchToGuruView?: () => void;
  onOpenScanner?: () => void;
  onLogout: () => void;
  isDesktopFixed?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  roleBadge: _roleBadge,
  roleColor: _roleColor = 'bg-[#287094]/30 text-[#F6F6F6] border-[#287094]',
  items,
  activeTab,
  onSelectTab,
  onSwitchToGuruView,
  onOpenScanner: _onOpenScanner,
  onLogout,
  isDesktopFixed = true,
}) => {
  const { user } = useAuthStore();
  const dynamicAppName = useSettingsStore((s) => s.settings.app_name) || 'Smart Absensi Guru';
  const dynamicInstitution = useSettingsStore((s) => s.settings.institution_name) || 'SMP Terpadu Al-Ittihadiyah';
  const displaySubtitle = subtitle || dynamicInstitution;
  const [healthReport, setHealthReport] = useState<SystemHealthReport | null>(null);

  // Subscribe passively to cached health reports (zero automatic DB count/storage scan on boot)
  useEffect(() => {
    let isMounted = true;
    SystemHealthService.getReport({ passiveOnly: true }).then((rep) => {
      if (isMounted) setHealthReport(rep);
    });
    const unsubscribe = SystemHealthService.subscribe((rep) => {
      if (isMounted) setHealthReport(rep);
    });
    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  // Close sidebar on ESC key press
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const sidebarContent = (
    <aside
      className={`bg-[#023246] text-[#F6F6F6] z-50 shadow-2xl flex flex-col border-r border-[#D4D4CE]/20 h-full w-60 ${
        isDesktopFixed ? 'hidden lg:flex fixed top-0 left-0 bottom-0' : 'w-60'
      }`}
      aria-label="Navigation Sidebar"
    >
      {/* Brand Logo Header (Delta Symbol + SMART ABSENSI GURU) */}
      <div className="p-4 border-b border-[#D4D4CE]/15 flex items-center gap-3 bg-[#012332]">
        <div className="w-9 h-9 rounded-full bg-white p-0.5 border border-white/30 flex items-center justify-center shrink-0 shadow-md">
          <img src="/school-logo.png" alt="Logo SMP Terpadu Al-Ittihadiyah" className="w-full h-full object-contain rounded-full" />
        </div>
        <div className="space-y-0.5 overflow-hidden">
          <h2 className="font-black text-xs tracking-wider text-white uppercase truncate">{dynamicAppName}</h2>
          <p className="text-[10px] text-[#D4D4CE] truncate">{displaySubtitle}</p>
        </div>
      </div>

      {/* Navigation Items List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-1 custom-scrollbar">
        {items.map((item) => {
          const isActive = activeTab === item.id;
          const hasBadge = item.badge !== undefined && item.badge !== null && item.badge !== 0 && item.badge !== '0';
          return (
            <button
              key={item.id}
              onClick={() => {
                onSelectTab(item.id);
                onClose();
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-all relative ${
                isActive
                  ? 'bg-[#287094] text-white font-bold shadow-xs'
                  : 'text-[#D4D4CE] hover:bg-[#0c4156] hover:text-white'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1 text-left">
                <span className="text-sm shrink-0 inline-flex items-center justify-center">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {hasBadge && (
                  <span
                    className={`px-1.5 py-0.2 text-[10px] font-extrabold rounded-full tabular-nums shrink-0 leading-tight flex items-center justify-center min-w-5 h-4.5 transition-colors ${
                      item.badgeVariant === 'EMERALD'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                        : item.badgeVariant === 'AMBER'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                        : item.badgeVariant === 'BLUE'
                        ? 'bg-sky-500/20 text-sky-300 border border-sky-400/30'
                        : item.badgeVariant === 'NEUTRAL'
                        ? 'bg-white/10 text-slate-300 border border-white/10'
                        : 'bg-rose-500 text-white shadow-2xs'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
                {item.hasDropdown && <span className="text-[9px] text-[#D4D4CE]/60 ml-0.5">▼</span>}
              </div>
            </button>
          );
        })}
      </div>

      {/* Cloud & AI Health Status Widget */}
      <div className="px-3 pt-2">
        <button
          type="button"
          onClick={() => {
            onSelectTab('SYSTEM_HEALTH');
            onClose();
          }}
          className={`w-full p-2.5 rounded-xl border text-left transition-all cursor-pointer group ${
            activeTab === 'SYSTEM_HEALTH'
              ? 'bg-[#287094] border-[#D4D4CE]/40 shadow-sm'
              : 'bg-[#012332]/90 hover:bg-[#287094]/30 border-[#D4D4CE]/15'
          }`}
          title="Buka Monitor Kesehatan Website, Supabase & Vercel"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  healthReport?.overallStatus === 'PRIMA'
                    ? 'bg-emerald-400 animate-pulse'
                    : healthReport?.overallStatus === 'WASPADA'
                    ? 'bg-amber-400 animate-pulse'
                    : 'bg-rose-400 animate-pulse'
                }`}
              />
              <span className="text-[11px] font-bold text-white group-hover:text-emerald-300 transition-colors">
                Kesehatan Web & AI
              </span>
            </div>
            <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-white/10 text-white font-mono">
              {healthReport ? `${healthReport.overallScore}%` : '…'}
            </span>
          </div>

          <div className="flex items-center justify-between text-[10px] text-[#D4D4CE]/80 pt-1">
            <span>Supa: {healthReport ? `${(healthReport.supabase.egressUsedMb / 1000).toFixed(2)}GB` : '…'}</span>
            <span>Vercel: {healthReport?.vercel.edgeLatencyMs ? `${healthReport.vercel.edgeLatencyMs}ms` : '…'}</span>
          </div>

          {healthReport && healthReport.warnings.length > 0 && (
            <div className="pt-1 mt-1 border-t border-white/10 flex items-center gap-1 text-[10px] text-amber-300 font-bold truncate">
              <span>⚠️</span>
              <span className="truncate">{healthReport.warnings[0].title}</span>
            </div>
          )}
        </button>
      </div>

      {/* User Profile & Footer Actions */}
      <div className="p-3.5 border-t border-[#D4D4CE]/15 bg-[#012332] space-y-2">
        {/* User Card */}
        <div className="flex items-center justify-between p-2 rounded-xl bg-[#023246]/80 border border-[#D4D4CE]/15">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-8 h-8 rounded-full bg-[#287094] text-white flex items-center justify-center font-bold text-xs shrink-0 border border-[#D4D4CE]/30 overflow-hidden">
              {user?.avatar_url ? (
                <img src={user.avatar_url} alt={user.full_name || title} className="w-full h-full object-cover" />
              ) : (
                user?.full_name?.charAt(0) || 'A'
              )}
            </div>
            <div className="space-y-0 overflow-hidden text-left">
              <p className="text-xs font-bold text-white truncate">{user?.full_name || title}</p>
              <p className="text-[10px] text-[#D4D4CE]/80 truncate">
                {user?.phone_number || (user?.nip ? `NIP. ${user.nip}` : '081234567890')}
              </p>
            </div>
          </div>
          <button
            onClick={onLogout}
            className="p-1.5 text-[#D4D4CE] hover:text-red-400 hover:bg-red-950/40 rounded-lg transition-all"
            title="Keluar / Logout"
            aria-label="Logout"
          >
            ⋮
          </button>
        </div>

        {/* Quick Mode Switches */}
        {onSwitchToGuruView && (
          <button
            onClick={() => {
              onSwitchToGuruView();
              onClose();
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg text-[11px] font-bold text-[#F6F6F6] bg-[#287094]/30 hover:bg-[#287094] border border-[#287094]/50 transition-all"
          >
            <span>📱</span> Switch ke Mode Guru
          </button>
        )}
      </div>
    </aside>
  );

  return (
    <>
      {/* Permanent Desktop Sidebar */}
      {isDesktopFixed && sidebarContent}

      {/* Mobile Drawer Overlay & Sidebar (Exact Match with Screen 2 Mockup) */}
      {isOpen && (
        <>
          <div
            className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-999 transition-opacity duration-300 animate-fadeIn lg:hidden"
            onClick={onClose}
            aria-hidden="true"
          />
          <aside
            className="fixed top-0 left-0 bottom-0 w-80 max-w-[85vw] bg-white text-slate-800 z-1000 shadow-2xl flex flex-col transform transition-transform duration-300 ease-in-out lg:hidden translate-x-0 overflow-y-auto"
            aria-label="Mobile Navigation Drawer"
          >
            {/* Header with Delta Logo & Close button */}
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-white sticky top-0 z-1001">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-slate-100 p-0.5 border border-slate-200 flex items-center justify-center shrink-0 shadow-xs">
                  <img src="/school-logo.png" alt="Logo SMP Terpadu Al-Ittihadiyah" className="w-full h-full object-contain rounded-full" />
                </div>
                <div className="space-y-0.5 overflow-hidden text-left">
                  <h2 className="font-black text-xs tracking-wider text-[#023246] uppercase truncate">{dynamicAppName}</h2>
                  <p className="text-[10px] text-slate-400 truncate">{displaySubtitle}</p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-all cursor-pointer"
                aria-label="Close menu"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-4 space-y-4 flex-1">
              {/* User Profile Card (Screen 2 Mockup) */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex flex-col items-center text-center space-y-2">
                <div className="w-14 h-14 rounded-full bg-slate-200 text-slate-600 font-bold text-xl flex items-center justify-center shadow-inner overflow-hidden border border-slate-300">
                  {user?.avatar_url ? (
                    <img src={user.avatar_url} alt={user.full_name || title} className="w-full h-full object-cover" />
                  ) : (
                    user?.full_name?.charAt(0) || '👤'
                  )}
                </div>
                <div className="space-y-0.5">
                  <h3 className="font-extrabold text-[#023246] text-sm">{user?.full_name || title}</h3>
                  <p className="text-xs text-slate-400">
                    {user?.phone_number || (user?.nip ? `NIP. ${user.nip}` : '081234567890')}
                  </p>
                </div>
                <span className="px-3 py-0.5 bg-emerald-50 text-emerald-600 border border-emerald-200 text-[10px] font-extrabold rounded-full flex items-center gap-1">
                  ● Online
                </span>
              </div>

              {/* Navigation Items List */}
              <div className="space-y-1">
                {items.map((item) => {
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        onSelectTab(item.id);
                        onClose();
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        isActive
                          ? 'bg-slate-100 text-[#023246] font-black border border-slate-200/80 shadow-2xs'
                          : 'text-slate-700 hover:bg-slate-50 font-medium'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1 text-left">
                        <span className="text-base shrink-0">{item.icon}</span>
                        <span className="truncate">{item.label}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {item.badge !== undefined && item.badge !== null && item.badge !== 0 && item.badge !== '0' && (
                          <span
                            className={`px-1.5 py-0.2 text-[10px] font-extrabold rounded-full tabular-nums shrink-0 leading-tight flex items-center justify-center min-w-5 h-4.5 ${
                              item.badgeVariant === 'EMERALD'
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : item.badgeVariant === 'AMBER'
                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                : item.badgeVariant === 'BLUE'
                                ? 'bg-sky-100 text-sky-800 border border-sky-300'
                                : item.badgeVariant === 'NEUTRAL'
                                ? 'bg-slate-100 text-slate-700 border border-slate-200'
                                : 'bg-rose-500 text-white shadow-2xs'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                        {item.hasDropdown && <span className="text-[9px] text-slate-400 ml-0.5">▼</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mobile Cloud & AI Health Indicator */}
            <div className="px-4 pb-1">
              <button
                type="button"
                onClick={() => {
                  onSelectTab('SYSTEM_HEALTH');
                  onClose();
                }}
                className={`w-full p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                  activeTab === 'SYSTEM_HEALTH'
                    ? 'bg-slate-100 border-[#023246]/40 shadow-xs'
                    : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        healthReport?.overallStatus === 'PRIMA'
                          ? 'bg-emerald-500 animate-pulse'
                          : healthReport?.overallStatus === 'WASPADA'
                          ? 'bg-amber-500 animate-pulse'
                          : 'bg-rose-500 animate-pulse'
                      }`}
                    />
                    <span className="text-xs font-black text-[#023246]">Kesehatan Web & AI</span>
                  </div>
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                    {healthReport ? `${healthReport.overallScore}% Prima` : '… Prima'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                  <span>Egress: {healthReport ? `${(healthReport.supabase.egressUsedMb / 1000).toFixed(2)} GB` : '…'}</span>
                  <span>Vercel: {healthReport?.vercel.edgeLatencyMs ? `${healthReport.vercel.edgeLatencyMs} ms` : '…'}</span>
                </div>
                {healthReport && healthReport.warnings.length > 0 && (
                  <div className="pt-1 mt-1 border-t border-slate-200 flex items-center gap-1 text-[11px] text-amber-700 font-bold truncate">
                    <span>⚠️</span>
                    <span className="truncate">{healthReport.warnings[0].title}</span>
                  </div>
                )}
              </button>
            </div>

            {/* Bottom Utilities & Logout */}
            <div className="p-4 border-t border-slate-100 bg-white space-y-3 text-xs font-semibold">
              <div className="flex items-center justify-between p-2 rounded-xl text-slate-700">
                <span className="flex items-center gap-2">
                  <span>🌙</span> Mode Gelap
                </span>
                <input type="checkbox" className="toggle toggle-sm" disabled />
              </div>

              <button
                onClick={onLogout}
                className="w-full flex items-center gap-2 px-3 py-2 text-red-600 font-bold hover:bg-red-50 rounded-xl transition-all cursor-pointer"
              >
                <span>➔</span> Keluar
              </button>

              <div className="text-center pt-2 border-t border-slate-100 text-[10px] text-slate-400 font-mono space-y-0.5">
                <p>v1.0 RC1</p>
                <p>© 2026 {dynamicAppName}</p>
              </div>
            </div>
          </aside>
        </>
      )}
    </>
  );
};
