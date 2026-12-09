import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  X,
  Megaphone,
  AlertTriangle,
  Bell,
  Inbox,
  Check,
  ExternalLink,
} from 'lucide-react';
import type { AppNotification } from '../../../types/database.types';
import { sanitizeNotificationActionUrl } from '../../../utils/notification-sanitize.utils';

interface TeacherAnnouncementModalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: AppNotification[];
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead: () => void;
}

export const TeacherAnnouncementModal: React.FC<TeacherAnnouncementModalProps> = ({
  isOpen,
  onClose,
  notifications,
  onMarkAsRead,
  onMarkAllAsRead,
}) => {
  const [selectedNotification, setSelectedNotification] = useState<AppNotification | null>(null);
  const [filterType, setFilterType] = useState<'ALL' | 'UNREAD' | 'ANNOUNCEMENT'>('ALL');
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
      setSelectedNotification(null);
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const filteredList = notifications.filter((item) => {
    if (filterType === 'UNREAD') return !item.is_read;
    if (filterType === 'ANNOUNCEMENT') {
      return item.type === 'ANNOUNCEMENT' || item.type === 'INFO' || item.type === 'SYSTEM';
    }
    return true;
  });

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const handleOpenActionRoute = (notif: AppNotification) => {
    const safeUrl = sanitizeNotificationActionUrl(notif.action_url, '/?tab=BERANDA');
    window.dispatchEvent(
      new CustomEvent('smart_absensi_navigate_from_notification', {
        detail: {
          url: safeUrl,
          actionType: notif.action_type || null,
          actionDate: notif.action_date || null,
          actionTargetId: notif.action_target_id || null,
        },
      })
    );
    setSelectedNotification(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 md:p-4 md:backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="teacher-ann-modal-title"
    >
      {/* Container: Full-screen 100dvh on Mobile (Infinix Note 8 standard), Card Modal on Desktop */}
      <div className="bg-white w-full h-dvh md:h-auto md:max-h-[90dvh] md:max-w-lg rounded-none md:rounded-2xl shadow-2xl border-0 md:border md:border-slate-200 overflow-hidden flex flex-col">
        {/* 1. Sticky Header */}
        <header className="h-14 sm:h-16 px-4 bg-[#023246] text-white flex items-center justify-between shrink-0 sticky top-0 z-20 pt-[env(safe-area-inset-top)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (selectedNotification) {
                  setSelectedNotification(null);
                } else {
                  onClose();
                }
              }}
              aria-label={selectedNotification ? 'Kembali ke daftar pengumuman' : 'Tutup pengumuman'}
              className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5 md:hidden" />
              {selectedNotification ? (
                <ArrowLeft className="w-5 h-5 hidden md:block" />
              ) : (
                <X className="w-5 h-5 hidden md:block" />
              )}
            </button>
            <div className="w-9 h-9 bg-white/10 rounded-xl p-1 flex items-center justify-center border border-white/20 shrink-0 overflow-hidden">
              {!logoFailed ? (
                <img
                  src="/school-logo.png"
                  alt="Logo Sekolah"
                  className="w-full h-full object-contain"
                  onError={() => setLogoFailed(true)}
                />
              ) : (
                <Megaphone className="w-4 h-4 text-emerald-300" />
              )}
            </div>
            <div className="min-w-0">
              <h3 id="teacher-ann-modal-title" className="text-sm sm:text-base font-extrabold leading-tight truncate text-white">
                {selectedNotification ? 'Detail Pengumuman' : 'Pengumuman & Warta Sekolah'}
              </h3>
              <p className="text-[11px] text-amber-300 font-semibold truncate">
                {selectedNotification
                  ? new Date(selectedNotification.created_at).toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    }) + ' WIB'
                  : unreadCount > 0
                  ? `${unreadCount} Pengumuman Belum Dibaca`
                  : 'Semua Telah Dibaca'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela pengumuman"
            className="hidden md:flex w-10 h-10 items-center justify-center bg-white/10 hover:bg-white/20 rounded-xl text-slate-200 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Inline Detail Sheet Mode on Mobile & Desktop (zero nested popups) */}
        {selectedNotification ? (
          <>
            <main className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-4 bg-slate-50/60">
              <div className="w-full max-w-lg mx-auto bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
                <div className="flex items-start gap-3 pb-3 border-b border-slate-100">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-[#0D7A5F] flex items-center justify-center shrink-0">
                    {selectedNotification.severity === 'CRITICAL' || selectedNotification.type === 'WARNING' ? (
                      <AlertTriangle className="w-5 h-5 text-amber-600" />
                    ) : (
                      <Megaphone className="w-5 h-5 text-[#0D7A5F]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {selectedNotification.severity && (
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                            selectedNotification.severity === 'CRITICAL'
                              ? 'bg-red-100 text-red-800'
                              : selectedNotification.severity === 'WARNING'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {selectedNotification.severity}
                        </span>
                      )}
                      {selectedNotification.audience_role && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700">
                          Target: {selectedNotification.audience_role.replace(/_/g, ' ')}
                        </span>
                      )}
                    </div>
                    <h4 className="text-base font-extrabold text-[#023246] leading-snug">
                      {selectedNotification.title}
                    </h4>
                  </div>
                </div>

                <div className="text-sm text-slate-700 leading-relaxed font-medium bg-slate-50 p-4 rounded-xl border border-slate-200 whitespace-pre-line">
                  {selectedNotification.message}
                </div>

                {selectedNotification.action_url &&
                  sanitizeNotificationActionUrl(selectedNotification.action_url, '') !== '' &&
                  sanitizeNotificationActionUrl(selectedNotification.action_url, '/') !== '/' && (
                    <button
                      type="button"
                      onClick={() => handleOpenActionRoute(selectedNotification)}
                      className="w-full h-11 px-4 rounded-xl border border-[#0D7A5F]/40 bg-emerald-50 hover:bg-emerald-100 text-[#0D5C46] text-xs font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <ExternalLink className="w-4 h-4 shrink-0" />
                      <span>Buka Menu Terkait</span>
                    </button>
                  )}
              </div>
            </main>

            <footer className="sticky bottom-0 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))] shrink-0 z-20 flex gap-2.5">
              <button
                type="button"
                onClick={() => setSelectedNotification(null)}
                className="flex-1 h-11 sm:h-12 px-4 rounded-xl bg-[#0D7A5F] hover:bg-[#095744] text-white text-xs sm:text-sm font-extrabold transition-all cursor-pointer active:scale-95"
              >
                Kembali ke Daftar
              </button>
            </footer>
          </>
        ) : (
          <>
            {/* Filter & Action Bar */}
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0 flex-wrap">
              <div className="flex bg-white p-1 rounded-xl border border-slate-200 gap-1 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setFilterType('ALL')}
                  className={`min-h-9 px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                    filterType === 'ALL' ? 'bg-[#023246] text-white font-extrabold' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Semua ({notifications.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterType('UNREAD')}
                  className={`min-h-9 px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                    filterType === 'UNREAD' ? 'bg-[#023246] text-white font-extrabold' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Belum Dibaca ({unreadCount})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterType('ANNOUNCEMENT')}
                  className={`min-h-9 px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                    filterType === 'ANNOUNCEMENT' ? 'bg-[#023246] text-white font-extrabold' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Siaran
                </button>
              </div>

              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllAsRead}
                  className="min-h-9 px-2.5 rounded-lg text-xs font-extrabold text-[#0D7A5F] hover:bg-emerald-50 inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Tandai Semua</span>
                </button>
              )}
            </div>

            {/* 2. Scrollable Content */}
            <main className="p-4 space-y-2.5 overflow-y-auto overscroll-contain flex-1 bg-slate-50/50">
              {filteredList.length === 0 ? (
                <div className="p-8 text-center bg-white border border-slate-200 rounded-2xl space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                    <Inbox className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-bold text-slate-700">Tidak Ada Pengumuman</p>
                  <p className="text-xs text-slate-500">Seluruh warta dan pengumuman sekolah telah Anda baca.</p>
                </div>
              ) : (
                filteredList.map((item) => {
                  const IconComp =
                    item.type === 'ANNOUNCEMENT' || item.type === 'INFO' || item.type === 'SYSTEM'
                      ? Megaphone
                      : item.type === 'WARNING' || item.severity === 'CRITICAL'
                      ? AlertTriangle
                      : Bell;
                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        if (!item.is_read) onMarkAsRead(item.id);
                        setSelectedNotification(item);
                      }}
                      className={`p-3.5 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                        !item.is_read
                          ? 'bg-amber-50/80 border-amber-300 hover:bg-amber-50'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              item.severity === 'CRITICAL' || item.type === 'WARNING'
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-emerald-100 text-[#0D7A5F]'
                            }`}
                          >
                            <IconComp className="w-3.5 h-3.5" />
                          </div>
                          <h4 className="font-extrabold text-xs sm:text-sm text-[#023246] leading-snug truncate">
                            {item.title}
                          </h4>
                        </div>
                        {!item.is_read && <span className="w-2.5 h-2.5 rounded-full bg-red-600 shrink-0 mt-1" />}
                      </div>

                      <p className="text-xs text-slate-600 font-medium line-clamp-2 leading-relaxed pl-9">
                        {item.message}
                      </p>

                      <div className="flex items-center justify-between text-[11px] text-slate-400 font-medium pl-9 pt-1 border-t border-slate-100">
                        <span>
                          {new Date(item.created_at).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}{' '}
                          WIB
                        </span>
                        <span className="text-[#0D7A5F] font-bold inline-flex items-center gap-1">
                          <span>Baca Detail</span>
                          <ArrowRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </main>

            {/* 3. Sticky Thumb-Zone Footer */}
            <footer className="sticky bottom-0 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))] shrink-0 z-20">
              <button
                type="button"
                onClick={onClose}
                className="w-full h-11 sm:h-12 bg-[#023246] hover:bg-[#023246]/90 text-white text-xs sm:text-sm font-extrabold rounded-xl transition-all cursor-pointer active:scale-95"
              >
                Tutup Pengumuman
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  );
};
