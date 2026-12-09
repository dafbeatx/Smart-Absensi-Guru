import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { SagaBellIcon } from '../ui/SagaServiceIcons';
import { NotificationService, type DetailedPermissionStatus } from '../../services/notification-permission.service';
import { useToastStore } from '../../store/useToastStore';
import type { UserProfile } from '../../types/database.types';

export interface NotificationPermissionBannerProps {
  user?: UserProfile;
  onOpenPreferences?: () => void;
}

export const NotificationPermissionBanner: React.FC<NotificationPermissionBannerProps> = ({
  user,
  onOpenPreferences,
}) => {
  const [detailedStatus, setDetailedStatus] = useState<DetailedPermissionStatus>('default');
  const [isDismissed, setIsDismissed] = useState(false);
  const [isSubscribing, setIsSubscribing] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const { showToast } = useToastStore();

  const effectiveUserId = user?.id || 'guest';
  const dismissKey = `smart_absensi_notif_banner_dismissed_${effectiveUserId}`;

  useEffect(() => {
    // 1. Cek apakah sudah pernah di-dismiss pengguna (scoped per user, bukan global lintas akun)
    if (typeof window !== 'undefined') {
      const dismissed = localStorage.getItem(dismissKey) === 'true';
      if (dismissed) {
        setIsDismissed(true);
      } else {
        setIsDismissed(false);
      }
    }

    // 2. Cek status detail izin browser & sinkronisasi cloud push
    NotificationService.getDetailedStatus(user?.id).then((status) => {
      setDetailedStatus(status);
      if (status === 'granted') {
        NotificationService.subscribeUserToPush(user?.id).then((ok) => {
          setDetailedStatus(ok ? 'subscribed' : 'subscription_failed');
        }).catch(() => {
          setDetailedStatus('subscription_failed');
        });
      }
    });

    const handlePushStatusUpdated = () => {
      NotificationService.getDetailedStatus(user?.id).then(setDetailedStatus).catch(() => {});
    };
    window.addEventListener('smart_absensi_push_status_updated', handlePushStatusUpdated);
    return () => {
      window.removeEventListener('smart_absensi_push_status_updated', handlePushStatusUpdated);
    };
  }, [user?.id, dismissKey]);

  // Sembunyikan banner jika:
  // - Browser tidak mendukung (unsupported)
  // - Browser sudah aktif & tersinkronisasi ke cloud DB (subscribed)
  // - Pengguna menutup banner secara eksplisit dan tidak sedang mengalami gagal sinkronisasi push
  if (
    detailedStatus === 'unsupported' ||
    detailedStatus === 'subscribed' ||
    (isDismissed && detailedStatus !== 'subscription_failed') ||
    (NotificationService.isPermissionGranted() &&
      detailedStatus !== 'subscription_failed' &&
      !NotificationService.hasPushCloudSyncIssue(user?.id))
  ) {
    return null;
  }

  const handleRequestPermission = async () => {
    setIsSubscribing(true);
    try {
      const granted =
        detailedStatus === 'subscription_failed'
          ? await NotificationService.resetAndResubscribePush(user?.id)
          : await NotificationService.requestPermission(user?.id);
      const newStatus = await NotificationService.getDetailedStatus(user?.id);
      setDetailedStatus(newStatus);

      if (newStatus === 'subscribed') {
        // Langsung sembunyikan banner & simpan ke localStorage per-user
        setIsDismissed(true);
        if (typeof window !== 'undefined') {
          localStorage.setItem(dismissKey, 'true');
        }
        showToast(
          'success',
          'Notifikasi Real-time Aktif!',
          'Anda akan menerima pemberitahuan otomatis di HP dan peramban ini.'
        );
      } else if (newStatus === 'subscription_failed' || (granted && newStatus === 'granted')) {
        showToast(
          'warning',
          'Sinkronisasi Push Belum Tersambung',
          'Izin browser aktif, namun token perangkat belum tersinkron ke server. Ketuk tombol Perbaiki Push.'
        );
      } else {
        if (newStatus === 'denied') {
          showToast(
            'warning',
            'Notifikasi Dibatasi Browser',
            'Izin notifikasi diblokir pada browser ini. Ketuk ikon gembok di sebelah alamat web untuk mengizinkan.'
          );
        } else {
          // Pengguna menutup dialog tanpa konfirmasi
          setIsDismissed(true);
          if (typeof window !== 'undefined') {
            localStorage.setItem(dismissKey, 'true');
          }
        }
      }
    } finally {
      setIsSubscribing(false);
    }
  };

  const handleDismiss = () => {
    setIsDismissed(true);
    if (typeof window !== 'undefined') {
      localStorage.setItem(dismissKey, 'true');
    }
  };

  // Role tailored copy
  const isLeader = user?.role === 'ADMIN' || user?.role === 'KEPSEK' || user?.role === 'OPERATOR';
  const bannerTitle = isLeader
    ? 'Aktifkan Notifikasi Real-time Pengajuan Izin & Presensi Guru'
    : 'Aktifkan Notifikasi Pengingat Presensi Masuk & Pulang';
  const bannerDesc = isLeader
    ? 'Terima pemberitahuan instan di HP/Laptop saat guru presensi atau mengajukan izin yang memerlukan persetujuan.'
    : 'Dapatkan pengingat otomatis sebelum batas jam masuk, waktu pulang sekolah, dan status pengajuan izin Anda.';

  return (
    <aside
      aria-label="Pemberitahuan Izin Notifikasi"
      className="bg-[#0D5C46] text-white p-3.5 sm:p-4 rounded-2xl shadow-sm border border-[#094736] flex flex-col md:flex-row items-center justify-between gap-3"
    >
      <div className="flex items-center gap-3 w-full md:w-auto min-w-0">
        <div
          aria-hidden="true"
          className="w-10 h-10 rounded-xl bg-white/10 p-1.5 flex items-center justify-center shrink-0 border border-white/20 overflow-hidden"
        >
          {logoError ? (
            <SagaBellIcon tone="dark" className="w-6 h-6" />
          ) : (
            <img
              src="/school-logo.png"
              alt="Logo Sekolah"
              className="w-full h-full object-contain"
              onError={() => setLogoError(true)}
            />
          )}
        </div>
        <div className="space-y-0.5 min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="font-bold text-xs sm:text-sm text-white tracking-tight leading-tight">
              {bannerTitle}
            </h4>
            {detailedStatus === 'denied' && (
              <span className="px-2 py-0.5 text-[10px] font-bold bg-rose-500/20 text-rose-100 border border-rose-300/30 rounded-md">
                Diblokir di Browser
              </span>
            )}
            {detailedStatus === 'subscription_failed' && (
              <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-400/25 text-amber-100 border border-amber-300/35 rounded-md">
                Sinkronisasi Push Terputus
              </span>
            )}
          </div>
          <p className="text-xs text-emerald-100 leading-relaxed font-normal">
            {detailedStatus === 'denied'
              ? 'Izin notifikasi saat ini diblokir. Ketuk ikon gembok pada address bar browser Anda, lalu pilih "Izinkan Notifikasi".'
              : detailedStatus === 'subscription_failed'
              ? 'Perangkat ini belum tersambung ke server notifikasi push. Ketuk tombol di samping untuk memperbarui token perangkat.'
              : bannerDesc}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 w-full md:w-auto">
        {detailedStatus !== 'denied' ? (
          <button
            type="button"
            onClick={handleRequestPermission}
            disabled={isSubscribing}
            className="flex-1 md:flex-none min-h-11 px-4 py-2 bg-[#094736] hover:bg-[#07382B] text-white font-bold text-xs rounded-xl transition-colors cursor-pointer border border-white/20 active:scale-[0.98] flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <SagaBellIcon tone="dark" className="w-4 h-4 shrink-0" />
            <span>
              {isSubscribing
                ? 'Menyambungkan...'
                : detailedStatus === 'subscription_failed'
                ? 'Perbaiki Notifikasi Push'
                : 'Aktifkan Sekarang'}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleRequestPermission}
            className="flex-1 md:flex-none min-h-11 px-3.5 py-2 bg-white/15 hover:bg-white/25 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer border border-white/20"
          >
            Coba Cek Ulang
          </button>
        )}

        {onOpenPreferences && (
          <button
            type="button"
            onClick={onOpenPreferences}
            className="min-h-11 px-3 py-2 text-xs font-bold text-emerald-100 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer border border-white/15"
            title="Pengaturan Notifikasi"
          >
            Atur
          </button>
        )}

        <button
          type="button"
          onClick={handleDismiss}
          className="min-h-11 min-w-11 p-2 text-emerald-100 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer flex items-center justify-center shrink-0"
          aria-label="Tutup banner notifikasi"
          title="Tutup banner"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
};
